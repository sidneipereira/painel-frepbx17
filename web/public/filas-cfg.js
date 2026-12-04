// Aba "Configurações" > Filas (só Administrador): nome e membros de cada fila do FreePBX, gravados no próprio FreePBX
// (api.php > freepbx.php), e o que muda lá aparece aqui. Estratégia, tempo de toque, destino e música ficam no FreePBX.
// O menu e a troca de seção ficam em config.js, que chama window.PainelFilasCfg.mostra(elemento).
// Os números ao vivo e do dia das filas ficam nas abas Ao vivo, Filas e Análise.
(function () {
  'use strict';
  var P = window.Painel;
  if (!P || document.body.dataset.admin !== '1') return;
  var $ = P.$, esc = P.esc, cartao = P.cartao, tabela = P.tabela;

  var sec = null, cfg = null, carregando = false, erroCfg = '';
  var sel = '';   // '' = lista; senao o numero da fila em edicao
  var marcados = {}, busca = '', msgTopo = '', salvando = false, sujo = false;

  function ativo() { return sec && document.body.contains(sec) && P.aba() === 'config'; }
  function carrega() {
    if (carregando) return;
    carregando = true;
    P.api({ f: 'filas_freepbx' }).then(function (d) { cfg = d; erroCfg = ''; })
      .catch(function (e) { erroCfg = e.message; })
      .then(function () { carregando = false; desenha(); });
  }
  // sempre relê: o FreePBX pode ter mudado
  function mostra(el) { sec = el; sel = ''; cfg = null; carrega(); desenha(); }

  function filaEm(f) { return cfg.filas.filter(function (q) { return String(q.fila) === String(f); })[0] || null; }
  function nomeRamal(r) { var x = cfg.ramais.filter(function (y) { return y.ramal === r; })[0]; return x ? x.nome : r; }

  function desenha() {
    if (!ativo()) return;
    if (!cfg) { sec.innerHTML = erroCfg ? '<div class="aviso">' + esc(erroCfg) + '</div>' : '<p class="vazio">Carregando…</p>'; return; }
    if (sel && !filaEm(sel)) sel = '';
    var topo = msgTopo ? '<div class="senha-nova sq-msg">' + msgTopo + '</div>' : '';
    msgTopo = '';
    if (!sel) { sec.innerHTML = topo + lista(); return; }
    marcados = {}; filaEm(sel).ramais.forEach(function (r) { marcados[r] = true; });
    busca = ''; sujo = false;
    sec.innerHTML = topo + formulario();
    ligaFormulario();
  }

  function lista() {
    var av = (cfg.avisos || []).map(function (x) { return '<div class="sq-aviso ' + esc(x.nivel) + '">' + esc(x.texto) + '</div>'; }).join('');
    var tab = tabela([
      { t: 'Fila', v: function (q) { return '<button type="button" class="lk" data-fc-sel="' + esc(q.fila) + '"><b>' + esc(q.nome) + '</b></button>'; } },
      { t: 'Número', v: function (q) { return esc(q.fila); } },
      { t: 'Ramais', n: 1, v: function (q) { return q.ramais.length; } },
      { t: 'Quem está', semOrd: 1, v: function (q) {
        return '<span class="sq-quem">' + q.ramais.map(function (r) { return esc(r) + ' ' + esc(nomeRamal(r)); }).join(' · ') + '</span>';
      } }
    ], cfg.filas, 'Nenhuma fila no FreePBX.');
    return (av ? '<div class="sq-avisos">' + av + '</div>' : '') +
      cartao('Filas do FreePBX', '<div class="rolagem">' + tab + '</div>', { semPad: true, sub: 'clique numa fila para editar · fila nova: crie no FreePBX; ela aparece aqui sozinha' });
  }

  function formulario() {
    var q = filaEm(sel);
    return '<p><button type="button" class="btn peq" data-fc-sel="">‹ Todas as filas</button></p>' +
      cartao('Fila do FreePBX · ' + q.nome + ' (' + q.fila + ')',
      '<form class="sq-form" id="fc-form" autocomplete="off">' +
      '<div class="sq-campos"><label>Nome da fila <input name="nome" required maxlength="50" value="' + esc(q.nome) + '"></label>' +
      '<label>Número <input value="' + esc(q.fila) + '" disabled></label></div>' +
      '<div class="sub-rot">Ramais <span class="mudo" id="fc-qtd"></span></div>' +
      '<div class="sq-filtro"><input type="search" id="fc-busca" placeholder="buscar ramal ou nome"></div>' +
      '<div class="sq-ramais" id="fc-ramais"></div>' +
      '<p class="mudo sq-nota">Grava direto no FreePBX e aplica a configuração (como o botão "Apply Config"). Estratégia, tempo de toque, destino e música continuam no FreePBX.</p>' +
      '<p class="msg" id="fc-msg" role="status"></p>' +
      '<div class="linha-acoes"><button class="btn pri" type="submit">Salvar no FreePBX</button>' +
      '<button class="btn" type="button" data-fc-op="desfazer">Desfazer alterações</button></div></form>');
  }
  // caixa compacta: "1010 - Emily Diniz", com as outras filas do ramal na dica
  function desenhaRamais() {
    var el = $('#fc-ramais');
    if (!el) return;
    var b = busca.toLowerCase();
    var l = cfg.ramais.filter(function (r) { return !b || r.ramal.indexOf(b) >= 0 || r.nome.toLowerCase().indexOf(b) >= 0; });
    l.sort(function (x, y) { return (!marcados[x.ramal] - !marcados[y.ramal]) || (+x.ramal - +y.ramal); });
    el.innerHTML = l.length ? l.map(function (r) {
      var dica = r.ramal + ' - ' + r.nome + (r.filas.length ? ' · filas: ' + r.filas.join(', ') : '');
      return '<label class="sq-ramal' + (marcados[r.ramal] ? ' on' : '') + '" title="' + esc(dica) + '"><input type="checkbox" value="' + esc(r.ramal) + '"' + (marcados[r.ramal] ? ' checked' : '') + '>' +
        '<span class="sq-r-txt"><b>' + esc(r.ramal) + '</b> - ' + esc(r.nome) + '</span></label>';
    }).join('') : '<p class="vazio">Nenhum ramal com esse filtro.</p>';
    contaMarcados();
  }
  function contaMarcados() {
    var q = Object.keys(marcados).length, qtd = $('#fc-qtd');
    if (qtd) qtd.textContent = '(' + q + ' marcado' + (q === 1 ? '' : 's') + ')';
  }
  function ligaFormulario() {
    desenhaRamais();
    var f = $('#fc-form');
    $('#fc-busca').addEventListener('input', function (e) { busca = e.target.value.trim(); desenhaRamais(); });
    f.addEventListener('input', function (e) { if (e.target.id !== 'fc-busca') sujo = true; });
    $('#fc-ramais').addEventListener('change', function (e) {
      var r = e.target.value;
      if (e.target.checked) marcados[r] = true; else delete marcados[r];
      e.target.closest('.sq-ramal').classList.toggle('on', e.target.checked);
      sujo = true; contaMarcados();
    });
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      if (salvando) return;
      var msg = $('#fc-msg'), bt = $('[type=submit]', f), nome = f.elements.nome.value;
      salvando = true; bt.disabled = true;
      msg.className = 'msg'; msg.textContent = 'Gravando no FreePBX e aplicando a configuração… (alguns segundos)';
      P.apiPost('fila_freepbx_salvar', { fila: sel, nome: nome, ramais: Object.keys(marcados) }).then(function (r) {
        msgTopo = 'Fila <b>' + esc(nome) + '</b> ' + (r.mudou && r.mudou.length ? 'gravada no FreePBX e aplicada: ' + esc(r.mudou.join('; ')) + '.' : 'sem mudanças.');
        salvando = false; sujo = false; cfg = null; carrega();
      }).catch(function (er) { salvando = false; bt.disabled = false; msg.className = 'msg erro'; msg.textContent = er.message; });
    });
  }

  document.addEventListener('click', function (e) {
    if (!ativo() || !e.target.closest) return;
    var b = e.target.closest('[data-fc-sel]');
    if (b) {
      var alvo = b.getAttribute('data-fc-sel');
      if (alvo === sel) return;
      // alteracao nao salva: pede um segundo clique
      if (sujo && b.dataset.conf !== '1') { b.dataset.conf = '1'; var m = $('#fc-msg'); if (m) { m.className = 'msg erro'; m.textContent = 'Há alterações não salvas. Clique de novo para sair sem salvar.'; } return; }
      sel = alvo; desenha(); return;
    }
    var o = e.target.closest('[data-fc-op]');
    if (o && o.getAttribute('data-fc-op') === 'desfazer') desenha();
  });

  window.PainelFilasCfg = { mostra: mostra };
})();
