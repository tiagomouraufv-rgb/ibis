// Ligações entre o Leitor e o Paperleaf: a lista do que há aqui (para o Paperleaf montar links), a escolha de uma
// página do Paperleaf como destino de link, e a nota de livro (capítulo ou seção que vira nota num tema de lá).
import * as S from './store.js';
import { db } from './db.js';
import { h, clear, toast, uid, fold, debounce, modal } from './util.js';
import * as IX from './plindex.js';
import { isAndroidApp, nativeCall } from './platform.js';
import { isDjvu, openPdf, pageText } from './pdfdoc.js';
import { headings } from './md.js';
import { nbPageList } from './notebook.js';

// ---------- o que há neste Leitor ----------
// { v:1, docs:[{ i, k, t, au, n, ps (chaves das páginas do caderno), toc:[[nome, nível, chave, página]], isbn, ed, y, pub }] }
const KV_TOC = 'plSumarios';   // { id do documento: { n, toc } }: o sumário de cada PDF, guardado quando ele é aberto
let sums = null, ultimo = '';
const sumarios = async () => sums || (sums = await db.kvGet(KV_TOC, {}));
const autores = d => d.livro && d.livro.au || (d.meta && d.meta.authors || []).map(a => ((a.given || '') + ' ' + (a.family || '')).trim()).filter(Boolean).join(', ');

export async function montarIndice() {
  const T = await sumarios();
  const docs = (await S.allDocs()).filter(d => !d.supl && (!d.kind || d.kind === 'text' || d.kind === 'notebook')).map(d => {
    const L = d.livro || {}, o = { i: d.id, k: d.kind === 'text' ? 'text' : d.kind === 'notebook' ? 'nb' : isDjvu(d) ? 'djvu' : 'pdf', t: (L.t || S.docTitle(d)).slice(0, 300) };
    if (o.k === 'text') o.toc = headings(d.md || '').slice(0, 300).map(x => [x.text.slice(0, 160), x.level, x.id]);
    else if (o.k === 'nb') { const P = nbPageList(d); o.ps = P.map(p => p.key); o.n = P.length; }
    else { const s = T[d.id]; if (s) { o.n = s.n; o.toc = s.toc; } }
    const x = { au: autores(d), isbn: L.isbn, ed: L.ed, y: L.y || d.meta && d.meta.year, pub: L.pub };
    for (const k in x) if (x[k]) o[k] = String(x[k]).slice(0, 300);
    return o;
  });
  return JSON.stringify({ v: 1, docs });
}
export async function publicar() {
  if (IX.estado() !== 'ok' || IX.versao() < 4) return;   // sem Paperleaf aqui, ou versão que não usa esta lista
  const t = await montarIndice(); if (t === ultimo) return;
  if (isAndroidApp) { const r = await nativeCall('paperleafSend', 'leitor-indice', t); if (!r.ok) throw new Error(r.msg); }
  else await new Promise((ok, no) => {
    const q = indexedDB.open('leitor-indice', 1); q.onupgradeneeded = () => q.result.createObjectStore('kv', { keyPath: 'k' }); q.onerror = () => no(q.error);
    q.onsuccess = () => { const b = q.result, x = b.transaction('kv', 'readwrite'); x.objectStore('kv').put({ k: 'indice', v: t }); x.oncomplete = () => { b.close(); ok(); }; x.onerror = x.onabort = () => { b.close(); no(x.error); }; };
  });
  ultimo = t;
}
const publica = debounce(() => publicar().catch(e => console.warn('lista para o Paperleaf', e)), 2500);

const nivelar = (L, nv, rot, out) => { for (const s of L) { out.push([s.title.slice(0, 160), nv, 'p' + s.page, rot ? rot[s.page - 1] : s.page]); nivelar(s.kids, nv + 1, rot, out); } return out; };
// chamada quando um PDF ou DjVu termina de abrir
export async function aprender(doc, hd) {
  if (!doc || doc.kind || doc.supl || !hd) return;
  const { pdfTree } = await import('./aipanel.js'), t = await pdfTree(hd), T = await sumarios(), novo = { n: t.n, toc: nivelar(t.chapters, 1, t.labels, []).slice(0, 500) };
  if (JSON.stringify(T[doc.id]) === JSON.stringify(novo)) return;
  T[doc.id] = novo; await db.kvSet(KV_TOC, T); publica();
}
export function iniciar() {
  S.on('docs', publica);
  IX.aoMudarIndice(publica); publica();
  document.addEventListener('visibilitychange', () => { if (document.hidden) publicar().catch(() => {}); });
}

