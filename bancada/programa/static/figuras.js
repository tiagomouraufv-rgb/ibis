// Bancada TeX — assistente de figuras (Fase 4): escolha, arranjo, largura, posição, legendas, recorte e prévia na página.
import { miniaturaPdf } from "./pdf.js";

const LETRAS = "abcdefghijklmnop";
const EXT_IMG = /\.(png|jpe?g|pdf|eps)$/i;

export async function abrirAssistenteFiguras(ctx) {
  const { P, el, api, enc, inserirTexto, garantirPacote, aviso, enviarArquivos } = ctx;
  // documento em duas colunas?
  let duasColunas = false, larguraTexto = 16.0, larguraColuna = 8.6, larguraPagina = 17.8;
  try {
    const t = await ctx.textoPrincipal();
    const m = /\\documentclass(?:\[([^\]]*)\])?\{([^}]+)\}/.exec(t) || [];
    const opc = m[1] || "", cl = m[2] || "";
    duasColunas = /twocolumn/.test(opc) || (/^revtex/.test(cl) && !/onecolumn|preprint/.test(opc));
    if (/^revtex/.test(cl)) { larguraColuna = 8.6; larguraPagina = 17.8; }
    else { larguraColuna = 8.2; larguraPagina = 17.0; }
  } catch {}

  const S = {
    sel: [], layout: "lado", w: 100, star: false, pcols: duasColunas ? 2 : 1, pos: "htbp", titulos: false, subs: {},
    legenda: "", rotulo: "fig:" + Date.now().toString(36).slice(-4), curta: "", acima: false, rot: false,
    cortes: {}, editando: null, info: {}, miniaturas: {},
  };
  const imagens = () => (P.arvore || []).filter(i => !i.pasta && EXT_IMG.test(i.caminho) && !(/^[^/]+\.pdf$/i.test(i.caminho) && (P.arvore || []).some(j => j.caminho === i.caminho.replace(/\.pdf$/i, ".tex"))));

  // ---------- estrutura do modal
  const fundo = el("div", { class: "fundo-modal fig-fundo" });
  const fechar = () => { fundo.remove(); document.removeEventListener("keydown", esc); };
  const esc = e => { if (e.key === "Escape" && !document.querySelector(".menu")) fechar(); };
  document.addEventListener("keydown", esc);
  const listaImg = el("div", { class: "fig-lista" });
  const controles = el("div", { class: "fig-controles" });
  const direita = el("div", { class: "fig-direita" });
  const bInserir = el("button", { class: "bt-prim" }, "Inserir no texto");
  const caixa = el("div", { class: "fig-modal", role: "dialog", "aria-label": "Assistente de figuras" },
    el("div", { class: "fig-cab" },
      el("div", { style: "flex:1;min-width:0" }, el("h2", { style: "margin:0;font-size:18px" }, "Inserir figura"),
        el("div", { style: "font-size:13px;color:#5B6370" }, "Toque nas imagens na ordem em que devem aparecer. A prévia mostra o espaço aproximado na página.")),
      el("button", { class: "bt", onclick: fechar }, "Cancelar"), bInserir),
    el("div", { class: "fig-corpo" }, listaImg, controles, direita));
  fundo.append(caixa);
  document.body.append(fundo);

  // ---------- informações das imagens (tamanho natural em pontos) e miniaturas
  async function carregarInfo(c) {
    if (S.info[c]) return S.info[c];
    const url = P.base + "/arquivo?caminho=" + enc(c);
    let info = { bp: null, tipo: c.split(".").pop().toLowerCase(), url };
    try {
      if (/\.pdf$/i.test(c)) { const m = await miniaturaPdf(url, 600); info.bp = m.bp; info.canvas = m.canvas; }
      else if (/\.(png|jpe?g)$/i.test(c)) { const r = await api(P.base + "/imagem-info?caminho=" + enc(c)); info.bp = r.bp || null; }
    } catch {}
    S.info[c] = info;
    return info;
  }
  function miniatura(c) {
    const box = el("span", { class: "fig-mini" });
    if (/\.(png|jpe?g)$/i.test(c)) box.append(el("img", { src: P.base + "/arquivo?caminho=" + enc(c), alt: "" }));
    else if (/\.pdf$/i.test(c)) carregarInfo(c).then(i => { if (i.canvas) { const k = document.createElement("canvas"); k.width = i.canvas.width; k.height = i.canvas.height; k.getContext("2d").drawImage(i.canvas, 0, 0); box.append(k); } else box.append("PDF"); });
    else box.append(el("span", { style: "font-size:11px;color:#6B7280" }, "EPS"));
    return box;
  }

  // ---------- lista de imagens
  function desenharLista() {
    listaImg.innerHTML = "";
    listaImg.append(el("div", { class: "fig-rot" }, "IMAGENS DO PROJETO"));
    const imgs = imagens();
    if (!imgs.length) listaImg.append(el("p", { class: "dica" }, "Nenhuma imagem no projeto ainda. Envie as figuras (PNG, JPG ou PDF) pelo botão abaixo."));
    const grade = el("div", { class: "fig-grade" });
    for (const it of imgs) {
      const i = S.sel.indexOf(it.caminho);
      grade.append(el("button", { class: "fig-item" + (i >= 0 ? " sel" : ""), title: it.caminho, "aria-pressed": i >= 0 ? "true" : "false",
        onclick: () => { if (i >= 0) S.sel.splice(i, 1); else { S.sel.push(it.caminho); carregarInfo(it.caminho); } if (S.editando && !S.sel.includes(S.editando)) S.editando = null; tudo(); } },
        miniatura(it.caminho), el("span", { class: "nm" }, it.caminho.split("/").pop()),
        i >= 0 ? el("span", { class: "letra" }, S.sel.length > 1 ? LETRAS[i] : "✓") : null));
    }
    listaImg.append(grade, el("button", { class: "fig-enviar", onclick: async () => { await enviarArquivos("figuras/"); desenharLista(); } }, "+ Enviar imagem"));
  }

  // ---------- controles
  const btn = (txt, on, acao, extra = "") => el("button", { class: "fig-bt" + (on ? " on" : ""), onclick: () => { acao(); tudo(); }, style: extra }, txt);
  function desenharControles() {
    controles.innerHTML = "";
    const n = S.sel.length, multi = n > 1;
    const sec = (t, ...f) => controles.append(el("section", {}, el("div", { class: "fig-rot" }, t), ...f));
    if (multi) sec("ARRANJO DAS IMAGENS", el("div", { class: "fig-linha" },
      btn("Lado a lado", S.layout === "lado", () => (S.layout = "lado")), btn("Grade 2 × 2", S.layout === "grade", () => (S.layout = "grade")), btn("Empilhadas", S.layout === "pilha", () => (S.layout = "pilha"))));
    const cm = (S.star ? larguraPagina : S.pcols === 2 ? larguraColuna : larguraTexto) * S.w / 100;
    sec("LARGURA NA PÁGINA",
      el("div", { class: "fig-linha" }, ...[[25, "¼"], [50, "Metade"], [75, "¾"], [100, "Largura toda"]].map(([v, t]) => btn(t, S.w === v, () => (S.w = v)))),
      duasColunas ? el("div", { class: "fig-linha" }, btn("Dentro de uma coluna", !S.star, () => (S.star = false)), btn("Atravessa as duas colunas", S.star, () => (S.star = true))) : null,
      el("div", { class: "dica", style: "margin:4px 0 0" }, "≈ " + cm.toFixed(1).replace(".", ",") + " cm de largura" + (duasColunas && !S.star ? " (dentro da coluna)" : "")));
    const posicoes = [["htbp", "Melhor posição", "[htbp]", "O LaTeX escolhe entre aqui, topo, rodapé ou página própria. É o recomendado."],
      ["H", "Exatamente aqui", "[H]", "Fica onde você escreveu, mesmo que sobre espaço em branco. Usa o pacote float."],
      ["t", "Topo da página", "[t]", "Sempre no alto da página."], ["b", "Rodapé da página", "[b]", "No fim da página."],
      ["p", "Página só de figuras", "[p]", "Vai para uma página reservada a figuras."]];
    sec("POSIÇÃO NO TEXTO", ...posicoes.map(([id, t, c, d]) => {
      const desab = S.star && !["t", "p", "htbp"].includes(id);
      return el("button", { class: "fig-pos" + (S.pos === id ? " on" : ""), disabled: desab, onclick: () => { S.pos = id; tudo(); } },
        el("span", { class: "radio" }), el("span", { style: "display:flex;flex-direction:column;gap:2px;text-align:left" },
          el("span", {}, el("b", {}, t), " ", el("code", {}, c)), el("span", { class: "dica", style: "margin:0" }, desab ? "Não vale para figura que atravessa as colunas." : d)));
    }));
    const legenda = el("textarea", { class: "campo", rows: 3, placeholder: "Pode deixar em branco e escrever depois" }); legenda.value = S.legenda;
    legenda.oninput = () => { S.legenda = legenda.value; desenharCodigo(); };
    const rot = el("input", { class: "campo", value: S.rotulo, style: "font-family:var(--mono)" }); rot.oninput = () => { S.rotulo = rot.value.trim() || "fig:"; desenharCodigo(); };
    const curta = el("input", { class: "campo", value: S.curta, placeholder: "opcional, útil em teses" }); curta.oninput = () => { S.curta = curta.value; desenharCodigo(); };
    sec("LEGENDAS",
      multi ? el("div", { class: "fig-linha" }, btn("Só (a), (b), (c)…", !S.titulos, () => (S.titulos = false)), btn("Subtítulo em cada uma", S.titulos, () => (S.titulos = true))) : null,
      multi && S.titulos ? el("div", { style: "display:flex;flex-direction:column;gap:6px" }, ...S.sel.map((c, i) => {
        const inp = el("input", { class: "campo", placeholder: "subtítulo de (" + LETRAS[i] + ")", value: S.subs[c] || "" });
        inp.oninput = () => { S.subs[c] = inp.value; desenharCodigo(); };
        return el("label", { class: "fig-sub" }, "(" + LETRAS[i] + ")", inp);
      })) : null,
      el("label", { class: "fig-campo" }, "Legenda geral", legenda),
      el("div", { class: "fig-2" }, el("label", { class: "fig-campo" }, "Rótulo (para \\ref)", rot), el("label", { class: "fig-campo" }, "Legenda curta (lista de figuras)", curta)),
      el("div", { class: "fig-linha" }, btn("Legenda abaixo", !S.acima, () => (S.acima = false)), btn("Acima, com fonte (ABNT)", S.acima, () => (S.acima = true))));
    sec("RECORTE DE CADA IMAGEM",
      el("div", { class: "dica", style: "margin:0 0 6px" }, "Para tirar margens brancas, como as de gráficos exportados do Origin. O arquivo original não é alterado."),
      ...(n ? S.sel.map((c, i) => {
        const k = S.cortes[c];
        const tem = k && (k.l || k.r || k.t || k.b);
        return el("div", { class: "fig-corte" + (S.editando === c ? " on" : "") },
          el("span", { class: "letra" }, multi ? LETRAS[i] : "✓"),
          el("span", { style: "flex:1;min-width:0;display:flex;flex-direction:column" }, el("span", { class: "nm" }, c.split("/").pop()),
            el("span", { class: "dica", style: "margin:0;color:" + (tem ? "#8A4B08" : "#6B7280") }, tem ? "cortada: " + descreverCorte(c) : (/\.eps$/i.test(c) ? "EPS: sem prévia para recorte" : "sem recorte"))),
          /\.eps$/i.test(c) ? null : el("button", { class: "fig-bt", onclick: () => { S.editando = c; tudo(); } }, tem ? "Editar" : "Recortar"));
      }) : [el("div", { class: "dica" }, "Escolha uma imagem à esquerda.")]),
      el("div", { class: "fig-linha" }, btn(S.rot ? "Girada 90°" : "Girar 90°", S.rot, () => (S.rot = !S.rot))));
  }
  function descreverCorte(c) {
    const k = S.cortes[c] || {}, i = S.info[c];
    const bp = i && i.bp;
    const fmt = (p, eixo) => bp ? (p / 100 * bp[eixo] * 2.54 / 72).toFixed(1).replace(".", ",") + " cm" : p + "%";
    return [["esq.", k.l, 0], ["dir.", k.r, 0], ["cima", k.t, 1], ["baixo", k.b, 1]].filter(x => x[1] > 0).map(x => x[0] + " " + fmt(x[1], x[2])).join(" · ");
  }

  // ---------- código
  function trimDe(c) {
    const k = S.cortes[c], i = S.info[c];
    if (!k || !(k.l || k.r || k.t || k.b) || !i || !i.bp) return "";
    const v = (p, e) => (p / 100 * i.bp[e]).toFixed(1) + "bp";
    return `trim=${v(k.l, 0)} ${v(k.b, 1)} ${v(k.r, 0)} ${v(k.t, 1)},clip`;
  }
  function codigo() {
    const n = S.sel.length;
    if (!n) return "% Escolha pelo menos uma imagem à esquerda.";
    const c = n === 1 ? 1 : S.layout === "lado" ? n : S.layout === "grade" ? 2 : 1;
    const span = S.star && duasColunas;
    const env = span ? "figure*" : "figure";
    const tw = span ? "\\textwidth" : "\\linewidth";
    const pos = span ? (S.pos === "p" ? "p" : "t") : S.pos;
    const sem = x => x;
    const opc = (cam, larg) => { const o = ["width=" + larg]; const t = trimDe(cam); if (t) o.push(t); if (S.rot) o.push("angle=90"); return o.join(","); };
    const L = [];
    if (pos === "H") L.push("% [H] usa o pacote float (já acrescentado ao preâmbulo)");
    L.push(`\\begin{${env}}[${pos}]`, "  \\centering");
    const cap = "  \\caption" + (S.curta ? "[" + S.curta + "]" : "") + "{" + S.legenda + "}" + (S.legenda ? "" : " % TODO: escrever a legenda");
    if (S.acima) L.push(cap);
    if (n === 1) L.push(`  \\includegraphics[${opc(S.sel[0], (S.w / 100).toFixed(2) + tw)}]{${sem(S.sel[0])}}`);
    else S.sel.forEach((cam, i) => {
      if (i > 0) L.push(i % c === 0 ? "\n  \\medskip" : "  \\hfill");
      const sw = ((S.w / 100) * 0.96 / c).toFixed(2) + tw;
      L.push(`  \\begin{subfigure}{${sw}}`, "    \\centering", `    \\includegraphics[${opc(cam, "\\linewidth")}]{${sem(cam)}}`,
        `    \\caption{${S.titulos ? S.subs[cam] || "" : ""}}`, `    \\label{${S.rotulo}-${LETRAS[i]}}`, "  \\end{subfigure}");
    });
    if (!S.acima) L.push(cap); else L.push("  \\par\\small Fonte: o autor.");
    L.push(`  \\label{${S.rotulo}}`, `\\end{${env}}`);
    return L.join("\n");
  }
  let preCodigo = null;
  function desenharCodigo() { if (preCodigo) preCodigo.textContent = codigo(); }

  // ---------- prévia na página
  function linhas(k, sem = 0) {
    const W = [96, 100, 92, 98, 88, 100, 94, 97, 62];
    return Array.from({ length: Math.max(0, k) }, (_, i) => el("div", { class: "pg-linha", style: "width:" + W[(i + sem) % W.length] + "%" }));
  }
  function aspecto(c) {
    const i = S.info[c], k = S.cortes[c] || {};
    const base = i && i.bp ? i.bp[1] / i.bp[0] : 0.72;
    const fx = 1 - ((k.l || 0) + (k.r || 0)) / 100, fy = 1 - ((k.t || 0) + (k.b || 0)) / 100;
    return base * (fy / Math.max(fx, 0.05));
  }
  function blocoFigura(larg) {
    const n = S.sel.length, c = n <= 1 ? 1 : S.layout === "lado" ? n : S.layout === "grade" ? 2 : 1;
    const sub = Math.max(6, (larg - 4 * (c - 1)) / c);
    const g = el("div", { style: `display:grid;grid-template-columns:repeat(${c},${sub}px);gap:4px;justify-content:center` },
      ...S.sel.map((cam, i) => el("div", { class: "pg-img", style: `width:${sub}px;height:${sub * aspecto(cam)}px;background:hsl(${(i * 67 + 170) % 360} 45% 78%)` })));
    return el("div", { class: "pg-fig", style: `width:${larg}px` }, g, el("div", { class: "pg-leg" }));
  }
  function desenharPagina() {
    const box = el("div", { class: "fig-previa" });
    const doisCol = S.pcols === 2, span = doisCol && S.star, sep = S.pos === "p";
    const W = 256, H = 380, col = doisCol ? (W - 12) / 2 : W;
    const larg = Math.round((span ? W : col) * S.w / 100);
    const pagina = el("div", { class: "pg" });
    const n = S.sel.length;
    const fig = n && !sep ? blocoFigura(larg) : null;
    const altFig = fig ? (() => { document.body.append(fig); const h = fig.offsetHeight + 8; fig.remove(); return h; })() : 0;
    if (span && fig) pagina.append(fig);
    const cols = el("div", { style: `display:grid;grid-template-columns:repeat(${doisCol ? 2 : 1},minmax(0,1fr));gap:12px;flex:1;min-height:0` });
    const passo = 7;
    const livre = H - (span ? altFig : 0);
    const c1 = el("div", { class: "pg-col" });
    if (!span && fig) {
      const nl = Math.floor((livre - altFig) / passo);
      if (S.pos === "H") { c1.append(...linhas(Math.floor(nl / 2)), fig, ...linhas(nl - Math.floor(nl / 2), 3)); }
      else if (S.pos === "b") { c1.append(...linhas(nl), fig); }
      else { c1.append(fig, ...linhas(nl)); }
    } else c1.append(...linhas(Math.floor(livre / passo)));
    cols.append(c1);
    if (doisCol) cols.append(el("div", { class: "pg-col" }, ...linhas(Math.floor(livre / passo), 5)));
    pagina.append(cols);
    box.append(pagina);
    if (sep && n) box.append(el("div", { class: "pg pg-p" }, el("div", { class: "dica", style: "margin:0;text-align:center" }, "página só de figuras"), blocoFigura(Math.min(150, 150 * S.w / 100))));
    return box;
  }

  // ---------- editor de recorte
  async function desenharEditorCorte(c) {
    const info = await carregarInfo(c);
    const k = S.cortes[c] || (S.cortes[c] = { l: 0, r: 0, t: 0, b: 0 });
    const area = el("div", { class: "corte-area" });
    let fonte;
    if (info.canvas) { fonte = info.canvas; const v = document.createElement("canvas"); v.width = fonte.width; v.height = fonte.height; v.getContext("2d").drawImage(fonte, 0, 0); area.append(v); }
    else { fonte = el("img", { src: info.url, alt: c, draggable: "false" }); area.append(fonte); }
    const masc = ["t", "b", "l", "r"].map(l => el("div", { class: "corte-m corte-" + l }));
    const quadro = el("div", { class: "corte-q" }, ...["nw", "ne", "sw", "se", "n", "s", "w", "e"].map(a => el("span", { class: "corte-a corte-" + a, "data-a": a })));
    area.append(...masc, quadro);
    const sliders = {};
    function atualiza() {
      masc[0].style.cssText = `left:0;right:0;top:0;height:${k.t}%`;
      masc[1].style.cssText = `left:0;right:0;bottom:0;height:${k.b}%`;
      masc[2].style.cssText = `left:0;top:${k.t}%;bottom:${k.b}%;width:${k.l}%`;
      masc[3].style.cssText = `right:0;top:${k.t}%;bottom:${k.b}%;width:${k.r}%`;
      quadro.style.cssText = `left:${k.l}%;right:${k.r}%;top:${k.t}%;bottom:${k.b}%`;
      for (const [l, s] of Object.entries(sliders)) { s.input.value = k[l]; s.txt.textContent = rotulo(l); }
      trimTxt.textContent = trimDe(c) ? `\\includegraphics[width=\\linewidth,${trimDe(c)}]{${c}}` : "Sem recorte: a imagem entra inteira.";
      desenharCodigo();
    }
    const rotulo = l => { const e = l === "l" || l === "r" ? 0 : 1; return info.bp ? (k[l] / 100 * info.bp[e] * 2.54 / 72).toFixed(1).replace(".", ",") + " cm" : k[l] + "%"; };
    // arrastar as bordas
    quadro.addEventListener("pointerdown", ev => {
      const a = ev.target.dataset.a; if (!a) return;
      ev.preventDefault(); ev.target.setPointerCapture(ev.pointerId);
      const r = area.getBoundingClientRect();
      const mover = e => {
        const x = Math.max(0, Math.min(100, (e.clientX - r.left) / r.width * 100)), y = Math.max(0, Math.min(100, (e.clientY - r.top) / r.height * 100));
        if (a.includes("w")) k.l = Math.round(Math.min(x, 100 - k.r - 5));
        if (a.includes("e")) k.r = Math.round(Math.min(100 - x, 100 - k.l - 5));
        if (a.includes("n")) k.t = Math.round(Math.min(y, 100 - k.b - 5));
        if (a.includes("s")) k.b = Math.round(Math.min(100 - y, 100 - k.t - 5));
        atualiza();
      };
      const soltar = () => { ev.target.removeEventListener("pointermove", mover); ev.target.removeEventListener("pointerup", soltar); desenharControles(); };
      ev.target.addEventListener("pointermove", mover); ev.target.addEventListener("pointerup", soltar);
    });
    const gradeS = el("div", { class: "fig-2" });
    for (const [l, nome] of [["l", "Esquerda"], ["r", "Direita"], ["t", "Cima"], ["b", "Baixo"]]) {
      const input = el("input", { type: "range", min: 0, max: 45, step: 1 });
      const txt = el("span");
      input.oninput = () => { k[l] = +input.value; atualiza(); };
      input.onchange = () => desenharControles();
      sliders[l] = { input, txt };
      gradeS.append(el("label", { class: "fig-campo" }, el("span", { style: "display:flex;justify-content:space-between" }, nome, txt), input));
    }
    const trimTxt = el("div", { class: "fig-trim" });
    const auto = el("button", { class: "fig-bt on", onclick: () => {
      const m = margensBrancas(fonte);
      if (!m) return aviso("Não consegui analisar esta imagem.");
      Object.assign(k, m); atualiza(); desenharControles();
    } }, "Cortar margens brancas automaticamente");
    direita.innerHTML = "";
    direita.append(el("div", { class: "fig-cartao" },
      el("div", { style: "display:flex;align-items:center;gap:10px" }, el("div", { style: "flex:1;min-width:0" }, el("b", {}, "Recortar " + (S.sel.length > 1 ? "(" + LETRAS[S.sel.indexOf(c)] + ")" : "")),
        el("div", { style: "font-family:var(--mono);font-size:11.5px;color:#5B6370" }, c + (info.bp ? ` · original ${(info.bp[0] * 2.54 / 72).toFixed(1).replace(".", ",")} × ${(info.bp[1] * 2.54 / 72).toFixed(1).replace(".", ",")} cm` : ""))),
        el("button", { class: "bt-prim", onclick: () => { S.editando = null; tudo(); } }, "Concluir")),
      area, el("div", { class: "dica", style: "text-align:center;margin:0" }, "Arraste as bordas e os cantos laranja, ou use os controles."), gradeS,
      el("div", { class: "fig-linha" }, auto, el("button", { class: "fig-bt", onclick: () => { Object.assign(k, { l: 0, r: 0, t: 0, b: 0 }); atualiza(); desenharControles(); } }, "Desfazer recorte")),
      trimTxt));
    const pronto = () => atualiza();
    if (fonte.tagName === "IMG" && !fonte.complete) fonte.onload = pronto; else pronto();
  }
  function margensBrancas(fonte) {
    try {
      const w = fonte.naturalWidth || fonte.width, h = fonte.naturalHeight || fonte.height;
      const esc = Math.min(1, 900 / Math.max(w, h));
      const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w * esc)); c.height = Math.max(1, Math.round(h * esc));
      const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(fonte, 0, 0, c.width, c.height);
      const d = g.getImageData(0, 0, c.width, c.height).data;
      let x0 = c.width, y0 = c.height, x1 = -1, y1 = -1;
      for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
        const i = (y * c.width + x) * 4;
        if (d[i] < 240 || d[i + 1] < 240 || d[i + 2] < 240) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      }
      if (x1 < 0) return null;
      const pad = 0.01;
      const p = (v, t) => Math.max(0, Math.floor((v / t - pad) * 100));
      return { l: p(x0, c.width), t: p(y0, c.height), r: p(c.width - 1 - x1, c.width), b: p(c.height - 1 - y1, c.height) };
    } catch { return null; }
  }

  // ---------- painel da direita (prévia ou recorte) + código
  function desenharDireita() {
    if (S.editando) { desenharEditorCorte(S.editando).then(() => direita.append(blocoCodigo())); return; }
    direita.innerHTML = "";
    const ctrl = el("div", { class: "fig-linha", style: "justify-content:space-between" }, el("div", { class: "fig-rot", style: "margin:0" }, "PRÉVIA NA PÁGINA (aproximada)"),
      el("div", { class: "fig-linha" }, btn("1 coluna", S.pcols === 1, () => { S.pcols = 1; S.star = false; }), btn("2 colunas", S.pcols === 2, () => (S.pcols = 2))));
    let dica = "";
    if (S.star && duasColunas) dica = "Figuras que atravessam as duas colunas só vão para o topo de uma página ou para uma página própria.";
    else if (S.pos === "H") dica = "A figura fica entre os parágrafos, exatamente onde está o cursor.";
    else if (S.pos === "htbp") dica = "Na maioria das vezes o LaTeX a coloca no topo da página, como na prévia.";
    else if (S.pos === "p") dica = "A figura vai para uma página separada, logo depois da atual.";
    direita.append(ctrl, desenharPagina(), el("div", { class: "dica", style: "text-align:center" }, dica), blocoCodigo());
  }
  function blocoCodigo() {
    preCodigo = el("pre", { class: "fig-codigo" }, codigo());
    return el("div", {}, el("div", { class: "fig-rot" }, "CÓDIGO QUE SERÁ INSERIDO"), preCodigo);
  }
  function tudo() { desenharLista(); desenharControles(); desenharDireita(); }

  bInserir.onclick = async () => {
    if (!S.sel.length) return aviso("Escolha pelo menos uma imagem.");
    await Promise.all(S.sel.map(carregarInfo));
    inserirTexto(codigo());
    garantirPacote("graphicx");
    if (S.sel.length > 1) garantirPacote("subcaption");
    if (S.pos === "H" && !(S.star && duasColunas)) garantirPacote("float");
    fechar();
  };
  tudo();
}
