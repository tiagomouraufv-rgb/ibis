// A página em branco dos documentos de texto: um Markdown só, sem blocos, formatado enquanto se escreve.
// O que é guardado continua sendo Markdown puro. As marcas (#, **, $…) somem quando o cursor sai delas.
// O editor é o CodeMirror 6; quem desenha equações, caixas, tabelas e mídia é o mesmo código do resto do app.
import { EditorState, StateField, StateEffect, EditorView, Decoration, WidgetType, keymap, placeholder, defaultKeymap, indentMore, indentLess, ensureSyntaxTree, syntaxTree, markdown, markdownLanguage, insertNewlineContinueMarkup, deleteMarkupBackward } from '../vendor/codemirror.js';
import { TRECHOS, renderMarkdown, numberAll, listEquations, headings, slugify, videoDe, LINHA_VIDEO } from './md.js';
import { hydrate } from './embeds.js';
import { calloutType } from './callouts.js';

// a fórmula é uma peça só para o analisador: um * ou _ dentro dela não vira negrito nem itálico
const Formula = { defineNodes: [{ name: 'Formula' }], parseInline: [{ name: 'Formula', before: 'Escape', parse(cx, c, pos) {
  if (c !== 36) return -1;
  const m = /^(?:\$\$[\s\S]+?\$\$|\$(?!\s)[^$\n]+?(?<!\s)\$(?!\d))/.exec(cx.slice(pos, cx.end));
  return m ? cx.addElement(cx.elt('Formula', pos, pos + m[0].length)) : -1;
} }] };

