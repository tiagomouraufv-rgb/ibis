// TiTikz — núcleo: objetos → primitivas (desenho) → código TikZ, e código TikZ → objetos (ida e volta).
import * as M from "./tikz-mat.js";
import { PECAS, parPadrao, opts, pt, ESPESSURAS, numTex, Lp, Mp, Cp, Ap, Sp, Tp, Dp } from "./tikz-pecas.js";
import "./tikz-pecas2.js";

const { fmt } = M;
export { PECAS, parPadrao, ESPESSURAS };
export const POSICOES = ["above", "below", "left", "right", "above left", "above right", "below left", "below right", "center"];
export const NOME_POS = { above: "acima", below: "abaixo", left: "à esquerda", right: "à direita", "above left": "acima à esq.", "above right": "acima à dir.", "below left": "abaixo à esq.", "below right": "abaixo à dir.", center: "no centro" };
export const FONTES = { tiny: 5, scriptsize: 7, footnotesize: 8, small: 9, normalsize: 10, large: 12, Large: 14.4 };

let contador = 0;
export const novoId = () => "o" + ++contador;
export const ST = () => ({ cor: "black", esp: 0.4, tr: "", seta: "", ponta: "Stealth", preench: "", opac: 1 });
export function novo(t, campos = {}) {
  const o = { id: novoId(), t, st: { ...ST(), ...(campos.st || {}) }, ...campos };
  o.st = { ...ST(), ...(campos.st || {}) };
  if (t === "peca") o.par = { ...parPadrao(o.tipo), ...(campos.par || {}) };
  return o;
}
const NOMES_T = { ponto: "ponto", seg: "segmento", poli: "polilinha", curva: "curva", circ: "círculo", elipse: "elipse", ret: "retângulo", arco: "arco", angulo: "ângulo", texto: "texto", lig: "ligação", peca: "peça", funcao: "gráfico", feixe: "feixe", bruto: "código mantido" };
export function nomeObj(o) {
  if (o.t === "peca") return (PECAS[o.tipo] && PECAS[o.tipo].nome) || o.tipo;
  if (o.t === "funcao") return "gráfico de " + (o.f || "função");
  if (o.t === "feixe") return "mapa de " + (o.modo || "feixe");
  if (o.t === "seg" && o.st && o.st.seta) return "seta";
  return NOMES_T[o.t] || o.t;
}

// ------------------------------------------------------------------ geometria
const add = (a, b) => [a[0] + b[0], a[1] + b[1]], sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const len = v => Math.hypot(v[0], v[1]);
const graus = r => (r * 180) / Math.PI, rad = g => (g * Math.PI) / 180;
export function transformarPrims(prims, p, ang = 0, esc = 1) {
  const c = Math.cos(rad(ang)), s = Math.sin(rad(ang));
  const T = ([x, y]) => [p[0] + esc * (x * c - y * s), p[1] + esc * (x * s + y * c)];
  return prims.map(pr => {
    const q = { ...pr };
    if (pr.pts) q.pts = pr.pts.map(T);
    if (pr.pares) q.pares = pr.pares.map(([a, b]) => [T(a), T(b)]);
    if (pr.c) q.c = T(pr.c);
    if (pr.p) q.p = T(pr.p);
    if (pr.r != null) q.r = pr.r * (pr.k === "D" ? 1 : esc);
    if (pr.rx != null) { q.rx = pr.rx * esc; q.ry = pr.ry * esc; q.rot = (pr.rot || 0) + ang; }
    if (pr.k === "A") { q.a0 = pr.a0 + ang; q.a1 = pr.a1 + ang; }
    if (pr.k === "I") { const a = T([pr.x0, pr.y0]), b = T([pr.x1, pr.y1]); q.x0 = Math.min(a[0], b[0]); q.y0 = Math.min(a[1], b[1]); q.x1 = Math.max(a[0], b[0]); q.y1 = Math.max(a[1], b[1]); }
    return q;
  });
}
function pecaGeom(o) {
  if (o.a && o.b) { const d = sub(o.b, o.a); return { p: o.a, ang: graus(Math.atan2(d[1], d[0])), esc: 1, L: len(d) }; }
  return { p: o.p || [0, 0], ang: o.ang || 0, esc: o.esc || 1 };
}

// ------------------------------------------------------------------ primitivas de cada objeto
export function primsDe(o, ctx = {}) {
  const st = o.st || ST();
  switch (o.t) {
    case "ponto": return [Dp(o.p, ((o.raio || 1.5) * M.pt2cm), { cor: st.cor }), ...(o.rot ? [Tp(o.p, o.rot, o.rotPos || "above", { cor: st.cor })] : [])];
    case "seg": return [Lp([o.a, o.b], st), ...(o.rot ? [Tp(meio(o.a, o.b), o.rot, o.rotPos || "above", { cor: st.cor })] : [])];
    case "poli": return [Lp(o.pts, st, !!o.fech)];
    case "curva": return [Sp(o.pts, st, !!o.fech)];
    case "circ": return [Cp(o.c, o.r, st)];
    case "elipse": return [{ k: "E", c: o.c, rx: o.rx, ry: o.ry, st }];
    case "ret": return [Lp([o.a, [o.b[0], o.a[1]], o.b, [o.a[0], o.b[1]]], st, true)];
    case "arco": return [Ap(o.c, o.r, o.a0, o.a1, st)];
    case "angulo": return angPrims(o);
    case "texto": return [Tp(o.p, o.txt, o.pos || "center", { cor: st.cor, fonte: o.fonte, caixa: o.caixa, preench: o.preench || st.preench, arred: o.arred })];
    case "lig": {
      const A = ctx.nos && ctx.nos[o.de], B = ctx.nos && ctx.nos[o.para];
      if (!A || !B) return [];
      return [Lp([borda(A, B.p), borda(B, A.p)], st)];
    }
    case "peca": {
      const d = PECAS[o.tipo];
      if (!d) return [];
      const g = pecaGeom(o);
      const par = { ...parPadrao(o.tipo), ...o.par };
      if (g.L != null) par.L = g.L;
      let pr;
      try { pr = d.prims(par); } catch { pr = []; }
      const base = st.cor && st.cor !== "black" ? st.cor : null;
      pr = pr.filter(x => !(x.k === "T" && !x.txt)).map(x => ({ ...x, st: { ...x.st, cor: x.st && x.st.cor ? x.st.cor : base || undefined, esp: x.st && x.st.esp != null ? x.st.esp : (st.esp !== 0.4 ? st.esp : undefined) } }));
      return transformarPrims(pr, g.p, g.ang, g.esc);
    }
    case "funcao": return transformarPrims(calcFuncao(o).prims, o.p || [0, 0]);
    case "feixe": return transformarPrims(calcFeixe(o).prims, o.p || [0, 0]);
    default: return [];
  }
}
const meio = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
export function tamTexto(txt, fonte) {
  const plano = String(txt || "").replace(/\$/g, "").replace(/\\[a-zA-Z]+/g, "x").replace(/[{}_^]/g, "");
  const k = (FONTES[fonte] || 10) / 10;
  return [Math.max(0.2, plano.length * 0.19 * k + 0.2), 0.42 * k + 0.1];
}
function borda(no, alvo) {
  const [w, h] = tamTexto(no.txt, no.fonte), d = sub(alvo, no.p);
  if (len(d) < 1e-9) return no.p;
  const tx = Math.abs(d[0]) > 1e-9 ? w / 2 / Math.abs(d[0]) : Infinity, ty = Math.abs(d[1]) > 1e-9 ? h / 2 / Math.abs(d[1]) : Infinity;
  const t = Math.min(tx, ty, 1);
  return add(no.p, [d[0] * t, d[1] * t]);
}
function angInfo(o) {
  let a0 = graus(Math.atan2(o.a[1] - o.v[1], o.a[0] - o.v[0])), a1 = graus(Math.atan2(o.b[1] - o.v[1], o.b[0] - o.v[0]));
  let sw = (((a1 - a0) % 360) + 360) % 360;
  if (sw > 180) { [a0, a1] = [a1, a0]; sw = 360 - sw; }
  return { a0, a1: a0 + sw, sw };
}
function angPrims(o) {
  const st = o.st || ST(), { a0, a1, sw } = angInfo(o), r = o.r || 0.5;
  const out = [];
  if (o.reto || Math.abs(sw - 90) < 0.6) {
    const s = r * 0.6, u = [Math.cos(rad(a0)) * s, Math.sin(rad(a0)) * s], w = [Math.cos(rad(a1)) * s, Math.sin(rad(a1)) * s];
    out.push(Lp([add(o.v, u), add(add(o.v, u), w), add(o.v, w)], { ...st, preench: "" }));
  } else out.push(Ap(o.v, r, a0, a1, { ...st, preench: "" }));
  if (st.preench) out.unshift(Lp([o.v, ...Array.from({ length: 13 }, (_, i) => add(o.v, [r * Math.cos(rad(a0 + (sw * i) / 12)), r * Math.sin(rad(a0 + (sw * i) / 12))]))], { preench: st.preench, opac: st.opac, semLinha: true }, true));
  if (o.rot) { const m = rad((a0 + a1) / 2), d = r + 0.25; out.push(Tp(add(o.v, [d * Math.cos(m), d * Math.sin(m)]), o.rot, "center", { cor: st.cor })); }
  return out;
}

