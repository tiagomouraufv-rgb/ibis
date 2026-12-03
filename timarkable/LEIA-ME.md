# Timarkable move

Caderno no estilo reMarkable para o Galaxy S25 Ultra (S Pen). App separado do Leitor.

- Etapa 1 (esta): escrever no celular — canetas do reMarkable (esferográfica, fineliner, marcador, lápis,
  marca-texto, caligrafia), 3 espessuras, cores, borracha (também com o botão da S Pen), desfazer/refazer,
  modelos de página, várias páginas, ampliar com pinça. O dedo não risca.
- As coordenadas são guardadas nas medidas da página do reMarkable (1404 x 1872), prontas para a etapa 2
  (gravar no formato .rm do reMarkable e levar pelo Syncthing).

- Etapa 2: gravar no formato do reMarkable (.rm versão 6, conferido com a biblioteca aberta rmscene:
  o arquivo gerado é lido e regravado por ela byte a byte igual) e levar pelo Syncthing:
  o celular grava em /sdcard/Timarkable; o reMarkable recebe em /home/root/timarkable-sync e o script
  remarkable/importar.sh copia para a biblioteca (guarda cópia antes de substituir) e reinicia a interface.
  Instalação no reMarkable: remarkable/instalar.sh <ID do Syncthing do celular>.

O APK é gerado pelo GitHub Actions (.github/workflows/timarkable.yml) e publicado na aba Releases
com a tag `timarkable-vX.Y.Z`.
