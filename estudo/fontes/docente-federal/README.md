# Docente Federal

Programa para estudar para concursos de Professor do Magistério Superior (Física).
Funciona no navegador (PC e tablet), guarda tudo localmente e usa IA só por copiar/colar de prompts.

## Usar no PC (Windows), passo a passo

1. Instale o Node.js (versão LTS) em https://nodejs.org. Na instalação, clique em “Next” até o fim. Quem já usava o app já tem.
2. Clique com o botão direito em `docente-federal-1.1.0.zip` → “Extrair tudo…” e escolha uma pasta, por exemplo `C:\`. Aparece `C:\docente-federal`.
3. Abra essa pasta e dê dois cliques em `iniciar.bat`. O app abre no navegador, em `http://localhost:4173`.
4. Deixe a janela preta aberta enquanto usa. Para fechar o app, feche essa janela. Para abrir de novo, repita o passo 3.

**Vindo da 1.0:** seus dados ficam no navegador, no endereço `http://localhost:4173`, e continuam lá. Faça um backup por garantia (Configurações → Exportar backup), feche a janela preta antiga e passe a abrir pela pasta nova, no mesmo navegador de sempre.

## Usar no tablet (instalado como app)

1. No Chrome do tablet, abra https://tiagomouraufv-rgb.github.io/ibis/estudo/docente-federal/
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

## Seus dados

- Ficam no navegador do aparelho (IndexedDB). **Cada aparelho tem seus próprios dados**, a não ser que você ligue o Dr Cloud.
- Para levar PC → tablet sem o Dr Cloud: Configurações → Exportar backup (ZIP) → salve no Google Drive → no outro aparelho, Configurações → Importar backup.
- Limpar dados do navegador apaga tudo: faça backup com frequência.

## Como usar com a IA (fluxo geral)

1. O programa mostra um prompt pronto → botão “Copiar prompt”.
2. Cole na IA (anexando o edital, o Lattes etc., quando pedido).
3. Cole a resposta de volta no programa. Ele valida, mostra o que entendeu e só importa depois do seu “Confirmar”.

## Limitações (importante)

- O LaTeX é gerado mas **não é compilado** pelo programa. Compile no Overleaf (envie o ZIP) ou localmente e confira.
- Notas dadas por IA são **estimativas**. Pesquisas de provas anteriores ficam “não verificadas” até você conferir as fontes.
- Datas deduzidas do edital devem ser confirmadas no edital oficial.

## Para desenvolvedores

`npm run dev` (desenvolvimento), `npm test`, `npm run typecheck`, `npm run build`.
