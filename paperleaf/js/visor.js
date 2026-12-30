// Gráfico em tela cheia, com a legenda embaixo e zoom: roda do mouse, dois dedos, duplo toque, botões e teclado.
import * as S from './store.js';
import { $, esc } from './util.js';
import { rt, pvw } from './md.js';
import { temAnimacao } from './desenhar.js';
import * as Des from './desenho.js';

const box = $('#vis'), MAXK = 12;
let L = [], i = 0, k = 1, x = 0, y = 0, bw = 0, bh = 0, link = false, pal, img, atual = null, editou = () => {};
export const conectar = f => { editou = f; };   // f(imagem, gráfico): abre o desenho
const P = new Map();                        // dedos na tela
let gesto = null, toque = 0;

const ic = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
function montar() {
  box.innerHTML = `<div class="vcab"><span id="vq"></span><button type="button" class="vdes" data-z="desenho" hidden>Editar<span class="n"> desenho</span></button><button type="button" class="vgif" data-z="gif" hidden>GIF</button><button type="button" data-z="menos" aria-label="Diminuir">${ic('M5 12h14')}</button><button type="button" data-z="um" id="vk" aria-label="Voltar ao tamanho da tela">100%</button><button type="button" data-z="mais" aria-label="Aumentar">${ic('M12 5v14M5 12h14')}</button><button type="button" data-z="fechar" aria-label="Fechar" autofocus>${ic('M6 6l12 12M18 6L6 18')}</button></div><div class="vpal"><img alt="" draggable="false"><p class="s" id="vsem" hidden>A imagem ainda não chegou a este aparelho. Sincronize e abra de novo.</p><button type="button" class="vseta" data-z="ant" aria-label="Gráfico anterior">${ic('M15 5l-7 7 7 7')}</button><button type="button" class="vseta" data-z="prox" aria-label="Próximo gráfico">${ic('M9 5l7 7-7 7')}</button></div><div class="vleg" id="vl" tabindex="0"></div>`;
  pal = box.querySelector('.vpal'); img = pal.querySelector('img');
  img.onload = () => { img.style.visibility = ''; caber(); };
  pal.addEventListener('wheel', e => { e.preventDefault(); zoom(k * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016)), e.clientX, e.clientY); }, { passive: false });
  pal.addEventListener('pointerdown', baixou); pal.addEventListener('pointermove', moveu);
  for (const t of ['pointerup', 'pointercancel']) pal.addEventListener(t, soltou);
  new ResizeObserver(() => { if (box.open) caber(); }).observe(pal);
}
export const aberto = () => box.open;
export function fechar() { if (!box.open) return false; box.close(); return true; }
box.addEventListener('close', () => { P.clear(); gesto = null; img.removeAttribute('src'); });

