// TiTikz — matemática: expressões escritas do jeito natural, funções especiais (Bessel, Laguerre, Hermite, Airy...),
// números, cores do xcolor e mapas de cores. Sem dependências: roda no navegador e no Node (testes).

// ------------------------------------------------------------------ números
export function fmt(v, casas = 2) {
  if (!isFinite(v)) return "0";
  const m = Math.pow(10, casas);
  let r = Math.round(v * m) / m;
  if (Object.is(r, -0) || Math.abs(r) < 0.5 / m) r = 0;
  return String(r);
}
export const pt2cm = 0.0351459804;
export function lerNumero(s, padrao = 0) {
  if (s == null) return padrao;
  const t = String(s).trim().replace(",", ".");
  if (!t) return padrao;
  const v = Number(t);
  if (isFinite(v)) return v;
  try { const f = compilar(t, []); const r = f({}); return isFinite(r) ? r : padrao; } catch { return padrao; }
}

// ------------------------------------------------------------------ funções especiais
const SQPI = Math.sqrt(Math.PI);
function simpson(f, a, b, n) {
  if (n % 2) n++;
  const h = (b - a) / n;
  let s = f(a) + f(b);
  for (let i = 1; i < n; i++) s += f(a + i * h) * (i % 2 ? 4 : 2);
  return s * h / 3;
}
const ehInteiro = v => Math.abs(v - Math.round(v)) < 1e-12;
export function besselJ(nu, x) {
  if (x < 0) {
    if (ehInteiro(nu)) return (Math.round(nu) % 2 ? -1 : 1) * besselJ(nu, -x);
    return NaN;
  }
  if (x === 0) return nu === 0 ? 1 : (nu > 0 || ehInteiro(nu) ? 0 : Infinity);
  if (nu < 0 && ehInteiro(nu)) return (Math.round(-nu) % 2 ? -1 : 1) * besselJ(-nu, x);
  const n = Math.min(6000, Math.max(80, Math.ceil(10 * (x + Math.abs(nu)))));
  let v = simpson(t => Math.cos(nu * t - x * Math.sin(t)), 0, Math.PI, n) / Math.PI;
  if (!ehInteiro(nu)) {
    const T = Math.asinh(50 / x) + 2;
    v -= Math.sin(nu * Math.PI) / Math.PI * simpson(t => Math.exp(-x * Math.sinh(t) - nu * t), 0, T, 400);
  }
  return v;
}
export function besselY(nu, x) {
  if (x <= 0) return NaN;
  const n = Math.min(6000, Math.max(80, Math.ceil(10 * (x + Math.abs(nu)))));
  let v = simpson(t => Math.sin(x * Math.sin(t) - nu * t), 0, Math.PI, n) / Math.PI;
  const T = Math.asinh(60 / x) + Math.abs(nu) * 0.2 + 3;
  v -= simpson(t => (Math.exp(nu * t) + Math.exp(-nu * t) * Math.cos(nu * Math.PI)) * Math.exp(-x * Math.sinh(t)), 0, T, 800) / Math.PI;
  return v;
}
export function besselI(nu, x) {
  if (x < 0) { if (ehInteiro(nu)) return (Math.round(nu) % 2 ? -1 : 1) * besselI(nu, -x); return NaN; }
  if (x === 0) return nu === 0 ? 1 : 0;
  const n = Math.min(4000, Math.max(80, Math.ceil(8 * (x + Math.abs(nu)))));
  let v = simpson(t => Math.exp(x * Math.cos(t)) * Math.cos(nu * t), 0, Math.PI, n) / Math.PI;
  if (!ehInteiro(nu)) {
    const T = Math.acosh(Math.max(1, 50 / x)) + 2;
    v -= Math.sin(nu * Math.PI) / Math.PI * simpson(t => Math.exp(-x * Math.cosh(t) - nu * t), 0, T, 400);
  }
  return v;
}
export function besselK(nu, x) {
  if (x <= 0) return NaN;
  const T = Math.acosh(Math.max(1, 60 / x + 1)) + Math.abs(nu) * 0.5 + 2;
  return simpson(t => Math.exp(-x * Math.cosh(t)) * Math.cosh(nu * t), 0, T, 800);
}
export function airyAi(x) {
  if (Math.abs(x) < 1e-9) return 0.3550280538878172;
  const ax = Math.abs(x), z = 2 / 3 * Math.pow(ax, 1.5);
  if (x > 0) return Math.sqrt(x / 3) * besselK(1 / 3, z) / Math.PI;
  return Math.sqrt(ax) / 3 * (besselJ(1 / 3, z) + besselJ(-1 / 3, z));
}
export function airyBi(x) {
  if (Math.abs(x) < 1e-9) return 0.6149266274460007;
  const ax = Math.abs(x), z = 2 / 3 * Math.pow(ax, 1.5);
  if (x > 0) return Math.sqrt(x / 3) * (besselI(-1 / 3, z) + besselI(1 / 3, z));
  return Math.sqrt(ax / 3) * (besselJ(-1 / 3, z) - besselJ(1 / 3, z));
}
export function laguerre(n, a, x) {
  n = Math.round(n);
  if (n < 0) return 0;
  let l0 = 1, l1 = 1 + a - x;
  if (n === 0) return l0;
  for (let k = 1; k < n; k++) { const l2 = ((2 * k + 1 + a - x) * l1 - (k + a) * l0) / (k + 1); l0 = l1; l1 = l2; }
  return l1;
}
export function hermite(n, x) {
  n = Math.round(n);
  let h0 = 1, h1 = 2 * x;
  if (n <= 0) return 1;
  for (let k = 1; k < n; k++) { const h2 = 2 * x * h1 - 2 * k * h0; h0 = h1; h1 = h2; }
  return h1;
}
export function legendre(l, x) {
  l = Math.round(l);
  let p0 = 1, p1 = x;
  if (l <= 0) return 1;
  for (let k = 1; k < l; k++) { const p2 = ((2 * k + 1) * x * p1 - k * p0) / (k + 1); p0 = p1; p1 = p2; }
  return p1;
}
export function legendreAssoc(l, m, x) {
  l = Math.round(l); m = Math.round(Math.abs(m));
  if (m > l) return 0;
  let pmm = 1;
  const s = Math.sqrt(Math.max(0, 1 - x * x));
  for (let i = 1; i <= m; i++) pmm *= -(2 * i - 1) * s;
  if (l === m) return pmm;
  let pm1 = x * (2 * m + 1) * pmm;
  if (l === m + 1) return pm1;
  for (let k = m + 2; k <= l; k++) { const pk = ((2 * k - 1) * x * pm1 - (k + m - 1) * pmm) / (k - m); pmm = pm1; pm1 = pk; }
  return pm1;
}
export function chebyshev(n, x) {
  n = Math.round(n);
  let t0 = 1, t1 = x;
  if (n <= 0) return 1;
  for (let k = 1; k < n; k++) { const t2 = 2 * x * t1 - t0; t0 = t1; t1 = t2; }
  return t1;
}
const LG = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
export function gama(z) {
  if (z < 0.5) return Math.PI / (Math.sin(Math.PI * z) * gama(1 - z));
  z -= 1;
  let x = LG[0];
  for (let i = 1; i < 9; i++) x += LG[i] / (z + i);
  const t = z + 7.5;
  return Math.sqrt(2 * Math.PI) * Math.pow(t, z + 0.5) * Math.exp(-t) * x;
}
export function erf(x) {
  // série para |x| < 2.5; fração contínua (erfc) acima
  const ax = Math.abs(x);
  if (ax < 2.5) {
    let s = 0, termo = ax, n = 0;
    while (Math.abs(termo) > 1e-16 * Math.abs(s) || n < 3) { s += termo / (2 * n + 1); n++; termo *= -ax * ax / n; if (n > 200) break; }
    return Math.sign(x) * 2 / SQPI * s;
  }
  let f = 0;
  for (let k = 60; k >= 1; k--) f = k / 2 / (ax + f);
  return Math.sign(x) * (1 - Math.exp(-ax * ax) / SQPI / (ax + f));
}

