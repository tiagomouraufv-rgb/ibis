// Bancada TeX — ferramentas extras (Fase 5): química, montagem óptica, gráficos de dados, colar do Word, unidades e siglas.
import { miniaturaPdf } from "./pdf.js";

// ------------------------------------------------------------ utilidades comuns
function janela(ctx, titulo, largura = 900) {
  const { el } = ctx;
  const fundo = el("div", { class: "fundo-modal" });
  const fechar = () => fundo.remove();
  fundo.onclick = e => { if (e.target === fundo) fechar(); };
  const corpo = el("div", { style: "display:flex;flex-direction:column;gap:12px" });
  const botoes = el("div", { class: "botoes" }, el("button", { class: "bt", onclick: fechar }, "Cancelar"));
  const caixa = el("div", { class: "modal", style: `width:min(${largura}px,100%)` }, el("h2", {}, titulo), corpo, botoes);
  fundo.append(caixa); document.body.append(fundo);
  return { corpo, botoes, fechar, caixa };
}
async function previa(ctx, alvo, codigo, preambulo, largura = 460) {
  const { P, el } = ctx;
  alvo.innerHTML = ""; alvo.append(el("div", { class: "dica", style: "margin:0" }, "Compilando a prévia…"));
  try {
    const r = await fetch(P.base + "/previa", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ codigo, preambulo }) });
    const ct = r.headers.get("content-type") || "";
    alvo.innerHTML = "";
    if (ct.includes("pdf")) {
      const url = URL.createObjectURL(await r.blob());
      const m = await miniaturaPdf(url, largura * 2);
      // tamanho natural x1,5 (molécula pequena não fica gigante), limitado à largura pedida
      m.canvas.style.width = Math.min(m.bp[0] * 1.5, largura) + "px";
      m.canvas.style.maxWidth = "100%"; m.canvas.style.height = "auto";
      alvo.append(m.canvas);
      URL.revokeObjectURL(url);
    } else {
      const d = await r.json();
      alvo.append(el("div", { class: "alerta" }, "A prévia não compilou: " + (d.erro || "erro desconhecido")));
    }
  } catch (e) { alvo.innerHTML = ""; alvo.append(el("div", { class: "alerta" }, "Prévia indisponível: " + e.message)); }
}
const caixaPrevia = el => el("div", { class: "previa-caixa" });

