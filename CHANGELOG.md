# Histórico de versões

## 1.9.0 — 2026-11-30

- **Análise · Detalhamento das ligações**: o filtro **Fila** foi trocado por **Tronco**, e a lista passa a mostrar as
  ligações **efetuadas** junto com as recebidas (novo filtro **Sentido**: recebidas e efetuadas, recebidas,
  efetuadas). A efetuada mostra o ramal que ligou, o número e o tipo, o tronco, as tentativas quando passou por mais
  de um, o resultado (completada ou o motivo) e o tempo chamando e falando. Novos indicadores: Efetuadas,
  Completadas e Não completadas. No filtro por tronco, a efetuada entra se o tronco foi o usado ou um dos tentados.
  O CSV ganhou a coluna `sentido`.

## 1.8.0 — 2026-11-30

**Menu lateral em todas as telas**, no mesmo visual da lista de filas da aba Filas:

- **Ao vivo**: Visão geral, Chamadas ativas, Filas, Para retornar e URA, cada item com um resumo (a fila com espera
  acima do limite fica destacada); o horário da última coleta vai para o rodapé do menu. A visão geral passa a
  ter duas colunas até 1800 px.
- **Entrantes** e **Saídas**: o período (Hoje, Ontem, 7 dias, Este mês, Mês passado, datas, Aplicar) e o CSV no menu.
- **Análise**: os modos no menu, com uma descrição de cada um; os filtros ficam acima do conteúdo.
- **Usuários**: Usuários de acesso, Novo usuário e Escutas de ligações.

## 1.7.0 — 2026-11-30

- **Registro da fila** passa a se chamar **Detalhamento das filas** e ganha a opção **Ver: por atendente**: uma tabela
  com cada atendente (ramal, atendidas, repassadas, tempo total, média, maior atendimento, espera média dos
  clientes, filas e último atendimento) e, clicando num atendente, cada ligação que ele atendeu (data, hora, fila,
  cliente e DID, ramal, espera, quanto falou, para quem repassou, duração total da ligação e tronco), com CSV.
- O modo **Discagem fora do padrão** foi retirado da aba Análise (e a função `analise_discagem` do `api.php`). As
  saídas sem rota continuam aparecendo na aba Saídas.
- **Ao vivo**: a faixa de status não mostra mais o estado dos troncos nem as linhas testadas (fica só o horário da coleta).

## 1.6.0 — 2026-11-30

**URA no Ao vivo**: um quadro novo, abaixo das filas, para acompanhar o menu de atendimento:

- Quem está na URA agora (número e há quanto tempo), quantos entraram hoje, quantos escolheram uma opção e
  quanto tempo levam para escolher, quantos não digitaram nada ou digitaram uma opção inválida, quantos
  desligaram na URA (e quantos em até 3 s) e quantos ouviram a mensagem de fora do horário.
- Opções escolhidas (com o nome do destino de cada uma), gráfico por hora (escolheu, sem opção, desligou) e as
  últimas passagens com o número, as teclas digitadas, o resultado e o tempo no menu.
- Só para quem vê todas as filas (o usuário restrito não vê a URA).

Coletor: nova tabela `ura` com cada passagem pelo menu, lida do log `full` (entrada no `ivr-N`, teclas, saída
para o destino ou desligamento) e o número de quem ligou (linha do `ext-did`); as ligações de teste de linha
(`origens_ignorar`) ficam de fora. Na primeira execução lê também os logs rotacionados. `entrada.canal` liga a
passagem à entrante. O menu de cada URA vai para `coletor_status` (`ura_menu`).

## 1.5.0 — 2026-11-30

**Discagem fora do padrão**, mais um modo da aba Análise, para ver quem tem dificuldade com o formato dos números:

- Cada número discado num formato que nenhuma rota aceita (o PBX toca a mensagem de padrão de discagem e a
  ligação não sai nem fica no CDR), com ramal, o tipo do erro e o provável número certo.
- Tipos de erro: faltou o 0 antes do DDD, celular sem o 9 (com ou sem DDD), discou o 55 ou o código da
  operadora, zero a mais, dígitos a mais ou a menos, DDD inválido.
- Se a pessoa refez a ligação certa em até 15 minutos (e se completou) ou se não ligou de novo.
- Ranking dos ramais (quantas erradas e quanto isso é das discagens de cada um), tipos de erro com exemplo,
  filtros de ramal e erro, CSV.

Saídas: a tentativa que terminava sem código (o ramal desligou enquanto ela chamava) aparecia como "?". Agora
fica "Não atendeu" quando chamou por 15 s ou mais e "Ramal desligou antes" quando foi menos; o coletor corrige
os registros antigos.

## 1.4.0 — 2026-11-30

**Detalhamento das ligações**, mais um modo da aba Análise: cada ligação recebida, uma a uma.

- Hora, cliente e DID; o caminho pelas filas (com estouros, abandonos e quanto esperou em cada uma);
  o resultado (atendida, atendida e transferida, ou o motivo de não ter sido atendida, e se foi retornada);
  quem atendeu, quanto falou e **para quem foi transferida**: um ramal, ou outra fila e quem atendeu lá,
  quanto essa pessoa falou e as transferências seguintes, na ordem. Também mostra quando o destino não atendeu.
- Filtros de fila, período, situação (todas, atendidas, transferidas, não atendidas), ramal (qualquer ramal
  que atendeu ou recebeu a ligação) e número do cliente. Cartões que filtram a lista, CSV com a trilha
  completa e atualização a cada minuto quando o período inclui hoje.

Coletor: `entrada.trilha` (JSON) guarda a sequência de atendimentos e transferências, montada pelas pernas
`Local/…;1` e `;2` do CDR e pelos registros `from-internal-xfer`. A coluna é criada na primeira execução,
que reavalia o histórico desde `inicio_historico`.

## 1.3.0 — 2026-11-30

**Registro da fila**, um quarto modo na aba Análise (o que fazia o antigo relatório de filas):

- Cada passagem por uma fila, da mais nova para a mais antiga: hora, cliente, DID, evento (Atendida, Abandonou,
  Estourou, Saiu por tecla, Fila vazia), atendente, ramal, espera, duração e para quem a ligação foi repassada.
  Uma ligação que estoura de uma fila para outra aparece nas duas.
- Filtros de fila, período, atendente e evento. Os cartões (entraram, atendidas, atendentes, repassadas, abandonos,
  estouros, espera média, média de atendimento) filtram a lista. Com um atendente escolhido, os cartões passam a
  ser dele: atendidas, repassadas, tempo total, média e espera dos clientes antes dele.
- Exporta a lista em CSV. Quando o período inclui hoje, a tela se atualiza a cada minuto.
- No modo **Fila**, a tabela de atendentes ganhou o ramal e a coluna **Repassadas**, e a conversa média passou a
  contar só o tempo do atendente (antes incluía a conversa de quem recebeu o repasse).

Coletor: `entrada` ganhou `ramal`, `conversa_atendente` e `repassada_para`, tirados das pernas
`Local/<ramal>@from-queue-…;2` do CDR. As colunas são criadas na primeira execução, que reavalia o histórico
desde `inicio_historico`. O evento `DID` do `queue_log` também passa a ser guardado (DID das ligações que ainda
não têm o registro do tronco).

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
