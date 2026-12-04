#!/bin/sh
# SÓ LEITURA (e roda uma troca de teste "pre", que só copia cadernos compartilhados para para-celular)
X=/home/root/.local/share/remarkable/xochitl
echo "== serviço vigia: $(systemctl is-active timarkable)"
echo "== registro do vigia"; journalctl -u timarkable -n 15 --no-pager 2>&1 | tail -n 15
echo "== eventos de tela recentes"; journalctl -u xochitl -n 2000 --no-pager | grep -E "to DeepSleep|to Normal" | tail -n 4
echo "== cadernos com a etiqueta Timarkable"; grep -il timarkable $X/*.content 2>/dev/null | head -n 5
echo "== como a etiqueta foi gravada"
f=$(grep -il timarkable $X/*.content 2>/dev/null | head -n 1)
[ -n "$f" ] && grep -i -B2 -A2 timarkable "$f" | head -n 12
echo "== pastas"; ls -la /home/root/timarkable-sync /home/root/timarkable-sync/para-celular /home/root/timarkable-sync/para-remarkable 2>&1 | head -n 30
echo "== troca de teste (pre)"; sh /home/root/timarkable/sync.sh pre; tail -n 5 /home/root/timarkable/sync.log 2>&1
echo "== fim"
