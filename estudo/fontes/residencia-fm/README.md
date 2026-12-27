# Residência FM

App para estudar para a **residência em Física Médica** (Radioterapia, Radiodiagnóstico/Imagem e Medicina Nuclear).
Funciona no navegador do PC e do tablet, guarda tudo no próprio aparelho e usa IA só por copiar e colar prompts.
É um programa separado do Docente Federal: os dados de um não aparecem no outro.

## Usar no PC (Windows), passo a passo

1. Instale o Node.js (versão LTS) em https://nodejs.org. Na instalação, clique em “Next” até o fim. Quem já usava o app já tem.
2. Clique com o botão direito em `residencia-fm-1.1.0.zip` → “Extrair tudo…” e escolha uma pasta, por exemplo `C:\`. Aparece `C:\residencia-fm`.
3. Abra essa pasta e dê dois cliques em `iniciar.bat`. O app abre no navegador, em `http://localhost:4174`.
4. Deixe a janela preta aberta enquanto usa. Para fechar o app, feche essa janela. Para abrir de novo, repita o passo 3.

Se o Docente Federal estiver aberto ao mesmo tempo, não tem problema: ele usa outro endereço (porta 4173).

**Vindo da 1.0:** seus dados ficam no navegador, no endereço `http://localhost:4174`, e continuam lá. Faça um backup por garantia (Configurações → Exportar backup), feche a janela preta antiga e passe a abrir pela pasta nova, no mesmo navegador de sempre.

## Usar no tablet (instalado como app)

1. No Chrome do tablet, abra https://tiagomouraufv-rgb.github.io/ibis/estudo/residencia-fm/
2. Menu ⋮ → “Instalar app” (ou “Adicionar à tela inicial”).

**Se você usava pelo Netlify:** o endereço mudou, e os dados do navegador não passam sozinhos. Abra o app antigo → Configurações → Exportar backup. Depois abra o novo → Configurações → Importar backup.

## Sincronizar pelo Dr Cloud (opcional, começa desligado)

Faça em cada aparelho:
1. Instale e abra o Dr Cloud (0.5.0 ou mais novo) no mesmo aparelho e entre na sua nuvem.
2. Só no tablet: no Dr Cloud, abra Ajustes e ligue “Apps do navegador e do Termux”.
3. No app: Configurações → “Sincronização pelo Dr Cloud” → ligue. O app baixa um backup antes, por segurança. Se o navegador pedir para acessar a rede local, permita.
4. Confira no Dr Cloud se o código é o mesmo e aperte “Permitir”.

Depois disso, sincroniza sozinho ao abrir, a cada 2 minutos e alguns segundos depois de cada mudança. Se a mesma ficha mudar nos dois aparelhos, vale a mudança mais recente.

## Atualizar

Configurações → “Atualização” → “Procurar atualização”. Os seus dados não são tocados.

## Levar os dados do PC para o tablet sem o Dr Cloud

Cada aparelho guarda os próprios dados.
1. No PC: Configurações → “Exportar backup (ZIP)”. Salve o arquivo no Google Drive.
2. No tablet: baixe o arquivo do Drive → no app, Configurações → “Importar backup…”.
Importar nunca apaga nada; registros iguais são atualizados. Faça backup com frequência: limpar os dados do navegador apaga tudo.

## O que vem pronto

- **6 editais** levantados em outubro de 2026 nos editais oficiais: USP-FM 2027, Erasto Gaertner 2027, UNICAMP 2026, INCA 2024, HC Ribeirão Preto 2025 e A.C.Camargo 2025. Editais de anos anteriores servem de referência: o calendário projeta as datas para este ano (tracejado) até sair o novo. Quando sair, abra o edital e use “Atualizar com novo edital”.
- **Conteúdo consolidado** em 8 eixos e 36 tópicos, com a bibliografia núcleo (Attix, Khan & Gibbons, Bushberg, Cherry–Sorenson–Phelps).
- **14 questões de exemplo**, **10 cartões de fórmulas e valores** e **1 caso discursivo** (formato INCA), para você testar tudo.