// ------------------------------------------------------------------ expressões
// Aceita: 2x+1, sen(x), e^x, x², 3(x+1), J(1,x), L(p,|l|,2x^2/w^2), raiz(x), |x| não (use abs(x)).
const FUNCS = {
  sin: Math.sin, sen: Math.sin, cos: Math.cos, tan: Math.tan, tg: Math.tan, cot: x => 1 / Math.tan(x), cotg: x => 1 / Math.tan(x),
  sec: x => 1 / Math.cos(x), csc: x => 1 / Math.sin(x), cossec: x => 1 / Math.sin(x), cosec: x => 1 / Math.sin(x),
  asin: Math.asin, arcsin: Math.asin, arcsen: Math.asin, asen: Math.asin, acos: Math.acos, arccos: Math.acos,
  atan: Math.atan, arctan: Math.atan, arctg: Math.atan, atg: Math.atan, atan2: Math.atan2,
  sinh: Math.sinh, senh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh, tgh: Math.tanh, asinh: Math.asinh, acosh: Math.acosh, atanh: Math.atanh,
  exp: Math.exp, ln: Math.log, log: Math.log10, log10: Math.log10, log2: Math.log2, sqrt: Math.sqrt, raiz: Math.sqrt, cbrt: Math.cbrt,
  abs: Math.abs, sign: Math.sign, sinal: Math.sign, sgn: Math.sign, floor: Math.floor, piso: Math.floor, ceil: Math.ceil, teto: Math.ceil, round: Math.round,
  min: Math.min, max: Math.max, mod: (a, b) => ((a % b) + b) % b,
  gamma: gama, fact: n => gama(n + 1), fatorial: n => gama(n + 1), erf, erfc: x => 1 - erf(x),
  sinc: x => (Math.abs(x) < 1e-9 ? 1 : Math.sin(x) / x), jinc: x => (Math.abs(x) < 1e-9 ? 1 : 2 * besselJ(1, x) / x),
  gauss: x => Math.exp(-x * x), heaviside: x => (x >= 0 ? 1 : 0), degrau: x => (x >= 0 ? 1 : 0), u: x => (x >= 0 ? 1 : 0),
  rect: x => (Math.abs(x) <= 0.5 ? 1 : 0), ret: x => (Math.abs(x) <= 0.5 ? 1 : 0), tri: x => Math.max(0, 1 - Math.abs(x)),
  J: besselJ, besselj: besselJ, Y: besselY, bessely: besselY, I: besselI, besseli: besselI, K: besselK, besselk: besselK,
  Ai: airyAi, airy: airyAi, Bi: airyBi,
  L: (a, b, c) => (c === undefined ? laguerre(a, 0, b) : laguerre(a, b, c)), laguerre: (a, b, c) => (c === undefined ? laguerre(a, 0, b) : laguerre(a, b, c)),
  H: hermite, hermite, P: (a, b, c) => (c === undefined ? legendre(a, b) : legendreAssoc(a, b, c)), legendre: (a, b, c) => (c === undefined ? legendre(a, b) : legendreAssoc(a, b, c)),
  T: chebyshev, chebyshev,
};
const CONSTS = { pi: Math.PI, "π": Math.PI, e: Math.E };
export const NOMES_FUNCOES = Object.keys(FUNCS);

