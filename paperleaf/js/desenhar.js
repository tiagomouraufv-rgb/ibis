// Desenho em tela cheia para as notas .md. Cópia idêntica em js/ (Glaux) e paperleaf/js/.
// A figura é um PNG comum, que qualquer programa abre. Os traços vão dentro dela, num bloco próprio
// do PNG ("glDe"), na ordem e com o tempo de cada ponto: por isso dá para editar de novo e animar.
// Quem mexer: não passe a figura por canvas (reduzir, converter), porque o bloco se perde.
import { SHAPES, SHAPE_CATS, placeShape, shapePreview, renderField } from './shapes.js';
import { deflateSync, inflateSync, strToU8, strFromU8 } from '../vendor/fflate.js';
import katex from '../vendor/katex/katex.mjs';
import { gif } from './gif.js';

const CSS = `.dsn-ed[open]{display:grid}.dsn-ed *{box-sizing:border-box;min-width:0}.dsn-ed [hidden]{display:none!important}.dsn-ed{border-radius:0;font:16px/1.5 'IBM Plex Sans',system-ui,sans-serif}.dsn-ed button{font:inherit;color:inherit;cursor:pointer;background:none;border:0;margin:0;padding:0;min-height:0;border-radius:0}.dsn-ed :focus-visible{outline:3px solid #D1AC3C;outline-offset:-2px}.dsn-ed canvas:focus{outline:0}.dsn-ed p{margin:0}
.dsn-ed svg.i{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;flex:none}
.dsn-ed .b{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:44px;padding:8px 14px;border-radius:12px;border:1px solid #CCD6E0;background:#fff;font-weight:500;color:#10253A}.dsn-ed .b.p{background:#D1AC3C;border-color:#D1AC3C;color:#0F253A}.dsn-ed .b:disabled{opacity:.45;cursor:default}
.dsn-ed{position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;margin:0;padding:0;border:0;overflow:hidden;background:#DDE4EB;grid-template:auto auto minmax(0,1fr)/76px minmax(0,1fr);grid-template-areas:"t t" "o o" "f c";color:#10253A;color-scheme:light;user-select:none;-webkit-user-select:none}.dsn-ed .dsn-et{grid-area:t;background:#0F253A;color:#E8EEF4;display:flex;align-items:center;gap:4px;padding:6px 10px}.dsn-ed .dsn-et .g{flex:1}.dsn-ed .dsn-et .t{min-width:44px;height:44px;display:inline-flex;align-items:center;justify-content:center;gap:8px;border-radius:10px;padding:0 10px}.dsn-ed .dsn-et .t:hover{background:#ffffff1c}.dsn-ed .dsn-et .t:disabled{opacity:.35}.dsn-ed .dsn-eo{grid-area:o;background:#fff;border-bottom:1px solid #CCD6E0;display:flex;align-items:center;gap:6px;padding:5px 10px;min-height:55px;overflow-x:auto;scrollbar-width:none}.dsn-ed .dsn-eo>*{flex:none}.dsn-ed .dsn-eo .cor{width:40px;height:44px;display:grid;place-items:center}.dsn-ed .dsn-eo .cor i{width:27px;height:27px;border-radius:50%;box-shadow:inset 0 0 0 1px #0002}.dsn-ed .dsn-eo .cor[aria-pressed=true] i{box-shadow:0 0 0 2px #fff,0 0 0 5px #D1AC3C}.dsn-ed .dsn-eo .esp{width:44px;height:44px;display:grid;place-items:center;border-radius:10px}.dsn-ed .dsn-eo .esp i{background:#10253A;border-radius:9px;width:25px}.dsn-ed .dsn-eo .o{min-height:44px;padding:4px 14px;border-radius:10px;font-weight:500;white-space:nowrap}.dsn-ed .dsn-eo [aria-pressed=true]:not(.cor),.dsn-ed .dsn-ef [aria-pressed=true]{background:#F7EED3;color:#5F450A;box-shadow:inset 0 0 0 1.5px #D1AC3C}.dsn-ed .dsn-eo hr{width:1px;height:28px;border:0;background:#CCD6E0;margin:0 6px}.dsn-ed .dsn-eo .m{color:#4D5D6E}.dsn-ed .dsn-eo input[type=color]{width:40px;height:36px;border:0;padding:0;background:none}.dsn-ed .dsn-ef{grid-area:f;background:#fff;border-right:1px solid #CCD6E0;padding:6px 4px;display:flex;flex-direction:column;gap:2px;overflow:auto}.dsn-ed .dsn-ef button{display:grid;justify-items:center;align-content:center;gap:2px;min-height:56px;border-radius:10px;font-size:13px;line-height:1.1;padding:4px 1px}.dsn-ed .dsn-ec{grid-area:c;position:relative;overflow:hidden;background:#fff}.dsn-ed .dsn-ec canvas{position:absolute;inset:0;width:100%;height:100%;touch-action:none}.dsn-ed .dsn-zb{position:absolute;right:10px;bottom:10px;display:flex;background:#fff;border:1px solid #CCD6E0;border-radius:12px;overflow:hidden}.dsn-ed .dsn-zb button{min-width:44px;height:44px;padding:0 8px;font-size:15px}.dsn-ed .dsn-zb button:hover{background:#F7EED3}.dsn-ed .dsn-sb{position:absolute;display:flex;background:#0F253A;color:#fff;border-radius:12px;padding:2px;box-shadow:0 3px 14px #0004}.dsn-ed .dsn-sb button{min-height:44px;padding:0 12px;font-size:15px;border-radius:10px}.dsn-ed .dsn-sb button:hover{background:#ffffff20}.dsn-ed .dsn-vz{position:absolute;left:0;right:0;top:42%;text-align:center;color:#6b7a89;pointer-events:none;padding:0 20px}.dsn-ed .dsn-tx{position:absolute;border:0;outline:2px dashed #D1AC3C;background:#ffffffd0;padding:0 4px;min-width:140px;color:#10253A;font-family:'IBM Plex Sans',sans-serif;line-height:1.3}.dsn-ed .dsn-fp{position:absolute;inset:0 auto 0 0;width:min(400px,100%);background:#fff;border-right:1px solid #CCD6E0;overflow:auto;padding:12px;box-shadow:4px 0 20px #0002;z-index:2}.dsn-ed .dsn-fp header{display:flex;justify-content:space-between;align-items:center;font-weight:600}.dsn-ed .dsn-fp summary{min-height:44px;display:flex;align-items:center;cursor:pointer;font-weight:500;border-top:1px solid #CCD6E0;gap:8px}.dsn-ed .dsn-fp summary::before{content:'+';width:14px;color:#5F450A}.dsn-ed .dsn-fp [open]>summary::before{content:'−'}.dsn-ed .dsn-fp .gr{display:grid;grid-template-columns:repeat(auto-fill,minmax(82px,1fr));gap:6px;padding-bottom:12px}.dsn-ed .dsn-fp .gr button{display:grid;justify-items:center;align-content:space-between;gap:4px;border:1px solid #CCD6E0;border-radius:10px;padding:8px 3px;font-size:13px;line-height:1.15;min-height:84px;overflow-wrap:anywhere}.dsn-ed .dsn-fp .gr button:hover{border-color:#D1AC3C;background:#F7EED3}.dsn-ed .dsn-tx{min-height:0;width:auto;margin:0;border-radius:0}.dsn-ed .dsn-pg{position:absolute;inset:0;background:#06101a99;display:grid;place-items:center;z-index:5;padding:16px}.dsn-ed .dsn-pg>div{background:#fff;border-radius:16px;padding:20px;width:min(440px,100%)}.dsn-ed .dsn-pg b{display:block;font-size:19px;margin-bottom:6px}.dsn-ed .dsn-pg>div>div{display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end;margin-top:18px}
.dsn-ed .dsn-dic{position:absolute;left:10px;bottom:12px;background:#0F253A;color:#fff;border-radius:10px;padding:8px 14px;font-size:15px;max-width:min(420px,calc(100% - 190px))}
@media(max-width:700px){.dsn-ed{grid-template:auto auto minmax(0,1fr) auto/minmax(0,1fr);grid-template-areas:"t" "o" "c" "f"}.dsn-ed .dsn-ef{flex-direction:row;border:0;border-top:1px solid #CCD6E0;padding:4px 2px;gap:0}.dsn-ed .dsn-ef button{flex:1 0 44px;min-height:52px;font-size:13px}.dsn-ed .dsn-ef button span{display:none}.dsn-ed .dsn-ef button[aria-pressed=true] span{display:none}.dsn-ed .dsn-et .n{display:none}}.dsn-ed .dsn-es{position:absolute;left:0;right:0;bottom:0;background:#fff;border-top:2px solid #D1AC3C;padding:12px 14px;z-index:3;box-shadow:0 -4px 20px #0002;max-height:60%;overflow:auto}.dsn-ed .dsn-es b{font-size:17px}.dsn-ed .dsn-es .l{display:flex;gap:8px;overflow-x:auto;padding:10px 2px}.dsn-ed .dsn-es .l button{flex:none;width:104px;border:2px solid #CCD6E0;border-radius:12px;padding:6px;display:grid;justify-items:center;gap:4px;font-size:13px;line-height:1.2;position:relative}.dsn-ed .dsn-es .l button[aria-pressed=true]{border-color:#D1AC3C;background:#F7EED3}.dsn-ed .dsn-es .l canvas{position:static;width:84px;height:56px;pointer-events:none}.dsn-ed .dsn-es small{font-size:13px;color:#4D5D6E}.dsn-ed .dsn-es .f{display:flex;flex-wrap:wrap;gap:8px 16px;align-items:center;justify-content:space-between}.dsn-ed .dsn-es label{display:flex;gap:8px;align-items:center;min-height:44px}.dsn-ed .dsn-es input{width:22px;height:22px;min-height:0;margin:0;padding:0;accent-color:#B98A12}.dsn-ed .dsn-eo .o.d{color:#B4232C}.dsn-ed .dsn-eo .o.v{background:#0F253A;color:#ECD084}
@media(max-width:700px){.dsn-ed .dsn-ef button{flex:1 0 38px}}
`;
const CORPO = `<div class="dsn-et"><button class="t" data-e="sair">Cancelar</button><span class="g"></span><button class="t" data-e="des" aria-label="Desfazer" title="Desfazer (Ctrl+Z)"></button><button class="t" data-e="ref" aria-label="Refazer" title="Refazer (Ctrl+Y)"></button><button class="t" data-e="mao" hidden></button><button class="t" data-e="papel" title="Linhas de guia, que não saem na figura"></button><button class="b p" data-e="ok">Pôr na nota</button></div><div class="dsn-eo"></div><div class="dsn-ef" role="toolbar" aria-label="Ferramentas"></div><div class="dsn-ec"><canvas tabindex="-1" aria-label="Área de desenho"></canvas><p class="dsn-vz">Desenhe aqui. Dois dedos movem e aproximam a página.</p><div class="dsn-sb" hidden><button data-e="quais">Escolher elementos</button><button data-e="dup">Duplicar</button><button data-e="frente">Frente</button><button data-e="del">Apagar</button></div><div class="dsn-zb"><button data-e="z-" aria-label="Afastar">−</button><button data-e="z0" class="zn" title="Mostrar o desenho inteiro">100%</button><button data-e="z+" aria-label="Aproximar">+</button></div><div class="dsn-fp" hidden></div><div class="dsn-es" hidden></div><div class="dsn-dic" role="status" hidden></div></div><div class="dsn-pg" role="alertdialog" hidden></div>`;
let dlg = null, cv = null, cx = null, minhas = { cats: [], itens: [] }, visto = 0;
const $ = s => dlg.querySelector(s), esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const tela = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
const cheia = src => new Promise((ok, erro) => { const m = new Image(); m.onload = () => ok(m); m.onerror = () => erro(new Error('imagem')); m.src = src; });
const novoId = () => 'k' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const IC = { anim: 'M4 5h16v14H4zM10 9l5 3-5 3zM4 9h2M4 15h2M18 9h2M18 15h2', mao: 'M8 12V6a1.5 1.5 0 0 1 3 0v5M11 10V4.500a1.5 1.5 0 0 1 3 0V11M14 6.500a1.5 1.5 0 0 1 3 0V14c0 4-2 6-5 6-4 0-5-3-7-6.5 1-1.5 2-1 3 .5', pen: 'M4 20l1-5L16 4l4 4L9 19zM14 6l4 4', brush: 'M20 3c-5 2-9 6-11 10l3 3c4-2 7-7 8-13zM9 13c-3 0-4 2-4 4s-1 3-2 3c4 2 9 1 9-4', mark: 'M9 14l8-9 3 3-8 9H9zM9 14l-3 5h5l1-2M4 22h16', era: 'M8 19l-5-5L13 4l7 7-8 8zM8 9l7 7M8 19h13', laco: 'M12 4c5 0 9 2.5 9 6s-4 6-9 6-9-2.5-9-6 4-6 9-6zM7 15c-2 1-2 4 1 4s3 2 2 3', forma: 'M3 13h9v8H3zM16.5 3l4.5 8h-9zM8 3a4 4 0 1 0 .1 0', texto: 'M5 7V4h14v3M12 4v16M9 20h6', img: 'M3 5h18v14H3zM3 16l5-5 5 5 3-3 5 4M16 9h.01', des: 'M9 7L4 12l5 5M4 12h10a6 6 0 0 1 6 6', ref: 'M15 7l5 5-5 5M20 12H10a6 6 0 0 0-6 6', papel: 'M4 4h16v16H4zM4 9.300h16M4 14.600h16M9.3 4v16M14.6 4v16', x: 'M6 6l12 12M18 6L6 18' };
const ic = n => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${IC[n]}"/></svg>`;
const SH = id => SHAPES.find(s => s.id === id) || minhas.itens.find(s => s.id === id) || SHAPES[0], CORES = ['#16191D', '#1D5A8A', '#B4232C', '#2F7D45', '#8A4FBF', '#D98A00'], MARCAS = ['#F2C94C', '#7ED09A', '#F29AA5', '#8CC4EE'];

