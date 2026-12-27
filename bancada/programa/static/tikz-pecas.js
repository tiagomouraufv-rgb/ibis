// TiTikz — peças prontas. Cada peça gera "primitivas" (linhas, arcos, textos) num sistema local em cm;
// a mesma lista desenha a prévia e vira código TikZ, então o desenho e o código sempre batem.
// Circuitos e diagramas de Feynman geram código idiomático (circuitikz, decorations) e uma prévia aproximada.
import { fmt, compilar, besselJ } from "./tikz-mat.js";

// ------------------------------------------------------------------ primitivas
export const Lp = (pts, st = {}, fech = false, tk = null) => ({ k: "L", pts, st, fech, tk });
export const Mp = (pares, st = {}) => ({ k: "M", pares, st });
export const Cp = (c, r, st = {}) => ({ k: "C", c, r, st });
export const Ep = (c, rx, ry, st = {}) => ({ k: "E", c, rx, ry, st });
export const Ap = (c, r, a0, a1, st = {}) => ({ k: "A", c, r, a0, a1, st });
export const Sp = (pts, st = {}, fech = false) => ({ k: "S", pts, st, fech });
export const Tp = (p, txt, pos = "center", st = {}) => ({ k: "T", p, txt, pos, st });
export const Dp = (p, r = 0.053, st = {}) => ({ k: "D", p, r, st });
export const rad = g => (g * Math.PI) / 180;
export const pol = (r, g, c = [0, 0]) => [c[0] + r * Math.cos(rad(g)), c[1] + r * Math.sin(rad(g))];
export const amostrar = (f, a, b, n) => Array.from({ length: n + 1 }, (_, i) => f(a + ((b - a) * i) / n));
export const hachura = (x0, x1, y, lado = -1, passo = 0.18, tam = 0.16) => {
  const pares = [];
  for (let x = x0 + passo * 0.5; x <= x1 + 1e-9; x += passo) pares.push([[x, y], [x - tam, y + lado * tam]]);
  return pares;
};
const CINZA = "gray!20";

// ------------------------------------------------------------------ catálogo
// par: [chave, rótulo, valor padrão, tipo ("num" | "txt" | "sel:a|b" | "bool"), extra]
export const CATEGORIAS = ["Óptica", "Feixes", "Polímeros e orbitais", "Spintrônica e orbitrônica", "Matemática", "Mecânica", "Setas e medidas", "Circuitos", "Feynman"];
export const PECAS = {};
export function peca(id, nome, cat, par, prims, extra = {}) { PECAS[id] = { id, nome, cat, par, prims, ...extra }; }
export function parPadrao(id) {
  const d = PECAS[id];
  const r = {};
  for (const [k, , v] of d.par) r[k] = v;
  return r;
}

