<?php
// Ponte do painel com o FreePBX: le e grava ramais e membros de fila do jeito que o proprio FreePBX grava
// (mesmo banco "asterisk" e, para criar ramal, a API do modulo Core). Roda como o usuario do Apache (asterisk),
// chamado pela api.php com um JSON na entrada padrao; devolve JSON. Nao e acessivel pela web (fica em /opt).
//
// Acoes: estado | ramal_criar | ramal_editar | fila_editar
// Depois de gravar, aplica a configuracao (fwconsole reload), igual ao botao "Apply Config".

// contextos aceitos para o ramal (o "tipo"): a api.php manda os de ramal_contextos do painel.ini
$PNL_CONTEXTOS = array('from-internal');

function pnl_sai($d, $cod = 0) { echo json_encode($d, JSON_UNESCAPED_UNICODE); exit($cod); }
function pnl_falha($msg) { pnl_sai(array('erro' => $msg), 1); }

$ent = json_decode(stream_get_contents(STDIN), true);
if (!is_array($ent) || empty($ent['acao'])) pnl_falha('pedido inválido');
if (!empty($ent['contextos']) && is_array($ent['contextos'])) $PNL_CONTEXTOS = array_values(array_map('strval', $ent['contextos']));

// credenciais do banco do FreePBX (mesmo arquivo que o FreePBX usa)
function pnl_cfg_freepbx() {
    $t = @file_get_contents('/etc/freepbx.conf');
    if ($t === false) pnl_falha('sem acesso a /etc/freepbx.conf');
    $c = array();
    foreach (array('AMPDBUSER', 'AMPDBPASS', 'AMPDBHOST', 'AMPDBNAME') as $k) {
        if (preg_match('/\$amp_conf\[\s*[\'"]' . $k . '[\'"]\s*\]\s*=\s*[\'"]([^\'"]*)[\'"]/', $t, $m)) $c[$k] = $m[1];
    }
    return $c;
}
function pnl_db() {
    static $p = null;
    if ($p) return $p;
    $c = pnl_cfg_freepbx();
    $p = new PDO('mysql:host=' . (isset($c['AMPDBHOST']) ? $c['AMPDBHOST'] : 'localhost') . ';dbname=' . (isset($c['AMPDBNAME']) ? $c['AMPDBNAME'] : 'asterisk') . ';charset=utf8',
                 isset($c['AMPDBUSER']) ? $c['AMPDBUSER'] : 'freepbxuser', isset($c['AMPDBPASS']) ? $c['AMPDBPASS'] : '',
                 array(PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC));
    return $p;
}
function pnl_q($sql, $a = array()) { $s = pnl_db()->prepare($sql); $s->execute($a); return $s; }

function pnl_valida_ramal($r) {
    $r = (string)$r;
    if (!preg_match('/^[1-9][0-9]{1,5}$/', $r)) pnl_falha('Ramal inválido: use só números (2 a 6 dígitos).');
    return $r;
}
function pnl_valida_nome($n) {
    $n = trim(preg_replace('/\s+/', ' ', (string)$n));
    if ($n === '' || mb_strlen($n, 'UTF-8') > 50) pnl_falha('Informe o nome (até 50 caracteres).');
    if (preg_match('/[<>"\\\\;]/', $n)) pnl_falha('O nome não pode ter os caracteres < > " \\ ;');
    return $n;
}
function pnl_valida_tipo($t) {
    global $PNL_CONTEXTOS;
    if (!in_array((string)$t, $PNL_CONTEXTOS, true)) pnl_falha('Tipo inválido.');
    return (string)$t;
}
function pnl_tipo_de($ctx) { global $PNL_CONTEXTOS; return in_array($ctx, $PNL_CONTEXTOS, true) ? $ctx : 'outro'; }

