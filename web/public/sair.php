<?php
require '/opt/painel-telefonia/web/lib.php';
sessao();
$_SESSION = array();
session_destroy();
header('Location: login.php');
