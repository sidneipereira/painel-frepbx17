#!/bin/bash
# Instala (ou atualiza) o Painel de Telefonia num FreePBX 17 (Debian 12).
# Rodar como root, a partir da pasta do repositório:
#
#   sudo DDD_LOCAL=11 ./instalar.sh
#
# Variáveis opcionais (valem só na primeira instalação, quando os .ini ainda não existem):
#   DDD_LOCAL         DDD da central, para classificar chamadas locais/interurbanas (padrão 11)
#   ORIGENS_IGNORAR   números de origem que não contam como chamada, separados por vírgula
#                     (ex.: a linha usada por um monitor de linhas)
#   FUSO              fuso horário do painel (padrão America/Sao_Paulo)
#
# Idempotente: rodar de novo atualiza os arquivos sem perder dados, usuários nem senhas.
set -euo pipefail
cd "$(dirname "$0")"

[ "$(id -u)" -eq 0 ] || { echo "rode como root"; exit 1; }

OPT=/opt/painel-telefonia
WWW=/var/www/html/painel
ETC=/etc/painel-telefonia
DDD_LOCAL=${DDD_LOCAL:-11}
ORIGENS_IGNORAR=${ORIGENS_IGNORAR:-}
FUSO=${FUSO:-America/Sao_Paulo}

my() { mysql "$@"; }   # no FreePBX o root do MariaDB entra pelo socket, sem senha
gera() { head -c 48 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 24; }

command -v asterisk >/dev/null || { echo "Asterisk não encontrado: este painel roda no próprio servidor do FreePBX"; exit 1; }
command -v php >/dev/null || { echo "falta o PHP (o FreePBX já traz)"; exit 1; }
python3 -c 'import MySQLdb' 2>/dev/null || { echo "falta o pacote python3-mysqldb (apt install python3-mysqldb)"; exit 1; }
[[ "$DDD_LOCAL" =~ ^[1-9][0-9]$ ]] || { echo "DDD_LOCAL inválido: $DDD_LOCAL"; exit 1; }

mkdir -p "$OPT/web" "$OPT/estado" "$WWW" "$ETC"

# ---- configuração, banco e usuários do MariaDB (as senhas só são geradas na primeira vez)
if [ ! -f "$ETC/coletor.ini" ]; then
  RW=$(gera); WEB=$(gera); AMI=$(gera)
  cat > "$ETC/coletor.ini" <<EOF
[coletor]
db_usuario=painel_rw
db_senha=$RW
ddd_local=$DDD_LOCAL
; comentários sempre com ponto e vírgula: este arquivo também é lido pelo PHP (usuario.php)
; chamadas anteriores a esta data não entram no histórico
inicio_historico=$(date +%F)
; troncos PJSIP são lidos do cadastro do FreePBX; aqui só entram nomes extras, como um tronco renomeado
troncos=
; números de origem que não contam como chamada, como o de um monitor de linhas
origens_ignorar=$ORIGENS_IGNORAR
EOF
  cat > "$ETC/painel.ini" <<EOF
db_usuario=painel_web
db_senha=$WEB
ami_usuario=painel
ami_senha=$AMI
ami_porta=5038
fuso="$FUSO"
troncos=""
troncos_status=""
troncos_status_ocultar=""
origens_ignorar="$ORIGENS_IGNORAR"
EOF
  my -e "CREATE DATABASE IF NOT EXISTS painel CHARACTER SET utf8;
         CREATE USER IF NOT EXISTS 'painel_rw'@'localhost';
         CREATE USER IF NOT EXISTS 'painel_web'@'localhost';
         ALTER USER 'painel_rw'@'localhost' IDENTIFIED BY '$RW';
         ALTER USER 'painel_web'@'localhost' IDENTIFIED BY '$WEB';"
fi
chown root:root "$ETC/coletor.ini"; chmod 600 "$ETC/coletor.ini"
chown root:asterisk "$ETC/painel.ini"; chmod 640 "$ETC/painel.ini"
chmod 750 "$ETC"; chown root:asterisk "$ETC"

