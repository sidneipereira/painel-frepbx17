<?php
// Cadastro de usuarios do painel (somente pela linha de comando, como root).
//   php /opt/painel-telefonia/usuario.php criar <login> "<Nome>" [admin]
//   php /opt/painel-telefonia/usuario.php senha <login>        (gera nova senha)
//   php /opt/painel-telefonia/usuario.php desativar <login>
//   php /opt/painel-telefonia/usuario.php ativar <login>
//   php /opt/painel-telefonia/usuario.php listar
if (php_sapi_name() !== 'cli') { exit(1); }

$c = parse_ini_file('/etc/painel-telefonia/coletor.ini', true);
$c = $c['coletor'];
$db = new PDO('mysql:host=localhost;dbname=painel;charset=utf8', $c['db_usuario'], $c['db_senha'],
              array(PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION));

function gera_senha() {
    $alf = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    $b = openssl_random_pseudo_bytes(14);
    $s = '';
    for ($i = 0; $i < 14; $i++) $s .= $alf[ord($b[$i]) % strlen($alf)];
    return $s;
}
function hash_senha($s) {
    $sal = substr(strtr(base64_encode(openssl_random_pseudo_bytes(16)), '+', '.'), 0, 22);
    return crypt($s, '$2y$10$' . $sal);
}

$acao = isset($argv[1]) ? $argv[1] : '';
$login = isset($argv[2]) ? $argv[2] : '';
switch ($acao) {
    case 'criar':
        if (!preg_match('/^[a-zA-Z0-9._-]{3,40}$/', $login)) { fwrite(STDERR, "login invalido\n"); exit(1); }
        $nome = isset($argv[3]) ? $argv[3] : $login;
        $s = gera_senha();
        $perfil = (isset($argv[4]) && $argv[4] === 'admin') ? 'admin' : 'usuario';
        $db->prepare("INSERT INTO usuarios (login, nome, perfil, hash, criado) VALUES (?, ?, ?, ?, NOW())")->execute(array($login, $nome, $perfil, hash_senha($s)));
        echo "Usuario: $login\nSenha:   $s\n";
        break;
    case 'senha':
        $s = gera_senha();
        $st = $db->prepare("UPDATE usuarios SET hash = ? WHERE login = ?");
        $st->execute(array(hash_senha($s), $login));
        if (!$st->rowCount()) { fwrite(STDERR, "usuario nao encontrado\n"); exit(1); }
        echo "Usuario: $login\nSenha:   $s\n";
        break;
    case 'desativar':
    case 'ativar':
        $db->prepare("UPDATE usuarios SET ativo = ? WHERE login = ?")->execute(array($acao === 'ativar' ? 1 : 0, $login));
        echo "ok\n";
        break;
    case 'listar':
        foreach ($db->query("SELECT login, nome, ativo, criado, ultimo_acesso FROM usuarios ORDER BY login") as $r) {
            printf("%-20s %-30s %s  criado %s  ultimo acesso %s\n", $r['login'], $r['nome'], $r['ativo'] ? 'ativo  ' : 'inativo', $r['criado'], $r['ultimo_acesso'] ?: '-');
        }
        break;
    default:
        fwrite(STDERR, "uso: usuario.php criar|senha|desativar|ativar|listar [login] [nome]\n");
        exit(1);
}
