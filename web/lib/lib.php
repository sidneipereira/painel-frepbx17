<?php
// Biblioteca comum do painel de telefonia (FreePBX 17, PHP 8.2). Fica fora da pasta publica.

define('PAINEL_INI', '/etc/painel-telefonia/painel.ini');
date_default_timezone_set(cfg('fuso', 'America/Sao_Paulo'));

function cfg($k, $padrao = null) {
    static $c = null;
    if ($c === null) {
        $c = @parse_ini_file(PAINEL_INI);
        if ($c === false) $c = array();
    }
    return isset($c[$k]) ? $c[$k] : $padrao;
}

function db() {
    static $pdo = null;
    if ($pdo === null) {
        $pdo = new PDO('mysql:host=localhost;dbname=painel;charset=utf8', cfg('db_usuario'), cfg('db_senha'),
            array(PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                  PDO::ATTR_EMULATE_PREPARES => false));
    }
    return $pdo;
}

function q($sql, $p = array()) {
    $st = db()->prepare($sql);
    $st->execute($p);
    return $st;
}

function h($s) { return htmlspecialchars((string)$s, ENT_QUOTES, 'UTF-8'); }

function sessao() {
    if (session_id() !== '') return;
    session_name('PAINELTEL');
    $https = !empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off';
    session_set_cookie_params(0, '/painel/', '', $https, true);
    session_start();
    // expira por inatividade (12 h, cobre um turno com a tela aberta)
    if (isset($_SESSION['uid']) && isset($_SESSION['visto']) && time() - $_SESSION['visto'] > 43200) {
        $_SESSION = array();
        session_destroy();
        session_start();
    }
    $_SESSION['visto'] = time();
}

function logado() {
    sessao();
    if (!isset($_SESSION['uid'])) return false;
    // confere a cada requisicao se o usuario continua ativo (o admin pode desativar ou mudar o perfil)
    $u = q("SELECT login, nome, perfil, filas, abas, ativo FROM usuarios WHERE id = ?", array($_SESSION['uid']))->fetch();
    if (!$u || !$u['ativo']) { $_SESSION = array(); session_destroy(); return false; }
    $_SESSION['perfil'] = $u['perfil'];
    $_SESSION['filas'] = $u['filas'];
    $_SESSION['abas'] = $u['abas'];
    $_SESSION['login'] = $u['login'];
    $_SESSION['nome'] = $u['nome'] !== '' ? $u['nome'] : $u['login'];
    return true;
}

// Perfis: Administrador (tudo), Supervisor (ve as telas e filas marcadas, escuta/ve tela se marcado, muda os alertas
// das filas dele e marca retornos) e Usuario (so visualiza as telas e filas marcadas).
function perfis() { return array('admin' => 'Administrador', 'supervisor' => 'Supervisor', 'usuario' => 'Usuário'); }
function perfil_valido($p) { return isset($p) && is_string($p) && array_key_exists($p, perfis()) ? $p : 'usuario'; }
function eh_admin() { return isset($_SESSION['perfil']) && $_SESSION['perfil'] === 'admin'; }
function eh_supervisor() { return isset($_SESSION['perfil']) && $_SESSION['perfil'] === 'supervisor'; }
// pode mudar alguma coisa (alertas das suas filas, retornos, caminho do tvnviewer); o Usuario so visualiza
function pode_configurar() { return eh_admin() || eh_supervisor(); }

// abas do painel e o que cada usuario pode abrir (administrador abre tudo)
function abas_todas() { return array('vivo' => 'Ao vivo', 'filas' => 'Filas', 'ramais' => 'Ramais (no Ao vivo)', 'entrada' => 'Entrantes', 'saida' => 'Saídas', 'analise' => 'Análise'); }
// permissoes que nao sao abas (marcadas junto com as telas, no mesmo campo usuarios.abas)
function permissoes_extras() { return array('escuta' => 'Escutar ligações (auditoria)'); }
function pode($aba) {
    if (eh_admin()) return true;
    if ($aba === 'escuta' && !eh_supervisor()) return false;   // escuta e ver tela: nunca para o Usuario
    $l = isset($_SESSION['abas']) ? explode(',', $_SESSION['abas']) : array();
    return in_array($aba, $l, true);
}