class ErroExpr extends Error {}
function tokens(s) {
  s = s.replace(/²/g, "^2").replace(/³/g, "^3").replace(/[·×]/g, "*").replace(/[−–]/g, "-").replace(/÷/g, "/").replace(/\*\*/g, "^");
  const out = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    const mn = /^(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/.exec(s.slice(i));
    if (mn) { out.push({ t: "n", v: parseFloat(mn[0]) }); i += mn[0].length; continue; }
    const mi = /^[A-Za-z_\u0370-\u03ff][A-Za-z0-9_\u0370-\u03ff]*/.exec(s.slice(i));
    if (mi) { out.push({ t: "id", v: mi[0] }); i += mi[0].length; continue; }
    if ("+-*/^(),".includes(c)) { out.push({ t: c }); i++; continue; }
    throw new ErroExpr("Símbolo não reconhecido: " + c);
  }
  return out;
}
// separa "xy", "2xt", "wx" em variáveis conhecidas
function separar(nome, conhecidos) {
  if (conhecidos.has(nome) || CONSTS[nome] !== undefined || FUNCS[nome]) return [nome];
  const res = [];
  let i = 0;
  while (i < nome.length) {
    let achou = null;
    for (let j = nome.length; j > i; j--) {
      const p = nome.slice(i, j);
      if (conhecidos.has(p) || CONSTS[p] !== undefined || (FUNCS[p] && j === nome.length)) { achou = p; break; }
    }
    if (!achou) return null;
    res.push(achou); i += achou.length;
  }
  return res;
}
export function compilar(texto, variaveis = ["x"]) {
  const conhecidos = new Set(variaveis);
  if (conhecidos.has("theta")) conhecidos.add("θ");
  if (conhecidos.has("θ")) conhecidos.add("theta");
  let tk = tokens(String(texto));
  // expande identificadores compostos
  const exp = [];
  for (const t of tk) {
    if (t.t === "id") {
      const partes = separar(t.v, conhecidos);
      if (!partes) throw new ErroExpr(`Não entendi "${t.v}". Use * entre os termos ou defina o parâmetro.`);
      partes.forEach((p, k) => { if (k) exp.push({ t: "*" }); exp.push({ t: "id", v: p }); });
    } else exp.push(t);
  }
  tk = exp;
  let pos = 0;
  const ver = () => tk[pos], prox = () => tk[pos++];
  const espera = t => { const x = prox(); if (!x || x.t !== t) throw new ErroExpr(`Esperava "${t}"`); };
  const comecaFator = x => x && (x.t === "n" || x.t === "id" || x.t === "(");
  function expr() {
    let a = termo();
    while (ver() && (ver().t === "+" || ver().t === "-")) {
      const op = prox().t, b = termo(), A = a;
      a = op === "+" ? s => A(s) + b(s) : s => A(s) - b(s);
    }
    return a;
  }
  function termo() {
    let a = unario();
    for (;;) {
      const x = ver();
      if (x && (x.t === "*" || x.t === "/")) {
        prox(); const b = unario(), A = a;
        a = x.t === "*" ? s => A(s) * b(s) : s => A(s) / b(s);
      } else if (comecaFator(x)) {
        const b = potencia(), A = a; a = s => A(s) * b(s);
      } else return a;
    }
  }
  function unario() {
    const x = ver();
    if (x && x.t === "-") { prox(); const a = unario(); return s => -a(s); }
    if (x && x.t === "+") { prox(); return unario(); }
    return potencia();
  }
  function potencia() {
    const b = primario();
    if (ver() && ver().t === "^") { prox(); const e = unario(); return s => Math.pow(b(s), e(s)); }
    return b;
  }
  function primario() {
    const x = prox();
    if (!x) throw new ErroExpr("A expressão terminou antes da hora.");
    if (x.t === "n") { const v = x.v; return () => v; }
    if (x.t === "(") { const a = expr(); espera(")"); return a; }
    if (x.t === "id") {
      const nome = x.v;
      if (FUNCS[nome] && !conhecidos.has(nome)) {
        const f = FUNCS[nome];
        if (ver() && ver().t === "(") {
          prox();
          const args = [expr()];
          while (ver() && ver().t === ",") { prox(); args.push(expr()); }
          espera(")");
          if (args.length === 1) { const a0 = args[0]; return s => f(a0(s)); }
          if (args.length === 2) { const [a0, a1] = args; return s => f(a0(s), a1(s)); }
          return s => f(...args.map(a => a(s)));
        }
        const a = potencia();
        return s => f(a(s));
      }
      if (conhecidos.has(nome)) { const k = nome === "θ" ? "theta" : nome; return s => (s[k] !== undefined ? s[k] : s[nome]); }
      if (CONSTS[nome] !== undefined) { const v = CONSTS[nome]; return () => v; }
      throw new ErroExpr(`Não entendi "${nome}".`);
    }
    throw new ErroExpr(`Não esperava "${x.t}".`);
  }
  const f = expr();
  if (pos < tk.length) throw new ErroExpr(`Sobrou "${tk[pos].t === "id" ? tk[pos].v : tk[pos].t}" no fim.`);
  return f;
}
// "w=1; l=2, p=0" → {w:1, l:2, p:0}
export function lerParametros(txt) {
  const res = {};
  for (const parte of String(txt || "").split(/[;\n]+|,\s*(?=[A-Za-z_\u0370-\u03ff][A-Za-z0-9_]*\s*=)/)) {
    const m = /^\s*([A-Za-z_\u0370-\u03ff][A-Za-z0-9_]*)\s*=\s*(.+?)\s*$/.exec(parte);
    if (!m) continue;
    try { res[m[1]] = compilar(m[2].replace(",", "."), Object.keys(res))(res); } catch { /* ignora */ }
  }
  return res;
}

