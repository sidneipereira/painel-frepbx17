/* Aba Ao vivo: modo Supervisor (central de monitoramento) e modo TV / wallboard.
   Usa os dados de api.php?f=live (a cada 3 s, pelo app.js) e, sob demanda, f=desempenho e f=retornos.
   Formulas dos indicadores: INDICADORES.md. Nada aqui inventa numero: sem dado, a tela diz que nao ha. */
(function () {
  'use strict';
  var P = window.Painel;
  if (!P || !document.getElementById('aba-vivo')) return;
  var $ = P.$, $$ = P.$$, esc = P.esc, n = P.n, dur = P.dur, estado = P.estado, cartao = P.cartao, lk = P.lk, D = P.D;
  var ADMIN = document.body.getAttribute('data-admin') === '1';
  var RESTRITO = P.RESTRITO;
  var SECOES = ['geral', 'ativas', 'filas', 'desempenho', 'retornar', 'ura', 'saude', 'limites'];

  var st = {
    modo: localStorage.getItem('painel-modo') === 'tv' ? 'tv' : 'sup',
    sec: localStorage.getItem('painel-sv-sec') || 'geral',
    fila: localStorage.getItem('painel-sv-fila') || '',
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
  function pctTxt(v) { return v == null ? '—' : Math.round(v) + '%'; }
  function dh(t) { return t ? t.substr(8, 2) + '/' + t.substr(5, 2) + ' ' + t.substr(11, 5) : ''; }
  function hm(t) { return t ? t.substr(11, 5) : ''; }
  var PIOR = { ok: 0, azul: 0, neutro: 0, alerta: 1, critico: 2 };
  function pior(a, b) { return (PIOR[b] || 0) > (PIOR[a] || 0) ? b : a; }
  // maior valor pior: v >= cr critico, v >= at alerta
  function nivelAlto(v, at, cr) { return v == null ? 'neutro' : v >= cr ? 'critico' : v >= at ? 'alerta' : 'ok'; }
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

  // ============================================================ calculos
  function filasVisiveis(d) {
    // a fila interna "default" do Asterisk (sem nome e sem membros) nao aparece
    return d.filas.filter(function (f) { return f.nome !== f.fila || f.membros > 0 || f.esperando > 0; })
      .sort(function (x, y) { return x.nome.localeCompare(y.nome); });
  }
  function hojeFila(d, f) {
    var h = (d.filas_hoje || {})[f];
    return h || { total: 0, atendidas: 0, abandonos: 0, aband_curtos: 0, no_sla: 0, esp_soma: 0, esp_max: null, conv_soma: 0, repassadas: 0, ontem: null };
  }
  // SLA = atendidas em ate T ÷ (entraram em fila − abandonos curtos ignorados); abandono = (abandonos − curtos) ÷ a mesma base
  function taxas(h) {
    var base = h.total - h.aband_curtos;
    return { base: base, sla: pctN(h.no_sla, base), aband: pctN(h.abandonos - h.aband_curtos, base),
             asa: h.atendidas ? h.esp_soma / h.atendidas : null, aht: h.atendidas ? h.conv_soma / h.atendidas : null,
             transf: pctN(h.repassadas, h.atendidas) };
  }
  function soma(hs) {
    var t = { total: 0, atendidas: 0, abandonos: 0, aband_curtos: 0, no_sla: 0, esp_soma: 0, esp_max: null, conv_soma: 0, repassadas: 0, ontem: { total: 0, no_sla: 0, aband_curtos: 0, abandonos: 0 } };
    hs.forEach(function (h) {
      ['total', 'atendidas', 'abandonos', 'aband_curtos', 'no_sla', 'esp_soma', 'conv_soma', 'repassadas'].forEach(function (k) { t[k] += +h[k] || 0; });
      if (h.esp_max != null) t.esp_max = Math.max(t.esp_max || 0, h.esp_max);
      if (h.ontem) ['total', 'no_sla', 'aband_curtos', 'abandonos'].forEach(function (k) { t.ontem[k] += +h.ontem[k] || 0; });
    });
    return t;
  }
  function nivelSla(v, base, L) {
    if (v == null) return 'neutro';
    if (base < L.amostra_minima) return 'ok';
    return v < L.sla_critico ? 'critico' : v < L.sla_meta ? 'alerta' : 'ok';
  }
  function nivelAband(v, base, L) {
    if (v == null) return 'neutro';
    if (base < L.amostra_minima) return 'ok';
    return nivelAlto(v, L.abandono_atencao, L.abandono_critico);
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
    if (ns === 'alerta' || ns === 'critico') sobe(ns, 'SLA de hoje ' + pctTxt(tx.sla) + ' (meta ' + L.sla_meta + '%)');
    var nb = nivelAband(tx.aband, tx.base, L);
    if (nb === 'alerta' || nb === 'critico') sobe(nb, 'abandono de hoje ' + pctTxt(tx.aband));
    return r;
  }
  function calcula(d) {
    var L = d.limites, todas = filasVisiveis(d);
    if (st.fila && !todas.some(function (f) { return String(f.fila) === st.fila; })) st.fila = '';
    var filas = st.fila ? todas.filter(function (f) { return String(f.fila) === st.fila; }) : todas;
    var linhas = filas.map(function (f) {
      var eq = P.equipeFila(d, f), h = hojeFila(d, f.fila), tx = taxas(h);
      return { f: f, eq: eq, h: h, tx: tx, sev: sevFila(f, eq, tx, L) };
    });
    var c = { L: L, todas: todas, filas: linhas, aguardando: 0, maior: 0 };
    linhas.forEach(function (x) { c.aguardando += x.f.esperando; c.maior = Math.max(c.maior, x.f.maior_espera); });
    if (st.fila && linhas[0]) {
      var eq = linhas[0].eq;
      c.online = eq.online.length; c.livres = eq.livres; c.conversa = eq.conversa; c.pausa = eq.pausa;
      c.tocando = eq.online.filter(function (a) { return a.estado === 'tocando'; }).length;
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
    return c;
  }

  // ============================================================ chamadas ativas
  function ativas(d, L) {
    var out = [];
    d.em_curso.entrantes.forEach(function (c) {
      out.push({ dir: 'E', numero: c.numero, contato: c.contato || '', atendente: c.atendente || '', ramal: c.ramal || '', fila: String(c.fila || ''),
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
      if (st.fila && c.fila !== st.fila) return false;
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
      { t: 'Atendente', o: function (x) { return x.atendente || null; }, v: function (x) { return x.atendente ? esc(x.atendente) + (x.ramal ? ' <small class="mudo">' + esc(x.ramal) + '</small>' : '') : '<span class="mudo">—</span>'; } },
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
          return x.f.esperando ? '<b class="sv-txt-' + nivelAlto(x.f.maior_espera, L.espera_atencao_s, L.espera_critico_s) + '">' + x.f.esperando + '</b><br><small class="mudo">maior ' + dur(x.f.maior_espera) + '</small>' : '<span class="mudo">0</span>'; } },
      { t: 'Livres', n: 1, o: function (x) { return x.eq.livres; }, v: function (x) { return '<span class="' + (x.f.esperando && !x.eq.livres ? 'sv-txt-critico' : '') + '">' + x.eq.livres + '</span>'; } },
      { t: 'Ocupados', n: 1, o: function (x) { return x.eq.conversa + ocupTocando(x.eq); }, dica: 'Em conversa ou tocando agora.', v: function (x) { return x.eq.conversa + ocupTocando(x.eq); } },
      { t: 'Online', n: 1, o: function (x) { return x.eq.online.length; }, dica: 'Atendentes da fila com telefone registrado (livres, ocupados e em pausa).', v: function (x) {
          return x.eq.online.length + (x.eq.pausa ? ' <small class="mudo">(' + x.eq.pausa + ' pausa)</small>' : ''); } },
      { t: 'Atendidas', n: 1, o: function (x) { return x.h.atendidas; }, dica: 'Hoje, nesta fila.', v: function (x) {
          return lk(n(x.h.atendidas), x.h.atendidas && D('entrada', 'Atendidas hoje · ' + x.f.nome, { fila: x.f.fila, desfecho: 'ATENDIDA' }, { hoje: 1 })); } },
      { t: 'Abandonos', n: 1, o: function (x) { return x.h.abandonos; }, dica: 'Hoje. Entre parênteses: taxa de abandono = abandonos ÷ chamadas que entraram na fila.', v: function (x) {
          var nb = nivelAband(x.tx.aband, x.tx.base, L);
          return lk(n(x.h.abandonos), x.h.abandonos && D('entrada', 'Abandonos hoje · ' + x.f.nome, { fila: x.f.fila, desfecho: 'ABANDONO' }, { hoje: 1 })) +
            (x.tx.base ? ' <small class="sv-txt-' + nb + '">(' + pctTxt(x.tx.aband) + ')</small>' : ''); } },
      { t: 'SLA', n: 1, o: function (x) { return x.tx.sla; }, dica: 'Hoje: atendidas com espera até ' + L.sla_segundos + ' s ÷ chamadas que entraram na fila. Meta ' + L.sla_meta + '%.', v: function (x) {
          return x.tx.sla == null ? '<span class="mudo">—</span>' : '<b class="sv-txt-' + nivelSla(x.tx.sla, x.tx.base, L) + '">' + pctTxt(x.tx.sla) + '</b>'; } },
      { t: 'Esp. média', n: 1, o: function (x) { return x.tx.asa; }, dica: 'Hoje: espera média das atendidas (ASA).', v: function (x) { return x.tx.asa == null ? '<span class="mudo">—</span>' : dur(x.tx.asa); } },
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
    var nSla = nivelSla(tx.sla, tx.base, L);
    var nLiv = c.aguardando && !c.livres ? (c.online ? 'alerta' : 'critico') : (c.online ? 'ok' : 'neutro');
    var tend = '';
    if (tx.sla != null && c.slaOntem != null) {
      var dv = Math.round(tx.sla - c.slaOntem);
      tend = (dv > 0 ? '↑ +' : dv < 0 ? '↓ ' : '= ') + dv + ' p.p.';
    }
    var ext = s ? s.canais.externos : null, cap = 0;
    if (s) s.troncos.forEach(function (t) { if (t.max) cap += t.max; });
    var nAtv = c.ativas.length;
    var emConv = c.ativas.filter(function (x) { return x.fase === 'conversa'; }).length;
    var fq = st.fila ? { fila: st.fila } : {};
    fq.em_fila = '1';
    return kpi({ ic: 'fone', rot: 'Chamadas aguardando', val: c.aguardando, n: nAg === 'ok' && nMx !== 'ok' ? 'alerta' : nAg, acao: 'espera',
                 meta: 'Meta: menos de ' + L.aguardando_atencao + ' · crítico a partir de ' + L.aguardando_critico, barra: 100 * c.aguardando / L.aguardando_critico,
                 dica: 'Chamadas aguardando atendimento nas filas agora. Clique para ver quem aguarda.' }) +
      kpi({ ic: 'alvo', rot: 'SLA de atendimento (hoje)', val: pctTxt(tx.sla), n: nSla, tend: tend, det: D('entrada', 'Entraram em fila hoje', fq, { hoje: 1 }),
            meta: 'Meta: ≥ ' + L.sla_meta + '% em até ' + L.sla_segundos + ' s' + (tx.base ? ' · ' + n(tx.base) + ' chamadas' : ''), barra: tx.sla,
            dica: 'Atendidas com espera até ' + L.sla_segundos + ' s ÷ chamadas que entraram em fila hoje' + (L.sla_ignorar_abandono_s ? ' (sem abandonos com menos de ' + L.sla_ignorar_abandono_s + ' s)' : '') +
              '.' + (tend ? '<br>Comparação com ontem até este horário: ' + pctTxt(c.slaOntem) + '.' : '') + (tx.base < L.amostra_minima ? '<br>Poucas chamadas: sem alerta.' : '') }) +
      kpi({ ic: 'relogio', rot: 'Maior espera agora', val: c.aguardando ? dur(c.maior) : '0:00', n: nMx, acao: 'espera',
            meta: 'Limite: ' + dur(L.espera_atencao_s) + ' · crítico ' + dur(L.espera_critico_s), barra: 100 * c.maior / L.espera_critico_s,
            dica: 'Quem está há mais tempo aguardando numa fila agora.' }) +
      kpi({ ic: 'pessoas', rot: 'Atendentes disponíveis', val: c.livres + ' <small>/ ' + c.online + '</small>', n: nLiv, acao: 'livres',
            meta: c.conversa + ' em conversa · ' + c.tocando + ' tocando · ' + c.pausa + ' em pausa', barra: c.online ? 100 * c.livres / c.online : 0,
            dica: 'Livres ÷ online (telefone registrado) nas filas' + (st.fila ? ' da fila escolhida' : '') + '. Ocupação agora: ' + pctTxt(pctN(c.conversa + c.tocando, c.online - c.pausa)) + '.' }) +
      kpi({ ic: 'onda', rot: 'Chamadas ativas', val: nAtv, n: 'azul', acao: 'ativas',
            meta: emConv + ' em conversa' + (ext != null ? ' · ' + ext + (cap ? ' de ' + cap : '') + ' canais de tronco' : ''), barra: cap && ext != null ? 100 * ext / cap : null,
            dica: 'Chamadas com cliente agora (recebidas e efetuadas)' + (st.fila ? ', na fila escolhida' : '') + '.' + (cap ? '<br>Canais: troncos com limite configurado no PBX somam ' + cap + '.' : '') });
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
    var chave = st.des.horas + '|' + st.fila, D_ = st.des;
    if (D_.carregando || (!forca && D_.chave === chave && Date.now() - D_.t < 60000)) return;
    D_.carregando = true;
    if (D_.chave !== chave) { D_.d = null; D_.erro = null; }
    P.api({ f: 'desempenho', horas: st.des.horas, fila: st.fila }).then(function (r) {
      if (st.des.horas + '|' + st.fila !== chave) return;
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
    var L = d.limites, t = { recebidas: 0, atendidas: 0, abandonos: 0, em_fila: 0, at_fila: 0, esp_soma: 0, conv_soma: 0, no_sla: 0, aband_curtos: 0, repassadas: 0 };
    r.serie.forEach(function (s) { Object.keys(t).forEach(function (k) { t[k] += s[k]; }); });
    var base = t.em_fila - t.aband_curtos, sla = pctN(t.no_sla, base), ab = pctN(t.abandonos - t.aband_curtos, base);
    var c = calcula(d);
    var ocup = pctN(c.conversa + c.tocando, c.online - c.pausa);
    var passo = r.passo >= 3600 ? 'por hora' : 'a cada ' + (r.passo / 60) + ' min';
    var ind = '<div class="sv-inds">' +
      indicador('SLA', pctTxt(sla), base ? n(t.no_sla) + ' de ' + n(base) + ' em até ' + r.sla_segundos + ' s' : 'sem chamadas em fila', nivelSla(sla, base, L),
        'Atendidas na fila com espera até ' + r.sla_segundos + ' s ÷ chamadas que entraram em fila' + (L.sla_ignorar_abandono_s ? ' (menos abandonos com menos de ' + L.sla_ignorar_abandono_s + ' s)' : '') + '.') +
      indicador('ASA', t.at_fila ? dur(t.esp_soma / t.at_fila) : '—', 'espera média até o atendimento', 'neutro',
        'Soma da espera na fila das atendidas ÷ atendidas na fila.') +
      indicador('AHT', t.atendidas ? dur(t.conv_soma / t.atendidas) : '—', 'tempo médio de atendimento', 'neutro',
        'Soma do tempo de conversa do atendente ÷ atendidas. Não inclui pausa pós-atendimento nem espera em espera (hold): o PBX não registra esses tempos.') +
      indicador('Abandono', pctTxt(ab), base ? n(t.abandonos - t.aband_curtos) + ' de ' + n(base) : 'sem chamadas em fila', nivelAband(ab, base, L),
        'Abandonos na fila ÷ chamadas que entraram em fila.') +
      indicador('Transferência', pctTxt(pctN(t.repassadas, t.atendidas)), t.atendidas ? n(t.repassadas) + ' de ' + n(t.atendidas) + ' atendidas' : 'sem atendidas', 'neutro',
        'Atendidas que o atendente transferiu para outro ramal ou fila ÷ atendidas.') +
      indicador('Ocupação agora', pctTxt(ocup), c.online ? (c.conversa + c.tocando) + ' de ' + (c.online - c.pausa) + ' disponíveis' : 'ninguém online', 'neutro',
        'Atendentes em conversa ou tocando ÷ atendentes online fora de pausa, neste momento. A ocupação do período depende do tempo logado de cada atendente, que o PBX não registra (membros fixos das filas).') +
      '</div>';
    var ser = r.serie.map(function (s) {
      return { k: s.k, rec: s.recebidas, at: s.atendidas, ab: s.abandonos, esp: s.at_fila ? s.esp_soma / s.at_fila : null, aht: s.atendidas ? s.conv_soma / s.atendidas : null };
    });
    var vazio = !t.recebidas;
    var graf = vazio ? '<p class="vazio sv-vazio">Nenhuma chamada encerrada no período' + (st.fila ? ' nesta fila' : '') + '.</p>' :
      '<div class="sv-graf-g"><div><h3 class="sv-h3">Chamadas ' + passo + '</h3>' + grafLinhas(ser, [
        { k: 'rec', rot: 'Recebidas', cor: 'var(--serie-1)' }, { k: 'at', rot: 'Atendidas', cor: 'var(--serie-3)' }, { k: 'ab', rot: 'Abandonadas', cor: 'var(--serie-2)' }], false, 'Chamadas recebidas, atendidas e abandonadas ' + passo) + '</div>' +
      '<div><h3 class="sv-h3">Tempo médio ' + passo + '</h3>' + grafLinhas(ser, [
        { k: 'esp', rot: 'Espera (ASA)', cor: 'var(--serie-2)' }, { k: 'aht', rot: 'Atendimento (AHT)', cor: 'var(--serie-1)' }], true, 'Tempo médio de espera e de atendimento ' + passo) + '</div>' +
      '<div><h3 class="sv-h3">Atendimento no SLA</h3>' + anelSla(sla, L, base) + '</div></div>' +
      '<details class="ver-tabela"><summary>Ver tabela</summary><div class="rolagem" style="max-height:300px"><table><thead><tr><th>Início</th><th class="n">Recebidas</th><th class="n">Atendidas</th><th class="n">Abandonadas</th><th class="n">Espera média</th><th class="n">Atendimento médio</th><th class="n">SLA</th></tr></thead><tbody>' +
      r.serie.map(function (s) {
        var b = s.em_fila - s.aband_curtos;
        return '<tr><td>' + esc(dh(s.k + ':00')) + '</td><td class="n">' + s.recebidas + '</td><td class="n">' + s.atendidas + '</td><td class="n">' + s.abandonos + '</td><td class="n">' +
          (s.at_fila ? dur(s.esp_soma / s.at_fila) : '—') + '</td><td class="n">' + (s.atendidas ? dur(s.conv_soma / s.atendidas) : '—') + '</td><td class="n">' + pctTxt(pctN(s.no_sla, b)) + '</td></tr>';
      }).join('') + '</tbody></table></div></details>';
    el.innerHTML = ind + graf + '<p class="sv-nota">Chamadas já encerradas, de ' + esc(dh(r.de)) + ' até agora' + (st.fila ? ', só a fila escolhida' : '') +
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
      if (st.fila && x.fila !== st.fila) return false;
      if (R.sit === 'ABERTAS' ? !ABERTAS[x.situacao] : R.sit !== 'TODAS' && x.situacao !== R.sit) return false;
      if (dv && soDig(x.origem).indexOf(dv) < 0) return false;
      return true;
    });
    var abertas = todas.filter(function (x) { return ABERTAS[x.situacao] && (!st.fila || x.fila === st.fila); }).length;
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

  // ============================================================ limites e metas (administrador)
  function secLimites(d) {
    var def = d.limites_def || {}, v = d.limites;
    var campos = Object.keys(def).map(function (k) {
      var x = def[k];
      return '<label' + (x[5] ? dica(esc(x[5])) : '') + '><span>' + esc(x[1]) + '</span><span class="sv-lim-in"><input type="number" name="' + k + '" value="' + esc(v[k]) +
        '" min="' + x[3] + '" max="' + x[4] + '" step="1" required> <small>' + esc(x[2]) + '</small></span>' + (x[5] ? '<small class="mudo">' + esc(x[5]) + '</small>' : '') + '</label>';
    }).join('');
    return cartao('Limites e metas', '<form id="sv-lim-form" class="sv-lim" autocomplete="off">' + campos +
      '<div class="acoes"><button type="submit">Salvar</button></div><p class="msg" id="sv-lim-msg" role="status"></p></form>',
      { sub: 'valem para todos os usuários: cores, alertas e o SLA' });
  }
  document.addEventListener('submit', function (e) {
    if (!e.target || e.target.id !== 'sv-lim-form') return;
    e.preventDefault();
    var f = e.target, dados = {}, msg = $('#sv-lim-msg');
    $$('input', f).forEach(function (i) { dados[i.name] = i.value; });
    msg.className = 'msg'; msg.textContent = 'Salvando…';
    P.apiPost('limites_salvar', dados).then(function () {
      msg.className = 'msg ok'; msg.textContent = 'Salvo. Os indicadores já usam os valores novos.';
      st.des.t = 0; P.atualizaVivo();
    }).catch(function (er) { msg.className = 'msg erro'; msg.textContent = er.message; });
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
        '<label>Fila <select id="sv-f-fila"><option value="">Todas</option></select></label>' +
        '<label>Atendente <select id="sv-f-ag"><option value="">Todos</option></select></label>' +
        '<label>Telefone <input type="search" id="sv-f-busca" placeholder="buscar número" inputmode="tel"></label>' +
        '<button type="button" class="btn peq" id="sv-f-limpar">Limpar</button><span class="sv-f-info" id="sv-f-info"></span></div>' +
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
      '<div id="sv-lim" data-s="limites"></div></div></div>';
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
    var abertas = st.ret.d ? retornosLista(d).filter(function (x) { return ABERTAS[x.situacao] && (!st.fila || x.fila === st.fila); }).length : null;
    var itS = d.saude ? itensSaude(d) : [], gS = 'ok';
    itS.forEach(function (x) { gS = pior(gS, x.n); });
    var itens = [
      { k: 'geral', nome: 'Supervisor', det: 'visão geral da operação' },
      { k: 'tv', nome: 'TV / Wallboard', det: 'indicadores grandes, para telão' },
      { k: 'ativas', nome: 'Chamadas ativas', det: c.ativas.length + ' agora', marca: c.ativas.length ? String(c.ativas.length) : '' },
      { k: 'filas', nome: 'Filas', det: c.livres + ' livres · ' + c.online + ' online', marca: c.aguardando ? c.aguardando + ' aguardando' : '', alerta: nCrit > 0 },
      { k: 'desempenho', nome: 'Desempenho', det: 'SLA, ASA, AHT e abandono' },
      { k: 'retornar', nome: 'Para retornar', det: abertas == null ? 'perdidas sem retorno' : abertas + ' aberta' + (abertas === 1 ? '' : 's'), marca: abertas ? String(abertas) : '' }
    ];
    if (d.ura && !RESTRITO) itens.push({ k: 'ura', nome: 'URA', det: naUra + ' no menu agora · ' + n(d.ura.total) + ' hoje' });
    if (d.saude) itens.push({ k: 'saude', nome: 'Saúde da telefonia', det: { ok: 'tudo normal', alerta: 'atenção', critico: 'crítico' }[gS], alerta: gS === 'critico' });
    if (ADMIN) itens.push({ k: 'limites', nome: 'Limites e metas', det: 'cores, alertas e SLA' });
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
      if (s === 'kpis') ok = true;
      else if (s === 'hoje') ok = st.sec === 'geral';
      else if (s === 'limites') ok = st.sec === 'limites' && ADMIN;
      else if (s === 'ura') ok = (st.sec === 'geral' || st.sec === 'ura') && !!(d.ura && !RESTRITO);
      else if (s === 'saude') ok = (st.sec === 'geral' || st.sec === 'saude') && !!d.saude;
      else ok = st.sec === 'geral' || st.sec === s;
      el.hidden = !ok;
    });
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
    opcoes($('#sv-f-fila'), c.todas.map(function (f) { return [String(f.fila), f.nome]; }), st.fila, 'Todas');
    var ags = {};
    d.agentes.forEach(function (a) { if (P.OFFLINE.indexOf(a.estado) < 0) ags[a.ramal] = a.nome; });
    d.em_curso.saidas.forEach(function (s) { if (!ags[s.ramal]) ags[s.ramal] = s.nome || s.ramal; });
    opcoes($('#sv-f-ag'), Object.keys(ags).map(function (r) { return [r, ags[r] + ' (' + r + ')']; }).sort(function (a, b) { return a[1].localeCompare(b[1]); }), st.atendente, 'Todos');
    var info = [];
    if (st.fila) info.push('fila: indicadores, chamadas, filas, desempenho e retornos');
    if (st.atendente) info.push('atendente: chamadas ativas');
    if (st.busca) info.push('telefone: chamadas ativas e retornos');
    $('#sv-f-info').textContent = info.length ? 'Filtrando ' + info.join(' · ') : '';
    $('#sv-kpis').innerHTML = kpis(d, c);
    if (st.sec === 'geral') $('#sv-hoje').innerHTML = hojeTiles(d);
    if (st.sec === 'geral' || st.sec === 'ativas') $('#sv-ativas').innerHTML = secAtivas(d, c);
    if (st.sec === 'geral' || st.sec === 'filas') $('#sv-filas').innerHTML = secFilas(d, c);
    if ((st.sec === 'geral' || st.sec === 'ura') && d.ura && !RESTRITO) $('#sv-ura').innerHTML = secUra(d);
    if ((st.sec === 'geral' || st.sec === 'saude') && d.saude) $('#sv-saude').innerHTML = secSaude(d);
    if (st.sec === 'limites' && ADMIN && !st.limDesenhado) { $('#sv-lim').innerHTML = secLimites(d); st.limDesenhado = true; }
    visiveis(d);
    if (st.sec === 'geral' || st.sec === 'desempenho') { carregaDes(false); desenhaDes(false); }
    if (st.sec === 'geral' || st.sec === 'retornar') { carregaRet(false); desenhaRet(); }
  }

  // ============================================================ modo TV / wallboard
  function desenhaTv(d) {
    var sec = $('#aba-vivo');
    if (st.montado !== 'tv' || !$('.tv', sec)) {
      sec.innerHTML = '<div class="tv"><header class="tv-cab"><div class="tv-tit">' + svg(IC.fone) + '<div><b>Telefonia</b><span id="tv-sub"></span></div></div>' +
        '<div class="tv-hora" id="tv-rel-h"></div><div class="tv-rel" id="tv-rel"></div><div class="tv-acoes"><button type="button" class="btn" id="tv-cheia">Tela cheia</button>' +
        '<button type="button" class="btn" id="tv-sair">Sair do modo TV</button></div></header>' +
        '<div id="tv-kpis" class="tv-kpis"></div><div class="tv-g"><section class="tv-bloco"><h2>Filas</h2><div id="tv-filas"></div></section>' +
        '<section class="tv-bloco"><h2>Alertas</h2><div id="tv-alertas"></div></section></div></div>';
      st.montado = 'tv';
    }
    $$('.aviso-rede', sec).forEach(function (x) { x.remove(); });
    var c = calcula(d), L = c.L, tx = c.tx;
    $('#tv-sub').textContent = st.fila ? 'Fila ' + (c.filas[0] ? c.filas[0].f.nome : '') : 'Todas as filas';
    var falha = P.falhaVivo();
    $('#tv-rel').innerHTML = estado(falha || d.erro ? 'critico' : 'ok', 'Atualizado às ' + esc(d.ts.substr(11, 8)));
    var big = function (rot, val, nv, det) {
      return '<div class="tv-kpi sv-k-' + nv + '"><span class="r">' + esc(rot) + '</span><span class="v">' + val + '</span><span class="d">' +
        (nv === 'alerta' || nv === 'critico' ? estado(nv, ROT_NIVEL[nv]) + ' · ' : '') + (det || '') + '</span></div>';
    };
    var nAg = nivelAlto(c.aguardando, L.aguardando_atencao, L.aguardando_critico);
    var nMx = c.aguardando ? nivelAlto(c.maior, L.espera_atencao_s, L.espera_critico_s) : 'ok';
    var nLiv = c.aguardando && !c.livres ? (c.online ? 'alerta' : 'critico') : 'ok';
    $('#tv-kpis').innerHTML =
      big('Aguardando', c.aguardando, nAg, 'limite ' + L.aguardando_atencao) +
      big('Maior espera', c.aguardando ? dur(c.maior) : '0:00', nMx, 'limite ' + dur(L.espera_atencao_s)) +
      big('SLA hoje', pctTxt(tx.sla), nivelSla(tx.sla, tx.base, L), 'meta ' + L.sla_meta + '% em ' + L.sla_segundos + ' s') +
      big('Disponíveis', c.livres + '<small>/' + c.online + '</small>', nLiv, c.conversa + ' em conversa · ' + c.pausa + ' pausa') +
      big('Em atendimento', c.ativas.filter(function (x) { return x.fase === 'conversa'; }).length, 'ok', c.ativas.length + ' chamadas ativas') +
      big('Abandono hoje', pctTxt(tx.aband), nivelAband(tx.aband, tx.base, L), n(c.hoje.abandonos) + ' abandonos');
    var ordem = { critico: 0, alerta: 1, ok: 2 };
    var fl = c.filas.slice().sort(function (a, b) { return (ordem[a.sev.n] - ordem[b.sev.n]) || (b.f.esperando - a.f.esperando) || a.f.nome.localeCompare(b.f.nome); });
    $('#tv-filas').innerHTML = fl.length ? '<div class="tv-filas">' + '<div class="tv-f tv-f-cab"><span>Fila</span><span>Aguard.</span><span>Maior espera</span><span>Livres</span><span>SLA</span></div>' +
      fl.map(function (x) {
        return '<div class="tv-f sv-l-' + x.sev.n + '"><span class="tv-f-nm sv-b-' + x.sev.n + '">' + esc(x.f.nome) + '</span><span>' + x.f.esperando + '</span><span>' +
          (x.f.esperando ? dur(x.f.maior_espera) : '—') + '</span><span>' + x.eq.livres + '<small>/' + x.eq.online.length + '</small></span><span class="sv-txt-' + nivelSla(x.tx.sla, x.tx.base, L) + '">' + pctTxt(x.tx.sla) + '</span></div>';
      }).join('') + '</div>' : '<p class="vazio">Nenhuma fila.</p>';
    var al = [];
    if (falha) al.push({ n: 'critico', t: 'Painel sem atualizar: ' + falha });
    if (d.erro) al.push({ n: 'critico', t: 'Sem conexão com o Asterisk' });
    c.filas.forEach(function (x) { x.sev.motivos.forEach(function (m) { al.push({ n: m.n, t: x.f.nome + ': ' + m.t }); }); });
    itensSaude(d).forEach(function (x) { if (x.n === 'alerta' || x.n === 'critico') al.push({ n: x.n, t: x.rot + ': ' + x.val }); });
    al.sort(function (a, b) { return ordem[a.n] - ordem[b.n]; });
    $('#tv-alertas').innerHTML = al.length ? al.slice(0, 8).map(function (a) { return '<div class="tv-al tv-al-' + a.n + '">' + estado(a.n, a.t) + '</div>'; }).join('') +
      (al.length > 8 ? '<p class="mudo">+ ' + (al.length - 8) + ' alertas</p>' : '') : '<div class="tv-al tv-al-ok">' + estado('ok', 'Nenhum alerta. Operação normal.') + '</div>';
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
    if (t.closest('#sv-recarrega')) { P.atualizaVivo(); carregaRet(true); carregaDes(true); return; }
    if (t.closest('#sv-f-limpar')) {
      st.fila = ''; st.atendente = ''; st.busca = ''; localStorage.setItem('painel-sv-fila', '');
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
    if (id === 'sv-f-fila') { st.fila = e.target.value; localStorage.setItem('painel-sv-fila', st.fila); carregaDes(true); redesenha(); }
    else if (id === 'sv-f-ag') { st.atendente = e.target.value; redesenha(); }
    else if (id === 'sv-r-dias') { st.ret.dias = +e.target.value; localStorage.setItem('painel-sv-ret-dias', st.ret.dias); st.ret.d = null; carregaRet(true); desenhaRet(); }
    else if (id === 'sv-r-sit') { st.ret.sit = e.target.value; desenhaRet(); }
  });
  document.addEventListener('input', function (e) {
    if (e.target && e.target.id === 'sv-f-busca') { st.busca = e.target.value.trim(); redesenha(); }
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && st.modo === 'tv' && P.aba() === 'vivo') saiTv(); });

  function redesenha() { if (st.ultimoD) desenha(st.ultimoD); }
  function desenha(d) {
    st.ultimoD = d;
    if (!d.limites) return;
    if (st.modo === 'tv') { document.body.classList.add('modo-tv'); desenhaTv(d); }
    else { document.body.classList.remove('modo-tv'); desenhaSup(d); }
  }
  window.PainelSupervisor = { desenha: desenha };
})();
