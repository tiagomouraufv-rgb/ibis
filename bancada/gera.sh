#!/bin/bash
# Monta o zip da Bancada TeX e o versao.json do botão de atualização. Uso: bash bancada/gera.sh
set -e
cd "$(dirname "$0")"
v=$(sed -n 's/^VERSAO = "\(.*\)"/\1/p' programa/bancada.py); t=$(mktemp -d)
cp -r programa "$t/bancada-tex"; find "$t" -name __pycache__ -prune -exec rm -r {} +
rm -f bancada-tex-*.zip; z="$PWD/bancada-tex-$v.zip"; (cd "$t" && zip -qrX "$z" bancada-tex); rm -rf "$t"
echo "{\"versao\": \"$v\", \"zip\": \"bancada-tex-$v.zip\", \"tam\": $(stat -c %s "$z"), \"sha256\": \"$(sha256sum "$z" | cut -d' ' -f1)\"}" > versao.json
cat versao.json
