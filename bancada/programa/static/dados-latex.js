// Bancada TeX — dados de LaTeX: comandos, ambientes, paletas, menus e erros comuns.

export const GREGAS = [
  ["alpha","α"],["beta","β"],["gamma","γ"],["delta","δ"],["epsilon","ϵ"],["varepsilon","ε"],["zeta","ζ"],
  ["eta","η"],["theta","θ"],["vartheta","ϑ"],["iota","ι"],["kappa","κ"],["lambda","λ"],["mu","μ"],["nu","ν"],
  ["xi","ξ"],["pi","π"],["varpi","ϖ"],["rho","ρ"],["varrho","ϱ"],["sigma","σ"],["varsigma","ς"],["tau","τ"],
  ["upsilon","υ"],["phi","ϕ"],["varphi","φ"],["chi","χ"],["psi","ψ"],["omega","ω"],
  ["Gamma","Γ"],["Delta","Δ"],["Theta","Θ"],["Lambda","Λ"],["Xi","Ξ"],["Pi","Π"],["Sigma","Σ"],
  ["Upsilon","Υ"],["Phi","Φ"],["Psi","Ψ"],["Omega","Ω"],
];

export const SIMBOLOS = [
  ["infty","∞"],["partial","∂"],["nabla","∇"],["hbar","ℏ"],["ell","ℓ"],["emptyset","∅"],["forall","∀"],["exists","∃"],
  ["pm","±"],["mp","∓"],["times","×"],["div","÷"],["cdot","·"],["circ","∘"],["ast","∗"],["star","⋆"],["dagger","†"],
  ["approx","≈"],["neq","≠"],["equiv","≡"],["propto","∝"],["leq","≤"],["geq","≥"],["ll","≪"],["gg","≫"],
  ["sim","∼"],["simeq","≃"],["cong","≅"],["in","∈"],["notin","∉"],["subset","⊂"],["subseteq","⊆"],["cup","∪"],["cap","∩"],
  ["rightarrow","→"],["leftarrow","←"],["leftrightarrow","↔"],["Rightarrow","⇒"],["Leftarrow","⇐"],["Leftrightarrow","⇔"],
  ["mapsto","↦"],["uparrow","↑"],["downarrow","↓"],["to","→"],["langle","⟨"],["rangle","⟩"],["parallel","∥"],["perp","⊥"],
  ["sum","∑"],["prod","∏"],["int","∫"],["iint","∬"],["oint","∮"],["sqrt","√"],["ldots","…"],["cdots","⋯"],["vdots","⋮"],["ddots","⋱"],
  ["degree","°"],["prime","′"],["Re","ℜ"],["Im","ℑ"],["aleph","ℵ"],["angle","∠"],["triangle","△"],["checkmark","✓"],
];

