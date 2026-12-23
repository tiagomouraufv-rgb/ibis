// Ligação com o Paperleaf (a biblioteca de artigos). O que vai para lá:
//  - dados-chave: todo destaque desse tipo, sozinho (também os feitos no reMarkable);
//  - notas digitadas ou de voz marcadas com "Enviar ao Paperleaf", com o número do gráfico (se houver);
//  - figuras, trechos e artigos para ler depois, quando você escolhe na janela "Enviar ao Paperleaf".
// Tudo passa antes por uma fila guardada no aparelho: só sai dela depois de entregue.
import * as S from './store.js';
import { db } from './db.js';
import { h, clear, btn, modal, toast, uid, fold, debounce } from './util.js';
import { findDoi, crossref } from './ai.js';
import { openPdf, getPage, pageText, pageNum, pageLabel, pdfjs, isDjvu } from './pdfdoc.js';
import { isAndroidApp, nativeCall, blobToB64, openExternal } from './platform.js';

const KV = 'paperleaf', KV_FILA = 'paperleafFila';
const LIMITE = 3e6;   // tamanho de cada pacote (em letras), para não pesar na ponte do Android

// Só PDF e DjVu são artigos; cadernos, textos e páginas HTML ficam de fora.
export const isArticle = d => !!d && !d.kind;
const norm = d => String(d || '').trim().toLowerCase().replace(/^https?:\/\/(dx\.)?doi\.org\//, '').replace(/^doi:\s*/, '');
const hash = s => { let a = 0x811c9dc5, b = 7; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 16777619); b = (Math.imul(b, 31) + c) | 0; } return (a >>> 0).toString(36) + (b >>> 0).toString(36); };

// ---------- estado deste aparelho ----------
let conf = null;
async function cfg() {
  if (!conf) {
    conf = Object.assign({ since: 0, auto: true, metas: {}, falta: [], enviados: {} }, await db.kvGet(KV, {}));
    // os "Parâmetro" antigos não vão sozinhos: ficam na lista da janela, para você escolher
    if (!conf.since) { conf.since = Date.now(); await db.kvSet(KV, conf); }
  }
  return conf;
}
const guardar = () => db.kvSet(KV, conf);

// ---------- dados do artigo ----------
const words = t => fold(String(t || '').replace(/<[^>]+>/g, '')).split(/[^a-z0-9]+/).filter(w => w.length > 3);
async function firstPages(doc) {
  const hd = await openPdf(doc);
  let t = '';
  for (let n = 1; n <= Math.min(2, hd.pdf.numPages); n++) t += await pageText(hd, n) + '\n';
  return t;
}
// O DOI achado no texto só vale se o título que o Crossref dá para ele também estiver nas primeiras páginas
// (o primeiro DOI de um PDF às vezes é o de outro artigo).
export async function artMeta(doc) {
  const c = await cfg(), m = Object.assign({}, c.metas[doc.id], doc.meta && doc.meta.title ? doc.meta : doc.meta && doc.meta.doi ? { doi: doc.meta.doi } : {});
  let certo = !!(m.title && m.doi);
  if (!certo) {
    try {
      if (m.doi) { Object.assign(m, await crossref(norm(m.doi))); certo = true; }
      else {
        const txt = await firstPages(doc), doi = findDoi(txt);
        if (!doi) certo = true;   // sem DOI no texto: não adianta tentar de novo
        else {
          const r = await crossref(doi), w = words(r.title), set = new Set(words(txt));
          if (w.length && w.filter(x => set.has(x)).length >= w.length * 0.7) Object.assign(m, r);
          certo = true;
        }
      }
    } catch (e) { console.warn('dados do artigo', e); }
    if (m.title) { c.metas[doc.id] = m; await guardar(); }
  }
  return {
    certo,
    art: {
      doc: doc.id, doi: norm(m.doi), t: m.title || S.docTitle(doc), t0: !m.title, au: (m.authors || []).map(a => ({ f: a.family || '', g: a.given || '' })),
      j: m.journal || '', y: String(m.year || ''), vol: m.volume || '', num: m.issue || '', pp: m.pages || '',
    },
  };
}

