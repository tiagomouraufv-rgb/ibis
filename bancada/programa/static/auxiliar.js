// Bancada TeX — auxiliar de template: opções em blocos e gerador do main.tex.
// Em cada linha: [id, título, descrição, exemplo]. Linhas com "g" são de escolha única.

export const BLOCOS = [
  { t: "1. Tipo de documento", h: "Define a estrutura e os comandos disponíveis.", linhas: [
    { g: "tipo", itens: [
      ["article", "Artigo", "Seções, resumo e referências. O mais usado.", "\\section{Introdução}"],
      ["report", "Relatório", "Capítulos curtos. Bom para relatórios de IC e projetos.", "\\chapter{Métodos}"],
      ["book", "Livro ou tese", "Capítulos, partes e páginas de abertura.", "\\chapter{Revisão da literatura}"],
      ["letter", "Carta", "Cover letter, ofícios, resposta aos revisores.", "\\opening{Prezado editor,}"],
      ["beamer", "Apresentação", "Slides em PDF, um quadro por página, com sequências.", "\\begin{frame} … \\pause …"]] }] },
  { t: "2. Página", h: "Colunas, tamanho da letra, margens e entrelinhas.", linhas: [
    { g: "cols", rot: "COLUNAS", itens: [
      ["one", "Coluna simples", "O texto ocupa a largura toda.", ""],
      ["two", "Coluna dupla", "Duas colunas, como em muitas revistas.", "[twocolumn]"]] },
    { g: "fs", rot: "TAMANHO DA LETRA", itens: [
      ["10", "10 pt", "Compacto, comum em revistas.", ""],
      ["11", "11 pt", "Padrão confortável de leitura.", ""],
      ["12", "12 pt", "Exigido em teses e relatórios ABNT.", ""]] },
    { rot: "AJUSTES", itens: [
      ["geometry", "Margens de 2,5 cm", "Controla as margens da página.", "\\usepackage[margin=2.5cm]{geometry}"],
      ["setspace", "Entrelinhas 1,5", "Comum em teses e na ABNT.", "\\onehalfspacing"]] }] },
  { t: "3. Idioma e acentos", h: "Acentos, ç, trema e a hifenização correta de cada língua.", linhas: [
    { g: "lang", rot: "IDIOMA PRINCIPAL", itens: [
      ["pt", "Português", "Acentos e ç; “Figura” e “Sumário” em português.", "ação, ênfase → Figura 1"],
      ["en", "Inglês", "Hifenização e títulos em inglês.", "Figure 1, Contents"]] },
    { rot: "OUTROS", itens: [
      ["alemao", "Trechos em alemão", "Trema e ß certos, hifenização alemã.", "Größe, Übergang"],
      ["lmodern", "Fonte Latin Modern", "Acentos nítidos e PDF pesquisável (Ctrl+F acha “ação”).", "\\usepackage{lmodern}"]] }] },
  { t: "4. Matemática", h: "Equações, símbolos especiais e unidades.", linhas: [
    { itens: [
      ["amsmath", "Equações e alinhamentos", "Ambientes equation, align, cases e matrizes.", "\\begin{align} … \\end{align}"],
      ["amssymb", "Símbolos e letras especiais", "Conjuntos ℝ ℂ e letras góticas (Fraktur) 𝔄 𝔤.", "\\mathbb{R}, \\mathfrak{g}"],
      ["mathrsfs", "Caligráfica rebuscada", "Letras como 𝓛 e 𝓗 (Lagrangiana, Hamiltoniana).", "\\mathscr{L}"],
      ["bm", "Vetores em negrito", "Negrito em vetores e letras gregas.", "\\bm{E}, \\bm{\\alpha}"],
      ["physics", "Notação de física", "Derivadas, bra-ket, módulos e médias.", "\\dv{f}{t}, \\ket{\\psi}"],
      ["siunitx", "Números e unidades", "Unidades com espaçamento correto.", "\\SI{1064}{\\nano\\meter}"]] }] },
  { t: "5. Figuras e tabelas", h: "Imagens, subfiguras e tabelas.", linhas: [
    { itens: [
      ["graphicx", "Figuras", "Inserir imagens em PDF, PNG ou JPG.", "\\includegraphics{fig1}"],
      ["subcaption", "Subfiguras (a), (b)", "Várias imagens dentro de uma figura.", "\\begin{subfigure}"],
      ["float", "Figura no lugar exato", "A opção [H] impede a figura de “fugir”.", "\\begin{figure}[H]"],
      ["booktabs", "Tabelas profissionais", "Linhas horizontais elegantes.", "\\toprule … \\bottomrule"],
      ["xcolor", "Cores", "Texto e destaques coloridos.", "\\textcolor{red}{atenção}"]] }] },
  { t: "6. Referências", h: "Como as citações aparecem no texto.", linhas: [
    { g: "refs", itens: [
      ["num", "Numéricas [1]", "Pela ordem de citação. Padrão em física.", "… como mostrado em [1, 2]."],
      ["autor", "Autor e ano", "O nome do autor aparece no texto.", "… (Ashkin, 1986)."],
      ["abnt", "ABNT", "Norma brasileira, autor-data.", "… (ASHKIN, 1986)."],
      ["none", "Sem referências", "Cartas, slides simples, rascunhos.", ""]] }] },
  { t: "7. Links e navegação", h: "Deixa o PDF clicável.", linhas: [
    { itens: [
      ["hyperref", "Links clicáveis", "Clicar no número da citação, figura ou equação leva até ela; URLs abrem no navegador.", "[1] → vai para a referência"],
      ["cleveref", "Referência inteligente", "Escreve “Fig. 1” ou “Eq. (2)” sozinho.", "\\cref{fig:exemplo}"],
      ["sumario", "Sumário", "Lista clicável das seções no início.", "\\tableofcontents"],
      ["resumo", "Resumo / abstract", "Bloco de resumo logo após o título.", "\\begin{abstract}"]] }] },
  { t: "8. Extras", h: "Úteis em situações específicas.", linhas: [
    { itens: [
      ["listings", "Código-fonte", "Trechos de Python ou MATLAB formatados.", "\\begin{lstlisting}"],
      ["todonotes", "Notas de revisão", "Comentários coloridos na margem.", "\\todo{revisar}"]] }] },
];

