#!/bin/sh
# Timarkable: ida e volta automática (ao entrar em descanso) + item "Timarkable" no menu da biblioteca.
# Uso:  sh instalar2.sh <ID DO SYNCTHING DO CELULAR>
# O que faz:
#  1. copia sync.sh para /home/root/timarkable e cria as pastas (compartilhados, enviado, copias);
#  2. cria /home/root/timarkable-volta e, no Syncthing do reMarkable, a pasta "Timarkable (volta)"
#     que SÓ ENVIA ao celular (não mexe nas outras pastas);
#  3. instala o gancho de descanso do sistema (/usr/lib/systemd/system-sleep/timarkable) — arquivo do sistema:
#     ele só chama o sync.sh com "pre" (ao dormir) ou "post" (ao acordar);
#  4. deixa um gancho do Vellum que reinstala o item 3 depois de atualizações do reMarkable;
#  5. instala o mod rm2Timarkable.qmd (item "Timarkable" no menu ⋮ ao selecionar cadernos) e religa a interface.
DEV="$1"
case "$DEV" in
  ???????-???????-???????-???????-???????-???????-???????-???????) ;;
  *) echo "Uso: sh instalar2.sh <ID do Syncthing do celular>"; exit 1 ;;
esac
DIR=$(dirname "$0")
B=/home/root/timarkable
mkdir -p $B/compartilhados $B/enviado $B/estado $B/copias /home/root/timarkable-volta
cp "$DIR/sync.sh" $B/sync.sh && chmod 755 $B/sync.sh && echo "1. sync.sh instalado"

CURL=/home/root/.vellum/bin/curl; [ -x "$CURL" ] || CURL=curl
CFG=/home/root/.local/state/syncthing/config.xml
KEY=$(sed -n 's:.*<apikey>\(.*\)</apikey>.*:\1:p' $CFG | head -n 1)
api() { $CURL -s -m 20 -o /dev/null -w "%{http_code}" -X $1 -H "X-API-Key: $KEY" -H "Content-Type: application/json" ${3:+--data "$3"} "http://127.0.0.1:8384$2"; }
echo "2. pasta Timarkable (volta): status $(api PUT /rest/config/folders/timarkable-volta "{\"id\":\"timarkable-volta\",\"label\":\"Timarkable (volta)\",\"path\":\"/home/root/timarkable-volta\",\"type\":\"sendonly\",\"devices\":[{\"deviceID\":\"$DEV\"}],\"fsWatcherEnabled\":true,\"rescanIntervalS\":3600}") (200 = ok)"

H=/usr/lib/systemd/system-sleep
[ -d $H ] || mkdir -p $H
printf '#!/bin/sh\n# Timarkable: sincroniza ao dormir/acordar\n[ -x /home/root/timarkable/sync.sh ] && sh /home/root/timarkable/sync.sh "$1"\nexit 0\n' > $H/timarkable
chmod 755 $H/timarkable && echo "3. gancho de descanso instalado em $H/timarkable"
cp $H/timarkable $B/gancho-descanso

VH=/home/root/.vellum/hooks/post-os-upgrade
if [ -d $VH ]; then
  printf '#!/bin/sh\n# Timarkable: recoloca o gancho de descanso depois de atualizar o reMarkable\nmkdir -p /usr/lib/systemd/system-sleep\ncp /home/root/timarkable/gancho-descanso /usr/lib/systemd/system-sleep/timarkable\nchmod 755 /usr/lib/systemd/system-sleep/timarkable\n' > $VH/timarkable
  chmod 755 $VH/timarkable && echo "4. gancho do Vellum criado"
fi

Q=/home/root/xovi/exthome/qt-resource-rebuilder
if [ -f "$DIR/rm2Timarkable.qmd" ]; then
  cp "$DIR/rm2Timarkable.qmd" $Q/ && echo "5. mod rm2Timarkable instalado; religando a interface..."
  /home/root/xovi/start
fi
