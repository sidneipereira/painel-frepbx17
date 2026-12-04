# Indicadores da aba Ao vivo (modo Supervisor e modo TV)

Nenhum número é inventado: sem dado, a tela mostra "—", "Sem medição" ou "Não integrado".
Os limites são configuráveis em **Configurações › Limites e metas** (Administrador; o Supervisor, só nas filas dele). Eles ficam na tabela `painel.config` (`lim.*`); se não houver valor salvo, valem os padrões de `limites_def()` em `web/lib/lib.php`.

## Fontes de dados

| Fonte | Atualização | Usada em |
|---|---|---|
| AMI (QueueStatus, CoreShowChannels, Getvar, DeviceStateList, PJSIPShowEndpoint, PJSIPShowContacts, PJSIPShowRegistrationsOutbound, CoreStatus) | a cada 3 s (cache compartilhado) | chamadas aguardando, maior espera, atendentes, chamadas ativas, saúde |
| `queue_log` (últimos 4 MB) | a cada 3 s | fila, atendente e espera antes do atendimento das chamadas em conversa |
| Banco `painel` (coletor, cron de 1 min) | a cada minuto | SLA, ASA, AHT, abandono, transferência, desempenho, retornos, URA |

As chamadas que ainda estão em curso não entram no histórico: elas só são contadas no desempenho depois de encerradas.

## Fórmulas

| Indicador | Fórmula | Observação |
|---|---|---|
| **Elegíveis** (base das taxas) | chamadas que entraram em fila − abandonos com espera < `sla_ignorar_abandono_s` | Padrão: abandono curto = menos de 5 s. |
| **Taxa de atendimento** | atendidas na fila ÷ elegíveis | Meta `atendimento_meta` (95 %); crítico abaixo de `atendimento_critico` (90 %). |
| **Nível de serviço (SLA)** | atendidas na fila com espera ≤ `sla_segundos` ÷ elegíveis | Padrão: 30 s, meta 80 %, crítico abaixo de 70 %. O mesmo tempo vale no Ao vivo, na aba Filas, em Entrantes e na Análise. |
| **Abandono** | (abandonos − abandonos curtos) ÷ elegíveis | Atenção **acima de** 5 %; crítico acima de 10 %. |
| **ASA** (espera média) | soma da espera das atendidas na fila ÷ atendidas na fila | Atenção acima de 30 s; crítico acima de 60 s. |
| **AHT** | (conversa do atendente + espera) ÷ atendidas | Sem meta. A conversa é só a perna do atendente (`conversa_atendente`), sem o que veio depois de uma transferência. O PBX não registra o pós-atendimento nem o tempo em espera (hold). |
| **Transferência** | atendidas que o atendente repassou ÷ atendidas, **sem as filas de `transf_filas_excluir`** (padrão: 200) | Atenção acima de 10 %; crítico acima de 20 %. Por atendente: mesma conta, na Análise. |
| **Ocupação** | (em conversa + tocando) ÷ (online − em pausa), **somente agora** | Calcular a ocupação de um período exige o tempo logado de cada atendente. Não existe esse dado: os membros das filas são fixos, sem login e logout. |
| **Maior espera** | maior `Wait` entre as chamadas que estão na fila (AMI) | |
| **Atendentes disponíveis** | livres ÷ online (telefone registrado) | |
| **Chamadas ativas** | canais com cliente (recebidas + efetuadas por ramal) | A capacidade é a soma de `maxchans` dos troncos que têm limite configurado. |
| **Tendência do SLA** | SLA de hoje − SLA de ontem até o mesmo horário | |

## Cores

| Cor | Significado |
|---|---|
| Verde | normal |
| Amarelo | atenção |
| Vermelho | crítico |
| Cinza | indisponível / não integrado |
| Azul | informação |

A cor nunca aparece sozinha: sempre vem acompanhada de ícone e texto.
Uma fila fica em atenção ou crítica quando ocorre uma destas situações:
- espera acima do limite;
- muitas chamadas aguardando;
- nenhum atendente livre com chamada na fila;
- nível de serviço abaixo da meta;
- taxa de atendimento abaixo da meta;
- espera média (ASA) acima do limite;
- abandono acima do limite.

Em todas as taxas, com menos de `amostra_minima` (padrão 10) chamadas elegíveis o valor aparece, mas sem cor de alerta.

O motivo aparece no tooltip.

## Chamadas para retornar

São as chamadas perdidas de ontem e hoje (opcional: só hoje ou 7 dias). Ficam fora as que caíram em até 2 s. Cada número aparece uma vez, a partir da perda mais recente.

O status é definido nesta ordem de prioridade:

1. **Retornado**: algum ramal ligou e foi atendido, ou o cliente ligou de novo e foi atendido.
2. **Encerrado**: o supervisor marcou como encerrado (tabela `retorno_acao`). Uma nova perda do mesmo número reabre.
3. **Não localizado**: houve tentativas, mas nenhuma foi atendida.
4. **Pendente**: nenhuma tentativa.

Além desses, **Em andamento** aparece quando há uma ligação de ramal para o número neste momento.

## Saúde da telefonia

