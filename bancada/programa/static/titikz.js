// TiTikz — editor de figuras TikZ da Bancada TeX: desenhe e receba o código ao vivo (e vice-versa).
import * as N from "./tikz-nucleo.js";
import * as M from "./tikz-mat.js";
import { PECAS, CATEGORIAS, MONTAGENS, parPadrao, ESPESSURAS, TRACOS } from "./tikz-pecas.js";
import { miniaturaPdf } from "./pdf.js";
import { PRESETS_FUNCOES } from "./titikz-presets.js";

let C = null; // contexto vindo do app (el, api, post, aviso, modal, copiar, katex, CM...)
const S = {
  objs: [], sel: new Set(), ferr: "sel", zoom: 64, ox: 220, oy: 300, grade: 0.25, encaixe: true, rasc: null, figOpts: N.OPCOES_FIG,
  hist: [], refazer: [], mapa: [], nome: "", pasta: "Geral", modo: "livre", aoInserir: null, peca: null, rotAuto: true, vista: "ambos",
  pacotes: [], pacotesCarregados: {},
};
let R = {}; // elementos da interface
const enc = encodeURIComponent;
const TOL = 12; // px
const GREGAS = ["\\alpha", "\\beta", "\\gamma", "\\theta", "\\varphi", "\\psi", "\\delta", "\\epsilon"];

// ======================================================================= abrir / fechar
export async function abrirTiTikz(ctx, { codigo = null, aoInserir = null, rotuloInserir = "Inserir no documento", nome = "", pasta = "Geral" } = {}) {
  C = ctx;
  S.modo = aoInserir ? "doc" : "livre";
  S.aoInserir = aoInserir;
  S.nome = nome; S.pasta = pasta;
  montar(rotuloInserir);
  S.hist = []; S.refazer = []; S.sel = new Set(); S.rasc = null; S.ferr = "sel";
  let txt = codigo;
  if (txt == null && S.modo === "livre") { try { txt = localStorage.getItem("titikz:rascunho"); } catch { txt = null; } }
  carregarCodigo(txt || "", true);
  ajustarVista();
  desenharFerramentas();
  carregarPacotes();
  window.__titikz = { codigo: codigoAtual, estado: S, carregar: t => { guardar(); carregarCodigo(t); ajustarVista(); } };
}
export function fecharTiTikz() {
  if (R.raiz) R.raiz.remove();
  R = {};
  document.removeEventListener("keydown", teclado, true);
}
function carregarCodigo(txt, inicial = false) {
  S.sel = new Set();
  if (!txt.trim()) { S.objs = []; S.figOpts = N.OPCOES_FIG; regenerarCodigo(); desenhar(); return; }
  const r = N.lerCodigo(txt);
  S.objs = r.objs; S.figOpts = r.figOpts != null ? r.figOpts : N.OPCOES_FIG; S.mapa = r.mapa;
  setCodigo(txt, true);
  if (!inicial) desenhar();
  else desenhar();
}