// ---------- escolher uma página do Paperleaf ----------
const LUGARES = [['', 'Página inteira'], ['em=notas', 'Minhas notas'], ['em=dados', 'Dados-chave'], ['em=graficos', 'Gráficos'], ['em=trechos', 'Trechos'], ['em=suplementar', 'Material suplementar']];
const limpo = s => String(s || '').replace(/<[^>]+>/g, '').replace(/[[\]]/g, '').trim();
// desenha a escolha em "el"; devolve { valor() } com { href, label } ou null
export function escolher(el) {
  const st = { alvo: null, em: '' };
  if (!IX.ligavel()) {
    el.append(h('p.muted', IX.estado() === 'ausente' ? (isAndroidApp ? 'O Paperleaf não está instalado neste aparelho.' : 'O Paperleaf ainda não foi aberto neste navegador.') : 'Atualize o Paperleaf para a versão 1.6.0 ou mais nova e abra-o uma vez neste aparelho.'));
    return { valor: () => null };
  }
  const busca = h('input', { type: 'search', placeholder: 'Procurar artigo, nota, tema ou técnica' }), lista = h('div.picklist.short'), lugar = h('div'), P = IX.paginas();
  const secao = () => {
    clear(lugar); if (!st.alvo || st.alvo.h !== 'artigo') return;
    const s = h('select', { onchange: () => { st.em = s.value; } }, LUGARES.map(([v, l]) => h('option', { value: v }, l))); s.value = st.em; lugar.append(h('label.field', h('span', 'Lugar da página'), s));
  };
  const des = () => {
    clear(lista); const w = fold(busca.value).split(/\s+/).filter(Boolean);
    const L = P.filter(p => { const t = fold(p.t + ' ' + p.s); return w.every(x => t.includes(x)); });
    for (const p of L.slice(0, 60)) lista.append(h('button.pickrow', { type: 'button', 'aria-pressed': String(st.alvo === p), onclick: () => { st.alvo = p; st.em = ''; des(); secao(); } }, h('span.clamp', limpo(p.t)), h('span.muted', p.nome + (p.s ? ' · ' + p.s : ''))));
    if (!L.length) lista.append(h('p.muted', 'Nada encontrado.')); else if (L.length > 60) lista.append(h('p.muted', 'E mais ' + (L.length - 60) + '. Escreva um pedaço do nome.'));
  };
  busca.addEventListener('input', des); des(); el.append(busca, lista, lugar);
  return { valor: () => st.alvo && { href: 'paperleaf://' + st.alvo.h + '/' + st.alvo.id + (st.em ? '?' + st.em : ''), label: limpo(st.alvo.t).slice(0, 120) + (st.em ? ', ' + LUGARES.find(l => l[0] === st.em)[1] : '') } };
}

