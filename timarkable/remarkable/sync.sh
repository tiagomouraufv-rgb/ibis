#!/bin/sh
# Timarkable move <-> reMarkable. Chamado pelo vigia (vigia.sh) quando a tela entra em descanso ("pre")
# e quando acorda ("post").
#  pre:  reMarkable -> celular: copia para /home/root/timarkable-sync/para-celular os cadernos compartilhados que mudaram
#        (os que vieram do app e os marcados com "Timarkable" no menu da biblioteca).
#  post: celular -> reMarkable: se chegou caderno novo do app, para a interface, copia para a biblioteca
#        (guardando cópia do que existia em /home/root/timarkable/copias) e religa a interface com os mods.
# Uso manual (sem esperar o descanso):  sh /home/root/timarkable/sync.sh agora
BASE=/home/root/timarkable
X=/home/root/.local/share/remarkable/xochitl
# uma pasta só no Syncthing: o celular escreve em para-remarkable, o reMarkable em para-celular
SRC=/home/root/timarkable-sync/para-remarkable
VOLTA=/home/root/timarkable-sync/para-celular
LOG=$BASE/sync.log
mkdir -p "$BASE/compartilhados" "$BASE/enviado" "$BASE/estado" "$BASE/copias" "$VOLTA"
log() { echo "$(date '+%Y-%m-%d %H:%M:%S') $*" >> "$LOG"; }
lm_of() { sed -n 's/.*"lastModified": *"\([0-9]*\)".*/\1/p' "$1" 2>/dev/null | head -n 1; }
mod_of() { sed -n 's/.*"modified": *\([0-9]*\).*/\1/p' "$1" 2>/dev/null | head -n 1; }

exportar() {
  # compartilhados: os que vieram do app, os marcados pelo mod e os com a ETIQUETA "Timarkable" (tag do próprio reMarkable)
  lista=$( { ls "$BASE/estado" 2>/dev/null
             grep -l '^1' "$BASE/compartilhados"/* 2>/dev/null | sed 's:.*/::'
             grep -il '"name": *"timarkable"' "$X"/*.content 2>/dev/null | sed 's:.*/::; s:\.content$::'
           } | sort -u)
  for id in $lista; do
    [ -f "$X/$id.metadata" ] && [ -f "$X/$id.content" ] || continue
    grep -q '"type": *"CollectionType"' "$X/$id.metadata" && continue
    if ! grep -q '"fileType": *"notebook"' "$X/$id.content"; then log "pulado (não é caderno): $id"; continue; fi
    grep -q '"deleted": *true' "$X/$id.metadata" && continue
    lm=$(lm_of "$X/$id.metadata")
    [ -n "$lm" ] || continue
    [ "$lm" = "$(cat "$BASE/enviado/$id" 2>/dev/null)" ] && continue
    rm -rf "$VOLTA/$id"
    mkdir -p "$VOLTA/$id"
    cp "$X/$id"/*.rm "$VOLTA/$id/" 2>/dev/null
    # figuras (reMarkable 3.28+): ficam numa subpasta por página
    for d in "$X/$id"/*/; do [ -d "$d" ] && cp -r "${d%/}" "$VOLTA/$id/"; done
    cp "$X/$id.content" "$X/$id.metadata" "$VOLTA/"
    printf '{"modified": %s, "origem": "remarkable"}\n' "$lm" > "$VOLTA/$id.timarkable"
    echo "$lm" > "$BASE/enviado/$id"
    log "enviado ao celular: $id"
  done
  # deixaram de ser compartilhados (etiqueta tirada ou desmarcados): saem da pasta para o celular
  for e in "$BASE/enviado"/*; do
    [ -f "$e" ] || continue
    id=${e##*/}
    case " $(echo $lista) " in *" $id "*) continue ;; esac
    rm -rf "$VOLTA/$id" "$VOLTA/$id.content" "$VOLTA/$id.metadata" "$VOLTA/$id.timarkable" "$e"
    log "deixou de ser compartilhado: $id"
  done
}

# recibos para o app de tudo o que já foi importado (versões anteriores do script não gravavam)
recibos() {
  for e in "$BASE/estado"/*; do
    [ -f "$e" ] || continue
    id=${e##*/}
    [ -f "$X/$id.metadata" ] || continue
    grep -q '"type": *"CollectionType"' "$X/$id.metadata" && continue
    [ "$(cat "$e")" = "$(cat "$VOLTA/$id.recebido" 2>/dev/null)" ] || cp "$e" "$VOLTA/$id.recebido"
  done
}

pendentes() {
  for m in "$SRC"/*.timarkable; do
    [ -f "$m" ] || continue
    id=$(basename "$m" .timarkable)
    mod=$(mod_of "$m")
    [ -n "$mod" ] || continue
    [ "$mod" = "$(cat "$BASE/estado/$id" 2>/dev/null)" ] && continue
    [ -f "$SRC/$id.content" ] && [ -f "$SRC/$id.metadata" ] || continue
    if grep -q '"pasta"' "$m"; then echo "0:$id"; continue; fi     # pastas primeiro
    [ -d "$SRC/$id" ] || continue
    echo "1:$id"
  done
}

importar() {
  for item in $(echo "$1" | tr ' ' '\n' | sort); do
    id=${item#*:}
    if [ "${item%%:*}" = "0" ]; then
      # pasta do app: só os arquivos de descrição
      cp "$SRC/$id.content" "$SRC/$id.metadata" "$X/"
      mod_of "$SRC/$id.timarkable" > "$BASE/estado/$id"
      log "pasta do celular: $id"
      continue
    fi
    if [ -e "$X/$id.content" ]; then
      d="$BASE/copias/$id-$(date +%Y%m%d-%H%M%S)"
      mkdir -p "$d"
      cp -a "$X/$id".* "$d/" 2>/dev/null
      [ -d "$X/$id" ] && cp -a "$X/$id" "$d/"
    fi
    rm -rf "$X/$id" "$X/$id.thumbnails" "$X/$id.pagedata" "$X/$id.highlights" "$X/$id.textconversion"
    mkdir -p "$X/$id"
    cp "$SRC/$id"/*.rm "$X/$id/" 2>/dev/null
    for d in "$SRC/$id"/*/; do [ -d "$d" ] && cp -r "${d%/}" "$X/$id/"; done
    cp "$SRC/$id.content" "$SRC/$id.metadata" "$X/"
    mod_of "$SRC/$id.timarkable" > "$BASE/estado/$id"
    # recibo para o app: "esta versão já está no reMarkable"
    mod_of "$SRC/$id.timarkable" > "$VOLTA/$id.recebido"
    # o que acabou de chegar do celular não volta para ele
    lm_of "$X/$id.metadata" > "$BASE/enviado/$id"
    log "recebido do celular: $id"
  done
}

case "$1" in
  pre)
    # tela entrou em descanso: só manda ao celular (rápido, não mexe na interface)
    log "tela dormiu"
    exportar
    recibos
    ;;
  post)
    # tela acordou: se chegou caderno do app, para a interface, copia e religa (alguns segundos)
    log "tela acordou"
    novos=$(pendentes)
    if [ -n "$novos" ]; then
      log "recebendo do celular ao acordar"
      systemctl stop xochitl
      importar "$novos"
      /home/root/xovi/start >> "$LOG" 2>&1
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
    echo "Pronto. Registro: $LOG"; tail -n 8 "$LOG" 2>/dev/null
    ;;
  *) echo "uso: sh sync.sh pre|post|agora" ;;
esac