// ======================================================================= montagem da tela
const FERRAMENTAS = [
  ["sel", "Selecionar", "M5 3l14 9-6 1.5L10 20z"], ["ponto", "Ponto", "C"], ["seg", "Segmento", "M4 20L20 4"], ["seta", "Seta", "M4 20L19 5M12 5h7v7"],
  ["poli", "Polilinha", "M3 18l6-10 5 7 7-11"], ["poligono", "Polígono", "M12 3l9 7-3.5 10h-11L3 10z"], ["circ", "Círculo", "O"], ["elipse", "Elipse", "E"],
  ["ret", "Retângulo", "M4 6h16v12H4z"], ["arco", "Arco", "M4 18A10 10 0 0 1 20 10"], ["angulo", "Ângulo", "M4 20h16M4 20L16 6M10 20a6 6 0 0 0-2.4-4.8"],
  ["altura", "Altura", "M3 20h18M12 20V5M12 17h3v3"], ["curva", "Mão livre", "M3 17c3-9 6 4 9-3s5-6 9-4"], ["texto", "Texto", "T"], ["lig", "Ligação", "M4 7h6v4H4zM14 13h6v4h-6zM10 9l4 6"],
];
function svgIcone(d) {
  if (d === "C") return `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3.2" fill="currentColor"/></svg>`;
  if (d === "O") return `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>`;
  if (d === "E") return `<svg viewBox="0 0 24 24"><ellipse cx="12" cy="12" rx="9" ry="5.5" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>`;
  if (d === "T") return `<svg viewBox="0 0 24 24"><text x="12" y="18" text-anchor="middle" font-size="17" font-family="Georgia,serif" fill="currentColor">T</text></svg>`;
  return `<svg viewBox="0 0 24 24"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}
function montar(rotuloInserir) {
  fecharTiTikz();
  const { el } = C;
  const raiz = el("div", { class: "tt", id: "titikz" });
  const nome = el("input", { class: "tt-nome", value: S.nome, placeholder: "nome da figura", "aria-label": "Nome da figura" });
  nome.oninput = () => (S.nome = nome.value.trim());
  const bDes = el("button", { class: "on", "data-v": "desenho" }, "Desenho"), bCod = el("button", { "data-v": "codigo" }, "Código");
  const alt = el("div", { class: "tt-alternar" }, bDes, bCod);
  alt.onclick = e => { const v = e.target.dataset.v; if (!v) return; S.vista = v; raiz.dataset.vista = v; alt.querySelectorAll("button").forEach(b => b.classList.toggle("on", b === e.target)); if (v === "codigo") R.cm.requestMeasure(); else desenhar(); };
  const topo = el("header", { class: "tt-topo" },
    el("button", { class: "tt-ic", title: "Voltar", "aria-label": "Voltar", onclick: sair }, "←"),
    el("span", { class: "tt-marca" }, el("span", { class: "tt-logo", html: '<svg viewBox="0 0 24 24"><path d="M12 3L3 20h18z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/><circle cx="12" cy="3.5" r="2" fill="currentColor"/><circle cx="3.5" cy="19.5" r="2" fill="currentColor"/><circle cx="20.5" cy="19.5" r="2" fill="currentColor"/></svg>' }), "TiTikz"),
    nome, alt, el("span", { class: "tt-esp" }),
    el("button", { class: "tt-ic tt-hist", title: "Desfazer (Ctrl+Z)", "aria-label": "Desfazer", onclick: desfazer }, "↶"),
    el("button", { class: "tt-ic tt-hist", title: "Refazer (Ctrl+Y)", "aria-label": "Refazer", onclick: refazerAcao }, "↷"),
    el("button", { class: "bt-escuro tt-prev", title: "Compilar a figura com o LaTeX de verdade", onclick: previaReal }, "Prévia real"),
    el("button", { class: "bt-escuro tt-bib", onclick: abrirBiblioteca }, "Biblioteca"),
    el("button", { class: "tt-ic", title: "Mais opções", "aria-label": "Mais opções", onclick: menuMais }, "⋮"),
    S.modo === "doc" ? el("button", { class: "bt-prim", onclick: inserirNoDocumento }, rotuloInserir) : el("button", { class: "bt-prim", onclick: () => salvarNaBiblioteca() }, "Salvar"));
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", "tt-svg");
  const rotulos = el("div", { class: "tt-rotulos" });
  const coord = el("div", { class: "tt-coord" }, "x 0 · y 0");
  const zoomTxt = el("span", {}, "100%");
  const zoom = el("div", { class: "tt-zoom" }, el("button", { onclick: () => zoomEm(1 / 1.25), "aria-label": "Diminuir zoom" }, "−"), zoomTxt, el("button", { onclick: () => zoomEm(1.25), "aria-label": "Aumentar zoom" }, "+"), el("button", { onclick: ajustarVista, title: "Mostrar tudo", "aria-label": "Mostrar tudo" }, "⤢"));
  const grade = el("select", { class: "tt-grade", title: "Malha de encaixe" }, ...[["0", "sem encaixe"], ["0.1", "malha 0,1"], ["0.25", "malha 0,25"], ["0.5", "malha 0,5"], ["1", "malha 1"]].map(([v, t]) => el("option", { value: v, selected: +v === S.grade }, t)));
  grade.onchange = () => { S.grade = +grade.value; S.encaixe = S.grade > 0; desenhar(); };
  const dica = el("div", { class: "tt-dica", hidden: true });
  const cartao = el("div", { class: "tt-cartao", hidden: true });
  const tela = el("div", { class: "tt-tela" }, svg, rotulos, coord, el("div", { class: "tt-cantos" }, grade, zoom), dica, cartao);
  const cmHost = el("div", { class: "tt-cm" });
  const avisos = el("div", { class: "tt-avisos" });
  const teclas = el("div", { class: "tt-teclas" }, ...["\\", "{ }", "[ ]", "( )", "$", "--", ";", "\\draw", "\\node", "\\fill"].map(t => el("button", { onmousedown: e => e.preventDefault(), onclick: () => teclaCodigo(t) }, t)));
  const painelCod = el("div", { class: "tt-codigo" },
    el("div", { class: "tt-cod-topo" }, el("b", {}, "Código TikZ"), el("span", { class: "tt-vivo" }, "● ao vivo"), el("span", { class: "tt-esp" }),
      el("button", { class: "bt", onclick: colarTikz }, "Colar TikZ"), el("button", { class: "bt-prim", onclick: () => C.copiar(codigoAtual()).then(() => C.aviso("Código copiado.")) }, "Copiar")),
    cmHost, teclas, avisos);
  const divisor = el("div", { class: "tt-divisor" });
  const corpo = el("div", { class: "tt-corpo" }, tela, divisor, painelCod);
  const ferr = el("nav", { class: "tt-ferramentas", "aria-label": "Ferramentas" });
  raiz.append(topo, corpo, ferr);
  raiz.dataset.vista = "desenho";
  document.body.append(raiz);
  R = { raiz, svg, rotulos, coord, zoomTxt, dica, cartao, tela, cmHost, avisos, ferr, nome, corpo, divisor };
  // editor de código
  const ATUAL = C.CM.Annotation.define();
  R.ATUAL = ATUAL;
  const efLinhas = C.CM.StateEffect.define();
  const campoLinhas = C.CM.StateField.define({
    create: () => C.CM.Decoration.none,
    update(v, tr) { for (const e of tr.effects) if (e.is(efLinhas)) return e.value; return v.map(tr.changes); },
    provide: f => C.CM.EditorView.decorations.from(f),
  });
  R.efLinhas = efLinhas;
  let timer = null;
  R.cm = new C.CM.EditorView({
    parent: cmHost,
    state: C.CM.EditorState.create({ doc: "", extensions: [C.CM.lineNumbers(), C.CM.history(), C.CM.keymap.of([...C.CM.defaultKeymap, ...C.CM.historyKeymap]), C.LANG, C.CM.syntaxHighlighting(C.ESTILO), C.CM.EditorView.lineWrapping, campoLinhas,
      C.CM.EditorView.updateListener.of(u => {
        if (!u.docChanged || u.transactions.some(t => t.annotation(ATUAL))) return;
        clearTimeout(timer); timer = setTimeout(() => codigoEditado(), 550);
      }),
      C.CM.EditorView.domEventHandlers({ mouseup: (e, v) => { const pos = v.posAtCoords({ x: e.clientX, y: e.clientY }); if (pos == null) return; selecionarPorLinha(v.state.doc.lineAt(pos).number); } }),
    ] }),
  });
  // eventos da tela
  svg.addEventListener("pointerdown", baixo);
  svg.addEventListener("pointermove", mover);
  svg.addEventListener("pointerup", cima);
  svg.addEventListener("pointercancel", cima);
  svg.addEventListener("wheel", roda, { passive: false });
  svg.addEventListener("dblclick", e => { if (S.rasc && (S.ferr === "poli" || S.ferr === "poligono")) { e.preventDefault(); concluirPoli(); } });
  new ResizeObserver(() => desenhar()).observe(tela);
  document.addEventListener("keydown", teclado, true);
  divisor.addEventListener("pointerdown", e => {
    divisor.setPointerCapture(e.pointerId);
    const r0 = corpo.getBoundingClientRect();
    const mv = ev => { const w = Math.max(260, Math.min(r0.right - ev.clientX, r0.width - 320)); painelCod.style.flexBasis = w + "px"; };
    const up = () => { divisor.removeEventListener("pointermove", mv); divisor.removeEventListener("pointerup", up); desenhar(); };
    divisor.addEventListener("pointermove", mv); divisor.addEventListener("pointerup", up);
  });
}
function sair() {
  if (S.modo === "livre") { try { localStorage.setItem("titikz:rascunho", codigoAtual()); } catch { /* */ } }
  fecharTiTikz();
  if (C.aoSair) C.aoSair();
}

// ======================================================================= ferramentas
function desenharFerramentas() {
  const { el } = C;
  R.ferr.innerHTML = "";
  for (const [id, nome, ic] of FERRAMENTAS) {
    R.ferr.append(el("button", { class: "tt-f" + (S.ferr === id ? " on" : ""), title: nome, onclick: () => escolherFerramenta(id) }, el("span", { html: svgIcone(ic) }), el("small", {}, nome)));
  }
  R.ferr.append(el("span", { class: "tt-sep" }),
    el("button", { class: "tt-f tt-grande" + (S.ferr === "peca" ? " on" : ""), onclick: abrirPecas }, el("span", { html: svgIcone("M4 4h7v7H4zM13 13h7v7h-7zM16.5 4l3.5 6h-7z") }), el("small", {}, "Peças")),
    el("button", { class: "tt-f tt-grande", onclick: () => abrirGrafico() }, el("span", { html: svgIcone("M3 20h18M4 20V3M5 17c3-10 6-10 8-4s4 5 7-6") }), el("small", {}, "Gráfico")),
    el("button", { class: "tt-f tt-grande", onclick: () => abrirFeixe() }, el("span", { html: svgIcone("M12 12m-8 0a8 8 0 1 0 16 0a8 8 0 1 0-16 0M12 12m-4 0a4 4 0 1 0 8 0a4 4 0 1 0-8 0") }), el("small", {}, "Feixes")));
}
const DICAS = {
  ponto: "Toque para marcar um ponto.", seg: "Arraste, ou toque no início e depois no fim.", seta: "Arraste, ou toque no início e depois no fim.",
  poli: "Toque em cada vértice. Toque duas vezes (ou em Concluir) para terminar.", poligono: "Toque em cada vértice. Toque no primeiro vértice (ou em Concluir) para fechar.",
  circ: "Toque no centro e arraste até o raio.", elipse: "Toque no centro e arraste até um canto.", ret: "Arraste de um canto ao outro.",
  arco: "Toque no centro, depois no início e no fim do arco.", angulo: "Toque num ponto de um lado, no vértice e num ponto do outro lado.",
  altura: "Toque no vértice e depois no lado (segmento) que serve de base.", curva: "Desenhe com o dedo ou a caneta.", texto: "Toque onde o texto vai ficar.",
  lig: "Toque no primeiro texto e depois no segundo.", peca: "Toque no desenho para colocar a peça.",
};
function escolherFerramenta(id) {
  S.ferr = id; S.rasc = null;
  if (id !== "peca") S.peca = null;
  desenharFerramentas(); mostrarDica(); desenhar();
}
function mostrarDica(extra) {
  const d = R.dica;
  if (S.ferr === "sel" && !extra) { d.hidden = true; return; }
  d.hidden = false; d.innerHTML = "";
  d.append(C.el("span", {}, extra || DICAS[S.ferr] || ""));
  if ((S.ferr === "poli" || S.ferr === "poligono") && S.rasc) d.append(C.el("button", { class: "bt-prim", onclick: concluirPoli }, "Concluir"));
  if (S.ferr !== "sel") d.append(C.el("button", { class: "bt", onclick: () => escolherFerramenta("sel") }, "Cancelar"));
}

// ======================================================================= histórico e sincronia com o código
const snap = () => JSON.stringify({ objs: S.objs, figOpts: S.figOpts });
function guardar() { S.hist.push(snap()); if (S.hist.length > 120) S.hist.shift(); S.refazer = []; }
function restaurarEstado(s) { const o = JSON.parse(s); S.objs = o.objs; S.figOpts = o.figOpts; S.sel = new Set([...S.sel].filter(id => S.objs.some(x => x.id === id))); regenerarCodigo(); desenhar(); }
function desfazer() { if (!S.hist.length) return; S.refazer.push(snap()); restaurarEstado(S.hist.pop()); }
function refazerAcao() { if (!S.refazer.length) return; S.hist.push(snap()); restaurarEstado(S.refazer.pop()); }
function codigoAtual() { return R.cm ? R.cm.state.doc.toString() : ""; }
function setCodigo(txt, manterMapa = false) {
  if (!R.cm) return;
  const atual = R.cm.state.doc.toString();
  if (atual !== txt) R.cm.dispatch({ changes: { from: 0, to: atual.length, insert: txt }, annotations: R.ATUAL.of(true) });
  if (!manterMapa) { /* mapa atualizado por quem chamou */ }
  realcarLinhas();
  avisosCodigo();
}
function regenerarCodigo() {
  const r = N.gerarCodigo(S.objs, S.figOpts);
  S.mapa = r.mapa;
  setCodigo(r.codigo, true);
  if (S.modo === "livre") { try { localStorage.setItem("titikz:rascunho", r.codigo); } catch { /* */ } }
}
function codigoEditado() {
  const txt = codigoAtual();
  const idx = S.objs.map((o, i) => (S.sel.has(o.id) ? i : -1)).filter(i => i >= 0);
  const r = N.lerCodigo(txt);
  S.hist.push(snap());
  S.objs = r.objs; S.mapa = r.mapa; if (r.figOpts != null) S.figOpts = r.figOpts;
  S.sel = new Set(idx.map(i => S.objs[i] && S.objs[i].id).filter(Boolean));
  desenhar(); realcarLinhas(); avisosCodigo();
}
function avisosCodigo() {
  if (!R.avisos) return;
  const brutos = S.objs.filter(o => o.t === "bruto" && o.codigo.replace(/%[^\n]*/g, "").trim());
  R.avisos.innerHTML = "";
  if (brutos.length) R.avisos.append(C.el("div", { class: "tt-aviso" }, `${brutos.length} trecho(s) que o TiTikz ainda não edita pelo desenho: ficam guardados intactos e aparecem pela prévia compilada.`));
  const req = N.requisitos(codigoAtual());
  const libs = req.bibliotecas.length ? " · bibliotecas: " + req.bibliotecas.join(", ") : "";
  R.avisos.append(C.el("div", { class: "tt-req" }, "Pacotes: " + req.pacotes.join(", ") + libs));
}
function realcarLinhas() {
  if (!R.cm) return;
  const doc = R.cm.state.doc, deco = [];
  for (const m of S.mapa) if (S.sel.has(m.id)) for (let l = m.l0; l <= Math.min(m.l1, doc.lines); l++) deco.push(C.CM.Decoration.line({ class: "tt-linha-sel" }).range(doc.line(l).from));
  R.cm.dispatch({ effects: R.efLinhas.of(C.CM.Decoration.set(deco, true)) });
  const m = S.mapa.find(x => S.sel.has(x.id));
  if (m && m.l0 <= doc.lines && S.vista !== "desenho" || (m && R.raiz.dataset.vista !== "codigo" && window.innerWidth > 900)) {
    try { R.cm.dispatch({ effects: C.CM.EditorView.scrollIntoView(doc.line(Math.min(m.l0, doc.lines)).from, { y: "center" }) }); } catch { /* */ }
  }
}
function selecionarPorLinha(n) {
  const m = S.mapa.find(x => n >= x.l0 && n <= x.l1);
  S.sel = m ? new Set([m.id]) : new Set();
  desenhar(); realcarLinhas(true);
}
function mudou() { regenerarCodigo(); desenhar(); }
function teclaCodigo(t) {
  const v = R.cm, r = v.state.selection.main;
  const par = { "{ }": ["{", "}"], "[ ]": ["[", "]"], "( )": ["(", ")"] }[t];
  if (par) v.dispatch({ changes: { from: r.from, to: r.to, insert: par[0] + v.state.sliceDoc(r.from, r.to) + par[1] }, selection: { anchor: r.from + 1 } });
  else v.dispatch({ changes: { from: r.from, to: r.to, insert: t + (t.startsWith("\\") && t.length > 1 ? "" : "") }, selection: { anchor: r.from + t.length } });
  v.focus();
}

// ======================================================================= desenho (SVG)
const toS = ([x, y]) => [S.ox + x * S.zoom, S.oy - y * S.zoom];
const toCm = (sx, sy) => [(sx - S.ox) / S.zoom, (S.oy - sy) / S.zoom];
const f2 = v => Math.round(v * 100) / 100;
const pxDe = pt => Math.max(0.6, pt * M.pt2cm * S.zoom);
const cachePrims = new Map();
function primsObj(o, ctx) {
  if (o.t === "bruto") return primsBruto(o);
  const k = JSON.stringify(o) + (o.t === "lig" ? JSON.stringify([ctx.nos[o.de], ctx.nos[o.para]]) : "");
  const c = cachePrims.get(o.id);
  if (c && c.k === k) return c.p;
  let p = [];
  try { p = N.primsDe(o, ctx); } catch (e) { console.warn(e); }
  cachePrims.set(o.id, { k, p });
  return p;
}
function tracejado(tr, esp) {
  const u = v => (v * M.pt2cm * S.zoom).toFixed(2), lw = Math.max(0.4, esp || 0.4);
  return { dashed: `${u(3)} ${u(3)}`, "densely dashed": `${u(3)} ${u(2)}`, "loosely dashed": `${u(3)} ${u(6)}`, dotted: `${u(lw)} ${u(2)}`, "densely dotted": `${u(lw)} ${u(1)}`, "loosely dotted": `${u(lw)} ${u(4)}`, "dash dot": `${u(3)} ${u(2)} ${u(lw)} ${u(2)}` }[tr] || "";
}
function pontaSeta(fim, ant, st, cor) {
  const [x1, y1] = toS(fim), [x0, y0] = toS(ant);
  const d = Math.hypot(x1 - x0, y1 - y0); if (d < 1e-6) return "";
  const ux = (x1 - x0) / d, uy = (y1 - y0) / d, L = Math.max(5, pxDe(3 + 4.5 * (st.esp || 0.4))), W = L * 0.42;
  const b = [x1 - ux * L, y1 - uy * L], m = [x1 - ux * L * 0.7, y1 - uy * L * 0.7];
  if (st.ponta === ">") return `<path d="M${b[0] - uy * W} ${b[1] + ux * W}L${x1} ${y1}L${b[0] + uy * W} ${b[1] - ux * W}" fill="none" stroke="${cor}" stroke-width="${pxDe(st.esp || 0.4)}"/>`;
  return `<path d="M${x1} ${y1}L${b[0] - uy * W} ${b[1] + ux * W}L${m[0]} ${m[1]}L${b[0] + uy * W} ${b[1] - ux * W}Z" fill="${cor}"/>`;
}
function catmull(pts, fech) {
  const P = pts.map(toS);
  if (P.length < 3) return "M" + P.map(p => p.join(" ")).join("L");
  const n = P.length, g = i => (fech ? P[(i + n) % n] : P[Math.max(0, Math.min(n - 1, i))]);
  let d = `M${P[0][0]} ${P[0][1]}`;
  const k = 0.6 / 3;
  for (let i = 0; i < (fech ? n : n - 1); i++) {
    const p0 = g(i - 1), p1 = g(i), p2 = g(i + 1), p3 = g(i + 2);
    d += `C${p1[0] + (p2[0] - p0[0]) * k} ${p1[1] + (p2[1] - p0[1]) * k} ${p2[0] - (p3[0] - p1[0]) * k} ${p2[1] - (p3[1] - p1[1]) * k} ${p2[0]} ${p2[1]}`;
  }
  return d + (fech ? "Z" : "");
}
const imgCache = new Map();
function urlImagem(pr) {
  const k = pr.chave + ":" + pr.N + ":" + (pr.Ny || 0);
  if (imgCache.has(k)) return imgCache.get(k);
  const w = pr.N, h = pr.Ny || pr.N, c = document.createElement("canvas");
  c.width = w; c.height = h;
  c.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(pr.rgba), w, h), 0, 0);
  const u = c.toDataURL();
  if (imgCache.size > 60) imgCache.clear();
  imgCache.set(k, u);
  return u;
}
function svgPrim(pr, halo) {
  const st = pr.st || {}, cor = M.css(st.cor || "black"), esp = pxDe(st.esp != null ? st.esp : 0.4);
  const traco = halo ? `stroke="#2F80ED" stroke-opacity=".35" stroke-width="${esp + 7}" fill="none"` :
    `stroke="${st.semLinha ? "none" : cor}" stroke-width="${esp}" ${st.tr ? `stroke-dasharray="${tracejado(st.tr, st.esp)}"` : ""} fill="${st.preench ? M.css(st.preench, "none") : "none"}" ${st.opac != null && st.opac < 1 ? `fill-opacity="${st.opac}"` : ""} stroke-linecap="round" stroke-linejoin="round"`;
  let s = "", fim = null;
  switch (pr.k) {
    case "L": case "S": {
      const d = pr.k === "S" ? catmull(pr.pts, pr.fech) : "M" + pr.pts.map(p => toS(p).map(f2).join(" ")).join("L") + (pr.fech ? "Z" : "");
      s = `<path d="${d}" ${traco}/>`;
      if (!halo && pr.pts.length > 1 && st.seta) {
        if (st.seta === "fim" || st.seta === "ambos") fim = (fim || "") + pontaSeta(pr.pts[pr.pts.length - 1], pr.pts[pr.pts.length - 2], st, cor);
        if (st.seta === "ini" || st.seta === "ambos") fim = (fim || "") + pontaSeta(pr.pts[0], pr.pts[1], st, cor);
      }
      break;
    }
    case "M": s = `<path d="${pr.pares.map(([a, b]) => `M${toS(a).map(f2).join(" ")}L${toS(b).map(f2).join(" ")}`).join("")}" ${traco}/>`; break;
    case "C": { const [x, y] = toS(pr.c); s = `<circle cx="${f2(x)}" cy="${f2(y)}" r="${f2(pr.r * S.zoom)}" ${traco}/>`; break; }
    case "E": { const [x, y] = toS(pr.c); s = `<ellipse cx="${f2(x)}" cy="${f2(y)}" rx="${f2(pr.rx * S.zoom)}" ry="${f2(pr.ry * S.zoom)}" ${pr.rot ? `transform="rotate(${-pr.rot} ${f2(x)} ${f2(y)})"` : ""} ${traco}/>`; break; }
    case "A": {
      const n = Math.max(6, Math.ceil(Math.abs(pr.a1 - pr.a0) / 3)), pts = [];
      for (let i = 0; i <= n; i++) { const a = ((pr.a0 + ((pr.a1 - pr.a0) * i) / n) * Math.PI) / 180; pts.push([pr.c[0] + pr.r * Math.cos(a), pr.c[1] + pr.r * Math.sin(a)]); }
      return svgPrim({ k: "L", pts, st }, halo);
    }
    case "D": { const [x, y] = toS(pr.p); s = halo ? `<circle cx="${x}" cy="${y}" r="${Math.max(2, pr.r * S.zoom) + 4}" fill="#2F80ED" fill-opacity=".3"/>` : `<circle cx="${f2(x)}" cy="${f2(y)}" r="${Math.max(1.5, pr.r * S.zoom)}" fill="${cor}"/>`; break; }
    case "I": { const [x0, y1] = toS([pr.x0, pr.y1]); s = halo ? `<rect x="${x0 - 3}" y="${y1 - 3}" width="${(pr.x1 - pr.x0) * S.zoom + 6}" height="${(pr.y1 - pr.y0) * S.zoom + 6}" fill="none" stroke="#2F80ED" stroke-opacity=".5" stroke-width="5"/>` : `<image x="${x0}" y="${y1}" width="${(pr.x1 - pr.x0) * S.zoom}" height="${(pr.y1 - pr.y0) * S.zoom}" href="${pr.url || urlImagem(pr)}" preserveAspectRatio="none"/>`; break; }
    case "T": if (halo) { const c = toS(N.centroTexto(pr)), [w, h] = N.tamTexto(pr.txt, st.fonte); s = `<rect x="${c[0] - (w * S.zoom) / 2 - 3}" y="${c[1] - (h * S.zoom) / 2 - 3}" width="${w * S.zoom + 6}" height="${h * S.zoom + 6}" rx="4" fill="#2F80ED" fill-opacity=".18"/>`; } break;
    default: break;
  }
  return s + (fim || "");
}
// texto: KaTeX em uma camada HTML por cima do SVG
const TRANSF = { center: "-50%,-50%", above: "-50%,-100%", below: "-50%,0", left: "-100%,-50%", right: "0,-50%", "above left": "-100%,-100%", "above right": "0,-100%", "below left": "-100%,0", "below right": "0,0" };
const htmlCache = new Map();
export function texParaHtml(txt) {
  if (htmlCache.has(txt)) return htmlCache.get(txt);
  const partes = String(txt).split(/(\$[^$]*\$)/g);
  let h = partes.map(p => (p.startsWith("$") && p.endsWith("$") && p.length > 1 ? C.katex(p.slice(1, -1)) : textoTex(p))).join("");
  if (htmlCache.size > 500) htmlCache.clear();
  htmlCache.set(txt, h);
  return h;
}
function textoTex(t) {
  return t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/\\\\/g, "<br>").replace(/\\textbf\{([^}]*)\}/g, "<b>$1</b>").replace(/\\textit\{([^}]*)\}|\\emph\{([^}]*)\}/g, "<i>$1$2</i>")
    .replace(/\\texttt\{([^}]*)\}/g, "<code>$1</code>").replace(/\\(tiny|scriptsize|footnotesize|small|normalsize|large|Large|bfseries|itshape|centering)\b\s*/g, "").replace(/\\,/g, " ").replace(/~/g, " ").replace(/[{}]/g, "");
}
function rotuloHtml(pr) {
  const st = pr.st || {}, [x, y] = toS(pr.p), fpx = (N.FONTES[st.fonte] || 10) * M.pt2cm * S.zoom;
  const sep = st.caixa ? 0 : fpx * 0.33, pos = pr.pos || "center";
  const dx = pos.includes("left") ? -sep : pos.includes("right") ? sep : 0, dy = pos.includes("above") ? -sep : pos.includes("below") ? sep : 0;
  const estilo = `left:${x + dx}px;top:${y + dy}px;font-size:${fpx}px;color:${M.css(st.cor || "black")};transform:translate(${TRANSF[pos] || TRANSF.center});` +
    (st.caixa ? `border:${Math.max(0.6, pxDe(0.4))}px solid ${M.css(st.cor || "black")};padding:${fpx * 0.33}px;` : "") + (st.preench ? `background:${M.css(st.preench, "transparent")};${st.caixa ? "" : `padding:${fpx * 0.33}px;`}` : "") + (st.arred ? `border-radius:${fpx * 0.4}px;` : "");
  return `<div class="tt-rot" style="${estilo}">${texParaHtml(pr.txt)}</div>`;
}
function desenhar() {
  if (!R.svg) return;
  const r = R.tela.getBoundingClientRect();
  const W = r.width, H = r.height;
  R.svg.setAttribute("width", W); R.svg.setAttribute("height", H);
  const ctx = N.contextoNos(S.objs);
  const out = [], rot = [];
  // malha
  const passo = S.grade > 0 ? S.grade : 0.5, pp = passo * S.zoom;
  if (pp >= 6) {
    const x0 = ((S.ox % pp) + pp) % pp, y0 = ((S.oy % pp) + pp) % pp;
    out.push(`<defs><pattern id="ttg" x="${x0}" y="${y0}" width="${pp}" height="${pp}" patternUnits="userSpaceOnUse"><circle cx="0.75" cy="0.75" r="0.9" fill="#C3C8CF"/></pattern></defs><rect width="${W}" height="${H}" fill="url(#ttg)"/>`);
  }
  out.push(`<path d="M${S.ox - 8} ${S.oy}H${S.ox + 8}M${S.ox} ${S.oy - 8}V${S.oy + 8}" stroke="#AEB4BC" stroke-width="1"/>`);
  for (const o of S.objs) {
    const prims = primsObj(o, ctx);
    if (S.sel.has(o.id)) for (const p of prims) out.push(svgPrim(p, true));
    for (const p of prims) { out.push(svgPrim(p, false)); if (p.k === "T" && p.txt) rot.push(rotuloHtml(p)); }
  }
  // rascunho
  if (S.rasc && S.rasc.prev) for (const p of S.rasc.prev) { out.push(svgPrim(p, false)); if (p.k === "T" && p.txt) rot.push(rotuloHtml(p)); }
  if (S.rasc && S.rasc.pts) for (const p of S.rasc.pts) { const [x, y] = toS(p); out.push(`<circle cx="${x}" cy="${y}" r="4" fill="#2F80ED"/>`); }
  // alças
  if (S.ferr === "sel") for (const o of S.objs) if (S.sel.has(o.id) && S.sel.size === 1) for (const a of N.alcas(o, ctx)) {
    const [x, y] = toS(a.p);
    if (a.tipo === "rot") out.push(`<circle cx="${x}" cy="${y}" r="7" fill="#fff" stroke="#2F80ED" stroke-width="2"/><path d="M${x - 3} ${y + 1}a3.5 3.5 0 1 1 3 3" fill="none" stroke="#2F80ED" stroke-width="1.4"/>`);
    else if (a.tipo === "esc") out.push(`<rect x="${x - 6}" y="${y - 6}" width="12" height="12" fill="#2F80ED"/><path d="M${x - 3} ${y + 3}L${x + 3} ${y - 3}" stroke="#fff" stroke-width="1.4"/>`);
    else out.push(`<rect x="${x - 5.5}" y="${y - 5.5}" width="11" height="11" rx="2" fill="#fff" stroke="#2F80ED" stroke-width="2"/>`);
  }
  if (S.mira) { const [x, y] = toS(S.mira); out.push(`<circle cx="${x}" cy="${y}" r="6" fill="none" stroke="#E5484D" stroke-width="1.5"/>`); }
  R.svg.innerHTML = out.join("");
  R.rotulos.innerHTML = rot.join("");
  R.zoomTxt.textContent = Math.round((S.zoom / 37.8) * 100) + "%";
  desenharCartao();
}
function ajustarVista() {
  if (!R.tela) return;
  const r = R.tela.getBoundingClientRect();
  const ctx = N.contextoNos(S.objs);
  const cx = N.caixa(S.objs.flatMap(o => primsObj(o, ctx)));
  if (!cx || r.width < 50) { S.zoom = 64; S.ox = r.width * 0.3 || 200; S.oy = r.height * 0.65 || 300; desenhar(); return; }
  const w = Math.max(1, cx[2] - cx[0]), h = Math.max(1, cx[3] - cx[1]);
  S.zoom = Math.max(15, Math.min(200, Math.min((r.width - 80) / w, (r.height - 120) / h)));
  S.ox = r.width / 2 - ((cx[0] + cx[2]) / 2) * S.zoom; S.oy = r.height / 2 + ((cx[1] + cx[3]) / 2) * S.zoom - 10;
  desenhar();
}
function zoomEm(f, cx, cy) {
  const r = R.tela.getBoundingClientRect();
  cx = cx == null ? r.width / 2 : cx; cy = cy == null ? r.height / 2 : cy;
  const z = Math.max(8, Math.min(400, S.zoom * f)), k = z / S.zoom;
  S.ox = cx - (cx - S.ox) * k; S.oy = cy - (cy - S.oy) * k; S.zoom = z;
  desenhar();
}

// ======================================================================= trechos mantidos: prévia compilada
const brutoCache = new Map();
function primsBruto(o) {
  const cod = o.codigo.replace(/^\s*%.*$/gm, "").trim();
  if (!cod) return [];
  const k = cod + "|" + S.figOpts;
  const c = brutoCache.get(k);
  if (c) return c.prims;
  brutoCache.set(k, { prims: [] });
  const req = N.requisitos(codigoAtual() + "\n" + cod);
  C.post("/api/titikz/render", { codigo: o.codigo, figOpts: S.figOpts, pacotes: req.pacotes, bibliotecas: req.bibliotecas, extras: req.extras }).then(async r => {
    if (!r.pdf || !r.bb) { brutoCache.set(k, { prims: [], erro: r.erro }); return; }
    const bin = Uint8Array.from(atob(r.pdf), ch => ch.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bin], { type: "application/pdf" }));
    const m = await miniaturaPdf(url, 1, false).catch(() => null);
    if (!m) return;
    const wcm = (m.bp[0] * 2.54) / 72, hcm = (m.bp[1] * 2.54) / 72, x0 = r.bb[0] * M.pt2cm, y0 = r.bb[1] * M.pt2cm;
    const alta = await miniaturaPdf(url, Math.min(2400, Math.max(80, wcm * 120)), false);
    URL.revokeObjectURL(url);
    brutoCache.set(k, { prims: [{ k: "I", x0, y0, x1: x0 + wcm, y1: y0 + hcm, url: alta.canvas.toDataURL() }] });
    desenhar();
  }).catch(() => {});
  return [];
}

// ======================================================================= interação
const ptrs = new Map();
let arraste = null, ultimoToque = 0, ultimoPto = null;
function ptEvento(e) { const r = R.svg.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
function pontosAncora(excluir) {
  const ctx = N.contextoNos(S.objs), res = [];
  for (const o of S.objs) {
    if (excluir && excluir.has(o.id)) continue;
    if (["funcao", "feixe", "bruto"].includes(o.t)) continue;
    for (const a of N.alcas(o, ctx)) if (!a.tipo) res.push(a.p);
    if (o.t === "seg") res.push([(o.a[0] + o.b[0]) / 2, (o.a[1] + o.b[1]) / 2]);
  }
  return res;
}
function encaixar(p, excluir) {
  let melhor = null, dm = TOL / S.zoom;
  for (const q of pontosAncora(excluir)) { const d = Math.hypot(q[0] - p[0], q[1] - p[1]); if (d < dm) { dm = d; melhor = q; } }
  if (melhor) return [...melhor];
  if (S.encaixe && S.grade > 0) return [Math.round(p[0] / S.grade) * S.grade, Math.round(p[1] / S.grade) * S.grade].map(v => Math.round(v * 1000) / 1000);
  return p.map(v => Math.round(v * 100) / 100);
}
function acharObj(p, filtro) {
  const ctx = N.contextoNos(S.objs), tol = TOL / S.zoom;
  for (let i = S.objs.length - 1; i >= 0; i--) {
    const o = S.objs[i];
    if (filtro && !filtro(o)) continue;
    const d = N.distancia(primsObj(o, ctx), p);
    if (d <= tol) return o;
  }
  return null;
}
function acharAlca(sp) {
  if (S.sel.size !== 1) return null;
  const o = S.objs.find(x => S.sel.has(x.id));
  if (!o) return null;
  for (const a of N.alcas(o, N.contextoNos(S.objs))) { const [x, y] = toS(a.p); if (Math.hypot(x - sp[0], y - sp[1]) <= 13) return { o, a }; }
  return null;
}
function baixo(e) {
  R.svg.setPointerCapture(e.pointerId);
  ptrs.set(e.pointerId, ptEvento(e));
  if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; arraste = { tipo: "pinca", d0: Math.hypot(a[0] - b[0], a[1] - b[1]), z0: S.zoom, c0: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], ox: S.ox, oy: S.oy }; if (S.rasc && S.rasc.arrastando) S.rasc = null; return; }
  if (e.button === 1 || (e.button === 0 && e.altKey)) { arraste = { tipo: "pan", s: ptEvento(e), ox: S.ox, oy: S.oy }; return; }
  const sp = ptEvento(e), p = toCm(...sp);
  const agora = Date.now(), duplo = agora - ultimoToque < 320 && ultimoPto && Math.hypot(sp[0] - ultimoPto[0], sp[1] - ultimoPto[1]) < 14;
  ultimoToque = agora; ultimoPto = sp;
  if (S.ferr === "sel") {
    const al = acharAlca(sp);
    if (al) { guardar(); arraste = { tipo: "alca", o: al.o, k: al.a.k, movido: false }; return; }
    const o = acharObj(p);
    if (o) {
      if (e.shiftKey || e.ctrlKey || S.multi) { S.sel.has(o.id) ? S.sel.delete(o.id) : S.sel.add(o.id); }
      else if (!S.sel.has(o.id)) S.sel = new Set([o.id]);
      arraste = { tipo: "mover", p0: p, base: snap(), movido: false, ultimo: [0, 0] };
      desenhar(); realcarLinhas(); return;
    }
    arraste = { tipo: "pan", s: sp, ox: S.ox, oy: S.oy, limpar: true };
    return;
  }
  inicioFerramenta(encaixar(p), p, duplo, sp);
}
function mover(e) {
  if (!ptrs.has(e.pointerId)) {
    const sp = ptEvento(e), p = toCm(...sp);
    R.coord.textContent = `x ${M.fmt(p[0])} · y ${M.fmt(p[1])}`;
    if (S.rasc && !S.rasc.arrastando && S.ferr !== "sel") { atualizarRascunho(encaixar(p), p); desenhar(); }
    return;
  }
  ptrs.set(e.pointerId, ptEvento(e));
  const sp = ptEvento(e), p = toCm(...sp);
  R.coord.textContent = `x ${M.fmt(p[0])} · y ${M.fmt(p[1])}`;
  if (!arraste && S.rasc) { atualizarRascunho(encaixar(p), p, true); desenhar(); return; }
  if (!arraste) return;
  if (arraste.tipo === "pinca" && ptrs.size === 2) {
    const [a, b] = [...ptrs.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const z = Math.max(8, Math.min(400, (arraste.z0 * d) / arraste.d0)), k = z / arraste.z0;
    S.zoom = z; S.ox = c[0] - (arraste.c0[0] - arraste.ox) * k; S.oy = c[1] - (arraste.c0[1] - arraste.oy) * k;
    desenhar(); return;
  }
  if (arraste.tipo === "pan") { S.ox = arraste.ox + sp[0] - arraste.s[0]; S.oy = arraste.oy + sp[1] - arraste.s[1]; if (Math.hypot(sp[0] - arraste.s[0], sp[1] - arraste.s[1]) > 4) arraste.limpar = false; desenhar(); return; }
  if (arraste.tipo === "alca") {
    const q = encaixar(p, new Set([arraste.o.id]));
    N.arrastarAlca(arraste.o, arraste.k, q, N.contextoNos(S.objs));
    arraste.movido = true; cachePrims.delete(arraste.o.id);
    desenhar(); return;
  }
  if (arraste.tipo === "mover") {
    let dx = p[0] - arraste.p0[0], dy = p[1] - arraste.p0[1];
    if (S.encaixe && S.grade > 0) { dx = Math.round(dx / S.grade) * S.grade; dy = Math.round(dy / S.grade) * S.grade; }
    const ddx = dx - arraste.ultimo[0], ddy = dy - arraste.ultimo[1];
    if (Math.abs(ddx) < 1e-9 && Math.abs(ddy) < 1e-9) return;
    for (const o of S.objs) if (S.sel.has(o.id)) N.moverObj(o, ddx, ddy);
    arraste.ultimo = [dx, dy]; arraste.movido = true;
    desenhar();
  }
}
function cima(e) {
  ptrs.delete(e.pointerId);
  if (arraste && arraste.tipo === "pinca") { if (ptrs.size === 0) arraste = null; return; }
  const sp = ptEvento(e), p = toCm(...sp);
  if (arraste) {
    const a = arraste; arraste = null;
    if (a.tipo === "pan" && a.limpar) { S.sel = new Set(); desenhar(); realcarLinhas(); }
    if (a.tipo === "alca") { if (a.movido) mudou(); else S.hist.pop(); }
    if (a.tipo === "mover" && a.movido) { S.hist.push(a.base); S.refazer = []; mudou(); }
    return;
  }
  if (S.ferr !== "sel") fimFerramenta(encaixar(p), p, sp);
}
function roda(e) {
  e.preventDefault();
  const sp = ptEvento(e);
  if (e.ctrlKey || e.metaKey || Math.abs(e.deltaY) > 0 && !e.shiftKey && Math.abs(e.deltaX) < 1) zoomEm(Math.exp(-e.deltaY * 0.0015), sp[0], sp[1]);
  else { S.ox -= e.deltaX; S.oy -= e.deltaY; desenhar(); }
}
function teclado(e) {
  if (!R.raiz || !document.body.contains(R.raiz)) return;
  if (document.querySelector(".fundo-modal")) return;
  const alvo = e.target;
  const editando = alvo && (alvo.closest && (alvo.closest(".cm-editor") || alvo.closest(".tt-painel")) || ["INPUT", "TEXTAREA", "SELECT"].includes(alvo.tagName));
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !editando) { e.preventDefault(); e.shiftKey ? refazerAcao() : desfazer(); return; }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y" && !editando) { e.preventDefault(); refazerAcao(); return; }
  if (editando) return;
  if ((e.key === "Delete" || e.key === "Backspace") && S.sel.size) { e.preventDefault(); apagarSel(); return; }
  if (e.key === "Escape") { if (S.rasc) { S.rasc = null; desenhar(); } else escolherFerramenta("sel"); return; }
  if (e.key === "Enter" && S.rasc && (S.ferr === "poli" || S.ferr === "poligono")) { concluirPoli(); return; }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d" && S.sel.size) { e.preventDefault(); duplicarSel(); return; }
  const setas = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
  if (setas && S.sel.size) { e.preventDefault(); guardar(); const k = e.shiftKey ? 1 : S.grade || 0.1; for (const o of S.objs) if (S.sel.has(o.id)) N.moverObj(o, setas[0] * k, setas[1] * k); mudou(); }
}

// ---------------------------------------------------------------- ferramentas de desenho
function proxLetra() {
  const usadas = new Set(S.objs.filter(o => o.t === "ponto").map(o => (o.rot || "").replace(/\$/g, "")));
  for (let i = 0; i < 26; i++) { const L = String.fromCharCode(65 + i); if (!usadas.has(L)) return L; }
  return "P";
}
function proxGrega() {
  const usadas = new Set(S.objs.filter(o => o.t === "angulo").map(o => (o.rot || "").replace(/\$/g, "")));
  return GREGAS.find(g => !usadas.has(g)) || "\\alpha";
}
function adicionar(o, selecionar = true) {
  guardar();
  if (!o.id) o.id = N.novoId();
  o.st = { ...N.ST(), ...(o.st || {}) };
  S.objs.push(o);
  if (selecionar) S.sel = new Set([o.id]);
  mudou(); realcarLinhas();
  return o;
}
function inicioFerramenta(q, p, duplo, sp) {
  const f = S.ferr, r = S.rasc;
  if (f === "poli" || f === "poligono") {
    if (!r) { S.rasc = { t: f, pts: [q, q] }; mostrarDica(); }
    else {
      const p0 = toS(r.pts[0]);
      if (r.pts.length > 3 && Math.hypot(p0[0] - sp[0], p0[1] - sp[1]) < TOL) { r.pts.pop(); r.fech = true; concluirPoli(); return; }
      if (duplo) { r.pts.pop(); concluirPoli(); return; }
      r.pts[r.pts.length - 1] = q; r.pts.push(q);
    }
    atualizarRascunho(q, p); desenhar(); return;
  }
  if (f === "arco" || f === "angulo") {
    if (!r) S.rasc = { t: f, pts: [q], prox: q };
    else r.pts.push(q);
    if (S.rasc.pts.length === 3) {
      const [a, b, c] = S.rasc.pts; S.rasc = null;
      if (f === "arco") {
        const rr = Math.hypot(b[0] - a[0], b[1] - a[1]);
        let a0 = Math.round((Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI), a1 = Math.round((Math.atan2(c[1] - a[1], c[0] - a[0]) * 180) / Math.PI);
        while (a1 <= a0) a1 += 360;
        adicionar({ t: "arco", c: a, r: rr, a0, a1 });
      } else adicionar({ t: "angulo", a, v: b, b: c, r: 0.5, rot: S.rotAuto ? "$" + proxGrega() + "$" : "" });
    }
    desenhar(); return;
  }
  if (f === "altura") {
    if (!r) { S.rasc = { t: f, pts: [q] }; mostrarDica("Agora toque no lado que serve de base."); desenhar(); return; }
    const v = r.pts[0];
    const base = acharObj(p, o => o.t === "seg" || o.t === "poli");
    if (!base) { C.aviso("Toque num segmento ou num lado de polígono."); return; }
    let A, B;
    if (base.t === "seg") { A = base.a; B = base.b; }
    else { let best = Infinity; const pts = base.fech ? [...base.pts, base.pts[0]] : base.pts; for (let i = 1; i < pts.length; i++) { const d = N.distancia([{ k: "L", pts: [pts[i - 1], pts[i]] }], p); if (d < best) { best = d; A = pts[i - 1]; B = pts[i]; } } }
    const d = [B[0] - A[0], B[1] - A[1]], t = ((v[0] - A[0]) * d[0] + (v[1] - A[1]) * d[1]) / (d[0] * d[0] + d[1] * d[1]);
    const pe = [A[0] + d[0] * t, A[1] + d[1] * t].map(x => Math.round(x * 1000) / 1000);
    const outro = Math.hypot(A[0] - pe[0], A[1] - pe[1]) > Math.hypot(B[0] - pe[0], B[1] - pe[1]) ? A : B;
    S.rasc = null;
    guardar();
    const s1 = { id: N.novoId(), t: "seg", a: v, b: pe, st: { ...N.ST(), tr: "densely dashed", cor: "blue" }, rot: S.rotAuto ? "$h$" : "", rotPos: "right" };
    const s2 = { id: N.novoId(), t: "angulo", v: pe, a: v, b: outro, r: 0.3, reto: true, st: { ...N.ST(), cor: "blue" } };
    S.objs.push(s1, s2); S.sel = new Set([s1.id]); mudou(); escolherFerramenta("sel");
    return;
  }
  if (f === "lig") {
    const o = acharObj(p, x => x.t === "texto");
    if (!o) { C.aviso("Toque num texto (crie com a ferramenta Texto)."); return; }
    if (!o.nome) { guardar(); o.nome = "t" + (S.objs.filter(x => x.t === "texto" && x.nome).length + 1); while (S.objs.some(x => x !== o && x.nome === o.nome)) o.nome += "b"; }
    if (!r) { S.rasc = { t: "lig", de: o.nome }; S.sel = new Set([o.id]); desenhar(); return; }
    if (o.nome === r.de) return;
    S.rasc = null;
    adicionar({ t: "lig", de: r.de, para: o.nome, st: { ...N.ST(), seta: "fim" } });
    return;
  }
  if (f === "curva") { S.rasc = { t: "curva", bruto: [p], arrastando: true }; return; }
  if (["seg", "seta", "circ", "elipse", "ret"].includes(f) || (f === "peca" && S.peca && S.peca.dois)) {
    if (r && r.esperando) { r.b = q; r.arrastando = true; return; }
    S.rasc = { t: f, a: q, b: q, arrastando: true };
    atualizarRascunho(q, p); return;
  }
  if (f === "ponto") { S.rasc = { t: "ponto", a: q, arrastando: true }; atualizarRascunho(q, p); desenhar(); }
}
function atualizarRascunho(q, p) {
  const r = S.rasc; if (!r) return;
  const st = { ...N.ST(), cor: "blue!70!black" };
  if (r.t === "poli" || r.t === "poligono") { r.pts[r.pts.length - 1] = q; r.prev = [{ k: "L", pts: r.pts, st, fech: false }]; return; }
  if (r.t === "arco" || r.t === "angulo") { const pts = [...r.pts, q]; r.prev = [{ k: "L", pts, st: { ...st, tr: "dashed" } }]; return; }
  if (r.t === "curva") { const u = r.bruto[r.bruto.length - 1]; if (Math.hypot(p[0] - u[0], p[1] - u[1]) > 0.03) r.bruto.push(p); r.prev = [{ k: "L", pts: r.bruto, st }]; return; }
  if (r.t === "ponto") { r.a = q; r.prev = [{ k: "D", p: q, r: 0.053, st }]; return; }
  if (r.t === "lig" || r.t === "altura") return;
  if (r.arrastando || r.esperando) r.b = q;
  const a = r.a, b = r.b;
  if (r.t === "seg" || r.t === "seta") r.prev = [{ k: "L", pts: [a, b], st: { ...st, seta: r.t === "seta" ? "fim" : "" } }];
  if (r.t === "circ") r.prev = [{ k: "C", c: a, r: Math.hypot(b[0] - a[0], b[1] - a[1]), st }];
  if (r.t === "elipse") r.prev = [{ k: "E", c: a, rx: Math.abs(b[0] - a[0]), ry: Math.abs(b[1] - a[1]), st }];
  if (r.t === "ret") r.prev = [{ k: "L", pts: [a, [b[0], a[1]], b, [a[0], b[1]]], st, fech: true }];
  if (r.t === "peca") { const o = { t: "peca", tipo: S.peca.id, a, b: Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.05 ? [a[0] + 2, a[1]] : b, par: { ...S.peca.par } }; try { r.prev = N.primsDe(o); } catch { r.prev = []; } }
}
function fimFerramenta(q, p) {
  const r = S.rasc, f = S.ferr;
  if (f === "texto") { novoTexto(q); return; }
  if (f === "peca" && S.peca && !S.peca.dois) { colocarPeca(q); return; }
  if (!r) return;
  if (r.t === "curva") {
    const pts = simplificar(r.bruto, 0.04).map(v => v.map(x => Math.round(x * 100) / 100));
    S.rasc = null;
    if (pts.length >= 3) adicionar({ t: "curva", pts }); else if (pts.length === 2) adicionar({ t: "seg", a: pts[0], b: pts[1] });
    desenhar(); return;
  }
  if (r.t === "ponto") { S.rasc = null; adicionar({ t: "ponto", p: r.a, rot: S.rotAuto ? "$" + proxLetra() + "$" : "", rotPos: "above" }); return; }
  if (r.arrastando) {
    r.arrastando = false; r.b = q;
    const curto = Math.hypot(r.b[0] - r.a[0], r.b[1] - r.a[1]) < 0.05;
    if (curto && !r.esperando) { r.esperando = true; mostrarDica("Agora toque no fim."); return; }
    S.rasc = null;
    const a = r.a, b = curto ? [a[0] + 2, a[1]] : r.b;
    if (r.t === "seg") adicionar({ t: "seg", a, b });
    if (r.t === "seta") adicionar({ t: "seg", a, b, st: { ...N.ST(), seta: "fim" } });
    if (r.t === "circ") adicionar({ t: "circ", c: a, r: Math.max(0.05, Math.hypot(b[0] - a[0], b[1] - a[1])) });
    if (r.t === "elipse") adicionar({ t: "elipse", c: a, rx: Math.max(0.05, Math.abs(b[0] - a[0])), ry: Math.max(0.05, Math.abs(b[1] - a[1])) });
    if (r.t === "ret") adicionar({ t: "ret", a: [Math.min(a[0], b[0]), Math.min(a[1], b[1])], b: [Math.max(a[0], b[0]), Math.max(a[1], b[1])] });
    if (r.t === "peca") { const o = N.novo("peca", { tipo: S.peca.id, a, b: curto ? [a[0] + 2.5, a[1]] : r.b, par: { ...S.peca.par } }); adicionar(o); escolherFerramenta("sel"); }
    mostrarDica(); desenhar();
  }
}
function concluirPoli() {
  const r = S.rasc; if (!r) return;
  let pts = r.pts.slice();
  if (!r.fech && pts.length > 1 && Math.hypot(pts[pts.length - 1][0] - pts[pts.length - 2][0], pts[pts.length - 1][1] - pts[pts.length - 2][1]) < 1e-6) pts.pop();
  S.rasc = null;
  if (pts.length >= 2) adicionar({ t: "poli", pts, fech: r.fech || r.t === "poligono" });
  mostrarDica(); desenhar();
}
function simplificar(pts, tol) {
  if (pts.length < 3) return pts;
  const dist = (p, a, b) => N.distancia([{ k: "L", pts: [a, b] }], p);
  let dm = 0, im = 0;
  for (let i = 1; i < pts.length - 1; i++) { const d = dist(pts[i], pts[0], pts[pts.length - 1]); if (d > dm) { dm = d; im = i; } }
  if (dm > tol) return [...simplificar(pts.slice(0, im + 1), tol).slice(0, -1), ...simplificar(pts.slice(im), tol)];
  return [pts[0], pts[pts.length - 1]];
}
async function novoTexto(q) {
  const v = await C.modal({ titulo: "Texto", texto: "Use $…$ para matemática: $\\vec F$, $\\theta$, $E = mc^2$.", campos: [{ nome: "t", rotulo: "Texto", valor: "", obrigatorio: true }], ok: "Colocar" });
  if (!v) return;
  adicionar({ t: "texto", p: q, txt: v.t, pos: "center" });
}

// ======================================================================= cartão da seleção e ajustes
function desenharCartao() {
  const c = R.cartao;
  if (!c) return;
  if (!S.sel.size || S.ferr !== "sel") { c.hidden = true; return; }
  c.hidden = false; c.innerHTML = "";
  const { el } = C;
  const sel = S.objs.filter(o => S.sel.has(o.id));
  if (!sel.length) { c.hidden = true; return; }
  if (sel.length === 1) {
    const o = sel[0];
    const rot = o.rot || o.txt || (o.t === "peca" && o.par && o.par.rot) || "";
    c.append(el("span", { class: "tt-cart-nome" }, N.nomeObj(o) + (rot ? " · " + String(rot).replace(/\$/g, "").slice(0, 24) : "")));
    if (o.t !== "bruto") c.append(el("button", { class: "tt-cor", style: `background:${M.css((o.st && o.st.cor) || "black")}`, title: "Cor", "aria-label": "Cor", onclick: e => menuCor(e, o) }));
    c.append(el("button", { class: "bt", onclick: () => abrirAjustes(o) }, "Ajustes"));
  } else c.append(el("span", { class: "tt-cart-nome" }, sel.length + " objetos"), el("button", { class: "tt-cor", style: `background:${M.css((sel[0].st && sel[0].st.cor) || "black")}`, title: "Cor de todos", onclick: e => menuCor(e, null) }));
  c.append(el("button", { class: "bt", title: "Duplicar (Ctrl+D)", onclick: duplicarSel }, "Duplicar"),
    el("button", { class: "bt", title: "Salvar a seleção como peça num pacote", onclick: salvarSelecaoComoPeca }, "Salvar como peça"),
    el("button", { class: "tt-ic tt-lixo", title: "Apagar", "aria-label": "Apagar", onclick: apagarSel }, "🗑"));
}
function menuCor(e, o) {
  const r = e.currentTarget.getBoundingClientRect();
  C.menuEm(r.left, r.top - 8, [{ titulo: "Cor" }, ...M.PALETA.map(([v, n]) => ({ rotulo: n, pv: `<span style="display:inline-block;width:16px;height:16px;border-radius:50%;background:${M.css(v)}"></span>`, acao: () => {
    guardar();
    for (const x of S.objs) if (o ? x === o : S.sel.has(x.id)) { x.st = { ...x.st, cor: v }; if (x.t === "funcao") x.cor = v; }
    mudou();
  } }))]);
}
function apagarSel() { guardar(); S.objs = S.objs.filter(o => !S.sel.has(o.id)); S.sel = new Set(); mudou(); }
function duplicarSel() {
  guardar();
  const novos = S.objs.filter(o => S.sel.has(o.id)).map(o => { const n = JSON.parse(JSON.stringify(o)); n.id = N.novoId(); N.moverObj(n, 0.5, -0.5); if (n.nome) n.nome += "b"; return n; });
  S.objs.push(...novos); S.sel = new Set(novos.map(o => o.id)); mudou();
}
function campoCor(valor, aoMudar, comNenhuma = false) {
  const { el } = C;
  const w = el("div", { class: "tt-paleta" });
  const desenha = v => {
    w.innerHTML = "";
    if (comNenhuma) w.append(el("button", { class: "tt-cor-op" + (!v ? " on" : ""), title: "Nenhuma", onclick: () => { aoMudar(""); desenha(""); } }, "∅"));
    for (const [c, n] of M.PALETA) w.append(el("button", { class: "tt-cor-op" + (v === c ? " on" : ""), title: n, style: `background:${M.css(c)}`, onclick: () => { aoMudar(c); desenha(c); } }));
    for (const c of ["red!20", "blue!20", "green!20", "yellow!40", "gray!20", "cyan!15"]) if (comNenhuma) w.append(el("button", { class: "tt-cor-op" + (v === c ? " on" : ""), title: c, style: `background:${M.css(c)}`, onclick: () => { aoMudar(c); desenha(c); } }));
    const inp = el("input", { class: "campo", value: v || "", placeholder: "ex.: red!60!black", style: "width:150px;font-family:var(--mono)" });
    inp.onchange = () => { if (!inp.value || M.ehCor(inp.value)) { aoMudar(inp.value.trim()); desenha(inp.value.trim()); } else C.aviso("Cor não reconhecida. Use nomes do xcolor: red, blue!50, green!60!black…"); };
    w.append(inp);
  };
  desenha(valor);
  return w;
}
function painel(titulo, largura = 420) {
  const { el } = C;
  document.querySelectorAll(".tt-painel").forEach(p => p.remove());
  const corpo = el("div", { class: "tt-painel-corpo" });
  const p = el("aside", { class: "tt-painel", style: `width:min(${largura}px,100%)` }, el("div", { class: "tt-painel-topo" }, el("b", {}, titulo), el("button", { class: "tt-ic", "aria-label": "Fechar", onclick: () => p.remove() }, "✕")), corpo);
  R.raiz.append(p);
  return { p, corpo, fechar: () => p.remove() };
}
function linhaCampo(rotulo, entrada) { return C.el("label", { class: "tt-campo" }, C.el("span", {}, rotulo), entrada); }
function abrirAjustes(o) {
  if (o.t === "funcao") return abrirGrafico(o);
  if (o.t === "feixe") return abrirFeixe(o);
  const { el } = C;
  const { corpo } = painel("Ajustes · " + N.nomeObj(o));
  let base = null;
  const aplicar = () => { if (!base) { base = snap(); } cachePrims.delete(o.id); regenerarCodigo(); desenhar(); };
  const fecharHist = () => { if (base) { S.hist.push(base); S.refazer = []; base = null; } };
  corpo.addEventListener("focusout", fecharHist);
  const num = (obj, k, rot, passo = 0.1) => { const i = el("input", { class: "campo", type: "number", step: passo, value: obj[k] }); i.oninput = () => { const v = parseFloat(i.value); if (isFinite(v)) { obj[k] = v; aplicar(); } }; return linhaCampo(rot, i); };
  const txt = (obj, k, rot, dica = "") => { const i = el("input", { class: "campo", value: obj[k] || "", placeholder: dica }); i.oninput = () => { obj[k] = i.value; aplicar(); }; return linhaCampo(rot, i); };
  const sel = (obj, k, rot, ops) => { const s = el("select", { class: "campo" }, ...ops.map(([v, t]) => el("option", { value: v, selected: String(obj[k] || "") === String(v) }, t))); s.onchange = () => { obj[k] = s.value; aplicar(); }; return linhaCampo(rot, s); };
  const bool = (obj, k, rot) => { const c = el("input", { type: "checkbox", checked: !!obj[k] }); c.onchange = () => { obj[k] = c.checked; aplicar(); }; return el("label", { class: "tt-check" }, c, rot); };
  const posOps = N.POSICOES.map(p => [p, N.NOME_POS[p]]);
  // específicos
  if (o.t === "ponto") corpo.append(txt(o, "rot", "Rótulo", "$A$"), sel(o, "rotPos", "Posição do rótulo", posOps), num(o, "raio", "Raio (pt)", 0.5));
  if (o.t === "seg") corpo.append(txt(o, "rot", "Rótulo (no meio)", "$\\vec v$"), sel(o, "rotPos", "Posição do rótulo", posOps));
  if (o.t === "texto") {
    const ta = el("textarea", { class: "campo", rows: 3, style: "font-family:var(--mono)" }); ta.value = o.txt; ta.oninput = () => { o.txt = ta.value; aplicar(); };
    corpo.append(linhaCampo("Texto ($…$ para matemática; \\\\ quebra a linha)", ta), txt(o, "nome", "Nome do nó (para ligações)", "t1"), sel(o, "pos", "Âncora", posOps),
      sel(o, "fonte", "Tamanho", [["", "normal"], ["tiny", "minúsculo"], ["scriptsize", "muito pequeno"], ["footnotesize", "pequeno"], ["small", "um pouco menor"], ["large", "maior"], ["Large", "grande"]]),
      bool(o, "caixa", "Com moldura"), bool(o, "arred", "Cantos arredondados"), linhaCampo("Fundo", campoCor(o.preench, v => { o.preench = v; aplicar(); }, true)));
  }
  if (o.t === "angulo") corpo.append(txt(o, "rot", "Rótulo", "$\\alpha$"), num(o, "r", "Raio do arco", 0.05), bool(o, "reto", "Marcar como ângulo reto"));
  if (o.t === "circ") corpo.append(num(o, "r", "Raio", 0.05));
  if (o.t === "elipse") corpo.append(num(o, "rx", "Semieixo x", 0.05), num(o, "ry", "Semieixo y", 0.05));
  if (o.t === "arco") corpo.append(num(o, "r", "Raio", 0.05), num(o, "a0", "Ângulo inicial", 5), num(o, "a1", "Ângulo final", 5));
  if (o.t === "poli" || o.t === "curva") corpo.append(bool(o, "fech", "Fechar a figura"));
  if (o.t === "lig") corpo.append(num(o, "curva", "Curvatura (graus; negativo curva para o outro lado)", 5));
  if (o.t === "peca") {
    const d = PECAS[o.tipo];
    if (d) for (const [k, rot, padrao, tipo] of d.par) {
      if (o.par[k] === undefined) o.par[k] = padrao;
      if (tipo === "num") corpo.append(num(o.par, k, rot, 0.05));
      else if (tipo === "bool") corpo.append(bool(o.par, k, rot));
      else if (tipo.startsWith("sel:")) corpo.append(sel(o.par, k, rot, tipo.slice(4).split("|").map(v => [v, v || "(nenhum)"])));
      else corpo.append(txt(o.par, k, rot));
    }
    if (!o.a) corpo.append(num(o, "ang", "Rotação (graus)", 5), num(o, "esc", "Escala", 0.05));
  }
  if (o.t === "bruto") {
    const ta = el("textarea", { class: "campo", rows: 12, style: "font-family:var(--mono);font-size:12.5px" }); ta.value = o.codigo;
    ta.oninput = () => { o.codigo = ta.value; aplicar(); };
    corpo.append(el("p", { class: "dica", style: "margin:0" }, "Este trecho o TiTikz ainda não sabe editar pelo desenho. Ele fica intacto no código e aparece pela prévia compilada."), ta);
  }
  // estilo
  if (!["bruto", "texto"].includes(o.t)) {
    const st = o.st;
    corpo.append(el("div", { class: "fig-rot", style: "margin-top:6px" }, "ESTILO"), linhaCampo("Cor da linha", campoCor(st.cor, v => { st.cor = v || "black"; aplicar(); })));
    const esp = el("select", { class: "campo" }, ...ESPESSURAS.map(([n, v]) => el("option", { value: v, selected: Math.abs(v - (st.esp || 0.4)) < 1e-6 }, n + " (" + v + " pt)")));
    esp.onchange = () => { st.esp = +esp.value; aplicar(); };
    corpo.append(linhaCampo("Espessura", esp), sel(st, "tr", "Traço", TRACOS.map(t => [t, t || "contínuo"])));
    if (["seg", "poli", "curva", "arco", "lig"].includes(o.t)) corpo.append(sel(st, "seta", "Ponta de seta", [["", "nenhuma"], ["fim", "no fim →"], ["ini", "no início ←"], ["ambos", "nas duas ↔"]]), sel(st, "ponta", "Tipo da ponta", [["Stealth", "Stealth (cheia)"], ["Latex", "Latex"], [">", "simples >"]]));
    if (["poli", "curva", "circ", "elipse", "ret", "angulo"].includes(o.t)) {
      corpo.append(linhaCampo("Preenchimento", campoCor(st.preench, v => { st.preench = v; aplicar(); }, true)));
      const op = el("input", { type: "range", min: 0.1, max: 1, step: 0.05, value: st.opac == null ? 1 : st.opac }); op.oninput = () => { st.opac = +op.value; aplicar(); };
      corpo.append(linhaCampo("Opacidade do preenchimento", op));
    }
  }
  corpo.append(el("div", { class: "botoes", style: "margin-top:8px" }, el("button", { class: "bt", onclick: () => { fecharHist(); apagarSel(); document.querySelector(".tt-painel").remove(); } }, "Apagar"), el("button", { class: "bt-prim", onclick: () => { fecharHist(); document.querySelector(".tt-painel").remove(); } }, "Pronto")));
}

// ======================================================================= peças e pacotes
async function carregarPacotes() {
  try { S.pacotes = (await C.api("/api/titikz/pacotes")).pacotes; } catch { S.pacotes = []; }
  for (const p of S.pacotes) if (!S.pacotesCarregados[p.arquivo]) { try { S.pacotesCarregados[p.arquivo] = await C.api("/api/titikz/pacote?arquivo=" + enc(p.arquivo)); } catch { /* */ } }
}
export function miniSvg(prims, tam = 74, comTexto = true, alt = null) {
  const cx = N.caixa(prims) || [0, 0, 1, 1];
  const W = tam, H = alt || tam;
  const w = Math.max(0.3, cx[2] - cx[0]), h = Math.max(0.3, cx[3] - cx[1]), k = Math.min((W - 8) / w, (H - 8) / h);
  const T = ([x, y]) => [4 + (x - cx[0]) * k + ((W - 8) - w * k) / 2, 4 + (cx[3] - y) * k + ((H - 8) - h * k) / 2];
  const out = [];
  for (const pr of prims) {
    const st = pr.st || {}, cor = M.css(st.cor || "black"), sw = Math.max(0.6, (st.esp || 0.4) * 0.9), fill = st.preench ? M.css(st.preench, "none") : "none";
    const at = `stroke="${st.semLinha ? "none" : cor}" stroke-width="${sw}" fill="${fill}" ${st.tr ? 'stroke-dasharray="2 1.5"' : ""}`;
    if (pr.k === "L" || pr.k === "S") out.push(`<path d="M${pr.pts.map(p => T(p).map(f2).join(" ")).join("L")}${pr.fech ? "Z" : ""}" ${at}/>`);
    else if (pr.k === "M") out.push(`<path d="${pr.pares.map(([a, b]) => `M${T(a).map(f2).join(" ")}L${T(b).map(f2).join(" ")}`).join("")}" ${at}/>`);
    else if (pr.k === "C") { const [x, y] = T(pr.c); out.push(`<circle cx="${f2(x)}" cy="${f2(y)}" r="${f2(pr.r * k)}" ${at}/>`); }
    else if (pr.k === "E") { const [x, y] = T(pr.c); out.push(`<ellipse cx="${f2(x)}" cy="${f2(y)}" rx="${f2(pr.rx * k)}" ry="${f2(pr.ry * k)}" ${at}/>`); }
    else if (pr.k === "A") { const pts = []; for (let i = 0; i <= 24; i++) { const a = ((pr.a0 + ((pr.a1 - pr.a0) * i) / 24) * Math.PI) / 180; pts.push(T([pr.c[0] + pr.r * Math.cos(a), pr.c[1] + pr.r * Math.sin(a)])); } out.push(`<path d="M${pts.map(p => p.map(f2).join(" ")).join("L")}" ${at}/>`); }
    else if (pr.k === "D") { const [x, y] = T(pr.p); out.push(`<circle cx="${f2(x)}" cy="${f2(y)}" r="1.6" fill="${cor}"/>`); }
    else if (pr.k === "I" && pr.rgba) { const [x0, y1] = T([pr.x0, pr.y1]); out.push(`<image x="${f2(x0)}" y="${f2(y1)}" width="${f2((pr.x1 - pr.x0) * k)}" height="${f2((pr.y1 - pr.y0) * k)}" href="${urlImagem(pr)}" preserveAspectRatio="none"/>`); }
    else if (pr.k === "T" && comTexto && pr.txt) { const [x, y] = T(N.centroTexto(pr)); const t = String(pr.txt).replace(/\$|\\[a-zA-Z]+|[{}_^]/g, "").slice(0, 14); out.push(`<text x="${f2(x)}" y="${f2(y + 3)}" text-anchor="middle" font-size="${Math.max(6, Math.min(11, 0.3 * k))}" font-family="Georgia,serif" fill="${cor}">${t.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</text>`); }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${out.join("")}</svg>`;
}
function primsPecaPacote(pc) {
  try {
    const objs = objetosDePecaPacote(pc, {}, [0, 0]);
    const ctx = N.contextoNos(objs);
    return objs.flatMap(o => (o.t === "bruto" ? [] : N.primsDe(o, ctx)));
  } catch { return []; }
}
function substituirModelo(tk, par) {
  return String(tk).replace(/\{\{([^{}]+)\}\}/g, (m, ex) => {
    const k = ex.trim();
    if (par[k] !== undefined && typeof par[k] === "string" && isNaN(Number(par[k]))) return par[k];
    try { const nums = Object.fromEntries(Object.entries(par).map(([a, b]) => [a, Number(b)]).filter(([, b]) => isFinite(b))); return M.fmt(M.compilar(k, Object.keys(nums))(nums), 3); } catch { return m; }
  });
}
function objetosDePecaPacote(pc, valores, p) {
  const par = {};
  for (const q of pc.parametros || []) par[q.chave] = valores[q.chave] !== undefined ? valores[q.chave] : q.padrao;
  let objs;
  if (pc.objetos) objs = N.instanciar(JSON.parse(JSON.stringify(pc.objetos)));
  else {
    const cod = substituirModelo(pc.tikz, par);
    objs = N.lerCodigo("\\begin{tikzpicture}\n" + cod + "\n\\end{tikzpicture}").objs;
  }
  const brutos = objs.filter(o => o.t === "bruto");
  if (brutos.length && (p[0] || p[1])) for (const b of brutos) b.codigo = `\\begin{scope}[shift={(${M.fmt(p[0])},${M.fmt(p[1])})}]\n${b.codigo}\n\\end{scope}`;
  for (const o of objs) if (o.t !== "bruto") N.moverObj(o, p[0], p[1]);
  const req = pc.requer || {};
  if ((req.pacotes && req.pacotes.length) || (req.bibliotecas && req.bibliotecas.length)) objs.unshift({ id: N.novoId(), t: "bruto", codigo: `% requer: ${[...(req.pacotes || [])].join(", ")}${req.bibliotecas && req.bibliotecas.length ? `\n% requer-bibliotecas: ${req.bibliotecas.join(", ")}` : ""}` });
  return objs;
}
function abrirPecas() {
  const { el } = C;
  const { corpo, fechar } = painel("Peças", 560);
  let cat = "Todas", busca = "";
  const chips = el("div", { class: "tt-chips" }), grade = el("div", { class: "tt-grade-pecas" });
  const inp = el("input", { class: "campo", placeholder: "Buscar peça (ex.: lente, orbital, mola, Hall)" });
  inp.oninput = () => { busca = inp.value.toLowerCase(); desenha(); };
  const cats = ["Todas", ...CATEGORIAS, "Montagens", ...S.pacotes.map(p => "📦 " + p.nome)];
  const desenhaChips = () => { chips.innerHTML = ""; for (const c of cats) chips.append(el("button", { class: "tt-chip" + (c === cat ? " on" : ""), onclick: () => { cat = c; desenhaChips(); desenha(); } }, c)); };
  const cartao = (nome, svg, acao, sub) => el("button", { class: "tt-peca", onclick: acao }, el("span", { class: "tt-peca-img", html: svg }), el("span", {}, nome), sub ? el("small", {}, sub) : null);
  function desenha() {
    grade.innerHTML = "";
    const bate = (n, c) => (!busca || n.toLowerCase().includes(busca) || (c || "").toLowerCase().includes(busca));
    const porCat = {};
    if (cat === "Todas" || CATEGORIAS.includes(cat)) for (const [id, d] of Object.entries(PECAS)) {
      if ((cat === "Todas" || d.cat === cat) && bate(d.nome, d.cat)) (porCat[d.cat] ||= []).push([id, d]);
    }
    for (const c of Object.keys(porCat)) {
      grade.append(el("div", { class: "tt-cat" }, c.toUpperCase()));
      for (const [id, d] of porCat[c]) {
        let prims = [];
        try { const o = d.dois ? N.novo("peca", { tipo: id, a: [0, 0], b: [2.5, 0] }) : N.novo("peca", { tipo: id, p: [0, 0] }); prims = N.primsDe(o); } catch { /* */ }
        grade.append(cartao(d.nome, miniSvg(prims, 74, false), () => { escolherPeca(id); fechar(); }));
      }
    }
    if ((cat === "Todas" || cat === "Montagens")) {
      const ms = Object.entries(MONTAGENS).filter(([, m]) => bate(m.nome, "montagem"));
      if (ms.length) grade.append(el("div", { class: "tt-cat" }, "MONTAGENS PRONTAS"));
      for (const [id, m] of ms) {
        const objs = N.instanciar(m.objs()), ctx = N.contextoNos(objs);
        grade.append(cartao(m.nome, miniSvg(objs.flatMap(o => N.primsDe(o, ctx)), 74, false), () => { S.peca = { montagem: id }; S.ferr = "peca"; desenharFerramentas(); mostrarDica("Toque onde a montagem vai começar."); fechar(); }));
      }
    }
    for (const pk of S.pacotes) {
      const nomeCat = "📦 " + pk.nome;
      if (cat !== "Todas" && cat !== nomeCat) continue;
      const dados = S.pacotesCarregados[pk.arquivo];
      if (!dados || !dados.pecas) continue;
      const lista = dados.pecas.filter(pc => bate(pc.nome, pc.categoria));
      if (!lista.length) continue;
      grade.append(el("div", { class: "tt-cat" }, ("PACOTE · " + pk.nome).toUpperCase()));
      for (const pc of lista) grade.append(cartao(pc.nome, miniSvg(primsPecaPacote(pc), 74, false), () => { escolherPecaPacote(pk.arquivo, pc); fechar(); }, pc.categoria));
    }
    if (!grade.children.length) grade.append(el("p", { class: "dica" }, "Nenhuma peça encontrada."));
  }
  corpo.append(inp, chips, grade, el("div", { class: "botoes", style: "margin-top:8px" }, el("button", { class: "bt", onclick: () => { fechar(); abrirGerenciadorPacotes(); } }, "📦 Pacotes de desenhos…")));
  desenhaChips(); desenha();
}
function escolherPeca(id) {
  const d = PECAS[id];
  S.peca = { id, dois: !!d.dois, par: {} };
  S.ferr = "peca"; S.rasc = null;
  desenharFerramentas(); mostrarDica(d.dois ? `${d.nome}: arraste do início ao fim (ou toque para 2,5 cm).` : `${d.nome}: toque onde a peça vai ficar.`); desenhar();
}
async function escolherPecaPacote(arquivo, pc) {
  let valores = {};
  if (pc.parametros && pc.parametros.length) {
    const v = await C.modal({ titulo: pc.nome, campos: pc.parametros.map(q => ({ nome: q.chave, rotulo: q.rotulo || q.chave, valor: String(q.padrao ?? "") })), ok: "Usar" });
    if (!v) return;
    valores = v;
  }
  S.peca = { pacote: arquivo, pc, valores };
  S.ferr = "peca"; S.rasc = null; desenharFerramentas(); mostrarDica(`${pc.nome}: toque onde a peça vai ficar.`); desenhar();
}
function colocarPeca(q) {
  const pk = S.peca;
  if (!pk) return;
  guardar();
  let novos;
  if (pk.montagem) novos = N.instanciar(MONTAGENS[pk.montagem].objs()).map(o => { N.moverObj(o, q[0], q[1]); return o; });
  else if (pk.pc) novos = objetosDePecaPacote(pk.pc, pk.valores || {}, q);
  else novos = [N.novo("peca", { tipo: pk.id, p: q, ang: 0, esc: 1, par: { ...pk.par } })];
  S.objs.push(...novos);
  S.sel = new Set(novos.filter(o => o.t !== "bruto" || !/^% requer/.test(o.codigo)).map(o => o.id));
  S.hist.length && null;
  mudou(); escolherFerramenta("sel");
}

// ---------------------------------------------------------------- gerenciador de pacotes (JSON)
export const FORMATO_PACOTE = `{
  "formato": "titikz-pacote",
  "versao": 1,
  "nome": "Nome do pacote",
  "descricao": "Para que serve",
  "autor": "quem fez",
  "pecas": [
    {
      "id": "identificador-unico",
      "nome": "Nome que aparece na lista",
      "categoria": "Óptica",
      "descricao": "opcional",
      "parametros": [ { "chave": "h", "rotulo": "Altura (cm)", "tipo": "num", "padrao": 1.6 },
                      { "chave": "rotulo", "rotulo": "Rótulo", "tipo": "txt", "padrao": "SLM" } ],
      "tikz": "\\\\draw[fill=gray!20] (-0.15,{{-h/2}}) rectangle (0,{{h/2}});\\n\\\\node[above] at (0,{{h/2}}) {{{rotulo}}};",
      "requer": { "pacotes": [], "bibliotecas": [] }
    },
    {
      "id": "outra-peca",
      "nome": "Peça salva de um desenho",
      "categoria": "Minhas peças",
      "objetos": [ { "t": "seg", "a": [0,0], "b": [2,0], "st": { "cor": "red", "esp": 0.8, "seta": "fim" } } ]
    }
  ]
}`;
const PROMPT_PACOTE = `Crie um pacote de desenhos para o TiTikz (editor de figuras TikZ da Bancada TeX). Responda só com um arquivo .json neste formato:

${FORMATO_PACOTE}

Regras:
- Cada peça tem "tikz" (comandos TikZ SEM \\begin{tikzpicture}, desenhados em torno da origem, em cm) ou "objetos" (lista de objetos do TiTikz).
- No "tikz", {{chave}} é trocado pelo valor do parâmetro, e {{expressão}} é calculado (ex.: {{h/2}}, {{2*r}}). Para texto use {{rotulo}} dentro de chaves: {{{rotulo}}} vira {SLM}.
- Prefira comandos simples (\\draw, \\fill, \\node, circle, rectangle, arc, plot coordinates): o TiTikz transforma esses em objetos editáveis pelo desenho. O que for mais complexo fica guardado e aparece pela prévia compilada.
- Liste em "requer" os pacotes LaTeX e as bibliotecas TikZ que o código usa.
- Teste mentalmente que cada peça compila num documento standalone com tikz.

O pacote que eu quero: `;
async function abrirGerenciadorPacotes() {
  const { el } = C;
  await carregarPacotes();
  const { corpo, fechar } = painel("Pacotes de desenhos", 600);
  corpo.append(el("p", { class: "dica", style: "margin:0" }, "Pacotes são arquivos .json com peças prontas. Importe um pacote (por exemplo, feito pelo Claude a seu pedido), crie os seus a partir de desenhos e edite ou exporte os que existem."));
  const arq = el("input", { type: "file", accept: ".json,application/json", hidden: true });
  arq.onchange = async () => {
    const f = arq.files[0]; if (!f) return;
    try {
      const txt = await f.text(); const obj = JSON.parse(txt);
      await C.api("/api/titikz/pacote?arquivo=" + enc(f.name), { method: "PUT", body: JSON.stringify(obj), headers: { "Content-Type": "application/json" } });
      C.aviso("Pacote importado: " + (obj.nome || f.name)); fechar(); abrirGerenciadorPacotes();
    } catch (e) { C.aviso("Não deu para importar: " + e.message, 9000); }
  };
  corpo.append(el("div", { class: "tt-linha-bts" },
    el("button", { class: "bt-prim", onclick: () => arq.click() }, "Importar .json"),
    el("button", { class: "bt", onclick: async () => { const v = await C.modal({ titulo: "Novo pacote", campos: [{ nome: "n", rotulo: "Nome do pacote", obrigatorio: true }, { nome: "d", rotulo: "Descrição" }], ok: "Criar" }); if (!v) return; try { await C.api("/api/titikz/pacote?arquivo=" + enc(v.n), { method: "PUT", body: JSON.stringify({ formato: "titikz-pacote", versao: 1, nome: v.n, descricao: v.d || "", pecas: [{ id: "exemplo", nome: "Exemplo", categoria: v.n, tikz: "\\draw (0,0) circle (0.5);" }] }), headers: { "Content-Type": "application/json" } }); fechar(); abrirGerenciadorPacotes(); } catch (e) { C.aviso(e.message, 8000); } } }, "Novo pacote"),
    el("button", { class: "bt", onclick: () => C.copiar(PROMPT_PACOTE).then(() => C.aviso("Prompt copiado. Cole no Claude e descreva o pacote que você quer.", 6000)) }, "Copiar prompt para pedir ao Claude"), arq));
  for (const p of S.pacotes) {
    const linha = el("div", { class: "tt-pacote" },
      el("div", { style: "flex:1;min-width:0" }, el("b", {}, p.nome), el("div", { class: "dica", style: "margin:0" }, `${p.n} peça(s) · ${p.editavel ? "editável" : "vem com o app"}${p.descricao ? " · " + p.descricao : ""}`),
        p.erros && p.erros.length ? el("div", { class: "alerta", style: "margin-top:4px" }, p.erros.join(" ")) : null),
      el("button", { class: "bt", onclick: () => editarPacote(p) }, p.editavel ? "Editar" : "Ver"),
      el("button", { class: "bt", onclick: async () => { const d = S.pacotesCarregados[p.arquivo] || await C.api("/api/titikz/pacote?arquivo=" + enc(p.arquivo)); baixar(JSON.stringify(d, null, 1), (p.arquivo.split(":").pop() || "pacote.json"), "application/json"); } }, "Exportar"),
      !p.editavel ? el("button", { class: "bt", onclick: async () => { const d = await C.api("/api/titikz/pacote?arquivo=" + enc(p.arquivo)); d.nome = d.nome + " (cópia)"; await C.api("/api/titikz/pacote?arquivo=" + enc(d.nome), { method: "PUT", body: JSON.stringify(d), headers: { "Content-Type": "application/json" } }); fechar(); S.pacotesCarregados = {}; abrirGerenciadorPacotes(); } }, "Duplicar") :
        el("button", { class: "tt-ic tt-lixo", title: "Apagar pacote", onclick: async () => { if (!(await C.modal({ titulo: "Apagar o pacote " + p.nome + "?", texto: "Ele vai para a lixeira da Bancada.", ok: "Apagar" }))) return; await C.post("/api/titikz/pacote", { acao: "apagar", arquivo: p.arquivo }); delete S.pacotesCarregados[p.arquivo]; fechar(); abrirGerenciadorPacotes(); } }, "🗑"));
    corpo.append(linha);
  }
  corpo.append(el("details", { class: "co-det" }, el("summary", {}, "Formato do arquivo .json"), el("pre", { class: "fig-codigo", style: "max-height:300px" }, FORMATO_PACOTE)));
}
async function editarPacote(p) {
  const { el } = C;
  const dados = await C.api("/api/titikz/pacote?arquivo=" + enc(p.arquivo));
  const { corpo, fechar } = painel((p.editavel ? "Editar " : "") + p.nome, 640);
  const nome = el("input", { class: "campo", value: dados.nome || "", disabled: !p.editavel }), desc = el("input", { class: "campo", value: dados.descricao || "", disabled: !p.editavel });
  const lista = el("div");
  const salvar = async () => {
    dados.nome = nome.value.trim() || dados.nome; dados.descricao = desc.value;
    try { await C.api("/api/titikz/pacote?arquivo=" + enc(p.arquivo), { method: "PUT", body: JSON.stringify(dados), headers: { "Content-Type": "application/json" } }); S.pacotesCarregados[p.arquivo] = dados; C.aviso("Pacote salvo."); }
    catch (e) { C.aviso(e.message, 9000); }
  };
  const desenhaLista = () => {
    lista.innerHTML = "";
    dados.pecas.forEach((pc, i) => {
      const n = el("input", { class: "campo", value: pc.nome, disabled: !p.editavel }), c = el("input", { class: "campo", value: pc.categoria || "", placeholder: "categoria", disabled: !p.editavel, style: "max-width:150px" });
      n.onchange = () => (pc.nome = n.value); c.onchange = () => (pc.categoria = c.value);
      lista.append(el("div", { class: "tt-pacote" }, el("span", { class: "tt-peca-img", html: miniSvg(primsPecaPacote(pc), 56, false) }), n, c,
        el("button", { class: "bt", onclick: () => editarPecaJson(pc, () => { desenhaLista(); }) }, p.editavel ? "Código" : "Ver"),
        p.editavel ? el("button", { class: "tt-ic tt-lixo", title: "Tirar do pacote", onclick: () => { dados.pecas.splice(i, 1); desenhaLista(); } }, "🗑") : null));
    });
  };
  const json = el("textarea", { class: "campo", rows: 14, style: "font-family:var(--mono);font-size:12px", disabled: !p.editavel });
  const det = el("details", { class: "co-det" }, el("summary", {}, "Editar o arquivo .json inteiro"), json,
    p.editavel ? el("button", { class: "bt", style: "margin-top:6px", onclick: async () => { try { const o = JSON.parse(json.value); Object.keys(dados).forEach(k => delete dados[k]); Object.assign(dados, o); nome.value = dados.nome; desc.value = dados.descricao || ""; desenhaLista(); await salvar(); } catch (e) { C.aviso("JSON inválido: " + e.message, 8000); } } }, "Aplicar o JSON") : null);
  det.addEventListener("toggle", () => { if (det.open) json.value = JSON.stringify(dados, null, 1); });
  corpo.append(linhaCampo("Nome", nome), linhaCampo("Descrição", desc), el("div", { class: "fig-rot" }, "PEÇAS"), lista, det,
    el("div", { class: "botoes" }, el("button", { class: "bt", onclick: () => { fechar(); abrirGerenciadorPacotes(); } }, "Voltar"), p.editavel ? el("button", { class: "bt-prim", onclick: async () => { await salvar(); fechar(); abrirGerenciadorPacotes(); } }, "Salvar pacote") : null));
  desenhaLista();
}
function editarPecaJson(pc, depois) {
  const { el } = C;
  const fundo = el("div", { class: "fundo-modal", style: "z-index:80" });
  const ta = el("textarea", { class: "campo", rows: 16, style: "font-family:var(--mono);font-size:12px" }); ta.value = JSON.stringify(pc, null, 1);
  const prev = el("div", { class: "tt-prev-peca" });
  const atual = () => { try { prev.innerHTML = miniSvg(primsPecaPacote(JSON.parse(ta.value)), 160, true); } catch (e) { prev.textContent = "JSON inválido: " + e.message; } };
  ta.oninput = atual;
  fundo.append(el("div", { class: "modal", style: "width:min(760px,100%)" }, el("h2", {}, "Peça: " + pc.nome), el("div", { style: "display:flex;gap:12px;flex-wrap:wrap" }, el("div", { style: "flex:1 1 360px" }, ta), prev),
    el("div", { class: "botoes" }, el("button", { class: "bt", onclick: () => fundo.remove() }, "Cancelar"), el("button", { class: "bt-prim", onclick: () => { try { const o = JSON.parse(ta.value); Object.keys(pc).forEach(k => delete pc[k]); Object.assign(pc, o); fundo.remove(); depois(); } catch (e) { C.aviso("JSON inválido: " + e.message); } } }, "Aplicar"))));
  document.body.append(fundo); atual();
}
async function salvarSelecaoComoPeca() {
  const sel = S.objs.filter(o => S.sel.has(o.id));
  if (!sel.length) return;
  await carregarPacotes();
  const editaveis = S.pacotes.filter(p => p.editavel);
  const v = await C.modal({ titulo: "Salvar como peça", campos: [{ nome: "n", rotulo: "Nome da peça", obrigatorio: true }, { nome: "c", rotulo: "Categoria", valor: "Minhas peças" }, { nome: "p", rotulo: "Pacote", opcoes: ["Minhas peças", ...editaveis.map(p => p.nome).filter(n => n !== "Minhas peças")], valor: "Minhas peças" }], ok: "Salvar" });
  if (!v) return;
  const ctx = N.contextoNos(S.objs);
  const cx = N.caixa(sel.flatMap(o => primsObj(o, ctx))) || [0, 0, 0, 0];
  const centro = [-(cx[0] + cx[2]) / 2, -(cx[1] + cx[3]) / 2].map(x => Math.round(x * 100) / 100);
  const objetos = sel.map(o => { const c = JSON.parse(JSON.stringify(o)); delete c.id; delete c._f; N.moverObj(c, centro[0], centro[1]); return c; });
  const alvo = editaveis.find(p => p.nome === v.p);
  let dados = alvo ? await C.api("/api/titikz/pacote?arquivo=" + enc(alvo.arquivo)) : { formato: "titikz-pacote", versao: 1, nome: "Minhas peças", descricao: "Peças salvas a partir dos meus desenhos", pecas: [] };
  const id = v.n.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-") + "-" + Date.now().toString(36).slice(-4);
  dados.pecas.push({ id, nome: v.n, categoria: v.c || "Minhas peças", objetos });
  try { await C.api("/api/titikz/pacote?arquivo=" + enc(alvo ? alvo.arquivo : "minhas-pecas.json"), { method: "PUT", body: JSON.stringify(dados), headers: { "Content-Type": "application/json" } }); S.pacotesCarregados = {}; await carregarPacotes(); C.aviso("Peça salva em " + dados.nome + "."); }
  catch (e) { C.aviso(e.message, 8000); }
}

// ======================================================================= gráficos de funções
function abrirGrafico(obj = null, inicial = null) {
  const { el } = C;
  const novo = !obj;
  const o = obj ? JSON.parse(JSON.stringify(obj)) : inicial ? JSON.parse(JSON.stringify(inicial)) : { t: "funcao", modo: "y", f: "4-x^2", g: "", de: "-2.5", ate: "2.5", amostras: 200, sx: 1, sy: 0.6, p: [0, 0], cor: "blue", esp: 0.8, nome: "$f(x)$", eixos: true, marcas: true, numeros: true, params: "", area: false, areaDe: "-1", areaAte: "1.5", areaCor: "gray!25" };
  const { corpo, fechar } = painel(novo ? "Gráfico de função" : "Editar gráfico", 620);
  const prev = el("div", { class: "tt-prev-graf" }), erros = el("div", { class: "erro-msg" }), cod = el("pre", { class: "fig-codigo", style: "max-height:150px" });
  let t;
  const atual = () => { clearTimeout(t); t = setTimeout(() => {
    const r = N.calcFuncao(o);
    erros.textContent = r.erros.join(" · ");
    prev.innerHTML = miniSvg(r.prims, 540, true, 260);
    cod.textContent = N.tikzDe({ ...o, id: "x" }).join("\n").slice(0, 1600) + "…";
  }, 150); };
  const inp = (k, rot, dica = "", mono = true) => { const i = el("input", { class: "campo", value: o[k] ?? "", placeholder: dica, style: mono ? "font-family:var(--mono)" : "" }); i.oninput = () => { o[k] = i.value; atual(); }; return linhaCampo(rot, i); };
  const num = (k, rot, passo = 0.1) => { const i = el("input", { class: "campo", type: "number", step: passo, value: o[k] ?? "" }); i.oninput = () => { o[k] = i.value === "" ? null : parseFloat(i.value); atual(); }; return linhaCampo(rot, i); };
  const chk = (k, rot) => { const c = el("input", { type: "checkbox", checked: o[k] !== false && !!(o[k] ?? false) }); c.onchange = () => { o[k] = c.checked; atual(); }; return el("label", { class: "tt-check" }, c, rot); };
  const area = el("div", { class: "tt-grupo" });
  const modos = el("div", { class: "tt-chips" });
  const presets = el("select", { class: "campo" }, el("option", { value: "" }, "Funções prontas (Bessel, Laguerre–Gauss, Airy, Lorentz…)"), ...PRESETS_FUNCOES.map((p, i) => el("option", { value: i }, p.grupo + " · " + p.nome)));
  presets.onchange = () => { const p = PRESETS_FUNCOES[+presets.value]; if (!p) return; Object.assign(o, JSON.parse(JSON.stringify(p.o))); desenhaCampos(); atual(); };
  function desenhaCampos() {
    modos.innerHTML = "";
    for (const [m, n] of [["y", "y = f(x)"], ["param", "Paramétrica"], ["polar", "Polar"], ["campo", "Campo vetorial"]]) modos.append(el("button", { class: "tt-chip" + (o.modo === m ? " on" : ""), onclick: () => { o.modo = m; desenhaCampos(); atual(); } }, n));
    area.innerHTML = "";
    if (o.modo === "y") area.append(inp("f", "f(x) =", "4 - x^2   ·   sen(x)   ·   e^(-x^2)   ·   J(1,x)"), el("div", { class: "tt-2" }, inp("de", "x de"), inp("ate", "até")));
    if (o.modo === "param") area.append(inp("f", "x(t) =", "cos(t)"), inp("g", "y(t) =", "sen(2t)"), el("div", { class: "tt-2" }, inp("de", "t de"), inp("ate", "até")));
    if (o.modo === "polar") area.append(inp("f", "r(θ) =", "1 + cos(θ)"), el("div", { class: "tt-2" }, inp("de", "θ de"), inp("ate", "até")));
    if (o.modo === "campo") area.append(inp("f", "Fx(x, y) =", "-y"), inp("g", "Fy(x, y) =", "x"), num("nCampo", "Setas por lado", 1));
    area.append(inp("params", "Parâmetros (opcional)", "w=1; l=2; p=0"), el("p", { class: "dica", style: "margin:0" }, "Escreva do jeito natural: 2x+1, sen(x), e^x, x². Especiais: J(n,x), Y(n,x), I(n,x), K(n,x), Ai(x), Bi(x), L(p,l,x), H(n,x), P(l,x), gamma, erf, sinc, jinc. Ângulos em radianos."));
    if (o.modo === "y") {
      area.append(el("div", { class: "fig-rot" }, "ÁREA E SEGUNDA CURVA"), chk("area", "Pintar a área sob a curva"), el("div", { class: "tt-2" }, inp("areaDe", "de"), inp("areaAte", "até")),
        chk("entre", "Segunda curva g(x) (e área entre f e g)"), inp("g", "g(x) =", "x/2"), inp("nome2", "Nome da 2ª curva", "$g(x)$", false), chk("normalizar", "Normalizar o pico em 1"));
    }
    area.append(el("div", { class: "fig-rot" }, "APARÊNCIA"), linhaCampo("Cor", campoCor(o.cor, v => { o.cor = v || "blue"; atual(); })), inp("nome", "Nome na curva", "$f(x)$", false),
      el("div", { class: "tt-2" }, num("sx", "cm por unidade em x", 0.1), num("sy", "cm por unidade em y", 0.1)), num("amostras", "Amostras", 10), num("limY", "Limitar y entre ± (vazio = automático)", 1),
      el("div", { class: "fig-rot" }, "EIXOS"), chk("eixos", "Mostrar eixos"), chk("marcas", "Marcas"), chk("numeros", "Números nas marcas"), chk("marcasPi", "Marcas em múltiplos de π/2"), chk("grade", "Grade"),
      el("div", { class: "tt-2" }, inp("xmin", "x mín. (vazio = auto)"), inp("xmax", "x máx.")), el("div", { class: "tt-2" }, inp("ymin", "y mín."), inp("ymax", "y máx.")),
      el("div", { class: "tt-2" }, inp("passoX", "Marcas em x a cada"), inp("passoY", "Marcas em y a cada")), el("div", { class: "tt-2" }, inp("rotX", "Rótulo do eixo x", "$x$", false), inp("rotY", "Rótulo do eixo y", "$y$", false)));
  }
  corpo.append(presets, modos, el("div", { class: "fig-rot" }, "PRÉVIA"), prev, erros, area, el("details", { class: "co-det" }, el("summary", {}, "Código que vai para o desenho"), cod),
    el("p", { class: "dica" }, "O TiTikz calcula a curva e escreve os pontos no código: funcionam funções que o TikZ não tem (Bessel, Laguerre, Airy…), e onde a função “explode” o traço é quebrado sem dar erro no LaTeX."),
    el("div", { class: "botoes" }, el("button", { class: "bt", onclick: fechar }, "Cancelar"), el("button", { class: "bt-prim", onclick: () => {
      const r = N.calcFuncao(o); if (r.erros.length) return C.aviso(r.erros[0], 7000);
      if (novo) { adicionar({ ...o, id: N.novoId(), p: lugarLivre() }); ajustarVista(); } else { guardar(); const i = S.objs.findIndex(x => x.id === obj.id); S.objs[i] = { ...o, id: obj.id }; cachePrims.delete(obj.id); mudou(); }
      fechar();
    } }, novo ? "Colocar no desenho" : "Salvar")));
  desenhaCampos(); atual();
}

// ======================================================================= feixes (mapas 2D)
function abrirFeixe(obj = null) {
  const { el } = C;
  const novo = !obj;
  const o = obj ? JSON.parse(JSON.stringify(obj)) : { t: "feixe", modo: "LG", grandeza: "int", l: 1, rp: 0, m: 1, n: 0, kr: 5, wg: 2.5, s: 0.4, a: 0.1, r0: 1.5, dr: 0.15, expr: "exp(-x^2-y^2)*cos(3*phi)^2", alcance: 3, N: 64, tam: 4, cmap: "", eixos: true, barra: true, vista: "2d", titulo: "", p: [0, 0] };
  const { corpo, fechar } = painel(novo ? "Feixes: mapas de intensidade e fase" : "Editar mapa de feixe", 620);
  const prev = el("div", { class: "tt-prev-graf" }), area = el("div", { class: "tt-grupo" });
  const atual = () => { const oo = normalizarFeixe(o); prev.innerHTML = miniSvg(N.primsDe({ ...oo, p: [0, 0] }), 540, true, 280); };
  const num = (k, rot, passo = 1) => { const i = el("input", { class: "campo", type: "number", step: passo, value: o[k] ?? "" }); i.oninput = () => { o[k] = parseFloat(i.value); atual(); }; return linhaCampo(rot, i); };
  const sel = (k, rot, ops) => { const s = el("select", { class: "campo" }, ...ops.map(([v, t]) => el("option", { value: v, selected: String(o[k] ?? "") === String(v) }, t))); s.onchange = () => { o[k] = s.value; desenha(); atual(); }; return linhaCampo(rot, s); };
  const chk = (k, rot) => { const c = el("input", { type: "checkbox", checked: !!o[k] }); c.onchange = () => { o[k] = c.checked; atual(); }; return el("label", { class: "tt-check" }, c, rot); };
  const txt = (k, rot, dica) => { const i = el("input", { class: "campo", value: o[k] ?? "", placeholder: dica }); i.oninput = () => { o[k] = i.value; delete o._f; atual(); }; return linhaCampo(rot, i); };
  function desenha() {
    area.innerHTML = "";
    area.append(sel("modo", "Feixe", Object.entries(N.MODOS_FEIXE).map(([k, v]) => [k, v.replace(/\$|\\ell|_|\^|\{|\}|\\/g, m => ({ "\\ell": "ℓ" }[m] || ""))])), sel("grandeza", "O que mostrar", Object.entries(N.GRANDEZAS)));
    if (["LG", "petalas"].includes(o.modo)) area.append(el("div", { class: "tt-2" }, num("l", "Carga topológica ℓ"), num("rp", "Ordem radial p")));
    if (o.modo === "HG") area.append(el("div", { class: "tt-2" }, num("m", "m"), num("n", "n")));
    if (o.modo === "BG") area.append(num("l", "Ordem ℓ"), el("div", { class: "tt-2" }, num("kr", "k_r (em 1/w₀)", 0.5), num("wg", "Abertura gaussiana (em w₀)", 0.5)));
    if (o.modo === "airy") area.append(el("div", { class: "tt-2" }, num("s", "Escala x₀", 0.05), num("a", "Truncamento a", 0.02)));
    if (o.modo === "perfeito") area.append(num("l", "Carga topológica ℓ"), el("div", { class: "tt-2" }, num("r0", "Raio do anel", 0.1), num("dr", "Espessura", 0.05)));
    if (o.modo === "expr") area.append(txt("expr", "f(x, y) (use r e phi se quiser)", "exp(-r^2)*cos(3*phi)^2"));
    area.append(el("div", { class: "fig-rot" }, "APARÊNCIA"), el("div", { class: "tt-2" }, num("alcance", "Mostrar até ± (em w₀)", 0.5), num("N", "Resolução (pontos por lado)", 8)),
      num("tam", "Tamanho na figura (cm)", 0.5), sel("cmap", "Mapa de cores", [["", "automático"], ...Object.entries(M.NOMES_MAPAS)]), sel("vista", "Vista", [["2d", "Mapa 2D (de cima)"], ["3d", "Superfície 3D"]]),
      chk("eixos", "Eixos com números"), chk("barra", "Barra de cores"), txt("titulo", "Título (opcional)", "$\\mathrm{LG}_0^1$"), txt("rotX", "Rótulo do eixo x", "$x/w_0$"), txt("rotY", "Rótulo do eixo y", "$y/w_0$"));
  }
  corpo.append(el("p", { class: "dica", style: "margin:0" }, "Campos no plano da cintura (z = 0), coordenadas em unidades de w₀. O mapa vai para o código como uma superfície do pgfplots com os valores calculados aqui."), prev, area,
    el("div", { class: "botoes" }, el("button", { class: "bt", onclick: () => { fechar(); perfilDoFeixe(o); } }, "Perfil 1D deste feixe"), el("button", { class: "bt", onclick: fechar }, "Cancelar"), el("button", { class: "bt-prim", onclick: () => {
      const oo = normalizarFeixe(o);
      if (novo) { adicionar({ ...oo, id: N.novoId(), p: lugarLivre() }); ajustarVista(); } else { guardar(); const i = S.objs.findIndex(x => x.id === obj.id); S.objs[i] = { ...oo, id: obj.id, p: obj.p }; cachePrims.delete(obj.id); mudou(); }
      fechar();
    } }, novo ? "Colocar no desenho" : "Salvar")));
  desenha(); atual();
}
function lugarLivre() {
  const ctx = N.contextoNos(S.objs);
  const cx = N.caixa(S.objs.flatMap(o => primsObj(o, ctx)));
  return cx ? [Math.ceil(cx[2] + 1.5), Math.round(cx[1])] : [0, 0];
}
function normalizarFeixe(o) {
  const c = { ...o };
  for (const k of ["l", "rp", "m", "n"]) if (typeof c[k] !== "number" || !isFinite(c[k])) c[k] = k === "l" || k === "m" ? 1 : 0;
  if (!Array.isArray(c.p)) c.p = [0, 0];
  return c;
}
function perfilDoFeixe(o) {
  const l = Math.round(o.l || 0), p = Math.round(o.rp || 0);
  const e = {
    LG: [`(sqrt(2)*abs(x))^(2*abs(l))*L(p,abs(l),2x^2)^2*e^(-2x^2)`, `l=${l}; p=${p}`, "$I(r)$"], petalas: [`(sqrt(2)*abs(x))^(2*abs(l))*L(p,abs(l),2x^2)^2*e^(-2x^2)`, `l=${l}; p=${p}`, "$I(r)$"],
    HG: [`H(m,sqrt(2)x)^2*e^(-2x^2)`, `m=${o.m || 0}`, "$I(x)$"], BG: [`J(l,kr*abs(x))^2*e^(-2x^2/wg^2)`, `l=${l}; kr=${o.kr || 5}; wg=${o.wg || 2.5}`, "$I(r)$"],
    airy: [`(Ai(x/s)*e^(a*x/s))^2`, `s=${o.s || 0.4}; a=${o.a || 0.1}`, "$I(x)$"], perfeito: [`e^(-2((abs(x)-r0)/dr)^2)`, `r0=${o.r0 || 1.5}; dr=${o.dr || 0.15}`, "$I(r)$"], gauss: ["e^(-2x^2)", "", "$I(r)$"],
  }[o.modo] || ["e^(-2x^2)", "", "$I$"];
  abrirGrafico(null, { t: "funcao", modo: "y", f: e[0], params: e[1], de: String(-(o.alcance || 3)), ate: String(o.alcance || 3), amostras: 400, sx: 1, sy: 2, p: [0, 0], cor: "red!80!black", esp: 0.8, nome: e[2], normalizar: true, eixos: true, marcas: true, numeros: true, rotX: "$x/w_0$", rotY: "$I$" });
}

// ======================================================================= biblioteca, exportar, prévia real
async function abrirBiblioteca() {
  const { el } = C;
  const { corpo, fechar } = painel("Biblioteca de figuras", 640);
  let dados = { pastas: [] }, pasta = S.pasta || "Geral", busca = "", soFav = false;
  const chips = el("div", { class: "tt-chips" }), grade = el("div", { class: "tt-grade-pecas" });
  const b = el("input", { class: "campo", placeholder: "Buscar figura" }); b.oninput = () => { busca = b.value.toLowerCase(); desenha(); };
  const fav = el("input", { type: "checkbox" }); fav.onchange = () => { soFav = fav.checked; desenha(); };
  const carregar = async () => { dados = await C.api("/api/titikz/biblioteca"); if (!dados.pastas.some(p => p.nome === pasta)) pasta = (dados.pastas[0] || {}).nome || "Geral"; desenha(); };
  const restaurarInp = el("input", { type: "file", accept: ".zip", hidden: true });
  restaurarInp.onchange = async () => { const f = restaurarInp.files[0]; if (!f) return; try { const r = await C.api("/api/titikz/restaurar", { method: "PUT", body: await f.arrayBuffer() }); C.aviso(`Backup restaurado (${r.arquivos} arquivos).`); carregar(); } catch (e) { C.aviso(e.message, 8000); } };
  function desenha() {
    chips.innerHTML = "";
    for (const p of dados.pastas) chips.append(el("button", { class: "tt-chip" + (p.nome === pasta ? " on" : ""), onclick: () => { pasta = p.nome; desenha(); } }, p.nome + " (" + p.figuras.length + ")"));
    chips.append(el("button", { class: "tt-chip", onclick: async () => { const v = await C.modal({ titulo: "Nova pasta", campos: [{ nome: "n", rotulo: "Nome", obrigatorio: true }], ok: "Criar" }); if (!v) return; await C.post("/api/titikz/acao", { acao: "nova-pasta", nome: v.n }); pasta = v.n; carregar(); } }, "+ pasta"));
    grade.innerHTML = "";
    const todas = busca || soFav ? dados.pastas.flatMap(p => p.figuras.map(f => ({ ...f, pasta: p.nome }))) : (dados.pastas.find(p => p.nome === pasta) || { figuras: [] }).figuras.map(f => ({ ...f, pasta }));
    const lista = todas.filter(f => (!busca || f.nome.toLowerCase().includes(busca)) && (!soFav || f.fav));
    if (!lista.length) grade.append(el("p", { class: "dica" }, "Nenhuma figura aqui ainda. Desenhe e toque em Salvar."));
    for (const f of lista) {
      const img = f.mini ? el("img", { src: `/api/titikz/miniatura?pasta=${enc(f.pasta)}&nome=${enc(f.nome)}&t=${Math.round(f.mod)}`, alt: "", loading: "lazy" }) : el("span", { class: "dica" }, "sem prévia");
      const card = el("div", { class: "tt-peca tt-fig" }, el("button", { class: "tt-peca-img", onclick: () => abrirFigura(f.pasta, f.nome).then(fechar) }, img),
        el("div", { class: "tt-fig-nome" }, el("span", {}, f.nome),
          el("button", { class: "tt-estrela" + (f.fav ? " on" : ""), title: "Favorita", onclick: async () => { await C.post("/api/titikz/acao", { acao: "favorito", pasta: f.pasta, nome: f.nome }); carregar(); } }, f.fav ? "★" : "☆"),
          el("button", { class: "tt-ic", title: "Mais", onclick: e => { const r = e.currentTarget.getBoundingClientRect(); C.menuEm(r.left, r.bottom, [
            { rotulo: "Abrir", acao: () => abrirFigura(f.pasta, f.nome).then(fechar) },
            { rotulo: "Renomear", acao: async () => { const v = await C.modal({ titulo: "Renomear", campos: [{ nome: "n", rotulo: "Novo nome", valor: f.nome, obrigatorio: true }], ok: "Renomear" }); if (v) { try { await C.post("/api/titikz/acao", { acao: "renomear", pasta: f.pasta, nome: f.nome, paraNome: v.n }); carregar(); } catch (er) { C.aviso(er.message); } } } },
            { rotulo: "Mover para outra pasta", acao: async () => { const v = await C.modal({ titulo: "Mover", campos: [{ nome: "p", rotulo: "Pasta", opcoes: dados.pastas.map(p => p.nome), valor: f.pasta }], ok: "Mover" }); if (v) { await C.post("/api/titikz/acao", { acao: "mover", pasta: f.pasta, nome: f.nome, paraPasta: v.p }); carregar(); } } },
            { rotulo: "Apagar", acao: async () => { if (await C.modal({ titulo: `Apagar “${f.nome}”?`, texto: "Ela vai para a lixeira da Bancada.", ok: "Apagar" })) { await C.post("/api/titikz/acao", { acao: "apagar", pasta: f.pasta, nome: f.nome }); carregar(); } } },
          ]); } }, "⋯")));
      grade.append(card);
    }
  }
  corpo.append(b, el("label", { class: "tt-check" }, fav, "Só favoritas"), chips, grade,
    el("div", { class: "tt-linha-bts", style: "margin-top:10px" }, el("a", { class: "bt", href: "/api/titikz/backup", download: "titikz-backup.zip", style: "text-decoration:none;color:inherit" }, "Backup (.zip)"), el("button", { class: "bt", onclick: () => restaurarInp.click() }, "Restaurar backup"), restaurarInp),
    el("p", { class: "dica" }, "As figuras ficam no aparelho como arquivos .tex de verdade, na pasta titikz da Bancada, e vão junto na sincronização pelo Google Drive."));
  carregar();
}
async function abrirFigura(pasta, nome) {
  const r = await C.api(`/api/titikz/fig?pasta=${enc(pasta)}&nome=${enc(nome)}`);
  S.pasta = pasta; S.nome = nome; R.nome.value = nome;
  guardar();
  carregarCodigo(r.codigo);
  ajustarVista();
}
function svgDoDesenho() {
  const ctx = N.contextoNos(S.objs);
  return miniSvg(S.objs.flatMap(o => primsObj(o, ctx)), 240, true);
}
async function salvarNaBiblioteca() {
  const v = await C.modal({ titulo: "Salvar na biblioteca", campos: [{ nome: "n", rotulo: "Nome da figura", valor: S.nome || "figura-" + new Date().toISOString().slice(0, 10), obrigatorio: true }, { nome: "p", rotulo: "Pasta", valor: S.pasta || "Geral", obrigatorio: true }], ok: "Salvar" });
  if (!v) return false;
  try {
    await C.api(`/api/titikz/fig?pasta=${enc(v.p)}&nome=${enc(v.n)}`, { method: "PUT", body: JSON.stringify({ codigo: codigoAtual(), svg: svgDoDesenho() }), headers: { "Content-Type": "application/json" } });
    S.nome = v.n; S.pasta = v.p; R.nome.value = v.n;
    C.aviso("Figura salva em " + v.p + "/" + v.n + ".");
    return true;
  } catch (e) { C.aviso(e.message, 8000); return false; }
}
function baixar(texto, nome, tipo = "text/plain") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([texto], { type: tipo + ";charset=utf-8" }));
  a.download = nome; document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
}
function menuMais(e) {
  const r = e.currentTarget.getBoundingClientRect();
  const nome = (S.nome || "figura").replace(/[^\w.-]+/g, "-");
  C.menuEm(r.left - 200, r.bottom + 4, [
    { rotulo: "Copiar o código", acao: () => C.copiar(codigoAtual()).then(() => C.aviso("Código copiado.")) },
    { rotulo: "Baixar .tex (só o tikzpicture)", acao: () => baixar(codigoAtual(), nome + ".tex") },
    { rotulo: "Baixar .tex completo (compila sozinho)", acao: () => baixar(N.documentoCompleto(codigoAtual()), nome + "-completo.tex") },
    navigator.share ? { rotulo: "Compartilhar o código", acao: () => navigator.share({ title: nome, text: codigoAtual() }).catch(() => {}) } : null,
    { sep: true },
    { rotulo: "Salvar na biblioteca", acao: salvarNaBiblioteca },
    { rotulo: "Biblioteca de figuras", acao: abrirBiblioteca },
    { rotulo: "Pacotes de desenhos", acao: abrirGerenciadorPacotes },
    { sep: true },
    { rotulo: "Nova figura (limpar)", acao: async () => { if (S.objs.length && !(await C.modal({ titulo: "Começar uma figura nova?", texto: "O desenho atual sai da tela (dá para desfazer).", ok: "Limpar" }))) return; guardar(); S.objs = []; S.sel = new Set(); S.nome = ""; R.nome.value = ""; mudou(); } },
    { rotulo: S.rotAuto ? "✓ Rótulos automáticos (A, B, α…)" : "Rótulos automáticos (A, B, α…)", acao: () => { S.rotAuto = !S.rotAuto; } },
    { rotulo: S.multi ? "✓ Selecionar vários com toques" : "Selecionar vários com toques", acao: () => { S.multi = !S.multi; } },
    { rotulo: "Opções da figura (tikzpicture)…", acao: async () => { const v = await C.modal({ titulo: "Opções da figura", texto: "Vão em \\begin{tikzpicture}[…]. Ex.: scale=1.2, font=\\small", campos: [{ nome: "o", rotulo: "Opções", valor: S.figOpts }], ok: "Aplicar" }); if (v) { guardar(); S.figOpts = v.o; mudou(); } } },
  ]);
}
async function previaReal() {
  const { el } = C;
  const fundo = el("div", { class: "fundo-modal", style: "z-index:80" });
  const caixa = el("div", { class: "tt-previa" }, el("p", { class: "dica" }, "Compilando com o LaTeX…"));
  const fechar = () => fundo.remove();
  fundo.onclick = e => { if (e.target === fundo) fechar(); };
  fundo.append(el("div", { class: "modal", style: "width:min(900px,100%)" }, el("h2", {}, "Prévia real (compilada)"), caixa, el("div", { class: "botoes" }, el("button", { class: "bt", onclick: fechar }, "Fechar"))));
  document.body.append(fundo);
  const cod = codigoAtual(), req = N.requisitos(cod);
  try {
    const r = await C.post("/api/titikz/render", { codigo: cod.replace(/^% Feito no TiTikz.*\n/, ""), completo: true, pacotes: req.pacotes, bibliotecas: req.bibliotecas, extras: req.extras });
    caixa.innerHTML = "";
    if (!r.pdf) { caixa.append(el("div", { class: "alerta" }, "Não compilou: " + r.erro), r.falta ? el("button", { class: "bt-prim", onclick: () => instalarPacotes([r.falta]) }, `Instalar o pacote ${r.falta}`) : null); return; }
    const bin = Uint8Array.from(atob(r.pdf), ch => ch.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bin], { type: "application/pdf" }));
    const m = await miniaturaPdf(url, Math.min(1600, Math.max(600, caixa.clientWidth * 1.6)));
    m.canvas.style.maxWidth = "100%"; m.canvas.style.height = "auto";
    caixa.append(m.canvas, el("div", { class: "tt-linha-bts" }, el("a", { class: "bt", href: url, download: (S.nome || "figura") + ".pdf", style: "text-decoration:none;color:inherit" }, "Baixar PDF")));
  } catch (e) { caixa.innerHTML = ""; caixa.append(el("div", { class: "alerta" }, e.message)); }
}
export async function instalarPacotes(pacotes) {
  if (!pacotes.length) return;
  const ok = await C.modal({ titulo: "Instalar pacotes do LaTeX?", texto: `Não encontrei neste aparelho: ${pacotes.join(", ")}. Baixar e instalar agora pela internet (tlmgr ou MiKTeX)? Pode levar alguns minutos.`, ok: "Instalar" });
  if (!ok) return;
  C.aviso("Instalando " + pacotes.join(", ") + "…", 120000);
  try {
    const r = await C.post("/api/titikz/instalar-pacotes", { pacotes });
    const falhas = r.resultados.filter(x => !x.ok);
    if (!falhas.length) C.aviso("Pacotes instalados: " + pacotes.join(", ") + ".", 6000);
    else C.aviso("Não consegui instalar " + falhas.map(f => f.pacote + " (" + f.msg + ")").join("; ") + ". Veja o LEIA-ME, seção TiTikz.", 15000);
  } catch (e) { C.aviso("Falhou: " + e.message, 9000); }
}