// ---------- fila de envio ----------
const fila = () => db.kvGet(KV_FILA, []);
const comTrava = fn => navigator.locks && navigator.locks.request ? navigator.locks.request('leitor-paperleaf', fn) : fn();

export async function enviar(doc, itens) {
  const { art, certo } = await artMeta(doc), c = await cfg();
  if (!certo && !c.falta.includes(doc.id)) { c.falta.push(doc.id); await guardar(); }
  const lotes = [[]];
  let n = 0;
  for (const it of itens) {
    const k = JSON.stringify(it).length;
    if (n && n + k > LIMITE) { lotes.push([]); n = 0; }
    lotes[lotes.length - 1].push(it); n += k;
  }
  await comTrava(async () => {
    const f = await fila();
    for (const L of lotes) {
      const id = Date.now().toString(36) + uid('');
      await db.kvSet(KV_FILA + ':' + id, { v: 1, art, itens: L });
      f.push(id);
    }
    await db.kvSet(KV_FILA, f);
  });
  return entregar();
}

// Entrega o que está na fila. Resolve com 'local', 'drive' ou 'fila' (ainda não deu).
let entregando = null;
export function entregar() { return entregando = (entregando || Promise.resolve()).catch(() => {}).then(() => comTrava(despachar)); }
async function despachar() {
  let onde = 'local';
  for (const id of await fila()) {
    const pkg = await db.kvGet(KV_FILA + ':' + id, null);
    if (pkg) {
      let r = 'fila';
      try { r = await canal(id, pkg); } catch (e) { console.warn('Paperleaf', e); }
      if (r === 'fila') return 'fila';
      onde = r;
      await db.del('kv', KV_FILA + ':' + id);
    }
    await db.kvSet(KV_FILA, (await fila()).filter(x => x !== id));
  }
  return onde;
}
async function canal(id, pkg) {
  const txt = JSON.stringify(pkg);
  if (isAndroidApp) {
    if (window.AndroidBridge.paperleafSend) {
      const r = await nativeCall('paperleafSend', id, txt);
      if (r.ok) return 'local';
      if (r.msg !== 'ausente') throw new Error(r.msg);
    }
  } else if (await temPaperleaf() || !(await temDrive())) { await entrada(id, pkg); return 'local'; }
  if (!(await temDrive())) return 'fila';
  await (await import('./sync.js')).uploadToPaperleaf('pl-envio-' + id + '.json', new Blob([txt], { type: 'application/json' }));
  return 'drive';
}
const temDrive = async () => !!(await (await import('./sync.js')).syncInfo()).enabled;
// no navegador: o Paperleaf já foi aberto aqui?
async function temPaperleaf() {
  try { return !indexedDB.databases || (await indexedDB.databases()).some(d => d.name === 'paperleaf'); } catch (e) { return true; }
}
function entrada(id, pkg) {
  return new Promise((res, rej) => {
    const o = indexedDB.open('paperleaf-entrada', 1);
    o.onupgradeneeded = () => o.result.createObjectStore('envios', { keyPath: 'id' });
    o.onerror = () => rej(o.error);
    o.onsuccess = () => {
      const d = o.result, t = d.transaction('envios', 'readwrite');
      t.objectStore('envios').put({ id, pkg });
      t.oncomplete = () => { d.close(); if (window.BroadcastChannel) { const c = new BroadcastChannel('paperleaf'); c.postMessage('envio'); c.close(); } res(); };
      t.onerror = t.onabort = () => { d.close(); rej(t.error); };
    };
  });
}
const AVISO = {
  local: 'Enviado ao Paperleaf.', drive: 'Enviado ao Paperleaf pelo Google Drive.',
  fila: 'Guardado para o Paperleaf. Vai quando ele estiver instalado aqui ou com a sincronização do Drive ligada.',
};
export const avisar = (r, oq) => { const t = AVISO[r] || AVISO.fila; toast(oq ? oq + ': ' + t[0].toLowerCase() + t.slice(1) : t, r === 'fila' ? 6000 : 2600); };

