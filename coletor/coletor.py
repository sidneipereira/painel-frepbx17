# -*- coding: utf-8 -*-
"""
Coletor do painel de telefonia (FreePBX 17 / Asterisk 22 com PJSIP, Python 3).

Roda pelo cron a cada minuto. Le, de forma incremental:
  - /var/log/asterisk/full       -> chamadas de SAIDA (tentativa por tronco, DIALSTATUS, HANGUPCAUSE, motivo da falha)
  - /var/log/asterisk/queue_log  -> eventos de fila
  - asteriskcdrdb.cdr            -> chamadas ENTRANTES (classificadas com os eventos de fila)
e grava no banco `painel`. Nao altera nada do FreePBX.
"""
import os, re, sys, json, glob, time, fcntl, datetime, argparse, configparser
import MySQLdb

BASE = os.path.dirname(os.path.abspath(__file__))
# as opcoes existem para testar o coletor fora da producao (outro banco, outra pasta de logs)
_ap = argparse.ArgumentParser()
_ap.add_argument('--conf', default='/etc/painel-telefonia/coletor.ini')
_ap.add_argument('--estado', default=os.path.join(BASE, 'estado'))
_ap.add_argument('--logdir', default='/var/log/asterisk')
_ap.add_argument('--banco', default='painel')
ARGS = _ap.parse_args()
CONF = ARGS.conf
STATE_DIR = ARGS.estado
STATE = os.path.join(STATE_DIR, 'estado.json')
LOCK = os.path.join(STATE_DIR, 'coletor.lock')
LOGDIR = ARGS.logdir

cfg = configparser.RawConfigParser()
cfg.read(CONF)
def C(k, d=''):
    try:
        return cfg.get('coletor', k)
    except Exception:
        return d

DDD_LOCAL = C('ddd_local', '11')
INICIO_HIST = C('inicio_historico', '2000-01-01')
TRONCOS = [t.strip() for t in C('troncos', '').split(',') if t.strip()]
ORIGENS_IGNORAR = set(o.strip() for o in C('origens_ignorar', '').split(',') if o.strip())
# contextos do dialplan que entregam a ligacao a um app ARI com Stasis() (ex.: o de um Custom Destination);
# a chamada que fica ali sem atender nao gera CDR e e recuperada pelo CEL
CONTEXTOS_STASIS = set(c.strip() for c in C('contextos_stasis', '').split(',') if c.strip())


# ---------------------------------------------------------------- motivos
CAUSAS = {
    1:   (u'Número inexistente', 'numero'),
    3:   (u'Sem rota para o destino', 'numero'),
    17:  (u'Ocupado', 'destino'),
    18:  (u'Destino não respondeu', 'destino'),
    19:  (u'Não atende / desligado / fora de área', 'destino'),
    20:  (u'Tronco fora do ar', 'rede'),
    21:  (u'Chamada recusada', 'destino'),
    22:  (u'Número mudou', 'numero'),
    27:  (u'Destino fora de serviço', 'destino'),
    28:  (u'Número em formato inválido', 'numero'),
    31:  (u'Falha não especificada', 'rede'),
    34:  (u'Operadora sem circuito (503)', 'rede'),
    38:  (u'Falha na rede da operadora (500)', 'rede'),
    41:  (u'Falha temporária da operadora', 'rede'),
    42:  (u'Congestionamento na operadora', 'rede'),
    58:  (u'Gateway GSM recusou a chamada', 'rede'),
    102: (u'Tempo esgotado na operadora (504)', 'rede'),
}
STATUS_FALLBACK = {
    'BUSY': (u'Ocupado', 'destino'),
    'NOANSWER': (u'Não atendeu', 'destino'),
    'CONGESTION': (u'Congestionamento', 'rede'),
    'CHANUNAVAIL': (u'Canal indisponível', 'rede'),
}

def motivo_de(status, causa):
    if status == 'NOANSWER':
        return STATUS_FALLBACK['NOANSWER']
    if causa in CAUSAS:
        return CAUSAS[causa]
    if status in STATUS_FALLBACK:
        m, g = STATUS_FALLBACK[status]
        return (u'%s (causa %s)' % (m, causa), g)
    return (u'Falha (causa %s)' % causa, 'rede')

# ---------------------------------------------------------------- classificacao das nao completadas
# 7 motivos, pelo que aconteceu com o cliente (o detalhe tecnico vai em saida.detalhe):
#   destino: Ninguém atendeu / Ocupado ou recusou / Fora de alcance     (cliente)
#   numero:  Número inválido                                            (cadastro)
#   rota:    Erro de discagem (sem rota no PBX)                         (atendente)
#   ramal:   Atendente desistiu cedo (desligou com menos de 15 s ou antes de chamar)
#   rede:    Falha de operadora (tronco fora do ar, falha da rede, recusa imediata)
# Regra: vale a ULTIMA tentativa (a que chegou mais longe). Quando ela termina sem codigo (o atendente
# desligou), decide o tempo chamando: 15 s ou mais = Ninguém atendeu; menos = o que a tentativa anterior
# disse do cliente (ex.: operadora 480 = Fora de alcance) ou, sem nada antes, Atendente desistiu cedo.
CHAMOU_MIN = 15
C_NUMERO = set([1, 3, 22, 28])
C_ALCANCE = set([18, 19, 27])
NOME_TRONCO = {}  # nome amigavel do tronco no detalhe (ex.: {'Tronco-GSM': u'Gateway GSM'}); sem entrada = nome do FreePBX
M_CLIENTE = {'tocou': u'Ninguém atendeu', 'ocupado': u'Ocupado ou recusou', 'alcance': u'Fora de alcance'}

def _seg(a, b):
    return max(0, int((b - a).total_seconds())) if a and b else 0