// ======================================================================= colar TikZ
async function colarTikz() {
  const { el } = C;
  const fundo = el("div", { class: "fundo-modal", style: "z-index:80" });
  const ta = el("textarea", { class: "campo", rows: 12, style: "font-family:var(--mono);font-size:12.5px", placeholder: "Cole aqui um código TikZ (feito à mão ou por uma IA)" });
  const fechar = () => fundo.remove();
  const aplicar = substituir => {
    const txt = ta.value; if (!txt.trim()) return;
    guardar();
    const r = N.lerCodigo(/\\begin\{(tikzpicture|circuitikz)\}/.test(txt) ? txt : "\\begin{tikzpicture}\n" + txt + "\n\\end{tikzpicture}");
    if (substituir) { S.objs = r.objs; if (r.figOpts != null) S.figOpts = r.figOpts; } else S.objs.push(...r.objs);
    S.sel = new Set(); mudou(); ajustarVista(); fechar();
    const n = r.objs.filter(o => o.t === "bruto" && o.codigo.replace(/%[^\n]*/g, "").trim()).length;
    C.aviso(n ? `${r.objs.length - n} objeto(s) viraram desenho editável; ${n} trecho(s) ficaram guardados como código (aparecem pela prévia compilada).` : `${r.objs.length} objeto(s) importados para o desenho.`, 7000);
  };
  fundo.append(el("div", { class: "modal", style: "width:min(720px,100%)" }, el("h2", {}, "Colar código TikZ"), el("p", { class: "dica", style: "margin:0" }, "O TiTikz reconstrói o desenho para você editar sem mexer no código. O que ele ainda não entende fica guardado intacto e aparece pela prévia compilada."), ta,
    el("div", { class: "botoes" }, el("button", { class: "bt", onclick: fechar }, "Cancelar"), el("button", { class: "bt", onclick: () => aplicar(false) }, "Acrescentar ao desenho"), el("button", { class: "bt-prim", onclick: () => aplicar(true) }, "Substituir o desenho"))));
  document.body.append(fundo);
  try { const t = await navigator.clipboard.readText(); if (t && /\\(draw|node|fill|begin\{tikzpicture)/.test(t)) ta.value = t; } catch { /* sem permissão */ }
  ta.focus();
}

// ======================================================================= inserir no documento (ambiente figure)
async function inserirNoDocumento() {
  if (!S.aoInserir) return;
  const codigo = codigoAtual();
  if (C.blocoExistente) { await S.aoInserir({ texto: codigo, requisitos: N.requisitos(codigo), substituir: true }); fecharTiTikz(); return; }
  const { el } = C;
  const nomeBase = (S.nome || "figura").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "figura";
  const op = { modo: "figura", legenda: "", rotulo: "fig:" + nomeBase, pos: "htbp", tam: "natural", larg: 0.8, esc: 1, centro: true, arquivo: false, porLinha: 2, paineis: [] };
  const { corpo, fechar } = painel("Inserir no documento", 620);
  const pre = el("pre", { class: "fig-codigo", style: "max-height:240px" });
  const area = el("div", { class: "tt-grupo" });
  let biblioteca = null;
  const corpoFig = (cod, larguraTexto) => {
    let c = cod.replace(/^% Feito no TiTikz.*\n/, "");
    if (op.tam === "largura") c = `\\resizebox{${larguraTexto || (op.larg + "\\linewidth")}}{!}{%\n${c}%\n}`;
    else if (op.tam === "escala" && Math.abs(op.esc - 1) > 1e-6) c = `\\scalebox{${op.esc}}{%\n${c}%\n}`;
    else if (larguraTexto) c = `\\resizebox{${larguraTexto}}{!}{%\n${c}%\n}`;
    return c;
  };
  const caminhoArq = n => `figuras/${n}.tex`;
  const gerar = () => {
    const arquivos = [];
    const cod = n => { if (op.arquivo) { arquivos.push({ caminho: caminhoArq(n.nome), conteudo: n.codigo }); return `\\input{${caminhoArq(n.nome).replace(/\.tex$/, "")}}`; } return n.codigo.replace(/^% Feito no TiTikz.*\n/, ""); };
    const atual = { nome: nomeBase, codigo };
    let t;
    if (op.modo === "codigo") t = corpoFig(cod(atual));
    else if (op.modo === "figura") {
      const L = [`\\begin{figure}[${op.pos}]`];
      if (op.centro) L.push("  \\centering");
      L.push(...corpoFig(cod(atual)).split("\n").map(l => "  " + l));
      if (op.legenda || true) L.push(`  \\caption{${op.legenda}}`);
      if (op.rotulo) L.push(`  \\label{${op.rotulo}}`);
      L.push("\\end{figure}");
      t = L.join("\n");
    } else {
      const paineis = [{ ...atual, sub: op.subAtual || "" }, ...op.paineis];
      const w = (0.98 / Math.max(1, op.porLinha)).toFixed(2);
      const L = [`\\begin{figure}[${op.pos}]`, "  \\centering"];
      paineis.forEach((p, i) => {
        L.push(`  \\begin{subfigure}[b]{${w}\\linewidth}`, "    \\centering");
        L.push(...corpoFig(cod(p), "\\linewidth").split("\n").map(l => "    " + l));
        L.push(`    \\caption{${p.sub || ""}}`, `    \\label{${op.rotulo}-${String.fromCharCode(97 + i)}}`, "  \\end{subfigure}");
        L.push((i + 1) % op.porLinha === 0 && i < paineis.length - 1 ? "  \\par\\medskip" : i < paineis.length - 1 ? "  \\hfill" : "");
      });
      L.push(`  \\caption{${op.legenda}}`, `  \\label{${op.rotulo}}`, "\\end{figure}");
      t = L.filter(x => x !== "").join("\n");
    }
    return { texto: t, arquivos };
  };
  const atualiza = () => { pre.textContent = gerar().texto.slice(0, 4000); };
  const inp = (k, rot, dica) => { const i = el("input", { class: "campo", value: op[k], placeholder: dica || "" }); i.oninput = () => { op[k] = i.value; atualiza(); }; return linhaCampo(rot, i); };
  const chips = (k, ops, depois) => { const w = el("div", { class: "tt-chips" }); const d = () => { w.innerHTML = ""; for (const [v, t] of ops) w.append(el("button", { class: "tt-chip" + (op[k] === v ? " on" : ""), onclick: () => { op[k] = v; d(); if (depois) depois(); atualiza(); } }, t)); }; d(); return w; };
  async function desenhaArea() {
    area.innerHTML = "";
    if (op.modo !== "codigo") {
      area.append(inp("legenda", "Legenda (caption)", "Montagem experimental da pinça óptica."), inp("rotulo", "Rótulo (label)", "fig:montagem"));
      const posW = el("div", { class: "tt-chips" });
      const posD = () => { posW.innerHTML = ""; for (const [v, t] of [["htbp", "automática"], ["h", "aqui (h)"], ["t", "topo (t)"], ["b", "pé (b)"], ["p", "página própria (p)"], ["H", "exatamente aqui (H)"], ["!htbp", "forçar (!)"]]) posW.append(el("button", { class: "tt-chip" + (op.pos === v ? " on" : ""), onclick: () => { op.pos = v; posD(); atualiza(); } }, t)); };
      posD();
      area.append(linhaCampo("Posição na página", posW));
    }
    if (op.modo === "subfiguras") {
      area.append(inp("subAtual", "Legenda do painel (a) — esta figura", "Intensidade"), linhaCampo("Painéis por linha", chips("porLinha", [[1, "1"], [2, "2"], [3, "3"], [4, "4"]])));
      if (!biblioteca) { try { biblioteca = await C.api("/api/titikz/biblioteca"); } catch { biblioteca = { pastas: [] }; } }
      const lista = el("div", { class: "tt-lista-fig" });
      for (const p of biblioteca.pastas) for (const f of p.figuras) {
        const ja = op.paineis.find(x => x.pasta === p.nome && x.nome === f.nome);
        const c = el("input", { type: "checkbox", checked: !!ja });
        const sub = el("input", { class: "campo", placeholder: "legenda do painel", value: ja ? ja.sub : "", style: "max-width:220px" });
        c.onchange = async () => {
          if (c.checked) { const r = await C.api(`/api/titikz/fig?pasta=${enc(p.nome)}&nome=${enc(f.nome)}`); op.paineis.push({ pasta: p.nome, nome: f.nome.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w-]+/g, "-"), codigo: r.codigo, sub: sub.value }); }
          else op.paineis = op.paineis.filter(x => !(x.pasta === p.nome && x.nome === f.nome));
          atualiza();
        };
        sub.oninput = () => { const x = op.paineis.find(y => y.pasta === p.nome && y.nome === f.nome); if (x) { x.sub = sub.value; atualiza(); } };
        lista.append(el("label", { class: "tt-check" }, c, f.mini ? el("img", { src: `/api/titikz/miniatura?pasta=${enc(p.nome)}&nome=${enc(f.nome)}`, style: "width:44px;height:44px;object-fit:contain;background:#fff;border:1px solid var(--linha);border-radius:6px" }) : null, el("span", { style: "flex:1" }, p.nome + " / " + f.nome), sub));
      }
      if (!lista.children.length) lista.append(el("p", { class: "dica" }, "Salve outras figuras na Biblioteca para montar o painel com elas."));
      area.append(el("div", { class: "fig-rot" }, "OUTROS PAINÉIS (DA BIBLIOTECA)"), lista);
    }
    const tamW = chips("tam", [["natural", "tamanho natural"], ["largura", "ajustar à largura"], ["escala", "escala"]], () => desenhaArea());
    area.append(linhaCampo("Tamanho", tamW));
    if (op.tam === "largura") { const r = el("input", { type: "range", min: 0.3, max: 1, step: 0.05, value: op.larg }); const t = el("span", {}, Math.round(op.larg * 100) + "% da largura do texto"); r.oninput = () => { op.larg = +r.value; t.textContent = Math.round(op.larg * 100) + "% da largura do texto"; atualiza(); }; area.append(el("div", { class: "tt-check" }, r, t)); }
    if (op.tam === "escala") { const r = el("input", { class: "campo", type: "number", step: 0.1, min: 0.1, value: op.esc, style: "max-width:120px" }); r.oninput = () => { op.esc = +r.value || 1; atualiza(); }; area.append(linhaCampo("Fator de escala", r)); }
    const c1 = el("input", { type: "checkbox", checked: op.centro }); c1.onchange = () => { op.centro = c1.checked; atualiza(); };
    const c2 = el("input", { type: "checkbox", checked: op.arquivo }); c2.onchange = () => { op.arquivo = c2.checked; atualiza(); };
    if (op.modo === "figura") area.append(el("label", { class: "tt-check" }, c1, "Centralizar"));
    area.append(el("label", { class: "tt-check" }, c2, "Guardar o desenho num arquivo separado (figuras/" + nomeBase + ".tex) e usar \\input"));
    atualiza();
  }
  corpo.append(linhaCampo("Como inserir", chips("modo", [["figura", "Figura única"], ["subfiguras", "Painel de subfiguras (a), (b)…"], ["codigo", "Só o desenho, sem ambiente"]], () => desenhaArea())), area,
    el("div", { class: "fig-rot" }, "O QUE VAI ENTRAR NO TEXTO"), pre,
    el("p", { class: "dica" }, "Os pacotes e as bibliotecas que o desenho usa entram sozinhos no preâmbulo. Se algum pacote não estiver instalado neste aparelho, a Bancada oferece baixar pela internet."),
    el("div", { class: "botoes" }, el("button", { class: "bt", onclick: fechar }, "Voltar ao desenho"), el("button", { class: "bt-prim", onclick: async () => {
      const g = gerar();
      const todos = [codigo, ...op.paineis.map(p => p.codigo)].join("\n");
      const req = N.requisitos(todos);
      if (op.tam !== "natural" || op.modo === "subfiguras") req.pacotes.push("graphicx");
      if (op.modo === "subfiguras") req.pacotes.push("subcaption");
      if (op.pos.includes("H")) req.pacotes.push("float");
      await S.aoInserir({ texto: g.texto, requisitos: req, arquivos: g.arquivos, substituir: false });
      fechar(); fecharTiTikz();
    } }, "Inserir")));
  desenhaArea();
}
export { N as nucleo };
