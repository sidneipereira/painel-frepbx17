-- Banco do painel de telefonia (MariaDB 10.11). Separado dos bancos do FreePBX.
CREATE TABLE IF NOT EXISTS saida (
  callid        VARCHAR(40)  NOT NULL PRIMARY KEY,
  inicio        DATETIME     NOT NULL,
  fim           DATETIME     NULL,
  ramal         VARCHAR(32)  NOT NULL DEFAULT '',
  nome          VARCHAR(80)  NOT NULL DEFAULT '',
  numero        VARCHAR(40)  NOT NULL DEFAULT '',
  num_norm      VARCHAR(20)  NOT NULL DEFAULT '',
  num8          VARCHAR(8)   NOT NULL DEFAULT '',
  tipo          VARCHAR(24)  NOT NULL DEFAULT '',
  tronco        VARCHAR(32)  NOT NULL DEFAULT '',
  tentativas    VARCHAR(255) NOT NULL DEFAULT '',
  resultado     VARCHAR(16)  NOT NULL,
  grupo         VARCHAR(12)  NOT NULL DEFAULT '',
  motivo        VARCHAR(80)  NOT NULL DEFAULT '',
  detalhe       VARCHAR(255) NOT NULL DEFAULT '',
  causa         SMALLINT     NULL,
  sip           VARCHAR(64)  NOT NULL DEFAULT '',
  falha_tronco  VARCHAR(120) NOT NULL DEFAULT '',
  espera        INT          NOT NULL DEFAULT 0,
  chamou        INT          NULL,
  duracao       INT          NOT NULL DEFAULT 0,
  KEY ix_inicio (inicio),
  KEY ix_num8 (num8),
  KEY ix_ramal (ramal, inicio)
) ENGINE=InnoDB DEFAULT CHARSET=utf8;

CREATE TABLE IF NOT EXISTS saida_tentativa (
  callid   VARCHAR(40) NOT NULL,
  seq      TINYINT     NOT NULL,
  inicio   DATETIME    NOT NULL,
  tronco   VARCHAR(32) NOT NULL DEFAULT '',
  enviado  VARCHAR(40) NOT NULL DEFAULT '',
  status   VARCHAR(16) NOT NULL DEFAULT '',
  causa    SMALLINT    NULL,
  sip      VARCHAR(64) NOT NULL DEFAULT '',
  PRIMARY KEY (callid, seq),
  KEY ix_inicio (inicio)
) ENGINE=InnoDB DEFAULT CHARSET=utf8;

CREATE TABLE IF NOT EXISTS fila_evento (
  id      BIGINT      NOT NULL AUTO_INCREMENT PRIMARY KEY,
  ts      DATETIME    NOT NULL,
  callid  VARCHAR(150) NOT NULL,
  fila    VARCHAR(16) NOT NULL DEFAULT '',
  agente  VARCHAR(80) NOT NULL DEFAULT '',
  evento  VARCHAR(20) NOT NULL,
  d1      VARCHAR(40) NOT NULL DEFAULT '',
  d2      VARCHAR(40) NOT NULL DEFAULT '',
  d3      VARCHAR(40) NOT NULL DEFAULT '',
  UNIQUE KEY ux_ev (callid, evento, ts, agente),
  KEY ix_ts (ts)
) ENGINE=InnoDB DEFAULT CHARSET=utf8;

CREATE TABLE IF NOT EXISTS entrada (
  uniqueid            VARCHAR(150) NOT NULL PRIMARY KEY,
  inicio              DATETIME    NOT NULL,
  tronco              VARCHAR(32) NOT NULL DEFAULT '',
  canal               VARCHAR(80) NOT NULL DEFAULT '',
  linha               VARCHAR(50) NOT NULL DEFAULT '',
  origem              VARCHAR(40) NOT NULL DEFAULT '',
  num8                VARCHAR(8)  NOT NULL DEFAULT '',
  desfecho            VARCHAR(16) NOT NULL,
  detalhe             VARCHAR(80) NOT NULL DEFAULT '',
  fila                VARCHAR(16) NOT NULL DEFAULT '',
  fila_nome           VARCHAR(40) NOT NULL DEFAULT '',
  atendente           VARCHAR(80) NOT NULL DEFAULT '',
  ramal               VARCHAR(20) NOT NULL DEFAULT '',
  espera              INT         NOT NULL DEFAULT 0,
  duracao             INT         NOT NULL DEFAULT 0,
  conversa            INT         NOT NULL DEFAULT 0,
  conversa_atendente  INT         NULL,
  repassada_para      VARCHAR(20) NOT NULL DEFAULT '',
  trilha              TEXT        NULL,
  tentativa_em        DATETIME    NULL,
  retorno_em          DATETIME    NULL,
  atendido_depois_em  DATETIME    NULL,
  KEY ix_inicio (inicio),
  KEY ix_num8 (num8),
  KEY ix_desf (desfecho, inicio)
) ENGINE=InnoDB DEFAULT CHARSET=utf8;

