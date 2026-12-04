(function () {
  'use strict';

  // ============================================================ utilidades
  var $ = function (s, el) { return (el || document).querySelector(s); };
  var $$ = function (s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); };
  var CSRF = $('meta[name="csrf"]').getAttribute('content');
  var LIMITE_ESPERA = 60;
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function n(v) { return Number(v || 0).toLocaleString('pt-BR'); }
  function pct(a, b) { return +b ? Math.round(100 * a / b) + '%' : '—'; }
  function dur(s) {
    s = Math.max(0, Math.round(s || 0));
    var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60;
    return (h ? h + ':' + (m < 10 ? '0' : '') : '') + m + ':' + (x < 10 ? '0' : '') + x;
  }
  function dataHora(t) { return t ? t.substr(8, 2) + '/' + t.substr(5, 2) + ' ' + t.substr(11, 5) : ''; }
  function hora(t) { return t ? t.substr(11, 5) : ''; }
  function iso(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function iniciais(nome) {
    var p = String(nome || '?').trim().split(/\s+/);
    return ((p[0] || '?').charAt(0) + (p.length > 1 ? p[p.length - 1].charAt(0) : '')).toUpperCase();
  }
  function trata(r) {
    if (r.status === 401) { location.href = 'login.php'; throw new Error('sessao'); }
    return r.json().then(function (j) { if (!r.ok) throw new Error(j.erro || ('erro ' + r.status)); return j; });
  }
  function api(params) {
    var q = Object.keys(params).map(function (k) { return k + '=' + encodeURIComponent(params[k]); }).join('&');
    return fetch('api.php?' + q, { credentials: 'same-origin', cache: 'no-store' }).then(trata);
  }
  function apiPost(f, dados) {
    return fetch('api.php?f=' + f, {
      method: 'POST', credentials: 'same-origin', cache: 'no-store',
      headers: { 'Content-Type': 'application/json', 'X-CSRF': CSRF }, body: JSON.stringify(dados || {})
    }).then(trata);
  }
  function estado(nivel, texto) {
    var ic = { ok: '●', alerta: '▲', serio: '▲', critico: '✕', neutro: '○', azul: '●' }[nivel] || '○';
    return '<span class="estado n-' + nivel + '"><i aria-hidden="true">' + ic + '</i>' + esc(texto) + '</span>';
  }
  function cartao(titulo, corpo, o) {
    o = o || {};
    return '<div class="cartao"' + (o.id ? ' id="' + o.id + '"' : '') + '><div class="cartao-cab"><h2>' + esc(titulo) + '</h2>' +
      (o.sub ? '<span class="sub">' + o.sub + '</span>' : '') + '</div><div class="cartao-corpo' + (o.semPad ? ' sem-pad' : '') + '">' + corpo + '</div></div>';
  }
  // cartoes de indicador: icone de estado junto do rotulo (a cor nunca vai sozinha)
  function marcaTile(cls) {
    return /\bruim\b/.test(cls || '') ? '<span class="tile-st">' + estado('critico', '') + '</span>' : /\batencao\b/.test(cls || '') ? '<span class="tile-st">' + estado('alerta', '') + '</span>' : '';
  }
  function tile(acao, rot, val, det, cls) {
    return '<button class="tile' + (cls ? ' ' + cls : '') + '" data-acao="' + acao + '"><span class="rot">' + marcaTile(cls) + esc(rot) +
      '</span><span class="val">' + val + '</span><span class="det">' + (det || '&nbsp;') + '</span><span class="ver">Ver detalhes ›</span></button>';
  }
  // atalho para o detalhe de um numero agrupado: { t: titulo, a: entrada|saida|tentativa, f: filtros, de, ate }
  function detAttr(o) { return 'data-det="' + esc(JSON.stringify(o)) + '"'; }
  function lk(valor, o, mostrar) {
    if (!o) return mostrar == null ? valor : mostrar;
    return '<button type="button" class="lk" ' + detAttr(o) + '>' + (mostrar == null ? valor : mostrar) + '</button>';
  }
  function tileDet(rot, val, det, cls, o) {
    return '<button class="tile' + (cls ? ' ' + cls : '') + '" ' + detAttr(o) + '><span class="rot">' + marcaTile(cls) + esc(rot) + '</span><span class="val">' + val +
      '</span><span class="det">' + (det || '&nbsp;') + '</span><span class="ver">Ver chamadas ›</span></button>';
  }
  function tileEstatico(rot, val, det, cls) {
    return '<div class="tile' + (cls ? ' ' + cls : '') + '" style="cursor:default"><span class="rot">' + marcaTile(cls) + esc(rot) + '</span><span class="val">' + val +
      '</span><span class="det">' + (det || '&nbsp;') + '</span></div>';
  }
  // menu lateral das telas (mesmo visual da lista de filas): itens [{k, nome, det, sel, alerta, marca}]
  function menuLado(rotulo, itens, attr, rodape) {
    return '<aside class="fd-lista lay-menu" aria-label="' + esc(rotulo) + '"><div class="fd-rot">' + esc(rotulo) + '</div>' + itens.map(function (i) {
      return '<button type="button" class="fd-item' + (i.sel ? ' sel' : '') + (i.alerta ? ' alerta' : '') + '" ' + attr + '="' + esc(i.k) + '"' +
        (i.sel ? ' aria-current="true"' : '') + '><span class="fd-i-nome">' + esc(i.nome) +
        (i.marca ? '<span class="fd-i-esp' + (i.alerta ? ' ruim' : '') + '">' + i.marca + '</span>' : '') + '</span>' +
        (i.det ? '<span class="fd-i-dia">' + i.det + '</span>' : '') + '</button>';
    }).join('') + (rodape ? '<div class="lay-rodape">' + rodape + '</div>' : '') + '</aside>';
  }
  // ---------- ordenacao das tabelas (clique no titulo da coluna; a escolha vale ate recarregar a pagina)
  var ORD = {}, ORD_ID = {}, ordSeq = 0;
  function txtCel(html) { return String(html).replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim(); }
  // valor de ordenacao: data dd/mm[/aaaa] hh:mm, duracao h:mm:ss, numero pt-BR (1.234,5 e %), senao texto
  function valOrd(t) {
    if (t === '' || t === '—' || t === '-' || /^nunca\b/.test(t)) return null;
    var m = /^(\d{2})\/(\d{2})(?:\/(\d{4}))?\s+(\d{2}):(\d{2})(?::(\d{2}))?/.exec(t);
    if (m) return ((+m[3] || 0) * 1e10) + (+m[2]) * 1e8 + (+m[1]) * 1e6 + (+m[4]) * 1e4 + (+m[5]) * 100 + (+m[6] || 0);
    m = /^(\d+):(\d{2})(?::(\d{2}))?(?!\d)/.exec(t);
    if (m) return m[3] != null ? (+m[1]) * 3600 + (+m[2]) * 60 + (+m[3]) : (+m[1]) * 60 + (+m[2]);
    m = /^[+\-−]?\d[\d.]*(,\d+)?/.exec(t);
    if (m) return parseFloat(m[0].replace('−', '-').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'));
    return t.toLowerCase();
  }
  function cmpOrd(x, y) {
    if (x == null && y == null) return 0;
    if (x == null) return 1;
    if (y == null) return -1;
    return typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'pt-BR', { numeric: true });
  }
  function ordena(itens, d) {
    return itens.sort(function (a, b) { var c = cmpOrd(a.k, b.k); return (a.k == null || b.k == null ? c : d * c) || a.i - b.i; });
  }
  function tabela(cols, linhas, vazio, classeLinha, attrLinha) {
    if (!linhas.length) return '<p class="vazio" style="padding:12px 16px">' + esc(vazio || 'Nada no período.') + '</p>';
    var sig = cols.map(function (c) { return c.t; }).join('|');
    var tid = ORD_ID[sig] || (ORD_ID[sig] = 't' + (++ordSeq)), o = ORD[tid];
    if (o && cols[o.i]) {
      var cv = cols[o.i].v;
      linhas = ordena(linhas.map(function (l, i) { return { l: l, i: i, k: valOrd(txtCel(cv(l))) }; }), o.d).map(function (x) { return x.l; });
    }
    var h = '<table data-tord-id="' + tid + '"><thead><tr>' + cols.map(function (c, i) {
      var cl = c.n ? ' class="n"' : '';
      if (c.semOrd || !c.t || linhas.length < 2) return '<th' + cl + '>' + esc(c.t) + '</th>';
      var sel = o && o.i === i;
      return '<th' + cl + (sel ? ' aria-sort="' + (o.d > 0 ? 'ascending' : 'descending') + '"' : '') + '><button type="button" class="sv-ord" data-tord="' + i + '">' +
        esc(c.t) + '<span class="sv-seta">' + (sel ? (o.d > 0 ? ' ▲' : ' ▼') : '') + '</span></button></th>';
    }).join('') + '</tr></thead><tbody>';
    linhas.forEach(function (l) {
      var cl = classeLinha ? classeLinha(l) : '';
      h += '<tr' + (cl ? ' class="' + cl + '"' : '') + (attrLinha ? ' ' + attrLinha(l) : '') + '>' + cols.map(function (c) { return '<td' + (c.n ? ' class="n"' : '') + '>' + c.v(l) + '</td>'; }).join('') + '</tr>';
    });
    return h + '</tbody></table>';
  }
  var ICONE_FONE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1A17 17 0 0 1 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.3.2 2.5.6 3.6.1.3 0 .7-.2 1l-2.3 2.2z"/></svg>';

  var DESFECHO = {
    ATENDIDA: 'Atendida', ABANDONO: 'Abandonou na fila', URA: 'Desligou na URA', AVISO_FILA: 'Desligou no aviso da fila',
    FORA_HORARIO: 'Fora do horário', TIMEOUT: 'Tempo de fila esgotado', SEM_ATENDENTE: 'Fila sem atendente', OUTRO: 'Outro'
  };
  // responsavel por cada grupo de motivo das nao completadas (ver INDICADORES.md, "Saídas não completadas")
  var GRUPO = { destino: 'Cliente', numero: 'Cadastro', rede: 'Operadora', ramal: 'Atendente', rota: 'Atendente' };
  function motivoSaida(r) { return esc(r.motivo) + (r.detalhe ? '<br><small class="mudo">' + esc(r.detalhe) + '</small>' : ''); }
  var OFFLINE = ['desconectado', 'inválido', 'desconhecido'];
  var NIVEL_AG = { 'livre': 'ok', 'em conversa': 'azul', 'tocando': 'alerta', 'pausa': 'serio' };
  var ORDEM_AG = { 'tocando': 0, 'em conversa': 1, 'livre': 2, 'pausa': 3 };

  // clique no titulo: guarda a escolha e reordena as linhas na hora, sem redesenhar a tela
  document.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('[data-tord]') : null;
    if (!b) return;
    var tb = b.closest('table'), tid = tb.getAttribute('data-tord-id'), i = +b.getAttribute('data-tord'), o = ORD[tid];
    o = ORD[tid] = o && o.i === i ? { i: i, d: -o.d } : { i: i, d: 1 };
    var corpo = tb.tBodies[0];
    ordena(Array.prototype.slice.call(corpo.rows).map(function (r, j) { return { r: r, i: j, k: r.cells[i] ? valOrd(txtCel(r.cells[i].innerHTML)) : null }; }), o.d)
      .forEach(function (x) { corpo.appendChild(x.r); });
    $$('thead th', tb).forEach(function (th, j) {
      var s = $('.sv-seta', th);
      if (s) s.textContent = j === i ? (o.d > 0 ? ' ▲' : ' ▼') : '';
      if (j === i) th.setAttribute('aria-sort', o.d > 0 ? 'ascending' : 'descending'); else th.removeAttribute('aria-sort');
    });
  });

  // ============================================================ tooltip
  var dica = $('#dica');
  document.addEventListener('mousemove', function (e) {
    var alvo = e.target.closest ? e.target.closest('[data-dica]') : null;
    if (!alvo) { dica.hidden = true; return; }
    dica.innerHTML = alvo.getAttribute('data-dica');
    dica.hidden = false;
    var x = e.clientX + 14, y = e.clientY + 14, w = dica.offsetWidth, hh = dica.offsetHeight;
    if (x + w > innerWidth - 8) x = e.clientX - w - 14;
    if (y + hh > innerHeight - 8) y = e.clientY - hh - 14;
    dica.style.left = x + 'px'; dica.style.top = y + 'px';
  });

  // ============================================================ graficos
  function grafEmpilhado(serie, tipo, rotA, rotB, detFn) {
    if (!serie.length) return '<p class="vazio">Nada no período.</p>';
    var W = 760, H = 230, pe = 34, pd = 8, pt = 10, pb = 24, max = 0;
    serie.forEach(function (s) { max = Math.max(max, +s.a + +s.b); });
    var passo = max <= 5 ? 1 : Math.pow(10, Math.floor(Math.log(max / 4) / Math.LN10));
    [1, 2, 5, 10].some(function (m) { if (max / (passo * m) <= 5) { passo *= m; return true; } });
    var topo = Math.max(passo, Math.ceil(max / passo) * passo);
    var aw = (W - pe - pd) / serie.length, bw = Math.max(2, Math.min(28, aw * 0.7));
    var y = function (v) { return pt + (H - pt - pb) * (1 - v / topo); };
    var g = '';
    for (var v = 0; v <= topo; v += passo) {
      g += '<line class="grade-l" x1="' + pe + '" x2="' + (W - pd) + '" y1="' + y(v) + '" y2="' + y(v) + '"/>' +
        '<text x="' + (pe - 6) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + v + '</text>';
    }
    var cada = Math.ceil(serie.length / 12);
    serie.forEach(function (s, i) {
      var cx = pe + aw * i + aw / 2, x = cx - bw / 2, a = +s.a, b = +s.b, ya = y(a), yb = y(a + b);
      if (a > 0) g += barra(x, ya, bw, y(0) - ya, 'var(--serie-1)', b === 0);
      if (b > 0) g += barra(x, yb, bw, Math.max(1, ya - yb - (a > 0 ? 2 : 0)), 'var(--serie-2)', true);
      // tipo: 'hora' (data e hora), 'hd' (hora do dia, sem data) ou 'dia'
      var rot = tipo === 'dia' ? s.k.substr(8, 2) + '/' + s.k.substr(5, 2) : s.k.substr(11, 2) + 'h';
      if (i % cada === 0) g += '<text x="' + cx + '" y="' + (H - 6) + '" text-anchor="middle">' + rot + '</text>';
      var tit = tipo === 'hora' ? dataHora(s.k) : tipo === 'hd' ? 'Das ' + s.k.substr(11, 2) + 'h às ' + s.k.substr(11, 2) + ':59' : s.k.substr(8, 2) + '/' + s.k.substr(5, 2);
      g += '<rect class="alvo' + (detFn ? ' clicavel' : '') + '" x="' + (pe + aw * i) + '" y="' + pt + '" width="' + aw + '" height="' + (H - pt - pb) +
        '" data-dica="' + esc('<b>' + tit + '</b><br>' + rotA + ': ' + n(a) + '<br>' + rotB + ': ' + n(b) + '<br>Total: ' + n(Math.round((a + b) * 10) / 10) + (detFn ? '<br>clique para ver as chamadas' : '')) + '"' +
        (detFn ? ' ' + detAttr(detFn(s, tit)) : '') + '/>';
    });
    g += '<line class="base" x1="' + pe + '" x2="' + (W - pd) + '" y1="' + y(0) + '" y2="' + y(0) + '"/>';
    return '<div class="legenda"><span style="--c:var(--serie-1)">' + esc(rotA) + '</span><span style="--c:var(--serie-2)">' + esc(rotB) +
      '</span></div><svg class="grafico" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" role="img" aria-label="' +
      esc(rotA + ' e ' + rotB + ' por ' + (tipo === 'hd' ? 'hora do dia' : tipo)) + '">' + g + '</svg>';
  }
  function barra(x, y, w, h, cor, arred) {
    if (h <= 0) return '';
    var r = arred ? Math.min(4, w / 2, h) : 0;
    if (!r) return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="' + cor + '"/>';
    return '<path fill="' + cor + '" d="M' + x + ',' + (y + h) + 'V' + (y + r) + 'Q' + x + ',' + y + ' ' + (x + r) + ',' + y +
      'H' + (x + w - r) + 'Q' + (x + w) + ',' + y + ' ' + (x + w) + ',' + (y + r) + 'V' + (y + h) + 'Z"/>';
  }
  function barrasH(itens, total) {
    if (!itens.length) return '<p class="vazio">Nada no período.</p>';
    var max = Math.max.apply(null, itens.map(function (i) { return i.n; }));
    return '<div class="barras-h">' + itens.map(function (i) {
      var d = esc('<b>' + esc(i.rot) + '</b><br>' + n(i.n) + ' chamadas' + (total ? ' (' + pct(i.n, total) + ')' : '') + (i.det ? '<br>clique para ver as chamadas' : ''));
      var a = i.det ? ' class="clicavel" ' + detAttr(i.det) : '';
      return '<div class="rot' + (i.det ? ' clicavel' : '') + '" title="' + esc(i.rot) + '"' + (i.det ? ' ' + detAttr(i.det) : '') + '>' + esc(i.rot) +
        (i.tag ? ' <span class="etiqueta">' + esc(i.tag) + '</span>' : '') +
        '</div><div data-dica="' + d + '"' + a + '><div class="b" style="width:' + (100 * i.n / max) + '%"></div></div><div class="v">' + lk(n(i.n), i.det) + '</div>';
    }).join('') + '</div>';
  }

  // ============================================================ abas, tema, relogio, menu
  var abaAtual = 'vivo';
  var estadoPeriodo = { entrada: { p: 'hoje' }, saida: { p: 'hoje' } };
  function primeiraAba() { var b = $('.abas button'); return b ? b.dataset.aba : 'vivo'; }
  function mostraAba(a, rolarPara) {
    if (!$('#aba-' + a)) a = primeiraAba();
    if (a !== 'filas') document.title = TITULO;
    abaAtual = a;
    $$('.abas button').forEach(function (b) { b.setAttribute('aria-selected', b.dataset.aba === a ? 'true' : 'false'); });
    $$('.aba').forEach(function (s) { s.hidden = s.id !== 'aba-' + a; });
    history.replaceState(null, '', '#' + a);
    if (a === 'vivo' || a === 'filas' || a === 'config') { if (a === 'config' && window.PainelConfig) window.PainelConfig.mostra(); desenhaAoVivo(); atualizaVivo(); }
    else if (a === 'analise') { if (window.PainelAnalise) window.PainelAnalise.mostra(); }
    else if (!estadoPeriodo[a].carregado || rolarPara) carregaPeriodo(a, rolarPara);
  }
  $$('.abas button').forEach(function (b) { b.addEventListener('click', function () { mostraAba(b.dataset.aba); }); });

  var temaSalvo = localStorage.getItem('painel-tema');
  if (temaSalvo) document.documentElement.setAttribute('data-theme', temaSalvo);
  $('#tema').addEventListener('click', function () {
    var atual = document.documentElement.getAttribute('data-theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    var novo = atual === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', novo);
    localStorage.setItem('painel-tema', novo);
  });
  function relogio() { $('#relogio').textContent = new Date().toLocaleTimeString('pt-BR'); }
  relogio(); setInterval(relogio, 1000);

  var menu = $('#menu-usuario'), btnU = $('#btn-usuario');
  function fechaMenu() { menu.hidden = true; btnU.setAttribute('aria-expanded', 'false'); }
  btnU.addEventListener('click', function (e) { e.stopPropagation(); menu.hidden = !menu.hidden; btnU.setAttribute('aria-expanded', menu.hidden ? 'false' : 'true'); });
  document.addEventListener('click', function (e) { if (!menu.hidden && !menu.contains(e.target)) fechaMenu(); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { fechaMenu(); fechaGaveta(); fechaModal(); } });

  // ---------- troca da propria senha
  var modal = $('#modal-senha'), formS = $('#form-senha');
  function fechaModal() { modal.hidden = true; formS.reset(); $('.msg', formS).textContent = ''; }
  $('#btn-trocar-senha').addEventListener('click', function () { fechaMenu(); modal.hidden = false; formS.atual.focus(); });
  $('[data-fechar]', formS).addEventListener('click', fechaModal);
  modal.addEventListener('click', function (e) { if (e.target === modal) fechaModal(); });
  formS.addEventListener('submit', function (e) {
    e.preventDefault();
    var msg = $('.msg', formS);
    if (formS.nova.value !== formS.nova2.value) { msg.className = 'msg erro'; msg.textContent = 'As duas senhas novas não conferem.'; return; }
    apiPost('minha_senha', { atual: formS.atual.value, nova: formS.nova.value }).then(function () {
      msg.className = 'msg ok'; msg.textContent = 'Senha alterada.';
      setTimeout(fechaModal, 1200);
    }).catch(function (er) { msg.className = 'msg erro'; msg.textContent = er.message; });
  });

  // ============================================================ escuta de ligacoes (auditoria)
  var ESCUTA = document.body.dataset.escuta === '1';
  if (ESCUTA) {
    var mEsc = $('#modal-escuta'), fEsc = $('#form-escuta'), alvoEsc = null, tEsc = null;
    var fechaEscuta = function () { clearTimeout(tEsc); mEsc.hidden = true; alvoEsc = null; $('.msg', fEsc).textContent = ''; $('[type=submit]', fEsc).disabled = false; };
    document.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('[data-escutar]') : null;
      if (!b) return;
      alvoEsc = b.getAttribute('data-escutar');
      $('#escuta-alvo').textContent = b.getAttribute('data-nome') + ' (ramal ' + alvoEsc + ') com ' + b.getAttribute('data-com');
      fEsc.ramal.value = localStorage.getItem('painel-meu-ramal') || '';
      mEsc.hidden = false; fEsc.ramal.focus();
    });
    $('[data-fechar]', fEsc).addEventListener('click', fechaEscuta);
    mEsc.addEventListener('click', function (e) { if (e.target === mEsc) fechaEscuta(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !mEsc.hidden) fechaEscuta(); });
    fEsc.addEventListener('submit', function (e) {
      e.preventDefault();
      var msg = $('.msg', fEsc), r = fEsc.ramal.value.trim(), bt = $('[type=submit]', fEsc);
      localStorage.setItem('painel-meu-ramal', r);
      msg.className = 'msg'; msg.textContent = 'Chamando o seu ramal…'; bt.disabled = true;
      apiPost('escutar', { alvo: alvoEsc, ramal: r }).then(function (x) {
        msg.className = 'msg ok'; msg.textContent = 'O ramal ' + x.ramal + ' está tocando. Atenda para ouvir a ligação de ' + x.atendente + '.';
        tEsc = setTimeout(fechaEscuta, 6000);
      }).catch(function (er) { bt.disabled = false; msg.className = 'msg erro'; msg.textContent = er.message; });
    });
  }

  // ver a tela do atendente: a API devolve o IP do ramal (e registra na auditoria) e o link painelvnc://
  // abre o tvnviewer neste computador (instalado com ver-tela/instalar.ps1, que guarda a senha aqui)
  if (ESCUTA) {
    document.addEventListener('click', function (e) {
      var b = e.target.closest ? e.target.closest('[data-tela]') : null;
      if (!b || b.disabled) return;
      var txt = b.innerHTML;
      b.disabled = true; b.textContent = 'Abrindo…';
      apiPost('tela', { alvo: b.getAttribute('data-tela') }).then(function (x) {
        // caminho do tvnviewer e senha (do Administrador) vao para o abridor do computador; a senha nao aparece na tela
        var q = [];
        if (x.viewer) q.push('viewer=' + encodeURIComponent(x.viewer));
        if (x.senha) q.push('s=' + encodeURIComponent(btoa(unescape(encodeURIComponent(x.senha)))));
        // se o Windows abrir o link, o navegador perde o foco (pergunta "Abrir PainelVNC?" ou abre o TightVNC);
        // sem isso em 3 s, o ver-tela provavelmente nao esta instalado neste computador
        var abriu = false, marca = function () { abriu = true; };
        window.addEventListener('blur', marca, { once: true });
        location.href = 'painelvnc://' + x.ip + '/' + (q.length ? '?' + q.join('&') : '');
        setTimeout(function () { window.removeEventListener('blur', marca); if (!abriu && !document.hidden) avisoTela(x); }, 3000);
        b.textContent = 'Abrindo ' + x.ip + '…';
      }).catch(function (er) {
        b.textContent = '✕ ' + er.message; b.classList.add('btn-tela-erro');
      }).then(function () {
        setTimeout(function () { b.innerHTML = txt; b.disabled = false; b.classList.remove('btn-tela-erro'); }, 4000);
      });
    });
  }
  function avisoTela(x) {
    var v = $('#aviso-tela');
    if (!v) { document.body.insertAdjacentHTML('beforeend', '<div id="aviso-tela" class="aviso-tela" role="alert"></div>'); v = $('#aviso-tela'); }
    v.innerHTML = '<button type="button" class="icone" aria-label="Fechar" onclick="this.parentNode.remove()">✕</button>' +
      '<b>A tela de ' + esc(x.atendente || x.ramal) + ' (' + esc(x.ip) + ') não abriu?</b>' +
      '<p>Este computador precisa do <b>ver-tela</b> instalado uma vez: baixe, descompacte e rode <b>instalar.cmd</b> ' +
      '(não precisa de administrador). Precisa também do TightVNC Viewer.</p>' +
      '<p><a class="btn" href="ver-tela.zip" download>Baixar o ver-tela</a></p>';
    clearTimeout(avisoTela.t); avisoTela.t = setTimeout(function () { var w = $('#aviso-tela'); if (w) w.remove(); }, 30000);
  }
  function botaoTela(ramal, nome) {
    return ESCUTA ? '<button class="btn peq btn-tela" type="button" data-tela="' + esc(ramal) + '" title="Ver a tela do computador de ' + esc(nome || ramal) +
      ' (TightVNC). Precisa do ver-tela instalado neste computador.">🖥 Ver tela</button>' : '';
  }

  // ============================================================ gaveta de detalhes (dados ao vivo)
  var gaveta = $('#gaveta'), gavetaFundo = $('#gaveta-fundo'), gavetaTipo = null, ultimoVivo = null;
  function abreGaveta(tipo) { gavetaTipo = tipo; gaveta.classList.remove('larga'); gaveta.hidden = false; gavetaFundo.hidden = false; desenhaGaveta(); $('#gaveta-fechar').focus(); }
  function fechaGaveta() { gavetaTipo = null; detAtual = null; gaveta.hidden = true; gavetaFundo.hidden = true; gaveta.classList.remove('larga'); }
  $('#gaveta-fechar').addEventListener('click', fechaGaveta);
  gavetaFundo.addEventListener('click', fechaGaveta);

  function desenhaGaveta() {
    if (!gavetaTipo || gavetaTipo === 'detalhe' || !ultimoVivo) return;
    var d = ultimoVivo, t = '', h = '';
    if (gavetaTipo === 'espera') {
      t = 'Aguardando na fila';
      h = d.filas.filter(function (f) { return f.esperando > 0; }).map(function (f) {
        return '<div class="sub-cab"><span>' + esc(f.nome) + '</span><span class="mudo">' + f.esperando + ' aguardando · ' + f.livres + ' livre(s)</span></div>' +
          tabela([
            { t: 'Pos.', n: 1, v: function (c) { return c.posicao; } },
            { t: 'Número', v: function (c) { return esc(c.numero) + (c.nome ? ' <span class="mudo">' + esc(c.nome) + '</span>' : ''); } },
            { t: 'Espera', n: 1, v: function (c) { return '<span class="' + (c.espera > LIMITE_ESPERA ? 'espera-alta' : '') + '">' + dur(c.espera) + '</span>'; } }
          ], f.chamadas);
      }).join('') || '<p class="vazio" style="padding:16px">Ninguém aguardando em nenhuma fila.</p>';
    } else if (gavetaTipo === 'livres') {
      t = 'Atendentes livres';
      h = agentesPorFila(d).filter(function (g) { return g.online.length; }).map(function (g) {
        var livres = g.online.filter(function (a) { return a.estado === 'livre'; });
        return '<div class="sub-cab"><span>' + esc(g.fila.nome) + '</span><span class="mudo">' + livres.length + ' livre(s) de ' + g.online.length + ' online</span></div>' +
          (livres.length ? livres.map(function (a) { return pessoa(a, g.fila.fila); }).join('') : '<p class="vazio" style="padding:8px 16px">Nenhum livre agora.</p>');
      }).join('') || '<p class="vazio" style="padding:16px">Nenhum atendente online.</p>';
    } else if (gavetaTipo === 'ramais') {
      t = 'Ramais sem registro';
      var sr = d.saude ? d.saude.ramais.indisponiveis : [];
      h = '<p class="mudo" style="padding:10px 16px;margin:0">Ramais cadastrados no PBX sem telefone registrado agora (inclui ramais sem uso).</p>' + tabela([
        { t: 'Ramal', v: function (r) { return esc(r.ramal); } },
        { t: 'Nome', v: function (r) { return esc(r.nome); } },
        { t: 'Situação', v: function (r) { return estado(r.status === 'sem registro' ? 'neutro' : 'critico', r.status); } }
      ], sr, 'Todos os ramais estão registrados.');
    } else if (gavetaTipo === 'ativas') {
      t = 'Chamadas ativas';
      h = tabela([
        { t: 'Direção', v: function (c) { return c.dir === 'entrante' ? '↙ Entrante' : '↗ Sainte'; } },
        { t: 'Número', v: function (c) { return esc(c.numero); } },
        { t: 'Situação', v: function (c) { return estado(c.conversa ? 'ok' : 'alerta', c.situacao); } },
        { t: 'Detalhe', v: function (c) { return '<span class="mudo">' + esc(c.detalhe) + '</span>'; } },
        { t: 'Tempo', n: 1, v: function (c) { return dur(c.tempo); } }
      ], chamadasAtivas(d), 'Nenhuma chamada ativa agora.');
    }
    $('#gaveta-titulo').textContent = t;
    $('#gaveta-corpo').innerHTML = h;
  }

  // ---------- detalhe de um numero agrupado (busca as chamadas no servidor)
  var detAtual = null, detLinhas = [], detGer = 0;
  function rotPeriodo(o) {
    var b = function (x) { return x.substr(8, 2) + '/' + x.substr(5, 2) + '/' + x.substr(0, 4); };
    return o.de === o.ate ? b(o.de) : b(o.de) + ' a ' + b(o.ate);
  }
  var COLS_DET = {
    entrada: [
      { t: 'Hora', v: function (r) { return dataHora(r.inicio); } },
      { t: 'Número', v: function (r) { return esc(r.origem); } },
      { t: 'Motivo', v: function (r) { return (r.desfecho === 'ATENDIDA' ? estado('ok', esc(r.detalhe)) : esc(DESFECHO[r.desfecho] || r.desfecho) + ' <span class="mudo">' + esc(r.detalhe) + '</span>'); } },
      { t: 'Fila', v: function (r) { return esc(r.fila_nome); } },
      { t: 'Atendente', v: function (r) { return esc(r.atendente); } },
      { t: 'Espera', n: 1, v: function (r) { return +r.espera ? dur(r.espera) : ''; } },
      { t: 'Conversa', n: 1, v: function (r) { return +r.conversa ? dur(r.conversa) : ''; } },
      { t: 'Retorno', v: function (r) { return r.desfecho === 'ATENDIDA' ? '' : retorno(r); } }
    ],
    saida: [
      { t: 'Hora', v: function (r) { return dataHora(r.inicio); } },
      { t: 'Ramal', v: function (r) { return esc(r.ramal) + ' <span class="mudo">' + esc(r.nome) + '</span>'; } },
      { t: 'Número', v: function (r) { return esc(r.numero); } },
      { t: 'Motivo', v: function (r) { return r.resultado === 'COMPLETADA' ? estado('ok', 'Completada') : motivoSaida(r); } },
      { t: 'Chamou', n: 1, v: function (r) { return r.chamou != null && r.resultado !== 'COMPLETADA' ? dur(r.chamou) : ''; } },
      { t: 'Tipo', v: function (r) { return '<span class="mudo">' + esc(r.tipo) + '</span>'; } },
      { t: 'Tronco', v: function (r) { return '<span class="mudo">' + esc(r.tronco) + '</span>'; } },
      { t: 'Duração', n: 1, v: function (r) { return +r.duracao ? dur(r.duracao) : ''; } }
    ],
    tentativa: [
      { t: 'Hora', v: function (r) { return dataHora(r.inicio); } },
      { t: 'Ramal', v: function (r) { return esc(r.ramal || '') + ' <span class="mudo">' + esc(r.nome || '') + '</span>'; } },
      { t: 'Número', v: function (r) { return esc(r.numero || r.enviado); } },
      { t: 'Tronco', v: function (r) { return esc(r.tronco); } },
      { t: 'Resultado da tentativa', v: function (r) {
        var m = r.status === 'ANSWER' ? estado('ok', 'Atendida') : r.status === '?' || r.status === 'CANCEL' ? 'Atendente desligou' : r.status === 'NOANSWER' ? 'Chamou sem atender' :
          esc(r.status) + (r.causa != null ? ' · causa ' + esc(r.causa) : '');
        return m + (r.sip ? ' <span class="mudo">' + esc(r.sip) + '</span>' : '');
      } },
      { t: 'Chamada', v: function (r) { return r.resultado === 'COMPLETADA' ? 'completada' : r.resultado ? '<span class="mudo">não completada</span>' : ''; } }
    ]
  };
  function abreDetalhe(o) {
    detAtual = o; detLinhas = []; var minha = ++detGer;
    gavetaTipo = 'detalhe'; gaveta.hidden = false; gavetaFundo.hidden = false;
    gaveta.classList.add('larga');
    $('#gaveta-titulo').textContent = o.t;
    $('#gaveta-corpo').innerHTML = '<p class="vazio" style="padding:16px">Carregando…</p>';
    $('#gaveta-fechar').focus();
    var prm = { f: 'detalhe', alvo: o.a, de: o.de, ate: o.ate };
    Object.keys(o.f || {}).forEach(function (k) { prm[k] = o.f[k]; });
    api(prm).then(function (d) {
      if (minha !== detGer || gavetaTipo !== 'detalhe') return;
      detLinhas = d.lista;
      $('#gaveta-corpo').innerHTML = '<div class="det-cab"><span>' + esc(rotPeriodo(o)) + (o.sub ? ' · ' + esc(o.sub) : '') + '</span>' +
        '<b id="det-cont">' + n(d.lista.length) + (d.limite ? '+' : '') + (o.a === 'tentativa' ? ' tentativas' : ' chamadas') + '</b></div>' +
        (d.limite ? '<div class="aviso" style="margin:8px 16px">Mostrando as 5.000 mais recentes. Use um período menor ou o CSV.</div>' : '') +
        '<div class="det-busca"><input type="search" id="det-num" placeholder="Filtrar por número ou ramal" aria-label="Filtrar por número ou ramal"></div>' +
        '<div id="det-tab">' + tabela(COLS_DET[o.a], d.lista, 'Nenhuma chamada.') + '</div>';
    }).catch(function (e) {
      if (minha === detGer) $('#gaveta-corpo').innerHTML = '<div class="aviso" style="margin:16px">Falha ao carregar: ' + esc(e.message) + '</div>';
    });
  }
  document.addEventListener('input', function (e) {
    if (!e.target || e.target.id !== 'det-num' || !detAtual) return;
    var v = e.target.value.trim(), dv = soDigitos(v);
    var rows = !v ? detLinhas : detLinhas.filter(function (r) {
      return [r.origem, r.numero, r.enviado, r.ramal].some(function (x) { return x && (dv ? soDigitos(x).indexOf(dv) >= 0 : String(x).toLowerCase().indexOf(v.toLowerCase()) >= 0); });
    });
    $('#det-tab').innerHTML = tabela(COLS_DET[detAtual.a], rows, 'Nada com esse filtro.');
    $('#det-cont').textContent = (v ? n(rows.length) + ' de ' : '') + n(detLinhas.length) + (detAtual.a === 'tentativa' ? ' tentativas' : ' chamadas');
  });
  document.addEventListener('click', function (e) {
    var el = e.target.closest ? e.target.closest('[data-det]') : null;
    if (!el) return;
    e.stopPropagation();
    try { abreDetalhe(JSON.parse(el.getAttribute('data-det'))); } catch (er) { /* atributo invalido */ }
  }, true);
  // monta o objeto do atalho com o periodo carregado na aba (ou hoje, nas abas ao vivo)
  function D(alvo, titulo, filtros, o) {
    var base = alvo === 'tentativa' ? 'saida' : alvo, ep = estadoPeriodo[base] || {}, hj = iso(new Date());
    var r = { t: titulo, a: alvo, f: filtros || {}, de: (o && o.hoje) ? hj : (ep.de || hj), ate: (o && o.hoje) ? hj : (ep.ate || hj) };
    if (o && o.sub) r.sub = o.sub;
    if (o && o.de) { r.de = o.de; r.ate = o.ate; }
    return r;
  }

  // ============================================================ ao vivo (abas "Ao vivo" e "Filas")
  var timerVivo = null, geracao = 0, rolarFila = null, ultimoVivoEm = 0, falhaVivo = null;
  // Configuracoes tambem: Limites e metas usa os limites que vem com o ao vivo
  function abaAoVivo() { return abaAtual === 'vivo' || abaAtual === 'filas' || abaAtual === 'config'; }
  function atualizaVivo() {
    clearTimeout(timerVivo);
    var minha = ++geracao;
    // com o aviso sonoro ligado continua atualizando mesmo com a aba do navegador escondida (senao o som nao toca)
    if (!abaAoVivo() || (document.hidden && !somNoFundo())) { timerVivo = setTimeout(atualizaVivo, 3000); return Promise.resolve(); }
    return api({ f: 'live' }).then(function (d) { if (minha === geracao) { ultimoVivo = d; ultimoVivoEm = Date.now(); falhaVivo = null; desenhaAoVivo(); } }).catch(function (e) {
      if (e.message === 'sessao' || minha !== geracao) return;
      var sec = $('#aba-' + abaAtual), av = $('.aviso-rede', sec);
      if (!av) { sec.insertAdjacentHTML('afterbegin', '<div class="aviso aviso-rede"></div>'); av = $('.aviso-rede', sec); }
      av.textContent = 'Falha ao atualizar (' + e.message + '). Tentando de novo…';
      falhaVivo = e.message;
    }).then(function () { if (minha === geracao) timerVivo = setTimeout(atualizaVivo, 3000); });
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden && abaAoVivo()) atualizaVivo(); });
  function somNoFundo() {
    return (abaAtual === 'vivo' && !!window.PainelSupervisor && window.PainelSupervisor.somLigado()) || (abaAtual === 'filas' && somAlerta);
  }
  function desenhaAoVivo() {
    if (!ultimoVivo) return;
    if (abaAtual === 'vivo') desenhaVivo(ultimoVivo);
    else if (abaAtual === 'filas') desenhaFilas(ultimoVivo);
    else if (abaAtual === 'config') { if (window.PainelConfig) window.PainelConfig.desenha(); return; }
    desenhaGaveta();
  }

  function agentesPorFila(d) {
    var on = d.agentes.filter(function (a) { return OFFLINE.indexOf(a.estado) < 0; });
    return d.filas.filter(function (f) { return f.membros > 0 || f.esperando > 0; }).map(function (f) {
      var lista = on.filter(function (a) { return a.filas.indexOf(f.nome) >= 0; }).sort(function (x, y) {
        return ((ORDEM_AG[x.estado] || 9) - (ORDEM_AG[y.estado] || 9)) || x.nome.localeCompare(y.nome);
      });
      return { fila: f, online: lista, livres: lista.filter(function (a) { return a.estado === 'livre'; }).length };
    }).sort(function (a, b) {
      return (b.fila.esperando - a.fila.esperando) || (b.online.length - a.online.length) || a.fila.nome.localeCompare(b.fila.nome);
    });
  }

  // fila (opcional): mostra as atendidas de hoje nessa fila, com atalho para a lista
  function pessoa(a, fila) {
    var porFila = a.atendidas_fila || {}, qtd = fila == null ? a.atendidas : (porFila[fila] || 0);
    var f = fila == null ? {} : { fila: fila };
    f.atendente = a.nome; f.desfecho = 'ATENDIDA';
    var cont = lk(qtd + ' atendida(s) hoje' + (fila == null ? '' : ' nesta fila'), qtd && D('entrada', 'Atendidas hoje · ' + a.nome, f, { hoje: 1 }));
    var dir = a.com ? 'com ' + esc(a.com) + '<br>' + dur(a.duracao) : (a.estado === 'livre' && a.ultima_ha ? 'livre há<br>' + dur(a.ultima_ha) : '');
    return '<div class="pessoa"><div class="ini" aria-hidden="true">' + esc(iniciais(a.nome)) + '</div><div><div class="nm">' + esc(a.nome) +
      '<small>' + esc(a.ramal) + '</small></div><div class="inf">' + estado(NIVEL_AG[a.estado] || 'neutro', a.estado) + ' · ' + cont + '</div></div><div class="dir-l">' + dir + '</div></div>';
  }

  var SITUACAO = { conversa: 'Em conversa', fila: 'Aguardando na fila', ura: 'Na URA', outro: 'Ouvindo mensagem' };
  function chamadasAtivas(d) {
    var out = [];
    d.em_curso.entrantes.forEach(function (c) {
      var onde = (c.fase === 'conversa' || c.fase === 'fila') ? c.onde + ' · ' : '';
      out.push({ dir: 'entrante', numero: c.numero, conversa: c.fase === 'conversa', situacao: SITUACAO[c.fase] || c.onde,
        detalhe: onde + 'tronco ' + c.tronco, tempo: c.duracao });
    });
    d.em_curso.saidas.forEach(function (c) {
      out.push({ dir: 'sainte', numero: c.numero, conversa: c.estado === 'em conversa', situacao: c.estado === 'em conversa' ? 'Em conversa' : 'Chamando',
        detalhe: 'ramal ' + c.ramal + (c.nome ? ' ' + c.nome : '') + ' · tronco ' + c.tronco, tempo: c.duracao });
    });
    // primeiro as que aguardam (fila, URA, chamando), depois as em conversa; as mais antigas no topo
    return out.sort(function (a, b) { return (a.conversa - b.conversa) || (b.tempo - a.tempo); });
  }
  function resumoVivo(d) {
    var r = { aguardando: 0, maior: 0 };
    d.filas.forEach(function (f) { r.aguardando += f.esperando; r.maior = Math.max(r.maior, f.maior_espera); });
    r.online = d.agentes.filter(function (a) { return OFFLINE.indexOf(a.estado) < 0; });
    r.livres = r.online.filter(function (a) { return a.estado === 'livre'; }).length;
    r.conversa = r.online.filter(function (a) { return a.estado === 'em conversa'; }).length;
    r.pausa = r.online.filter(function (a) { return a.estado === 'pausa'; }).length;
    return r;
  }
  // chamada externa entrando por um canal que nao e ramal nem tronco conhecido: fica fora dos numeros
  function avisoCanais(d) {
    var l = d.canais_desconhecidos || [];
    if (!l.length) return '';
    return '<div class="aviso" role="alert"><b>Chamada entrando por canal não reconhecido</b> (últimas 24 h): ' + l.map(function (c) {
      return '<code>' + esc(c.canal) + '</code> ' + n(c.chamadas) + (c.chamadas === 1 ? ' chamada' : ' chamadas') + ', última em ' + esc(c.ultima.substr(8, 2) + '/' + c.ultima.substr(5, 2) + ' ' + hora(c.ultima));
    }).join('; ') + '. Essas chamadas não entram nos números do painel. Se for um tronco, cadastre-o como tronco no FreePBX ' +
      '(o painel passa a contar na coleta seguinte) ou inclua o nome na linha <code>troncos=</code> de <code>/etc/painel-telefonia/coletor.ini</code>.</div>';
  }
  var RESTRITO = document.body.getAttribute('data-restrito') === '1';

  // aba Ao vivo: modo Supervisor e modo TV ficam em supervisor.js (carregado depois deste arquivo)
  function desenhaVivo(d) {
    if (window.PainelSupervisor) window.PainelSupervisor.desenha(d);
  }

  // ---------- aba Filas: lista de filas a esquerda, painel da fila no centro, alertas e atividade a direita
  var filaSel = localStorage.getItem('painel-fila-sel') || '';
  var filaDia = null, filaDiaCarregando = false, filaDiaDesenhado = null;
  var somAlerta = localStorage.getItem('painel-alerta-som') === '1', alertasAntes = {};
  var TITULO = document.title;
  // limite de espera por chamada: o mesmo de todas as telas (Limites e metas > Comum > Espera: crítico)
  // limite de espera por chamada da fila (alerta proprio da fila, se o Supervisor/Administrador definiu; senao o geral)
  function limiteFila(fila) {
    var d = ultimoVivo;
    if (!d || !d.limites) return 120;
    var o = (d.limites_fila || {})[fila];
    return +(o && o.espera_critico_s != null ? o.espera_critico_s : d.limites.espera_critico_s) || 120;
  }
  function equipeFila(d, f) {
    var ag = d.agentes.filter(function (a) { return a.filas.indexOf(f.nome) >= 0; });
    var on = ag.filter(function (a) { return OFFLINE.indexOf(a.estado) < 0; }).sort(function (x, y) {
      return ((ORDEM_AG[x.estado] || 9) - (ORDEM_AG[y.estado] || 9)) || x.nome.localeCompare(y.nome);
    });
    var off = ag.filter(function (a) { return OFFLINE.indexOf(a.estado) >= 0; }).sort(function (x, y) { return x.nome.localeCompare(y.nome); });
    var conta = function (e) { return on.filter(function (a) { return a.estado === e; }).length; };
    return { online: on, offline: off, livres: conta('livre'), conversa: conta('em conversa'), pausa: conta('pausa') };
  }
  function excedidas(f) { var lim = limiteFila(String(f.fila)); return f.chamadas.filter(function (c) { return c.espera >= lim; }); }
  // vezes: quantos toques; freq: tom (Hz)
  function bip(vezes, freq) {
    try {
      var C = window.AudioContext || window.webkitAudioContext;
      if (!C) return;
      var c = bip.c || (bip.c = new C());
      if (c.state === 'suspended' && c.resume) c.resume();
      for (var i = 0; i < (vezes || 1); i++) {
        var o = c.createOscillator(), g = c.createGain(), t = c.currentTime + i * 0.35;
        o.frequency.value = freq || 880; g.gain.value = 0.08; o.connect(g); g.connect(c.destination);
        o.start(t); o.stop(t + 0.25);
      }
    } catch (er) { /* sem audio */ }
  }
  // o navegador so libera o som depois de um clique ou tecla na pagina
  function liberaAudio() {
    try {
      var C = window.AudioContext || window.webkitAudioContext;
      if (!C) return;
      if (!bip.c) bip.c = new C();
      if (bip.c.state === 'suspended' && bip.c.resume) bip.c.resume();
    } catch (er) { /* sem audio */ }
  }
  document.addEventListener('click', liberaAudio, true);
  document.addEventListener('keydown', liberaAudio, true);
  function audioBloqueado() { return !bip.c || bip.c.state !== 'running'; }
  function kpi(rot, val, det, cls, det2) {
    var tag = det2 ? 'button' : 'div';
    return '<' + tag + ' class="kpi' + (cls ? ' ' + cls : '') + '"' + (det2 ? ' type="button" ' + detAttr(det2) : '') + '><span class="r">' + marcaTile(cls) + esc(rot) +
      '</span><span class="v">' + val + '</span><span class="d">' + (det || '&nbsp;') + '</span>' + (det2 ? '<span class="ver">Ver chamadas ›</span>' : '') + '</' + tag + '>';
  }
  function esqueletoFila(lista) {
    var ctl = '<div class="fd-ctl"><span class="mudo" id="fd-lim-txt"></span>' +
      '<label class="chk"><input type="checkbox" id="fd-som"' + (somAlerta ? ' checked' : '') + '> Som no alerta</label></div>';
    return '<div class="fd' + (lista ? ' com-lista' : '') + '" data-fila="' + esc(filaSel) + '">' +
      (lista ? '<aside class="fd-lista" aria-label="Filas"><div class="fd-rot">Filas</div><div id="fd-itens"></div><div class="lay-rodape" id="fd-rodape"></div></aside>' : '') +
      '<section class="fd-main"><div class="fd-cab"><div><h2 id="fd-nome"></h2><div id="fd-status"></div></div>' + ctl + '</div>' +
      '<div id="fd-banner"></div><div class="fd-kpis" id="fd-kpis"></div>' +
      '<div class="fd-grade">' + cartao('Chamadas por hora · hoje', '<div id="fd-graf"><p class="vazio">Carregando…</p></div>') +
      cartao('Aguardando na fila', '<div id="fd-espera"></div>', { semPad: true, sub: '<span id="fd-esp-sub"></span>' }) + '</div>' +
      '<div class="secao">' + cartao('Atendentes', '<div id="fd-agentes"></div>', { semPad: true, sub: '<span id="fd-ag-sub"></span>' }) + '</div></section>' +
      '<aside class="fd-dir"><div class="fd-bloco"><h3>Alertas</h3><div id="fd-alertas"></div></div>' +
      '<div class="fd-bloco"><h3>Atividade recente</h3><div id="fd-ativ"><p class="vazio">Carregando…</p></div></div></aside></div>';
  }
  function carregaFilaDia(f) {
    if (filaDiaCarregando) return;
    filaDiaCarregando = true;
    api({ f: 'fila', fila: f }).then(function (d) { d.t = Date.now(); filaDia = d; }).catch(function () { /* tenta na proxima volta */ })
      .then(function () { filaDiaCarregando = false; if (abaAtual === 'filas') desenhaAoVivo(); });
  }
  function itemFila(d, f) {
    var eq = equipeFila(d, f), exc = excedidas(f).length;
    return '<button type="button" class="fd-item' + (f.fila === filaSel ? ' sel' : '') + (exc ? ' alerta' : '') + '" data-sel-fila="' + esc(f.fila) + '"' +
      (f.fila === filaSel ? ' aria-current="true"' : '') + '><span class="fd-i-nome">' + esc(f.nome) +
      (f.esperando ? '<span class="fd-i-esp' + (exc ? ' ruim' : '') + '">' + f.esperando + ' aguardando</span>' : '') + '</span>' +
      '<span class="fd-i-ag"><b>' + eq.livres + '</b> livres · <b>' + eq.online.length + '</b> online · <b>' + eq.offline.length + '</b> offline</span>' +
      '<span class="fd-i-dia">' + n(f.atendidas) + ' atendidas · ' + n(f.abandonadas) + ' abandonos hoje</span></button>';
  }
  function linhaAtendente(f, a, off) {
    var porFila = a.atendidas_fila || {}, qtd = porFila[f.fila] || 0;
    var ag = filaDia && filaDia.fila === f.fila ? filaDia.atendentes.filter(function (x) { return x.atendente === a.nome; })[0] : null;
    var agora = off ? '' : a.com ? 'com ' + esc(a.com) + ' · ' + dur(a.duracao) : (a.estado === 'livre' && a.ultima_ha ? 'livre há ' + dur(a.ultima_ha) : '');
    return { a: a, off: off, qtd: qtd, conv: ag ? ag.conversa_media : null, agora: agora };
  }
  // ============================================================ Ao vivo > Ramais: situacao de cada ramal (desenhado por supervisor.js em #sv-ramais)
  // situacoes marcadas (varias ao mesmo tempo); nenhuma marcada = todos
  var rmSel = (localStorage.getItem('painel-ramais-filtro') || '').split(',').filter(function (k) { return k === 'uso' || k === 'livre' || k === 'offline'; });
  var rmFila = '', rmBusca = '', rmLim = { at: 5, cr: 30 };
  // alerta do cartao: 'at' (laranja) = livre sem ligacao ha rmLim.at min; 'cr' (vermelho piscando) = em ligacao ha rmLim.cr min
  function rmOcio(r) {
    if (r.estado === 'livre') return r.livre_ha != null && r.livre_ha >= rmLim.at * 60 ? 'at' : '';
    if (r.estado === 'em ligação') return r.duracao >= rmLim.cr * 60 ? 'cr' : '';
    return '';
  }
  function rmMarcaBotoes() {
    $$('[data-rm-f]').forEach(function (o) {
      var k = o.getAttribute('data-rm-f');
      o.setAttribute('aria-pressed', (k === 'todos' ? !rmSel.length : rmSel.indexOf(k) >= 0) ? 'true' : 'false');
    });
  }
  var RM_ORDEM = { 'em ligação': 0, 'tocando': 1, 'chamando': 2, 'livre': 3, 'pausa': 4, 'sem resposta': 5, 'offline': 6 };
  var RM_NIVEL = { 'em ligação': 'azul', 'tocando': 'alerta', 'chamando': 'alerta', 'livre': 'ok', 'pausa': 'serio', 'sem resposta': 'critico', 'offline': 'neutro' };
  var RM_GRUPO = { 'em ligação': 'uso', 'tocando': 'uso', 'chamando': 'uso', 'livre': 'livre', 'pausa': 'livre', 'sem resposta': 'offline', 'offline': 'offline' };
  var RM_FILTROS = [['todos', 'Todos'], ['uso', 'Em uso'], ['livre', 'Livres'], ['offline', 'Offline']];
  function esqueletoRamais() {
    return '<div class="rm-tela"><div class="fd-cab"><div><h2>Ramais</h2><div id="rm-status"></div></div></div>' +
      '<div class="fd-kpis" id="rm-kpis"></div>' +
      '<div class="filtros an-filtros rm-filtros"><label>Buscar <input type="search" id="rm-busca" value="' + esc(rmBusca) + '" placeholder="ramal ou nome" autocomplete="off"></label>' +
      '<label>Fila <select id="rm-fila"></select></label>' +
      '<div class="rm-botoes" role="group" aria-label="Situação (marque uma ou mais)" title="Marque uma ou mais situações para ver juntas">' + RM_FILTROS.map(function (f) {
        return '<button type="button" data-rm-f="' + f[0] + '" aria-pressed="' + (f[0] === 'todos' ? !rmSel.length : rmSel.indexOf(f[0]) >= 0) + '">' + f[1] + ' <span class="rm-n" data-rm-n="' + f[0] + '"></span></button>';
      }).join('') + '</div></div>' +
      '<div id="rm-grade" class="rm-grade"></div></div>';
  }
  function cartaoRamal(r) {
    var g = RM_GRUPO[r.estado], linha;
    if (r.estado === 'em ligação' || r.estado === 'chamando' || r.estado === 'tocando') {
      var rec = r.sentido === 'recebida', interna = /^\d{2,6}$/.test(r.com);
      var sent = r.sentido ? '<span class="lig-sent ' + (rec ? 'e' : 's') + '">' + (rec ? '↙ Recebida' : '↗ Efetuada') + '</span> ' : '';
      linha = sent + (r.com ? (r.estado === 'tocando' ? 'de ' : 'com ') + '<b>' + esc(r.com) + '</b>' : '') + ' · ' + dur(r.duracao) +
        (rec && r.via_fila ? '<div class="mudo">veio da fila ' + esc(r.via_fila) + '</div>' : interna ? '<div class="mudo">entre ramais</div>' : '');
    } else if (g === 'offline') {
      linha = '<span class="mudo">' + (r.estado === 'sem resposta' ? 'registrado, mas o telefone não responde' : 'telefone não registrado') + '</span>';
    } else if (r.estado === 'livre' && r.livre_ha != null) {
      linha = '<b>livre há ' + dur(r.livre_ha) + '</b> <span class="mudo">· ' + (r.livre_base === 'ligacao' ? 'desde a última ligação' : 'sem ligação hoje (contando desde ' + esc(r.livre_base) + ')') + '</span>';
    } else {
      linha = '<span class="mudo">' + (r.ultima ? 'última ligação às ' + hora(r.ultima) : 'nenhuma ligação externa hoje') + '</span>';
    }
    var oc = rmOcio(r), nivel = oc === 'cr' ? 'critico' : oc === 'at' ? 'serio' : (RM_NIVEL[r.estado] || 'neutro');
    var dica = (r.ip ? 'IP ' + r.ip : 'sem IP registrado') + (r.latencia != null ? ' · ' + r.latencia + ' ms' : '');
    var esc1 = ESCUTA && r.estado === 'em ligação' && r.com ? '<button class="btn peq btn-escuta" type="button" data-escutar="' + esc(r.ramal) +
      '" data-nome="' + esc(r.nome || r.ramal) + '" data-com="' + esc(r.com) + '" title="Ouvir esta ligação no seu ramal">🎧 Escutar</button>' : '';
    return '<div class="rm rm-' + g + ' rm-n-' + nivel + (oc ? ' rm-ocio-' + oc : '') + '" title="' + esc(dica) + '">' +
      '<div class="rm-l1"><span class="rm-num">' + esc(r.ramal) + '</span>' + estado(nivel, r.estado) + '</div>' +
      '<div class="rm-nome">' + (r.nome ? esc(r.nome) : '<span class="mudo">sem nome</span>') + '</div>' +
      '<div class="rm-agora">' + linha + '</div>' +
      '<div class="rm-rod"><span title="Ligações externas de hoje: recebidas = atendidas pelo ramal + transferidas para ele. As entre ramais não contam. O histórico chega com até 1 min de atraso.">hoje: <b>' + n(r.rec_hoje) + '</b> recebidas · <b>' + n(r.efe_hoje) + '</b> efetuadas</span>' +
      (esc1 || (g !== 'offline' && r.ip) ? '<span class="rm-acoes">' + esc1 + (g !== 'offline' && r.ip ? botaoTela(r.ramal, r.nome) : '') + '</span>' : '') + '</div>' +
      (r.filas.length ? '<div class="rm-filas">' + r.filas.map(function (f) { return '<span class="etiqueta">' + esc(f) + '</span>'; }).join('') + '</div>' : '') +
      '</div>';
  }
  function desenhaRamais(d) {
    var sec = $('#sv-ramais');
    if (!sec) return;
    var lista = d.ramais_lista || [];
    if (d.limites) rmLim = { at: +d.limites.ramal_livre_atencao_min || 5, cr: +d.limites.ramal_falando_critico_min || 30 };
    if (!$('.rm-tela', sec)) sec.innerHTML = esqueletoRamais();
    var ocAt = 0, ocCr = 0;
    lista.forEach(function (r) { var o = rmOcio(r); if (o === 'at') ocAt++; else if (o === 'cr') ocCr++; });
    var cont = { todos: lista.length, uso: 0, livre: 0, offline: 0 }, rec = 0, efe = 0, toc = 0, filas = {};
    lista.forEach(function (r) {
      cont[RM_GRUPO[r.estado]]++;
      if (r.estado === 'em ligação') { if (r.sentido === 'recebida') rec++; else if (r.sentido === 'efetuada') efe++; }
      if (r.estado === 'tocando' || r.estado === 'chamando') toc++;
      r.filas.forEach(function (f) { filas[f] = true; });
    });
    var emLig = lista.filter(function (r) { return r.estado === 'em ligação'; }).length;
    $('#rm-status').innerHTML = (d.erro ? estado('critico', 'Sem conexão com o Asterisk: ' + d.erro) + ' ' : '') +
      '<span class="mudo">' + (falhaVivo ? 'falha ao atualizar · ' : '') + 'atualizado às ' + esc(d.ts.substr(11, 8)) + ' · a cada 3 s</span>';
    $('#rm-kpis').innerHTML =
      kpi('Em ligação', emLig, rec + ' recebidas · ' + efe + ' efetuadas' + (ocCr ? ' · <b>' + ocCr + ' há mais de ' + rmLim.cr + ' min</b>' : ''), ocCr ? 'ruim' : '') +
      kpi('Tocando / chamando', toc, toc ? 'ainda não atendidas' : 'nenhuma agora') +
      kpi('Livres', cont.livre, ocAt ? ocAt + ' sem ligação há mais de ' + rmLim.at + ' min' : 'telefone registrado e sem ligação', ocAt ? 'atencao' : '') +
      kpi('Offline', cont.offline, 'de ' + cont.todos + ' ramais cadastrados', cont.offline > cont.todos / 2 ? 'atencao' : '');
    var sel = $('#rm-fila'), nomes = Object.keys(filas).sort();
    var ops = '<option value="">Todas</option>' + nomes.map(function (f) { return '<option' + (f === rmFila ? ' selected' : '') + '>' + esc(f) + '</option>'; }).join('') +
      '<option value="-"' + (rmFila === '-' ? ' selected' : '') + '>Sem fila</option>';
    if (sel.dataset.ops !== ops) { sel.innerHTML = ops; sel.dataset.ops = ops; }
    Object.keys(cont).forEach(function (k) { var e = $('[data-rm-n="' + k + '"]', sec); if (e) e.textContent = cont[k]; });
    var b = rmBusca.toLowerCase();
    var vis = lista.filter(function (r) {
      if (rmSel.length && rmSel.indexOf(RM_GRUPO[r.estado]) < 0) return false;
      if (rmFila === '-' ? r.filas.length : rmFila && r.filas.indexOf(rmFila) < 0) return false;
      return !b || r.ramal.indexOf(b) >= 0 || (r.nome || '').toLowerCase().indexOf(b) >= 0;
    }).sort(function (x, y) {
      return (RM_ORDEM[x.estado] - RM_ORDEM[y.estado]) || (+x.ramal - +y.ramal);
    });
    $('#rm-grade').innerHTML = vis.length ? vis.map(cartaoRamal).join('') : '<p class="vazio">Nenhum ramal com esse filtro.</p>';
  }
  // os filtros ficam dentro de #sv-ramais, que o supervisor.js recria: eventos no documento
  {
    document.addEventListener('click', function (e) {
      var bt = e.target.closest ? e.target.closest('#sv-ramais [data-rm-f]') : null;
      if (!bt) return;
      var k = bt.getAttribute('data-rm-f'), i = rmSel.indexOf(k);
      if (k === 'todos') rmSel = [];
      else if (i >= 0) rmSel.splice(i, 1);
      else rmSel.push(k);
      if (rmSel.length === 3) rmSel = [];  // as tres marcadas = todos
      localStorage.setItem('painel-ramais-filtro', rmSel.join(','));
      rmMarcaBotoes();
      if (ultimoVivo) desenhaRamais(ultimoVivo);
    });
    document.addEventListener('input', function (e) {
      if (e.target.id === 'rm-busca') rmBusca = e.target.value.trim();
      else if (e.target.id === 'rm-fila') rmFila = e.target.value;
      else return;
      if (ultimoVivo) desenhaRamais(ultimoVivo);
    });
  }

  function desenhaFilas(d) {
    var sec = $('#aba-filas');
    // a fila interna "default" do Asterisk (sem nome no FreePBX e sem membros) nao aparece
    var filas = d.filas.filter(function (f) { return f.nome !== f.fila || f.membros > 0 || f.esperando > 0; })
      .sort(function (x, y) { return x.nome.localeCompare(y.nome); });
    if (!filas.length) { sec.innerHTML = '<p class="vazio">Nenhuma fila disponível para o seu usuário.</p>'; return; }
    if (!filas.some(function (f) { return f.fila === filaSel; })) filaSel = filas[0].fila;
    var f = filas.filter(function (x) { return x.fila === filaSel; })[0], lista = filas.length > 1;
    var raiz = $('.fd', sec);
    if (!raiz || raiz.dataset.fila !== filaSel || !!$('.fd-lista', raiz) !== lista) {
      sec.innerHTML = esqueletoFila(lista);
      filaDiaDesenhado = null;
    }
    if (!filaDia || filaDia.fila !== filaSel || Date.now() - filaDia.t > 30000) carregaFilaDia(filaSel);
    var dia = filaDia && filaDia.fila === filaSel ? filaDia : null;
    var eq = equipeFila(d, f), lim = limiteFila(String(f.fila)), exc = excedidas(f);
    $('#fd-lim-txt').textContent = 'Alerta: espera acima de ' + dur(lim) + ' (Limites e metas)';

    if (lista) {
      $('#fd-itens').innerHTML = filas.map(function (x) { return itemFila(d, x); }).join('');
      $('#fd-rodape').innerHTML = '<div class="sv-atu">' + estado(falhaVivo ? 'critico' : d.erro ? 'alerta' : 'ok', falhaVivo ? 'Falha ao atualizar' : 'Atualização em') +
        '<b>' + esc(d.ts.substr(11, 8)) + '</b></div><div class="mudo">atualiza a cada 3 s</div>';
    }
    $('#fd-nome').textContent = f.nome;
    $('#fd-status').innerHTML = (d.erro ? estado('critico', 'Sem conexão com o Asterisk: ' + esc(d.erro)) + ' ' : '') +
      estado(!f.esperando ? 'ok' : (exc.length ? 'critico' : 'alerta'), f.esperando ? f.esperando + ' aguardando agora' : 'ninguém aguardando') +
      ' <span class="mudo">fila ' + esc(f.fila) + '</span>';
    $('#fd-banner').innerHTML = exc.length ? '<div class="fd-alerta" role="alert"><b>⚠ ' + exc.length + (exc.length === 1 ? ' chamada aguardando' : ' chamadas aguardando') +
      ' há mais de ' + dur(lim) + '</b> · maior espera ' + dur(f.maior_espera) + (eq.livres ? '' : ' · nenhum atendente livre') + '</div>' : '';

    var r = dia ? dia.resumo : null, at = r ? +r.atendidas : f.atendidas;
    $('#fd-kpis').innerHTML =
      kpi('Aguardando agora', f.esperando, f.esperando ? 'maior espera ' + dur(f.maior_espera) : 'ninguém na fila', exc.length ? 'ruim' : '') +
      '<div class="kpi kpi-tri"><span class="r">Atendentes</span><div class="tri">' +
        '<div><b>' + eq.livres + '</b><span>livres</span></div><div><b>' + eq.online.length + '</b><span>online</span></div>' +
        '<div><b>' + eq.offline.length + '</b><span>offline</span></div></div><span class="d">' + eq.conversa + ' em conversa · ' + eq.pausa + ' em pausa</span></div>' +
      kpi('Atendidas hoje', n(f.atendidas), r ? 'taxa de atendimento ' + pct(r.atendidas, +r.total - +r.aband_curtos) + ' · conversa média ' + dur(r.conversa_media) : '', '', f.atendidas && D('entrada', 'Atendidas hoje · ' + f.nome, { fila: f.fila, desfecho: 'ATENDIDA' }, { hoje: 1 })) +
      kpi('Abandonos hoje', n(f.abandonadas), r && +r.total ? pct(f.abandonadas, +r.total) + ' das recebidas' : '', f.abandonadas ? 'atencao' : '',
        f.abandonadas && D('entrada', 'Abandonos hoje · ' + f.nome, { fila: f.fila, desfecho: 'ABANDONO' }, { hoje: 1 })) +
      kpi('Espera média hoje', r ? dur(r.espera_media) : '—', r && r.espera_max != null ? 'maior ' + dur(r.espera_max) : '') +
      kpi('Nível de serviço hoje', r && +r.total - +r.aband_curtos > 0 ? pct(r.no_sla, +r.total - +r.aband_curtos) : '—',
        'atendidas em até ' + (dia ? dia.sla_segundos : '') + ' s ÷ elegíveis');

    $('#fd-esp-sub').textContent = f.esperando ? f.esperando + ' · alerta acima de ' + dur(lim) : '';
    $('#fd-espera').innerHTML = f.chamadas.length ? '<div class="chamadas">' + f.chamadas.map(function (c) {
      var x = c.espera >= lim;
      return '<div class="chamada c-espera' + (x ? ' excedida' : '') + '">' + ICONE_FONE + '<div><div class="l1">' + esc(c.numero) +
        (x ? '<span class="dir">acima de ' + dur(lim) + '</span>' : '') + '</div><div class="l2">posição ' + c.posicao +
        (c.nome ? ' · ' + esc(c.nome) : '') + '</div></div><div class="tempo">' + dur(c.espera) + '</div></div>';
    }).join('') + '</div>' : '<p class="vazio" style="padding:14px 16px">Ninguém aguardando agora.</p>';

    var linhas = eq.online.map(function (a) { return linhaAtendente(f, a, false); }).concat(eq.offline.map(function (a) { return linhaAtendente(f, a, true); }));
    $('#fd-ag-sub').textContent = eq.livres + ' livres · ' + eq.online.length + ' online · ' + eq.offline.length + ' offline';
    $('#fd-agentes').innerHTML = tabela([
      { t: 'Atendente', v: function (l) { return '<span class="ag-nm"><span class="ini" aria-hidden="true">' + esc(iniciais(l.a.nome)) + '</span><span>' + esc(l.a.nome) + ' <small class="mudo">' + esc(l.a.ramal) + '</small></span></span>'; } },
      { t: 'Situação', v: function (l) { return l.off ? estado('neutro', 'offline') : estado(NIVEL_AG[l.a.estado] || 'neutro', l.a.estado); } },
      { t: 'Agora', v: function (l) { return '<span class="mudo">' + l.agora + '</span>'; } },
      { t: 'Ligação', v: function (l) {
        if (l.off || !l.a.com || !l.a.sentido) return '';
        var rec = l.a.sentido === 'recebida', interna = /^\d{2,6}$/.test(l.a.com) || l.a.com === 'chamada interna';
        var det = rec && l.a.via_fila ? 'pela fila ' + esc(l.a.via_fila) : (interna ? 'entre ramais' : '');
        return '<span class="lig-sent ' + (rec ? 'e' : 's') + '" title="' + (rec ? 'O atendente recebeu esta ligação' : 'O atendente fez esta ligação') + '">' +
          (rec ? '↙ Recebida' : '↗ Efetuada') + '</span>' + (det ? ' <small class="mudo">' + det + '</small>' : '');
      } },
      { t: 'Atendidas hoje', n: 1, v: function (l) { return lk(n(l.qtd), l.qtd && D('entrada', 'Atendidas hoje · ' + l.a.nome, { fila: f.fila, atendente: l.a.nome, desfecho: 'ATENDIDA' }, { hoje: 1 })); } },
      { t: 'Conversa média', n: 1, v: function (l) { return l.conv != null ? dur(l.conv) : '<span class="mudo">—</span>'; } }
    ].concat(ESCUTA ? [{ t: 'Escuta / tela', v: function (l) {
      return '<span class="rm-acoes">' + (!l.off && l.a.com && l.a.estado === 'em conversa' ? '<button class="btn peq btn-escuta" type="button" data-escutar="' + esc(l.a.ramal) +
        '" data-nome="' + esc(l.a.nome) + '" data-com="' + esc(l.a.com) + '" title="Ouvir esta ligação no seu ramal">🎧 Escutar</button>' : '') +
        (!l.off ? botaoTela(l.a.ramal, l.a.nome) : '') + '</span>';
    } }] : []), linhas, 'Nenhum atendente nesta fila.', function (l) { return l.off ? 'mudo' : ''; });

    // alertas de todas as filas que o usuario ve (cada fila com o seu limite)
    var alertas = [], chaves = {};
    filas.forEach(function (x) {
      var ex = excedidas(x), ev = equipeFila(d, x);
      ex.forEach(function (c) {
        chaves[x.fila + '|' + c.numero] = true;
        alertas.push('<div class="ev ruim"><span class="ic" aria-hidden="true">⚠</span><div><b>' + esc(c.numero) + '</b> aguardando há ' + dur(c.espera) +
          '<div class="t">' + esc(x.nome) + ' · limite ' + dur(lim) + '</div></div></div>');
      });
      if (x.esperando && !ev.livres) alertas.push('<div class="ev atencao"><span class="ic" aria-hidden="true">!</span><div>Nenhum atendente livre e ' +
        x.esperando + ' aguardando<div class="t">' + esc(x.nome) + ' · ' + ev.online.length + ' online</div></div></div>');
    });
    $('#fd-alertas').innerHTML = alertas.join('') || '<p class="vazio">Nenhuma chamada acima do limite.</p>';
    var novas = Object.keys(chaves).filter(function (k) { return !alertasAntes[k]; });
    if (novas.length && somAlerta) bip();
    alertasAntes = chaves;
    var nAl = Object.keys(chaves).length;
    document.title = (nAl ? '(' + nAl + ') ' : '') + TITULO;

    // partes do dia: so redesenha quando chegam dados novos (evita piscar o grafico a cada 3 s)
    if (dia && filaDiaDesenhado !== dia.t) {
      filaDiaDesenhado = dia.t;
      $('#fd-graf').innerHTML = grafEmpilhado(dia.serie.map(function (s) { return { k: s.k, a: s.atendidas, b: s.perdidas }; }), 'hora', 'Atendidas', 'Não atendidas',
        function (s, tit) { return D('entrada', f.nome + ' · ' + tit, { fila: f.fila, k: s.k }, { hoje: 1 }); });
      $('#fd-ativ').innerHTML = dia.ultimas.length ? dia.ultimas.map(function (u) {
        var ok = u.desfecho === 'ATENDIDA';
        var txt = ok ? 'Atendida por ' + esc(u.atendente || '—') + ' após ' + dur(u.espera) : esc(DESFECHO[u.desfecho] || u.desfecho) + (+u.espera ? ' após ' + dur(u.espera) : '');
        return '<div class="ev ' + (ok ? 'ok' : 'ruim') + '"><span class="ic" aria-hidden="true">' + (ok ? '✓' : '✕') + '</span><div><b>' + esc(u.origem) + '</b> · ' + txt +
          '<div class="t">' + hora(u.inicio) + (ok && +u.conversa ? ' · conversa ' + dur(u.conversa) : '') + '</div></div></div>';
      }).join('') : '<p class="vazio">Nenhuma chamada hoje nesta fila.</p>';
    }
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('[data-sel-fila]') : null;
    if (!b) return;
    filaSel = b.getAttribute('data-sel-fila'); localStorage.setItem('painel-fila-sel', filaSel);
    desenhaAoVivo();
  });
  document.addEventListener('change', function (e) {
    if (!e.target) return;
    if (e.target.id === 'fd-som') {
      somAlerta = e.target.checked; localStorage.setItem('painel-alerta-som', somAlerta ? '1' : '0');
      if (somAlerta) bip(); // libera o audio no navegador e mostra como soa
    }
  });
  document.addEventListener('click', function (e) {
    var tr = e.target.closest ? e.target.closest('[data-ir-fila]') : null;
    if (!tr || e.target.closest('[data-det]') || !$('#aba-filas')) return;
    filaSel = tr.getAttribute('data-ir-fila'); localStorage.setItem('painel-fila-sel', filaSel);
    mostraAba('filas');
  });

  // indicadores: os "de agora" abrem a gaveta; os "do dia" levam ao detalhe na aba
  document.addEventListener('click', function (e) {
    var t = e.target.closest ? e.target.closest('.tile[data-acao]') : null;
    if (!t) return;
    var a = t.dataset.acao;
    if (a === 'espera' || a === 'livres' || a === 'ativas') { abreGaveta(a); return; }
    var alvo = (a === 'recebidas' || a === 'naoatend') ? 'entrada' : 'saida';
    if (!$('#aba-' + alvo)) { // sem a aba, abre a lista de hoje na gaveta
      abreDetalhe(a === 'naoatend' ? D('entrada', 'Não atendidas hoje', { perdidas: '1' }, { hoje: 1 }) : D('entrada', 'Recebidas hoje', {}, { hoje: 1 }));
      return;
    }
    definePeriodo(alvo, 'hoje');
    mostraAba(alvo, (a === 'naoatend' || a === 'naocompl') ? 'lista-' + alvo : 'topo');
  });

  // ============================================================ periodo (entrantes / saidas)
  function intervalo(p) {
    var h = new Date(), d = new Date(h);
    if (p === 'ontem') { d.setDate(d.getDate() - 1); return [iso(d), iso(d)]; }
    if (p === '7d') { d.setDate(d.getDate() - 6); return [iso(d), iso(h)]; }
    if (p === 'mes') { d.setDate(1); return [iso(d), iso(h)]; }
    if (p === 'mesant') return [iso(new Date(h.getFullYear(), h.getMonth() - 1, 1)), iso(new Date(h.getFullYear(), h.getMonth(), 0))];
    return [iso(h), iso(h)];
  }
  function definePeriodo(alvo, p) {
    var f = $('.filtros[data-alvo="' + alvo + '"]'), x = intervalo(p);
    estadoPeriodo[alvo].p = p;
    $('.de', f).value = x[0]; $('.ate', f).value = x[1];
    $$('button[data-p]', f).forEach(function (o) { o.setAttribute('aria-pressed', o.dataset.p === p ? 'true' : 'false'); });
  }
  $$('.filtros').forEach(function (f) {
    var alvo = f.dataset.alvo, st = estadoPeriodo[alvo], r = intervalo('hoje');
    f.innerHTML = [['hoje', 'Hoje'], ['ontem', 'Ontem'], ['7d', '7 dias'], ['mes', 'Este mês'], ['mesant', 'Mês passado']].map(function (o) {
      return '<button data-p="' + o[0] + '" aria-pressed="' + (o[0] === st.p) + '">' + o[1] + '</button>';
    }).join('') + '<span class="mudo per-ou">ou escolha as datas</span><input type="date" class="de" value="' + r[0] + '" aria-label="De">' +
      '<input type="date" class="ate" value="' + r[1] + '" aria-label="Até"><button class="aplicar">Aplicar</button>' +
      '<span class="direita"><button class="csv">Exportar CSV</button></span>';
    $$('button[data-p]', f).forEach(function (b) {
      b.addEventListener('click', function () { definePeriodo(alvo, b.dataset.p); carregaPeriodo(alvo); });
    });
    $('.aplicar', f).addEventListener('click', function () {
      st.p = 'custom';
      $$('button[data-p]', f).forEach(function (o) { o.setAttribute('aria-pressed', 'false'); });
      carregaPeriodo(alvo);
    });
    $('.csv', f).addEventListener('click', function () {
      location.href = 'api.php?f=csv&tipo=' + alvo + '&de=' + $('.de', f).value + '&ate=' + $('.ate', f).value;
    });
  });

  function carregaPeriodo(alvo, rolarPara) {
    var f = $('.filtros[data-alvo="' + alvo + '"]'), corpo = $('#' + alvo + '-corpo');
    estadoPeriodo[alvo].carregado = true;
    estadoPeriodo[alvo].de = $('.de', f).value; estadoPeriodo[alvo].ate = $('.ate', f).value;
    if (estadoPeriodo[alvo].ate < estadoPeriodo[alvo].de) { var tt = estadoPeriodo[alvo].de; estadoPeriodo[alvo].de = estadoPeriodo[alvo].ate; estadoPeriodo[alvo].ate = tt; }
    corpo.innerHTML = '<p class="vazio">Carregando…</p>';
    api({ f: alvo, de: $('.de', f).value, ate: $('.ate', f).value }).then(function (d) {
      corpo.innerHTML = alvo === 'entrada' ? desenhaEntrada(d) : desenhaSaida(d);
      if (rolarPara === 'topo') scrollTo(0, 0);
      else if (rolarPara && $('#' + rolarPara)) $('#' + rolarPara).scrollIntoView({ behavior: 'smooth', block: 'start' });
    }).catch(function (e) { corpo.innerHTML = '<div class="aviso">Falha ao carregar: ' + esc(e.message) + '</div>'; });
  }

  // ---------- listas com filtro (filtragem no navegador, sobre o periodo carregado)
  var listas = {};
  function soDigitos(s) { return String(s || '').replace(/\D/g, ''); }
  function listaFiltravel(id, titulo, cols, linhas, vazio, classeLinha, filtros) {
    listas[id] = { cols: cols, linhas: linhas, vazio: vazio, classeLinha: classeLinha, filtros: filtros };
    var barra = '<div class="filtro-lista" data-lista="' + id + '">' + filtros.map(function (f) {
      if (f.tipo === 'texto') return '<label>' + esc(f.rot) + '<input type="search" data-campo="' + f.campo + '" placeholder="' + esc(f.ph || '') + '"></label>';
      var cont = {};
      linhas.forEach(function (l) { var v = f.valor(l); if (v !== '' && v != null) cont[v] = (cont[v] || 0) + 1; });
      var ops = Object.keys(cont).sort(function (a, b) { return cont[b] - cont[a] || String(a).localeCompare(b); });
      return '<label>' + esc(f.rot) + '<select data-campo="' + f.campo + '"><option value="">Todos</option>' + ops.map(function (v) {
        return '<option value="' + esc(v) + '">' + esc(f.rotulo ? f.rotulo(v, linhas) : v) + ' (' + cont[v] + ')</option>';
      }).join('') + '</select></label>';
    }).join('') + '<button class="btn peq" type="button" data-limpar>Limpar</button><span class="cont" id="' + id + '-cont"></span></div>';
    return cartao(titulo, barra + '<div class="rolagem" id="' + id + '-tab">' + tabela(cols, linhas, vazio, classeLinha) + '</div>',
      { semPad: true, id: id, sub: n(linhas.length) + ' no período' });
  }
  function aplicaFiltro(id) {
    var L = listas[id], caixa = $('.filtro-lista[data-lista="' + id + '"]');
    if (!L || !caixa) return;
    var ativos = L.filtros.map(function (f) { return { f: f, v: $('[data-campo="' + f.campo + '"]', caixa).value.trim() }; }).filter(function (x) { return x.v !== ''; });
    var rows = L.linhas.filter(function (l) {
      return ativos.every(function (x) {
        if (x.f.tipo !== 'texto') return String(x.f.valor(l)) === x.v;
        var alvo = x.f.valor(l), dv = soDigitos(x.v);
        return dv ? soDigitos(alvo).indexOf(dv) >= 0 : String(alvo).toLowerCase().indexOf(x.v.toLowerCase()) >= 0;
      });
    });
    $('#' + id + '-tab').innerHTML = tabela(L.cols, rows, ativos.length ? 'Nenhuma chamada com esses filtros.' : L.vazio, L.classeLinha);
    $('#' + id + '-cont').textContent = ativos.length ? n(rows.length) + ' de ' + n(L.linhas.length) : '';
  }
  ['input', 'change'].forEach(function (ev) {
    document.addEventListener(ev, function (e) {
      var c = e.target.closest ? e.target.closest('.filtro-lista') : null;
      if (c) aplicaFiltro(c.dataset.lista);
    });
  });
  document.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('.filtro-lista [data-limpar]') : null;
    if (!b) return;
    var c = b.closest('.filtro-lista');
    $$('input, select', c).forEach(function (i) { i.value = ''; });
    aplicaFiltro(c.dataset.lista);
  });

  function desenhaEntrada(d) {
    var tot = 0, c = {};
    d.resumo.forEach(function (r) { c[r.desfecho] = +r.n; tot += +r.n; });
    var at = c.ATENDIDA || 0, perd = tot - at;
    var h = '<div class="tiles">' +
      tileDet('Recebidas', n(tot), 'chamadas de clientes', '', D('entrada', 'Recebidas', {})) +
      tileDet('Atendidas', n(at), pct(at, tot) + ' das recebidas', '', D('entrada', 'Atendidas', { desfecho: 'ATENDIDA' })) +
      tileDet('Não atendidas', n(perd), pct(perd, tot) + ' das recebidas', perd ? 'ruim' : '', D('entrada', 'Não atendidas', { perdidas: '1' })) +
      tileDet('Abandonou na fila', n(c.ABANDONO || 0), pct(c.ABANDONO || 0, tot) + ' das recebidas', '', D('entrada', 'Abandonou na fila', { desfecho: 'ABANDONO' })) +
      (RESTRITO ?
        tileDet('Tempo de fila esgotado', n(c.TIMEOUT || 0), pct(c.TIMEOUT || 0, tot) + ' das recebidas', '', D('entrada', 'Tempo de fila esgotado', { desfecho: 'TIMEOUT' })) +
        tileDet('Fila sem atendente', n(c.SEM_ATENDENTE || 0), pct(c.SEM_ATENDENTE || 0, tot) + ' das recebidas', '', D('entrada', 'Fila sem atendente', { desfecho: 'SEM_ATENDENTE' })) :
        tileDet('Desligou na URA', n(c.URA || 0), pct(c.URA || 0, tot) + ' das recebidas', '', D('entrada', 'Desligou na URA', { desfecho: 'URA' })) +
        tileDet('Fora do horário', n(c.FORA_HORARIO || 0), pct(c.FORA_HORARIO || 0, tot) + ' das recebidas', '', D('entrada', 'Fora do horário', { desfecho: 'FORA_HORARIO' }))) +
      tileEstatico('Espera média', dur(d.espera.media), 'mediana ' + dur(d.espera.mediana) + ' · 90% em até ' + dur(d.espera.p90)) +
      '</div>';
    var serie = d.serie.map(function (s) { return { k: s.k, a: s.atendidas, b: s.perdidas }; });
    var motivos = d.detalhes.map(function (m) {
      return { rot: m.detalhe, tag: DESFECHO[m.desfecho], n: +m.n, det: D('entrada', m.detalhe, { desfecho: m.desfecho, detalhe: m.detalhe }, { sub: DESFECHO[m.desfecho] }) };
    });
    h += '<div class="grade g2 secao">' + cartao('Recebidas por ' + d.serie_tipo, grafEmpilhado(serie, d.serie_tipo, 'Atendidas', 'Não atendidas', function (s, tit) {
      return D('entrada', 'Recebidas · ' + tit, { k: s.k });
    })) +
      cartao('Motivos das não atendidas', barrasH(motivos, perd)) + '</div>';
    h += '<div class="grade g2 secao">' + cartao('Filas', tabela([
      { t: 'Fila', v: function (r) { return esc(r.nome || r.fila); } },
      { t: 'Recebidas', n: 1, v: function (r) { return lk(n(r.total), D('entrada', 'Recebidas · ' + (r.nome || r.fila), { fila: r.fila })); } },
      { t: 'Atendidas', n: 1, v: function (r) { return lk(n(r.atendidas), +r.atendidas && D('entrada', 'Atendidas · ' + (r.nome || r.fila), { fila: r.fila, desfecho: 'ATENDIDA' })) + ' <span class="mudo">' + pct(r.atendidas, r.total) + '</span>'; } },
      { t: 'Abandonos', n: 1, v: function (r) { return lk(n(r.abandonos), +r.abandonos && D('entrada', 'Abandonos · ' + (r.nome || r.fila), { fila: r.fila, desfecho: 'ABANDONO' })); } },
      { t: 'Espera média', n: 1, v: function (r) { return dur(r.espera_media); } },
      { t: 'Nível de serviço (até ' + d.sla_segundos + ' s)', n: 1, v: function (r) { return pct(r.no_sla, +r.total - +r.aband_curtos); } }
    ], d.filas), { semPad: true }) + cartao('Atendentes', '<div class="rolagem">' + tabela([
      { t: 'Atendente', v: function (r) { return esc(r.atendente); } },
      { t: 'Atendidas', n: 1, v: function (r) { return lk(n(r.atendidas), D('entrada', 'Atendidas por ' + r.atendente, { atendente: r.atendente, desfecho: 'ATENDIDA' })); } },
      { t: 'Conversa média', n: 1, v: function (r) { return dur(r.conversa_media); } },
      { t: 'Espera média', n: 1, v: function (r) { return dur(r.espera_media); } }
    ], d.atendentes) + '</div>', { semPad: true }) + '</div>';
    h += '<div class="secao">' + listaFiltravel('lista-entrada', 'Chamadas não atendidas', [
      { t: 'Hora', v: function (r) { return dataHora(r.inicio); } },
      { t: 'Número', v: function (r) { return esc(r.origem); } },
      { t: 'Motivo', v: function (r) { return esc(DESFECHO[r.desfecho] || r.desfecho); } },
      { t: 'Detalhe', v: function (r) { return '<span class="mudo">' + esc(r.detalhe) + '</span>'; } },
      { t: 'Fila', v: function (r) { return esc(r.fila_nome); } },
      { t: 'Tronco', v: function (r) { return '<span class="mudo">' + esc(r.tronco) + '</span>'; } },
      { t: 'Retorno', v: retorno }
    ], d.lista, 'Nenhuma chamada não atendida no período.', function (r) {
      return !r.retorno_em && !r.atendido_depois_em && r.desfecho !== 'FORA_HORARIO' ? 'realce' : '';
    }, [
      { tipo: 'texto', campo: 'numero', rot: 'Número', ph: 'parte do número', valor: function (r) { return r.origem; } },
      { tipo: 'lista', campo: 'motivo', rot: 'Motivo', valor: function (r) { return r.desfecho; }, rotulo: function (v) { return DESFECHO[v] || v; } },
      { tipo: 'lista', campo: 'retorno', rot: 'Retorno', valor: situacaoRetorno }
    ]) + '</div>';
    return h;
  }
  function situacaoRetorno(r) {
    if (r.retorno_em) return 'retornado';
    if (r.atendido_depois_em) return 'cliente ligou de novo e foi atendido';
    if (r.tentativa_em) return 'tentativa sem sucesso';
    if (!r.origem || r.origem === 'unknown' || r.origem === 'anonymous') return 'número oculto';
    return 'sem retorno';
  }
  function retorno(r) {
    var s = situacaoRetorno(r);
    if (s === 'retornado') return estado('ok', 'retornado ' + dataHora(r.retorno_em));
    if (s === 'cliente ligou de novo e foi atendido') return estado('ok', 'cliente ligou de novo e foi atendido ' + dataHora(r.atendido_depois_em));
    if (s === 'tentativa sem sucesso') return estado('alerta', 'tentativa sem sucesso ' + dataHora(r.tentativa_em));
    if (s === 'número oculto') return estado('neutro', 'número oculto');
    return estado('critico', 'sem retorno');
  }

  function desenhaSaida(d) {
    var c = {}, tot = 0, g = {};
    d.resumo.forEach(function (r) { c[r.resultado] = +r.n; tot += +r.n; });
    d.motivos.forEach(function (m) { g[m.grupo] = (g[m.grupo] || 0) + +m.n; });
    var ok = c.COMPLETADA || 0, nok = tot - ok;
    var NC = 'NAO_COMPLETADA';
    var h = '<div class="tiles">' +
      tileDet('Realizadas', n(tot), RESTRITO ? 'feitas pelos ramais das suas filas' : 'chamadas feitas pelos ramais', '', D('saida', 'Realizadas', {})) +
      tileDet('Completadas', n(ok), pct(ok, tot) + ' das realizadas', '', D('saida', 'Completadas', { resultado: 'COMPLETADA' })) +
      tileDet('Não completadas', n(nok), pct(nok, tot) + ' das realizadas', nok ? 'ruim' : '', D('saida', 'Não completadas', { resultado: NC })) +
      tileDet('Cliente', n(g.destino || 0), 'ninguém atendeu, ocupado ou recusou, fora de alcance', '', D('saida', 'Não completadas · cliente', { resultado: NC, grupo: 'destino' })) +
      tileDet('Atendente', n((g.ramal || 0) + (g.rota || 0)), n(g.ramal || 0) + ' desistiu cedo (menos de 15 s) · ' + n(g.rota || 0) + ' erro de discagem', '', D('saida', 'Não completadas · atendente', { resultado: NC, grupo: 'ramal|rota' })) +
      tileDet('Número inválido', n(g.numero || 0), 'inexistente ou em formato inválido (cadastro)', '', D('saida', 'Não completadas · número inválido', { resultado: NC, grupo: 'numero' })) +
      tileDet('Operadora', n(g.rede || 0), 'tronco fora do ar, falha da rede ou recusa imediata da operadora', g.rede ? 'ruim' : '', D('saida', 'Não completadas · operadora', { resultado: NC, grupo: 'rede' })) +
      '</div>';
    var serie = d.serie.map(function (s) { return { k: s.k, a: s.completadas, b: s.falhas }; });
    var motivos = d.motivos.map(function (m) {
      return { rot: m.motivo, tag: GRUPO[m.grupo] || m.grupo, n: +m.n, det: D('saida', m.motivo, { resultado: NC, motivo: m.motivo, grupo: m.grupo }, { sub: GRUPO[m.grupo] }) };
    });
    h += '<div class="grade g2 secao">' + cartao('Realizadas por ' + d.serie_tipo, grafEmpilhado(serie, d.serie_tipo, 'Completadas', 'Não completadas', function (s, tit) {
      return D('saida', 'Realizadas · ' + tit, { k: s.k });
    })) +
      cartao('Motivos das não completadas', barrasH(motivos, nok)) + '</div>';
    h += '<div class="grade g2 secao">' + cartao('Troncos', tabela([
      { t: 'Tronco', v: function (r) { return esc(r.tronco); } },
      { t: 'Tentativas', n: 1, v: function (r) { return lk(n(r.tentativas), D('tentativa', 'Tentativas · ' + r.tronco, { tronco: r.tronco })); } },
      { t: 'Completadas', n: 1, v: function (r) { return lk(n(r.atendidas), r.atendidas && D('tentativa', 'Completadas · ' + r.tronco, { tronco: r.tronco, status: 'ANSWER' })) + ' <span class="mudo">' + pct(r.atendidas, r.tentativas) + '</span>'; } },
      { t: 'Principais motivos de falha', v: function (r) { return r.falhas.slice(0, 4).map(function (x) {
        return lk('', D('tentativa', x.motivo + ' · ' + r.tronco, { tronco: r.tronco, status: x.status, causa: x.causa == null ? 'nulo' : x.causa }), esc(x.motivo) + ' <b>' + x.n + '</b>');
      }).join('<br>'); } }
    ], d.troncos), { semPad: true, sub: 'cada tentativa; quando um tronco falha e a rota passa para o seguinte, conta como nova tentativa' }) + cartao('Ramais', '<div class="rolagem">' + tabela([
      { t: 'Ramal', v: function (r) { return esc(r.ramal) + ' <span class="mudo">' + esc(r.nome) + '</span>'; } },
      { t: 'Realizadas', n: 1, v: function (r) { return lk(n(r.total), D('saida', 'Realizadas · ramal ' + r.ramal, { ramal: r.ramal }, { sub: r.nome })); } },
      { t: 'Completadas', n: 1, v: function (r) { return lk(pct(r.completadas, r.total), +r.completadas && D('saida', 'Completadas · ramal ' + r.ramal, { ramal: r.ramal, resultado: 'COMPLETADA' }, { sub: r.nome })); } },
      { t: 'Erro de discagem', n: 1, v: function (r) { return +r.sem_rota ? lk('<b>' + r.sem_rota + '</b>', D('saida', 'Erro de discagem · ramal ' + r.ramal, { ramal: r.ramal, grupo: 'rota' }, { sub: r.nome })) : '0'; } },
      { t: 'Número inválido', n: 1, v: function (r) { return lk(n(r.numero_invalido), +r.numero_invalido && D('saida', 'Número inválido · ramal ' + r.ramal, { ramal: r.ramal, grupo: 'numero' }, { sub: r.nome })); } },
      { t: 'Operadora', n: 1, v: function (r) { return lk(n(r.rede), +r.rede && D('saida', 'Operadora · ramal ' + r.ramal, { ramal: r.ramal, grupo: 'rede' }, { sub: r.nome })); } }
    ], d.ramais) + '</div>', { semPad: true }) + '</div>';
    h += '<div class="secao">' + cartao('Por tipo de chamada', tabela([
      { t: 'Tipo', v: function (r) { return esc(r.tipo); } },
      { t: 'Realizadas', n: 1, v: function (r) { return lk(n(r.total), D('saida', 'Realizadas · ' + r.tipo, { tipo: r.tipo })); } },
      { t: 'Completadas', n: 1, v: function (r) { return lk(n(r.completadas), +r.completadas && D('saida', 'Completadas · ' + r.tipo, { tipo: r.tipo, resultado: 'COMPLETADA' })) + ' <span class="mudo">' + pct(r.completadas, r.total) + '</span>'; } }
    ], d.tipos), { semPad: true }) + '</div>';
    h += '<div class="secao">' + listaFiltravel('lista-saida', 'Chamadas não completadas', [
      { t: 'Hora', v: function (r) { return dataHora(r.inicio); } },
      { t: 'Ramal', v: function (r) { return esc(r.ramal) + ' <span class="mudo">' + esc(r.nome) + '</span>'; } },
      { t: 'Número', v: function (r) { return esc(r.numero); } },
      { t: 'Motivo', v: function (r) { return motivoSaida(r); } },
      { t: 'Chamou', n: 1, v: function (r) { return r.chamou != null ? dur(r.chamou) : ''; } },
      { t: 'Tipo', v: function (r) { return '<span class="mudo">' + esc(r.tipo) + '</span>'; } }
    ], d.lista, 'Nenhuma chamada não completada no período.', function (r) { return r.grupo === 'rede' || r.grupo === 'rota' ? 'realce' : ''; }, [
      { tipo: 'lista', campo: 'ramal', rot: 'Ramal', valor: function (r) { return r.ramal; }, rotulo: function (v, ls) {
        var x = ls.filter(function (l) { return l.ramal === v; })[0]; return v + (x && x.nome ? ' · ' + x.nome : ''); } },
      { tipo: 'texto', campo: 'numero', rot: 'Número', ph: 'parte do número', valor: function (r) { return r.numero; } },
      { tipo: 'lista', campo: 'motivo', rot: 'Motivo', valor: function (r) { return r.motivo; } }
    ]) + '</div>';
    return h;
  }

  // ============================================================ usuarios (somente admin)
  var senhaMostrada = '', ultimosUsuarios = null, editandoFilas = null, editandoSenha = null;
  var usuSec = localStorage.getItem('painel-usu-sec') || 'lista';
  document.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('[data-usu-sec]') : null;
    if (!b) return;
    usuSec = b.dataset.usuSec; localStorage.setItem('painel-usu-sec', usuSec);
    $$('#aba-usuarios [data-usu-sec]').forEach(function (x) { var s = x === b; x.classList.toggle('sel', s); if (s) x.setAttribute('aria-current', 'true'); else x.removeAttribute('aria-current'); });
    $$('#aba-usuarios .usu-sec').forEach(function (x) { x.hidden = x.dataset.usu !== usuSec; });
  });
  var PERFIS = { admin: 'Administrador', supervisor: 'Supervisor', usuario: 'Usuário' };
  var PERFIS_DET = { admin: 'Administrador (pode tudo)', supervisor: 'Supervisor (muda alertas das suas filas)', usuario: 'Usuário (só visualiza)' };
  function opcoesPerfil(atual) {
    return Object.keys(PERFIS_DET).map(function (k) { return '<option value="' + k + '"' + (k === atual ? ' selected' : '') + '>' + PERFIS_DET[k] + '</option>'; }).join('');
  }
  function nomesFilas(u, mapa) {
    if (u.perfil === 'admin') return '<span class="mudo">todas (administrador)</span>';
    if (!u.filas) return 'Todas';
    return u.filas.split(',').map(function (f) { return esc(mapa[f] || f); }).join(', ');
  }
  function escolhaFilas(mapa, marcadas, nome) {
    var cods = Object.keys(mapa).sort(function (a, b) { return String(mapa[a]).localeCompare(mapa[b]); });
    return '<div class="escolha-filas">' + cods.map(function (f) {
      return '<label><input type="checkbox" name="' + nome + '" value="' + esc(f) + '"' + (marcadas.indexOf(f) >= 0 ? ' checked' : '') + '> ' +
        esc(mapa[f]) + ' <span class="mudo">' + esc(f) + '</span></label>';
    }).join('') + '</div>';
  }
  function filasMarcadas(el, nome) { return $$('input[name="' + nome + '"]:checked', el).map(function (i) { return i.value; }); }
  function carregaUsuarios() {
    if (!$('#aba-usuarios')) return;
    api({ f: 'usuarios' }).then(desenhaUsuarios).catch(function (e) {
      $('#aba-usuarios').innerHTML = '<div class="aviso">' + esc(e.message) + '</div>';
    });
  }
  function escolhaAbas(abas, marcadas, nome) {
    return '<div class="escolha-filas">' + Object.keys(abas).map(function (a) {
      return '<label><input type="checkbox" name="' + nome + '" value="' + esc(a) + '"' + (marcadas.indexOf(a) >= 0 ? ' checked' : '') + '> ' + esc(abas[a]) + '</label>';
    }).join('') + '</div>';
  }
  function resumoAcesso(u, d) {
    if (u.perfil === 'admin') return '<span class="mudo">tudo (administrador)</span>';
    var nomes = Object.assign({}, d.abas || {}, d.extras || {});
    var abas = (u.abas || '').split(',').filter(Boolean).map(function (a) { return esc(nomes[a] || a); }).join(', ');
    return abas + '<br><span class="mudo">Filas: </span>' + (u.filas ? nomesFilas(u, d.filas || {}) : '<span class="espera-alta">todas (defina as filas)</span>');
  }
  function desenhaUsuarios(d) {
    ultimosUsuarios = d;
    var mapa = d.filas || {}, abas = d.abas || {};
    var form = '<form class="form" id="form-novo" autocomplete="off">' +
      '<label>Nome <input name="nome" required maxlength="80" placeholder="Nome da pessoa"></label>' +
      '<label>Login <input name="login" required pattern="[A-Za-z0-9._\\-]{3,40}" maxlength="40" placeholder="ex.: maria.silva"></label>' +
      '<label>Senha <input name="senha" type="password" minlength="8" autocomplete="new-password" placeholder="em branco = gerar"></label>' +
      '<label>Perfil <select name="perfil">' + opcoesPerfil('usuario') + '</select></label>' +
      '<button class="btn pri" type="submit">Criar usuário</button>' +
      '<fieldset class="campo-filas" id="novo-acesso"><legend>Acesso <span class="mudo">(o usuário só vê os dados das filas marcadas)</span></legend>' +
      '<div class="sub-rot">Telas</div>' + escolhaAbas(abas, Object.keys(abas), 'nova-aba') +
      '<div id="novo-perm"><div class="sub-rot">Permissões <span class="mudo">(Supervisor)</span></div>' + escolhaAbas(d.extras || {}, [], 'nova-aba') + '</div>' +
      '<div class="sub-rot">Filas</div>' + escolhaFilas(mapa, [], 'nova-fila') + '</fieldset></form><p class="msg" id="msg-novo" role="status"></p>';
    var lista = tabela([
      { t: 'Nome', v: function (u) { return '<b>' + esc(u.nome) + '</b>' + (+u.id === +d.eu ? ' <span class="etiqueta">você</span>' : ''); } },
      { t: 'Login', v: function (u) { return esc(u.login); } },
      { t: 'Perfil', v: function (u) { return esc(PERFIS[u.perfil] || u.perfil); } },
      { t: 'Acesso', semOrd: 1, v: function (u) {
        if (+editandoFilas === +u.id) {
          return '<div class="editor-filas" data-editor="' + u.id + '"><div class="sub-rot">Telas</div>' + escolhaAbas(abas, (u.abas || '').split(','), 'aba-' + u.id) +
            (u.perfil === 'supervisor' ? '<div class="sub-rot">Permissões</div>' + escolhaAbas(d.extras || {}, (u.abas || '').split(','), 'aba-' + u.id) : '') +
            '<div class="sub-rot">Filas</div>' + escolhaFilas(mapa, u.filas ? u.filas.split(',') : [], 'fila-' + u.id) +
            '<div class="linha-acoes"><button class="btn peq pri" data-u="' + u.id + '" data-op="acesso-salvar">Salvar</button>' +
            '<button class="btn peq" data-u="' + u.id + '" data-op="acesso-cancelar">Cancelar</button></div></div>';
        }
        return resumoAcesso(u, d) + (u.perfil === 'admin' ? '' : ' <button class="btn peq" data-u="' + u.id + '" data-op="acesso">Alterar</button>');
      } },
      { t: 'Situação', v: function (u) { return +u.ativo ? estado('ok', 'ativo') : estado('neutro', 'desativado'); } },
      { t: 'Último acesso', v: function (u) { return u.ultimo_acesso ? dataHora(u.ultimo_acesso) : '<span class="mudo">nunca</span>'; } },
      { t: 'Ações', semOrd: 1, v: function (u) {
        var proprio = +u.id === +d.eu;
        if (+editandoSenha === +u.id) {
          return '<form class="editor-senha" data-senha-form="' + u.id + '" autocomplete="off"><label>Nova senha de ' + esc(u.login) +
            ' <input type="password" name="senha" minlength="8" maxlength="200" autocomplete="new-password" placeholder="mínimo 8 caracteres"></label>' +
            '<div class="linha-acoes"><button class="btn peq pri" type="submit">Salvar senha</button>' +
            '<button class="btn peq" type="button" data-u="' + u.id + '" data-op="senha-gerar">Gerar automática</button>' +
            '<button class="btn peq" type="button" data-u="' + u.id + '" data-op="senha-cancelar">Cancelar</button></div></form>';
        }
        return '<div class="linha-acoes"><button class="btn peq" data-u="' + u.id + '" data-op="senha">Definir senha</button>' +
          (proprio ? '' : '<select class="sel-perfil" data-u="' + u.id + '" aria-label="Perfil de ' + esc(u.login) + '" title="Mudar o perfil">' +
            Object.keys(PERFIS).map(function (k) { return '<option value="' + k + '"' + (k === u.perfil ? ' selected' : '') + '>' + PERFIS[k] + '</option>'; }).join('') + '</select>' +
            '<button class="btn peq' + (+u.ativo ? ' perigo' : '') + '" data-u="' + u.id + '" data-op="ativo" data-v="' + (+u.ativo ? 0 : 1) + '">' +
            (+u.ativo ? 'Desativar' : 'Reativar') + '</button>' +
            '<button class="btn peq perigo" data-u="' + u.id + '" data-op="excluir" data-dica="Apaga o usuário de vez. Para só bloquear o acesso, use Desativar.">Excluir</button>') + '</div>';
      } }
    ], d.lista, 'Nenhum usuário.', function (u) { return +u.ativo ? '' : 'mudo'; });
    var ativos = d.lista.filter(function (u) { return +u.ativo; }).length;
    var bloco = function (k, html) { return '<div class="usu-sec" data-usu="' + k + '"' + (k === usuSec ? '' : ' hidden') + '>' + html + '</div>'; };
    // o menu (Usuários de acesso, Novo usuário, Escutas) fica na aba Configurações (config.js)
    $('#aba-usuarios').innerHTML =
      (senhaMostrada ? '<div class="senha-nova">' + senhaMostrada + '</div>' : '') +
      bloco('lista', cartao('Usuários de acesso', '<p class="msg" id="msg-lista" role="status" style="padding:0 16px"></p>' + lista,
        { semPad: true, sub: d.lista.length + ' cadastrados · ' + ativos + ' ativos' })) +
      bloco('novo', cartao('Novo usuário', form, { sub: 'sem senha digitada, o painel gera uma e mostra uma única vez' })) +
      bloco('escutas', cartao('Escutas de ligações', '<div class="rolagem" id="lista-escutas"><p class="vazio">Carregando…</p></div>',
        { semPad: true, sub: 'auditoria: cada pedido de escuta, aceito ou recusado (últimos 300)' }));
    api({ f: 'escutas' }).then(function (l) {
      $('#lista-escutas').innerHTML = tabela([
        { t: 'Quando', v: function (x) { return dataHora(x.ts); } },
        { t: 'Quem escutou', v: function (x) { return esc(x.usuario) + ' <small class="mudo">' + esc(x.ip) + '</small>'; } },
        { t: 'No ramal', v: function (x) { return esc(x.ramal_supervisor); } },
        { t: 'Atendente', v: function (x) { return esc(x.atendente || '') + ' <small class="mudo">' + esc(x.ramal_alvo) + '</small>'; } },
        { t: 'Com', v: function (x) { return esc(x.com); } },
        { t: 'Resultado', v: function (x) { return x.resultado === 'ramal chamado' ? estado('ok', 'ramal chamado') : '<span class="mudo">' + esc(x.resultado) + '</span>'; } }
      ], l, 'Nenhuma escuta registrada.');
    }).catch(function (e) { $('#lista-escutas').innerHTML = '<div class="aviso">' + esc(e.message) + '</div>'; });
    senhaMostrada = '';
    var fN = $('#form-novo');
    var perfilNovo = function () { $('#novo-acesso').hidden = fN.elements.perfil.value === 'admin'; $('#novo-perm').hidden = fN.elements.perfil.value !== 'supervisor'; };
    fN.elements.perfil.addEventListener('change', perfilNovo); perfilNovo();
    fN.addEventListener('submit', function (e) {
      e.preventDefault();
      var f = e.target, msg = $('#msg-novo'), adm = f.elements.perfil.value === 'admin';
      var filas = filasMarcadas(f, 'nova-fila'), telas = filasMarcadas(f, 'nova-aba');
      if (!adm && !filas.length) { msg.className = 'msg erro'; msg.textContent = 'Marque pelo menos uma fila.'; return; }
      if (!adm && !telas.length) { msg.className = 'msg erro'; msg.textContent = 'Marque pelo menos uma tela.'; return; }
      apiPost('usuarios_criar', { nome: f.elements.nome.value, login: f.elements.login.value, perfil: f.elements.perfil.value, senha: f.elements.senha.value, filas: filas, abas: telas }).then(function (r) {
        senhaMostrada = r.senha ? mostraSenha('Usuário <b>' + esc(r.login) + '</b> criado.', r.senha)
          : 'Usuário <b>' + esc(r.login) + '</b> criado com a senha que você definiu. <span class="mudo">Ele pode trocá-la no menu do usuário.</span>';
        carregaUsuarios();
      }).catch(function (er) { msg.className = 'msg erro'; msg.textContent = er.message; });
    });
  }
  document.addEventListener('submit', function (e) {
    var f = e.target;
    if (!f || !f.getAttribute || !f.getAttribute('data-senha-form')) return;
    e.preventDefault();
    var id = +f.getAttribute('data-senha-form'), v = f.elements.senha.value, msg = $('#msg-lista');
    if (v.length < 8) { msg.className = 'msg erro'; msg.textContent = 'A senha precisa ter pelo menos 8 caracteres.'; f.elements.senha.focus(); return; }
    apiPost('usuarios_senha', { id: id, senha: v }).then(function (r) {
      editandoSenha = null;
      senhaMostrada = 'Senha de <b>' + esc(r.login) + '</b> alterada para a que você definiu. <span class="mudo">A pessoa pode trocá-la depois no menu do usuário.</span>';
      carregaUsuarios();
    }).catch(function (er) { msg.className = 'msg erro'; msg.textContent = er.message; });
  });
  function mostraSenha(txt, senha) {
    return txt + ' Senha: <code>' + esc(senha) + '</code> <button class="btn peq" type="button" data-copiar="' + esc(senha) +
      '">Copiar</button><br><span class="mudo">Anote ou envie agora à pessoa: a senha não será mostrada de novo. Ela pode trocá-la no menu do usuário.</span>';
  }
  document.addEventListener('click', function (e) {
    var cp = e.target.closest ? e.target.closest('[data-copiar]') : null;
    if (cp) {
      var v = cp.getAttribute('data-copiar');
      (navigator.clipboard ? navigator.clipboard.writeText(v) : Promise.reject()).then(function () { cp.textContent = 'Copiada'; },
        function () { cp.textContent = 'Selecione e copie'; });
      return;
    }
    var b = e.target.closest ? e.target.closest('#aba-usuarios [data-op]') : null;
    if (!b) return;
    var op = b.dataset.op, id = +b.dataset.u, msg = $('#msg-lista');
    if (op === 'acesso') { editandoFilas = id; desenhaUsuarios(ultimosUsuarios); return; }
    if (op === 'acesso-cancelar') { editandoFilas = null; desenhaUsuarios(ultimosUsuarios); return; }
    if (op === 'senha') { editandoSenha = id; desenhaUsuarios(ultimosUsuarios); var ip = $('[data-senha-form="' + id + '"] input'); if (ip) ip.focus(); return; }
    if (op === 'senha-cancelar') { editandoSenha = null; desenhaUsuarios(ultimosUsuarios); return; }
    // excluir pede um segundo clique para confirmar
    if (op === 'excluir' && !b.dataset.conf) { b.dataset.conf = '1'; b.textContent = 'Confirmar exclusão'; return; }
    if (op === 'acesso-salvar') {
      var ed = $('[data-editor="' + id + '"]');
      apiPost('usuarios_acesso', { id: id, filas: filasMarcadas(ed, 'fila-' + id), abas: filasMarcadas(ed, 'aba-' + id) }).then(function () {
        editandoFilas = null; carregaUsuarios();
      }).catch(function (er) { msg.className = 'msg erro'; msg.textContent = er.message; });
      return;
    }
    // desativar pede um segundo clique para confirmar
    if (op === 'ativo' && b.dataset.v === '0' && !b.dataset.conf) { b.dataset.conf = '1'; b.textContent = 'Confirmar desativação'; return; }
    var chamada = op === 'senha-gerar' ? apiPost('usuarios_senha', { id: id })
      : op === 'excluir' ? apiPost('usuarios_excluir', { id: id })
      : op === 'perfil' ? apiPost('usuarios_perfil', { id: id, perfil: b.dataset.v })
      : apiPost('usuarios_ativo', { id: id, ativo: +b.dataset.v });
    chamada.then(function (r) {
      if (op === 'senha-gerar') { editandoSenha = null; senhaMostrada = mostraSenha('Nova senha de <b>' + esc(r.login) + '</b>.', r.senha); }
      if (op === 'excluir') senhaMostrada = 'Usuário <b>' + esc(r.login) + '</b> excluído.';
      carregaUsuarios();
    }).catch(function (er) { msg.className = 'msg erro'; msg.textContent = er.message; });
  });

  // perfil escolhido na lista de usuarios
  document.addEventListener('change', function (e) {
    var sel = e.target.closest ? e.target.closest('#aba-usuarios .sel-perfil') : null;
    if (!sel) return;
    var msg = $('#msg-lista');
    sel.disabled = true;
    apiPost('usuarios_perfil', { id: +sel.dataset.u, perfil: sel.value }).then(function () {
      senhaMostrada = 'Perfil alterado para <b>' + esc(PERFIS[sel.value]) + '</b>.' + (sel.value === 'usuario' ? ' Usuário só visualiza: sem escuta, sem Ver tela e sem mudar alertas.' : '');
      carregaUsuarios();
    }).catch(function (er) { sel.disabled = false; if (msg) { msg.className = 'msg erro'; msg.textContent = er.message; } carregaUsuarios(); });
  });

  // ============================================================ peças usadas por analise.js
  window.Painel = {
    $: $, $$: $$, esc: esc, n: n, pct: pct, dur: dur, dataHora: dataHora, hora: hora, iso: iso, api: api, estado: estado,
    cartao: cartao, tabela: tabela, lk: lk, menuLado: menuLado, detAttr: detAttr, tileDet: tileDet, tileEstatico: tileEstatico,
    grafEmpilhado: grafEmpilhado, barrasH: barrasH, intervalo: intervalo, abreDetalhe: abreDetalhe,
    DESFECHO: DESFECHO, GRUPO: GRUPO, RESTRITO: RESTRITO,
    apiPost: apiPost, tile: tile, marcaTile: marcaTile, D: D, abreGaveta: abreGaveta, equipeFila: equipeFila, bip: bip, audioBloqueado: audioBloqueado, resumoVivo: resumoVivo, avisoCanais: avisoCanais,
    retorno: retorno, iniciais: iniciais, OFFLINE: OFFLINE, NIVEL_AG: NIVEL_AG, barra: barra,
    vivo: function () { return ultimoVivo; }, vivoEm: function () { return ultimoVivoEm; }, falhaVivo: function () { return falhaVivo; },
    atualizaVivo: atualizaVivo, redesenha: desenhaAoVivo, aba: function () { return abaAtual; }, desenhaRamais: desenhaRamais,
    mostraUsuarios: function (k) { usuSec = k; localStorage.setItem('painel-usu-sec', k); carregaUsuarios(); },
    abreFila: function (f) { filaSel = String(f); localStorage.setItem('painel-fila-sel', filaSel); filaDia = null; mostraAba('filas'); }
  };

  // ============================================================ inicio
  var inicial = (location.hash || '#vivo').substr(1);
  if (inicial === 'usuarios') inicial = 'config';   // links antigos
  if (inicial === 'ramais') { inicial = 'vivo'; localStorage.setItem('painel-sv-sec', 'ramais'); }   // a aba Ramais virou item do Ao vivo
  mostraAba($('#aba-' + inicial) ? inicial : primeiraAba());
  if (!abaAoVivo()) atualizaVivo();
})();