// ======================= ÓPTICA =======================
peca("laser", "Laser", "Óptica", [["L", "Comprimento", 1.6, "num"], ["H", "Altura", 0.6, "num"], ["rot", "Rótulo", "Laser", "txt"]], p => [
  Lp([[-p.L, -p.H / 2], [0, -p.H / 2], [0, p.H / 2], [-p.L, p.H / 2]], { preench: "gray!25" }, true),
  Lp([[0, -0.08], [0.08, -0.08], [0.08, 0.08], [0, 0.08]], { preench: "gray!60" }, true),
  Tp([-p.L / 2, 0], p.rot, "center", { fonte: "small" }),
]);
function lenteConv(h, e) {
  const c = h / 2, s = e / 2, R = (c * c + s * s) / (2 * s), a = (Math.asin(c / R) * 180) / Math.PI;
  const dir = amostrar(t => pol(R, t, [s - R, 0]), -a, a, 24), esq = amostrar(t => pol(R, t, [R - s, 0]), 180 - a, 180 + a, 24);
  const tk = `(0,${fmt(c)}) arc[start angle=${fmt(180 - a)}, end angle=${fmt(180 + a)}, radius=${fmt(R)}] arc[start angle=${fmt(-a)}, end angle=${fmt(a)}, radius=${fmt(R)}] -- cycle`;
  return { pts: [...esq, ...dir], tk };
}
peca("lente", "Lente convergente", "Óptica", [["h", "Altura", 1.6, "num"], ["e", "Espessura", 0.3, "num"], ["rot", "Rótulo", "$L_1$", "txt"]], p => {
  const { pts, tk } = lenteConv(p.h, p.e);
  return [Lp(pts, { preench: "cyan!12" }, true, tk), Tp([0, -p.h / 2 - 0.05], p.rot, "below")];
});
peca("lentediv", "Lente divergente", "Óptica", [["h", "Altura", 1.6, "num"], ["e", "Espessura nas bordas", 0.36, "num"], ["rot", "Rótulo", "$L_2$", "txt"]], p => {
  const c = p.h / 2, w = 0.1, s = Math.max(0.02, p.e / 2 - w / 2), xe = w / 2 + s, R = (c * c + s * s) / (2 * s), a = (Math.asin(c / R) * 180) / Math.PI;
  const pts = [[-xe, c], ...amostrar(t => pol(R, t, [w / 2 + R, 0]), 180 - a, 180 + a, 24), ...amostrar(t => pol(R, t, [-w / 2 - R, 0]), -a, a, 24)];
  const tk = `(${fmt(-xe)},${fmt(c)}) -- (${fmt(xe)},${fmt(c)}) arc[start angle=${fmt(180 - a)}, end angle=${fmt(180 + a)}, radius=${fmt(R)}] -- (${fmt(-xe)},${fmt(-c)}) arc[start angle=${fmt(-a)}, end angle=${fmt(a)}, radius=${fmt(R)}] -- cycle`;
  return [Lp(pts, { preench: "cyan!12" }, true, tk), Tp([0, -c - 0.05], p.rot, "below")];
});
peca("espelho", "Espelho plano", "Óptica", [["L", "Comprimento", 1.6, "num"], ["rot", "Rótulo", "$E_1$", "txt"]], p => {
  const pares = [];
  for (let y = -p.L / 2 + 0.14; y <= p.L / 2 + 1e-9; y += 0.16) pares.push([[0.02, y], [0.16, y - 0.14]]);
  return [Lp([[0, -p.L / 2], [0, p.L / 2]], { esp: 1.6 }), Mp(pares, { esp: 0.4 }), Tp([0, p.L / 2 + 0.05], p.rot, "above")];
});
peca("concavo", "Espelho côncavo", "Óptica", [["L", "Altura", 1.8, "num"], ["R", "Raio de curvatura", 2.5, "num"], ["rot", "Rótulo", "", "txt"]], p => {
  const a = (Math.asin(Math.min(0.99, p.L / 2 / p.R)) * 180) / Math.PI;
  const c = [-p.R, 0];
  const pts = amostrar(t => pol(p.R, t, c), -a, a, 30);
  const hach = pts.filter((_, i) => i % 3 === 1).map(([x, y]) => [[x + 0.02, y], [x + 0.17, y - 0.12]]);
  return [Ap(c, p.R, -a, a, { esp: 1.6 }), Mp(hach), Tp([0, p.L / 2 + 0.05], p.rot, "above")];
});
peca("divisor", "Divisor de feixe (cubo)", "Óptica", [["s", "Lado", 0.8, "num"], ["rot", "Rótulo", "BS", "txt"]], p => {
  const h = p.s / 2;
  return [Lp([[-h, -h], [h, -h], [h, h], [-h, h]], { preench: "cyan!10" }, true), Lp([[-h, -h], [h, h]]), Tp([0, -h - 0.05], p.rot, "below")];
});
peca("placa", "Placa de onda / polarizador / filtro", "Óptica", [["tipo", "Tipo", "λ/2", "sel:λ/2|λ/4|Polarizador|Filtro|Janela"], ["h", "Altura", 1.2, "num"], ["rot", "Rótulo (vazio = automático)", "", "txt"]], p => {
  const w = 0.12, h = p.h / 2;
  const preench = { "λ/2": "orange!30", "λ/4": "yellow!40", Polarizador: "gray!40", Filtro: "violet!25", Janela: "cyan!10" }[p.tipo] || "gray!30";
  const auto = { "λ/2": "$\\lambda/2$", "λ/4": "$\\lambda/4$", Polarizador: "P", Filtro: "F", Janela: "" }[p.tipo];
  const out = [Lp([[-w / 2, -h], [w / 2, -h], [w / 2, h], [-w / 2, h]], { preench }, true), Tp([0, h + 0.05], p.rot || auto, "above")];
  if (p.tipo === "Polarizador") out.push(Lp([[0, -h * 0.6], [0, h * 0.6]], { seta: "ambos", esp: 0.4 }));
  return out;
});
peca("iris", "Íris / diafragma", "Óptica", [["h", "Altura", 1.6, "num"], ["ab", "Abertura", 0.4, "num"], ["rot", "Rótulo", "", "txt"]], p => [
  Lp([[0, p.ab / 2], [0, p.h / 2]], { esp: 2.4 }), Lp([[0, -p.ab / 2], [0, -p.h / 2]], { esp: 2.4 }), Tp([0, p.h / 2 + 0.05], p.rot, "above"),
]);
peca("objetiva", "Objetiva de microscópio", "Óptica", [["L", "Comprimento", 1.2, "num"], ["d1", "Diâmetro de trás", 0.9, "num"], ["d2", "Diâmetro da ponta", 0.4, "num"], ["rot", "Rótulo", "Obj.", "txt"]], p => [
  Lp([[-p.L, -p.d1 / 2], [-p.L * 0.35, -p.d1 / 2], [0, -p.d2 / 2], [0, p.d2 / 2], [-p.L * 0.35, p.d1 / 2], [-p.L, p.d1 / 2]], { preench: "gray!25" }, true),
  Lp([[-p.L * 0.75, -p.d1 / 2], [-p.L * 0.75, p.d1 / 2]], { esp: 0.4 }), Lp([[-p.L * 0.68, -p.d1 / 2], [-p.L * 0.68, p.d1 / 2]], { cor: "red", esp: 0.6 }),
  Tp([-p.L / 2, -p.d1 / 2 - 0.05], p.rot, "below"),
]);
peca("slm", "Modulador espacial (SLM)", "Óptica", [["h", "Altura", 1.6, "num"], ["w", "Espessura", 0.28, "num"], ["rot", "Rótulo", "SLM", "txt"]], p => {
  const h = p.h / 2, w = p.w;
  const grade = [];
  for (let y = -h + 0.1; y < h; y += 0.1) grade.push([[-w + 0.02, y], [-0.02, y]]);
  return [Lp([[-w, -h], [0, -h], [0, h], [-w, h]], { preench: "gray!15" }, true), Mp(grade, { cor: "gray", esp: 0.2 }), Lp([[0, -h], [0, h]], { esp: 1.2, cor: "blue!60!black" }), Tp([-w / 2, h + 0.05], p.rot, "above")];
});
peca("camera", "Câmera (CCD/CMOS)", "Óptica", [["L", "Comprimento", 1, "num"], ["H", "Altura", 0.8, "num"], ["rot", "Rótulo", "CCD", "txt"]], p => [
  Lp([[0.2, -p.H / 2], [0.2 + p.L, -p.H / 2], [0.2 + p.L, p.H / 2], [0.2, p.H / 2]], { preench: "gray!30" }, true),
  Lp([[0, -0.18], [0.2, -0.18], [0.2, 0.18], [0, 0.18]], { preench: "gray!60" }, true),
  Tp([0.2 + p.L / 2, 0], p.rot, "center", { fonte: "small" }),
]);
peca("detector", "Fotodetector", "Óptica", [["R", "Raio", 0.35, "num"], ["rot", "Rótulo", "PD", "txt"]], p => [
  Lp([...amostrar(t => pol(p.R, t), -90, 90, 20)], { preench: "gray!30" }, true, `(0,${fmt(-p.R)}) arc[start angle=-90, end angle=90, radius=${fmt(p.R)}] -- cycle`),
  Tp([p.R / 2, -p.R - 0.05], p.rot, "below"),
]);
peca("fibra", "Fibra óptica", "Óptica", [["R", "Raio do rolo", 0.35, "num"], ["n", "Voltas", 3, "num"], ["rot", "Rótulo", "fibra", "txt"]], p => {
  const out = [];
  for (let i = 0; i < Math.round(p.n); i++) out.push(Cp([i * 0.12, 0], p.R, { cor: "orange!80!black" }));
  out.push(Lp([[-p.R - 0.8, -p.R], [0, -p.R]], { cor: "orange!80!black" }), Lp([[(Math.round(p.n) - 1) * 0.12, -p.R], [(Math.round(p.n) - 1) * 0.12 + p.R + 0.8, -p.R]], { cor: "orange!80!black" }));
  out.push(Tp([0.12, p.R + 0.05], p.rot, "above"));
  return out;
});
peca("prisma", "Prisma", "Óptica", [["L", "Lado", 1.4, "num"], ["rot", "Rótulo", "", "txt"]], p => {
  const h = (p.L * Math.sqrt(3)) / 2;
  return [Lp([[-p.L / 2, -h / 3], [p.L / 2, -h / 3], [0, (2 * h) / 3]], { preench: "cyan!10" }, true), Tp([0, -h / 3 - 0.05], p.rot, "below")];
});
peca("laminula", "Lamínula / amostra", "Óptica", [["L", "Largura", 1.8, "num"], ["e", "Espessura", 0.08, "num"], ["rot", "Rótulo", "amostra", "txt"]], p => [
  Lp([[-p.L / 2, 0], [p.L / 2, 0], [p.L / 2, p.e], [-p.L / 2, p.e]], { preench: "cyan!15" }, true), Tp([p.L / 2 + 0.05, p.e / 2], p.rot, "right", { fonte: "small" }),
]);
peca("particula", "Partícula (esfera)", "Óptica", [["r", "Raio", 0.22, "num"], ["preench", "Cor", "gray!35", "txt"], ["rot", "Rótulo", "", "txt"]], p => [
  Cp([0, 0], p.r, { preench: p.preench }), Ap([0, 0], p.r * 0.6, 100, 160, { cor: "white", esp: 0.8 }), Tp([p.r + 0.05, 0], p.rot, "right"),
]);
peca("feixegauss", "Feixe gaussiano focalizado", "Feixes", [["w0", "Cintura w₀", 0.25, "num"], ["zR", "Rayleigh z_R", 1, "num"], ["L", "Meio comprimento", 2.6, "num"], ["cor", "Cor", "red", "txt"], ["marcas", "Marcar w₀ e z_R", true, "bool"]], p => {
  const w = z => p.w0 * Math.sqrt(1 + (z / p.zR) ** 2);
  const sup = amostrar(z => [z, w(z)], -p.L, p.L, 40), inf = sup.map(([x, y]) => [x, -y]);
  const out = [
    Lp([...sup, ...inf.slice().reverse()], { preench: p.cor + "!15", semLinha: true }, true),
    Sp(sup, { cor: p.cor, esp: 0.8 }), Sp(inf, { cor: p.cor, esp: 0.8 }),
    Lp([[-p.L - 0.2, 0], [p.L + 0.2, 0]], { tr: "dashed", cor: "gray" }),
  ];
  if (p.marcas) {
    out.push(Lp([[0, 0], [0, p.w0]], { seta: "fim", esp: 0.4 }), Tp([0, p.w0 / 2], "$w_0$", "right", { fonte: "small" }));
    const s2 = p.w0 * Math.SQRT2;
    out.push(Lp([[p.zR, -s2 - 0.05], [p.zR, s2 + 0.05]], { tr: "densely dotted" }), Lp([[-p.zR, -s2 - 0.05], [-p.zR, s2 + 0.05]], { tr: "densely dotted" }));
    out.push(Lp([[0, -s2 - 0.25], [p.zR, -s2 - 0.25]], { seta: "ambos", esp: 0.3 }), Tp([p.zR / 2, -s2 - 0.25], "$z_R$", "below", { fonte: "small" }));
  }
  return out;
});
peca("tracador", "Lente com traçado de raios", "Óptica", [["f", "Distância focal f", 1.2, "num"], ["d", "Distância do objeto", 2.4, "num"], ["ho", "Altura do objeto", 0.8, "num"], ["h", "Altura da lente", 2.2, "num"], ["eixo", "Meio comprimento do eixo", 4, "num"]], p => {
  const f = p.f, d = p.d, ho = p.ho;
  const di = Math.abs(d - f) < 1e-6 ? 1e6 : (f * d) / (d - f), hi = (-ho * di) / d;
  const out = [Lp([[-p.eixo, 0], [p.eixo, 0]], { cor: "gray" }), Lp([[0, -p.h / 2], [0, p.h / 2]], { seta: "ambos", esp: 0.8, cor: "blue!60!black" })];
  out.push(Dp([-f, 0]), Dp([f, 0]), Tp([-f, 0], "$F$", "below"), Tp([f, 0], "$F'$", "below"));
  out.push(Lp([[-d, 0], [-d, ho]], { seta: "fim", esp: 1.2 }), Tp([-d, ho], "objeto", "above", { fonte: "small" }));
  const raio = { cor: "red", esp: 0.5 }, virt = { cor: "red", esp: 0.4, tr: "dashed" };
  const X = p.eixo;
  if (Math.abs(di) < 50) {
    const real = di > 0;
    out.push(Lp([[di, 0], [di, hi]], { seta: "fim", esp: 1.2, tr: real ? "" : "dashed" }), Tp([di, hi], "imagem", hi < 0 ? "below" : "above", { fonte: "small" }));
    // raio 1: paralelo e depois pelo foco F'
    const s1 = -ho / f; // inclinação depois da lente
    out.push(Lp([[-d, ho], [0, ho], [X, ho + s1 * X]], raio));
    // raio 2: pelo centro
    const s2 = -ho / d;
    out.push(Lp([[-d, ho], [X, -ho * (X / d)]], raio));
    void s2;
    // raio 3: pelo foco F e depois paralelo (só se o objeto está antes de F)
    if (d > f) { const yl = ho - (ho / (d - f)) * d; out.push(Lp([[-d, ho], [0, yl], [X, yl]], raio)); }
    if (!real) { out.push(Lp([[0, ho], [di, hi]], virt), Lp([[0, 0], [di, hi]], virt)); }
  }
  return out;
});
peca("frentes", "Frentes de onda", "Feixes", [["tipo", "Tipo", "plana", "sel:plana|convergente|divergente"], ["n", "Quantidade", 6, "num"], ["h", "Altura", 1.6, "num"], ["passo", "Espaçamento", 0.3, "num"], ["cor", "Cor", "red", "txt"]], p => {
  const out = [], n = Math.round(p.n);
  for (let i = 0; i < n; i++) {
    const x = i * p.passo;
    if (p.tipo === "plana") out.push(Lp([[x, -p.h / 2], [x, p.h / 2]], { cor: p.cor }));
    else {
      const foco = p.tipo === "convergente" ? n * p.passo + 0.6 : -0.8;
      const R = Math.abs(foco - x), a = (Math.asin(Math.min(0.95, p.h / 2 / R)) * 180) / Math.PI;
      if (p.tipo === "convergente") out.push(Ap([foco, 0], R, 180 - a, 180 + a, { cor: p.cor }));
      else out.push(Ap([foco, 0], R, -a, a, { cor: p.cor }));
    }
  }
  return out;
});
peca("pinca", "Pinça óptica (armadilha)", "Feixes", [["ab", "Meia abertura do feixe", 1.1, "num"], ["alt", "Objetiva → foco", 2.2, "num"], ["r", "Raio da partícula", 0.22, "num"], ["forcas", "Mostrar forças", true, "bool"], ["cor", "Cor do feixe", "red", "txt"]], p => {
  const yObj = -p.alt, a = p.ab;
  const out = [
    Lp([[-a, yObj], [0, 0], [a * 0.35, p.alt * 0.35], [-a * 0.35, p.alt * 0.35], [0, 0], [a, yObj]], { preench: p.cor + "!18", semLinha: true }, true),
    Lp([[-a, yObj], [a * 0.35, p.alt * 0.35]], { cor: p.cor }), Lp([[a, yObj], [-a * 0.35, p.alt * 0.35]], { cor: p.cor }),
    Lp([[-a - 0.15, yObj], [a + 0.15, yObj], [a * 0.5, yObj - 0.7], [-a * 0.5, yObj - 0.7]], { preench: "gray!25" }, true),
    Tp([0, yObj - 0.35], "objetiva", "center", { fonte: "small" }),
    Lp([[-1.6, -0.6], [1.6, -0.6]], { cor: "cyan!50!black", tr: "dashed" }),
    Cp([0, p.r * 0.4], p.r, { preench: "gray!40" }),
  ];
  if (p.forcas) {
    out.push(Lp([[0.45, p.r * 0.4], [0.45, p.r * 0.4 - 0.55]], { seta: "fim", esp: 0.8, cor: "blue!70!black" }), Tp([0.45, p.r * 0.4 - 0.3], "$F_\\mathrm{grad}$", "right", { cor: "blue!70!black", fonte: "small" }));
    out.push(Lp([[-0.45, p.r * 0.4], [-0.45, p.r * 0.4 + 0.55]], { seta: "fim", esp: 0.8, cor: "green!50!black" }), Tp([-0.45, p.r * 0.4 + 0.3], "$F_\\mathrm{esp}$", "left", { cor: "green!50!black", fonte: "small" }));
  }
  return out;
});

