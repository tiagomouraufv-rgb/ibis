#!/bin/sh
# Prepara o reMarkable para receber os cadernos do Timarkable move (celular) pelo Syncthing.
# Uso:  sh instalar.sh <ID DO SYNCTHING DO CELULAR> [nome do celular]
# O que faz:
#  1. cria a pasta /home/root/timarkable-sync (onde chegam os cadernos) e /home/root/timarkable;
#  2. instala o importador em /home/root/timarkable/importar.sh;
#  3. no Syncthing do reMarkable: acrescenta o celular e a pasta "Timarkable" (só recebe, não envia nada ao celular).
#     Não mexe nas outras pastas nem nos outros aparelhos.
DEV="$1"; NOME="${2:-Celular S25}"
case "$DEV" in
  ???????-???????-???????-???????-???????-???????-???????-???????) ;;
  *) echo "Uso: sh instalar.sh <ID do Syncthing do celular>   (formato XXXXXXX-XXXXXXX-...-XXXXXXX)"; exit 1 ;;
esac
DIR=$(dirname "$0")
mkdir -p /home/root/timarkable-sync /home/root/timarkable
cp "$DIR/importar.sh" /home/root/timarkable/importar.sh && chmod 755 /home/root/timarkable/importar.sh
echo "importador instalado: /home/root/timarkable/importar.sh"

CURL=/home/root/.vellum/bin/curl; [ -x "$CURL" ] || CURL=curl
CFG=/home/root/.local/state/syncthing/config.xml
KEY=$(sed -n 's:.*<apikey>\(.*\)</apikey>.*:\1:p' $CFG | head -n 1)
api() { $CURL -s -m 20 -o /dev/null -w "%{http_code}" -X $1 -H "X-API-Key: $KEY" -H "Content-Type: application/json" ${3:+--data "$3"} "http://127.0.0.1:8384$2"; }
echo "celular no Syncthing: status $(api PUT /rest/config/devices/$DEV "{\"deviceID\":\"$DEV\",\"name\":\"$NOME\",\"addresses\":[\"dynamic\"]}")"
echo "pasta Timarkable: status $(api PUT /rest/config/folders/timarkable "{\"id\":\"timarkable\",\"label\":\"Timarkable\",\"path\":\"/home/root/timarkable-sync\",\"type\":\"receiveonly\",\"devices\":[{\"deviceID\":\"$DEV\"}],\"fsWatcherEnabled\":true,\"rescanIntervalS\":3600}")"
echo "(200 = ok)"
