// Post-its soltos: ficam em qualquer lugar da página, como no papel. Arraste pela barra (ou pelo post-it todo, com o mouse).
// A posição é guardada em relação à parte da página que está embaixo (abstract, gráficos…), para continuar no
// mesmo assunto em outra tela e quando a página cresce: { s: parte, x: fração da largura do texto, y: px a partir do topo da parte }.
import * as S from './store.js';
import { $ } from './util.js';
import { V, aqui, partes } from './pages.js';

const M = $('#m'), LARGO = 1240;
let nav = null, arrasto = null, ignorar = 0;

const coluna = () => { const W = M.clientWidth, w = Math.min(W, LARGO); return { W, x0: (W - w) / 2, w }; };
const partesNaTela = () => partes().map(s => document.getElementById(s)).filter(e => e && M.contains(e));
const caixa = e => { const r = e.getBoundingClientRect(), m = M.getBoundingClientRect(); return { l: r.left - m.left, t: r.top - m.top, w: r.width, h: r.height }; };
const limitar = (el, l, t) => { const { W } = coluna(); el.style.left = Math.round(Math.max(4, Math.min(W - el.offsetWidth - 4, l))) + 'px'; el.style.top = Math.round(Math.max(4, Math.min(M.scrollHeight - el.offsetHeight - 4, t))) + 'px'; };

// põe cada post-it solto no lugar; o que é de outra aba fica escondido
export function arrumar() {
  if (arrasto?.solto) return;
  const { x0, w } = coluna();
  for (const el of M.querySelectorAll('.pit.solto')) {
    const p = S.get(el.dataset.pid)?.pos, a = p && document.getElementById(p.s); el.hidden = !a; if (!a) continue;
    const c = caixa(a); limitar(el, x0 + p.x * w - el.offsetWidth / 2, c.t + Math.min(p.y, Math.max(0, c.h - 20)));
  }
}
// de um ponto da página para a posição guardada. Vale a menor parte que está embaixo; fora de todas, a mais perto
function posicao(cx, t) {
  const { x0, w } = coluna();
  let m = null;
  for (const e of partesNaTela()) {
    const c = caixa(e), d = Math.hypot(Math.max(c.l - cx, 0, cx - c.l - c.w), Math.max(c.t - t, 0, t - c.t - c.h)), k = [d, c.w * c.h];
    if (!m || k[0] < m.k[0] || (k[0] === m.k[0] && k[1] < m.k[1])) m = { k, e, c };
  }
  return m && { s: m.e.id, x: Math.round((cx - x0) / w * 1e4) / 1e4, y: Math.round(t - m.c.t) };
}
// lugar de um post-it novo: no meio do que está na tela, sem cair em cima de outro
export function noMeio() {
  const m = M.getBoundingClientRect(), n = S.posts().filter(p => p.em === aqui() && p.pos).length % 6;
  return posicao(coluna().W / 2 + n * 22, Math.max(8, innerHeight * 0.32 - m.top) + n * 22);
}

// ---------- transparente quando tampa alguma coisa ----------
function tampa(el) {
  const r = el.getBoundingClientRect();
  for (const fx of [0.1, 0.5, 0.9]) for (const fy of [0.1, 0.35, 0.65, 0.92]) {
    const L = document.elementsFromPoint(r.left + r.width * fx, r.top + r.height * fy);
    if (L.some(e => M.contains(e) && !e.closest('.pit') && e.matches('p,h1,h2,h3,h4,button,td,th,li,blockquote,img,small,span,a,b,strong,audio,summary,figcaption,input,select'))) return true;
  }
  return false;
}
const clarear = (el, on) => el.classList.toggle('claro', on);
const opacos = menos => M.querySelectorAll('.pit.claro').forEach(p => { if (p !== menos) clarear(p, false); });
M.addEventListener('pointerover', e => { if (e.pointerType !== 'mouse' || arrasto) return; const p = e.target.closest('.pit.solto'); if (p && !p.classList.contains('claro') && tampa(p)) clarear(p, true); });
M.addEventListener('pointerout', e => { if (e.pointerType !== 'mouse') return; const p = e.target.closest('.pit.solto'); if (p && !p.contains(e.relatedTarget)) clarear(p, false); });

