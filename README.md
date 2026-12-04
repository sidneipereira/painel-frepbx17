# Painel de Telefonia para FreePBX

Painel web para acompanhar as ligações de um **FreePBX 17 / Asterisk 22 (PJSIP)**: filas e atendentes ao vivo,
chamadas recebidas e o que aconteceu com cada uma, chamadas feitas e **por que** não completaram
(destino, número, ramal, rota ou operadora/tronco), e a lista de quem ligou e ainda não teve retorno.

Roda no próprio servidor do FreePBX, num banco separado. Para monitorar, só lê os logs do Asterisk, o CDR e o
cadastro do FreePBX, e consulta o AMI com um usuário restrito. A única escrita no PBX é a da aba **Configurações**
(só administrador): nome e membros das filas, nome e tipo dos ramais e ramal novo, gravados pelo próprio FreePBX
e aplicados com `fwconsole reload`, como o botão "Apply Config".

## O que mostra

| Aba | Conteúdo |
|---|---|
| **Ao vivo** | Central de monitoramento em dois modos, com a situação de cada ramal (**Ramais**: em ligação, tocando, livre, pausa, offline, filas e ligações do dia). **Supervisor**: indicadores com meta e estado (aguardando, SLA, maior espera, disponíveis, ativas), chamadas ativas, filas, desempenho (SLA, ASA, AHT, abandono, transferência; 1/6/12/24 h), chamadas para retornar (pendente, em andamento, retornado, não localizado, encerrado), URA, saúde da telefonia e limites configuráveis. **TV / Wallboard**: indicadores grandes, filas por gravidade e alertas. Fórmulas em [docs/INDICADORES.md](docs/INDICADORES.md). |
| **Filas** | Uma fila por vez: aguardando agora, equipe, gráfico por hora, nível de serviço, alerta (com som) para espera acima de N minutos. |
| **Entrantes** | Recebidas por período: atendidas, abandonos, desistência na URA, fora do horário, espera média/mediana/p90, por fila e por atendente, e se cada perdida foi retornada. |
| **Saídas** | Realizadas por período: motivo de cada falha a partir do `DIALSTATUS`/`HANGUPCAUSE`, tentativas por tronco, por ramal e por tipo (local/interurbano, fixo/móvel). |
| **Análise** | **Comparar períodos** (hoje × ontem, × mesmo dia da semana passada, semana × semana, mês × mês ou datas livres; até o mesmo horário; média por dia; por fila e por tronco), **Fila** (indicadores, mapa de calor dia da semana × hora, espera em faixas, atendentes com repassadas, motivos), **Detalhamento das filas** (cada passagem pela fila com evento, atendente, ramal, espera, duração e repasse; ou por atendente: atendidas, repassadas, tempo total, média, maior atendimento e espera dos clientes de cada um, e cada ligação que ele atendeu; filtros por atendente e evento; CSV), **Detalhamento das ligações** (recebidas e efetuadas, uma a uma, com filtro por tronco e por sentido: a recebida com o caminho pelas filas, quem atendeu e para quem foi transferida, ramal ou fila, em sequência; a efetuada com o ramal, o número, o tronco, as tentativas e o motivo quando não completou; CSV) e **Troncos** (volume, minutos, tentativas, falhas da operadora e pico de chamadas simultâneas). |
| **Configurações** | Administrador e Supervisor. **Limites e metas** (alertas, SLA; o Supervisor muda os das filas dele). Só administrador: **Filas** (nome e membros de cada fila do FreePBX), **Ramais** (nome e tipo de cada ramal), **Novo ramal**, **Usuários** (acesso por fila e por aba, senha definida pelo administrador, exclusão) e **Escutas de ligações** (auditoria). |

Todo número agregado é clicável e abre a lista das chamadas que o compõem. As tabelas ordenam pelo título da coluna.
Entrantes e saídas exportam CSV.
Tema claro e escuro.

## Telas

Imagens geradas com dados fictícios (números, nomes, filas e troncos de exemplo).

**Ao vivo**: troncos, indicadores do dia, chamadas em curso, filas e perdidas para retornar.

![Ao vivo](docs/img/ao-vivo.png)

**Filas**: uma fila por vez, com alerta de espera, gráfico do dia e atendentes.

![Filas](docs/img/filas.png)

**Escuta de ligações** e **Ver tela**: botões ao lado do atendente; na escuta, o ramal do supervisor toca e ele só ouve; o Ver tela abre a tela do computador do operador no TightVNC Viewer.

![Escuta](docs/img/escuta.png)

**Entrantes** e **Saídas**: período livre, motivos, filas, troncos, ramais e a lista das chamadas.

![Entrantes](docs/img/entrantes.png)

![Saídas](docs/img/saidas.png)