// Limites e metas do painel (cores de alerta, SLA). Valor padrao aqui; o administrador muda na tela
// (Configuracoes > Limites e metas), gravado na tabela config com a chave "lim.<nome>".
// nome => array(padrao, rotulo, unidade, minimo, maximo, explicacao, grupo)
// unidade 'filas' = lista de codigos de fila separados por virgula (texto, sem minimo/maximo)
// Comparacao: limites 'acima de' contam so o que passa do valor; 'a partir de' contam o proprio valor. Ver docs/INDICADORES.md.
// grupo: comum (vale igual para Dashboard, Filas e modo TV), dashboard (Ao vivo), ramais (aba Ramais)
function limites_def() {
    return array(
        'sla_segundos'           => array(30, 'Nível de serviço: tempo', 's', 5, 900, 'Atendida no prazo = atendida na fila com espera até este tempo. Vale para o SLA de todas as telas (Ao vivo, Filas, Entrantes e Análise).', 'comum'),
        'sla_meta'               => array(80, 'Nível de serviço: meta', '%', 1, 100, 'Atendidas no prazo ÷ elegíveis. Igual ou acima da meta: normal (verde).', 'comum'),
        'sla_critico'            => array(70, 'Nível de serviço: crítico abaixo de', '%', 0, 100, 'Entre este valor e a meta: atenção (amarelo). Abaixo: crítico (vermelho).', 'comum'),
        'sla_ignorar_abandono_s' => array(5, 'Abandono curto: ignorar até', 's', 0, 60, 'Abandonos com espera menor que isto saem da base (elegíveis = oferecidas − abandonos curtos) do nível de serviço, da taxa de atendimento e da taxa de abandono (0 = contar todos).', 'comum'),
        'amostra_minima'         => array(10, 'Mínimo de chamadas para alertar', 'chamadas', 1, 100, 'Com menos chamadas elegíveis que isto, as taxas e médias aparecem, mas não ficam amarelas nem vermelhas.', 'comum'),
        'aguardando_atencao'     => array(3, 'Aguardando: atenção a partir de', 'chamadas', 1, 100, 'Chamadas na fila ao mesmo tempo.', 'comum'),
        'aguardando_critico'     => array(6, 'Aguardando: crítico a partir de', 'chamadas', 1, 200, '', 'comum'),
        'espera_atencao_s'       => array(30, 'Espera agora: atenção a partir de', 's', 5, 3600, 'Tempo de quem está aguardando na fila neste momento (cor ao vivo e aviso sonoro).', 'comum'),
        'espera_critico_s'       => array(60, 'Espera agora: crítico a partir de', 's', 10, 7200, 'Também é o limite de alerta por chamada da aba Filas.', 'comum'),
        'atendimento_meta'       => array(95, 'Taxa de atendimento: meta', '%', 1, 100, 'Atendidas ÷ elegíveis (oferecidas na fila − abandonos curtos). Igual ou acima da meta: normal.', 'comum'),
        'atendimento_critico'    => array(90, 'Taxa de atendimento: crítico abaixo de', '%', 0, 100, 'Entre este valor e a meta: atenção.', 'comum'),
        'abandono_atencao'       => array(5, 'Abandono: atenção acima de', '%', 0, 100, 'Abandonos (sem os curtos) ÷ elegíveis. Até este valor: normal; acima: atenção.', 'comum'),
        'abandono_critico'       => array(10, 'Abandono: crítico acima de', '%', 0, 100, '', 'comum'),
        'asa_atencao_s'          => array(30, 'Espera média (ASA): atenção acima de', 's', 1, 3600, 'Soma da espera das atendidas na fila ÷ atendidas na fila.', 'comum'),
        'asa_critico_s'          => array(60, 'Espera média (ASA): crítico acima de', 's', 1, 7200, '', 'comum'),
        'transf_atencao'         => array(10, 'Transferência: atenção acima de', '%', 0, 100, 'Atendidas que o atendente transferiu ÷ atendidas, sem as filas da lista abaixo.', 'comum'),
        'transf_critico'         => array(20, 'Transferência: crítico acima de', '%', 0, 100, '', 'comum'),
        'transf_filas_excluir'   => array('200', 'Filas fora da meta de transferência', 'filas', '', '', 'Códigos das filas que transferem por função (ex.: Triagem = 200), separados por vírgula. As chamadas delas não entram na taxa de transferência nem na dos seus atendentes.', 'comum'),
        'conversa_longa_s'       => array(1800, 'Chamada longa a partir de', 's', 60, 14400, 'Chamada ativa com conversa acima disto aparece destacada.', 'dashboard'),
        'latencia_atencao_ms'    => array(150, 'Latência do tronco: atenção a partir de', 'ms', 10, 5000, 'Tempo de resposta do tronco medido pelo Asterisk (qualify).', 'dashboard'),
        'latencia_critico_ms'    => array(400, 'Latência do tronco: crítico a partir de', 'ms', 20, 10000, '', 'dashboard'),
        'ramal_livre_atencao_min' => array(5, 'Ramal livre sem ligação: laranja a partir de', 'min', 1, 240, 'Ao vivo > Ramais: cartão laranja quando o ramal está livre há este tempo sem nenhuma ligação (recebida ou efetuada).', 'ramais'),
        'ramal_falando_critico_min' => array(30, 'Ramal em ligação: vermelho piscando a partir de', 'min', 1, 480, 'Ao vivo > Ramais: cartão vermelho piscando quando a ligação em curso no ramal passa deste tempo.', 'ramais'),
        'som_repetir_s'          => array(30, 'Aviso sonoro: repetir a cada', 's', 0, 600, 'Enquanto o limite de aguardando ou de espera continuar estourado, o som toca de novo a cada este tempo (0 = só quando o nível sobe). O som é ligado em cada computador, no botão Aviso sonoro.', 'comum'),
        'coletor_atraso_min'     => array(5, 'Histórico atrasado a partir de', 'min', 2, 120, 'Tempo sem coleta do histórico (cron do coletor) para virar atenção; o dobro vira crítico.', 'dashboard'),
    );
}
function limites() {
    static $v = null;
    if ($v !== null) return $v;
    $v = array();
    foreach (limites_def() as $k => $d) $v[$k] = $d[0];
    try {
        foreach (q("SELECT k, v FROM config WHERE k LIKE 'lim.%'") as $r) {
            $k = substr($r['k'], 4);
            if (!isset($v[$k])) continue;
            if (is_string($v[$k])) $v[$k] = lista_filas($r['v']);
            elseif (is_numeric($r['v'])) $v[$k] = 0 + $r['v'];
        }
    } catch (Exception $e) {
        // tabela config ainda nao criada: valem os padroes
    }
    return $v;
}

