// TiTikz — peças de polímeros conjugados, orbitais e spintrônica/orbitrônica.
import { fmt } from "./tikz-mat.js";
import { peca, Lp, Mp, Cp, Ap, Sp, Tp, Dp, pol, amostrar, superficie } from "./tikz-pecas.js";

const P1 = "Polímeros e orbitais", P2 = "Spintrônica e orbitrônica";

// ------------------------------------------------------------------ lóbulo de orbital (gota), com código TikZ exato
function lobo(c, L, fi, larg = 1, st = {}) {
  const cf = Math.cos((fi * Math.PI) / 180), sf = Math.sin((fi * Math.PI) / 180);
  const pts = amostrar(t => {
    const r = (t * Math.PI) / 180, u = L * Math.cos(r) ** 3, v = larg * L * Math.cos(r) ** 2 * Math.sin(r);
    return [c[0] + u * cf - v * sf, c[1] + u * sf + v * cf];
  }, -90, 90, 40);
  const a = fmt(L, 3), b = fmt(larg * L, 3), C = fmt(cf, 4), S = fmt(sf, 4);
  const tk = `plot[domain=-90:90, samples=50, smooth, variable=\\t] ({${fmt(c[0])}+${a}*pow(cos(\\t),3)*${C}-${b}*pow(cos(\\t),2)*sin(\\t)*${S}}, {${fmt(c[1])}+${a}*pow(cos(\\t),3)*${S}+${b}*pow(cos(\\t),2)*sin(\\t)*${C}}) -- cycle`;
  return Lp(pts, st, true, tk);
}
const FASE_A = "blue!35", FASE_B = "red!35";
const nucleo = (c = [0, 0]) => Dp(c, 0.05);