| Item | Fonte |
|---|---|
| Asterisk | conexão AMI; no ar desde / última recarga (CoreStatus) |
| Troncos PJSIP | qualify do contato (Reachable / Unreachable) e estado do dispositivo, latência, registro e canais em uso ÷ `maxchans` |
| Falhas de registro | PJSIPShowRegistrationsOutbound |
| Ramais registrados | DeviceStateList (`PJSIP/<ramal>` indisponível = sem registro). Ramal sem registro **não** gera alerta, porque há ramais sem uso. |
| Histórico | idade da última coleta (atenção após `coletor_atraso_min`, crítico no dobro) |
| **Perda de pacotes e jitter** | **Não integrado.** O Asterisk só mede esses valores por chamada (RTCP), via `pjsip show channelstats`. Esse comando exige permissão `command` no AMI, e o usuário `painel` é só leitura (`reporting`). Para integrar, é preciso conceder essa permissão ou ativar o CEL/RTCP no PBX. Isso é uma mudança no PBX e depende de aprovação. |

O usuário com acesso restrito a filas não vê a saúde, a URA nem os troncos.

## Mudanças no backend

- `sql/schema.sql`: tabelas novas `config` e `retorno_acao`, ambas só aditivas.
- `instalar.sh`: grants `INSERT, UPDATE` em `config`, `INSERT` em `retorno_acao` e `DELETE` em `usuarios`.
- `coletor/coletor.py`: grava `maxchans` dos troncos (de `asterisk.trunks`) no status.
- `web/public/api.php`:
  - `f=live` ganhou `saude`, `filas_hoje` e `limites`, além de detalhes das chamadas ativas (fila, atendente, espera, conversa, fase).
  - Endpoints novos: `f=desempenho` (1/6/12/24 h), `f=retornos`, `f=retorno_acao` (POST + CSRF) e `f=limites_salvar` (administrador, POST + CSRF).

## Saídas não completadas: os 7 motivos

Cada ligação de saída não completada recebe **um** motivo, que diz o que aconteceu com o cliente, e um **detalhe**, que conta o caminho técnico (tronco por tronco). O histórico já coletado é reclassificado com a mesma regra.

| Motivo | Responsável | Quando |
|---|---|---|
| Ninguém atendeu | Cliente | chamou 15 s ou mais sem atender (a operadora encerrou por tempo ou o atendente desligou) |
| Ocupado ou recusou | Cliente | ocupado (486 / causa 17) ou recusou depois de chamar (603 / causa 21 com 10 s ou mais) |
| Fora de alcance | Cliente | desligado, sem sinal ou fora de área (480 / causas 18, 19, 27) |
| Número inválido | Cadastro | número inexistente, em formato inválido ou que mudou (404, 484 / causas 1, 3, 22, 28) |
| Erro de discagem | Atendente | o PBX não achou rota para o número: celular discado sem o 9 ou fora do padrão |
| Atendente desistiu cedo | Atendente | o atendente desligou com menos de 15 s chamando, ou antes de chamar |
| Falha de operadora | Operadora | tronco fora do ar, falha 5xx da operadora, gateway GSM recusou na hora (603 em menos de 10 s) |

**Regra de decisão** (coletor, `classifica_saida`):
1. Vale a **última tentativa** (a que chegou mais longe). Ex.: o 1º tronco falhou e o 2º deu ocupado → *Ocupado ou recusou*.
2. Se a última tentativa terminou **sem código** (o atendente desligou), decide o tempo que ela chamou:
   **15 s ou mais → Ninguém atendeu**; menos de 15 s → o que a tentativa anterior disse do cliente
   (ex.: 1º tronco 480 → *Fora de alcance*) ou, sem nada antes, *Atendente desistiu cedo*.
3. Se a última tentativa falhou por rede, vale o que uma tentativa anterior disse do cliente; sem isso, *Falha de operadora*.

**Exemplos de detalhe:**
- `Operadora: não atende / desligado / fora de área (480) → GSM: chamou 41 s, atendente desligou` → Ninguém atendeu
- `Operadora: não atende / desligado / fora de área (480) → GSM: chamou 8 s, atendente desligou` → Fora de alcance
- `Operadora: tronco fora do ar → GSM: gateway GSM recusou a chamada` → Falha de operadora
- `GSM: recusou na hora (603)` → Falha de operadora

A coluna **Chamou** mostra quanto tempo a última tentativa ficou chamando.


No FreePBX o log do Asterisk não traz o código SIP da resposta: os motivos saem da causa de desligamento (Q.850) de cada tentativa e do tempo chamando. Os códigos SIP citados acima valem quando o tronco os informa.

## Ligações entregues a um app ARI (Stasis)

O painel mostra só o que o Asterisk vê. Quando a URA entrega a ligação a um app ARI (`Stasis`, por exemplo por um Custom
Destination), quem distribui a ligação é o app, fora do Asterisk. Em **Entrantes**, a
ligação aparece com o desfecho visto pelo PBX: atendida (há `dstchannel`/conversa no CDR, com o ramal quando ele está na
ponte) ou não atendida. A ligação que fica no app sem ser atendida não gera CDR e é lida do CEL (`contextos_stasis` no
`coletor.ini`). Espera, abandono, atendentes e grupos de atendimento do app não são medidos pelo painel.