function pnl_estado() {
    $ramais = array();
    foreach (pnl_q("SELECT u.extension, u.name, d.tech, s.data ctx FROM users u LEFT JOIN devices d ON d.id = u.extension
                LEFT JOIN sip s ON s.id = u.extension AND s.keyword = 'context' ORDER BY u.extension + 0") as $r) {
        $ramais[] = array('ramal' => (string)$r['extension'], 'nome' => (string)$r['name'], 'tech' => (string)$r['tech'],
                          'contexto' => (string)$r['ctx'], 'tipo' => pnl_tipo_de((string)$r['ctx']));
    }
    $filas = array();
    foreach (pnl_q("SELECT extension, descr FROM queues_config ORDER BY extension + 0") as $r) {
        $filas[(string)$r['extension']] = array('fila' => (string)$r['extension'], 'nome' => (string)$r['descr'], 'ramais' => array());
    }
    foreach (pnl_q("SELECT id, data FROM queues_details WHERE keyword = 'member' ORDER BY id, flags") as $r) {
        if (isset($filas[$r['id']]) && preg_match('#^(?:Local|PJSIP|SIP)/(\d+)#', $r['data'], $m)) $filas[$r['id']]['ramais'][] = $m[1];
    }
    $pend = pnl_q("SELECT value FROM admin WHERE variable = 'need_reload'")->fetch();
    return array('ramais' => $ramais, 'filas' => array_values($filas), 'aplicar_pendente' => $pend && $pend['value'] === 'true');
}

function pnl_aplica() {
    $out = array(); $rc = 0;
    @chdir('/tmp');   // o fwconsole reclama quando nao consegue ler a pasta atual
    exec('/usr/sbin/fwconsole reload 2>&1', $out, $rc);
    $out = array_values(array_filter($out, function ($l) { return strpos($l, 'running directory') === false && trim($l) !== ''; }));
    $txt = trim(implode("\n", array_slice($out, -3)));
    if ($rc !== 0) pnl_falha('Gravado no FreePBX, mas o "Apply Config" falhou: ' . $txt . '. Aplique pelo FreePBX.');
    return $txt;
}

// trava: duas alteracoes ao mesmo tempo nao se atropelam
$trava = fopen('/tmp/painel-freepbx.lock', 'c');
flock($trava, LOCK_EX);

try {
    $a = $ent['acao'];
    if ($a === 'estado') pnl_sai(pnl_estado());

    if ($a === 'ramal_criar') {
        $r = pnl_valida_ramal(isset($ent['ramal']) ? $ent['ramal'] : '');
        $nome = pnl_valida_nome(isset($ent['nome']) ? $ent['nome'] : '');
        $ctx = pnl_valida_tipo(isset($ent['tipo']) ? $ent['tipo'] : '');
        $senha = (string)(isset($ent['senha']) ? $ent['senha'] : '');
        if (!preg_match('/^[A-Za-z0-9]{12,40}$/', $senha)) pnl_falha('Senha do ramal inválida.');
        if (pnl_q("SELECT 1 FROM users WHERE extension = ?", array($r))->fetch() || pnl_q("SELECT 1 FROM devices WHERE id = ?", array($r))->fetch())
            pnl_falha('O ramal ' . $r . ' já existe no FreePBX.');
        if (pnl_q("SELECT 1 FROM queues_config WHERE extension = ?", array($r))->fetch()) pnl_falha('O número ' . $r . ' já é de uma fila.');
        // API do modulo Core, como o "Quick Create Extension" faz por dentro: valores padrao do FreePBX para o
        // dispositivo PJSIP e para o usuario, com a senha e o contexto escolhidos. Se algo falhar, desfaz.
        $bootstrap_settings = array('freepbx_auth' => false);
        include '/etc/freepbx.conf';
        $core = \FreePBX::Core();
        $disp = $core->generateDefaultDeviceSettings('pjsip', $r, $nome);
        $disp['secret']['value'] = $senha;
        $disp['context']['value'] = $ctx;
        if (isset($disp['max_contacts'])) $disp['max_contacts']['value'] = 1;
        try {
            if (!$core->addDevice($r, 'pjsip', $disp)) pnl_falha('O FreePBX recusou o dispositivo ' . $r . '.');
            if (!$core->addUser($r, $core->generateDefaultUserSettings($r, $nome))) throw new Exception('o FreePBX recusou o usuário ' . $r);
        } catch (Exception $e) {
            try { $core->delUser($r); } catch (Exception $e2) { /* nada a desfazer */ }
            try { $core->delDevice($r); } catch (Exception $e2) { /* nada a desfazer */ }
            pnl_falha('O FreePBX recusou o ramal ' . $r . ': ' . $e->getMessage() . ' (nada foi gravado).');
        }
        pnl_q("UPDATE sip SET data = ? WHERE id = ? AND keyword = 'context'", array($ctx, $r));
        if (function_exists('needreload')) needreload();
        pnl_sai(array('ok' => true, 'ramal' => $r, 'aplicado' => pnl_aplica()));
    }

    if ($a === 'ramal_editar') {
        $r = pnl_valida_ramal(isset($ent['ramal']) ? $ent['ramal'] : '');
        $u = pnl_q("SELECT name FROM users WHERE extension = ?", array($r))->fetch();
        if (!$u) pnl_falha('O ramal ' . $r . ' não existe no FreePBX.');
        $mudou = array();
        if (isset($ent['nome'])) {
            $nome = pnl_valida_nome($ent['nome']);
            if ($nome !== $u['name']) {
                pnl_q("UPDATE users SET name = ? WHERE extension = ?", array($nome, $r));
                pnl_q("UPDATE devices SET description = ? WHERE id = ?", array($nome, $r));
                pnl_q("UPDATE sip SET data = ? WHERE id = ? AND keyword = 'callerid'", array($nome . ' <' . $r . '>', $r));
                $mudou[] = 'nome: ' . $u['name'] . ' → ' . $nome;
            }
        }
        if (isset($ent['tipo'])) {
            $ctx = pnl_valida_tipo($ent['tipo']);
            $at = pnl_q("SELECT data FROM sip WHERE id = ? AND keyword = 'context'", array($r))->fetch();
            if (!$at) pnl_falha('O ramal ' . $r . ' não é PJSIP: mude o tipo pelo FreePBX.');
            if ($at['data'] !== $ctx) {
                pnl_q("UPDATE sip SET data = ? WHERE id = ? AND keyword = 'context'", array($ctx, $r));
                $mudou[] = 'contexto: ' . $at['data'] . ' → ' . $ctx;
            }
        }
        if (!$mudou) pnl_sai(array('ok' => true, 'mudou' => array()));
        pnl_q("UPDATE admin SET value = 'true' WHERE variable = 'need_reload'");
        pnl_sai(array('ok' => true, 'mudou' => $mudou, 'aplicado' => pnl_aplica()));
    }

    if ($a === 'fila_editar') {
        $f = (string)(isset($ent['fila']) ? $ent['fila'] : '');
        $fq = pnl_q("SELECT descr FROM queues_config WHERE extension = ?", array($f))->fetch();
        if (!$fq) pnl_falha('A fila ' . $f . ' não existe no FreePBX.');
        $novos = array();
        foreach ((isset($ent['ramais']) && is_array($ent['ramais']) ? $ent['ramais'] : array()) as $x) $novos[pnl_valida_ramal($x)] = true;
        $novos = array_keys($novos);
        sort($novos);
        foreach ($novos as $x) if (!pnl_q("SELECT 1 FROM users WHERE extension = ?", array($x))->fetch()) pnl_falha('O ramal ' . $x . ' não existe no FreePBX.');
        // mantem a penalidade de quem ja era membro (o numero depois da virgula)
        $pen = array(); $antes = array();
        foreach (pnl_q("SELECT data FROM queues_details WHERE id = ? AND keyword = 'member'", array($f)) as $m) {
            if (preg_match('#^Local/(\d+)@from-queue/n,(\d+)#', $m['data'], $mm)) { $pen[$mm[1]] = $mm[2]; $antes[] = $mm[1]; }
        }
        $mudou = array();
        if (isset($ent['nome'])) {
            $nome = pnl_valida_nome($ent['nome']);
            if ($nome !== $fq['descr']) { pnl_q("UPDATE queues_config SET descr = ? WHERE extension = ?", array($nome, $f)); $mudou[] = 'nome: ' . $fq['descr'] . ' → ' . $nome; }
        }
        sort($antes);
        if ($antes !== $novos) {
            pnl_db()->beginTransaction();
            pnl_q("DELETE FROM queues_details WHERE id = ? AND keyword = 'member'", array($f));
            foreach ($novos as $i => $x) {
                pnl_q("INSERT INTO queues_details (id, keyword, data, flags) VALUES (?, 'member', ?, ?)",
                  array($f, 'Local/' . $x . '@from-queue/n,' . (isset($pen[$x]) ? $pen[$x] : 0), $i));
            }
            pnl_db()->commit();
            $ent_ = array_diff($novos, $antes); $sai_ = array_diff($antes, $novos);
            if ($ent_) $mudou[] = 'entraram: ' . implode(', ', $ent_);
            if ($sai_) $mudou[] = 'saíram: ' . implode(', ', $sai_);
        }
        if (!$mudou) pnl_sai(array('ok' => true, 'mudou' => array()));
        pnl_q("UPDATE admin SET value = 'true' WHERE variable = 'need_reload'");
        pnl_sai(array('ok' => true, 'mudou' => $mudou, 'aplicado' => pnl_aplica()));
    }
    pnl_falha('ação desconhecida');
} catch (Exception $e) {
    if (pnl_db()->inTransaction()) pnl_db()->rollBack();
    pnl_falha('Erro no FreePBX: ' . $e->getMessage());
}
