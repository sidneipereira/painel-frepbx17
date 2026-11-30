# Histórico de versões

## 1.2.0 — 2026-11-30

**Escuta de ligações (auditoria)**, desligada por padrão:

- Na aba **Filas**, quadro Atendentes, o botão **Escutar** aparece ao lado de quem está em conversa. O supervisor
  informa o próprio ramal; o ramal toca e, ao atender, ele ouve o cliente e o atendente sem poder falar
  (ChanSpy com as opções `q` e `E`: sem bip, sai quando a ligação acaba). Nada é avisado ao atendente.
- Liberada por usuário em Usuários → Permissões → "Escutar ligações"; administradores já podem.
  O supervisor só escuta atendentes das filas que ele vê.
- Cada pedido, aceito ou recusado, fica na tabela `escuta` (quem, de qual IP, para qual ramal, qual atendente,
  com quem) e aparece para o administrador na aba Usuários.
- Ligar no servidor: `./ativar-escuta.sh` (cria o usuário `painel-escuta` do AMI, só `originate` e `reporting`,
  aceito só de 127.0.0.1). Desligar: `./ativar-escuta.sh --desligar`.

## 1.1.0 — 2026-11-30

Nova aba **Análise** (liberada por usuário em Telas; administradores já a veem):

- **Comparar períodos**: hoje × ontem, × mesmo dia da semana passada, ontem × anteontem, semana × semana,
  mês × mês ou datas livres. Opção "até o mesmo horário" quando o período inclui hoje e "média por dia" para
  períodos de tamanhos diferentes. Indicadores de entrantes e saídas com a variação (▲▼, verde melhorou,
  vermelho piorou), gráficos por hora do dia e dia a dia (A contínua, B tracejada), motivos, filas e troncos lado a lado.
- **Fila**: indicadores, recebidas por dia e por hora do dia, mapa de calor dia da semana × hora, espera
  até ser atendido e até desistir em faixas, motivos, atendentes e comparação entre filas.
- **Troncos**: entrantes, saídas, tentativas, falhas da operadora, minutos e pico de chamadas simultâneas
  por tronco, volume por dia e por hora, participação e mapa de calor.
- Todo número abre a lista das chamadas. Gráficos com "Ver em tabela".
- Aviso quando o período começa antes do primeiro dia com dados.
- Usuário restrito a filas vê só as suas filas e não vê a análise de troncos.
- Detalhe de chamadas aceita os recortes novos: hora do dia, dia da semana, faixa de espera, tronco e saídas por fila.

## 1.0.0 — 2026-11-30

Primeira versão pública, extraída do painel em uso num FreePBX 17 / Asterisk 22.

- Coletor (Python 3, cron a cada minuto): saídas pelo log `full`, filas pelo `queue_log`, entrantes pelo CDR.
- Abas Ao vivo, Filas, Entrantes e Saídas; detalhe de cada número com lista das chamadas; exportação CSV.
- Usuários com perfil (administrador/usuário), restrição por fila e por aba, troca da própria senha.
- Instalador idempotente e desinstalador.