// ======================= ORBITAIS =======================
peca("orb-s", "Orbital s", P1, [["R", "Raio", 0.5, "num"], ["preench", "Cor", "blue!25", "txt"], ["rot", "Rótulo", "$s$", "txt"]], p => [
  Cp([0, 0], p.R, { preench: p.preench, opac: 0.8 }), nucleo(), Tp([0, -p.R - 0.05], p.rot, "below"),
]);
peca("orb-p", "Orbital p", P1, [["L", "Tamanho do lóbulo", 1, "num"], ["dir", "Direção (graus)", 90, "num"], ["fase", "Cores de fase (+/−)", true, "bool"], ["rot", "Rótulo", "$p_z$", "txt"]], p => [
  lobo([0, 0], p.L, p.dir, 1, { preench: FASE_A, opac: 0.85 }), lobo([0, 0], p.L, p.dir + 180, 1, { preench: p.fase ? FASE_B : FASE_A, opac: 0.85 }),
  nucleo(), Tp(pol(p.L * 0.95, p.dir + 25), p.rot, "right"),
]);
peca("orb-d", "Orbital d", P1, [["tipo", "Tipo", "dxy", "sel:dxy|dx²−y²|dz²"], ["L", "Tamanho do lóbulo", 0.9, "num"], ["rot", "Rótulo (vazio = automático)", "", "txt"]], p => {
  const out = [];
  if (p.tipo === "dz²") {
    out.push(lobo([0, 0], p.L, 90, 0.8, { preench: FASE_A, opac: 0.85 }), lobo([0, 0], p.L, 270, 0.8, { preench: FASE_A, opac: 0.85 }));
    out.push({ k: "E", c: [0, 0], rx: p.L * 0.45, ry: p.L * 0.14, st: { preench: FASE_B, opac: 0.85 } });
  } else {
    const base = p.tipo === "dxy" ? 45 : 0;
    for (let i = 0; i < 4; i++) out.push(lobo([0, 0], p.L, base + 90 * i, 0.75, { preench: i % 2 ? FASE_B : FASE_A, opac: 0.85 }));
  }
  out.push(nucleo(), Lp([[-p.L * 1.15, 0], [p.L * 1.15, 0]], { cor: "gray", esp: 0.3, seta: "fim" }), Lp([[0, -p.L * 1.15], [0, p.L * 1.15]], { cor: "gray", esp: 0.3, seta: "fim" }));
  const auto = { dxy: "$d_{xy}$", "dx²−y²": "$d_{x^2-y^2}$", "dz²": "$d_{z^2}$" }[p.tipo];
  out.push(Tp([p.L * 1.15, 0], p.tipo === "dz²" ? "$x$" : "$x$", "right", { fonte: "small" }), Tp([0, p.L * 1.15], p.tipo === "dz²" ? "$z$" : "$y$", "above", { fonte: "small" }), Tp([p.L * 0.8, -p.L * 0.8], p.rot || auto, "below right"));
  return out;
});
peca("hibrido", "Orbitais híbridos (sp, sp², sp³)", P1, [["tipo", "Hibridização", "sp2", "sel:sp|sp2|sp3"], ["L", "Tamanho", 1, "num"], ["pz", "Mostrar orbitais p não hibridizados", true, "bool"], ["rot", "Rótulo (vazio = automático)", "", "txt"]], p => {
  // direções 3D projetadas (perspectiva simples: eixo de profundidade achatado)
  const proj = ([x, y, z]) => [x + 0.45 * z * -0.6, y + 0.45 * z * -0.45];
  const dirs = {
    sp: [[1, 0, 0], [-1, 0, 0]],
    sp2: [0, 120, 240].map(a => [Math.cos((a * Math.PI) / 180), 0, Math.sin((a * Math.PI) / 180)]),
    sp3: [[0, 1, 0], ...[0, 120, 240].map(a => [0.943 * Math.cos((a * Math.PI) / 180), -1 / 3, 0.943 * Math.sin((a * Math.PI) / 180)])],
  }[p.tipo];
  const pDirs = { sp: [[0, 1, 0], [0, 0, 1]], sp2: [[0, 1, 0]], sp3: [] }[p.tipo];
  const out = [];
  const desenha = (d, st, tam, larg) => { const q = proj(d), l = Math.hypot(...q), a = (Math.atan2(q[1], q[0]) * 180) / Math.PI; return lobo([0, 0], tam * Math.max(0.5, l), a, larg, st); };
  if (p.pz) for (const d of pDirs) { const st = { preench: "gray!20", opac: 0.6, tr: "densely dashed" }; out.push(desenha(d, st, p.L * 0.75, 0.75), desenha(d.map(v => -v), st, p.L * 0.75, 0.75)); }
  // lóbulos de trás primeiro (profundidade z > 0 fica atrás)
  const ordem = dirs.map((d, i) => [d, i]).sort((u, v) => u[0][2] - v[0][2]);
  for (const [d] of ordem) out.push(desenha(d.map(v => -v), { preench: FASE_B, opac: 0.85 }, p.L * 0.3, 0.9), desenha(d, { preench: FASE_A, opac: 0.85 }, p.L, 0.7));
  out.push(nucleo());
  const auto = { sp: "$sp$ (180°)", sp2: "$sp^2$ (120°)", sp3: "$sp^3$ (109{,}5°)" }[p.tipo];
  out.push(Tp([0, -p.L - 0.1], p.rot || auto, "below"));
  return out;
});
peca("lig-sigma", "Ligação σ", P1, [["d", "Distância entre núcleos", 1.4, "num"], ["rot", "Rótulo", "$\\sigma$", "txt"]], p => [
  lobo([0, 0], p.d * 0.75, 0, 0.7, { preench: FASE_A, opac: 0.7 }), lobo([p.d, 0], p.d * 0.75, 180, 0.7, { preench: FASE_A, opac: 0.7 }),
  lobo([0, 0], p.d * 0.22, 180, 0.9, { preench: FASE_B, opac: 0.7 }), lobo([p.d, 0], p.d * 0.22, 0, 0.9, { preench: FASE_B, opac: 0.7 }),
  nucleo([0, 0]), nucleo([p.d, 0]), Tp([p.d / 2, -0.45], p.rot, "below"),
]);
peca("lig-pi", "Ligação π (orbitais p lado a lado)", P1, [["d", "Distância entre núcleos", 1.1, "num"], ["L", "Tamanho do lóbulo", 0.9, "num"], ["rot", "Rótulo", "$\\pi$", "txt"]], p => [
  { k: "E", c: [p.d / 2, p.L * 0.55], rx: p.d / 2 + 0.2, ry: p.L * 0.35, st: { preench: "blue!12", tr: "dashed", cor: "blue!60!black" } },
  { k: "E", c: [p.d / 2, -p.L * 0.55], rx: p.d / 2 + 0.2, ry: p.L * 0.35, st: { preench: "red!12", tr: "dashed", cor: "red!60!black" } },
  lobo([0, 0], p.L, 90, 0.8, { preench: FASE_A, opac: 0.8 }), lobo([0, 0], p.L, 270, 0.8, { preench: FASE_B, opac: 0.8 }),
  lobo([p.d, 0], p.L, 90, 0.8, { preench: FASE_A, opac: 0.8 }), lobo([p.d, 0], p.L, 270, 0.8, { preench: FASE_B, opac: 0.8 }),
  Lp([[0, 0], [p.d, 0]], { esp: 0.8 }), nucleo([0, 0]), nucleo([p.d, 0]), Tp([p.d + 0.35, p.L * 0.55], p.rot, "right"),
]);
peca("etileno", "Etileno: ligação σ + π", P1, [["d", "C=C", 1.2, "num"], ["L", "Lóbulo p", 0.85, "num"]], p => {
  const H = [[-0.7, 0.55], [-0.7, -0.55], [p.d + 0.7, 0.55], [p.d + 0.7, -0.55]];
  return [
    lobo([0, 0], p.L, 90, 0.75, { preench: FASE_A, opac: 0.7 }), lobo([0, 0], p.L, 270, 0.75, { preench: FASE_B, opac: 0.7 }),
    lobo([p.d, 0], p.L, 90, 0.75, { preench: FASE_A, opac: 0.7 }), lobo([p.d, 0], p.L, 270, 0.75, { preench: FASE_B, opac: 0.7 }),
    Lp([[0, 0], [p.d, 0]], { esp: 1.2 }), Lp([[0, 0], H[0]]), Lp([[0, 0], H[1]]), Lp([[p.d, 0], H[2]]), Lp([[p.d, 0], H[3]]),
    Tp([0, 0], "C", "below left", { fonte: "small" }), Tp([p.d, 0], "C", "below right", { fonte: "small" }),
    ...H.map(h => Tp(h, "H", h[0] < 0 ? "left" : "right", { fonte: "small" })),
    Tp([p.d / 2, 0], "$\\sigma$", "below", { fonte: "small" }), Tp([p.d / 2, p.L * 0.75], "$\\pi$", "center"),
  ];
});
peca("benzeno-pi", "Benzeno: nuvem π", P1, [["R", "Raio do anel", 0.8, "num"]], p => {
  const v = Array.from({ length: 6 }, (_, i) => pol(p.R, 90 + 60 * i));
  return [
    { k: "E", c: [0, 0.25], rx: p.R * 1.15, ry: p.R * 0.45, st: { preench: "blue!12", tr: "dashed", cor: "blue!60!black" } },
    Lp(v, { esp: 0.8 }, true), Cp([0, 0], p.R * 0.6), ...v.map(q => Dp(q, 0.045)),
    { k: "E", c: [0, -0.25], rx: p.R * 1.15, ry: p.R * 0.45, st: { tr: "dashed", cor: "red!60!black" } },
    Tp([p.R * 1.2, 0.5], "$\\pi$", "right"),
  ];
});
function hexagono(c, R, a0 = 0) { return Array.from({ length: 6 }, (_, i) => pol(R, a0 + 60 * i, c)); }
function duplaInterna(a, b, centro, d = 0.1, encurta = 0.18) {
  const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], dx = centro[0] - m[0], dy = centro[1] - m[1], n = Math.hypot(dx, dy) || 1;
  const o = [(dx / n) * d, (dy / n) * d], ab = [b[0] - a[0], b[1] - a[1]];
  return Lp([[a[0] + o[0] + ab[0] * encurta, a[1] + o[1] + ab[1] * encurta], [b[0] + o[0] - ab[0] * encurta, b[1] + o[1] - ab[1] * encurta]]);
}
function duplaLado(a, b, lado = 1, d = 0.09) {
  const ab = [b[0] - a[0], b[1] - a[1]], n = Math.hypot(...ab), o = [(-ab[1] / n) * d * lado, (ab[0] / n) * d * lado];
  return Lp([[a[0] + o[0] + ab[0] * 0.12, a[1] + o[1] + ab[1] * 0.12], [b[0] + o[0] - ab[0] * 0.12, b[1] + o[1] - ab[1] * 0.12]]);
}
function colchetes(x0, x1, h, n) {
  const out = [Lp([[x0 + 0.1, h], [x0, h], [x0, -h], [x0 + 0.1, -h]], { esp: 0.6 }), Lp([[x1 - 0.1, h], [x1, h], [x1, -h], [x1 - 0.1, -h]], { esp: 0.6 })];
  if (n) out.push(Tp([x1, -h], "$" + n + "$", "below right"));
  return out;
}
peca("poliacetileno", "Poliacetileno (cadeia)", P1, [["n", "Segmentos", 8, "num"], ["l", "Comprimento da ligação", 0.6, "num"], ["colchete", "Unidade repetitiva [ ]ₙ", false, "bool"]], p => {
  const n = Math.max(2, Math.round(p.n)), dx = p.l * Math.cos(Math.PI / 6), dy = p.l * 0.5;
  const pts = Array.from({ length: n + 1 }, (_, i) => [i * dx, i % 2 ? dy : 0]);
  const out = [Lp(pts)];
  for (let i = 0; i < n; i += 2) out.push(duplaLado(pts[i], pts[i + 1], i % 2 ? 1 : -1));
  if (p.colchete) out.push(...colchetes(dx * 0.5, dx * 2.5, 0.55, "n"));
  return out;
});
peca("ppv", "PPV / MEH-PPV (unidade repetitiva)", P1, [["tipo", "Polímero", "MEH-PPV", "sel:PPV|MEH-PPV"], ["R", "Raio do anel", 0.5, "num"], ["n", "Índice", "n", "txt"]], p => {
  const R = p.R, v = hexagono([0, 0], R, 0), c1 = [R + 0.42, 0.25], c2 = [R + 0.84, 0], fim = [R + 1.26, 0.25];
  const out = [Lp(v, {}, true), duplaInterna(v[0], v[1], [0, 0]), duplaInterna(v[2], v[3], [0, 0]), duplaInterna(v[4], v[5], [0, 0])];
  out.push(Lp([[-R - 0.42, 0.25], v[3]]), Lp([v[0], c1, c2, fim]), duplaLado(c1, c2, -1));
  if (p.tipo === "MEH-PPV") {
    const a = v[2], b = pol(0.45, 120, v[2]), d = v[5], e = pol(0.45, 300, v[5]);
    out.push(Lp([a, b]), Tp(b, "OCH$_3$", "above", { fonte: "small" }), Lp([d, e]), Tp(e, "O-EH", "below", { fonte: "small" }));
  }
  out.push(...colchetes(-R - 0.3, R + 1.15, 1.05, p.n));
  return out;
});
peca("politiofeno", "Politiofeno / P3HT (unidade repetitiva)", P1, [["R", "Raio do anel", 0.45, "num"], ["hexil", "Cadeia hexil (P3HT)", true, "bool"], ["n", "Índice", "n", "txt"]], p => {
  const v = [270, 342, 54, 126, 198].map(a => pol(p.R, a)), c = [0, 0];
  const out = [Lp(v, {}, true), duplaInterna(v[1], v[2], c), duplaInterna(v[3], v[4], c), Tp(v[0], "S", "below", { fonte: "small" })];
  const e = pol(0.5, 198 - 30, v[4]), d = pol(0.5, 342 + 30, v[1]);
  out.push(Lp([v[4], [e[0], e[1] - 0.2]]), Lp([v[1], [d[0], d[1] - 0.2]]));
  if (p.hexil) { const h = pol(0.45, 70, v[2]); out.push(Lp([v[2], h]), Tp(h, "C$_6$H$_{13}$", "above", { fonte: "small" })); }
  out.push(...colchetes(e[0] - 0.05, d[0] + 0.05, 0.95, p.n));
  return out;
});
peca("niveis", "Níveis HOMO / LUMO", P1, [["Eg", "Gap (altura)", 1.8, "num"], ["L", "Largura", 1.4, "num"], ["eletrons", "Elétrons no HOMO", true, "bool"], ["rot", "Rótulo do gap", "$E_g$", "txt"]], p => {
  const out = [Lp([[0, 0], [p.L, 0]], { esp: 1.2, cor: "blue!70!black" }), Lp([[0, p.Eg], [p.L, p.Eg]], { esp: 1.2, cor: "red!70!black" }),
    Tp([p.L, 0], "HOMO", "right", { fonte: "small" }), Tp([p.L, p.Eg], "LUMO", "right", { fonte: "small" }),
    Lp([[-0.25, 0], [-0.25, p.Eg]], { seta: "ambos" }), Tp([-0.25, p.Eg / 2], p.rot, "left")];
  if (p.eletrons) out.push(Lp([[p.L / 2 - 0.12, -0.18], [p.L / 2 - 0.12, 0.18]], { seta: "fim", esp: 0.6 }), Lp([[p.L / 2 + 0.12, 0.18], [p.L / 2 + 0.12, -0.18]], { seta: "fim", esp: 0.6 }));
  return out;
});
peca("jablonski", "Diagrama de Jablonski", P1, [["S1", "Energia de S₁", 2.4, "num"], ["T1", "Energia de T₁", 1.7, "num"], ["fosfor", "Mostrar fosforescência", true, "bool"]], p => {
  const out = [], vib = (x0, x1, y) => { out.push(Lp([[x0, y], [x1, y]], { esp: 1.2 })); for (let k = 1; k <= 3; k++) out.push(Lp([[x0, y + k * 0.15], [x1, y + k * 0.15]], { esp: 0.3, cor: "gray" })); };
  vib(0, 2.2, 0); vib(0, 2.2, p.S1); vib(2.8, 4, p.T1);
  out.push(Tp([0, 0], "$S_0$", "left"), Tp([0, p.S1], "$S_1$", "left"), Tp([4, p.T1], "$T_1$", "right"));
  out.push(Lp([[0.3, 0], [0.3, p.S1 + 0.45]], { seta: "fim", cor: "blue", esp: 0.8 }), Tp([0.3, p.S1 * 0.4], "abs.", "right", { cor: "blue", fonte: "small" }));
  out.push(Sp(amostrar(t => [0.55 + 0.06 * Math.sin(t * 20), p.S1 + 0.45 - t * 0.45], 0, 1, 30), { cor: "gray", seta: "fim" }), Tp([0.6, p.S1 + 0.25], "CI", "right", { fonte: "tiny", cor: "gray" }));
  out.push(Lp([[1.3, p.S1], [1.3, 0]], { seta: "fim", cor: "green!50!black", esp: 0.8 }), Tp([1.3, p.S1 * 0.4], "fluor.", "right", { cor: "green!50!black", fonte: "small" }));
  out.push(Sp(amostrar(t => [1.9 + t * 1.3, p.S1 - t * (p.S1 - p.T1) + 0.05 * Math.sin(t * 25)], 0, 1, 40), { cor: "violet", seta: "fim" }), Tp([2.55, (p.S1 + p.T1) / 2 + 0.1], "CIS", "above", { cor: "violet", fonte: "small" }));
  if (p.fosfor) out.push(Lp([[3.4, p.T1], [3.4, 0.05]], { seta: "fim", cor: "red", esp: 0.8 }), Tp([3.4, p.T1 / 2], "fosf.", "right", { cor: "red", fonte: "small" }), Lp([[2.8, 0], [4, 0]], { esp: 1.2 }));
  return out;
});
peca("exciton", "Éxciton (par elétron–buraco)", P1, [["d", "Separação", 1.2, "num"], ["rot", "Rótulo", "éxciton", "txt"]], p => [
  { k: "E", c: [p.d / 2, 0], rx: p.d / 2 + 0.45, ry: 0.45, st: { tr: "dashed", cor: "gray" } },
  Cp([0, 0], 0.17, { preench: "blue!60" }), Tp([0, 0], "$-$", "center", { cor: "white" }),
  Cp([p.d, 0], 0.17, { preench: "white" }), Tp([p.d, 0], "$+$", "center"),
  Lp([[0.2, 0], [p.d - 0.2, 0]], { seta: "ambos", tr: "densely dotted" }), Tp([p.d / 2, 0.45], p.rot, "above", { fonte: "small" }),
]);
peca("polaron", "Pólaron (níveis no gap)", P1, [["L", "Largura", 2, "num"], ["H", "Altura do gap", 2.4, "num"], ["tipo", "Tipo", "positivo", "sel:positivo|negativo|bipólaron"]], p => {
  const out = [Lp([[0, 0], [p.L, 0], [p.L, -0.5], [0, -0.5]], { preench: "red!12" }, true), Lp([[0, p.H], [p.L, p.H], [p.L, p.H + 0.5], [0, p.H + 0.5]], { preench: "blue!12" }, true),
    Tp([p.L, -0.25], "BV", "right", { fonte: "small" }), Tp([p.L, p.H + 0.25], "BC", "right", { fonte: "small" })];
  const y1 = p.H * 0.3, y2 = p.H * 0.7, m = p.L / 2;
  out.push(Lp([[m - 0.4, y1], [m + 0.4, y1]], { esp: 0.8 }), Lp([[m - 0.4, y2], [m + 0.4, y2]], { esp: 0.8 }), Tp([m + 0.4, y1], "$P_1$", "right", { fonte: "small" }), Tp([m + 0.4, y2], "$P_2$", "right", { fonte: "small" }));
  const up = (x, y) => Lp([[x, y - 0.15], [x, y + 0.15]], { seta: "fim", esp: 0.6 }), dn = (x, y) => Lp([[x, y + 0.15], [x, y - 0.15]], { seta: "fim", esp: 0.6 });
  if (p.tipo === "positivo") out.push(up(m, y1));
  if (p.tipo === "negativo") out.push(up(m - 0.08, y1), dn(m + 0.08, y1), up(m, y2));
  out.push(Tp([m, p.H + 0.6], { positivo: "pólaron positivo (P$^+$)", negativo: "pólaron negativo (P$^-$)", "bipólaron": "bipólaron (BP$^{2+}$)" }[p.tipo], "above", { fonte: "small" }));
  return out;
});
peca("bandas", "Bandas de um semicondutor", P1, [["L", "Largura", 2.6, "num"], ["Eg", "Gap", 1.6, "num"], ["EF", "Posição de E_F (0–1 no gap)", 0.5, "num"]], p => [
  Lp([[0, 0], [p.L, 0], [p.L, -0.7], [0, -0.7]], { preench: "red!12" }, true), Lp([[0, p.Eg], [p.L, p.Eg], [p.L, p.Eg + 0.7], [0, p.Eg + 0.7]], { preench: "blue!12" }, true),
  Tp([p.L / 2, -0.35], "banda de valência", "center", { fonte: "small" }), Tp([p.L / 2, p.Eg + 0.35], "banda de condução", "center", { fonte: "small" }),
  Lp([[0, p.Eg * p.EF], [p.L, p.Eg * p.EF]], { tr: "dashed" }), Tp([p.L, p.Eg * p.EF], "$E_F$", "right"),
  Lp([[-0.25, 0], [-0.25, p.Eg]], { seta: "ambos" }), Tp([-0.25, p.Eg / 2], "$E_g$", "left"),
]);
peca("mo-diagrama", "Diagrama de orbitais moleculares", P1, [["sep", "Separação ligante/antiligante", 1.4, "num"], ["rotA", "Orbital atômico", "$p_z$", "txt"], ["lig", "Ligante", "$\\pi$", "txt"], ["anti", "Antiligante", "$\\pi^*$", "txt"]], p => {
  const yA = 0, yL = -p.sep / 2, yAn = p.sep / 2;
  const up = (x, y) => Lp([[x, y - 0.13], [x, y + 0.13]], { seta: "fim", esp: 0.6 }), dn = (x, y) => Lp([[x, y + 0.13], [x, y - 0.13]], { seta: "fim", esp: 0.6 });
  return [Lp([[0, yA], [0.7, yA]], { esp: 1.2 }), Lp([[2.3, yA], [3, yA]], { esp: 1.2 }), Lp([[1.15, yL], [1.85, yL]], { esp: 1.2 }), Lp([[1.15, yAn], [1.85, yAn]], { esp: 1.2 }),
    Lp([[0.7, yA], [1.15, yL]], { tr: "dashed", esp: 0.3 }), Lp([[0.7, yA], [1.15, yAn]], { tr: "dashed", esp: 0.3 }), Lp([[2.3, yA], [1.85, yL]], { tr: "dashed", esp: 0.3 }), Lp([[2.3, yA], [1.85, yAn]], { tr: "dashed", esp: 0.3 }),
    up(0.35, yA), up(2.65, yA), up(1.42, yL), dn(1.58, yL),
    Tp([0.35, yA], p.rotA, "below"), Tp([2.65, yA], p.rotA, "below"), Tp([1.5, yL], p.lig, "below"), Tp([1.5, yAn], p.anti, "above"),
    Lp([[-0.4, yL - 0.3], [-0.4, yAn + 0.4]], { seta: "fim" }), Tp([-0.4, yAn + 0.4], "$E$", "above")];
});
peca("unidade", "Unidade repetitiva genérica [ ]ₙ", P1, [["txt", "Texto da unidade", "$-$CH$_2-$CH$_2-$", "txt"], ["L", "Largura", 2, "num"], ["n", "Índice", "n", "txt"]], p => [
  ...colchetes(0, p.L, 0.3, p.n), Tp([p.L / 2, 0], p.txt, "center"),
]);