// comandos com modelo (snippet): ${} marca onde o cursor vai, Tab pula para o próximo
export const COMANDOS = [
  ["frac","\\frac{${}}{${}}","fração","a/b"],["dfrac","\\dfrac{${}}{${}}","fração grande",""],
  ["sqrt","\\sqrt{${}}","raiz","√"],["sum","\\sum_{${}}^{${}}","somatório","∑"],["int","\\int_{${}}^{${}}","integral","∫"],
  ["lim","\\lim_{${} \\to ${}}","limite",""],["vec","\\vec{${}}","vetor",""],["hat","\\hat{${}}","chapéu",""],
  ["bar","\\bar{${}}","barra",""],["overline","\\overline{${}}","barra longa",""],["dot","\\dot{${}}","derivada",""],
  ["ddot","\\ddot{${}}","2ª derivada",""],["tilde","\\tilde{${}}","til",""],["mathbf","\\mathbf{${}}","negrito (mat.)",""],
  ["mathrm","\\mathrm{${}}","romano (mat.)",""],["mathcal","\\mathcal{${}}","caligráfica",""],["mathscr","\\mathscr{${}}","rebuscada",""],
  ["mathbb","\\mathbb{${}}","ℝ ℂ ℕ",""],["mathfrak","\\mathfrak{${}}","Fraktur",""],["bm","\\bm{${}}","negrito itálico",""],
  ["text","\\text{${}}","texto na equação",""],["left(","\\left( ${} \\right)","parênteses que crescem",""],
  ["textbf","\\textbf{${}}","negrito",""],["textit","\\textit{${}}","itálico",""],["emph","\\emph{${}}","ênfase",""],
  ["underline","\\underline{${}}","sublinhado",""],["texttt","\\texttt{${}}","monoespaçada",""],
  ["textcolor","\\textcolor{${red}}{${}}","cor",""],["footnote","\\footnote{${}}","nota de rodapé",""],
  ["section","\\section{${}}","seção",""],["subsection","\\subsection{${}}","subseção",""],
  ["subsubsection","\\subsubsection{${}}","subsubseção",""],["chapter","\\chapter{${}}","capítulo",""],
  ["paragraph","\\paragraph{${}}","parágrafo",""],["label","\\label{${}}","rótulo",""],["ref","\\ref{${}}","referência",""],
  ["eqref","\\eqref{${}}","ref. de equação",""],["cref","\\cref{${}}","ref. inteligente",""],["pageref","\\pageref{${}}","página",""],
  ["cite","\\cite{${}}","citação",""],["citep","\\citep{${}}","citação (autor, ano)",""],["citet","\\citet{${}}","citação: Autor (ano)",""],
  ["includegraphics","\\includegraphics[width=\\linewidth]{${}}","imagem",""],["caption","\\caption{${}}","legenda",""],
  ["usepackage","\\usepackage{${}}","pacote",""],["input","\\input{${}}","incluir arquivo",""],["include","\\include{${}}","incluir capítulo",""],
  ["item","\\item ${}","item de lista",""],["centering","\\centering","centralizar",""],["maketitle","\\maketitle","título",""],
  ["tableofcontents","\\tableofcontents","sumário",""],["newpage","\\newpage","nova página",""],["clearpage","\\clearpage","nova página (com figuras)",""],
  ["noindent","\\noindent","sem recuo",""],["hspace","\\hspace{${}}","espaço horizontal",""],["vspace","\\vspace{${}}","espaço vertical",""],
  ["quad","\\quad","espaço",""],["qquad","\\qquad","espaço duplo",""],["SI","\\SI{${}}{${}}","número com unidade",""],
  ["ket","\\ket{${}}","ket |ψ⟩","|ψ⟩"],["bra","\\bra{${}}","bra ⟨ψ|","⟨ψ|"],["braket","\\braket{${}}{${}}","produto interno","⟨φ|ψ⟩"],
  ["mel","\\mel{${}}{${}}{${}}","elemento de matriz","⟨φ|A|ψ⟩"],["dv","\\dv{${}}{${}}","derivada (physics)",""],
  ["pdv","\\pdv{${}}{${}}","derivada parcial (physics)",""],["abs","\\abs{${}}","módulo (physics)",""],["expval","\\expval{${}}","valor esperado",""],
  ["left|","\\left| ${} \\right|","módulo que cresce",""],["langle","\\langle ${} \\rangle","valor médio ⟨ ⟩","⟨⟩"],
];

