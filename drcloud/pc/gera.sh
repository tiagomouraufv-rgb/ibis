#!/usr/bin/env bash
# Compila o programa do PC (e os testes) e, no Windows, gera o instalador.
# Uso: pc/gera.sh SAIDA [msi]
set -euo pipefail
cd "$(dirname "$0")/.."
S=$1; rm -rf "$S/classes" "$S/testes" "$S/entrada"; mkdir -p "$S/libs" "$S/testlibs" "$S/classes" "$S/testes" "$S/entrada"
pega() { # pasta caminho sha256
  local f="$S/$1/$(basename "$2")"
  [ -f "$f" ] || for h in repo1.maven.org maven-central.storage-download.googleapis.com repo.maven.apache.org; do curl -fsSL --retry 3 --retry-delay 4 "https://$h/maven2/$2" -o "$f" && break; done
  echo "$3 *$f" | sha256sum -c --quiet -
}
pega libs com/google/zxing/core/3.4.1/core-3.4.1.jar acfa30338c26267b6cab665509c2251bb96e8350bfcad89d59b949ba77011f8d
pega libs net/java/dev/jna/jna/5.17.0/jna-5.17.0.jar b3a9408e7c51e08ef0e3bfcc08f443f6ec0f6191ba8cd7c18d53d2b22e5bdbc0
pega libs net/java/dev/jna/jna-platform/5.17.0/jna-platform-5.17.0.jar b7e3d46c87bad2eb409b0e704916bcd81206168e357312dfddd0e253679cd9e0
pega testlibs junit/junit/4.13.2/junit-4.13.2.jar 8e495b634469d64fb8acfa3495a065cbacc8a0fff55ce1e31007be4c16dc57d3
pega testlibs org/hamcrest/hamcrest-core/1.3/hamcrest-core-1.3.jar 66fdef91e9739348df7a096aa384a5685f4e875584cce89386a7a47251c4d8e9
P=':'; case "$(uname)" in MINGW*|MSYS*) P=';';; esac
CP=$(ls "$S"/libs/*.jar | tr '\n' "$P")
find nucleo/src pc/src -name '*.java' > "$S/fontes.txt"
javac -encoding UTF-8 -nowarn --release 17 -d "$S/classes" -cp "$CP" @"$S/fontes.txt"
cp pc/recursos/versao.properties "$S/classes/"; cp -r web "$S/classes/web"
[ -z "${DRCLOUD_VERSAO:-}" ] || printf 'nome=%s\ncodigo=%s\n' "$DRCLOUD_VERSAO" "$DRCLOUD_CODIGO" > "$S/classes/versao.properties"
find nucleo/test -name '*.java' > "$S/fontes.txt"
javac -encoding UTF-8 -nowarn --release 17 -d "$S/testes" -cp "$S/classes$P$CP$(ls "$S"/testlibs/*.jar | tr '\n' "$P")" @"$S/fontes.txt"
[ "${2:-}" = msi ] || exit 0
jar --create --file "$S/entrada/drcloud.jar" --main-class com.tiago.drcloud.pc.Principal -C "$S/classes" .
cp "$S"/libs/*.jar "$S/entrada/"
V=$(grep -oP 'nome=\K.*' "$S/classes/versao.properties" | tr -d '\r')
# o upgrade-uuid nunca muda: é ele que faz a versão nova entrar no lugar da antiga
jpackage --type msi --name "Dr Cloud" --app-version "$V" --vendor "Dr Cloud" --description "Dr Cloud" --icon pc/drcloud.ico \
  --input "$S/entrada" --main-jar drcloud.jar --main-class com.tiago.drcloud.pc.Principal \
  --add-modules java.base,java.desktop,java.logging,jdk.crypto.ec,jdk.unsupported \
  --win-per-user-install --win-menu --win-shortcut --win-upgrade-uuid 6d0f3a58-0c1e-4c53-9b0e-7f2a51f4d8c1 --dest "$S/msi"