// ------------------------------------------------------------------ gráficos de funções
function passoBonito(faixa, alvo = 6) {
  const bruto = faixa / alvo, p10 = Math.pow(10, Math.floor(Math.log10(bruto))), m = bruto / p10;
  return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p10;
}
const FIX = v => Math.round(v * 1e6) / 1e6;
export function calcFuncao(o) {
  const modo = o.modo || "y", par = M.lerParametros(o.params || ""), nomesPar = Object.keys(par);
  const sx = o.sx || 1, sy = o.sy || 1, N = Math.max(20, Math.min(1500, o.amostras || 200));
  const varsBase = modo === "y" ? ["x"] : modo === "campo" ? ["x", "y"] : modo === "polar" ? ["theta", "θ", "t"] : ["t"];
  const vars = [...varsBase, ...nomesPar];
  const erros = [];
  const comp = (txt, onde) => { if (!txt) return null; try { return M.compilar(txt, vars); } catch (e) { erros.push(onde + ": " + e.message); return null; } };
  const f = comp(o.f, modo === "param" ? "x(t)" : modo === "polar" ? "r(θ)" : modo === "campo" ? "Fx" : "f(x)");
  const g = comp(o.g, modo === "param" ? "y(t)" : modo === "campo" ? "Fy" : "g(x)");
  const a = M.lerNumero(o.de, -2), b = M.lerNumero(o.ate, 2);
  const ctx = (nome, v) => { const s = { ...par }; s[nome] = v; if (nome === "theta") { s.t = v; s["θ"] = v; } return s; };
  const ev = (fn, nome, v) => { try { const r = fn(ctx(nome, v)); return isFinite(r) ? r : NaN; } catch { return NaN; } };
  let curvas = [], curva2 = [];
  if (modo === "y") {
    for (let i = 0; i <= N; i++) { const x = a + ((b - a) * i) / N; curvas.push([x, f ? ev(f, "x", x) : NaN]); if (g && o.entre) curva2.push([x, ev(g, "x", x)]); }
  } else if (modo === "param") {
    for (let i = 0; i <= N; i++) { const t = a + ((b - a) * i) / N; curvas.push([f ? ev(f, "t", t) : NaN, g ? ev(g, "t", t) : NaN]); }
  } else if (modo === "polar") {
    for (let i = 0; i <= N; i++) { const t = a + ((b - a) * i) / N, r = f ? ev(f, "theta", t) : NaN; curvas.push([r * Math.cos(t), r * Math.sin(t)]); }
  }
  // normalizar pico em 1
  if (o.normalizar && modo === "y") {
    const mx = Math.max(...curvas.map(c => Math.abs(c[1])).filter(isFinite));
    if (mx > 0) { curvas = curvas.map(([x, y]) => [x, y / mx]); curva2 = curva2.map(([x, y]) => [x, y / mx]); }
  }
  // faixa visível
  const fin = arr => arr.filter(c => isFinite(c[0]) && isFinite(c[1]));
  let xr = [M.lerNumero(o.xmin, NaN), M.lerNumero(o.xmax, NaN)], yr = [M.lerNumero(o.ymin, NaN), M.lerNumero(o.ymax, NaN)];
  const pts = fin([...curvas, ...curva2]);
  if (modo === "campo") { if (!isFinite(xr[0])) xr = [-2, 2]; if (!isFinite(yr[0])) yr = [-2, 2]; }
  if (!isFinite(xr[0]) || !isFinite(xr[1])) {
    if (modo === "y") xr = [a, b];
    else { const xs = pts.map(c => c[0]); xr = xs.length ? [Math.min(...xs), Math.max(...xs)] : [-1, 1]; }
  }
  if (!isFinite(yr[0]) || !isFinite(yr[1])) {
    const ys = pts.map(c => c[1]).sort((u, v) => u - v);
    if (!ys.length) yr = [-1, 1];
    else {
      const q = t => ys[Math.min(ys.length - 1, Math.max(0, Math.round(t * (ys.length - 1))))];
      let lo = q(0.02), hi = q(0.98);
      const span = Math.max(1e-9, hi - lo);
      const mn = ys[0], mx = ys[ys.length - 1];
      if (mn >= lo - 0.6 * span && mx <= hi + 0.6 * span) { lo = mn; hi = mx; }
      if (o.limY) { lo = Math.max(lo, -o.limY); hi = Math.min(hi, o.limY); }
      if (hi - lo < 1e-9) { lo -= 1; hi += 1; }
      yr = [Math.min(lo, 0), Math.max(hi, 0)];
      if (modo !== "y") { const pad = 0; yr = [lo - pad, hi + pad]; }
    }
  }
  if (o.limY) yr = [Math.max(yr[0], -o.limY), Math.min(yr[1], o.limY)];
  const banda = [yr[0] - 0.02 * (yr[1] - yr[0]), yr[1] + 0.02 * (yr[1] - yr[0])];
  // corta em descontinuidades e fora da faixa
  const segmentar = (arr, fn, nome) => {
    const out = [];
    let cur = [];
    const dentro = y => y >= banda[0] && y <= banda[1];
    const fecha = () => { if (cur.length > 1) out.push(cur); cur = []; };
    for (let i = 0; i < arr.length; i++) {
      const [x, y] = arr[i];
      if (!isFinite(x) || !isFinite(y)) { fecha(); continue; }
      const ant = i > 0 ? arr[i - 1] : null;
      if (ant && isFinite(ant[1]) && isFinite(ant[0])) {
        const [x0, y0] = ant;
        if (modo === "y" && fn && Math.abs(y - y0) > 0.4 * (banda[1] - banda[0])) {
          const ym = ev(fn, nome, (x0 + x) / 2);
          if (!isFinite(ym) || ym > Math.max(y0, y) + 1e-9 || ym < Math.min(y0, y) - 1e-9) { fecha(); }
        }
        const d0 = dentro(y0), d1 = dentro(y);
        if (d0 && !d1) { const yb = y > banda[1] ? banda[1] : banda[0]; cur.push([x0 + ((yb - y0) / (y - y0)) * (x - x0), yb]); fecha(); continue; }
        if (!d0 && d1) { const yb = y0 > banda[1] ? banda[1] : banda[0]; cur.push([x0 + ((yb - y0) / (y - y0)) * (x - x0), yb]); }
        if (!d0 && !d1) continue;
      } else if (!dentro(y)) continue;
      cur.push([x, y]);
    }
    fecha();
    return out;
  };
  const cor = o.cor || "blue", prims = [];
  const S = ([x, y]) => [FIX(x * sx), FIX(y * sy)];
  const eixoY0 = yr[0] <= 0 && yr[1] >= 0 ? 0 : yr[0], eixoX0 = xr[0] <= 0 && xr[1] >= 0 ? 0 : xr[0];
  // área
  if (modo === "y" && o.area && f) {
    const de = M.lerNumero(o.areaDe, a), ate = M.lerNumero(o.areaAte, b), n2 = 80, cima = [], baixo = [];
    for (let i = 0; i <= n2; i++) {
      const x = de + ((ate - de) * i) / n2;
      let y = ev(f, "x", x); if (o.normalizar) y = curvas.length ? y / Math.max(...curvas.map(c => Math.abs(c[1])).filter(isFinite).concat([1e-300])) : y;
      y = Math.max(banda[0], Math.min(banda[1], isFinite(y) ? y : 0));
      cima.push([x, y]);
      if (o.entre && g) { let y2 = ev(g, "x", x); y2 = Math.max(banda[0], Math.min(banda[1], isFinite(y2) ? y2 : 0)); baixo.push([x, y2]); }
    }
    const pol = o.entre && g ? [...cima, ...baixo.reverse()] : [[de, eixoY0], ...cima, [ate, eixoY0]];
    prims.push(Lp(pol.map(S), { preench: o.areaCor || "gray!25", semLinha: true }, true));
  }
  // grade
  const px = o.passoX ? M.lerNumero(o.passoX, 0) : 0, py = o.passoY ? M.lerNumero(o.passoY, 0) : 0;
  const sxC = Math.abs(o.sx || 1), syC = Math.abs(o.sy || 1);
  const alvoX = Math.max(2, Math.min(8, Math.floor(((xr[1] - xr[0]) * sxC) / 1.0))), alvoY = Math.max(2, Math.min(8, Math.floor(((yr[1] - yr[0]) * syC) / 0.6)));
  const passoX = px > 0 ? px : o.marcasPi ? Math.PI / 2 : passoBonito(xr[1] - xr[0], alvoX), passoY = py > 0 ? py : passoBonito(yr[1] - yr[0], alvoY);
  const marcas = (lo, hi, p) => { const v = []; for (let k = Math.ceil(lo / p - 1e-9); k * p <= hi + 1e-9; k++) v.push(FIX(k * p)); return v.length > 60 ? [] : v; };
  const mx = marcas(xr[0], xr[1], passoX), my = marcas(yr[0], yr[1], passoY);
  if (o.grade) {
    const pares = [];
    for (const x of mx) pares.push([S([x, yr[0]]), S([x, yr[1]])]);
    for (const y of my) pares.push([S([xr[0], y]), S([xr[1], y])]);
    prims.push(Mp(pares, { cor: "gray!30", esp: 0.2 }));
  }
  if (o.eixos !== false) {
    prims.push(Lp([S([xr[0], eixoY0]), add(S([xr[1], eixoY0]), [0.3, 0])], { seta: "fim" }), Lp([S([eixoX0, yr[0]]), add(S([eixoX0, yr[1]]), [0, 0.3])], { seta: "fim" }));
    prims.push(Tp(add(S([xr[1], eixoY0]), [0.3, 0]), o.rotX || (modo === "y" || modo === "campo" ? "$x$" : "$x$"), "right"), Tp(add(S([eixoX0, yr[1]]), [0, 0.3]), o.rotY || "$y$", "above"));
    if (o.marcas !== false) {
      const pares = [];
      const tx = mx.filter(x => Math.abs(x - eixoX0) > 1e-9), ty = my.filter(y => Math.abs(y - eixoY0) > 1e-9);
      for (const x of tx) pares.push([add(S([x, eixoY0]), [0, 0.07]), add(S([x, eixoY0]), [0, -0.07])]);
      for (const y of ty) pares.push([add(S([eixoX0, y]), [0.07, 0]), add(S([eixoX0, y]), [-0.07, 0])]);
      if (pares.length) prims.push(Mp(pares));
      if (o.numeros !== false) {
        for (const x of tx) prims.push(Tp(add(S([x, eixoY0]), [0, -0.07]), "$" + (o.marcasPi ? piTex(x) : numTex(x)) + "$", "below", { fonte: "footnotesize" }));
        for (const y of ty) prims.push(Tp(add(S([eixoX0, y]), [-0.07, 0]), "$" + numTex(y) + "$", "left", { fonte: "footnotesize" }));
      }
    }
  }
  const stC = { cor, esp: o.esp || 0.8, tr: o.tr || "" };
  if (modo === "campo") {
    if (f && g) {
      const n = Math.max(3, Math.min(25, o.nCampo || 11)), dx = (xr[1] - xr[0]) / (n - 1), dy = (yr[1] - yr[0]) / (n - 1);
      const vs = [];
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
        const x = xr[0] + i * dx, y = yr[0] + j * dy, s = { ...par, x, y };
        let u = NaN, v = NaN; try { u = f(s); v = g(s); } catch { /* */ }
        if (isFinite(u) && isFinite(v)) vs.push([x, y, u, v]);
      }
      const mxv = Math.max(1e-12, ...vs.map(([, , u, v]) => Math.hypot(u, v)));
      const k = 0.8 * Math.min(dx * sx, dy * sy);
      for (const [x, y, u, v] of vs) {
        const m = Math.hypot(u, v) / mxv; if (m < 1e-6) continue;
        const c = S([x, y]), d = [(u / Math.hypot(u, v)) * k * (o.normalizarSetas === false ? m : 1), (v / Math.hypot(u, v)) * k * (o.normalizarSetas === false ? m : 1)];
        prims.push(Lp([[FIX(c[0] - d[0] / 2), FIX(c[1] - d[1] / 2)], [FIX(c[0] + d[0] / 2), FIX(c[1] + d[1] / 2)]], { cor, esp: 0.5, seta: "fim" }));
      }
    }
  } else {
    const segs = segmentar(curvas, f, modo === "y" ? "x" : null);
    for (const s of segs) prims.push(Lp(s.map(S), stC));
    if (modo === "y" && g && o.entre) for (const s of segmentar(curva2, g, "x")) prims.push(Lp(s.map(S), { ...stC, cor: o.cor2 || "red" }));
    if (o.nome && segs.length) {
      const todos = segs.flat(), xs = todos.map(p => p[0]), x0 = Math.min(...xs), x1 = Math.max(...xs);
      const cand = todos.filter(p => p[0] >= x0 + 0.6 * (x1 - x0));
      const q = cand.length ? cand.reduce((m, p) => (p[1] > m[1] ? p : m)) : todos[todos.length - 1];
      prims.push(Tp(S(q), o.nome, "above right", { cor }));
    }
    if (o.nome2 && o.entre && g) { const s2 = segmentar(curva2, g, "x"); if (s2.length) { const u = s2[s2.length - 1]; prims.push(Tp(S(u[u.length - 1]), o.nome2, "right", { cor: o.cor2 || "red" })); } }
  }
  return { prims, erros, xr, yr };
}
function piTex(v) {
  const k = Math.round((v / Math.PI) * 2);
  if (Math.abs(v - (k * Math.PI) / 2) > 1e-6) return numTex(v);
  if (k === 0) return "0";
  const s = k < 0 ? "-" : "", a = Math.abs(k);
  if (a % 2 === 0) { const n = a / 2; return s + (n === 1 ? "" : n) + "\\pi"; }
  return s + (a === 1 ? "" : a) + "\\pi/2";
}

