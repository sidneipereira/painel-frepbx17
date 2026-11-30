# Arquitetura

## Componentes

| Peça | Onde fica | Papel |
|---|---|---|
| `coletor.py` | `/opt/painel-telefonia/` | Roda pelo cron a cada minuto, com `nice`/`ionice`. Lê só o que é novo e grava no banco `painel`. |
| `estado/estado.json` | `/opt/painel-telefonia/estado/` | Posição (inode + byte) em cada log e as chamadas de saída ainda abertas. |
| Banco `painel` | MariaDB do FreePBX | Histórico; separado dos bancos do FreePBX. |
| `lib.php` | `/opt/painel-telefonia/web/` | Sessão, login, permissões e cliente AMI. Fora da pasta pública. |
| `api.php` e páginas | `/var/www/html/painel/` | API JSON e interface (JS puro, sem bibliotecas nem CDN). |

## O que o coletor lê

### Saídas — `/var/log/asterisk/full`

Cada chamada é seguida pelo identificador `[C-xxxxxxxx]` da linha de log:

1. `Gosub(... macro-user-callerid)` em `from-internal` abre a chamada (número discado e ramal);
2. cada `Dial(PJSIP/<numero>@<tronco>)` em `trunk-dial-with-exten`/`macro-dialout-trunk` é uma **tentativa**;
3. `Dial failed ... DIALSTATUS = X and HANGUPCAUSE = N` fecha a tentativa com falha;
4. `PJSIP/<tronco>-... answered` marca a atendida; `is ringing`/`making progress` indica que chamou;
5. a extensão `h` (ou o fim do `Spawn extension`) encerra a chamada.

Número discado que cai em `ResetCDR` sem nenhum `Dial` vira **sem rota**. Como o contador `C-` volta a zero
quando o Asterisk reinicia, a chave da chamada é `C-id` + hora de início.

Chamadas abertas há mais de 6 h são fechadas à força. Os logs rotacionados são acompanhados pelo inode:
o resto do arquivo que girou é lido antes do novo.

**Motivo da falha**, nesta ordem de prioridade:

1. alguma tentativa falhou por algo do **destino** ou do **número** (ocupado, inexistente, recusou…);
2. a última tentativa não terminou: o **ramal** desligou (antes de chamar, ou em menos de 15 s) ou
   **tocou e ninguém atendeu** (15 s ou mais chamando);
3. a primeira falha de **operadora/tronco** (causas 20, 31, 34, 38, 41, 42, 58, 102).

A tabela de causas (`CAUSAS` no coletor e na API) traduz o `HANGUPCAUSE` Q.850.

### Filas — `/var/log/asterisk/queue_log`

Os eventos `ENTERQUEUE`, `CONNECT`, `ABANDON`, `EXITWITHTIMEOUT`, `EXITEMPTY`, `EXITWITHKEY`,
`COMPLETEAGENT`, `COMPLETECALLER` e as transferências vão para `fila_evento`, ligados pelo `uniqueid`.

### Entrantes — `asteriskcdrdb.cdr`

Registros cujo canal é `PJSIP/<tronco>-…`, com a lista de troncos lida de `asterisk.trunks`. Para cada
`uniqueid` fica o registro mais longo, e o desfecho vem dos eventos de fila:

| Desfecho | Quando |
|---|---|
| `ATENDIDA` | `CONNECT` na fila, ou atendida direto num ramal |
| `ABANDONO` | cliente desistiu na fila |
| `TIMEOUT` | tempo máximo da fila |
| `SEM_ATENDENTE` | fila sem membro disponível |
| `URA` | desligou num contexto `ivr-*` (caiu em até 2 s, ouviu o menu, desligou durante) |
| `FORA_HORARIO` | `app-announcement*` ou `app-blackhole` |
| `AVISO_FILA` | desligou no aviso de entrada da fila (`ext-queues`) |
| `OUTRO` | o resto (contexto e aplicação ficam no detalhe) |

A cada coleta as entrantes das últimas 2 h são reavaliadas (a fila pode terminar depois do CDR).

### Retornos

Para as não atendidas dos últimos 35 dias, pelos 8 últimos dígitos do número:
`tentativa_em` (primeira saída para ele), `retorno_em` (primeira saída completada) e
`atendido_depois_em` (o cliente ligou de novo e foi atendido). A lista **Para retornar** mostra as perdidas
de ontem e hoje sem nenhum dos dois últimos.

## Ao vivo

A cada 3 s o navegador pede `api.php?f=live`. O servidor monta a resposta com `QueueStatus`,
`CoreShowChannels`, `DeviceStateList`, `PJSIPShowEndpoint` (contato e `qualify` dos troncos) e
`PJSIPShowRegistrationsOutbound`, e guarda em cache por 2 s (`/var/tmp/painel-telefonia-live.json`), de modo
que várias telas abertas fazem uma única consulta ao AMI. Totais do dia vêm do banco, não dos contadores do
Asterisk, que zeram a cada *Apply Config*.

## Tabelas

| Tabela | Conteúdo |
|---|---|
| `saida` | uma linha por chamada feita: ramal, número, tipo, resultado, grupo e motivo da falha, tempos |
| `saida_tentativa` | cada tentativa por tronco de uma saída |
| `fila_evento` | eventos do `queue_log` |
| `entrada` | uma linha por chamada recebida: desfecho, fila, atendente, espera, conversa, retornos |
| `usuarios` | acessos ao painel (hash bcrypt, perfil, filas e abas permitidas) |
| `login_falha` | tentativas de login erradas por IP (limpas após 1 dia) |
| `coletor_status` | nomes de ramais e filas, membros, troncos e o resumo da última coleta |

## Testar fora da produção

O coletor aceita outro banco, outra pasta de logs e outro estado:

```bash
python3 coletor/coletor.py --conf ./teste.ini --banco painel_teste --logdir ./logs --estado ./estado-teste
```
