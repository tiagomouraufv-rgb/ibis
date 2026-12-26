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
# Leitor de Pesquisa: mesma pasta do Syncthing das notas; um "pacote" de texto por caderno
#   app-nb-<id>.json (Leitor -> reMarkable) e leitor-nb-<id>.json (reMarkable -> Leitor)
#   vão para o Glaux (antigo Leitor) os cadernos com a etiqueta "Leitor" (Biblioteca), "Curso" ou "Pessoal"
#   e os que vieram de lá. A etiqueta pode ter # na frente e ser escrita com maiúsculas ou minúsculas.
#   estado/   = versão do Glaux que está aqui     enviado/ = última versão mandada     etiquetas/ = etiquetas mandadas
LS=/home/root/leitor-sync
LB=$BASE/leitor
mkdir -p "$LB/estado" "$LB/enviado" "$LB/etiquetas"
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

# ---------- Leitor ----------
temb64() { command -v base64 >/dev/null 2>&1; }

# etiquetas do caderno inteiro (não as das páginas) que mandam para o Glaux
etiquetas_de() {
  sed -n '/"tags": *\[/,/\]/p' "$1" 2>/dev/null | grep -oiE '"name": *"#?(leitor|curso|pessoal)"' | sed 's/.*"#\{0,1\}\([^"#]*\)"$/\1/' | tr 'A-Z\n' 'a-z '
}

exportar_leitor() {
  [ -d "$LS" ] || return 0
  temb64 || { log "Leitor: falta o comando base64"; return 0; }
  lista=$( { ls "$LB/estado" 2>/dev/null
             grep -ilE '"name": *"#?leitor"' "$X"/*.content 2>/dev/null | sed 's:.*/::; s:\.content$::'
             grep -ilE '"name": *"#?(curso|pessoal)"' "$X"/*.content 2>/dev/null | while read -r c; do
               [ -n "$(etiquetas_de "$c")" ] && echo "$c" | sed 's:.*/::; s:\.content$::'
             done
           } | sort -u)
  for id in $lista; do
    [ -f "$X/$id.metadata" ] && [ -f "$X/$id.content" ] || continue
    grep -q '"type": *"CollectionType"' "$X/$id.metadata" && continue
    grep -q '"fileType": *"notebook"' "$X/$id.content" || continue
    grep -q '"deleted": *true' "$X/$id.metadata" && continue
    lm=$(lm_of "$X/$id.metadata")
    [ -n "$lm" ] || continue
    et=$(etiquetas_de "$X/$id.content")
    if [ "$lm" = "$(cat "$LB/enviado/$id" 2>/dev/null)" ]; then
      # mesma versão: só manda de novo se a etiqueta mudou
      [ -f "$LB/etiquetas/$id" ] && [ "$et" = "$(cat "$LB/etiquetas/$id")" ] && continue
    fi
    base=$(cat "$LB/estado/$id" 2>/dev/null); [ -n "$base" ] || base=0
    tmp="$LS/.syncthing.leitor-nb-$id.json.tmp"
    {
      printf '{"app":"rm2","kind":"rm-notebook","v":1,"id":"%s","modified":%s,"base":%s,"origem":"remarkable","files":[\n' "$id" "$lm" "$base"
      sep=''
      for f in "$X/$id.content" "$X/$id.metadata" "$X/$id"/*.rm "$X/$id"/*/*.png; do
        [ -f "$f" ] || continue
        printf '%s["%s","' "$sep" "${f#$X/}"
        base64 "$f" | tr -d '\n'
        printf '"]\n'
        sep=','
      done
      printf ']}\n'
    } > "$tmp" && mv "$tmp" "$LS/leitor-nb-$id.json"
    echo "$lm" > "$LB/enviado/$id"
    echo "$et" > "$LB/etiquetas/$id"
    log "enviado ao Leitor: $id"
  done
}