// ---------- dados do livro ----------
const CAMPOS = [['t', 'Título do livro'], ['au', 'Autores'], ['ed', 'Edição'], ['isbn', 'ISBN'], ['y', 'Ano'], ['pub', 'Editora']];
export function isbnValido(s) {
  const d = String(s || '').replace(/[^\dXx]/g, '').toUpperCase();
  if (/^97[89]\d{10}$/.test(d)) return [...d].reduce((t, c, i) => t + c * (i % 2 ? 3 : 1), 0) % 10 ? '' : d;
  if (/^\d{9}[\dX]$/.test(d)) return [...d].reduce((t, c, i) => t + (c === 'X' ? 10 : +c) * (10 - i), 0) % 11 ? '' : d;
  return '';
}
const ORD = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10, primeira: 1, segunda: 2, terceira: 3, quarta: 4, quinta: 5, sexta: 6, sétima: 7, oitava: 8, nona: 9, décima: 10 };
export function lerFicha(txt) {
  const o = {}; let m;
  for (const x of txt.matchAll(/(?:97[89][-\s–]?)?(?:\d[-\s–]?){9}[\dXx]\b/g)) { const i = isbnValido(x[0]); if (i && (i.length === 13 || /isbn[^\n]{0,30}$/i.test(txt.slice(Math.max(0, x.index - 40), x.index)))) { o.isbn = i; break; } }
  if ((m = /\b(\d{1,2})\s*(?:st|nd|rd|th|ª|a\.?)\s*(?:ed\.|edition|edição)/i.exec(txt))) o.ed = m[1] + 'ª ed.';
  else if ((m = new RegExp('(?:^|[^\\p{L}])(' + Object.keys(ORD).join('|') + ')\\s+(?:edition|edição)', 'iu').exec(txt))) o.ed = ORD[m[1].toLowerCase()] + 'ª ed.';
  if ((m = /(?:©|\(c\)|copyright)\s*(?:©\s*)?(?:by\s+)?((?:19|20)\d\d)/i.exec(txt))) o.y = m[1];
  return o;
}
async function doPdf(doc, hd) {
  let info = {}; try { info = ((await hd.pdf.getMetadata()) || {}).info || {}; } catch (e) { /* DjVu não tem */ }
  let txt = ''; for (let p = 1; p <= Math.min(10, hd.pdf.numPages); p++) txt += '\n' + await pageText(hd, p);
  const tit = String(info.Title || '').trim(), au = String(info.Author || '').trim();
  return { t: /\s/.test(tit) && !/\.(pdf|djvu|indd|docx?|tex|dvi)\b|untitled|microsoft/i.test(tit) ? tit : S.docTitle(doc).replace(/\.(pdf|djvu?)$/i, ''), au: autores(doc) || (/\s/.test(au) ? au : ''), ...lerFicha(txt) };
}
// catálogo aberto (Open Library): só o número do ISBN vai na pergunta
async function peloIsbn(isbn) {
  const r = await fetch('https://openlibrary.org/api/books?format=json&jscmd=data&bibkeys=ISBN:' + isbn); if (!r.ok) throw new Error('o catálogo respondeu ' + r.status);
  const b = (await r.json())['ISBN:' + isbn]; if (!b) return null;
  const nomes = l => (l || []).map(x => x.name).filter(Boolean).join(', ');
  return { t: [b.title, b.subtitle].filter(Boolean).join(': '), au: nomes(b.authors), pub: nomes(b.publishers), y: (/\d{4}/.exec(b.publish_date || '') || [''])[0] };
}

