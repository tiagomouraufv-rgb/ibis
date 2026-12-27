# Bancada TeX 0.8.0 (Fases 1 a 6 + TiTikz): instalação e uso

A Bancada TeX é um editor de LaTeX que roda **no próprio aparelho**, sem limite de tempo de compilação.
É o **mesmo pacote** para o notebook (Windows) e para o tablet (Android, pelo Termux).

- Os projetos ficam numa pasta **BancadaTeX**:
  - **Windows:** `C:\Users\<seu usuário>\BancadaTeX\projetos`
  - **Tablet:** `Armazenamento interno > BancadaTeX > projetos`
- Para manter os projetos iguais no notebook e no tablet, ligue a **sincronização**, que é opcional: pelo **Dr Cloud** (seção D1) ou pelo **Google Drive** (seção D2), uma vez em cada aparelho.

## Já instalou uma versão anterior? Para atualizar
Os seus projetos ficam na pasta **BancadaTeX** e **não são apagados** na atualização.

**Se você já tem a 0.8.0 ou mais nova:** na tela inicial, role até o fim e toque em **Versão … · Procurar atualização**. Se houver uma nova, toque em **Atualizar agora**. A Bancada TeX baixa, confere o arquivo, troca o programa e abre de novo sozinha. A versão anterior fica na pasta `.antes`, dentro da pasta do programa.

**Se você tem a 0.7.0 ou mais antiga**, faça uma última vez à mão:

**Windows**
1. Feche a janela preta da Bancada TeX, se estiver aberta.
2. Clique com o botão direito em **bancada-tex-0.8.0.zip** e escolha **Extrair tudo…**.
3. No destino, digite `C:\Users\<seu usuário>` (o mesmo lugar da versão anterior) e clique em **Extrair**.
4. Se o Windows perguntar se quer substituir os arquivos, escolha **Substituir os arquivos no destino**.
5. Abra pelo atalho **Bancada TeX** da área de trabalho, como sempre.

**Tablet**
1. Coloque **bancada-tex-0.8.0.zip** na pasta **Download** do tablet.
2. No Termux, se a Bancada TeX estiver rodando, aperte **CTRL** e depois **C**.
3. Digite e dê Enter:
   ```
   unzip -o ~/storage/downloads/bancada-tex-0.8.0.zip -d ~
   ```
4. Digite `bancada` e dê Enter, como sempre.

---

## A. Notebook (Windows)

### Passo 1: instalar o Python (uma vez só, uns 5 minutos)
1. Abra o navegador e entre em **python.org/downloads**.
2. Clique no botão amarelo **Download Python 3.x**.
3. Abra o arquivo baixado.
4. **Importante:** na primeira tela, marque a caixa **"Add python.exe to PATH"**, embaixo.
5. Clique em **Install Now** e espere terminar.
6. Clique em **Close**.

### Passo 2: instalar o TeX Live (uma vez só, de 1 a 3 horas)
O TeX Live é o "motor" que compila o LaTeX. A Bancada TeX usa o TeX Live instalado no computador.
1. Entre em **tug.org/texlive/acquire-netinstall.html**.
2. Clique em **install-tl-windows.exe** para baixar.
3. Abra o arquivo baixado. Se o Windows mostrar "O Windows protegeu o computador", clique em **Mais informações** e depois em **Executar assim mesmo**.
4. Na janela do instalador, deixe tudo como está (instalação completa, cerca de 8 GB) e clique em **Install**.
5. Espere terminar. Pode demorar de 1 a 3 horas, conforme a internet. Deixe o notebook na tomada.
6. Quando aparecer que a instalação terminou, clique em **Close**.
7. **Reinicie o notebook.**

> Se você já tem o MiKTeX instalado, a Bancada TeX também funciona com ele. Ainda assim, o TeX Live é o recomendado.

### Passo 3: instalar a Bancada TeX (2 minutos)
1. Baixe o arquivo **bancada-tex-0.8.0.zip**.
2. Abra a pasta **Downloads**, clique com o botão direito no arquivo e escolha **Extrair tudo…**.
3. No campo do destino, apague o que estiver escrito e digite `C:\Users\<seu usuário>` (por exemplo, `C:\Users\Tiago`). Clique em **Extrair**.
4. Vai aparecer a pasta `C:\Users\<seu usuário>\bancada-tex`. Abra essa pasta.
5. Dê dois cliques em **Criar atalho na area de trabalho.bat**. Uma janela preta abre, avisa "Pronto" e pede para apertar uma tecla. Aperte qualquer tecla.
6. Na área de trabalho agora existe o atalho **Bancada TeX**.

### Passo 4: abrir (todos os dias)
1. Dê dois cliques no atalho **Bancada TeX** da área de trabalho.
2. Abre uma **janela preta**: é o servidor da Bancada TeX. **Deixe essa janela aberta** enquanto usa o app (pode minimizar).
3. O navegador abre sozinho na Bancada TeX (endereço `http://localhost:8765`).
4. Para fechar tudo: feche a aba do navegador e depois a janela preta.

> **Opcional: instalar como aplicativo.** Com a Bancada TeX aberta no Chrome ou no Edge, clique no ícone **Instalar** (um monitor com uma seta, no canto direito da barra de endereço). Ela passa a abrir numa janela própria, sem as abas do navegador. A janela preta continua sendo necessária.

---

## B. Tablet (Android, pelo Termux)

### Passo 1: instalar o Termux (uma vez só)
O Termux da Play Store está desatualizado. Use o do **F-Droid**:
1. No navegador do tablet, entre em **f-droid.org** e toque em **Baixar F-Droid**.
2. Abra o arquivo baixado. Se o Android pedir, permita **"instalar apps desta fonte"** e toque em **Instalar**.
3. Abra o F-Droid, espere ele atualizar a lista, busque **Termux** e toque em **Instalar**.
4. Abra o **Termux**. Aparece uma tela preta com um cursor: é onde você vai digitar os comandos abaixo. Depois de cada comando, toque em **Enter** no teclado.

