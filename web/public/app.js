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
  function tile(acao, rot, val, det, cls) {
    return '<button class="tile' + (cls ? ' ' + cls : '') + '" data-acao="' + acao + '"><span class="rot">' + esc(rot) +
      '</span><span class="val">' + val + '</span><span class="det">' + (det || '&nbsp;') + '</span><span class="ver">Ver detalhes ›</span></button>';
  }
  // atalho para o detalhe de um numero agrupado: { t: titulo, a: entrada|saida|tentativa, f: filtros, de, ate }
  function detAttr(o) { return 'data-det="' + esc(JSON.stringify(o)) + '"'; }
  function lk(valor, o, mostrar) {
    if (!o) return mostrar == null ? valor : mostrar;
    return '<button type="button" class="lk" ' + detAttr(o) + '>' + (mostrar == null ? valor : mostrar) + '</button>';
  }
  function tileDet(rot, val, det, cls, o) {
    return '<button class="tile' + (cls ? ' ' + cls : '') + '" ' + detAttr(o) + '><span class="rot">' + esc(rot) + '</span><span class="val">' + val +
      '</span><span class="det">' + (det || '&nbsp;') + '</span><span class="ver">Ver chamadas ›</span></button>';
  }
  function tileEstatico(rot, val, det, cls) {
    return '<div class="tile' + (cls ? ' ' + cls : '') + '" style="cursor:default"><span class="rot">' + esc(rot) + '</span><span class="val">' + val +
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
  function tabela(cols, linhas, vazio, classeLinha, attrLinha) {
    if (!linhas.length) return '<p class="vazio" style="padding:12px 16px">' + esc(vazio || 'Nada no período.') + '</p>';
    var h = '<table><thead><tr>' + cols.map(function (c) { return '<th' + (c.n ? ' class="n"' : '') + '>' + esc(c.t) + '</th>'; }).join('') + '</tr></thead><tbody>';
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
  var GRUPO = { destino: 'Destino', numero: 'Número', rede: 'Operadora / tronco', ramal: 'Ramal', rota: 'Sem rota' };
  var OFFLINE = ['desconectado', 'inválido', 'desconhecido'];
  var NIVEL_AG = { 'livre': 'ok', 'em conversa': 'azul', 'tocando': 'alerta', 'pausa': 'serio' };
  var ORDEM_AG = { 'tocando': 0, 'em conversa': 1, 'livre': 2, 'pausa': 3 };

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
    if (a === 'vivo' || a === 'filas') { desenhaAoVivo(); atualizaVivo(); }
    else if (a === 'usuarios') carregaUsuarios();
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
      { t: 'Motivo', v: function (r) { return r.resultado === 'COMPLETADA' ? estado('ok', 'Completada') : esc(r.motivo) + (r.sip ? ' <span class="mudo">' + esc(r.sip) + '</span>' : ''); } },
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
        var m = r.status === 'ANSWER' ? estado('ok', 'Atendida') : r.status === '?' || r.status === 'CANCEL' ? 'Ramal desligou antes' : r.status === 'NOANSWER' ? 'Não atendeu' :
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
  var timerVivo = null, geracao = 0, rolarFila = null;
  function abaAoVivo() { return abaAtual === 'vivo' || abaAtual === 'filas'; }
  function atualizaVivo() {
    clearTimeout(timerVivo);
    var minha = ++geracao;
    if (!abaAoVivo() || document.hidden) { timerVivo = setTimeout(atualizaVivo, 3000); return; }
    api({ f: 'live' }).then(function (d) { if (minha === geracao) { ultimoVivo = d; desenhaAoVivo(); } }).catch(function (e) {
      if (e.message === 'sessao' || minha !== geracao) return;
      var sec = $('#aba-' + abaAtual), av = $('.aviso-rede', sec);
      if (!av) { sec.insertAdjacentHTML('afterbegin', '<div class="aviso aviso-rede"></div>'); av = $('.aviso-rede', sec); }
      av.textContent = 'Falha ao atualizar (' + e.message + '). Tentando de novo…';
    }).then(function () { if (minha === geracao) timerVivo = setTimeout(atualizaVivo, 3000); });
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden && abaAoVivo()) atualizaVivo(); });
  function desenhaAoVivo() {
    if (!ultimoVivo) return;
    if (abaAtual === 'vivo') desenhaVivo(ultimoVivo);
    else if (abaAtual === 'filas') desenhaFilas(ultimoVivo);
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
  function blocoChamada(c) {
    return '<div class="chamada ' + (c.conversa ? 'c-conversa' : 'c-espera') + '">' + ICONE_FONE +
      '<div><div class="l1">' + esc(c.numero) + '<span class="dir">' + (c.dir === 'entrante' ? '↙ Entrante' : '↗ Sainte') + '</span></div>' +
      '<div class="l2">' + esc(c.situacao) + ' · ' + esc(c.detalhe) + '</div></div><div class="tempo">' + dur(c.tempo) + '</div></div>';
  }
  function blocoAguardando(c, fila) {
    return '<div class="chamada c-espera">' + ICONE_FONE + '<div><div class="l1">' + esc(c.numero) + '<span class="dir">' + esc(fila) +
      '</span></div><div class="l2">Aguardando na fila · posição ' + c.posicao + '</div></div><div class="tempo">' + dur(c.espera) + '</div></div>';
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
  // horario da ultima coleta do historico (rodape do menu do Ao vivo)
  function faixaStatus(d) {
    if (d.restrito) return '';
    return 'Histórico atualizado às ' + (d.coleta ? hora(d.coleta) : '—');
  }

  // ---------- URA: quem esta no menu agora e o que cada um fez hoje
  var URA_RES = { OPCAO: ['ok', 'Escolheu'], TEMPO: ['alerta', 'Não digitou'], INVALIDA: ['alerta', 'Opção inválida'], DESLIGOU: ['critico', 'Desligou na URA'],
                  CAIU: ['critico', 'Caiu em até 3s'], OUTRO: ['neutro', 'Outro'] };
  function painelUra(d) {
    var u = d.ura, R = u.resultados, tot = u.total;
    var agora = d.em_curso.entrantes.filter(function (c) { return c.fase === 'ura'; });
    var desl = (R.DESLIGOU || 0) + (R.CAIU || 0), semop = (R.TEMPO || 0) + (R.INVALIDA || 0);
    var fora = d.hoje.entrada.FORA_HORARIO || 0;
    var h = '<div class="tiles">' +
      tileEstatico('Na URA agora', agora.length, agora.length ? agora.slice(0, 3).map(function (c) { return esc(c.numero) + ' ' + dur(c.duracao); }).join(' · ') : 'ninguém no menu', agora.length ? 'atencao' : '') +
      tileEstatico('Entraram na URA hoje', n(tot), u.tempo_medio != null ? 'levam ' + dur(u.tempo_medio) + ' para escolher' : '&nbsp;') +
      tileEstatico('Escolheram uma opção', n(R.OPCAO || 0), pct(R.OPCAO || 0, tot) + ' das que entraram') +
      tileEstatico('Sem opção válida', n(semop), (R.TEMPO || 0) + ' não digitaram · ' + (R.INVALIDA || 0) + ' inválida', semop ? 'atencao' : '') +
      tileEstatico('Desligaram na URA', n(desl), pct(desl, tot) + ' · ' + (R.CAIU || 0) + ' em até 3s', desl ? 'ruim' : '') +
      tileEstatico('Fora do horário', n(fora), 'ouviram a mensagem (não entram na URA)') + '</div>';
    // opcoes do menu (com as que ninguem escolheu)
    var ops = Object.keys(u.menu).sort().map(function (k) { return { rot: k + ' · ' + u.menu[k], n: u.opcoes[k] || 0 }; });
    Object.keys(u.opcoes).forEach(function (k) { if (!u.menu[k]) ops.push({ rot: k + ' · (fora do menu)', n: u.opcoes[k] }); });
    if (R.TEMPO) ops.push({ rot: 'Não digitou nada', n: R.TEMPO });
    if (R.INVALIDA) ops.push({ rot: 'Opção inválida', n: R.INVALIDA });
    if (desl) ops.push({ rot: 'Desligou na URA', n: desl });
    // por hora: escolheu, sem opcao, desligou
    var hs = Object.keys(u.horas).map(Number).sort(function (a, b) { return a - b; }), max = 1;
    var lin = hs.map(function (x) {
      var o = u.horas[x], a = o.OPCAO || 0, b = (o.TEMPO || 0) + (o.INVALIDA || 0) + (o.OUTRO || 0), c = (o.DESLIGOU || 0) + (o.CAIU || 0);
      max = Math.max(max, a + b + c);
      return { h: x, a: a, b: b, c: c };
    });
    var horas = lin.length ? '<div class="ura-horas">' + lin.map(function (x) {
      var t = x.a + x.b + x.c, alt = function (v) { return (100 * v / max) + '%'; };
      return '<div class="ura-h" data-dica="' + esc('<b>' + x.h + 'h</b><br>' + t + ' na URA<br>' + x.a + ' escolheram · ' + x.b + ' sem opção · ' + x.c + ' desligaram') + '">' +
        '<div class="ura-col"><i class="c" style="height:' + alt(x.c) + '"></i><i class="b" style="height:' + alt(x.b) + '"></i><i class="a" style="height:' + alt(x.a) + '"></i></div>' +
        '<span class="v">' + t + '</span><span class="rot">' + ('0' + x.h).slice(-2) + 'h</span></div>';
    }).join('') + '</div><div class="ura-leg"><span><i class="a"></i>escolheu</span><span><i class="b"></i>sem opção</span><span><i class="c"></i>desligou</span></div>'
      : '<p class="vazio">Ninguém passou pela URA hoje.</p>';
    var ult = tabela([
      { t: 'Hora', v: function (x) { return esc(x.inicio.substr(11, 8)); } },
      { t: 'Número', v: function (x) { return esc(x.origem || '—'); } },
      { t: 'Teclas', v: function (x) { return x.teclas ? '<code>' + esc(x.teclas.replace(/t/g, '⏱').replace(/i/g, '✕').replace(/,/g, ' ')) + '</code>' : '<span class="mudo">nenhuma</span>'; } },
      { t: 'Resultado', v: function (x) {
          var r = URA_RES[x.resultado] || URA_RES.OUTRO, dest = x.destino.indexOf('fila:') === 0 ? x.destino.substr(5) : '';
          var txt = x.resultado === 'OPCAO' ? x.opcao + ' · ' + (u.menu[x.opcao] || dest) : r[1] + (dest && x.resultado !== 'OPCAO' ? ' → ' + (d.filas.filter(function (f) { return String(f.fila) === dest; }).map(function (f) { return f.nome; })[0] || dest) : '');
          return estado(r[0], txt);
        } },
      { t: 'Tempo', n: 1, v: function (x) { return dur(x.segundos); } }
    ], u.ultimas, 'Ninguém passou pela URA hoje.');
    return '<div class="secao">' + cartao('URA', h +
      '<div class="grade ura-g secao">' +
        '<div><h3 class="ura-tit">Opções escolhidas hoje</h3>' + barrasH(ops, tot) + '</div>' +
        '<div><h3 class="ura-tit">Por hora</h3>' + horas + '</div>' +
        '<div><h3 class="ura-tit">Últimas passagens</h3><div class="rolagem" style="max-height:330px">' + ult + '</div></div>' +
      '</div>', { sub: 'menu de atendimento · ⏱ = tempo esgotado, ✕ = tecla inválida' }) + '</div>';
  }

  var vivoSec = localStorage.getItem('painel-vivo-sec') || 'geral';
  function desenhaVivo(d) {
    var h = d.erro ? '<div class="aviso">Sem conexão com o Asterisk: ' + esc(d.erro) + '</div>' : '';
    var r = resumoVivo(d), he = d.hoje.entrada, hs = d.hoje.saida, rec = 0;
    Object.keys(he).forEach(function (k) { rec += he[k]; });
    var at = he.ATENDIDA || 0, perd = rec - at, sc = hs.COMPLETADA || 0, sn = hs.NAO_COMPLETADA || 0;
    var ativas = chamadasAtivas(d), nEnt = d.em_curso.entrantes.length, nSai = d.em_curso.saidas.length;

    h += avisoCanais(d);
    h += '<div class="tiles">' +
      tile('espera', 'Aguardando na fila', r.aguardando, r.aguardando ? 'maior espera ' + dur(r.maior) : 'ninguém aguardando', r.maior > LIMITE_ESPERA ? 'ruim' : (r.aguardando ? 'atencao' : '')) +
      tile('livres', 'Atendentes livres', r.livres + ' <small>de ' + r.online.length + ' online</small>', r.conversa + ' em conversa · ' + r.pausa + ' em pausa', r.online.length && !r.livres ? 'ruim' : '') +
      tile('ativas', 'Chamadas ativas', ativas.length, nEnt + ' entrantes · ' + nSai + ' saintes') +
      tile('recebidas', 'Recebidas hoje', n(rec), 'atendidas ' + pct(at, rec) + ' · espera média ' + dur(d.hoje.espera_media)) +
      tile('naoatend', 'Não atendidas hoje', n(perd), (he.ABANDONO || 0) + ' abandono · ' + (RESTRITO ? (he.TIMEOUT || 0) + ' tempo esgotado' : (he.URA || 0) + ' na URA · ' + (he.FORA_HORARIO || 0) + ' fora do horário'), perd ? 'ruim' : '') +
      ($('#aba-saida') ? tile('saidas', 'Realizadas hoje', n(sc + sn), 'completadas ' + pct(sc, sc + sn)) +
      tile('naocompl', 'Não completadas hoje', n(sn), d.hoje.motivos_saida.slice(0, 2).map(function (m) { return esc(m.motivo) + ' ' + m.n; }).join(' · ')) : '') +
      '</div>';

    var hl = ativas.length ? '<div class="chamadas">' + ativas.map(blocoChamada).join('') + '</div>' : '<p class="vazio" style="padding:14px 16px">Nenhuma chamada ativa agora.</p>';
    var grupos = agentesPorFila(d);
    var tf = tabela([
      { t: 'Fila', v: function (g) { return '<b>' + esc(g.fila.nome) + '</b>'; } },
      { t: 'Aguardando', n: 1, v: function (g) { return g.fila.esperando ? '<span class="' + (g.fila.maior_espera > LIMITE_ESPERA ? 'espera-alta' : '') + '">' + g.fila.esperando + ' · ' + dur(g.fila.maior_espera) + '</span>' : '<span class="mudo">0</span>'; } },
      { t: 'Livres / online', n: 1, v: function (g) { return '<span class="' + (g.online.length && !g.livres ? 'espera-alta' : '') + '">' + g.livres + ' / ' + g.online.length + '</span>'; } },
      { t: 'Atendidas', n: 1, v: function (g) { return lk(n(g.fila.atendidas), g.fila.atendidas && D('entrada', 'Atendidas hoje · ' + g.fila.nome, { fila: g.fila.fila, desfecho: 'ATENDIDA' }, { hoje: 1 })); } },
      { t: 'Abandonos', n: 1, v: function (g) { return lk(n(g.fila.abandonadas), g.fila.abandonadas && D('entrada', 'Abandonos hoje · ' + g.fila.nome, { fila: g.fila.fila, desfecho: 'ABANDONO' }, { hoje: 1 })); } }
    ], grupos, 'Nenhuma fila com atendentes.', function (g) { return ($('#aba-filas') ? 'clicavel' : '') + (g.fila.maior_espera > LIMITE_ESPERA ? ' realce' : ''); },
      function (g) { return $('#aba-filas') ? 'data-ir-fila="' + esc(g.fila.fila) + '"' : ''; });
    var ret = tabela([
      { t: 'Hora', v: function (x) { return dataHora(x.inicio); } },
      { t: 'Número', v: function (x) {
        if (x.vezes < 2) return esc(x.origem);
        var ont = new Date(); ont.setDate(ont.getDate() - 1);
        return esc(x.origem) + ' ' + lk('', D('entrada', 'Perdidas sem retorno · ' + x.origem, { num8: x.num8, perdidas: '1', sem_retorno: '1' }, { de: iso(ont), ate: iso(new Date()) }),
          '<span class="etiqueta">' + x.vezes + 'x</span>');
      } },
      { t: 'Motivo', v: function (x) { return esc(DESFECHO[x.desfecho] || x.desfecho) + (x.fila_nome ? ' <span class="mudo">' + esc(x.fila_nome) + '</span>' : ''); } },
      { t: 'Retorno', v: retorno }
    ], d.retornar, 'Nenhuma chamada perdida sem retorno.');

    var temUra = !!(d.ura && !RESTRITO);
    if (vivoSec === 'ura' && !temUra) vivoSec = 'geral';
    var cA = cartao('Chamadas ativas', hl, { semPad: true, sub: nEnt + ' entrantes · ' + nSai + ' saintes' });
    var cF = cartao('Filas', '<div class="rolagem" style="max-height:none">' + tf + '</div>', { semPad: true, sub: 'clique para ver a fila' });
    var cR = cartao('Para retornar', '<div class="rolagem" style="max-height:640px">' + ret + '</div>', { semPad: true, sub: 'perdidas de ontem e hoje' });
    if (vivoSec === 'geral') {
      h += '<div class="grade g-vivo secao"><div class="grade">' + cA + '</div><div class="grade">' + cF + '</div><div class="grade">' + cR + '</div></div>';
      if (temUra) h += painelUra(d);
    } else if (vivoSec === 'ura') h += painelUra(d);
    else h += '<div class="secao">' + (vivoSec === 'ativas' ? cA : vivoSec === 'filas' ? cF : cR) + '</div>';
    var naUra = d.em_curso.entrantes.filter(function (c) { return c.fase === 'ura'; }).length;
    var itens = [
      { k: 'geral', nome: 'Visão geral', det: 'tudo numa tela' },
      { k: 'ativas', nome: 'Chamadas ativas', det: nEnt + ' entrantes · ' + nSai + ' saintes', marca: ativas.length ? String(ativas.length) : '' },
      { k: 'filas', nome: 'Filas', det: r.livres + ' livres · ' + r.online.length + ' online', marca: r.aguardando ? r.aguardando + ' aguardando' : '', alerta: r.maior > LIMITE_ESPERA },
      { k: 'retornar', nome: 'Para retornar', det: n(d.retornar.length) + ' perdidas de ontem e hoje' }
    ];
    if (temUra) itens.push({ k: 'ura', nome: 'URA', det: naUra + ' no menu agora · ' + n(d.ura.total) + ' hoje' });
    itens.forEach(function (i) { i.sel = i.k === vivoSec; });
    $('#aba-vivo').innerHTML = '<div class="lay">' + menuLado('Ao vivo', itens, 'data-vivo-sec', faixaStatus(d)) + '<div class="lay-main">' + h + '</div></div>';
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('[data-vivo-sec]') : null;
    if (!b) return;
    vivoSec = b.dataset.vivoSec; localStorage.setItem('painel-vivo-sec', vivoSec);
    if (ultimoVivo) desenhaVivo(ultimoVivo);
  });

  // ---------- aba Filas: lista de filas a esquerda, painel da fila no centro, alertas e atividade a direita
  var filaSel = localStorage.getItem('painel-fila-sel') || '';
  var filaDia = null, filaDiaCarregando = false, filaDiaDesenhado = null;
  var somAlerta = localStorage.getItem('painel-alerta-som') === '1', alertasAntes = {};
  var TITULO = document.title;
  function limiteFila(f) { var v = +localStorage.getItem('painel-alerta-min-' + f); return v > 0 ? v : 2; }
  function equipeFila(d, f) {
    var ag = d.agentes.filter(function (a) { return a.filas.indexOf(f.nome) >= 0; });
    var on = ag.filter(function (a) { return OFFLINE.indexOf(a.estado) < 0; }).sort(function (x, y) {
      return ((ORDEM_AG[x.estado] || 9) - (ORDEM_AG[y.estado] || 9)) || x.nome.localeCompare(y.nome);
    });
    var off = ag.filter(function (a) { return OFFLINE.indexOf(a.estado) >= 0; }).sort(function (x, y) { return x.nome.localeCompare(y.nome); });
    var conta = function (e) { return on.filter(function (a) { return a.estado === e; }).length; };
    return { online: on, offline: off, livres: conta('livre'), conversa: conta('em conversa'), pausa: conta('pausa') };
  }
  function excedidas(f) { var lim = limiteFila(f.fila) * 60; return f.chamadas.filter(function (c) { return c.espera >= lim; }); }
  function bip() {
    try {
      var C = window.AudioContext || window.webkitAudioContext;
      if (!C) return;
      var c = bip.c || (bip.c = new C()), o = c.createOscillator(), g = c.createGain();
      o.frequency.value = 880; g.gain.value = 0.08; o.connect(g); g.connect(c.destination);
      o.start(); o.stop(c.currentTime + 0.25);
    } catch (er) { /* sem audio */ }
  }
  function kpi(rot, val, det, cls, det2) {
    var tag = det2 ? 'button' : 'div';
    return '<' + tag + ' class="kpi' + (cls ? ' ' + cls : '') + '"' + (det2 ? ' type="button" ' + detAttr(det2) : '') + '><span class="r">' + esc(rot) +
      '</span><span class="v">' + val + '</span><span class="d">' + (det || '&nbsp;') + '</span>' + (det2 ? '<span class="ver">Ver chamadas ›</span>' : '') + '</' + tag + '>';
  }
  function esqueletoFila(lista) {
    var ctl = '<div class="fd-ctl"><label>Alertar espera acima de <input type="number" id="fd-limite" min="1" max="60" step="1"> min</label>' +
      '<label class="chk"><input type="checkbox" id="fd-som"' + (somAlerta ? ' checked' : '') + '> Som no alerta</label></div>';
    return '<div class="fd' + (lista ? ' com-lista' : '') + '" data-fila="' + esc(filaSel) + '">' +
      (lista ? '<aside class="fd-lista" aria-label="Filas"><div class="fd-rot">Filas</div><div id="fd-itens"></div></aside>' : '') +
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
      $('#fd-limite').value = limiteFila(filaSel);
      filaDiaDesenhado = null;
    }
    if (!filaDia || filaDia.fila !== filaSel || Date.now() - filaDia.t > 30000) carregaFilaDia(filaSel);
    var dia = filaDia && filaDia.fila === filaSel ? filaDia : null;
    var eq = equipeFila(d, f), lim = limiteFila(f.fila), exc = excedidas(f);

    if (lista) $('#fd-itens').innerHTML = filas.map(function (x) { return itemFila(d, x); }).join('');
    $('#fd-nome').textContent = f.nome;
    $('#fd-status').innerHTML = (d.erro ? estado('critico', 'Sem conexão com o Asterisk: ' + esc(d.erro)) + ' ' : '') +
      estado(!f.esperando ? 'ok' : (exc.length ? 'critico' : 'alerta'), f.esperando ? f.esperando + ' aguardando agora' : 'ninguém aguardando') +
      ' <span class="mudo">fila ' + esc(f.fila) + '</span>';
    $('#fd-banner').innerHTML = exc.length ? '<div class="fd-alerta" role="alert"><b>⚠ ' + exc.length + (exc.length === 1 ? ' chamada aguardando' : ' chamadas aguardando') +
      ' há mais de ' + lim + ' min</b> · maior espera ' + dur(f.maior_espera) + (eq.livres ? '' : ' · nenhum atendente livre') + '</div>' : '';

    var r = dia ? dia.resumo : null, at = r ? +r.atendidas : f.atendidas;
    $('#fd-kpis').innerHTML =
      kpi('Aguardando agora', f.esperando, f.esperando ? 'maior espera ' + dur(f.maior_espera) : 'ninguém na fila', exc.length ? 'ruim' : '') +
      '<div class="kpi kpi-tri"><span class="r">Atendentes</span><div class="tri">' +
        '<div><b>' + eq.livres + '</b><span>livres</span></div><div><b>' + eq.online.length + '</b><span>online</span></div>' +
        '<div><b>' + eq.offline.length + '</b><span>offline</span></div></div><span class="d">' + eq.conversa + ' em conversa · ' + eq.pausa + ' em pausa</span></div>' +
      kpi('Atendidas hoje', n(f.atendidas), r ? 'conversa média ' + dur(r.conversa_media) : '', '', f.atendidas && D('entrada', 'Atendidas hoje · ' + f.nome, { fila: f.fila, desfecho: 'ATENDIDA' }, { hoje: 1 })) +
      kpi('Abandonos hoje', n(f.abandonadas), r && +r.total ? pct(f.abandonadas, +r.total) + ' das recebidas' : '', f.abandonadas ? 'atencao' : '',
        f.abandonadas && D('entrada', 'Abandonos hoje · ' + f.nome, { fila: f.fila, desfecho: 'ABANDONO' }, { hoje: 1 })) +
      kpi('Espera média hoje', r ? dur(r.espera_media) : '—', r && r.espera_max != null ? 'maior ' + dur(r.espera_max) : '') +
      kpi('Atendidas em até 60s', r ? pct(r.ate60, at) : '—', 'nível de serviço de hoje');

    $('#fd-esp-sub').textContent = f.esperando ? f.esperando + ' · alerta acima de ' + lim + ' min' : '';
    $('#fd-espera').innerHTML = f.chamadas.length ? '<div class="chamadas">' + f.chamadas.map(function (c) {
      var x = c.espera >= lim * 60;
      return '<div class="chamada c-espera' + (x ? ' excedida' : '') + '">' + ICONE_FONE + '<div><div class="l1">' + esc(c.numero) +
        (x ? '<span class="dir">acima de ' + lim + ' min</span>' : '') + '</div><div class="l2">posição ' + c.posicao +
        (c.nome ? ' · ' + esc(c.nome) : '') + '</div></div><div class="tempo">' + dur(c.espera) + '</div></div>';
    }).join('') + '</div>' : '<p class="vazio" style="padding:14px 16px">Ninguém aguardando agora.</p>';

    var linhas = eq.online.map(function (a) { return linhaAtendente(f, a, false); }).concat(eq.offline.map(function (a) { return linhaAtendente(f, a, true); }));
    $('#fd-ag-sub').textContent = eq.livres + ' livres · ' + eq.online.length + ' online · ' + eq.offline.length + ' offline';
    $('#fd-agentes').innerHTML = tabela([
      { t: 'Atendente', v: function (l) { return '<span class="ag-nm"><span class="ini" aria-hidden="true">' + esc(iniciais(l.a.nome)) + '</span><span>' + esc(l.a.nome) + ' <small class="mudo">' + esc(l.a.ramal) + '</small></span></span>'; } },
      { t: 'Situação', v: function (l) { return l.off ? estado('neutro', 'offline') : estado(NIVEL_AG[l.a.estado] || 'neutro', l.a.estado); } },
      { t: 'Agora', v: function (l) { return '<span class="mudo">' + l.agora + '</span>'; } },
      { t: 'Atendidas hoje', n: 1, v: function (l) { return lk(n(l.qtd), l.qtd && D('entrada', 'Atendidas hoje · ' + l.a.nome, { fila: f.fila, atendente: l.a.nome, desfecho: 'ATENDIDA' }, { hoje: 1 })); } },
      { t: 'Conversa média', n: 1, v: function (l) { return l.conv != null ? dur(l.conv) : '<span class="mudo">—</span>'; } }
    ].concat(ESCUTA ? [{ t: 'Escuta', v: function (l) {
      return !l.off && l.a.com && l.a.estado === 'em conversa' ? '<button class="btn peq btn-escuta" type="button" data-escutar="' + esc(l.a.ramal) +
        '" data-nome="' + esc(l.a.nome) + '" data-com="' + esc(l.a.com) + '" title="Ouvir esta ligação no seu ramal">🎧 Escutar</button>' : '';
    } }] : []), linhas, 'Nenhum atendente nesta fila.', function (l) { return l.off ? 'mudo' : ''; });

    // alertas de todas as filas que o usuario ve (cada fila com o seu limite)
    var alertas = [], chaves = {};
    filas.forEach(function (x) {
      var lx = limiteFila(x.fila), ex = excedidas(x), ev = equipeFila(d, x);
      ex.forEach(function (c) {
        chaves[x.fila + '|' + c.numero] = true;
        alertas.push('<div class="ev ruim"><span class="ic" aria-hidden="true">⚠</span><div><b>' + esc(c.numero) + '</b> aguardando há ' + dur(c.espera) +
          '<div class="t">' + esc(x.nome) + ' · limite ' + lx + ' min</div></div></div>');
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
    if (e.target.id === 'fd-limite') {
      var v = Math.max(1, Math.min(60, Math.round(+e.target.value || 2)));
      e.target.value = v; localStorage.setItem('painel-alerta-min-' + filaSel, v); alertasAntes = {}; desenhaAoVivo();
    } else if (e.target.id === 'fd-som') {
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
      { t: 'Atendidas em até 60s', n: 1, v: function (r) { return pct(r.ate60, r.atendidas); } }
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
      tileDet('Destino', n(g.destino || 0), 'tocou sem atender, ocupado, desligado, recusou', '', D('saida', 'Não completadas · destino', { resultado: NC, grupo: 'destino' })) +
      tileDet('Ramal', n(g.ramal || 0), 'desligou em menos de 15s ou antes de chamar', '', D('saida', 'Não completadas · ramal', { resultado: NC, grupo: 'ramal' })) +
      tileDet('Número / sem rota', n((g.numero || 0) + (g.rota || 0)), (g.rota || 0) + ' sem rota no PBX', '', D('saida', 'Não completadas · número / sem rota', { resultado: NC, grupo: 'numero|rota' })) +
      tileDet('Operadora / tronco', n(g.rede || 0), 'falha de rede ou tronco fora do ar', g.rede ? 'ruim' : '', D('saida', 'Não completadas · operadora / tronco', { resultado: NC, grupo: 'rede' })) +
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
      { t: 'Sem rota', n: 1, v: function (r) { return +r.sem_rota ? lk('<b>' + r.sem_rota + '</b>', D('saida', 'Sem rota · ramal ' + r.ramal, { ramal: r.ramal, grupo: 'rota' }, { sub: r.nome })) : '0'; } },
      { t: 'Número inválido', n: 1, v: function (r) { return lk(n(r.numero_invalido), +r.numero_invalido && D('saida', 'Número inválido · ramal ' + r.ramal, { ramal: r.ramal, grupo: 'numero' }, { sub: r.nome })); } },
      { t: 'Operadora / tronco', n: 1, v: function (r) { return lk(n(r.rede), +r.rede && D('saida', 'Operadora / tronco · ramal ' + r.ramal, { ramal: r.ramal, grupo: 'rede' }, { sub: r.nome })); } }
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
      { t: 'Motivo', v: function (r) { return esc(r.motivo) + (r.sip ? ' <span class="mudo">' + esc(r.sip) + '</span>' : ''); } },
      { t: 'Tipo', v: function (r) { return '<span class="mudo">' + esc(r.tipo) + '</span>'; } },
      { t: 'Tentativas', v: function (r) { return '<span class="mudo">' + esc(r.tentativas) + '</span>'; } }
    ], d.lista, 'Nenhuma chamada não completada no período.', function (r) { return r.grupo === 'rede' || r.grupo === 'rota' ? 'realce' : ''; }, [
      { tipo: 'lista', campo: 'ramal', rot: 'Ramal', valor: function (r) { return r.ramal; }, rotulo: function (v, ls) {
        var x = ls.filter(function (l) { return l.ramal === v; })[0]; return v + (x && x.nome ? ' · ' + x.nome : ''); } },
      { tipo: 'texto', campo: 'numero', rot: 'Número', ph: 'parte do número', valor: function (r) { return r.numero; } },
      { tipo: 'lista', campo: 'motivo', rot: 'Motivo', valor: function (r) { return r.motivo; } }
    ]) + '</div>';
    return h;
  }

  // ============================================================ usuarios (somente admin)
  var senhaMostrada = '', ultimosUsuarios = null, editandoFilas = null;
  var usuSec = localStorage.getItem('painel-usu-sec') || 'lista';
  document.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('[data-usu-sec]') : null;
    if (!b) return;
    usuSec = b.dataset.usuSec; localStorage.setItem('painel-usu-sec', usuSec);
    $$('#aba-usuarios [data-usu-sec]').forEach(function (x) { var s = x === b; x.classList.toggle('sel', s); if (s) x.setAttribute('aria-current', 'true'); else x.removeAttribute('aria-current'); });
    $$('#aba-usuarios .usu-sec').forEach(function (x) { x.hidden = x.dataset.usu !== usuSec; });
  });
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
      '<label>Perfil <select name="perfil"><option value="usuario">Usuário (só consulta)</option><option value="admin">Administrador</option></select></label>' +
      '<button class="btn pri" type="submit">Criar usuário</button>' +
      '<fieldset class="campo-filas" id="novo-acesso"><legend>Acesso <span class="mudo">(o usuário só vê os dados das filas marcadas)</span></legend>' +
      '<div class="sub-rot">Telas</div>' + escolhaAbas(abas, Object.keys(abas), 'nova-aba') +
      '<div class="sub-rot">Permissões</div>' + escolhaAbas(d.extras || {}, [], 'nova-aba') +
      '<div class="sub-rot">Filas</div>' + escolhaFilas(mapa, [], 'nova-fila') + '</fieldset></form><p class="msg" id="msg-novo" role="status"></p>';
    var lista = tabela([
      { t: 'Nome', v: function (u) { return '<b>' + esc(u.nome) + '</b>' + (+u.id === +d.eu ? ' <span class="etiqueta">você</span>' : ''); } },
      { t: 'Login', v: function (u) { return esc(u.login); } },
      { t: 'Perfil', v: function (u) { return u.perfil === 'admin' ? 'Administrador' : 'Usuário'; } },
      { t: 'Acesso', v: function (u) {
        if (+editandoFilas === +u.id) {
          return '<div class="editor-filas" data-editor="' + u.id + '"><div class="sub-rot">Telas</div>' + escolhaAbas(abas, (u.abas || '').split(','), 'aba-' + u.id) +
            '<div class="sub-rot">Permissões</div>' + escolhaAbas(d.extras || {}, (u.abas || '').split(','), 'aba-' + u.id) +
            '<div class="sub-rot">Filas</div>' + escolhaFilas(mapa, u.filas ? u.filas.split(',') : [], 'fila-' + u.id) +
            '<div class="linha-acoes"><button class="btn peq pri" data-u="' + u.id + '" data-op="acesso-salvar">Salvar</button>' +
            '<button class="btn peq" data-u="' + u.id + '" data-op="acesso-cancelar">Cancelar</button></div></div>';
        }
        return resumoAcesso(u, d) + (u.perfil === 'admin' ? '' : ' <button class="btn peq" data-u="' + u.id + '" data-op="acesso">Alterar</button>');
      } },
      { t: 'Situação', v: function (u) { return +u.ativo ? estado('ok', 'ativo') : estado('neutro', 'desativado'); } },
      { t: 'Último acesso', v: function (u) { return u.ultimo_acesso ? dataHora(u.ultimo_acesso) : '<span class="mudo">nunca</span>'; } },
      { t: 'Ações', v: function (u) {
        var proprio = +u.id === +d.eu;
        return '<div class="linha-acoes"><button class="btn peq" data-u="' + u.id + '" data-op="senha">Gerar nova senha</button>' +
          (proprio ? '' : '<button class="btn peq" data-u="' + u.id + '" data-op="perfil" data-v="' + (u.perfil === 'admin' ? 'usuario' : 'admin') + '">' +
            (u.perfil === 'admin' ? 'Tornar usuário' : 'Tornar administrador') + '</button>' +
            '<button class="btn peq' + (+u.ativo ? ' perigo' : '') + '" data-u="' + u.id + '" data-op="ativo" data-v="' + (+u.ativo ? 0 : 1) + '">' +
            (+u.ativo ? 'Desativar' : 'Reativar') + '</button>') + '</div>';
      } }
    ], d.lista, 'Nenhum usuário.', function (u) { return +u.ativo ? '' : 'mudo'; });
    var ativos = d.lista.filter(function (u) { return +u.ativo; }).length;
    var bloco = function (k, html) { return '<div class="usu-sec" data-usu="' + k + '"' + (k === usuSec ? '' : ' hidden') + '>' + html + '</div>'; };
    var itens = [
      { k: 'lista', nome: 'Usuários de acesso', det: d.lista.length + ' cadastrados · ' + ativos + ' ativos' },
      { k: 'novo', nome: 'Novo usuário', det: 'criar um acesso' },
      { k: 'escutas', nome: 'Escutas de ligações', det: 'auditoria das escutas' }
    ];
    itens.forEach(function (i) { i.sel = i.k === usuSec; });
    $('#aba-usuarios').innerHTML = '<div class="lay">' + menuLado('Usuários', itens, 'data-usu-sec') + '<div class="lay-main">' +
      (senhaMostrada ? '<div class="senha-nova">' + senhaMostrada + '</div>' : '') +
      bloco('lista', cartao('Usuários de acesso', '<p class="msg" id="msg-lista" role="status" style="padding:0 16px"></p>' + lista,
        { semPad: true, sub: d.lista.length + ' cadastrados' })) +
      bloco('novo', cartao('Novo usuário', form, { sub: 'sem senha digitada, o painel gera uma e mostra uma única vez' })) +
      bloco('escutas', cartao('Escutas de ligações', '<div class="rolagem" id="lista-escutas"><p class="vazio">Carregando…</p></div>',
        { semPad: true, sub: 'auditoria: cada pedido de escuta, aceito ou recusado (últimos 300)' })) + '</div></div>';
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
    fN.elements.perfil.addEventListener('change', function () { $('#novo-acesso').hidden = fN.elements.perfil.value === 'admin'; });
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
    if (op === 'acesso-salvar') {
      var ed = $('[data-editor="' + id + '"]');
      apiPost('usuarios_acesso', { id: id, filas: filasMarcadas(ed, 'fila-' + id), abas: filasMarcadas(ed, 'aba-' + id) }).then(function () {
        editandoFilas = null; carregaUsuarios();
      }).catch(function (er) { msg.className = 'msg erro'; msg.textContent = er.message; });
      return;
    }
    // desativar pede um segundo clique para confirmar
    if (op === 'ativo' && b.dataset.v === '0' && !b.dataset.conf) { b.dataset.conf = '1'; b.textContent = 'Confirmar desativação'; return; }
    var chamada = op === 'senha' ? apiPost('usuarios_senha', { id: id })
      : op === 'perfil' ? apiPost('usuarios_perfil', { id: id, perfil: b.dataset.v })
      : apiPost('usuarios_ativo', { id: id, ativo: +b.dataset.v });
    chamada.then(function (r) {
      if (op === 'senha') senhaMostrada = mostraSenha('Nova senha de <b>' + esc(r.login) + '</b>.', r.senha);
      carregaUsuarios();
    }).catch(function (er) { msg.className = 'msg erro'; msg.textContent = er.message; });
  });

  // ============================================================ peças usadas por analise.js
  window.Painel = {
    $: $, $$: $$, esc: esc, n: n, pct: pct, dur: dur, dataHora: dataHora, hora: hora, iso: iso, api: api, estado: estado,
    cartao: cartao, tabela: tabela, lk: lk, menuLado: menuLado, detAttr: detAttr, tileDet: tileDet, tileEstatico: tileEstatico,
    grafEmpilhado: grafEmpilhado, barrasH: barrasH, intervalo: intervalo, abreDetalhe: abreDetalhe,
    DESFECHO: DESFECHO, GRUPO: GRUPO, RESTRITO: RESTRITO
  };

  // ============================================================ inicio
  var inicial = (location.hash || '#vivo').substr(1);
  mostraAba($('#aba-' + inicial) ? inicial : primeiraAba());
  if (!abaAoVivo()) atualizaVivo();
})();