// ------------------------------------------------------------------ cores (xcolor)
const BASE = {
  red: [1, 0, 0], green: [0, 1, 0], blue: [0, 0, 1], cyan: [0, 1, 1], magenta: [1, 0, 1], yellow: [1, 1, 0], black: [0, 0, 0], white: [1, 1, 1],
  gray: [0.5, 0.5, 0.5], darkgray: [0.25, 0.25, 0.25], lightgray: [0.75, 0.75, 0.75], brown: [0.75, 0.5, 0.25], lime: [0.75, 1, 0], olive: [0.5, 0.5, 0],
  orange: [1, 0.5, 0], pink: [1, 0.75, 0.75], purple: [0.75, 0, 0.25], teal: [0, 0.5, 0.5], violet: [0.5, 0, 0.5],
};
export const PALETA = [
  ["black", "Preto"], ["red", "Vermelho"], ["blue", "Azul"], ["green!60!black", "Verde"], ["orange", "Laranja"], ["violet", "Violeta"],
  ["cyan!70!black", "Ciano"], ["magenta", "Magenta"], ["brown", "Marrom"], ["gray", "Cinza"], ["red!70!black", "Vinho"], ["blue!60!black", "Azul-escuro"],
];
export function rgbDe(nome) {
  if (!nome) return null;
  const partes = String(nome).replace(/\s/g, "").split("!");
  let c = BASE[partes[0]];
  if (!c) return null;
  for (let i = 1; i < partes.length; i += 2) {
    const p = Math.max(0, Math.min(100, parseFloat(partes[i]))) / 100;
    const d = partes[i + 1] ? BASE[partes[i + 1]] : [1, 1, 1];
    if (!d || !isFinite(p)) return null;
    c = c.map((v, k) => p * v + (1 - p) * d[k]);
  }
  return c;
}
export function css(nome, padrao = "#000") {
  const c = rgbDe(nome);
  if (!c) return padrao;
  return "#" + c.map(v => Math.round(v * 255).toString(16).padStart(2, "0")).join("");
}
export const ehCor = nome => !!rgbDe(nome);

