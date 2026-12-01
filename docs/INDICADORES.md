# Indicadores da aba Ao vivo (modo Supervisor e modo TV)

Nenhum número é inventado: sem dado, a tela mostra "—", "Sem medição" ou "Não integrado".
Os limites são configuráveis em **Ao vivo › Limites e metas** (só para o administrador). Eles ficam na tabela `painel.config` (`lim.*`); se não houver valor salvo, valem os padrões de `limites_def()` em `web/lib/lib.php`.

## Fontes de dados

| Fonte | Atualização | Usada em |
|---|---|---|
| AMI (QueueStatus, CoreShowChannels, DeviceStateList, PJSIPShowEndpoint, PJSIPShowRegistrationsOutbound, CoreStatus) | a cada 3 s (cache compartilhado) | chamadas aguardando, maior espera, atendentes, chamadas ativas, saúde |
| `queue_log` (últimos 4 MB) | a cada 3 s | fila, atendente e espera antes do atendimento das chamadas em conversa |
| Banco `painel` (coletor, cron de 1 min) | a cada minuto | SLA, ASA, AHT, abandono, transferência, desempenho, retornos, URA |

As chamadas que ainda estão em curso não entram no histórico: elas só são contadas no desempenho depois de encerradas.

## Fórmulas

| Indicador | Fórmula | Observação |
|---|---|---|
| **SLA** | atendidas na fila com espera ≤ `sla_segundos` ÷ (chamadas que entraram em fila − abandonos com espera < `sla_ignorar_abandono_s`) | Por padrão: 60 s, meta 80 %, crítico abaixo de 70 %. Com menos de `amostra_minima` chamadas não gera alerta. |
| **ASA** (espera média) | soma da espera das atendidas na fila ÷ atendidas na fila | |
| **AHT** (tempo médio de atendimento) | soma da conversa do atendente ÷ atendidas | Só o tempo de conversa. O PBX não registra pausa pós-atendimento nem tempo em espera (hold). |
| **Abandono** | (abandonos − abandonos curtos ignorados) ÷ (entraram em fila − abandonos curtos ignorados) | |
| **Transferência** | atendidas que o atendente repassou a outro ramal ou fila ÷ atendidas | |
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
- SLA abaixo da meta;
- abandono acima do limite.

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
- `instalar.sh`: grants `INSERT, UPDATE` em `config`, `INSERT` em `retorno_acao` e `DELETE` em `usuarios` para `painel_web`.
- `coletor/coletor.py`: grava `maxchans` dos troncos (de `asterisk.trunks`) no status.
- `web/public/api.php`:
  - `f=live` ganhou `saude`, `filas_hoje` e `limites`, além de detalhes das chamadas ativas (fila, atendente, espera, conversa, fase).
  - Endpoints novos: `f=desempenho` (1/6/12/24 h), `f=retornos`, `f=retorno_acao` (POST + CSRF) e `f=limites_salvar` (administrador, POST + CSRF).