// ------------------------------------------------------------ QUÍMICA
export function abrirQuimica(ctx) {
  const { el, api, enc, aviso, inserirTexto, garantirPacote, garantirPreambulo } = ctx;
  const J = janela(ctx, "Química: moléculas e reações", 920);
  let modo = "mol";
  const abas = el("div", { class: "fig-linha" });
  const area = el("div", { style: "display:flex;flex-direction:column;gap:10px" });
  J.corpo.append(abas, area);
  const bInserir = el("button", { class: "bt-prim" }, "Inserir no texto");
  J.botoes.append(bInserir);
  function desenha() {
    abas.innerHTML = "";
    abas.append(el("button", { class: "fig-bt" + (modo === "mol" ? " on" : ""), onclick: () => { modo = "mol"; desenha(); } }, "Estrutura da molécula (chemfig)"),
      el("button", { class: "fig-bt" + (modo === "ce" ? " on" : ""), onclick: () => { modo = "ce"; desenha(); } }, "Fórmula ou reação (mhchem)"));
    area.innerHTML = "";
    if (modo === "mol") desenhaMol(); else desenhaCe();
  }
  let codigoMol = "", nomeMol = "";
  function desenhaMol() {
    const busca = el("input", { class: "campo", placeholder: "Nome em inglês (caffeine, ethanol, benzene), SMILES ou CID", value: nomeMol });
    const bt = el("button", { class: "bt" }, "Buscar no PubChem");
    const info = el("div", { class: "dica", style: "margin:0" }, "A estrutura 2D vem do PubChem (precisa de internet) e é convertida em código chemfig, que você pode ajustar abaixo.");
    const ta = el("textarea", { class: "campo", rows: 4, style: "font-family:var(--mono);font-size:12.5px", placeholder: "Ou escreva o chemfig direto, ex.: *6(=-=-=-)" });
    ta.value = codigoMol;
    const pv = caixaPrevia(el);
    const atualizaPrevia = () => { codigoMol = ta.value.trim(); if (codigoMol) previa(ctx, pv, "\\chemfig{" + codigoMol + "}", "\\usepackage{chemfig}"); };
    let t; ta.oninput = () => { clearTimeout(t); t = setTimeout(atualizaPrevia, 900); };
    const buscar = async () => {
      if (!busca.value.trim()) return;
      bt.disabled = true; bt.textContent = "Buscando…";
      try {
        const r = await api("/api/quimica?q=" + enc(busca.value));
        nomeMol = busca.value; ta.value = r.chemfig;
        info.textContent = [r.nome, r.formula, r.cid ? "CID " + r.cid : ""].filter(Boolean).join(" · ");
        atualizaPrevia();
      } catch (e) { info.textContent = e.message; }
      finally { bt.disabled = false; bt.textContent = "Buscar no PubChem"; }
    };
    bt.onclick = buscar; busca.onkeydown = e => { if (e.key === "Enter") buscar(); };
    const comoFig = el("input", { type: "checkbox", id: "q-fig" });
    area.append(el("div", { style: "display:flex;gap:8px" }, busca, bt), info, el("label", { class: "fig-campo" }, "Código chemfig", ta),
      el("label", { class: "linha-check" }, comoFig, "Inserir dentro de uma figura, com legenda"), el("div", { class: "fig-rot" }, "PRÉVIA (compilada)"), pv);
    if (codigoMol) atualizaPrevia();
    bInserir.onclick = async () => {
      if (!ta.value.trim()) return aviso("Busque ou escreva a molécula primeiro.");
      const c = "\\chemfig{" + ta.value.trim() + "}";
      inserirTexto(comoFig.checked ? `\\begin{figure}[htbp]\n  \\centering\n  ${c}\n  \\caption{${nomeMol || ""}}\n  \\label{fig:mol-${Date.now().toString(36).slice(-4)}}\n\\end{figure}` : c, comoFig.checked);
      await garantirPacote("chemfig"); J.fechar();
    };
  }
  function desenhaCe() {
    const inp = el("input", { class: "campo", placeholder: "2H2 + O2 -> 2H2O   ou   SO4^2-   ou   CuSO4*5H2O", style: "font-family:var(--mono)" });
    const pv = caixaPrevia(el);
    let t; inp.oninput = () => { clearTimeout(t); t = setTimeout(() => inp.value.trim() && previa(ctx, pv, "\\ce{" + inp.value + "}", "\\usepackage[version=4]{mhchem}"), 800); };
    area.append(el("div", { class: "dica", style: "margin:0" }, "Escreva como texto: os números viram índices sozinhos, -> vira seta, ^2- vira carga. Funciona no texto e dentro de equações."), inp,
      el("div", { class: "fig-rot" }, "PRÉVIA (compilada)"), pv);
    bInserir.onclick = async () => {
      if (!inp.value.trim()) return;
      inserirTexto("\\ce{" + inp.value.trim() + "}", false);
      await garantirPreambulo("\\usepackage[version=4]{mhchem}", /\{mhchem\}/); J.fechar();
    };
  }
  desenha();
}

