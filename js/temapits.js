// Post-its dos temas (Curso), iguais aos do Paperleaf: amarelos, em qualquer lugar da página, arrastáveis,
// e transparentes quando tampam alguma coisa. Cada um é um campo do tema: pit_<id> = { em, x, pos }.
//   em: a página onde está ('' = página inicial do tema) · x: o texto (Markdown e LaTeX)
//   pos: { s, x, y } = parte da página que está embaixo, fração da largura, px a partir do topo dessa parte.
//   Sem pos, o post-it fica no lugar fixo, no alto da página.
import { h, icon } from './util.js';
import { renderMarkdown } from './md.js';

const TOCA = 'p, h1, h2, h3, h4, button, summary, td, th, li, blockquote, img, small, span, a, b, label, .katex, .cm-line';

// post-it de uma página que não existe mais aparece na página inicial
const lugar = (p, em) => ((p.folders || []).some(f => f.id === em) ? em : '');
export const listaPits = (p, em) => Object.keys(p).filter(k => k.startsWith('pit_') && p[k] && lugar(p, p[k].em) === (em || ''))
  .map(k => Object.assign({ id: k.slice(4) }, p[k])).sort((a, b) => (a.at || 0) - (b.at || 0));

// pal: o quadro onde os post-its moram (position: relative) · op: { editar(id), gravar(id, pos) }
export class Pits {
  constructor(pal, op) {
    Object.assign(this, { pal, op, arrasto: null, ignorar: 0, ultimo: 'mouse' });
    const on = (t, f, o) => pal.addEventListener(t, f, o);
    on('pointerdown', e => this.desce(e));
    on('pointermove', e => this.move(e));
    on('pointerup', e => this.sobe(e));
    on('pointercancel', e => this.sobe(e));
    on('pointerover', e => { if (e.pointerType !== 'mouse' || this.arrasto) return; const p = e.target.closest('.pit.solto'); if (p && !p.classList.contains('claro') && this.tampa(p)) p.classList.add('claro'); });
    on('pointerout', e => { const p = e.target.closest('.pit.solto'); if (e.pointerType === 'mouse' && p && !p.contains(e.relatedTarget)) p.classList.remove('claro'); });
    on('keydown', e => this.tecla(e));
    // no toque, o que tampa um texto fica transparente e volta com outro toque; o lápis edita
    on('click', e => {
      const p = e.target.closest('.pit.solto');
      if (Date.now() - this.ignorar < 400) { e.stopPropagation(); e.preventDefault(); return; }
      if (p && e.target.closest('.pittx') && this.ultimo !== 'mouse' && (p.classList.contains('claro') || this.tampa(p))) p.classList.toggle('claro');
    }, true);
    this.ro = new ResizeObserver(() => { if (pal.isConnected) this.arrumar(); else this.ro.disconnect(); });
    this.ro.observe(pal);
  }

  desenhar(p) {
    return h('div.pit' + (p.pos ? '.solto' : ''), { 'data-pit': p.id },
      h('div.pitbar', { tabindex: '0', role: 'button', 'aria-label': 'Mover o post-it: arraste ou use as setas' }, h('i'),
        h('button.pited', { type: 'button', 'aria-label': 'Editar post-it', onclick: () => this.op.editar(p.id) }, icon('pen', 17))),
      h('div.pittx', { html: renderMarkdown(p.x || '') }));
  }

