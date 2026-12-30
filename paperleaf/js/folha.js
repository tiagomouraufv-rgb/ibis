// A página em branco das notas: um texto Markdown só, sem blocos, formatado enquanto se escreve.
// O que é guardado continua sendo Markdown puro. As marcas (#, **, $…) somem quando o cursor sai delas.
import { EditorState, StateField, StateEffect, EditorView, Decoration, WidgetType, keymap, placeholder, history, historyKeymap, defaultKeymap, undo, redo, indentMore, indentLess, ensureSyntaxTree, syntaxTree, markdown, markdownLanguage, insertNewlineContinueMarkup, deleteMarkupBackward } from '../vendor/codemirror.js';
import { RE, YT, tex, youtubeId, equacoes, nomesDe, citar, slug } from './md.js';
import { md as mdPag } from './pages.js';
import { caixa } from './caixas.js';


// a fórmula é uma peça só para o analisador: um * ou _ dentro dela não vira negrito nem itálico
const Formula = { defineNodes: [{ name: 'Formula' }], parseInline: [{ name: 'Formula', before: 'Escape', parse(cx, c, pos) {
  if (c !== 36) return -1;
  const m = /^(?:\$\$[\s\S]+?\$\$|\$(?!\s)[^$\n]+?(?<!\s)\$(?!\d))/.exec(cx.slice(pos, cx.end));
  return m ? cx.addElement(cx.elt('Formula', pos, pos + m[0].length)) : -1;
} }] };

// cada tecla refaz a página: o que não mudou sai daqui
const feitos = new Map(), md = (src, p, mais) => {
  const k = (mais ? mais.n0 + JSON.stringify(mais.nomes) : '') + '\u0001' + src; let r = feitos.get(k);
  if (r === undefined) { if (feitos.size > 800) feitos.clear(); feitos.set(k, r = mdPag(src, p, mais)); }
  return r;
};
const TEX = new Map(), texG = (t, s, n) => { const k = +!!s + '|' + n + '|' + t; let r = TEX.get(k); if (r === undefined) { if (TEX.size > 1500) TEX.clear(); TEX.set(k, r = tex(t, s, n)); } return r; };

// ---------- peças desenhadas no meio do texto ----------
class Peca extends WidgetType {
  constructor(html, cls, bloco, viva) { super(); this.html = html; this.cls = cls; this.bloco = bloco; this.viva = viva; }
  eq(o) { return o.html === this.html && o.cls === this.cls && o.bloco === this.bloco; }
  toDOM() { const e = document.createElement(this.bloco ? 'div' : 'span'); e.className = this.cls; e.innerHTML = this.html; return e; }
  ignoreEvent() { return !!this.viva; }          // as peças vivas têm botões; nas outras, o clique leva o cursor até a marca
}
const some = Decoration.replace({}), cor = (c, attributes) => Decoration.mark({ class: c, attributes }), lin = (c, attributes) => Decoration.line({ class: c, attributes });
const barra = L => `<span class="pbar">${L.map(([a, t]) => `<button type="button" data-p="${a}">${t}</button>`).join('')}</span>`;
const MARCA = { StrongEmphasis: 'fb', Emphasis: 'fi', Strikethrough: 'fs', InlineCode: 'fc', Link: 'fl' };
const PEDACO = { EmphasisMark: 1, StrikethroughMark: 1, CodeMark: 1, LinkMark: 1, URL: 1, LinkTitle: 1 };