// ------------------------------------------------------------------ mapas 2D de feixes
export const MODOS_FEIXE = {
  LG: "Laguerre–Gauss LG$_p^\\ell$", HG: "Hermite–Gauss HG$_{mn}$", BG: "Bessel–Gauss", petalas: "Pétalas (LG$_p^{\\ell}$ + LG$_p^{-\\ell}$)",
  airy: "Feixe de Airy 2D", perfeito: "Vórtice perfeito", gauss: "Gaussiano", expr: "Expressão própria f(x, y)",
};
export const GRANDEZAS = { int: "Intensidade |u|²", fase: "Fase arg(u)", real: "Parte real Re(u)" };
function campo(o, x, y) {
  const r = Math.hypot(x, y), fi = Math.atan2(y, x), w = 1;
  const l = Math.round(o.l || 0), p = Math.round(o.rp || 0);
  const lg = (ll, pp) => { const al = Math.abs(ll), A = Math.pow((Math.SQRT2 * r) / w, al) * M.laguerre(pp, al, (2 * r * r) / (w * w)) * Math.exp(-(r * r) / (w * w)); return [A * Math.cos(ll * fi), A * Math.sin(ll * fi)]; };
  switch (o.modo) {
    case "LG": return lg(l, p);
    case "petalas": { const a = lg(l, p), b = lg(-l, p); return [a[0] + b[0], a[1] + b[1]]; }
    case "HG": { const A = M.hermite(o.m || 0, Math.SQRT2 * x) * M.hermite(o.n || 0, Math.SQRT2 * y) * Math.exp(-(r * r)); return [A, 0]; }
    case "BG": { const A = M.besselJ(Math.abs(l), (o.kr || 5) * r) * Math.exp(-(r * r) / ((o.wg || 2.5) ** 2)) * (l < 0 && Math.abs(l) % 2 ? 1 : 1); return [A * Math.cos(l * fi), A * Math.sin(l * fi)]; }
    case "airy": { const s = o.s || 0.4, a = o.a || 0.1; const A = M.airyAi(x / s) * Math.exp((a * x) / s) * M.airyAi(y / s) * Math.exp((a * y) / s); return [A, 0]; }
    case "perfeito": { const A = Math.exp(-(((r - (o.r0 || 1.5)) / (o.dr || 0.15)) ** 2)); return [A * Math.cos(l * fi), A * Math.sin(l * fi)]; }
    case "gauss": { const A = Math.exp(-(r * r)); return [A, 0]; }
    case "expr": {
      if (!o._f) { try { o._f = M.compilar(o.expr || "exp(-x^2-y^2)", ["x", "y", "r", "phi", "φ"]); } catch { o._f = () => NaN; } }
      const v = o._f({ x, y, r, phi: fi, "φ": fi });
      return [isFinite(v) ? v : 0, 0];
    }
    default: return [0, 0];
  }
}
const cacheFeixe = new Map();
export function calcFeixe(o) {
  const chave = JSON.stringify({ ...o, id: 0, p: 0, _f: 0 });
  let d = cacheFeixe.get(chave);
  if (!d) {
    const N = Math.max(16, Math.min(160, Math.round(o.N || 64))), R = o.alcance || 3;
    const z = new Float64Array(N * N);
    let mn = Infinity, mx = -Infinity;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = -R + (2 * R * i) / (N - 1), y = -R + (2 * R * j) / (N - 1);
      const [re, im] = campo(o, x, y);
      let v = o.grandeza === "fase" ? Math.atan2(im, re) : o.grandeza === "real" ? re : re * re + im * im;
      if (o.modo === "expr" && o.grandeza === "int") v = re * re;
      z[j * N + i] = v; if (v < mn) mn = v; if (v > mx) mx = v;
    }
    // normalização
    let lo = 0, hi = 1;
    if (o.grandeza === "fase") { lo = -Math.PI; hi = Math.PI; }
    else if (o.grandeza === "real") { const a = Math.max(Math.abs(mn), Math.abs(mx)) || 1; for (let k = 0; k < z.length; k++) z[k] /= a; lo = -1; hi = 1; }
    else { const a = mx || 1; for (let k = 0; k < z.length; k++) z[k] /= a; }
    const rgba = new Uint8ClampedArray(N * N * 4);
    const mapa = o.cmap || (o.grandeza === "fase" ? "fase" : o.grandeza === "real" ? "divergente" : "inferno");
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const v = z[j * N + i], c = M.corMapa(mapa, (v - lo) / (hi - lo)), k = ((N - 1 - j) * N + i) * 4;
      rgba[k] = c[0]; rgba[k + 1] = c[1]; rgba[k + 2] = c[2]; rgba[k + 3] = 255;
    }
    d = { N, R, z, lo, hi, rgba, mapa };
    if (cacheFeixe.size > 30) cacheFeixe.clear();
    cacheFeixe.set(chave, d);
  }
  const tam = o.tam || 4, prims = [{ k: "I", x0: 0, y0: 0, x1: tam, y1: tam, rgba: d.rgba, N: d.N, chave }];
  prims.push(Lp([[0, 0], [tam, 0], [tam, tam], [0, tam]], { esp: 0.4 }, true));
  if (o.eixos !== false) {
    const passo = d.R >= 3 ? Math.round(d.R / 2) || 1 : 1, k = tam / (2 * d.R), pares = [];
    for (let v = -Math.floor(d.R / passo) * passo; v <= d.R + 1e-9; v += passo) {
      const u = (v + d.R) * k;
      pares.push([[u, 0], [u, -0.08]], [[0, u], [-0.08, u]]);
      prims.push(Tp([u, -0.08], "$" + numTex(v) + "$", "below", { fonte: "footnotesize" }), Tp([-0.08, u], "$" + numTex(v) + "$", "left", { fonte: "footnotesize" }));
    }
    prims.push(Mp(pares), Tp([tam / 2, -0.5], o.rotX || "$x/w_0$", "below"), Tp([-0.6, tam / 2], o.rotY || "$y/w_0$", "left"));
  }
  if (o.titulo) prims.push(Tp([tam / 2, tam], o.titulo, "above"));
  if (o.barra) {
    const n = 40, x0 = tam + 0.25, w = 0.25;
    const rgba = new Uint8ClampedArray(n * 4);
    for (let i = 0; i < n; i++) { const c = M.corMapa(d.mapa, 1 - i / (n - 1)); rgba.set([...c, 255], i * 4); }
    prims.push({ k: "I", x0, y0: 0, x1: x0 + w, y1: tam, rgba, N: 1, Ny: n, chave: "barra" + d.mapa });
    prims.push(Lp([[x0, 0], [x0 + w, 0], [x0 + w, tam], [x0, tam]], {}, true));
    const rot = o.grandeza === "fase" ? ["$-\\pi$", "$0$", "$\\pi$"] : o.grandeza === "real" ? ["$-1$", "$0$", "$1$"] : ["$0$", "$0{,}5$", "$1$"];
    rot.forEach((t, i) => prims.push(Tp([x0 + w, (tam * i) / 2], t, "right", { fonte: "footnotesize" })));
  }
  return { prims, dados: d };
}
function tikzFeixe(o) {
  const { dados: d } = calcFeixe(o);
  const tam = o.tam || 4, R = d.R, linhas = [];
  const ax = [`at={(0,0)}`, `anchor=south west`, `scale only axis`, `width=${fmt(tam)}cm`, `height=${fmt(tam)}cm`, o.vista === "3d" ? `view={35}{40}` : `view={0}{90}`,
    `xmin=${fmt(-R)}`, `xmax=${fmt(R)}`, `ymin=${fmt(-R)}`, `ymax=${fmt(R)}`, M.mapaPgf(d.mapa), `point meta min=${fmt(d.lo, 4)}`, `point meta max=${fmt(d.hi, 4)}`];
  if (o.vista !== "3d") ax.push("axis on top", "enlargelimits=false");
  if (o.eixos === false) ax.push("hide axis"); else ax.push(`xlabel={${o.rotX || "$x/w_0$"}}`, `ylabel={${o.rotY || "$y/w_0$"}}`, "tick align=outside");
  if (o.vista === "3d") ax.push(`zlabel={${o.grandeza === "fase" ? "$\\arg u$" : o.grandeza === "real" ? "$\\mathrm{Re}\\,u$" : "$I$"}}`);
  if (o.titulo) ax.push(`title={${o.titulo}}`);
  if (o.barra) {
    if (o.grandeza === "fase") ax.push("colorbar", "colorbar style={ytick={-3.1416,0,3.1416}, yticklabels={$-\\pi$,$0$,$\\pi$}}");
    else ax.push("colorbar");
  }
  linhas.push(`\\begin{axis}[${ax.join(", ")}]`);
  const rows = [];
  const N = d.N;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = -R + (2 * R * i) / (N - 1), y = -R + (2 * R * j) / (N - 1);
    rows.push(`${fmt(x, 3)} ${fmt(y, 3)} ${fmt(d.z[j * N + i], 4)}`);
  }
  linhas.push(`  \\addplot3[surf, shader=interp, mesh/cols=${N}] table[row sep=\\\\] {x y z\\\\`);
  for (let k = 0; k < rows.length; k += 6) linhas.push("    " + rows.slice(k, k + 6).join("\\\\ ") + "\\\\");
  linhas.push("  };", "\\end{axis}");
  return linhas;
}