## Como funciona

- **Editais**: comparador; em cada edital, simulador da nota final com a fórmula do edital, cronograma, pontuação do seu currículo no barema (com tetos) e ZIP dos comprovantes.
- **Conteúdo**: mapa eixo × edital; em cada tópico, resumo, arquivos, desempenho e prompts (explicar, gerar questões, gerar caso, sugerir cartões).
- **Questões e simulados**: banco de questões, simulados no formato de cada edital (treino ou prova, com cronômetro e calculadora). Cada erro vira um cartão de revisão.
- **Discursiva**: casos com contador de linhas, cronômetro e correção pela IA.
- **Revisão** (estilo Anki, algoritmo SM-2): Errei / Difícil / Bom / Fácil. Atalhos: espaço mostra a resposta; 1–4 avaliam. **Modo mãos livres**: o app lê a pergunta, espera você responder em voz alta e toca a resposta.
- **Meus cartões**: frente e verso, invertido, lacuna (`{{c1::texto}}`), equações, **áudio gravado pelo microfone ou anexado**, leitura pela voz do sistema. Importa e exporta baralhos do Anki em texto.
- **Currículo e entrevista**: certificados com PDF, pontuação em cada edital e prompts de entrevista e de cenário simulado.

## IA (copiar e colar)

O app nunca chama uma IA sozinho. Ele monta o prompt → você copia e cola na IA → cola a resposta de volta (ou carrega o arquivo .json/.txt que a IA gerou) → o app valida e grava.

### Pedir um simulado inteiro à IA, passo a passo

1. Abra **Questões e simulados** → aba **Pedir à IA / importar** (ou, no Painel, “Simulado da IA → Pedir”).
2. No quadro **1. Simulado completo**, escolha o edital (o formato da prova vem dele), o número de questões, o tempo e os eixos. Se quiser, escreva um foco extra (ex.: “mais braquiterapia”).
3. Clique em **Copiar prompt** e cole na IA.
4. Copie a resposta inteira da IA (ou salve como arquivo).
5. Volte ao app, quadro **3. Importar a resposta da IA**: cole o texto (ou clique em “Carregar arquivo”) e clique em **Importar**.
6. Clique em **Começar o simulado agora**. O cronômetro só começa quando você abrir o simulado. Ele também fica guardado em **Histórico** (“pronto para começar”).

Simulados grandes (mais de 30 questões): se a IA cortar a resposta no meio, peça “continue” e junte tudo antes de colar, ou peça em duas partes. Questões com defeito são ignoradas e o app avisa quais foram; as outras entram normalmente.

### Importar um edital pela IA, passo a passo

1. Abra **Editais** → **+ Importar edital (IA)**.
2. Clique em **Copiar prompt**, cole na IA e anexe o PDF do edital.
3. Cole a resposta (ou carregue o arquivo) e clique em **Validar**. O app mostra quais partes vieram certas.
4. Clique em **Confirmar importação**. Para um edital que já existe (ex.: saiu o de 2027), abra-o e use **Atualizar com novo edital (IA)**: seu progresso é mantido.

O quadro de importação da aba **Pedir à IA / importar** reconhece sozinho qualquer resposta dos prompts do app: simulado, questões, caso discursivo, cartões ou edital.

## Limitações

- Confira sempre os dados no edital oficial (há um link em cada edital). Alguns itens estão marcados “a confirmar” (ex.: parte do barema do HC Ribeirão Preto, fórmula final do INCA).
- Questões e casos gerados por IA ficam “não verificados”; correções da IA são estimativas.
- A voz do sistema depende do aparelho: se soar estrangeira, instale uma voz em português nas configurações do Windows/Android.
- Gravar áudio exige https (o endereço do tablet) ou `localhost` no próprio PC.
- Baralhos importados do Anki trazem só texto (sem áudios e imagens).

## Para desenvolvedores

`npm run dev` · `npm test` · `npm run typecheck` · `npm run build`
