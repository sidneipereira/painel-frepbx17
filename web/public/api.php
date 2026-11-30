<?php
require '/opt/painel-telefonia/web/lib.php';
exige_login_api();

$f = isset($_GET['f']) ? $_GET['f'] : '';
try {
    // cada funcao confere a permissao da aba antes de responder
    if ($f === 'live') { exige(pode('vivo') || pode('filas')); json_saida(filtra_vivo(ao_vivo())); }
    elseif ($f === 'fila') { exige(pode('filas')); json_saida(fila_dia(arg('fila'))); }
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
    elseif ($f === 'analise_discagem') { exige(pode('analise')); json_saida(analise_discagem()); }
    elseif ($f === 'analise_ligacoes') { exige(pode('analise')); json_saida(analise_ligacoes()); }
    elseif ($f === 'analise_registro') { exige(pode('analise')); json_saida(analise_registro()); }
    elseif ($f === 'analise_tronco') { exige(pode('analise') && escopo() === null); json_saida(analise_tronco()); }
    elseif ($f === 'escutar') { exige(pode('escuta')); json_saida(escutar(exige_post_csrf())); }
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

$CAUSAS = array(
    1 => 'Número inexistente', 3 => 'Sem rota para o destino', 16 => 'Normal', 17 => 'Ocupado',
    18 => 'Destino não respondeu', 19 => 'Não atende / desligado / fora de área', 20 => 'Tronco fora do ar',
    21 => 'Chamada recusada', 22 => 'Número mudou', 27 => 'Destino fora de serviço', 28 => 'Número em formato inválido',
    31 => 'Falha não especificada', 34 => 'Operadora sem circuito (503)', 38 => 'Falha na rede da operadora (500)',
    41 => 'Falha temporária da operadora', 42 => 'Congestionamento na operadora', 58 => 'Gateway GSM recusou a chamada',
    102 => 'Tempo esgotado na operadora (504)');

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

    $qs = $ch = $dev = $cont = $regs = array();
    try {
        $ami = new Ami();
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
    $filas = array(); $agentes = array();
    foreach ($qs as $m) {
        if (!isset($m['Event'])) continue;
        $qn = isset($m['Queue']) ? $m['Queue'] : '';
        if ($m['Event'] === 'QueueParams') {
            $filas[$qn] = array('fila' => $qn, 'nome' => isset($nomes_fila[$qn]) ? $nomes_fila[$qn] : $qn,
                'esperando' => (int)$m['Calls'], 'espera_media' => (int)$m['Holdtime'], 'atendidas' => (int)$m['Completed'],
                'abandonadas' => (int)$m['Abandoned'], 'nivel_servico' => (float)$m['ServicelevelPerf'],
                'membros' => 0, 'livres' => 0, 'chamadas' => array());
        } elseif ($m['Event'] === 'QueueEntry') {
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
        $a['com'] = ''; $a['duracao'] = 0;
        if (isset($por_ramal[$r])) {
            $c = $por_ramal[$r];
            $a['duracao'] = seg($c['Duration']);
            $desc = array('', '<unknown>', 'unknown', 's');
            $outro = !in_array($c['ConnectedLineNum'], $desc) ? $c['ConnectedLineNum'] : '';
            if ($outro === '' && $c['CallerIDnum'] !== $r && !in_array($c['CallerIDnum'], $desc)) $outro = $c['CallerIDnum'];
            if ($outro === '') $outro = 'chamada interna';
            $a['com'] = $outro;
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

    // chamadas em curso pelos troncos
    $ent = array(); $sai = array();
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
        if ($t === null || $c['Application'] === 'AppDial' || in_array($c['CallerIDnum'], $ignorar)) continue;
        if ($c['BridgedChannel'] !== '') {
            $com = preg_match('#(?:Local|PJSIP)/(\d+)[-@]#', $c['BridgedChannel'], $mm) ? $mm[1] : '';
            $onde = $com ? 'com ' . (isset($nomes_ramal[$com]) ? $nomes_ramal[$com] : $com) : 'em conversa';
            $fase = 'conversa'; $qn = '';
        } elseif ($c['Application'] === 'Queue') {
            $com = '';
            $qn = strtok($c['ApplicationData'], ',');
            $onde = 'Fila ' . (isset($nomes_fila[$qn]) ? $nomes_fila[$qn] : $qn);
            $fase = 'fila';
        } elseif (strpos($c['Context'], 'ivr') === 0) {
            $onde = 'URA'; $fase = 'ura'; $com = $qn = '';
        } else {
            $onde = $c['Application'] === 'Playback' ? 'mensagem' : $c['Application']; $fase = 'outro'; $com = $qn = '';
        }
        $ent[] = array('numero' => $c['CallerIDnum'], 'tronco' => $t, 'onde' => $onde, 'fase' => $fase, 'duracao' => seg($c['Duration']),
                       'fila' => $qn, 'ramal' => $com);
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
    return $res;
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
        if ($nseg) $res['tempo_medio'] = (int)round($soma / $nseg);
        foreach (q("SELECT HOUR(inicio) h, resultado, COUNT(*) n FROM ura WHERE inicio >= ? GROUP BY h, resultado", array($hoje)) as $r)
            $res['horas'][(int)$r['h']][$r['resultado']] = (int)$r['n'];
        $res['ultimas'] = q("SELECT inicio, origem, teclas, opcao, resultado, destino, segundos FROM ura WHERE inicio >= ? ORDER BY inicio DESC LIMIT 15", array($hoje))->fetchAll();
        // nome de cada opcao: o destino do menu (fila -> nome da fila)
        $filas = mapa_status('filas');
        foreach (mapa_status('ura_menu') as $ivr) {
            foreach ($ivr['opcoes'] as $op => $dest) {
                $p = explode(',', $dest);
                $nome = $p[0] === 'ext-queues' && isset($p[1]) ? (isset($filas[$p[1]]) ? $filas[$p[1]] : 'Fila ' . $p[1]) : $dest;
                $res['menu'][(string)$op] = $nome;
            }
        }
        return $res;
    } catch (Exception $ex) {
        return null; // tabela ainda nao criada pelo coletor
    }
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
    $d['troncos'] = array(); $d['linhas'] = array(); $d['canais_desconhecidos'] = array(); $d['ura'] = null;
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
    $ent = array();
    foreach ($d['em_curso']['entrantes'] as $c) {
        $ok = ($c['fase'] === 'fila' && in_array((string)$c['fila'], $e['filas'], true))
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
    $res['resumo'] = q("SELECT COUNT(*) total, SUM(desfecho = 'ATENDIDA') atendidas, SUM(desfecho = 'ABANDONO') abandonos,
                        SUM(desfecho = 'ATENDIDA' AND espera <= 60) ate60, ROUND(AVG(IF(desfecho = 'ATENDIDA', espera, NULL))) espera_media,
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
    $res = array('de' => $de, 'ate' => $ate);
    $res['resumo'] = q("SELECT desfecho, COUNT(*) n FROM entrada WHERE inicio >= ? AND inicio < ?$fs GROUP BY desfecho ORDER BY n DESC", $p)->fetchAll();
    $res['detalhes'] = q("SELECT desfecho, detalhe, COUNT(*) n FROM entrada WHERE inicio >= ? AND inicio < ?$fs AND desfecho <> 'ATENDIDA'
                          GROUP BY desfecho, detalhe ORDER BY n DESC", $p)->fetchAll();
    list($tipo, $expr) = por_serie($de, $ate);
    $res['serie_tipo'] = $tipo;
    $res['serie'] = q("SELECT $expr k, SUM(desfecho = 'ATENDIDA') atendidas, SUM(desfecho <> 'ATENDIDA') perdidas
                       FROM entrada WHERE inicio >= ? AND inicio < ?$fs GROUP BY k ORDER BY k", $p)->fetchAll();
    $res['filas'] = q("SELECT fila, MAX(fila_nome) nome, COUNT(*) total, SUM(desfecho = 'ATENDIDA') atendidas,
                       SUM(desfecho = 'ABANDONO') abandonos, ROUND(AVG(IF(desfecho = 'ATENDIDA', espera, NULL))) espera_media,
                       SUM(desfecho = 'ATENDIDA' AND espera <= 60) ate60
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
    global $CAUSAS;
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
        if ($r['status'] === '?' || $r['status'] === 'CANCEL') { $rot = 'Ramal desligou antes'; }
        elseif ($r['status'] === 'NOANSWER') { $rot = 'Não atendeu'; }
        else { $rot = isset($CAUSAS[(int)$r['causa']]) ? $CAUSAS[(int)$r['causa']] : $r['status'] . ' / causa ' . $r['causa']; }
        $tr[$t]['falhas'][] = array('motivo' => $rot, 'n' => (int)$r['n'], 'status' => $r['status'], 'causa' => $r['causa']);
    }
    $res['troncos'] = array_values($tr);
    $res['ramais'] = q("SELECT ramal, MAX(nome) nome, COUNT(*) total, SUM(resultado = 'COMPLETADA') completadas,
                        SUM(grupo = 'rota') sem_rota, SUM(grupo IN ('numero')) numero_invalido, SUM(grupo = 'rede') rede
                        FROM saida WHERE inicio >= ? AND inicio < ?$fs GROUP BY ramal ORDER BY total DESC", $p)->fetchAll();
    $res['tipos'] = q("SELECT tipo, COUNT(*) total, SUM(resultado = 'COMPLETADA') completadas
                       FROM saida WHERE inicio >= ? AND inicio < ?$fs GROUP BY tipo ORDER BY total DESC", $p)->fetchAll();
    $res['lista'] = q("SELECT inicio, ramal, nome, numero, tipo, tronco, tentativas, motivo, grupo, sip, falha_tronco, espera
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
    $r = array('de' => $P['de'], 'ate' => $P['ate'], 'dias' => $P['dias'], 'fim' => $P['fim']);
    $r['e'] = q("SELECT COUNT(*) total, SUM(desfecho = 'ATENDIDA') atendidas, SUM(desfecho = 'ABANDONO') abandonos,
                 SUM(desfecho = 'URA') ura, SUM(desfecho = 'FORA_HORARIO') fora_horario, SUM(desfecho IN ('TIMEOUT', 'SEM_ATENDENTE')) sem_atendente,
                 SUM(fila <> '') em_fila, SUM(desfecho = 'ATENDIDA' AND fila <> '') atendidas_fila,
                 SUM(desfecho = 'ATENDIDA' AND fila <> '' AND espera <= 60) ate60,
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
    $r['fila'] = $F['fila'];
    $r['dias_semana'] = dias_semana($P);
    $r['calor'] = q("SELECT DAYOFWEEK(inicio) d, HOUR(inicio) h, COUNT(*) n, SUM(desfecho = 'ATENDIDA') a $we GROUP BY d, h", $pe)->fetchAll();
    $r['faixas'] = q("SELECT CASE WHEN espera <= 15 THEN 1 WHEN espera <= 30 THEN 2 WHEN espera <= 60 THEN 3 WHEN espera <= 120 THEN 4
                      WHEN espera <= 300 THEN 5 ELSE 6 END f, SUM(desfecho = 'ATENDIDA') a, SUM(desfecho = 'ABANDONO') b
                      $we AND fila <> '' AND desfecho IN ('ATENDIDA', 'ABANDONO') GROUP BY f", $pe)->fetchAll();
    // tempo do atendente: a perna dele no CDR (sem o que veio depois de um repasse); sem ela, a conversa da fila
    $r['atendentes'] = q("SELECT atendente, MAX(ramal) ramal, COUNT(*) atendidas, ROUND(AVG(COALESCE(conversa_atendente, conversa))) conversa_media,
                          ROUND(AVG(espera)) espera_media, SUM(COALESCE(conversa_atendente, conversa)) conversa_total,
                          SUM(repassada_para <> '') repassadas, SUM(detalhe = 'Atendida, mas o cliente desligou em até 5s') curtas
                          $we AND desfecho = 'ATENDIDA' AND atendente <> '' GROUP BY atendente ORDER BY atendidas DESC", $pe)->fetchAll();
    list($tipo, $expr) = por_serie($P['ini'], $P['fim']);
    $r['serie_tipo'] = $tipo;
    $r['serie'] = q("SELECT $expr k, SUM(desfecho = 'ATENDIDA') atendidas, SUM(desfecho <> 'ATENDIDA') perdidas $we GROUP BY k ORDER BY k", $pe)->fetchAll();
    return $r;
}

// Discagem fora do padrao: o numero discado nao bate com nenhuma rota de saida (o PBX toca a mensagem
// de padrao de discagem e nao grava CDR; o coletor pega pelo log). Padrao: celular local 9+8 digitos,
// fixo local 8 digitos (2 a 6), outro DDD 0+DDD+9+8 (celular) ou 0+DDD+8 (fixo), 0800 e 1XX.
// Devolve o tipo do erro e, quando da para saber, como o numero deveria ter sido discado.
function erro_discagem($num) {
    $d = preg_replace('/\D/', '', (string)$num);
    $ddd_ok = function ($x) { return strlen($x) === 2 && $x[0] !== '0' && $x[1] !== '0'; };
    // DDD + numero ja completo (celular 9 + 8 digitos, ou fixo de 2 a 5 + 7): como discar, senao ''
    $exato = function ($r) use ($ddd_ok) {
        $ddd = substr($r, 0, 2); $n = (string)substr($r, 2);
        if (!$ddd_ok($ddd)) return '';
        if (strlen($n) === 9 && $n[0] === '9') return '0' . $ddd . $n;
        if (strlen($n) === 8 && strpos('2345', $n[0]) !== false) return '0' . $ddd . $n;
        return '';
    };
    $operadoras = array('12', '14', '15', '21', '23', '25', '31', '41', '43', '65', '85');
    $l = strlen($d);
    if ($l < 8) return array('Faltam dígitos', '');
    if (substr($d, 0, 2) === '55' && ($l === 12 || $l === 13) && $exato(substr($d, 2)) !== '') return array('Discou o 55 (código do país)', $exato(substr($d, 2)));
    if (substr($d, 0, 2) === '00') return array('Zero a mais no começo', $exato(substr($d, 2)));
    if ($d[0] === '0') {
        $r = substr($d, 1);
        if (($l === 13 || $l === 14) && in_array(substr($r, 0, 2), $operadoras, true) && $exato(substr($r, 2)) !== '') return array('Discou o código da operadora', $exato(substr($r, 2)));
        $ddd = substr($r, 0, 2); $n = (string)substr($r, 2);
        if (!$ddd_ok($ddd)) return array('DDD inválido', '');
        // 8 digitos comecando de 6 a 9 e celular: o mais provavel e ter faltado o 9 da frente
        if (strlen($n) === 8 && strpos('6789', $n[0]) !== false) return array('Celular sem o 9', '0' . $ddd . '9' . $n);
        if (strlen($n) < 8) return array('Faltam dígitos', '');
        if (strlen($n) > 9) return array('Dígitos a mais', '');
        return array('Fora do padrão', '');
    }
    if ($l === 11 && $exato($d) !== '') return array('Faltou o 0 antes do DDD', $exato($d));
    if ($l === 10 && $ddd_ok(substr($d, 0, 2))) {
        if ($exato($d) !== '') return array('Faltou o 0 antes do DDD', $exato($d));
        if (strpos('6789', $d[2]) !== false) return array('Faltou o 0 antes do DDD e o 9 do celular', '0' . substr($d, 0, 2) . '9' . substr($d, 2));
        return array('Faltou o 0 antes do DDD e um dígito', '');
    }
    if ($l === 8 && strpos('6789', $d[0]) !== false) return array('Celular local sem o 9', '9' . $d);
    if ($l > 11) return array('Dígitos a mais', '');
    return array('Fora do padrão', '');
}

function analise_discagem() {
    $P = analise_periodo('');
    list($es, $ep) = escopo_sql('ramal', 'ramal');
    $w = "inicio >= ? AND inicio < ?$es"; $p = array_merge(array($P['ini'], $P['fim']), $ep);
    $ramal_f = preg_replace('/\D/', '', arg('ramal'));
    $tipo_f = arg('tipo');
    $tot = array();
    foreach (q("SELECT ramal, MAX(nome) nome, COUNT(*) n FROM saida WHERE $w GROUP BY ramal", $p) as $r) $tot[$r['ramal']] = $r;
    $erros = q("SELECT callid, inicio, ramal, nome, numero FROM saida WHERE $w AND grupo = 'rota' ORDER BY inicio", $p)->fetchAll();
    // discagens que sairam (certas) ate 15 min depois, para saber se a pessoa corrigiu
    $depois = array();
    if ($erros) {
        foreach (q("SELECT ramal, inicio, numero, resultado FROM saida WHERE inicio >= ? AND inicio < ? + INTERVAL 15 MINUTE$es AND grupo <> 'rota' ORDER BY inicio",
                   array_merge(array($P['ini'], $P['fim']), $ep)) as $r) {
            $depois[$r['ramal']][] = array($r['inicio'], substr(preg_replace('/\D/', '', $r['numero']), -8), $r['numero'], $r['resultado']);
        }
    }
    $c = array('total' => 0, 'discagens' => 0, 'corrigidas' => 0, 'sem_correcao' => 0);
    foreach ($tot as $r) $c['discagens'] += (int)$r['n'];
    $por_ramal = array(); $por_tipo = array(); $lista = array();
    foreach ($erros as $r) {
        list($tipo, $sug) = erro_discagem($r['numero']);
        $f8 = substr(preg_replace('/\D/', '', $r['numero']), -8);
        $lim = date('Y-m-d H:i:s', strtotime($r['inicio']) + 900);
        $refez = null;
        if (isset($depois[$r['ramal']])) foreach ($depois[$r['ramal']] as $x) {
            if ($x[0] > $r['inicio'] && $x[0] <= $lim && $x[1] === $f8) { $refez = $x; break; }
        }
        $ra = $r['ramal'];
        if (!isset($por_ramal[$ra])) $por_ramal[$ra] = array('ramal' => $ra, 'nome' => $r['nome'], 'erradas' => 0, 'corrigidas' => 0,
            'discagens' => isset($tot[$ra]) ? (int)$tot[$ra]['n'] : 0, 'tipos' => array(), 'ultima' => '');
        $pr = &$por_ramal[$ra];
        $pr['erradas']++; if ($refez) $pr['corrigidas']++;
        $pr['tipos'][$tipo] = (isset($pr['tipos'][$tipo]) ? $pr['tipos'][$tipo] : 0) + 1;
        $pr['ultima'] = $r['inicio'];
        unset($pr);
        if (!isset($por_tipo[$tipo])) $por_tipo[$tipo] = array('tipo' => $tipo, 'n' => 0, 'ramais' => array(), 'exemplo' => '', 'sugestao' => '');
        $por_tipo[$tipo]['n']++; $por_tipo[$tipo]['ramais'][$ra] = true;
        if ($sug !== '') { $por_tipo[$tipo]['exemplo'] = $r['numero']; $por_tipo[$tipo]['sugestao'] = $sug; }
        elseif ($por_tipo[$tipo]['exemplo'] === '') $por_tipo[$tipo]['exemplo'] = $r['numero'];
        if ($ramal_f !== '' && $ra !== $ramal_f) continue;
        if ($tipo_f !== '' && $tipo !== $tipo_f) continue;
        $lista[] = array('inicio' => $r['inicio'], 'ramal' => $ra, 'nome' => $r['nome'], 'numero' => $r['numero'], 'tipo' => $tipo, 'sugestao' => $sug,
                         'refez_em' => $refez ? $refez[0] : '', 'refez_numero' => $refez ? $refez[2] : '', 'refez_ok' => $refez ? $refez[3] === 'COMPLETADA' : false);
    }
    foreach ($por_ramal as $k => $r) {
        arsort($r['tipos']); $por_ramal[$k]['principal'] = key($r['tipos']); unset($por_ramal[$k]['tipos']);
        $c['total'] += $r['erradas']; $c['corrigidas'] += $r['corrigidas'];
    }
    $c['sem_correcao'] = $c['total'] - $c['corrigidas'];
    $c['ramais'] = count($por_ramal);
    usort($por_ramal, function ($a, $b) { return $b['erradas'] - $a['erradas']; });
    foreach ($por_tipo as $k => $t) $por_tipo[$k]['ramais'] = count($t['ramais']);
    usort($por_tipo, function ($a, $b) { return $b['n'] - $a['n']; });
    $total = count($lista);
    $lista = array_reverse(array_slice($lista, -1500));
    return array('de' => $P['de'], 'ate' => $P['ate'], 'dias' => $P['dias'], 'ramal' => $ramal_f, 'tipo' => $tipo_f,
                 'numeros' => $c, 'ramais' => array_values($por_ramal), 'tipos' => array_values($por_tipo), 'lista' => $lista, 'total' => $total);
}

// detalhamento das ligacoes recebidas, uma a uma: por onde passou (URA, filas, estouros), quem atendeu,
// quanto falou e para quem foi transferida (ramal ou outra fila, e quem atendeu la), na ordem.
function analise_ligacoes() {
    $P = analise_periodo('');
    $e = escopo();
    $fila = arg('fila');
    $filas = mapa_status('filas');
    $nomes = mapa_status('ramais');
    if ($fila !== '' && (!isset($filas[$fila]) || ($e !== null && !in_array($fila, $e['filas'], true)))) throw new Exception('Fila sem acesso.', 400);
    list($es, $ep) = escopo_sql('fila', 'fila');
    $w = "inicio >= ? AND inicio < ?$es"; $p = array_merge(array($P['ini'], $P['fim']), $ep);
    if ($fila !== '') { $w .= ' AND fila = ?'; $p[] = $fila; }
    $num = preg_replace('/\D/', '', arg('numero'));
    if ($num !== '') { $w .= ' AND origem LIKE ?'; $p[] = '%' . $num . '%'; }
    $rows = q("SELECT uniqueid, inicio, tronco, linha, origem, desfecho, detalhe, fila, fila_nome, atendente, ramal, espera, duracao,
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
    $c = array('total' => 0, 'atendidas' => 0, 'transferidas' => 0, 'nao_atendidas' => 0, 'conv_soma' => 0, 'conv_n' => 0, 'esp_soma' => 0, 'esp_n' => 0);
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
        $c['total']++;
        if ($at) $c['atendidas']++; else $c['nao_atendidas']++;
        if ($transf) $c['transferidas']++;
        $conv = $r['conversa_atendente'] !== null ? (int)$r['conversa_atendente'] : (int)$r['conversa'];
        if ($at) { $c['conv_soma'] += $conv; $c['conv_n']++; }
        if ($at && $r['fila'] !== '') { $c['esp_soma'] += (int)$r['espera']; $c['esp_n']++; }
        if ($filtro === 'ATENDIDA' && !$at) continue;
        if ($filtro === 'NAO' && $at) continue;
        if ($filtro === 'TRANSF' && !$transf) continue;
        $lista[] = array('id' => $r['uniqueid'], 'inicio' => $r['inicio'], 'origem' => $r['origem'], 'did' => $r['linha'], 'tronco' => $r['tronco'],
                         'desfecho' => $r['desfecho'], 'detalhe' => $r['detalhe'], 'fila' => $r['fila'], 'fila_nome' => $r['fila'] !== '' ? $nf($r['fila']) : '',
                         'espera' => (int)$r['espera'], 'duracao' => (int)$r['duracao'], 'atendente' => $r['atendente'], 'ramal' => $r['ramal'],
                         'conversa' => $at ? $conv : null, 'transferida' => $r['repassada_para'], 'filas' => $filas_pass, 'passos' => $passos,
                         'retorno' => $r['retorno_em']);
    }
    $c['conversa_media'] = $c['conv_n'] ? (int)round($c['conv_soma'] / $c['conv_n']) : null;
    $c['espera_media'] = $c['esp_n'] ? (int)round($c['esp_soma'] / $c['esp_n']) : null;
    $total = count($lista);
    $lista = array_reverse(array_slice($lista, -1500));
    $rs = array();
    foreach (array_keys($ramais_vistos) as $x) $rs[] = array('ramal' => (string)$x, 'nome' => $nr($x));
    usort($rs, function ($a, $b) { return strcmp($a['nome'] . $a['ramal'], $b['nome'] . $b['ramal']); });
    return array('de' => $P['de'], 'ate' => $P['ate'], 'dias' => $P['dias'], 'fila' => $fila, 'desfecho' => $filtro, 'ramal' => $ramal_f,
                 'numero' => $num, 'numeros' => $c, 'ramais' => $rs, 'lista' => $lista, 'total' => $total);
}

// registro da fila, passagem a passagem (o antigo "relatorios"): cada entrada numa fila e como ela terminou ali.
// Uma ligacao que estoura da Triagem para outra fila aparece nas duas: "Estourou" numa e "Atendida" na outra.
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
                    COALESCE(e.conversa_atendente, e.conversa) dur, e.repassada_para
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
                   'tecla' => $r['evento'] === 'EXITWITHKEY' ? $r['d1'] : '');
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
    $c['espera_media'] = $c['espera_n'] ? (int)round($c['espera_soma'] / $c['espera_n']) : null;
    $c['atend_media'] = $c['dur_n'] ? (int)round($c['tempo_total'] / $c['dur_n']) : null;
    $total = count($lista);
    $lista = array_reverse(array_slice($lista, -1500)); // as 1500 mais recentes, da mais nova para a mais antiga
    $la = array_keys($atendentes); sort($la);
    $le = array_keys($eventos); sort($le);
    return array('de' => $P['de'], 'ate' => $P['ate'], 'dias' => $P['dias'], 'fila' => $fila, 'atendente' => $ag, 'evento' => $evf,
                 'numeros' => $c, 'atendentes' => $la, 'eventos' => $le, 'lista' => $lista, 'total' => $total);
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
        $sql = "SELECT inicio, ramal, nome, numero, tipo, tronco, tentativas, resultado, motivo, sip, duracao FROM saida WHERE inicio >= ? AND inicio < ?";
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
        $st = q("SELECT inicio, fim, ramal, nome, numero, tipo, tronco, tentativas, resultado, grupo, motivo, causa, sip,
                 falha_tronco, espera, duracao FROM saida WHERE inicio >= ? AND inicio < ?$fs ORDER BY inicio", array_merge(array($de, $ate), $fp));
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

function registra_escuta($l, $resultado) {
    q("INSERT INTO escuta (ts, usuario, ip, ramal_supervisor, ramal_alvo, atendente, com, canal, resultado) VALUES (NOW(), ?, ?, ?, ?, ?, ?, ?, ?)",
      array(isset($_SESSION['login']) ? $_SESSION['login'] : '?', ip_cliente(), $l['sup'], $l['alvo'], mb_substr($l['atendente'], 0, 80, 'UTF-8'),
            substr($l['com'], 0, 40), substr($l['canal'], 0, 80), mb_substr($resultado, 0, 120, 'UTF-8')));
}

// canal do aparelho do atendente em conversa. Membro de fila pode aparecer como Local/<ramal>@from-queue-...;2
// ligado ao aparelho real (ex.: SIP/1035-...): escuta-se o aparelho.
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
    if ($perfil !== 'admin') {
        if ($filas === '') throw new Exception('Marque pelo menos uma fila.', 400);
        if (!array_intersect($ok, array_keys(abas_todas()))) throw new Exception('Marque pelo menos uma tela de acesso.', 400);
    }
    return array($filas, $ok ? implode(',', $ok) : implode(',', array_keys(abas_todas())));
}

function usuarios($f) {
    if (!eh_admin()) throw new Exception('Somente administradores.', 400);
    if ($f === 'usuarios') {
        return array('eu' => $_SESSION['uid'], 'filas' => mapa_status('filas'), 'abas' => abas_todas(), 'extras' => permissoes_extras(), 'lista' => q("SELECT id, login, nome, perfil, filas, abas, ativo, criado, ultimo_acesso
                     FROM usuarios ORDER BY ativo DESC, nome")->fetchAll());
    }
    $d = exige_post_csrf();
    $id = isset($d['id']) ? (int)$d['id'] : 0;
    if ($f === 'usuarios_criar') {
        $login = isset($d['login']) ? trim($d['login']) : '';
        $nome = isset($d['nome']) ? trim($d['nome']) : '';
        $perfil = isset($d['perfil']) && $d['perfil'] === 'admin' ? 'admin' : 'usuario';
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
        $senha = gera_senha();
        q("UPDATE usuarios SET hash = ? WHERE id = ?", array(hash_senha($senha), $id));
        return array('ok' => true, 'login' => $u['login'], 'senha' => $senha);
    }
    if ($f === 'usuarios_ativo') {
        if ($proprio) throw new Exception('Você não pode desativar o próprio acesso.', 400);
        q("UPDATE usuarios SET ativo = ? WHERE id = ?", array(empty($d['ativo']) ? 0 : 1, $id));
        return array('ok' => true);
    }
    if ($f === 'usuarios_perfil') {
        if ($proprio) throw new Exception('Você não pode mudar o próprio perfil.', 400);
        q("UPDATE usuarios SET perfil = ? WHERE id = ?", array(isset($d['perfil']) && $d['perfil'] === 'admin' ? 'admin' : 'usuario', $id));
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