// ------------------------------------------------------------------ código TikZ de primitivas
const FONTE_TEX = f => (f && f !== "normalsize" ? `font=\\${f}` : null);
function optsNo(st = {}, pos) {
  const o = [];
  if (pos && pos !== "center") o.push(pos);
  if (st.cor && st.cor !== "black") o.push(st.cor);
  const f = FONTE_TEX(st.fonte); if (f) o.push(f);
  if (st.caixa) o.push("draw");
  if (st.preench) o.push("fill=" + st.preench);
  if (st.arred) o.push("rounded corners");
  if (st.extraNo) o.push(...st.extraNo);
  return o.length ? "[" + o.join(", ") + "]" : "";
}
function tikzTexto(txt) { return String(txt == null ? "" : txt); }
export function tikzPrim(pr) {
  const st = pr.st || {};
  const cmdL = st.semLinha ? "\\fill" : "\\draw";
  const stL = st.semLinha ? { ...st, preench: "", cor: st.preench || st.cor, tr: "", seta: "" } : st;
  const o = opts(stL);
  switch (pr.k) {
    case "L": {
      if (pr.tk) return `${cmdL}${o} ${pr.tk};`;
      if (pr.pts.length > 8) return `${cmdL}${o} plot coordinates {${pr.pts.map(pt).join(" ")}}${pr.fech ? " -- cycle" : ""};`;
      return `${cmdL}${o} ${pr.pts.map(pt).join(" -- ")}${pr.fech ? " -- cycle" : ""};`;
    }
    case "M": return pr.pares.length ? `\\draw${o} ${pr.pares.map(([a, b]) => `${pt(a)} -- ${pt(b)}`).join(" ")};` : "";
    case "S": return `${cmdL}${o} plot[smooth${pr.fech ? " cycle" : ""}, tension=0.6] coordinates {${pr.pts.map(pt).join(" ")}};`;
    case "C": return `${cmdL}${o} ${pt(pr.c)} circle (${fmt(pr.r, 3)});`;
    case "E": return `${cmdL}${opts(stL, pr.rot ? [`rotate around={${fmt(pr.rot)}:${pt(pr.c)}}`] : [])} ${pt(pr.c)} ellipse (${fmt(pr.rx, 3)} and ${fmt(pr.ry, 3)});`;
    case "A": {
      const s = [pr.c[0] + pr.r * Math.cos(rad(pr.a0)), pr.c[1] + pr.r * Math.sin(rad(pr.a0))];
      return `\\draw${o} ${pt(s)} arc[start angle=${fmt(pr.a0)}, end angle=${fmt(pr.a1)}, radius=${fmt(pr.r, 3)}];`;
    }
    case "D": return `\\fill${st.cor && st.cor !== "black" ? "[" + st.cor + "]" : ""} ${pt(pr.p)} circle (${fmt(pr.r / M.pt2cm, 1)}pt);`;
    case "T": return pr.txt ? `\\node${optsNo(st, pr.pos)} at ${pt(pr.p)} {${tikzTexto(pr.txt)}};` : "";
    default: return "";
  }
}