// Alertas por fila: o Supervisor (nas filas dele) e o Administrador (em qualquer fila) mudam estes limites para uma
// fila; quem olha a fila (usuarios, supervisores, modo TV) ve os mesmos alertas. Gravado em config "limf.<fila>.<nome>";
// sem valor na fila, vale o padrao geral (lim.<nome>). O SLA (tempo) e as regras de calculo continuam gerais.
function limites_por_fila() {
    return array('aguardando_atencao', 'aguardando_critico', 'espera_atencao_s', 'espera_critico_s', 'sla_meta', 'sla_critico',
                 'atendimento_meta', 'atendimento_critico', 'abandono_atencao', 'abandono_critico', 'asa_atencao_s', 'asa_critico_s',
                 'transf_atencao', 'transf_critico');
}
// fila => array(nome => valor), so o que a fila muda
function limites_fila() {
    $v = array();
    $ok = array_flip(limites_por_fila());
    try {
        foreach (q("SELECT k, v FROM config WHERE k LIKE 'limf.%'") as $r) {
            if (!preg_match('/^limf\.(\d+)\.(\w+)$/', $r['k'], $m) || !isset($ok[$m[2]]) || !is_numeric($r['v'])) continue;
            $v[$m[1]][$m[2]] = 0 + $r['v'];
        }
    } catch (Exception $e) {
    }
    return $v;
}