export const AMBIENTES = [
  ["equation","\\begin{equation}\n\t${}\n\\end{equation}","equação numerada"],
  ["equation*","\\begin{equation*}\n\t${}\n\\end{equation*}","equação sem número"],
  ["align","\\begin{align}\n\t${} &= ${} \\\\\n\t&= ${}\n\\end{align}","equações alinhadas"],
  ["align*","\\begin{align*}\n\t${} &= ${}\n\\end{align*}","alinhadas sem número"],
  ["gather","\\begin{gather}\n\t${}\n\\end{gather}","várias equações centradas"],
  ["cases","\\begin{cases}\n\t${}, & \\text{se } ${} \\\\\n\t${}, & \\text{se } ${}\n\\end{cases}","por partes"],
  ["figure","\\begin{figure}[htbp]\n\t\\centering\n\t\\includegraphics[width=0.8\\linewidth]{${}}\n\t\\caption{${}}\n\t\\label{fig:${}}\n\\end{figure}","figura"],
  ["table","\\begin{table}[htbp]\n\t\\centering\n\t\\caption{${}}\n\t\\label{tab:${}}\n\t\\begin{tabular}{${ccc}}\n\t\t\\toprule\n\t\t${} \\\\\n\t\t\\midrule\n\t\t\\bottomrule\n\t\\end{tabular}\n\\end{table}","tabela"],
  ["tabular","\\begin{tabular}{${ccc}}\n\t${}\n\\end{tabular}","grade de tabela"],
  ["itemize","\\begin{itemize}\n\t\\item ${}\n\\end{itemize}","lista com marcadores"],
  ["enumerate","\\begin{enumerate}\n\t\\item ${}\n\\end{enumerate}","lista numerada"],
  ["description","\\begin{description}\n\t\\item[${}] ${}\n\\end{description}","lista de definições"],
  ["abstract","\\begin{abstract}\n\t${}\n\\end{abstract}","resumo"],
  ["center","\\begin{center}\n\t${}\n\\end{center}","centralizado"],
  ["pmatrix","\\begin{pmatrix}\n\t${} & ${} \\\\\n\t${} & ${}\n\\end{pmatrix}","matriz ( )"],
  ["bmatrix","\\begin{bmatrix}\n\t${} & ${} \\\\\n\t${} & ${}\n\\end{bmatrix}","matriz [ ]"],
  ["vmatrix","\\begin{vmatrix}\n\t${} & ${} \\\\\n\t${} & ${}\n\\end{vmatrix}","determinante"],
  ["subfigure","\\begin{subfigure}{0.48\\linewidth}\n\t\\centering\n\t\\includegraphics[width=\\linewidth]{${}}\n\t\\caption{${}}\n\\end{subfigure}","subfigura"],
  ["frame","\\begin{frame}{${}}\n\t${}\n\\end{frame}","slide (beamer)"],
  ["minipage","\\begin{minipage}{0.48\\linewidth}\n\t${}\n\\end{minipage}","caixa lado a lado"],
  ["quote","\\begin{quote}\n\t${}\n\\end{quote}","citação recuada"],
  ["verbatim","\\begin{verbatim}\n${}\n\\end{verbatim}","texto literal"],
  ["document","\\begin{document}\n${}\n\\end{document}","documento"],
];

// pacote necessário para cada comando
export const PACOTE_DE = {
  textcolor: "xcolor", color: "xcolor", definecolor: "xcolor", bm: "bm", mathscr: "mathrsfs", mathbb: "amssymb",
  mathfrak: "amssymb", ket: "physics", bra: "physics", braket: "physics", mel: "physics", dv: "physics", pdv: "physics",
  abs: "physics", expval: "physics", SI: "siunitx", cases: "amsmath", align: "amsmath", "align*": "amsmath",
  gather: "amsmath", pmatrix: "amsmath", bmatrix: "amsmath", vmatrix: "amsmath", eqref: "amsmath", text: "amsmath",
  "equation*": "amsmath", includegraphics: "graphicx", subfigure: "subcaption", cref: "cleveref", toprule: "booktabs",
  table: "booktabs", dfrac: "amsmath", checkmark: "amssymb",
};

