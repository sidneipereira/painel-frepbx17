#!/bin/bash
# Remove o Painel de Telefonia do servidor (rodar como root).
#
#   sudo ./desinstalar.sh                 # remove arquivos, cron e usuário do AMI; mantém o banco "painel"
#   sudo ./desinstalar.sh --apagar-banco  # também apaga o banco "painel" e os usuários do MariaDB
#
# Nada do FreePBX é alterado além da seção [painel] do manager_custom.conf, criada pelo instalador.
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo "rode como root"; exit 1; }

rm -f /etc/cron.d/painel-telefonia /etc/logrotate.d/painel-telefonia
rm -rf /var/www/html/painel /opt/painel-telefonia
rm -f /var/tmp/painel-telefonia-live.json /var/tmp/painel-telefonia-live.json.lock

M=/etc/asterisk/manager_custom.conf
if grep -q '^\[painel\]' "$M" 2>/dev/null; then
  cp -p "$M" "$M.antes-desinstalar-painel"
  # apaga da linha [painel] até a próxima seção (e a linha em branco que o instalador deixou antes)
  awk 'BEGIN{p=1} /^\[painel\]/{p=0; next} /^\[/{p=1} p' "$M" | sed -e :a -e '/^\n*$/{$d;N;ba' -e '}' > "$M.tmp"
  cat "$M.tmp" > "$M"; rm -f "$M.tmp"
  asterisk -rx "manager reload" >/dev/null || true
fi

if [ "${1:-}" = "--apagar-banco" ]; then
  mysql -e "DROP DATABASE IF EXISTS painel;
            DROP USER IF EXISTS 'painel_rw'@'localhost';
            DROP USER IF EXISTS 'painel_web'@'localhost';"
  rm -rf /etc/painel-telefonia
  echo "removido, inclusive o banco e a configuração"
else
  echo "removido; o banco 'painel' e /etc/painel-telefonia foram mantidos (use --apagar-banco para apagar)"
fi