function montar(state, foco) {
  const doc = state.doc, t = doc.toString(), D = [], atomos = [], pecas = [], fora = [], sel = state.selection.ranges;
  const toca = (a, b) => foco && sel.some(r => r.from <= b && r.to >= a);
  const tocaLinha = (a, b = a) => toca(doc.lineAt(a).from, doc.lineAt(b).to);
  const dentro = (a, b) => fora.some(o => o[0] <= a && b <= o[1]), cruza = (a, b) => fora.some(o => o[0] < b && a < o[1]);
  const por = (d, a, b) => D.push(d.range(a, b));
  const sozinha = (a, b) => { const l = doc.lineAt(a), m = doc.lineAt(b); return !t.slice(l.from, a).trim() && !t.slice(b, m.to).trim() ? [l.from, m.to] : null; };
  const peca = (tipo, a, b, html, cls, bots) => {
    const s = sozinha(a, b), [x, y] = s || [a, b];
    const d = Decoration.replace({ widget: new Peca(html + (bots ? barra(bots) : ''), cls + (s ? ' bl' : ''), !!s, !!bots), block: !!s });
    por(d, x, y); atomos.push(d.range(x, y)); pecas.push({ tipo, a: x, b: y, de: a, ate: b }); fora.push([x, y]);
  };
  const linhas = (a, b, f) => { for (let p = a, i = 0; p <= b; i++) { const l = doc.lineAt(p); f(l, i); p = l.to + 1; } };
  const entrou = (a, b) => foco && sel.some(r => r.from > a && r.to < b);
  const eqs = equacoes(t), nomes = nomesDe(eqs), mais = p => ({ n0: eqs.filter(e => e.a < p).length, nomes });
  const T = ensureSyntaxTree(state, doc.length, 120) || syntaxTree(state), F = [];

  for (const m of t.matchAll(RE)) { const a = m.index, b = a + m[0].length; if (m[1] !== undefined) fora.push([a, b]); else F.push({ a, b, x: m[2] ?? m[3] ?? m[4] ?? m[5] ?? m[6], sep: (m[2] ?? m[3] ?? m[6]) !== undefined }); }
  T.iterate({ enter(n) {
    if (n.name === 'Blockquote') {
      const m = /^>\s*\[!([^\]\s]+)\][+-]?/.exec(t.slice(n.from, n.to)); if (!m) return false;
      const a = doc.lineAt(n.from).from, b = doc.lineAt(n.to).to, src = t.slice(a, b);
      if (!toca(a, b)) { for (let i = fora.length; i--;) if (fora[i][0] >= a && fora[i][1] <= b) fora.splice(i, 1); peca('caixa', a, b, md(src, true, mais(a)), 'pv pcx'); }
      else { const c = (caixa(m[1]) || { color: '#086DDD' }).color; linhas(a, b, (l, i) => por(lin('fco' + (i ? '' : ' um'), { style: '--co:' + c }), l.from, l.from)); }
      return false;
    }
    if (n.name === 'FencedCode') {
      const src = t.slice(n.from, n.to), i = fora.findIndex(o => o[0] === n.from && o[1] === n.to);
      if (/^```html\b/i.test(src) && /\n[ \t]*```[ \t]*$/.test(src) && !entrou(n.from, n.to)) { if (i >= 0) fora.splice(i, 1); peca('sim', n.from, n.to, soMiolo(md(src, true)), 'pfig', [['fonte', 'Editar o código'], ['tirar', 'Tirar']]); }
      else if (!dentro(n.from, n.to)) fora.push([n.from, n.to]);
      return false;
    }
    if (n.name !== 'Table') return;
    const a = doc.lineAt(n.from).from, b = doc.lineAt(n.to).to;
    if (!cruza(a, b)) { if (toca(a, b)) fora.push([a, b]); else peca('tabela', a, b, md(t.slice(a, b), true, mais(a)), 'pv ptab', [['editar', 'Editar tabela'], ['tirar', 'Tirar']]); }
    return false;
  } });
  for (const m of t.matchAll(/!\[[^\]\n]*\]\((?:fig|img):[\w-]+\)/g)) { const a = m.index, b = a + m[0].length; if (!cruza(a, b)) peca('fig', a, b, soMiolo(md(m[0], true)), 'pfig', [['desenho', 'Editar desenho'], ['tirar', 'Tirar']]); }
  for (const m of t.matchAll(/!\[[^\]\n]*\]\((audio|html):[\w-]+\)/g)) { const a = m.index, b = a + m[0].length; if (!cruza(a, b)) peca(m[1] === 'audio' ? 'aud' : 'sim', a, b, soMiolo(md(m[0], true)), 'pfig', [['tirar', 'Tirar']]); }
  for (const m of t.matchAll(/\[[^\]\n]*\]\(dado:[\w-]+\)/g)) { const a = m.index, b = a + m[0].length; if (!cruza(a, b)) { const d = Decoration.replace({ widget: new Peca(soMiolo(md(m[0], true)), 'pdado') }); por(d, a, b); atomos.push(d.range(a, b)); fora.push([a, b]); } }
  for (const m of t.matchAll(YT)) { const a = m.index, b = a + m[0].length; if (youtubeId(m[1]) && !cruza(a, b) && !toca(a, b)) peca('yt', a, b, soMiolo(md(m[0], true)), 'pyt', [['tirar', 'Tirar']]); }
  for (const f of F) {
    if (cruza(f.a, f.b)) continue; fora.push([f.a, f.b]);
    const s = f.sep && sozinha(f.a, f.b), html = /[^\s]/.test(f.x.replace(/\\eqn(?![a-z])|\\label\{[^}]*\}/g, '')) ? texG(citar(f.x, nomes), f.sep, eqs.find(e => e.a === f.a)?.n || 0) : '';
    if (!html || toca(f.a, f.b)) {
      por(cor('fm'), f.a, f.b);
      if (html) por(Decoration.widget({ widget: new Peca(html, 'fprev' + (s ? ' bl' : ''), !!s), side: 1, block: !!s }), s ? s[1] : f.b, s ? s[1] : f.b);
    } else if (s) por(Decoration.replace({ widget: new Peca(html, 'feq', true), block: true }), s[0], s[1]);
    else por(Decoration.replace({ widget: new Peca(html, 'ftex') }), f.a, f.b);
  }
  for (const m of t.matchAll(/\\(?:eq)?ref\{[^}\n]+\}/g)) {
    const a = m.index, b = a + m[0].length; if (cruza(a, b)) continue; fora.push([a, b]);
    if (toca(a, b)) por(cor('fm'), a, b); else { const d = Decoration.replace({ widget: new Peca(citar(m[0], nomes), 'frf') }); por(d, a, b); }
  }
  for (const m of t.matchAll(/\[\[#([^\]|\n]+)(?:\|([^\]\n]+))?\]\]/g)) {
    const a = m.index, b = a + m[0].length; if (cruza(a, b)) continue; fora.push([a, b]);
    if (toca(a, b)) { por(cor('fl'), a, b); continue; }
    const i = m[2] ? b - 2 - m[2].length : a + 3; por(some, a, i); por(cor('fl', { 'data-href': '#' + slug(m[1]) }), i, b - 2); por(some, b - 2, b);
  }
  for (const [re, c, k] of [[/<u>([^\n]*?)<\/u>/g, 'fu', [3, 4]], [/==(?=\S)([^\n]*?\S)==/g, 'fh', [2, 2]]]) for (const m of t.matchAll(re)) {
    const a = m.index, b = a + m[0].length; if (dentro(a, b) || cruza(a, a + k[0]) || cruza(b - k[1], b) || !m[1]) continue;
    por(cor(c), a, b); const d = toca(a, b) ? cor('fmk') : some; por(d, a, a + k[0]); por(d, b - k[1], b);
  }
  T.iterate({ enter(n) {
    const { name, from: a, to: b } = n, pai = n.node.parent;
    if (name === 'FencedCode' || name === 'CodeBlock') { for (let p = a; p <= b;) { const l = doc.lineAt(p); por(lin('fpre'), l.from, l.from); p = l.to + 1; } return false; }
    if (a < b && dentro(a, b) && name !== 'Document' && name !== 'InlineCode' && pai?.name !== 'InlineCode') return false;
    const h = /^(?:ATX|Setext)Heading(\d)$/.exec(name);
    if (h) { const l = doc.lineAt(a); por(lin('fh' + h[1]), l.from, l.from); return; }
    if (name === 'HeaderMark') { const at = pai.name.startsWith('ATX'), e = at && a === pai.from && t[b] === ' ' ? b + 1 : b; por(tocaLinha(a) || !at ? cor('fmk') : some, a, e); return; }
    if (name === 'Link' && !n.node.getChild('URL')) return;          // [1] é só um número entre colchetes
    if (name === 'Link' && b > a) { const u = n.node.getChild('URL'); por(cor('fl', toca(a, b) ? undefined : { 'data-href': t.slice(u.from, u.to) }), a, b); return; }
    if (MARCA[name] && b > a) { por(cor(MARCA[name]), a, b); return; }
    if (PEDACO[name] && b > a) { if (MARCA[pai?.name] && (pai.name !== 'Link' || pai.getChild('URL'))) por(toca(pai.from, pai.to) ? cor('fmk') : some, a, b); return; }
    if (name === 'Image') { if (!toca(a, b)) por(Decoration.replace({ widget: new Peca(soMiolo(md(t.slice(a, b), true)), 'pimg') }), a, b); return false; }
    if (name === 'Blockquote') { for (let p = a; p <= b;) { const l = doc.lineAt(p); por(lin('fq'), l.from, l.from); p = l.to + 1; } return; }
    if (name === 'QuoteMark') { por(tocaLinha(a) ? cor('fmk') : some, a, t[b] === ' ' ? b + 1 : b); return; }
    if (name === 'ListMark') {
      const l = doc.lineAt(a); por(lin('fli'), l.from, l.from);
      if (pai.parent?.name === 'BulletList') { const cx = /^ \[[ xX]\] /.test(t.slice(b, b + 5)); por(cx ? some : Decoration.replace({ widget: new Peca('•', 'fbul') }), a, cx ? b + 1 : b); }
      return;
    }
    if (name === 'TaskMarker') { por(Decoration.replace({ widget: new Peca(`<input type="checkbox" data-p="marcar" aria-label="Feito"${/x/i.test(t.slice(a, b)) ? ' checked' : ''}>`, 'fcx', false, true) }), a, b); return; }
    if (name === 'HorizontalRule' && !tocaLinha(a)) por(Decoration.replace({ widget: new Peca('<hr>', 'fhr', false) }), a, b);
  } });
  return { foco, pecas, deco: Decoration.set(D, true), atomos: Decoration.set(atomos, true) };
}
const soMiolo = h => h.trim().replace(/^<p>([\s\S]*)<\/p>$/, '$1');

const mudaFoco = StateEffect.define();
const campo = StateField.define({
  create: s => montar(s, false),
  update(v, tr) {
    let f = v.foco; for (const e of tr.effects) if (e.is(mudaFoco)) f = e.value;
    return tr.docChanged || tr.selection || f !== v.foco || syntaxTree(tr.state) !== syntaxTree(tr.startState) ? montar(tr.state, f) : v;
  },
  provide: c => [EditorView.decorations.from(c, v => v.deco), EditorView.atomicRanges.of(w => w.state.field(c).atomos)],
});

// Enter num item vazio termina a lista e já deixa a linha vazia que separa o parágrafo seguinte
const fimDaLista = w => { const r = w.state.selection.main, l = w.state.doc.lineAt(r.head); if (!r.empty || r.head !== l.to || !/^(?:[-*+]|\d+[.)]) (?:\[[ xX]\] ?)?$/.test(l.text) || l.number === 1 || !w.state.doc.line(l.number - 1).text.trim()) return false; w.dispatch({ changes: { from: l.from, to: l.to, insert: '\n' }, selection: { anchor: l.from + 1 }, userEvent: 'input', scrollIntoView: true }); return true; };

// ---------- a folha ----------
export function criarFolha(pai, { texto = '', dica = '', nome = 'Texto da nota', muda, dado, editarTabela, imagens, salvar, link, desenho }) {
  feitos.clear();
  let fimCmd = -1;                                  // logo depois de \alpha posto pelo painel, uma letra precisa de espaço
  const formulaEm = (s, a, b) => { for (const m of s.doc.toString().matchAll(RE)) if (m[1] === undefined) { const x = m.index, y = x + m[0].length, k = m[6] ? 14 : m[4] === undefined ? 2 : 1; if (a >= x + k && b <= y - k) return { x, y }; } return null; };
  const sairDaFormula = w => { const r = w.state.selection.main, f = formulaEm(w.state, r.from, r.to); if (!f) return false; w.dispatch({ selection: { anchor: f.y }, scrollIntoView: true }); return true; };
  const v = new EditorView({ parent: pai, state: EditorState.create({ doc: texto, extensions: [
    history(), campo, EditorView.lineWrapping, placeholder(dica),
    markdown({ base: markdownLanguage, extensions: [Formula], addKeymap: false, completeHTMLTags: false }),
    keymap.of([
      { key: 'Mod-b', run: () => (envolver('**', '**'), true) }, { key: 'Mod-i', run: () => (envolver('*', '*'), true) }, { key: 'Mod-u', run: () => (envolver('<u>', '</u>'), true), preventDefault: true },
      { key: 'Mod-s', run: () => (salvar?.(), true), preventDefault: true },
      { key: 'Tab', run: w => sairDaFormula(w) || (/^\s*(?:[-*+]|\d+[.)]) /.test(w.state.doc.lineAt(w.state.selection.main.head).text) && indentMore(w)), shift: indentLess },
      { key: 'Enter', run: w => fimDaLista(w) || insertNewlineContinueMarkup(w) }, { key: 'Backspace', run: deleteMarkupBackward }, ...historyKeymap, ...defaultKeymap]),
    EditorView.contentAttributes.of({ id: 'em', 'aria-label': nome, spellcheck: 'true', autocorrect: 'on', autocapitalize: 'sentences', lang: 'pt-BR' }),
    EditorView.focusChangeEffect.of((s, f) => mudaFoco.of(f)),
    EditorView.inputHandler.of((w, a, b, x) => { if (w.composing) return false; const era = fimCmd; fimCmd = -1; if (a !== era || a !== b || !/^[a-z]/i.test(x)) return false; w.dispatch({ changes: { from: a, insert: ' ' + x }, selection: { anchor: a + 1 + x.length }, userEvent: 'input.type' }); return true; }),
    EditorView.updateListener.of(u => {
      if (!u.docChanged) return; muda?.();
      const p = u.state.selection.main.head;
      if (u.transactions.some(x => x.isUserEvent('input')) && u.state.sliceDoc(Math.max(0, p - 10), p) === '\\dadochave') setTimeout(() => dado?.(), 0);
    }),
    EditorView.domEventHandlers({
      // teclado do celular: a palavra só está pronta no fim da composição
      compositionend: (e, w) => { const p = fimCmd; fimCmd = -1; if (p >= 0) setTimeout(() => { if (/^[a-z]/i.test(w.state.sliceDoc(p, p + 1)) && /\\[a-z]+$/i.test(w.state.sliceDoc(Math.max(0, p - 24), p))) w.dispatch({ changes: { from: p, insert: ' ' }, userEvent: 'input' }); }, 30); return false; },
      paste: e => { const L = [...(e.clipboardData?.files || [])].filter(f => f.type.startsWith('image/')); if (!L.length || !imagens) return false; e.preventDefault(); imagens(L); return true; },
      drop: (e, w) => { const L = [...(e.dataTransfer?.files || [])].filter(f => f.type.startsWith('image/')); if (!L.length || !imagens) return false; e.preventDefault(); const p = w.posAtCoords({ x: e.clientX, y: e.clientY }); if (p !== null) w.dispatch({ selection: { anchor: p } }); imagens(L); return true; },
    }),
  ] }) });
  // botões que ficam dentro das peças (sem tirar o cursor do texto)
  v.contentDOM.addEventListener('mousedown', e => { if (e.target.closest?.('[data-p]') || (!e.button && e.target.closest?.('[data-href]'))) { e.preventDefault(); if (e.target.closest('[data-href]')) e.stopPropagation(); } }, true);
  v.contentDOM.addEventListener('click', e => {
    const h = e.target.closest?.('[data-href]'); if (h) { if (main().empty) { e.preventDefault(); link?.(h.dataset.href); } return; }
    const b = e.target.closest?.('[data-p]'); if (!b) return; e.preventDefault();
    const w = b.closest('.pfig,.ptab,.pyt,.fcx'), at = v.posAtDOM(w);
    if (b.dataset.p === 'marcar') { v.dispatch({ changes: { from: at + 1, to: at + 2, insert: /x/i.test(v.state.sliceDoc(at + 1, at + 2)) ? ' ' : 'x' }, userEvent: 'input' }); return; }
    const p = v.state.field(campo).pecas.find(p => p.a <= at && at <= p.b); if (!p) return;
    if (b.dataset.p === 'desenho') { const i = w.querySelector('img[data-b]'), f = /\]\(fig:([\w-]+)\)$/.exec(v.state.sliceDoc(p.a, p.b)); if (i) desenho?.(i.dataset.b, f && f[1]).then(r => { if (r) feitos.clear(); }); return; }
    if (b.dataset.p === 'editar') { editarTabela(v.state.sliceDoc(p.a, p.b), t => { v.dispatch({ changes: { from: p.a, to: p.b, insert: t }, selection: { anchor: Math.min(p.a + t.length + 1, v.state.doc.length - (p.b - p.a) + t.length) }, userEvent: 'input' }); }); return; }
    if (b.dataset.p === 'fonte') { v.dispatch({ selection: { anchor: p.a + v.state.sliceDoc(p.a, p.b).indexOf('\n') + 1 }, effects: mudaFoco.of(true) }); v.focus(); return; }
    const fimL = Math.min(v.state.doc.length, p.b + (p.a === p.de && v.state.sliceDoc(p.b, p.b + 1) === '\n' && v.state.doc.lineAt(p.a).from === p.a ? 1 : 0));
    v.dispatch({ changes: { from: p.a, to: fimL }, userEvent: 'delete' });
  });

  const main = () => v.state.selection.main, doc = (a, b) => v.state.sliceDoc(a, b);
  const troca = (from, to, insert, a, b = a) => { v.dispatch({ changes: { from, to, insert }, selection: { anchor: a, head: b }, effects: mudaFoco.of(true), userEvent: 'input', scrollIntoView: true }); v.focus(); };
  function envolver(a, z) {
    const s = main(); let { from: i, to: j } = s;
    while (i < j && /\s/.test(doc(i, i + 1))) i++; while (j > i && /\s/.test(doc(j - 1, j))) j--;
    // cursor no fim do trecho formatado: o mesmo botão sai dele (ou desfaz, se ainda não há nada dentro)
    const L = v.state.doc.lineAt(i), dep = doc(j, L.to);
    if (i === j && dep.startsWith(z) && (a !== '*' || !/^\*\*(?!\*)/.test(dep)) && doc(L.from, i).includes(a) && !doc(L.from, i).endsWith(a)) { v.dispatch({ selection: { anchor: i + z.length } }); v.focus(); return; }
    const x = doc(i, j), so = k => a !== '*' || !/(^|[^*])\*\*$/.test(k);
    if (doc(i - a.length < 0 ? 0 : i - a.length, i) === a && doc(j, j + z.length) === z && so(doc(Math.max(0, i - 3), i))) {
      troca(i - a.length, j + z.length, x, i - a.length, j - a.length); return;
    }
    if (x.length > a.length + z.length && x.startsWith(a) && x.endsWith(z) && (a !== '*' || !x.startsWith('**') || x.startsWith('***'))) { const n = x.slice(a.length, -z.length); troca(i, j, n, i, i + n.length); return; }
    const n = x.split('\n').map(l => l.trim() || i === j ? a + l + z : l).join('\n');
    if (i === j) troca(i, j, n, i + a.length); else if (x.includes('\n')) troca(i, j, n, i, i + n.length); else troca(i, j, n, i + a.length, i + a.length + x.length);
  }
  function linha(p) {
    const s = main(), A = v.state.doc.lineAt(s.from), B = v.state.doc.lineAt(s.to), L = doc(A.from, B.to).split('\n'), PRE = /^(\s*)(#{1,6} |> |[-*+] \[[ xX]\] |[-*+] |\d+[.)] )?/;
    const num = p === '1. ', tem = l => num ? /^\s*\d+[.)] /.test(l) : (PRE.exec(l)[2] || '') === p, uteis = L.filter(l => l.trim()), tira = uteis.length && uteis.every(tem); let k = 0;
    const N = L.map(l => !l.trim() && L.length > 1 ? l : l.replace(PRE, (m, e) => e + (tira ? '' : num ? ++k + '. ' : p))), n = N.join('\n');
    troca(A.from, B.to, n, L.length > 1 ? A.from : A.from + Math.max(0, N[0].length - (A.to - s.head)), L.length > 1 ? A.from + n.length : undefined);
  }
  function inserir(x, bloco, k) {
    const { from, to } = main(); if (!bloco) { troca(from, to, x, from + x.length); return; }
    const a = doc(0, from), b = doc(to, v.state.doc.length), pre = !a.trim() || a.endsWith('\n\n') ? '' : a.endsWith('\n') ? '\n' : '\n\n', pos = b.startsWith('\n\n') ? '' : b.startsWith('\n') ? '\n' : '\n\n';
    troca(from, to, pre + x + pos, from + pre.length + (k ?? x.length + 2));
  }
  function simbolo(c) {
    const { from, to } = main(), q = doc(from, to), vazia = doc(from - 1 < 0 ? 0 : from - 1, from) === '$' && doc(to, to + 1) === '$', f = vazia || formulaEm(v.state, from, to);
    let x = c.includes('@') ? c : c + (q && !f ? ' @' : ''), k = x.indexOf('@'); x = x.replace('@', () => q);
    if (f && /\\[a-z]+$/i.test(doc(Math.max(0, from - 24), from)) && /^[a-z]/i.test(x)) { x = ' ' + x; if (k >= 0) k++; }
    const d = f ? 0 : 1, at = from + d + (k < 0 ? x.length : k + q.length);
    if (!f) x = '$' + x + '$';
    troca(from, to, x, at); fimCmd = k < 0 && /\\[a-z]+$/i.test(c) ? at : -1;
  }
  function equacao(sep) {
    const { from, to } = main(), q = doc(from, to).trim();
    if (!sep) { troca(from, to, '$' + q + '$', from + 1, from + 1 + q.length); return; }
    const a = doc(0, from), pre = !a.trim() || a.endsWith('\n\n') ? '' : a.endsWith('\n') ? '\n' : '\n\n', b = doc(to, v.state.doc.length), i = from + pre.length + 3;
    troca(from, to, pre + '$$\n' + q + '\n$$' + (b.startsWith('\n\n') ? '' : b.startsWith('\n') ? '\n' : '\n\n'), i, i + q.length);
  }
  // figura ou trecho solto na página: o cursor vai para o fim do parágrafo (ou da citação) embaixo do ponteiro
  const ponto = (x, y) => { const p = v.posAtCoords({ x, y }, false), q = v.state.field(campo).pecas.find(k => k.a <= p && p <= k.b), D = v.state.doc; let l = D.lineAt(q ? q.b : p); while (l.text.trim() && l.number < D.lines && D.line(l.number + 1).text.trim()) l = D.line(l.number + 1); v.dispatch({ selection: { anchor: l.to } }); };
  // põe um \\label ou outro trecho num lugar do texto sem levar o cursor
  const inserirEm = (p, x) => v.dispatch({ changes: { from: p, insert: x }, userEvent: 'input' });
  // leva até o título com esse endereço
  const secao = id => { for (let i = 1; i <= v.state.doc.lines; i++) { const l = v.state.doc.line(i), m = /^#{1,6}\s+(.+)$/.exec(l.text); if (m && slug(m[1].replace(/[*_`=$]/g, '')) === id) { v.dispatch({ effects: EditorView.scrollIntoView(l.from, { y: 'start', yMargin: 20 }) }); return true; } } return false; };
  return {
    v, ponto, inserirEm, secao, cursor: () => main().head, levar: p => { v.dispatch({ selection: { anchor: p }, scrollIntoView: true }); v.focus(); }, valor: () => v.state.doc.toString(), foco: () => v.focus(), envolver, linha, inserir, simbolo, equacao, sair: () => { sairDaFormula(v); v.focus(); },
    desfazer: () => { undo(v); v.focus(); }, refazer: () => { redo(v); v.focus(); },
    // o texto em volta do cursor, para o dado-chave combinar com o parágrafo; tira o \dadochave digitado
    volta: () => { const { from, to } = main(); return { a: doc(0, from).replace(/\\dadochave$/, ''), b: doc(to, v.state.doc.length) }; },
    limparComando: () => { const { from } = main(); if (doc(Math.max(0, from - 10), from) === '\\dadochave') v.dispatch({ changes: { from: from - 10, to: from }, userEvent: 'delete' }); },
    selecao: () => doc(main().from, main().to), trocarTudo: (x, y) => { const t = v.state.doc.toString(), L = []; for (let i = t.indexOf(x); i >= 0; i = t.indexOf(x, i + x.length)) L.push({ from: i, to: i + x.length, insert: y }); if (L.length) v.dispatch({ changes: L, userEvent: 'input' }); },
    fim: () => v.dispatch({ selection: { anchor: v.state.doc.length } }), destruir: () => v.destroy(),
  };
}