// ------------------------------------------------------------------ código de cada objeto
const FEIXE_CHAVES = { LG: ["l", "rp"], petalas: ["l", "rp"], HG: ["m", "n"], BG: ["l", "kr", "wg"], airy: ["s", "a"], perfeito: ["l", "r0", "dr"], expr: ["expr"], gauss: [] };
const FEIXE_TODAS = ["l", "rp", "m", "n", "kr", "wg", "s", "a", "r0", "dr", "expr"];
function json(o) {
  const c = { ...o };
  delete c.id; delete c._f; delete c.com;
  if (c.st) {
    const pad = ST(), s = {};
    for (const [k, v] of Object.entries(c.st)) if (v !== undefined && v !== null && v !== pad[k]) s[k] = v;
    if (Object.keys(s).length) c.st = s; else delete c.st;
  }
  if (c.t === "feixe" && FEIXE_CHAVES[c.modo]) for (const k of FEIXE_TODAS) if (!FEIXE_CHAVES[c.modo].includes(k)) delete c[k];
  for (const [k, v] of Object.entries(c)) if (v === "" || v === null || v === undefined) delete c[k];
  return JSON.stringify(c);
}
export function tikzDe(o, ctx = {}) {
  const st = o.st || ST(), com = o.com ? o.com.split("\n") : ["% " + nomeObj(o)];
  switch (o.t) {
    case "ponto": return [...com, `\\fill${st.cor !== "black" ? "[" + st.cor + "]" : ""} ${pt(o.p)} circle (${fmt(o.raio || 1.5, 1)}pt)${o.rot ? ` node[${o.rotPos || "above"}] {${o.rot}}` : ""};`];
    case "seg": return [...com, `\\draw${opts(st)} ${pt(o.a)} -- ${pt(o.b)}${o.rot ? ` node[midway, ${o.rotPos || "above"}] {${o.rot}}` : ""};`];
    case "poli": return [...com, `\\draw${opts(st)} ${o.pts.map(pt).join(" -- ")}${o.fech ? " -- cycle" : ""};`];
    case "curva": return [...com, `\\draw${opts(st)} plot[smooth${o.fech ? " cycle" : ""}, tension=0.6] coordinates {${o.pts.map(pt).join(" ")}};`];
    case "circ": return [...com, `\\draw${opts(st)} ${pt(o.c)} circle (${fmt(o.r, 3)});`];
    case "elipse": return [...com, `\\draw${opts(st)} ${pt(o.c)} ellipse (${fmt(o.rx, 3)} and ${fmt(o.ry, 3)});`];
    case "ret": return [...com, `\\draw${opts(st)} ${pt(o.a)} rectangle ${pt(o.b)};`];
    case "arco": { const s = [o.c[0] + o.r * Math.cos(rad(o.a0)), o.c[1] + o.r * Math.sin(rad(o.a0))]; return [...com, `\\draw${opts(st)} ${pt(s)} arc[start angle=${fmt(o.a0)}, end angle=${fmt(o.a1)}, radius=${fmt(o.r, 3)}];`]; }
    case "texto": return [...com, `\\node${optsNo({ cor: st.cor, fonte: o.fonte, caixa: o.caixa, preench: o.preench, arred: o.arred, extraNo: o.extraNo }, o.pos)}${o.nome ? ` (${o.nome})` : ""} at ${pt(o.p)} {${tikzTexto(o.txt)}};`];
    case "lig": return [...com, `\\draw${opts(st)} (${o.de}) ${o.curva ? `to[bend ${o.curva > 0 ? "left" : "right"}=${Math.abs(o.curva)}]` : "--"} (${o.para});`];
    case "angulo": return [...com, `% @angulo ${json(o)}`, ...angPrims(o).map(tikzPrim).filter(Boolean), "% @fim"];
    case "peca": {
      const d = PECAS[o.tipo];
      const corpo = [];
      if (d && d.tikz && o.a && o.b) corpo.push(d.tikz(o, o.a, o.b));
      else if (d && d.tikzSolto) corpo.push(d.tikzSolto(o));
      else {
        const g = pecaGeom(o);
        const par = { ...parPadrao(o.tipo), ...o.par };
        if (g.L != null) par.L = g.L;
        let prims = [];
        try { prims = d ? d.prims(par) : []; } catch { prims = []; }
        const base = st.cor && st.cor !== "black" ? st.cor : null;
        prims = prims.filter(x => !(x.k === "T" && !x.txt)).map(x => ({ ...x, st: { ...x.st, cor: x.st && x.st.cor ? x.st.cor : base || undefined, esp: x.st && x.st.esp != null ? x.st.esp : (st.esp !== 0.4 ? st.esp : undefined) } }));
        const so = [`shift={${pt(g.p)}}`];
        if (Math.abs(g.ang) > 1e-6) so.push(`rotate=${fmt(g.ang)}`);
        if (Math.abs(g.esc - 1) > 1e-6) so.push(`scale=${fmt(g.esc, 3)}`);
        corpo.push(`\\begin{scope}[${so.join(", ")}]`, ...prims.map(tikzPrim).filter(Boolean).map(l => "  " + l), "\\end{scope}");
      }
      return [...com, `% @peca ${json(o)}`, ...corpo, "% @fim"];
    }
    case "funcao": {
      const r = calcFuncao(o);
      const desc = o.modo === "param" ? `x(t) = ${o.f}, y(t) = ${o.g}` : o.modo === "polar" ? `r(θ) = ${o.f}` : o.modo === "campo" ? `campo (${o.f}, ${o.g})` : `y = ${o.f}${o.entre && o.g ? ` e y = ${o.g}` : ""}`;
      return [`% ${desc}`, `% @funcao ${json(o)}`, `\\begin{scope}[shift={${pt(o.p || [0, 0])}}]`, ...r.prims.map(tikzPrim).filter(Boolean).map(l => "  " + l), "\\end{scope}", "% @fim"];
    }
    case "feixe": return [`% ${String(MODOS_FEIXE[o.modo] || o.modo).replace(/\$/g, "")} — ${GRANDEZAS[o.grandeza] || ""}`, `% @feixe ${json(o)}`, `\\begin{scope}[shift={${pt(o.p || [0, 0])}}]`, ...tikzFeixe(o).map(l => "  " + l), "\\end{scope}", "% @fim"];
    case "bruto": return desindentar(o.codigo).split("\n");
    default: return [];
  }
}
function desindentar(txt) {
  const ls = String(txt).replace(/\s+$/, "").split("\n");
  const ind = Math.min(...ls.filter(l => l.trim()).map(l => /^\s*/.exec(l)[0].length));
  return ls.map(l => l.slice(isFinite(ind) ? ind : 0)).join("\n");
}
export const OPCOES_FIG = "line cap=round, line join=round";
export function gerarCodigo(objs, figOpts = OPCOES_FIG) {
  const nos = {};
  for (const o of objs) if (o.t === "texto" && o.nome) nos[o.nome] = o;
  const linhas = ["% Feito no TiTikz (Bancada TeX)", `\\begin{tikzpicture}${figOpts ? `[${figOpts}]` : ""}`], mapa = [];
  for (const o of objs) {
    const ls = tikzDe(o, { nos });
    if (!ls.length) continue;
    mapa.push({ id: o.id, l0: linhas.length + 1, l1: linhas.length + ls.length });
    linhas.push(...ls.map(l => "  " + l));
  }
  linhas.push("\\end{tikzpicture}");
  return { codigo: linhas.join("\n"), mapa };
}
export function contextoNos(objs) { const nos = {}; for (const o of objs) if (o.t === "texto" && o.nome) nos[o.nome] = o; return { nos }; }