// caminho do tvnviewer.exe para o "Ver tela": o do usuario ou, sem ele, o padrao do administrador ('' = o configurado no
// computador, ver-tela/configurar.cmd). So aceita um tvnviewer.exe num disco local (C:\...), nunca outro programa.
function vnc_viewer_valido($p) {
    return $p === '' || (strlen($p) <= 260 && preg_match('#^[A-Za-z]:\\\\#', $p) && strpos($p, '..') === false
        && !preg_match('#[<>"|?*\r\n]#', $p) && strtolower(basename(str_replace('\\', '/', $p))) === 'tvnviewer.exe');
}
function config_valor($k) {
    $r = q("SELECT v FROM config WHERE k = ?", array($k))->fetch();
    return $r ? (string)$r['v'] : '';
}
function vnc_viewer() {
    $meu = isset($_SESSION['uid']) ? config_valor('vnc.viewer.u' . (int)$_SESSION['uid']) : '';
    return $meu !== '' ? $meu : config_valor('vnc.viewer');
}

// "200, 219 x" -> "200,219" (so codigos numericos, sem repetir)
function lista_filas($s) {
    preg_match_all('/\d+/', (string)$s, $m);
    return implode(',', array_values(array_unique($m[0])));
}
// filas cujas chamadas nao entram na taxa de transferencia (SQL: "AND fila NOT IN (...)" ou vazio)
function sql_transf_excluir($col = 'fila') {
    $L = limites();
    $l = $L['transf_filas_excluir'] === '' ? array() : explode(',', $L['transf_filas_excluir']);
    return $l ? " AND $col NOT IN ('" . implode("','", $l) . "')" : '';
}

function mapa_status($k) {
    $r = q("SELECT v FROM coletor_status WHERE k = ?", array($k))->fetch();
    $m = $r ? json_decode($r['v'], true) : null;
    return is_array($m) ? $m : array();
}

// Escopo do usuario logado: null = ve tudo (administrador, ou usuario sem filas marcadas).
// Senao: filas permitidas (codigo e nome) e ramais membros delas (para as saidas).
function escopo() {
    static $e = false;
    if ($e !== false) return $e;
    $lista = isset($_SESSION['filas']) ? trim($_SESSION['filas']) : '';
    if (eh_admin() || $lista === '') return $e = null;
    $filas = array_values(array_filter(array_map('trim', explode(',', $lista)), 'strlen'));
    $nomes_fila = mapa_status('filas');
    $membros = mapa_status('membros');
    $nomes = array(); $ramais = array();
    foreach ($filas as $f) {
        $nomes[] = isset($nomes_fila[$f]) ? $nomes_fila[$f] : $f;
        if (isset($membros[$f])) foreach ($membros[$f] as $r) $ramais[$r] = true;
    }
    return $e = array('filas' => $filas, 'nomes' => $nomes, 'ramais' => array_keys($ramais));
}

// trecho SQL " AND col IN (...)" do escopo, com os parametros; vazio quando o usuario ve tudo
function escopo_sql($col, $tipo) {
    $e = escopo();
    if ($e === null) return array('', array());
    $v = $tipo === 'fila' ? $e['filas'] : $e['ramais'];
    if (!$v) return array(' AND 1 = 0', array());
    return array(" AND $col IN (" . implode(',', array_fill(0, count($v), '?')) . ')', array_map('strval', $v));
}

function exige_login_pagina() {
    if (!logado()) { header('Location: login.php'); exit; }
}

function exige_login_api() {
    if (!logado()) {
        header('HTTP/1.1 401 Unauthorized');
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode(array('erro' => 'sessao'));
        exit;
    }
    token_csrf();
    session_write_close(); // libera a sessao para requisicoes paralelas
}

// requisicoes que alteram algo: POST + cabecalho X-CSRF igual ao da sessao
function exige_post_csrf() {
    $h = isset($_SERVER['HTTP_X_CSRF']) ? $_SERVER['HTTP_X_CSRF'] : '';
    if ($_SERVER['REQUEST_METHOD'] !== 'POST' || !compara($h, isset($_SESSION['csrf']) ? $_SESSION['csrf'] : '')) {
        throw new Exception('requisição inválida');
    }
    $d = json_decode(file_get_contents('php://input'), true);
    return is_array($d) ? $d : array();
}

function hash_senha($s) {
    $sal = substr(strtr(base64_encode(openssl_random_pseudo_bytes(16)), '+', '.'), 0, 22);
    return crypt($s, '$2y$10$' . $sal);
}

function gera_senha() {
    $alf = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    $b = openssl_random_pseudo_bytes(14);
    $s = '';
    for ($i = 0; $i < 14; $i++) $s .= $alf[ord($b[$i]) % strlen($alf)];
    return $s;
}

