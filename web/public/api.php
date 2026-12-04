<?php
require '/opt/painel-telefonia/web/lib.php';
exige_login_api();

$f = isset($_GET['f']) ? $_GET['f'] : '';
try {
    // cada funcao confere a permissao da aba antes de responder
    if ($f === 'live') { exige(pode('vivo') || pode('filas') || pode('ramais') || pode_configurar()); json_saida(filtra_vivo(ao_vivo())); }
    elseif ($f === 'fila') { exige(pode('filas')); json_saida(fila_dia(arg('fila'))); }
    elseif ($f === 'desempenho') { exige(pode('vivo')); json_saida(desempenho()); }
    elseif ($f === 'retornos') { exige(pode('vivo')); json_saida(retornos()); }
    elseif ($f === 'retorno_acao') { exige(pode('vivo') && pode_configurar()); json_saida(retorno_acao(exige_post_csrf())); }
    elseif ($f === 'limites_salvar') { exige(eh_admin()); json_saida(limites_salvar(exige_post_csrf())); }
    elseif ($f === 'limites_fila_salvar') { exige(pode('vivo') && pode_configurar()); json_saida(limites_fila_salvar(exige_post_csrf())); }
    elseif ($f === 'vnc') { exige(pode_configurar()); json_saida(vnc_config()); }
    elseif ($f === 'filas_freepbx') { exige(eh_admin()); json_saida(filas_freepbx_tela()); }
    elseif ($f === 'fila_freepbx_salvar') { exige(eh_admin()); json_saida(fila_freepbx_salvar(exige_post_csrf())); }
    elseif ($f === 'ramais_cadastro') { exige(pode('ramais') && pode_configurar()); json_saida(ramais_cadastro()); }
    elseif ($f === 'ramal_criar') { exige(pode('ramais') && eh_admin()); json_saida(ramal_criar(exige_post_csrf())); }
    elseif ($f === 'ramal_editar') { exige(pode('ramais') && eh_admin()); json_saida(ramal_editar(exige_post_csrf())); }
    elseif ($f === 'vnc_salvar') { exige(pode_configurar()); json_saida(vnc_salvar(exige_post_csrf())); }
    elseif ($f === 'entrada') { exige(pode('entrada')); list($de, $ate) = periodo(); json_saida(entradas($de, $ate)); }
    elseif ($f === 'saida') { exige(pode('saida')); list($de, $ate) = periodo(); json_saida(saidas($de, $ate)); }
    elseif ($f === 'detalhe') {
        exige(arg('alvo') === 'entrada' ? (pode('entrada') || pode('vivo') || pode('filas')) : pode('saida'));
        list($de, $ate) = periodo(); json_saida(detalhe($de, $ate));
    }
    elseif ($f === 'csv') { $t = arg('tipo'); exige(($t === 'entrada' || $t === 'saida') && pode($t)); list($de, $ate) = periodo(); csv($de, $ate, $t); }
    elseif ($f === 'analise_opcoes') { exige(pode('analise')); json_saida(analise_opcoes()); }
    elseif ($f === 'analise_comp') { exige(pode('analise')); json_saida(analise_comp()); }
    elseif ($f === 'analise_fila') { exige(pode('analise')); json_saida(analise_fila()); }
    elseif ($f === 'analise_ligacoes') { exige(pode('analise')); json_saida(analise_ligacoes()); }
    elseif ($f === 'analise_registro') { exige(pode('analise')); json_saida(analise_registro()); }
    elseif ($f === 'analise_tronco') { exige(pode('analise') && escopo() === null); json_saida(analise_tronco()); }
    elseif ($f === 'escutar') { exige(pode('escuta')); json_saida(escutar(exige_post_csrf())); }
    elseif ($f === 'tela') { exige(pode('escuta')); json_saida(tela(exige_post_csrf())); }
    elseif ($f === 'escutas') { exige(eh_admin()); json_saida(q("SELECT ts, usuario, ip, ramal_supervisor, ramal_alvo, atendente, com, resultado
                                                               FROM escuta ORDER BY id DESC LIMIT 300")->fetchAll()); }
    elseif ($f === 'minha_senha') { json_saida(minha_senha(exige_post_csrf())); }
    elseif (strpos($f, 'usuarios') === 0) { json_saida(usuarios($f)); }
    else { header('HTTP/1.1 400 Bad Request'); json_saida(array('erro' => 'funcao')); }
} catch (Exception $e) {
    header($e->getCode() == 400 ? 'HTTP/1.1 400 Bad Request' : 'HTTP/1.1 500 Internal Server Error');
    json_saida(array('erro' => $e->getMessage()));
}

// ------------------------------------------------------------------ utilidades
function exige($ok) { if (!$ok) throw new Exception('Sem acesso a esta informação.', 400); }
function arg($k) { return isset($_GET[$k]) ? (string)$_GET[$k] : ''; }

function periodo() {
    $de = isset($_GET['de']) ? $_GET['de'] : date('Y-m-d');
    $ate = isset($_GET['ate']) ? $_GET['ate'] : $de;
    foreach (array($de, $ate) as $d) {
        if (!preg_match('/^\d{4}-\d\d-\d\d$/', $d)) throw new Exception('data inválida');
    }
    if ($ate < $de) { $t = $de; $de = $ate; $ate = $t; }
    return array($de . ' 00:00:00', date('Y-m-d', strtotime($ate) + 86400) . ' 00:00:00');
}

function status_map($k) { return mapa_status($k); }

function seg($hms) {
    $p = explode(':', $hms);
    return count($p) == 3 ? $p[0] * 3600 + $p[1] * 60 + $p[2] : (int)$hms;
}

function percentil($v, $p) {
    if (!$v) return 0;
    sort($v);
    $i = (int)ceil($p * count($v)) - 1;
    return $v[max(0, min($i, count($v) - 1))];
}

function por_serie($de, $ate) {
    // ate 2 dias: por hora; acima: por dia
    $dias = (strtotime($ate) - strtotime($de)) / 86400;
    return $dias <= 2 ? array('hora', "DATE_FORMAT(inicio, '%Y-%m-%d %H:00')") : array('dia', 'DATE(inicio)');
}

// texto de cada causa de desligamento (Q.850); funcao porque a variavel global nao chegava em saidas()
function causas() { return array(
    1 => 'Número inexistente', 3 => 'Sem rota para o destino', 16 => 'Normal', 17 => 'Ocupado',
    18 => 'Destino não respondeu', 19 => 'Não atende / desligado / fora de área', 20 => 'Tronco fora do ar',
    21 => 'Chamada recusada', 22 => 'Número mudou', 27 => 'Destino fora de serviço', 28 => 'Número em formato inválido',
    31 => 'Falha não especificada', 34 => 'Operadora sem circuito (503)', 38 => 'Falha na rede da operadora (500)',
    41 => 'Falha temporária da operadora', 42 => 'Congestionamento na operadora', 58 => 'Gateway GSM recusou a chamada',
    102 => 'Tempo esgotado na operadora (504)'); }

// ------------------------------------------------------------------ ao vivo
function ao_vivo() {
    $cache = '/var/tmp/painel-telefonia-live.json';
    $fh = fopen($cache . '.lock', 'c');
    flock($fh, LOCK_EX);
    if (is_file($cache) && time() - filemtime($cache) < 2) {
        $d = json_decode(file_get_contents($cache), true);
        flock($fh, LOCK_UN);
        return $d;
    }
    $d = monta_ao_vivo();
    file_put_contents($cache . '.tmp', json_encode($d));
    rename($cache . '.tmp', $cache);
    flock($fh, LOCK_UN);
    return $d;
}

function monta_ao_vivo() {
    // lista de troncos: vem do cadastro do FreePBX pelo coletor; o .ini so vale se o coletor ainda nao gravou
    $lista = function ($k) { return array_values(array_filter(array_map('trim', explode(',', (string)cfg($k, ''))), 'strlen')); };
    $tl = status_map('troncos');
    $troncos = !empty($tl['entrada']) ? $tl['entrada'] : $lista('troncos');
    $troncos_status = !empty($tl['status']) ? $tl['status'] : $lista('troncos_status');
    $ocultar = $lista('troncos_status_ocultar');
    $troncos_status = array_values(array_diff($troncos_status, $ocultar));
    $ignorar = array_map('trim', explode(',', cfg('origens_ignorar', '')));
    $nomes_fila = status_map('filas');
    $nomes_ramal = status_map('ramais');
    $res = array('ts' => date('Y-m-d H:i:s'), 'erro' => null);

    $qs = $ch = $dev = $cont = $regs = $core = $ctt = array();
    try {
        $ami = new Ami();
        $core = $ami->acao(array('Action' => 'CoreStatus'));
        $qs = $ami->acao(array('Action' => 'QueueStatus'), 'QueueStatusComplete');
        $ch = $ami->acao(array('Action' => 'CoreShowChannels'), 'CoreShowChannelsComplete');
        $dev = $ami->acao(array('Action' => 'DeviceStateList'), 'DeviceStateListComplete');
        // o contato fixo de um tronco so aparece no detalhe do endpoint (PJSIPShowContacts lista apenas registros de ramais)
        foreach ($troncos_status as $nome) {
            foreach ($ami->acao(array('Action' => 'PJSIPShowEndpoint', 'Endpoint' => $nome), 'EndpointDetailComplete') as $m) {
                if (($m['Event'] ?? '') === 'ContactStatusDetail') { $m['Tronco'] = $nome; $cont[] = $m; }
            }
        }
        $regs = $ami->acao(array('Action' => 'PJSIPShowRegistrationsOutbound'), 'OutboundRegistrationDetailComplete');
        $ctt = $ami->acao(array('Action' => 'PJSIPShowContacts'), 'ContactListComplete');
        unset($ami);
    } catch (Exception $e) {
        $res['erro'] = $e->getMessage();
    }

    // troncos (PJSIP): o contato monitorado (qualify) diz se a operadora responde e em quanto tempo;
    // sem monitoramento, vale o estado do dispositivo
    $estado_disp = array();
    foreach ($dev as $d) {
        if (($d['Event'] ?? '') === 'DeviceStateChange' && strpos($d['Device'] ?? '', 'PJSIP/') === 0) $estado_disp[substr($d['Device'], 6)] = $d['State'] ?? '';
    }
    $contatos = array();
    foreach ($cont as $c) {
        $contatos[$c['Tronco']][] = array($c['Status'] ?? '', (float)($c['RoundtripUsec'] ?? 0) / 1000);
    }
    $registros = array();
    foreach ($regs as $r) {
        if (($r['Event'] ?? '') === 'OutboundRegistrationDetail') $registros[$r['ObjectName'] ?? ''] = $r['Status'] ?? '';
    }
    $tr = array();
    foreach ($troncos_status as $nome) {
        $s = 'Sem informação'; $nivel = 'neutro';
        $cs = $contatos[$nome] ?? array();
        $ok = array_values(array_filter($cs, function ($x) { return strcasecmp($x[0], 'Reachable') === 0; }));
        $fora = array_filter($cs, function ($x) { return strcasecmp($x[0], 'Unreachable') === 0; });
        if ($ok) {
            $ms = (int)round(min(array_map(function ($x) { return $x[1]; }, $ok)));
            $s = 'OK (' . $ms . ' ms)'; $nivel = $ms >= 2000 ? 'alerta' : 'ok';
        } elseif ($fora) {
            $s = 'Sem resposta'; $nivel = 'critico';
        } elseif (isset($estado_disp[$nome])) {
            $e = strtoupper($estado_disp[$nome]);
            if ($e === 'UNAVAILABLE' || $e === 'INVALID') { $s = 'Indisponível'; $nivel = 'critico'; }
            else { $s = $cs ? 'Disponível (sem monitoramento)' : 'Disponível'; $nivel = 'ok'; }
        }
        // registro na operadora (troncos que se registram): o nome do registro e o do tronco
        foreach ($registros as $rn => $rs) {
            if ($rn !== $nome) continue;
            $s .= ' · registro: ' . $rs;
            if (strcasecmp($rs, 'Registered') !== 0) $nivel = 'critico';
        }
        $tr[] = array('nome' => $nome, 'status' => $s, 'nivel' => $nivel);
    }
    $res['troncos'] = $tr;
    $peers = peers_pjsip($ctt, $estado_disp, $nomes_ramal);
    $res['canais_desconhecidos'] = status_map('canais_desconhecidos');

    // linhas testadas pelo monitor de linhas (arquivos .last atualizados nas ultimas 48 h)
    $ln = array();
    foreach (glob('/var/lib/asterisk/line-*.last') as $f) {
        if (time() - filemtime($f) > 172800) continue;
        $num = preg_replace('/^.*line-|\.last$/', '', $f);
        $st = trim(@file_get_contents($f));
        $ln[] = array('numero' => $num, 'status' => $st, 'quando' => date('d/m H:i', filemtime($f)),
                      'nivel' => $st === 'ANSWER' ? 'ok' : 'critico');
    }
    $res['linhas'] = $ln;

    // canais
    $canais = array();
    foreach ($ch as $c) {
        if (isset($c['Event']) && $c['Event'] === 'CoreShowChannel') $canais[$c['Channel']] = $c;
    }
    // Asterisk 22: o campo e CallerIDNum e nao existe BridgedChannel; quem esta na mesma ponte (BridgeId) e o par
    $ponte = array();
    foreach ($canais as $nome => $c) {
        if (($c['BridgeId'] ?? '') !== '') $ponte[$c['BridgeId']][] = $nome;
    }
    foreach ($canais as $nome => &$c) {
        $c['CallerIDnum'] = $c['CallerIDNum'] ?? '';
        $c['CallerIDname'] = $c['CallerIDName'] ?? '';
        $c['UniqueID'] = $c['Uniqueid'] ?? ($c['UniqueID'] ?? '');
        if (!isset($c['ConnectedLineName'])) $c['ConnectedLineName'] = '';
        foreach (array('ConnectedLineNum', 'Application', 'ApplicationData', 'Context', 'Duration', 'ChannelStateDesc') as $k) {
            if (!isset($c[$k])) $c[$k] = '';
        }
        $b = $c['BridgeId'] ?? '';
        $c['BridgedChannel'] = $b !== '' ? implode(' ', array_diff($ponte[$b], array($nome))) : '';
    }
    unset($c);
    $por_ramal = array();
    foreach ($canais as $nome => $c) {
        if (preg_match('#^PJSIP/(\d+)-#', $nome, $m) && !isset($por_ramal[$m[1]])) $por_ramal[$m[1]] = $c;
    }

    // filas e agentes
    $filas = array(); $agentes = array(); $espera_canal = array();
    foreach ($qs as $m) {
        if (!isset($m['Event'])) continue;
        $qn = isset($m['Queue']) ? $m['Queue'] : '';
        if ($m['Event'] === 'QueueParams') {
            $filas[$qn] = array('fila' => $qn, 'nome' => isset($nomes_fila[$qn]) ? $nomes_fila[$qn] : $qn,
                'esperando' => (int)$m['Calls'], 'espera_media' => (int)$m['Holdtime'], 'atendidas' => (int)$m['Completed'],
                'abandonadas' => (int)$m['Abandoned'], 'nivel_servico' => (float)$m['ServicelevelPerf'],
                'membros' => 0, 'livres' => 0, 'chamadas' => array());
        } elseif ($m['Event'] === 'QueueEntry') {
            if (isset($m['Channel'])) $espera_canal[$m['Channel']] = (int)$m['Wait'];
            $filas[$qn]['chamadas'][] = array('posicao' => (int)$m['Position'], 'numero' => $m['CallerIDNum'],
                'nome' => $m['CallerIDName'] !== $m['CallerIDNum'] ? $m['CallerIDName'] : '', 'espera' => (int)$m['Wait']);
        } elseif ($m['Event'] === 'QueueMember') {
            $loc = $m['Location'];
            $ramal = preg_match('#(?:Local|PJSIP|SIP)/(\d+)#', $loc, $mm) ? $mm[1] : $loc;
            $st = (int)$m['Status'];
            // membro fixo sem nome vem como Local/1001@from-queue/n: usa o nome do ramal (igual ao coletor)
            $nm = $m['Name'] ?? '';
            if ($nm === '' || preg_match('#^(?:Local|PJSIP|SIP)/\d+#', $nm)) $nm = !empty($nomes_ramal[$ramal]) ? $nomes_ramal[$ramal] : $ramal;
            $pausado = isset($m['Paused']) && $m['Paused'] == '1';
            if (isset($filas[$qn])) {
                $filas[$qn]['membros']++;
                if ($st == 1 && !$pausado) $filas[$qn]['livres']++;
            }
            if (!isset($agentes[$ramal])) {
                $agentes[$ramal] = array('ramal' => $ramal, 'nome' => $nm, 'status' => $st, 'pausado' => $pausado,
                    'filas' => array(), 'atendidas' => 0, 'ultima' => 0);
            }
            $a =& $agentes[$ramal];
            $a['filas'][] = isset($nomes_fila[$qn]) ? $nomes_fila[$qn] : $qn;
            $a['atendidas'] += (int)$m['CallsTaken'];
            $a['ultima'] = max($a['ultima'], (int)$m['LastCall']);
            $a['pausado'] = $a['pausado'] || $pausado;
            unset($a);
        }
    }

    $rotulo = array(0 => 'desconhecido', 1 => 'livre', 2 => 'em conversa', 3 => 'em conversa', 4 => 'inválido',
                    5 => 'desconectado', 6 => 'tocando', 7 => 'tocando', 8 => 'em conversa');
    foreach ($agentes as $r => &$a) {
        $a['estado'] = $a['pausado'] ? 'pausa' : (isset($rotulo[$a['status']]) ? $rotulo[$a['status']] : 'desconhecido');
        $a['com'] = ''; $a['duracao'] = 0; $a['sentido'] = ''; $a['via_fila'] = '';
        if (isset($por_ramal[$r])) {
            $c = $por_ramal[$r];
            $a['duracao'] = seg($c['Duration']);
            $desc = array('', '<unknown>', 'unknown', 's');
            $outro = !in_array($c['ConnectedLineNum'], $desc) ? $c['ConnectedLineNum'] : '';
            if ($outro === '' && $c['CallerIDnum'] !== $r && !in_array($c['CallerIDnum'], $desc)) $outro = $c['CallerIDnum'];
            if ($outro === '') $outro = 'chamada interna';
            $a['com'] = $outro;
            list($a['sentido'], $a['via_fila']) = sentido_ligacao($c, $canais, $nomes_fila);
            if (in_array($a['estado'], array('livre', 'desconhecido')) && $c['ChannelStateDesc'] === 'Up') $a['estado'] = 'em conversa';
        }
        $a['ultima_ha'] = $a['ultima'] ? time() - $a['ultima'] : null;
        $a['filas'] = array_values(array_unique($a['filas']));
    }
    unset($a);
    $ordem = array('tocando' => 0, 'em conversa' => 1, 'livre' => 2, 'pausa' => 3,
                   'desconectado' => 4, 'inválido' => 5, 'desconhecido' => 5);
    uasort($agentes, function ($x, $y) use ($ordem) {
        $a = $ordem[$x['estado']]; $b = $ordem[$y['estado']];
        return $a == $b ? strcmp($x['nome'], $y['nome']) : $a - $b;
    });
    foreach ($filas as &$fq) {
        usort($fq['chamadas'], function ($x, $y) { return $x['posicao'] - $y['posicao']; });
        $fq['maior_espera'] = $fq['chamadas'] ? max(array_map(function ($c) { return $c['espera']; }, $fq['chamadas'])) : 0;
    }
    unset($fq);
    // atendidas e abandonos de hoje pelo banco: mesma conta da aba Entrantes e do detalhe ao clicar
    foreach ($filas as &$fq) { $fq['atendidas'] = 0; $fq['abandonadas'] = 0; }
    unset($fq);
    foreach (q("SELECT fila, SUM(desfecho = 'ATENDIDA') a, SUM(desfecho = 'ABANDONO') b FROM entrada
                WHERE inicio >= ? AND fila <> '' GROUP BY fila", array(date('Y-m-d 00:00:00'))) as $r) {
        if (isset($filas[$r['fila']])) { $filas[$r['fila']]['atendidas'] = (int)$r['a']; $filas[$r['fila']]['abandonadas'] = (int)$r['b']; }
    }
    $res['filas'] = array_values($filas);
    // atendidas de hoje por atendente e fila, pelo banco: o contador do Asterisk (CallsTaken) zera a cada "Apply Config"
    $por_ag = array();
    foreach (q("SELECT atendente, fila, COUNT(*) n, MAX(UNIX_TIMESTAMP(inicio) + espera + conversa) fim FROM entrada
                WHERE inicio >= ? AND desfecho = 'ATENDIDA' AND atendente <> '' GROUP BY atendente, fila", array(date('Y-m-d 00:00:00'))) as $r) {
        $por_ag[$r['atendente']][$r['fila']] = array((int)$r['n'], (int)$r['fim']);
    }
    $agora = time();
    foreach ($agentes as &$a) {
        $a['atendidas_fila'] = array(); $a['atendidas'] = 0; $fim = 0;
        if (isset($por_ag[$a['nome']])) {
            foreach ($por_ag[$a['nome']] as $fq => $x) {
                $a['atendidas_fila'][(string)$fq] = $x[0]; $a['atendidas'] += $x[0]; $fim = max($fim, $x[1]);
            }
        }
        // "livre ha": usa o banco quando o Asterisk perdeu a ultima chamada no reload
        if (!$a['ultima'] && $fim) { $a['ultima'] = $fim; $a['ultima_ha'] = max(0, $agora - $fim); }
    }
    unset($a);
    $res['agentes'] = array_values($agentes);
    $res['ramais_lista'] = lista_ramais($peers, $canais, $agentes, $nomes_ramal, $nomes_fila);

    // chamadas em curso pelos troncos
    $ent = array(); $sai = array(); $tronco_canais = array();
    $desc = array('', '<unknown>', 'unknown', 's');
    // atendimento pela fila: hora do CONNECT e espera, lidas do fim do queue_log (o historico so chega com o coletor)
    $uids = array();
    foreach ($canais as $nome => $c) if ($c['BridgedChannel'] !== '' && isset($c['UniqueID'])) $uids[$c['UniqueID']] = true;
    $conn = fila_conexoes($uids);
    foreach ($canais as $nome => $c) {
        if (preg_match('#^PJSIP/(\d+)-#', $nome, $m) && $c['Application'] === 'Dial'
            && preg_match('#^PJSIP/([^@,]+)@([^,]+)#', $c['ApplicationData'], $d) && in_array($d[2], $troncos)) {
            $sai[] = array('ramal' => $m[1], 'nome' => isset($nomes_ramal[$m[1]]) ? $nomes_ramal[$m[1]] : '',
                'numero' => $d[1], 'tronco' => $d[2], 'duracao' => seg($c['Duration']),
                'estado' => $c['BridgedChannel'] !== '' ? 'em conversa' : 'chamando');
            continue;
        }
        $t = null;
        foreach ($troncos as $x) { if (strpos($nome, 'PJSIP/' . $x . '-') === 0) { $t = $x; break; } }
        if ($t !== null) $tronco_canais[$t] = (isset($tronco_canais[$t]) ? $tronco_canais[$t] : 0) + 1;
        if ($t === null || $c['Application'] === 'AppDial' || in_array($c['CallerIDnum'], $ignorar)) continue;
        $uid = isset($c['UniqueID']) ? $c['UniqueID'] : '';
        $qapp = $c['Application'] === 'Queue' ? (string)strtok($c['ApplicationData'], ',') : '';
        $cnome = isset($c['CallerIDname']) ? $c['CallerIDname'] : '';
        $contato = !in_array($cnome, $desc, true) && $cnome !== $c['CallerIDnum'] ? $cnome : '';
        $espera = null; $conversa = null; $atendente = ''; $qn = ''; $transf = '';
        if ($c['BridgedChannel'] !== '') {
            $com = preg_match('#(?:Local|PJSIP)/(\d+)[-@]#', $c['BridgedChannel'], $mm) ? $mm[1] : '';
            // membro de fila (Local/<membro>@from-queue-...;1): quem fala e o telefone ligado a ponta ;2. Depois de uma
            // transferencia o canal da fila continua com o nome de quem atendeu primeiro, mas o telefone e outro.
            $transf = '';
            if (preg_match('#^(Local/[^;]+);1$#', $c['BridgedChannel'], $ml) && isset($canais[$ml[1] . ';2'])
                && preg_match('#^PJSIP/(\d+)-#', $canais[$ml[1] . ';2']['BridgedChannel'], $ms) && $ms[1] !== $com) {
                $transf = $com; $com = $ms[1];
            }
            $atendente = $com !== '' && isset($nomes_ramal[$com]) && $nomes_ramal[$com] !== '' ? $nomes_ramal[$com]
                       : (!in_array($c['ConnectedLineName'], $desc, true) && $transf === '' ? $c['ConnectedLineName'] : '');
            $onde = $com ? 'com ' . ($atendente !== '' ? $atendente : $com) : 'em conversa';
            if ($transf !== '') $onde .= ' · transferida por ' . (isset($nomes_ramal[$transf]) && $nomes_ramal[$transf] !== '' ? $nomes_ramal[$transf] : $transf);
            $fase = 'conversa';
            if (isset($conn[$uid])) {
                $qn = $conn[$uid]['fila']; $espera = $conn[$uid]['espera'];
                $conversa = max(0, time() - $conn[$uid]['ts']);
            } else {
                $qn = $qapp;
            }
        } elseif ($c['Application'] === 'Queue') {
            $com = '';
            $qn = $qapp;
            $onde = 'Fila ' . (isset($nomes_fila[$qn]) ? $nomes_fila[$qn] : $qn);
            $fase = 'fila';
            $espera = isset($espera_canal[$nome]) ? $espera_canal[$nome] : null;
        } elseif (strpos($c['Context'], 'ivr') === 0 || strpos($c['Context'], 'dynroute') === 0) {
            $onde = 'URA'; $fase = 'ura'; $com = '';
        } else {
            $onde = $c['Application'] === 'Playback' ? 'mensagem' : $c['Application']; $fase = 'outro'; $com = '';
        }
        $ent[] = array('numero' => $c['CallerIDnum'], 'contato' => $contato, 'tronco' => $t, 'onde' => $onde, 'fase' => $fase,
                       'duracao' => seg($c['Duration']), 'fila' => $qn, 'fila_nome' => $qn !== '' ? (isset($nomes_fila[$qn]) ? $nomes_fila[$qn] : $qn) : '',
                       'ramal' => $com, 'atendente' => $atendente, 'espera' => $espera, 'conversa' => $conversa,
                       'transferida_por' => $transf !== '' ? (isset($nomes_ramal[$transf]) && $nomes_ramal[$transf] !== '' ? $nomes_ramal[$transf] : $transf) : '');
    }
    usort($ent, function ($x, $y) { return $y['duracao'] - $x['duracao']; });
    usort($sai, function ($x, $y) { return $y['duracao'] - $x['duracao']; });
    $res['em_curso'] = array('entrantes' => $ent, 'saidas' => $sai);

    // hoje e "para retornar" saem do banco e dependem do escopo: quem tem escopo recalcula em filtra_vivo()
    $res['hoje'] = hoje(null);
    $res['retornar'] = para_retornar(null);
    $res['ura'] = ura_hoje();
    $c = q("SELECT v, atualizado FROM coletor_status WHERE k = 'ultima_coleta'")->fetch();
    $res['coleta'] = $c ? $c['atualizado'] : null;
    $res['filas_hoje'] = filas_hoje();
    $res['saude'] = saude($res, $dev, $regs, $core, $canais, $tronco_canais, $tl, $nomes_ramal);
    return $res;
}

// ramais PJSIP no formato que a aba Ramais usa (ObjectName, IPaddress, Status "OK (n ms)" / UNREACHABLE / UNKNOWN):
// cadastro = ramais do FreePBX gravados pelo coletor + dispositivos PJSIP/<numero>; registro = PJSIPShowContacts
// (o contato mais recente vale; WebRTC vem com o IP do navegador em ViaAddr).
function peers_pjsip($ctt, $estado_disp, $nomes_ramal) {
    $reg = array();
    foreach ($ctt as $c) {
        if (($c['Event'] ?? '') !== 'ContactList') continue;
        $r = (string)($c['Endpoint'] ?? strtok((string)($c['ObjectName'] ?? ''), ';'));
        if (!ctype_digit($r)) continue;
        $ip = (string)($c['ViaAddr'] ?? '');
        if ($ip === '' && preg_match('#@\[?([0-9a-fA-F.:]+?)\]?(?::\d+)?(?:;|$)#', (string)($c['Uri'] ?? ''), $m)) $ip = $m[1];
        $ok = strcasecmp((string)($c['Status'] ?? ''), 'Reachable') === 0;
        $st = $ok ? 'OK (' . (int)round((float)($c['RoundtripUsec'] ?? 0) / 1000) . ' ms)'
            : (strcasecmp((string)($c['Status'] ?? ''), 'Unreachable') === 0 ? 'UNREACHABLE' : 'OK');
        $exp = (int)($c['ExpirationTime'] ?? 0);
        if (!isset($reg[$r]) || $exp > $reg[$r]['exp']) $reg[$r] = array('ip' => $ip, 'st' => $st, 'exp' => $exp);
    }
    $todos = array();
    foreach (array_keys($nomes_ramal) as $r) if (ctype_digit((string)$r)) $todos[(string)$r] = true;
    foreach (array_keys($estado_disp) as $r) if (ctype_digit((string)$r)) $todos[(string)$r] = true;
    $peers = array();
    foreach (array_keys($todos) as $r) {
        $peers[] = array('Event' => 'PeerEntry', 'ObjectName' => (string)$r,
                         'IPaddress' => isset($reg[$r]) && $reg[$r]['ip'] !== '' ? $reg[$r]['ip'] : '-none-',
                         'Status' => isset($reg[$r]) ? $reg[$r]['st'] : 'UNKNOWN');
    }
    usort($peers, function ($a, $b) { return strcmp($a['ObjectName'], $b['ObjectName']); });
    return $peers;
}

// aba Ramais: cada ramal PJSIP cadastrado com o registro do telefone, a ligacao em curso (CoreShowChannels),
// as filas de que e membro (QueueStatus) e as ligacoes de hoje pelo banco (atendidas de fora e efetuadas para fora).
function lista_ramais($peers, $canais, $agentes, $nomes_ramal, $nomes_fila) {
    // canal principal de cada ramal: o que esta em conversa ganha do que esta tocando/chamando
    $canal = array();
    foreach ($canais as $nome => $c) {
        if (!preg_match('#^PJSIP/(\d+)-#', $nome, $m)) continue;
        $r = $m[1];
        if (!isset($canal[$r]) || ($c['ChannelStateDesc'] === 'Up' && $canal[$r]['ChannelStateDesc'] !== 'Up')) $canal[$r] = $c;
    }
    $hoje = array(); $fim = array();
    try {
        $d0 = date('Y-m-d 00:00:00');
        // recebidas = atendidas pelo ramal + repassadas (transferidas) para ele por quem atendeu primeiro
        foreach (q("SELECT ramal r, COUNT(*) n, MAX(inicio) u FROM entrada WHERE inicio >= ? AND desfecho = 'ATENDIDA' AND ramal <> '' GROUP BY ramal
                    UNION ALL
                    SELECT repassada_para r, COUNT(*) n, MAX(inicio) u FROM entrada WHERE inicio >= ? AND repassada_para <> '' GROUP BY repassada_para",
                   array($d0, $d0)) as $x) {
            if (!isset($hoje[$x['r']])) $hoje[$x['r']] = array('rec' => 0, 'efe' => 0, 'efe_ok' => 0, 'ultima' => '');
            $hoje[$x['r']]['rec'] += (int)$x['n'];
            $hoje[$x['r']]['ultima'] = max($hoje[$x['r']]['ultima'], $x['u']);
        }
        // fim da ultima ligacao de cada ramal (para o "livre ha")
        foreach (q("SELECT ramal r, MAX(UNIX_TIMESTAMP(inicio) + espera + conversa) f FROM entrada WHERE inicio >= ? AND desfecho = 'ATENDIDA' AND ramal <> '' GROUP BY ramal
                    UNION ALL
                    SELECT repassada_para r, MAX(UNIX_TIMESTAMP(inicio) + espera + conversa) f FROM entrada WHERE inicio >= ? AND repassada_para <> '' GROUP BY repassada_para
                    UNION ALL
                    SELECT ramal r, MAX(COALESCE(UNIX_TIMESTAMP(fim), UNIX_TIMESTAMP(inicio) + espera + duracao)) f FROM saida WHERE inicio >= ? AND ramal <> '' GROUP BY ramal",
                   array($d0, $d0, $d0)) as $x) {
            $fim[$x['r']] = max(isset($fim[$x['r']]) ? $fim[$x['r']] : 0, (int)$x['f']);
        }
        foreach (q("SELECT ramal, COUNT(*) n, SUM(resultado = 'COMPLETADA') c, MAX(inicio) u FROM saida WHERE inicio >= ? AND ramal <> '' GROUP BY ramal", array($d0)) as $x) {
            if (!isset($hoje[$x['ramal']])) $hoje[$x['ramal']] = array('rec' => 0, 'efe' => 0, 'efe_ok' => 0, 'ultima' => '');
            $h =& $hoje[$x['ramal']];
            $h['efe'] = (int)$x['n']; $h['efe_ok'] = (int)$x['c']; $h['ultima'] = max($h['ultima'], $x['u']);
            unset($h);
        }
    } catch (Exception $e) {
        // sem banco: a aba mostra so o estado ao vivo
    }
    // o banco so tem ligacoes externas e chega com ate 1 min de atraso: o painel guarda tambem quando viu cada ramal
    // em ligacao (inclui as entre ramais) e quando o viu registrado pela primeira vez no dia (base de quem nao ligou)
    $agora = time();
    $arq = '/var/tmp/painel-ramais-livre.json';
    $obs = @json_decode(@file_get_contents($arq), true);
    if (!is_array($obs) || !isset($obs['dia']) || $obs['dia'] !== date('Y-m-d')) $obs = array('dia' => date('Y-m-d'), 'visto' => array(), 'lig' => array());
    $desc = array('', '<unknown>', 'unknown', 's');
    $lista = array();
    foreach ($peers as $p) {
        if (!isset($p['Event']) || $p['Event'] !== 'PeerEntry' || !ctype_digit((string)$p['ObjectName'])) continue;
        $r = (string)$p['ObjectName'];
        $st = (string)$p['Status'];
        $reg = $p['IPaddress'] !== '-none-' && stripos($st, 'UNREACHABLE') !== 0 && stripos($st, 'UNKNOWN') !== 0;
        $ag = isset($agentes[$r]) ? $agentes[$r] : null;
        $x = array('ramal' => $r, 'nome' => isset($nomes_ramal[$r]) ? $nomes_ramal[$r] : '',
                   'ip' => $p['IPaddress'] !== '-none-' ? $p['IPaddress'] : '',
                   'latencia' => preg_match('/\((\d+) ms\)/', $st, $m) ? (int)$m[1] : null,
                   'filas' => $ag ? $ag['filas'] : array(), 'pausa' => $ag ? (bool)$ag['pausado'] : false,
                   'com' => '', 'sentido' => '', 'via_fila' => '', 'duracao' => 0,
                   'rec_hoje' => 0, 'efe_hoje' => 0, 'efe_ok' => 0, 'ultima' => '');
        if (isset($hoje[$r])) { $x['rec_hoje'] = $hoje[$r]['rec']; $x['efe_hoje'] = $hoje[$r]['efe']; $x['efe_ok'] = $hoje[$r]['efe_ok']; $x['ultima'] = $hoje[$r]['ultima']; }
        if (isset($canal[$r])) {
            $c = $canal[$r];
            $outro = !in_array($c['ConnectedLineNum'], $desc) ? $c['ConnectedLineNum'] : '';
            if ($outro === '' && $c['CallerIDnum'] !== $r && !in_array($c['CallerIDnum'], $desc)) $outro = $c['CallerIDnum'];
            if ($outro === '' && $c['Application'] === 'Dial' && preg_match('#^PJSIP/([^@,]+)@#', $c['ApplicationData'], $m)) $outro = $m[1];
            $x['com'] = $outro;
            $x['duracao'] = seg($c['Duration']);
            list($x['sentido'], $x['via_fila']) = sentido_ligacao($c, $canais, $nomes_fila);
            $x['estado'] = $c['ChannelStateDesc'] === 'Up' ? 'em ligação' : ($c['ChannelStateDesc'] === 'Ringing' ? 'tocando' : 'chamando');
        } elseif (!$reg) {
            $x['estado'] = stripos($st, 'UNREACHABLE') === 0 ? 'sem resposta' : 'offline';
        } else {
            $x['estado'] = $x['pausa'] ? 'pausa' : 'livre';
        }
        if (isset($canal[$r])) $obs['lig'][$r] = $agora;
        if ($reg && !isset($obs['visto'][$r])) $obs['visto'][$r] = $agora;
        $x['livre_ha'] = null; $x['livre_base'] = '';
        if ($x['estado'] === 'livre') {
            $ult = max(isset($fim[$r]) ? $fim[$r] : 0, isset($obs['lig'][$r]) ? $obs['lig'][$r] : 0, $ag && $ag['ultima'] && $ag['ultima'] >= strtotime('today') ? $ag['ultima'] : 0);
            if ($ult) { $x['livre_ha'] = max(0, $agora - $ult); $x['livre_base'] = 'ligacao'; }
            elseif (isset($obs['visto'][$r])) { $x['livre_ha'] = max(0, $agora - $obs['visto'][$r]); $x['livre_base'] = date('H:i', $obs['visto'][$r]); }
        }
        $lista[] = $x;
    }
    @file_put_contents($arq . '.tmp', json_encode($obs));
    @rename($arq . '.tmp', $arq);
    return $lista;
}

// sentido da ligacao em curso no aparelho do ramal: o canal PJSIP/<ramal> que o PBX criou para chamar o ramal
// roda o AppDial (o ramal recebeu); o que o proprio telefone abriu roda Dial/Queue/... (o ramal ligou).
// Recebida por fila: o canal ligado ao ramal e Local/<membro>@from-queue-...;2, cuja ponta ;1 fica no
// contexto from-queue com a extensao = numero da fila.
function sentido_ligacao($c, $canais, $nomes_fila) {
    $app = isset($c['Application']) ? $c['Application'] : '';
    if ($app === 'AppDial') {
        $b = isset($c['BridgedChannel']) ? $c['BridgedChannel'] : '';
        for ($i = 0; $i < 4 && preg_match('#^(Local/.+);2$#', $b, $m); $i++) {
            $um = $m[1] . ';1';
            if (!isset($canais[$um])) break;
            if ($canais[$um]['Context'] === 'from-queue') {
                $q = $canais[$um]['Extension'];
                return array('recebida', isset($nomes_fila[$q]) ? $nomes_fila[$q] : $q);
            }
            $b = isset($canais[$um]['BridgedChannel']) ? $canais[$um]['BridgedChannel'] : '';
        }
        return array('recebida', '');
    }
    if (in_array($app, array('Dial', 'Queue', 'Macro'))) return array('efetuada', '');
    return array('', '');
}

// CONNECT de cada chamada em conversa (uniqueid => fila, hora do atendimento, espera), do fim do queue_log.
// So o trecho final do arquivo (ultimos 4 MB, varias horas de movimento); sem o evento, a espera fica sem valor.
function fila_conexoes($uids) {
    $res = array();
    if (!$uids) return $res;
    $f = '/var/log/asterisk/queue_log';
    $tam = @filesize($f);
    $fh = $tam ? @fopen($f, 'rb') : false;
    if (!$fh) return $res;
    fseek($fh, max(0, $tam - 4194304));
    $buf = stream_get_contents($fh);
    fclose($fh);
    if (!preg_match_all('/^(\d+)\|([^|\n]+)\|([^|\n]*)\|([^|\n]*)\|CONNECT\|(\d*)/m', $buf, $mm, PREG_SET_ORDER)) return $res;
    foreach ($mm as $m) {
        if (isset($uids[$m[2]])) $res[$m[2]] = array('ts' => (int)$m[1], 'fila' => $m[3], 'agente' => $m[4], 'espera' => (int)$m[5]);
    }
    return $res;
}

// numeros de hoje por fila (e de ontem ate o mesmo horario, para a comparacao do SLA). Formulas em INDICADORES.md.
function filas_hoje() {
    $L = limites();
    $sla = (int)$L['sla_segundos']; $ign = (int)$L['sla_ignorar_abandono_s'];
    $sql = "SELECT fila, COUNT(*) total, SUM(desfecho = 'ATENDIDA') atendidas, SUM(desfecho = 'ABANDONO') abandonos,
                   SUM(desfecho = 'ABANDONO' AND espera < ?) aband_curtos, SUM(desfecho = 'ATENDIDA' AND espera <= ?) no_sla,
                   SUM(IF(desfecho = 'ATENDIDA', espera, 0)) esp_soma, MAX(espera) esp_max,
                   SUM(IF(desfecho = 'ATENDIDA', COALESCE(conversa_atendente, conversa), 0)) conv_soma,
                   SUM(desfecho = 'ATENDIDA' AND repassada_para <> '') repassadas
            FROM entrada WHERE inicio >= ? AND inicio < ? AND fila <> '' GROUP BY fila";
    $res = array();
    foreach (q($sql, array($ign, $sla, date('Y-m-d 00:00:00'), date('Y-m-d H:i:s', time() + 60))) as $r) {
        foreach ($r as $k => $v) if ($k !== 'fila') $r[$k] = $v === null ? null : (int)$v;
        $r['fila'] = (string)$r['fila'];
        $r['ontem'] = null;
        $res[$r['fila']] = $r;
    }
    foreach (q($sql, array($ign, $sla, date('Y-m-d 00:00:00', strtotime('-1 day')), date('Y-m-d H:i:s', strtotime('-1 day')))) as $r) {
        $f = (string)$r['fila'];
        if (!isset($res[$f])) $res[$f] = array('fila' => $f, 'total' => 0, 'atendidas' => 0, 'abandonos' => 0, 'aband_curtos' => 0, 'no_sla' => 0,
                                               'esp_soma' => 0, 'esp_max' => null, 'conv_soma' => 0, 'repassadas' => 0);
        $res[$f]['ontem'] = array('total' => (int)$r['total'], 'no_sla' => (int)$r['no_sla'], 'aband_curtos' => (int)$r['aband_curtos'],
                                  'abandonos' => (int)$r['abandonos']);
    }
    return $res;
}

// saude da telefonia: so o que o Asterisk informa (nada estimado). Perda de pacotes e jitter nao sao lidos.
function saude($res, $dev, $regs, $core, $canais, $tronco_canais, $tl, $nomes_ramal) {
    $s = array('ts' => $res['ts'], 'ami' => $res['erro'] === null, 'erro' => $res['erro']);
    $c = $core && isset($core[0]['Response']) && $core[0]['Response'] === 'Success' ? $core[0] : null;
    $s['asterisk'] = $c ? array('desde' => $c['CoreStartupDate'] . ' ' . $c['CoreStartupTime'], 'recarga' => $c['CoreReloadDate'] . ' ' . $c['CoreReloadTime'],
                                'chamadas' => (int)$c['CoreCurrentCalls']) : null;
    $max = isset($tl['maxchans']) && is_array($tl['maxchans']) ? $tl['maxchans'] : array();
    // troncos PJSIP: o nivel ja vem calculado (qualify do contato, estado do dispositivo e registro); o rotulo vai pronto para a tela
    $tr = array();
    foreach ($res['troncos'] as $t) {
        $st = $t['status'];
        $lat = preg_match('/\((\d+) ms\)/', $st, $m) ? (int)$m[1] : null;
        $rot = strpos($st, 'OK') === 0 ? 'Alcançável' : (strpos($st, 'Sem resposta') === 0 ? 'Sem resposta' : (strpos($st, 'Indispon') === 0 ? 'Indisponível'
             : (strpos($st, 'Dispon') === 0 ? 'Disponível' : 'Sem monitoramento')));
        if (preg_match('/registro: (\S+)/', $st, $m)) $rot = strcasecmp($m[1], 'Registered') === 0 ? 'Registrado' : 'Registro: ' . $m[1];
        $tr[] = array('nome' => $t['nome'], 'status' => $st, 'nivel' => $t['nivel'], 'rotulo' => $rot, 'latencia' => $lat,
                      'canais' => isset($tronco_canais[$t['nome']]) ? $tronco_canais[$t['nome']] : 0,
                      'max' => isset($max[$t['nome']]) ? (int)$max[$t['nome']] : null);
    }
    $s['troncos'] = $tr;
    $rg = array();
    foreach ($regs as $r) {
        if (($r['Event'] ?? '') === 'OutboundRegistrationDetail') {
            $rg[] = array('host' => preg_replace('#^sips?:#', '', (string)($r['ServerUri'] ?? '')), 'usuario' => $r['ObjectName'] ?? '', 'estado' => $r['Status'] ?? '');
        }
    }
    $s['registros'] = $rg;
    // ramais: estado do dispositivo PJSIP/<ramal> (UNAVAILABLE = sem telefone registrado)
    $estado = array();
    foreach ($dev as $d) {
        if (($d['Event'] ?? '') === 'DeviceStateChange' && preg_match('#^PJSIP/(\d+)$#', $d['Device'] ?? '', $m)) $estado[$m[1]] = strtoupper($d['State'] ?? '');
    }
    $tot = 0; $ok = 0; $ind = array();
    foreach ($estado as $r => $e) {
        $tot++;
        if ($e !== 'UNAVAILABLE' && $e !== 'INVALID' && $e !== 'UNKNOWN') { $ok++; continue; }
        $ind[] = array('ramal' => (string)$r, 'nome' => isset($nomes_ramal[$r]) ? $nomes_ramal[$r] : '', 'status' => $e === 'UNAVAILABLE' ? 'sem registro' : strtolower($e));
    }
    usort($ind, function ($a, $b) { return strcmp($a['ramal'], $b['ramal']); });
    $s['ramais'] = array('total' => $tot, 'registrados' => $ok, 'indisponiveis' => $ind);
    $s['canais'] = array('total' => count($canais), 'externos' => array_sum($tronco_canais));
    $s['coleta'] = $res['coleta'];
    return $s;
}

// URA hoje (tabela ura, gravada pelo coletor a partir do log): o que cada um fez no menu
function ura_hoje() {
    $hoje = date('Y-m-d 00:00:00');
    try {
        $res = array('total' => 0, 'resultados' => array(), 'opcoes' => array(), 'horas' => array(), 'ultimas' => array(), 'menu' => array(), 'tempo_medio' => null);
        $soma = 0; $nseg = 0;
        foreach (q("SELECT resultado, opcao, COUNT(*) n, SUM(segundos) s FROM ura WHERE inicio >= ? GROUP BY resultado, opcao", array($hoje)) as $r) {
            $n = (int)$r['n'];
            $res['total'] += $n;
            $res['resultados'][$r['resultado']] = (isset($res['resultados'][$r['resultado']]) ? $res['resultados'][$r['resultado']] : 0) + $n;
            if ($r['resultado'] === 'OPCAO') { $res['opcoes'][$r['opcao']] = $n; $soma += (int)$r['s']; $nseg += $n; }
        }
        $res['para_fila'] = (int)q("SELECT COUNT(*) FROM ura WHERE inicio >= ? AND resultado = 'OPCAO' AND destino LIKE 'fila:%'", array($hoje))->fetchColumn();
        if ($nseg) $res['tempo_medio'] = (int)round($soma / $nseg);
        foreach (q("SELECT HOUR(inicio) h, resultado, COUNT(*) n FROM ura WHERE inicio >= ? GROUP BY h, resultado", array($hoje)) as $r)
            $res['horas'][(int)$r['h']][$r['resultado']] = (int)$r['n'];
        $res['ultimas'] = q("SELECT inicio, origem, teclas, opcao, resultado, destino, segundos FROM ura WHERE inicio >= ? ORDER BY inicio DESC LIMIT 15", array($hoje))->fetchAll();
        // nome de cada opcao: o destino do menu (fila -> nome da fila)
        $filas = mapa_status('filas');
        $ramais = mapa_status('ramais');
        $res['menu_tipo'] = array();
        foreach (mapa_status('ura_menu') as $ivr) {
            foreach ($ivr['opcoes'] as $op => $dest) {
                $res['menu'][(string)$op] = nome_destino($dest, $filas, $ramais);
                $res['menu_tipo'][(string)$op] = strpos($dest, 'ext-queues,') === 0 ? 'fila' : 'outro';
            }
        }
        return $res;
    } catch (Exception $ex) {
        return null; // tabela ainda nao criada pelo coletor
    }
}

// destino de uma opcao da URA ("ext-queues,200,1") em texto para a tela
function nome_destino($dest, $filas, $ramais) {
    $p = explode(',', $dest);
    $x = isset($p[1]) ? $p[1] : '';
    if ($p[0] === 'ext-queues') return isset($filas[$x]) ? $filas[$x] : 'Fila ' . $x;
    if ($p[0] === 'from-did-direct' || $p[0] === 'ext-local') return 'Ramal ' . $x . (isset($ramais[$x]) && $ramais[$x] !== '' ? ' · ' . $ramais[$x] : '');
    if (strpos($p[0], 'ivr-') === 0) return 'Outra URA (' . substr($p[0], 4) . ')';
    if ($p[0] === 'app-blackhole') return 'Desligar';
    if (strpos($p[0], 'app-announcement') === 0) return 'Mensagem';
    if ($p[0] === 'ext-group') return 'Grupo de toque ' . $x;
    if ($p[0] === 'timeconditions') return 'Condição de horário ' . $x;
    return $dest;
}

// totais de hoje (banco, atualizado pelo coletor a cada minuto); $e = escopo ou null para tudo
function hoje($e) {
    $hoje = date('Y-m-d 00:00:00');
    list($fs, $fp) = $e === null ? array('', array()) : escopo_sql('fila', 'fila');
    list($rs, $rp) = $e === null ? array('', array()) : escopo_sql('ramal', 'ramal');
    $pe = array_merge(array($hoje), $fp); $ps = array_merge(array($hoje), $rp);
    $en = array();
    foreach (q("SELECT desfecho, COUNT(*) n FROM entrada WHERE inicio >= ?$fs GROUP BY desfecho", $pe) as $r) $en[$r['desfecho']] = (int)$r['n'];
    $s = array();
    foreach (q("SELECT resultado, COUNT(*) n FROM saida WHERE inicio >= ?$rs GROUP BY resultado", $ps) as $r) $s[$r['resultado']] = (int)$r['n'];
    $mot = q("SELECT motivo, COUNT(*) n FROM saida WHERE inicio >= ?$rs AND resultado = 'NAO_COMPLETADA' GROUP BY motivo ORDER BY n DESC LIMIT 4", $ps)->fetchAll();
    $esp = q("SELECT AVG(espera) m FROM entrada WHERE inicio >= ?$fs AND desfecho = 'ATENDIDA'", $pe)->fetch();
    return array('entrada' => $en, 'saida' => $s, 'motivos_saida' => $mot, 'espera_media' => (int)round((float)$esp['m']));
}

// recorta o "ao vivo" para as filas do usuario (o servidor nunca manda o que ele nao pode ver)
function filtra_vivo($d) {
    $d = filtra_vivo_filas($d);
    if (!pode('ramais')) $d['ramais_lista'] = array();
    $d['limites'] = limites();
    // alertas por fila: so das filas que o usuario ve
    $lf = limites_fila(); $e = escopo();
    if ($e !== null) $lf = array_intersect_key($lf, array_flip($e['filas']));
    $d['limites_fila'] = (object)$lf;
    $d['limites_por_fila'] = limites_por_fila();
    if (pode_configurar()) $d['limites_def'] = limites_def();
    if (!pode('saida')) {
        $d['em_curso']['saidas'] = array();
        $d['hoje']['saida'] = array(); $d['hoje']['motivos_saida'] = array();
    }
    return $d;
}
function filtra_vivo_filas($d) {
    $e = escopo();
    if ($e === null) return $d;
    $d['restrito'] = true;
    $d['escopo'] = $e['nomes'];
    $d['troncos'] = array(); $d['linhas'] = array(); $d['canais_desconhecidos'] = array(); $d['ura'] = null; $d['saude'] = null;
    $d['filas_hoje'] = array_intersect_key($d['filas_hoje'], array_flip($e['filas']));
    $filas = array();
    foreach ($d['filas'] as $f) if (in_array((string)$f['fila'], $e['filas'], true)) $filas[] = $f;
    $d['filas'] = $filas;
    $ramais = array_fill_keys($e['ramais'], true);
    $ag = array();
    foreach ($d['agentes'] as $a) {
        $a['filas'] = array_values(array_intersect($a['filas'], $e['nomes']));
        if (!$a['filas']) continue;
        // so conta o que foi atendido nas filas que o usuario pode ver
        $a['atendidas'] = 0;
        foreach ($e['filas'] as $fq) if (isset($a['atendidas_fila'][$fq])) $a['atendidas'] += $a['atendidas_fila'][$fq];
        $a['atendidas_fila'] = array_intersect_key($a['atendidas_fila'], array_flip($e['filas']));
        $ramais[$a['ramal']] = true; // membros dinamicos (logados por codigo) tambem contam
        $ag[] = $a;
    }
    $d['agentes'] = $ag;
    $rl = array();
    foreach (isset($d['ramais_lista']) ? $d['ramais_lista'] : array() as $x) {
        if (!isset($ramais[$x['ramal']])) continue;
        $x['filas'] = array_values(array_intersect($x['filas'], $e['nomes']));
        $rl[] = $x;
    }
    $d['ramais_lista'] = $rl;
    $ent = array();
    foreach ($d['em_curso']['entrantes'] as $c) {
        $ok = ($c['fila'] !== '' && in_array((string)$c['fila'], $e['filas'], true))
           || ($c['fase'] === 'conversa' && $c['ramal'] !== '' && isset($ramais[$c['ramal']]));
        if ($ok) $ent[] = $c;
    }
    $sai = array();
    foreach ($d['em_curso']['saidas'] as $c) if (isset($ramais[$c['ramal']])) $sai[] = $c;
    $d['em_curso'] = array('entrantes' => $ent, 'saidas' => $sai);
    $d['hoje'] = hoje($e);
    $d['retornar'] = para_retornar($e);
    return $d;
}

// nao atendidas de ontem e hoje, sem retorno completado e sem o cliente ter sido atendido depois
function para_retornar($e) {
    list($fs, $fp) = $e === null ? array('', array()) : escopo_sql('fila', 'fila');
    $rows = q("SELECT inicio, origem, num8, desfecho, detalhe, fila_nome, espera, tentativa_em
               FROM entrada WHERE inicio >= CURDATE() - INTERVAL 1 DAY AND desfecho <> 'ATENDIDA' AND num8 <> ''
               AND retorno_em IS NULL AND atendido_depois_em IS NULL AND detalhe <> 'Caiu em até 2s'$fs
               ORDER BY inicio DESC", $fp)->fetchAll();
    $vistos = array(); $out = array();
    foreach ($rows as $r) {
        if (isset($vistos[$r['num8']])) { $out[$vistos[$r['num8']]]['vezes']++; continue; }
        $vistos[$r['num8']] = count($out);
        $r['vezes'] = 1;
        $out[] = $r;
    }
    return array_slice($out, 0, 60);
}

// ------------------------------------------------------------------ desempenho da operacao (Ao vivo)
// Ultimas N horas (1, 6, 12 ou 24), em intervalos de 5 min (1 h), 30 min (6 h) ou 1 h. So chamadas ja encerradas:
// o coletor grava a entrante quando ela termina (a cada minuto). Formulas em INDICADORES.md.
function desempenho() {
    $horas = (int)arg('horas');
    $passos = array(1 => 300, 6 => 1800, 12 => 3600, 24 => 3600);
    if (!isset($passos[$horas])) $horas = 6;
    $b = $passos[$horas];
    $L = limites();
    $fim = time();
    // N intervalos inteiros terminando no intervalo atual (que ainda esta em andamento)
    $ini = (int)(floor($fim / $b) * $b) - ((int)($horas * 3600 / $b) - 1) * $b;
    list($es, $ep) = escopo_sql('fila', 'fila');
    // fila: uma ou varias separadas por virgula (filtro de filas do Dashboard)
    $sel = array_values(array_filter(array_map('trim', explode(',', arg('fila'))), 'strlen'));
    if ($sel) {
        $e = escopo(); $existe = mapa_status('filas');
        foreach ($sel as $fila)
            if (!isset($existe[$fila]) || ($e !== null && !in_array($fila, $e['filas'], true))) throw new Exception('Fila sem acesso.', 400);
        $es .= ' AND fila IN (' . implode(',', array_fill(0, count($sel), '?')) . ')';
        $ep = array_merge($ep, $sel);
    }
    $p = array_merge(array((int)$L['sla_segundos'], (int)$L['sla_ignorar_abandono_s'], date('Y-m-d H:i:s', $ini)), $ep);
    $tx = sql_transf_excluir(); // transferencia: sem as filas que transferem por funcao (ex.: triagem)
    $st = q("SELECT FLOOR(UNIX_TIMESTAMP(inicio) / $b) * $b k, COUNT(*) recebidas, SUM(desfecho = 'ATENDIDA') atendidas,
                    SUM(desfecho = 'ABANDONO') abandonos, SUM(fila <> '') em_fila,
                    SUM(fila <> '' AND desfecho = 'ATENDIDA') at_fila, SUM(IF(fila <> '' AND desfecho = 'ATENDIDA', espera, 0)) esp_soma,
                    SUM(IF(desfecho = 'ATENDIDA', COALESCE(conversa_atendente, conversa), 0)) conv_soma,
                    SUM(fila <> '' AND desfecho = 'ATENDIDA' AND espera <= ?) no_sla,
                    SUM(fila <> '' AND desfecho = 'ABANDONO' AND espera < ?) aband_curtos,
                    SUM(desfecho = 'ATENDIDA' AND repassada_para <> '') repassadas,
                    SUM(desfecho = 'ATENDIDA'$tx) at_tr, SUM(desfecho = 'ATENDIDA' AND repassada_para <> ''$tx) rep_tr
             FROM entrada WHERE inicio >= ?$es GROUP BY k", $p);
    $por = array();
    while ($r = $st->fetch()) {
        foreach ($r as $k => $v) $r[$k] = (int)$v;
        $por[$r['k']] = $r;
    }
    $serie = array();
    $zero = array('recebidas' => 0, 'atendidas' => 0, 'abandonos' => 0, 'em_fila' => 0, 'at_fila' => 0, 'esp_soma' => 0, 'conv_soma' => 0,
                  'no_sla' => 0, 'aband_curtos' => 0, 'repassadas' => 0, 'at_tr' => 0, 'rep_tr' => 0);
    for ($t = $ini; $t <= $fim; $t += $b) {
        $x = isset($por[$t]) ? $por[$t] : $zero;
        $x['k'] = date('Y-m-d H:i', $t);
        $serie[] = $x;
    }
    return array('horas' => $horas, 'passo' => $b, 'de' => date('Y-m-d H:i:s', $ini), 'ate' => date('Y-m-d H:i:s', $fim), 'fila' => implode(',', $sel),
                 'sla_segundos' => (int)$L['sla_segundos'], 'serie' => $serie,
                 'coleta' => q("SELECT atualizado FROM coletor_status WHERE k = 'ultima_coleta'")->fetchColumn());
}

// ------------------------------------------------------------------ chamadas para retornar (Ao vivo)
// Nao atendidas (menos as que cairam em ate 2 s) agrupadas por numero; vale a mais recente de cada numero.
// Situacao: Retornado (retorno completado ou o cliente ligou de novo e foi atendido), Encerrado (pelo supervisor),
// Nao localizado (houve tentativa sem sucesso), Pendente. "Em andamento" a tela marca quando ha uma saida em curso
// para o numero. Tentativas, ultima e responsavel: saidas dos ramais para o numero depois da perdida.
function retornos() {
    $dias = (int)arg('dias');
    if (!in_array($dias, array(1, 2, 7), true)) $dias = 2;
    list($fs, $fp) = escopo_sql('fila', 'fila');
    $desde = date('Y-m-d 00:00:00', strtotime('-' . ($dias - 1) . ' day'));
    $rows = q("SELECT uniqueid, inicio, origem, num8, desfecho, detalhe, fila, fila_nome, espera, retorno_em, atendido_depois_em
               FROM entrada WHERE inicio >= ? AND desfecho <> 'ATENDIDA' AND num8 <> '' AND detalhe <> 'Caiu em até 2s'$fs
               ORDER BY inicio DESC", array_merge(array($desde), $fp))->fetchAll();
    $g = array();
    foreach ($rows as $r) {
        if (isset($g[$r['num8']])) { $g[$r['num8']]['vezes']++; $g[$r['num8']]['primeira'] = $r['inicio']; continue; }
        $r['vezes'] = 1; $r['primeira'] = $r['inicio'];
        $g[$r['num8']] = $r;
    }
    $nums = array_keys($g);
    $tent = array(); $acoes = array();
    foreach (array_chunk($nums, 500) as $ch) {
        $in = implode(',', array_fill(0, count($ch), '?'));
        foreach (q("SELECT num8, inicio, ramal, nome, resultado FROM saida WHERE inicio >= ? AND num8 IN ($in) ORDER BY inicio",
                   array_merge(array($desde), array_map('strval', $ch))) as $s) $tent[$s['num8']][] = $s;
        foreach (q("SELECT num8, inicio_ref, acao, motivo, usuario, ts FROM retorno_acao WHERE num8 IN ($in) ORDER BY id",
                   array_map('strval', $ch)) as $a) $acoes[$a['num8']][] = $a;
    }
    $out = array();
    foreach ($g as $k => $r) {
        $n = 0; $ult = null; $resp = ''; $ramal = '';
        if (isset($tent[$k])) foreach ($tent[$k] as $s) {
            if ($s['inicio'] <= $r['inicio']) continue;
            $n++; $ult = $s['inicio']; $ramal = $s['ramal']; $resp = $s['nome'] !== '' ? $s['nome'] : $s['ramal'];
        }
        $acao = null;
        if (isset($acoes[$k])) foreach ($acoes[$k] as $a) if ($a['inicio_ref'] >= $r['inicio']) $acao = $a;
        if ($r['retorno_em'] !== null || $r['atendido_depois_em'] !== null) $sit = 'RETORNADO';
        elseif ($acao && $acao['acao'] === 'ENCERRAR') $sit = 'ENCERRADO';
        elseif ($n > 0) $sit = 'NAO_LOCALIZADO';
        else $sit = 'PENDENTE';
        if ($sit === 'ENCERRADO') $resp = $acao['usuario'];
        $out[] = array('num8' => $k, 'inicio' => $r['inicio'], 'primeira' => $r['primeira'], 'vezes' => $r['vezes'], 'origem' => $r['origem'],
                       'desfecho' => $r['desfecho'], 'detalhe' => $r['detalhe'], 'fila' => (string)$r['fila'], 'fila_nome' => $r['fila_nome'],
                       'espera' => (int)$r['espera'], 'tentativas' => $n, 'ultima' => $ult, 'responsavel' => $resp, 'ramal' => $ramal,
                       'situacao' => $sit, 'retorno_em' => $r['retorno_em'], 'atendido_depois_em' => $r['atendido_depois_em'],
                       'acao' => $acao ? array('acao' => $acao['acao'], 'motivo' => $acao['motivo'], 'usuario' => $acao['usuario'], 'ts' => $acao['ts']) : null);
    }
    return array('dias' => $dias, 'desde' => $desde, 'lista' => $out,
                 'coleta' => q("SELECT atualizado FROM coletor_status WHERE k = 'ultima_coleta'")->fetchColumn());
}

// encerrar (ou reabrir) o retorno de um numero: vale para as perdidas dele ate inicio_ref
function retorno_acao($d) {
    $num8 = isset($d['num8']) ? preg_replace('/\D/', '', (string)$d['num8']) : '';
    $ref = isset($d['inicio']) ? (string)$d['inicio'] : '';
    $acao = isset($d['acao']) && $d['acao'] === 'REABRIR' ? 'REABRIR' : 'ENCERRAR';
    $motivo = isset($d['motivo']) ? trim((string)$d['motivo']) : '';
    if (strlen($num8) !== 8 || !preg_match('/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/', $ref)) throw new Exception('Chamada inválida.', 400);
    if (mb_strlen($motivo, 'UTF-8') > 120) throw new Exception('Motivo longo demais (até 120 caracteres).', 400);
    // so numeros que o usuario ve (escopo de filas)
    list($fs, $fp) = escopo_sql('fila', 'fila');
    $ok = q("SELECT 1 FROM entrada WHERE num8 = ? AND inicio = ? AND desfecho <> 'ATENDIDA'$fs LIMIT 1", array_merge(array($num8, $ref), $fp))->fetch();
    if (!$ok) throw new Exception('Chamada fora das suas filas ou inexistente.', 400);
    q("INSERT INTO retorno_acao (num8, inicio_ref, acao, motivo, usuario, ts) VALUES (?, ?, ?, ?, ?, NOW())",
      array($num8, $ref, $acao, $motivo, isset($_SESSION['login']) ? $_SESSION['login'] : '?'));
    return array('ok' => true);
}

// limites da transferencia para as telas da Analise (cores por atendente)
function lim_transf() {
    $L = limites();
    return array('atencao' => $L['transf_atencao'], 'critico' => $L['transf_critico'], 'excluir' => $L['transf_filas_excluir'],
                 'amostra' => $L['amostra_minima']);
}

function limites_salvar($d) {
    $def = limites_def();
    $novo = array();
    foreach ($def as $k => $x) {
        if ($x[2] === 'filas') { if (isset($d[$k])) $novo[$k] = lista_filas($d[$k]); continue; }
        if (!isset($d[$k]) || $d[$k] === '') continue;
        if (!is_numeric($d[$k])) throw new Exception($x[1] . ': informe um número.', 400);
        $v = 0 + $d[$k];
        if ($v < $x[3] || $v > $x[4]) throw new Exception($x[1] . ': use um valor de ' . $x[3] . ' a ' . $x[4] . ' ' . $x[2] . '.', 400);
        $novo[$k] = $v;
    }
    $v = array_merge(limites(), $novo);
    valida_limites($v, '');
    // o padrao novo nao pode deixar incoerente uma fila que muda so parte de um par (ex.: so a atencao)
    $nomes = mapa_status('filas');
    foreach (limites_fila() as $fila => $ov) {
        valida_limites(array_merge($v, $ov), 'Na fila ' . (isset($nomes[$fila]) ? $nomes[$fila] : $fila) . ' (valores próprios da fila)');
    }
    $u = isset($_SESSION['login']) ? $_SESSION['login'] : '?';
    foreach ($novo as $k => $x) {
        q("INSERT INTO config (k, v, usuario, atualizado) VALUES (?, ?, ?, NOW()) ON DUPLICATE KEY UPDATE v = VALUES(v), usuario = VALUES(usuario), atualizado = NOW()",
          array('lim.' . $k, (string)$x, $u));
    }
    @unlink('/var/tmp/painel-telefonia-live.json'); // a proxima consulta ja recalcula o SLA com os valores novos
    return array('ok' => true);
}

// atencao <= critico e critico <= meta, com o texto do campo que esta errado
function valida_limites($v, $onde) {
    $def = limites_def(); $pre = $onde !== '' ? $onde . ': ' : '';
    if ($v['sla_critico'] > $v['sla_meta']) throw new Exception($pre . 'o nível de serviço crítico precisa ser menor ou igual à meta.', 400);
    if ($v['atendimento_critico'] > $v['atendimento_meta']) throw new Exception($pre . 'a taxa de atendimento crítica precisa ser menor ou igual à meta.', 400);
    foreach (array(array('aguardando_atencao', 'aguardando_critico'), array('abandono_atencao', 'abandono_critico'),
                   array('espera_atencao_s', 'espera_critico_s'), array('latencia_atencao_ms', 'latencia_critico_ms'),
                   array('asa_atencao_s', 'asa_critico_s'), array('transf_atencao', 'transf_critico')) as $par) {
        if ($v[$par[0]] > $v[$par[1]]) throw new Exception($pre . $def[$par[1]][1] . ' precisa ser maior ou igual ao limite de atenção (' . $def[$par[0]][1] . ').', 400);
    }
}

// alertas de uma fila (Supervisor: so as filas dele; Administrador: qualquer uma). Campo vazio = volta ao padrao geral.
function limites_fila_salvar($d) {
    $fila = isset($d['fila']) ? preg_replace('/\D/', '', (string)$d['fila']) : '';
    $nomes = mapa_status('filas');
    if ($fila === '' || !isset($nomes[$fila])) throw new Exception('Fila inválida.', 400);
    $e = escopo();
    if ($e !== null && !in_array($fila, array_map('strval', $e['filas']), true)) throw new Exception('Essa fila não é sua.', 400);
    $def = limites_def();
    $vals = isset($d['valores']) && is_array($d['valores']) ? $d['valores'] : array();
    $novo = array(); $tirar = array();
    foreach (limites_por_fila() as $k) {
        $x = isset($vals[$k]) ? trim((string)$vals[$k]) : '';
        if ($x === '') { $tirar[] = $k; continue; }
        if (!is_numeric($x)) throw new Exception($def[$k][1] . ': informe um número.', 400);
        $n = 0 + $x;
        if ($n < $def[$k][3] || $n > $def[$k][4]) throw new Exception($def[$k][1] . ': use um valor de ' . $def[$k][3] . ' a ' . $def[$k][4] . ' ' . $def[$k][2] . '.', 400);
        $novo[$k] = $n;
    }
    valida_limites(array_merge(limites(), $novo), 'Fila ' . $nomes[$fila]);
    $u = isset($_SESSION['login']) ? $_SESSION['login'] : '?';
    foreach ($novo as $k => $x) {
        q("INSERT INTO config (k, v, usuario, atualizado) VALUES (?, ?, ?, NOW()) ON DUPLICATE KEY UPDATE v = VALUES(v), usuario = VALUES(usuario), atualizado = NOW()",
          array('limf.' . $fila . '.' . $k, (string)$x, $u));
    }
    foreach ($tirar as $k) config_limpa('limf.' . $fila . '.' . $k);
    return array('ok' => true, 'fila' => $fila, 'proprios' => count($novo));
}

// valor vazio = "nao definido" (volta ao padrao). O usuario do banco do painel nao tem DELETE em config.
function config_limpa($k) {
    q("UPDATE config SET v = '', usuario = ?, atualizado = NOW() WHERE k = ? AND v <> ''", array(isset($_SESSION['login']) ? $_SESSION['login'] : '?', $k));
}

// caminho do tvnviewer.exe: o meu (Supervisor e Administrador) e o padrao de todos (so Administrador)
// A senha do VNC e unica (Administrador) e nunca volta para a tela: so vai no link do Ver tela, para o abridor do
// computador passar ao tvnviewer. Supervisor usa sem ver.
function vnc_config() {
    $r = array('meu' => config_valor('vnc.viewer.u' . (int)$_SESSION['uid']), 'padrao' => config_valor('vnc.viewer'),
               'efetivo' => vnc_viewer(), 'pode_padrao' => eh_admin(), 'senha_definida' => config_valor('vnc.senha') !== '');
    $r['senha_quem'] = '';
    if (eh_admin() && $r['senha_definida']) {
        $x = q("SELECT usuario, atualizado FROM config WHERE k = 'vnc.senha'")->fetch();
        if ($x) $r['senha_quem'] = $x['usuario'] . ' em ' . date('d/m/Y H:i', strtotime($x['atualizado']));
    }
    return $r;
}
function vnc_salvar($d) {
    if (isset($d['alvo']) && $d['alvo'] === 'senha') {
        if (!eh_admin()) throw new Exception('Só o administrador muda a senha do VNC.', 400);
        $s = isset($d['senha']) ? (string)$d['senha'] : '';
        if (!empty($d['remover'])) config_limpa('vnc.senha');
        elseif ($s === '') throw new Exception('Digite a senha nova (ou marque para remover).', 400);
        elseif (strlen($s) > 64 || preg_match('/[\x00-\x1f"]/', $s)) throw new Exception('Senha inválida: até 64 caracteres, sem aspas.', 400);
        else q("INSERT INTO config (k, v, usuario, atualizado) VALUES ('vnc.senha', ?, ?, NOW()) ON DUPLICATE KEY UPDATE v = VALUES(v), usuario = VALUES(usuario), atualizado = NOW()",
               array($s, isset($_SESSION['login']) ? $_SESSION['login'] : '?'));
        return vnc_config();
    }
    $alvo = isset($d['alvo']) && $d['alvo'] === 'padrao' ? 'padrao' : 'meu';
    if ($alvo === 'padrao' && !eh_admin()) throw new Exception('Só o administrador muda o caminho padrão.', 400);
    $c = isset($d['caminho']) ? trim(trim((string)$d['caminho']), '"') : '';
    if (!vnc_viewer_valido($c)) throw new Exception('Informe o caminho completo de um tvnviewer.exe num disco do computador (ex.: C:\\Program Files\\TightVNC\\tvnviewer.exe).', 400);
    $k = $alvo === 'padrao' ? 'vnc.viewer' : 'vnc.viewer.u' . (int)$_SESSION['uid'];
    if ($c === '') config_limpa($k);
    else q("INSERT INTO config (k, v, usuario, atualizado) VALUES (?, ?, ?, NOW()) ON DUPLICATE KEY UPDATE v = VALUES(v), usuario = VALUES(usuario), atualizado = NOW()",
           array($k, $c, isset($_SESSION['login']) ? $_SESSION['login'] : '?'));
    return vnc_config();
}

// ------------------------------------------------------------------ dia de uma fila (aba Filas)
function fila_dia($fila) {
    $e = escopo();
    $existe = mapa_status('filas');
    if (!isset($existe[$fila]) || ($e !== null && !in_array($fila, $e['filas'], true))) throw new Exception('Fila sem acesso.', 400);
    $hoje = date('Y-m-d 00:00:00'); $p = array($hoje, $fila);
    $res = array('fila' => $fila, 'nome' => $existe[$fila]);
    $h = array();
    foreach (q("SELECT HOUR(inicio) h, SUM(desfecho = 'ATENDIDA') a, SUM(desfecho <> 'ATENDIDA') b FROM entrada
                WHERE inicio >= ? AND fila = ? GROUP BY h", $p) as $r) $h[(int)$r['h']] = $r;
    $ini = $h ? min(7, min(array_keys($h))) : 7; $fim = max((int)date('G'), $h ? max(array_keys($h)) : 0);
    $serie = array();
    for ($i = $ini; $i <= $fim; $i++) {
        $serie[] = array('k' => date('Y-m-d') . sprintf(' %02d:00', $i), 'atendidas' => isset($h[$i]) ? (int)$h[$i]['a'] : 0,
                         'perdidas' => isset($h[$i]) ? (int)$h[$i]['b'] : 0);
    }
    $res['serie'] = $serie;
    $L = limites(); $slaS = (int)$L['sla_segundos']; $ign = (int)$L['sla_ignorar_abandono_s'];
    $res['sla_segundos'] = $slaS;
    $res['resumo'] = q("SELECT COUNT(*) total, SUM(desfecho = 'ATENDIDA') atendidas, SUM(desfecho = 'ABANDONO') abandonos,
                        SUM(desfecho = 'ABANDONO' AND espera < $ign) aband_curtos,
                        SUM(desfecho = 'ATENDIDA' AND espera <= $slaS) no_sla, ROUND(AVG(IF(desfecho = 'ATENDIDA', espera, NULL))) espera_media,
                        MAX(IF(desfecho = 'ATENDIDA', espera, NULL)) espera_max, ROUND(AVG(IF(desfecho = 'ATENDIDA', conversa, NULL))) conversa_media
                        FROM entrada WHERE inicio >= ? AND fila = ?", $p)->fetch();
    $res['atendentes'] = q("SELECT atendente, COUNT(*) atendidas, ROUND(AVG(conversa)) conversa_media, ROUND(AVG(espera)) espera_media
                            FROM entrada WHERE inicio >= ? AND fila = ? AND desfecho = 'ATENDIDA' AND atendente <> ''
                            GROUP BY atendente", $p)->fetchAll();
    $res['ultimas'] = q("SELECT inicio, origem, desfecho, detalhe, atendente, espera, conversa FROM entrada
                         WHERE inicio >= ? AND fila = ? ORDER BY inicio DESC LIMIT 15", $p)->fetchAll();
    return $res;
}

// ------------------------------------------------------------------ entrantes
function entradas($de, $ate) {
    list($fs, $fp) = escopo_sql('fila', 'fila');
    $p = array_merge(array($de, $ate), $fp);
    $L = limites(); $slaS = (int)$L['sla_segundos']; $ign = (int)$L['sla_ignorar_abandono_s'];
    $res = array('de' => $de, 'ate' => $ate, 'sla_segundos' => $slaS);
    $res['resumo'] = q("SELECT desfecho, COUNT(*) n FROM entrada WHERE inicio >= ? AND inicio < ?$fs GROUP BY desfecho ORDER BY n DESC", $p)->fetchAll();
    $res['detalhes'] = q("SELECT desfecho, detalhe, COUNT(*) n FROM entrada WHERE inicio >= ? AND inicio < ?$fs AND desfecho <> 'ATENDIDA'
                          GROUP BY desfecho, detalhe ORDER BY n DESC", $p)->fetchAll();
    list($tipo, $expr) = por_serie($de, $ate);
    $res['serie_tipo'] = $tipo;
    $res['serie'] = q("SELECT $expr k, SUM(desfecho = 'ATENDIDA') atendidas, SUM(desfecho <> 'ATENDIDA') perdidas
                       FROM entrada WHERE inicio >= ? AND inicio < ?$fs GROUP BY k ORDER BY k", $p)->fetchAll();
    $res['filas'] = q("SELECT fila, MAX(fila_nome) nome, COUNT(*) total, SUM(desfecho = 'ATENDIDA') atendidas,
                       SUM(desfecho = 'ABANDONO') abandonos, ROUND(AVG(IF(desfecho = 'ATENDIDA', espera, NULL))) espera_media,
                       SUM(desfecho = 'ATENDIDA' AND espera <= $slaS) no_sla, SUM(desfecho = 'ABANDONO' AND espera < $ign) aband_curtos
                       FROM entrada WHERE inicio >= ? AND inicio < ?$fs AND fila <> '' GROUP BY fila ORDER BY total DESC", $p)->fetchAll();
    $res['atendentes'] = q("SELECT atendente, COUNT(*) atendidas, ROUND(AVG(conversa)) conversa_media, ROUND(AVG(espera)) espera_media
                            FROM entrada WHERE inicio >= ? AND inicio < ?$fs AND desfecho = 'ATENDIDA' AND atendente <> ''
                            GROUP BY atendente ORDER BY atendidas DESC", $p)->fetchAll();
    $esp = array();
    foreach (q("SELECT espera FROM entrada WHERE inicio >= ? AND inicio < ?$fs AND desfecho = 'ATENDIDA' AND fila <> ''", $p) as $r) $esp[] = (int)$r['espera'];
    $res['espera'] = array('media' => $esp ? (int)round(array_sum($esp) / count($esp)) : 0, 'mediana' => percentil($esp, 0.5),
                           'p90' => percentil($esp, 0.9), 'max' => $esp ? max($esp) : 0);
    $res['lista'] = q("SELECT inicio, origem, linha, tronco, desfecho, detalhe, fila_nome, espera, duracao,
                       tentativa_em, retorno_em, atendido_depois_em
                       FROM entrada WHERE inicio >= ? AND inicio < ?$fs AND desfecho <> 'ATENDIDA' ORDER BY inicio DESC LIMIT 5000", $p)->fetchAll();
    return $res;
}

// ------------------------------------------------------------------ saidas
function saidas($de, $ate) {
    $CAUSAS = causas();
    list($fs, $fp) = escopo_sql('ramal', 'ramal');
    $p = array_merge(array($de, $ate), $fp);
    list($ts, $tp) = escopo_sql('s.ramal', 'ramal');
    $res = array('de' => $de, 'ate' => $ate);
    $res['resumo'] = q("SELECT resultado, COUNT(*) n FROM saida WHERE inicio >= ? AND inicio < ?$fs GROUP BY resultado", $p)->fetchAll();
    $res['motivos'] = q("SELECT motivo, grupo, COUNT(*) n FROM saida WHERE inicio >= ? AND inicio < ?$fs AND resultado = 'NAO_COMPLETADA'
                         GROUP BY motivo, grupo ORDER BY n DESC", $p)->fetchAll();
    list($tipo, $expr) = por_serie($de, $ate);
    $res['serie_tipo'] = $tipo;
    $res['serie'] = q("SELECT $expr k, SUM(resultado = 'COMPLETADA') completadas, SUM(resultado <> 'COMPLETADA') falhas
                       FROM saida WHERE inicio >= ? AND inicio < ?$fs GROUP BY k ORDER BY k", $p)->fetchAll();
    $tr = array();
    foreach (q("SELECT t.tronco, t.status, t.causa, COUNT(*) n FROM saida_tentativa t" . ($ts ? " JOIN saida s ON s.callid = t.callid" : '') . "
                WHERE t.inicio >= ? AND t.inicio < ?$ts GROUP BY t.tronco, t.status, t.causa ORDER BY n DESC", array_merge(array($de, $ate), $tp)) as $r) {
        $t = $r['tronco'];
        if (!isset($tr[$t])) $tr[$t] = array('tronco' => $t, 'tentativas' => 0, 'atendidas' => 0, 'falhas' => array());
        $tr[$t]['tentativas'] += $r['n'];
        if ($r['status'] === 'ANSWER') { $tr[$t]['atendidas'] += $r['n']; continue; }
        if ($r['status'] === '?' || $r['status'] === 'CANCEL') { $rot = 'Atendente desligou cedo'; }
        elseif ($r['status'] === 'NOANSWER') { $rot = 'Chamou sem atender'; }
        else { $rot = isset($CAUSAS[(int)$r['causa']]) ? $CAUSAS[(int)$r['causa']] : $r['status'] . ' / causa ' . $r['causa']; }
        $tr[$t]['falhas'][] = array('motivo' => $rot, 'n' => (int)$r['n'], 'status' => $r['status'], 'causa' => $r['causa']);
    }
    $res['troncos'] = array_values($tr);
    $res['ramais'] = q("SELECT ramal, MAX(nome) nome, COUNT(*) total, SUM(resultado = 'COMPLETADA') completadas,
                        SUM(grupo = 'rota') sem_rota, SUM(grupo IN ('numero')) numero_invalido, SUM(grupo = 'rede') rede
                        FROM saida WHERE inicio >= ? AND inicio < ?$fs GROUP BY ramal ORDER BY total DESC", $p)->fetchAll();
    $res['tipos'] = q("SELECT tipo, COUNT(*) total, SUM(resultado = 'COMPLETADA') completadas
                       FROM saida WHERE inicio >= ? AND inicio < ?$fs GROUP BY tipo ORDER BY total DESC", $p)->fetchAll();
    $res['lista'] = q("SELECT inicio, ramal, nome, numero, tipo, tronco, tentativas, motivo, detalhe, grupo, sip, falha_tronco, espera, chamou
                       FROM saida WHERE inicio >= ? AND inicio < ?$fs AND resultado = 'NAO_COMPLETADA' ORDER BY inicio DESC LIMIT 5000", $p)->fetchAll();
    return $res;
}

// ------------------------------------------------------------------ analise (comparativos, fila, troncos)
function analise_data($k, $padrao) {
    $v = arg($k);
    if ($v === '') $v = $padrao;
    if (!preg_match('/^\d{4}-\d\d-\d\d$/', $v) || strtotime($v) === false) throw new Exception('Data inválida.', 400);
    return $v;
}

// periodo de/ate (dias inteiros); $corte "HH:MM" limita o ultimo dia (comparar "ate o mesmo horario")
function analise_periodo($suf) {
    $de = analise_data('de' . $suf, date('Y-m-d'));
    $ate = analise_data('ate' . $suf, $de);
    if ($ate < $de) { $t = $de; $de = $ate; $ate = $t; }
    $dias = (int)round((strtotime($ate) - strtotime($de)) / 86400) + 1;
    if ($dias > 400) throw new Exception('Período longo demais (máximo de 400 dias).', 400);
    $corte = arg('corte');
    $fim = preg_match('/^([01]\d|2[0-3]):[0-5]\d$/', $corte) ? $ate . ' ' . $corte . ':00' : date('Y-m-d', strtotime($ate . ' +1 day')) . ' 00:00:00';
    return array('ini' => $de . ' 00:00:00', 'fim' => $fim, 'de' => $de, 'ate' => $ate, 'dias' => $dias);
}

// filtros comuns: escopo do usuario + fila (entrantes da fila; saidas dos ramais membros dela) + tronco
function analise_filtros() {
    $e = escopo();
    $fila = arg('fila');
    $tronco = $e === null ? arg('tronco') : '';  // usuario restrito nao ve troncos
    $filas = mapa_status('filas');
    if ($fila !== '' && (!isset($filas[$fila]) || ($e !== null && !in_array($fila, $e['filas'], true)))) throw new Exception('Fila sem acesso.', 400);
    list($es, $ep) = escopo_sql('fila', 'fila');
    list($ss, $sp) = escopo_sql('ramal', 'ramal');
    if ($fila !== '') {
        $es .= ' AND fila = ?'; $ep[] = $fila;
        $m = mapa_status('membros');
        $r = isset($m[$fila]) ? array_map('strval', $m[$fila]) : array();
        $ss .= $r ? ' AND ramal IN (' . implode(',', array_fill(0, count($r), '?')) . ')' : ' AND 1 = 0';
        $sp = array_merge($sp, $r);
    }
    if ($tronco !== '') { $es .= ' AND tronco = ?'; $ep[] = $tronco; $ss .= ' AND tronco = ?'; $sp[] = $tronco; }
    return array('fila' => $fila, 'tronco' => $tronco, 'e' => array($es, $ep), 's' => array($ss, $sp));
}

function analise_opcoes() {
    $e = escopo();
    $filas = mapa_status('filas');
    if ($e !== null) $filas = array_intersect_key($filas, array_flip($e['filas']));
    asort($filas);
    $tr = array();
    if ($e === null) {
        $t = mapa_status('troncos');
        foreach (isset($t['entrada']) ? $t['entrada'] : array() as $x) $tr[$x] = true;
        foreach (q("SELECT DISTINCT tronco FROM entrada WHERE inicio >= NOW() - INTERVAL 400 DAY AND tronco <> ''
                    UNION SELECT DISTINCT tronco FROM saida_tentativa WHERE inicio >= NOW() - INTERVAL 400 DAY AND tronco <> ''") as $r) $tr[$r['tronco']] = true;
        ksort($tr);
    }
    // primeiro dia com dados: antes dele a comparação fica sem base (o coletor começou depois)
    $h = q("SELECT (SELECT DATE(MIN(inicio)) FROM entrada) e, (SELECT DATE(MIN(inicio)) FROM saida) s")->fetch();
    return array('filas' => $filas, 'troncos' => array_keys($tr), 'restrito' => $e !== null, 'hoje' => date('Y-m-d'), 'agora' => date('H:i'),
                 'historico' => array('e' => $h['e'], 's' => $h['s']));
}

// todos os numeros de um periodo, com os filtros
function analise_resumo($P, $F) {
    list($es, $ep) = $F['e']; list($ss, $sp) = $F['s'];
    $pe = array_merge(array($P['ini'], $P['fim']), $ep);
    $ps = array_merge(array($P['ini'], $P['fim']), $sp);
    $we = "FROM entrada WHERE inicio >= ? AND inicio < ?$es";
    $ws = "FROM saida WHERE inicio >= ? AND inicio < ?$ss";
    $L = limites(); $slaS = (int)$L['sla_segundos']; $ign = (int)$L['sla_ignorar_abandono_s'];
    $r = array('de' => $P['de'], 'ate' => $P['ate'], 'dias' => $P['dias'], 'fim' => $P['fim'], 'sla_segundos' => $slaS);
    $r['e'] = q("SELECT COUNT(*) total, SUM(desfecho = 'ATENDIDA') atendidas, SUM(desfecho = 'ABANDONO') abandonos,
                 SUM(desfecho = 'URA') ura, SUM(desfecho = 'FORA_HORARIO') fora_horario, SUM(desfecho IN ('TIMEOUT', 'SEM_ATENDENTE')) sem_atendente,
                 SUM(fila <> '') em_fila, SUM(desfecho = 'ATENDIDA' AND fila <> '') atendidas_fila,
                 SUM(desfecho = 'ATENDIDA' AND fila <> '' AND espera <= $slaS) no_sla,
                 SUM(desfecho = 'ABANDONO' AND fila <> '' AND espera < $ign) aband_curtos_fila,
                 AVG(IF(desfecho = 'ATENDIDA' AND fila <> '', espera, NULL)) espera_media,
                 AVG(IF(desfecho = 'ABANDONO', espera, NULL)) espera_abandono,
                 AVG(IF(desfecho = 'ATENDIDA', conversa, NULL)) conversa_media, SUM(IF(desfecho = 'ATENDIDA', conversa, 0)) conversa_total,
                 SUM(desfecho <> 'ATENDIDA' AND retorno_em IS NOT NULL) retornadas,
                 SUM(desfecho <> 'ATENDIDA' AND num8 <> '' AND retorno_em IS NULL AND atendido_depois_em IS NULL AND detalhe <> 'Caiu em até 2s') sem_retorno
                 $we", $pe)->fetch();
    $esp = array();
    foreach (q("SELECT espera $we AND desfecho = 'ATENDIDA' AND fila <> ''", $pe) as $x) $esp[] = (int)$x['espera'];
    $r['e']['espera_p90'] = percentil($esp, 0.9);
    $r['s'] = q("SELECT COUNT(*) total, SUM(resultado = 'COMPLETADA') completadas, SUM(grupo = 'destino') destino, SUM(grupo = 'ramal') ramal,
                 SUM(grupo IN ('numero', 'rota')) numero, SUM(grupo = 'rede') rede,
                 AVG(IF(resultado = 'COMPLETADA', duracao, NULL)) duracao_media, SUM(IF(resultado = 'COMPLETADA', duracao, 0)) duracao_total
                 $ws", $ps)->fetch();
    foreach (array('e', 's') as $k) foreach ($r[$k] as $c => $v) $r[$k][$c] = $v === null ? null : round((float)$v, 1);
    $r['hora_e'] = q("SELECT HOUR(inicio) h, COUNT(*) n, SUM(desfecho = 'ATENDIDA') a $we GROUP BY h", $pe)->fetchAll();
    $r['hora_s'] = q("SELECT HOUR(inicio) h, COUNT(*) n, SUM(resultado = 'COMPLETADA') c $ws GROUP BY h", $ps)->fetchAll();
    $r['dia_e'] = q("SELECT DATE(inicio) d, COUNT(*) n, SUM(desfecho = 'ATENDIDA') a $we GROUP BY d", $pe)->fetchAll();
    $r['dia_s'] = q("SELECT DATE(inicio) d, COUNT(*) n, SUM(resultado = 'COMPLETADA') c $ws GROUP BY d", $ps)->fetchAll();
    $r['filas'] = q("SELECT fila, MAX(fila_nome) nome, COUNT(*) total, SUM(desfecho = 'ATENDIDA') atendidas, SUM(desfecho = 'ABANDONO') abandonos,
                     ROUND(AVG(IF(desfecho = 'ATENDIDA', espera, NULL))) espera_media $we AND fila <> '' GROUP BY fila", $pe)->fetchAll();
    $r['motivos_e'] = q("SELECT desfecho, detalhe, COUNT(*) n $we AND desfecho <> 'ATENDIDA' GROUP BY desfecho, detalhe", $pe)->fetchAll();
    $r['motivos_s'] = q("SELECT motivo, grupo, COUNT(*) n $ws AND resultado = 'NAO_COMPLETADA' GROUP BY motivo, grupo", $ps)->fetchAll();
    if (escopo() === null) {
        $r['troncos_e'] = q("SELECT tronco, COUNT(*) n, SUM(desfecho = 'ATENDIDA') a $we GROUP BY tronco", $pe)->fetchAll();
        $r['troncos_s'] = q("SELECT tronco, COUNT(*) n, SUM(resultado = 'COMPLETADA') c $ws GROUP BY tronco", $ps)->fetchAll();
    }
    return $r;
}

function analise_comp() {
    $F = analise_filtros();
    return array('a' => analise_resumo(analise_periodo('_a'), $F), 'b' => analise_resumo(analise_periodo('_b'), $F),
                 'fila' => $F['fila'], 'tronco' => $F['tronco']);
}

// quantas vezes cada dia da semana (1 = domingo, como no DAYOFWEEK) aparece no periodo
function dias_semana($P) {
    $c = array_fill(1, 7, 0);
    for ($t = strtotime($P['de']); $t <= strtotime($P['ate']); $t = strtotime('+1 day', $t)) $c[(int)date('w', $t) + 1]++;
    return $c;
}

function analise_fila() {
    $F = analise_filtros();
    $P = analise_periodo('');
    $r = analise_resumo($P, $F);
    list($es, $ep) = $F['e'];
    $pe = array_merge(array($P['ini'], $P['fim']), $ep);
    $we = "FROM entrada WHERE inicio >= ? AND inicio < ?$es";
    $tx = sql_transf_excluir();
    $r['fila'] = $F['fila'];
    $r['dias_semana'] = dias_semana($P);
    $r['calor'] = q("SELECT DAYOFWEEK(inicio) d, HOUR(inicio) h, COUNT(*) n, SUM(desfecho = 'ATENDIDA') a $we GROUP BY d, h", $pe)->fetchAll();
    $r['faixas'] = q("SELECT CASE WHEN espera <= 15 THEN 1 WHEN espera <= 30 THEN 2 WHEN espera <= 60 THEN 3 WHEN espera <= 120 THEN 4
                      WHEN espera <= 300 THEN 5 ELSE 6 END f, SUM(desfecho = 'ATENDIDA') a, SUM(desfecho = 'ABANDONO') b
                      $we AND fila <> '' AND desfecho IN ('ATENDIDA', 'ABANDONO') GROUP BY f", $pe)->fetchAll();
    // tempo do atendente: a perna dele no CDR (sem o que veio depois de um repasse); sem ela, a conversa da fila
    $r['atendentes'] = q("SELECT atendente, MAX(ramal) ramal, COUNT(*) atendidas, ROUND(AVG(COALESCE(conversa_atendente, conversa))) conversa_media,
                          ROUND(AVG(espera)) espera_media, SUM(COALESCE(conversa_atendente, conversa)) conversa_total,
                          SUM(repassada_para <> '') repassadas, SUM(detalhe = 'Atendida, mas o cliente desligou em até 5s') curtas,
                          SUM(1$tx) at_meta, SUM(repassada_para <> ''$tx) rep_meta
                          $we AND desfecho = 'ATENDIDA' AND atendente <> '' GROUP BY atendente ORDER BY atendidas DESC", $pe)->fetchAll();
    $r['lim_transf'] = lim_transf();
    list($tipo, $expr) = por_serie($P['ini'], $P['fim']);
    $r['serie_tipo'] = $tipo;
    $r['serie'] = q("SELECT $expr k, SUM(desfecho = 'ATENDIDA') atendidas, SUM(desfecho <> 'ATENDIDA') perdidas $we GROUP BY k ORDER BY k", $pe)->fetchAll();
    return $r;
}

// detalhamento das ligacoes, uma a uma, recebidas e efetuadas, filtradas por tronco.
// Recebida: por onde passou (URA, filas, estouros), quem atendeu, quanto falou e para quem foi transferida
// (ramal ou outra fila, e quem atendeu la), na ordem. Efetuada: ramal, numero, tronco(s) tentados e resultado.
function analise_ligacoes() {
    $P = analise_periodo('');
    $e = escopo();
    $filas = mapa_status('filas');
    $nomes = mapa_status('ramais');
    $tronco = $e === null ? arg('tronco') : '';  // usuario restrito nao ve troncos
    $sentido = arg('sentido');
    if ($sentido !== 'E' && $sentido !== 'S') $sentido = '';
    list($es, $ep) = escopo_sql('fila', 'fila');
    $w = "inicio >= ? AND inicio < ?$es"; $p = array_merge(array($P['ini'], $P['fim']), $ep);
    if ($tronco !== '') { $w .= ' AND tronco = ?'; $p[] = $tronco; }
    $num = preg_replace('/\D/', '', arg('numero'));
    if ($num !== '') { $w .= ' AND origem LIKE ?'; $p[] = '%' . $num . '%'; }
    $rows = $sentido === 'S' ? array() : q("SELECT uniqueid, inicio, tronco, linha, origem, desfecho, detalhe, fila, fila_nome, atendente, ramal, espera, duracao,
                      conversa, conversa_atendente, repassada_para, trilha, retorno_em
               FROM entrada WHERE $w ORDER BY inicio", $p)->fetchAll();
    // passagens pelas filas (estouro de uma fila para outra, abandono, tecla) vindas do queue_log
    $ev = array();
    $nomes_ev = array('CONNECT' => 'atendida', 'ABANDON' => 'abandonou', 'EXITWITHTIMEOUT' => 'estourou', 'EXITWITHKEY' => 'saiu por tecla', 'EXITEMPTY' => 'fila vazia');
    if ($rows) {
        $st = q("SELECT callid, ts, fila, evento, d1, d2, d3 FROM fila_evento WHERE ts >= ? AND ts < ? + INTERVAL 3 HOUR
                 AND evento IN ('ENTERQUEUE', 'CONNECT', 'ABANDON', 'EXITWITHTIMEOUT', 'EXITWITHKEY', 'EXITEMPTY') ORDER BY ts, id", array($P['ini'], $P['fim']));
        while ($r = $st->fetch()) {
            $c = $r['callid'];
            if ($r['evento'] === 'ENTERQUEUE') { $ev[$c][] = array('fila' => $r['fila'], 'ev' => '', 'espera' => null); continue; }
            if (empty($ev[$c])) continue;
            $k = count($ev[$c]) - 1;
            if ($ev[$c][$k]['ev'] !== '') continue;
            $ev[$c][$k]['ev'] = $nomes_ev[$r['evento']];
            $esp = $r['evento'] === 'CONNECT' ? $r['d1'] : ($r['evento'] === 'EXITWITHKEY' ? $r['d2'] : $r['d3']);
            $ev[$c][$k]['espera'] = is_numeric($esp) ? (int)$esp : null;
        }
    }
    $nf = function ($c) use ($filas) { return isset($filas[$c]) ? $filas[$c] : $c; };
    $nr = function ($r) use ($nomes) { return isset($nomes[$r]) && $nomes[$r] !== '' ? $nomes[$r] : ''; };
    $filtro = arg('desfecho');
    $ramal_f = preg_replace('/\D/', '', arg('ramal'));
    $c = array('total' => 0, 'recebidas' => 0, 'atendidas' => 0, 'transferidas' => 0, 'nao_atendidas' => 0, 'conv_soma' => 0, 'conv_n' => 0, 'esp_soma' => 0, 'esp_n' => 0,
               'efetuadas' => 0, 'completadas' => 0, 'nao_completadas' => 0, 'fal_soma' => 0, 'fal_n' => 0);
    $lista = array(); $ramais_vistos = array();
    foreach ($rows as $r) {
        $t = $r['trilha'] ? json_decode($r['trilha'], true) : array();
        if (!is_array($t)) $t = array();
        $passos = array();
        foreach ($t as $x) {
            if ($x['t'] === 'at') {
                $passos[] = array('t' => 'at', 'fila' => (string)$x['fila'], 'fila_nome' => $x['fila'] !== '' ? $nf($x['fila']) : '', 'ramal' => (string)$x['ramal'],
                                  'nome' => $nr($x['ramal']), 'ini' => $x['ini'], 'conv' => (int)$x['conv']);
                $ramais_vistos[$x['ramal']] = true;
            } elseif ($x['t'] === 'xf') {
                $passos[] = array('t' => 'xf', 'para' => (string)$x['para'], 'tipo' => $x['tipo'], 'ini' => $x['ini'],
                                  'nome' => $x['tipo'] === 'fila' ? $nf($x['para']) : $nr($x['para']));
            } else {
                $passos[] = array('t' => 'na', 'fila' => (string)$x['fila'], 'fila_nome' => $x['fila'] !== '' ? $nf($x['fila']) : '');
            }
        }
        $filas_pass = array();
        if (isset($ev[$r['uniqueid']])) foreach ($ev[$r['uniqueid']] as $x) $filas_pass[] = array('fila' => $x['fila'], 'nome' => $nf($x['fila']), 'ev' => $x['ev'], 'espera' => $x['espera']);
        $transf = $r['repassada_para'] !== '';
        $at = $r['desfecho'] === 'ATENDIDA';
        if ($ramal_f !== '') {
            $tem = false;
            foreach ($passos as $x) if (($x['t'] === 'at' && $x['ramal'] === $ramal_f) || ($x['t'] === 'xf' && $x['para'] === $ramal_f)) $tem = true;
            if (!$tem) continue;
        }
        $c['total']++; $c['recebidas']++;
        if ($at) $c['atendidas']++; else $c['nao_atendidas']++;
        if ($transf) $c['transferidas']++;
        $conv = $r['conversa_atendente'] !== null ? (int)$r['conversa_atendente'] : (int)$r['conversa'];
        if ($at) { $c['conv_soma'] += $conv; $c['conv_n']++; }
        if ($at && $r['fila'] !== '') { $c['esp_soma'] += (int)$r['espera']; $c['esp_n']++; }
        if ($filtro === 'ATENDIDA' && !$at) continue;
        if ($filtro === 'NAO' && $at) continue;
        if ($filtro === 'TRANSF' && !$transf) continue;
        $lista[] = array('sentido' => 'E', 'id' => $r['uniqueid'], 'inicio' => $r['inicio'], 'origem' => $r['origem'], 'did' => $r['linha'], 'tronco' => $r['tronco'],
                         'desfecho' => $r['desfecho'], 'detalhe' => $r['detalhe'], 'fila' => $r['fila'], 'fila_nome' => $r['fila'] !== '' ? $nf($r['fila']) : '',
                         'espera' => (int)$r['espera'], 'duracao' => (int)$r['duracao'], 'atendente' => $r['atendente'], 'ramal' => $r['ramal'],
                         'conversa' => $at ? $conv : null, 'transferida' => $r['repassada_para'], 'filas' => $filas_pass, 'passos' => $passos,
                         'retorno' => $r['retorno_em']);
    }
    // ligacoes efetuadas pelos ramais (o tronco vale se foi o usado ou se foi tentado nela)
    if ($sentido !== 'E') {
        list($ss, $sp) = escopo_sql('ramal', 'ramal');
        $w = "inicio >= ? AND inicio < ?$ss"; $p = array_merge(array($P['ini'], $P['fim']), $sp);
        if ($tronco !== '') { $w .= ' AND (tronco = ? OR callid IN (SELECT callid FROM saida_tentativa WHERE tronco = ? AND inicio >= ? AND inicio < ?))';
                              $p = array_merge($p, array($tronco, $tronco, $P['ini'], $P['fim'])); }
        if ($num !== '') { $w .= ' AND numero LIKE ?'; $p[] = '%' . $num . '%'; }
        if ($ramal_f !== '') { $w .= ' AND ramal = ?'; $p[] = $ramal_f; }
        foreach (q("SELECT callid, inicio, ramal, nome, numero, tipo, tronco, tentativas, resultado, motivo, sip, espera, duracao
                    FROM saida WHERE $w ORDER BY inicio", $p) as $r) {
            $ok = $r['resultado'] === 'COMPLETADA';
            $c['total']++; $c['efetuadas']++;
            if ($ok) { $c['completadas']++; $c['fal_soma'] += (int)$r['duracao']; $c['fal_n']++; } else $c['nao_completadas']++;
            if ($r['ramal'] !== '') $ramais_vistos[$r['ramal']] = true;
            if ($filtro === 'ATENDIDA' && !$ok) continue;
            if ($filtro === 'NAO' && $ok) continue;
            if ($filtro === 'TRANSF') continue;
            $lista[] = array('sentido' => 'S', 'id' => $r['callid'], 'inicio' => $r['inicio'], 'origem' => $r['numero'], 'did' => '', 'tipo' => $r['tipo'],
                             'tronco' => $r['tronco'], 'tentativas' => $r['tentativas'], 'desfecho' => $r['resultado'], 'detalhe' => $ok ? '' : $r['motivo'],
                             'sip' => $r['sip'], 'fila' => '', 'fila_nome' => '', 'espera' => (int)$r['espera'], 'duracao' => (int)$r['espera'] + (int)$r['duracao'],
                             'atendente' => '', 'ramal' => $r['ramal'], 'nome' => $r['nome'] !== '' ? $r['nome'] : $nr($r['ramal']),
                             'conversa' => $ok ? (int)$r['duracao'] : null, 'transferida' => '', 'filas' => array(), 'passos' => array(), 'retorno' => null);
        }
        usort($lista, function ($a, $b) { return strcmp($a['inicio'], $b['inicio']); });
    }
    $c['conversa_media'] = $c['conv_n'] ? (int)round($c['conv_soma'] / $c['conv_n']) : null;
    $c['espera_media'] = $c['esp_n'] ? (int)round($c['esp_soma'] / $c['esp_n']) : null;
    $c['falou_media_s'] = $c['fal_n'] ? (int)round($c['fal_soma'] / $c['fal_n']) : null;
    $total = count($lista);
    $lista = array_reverse(array_slice($lista, -1500));
    $rs = array();
    foreach (array_keys($ramais_vistos) as $x) $rs[] = array('ramal' => (string)$x, 'nome' => $nr($x));
    usort($rs, function ($a, $b) { return strcmp($a['nome'] . $a['ramal'], $b['nome'] . $b['ramal']); });
    return array('de' => $P['de'], 'ate' => $P['ate'], 'dias' => $P['dias'], 'tronco' => $tronco, 'sentido' => $sentido, 'desfecho' => $filtro, 'ramal' => $ramal_f,
                 'numero' => $num, 'numeros' => $c, 'ramais' => $rs, 'lista' => $lista, 'total' => $total);
}

// detalhamento das filas, passagem a passagem (o antigo "relatorios"): cada entrada numa fila e como ela terminou ali,
// e o resumo por atendente (quantas atendeu, tempo, repasses), com as ligacoes de quem for escolhido.
// Uma ligacao que estoura de uma fila para outra aparece nas duas: "Estourou" numa e "Atendida" na outra.
function analise_registro() {
    $P = analise_periodo('');
    $e = escopo();
    $fila = arg('fila');
    $filas = mapa_status('filas');
    if ($fila !== '' && (!isset($filas[$fila]) || ($e !== null && !in_array($fila, $e['filas'], true)))) throw new Exception('Fila sem acesso.', 400);
    list($es, $ep) = escopo_sql('f.fila', 'fila');
    $w = "f.ts >= ? AND f.ts < ?$es"; $p = array_merge(array($P['ini'], $P['fim']), $ep);
    if ($fila !== '') { $w .= ' AND f.fila = ?'; $p[] = $fila; }
    $nomes = array('CONNECT' => 'Atendida', 'ABANDON' => 'Abandonou', 'EXITWITHTIMEOUT' => 'Estourou', 'EXITWITHKEY' => 'Saiu por tecla', 'EXITEMPTY' => 'Fila vazia');
    $entraram = (int)q("SELECT COUNT(*) FROM fila_evento f WHERE $w AND f.evento = 'ENTERQUEUE'", $p)->fetchColumn();
    $cli = array();
    foreach (q("SELECT f.callid, f.d2 FROM fila_evento f WHERE $w AND f.evento = 'ENTERQUEUE'", $p) as $r) $cli[$r['callid']] = $r['d2'];
    // DID do queue_log (vem com fila NONE): serve quando a ligacao ainda nao tem o CDR do tronco
    $did = array();
    foreach (q("SELECT callid, d1 FROM fila_evento WHERE evento = 'DID' AND ts >= ? - INTERVAL 1 HOUR AND ts < ?", array($P['ini'], $P['fim'])) as $r) $did[$r['callid']] = $r['d1'];
    $st = q("SELECT f.ts, f.callid, f.fila, f.agente, f.evento, f.d1, f.d2, f.d3, e.origem, e.linha, e.atendente, e.ramal,
                    COALESCE(e.conversa_atendente, e.conversa) dur, e.repassada_para, e.duracao total, e.tronco
             FROM fila_evento f LEFT JOIN entrada e ON e.uniqueid = f.callid
             WHERE $w AND f.evento IN ('CONNECT', 'ABANDON', 'EXITWITHTIMEOUT', 'EXITWITHKEY', 'EXITEMPTY') ORDER BY f.ts", $p);
    $linhas = array(); $atendentes = array(); $eventos = array();
    while ($r = $st->fetch()) {
        $ev = $nomes[$r['evento']];
        $at = $r['evento'] === 'CONNECT';
        $esp = $at ? $r['d1'] : ($r['evento'] === 'EXITWITHKEY' ? $r['d2'] : $r['d3']);
        $l = array('ts' => $r['ts'], 'fila' => $r['fila'], 'cliente' => $r['origem'] !== null && $r['origem'] !== '' ? $r['origem'] : (isset($cli[$r['callid']]) ? $cli[$r['callid']] : ''),
                   'did' => (string)$r['linha'] !== '' ? (string)$r['linha'] : (isset($did[$r['callid']]) ? $did[$r['callid']] : ''), 'evento' => $ev,
                   'atendente' => $at ? ($r['atendente'] !== null && $r['atendente'] !== '' ? $r['atendente'] : $r['agente']) : '',
                   'ramal' => $at ? (string)$r['ramal'] : '', 'espera' => is_numeric($esp) ? (int)$esp : null,
                   'duracao' => $at && $r['dur'] !== null ? (int)$r['dur'] : null, 'repassada' => $at ? (string)$r['repassada_para'] : '',
                   'tecla' => $r['evento'] === 'EXITWITHKEY' ? $r['d1'] : '',
                   'total' => $at && $r['total'] !== null ? (int)$r['total'] : null, 'tronco' => (string)$r['tronco']);
        if ($l['atendente'] !== '') $atendentes[$l['atendente']] = true;
        $eventos[$ev] = true;
        $linhas[] = $l;
    }
    $ag = arg('atendente'); if ($ag !== '' && !isset($atendentes[$ag])) $ag = '';
    $evf = arg('evento'); if ($evf !== '' && !isset($eventos[$evf])) $evf = '';
    // os numeros seguem o atendente escolhido; a lista segue tambem o evento
    $c = array('entraram' => $entraram, 'atendidas' => 0, 'repassadas' => 0, 'abandonos' => 0, 'estouros' => 0, 'tecla' => 0, 'vazia' => 0,
               'tempo_total' => 0, 'espera_soma' => 0, 'espera_n' => 0, 'dur_n' => 0);
    $lista = array();
    foreach ($linhas as $l) {
        if ($ag !== '' && $l['atendente'] !== $ag) continue;
        if ($l['evento'] === 'Atendida') {
            $c['atendidas']++;
            if ($l['repassada'] !== '') $c['repassadas']++;
            if ($l['duracao'] !== null) { $c['tempo_total'] += $l['duracao']; $c['dur_n']++; }
        }
        elseif ($l['evento'] === 'Abandonou') $c['abandonos']++;
        elseif ($l['evento'] === 'Estourou') $c['estouros']++;
        elseif ($l['evento'] === 'Saiu por tecla') $c['tecla']++;
        else $c['vazia']++;
        if ($l['espera'] !== null) { $c['espera_soma'] += $l['espera']; $c['espera_n']++; }
        if ($evf === '' || $l['evento'] === $evf) $lista[] = $l;
    }
    $c['atendentes'] = count($atendentes);
    // resumo por atendente (segue a fila e o periodo, nao o atendente escolhido)
    $LT = limites();
    $excl = $LT['transf_filas_excluir'] === '' ? array() : explode(',', $LT['transf_filas_excluir']);
    $pa = array();
    foreach ($linhas as $l) {
        if ($l['evento'] !== 'Atendida' || $l['atendente'] === '') continue;
        $k = $l['atendente'];
        if (!isset($pa[$k])) $pa[$k] = array('atendente' => $k, 'ramal' => '', 'atendidas' => 0, 'repassadas' => 0, 'tempo_total' => 0, 'dur_n' => 0,
                                             'maior' => null, 'espera_soma' => 0, 'espera_n' => 0, 'filas' => array(), 'ultima' => '',
                                             'at_meta' => 0, 'rep_meta' => 0);
        $x = &$pa[$k];
        $x['atendidas']++;
        if ($l['ramal'] !== '') $x['ramal'] = $l['ramal'];
        if ($l['repassada'] !== '') $x['repassadas']++;
        if (!in_array((string)$l['fila'], $excl, true)) { $x['at_meta']++; if ($l['repassada'] !== '') $x['rep_meta']++; }
        if ($l['duracao'] !== null) { $x['tempo_total'] += $l['duracao']; $x['dur_n']++; if ($x['maior'] === null || $l['duracao'] > $x['maior']) $x['maior'] = $l['duracao']; }
        if ($l['espera'] !== null) { $x['espera_soma'] += $l['espera']; $x['espera_n']++; }
        $x['filas'][$l['fila']] = true;
        $x['ultima'] = $l['ts'];
        unset($x);
    }
    foreach ($pa as $k => $x) {
        $pa[$k]['media'] = $x['dur_n'] ? (int)round($x['tempo_total'] / $x['dur_n']) : null;
        $pa[$k]['espera_media'] = $x['espera_n'] ? (int)round($x['espera_soma'] / $x['espera_n']) : null;
        $pa[$k]['filas'] = array_map('strval', array_keys($x['filas']));
        unset($pa[$k]['dur_n'], $pa[$k]['espera_soma'], $pa[$k]['espera_n']);
    }
    usort($pa, function ($a, $b) { return $b['atendidas'] - $a['atendidas'] ?: strcmp($a['atendente'], $b['atendente']); });
    $c['espera_media'] = $c['espera_n'] ? (int)round($c['espera_soma'] / $c['espera_n']) : null;
    $c['atend_media'] = $c['dur_n'] ? (int)round($c['tempo_total'] / $c['dur_n']) : null;
    $total = count($lista);
    $lista = array_reverse(array_slice($lista, -1500)); // as 1500 mais recentes, da mais nova para a mais antiga
    $la = array_keys($atendentes); sort($la);
    $le = array_keys($eventos); sort($le);
    return array('de' => $P['de'], 'ate' => $P['ate'], 'dias' => $P['dias'], 'fila' => $fila, 'atendente' => $ag, 'evento' => $evf,
                 'numeros' => $c, 'atendentes' => $la, 'eventos' => $le, 'por_atendente' => $pa, 'lista' => $lista, 'total' => $total,
                 'lim_transf' => lim_transf());
}

// maior numero de chamadas simultaneas por tronco (e no total), a partir de [tronco, inicio, fim] em segundos
function picos($linhas) {
    $ev = array();
    foreach ($linhas as $l) {
        $a = (int)$l[1]; $b = max($a + 1, (int)$l[2]);
        foreach (array($l[0], '*') as $t) { $ev[$t][] = array($a, 1); $ev[$t][] = array($b, -1); }
    }
    $res = array();
    foreach ($ev as $t => $x) {
        usort($x, function ($p, $q) { return $p[0] == $q[0] ? $p[1] - $q[1] : $p[0] - $q[0]; });
        $c = 0; $m = 0; $quando = 0;
        foreach ($x as $e) { $c += $e[1]; if ($c > $m) { $m = $c; $quando = $e[0]; } }
        $res[$t] = array('pico' => $m, 'quando' => $quando ? date('Y-m-d H:i:s', $quando) : null);
    }
    return $res;
}

function analise_tronco() {
    $P = analise_periodo('');
    $p = array($P['ini'], $P['fim']);
    $tr = array();
    $linha = function ($t) use (&$tr) {
        if (!isset($tr[$t])) $tr[$t] = array('tronco' => $t, 'entrantes' => 0, 'atendidas' => 0, 'seg_e' => 0, 'saidas' => 0, 'completadas' => 0,
                                             'seg_s' => 0, 'rede' => 0, 'tentativas' => 0, 'tent_ok' => 0, 'pico' => 0, 'pico_em' => null);
        return $t;
    };
    foreach (q("SELECT tronco, COUNT(*) n, SUM(desfecho = 'ATENDIDA') a, SUM(duracao) s FROM entrada WHERE inicio >= ? AND inicio < ? GROUP BY tronco", $p) as $r) {
        $t = $linha($r['tronco']); $tr[$t]['entrantes'] = (int)$r['n']; $tr[$t]['atendidas'] = (int)$r['a']; $tr[$t]['seg_e'] = (int)$r['s'];
    }
    foreach (q("SELECT tronco, COUNT(*) n, SUM(resultado = 'COMPLETADA') c, SUM(IF(resultado = 'COMPLETADA', duracao, 0)) s, SUM(grupo = 'rede') r
                FROM saida WHERE inicio >= ? AND inicio < ? AND tronco <> '' GROUP BY tronco", $p) as $r) {
        $t = $linha($r['tronco']); $tr[$t]['saidas'] = (int)$r['n']; $tr[$t]['completadas'] = (int)$r['c']; $tr[$t]['seg_s'] = (int)$r['s']; $tr[$t]['rede'] = (int)$r['r'];
    }
    foreach (q("SELECT tronco, COUNT(*) n, SUM(status = 'ANSWER') a FROM saida_tentativa WHERE inicio >= ? AND inicio < ? GROUP BY tronco", $p) as $r) {
        $t = $linha($r['tronco']); $tr[$t]['tentativas'] = (int)$r['n']; $tr[$t]['tent_ok'] = (int)$r['a'];
    }
    // simultaneas: entrantes pela duracao total; saidas do inicio da discagem ao fim
    $l = array();
    foreach (q("SELECT tronco, UNIX_TIMESTAMP(inicio) a, UNIX_TIMESTAMP(inicio) + duracao b FROM entrada WHERE inicio >= ? AND inicio < ?", $p) as $r) $l[] = array($r['tronco'], $r['a'], $r['b']);
    foreach (q("SELECT tronco, UNIX_TIMESTAMP(inicio) a, UNIX_TIMESTAMP(IFNULL(fim, inicio)) b FROM saida WHERE inicio >= ? AND inicio < ? AND tronco <> ''", $p) as $r) $l[] = array($r['tronco'], $r['a'], $r['b']);
    $pk = picos($l);
    foreach ($pk as $t => $x) if ($t !== '*') { $linha($t); $tr[$t]['pico'] = $x['pico']; $tr[$t]['pico_em'] = $x['quando']; }
    uasort($tr, function ($a, $b) { return ($b['entrantes'] + $b['saidas']) - ($a['entrantes'] + $a['saidas']); });

    // series do tronco escolhido (ou de todos)
    $t = arg('tronco');
    $fe = $t !== '' ? ' AND tronco = ?' : ''; $pt = $t !== '' ? array_merge($p, array($t)) : $p;
    list($tipo, $expr) = por_serie($P['ini'], $P['fim']);
    $se = array(); $ss = array();
    foreach (q("SELECT $expr k, COUNT(*) n FROM entrada WHERE inicio >= ? AND inicio < ?$fe GROUP BY k", $pt) as $r) $se[$r['k']] = (int)$r['n'];
    foreach (q("SELECT $expr k, COUNT(*) n FROM saida WHERE inicio >= ? AND inicio < ?$fe GROUP BY k", $pt) as $r) $ss[$r['k']] = (int)$r['n'];
    $ks = array_unique(array_merge(array_keys($se), array_keys($ss))); sort($ks);
    $serie = array();
    foreach ($ks as $k) $serie[] = array('k' => (string)$k, 'entrantes' => isset($se[$k]) ? $se[$k] : 0, 'saidas' => isset($ss[$k]) ? $ss[$k] : 0);
    $hora = array_fill(0, 24, array(0, 0));
    foreach (q("SELECT HOUR(inicio) h, COUNT(*) n FROM entrada WHERE inicio >= ? AND inicio < ?$fe GROUP BY h", $pt) as $r) $hora[(int)$r['h']][0] = (int)$r['n'];
    foreach (q("SELECT HOUR(inicio) h, COUNT(*) n FROM saida WHERE inicio >= ? AND inicio < ?$fe GROUP BY h", $pt) as $r) $hora[(int)$r['h']][1] = (int)$r['n'];
    $calor = array();
    foreach (q("SELECT d, h, SUM(n) n FROM (SELECT DAYOFWEEK(inicio) d, HOUR(inicio) h, COUNT(*) n FROM entrada WHERE inicio >= ? AND inicio < ?$fe GROUP BY d, h
                UNION ALL SELECT DAYOFWEEK(inicio) d, HOUR(inicio) h, COUNT(*) n FROM saida WHERE inicio >= ? AND inicio < ?$fe GROUP BY d, h) x GROUP BY d, h",
               array_merge($pt, $pt)) as $r) $calor[] = $r;
    return array('de' => $P['de'], 'ate' => $P['ate'], 'dias' => $P['dias'], 'tronco' => $t, 'troncos' => array_values($tr),
                 'pico_total' => isset($pk['*']) ? $pk['*'] : array('pico' => 0, 'quando' => null),
                 'serie_tipo' => $tipo, 'serie' => $serie, 'hora' => $hora, 'calor' => $calor, 'dias_semana' => dias_semana($P));
}

// ------------------------------------------------------------------ detalhe de um numero agrupado (gaveta)
function detalhe($de, $ate) {
    $alvo = arg('alvo');
    // "ate o mesmo horario" da Analise: o ultimo dia termina na hora do corte
    if (preg_match('/^([01]\d|2[0-3]):[0-5]\d$/', arg('corte'))) $ate = date('Y-m-d', strtotime($ate) - 86400) . ' ' . arg('corte') . ':00';
    $w = array(); $p = array($de, $ate);
    // recortes da Analise: hora do dia, dia da semana (1 = domingo), faixa de espera
    if (arg('hora') !== '') { $w[] = 'HOUR(' . ($alvo === 'tentativa' ? 't.' : '') . 'inicio) = ?'; $p[] = (int)arg('hora'); }
    if (arg('dow') !== '') { $w[] = 'DAYOFWEEK(' . ($alvo === 'tentativa' ? 't.' : '') . 'inicio) = ?'; $p[] = (int)arg('dow'); }
    $filtro = function ($col, $k) use (&$w, &$p) {
        $v = arg($k);
        if ($v === '') return;
        $vs = explode('|', $v);
        $w[] = "$col IN (" . implode(',', array_fill(0, count($vs), '?')) . ")";
        foreach ($vs as $x) $p[] = $x;
    };
    if (arg('k') !== '') { list(, $expr) = por_serie($de, $ate); $w[] = "$expr = ?"; $p[] = arg('k'); }
    if ($alvo === 'entrada') {
        $filtro('desfecho', 'desfecho'); $filtro('detalhe', 'detalhe'); $filtro('fila', 'fila'); $filtro('atendente', 'atendente'); $filtro('tronco', 'tronco');
        if (arg('perdidas') === '1') $w[] = "desfecho <> 'ATENDIDA'";
        if (arg('em_fila') === '1') $w[] = "fila <> ''";
        $faixas = array(1 => array(0, 15), 2 => array(16, 30), 3 => array(31, 60), 4 => array(61, 120), 5 => array(121, 300), 6 => array(301, 999999));
        if (isset($faixas[(int)arg('faixa')])) { $w[] = "fila <> '' AND espera BETWEEN ? AND ?"; $p[] = $faixas[(int)arg('faixa')][0]; $p[] = $faixas[(int)arg('faixa')][1]; }
        $filtro('num8', 'num8');
        // mesma regra da lista "Para retornar"
        if (arg('sem_retorno') === '1') $w[] = "retorno_em IS NULL AND atendido_depois_em IS NULL AND detalhe <> 'Caiu em até 2s'";
        $sql = "SELECT inicio, origem, desfecho, detalhe, fila_nome, atendente, espera, conversa, duracao, tronco,
                tentativa_em, retorno_em, atendido_depois_em FROM entrada WHERE inicio >= ? AND inicio < ?";
    } elseif ($alvo === 'saida') {
        $filtro('resultado', 'resultado'); $filtro('grupo', 'grupo'); $filtro('motivo', 'motivo'); $filtro('ramal', 'ramal'); $filtro('tipo', 'tipo');
        $filtro('tronco', 'tronco');
        // saidas "da fila" = feitas pelos ramais membros dela (mesma regra da Analise)
        if (arg('fila') !== '') {
            $m = mapa_status('membros');
            $r = isset($m[arg('fila')]) ? array_map('strval', $m[arg('fila')]) : array();
            if (!$r) $w[] = '1 = 0';
            else { $w[] = 'ramal IN (' . implode(',', array_fill(0, count($r), '?')) . ')'; $p = array_merge($p, $r); }
        }
        $sql = "SELECT inicio, ramal, nome, numero, tipo, tronco, tentativas, resultado, grupo, motivo, detalhe, sip, chamou, duracao FROM saida WHERE inicio >= ? AND inicio < ?";
    } elseif ($alvo === 'tentativa') {
        $filtro('t.tronco', 'tronco'); $filtro('t.status', 'status');
        if (arg('causa') === 'nulo') $w[] = 't.causa IS NULL'; else $filtro('t.causa', 'causa');
        $sql = "SELECT t.inicio, s.ramal, s.nome, s.numero, t.tronco, t.enviado, t.status, t.causa, t.sip, s.resultado
                FROM saida_tentativa t LEFT JOIN saida s ON s.callid = t.callid WHERE t.inicio >= ? AND t.inicio < ?";
    } else {
        throw new Exception('detalhe inválido', 400);
    }
    list($es, $ep) = $alvo === 'entrada' ? escopo_sql('fila', 'fila') : escopo_sql($alvo === 'saida' ? 'ramal' : 's.ramal', 'ramal');
    if ($es !== '') { $w[] = substr($es, 5); $p = array_merge($p, $ep); }
    if ($w) $sql .= ' AND ' . implode(' AND ', $w);
    $sql .= ($alvo === 'tentativa' ? ' ORDER BY t.inicio DESC' : ' ORDER BY inicio DESC') . ' LIMIT 5001';
    $l = q($sql, $p)->fetchAll();
    $mais = count($l) > 5000;
    if ($mais) array_pop($l);
    return array('alvo' => $alvo, 'lista' => $l, 'limite' => $mais);
}

// ------------------------------------------------------------------ csv
function csv($de, $ate, $tipo) {
    if ($tipo === 'entrada') {
        list($fs, $fp) = escopo_sql('fila', 'fila');
        $st = q("SELECT inicio, origem, linha, tronco, desfecho, detalhe, fila_nome, atendente, espera, duracao, conversa,
                 tentativa_em, retorno_em, atendido_depois_em FROM entrada WHERE inicio >= ? AND inicio < ?$fs ORDER BY inicio", array_merge(array($de, $ate), $fp));
    } elseif ($tipo === 'saida') {
        list($fs, $fp) = escopo_sql('ramal', 'ramal');
        $st = q("SELECT inicio, fim, ramal, nome, numero, tipo, tronco, tentativas, resultado, grupo, motivo, detalhe, causa, sip,
                 falha_tronco, espera, chamou, duracao FROM saida WHERE inicio >= ? AND inicio < ?$fs ORDER BY inicio", array_merge(array($de, $ate), $fp));
    } else {
        throw new Exception('tipo inválido');
    }
    header('Content-Type: text/csv; charset=utf-8');
    header('Content-Disposition: attachment; filename="' . $tipo . '_' . substr($de, 0, 10) . '_' . date('Y-m-d', strtotime($ate) - 86400) . '.csv"');
    $out = fopen('php://output', 'w');
    fwrite($out, "\xEF\xBB\xBF"); // BOM para o Excel abrir com acentos
    $primeira = true;
    while ($r = $st->fetch()) {
        if ($primeira) { fputcsv($out, array_keys($r), ';'); $primeira = false; }
        fputcsv($out, $r, ';');
    }
    fclose($out);
}

// ------------------------------------------------------------------ escuta de ligacoes (auditoria)
// O ramal do supervisor toca; ao atender, ele ouve a ligacao do atendente (ChanSpy com "q": sem bip nem
// anuncio; "E": sai quando a ligacao acaba; sem "w"/"B": nao fala). Nada muda no canal do atendente.
// Cada pedido, aceito ou recusado, fica na tabela escuta.
function escutar($d) {
    $alvo = isset($d['alvo']) ? preg_replace('/\D/', '', (string)$d['alvo']) : '';
    $sup = isset($d['ramal']) ? preg_replace('/\D/', '', (string)$d['ramal']) : '';
    $log = array('alvo' => substr($alvo, 0, 20), 'sup' => substr($sup, 0, 20), 'atendente' => '', 'com' => '', 'canal' => '');
    try {
        if ($alvo === '' || strlen($alvo) > 20) throw new Exception('Atendente inválido.', 400);
        if ($sup === '' || strlen($sup) > 20) throw new Exception('Informe o seu ramal.', 400);
        if ($sup === $alvo) throw new Exception('Informe o seu ramal, não o do atendente.', 400);
        if (!cfg('escuta_ami_usuario')) throw new Exception('A escuta não está configurada neste servidor (escuta_ami_usuario no painel.ini).', 400);
        // so atendentes que o usuario ve (escopo de filas)
        $vivo = filtra_vivo(ao_vivo());
        $ag = null;
        foreach ($vivo['agentes'] as $a) if ((string)$a['ramal'] === $alvo) $ag = $a;
        if ($ag === null) throw new Exception('Atendente fora das suas filas.', 400);
        $log['atendente'] = $ag['nome'];
        $ami = new Ami(cfg('escuta_ami_usuario'), cfg('escuta_ami_senha'));
        $c = canal_do_atendente($ami, $alvo);
        if ($c === null) throw new Exception('O atendente não está em ligação agora.', 400);
        $log['canal'] = $c['canal']; $log['com'] = $c['com'];
        $disp = aparelho_do_ramal($ami, $sup);
        // registra antes de chamar: sem registro na auditoria, nao ha escuta
        registra_escuta($log, 'ramal chamado');
        $r = $ami->acao(array('Action' => 'Originate', 'Channel' => $disp, 'Application' => 'ChanSpy', 'Data' => $c['canal'] . ',qE',
                              'CallerID' => '"Escuta ' . $alvo . '" <' . $alvo . '>', 'Timeout' => 25000, 'Async' => 'true'));
        unset($ami);
        if (!isset($r[0]['Response']) || $r[0]['Response'] !== 'Success') {
            $msg = 'O PBX recusou a escuta: ' . (isset($r[0]['Message']) ? $r[0]['Message'] : 'sem resposta');
            registra_escuta($log, 'falhou: ' . $msg);
            throw new Exception($msg);
        }
        return array('ok' => true, 'ramal' => $sup, 'atendente' => $ag['nome']);
    } catch (Exception $e) {
        if ($e->getCode() == 400) registra_escuta($log, 'recusada: ' . $e->getMessage());
        throw $e;
    }
}

// ver a tela do atendente (VNC): devolve o IP em que o ramal esta registrado (MicroSIP no computador dele).
// Mesma permissao e mesma auditoria da escuta. A senha do VNC nunca passa pelo painel: fica no computador
// de quem supervisiona (ver-tela/instalar.ps1), que abre o tvnviewer pelo link painelvnc://<ip>/.
function tela($d) {
    $alvo = isset($d['alvo']) ? preg_replace('/\D/', '', (string)$d['alvo']) : '';
    $log = array('alvo' => substr($alvo, 0, 20), 'sup' => '', 'atendente' => '', 'com' => '', 'canal' => '');
    try {
        if ($alvo === '' || strlen($alvo) > 20) throw new Exception('Ramal inválido.', 400);
        $nome = null;
        foreach (filtra_vivo(ao_vivo())['agentes'] as $a) if ((string)$a['ramal'] === $alvo) $nome = (string)$a['nome'];
        // fora das filas do usuario so quem ve tudo (escopo nulo) pode abrir
        if ($nome === null && escopo() !== null) throw new Exception('Atendente fora das suas filas.', 400);
        $log['atendente'] = (string)$nome;
        $ami = new Ami();
        // so ramal de verdade (extensao cadastrada no PBX, hint PJSIP/<ramal>), nao tronco nem outro endpoint
        $h = $ami->acao(array('Action' => 'ExtensionState', 'Exten' => $alvo, 'Context' => 'ext-local'));
        $hint = isset($h[0]['Hint']) ? (string)$h[0]['Hint'] : '';
        if (!preg_match('#(^|&)PJSIP/' . $alvo . '($|&|,)#', $hint)) throw new Exception('O ' . $alvo . ' não é um ramal deste PBX.', 400);
        // IP do registro mais recente do ramal (WebRTC: IP do navegador)
        $ip = ''; $exp = -1;
        foreach ($ami->acao(array('Action' => 'PJSIPShowContacts'), 'ContactListComplete') as $c) {
            if (($c['Event'] ?? '') !== 'ContactList' || (string)($c['Endpoint'] ?? '') !== $alvo) continue;
            if ((int)($c['ExpirationTime'] ?? 0) > $exp) { $exp = (int)($c['ExpirationTime'] ?? 0); $ip = trim((string)($c['ViaAddr'] ?? '')); }
        }
        unset($ami);
        if (!filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4)) throw new Exception('O ramal ' . $alvo . ' não está registrado agora: sem IP para abrir a tela.', 400);
        // so rede interna (o VNC dos operadores nao e exposto para fora)
        if (filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE)) throw new Exception('O ramal ' . $alvo . ' está fora da rede interna (' . $ip . ').', 400);
        $log['com'] = $ip;
        registra_escuta($log, 'tela aberta (' . $ip . ')');
        return array('ok' => true, 'ip' => $ip, 'ramal' => $alvo, 'atendente' => $nome, 'viewer' => vnc_viewer(), 'senha' => config_valor('vnc.senha'));
    } catch (Exception $e) {
        if ($e->getCode() == 400) registra_escuta($log, 'tela recusada: ' . $e->getMessage());
        throw $e;
    }
}

// ponte com o FreePBX (/opt/painel-telefonia/freepbx.php, roda como o usuario do Apache): le e grava ramais e filas
// no banco do FreePBX e aplica a configuracao. Assim o que muda no painel aparece no FreePBX e vice-versa.
// tipos de ramal = contextos do FreePBX que o painel oferece. painel.ini: ramal_contextos="ctx=Rótulo;ctx2=Rótulo 2"
function contextos_ramal() {
    $l = array();
    foreach (explode(';', (string)cfg('ramal_contextos', 'from-internal=SIP normal')) as $x) {
        $p = array_map('trim', explode('=', $x, 2));
        if ($p[0] !== '' && preg_match('/^[A-Za-z0-9_-]{1,40}$/', $p[0])) $l[$p[0]] = isset($p[1]) && $p[1] !== '' ? $p[1] : $p[0];
    }
    return $l ? $l : array('from-internal' => 'SIP normal');
}
function freepbx($dados) {
    @set_time_limit(180);
    $dados['contextos'] = array_keys(contextos_ramal());
    $p = proc_open(array('/usr/bin/php', '/opt/painel-telefonia/freepbx.php'), array(0 => array('pipe', 'r'), 1 => array('pipe', 'w'), 2 => array('pipe', 'w')), $io);
    if (!is_resource($p)) throw new Exception('Sem acesso ao FreePBX.', 500);
    fwrite($io[0], json_encode($dados)); fclose($io[0]);
    $out = stream_get_contents($io[1]); $err = stream_get_contents($io[2]);
    fclose($io[1]); fclose($io[2]); proc_close($p);
    $r = json_decode($out, true);
    if (!is_array($r)) throw new Exception('Resposta inválida do FreePBX: ' . substr(trim($out . ' ' . $err), 0, 300), 500);
    if (isset($r['erro'])) throw new Exception($r['erro'], 400);
    return $r;
}
// registro de quem mudou o que (filas e ramais), na tabela alteracao
function registra_alteracao($objeto, $texto) {
    try {
        q("INSERT INTO alteracao (ts, usuario, ip, objeto, texto) VALUES (NOW(), ?, ?, ?, ?)",
          array(isset($_SESSION['login']) ? $_SESSION['login'] : '', isset($_SERVER['REMOTE_ADDR']) ? $_SERVER['REMOTE_ADDR'] : '', substr($objeto, 0, 40), substr($texto, 0, 1000)));
    } catch (Exception $e) { /* sem a tabela: segue */ }
}
function invalida_vivo() { @unlink('/var/tmp/painel-telefonia-live.json'); }

// Configurações > Filas: as filas do FreePBX com os ramais que podem entrar nelas
function filas_freepbx_tela() {
    $fp = freepbx(array('acao' => 'estado'));
    $ramais = array();
    foreach ($fp['ramais'] as $x) $ramais[] = array('ramal' => $x['ramal'], 'nome' => $x['nome'], 'tipo' => $x['tipo'], 'filas' => array());
    $pos = array_flip(array_map(function ($x) { return $x['ramal']; }, $ramais));
    foreach ($fp['filas'] as $f) foreach ($f['ramais'] as $r) if (isset($pos[$r])) $ramais[$pos[$r]]['filas'][] = $f['nome'];
    $av = array();
    if (!empty($fp['aplicar_pendente'])) $av[] = array('nivel' => 'alerta', 'texto' => 'O FreePBX tem alterações não aplicadas (botão "Apply Config" no FreePBX).');
    return array('filas' => $fp['filas'], 'ramais' => $ramais, 'avisos' => $av);
}

// fila do FreePBX: nome e membros (estaticos). Estrategia, destinos, musica e o resto ficam no FreePBX.
function fila_freepbx_salvar($d) {
    $f = preg_replace('/\D/', '', (string)(isset($d['fila']) ? $d['fila'] : ''));
    $ramais = isset($d['ramais']) && is_array($d['ramais']) ? array_values($d['ramais']) : array();
    $r = freepbx(array('acao' => 'fila_editar', 'fila' => $f, 'nome' => isset($d['nome']) ? $d['nome'] : null, 'ramais' => $ramais));
    if ($r['mudou']) registra_alteracao('fila ' . $f, implode('; ', $r['mudou']));
    invalida_vivo();
    return $r;
}

// Configurações > Ramais: ramais do FreePBX com o tipo (contexto) e as filas
function ramais_cadastro() {
    $fp = freepbx(array('acao' => 'estado'));
    $filas = array();
    foreach ($fp['filas'] as $f) foreach ($f['ramais'] as $r) $filas[$r][] = $f['nome'];
    $l = array();
    foreach ($fp['ramais'] as $x) {
        $x['filas'] = isset($filas[$x['ramal']]) ? $filas[$x['ramal']] : array();
        $l[] = $x;
    }
    $sv = config_valor('ramal.servidor');
    $tipos = array();
    foreach (contextos_ramal() as $c => $n) $tipos[] = array('ctx' => $c, 'nome' => $n);
    return array('ramais' => $l, 'tipos' => $tipos, 'pode_editar' => eh_admin(), 'aplicar_pendente' => !empty($fp['aplicar_pendente']),
                 'servidor' => $sv !== '' && $sv !== null ? $sv : (isset($_SERVER['SERVER_ADDR']) ? $_SERVER['SERVER_ADDR'] : ''));
}
function ramal_criar($d) {
    $senha = (string)(isset($d['senha']) ? $d['senha'] : '');
    $gerada = $senha === '';
    if ($gerada) $senha = substr(preg_replace('/[^A-Za-z0-9]/', '', base64_encode(random_bytes(30))), 0, 20);
    elseif (!preg_match('/^[A-Za-z0-9]{12,40}$/', $senha)) throw new Exception('Senha do ramal: 12 a 40 letras e números (ou deixe em branco para gerar).', 400);
    $tipo = (string)(isset($d['tipo']) ? $d['tipo'] : '');
    $r = freepbx(array('acao' => 'ramal_criar', 'ramal' => isset($d['ramal']) ? (string)$d['ramal'] : '', 'nome' => isset($d['nome']) ? $d['nome'] : '', 'tipo' => $tipo, 'senha' => $senha));
    registra_alteracao('ramal ' . $r['ramal'], 'criado: ' . (isset($d['nome']) ? $d['nome'] : '') . ' (contexto ' . $tipo . ')');
    invalida_vivo();
    return array('ok' => true, 'ramal' => $r['ramal'], 'senha' => $senha, 'gerada' => $gerada);
}
function ramal_editar($d) {
    $p = array('acao' => 'ramal_editar', 'ramal' => isset($d['ramal']) ? (string)$d['ramal'] : '');
    if (isset($d['nome'])) $p['nome'] = $d['nome'];
    if (isset($d['tipo'])) $p['tipo'] = $d['tipo'];
    $r = freepbx($p);
    if ($r['mudou']) registra_alteracao('ramal ' . $p['ramal'], implode('; ', $r['mudou']));
    invalida_vivo();
    return $r;
}

function registra_escuta($l, $resultado) {
    q("INSERT INTO escuta (ts, usuario, ip, ramal_supervisor, ramal_alvo, atendente, com, canal, resultado) VALUES (NOW(), ?, ?, ?, ?, ?, ?, ?, ?)",
      array(isset($_SESSION['login']) ? $_SESSION['login'] : '?', ip_cliente(), $l['sup'], $l['alvo'], mb_substr($l['atendente'], 0, 80, 'UTF-8'),
            substr($l['com'], 0, 40), substr($l['canal'], 0, 80), mb_substr($resultado, 0, 120, 'UTF-8')));
}

// canal do aparelho do atendente em conversa. Membro de fila pode aparecer como Local/<ramal>@from-queue-...;2
// ligado ao aparelho real (ex.: PJSIP/1035-...): escuta-se o aparelho.
function canal_do_atendente($ami, $ramal) {
    $c = array();
    foreach ($ami->acao(array('Action' => 'CoreShowChannels'), 'CoreShowChannelsComplete') as $m) {
        if (isset($m['Event']) && $m['Event'] === 'CoreShowChannel') $c[$m['Channel']] = $m;
    }
    // par de cada canal: o Asterisk 11 informa BridgedChannel; do 12 em diante, BridgeId (mesma ponte = par)
    $ponte = array();
    foreach ($c as $n => $m) if (!empty($m['BridgeId'])) $ponte[$m['BridgeId']][] = $n;
    $par = function ($n) use ($c, $ponte) {
        if (!isset($c[$n])) return '';
        $m = $c[$n];
        if (!empty($m['BridgedChannel'])) return $m['BridgedChannel'];
        if (!empty($m['BridgeId'])) { $o = array_values(array_diff($ponte[$m['BridgeId']], array($n))); return $o ? $o[0] : ''; }
        return '';
    };
    // numero do outro lado: no canal do aparelho e o ConnectedLine; no canal do tronco (cliente), o CallerID
    $num = function ($n, $cid = false) use ($c) {
        if (!isset($c[$n])) return '';
        foreach ($cid ? array('CallerIDNum', 'CallerIDnum', 'ConnectedLineNum') : array('ConnectedLineNum', 'CallerIDNum', 'CallerIDnum') as $k) {
            if (!empty($c[$n][$k]) && !in_array($c[$n][$k], array('<unknown>', 'unknown', 's'), true)) return $c[$n][$k];
        }
        return '';
    };
    $up = function ($n) use ($c) { return isset($c[$n]['ChannelStateDesc']) && $c[$n]['ChannelStateDesc'] === 'Up'; };
    $q = preg_quote($ramal, '#');
    foreach ($c as $n => $m) {
        if (preg_match('#^(SIP|PJSIP|IAX2)/' . $q . '-[0-9a-f]+$#', $n) && $par($n) !== '' && $up($n)) {
            return array('canal' => $n, 'com' => $num($n));
        }
    }
    foreach ($c as $n => $m) {
        if (!preg_match('#^Local/' . $q . '@from-queue-[^;]+;2$#', $n)) continue;
        $d = $par($n);
        if (preg_match('#^(SIP|PJSIP|IAX2)/[^/]+-[0-9a-f]+$#', $d) && $up($d)) {
            $cli = $num($par(preg_replace('/;2$/', ';1', $n)), true);
            return array('canal' => $d, 'com' => $cli !== '' ? $cli : $num($d));
        }
    }
    return null;
}

// aparelho (SIP/1001, PJSIP/9001...) do ramal do supervisor, pela dica (hint) do ramal; confere se esta livre
function aparelho_do_ramal($ami, $ramal) {
    $r = $ami->acao(array('Action' => 'ExtensionState', 'Exten' => $ramal, 'Context' => 'ext-local'));
    $m = $r ? $r[0] : array();
    $st = isset($m['Status']) ? (int)$m['Status'] : -1;
    $disp = '';
    $hint = isset($m['Hint']) ? (string)$m['Hint'] : '';
    $hint = strtok($hint, ',');
    foreach (explode('&', (string)$hint) as $x) {
        if (preg_match('#^(SIP|PJSIP|IAX2)/[^/&,]+$#', trim($x))) { $disp = trim($x); break; }
    }
    if ($disp === '' || $st < 0) throw new Exception('Ramal ' . $ramal . ' não encontrado.', 400);
    if ($st & 4) throw new Exception('O ramal ' . $ramal . ' está desconectado (telefone não registrado).', 400);
    if ($st & (1 | 2 | 8 | 16)) throw new Exception('O ramal ' . $ramal . ' está em uso. Desligue e tente de novo.', 400);
    return $disp;
}

// ------------------------------------------------------------------ usuarios
function minha_senha($d) {
    $atual = isset($d['atual']) ? (string)$d['atual'] : '';
    $nova = isset($d['nova']) ? (string)$d['nova'] : '';
    $u = q("SELECT hash FROM usuarios WHERE id = ?", array($_SESSION['uid']))->fetch();
    if (!$u || !compara(crypt($atual, $u['hash']), $u['hash'])) throw new Exception('Senha atual incorreta.', 400);
    if (strlen($nova) < 8) throw new Exception('A nova senha precisa de pelo menos 8 caracteres.', 400);
    q("UPDATE usuarios SET hash = ? WHERE id = ?", array(hash_senha($nova), $_SESSION['uid']));
    return array('ok' => true);
}

// lista de filas enviada pelo admin -> "201,202" (so filas que existem); vazio = todas
function valida_filas($l) {
    if (!is_array($l)) throw new Exception('Filas inválidas.', 400);
    $existe = mapa_status('filas');
    $ok = array();
    foreach ($l as $f) {
        $f = (string)$f;
        if (!isset($existe[$f])) throw new Exception('Fila inexistente: ' . $f, 400);
        $ok[$f] = true;
    }
    $s = implode(',', array_keys($ok));
    if (strlen($s) > 255) throw new Exception('Filas demais.', 400);
    return $s;
}

// filas e abas de um usuario; quem nao e administrador precisa de pelo menos uma fila e uma aba
function valida_acesso($perfil, $d) {
    $filas = valida_filas(isset($d['filas']) ? $d['filas'] : array());
    $l = isset($d['abas']) && is_array($d['abas']) ? $d['abas'] : array();
    $ok = array();
    foreach (array_keys(array_merge(abas_todas(), permissoes_extras())) as $a) if (in_array($a, $l, true)) $ok[] = $a;
    if ($perfil === 'usuario') $ok = array_values(array_diff($ok, array_keys(permissoes_extras())));  // Usuario so visualiza
    if ($perfil !== 'admin') {
        if ($filas === '') throw new Exception('Marque pelo menos uma fila.', 400);
        if (!array_intersect($ok, array_keys(abas_todas()))) throw new Exception('Marque pelo menos uma tela de acesso.', 400);
    }
    return array($filas, $ok ? implode(',', $ok) : implode(',', array_keys(abas_todas())));
}

function usuarios($f) {
    if (!eh_admin()) throw new Exception('Somente administradores.', 400);
    if ($f === 'usuarios') {
        return array('eu' => $_SESSION['uid'], 'filas' => mapa_status('filas'), 'abas' => abas_todas(), 'extras' => permissoes_extras(), 'perfis' => perfis(), 'lista' => q("SELECT id, login, nome, perfil, filas, abas, ativo, criado, ultimo_acesso
                     FROM usuarios ORDER BY ativo DESC, nome")->fetchAll());
    }
    $d = exige_post_csrf();
    $id = isset($d['id']) ? (int)$d['id'] : 0;
    if ($f === 'usuarios_criar') {
        $login = isset($d['login']) ? trim($d['login']) : '';
        $nome = isset($d['nome']) ? trim($d['nome']) : '';
        $perfil = perfil_valido(isset($d['perfil']) ? $d['perfil'] : '');
        if (!preg_match('/^[a-zA-Z0-9._-]{3,40}$/', $login)) throw new Exception('Login: de 3 a 40 letras, números, ponto, hífen ou sublinhado.', 400);
        if ($nome === '' || mb_strlen($nome, 'UTF-8') > 80) throw new Exception('Informe o nome (até 80 caracteres).', 400);
        if (q("SELECT id FROM usuarios WHERE login = ?", array($login))->fetch()) throw new Exception('Esse login já existe.', 400);
        list($filas, $abas) = valida_acesso($perfil, $d);
        $escolhida = isset($d['senha']) ? (string)$d['senha'] : '';
        if ($escolhida !== '' && strlen($escolhida) < 8) throw new Exception('A senha precisa de pelo menos 8 caracteres.', 400);
        $senha = $escolhida !== '' ? $escolhida : gera_senha();
        q("INSERT INTO usuarios (login, nome, perfil, filas, abas, hash, criado) VALUES (?, ?, ?, ?, ?, ?, NOW())",
          array($login, $nome, $perfil, $filas, $abas, hash_senha($senha)));
        // a senha so volta quando foi gerada pelo painel (a escolhida o admin ja sabe)
        return array('ok' => true, 'login' => $login, 'senha' => $escolhida !== '' ? null : $senha);
    }
    $u = q("SELECT id, login FROM usuarios WHERE id = ?", array($id))->fetch();
    if (!$u) throw new Exception('Usuário não encontrado.', 400);
    $proprio = $id === (int)$_SESSION['uid'];
    if ($f === 'usuarios_senha') {
        // senha escolhida pelo administrador; em branco, o painel gera uma e mostra uma unica vez
        $escolhida = isset($d['senha']) ? (string)$d['senha'] : '';
        if ($escolhida !== '' && (strlen($escolhida) < 8 || strlen($escolhida) > 200)) throw new Exception('A senha precisa ter de 8 a 200 caracteres.', 400);
        $senha = $escolhida !== '' ? $escolhida : gera_senha();
        q("UPDATE usuarios SET hash = ? WHERE id = ?", array(hash_senha($senha), $id));
        return array('ok' => true, 'login' => $u['login'], 'senha' => $escolhida !== '' ? null : $senha);
    }
    if ($f === 'usuarios_excluir') {
        if ($proprio) throw new Exception('Você não pode excluir o próprio usuário.', 400);
        $p = q("SELECT perfil, ativo FROM usuarios WHERE id = ?", array($id))->fetch();
        if ($p['perfil'] === 'admin' && $p['ativo']) {
            $outros = q("SELECT COUNT(*) n FROM usuarios WHERE perfil = 'admin' AND ativo = 1 AND id <> ?", array($id))->fetch();
            if (!(int)$outros['n']) throw new Exception('É o único administrador ativo: não pode ser excluído.', 400);
        }
        // a sessao aberta dele cai na proxima requisicao (logado() confere o cadastro a cada chamada)
        q("DELETE FROM usuarios WHERE id = ?", array($id));
        return array('ok' => true, 'login' => $u['login']);
    }
    if ($f === 'usuarios_ativo') {
        if ($proprio) throw new Exception('Você não pode desativar o próprio acesso.', 400);
        q("UPDATE usuarios SET ativo = ? WHERE id = ?", array(empty($d['ativo']) ? 0 : 1, $id));
        return array('ok' => true);
    }
    if ($f === 'usuarios_perfil') {
        if ($proprio) throw new Exception('Você não pode mudar o próprio perfil.', 400);
        $novo = perfil_valido(isset($d['perfil']) ? $d['perfil'] : '');
        $p = q("SELECT perfil, ativo FROM usuarios WHERE id = ?", array($id))->fetch();
        if ($p['perfil'] === 'admin' && $novo !== 'admin' && $p['ativo']) {
            $outros = q("SELECT COUNT(*) n FROM usuarios WHERE perfil = 'admin' AND ativo = 1 AND id <> ?", array($id))->fetch();
            if (!(int)$outros['n']) throw new Exception('É o único administrador ativo.', 400);
        }
        q("UPDATE usuarios SET perfil = ? WHERE id = ?", array($novo, $id));
        return array('ok' => true);
    }
    if ($f === 'usuarios_acesso') {
        $p = q("SELECT perfil FROM usuarios WHERE id = ?", array($id))->fetch();
        list($filas, $abas) = valida_acesso($p['perfil'], $d);
        q("UPDATE usuarios SET filas = ?, abas = ? WHERE id = ?", array($filas, $abas, $id));
        return array('ok' => true);
    }
    if ($f === 'usuarios_nome') {
        $nome = isset($d['nome']) ? trim($d['nome']) : '';
        if ($nome === '' || mb_strlen($nome, 'UTF-8') > 80) throw new Exception('Informe o nome (até 80 caracteres).', 400);
        q("UPDATE usuarios SET nome = ? WHERE id = ?", array($nome, $id));
        return array('ok' => true);
    }
    throw new Exception('função', 400);
}
