/* Aba Ao vivo: modo Supervisor (central de monitoramento) e modo TV / wallboard.
   Usa os dados de api.php?f=live (a cada 3 s, pelo app.js) e, sob demanda, f=desempenho e f=retornos.
   Formulas dos indicadores: INDICADORES.md. Nada aqui inventa numero: sem dado, a tela diz que nao ha. */
(function () {
  'use strict';
  var P = window.Painel;
  // carregado tambem para a aba Configuracoes (Limites e metas), mesmo sem a aba Ao vivo
  if (!P || !(document.getElementById('aba-vivo') || document.getElementById('aba-config'))) return;
  var $ = P.$, $$ = P.$$, esc = P.esc, n = P.n, dur = P.dur, estado = P.estado, cartao = P.cartao, lk = P.lk, D = P.D;
  var ADMIN = document.body.getAttribute('data-admin') === '1';
  // Administrador e Supervisor mudam alertas (Supervisor: so das filas dele), marcam retornos e o caminho do tvnviewer
  var CONFIG = document.body.getAttribute('data-config') === '1';
  var RESTRITO = P.RESTRITO;
  var SECOES = ['geral', 'ativas', 'filas', 'desempenho', 'retornar', 'ura', 'saude'];   // Limites e metas: aba Configurações
  // Ramais (situacao de cada ramal agora, desenhado por app.js): para quem tem a permissao "Ramais"
  var RAMAIS = document.body.getAttribute('data-ramais') === '1';
  if (RAMAIS) SECOES.push('ramais');

  var st = {
    modo: localStorage.getItem('painel-modo') === 'tv' ? 'tv' : 'sup',
    sec: localStorage.getItem('painel-sv-sec') || 'geral',
    // filtro de filas (selecao multipla; vazia = todas). Le tambem o filtro antigo de uma fila so.
    filas: (localStorage.getItem('painel-sv-filas') != null ? localStorage.getItem('painel-sv-filas') : localStorage.getItem('painel-sv-fila') || '')
      .split(',').filter(function (x) { return x !== ''; }),
    som: localStorage.getItem('painel-sv-som') === '1', somNv: 0, somT: 0,
    atendente: '', busca: '',
    ord: {},
    des: { horas: +localStorage.getItem('painel-sv-horas') || 6, d: null, t: 0, chave: '', carregando: false, erro: null, desenhado: null },
    ret: { dias: +localStorage.getItem('painel-sv-ret-dias') || 2, sit: 'ABERTAS', d: null, t: 0, carregando: false, erro: null, conf: '' },
    montado: '', limDesenhado: false, ultimoD: null
  };
  if (SECOES.indexOf(st.sec) < 0) st.sec = 'geral';

  // ============================================================ utilidades
  function soDig(s) { return String(s || '').replace(/\D/g, ''); }
  function pctN(a, b) { return +b ? 100 * a / b : null; }
  // uma casa decimal: com metas de 5% ou 10%, "5%" arredondado esconderia um 5,4% que ja passou do limite
  function pctTxt(v) { return v == null ? '—' : (Math.round(v * 10) / 10).toLocaleString('pt-BR') + '%'; }
  function dh(t) { return t ? t.substr(8, 2) + '/' + t.substr(5, 2) + ' ' + t.substr(11, 5) : ''; }
  function hm(t) { return t ? t.substr(11, 5) : ''; }
  var PIOR = { ok: 0, azul: 0, neutro: 0, alerta: 1, critico: 2 };
  function pior(a, b) { return (PIOR[b] || 0) > (PIOR[a] || 0) ? b : a; }
  // maior valor pior: v >= cr critico, v >= at alerta
  function nivelAlto(v, at, cr) { return v == null ? 'neutro' : v >= cr ? 'critico' : v >= at ? 'alerta' : 'ok'; }
  // metas do tipo "no maximo X" (abandono, espera media, transferencia): o proprio X ainda e normal; so o que passa dele alerta
  function nivelAcima(v, at, cr) { return v == null ? 'neutro' : v > cr ? 'critico' : v > at ? 'alerta' : 'ok'; }
  // metas do tipo "no minimo X" (nivel de servico, taxa de atendimento): abaixo da meta atencao, abaixo do critico critico
  function nivelMeta(v, meta, cr) { return v == null ? 'neutro' : v < cr ? 'critico' : v < meta ? 'alerta' : 'ok'; }
  var ROT_NIVEL = { ok: 'Normal', alerta: 'Atenção', critico: 'Crítico', neutro: 'Indisponível', azul: 'Informação' };
  function dica(t) { return ' data-dica="' + esc(t) + '"'; }
  function svg(path) { return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + path + '"/></svg>'; }
  var IC = {
    fone: 'M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1A17 17 0 0 1 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.3.2 2.5.6 3.6.1.3 0 .7-.2 1l-2.3 2.2z',
    alvo: 'M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2zm0 18a8 8 0 1 1 8-8 8 8 0 0 1-8 8zm0-14a6 6 0 1 0 6 6 6 6 0 0 0-6-6zm0 10a4 4 0 1 1 4-4 4 4 0 0 1-4 4zm0-6a2 2 0 1 0 2 2 2 2 0 0 0-2-2z',
    relogio: 'M12 2a10 10 0 1 0 10 10A10 10 0 0 0 12 2zm0 18a8 8 0 1 1 8-8 8 8 0 0 1-8 8zm.5-13H11v6l5.2 3.2.8-1.3-4.5-2.7z',
    pessoas: 'M16 11a3 3 0 1 0-3-3 3 3 0 0 0 3 3zm-8 0a3 3 0 1 0-3-3 3 3 0 0 0 3 3zm0 2c-2.3 0-7 1.2-7 3.5V19h14v-2.5C15 14.2 10.3 13 8 13zm8 0h-1.1a4.6 4.6 0 0 1 2.1 3.5V19h6v-2.5c0-2.3-4.7-3.5-7-3.5z',
    onda: 'M3 12h3l2-6 4 12 3-9 2 3h4v2h-5l-1-1.5-3 9-4-12-1.5 4.5H3z',
    tv: 'M21 3H3a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h5v2h8v-2h5a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2zm0 14H3V5h18z'
  };

  // tabela com ordenacao (clique no titulo da coluna). cols: {t, n, v(l), o(l) valor de ordenacao, dica}
  function tab(id, cols, linhas, vazio, clsFn, attrFn) {
    if (!linhas.length) return '<p class="vazio sv-vazio">' + esc(vazio || 'Nada agora.') + '</p>';
    var o = st.ord[id], ls = linhas.slice();
    if (o && cols[o.i] && cols[o.i].o) {
      var f = cols[o.i].o;
      ls.sort(function (a, b) {
        var x = f(a), y = f(b);
        if (x == null && y == null) return 0;
        if (x == null) return 1;
        if (y == null) return -1;
        var c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'pt-BR');
        return o.d * c;
      });
    }
    var h = '<table class="sv-tab"><thead><tr>' + cols.map(function (c, i) {
      var cl = c.n ? ' class="n"' : '';
      var ttl = esc(c.t) + (c.dica ? ' <i class="sv-info" aria-hidden="true">ⓘ</i>' : '');
      if (!c.o) return '<th' + cl + (c.dica ? dica(c.dica) : '') + '>' + ttl + '</th>';
      var sel = o && o.i === i, seta = sel ? (o.d > 0 ? ' ▲' : ' ▼') : '';
      return '<th' + cl + (sel ? ' aria-sort="' + (o.d > 0 ? 'ascending' : 'descending') + '"' : '') + (c.dica ? dica(c.dica) : '') +
        '><button type="button" class="sv-ord" data-ord="' + id + ':' + i + '">' + ttl + '<span class="sv-seta">' + seta + '</span></button></th>';
    }).join('') + '</tr></thead><tbody>';
    ls.forEach(function (l) {
      var cl = clsFn ? clsFn(l) : '';
      h += '<tr' + (cl ? ' class="' + cl + '"' : '') + (attrFn ? ' ' + attrFn(l) : '') + '>' + cols.map(function (c) {
        return '<td' + (c.n ? ' class="n"' : '') + '>' + c.v(l) + '</td>';
      }).join('') + '</tr>';
    });
    return h + '</tbody></table>';
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('[data-ord]') : null;
    if (!b) return;
    var p = b.getAttribute('data-ord').split(':'), id = p[0], i = +p[1], o = st.ord[id];
    st.ord[id] = o && o.i === i ? { i: i, d: -o.d } : { i: i, d: 1 };
    redesenha();
  });

  // ============================================================ filtro de filas
  function temFila(f) { return !st.filas.length || st.filas.indexOf(String(f)) >= 0; }
  function umaFila() { return st.filas.length === 1 ? st.filas[0] : ''; }
  function gravaFilas() { localStorage.setItem('painel-sv-filas', st.filas.join(',')); }
  function txtFilas(todas) {
    if (!st.filas.length) return 'Todas';
    var nm = todas.filter(function (f) { return st.filas.indexOf(String(f.fila)) >= 0; }).map(function (f) { return f.nome; });
    return nm.length <= 2 ? nm.join(', ') : nm.length + ' filas';
  }
  function desenhaFiltroFilas(todas) {
    var l = $('#sv-ms-l');
    if (!l) return;
    var h = todas.map(function (f) {
      return '<label class="chk"><input type="checkbox" data-ms-fila="' + esc(f.fila) + '"> ' + esc(f.nome) + '</label>';
    }).join('') || '<p class="mudo">Nenhuma fila.</p>';
    if (l.getAttribute('data-h') !== h) { l.innerHTML = h; l.setAttribute('data-h', h); }
    $$('[data-ms-fila]', l).forEach(function (i) { i.checked = st.filas.indexOf(i.getAttribute('data-ms-fila')) >= 0; });
    $('#sv-ms-txt').textContent = txtFilas(todas);
    $('#sv-ms-b').classList.toggle('sel', st.filas.length > 0);
  }
  function abreFiltroFilas(abre) {
    var p = $('#sv-ms-p'), b = $('#sv-ms-b');
    if (!p) return;
    p.hidden = !abre; b.setAttribute('aria-expanded', String(abre));
  }

  // ============================================================ aviso sonoro
  // toca quando o total de aguardando ou a maior espera (das filas do filtro) passa do limite de atencao;
  // o nivel critico toca tres vezes num tom mais agudo. Repete a cada "som_repetir_s" enquanto continuar estourado.
  function nivelSom(c) {
    var L = c.L;
    var nv = pior(nivelAlto(c.aguardando, L.aguardando_atencao, L.aguardando_critico),
                  c.aguardando ? nivelAlto(c.maior, L.espera_atencao_s, L.espera_critico_s) : 'ok');
    // cada fila com os limites dela (o Supervisor pode ter apertado ou afrouxado os da fila)
    c.filas.forEach(function (x) {
      if (!x.f.esperando) return;
      nv = pior(nv, pior(nivelAlto(x.f.esperando, x.L.aguardando_atencao, x.L.aguardando_critico),
                         nivelAlto(x.f.maior_espera, x.L.espera_atencao_s, x.L.espera_critico_s)));
    });
    return PIOR[nv] || 0;
  }
  function verificaSom(c) {
    var nv = nivelSom(c), agora = Date.now(), rep = (+c.L.som_repetir_s || 0) * 1000;
    if (!st.som || !nv) { st.somNv = st.som ? nv : 0; return; }
    if (nv > st.somNv || (rep && agora - st.somT >= rep)) {
      P.bip(nv === 2 ? 3 : 1, nv === 2 ? 1175 : 880);
      st.somT = agora;
    }
    st.somNv = nv;
  }
  function botaoSom(id) {
    return '<button type="button" class="btn peq sv-som" id="' + id + '" data-som aria-pressed="' + st.som + '"' +
      ' title="Toca um som neste computador quando as chamadas aguardando ou a maior espera passarem do limite (Limites e metas). Vale para as filas do filtro.">' +
      (st.som ? '🔔 Aviso sonoro ligado' : '🔕 Aviso sonoro') + '</button>';
  }
  function marcaSom() {
    $$('[data-som]').forEach(function (b) {
      b.setAttribute('aria-pressed', String(st.som));
      b.textContent = st.som ? '🔔 Aviso sonoro ligado' : '🔕 Aviso sonoro';
    });
  }

  // ============================================================ limites por fila
  // d.limites = padrao geral; d.limites_fila[fila] = so o que a fila muda (Supervisor/Administrador)
  function limFila(d, fila) {
    var o = (d.limites_fila || {})[fila], L = {};
    Object.keys(d.limites).forEach(function (k) { L[k] = d.limites[k]; });
    if (o) Object.keys(o).forEach(function (k) { L[k] = o[k]; });
    return L;
  }
  // limites de uma visao com varias filas (totais do topo, TV, desempenho): se todas as filas usam o mesmo valor, vale ele;
  // se diferem, vale o padrao geral
  function limVista(d, filas) {
    var L = limFila(d, null), lf = d.limites_fila || {};
    (d.limites_por_fila || []).forEach(function (k) {
      var vs = filas.map(function (f) { var o = lf[f]; return o && o[k] != null ? o[k] : d.limites[k]; });
      if (vs.length && vs.every(function (v) { return v === vs[0]; })) L[k] = vs[0];
    });
    return L;
  }
  function filasDoFiltro(d) {
    return filasVisiveis(d).filter(function (f) { return temFila(f.fila); }).map(function (f) { return String(f.fila); });
  }

  // ============================================================ calculos
  function filasVisiveis(d) {
    // a fila interna "default" do Asterisk (sem nome e sem membros) nao aparece
    return d.filas.filter(function (f) { return f.nome !== f.fila || f.membros > 0 || f.esperando > 0; })
      .sort(function (x, y) { return x.nome.localeCompare(y.nome); });
  }
  function hojeFila(d, f) {
    var h = (d.filas_hoje || {})[f];
    h = h || { total: 0, atendidas: 0, abandonos: 0, aband_curtos: 0, no_sla: 0, esp_soma: 0, esp_max: null, conv_soma: 0, repassadas: 0, ontem: null };
    // transferencia: as filas que transferem por funcao (ex.: triagem) ficam fora da conta
    var fora = semTransf(d, f);
    var x = {};
    Object.keys(h).forEach(function (k) { x[k] = h[k]; });
    x.at_tr = fora ? 0 : h.atendidas; x.rep_tr = fora ? 0 : h.repassadas; x.sem_transf = fora;
    return x;
  }
  function semTransf(d, f) {
    var l = String(d.limites.transf_filas_excluir || '');
    return l !== '' && l.split(',').indexOf(String(f)) >= 0;
  }
  // elegiveis (base) = entraram em fila − abandonos curtos. Sobre ela: nivel de servico (atendidas em ate T), taxa de atendimento
  // e abandono (sem os curtos). ASA = espera das atendidas ÷ atendidas; AHT = (conversa do atendente + espera) ÷ atendidas;
  // transferencia = transferidas ÷ atendidas, sem as filas da lista "fora da meta de transferencia". Ver docs/INDICADORES.md.
  function taxas(h) {
    var base = h.total - h.aband_curtos;
    return { base: base, sla: pctN(h.no_sla, base), atend: pctN(h.atendidas, base), aband: pctN(h.abandonos - h.aband_curtos, base),
             asa: h.atendidas ? h.esp_soma / h.atendidas : null, aht: h.atendidas ? (h.conv_soma + h.esp_soma) / h.atendidas : null,
             transf: h.at_tr ? pctN(h.rep_tr, h.at_tr) : null, at_tr: h.at_tr || 0, rep_tr: h.rep_tr || 0, atendidas: h.atendidas };
  }
  function soma(hs) {
    var t = { total: 0, atendidas: 0, abandonos: 0, aband_curtos: 0, no_sla: 0, esp_soma: 0, esp_max: null, conv_soma: 0, repassadas: 0, at_tr: 0, rep_tr: 0, ontem: { total: 0, no_sla: 0, aband_curtos: 0, abandonos: 0 } };
    hs.forEach(function (h) {
      ['total', 'atendidas', 'abandonos', 'aband_curtos', 'no_sla', 'esp_soma', 'conv_soma', 'repassadas', 'at_tr', 'rep_tr'].forEach(function (k) { t[k] += +h[k] || 0; });
      if (h.esp_max != null) t.esp_max = Math.max(t.esp_max || 0, h.esp_max);
      if (h.ontem) ['total', 'no_sla', 'aband_curtos', 'abandonos'].forEach(function (k) { t.ontem[k] += +h.ontem[k] || 0; });
    });
    return t;
  }
  // com menos chamadas que a amostra minima o valor aparece, mas sem alerta
  function nivelSla(v, base, L) {
    if (v == null) return 'neutro';
    return base < L.amostra_minima ? 'ok' : nivelMeta(v, L.sla_meta, L.sla_critico);
  }
  function nivelAtend(v, base, L) {
    if (v == null) return 'neutro';
    return base < L.amostra_minima ? 'ok' : nivelMeta(v, L.atendimento_meta, L.atendimento_critico);
  }
  function nivelAband(v, base, L) {
    if (v == null) return 'neutro';
    return base < L.amostra_minima ? 'ok' : nivelAcima(v, L.abandono_atencao, L.abandono_critico);
  }
  function nivelAsa(v, n_, L) {
    if (v == null) return 'neutro';
    return n_ < L.amostra_minima ? 'ok' : nivelAcima(v, L.asa_atencao_s, L.asa_critico_s);
  }
  function nivelTransf(v, n_, L) {
    if (v == null) return 'neutro';
    return n_ < L.amostra_minima ? 'ok' : nivelAcima(v, L.transf_atencao, L.transf_critico);
  }
  // situacao de uma fila e os motivos (para o realce, o tooltip e os alertas do modo TV)
  function sevFila(f, eq, tx, L) {
    var r = { n: 'ok', motivos: [] };
    function sobe(nv, t) { r.motivos.push({ n: nv, t: t }); r.n = pior(r.n, nv); }
    var ne = nivelAlto(f.maior_espera, L.espera_atencao_s, L.espera_critico_s);
    if (f.esperando && ne !== 'ok') sobe(ne, 'espera de ' + dur(f.maior_espera) + ' (limite ' + dur(ne === 'critico' ? L.espera_critico_s : L.espera_atencao_s) + ')');
    var na = nivelAlto(f.esperando, L.aguardando_atencao, L.aguardando_critico);
    if (na !== 'ok') sobe(na, f.esperando + ' aguardando (limite ' + (na === 'critico' ? L.aguardando_critico : L.aguardando_atencao) + ')');
    if (f.esperando && !eq.livres) sobe(eq.online.length ? 'alerta' : 'critico', eq.online.length ? 'nenhum atendente livre' : 'nenhum atendente online');
    var ns = nivelSla(tx.sla, tx.base, L);
    if (ns === 'alerta' || ns === 'critico') sobe(ns, 'nível de serviço de hoje ' + pctTxt(tx.sla) + ' (meta ' + L.sla_meta + '% em ' + L.sla_segundos + ' s)');
    var nt = nivelAtend(tx.atend, tx.base, L);
    if (nt === 'alerta' || nt === 'critico') sobe(nt, 'taxa de atendimento de hoje ' + pctTxt(tx.atend) + ' (meta ' + L.atendimento_meta + '%)');
    var nq = nivelAsa(tx.asa, tx.atendidas, L);
    if (nq === 'alerta' || nq === 'critico') sobe(nq, 'espera média de hoje ' + dur(tx.asa) + ' (meta até ' + dur(L.asa_atencao_s) + ')');
    var nb = nivelAband(tx.aband, tx.base, L);
    if (nb === 'alerta' || nb === 'critico') sobe(nb, 'abandono de hoje ' + pctTxt(tx.aband) + ' (meta até ' + L.abandono_atencao + '%)');
    return r;
  }
  function calcula(d) {
    var todas = filasVisiveis(d);
    var antes = st.filas.length;
    st.filas = st.filas.filter(function (x) { return todas.some(function (f) { return String(f.fila) === x; }); });
    if (st.filas.length !== antes) gravaFilas();
    var filas = todas.filter(function (f) { return temFila(f.fila); });
    var L = limVista(d, filas.map(function (f) { return String(f.fila); }));
    var linhas = filas.map(function (f) {
      var eq = P.equipeFila(d, f), h = hojeFila(d, f.fila), tx = taxas(h), Lf = limFila(d, String(f.fila));
      return { f: f, eq: eq, h: h, tx: tx, L: Lf, sev: sevFila(f, eq, tx, Lf) };
    });
    var c = { L: L, todas: todas, filas: linhas, aguardando: 0, maior: 0 };
    linhas.forEach(function (x) { c.aguardando += x.f.esperando; c.maior = Math.max(c.maior, x.f.maior_espera); });
    if (st.filas.length) {
      // atendentes de qualquer uma das filas escolhidas, sem contar duas vezes quem esta em mais de uma
      var nomes = linhas.map(function (x) { return x.f.nome; });
      var on = d.agentes.filter(function (a) {
        return P.OFFLINE.indexOf(a.estado) < 0 && a.filas.some(function (nf) { return nomes.indexOf(nf) >= 0; });
      });
      var conta = function (e) { return on.filter(function (a) { return a.estado === e; }).length; };
      c.online = on.length; c.livres = conta('livre'); c.conversa = conta('em conversa'); c.pausa = conta('pausa'); c.tocando = conta('tocando');
    } else {
      var r = P.resumoVivo(d);
      c.online = r.online.length; c.livres = r.livres; c.conversa = r.conversa; c.pausa = r.pausa;
      c.tocando = r.online.filter(function (a) { return a.estado === 'tocando'; }).length;
    }
    // hoje: soma das filas visiveis (respeita o filtro de fila)
    var hs = soma(linhas.map(function (x) { return x.h; }));
    c.hoje = hs; c.tx = taxas(hs);
    var ob = hs.ontem.total - hs.ontem.aband_curtos;
    c.slaOntem = pctN(hs.ontem.no_sla, ob);
    c.ativas = ativas(d, L);
    // so as chamadas das filas escolhidas (com filtro de fila, saem as efetuadas e as que ainda estao na URA, que nao tem fila)
    c.ativasFila = c.ativas.filter(function (a) { return temFila(a.fila); });
    // chamada na fila: cor pela espera com os limites da fila dela
    c.ativas.forEach(function (a) {
      if (a.fase !== 'fila' || !a.fila) return;
      var Lf = limFila(d, a.fila);
      a.nivel = nivelAlto(a.espera != null ? a.espera : a.tempo, Lf.espera_atencao_s, Lf.espera_critico_s);
    });
    return c;
  }

  // ============================================================ chamadas ativas
  function ativas(d, L) {
    var out = [];
    d.em_curso.entrantes.forEach(function (c) {
      out.push({ dir: 'E', numero: c.numero, contato: c.contato || '', atendente: c.atendente || '', ramal: c.ramal || '', transf: c.transferida_por || '', fila: String(c.fila || ''),
                 fila_nome: c.fila_nome || '', tempo: c.duracao, espera: c.espera, conversa: c.conversa, tronco: c.tronco, fase: c.fase });
    });
    d.em_curso.saidas.forEach(function (c) {
      out.push({ dir: 'S', numero: c.numero, contato: '', atendente: c.nome || ('ramal ' + c.ramal), ramal: c.ramal, fila: '', fila_nome: '',
                 tempo: c.duracao, espera: null, conversa: null, tronco: c.tronco, fase: c.estado === 'em conversa' ? 'conversa' : 'chamando' });
    });
    out.forEach(function (c) {
      var conv = c.fase === 'conversa' ? (c.conversa != null ? c.conversa : c.tempo) : null;
      c.longa = conv != null && conv >= L.conversa_longa_s;
      c.nivel = c.fase === 'fila' ? nivelAlto(c.espera != null ? c.espera : c.tempo, L.espera_atencao_s, L.espera_critico_s) : (c.longa ? 'alerta' : 'ok');
    });
    return out;
  }
  function filtraAtivas(l) {
    var dv = soDig(st.busca);
    return l.filter(function (c) {
      if (!temFila(c.fila)) return false;
      if (st.atendente && c.ramal !== st.atendente) return false;
      if (dv && soDig(c.numero).indexOf(dv) < 0) return false;
      if (!dv && st.busca && (c.numero + ' ' + c.contato).toLowerCase().indexOf(st.busca.toLowerCase()) < 0) return false;
      return true;
    });
  }
  var FASE = { conversa: ['azul', 'Em conversa'], fila: ['alerta', 'Na fila'], ura: ['neutro', 'Na URA'], chamando: ['neutro', 'Chamando'], outro: ['neutro', 'Ouvindo mensagem'] };
  function statusAtiva(c) {
    if (c.fase === 'fila') return estado(c.nivel === 'ok' ? 'alerta' : c.nivel, 'Na fila' + (c.nivel === 'critico' ? ' · espera alta' : ''));
    var f = FASE[c.fase] || FASE.outro;
    return estado(c.longa ? 'alerta' : f[0], f[1]) + (c.longa ? ' <span class="etiqueta sv-et-alerta">longa</span>' : '');
  }
  function secAtivas(d, c) {
    var L = c.L, l = filtraAtivas(c.ativas);
    var filtrado = l.length !== c.ativas.length;
    var cols = [
      { t: 'Nº / cliente', o: function (x) { return x.numero; }, v: function (x) {
          return '<span class="sv-dir sv-dir-' + x.dir + '"' + dica(x.dir === 'E' ? 'Recebida' : 'Efetuada por ramal') + '>' + (x.dir === 'E' ? '↙' : '↗') + '</span> ' + esc(x.numero) +
            (x.contato ? '<br><small class="mudo">' + esc(x.contato) + '</small>' : ''); } },
      { t: 'Atendente', o: function (x) { return x.atendente || null; }, v: function (x) { return (x.atendente ? esc(x.atendente) + (x.ramal ? ' <small class="mudo">' + esc(x.ramal) + '</small>' : '') : '<span class="mudo">—</span>') +
        (x.transf ? '<div class="mudo" style="font-size:12px">transferida por ' + esc(x.transf) + '</div>' : ''); } },
      { t: 'Fila', o: function (x) { return x.fila_nome || null; }, v: function (x) { return x.fila_nome ? esc(x.fila_nome) : '<span class="mudo">—</span>'; } },
      { t: 'Tempo', n: 1, o: function (x) { return x.tempo; }, dica: 'Tempo total da chamada desde que entrou no PBX (inclui URA e fila).',
        v: function (x) { return '<span class="' + (x.longa ? 'sv-txt-alerta' : '') + '">' + dur(x.tempo) + '</span>'; } },
      { t: 'Espera', n: 1, o: function (x) { return x.espera; }, dica: 'Na fila: há quanto tempo aguarda. Em conversa: quanto esperou na fila até ser atendida (do registro da fila). “—” quando não passou por fila ou o registro não foi encontrado.',
        v: function (x) { return x.espera == null ? '<span class="mudo">—</span>' : '<span class="' + (x.fase === 'fila' && x.nivel !== 'ok' ? 'sv-txt-' + x.nivel : '') + '">' + dur(x.espera) + '</span>'; } },
      { t: 'Tronco', o: function (x) { return x.tronco; }, v: function (x) { return '<span class="mudo">' + esc(x.tronco) + '</span>'; } },
      { t: 'Status', o: function (x) { return x.fase; }, v: statusAtiva }
    ];
    var corpo = tab('ativas', cols, l, filtrado ? 'Nenhuma chamada ativa com esses filtros.' : 'Nenhuma chamada ativa agora.',
      function (x) { return x.nivel === 'critico' ? 'sv-l-critico' : x.nivel === 'alerta' ? 'sv-l-alerta' : ''; });
    var nE = l.filter(function (x) { return x.dir === 'E'; }).length;
    return cartao('Chamadas ativas', '<div class="rolagem sv-rol">' + corpo + '</div>', { semPad: true,
      sub: '<span class="sv-cont">' + (filtrado ? l.length + ' de ' + c.ativas.length : l.length) + '</span> ' + nE + ' recebidas · ' + (l.length - nE) + ' efetuadas' +
        ' · longa ≥ ' + dur(L.conversa_longa_s) });
  }

  // ============================================================ filas
  function secFilas(d, c) {
    var L = c.L, temAba = !!document.getElementById('aba-filas');
    var cols = [
      { t: 'Fila', o: function (x) { return x.f.nome; }, v: function (x) {
          return '<span class="sv-fila-nm sv-b-' + x.sev.n + '">' + esc(x.f.nome) + '</span>' +
            (x.sev.motivos.length ? ' <span class="sv-motivo"' + dica('<b>' + esc(ROT_NIVEL[x.sev.n]) + '</b><br>' + x.sev.motivos.map(function (m) { return esc(m.t); }).join('<br>')) + '>' +
              estado(x.sev.n, ROT_NIVEL[x.sev.n]) + '</span>' : ''); } },
      { t: 'Aguardando', n: 1, o: function (x) { return x.f.esperando; }, v: function (x) {
          return x.f.esperando ? '<b class="sv-txt-' + nivelAlto(x.f.maior_espera, x.L.espera_atencao_s, x.L.espera_critico_s) + '">' + x.f.esperando + '</b><br><small class="mudo">maior ' + dur(x.f.maior_espera) + '</small>' : '<span class="mudo">0</span>'; } },
      { t: 'Livres', n: 1, o: function (x) { return x.eq.livres; }, v: function (x) { return '<span class="' + (x.f.esperando && !x.eq.livres ? 'sv-txt-critico' : '') + '">' + x.eq.livres + '</span>'; } },
      { t: 'Ocupados', n: 1, o: function (x) { return x.eq.conversa + ocupTocando(x.eq); }, dica: 'Em conversa ou tocando agora.', v: function (x) { return x.eq.conversa + ocupTocando(x.eq); } },
      { t: 'Online', n: 1, o: function (x) { return x.eq.online.length; }, dica: 'Atendentes da fila com telefone registrado (livres, ocupados e em pausa).', v: function (x) {
          return x.eq.online.length + (x.eq.pausa ? ' <small class="mudo">(' + x.eq.pausa + ' pausa)</small>' : ''); } },
      { t: 'Atendidas', n: 1, o: function (x) { return x.h.atendidas; }, dica: 'Hoje, nesta fila.', v: function (x) {
          return lk(n(x.h.atendidas), x.h.atendidas && D('entrada', 'Atendidas hoje · ' + x.f.nome, { fila: x.f.fila, desfecho: 'ATENDIDA' }, { hoje: 1 })); } },
      { t: 'Abandonos', n: 1, o: function (x) { return x.h.abandonos; }, dica: 'Hoje. Entre parênteses: taxa de abandono = abandonos ÷ chamadas que entraram na fila.', v: function (x) {
          var nb = nivelAband(x.tx.aband, x.tx.base, x.L);
          return lk(n(x.h.abandonos), x.h.abandonos && D('entrada', 'Abandonos hoje · ' + x.f.nome, { fila: x.f.fila, desfecho: 'ABANDONO' }, { hoje: 1 })) +
            (x.tx.base ? ' <small class="sv-txt-' + nb + '">(' + pctTxt(x.tx.aband) + ')</small>' : ''); } },
      { t: 'Atendimento', n: 1, o: function (x) { return x.tx.atend; }, dica: 'Hoje: taxa de atendimento = atendidas ÷ elegíveis (entraram na fila − abandonos com menos de ' + L.sla_ignorar_abandono_s + ' s). Meta ≥ ' + L.atendimento_meta + '%.', v: function (x) {
          return x.tx.atend == null ? '<span class="mudo">—</span>' : '<span class="sv-txt-' + nivelAtend(x.tx.atend, x.tx.base, x.L) + '">' + pctTxt(x.tx.atend) + '</span>'; } },
      { t: 'SLA', n: 1, o: function (x) { return x.tx.sla; }, dica: 'Hoje: nível de serviço = atendidas com espera até ' + L.sla_segundos + ' s ÷ elegíveis. Meta ≥ ' + L.sla_meta + '%.', v: function (x) {
          return x.tx.sla == null ? '<span class="mudo">—</span>' : '<b class="sv-txt-' + nivelSla(x.tx.sla, x.tx.base, x.L) + '">' + pctTxt(x.tx.sla) + '</b>'; } },
      { t: 'Esp. média', n: 1, o: function (x) { return x.tx.asa; }, dica: 'Hoje: espera média das atendidas (ASA). Meta até ' + dur(L.asa_atencao_s) + '.', v: function (x) {
          return x.tx.asa == null ? '<span class="mudo">—</span>' : '<span class="sv-txt-' + nivelAsa(x.tx.asa, x.tx.atendidas, x.L) + '">' + dur(x.tx.asa) + '</span>'; } },
      { t: 'Transf.', n: 1, o: function (x) { return x.tx.transf; }, dica: 'Hoje: transferidas ÷ atendidas. Meta até ' + L.transf_atencao + '%. Filas que transferem por função (' + esc(L.transf_filas_excluir || 'nenhuma') + ') não têm meta.', v: function (x) {
          if (x.h.sem_transf) return '<span class="mudo"' + dica('Fila que transfere por função: fora da meta de transferência.') + '>' + pctTxt(pctN(x.h.repassadas, x.h.atendidas)) + '*</span>';
          return x.tx.transf == null ? '<span class="mudo">—</span>' : '<span class="sv-txt-' + nivelTransf(x.tx.transf, x.tx.at_tr, x.L) + '">' + pctTxt(x.tx.transf) + '</span>'; } },
      { t: 'Maior esp.', n: 1, o: function (x) { return x.h.esp_max; }, dica: 'Hoje: maior espera de uma chamada encerrada (atendida ou não).', v: function (x) { return x.h.esp_max == null ? '<span class="mudo">—</span>' : dur(x.h.esp_max); } }
    ];
    var corpo = tab('filas', cols, c.filas, 'Nenhuma fila disponível.', function (x) { return (temAba ? 'clicavel ' : '') + 'sv-l-' + x.sev.n; },
      function (x) { return temAba ? 'data-ir-fila="' + esc(x.f.fila) + '"' : ''; });
    return cartao('Filas de atendimento', '<div class="rolagem sv-rol">' + corpo + '</div>', { semPad: true, sub: temAba ? 'clique na fila para ver os detalhes' : '' });
  }
  function ocupTocando(eq) { return eq.online.filter(function (a) { return a.estado === 'tocando'; }).length; }

  // ============================================================ indicadores do topo
  function kpi(o) {
    var tag = o.acao || o.det ? 'button' : 'div';
    var attr = o.acao ? ' data-acao="' + o.acao + '"' : o.det ? ' ' + P.detAttr(o.det) : '';
    var w = o.barra == null ? null : Math.max(0, Math.min(100, o.barra));
    return '<' + tag + (tag === 'button' ? ' type="button"' : '') + ' class="tile sv-kpi sv-k-' + o.n + '"' + attr + (o.dica ? dica(o.dica) : '') + '>' +
      '<span class="sv-k-top"><span class="sv-k-ic">' + svg(IC[o.ic]) + '</span><span class="rot">' + esc(o.rot) + '</span>' +
      (o.n === 'alerta' || o.n === 'critico' ? '<span class="sv-k-st">' + estado(o.n, ROT_NIVEL[o.n]) + '</span>' : o.n === 'ok' ? '<span class="sv-k-st sv-k-ok" aria-label="Normal">' + estado('ok', '') + '</span>' : '') + '</span>' +
      '<span class="val">' + o.val + (o.tend ? '<span class="sv-k-tend">' + o.tend + '</span>' : '') + '</span>' +
      '<span class="det">' + (o.meta || '&nbsp;') + '</span>' +
      (w == null ? '' : '<span class="sv-barra" aria-hidden="true"><i style="width:' + w + '%"></i></span>') + '</' + tag + '>';
  }
  function kpis(d, c) {
    var L = c.L, s = d.saude, tx = c.tx;
    var nAg = nivelAlto(c.aguardando, L.aguardando_atencao, L.aguardando_critico);
    var nMx = c.aguardando ? nivelAlto(c.maior, L.espera_atencao_s, L.espera_critico_s) : 'ok';
    var nSla = nivelSla(tx.sla, tx.base, L), nAt = nivelAtend(tx.atend, tx.base, L);
    var nLiv = c.aguardando && !c.livres ? (c.online ? 'alerta' : 'critico') : (c.online ? 'ok' : 'neutro');
    var tend = '';
    if (tx.sla != null && c.slaOntem != null) {
      var dv = Math.round(tx.sla - c.slaOntem);
      tend = (dv > 0 ? '↑ +' : dv < 0 ? '↓ ' : '= ') + dv + ' p.p.';
    }
    var ext = s ? s.canais.externos : null, cap = 0;
    if (s) s.troncos.forEach(function (t) { if (t.max) cap += t.max; });
    var nAtv = c.ativasFila.length;
    var emConv = c.ativasFila.filter(function (x) { return x.fase === 'conversa'; }).length;
    var fq = umaFila() ? { fila: umaFila() } : {};
    fq.em_fila = '1';
    return kpi({ ic: 'fone', rot: 'Chamadas aguardando', val: c.aguardando, n: nAg === 'ok' && nMx !== 'ok' ? 'alerta' : nAg, acao: 'espera',
                 meta: 'Meta: menos de ' + L.aguardando_atencao + ' · crítico a partir de ' + L.aguardando_critico, barra: 100 * c.aguardando / L.aguardando_critico,
                 dica: 'Chamadas aguardando atendimento nas filas agora. Clique para ver quem aguarda.' }) +
      kpi({ ic: 'pessoas', rot: 'Taxa de atendimento (hoje)', val: pctTxt(tx.atend), n: nAt, det: D('entrada', 'Entraram em fila hoje', fq, { hoje: 1 }),
            meta: 'Meta: ≥ ' + L.atendimento_meta + '% · crítico abaixo de ' + L.atendimento_critico + '%' + (tx.base ? ' · ' + n(c.hoje.atendidas) + ' de ' + n(tx.base) : ''), barra: tx.atend,
            dica: 'Atendidas ÷ elegíveis (entraram em fila hoje' + (L.sla_ignorar_abandono_s ? ', menos abandonos com menos de ' + L.sla_ignorar_abandono_s + ' s' : '') + ').' + (tx.base < L.amostra_minima ? '<br>Poucas chamadas: sem alerta.' : '') }) +
      kpi({ ic: 'alvo', rot: 'Nível de serviço (hoje)', val: pctTxt(tx.sla), n: nSla, tend: tend, det: D('entrada', 'Entraram em fila hoje', fq, { hoje: 1 }),
            meta: 'Meta: ≥ ' + L.sla_meta + '% em até ' + L.sla_segundos + ' s' + (tx.base ? ' · ' + n(tx.base) + ' chamadas' : ''), barra: tx.sla,
            dica: 'Atendidas com espera até ' + L.sla_segundos + ' s ÷ chamadas que entraram em fila hoje' + (L.sla_ignorar_abandono_s ? ' (sem abandonos com menos de ' + L.sla_ignorar_abandono_s + ' s)' : '') +
              '.' + (tend ? '<br>Comparação com ontem até este horário: ' + pctTxt(c.slaOntem) + '.' : '') + (tx.base < L.amostra_minima ? '<br>Poucas chamadas: sem alerta.' : '') }) +
      kpi({ ic: 'relogio', rot: 'Maior espera agora', val: c.aguardando ? dur(c.maior) : '0:00', n: nMx, acao: 'espera',
            meta: 'Limite: ' + dur(L.espera_atencao_s) + ' · crítico ' + dur(L.espera_critico_s), barra: 100 * c.maior / L.espera_critico_s,
            dica: 'Quem está há mais tempo aguardando numa fila agora.' }) +
      kpi({ ic: 'pessoas', rot: 'Atendentes disponíveis', val: c.livres + ' <small>/ ' + c.online + '</small>', n: nLiv, acao: 'livres',
            meta: c.conversa + ' em conversa · ' + c.tocando + ' tocando · ' + c.pausa + ' em pausa', barra: c.online ? 100 * c.livres / c.online : 0,
            dica: 'Livres ÷ online (telefone registrado) nas filas' + (st.filas.length ? ' das filas escolhidas' : '') + '. Ocupação agora: ' + pctTxt(pctN(c.conversa + c.tocando, c.online - c.pausa)) + '.' }) +
      kpi({ ic: 'onda', rot: 'Chamadas ativas', val: nAtv, n: 'azul', acao: 'ativas',
            meta: emConv + ' em conversa' + (st.filas.length ? ' · só ' + (st.filas.length > 1 ? 'das filas escolhidas' : 'desta fila') : ext != null ? ' · ' + ext + (cap ? ' de ' + cap : '') + ' canais de tronco' : ''),
            barra: !st.filas.length && cap && ext != null ? 100 * ext / cap : null,
            dica: 'Chamadas com cliente agora (recebidas e efetuadas)' + (st.filas.length ? ', nas filas escolhidas' : '') + '.' + (cap ? '<br>Canais: troncos com limite configurado no PBX somam ' + cap + '.' : '') });
  }
  function hojeTiles(d) {
    var he = d.hoje.entrada, hs = d.hoje.saida, rec = 0;
    Object.keys(he).forEach(function (k) { rec += he[k]; });
    var at = he.ATENDIDA || 0, perd = rec - at, sc = hs.COMPLETADA || 0, sn = hs.NAO_COMPLETADA || 0;
    return P.tile('recebidas', 'Recebidas hoje', n(rec), 'atendidas ' + P.pct(at, rec) + ' · espera média ' + dur(d.hoje.espera_media)) +
      P.tile('naoatend', 'Não atendidas hoje', n(perd), (he.ABANDONO || 0) + ' abandono · ' + (RESTRITO ? (he.TIMEOUT || 0) + ' tempo esgotado' : (he.URA || 0) + ' na URA · ' + (he.FORA_HORARIO || 0) + ' fora do horário')) +
      (document.getElementById('aba-saida') ? P.tile('saidas', 'Realizadas hoje', n(sc + sn), 'completadas ' + P.pct(sc, sc + sn)) +
        P.tile('naocompl', 'Não completadas hoje', n(sn), d.hoje.motivos_saida.slice(0, 2).map(function (m) { return esc(m.motivo) + ' ' + m.n; }).join(' · ')) : '');
  }

  // ============================================================ desempenho
  function carregaDes(forca) {
    var fs = st.filas.join(','), chave = st.des.horas + '|' + fs, D_ = st.des;
    if (D_.carregando || (!forca && D_.chave === chave && Date.now() - D_.t < 60000)) return;
    D_.carregando = true;
    if (D_.chave !== chave) { D_.d = null; D_.erro = null; }
    P.api({ f: 'desempenho', horas: st.des.horas, fila: fs }).then(function (r) {
      if (st.des.horas + '|' + st.filas.join(',') !== chave) return;
      D_.d = r; D_.erro = null; D_.t = Date.now(); D_.chave = chave;
    }).catch(function (e) { D_.erro = e.message; D_.t = Date.now(); D_.chave = chave; })
      .then(function () { D_.carregando = false; desenhaDes(true); });
  }
  function eixo(max) {
    if (max <= 0) return { topo: 1, passo: 1 };
    var passo = max <= 5 ? 1 : Math.pow(10, Math.floor(Math.log(max / 4) / Math.LN10));
    [1, 2, 5, 10].some(function (m) { if (max / (passo * m) <= 5) { passo *= m; return true; } });
    return { topo: Math.max(passo, Math.ceil(max / passo) * passo), passo: passo };
  }
  function eixoTempo(max) {
    var ps = [10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600];
    for (var i = 0; i < ps.length; i++) if (max / ps[i] <= 5) return { topo: Math.max(ps[i], Math.ceil(max / ps[i]) * ps[i]), passo: ps[i] };
    return { topo: Math.ceil(max / 3600) * 3600, passo: 3600 };
  }
  // linhas com uma escala so; defs: [{k, rot, cor}]; fmt: formata o valor (numero ou tempo)
  function grafLinhas(serie, defs, tempo, rotulo) {
    var W = 560, H = 210, pe = tempo ? 44 : 34, pd = 46, pt = 10, pb = 24, max = 0;
    serie.forEach(function (s) { defs.forEach(function (d) { if (s[d.k] != null) max = Math.max(max, s[d.k]); }); });
    var ax = tempo ? eixoTempo(max) : eixo(max), fmt = tempo ? dur : n;
    var nP = serie.length, aw = (W - pe - pd) / Math.max(1, nP);
    var x = function (i) { return pe + aw * i + aw / 2; }, y = function (v) { return pt + (H - pt - pb) * (1 - v / ax.topo); };
    var g = '';
    for (var v = 0; v <= ax.topo + 1e-9; v += ax.passo) {
      g += '<line class="grade-l" x1="' + pe + '" x2="' + (W - pd) + '" y1="' + y(v) + '" y2="' + y(v) + '"/><text x="' + (pe - 6) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + fmt(v) + '</text>';
    }
    var cada = Math.ceil(nP / 8);
    serie.forEach(function (s, i) { if (i % cada === 0 || i === nP - 1) g += '<text x="' + x(i) + '" y="' + (H - 6) + '" text-anchor="middle">' + esc(s.k.substr(11, 5)) + '</text>'; });
    var fins = [];
    defs.forEach(function (d) {
      var pts = [], seg = '';
      serie.forEach(function (s, i) {
        if (s[d.k] == null) { if (pts.length) { seg += 'M' + pts.join('L'); pts = []; } return; }
        pts.push(x(i).toFixed(1) + ',' + y(s[d.k]).toFixed(1));
      });
      if (pts.length) seg += 'M' + pts.join('L');
      if (seg) g += '<path class="sv-linha" style="stroke:' + d.cor + '" d="' + seg + '"/>';
      serie.forEach(function (s, i) { if (s[d.k] != null && nP <= 24) g += '<circle class="sv-ponto" cx="' + x(i) + '" cy="' + y(s[d.k]) + '" r="3.5" style="fill:' + d.cor + '"/>'; });
      for (var i = nP - 1; i >= 0; i--) if (serie[i][d.k] != null) { fins.push({ y: y(serie[i][d.k]), t: fmt(serie[i][d.k]), x: x(i) }); break; }
    });
    // rotulo do ultimo valor de cada linha, sem sobrepor
    fins.sort(function (a, b) { return a.y - b.y; });
    for (var k = 1; k < fins.length; k++) if (fins[k].y - fins[k - 1].y < 12) fins[k].y = fins[k - 1].y + 12;
    fins.forEach(function (f) { g += '<text class="sv-fim" x="' + (f.x + 8) + '" y="' + (f.y + 4) + '">' + esc(f.t) + '</text>'; });
    serie.forEach(function (s, i) {
      var t = '<b>' + esc(s.k.substr(11, 5)) + '</b>' + defs.map(function (d) { return '<br><i class="sv-dot" style="background:' + d.cor + '"></i>' + esc(d.rot) + ': ' + (s[d.k] == null ? '—' : fmt(s[d.k])); }).join('');
      g += '<rect class="alvo" x="' + (pe + aw * i) + '" y="' + pt + '" width="' + aw + '" height="' + (H - pt - pb) + '"' + dica(t) + '/>';
    });
    g += '<line class="base" x1="' + pe + '" x2="' + (W - pd) + '" y1="' + y(0) + '" y2="' + y(0) + '"/>';
    return '<div class="legenda">' + defs.map(function (d) { return '<span style="--c:' + d.cor + '">' + esc(d.rot) + '</span>'; }).join('') + '</div>' +
      '<svg class="grafico sv-graf" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(rotulo) + '">' + g + '</svg>';
  }
  function anelSla(v, L, base) {
    var nv = nivelSla(v, base, L), r = 46, c = 2 * Math.PI * r, f = v == null ? 0 : Math.max(0, Math.min(100, v)) / 100;
    var cor = { ok: 'var(--ok)', alerta: 'var(--alerta)', critico: 'var(--critico)', neutro: 'var(--neutro)' }[nv];
    var ang = 2 * Math.PI * L.sla_meta / 100 - Math.PI / 2, mx = 60 + 55 * Math.cos(ang), my = 60 + 55 * Math.sin(ang), mx2 = 60 + 37 * Math.cos(ang), my2 = 60 + 37 * Math.sin(ang);
    return '<div class="sv-anel"><svg viewBox="0 0 120 120" role="img" aria-label="SLA ' + pctTxt(v) + ', meta ' + L.sla_meta + '%">' +
      '<circle cx="60" cy="60" r="' + r + '" class="sv-anel-f"/>' +
      (f ? '<circle cx="60" cy="60" r="' + r + '" class="sv-anel-v" style="stroke:' + cor + ';stroke-dasharray:' + (c * f).toFixed(1) + ' ' + c.toFixed(1) + '" transform="rotate(-90 60 60)"/>' : '') +
      '<line x1="' + mx2.toFixed(1) + '" y1="' + my2.toFixed(1) + '" x2="' + mx.toFixed(1) + '" y2="' + my.toFixed(1) + '" class="sv-anel-meta"/>' +
      '<text x="60" y="66" text-anchor="middle" class="sv-anel-t">' + pctTxt(v) + '</text></svg>' +
      '<div class="sv-anel-l">' + (v == null ? '<span class="mudo">sem chamadas em fila no período</span>' : estado(nv, nv === 'ok' ? 'dentro da meta' : 'abaixo da meta')) +
      '<br><span class="mudo">Meta: ≥ ' + L.sla_meta + '% em até ' + L.sla_segundos + ' s</span></div></div>';
  }
  function indicador(rot, val, det, nv, formula) {
    return '<div class="sv-ind sv-k-' + (nv || 'neutro') + '"' + dica('<b>' + esc(rot) + '</b><br>' + formula) + '><span class="r">' + esc(rot) +
      ' <i class="sv-info" aria-hidden="true">ⓘ</i></span><span class="v">' + val + '</span><span class="d">' + (det || '&nbsp;') + '</span></div>';
  }
  function desenhaDes(forcar) {
    var el = document.getElementById('sv-des-c'), d = st.ultimoD;
    if (!el || !d) return;
    var D_ = st.des, r = D_.d;
    if (!forcar && D_.desenhado === D_.t + '|' + (r ? r.horas : '')) return;
    if (D_.carregando && !r) { el.innerHTML = '<p class="vazio sv-vazio">Carregando…</p>'; return; }
    if (D_.erro && !r) { el.innerHTML = '<div class="aviso" style="margin:12px 16px">Falha ao carregar o desempenho: ' + esc(D_.erro) + '</div>'; return; }
    if (!r) return;
    D_.desenhado = D_.t + '|' + r.horas;
    var L = limVista(d, filasDoFiltro(d)), t = { recebidas: 0, atendidas: 0, abandonos: 0, em_fila: 0, at_fila: 0, esp_soma: 0, conv_soma: 0, no_sla: 0, aband_curtos: 0, repassadas: 0, at_tr: 0, rep_tr: 0 };
    r.serie.forEach(function (s) { Object.keys(t).forEach(function (k) { t[k] += +s[k] || 0; }); });
    var base = t.em_fila - t.aband_curtos, sla = pctN(t.no_sla, base), ab = pctN(t.abandonos - t.aband_curtos, base), atd = pctN(t.at_fila, base);
    var asa = t.at_fila ? t.esp_soma / t.at_fila : null, aht = t.atendidas ? (t.conv_soma + t.esp_soma) / t.atendidas : null, trf = t.at_tr ? pctN(t.rep_tr, t.at_tr) : null;
    var excl = L.transf_filas_excluir ? ' Sem as filas que transferem por função (' + esc(L.transf_filas_excluir) + ').' : '';
    var c = calcula(d);
    var ocup = pctN(c.conversa + c.tocando, c.online - c.pausa);
    var passo = r.passo >= 3600 ? 'por hora' : 'a cada ' + (r.passo / 60) + ' min';
    var ind = '<div class="sv-inds">' +
      indicador('Taxa de atendimento', pctTxt(atd), base ? n(t.at_fila) + ' de ' + n(base) + ' · meta ≥ ' + L.atendimento_meta + '%' : 'sem chamadas em fila', nivelAtend(atd, base, L),
        'Atendidas na fila ÷ elegíveis (entraram em fila' + (L.sla_ignorar_abandono_s ? ' menos abandonos com menos de ' + L.sla_ignorar_abandono_s + ' s' : '') + '). Meta ≥ ' + L.atendimento_meta + '%, crítico abaixo de ' + L.atendimento_critico + '%.') +
      indicador('Nível de serviço', pctTxt(sla), base ? n(t.no_sla) + ' de ' + n(base) + ' em até ' + r.sla_segundos + ' s' : 'sem chamadas em fila', nivelSla(sla, base, L),
        'Atendidas na fila com espera até ' + r.sla_segundos + ' s ÷ chamadas que entraram em fila' + (L.sla_ignorar_abandono_s ? ' (menos abandonos com menos de ' + L.sla_ignorar_abandono_s + ' s)' : '') + '.') +
      indicador('Espera média (ASA)', asa == null ? '—' : dur(asa), 'meta até ' + dur(L.asa_atencao_s), nivelAsa(asa, t.at_fila, L),
        'Soma da espera na fila das atendidas ÷ atendidas na fila. Meta até ' + dur(L.asa_atencao_s) + ', crítico acima de ' + dur(L.asa_critico_s) + '.') +
      indicador('AHT', aht == null ? '—' : dur(aht), 'conversa + espera · monitorar', 'neutro',
        '(Conversa do atendente + espera) ÷ atendidas. Sem meta: só acompanhamento. O pós-atendimento não entra porque o PBX não o registra (filas sem tempo de pós-atendimento e atendentes sem login).') +
      indicador('Abandono', pctTxt(ab), base ? n(t.abandonos - t.aband_curtos) + ' de ' + n(base) : 'sem chamadas em fila', nivelAband(ab, base, L),
        'Abandonos na fila ÷ chamadas que entraram em fila.') +
      indicador('Transferência', pctTxt(trf), t.at_tr ? n(t.rep_tr) + ' de ' + n(t.at_tr) + ' · meta até ' + L.transf_atencao + '%' : 'sem atendidas com meta', nivelTransf(trf, t.at_tr, L),
        'Atendidas que o atendente transferiu para outro ramal ou fila ÷ atendidas. Meta até ' + L.transf_atencao + '%, crítico acima de ' + L.transf_critico + '%.' + excl) +
      indicador('Ocupação agora', pctTxt(ocup), c.online ? (c.conversa + c.tocando) + ' de ' + (c.online - c.pausa) + ' disponíveis' : 'ninguém online', 'neutro',
        'Atendentes em conversa ou tocando ÷ atendentes online fora de pausa, neste momento. A ocupação do período depende do tempo logado de cada atendente, que o PBX não registra (membros fixos das filas).') +
      '</div>';
    var ser = r.serie.map(function (s) {
      return { k: s.k, rec: s.recebidas, at: s.atendidas, ab: s.abandonos, esp: s.at_fila ? s.esp_soma / s.at_fila : null, aht: s.atendidas ? (s.conv_soma + s.esp_soma) / s.atendidas : null };
    });
    var vazio = !t.recebidas;
    var graf = vazio ? '<p class="vazio sv-vazio">Nenhuma chamada encerrada no período' + (st.filas.length ? ' nas filas escolhidas' : '') + '.</p>' :
      '<div class="sv-graf-g"><div><h3 class="sv-h3">Chamadas ' + passo + '</h3>' + grafLinhas(ser, [
        { k: 'rec', rot: 'Recebidas', cor: 'var(--serie-1)' }, { k: 'at', rot: 'Atendidas', cor: 'var(--serie-3)' }, { k: 'ab', rot: 'Abandonadas', cor: 'var(--serie-2)' }], false, 'Chamadas recebidas, atendidas e abandonadas ' + passo) + '</div>' +
      '<div><h3 class="sv-h3">Tempo médio ' + passo + '</h3>' + grafLinhas(ser, [
        { k: 'esp', rot: 'Espera (ASA)', cor: 'var(--serie-2)' }, { k: 'aht', rot: 'Atendimento (AHT)', cor: 'var(--serie-1)' }], true, 'Tempo médio de espera e de atendimento ' + passo) + '</div>' +
      '<div><h3 class="sv-h3">Atendimento no SLA</h3>' + anelSla(sla, L, base) + '</div></div>' +
      '<details class="ver-tabela"><summary>Ver tabela</summary><div class="rolagem" style="max-height:300px"><table><thead><tr><th>Início</th><th class="n">Recebidas</th><th class="n">Atendidas</th><th class="n">Abandonadas</th><th class="n">Espera média</th><th class="n">AHT</th><th class="n">Nível de serviço</th></tr></thead><tbody>' +
      r.serie.map(function (s) {
        var b = s.em_fila - s.aband_curtos;
        return '<tr><td>' + esc(dh(s.k + ':00')) + '</td><td class="n">' + s.recebidas + '</td><td class="n">' + s.atendidas + '</td><td class="n">' + s.abandonos + '</td><td class="n">' +
          (s.at_fila ? dur(s.esp_soma / s.at_fila) : '—') + '</td><td class="n">' + (s.atendidas ? dur((s.conv_soma + s.esp_soma) / s.atendidas) : '—') + '</td><td class="n">' + pctTxt(pctN(s.no_sla, b)) + '</td></tr>';
      }).join('') + '</tbody></table></div></details>';
    el.innerHTML = ind + graf + '<p class="sv-nota">Chamadas já encerradas, de ' + esc(dh(r.de)) + ' até agora' + (st.filas.length ? ', só as filas escolhidas' : '') +
      '. Histórico atualizado às ' + esc(hm(r.coleta || '')) + ' (a cada minuto).' + (D_.erro ? ' <span class="sv-txt-critico">Última atualização falhou: ' + esc(D_.erro) + '</span>' : '') + '</p>';
  }

  // ============================================================ chamadas para retornar
  var SIT = {
    PENDENTE: ['alerta', 'Pendente'], EM_ANDAMENTO: ['azul', 'Em andamento'], RETORNADO: ['ok', 'Retornado'],
    NAO_LOCALIZADO: ['critico', 'Não localizado'], ENCERRADO: ['neutro', 'Encerrado']
  };
  var ABERTAS = { PENDENTE: 1, EM_ANDAMENTO: 1, NAO_LOCALIZADO: 1 };
  function carregaRet(forca) {
    var R = st.ret;
    if (R.carregando || (!forca && R.d && R.d.dias === R.dias && Date.now() - R.t < 30000)) return;
    R.carregando = true;
    P.api({ f: 'retornos', dias: R.dias }).then(function (r) { R.d = r; R.erro = null; R.t = Date.now(); })
      .catch(function (e) { R.erro = e.message; R.t = Date.now(); })
      .then(function () { R.carregando = false; desenhaRet(); });
  }
  function retornosLista(d) {
    var R = st.ret;
    if (!R.d) return [];
    // saida em curso para o numero agora = retorno em andamento
    var emCurso = {};
    d.em_curso.saidas.forEach(function (s) { var k = soDig(s.numero).slice(-8); if (k.length === 8) emCurso[k] = s; });
    return R.d.lista.map(function (x) {
      var y = {}; Object.keys(x).forEach(function (k) { y[k] = x[k]; });
      if (emCurso[x.num8] && ABERTAS[x.situacao]) { y.situacao = 'EM_ANDAMENTO'; y.responsavel = emCurso[x.num8].nome || emCurso[x.num8].ramal; }
      return y;
    });
  }
  function desenhaRet() {
    var el = document.getElementById('sv-ret-c'), d = st.ultimoD, R = st.ret;
    if (!el || !d) return;
    if (!R.d) {
      el.innerHTML = R.erro ? '<div class="aviso" style="margin:12px 16px">Falha ao carregar: ' + esc(R.erro) + '</div>' : '<p class="vazio sv-vazio">Carregando…</p>';
      return;
    }
    var todas = retornosLista(d), dv = soDig(st.busca);
    var l = todas.filter(function (x) {
      if (!temFila(x.fila)) return false;
      if (R.sit === 'ABERTAS' ? !ABERTAS[x.situacao] : R.sit !== 'TODAS' && x.situacao !== R.sit) return false;
      if (dv && soDig(x.origem).indexOf(dv) < 0) return false;
      return true;
    });
    var abertas = todas.filter(function (x) { return ABERTAS[x.situacao] && temFila(x.fila); }).length;
    var cols = [
      { t: 'Horário', o: function (x) { return x.inicio; }, v: function (x) { return esc(R.dias === 1 ? hm(x.inicio) : dh(x.inicio)); } },
      { t: 'Número', o: function (x) { return x.origem; }, v: function (x) {
          return esc(x.origem) + (x.vezes > 1 ? ' ' + lk('', D('entrada', 'Perdidas · ' + x.origem, { num8: x.num8, perdidas: '1' }, { de: x.primeira.substr(0, 10), ate: x.inicio.substr(0, 10) }),
            '<span class="etiqueta"' + dica('Ligou ' + x.vezes + ' vezes sem ser atendido; clique para ver as chamadas') + '>' + x.vezes + 'x</span>') : ''); } },
      { t: 'Fila', o: function (x) { return x.fila_nome || null; }, v: function (x) { return x.fila_nome ? esc(x.fila_nome) : '<span class="mudo">—</span>'; } },
      { t: 'Motivo', o: function (x) { return x.desfecho; }, v: function (x) { return '<span' + dica(esc(x.detalhe)) + '>' + esc(P.DESFECHO[x.desfecho] || x.desfecho) + '</span>'; } },
      { t: 'Tentativas', n: 1, o: function (x) { return x.tentativas; }, dica: 'Ligações feitas pelos ramais para o número depois da última perdida.', v: function (x) { return x.tentativas || '<span class="mudo">0</span>'; } },
      { t: 'Última', o: function (x) { return x.ultima; }, v: function (x) { return x.ultima ? esc(R.dias === 1 ? hm(x.ultima) : dh(x.ultima)) : '<span class="mudo">—</span>'; } },
      { t: 'Responsável', o: function (x) { return x.responsavel || null; }, dica: 'Quem fez a última tentativa (ou quem encerrou).', v: function (x) { return x.responsavel ? esc(x.responsavel) : '<span class="mudo">—</span>'; } },
      { t: 'Status', o: function (x) { return x.situacao; }, v: function (x) {
          var s = SIT[x.situacao], t = x.situacao === 'RETORNADO' ? (x.retorno_em ? 'Retornado ' + dh(x.retorno_em) : 'Cliente ligou de novo e foi atendido ' + dh(x.atendido_depois_em))
            : x.situacao === 'ENCERRADO' && x.acao ? 'Encerrado por ' + x.acao.usuario + ' em ' + dh(x.acao.ts) + (x.acao.motivo ? ': ' + x.acao.motivo : '') : '';
          return '<span class="sv-sit sv-sit-' + s[0] + '"' + (t ? dica(esc(t)) : '') + '>' + esc(s[1]) + '</span>'; } },
      { t: '', v: function (x) {
          if (!CONFIG) return '';   // Usuario so visualiza
          var k = x.num8 + '|' + x.inicio;
          if (x.situacao === 'ENCERRADO') return '<button type="button" class="btn peq" data-ret="REABRIR" data-k="' + esc(k) + '">Reabrir</button>';
          if (!ABERTAS[x.situacao]) return '';
          return '<button type="button" class="btn peq" data-ret="ENCERRAR" data-k="' + esc(k) + '"' + dica('Marca como encerrado (sem retorno necessário). Uma nova ligação perdida do número reabre.') + '>' +
            (R.conf === k ? 'Confirmar' : 'Encerrar') + '</button>';
        } }
    ];
    el.innerHTML = (R.erro ? '<div class="aviso" style="margin:8px 16px">Última atualização falhou: ' + esc(R.erro) + '</div>' : '') +
      '<div class="rolagem sv-rol' + (st.sec === 'retornar' ? ' sv-rol-livre' : '') + '">' +
      tab('ret', cols, l, R.sit === 'ABERTAS' ? 'Nenhuma chamada perdida aguardando retorno.' : 'Nenhuma chamada com esses filtros.') + '</div>';
    var sub = $('#sv-ret-sub');
    if (sub) sub.textContent = abertas + ' aberta' + (abertas === 1 ? '' : 's') + ' · ' + l.length + ' na lista';
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('[data-ret]') : null;
    if (!b) return;
    var R = st.ret, k = b.getAttribute('data-k'), acao = b.getAttribute('data-ret'), p = k.split('|');
    if (acao === 'ENCERRAR' && R.conf !== k) { R.conf = k; desenhaRet(); return; }
    R.conf = ''; b.disabled = true;
    P.apiPost('retorno_acao', { num8: p[0], inicio: p[1], acao: acao, motivo: acao === 'ENCERRAR' ? 'Encerrado pelo supervisor' : '' })
      .then(function () { carregaRet(true); }).catch(function (er) { b.disabled = false; R.erro = er.message; desenhaRet(); });
  });

  // ============================================================ URA
  var URA_RES = { OPCAO: ['ok', 'Escolheu'], TEMPO: ['alerta', 'Não digitou'], INVALIDA: ['alerta', 'Opção inválida'], DESLIGOU: ['critico', 'Desligou na URA'],
                  CAIU: ['critico', 'Caiu em até 3s'], OUTRO: ['neutro', 'Outro'] };
  function secUra(d) {
    var u = d.ura, R = u.resultados, tot = u.total, tipos = u.menu_tipo || {};
    var agora = d.em_curso.entrantes.filter(function (c) { return c.fase === 'ura'; });
    var desl = (R.DESLIGOU || 0) + (R.CAIU || 0), semop = (R.TEMPO || 0) + (R.INVALIDA || 0), op = R.OPCAO || 0, pf = u.para_fila || 0;
    var fora = d.hoje.entrada.FORA_HORARIO || 0;
    var ts = P.tileEstatico;
    var h = '<div class="tiles sv-ura-tiles">' +
      ts('Entraram na URA', n(tot), u.tempo_medio != null ? 'levam ' + dur(u.tempo_medio) + ' para escolher' : 'hoje') +
      ts('Na URA agora', agora.length, agora.length ? agora.slice(0, 2).map(function (c) { return esc(c.numero) + ' ' + dur(c.duracao); }).join(' · ') : 'ninguém no menu') +
      ts('Transferidas para fila', n(pf), pct(pf, tot) + ' · ' + (op - pf) + ' para outros destinos') +
      ts('Sem opção válida', n(semop), (R.TEMPO || 0) + ' não digitaram · ' + (R.INVALIDA || 0) + ' inválida') +
      ts('Desligaram na URA', n(desl), pct(desl, tot) + ' · ' + (R.CAIU || 0) + ' em até 3s') +
      ts('Fora do horário', n(fora), 'ouviram a mensagem (não entram na URA)') + '</div>';
    var ops = Object.keys(u.menu).sort().map(function (k) {
      return { rot: k + ' · ' + u.menu[k], tag: tipos[k] === 'fila' ? 'fila' : 'outro destino', n: u.opcoes[k] || 0 };
    });
    Object.keys(u.opcoes).forEach(function (k) { if (!u.menu[k]) ops.push({ rot: k + ' · (fora do menu)', n: u.opcoes[k] }); });
    if (R.TEMPO) ops.push({ rot: 'Não digitou nada', n: R.TEMPO });
    if (R.INVALIDA) ops.push({ rot: 'Opção inválida', n: R.INVALIDA });
    if (desl) ops.push({ rot: 'Desligou na URA', tag: 'desligou', n: desl });
    var hs = Object.keys(u.horas).map(Number).sort(function (a, b) { return a - b; }), max = 1;
    var lin = hs.map(function (x) {
      var o = u.horas[x], a = o.OPCAO || 0, b = (o.TEMPO || 0) + (o.INVALIDA || 0) + (o.OUTRO || 0), c = (o.DESLIGOU || 0) + (o.CAIU || 0);
      max = Math.max(max, a + b + c);
      return { h: x, a: a, b: b, c: c };
    });
    var horas = lin.length ? '<div class="ura-horas">' + lin.map(function (x) {
      var t = x.a + x.b + x.c, alt = function (v) { return (100 * v / max) + '%'; };
      return '<div class="ura-h"' + dica('<b>' + x.h + 'h</b><br>' + t + ' na URA<br>' + x.a + ' escolheram · ' + x.b + ' sem opção · ' + x.c + ' desligaram') + '>' +
        '<div class="ura-col"><i class="c" style="height:' + alt(x.c) + '"></i><i class="b" style="height:' + alt(x.b) + '"></i><i class="a" style="height:' + alt(x.a) + '"></i></div>' +
        '<span class="v">' + t + '</span><span class="rot">' + ('0' + x.h).slice(-2) + 'h</span></div>';
    }).join('') + '</div><div class="ura-leg"><span><i class="a"></i>escolheu</span><span><i class="b"></i>sem opção</span><span><i class="c"></i>desligou</span></div>'
      : '<p class="vazio">Ninguém passou pela URA hoje.</p>';
    var nomeFila = function (dest) { return d.filas.filter(function (f) { return String(f.fila) === dest; }).map(function (f) { return f.nome; })[0] || dest; };
    var ult = tab('ura', [
      { t: 'Hora', o: function (x) { return x.inicio; }, v: function (x) { return esc(x.inicio.substr(11, 8)); } },
      { t: 'Número', o: function (x) { return x.origem; }, v: function (x) { return esc(x.origem || '—'); } },
      { t: 'Teclas', v: function (x) { return x.teclas ? '<code>' + esc(x.teclas.replace(/t/g, '⏱').replace(/i/g, '✕').replace(/,/g, ' ')) + '</code>' : '<span class="mudo">nenhuma</span>'; } },
      { t: 'Resultado', o: function (x) { return x.resultado; }, v: function (x) {
          var r = URA_RES[x.resultado] || URA_RES.OUTRO, fila = x.destino.indexOf('fila:') === 0 ? x.destino.substr(5) : '';
          if (x.resultado === 'OPCAO') return estado(fila ? 'azul' : 'ok', x.opcao + ' → ' + (fila ? 'fila ' + nomeFila(fila) : (u.menu[x.opcao] || x.destino)));
          return estado(r[0], r[1] + (fila ? ' → fila ' + nomeFila(fila) : ''));
        } },
      { t: 'Tempo', n: 1, o: function (x) { return +x.segundos; }, v: function (x) { return dur(x.segundos); } }
    ], u.ultimas, 'Ninguém passou pela URA hoje.');
    return cartao('URA', h + '<div class="grade ura-g secao">' +
        '<div><h3 class="ura-tit">Distribuição das opções</h3>' + P.barrasH(ops, tot || 1) + '</div>' +
        '<div><h3 class="ura-tit">Volume por hora</h3>' + horas + '</div>' +
        '<div><h3 class="ura-tit">Últimas passagens</h3><div class="rolagem" style="max-height:330px">' + ult + '</div></div></div>',
      { sub: 'hoje · ⏱ = tempo esgotado, ✕ = tecla inválida' });
  }
  function pct(a, b) { return P.pct(a, b); }

  // ============================================================ saude da telefonia
  function itensSaude(d) {
    var s = d.saude, L = d.limites, it = [];
    if (!s) return it;
    var falha = P.falhaVivo();
    it.push({ g: 'ast', rot: 'Servidor Asterisk', n: s.ami ? 'ok' : 'critico',
      val: s.ami ? 'Conectado' : 'Sem conexão', det: s.ami ? (s.asterisk ? 'no ar desde ' + dh(s.asterisk.desde) + ' · última recarga ' + dh(s.asterisk.recarga) : '') : esc(s.erro || '') });
    if (falha) it.push({ g: 'ast', rot: 'Painel', n: 'alerta', val: 'Falha ao atualizar', det: esc(falha) });
    s.troncos.forEach(function (t) {
      var stt = t.status.toUpperCase(), reg = /registro: (\S+)/.exec(t.status);
      // FreePBX (PJSIP) manda o nivel e o rotulo prontos; no Issabel (chan_sip) eles saem do texto do qualify
      var nv = t.nivel || (stt.indexOf('UNREACHABLE') === 0 ? 'critico' : stt.indexOf('LAGGED') === 0 ? 'alerta' : stt.indexOf('OK') === 0 ? 'ok' : 'neutro');
      if (nv === 'ok' && t.latencia != null) nv = nivelAlto(t.latencia, L.latencia_atencao_ms, L.latencia_critico_ms);
      if (reg && reg[1] !== 'Registered') nv = 'critico';
      var val = t.rotulo ? t.rotulo : nv === 'neutro' ? 'Sem monitoramento' : stt.indexOf('UNREACHABLE') === 0 ? 'Inalcançável' : stt.indexOf('LAGGED') === 0 ? 'Lento' : reg ? (reg[1] === 'Registered' ? 'Registrado' : 'Registro: ' + reg[1]) : 'Alcançável';
      it.push({ g: 'tr', rot: 'Tronco ' + t.nome, n: nv, val: val,
        det: (t.latencia != null ? 'latência ' + t.latencia + ' ms · ' : '') + t.canais + (t.max ? ' de ' + t.max : '') + ' canais em uso' + (t.max ? '' : ' (sem limite configurado)'),
        dica: 'Status informado pelo Asterisk: ' + esc(t.status) });
    });
    var falhasReg = s.registros.filter(function (r) { return r.estado !== 'Registered'; });
    it.push({ g: 'reg', rot: 'Falhas de registro', n: !s.registros.length ? 'neutro' : falhasReg.length ? 'critico' : 'ok',
      val: !s.registros.length ? 'Nenhum tronco com registro' : falhasReg.length ? falhasReg.length + ' com falha' : 'Nenhuma',
      det: s.registros.map(function (r) { return esc(r.host) + ': ' + esc(r.estado); }).join(' · ') });
    var cap = 0, livres = 0, sem = [];
    s.troncos.forEach(function (t) { if (t.max) { cap += t.max; livres += Math.max(0, t.max - t.canais); } else sem.push(t.nome); });
    it.push({ g: 'can', rot: 'Canais de voz', n: cap && livres === 0 ? 'critico' : cap && livres / cap < 0.15 ? 'alerta' : 'azul',
      val: s.canais.externos + ' em uso' + (cap ? ' · ' + livres + ' livres' : ''),
      det: (cap ? 'capacidade ' + cap + ' nos troncos com limite' : 'nenhum tronco com limite configurado') + (sem.length ? ' · sem limite: ' + esc(sem.join(', ')) : '') + ' · ' + s.canais.total + ' canais no PBX' });
    var ind = s.ramais.indisponiveis.length;
    it.push({ g: 'ram', rot: 'Ramais registrados', n: 'azul', val: s.ramais.registrados + ' de ' + s.ramais.total,
      det: ind ? '<button type="button" class="lk" data-gaveta="ramais">' + ind + ' sem registro (ver)</button>' : 'todos registrados',
      dica: 'Ramais sem telefone registrado incluem ramais sem uso; por isso não geram alerta.' });
    var idade = s.coleta ? (Date.parse(s.ts.replace(' ', 'T')) - Date.parse(s.coleta.replace(' ', 'T'))) / 60000 : null;
    it.push({ g: 'col', rot: 'Histórico (coletor)', n: idade == null ? 'neutro' : nivelAlto(idade, L.coletor_atraso_min, 2 * L.coletor_atraso_min),
      val: s.coleta ? 'Coletado às ' + hm(s.coleta) : 'Sem coleta', det: 'alimenta SLA, desempenho, retornos e URA' });
    var NI = 'Não integrado: o Asterisk só mede perda e jitter por chamada (RTCP), pelo comando “sip show channelstats” (ou “pjsip show channelstats”), que exige permissão de comando no AMI; o usuário do painel é só de leitura. Ver INDICADORES.md.';
    it.push({ g: 'qos', rot: 'Perda de pacotes', n: 'neutro', val: 'Não integrado', det: '', dica: NI });
    it.push({ g: 'qos', rot: 'Jitter', n: 'neutro', val: 'Não integrado', det: '', dica: NI });
    var lat = s.troncos.filter(function (t) { return t.latencia != null; });
    var lmax = lat.length ? Math.max.apply(null, lat.map(function (t) { return t.latencia; })) : null;
    it.push({ g: 'qos', rot: 'Latência dos troncos', n: lmax == null ? 'neutro' : nivelAlto(lmax, L.latencia_atencao_ms, L.latencia_critico_ms),
      val: lmax == null ? 'Sem medição' : 'até ' + lmax + ' ms', det: lat.map(function (t) { return esc(t.nome) + ' ' + t.latencia + ' ms'; }).join(' · '),
      dica: 'Tempo de resposta ao OPTIONS (qualify) medido pelo Asterisk.' });
    return it;
  }
  function secSaude(d) {
    var it = itensSaude(d), geral = 'ok';
    it.forEach(function (x) { geral = pior(geral, x.n); });
    var cab = { ok: 'Sistema operacional', alerta: 'Atenção', critico: 'Crítico' }[geral];
    var h = '<ul class="sv-saude">' + it.map(function (x) {
      return '<li class="sv-s-' + x.n + '"' + (x.dica ? dica(x.dica) : '') + '>' + estado(x.n, '') + '<span class="sv-s-rot">' + esc(x.rot) + '</span>' +
        '<span class="sv-s-val">' + esc(x.val) + '</span><span class="sv-s-det">' + (x.det || '') + '</span></li>';
    }).join('') + '</ul><p class="sv-nota">Estados: ' + ['ok', 'alerta', 'critico', 'neutro'].map(function (k) { return estado(k, ROT_NIVEL[k]); }).join(' ') +
      ' · Última atualização ' + esc(d.ts.substr(11, 8)) + '</p>';
    return cartao('Saúde da telefonia', h, { semPad: true, sub: '<span class="sv-sit sv-sit-' + geral + '">' + cab + '</span>' });
  }

  // ============================================================ limites e metas (Administrador e Supervisor)
  // Alvo "geral" = padrao de todas as filas (so Administrador). Alvo <fila> = alertas proprios da fila: o Supervisor
  // muda os das filas dele, o Administrador os de qualquer fila. Campo vazio = a fila usa o padrao geral.
  st.limAlvo = localStorage.getItem('painel-lim-alvo') || '';
  function alvosLimite(d) {
    var l = filasVisiveis(d).map(function (f) { return { k: String(f.fila), nome: f.nome }; });
    if (ADMIN) l.unshift({ k: '', nome: 'Padrão geral (todas as filas)' });
    return l;
  }
  function campoLim(def, k, valor, ph) {
    var x = def[k];
    var inp = x[2] === 'filas'
      ? '<input type="text" name="' + k + '" value="' + esc(valor) + '" inputmode="numeric" pattern="[0-9 ,]*" placeholder="ex.: 200, 219"> <small>códigos</small>'
      : '<input type="number" name="' + k + '" value="' + esc(valor) + '" min="' + x[3] + '" max="' + x[4] + '" step="' + (x[2] === '%' ? '0.1' : '1') + '"' +
        (ph != null ? ' placeholder="' + esc(ph) + '"' : ' required') + '> <small>' + esc(x[2]) + '</small>';
    return '<label' + (x[5] ? dica(esc(x[5])) : '') + '><span>' + esc(x[1]) + '</span><span class="sv-lim-in">' + inp + '</span>' +
      (ph != null ? '<small class="mudo">' + (valor === '' ? 'usa o padrão geral: ' : 'padrão geral: ') + esc(ph) + ' ' + esc(x[2]) + '</small>' : x[5] ? '<small class="mudo">' + esc(x[5]) + '</small>' : '') + '</label>';
  }
  function secLimites(d) {
    var def = d.limites_def || {}, v = d.limites, alvos = alvosLimite(d);
    if (!alvos.length) return cartao('Limites e metas', '<p class="vazio">Nenhuma fila disponível para o seu usuário.</p>');
    if (!alvos.some(function (a) { return a.k === st.limAlvo; })) st.limAlvo = alvos[0].k;
    var sel = '<label class="sv-lim-alvo">Aplicar a <select id="sv-lim-alvo">' + alvos.map(function (a) {
      return '<option value="' + esc(a.k) + '"' + (a.k === st.limAlvo ? ' selected' : '') + '>' + esc(a.nome) + '</option>';
    }).join('') + '</select></label>';
    var corpo, sub;
    if (st.limAlvo === '') {
      var GRUPOS = [
        ['comum', 'Comum', 'Valem igual para todas as telas: Dashboard (Supervisor e modo TV), Filas e aviso sonoro. Cada fila pode ter alertas próprios (escolha a fila acima).'],
        ['dashboard', 'Dashboard', 'Só para Ao vivo: chamadas ativas e saúde da telefonia.'],
        ['ramais', 'Ramais', 'Cores dos cartões de Ao vivo > Ramais.']
      ];
      corpo = GRUPOS.map(function (g) {
        var ks = Object.keys(def).filter(function (k) { return (def[k][6] || 'comum') === g[0]; });
        return ks.length ? '<fieldset class="sv-lim-g"><legend>' + esc(g[1]) + '</legend><p class="mudo sv-lim-gd">' + esc(g[2]) + '</p>' +
          ks.map(function (k) { return campoLim(def, k, v[k], null); }).join('') + '</fieldset>' : '';
      }).join('');
      sub = 'padrão de todas as filas: cores, alertas, aviso sonoro e o SLA';
    } else {
      var o = (d.limites_fila || {})[st.limAlvo] || {}, ks = d.limites_por_fila || [];
      var nomeF = alvos.filter(function (a) { return a.k === st.limAlvo; })[0].nome;
      corpo = '<fieldset class="sv-lim-g"><legend>Alertas da fila ' + esc(nomeF) + '</legend>' +
        '<p class="mudo sv-lim-gd">Valem para todos que olham esta fila: Supervisor, aba Filas, modo TV e aviso sonoro. ' +
        'Deixe em branco para usar o padrão geral. O tempo do SLA e as regras de cálculo são iguais para todas as filas.</p>' +
        ks.filter(function (k) { return def[k]; }).map(function (k) { return campoLim(def, k, o[k] != null ? o[k] : '', v[k]); }).join('') + '</fieldset>';
      sub = Object.keys(o).length ? Object.keys(o).length + ' valor(es) próprio(s) nesta fila' : 'esta fila usa o padrão geral';
    }
    return cartao('Limites e metas', sel + '<form id="sv-lim-form" class="sv-lim" autocomplete="off">' + corpo +
      '<div class="acoes"><button type="submit">Salvar</button>' +
      (st.limAlvo !== '' ? '<button type="button" class="btn" id="sv-lim-limpa">Voltar tudo ao padrão geral</button>' : '') +
      '</div><p class="msg" id="sv-lim-msg" role="status"></p></form>', { sub: sub });
  }
  function redesenhaLimites() { var d = P.vivo() || st.ultimoD; if (d && $('#sv-lim-c')) $('#sv-lim-c').innerHTML = secLimites(d); }
  document.addEventListener('change', function (e) {
    if (!e.target || e.target.id !== 'sv-lim-alvo') return;
    st.limAlvo = e.target.value; localStorage.setItem('painel-lim-alvo', st.limAlvo);
    redesenhaLimites();
  });
  function salvaLimites(dados, limpar) {
    var msg = $('#sv-lim-msg');
    msg.className = 'msg'; msg.textContent = 'Salvando…';
    var ch = st.limAlvo === '' ? P.apiPost('limites_salvar', dados) : P.apiPost('limites_fila_salvar', { fila: st.limAlvo, valores: dados });
    ch.then(function () {
      st.des.t = 0;
      return P.atualizaVivo();
    }).then(function () {
      redesenhaLimites();
      var m = $('#sv-lim-msg');
      if (m) { m.className = 'msg ok'; m.textContent = limpar ? 'A fila voltou a usar o padrão geral.' : 'Salvo. Os indicadores já usam os valores novos.'; }
    }).catch(function (er) { var m = $('#sv-lim-msg'); if (m) { m.className = 'msg erro'; m.textContent = er.message; } });
  }
  document.addEventListener('submit', function (e) {
    if (!e.target || e.target.id !== 'sv-lim-form') return;
    e.preventDefault();
    var dados = {};
    $$('input', e.target).forEach(function (i) { dados[i.name] = i.value; });
    salvaLimites(dados, false);
  });
  document.addEventListener('click', function (e) {
    if (!e.target || e.target.id !== 'sv-lim-limpa') return;
    var b = e.target;
    if (!b.dataset.conf) { b.dataset.conf = '1'; b.textContent = 'Confirmar: apagar os valores desta fila'; return; }
    salvaLimites({}, true);
  });

  // ---- Ver tela (TightVNC): caminho do tvnviewer.exe
  function secVnc() {
    return cartao('Ver tela (TightVNC)', '<form id="sv-vnc-form" class="sv-lim" autocomplete="off"><div id="sv-vnc-c"><p class="vazio">Carregando…</p></div></form>',
      { sub: 'caminho do tvnviewer.exe e senha usados pelo botão Ver tela' });
  }
  function carregaVnc() {
    P.api({ f: 'vnc' }).then(desenhaVnc).catch(function (er) { var c = $('#sv-vnc-c'); if (c) c.innerHTML = '<div class="aviso">' + esc(er.message) + '</div>'; });
  }
  function desenhaVnc(r) {
    var c = $('#sv-vnc-c');
    if (!c) return;
    var ex = 'C:\\Program Files\\TightVNC\\tvnviewer.exe';
    var campo = function (alvo, rot, val, ajuda) {
      return '<label><span>' + rot + '</span><span class="sv-lim-in sv-vnc-in"><input type="text" name="' + alvo + '" value="' + esc(val) + '" placeholder="' + esc(ex) + '" spellcheck="false"></span>' +
        '<small class="mudo">' + ajuda + '</small></label>';
    };
    c.innerHTML = '<fieldset class="sv-lim-g"><legend>Caminho do tvnviewer.exe</legend>' +
      '<p class="mudo sv-lim-gd">O painel manda este caminho para o computador onde você clica em Ver tela. ' +
      'O computador precisa do <b>ver-tela</b> instalado uma vez (instalar.cmd), que guarda a senha do VNC. ' +
      'Só é aceito um arquivo <b>tvnviewer.exe</b> num disco do computador (C:\\…).</p>' +
      campo('meu', 'Só para mim', r.meu, 'Em branco: usa o padrão' + (r.padrao ? ' (' + esc(r.padrao) + ')' : ' do computador (configurar.cmd)') + '.') +
      (r.pode_padrao ? campo('padrao', 'Padrão para todos', r.padrao, 'Vale para quem não definiu o próprio. Em branco: o configurado em cada computador ou o lugar padrão do TightVNC.') : '') +
      '<p class="mudo">Em uso agora para você: <b>' + (r.efetivo ? esc(r.efetivo) : 'o configurado neste computador') + '</b></p></fieldset>' +
      '<fieldset class="sv-lim-g"><legend>Senha do VNC</legend>' +
      (r.pode_padrao
        ? '<p class="mudo sv-lim-gd">Uma senha para todos os acessos. Supervisores usam sem ver: ela não aparece em nenhuma tela, só vai para o TightVNC ao clicar em Ver tela.</p>' +
          '<label><span>' + (r.senha_definida ? 'Trocar a senha' : 'Senha') + '</span><span class="sv-lim-in sv-vnc-in"><input type="password" name="senha" autocomplete="new-password" placeholder="' + (r.senha_definida ? 'deixe em branco para manter' : 'senha do VNC dos operadores') + '"></span>' +
          '<small class="mudo">' + (r.senha_definida ? 'Definida' + (r.senha_quem ? ' por ' + esc(r.senha_quem) : '') + '.' : 'Ainda não definida: o TightVNC pede a senha a cada conexão.') + '</small></label>' +
          (r.senha_definida ? '<label class="sv-vnc-rem"><input type="checkbox" name="remover"> Remover a senha</label>' : '')
        : '<p class="mudo sv-lim-gd">' + (r.senha_definida ? 'Definida pelo administrador: o Ver tela entra direto, sem pedir senha.' : 'O administrador ainda não definiu: o TightVNC vai pedir a senha.') + '</p>') +
      '</fieldset>' +
      '<p class="mudo">Cada computador precisa do ver-tela instalado uma vez: <a href="ver-tela.zip" download>baixar o ver-tela</a> (descompacte e rode instalar.cmd).</p>' +
      '<div class="acoes"><button type="submit">Salvar caminho</button></div><p class="msg" id="sv-vnc-msg" role="status"></p>';
  }
  document.addEventListener('submit', function (e) {
    if (!e.target || e.target.id !== 'sv-vnc-form') return;
    e.preventDefault();
    var f = e.target, msg = $('#sv-vnc-msg');
    msg.className = 'msg'; msg.textContent = 'Salvando…';
    var ch = P.apiPost('vnc_salvar', { alvo: 'meu', caminho: f.elements.meu.value });
    if (f.elements.padrao) ch = ch.then(function () { return P.apiPost('vnc_salvar', { alvo: 'padrao', caminho: f.elements.padrao.value }); });
    if (f.elements.senha && (f.elements.senha.value || (f.elements.remover && f.elements.remover.checked))) {
      ch = ch.then(function () { return P.apiPost('vnc_salvar', { alvo: 'senha', senha: f.elements.senha.value, remover: !!(f.elements.remover && f.elements.remover.checked) }); });
    }
    ch.then(function (r) { desenhaVnc(r); var m = $('#sv-vnc-msg'); m.className = 'msg ok'; m.textContent = 'Salvo.'; })
      .catch(function (er) { msg.className = 'msg erro'; msg.textContent = er.message; });
  });

  // ============================================================ modo Supervisor
  function esqueleto() {
    var perOp = [[1, '1h'], [6, '6h'], [12, '12h'], [24, '24h']].map(function (o) {
      return '<button type="button" data-des-h="' + o[0] + '" aria-pressed="' + (st.des.horas === o[0]) + '">' + o[1] + '</button>';
    }).join('');
    var sitOp = [['ABERTAS', 'Abertas'], ['PENDENTE', 'Pendente'], ['EM_ANDAMENTO', 'Em andamento'], ['NAO_LOCALIZADO', 'Não localizado'], ['RETORNADO', 'Retornado'],
                 ['ENCERRADO', 'Encerrado'], ['TODAS', 'Todas']].map(function (o) { return '<option value="' + o[0] + '"' + (st.ret.sit === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('');
    var diasOp = [[1, 'Hoje'], [2, 'Ontem e hoje'], [7, '7 dias']].map(function (o) { return '<option value="' + o[0] + '"' + (st.ret.dias === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('');
    return '<div class="lay sv"><div id="sv-menu" class="sv-menu"></div><div class="lay-main">' +
      '<div id="sv-avisos"></div>' +
      '<div class="sv-filtros" role="search">' +
        '<div class="sv-ms"><button type="button" class="sv-ms-b" id="sv-ms-b" aria-haspopup="true" aria-expanded="false" aria-controls="sv-ms-p">' +
          '<span>Filas</span> <b id="sv-ms-txt">Todas</b> <span aria-hidden="true">▾</span></button>' +
          '<div class="sv-ms-p" id="sv-ms-p" hidden><div id="sv-ms-l" class="sv-ms-l"></div>' +
          '<div class="sv-ms-a"><button type="button" class="lk" id="sv-ms-todas">Todas as filas</button><button type="button" class="btn peq" id="sv-ms-ok">OK</button></div></div></div>' +
        '<label>Atendente <select id="sv-f-ag"><option value="">Todos</option></select></label>' +
        '<label>Telefone <input type="search" id="sv-f-busca" placeholder="buscar número" inputmode="tel"></label>' +
        botaoSom('sv-som') + '<button type="button" class="btn peq" id="sv-f-limpar">Limpar</button><span class="sv-f-info" id="sv-f-info"></span></div>' +
      '<div id="sv-kpis" class="sv-kpis" data-s="kpis"></div>' +
      '<div id="sv-hoje" class="tiles sv-hoje" data-s="hoje"></div>' +
      '<div class="sv-g sv-g1"><div id="sv-ativas" data-s="ativas"></div><div id="sv-filas" data-s="filas"></div></div>' +
      '<div class="sv-g sv-g0"><div data-s="desempenho">' + cartao('Desempenho da operação', '<div id="sv-des-c"></div>',
        { sub: '<span class="sv-per" role="group" aria-label="Período">' + perOp + '</span>' }) + '</div></div>' +
      '<div class="sv-g sv-g2"><div data-s="retornar">' + cartao('Chamadas para retornar', '<div id="sv-ret-c"></div>', { semPad: true,
        sub: '<span id="sv-ret-sub" class="mudo"></span> <select id="sv-r-dias" aria-label="Período">' + diasOp + '</select> <select id="sv-r-sit" aria-label="Status">' + sitOp + '</select>' +
          ' <button type="button" class="lk sv-ver-todas" data-vivo-sec2="retornar">Ver todas ›</button>' }) + '</div>' +
      '<div id="sv-saude" data-s="saude"></div></div>' +
      '<div class="sv-g sv-g0"><div id="sv-ura" data-s="ura"></div></div>' +
      '<div class="sv-g sv-g0"><div id="sv-ramais" data-s="ramais"></div></div>' +
      '</div></div>';
  }
  function opcoes(sel, lista, valor, todos) {
    var h = '<option value="">' + todos + '</option>' + lista.map(function (o) { return '<option value="' + esc(o[0]) + '">' + esc(o[1]) + '</option>'; }).join('');
    if (sel.getAttribute('data-h') !== h) { sel.innerHTML = h; sel.setAttribute('data-h', h); }
    sel.value = valor;
    if (sel.value !== valor) sel.value = '';
  }
  function menu(d, c) {
    var naUra = d.em_curso.entrantes.filter(function (x) { return x.fase === 'ura'; }).length;
    var nCrit = c.filas.filter(function (x) { return x.sev.n !== 'ok'; }).length;
    var abertas = st.ret.d ? retornosLista(d).filter(function (x) { return ABERTAS[x.situacao] && temFila(x.fila); }).length : null;
    var itS = d.saude ? itensSaude(d) : [], gS = 'ok';
    itS.forEach(function (x) { gS = pior(gS, x.n); });
    var itens = [
      { k: 'geral', nome: 'Supervisor', det: 'visão geral da operação' },
      { k: 'tv', nome: 'TV / Wallboard', det: 'indicadores grandes, para telão' },
      { k: 'ativas', nome: 'Chamadas ativas', det: c.ativasFila.length + ' agora', marca: c.ativasFila.length ? String(c.ativasFila.length) : '' },
      { k: 'filas', nome: 'Filas', det: c.livres + ' livres · ' + c.online + ' online', marca: c.aguardando ? c.aguardando + ' aguardando' : '', alerta: nCrit > 0 },
      { k: 'desempenho', nome: 'Desempenho', det: 'atendimento, SLA, ASA, AHT, abandono' },
      { k: 'retornar', nome: 'Para retornar', det: abertas == null ? 'perdidas sem retorno' : abertas + ' aberta' + (abertas === 1 ? '' : 's'), marca: abertas ? String(abertas) : '' }
    ];
    if (d.ura && !RESTRITO) itens.push({ k: 'ura', nome: 'URA', det: naUra + ' no menu agora · ' + n(d.ura.total) + ' hoje' });
    if (RAMAIS) {
      var rl = d.ramais_lista || [], rUso = rl.filter(function (r) { return r.estado === 'em ligação'; }).length;
      itens.push({ k: 'ramais', nome: 'Ramais', det: rUso + ' em ligação · ' + rl.length + ' ramais' });
    }
    if (d.saude) itens.push({ k: 'saude', nome: 'Saúde da telefonia', det: { ok: 'tudo normal', alerta: 'atenção', critico: 'crítico' }[gS], alerta: gS === 'critico' });
    itens.forEach(function (i) { i.sel = i.k === st.sec; });
    var idade = (Date.now() - P.vivoEm()) / 1000, falha = P.falhaVivo();
    var nv = falha || idade > 20 ? 'critico' : d.erro ? 'alerta' : 'ok';
    var rod = '<div class="sv-atu">' + estado(nv, nv === 'ok' ? 'Atualização em' : falha ? 'Falha ao atualizar' : d.erro ? 'Sem conexão com o Asterisk' : 'Atualização atrasada') +
      '<b>' + esc(d.ts.substr(11, 8)) + '</b><button type="button" class="icone sv-recarrega" id="sv-recarrega" title="Atualizar agora" aria-label="Atualizar agora">⟳</button></div>' +
      (d.restrito ? '' : '<div class="mudo">Histórico às ' + esc(d.coleta ? hm(d.coleta) : '—') + ' · atualiza a cada 3 s</div>');
    return P.menuLado('Telefonia ao vivo', itens, 'data-vivo-sec2', rod);
  }
  function visiveis(d) {
    var root = $('#aba-vivo .sv');
    if (!root) return;
    root.classList.toggle('sv-uma', st.sec !== 'geral');
    $$('[data-s]', root).forEach(function (el) {
      var s = el.getAttribute('data-s'), ok;
      if (s === 'kpis') ok = st.sec !== 'ramais';   // Ramais tem os proprios indicadores e filtros
      else if (s === 'ramais') ok = st.sec === 'ramais';
      else if (s === 'hoje') ok = st.sec === 'geral';
      else if (s === 'ura') ok = (st.sec === 'geral' || st.sec === 'ura') && !!(d.ura && !RESTRITO);
      else if (s === 'saude') ok = (st.sec === 'geral' || st.sec === 'saude') && !!d.saude;
      else ok = st.sec === 'geral' || st.sec === s;
      el.hidden = !ok;
    });
    var fl = $('.sv-filtros', root);
    if (fl) fl.hidden = st.sec === 'ramais';
    $$('.sv-g', root).forEach(function (g) { g.hidden = !$$('[data-s]', g).some(function (x) { return !x.hidden; }); });
    var vt = $('.sv-ver-todas', root);
    if (vt) vt.hidden = st.sec !== 'geral';
  }
  function desenhaSup(d) {
    var sec = $('#aba-vivo');
    if (st.montado !== 'sup' || !$('.sv', sec)) { sec.innerHTML = esqueleto(); st.montado = 'sup'; st.limDesenhado = false; st.des.desenhado = null; }
    $$('.aviso-rede', sec).forEach(function (x) { x.remove(); });
    var c = calcula(d);
    $('#sv-menu').innerHTML = menu(d, c);
    $('#sv-avisos').innerHTML = (d.erro ? '<div class="aviso">Sem conexão com o Asterisk: ' + esc(d.erro) + '. Os números ao vivo podem estar incompletos.</div>' : '') +
      (RESTRITO ? '' : P.avisoCanais(d));
    desenhaFiltroFilas(c.todas);
    var ags = {};
    d.agentes.forEach(function (a) { if (P.OFFLINE.indexOf(a.estado) < 0) ags[a.ramal] = a.nome; });
    d.em_curso.saidas.forEach(function (s) { if (!ags[s.ramal]) ags[s.ramal] = s.nome || s.ramal; });
    opcoes($('#sv-f-ag'), Object.keys(ags).map(function (r) { return [r, ags[r] + ' (' + r + ')']; }).sort(function (a, b) { return a[1].localeCompare(b[1]); }), st.atendente, 'Todos');
    var info = [];
    if (st.filas.length) info.push((st.filas.length > 1 ? 'filas' : 'fila') + ': indicadores, chamadas, filas, desempenho, retornos e aviso sonoro');
    if (st.som && P.audioBloqueado()) info.push('clique em qualquer lugar da página para liberar o som');
    if (st.atendente) info.push('atendente: chamadas ativas');
    if (st.busca) info.push('telefone: chamadas ativas e retornos');
    $('#sv-f-info').textContent = info.length ? 'Filtrando ' + info.join(' · ') : '';
    $('#sv-kpis').innerHTML = kpis(d, c);
    if (st.sec === 'geral') $('#sv-hoje').innerHTML = hojeTiles(d);
    if (st.sec === 'geral' || st.sec === 'ativas') $('#sv-ativas').innerHTML = secAtivas(d, c);
    if (st.sec === 'geral' || st.sec === 'filas') $('#sv-filas').innerHTML = secFilas(d, c);
    if ((st.sec === 'geral' || st.sec === 'ura') && d.ura && !RESTRITO) $('#sv-ura').innerHTML = secUra(d);
    if ((st.sec === 'geral' || st.sec === 'saude') && d.saude) $('#sv-saude').innerHTML = secSaude(d);
    if (st.sec === 'ramais' && P.desenhaRamais) P.desenhaRamais(d);
    visiveis(d);
    if (st.sec === 'geral' || st.sec === 'desempenho') { carregaDes(false); desenhaDes(false); }
    if (st.sec === 'geral' || st.sec === 'retornar') { carregaRet(false); desenhaRet(); }
  }

  // ============================================================ modo TV / wallboard
  function desenhaTv(d) {
    var sec = $('#aba-vivo');
    if (st.montado !== 'tv' || !$('.tv', sec)) {
      sec.innerHTML = '<div class="tv"><header class="tv-cab"><div class="tv-tit">' + svg(IC.fone) + '<div><b>Telefonia</b><span id="tv-sub"></span></div></div>' +
        '<div class="tv-hora" id="tv-rel-h"></div><div class="tv-rel" id="tv-rel"></div><div class="tv-acoes">' + botaoSom('tv-som') + '<button type="button" class="btn" id="tv-cheia">Tela cheia</button>' +
        '<button type="button" class="btn" id="tv-sair">Sair do modo TV</button></div></header>' +
        '<div id="tv-kpis" class="tv-kpis"></div><div class="tv-g"><section class="tv-bloco"><h2>Ligações em espera <span id="tv-esp-n"></span></h2><div id="tv-espera"></div></section>' +
        '<section class="tv-bloco"><h2>Filas</h2><div id="tv-filas"></div></section></div></div>';
      st.montado = 'tv';
    }
    $$('.aviso-rede', sec).forEach(function (x) { x.remove(); });
    var c = calcula(d), L = c.L, tx = c.tx;
    $('#tv-sub').textContent = st.filas.length ? (st.filas.length > 1 ? 'Filas ' : 'Fila ') + txtFilas(c.todas) : 'Todas as filas';
    var falha = P.falhaVivo();
    $('#tv-rel').innerHTML = estado(falha || d.erro ? 'critico' : 'ok', (falha ? 'Sem atualizar: ' + esc(falha) + ' · ' : d.erro ? 'Sem conexão com o Asterisk · ' : '') + 'Atualizado às ' + esc(d.ts.substr(11, 8)));
    var big = function (rot, val, nv, det) {
      return '<div class="tv-kpi sv-k-' + nv + '"><span class="r">' + esc(rot) + '</span><span class="v">' + val + '</span><span class="d">' +
        (nv === 'alerta' || nv === 'critico' ? estado(nv, ROT_NIVEL[nv]) + ' · ' : '') + (det || '') + '</span></div>';
    };
    var nAg = nivelAlto(c.aguardando, L.aguardando_atencao, L.aguardando_critico);
    var nMx = c.aguardando ? nivelAlto(c.maior, L.espera_atencao_s, L.espera_critico_s) : 'ok';
    var nLiv = c.aguardando && !c.livres ? (c.online ? 'alerta' : 'critico') : 'ok';
    // em atendimento: com filtro de fila, so as chamadas que estao com atendentes dessas filas; as que entraram pela fila e
    // foram transferidas para outro setor aparecem a parte (ex.: uma fila de triagem atende e repassa para outra)
    var emConv = c.ativasFila.filter(function (x) { return x.fase === 'conversa'; }), nAtd = emConv.length, detAtd = c.ativasFila.length + ' chamadas ativas';
    if (st.filas.length) {
      var nomesF = c.filas.map(function (x) { return x.f.nome; }), ramaisF = {};
      d.agentes.forEach(function (a) { if (a.ramal && a.filas.some(function (nf) { return nomesF.indexOf(nf) >= 0; })) ramaisF[String(a.ramal)] = 1; });
      var fora = emConv.filter(function (x) { return x.ramal && !ramaisF[String(x.ramal)]; }).length;
      nAtd = emConv.length - fora;
      detAtd = fora ? '+' + fora + ' transferida' + (fora > 1 ? 's' : '') + ' para outros setores' : 'com atendentes ' + (st.filas.length > 1 ? 'destas filas' : 'desta fila');
    }
    // ordem pedida: Aguardando / Disponiveis (so os livres) / Maior espera / Em atendimento / Abandono / SLA / Atendimento
    $('#tv-kpis').innerHTML =
      big('Aguardando', c.aguardando, nAg, 'limite ' + L.aguardando_atencao) +
      big('Disponíveis / Online', c.livres + '<small class="tv-de"> / ' + c.online + '</small>', nLiv, 'livres de ' + c.online + ' online') +
      big('Maior espera', c.aguardando ? dur(c.maior) : '0:00', nMx, 'limite ' + dur(L.espera_atencao_s)) +
      big('Em atendimento', nAtd, 'ok', detAtd) +
      big('Abandono hoje', pctTxt(tx.aband), nivelAband(tx.aband, tx.base, L), n(c.hoje.abandonos) + ' abandonos') +
      big('SLA hoje', pctTxt(tx.sla), nivelSla(tx.sla, tx.base, L), 'meta ' + L.sla_meta + '% em ' + L.sla_segundos + ' s') +
      big('Atendimento hoje', pctTxt(tx.atend), nivelAtend(tx.atend, tx.base, L), 'meta ' + L.atendimento_meta + '%');

    // ligacoes em espera: todas, uma por linha, a mais antiga primeiro
    var esp = [];
    c.filas.forEach(function (x) { (x.f.chamadas || []).forEach(function (ch) { esp.push({ fila: x.f.nome, ch: ch, L: x.L }); }); });
    esp.sort(function (a, b) { return b.ch.espera - a.ch.espera; });
    $('#tv-esp-n').textContent = esp.length ? '· ' + esp.length : '';
    $('#tv-espera').innerHTML = esp.length ? '<div class="tv-filas">' + '<div class="tv-e tv-f-cab"><span>Número</span><span>Fila</span><span>Posição</span><span>Espera</span></div>' +
      esp.map(function (e) {
        var nv = nivelAlto(e.ch.espera, e.L.espera_atencao_s, e.L.espera_critico_s);
        return '<div class="tv-e sv-l-' + nv + '"><span class="tv-e-num">' + esc(e.ch.numero || 'desconhecido') + (e.ch.nome ? '<small>' + esc(e.ch.nome) + '</small>' : '') + '</span>' +
          '<span>' + esc(e.fila) + '</span><span>' + e.ch.posicao + 'º</span><span class="sv-txt-' + nv + '">' + dur(e.ch.espera) + '</span></div>';
      }).join('') + '</div>' : '<div class="tv-al tv-al-ok">' + estado('ok', 'Ninguém aguardando agora.') + '</div>';

    // filas: aguardando | SLA de hoje
    var ordem = { critico: 0, alerta: 1, ok: 2 };
    var fl = c.filas.slice().sort(function (a, b) { return (ordem[a.sev.n] - ordem[b.sev.n]) || (b.f.esperando - a.f.esperando) || a.f.nome.localeCompare(b.f.nome); });
    $('#tv-filas').innerHTML = fl.length ? '<div class="tv-filas">' + '<div class="tv-q tv-f-cab"><span>Fila</span><span>Aguardando</span><span>SLA</span></div>' +
      fl.map(function (x) {
        var na = x.f.esperando ? nivelAlto(x.f.esperando, x.L.aguardando_atencao, x.L.aguardando_critico) : 'ok';
        if (x.f.esperando && na === 'ok') na = nivelAlto(x.f.maior_espera, x.L.espera_atencao_s, x.L.espera_critico_s);
        return '<div class="tv-q sv-l-' + x.sev.n + '"><span class="tv-f-nm sv-b-' + x.sev.n + '">' + esc(x.f.nome) + '</span>' +
          '<span class="' + (x.f.esperando ? 'sv-txt-' + na : 'mudo') + '">' + x.f.esperando + '</span>' +
          '<span class="sv-txt-' + nivelSla(x.tx.sla, x.tx.base, x.L) + '">' + pctTxt(x.tx.sla) + '</span></div>';
      }).join('') + '</div>' : '<p class="vazio">Nenhuma fila.</p>';
  }
  function entraTv() { st.modo = 'tv'; localStorage.setItem('painel-modo', 'tv'); document.body.classList.add('modo-tv'); redesenha(); }
  function saiTv() {
    st.modo = 'sup'; localStorage.setItem('painel-modo', 'sup'); document.body.classList.remove('modo-tv');
    if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen();
    redesenha();
  }
  setInterval(function () { var r = document.getElementById('tv-rel-h'); if (r) r.textContent = new Date().toLocaleTimeString('pt-BR'); }, 1000);

  // ============================================================ eventos
  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t.closest) return;
    var b = t.closest('[data-vivo-sec2]');
    if (b) {
      var k = b.getAttribute('data-vivo-sec2');
      if (k === 'tv') { entraTv(); return; }
      st.sec = k; localStorage.setItem('painel-sv-sec', k); st.limDesenhado = false; st.des.desenhado = null;
      redesenha(); scrollTo(0, 0); return;
    }
    var h = t.closest('[data-des-h]');
    if (h) {
      st.des.horas = +h.getAttribute('data-des-h'); localStorage.setItem('painel-sv-horas', st.des.horas);
      $$('[data-des-h]').forEach(function (x) { x.setAttribute('aria-pressed', String(x === h)); });
      carregaDes(true); desenhaDes(true); return;
    }
    if (t.closest('#sv-ms-b')) { abreFiltroFilas($('#sv-ms-p').hidden); return; }
    if (t.closest('#sv-ms-ok')) { abreFiltroFilas(false); return; }
    if (t.closest('#sv-ms-todas')) { st.filas = []; gravaFilas(); st.somNv = 0; carregaDes(true); redesenha(); return; }
    if (!t.closest('#sv-ms-p')) abreFiltroFilas(false);
    if (t.closest('[data-som]')) {
      st.som = !st.som; localStorage.setItem('painel-sv-som', st.som ? '1' : '0'); st.somNv = 0; st.somT = 0;
      if (st.som) P.bip(1, 880); // mostra como soa e libera o audio no navegador
      marcaSom(); redesenha(); return;
    }
    if (t.closest('#sv-recarrega')) { P.atualizaVivo(); carregaRet(true); carregaDes(true); return; }
    if (t.closest('#sv-f-limpar')) {
      st.filas = []; st.atendente = ''; st.busca = ''; gravaFilas(); abreFiltroFilas(false);
      $('#sv-f-busca').value = ''; carregaDes(true); redesenha(); return;
    }
    var g = t.closest('[data-gaveta]');
    if (g) { P.abreGaveta(g.getAttribute('data-gaveta')); return; }
    if (t.closest('#tv-sair')) { saiTv(); return; }
    if (t.closest('#tv-cheia')) {
      var el = document.documentElement;
      if (document.fullscreenElement) document.exitFullscreen(); else if (el.requestFullscreen) el.requestFullscreen();
    }
  });
  document.addEventListener('change', function (e) {
    var id = e.target && e.target.id;
    var mf = e.target && e.target.getAttribute && e.target.getAttribute('data-ms-fila');
    if (mf != null) {
      st.filas = $$('[data-ms-fila]').filter(function (i) { return i.checked; }).map(function (i) { return i.getAttribute('data-ms-fila'); });
      if (st.filas.length && st.filas.length === $$('[data-ms-fila]').length) st.filas = []; // todas marcadas = todas
      gravaFilas(); st.somNv = 0; carregaDes(true); redesenha();
    }
    else if (id === 'sv-f-ag') { st.atendente = e.target.value; redesenha(); }
    else if (id === 'sv-r-dias') { st.ret.dias = +e.target.value; localStorage.setItem('painel-sv-ret-dias', st.ret.dias); st.ret.d = null; carregaRet(true); desenhaRet(); }
    else if (id === 'sv-r-sit') { st.ret.sit = e.target.value; desenhaRet(); }
  });
  document.addEventListener('input', function (e) {
    if (e.target && e.target.id === 'sv-f-busca') { st.busca = e.target.value.trim(); redesenha(); }
  });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    var p = $('#sv-ms-p');
    if (p && !p.hidden) { abreFiltroFilas(false); $('#sv-ms-b').focus(); return; }
    if (st.modo === 'tv' && P.aba() === 'vivo') saiTv();
  });

  function redesenha() { if (st.ultimoD) desenha(st.ultimoD); }
  function desenha(d) {
    st.ultimoD = d;
    if (!d.limites) return;
    if (st.modo === 'tv') { document.body.classList.add('modo-tv'); desenhaTv(d); }
    else { document.body.classList.remove('modo-tv'); desenhaSup(d); }
    verificaSom(calcula(d));
  }
  // aba Configuracoes > Limites e metas (Administrador: padrao geral e qualquer fila; Supervisor: as filas dele) e Ver tela
  function limites(el) {
    var d = P.vivo();
    if (!CONFIG || !d || !d.limites) return false;
    el.innerHTML = '<div id="sv-lim-c">' + secLimites(d) + '</div>' + secVnc();
    carregaVnc();
    return true;
  }
  window.PainelSupervisor = { desenha: desenha, limites: limites, somLigado: function () { return st.som; } };
})();
