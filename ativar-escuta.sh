#!/bin/bash
# Liga a escuta de ligações (auditoria) do painel: cria um usuário do AMI que só pode
# originar chamadas e consultar canais, aceito só de 127.0.0.1, e o informa ao painel.
# Rodar como root depois do instalar.sh. Para desligar: ./ativar-escuta.sh --desligar
set -euo pipefail
ETC=/etc/painel-telefonia
CONF=/etc/asterisk/manager_custom.conf
[ "$(id -u)" = 0 ] || { echo "rode como root"; exit 1; }
[ -f "$ETC/painel.ini" ] || { echo "rode o instalar.sh antes"; exit 1; }

tira_ini() { sed -i '/^escuta_ami_usuario=/d; /^escuta_ami_senha=/d' "$ETC/painel.ini"; }
tira_ami() {
  # apaga o bloco [painel-escuta] até a próxima seção
  sed -i '/^\[painel-escuta\]/,/^\[/{/^\[painel-escuta\]/d;/^\[/!d}' "$CONF"
}

if [ "${1:-}" = "--desligar" ]; then
  tira_ini; [ -f "$CONF" ] && tira_ami
  asterisk -rx "manager reload" >/dev/null
  echo "escuta desligada"; exit 0
fi

SENHA=$(head -c 32 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 32)
cp -p "$CONF" "$CONF.antes-escuta-$(date +%Y%m%d-%H%M%S)" 2>/dev/null || true
[ -f "$CONF" ] && tira_ami
cat >> "$CONF" <<EOT

[painel-escuta]
secret=$SENHA
deny=0.0.0.0/0.0.0.0
permit=127.0.0.1/255.255.255.255
read=reporting
write=originate,reporting
displayconnects=no
EOT
chown asterisk:asterisk "$CONF"
tira_ini
printf 'escuta_ami_usuario=painel-escuta\nescuta_ami_senha=%s\n' "$SENHA" >> "$ETC/painel.ini"
asterisk -rx "manager reload" >/dev/null
echo "escuta ligada. Libere para cada supervisor em Usuários > Alterar > Permissões > Escutar ligações."
# "originate": ligar para o ramal do supervisor com o ChanSpy em modo só escuta (opções q e E).
# "reporting": CoreShowChannels e ExtensionState (achar o canal do atendente e o aparelho do supervisor).