// ======================= MATEMÁTICA =======================
peca("eixos", "Eixos cartesianos", "Matemática", [["xmin", "x mín.", -3, "num"], ["xmax", "x máx.", 3, "num"], ["ymin", "y mín.", -2, "num"], ["ymax", "y máx.", 2, "num"], ["passo", "Marcas a cada", 1, "num"], ["numeros", "Números nas marcas", true, "bool"], ["rotx", "Nome do eixo x", "$x$", "txt"], ["roty", "Nome do eixo y", "$y$", "txt"]], p => {
  const out = [Lp([[p.xmin - 0.3, 0], [p.xmax + 0.3, 0]], { seta: "fim" }), Lp([[0, p.ymin - 0.3], [0, p.ymax + 0.3]], { seta: "fim" }),
    Tp([p.xmax + 0.3, 0], p.rotx, "right"), Tp([0, p.ymax + 0.3], p.roty, "above")];
  if (p.passo > 0) {
    const mx = [], nums = [];
    for (let x = Math.ceil(p.xmin / p.passo) * p.passo; x <= p.xmax + 1e-9; x += p.passo) if (Math.abs(x) > 1e-9) { mx.push([[x, 0.07], [x, -0.07]]); if (p.numeros) nums.push(Tp([x, -0.07], "$" + numTex(x) + "$", "below", { fonte: "footnotesize" })); }
    for (let y = Math.ceil(p.ymin / p.passo) * p.passo; y <= p.ymax + 1e-9; y += p.passo) if (Math.abs(y) > 1e-9) { mx.push([[0.07, y], [-0.07, y]]); if (p.numeros) nums.push(Tp([-0.07, y], "$" + numTex(y) + "$", "left", { fonte: "footnotesize" })); }
    out.push(Mp(mx), ...nums);
  }
  return out;
});
export function numTex(v) { return fmt(v, 3).replace("-", "-").replace(".", "{,}"); }
peca("malha", "Malha quadriculada", "Matemática", [["L", "Largura", 4, "num"], ["H", "Altura", 3, "num"], ["passo", "Passo", 0.5, "num"]], p => {
  const pares = [];
  for (let x = 0; x <= p.L + 1e-9; x += p.passo) pares.push([[x, 0], [x, p.H]]);
  for (let y = 0; y <= p.H + 1e-9; y += p.passo) pares.push([[0, y], [p.L, y]]);
  return [Mp(pares, { cor: "gray!40", esp: 0.3 })];
});
peca("poligono", "Polígono regular", "Matemática", [["n", "Lados", 6, "num"], ["R", "Raio", 1.2, "num"], ["rotulos", "Rótulos A, B, C…", true, "bool"], ["preench", "Preenchimento", "", "txt"]], p => {
  const n = Math.max(3, Math.round(p.n)), pts = Array.from({ length: n }, (_, i) => pol(p.R, 90 + (360 * i) / n - (n % 2 ? 0 : 180 / n)));
  const out = [Lp(pts, { preench: p.preench }, true)];
  if (p.rotulos) pts.forEach((q, i) => out.push(Dp(q), Tp(q, "$" + String.fromCharCode(65 + i) + "$", posDe(q))));
  return out;
});
export function posDe([x, y]) {
  const a = (Math.atan2(y, x) * 180) / Math.PI;
  const nomes = ["right", "above right", "above", "above left", "left", "below left", "below", "below right"];
  return nomes[(Math.round(((a + 360) % 360) / 45)) % 8];
}
peca("projecao", "Projeção de um ponto", "Matemática", [["x", "x do ponto", 2, "num"], ["y", "y do ponto", 1.5, "num"], ["rot", "Nome", "$P$", "txt"], ["rx", "Rótulo em x", "$x_P$", "txt"], ["ry", "Rótulo em y", "$y_P$", "txt"]], p => [
  Lp([[p.x, p.y], [p.x, 0]], { tr: "densely dashed" }), Lp([[p.x, p.y], [0, p.y]], { tr: "densely dashed" }),
  Dp([p.x, p.y]), Tp([p.x, p.y], p.rot, "above right"), Tp([p.x, 0], p.rx, "below"), Tp([0, p.y], p.ry, "left"),
]);
peca("componentes", "Componentes de um vetor", "Matemática", [["x", "Componente x", 2, "num"], ["y", "Componente y", 1.5, "num"], ["rot", "Nome", "$\\vec v$", "txt"], ["angulo", "Marcar ângulo", true, "bool"], ["cor", "Cor", "blue", "txt"]], p => {
  const out = [Lp([[0, 0], [p.x, p.y]], { seta: "fim", esp: 1.2, cor: p.cor }), Tp([p.x / 2, p.y / 2], p.rot, "above left", { cor: p.cor }),
    Lp([[0, 0], [p.x, 0]], { seta: "fim", tr: "densely dashed", cor: p.cor }), Lp([[0, 0], [0, p.y]], { seta: "fim", tr: "densely dashed", cor: p.cor }),
    Lp([[p.x, 0], [p.x, p.y]], { tr: "dotted" }), Lp([[0, p.y], [p.x, p.y]], { tr: "dotted" }),
    Tp([p.x / 2, 0], "$v_x$", "below", { cor: p.cor }), Tp([0, p.y / 2], "$v_y$", "left", { cor: p.cor })];
  if (p.angulo) { const a = (Math.atan2(p.y, p.x) * 180) / Math.PI; out.push(Ap([0, 0], 0.5, 0, a), Tp(pol(0.72, a / 2), "$\\theta$", "center", { fonte: "small" })); }
  return out;
});
peca("cota", "Cota (medida)", "Matemática", [["rot", "Rótulo", "$\\ell_0$", "txt"]], p => [
  Lp([[0, -0.12], [0, 0.12]]), Lp([[p.L, -0.12], [p.L, 0.12]]), Lp([[0, 0], [p.L, 0]], { seta: "ambos" }), Tp([p.L / 2, 0.05], p.rot, "above"),
], { dois: true });
peca("chave", "Chave de medida", "Matemática", [["rot", "Rótulo", "$d$", "txt"], ["amp", "Altura da chave", 0.2, "num"]], p => {
  const L = p.L, a = p.amp;
  const pts = [[0, 0], [0.05 * L, a * 0.6], [0.2 * L, a * 0.5], [0.45 * L, a * 0.55], [0.5 * L, a], [0.55 * L, a * 0.55], [0.8 * L, a * 0.5], [0.95 * L, a * 0.6], [L, 0]];
  return [Sp(pts), Tp([L / 2, a + 0.05], p.rot, "above")];
}, { dois: true, tikz: (o, A, B) => `\\draw${opts(o.st, ["decorate", `decoration={brace, amplitude=${fmt(o.par.amp * 28.45, 1)}pt}`])} ${pt(A)} -- ${pt(B)} node[midway, above=${fmt(o.par.amp * 28.45 + 2, 1)}pt] {${o.par.rot}};`, libs: ["decorations.pathreplacing"] });