// ------------------------------------------------------------------ pacotes e bibliotecas necessários
export function requisitos(codigo) {
  const libs = new Set(), pacotes = new Set(["tikz"]), extras = [];
  if (/\{(Stealth|Latex|Triangle|Circle|Bar|Rays|Kite|Square|To)\b|\b(Stealth|Latex)\[/.test(codigo)) libs.add("arrows.meta");
  if (/\b(snake|coil|zigzag|random steps|bumps|saw)\b/.test(codigo)) libs.add("decorations.pathmorphing");
  if (/\bbrace\b/.test(codigo)) libs.add("decorations.pathreplacing");
  if (/\bmarkings\b/.test(codigo)) libs.add("decorations.markings");
  if (/\bpattern\s*=/.test(codigo)) libs.add("patterns");
  if (/\(\s*\$\s*\(/.test(codigo)) libs.add("calc");
  if (/=\s*of\b|\bbelow=of|\babove=of/.test(codigo)) libs.add("positioning");
  if (/\b(regular polygon|star|diamond|trapezium|cylinder|ellipse,|semicircle)\b/.test(codigo) && /\\node/.test(codigo)) libs.add("shapes.geometric");
  if (/\bshadings?\b|\bball color\b|shading=/.test(codigo)) libs.add("shadings");
  if (/\bfit=/.test(codigo)) libs.add("fit");
  if (/\bbackground\b|on background layer/.test(codigo)) libs.add("backgrounds");
  if (/\\begin\{axis\}|\\addplot/.test(codigo)) { pacotes.add("pgfplots"); extras.push("\\pgfplotsset{compat=1.18}"); }
  if (/\\begin\{circuitikz\}|to\[(R|C|L|D|battery1?|sV|vsource|isource|lamp|ammeter|voltmeter|nos|ncs|switch|short|open|european|american|cute inductor)\b|node\[ground\]/.test(codigo)) pacotes.add("circuitikz");
  if (/\\text\{|\\dfrac|\\tfrac|\\boldsymbol|\\eqref/.test(codigo)) pacotes.add("amsmath");
  if (/\\mathbb|\\mathfrak|\\varnothing/.test(codigo)) pacotes.add("amssymb");
  if (/\\(SI|si|qty|unit|num)\{/.test(codigo)) pacotes.add("siunitx");
  if (/\\chemfig/.test(codigo)) pacotes.add("chemfig");
  if (/\\ce\{/.test(codigo)) pacotes.add("mhchem");
  if (/\\(ket|bra|braket)\{/.test(codigo)) pacotes.add("braket");
  if (/\\upmu|\\uppi/.test(codigo)) pacotes.add("upgreek");
  return { bibliotecas: [...libs], pacotes: [...pacotes], extras };
}
export function documentoCompleto(codigo) {
  const r = requisitos(codigo);
  const pk = r.pacotes.filter(p => p !== "tikz");
  return ["\\documentclass[tikz, border=4pt]{standalone}", "\\usepackage[utf8]{inputenc}", "\\usepackage[T1]{fontenc}", "\\usepackage{amsmath, amssymb}",
    ...pk.filter(p => !["amsmath", "amssymb"].includes(p)).map(p => `\\usepackage{${p}}`),
    ...(r.bibliotecas.length ? [`\\usetikzlibrary{${r.bibliotecas.join(", ")}}`] : []), ...r.extras,
    "\\begin{document}", codigo.replace(/^% Feito no TiTikz.*\n/, ""), "\\end{document}", ""].join("\n");
}

// ------------------------------------------------------------------ leitura de código TikZ → objetos
const UNID = { cm: 1, mm: 0.1, pt: M.pt2cm, in: 2.54, bp: 2.54 / 72, em: 0.35, ex: 0.16 };
function numU(s, padraoUnid = "cm") {
  const m = /^\s*(-?\d*\.?\d+(?:e[-+]?\d+)?)\s*(cm|mm|pt|in|bp|em|ex)?\s*$/i.exec(String(s));
  if (!m) return NaN;
  return parseFloat(m[1]) * UNID[(m[2] || padraoUnid).toLowerCase()];
}
function lerBalanceado(s, i, abre, fecha) {
  // s[i] === abre; devolve índice após o fecha correspondente
  let d = 0;
  for (let k = i; k < s.length; k++) {
    const c = s[k];
    if (c === "\\") { k++; continue; }
    if (c === abre) d++;
    else if (c === fecha) { d--; if (d === 0) return k + 1; }
  }
  return -1;
}
function dividirOpcoes(s) {
  const out = []; let d = 0, cur = "";
  for (const c of s) {
    if (c === "{" || c === "[" || c === "(") d++;
    if (c === "}" || c === "]" || c === ")") d--;
    if (c === "," && d === 0) { if (cur.trim()) out.push(cur.trim()); cur = ""; } else cur += c;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
const ESP_NOMES = Object.fromEntries(ESPESSURAS);
const RE_SETA = /^(<|\{?(Stealth|Latex|stealth|latex|>|<|Triangle)[^}]*\}?|\|?<?)?-(>|\{?(Stealth|Latex|stealth|latex|Triangle|>)[^}]*\}?|>?\|?)?$/;
export function lerOpcoes(txt) {
  const st = { ...ST(), extra: [] }, pos = [], no = {};
  for (let it of dividirOpcoes(txt || "")) {
    const kv = /^([a-z ]+?)\s*=\s*(.+)$/i.exec(it);
    if (ESP_NOMES[it] != null) { st.esp = ESP_NOMES[it]; continue; }
    if (["dashed", "densely dashed", "loosely dashed", "dotted", "densely dotted", "loosely dotted", "dash dot"].includes(it)) { st.tr = it; continue; }
    if (it === "solid") continue;
    if (RE_SETA.test(it) && it.includes("-") && it !== "-") {
      const [ini, fim] = it.split(/-(?![^{]*\})/);
      const temIni = !!ini, temFim = !!fim;
      st.seta = temIni && temFim ? "ambos" : temFim ? "fim" : temIni ? "ini" : "";
      st.ponta = /latex/i.test(it) ? "Latex" : /stealth/i.test(it) ? "Stealth" : ">";
      if (/\|/.test(it)) { st.extra.push(it); st.seta = ""; }
      continue;
    }
    if (M.ehCor(it)) { st.cor = it; continue; }
    if (POSICOES.includes(it)) { pos.push(it); continue; }
    if (it === "draw") { no.caixa = true; continue; }
    if (it === "rounded corners") { no.arred = true; continue; }
    if (it === "midway" || it === "sloped" || /^pos\s*=/.test(it)) { no.meio = true; continue; }
    if (kv) {
      const k = kv[1].trim(), v = kv[2].trim();
      if (k === "line width") { const c = numU(v, "pt"); if (isFinite(c)) { st.esp = c / M.pt2cm; continue; } }
      if ((k === "color" || k === "draw" || k === "text") && M.ehCor(v)) { st.cor = v; if (k === "draw") no.caixa = true; continue; }
      if (k === "fill" && M.ehCor(v)) { st.preench = v; no.preench = v; continue; }
      if (k === "fill opacity" || k === "opacity") { st.opac = parseFloat(v); continue; }
      if (k === "font") { const f = /\\(tiny|scriptsize|footnotesize|small|normalsize|large|Large)/.exec(v); if (f) { no.fonte = f[1]; continue; } }
      if (k === "anchor") { pos.push({ south: "above", north: "below", east: "left", west: "right", "south west": "above right", "south east": "above left", "north west": "below right", "north east": "below left", center: "center" }[v] || "center"); continue; }
    }
    st.extra.push(it);
  }
  if (!st.extra.length) delete st.extra;
  return { st, pos: pos[0], no };
}
function lerCoord(s) {
  const t = s.trim();
  let m = /^(-?[\d.]+(?:e[-+]?\d+)?\s*(?:cm|mm|pt|in)?)\s*,\s*(-?[\d.]+(?:e[-+]?\d+)?\s*(?:cm|mm|pt|in)?)$/i.exec(t);
  if (m) { const x = numU(m[1]), y = numU(m[2]); if (isFinite(x) && isFinite(y)) return { xy: [x, y] }; }
  m = /^(-?[\d.]+)\s*:\s*(-?[\d.]+\s*(?:cm|mm|pt)?)$/.exec(t);
  if (m) { const a = rad(parseFloat(m[1])), r = numU(m[2]); return { xy: [r * Math.cos(a), r * Math.sin(a)] }; }
  m = /^([A-Za-z][\w]*)(\.[\w ]+)?$/.exec(t);
  if (m) return { nome: m[1] };
  return null;
}
// tokens de um caminho TikZ
function tokensCaminho(s) {
  const tk = [];
  let i = 0;
  const ws = () => { while (i < s.length && /\s/.test(s[i])) i++; };
  while (i < s.length) {
    ws(); if (i >= s.length) break;
    const r = s.slice(i);
    if (s[i] === "(") { const j = lerBalanceado(s, i, "(", ")"); if (j < 0) return null; const c = lerCoord(s.slice(i + 1, j - 1)); if (!c) return null; tk.push({ t: "c", ...c }); i = j; continue; }
    if (r.startsWith("--")) { tk.push({ t: "--" }); i += 2; continue; }
    if (/^cycle\b/.test(r)) { tk.push({ t: "cycle" }); i += 5; continue; }
    let m;
    if ((m = /^circle\s*/.exec(r))) {
      i += m[0].length;
      if (s[i] === "(") { const j = lerBalanceado(s, i, "(", ")"); const v = numU(s.slice(i + 1, j - 1)); if (!isFinite(v)) return null; tk.push({ t: "circle", r: v }); i = j; continue; }
      if (s[i] === "[") { const j = lerBalanceado(s, i, "[", "]"); const mm = /radius\s*=\s*([^,\]]+)/.exec(s.slice(i, j)); if (!mm) return null; tk.push({ t: "circle", r: numU(mm[1]) }); i = j; continue; }
      return null;
    }
    if ((m = /^ellipse\s*\(\s*([^)]+?)\s+and\s+([^)]+?)\s*\)/.exec(r))) { tk.push({ t: "ellipse", rx: numU(m[1]), ry: numU(m[2]) }); i += m[0].length; continue; }
    if (/^rectangle\b/.test(r)) { tk.push({ t: "rect" }); i += 9; continue; }
    if ((m = /^arc\s*/.exec(r))) {
      i += m[0].length;
      if (s[i] === "[") { const j = lerBalanceado(s, i, "[", "]"); const o = s.slice(i + 1, j - 1); const a0 = /start angle\s*=\s*(-?[\d.]+)/.exec(o), a1 = /end angle\s*=\s*(-?[\d.]+)/.exec(o), rr = /radius\s*=\s*([^,\]]+)/.exec(o); if (!a0 || !a1 || !rr) return null; tk.push({ t: "arc", a0: +a0[1], a1: +a1[1], r: numU(rr[1]) }); i = j; continue; }
      if (s[i] === "(") { const j = lerBalanceado(s, i, "(", ")"); const p = s.slice(i + 1, j - 1).split(":"); if (p.length !== 3) return null; tk.push({ t: "arc", a0: +p[0], a1: +p[1], r: numU(p[2]) }); i = j; continue; }
      return null;
    }
    if ((m = /^node\s*/.exec(r))) {
      i += m[0].length;
      let op = "", nome = null;
      if (s[i] === "[") { const j = lerBalanceado(s, i, "[", "]"); op = s.slice(i + 1, j - 1); i = j; ws(); }
      if (s[i] === "(") { const j = lerBalanceado(s, i, "(", ")"); nome = s.slice(i + 1, j - 1).trim(); i = j; ws(); }
      if (s[i] !== "{") return null;
      const j = lerBalanceado(s, i, "{", "}"); if (j < 0) return null;
      tk.push({ t: "node", op, nome, txt: s.slice(i + 1, j - 1) }); i = j; continue;
    }
    if ((m = /^plot\s*/.exec(r))) {
      i += m[0].length; let op = "";
      if (s[i] === "[") { const j = lerBalanceado(s, i, "[", "]"); op = s.slice(i + 1, j - 1); i = j; ws(); }
      const mc = /^coordinates\s*\{/.exec(s.slice(i)); if (!mc) return null;
      i += mc[0].length - 1;
      const j = lerBalanceado(s, i, "{", "}"); if (j < 0) return null;
      const pts = []; const rx = /\(([^)]*)\)/g; let mm;
      while ((mm = rx.exec(s.slice(i + 1, j - 1)))) { const c = lerCoord(mm[1]); if (!c || !c.xy) return null; pts.push(c.xy); }
      tk.push({ t: "plot", op, pts }); i = j; continue;
    }
    if ((m = /^to\s*(\[[^\]]*\])?/.exec(r))) { tk.push({ t: "to", op: m[1] ? m[1].slice(1, -1) : "" }); i += m[0].length; continue; }
    return null;
  }
  return tk;
}
function stmtParaObj(s) {
  const m = /^\\(draw|fill|filldraw|path|node)\b\s*/.exec(s);
  if (!m) return null;
  const cmd = m[1];
  let i = m[0].length, op = "";
  if (s[i] === "[") { const j = lerBalanceado(s, i, "[", "]"); if (j < 0) return null; op = s.slice(i + 1, j - 1); i = j; }
  let corpo = s.slice(i).replace(/;\s*$/, "").trim();
  const { st, pos, no } = lerOpcoes(op);
  if (cmd === "node") {
    let nome = null, p = null, rest = corpo;
    let mm = /^\(([^)]*)\)\s*/.exec(rest); if (mm) { nome = mm[1].trim(); rest = rest.slice(mm[0].length); }
    mm = /^at\s*\(([^)]*)\)\s*/.exec(rest); if (!mm) return null;
    const c = lerCoord(mm[1]); if (!c || !c.xy) return null; p = c.xy; rest = rest.slice(mm[0].length);
    if (!nome) { mm = /^\(([^)]*)\)\s*/.exec(rest); if (mm) { nome = mm[1].trim(); rest = rest.slice(mm[0].length); } }
    if (rest[0] !== "{") return null;
    const j = lerBalanceado(rest, 0, "{", "}"); if (j !== rest.length) return null;
    const o = { t: "texto", p, txt: rest.slice(1, j - 1), nome, pos: pos || "center", st: { ...ST(), cor: st.cor }, caixa: !!no.caixa, preench: no.preench || "", arred: !!no.arred, fonte: no.fonte };
    if (st.extra) o.extraNo = st.extra;
    return o;
  }
  const tk = tokensCaminho(corpo);
  if (!tk || !tk.length) return null;
  if (cmd === "fill" || cmd === "filldraw") { if (!st.preench) st.preench = st.cor || "black"; if (cmd === "fill") st.semLinha = true; }
  const nodes = tk.filter(t => t.t === "node"), sem = tk.filter(t => t.t !== "node");
  const lab = nodes.length === 1 ? nodes[0] : null;
  if (nodes.length > 1) return null;
  const labOp = lab ? lerOpcoes(lab.op) : null;
  const tipos = sem.map(t => t.t).join(" ");
  const cs = sem.filter(t => t.t === "c");
  const fim = o => { if (cmd === "fill") { o.st = { ...o.st }; } return o; };
  if (tipos === "c" && lab) return { t: "texto", p: cs[0].xy, txt: lab.txt, pos: labOp.pos || "center", nome: lab.nome, st: { ...ST(), cor: labOp.st.cor || st.cor }, caixa: !!labOp.no.caixa, preench: labOp.no.preench || "", arred: !!labOp.no.arred, fonte: labOp.no.fonte };
  if (tipos === "c circle" && cs[0].xy) {
    const r = sem[1].r;
    if (cmd === "fill" && r <= 0.125 && !st.extra) return { t: "ponto", p: cs[0].xy, raio: r / M.pt2cm, rot: lab ? lab.txt : "", rotPos: lab ? labOp.pos || "above" : "above", st: { ...ST(), cor: st.cor } };
    if (lab) return null;
    const o = { t: "circ", c: cs[0].xy, r, st };
    if (cmd === "fill") { o.st = { ...st, cor: st.preench }; }
    return fim(o);
  }
  if (lab) {
    // rótulo só em segmento
    if (tipos === "c -- c" && cs[0].xy && cs[1].xy && labOp.no.meio) return { t: "seg", a: cs[0].xy, b: cs[1].xy, st, rot: lab.txt, rotPos: labOp.pos || "above" };
    return null;
  }
  if (tipos === "c ellipse" && cs[0].xy) return { t: "elipse", c: cs[0].xy, rx: sem[1].rx, ry: sem[1].ry, st };
  if (tipos === "c rect c" && cs[0].xy && cs[1].xy) return { t: "ret", a: cs[0].xy, b: cs[1].xy, st };
  if (tipos === "c arc" && cs[0].xy) { const a = sem[1]; return { t: "arco", c: [cs[0].xy[0] - a.r * Math.cos(rad(a.a0)), cs[0].xy[1] - a.r * Math.sin(rad(a.a0))], r: a.r, a0: a.a0, a1: a.a1, st }; }
  if (tipos === "plot") { const pl = sem[0]; const smooth = /smooth/.test(pl.op); return { t: smooth ? "curva" : "poli", pts: pl.pts, fech: /cycle/.test(pl.op), st }; }
  if (/^c( -- c)+( -- cycle)?$/.test(tipos)) {
    if (cs.every(c => c.xy)) {
      const fech = tipos.endsWith("cycle");
      if (cs.length === 2 && !fech) return { t: "seg", a: cs[0].xy, b: cs[1].xy, st };
      return { t: "poli", pts: cs.map(c => c.xy), fech, st };
    }
    if (cs.length === 2 && cs.every(c => c.nome)) return { t: "lig", de: cs[0].nome, para: cs[1].nome, st };
    return null;
  }
  if (tipos === "c to c" && cs.every(c => c.nome)) { const b = /bend (left|right)\s*(?:=\s*(\d+))?/.exec(sem[1].op || ""); if (b || !sem[1].op) return { t: "lig", de: cs[0].nome, para: cs[1].nome, st, curva: b ? (b[1] === "left" ? 1 : -1) * (+(b[2] || 30)) : 0 }; }
  return null;
}
export function lerCodigo(txt) {
  txt = String(txt || "");
  let base = 0, corpo = txt, figOpts = null;
  const mb = /\\begin\{(tikzpicture|circuitikz)\}/.exec(txt);
  if (mb) {
    let i = mb.index + mb[0].length;
    while (/\s/.test(txt[i] || "") && txt[i] !== "\n") i++;
    if (txt[i] === "[") { const j = lerBalanceado(txt, i, "[", "]"); figOpts = txt.slice(i + 1, j - 1); i = j; }
    const fimIdx = txt.indexOf(`\\end{${mb[1]}}`, i);
    base = i; corpo = txt.slice(i, fimIdx < 0 ? txt.length : fimIdx);
  }
  const linhaDe = off => txt.slice(0, base + off).split("\n").length;
  const objs = [], mapa = [];
  let i = 0, com = [];
  const push = (o, ini, fim) => {
    o.id = novoId();
    o.st = { ...ST(), ...(o.st || {}) };
    if (com.length && o.t !== "bruto") o.com = com.join("\n");
    objs.push(o); mapa.push({ id: o.id, l0: linhaDe(ini), l1: linhaDe(Math.max(ini, fim - 1)) });
    com = [];
  };
  const bruto = (ini, fim) => push({ t: "bruto", codigo: (com.length ? com.join("\n") + "\n" : "") + corpo.slice(ini, fim).replace(/^\s+/, "") }, ini, fim);
  while (i < corpo.length) {
    while (i < corpo.length && /\s/.test(corpo[i])) i++;
    if (i >= corpo.length) break;
    const r = corpo.slice(i);
    if (r[0] === "%") {
      const fimL = corpo.indexOf("\n", i), linha = corpo.slice(i, fimL < 0 ? corpo.length : fimL);
      const mk = /^%\s*@(\w+)\s+(\{.*\})\s*$/.exec(linha);
      if (mk) {
        const fimBloco = corpo.indexOf("% @fim", i);
        const ate = fimBloco < 0 ? corpo.length : fimBloco + 6;
        let o = null;
        try { o = JSON.parse(mk[2]); } catch { o = null; }
        if (o) {
          // confere se o corpo foi editado à mão; se foi, mantém como código
          o.id = "x";
          const esperado = tikzDe({ ...o, com: "%" }).slice(1).join("\n").replace(/\s+/g, "");
          const visto = corpo.slice(i, ate).replace(/\s+/g, "");
          if (esperado === visto) { const comAnt = com; com = []; push(o, i, ate); if (comAnt.length && !comAnt.every(c => /^%\s*(peça|gráfico|mapa|ângulo|y =|x\(t\)|r\(θ\)|campo|Laguerre|Hermite|Bessel|Pétalas|Feixe|Vórtice|Gaussiano|Expressão)/.test(c))) objs[objs.length - 1].com = comAnt.join("\n"); i = ate; continue; }
        }
        bruto(i, ate); i = ate; continue;
      }
      if (/^%\s*Feito (na Prancheta|no TiTikz)/.test(linha)) { i = fimL < 0 ? corpo.length : fimL + 1; continue; }
      com.push(linha.trim()); i = fimL < 0 ? corpo.length : fimL + 1; continue;
    }
    if (r.startsWith("\\begin{")) {
      const nm = /^\\begin\{([^}]+)\}/.exec(r)[1];
      let d = 0, k = i, fim = corpo.length;
      const re = new RegExp(`\\\\(begin|end)\\{${nm.replace(/[*]/g, "\\*")}\\}`, "g");
      re.lastIndex = i; let mm;
      while ((mm = re.exec(corpo))) { if (mm[1] === "begin") d++; else { d--; if (d === 0) { fim = mm.index + mm[0].length; break; } } }
      void k;
      bruto(i, fim); i = fim; continue;
    }
    // comando até ";" (fora de chaves/colchetes), ou \foreach com corpo entre chaves
    let j = i, d = 0, achou = false;
    const ehForeach = /^\\foreach\b/.test(r);
    let vistoIn = false;
    for (; j < corpo.length; j++) {
      const c = corpo[j];
      if (c === "\\") { j++; continue; }
      if (c === "%" ) { const fl = corpo.indexOf("\n", j); j = fl < 0 ? corpo.length : fl; continue; }
      if (c === "{" || c === "[") d++;
      else if (c === "}" || c === "]") { d--; if (ehForeach && d === 0 && vistoIn && c === "}") { const resto = corpo.slice(j + 1).trimStart(); if (!resto.startsWith("{") && !/^\\/.test(resto) || true) { /* fim do corpo do foreach? */ } } }
      if (ehForeach && !vistoIn && /\bin\b/.test(corpo.slice(i, j + 1))) vistoIn = true;
      if (c === ";" && d === 0) { j++; achou = true; break; }
      if (ehForeach && vistoIn && c === "}" && d === 0) {
        // após a lista vem o corpo; o foreach termina no fim do corpo entre chaves
        const antes = corpo.slice(i, j + 1);
        const nChaves = (antes.match(/\{/g) || []).length;
        if (nChaves >= 2) { j++; achou = true; break; }
      }
    }
    const stmt = corpo.slice(i, j);
    let o = achou && !ehForeach ? stmtParaObj(stmt.trim()) : null;
    if (o) push(o, i, j); else bruto(i, j);
    i = j;
  }
  if (com.length) { objs.push({ id: novoId(), t: "bruto", codigo: com.join("\n") }); }
  return { objs, figOpts, mapa };
}

// ------------------------------------------------------------------ edição: mover, alças, caixa, distância
export function moverObj(o, dx, dy) {
  const m = p => [p[0] + dx, p[1] + dy];
  for (const k of ["p", "a", "b", "c", "v"]) if (o[k]) o[k] = m(o[k]);
  if (o.pts) o.pts = o.pts.map(m);
}
export function caixa(prims) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const inc = ([x, y]) => { if (!isFinite(x) || !isFinite(y)) return; x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
  for (const pr of prims) {
    if (pr.pts) pr.pts.forEach(inc);
    if (pr.pares) pr.pares.forEach(([a, b]) => { inc(a); inc(b); });
    if (pr.k === "C" || pr.k === "A") { inc([pr.c[0] - pr.r, pr.c[1] - pr.r]); inc([pr.c[0] + pr.r, pr.c[1] + pr.r]); }
    if (pr.k === "E") { const r = Math.max(pr.rx, pr.ry); inc([pr.c[0] - r, pr.c[1] - r]); inc([pr.c[0] + r, pr.c[1] + r]); }
    if (pr.k === "D") inc(pr.p);
    if (pr.k === "T") { const [w, h] = tamTexto(pr.txt, pr.st && pr.st.fonte), c = centroTexto(pr); inc([c[0] - w / 2, c[1] - h / 2]); inc([c[0] + w / 2, c[1] + h / 2]); }
    if (pr.k === "I") { inc([pr.x0, pr.y0]); inc([pr.x1, pr.y1]); }
  }
  return isFinite(x0) ? [x0, y0, x1, y1] : null;
}
export function centroTexto(pr) {
  const [w, h] = tamTexto(pr.txt, pr.st && pr.st.fonte), sep = 0.12, pos = pr.pos || "center";
  let dx = 0, dy = 0;
  if (pos.includes("above")) dy = h / 2 + sep * 0.3; if (pos.includes("below")) dy = -h / 2 - sep * 0.3;
  if (pos.includes("left")) dx = -w / 2 - sep * 0.3; if (pos.includes("right")) dx = w / 2 + sep * 0.3;
  if (pos === "above left" || pos === "above right" || pos === "below left" || pos === "below right") { dx *= 0.9; dy *= 0.9; }
  return [pr.p[0] + dx, pr.p[1] + dy];
}
function distSeg(p, a, b) {
  const d = sub(b, a), l2 = d[0] * d[0] + d[1] * d[1];
  let t = l2 ? ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  return len(sub(p, add(a, [d[0] * t, d[1] * t])));
}
function dentroPoligono(p, pts) {
  let ok = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) ok = !ok;
  }
  return ok;
}
export function distancia(prims, p) {
  let m = Infinity;
  for (const pr of prims) {
    if (pr.k === "L" || pr.k === "S") {
      for (let i = 1; i < pr.pts.length; i++) m = Math.min(m, distSeg(p, pr.pts[i - 1], pr.pts[i]));
      if (pr.fech && pr.pts.length > 2) { m = Math.min(m, distSeg(p, pr.pts[pr.pts.length - 1], pr.pts[0])); if (pr.st && pr.st.preench && dentroPoligono(p, pr.pts)) m = 0; }
    } else if (pr.k === "M") for (const [a, b] of pr.pares) m = Math.min(m, distSeg(p, a, b));
    else if (pr.k === "C") { const d = len(sub(p, pr.c)); m = Math.min(m, Math.abs(d - pr.r)); if (pr.st && pr.st.preench && d < pr.r) m = 0; }
    else if (pr.k === "E") { const q = sub(p, pr.c), v = Math.hypot(q[0] / pr.rx, q[1] / pr.ry); m = Math.min(m, Math.abs(v - 1) * Math.min(pr.rx, pr.ry)); if (v < 1 && pr.st && pr.st.preench) m = 0; }
    else if (pr.k === "A") {
      const q = sub(p, pr.c), d = len(q); let ang = graus(Math.atan2(q[1], q[0]));
      const lo = Math.min(pr.a0, pr.a1), hi = Math.max(pr.a0, pr.a1);
      while (ang < lo) ang += 360; while (ang > hi + 360) ang -= 360;
      if (ang <= hi) m = Math.min(m, Math.abs(d - pr.r));
    } else if (pr.k === "D") m = Math.min(m, Math.max(0, len(sub(p, pr.p)) - pr.r));
    else if (pr.k === "T") { const [w, h] = tamTexto(pr.txt, pr.st && pr.st.fonte), c = centroTexto(pr); if (Math.abs(p[0] - c[0]) <= w / 2 && Math.abs(p[1] - c[1]) <= h / 2) m = 0; }
    else if (pr.k === "I") { if (p[0] >= pr.x0 && p[0] <= pr.x1 && p[1] >= pr.y0 && p[1] <= pr.y1) m = 0; }
  }
  return m;
}
// alças de edição: {k, p, tipo: "pt" | "rot" | "esc" | "mover"}
export function alcas(o, ctx = {}) {
  switch (o.t) {
    case "ponto": case "texto": return [{ k: "p", p: o.p }];
    case "seg": return [{ k: "a", p: o.a }, { k: "b", p: o.b }];
    case "poli": case "curva": return o.pts.map((p, i) => ({ k: "pts." + i, p }));
    case "circ": return [{ k: "c", p: o.c }, { k: "r", p: [o.c[0] + o.r, o.c[1]] }];
    case "elipse": return [{ k: "c", p: o.c }, { k: "rx", p: [o.c[0] + o.rx, o.c[1]] }, { k: "ry", p: [o.c[0], o.c[1] + o.ry] }];
    case "ret": return [{ k: "a", p: o.a }, { k: "b", p: o.b }];
    case "arco": return [{ k: "c", p: o.c }, { k: "a0", p: [o.c[0] + o.r * Math.cos(rad(o.a0)), o.c[1] + o.r * Math.sin(rad(o.a0))] }, { k: "a1", p: [o.c[0] + o.r * Math.cos(rad(o.a1)), o.c[1] + o.r * Math.sin(rad(o.a1))] }];
    case "angulo": return [{ k: "v", p: o.v }, { k: "a", p: o.a }, { k: "b", p: o.b }];
    case "peca": {
      if (o.a && o.b) return [{ k: "a", p: o.a }, { k: "b", p: o.b }];
      const cx = caixa(primsDe(o, ctx));
      if (!cx) return [{ k: "p", p: o.p }];
      const topo = [(cx[0] + cx[2]) / 2, cx[3] + 0.45];
      return [{ k: "p", p: o.p }, { k: "ang", p: topo, tipo: "rot" }, { k: "esc", p: [cx[2] + 0.15, cx[1] - 0.15], tipo: "esc" }];
    }
    case "funcao": return [{ k: "p", p: o.p || [0, 0] }];
    case "feixe": return [{ k: "p", p: o.p || [0, 0] }, { k: "tam", p: [(o.p || [0, 0])[0] + (o.tam || 4), (o.p || [0, 0])[1] + (o.tam || 4)], tipo: "esc" }];
    default: return [];
  }
}
export function arrastarAlca(o, k, q, ctx = {}) {
  if (k.startsWith("pts.")) { o.pts[+k.slice(4)] = q; return; }
  switch (o.t + ":" + k) {
    case "circ:r": o.r = Math.max(0.02, len(sub(q, o.c))); return;
    case "elipse:rx": o.rx = Math.max(0.02, Math.abs(q[0] - o.c[0])); return;
    case "elipse:ry": o.ry = Math.max(0.02, Math.abs(q[1] - o.c[1])); return;
    case "arco:a0": o.a0 = Math.round(graus(Math.atan2(q[1] - o.c[1], q[0] - o.c[0]))); o.r = Math.max(0.05, len(sub(q, o.c))); if (o.a1 < o.a0) o.a1 += 360; return;
    case "arco:a1": { let a = Math.round(graus(Math.atan2(q[1] - o.c[1], q[0] - o.c[0]))); while (a < o.a0) a += 360; o.a1 = a; o.r = Math.max(0.05, len(sub(q, o.c))); return; }
    case "peca:ang": { const c = o.p; o.ang = Math.round((graus(Math.atan2(q[1] - c[1], q[0] - c[0])) - 90) / 5) * 5; return; }
    case "peca:esc": {
      const cx0 = caixa(primsDe({ ...o, esc: 1, ang: o.ang }, ctx));
      if (!cx0) return;
      const d0 = len(sub([cx0[2], cx0[1]], o.p)) || 1, d = len(sub(q, o.p));
      o.esc = Math.max(0.2, Math.min(6, Math.round((d / d0) * 20) / 20)); return;
    }
    case "feixe:tam": o.tam = Math.max(1, Math.round(Math.max(q[0] - o.p[0], q[1] - o.p[1]) * 10) / 10); return;
    case "circ:c": case "elipse:c": { const d = sub(q, o.c); o.c = q; void d; return; }
    case "arco:c": o.c = q; return;
    case "funcao:p": case "feixe:p": case "texto:p": case "ponto:p": o.p = q; return;
    case "peca:p": o.p = q; return;
    default: if (o[k] !== undefined) o[k] = q;
  }
}
export function instanciar(lista) { return lista.map(o => ({ ...o, id: novoId(), st: { ...ST(), ...(o.st || {}) } })); }