export const INICIAL = () => ({ tipo: "article", cols: "one", fs: "11", lang: "pt", refs: "num",
  on: { geometry: 1, lmodern: 1, amsmath: 1, amssymb: 1, graphicx: 1, booktabs: 1, hyperref: 1, resumo: 1 } });

export function gerar(S) {
  const on = S.on, c = S.tipo, L = [];
  const doc = c === "article" || c === "report" || c === "book";
  if (c === "beamer") L.push("\\documentclass[aspectratio=169]{beamer}");
  else { const o = [S.fs + "pt", "a4paper"]; if (S.cols === "two" && doc) o.push("twocolumn"); L.push("\\documentclass[" + o.join(",") + "]{" + c + "}"); }
  L.push("", "% Idioma e acentos", "\\usepackage[utf8]{inputenc}", "\\usepackage[T1]{fontenc}");
  const lg = []; if (on.alemao) lg.push("ngerman"); lg.push(S.lang === "pt" ? "brazil" : "english");
  L.push("\\usepackage[" + lg.join(",") + "]{babel}");
  if (on.lmodern) L.push("\\usepackage{lmodern}");
  if (c !== "beamer" && (on.geometry || on.setspace)) {
    L.push("", "% Página");
    if (on.geometry) L.push("\\usepackage[margin=2.5cm]{geometry}");
    if (on.setspace) L.push("\\usepackage{setspace}", "\\onehalfspacing");
  }
  const m = ["amsmath", "amssymb", "mathrsfs", "bm", "physics", "siunitx"].filter(k => on[k]);
  if (m.length) { L.push("", "% Matemática"); m.forEach(k => L.push("\\usepackage{" + k + "}")); }
  const f = ["graphicx", "subcaption", "float", "booktabs", "xcolor"].filter(k => on[k]);
  if (f.length) { L.push("", "% Figuras e tabelas"); f.forEach(k => L.push("\\usepackage{" + k + "}")); }
  if (S.refs !== "none") {
    L.push("", "% Referências");
    if (S.refs === "num") L.push("\\usepackage[numbers,sort&compress]{natbib}");
    if (S.refs === "autor") L.push("\\usepackage[round]{natbib}");
    if (S.refs === "abnt") L.push("\\usepackage[alf]{abntex2cite}");
  }
  const x = ["listings", "todonotes"].filter(k => on[k]);
  if (x.length) { L.push("", "% Extras"); x.forEach(k => L.push("\\usepackage{" + k + "}")); }
  if ((on.hyperref && c !== "beamer") || on.cleveref) {
    L.push("", "% Links (sempre por último)");
    if (on.hyperref && c !== "beamer") L.push("\\usepackage[colorlinks=true,allcolors=blue]{hyperref}");
    if (on.cleveref) L.push("\\usepackage[" + (S.lang === "pt" ? "brazilian" : "english") + "]{cleveref}");
  }
  L.push("");
  if (c === "letter") {
    L.push("\\signature{Seu nome}", "\\address{UFV \\\\ Viçosa, MG}", "", "\\begin{document}", "% ===== seu texto começa aqui =====",
      "\\begin{letter}{Editor da revista}", "\\opening{Prezado editor,}", "", "Texto da carta.", "", "\\closing{Atenciosamente,}", "\\end{letter}", "\\end{document}");
    return L.join("\n");
  }
  if (c === "beamer") {
    L.push("\\title{Título da apresentação}", "\\author{Seu nome}", "", "\\begin{document}", "% ===== seu texto começa aqui =====",
      "\\begin{frame}", "  \\titlepage", "\\end{frame}", "", "\\begin{frame}{Introdução}", "  \\begin{itemize}", "    \\item Primeiro ponto \\pause",
      "    \\item Segundo ponto", "  \\end{itemize}", "\\end{frame}");
    if (S.refs !== "none") L.push("", "\\begin{frame}{Referências}", "  \\bibliographystyle{" + (S.refs === "abnt" ? "abntex2-alf" : S.refs === "autor" ? "plainnat" : "unsrtnat") + "}", "  \\bibliography{referencias}", "\\end{frame}");
    L.push("\\end{document}");
    return L.join("\n");
  }
  L.push("\\title{Título do trabalho}", "\\author{Seu nome}", "\\date{\\today}", "", "\\begin{document}", "% ===== seu texto começa aqui =====", "\\maketitle");
  if (on.resumo && c !== "book") L.push("", "\\begin{abstract}", "Resumo do trabalho.", "\\end{abstract}");
  if (on.sumario) L.push("", "\\tableofcontents");
  const sec = c === "article" ? "\\section" : "\\chapter";
  L.push("", sec + "{Introdução}", "Escreva o texto aqui." + (S.refs !== "none" ? " Exemplo de citação~\\cite{ashkin1986}." : ""));
  if (on.amsmath) {
    L.push("", "\\begin{equation}", "  F = \\frac{\\alpha}{2}\\nabla\\langle E^2\\rangle", "  \\label{eq:forca}", "\\end{equation}");
    L.push(on.cleveref ? "Veja a \\cref{eq:forca}." : "Veja a Eq.~\\eqref{eq:forca}.");
  }
  if (on.graphicx) L.push("", "\\begin{figure}" + (on.float ? "[H]" : "[htbp]"), "  \\centering", "  \\includegraphics[width=0.6\\linewidth]{example-image-a}",
    "  \\caption{Legenda da figura (troque example-image-a pela sua figura, na pasta figuras/).}", "  \\label{fig:exemplo}", "\\end{figure}");
  if (on.todonotes) L.push("\\todo{Revisar este parágrafo}");
  if (S.refs !== "none") {
    L.push("");
    if (S.refs === "num") L.push("\\bibliographystyle{unsrtnat}");
    if (S.refs === "autor") L.push("\\bibliographystyle{plainnat}");
    if (S.refs === "abnt") L.push("\\bibliographystyle{abntex2-alf}");
    L.push("\\bibliography{referencias}");
  }
  L.push("\\end{document}");
  return L.join("\n");
}

export const BIB_EXEMPLO = `@article{ashkin1986,
  author  = {Ashkin, A. and Dziedzic, J. M. and Bjorkholm, J. E. and Chu, S.},
  title   = {Observation of a single-beam gradient force optical trap for dielectric particles},
  journal = {Optics Letters},
  volume  = {11},
  number  = {5},
  pages   = {288--290},
  year    = {1986}
}
`;
