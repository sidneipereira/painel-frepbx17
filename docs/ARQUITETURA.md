# Arquitetura

## Componentes

| Peça | Onde fica | Papel |
|---|---|---|
| `coletor.py` | `/opt/painel-telefonia/` | Roda pelo cron a cada minuto, com `nice`/`ionice`. Lê só o que é novo e grava no banco `painel`. |
| `estado/estado.json` | `/opt/painel-telefonia/estado/` | Posição (inode + byte) em cada log e as chamadas de saída ainda abertas. |
| Banco `painel` | MariaDB do FreePBX | Histórico; separado dos bancos do FreePBX. |
| `lib.php` | `/opt/painel-telefonia/web/` | Sessão, login, permissões e cliente AMI. Fora da pasta pública. |
| `api.php` e páginas | `/var/www/html/painel/` | API JSON e interface (JS puro, sem bibliotecas nem CDN). |
| `freepbx.php` | `/opt/painel-telefonia/` | Ponte com o FreePBX para a aba Configurações (ver abaixo). Fora da pasta pública. |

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

### URA — `/var/log/asterisk/full`

No mesmo log das saídas: `Goto (ivr-N,s,1)` abre a passagem, `Executing [<tecla>@ivr-N:1]` registra cada tecla
(`i` = inválida, `t` = tempo esgotado), o primeiro `Goto` para fora da URA é o destino (`ext-queues,<fila>` vira
`fila:<fila>`) e `h@ivr-N` é o desligamento. O número vem da linha `ext-did` logo antes. Vai para a tabela `ura`.

### Filas — `/var/log/asterisk/queue_log`

Os eventos `DID`, `ENTERQUEUE`, `CONNECT`, `ABANDON`, `EXITWITHTIMEOUT`, `EXITEMPTY`, `EXITWITHKEY`,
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

Atendente, tempo e repasse: o registro principal de uma atendida na fila tem `dstchannel`
`Local/<ramal>@from-queue-<id>;1`. Os registros do CDR com `channel` igual ao mesmo nome terminado em `;2` e
`disposition = ANSWERED` são a perna do atendente: o de `dcontext = from-internal` dá o tempo real dele
(`billsec` → `conversa_atendente`) e o de `from-internal-xfer` dá o destino do repasse (`dst` → `repassada_para`).
Esses registros são lidos pelo `calldate` (a tabela `cdr` só tem índice em `uniqueid`; nada de junção por canal).

A trilha (`entrada.trilha`, JSON) segue a ligação a partir daí: atendimento (`at`: fila, ramal, início, segundos
falados), transferência (`xf`: destino e se é ramal ou fila) e destino que não atendeu (`na`). Quando o
`dstchannel` do `from-internal-xfer` é outro `Local/<ramal>@from-queue-…;1`, a transferência foi para uma fila
e a perna `;2` desse canal diz quem atendeu lá (e se transferiu de novo); quando é `SIP/<ramal>-…`, foi direto
para o ramal e o `billsec` é quanto ele falou.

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

## Análise

`analise.js` monta a aba a partir de sete funções da API, todas sobre o banco `painel` (o AMI não é usado):

| Função | Parâmetros | Devolve |
|---|---|---|
| `analise_opcoes` | — | filas e troncos que o usuário pode filtrar, primeiro dia com dados |
| `analise_comp` | `de_a`, `ate_a`, `de_b`, `ate_b`, `fila`, `tronco`, `corte` | o resumo de cada período |
| `analise_fila` | `de`, `ate`, `fila` | resumo, mapa de calor, faixas de espera, atendentes, série |
| `analise_registro` | `de`, `ate`, `fila`, `atendente`, `evento` | detalhamento das filas: números, atendentes e eventos do período, resumo por atendente (`por_atendente`: atendidas, repassadas, tempo total, média, maior, espera, filas, última) e até 1500 passagens (as mais recentes), com o total da ligação e o tronco |
| `analise_ligacoes` | `de`, `ate`, `fila`, `desfecho` (`ATENDIDA`, `TRANSF`, `NAO`), `ramal`, `numero` | números do período, ramais vistos e até 1500 ligações com filas percorridas e trilha |
| `analise_tronco` | `de`, `ate`, `tronco` | uma linha por tronco (com o pico de simultâneas) e as séries |

`corte` (`HH:MM`) encerra o último dia de cada período nessa hora. Filtrar por fila recorta as entrantes
pela fila e as saídas pelos ramais membros dela. O pico de simultâneas é calculado varrendo início e fim
de cada chamada: entrantes do início ao fim, saídas do início da discagem ao fim.

## Escuta

`escutar` (POST com CSRF) recebe o ramal do atendente e o do supervisor e, com o usuário `painel-escuta` do AMI:

1. confere a permissão `escuta` e se o atendente está nas filas que o usuário vê;
2. acha o canal do aparelho do atendente em conversa (`CoreShowChannels`; membro de fila que aparece como
   `Local/<ramal>@from-queue-…;2` é seguido até o aparelho);
3. lê o aparelho do supervisor pela dica do ramal (`ExtensionState` em `ext-local`) e recusa se estiver em uso
   ou desconectado;
4. grava o pedido na tabela `escuta` e só então faz o `Originate` do aparelho do supervisor para
   `ChanSpy(<canal>,qE)`: sem bip (`q`), termina com a ligação (`E`) e sem `w`/`B`, ou seja, sem falar.

Recusas também são gravadas. Sem o registro, não há escuta.

## Configurações (filas e ramais no FreePBX)

A `api.php` chama `/opt/painel-telefonia/freepbx.php` com um JSON na entrada padrão; ele roda como o usuário do
Apache e devolve JSON. Ações:

- `estado`: ramais (nome, contexto, filas) e filas com os membros, lidos do banco `asterisk`, e se há "Apply Config" pendente;
- `fila_editar`: nome e membros da fila em `queues_config`/`queues_details` (`Local/<ramal>@from-queue/n,<penalidade>`);
- `ramal_editar`: nome (`users`, `devices` e o AstDB) e contexto do ramal (`pjsip`);
- `ramal_criar`: ramal PJSIP pela API do módulo Core (o mesmo do "Quick Create Extension").

Só aceita os contextos de `ramal_contextos`. Depois de gravar, roda `fwconsole reload`. Cada alteração fica na tabela
`alteracao` (quem, quando e o quê). Só o administrador grava.

## Tabelas

| Tabela | Conteúdo |
|---|---|
| `saida` | uma linha por chamada feita: ramal, número, tipo, resultado, grupo e motivo da falha, tempos |
| `saida_tentativa` | cada tentativa por tronco de uma saída |
| `fila_evento` | eventos do `queue_log` |
| `entrada` | uma linha por chamada recebida: desfecho, fila, atendente, ramal, espera, conversa (e só do atendente), repasse, trilha de atendimentos e transferências, retornos |
| `usuarios` | acessos ao painel (hash bcrypt, perfil, filas e abas permitidas) |
| `login_falha` | tentativas de login erradas por IP (limpas após 1 dia) |
| `escuta` | auditoria dos pedidos de escuta de ligações |
| `alteracao` | auditoria das alterações de filas e ramais feitas pela aba Configurações |
| `ura` | cada passagem pela URA: teclas, resultado (opção, sem opção, desligou), destino, tempo e número |
| `coletor_status` | nomes de ramais e filas, membros, troncos e o resumo da última coleta |

## Testar fora da produção

O coletor aceita outro banco, outra pasta de logs e outro estado:

```bash
python3 coletor/coletor.py --conf ./teste.ini --banco painel_teste --logdir ./logs --estado ./estado-teste
```