**Análise**: comparar períodos, analisar uma fila, o detalhamento das filas (cada passagem ou por atendente), o detalhamento de cada ligação (com as transferências) e o volume por tronco.

![Ao vivo · URA](docs/img/ao-vivo-ura.png)

![Análise · comparar períodos](docs/img/analise-comparar.png)

![Análise · fila](docs/img/analise-fila.png)

![Análise · detalhamento das filas](docs/img/analise-registro.png)

![Análise · detalhamento das ligações](docs/img/analise-ligacoes.png)

![Análise · troncos](docs/img/analise-troncos.png)

**Configurações › Usuários**: acesso por tela e por fila, permissão de escuta e a auditoria das escutas.

![Usuários](docs/img/usuarios.png)

## Requisitos

- FreePBX 17 com Asterisk 22 e troncos **PJSIP** (Debian 12; testado no 17.0.33)
- MariaDB e PHP do próprio FreePBX
- Python 3 com `python3-mysqldb`
- Log `full` do Asterisk ligado com o nível `verbose` (padrão do FreePBX) — é dele que saem os motivos das saídas

## Instalação

No servidor do FreePBX, como root:

```bash
apt install -y python3-mysqldb git
git clone https://github.com/sidneipereira/painel-frepbx17.git
cd painel-frepbx17
DDD_LOCAL=11 ./instalar.sh
```

Troque `11` pelo DDD da central. O instalador:

1. cria o banco `painel` e dois usuários do MariaDB (escrita para o coletor, leitura para a web) com senhas aleatórias;
2. grava a configuração em `/etc/painel-telefonia/` (modelos em [`config/`](config/));
3. cria o usuário `painel` no AMI, aceito só de `127.0.0.1` (em `manager_custom.conf`, que o FreePBX não sobrescreve);
4. copia o coletor para `/opt/painel-telefonia/` e a interface para `/var/www/html/painel/`;
5. agenda o coletor no cron (a cada minuto) e a rotação do log;
6. cria o primeiro usuário, `admin`, e mostra a senha **uma única vez**.

Acesse `https://<servidor>/painel/`. O histórico começa no dia da instalação e aparece a partir do minuto seguinte.

Para atualizar: `git pull && ./instalar.sh` (mantém dados, usuários e senhas).
Para remover: `./desinstalar.sh` (mantém o banco) ou `./desinstalar.sh --apagar-banco`.

## Usuários

Pelo painel (**Configurações › Usuários**, como administrador) ou pela linha de comando:

```bash
php /opt/painel-telefonia/usuario.php criar maria.silva "Maria Silva"        # usuário comum
php /opt/painel-telefonia/usuario.php criar joao "João" admin                 # administrador
php /opt/painel-telefonia/usuario.php senha maria.silva                       # gera nova senha
php /opt/painel-telefonia/usuario.php desativar maria.silva
php /opt/painel-telefonia/usuario.php listar
```

### Escuta de ligações (opcional)

Com `sudo ./ativar-escuta.sh`, quem tiver a permissão "Escutar ligações" vê, na aba Filas, um botão **Escutar**
ao lado de cada atendente em conversa. O painel liga para o ramal informado pelo supervisor e, ao atender, ele
ouve a ligação sem poder falar e sem o atendente ser avisado. Cada pedido fica registrado e aparece ao
administrador em Configurações › Escutas de ligações. Confira as regras da sua empresa e a LGPD antes de ligar: em geral o cliente e
os atendentes devem saber que as ligações podem ser monitoradas (por exemplo, no aviso da URA).

### Ver tela (TightVNC)

Ao lado de **Escutar** fica o botão **Ver tela**, para quem tem a permissão de escuta: nos cartões de
**Ao vivo › Ramais** (ramal registrado) e na tabela de atendentes da aba **Filas** (atendente online). No clique, o
painel pergunta ao PBX em que IP o ramal está registrado (`PJSIPShowContacts`) e abre o **TightVNC Viewer** no
computador do supervisor apontando para esse IP: o softphone do operador roda no computador dele, então o IP do
ramal é o IP da máquina. Cada acesso fica na auditoria (Configurações › Escutas de ligações: "tela aberta").

- O instalador gera o pacote `ver-tela.zip`, que o supervisor baixa pelo próprio painel e instala uma vez no
  computador dele (`instalar.cmd`, sem administrador): ele registra o link `painelvnc://` no Windows.
- A senha do VNC e o caminho do `tvnviewer.exe` ficam em **Configurações › Limites e metas › Ver tela** (senha só
  pelo Administrador; o Supervisor usa sem ver).
- O abridor só aceita IPs de rede interna e só executa um arquivo `tvnviewer.exe`.
- Os computadores dos operadores precisam do **TightVNC Server** com a porta 5900 liberada para o supervisor.