def _dur_txt(s):
    return u'%d s' % s if s < 60 else u'%d:%02d' % (s // 60, s % 60)

def _sip_cod(sip):
    return (sip or '').split(' ', 1)[0]

def _tipo_tentativa(a, dur):
    """O que a tentativa diz sobre o cliente: numero, ocupado, alcance, tocou, sem_codigo (o ramal desligou) ou rede."""
    st, ca, sc = a['st'] or '', a['ca'], _sip_cod(a['sip'])
    if st in ('', '?', 'CANCEL'):
        return 'sem_codigo'
    if st == 'NOANSWER':
        return 'tocou'
    if ca in C_NUMERO or sc in ('404', '410', '484'):
        return 'numero'
    if ca == 17 or sc in ('486', '600'):
        return 'ocupado'
    if ca == 21 or sc == '603':
        # recusa depois de chamar = o cliente recusou; na hora = a operadora recusou
        return 'ocupado' if dur >= 10 else 'rede'
    if ca in C_ALCANCE or sc in ('408', '480'):
        return 'alcance'
    return 'rede'

def _descreve(a, dur, tocou):
    nome = NOME_TRONCO.get(a['tr'], a['tr'])
    st, ca = a['st'] or '', a['ca']
    if st in ('', '?', 'CANCEL'):
        t = (u'chamou %s, atendente desligou' % _dur_txt(dur)) if tocou else u'atendente desligou antes de chamar'
    elif st == 'NOANSWER':
        t = u'chamou %s sem atender' % _dur_txt(dur) + (u' (tempo esgotado)' if ca == 16 else u'')
    else:
        t = CAUSAS[ca][0] if ca in CAUSAS else u'%s (causa %s)' % (st, ca)
        if ca == 21 and dur < 10:
            t = u'recusou na hora'
        t = t[0].lower() + t[1:] if not t[:2].isupper() else t
        if a['sip'] and u'(%s)' % _sip_cod(a['sip']) not in t:
            t += u' (%s)' % _sip_cod(a['sip'])
    return u'%s: %s' % (nome, t)

def classifica_saida(att, fim, prog):
    """att: tentativas [{tr, st, ca, sip, ini(datetime)}], na ordem; fim: datetime do fim da chamada;
    prog: houve sinal de chamando. Devolve (grupo, motivo, detalhe, chamou, indice da tentativa decisiva, status
    para gravar na ultima tentativa quando ela nao tem codigo)."""
    durs = [_seg(a['ini'], att[i + 1]['ini'] if i + 1 < len(att) else fim) for i, a in enumerate(att)]
    tipos = [_tipo_tentativa(a, d) for a, d in zip(att, durs)]
    ult, dl, tl = len(att) - 1, durs[-1], tipos[-1]
    # tentativas anteriores que disseram algo do cliente (numero invalido pesa mais)
    ev = [i for i in range(ult) if tipos[i] == 'numero'] or [i for i in range(ult) if tipos[i] in M_CLIENTE]
    dec = ult

    def pela_anterior():
        i = ev[-1]
        if tipos[i] == 'numero':
            return i, 'numero', u'Número inválido'
        return i, 'destino', M_CLIENTE[tipos[i]]

    if tl == 'numero':
        grupo, motivo = 'numero', u'Número inválido'
    elif tl in M_CLIENTE:
        grupo, motivo = 'destino', M_CLIENTE[tl]
    elif tl == 'sem_codigo':
        if dl >= CHAMOU_MIN and (ev or prog):
            grupo, motivo = 'destino', M_CLIENTE['tocou']
        elif ev:
            dec, grupo, motivo = pela_anterior()
        else:
            grupo, motivo = 'ramal', u'Atendente desistiu cedo'
    elif ev:
        dec, grupo, motivo = pela_anterior()
    else:
        grupo, motivo = 'rede', u'Falha de operadora'
    # chamou de verdade = a ultima tentativa so conta se houve sinal de chamando
    tocou = prog or len(att) > 1
    detalhe = u' → '.join(_descreve(a, d, tocou) for a, d in zip(att, durs))
    st_sem = 'NOANSWER' if motivo == M_CLIENTE['tocou'] else 'CANCEL'
    return grupo, motivo, detalhe, dl, dec, st_sem

def detalhe_sem_rota(norm):
    if len(norm) == 10 and norm[2] in '6789':
        return u'Sem rota no PBX: celular discado sem o 9'
    return u'Sem rota no PBX: número fora do padrão de discagem'

# ---------------------------------------------------------------- numeros
def digitos(s):
    return re.sub(r'\D', '', s or '')

def normaliza(num):
    """Devolve DDD+numero (10/11 digitos) quando possivel."""
    d = digitos(num)
    if d.startswith('55') and len(d) in (12, 13):
        d = d[2:]
    if d.startswith('0'):
        if len(d) in (13, 14):        # 0 + operadora + DDD + numero
            d = d[3:]
        elif len(d) in (11, 12):      # 0 + DDD + numero
            d = d[1:]
        elif len(d) in (9, 10):       # 0 + numero local
            d = d[1:]
    if len(d) in (8, 9):
        d = DDD_LOCAL + d
    return d

def tipo_de(norm, discado):
    d = digitos(discado)
    if len(d) <= 4 or d.startswith('0800') or d.startswith('0300'):
        return u'Especial'
    if len(norm) not in (10, 11):
        return u'Outro'
    local = norm[:2] == DDD_LOCAL
    movel = len(norm) == 11 and norm[2] == '9'
    return (u'Local' if local else u'Interurbano') + (u' móvel' if movel else u' fixo')

# ---------------------------------------------------------------- estado
def carrega_estado():
    try:
        with open(STATE) as f:
            return json.load(f)
    except Exception:
        return {}

def salva_estado(st):
    tmp = STATE + '.tmp'
    with open(tmp, 'w') as f:
        json.dump(st, f)
    os.rename(tmp, STATE)

# ---------------------------------------------------------------- log full (saidas)
re_line = re.compile(r'^\[(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d)\] \w+\[\d+\]\[(C-[0-9a-f]+)\] (\S+?):\s+(.*)$')
re_macro = re.compile(r'Executing \[([^@\]]+)@(from-internal|from-internal-xfer):1\] Gosub\("([^"]+)", "macro-user-callerid')
# o Dial do tronco: PJSIP/<numero enviado>@<tronco>
re_dial = re.compile(r'@(?:trunk-dial-with-exten|macro-dialout-trunk):\d+\] Dial\("[^"]+", "PJSIP/([^@,"]+)@([^,"]+)')
re_fail = re.compile(r'Dial failed for some reason with DIALSTATUS = (\w+) and HANGUPCAUSE = (\d+)')
re_ans = re.compile(r'^(?:\s*-- )?PJSIP/(.+?)-[0-9a-f]+ answered ')
re_prog = re.compile(r'^(?:\s*-- )?PJSIP/(.+?)-[0-9a-f]+ is (ringing|making progress)')
re_semrota = re.compile(r'Executing \[(\d{6,})@from-internal:1\] ResetCDR\("([^"]+)"')
re_end = re.compile(r'Executing \[h@(from-internal|from-internal-xfer|macro-dialout-trunk|trunk-dial-with-exten)[:\]]'
                    r'|Spawn extension \((from-internal|from-internal-xfer|macro-dialout-trunk|trunk-dial-with-exten|macro-outisbusy),')

def ts2dt(s):
    return datetime.datetime.strptime(s, '%Y-%m-%d %H:%M:%S')

class Saidas(object):
    def __init__(self, pend):
        self.calls = pend or {}       # chave -> registro
        self.ativo = {}               # C-id -> chave atual
        for k, r in self.calls.items():
            self.ativo[r['cid']] = k
        self.prontos = []

    def _novo(self, cid, ts):
        # o contador C- do Asterisk volta a zero a cada reinicio: a hora de inicio entra na chave
        base = '%s.%s' % (cid, re.sub(r'\D', '', ts)[2:])
        k = base
        n = 1
        while k in self.calls or any(p['k'] == k for p in self.prontos):
            n += 1
            k = '%s.%d' % (base, n)
        r = {'k': k, 'cid': cid, 'ini': ts, 'fim': ts, 'ramal': '', 'num': '', 'att': [], 'ans': None,
             'prog': False, 'done': False}
        self.calls[k] = r
        self.ativo[cid] = k
        return r

    def linha(self, raw):
        if '[C-' not in raw:
            return
        m = re_line.match(raw)
        if not m:
            return
        ts, cid, mod, msg = m.groups()
        k = self.ativo.get(cid)
        r = self.calls.get(k) if k else None

        if mod == 'pbx.c':
            e = re_macro.search(msg)
            if e:
                if r is None or r['done'] or r['att']:
                    r = self._novo(cid, ts)
                if not r['num']:
                    r['num'] = e.group(1)
                    ch = e.group(3)
                    r['ramal'] = ch.split('/', 1)[1].rsplit('-', 1)[0] if '/' in ch else ch
                return
            e = re_semrota.search(msg)
            if e:
                r = self._novo(cid, ts)
                r['num'] = e.group(1)
                ch = e.group(2)
                r['ramal'] = ch.split('/', 1)[1].rsplit('-', 1)[0] if '/' in ch else ch
                r['semrota'] = True
                return
            if r is None:
                return
            r['fim'] = ts
            e = re_dial.search(msg)
            if e:
                if r['done']:
                    r = self._novo(cid, ts)
                r['att'].append({'ts': ts, 'tr': e.group(2), 'env': e.group(1), 'st': '', 'ca': None, 'sip': ''})
                return
            e = re_fail.search(msg)
            if e and r['att']:
                a = r['att'][-1]
                a['st'] = e.group(1)
                a['ca'] = int(e.group(2))
                return
            if re_end.search(msg):
                r['done'] = True
            return

        if r is None:
            return
        r['fim'] = ts
        # o PJSIP nao escreve a resposta SIP no log; o motivo vem do DIALSTATUS/HANGUPCAUSE
        if mod == 'app_dial.c':
            e = re_ans.search(msg)
            if e and r['att'] and e.group(1) == r['att'][-1]['tr']:
                r['ans'] = ts
                r['att'][-1]['st'] = 'ANSWER'
                return
            if re_prog.search(msg):
                r['prog'] = True

    def fecha(self, agora, forcar_todos=False):
        """Separa os registros encerrados (ou parados ha mais de 6 h)."""
        limite = (agora - datetime.timedelta(hours=6)).strftime('%Y-%m-%d %H:%M:%S')
        for k in list(self.calls.keys()):
            r = self.calls[k]
            if r['done'] or r['fim'] < limite or forcar_todos:
                del self.calls[k]
                if self.ativo.get(r['cid']) == k:
                    del self.ativo[r['cid']]
                self.prontos.append(r)

# ---------------------------------------------------------------- URA
re_ura_ini = re.compile(r'Goto \(ivr-(\d+),s,1\)')
re_ura_canal = re.compile(r'Executing \[[^@\]]+@ivr-\d+:\d+\] \w+\("((?:SIP|PJSIP|IAX2|DAHDI)/[^"]+)"')
re_ura_tecla = re.compile(r'Executing \[([0-9]+|i|t)@ivr-(\d+):1\]')
re_ura_goto = re.compile(r'Goto \(([^,()]+),([^,()]+),')
re_ura_fim = re.compile(r'Executing \[h@ivr-(\d+):1\]')
re_ura_num = re.compile(r'@ext-did:\d+\] ExecIf\("[^"]+", "[^"]*\?Set\(CALLERID\(name\)=([^)]*)\)')

class Ura(object):
    """Cada passagem pela URA, pelo log 'full': entrada (Goto ivr-N,s,1), teclas ([1@ivr-N:1], i = invalida,
    t = tempo esgotado), saida para um destino (o primeiro Goto para fora da URA) ou desligamento (h@ivr-N)."""
    def __init__(self, pend):
        self.calls = pend or {}       # cid -> registro em andamento
        self.prontos = []
        self.num = {}                 # cid -> numero de quem ligou (linha do ext-did, logo antes da URA)

    def linha(self, raw):
        if '[C-' not in raw or ('ivr-' not in raw and 'Goto (' not in raw and 'ext-did' not in raw):
            return
        m = re_line.match(raw)
        if not m:
            return
        ts, cid, mod, msg = m.groups()
        if mod != 'pbx.c':
            return
        e = re_ura_num.search(msg)
        if e:
            if len(self.num) > 5000:
                self.num = {}
            self.num[cid] = e.group(1).strip()
            return
        e = re_ura_ini.search(msg)
        if e:
            if cid not in self.calls:
                self.calls[cid] = {'k': '%s-%s' % (cid, ts.replace('-', '').replace(' ', '').replace(':', '')), 'ini': ts, 'fim': ts,
                                   'ivr': e.group(1), 'canal': '', 'ops': [], 'dest': '', 'num': self.num.pop(cid, '')}
            return
        r = self.calls.get(cid)
        if r is None:
            return
        if not r['canal']:
            e = re_ura_canal.search(msg)
            if e:
                r['canal'] = e.group(1)
        e = re_ura_tecla.search(msg)
        if e:
            r['ops'].append(e.group(1)); r['fim'] = ts
            return
        if re_ura_fim.search(msg):
            r['fim'], r['dest'] = ts, 'desligou'
            self.prontos.append(self.calls.pop(cid))
            return
        e = re_ura_goto.search(msg)
        if e and not e.group(1).startswith(('ivr-', 'macro-', 'sub-')):
            ctx, ext = e.group(1), e.group(2)
            r['fim'] = ts
            r['dest'] = ('fila:' + ext) if ctx == 'ext-queues' else ('%s:%s' % (ctx, ext))
            self.prontos.append(self.calls.pop(cid))

    def fecha(self, agora):
        limite = (agora - datetime.timedelta(hours=2)).strftime('%Y-%m-%d %H:%M:%S')
        for cid in list(self.calls.keys()):
            if self.calls[cid]['fim'] < limite:
                r = self.calls.pop(cid)
                r['dest'] = 'sem_fim'
                self.prontos.append(r)

class Leitor(object):
    """Entrega cada linha do log aos leitores (saidas e URA)."""
    def __init__(self, *leitores):
        self.leitores = leitores

    def linha(self, raw):
        for l in self.leitores:
            l.linha(raw)

def garante_ura(db):
    cur = db.cursor()
    cur.execute("SHOW TABLES LIKE 'ura'")
    if cur.fetchall():
        return
    cur.execute("""CREATE TABLE IF NOT EXISTS ura (
      k          VARCHAR(40) NOT NULL PRIMARY KEY,
      inicio     DATETIME    NOT NULL,
      fim        DATETIME    NOT NULL,
      ivr        VARCHAR(8)  NOT NULL DEFAULT '',
      canal      VARCHAR(80) NOT NULL DEFAULT '',
      teclas     VARCHAR(60) NOT NULL DEFAULT '',
      opcao      VARCHAR(8)  NOT NULL DEFAULT '',
      resultado  VARCHAR(12) NOT NULL,
      destino    VARCHAR(40) NOT NULL DEFAULT '',
      segundos   INT         NOT NULL DEFAULT 0,
      origem     VARCHAR(40) NOT NULL DEFAULT '',
      uniqueid   VARCHAR(40) NOT NULL DEFAULT '',
      KEY ix_inicio (inicio),
      KEY ix_canal (canal)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8""")
    db.commit()

def grava_ura(db, prontos):
    cur = db.cursor()
    out = []
    for r in prontos:
        if r.get('num') and r['num'] in ORIGENS_IGNORAR:
            continue  # ligacao de teste de linha
        ops = r['ops']
        seg = max(0, int((ts2dt(r['fim']) - ts2dt(r['ini'])).total_seconds()))
        dig = [o for o in ops if o.isdigit()]
        if r['dest'] == 'desligou':
            res = 'CAIU' if seg <= 3 and not ops else 'DESLIGOU'
        elif r['dest'] == 'sem_fim':
            res = 'OUTRO'
        elif ops and ops[-1].isdigit():
            res = 'OPCAO'
        elif ops and ops[-1] == 't':
            res = 'TEMPO'
        elif ops and ops[-1] == 'i':
            res = 'INVALIDA'
        else:
            res = 'OUTRO'
        out.append((r['k'], ts2dt(r['ini']), ts2dt(r['fim']), r['ivr'], r['canal'][:80], ','.join(ops)[:60],
                    dig[-1][:8] if dig and res == 'OPCAO' else '', res, r['dest'][:40], seg, (r.get('num') or '')[:40]))
    for i in range(0, len(out), 500):
        cur.executemany("REPLACE INTO ura (k,inicio,fim,ivr,canal,teclas,opcao,resultado,destino,segundos,origem) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)",
                        out[i:i + 500])
    db.commit()
    return len(out)

def liga_ura_entrada(db):
    """Numero do cliente: vem da entrante do mesmo canal (o CDR so existe quando a ligacao termina)."""
    cur = db.cursor()
    cur.execute("""UPDATE ura u JOIN entrada e ON e.canal = u.canal AND e.inicio BETWEEN u.inicio - INTERVAL 60 SECOND AND u.inicio + INTERVAL 5 SECOND
                   SET u.origem = IF(u.origem = '', e.origem, u.origem), u.uniqueid = e.uniqueid
                   WHERE u.uniqueid = '' AND u.canal <> '' AND u.inicio >= NOW() - INTERVAL 10 DAY""")
    db.commit()

def le_ate(caminho, fim, consumidor):
    """Le do inicio ate a posicao fim (historico da URA sem repetir o que a leitura normal vai ler)."""
    with open(caminho, 'rb') as f:
        lidos = 0
        for l in f:
            lidos += len(l)
            if lidos > fim:
                break
            consumidor(l.rstrip(b'\n').decode('utf-8', 'replace'))

def historico_ura(st, ura):
    """Primeira vez: le os logs rotacionados e o atual ate onde a coleta ja foi."""
    info = st.get('full')
    for f in sorted(glob.glob(os.path.join(LOGDIR, 'full-2*'))):
        if os.path.getsize(f) > 0:
            le_ate(f, os.path.getsize(f), ura.linha)
    if info:
        atual = os.path.join(LOGDIR, 'full')
        if os.stat(atual).st_ino == info['ino']:
            le_ate(atual, info['pos'], ura.linha)
    st['ura_hist'] = 1

def le_incremental(caminho, pos, consumidor):
    """Le a partir de pos ate a ultima linha completa. Devolve a nova posicao."""
    with open(caminho, 'rb') as f:
        f.seek(pos)
        resto = b''
        while True:
            bloco = f.read(4 * 1024 * 1024)
            if not bloco:
                break
            bloco = resto + bloco
            linhas = bloco.split(b'\n')
            resto = linhas.pop()
            for l in linhas:
                consumidor(l.decode('utf-8', 'replace'))
            pos += len(bloco) - len(resto)
    return pos

def le_com_rotacao(st, chave, nome, consumidor):
    """Le o arquivo de log desde a ultima posicao, inclusive o resto do arquivo que girou."""
    atual = os.path.join(LOGDIR, nome)
    info = st.get(chave)
    s = os.stat(atual)
    if info is None:
        # primeira execucao: historico dos arquivos rotacionados (o corte por data fica com quem consome)
        for f in sorted(glob.glob(os.path.join(LOGDIR, nome + '-2*'))):
            if not f.endswith('.gz') and os.path.getsize(f) > 0:
                le_incremental(f, 0, consumidor)
        pos = le_incremental(atual, 0, consumidor)
    elif info['ino'] != s.st_ino:
        # o arquivo foi rotacionado: termina o antigo e comeca o novo
        for f in glob.glob(os.path.join(LOGDIR, nome + '-2*')):
            if os.stat(f).st_ino == info['ino']:
                le_incremental(f, info['pos'], consumidor)
                break
        pos = le_incremental(atual, 0, consumidor)
    else:
        p = info['pos'] if info['pos'] <= s.st_size else 0
        pos = le_incremental(atual, p, consumidor)
    st[chave] = {'ino': s.st_ino, 'pos': pos}

def processa_full(st, saidas):
    le_com_rotacao(st, 'full', 'full', saidas.linha)

def corrige_tentativas_sem_status(db):
    """Tentativas gravadas com '?' (versoes antigas): a situacao sai do motivo da chamada."""
    cur = db.cursor()
    cur.execute("SELECT t.callid, t.seq, s.motivo FROM saida_tentativa t JOIN saida s ON s.callid = t.callid WHERE t.status = '?'")
    for callid, seq, motivo in cur.fetchall():
        stt = 'NOANSWER' if motivo in (u'Tocou e ninguém atendeu', u'Ninguém atendeu') else 'CANCEL'
        cur.execute("UPDATE saida_tentativa SET status = %s WHERE callid = %s AND seq = %s", (stt, callid, seq))
        cur.execute("UPDATE saida SET tentativas = REPLACE(tentativas, ':?', %s) WHERE callid = %s", (':' + stt, callid))
    db.commit()

def grava_saidas(db, prontos, nomes):
    cur = db.cursor()
    n = 0
    for r in prontos:
        if not r['att'] and not r.get('semrota'):
            continue  # chamada interna, nao interessa
        if r['ini'] < INICIO_HIST:
            continue  # anterior ao inicio do historico deste servidor
        norm = normaliza(r['num'] or (r['att'][0]['env'] if r['att'] else ''))
        tipo = tipo_de(norm, r['num'])
        falha_tronco = []
        for a in r['att']:
            if a['ca'] is not None and a['st'] != 'ANSWER' and CAUSAS.get(a['ca'], ('', ''))[1] == 'rede':
                falha_tronco.append(u'%s: %s' % (a['tr'], CAUSAS[a['ca']][0]))
        ini, fim = ts2dt(r['ini']), ts2dt(r['fim'])
        causa, sip = None, ''
        detalhe, chamou = u'', None
        if not r['att']:
            res, grupo, motivo = 'NAO_COMPLETADA', 'rota', u'Erro de discagem'
            detalhe = detalhe_sem_rota(norm)
            tronco, espera, dur = '', 0, 0
        else:
            last = r['att'][-1]
            tronco, sip = last['tr'], last['sip']
            if r['ans']:
                res, grupo, motivo = 'COMPLETADA', '', u'Completada'
                espera = int((ts2dt(r['ans']) - ini).total_seconds())
                dur = max(0, int((fim - ts2dt(r['ans'])).total_seconds()))
            else:
                res, espera, dur = 'NAO_COMPLETADA', int((fim - ini).total_seconds()), 0
                att = [{'tr': a['tr'], 'st': a['st'], 'ca': a['ca'], 'sip': a['sip'], 'ini': ts2dt(a['ts'])} for a in r['att']]
                grupo, motivo, detalhe, chamou, dec, st_sem = classifica_saida(att, fim, r['prog'])
                if not last['st']:
                    last['st'] = st_sem
                esc_ = r['att'][dec]
                causa, tronco, sip = esc_['ca'], esc_['tr'], esc_['sip']
        tent = u' > '.join(u'%s:%s' % (a['tr'], a['st'] + ('/%s' % a['ca'] if a['ca'] is not None and a['st'] != 'ANSWER' else '') if a['st'] else u'?') for a in r['att'])
        cur.execute(
            "REPLACE INTO saida (callid,inicio,fim,ramal,nome,numero,num_norm,num8,tipo,tronco,tentativas,resultado,grupo,motivo,detalhe,causa,sip,falha_tronco,espera,chamou,duracao)"
            " VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)",
            (r['k'], ini, fim, r['ramal'][:32], nomes.get(r['ramal'], u'')[:80], r['num'][:40], norm[:20], norm[-8:],
             tipo, tronco[:32], tent[:255], res, grupo, motivo[:80], detalhe[:255], causa, sip[:64], u'; '.join(falha_tronco)[:120],
             espera, chamou, dur))
        cur.execute("DELETE FROM saida_tentativa WHERE callid=%s", (r['k'],))
        for i, a in enumerate(r['att']):
            cur.execute("INSERT INTO saida_tentativa (callid,seq,inicio,tronco,enviado,status,causa,sip) VALUES (%s,%s,%s,%s,%s,%s,%s,%s)",
                        (r['k'], i + 1, ts2dt(a['ts']), a['tr'][:32], a['env'][:40], a['st'] or '?', a['ca'], a['sip'][:64]))
        n += 1
    db.commit()
    return n

# ---------------------------------------------------------------- queue_log
EVENTOS_FILA = set(['DID', 'ENTERQUEUE', 'CONNECT', 'ABANDON', 'EXITWITHTIMEOUT', 'EXITEMPTY', 'EXITWITHKEY',
                    'COMPLETEAGENT', 'COMPLETECALLER', 'TRANSFER', 'BLINDTRANSFER', 'ATTENDEDTRANSFER'])
TRANSFERENCIAS = ('TRANSFER', 'BLINDTRANSFER', 'ATTENDEDTRANSFER')
re_agente = re.compile(r'^(?:Local|PJSIP|SIP)/(\d+)')

def nome_agente(ag, nomes):
    """Membro fixo sem nome aparece no queue_log como Local/1001@from-queue/n: troca pelo nome do ramal."""
    m = re_agente.match(ag or '')
    if not m:
        return ag or ''
    return nomes.get(m.group(1)) or m.group(1)

def processa_queue_log(st, db):
    info = st.get('qlog')
    corte = time.mktime(time.strptime(INICIO_HIST, '%Y-%m-%d')) if not info else 0
    linhas = []
    def cons(l):
        p = l.split('|')
        if len(p) < 5 or p[4] not in EVENTOS_FILA:
            return
        try:
            t = int(p[0])
        except ValueError:
            return
        if t < corte:
            return
        if p[4] in ('BLINDTRANSFER', 'ATTENDEDTRANSFER') and len(p) >= 8:
            p[7] = p[-2]  # tempo de conversa (penultimo campo) guardado em d3
        p += [''] * (8 - len(p))
        linhas.append((datetime.datetime.fromtimestamp(t), p[1][:150], p[2][:16], p[3][:80], p[4], p[5][:40], p[6][:40], p[7][:40]))
    le_com_rotacao(st, 'qlog', 'queue_log', cons)
    cur = db.cursor()
    for i in range(0, len(linhas), 1000):
        cur.executemany("INSERT IGNORE INTO fila_evento (ts,callid,fila,agente,evento,d1,d2,d3) VALUES (%s,%s,%s,%s,%s,%s,%s,%s)",
                        linhas[i:i + 1000])
    db.commit()
    return len(linhas)

# ---------------------------------------------------------------- entrantes
def atualiza_troncos(st, db):
    """Lista de troncos PJSIP lida do cadastro do FreePBX a cada coleta, somada aos nomes do .ini e aos
    ja vistos antes (um tronco renomeado continua valendo para o historico com o nome antigo)."""
    cur = db.cursor()
    ativos = []
    maxchans = {}
    try:
        cur.execute("SELECT channelid, maxchans FROM asterisk.trunks WHERE tech = 'pjsip' AND disabled <> 'on' ORDER BY trunkid")
        for nome, mx in cur.fetchall():
            if nome and nome.strip():
                ativos.append(nome.strip())
                if mx and str(mx).strip().isdigit() and int(mx) > 0:
                    maxchans[nome.strip()] = int(mx)  # limite de canais do tronco (vazio = sem limite no FreePBX)
    except MySQLdb.Error as ex:
        sys.stderr.write('%s aviso: sem leitura de asterisk.trunks (%r); usando a lista do .ini\n' % (datetime.datetime.now(), ex))
    vistos = st.get('troncos_vistos') or []
    todos = []
    for t in TRONCOS + vistos + ativos:
        if t not in todos:
            todos.append(t)
    novos = [t for t in todos if t not in vistos]
    if vistos and novos:
        # nome novo: reavalia os ultimos dias para pegar chamadas que ja entraram por ele
        volta = (datetime.datetime.now() - datetime.timedelta(days=7)).strftime('%Y-%m-%d %H:%M:%S')
        st['entrada_desde'] = min(st.get('entrada_desde') or volta, volta)
        sys.stderr.write('%s troncos novos na lista: %s\n' % (datetime.datetime.now(), ', '.join(novos)))
    st['troncos_vistos'] = todos

    # chamadas externas por um canal PJSIP que nao e ramal nem tronco conhecido (ficam fora dos numeros)
    cur.execute("SELECT LEFT(channel, LENGTH(channel) - LENGTH(SUBSTRING_INDEX(channel, '-', -1)) - 1), COUNT(DISTINCT uniqueid), MAX(calldate), MAX(src)"
                " FROM asteriskcdrdb.cdr WHERE calldate >= NOW() - INTERVAL 1 DAY AND channel LIKE 'PJSIP/%'"
                " AND dcontext NOT LIKE 'from-internal%' GROUP BY 1")
    desconhecidos = []
    for canal, n, ult, src in cur.fetchall():
        nome = canal[6:]
        if not nome or nome.isdigit() or nome in todos or src in ORIGENS_IGNORAR:
            continue
        desconhecidos.append({'canal': canal, 'chamadas': int(n), 'ultima': ult.strftime('%Y-%m-%d %H:%M:%S')})
    return todos, ativos, desconhecidos, maxchans

COLUNAS_ENTRADA = (
    ("ramal", "VARCHAR(20) NOT NULL DEFAULT '' AFTER atendente"),
    ("conversa_atendente", "INT NULL AFTER conversa"),
    ("repassada_para", "VARCHAR(20) NOT NULL DEFAULT '' AFTER conversa_atendente"),
    ("trilha", "TEXT NULL AFTER repassada_para"),
    ("canal", "VARCHAR(80) NOT NULL DEFAULT '' AFTER tronco, ADD KEY ix_canal (canal)"),
)

def garante_colunas(st, db):
    """Colunas acrescentadas depois da instalacao (ramal, tempo real do atendente e repasse).
    Ao criar, reavalia todo o historico de entrantes para preenche-las."""
    cur = db.cursor()
    cur.execute("SHOW COLUMNS FROM entrada")
    tem = set(r[0] for r in cur.fetchall())
    faltam = [(c, d) for c, d in COLUNAS_ENTRADA if c not in tem]
    if not faltam:
        return
    cur.execute("ALTER TABLE entrada " + ", ".join("ADD COLUMN %s %s" % (c, d) for c, d in faltam))
    db.commit()
    st['entrada_desde'] = INICIO_HIST
    sys.stderr.write('%s colunas novas em entrada: %s (reavaliando desde %s)\n' % (datetime.datetime.now(), ', '.join(c for c, d in faltam), INICIO_HIST))

COLUNAS_SAIDA = (
    ("detalhe", "VARCHAR(255) NOT NULL DEFAULT '' AFTER motivo"),
    ("chamou", "INT NULL AFTER espera"),
)

def garante_colunas_saida(db):
    """Colunas detalhe e chamou (classificacao em 7 motivos). Ao criar, reclassifica o historico."""
    cur = db.cursor()
    cur.execute("SHOW COLUMNS FROM saida")
    tem = set(r[0] for r in cur.fetchall())
    faltam = [(c, d) for c, d in COLUNAS_SAIDA if c not in tem]
    if not faltam:
        return
    cur.execute("ALTER TABLE saida " + ", ".join("ADD COLUMN %s %s" % (c, d) for c, d in faltam))
    db.commit()
    n = reclassifica_saidas(db)
    sys.stderr.write('%s colunas novas em saida: %s (%d nao completadas reclassificadas)\n' % (datetime.datetime.now(), ', '.join(c for c, d in faltam), n))

def reclassifica_saidas(db):
    """Reaplica classifica_saida a todas as nao completadas, a partir das tentativas gravadas (sem reler o log).
    'Ramal desligou antes de chamar' (motivo antigo) e o unico caso sem sinal de chamando."""
    cur = db.cursor()
    cur.execute("SELECT callid, fim, motivo, num_norm FROM saida WHERE resultado = 'NAO_COMPLETADA'")
    linhas = cur.fetchall()
    cur.execute("SELECT t.callid, t.seq, t.inicio, t.tronco, t.status, t.causa, t.sip FROM saida_tentativa t"
                " JOIN saida s ON s.callid = t.callid WHERE s.resultado = 'NAO_COMPLETADA' ORDER BY t.callid, t.seq")
    tent = {}
    for callid, seq, ini, tr, st, ca, sip in cur.fetchall():
        tent.setdefault(callid, []).append({'seq': seq, 'ini': ini, 'tr': tr, 'st': st if st != '?' else '', 'ca': ca, 'sip': sip or ''})
    n = 0
    for callid, fim, motivo, norm in linhas:
        att = tent.get(callid)
        if not att:
            cur.execute("UPDATE saida SET grupo = 'rota', motivo = %s, detalhe = %s, chamou = NULL WHERE callid = %s",
                        (u'Erro de discagem', detalhe_sem_rota(norm or ''), callid))
            n += 1
            continue
        prog = motivo != u'Ramal desligou antes de chamar'
        grupo, mot, det, chamou, dec, st_sem = classifica_saida(att, fim or att[-1]['ini'], prog)
        last = att[-1]
        if last['st'] in ('', 'CANCEL', 'NOANSWER') and last['ca'] is None and last['st'] != st_sem:
            last['st'] = st_sem
            cur.execute("UPDATE saida_tentativa SET status = %s WHERE callid = %s AND seq = %s", (st_sem, callid, last['seq']))
        txt = u' > '.join(u'%s:%s' % (a['tr'], a['st'] + ('/%s' % a['ca'] if a['ca'] is not None and a['st'] != 'ANSWER' else '') if a['st'] else u'?') for a in att)
        d = att[dec]
        cur.execute("UPDATE saida SET grupo = %s, motivo = %s, detalhe = %s, chamou = %s, causa = %s, tronco = %s, sip = %s, tentativas = %s WHERE callid = %s",
                    (grupo, mot, det[:255], chamou, d['ca'], d['tr'][:32], (d['sip'] or '')[:64], txt[:255], callid))
        n += 1
    db.commit()
    return n

def pernas_fila(cur, desde):
    """Pernas Local/<ramal>@from-queue-<id>;2 pelo nome do canal: a de from-internal atendida e o atendente
    (billsec = tempo real dele); as de from-internal-xfer sao os repasses (dst = destino, dstchannel = canal
    que tocou: Local/...;1 quando o destino e uma fila, SIP/<ramal>- quando e um ramal)."""
    cur.execute("SELECT calldate, channel, dcontext, dst, dstchannel, disposition, billsec FROM asteriskcdrdb.cdr"
                " WHERE calldate >= %s AND channel LIKE 'Local/%%@from-queue-%%;2'"
                " AND (disposition = 'ANSWERED' OR dcontext = 'from-internal-xfer') ORDER BY calldate", (desde,))
    pernas = {}
    for cd, ch, ctx, dst, dch, disp, bill in cur.fetchall():
        x = pernas.setdefault(ch, {'conv': None, 'ini': None, 'xf': []})
        if ctx == 'from-internal-xfer':
            x['xf'].append((cd, dst or '', dch or '', disp, int(bill or 0)))
        elif x['conv'] is None and disp == 'ANSWERED':
            x['conv'], x['ini'] = int(bill or 0), cd

    return pernas

RX_FILA_LOCAL = re.compile(r'^Local/(\d+)@from-queue-[^;]+;1$')
RX_RAMAL = re.compile(r'^(?:SIP|PJSIP)/(\d+)-')

def trilha_fila(dch, fila, pernas):
    """Segue a ligacao a partir do canal que a fila chamou: quem atendeu, quanto falou, para onde transferiu,
    e de novo no destino (outra fila ou ramal), ate 6 passos. Passos: at (atendeu), xf (transferiu), na (nao atendeu)."""
    passos = []
    while dch and len(passos) < 12:
        m = RX_FILA_LOCAL.match(dch)
        if not m:
            break
        ramal = m.group(1)
        perna = pernas.get(dch[:-2] + ';2')
        if not perna or perna['conv'] is None:
            passos.append({'t': 'na', 'fila': fila})
            break
        passos.append({'t': 'at', 'fila': fila, 'ramal': ramal, 'ini': str(perna['ini']), 'conv': perna['conv']})
        xf = [x for x in perna['xf'] if x[1] and x[1] != ramal]
        if not xf:
            break
        cd, dst, ddc, disp, bill = xf[0]
        if RX_FILA_LOCAL.match(ddc):
            passos.append({'t': 'xf', 'para': dst, 'tipo': 'fila', 'ini': str(cd)})
            fila, dch = dst, ddc
            continue
        m2 = RX_RAMAL.match(ddc)
        passos.append({'t': 'xf', 'para': dst, 'tipo': 'ramal' if m2 or dst.isdigit() else 'outro', 'ini': str(cd)})
        if disp == 'ANSWERED' and bill > 0:
            passos.append({'t': 'at', 'fila': '', 'ramal': m2.group(1) if m2 else dst, 'ini': str(cd), 'conv': bill})
        else:
            passos.append({'t': 'na', 'fila': ''})
        break
    return passos

def saida_sem_atender(ult):
    """Desfecho de quem saiu da fila sem ser atendido. ult = (ts, fila, agente, evento, d1, d2, d3)."""
    if ult[3] == 'ABANDON':
        espera = int(ult[6] or 0) if (ult[6] or '').isdigit() else 0
        return 'ABANDONO', u'Desistiu após %ds na fila (posição %s)' % (espera, ult[4]), espera
    if ult[3] == 'EXITWITHTIMEOUT':
        return 'TIMEOUT', u'Tempo máximo da fila esgotado', int(ult[6] or 0) if (ult[6] or '').isdigit() else 0
    if ult[3] == 'EXITEMPTY':
        return 'SEM_ATENDENTE', u'Fila sem atendente disponível', 0
    return 'OUTRO', u'Saiu da fila por tecla', 0

RX_CANAL_TRONCO = re.compile(r'^(?:PJSIP|SIP)/(.+)-[0-9a-f]+$')

def entradas_sem_cdr(db, filas_nome, desde):
    """Entrantes que desistiram na fila e ficaram sem CDR: o Asterisk 11 do Issabel nao grava o CDR do cliente
    que abandona a fila (so as tentativas de tocar nos ramais). A chamada sai do queue_log: veio de fora (evento
    DID, ou numero do cliente com 8+ digitos: o DID so e registrado desde 30/11), ENTERQUEUE e um fim sem atendimento (ABANDON, EXITWITHTIMEOUT, EXITEMPTY, EXITWITHKEY), e nenhuma
    linha no CDR com o mesmo uniqueid (transferencia interna para a fila tem CDR do canal Local e fica de fora;
    atendida sem CDR e ligacao ainda em curso). Se o CDR aparecer depois, a rota normal regrava a mesma chave.
    Inicio = criacao do canal (o uniqueid e o horario unix); tronco = canal da URA no mesmo instante, senao o
    tronco mais comum da linha (DID)."""
    cur = db.cursor()
    cur.execute("SELECT callid, ts, fila, agente, evento, d1, d2, d3 FROM fila_evento"
                " WHERE ts >= %s AND callid IN (SELECT callid FROM fila_evento WHERE ts >= %s AND evento = 'ENTERQUEUE')"
                " ORDER BY ts, id", (desde, desde))
    ev = {}
    for c, ts, fila, ag, e, d1, d2, d3 in cur.fetchall():
        ev.setdefault(c, []).append((ts, fila, ag, e, d1 or '', d2 or '', d3 or ''))
    limite = datetime.datetime.now() - datetime.timedelta(minutes=2)  # da tempo ao CDR de quem segue para outro destino
    cand = {}
    for c, evs in ev.items():
        nomes = [x[3] for x in evs]
        if 'ENTERQUEUE' not in nomes or 'CONNECT' in nomes:
            continue
        fim = [x for x in evs if x[3] in ('ABANDON', 'EXITWITHTIMEOUT', 'EXITEMPTY', 'EXITWITHKEY')]
        if not fim or fim[-1][0] > limite:
            continue
        try:
            ini = datetime.datetime.fromtimestamp(int(c.split('.')[0]))
        except ValueError:
            continue
        cand[c] = (ini, evs, fim[-1])
    if not cand:
        return 0
    # quem tem CDR (qualquer canal) fica com a rota normal
    ids = list(cand.keys())
    tem_cdr = set()
    for i in range(0, len(ids), 500):
        parte = ids[i:i + 500]
        cur.execute("SELECT DISTINCT uniqueid FROM asteriskcdrdb.cdr WHERE calldate >= %s AND uniqueid IN (" +
                    ','.join(['%s'] * len(parte)) + ")", [min(v[0] for v in cand.values()) - datetime.timedelta(hours=1)] + parte)
        tem_cdr.update(r[0] for r in cur.fetchall())
    # tronco pela linha (DID): o mais usado nos ultimos 40 dias
    por_linha = {}
    cur.execute("SELECT linha, tronco, COUNT(*) n FROM entrada WHERE inicio >= NOW() - INTERVAL 40 DAY AND linha <> '' AND tronco <> ''"
                " GROUP BY linha, tronco ORDER BY n")
    for linha, tronco, n in cur.fetchall():
        por_linha[linha] = tronco
    # canal da URA no mesmo instante (a URA atende assim que a chamada chega)
    cur.execute("SELECT inicio, canal, origem FROM ura WHERE inicio >= %s AND canal <> ''",
                (min(v[0] for v in cand.values()) - datetime.timedelta(minutes=5),))
    uras = cur.fetchall()
    out = []
    for c, (ini, evs, ult) in cand.items():
        if c in tem_cdr:
            continue
        entrou = [x for x in evs if x[3] == 'ENTERQUEUE']
        origem = entrou[0][5]
        if origem in ORIGENS_IGNORAR:
            continue
        dids = [x[4] for x in evs if x[3] == 'DID']
        if not dids and len(digitos(origem)) < 8:
            continue  # sem DID e com numero curto: ligacao interna para a fila
        linha = (dids or [''])[0]
        canal = ''
        d8 = digitos(origem)[-8:]
        for ui, uc, uo in uras:
            if abs((ui - ini).total_seconds()) <= 5 and (not uo or digitos(uo)[-8:] == d8):
                canal = uc
                break
        m = RX_CANAL_TRONCO.match(canal)
        tronco = m.group(1) if m else por_linha.get(linha, '')
        desf, detalhe, espera = saida_sem_atender(ult)
        fila = ult[1]
        norm = normaliza(origem) if digitos(origem) else ''
        dur = max(0, int((ult[0] - ini).total_seconds()))
        out.append((c, ini, tronco[:32], linha[:50], origem[:40], norm[-8:] if len(norm) >= 8 else '',
                    desf, detalhe[:80], fila, filas_nome.get(fila, fila)[:40], '', espera, dur, 0,
                    '', None, '', None, canal[:80]))
    grava_entradas(cur, out)
    db.commit()
    return len(out)

def grava_entradas(cur, out):
    for i in range(0, len(out), 500):
        cur.executemany(
            "INSERT INTO entrada (uniqueid,inicio,tronco,linha,origem,num8,desfecho,detalhe,fila,fila_nome,atendente,espera,duracao,conversa,"
            "ramal,conversa_atendente,repassada_para,trilha,canal) VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)"
            " ON DUPLICATE KEY UPDATE inicio=VALUES(inicio),tronco=VALUES(tronco),linha=VALUES(linha),origem=VALUES(origem),"
            "num8=VALUES(num8),desfecho=VALUES(desfecho),detalhe=VALUES(detalhe),fila=VALUES(fila),fila_nome=VALUES(fila_nome),"
            "atendente=VALUES(atendente),espera=VALUES(espera),duracao=VALUES(duracao),conversa=VALUES(conversa),"
            "ramal=VALUES(ramal),conversa_atendente=VALUES(conversa_atendente),repassada_para=VALUES(repassada_para),trilha=VALUES(trilha),canal=VALUES(canal)",
            out[i:i + 500])

def processa_entradas(st, db, filas_nome, troncos, nomes):
    desde = st.get('entrada_desde') or INICIO_HIST
    cur = db.cursor()
    n_orf = entradas_sem_cdr(db, filas_nome, desde)
    if not troncos:
        return n_orf  # nenhum tronco cadastrado ainda
    rx = '^PJSIP/(%s)-' % '|'.join(re.escape(t) for t in troncos)
    cur.execute(
        "SELECT uniqueid, calldate, channel, did, src, dcontext, lastapp, duration, billsec, dstchannel"
        " FROM asteriskcdrdb.cdr WHERE calldate >= %s AND channel REGEXP %s AND dcontext <> 'from-internal-xfer'"
        " ORDER BY calldate", (desde, rx))
    linhas = cur.fetchall()
    cdr = {}
    for u, cd, ch, did, src, ctx, app, dur, bill, dch in linhas:
        if src in ORIGENS_IGNORAR:
            continue
        if u not in cdr or dur > cdr[u][6]:
            cdr[u] = (cd, ch, did, src, ctx, app, dur, bill, dch or '')
    # sem 'unanswered' no cdr.conf, a chamada nunca atendida pelo PBX que ficou esperando num app Stasis nao tem CDR;
    # o CEL tem: CHAN_START (DID, origem, contexto de entrada) e HANGUP (contexto onde terminou). A busca parte do
    # HANGUP nos CONTEXTOS_STASIS (indice context_index; o CEL nao tem indice por data) e pega os eventos pelo uniqueid.
    if CONTEXTOS_STASIS:
        marc = ','.join(['%s'] * len(CONTEXTOS_STASIS))
        cur.execute(
            "SELECT h.uniqueid, MIN(IF(e.eventtype = 'CHAN_START', e.eventtime, NULL)), MAX(h.eventtime), MAX(IF(e.eventtype = 'CHAN_START', e.exten, NULL)),"
            " MAX(IF(e.eventtype = 'CHAN_START', e.cid_num, NULL)), MAX(h.context), MAX(h.channame), SUM(e.eventtype = 'ANSWER'),"
            " MAX(IF(e.eventtype = 'CHAN_START', e.context, NULL))"
            " FROM asteriskcdrdb.cel h JOIN asteriskcdrdb.cel e ON e.uniqueid = h.uniqueid"
            " WHERE h.context IN (" + marc + ") AND h.eventtype = 'HANGUP' AND h.eventtime >= %s AND h.uniqueid = h.linkedid"
            " AND h.channame REGEXP %s GROUP BY h.uniqueid", tuple(sorted(CONTEXTOS_STASIS)) + (desde, rx))
        for u, ini, fim_cel, did, src, ctx, ch, atend, ctx_ini in cur.fetchall():
            # so entrada de tronco (from-pstn/from-trunk); fora ficam as pernas que o ARI origina e troncos internos
            if not (ctx_ini or '').startswith(('from-pstn', 'from-trunk')):
                continue
            if u in cdr or not ini or not fim_cel or atend or src in ORIGENS_IGNORAR:
                continue
            cdr[u] = (ini, ch, did or '', src or '', ctx, 'Stasis', int((fim_cel - ini).total_seconds()), 0, '')
    if not cdr:
        return n_orf
    ev = {}
    ini_ev = min(v[0] for v in cdr.values()) - datetime.timedelta(hours=1)
    cur.execute("SELECT callid, ts, fila, agente, evento, d1, d2, d3 FROM fila_evento WHERE ts >= %s ORDER BY ts, id", (ini_ev,))
    for c, ts, fila, ag, e, d1, d2, d3 in cur.fetchall():
        if c in cdr:
            ev.setdefault(c, []).append((ts, fila, ag, e, d1, d2, d3))
    out = []
    pernas = pernas_fila(cur, min(v[0] for v in cdr.values()))
    for u, (cd, ch, did, src, ctx, app, dur, bill, dch) in cdr.items():
        tronco = ch.split('/', 1)[1].rsplit('-', 1)[0]
        evs = ev.get(u, [])
        fila = atendente = detalhe = ramal = para = ''
        espera = conversa = 0
        conv_at = None
        trilha = []
        entrou = [x for x in evs if x[3] == 'ENTERQUEUE']
        fim = [x for x in evs if x[3] in ('CONNECT', 'ABANDON', 'EXITWITHTIMEOUT', 'EXITEMPTY', 'EXITWITHKEY')]
        if entrou:
            ult = fim[-1] if fim else None
            fila = (ult or entrou[-1])[1]
            if ult is None:
                desf, detalhe = 'OUTRO', u'Entrou na fila sem desfecho registrado'
            elif ult[3] == 'CONNECT':
                desf, atendente = 'ATENDIDA', nome_agente(ult[2], nomes)
                espera = int(ult[4] or 0)
                comp = [x for x in evs if x[3] in ('COMPLETEAGENT', 'COMPLETECALLER') + TRANSFERENCIAS]
                if comp:
                    try:
                        conversa = int(comp[-1][5] if comp[-1][3] not in TRANSFERENCIAS else comp[-1][6])
                    except ValueError:
                        conversa = 0
                detalhe = u'Atendida' if len(set(x[1] for x in entrou)) == 1 else u'Atendida após estouro de fila'
                trilha = trilha_fila(dch, fila, pernas)
                if trilha and trilha[0]['t'] == 'at':
                    ramal, conv_at = trilha[0]['ramal'], trilha[0]['conv']
                    if len(trilha) > 1 and trilha[1]['t'] == 'xf':
                        para = trilha[1]['para']
                if not para:
                    tr = [x for x in evs if x[3] in TRANSFERENCIAS and (x[4] or '').isdigit()]
                    if tr:
                        para = tr[-1][4]
                if comp and comp[-1][3] == 'COMPLETECALLER' and conversa <= 5:
                    detalhe = u'Atendida, mas o cliente desligou em até 5s'
            else:
                desf, detalhe, espera = saida_sem_atender(ult)
        elif ctx.startswith('ivr-'):
            desf = 'URA'
            if dur <= 2:
                detalhe = u'Caiu em até 2s'
            elif app == 'WaitExten':
                detalhe = u'Ouviu o menu e desligou antes de escolher'
            else:
                detalhe = u'Desligou durante o menu'
        elif ctx.startswith('app-announcement') or ctx == 'app-blackhole':
            desf, detalhe = 'FORA_HORARIO', u'Ouviu a mensagem de fora do horário'
        elif ctx == 'ext-queues':
            desf, detalhe = 'AVISO_FILA', u'Desligou durante o aviso de entrada da fila'
        elif app == 'Stasis':
            # entregue a um app ARI (ex.: Custom Destination com Stasis): quem atendeu vem no dstchannel
            if bill > 0:
                conversa = int(bill or 0)
                desf, detalhe = 'ATENDIDA', u'Atendida no app (Stasis)'
                m = RX_RAMAL.match(dch)
                if m:
                    ramal = m.group(1)
                    atendente = nomes.get(ramal) or ramal
            else:
                desf, detalhe = 'OUTRO', u'App (Stasis) não atendeu'
                espera = int(dur or 0)  # quanto tempo o cliente esperou ate desligar ou o PBX de origem desistir
        elif bill > 0 and app == 'Dial':
            desf, detalhe = 'ATENDIDA', u'Atendida direto no ramal'
        else:
            desf, detalhe = 'OUTRO', u'%s / %s' % (ctx, app)
        if desf == 'ATENDIDA' and not trilha:
            m = RX_RAMAL.match(dch)
            if m and not ramal:
                ramal = m.group(1)
            trilha = [{'t': 'at', 'fila': fila, 'ramal': ramal, 'ini': str(cd), 'conv': conv_at if conv_at is not None else int(bill or 0)}] if ramal else []
        origem = src or ''
        norm = normaliza(origem) if digitos(origem) else ''
        out.append((u, cd, tronco[:32], (did or '')[:50], origem[:40], norm[-8:] if len(norm) >= 8 else '',
                    desf, detalhe[:80], fila, filas_nome.get(fila, fila)[:40], atendente[:80], espera, dur, conversa,
                    ramal[:20], conv_at, para[:20], json.dumps(trilha, separators=(',', ':')) if trilha else None, (ch or '')[:80]))
    grava_entradas(cur, out)
    db.commit()
    # na proxima execucao basta reavaliar as ultimas 2 horas
    st['entrada_desde'] = (datetime.datetime.now() - datetime.timedelta(hours=2)).strftime('%Y-%m-%d %H:%M:%S')
    return len(out) + n_orf

def atualiza_retornos(db):
    cur = db.cursor()
    cur.execute("""
      UPDATE entrada e SET
        tentativa_em = (SELECT MIN(s.inicio) FROM saida s WHERE s.num8 = e.num8 AND s.inicio > e.inicio),
        retorno_em   = (SELECT MIN(s.inicio) FROM saida s WHERE s.num8 = e.num8 AND s.inicio > e.inicio AND s.resultado = 'COMPLETADA'),
        atendido_depois_em = (SELECT MIN(x.inicio) FROM (SELECT num8, inicio FROM entrada WHERE desfecho = 'ATENDIDA'
                               AND inicio >= NOW() - INTERVAL 40 DAY) x WHERE x.num8 = e.num8 AND x.inicio > e.inicio)
      WHERE e.desfecho NOT IN ('ATENDIDA') AND e.num8 <> '' AND e.inicio >= NOW() - INTERVAL 35 DAY""")
    db.commit()

def status(db, k, v):
    cur = db.cursor()
    cur.execute("REPLACE INTO coletor_status (k,v,atualizado) VALUES (%s,%s,NOW())", (k, v))
    db.commit()

# ---------------------------------------------------------------- main
def main():
    if not os.path.isdir(STATE_DIR):
        os.makedirs(STATE_DIR)
    lk = open(LOCK, 'w')
    try:
        fcntl.flock(lk, fcntl.LOCK_EX | fcntl.LOCK_NB)
    except IOError:
        return  # execucao anterior ainda rodando
    t0 = time.time()
    st = carrega_estado()
    db = MySQLdb.connect(host='localhost', user=C('db_usuario'), passwd=C('db_senha'), db=ARGS.banco,
                         charset='utf8', use_unicode=True)
    cur = db.cursor()
    cur.execute("SELECT extension, name FROM asterisk.users")
    nomes = dict(cur.fetchall())
    cur.execute("SELECT extension, descr FROM asterisk.queues_config")
    filas_nome = dict(cur.fetchall())
    # membros fixos de cada fila (define os ramais de quem so pode ver algumas filas)
    membros = {}
    try:
        cur.execute("SELECT id, data FROM asterisk.queues_details WHERE keyword = 'member'")
        for fid, data in cur.fetchall():
            m = re_agente.match(data or '')
            if m and m.group(1) not in membros.setdefault(fid, []):
                membros[fid].append(m.group(1))
    except MySQLdb.Error as ex:
        membros = None
        sys.stderr.write('%s aviso: sem leitura de asterisk.queues_details (%r)\n' % (datetime.datetime.now(), ex))

    saidas = Saidas(st.get('pendentes'))
    garante_ura(db)
    ura = Ura(st.get('ura_pend'))
    if not st.get('ura_hist'):
        historico_ura(st, ura)
    processa_full(st, Leitor(saidas, ura))
    saidas.fecha(datetime.datetime.now())
    garante_colunas_saida(db)
    n_s = grava_saidas(db, saidas.prontos, nomes)
    st['pendentes'] = saidas.calls
    ura.fecha(datetime.datetime.now())
    n_u = grava_ura(db, ura.prontos)
    st['ura_pend'] = ura.calls
    # menu de cada URA (opcao -> destino), para a tela mostrar o nome de cada opcao
    try:
        cur.execute("SELECT d.id, d.name, e.selection, e.dest FROM asterisk.ivr_details d LEFT JOIN asterisk.ivr_entries e ON e.ivr_id = d.id")
        menu = {}
        for iid, nome, sel, dest in cur.fetchall():
            x = menu.setdefault(str(iid), {'nome': nome or '', 'opcoes': {}})
            if sel is not None:
                x['opcoes'][str(sel)] = dest or ''
        status(db, 'ura_menu', json.dumps(menu))
    except MySQLdb.Error as ex:
        sys.stderr.write('%s aviso: sem leitura das URAs (%r)\n' % (datetime.datetime.now(), ex))

    n_q = processa_queue_log(st, db)
    troncos, troncos_ativos, desconhecidos, maxchans = atualiza_troncos(st, db)
    garante_colunas(st, db)
    corrige_tentativas_sem_status(db)
    n_e = processa_entradas(st, db, filas_nome, troncos, nomes)
    atualiza_retornos(db)
    liga_ura_entrada(db)
    db.cursor().execute("DELETE FROM login_falha WHERE ts < NOW() - INTERVAL 1 DAY")
    db.commit()
    salva_estado(st)
    status(db, 'filas', json.dumps(filas_nome))
    status(db, 'ramais', json.dumps(nomes))
    if membros is not None:
        status(db, 'membros', json.dumps(membros))
    status(db, 'troncos', json.dumps({'entrada': troncos, 'status': troncos_ativos, 'maxchans': maxchans}))
    status(db, 'canais_desconhecidos', json.dumps(desconhecidos))
    status(db, 'ultima_coleta','saidas=%d fila=%d entradas=%d ura=%d em %.1fs' % (n_s, n_q, n_e, n_u, time.time() - t0))
    db.close()

if __name__ == '__main__':
    try:
        main()
    except Exception as ex:
        sys.stderr.write('%s erro: %r\n' % (datetime.datetime.now(), ex))
        import traceback
        traceback.print_exc()
        sys.exit(1)