// paleta Σ: [rótulo KaTeX, inserção]
export const PALETA = [
  ["Estruturas", [
    ["\\frac{a}{b}","\\frac{${}}{${}}"],["\\sqrt{x}","\\sqrt{${}}"],["\\sqrt[n]{x}","\\sqrt[${}]{${}}"],["x^{n}","^{${}}"],["x_{i}","_{${}}"],
    ["\\sum_{i}^{n}","\\sum_{${}}^{${}}"],["\\prod_{i}^{n}","\\prod_{${}}^{${}}"],["\\int_{a}^{b}","\\int_{${}}^{${}}"],["\\oint","\\oint"],
    ["\\lim_{x\\to a}","\\lim_{${} \\to ${}}"],["\\left(x\\right)","\\left( ${} \\right)"],["\\langle x\\rangle","\\langle ${} \\rangle"],
    ["|x|","\\left| ${} \\right|"],["\\binom{n}{k}","\\binom{${}}{${}}"],["\\overbrace{x}","\\overbrace{${}}^{${}}"],["\\underbrace{x}","\\underbrace{${}}_{${}}"],
  ]],
  ["Acentos e estilos", [
    ["\\vec{v}","\\vec{${}}"],["\\hat{x}","\\hat{${}}"],["\\bar{x}","\\bar{${}}"],["\\dot{x}","\\dot{${}}"],["\\ddot{x}","\\ddot{${}}"],
    ["\\tilde{x}","\\tilde{${}}"],["\\mathbf{E}","\\mathbf{${}}"],["\\boldsymbol{\\alpha}","\\bm{${}}"],["\\mathcal{L}","\\mathcal{${}}"],
    ["\\mathscr{L}","\\mathscr{${}}"],["\\mathbb{R}","\\mathbb{${}}"],["\\mathfrak{g}","\\mathfrak{${}}"],["\\mathrm{d}","\\mathrm{${}}"],["\\text{abc}","\\text{${}}"],
  ]],
  ["Operadores", ["pm","mp","times","div","cdot","circ","ast","dagger","partial","nabla","infty","hbar","ell","sum","int","oint"].map(s => ["\\"+s, "\\"+s])],
  ["Relações", ["approx","neq","equiv","propto","leq","geq","ll","gg","sim","simeq","cong","in","notin","subset","subseteq","cup","cap","parallel","perp"].map(s => ["\\"+s, "\\"+s])],
  ["Setas", ["rightarrow","leftarrow","leftrightarrow","Rightarrow","Leftarrow","Leftrightarrow","mapsto","uparrow","downarrow","longrightarrow","rightleftharpoons"].map(s => ["\\"+s, "\\"+s])],
  ["Diversos", ["forall","exists","emptyset","angle","degree","prime","ldots","cdots","vdots","ddots","Re","Im","aleph"].map(s => [s==="degree"?"^\\circ":"\\"+s, s==="degree"?"^{\\circ}":"\\"+s])],
  ["Física (pacote physics)", [
    ["|\\psi\\rangle","\\ket{${}}"],["\\langle\\psi|","\\bra{${}}"],["\\langle\\phi|\\psi\\rangle","\\braket{${}}{${}}"],
    ["\\langle\\phi|A|\\psi\\rangle","\\mel{${}}{${}}{${}}"],["\\langle A\\rangle","\\expval{${}}"],["\\frac{d f}{d x}","\\dv{${}}{${}}"],
    ["\\frac{\\partial f}{\\partial x}","\\pdv{${}}{${}}"],
  ]],
  ["Matrizes", [
    ["\\begin{pmatrix}a&b\\\\c&d\\end{pmatrix}","\\begin{pmatrix}\n\t${} & ${} \\\\\n\t${} & ${}\n\\end{pmatrix}"],
    ["\\begin{bmatrix}a&b\\\\c&d\\end{bmatrix}","\\begin{bmatrix}\n\t${} & ${} \\\\\n\t${} & ${}\n\\end{bmatrix}"],
    ["\\begin{vmatrix}a&b\\\\c&d\\end{vmatrix}","\\begin{vmatrix}\n\t${} & ${} \\\\\n\t${} & ${}\n\\end{vmatrix}"],
  ]],
];

