# Dr Cloud

Nuvem pessoal em celulares velhos. O conteúdo é cifrado nos aparelhos que usam a nuvem; os celulares servidores não têm a chave.

- `nucleo/`: Java puro, igual no celular e no PC (cifra, lista de aparelhos assinada, servidor, cliente, telas locais).
- `web/`: as telas. `android/`: o app. `pc/`: o programa do Windows.
- `testes/`: `nucleo.sh` (segurança), `telas.js` (uso pelas telas), `simulado.sh` (Android), `windows.ps1`.
- Versão: `pc/recursos/versao.properties` (`nome` e `codigo`, para os dois) e `novidades.txt`.

Testar: `pc/gera.sh /tmp/s && testes/nucleo.sh /tmp/s && node testes/telas.js /tmp/s` (pede Java 17 e Playwright).