Detalhes, limites e problemas comuns em [ver-tela/LEIA-ME.md](ver-tela/LEIA-ME.md).

A aba **Análise** é liberada por usuário (marque "Análise" em Telas); administradores já a veem.
Um usuário comum pode ser limitado a algumas filas: ele passa a ver só as entrantes dessas filas, as saídas
dos ramais que são membros delas, e não vê o estado dos troncos.

## Configuração

| Arquivo | Para quê |
|---|---|
| `/etc/painel-telefonia/coletor.ini` | DDD local, data de início do histórico, troncos extras, números de origem a ignorar |
| `/etc/painel-telefonia/painel.ini` | credenciais da web e do AMI, fuso horário, troncos ocultos na faixa de estado, tipos de ramal (`ramal_contextos`) |

**Tipos de ramal.** Em Configurações › Ramais e Novo ramal, o tipo é o contexto do ramal no FreePBX. As opções vêm de
`ramal_contextos` no `painel.ini`, no formato `contexto=Rótulo` separado por ponto e vírgula (padrão
`from-internal=SIP normal`). Com uma opção só, a escolha não aparece.

**App ARI (Stasis).** Se a URA entrega ligações a um app ARI (`Stasis`, por um Custom Destination), ponha o contexto
desse destino em `contextos_stasis` no `coletor.ini`: a ligação que fica no app sem atender não gera CDR e passa a ser
lida do CEL. Vazio desliga.

Os troncos PJSIP são lidos do cadastro do FreePBX a cada coleta; um tronco novo passa a contar sozinho.
Se aparecer o aviso *"Chamada entrando por canal não reconhecido"*, cadastre o canal como tronco no FreePBX
ou inclua o nome em `troncos=` no `coletor.ini`.

**Monitor de linhas (opcional).** Se algum script seu testar as linhas da operadora e gravar o resultado em
`/var/lib/asterisk/line-<numero>.last` (conteúdo: o `DIALSTATUS`, ex. `ANSWER`), a aba Ao vivo mostra
cada linha testada nas últimas 48 h. Ponha o número de origem desse teste em `origens_ignorar`.

## Como funciona

Detalhes do coletor, das regras de classificação e das tabelas em [docs/ARQUITETURA.md](docs/ARQUITETURA.md).
Cuidados de segurança em [docs/SEGURANCA.md](docs/SEGURANCA.md).

```
/var/log/asterisk/full       ─┐
/var/log/asterisk/queue_log  ─┼─▶ coletor.py (cron, 1 min) ─▶ MariaDB "painel" ─┐
asteriskcdrdb.cdr            ─┘                                                  ├─▶ api.php ─▶ navegador
AMI 127.0.0.1 (só consultas, para a aba Ao vivo) ────────────────────────────────┘
```

## Estrutura do repositório

```
coletor/coletor.py      coletor incremental (logs + CDR -> banco)
sql/schema.sql          tabelas do banco "painel"
cli/usuario.php         cadastro de usuários pela linha de comando
web/freepbx.php         ponte com o FreePBX para Configurações (filas e ramais), fora da pasta pública
web/lib/lib.php         sessão, login, permissões, cliente AMI (fica fora da pasta pública)
web/public/             páginas, API JSON, JS (app.js, supervisor.js, analise.js, config.js, filas-cfg.js, ramais.js) e CSS, sem dependências externas
ver-tela/               abridor do TightVNC Viewer para o botão "Ver tela" (o instalador gera o ver-tela.zip)
config/*.ini.example    modelos da configuração (a escuta acrescenta escuta_ami_* ao painel.ini)
instalar.sh             instala/atualiza
ativar-escuta.sh        liga/desliga a escuta de ligações (usuário próprio do AMI)
desinstalar.sh          remove
docs/                   arquitetura, segurança, indicadores (fórmulas) e as imagens das telas
```

## Limitações conhecidas

- Só troncos PJSIP (sem chan_sip, IAX ou DAHDI).
- Interface e classificações em português do Brasil; números normalizados no padrão brasileiro (DDD + 8/9 dígitos).
- As saídas dependem do formato do log `full` do Asterisk 22 e dos contextos padrão do FreePBX 17
  (`macro-user-callerid`, `trunk-dial-with-exten`); dialplan muito customizado pode exigir ajuste nas
  expressões regulares do coletor.
- O PJSIP não grava a resposta SIP no log: o motivo vem do `HANGUPCAUSE`.
- Perda de pacotes e jitter não são medidos (exigiriam permissão de comando no AMI); a ocupação é só a do
  momento (o FreePBX não registra o tempo logado de membros fixos) e o AHT é só o tempo de conversa.

## Contribuindo

Veja [CONTRIBUTING.md](CONTRIBUTING.md). Histórico de versões em [CHANGELOG.md](CHANGELOG.md). Licença [MIT](LICENSE).