### Passo 2: preparar o Termux (uma vez só, uns 10 minutos)
1. Digite e dê Enter:
   ```
   termux-setup-storage
   ```
   O Android pede permissão para acessar os arquivos: toque em **Permitir**.
2. Digite e dê Enter (atualiza o Termux). Se ele perguntar algo com `[Y/n]` ou mostrar opções sobre arquivos de configuração, só dê **Enter**:
   ```
   pkg update && pkg upgrade -y
   ```
3. Digite e dê Enter:
   ```
   pkg install -y python unzip wget texlive-installer
   ```

### Passo 3: instalar o TeX Live no tablet (uma vez só, de 1 a 2 horas, cerca de 8 GB)
1. Deixe o tablet **na tomada**. Digite e dê Enter (impede o Android de pausar o Termux):
   ```
   termux-wake-lock
   ```
2. Digite e dê Enter:
   ```
   termux-install-tl
   ```
3. Aparece um menu de texto. Digite a letra **I** e dê **Enter** para começar a instalação completa.
4. Espere terminar. A tela vai rolando com os nomes dos pacotes.
   - Se aparecerem algumas linhas com **"checksums differ"**, não se preocupe: o servidor estava se atualizando naquele momento. O resto instala normalmente. Se algum pacote fizer falta depois, a Bancada TeX vai mostrar o erro "Pacote não instalado".
   - Se a instalação parar com outra mensagem de erro, copie a mensagem (toque longo na tela → Copiar) e me envie.
5. Quando terminar, digite `exit` e dê Enter para fechar o Termux. Depois **abra o Termux de novo**.
6. Para conferir, digite e dê Enter:
   ```
   pdflatex --version
   ```
   Deve aparecer algo como "pdfTeX 3.14…". Se aparecer "command not found", me avise.

### Passo 4: instalar a Bancada TeX no tablet (2 minutos)
1. Coloque o arquivo **bancada-tex-0.8.0.zip** na pasta **Download** do tablet. Pode baixar pelo Google Drive, pelo e-mail, ou copiar por cabo USB.
2. No Termux, digite e dê Enter:
   ```
   unzip -o ~/storage/downloads/bancada-tex-0.8.0.zip -d ~
   ```
3. Digite e dê Enter:
   ```
   bash ~/bancada-tex/instalar-termux.sh
   ```
   No fim, aparece "Pronto! Para abrir a Bancada TeX, digite: bancada".

### Passo 5: abrir (todos os dias)
1. Abra o **Termux**.
2. Digite e dê Enter:
   ```
   bancada
   ```
3. O Chrome abre sozinho na Bancada TeX. Se não abrir, abra o Chrome e digite o endereço `localhost:8765`.
4. **Deixe o Termux aberto em segundo plano.** Ele mostra uma notificação enquanto o servidor estiver ligado. Você pode trocar de app normalmente.
5. Para fechar: volte ao Termux e aperte **CTRL** (na fileira de teclas extras do Termux) e depois **C**.

> **Opcional: ícone na tela inicial.** Com a Bancada TeX aberta no Chrome, toque no menu **⋮** e escolha **Adicionar à tela inicial** (ou **Instalar app**). O Termux com o comando `bancada` continua sendo necessário antes de abrir o ícone.

---

## C. Como usar

### Tela inicial
- **Busca no topo:** procura no nome dos projetos e **dentro de todos os .tex e .bib**. Tocar num resultado abre o arquivo na linha certa.
- **Continuar de onde parou:** abre o último projeto no arquivo e na linha em que você parou.
- **Novo projeto:** modelos de Artigo, APS/AIP (REVTeX), Carta, Livro/tese, Apresentação (beamer), Elsevier e Pôster/banner (A0, com a opção de tamanho exato no topo do arquivo).
- **Projeto em branco:** escolha entre **totalmente em branco** e o **auxiliar de template**. No auxiliar, você marca o que o trabalho vai ter e vê o `main.tex` se montando à direita.
- **Meus modelos:** **Importar modelo (.zip)** recebe o pacote de uma revista (pode arrastar o arquivo até a caixa). No menu **⋯** de qualquer projeto, **Salvar como modelo** transforma o projeto num modelo.
- **Pastas:** crie pastas (Artigos, Tese, Projetos…). No menu **⋯** de cada projeto dá para renomear, mover de pasta, salvar como modelo ou apagar.

### Janela de escrita