// ---------- o que cada anotação vira no Paperleaf ----------
const onde = a => ({ p: pageNum(a.pageKey) || '', pg: a.pageKey, y: Math.round(a.rects && a.rects[0] ? a.rects[0][1] : a.y || 0) });
const ehDado = a => a.cat === 'parametro' && ((a.kind === 'hl' && (!a.style || a.style === 'highlight') && a.text && a.text !== '(continuação)') || (a.kind === 'note' && a.quote));
const itemDado = a => Object.assign({ tipo: 'dado', id: a.id, q: a.kind === 'note' ? a.quote : a.text }, onde(a));
const itemTrecho = a => Object.assign({ tipo: 'trecho', id: a.id, x: a.text, nota: a.note || '' }, onde(a));
const textoNota = a => (a.kind === 'note' ? a.text : a.note) || '';
const temNota = a => (a.kind === 'hl' || a.kind === 'note') && !!(textoNota(a) || a.audioId);
const sigNota = a => hash(JSON.stringify([textoNota(a), a.audioId || '', a.plFig || '']));
function tituloNota(a) {
  const l = textoNota(a).split('\n').map(x => x.replace(/^[#>*\-\s]+/, '').trim()).find(Boolean) || '';
  const t = l.length > 60 ? l.slice(0, 60).replace(/\s+\S*$/, '') + '…' : l;
  // título cortado no meio de uma fórmula ficaria quebrado
  return t && (t.match(/\$/g) || []).length % 2 === 0 ? t : (a.audioId && !t ? 'Nota de voz, ' : 'Nota do Leitor, ') + pageLabel(a.pageKey);
}
async function itemNota(a) {
  const it = Object.assign({ tipo: 'nota', id: a.id, t: tituloNota(a), md: textoNota(a), q: a.kind === 'hl' ? a.text : '', fig: a.plFig || '', quando: a.created }, onde(a));
  const b = a.audioId && await S.audioBlob(a.audioId);
  if (b) it.voz = { b64: await blobToB64(b), type: b.type || 'audio/webm', dur: a.audioDur || 0 };
  return it;
}

// ---------- envio automático ----------
// Marca na própria anotação que ela já foi (a marca sincroniza): outro aparelho não manda de novo.
const vistos = new Set();
export async function varrer(docId) {
  const doc = await S.getDoc(docId), c = await cfg();
  if (!isArticle(doc)) return;
  const itens = [], marcas = [];
  let dados = 0;
  for (const a of await S.annots(docId)) {
    if (c.auto && ehDado(a) && Math.max(a.created || 0, a.catAt || 0) >= c.since) {
      const s = hash(itemDado(a).q);
      if (a.pl !== s && !vistos.has(a.id + s)) { vistos.add(a.id + s); itens.push(Object.assign(itemDado(a), { auto: true })); marcas.push([a, 'pl', s]); dados++; }
    }
    if (a.plNota && temNota(a)) {
      const s = sigNota(a);
      if (a.plN !== s && !vistos.has(a.id + s)) { vistos.add(a.id + s); itens.push(await itemNota(a)); marcas.push([a, 'plN', s]); }
    }
  }
  if (!itens.length) return;
  const r = await enviar(doc, itens);
  for (const [a, k, s] of marcas) {
    const now = (await S.annots(docId)).find(x => x.id === a.id);
    if (now) { now[k] = s; await S.putAnnot(now, { noUndo: true }); }
  }
  avisar(r, dados === itens.length ? (dados === 1 ? 'Dado-chave' : dados + ' dados-chave') : dados ? itens.length + ' itens' : itens.length === 1 ? 'Nota' : itens.length + ' notas');
}

const filaDocs = new Set();
const rodar = debounce(async () => {
  const L = [...filaDocs]; filaDocs.clear();
  for (const id of L) await varrer(id).catch(e => console.warn('Paperleaf', e));
}, 2500);
export async function startPaperleaf() {
  const c = await cfg();
  S.on('annots', p => { if (p && p.docId) { filaDocs.add(p.docId); rodar(); } });
  const tentar = async () => {
    if ((await fila()).length) await entregar();
    // artigos enviados sem internet, com o nome do arquivo no lugar do título: completa os dados agora
    if (navigator.onLine === false) return;
    for (const id of c.falta.slice()) {
      const d = await S.getDoc(id), r = d && await artMeta(d);
      if (r && !r.certo) break;
      c.falta = c.falta.filter(x => x !== id); await guardar();
      if (r && !r.art.t0) await enviar(d, []);
    }
  };
  S.on('sync', st => { if (st.state === 'idle') tentar().catch(() => {}); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) tentar().catch(() => {}); });
  // dados-chave que chegaram enquanto o app estava fechado
  for (const a of await S.allAnnots()) if ((ehDado(a) && !a.pl && Math.max(a.created || 0, a.catAt || 0) >= c.since) || (a.plNota && !a.plN)) filaDocs.add(a.docId);
  if (filaDocs.size) rodar();
  await tentar();
}

// ---------- marca nas notas ----------
// Linha "Enviar ao Paperleaf" com o número do gráfico, para as janelas de nota digitada e de voz.
export function marcaNota(a, doc) {
  if (!isArticle(doc)) return null;
  const on = h('input', { type: 'checkbox' }), n = h('input.plnum', { type: 'text', inputmode: 'text', autocomplete: 'off', placeholder: 'nº' });
  on.checked = !!a.plNota; n.value = a.plFig || '';
  const quad = h('label.plfig', h('span', 'Gráfico'), n), dica = h('p.muted');
  const ver = () => {
    quad.style.display = on.checked ? '' : 'none';
    dica.textContent = !on.checked ? (a.plN ? 'Já foi enviada. Desmarcada, as próximas edições não vão.' : '') : n.value.trim() ? 'A nota fica junto da Fig. ' + n.value.trim() + '.' : 'Sem número: a nota não fica presa a nenhum gráfico.';
  };
  on.addEventListener('change', ver); n.addEventListener('input', ver); ver();
  return {
    el: h('div.plmarca', h('label.check', on, h('span', 'Enviar ao Paperleaf')), quad, dica),
    aplicar: () => { a.plNota = on.checked; a.plFig = on.checked ? n.value.trim().replace(/^fig(ura|\.)?\s*/i, '') : ''; },
  };
}

// ---------- janela "Enviar ao Paperleaf" ----------
const cortes = new Map();   // figuras já cortadas nesta sessão
export async function openSend(doc) {
  if (!isArticle(doc)) { toast('Só artigos (PDF ou DjVu) vão para o Paperleaf.'); return; }
  const c = await cfg(), ja = new Set(c.enviados[doc.id] || []);
  const anns = (await S.annots(doc.id)).slice().sort((a, b) => pageNum(a.pageKey) - pageNum(b.pageKey) || onde(a).y - onde(b).y);
  const later = (await S.readLater()).filter(x => x.fromDocId === doc.id);
  const linhas = [];
  const linha = (key, marcado, txt, sub, faz) => {
    const cb = h('input', { type: 'checkbox' }); cb.checked = marcado && !ja.has(key);
    linhas.push({ key, cb, faz }); cb.addEventListener('change', conta);
    return h('label.plrow', cb, h('span.grow', h('span.clamp', txt), h('span.muted', sub + (ja.has(key) ? ' · já enviado' : ''))));
  };
  const secao = (t, L, dica) => {
    if (!L.length) return null;
    const all = h('button.sbtn.small', { type: 'button', onclick: () => { const cs = [...s.querySelectorAll('input[type=checkbox]')], v = cs.some(x => !x.checked); cs.forEach(x => { x.checked = v; }); conta(); } }, 'Marcar ou desmarcar todos');
    const s = h('section.plsec', h('div.inrow', h('h3', t + ' (' + L.length + ')'), all), dica ? h('p.muted', dica) : null, L);
    return s;
  };
  const dados = anns.filter(ehDado), velhos = dados.filter(a => !a.pl);
  const tre = anns.filter(a => a.kind === 'hl' && !ehDado(a) && a.text && a.text !== '(continuação)');
  const notas = anns.filter(a => temNota(a) && !a.plNota);
  const titulo = h('p', h('b', S.docTitle(doc))), refl = h('p.muted', 'Conferindo os dados do artigo…');
  const figs = h('div.plfigs'), figSt = h('p.muted');
  const corpo = h('div', titulo, refl,
    h('section.plsec', h('h3', 'Figuras do PDF'), figSt, figs),
    secao('Dados-chave ainda não enviados', velhos.map(a => linha('d:' + a.id, false, itemDado(a).q, pageLabel(a.pageKey), () => itemDado(a))), 'São os trechos que você marcou como “Parâmetro” antes desta versão. Os novos vão sozinhos.'),
    secao('Notas', notas.map(a => linha('n:' + a.id, false, textoNota(a) || 'Nota de voz', pageLabel(a.pageKey), () => itemNota(a)))),
    secao('Trechos destacados', tre.map(a => linha('t:' + a.id, false, a.text, pageLabel(a.pageKey), () => itemTrecho(a)))),
    secao('Para ler depois', later.map(x => linha('l:' + x.id, false, x.title || x.ref, [x.venue, x.year].filter(Boolean).join(', '), () => ({ tipo: 'later', id: x.id, doi: norm(x.doi), t: x.title, au: (x.authors || []).map(nome), j: x.venue || '', y: String(x.year || ''), c: x.cites })))));
  const auto = h('input', { type: 'checkbox' }); auto.checked = c.auto;
  auto.addEventListener('change', async () => { c.auto = auto.checked; await guardar(); });
  corpo.appendChild(h('label.check', auto, h('span', 'Enviar sozinho todo destaque do tipo Dado-chave')));
  const espera = (await fila()).length;
  if (espera) corpo.appendChild(h('div.inrow', h('span.muted', espera + (espera === 1 ? ' envio na fila.' : ' envios na fila.')), h('button.sbtn.small', { type: 'button', onclick: async () => avisar(await entregar()) }, 'Tentar agora')));
  const m = modal('Enviar ao Paperleaf', corpo, [
    { label: 'Cancelar' },
    { label: 'Enviar', primary: true, onclick: async fechar => {
      const L = linhas.filter(l => l.cb.checked), itens = [];
      go.disabled = true; go.textContent = 'Enviando…';
      try {
        for (const l of L) itens.push(await l.faz());
        const r = await enviar(doc, itens);
        c.enviados[doc.id] = [...new Set([...ja, ...L.map(l => l.key)])]; await guardar();
        for (const a of velhos) if (L.some(l => l.key === 'd:' + a.id)) { a.pl = hash(itemDado(a).q); await S.putAnnot(a, { noUndo: true }); }
        fechar(); avisar(r, L.length === 1 ? '1 item' : L.length ? L.length + ' itens' : 'Artigo');
      } catch (e) { console.error(e); go.disabled = false; conta(); toast('Não consegui enviar: ' + e.message, 6000); }
    } },
  ], { wide: true, focus: false });
  const go = m.box.querySelector('.modal-foot .pbtn');
  function conta() { if (!go) return; const n = linhas.filter(l => l.cb.checked).length; go.textContent = n ? 'Enviar ' + n + (n === 1 ? ' item' : ' itens') : 'Enviar só o artigo'; }
  conta();
  artMeta(doc).then(({ art, certo }) => {
    titulo.firstChild.textContent = art.t.replace(/<[^>]+>/g, '');
    refl.textContent = [art.au.map(a => a.f).slice(0, 3).join(', ') + (art.au.length > 3 ? ' e outros' : ''), art.j, art.y, art.doi ? 'DOI ' + art.doi : certo ? 'Sem DOI. Coloque-o em ⋯ ▸ Dados do artigo, se tiver.' : 'Sem internet: os dados do artigo vão depois.'].filter(Boolean).join(' · ');
  });
  // figuras: cortadas aqui, na hora
  try {
    let F = cortes.get(doc.id);
    if (!F) {
      const hd = await openPdf(doc);
      if (isDjvu(doc)) F = [];
      else if (hd.pdf.numPages > 80) {
        figSt.textContent = 'Este PDF tem ' + hd.pdf.numPages + ' páginas. Cortar todas as figuras pode demorar.';
        await new Promise(ok => figs.appendChild(h('button.sbtn', { type: 'button', onclick: e => { e.target.remove(); ok(); } }, 'Procurar figuras mesmo assim')));
      }
      if (!F) {
        figSt.textContent = 'Procurando figuras e legendas…';
        const { figures } = await import('./figcut.js');
        F = (await figures(pdfjs, hd.pdf, 2, (n, N) => { figSt.textContent = 'Cortando figuras… página ' + n + ' de ' + N; })).filter(x => x.img);
        cortes.set(doc.id, F);
      }
    }
    figSt.textContent = F.length ? 'Confira os cortes. No Paperleaf elas ficam em “Cortados do PDF”, e você guarda as que quiser.' : 'Não achei figuras com legenda. Use a ferramenta de recorte na página.';
    for (const f of F) figs.appendChild(h('figure.plf', h('img', { src: f.img, alt: 'Figura ' + f.id }), linha('f:' + f.id, true, 'Fig. ' + f.id, 'p. ' + f.n, () => ({ tipo: 'fig', auto: true, id: hash(doc.id + 'f' + f.id), n: 'Fig. ' + f.id, p: f.n, pg: 'p' + f.n, y: Math.round(f.box[1]), cap: semNumero(f.cap), box: [f.n].concat(f.box), b: { type: 'image/png', b64: f.img.split(',')[1] } }))));
    conta();
  } catch (e) { console.error(e); figSt.textContent = 'Não consegui procurar as figuras: ' + e.message; }
}
const nome = s => { const p = String(s).trim().split(/\s+/); return { f: p.pop() || '', g: p.join(' ') }; };
// "Fig. 3. Espectro…" vira "Espectro…" (o número já vai à parte)
const semNumero = t => String(t || '').replace(/^\s*(?:supplementary\s+)?fig(?:ure|ura)?s?\s*\.?\s*S?\d+\s*[.:|–—-]?\s*/i, '');

export async function sendAnnot(a, doc) { avisar(await enviar(doc, [ehDado(a) ? itemDado(a) : itemTrecho(a)]), ehDado(a) ? 'Dado-chave' : 'Trecho'); }
export async function sendText(doc, q, pageKey, y) { avisar(await enviar(doc, [{ tipo: 'trecho', id: hash(doc.id + pageKey + q), x: q, p: pageNum(pageKey) || '', pg: pageKey, y: Math.round(y || 0) }]), 'Trecho'); }

// ---------- recorte na página ----------
// opts: page, box [x, y, w, h] na escala 1, para (figura do Paperleaf que está sendo refeita), n, cap
export async function openCrop(doc, opts = {}) {
  let hd;
  try { hd = await openPdf(doc); } catch (e) { toast('Não consegui abrir o PDF: ' + e.message, 5000); return; }
  const N = hd.pdf.numPages;
  let n = Math.max(1, Math.min(N, opts.page || 1)), pg = null, W = 1, H = 1, b = opts.box || null, mexeu = false, vez = 0;
  const cv = h('canvas'), sel = h('div.plsel', { tabindex: 0, role: 'group', 'aria-label': 'Área do recorte. As setas movem; Shift com as setas muda o tamanho.' });
  for (const [k, x, y] of [['nw', 0, 0], ['n', 50, 0], ['ne', 100, 0], ['e', 100, 50], ['se', 100, 100], ['s', 50, 100], ['sw', 0, 100], ['w', 0, 50]]) { const i = h('i', { style: { left: x + '%', top: y + '%', cursor: k + '-resize' } }); i.dataset.h = k; sel.appendChild(i); }
  const palco = h('div.plstage', cv, sel), num = h('input', { type: 'text', autocomplete: 'off', value: opts.n || '', placeholder: 'Fig. 3' }), cap = h('textarea', { rows: 3 });
  const pag = h('input.plnum', { type: 'number', min: 1, max: N, 'aria-label': 'Página' }), dica = h('p.muted');
  cap.value = opts.cap || '';
  for (const e of [num, cap]) e.addEventListener('input', () => { mexeu = true; });
  const pinta = () => {
    sel.style.display = b ? '' : 'none'; go.disabled = !b;
    dica.textContent = b ? 'Puxe os quadradinhos para ajustar.' : 'Arraste sobre a página para marcar a figura.';
    if (b) Object.assign(sel.style, { left: b[0] / W * 100 + '%', top: b[1] / H * 100 + '%', width: b[2] / W * 100 + '%', height: b[3] / H * 100 + '%' });
  };
  const mostra = async (k, box) => {
    n = Math.max(1, Math.min(N, k)); pag.value = n; const v = ++vez;
    pg = await getPage(hd, n);
    const v1 = pg.getViewport({ scale: 1 }), sc = Math.min(2.5, Math.max(1, 1100 / v1.width)), vp = pg.getViewport({ scale: sc }), c = h('canvas');
    c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
    await pg.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
    if (v !== vez) return;   // já pediu outra página
    W = v1.width; H = v1.height; b = box || null;
    cv.width = c.width; cv.height = c.height; cv.getContext('2d').drawImage(c, 0, 0); pinta();
  };
  const legenda = async () => {
    if (!b || mexeu) return;
    try {
      const r = !isDjvu(doc) && await (await import('./figcut.js')).captionNear(pdfjs, pg, b);
      if (r && !mexeu) { if (!opts.para) num.value = 'Fig. ' + r.id; cap.value = semNumero(r.cap); }
    } catch (e) { console.warn(e); }
  };
  const m = modal(opts.para ? 'Recortar de novo: ' + (opts.n || 'figura') : 'Recortar figura para o Paperleaf', h('div',
    h('div.inrow.plpag', btn('back', 'Página anterior', () => mostra(n - 1), { iconOnly: true, cls: 'sbtn' }), pag, h('span.muted', 'de ' + N), btn('fwd', 'Próxima página', () => mostra(n + 1), { iconOnly: true, cls: 'sbtn' }), dica),
    h('div.plwrap', palco), h('label.field', h('span', 'Número'), num), h('label.field', h('span', 'Legenda'), cap)), [
    { label: 'Cancelar' },
    { label: 'Enviar ao Paperleaf', primary: true, onclick: async fechar => {
      if (!b) return;
      go.disabled = true;
      try {
        const blob = await recorte(pg, b);
        const it = { tipo: 'fig', id: hash(doc.id + 'r' + n + b.map(Math.round).join()), para: opts.para, n: num.value.trim() || 'Recorte', p: n, pg: 'p' + n, y: Math.round(b[1]), cap: cap.value.trim(), box: [n].concat(b.map(v => Math.round(v * 10) / 10)), b: { type: 'image/png', b64: await blobToB64(blob) } };
        const r = await enviar(doc, [it]);
        fechar(); avisar(r, it.n);
      } catch (e) { console.error(e); go.disabled = false; toast('Não consegui recortar: ' + e.message, 6000); }
    } },
  ], { wide: true, sticky: true, focus: false });
  const go = m.box.querySelector('.modal-foot .pbtn');
  pag.addEventListener('change', () => mostra(+pag.value || 1));
  arrastar(palco, sel, () => b && { x: b[0], y: b[1], w: b[2], h: b[3] }, v => { b = v && [v.x, v.y, v.w, v.h]; pinta(); }, legenda, () => [W, H]);
  await mostra(n, b); legenda();
}
async function recorte(pg, [x, y, w, hh]) {
  const k = Math.min(4, 2400 / Math.max(w, hh)), c = h('canvas');
  c.width = Math.ceil(w * k); c.height = Math.ceil(hh * k);
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  await pg.render({ canvasContext: g, viewport: pg.getViewport({ scale: k }), transform: [1, 0, 0, 1, -x * k, -y * k] }).promise;
  return new Promise(r => c.toBlob(r, 'image/png'));
}
// figura já recortada com a ferramenta de recorte da página
export const cropFromPage = (doc, page, rect) => openCrop(doc, { page, box: rect });

function arrastar(st, sel, get, set, fim, dim) {
  const cl = (v, m, x) => Math.max(m, Math.min(x, v)), M = 12;
  let g = null;
  const at = e => { const r = st.getBoundingClientRect(), [W, H] = dim(); return [cl((e.clientX - r.left) / r.width * W, 0, W), cl((e.clientY - r.top) / r.height * H, 0, H)]; };
  st.addEventListener('pointerdown', e => {
    if (e.button) return; e.preventDefault();
    const i = e.target.closest('[data-h]'), o = get();
    g = { m: i ? i.dataset.h : o && sel.contains(e.target) ? 'mv' : 'new', o: at(e), b: o };
    st.setPointerCapture(e.pointerId);
  });
  st.addEventListener('pointermove', e => {
    if (!g) return;
    const [W, H] = dim(), [x, y] = at(e), [ox, oy] = g.o, o = g.b;
    if (g.m === 'mv') set(Object.assign({}, o, { x: cl(o.x + x - ox, 0, W - o.w), y: cl(o.y + y - oy, 0, H - o.h) }));
    else if (g.m === 'new') { const w = Math.abs(x - ox), hh = Math.abs(y - oy); set(w < M || hh < M ? o : { x: Math.min(x, ox), y: Math.min(y, oy), w, h: hh }); }
    else {
      let l = o.x, t = o.y, r = o.x + o.w, b = o.y + o.h;
      if (g.m.includes('w')) l = cl(l + x - ox, 0, r - M);
      if (g.m.includes('e')) r = cl(r + x - ox, l + M, W);
      if (g.m.includes('n')) t = cl(t + y - oy, 0, b - M);
      if (g.m.includes('s')) b = cl(b + y - oy, t + M, H);
      set({ x: l, y: t, w: r - l, h: b - t });
    }
  });
  const solta = () => { if (g) { g = null; fim(); } };
  st.addEventListener('pointerup', solta); st.addEventListener('pointercancel', solta);
  sel.addEventListener('keydown', e => {
    const d = { ArrowLeft: [-3, 0], ArrowRight: [3, 0], ArrowUp: [0, -3], ArrowDown: [0, 3] }[e.key], b = get();
    if (!d || !b) return;
    e.preventDefault(); const [W, H] = dim();
    set(e.shiftKey ? Object.assign({}, b, { w: cl(b.w + d[0], M, W - b.x), h: cl(b.h + d[1], M, H - b.y) }) : Object.assign({}, b, { x: cl(b.x + d[0], 0, W - b.w), y: cl(b.y + d[1], 0, H - b.h) }));
    fim();
  });
}

// ---------- abrir a partir do Paperleaf ----------
// leitor://abrir?doc=&doi=&t=&pg=&p=&y=&recortar= (no navegador, os mesmos nomes no endereço da página)
export const isLink = q => ['doi', 't', 'pg', 'p', 'recortar'].some(k => q.has(k));
export async function openLink(app, q) {
  const docs = (await S.allDocs()).filter(isArticle), c = await cfg();
  const doi = norm(q.get('doi')), t = fold(q.get('t') || '').replace(/[^a-z0-9]+/g, ' ').trim();
  const doisDe = d => [d.meta && d.meta.doi, c.metas[d.id] && c.metas[d.id].doi].map(norm);
  const titDe = d => [S.docTitle(d), c.metas[d.id] && c.metas[d.id].title, d.name].map(x => fold(x || '').replace(/[^a-z0-9]+/g, ' ').trim());
  const d = docs.find(x => x.id === q.get('doc')) || (doi && docs.find(x => doisDe(x).includes(doi))) || (t && docs.find(x => titDe(x).includes(t)));
  if (!d) {
    modal('Este artigo não está neste Leitor', h('div', h('p', 'Importe o PDF aqui, ou ligue a sincronização do Leitor neste aparelho, e tente de novo pelo Paperleaf.'), doi ? h('p.muted', 'DOI ' + doi) : null), [
      doi ? { label: 'Abrir a página da revista', onclick: f => { f(); openExternal('https://doi.org/' + encodeURI(doi)); } } : null, { label: 'Fechar', primary: true, onclick: f => f() }]);
    return;
  }
  const n = parseInt(q.get('p'), 10), key = q.get('pg') || (n ? 'p' + n : ''), y = +q.get('y') || 0;
  await app.openDoc(d.id, key ? { key, y } : null);
  if (q.has('recortar')) {
    const para = q.get('recortar') === 'novo' ? undefined : q.get('recortar');
    let box = null; try { box = JSON.parse(q.get('box') || 'null'); } catch (e) {}
    if (!Array.isArray(box) || box.length !== 5 || !box.every(Number.isFinite)) box = null;
    const v = app.reader && app.reader.active, cur = v && v.currentKey ? pageNum(v.currentKey()) : 1;
    return openCrop(d, { page: box ? box[0] : pageNum(key) || cur || 1, box: box ? box.slice(1) : null, para, n: q.get('n') || '', cap: q.get('cap') || '' });
  }
  if (key && y) setTimeout(() => { const v = app.reader && app.reader.active; if (v && v.doc && v.doc.id === d.id && v.flashAt) v.goTo(key, y, { noHist: true, flash: true }); }, 700);
}