// ------------------------------------------------------------------ mapas de cores (iguais no desenho e no pgfplots)
export const MAPAS = {
  viridis: [[68, 1, 84], [71, 44, 122], [59, 81, 139], [44, 113, 142], [33, 144, 141], [39, 173, 129], [92, 200, 99], [170, 220, 50], [253, 231, 37]],
  inferno: [[0, 0, 4], [31, 12, 72], [85, 15, 109], [136, 34, 106], [186, 54, 85], [227, 89, 51], [249, 140, 10], [249, 201, 50], [252, 255, 164]],
  quente: [[0, 0, 0], [170, 0, 0], [255, 60, 0], [255, 170, 0], [255, 255, 100], [255, 255, 255]],
  cinza: [[0, 0, 0], [255, 255, 255]],
  laser: [[0, 0, 0], [120, 0, 0], [235, 20, 20], [255, 140, 120], [255, 235, 230]],
  fase: [[255, 0, 0], [255, 255, 0], [0, 255, 0], [0, 255, 255], [0, 0, 255], [255, 0, 255], [255, 0, 0]],
  divergente: [[33, 102, 172], [103, 169, 207], [209, 229, 240], [247, 247, 247], [253, 219, 199], [239, 138, 98], [178, 24, 43]],
};
export const NOMES_MAPAS = { viridis: "Viridis", inferno: "Inferno", quente: "Quente", laser: "Laser (vermelho)", cinza: "Cinza", fase: "Fase (cíclico)", divergente: "Azul–vermelho" };
export function corMapa(nome, t) {
  const m = MAPAS[nome] || MAPAS.viridis;
  t = Math.max(0, Math.min(1, isFinite(t) ? t : 0)) * (m.length - 1);
  const i = Math.min(m.length - 2, Math.floor(t)), f = t - i;
  return [0, 1, 2].map(k => Math.round(m[i][k] * (1 - f) + m[i + 1][k] * f));
}
export function mapaPgf(nome) {
  const m = MAPAS[nome] || MAPAS.viridis;
  return `colormap={pr${nome}}{${m.map(c => `rgb255=(${c.join(",")})`).join(" ")}}`;
}