// ======================= MECÂNICA =======================
peca("bloco", "Bloco", "Mecânica", [["L", "Largura", 1.2, "num"], ["H", "Altura", 0.8, "num"], ["rot", "Rótulo", "$m$", "txt"], ["preench", "Preenchimento", "gray!25", "txt"]], p => [
  Lp([[-p.L / 2, 0], [p.L / 2, 0], [p.L / 2, p.H], [-p.L / 2, p.H]], { preench: p.preench }, true), Tp([0, p.H / 2], p.rot, "center"),
]);
peca("plano", "Plano inclinado", "Mecânica", [["base", "Base", 4, "num"], ["ang", "Ângulo (graus)", 30, "num"], ["rot", "Rótulo do ângulo", "$\\theta$", "txt"], ["preench", "Preenchimento", "gray!15", "txt"]], p => {
  const h = p.base * Math.tan(rad(p.ang));
  return [Lp([[0, 0], [p.base, 0], [p.base, h]], { preench: p.preench }, true), Ap([0, 0], 0.7, 0, p.ang), Tp(pol(0.95, p.ang / 2), p.rot, "center")];
});
peca("mola", "Mola", "Mecânica", [["n", "Espiras", 8, "num"], ["amp", "Largura", 0.18, "num"]], p => {
  const n = Math.max(2, Math.round(p.n)), ponta = Math.min(0.25, p.L * 0.12), util = p.L - 2 * ponta, pts = [[0, 0], [ponta, 0]];
  for (let i = 0; i < 2 * n; i++) pts.push([ponta + ((i + 0.5) * util) / (2 * n), i % 2 ? -p.amp : p.amp]);
  pts.push([p.L - ponta, 0], [p.L, 0]);
  return [Lp(pts)];
}, { dois: true });
export function superficie(L, lado) {
  // superfície com hachuras; "baixo": chão (hachura abaixo), "cima": teto, "esq": parede à esquerda
  const pares = hachura(0, L, 0, -1, 0.18, 0.16);
  return [Lp([[0, 0], [L, 0]], { esp: 0.8 }), Mp(pares)].map(pr => lado === "baixo" ? pr : transformar(pr, lado === "cima" ? Math.PI : -Math.PI / 2, lado === "cima" ? [L, 0] : [0, L]));
}
export function transformar(pr, ang, d) {
  const T = ([x, y]) => [d[0] + x * Math.cos(ang) - y * Math.sin(ang), d[1] + x * Math.sin(ang) + y * Math.cos(ang)];
  if (pr.k === "L") return { ...pr, pts: pr.pts.map(T) };
  if (pr.k === "M") return { ...pr, pares: pr.pares.map(([a, b]) => [T(a), T(b)]) };
  return pr;
}
peca("chao", "Chão", "Mecânica", [["L", "Comprimento", 4, "num"]], p => superficie(p.L, "baixo"));
peca("parede", "Parede (à esquerda)", "Mecânica", [["L", "Altura", 2, "num"]], p => superficie(p.L, "esq"));
peca("teto", "Teto", "Mecânica", [["L", "Comprimento", 3, "num"]], p => superficie(p.L, "cima"));
peca("roldana", "Roldana", "Mecânica", [["R", "Raio", 0.45, "num"], ["haste", "Haste até o teto", 0.8, "num"]], p => [
  Cp([0, 0], p.R, { preench: "gray!15" }), Dp([0, 0], 0.06), Lp([[0, 0], [0, p.R + p.haste]]),
  ...superficie(1.2, "cima").map(pr => transformar(pr, 0, [-0.6, p.R + p.haste])),
]);
peca("pendulo", "Pêndulo", "Mecânica", [["L", "Comprimento", 2.4, "num"], ["ang", "Ângulo (graus)", 25, "num"], ["r", "Raio da massa", 0.15, "num"], ["rot", "Rótulo do ângulo", "$\\theta$", "txt"]], p => {
  const m = pol(p.L, -90 + p.ang);
  return [...superficie(1.2, "cima").map(pr => transformar(pr, 0, [-0.6, 0])), Lp([[0, 0], [0, -p.L * 0.8]], { tr: "densely dashed", cor: "gray" }),
    Lp([[0, 0], m]), Cp(m, p.r, { preench: "gray!50" }), Ap([0, 0], 0.6, -90, -90 + p.ang), Tp(pol(0.85, -90 + p.ang / 2), p.rot, "center", { fonte: "small" })];
});
peca("carrinho", "Carrinho", "Mecânica", [["L", "Largura", 1.6, "num"], ["H", "Altura", 0.6, "num"], ["r", "Raio das rodas", 0.16, "num"], ["rot", "Rótulo", "$M$", "txt"]], p => [
  Lp([[-p.L / 2, 2 * p.r], [p.L / 2, 2 * p.r], [p.L / 2, 2 * p.r + p.H], [-p.L / 2, 2 * p.r + p.H]], { preench: "gray!25" }, true),
  Cp([-p.L / 3, p.r], p.r, { preench: "white" }), Cp([p.L / 3, p.r], p.r, { preench: "white" }), Tp([0, 2 * p.r + p.H / 2], p.rot, "center"),
]);
peca("disco", "Disco / roda", "Mecânica", [["R", "Raio", 1, "num"], ["rot", "Rótulo do raio", "$R$", "txt"]], p => [
  Cp([0, 0], p.R, { preench: "gray!10" }), Dp([0, 0]), Lp([[0, 0], pol(p.R, 40)]), Tp(pol(p.R / 2, 40), p.rot, "above left", { fonte: "small" }),
]);