CREATE TABLE IF NOT EXISTS usuarios (
  id             INT         NOT NULL AUTO_INCREMENT PRIMARY KEY,
  login          VARCHAR(40) NOT NULL UNIQUE,
  nome           VARCHAR(80) NOT NULL DEFAULT '',
  perfil         VARCHAR(12) NOT NULL DEFAULT 'usuario',
  filas          VARCHAR(255) NOT NULL DEFAULT '',
  abas           VARCHAR(64)  NOT NULL DEFAULT 'vivo,filas,entrada,saida',
  hash           VARCHAR(100) NOT NULL,
  ativo          TINYINT     NOT NULL DEFAULT 1,
  criado         DATETIME    NOT NULL,
  ultimo_acesso  DATETIME    NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8;

CREATE TABLE IF NOT EXISTS login_falha (
  id  BIGINT      NOT NULL AUTO_INCREMENT PRIMARY KEY,
  ip  VARCHAR(45) NOT NULL,
  ts  DATETIME    NOT NULL,
  KEY ix_ip (ip, ts)
) ENGINE=InnoDB DEFAULT CHARSET=utf8;

CREATE TABLE IF NOT EXISTS coletor_status (
  k           VARCHAR(40)  NOT NULL PRIMARY KEY,
  v           TEXT         NOT NULL,
  atualizado  DATETIME     NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8;

-- auditoria: cada pedido de escuta de ligacao (inclusive os recusados)
CREATE TABLE IF NOT EXISTS escuta (
  id                BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY,
  ts                DATETIME     NOT NULL,
  usuario           VARCHAR(40)  NOT NULL,
  ip                VARCHAR(45)  NOT NULL DEFAULT '',
  ramal_supervisor  VARCHAR(20)  NOT NULL DEFAULT '',
  ramal_alvo        VARCHAR(20)  NOT NULL DEFAULT '',
  atendente         VARCHAR(80)  NOT NULL DEFAULT '',
  com               VARCHAR(40)  NOT NULL DEFAULT '',
  canal             VARCHAR(80)  NOT NULL DEFAULT '',
  resultado         VARCHAR(120) NOT NULL,
  KEY ix_ts (ts)
) ENGINE=InnoDB DEFAULT CHARSET=utf8;

-- configuracoes feitas na tela (limites e metas: chave "lim.<nome>")
CREATE TABLE IF NOT EXISTS config (
  k           VARCHAR(60)  NOT NULL PRIMARY KEY,
  v           VARCHAR(255) NOT NULL,
  usuario     VARCHAR(40)  NOT NULL DEFAULT '',
  atualizado  DATETIME     NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8;

-- chamadas para retornar: encerrar / reabrir feito pelo supervisor (vale para a ultima perdida do numero
-- ate inicio_ref; uma perdida nova do mesmo numero reabre sozinha)
CREATE TABLE IF NOT EXISTS retorno_acao (
  id          BIGINT       NOT NULL AUTO_INCREMENT PRIMARY KEY,
  num8        VARCHAR(8)   NOT NULL,
  inicio_ref  DATETIME     NOT NULL,
  acao        VARCHAR(12)  NOT NULL,              -- ENCERRAR, REABRIR
  motivo      VARCHAR(120) NOT NULL DEFAULT '',
  usuario     VARCHAR(40)  NOT NULL,
  ts          DATETIME     NOT NULL,
  KEY ix_num8 (num8, inicio_ref)
) ENGINE=InnoDB DEFAULT CHARSET=utf8;

-- cada passagem pela URA (lida do log pelo coletor): teclas digitadas e como saiu do menu
CREATE TABLE IF NOT EXISTS ura (
  k          VARCHAR(40) NOT NULL PRIMARY KEY,
  inicio     DATETIME    NOT NULL,
  fim        DATETIME    NOT NULL,
  ivr        VARCHAR(8)  NOT NULL DEFAULT '',
  canal      VARCHAR(80) NOT NULL DEFAULT '',
  teclas     VARCHAR(60) NOT NULL DEFAULT '',   -- na ordem: digitos, i = invalida, t = tempo esgotado
  opcao      VARCHAR(8)  NOT NULL DEFAULT '',
  resultado  VARCHAR(12) NOT NULL,              -- OPCAO, TEMPO, INVALIDA, DESLIGOU, CAIU (ate 3 s), OUTRO
  destino    VARCHAR(40) NOT NULL DEFAULT '',   -- fila:<n>, desligou, ...
  segundos   INT         NOT NULL DEFAULT 0,
  origem     VARCHAR(40) NOT NULL DEFAULT '',
  uniqueid   VARCHAR(40) NOT NULL DEFAULT '',
  KEY ix_inicio (inicio),
  KEY ix_canal (canal)
) ENGINE=InnoDB DEFAULT CHARSET=utf8;

-- quem mudou o que pelo painel: filas e ramais do FreePBX
CREATE TABLE IF NOT EXISTS alteracao (
  id       INT           NOT NULL AUTO_INCREMENT PRIMARY KEY,
  ts       DATETIME      NOT NULL,
  usuario  VARCHAR(40)   NOT NULL DEFAULT '',
  ip       VARCHAR(45)   NOT NULL DEFAULT '',
  objeto   VARCHAR(40)   NOT NULL DEFAULT '',
  texto    VARCHAR(1000) NOT NULL DEFAULT '',
  KEY ix_ts (ts)
) ENGINE=InnoDB DEFAULT CHARSET=utf8;