// ------------------------------------------------------------ MONTAGEM ÓPTICA (tikz-optics)
const COMPONENTES = {
  laser: "Laser", lente: "Lente", objetiva: "Objetiva", espelho: "Espelho", divisor: "Divisor de feixe", polarizador: "Polarizador",
  filtro: "Filtro", diafragma: "Diafragma / íris", amostra: "Amostra", camera: "Câmera / detector", tela: "Anteparo",
};
const DIRS = { "→": [1, 0], "↑": [0, 1], "←": [-1, 0], "↓": [0, -1] };
export function gerarOptica(itens, cor) {
  const L = ["\\begin{tikzpicture}[use optics]"];
  let x = 0, y = 0, dir = DIRS[itens[0]?.saida || "→"];
  const nomes = [], pontos = [], extras = [];
  const ang = d => Math.round(Math.atan2(d[1], d[0]) * 180 / Math.PI);
  itens.forEach((it, i) => {
    const nm = "C" + (i + 1);
    if (i > 0) { x += dir[0] * it.dist; y += dir[1] * it.dist; }
    const sai = DIRS[it.saida] || dir;
    const a = ang(dir);
    const normal = [sai[0] - dir[0], sai[1] - dir[1]];
    const virou = normal[0] !== 0 || normal[1] !== 0;
    const angEsp = virou ? ang(normal) : a;
    const p = `(${+x.toFixed(2)},${+y.toFixed(2)})`;
    let estilo;
    switch (it.tipo) {
      case "laser": estilo = `laser, rotate=${ang(sai)}`; break;
      case "lente": estilo = `lens, rotate=${a}`; break;
      case "objetiva": estilo = `lens, object height=1.4cm, rotate=${a}`; break;
      case "espelho": estilo = `mirror, rotate=${angEsp}`; break;
      case "divisor": estilo = `beam splitter, rotate=${virou ? angEsp + 45 : a}`; break;
      case "polarizador": estilo = `polarizer, rotate=${a}`; break;
      case "filtro": estilo = `heat filter, rotate=${a}`; break;
      case "diafragma": estilo = `diaphragm, rotate=${a}`; break;
      case "amostra": estilo = `draw, fill=gray!25, minimum width=0.9cm, minimum height=0.12cm, inner sep=0pt, rotate=${a + 90}`; break;
      case "camera": estilo = `generic sensor, rotate=${a}`; break;
      case "tela": estilo = `screen, rotate=${a}`; break;
      default: estilo = "draw";
    }
    L.push(`  \\node[${estilo}] (${nm}) at ${p} {};`);
    if (it.rotulo) {
      const horiz = dir[1] === 0;
      const d = ["lente", "objetiva", "tela"].includes(it.tipo) ? 1.15 : 0.85;
      const off = horiz ? `(${+x.toFixed(2)},${+(y - d).toFixed(2)})` : `(${+(x + d).toFixed(2)},${+y.toFixed(2)})`;
      L.push(`  \\node[font=\\footnotesize, anchor=${horiz ? "north" : "west"}] at ${off} {${it.rotulo}};`);
    }
    if (it.tipo === "divisor" && virou) {
      extras.push(`  \\draw[${cor}, thick, dashed] (${nm}.center) -- ++(${dir[0] * 1.2},${dir[1] * 1.2});`);
    }
    nomes.push(it.tipo === "laser" ? `(${nm}.${["east", "north", "west", "south"][[0, 90, 180, -90].indexOf(ang(sai))] || "east"})` : `(${nm}.center)`);
    pontos.push(p);
    dir = sai;
  });
  if (nomes.length > 1) L.push(`  \\draw[${cor}, thick] ${nomes.join(" -- ")};`);
  L.push(...extras, "\\end{tikzpicture}");
  return L.join("\n");
}
export function abrirOptica(ctx) {
  const { el, aviso, inserirTexto, garantirPacote, garantirPreambulo } = ctx;
  const J = janela(ctx, "Montagem óptica (tikz-optics)", 1000);
  let cor = "red";
  const itens = [
    { tipo: "laser", saida: "→", dist: 0, rotulo: "Laser 1064 nm" }, { tipo: "lente", saida: "→", dist: 2.2, rotulo: "L1" },
    { tipo: "lente", saida: "→", dist: 2, rotulo: "L2" }, { tipo: "espelho", saida: "↑", dist: 2, rotulo: "E1" },
    { tipo: "divisor", saida: "↑", dist: 1.8, rotulo: "" }, { tipo: "objetiva", saida: "↑", dist: 1.6, rotulo: "Objetiva" },
    { tipo: "amostra", saida: "↑", dist: 1, rotulo: "Amostra" },
  ];
  const lista = el("div", { style: "display:flex;flex-direction:column;gap:6px" });
  const pv = caixaPrevia(el);
  const pre = el("pre", { class: "fig-codigo", style: "max-height:160px" });
  let t;
  const atualiza = () => { const c = gerarOptica(itens, cor); pre.textContent = c; clearTimeout(t); t = setTimeout(() => previa(ctx, pv, c, "\\usepackage{tikz}\n\\usetikzlibrary{optics}", 520), 700); };
  function desenhaLista() {
    lista.innerHTML = "";
    itens.forEach((it, i) => {
      const tipo = el("select", { class: "campo", style: "width:auto" }, ...Object.entries(COMPONENTES).map(([k, v]) => el("option", { value: k, selected: k === it.tipo }, v)));
      tipo.onchange = () => { it.tipo = tipo.value; atualiza(); };
      const dist = el("input", { class: "campo", type: "number", step: "0.1", min: "0.3", value: it.dist, style: "width:80px", disabled: i === 0 });
      dist.oninput = () => { it.dist = Math.max(0.3, parseFloat(dist.value) || 1); atualiza(); };
      const saida = el("span", { class: "fig-linha" }, ...Object.keys(DIRS).map(d => el("button", { class: "fig-bt" + (it.saida === d ? " on" : ""), style: "min-width:36px", "aria-label": "Feixe sai para " + d, onclick: () => { it.saida = d; desenhaLista(); atualiza(); } }, d)));
      const rot = el("input", { class: "campo", value: it.rotulo, placeholder: "rótulo", style: "width:130px" });
      rot.oninput = () => { it.rotulo = rot.value; atualiza(); };
      lista.append(el("div", { class: "opt-linha" }, el("b", { style: "width:22px" }, i + 1), tipo,
        i === 0 ? el("span", { class: "dica", style: "margin:0;width:80px" }, "início") : el("label", { style: "display:flex;align-items:center;gap:4px;font-size:12px;white-space:nowrap" }, dist, "cm"),
        el("span", { class: "dica", style: "margin:0" }, "feixe sai"), saida, rot,
        el("button", { class: "mini", "aria-label": "Remover", onclick: () => { if (itens.length > 1) { itens.splice(i, 1); desenhaLista(); atualiza(); } } }, "×")));
    });
    lista.append(el("button", { class: "fig-enviar", onclick: () => { const u = itens[itens.length - 1]; itens.push({ tipo: "lente", saida: u.saida, dist: 1.5, rotulo: "" }); desenhaLista(); atualiza(); } }, "+ Acrescentar componente no caminho do feixe"));
  }
  J.corpo.append(el("p", { class: "dica", style: "margin:0" }, "Monte o caminho do feixe em ordem. Em espelhos e divisores, escolha para onde o feixe sai: o componente gira sozinho. No divisor, a parte que atravessa aparece tracejada. Depois de inserir, dá para ajustar as coordenadas no código."),
    lista, el("div", { class: "fig-linha", style: "align-items:center" }, el("span", { class: "dica", style: "margin:0 6px 0 0" }, "Cor do feixe"),
      ...[["red", "Vermelho"], ["green!60!black", "Verde"], ["blue", "Azul"], ["violet", "Violeta"]].map(([c, n]) => el("button", { class: "fig-bt", onclick: e => { cor = c; e.currentTarget.parentNode.querySelectorAll(".fig-bt").forEach(b => b.classList.remove("on")); e.currentTarget.classList.add("on"); atualiza(); } }, n))),
    el("div", { class: "fig-rot" }, "PRÉVIA (compilada)"), pv, pre);
  const bInserir = el("button", { class: "bt-prim", onclick: async () => {
    const c = gerarOptica(itens, cor).replace(/\n/g, "\n  ");
    inserirTexto(`\\begin{figure}[htbp]\n  \\centering\n  ${c}\n  \\caption{Montagem experimental.}\n  \\label{fig:montagem}\n\\end{figure}`);
    await garantirPacote("tikz"); await garantirPreambulo("\\usetikzlibrary{optics}", /\\usetikzlibrary\{[^}]*optics/); J.fechar();
  } }, "Inserir no texto");
  J.botoes.append(bInserir);
  desenhaLista(); atualiza();
}

