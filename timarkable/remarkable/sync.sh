#!/bin/sh
# Timarkable move <-> reMarkable. Chamado pelo sistema ao entrar em descanso ("pre") e ao acordar ("post").
#  pre:  1) reMarkable -> celular: copia para /home/root/timarkable-volta os cadernos compartilhados que mudaram
#           (os que vieram do app e os marcados com "Timarkable" no menu da biblioteca);
#        2) celular -> reMarkable: se chegou caderno novo do app, para a interface, copia para a biblioteca
#           (guardando cópia do que existia em /home/root/timarkable/copias) e marca para religar ao acordar.
#  post: religa a interface com os mods, se ela foi parada no "pre".
# Uso manual (sem esperar o descanso):  sh /home/root/timarkable/sync.sh agora
BASE=/home/root/timarkable
X=/home/root/.local/share/remarkable/xochitl
SRC=/home/root/timarkable-sync
VOLTA=/home/root/timarkable-volta
LOG=$BASE/sync.log
FLAG=$BASE/.religar
mkdir -p "$BASE/compartilhados" "$BASE/enviado" "$BASE/estado" "$BASE/copias" "$VOLTA"
log() { echo "$(date '+%Y-%m-%d %H:%M:%S') $*" >> "$LOG"; }
lm_of() { sed -n 's/.*"lastModified": *"\([0-9]*\)".*/\1/p' "$1" 2>/dev/null | head -n 1; }
mod_of() { sed -n 's/.*"modified": *\([0-9]*\).*/\1/p' "$1" 2>/dev/null | head -n 1; }

exportar() {
  lista=$( { ls "$BASE/estado" 2>/dev/null; grep -l '^1' "$BASE/compartilhados"/* 2>/dev/null | sed 's:.*/::'; } | sort -u)
  for id in $lista; do
    [ -f "$X/$id.metadata" ] && [ -f "$X/$id.content" ] || continue
    if ! grep -q '"fileType": *"notebook"' "$X/$id.content"; then log "pulado (não é caderno): $id"; continue; fi
    grep -q '"deleted": *true' "$X/$id.metadata" && continue
    lm=$(lm_of "$X/$id.metadata")
    [ -n "$lm" ] || continue
    [ "$lm" = "$(cat "$BASE/enviado/$id" 2>/dev/null)" ] && continue
    rm -rf "$VOLTA/$id"
    mkdir -p "$VOLTA/$id"
    cp "$X/$id"/*.rm "$VOLTA/$id/" 2>/dev/null
    cp "$X/$id.content" "$X/$id.metadata" "$VOLTA/"
    printf '{"modified": %s, "origem": "remarkable"}\n' "$lm" > "$VOLTA/$id.timarkable"
    echo "$lm" > "$BASE/enviado/$id"
    log "enviado ao celular: $id"
  done
  # descompartilhados no menu (e que não vieram do app): saem da pasta de volta
  for m in "$BASE/compartilhados"/*; do
    [ -f "$m" ] || continue
    id=${m##*/}
    if [ "$(cat "$m")" != "1" ] && [ ! -e "$BASE/estado/$id" ]; then
      rm -rf "$VOLTA/$id" "$VOLTA/$id.content" "$VOLTA/$id.metadata" "$VOLTA/$id.timarkable" "$BASE/enviado/$id"
    fi
  done
}

pendentes() {
  for m in "$SRC"/*.timarkable; do
    [ -f "$m" ] || continue
    id=$(basename "$m" .timarkable)
    mod=$(mod_of "$m")
    [ -n "$mod" ] || continue
    [ "$mod" = "$(cat "$BASE/estado/$id" 2>/dev/null)" ] && continue
    [ -f "$SRC/$id.content" ] && [ -f "$SRC/$id.metadata" ] && [ -d "$SRC/$id" ] || continue
    echo "$id"
  done
}

parar_interface() {
  systemctl --no-block stop xochitl
  i=0
  while pidof xochitl >/dev/null 2>&1; do
    i=$((i+1)); [ $i -gt 12 ] && return 1
    sleep 1
  done
  return 0
}

importar() {
  for id in $1; do
    if [ -e "$X/$id.content" ]; then
      d="$BASE/copias/$id-$(date +%Y%m%d-%H%M%S)"
      mkdir -p "$d"
      cp -a "$X/$id".* "$d/" 2>/dev/null
      [ -d "$X/$id" ] && cp -a "$X/$id" "$d/"
    fi
    rm -rf "$X/$id" "$X/$id.thumbnails" "$X/$id.pagedata" "$X/$id.highlights" "$X/$id.textconversion"
    mkdir -p "$X/$id"
    cp "$SRC/$id"/*.rm "$X/$id/" 2>/dev/null
    cp "$SRC/$id.content" "$SRC/$id.metadata" "$X/"
    mod_of "$SRC/$id.timarkable" > "$BASE/estado/$id"
    # o que acabou de chegar do celular não volta para ele
    lm_of "$X/$id.metadata" > "$BASE/enviado/$id"
    log "recebido do celular: $id"
  done
}

case "$1" in
  pre)
    exportar
    novos=$(pendentes)
    if [ -n "$novos" ]; then
      if parar_interface; then importar "$novos"; touch "$FLAG"; else log "interface não parou; importação fica para a próxima"; fi
    fi
    ;;
  post)
    if [ -f "$FLAG" ]; then
      rm -f "$FLAG"
      log "religando a interface"
      ( setsid /home/root/xovi/start >> "$LOG" 2>&1 & )
    fi
    ;;
  agora)
    exportar
    novos=$(pendentes)
    if [ -n "$novos" ]; then
      systemctl stop xochitl
      importar "$novos"
      /home/root/xovi/start
    fi
    echo "Pronto. Registro: $LOG"; tail -n 8 "$LOG"
    ;;
  *) echo "uso: sh sync.sh pre|post|agora" ;;
esac