// ======================= SETAS E MEDIDAS =======================
peca("forca", "Força", "Setas e medidas", [["rot", "Rótulo", "$\\vec F$", "txt"], ["cor", "Cor", "red", "txt"]], p => [
  Lp([[0, 0], [p.L, 0]], { seta: "fim", esp: 1.2, cor: p.cor }), Tp([p.L, 0], p.rot, "above", { cor: p.cor }),
], { dois: true });
peca("trajetoria", "Trajetória", "Setas e medidas", [["curv", "Curvatura", 0.5, "num"], ["tr", "Traço", "densely dashed", "sel:densely dashed|dashed|dotted|"]], p => {
  const pts = amostrar(t => [t * p.L, 4 * p.curv * t * (1 - t)], 0, 1, 24);
  return [Sp(pts, { seta: "fim", tr: p.tr })];
}, { dois: true });
peca("rotacao", "Seta de rotação", "Setas e medidas", [["R", "Raio", 0.5, "num"], ["a0", "Ângulo inicial", 30, "num"], ["a1", "Ângulo final", 300, "num"], ["rot", "Rótulo", "$\\omega$", "txt"]], p => [
  Ap([0, 0], p.R, p.a0, p.a1, { seta: "fim", esp: 0.8 }), Tp(pol(p.R, p.a0), p.rot, posDe(pol(1, p.a0))),
]);
peca("setameio", "Linha com seta no meio", "Setas e medidas", [["rot", "Rótulo", "", "txt"]], p => [
  Lp([[0, 0], [p.L, 0]]), Lp([[p.L / 2 - 0.12, 0], [p.L / 2 + 0.06, 0]], { seta: "fim" }), Tp([p.L / 2, 0.05], p.rot, "above"),
], { dois: true });
peca("regua", "Régua", "Setas e medidas", [["L", "Comprimento", 5, "num"], ["div", "Números a cada", 1, "num"], ["sub", "Subdivisões", 5, "num"], ["unidade", "Unidade", "cm", "txt"]], p => {
  const pares = [], out = [Lp([[0, 0], [p.L, 0], [p.L, 0.6], [0, 0.6]], { preench: "yellow!15" }, true)];
  const n = Math.round(p.L / p.div * p.sub);
  for (let i = 0; i <= n; i++) { const x = (i * p.div) / p.sub, grande = i % p.sub === 0; pares.push([[x, 0.6], [x, 0.6 - (grande ? 0.25 : 0.12)]]); if (grande) out.push(Tp([x, 0.33], "$" + numTex(x) + "$", "below", { fonte: "tiny" })); }
  out.push(Mp(pares, { esp: 0.3 }), Tp([p.L - 0.1, 0.05], p.unidade, "above left", { fonte: "tiny" }));
  return out;
});
peca("onda", "Onda senoidal", "Setas e medidas", [["lambda", "Comprimento de onda", 1, "num"], ["amp", "Amplitude", 0.3, "num"], ["cor", "Cor", "red", "txt"], ["seta", "Seta no fim", false, "bool"]], p => {
  const n = Math.max(24, Math.ceil((p.L / p.lambda) * 24));
  return [Sp(amostrar(x => [x, p.amp * Math.sin((2 * Math.PI * x) / p.lambda)], 0, p.L, n), { cor: p.cor, seta: p.seta ? "fim" : "" })];
}, { dois: true });
peca("pacote", "Pacote de onda", "Feixes", [["lambda", "Comprimento de onda", 0.3, "num"], ["sigma", "Largura", 0.7, "num"], ["amp", "Amplitude", 0.4, "num"], ["cor", "Cor", "red", "txt"], ["envelope", "Mostrar envelope", true, "bool"]], p => {
  const c = p.L / 2, n = Math.max(60, Math.ceil((p.L / p.lambda) * 20));
  const env = x => p.amp * Math.exp(-((x - c) ** 2) / (2 * p.sigma ** 2));
  const out = [Sp(amostrar(x => [x, env(x) * Math.cos((2 * Math.PI * (x - c)) / p.lambda)], 0, p.L, n), { cor: p.cor })];
  if (p.envelope) out.push(Sp(amostrar(x => [x, env(x)], 0, p.L, 40), { tr: "dashed", cor: "gray" }), Sp(amostrar(x => [x, -env(x)], 0, p.L, 40), { tr: "dashed", cor: "gray" }));
  return out;
}, { dois: true });

