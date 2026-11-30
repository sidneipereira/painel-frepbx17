<?php
require '/opt/painel-telefonia/web/lib.php';
sessao();
$msg = '';
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $tk = isset($_POST['csrf']) ? $_POST['csrf'] : '';
    if (!compara($tk, token_csrf())) {
        $msg = 'Sessão expirada. Tente de novo.';
    } else {
        $r = tenta_login(trim(isset($_POST['login']) ? $_POST['login'] : ''), isset($_POST['senha']) ? $_POST['senha'] : '');
        if ($r === 'ok') { header('Location: ./'); exit; }
        $msg = $r === 'bloqueado' ? 'Muitas tentativas. Aguarde 15 minutos.' : 'Usuário ou senha inválidos.';
    }
}
if (logado()) { header('Location: ./'); exit; }
?><!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Painel de Telefonia · Entrar</title>
<link rel="stylesheet" href="app.css">
</head>
<body class="tela-login">
<form method="post" class="cartao login" autocomplete="on">
  <h1>Painel de Telefonia</h1>
  <p class="sub">Acompanhamento das ligações</p>
  <?php if ($msg): ?><p class="erro" role="alert"><?= h($msg) ?></p><?php endif; ?>
  <label>Usuário <input name="login" required autofocus autocomplete="username"></label>
  <label>Senha <input name="senha" type="password" required autocomplete="current-password"></label>
  <input type="hidden" name="csrf" value="<?= h(token_csrf()) ?>">
  <button type="submit">Entrar</button>
</form>
</body>
</html>