function token_csrf() {
    sessao();
    if (empty($_SESSION['csrf'])) $_SESSION['csrf'] = bin2hex(openssl_random_pseudo_bytes(16));
    return $_SESSION['csrf'];
}

function compara($a, $b) {
    if (!is_string($a) || !is_string($b) || strlen($a) !== strlen($b)) return false;
    $r = 0;
    for ($i = 0; $i < strlen($a); $i++) $r |= ord($a[$i]) ^ ord($b[$i]);
    return $r === 0;
}

function ip_cliente() { return isset($_SERVER['REMOTE_ADDR']) ? $_SERVER['REMOTE_ADDR'] : ''; }

function tenta_login($login, $senha) {
    $ip = ip_cliente();
    $n = q("SELECT COUNT(*) n FROM login_falha WHERE ip = ? AND ts > NOW() - INTERVAL 15 MINUTE", array($ip))->fetch();
    if ($n['n'] >= 8) return 'bloqueado';
    $u = q("SELECT id, nome, hash, perfil FROM usuarios WHERE login = ? AND ativo = 1", array($login))->fetch();
    if ($u && compara(crypt($senha, $u['hash']), $u['hash'])) {
        sessao();
        session_regenerate_id(true);
        $_SESSION['uid'] = (int)$u['id'];
        $_SESSION['nome'] = $u['nome'] !== '' ? $u['nome'] : $login;
        $_SESSION['perfil'] = $u['perfil'];
        q("UPDATE usuarios SET ultimo_acesso = NOW() WHERE id = ?", array($u['id']));
        return 'ok';
    }
    q("INSERT INTO login_falha (ip, ts) VALUES (?, NOW())", array($ip));
    usleep(800000);
    return 'falha';
}

// ------------------------------------------------------------------ AMI (somente leitura)
class Ami {
    private $s;
    // $usuario/$senha: outro usuario do AMI (o da escuta); sem eles, o de consulta
    function __construct($usuario = null, $senha = null) {
        $this->s = @fsockopen('127.0.0.1', (int)cfg('ami_porta', 5038), $en, $es, 2);
        if (!$this->s) throw new Exception('AMI indisponível');
        stream_set_timeout($this->s, 3);
        fgets($this->s); // banner
        $r = $this->acao(array('Action' => 'Login', 'Username' => $usuario !== null ? $usuario : cfg('ami_usuario'),
                               'Secret' => $senha !== null ? $senha : cfg('ami_senha'), 'Events' => 'off'));
        if (!isset($r[0]['Response']) || $r[0]['Response'] !== 'Success') throw new Exception('AMI: login recusado');
    }
    private function le_msg() {
        $m = array();
        while (($l = fgets($this->s)) !== false) {
            $l = rtrim($l, "\r\n");
            if ($l === '') { if ($m) return $m; continue; }
            $p = strpos($l, ':');
            if ($p !== false) $m[substr($l, 0, $p)] = ltrim(substr($l, $p + 1));
        }
        $info = stream_get_meta_data($this->s);
        if ($info['timed_out']) throw new Exception('AMI: tempo esgotado');
        return $m ? $m : null;
    }
    // executa uma acao; se $fim for informado, junta os eventos ate o evento de fim
    function acao($a, $fim = null) {
        $id = 'p' . mt_rand();
        $a['ActionID'] = $id;
        $txt = '';
        foreach ($a as $k => $v) $txt .= "$k: $v\r\n";
        fwrite($this->s, $txt . "\r\n");
        $out = array();
        while (($m = $this->le_msg()) !== null) {
            if (isset($m['ActionID']) && $m['ActionID'] !== $id) continue;
            $out[] = $m;
            if ($fim === null) break;
            if (isset($m['Response']) && $m['Response'] === 'Error') break;
            if (isset($m['Event']) && $m['Event'] === $fim) break;
        }
        return $out;
    }
    function __destruct() {
        if (!$this->s) return;
        // espera o "Goodbye" do Asterisk antes de fechar; fechar antes gera "Broken pipe" no log dele
        try {
            $this->acao(array('Action' => 'Logoff'));
        } catch (Exception $e) {
        }
        @fclose($this->s);
        $this->s = null;
    }
}

function json_saida($dados) {
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($dados);
}