// ------------------------------------------------------------ GRÁFICO A PARTIR DE DADOS (pgfplots)
function lerTabela(txt) {
  const linhas = txt.replace(/\r/g, "").split("\n").filter(l => l.trim() && !/^\s*[#%]/.test(l));
  if (!linhas.length) return null;
  const amostra = linhas.slice(0, 5).join("\n");
  const sep = amostra.includes("\t") ? "tab" : amostra.includes(";") ? "semicolon" : (amostra.split("\n")[0].includes(",") && !/\d,\d/.test(amostra.replace(/,\s/g, ""))) ? "comma" : (amostra.includes(",") && !amostra.includes(" ") ? "comma" : "space");
  const rx = { tab: /\t/, semicolon: /;/, comma: /,/, space: /\s+/ }[sep];
  const cols = linhas[0].trim().split(rx).map(s => s.trim().replace(/^"|"$/g, ""));
  const temCab = cols.some(c => isNaN(parseFloat(c.replace(",", "."))));
  const virgulaDecimal = sep !== "comma" && /\d,\d/.test(amostra);
  return { sep, cabecalho: temCab ? cols : cols.map((_, i) => "col" + (i + 1)), temCab, virgulaDecimal, n: linhas.length - (temCab ? 1 : 0) };
}
export function abrirGrafico(ctx) {
  const { P, el, api, enc, aviso, inserirTexto, garantirPacote, garantirPreambulo, salvarTexto } = ctx;
  const J = janela(ctx, "Gráfico a partir de dados (pgfplots)", 1000);
  const S = { arquivo: "", info: null, x: 0, ys: [1], estilo: "linhas", xl: "", yl: "", logy: false, legenda: true, largura: "0.8\\linewidth" };
  const dados = (P.arvore || []).filter(i => !i.pasta && /\.(csv|dat|txt|tsv)$/i.test(i.caminho)).map(i => i.caminho);
  const sel = el("select", { class: "campo" }, el("option", { value: "" }, dados.length ? "Escolha um arquivo de dados do projeto…" : "Nenhum arquivo .csv/.dat no projeto"), ...dados.map(d => el("option", { value: d }, d)));
  const colar = el("button", { class: "bt" }, "Colar dados do Excel/Origin");
  const opcoes = el("div", { style: "display:flex;flex-direction:column;gap:10px" });
  const pv = caixaPrevia(el);
  const pre = el("pre", { class: "fig-codigo", style: "max-height:200px" });
  J.corpo.append(el("div", { style: "display:flex;gap:8px;flex-wrap:wrap" }, sel, colar), opcoes, el("div", { class: "fig-rot" }, "PRÉVIA (compilada)"), pv, pre);
  const carregar = async caminho => {
    S.arquivo = caminho;
    try { const txt = await api(P.base + "/arquivo?caminho=" + enc(caminho)); S.info = lerTabela(String(txt)); S.x = 0; S.ys = S.info && S.info.cabecalho.length > 1 ? [1] : []; } catch (e) { aviso(e.message); }
    desenhaOpcoes(); atualiza();
  };
  sel.onchange = () => sel.value && carregar(sel.value);
  colar.onclick = () => {
    const ta = el("textarea", { class: "campo", rows: 10, placeholder: "Copie as colunas no Excel ou no Origin (com o cabeçalho) e cole aqui" });
    const nome = el("input", { class: "campo", value: "dados/medidas.csv", style: "font-family:var(--mono)" });
    const f2 = el("div", { class: "fundo-modal", style: "z-index:65" }, el("div", { class: "modal" }, el("h2", {}, "Colar dados"), ta, el("label", { class: "fig-campo" }, "Salvar no projeto como", nome),
      el("div", { class: "botoes" }, el("button", { class: "bt", onclick: () => f2.remove() }, "Cancelar"), el("button", { class: "bt-prim", onclick: async () => {
        if (!ta.value.trim()) return;
        const txt = ta.value.replace(/\r/g, "").split("\n").map(l => l.split("\t").map(c => c.trim()).join(";")).join("\n");
        await salvarTexto(nome.value.trim(), txt);
        f2.remove();
        sel.append(el("option", { value: nome.value.trim(), selected: true }, nome.value.trim()));
        carregar(nome.value.trim());
      } }, "Salvar e usar"))));
    document.body.append(f2); ta.focus();
  };
  const codigo = () => {
    if (!S.info || !S.ys.length) return "% Escolha o arquivo de dados e as colunas.";
    const c = S.info.cabecalho, sepOpt = S.info.sep === "space" ? "" : `, col sep=${S.info.sep}`;
    const ref = i => S.info.temCab ? c[i] : i;
    const est = { linhas: "mark=none", pontos: "only marks, mark size=1.5pt", ambos: "mark size=1.2pt" }[S.estilo];
    const L = ["\\begin{tikzpicture}", "  \\begin{axis}[", `    width=${S.largura},`, `    xlabel={${S.xl || c[S.x]}},`, `    ylabel={${S.yl || (S.ys.length === 1 ? c[S.ys[0]] : "")}},`];
    if (S.logy) L.push("    ymode=log,");
    if (S.legenda && S.ys.length > 1) L.push("    legend pos=north east,");
    L.push("    grid=major, grid style={gray!20},", "  ]");
    for (const y of S.ys) {
      L.push(`    \\addplot+[${est}] table[x${S.info.temCab ? "" : " index"}=${ref(S.x)}, y${S.info.temCab ? "" : " index"}=${ref(y)}${sepOpt}${S.info.virgulaDecimal ? ", /pgf/number format/read comma as period" : ""}] {${S.arquivo}};`);
      if (S.legenda && S.ys.length > 1) L.push(`    \\addlegendentry{${c[y]}}`);
    }
    L.push("  \\end{axis}", "\\end{tikzpicture}");
    return L.join("\n");
  };
  let t;
  const atualiza = () => { const cod = codigo(); pre.textContent = cod; if (S.info && S.ys.length) { clearTimeout(t); t = setTimeout(() => previa(ctx, pv, cod, "\\usepackage{pgfplots}\n\\pgfplotsset{compat=1.18}", 520), 800); } };
  function desenhaOpcoes() {
    opcoes.innerHTML = "";
    if (!S.info) return;
    const c = S.info.cabecalho;
    const xs = el("select", { class: "campo", style: "width:auto" }, ...c.map((n, i) => el("option", { value: i, selected: i === S.x }, n)));
    xs.onchange = () => { S.x = +xs.value; atualiza(); };
    const ys = el("span", { class: "fig-linha" }, ...c.map((n, i) => el("button", { class: "fig-bt" + (S.ys.includes(i) ? " on" : ""), onclick: e => { S.ys = S.ys.includes(i) ? S.ys.filter(k => k !== i) : [...S.ys, i]; e.currentTarget.classList.toggle("on"); atualiza(); } }, n)));
    const xl = el("input", { class: "campo", placeholder: c[S.x], value: S.xl }); xl.oninput = () => { S.xl = xl.value; atualiza(); };
    const yl = el("input", { class: "campo", placeholder: "rótulo do eixo y", value: S.yl }); yl.oninput = () => { S.yl = yl.value; atualiza(); };
    const bt = (txt, on, f) => el("button", { class: "fig-bt" + (on ? " on" : ""), onclick: () => { f(); desenhaOpcoes(); atualiza(); } }, txt);
    opcoes.append(el("div", { class: "dica", style: "margin:0" }, `${S.info.n} linhas · separador: ${S.info.sep}${S.info.virgulaDecimal ? " · vírgula decimal" : ""}${S.info.temCab ? "" : " · sem cabeçalho"}`),
      el("div", { class: "fig-linha", style: "align-items:center" }, el("span", { class: "dica", style: "margin:0" }, "Eixo x:"), xs, el("span", { class: "dica", style: "margin:0 0 0 10px" }, "Curvas (y):"), ys),
      el("div", { class: "fig-2" }, el("label", { class: "fig-campo" }, "Rótulo do eixo x (aceita $…$)", xl), el("label", { class: "fig-campo" }, "Rótulo do eixo y", yl)),
      el("div", { class: "fig-linha" }, bt("Linhas", S.estilo === "linhas", () => (S.estilo = "linhas")), bt("Pontos", S.estilo === "pontos", () => (S.estilo = "pontos")), bt("Linhas e pontos", S.estilo === "ambos", () => (S.estilo = "ambos")),
        bt(S.logy ? "Eixo y logarítmico" : "Eixo y linear", S.logy, () => (S.logy = !S.logy)), bt("Legenda", S.legenda, () => (S.legenda = !S.legenda))));
  }
  J.botoes.append(el("button", { class: "bt-prim", onclick: async () => {
    if (!S.info || !S.ys.length) return aviso("Escolha os dados e pelo menos uma curva.");
    inserirTexto(`\\begin{figure}[htbp]\n  \\centering\n  ${codigo().replace(/\n/g, "\n  ")}\n  \\caption{} % TODO: escrever a legenda\n  \\label{fig:grafico-${Date.now().toString(36).slice(-4)}}\n\\end{figure}`);
    await garantirPacote("pgfplots"); await garantirPreambulo("\\pgfplotsset{compat=1.18}", /\\pgfplotsset\{[^}]*compat/); J.fechar();
  } }, "Inserir no texto"));
}

// ------------------------------------------------------------ COLAR DO WORD
const GREGO = { "α": "alpha", "β": "beta", "γ": "gamma", "δ": "delta", "ε": "varepsilon", "θ": "theta", "λ": "lambda", "μ": "mu", "ν": "nu", "π": "pi", "ρ": "rho", "σ": "sigma", "τ": "tau", "φ": "phi", "χ": "chi", "ψ": "psi", "ω": "omega", "Δ": "Delta", "Ω": "Omega", "Σ": "Sigma", "Φ": "Phi", "Γ": "Gamma", "Λ": "Lambda", "Ψ": "Psi" };
export function converterWord(txt, { unidades = false } = {}) {
  let s = txt.replace(/\r\n?/g, "\n").replace(/\u00a0/g, " ").replace(/\t/g, " ");
  const guardados = [];
  if (unidades) s = converterUnidades(s).replace(/\\SI\{[^}]*\}\{[^}]*\}/g, m => "\u0001" + (guardados.push(m) - 1) + "\u0001");
  s = s.replace(/\\/g, "\u0000").replace(/([#$%&_{}])/g, "\\$1").replace(/\u0000/g, "\\textbackslash{}").replace(/~/g, "\\textasciitilde{}").replace(/\^/g, "\\textasciicircum{}");
  s = s.replace(/[“”]/g, (m, i, all) => (m === "“" ? "``" : "''")).replace(/"([^"\n]*)"/g, "``$1''").replace(/‘/g, "`").replace(/’/g, "'");
  s = s.replace(/—/g, "---").replace(/–/g, "--").replace(/…/g, "\\ldots{}").replace(/°C/g, "\\textdegree{}C").replace(/°/g, "\\textdegree{}").replace(/µ/g, "$\\mu$");
  s = s.replace(/×/g, "$\\times$").replace(/±/g, "$\\pm$").replace(/≈/g, "$\\approx$").replace(/≤/g, "$\\leq$").replace(/≥/g, "$\\geq$").replace(/→/g, "$\\rightarrow$").replace(/∞/g, "$\\infty$");
  s = s.replace(/²/g, "\\textsuperscript{2}").replace(/³/g, "\\textsuperscript{3}").replace(/¹/g, "\\textsuperscript{1}").replace(/₂/g, "\\textsubscript{2}").replace(/₃/g, "\\textsubscript{3}");
  s = s.replace(/[αβγδεθλμνπρστφχψωΔΩΣΦΓΛΨ]/g, c => "$\\" + GREGO[c] + "$");
  // listas
  const linhas = s.split("\n"), out = [];
  let lista = null;
  for (const l of linhas) {
    const mb = /^\s*[•◦▪●\-–*]\s+(.*)$/.exec(l), mn = /^\s*\d+[.)]\s+(.*)$/.exec(l);
    const tipo = mb ? "itemize" : mn ? "enumerate" : null;
    if (tipo !== lista) { if (lista) out.push(`\\end{${lista}}`); if (tipo) out.push(`\\begin{${tipo}}`); lista = tipo; }
    out.push(tipo ? "  \\item " + (mb || mn)[1] : l);
  }
  if (lista) out.push(`\\end{${lista}}`);
  s = out.join("\n").replace(/\n{3,}/g, "\n\n");
  return s.replace(/\u0001(\d+)\u0001/g, (m, i) => guardados[+i]);
}
export function abrirWord(ctx) {
  const { el, inserirTexto } = ctx;
  const J = janela(ctx, "Colar texto do Word", 1000);
  const ent = el("textarea", { class: "campo", rows: 10, placeholder: "Cole aqui o texto copiado do Word, do Google Docs ou de um PDF" });
  const sai = el("pre", { class: "fig-codigo", style: "white-space:pre-wrap;max-height:260px" });
  const un = el("input", { type: "checkbox", checked: true });
  const atualiza = () => (sai.textContent = converterWord(ent.value, { unidades: un.checked }));
  ent.oninput = atualiza; un.onchange = atualiza;
  J.corpo.append(el("p", { class: "dica", style: "margin:0" }, "Converte aspas, travessões, %, &, _, $, símbolos (°, ×, ±, ², letras gregas) e listas com marcadores ou números para LaTeX."),
    ent, el("label", { class: "linha-check" }, un, "Converter também números com unidade (1064 nm → \\SI{1064}{\\nano\\meter})"),
    el("div", { class: "fig-rot" }, "RESULTADO EM LATEX"), sai);
  J.botoes.append(el("button", { class: "bt-prim", onclick: async () => {
    if (!ent.value.trim()) return;
    const t = converterWord(ent.value, { unidades: un.checked });
    inserirTexto(t, t.includes("\n"));
    if (un.checked && t.includes("\\SI{")) await ctx.garantirPacote("siunitx");
    J.fechar();
  } }, "Inserir no texto"));
  ent.focus();
}

// ------------------------------------------------------------ UNIDADES (siunitx)
const PREF = { f: "\\femto", p: "\\pico", n: "\\nano", "µ": "\\micro", "μ": "\\micro", u: "\\micro", m: "\\milli", c: "\\centi", d: "\\deci", k: "\\kilo", M: "\\mega", G: "\\giga", T: "\\tera" };
const UNID = { m: "\\meter", s: "\\second", g: "\\gram", W: "\\watt", J: "\\joule", Hz: "\\hertz", N: "\\newton", V: "\\volt", A: "\\ampere", K: "\\kelvin", Pa: "\\pascal", eV: "\\electronvolt", mol: "\\mole", L: "\\liter", rad: "\\radian", C: "\\coulomb", T: "\\tesla", "Ω": "\\ohm", ohm: "\\ohm", M: "\\molar" };
function unidadeSimples(u) {
  let exp = "";
  const me = /^(.+?)(?:\^?(-?\d)|([²³]))$/.exec(u);
  if (me && !/^\d+$/.test(me[1])) { u = me[1]; const e = me[2] || (me[3] === "²" ? "2" : "3"); exp = e === "2" ? "\\squared" : e === "3" ? "\\cubed" : `\\tothe{${e}}`; }
  if (u === "°C") return "\\degreeCelsius";
  if (u === "°") return "\\degree";
  if (u === "%") return "\\percent";
  if (UNID[u] && !(u.length === 1 && PREF[u] && u !== "m" && u !== "T")) return UNID[u] + exp;
  for (const [p, mp] of Object.entries(PREF)) if (u.startsWith(p) && UNID[u.slice(p.length)]) return mp + UNID[u.slice(p.length)] + exp;
  if (UNID[u]) return UNID[u] + exp;
  return null;
}
function unidadeComposta(u) {
  const partes = u.split("/");
  const r = [];
  for (let i = 0; i < partes.length; i++) {
    const subs = partes[i].split(/[·.*]/).filter(Boolean);
    for (const s of subs) { const x = unidadeSimples(s); if (!x) return null; r.push((i > 0 ? "\\per" : "") + x); }
  }
  return r.join("");
}
export function converterUnidades(txt) {
  const rx = /(^|[\s(~])(-?\d+(?:[.,]\d+)?(?:\s?[x×]\s?10\^?\{?(-?\d+)\}?)?)(?:\s|~)?((?:°C|°|%|[a-zA-ZµμΩ]{1,4}[²³]?(?:\^?-?\d)?)(?:\/[a-zA-ZµμΩ]{1,4}[²³]?(?:\^?-?\d)?)*)(?=$|[\s.,;:)!?~])/g;
  return txt.replace(rx, (m, pre, num, exp10, un) => {
    const u = unidadeComposta(un);
    if (!u) return m;
    let n = num.replace(/\s?[x×]\s?10\^?\{?(-?\d+)\}?/, "e$1");
    return pre + `\\SI{${n}}{${u}}`;
  });
}

// ------------------------------------------------------------ SIGLAS (pacote acronym)
export function abrirSiglas(ctx) {
  const { P, el, aviso, inserirTexto, garantirPacote, garantirPreambulo, atualizarSimbolos } = ctx;
  const J = janela(ctx, "Siglas", 640);
  const lista = el("div");
  const sig = el("input", { class: "campo", placeholder: "PO", style: "width:120px" });
  const sigl = el("input", { class: "campo", placeholder: "pinça óptica" });
  const desenha = () => {
    lista.innerHTML = "";
    const s = (P.simb && P.simb.siglas) || [];
    if (!s.length) lista.append(el("p", { class: "dica" }, "Nenhuma sigla definida ainda."));
    for (const x of s) lista.append(el("div", { class: "ref-item", onclick: () => { inserirTexto("\\ac{" + x.sigla + "}", false); J.fechar(); } },
      el("div", { style: "flex:1" }, el("div", { class: "k" }, x.sigla), el("div", { class: "ti" }, x.longa)), el("span", { class: "dica", style: "margin:0" }, "inserir \\ac")));
  };
  J.corpo.append(el("p", { class: "dica", style: "margin:0" }, "Defina a sigla uma vez. No texto, use \\ac{PO}: na primeira vez aparece “pinça óptica (PO)” e depois só “PO”. Toque numa sigla para inserir. No editor, \\ac{ também sugere as siglas."),
    el("div", { style: "display:flex;gap:8px;align-items:flex-end;flex-wrap:wrap" }, el("label", { class: "fig-campo" }, "Sigla", sig), el("label", { class: "fig-campo", style: "flex:1" }, "Significado", sigl),
      el("button", { class: "bt", onclick: async () => {
        const a = sig.value.trim(), b = sigl.value.trim();
        if (!a || !b) return aviso("Preencha a sigla e o significado.");
        await garantirPacote("acronym");
        await garantirPreambulo(`\\acrodef{${a}}{${b}}`, new RegExp("\\\\acrodef\\{" + a.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\}"));
        sig.value = ""; sigl.value = "";
        setTimeout(async () => { await atualizarSimbolos(); desenha(); }, 1600);
        aviso(`Sigla ${a} definida no preâmbulo.`);
      } }, "Definir")),
    el("div", { class: "fig-rot" }, "SIGLAS DO PROJETO"), lista);
  desenha();
}