// menu do botão direito dentro da matemática. "@" = seleção, "|" = onde o cursor fica.
// [rótulo, prévia KaTeX, inserção, pacote]
export const MENU_MATEMATICA = [
  ["Vetor com seta", "\\vec{@}", "\\vec{@}"],
  ["Vetor em negrito", "\\mathbf{@}", "\\mathbf{@}"],
  ["Negrito itálico (e gregas)", "\\boldsymbol{@}", "\\bm{@}", "bm"],
  ["Caligráfica", "\\mathcal{@}", "\\mathcal{@}"],
  ["Caligráfica rebuscada", "\\mathscr{@}", "\\mathscr{@}", "mathrsfs"],
  ["Gótica / Fraktur", "\\mathfrak{@}", "\\mathfrak{@}", "amssymb"],
  ["Conjunto (ℝ, ℂ)", "\\mathbb{@}", "\\mathbb{@}", "amssymb"],
  ["Chapéu (versor)", "\\hat{@}", "\\hat{@}"],
  ["Valor médio", "\\langle @\\rangle", "\\langle @ \\rangle"],
  ["Barra (média, conjugado)", "\\overline{@}", "\\overline{@}"],
  ["Módulo", "\\left|@\\right|", "\\left| @ \\right|"],
  ["—Notação de Dirac (pacote physics)"],
  ["Ket", "|@\\rangle", "\\ket{@}", "physics"],
  ["Bra", "\\langle @|", "\\bra{@}", "physics"],
  ["Braket (produto interno)", "\\langle @|\\square\\rangle", "\\braket{@}{|}", "physics"],
  ["Elemento de matriz", "\\langle @|\\square|\\square\\rangle", "\\mel{@}{|}{}", "physics"],
  ["—Outros"],
  ["Derivada temporal (ponto)", "\\dot{@}", "\\dot{@}"],
  ["Segunda derivada", "\\ddot{@}", "\\ddot{@}"],
  ["Til", "\\tilde{@}", "\\tilde{@}"],
  ["Parênteses que crescem", "\\left(@\\right)", "\\left( @ \\right)"],
  ["Raiz", "\\sqrt{@}", "\\sqrt{@}"],
  ["Fração (seleção em cima)", "\\frac{@}{\\square}", "\\frac{@}{|}"],
  ["Texto normal", "\\text{@}", "\\text{@}", "amsmath"],
  ["COR"],
];

export const CORES = [
  ["red","#E53935"],["blue","#1E63D6"],["teal","#00897B"],["orange","#F57C00"],["violet","#8E24AA"],
  ["magenta","#D81B60"],["cyan","#00ACC1"],["brown","#8D6E63"],["gray","#757575"],["black","#000000"],
];

// erros comuns: título amigável + explicação simples
export const ERROS = {
  undefined: ["Comando desconhecido", "Um comando foi digitado errado ou não existe. Também acontece quando falta o \\usepackage do pacote que define esse comando."],
  dolar: ["Falta um $ (modo matemático)", "Há um símbolo de matemática (como ^, _, \\alpha) fora de uma equação, ou um $ que abriu e não fechou. Coloque o trecho entre $ … $."],
  pacote: ["Pacote não instalado", "O pacote pedido no \\usepackage não está instalado ou o nome está errado. Confira o nome; no TeX Live completo quase todos os pacotes já vêm instalados."],
  arquivo: ["Arquivo não encontrado", "Uma figura ou arquivo chamado no texto não existe nesse caminho. Confira o nome, a pasta (ex.: figuras/) e a extensão."],
  ambiente: ["\\begin e \\end não combinam", "Um ambiente foi aberto com um nome e fechado com outro, ou um \\end está faltando."],
  chaves: ["Chaves { } desbalanceadas", "Alguma chave { abriu e não fechou (ou fechou a mais). Confira as chaves perto da linha indicada."],
  tab: ["& fora de tabela", "O símbolo & só pode ser usado em tabelas, matrizes e align. No texto, escreva \\&."],
  unicode: ["Caractere especial não aceito", "Há um caractere (copiado de outro programa) que o pdfLaTeX não conhece. Troque pelo comando LaTeX equivalente ou use o XeLaTeX/LuaLaTeX."],
  clash: ["Conflito de opções de pacote", "O mesmo pacote foi carregado duas vezes com opções diferentes. Deixe um único \\usepackage com todas as opções."],
  semtex: ["TeX Live não encontrado", "O app não encontrou o TeX Live neste aparelho. Siga o passo de instalação do TeX Live no LEIA-ME."],
  outro: ["Erro de compilação", ""],
};
