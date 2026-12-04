// Aba "Configurações": menu lateral com Limites e metas (Administrador e Supervisor; o desenho e o salvar ficam em
// supervisor.js), Filas do FreePBX (só Administrador; desenhadas por filas-cfg.js), Ramais e Novo ramal (quem tem a
// permissão Ramais; Novo ramal só Administrador; desenhados por ramais.js) e Usuários (só Administrador: lista, novo usuário e auditoria das escutas, desenhados por app.js).
(function () {
  'use strict';
  var P = window.Painel, sec = document.getElementById('aba-config');
  if (!P || !sec) return;
  var $ = P.$;
  var ADMIN = document.body.dataset.admin === '1';
  var SECOES = [
    { k: 'limites', nome: 'Limites e metas', det: ADMIN ? 'alertas, SLA e Ver tela' : 'alertas das suas filas e Ver tela' },
    { k: 'filas', nome: 'Filas', det: 'nome e membros, gravados no FreePBX', filas: true, admin: true },
    { k: 'rm-cadastro', nome: 'Ramais', det: 'nome e tipo, gravados no FreePBX', ramais: true },
    { k: 'rm-novo', nome: 'Novo ramal', det: 'ramal PJSIP no FreePBX', ramais: true, admin: true },
    { k: 'usu-lista', nome: 'Usuários', det: 'acessos ao painel', admin: true },
    { k: 'usu-novo', nome: 'Novo usuário', det: 'criar um acesso', admin: true },
    { k: 'usu-escutas', nome: 'Escutas de ligações', det: 'auditoria das escutas', admin: true }
  ].filter(function (s) { return (ADMIN || !s.admin) && (!s.ramais || !!window.PainelRamaisCad) && (!s.filas || !!window.PainelFilasCfg); });
  var atual = localStorage.getItem('painel-config-sec') || 'limites';
  if (!SECOES.some(function (s) { return s.k === atual; })) atual = 'limites';
  var limDesenhado = false;

  function mostra() {
    SECOES.forEach(function (s) { s.sel = s.k === atual; });
    sec.innerHTML = '<div class="lay">' + P.menuLado('Configurações', SECOES, 'data-cfg-sec') +
      '<div class="lay-main"><div id="cfg-lim"' + (atual === 'limites' ? '' : ' hidden') + '><p class="vazio">Carregando…</p></div>' +
      '<div id="cfg-filas"' + (atual === 'filas' ? '' : ' hidden') + '></div>' +
      '<div id="cfg-ramais"' + (atual.substr(0, 3) === 'rm-' ? '' : ' hidden') + '></div>' +
      '<div id="aba-usuarios"' + (atual.substr(0, 4) === 'usu-' ? '' : ' hidden') + '></div></div></div>';
    limDesenhado = false;
    if (atual === 'limites') desenha();
    else if (atual === 'filas') window.PainelFilasCfg.mostra($('#cfg-filas'));
    else if (atual.substr(0, 3) === 'rm-') window.PainelRamaisCad.mostra($('#cfg-ramais'), atual.substr(3));
    else P.mostraUsuarios(atual.substr(4));
  }
  // chamado a cada atualizacao do ao vivo: os limites sao desenhados uma vez (para nao apagar o que se digita)
  function desenha() {
    if (P.aba() !== 'config' || atual !== 'limites' || limDesenhado) return;
    var el = $('#cfg-lim');
    if (!el) return;
    if (!window.PainelSupervisor || !window.PainelSupervisor.limites) { el.innerHTML = '<div class="aviso">Limites e metas indisponível para o seu usuário.</div>'; limDesenhado = true; return; }
    if (window.PainelSupervisor.limites(el)) limDesenhado = true;
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('[data-cfg-sec]') : null;
    if (!b) return;
    atual = b.getAttribute('data-cfg-sec'); localStorage.setItem('painel-config-sec', atual);
    mostra();
  });

  window.PainelConfig = { mostra: mostra, desenha: desenha };
  if (P.aba() === 'config') mostra();
})();
