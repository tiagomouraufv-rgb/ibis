// Bancada TeX — tabelas e matrizes (Fase 4): grade editável, colar do Excel/Origin e código ao vivo.

export function abrirTabelaMatriz(ctx, { matematica = false } = {}) {
  const { el, inserirTexto, garantirPacote } = ctx;
  const S = {
    tipo: matematica ? "mat" : "tab", alinh: "c", cab: true, delim: "pmatrix", legenda: "", rotulo: "tab:" + Date.now().toString(36).slice(-4),
    tab: [["", "", ""], ["", "", ""], ["", "", ""]], mat: [["", ""], ["", ""]],
  };
  const grade = () => (S.tipo === "tab" ? S.tab : S.mat);
  const setGrade = g => { if (S.tipo === "tab") S.tab = g; else S.mat = g; };
  const fundo = el("div", { class: "fundo-modal" });
  const fechar = () => fundo.remove();
  fundo.onclick = e => { if (e.target === fundo) fechar(); };
  const corpo = el("div", { style: "display:flex;flex-direction:column;gap:12px" });
  const pre = el("pre", { class: "fig-codigo" });
  const caixa = el("div", { class: "modal", style: "width:min(960px,100%)" },
    el("div", { style: "display:flex;align-items:center;gap:10px" }, el("h2", { style: "flex:1" }, "Inserir tabela ou matriz"),
      el("button", { class: "bt", onclick: fechar }, "Cancelar"), el("button", { class: "bt-prim", onclick: inserir }, "Inserir no texto")),
    corpo, el("div", { class: "fig-rot" }, "CÓDIGO QUE SERÁ INSERIDO"), pre);
  fundo.append(caixa); document.body.append(fundo);

  function redimensiona(r, c) {
    r = Math.max(1, Math.min(30, r)); c = Math.max(1, Math.min(15, c));
    const g = grade();
    setGrade(Array.from({ length: r }, (_, i) => Array.from({ length: c }, (_, j) => (g[i] && g[i][j] != null ? g[i][j] : ""))));
    desenha();
  }
  function colar(texto, i0 = 0, j0 = 0) {
    const linhas = texto.replace(/\r/g, "").replace(/\n+$/, "").split("\n").map(l => l.split("\t"));
    const r = Math.max(grade().length, i0 + linhas.length), c = Math.max(grade()[0].length, j0 + Math.max(...linhas.map(l => l.length)));
    redimensiona(r, c);
    const g = grade();
    linhas.forEach((l, i) => l.forEach((v, j) => (g[i0 + i][j0 + j] = v.trim())));
    desenha();
  }
  const bt = (t, on, f) => el("button", { class: "fig-bt" + (on ? " on" : ""), onclick: () => { f(); desenha(); } }, t);
  function desenha() {
    const g = grade(), r = g.length, c = g[0].length, tab = S.tipo === "tab";
    corpo.innerHTML = "";
    const passo = (rot, v, f) => el("span", { class: "fig-linha", style: "align-items:center" }, rot,
      el("button", { class: "mini", "aria-label": "Menos " + rot, onclick: () => f(-1) }, "−"), el("b", { style: "min-width:20px;text-align:center" }, v),
      el("button", { class: "mini", "aria-label": "Mais " + rot, onclick: () => f(1) }, "+"));
    corpo.append(el("div", { class: "fig-linha", style: "gap:18px;align-items:center" },
      el("span", { class: "fig-linha" }, bt("Tabela", tab, () => (S.tipo = "tab")), bt("Matriz", !tab, () => (S.tipo = "mat"))),
      passo("Linhas", r, d => redimensiona(r + d, c)), passo("Colunas", c, d => redimensiona(r, c + d)),
      el("button", { class: "fig-enviar", style: "width:auto", onclick: colarDialogo }, "Colar do Excel / Origin")));
    if (tab) corpo.append(el("div", { class: "fig-linha", style: "align-items:center" }, el("span", { class: "dica", style: "margin:0 6px 0 0" }, "Alinhamento"),
      ...[["c", "Centro"], ["l", "Esquerda"], ["r", "Direita"], ["S", "Números pela vírgula"]].map(([id, t]) => bt(t, S.alinh === id, () => (S.alinh = id))),
      bt(S.cab ? "1ª linha é cabeçalho: sim" : "1ª linha é cabeçalho: não", S.cab, () => (S.cab = !S.cab))));
    else corpo.append(el("div", { class: "fig-linha", style: "align-items:center" }, el("span", { class: "dica", style: "margin:0 6px 0 0" }, "Delimitador"),
      ...[["pmatrix", "( )"], ["bmatrix", "[ ]"], ["vmatrix", "| | determinante"], ["matrix", "sem delimitador"]].map(([id, t]) => bt(t, S.delim === id, () => (S.delim = id)))));
    const gEl = el("div", { class: "tab-grade", style: `grid-template-columns:repeat(${c},minmax(${tab ? 100 : 60}px,1fr))` });
    g.forEach((linha, i) => linha.forEach((v, j) => {
      const inp = el("input", { class: "tab-cel" + (tab && S.cab && i === 0 ? " cab" : ""), value: v, "aria-label": `Linha ${i + 1}, coluna ${j + 1}` });
      inp.oninput = () => { g[i][j] = inp.value; desenhaCodigo(); };
      inp.onpaste = e => { const t = e.clipboardData.getData("text"); if (/[\t\n]/.test(t)) { e.preventDefault(); colar(t, i, j); } };
      inp.onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); const prox = gEl.children[(i + 1) * c + j]; if (prox) prox.focus(); } };
      gEl.append(inp);
    }));
    corpo.append(el("div", { class: "tab-caixa" }, gEl));
    if (tab) {
      const leg = el("input", { class: "campo", value: S.legenda, placeholder: "Pode deixar em branco" }); leg.oninput = () => { S.legenda = leg.value; desenhaCodigo(); };
      const rot = el("input", { class: "campo", value: S.rotulo, style: "font-family:var(--mono)" }); rot.oninput = () => { S.rotulo = rot.value; desenhaCodigo(); };
      corpo.append(el("div", { class: "fig-2" }, el("label", { class: "fig-campo" }, "Legenda (fica acima da tabela)", leg), el("label", { class: "fig-campo" }, "Rótulo", rot)));
    }
    desenhaCodigo();
  }
  function colarDialogo() {
    const ta = el("textarea", { class: "campo", rows: 8, placeholder: "Copie as células no Excel ou no Origin e cole aqui (Ctrl+V)" });
    const f2 = el("div", { class: "fundo-modal", style: "z-index:65" }, el("div", { class: "modal" }, el("h2", {}, "Colar do Excel / Origin"), ta,
      el("div", { class: "botoes" }, el("button", { class: "bt", onclick: () => f2.remove() }, "Cancelar"),
        el("button", { class: "bt-prim", onclick: () => { if (ta.value.trim()) { setGrade([[""]]); colar(ta.value); } f2.remove(); } }, "Usar estes dados"))));
    document.body.append(f2); ta.focus();
  }
  function texto() {
    const g = grade(), c = g[0].length;
    if (S.tipo === "mat") return [`\\begin{${S.delim}}`, ...g.map((l, i) => "  " + l.map(v => v || " ").join(" & ") + (i < g.length - 1 ? " \\\\" : "")), `\\end{${S.delim}}`].join("\n");
    const spec = S.alinh === "S" ? "l" + "S".repeat(Math.max(0, c - 1)) : S.alinh.repeat(c);
    const esc = v => v.replace(/([%&#_$])/g, "\\$1");
    const L = ["\\begin{table}[htbp]", "  \\centering", "  \\caption{" + S.legenda + "}" + (S.legenda ? "" : " % TODO: escrever a legenda"), "  \\label{" + S.rotulo + "}", `  \\begin{tabular}{${spec}}`, "    \\toprule"];
    g.forEach((l, i) => {
      L.push("    " + l.map(v => (S.alinh === "S" && i === 0 && S.cab && v ? "{" + esc(v) + "}" : esc(v))).join(" & ") + " \\\\");
      if (i === 0 && S.cab && g.length > 1) L.push("    \\midrule");
    });
    L.push("    \\bottomrule", "  \\end{tabular}", "\\end{table}");
    return L.join("\n");
  }
  function desenhaCodigo() { pre.textContent = (S.tipo === "mat" && !matematica ? "% vai dentro de uma equação: o app coloca \\[ … \\] em volta\n" : "") + texto(); }
  function inserir() {
    let t = texto();
    if (S.tipo === "mat") { garantirPacote("amsmath"); if (!matematica) t = "\\[\n" + t + "\n\\]"; }
    else { garantirPacote("booktabs"); if (S.alinh === "S") garantirPacote("siunitx"); }
    inserirTexto(t, S.tipo === "tab" || !matematica);
    fechar();
  }
  desenha();
}