my painel < sql/schema.sql
my -e "GRANT ALL ON painel.* TO 'painel_rw'@'localhost';
       GRANT SELECT ON asteriskcdrdb.cdr TO 'painel_rw'@'localhost';
       GRANT SELECT ON asteriskcdrdb.cel TO 'painel_rw'@'localhost';
       GRANT SELECT ON asterisk.users TO 'painel_rw'@'localhost';
       GRANT SELECT ON asterisk.queues_config TO 'painel_rw'@'localhost';
       GRANT SELECT ON asterisk.queues_details TO 'painel_rw'@'localhost';
       GRANT SELECT ON asterisk.ivr_details TO 'painel_rw'@'localhost';
       GRANT SELECT ON asterisk.ivr_entries TO 'painel_rw'@'localhost';
       GRANT SELECT ON asterisk.trunks TO 'painel_rw'@'localhost';
       GRANT SELECT ON painel.* TO 'painel_web'@'localhost';
       GRANT INSERT ON painel.login_falha TO 'painel_web'@'localhost';
       GRANT INSERT ON painel.escuta TO 'painel_web'@'localhost';
       GRANT INSERT, UPDATE ON painel.config TO 'painel_web'@'localhost';
       GRANT INSERT ON painel.retorno_acao TO 'painel_web'@'localhost';
       GRANT INSERT, UPDATE, DELETE ON painel.usuarios TO 'painel_web'@'localhost';
       GRANT INSERT ON painel.alteracao TO 'painel_web'@'localhost';
       FLUSH PRIVILEGES;"

# ---- usuário do AMI só de consulta, restrito ao próprio servidor
# (manager_custom.conf é do administrador: o FreePBX não o sobrescreve no Apply Config)
if ! grep -q '^\[painel\]' /etc/asterisk/manager_custom.conf 2>/dev/null; then
  AMI=$(grep '^ami_senha=' "$ETC/painel.ini" | cut -d= -f2)
  [ -f /etc/asterisk/manager_custom.conf ] && cp -p /etc/asterisk/manager_custom.conf /etc/asterisk/manager_custom.conf.antes-painel
  cat >> /etc/asterisk/manager_custom.conf <<EOF

[painel]
secret=$AMI
deny=0.0.0.0/0.0.0.0
permit=127.0.0.1/255.255.255.255
read=reporting
write=system,reporting
displayconnects=no
EOF
  chown asterisk:asterisk /etc/asterisk/manager_custom.conf
  asterisk -rx "manager reload" >/dev/null
fi
# "system" é exigido pelo Asterisk para as consultas PJSIPShowEndpoint/PJSIPShowContacts (estado dos troncos).
# O painel só envia consultas, e a senha deste usuário só é lida por root e pelo grupo asterisk.

# ---- arquivos
install -m 644 coletor/coletor.py sql/schema.sql "$OPT/"
install -m 600 cli/usuario.php "$OPT/"
install -m 644 web/lib/lib.php "$OPT/web/"
# ponte com o FreePBX: roda como o usuario do Apache (asterisk), que le /etc/freepbx.conf
install -m 644 web/freepbx.php "$OPT/"
install -m 644 web/public/*.php web/public/*.js web/public/*.css "$WWW/"
# pacote "Ver tela" (TightVNC) que o supervisor baixa pelo painel
python3 -c 'import sys, zipfile, os; z = zipfile.ZipFile(sys.argv[1], "w", zipfile.ZIP_DEFLATED); [z.write(os.path.join("ver-tela", f), f) for f in sorted(os.listdir("ver-tela"))]; z.close()' "$WWW/ver-tela.zip"
chmod 644 "$WWW/ver-tela.zip"
chmod 755 "$OPT" "$OPT/web" "$WWW"
chmod 700 "$OPT/estado"

# ---- cron e rotação do log
cat > /etc/cron.d/painel-telefonia <<'EOF'
# Coletor do painel de telefonia (histórico de chamadas). Remover este arquivo desliga a coleta.
* * * * * root nice -n 15 ionice -c3 /usr/bin/python3 -E -s /opt/painel-telefonia/coletor.py >> /var/log/painel-telefonia.log 2>&1
EOF
chmod 644 /etc/cron.d/painel-telefonia
cat > /etc/logrotate.d/painel-telefonia <<'EOF'
/var/log/painel-telefonia.log {
    weekly
    rotate 4
    compress
    missingok
    notifempty
}
EOF

# ---- primeiro administrador (só quando ainda não há nenhum usuário)
if [ "$(my -N -e 'SELECT COUNT(*) FROM painel.usuarios')" = "0" ]; then
  echo
  echo "Primeiro acesso ao painel (anote: a senha não é mostrada de novo):"
  php "$OPT/usuario.php" criar admin "Administrador" admin
fi

echo
echo "Instalado. Acesse https://<servidor>/painel/"