| O quê | Como |
|---|---|
| Compilar | botão **▶ Compilar**, ou **Ctrl+Enter**, ou **Ctrl+S** |
| Autocompletar | digite `\` e o começo do comando (`\alp` → α `\alpha`); **Tab** ou **Enter** aceita; **Tab** pula entre os campos de `\frac{}{}` |
| Ambientes | digite `\begin{` e escolha: o bloco inteiro entra pronto, com o `\end` |
| Referências e citações | `\ref{`, `\eqref{` e `\cref{` mostram os seus rótulos; `\cite{` mostra as chaves do `.bib` |
| Prévia da equação | aparece sozinha acima da linha enquanto o cursor está dentro de `$…$` ou de uma equação; dá para desligar em **f(x) ▾** |
| Barra de formatação | **B**, **I**, **U**, cor, x², x₂, listas, seções, equação, por partes, nota de rodapé, `%` e `\begin ▾`. Dentro de uma equação, o **B** vira `\mathbf` e a cor vira `{\color…}` |
| Transformar a seleção | **botão direito** sobre a seleção (no tablet, o botão **✦ Transformar**): vetor, negrito, `\mathcal`, `\mathscr`, Fraktur, chapéu, valor médio, Dirac (`\ket`, `\bra`, `\braket`, `\mel`), cor… |
| Pacotes | quando um recurso precisa de pacote (ex.: `\ket` → `physics`), ele entra sozinho no preâmbulo, antes do `hyperref` |
| Aspas | digitar `"` no texto escreve ` `` ` ou `''` (as aspas certas do LaTeX) |
| Figuras | botão **Figura** na barra de formatação: escolha uma ou várias imagens (vira (a), (b)…), arranjo, largura, posição (`[htbp]`, `[H]`…), legendas e **recorte de cada imagem** (arraste as bordas ou toque em **Cortar margens brancas automaticamente**). A prévia mostra o espaço na página. O arquivo original nunca é alterado: o corte fica só no código (`trim`/`clip`) |
| Tabelas e matrizes | botão **Tabela / matriz**: escolha linhas e colunas, preencha a grade ou **cole direto do Excel/Origin** (Ctrl+V numa célula); alinhamento, cabeçalho, números pela vírgula; matrizes ( ), [ ] e determinante |
| Citação por DOI | no painel **[1]**, cole o DOI e toque em **Adicionar**: a referência completa entra no `.bib` |
| Histórico | ícone do **relógio**: uma versão é guardada sozinha ao compilar (no máximo a cada 10 minutos); **Salvar versão agora** com um nome; **Ver mudanças**, **Restaurar** (tudo ou um arquivo) e **PDF com as diferenças** (latexdiff: o que entrou sublinhado em azul, o que saiu riscado em vermelho) |
| Mais ferramentas | botão **Mais ▾**, no fim da barra de formatação. Cada uma mostra uma **prévia compilada** antes de inserir e acrescenta sozinha os pacotes que faltam |
| Química | **Mais ▾ → Química**. Aba **Estrutura da molécula**: digite o nome em inglês (`caffeine`, `ethanol`, `benzene`), o SMILES ou o CID e toque em **Buscar no PubChem** (precisa de internet); vira código `\chemfig{…}`, que você pode ajustar. Aba **Fórmula ou reação**: escreva `2H2 + O2 -> 2H2O` e vira `\ce{…}` (mhchem) |
| Montagem óptica | **Mais ▾ → Montagem óptica**: monte o caminho do feixe em ordem (laser, lentes, espelhos, divisor de feixe, objetiva, polarizador, filtro, íris, amostra, câmera, anteparo), com a distância e a direção em que o feixe sai de cada um. Espelhos e divisores giram sozinhos. Vira uma figura com `tikz-optics` |
| Gráfico de dados | **Mais ▾ → Gráfico a partir de dados**: escolha um `.csv`/`.dat`/`.txt` do projeto ou toque em **Colar dados do Excel/Origin**. Ele detecta o separador e a vírgula decimal; escolha o eixo x, as curvas, linhas ou pontos, escala log e rótulos. Vira uma figura com `pgfplots` que lê o arquivo (se os dados mudarem, é só compilar de novo) |
| Colar do Word | **Ctrl+Shift+V** (ou **Mais ▾ → Colar texto do Word**): cole o texto e ele sai em LaTeX, com aspas, travessões, `%`, `&`, `_`, °, ±, ², letras gregas e listas com marcadores convertidos |
| Unidades | selecione o texto e use **Mais ▾ → Número com unidade** (ou o menu **Transformar**): `1064 nm` → `\SI{1064}{\nano\meter}`, `25 °C`, `3,2 mW/cm²`… (siunitx; em documentos em português, a vírgula decimal é mantida) |
| Siglas | **Mais ▾ → Siglas**: defina a sigla uma vez (ex.: PO = pinça óptica). No texto, `\ac{PO}` escreve "pinça óptica (PO)" na primeira vez e "PO" depois. Ao digitar `\ac{`, o editor sugere as siglas |
| Contar palavras | botão **Contar palavras** no rodapé: total e por seção (texcount) |
| Referências | ícone **[1]** na barra da esquerda: lista o .bib com busca; tocar insere `\cite{…}` (ou acrescenta a chave, se o cursor já estiver dentro de um `\cite{}`) |
| Rótulos | ícone da **etiqueta**: figuras, tabelas, equações e seções; tocar insere `\ref` (`\eqref` para equações, `\cref` se o projeto usa cleveref); **↗** vai até a definição |
| Paletas | barra da esquerda: **Σ** (matemática), **αβ** (letras gregas) e **lupa** (buscar em todos os arquivos) |
| Dois arquivos lado a lado | botão de dividir (ao lado das abas), ou **⋯** num arquivo → **Abrir no painel da direita** |
| PDF ↔ código | **dois cliques no PDF** levam à linha do código; o botão **⌖ Cursor** mostra no PDF onde está o cursor |
| PDF em outro monitor | **⧉ Nova janela**: ela se atualiza sozinha a cada compilação |
| Erros | o painel de erros mostra a explicação, o botão **Ir para a linha** e o botão **✦ Copiar prompt para a IA** (é só colar no Claude, no Gemini ou no ChatGPT) |
| Figuras | na lista de arquivos, botão **⬆** (ou **⋯** numa pasta → **Enviar arquivos para cá**) |
| Comentar linhas | **Ctrl+/** |
| Mover linha | **Alt+↑** / **Alt+↓** |
| Vários cursores | **Ctrl+clique** |
| Tablet em pé | botões **Código / Ambos / PDF** no alto |

Tudo é **salvo automaticamente** um segundo depois de cada alteração. Arquivos e projetos apagados vão para a pasta `.lixeira`, dentro da pasta BancadaTeX.

---

## D1. Sincronização pelo Dr Cloud (opcional, uns 2 minutos)

Os projetos passam pela sua nuvem, nos seus celulares, sem Google. Faça em cada aparelho:
1. Instale e abra o **Dr Cloud** (0.5.0 ou mais novo) no mesmo aparelho em que a Bancada TeX roda, e entre na sua nuvem.
2. **Só no tablet:** no Dr Cloud, abra **Ajustes** e ligue **Apps do navegador e do Termux**.
3. Abra a Bancada TeX e, no alto, toque em **Sincronização desligada**.
4. Escolha **Dr Cloud**. Aparece um código.
5. Vá ao Dr Cloud, confira se o código é o mesmo e toque em **Permitir**.
6. Volte para a Bancada TeX. O indicador fica verde, com **Sincronizado · Dr Cloud**.

- O Dr Cloud precisa estar aberto no aparelho para sincronizar. Sem ele, a Bancada TeX continua funcionando e envia tudo depois.
- Use o **mesmo caminho nos dois aparelhos**. Para trocar, toque no indicador e escolha outro: vale um de cada vez, e nada é apagado do caminho antigo.
- Os itens **Quando sincroniza**, **Conflito**, **Apagar** e **O que não sincroniza**, no fim da seção D2, valem também para o Dr Cloud.

---

## D2. Sincronização pelo Google Drive (opcional, uma vez só, uns 15 minutos)

A sincronização usa o mesmo projeto do Google Cloud do Leitor de Pesquisa. Você só vai criar **mais um cliente**, do tipo "App para computador". O mesmo cliente serve para o notebook e para o tablet.

### Parte 1: no Google Cloud (pelo notebook)
1. Entre em **console.cloud.google.com** com a sua conta Google.
2. No seletor de projetos, no alto da página, escolha o projeto **Leitor de Pesquisa**.
3. No menu ☰, vá em **APIs e serviços → Biblioteca**, busque **Google Drive API** e confira se aparece **Gerenciar** (quer dizer que já está ativada). Se aparecer **Ativar**, clique nele.
4. No menu ☰, vá em **Google Auth Platform → Clientes** e clique em **+ Criar cliente**.
5. Em **Tipo de aplicativo**, escolha **App para computador**. No nome, escreva `Bancada TeX`. Clique em **Criar**.
6. Aparece uma janela com o **ID do cliente** (termina em `.apps.googleusercontent.com`) e a **Chave secreta do cliente** (começa com `GOCSPX-`). Copie os dois para uma nota (por exemplo, no Google Keep), porque você vai usar no notebook e no tablet.
7. Ainda em **Google Auth Platform**, abra **Público**. Se o status estiver **"Em teste"**, clique em **Publicar app** e confirme. Em modo de teste, o Google desconecta o app a cada 7 dias. Como o app só usa o acesso `drive.file`, não é preciso pedir verificação ao Google.

### Parte 2: na Bancada TeX (repita em cada aparelho)
1. Abra a Bancada TeX.
2. No alto, toque em **Sincronização desligada** e escolha **Google Drive**.
3. Cole o **ID do cliente** e a **Chave secreta do cliente**.
4. Toque em **Entrar com a conta Google e ligar**. Abre uma aba do Google.
5. Escolha a sua conta. Se aparecer **"O Google não verificou este app"**, toque em **Avançado** e depois em **Acessar Bancada TeX**. É o seu próprio app.
6. Toque em **Continuar** para permitir o acesso aos arquivos que a Bancada TeX criar.
7. Aparece **"Pronto!"**. Volte para a aba da Bancada TeX: o indicador no alto fica verde, com **Sincronizado · Google Drive**.

### Como funciona
- Os projetos ficam na pasta **"Bancada TeX (sincronização)"** do seu Google Drive, com as mesmas pastas e projetos. O app só enxerga os arquivos que ele mesmo criou; o resto do seu Drive fica invisível para ele.
- **Quando sincroniza:** sozinho, ao abrir o app, ao abrir e ao fechar um projeto, uns 20 segundos depois de cada alteração e a cada 3 minutos. Para forçar, toque no indicador e depois em **Sincronizar agora**.
- **Arquivo aberto:** se o arquivo que está aberto no editor mudar no outro aparelho, ele é atualizado na tela sozinho.
- **Conflito:** se o mesmo arquivo for editado nos dois aparelhos antes de sincronizar, **as duas versões ficam**: a do outro aparelho aparece como `arquivo (conflito AAAA-MM-DD HHhMM).tex`. Compare, junte o que quiser e apague a cópia.
- **Apagar:** um arquivo apagado num aparelho vai para a pasta `.lixeira` do outro, e para a lixeira do Google Drive.
- **O que não sincroniza:** o PDF compilado (cada aparelho gera o seu ao compilar), os arquivos temporários do LaTeX, o histórico de versões (cada aparelho guarda o seu) e a pasta `.lixeira`.
- **Dica:** antes de trocar de aparelho, olhe se o indicador está verde. Se estiver laranja (**Não sincronizado**), toque nele para ver o motivo, que geralmente é a falta de internet.
- O acesso à sua conta fica guardado só no aparelho, fora da pasta dos projetos. Para desconectar, toque no indicador e escolha **Desligada**.

---

## E. Coedição pelo GitHub (escrever o artigo junto com coautores)

Para escrever o mesmo artigo com outras pessoas, cada uma no seu computador ou tablet. Cada projeto compartilhado fica num **repositório privado** do seu GitHub: só você e as pessoas que você convidar conseguem ver. A Bancada TeX nunca cria repositório público.

- Não é edição ao vivo (como os cursores do Overleaf). Cada pessoa escreve no próprio aparelho, e a Bancada TeX junta as mudanças sozinha: ao abrir o projeto, uns 30 segundos depois de cada alteração, a cada 2 minutos e ao fechar.
- Se duas pessoas mudarem **linhas diferentes** do mesmo arquivo, as mudanças se juntam sozinhas. Se mudarem **a mesma linha**, a Bancada TeX mostra as duas versões lado a lado para você escolher. Nada se perde: toda versão fica guardada no GitHub.
- Não precisa instalar nada além da Bancada TeX (nem o programa Git).
- Projetos não compartilhados continuam só no seu aparelho e na sua sincronização (seções D1 e D2).

### Parte 1: criar a conta e proteger (uma vez só, uns 10 minutos, você e cada coautor)
1. Entre em **github.com/signup** e crie uma conta gratuita. Anote o **nome de usuário** (aparece no canto de cima, à direita, no seu perfil). É esse nome que você passa para quem vai convidar você.
2. Ative a **verificação em duas etapas**: entre em **github.com/settings/security**, toque em **Enable two-factor authentication** e siga as instruções (o jeito mais fácil é com o app **Google Authenticator** ou **Microsoft Authenticator** no celular). Guarde os **códigos de recuperação** que o GitHub mostra no fim.
   - Isso impede que alguém entre na sua conta só com a senha e veja artigos ainda não publicados.

### Parte 2: registrar o app "Bancada TeX" no GitHub (uma vez só, uns 5 minutos, só você)
Isso cria o **Client ID**, um código que serve para entrar no GitHub pela Bancada TeX. Ele não é segredo: você pode mandar o mesmo código para os coautores.
1. Entre em **github.com/settings/developers** (no site: foto do perfil → **Settings** → no fim do menu da esquerda, **Developer settings**).
2. Toque em **OAuth Apps** e depois em **New OAuth App** (ou **Register a new application**).
3. Preencha:
   - **Application name:** `Bancada TeX`
   - **Homepage URL:** `http://localhost:8765`
   - **Authorization callback URL:** `http://localhost:8765/`
4. Toque em **Register application**.
5. Na página que abre, marque a caixa **Enable Device Flow** e toque em **Update application**. **Sem isso, o login não funciona.**
6. Copie o **Client ID** (fica no alto da página; começa com `Ov23li` ou `Iv1.`) para uma nota, por exemplo no Google Keep. **Não** precisa gerar o "client secret".

### Parte 3: entrar na Bancada TeX (uma vez em cada aparelho)
1. Abra um projeto e toque em **Compartilhar**, no alto. (Ou, na tela inicial, em **👥 Abrir projeto compartilhado**.)
2. Cole o **Client ID** e toque em **Entrar com o GitHub**.
3. Aparece um código de 8 letras (ex.: `WDJB-MJHT`). Toque em **Copiar código** e depois em **Abrir github.com/login/device**.
4. Na página do GitHub, cole o código, toque em **Continue** e depois em **Authorize Bancada TeX**. Se o GitHub pedir, digite o código da verificação em duas etapas.
5. Volte para a aba da Bancada TeX: ela percebe o login sozinha em poucos segundos.
6. Confira o **seu nome** (é o que aparece no histórico, por exemplo "Tiago editou metodos.tex") e toque em **Salvar e continuar**. O e-mail que já vem preenchido é um endereço do GitHub que esconde o seu e-mail verdadeiro; pode deixar assim.

> **Outro jeito de entrar (sem a Parte 2):** na mesma janela, abra **Jeito 2 · colar um token de acesso**. Toque no link, faça login, escolha a validade em **Expiration**, confira que **repo** está marcado, toque em **Generate token** no fim da página e copie o código que começa com `ghp_`. Cole na Bancada TeX e toque em **Entrar com o token**. Quando o token vencer, gere outro e cole de novo.

### Parte 4: compartilhar um projeto (você, o dono)
1. Abra o projeto e toque em **Compartilhar**, no alto.
2. Confira o nome do repositório e toque em **Criar repositório privado e enviar**.
3. Na janela **Pessoas com acesso**, digite o **nome de usuário do GitHub** do coautor (não o e-mail) e toque em **Convidar**. Ele recebe um e-mail do GitHub.
4. Mande para o coautor: o **Client ID** (Parte 2, passo 6) e este LEIA-ME.
5. O botão no alto passa a mostrar **● Coedição** (verde). Tocando nele: **Sincronizar agora**, **Pessoas com acesso** (convidar, cancelar convite, remover alguém), **Histórico dos coautores** e **Conta do GitHub**.

### Parte 5: abrir o projeto que foi compartilhado com você (o coautor)
1. Instale a Bancada TeX (seção A no Windows ou B no tablet) e faça as Partes 1 e 3 (use o Client ID que o dono mandou).
2. Na tela inicial, toque em **👥 Abrir projeto compartilhado**.
3. Em **Convites para você**, toque em **Aceitar e baixar**. Confira a pasta e o nome e toque em **Baixar**. O projeto abre sozinho.
   - Não precisa aceitar o convite pelo e-mail; a Bancada TeX aceita por você.

**Os seus outros aparelhos:** se a sincronização (D1 ou D2) estiver ligada, o projeto compartilhado chega sozinho ao tablet e a coedição já funciona lá (basta ter feito a Parte 3 no tablet). Sem ela, use **👥 Abrir projeto compartilhado → Baixar**.

### No dia a dia
- **Conflito:** se o botão do alto ficar vermelho (**Conflito para resolver**), toque nele e em **Resolver conflito em …**. Para cada trecho, toque na versão que fica, ou em **Ficar com as duas**, e depois em **Aplicar escolhas**. Até resolver, aquele arquivo não é enviado. Se preferir, **Resolver à mão no editor**: apague as linhas `<<<<<<<`, `=======` e `>>>>>>>` e a versão que não quer.
- **Figura trocada pelos dois ao mesmo tempo:** fica a sua, e a do coautor aparece como `nome (conflito AAAA-MM-DD HHhMM).png`.
- **Histórico:** ícone do **relógio** → aba **Coautores (GitHub)**: quem mudou, quando e o quê (ex.: "Maria editou metodos.tex (+12 −3)"). **Mudanças** mostra as linhas, com a cor de quem escreveu. **PDF das mudanças** gera o PDF com tudo o que mudou desde aquela versão (latexdiff). **Restaurar** volta os textos para aquela versão; a volta é enviada aos coautores como uma nova mudança, então nada se perde.
- **Comentar para o coautor:** botão direito (ou **✦ Transformar**, ou **Mais ▾**) → **Comentário para o coautor**. Entra `\todo[author=Tiago]{…}` (pacote todonotes), que aparece como um balão na margem do PDF.
- **O que não vai para o GitHub:** o PDF compilado (cada um gera o seu), os arquivos temporários do LaTeX, o histórico deste aparelho, a pasta `.lixeira` e pastas vazias. Arquivos maiores que 50 MB não são aceitos pelo GitHub.
- **Tirar alguém do projeto:** **Pessoas com acesso → Remover**. A pessoa perde o acesso ao repositório (a cópia que já está no aparelho dela continua lá).
- **Apagar o repositório:** só pelo site do GitHub: abra o repositório → **Settings** → no fim da página, **Delete this repository**.

---

## F. TiTikz: desenhar figuras TikZ

O TiTikz é o editor de figuras da Bancada TeX. Você desenha com o dedo, a caneta ou o mouse e o código TikZ é escrito ao lado, ao vivo. Também funciona ao contrário: cole ou edite o código, e o desenho muda.

### Abrir o TiTikz
- **Figura solta** (sem documento): na tela inicial, toque em **△ TiTikz** (no alto).
- **Figura dentro de um documento**:
  1. Abra o projeto e o arquivo `.tex`.
  2. Clique na linha onde a figura vai ficar.
  3. Na barra de formatação, toque em **TiTikz** (ou em **Mais ▾ → TiTikz**).
- **Editar uma figura que já está no documento**:
  1. Clique em qualquer linha dentro do `\begin{tikzpicture} … \end{tikzpicture}` (ou na linha do `\input{figuras/…}`).
  2. Toque em **TiTikz**. O desenho abre com essa figura.
  3. Mude o que quiser e toque em **Atualizar no documento**. O trecho antigo é trocado pelo novo, no mesmo lugar.

### A tela
- **Esquerda:** o desenho. **Direita:** o código. No celular, os botões **Desenho / Código** (no alto) alternam entre os dois.
- Tocar num objeto do desenho **acende as linhas dele no código**. Tocar numa linha do código **seleciona o objeto** no desenho.
- **Mover a vista:** arraste o fundo vazio (ou dois dedos). **Zoom:** pinça com dois dedos, a roda do mouse, ou os botões **− / +**. O botão **⤢** mostra tudo.
- **Malha:** o seletor **malha 0,25** (no canto) escolhe o encaixe. Os pontos também grudam nos pontos de objetos que já existem (pontas, centros, vértices, meio de segmento).
- **Desfazer / refazer:** ↶ ↷ (ou Ctrl+Z / Ctrl+Y). **Apagar:** 🗑 no cartão do objeto (ou a tecla Delete). **Duplicar:** no cartão (ou Ctrl+D). **Setas do teclado:** empurram o objeto selecionado.

### Ferramentas (barra de baixo)
1. Toque na ferramenta. Uma dica preta aparece no alto dizendo o que fazer.
2. **Ponto, Texto:** um toque. O ponto ganha um rótulo automático (A, B, C…).
3. **Segmento, Seta, Retângulo, Círculo, Elipse:** arraste; ou toque no início e depois no fim.
4. **Polilinha / Polígono:** toque em cada vértice. Para terminar, toque em **Concluir** (ou duas vezes no último ponto). No polígono, tocar de novo no primeiro vértice fecha a figura.
5. **Arco:** toque no centro, no início e no fim. **Ângulo:** toque num ponto de um lado, no vértice e num ponto do outro lado (o rótulo α, β… é automático; para ângulo reto, em **Ajustes** marque **ângulo reto**).
6. **Altura:** toque no vértice e depois no lado que serve de base: o TiTikz traça a altura com a marca de ângulo reto.
7. **Mão livre:** desenhe; o traço vira uma curva suave.
8. **Ligação:** toque num texto e depois noutro: aparece uma seta entre eles que acompanha os textos quando você os move.
9. Para voltar a selecionar, toque em **Selecionar** (ou Esc).

### Ajustar um objeto
1. Toque no objeto. Aparece o **cartão** embaixo (cor, Ajustes, Duplicar, Salvar como peça, 🗑).
2. Arraste os **quadradinhos brancos** para mudar pontas, raios e vértices. Nas peças, a bolinha de cima **gira** e o quadradinho azul **muda o tamanho**.
3. Toque em **Ajustes** para: rótulo (com `$…$` para matemática), posição do rótulo, cor, espessura, tracejado, pontas de seta, preenchimento, opacidade, e os parâmetros da peça.

### Peças prontas (botão Peças)
Mais de 90 peças, com busca e categorias:
- **Óptica:** laser, lentes, espelhos, divisor de feixe, placas de onda e polarizador, íris, objetiva, SLM, câmera, detector, fibra, prisma, lamínula, partícula, traçador de raios.
- **Feixes:** feixe gaussiano com w(z), frentes de onda, pinça óptica (F_grad e F_esp), pacote de onda.
- **Polímeros e orbitais:** orbitais s, p, d; híbridos sp, sp², sp³; ligações σ e π; etileno, benzeno; poliacetileno, PPV/MEH-PPV, P3HT; níveis HOMO/LUMO, Jablonski, éxciton, pólaron e bipólaron, bandas, diagrama de OM.
- **Spintrônica e orbitrônica:** spin, precessão, efeito Hall de spin e Hall orbital, multicamadas, MTJ, SOT, Rashba (contornos e dispersão), esfera de Bloch, mágnon, cadeias de spins, momento orbital, níveis com SOC, bicamada Hall.
- **Matemática, Mecânica, Setas e medidas, Circuitos (circuitikz), Feynman.**
- **Montagens prontas:** sistema 4f, Michelson, Mach–Zehnder, pinça óptica.

Como usar: toque na peça e depois no desenho. Peças de duas pontas (mola, resistor, cota, seta de força…) são arrastadas do início ao fim.

### Gráficos de funções (botão Gráfico)
1. Escolha **y = f(x)**, **Paramétrica**, **Polar** ou **Campo vetorial**.
2. Escreva a função do jeito natural: `2x+1`, `sen(x)`, `e^x`, `x²`, `raiz(x)`, `ln(x)`.
3. **Funções especiais:** `J(n,x)`, `Y(n,x)`, `I(n,x)`, `K(n,x)` (Bessel), `Ai(x)`, `Bi(x)` (Airy), `L(p,l,x)` (Laguerre), `H(n,x)` (Hermite), `P(l,x)` (Legendre), `gamma`, `erf`, `sinc`, `jinc`. Ângulos em radianos.
4. **Parâmetros:** escreva-os no campo próprio, por exemplo `w=1; l=2; p=0`, e use as letras na função.
5. **Funções prontas:** o primeiro seletor traz modelos já configurados: perfis de Laguerre–Gauss, Hermite–Gauss, Bessel, disco de Airy, w(z), fase de Gouy, difração, linha lorentziana, progressão vibrônica, oscilador de Lorentz (ε₁ e ε₂), Drude, Fermi–Dirac, Langevin, histerese, bandas de Rashba e outros.
6. Marque **Pintar a área** ou **Segunda curva g(x)** para área sob a curva ou entre duas curvas.
7. Toque em **Colocar no desenho**. Onde a função "explode" (como tan x ou 1/x), o traço é quebrado sozinho.

O TiTikz calcula os pontos e escreve no código, por isso funcionam funções que o TikZ não conhece. Para mudar o gráfico depois, selecione-o e toque em **Ajustes**.

### Mapas de feixes (botão Feixes)
1. Escolha o feixe: Laguerre–Gauss, Hermite–Gauss, Bessel–Gauss, pétalas (ℓ e −ℓ), Airy, vórtice perfeito, gaussiano, ou uma expressão sua f(x, y).
2. Escolha o que mostrar: intensidade, fase ou parte real.
3. Ajuste ℓ, p (ou m, n), o alcance, a resolução, o mapa de cores, e a vista **2D** ou **3D**.
4. Toque em **Colocar no desenho**. O mapa vai para o código como uma superfície do `pgfplots` (o pacote entra sozinho no preâmbulo).
5. **Perfil 1D deste feixe** abre o gráfico do corte radial com os mesmos parâmetros.

### Colar código TikZ (de qualquer lugar, inclusive de uma IA)
1. No painel do código, toque em **Colar TikZ**.
2. Cole o código e toque em **Substituir o desenho** (ou **Acrescentar ao desenho**).
3. O que o TiTikz entende vira desenho editável. O que ele ainda não entende (`\foreach`, decorações mais complexas, macros) **fica guardado intacto** no código e aparece no desenho por uma prévia compilada (precisa do TeX Live no aparelho).

### Prévia real
O botão **Prévia real** compila a figura com o LaTeX de verdade e mostra o resultado, com botão para baixar o PDF.

### Inserir no documento (o ambiente figure)
Ao tocar em **Inserir no documento**, abre um painel:
1. **Como inserir:** **Figura única**, **Painel de subfiguras (a), (b)…**, ou **Só o desenho, sem ambiente**.
2. **Legenda** (caption) e **rótulo** (label, já sugerido como `fig:nome`).
3. **Posição na página:** automática, aqui (h), topo (t), pé (b), página própria (p), exatamente aqui (H, que usa o pacote `float`), forçar (!).
4. **Tamanho:** natural, ajustar à largura (escolha a porcentagem) ou escala.
5. **Subfiguras:** marque outras figuras salvas na Biblioteca, escreva a legenda de cada painel e escolha quantos painéis por linha (usa o pacote `subcaption`).
6. Opcional: **Guardar o desenho num arquivo separado** (`figuras/nome.tex`), que entra no texto por `\input`.
7. Confira o código que vai entrar e toque em **Inserir**.

Depois disso, sozinho:
- os pacotes que faltam (`tikz`, `circuitikz`, `pgfplots`, `graphicx`, `subcaption`, `float`…) entram no preâmbulo;
- as bibliotecas TikZ que faltam entram num `\usetikzlibrary{…}`;
- se algum pacote **não estiver instalado no aparelho**, aparece a pergunta **Instalar pacotes do LaTeX?**. Toque em **Instalar** e espere (precisa de internet; pode levar alguns minutos). No TeX Live usa o `tlmgr`; no MiKTeX, o gerenciador do MiKTeX.

### Biblioteca de figuras
- **Salvar:** botão **Salvar** (no modo de figura solta) ou **⋮ → Salvar na biblioteca**. Escolha o nome e a pasta.
- **Biblioteca:** pastas, busca, favoritas (★), miniaturas; no **⋯** de cada figura: abrir, renomear, mover, apagar (vai para a lixeira da Bancada).
- As figuras ficam como arquivos `.tex` de verdade em `BancadaTeX/titikz/figuras/`, e vão junto na sincronização pelo Google Drive.
- **Backup (.zip)** baixa tudo (figuras e pacotes); **Restaurar backup** traz de volta.

### Exportar
No **⋮**: copiar o código; baixar o `.tex` só com o `tikzpicture`; baixar o `.tex` completo (compila sozinho); compartilhar.

### Pacotes de desenhos (.json)
Um pacote é um arquivo `.json` com peças prontas. Use para guardar as suas peças e para importar pacotes que eu (Claude) fizer para você.

**Importar um pacote**
1. **Peças → 📦 Pacotes de desenhos… → Importar .json**.
2. Escolha o arquivo. As peças aparecem na lista de Peças, numa categoria com o nome do pacote.

**Pedir um pacote ao Claude**
1. **Peças → 📦 Pacotes de desenhos… → Copiar prompt para pedir ao Claude**.
2. Cole numa conversa comigo e escreva, no fim, o que você quer (ex.: "peças de um espectrômetro de fotoluminescência").
3. Salve a resposta como arquivo `.json` e importe (passos acima).

**Criar as suas peças**
1. Desenhe e selecione os objetos (no ⋮, ligue **Selecionar vários com toques** para pegar vários).
2. No cartão, toque em **Salvar como peça**. Dê nome, categoria e escolha o pacote (o padrão é **Minhas peças**).

**Editar um pacote**
1. **Peças → 📦 Pacotes de desenhos…** → **Editar** no pacote.
2. Mude nome, categoria, apague peças, ou toque em **Código** para editar a peça (com prévia ao vivo).
3. Para mexer em tudo de uma vez: **Editar o arquivo .json inteiro → Aplicar o JSON**.
4. Toque em **Salvar pacote**.
5. Os pacotes que vêm com o app não podem ser alterados: toque em **Duplicar** e edite a cópia.

**O formato do arquivo**
```json
{
  "formato": "titikz-pacote",
  "versao": 1,
  "nome": "Nome do pacote",
  "descricao": "Para que serve",
  "autor": "quem fez",
  "pecas": [
    {
      "id": "cubeta",
      "nome": "Cubeta com amostra",
      "categoria": "Laboratório",
      "parametros": [
        { "chave": "h", "rotulo": "Altura (cm)", "tipo": "num", "padrao": 1.8 },
        { "chave": "rotulo", "rotulo": "Rótulo", "tipo": "txt", "padrao": "MEH-PPV" }
      ],
      "tikz": "\\draw[thick] (-0.5,{{h/2}}) -- (-0.5,{{-h/2}}) -- (0.5,{{-h/2}}) -- (0.5,{{h/2}});\n\\node[below] at (0,{{-h/2}}) {{{rotulo}}};",
      "requer": { "pacotes": [], "bibliotecas": [] }
    },
    {
      "id": "seta-feixe",
      "nome": "Feixe",
      "categoria": "Laboratório",
      "objetos": [ { "t": "seg", "a": [-1.2, 0], "b": [1.2, 0], "st": { "cor": "red", "esp": 1.2, "seta": "fim" } } ]
    }
  ]
}
```
- Cada peça tem **`tikz`** (comandos TikZ, sem `\begin{tikzpicture}`, desenhados em volta da origem, em cm) **ou** **`objetos`** (objetos do TiTikz, como os que o **Salvar como peça** grava).
- No `tikz`, `{{h}}` vira o valor do parâmetro e `{{h/2}}` é calculado. Para texto entre chaves, use `{{{rotulo}}}`.
- Os pacotes ficam em `BancadaTeX/titikz/pacotes/`. O pacote de exemplo que vem com o app fica na pasta do programa, em `titikz-pacotes/`.

---

## G. Problemas comuns

- **"O TeX Live não foi encontrado neste aparelho"**: o TeX Live não foi instalado, ou o computador não foi reiniciado depois da instalação (Windows). Refaça o Passo 2 do Windows ou o Passo 3 do tablet.
- **"O Python não foi encontrado"** (janela preta no Windows): reinstale o Python marcando **"Add python.exe to PATH"**.
- **A página não abre / "O servidor não respondeu"**: a janela preta (Windows) ou o Termux (tablet) foi fechada. Abra de novo pelo atalho ou com o comando `bancada`.
- **No tablet, parou de compilar depois de um tempo em segundo plano**: o Android pausou o Termux. Abra o Termux, aperte CTRL+C e digite `bancada` de novo.
- **Sincronização: "Erro 400: redirect_uri_mismatch"**: o cliente criado no Google Cloud não é do tipo **App para computador**. Crie outro cliente desse tipo (seção D, Parte 1, passo 5).
- **Química: "Não consegui falar com o PubChem"**: sem internet. A busca precisa de internet; o resto do app funciona sem ela. Também dá para escrever o código chemfig direto no quadro.
- **Química: "Não encontrei essa molécula"**: use o nome em inglês (`caffeine`, não `cafeína`), o SMILES ou o número CID do PubChem.
- **Prévia de química, óptica ou gráfico não compila com "File … not found"**: falta o pacote no TeX Live. Num TeX Live completo (o recomendado), todos já vêm. No MiKTeX, ele pergunta se pode baixar: aceite.
- **Coedição: "O Client ID do GitHub parece incompleto"** ou o GitHub responde **"device_flow_disabled"**: confira o Client ID e se a caixa **Enable Device Flow** está marcada (seção E, Parte 2, passo 5).
- **Coedição: "Repositório não encontrado ou sem acesso"**: o convite ainda não foi aceito, ou a pessoa foi removida. Peça ao dono para conferir em **Pessoas com acesso**.
- **Coedição: "Não existe usuário … no GitHub"**: use o nome de usuário (ex.: `maria-silva`), não o e-mail nem o nome completo.
- **Coedição: botão laranja "Coedição: não enviado"**: geralmente é falta de internet. As mudanças ficam guardadas no aparelho e vão na próxima vez. Toque no botão para ver o motivo.
- **Coedição: "O acesso ao GitHub expirou ou foi revogado"**: o token venceu ou foi apagado. Toque no botão do alto → **Conta do GitHub** → **Sair**, e entre de novo (Parte 3).
- **TiTikz: "Não compilou" na Prévia real ou um trecho que não aparece no desenho**: o TeX Live não está instalado no aparelho, ou falta um pacote. Se aparecer o botão **Instalar o pacote …**, toque nele (precisa de internet).
- **TiTikz: "Não consegui instalar …"** no tablet: no Termux, rode `tlmgr update --self` e tente de novo. Se o TeX Live do tablet for do esquema básico, instale o pacote à mão com `tlmgr install nome-do-pacote`.
- **TiTikz: um trecho colado ficou "guardado como código"**: é normal para `\foreach`, decorações e macros. O trecho continua no código, intacto, e vai para o documento igual.
- **Sincronização: "O acesso ao Google expirou ou foi revogado"**: entre de novo pelo indicador. Se acontecer toda semana, o app ainda está "Em teste" no Google Cloud (seção D, Parte 1, passo 7).

---

## H. Itens em aberto
- Tamanho exato do pôster do BWSP: mande o seu banner para eu ajustar o modelo.
- Nome definitivo do app.
- TiTikz: as miniaturas da Biblioteca mostram só a parte editável do desenho (os trechos guardados como código aparecem na Prévia real).