// ---------- o desenho: uma lista de peças na ordem em que foram feitas ----------
// s: traço [x, y, pressão, ms]; f: forma em polilinhas; i: imagem; x: texto
const imgs = new Map();
const imagem = src => { let m = imgs.get(src); if (!m) { m = new Image(); m.onload = () => pede(); m.src = src; imgs.set(src, m); } return m; };
// texto com fórmula: vira uma imagem do KaTeX; it.m é a largura e a altura, em tamanhos de letra
const fonteImg = it => it.t === 'i' ? it.src : it.m ? formula(it) : '';
const med = document.createElement('canvas').getContext('2d'), fonte = s => `${s}px 'IBM Plex Sans',sans-serif`;
const larg = it => { if (it.m) return it.m[0] * it.h; med.font = fonte(it.h); return med.measureText(it.txt).width; };
const cantos = it => { const w = it.t === 'i' ? it.w : larg(it), h = it.t === 'i' ? it.h : it.h * (it.m ? it.m[1] : 1.25), c = Math.cos(it.r || 0), s = Math.sin(it.r || 0); return [[0, 0], [-.5, -.5], [.5, -.5], [.5, .5], [-.5, .5]].map(([a, b]) => [it.x + a * w * c - b * h * s, it.y + a * w * s + b * h * c]); };
const pts = it => it.t === 's' ? it.p : it.t === 'f' ? it.pl.flat() : cantos(it);
const caixa = L => { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const it of L) { const m = it.w && it.t !== 'i' ? it.w / 2 : 0; for (const p of pts(it)) { a = Math.min(a, p[0] - m); b = Math.min(b, p[1] - m); c = Math.max(c, p[0] + m); d = Math.max(d, p[1] + m); } } return L.length ? { x: a, y: b, w: c - a, h: d - b } : null; };
// move, gira e aumenta sem estragar o original (o desfazer guarda as listas antigas)
const muda = (it, f, s = 1, a = 0) => {
  if (it.an?.p) { const o = f(0, 0); it = { ...it, an: { ...it.an, p: it.an.p.map(([x, y, t]) => { const q = f(x, y); return [q[0] - o[0], q[1] - o[1], t]; }) } }; }
  const g = p => [...f(p[0], p[1]), ...p.slice(2)]; if (it.t === 's') return { ...it, p: it.p.map(g), w: it.w * s }; if (it.t === 'f') return { ...it, pl: it.pl.map(l => l.map(g)), w: it.w * s }; const [x, y] = f(it.x, it.y); return { ...it, x, y, h: it.h * s, ...(it.t === 'i' ? { w: it.w * s } : {}), r: (it.r || 0) + a }; };

function curva(c, p) { c.beginPath(); c.moveTo(p[0][0], p[0][1]); if (p.length < 3) { const q = p[p.length - 1]; c.lineTo(q[0] + .01, q[1]); } else { for (let i = 1; i < p.length - 1; i++) c.quadraticCurveTo(p[i][0], p[i][1], (p[i][0] + p[i + 1][0]) / 2, (p[i][1] + p[i + 1][1]) / 2); const q = p[p.length - 1]; c.lineTo(q[0], q[1]); } c.stroke(); }
function pinta(c, it, fr = 1) {   // fr: fração já desenhada, na animação do traço
  c.save(); c.lineCap = c.lineJoin = 'round'; c.strokeStyle = c.fillStyle = it.c || '#000'; c.lineWidth = it.w;
  if (it.t === 's') {
    const p = fr < 1 ? it.p.slice(0, Math.max(1, Math.ceil(it.p.length * fr))) : it.p;
    if (it.k === 'mark') { c.globalAlpha = .45; c.globalCompositeOperation = 'multiply'; curva(c, p); }
    else if (it.k === 'brush') { let w = it.w * .3; for (let i = 0; i < p.length; i++) { const a = p[Math.max(0, i - 1)], b = p[i]; w += (it.w * (.12 + 1.5 * b[2]) - w) * .35; const fim = p === it.p ? Math.min(1, (p.length - i) / 5) : 1; c.lineWidth = Math.max(.4, w * fim); c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0] + .01, b[1]); c.stroke(); } }
    else curva(c, p);
  } else if (it.t === 'f') { const n = it.pl.reduce((s, l) => s + l.length, 0); let r = Math.ceil(n * fr); for (const l of it.pl) { if (r <= 0) break; const q = l.slice(0, r); r -= l.length; c.beginPath(); q.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); c.stroke(); } }
  else { c.translate(it.x, it.y); c.rotate(it.r || 0); c.globalAlpha = Math.min(1, fr); const src = fonteImg(it); if (src) { const m = imagem(src), [w, h] = it.m ? [it.m[0] * it.h, it.m[1] * it.h] : [it.w, it.h]; if (m.complete && m.naturalWidth) c.drawImage(m, -w / 2, -h / 2, w, h); } else if (it.m) return c.restore(); else { c.font = fonte(it.h); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(it.txt, 0, 0); } }
  c.restore();
}

