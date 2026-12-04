#!/bin/sh
# Troca o gatilho do Timarkable: em vez do gancho de suspensão do sistema (que só roda minutos depois
# da tela dormir), um pequeno serviço vigia a tela entrar em descanso e acordar.
# O que faz:
#  1. atualiza sync.sh e instala vigia.sh em /home/root/timarkable;
#  2. tira o gancho de suspensão instalado antes (/usr/lib/systemd/system-sleep/timarkable);
#  3. cria o serviço /etc/systemd/system/timarkable.service (arquivo do sistema) e liga ele;
#  4. atualiza o gancho do Vellum para recriar o serviço depois de atualizações do reMarkable.
DIR=$(dirname "$0")
B=/home/root/timarkable
cp "$DIR/sync.sh" $B/sync.sh && cp "$DIR/vigia.sh" $B/vigia.sh && chmod 755 $B/sync.sh $B/vigia.sh && echo "1. sync.sh e vigia.sh instalados"
rm -f /usr/lib/systemd/system-sleep/timarkable /lib/systemd/system-sleep/timarkable $B/gancho-descanso && echo "2. gancho de suspensão antigo removido"
cat > $B/timarkable.service <<'UNIT'
[Unit]
Description=Timarkable: troca cadernos com o celular quando a tela dorme e acorda
After=xochitl.service

[Service]
ExecStart=/bin/sh /home/root/timarkable/vigia.sh
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
UNIT
cp $B/timarkable.service /etc/systemd/system/timarkable.service
systemctl daemon-reload
systemctl enable --now timarkable.service >/dev/null 2>&1
echo "3. serviço: $(systemctl is-active timarkable.service)"
VH=/home/root/.vellum/hooks/post-os-upgrade
if [ -d $VH ]; then
  printf '#!/bin/sh\n# Timarkable: recria o vigia depois de atualizar o reMarkable\ncp /home/root/timarkable/timarkable.service /etc/systemd/system/timarkable.service\nsystemctl daemon-reload\nsystemctl enable --now timarkable.service\n' > $VH/timarkable
  chmod 755 $VH/timarkable && echo "4. gancho do Vellum atualizado"
fi