// ---------- arrastar ----------
function soltar(el) {                                 // sai do lugar fixo e passa a flutuar
  const c = caixa(el); el.classList.add('solto'); M.append(el); limitar(el, c.l, c.t);
}
M.addEventListener('pointerdown', e => {
  const el = e.target.closest('.pit'); if (e.pointerType !== 'mouse') opacos(el);
  if (!el || arrasto || e.button || e.target.closest('.ped') || (e.pointerType !== 'mouse' && !e.target.closest('.pgrip'))) return;
  const r = el.getBoundingClientRect(); arrasto = { el, id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, solto: false };
});
const seguir = () => { const a = arrasto, m = M.getBoundingClientRect(); limitar(a.el, a.x - a.dx - m.left, a.y - a.dy - m.top); };
function rolar() {                                    // perto da borda da tela, a página anda junto
  const a = arrasto; if (!a?.solto) return;
  const v = a.y < 70 ? a.y - 70 : a.y > innerHeight - 70 ? a.y - innerHeight + 70 : 0; if (v) { scrollBy(0, v / 5); seguir(); }
  requestAnimationFrame(rolar);
}
addEventListener('pointermove', e => {
  const a = arrasto; if (!a || e.pointerId !== a.id) return; a.x = e.clientX; a.y = e.clientY;
  if (!a.solto) { if (Math.hypot(a.x - a.x0, a.y - a.y0) < 6) return; a.solto = true; soltar(a.el); clarear(a.el, false); a.el.classList.add('indo'); getSelection()?.removeAllRanges(); requestAnimationFrame(rolar); }
  e.preventDefault(); seguir();
}, { passive: false });
const guardar = async el => { const c = caixa(el), pos = posicao(c.l + c.w / 2, c.t); if (pos) await S.patch(el.dataset.pid, { pos }); };
async function fimArrasto(e) {
  const a = arrasto; if (!a || e.pointerId !== a.id) return; arrasto = null; if (!a.solto) return;
  a.el.classList.remove('indo'); ignorar = Date.now(); await guardar(a.el); nav.render();
}
addEventListener('pointerup', fimArrasto); addEventListener('pointercancel', fimArrasto);
M.addEventListener('dragstart', e => { if (e.target.closest('.pit')) e.preventDefault(); });

// o toque: depois de arrastar não abre; no celular, o que tampa um texto fica transparente (o lápis edita)
let ultimo = 'mouse'; addEventListener('pointerdown', e => { ultimo = e.pointerType; }, true);
M.addEventListener('click', e => {
  const el = e.target.closest('.pit'); if (!el) return;
  if (Date.now() - ignorar < 400) { e.stopPropagation(); e.preventDefault(); return; }
  if (e.detail && ultimo !== 'mouse' && el.classList.contains('solto') && e.target.closest('.ptx') && (el.classList.contains('claro') || tampa(el))) { e.stopPropagation(); e.preventDefault(); clarear(el, !el.classList.contains('claro')); }
}, true);
// pelo teclado: setas na barra do post-it
M.addEventListener('keydown', async e => {
  const g = e.target.closest?.('.pgrip'), d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!g || e.target !== g || !d) return;
  e.preventDefault(); const el = g.closest('.pit'), k = e.shiftKey ? 60 : 15; if (!el.classList.contains('solto')) soltar(el);
  limitar(el, parseFloat(el.style.left) + d[0] * k, parseFloat(el.style.top) + d[1] * k); g.focus(); await guardar(el);
});
export function ligar(o) { nav = o; new ResizeObserver(arrumar).observe(M); }
