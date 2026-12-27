#!/usr/bin/env bash
# Roda dentro do simulador (GitHub Actions): usa o app nos dois modos, atualiza por cima e traz as fotos das telas.
P=com.tiago.drcloud
cd "$(dirname "$0")/../android"
A=app/build/outputs/apk
mkdir -p ../telas
N=$(grep -oP 'codigo=\K\d+' ../pc/recursos/versao.properties)
fim() { kill $VIGIA $REGISTRO 2> /dev/null; adb pull /sdcard/Download/telas-drcloud ../telas > /dev/null; adb logcat -d -s DrCloud:V AndroidRuntime:E TestRunner:V chromium:I > ../telas/log.txt; }
falhou() { fim; tail -5 ../telas/log.txt; echo "::error::$1 $(echo "$2" | sed 's/%/%25/g' | tr '\n' '|' | cut -c1-1500)"; exit 1; }
adb logcat -v time DrCloud:V FluxoTest:V AndroidRuntime:E chromium:I *:F > ../telas/ao-vivo.txt 2>&1 &
REGISTRO=$!
# se o simulador cair, para logo e mostra o que acontecia, em vez de esperar por ele para sempre
QUEM=$$
( while sleep 5; do timeout 5 adb get-state 2>&1 | grep -q '^device$' && continue; sleep 10; timeout 5 adb get-state 2>&1 | grep -q '^device$' && continue
  echo "::error::O simulador caiu. $(tail -30 ../telas/ao-vivo.txt | cut -c1-220 | sed 's/%/%25/g' | tr '\n' '|')"; pkill -x emulator; pkill -f qemu-system; pkill -x adb; kill -9 $QUEM; exit; done ) &
VIGIA=$!
adb shell settings put global hide_error_dialogs 1 # aviso do próprio simulador ("Pixel Launcher isn't responding") cobria a tela
adb install -r n0.apk > /dev/null; adb install -r teste.apk > /dev/null
for a in glaux paperleaf mathti; do adb install -r $a.apk > /dev/null; done
for t in $(for i in 1 2 3 4 5 6 7 8; do echo appsUsamANuvem; done); do # DIAGNOSTICO
  for a in com.tiago.leitorpesquisa com.tiago.paperleaf; do adb shell pm clear $a > /dev/null; done
  adb shell pm clear $P > /dev/null
  timeout 420 adb shell am instrument -w -e prefixo $t -e class "$P.FluxoTest#$t" $P.test/androidx.test.runner.AndroidJUnitRunner > r.txt 2>&1
  grep -q '^OK (1 test)' r.txt || { for q in 1 2; do adb exec-out screencap -p > /tmp/q.png; echo "FOTO$q"; base64 -w 3000 /tmp/q.png | sed "s/^/F$q:/"; adb shell uiautomator dump /sdcard/q.xml > /dev/null 2>&1; echo "XML$q $(adb shell cat /sdcard/q.xml | grep -oP 'text="\K[^"]+' | tr '\n' '/' | cut -c1-900)"; sleep 5; done; adb logcat -d | grep -iE 'chromium|cr_|leitorpesquisa|freez|DrCloud' | tail -80 | cut -c1-300 | sed 's/^/LOG:/'; adb exec-out screencap -p > ../telas/$t-fim.png; falhou "$t falhou." "$(cat r.txt; adb logcat -d -s DrCloud:V AndroidRuntime:E chromium:I | tail -25)"; }
  if grep -q 'antigo demais\|AssumptionViolated' r.txt || adb logcat -d -s TestRunner:V | grep -q "assumption failed: $t"; then echo "::warning::$t não rodou neste simulador: WebView antigo demais."; else echo "$t: certo"; fi
done
# atualização: a primeira pede confirmação, a segunda vai sozinha (Android 12 ou mais novo); o servidor tem de voltar sozinho
adb shell appops set $P REQUEST_INSTALL_PACKAGES allow
versao() { adb shell dumpsys package $P | grep -oP -m1 'versionCode=\K\d+'; }
for i in 1 2; do
  adb push n$i.apk /data/local/tmp/n.apk > /dev/null
  adb shell "cat /data/local/tmp/n.apk | run-as $P sh -c 'mkdir -p files; cat > files/n$i.apk'"
  adb shell am instrument -w -e class $P.AtualizaTest -e apk n$i.apk $P.test/androidx.test.runner.AndroidJUnitRunner > r.txt 2>&1 &
  perguntou=nao
  for t in $(seq 1 40); do
    [ "$(versao)" = "$((N + i))" ] && break
    adb shell uiautomator dump /sdcard/t.xml > /dev/null 2>&1
    b=$(adb shell cat /sdcard/t.xml 2> /dev/null | grep -oP 'text="(Update|UPDATE|Install|INSTALL)"[^>]*bounds="\K[^"]+' | head -1)
    if [ -n "$b" ]; then perguntou=sim; adb shell input tap $(echo "$b" | tr '][,' '   ' | awk '{print int(($1+$3)/2), int(($2+$4)/2)}'); fi
    sleep 1
  done
  [ "$(versao)" = "$((N + i))" ] || falhou "A atualização $i não entrou." "$(cat r.txt)"
  voltou=nao
  for t in $(seq 1 30); do adb shell dumpsys activity services $P | grep -q 'isForeground=true' && adb shell "ss -ltn 2>/dev/null || netstat -ltn" | grep -q ':8775' && voltou=sim && break; sleep 1; done
  [ $voltou = sim ] || falhou "Depois da atualização $i, o servidor não voltou sozinho." "$(adb shell dumpsys activity services $P | head -20)"
  echo "atualização $i: versão $(versao), perguntou: $perguntou, servidor voltou sozinho"
done
fim
echo "::notice::Modos usar e servidor, atualização por cima e volta do servidor: certos."
