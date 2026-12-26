#!/usr/bin/env bash
# Testes do núcleo, 4 processos ao mesmo tempo. Uso: testes/nucleo.sh SAIDA (a mesma pasta do pc/gera.sh)
export LC_ALL=C.UTF-8 # nomes de arquivo com acento
cd "$(dirname "$0")/.."; S=$1; T=com.tiago.drcloud.nucleo.NuvemTest
P=':'; case "$(uname)" in MINGW*|MSYS*) P=';';; esac
CP="$S/classes$P$S/testes$P$(ls "$S"/libs/*.jar "$S"/testlibs/*.jar | tr '\n' "$P")"
javac -encoding UTF-8 -d "$S/testes" -cp "$CP" testes/UmTeste.java || exit 1
grep -oP '@Test public void \K\w+' nucleo/test/com/tiago/drcloud/nucleo/NuvemTest.java | xargs -P 4 -I{} java -cp "$CP" UmTeste "$T#{}"