// cada tecla redesenha a página: o que não mudou sai daqui
const feitos = new Map();
function desenho(src, start = 0, labels = {}) {
  const k = start + '\u0001' + (/\\(?:eq)?ref\{/.test(src) ? JSON.stringify(labels) : '') + '\u0001' + src;
  let r = feitos.get(k);
  if (r === undefined) { if (feitos.size > 1500) feitos.clear(); feitos.set(k, r = renderMarkdown(src, start, labels).trim()); }
  return r;
}
const miolo = html => html.replace(/^<p>([\s\S]*)<\/p>$/, '$1');

// ---------- peças desenhadas no meio do texto ----------
class Peca extends WidgetType {
  // tipo: '' = só desenho; os outros têm vida (botões, toque) e o clique é tratado em cliquePeca
  constructor(html, cls, bloco, tipo = '', extra = '', ctx = null) { super(); Object.assign(this, { html, cls, bloco, tipo, extra, ctx }); }
  eq(o) { return o.html === this.html && o.cls === this.cls && o.bloco === this.bloco && o.tipo === this.tipo && o.extra === this.extra; }
  toDOM() {
    const vivos = this.ctx && this.ctx.vivos, k = this.tipo + this.html;
    if (this.tipo === 'aud' && vivos) { const v = vivos.get(k); if (v && !v.isConnected) return v; }   // o áudio não para ao rolar a página
    const e = document.createElement(this.bloco ? 'div' : 'span');
    e.className = this.cls; e.innerHTML = this.html;
    if (this.tipo) {
      e.dataset.peca = this.tipo;
      if (this.ctx) hydrate(e, { toc: this.ctx.toc, onLink: this.ctx.onLink, onTask: i => this.ctx.tarefa(e, i) });
      if (this.tipo === 'tabela') e.querySelectorAll('table').forEach(t => { t.classList.add('tedit'); t.title = 'Toque para editar a tabela'; });
      if (/^(aud|sim|yt|toc)$/.test(this.tipo)) {
        const b = document.createElement('span'); b.className = 'nt-bar';
        for (const [p, t, l] of [['editar', '✎', 'Editar como texto'], ['tirar', '✕', 'Tirar do texto']]) { const x = document.createElement('button'); x.type = 'button'; x.dataset.p = p; x.textContent = t; x.title = l; x.setAttribute('aria-label', l); b.appendChild(x); }
        e.appendChild(b);
      }
      if (this.tipo === 'aud' && vivos) vivos.set(k, e);
    }
    return e;
  }
  ignoreEvent() { return true; }
}
const some = Decoration.replace({}), cor = (c, attributes) => Decoration.mark({ class: c, attributes }), lin = (c, attributes) => Decoration.line({ class: c, attributes });
const MARCA = { StrongEmphasis: 'nt-b', Emphasis: 'nt-i', Strikethrough: 'nt-s', InlineCode: 'nt-c', Link: 'nt-l' };
const PEDACO = { EmphasisMark: 1, StrikethroughMark: 1, CodeMark: 1, LinkMark: 1, URL: 1, LinkTitle: 1 };

// endereço do Markdown -> endereço interno (o mesmo que o texto desenhado usa) e a classe da cor
function destino(u) {
  let m;
  if ((m = /^leitor:\/\/([\w-]+)\/([\w-]*)(?:\?y=(\d+))?/.exec(u))) return ['#go=' + m[1] + '~' + m[2] + '~' + (m[3] || 0), 'golink'];
  if (/^paperleaf:\/\//.test(u)) return ['#pl=' + encodeURIComponent(u), 'golink'];
  if (/^drcloud:/.test(u)) return ['#dc=' + encodeURIComponent(u), 'golink'];
  if ((m = /^digest:([\w-]+)/.exec(u))) return ['#dg=' + m[1], 'dglink'];
  if ((m = /^obsidian:\/\/(.+)/.exec(u))) return ['#ob=' + encodeURIComponent(m[1]), 'extlink'];
  if (/^[^\s:/]+@[^\s/]+$/.test(u)) return ['mailto:' + u, 'extlink'];
  if (/^www\./i.test(u)) return ['https://' + u, 'extlink'];
  return [u, /^#/.test(u) ? 'inlink' : 'extlink'];
}

function montar(state, foco, ctx, luz) {
  const doc = state.doc, t = doc.toString(), D = [], atomos = [], pecas = [], fora = [], sel = state.selection.ranges;
  // a marca aparece com o cursor nela; uma seleção que passa por várias coisas não desmonta a página
  const toca = (a, b) => foco && sel.some(r => r.from <= b && r.to >= a && (r.empty || (r.from >= a && r.to <= b)));
  const entrou = (a, b) => foco && sel.some(r => r.from > a && r.to < b);
  const tocaLinha = (a, b = a) => toca(doc.lineAt(a).from, doc.lineAt(b).to);
  const dentro = (a, b) => fora.some(o => o[0] <= a && b <= o[1]), cruza = (a, b) => fora.some(o => o[0] < b && a < o[1]);
  const por = (d, a, b = a) => D.push(d.range(a, b));
  const linhas = (a, b, f) => { for (let p = a, i = 0; p <= b; i++) { const l = doc.lineAt(p); f(l, i); p = l.to + 1; } };
  const sozinha = (a, b) => { const l = doc.lineAt(a), m = doc.lineAt(b); return !t.slice(l.from, a).trim() && !t.slice(b, m.to).trim() ? [l.from, m.to] : null; };
  const eqs = listEquations([{ id: 0, md: t }]), labels = eqs.length ? numberAll([{ id: 0, md: t }]).labels : {};
  const antes = p => { let n = 0; for (const q of eqs) if (q.at < p) n++; return n; };
  const peca = (tipo, a, b, html, cls, extra) => {
    const s = sozinha(a, b), [x, y] = s || [a, b];
    const d = Decoration.replace({ widget: new Peca(html, cls + (s ? ' bl' : ''), !!s, tipo, extra, ctx), block: !!s });
    por(d, x, y); atomos.push(d.range(x, y)); pecas.push({ tipo, a: x, b: y, de: a, ate: b }); fora.push([x, y]);
  };
  const T = ensureSyntaxTree(state, doc.length, 120) || syntaxTree(state);
  const F = [], C = [], tit = headings(t);
  for (const m of t.matchAll(TRECHOS)) (m[1] !== undefined ? C : F).push({ a: m.index, b: m.index + m[0].length, sep: m[2] !== undefined || m[3] !== undefined || m[4] !== undefined });

  // caixas de nota, tabelas, simulações em código
  T.iterate({ enter(n) {
    const a = n.from, b = n.to;
    if (n.name === 'Blockquote') {
      const m = /^>\s*\[!([^\]\s]+)\][+-]?/.exec(t.slice(a, b)); if (!m || F.some(f => f.a < a && b < f.b)) return false;
      const x = doc.lineAt(a).from, y = doc.lineAt(b).to;
      if (!toca(x, y)) peca('caixa', x, y, desenho(t.slice(x, y), antes(x), labels), 'nt-p');
      else { const co = (calloutType(m[1]) || { color: '#086DDD' }).color; linhas(x, y, (l, i) => por(lin('nt-co' + (i ? '' : ' um'), { style: '--co:' + co }), l.from)); }
      return false;
    }
    if (n.name === 'FencedCode') {
      const src = t.slice(a, b);
      if (/^```html\b/i.test(src) && /\n[ \t]*```[ \t]*$/.test(src) && !entrou(a, b)) peca('sim', a, b, desenho(src), 'nt-p nt-mid');
      else if (!dentro(a, b)) { linhas(a, b, l => por(lin('nt-pre'), l.from)); fora.push([a, b]); }
      return false;
    }
    if (n.name !== 'Table') return;
    const x = doc.lineAt(a).from, y = doc.lineAt(b).to;
    if (cruza(x, y)) return false;
    if (toca(x, y)) { linhas(x, y, l => por(lin('nt-pre'), l.from)); fora.push([x, y]); } else peca('tabela', x, y, desenho(t.slice(x, y), antes(x), labels), 'nt-p nt-tab');
    return false;
  } });
  for (const c of C) if (!cruza(c.a, c.b)) fora.push([c.a, c.b]);
  // figuras, áudios, simulações, vídeos e sumário
  for (const m of t.matchAll(/!\[[^\]\n]*\]\((img|audio|html):[\w-]+\)/g)) {
    const a = m.index, b = a + m[0].length; if (cruza(a, b)) continue;
    if (m[1] === 'img') peca('fig', a, b, miolo(desenho(m[0])), 'nt-fig');
    else if (sozinha(a, b) && !entrou(a, b)) peca(m[1] === 'audio' ? 'aud' : 'sim', a, b, desenho(m[0]), 'nt-p nt-mid');
  }
  for (const m of t.matchAll(LINHA_VIDEO)) { const a = m.index, b = a + m[0].length; if (videoDe(m[2]) && !cruza(a, b) && !entrou(a, b)) peca('yt', a, b, desenho(m[0]), 'nt-p nt-mid'); }
  for (const m of t.matchAll(/^[ \t]*\[\[(?:sumario|sumário|toc)\]\][ \t]*$/gim)) { const a = m.index, b = a + m[0].length; if (!cruza(a, b) && !entrou(a, b)) peca('toc', a, b, desenho(m[0]), 'nt-p nt-mid', JSON.stringify(tit.map(x => [x.level, x.text]))); }
  // equações
  for (const f of F) {
    if (cruza(f.a, f.b)) continue; fora.push([f.a, f.b]);
    const s = f.sep && sozinha(f.a, f.b), src = t.slice(f.a, f.b), html = /[^$\s]/.test(src) ? miolo(desenho(src, antes(f.a), labels)) : '';
    if (!html || toca(f.a, f.b)) {
      por(cor('nt-m'), f.a, f.b);
      if (html) por(Decoration.widget({ widget: new Peca(html, 'nt-prev' + (s ? ' bl' : ''), !!s), side: 1, block: !!s }), s ? s[1] : f.b);
    } else {
      const [x, y] = s || [f.a, f.b];
      por(Decoration.replace({ widget: new Peca(html, s ? 'nt-eq' : 'nt-tex', !!s, 'eq'), block: !!s }), x, y);
      pecas.push({ tipo: 'eq', a: x, b: y, de: f.a, ate: f.b });
    }
  }
  // citação de equação e link para uma seção
  for (const m of t.matchAll(/\\(eqref|ref)\{([^}\n]+)\}/g)) {
    const a = m.index, b = a + m[0].length; if (cruza(a, b)) continue; fora.push([a, b]);
    if (toca(a, b)) por(cor('nt-m'), a, b);
    else { const n = labels[m[2]] || '?'; por(Decoration.replace({ widget: new Peca(m[1] === 'eqref' ? '(' + n + ')' : String(n), 'nt-ref', false, 'eq') }), a, b); pecas.push({ tipo: 'eq', a, b, de: a, ate: b }); }
  }
  for (const m of t.matchAll(/\[\[#([^\]|\n]+)(?:\|([^\]\n]+))?\]\]/g)) {
    const a = m.index, b = a + m[0].length; if (cruza(a, b)) continue; fora.push([a, b]);
    if (toca(a, b)) { por(cor('nt-l'), a, b); continue; }
    const i = m[2] ? b - 2 - m[2].length : a + 3; por(some, a, i); por(cor('nt-l inlink', { 'data-href': '#' + slugify(m[1]) }), i, b - 2); por(some, b - 2, b);
  }
  // realce e as poucas marcas HTML que o texto aceita
  for (const [re, c, k] of [[/<(u|sub|sup|b|i|mark)>([^\n]*?)<\/\1>/g, m => 'nt-' + m[1], m => [m[1].length + 2, m[1].length + 3]], [/==([^=\n]+)==/g, () => 'nt-h', () => [2, 2]]]) for (const m of t.matchAll(re)) {
    const a = m.index, b = a + m[0].length, [i, j] = k(m); if (dentro(a, b) || cruza(a, a + i) || cruza(b - j, b) || b - j <= a + i) continue;
    por(cor(c(m)), a, b); const d = toca(a, b) ? cor('nt-mk') : some; por(d, a, a + i); por(d, b - j, b);
  }
  T.iterate({ enter(n) {
    const { name, from: a, to: b } = n, pai = n.node.parent;
    if (name === 'FencedCode') return false;
    if (name === 'CodeBlock') { linhas(a, b, l => por(lin('nt-pre'), l.from)); return false; }
    if (a < b && dentro(a, b) && name !== 'Document' && name !== 'InlineCode' && pai?.name !== 'InlineCode') return false;
    const hd = /^(?:ATX|Setext)Heading(\d)$/.exec(name);
    if (hd) {
      const l = doc.lineAt(a), h = tit.find(x => x.at === l.from), vol = h && ctx.voltas && ctx.voltas.get(h.id);
      por(lin('nt-h' + hd[1]), l.from);
      if (vol) por(Decoration.widget({ widget: new Peca('← ' + vol, 'inmark', false, 'volta', h.id), side: 1 }), l.to);
      return;
    }
    if (name === 'HeaderMark') { const at = pai.name.startsWith('ATX'), e = at && a === pai.from && t[b] === ' ' ? b + 1 : b; por(tocaLinha(a) || !at ? cor('nt-mk') : some, a, e); return; }
    if (name === 'Link') {
      const u = n.node.getChild('URL'); if (!u) return;            // [1] é só um número entre colchetes
      const [href, c] = destino(t.slice(u.from, u.to)); por(cor('nt-l ' + c, toca(a, b) ? undefined : { 'data-href': href }), a, b); return;
    }
    if (name === 'URL' && !/^(Link|Image|LinkReference)$/.test(pai?.name)) { const [href, c] = destino(t.slice(a, b)); por(cor('nt-l ' + c, toca(a, b) ? undefined : { 'data-href': href }), a, b); return; }
    if (MARCA[name] && b > a) { por(cor(MARCA[name]), a, b); return; }
    if (PEDACO[name] && b > a) { if (MARCA[pai?.name] && (pai.name !== 'Link' || pai.getChild('URL'))) por(toca(pai.from, pai.to) ? cor('nt-mk') : some, a, b); return; }
    if (name === 'Image') { if (!toca(a, b)) por(Decoration.replace({ widget: new Peca(miolo(desenho(t.slice(a, b))), 'nt-img') }), a, b); return false; }
    if (name === 'Blockquote') { linhas(a, b, l => { if (!dentro(l.from, l.to)) por(lin('nt-q'), l.from); }); return; }
    if (name === 'QuoteMark') { por(tocaLinha(a) ? cor('nt-mk') : some, a, t[b] === ' ' ? b + 1 : b); return; }
    if (name === 'ListMark') {
      const l = doc.lineAt(a); por(lin('nt-li'), l.from);
      if (pai.parent?.name === 'BulletList') { const cx = /^ \[[ xX]\] /.test(t.slice(b, b + 5)); por(cx ? some : Decoration.replace({ widget: new Peca('•', 'nt-bul') }), a, cx ? b + 1 : b); }
      return;
    }
    if (name === 'TaskMarker') { por(Decoration.replace({ widget: new Peca(`<input type="checkbox" aria-label="Feito"${/x/i.test(t.slice(a, b)) ? ' checked' : ''}>`, 'nt-cx', false, 'marcar') }), a, b); return; }
    if (name === 'HorizontalRule' && !tocaLinha(a)) por(Decoration.replace({ widget: new Peca('<hr>', 'nt-hr') }), a, b);
  } });
  if (luz && luz.a <= doc.length) linhas(luz.a, Math.min(luz.b, doc.length), l => { if (!pecas.some(p => p.a <= l.from && l.to <= p.b && p.a !== p.b)) por(lin('flashblock'), l.from); });
  return { foco, pecas, luz, deco: Decoration.set(D, true), atomos: Decoration.set(atomos, true) };
}

const mudaFoco = StateEffect.define(), refaz = StateEffect.define(), acende = StateEffect.define();

// posição aproximada do cursor no Markdown a partir do ponto tocado numa peça desenhada
function pontoNoTexto(src, x, y) {
  try {
    const r = document.caretRangeFromPoint ? document.caretRangeFromPoint(x, y) : null;
    if (!r || r.startContainer.nodeType !== 3) return -1;
    const t = r.startContainer.textContent, o = r.startOffset;
    for (const len of [16, 10, 6, 3]) {
      const antes = t.slice(Math.max(0, o - len), o); if (antes.length < 2) continue;
      const k = src.indexOf(antes); if (k >= 0 && src.indexOf(antes, k + 1) < 0) return k + antes.length;
    }
    const dep = t.slice(o, o + 8); if (dep.length >= 3) return src.indexOf(dep);
  } catch (e) {}
  return -1;
}

// Enter num item vazio termina a lista e já deixa a linha vazia que separa o parágrafo seguinte
const fimDaLista = w => { const r = w.state.selection.main, l = w.state.doc.lineAt(r.head); if (!r.empty || r.head !== l.to || !/^(?:[-*+]|\d+[.)]) (?:\[[ xX]\] ?)?$/.test(l.text) || l.number === 1 || !w.state.doc.line(l.number - 1).text.trim()) return false; w.dispatch({ changes: { from: l.from, to: l.to, insert: '\n' }, selection: { anchor: l.from + 1 }, userEvent: 'input', scrollIntoView: true }); return true; };

// ctx: { onLink, toc, voltas: Map(título -> quantos links), onVolta, tabela(a, b), figura(a, b, img), imagens(arquivos), desfazer, refazer, salvar, muda(), mexeu() }
export function criarFolha(pai, ctx) {
  ctx.vivos = new Map();
  const campo = StateField.define({
    create: s => montar(s, false, ctx, null),
    update(v, tr) {
      let f = v.foco, luz = v.luz, r = false;
      if (luz && tr.docChanged) luz = null;
      for (const e of tr.effects) { if (e.is(mudaFoco)) f = e.value; if (e.is(refaz)) r = true; if (e.is(acende)) { luz = e.value; r = true; } }
      return r || tr.docChanged || tr.selection || f !== v.foco || syntaxTree(tr.state) !== syntaxTree(tr.startState) ? montar(tr.state, f, ctx, luz) : v;
    },
    provide: c => [EditorView.decorations.from(c, v => v.deco), EditorView.atomicRanges.of(w => w.state.field(c).atomos)],
  });
  let vezes = 0, calado = false;   // mudança que veio de fora (desfazer, nuvem): não é digitação
  const formulaEm = (s, a, b) => { for (const m of s.doc.toString().matchAll(TRECHOS)) if (m[1] === undefined && m[3] === undefined) { const x = m.index, y = x + m[0].length, k = m[5] !== undefined ? 1 : 2; if (a >= x + k && b <= y - k) return { x, y }; } return null; };
  const sairDaFormula = w => { const r = w.state.selection.main, f = formulaEm(w.state, r.from, r.to); if (!f) return false; w.dispatch({ selection: { anchor: f.y }, scrollIntoView: true }); return true; };
  const so = f => () => (f(), true);
  const figuras = l => [...(l || [])].filter(f => f.type.startsWith('image/'));
  const v = new EditorView({ parent: pai, state: EditorState.create({ doc: '', extensions: [
    campo, EditorView.lineWrapping, placeholder('Escreva aqui…'),
    markdown({ base: markdownLanguage, extensions: [Formula], addKeymap: false, completeHTMLTags: false }),
    keymap.of([
      { key: 'Mod-b', run: so(() => envolver('**', '**')) }, { key: 'Mod-i', run: so(() => envolver('*', '*')) },
      { key: 'Mod-z', run: so(() => ctx.desfazer()), shift: so(() => ctx.refazer()), preventDefault: true }, { key: 'Mod-y', run: so(() => ctx.refazer()), preventDefault: true },
      { key: 'Mod-s', run: so(() => ctx.salvar()), preventDefault: true },
      { key: 'Escape', run: w => { w.contentDOM.blur(); return true; } },
      { key: 'Tab', run: w => { if (sairDaFormula(w)) return true; if (/^\s*(?:[-*+]|\d+[.)]) /.test(w.state.doc.lineAt(w.state.selection.main.head).text)) return indentMore(w); w.dispatch(w.state.replaceSelection('  ')); return true; }, shift: indentLess },
      { key: 'Enter', run: w => fimDaLista(w) || insertNewlineContinueMarkup(w) }, { key: 'Backspace', run: deleteMarkupBackward }, ...defaultKeymap]),
    EditorView.contentAttributes.of({ 'aria-label': 'Texto da nota', spellcheck: 'true', autocorrect: 'on', autocapitalize: 'sentences', lang: 'pt-BR' }),
    EditorView.focusChangeEffect.of((s, f) => mudaFoco.of(f)),
    EditorView.updateListener.of(u => { if (u.docChanged) ctx.muda(calado); if (u.docChanged || u.geometryChanged) ctx.mexeu(); }),
    EditorView.domEventHandlers({
      paste: e => { const L = figuras(e.clipboardData?.files); if (!L.length) return false; e.preventDefault(); ctx.imagens(L); return true; },
      drop: (e, w) => { const L = figuras(e.dataTransfer?.files); if (!L.length) return false; e.preventDefault(); const p = w.posAtCoords({ x: e.clientX, y: e.clientY }); if (p !== null) w.dispatch({ selection: { anchor: p } }); ctx.imagens(L); return true; },
    }),
  ] }) });
  // links e peças desenhadas: o toque não leva o cursor para dentro delas, cada uma decide o que faz
  v.contentDOM.addEventListener('mousedown', e => {
    const l = e.target.closest?.('[data-href]'), p = e.target.closest?.('[data-peca]');
    if (e.button || !(l || p)) return;
    if (p && e.target.closest('audio, video, iframe, .simstage')) return;
    e.preventDefault(); if (l) e.stopPropagation();
  }, true);
  v.contentDOM.addEventListener('click', e => clique(e));
  v.contentDOM.addEventListener('load', () => v.requestMeasure(), true);   // figura que terminou de abrir muda a altura da página

  const doc = (a, b) => v.state.sliceDoc(a, b), main = () => v.state.selection.main;
  const pecaDe = el => { const at = v.posAtDOM(el); return v.state.field(campo).pecas.find(p => p.a <= at && at <= p.b); };
  const cursor = p => { v.dispatch({ selection: { anchor: p }, effects: mudaFoco.of(true), scrollIntoView: true }); v.focus(); };
  function clique(e) {
    const l = e.target.closest?.('[data-href]');
    if (l) { if (!main().empty) return false; e.preventDefault(); ctx.onLink(l.dataset.href, e); return true; }
    const el = e.target.closest?.('[data-peca]'); if (!el) return false;
    const tipo = el.dataset.peca, bt = e.target.closest('[data-p]');
    if (tipo === 'marcar') { e.preventDefault(); const at = v.posAtDOM(el); setTimeout(() => v.dispatch({ changes: { from: at + 1, to: at + 2, insert: /x/i.test(doc(at + 1, at + 2)) ? ' ' : 'x' }, userEvent: 'input' })); return true; }
    if (tipo === 'volta') { ctx.onVolta(el, e); return true; }
    const p = pecaDe(el); if (!p) return true;
    if (bt) { if (bt.dataset.p === 'tirar') tirar(p.a, p.b); else cursor(tipo === 'aud' ? p.de + 2 + (/^!\[([^\]]*)/.exec(doc(p.de, p.b)) || ['', ''])[1].length : tipo === 'sim' && doc(p.a, p.b).includes('\n') ? doc(p.a, p.b).indexOf('\n') + p.a + 1 : p.b - 1); return true; }
    if (tipo === 'tabela') { if (!e.target.closest('a')) ctx.tabela(p.a, p.b); return true; }
    if (tipo === 'fig') { const img = e.target.closest('img'); if (img) ctx.figura(p.a, img); return true; }
    if (/^(aud|sim|yt|toc)$/.test(tipo) || e.target.closest('a, button, iframe, audio, video, input, .ytbox, .audbox, .simbox, nav.toc')) return true;
    if (tipo === 'eq') { const x = doc(p.de, p.ate), k = /\s*(\$\$?|\\\]|\\\)|\\end\{[^}]*\}|\})$/.exec(x); cursor(p.de + (k ? k.index : x.length)); return true; }
    const k = pontoNoTexto(doc(p.a, p.b), e.clientX, e.clientY); cursor(k < 0 ? p.b : p.a + k);
    return true;
  }
  // tira um trecho que ocupa linhas inteiras, com a linha vazia que sobraria
  function tirar(a, b) {
    const t = v.state.doc.toString(); let y = b;
    if ((!a || t[a - 1] === '\n') && t[y] === '\n') { y++; if ((!a || t.slice(a - 2, a) === '\n\n') && t[y] === '\n') y++; }
    v.dispatch({ changes: { from: a, to: y }, userEvent: 'delete' });
  }
  ctx.tarefa = (el, i) => { const p = pecaDe(el); let k = 0; if (p) v.dispatch({ changes: { from: p.a, to: p.b, insert: doc(p.a, p.b).replace(/^((?:>[ \t]?)*\s*[-*+]\s+\[)( |x|X)(\])/gm, (m, a, b, c) => (k++ === i ? a + (b === ' ' ? 'x' : ' ') + c : m)) }, userEvent: 'input' }); };

  const troca = (from, to, insert, a, b = a) => { v.dispatch({ changes: { from, to, insert }, selection: { anchor: a, head: b }, effects: mudaFoco.of(true), userEvent: 'input', scrollIntoView: true }); v.focus(); };
  function envolver(a, z) {
    const s = main(); let { from: i, to: j } = s;
    while (i < j && /\s/.test(doc(i, i + 1))) i++; while (j > i && /\s/.test(doc(j - 1, j))) j--;
    // cursor no fim do trecho formatado: o mesmo botão sai dele (ou desfaz, se ainda não há nada dentro)
    const L = v.state.doc.lineAt(i), dep = doc(j, L.to);
    if (i === j && dep.startsWith(z) && (a !== '*' || !/^\*\*(?!\*)/.test(dep)) && doc(L.from, i).includes(a) && !doc(L.from, i).endsWith(a)) { v.dispatch({ selection: { anchor: i + z.length } }); v.focus(); return; }
    const x = doc(i, j), um = k => a !== '*' || !/(^|[^*])\*\*$/.test(k);
    if (doc(Math.max(0, i - a.length), i) === a && doc(j, j + z.length) === z && um(doc(Math.max(0, i - 3), i))) { troca(i - a.length, j + z.length, x, i - a.length, j - a.length); return; }
    if (x.length > a.length + z.length && x.startsWith(a) && x.endsWith(z) && (a !== '*' || !x.startsWith('**') || x.startsWith('***'))) { const n = x.slice(a.length, -z.length); troca(i, j, n, i, i + n.length); return; }
    const n = x.split('\n').map(l => l.trim() || i === j ? a + l + z : l).join('\n');
    if (i === j) troca(i, j, n, i + a.length); else if (x.includes('\n')) troca(i, j, n, i, i + n.length); else troca(i, j, n, i + a.length, i + a.length + x.length);
  }
  function linha(p) {
    const s = main(), A = v.state.doc.lineAt(s.from), B = v.state.doc.lineAt(s.to), L = doc(A.from, B.to).split('\n'), PRE = /^(\s*)(#{1,6} |> |[-*+] \[[ xX]\] |[-*+] |\d+[.)] )?/;
    const uteis = L.filter(l => l.trim()), tira = uteis.length && uteis.every(l => (PRE.exec(l)[2] || '') === p);
    const N = L.map(l => !l.trim() && L.length > 1 ? l : l.replace(PRE, (m, e) => e + (tira ? '' : p))), n = N.join('\n');
    troca(A.from, B.to, n, L.length > 1 ? A.from : A.from + Math.max(0, N[0].length - (A.to - s.head)), L.length > 1 ? A.from + n.length : undefined);
  }
  // o mesmo jeito de mexer de uma caixa de texto comum: as barras de botões e o painel de matemática usam isto
  const ta = {
    get value() { return v.state.doc.toString(); },
    get selectionStart() { return main().from; }, get selectionEnd() { return main().to; },
    setSelectionRange(a, b) { v.dispatch({ selection: { anchor: a, head: b }, scrollIntoView: true }); },
    setRangeText(x, a, b, modo) { v.dispatch({ changes: { from: a, to: b, insert: x }, selection: modo === 'end' ? { anchor: a + x.length } : undefined, userEvent: 'input', scrollIntoView: true }); },
    dispatchEvent() {}, focus() { v.dispatch({ effects: mudaFoco.of(true) }); v.focus(); },
  };
  // cursor no ponto da tela (soltar algo ali); dentro de uma equação ou figura, vai para depois dela
  const ponto = (x, y) => { const p = v.posAtCoords({ x, y }, false), q = v.state.field(campo).pecas.find(k => k.a < p && p < k.b); v.dispatch({ selection: { anchor: q ? q.b : p } }); v.focus(); };
  const topoDe = p => v.lineBlockAt(Math.min(p, v.state.doc.length)).top + v.documentTop;
  return {
    v, ta, envolver, linha, tirar, cursor, topoDe, ponto,
    valor: () => v.state.doc.toString(),
    focada: () => v.hasFocus,
    // texto novo inteiro (outro documento aberto)
    abrir(t) { calado = true; ctx.vivos.clear(); try { v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: t }, selection: { anchor: v.state.toText(t).length } }); } finally { calado = false; } },
    // texto que mudou fora daqui (desfazer, nuvem): troca só o pedaço diferente
    receber(t, mostrar) {
      const o = v.state.doc.toString(); t = t.replace(/\r\n?/g, '\n'); if (o === t) return;
      let a = 0, x = o.length, y = t.length; while (a < x && a < y && o[a] === t[a]) a++; while (x > a && y > a && o[x - 1] === t[y - 1]) { x--; y--; }
      calado = true;
      try { v.dispatch({ changes: { from: a, to: x, insert: t.slice(a, y) }, selection: mostrar ? { anchor: y } : undefined, scrollIntoView: !!mostrar }); } finally { calado = false; }
    },
    trocar(a, b, x, cur) { v.dispatch({ changes: { from: a, to: b, insert: x }, selection: cur === undefined ? undefined : { anchor: cur }, userEvent: 'input', scrollIntoView: cur !== undefined }); },
    redesenhar: () => v.dispatch({ effects: refaz.of(null) }),
    // longe da tela as alturas são estimadas: confere de novo depois de desenhar
    irPara(p, y = 'start', yMargin = 16) {
      const n = ++vezes, vai = k => { if (n !== vezes) return; v.dispatch({ effects: EditorView.scrollIntoView(Math.min(p, v.state.doc.length), { y, yMargin }) }); if (k) requestAnimationFrame(() => requestAnimationFrame(() => vai(k - 1))); };
      vai(3);
    },
    acender(a, b) { v.dispatch({ effects: acende.of({ a, b }) }); setTimeout(() => v.dispatch({ effects: acende.of(null) }), 1700); },
    posEm: (x, y) => v.posAtCoords({ x, y }, false),
    noTopo: y => v.lineBlockAtHeight(y - v.documentTop).from,
    caixa: (a, b) => { const p = v.coordsAtPos(a, 1), q = v.coordsAtPos(b, -1); if (!p || !q) return null; const um = Math.abs(p.top - q.top) < 4; const r = v.contentDOM.getBoundingClientRect(); return { left: um ? p.left : r.left, right: um ? q.right : r.right, top: p.top, bottom: q.bottom, width: um ? q.right - p.left : r.width, height: q.bottom - p.top }; },
  };
}
