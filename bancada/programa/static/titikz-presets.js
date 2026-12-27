// TiTikz — funções prontas para o diálogo de gráficos (a expressão fica editável).
const base = { t: "funcao", modo: "y", amostras: 300, sx: 1, sy: 1, p: [0, 0], cor: "blue", esp: 0.8, eixos: true, marcas: true, numeros: true, params: "", g: "", entre: false, area: false, normalizar: false, nome: "" };
const P = (grupo, nome, o) => ({ grupo, nome, o: { ...base, ...o } });
const gk = k => `e^(-(x-E0-${k}*w)^2/(2s^2))`;

export const PRESETS_FUNCOES = [
  // ------------------------------------------------------------------ feixes e óptica
  P("Feixes", "Perfil gaussiano I(r)", { f: "e^(-2x^2/w^2)", params: "w=1", de: "-3", ate: "3", sy: 2, nome: "$I(r)$", cor: "red!80!black", rotX: "$r/w_0$", rotY: "$I$" }),
  P("Feixes", "Laguerre–Gauss LG_p^ℓ (perfil radial)", { f: "(sqrt(2)*abs(x)/w)^(2*abs(l))*L(p,abs(l),2x^2/w^2)^2*e^(-2x^2/w^2)", params: "w=1; l=1; p=0", de: "-3", ate: "3", sy: 2, normalizar: true, nome: "$I_{p\\ell}(r)$", cor: "red!80!black", rotX: "$r/w_0$", rotY: "$I$" }),
  P("Feixes", "Hermite–Gauss HG_m (perfil em x)", { f: "H(m,sqrt(2)x/w)^2*e^(-2x^2/w^2)", params: "w=1; m=2", de: "-3", ate: "3", sy: 2, normalizar: true, nome: "$I_m(x)$", cor: "red!80!black", rotX: "$x/w_0$", rotY: "$I$" }),
  P("Feixes", "Bessel J_ℓ(x)", { f: "J(l,x)", params: "l=0", de: "0", ate: "20", sx: 0.4, sy: 2, nome: "$J_\\ell(x)$" }),
  P("Feixes", "Feixe de Bessel J_ℓ²(k_r r)", { f: "J(l,kr*x)^2", params: "l=1; kr=4", de: "-3", ate: "3", sy: 3, normalizar: true, nome: "$I(r)$", cor: "red!80!black", rotX: "$r$", rotY: "$I$" }),
  P("Feixes", "Disco de Airy [2J₁(v)/v]²", { f: "jinc(x)^2", de: "-12", ate: "12", sx: 0.3, sy: 2.5, nome: "$I(v)$", cor: "red!80!black", rotX: "$v$", rotY: "$I/I_0$" }),
  P("Feixes", "Função de Airy Ai(x)", { f: "Ai(x)", de: "-15", ate: "4", sx: 0.3, sy: 3, nome: "$\\mathrm{Ai}(x)$" }),
  P("Feixes", "Feixe de Airy truncado |Ai(x)e^{ax}|²", { f: "(Ai(x)*e^(a*x))^2", params: "a=0.1", de: "-20", ate: "4", sx: 0.25, sy: 6, normalizar: true, nome: "$I(x)$", cor: "red!80!black" }),
  P("Feixes", "Largura do feixe ±w(z)", { f: "w0*sqrt(1+(x/zR)^2)", g: "-w0*sqrt(1+(x/zR)^2)", entre: true, area: true, areaDe: "-4", areaAte: "4", areaCor: "red!15", params: "w0=1; zR=1.5", de: "-4", ate: "4", sx: 0.8, sy: 0.6, nome: "$w(z)$", nome2: "", cor: "red!80!black", rotX: "$z$", rotY: "$w$" }),
  P("Feixes", "Fase de Gouy ψ(z)", { f: "atan(x/zR)", params: "zR=1", de: "-6", ate: "6", sx: 0.5, sy: 1.2, nome: "$\\psi(z)$", rotX: "$z$" }),
  P("Feixes", "Raio de curvatura R(z)", { f: "x*(1+(zR/x)^2)", params: "zR=1", de: "-5", ate: "5", sx: 0.6, sy: 0.25, limY: 10, nome: "$R(z)$", rotX: "$z$" }),
  P("Difração", "Fenda simples sinc²", { f: "sinc(x)^2", de: "-15", ate: "15", sx: 0.25, sy: 2.5, nome: "$I/I_0$", cor: "red!80!black" }),
  P("Difração", "Fenda dupla cos²·sinc²", { f: "cos(d*x)^2*sinc(x)^2", params: "d=4", de: "-12", ate: "12", sx: 0.3, sy: 2.5, amostras: 800, nome: "$I/I_0$", cor: "red!80!black" }),
  P("Difração", "Rede de N fendas", { f: "(sin(N*x)/(N*sin(x)))^2", params: "N=5", de: "-6.5", ate: "6.5", sx: 0.5, sy: 2.5, amostras: 1200, nome: "$I/I_0$", cor: "red!80!black" }),
  P("Espectroscopia", "Linha lorentziana", { f: "(gam/2)^2/((x-x0)^2+(gam/2)^2)", params: "x0=0; gam=1", de: "-5", ate: "5", sx: 0.6, sy: 2.5, nome: "$L(x)$" }),
  P("Espectroscopia", "Progressão vibrônica (Franck–Condon)", { f: `e^(-S)*(${gk(0)} + S*${gk(1)} + S^2/2*${gk(2)} + S^3/6*${gk(3)} + S^4/24*${gk(4)})`, params: "S=1; E0=2.1; w=0.18; s=0.05", de: "1.9", ate: "3.1", amostras: 600, sx: 5, sy: 2.5, normalizar: true, nome: "$A(E)$", cor: "violet", rotX: "$E$ (eV)", rotY: "$A$", passoX: "0.2" }),
  P("Espectroscopia", "Densidade de estados gaussiana", { f: "e^(-(x-E0)^2/(2s^2))", params: "E0=0; s=0.1", de: "-0.5", ate: "0.5", sx: 6, sy: 2, nome: "$g(E)$", rotX: "$E$" }),
  // ------------------------------------------------------------------ materiais
  P("Materiais", "Oscilador de Lorentz: ε₁ e ε₂", { f: "1 + wp^2*(w0^2-x^2)/((w0^2-x^2)^2+(gam*x)^2)", g: "wp^2*gam*x/((w0^2-x^2)^2+(gam*x)^2)", entre: true, params: "wp=2; w0=3; gam=0.5", de: "0", ate: "6", amostras: 600, sx: 1, sy: 0.6, nome: "$\\varepsilon_1$", nome2: "$\\varepsilon_2$", cor: "blue", cor2: "red", rotX: "$\\omega$", rotY: "$\\varepsilon$" }),
  P("Materiais", "Modelo de Drude: ε₁ e ε₂", { f: "1 - wp^2/(x^2+gam^2)", g: "wp^2*gam/(x*(x^2+gam^2))", entre: true, params: "wp=3; gam=0.3", de: "0.3", ate: "6", amostras: 500, sx: 1, sy: 0.5, limY: 6, nome: "$\\varepsilon_1$", nome2: "$\\varepsilon_2$", rotX: "$\\omega$" }),
  P("Materiais", "Distribuição de Fermi–Dirac", { f: "1/(e^((x-mu)/kT)+1)", params: "mu=0; kT=0.1", de: "-1", ate: "1", sx: 3, sy: 2, nome: "$f(E)$", rotX: "$E$" }),
  // ------------------------------------------------------------------ spintrônica
  P("Spintrônica", "Precessão amortecida M_x(t)", { f: "cos(w*x)*e^(-x/tau)", g: "e^(-x/tau)", entre: true, params: "w=6; tau=2", de: "0", ate: "6", amostras: 800, sx: 1, sy: 1.5, nome: "$M_x$", nome2: "", cor: "blue", cor2: "gray", rotX: "$t$" }),
  P("Spintrônica", "Magnetização de Langevin", { f: "1/tanh(x) - 1/x", de: "-10", ate: "10", sx: 0.3, sy: 2, nome: "$\\mathcal{L}(x)$", rotX: "$\\mu B/k_BT$", rotY: "$M/M_s$" }),
  P("Spintrônica", "Laço de histerese", { f: "tanh((x+Hc)/a)", g: "tanh((x-Hc)/a)", entre: true, params: "Hc=1; a=0.4", de: "-4", ate: "4", sx: 0.7, sy: 1.5, nome: "", nome2: "", cor: "blue", cor2: "blue", rotX: "$H$", rotY: "$M$" }),
  P("Spintrônica", "Bandas de Rashba E±(k)", { f: "x^2 + a*x", g: "x^2 - a*x", entre: true, params: "a=1", de: "-1.6", ate: "1.6", sx: 1.5, sy: 1, nome: "$E_+$", nome2: "$E_-$", cor: "red!70!black", cor2: "blue!70!black", rotX: "$k$", rotY: "$E$" }),
  // ------------------------------------------------------------------ mecânica quântica
  P("Quântica", "Poço infinito ψₙ(x)", { f: "sqrt(2)*sin(n*pi*x)", params: "n=2", de: "0", ate: "1", sx: 4, sy: 1, nome: "$\\psi_n$" }),
  P("Quântica", "Oscilador harmônico ψₙ(x)", { f: "H(n,x)*e^(-x^2/2)/sqrt(2^n*fact(n)*sqrt(pi))", params: "n=3", de: "-4", ate: "4", sx: 0.7, sy: 2, nome: "$\\psi_n$" }),
  P("Quântica", "Polinômio de Legendre Pₗ(x)", { f: "P(l,x)", params: "l=3", de: "-1", ate: "1", sx: 2.5, sy: 1.5, nome: "$P_\\ell(x)$" }),
  // ------------------------------------------------------------------ matemática
  P("Matemática", "Parábola com área", { f: "4-x^2", de: "-2.5", ate: "2.5", sy: 0.6, area: true, areaDe: "-1", areaAte: "1.5", nome: "$f(x)$" }),
  P("Matemática", "Seno com marcas em π", { f: "sen(x)", de: "-6.3", ate: "6.3", sx: 0.5, sy: 1, marcasPi: true, nome: "$\\sin x$" }),
  P("Matemática", "Tangente (assíntotas)", { f: "tan(x)", de: "-4.5", ate: "4.5", sx: 0.6, sy: 0.5, limY: 5, amostras: 600, marcasPi: true, nome: "$\\tan x$" }),
  P("Matemática", "Hipérbole 1/x", { f: "1/x", de: "-4", ate: "4", sx: 0.8, sy: 0.8, limY: 4, nome: "$1/x$" }),
  P("Matemática", "Exponencial e logaritmo", { f: "e^x", g: "ln(x)", entre: true, de: "-3", ate: "3", sx: 0.8, sy: 0.8, limY: 4, nome: "$e^x$", nome2: "$\\ln x$" }),
  P("Matemática", "Cardioide (polar)", { modo: "polar", f: "1+cos(θ)", de: "0", ate: "6.2832", sx: 1.2, sy: 1.2, nome: "" }),
  P("Matemática", "Rosa de 3 pétalas (polar)", { modo: "polar", f: "sen(3θ)", de: "0", ate: "3.1416", sx: 1.8, sy: 1.8 }),
  P("Matemática", "Espiral de Arquimedes", { modo: "polar", f: "0.15θ", de: "0", ate: "18.85", amostras: 600, sx: 1, sy: 1 }),
  P("Matemática", "Lissajous (paramétrica)", { modo: "param", f: "sen(3t)", g: "sen(2t)", de: "0", ate: "6.2832", sx: 1.5, sy: 1.5 }),
  P("Matemática", "Campo de rotação (−y, x)", { modo: "campo", f: "-y", g: "x", xmin: "-2", xmax: "2", ymin: "-2", ymax: "2", nCampo: 9 }),
  P("Matemática", "Campo radial de uma carga", { modo: "campo", f: "x/(x^2+y^2)^1.5", g: "y/(x^2+y^2)^1.5", xmin: "-2", xmax: "2", ymin: "-2", ymax: "2", nCampo: 10 }),
];
