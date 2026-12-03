#!/bin/sh
# Timarkable move -> reMarkable: copia para a biblioteca do reMarkable os cadernos que chegaram do
# celular pelo Syncthing (pasta /home/root/timarkable-sync) e reinicia a interface (com os mods).
# - Só copia cadernos novos ou que mudaram desde a última vez.
# - Antes de substituir um caderno que já existe no reMarkable, guarda uma cópia em /home/root/timarkable/copias.
SRC=/home/root/timarkable-sync
X=/home/root/.local/share/remarkable/xochitl
BASE=/home/root/timarkable
EST=$BASE/estado
BK=$BASE/copias
LOG=$BASE/importar.log
mkdir -p "$EST" "$BK"

novos=""
for m in "$SRC"/*.timarkable; do
  [ -f "$m" ] || continue
  id=$(basename "$m" .timarkable)
  mod=$(sed -n 's/.*"modified": *\([0-9]*\).*/\1/p' "$m" | head -n 1)
  [ -n "$mod" ] || continue
  [ "$mod" = "$(cat "$EST/$id" 2>/dev/null)" ] && continue
  [ -f "$SRC/$id.content" ] && [ -f "$SRC/$id.metadata" ] && [ -d "$SRC/$id" ] || continue
  novos="$novos $id"
done

if [ -z "$novos" ]; then echo "Nenhum caderno novo do celular."; exit 0; fi

echo "Parando a interface do reMarkable para copiar..."
systemctl stop xochitl
for id in $novos; do
  nome=$(sed -n 's/.*"name": *"\(.*\)".*/\1/p' "$SRC/$id.timarkable" | head -n 1)
  if [ -e "$X/$id.content" ]; then
    d="$BK/$id-$(date +%Y%m%d-%H%M%S)"
    mkdir -p "$d"
    cp -a "$X/$id".* "$d/" 2>/dev/null
    [ -d "$X/$id" ] && cp -a "$X/$id" "$d/"
    echo "  copia de seguranca: $d"
  fi
  rm -rf "$X/$id" "$X/$id.thumbnails" "$X/$id.pagedata" "$X/$id.highlights" "$X/$id.textconversion"
  mkdir -p "$X/$id"
  cp "$SRC/$id"/*.rm "$X/$id/" 2>/dev/null
  cp "$SRC/$id.content" "$SRC/$id.metadata" "$X/"
  sed -n 's/.*"modified": *\([0-9]*\).*/\1/p' "$SRC/$id.timarkable" | head -n 1 > "$EST/$id"
  echo "  importado: $nome ($id)"
  echo "$(date) importado $nome ($id)" >> "$LOG"
done
echo "Religando a interface com os mods..."
/home/root/xovi/start