// ---------- fórmulas em LaTeX ----------
let cssK = null; const formulas = new Map(), fontes = new Map();
const pedeCss = () => cssK ||= fetch(new URL('../vendor/katex/katex.min.css', import.meta.url)).then(r => r.text()).catch(() => { cssK = null; return ''; });
const pedeFonte = u => { if (!fontes.has(u)) fontes.set(u, fetch(new URL('../vendor/katex/' + u, import.meta.url)).then(r => r.blob()).then(b => new Promise(ok => { const f = new FileReader(); f.onload = () => ok('data:font/woff2;' + f.result.slice(f.result.indexOf('base64,'))); f.readAsDataURL(b); }))); return fontes.get(u); };
const htmlK = t => t.split(/(\$\$?[^$]+\$\$?)/).map(p => /^\$.+\$$/.test(p) ? katex.renderToString(p.replace(/^\$+|\$+$/g, ''), { displayMode: p.startsWith('$$'), throwOnError: false, strict: 'ignore', output: 'html', trust: false }) : esc(p)).join('');
const caixaK = (t, px) => { const d = document.createElement('div'); d.style.cssText = `display:inline-block;white-space:nowrap;font:${px}px/1.35 KaTeX_Main,'Times New Roman',serif;padding:0 .12em`; d.innerHTML = '<style>.katex{font-size:1em!important}.katex-display{margin:0!important}</style>' + htmlK(t); return d; };
// largura e altura em tamanhos de letra; sem $…$ é texto simples
function medir(t) { if (!/\$[^$]+\$/.test(t)) return undefined; const d = caixaK(t, 100); d.style.position = 'fixed'; d.style.visibility = 'hidden'; d.style.left = d.style.top = 0; dlg.append(d); const r = d.getBoundingClientRect(); d.remove(); return [+(r.width / 100 + .06).toFixed(3), +(r.height / 100).toFixed(3)]; }
function formula(it) {
  const k = it.c + '|' + it.txt; if (formulas.has(k)) return formulas.get(k); formulas.set(k, '');
  montaFormula(it).then(s => { formulas.set(k, s); pede(); }); return '';
}
async function montaFormula(it) {
  const css = await pedeCss(), d = caixaK(it.txt, 100); d.style.color = it.c; const W = Math.ceil(it.m[0] * 100), H = Math.ceil(it.m[1] * 100);
  // uma imagem SVG não enxerga as fontes da página: vão dentro dela, e só as que a fórmula pode usar
  const x = new XMLSerializer().serializeToString(d), raras = /math(cal|bb|scr|frak|sf|tt|normal|bf|it|rm)|amsrm|text(it|bf|sf|tt)|boldsymbol/.test(x), F = [], pre = css.replace(/@font-face\s*\{[^}]*\}/g, f => { const u = /fonts\/[\w-]+\.woff2/.exec(f)?.[0]; if (u && (/Main-Regular|Math-Italic|Size\d/.test(u) || raras)) F.push([f, u]); return ''; });
  const ff = (await Promise.all(F.map(async ([f, u]) => f.replace(/src:[^;}]*/, `src:url(${await pedeFonte(u)}) format("woff2")`)))).join('');
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><foreignObject width="${W}" height="${H}"><div xmlns="http://www.w3.org/1999/xhtml"><style>${(ff + pre).replace(/&/g, '&amp;').replace(/</g, '&lt;')}</style>${x}</div></foreignObject></svg>`);
}
// tudo o que é imagem pronto antes de gerar a figura
async function prontas(L) { for (const it of L) if (it.m) { const k = it.c + '|' + it.txt; if (!formulas.get(k)) formulas.set(k, await montaFormula(it)); } await Promise.all(L.map(fonteImg).filter(Boolean).map(async s => { const m = imagem(s); try { await m.decode(); } catch (e) { /* imagem estragada: fica de fora */ } })); }

// ---------- a figura: PNG com os traços dentro ----------
const LADO = 2000;          // o Paperleaf reduz o que passa disto, e reduzir apagaria os traços
const CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ n >>> 1 : n >>> 1; return n >>> 0; });
const crc = b => { let c = 0xFFFFFFFF; for (const x of b) c = CRC[(c ^ x) & 255] ^ c >>> 8; return (c ^ 0xFFFFFFFF) >>> 0; };
const enxuga = it => { const n = v => +v.toFixed(2); if (it.t === 's') return { ...it, p: it.p.map(p => [n(p[0]), n(p[1]), +(p[2] ?? .5).toFixed(3), p[3] | 0]) }; if (it.t === 'f') return { ...it, pl: it.pl.map(l => l.map(p => [n(p[0]), n(p[1])])) }; return it; };
async function figura(L) {
  await prontas(L); const P = plano(L), b = P.caixa, m = 18, W = b.w + 2 * m, H = b.h + 2 * m, z = Math.min(2, LADO / Math.max(W, H)), c = tela(Math.min(LADO, Math.ceil(W * z)), Math.min(LADO, Math.ceil(H * z))), x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.setTransform(z, 0, 0, z, (m - b.x) * z, (m - b.y) * z); L.forEach(i => pinta(x, i));
  const blob = await new Promise(r => c.toBlob(r, 'image/png')); if (!blob) throw new Error('faltou memória para gerar a figura');
  const w = Math.round(c.width / z), d = { v: 1, w, q: [b.x - m, b.y - m, c.width / z, c.height / z], L: L.map(enxuga) };
  const png = new Uint8Array(await blob.arrayBuffer()), dados = deflateSync(strToU8(JSON.stringify(d))), k = new Uint8Array(12 + dados.length), v = new DataView(k.buffer);
  v.setUint32(0, dados.length); k.set(strToU8('glDe'), 4); k.set(dados, 8); v.setUint32(8 + dados.length, crc(k.subarray(4, 8 + dados.length)));
  return { blob: new Blob([png.subarray(0, -12), k, png.subarray(-12)], { type: 'image/png' }), w };
}
// os traços de uma figura, ou null se ela não foi desenhada aqui
export async function lerDesenho(blob) {
  try {
    if (!blob || blob.size < 60) return null;
    const cab = new Uint8Array(await blob.slice(0, 8).arrayBuffer()); if (cab[0] !== 137 || cab[1] !== 80) return null;
    // anda pelos blocos sem ler a imagem inteira
    for (let i = 8; i + 12 <= blob.size;) {
      const h = new Uint8Array(await blob.slice(i, i + 8).arrayBuffer()), n = new DataView(h.buffer).getUint32(0), t = strFromU8(h.subarray(4));
      if (t === 'glDe') { const d = JSON.parse(strFromU8(inflateSync(new Uint8Array(await blob.slice(i + 8, i + 8 + n).arrayBuffer())))); return d.v === 1 && Array.isArray(d.L) ? { ...d, L: d.L.filter(it => it.t !== 'i' || /^data:image\//.test(it.src)) } : null; }
      if (t === 'IEND') return null; i += 12 + n;
    }
  } catch (e) { console.warn('desenho', e); }
  return null;
}
export const temAnimacao = d => !!d?.L.some(it => it.an);

// ---------- animação ----------
// it.an: { id (o mesmo em tudo que anda junto), k, v (velocidade), p e vai (caminho) }
// k: traca (o traço se desenha), surge, cam (caminho), gira, oscx, oscy, pulsa
const PER = [4000, 2000, 1000], ENTRA = { traca: 1, surge: 1 };
function plano(L) {
  const G = new Map(), ent = []; let E = 0;
  L.forEach((it, i) => {
    const a = it.an; if (!a) return; let g = G.get(a.id); if (!g) G.set(a.id, g = { a, its: [], ini: 0 }); g.its.push(it);
    if (!ENTRA[a.k]) return; const f = [2, 1, .5][a.v ?? 1];
    if (a.k === 'surge') { if (g.its.length === 1) { g.ini = E; g.dur = 700 * f; E += g.dur; } ent[i] = [g.ini, g.dur]; }
    else { const p = it.t === 's' ? it.p[it.p.length - 1][3] || 500 : it.t === 'f' ? 700 : 450, d = Math.max(200, Math.min(1500, p)) * f; ent[i] = [E, d]; E += d + 60; }
  });
  const gira = [...G.values()].filter(g => !ENTRA[g.a.k]);
  for (const g of G.values()) { const b = caixa(g.its); g.X = b.x + b.w / 2; g.Y = b.y + b.h / 2; g.b = b; }
  const mov = (g, t) => {
    const { a, b } = g, T = PER[a.v ?? 1], f = t % T / T, o = Math.sin(2 * Math.PI * f), A = Math.max(12, Math.min(90, .35 * Math.max(b.w, b.h)));
    if (a.k === 'gira') return [0, 0, 2 * Math.PI * f, 1]; if (a.k === 'oscx') return [A * o, 0, 0, 1]; if (a.k === 'oscy') return [0, A * o, 0, 1]; if (a.k === 'pulsa') return [0, 0, 0, 1 + .22 * o];
    const p = a.p, u = (a.vai ? f < .5 ? 2 * f : 2 - 2 * f : f) * p[p.length - 1][2]; let i = 1; while (i < p.length - 1 && p[i][2] < u) i++;
    const q = p[i - 1], r = p[i], k = r[2] > q[2] ? Math.min(1, (u - q[2]) / (r[2] - q[2])) : 1; return [q[0] + (r[0] - q[0]) * k, q[1] + (r[1] - q[1]) * k, 0, 1];
  };
  // a figura tem de caber o movimento inteiro
  const C = [caixa(L)]; for (const g of gira) for (let j = 0; j < 32; j++) { const [dx, dy, r, s] = mov(g, j / 32 * PER[g.a.v ?? 1]), c = Math.cos(r), n = Math.sin(r), P = [[g.b.x, g.b.y], [g.b.x + g.b.w, g.b.y], [g.b.x, g.b.y + g.b.h], [g.b.x + g.b.w, g.b.y + g.b.h]].map(([x, y]) => [g.X + dx + s * ((x - g.X) * c - (y - g.Y) * n), g.Y + dy + s * ((x - g.X) * n + (y - g.Y) * c)]), X = P.map(q => q[0]), Y = P.map(q => q[1]); C.push({ x: Math.min(...X), y: Math.min(...Y), w: Math.max(...X) - Math.min(...X), h: Math.max(...Y) - Math.min(...Y) }); }
  const x = Math.min(...C.map(c => c.x)), y = Math.min(...C.map(c => c.y)), box = { x, y, w: Math.max(...C.map(c => c.x + c.w)) - x, h: Math.max(...C.map(c => c.y + c.h)) - y };
  // desenha o instante t; devolve false quando já acabou (o que se repete não acaba nunca)
  const quadro = (c, t) => {
    L.forEach((it, i) => {
      const e = ent[i]; if (e) { const f = (t - e[0]) / e[1]; if (f > 0) { c.save(); if (it.an.k === 'surge') c.globalAlpha = Math.min(1, f); pinta(c, it, it.an.k === 'surge' ? 1 : Math.min(1, f), it.an.k === 'surge'); c.restore(); } return; }
      if (!it.an) return pinta(c, it); const g = G.get(it.an.id), [dx, dy, r, s] = mov(g, t); c.save(); c.translate(g.X + dx, g.Y + dy); c.rotate(r); c.scale(s, s); c.translate(-g.X, -g.Y); pinta(c, it); c.restore();
    });
    return gira.length > 0 || t < E + 300;
  };
  return { caixa: box, quadro, ciclo: E ? E + (gira.length ? 4000 : 1500) : 4000 };
}

// GIF que se repete, no tamanho da figura
export async function gifDoDesenho(d, conta) {
  await prontas(d.L); const P = plano(d.L), q = d.q || [P.caixa.x - 18, P.caixa.y - 18, P.caixa.w + 36, P.caixa.h + 36], z = Math.min(1.5, 800 / Math.max(q[2], q[3])), c = tela(q[2] * z, q[3] * z), x = c.getContext('2d', { willReadFrequently: true }), cs = P.ciclo > 9000 ? 8 : 5;
  return gif(c.width, c.height, Math.round(P.ciclo / 10 / cs), cs, i => { x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.setTransform(z, 0, 0, z, -q[0] * z, -q[1] * z); P.quadro(x, i * cs * 10); return x.getImageData(0, 0, c.width, c.height).data; }, conta);
}

// na nota: a figura fica parada, com um botão de tocar por cima
export function botaoTocar(img, d) {
  estilo(); let cx0 = img.closest('.dsn-tq'); if (cx0) return;
  // no Paperleaf a figura já vem numa moldura; no Glaux ela ganha uma
  cx0 = img.closest('.mdfig'); if (cx0) cx0.classList.add('dsn-tq'); else { cx0 = document.createElement('span'); cx0.className = 'dsn-tq so'; img.before(cx0); cx0.append(img); }
  const b = document.createElement('button'); b.type = 'button'; b.className = 'dsn-pl'; b.title = 'Tocar a animação'; b.setAttribute('aria-label', b.title); b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5l11 7-11 7z"/></svg>'; cx0.append(b);
  let c = null; const pausa = () => { c?.remove(); c = null; cx0.classList.remove('on'); };
  const toca = async e => {
    e.preventDefault(); e.stopPropagation(); if (c) return pausa();
    const eu = c = document.createElement('canvas'), x = c.getContext('2d'), P = plano(d.L), q = d.q; await prontas(d.L); if (c !== eu) return; cx0.append(c); cx0.classList.add('on'); const t0 = performance.now();
    eu.onclick = toca; eu.onmousedown = eu.onpointerdown = v => v.stopPropagation();
    const anda = t => {
      if (c !== eu) return; if (!eu.isConnected || !img.isConnected) return pausa();
      const r = Math.min(2, devicePixelRatio || 1), a = img.getBoundingClientRect(), o = cx0.getBoundingClientRect(), W = Math.round(a.width * r), H = Math.round(a.height * r); if (!W) return pausa();
      if (a.bottom > 0 && a.top < innerHeight) {
        if (eu.width !== W || eu.height !== H) { eu.width = W; eu.height = H; } Object.assign(eu.style, { left: a.left - o.left + 'px', top: a.top - o.top + 'px', width: a.width + 'px', height: a.height + 'px' });
        x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); const z = Math.min(W / q[2], H / q[3]); x.setTransform(z, 0, 0, z, (W - q[2] * z) / 2 - q[0] * z, (H - q[3] * z) / 2 - q[1] * z);
        x.beginPath(); x.rect(...q); x.save(); x.clip(); const vai = P.quadro(x, Math.max(0, t - t0)); x.restore(); if (!vai) return pausa();
      } requestAnimationFrame(anda);
    }; requestAnimationFrame(anda);
  };
  b.addEventListener('click', toca); for (const x of ['mousedown', 'pointerdown']) b.addEventListener(x, e => e.stopPropagation());
}

// ---------- o botão Animar ----------
const EF = [['gira', 'Girar'], ['oscx', 'Oscilar ↔'], ['oscy', 'Oscilar ↕'], ['pulsa', 'Pulsar'], ['surge', 'Aparecer'], ['traca', 'Traço se desenha']];
let toca0 = null, esc0 = null, ult = null, tDic = 0;
const dic = t => { const e = $('.dsn-dic'); e.hidden = !t; e.textContent = t; clearTimeout(tDic); if (t) tDic = setTimeout(() => { e.hidden = true; }, 7000); };
const noQuadro = u => { const b = caixa(selL()), m = 14 / V.z; return b && u[0] > b.x - m && u[0] < b.x + b.w + m && u[1] > b.y - m && u[1] < b.y + b.h + m; };
function opAnim() {
  const a = selL()[0]?.an, tem = L.some(q => q.an), B = (x, v, t, on, c = '') => `<button class="o ${c}" data-a="${x}" data-v="${v}"${on === undefined ? '' : ` aria-pressed="${!!on}"`}>${t}</button>`;
  const ver = tem ? B('ver', '', toca0 ? '■ Parar' : '▶ Ver', undefined, 'v') + B('gif', '', 'Salvar GIF') + '<hr>' : '';
  if (!S.length) return ver + '<span class="m">Contorne o que quer animar, ou toque nele.</span>' + (L.length ? '<hr>' + B('tudo', '', 'Desenhar tudo sozinho') : '') + (tem ? B('limpa', '', 'Tirar todas', undefined, 'd') : '');
  return ver + B('cam', '', 'Caminho', a?.k === 'cam') + EF.map(([k, n]) => B('ef', k, n, a?.k === k)).join('') + (a ? '<hr>' + (a.k === 'cam' ? B('vai', '', a.vai ? 'Vai e volta' : 'Recomeça') : '') + ['Devagar', 'Normal', 'Rápido'].map((n, i) => B('vel', i, n, (a.v ?? 1) === i)).join('') + B('tira', '', 'Tirar animação', undefined, 'd') : '');
}
const comAn = f => { poe(L.map((q, i) => S.includes(i) ? f(q) : q), S); opcoes(); };
const semAn = q => { const { an, ...r } = q; return r; };
function vejo() { if (!L.some(q => q.an)) return; toca0 = { p: plano(L), t0: performance.now() }; $('.dsn-sb').hidden = true; opcoes(); pede(); }
function para() { if (!toca0) return; toca0 = null; opcoes(); pede(); }
function fazCaminho(p) {
  const b = caixa(p.map(q => ({ t: 's', w: 0, p: [q] }))), z = p[p.length - 1], T = Math.max(b.w, b.h), fecha = Math.hypot(z[0], z[1]) < .22 * T, id = novoId(); if (fecha) p = [...p, [0, 0, z[2] + 60]];
  comAn(q => ({ ...q, an: { id, k: 'cam', v: q.an?.v ?? 1, p: p.map(q => [+q[0].toFixed(2), +q[1].toFixed(2), q[2]]), vai: !fecha } })); vejo();
}
async function acaoAnim(a, v) {
  if (a === 'ver') return toca0 ? para() : vejo(); para();
  if (a === 'cam') return dic('Arraste o elemento pelo caminho que ele vai repetir.');
  if (a === 'tudo') { const id = novoId(); poe(L.map(q => q.an ? q : { ...q, an: { id, k: 'traca', v: 1 } })); opcoes(); return vejo(); }
  if (a === 'limpa') { poe(L.map(semAn)); return opcoes(); } if (a === 'tira') return comAn(semAn);
  if (a === 'gif') { const L0 = L; dic('Gerando o GIF…'); try { const b = await gifDoDesenho({ L: L0 }, f => dic('Gerando o GIF… ' + Math.round(f * 100) + '%')); const r = await op.pega.salvar(b, 'desenho-' + new Date().toLocaleString('sv').replace(/\D/g, '').slice(0, 14) + '.gif'); dic(r && r.ok === false ? 'O GIF não foi salvo.' : 'GIF salvo.'); } catch (e) { console.error(e); dic('Não consegui gerar o GIF: ' + e.message); } return; }
  if (a === 'ef') { const id = novoId(); comAn(q => ({ ...q, an: { id, k: v, v: q.an?.v ?? 1 } })); } else if (a === 'vel') comAn(q => ({ ...q, an: { ...q.an, v: +v } })); else if (a === 'vai') comAn(q => ({ ...q, an: { ...q.an, vai: !q.an.vai } }));
  vejo();
}
// mostra por onde passa o que tem caminho
function trilhas() { const F = new Set(); for (const q of L) { const a = q.an; if (!a || F.has(a.id)) continue; F.add(a.id); const b = caixa(L.filter(x => x.an?.id === a.id)), X = b.x + b.w / 2, Y = b.y + b.h / 2; cx.save(); cx.strokeStyle = '#B98A12'; cx.lineWidth = 1.5 / V.z; cx.setLineDash([3 / V.z, 5 / V.z]); if (a.p) { cx.beginPath(); a.p.forEach((p, i) => i ? cx.lineTo(X + p[0], Y + p[1]) : cx.moveTo(X, Y)); cx.stroke(); } else { const m = 5 / V.z; cx.strokeRect(b.x - m, b.y - m, b.w + 2 * m, b.h + 2 * m); } cx.restore(); } }

// ---------- laço inteligente: o que está inteiro dentro vai; na dúvida, pergunta ----------
const densa = (l, k) => { const d = [l[0]]; for (let i = 1; i < l.length; i++) { const a = l[i - 1], q = l[i], n = Math.ceil(Math.hypot(q[0] - a[0], q[1] - a[1]) / k); for (let j = 1; j < n; j++) d.push(q.map((v, z) => a[z] + (v - a[z]) * j / n)); d.push(q); } return d; };
const quanto = (it, g) => { const P = linhas(it).length ? linhas(it).flatMap(l => densa(l, 4 / V.z)) : cantos(it).slice(1).concat(cantos(it).slice(0, 1)); return P.filter(p => dentro(p, g)).length / P.length; };
function pegaLaco(g) {
  const C = L.flatMap((it, i) => { const q = quanto(it, g); return q > .03 ? [[i, q]] : []; }), int = C.filter(c => c[1] >= .9).map(c => c[0]), par = C.filter(c => c[1] < .9);
  ult = { g, C }; if (op.fer !== 'anim') { S = C.filter(c => c[1] >= .6).map(c => c[0]); return; }
  S = int; if (par.length) escolhe();
}
const podeEscolher = () => !!ult && ult.C.length > 1 && !esc0;
// traços do mesmo tipo e cor que se encostam contam como um elemento só (uma palavra, um símbolo)
function elementos(C) {
  const B = i => caixa([L[i]]), E = [];
  for (const [i, q] of C) {
    const a = L[i], b = B(i), e = q >= .9 && a.t === 's' && E.find(e => e.q >= .9 && L[e.its[0]].t === 's' && L[e.its[0]].k === a.k && L[e.its[0]].c === a.c && e.its.some(j => { const c = B(j), m = 6; return b.x < c.x + c.w + m && c.x < b.x + b.w + m && b.y < c.y + c.h + m && c.y < b.y + b.h + m; }));
    if (e) e.its.push(i); else E.push({ its: [i], q });
  } return E;
}
function escolhe() {
  if (!ult) return; const Q = elementos(ult.C), on = new Set(S.length ? S : Q.reduce((a, b) => b.q > a.q ? b : a).its);
  esc0 = { Q, on, corta: false }; const e = $('.dsn-es'); e.hidden = false;
  e.innerHTML = `<b>${op.fer === 'anim' ? 'O que você quer animar?' : 'O que você quer selecionar?'}</b> <small>${Q.length > 1 ? 'O laço pegou mais de um elemento. Toque nos que quer, aqui ou no desenho.' : 'Só uma parte dele está dentro do laço.'}</small><div class="l"></div><div class="f"><label><input type="checkbox">Só o pedaço de dentro do laço</label><button class="b p">Pronto</button></div>`;
  Q.forEach((q, n) => { const it = L[q.its[0]], b = document.createElement('button'), c = tela(168, 112), x = c.getContext('2d'), k = caixa(q.its.map(i => L[i])), z = Math.min(150 / (k.w || 1), 96 / (k.h || 1), 3); b.type = 'button'; b.dataset.q = n; x.setTransform(z, 0, 0, z, 84 - (k.x + k.w / 2) * z, 56 - (k.y + k.h / 2) * z); q.its.forEach(i => pinta(x, L[i])); b.append(c, it.n || (it.t === 'x' ? '“' + it.txt.slice(0, 18) + '”' : it.t === 'i' ? 'Imagem' : { pen: 'Caneta', brush: 'Pincel', mark: 'Marcador' }[it.k] || 'Forma')); if (q.q < .9) { const s = document.createElement('small'); s.textContent = 'só uma parte no laço'; b.append(s); } e.querySelector('.l').append(b); });
  e.onclick = v => { const b = v.target.closest('button'); if (!b) return; if (b.dataset.q) { const q = Q[+b.dataset.q], tem = q.its.every(i => on.has(i)); q.its.forEach(i => tem ? on.delete(i) : on.add(i)); marca(); } else { S = [...on].sort((a, b) => a - b); const corta = e.querySelector('input').checked; esc0 = null; e.hidden = true; if (corta) cortaNoLaco(); opcoes(); pede(); if (op.fer === 'anim' && S.length) dic('Agora arraste para dar um caminho, ou escolha um efeito em cima.'); } };
  marca();
}
function marca() { const { Q, on } = esc0, e = $('.dsn-es'); e.querySelectorAll('[data-q]').forEach(b => b.setAttribute('aria-pressed', String(Q[+b.dataset.q].its.every(i => on.has(i))))); e.querySelector('label').style.visibility = Q.some(q => q.q < .9 && linhas(L[q.its[0]]).length && on.has(q.its[0])) ? '' : 'hidden'; e.querySelector('.b.p').disabled = !on.size; pede(); }
function alterna(i) { if (i < 0) return; const q = esc0.Q.find(q => q.its.includes(i))?.its || [i], tem = esc0.on.has(i); q.forEach(j => tem ? esc0.on.delete(j) : esc0.on.add(j)); marca(); }
function fimEsc() { if (!esc0) return; esc0 = null; $('.dsn-es').hidden = true; pede(); }
function cortaNoLaco() {
  const n = [], s = [], g = ult.g;
  L.forEach((it, i) => {
    const P = S.includes(i) ? linhas(it) : [], D = [], F = []; if (!P.length || quanto(it, g) >= .9) { if (S.includes(i)) s.push(n.length); n.push(it); return; }
    for (const l of P) { let c = [], em = null; for (const q of densa(l, 2)) { const d = dentro(q, g); if (em !== null && d !== em) { c.push(q); (em ? D : F).push(c); c = []; } em = d; c.push(q); } if (c.length > 1) (em ? D : F).push(c); }
    const poeP = (R, sel) => { if (!R.length) return; if (it.t === 'f') { if (sel) s.push(n.length); n.push({ ...it, pl: R }); } else R.forEach(p => { if (sel) s.push(n.length); n.push({ ...it, p }); }); }; poeP(F, false); poeP(D, true);
  }); poe(n, s); ult = null;
}

// ---------- rascunho: se o aparelho fechar o app no meio, o desenho volta ----------
let tRas = 0, base = null, fimDe = null;
const bd = () => new Promise((ok, erro) => { const r = indexedDB.open('desenho-rascunho', 1); r.onupgradeneeded = () => r.result.createObjectStore('r'); r.onsuccess = () => ok(r.result); r.onerror = () => erro(r.error); });
async function ras(modo, f) { try { const d = await bd(); return await new Promise((ok, erro) => { const t = d.transaction('r', modo), q = f(t.objectStore('r')); t.oncomplete = () => { ok(q.result); d.close(); }; t.onerror = () => { erro(t.error); d.close(); }; }); } catch (e) { return null; } }
function guardaRascunho() { clearTimeout(tRas); tRas = setTimeout(() => { if (dlg.open) ras('readwrite', s => s.put({ L, base, em: Date.now() }, op.pega.app)); }, 700); }
const limpaRascunho = () => { clearTimeout(tRas); return ras('readwrite', s => s.delete(op.pega.app)); };

const pergunta = (t, p, sim, nao) => new Promise(ok => { const e = $('.dsn-pg'); e.hidden = false; e.innerHTML = `<div><b>${esc(t)}</b><p>${esc(p)}</p><div><button class="b" data-r="">${esc(nao)}</button><button class="b p" data-r="1">${esc(sim)}</button></div></div>`; e.onclick = v => { const b = v.target.closest('[data-r]'); if (!b) return; e.hidden = true; e.onclick = null; ok(!!b.dataset.r); }; e.querySelector('button').focus(); });
function volta() { if (!$('.dsn-pg').hidden) $('.dsn-pg [data-r=""]').click(); else if (T) { T.e.remove(); T = null; } else if (toca0) para(); else if (esc0) fimEsc(); else if (!$('.dsn-fp').hidden) $('.dsn-fp').hidden = true; else if (S.length) { S = []; opcoes(); pede(); } else E.sair(); }
// botão voltar do Android; true = era daqui
export function voltarDesenho() { if (!dlg?.open) return false; volta(); return true; }
async function fecha(r) { if (r === null) await limpaRascunho(); const f = fimDe; fimDe = null; toca0 = null; dlg.close(); f?.(r); }
async function conclui() { if (!L.length) return; para(); const b = $('[data-e=ok]'); b.disabled = true; try { const r = await figura(L); r.pronto = limpaRascunho; await fecha(r); } catch (e) { console.error(e); dic('Não consegui gerar a figura: ' + e.message); b.disabled = false; } }

// ---------- tela cheia ----------
const FER = [['pen', 'Caneta'], ['brush', 'Pincel'], ['mark', 'Marcador'], ['era', 'Borracha'], ['laco', 'Laço'], ['forma', 'Formas'], ['texto', 'Texto'], ['img', 'Imagem'], ['anim', 'Animar']];
const ESP = { pen: [1.5, 2.5, 4, 7], brush: [5, 9, 16, 28], mark: [12, 20, 32], forma: [1.5, 2.5, 4, 7], texto: [18, 24, 34, 48], era: [8, 16, 30] };
const op = { fer: 'pen', cor: CORES[0], marca: MARCAS[0], esp: { pen: 2.5, brush: 9, mark: 20, forma: 2.5, texto: 24, era: 16 }, modo: 'traco', papel: 1, forma: 'seta', caneta: false };
let L = [], ini = L, hist = [], fut = [], S = [], V = { x: 0, y: 0, z: 1 }, ato = null, laco = null, cur = null, fim = null, raf = 0;
const pede = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; if (dlg?.open) desenha(); }); };
const poe = (n, s = []) => { hist.push(L); fut = []; L = n; S = s; pede(); barras(); guardaRascunho(); };
const selL = () => S.map(i => L[i]).filter(Boolean);
const tam = () => { const r = $('.dsn-ec').getBoundingClientRect(); return [r.width, r.height]; };
function inteiro() { const b = caixa(L), [w, h] = tam(); if (!b) V = { x: 0, y: 0, z: 1 }; else { const z = Math.min(1.6, (w - 60) / b.w, (h - 110) / b.h); V = { z, x: w / 2 - (b.x + b.w / 2) * z, y: h / 2 - (b.y + b.h / 2) * z }; } pede(); }
const zoom = (k, x, y) => { const [w, h] = tam(); x ??= w / 2; y ??= h / 2; const z = Math.min(8, Math.max(.15, V.z * k)); k = z / V.z; V = { z, x: x - (x - V.x) * k, y: y - (y - V.y) * k }; pede(); };
function barras() { $('[data-e=des]').disabled = !hist.length; $('[data-e=ref]').disabled = !fut.length; $('.dsn-vz').hidden = !!L.length; const mo = $('[data-e=mao]'); mo.hidden = !visto && !op.pega?.soCaneta; mo.setAttribute('aria-pressed', String(op.caneta)); mo.title = op.caneta ? 'O dedo move a folha. Toque para ele desenhar' : 'O dedo desenha. Toque para ele mover a folha'; mo.setAttribute('aria-label', mo.title); $('[data-e=ok]').disabled = !L.length; }
function desenha() {
  const [w, h] = tam(), r = devicePixelRatio || 1; if (cv.width !== Math.round(w * r) || cv.height !== Math.round(h * r)) { cv.width = Math.round(w * r); cv.height = Math.round(h * r); }
  cx.setTransform(r, 0, 0, r, 0, 0); cx.fillStyle = '#fff'; cx.fillRect(0, 0, w, h);
  if (op.papel) { let g = 24 * V.z; while (g < 13) g *= 2; cx.beginPath(); const a = (V.x % g + g) % g, b = (V.y % g + g) % g; if (op.papel === 1) { cx.strokeStyle = '#E3EAF1'; cx.lineWidth = 1; for (let x = a; x < w; x += g) { cx.moveTo(x, 0); cx.lineTo(x, h); } for (let y = b; y < h; y += g) { cx.moveTo(0, y); cx.lineTo(w, y); } cx.stroke(); } else { cx.fillStyle = '#B4C1CE'; for (let x = a; x < w; x += g) for (let y = b; y < h; y += g) cx.fillRect(x - 1, y - 1, 2, 2); } }
  cx.setTransform(r * V.z, 0, 0, r * V.z, r * V.x, r * V.y); 
  if (toca0) { const t = performance.now() - toca0.t0; if (!toca0.p.quadro(cx, t)) para(); else pede(); return; }
  const E0 = esc0; L.forEach((it, i) => { if (E0 && !E0.on.has(i)) { cx.save(); cx.globalAlpha = .22; pinta(cx, it, 1, true); cx.restore(); } else pinta(cx, it); }); if (cur) pinta(cx, cur);
  if (op.fer === 'anim') trilhas();
  cx.lineWidth = 1.5 / V.z; cx.strokeStyle = '#B98A12'; const sb = $('.dsn-sb');
  if (laco) { cx.setLineDash([6 / V.z, 5 / V.z]); cx.beginPath(); laco.forEach((p, i) => i ? cx.lineTo(...p) : cx.moveTo(...p)); cx.stroke(); cx.setLineDash([]); }
  const b = S.length && !esc0 ? caixa(selL()) : null; sb.hidden = !b || !!ato; const an = op.fer === 'anim'; for (const k of ['dup', 'frente', 'del']) $(`[data-e=${k}]`).hidden = an; $('[data-e=quais]').hidden = !podeEscolher(); if (an && !podeEscolher()) sb.hidden = true;
  if (b) { const q = alcas(b); cx.strokeRect(q.x, q.y, q.w, q.h); cx.fillStyle = '#fff'; if (!an) for (const p of [q.tam, q.gira]) { cx.beginPath(); cx.arc(...p, 9 / V.z, 0, 7); cx.fill(); cx.stroke(); } if (!an) { cx.beginPath(); cx.moveTo(q.gira[0], q.gira[1] + 9 / V.z); cx.lineTo(q.gira[0], q.y); cx.stroke(); cx.beginPath(); cx.arc(...q.gira, 4 / V.z, .5, 5.6); cx.stroke(); } if (!sb.hidden) { const l = sb.offsetWidth, t = (q.y + q.h) * V.z + V.y + 16; sb.style.left = Math.max(6, Math.min(w - l - 6, (q.x + q.w / 2) * V.z + V.x - l / 2)) + 'px'; sb.style.top = Math.max(50, Math.min(h - 106, t)) + 'px'; } }
  if (op.fer === 'era' && ato?.era) { cx.strokeStyle = '#6b7a89'; cx.beginPath(); cx.arc(...ato.u, op.esp.era / V.z, 0, 7); cx.stroke(); }
  $('.zn').textContent = Math.round(V.z * 100) + '%';
}
const alcas = b => { const m = 8 / V.z, q = { x: b.x - m, y: b.y - m, w: b.w + 2 * m, h: b.h + 2 * m }; q.tam = [q.x + q.w, q.y + q.h]; q.gira = [q.x + q.w / 2, q.y - 30 / V.z]; return q; };
function opcoes() {
  const f = op.fer, E = ESP[f], mk = f === 'mark'; $('.dsn-ef').innerHTML = FER.map(([k, n]) => `<button data-f="${k}" aria-pressed="${k === f}" aria-label="${n}" title="${n}">${ic(k)}<span>${n}</span></button>`).join('');
  const cor = c => `<button class="cor" data-c="${c}" aria-label="Cor ${c}" aria-pressed="${c === (mk ? op.marca : op.cor)}"><i style="background:${c}"></i></button>`;
  const esp = E ? E.map(e => `<button class="esp" data-w="${e}" aria-label="Tamanho ${e}" aria-pressed="${op.esp[f] === e}">${f === 'texto' ? `<b style="font-size:${10 + e / 3}px">A</b>` : f === 'era' ? `<i style="width:${6 + e * .8}px;height:${6 + e * .8}px;border-radius:50%"></i>` : `<i style="height:${Math.min(22, Math.max(1.5, e * .75))}px"></i>`}</button>`).join('') : '';
  const cores = (mk ? MARCAS : CORES).map(cor).join('') + (mk ? '' : `<input type="color" class="oc" value="${op.cor}" aria-label="Outra cor" title="Outra cor">`);
  $('.dsn-eo').innerHTML = f === 'era' ? `<button class="o" data-m="traco" aria-pressed="${op.modo === 'traco'}">Traço inteiro</button><button class="o" data-m="area" aria-pressed="${op.modo === 'area'}">Só onde passa</button><hr>${esp}` : f === 'laco' ? `${cores}<hr><span class="m">Contorne o que quer mover, ou toque nele. A cor muda o que está no laço.</span>` : f === 'anim' ? opAnim() : f === 'forma' ? `<button class="o" data-m="formas" aria-pressed="true">${esc(SH(op.forma).label)}</button><hr>${cores}<hr>${esp}` : cores + '<hr>' + esp;
}
const corSel = () => { if (op.fer === 'laco' && S.length) poe(L.map((x, i) => S.includes(i) && x.t !== 'i' ? { ...x, c: op.cor } : x), S); };
function painel() { const p = $('.dsn-fp'); p.hidden = !p.hidden; if (p.hidden || p.firstChild) return; p.innerHTML = `<header>Escolha a forma e arraste na página<button class="t" data-x aria-label="Fechar" style="width:44px;height:44px">${ic('x')}</button></header>` + [...SHAPE_CATS, ...minhas.cats].map(([k, n], i) => `<details data-k="${k}"${i ? '' : ' open'}><summary>${esc(n)}</summary><div class="gr"></div></details>`).join(''); const enche = d => { const g = d.querySelector('.gr'); if (d.open && !g.firstChild) g.innerHTML = [...SHAPES, ...minhas.itens].filter(s => s.cat === d.dataset.k).map(s => `<button data-s="${esc(s.id)}">${s.kind === 'uimg' ? `<img alt="" src="${s._src}" style="width:56px;height:44px;object-fit:contain">` : shapePreview(s)}${esc(s.label)}</button>`).join(''); }; p.querySelectorAll('details').forEach(d => { d.ontoggle = () => enche(d); enche(d); }); p.onclick = e => { const s = e.target.closest('[data-s]'); if (s) { op.forma = s.dataset.s; opcoes(); } if (s || e.target.closest('[data-x]')) p.hidden = true; }; }
function novaImg(src, w, h) { const [W, H] = tam(), k = Math.min(1, W * .6 / V.z / w, H * .6 / V.z / h); op.fer = 'laco'; poe([...L, { t: 'i', src, x: (W / 2 - V.x) / V.z, y: (H / 2 - V.y) / V.z, w: w * k, h: h * k, r: 0 }], [L.length]); opcoes(); }
async function arq(f) {
  if (!f) return; if (!f.type?.startsWith('image/')) return dic('Este arquivo não é uma imagem.');
  try {
    const m = await cheia(URL.createObjectURL(f)), k = Math.min(1, 1600 / Math.max(m.naturalWidth, m.naturalHeight)), c = tela(m.naturalWidth * k, m.naturalHeight * k);
    c.getContext('2d').drawImage(m, 0, 0, c.width, c.height); URL.revokeObjectURL(m.src);
    const src = /jpe?g/.test(f.type) ? c.toDataURL('image/jpeg', .86) : c.toDataURL('image/webp', .92); imgs.set(src, await cheia(src)); novaImg(src, c.width, c.height);
  } catch (e) { dic('Não consegui abrir esta imagem.'); }
}

// texto: escrito no lugar
let T = null;
function abreTx(u, i) { const o = L[i], h = o?.h || op.esp.texto, x = o ? o.x - larg(o) / 2 : u[0], y = o?.y ?? u[1], e = document.createElement('input'); e.className = 'dsn-tx'; e.value = o?.txt || ''; e.setAttribute('aria-label', 'Texto do desenho'); e.autocomplete = 'off'; e.style.cssText = `left:${x * V.z + V.x - 4}px;top:${(y - h * .65) * V.z + V.y}px;font-size:${Math.max(16, h * V.z)}px;color:${o?.c || op.cor}`; $('.dsn-ec').append(e); T = { e, i, x, y, h }; e.onkeydown = k => { k.stopPropagation(); if (k.key === 'Enter') fecTx(); if (k.key === 'Escape') { T = null; e.remove(); } }; setTimeout(() => e.focus()); }
function fecTx() { if (!T) return; const { e, i, x, y, h } = T, v = e.value.trim(); T = null; e.remove(); const o = L[i]; if (o) { if (v !== o.txt) poe(v ? L.map((q, j) => { if (j !== i) return q; const n = { ...o, txt: v }; n.m = medir(v); n.x = x + larg(n) / 2; return n; }) : L.filter((_, j) => j !== i)); } else if (v) { const n = { t: 'x', txt: v, x, y, h, c: op.cor, r: 0, m: medir(v) }; n.x += larg(n) / 2; poe([...L, n]); } }

// ---------- caneta, dedo e mouse ----------
const dentro = (p, g) => { let r = false; for (let i = 0, j = g.length - 1; i < g.length; j = i++) { const [a, b] = g[i], [c, d] = g[j]; if (b > p[1] !== d > p[1] && p[0] < (c - a) * (p[1] - b) / (d - b) + a) r = !r; } return r; };
const dseg = (p, a, b) => { const x = b[0] - a[0], y = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * x + (p[1] - a[1]) * y) / (x * x + y * y || 1))); return Math.hypot(p[0] - a[0] - t * x, p[1] - a[1] - t * y); };
const linhas = it => it.t === 's' ? [it.p] : it.t === 'f' ? it.pl : [];
const toca = (it, p, r) => it.t === 'i' || it.t === 'x' ? dentro(p, cantos(it).slice(1)) : linhas(it).some(l => l.length < 2 ? dseg(p, l[0], l[0]) < r + it.w / 2 : l.some((q, i) => i && dseg(p, l[i - 1], q) < r + it.w / 2));
const achar = (p, so) => { for (let i = L.length - 1; i >= 0; i--) if ((!so || L[i].t === so) && toca(L[i], p, 10 / V.z)) return i; return -1; };
function apaga(p) {
  const r = op.esp.era / V.z; let m = false; const n = [];
  for (const it of L) {
    if (it.t === 'i' || !toca(it, p, r)) { n.push(it); continue; } m = true;
    if (op.modo === 'traco' || it.t === 'x') continue;
    const P = []; for (const l of linhas(it)) { let c = []; const d = []; l.forEach((q, i) => { if (i) { const a = l[i - 1], k = Math.ceil(Math.hypot(q[0] - a[0], q[1] - a[1]) / Math.max(2, r / 3)); for (let j = 1; j < k; j++) d.push(q.map((v, z) => a[z] + (v - a[z]) * j / k)); } d.push(q); }); for (const q of d) if (Math.hypot(q[0] - p[0], q[1] - p[1]) < r + it.w / 2) { if (c.length > 1) P.push(c); c = []; } else c.push(q); if (c.length > 1) P.push(c); }
    if (it.t === 's') P.forEach(l => n.push({ ...it, p: l })); else if (P.length) n.push({ ...it, pl: P });
  }
  if (m) { L = n; pede(); }
}
const dedos = new Map(), un = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left - V.x) / V.z, (e.clientY - r.top - V.y) / V.z]; };
const meio = () => { const [a, b] = [...dedos.values()], r = cv.getBoundingClientRect(); return { x: (a[0] + b[0]) / 2 - r.left, y: (a[1] + b[1]) / 2 - r.top, d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1 }; };
const desiste = () => { if (ato?.era) L = ato.L0; if (ato?.L0 && (ato.mov || ato.cam)) L = ato.L0; ato = cur = laco = null; pede(); };
function caixaForma(s, x, y, w, h) {
  const f = caixaForma0(s, x, y, w, h); f.n = s.label; return f;
}
function caixaForma0(s, x, y, w, h) {
  if (s.user && s.aspect) h = Math.abs(w) * s.aspect * (Math.sign(h) || 1);
  if (s.square || s.kind === 'img') { const m = Math.max(Math.abs(w), Math.abs(h)); w = m * (Math.sign(w) || 1); h = m * (Math.sign(h) || 1); } if (s.kind === 'uimg') return { t: 'i', src: s._src, x: x + w / 2, y: y + h / 2, w: Math.abs(w), h: Math.abs(h), r: 0 };
  if (s.kind === 'img') { s._src ||= renderField(s).toDataURL(); return { t: 'i', src: s._src, x: x + w / 2, y: y + h / 2, w: Math.abs(w), h: Math.abs(h), r: 0 }; } if (s.id === 'linha') return { t: 'f', pl: [[[x, y], [x + w, y + h]]], c: op.cor, w: op.esp.forma }; if (s.id === 'seta' || s.id === 'raio') { const a = Math.atan2(h, w), k = Math.min(18, Math.hypot(w, h) * .3), X = x + w, Y = y + h; return { t: 'f', pl: [[[x, y], [X, Y]], [[X - k * Math.cos(a - .45), Y - k * Math.sin(a - .45)], [X, Y], [X - k * Math.cos(a + .45), Y - k * Math.sin(a + .45)]]], c: op.cor, w: op.esp.forma }; } return { t: 'f', pl: placeShape(s, x, y, w, h).map(l => l.map(p => p.slice(0, 2))), c: op.cor, w: op.esp.forma }; }
function solta(e) {
  const cancela = e.type === 'pointercancel'; dedos.delete(e.pointerId); if (ato?.pinca) { if (!dedos.size) ato = null; return; } if (!ato || ato.id !== e.pointerId) return; if (cancela) { desiste(); return; }
  const a = ato; ato = null; const curto = Math.hypot(a.u[0] - a.u0[0], a.u[1] - a.u0[1]) * V.z < 6;
  if (a.era) { const n = L; L = a.L0; if (n !== a.L0) poe(n); } else if (a.mov) { const n = L; L = a.L0; if (a.fez) poe(n, S); }
  else if (a.cam) { L = a.L0; if (a.cam.length > 2) fazCaminho(a.cam); }
  else if (a.tr) { const c = cur; cur = null; poe([...L, c]); }
  else if (a.forma) { const s = a.forma, w = 170 / V.z, c = curto ? caixaForma(s, a.u0[0] - w / 2, a.u0[1] - (s.id === 'linha' || s.id === 'seta' || s.id === 'raio' ? 0 : w * (s.aspect || .8) / 2), w, s.id === 'seta' || s.id === 'raio' || s.id === 'linha' ? 0 : w * (s.aspect || .8)) : cur; cur = null; op.fer = 'laco'; poe([...L, c], [L.length]); opcoes(); }
  else if (a.laco) { const g = laco; laco = null; const i = achar(a.u0); if (g.length > 3 && g.some(q => Math.hypot(q[0] - g[0][0], q[1] - g[0][1]) * V.z > 12)) pegaLaco(g); else { ult = null; const k = L[i]?.an?.id; S = i < 0 ? [] : k && op.fer === 'anim' ? L.flatMap((q, j) => q.an?.id === k ? [j] : []) : [i]; } opcoes(); }
  pede();
}
const E = {
  quais: () => escolhe(), mao: () => { op.caneta = !op.caneta; barras(); },
  des: () => { para(); fimEsc(); if (hist.length) { fut.push(L); L = hist.pop(); S = []; barras(); opcoes(); pede(); guardaRascunho(); } }, ref: () => { para(); fimEsc(); if (fut.length) { hist.push(L); L = fut.pop(); S = []; barras(); opcoes(); pede(); guardaRascunho(); } },
  papel: () => { op.papel = (op.papel + 1) % 3; pede(); }, 'z-': () => zoom(1 / 1.25), 'z+': () => zoom(1.25), z0: inteiro,
  dup: () => { const ids = {}, n = selL().map(x => { const q = muda(x, (a, b) => [a + 24, b + 24]); return q.an ? { ...q, an: { ...q.an, id: ids[q.an.id] ||= novoId() } } : q; }); poe([...L, ...n], n.map((_, i) => L.length + i)); }, del: () => poe(L.filter((_, i) => !S.includes(i))),
  frente: () => { const n = selL(), r = L.filter((_, i) => !S.includes(i)); poe([...r, ...n], n.map((_, i) => r.length + i)); }, ok: () => { fecTx(); fimEsc(); conclui(); },
  sair: async () => { fecTx(); para(); if (L === ini) return fecha(null); if (await pergunta('Sair sem guardar?', 'O que você desenhou agora será perdido.', 'Sair sem guardar', 'Continuar desenhando')) fecha(null); },
};

function estilo() { if (document.getElementById('dsn-css')) return; const s = document.createElement('style'); s.id = 'dsn-css'; s.textContent = CSS + `
.dsn-tq{position:relative}.dsn-tq.so{display:block;width:fit-content;max-width:100%;margin:.4em auto;line-height:0}.dsn-tq.so>img{margin:0!important}.dsn-tq>canvas{position:absolute;cursor:pointer}
button.dsn-pl{position:absolute;left:8px;top:8px;width:44px;height:44px;min-height:0;padding:0;border:1px solid #D1AC3C;border-radius:50%;background:#0F253AE6;display:grid;place-items:center;cursor:pointer;z-index:1}button.dsn-pl svg{width:22px;height:22px;fill:#ECD084;stroke:none}.dsn-tq.on button.dsn-pl{display:none}@media print{button.dsn-pl{display:none}}`; document.head.append(s); }
function liga() {
  estilo(); dlg = document.createElement('dialog'); dlg.className = 'dsn-ed'; dlg.setAttribute('aria-label', 'Desenho em tela cheia'); dlg.innerHTML = CORPO; document.body.append(dlg);
  cv = $('.dsn-ec>canvas'); cx = cv.getContext('2d');
  $('.dsn-eo').addEventListener('input', e => { if (e.target.className === 'oc') { op.cor = e.target.value; corSel(); } });
  $('.dsn-eo').addEventListener('change', e => { if (e.target.className === 'oc') opcoes(); });
  $('.dsn-eo').onclick = e => { const b = e.target.closest('button'); if (!b) return; const d = b.dataset; if (d.c) { op[op.fer === 'mark' ? 'marca' : 'cor'] = d.c; corSel(); } else if (d.w) op.esp[op.fer] = +d.w; else if (d.a) return acaoAnim(d.a, d.v); else if (d.m === 'formas') return painel(); else op.modo = d.m; opcoes(); };
  $('.dsn-ef').onclick = e => { const b = e.target.closest('[data-f]'); if (!b) return; fecTx(); para(); fimEsc(); const f = b.dataset.f; if (f === 'img') { op.pega.imagem().then(arq); return; } if (f !== 'laco' && f !== 'anim' || op.fer !== 'laco' && op.fer !== 'anim') S = []; op.fer = f; dic(''); if (f === 'forma') painel(); else $('.dsn-fp').hidden = true; opcoes(); pede(); };
  cv.addEventListener('pointerdown', e => {
    e.preventDefault(); const abertoTx = !!T; fecTx(); $('.dsn-fp').hidden = true; if (toca0) { para(); return; } if (ato && e.pointerType !== 'touch') { if (e.pointerType === 'pen' && !ato.caneta) { desiste(); dedos.clear(); } else return; }
    try { cv.setPointerCapture(e.pointerId); } catch (x) { }
    if (e.pointerType === 'pen') { visto = Date.now(); if (!op.caneta) { op.caneta = true; barras(); } } else if (e.pointerType === 'touch' && (ato?.caneta || Date.now() - visto < 500)) return;   // a palma da mão não atrapalha a caneta
    if (e.pointerType === 'touch') { dedos.set(e.pointerId, [e.clientX, e.clientY]); if (dedos.size === 2) { desiste(); ato = { pinca: meio() }; return; } if (dedos.size > 2 || ato) return; }
    const u = un(e), base = { id: e.pointerId, u, u0: u, caneta: e.pointerType === 'pen' };
    if (e.button === 1 || op.caneta && e.pointerType === 'touch') { ato = { ...base, pan: [e.clientX, e.clientY] }; return; }
    const f = e.pointerType === 'pen' && (e.buttons & 34 || window.__penBtn === true) ? 'era' : op.fer;
    if (esc0) { alterna(achar(u)); return; }
    if (f === 'era') { ato = { ...base, era: true, L0: L }; apaga(u); }
    else if (f === 'anim' && S.length && noQuadro(u)) ato = { ...base, cam: [[0, 0, 0]], t0: e.timeStamp, L0: L };
    else if (f === 'laco' || f === 'anim') {
      const b = f === 'laco' && S.length && caixa(selL()), q = b && alcas(b), pt = p => q && Math.hypot(u[0] - p[0], u[1] - p[1]) < 22 / V.z;
      if (q && pt(q.gira)) ato = { ...base, mov: 'gira', b, L0: L }; else if (q && pt(q.tam)) ato = { ...base, mov: 'tam', b, q, L0: L }; else if (q && u[0] > q.x && u[0] < q.x + q.w && u[1] > q.y && u[1] < q.y + q.h) ato = { ...base, mov: 'move', b, L0: L };
      else { S = []; laco = [u]; ato = { ...base, laco: true }; }
    } else if (f === 'texto') { if (!abertoTx) { const i = achar(u, 'x'); abreTx(u, i); } return; }
    else if (f === 'forma') ato = { ...base, forma: SH(op.forma) };
    else { cur = { t: 's', k: f, c: f === 'mark' ? op.marca : op.cor, w: op.esp[f], p: [[...u, e.pointerType === 'pen' ? e.pressure : .5, 0]] }; ato = { ...base, tr: true, t0: e.timeStamp }; }
    pede();
  });
  cv.addEventListener('pointermove', e => {
    if (dedos.has(e.pointerId)) dedos.set(e.pointerId, [e.clientX, e.clientY]);
    if (ato?.pinca) { if (dedos.size < 2) return; const a = ato.pinca, b = meio(); V.x += b.x - a.x; V.y += b.y - a.y; zoom(b.d / a.d, b.x, b.y); ato.pinca = b; return; }
    if (e.pointerType === 'pen') visto = Date.now();
    if (!ato || ato.id !== e.pointerId) return; const u = un(e), [x0, y0] = ato.u0;
    if (ato.pan) { V.x += e.clientX - ato.pan[0]; V.y += e.clientY - ato.pan[1]; ato.pan = [e.clientX, e.clientY]; }
    else if (ato.era) { const d = Math.hypot(u[0] - ato.u[0], u[1] - ato.u[1]), k = Math.ceil(d / (op.esp.era / V.z)) || 1; for (let i = 1; i <= k; i++) apaga([ato.u[0] + (u[0] - ato.u[0]) * i / k, ato.u[1] + (u[1] - ato.u[1]) * i / k]); }
    else if (ato.tr) { const co = e.getCoalescedEvents?.() || []; for (const c of co.length ? co : [e]) { const v = un(c), p = cur.p, z = p[p.length - 1], d = Math.hypot(v[0] - z[0], v[1] - z[1]); if (d < .8 / V.z) continue; const ms = Math.round(c.timeStamp - ato.t0), vel = d * V.z / Math.max(1, ms - z[3]); p.push([+v[0].toFixed(2), +v[1].toFixed(2), +(e.pointerType === 'pen' ? c.pressure : Math.max(.15, Math.min(.75, .75 - vel * .22))).toFixed(3), ms]); } }
    else if (ato.laco) laco.push(u);
    else if (ato.cam) { const d = [u[0] - x0, u[1] - y0], z = ato.cam[ato.cam.length - 1]; if (Math.hypot(d[0] - z[0], d[1] - z[1]) > 1 / V.z) ato.cam.push([...d, Math.round(e.timeStamp - ato.t0)]); L = ato.L0.map((q, i) => S.includes(i) ? muda(q, (x, y) => [x + d[0], y + d[1]]) : q); }
    else if (ato.forma) cur = caixaForma(ato.forma, x0, y0, u[0] - x0, u[1] - y0);
    else if (ato.mov) {
      const { b, L0 } = ato, X = b.x + b.w / 2, Y = b.y + b.h / 2; let f, s = 1, a = 0;
      if (ato.mov === 'move') f = (x, y) => [x + u[0] - x0, y + u[1] - y0];
      else if (ato.mov === 'tam') { const dx = ato.q.w, dy = ato.q.h; s = Math.max(.08, ((u[0] - ato.q.x) * dx + (u[1] - ato.q.y) * dy) / (dx * dx + dy * dy)); f = (x, y) => [ato.q.x + (x - ato.q.x) * s, ato.q.y + (y - ato.q.y) * s]; }
      else { a = Math.atan2(u[1] - Y, u[0] - X) + Math.PI / 2; const p = Math.PI / 4, k = Math.round(a / p) * p; if (Math.abs(a - k) < .07) a = k; const c = Math.cos(a), n = Math.sin(a); f = (x, y) => [X + (x - X) * c - (y - Y) * n, Y + (x - X) * n + (y - Y) * c]; }
      L = L0.map((q, i) => S.includes(i) ? muda(q, f, s, a) : q); ato.fez = true;
    }
    ato.u = u; pede();
  });
  cv.addEventListener('pointerup', solta); cv.addEventListener('pointercancel', solta);
  cv.addEventListener('wheel', e => { e.preventDefault(); const r = cv.getBoundingClientRect(); if (e.ctrlKey || !e.shiftKey && !e.deltaX && Math.abs(e.deltaY) >= 50) zoom(Math.exp(-e.deltaY * .0016), e.clientX - r.left, e.clientY - r.top); else { V.x -= e.deltaX; V.y -= e.deltaY; pede(); } }, { passive: false });
  dlg.addEventListener('click', e => { const b = e.target.closest('[data-e]'); if (b) E[b.dataset.e](); });
  // o botão tocado some quando a barra é refeita, e o foco cai na página de baixo: as teclas continuam sendo daqui
  const teclas = e => { e.stopPropagation(); if (T || !$('.dsn-pg').hidden || e.target.matches('input')) return; const k = e.key.toLowerCase(), c = e.ctrlKey || e.metaKey; const f = c && k === 'z' ? (e.shiftKey ? E.ref : E.des) : c && k === 'y' ? E.ref : c && k === 'd' && S.length ? E.dup : (k === 'delete' || k === 'backspace') && S.length ? E.del : k === 'escape' ? volta : null; if (f) { e.preventDefault(); f(); } };
  dlg.addEventListener('keydown', teclas); addEventListener('keydown', e => { if (dlg.open && !dlg.contains(e.target)) teclas(e); }, true);
  const cola = e => { e.stopPropagation(); if (!T && e.clipboardData.files.length) { e.preventDefault(); arq([...e.clipboardData.files][0]); } };
  dlg.addEventListener('paste', cola); addEventListener('paste', e => { if (dlg.open && !dlg.contains(e.target)) cola(e); }, true);
  for (const [k, n] of [['des', ''], ['ref', ''], ['mao', ''], ['papel', '<span class="n">Guias</span>']]) $(`[data-e=${k}]`).innerHTML = ic(k) + n;
  // o que se faz aqui não pode acionar os atalhos do app que está embaixo
  for (const t of ['pointerdown', 'click', 'wheel', 'contextmenu', 'copy', 'cut', 'drop', 'dragover']) dlg.addEventListener(t, e => { e.stopPropagation(); if (/context|dr/.test(t)) e.preventDefault(); });
  dlg.addEventListener('cancel', e => { e.preventDefault(); if (e.target === dlg) volta(); });
  // fechado por fora (o navegador pode forçar): o rascunho fica para a próxima vez
  dlg.addEventListener('close', () => { const f = fimDe; fimDe = null; toca0 = null; f?.(null); });
  new ResizeObserver(() => pede()).observe($('.dsn-ec'));
}
// Abre a tela. o: { app, base (id da figura), desenho (o que lerDesenho devolveu), imagem() → File, salvar(blob, nome), soCaneta, minhas }
// Devolve { blob, w (largura em px), pronto() } ou null. Chame pronto() depois de guardar a nota: só aí o rascunho some.
export async function desenhar(o) {
  if (dlg?.open) return null; if (!dlg) liga(); op.pega = o; base = o.base || null; minhas = o.minhas || { cats: [], itens: [] }; $('.dsn-fp').innerHTML = ''; $('.dsn-fp').hidden = true;
  op.fer = 'pen'; op.caneta = !!o.soCaneta; L = ini = o.desenho?.L || []; hist = []; fut = []; S = []; ult = esc0 = toca0 = ato = cur = laco = null; dedos.clear(); $('.dsn-es').hidden = $('.dsn-pg').hidden = true; dic('');
  dlg.showModal(); const r = new Promise(ok => { fimDe = ok; }); opcoes(); inteiro(); barras(); cv.focus({ preventScroll: true }); pedeCss(); for (const f of ['16px KaTeX_Main', 'italic 16px KaTeX_Math', '16px KaTeX_Size1', '16px KaTeX_Size2']) document.fonts?.load(f).catch(() => {});
  const g = await ras('readonly', s => s.get(o.app));
  if (g?.L?.length && g.base === base && dlg.open && L === ini) { if (await pergunta('Recuperar o desenho?', 'Da última vez, a tela fechou antes de o desenho ir para a nota.', 'Recuperar', 'Descartar')) { poe(g.L); inteiro(); } else await limpaRascunho(); }
  return r;
}
