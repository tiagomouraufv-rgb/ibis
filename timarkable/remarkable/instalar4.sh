#!/bin/sh
# Timarkable: junta tudo numa pasta só do Syncthing.
#  - pasta "Timarkable" (/home/root/timarkable-sync) passa a "Enviar e receber":
#      para-remarkable/  = o que vem do celular      para-celular/ = o que vai para o celular
#  - a pasta "Timarkable (volta)" deixa de existir no Syncthing do reMarkable (os arquivos não são apagados;
#    os antigos de /home/root/timarkable-volta ficam onde estão);
#  - atualiza o sync.sh; os cadernos já recebidos não são recebidos de novo.
# Uso: sh instalar4.sh <ID DO SYNCTHING DO CELULAR>
DEV="$1"
case "$DEV" in
  ???????-???????-???????-???????-???????-???????-???????-???????) ;;
  *) echo "Uso: sh instalar4.sh <ID do Syncthing do celular>"; exit 1 ;;
esac
DIR=$(dirname "$0")
cp "$DIR/sync.sh" /home/root/timarkable/sync.sh && chmod 755 /home/root/timarkable/sync.sh && echo "1. sync.sh atualizado"
S=/home/root/timarkable-sync
mkdir -p $S/para-remarkable $S/para-celular
# o que chegou na raiz pelas versões antigas vai para para-remarkable
for f in $S/*.timarkable $S/*.content $S/*.metadata; do [ -f "$f" ] && mv "$f" $S/para-remarkable/; done
for d in $S/*/; do n=$(basename "$d"); case "$n" in para-remarkable|para-celular|.stfolder) ;; *) mv "$S/$n" $S/para-remarkable/ 2>/dev/null ;; esac; done
# o que já tinha sido enviado volta a ser enviado na nova pasta
rm -f /home/root/timarkable/enviado/*
echo "2. pastas para-remarkable e para-celular prontas"
CURL=/home/root/.vellum/bin/curl; [ -x "$CURL" ] || CURL=curl
CFG=/home/root/.local/state/syncthing/config.xml
KEY=$(sed -n 's:.*<apikey>\(.*\)</apikey>.*:\1:p' $CFG | head -n 1)
api() { $CURL -s -m 20 -o /dev/null -w "%{http_code}" -X $1 -H "X-API-Key: $KEY" -H "Content-Type: application/json" ${3:+--data "$3"} "http://127.0.0.1:8384$2"; }
echo "3. pasta Timarkable (enviar e receber): status $(api PUT /rest/config/folders/timarkable "{\"id\":\"timarkable\",\"label\":\"Timarkable\",\"path\":\"$S\",\"type\":\"sendreceive\",\"devices\":[{\"deviceID\":\"$DEV\"}],\"fsWatcherEnabled\":true,\"rescanIntervalS\":3600}")"
echo "4. pasta Timarkable (volta) retirada: status $(api DELETE /rest/config/folders/timarkable-volta)"
echo "(200 = ok)"