// ======================= CIRCUITOS (circuitikz) =======================
function bipolo(L, corpo) {
  // fios até o componente (corpo de 0,7 cm no meio) + desenho do corpo
  const a = L / 2 - 0.35, b = L / 2 + 0.35;
  return [Lp([[0, 0], [a, 0]]), Lp([[b, 0], [L, 0]]), ...corpo(a, b)];
}
function circuito(id, nome, ctk, corpo, rotPadrao) {
  peca(id, nome, "Circuitos", [["rot", "Rótulo", rotPadrao, "txt"]], p => {
    const out = bipolo(p.L, (a, b) => corpo(a, b, p));
    if (p.rot) out.push(Tp([p.L / 2, 0.3], p.rot, "above"));
    return out;
  }, { dois: true, pkg: "circuitikz", tikz: (o, A, B) => `\\draw${opts(o.st)} ${pt(A)} to[${ctk}${o.par.rot ? `, l=${o.par.rot}` : ""}] ${pt(B)};` });
}
circuito("resistor", "Resistor", "R", (a, b) => [Lp([[a, 0], ...Array.from({ length: 6 }, (_, i) => [a + ((i + 0.5) * (b - a)) / 6, i % 2 ? -0.15 : 0.15]), [b, 0]])], "$R$");
circuito("capacitor", "Capacitor", "C", (a, b) => { const m = (a + b) / 2; return [Lp([[a, 0], [m - 0.06, 0]]), Lp([[m + 0.06, 0], [b, 0]]), Lp([[m - 0.06, -0.25], [m - 0.06, 0.25]], { esp: 0.8 }), Lp([[m + 0.06, -0.25], [m + 0.06, 0.25]], { esp: 0.8 })]; }, "$C$");
circuito("indutor", "Indutor", "L", (a, b) => { const out = []; const w = (b - a) / 4; for (let i = 0; i < 4; i++) out.push(Ap([a + w * (i + 0.5), 0], w / 2, 180, 0)); return out; }, "$L$");
circuito("pilha", "Pilha / bateria", "battery1", (a, b) => { const m = (a + b) / 2; return [Lp([[a, 0], [m - 0.07, 0]]), Lp([[m + 0.07, 0], [b, 0]]), Lp([[m - 0.07, -0.3], [m - 0.07, 0.3]]), Lp([[m + 0.07, -0.15], [m + 0.07, 0.15]], { esp: 1.4 })]; }, "$\\varepsilon$");
circuito("fonteac", "Fonte alternada", "sV", (a, b) => { const m = (a + b) / 2; return [Lp([[a, 0], [m - 0.3, 0]]), Lp([[m + 0.3, 0], [b, 0]]), Cp([m, 0], 0.3), Sp(amostrar(t => [m - 0.18 + t * 0.36, 0.1 * Math.sin(t * 2 * Math.PI)], 0, 1, 16))]; }, "$V$");
circuito("lampada", "Lâmpada", "lamp", (a, b) => { const m = (a + b) / 2; return [Lp([[a, 0], [m - 0.28, 0]]), Lp([[m + 0.28, 0], [b, 0]]), Cp([m, 0], 0.28), Lp([[m - 0.2, -0.2], [m + 0.2, 0.2]]), Lp([[m - 0.2, 0.2], [m + 0.2, -0.2]])]; }, "");
circuito("amperimetro", "Amperímetro", "ammeter", (a, b) => { const m = (a + b) / 2; return [Lp([[a, 0], [m - 0.28, 0]]), Lp([[m + 0.28, 0], [b, 0]]), Cp([m, 0], 0.28), Tp([m, 0], "A", "center", { fonte: "small" })]; }, "");
circuito("voltimetro", "Voltímetro", "voltmeter", (a, b) => { const m = (a + b) / 2; return [Lp([[a, 0], [m - 0.28, 0]]), Lp([[m + 0.28, 0], [b, 0]]), Cp([m, 0], 0.28), Tp([m, 0], "V", "center", { fonte: "small" })]; }, "");
circuito("chave", "Chave (interruptor)", "nos", (a, b) => [Lp([[a, 0], [a + 0.1, 0]]), Dp([a + 0.1, 0], 0.04), Lp([[a + 0.1, 0], [b - 0.1, 0.28]]), Dp([b - 0.1, 0], 0.04), Lp([[b - 0.1, 0], [b, 0]])], "$S$");
circuito("diodo", "Diodo", "D", (a, b) => { const m = (a + b) / 2; return [Lp([[a, 0], [b, 0]]), Lp([[m - 0.18, -0.2], [m + 0.16, 0], [m - 0.18, 0.2]], { preench: "black" }, true), Lp([[m + 0.16, -0.2], [m + 0.16, 0.2]], { esp: 0.8 })]; }, "");
peca("terra", "Terra", "Circuitos", [], () => [Lp([[0, 0], [0, -0.25]]), Lp([[-0.25, -0.25], [0.25, -0.25]]), Lp([[-0.16, -0.33], [0.16, -0.33]]), Lp([[-0.07, -0.41], [0.07, -0.41]])],
  { pkg: "circuitikz", tikzSolto: o => `\\draw${opts(o.st)} ${pt(o.p)} node[ground] {};` });

