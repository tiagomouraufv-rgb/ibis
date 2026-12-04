#!/bin/sh
# Vigia do Timarkable: acompanha o registro da interface do reMarkable e chama o sync.sh
#  - quando a tela entra em descanso ("Normal to DeepSleep")  -> sync.sh pre  (manda ao celular)
#  - quando a tela acorda          ("DeepSleep to Normal")    -> sync.sh post (recebe do celular)
# Só lê o registro; quem copia arquivos é o sync.sh.
S=/home/root/timarkable/sync.sh
journalctl -f -n 0 -u xochitl -o cat 2>/dev/null | while read -r l; do
  case "$l" in
    *"from Normal to DeepSleep"*) sh "$S" pre ;;
    *"from DeepSleep to Normal"*) sh "$S" post ;;
  esac
done
