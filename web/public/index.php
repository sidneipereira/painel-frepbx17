<?php
require '/opt/painel-telefonia/web/lib.php';
exige_login_pagina();
$v = '50';
$esc = escopo();
$nome = $_SESSION['nome'];
$partes = preg_split('/\s+/', trim($nome));
$iniciais = mb_strtoupper(mb_substr($partes[0], 0, 1, 'UTF-8') . (count($partes) > 1 ? mb_substr(end($partes), 0, 1, 'UTF-8') : ''), 'UTF-8');
?><!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="csrf" content="<?= h(token_csrf()) ?>">
<title>Painel de Telefonia</title>
<link rel="stylesheet" href="app.css?v=<?= $v ?>">
</head>
<body data-admin="<?= eh_admin() ? '1' : '0' ?>" data-perfil="<?= h($_SESSION['perfil']) ?>" data-config="<?= pode_configurar() ? '1' : '0' ?>" data-restrito="<?= $esc ? '1' : '0' ?>" data-escuta="<?= pode('escuta') ? '1' : '0' ?>" data-ramais="<?= pode('ramais') ? '1' : '0' ?>">
<header class="topo">
  <div class="marca">
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1A17 17 0 0 1 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.3.2 2.5.6 3.6.1.3 0 .7-.2 1l-2.3 2.2z"/></svg>
    <span>Painel de Telefonia</span>
  </div>
  <nav class="abas" role="tablist">
    <?php foreach (abas_todas() as $k => $rot): if ($k !== 'ramais' && pode($k)): /* Ramais: item do menu do Ao vivo; cadastro em Configurações */ ?><button role="tab" data-aba="<?= $k ?>"><?= h($rot) ?></button><?php endif; endforeach; ?>
    <?php if (pode_configurar()): ?><button role="tab" data-aba="config">Configurações</button><?php endif; ?>
  </nav>
  <div class="direita">
    <?php if ($esc): ?><span class="escopo" title="Você vê apenas os dados destas filas">Filas: <?= h(implode(', ', $esc['nomes'])) ?></span><?php endif; ?>
    <span id="relogio" class="relogio"></span>
    <button id="tema" class="icone" title="Alternar tema claro/escuro" aria-label="Alternar tema">◐</button>
    <div class="menu-usuario">
      <button id="btn-usuario" class="avatar" aria-haspopup="true" aria-expanded="false" title="<?= h($nome) ?>"><?= h($iniciais) ?></button>
      <div id="menu-usuario" class="menu" hidden>
        <div class="menu-cab"><b><?= h($nome) ?></b><span><?= h($_SESSION['login']) ?> · <?= h(mb_strtolower(perfis()[perfil_valido($_SESSION['perfil'])], 'UTF-8')) ?></span></div>
        <button id="btn-trocar-senha">Trocar minha senha</button>
        <a href="sair.php">Sair</a>
      </div>
    </div>
  </div>
</header>

<main>
  <?php if (pode('vivo')): ?><section id="aba-vivo" class="aba" hidden><p class="vazio">Carregando…</p></section><?php endif; ?>
  <?php if (pode('filas')): ?><section id="aba-filas" class="aba" hidden></section><?php endif; ?>
  <?php if (pode('entrada')): ?><section id="aba-entrada" class="aba" hidden><div class="lay">
    <aside class="fd-lista lay-menu" aria-label="Período"><div class="fd-rot">Período</div><div class="filtros" data-alvo="entrada"></div></aside>
    <div class="lay-main" id="entrada-corpo"></div>
  </div></section><?php endif; ?>
  <?php if (pode('saida')): ?><section id="aba-saida" class="aba" hidden><div class="lay">
    <aside class="fd-lista lay-menu" aria-label="Período"><div class="fd-rot">Período</div><div class="filtros" data-alvo="saida"></div></aside>
    <div class="lay-main" id="saida-corpo"></div>
  </div></section><?php endif; ?>
  <?php if (pode('analise')): ?><section id="aba-analise" class="aba" hidden></section><?php endif; ?>
  <?php if (pode_configurar()): ?><section id="aba-config" class="aba" hidden><p class="vazio">Carregando…</p></section><?php endif; ?>
</main>

<div id="gaveta-fundo" class="gaveta-fundo" hidden></div>
<aside id="gaveta" class="gaveta" hidden aria-labelledby="gaveta-titulo" role="dialog">
  <div class="gaveta-cab"><h2 id="gaveta-titulo"></h2><button class="icone" id="gaveta-fechar" aria-label="Fechar">✕</button></div>
  <div id="gaveta-corpo" class="gaveta-corpo"></div>
</aside>

<div id="modal-senha" class="modal-fundo" hidden>
  <form class="modal" id="form-senha" autocomplete="off">
    <h2>Trocar minha senha</h2>
    <label>Senha atual <input type="password" name="atual" required autocomplete="current-password"></label>
    <label>Nova senha <small>(mínimo 8 caracteres)</small> <input type="password" name="nova" required minlength="8" autocomplete="new-password"></label>
    <label>Repita a nova senha <input type="password" name="nova2" required minlength="8" autocomplete="new-password"></label>
    <p class="msg" role="status"></p>
    <div class="acoes"><button type="button" class="sec" data-fechar>Cancelar</button><button type="submit">Salvar</button></div>
  </form>
</div>

<?php if (pode('escuta')): ?>
<div id="modal-escuta" class="modal-fundo" hidden>
  <form class="modal" id="form-escuta" autocomplete="off">
    <h2>Escutar ligação</h2>
    <p class="mudo" id="escuta-alvo"></p>
    <label>Seu ramal <input name="ramal" required inputmode="numeric" pattern="[0-9]{2,20}" maxlength="20" placeholder="ex.: 1001"></label>
    <p class="mudo escuta-nota">O seu ramal vai tocar. Ao atender, você ouve o cliente e o atendente, sem poder falar.
      O atendente não é avisado. A escuta acaba quando você desliga ou quando a ligação termina, e fica registrada na auditoria.</p>
    <p class="msg" role="status"></p>
    <div class="acoes"><button type="button" class="sec" data-fechar>Cancelar</button><button type="submit">Chamar meu ramal</button></div>
  </form>
</div>
<?php endif; ?>
<div id="dica" role="tooltip" hidden></div>
<script src="app.js?v=<?= $v ?>"></script>
<?php if (pode('vivo') || pode_configurar()): ?><script src="supervisor.js?v=<?= $v ?>"></script><?php endif; ?>
<?php if (pode('ramais') && pode_configurar()): ?><script src="ramais.js?v=<?= $v ?>"></script><?php endif; ?>
<?php if (eh_admin()): ?><script src="filas-cfg.js?v=<?= $v ?>"></script><?php endif; ?>
<?php if (pode_configurar()): ?><script src="config.js?v=<?= $v ?>"></script><?php endif; ?>
<?php if (pode('analise')): ?><script src="analise.js?v=<?= $v ?>"></script><?php endif; ?>
</body>
</html>