// itens: [{ v, l }], onde v é o gráfico ou "b:imagem" e l é a legenda da imagem solta
export function ver(itens, qual, comLink) {
  if (!pal) montar();
  L = itens; i = Math.max(0, qual); link = comLink;
  if (!box.open) box.showModal();
  mostrar();
}
async function mostrar() {
  const it = L[i], solta = it.v.startsWith('b:'), f = solta ? null : S.get(it.v), a = f && S.get(f.art), b = solta ? it.v.slice(2) : f?.b;
  $('#vq').innerHTML = [f ? `<b>${esc(f.n)}</b>${f.p ? ', ' + esc(S.pgn(f)) : ''}` : '', L.length > 1 ? `${i + 1} de ${L.length}` : ''].filter(Boolean).join(' · ');
  $('#vl').innerHTML = (f ? (f.cap ? `<p>${rt(f.cap)}</p>` : '<p class="s">Sem legenda.</p>') : it.l ? `<p>${rt(it.l)}</p>` : '') + (f ? S.notasDaFig(f).filter(n => n.md).map(n => `<div class="mine att"><small>${S.ehComentario(n) ? 'Seu comentário' : 'Sua nota'}</small><p>${pvw(n.md, 1200)}</p></div>`).join('') : '') + (a ? `<small>${rt(a.t)}. ${esc([S.autoresCurto(a), a.j, a.y].filter(Boolean).join(', '))}</small>${link ? ` <button type="button" class="lk" data-a="art" data-v="${a.id}" data-to="fig-${f.id}" data-ft="${f.auto ? 'auto' : 'meus'}">Abrir a página do artigo</button>` : ''}` : '');
  $('#vl').hidden = !$('#vl').innerHTML; $('#vl').scrollTop = 0;
  box.querySelector('[data-z=ant]').hidden = i === 0; box.querySelector('[data-z=prox]').hidden = i === L.length - 1;
  k = 1; x = y = 0; bw = bh = 0; img.style.visibility = 'hidden'; img.alt = f ? f.n : it.l || 'Imagem';
  const u = b ? await S.blobUrl(b) : ''; if (L[i] !== it) return;
  // figura feita no Desenho: dá para editar daqui
  const bs = ['.vdes', '.vgif'].map(q => box.querySelector(q)); atual = { b, fig: f?.id }; bs.forEach(x => { x.hidden = true; });
  if (u) Des.desenhoDe(b).then(d => { if (L[i] === it && d) { bs[0].hidden = false; bs[1].hidden = !temAnimacao(d); } });
  $('#vsem').hidden = !!u; if (u) img.src = u; else img.removeAttribute('src');
}
// tamanho em que a imagem inteira cabe na tela
function caber() {
  if (!img.naturalWidth) return;
  const W = pal.clientWidth, H = pal.clientHeight, e = Math.min(W / img.naturalWidth, H / img.naturalHeight);
  bw = img.naturalWidth * e; bh = img.naturalHeight * e; img.style.width = bw + 'px'; img.style.height = bh + 'px'; pinta();
}
function pinta() {
  // a imagem nunca sai da tela: se couber, fica no centro
  const mx = Math.max(0, (bw * k - pal.clientWidth) / 2), my = Math.max(0, (bh * k - pal.clientHeight) / 2);
  x = Math.min(mx, Math.max(-mx, x)); y = Math.min(my, Math.max(-my, y));
  img.style.transform = `translate(-50%,-50%) translate(${x}px,${y}px) scale(${k})`;
  $('#vk').textContent = Math.round(k * 100) + '%'; pal.classList.toggle('perto', k > 1);
}
// aumenta mantendo parado o ponto que está sob o dedo ou o mouse
function zoom(n, cx, cy) {
  const r = pal.getBoundingClientRect(), px = (cx ?? r.left + r.width / 2) - r.left - r.width / 2, py = (cy ?? r.top + r.height / 2) - r.top - r.height / 2;
  n = Math.min(MAXK, Math.max(1, n)); x = px - (px - x) * n / k; y = py - (py - y) * n / k; k = n; pinta();
}
const passo = d => { const n = i + d; if (n >= 0 && n < L.length) { i = n; mostrar(); } };
const medida = () => { const [a, b] = [...P.values()]; return b ? { d: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 } : { d: 0, cx: a.x, cy: a.y }; };
function baixou(e) {
  if (e.target.closest('button') || (e.pointerType === 'mouse' && e.button)) return;
  try { pal.setPointerCapture(e.pointerId); } catch (x) { /* o dedo já saiu */ }
  P.set(e.pointerId, { x: e.clientX, y: e.clientY }); if (P.size > 2) return;
  gesto = { ...medida(), x0: e.clientX, y0: e.clientY, varios: P.size > 1 || !!gesto?.varios, andou: false };
}
function moveu(e) {
  const p = P.get(e.pointerId); if (!p || !gesto) return;
  p.x = e.clientX; p.y = e.clientY; const m = medida();
  if (Math.hypot(e.clientX - gesto.x0, e.clientY - gesto.y0) > 8) gesto.andou = true;
  if (m.d && gesto.d) zoom(k * m.d / gesto.d, m.cx, m.cy);
  x += m.cx - gesto.cx; y += m.cy - gesto.cy; pinta(); Object.assign(gesto, m);
}
function soltou(e) {
  if (!P.delete(e.pointerId) || !gesto) return;
  if (P.size) { Object.assign(gesto, medida(), { andou: true }); return; }
  const g = gesto, dx = e.clientX - g.x0, dy = e.clientY - g.y0; gesto = null; if (g.varios || e.type === 'pointercancel') return;
  if (!g.andou) { const t = Date.now(); if (t - toque < 350) { toque = 0; if (k > 1) { k = 1; x = y = 0; pinta(); } else zoom(2.5, e.clientX, e.clientY); } else toque = t; }
  else if (k === 1 && e.pointerType !== 'mouse' && Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(dy)) passo(dx < 0 ? 1 : -1);
}
const Z = { desenho: () => { const a = atual; fechar(); editou(a.b, a.fig); }, gif: () => Des.salvarGif(atual.b), menos: () => zoom(k / 1.5), mais: () => zoom(k * 1.5), um: () => { k = 1; x = y = 0; pinta(); }, fechar, ant: () => passo(-1), prox: () => passo(1) };
box.addEventListener('click', e => { const b = e.target.closest('[data-z]'); if (b) Z[b.dataset.z](); });
box.addEventListener('keydown', e => { const f = { ArrowLeft: 'ant', ArrowRight: 'prox', '+': 'mais', '=': 'mais', '-': 'menos', 0: 'um' }[e.key]; if (f && !e.ctrlKey && !e.metaKey) { e.preventDefault(); Z[f](); } });