pendentes_leitor() {
  [ -d "$LS" ] || return 0
  for f in "$LS"/app-nb-*.json; do
    [ -f "$f" ] || continue
    id=${f##*/app-nb-}; id=${id%.json}
    case "$id" in *[!0-9a-f-]*|'') continue ;; esac
    mod=$(sed -n '1s/.*"modified": *\([0-9]*\).*/\1/p' "$f")
    [ -n "$mod" ] || continue
    [ "$mod" = "$(cat "$LB/estado/$id" 2>/dev/null)" ] && continue
    grep -q '^\]}' "$f" || continue          # ainda chegando pelo Syncthing
    # escrito aqui depois da última troca e o Glaux ainda não juntou: espera a versão que já traz as duas partes
    recv=$(sed -n '1s/.*"recv": *\([0-9]*\).*/\1/p' "$f")
    env=$(cat "$LB/enviado/$id" 2>/dev/null); est=$(cat "$LB/estado/$id" 2>/dev/null)
    if [ -n "$recv" ] && [ -n "$env" ] && [ "$env" != "$est" ] && [ "$env" != "$recv" ]; then log "esperando o Glaux juntar: $id"; continue; fi
    echo "$id"
  done
}

importar_leitor() {
  temb64 || { log "Leitor: falta o comando base64"; return 0; }
  for id in $1; do
    f="$LS/app-nb-$id.json"
    if [ -e "$X/$id.content" ]; then
      d="$BASE/copias/$id-$(date +%Y%m%d-%H%M%S)"
      mkdir -p "$d"
      cp -a "$X/$id".* "$d/" 2>/dev/null
      [ -d "$X/$id" ] && cp -a "$X/$id" "$d/"
    fi
    # o caderno continua na pasta e nos favoritos em que estava no reMarkable
    pasta=$(sed -n 's/.*"parent": *"\([0-9a-z-]*\)".*/\1/p' "$X/$id.metadata" 2>/dev/null | head -n 1)
    fav=$(sed -n 's/.*"pinned": *\(true\).*/\1/p' "$X/$id.metadata" 2>/dev/null | head -n 1)
    rm -rf "$X/$id" "$X/$id.thumbnails" "$X/$id.pagedata" "$X/$id.highlights" "$X/$id.textconversion"
    mkdir -p "$X/$id"
    sed -n 's/^,\{0,1\}\["\([^"]*\)","\([^"]*\)"\]$/\1 \2/p' "$f" | while read -r path b64; do
      case "$path" in *..*|/*) continue ;; esac
      case "$path" in "$id".content|"$id".metadata|"$id"/*) ;; *) continue ;; esac
      case "$path" in */*) mkdir -p "$X/${path%/*}" ;; esac
      echo "$b64" | base64 -d > "$X/$path"
    done
    [ -n "$pasta" ] && sed -i "s/\"parent\": *\"\"/\"parent\": \"$pasta\"/" "$X/$id.metadata"
    [ -n "$fav" ] && sed -i 's/"pinned": *false/"pinned": true/' "$X/$id.metadata"
    sed -n '1s/.*"modified": *\([0-9]*\).*/\1/p' "$f" > "$LB/estado/$id"
    etiquetas_de "$X/$id.content" > "$LB/etiquetas/$id"
    lm_of "$X/$id.metadata" > "$LB/enviado/$id"
    log "recebido do Leitor: $id"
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
    exportar_leitor
    ;;
  post)
    # tela acordou: se chegou caderno do app, para a interface, copia e religa (alguns segundos)
    log "tela acordou"
    novos=$(pendentes)
    doleitor=$(pendentes_leitor)
    if [ -n "$novos$doleitor" ]; then
      log "recebendo ao acordar"
      systemctl stop xochitl
      [ -n "$novos" ] && importar "$novos"
      [ -n "$doleitor" ] && importar_leitor "$doleitor"
      /home/root/xovi/start >> "$LOG" 2>&1
    fi
    ;;
  agora)
    exportar
    exportar_leitor
    novos=$(pendentes)
    doleitor=$(pendentes_leitor)
    if [ -n "$novos$doleitor" ]; then
      systemctl stop xochitl
      [ -n "$novos" ] && importar "$novos"
      [ -n "$doleitor" ] && importar_leitor "$doleitor"
      /home/root/xovi/start
    fi
    echo "Pronto. Registro: $LOG"; tail -n 8 "$LOG" 2>/dev/null
    ;;
  *) echo "uso: sh sync.sh pre|post|agora" ;;
esac