  // põe cada um no lugar guardado (também quando a página muda de tamanho)
  por(lista) { this.pos = new Map(lista.filter(p => p.pos).map(p => [p.id, p.pos])); this.arrumar(); }
  caixa(e) { const a = e.getBoundingClientRect(), m = this.pal.getBoundingClientRect(); return { l: a.left - m.left, t: a.top - m.top, w: a.width, h: a.height }; }
  limitar(el, l, t) {
    el.style.left = Math.round(Math.max(0, Math.min(this.pal.clientWidth - el.offsetWidth, l))) + 'px';
    el.style.top = Math.round(Math.max(0, Math.min(this.pal.offsetHeight - el.offsetHeight, t))) + 'px';
  }
  arrumar() {
    if (!this.pos || (this.arrasto && this.arrasto.solto)) return;
    for (const el of this.pal.querySelectorAll('.pit.solto')) {
      const q = this.pos.get(el.dataset.pit); if (!q) continue;
      const a = this.pal.querySelector('[data-s="' + q.s + '"]') || this.pal, c = this.caixa(a);
      this.limitar(el, q.x * this.pal.clientWidth - el.offsetWidth / 2, c.t + Math.min(q.y, c.h));
    }
  }
  // do ponto da tela para a posição guardada: vale a menor parte que está embaixo; fora de todas, a mais perto
  posicao(cx, t) {
    let m = null;
    for (const e of this.pal.querySelectorAll('[data-s]')) {
      const c = this.caixa(e), d = Math.hypot(Math.max(c.l - cx, 0, cx - c.l - c.w), Math.max(c.t - t, 0, t - c.t - c.h)), k = c.w * c.h;
      if (!m || d < m.d || (d === m.d && k < m.k)) m = { d, k, c, s: e.dataset.s };
    }
    return m ? { s: m.s, x: Math.round(cx / this.pal.clientWidth * 1e4) / 1e4, y: Math.round(t - m.c.t) } : null;
  }
  // post-it novo: no meio do que está na tela, sem cair em cima do anterior
  noMeio(rolo) {
    const r = rolo.getBoundingClientRect(), m = this.pal.getBoundingClientRect(), n = this.pal.querySelectorAll('.pit.solto').length % 6;
    return this.posicao(this.pal.clientWidth / 2 + n * 22, Math.max(8, r.top + r.height * .3 - m.top) + n * 22);
  }
  tampa(el) {
    const r = el.getBoundingClientRect();
    for (const x of [.1, .5, .9]) for (const y of [.1, .35, .65, .92])
      if (document.elementsFromPoint(r.left + r.width * x, r.top + r.height * y).some(e => this.pal.contains(e) && !e.closest('.pit') && e.matches(TOCA))) return true;
    return false;
  }

  // com o mouse, arrasta pelo post-it todo; com dedo ou caneta, pela barra (o resto rola a página)
  desce(e) {
    this.ultimo = e.pointerType;
    const el = e.target.closest('.pit');
    if (!el || this.arrasto || e.button || e.target.closest('.pited') || (e.pointerType !== 'mouse' && !e.target.closest('.pitbar'))) return;
    const r = el.getBoundingClientRect();
    this.arrasto = { el, id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top };
  }
  move(e) {
    const a = this.arrasto; if (!a || e.pointerId !== a.id) return;
    a.x = e.clientX; a.y = e.clientY;
    if (!a.solto) {
      if (Math.hypot(a.x - a.x0, a.y - a.y0) < 6) return;
      a.solto = true;
      try { this.pal.setPointerCapture(a.id); } catch (er) {}
      a.el.classList.remove('claro'); a.el.classList.add('solto', 'indo');
      this.pal.append(a.el); getSelection().removeAllRanges();
      this.rolar();
    }
    e.preventDefault(); this.seguir();
  }
  seguir() { const a = this.arrasto, m = this.pal.getBoundingClientRect(); this.limitar(a.el, a.x - a.dx - m.left, a.y - a.dy - m.top); }
  // perto da borda, a página anda junto
  rolar() {
    const a = this.arrasto; if (!a || !a.solto) return;
    const s = this.pal.closest('.lmain');
    if (s) { const r = s.getBoundingClientRect(), v = a.y < r.top + 60 ? a.y - r.top - 60 : a.y > r.bottom - 60 ? a.y - r.bottom + 60 : 0; if (v) { s.scrollTop += v / 5; this.seguir(); } }
    requestAnimationFrame(() => this.rolar());
  }
  sobe(e) {
    const a = this.arrasto; if (!a || e.pointerId !== a.id) return;
    this.arrasto = null; if (!a.solto) return;
    a.el.classList.remove('indo'); this.ignorar = Date.now(); this.guardar(a.el);
  }
  guardar(el) {
    const c = this.caixa(el), pos = this.posicao(c.l + c.w / 2, c.t); if (!pos) return;
    this.pos.set(el.dataset.pit, pos); this.op.gravar(el.dataset.pit, pos);
  }
  tecla(e) {
    const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!d || !e.target.matches('.pitbar')) return;
    e.preventDefault();
    const el = e.target.parentElement, c = this.caixa(el), k = e.shiftKey ? 60 : 15;
    if (!el.classList.contains('solto')) { el.classList.add('solto'); this.pal.append(el); }
    this.limitar(el, c.l + d[0] * k, c.t + d[1] * k); e.target.focus();
    clearTimeout(this.tk); this.tk = setTimeout(() => this.guardar(el), 500);
  }
}