// ======================= FEYNMAN =======================
function feynman(id, nome, deco, prev, rotPadrao, libs) {
  peca(id, nome, "Feynman", [["rot", "Rótulo", rotPadrao, "txt"]], p => [...prev(p.L), ...(p.rot ? [Tp([p.L / 2, 0.15], p.rot, "above")] : [])],
    { dois: true, libs, tikz: (o, A, B) => `\\draw${opts(o.st, deco)} ${pt(A)} -- ${pt(B)}${o.par.rot ? ` node[midway, above=3pt] {${o.par.rot}}` : ""};` });
}
const setaNoMeio = (L, rev) => Lp(rev ? [[L / 2 + 0.1, 0], [L / 2 - 0.08, 0]] : [[L / 2 - 0.1, 0], [L / 2 + 0.08, 0]], { seta: "fim" });
feynman("fermion", "Férmion", ["postaction={decorate}", "decoration={markings, mark=at position 0.55 with {\\arrow{Stealth}}}"], L => [Lp([[0, 0], [L, 0]]), setaNoMeio(L)], "$e^-$", ["decorations.markings"]);
feynman("antifermion", "Antiférmion", ["postaction={decorate}", "decoration={markings, mark=at position 0.45 with {\\arrow{Stealth[reversed]}}}"], L => [Lp([[0, 0], [L, 0]]), setaNoMeio(L, true)], "$e^+$", ["decorations.markings"]);
feynman("foton", "Fóton", ["decorate", "decoration={snake, amplitude=1.2mm, segment length=2.5mm}"], L => [Sp(amostrar(x => [x, 0.12 * Math.sin((2 * Math.PI * x) / 0.25)], 0, L, Math.ceil(L / 0.25) * 8))], "$\\gamma$", ["decorations.pathmorphing"]);
feynman("gluon", "Glúon", ["decorate", "decoration={coil, aspect=0.6, amplitude=1.5mm, segment length=2mm}"], L => {
  const n = Math.max(2, Math.round(L / 0.2)), pts = [];
  for (let i = 0; i <= n * 16; i++) { const t = (i / 16) * 2 * Math.PI; pts.push([(i / (n * 16)) * L + 0.09 * Math.cos(t + Math.PI) + 0.09, 0.15 * Math.sin(t)]); }
  return [Sp(pts)];
}, "$g$", ["decorations.pathmorphing"]);
feynman("escalar", "Escalar", ["dashed"], L => [Lp([[0, 0], [L, 0]], { tr: "dashed" })], "$H$", []);
peca("vertice", "Vértice", "Feynman", [["r", "Raio", 0.07, "num"]], p => [Dp([0, 0], p.r)]);

