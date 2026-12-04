// Aba "Configurações" > Ramais (nome e tipo de cada ramal) e Novo ramal: o menu e a troca de secao ficam em config.js,
// que chama window.PainelRamaisCad.mostra(elemento, 'cadastro' | 'novo'). A situacao ao vivo dos ramais fica em
// Ao vivo > Ramais (app.js + supervisor.js).
// Cadastro e Novo ramal gravam no FreePBX (api.php > freepbx.php): o ramal aparece na tela de Extensions do FreePBX e o
// que for mudado la aparece aqui. Só os campos basicos; o resto (codecs, NAT, correio de voz...) se ajusta no FreePBX.
// Tipo = contexto do ramal no FreePBX. Os tipos oferecidos vem de ramal_contextos no painel.ini (padrao: from-internal).
(function () {
  'use strict';
  var P = window.Painel, sec = null;   // sec: o elemento que config.js entrega
  if (!P) return;
  var $ = P.$, esc = P.esc, cartao = P.cartao, tabela = P.tabela;
  var secao = 'cadastro';
  var cad = null, erro = '', carregando = false, editando = '', busca = '', filtroTipo = '', criado = null, msg = '';
  var TIPO = {};   // contexto -> rotulo (cad.tipos)
  function tipos() { return (cad && cad.tipos) || []; }
  var ADMIN = document.body.dataset.admin === '1';

  // sec continua no documento enquanto a secao de Configuracoes estiver aberta
  function ativo() { return sec && document.body.contains(sec) && P.aba() === 'config'; }

  function carrega() {
    if (carregando) return;
    carregando = true;
    P.api({ f: 'ramais_cadastro' }).then(function (d) { cad = d; erro = ''; TIPO = {}; tipos().forEach(function (t) { TIPO[t.ctx] = t.nome; }); }).catch(function (e) { erro = e.message; })
      .then(function () { carregando = false; desenha(); });
  }
  function desenha() {
    if (!ativo()) return;
    if (!cad && !erro) { sec.innerHTML = '<div id="rm-cad"><p class="vazio">Carregando…</p></div>'; carrega(); return; }
    sec.innerHTML = '<div id="rm-cad">' + (erro ? '<div class="aviso">' + esc(erro) + '</div>' : secao === 'novo' ? novo() : cadastro()) + '</div>' +
      '<p class="mudo" style="margin-top:10px">Ajustes avançados do ramal: no FreePBX. Situação de cada ramal agora: Ao vivo › Ramais.</p>';
    if (secao === 'novo') ligaNovo();
    else ligaCadastro();
    msg = '';
  }

  // ---------------------------------------------------------------- cadastro
  function cadastro() {
    var b = busca.toLowerCase();
    var l = cad.ramais.filter(function (r) {
      if (filtroTipo && r.tipo !== filtroTipo) return false;
      return !b || r.ramal.indexOf(b) >= 0 || r.nome.toLowerCase().indexOf(b) >= 0;
    });
    var conta = function (t) { return cad.ramais.filter(function (r) { return r.tipo === t; }).length; };
    var tab = tabela([
      { t: 'Ramal', v: function (r) { return '<b>' + esc(r.ramal) + '</b>'; } },
      { t: 'Nome', v: function (r) {
        return editando === r.ramal ? '<input class="rm-ed-nome" maxlength="50" value="' + esc(r.nome) + '" aria-label="Nome do ramal ' + esc(r.ramal) + '">' : esc(r.nome);
      } },
      { t: 'Tipo', v: function (r) {
        if (editando === r.ramal && r.tipo !== 'outro' && tipos().length > 1) return '<select class="rm-ed-tipo" aria-label="Tipo do ramal ' + esc(r.ramal) + '">' +
          tipos().map(function (t) { return '<option value="' + esc(t.ctx) + '"' + (t.ctx === r.tipo ? ' selected' : '') + '>' + esc(t.nome) + '</option>'; }).join('') + '</select>';
        return r.tipo === 'outro' ? '<span class="mudo">' + esc(r.contexto || r.tech) + '</span>' : '<span class="etiqueta">' + esc(TIPO[r.tipo] || r.tipo) + '</span>';
      } },
      { t: 'Filas do FreePBX', v: function (r) { return r.filas.length ? esc(r.filas.join(', ')) : '<span class="mudo">—</span>'; } },
      { t: '', semOrd: 1, v: function (r) {
        if (!cad.pode_editar) return '';
        if (editando === r.ramal) return '<div class="linha-acoes"><button class="btn peq pri" type="button" data-rm-op="salvar" data-r="' + esc(r.ramal) + '">Salvar no FreePBX</button>' +
          '<button class="btn peq" type="button" data-rm-op="cancelar">Cancelar</button></div>';
        return '<button class="btn peq" type="button" data-rm-op="editar" data-r="' + esc(r.ramal) + '">Editar</button>';
      } }
    ], l, 'Nenhum ramal com esse filtro.');
    return (msg ? '<div class="senha-nova sq-msg">' + msg + '</div>' : '') +
      (cad.aplicar_pendente ? '<div class="sq-aviso alerta" style="margin-bottom:12px">O FreePBX tem alterações não aplicadas (botão "Apply Config" no FreePBX).</div>' : '') +
      cartao('Cadastro de ramais', '<div class="filtros an-filtros rm-filtros" style="padding:12px 16px 4px"><label>Buscar <input type="search" id="rm-cad-busca" value="' + esc(busca) + '" placeholder="ramal ou nome"></label>' +
        (tipos().length > 1 ? '<label>Tipo <select id="rm-cad-tipo"><option value="">Todos (' + cad.ramais.length + ')</option>' +
          tipos().map(function (t) { return '<option value="' + esc(t.ctx) + '"' + (filtroTipo === t.ctx ? ' selected' : '') + '>' + esc(t.nome) + ' (' + conta(t.ctx) + ')</option>'; }).join('') + '</select></label>' : '') + '</div>' +
        '<p class="msg" id="rm-cad-msg" role="status" style="padding:0 16px"></p><div class="rolagem">' + tab + '</div>',
        { semPad: true, sub: 'tipo = contexto do ramal no FreePBX (' + tipos().map(function (t) { return t.nome + ': ' + t.ctx; }).join(' · ') + ')' });
  }
  function ligaCadastro() {
    var bq = $('#rm-cad-busca'), tp = $('#rm-cad-tipo');
    if (bq) bq.addEventListener('input', function () { busca = bq.value.trim(); var pos = bq.selectionStart; desenha(); var n = $('#rm-cad-busca'); n.focus(); n.setSelectionRange(pos, pos); });
    if (tp) tp.addEventListener('change', function () { filtroTipo = tp.value; desenha(); });
    var ed = $('.rm-ed-nome', sec);
    if (ed) ed.focus();
  }

  // ---------------------------------------------------------------- novo ramal
  function sugestao() {
    var usados = {};
    cad.ramais.forEach(function (r) { usados[r.ramal] = true; });
    return usados;
  }
  function novo() {
    var ok = criado ? '<div class="senha-nova sq-msg"><b>Ramal ' + esc(criado.ramal) + ' criado no FreePBX</b> (' + esc(criado.nome) + ', ' + esc(TIPO[criado.tipo] || criado.tipo) + ').<br>' +
      'Para configurar o telefone ou softphone: servidor <code>' + esc(cad.servidor) + '</code> · usuário <code>' + esc(criado.ramal) + '</code> · senha <code>' + esc(criado.senha) + '</code> ' +
      '<button class="btn peq" type="button" data-copiar="' + esc(criado.senha) + '">Copiar senha</button><br>' +
      '<span class="mudo">Anote agora: a senha não aparece de novo aqui (no FreePBX: Applications › Extensions › ' + esc(criado.ramal) + ' › Secret). ' +
      'Para pôr o ramal numa fila, use Configurações › Filas.</span></div>' : '';
    criado = null;
    return ok + cartao('Novo ramal', '<form class="sq-form" id="rm-novo" autocomplete="off">' +
      '<div class="sq-campos"><label>Ramal <input name="ramal" required inputmode="numeric" pattern="[1-9][0-9]{1,5}" maxlength="6" placeholder="ex.: 1070">' +
      '<small class="mudo" id="rm-novo-livre"></small></label>' +
      '<label>Nome <input name="nome" required maxlength="50" placeholder="nome do atendente"></label>' +
      '<label>Senha do ramal <input name="senha" maxlength="40" pattern="[A-Za-z0-9]{12,40}" placeholder="em branco = gerar" autocomplete="new-password">' +
      '<small class="mudo">12 a 40 letras e números</small></label></div>' +
      (tipos().length > 1 ? '<fieldset class="rm-tipo"><legend>Tipo (contexto do ramal)</legend>' + tipos().map(function (t, i) {
        return '<label class="chk"><input type="radio" name="tipo" value="' + esc(t.ctx) + '"' + (i ? '' : ' checked') + '> <b>' + esc(t.nome) + '</b> <span class="mudo">— contexto ' + esc(t.ctx) + '</span></label>';
      }).join('') + '</fieldset>' : '<input type="hidden" name="tipo" value="' + esc(tipos().length ? tipos()[0].ctx : 'from-internal') + '">') +
      '<p class="mudo sq-nota">Cria o ramal PJSIP no FreePBX com o padrão do FreePBX (o mesmo do "Quick Create Extension") e aplica a configuração. ' +
      'Correio de voz, codecs, NAT, gravação e o resto: ajuste no FreePBX, se precisar.</p>' +
      '<p class="msg" id="rm-novo-msg" role="status"></p>' +
      '<div class="linha-acoes"><button class="btn pri" type="submit">Criar no FreePBX</button></div></form>');
  }
  function ligaNovo() {
    var f = $('#rm-novo');
    if (!f) return;
    var usados = sugestao(), aviso = $('#rm-novo-livre');
    f.elements.ramal.addEventListener('input', function () {
      var v = f.elements.ramal.value;
      aviso.textContent = !v ? '' : usados[v] ? 'já existe' : 'livre';
      aviso.className = usados[v] ? 'espera-alta' : 'mudo';
    });
    f.elements.ramal.focus();
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var m = $('#rm-novo-msg'), bt = $('[type=submit]', f);
      var dados = { ramal: f.elements.ramal.value.trim(), nome: f.elements.nome.value, tipo: f.elements.tipo.value, senha: f.elements.senha.value };
      if (usados[dados.ramal]) { m.className = 'msg erro'; m.textContent = 'O ramal ' + dados.ramal + ' já existe.'; return; }
      bt.disabled = true; m.className = 'msg'; m.textContent = 'Criando no FreePBX e aplicando a configuração… (alguns segundos)';
      P.apiPost('ramal_criar', dados).then(function (r) {
        criado = { ramal: r.ramal, nome: dados.nome, tipo: dados.tipo, senha: r.senha };
        cad = null; carrega(); P.atualizaVivo();
      }).catch(function (er) { bt.disabled = false; m.className = 'msg erro'; m.textContent = er.message; });
    });
  }

  // ---------------------------------------------------------------- cliques
  document.addEventListener('click', function (e) {
    if (!ativo() || !e.target.closest) return;
    var o = e.target.closest('[data-rm-op]');
    if (!o) return;
    var op = o.getAttribute('data-rm-op');
    if (op === 'editar') { editando = o.getAttribute('data-r'); desenha(); }
    else if (op === 'cancelar') { editando = ''; desenha(); }
    else if (op === 'salvar') {
      var r = o.getAttribute('data-r'), m = $('#rm-cad-msg'), nome = $('.rm-ed-nome', sec), tipo = $('.rm-ed-tipo', sec);
      var dados = { ramal: r, nome: nome.value };
      if (tipo) dados.tipo = tipo.value;
      o.disabled = true; m.className = 'msg'; m.textContent = 'Gravando no FreePBX e aplicando a configuração…';
      P.apiPost('ramal_editar', dados).then(function (x) {
        msg = 'Ramal <b>' + esc(r) + '</b>: ' + (x.mudou && x.mudou.length ? esc(x.mudou.join('; ')) + ' (gravado no FreePBX e aplicado).' : 'sem mudanças.');
        editando = ''; cad = null; carrega(); P.atualizaVivo();
      }).catch(function (er) { o.disabled = false; m.className = 'msg erro'; m.textContent = er.message; });
    }
  });

  // chamado por config.js ao abrir Configuracoes > Ramais ou Novo ramal (sempre recarrega do FreePBX)
  function mostra(el, s) {
    sec = el; secao = s === 'novo' && ADMIN ? 'novo' : 'cadastro'; editando = ''; cad = null; erro = '';
    desenha();
  }
  window.PainelRamaisCad = { mostra: mostra };
})();
