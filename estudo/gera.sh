#!/bin/bash
# Monta os apps de estudo: site (estudo/<app>/), zip do PC e versao.json. Uso: bash estudo/gera.sh PASTA-DOS-ZIPS
set -e
cd "$(dirname "$0")"; Z=$(realpath "${1:-/tmp}")
monta() { # pasta nome porta
  local app=$1 nome=$2 porta=$3 f="fontes/$1" v
  rm -rf "$f/src/comum"; mkdir -p "$f/src/comum"
  cp fontes/comum/{drcloud.js,drcloud.d.ts,nuvem.ts,atualiza.ts,Ajustes.tsx} "$f/src/comum/"
  [ -d "$f/node_modules" ] || (cd "$f" && npm ci --no-audit --no-fund)
  (cd "$f" && npm run -s build)
  v=$(node -p "require('./$f/package.json').version")
  rm -rf "$app"; cp -r "$f/dist" "$app"
  node -e '
    const fs=require("fs"),p=require("path"),c=require("crypto"),[,d,versao]=process.argv,a={};
    (function anda(x){for(const n of fs.readdirSync(p.join(d,x)).sort()){const r=x?x+"/"+n:n;if(fs.statSync(p.join(d,r)).isDirectory())anda(r);else{const b=fs.readFileSync(p.join(d,r));a[r]=[b.length,c.createHash("sha256").update(b).digest("hex")]}}})("");
    fs.writeFileSync(p.join(d,"versao.json"),JSON.stringify({versao,arquivos:a},null,1)+"\n")' "$app" "$v"
  local t; t=$(mktemp -d); mkdir "$t/$app"; cp -r "$app" "$t/$app/app"
  cp fontes/comum/servidor.mjs "$f/README.md" "$t/$app/"
  echo "{ \"nome\": \"$nome\", \"porta\": $porta, \"site\": \"https://tiagomouraufv-rgb.github.io/ibis/estudo/$app/\" }" > "$t/$app/app.json"
  sed "s/NOME/$nome/; s/PORTA/$porta/; s/\$/\r/" fontes/comum/iniciar.bat > "$t/$app/iniciar.bat"
  rm -f "$Z/$app-$v.zip"; (cd "$t" && zip -qr "$Z/$app-$v.zip" "$app"); rm -rf "$t"
  echo "$nome $v: $Z/$app-$v.zip"
}
monta docente-federal "Docente Federal" 4173 & a=$!
monta residencia-fm "Residencia FM" 4174 & b=$!
wait $a; wait $b
