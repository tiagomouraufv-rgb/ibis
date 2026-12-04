#!/bin/sh
# SÓ LEITURA: por que a troca não rodou ao entrar em descanso?
B=/home/root/timarkable
echo "== arquivos do Timarkable"; ls -la $B $B/compartilhados 2>&1 | head -n 30
echo "== marcadores (1 = compartilhado)"; for f in $B/compartilhados/*; do [ -f "$f" ] && echo "${f##*/}: $(cat "$f")"; done
echo "== gancho de descanso"; ls -la /usr/lib/systemd/system-sleep/ /lib/systemd/system-sleep/ 2>&1
echo "== como o reMarkable dormiu (últimas entradas)"
journalctl -b --no-pager 2>/dev/null | grep -i -E "suspend|sleep|PM: |resume" | tail -n 25
echo "== serviços de descanso"; systemctl list-units --all --no-pager 2>/dev/null | grep -i -E "sleep|suspend" | head
echo "== mod Timarkable carregado?"; journalctl -u xochitl -b --no-pager 2>/dev/null | grep -i -E "rm2Timarkable|tmk" | tail -n 5
echo "== fim"