// ======================= SPINTRÔNICA E ORBITRÔNICA =======================
const simboloSaindo = (c, r, st = {}) => [Cp(c, r, st), Dp(c, r * 0.3, { cor: st.cor })];
const simboloEntrando = (c, r, st = {}) => { const d = r * 0.7; return [Cp(c, r, st), Lp([[c[0] - d, c[1] - d], [c[0] + d, c[1] + d]], st), Lp([[c[0] - d, c[1] + d], [c[0] + d, c[1] - d]], st)]; };
peca("spin", "Spin (elétron com seta)", P2, [["sentido", "Sentido", "para cima", "sel:para cima|para baixo|saindo da tela|entrando na tela"], ["L", "Tamanho", 0.9, "num"], ["cor", "Cor", "blue!70!black", "txt"], ["rot", "Rótulo", "", "txt"]], p => {
  if (p.sentido === "saindo da tela") return [...simboloSaindo([0, 0], p.L * 0.2, { cor: p.cor, esp: 0.8 }), Tp([p.L * 0.2, 0], p.rot, "right")];
  if (p.sentido === "entrando na tela") return [...simboloEntrando([0, 0], p.L * 0.2, { cor: p.cor, esp: 0.8 }), Tp([p.L * 0.2, 0], p.rot, "right")];
  const s = p.sentido === "para cima" ? 1 : -1;
  return [Cp([0, 0], p.L * 0.2, { preench: p.cor.split("!")[0] + "!20", cor: p.cor }), Lp([[0, -s * p.L / 2], [0, s * p.L / 2]], { seta: "fim", esp: 1.2, cor: p.cor }), Tp([p.L * 0.2, 0], p.rot, "right")];
});
peca("simbolo-campo", "Vetor saindo ⊙ / entrando ⊗", P2, [["tipo", "Tipo", "saindo", "sel:saindo|entrando"], ["R", "Raio", 0.16, "num"], ["rot", "Rótulo", "", "txt"]], p => [
  ...(p.tipo === "saindo" ? simboloSaindo([0, 0], p.R, { esp: 0.6 }) : simboloEntrando([0, 0], p.R, { esp: 0.6 })), Tp([p.R, 0], p.rot, "right"),
]);
peca("precessao", "Precessão do spin / magnetização", P2, [["L", "Comprimento de M", 1.5, "num"], ["ang", "Ângulo do cone", 30, "num"], ["amortecimento", "Espiral de amortecimento", false, "bool"], ["rotM", "Rótulo do vetor", "$\\vec M$", "txt"], ["rotB", "Rótulo do campo", "$\\vec B$", "txt"]], p => {
  const th = (p.ang * Math.PI) / 180, h = p.L * Math.cos(th), a = p.L * Math.sin(th), ry = a * 0.32;
  const ponto = fi => [a * Math.cos(fi), h + ry * Math.sin(fi)];
  const tip = ponto(-0.45);
  const out = [Lp([[0, 0], [0, p.L * 1.35]], { seta: "fim", esp: 0.8, cor: "gray" }), Tp([0, p.L * 1.35], p.rotB, "above"),
    Sp(amostrar(fi => ponto(fi), -Math.PI, 0, 30), { tr: "densely dashed", cor: "gray" }), Sp(amostrar(fi => ponto(fi), 0, Math.PI, 30), { tr: "densely dashed", cor: "gray" }),
    Lp([[0, 0], ponto(0)], { tr: "dotted", cor: "gray" }), Lp([[0, 0], ponto(Math.PI)], { tr: "dotted", cor: "gray" }),
    Sp(amostrar(fi => ponto(fi), 0.3, 1.6, 16), { seta: "fim", cor: "red!70!black", esp: 0.8 }),
    Lp([[0, 0], tip], { seta: "fim", esp: 1.2, cor: "blue!70!black" }), Tp(tip, p.rotM, "right", { cor: "blue!70!black" }),
    Ap([0, 0], 0.5, 90 - p.ang * 0.9, 90), Tp(pol(0.68, 90 - p.ang / 2), "$\\theta$", "center", { fonte: "small" })];
  if (p.amortecimento) out.push(Sp(amostrar(t => { const k = 1 - t * 0.85; return [a * k * Math.cos(t * 14), h + (p.L - h) * t * 0.9 + ry * k * Math.sin(t * 14)]; }, 0, 1, 120), { cor: "orange!80!black", esp: 0.5 }));
  return out;
});
peca("hall", "Efeito Hall de spin / orbital", P2, [["tipo", "Tipo", "spin", "sel:spin|orbital"], ["L", "Comprimento", 4, "num"], ["H", "Largura", 1.6, "num"], ["preench", "Cor do material", "gray!15", "txt"]], p => {
  const out = [Lp([[0, 0], [p.L, 0], [p.L, p.H], [0, p.H]], { preench: p.preench }, true),
    Lp([[0.3, p.H / 2], [p.L - 0.3, p.H / 2]], { seta: "fim", esp: 1.2 }), Tp([p.L / 2, p.H / 2], "$J_c$", "above")];
  const n = Math.max(3, Math.floor(p.L / 0.55));
  for (let i = 0; i < n; i++) {
    const x = (p.L * (i + 0.5)) / n;
    if (p.tipo === "spin") { out.push(...simboloSaindo([x, p.H - 0.22], 0.12, { cor: "red!70!black", esp: 0.5 }), ...simboloEntrando([x, 0.22], 0.12, { cor: "blue!70!black", esp: 0.5 })); }
    else { out.push(Ap([x, p.H - 0.22], 0.13, -60, 240, { seta: "fim", cor: "red!70!black", esp: 0.5 }), Ap([x, 0.22], 0.13, 240, -60, { seta: "fim", cor: "blue!70!black", esp: 0.5 })); }
  }
  const nome = p.tipo === "spin" ? "J_s" : "J_L";
  out.push(Lp([[p.L + 0.35, p.H * 0.2], [p.L + 0.35, p.H * 0.8]], { seta: "fim", esp: 0.8, cor: "violet" }), Tp([p.L + 0.35, p.H / 2], `$${nome}$`, "right", { cor: "violet" }));
  out.push(Tp([p.L / 2, p.H], p.tipo === "spin" ? "efeito Hall de spin" : "efeito Hall orbital", "above", { fonte: "small" }));
  return out;
});
peca("camadas", "Heteroestrutura em camadas (FM/NM)", P2, [["L", "Largura", 3, "num"], ["camadas", "Camadas de baixo p/ cima (nome:cor:espessura;…)", "Substrato:gray!15:0.45; FM (Co):blue!25:0.35; NM (Pt):orange!30:0.3", "txt"], ["mag", "Seta de magnetização no FM", "para a direita", "sel:para a direita|para a esquerda|para cima|saindo|entrando|nenhuma"]], p => {
  const out = [];
  let y = 0;
  for (const parte of String(p.camadas).split(";")) {
    const [nome, cor = "gray!20", e = "0.35"] = parte.split(":").map(s => s.trim());
    if (!nome) continue;
    const h = Number(e) || 0.35;
    out.push(Lp([[0, y], [p.L, y], [p.L, y + h], [0, y + h]], { preench: cor }, true), Tp([p.L, y + h / 2], nome, "right", { fonte: "small" }));
    if (/FM|Co|Fe|Ni|Py|CoFeB|YIG/.test(nome) && !/NM|AFM/.test(nome) && p.mag !== "nenhuma") {
      const c = [p.L / 2, y + h / 2], d = Math.min(0.6, p.L / 4);
      if (p.mag === "para a direita") out.push(Lp([[c[0] - d, c[1]], [c[0] + d, c[1]]], { seta: "fim", esp: 1.2, cor: "blue!70!black" }));
      if (p.mag === "para a esquerda") out.push(Lp([[c[0] + d, c[1]], [c[0] - d, c[1]]], { seta: "fim", esp: 1.2, cor: "blue!70!black" }));
      if (p.mag === "para cima") out.push(Lp([[c[0], c[1] - h * 0.35], [c[0], c[1] + h * 0.35]], { seta: "fim", esp: 1.2, cor: "blue!70!black" }));
      if (p.mag === "saindo") out.push(...simboloSaindo(c, Math.min(0.12, h * 0.35), { cor: "blue!70!black", esp: 0.6 }));
      if (p.mag === "entrando") out.push(...simboloEntrando(c, Math.min(0.12, h * 0.35), { cor: "blue!70!black", esp: 0.6 }));
    }
    y += h;
  }
  return out;
});
peca("mtj", "Junção túnel / válvula de spin", P2, [["estado", "Magnetizações", "paralelas", "sel:paralelas|antiparalelas"], ["L", "Largura", 2.4, "num"], ["barreira", "Barreira", "MgO", "txt"]], p => {
  const out = [], h = 0.4, hb = 0.18, ys = [0, h, h + hb];
  out.push(Lp([[0, 0], [p.L, 0], [p.L, h], [0, h]], { preench: "blue!20" }, true), Lp([[0, h], [p.L, h], [p.L, h + hb], [0, h + hb]], { preench: "gray!40" }, true),
    Lp([[0, h + hb], [p.L, h + hb], [p.L, 2 * h + hb], [0, 2 * h + hb]], { preench: "blue!20" }, true));
  const m = p.L / 2, d = 0.5;
  out.push(Lp([[m - d, h / 2], [m + d, h / 2]], { seta: "fim", esp: 1.2, cor: "blue!70!black" }));
  out.push(Lp(p.estado === "paralelas" ? [[m - d, h + hb + h / 2], [m + d, h + hb + h / 2]] : [[m + d, h + hb + h / 2], [m - d, h + hb + h / 2]], { seta: "fim", esp: 1.2, cor: "red!70!black" }));
  out.push(Tp([p.L, h / 2], "FM (fixa)", "right", { fonte: "small" }), Tp([p.L, h + hb / 2], p.barreira, "right", { fonte: "small" }), Tp([p.L, h + hb + h / 2], "FM (livre)", "right", { fonte: "small" }));
  out.push(Tp([m, 2 * h + hb], p.estado === "paralelas" ? "$R_P$ (baixa)" : "$R_{AP}$ (alta)", "above", { fonte: "small" }));
  void ys;
  return out;
});
peca("sot", "Torques spin-órbita (SOT)", P2, [["ang", "Ângulo de m", 50, "num"], ["L", "Tamanho", 1.6, "num"]], p => {
  const m = pol(p.L, p.ang), sg = [0, -p.L * 0.8];
  const tdl = pol(p.L * 0.55, p.ang + 90, m), tfl = pol(p.L * 0.45, p.ang - 90, m);
  return [Dp([0, 0]), Lp([[0, 0], m], { seta: "fim", esp: 1.2, cor: "blue!70!black" }), Tp(m, "$\\hat m$", "above right", { cor: "blue!70!black" }),
    Lp([[0, 0], sg], { seta: "fim", esp: 1, cor: "green!50!black" }), Tp(sg, "$\\hat\\sigma$", "below", { cor: "green!50!black" }),
    Lp([m, tdl], { seta: "fim", esp: 0.8, cor: "red!70!black" }), Tp(tdl, "$\\tau_{DL}\\propto \\hat m\\times(\\hat\\sigma\\times\\hat m)$", "above left", { cor: "red!70!black", fonte: "small" }),
    Lp([m, tfl], { seta: "fim", esp: 0.8, cor: "orange!80!black" }), Tp(tfl, "$\\tau_{FL}\\propto \\hat m\\times\\hat\\sigma$", "right", { cor: "orange!80!black", fonte: "small" })];
});
peca("rashba", "Contornos de Rashba (spin–momento)", P2, [["R1", "Raio interno", 0.8, "num"], ["R2", "Raio externo", 1.3, "num"], ["n", "Setas por círculo", 8, "num"]], p => {
  const out = [Lp([[-p.R2 - 0.4, 0], [p.R2 + 0.4, 0]], { seta: "fim", cor: "gray" }), Lp([[0, -p.R2 - 0.4], [0, p.R2 + 0.4]], { seta: "fim", cor: "gray" }),
    Tp([p.R2 + 0.4, 0], "$k_x$", "right"), Tp([0, p.R2 + 0.4], "$k_y$", "above"), Cp([0, 0], p.R1, { cor: "red!70!black" }), Cp([0, 0], p.R2, { cor: "blue!70!black" })];
  const n = Math.max(4, Math.round(p.n));
  for (let i = 0; i < n; i++) {
    const a = (360 * i) / n + 22.5, q1 = pol(p.R1, a), q2 = pol(p.R2, a);
    out.push(Lp([pol(0.18, a - 90, q1), pol(0.18, a + 90, q1)], { seta: "fim", cor: "red!70!black", esp: 0.6 }), Lp([pol(0.2, a + 90, q2), pol(0.2, a - 90, q2)], { seta: "fim", cor: "blue!70!black", esp: 0.6 }));
  }
  return out;
});
peca("rashba-disp", "Dispersão de Rashba E(k)", P2, [["kR", "Deslocamento k_R", 0.6, "num"], ["L", "Meia largura", 1.4, "num"], ["esc", "Escala de energia", 0.6, "num"]], p => {
  const E = (k, s) => p.esc * ((k - s * p.kR) ** 2 - p.kR ** 2), curva = s => amostrar(k => [k, E(k, s)], -p.L, p.L, 50), topo = E(p.L, -1);
  return [Lp([[-p.L - 0.2, 0], [p.L + 0.3, 0]], { seta: "fim", cor: "gray" }), Lp([[0, -p.esc * p.kR ** 2 - 0.3], [0, topo + 0.3]], { seta: "fim", cor: "gray" }),
    Tp([p.L + 0.3, 0], "$k$", "right"), Tp([0, topo + 0.3], "$E$", "above"),
    Sp(curva(1), { cor: "red!70!black", esp: 0.8 }), Sp(curva(-1), { cor: "blue!70!black", esp: 0.8 }),
    Tp([p.L, E(p.L, 1)], "$\\uparrow$", "right", { cor: "red!70!black" }), Tp([p.L, E(p.L, -1)], "$\\downarrow$", "right", { cor: "blue!70!black" })];
});
peca("bloch", "Esfera de Bloch", P2, [["R", "Raio", 1.4, "num"], ["theta", "θ (graus)", 50, "num"], ["phi", "φ (graus)", 60, "num"], ["rot", "Estado", "$|\\psi\\rangle$", "txt"]], p => {
  const R = p.R, ry = R * 0.3, ex = [-0.55, -0.42], ey = [1, 0], ez = [0, 1];
  const proj = (x, y, z) => [R * (x * ex[0] + y * ey[0] + z * ez[0]), R * (x * ex[1] + y * ey[1] + z * ez[1])];
  const th = (p.theta * Math.PI) / 180, fi = (p.phi * Math.PI) / 180;
  const v = proj(Math.sin(th) * Math.cos(fi), Math.sin(th) * Math.sin(fi), Math.cos(th)), base = proj(Math.sin(th) * Math.cos(fi), Math.sin(th) * Math.sin(fi), 0);
  const eq = t => [R * Math.cos(t), ry * Math.sin(t)];
  return [Cp([0, 0], R), Sp(amostrar(eq, Math.PI, 2 * Math.PI, 30)), Sp(amostrar(eq, 0, Math.PI, 30), { tr: "dashed", cor: "gray" }),
    Lp([[0, 0], [0, R * 1.25]], { seta: "fim" }), Lp([[0, 0], proj(1.4, 0, 0)], { seta: "fim" }), Lp([[0, 0], [R * 1.25, 0]], { seta: "fim" }),
    Tp([0, R * 1.25], "$z$", "above"), Tp(proj(1.4, 0, 0), "$x$", "below left"), Tp([R * 1.25, 0], "$y$", "right"),
    Dp([0, R]), Dp([0, -R]), Tp([0, R], "$|0\\rangle$", "above right"), Tp([0, -R], "$|1\\rangle$", "below"),
    Lp([[0, 0], v], { seta: "fim", esp: 1.2, cor: "red!70!black" }), Tp(v, p.rot, "above right", { cor: "red!70!black" }),
    Lp([v, base], { tr: "densely dotted", cor: "gray" }), Lp([[0, 0], base], { tr: "densely dotted", cor: "gray" }),
    Ap([0, 0], R * 0.35, (Math.atan2(v[1], v[0]) * 180) / Math.PI, 90, { esp: 0.4 }), Tp(pol(R * 0.48, (90 + (Math.atan2(v[1], v[0]) * 180) / Math.PI) / 2), "$\\theta$", "center", { fonte: "small" }),
    Tp([base[0] * 0.5 - 0.05, base[1] * 0.5 - 0.12], "$\\varphi$", "below", { fonte: "small" })];
});
peca("magnon", "Onda de spin (mágnon)", P2, [["n", "Número de spins", 9, "num"], ["d", "Espaçamento", 0.6, "num"], ["h", "Altura", 1.1, "num"], ["a", "Raio de precessão", 0.25, "num"], ["onda", "Mostrar a onda", true, "bool"]], p => {
  const n = Math.max(3, Math.round(p.n)), ry = p.a * 0.35, out = [], tips = [];
  for (let i = 0; i < n; i++) {
    const x = i * p.d, fi = (i * 2 * Math.PI) / (n - 1) * 0.9, tip = [x + p.a * Math.cos(fi), p.h + ry * Math.sin(fi)];
    out.push(Sp(amostrar(t => [x + p.a * Math.cos(t), p.h + ry * Math.sin(t)], 0, 2 * Math.PI, 24), { esp: 0.3, cor: "gray" }), Lp([[x, 0], tip], { seta: "fim", esp: 0.8, cor: "blue!70!black" }), Dp([x, 0], 0.05));
    tips.push(tip);
  }
  if (p.onda) out.push(Sp(tips, { tr: "dashed", cor: "red!70!black" }));
  out.push(Lp([[-0.3, 0], [(n - 1) * p.d + 0.3, 0]], { esp: 0.3, cor: "gray" }));
  return out;
});
peca("cadeia-spins", "Cadeia de spins (ferro/antiferro/parede)", P2, [["tipo", "Ordem", "ferromagnética", "sel:ferromagnética|antiferromagnética|parede de domínio|aleatória"], ["n", "Número de spins", 9, "num"], ["d", "Espaçamento", 0.5, "num"], ["L", "Tamanho da seta", 0.7, "num"]], p => {
  const n = Math.max(2, Math.round(p.n)), out = [];
  for (let i = 0; i < n; i++) {
    let a = 90;
    if (p.tipo === "antiferromagnética") a = i % 2 ? 270 : 90;
    if (p.tipo === "parede de domínio") a = 90 - (180 * Math.max(0, Math.min(1, (i - (n - 1) * 0.3) / ((n - 1) * 0.4))));
    if (p.tipo === "aleatória") a = (i * 137.5) % 360;
    const c = [i * p.d, 0];
    out.push(Dp(c, 0.04), Lp([pol(p.L / 2, a + 180, c), pol(p.L / 2, a, c)], { seta: "fim", esp: 0.8, cor: "blue!70!black" }));
  }
  return out;
});
peca("momento-orbital", "Momento angular orbital L", P2, [["R", "Raio da órbita", 0.9, "num"], ["rot", "Rótulo", "$\\vec L$", "txt"]], p => [
  { k: "E", c: [0, 0], rx: p.R, ry: p.R * 0.32, st: { cor: "gray" } }, Dp([0, 0], 0.08),
  Sp(amostrar(t => [p.R * Math.cos(t), p.R * 0.32 * Math.sin(t)], -2.4, -0.6, 16), { seta: "fim", cor: "red!70!black", esp: 0.8 }),
  Cp([p.R * Math.cos(-0.6), p.R * 0.32 * Math.sin(-0.6)], 0.07, { preench: "blue!60" }),
  Lp([[0, 0], [0, p.R * 1.2]], { seta: "fim", esp: 1.2, cor: "violet" }), Tp([0, p.R * 1.2], p.rot, "above", { cor: "violet" }),
]);
peca("soc-niveis", "Desdobramento spin-órbita", P2, [["delta", "Desdobramento Δ", 1, "num"], ["rotl", "Nível sem SOC", "$p$ ($l=1$)", "txt"], ["rot1", "Nível superior", "$j=3/2$", "txt"], ["rot2", "Nível inferior", "$j=1/2$", "txt"]], p => [
  Lp([[0, 0], [1, 0]], { esp: 1.2 }), Tp([0, 0], p.rotl, "left"),
  Lp([[1, 0], [1.6, p.delta / 3]], { tr: "dashed", esp: 0.3 }), Lp([[1, 0], [1.6, (-2 * p.delta) / 3]], { tr: "dashed", esp: 0.3 }),
  Lp([[1.6, p.delta / 3], [2.6, p.delta / 3]], { esp: 1.2 }), Lp([[1.6, (-2 * p.delta) / 3], [2.6, (-2 * p.delta) / 3]], { esp: 1.2 }),
  Tp([2.6, p.delta / 3], p.rot1, "right"), Tp([2.6, (-2 * p.delta) / 3], p.rot2, "right"),
  Lp([[3.6, (-2 * p.delta) / 3], [3.6, p.delta / 3]], { seta: "ambos" }), Tp([3.6, -p.delta / 6], "$\\Delta_{SO}$", "right"),
]);
peca("bicamada-hall", "Bicamada FM/NM com corrente de spin", P2, [["L", "Largura", 3.6, "num"], ["nm", "Metal pesado", "Pt", "txt"], ["fm", "Ferromagneto", "CoFeB", "txt"]], p => [
  Lp([[0, 0], [p.L, 0], [p.L, 0.8], [0, 0.8]], { preench: "orange!30" }, true), Lp([[0, 0.8], [p.L, 0.8], [p.L, 1.4], [0, 1.4]], { preench: "blue!20" }, true),
  Tp([p.L, 0.4], p.nm, "right", { fonte: "small" }), Tp([p.L, 1.1], p.fm, "right", { fonte: "small" }),
  Lp([[0.3, 0.22], [p.L - 0.3, 0.22]], { seta: "fim", esp: 1 }), Tp([p.L - 0.3, 0.22], "$J_c$", "above", { fonte: "small" }),
  Lp([[p.L * 0.25, 0.35], [p.L * 0.25, 0.95]], { seta: "fim", esp: 0.8, cor: "violet" }), Tp([p.L * 0.25, 0.6], "$J_s$", "left", { cor: "violet", fonte: "small" }),
  ...simboloSaindo([p.L * 0.45, 0.62], 0.07, { cor: "red!70!black", esp: 0.4 }), ...simboloSaindo([p.L * 0.6, 0.62], 0.07, { cor: "red!70!black", esp: 0.4 }), ...simboloSaindo([p.L * 0.75, 0.62], 0.07, { cor: "red!70!black", esp: 0.4 }),
  Lp([[p.L * 0.45, 1.1], [p.L * 0.85, 1.1]], { seta: "fim", esp: 1.2, cor: "blue!70!black" }), Tp([p.L * 0.45, 1.1], "$\\vec M$", "left", { cor: "blue!70!black", fonte: "small" }),
]);
void superficie; void Mp;