// ------------------------------------------------------------------ ajudantes de código (usados também pelo núcleo)
export function pt([x, y]) { return `(${fmt(x)},${fmt(y)})`; }
export const ESPESSURAS = [["ultra thin", 0.1], ["very thin", 0.2], ["thin", 0.4], ["semithick", 0.6], ["thick", 0.8], ["very thick", 1.2], ["ultra thick", 1.6]];
export const TRACOS = ["", "dashed", "densely dashed", "loosely dashed", "dotted", "densely dotted", "dash dot"];
export function opts(st = {}, extra = []) {
  const o = [];
  if (st.cor && st.cor !== "black") o.push(st.cor);
  if (st.esp != null && Math.abs(st.esp - 0.4) > 1e-6) {
    const nm = ESPESSURAS.find(([, v]) => Math.abs(v - st.esp) < 1e-6);
    o.push(nm ? nm[0] : `line width=${fmt(st.esp, 2)}pt`);
  }
  if (st.tr) o.push(st.tr);
  const ponta = st.ponta === "Latex" ? "{Latex}" : st.ponta === ">" ? ">" : "{Stealth}";
  if (st.seta === "fim") o.push(ponta === ">" ? "->" : "-" + ponta);
  else if (st.seta === "ini") o.push(ponta === ">" ? "<-" : ponta + "-");
  else if (st.seta === "ambos") o.push(ponta === ">" ? "<->" : ponta + "-" + ponta);
  if (st.preench) o.push("fill=" + st.preench);
  if (st.opac != null && st.opac < 1) o.push((st.preench ? "fill opacity=" : "opacity=") + fmt(st.opac, 2));
  if (st.extra) o.push(...st.extra);
  o.push(...extra);
  return o.length ? "[" + o.join(", ") + "]" : "";
}

// ------------------------------------------------------------------ montagens prontas (várias peças de uma vez)
export const MONTAGENS = {
  "4f": { nome: "Sistema 4f com filtro espacial", objs: () => {
    const f = 1.8, ray = { cor: "red", esp: 0.8 };
    return [
      peca_("laser", [-1.2, 0]), seg([-1.2, 0], [0, 0], ray), peca_("slm", [0.2, 0], 0, { rot: "SLM" }),
      seg([0, 0], [f, 0], ray), peca_("lente", [f, 0], 0, { rot: "$L_1$" }), seg([f, 0], [2 * f, 0], ray),
      peca_("iris", [2 * f, 0], 0, { rot: "filtro", ab: 0.3 }), seg([2 * f, 0], [3 * f, 0], ray), peca_("lente", [3 * f, 0], 0, { rot: "$L_2$" }),
      seg([3 * f, 0], [4 * f, 0], ray), peca_("camera", [4 * f, 0], 0, { rot: "CCD" }),
      peca2("cota", [0, -1.2], [f, -1.2], { rot: "$f$" }), peca2("cota", [f, -1.2], [2 * f, -1.2], { rot: "$f$" }),
      peca2("cota", [2 * f, -1.2], [3 * f, -1.2], { rot: "$f$" }), peca2("cota", [3 * f, -1.2], [4 * f, -1.2], { rot: "$f$" }),
    ];
  } },
  michelson: { nome: "Interferômetro de Michelson", objs: () => {
    const ray = { cor: "red", esp: 0.8 };
    return [
      peca_("laser", [-2, 0]), seg([-2, 0], [0, 0], ray), peca_("divisor", [0, 0], 0, { rot: "BS" }),
      seg([0, 0], [2.2, 0], ray), peca_("espelho", [2.2, 0], 0, { rot: "$E_1$" }),
      seg([0, 0], [0, 2.2], ray), peca_("espelho", [0, 2.2], 90, { rot: "$E_2$" }),
      seg([0, 0], [0, -1.8], ray), peca_("camera", [0, -1.8], -90, { rot: "tela" }),
    ];
  } },
  machzehnder: { nome: "Interferômetro de Mach–Zehnder", objs: () => {
    const ray = { cor: "red", esp: 0.8 };
    return [
      peca_("laser", [-1.8, 0]), seg([-1.8, 0], [0, 0], ray), peca_("divisor", [0, 0], 0, { rot: "$BS_1$" }),
      seg([0, 0], [3, 0], ray), peca_("espelho", [3, 0], 45, { rot: "$E_2$" }), seg([0, 0], [0, 2], ray), peca_("espelho", [0, 2], 45, { rot: "$E_1$" }),
      seg([0, 2], [3, 2], ray), seg([3, 0], [3, 2], ray), peca_("divisor", [3, 2], 0, { rot: "$BS_2$" }),
      seg([3, 2], [4.4, 2], ray), peca_("detector", [4.4, 2], 0, { rot: "$D_1$" }), seg([3, 2], [3, 3.4], ray), peca_("detector", [3, 3.4], 90, { rot: "$D_2$" }),
    ];
  } },
  pinca: { nome: "Pinça óptica holográfica (SLM + 4f)", objs: () => {
    const ray = { cor: "red", esp: 0.8 };
    return [
      peca_("laser", [-1.2, 0], 0, { rot: "Laser 1064 nm" }), seg([-1.2, 0], [0.3, 0], ray), peca_("lente", [0.3, 0], 0, { rot: "", h: 0.8, e: 0.2 }),
      seg([0.3, 0], [1.3, 0], ray), peca_("lente", [1.3, 0], 0, { rot: "expansor" }), seg([1.3, 0], [2.6, 0], ray),
      peca_("slm", [2.85, 0], 0, { rot: "SLM" }), seg([2.6, 0], [2.6, 0], ray),
      seg([2.6, 0], [2.6, -0.001], ray),
      peca_("espelho", [2.6, 1.6], -45, { rot: "" }), seg([2.6, 0], [2.6, 1.6], ray),
      seg([2.6, 1.6], [4.2, 1.6], ray), peca_("lente", [4.2, 1.6], 0, { rot: "$L_1$" }), seg([4.2, 1.6], [6.2, 1.6], ray), peca_("lente", [6.2, 1.6], 0, { rot: "$L_2$" }),
      seg([6.2, 1.6], [7.4, 1.6], ray), peca_("espelho", [7.4, 1.6], 45, { rot: "dicroico" }), seg([7.4, 1.6], [7.4, 2.8], ray),
      peca_("objetiva", [7.4, 3.9], 90, { rot: "Obj." }), peca_("laminula", [7.4, 4.05], 0, { rot: "amostra" }),
    ];
  } },
};
function peca_(tipo, p, ang = 0, par = {}) { return { t: "peca", tipo, p, ang, esc: 1, par: { ...parPadrao(tipo), ...par }, st: {} }; }
function peca2(tipo, a, b, par = {}) { return { t: "peca", tipo, a, b, par: { ...parPadrao(tipo), ...par }, st: {} }; }
function seg(a, b, st) { return { t: "seg", a, b, st: { ...st } }; }

// valida uma expressão de parâmetro de peça (para o formulário)
export function numeroPar(v) { const n = Number(String(v).replace(",", ".")); if (isFinite(n)) return n; try { return compilar(String(v), [])({}); } catch { return NaN; } }
void besselJ;
