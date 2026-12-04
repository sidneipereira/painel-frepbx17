// Aba "Análise": comparar períodos, analisar uma fila, o detalhamento das filas (cada passagem pela fila ou
// por atendente), o detalhamento das ligações (uma a uma, com as transferências) e o volume por tronco.
// Usa as peças de app.js (window.Painel) e a mesma gaveta de detalhes: todo número leva às chamadas.
(function () {
  'use strict';
  var P = window.Painel, sec = document.getElementById('aba-analise');
  if (!P || !sec) return;
  var $ = P.$, $$ = P.$$, esc = P.esc, n = P.n, dur = P.dur, cartao = P.cartao, tabela = P.tabela, lk = P.lk;

  var DS = ['', 'Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];          // indice = DAYOFWEEK do MySQL (1 = domingo)
  var DS_LONGO = ['', 'domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
  var ORDEM_DS = [2, 3, 4, 5, 6, 7, 1];                                        // segunda primeiro
  var FAIXAS = ['', 'até 15s', '16 a 30s', '31 a 60s', '1 a 2 min', '2 a 5 min', 'mais de 5 min'];
  var MODOS = [['comp', 'Comparar períodos'], ['fila', 'Fila'], ['registro', 'Detalhamento das filas'], ['ligacoes', 'Detalhamento das ligações'], ['tronco', 'Troncos']];
  var DESC_MODO = { comp: 'dois períodos lado a lado', fila: 'indicadores, mapa de calor e atendentes', registro: 'cada passagem ou por atendente',
                    ligacoes: 'recebidas e efetuadas, uma a uma', tronco: 'volume, falhas e simultâneas' };
  var PRESETS = [
    ['dia', 'Hoje × ontem'], ['dia_sem', 'Hoje × mesmo dia da semana passada'], ['ontem', 'Ontem × anteontem'],
    ['ontem_sem', 'Ontem × mesmo dia da semana anterior'], ['semana', 'Esta semana × semana passada'],
    ['semana_ant', 'Semana passada × semana retrasada'], ['mes', 'Este mês × mês passado'],
    ['mes_ant', 'Mês passado × mês retrasado'], ['custom', 'Escolher as datas…']
  ];
  var PERIODOS = [['hoje', 'Hoje'], ['ontem', 'Ontem'], ['7d', '7 dias'], ['mes', 'Este mês'], ['mesant', 'Mês passado']];

  var OP = null, carregando = 0, montado = null;
  var modo = localStorage.getItem('painel-analise-modo') || 'comp';
  var st = {
    comp: { p: 'dia', fila: '', tronco: '', media: false, corte: true },
    fila: { p: '7d', fila: '' },
    registro: { p: 'hoje', fila: '', atendente: '', evento: '', ver: 'passagens' },
    ligacoes: { p: 'hoje', tronco: '', sentido: '', desfecho: '', ramal: '', numero: '' },
    tronco: { p: '7d', tronco: '' }
  };

  // ------------------------------------------------------------ datas
  function dt(s) { return new Date(+s.substr(0, 4), +s.substr(5, 2) - 1, +s.substr(8, 2)); }
  function soma(s, d) { var x = dt(s); x.setDate(x.getDate() + d); return P.iso(x); }
  function br(s) { return s.substr(8, 2) + '/' + s.substr(5, 2); }
  function brAno(s) { return br(s) + '/' + s.substr(0, 4); }
  function diaSem(s) { return DS[dt(s).getDay() + 1].toLowerCase(); }
  function rotPer(de, ate) { return de === ate ? br(de) + ' (' + diaSem(de) + ')' : br(de) + ' a ' + br(ate) + ' (' + (Math.round((dt(ate) - dt(de)) / 864e5) + 1) + ' dias)'; }
  function mesFim(ano, mes) { return P.iso(new Date(ano, mes + 1, 0)); }

  // [deA, ateA, deB, ateB]; A é o período analisado, B o de referência
  function presetComp(p, hoje) {
    var h = dt(hoje), seg = soma(hoje, -((h.getDay() + 6) % 7)), y = h.getFullYear(), m = h.getMonth();
    switch (p) {
      case 'dia': return [hoje, hoje, soma(hoje, -1), soma(hoje, -1)];
      case 'dia_sem': return [hoje, hoje, soma(hoje, -7), soma(hoje, -7)];
      case 'ontem': return [soma(hoje, -1), soma(hoje, -1), soma(hoje, -2), soma(hoje, -2)];
      case 'ontem_sem': return [soma(hoje, -1), soma(hoje, -1), soma(hoje, -8), soma(hoje, -8)];
      case 'semana': return [seg, hoje, soma(seg, -7), soma(hoje, -7)];
      case 'semana_ant': return [soma(seg, -7), soma(seg, -1), soma(seg, -14), soma(seg, -8)];
      case 'mes':
        var ini = P.iso(new Date(y, m, 1)), iniB = P.iso(new Date(y, m - 1, 1)), fimB = mesFim(y, m - 1);
        var mesmo = P.iso(new Date(y, m - 1, h.getDate()));
        return [ini, hoje, iniB, mesmo < fimB && mesmo.substr(5, 2) === iniB.substr(5, 2) ? mesmo : fimB];
      case 'mes_ant': return [P.iso(new Date(y, m - 1, 1)), mesFim(y, m - 1), P.iso(new Date(y, m - 2, 1)), mesFim(y, m - 2)];
    }
    return null;
  }

  // ------------------------------------------------------------ formatos e variação
  function fmtN(v) { return v == null ? '—' : n(Math.round(v * 10) / 10); }
  function fmtP(v) { return v == null ? '—' : v.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '%'; }
  function fmt(v, tipo) { return tipo === 'p' ? fmtP(v) : tipo === 'd' ? (v == null ? '—' : dur(v)) : fmtN(v); }
  function taxa(a, b) { return +b ? 100 * a / b : null; }
  // transferencia por atendente: so as chamadas fora das filas que transferem por funcao (ex.: triagem); cor pelos limites
  // de Limites e metas (meta ate X% e o proprio X ainda e normal). Atendente so com chamadas dessas filas: sem meta.
  function transfAtendente(r, lim) {
    var at = +r.at_meta, rep = +r.rep_meta, tot = +r.repassadas;
    var bruto = tot ? n(tot) + ' <small class="mudo">' + fmtP(taxa(tot, +r.atendidas)) + '</small>' : '<span class="mudo">0</span>';
    if (!lim || r.at_meta == null) return bruto;
    if (!at) return bruto + ' <small class="mudo" title="Só atendeu chamadas de filas que transferem por função (' + esc(lim.excluir) + '): fora da meta.">sem meta</small>';
    var v = taxa(rep, at), nv = at < +lim.amostra ? 'ok' : v > +lim.critico ? 'critico' : v > +lim.atencao ? 'alerta' : 'ok';
    var cor = '<b class="sv-txt-' + nv + '" title="Transferidas ÷ atendidas, sem as filas que transferem por função. Meta até ' + lim.atencao + '%.">' + fmtP(v) + '</b>';
    if (at === +r.atendidas) return (tot ? n(tot) : '0') + ' ' + cor; // todas as chamadas dele contam para a meta
    return bruto + ' <small class="mudo" title="Sem as chamadas das filas ' + esc(lim.excluir) + '">· na meta</small> ' + cor;
  }
  // variação de A em relação a B; melhor = 'mais' | 'menos' | '' (só volume)
  function variacao(a, b, tipo, melhor) {
    if (a == null || b == null) return '<span class="var neutro">—</span>';
    var d = Math.round((a - b) * 10) / 10;
    if (!d) return '<span class="var neutro">= igual</span>';
    var s = d > 0 ? '+' : '−', ab = Math.abs(d), txt;
    if (tipo === 'p') txt = s + ab.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' p.p.';
    else if (tipo === 'd') txt = s + dur(ab);
    else {
      var pc = +b ? Math.round(100 * ab / Math.abs(b)) : null;
      txt = s + fmtN(ab) + (pc != null && pc <= 999 ? ' (' + s + pc + '%)' : '');
    }
    var cl = melhor === 'mais' ? (d > 0 ? 'bom' : 'ruim') : melhor === 'menos' ? (d < 0 ? 'bom' : 'ruim') : 'neutro';
    var rot = cl === 'bom' ? 'melhorou' : cl === 'ruim' ? 'piorou' : '';
    return '<span class="var ' + cl + '"' + (rot ? ' title="' + rot + '"' : '') + '><i aria-hidden="true">' + (d > 0 ? '▲' : '▼') + '</i> ' + txt + '</span>';
  }

  // ------------------------------------------------------------ gráficos próprios da análise
  // linhas A × B (B tracejada): xs = [{rot, tit}], series = [{rot, cls, v: []}]
  function grafLinhas(xs, series, titulo) {
    var temDado = series.some(function (s) { return s.v.some(function (v) { return v > 0; }); });
    if (!xs.length || !temDado) return '<p class="vazio">Nada no período.</p>';
    var W = 760, H = 230, pe = 34, pd = 8, pt = 10, pb = 24, max = 0;
    series.forEach(function (s) { s.v.forEach(function (v) { max = Math.max(max, v || 0); }); });
    var passo = max <= 5 ? 1 : Math.pow(10, Math.floor(Math.log(max / 4) / Math.LN10));
    [1, 2, 5, 10].some(function (m) { if (max / (passo * m) <= 5) { passo *= m; return true; } });
    var topo = Math.max(passo, Math.ceil(max / passo) * passo);
    var aw = (W - pe - pd) / xs.length;
    var x = function (i) { return pe + aw * i + aw / 2; };
    var y = function (v) { return pt + (H - pt - pb) * (1 - (v || 0) / topo); };
    var g = '';
    for (var v = 0; v <= topo; v += passo) {
      g += '<line class="grade-l" x1="' + pe + '" x2="' + (W - pd) + '" y1="' + y(v) + '" y2="' + y(v) + '"/><text x="' + (pe - 6) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + v + '</text>';
    }
    var cada = Math.ceil(xs.length / 12);
    xs.forEach(function (p, i) {
      if (i % cada === 0) g += '<text x="' + x(i) + '" y="' + (H - 6) + '" text-anchor="middle">' + esc(p.rot) + '</text>';
    });
    g += '<line class="base" x1="' + pe + '" x2="' + (W - pd) + '" y1="' + y(0) + '" y2="' + y(0) + '"/>';
    series.forEach(function (s) {
      var d = '', ant = false;
      s.v.forEach(function (val, i) {
        if (val == null) { ant = false; return; }
        d += (ant ? 'L' : 'M') + x(i).toFixed(1) + ',' + y(val).toFixed(1); ant = true;
      });
      g += '<path class="linha ' + s.cls + '" d="' + d + '"/>';
    });
    xs.forEach(function (p, i) {
      var dica = '<b>' + esc(p.tit) + '</b>' + series.map(function (s) { return '<br>' + esc(s.rot) + ': ' + fmtN(s.v[i]); }).join('');
      g += '<rect class="alvo" x="' + (pe + aw * i) + '" y="' + pt + '" width="' + aw + '" height="' + (H - pt - pb) + '" data-dica="' + esc(dica) + '"/>';
    });
    var tab = '<details class="ver-tabela"><summary>Ver em tabela</summary>' + tabela([{ t: '', v: function (r) { return esc(r.tit); } }].concat(series.map(function (s, k) {
      return { t: s.rot, n: 1, v: function (r) { return fmtN(series[k].v[r.i]); } };
    })), xs.map(function (p, i) { return { tit: p.tit, i: i }; })) + '</details>';
    return '<div class="legenda">' + series.map(function (s) { return '<span class="leg-linha"><i class="an-marca ' + s.cls + '"></i>' + esc(s.rot) + '</span>'; }).join('') +
      '</div><svg class="grafico" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" role="img" aria-label="' + esc(titulo) + '">' + g + '</svg>' + tab;
  }

  // mapa de calor dia da semana × hora (média por dia de cada dia da semana); detFn(d, h) monta o atalho da gaveta
  function mapaCalor(linhas, diasSemana, rotulo, detFn) {
    var m = {}, hmin = 24, hmax = -1, max = 0;
    linhas.forEach(function (r) {
      var q = diasSemana[r.d] || 1, v = +r.n / q;
      m[r.d + '-' + r.h] = { v: v, n: +r.n, a: r.a != null ? +r.a : null, q: q };
      hmin = Math.min(hmin, +r.h); hmax = Math.max(hmax, +r.h); max = Math.max(max, v);
    });
    if (hmax < 0) return '<p class="vazio">Nada no período.</p>';
    hmin = Math.min(hmin, 8); hmax = Math.max(hmax, 18);
    var cols = hmax - hmin + 1;
    var h = '<div class="calor" style="grid-template-columns:42px repeat(' + cols + ', minmax(0, 1fr))"><span></span>';
    for (var x = hmin; x <= hmax; x++) h += '<span class="hd">' + x + 'h</span>';
    ORDEM_DS.forEach(function (d) {
      h += '<span class="dl">' + DS[d] + '</span>';
      for (var x = hmin; x <= hmax; x++) {
        var c = m[d + '-' + x];
        if (!c) { h += '<span class="c vazio-c" data-dica="' + esc('<b>' + DS_LONGO[d] + ', ' + x + 'h</b><br>nenhuma chamada') + '"></span>'; continue; }
        var nivel = Math.min(7, Math.max(1, Math.ceil(7 * c.v / max)));
        var dica = '<b>' + DS_LONGO[d] + ', ' + x + 'h às ' + x + ':59</b><br>média ' + fmtN(c.v) + ' por ' + DS_LONGO[d] + ' (' + n(c.n) + ' em ' + c.q + ' ' + DS_LONGO[d] + (c.q > 1 ? 's' : '') + ')' +
          (c.a != null ? '<br>atendidas ' + n(c.a) + ' (' + fmtP(taxa(c.a, c.n)) + ')' : '') + '<br>clique para ver as chamadas';
        h += '<button type="button" class="c q' + nivel + '" data-dica="' + esc(dica) + '" ' + P.detAttr(detFn(d, x)) + ' aria-label="' + esc(DS_LONGO[d] + ' ' + x + 'h: ' + fmtN(c.v)) + '"></button>';
      }
    });
    h += '</div><div class="calor-leg"><span>menos</span>' + [1, 2, 3, 4, 5, 6, 7].map(function (k) { return '<i class="q' + k + '"></i>'; }).join('') +
      '<span>mais</span><span class="mudo" style="margin-left:12px">' + esc(rotulo) + ' · maior: ' + fmtN(max) + '</span></div>';
    var tl = ORDEM_DS.map(function (d) { var o = { d: d }; for (var x = hmin; x <= hmax; x++) o[x] = m[d + '-' + x] ? m[d + '-' + x].v : 0; return o; });
    var cs = [{ t: '', v: function (r) { return DS[r.d]; } }];
    for (var k = hmin; k <= hmax; k++) (function (k) { cs.push({ t: k + 'h', n: 1, v: function (r) { return r[k] ? fmtN(r[k]) : '<span class="mudo">0</span>'; } }); })(k);
    return h + '<details class="ver-tabela"><summary>Ver em tabela</summary><div class="rolagem">' + tabela(cs, tl) + '</div></details>';
  }

  // série por hora do dia (0-23) só com as horas de interesse
  function horas(listas) {
    var hmin = 8, hmax = 18;
    listas.forEach(function (l) { l.forEach(function (r) { hmin = Math.min(hmin, +r.h); hmax = Math.max(hmax, +r.h); }); });
    var out = [];
    for (var h = hmin; h <= hmax; h++) out.push(h);
    return out;
  }
  function porHora(l, campo) { var o = {}; l.forEach(function (r) { o[+r.h] = +r[campo]; }); return o; }

  // o coletor grava o abandono com segundos e posição ("Desistiu após 20s na fila (posição 2)"): vira um motivo só
  function agrupaMotivos(l) {
    var o = {}, out = [];
    l.forEach(function (r) {
      var ab = r.desfecho === 'ABANDONO';
      var k = ab ? 'ABANDONO|' : r.desfecho + '|' + r.detalhe;
      if (!o[k]) { o[k] = { desfecho: r.desfecho, detalhe: ab ? 'Desistiu na fila' : r.detalhe, agrupado: ab, n: 0 }; out.push(o[k]); }
      o[k].n += +r.n;
    });
    return out;
  }
  function filtroMotivo(r) { return r.agrupado ? { desfecho: r.desfecho } : { desfecho: r.desfecho, detalhe: r.detalhe }; }

  // aviso quando o período começa antes do primeiro dia com dados (números menores que a realidade)
  function avisoHistorico(periodos) {
    var h = OP.historico || {}, l = [];
    [['e', 'entrantes'], ['s', 'saídas']].forEach(function (x) {
      var ini = h[x[0]];
      if (!ini) return;
      var afetados = periodos.filter(function (p) { return p[1] < ini; }).map(function (p) { return p[0]; });
      if (afetados.length) l.push('o histórico de ' + x[1] + ' começa em ' + brAno(ini) + (periodos.length > 1 ? ' (afeta ' + afetados.join(' e ') + ')' : ''));
    });
    return l.length ? '<div class="aviso">Período com dados incompletos: ' + esc(l.join('; ')) + '. Os números desse trecho não refletem a realidade.</div>' : '';
  }

  // ------------------------------------------------------------ atalhos para a gaveta
  function det(t, alvo, f, de, ate, sub) {
    var o = { t: t, a: alvo, f: f || {}, de: de, ate: ate };
    if (sub) o.sub = sub;
    return o;
  }

  // ------------------------------------------------------------ montagem dos controles
  function selFilas(id, valor) {
    var f = OP.filas, cods = Object.keys(f).sort(function (a, b) { return String(f[a]).localeCompare(f[b]); });
    return '<label>Fila <select id="' + id + '"><option value="">' + (OP.restrito ? 'Todas as minhas filas' : 'Todas as filas') + '</option>' + cods.map(function (c) {
      return '<option value="' + esc(c) + '"' + (c === valor ? ' selected' : '') + '>' + esc(f[c]) + ' (' + esc(c) + ')</option>';
    }).join('') + '</select></label>';
  }
  function selTroncos(id, valor) {
    if (OP.restrito) return '';
    return '<label>Tronco <select id="' + id + '"><option value="">Todos os troncos</option>' + OP.troncos.map(function (t) {
      return '<option value="' + esc(t) + '"' + (t === valor ? ' selected' : '') + '>' + esc(t) + '</option>';
    }).join('') + '</select></label>';
  }
  function botoesPeriodo(sel) {
    return PERIODOS.map(function (o) { return '<button type="button" data-an-p="' + o[0] + '" aria-pressed="' + (o[0] === sel) + '">' + o[1] + '</button>'; }).join('') +
      '<span class="mudo">ou</span><input type="date" class="an-de" aria-label="De"><input type="date" class="an-ate" aria-label="Até"><button type="button" class="an-aplicar">Aplicar</button>';
  }

  function monta() {
    var modos = MODOS.filter(function (m) { return m[0] !== 'tronco' || !OP.restrito; });
    if (!modos.some(function (m) { return m[0] === modo; })) modo = 'comp';
    var menu = P.menuLado('Análise', modos.map(function (m) { return { k: m[0], nome: m[1], det: DESC_MODO[m[0]], sel: m[0] === modo }; }), 'data-an-modo');
    var h = '';
    if (modo === 'comp') {
      var c = st.comp;
      h += '<div class="filtros an-filtros"><label>Comparar <select id="an-preset">' + PRESETS.map(function (p) {
        return '<option value="' + p[0] + '"' + (p[0] === c.p ? ' selected' : '') + '>' + p[1] + '</option>';
      }).join('') + '</select></label>' +
        '<span class="an-custom"' + (c.p === 'custom' ? '' : ' hidden') + '><b class="an-ab a">A</b><input type="date" id="an-de-a" aria-label="A de"><input type="date" id="an-ate-a" aria-label="A até">' +
        '<b class="an-ab b">B</b><input type="date" id="an-de-b" aria-label="B de"><input type="date" id="an-ate-b" aria-label="B até"><button type="button" class="an-aplicar">Comparar</button></span>' +
        selFilas('an-fila', c.fila) + selTroncos('an-tronco', c.tronco) +
        '<label class="chk" id="an-corte-l"><input type="checkbox" id="an-corte"' + (c.corte ? ' checked' : '') + '> até o mesmo horário</label>' +
        '<label class="chk"><input type="checkbox" id="an-media"' + (c.media ? ' checked' : '') + '> média por dia</label></div>';
    } else if (modo === 'fila') {
      h += '<div class="filtros an-filtros">' + selFilas('an-fila', st.fila.fila) + botoesPeriodo(st.fila.p) + '</div>';
    } else if (modo === 'registro') {
      var RG = st.registro;
      h += '<div class="filtros an-filtros"><label>Ver <select id="an-reg-ver">' + [['passagens', 'Passagens pela fila'], ['atend', 'Por atendente']].map(function (o) {
          return '<option value="' + o[0] + '"' + (o[0] === RG.ver ? ' selected' : '') + '>' + o[1] + '</option>';
        }).join('') + '</select></label>' + selFilas('an-fila', RG.fila) +
        '<label>Atendente <select id="an-reg-ag"><option value="">Todos</option></select></label>' +
        '<label id="an-reg-ev-l"' + (RG.ver === 'atend' ? ' hidden' : '') + '>Evento <select id="an-reg-ev"><option value="">Todos</option></select></label>' + botoesPeriodo(RG.p) + '</div>';
    } else if (modo === 'ligacoes') {
      var L = st.ligacoes;
      h += '<div class="filtros an-filtros">' + selTroncos('an-tronco', L.tronco) +
        '<label>Sentido <select id="an-lig-sent">' + [['', 'Recebidas e efetuadas'], ['E', 'Recebidas'], ['S', 'Efetuadas']].map(function (o) {
          return '<option value="' + o[0] + '"' + (o[0] === L.sentido ? ' selected' : '') + '>' + o[1] + '</option>';
        }).join('') + '</select></label>' +
        '<label>Ligações <select id="an-lig-desf">' + [['', 'Todas'], ['ATENDIDA', 'Atendidas / completadas'], ['TRANSF', 'Transferidas'], ['NAO', 'Não atendidas / não completadas']].map(function (o) {
          return '<option value="' + o[0] + '"' + (o[0] === L.desfecho ? ' selected' : '') + '>' + o[1] + '</option>';
        }).join('') + '</select></label>' +
        '<label>Ramal <select id="an-lig-ramal"><option value="">Todos</option></select></label>' +
        '<label>Número <input id="an-lig-num" type="search" inputmode="numeric" size="12" placeholder="cliente" value="' + esc(L.numero) + '"></label>' +
        botoesPeriodo(L.p) + '</div>';
    } else {
      h += '<div class="filtros an-filtros">' + selTroncos('an-tronco', st.tronco.tronco) + botoesPeriodo(st.tronco.p) + '</div>';
    }
    sec.innerHTML = '<div class="lay">' + menu + '<div class="lay-main">' + h + '<div id="an-corpo"></div></div></div>';
    montado = modo;
    if (modo === 'comp') {
      var x = presetComp(c.p === 'custom' ? 'dia' : c.p, OP.hoje);
      if (c.custom) x = c.custom;
      $('#an-de-a').value = x[0]; $('#an-ate-a').value = x[1]; $('#an-de-b').value = x[2]; $('#an-ate-b').value = x[3];
    } else {
      var r = st[modo].faixa || P.intervalo(st[modo].p);
      $('.an-de', sec).value = r[0]; $('.an-ate', sec).value = r[1];
    }
  }

  // ------------------------------------------------------------ carga
  function carrega() {
    var minha = ++carregando, corpo = $('#an-corpo'), prm;
    corpo.innerHTML = '<p class="vazio">Carregando…</p>';
    if (modo === 'comp') {
      var c = st.comp, x = c.p === 'custom' ? [$('#an-de-a').value, $('#an-ate-a').value, $('#an-de-b').value, $('#an-ate-b').value] : presetComp(c.p, OP.hoje);
      if (c.p === 'custom') c.custom = x;
      var incluiHoje = x[1] === OP.hoje;
      $('#an-corte-l').hidden = !incluiHoje;
      prm = { f: 'analise_comp', de_a: x[0], ate_a: x[1], de_b: x[2], ate_b: x[3], fila: c.fila, tronco: c.tronco };
      if (incluiHoje && c.corte) prm.corte = agoraHM();
    } else {
      var s = st[modo];
      s.faixa = [$('.an-de', sec).value, $('.an-ate', sec).value];
      prm = { f: 'analise_' + modo, de: s.faixa[0], ate: s.faixa[1] };
      if (modo === 'fila') prm.fila = s.fila;
      else if (modo === 'registro') { prm.fila = s.fila; prm.atendente = s.atendente; prm.evento = s.ver === 'atend' ? '' : s.evento; }
      else if (modo === 'ligacoes') { prm.tronco = s.tronco; prm.sentido = s.sentido; prm.desfecho = s.desfecho; prm.ramal = s.ramal; prm.numero = s.numero; }
      else prm.tronco = s.tronco;
    }
    P.api(prm).then(function (d) {
      if (minha !== carregando) return;
      d.corte = prm.corte || '';
      corpo.innerHTML = modo === 'comp' ? desenhaComp(d) : modo === 'fila' ? desenhaFila(d) : modo === 'registro' ? desenhaRegistro(d) : modo === 'ligacoes' ? desenhaLigacoes(d) : desenhaTronco(d);
      agendaRegistro(d);
    }).catch(function (e) {
      if (minha === carregando) corpo.innerHTML = '<div class="aviso">Falha ao carregar: ' + esc(e.message) + '</div>';
    });
  }
  function agoraHM() { var a = new Date(); return ('0' + a.getHours()).slice(-2) + ':' + ('0' + a.getMinutes()).slice(-2); }

  // ------------------------------------------------------------ 1. comparar períodos
  function desenhaComp(d) {
    var A = d.a, B = d.b, c = st.comp, media = c.media;
    var esc_f = {};
    if (d.fila) esc_f.fila = d.fila;
    if (d.tronco) esc_f.tronco = d.tronco;
    if (d.corte) esc_f.corte = d.corte;
    var fator = function (R) { return media ? R.dias : 1; };
    var rotA = 'A · ' + rotPer(A.de, A.ate), rotB = 'B · ' + rotPer(B.de, B.ate);
    var filtro = function (extra) { var o = {}; Object.keys(esc_f).forEach(function (k) { o[k] = esc_f[k]; }); Object.keys(extra || {}).forEach(function (k) { o[k] = extra[k]; }); return o; };
    var atalho = function (R, t, alvo, extra) { return det(t + (R === A ? ' · A' : ' · B'), alvo, filtro(extra), R.de, R.ate, R === A ? rotA : rotB); };

    var h = '<div class="an-periodos"><span><i class="an-marca s1"></i><b>A</b> ' + esc(rotPer(A.de, A.ate)) + '</span><span><i class="an-marca s2"></i><b>B</b> ' + esc(rotPer(B.de, B.ate)) + '</span>' +
      (d.corte ? '<span>até as ' + esc(d.corte) + ' em cada dia final</span>' : '') +
      (d.fila ? '<span>fila <b>' + esc(OP.filas[d.fila] || d.fila) + '</b> (saídas: ramais membros da fila)</span>' : '') +
      (d.tronco ? '<span>tronco <b>' + esc(d.tronco) + '</b></span>' : '') +
      (A.dias !== B.dias && !media ? '<span class="espera-alta">períodos de tamanhos diferentes: marque "média por dia"</span>' : '') +
      (media ? '<span>números de volume em média por dia</span>' : '') + '</div>' + avisoHistorico([['A', A.de], ['B', B.de]]);

    // indicadores: soma = número que se divide pelos dias na "média por dia"
    var NC = 'NAO_COMPLETADA';
    var IND = [
      { g: 'Chamadas recebidas' },
      { t: 'Recebidas', soma: 1, v: function (R) { return +R.e.total; }, det: ['entrada', {}] },
      { t: 'Atendidas', soma: 1, bom: 'mais', v: function (R) { return +R.e.atendidas; }, det: ['entrada', { desfecho: 'ATENDIDA' }] },
      { t: 'Atendidas ÷ recebidas (inclui URA e fora do horário)', tipo: 'p', bom: 'mais', v: function (R) { return taxa(+R.e.atendidas, +R.e.total); } },
      { t: 'Taxa de atendimento (filas)', tipo: 'p', bom: 'mais', v: function (R) { return taxa(+R.e.atendidas_fila, +R.e.em_fila - (+R.e.aband_curtos_fila || 0)); } },
      { t: 'Não atendidas', soma: 1, bom: 'menos', v: function (R) { return R.e.total - R.e.atendidas; }, det: ['entrada', { perdidas: '1' }] },
      { t: 'Abandonaram na fila', soma: 1, bom: 'menos', v: function (R) { return +R.e.abandonos; }, det: ['entrada', { desfecho: 'ABANDONO' }] },
      { t: 'Fila esgotou ou sem atendente', soma: 1, bom: 'menos', v: function (R) { return +R.e.sem_atendente; }, det: ['entrada', { desfecho: 'TIMEOUT|SEM_ATENDENTE' }] },
      OP.restrito ? null : { t: 'Desligaram na URA', soma: 1, bom: 'menos', v: function (R) { return +R.e.ura; }, det: ['entrada', { desfecho: 'URA' }] },
      OP.restrito ? null : { t: 'Fora do horário', soma: 1, v: function (R) { return +R.e.fora_horario; }, det: ['entrada', { desfecho: 'FORA_HORARIO' }] },
      { t: 'Espera média até atender', tipo: 'd', bom: 'menos', v: function (R) { return R.e.espera_media; } },
      { t: '90% atendidas em até', tipo: 'd', bom: 'menos', v: function (R) { return R.e.espera_p90; } },
      { t: 'Nível de serviço (atendidas no prazo do SLA ÷ elegíveis)', tipo: 'p', bom: 'mais', v: function (R) { return taxa(+R.e.no_sla, +R.e.em_fila - (+R.e.aband_curtos_fila || 0)); } },
      { t: 'Espera de quem abandonou', tipo: 'd', v: function (R) { return R.e.espera_abandono; } },
      { t: 'Conversa média', tipo: 'd', v: function (R) { return R.e.conversa_media; } },
      { t: 'Tempo total em conversa', tipo: 'd', soma: 1, v: function (R) { return +R.e.conversa_total; } },
      { t: 'Perdidas que foram retornadas', soma: 1, bom: 'mais', v: function (R) { return +R.e.retornadas; } },
      { t: 'Perdidas sem retorno', soma: 1, bom: 'menos', v: function (R) { return +R.e.sem_retorno; }, det: ['entrada', { perdidas: '1', sem_retorno: '1' }] },
      { g: 'Chamadas feitas' },
      { t: 'Realizadas', soma: 1, v: function (R) { return +R.s.total; }, det: ['saida', {}] },
      { t: 'Completadas', soma: 1, bom: 'mais', v: function (R) { return +R.s.completadas; }, det: ['saida', { resultado: 'COMPLETADA' }] },
      { t: 'Taxa de completamento', tipo: 'p', bom: 'mais', v: function (R) { return taxa(+R.s.completadas, +R.s.total); } },
      { t: 'Não completadas · cliente', soma: 1, v: function (R) { return +R.s.destino; }, det: ['saida', { resultado: NC, grupo: 'destino' }] },
      { t: 'Não completadas · atendente desistiu cedo', soma: 1, bom: 'menos', v: function (R) { return +R.s.ramal; }, det: ['saida', { resultado: NC, grupo: 'ramal' }] },
      { t: 'Não completadas · número inválido / erro de discagem', soma: 1, bom: 'menos', v: function (R) { return +R.s.numero; }, det: ['saida', { resultado: NC, grupo: 'numero|rota' }] },
      { t: 'Não completadas · operadora', soma: 1, bom: 'menos', v: function (R) { return +R.s.rede; }, det: ['saida', { resultado: NC, grupo: 'rede' }] },
      { t: 'Duração média (completadas)', tipo: 'd', v: function (R) { return R.s.duracao_media; } },
      { t: 'Tempo total falado', tipo: 'd', soma: 1, v: function (R) { return +R.s.duracao_total; } }
    ].filter(Boolean);
    var val = function (i, R) { var v = i.v(R); return v != null && i.soma ? v / fator(R) : v; };
    var cel = function (i, R) {
      var v = val(i, R), txt = fmt(v, i.tipo);
      return i.det && i.v(R) ? lk(txt, atalho(R, i.t, i.det[0], i.det[1])) : txt;
    };
    var linhasInd = IND.map(function (i) {
      if (i.g) return '<tr class="grupo-lin"><td colspan="4">' + esc(i.g) + '</td></tr>';
      return '<tr><td>' + esc(i.t) + '</td><td class="n">' + cel(i, A) + '</td><td class="n">' + cel(i, B) + '</td><td class="n">' + variacao(val(i, A), val(i, B), i.tipo, i.bom) + '</td></tr>';
    }).join('');
    var tInd = '<table><thead><tr><th>Indicador</th><th class="n">A</th><th class="n">B</th><th class="n">A em relação a B</th></tr></thead><tbody>' + linhasInd + '</tbody></table>';

    // gráficos por hora do dia (média por dia quando o período tem mais de um dia)
    var porDia = A.dias > 1 || B.dias > 1, horaCorte = d.corte ? +d.corte.substr(0, 2) : 99;
    var hs = horas([A.hora_e, B.hora_e, A.hora_s, B.hora_s]);
    var serieHora = function (campoLista, campo) {
      return [A, B].map(function (R, k) {
        var m = porHora(R[campoLista], campo), q = porDia ? R.dias : 1;
        return { rot: k ? 'B' : 'A', cls: k ? 's2' : 's1', v: hs.map(function (x) { return x > horaCorte ? null : (m[x] || 0) / q; }) };
      });
    };
    var xsH = hs.map(function (x) { return { rot: x + 'h', tit: 'Das ' + x + 'h às ' + x + ':59' }; });
    var sufH = porDia ? ' · média por dia' : '';
    var graf = '<div class="grade g2 secao">' +
      cartao('Recebidas por hora do dia' + sufH, grafLinhas(xsH, serieHora('hora_e', 'n'), 'Recebidas por hora: A e B')) +
      cartao('Realizadas por hora do dia' + sufH, grafLinhas(xsH, serieHora('hora_s', 'n'), 'Realizadas por hora: A e B')) + '</div>';
    if (A.dias > 1 || B.dias > 1) {
      var nd = Math.max(A.dias, B.dias), xsD = [];
      var mapaDia = function (l, campo) { var o = {}; l.forEach(function (r) { o[r.d] = +r[campo]; }); return o; };
      for (var i = 0; i < nd; i++) {
        var da = i < A.dias ? soma(A.de, i) : null, db = i < B.dias ? soma(B.de, i) : null;
        xsD.push({ rot: 'dia ' + (i + 1), tit: 'Dia ' + (i + 1) + (da ? ' · A ' + br(da) + ' ' + diaSem(da) : '') + (db ? ' · B ' + br(db) + ' ' + diaSem(db) : ''), da: da, db: db });
      }
      var serieDia = function (lista, campo) {
        var ma = mapaDia(A[lista], campo), mb = mapaDia(B[lista], campo);
        return [{ rot: 'A', cls: 's1', v: xsD.map(function (p) { return p.da ? (ma[p.da] || 0) : null; }) },
                { rot: 'B', cls: 's2', v: xsD.map(function (p) { return p.db ? (mb[p.db] || 0) : null; }) }];
      };
      graf += '<div class="grade g2 secao">' + cartao('Recebidas dia a dia', grafLinhas(xsD, serieDia('dia_e', 'n'), 'Recebidas por dia: A e B')) +
        cartao('Realizadas dia a dia', grafLinhas(xsD, serieDia('dia_s', 'n'), 'Realizadas por dia: A e B')) + '</div>';
    }

    h += '<div class="grade g2">' + cartao('Indicadores', '<div class="rolagem" style="max-height:none">' + tInd + '</div>', { semPad: true, sub: '▲▼ verde melhorou · vermelho piorou' }) +
      '<div class="grade">' + compMotivos(A, B, fator, atalho) + '</div></div>' + graf;
    h += '<div class="grade g2 secao">' + (d.fila ? '' : compFilas(A, B, fator, atalho)) + (OP.restrito || d.tronco ? '' : compTroncos(A, B, fator, atalho)) + '</div>';
    return h;
  }

  // tabela "item | A | B | variação" a partir de duas listas
  // A e B são as listas; RA e RB os períodos (para a média por dia)
  function tabComp(titulo, A, B, RA, RB, chave, rot, valor, melhor, atalho, sub) {
    var it = {};
    [[A, 'a', RA], [B, 'b', RB]].forEach(function (p) {
      p[0].forEach(function (r) { var k = chave(r); it[k] = it[k] || { k: k, r: r }; it[k][p[1]] = valor(r, p[2]); });
    });
    var l = Object.keys(it).map(function (k) { return it[k]; }).sort(function (x, y) { return Math.max(y.a || 0, y.b || 0) - Math.max(x.a || 0, x.b || 0); });
    return cartao(titulo, '<div class="rolagem">' + tabela([
      { t: '', v: function (x) { return rot(x.r); } },
      { t: 'A', n: 1, v: function (x) { return x.a ? lk(fmtN(x.a), atalho('a', x.r)) : '<span class="mudo">0</span>'; } },
      { t: 'B', n: 1, v: function (x) { return x.b ? lk(fmtN(x.b), atalho('b', x.r)) : '<span class="mudo">0</span>'; } },
      { t: 'A em relação a B', n: 1, v: function (x) { return variacao(x.a || 0, x.b || 0, 'n', melhor); } }
    ], l, 'Nada nos dois períodos.') + '</div>', { semPad: true, sub: sub });
  }
  function compMotivos(A, B, fator, atalho) {
    var D_ = P.DESFECHO;
    var ent = tabComp('Por que não foram atendidas', agrupaMotivos(A.motivos_e), agrupaMotivos(B.motivos_e), A, B, function (r) { return r.desfecho + '|' + r.detalhe; },
      function (r) { return esc(r.detalhe) + ' <span class="etiqueta">' + esc(D_[r.desfecho] || r.desfecho) + '</span>'; },
      function (r, R) { return +r.n / fator(R); }, 'menos',
      function (q, r) { return atalho(q === 'a' ? A : B, r.detalhe, 'entrada', filtroMotivo(r)); });
    var sai = tabComp('Por que não completaram', A.motivos_s, B.motivos_s, A, B, function (r) { return r.motivo + '|' + r.grupo; },
      function (r) { return esc(r.motivo) + ' <span class="etiqueta">' + esc(P.GRUPO[r.grupo] || r.grupo) + '</span>'; },
      function (r, R) { return +r.n / fator(R); }, 'menos',
      function (q, r) { return atalho(q === 'a' ? A : B, r.motivo, 'saida', { resultado: 'NAO_COMPLETADA', motivo: r.motivo, grupo: r.grupo }); });
    return ent + sai;
  }
  function compFilas(A, B, fator, atalho) {
    var it = {};
    [[A, 'a'], [B, 'b']].forEach(function (p) {
      p[0].filas.forEach(function (r) { it[r.fila] = it[r.fila] || { fila: r.fila, nome: r.nome }; it[r.fila][p[1]] = r; });
    });
    var l = Object.keys(it).map(function (k) { return it[k]; }).sort(function (x, y) { return ((y.a || {}).total || 0) - ((x.a || {}).total || 0); });
    var v = function (r, R, c) { return r ? +r[c] / fator(R) : 0; };
    var tx = function (r) { return r ? taxa(+r.atendidas, +r.total) : null; };
    return cartao('Filas', '<div class="rolagem">' + tabela([
      { t: 'Fila', v: function (x) { return '<button type="button" class="lk" data-an-ir-fila="' + esc(x.fila) + '"><b>' + esc(x.nome || x.fila) + '</b></button>'; } },
      { t: 'Recebidas A', n: 1, v: function (x) { return x.a ? lk(fmtN(v(x.a, A, 'total')), atalho(A, 'Recebidas · ' + x.nome, 'entrada', { fila: x.fila })) : '0'; } },
      { t: 'B', n: 1, v: function (x) { return x.b ? lk(fmtN(v(x.b, B, 'total')), atalho(B, 'Recebidas · ' + x.nome, 'entrada', { fila: x.fila })) : '0'; } },
      { t: 'Variação', n: 1, v: function (x) { return variacao(v(x.a, A, 'total'), v(x.b, B, 'total'), 'n', ''); } },
      { t: 'Atendimento A', n: 1, v: function (x) { return fmtP(tx(x.a)); } },
      { t: 'B', n: 1, v: function (x) { return fmtP(tx(x.b)); } },
      { t: 'Variação', n: 1, v: function (x) { return variacao(tx(x.a), tx(x.b), 'p', 'mais'); } },
      { t: 'Abandonos A', n: 1, v: function (x) { return x.a && +x.a.abandonos ? lk(fmtN(v(x.a, A, 'abandonos')), atalho(A, 'Abandonos · ' + x.nome, 'entrada', { fila: x.fila, desfecho: 'ABANDONO' })) : '0'; } },
      { t: 'B', n: 1, v: function (x) { return x.b && +x.b.abandonos ? lk(fmtN(v(x.b, B, 'abandonos')), atalho(B, 'Abandonos · ' + x.nome, 'entrada', { fila: x.fila, desfecho: 'ABANDONO' })) : '0'; } }
    ], l, 'Nenhuma chamada em fila nos dois períodos.') + '</div>', { semPad: true, sub: 'clique numa fila para analisá-la' });
  }
  function compTroncos(A, B, fator, atalho) {
    if (!A.troncos_e) return '';
    var it = {};
    [[A, 'a'], [B, 'b']].forEach(function (p) {
      p[0].troncos_e.forEach(function (r) { var o = it[r.tronco] = it[r.tronco] || { t: r.tronco }; o['e' + p[1]] = +r.n / fator(p[0]); });
      p[0].troncos_s.forEach(function (r) { var k = r.tronco || ''; var o = it[k] = it[k] || { t: k }; o['s' + p[1]] = +r.n / fator(p[0]); });
    });
    var l = Object.keys(it).map(function (k) { return it[k]; }).sort(function (x, y) { return ((y.ea || 0) + (y.sa || 0)) - ((x.ea || 0) + (x.sa || 0)); });
    var cel = function (x, campo, R, alvo) {
      var v = x[campo];
      if (!v) return '<span class="mudo">0</span>';
      if (x.t === '') return fmtN(v);
      return lk(fmtN(v), atalho(R, (alvo === 'entrada' ? 'Entrantes' : 'Saídas') + ' · ' + x.t, alvo, { tronco: x.t }));
    };
    return cartao('Troncos', '<div class="rolagem">' + tabela([
      { t: 'Tronco', v: function (x) { return x.t ? '<b>' + esc(x.t) + '</b>' : '<span class="mudo">sem rota</span>'; } },
      { t: 'Entrantes A', n: 1, v: function (x) { return cel(x, 'ea', A, 'entrada'); } },
      { t: 'B', n: 1, v: function (x) { return cel(x, 'eb', B, 'entrada'); } },
      { t: 'Variação', n: 1, v: function (x) { return variacao(x.ea || 0, x.eb || 0, 'n', ''); } },
      { t: 'Saídas A', n: 1, v: function (x) { return cel(x, 'sa', A, 'saida'); } },
      { t: 'B', n: 1, v: function (x) { return cel(x, 'sb', B, 'saida'); } },
      { t: 'Variação', n: 1, v: function (x) { return variacao(x.sa || 0, x.sb || 0, 'n', ''); } }
    ], l, 'Nenhuma chamada nos dois períodos.') + '</div>', { semPad: true, sub: 'saídas pelo tronco da última tentativa' });
  }

  // ------------------------------------------------------------ 2. fila
  function desenhaFila(d) {
    var e = d.e, de = d.de, ate = d.ate, nome = d.fila ? (OP.filas[d.fila] || d.fila) : (OP.restrito ? 'Todas as minhas filas' : 'Todas as filas');
    var F = function (extra) { var o = d.fila ? { fila: d.fila } : {}; Object.keys(extra || {}).forEach(function (k) { o[k] = extra[k]; }); return o; };
    var D = function (t, extra) { return det(t + ' · ' + nome, 'entrada', F(extra), de, ate); };
    var tot = +e.total, at = +e.atendidas, perd = tot - at;
    var h = '<div class="an-periodos"><span><b>' + esc(nome) + '</b></span><span>' + esc(rotPer(de, ate)) + '</span></div>' + avisoHistorico([['o período', de]]);
    h += '<div class="tiles">' +
      P.tileDet('Recebidas', n(tot), d.dias > 1 ? fmtN(tot / d.dias) + ' por dia em média' : 'no dia', '', D('Recebidas', {})) +
      P.tileDet('Atendidas', n(at), fmtP(taxa(at, tot)) + ' das recebidas', '', D('Atendidas', { desfecho: 'ATENDIDA' })) +
      P.tileDet('Não atendidas', n(perd), n(e.abandonos) + ' abandonos · ' + n(e.sem_atendente) + ' sem atendente/esgotou', perd ? 'ruim' : '', D('Não atendidas', { perdidas: '1' })) +
      P.tileEstatico('Espera até atender', dur(e.espera_media), '90% em até ' + dur(e.espera_p90)) +
      P.tileEstatico('Nível de serviço', fmtP(taxa(+e.no_sla, +e.em_fila - (+e.aband_curtos_fila || 0))), 'atendidas em até ' + d.sla_segundos + ' s ÷ elegíveis') +
      P.tileEstatico('Taxa de atendimento', fmtP(taxa(+e.atendidas_fila, +e.em_fila - (+e.aband_curtos_fila || 0))), 'atendidas ÷ elegíveis nas filas') +
      P.tileEstatico('Conversa média', dur(e.conversa_media), 'total ' + dur(e.conversa_total)) +
      P.tileDet('Sem retorno', n(e.sem_retorno), n(e.retornadas) + ' perdidas foram retornadas', +e.sem_retorno ? 'atencao' : '', D('Perdidas sem retorno', { perdidas: '1', sem_retorno: '1' })) +
      '</div>';

    var serie = d.serie.map(function (s) { return { k: s.k, a: s.atendidas, b: s.perdidas }; });
    var hs = horas([d.hora_e]), mh = porHora(d.hora_e, 'n'), ma = porHora(d.hora_e, 'a'), q = d.dias;
    var serieH = hs.map(function (x) { var t = mh[x] || 0, a = ma[x] || 0; return { k: '2000-01-01 ' + ('0' + x).slice(-2) + ':00', a: Math.round(a / q * 10) / 10, b: Math.round((t - a) / q * 10) / 10, h: x }; });
    h += '<div class="grade g2 secao">' +
      cartao('Recebidas por ' + d.serie_tipo, P.grafEmpilhado(serie, d.serie_tipo, 'Atendidas', 'Não atendidas', function (s, tit) { return det(nome + ' · ' + tit, 'entrada', F({ k: s.k }), de, ate); })) +
      cartao('Por hora do dia' + (q > 1 ? ' · média por dia' : ''), P.grafEmpilhado(serieH, 'hd', 'Atendidas', 'Não atendidas', function (s, tit) {
        return det(nome + ' · ' + tit, 'entrada', F({ hora: String(s.h) }), de, ate);
      })) + '</div>';

    h += '<div class="secao">' + cartao('Quando as chamadas chegam', d.dias >= 7 ? mapaCalor(d.calor, d.dias_semana, 'cor = média de recebidas naquele dia da semana e hora', function (ds, x) {
      return det(nome + ' · ' + DS_LONGO[ds] + ', ' + x + 'h', 'entrada', F({ dow: String(ds), hora: String(x) }), de, ate);
    }) : '<p class="vazio">Escolha um período de pelo menos 7 dias para ver o mapa por dia da semana e hora.</p>', { sub: 'dia da semana × hora' }) + '</div>';

    var fx = {}; d.faixas.forEach(function (r) { fx[r.f] = r; });
    var barrasFaixa = function (campo, desf, tituloDet) {
      var it = [], tot = 0;
      for (var i = 1; i <= 6; i++) { var v = fx[i] ? +fx[i][campo] : 0; tot += v; it.push({ rot: FAIXAS[i], n: v, det: v ? D(tituloDet + ' ' + FAIXAS[i], { desfecho: desf, faixa: String(i) }) : null }); }
      return tot ? P.barrasH(it, tot) : '<p class="vazio">Nada no período.</p>';
    };
    h += '<div class="grade g2 secao">' + cartao('Quanto esperaram até ser atendidos', barrasFaixa('a', 'ATENDIDA', 'Atendidas após')) +
      cartao('Quanto esperaram antes de desistir', barrasFaixa('b', 'ABANDONO', 'Abandonos após')) + '</div>';

    var mot = agrupaMotivos(d.motivos_e).sort(function (a, b) { return b.n - a.n; }).map(function (m) {
      return { rot: m.detalhe, tag: P.DESFECHO[m.desfecho], n: m.n, det: D(m.detalhe, filtroMotivo(m)) };
    });
    var atend = tabela([
      { t: 'Atendente', v: function (r) { return esc(r.atendente) + (r.ramal ? ' <small class="mudo">' + esc(r.ramal) + '</small>' : ''); } },
      { t: 'Atendidas', n: 1, v: function (r) { return lk(n(r.atendidas), D('Atendidas por ' + r.atendente, { atendente: r.atendente, desfecho: 'ATENDIDA' })) + ' <span class="mudo">' + fmtP(taxa(+r.atendidas, at)) + '</span>'; } },
      { t: 'Repassadas', n: 1, v: function (r) { return transfAtendente(r, d.lim_transf); } },
      { t: 'Espera média', n: 1, v: function (r) { return dur(r.espera_media); } },
      { t: 'Conversa média', n: 1, v: function (r) { return dur(r.conversa_media); } },
      { t: 'Tempo em conversa', n: 1, v: function (r) { return dur(r.conversa_total); } },
      { t: 'Cliente desligou em até 5s', n: 1, v: function (r) { return +r.curtas ? lk(n(r.curtas), D('Atendidas curtas · ' + r.atendente, { atendente: r.atendente, detalhe: 'Atendida, mas o cliente desligou em até 5s' })) : '<span class="mudo">0</span>'; } }
    ], d.atendentes, 'Nenhuma chamada atendida no período.');
    h += '<div class="grade g2 secao">' + cartao('Por que não foram atendidas', P.barrasH(mot, perd)) +
      cartao('Atendentes', '<div class="rolagem">' + atend + '</div>', { semPad: true }) + '</div>';
    if (!d.fila && d.filas.length > 1) {
      h += '<div class="secao">' + cartao('Comparação entre as filas', tabela([
        { t: 'Fila', v: function (r) { return '<button type="button" class="lk" data-an-ir-fila="' + esc(r.fila) + '"><b>' + esc(r.nome || r.fila) + '</b></button>'; } },
        { t: 'Recebidas', n: 1, v: function (r) { return lk(n(r.total), det('Recebidas · ' + r.nome, 'entrada', { fila: r.fila }, de, ate)); } },
        { t: 'Atendimento', n: 1, v: function (r) { return fmtP(taxa(+r.atendidas, +r.total)); } },
        { t: 'Abandonos', n: 1, v: function (r) { return +r.abandonos ? lk(n(r.abandonos), det('Abandonos · ' + r.nome, 'entrada', { fila: r.fila, desfecho: 'ABANDONO' }, de, ate)) : '0'; } },
        { t: 'Espera média', n: 1, v: function (r) { return dur(r.espera_media); } }
      ], d.filas.slice().sort(function (a, b) { return b.total - a.total; })), { semPad: true, sub: 'clique no nome para analisar a fila' }) + '</div>';
    }
    return h;
  }

  // ------------------------------------------------------------ 3. troncos
  function desenhaTronco(d) {
    var de = d.de, ate = d.ate, tr = d.troncos, nome = d.tronco || 'todos os troncos';
    var te = 0, ts = 0, seg = 0;
    tr.forEach(function (t) { te += t.entrantes; ts += t.saidas; seg += t.seg_e + t.seg_s; });
    var pk = d.pico_total;
    var h = '<div class="an-periodos"><span><b>' + esc(rotPer(de, ate)) + '</b></span><span>simultâneas: chamadas abertas ao mesmo tempo (entrantes do início ao fim; saídas da discagem ao fim)</span></div>' + avisoHistorico([['o período', de]]);
    h += '<div class="tiles">' +
      P.tileDet('Entrantes', n(te), d.dias > 1 ? fmtN(te / d.dias) + ' por dia' : 'no dia', '', det('Entrantes', 'entrada', {}, de, ate)) +
      P.tileDet('Saídas', n(ts), d.dias > 1 ? fmtN(ts / d.dias) + ' por dia' : 'no dia', '', det('Saídas', 'saida', {}, de, ate)) +
      P.tileEstatico('Minutos nos troncos', n(Math.round(seg / 60)), 'entrantes do início ao fim + saídas completadas') +
      P.tileEstatico('Pico de simultâneas', n(pk.pico), pk.quando ? 'em ' + P.dataHora(pk.quando) : '—') + '</div>';

    var tab = tabela([
      { t: 'Tronco', v: function (r) { return '<button type="button" class="lk" data-an-ir-tronco="' + esc(r.tronco) + '"><b>' + esc(r.tronco) + '</b></button>'; } },
      { t: 'Entrantes', n: 1, v: function (r) { return r.entrantes ? lk(n(r.entrantes), det('Entrantes · ' + r.tronco, 'entrada', { tronco: r.tronco }, de, ate)) : '<span class="mudo">0</span>'; } },
      { t: 'Atendidas', n: 1, v: function (r) { return r.entrantes ? fmtP(taxa(r.atendidas, r.entrantes)) : '—'; } },
      { t: 'Saídas', n: 1, v: function (r) { return r.saidas ? lk(n(r.saidas), det('Saídas · ' + r.tronco, 'saida', { tronco: r.tronco }, de, ate)) : '<span class="mudo">0</span>'; } },
      { t: 'Completadas', n: 1, v: function (r) { return r.saidas ? fmtP(taxa(r.completadas, r.saidas)) : '—'; } },
      { t: 'Tentativas', n: 1, v: function (r) { return r.tentativas ? lk(n(r.tentativas), det('Tentativas · ' + r.tronco, 'tentativa', { tronco: r.tronco }, de, ate)) : '<span class="mudo">0</span>'; } },
      { t: 'Tentativas atendidas', n: 1, v: function (r) { return r.tentativas ? fmtP(taxa(r.tent_ok, r.tentativas)) : '—'; } },
      { t: 'Falha da operadora', n: 1, v: function (r) { return r.rede ? lk('<b>' + n(r.rede) + '</b>', det('Falha da operadora · ' + r.tronco, 'saida', { tronco: r.tronco, grupo: 'rede' }, de, ate)) : '<span class="mudo">0</span>'; } },
      { t: 'Minutos', n: 1, v: function (r) { return n(Math.round((r.seg_e + r.seg_s) / 60)); } },
      { t: 'Pico simultâneas', n: 1, v: function (r) { return r.pico ? n(r.pico) + ' <span class="mudo">' + P.dataHora(r.pico_em) + '</span>' : '<span class="mudo">0</span>'; } }
    ], tr, 'Nenhuma chamada nos troncos no período.', function (r) { return r.tronco === d.tronco ? 'realce' : ''; });
    var part = tr.map(function (r) { return { rot: r.tronco, n: r.entrantes + r.saidas }; }).filter(function (x) { return x.n; });
    h += '<div class="secao">' + cartao('Troncos', '<div class="rolagem">' + tab + '</div>', { semPad: true, sub: 'clique no nome para ver só esse tronco nos gráficos' }) + '</div>';

    var serie = d.serie.map(function (s) { return { k: s.k, a: s.entrantes, b: s.saidas }; });
    var q = d.dias, hs = [], hmin = 8, hmax = 18;
    d.hora.forEach(function (v, x) { if (v[0] || v[1]) { hmin = Math.min(hmin, x); hmax = Math.max(hmax, x); } });
    for (var x = hmin; x <= hmax; x++) hs.push({ k: '2000-01-01 ' + ('0' + x).slice(-2) + ':00', a: Math.round(d.hora[x][0] / q * 10) / 10, b: Math.round(d.hora[x][1] / q * 10) / 10 });
    h += '<div class="grade g2 secao">' +
      cartao('Volume por ' + d.serie_tipo + ' · ' + nome, P.grafEmpilhado(serie, d.serie_tipo, 'Entrantes', 'Saídas')) +
      cartao('Por hora do dia' + (q > 1 ? ' · média por dia' : '') + ' · ' + nome, P.grafEmpilhado(hs, 'hd', 'Entrantes', 'Saídas')) + '</div>';
    h += '<div class="grade g2 secao">' + cartao('Participação no volume', P.barrasH(part, te + ts)) +
      cartao('Quando os troncos são usados · ' + nome, d.dias >= 7 ? mapaCalor(d.calor, d.dias_semana, 'cor = média de chamadas (entrantes + saídas)', function (ds, x) {
        return det('Entrantes · ' + DS_LONGO[ds] + ', ' + x + 'h', 'entrada', d.tronco ? { tronco: d.tronco, dow: String(ds), hora: String(x) } : { dow: String(ds), hora: String(x) }, de, ate);
      }) : '<p class="vazio">Escolha um período de pelo menos 7 dias para ver o mapa por dia da semana e hora.</p>', { sub: 'dia da semana × hora' }) + '</div>';
    return h;
  }

  // ------------------------------------------------------------ registro da fila (cada passagem pela fila)
  var EV_NIVEL = { 'Atendida': 'ok', 'Abandonou': 'critico', 'Estourou': 'alerta', 'Saiu por tecla': 'neutro', 'Fila vazia': 'alerta' };
  var tReg = null, ultimoReg = null;
  function opcoes(id, lista, valor, todos) {
    var el = $('#' + id);
    if (!el) return;
    el.innerHTML = '<option value="">' + esc(todos) + '</option>' + lista.map(function (x) {
      return '<option value="' + esc(x) + '"' + (x === valor ? ' selected' : '') + '>' + esc(x) + '</option>';
    }).join('');
  }
  function desenhaRegistro(d) {
    ultimoReg = d;
    var c = d.numeros, multi = d.de !== d.ate, ag = d.atendente;
    st.registro.atendente = ag; st.registro.evento = d.evento;
    opcoes('an-reg-ag', d.atendentes, ag, 'Todos (' + d.atendentes.length + ')');
    opcoes('an-reg-ev', d.eventos, d.evento, 'Todos');
    var nome = d.fila ? (OP.filas[d.fila] || d.fila) : (OP.restrito ? 'Todas as minhas filas' : 'Todas as filas');
    var h = '<div class="an-periodos"><span><b>' + esc(nome) + '</b></span><span>' + esc(rotPer(d.de, d.ate)) + '</span>' +
      (ag ? '<span>números de <b>' + esc(ag) + '</b></span>' : '') + (d.evento ? '<span>lista só com <b>' + esc(d.evento) + '</b></span>' : '') +
      (d.ate === OP.hoje ? '<span class="mudo">atualiza sozinho a cada minuto</span>' : '') + '</div>' + avisoHistorico([['o período', d.de]]);
    // cartao que filtra a lista pelo evento
    var porAt = st.registro.ver === 'atend';
    var T = function (rot, val, det, ev, cls) {
      return ev && !porAt && val !== '0' ? '<button class="tile' + (cls ? ' ' + cls : '') + '" data-an-reg-ev="' + esc(ev) + '"><span class="rot">' + P.marcaTile(cls) + esc(rot) + '</span><span class="val">' + val +
        '</span><span class="det">' + (det || '&nbsp;') + '</span><span class="ver">Ver na lista ›</span></button>' : P.tileEstatico(rot, val, det, cls);
    };
    h += '<div class="tiles">';
    if (!ag) {
      h += T('Entraram', n(c.entraram), 'passagens pela fila', '') +
        T('Atendidas', n(c.atendidas), fmtP(taxa(c.atendidas, c.entraram)) + ' das que entraram', 'Atendida') +
        T('Atendentes', n(c.atendentes), 'atenderam no período', '') +
        T('Repassadas', n(c.repassadas), fmtP(taxa(c.repassadas, c.atendidas)) + ' das atendidas', '') +
        T('Abandonos', n(c.abandonos), 'desistiram esperando', 'Abandonou', c.abandonos ? 'ruim' : '') +
        T('Estouros', n(c.estouros), 'tempo da fila esgotou', 'Estourou', c.estouros ? 'atencao' : '') +
        (c.tecla ? T('Saíram por tecla', n(c.tecla), '', 'Saiu por tecla') : '') +
        (c.vazia ? T('Fila vazia', n(c.vazia), 'sem atendente logado', 'Fila vazia', 'atencao') : '') +
        T('Espera média', c.espera_media == null ? '—' : dur(c.espera_media), 'de todas as passagens', '') +
        T('Média de atendimento', c.atend_media == null ? '—' : dur(c.atend_media), 'tempo do atendente, sem o repasse', '');
    } else {
      h += T('Atendidas', n(c.atendidas), '', 'Atendida') +
        T('Repassadas', n(c.repassadas), fmtP(taxa(c.repassadas, c.atendidas)) + ' das atendidas', '') +
        T('Tempo total', dur(c.tempo_total), 'em atendimento', '') +
        T('Média de atendimento', c.atend_media == null ? '—' : dur(c.atend_media), '', '') +
        T('Espera antes dele', c.espera_media == null ? '—' : dur(c.espera_media), 'média dos clientes que ele atendeu', '');
    }
    h += '</div>';
    if (porAt) return h + desenhaPorAtendente(d);
    var cols = [];
    if (multi) cols.push({ t: 'Data', v: function (r) { return '<span class="mudo">' + esc(br(r.ts.substr(0, 10))) + '</span>'; } });
    cols.push({ t: 'Hora', v: function (r) { return esc(r.ts.substr(11, 8)); } });
    if (!d.fila) cols.push({ t: 'Fila', v: function (r) { return esc(OP.filas[r.fila] || r.fila); } });
    cols.push(
      { t: 'Cliente', v: function (r) { return esc(r.cliente); } },
      { t: 'DID', v: function (r) { return '<span class="mudo">' + esc(r.did) + '</span>'; } },
      { t: 'Evento', v: function (r) { return P.estado(EV_NIVEL[r.evento] || 'neutro', r.evento + (r.tecla ? ' ' + r.tecla : '')); } },
      { t: 'Atendente', v: function (r) { return r.atendente ? '<button type="button" class="link" data-an-reg-ag="' + esc(r.atendente) + '">' + esc(r.atendente) + '</button>' : ''; } },
      { t: 'Ramal', v: function (r) { return '<span class="mudo">' + esc(r.ramal) + '</span>'; } },
      { t: 'Espera', n: 1, v: function (r) { return r.espera == null ? '—' : dur(r.espera); } },
      { t: 'Duração', n: 1, v: function (r) { return r.duracao == null ? '—' : dur(r.duracao); } },
      { t: 'Repassada para', v: function (r) { return r.repassada ? esc(r.repassada) : ''; } });
    var sub = d.total > d.lista.length ? 'mostrando as ' + n(d.lista.length) + ' mais recentes de ' + n(d.total) + '; reduza o período para ver o resto' : n(d.total) + ' registros, do mais novo para o mais antigo';
    h += '<div class="secao">' + cartao('Passagens pela fila', '<div class="rolagem" style="max-height:640px">' +
      tabela(cols, d.lista, 'Nenhum registro para este filtro.') + '</div>',
      { semPad: true, sub: sub + ' · <button type="button" class="link" data-an-reg-csv>exportar CSV</button>' }) + '</div>';
    return h;
  }
  // por atendente: o resumo de cada um e, escolhido um atendente, cada ligação que ele atendeu
  function desenhaPorAtendente(d) {
    var ag = d.atendente, multi = d.de !== d.ate, h = '';
    var nomeFilas = function (l) { return l.map(function (f) { return esc(OP.filas[f] || f); }).join(', '); };
    h += '<div class="secao">' + cartao('Atendentes', '<div class="rolagem" style="max-height:420px">' + tabela([
      { t: 'Atendente', v: function (r) { return '<button type="button" class="link" data-an-reg-ag="' + esc(r.atendente) + '">' + (r.atendente === ag ? '<b>' + esc(r.atendente) + '</b>' : esc(r.atendente)) + '</button>'; } },
      { t: 'Ramal', v: function (r) { return '<span class="mudo">' + esc(r.ramal) + '</span>'; } },
      { t: 'Atendidas', n: 1, v: function (r) { return n(r.atendidas); } },
      { t: 'Repassadas', n: 1, v: function (r) { return transfAtendente(r, d.lim_transf); } },
      { t: 'Tempo total', n: 1, v: function (r) { return dur(r.tempo_total); } },
      { t: 'Média', n: 1, v: function (r) { return r.media == null ? '—' : dur(r.media); } },
      { t: 'Maior', n: 1, v: function (r) { return r.maior == null ? '—' : dur(r.maior); } },
      { t: 'Espera do cliente', n: 1, v: function (r) { return r.espera_media == null ? '—' : dur(r.espera_media); } },
      { t: 'Filas', v: function (r) { return '<small>' + nomeFilas(r.filas) + '</small>'; } },
      { t: 'Última', v: function (r) { return '<span class="mudo">' + esc((multi ? br(r.ultima.substr(0, 10)) + ' ' : '') + r.ultima.substr(11, 5)) + '</span>'; } }
    ], d.por_atendente, 'Nenhum atendimento neste período.') + '</div>',
      { semPad: true, sub: ag ? '<button type="button" class="link" data-an-reg-ag="">ver todos os atendentes</button>' : 'clique num atendente para ver cada ligação que ele atendeu' }) + '</div>';
    if (!ag) return h;
    var lista = d.lista.filter(function (r) { return r.evento === 'Atendida'; });
    var cols = [];
    if (multi) cols.push({ t: 'Data', v: function (r) { return '<span class="mudo">' + esc(br(r.ts.substr(0, 10))) + '</span>'; } });
    cols.push(
      { t: 'Hora', v: function (r) { return esc(r.ts.substr(11, 8)); } },
      { t: 'Fila', v: function (r) { return esc(OP.filas[r.fila] || r.fila); } },
      { t: 'Cliente', v: function (r) { return esc(r.cliente) + (r.did ? '<br><small class="mudo">' + esc(r.did) + '</small>' : ''); } },
      { t: 'Ramal', v: function (r) { return '<span class="mudo">' + esc(r.ramal) + '</span>'; } },
      { t: 'Espera', n: 1, v: function (r) { return r.espera == null ? '—' : dur(r.espera); } },
      { t: 'Falou', n: 1, v: function (r) { return r.duracao == null ? '—' : dur(r.duracao); } },
      { t: 'Repassada para', v: function (r) { return r.repassada ? P.estado('azul', r.repassada) : '<span class="mudo">—</span>'; } },
      { t: 'Total da ligação', n: 1, v: function (r) { return r.total == null ? '—' : '<span class="mudo">' + dur(r.total) + '</span>'; } },
      { t: 'Tronco', v: function (r) { return '<span class="mudo">' + esc(r.tronco || '') + '</span>'; } });
    var sub = d.total > d.lista.length ? 'mostrando as ' + n(lista.length) + ' mais recentes; reduza o período para ver o resto' : n(lista.length) + ' ligações, da mais nova para a mais antiga';
    h += '<div class="secao">' + cartao('Ligações atendidas por ' + esc(ag), '<div class="rolagem" style="max-height:640px">' +
      tabela(cols, lista, 'Nenhuma ligação atendida neste período.') + '</div>',
      { semPad: true, sub: sub + ' · <button type="button" class="link" data-an-reg-csv>exportar CSV</button>' }) + '</div>';
    return h;
  }
  function csvRegistro() {
    var d = ultimoReg; if (!d) return;
    var c = function (v) { v = v == null ? '' : String(v); return /[";\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    var porAt = st.registro.ver === 'atend';
    var l = [['data', 'hora', 'fila', 'cliente', 'did', 'evento', 'atendente', 'ramal', 'espera_s', 'duracao_s', 'repassada_para', 'total_ligacao_s', 'tronco'].join(';')];
    d.lista.slice().reverse().forEach(function (r) {
      if (porAt && r.evento !== 'Atendida') return;
      l.push([r.ts.substr(0, 10), r.ts.substr(11, 8), r.fila, r.cliente, r.did, r.evento + (r.tecla ? ' ' + r.tecla : ''), r.atendente, r.ramal, r.espera, r.duracao, r.repassada, r.total, r.tronco].map(c).join(';'));
    });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + l.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    a.download = (porAt ? 'atendente-' + d.atendente.replace(/\W+/g, '_') + '-' : 'detalhamento-filas-') + (d.fila || 'todas') + '-' + d.de + (d.ate !== d.de ? '-a-' + d.ate : '') + '.csv';
    document.body.appendChild(a); a.click(); a.remove();
  }
  // ------------------------------------------------------------ detalhamento das ligacoes (uma a uma)
  var ultimoLig = null;
  function quem(nome, ramal) { return nome ? esc(nome) + ' <small class="mudo">' + esc(ramal) + '</small>' : 'Ramal ' + esc(ramal); }
  // caminho antes de alguem atender: filas por onde passou e como saiu de cada uma
  function caminho(r) {
    if (!r.filas.length) return r.fila_nome ? esc(r.fila_nome) : '<span class="mudo">—</span>';
    return r.filas.map(function (f) {
      var ev = f.ev && f.ev !== 'atendida' ? ' <small class="mudo">' + esc(f.ev) + (f.espera != null ? ' ' + dur(f.espera) : '') + '</small>' : '';
      return esc(f.nome) + ev;
    }).join(' <span class="mudo">›</span> ');
  }
  // o que veio depois do primeiro atendente: transferencias e quem atendeu em cada destino
  function depois(r) {
    var p = r.passos.slice(1);
    if (!p.length) return '';
    var h = [], i;
    for (i = 0; i < p.length; i++) {
      var x = p[i];
      if (x.t === 'xf') h.push('<span class="lig-xf">→ ' + (x.tipo === 'fila' ? 'fila ' + esc(x.nome || x.para) : quem(x.nome, x.para)) + '</span>');
      else if (x.t === 'at') h.push((x.fila && p[i - 1] && p[i - 1].tipo === 'fila' ? quem(x.nome, x.ramal) + ' ' : '') + '<span class="mudo">falou ' + dur(x.conv) + '</span>');
      else h.push('<span class="lig-na">não atendeu</span>');
    }
    return h.join(' ');
  }
  function desenhaLigacoes(d) {
    ultimoLig = d;
    var c = d.numeros, multi = d.de !== d.ate, L = st.ligacoes;
    L.ramal = d.ramal; L.desfecho = d.desfecho;
    var sel = $('#an-lig-ramal');
    if (sel) sel.innerHTML = '<option value="">Todos (' + d.ramais.length + ')</option>' + d.ramais.map(function (x) {
      return '<option value="' + esc(x.ramal) + '"' + (x.ramal === d.ramal ? ' selected' : '') + '>' + esc(x.nome ? x.nome + ' · ' + x.ramal : x.ramal) + '</option>';
    }).join('');
    L.sentido = d.sentido;
    var nome = (d.sentido === 'E' ? 'Ligações recebidas' : d.sentido === 'S' ? 'Ligações efetuadas' : 'Ligações recebidas e efetuadas') +
      (d.tronco ? ' · tronco ' + d.tronco : OP.restrito ? '' : ' · todos os troncos');
    var h = '<div class="an-periodos"><span><b>' + esc(nome) + '</b></span><span>' + esc(rotPer(d.de, d.ate)) + '</span>' +
      (d.ramal ? '<span>passaram pelo ramal <b>' + esc(d.ramal) + '</b></span>' : '') + (d.numero ? '<span>número com <b>' + esc(d.numero) + '</b></span>' : '') +
      (d.ate === OP.hoje ? '<span class="mudo">atualiza sozinho a cada minuto</span>' : '') + '</div>' + avisoHistorico([['o período', d.de]]);
    // tile clicavel: filtra a lista pelo sentido (E/S) e pelo resultado
    var T = function (rot, val, det, sent, f, cls) {
      return f !== null && val !== '0' ? '<button class="tile' + (cls ? ' ' + cls : '') + '" data-an-lig-desf="' + f + '" data-an-lig-sent="' + sent + '"><span class="rot">' + P.marcaTile(cls) + esc(rot) + '</span><span class="val">' + val +
        '</span><span class="det">' + (det || '&nbsp;') + '</span><span class="ver">Ver na lista ›</span></button>' : P.tileEstatico(rot, val, det, cls);
    };
    var porDia = function (x) { return d.dias > 1 ? fmtN(x / d.dias) + ' por dia em média' : 'no dia'; };
    h += '<div class="tiles">';
    if (d.sentido !== 'S') h +=
      T('Recebidas', n(c.recebidas), porDia(c.recebidas), 'E', '') +
      T('Atendidas', n(c.atendidas), fmtP(taxa(c.atendidas, c.recebidas)) + ' das recebidas', 'E', 'ATENDIDA') +
      T('Transferidas', n(c.transferidas), fmtP(taxa(c.transferidas, c.atendidas)) + ' das atendidas', 'E', 'TRANSF') +
      T('Não atendidas', n(c.nao_atendidas), 'abandono, URA, fora do horário…', 'E', 'NAO', c.nao_atendidas ? 'ruim' : '') +
      T('Espera média', c.espera_media == null ? '—' : dur(c.espera_media), 'na fila, até atender', '', null);
    if (d.sentido !== 'E') h +=
      T('Efetuadas', n(c.efetuadas), porDia(c.efetuadas), 'S', '') +
      T('Completadas', n(c.completadas), fmtP(taxa(c.completadas, c.efetuadas)) + ' das efetuadas', 'S', 'ATENDIDA') +
      T('Não completadas', n(c.nao_completadas), 'sem rota, ocupado, não atendeu…', 'S', 'NAO', c.nao_completadas ? 'ruim' : '');
    h += T('Conversa média', d.sentido === 'S' ? (c.falou_media_s == null ? '—' : dur(c.falou_media_s)) : c.conversa_media == null ? '—' : dur(c.conversa_media),
      d.sentido === 'S' ? 'nas completadas' : 'recebidas, com o primeiro atendente', '', null) + '</div>';
    var D_ = P.DESFECHO;
    var cols = [];
    if (multi) cols.push({ t: 'Data', v: function (r) { return '<span class="mudo">' + esc(br(r.inicio.substr(0, 10))) + '</span>'; } });
    var S = function (r) { return r.sentido === 'S'; };
    cols.push(
      { t: 'Hora', v: function (r) { return esc(r.inicio.substr(11, 8)); } },
      { t: 'Sentido', v: function (r) { return S(r) ? '<span class="lig-sent s">↑ Efetuada</span>' : '<span class="lig-sent e">↓ Recebida</span>'; } },
      { t: 'Número', v: function (r) { return esc(r.origem) + (r.did ? '<br><small class="mudo">' + esc(r.did) + '</small>' : '') + (r.tipo ? '<br><small class="mudo">' + esc(r.tipo) + '</small>' : ''); } });
    if (!OP.restrito) cols.push({ t: 'Tronco', v: function (r) { return r.tronco ? '<span style="white-space:nowrap">' + esc(r.tronco) + '</span>' : '<span class="mudo">—</span>'; } });
    cols.push(
      { t: 'Caminho', v: function (r) {
          if (!S(r)) return caminho(r);
          return r.tentativas && r.tentativas.indexOf('>') >= 0 ? '<small class="mudo">' + esc(r.tentativas) + '</small>' : '<span class="mudo">—</span>'; } },
      { t: 'Resultado', v: function (r) {
          if (S(r)) return r.desfecho === 'COMPLETADA' ? P.estado('ok', 'Completada') :
            P.estado('critico', 'Não completada') + (r.detalhe ? '<br><small class="mudo">' + esc(r.detalhe) + (r.sip ? ' · ' + esc(r.sip) : '') + '</small>' : '');
          var at = r.desfecho === 'ATENDIDA';
          return P.estado(at ? (r.transferida ? 'azul' : 'ok') : 'critico', at ? (r.transferida ? 'Atendida e transferida' : 'Atendida') : (D_[r.desfecho] || r.desfecho)) +
            (!at && r.detalhe ? '<br><small class="mudo">' + esc(r.detalhe) + '</small>' : '') +
            (!at && r.retorno ? '<br><small class="mudo">retornada ' + esc(r.retorno.substr(8, 2) + '/' + r.retorno.substr(5, 2) + ' ' + r.retorno.substr(11, 5)) + '</small>' : ''); } },
      { t: 'Espera', n: 1, v: function (r) { return r.fila || S(r) ? dur(r.espera) : '<span class="mudo">—</span>'; } },
      { t: 'Ramal', v: function (r) {
          if (S(r)) return quem(r.nome, r.ramal);
          var a = r.passos[0]; return a && a.t === 'at' ? quem(a.nome || r.atendente, a.ramal) : (r.atendente ? esc(r.atendente) : ''); } },
      { t: 'Falou', n: 1, v: function (r) { return r.conversa == null ? '<span class="mudo">—</span>' : dur(r.conversa); } },
      { t: 'Transferida para', v: depois },
      { t: 'Total', n: 1, v: function (r) { return '<span class="mudo">' + dur(r.duracao) + '</span>'; } });
    var subt = d.total > d.lista.length ? 'mostrando as ' + n(d.lista.length) + ' mais recentes de ' + n(d.total) + '; reduza o período para ver o resto' : n(d.total) + ' ligações, da mais nova para a mais antiga';
    h += '<div class="secao">' + cartao('Ligações, uma a uma', '<div class="rolagem" style="max-height:680px">' +
      tabela(cols, d.lista, 'Nenhuma ligação para este filtro.') + '</div>' +
      '<p class="mudo an-nota">Espera: na recebida, o tempo na fila até atender; na efetuada, o tempo chamando até o destino atender (ou até desistir). Ramal: quem atendeu a recebida ou quem fez a efetuada.</p>',
      { semPad: true, sub: subt + ' · <button type="button" class="link" data-an-lig-csv>exportar CSV</button>' }) + '</div>';
    return h;
  }
  function csvLigacoes() {
    var d = ultimoLig; if (!d) return;
    var c = function (v) { v = v == null ? '' : String(v); return /[";\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    var txt = function (r) {
      return r.passos.map(function (x) {
        return x.t === 'at' ? (x.nome ? x.nome + ' ' : '') + '(' + x.ramal + ') falou ' + x.conv + 's' : x.t === 'xf' ? 'transferiu para ' + (x.tipo === 'fila' ? 'a fila ' : '') + (x.nome || x.para) + (x.nome && x.tipo !== 'fila' ? ' (' + x.para + ')' : '') : 'não atendeu';
      }).join(' > ');
    };
    var l = [['data', 'hora', 'sentido', 'numero', 'did', 'tronco', 'filas', 'resultado', 'detalhe', 'espera_s', 'atendente', 'ramal', 'falou_s', 'transferida_para', 'trilha', 'duracao_total_s'].join(';')];
    d.lista.slice().reverse().forEach(function (r) {
      if (r.sentido === 'S') {
        l.push([r.inicio.substr(0, 10), r.inicio.substr(11, 8), 'efetuada', r.origem, '', r.tronco, '', r.desfecho === 'COMPLETADA' ? 'Completada' : 'Não completada',
          r.detalhe, r.espera, r.nome, r.ramal, r.conversa, '', r.tentativas, r.duracao].map(c).join(';'));
        return;
      }
      l.push([r.inicio.substr(0, 10), r.inicio.substr(11, 8), 'recebida', r.origem, r.did, r.tronco, r.filas.map(function (f) { return f.nome + (f.ev ? ' (' + f.ev + ')' : ''); }).join(' > '),
        P.DESFECHO[r.desfecho] || r.desfecho, r.detalhe, r.fila ? r.espera : '', r.atendente, r.ramal, r.conversa, r.transferida, txt(r), r.duracao].map(c).join(';'));
    });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + l.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    a.download = 'ligacoes-' + (d.sentido === 'E' ? 'recebidas-' : d.sentido === 'S' ? 'efetuadas-' : '') + (d.tronco || 'todos') + '-' + d.de + (d.ate !== d.de ? '-a-' + d.ate : '') + '.csv';
    document.body.appendChild(a); a.click(); a.remove();
  }
  // periodo que inclui hoje: recarrega a cada minuto enquanto a tela estiver aberta
  function agendaRegistro(d) {
    clearTimeout(tReg);
    var m = modo;
    if ((m !== 'registro' && m !== 'ligacoes') || d.ate !== OP.hoje) return;
    tReg = setTimeout(function () {
      var digitando = document.activeElement && document.activeElement.id === 'an-lig-num';
      if (modo === m && !sec.hidden && !document.hidden && !digitando) carrega(); else agendaRegistro(d);
    }, 60000);
  }

  // ------------------------------------------------------------ eventos
  sec.addEventListener('click', function (e) {
    var b = e.target.closest('[data-an-modo]');
    if (b) { modo = b.dataset.anModo; localStorage.setItem('painel-analise-modo', modo); monta(); carrega(); return; }
    b = e.target.closest('[data-an-p]');
    if (b) {
      st[modo].p = b.dataset.anP; st[modo].faixa = P.intervalo(st[modo].p);
      $('.an-de', sec).value = st[modo].faixa[0]; $('.an-ate', sec).value = st[modo].faixa[1];
      $$('[data-an-p]', sec).forEach(function (o) { o.setAttribute('aria-pressed', o === b ? 'true' : 'false'); });
      carrega(); return;
    }
    if (e.target.closest('.an-aplicar')) {
      if (modo !== 'comp') { st[modo].p = 'custom'; $$('[data-an-p]', sec).forEach(function (o) { o.setAttribute('aria-pressed', 'false'); }); }
      carrega(); return;
    }
    b = e.target.closest('[data-an-reg-ev]');
    if (b) { st.registro.evento = b.dataset.anRegEv; carrega(); return; }
    b = e.target.closest('[data-an-reg-ag]');
    if (b) { st.registro.atendente = b.dataset.anRegAg; st.registro.evento = ''; carrega(); return; }
    if (e.target.closest('[data-an-reg-csv]')) { csvRegistro(); return; }
    if (e.target.closest('[data-an-lig-csv]')) { csvLigacoes(); return; }
    b = e.target.closest('[data-an-lig-desf]');
    if (b) {
      st.ligacoes.desfecho = b.dataset.anLigDesf; st.ligacoes.sentido = b.dataset.anLigSent || '';
      var sd = $('#an-lig-desf'); if (sd) sd.value = st.ligacoes.desfecho;
      var ss = $('#an-lig-sent'); if (ss) ss.value = st.ligacoes.sentido;
      carrega(); return;
    }
    b = e.target.closest('[data-an-ir-fila]');
    if (b) { st.fila.fila = b.dataset.anIrFila; modo = 'fila'; localStorage.setItem('painel-analise-modo', modo); monta(); carrega(); return; }
    b = e.target.closest('[data-an-ir-tronco]');
    if (b) { st.tronco.tronco = b.dataset.anIrTronco; monta(); carrega(); }
  });
  sec.addEventListener('change', function (e) {
    var t = e.target;
    if (t.id === 'an-preset') { st.comp.p = t.value; $('.an-custom', sec).hidden = t.value !== 'custom'; if (t.value !== 'custom') carrega(); }
    else if (t.id === 'an-fila') { st[modo].fila = t.value; if (modo === 'registro') st.registro.atendente = ''; carrega(); }
    else if (t.id === 'an-reg-ag') { st.registro.atendente = t.value; carrega(); }
    else if (t.id === 'an-reg-ev') { st.registro.evento = t.value; carrega(); }
    else if (t.id === 'an-reg-ver') { st.registro.ver = t.value; $('#an-reg-ev-l').hidden = t.value === 'atend'; carrega(); }
    else if (t.id === 'an-lig-desf') { st.ligacoes.desfecho = t.value; carrega(); }
    else if (t.id === 'an-lig-sent') { st.ligacoes.sentido = t.value; carrega(); }
    else if (t.id === 'an-lig-ramal') { st.ligacoes.ramal = t.value; carrega(); }
    else if (t.id === 'an-lig-num') { st.ligacoes.numero = t.value.replace(/\D/g, ''); carrega(); }
    else if (t.id === 'an-tronco') { st[modo].tronco = t.value; carrega(); }
    else if (t.id === 'an-corte') { st.comp.corte = t.checked; carrega(); }
    else if (t.id === 'an-media') { st.comp.media = t.checked; carrega(); }
  });

  function mostra() {
    if (OP) { if (montado !== modo) monta(); carrega(); return; }
    sec.innerHTML = '<p class="vazio">Carregando…</p>';
    P.api({ f: 'analise_opcoes' }).then(function (o) { OP = o; monta(); carrega(); })
      .catch(function (e) { sec.innerHTML = '<div class="aviso">Falha ao carregar: ' + esc(e.message) + '</div>'; });
  }
  window.PainelAnalise = { mostra: mostra };
  if (!sec.hidden) mostra(); // a página abriu direto em #analise
})();