// ---------- nota de livro ----------
// "o": { doc, hd, trecho(): { pages, desc, cap, sec, sel, rot(p) }, anotacoes(pages) }
export function formNota(o) {
  const { doc, hd } = o, el = h('div.plivro'), campo = {}, aviso = h('p.muted'), falta = IX.estado() === 'ok' && IX.versao() < 4;
  const ficha = h('div.plcampos', CAMPOS.map(([k, l]) => { campo[k] = h('input', { type: 'text', autocomplete: 'off' }); return h('label.field', h('span', l), campo[k]); }));
  const por = (d, so) => { for (const [k] of CAMPOS) if (d[k] && (!so || !campo[k].value.trim())) campo[k].value = d[k]; };
  const lidos = () => { const r = {}; for (const [k] of CAMPOS) if (campo[k].value.trim()) r[k] = campo[k].value.trim(); return r; };
  const cata = h('button.sbtn.small', { type: 'button', onclick: async () => {
    const i = isbnValido(campo.isbn.value); if (!i) { toast('Escreva um ISBN válido, com 10 ou 13 números.'); return; }
    cata.disabled = true; try { const d = await peloIsbn(i); if (d) { por(d); toast('Dados do livro completados.'); } else toast('Este ISBN não está no catálogo aberto (Open Library). Preencha à mão.', 5000); } catch (e) { toast('Não consegui consultar o catálogo: ' + e.message, 5000); } cata.disabled = false;
  } }, 'Completar pelo ISBN (internet)');
  const tit = h('input', { type: 'text', autocomplete: 'off' }), corpo = h('textarea', { rows: 4, placeholder: 'Opcional. Aceita Markdown e LaTeX ($…$). Dá para continuar escrevendo no Paperleaf.' });
  const comAnn = h('input', { type: 'checkbox' }), T = IX.temas(), novo = h('input', { type: 'text', autocomplete: 'off', placeholder: 'Nome do tema' });
  const tema = h('select', { onchange: () => { novo.parentNode.style.display = tema.value === '+' ? '' : 'none'; } }, T.map(t => h('option', { value: t.id }, t.t)), h('option', { value: '+' }, 'Novo tema…'));
  tema.value = T.some(t => t.id === localStorage.getItem('leitor-pl-tema')) ? localStorage.getItem('leitor-pl-tema') : T.length ? T[0].id : '+'; if (!T.length) novo.value = 'Livros';
  const cxNovo = h('label.field', { style: { display: tema.value === '+' ? '' : 'none' } }, h('span', 'Novo tema'), novo);
  const go = h('button.pbtn', { type: 'button', onclick: async () => {
    const s = o.trecho(), L = lidos(); if (!s.pages.length) { toast('Escolha o capítulo, a seção ou as páginas.'); return; } if (!L.t) { toast('Escreva o título do livro.'); campo.t.focus(); return; }
    if (tema.value === '+' && !novo.value.trim()) { toast('Escreva o nome do tema.'); novo.focus(); return; }
    go.disabled = true;
    try {
      const PL = await import('./paperleaf.js'); await PL.preparar();
      const d = await S.getDoc(doc.id); d.livro = L; doc.livro = L; await S.saveDoc(d);
      const p1 = s.pages[0], p2 = s.pages[s.pages.length - 1], onde = p => '[p. ' + s.rot(p) + '](leitor://' + doc.id + '/p' + p + ')', md = [corpo.value.trim()];
      if (s.sel) md.push(s.sel.trim().split(/\n+/).map(l => '> ' + l).join('\n') + '\n>\n> ' + onde(p1));
      if (comAnn.checked) { const n = (await o.anotacoes(s.pages)).replace(/^## p\. (\d+)$/gm, (m, p) => '### ' + onde(+p)).replace(/^## Digest$/m, '### Do Digest'); if (n) md.push('## Minhas anotações do livro\n\n' + n); }
      const livro = { doc: doc.id, fmt: isDjvu(doc) ? 'djvu' : 'pdf', ...L, key: 'p' + p1, pg: String(s.rot(p1)) }; if (s.cap) livro.cap = s.cap; if (s.sec) livro.sec = s.sec; if (p2 !== p1) livro.fim = String(s.rot(p2));
      const t = tema.value === '+' ? { t: novo.value.trim() } : { id: tema.value, t: tema.selectedOptions[0].textContent }; if (t.id) localStorage.setItem('leitor-pl-tema', t.id);
      const r = await PL.mandarPacote({ v: 1, livro, id: uid(''), t: tit.value.trim() || s.sec || s.cap || L.t, md: md.filter(Boolean).join('\n\n'), tema: t, blobs: [], quando: Date.now() });
      PL.avisar(r, 'Nota de livro'); corpo.value = ''; publica();
    } catch (e) { console.error(e); toast('Não consegui enviar: ' + e.message, 6000); }
    go.disabled = false;
  } }, 'Enviar como nota de livro');
  if (falta) { el.append(h('p.err', 'O Paperleaf deste aparelho é antigo. Atualize-o para a versão 1.6.0 ou mais nova, abra-o uma vez e volte aqui.')); return { el, trocou() {} }; }
  el.append(h('div.csec', 'Livro'), ficha, h('div.btnrow', cata), aviso, h('div.csec', 'Nota'), h('label.field', h('span', 'Nome da nota'), tit), h('label.field', h('span', 'Tema do Paperleaf'), tema), cxNovo,
    h('label.field', h('span', 'O que escrever nela'), corpo), h('label.check.aiopt', comAnn, h('span', 'Levar os meus destaques e notas deste trecho')), go, h('div.cnote', 'A nota aparece no tema, na coluna “Notas de livro”, e abre o livro nesta página.'));
  por(doc.livro || {}); if (!doc.livro) { aviso.textContent = 'Procurando os dados nas primeiras páginas…'; doPdf(doc, hd).then(d => { por(d, true); aviso.textContent = 'Lido do arquivo. Confira antes de enviar.'; }, e => { console.warn(e); aviso.textContent = 'Não consegui ler os dados no arquivo; preencha à mão.'; }); }
  let auto = ''; return { el, trocou() { const s = o.trecho(), t = s.sec || s.cap || ''; if (tit.value === auto) tit.value = t; auto = t; } };
}
// a mesma janela, aberta pelo menu do livro
export async function abrirNota(doc, viewer) {
  const { buildAiPanel } = await import('./aipanel.js'), host = h('div.plivrob', h('p.muted', 'Abrindo o livro…'));
  modal('Nota de livro no Paperleaf', host, [{ label: 'Fechar' }], { wide: true, focus: false });
  try { await openPdf(doc); await buildAiPanel(host, { kind: 'pdf', so: 'pl', doc: () => doc, viewer: () => viewer || null, selection: () => '', goTo: () => {} }); } catch (e) { clear(host); host.append(h('p.err', 'Não consegui abrir o livro: ' + e.message)); }
}
