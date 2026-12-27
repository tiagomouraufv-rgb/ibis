// Ligação com o Paperleaf (a biblioteca de artigos). O que vai para lá:
//  - dados-chave (valores e condições) e citações-chave (frases): todo destaque desses tipos, sozinho (também os feitos no reMarkable);
//  - notas digitadas ou de voz marcadas com "Enviar ao Paperleaf", com o número do gráfico (se houver);
//  - o artigo inteiro (notas, trechos, figuras, Digest…), pela janela "Exportar o artigo para o Paperleaf";
//  - textos .md, presos ao artigo pelo DOI.
// Tudo passa antes por uma fila guardada no aparelho: só sai dela depois de entregue.
import * as S from './store.js';
import { db } from './db.js';
import { h, clear, btn, modal, toast, uid, fold, debounce, catInfo } from './util.js';
import { findDoi, crossref } from './ai.js';
import { openPdf, getPage, pageText, pageNum, pageLabel, pdfjs, isDjvu } from './pdfdoc.js';
import * as IX from './plindex.js';
import { iniciar } from './ligapl.js';
import { isAndroidApp, nativeCall, blobToB64, openExternal } from './platform.js';

const KV = 'paperleaf', KV_FILA = 'paperleafFila';
const LIMITE = 3e6;   // tamanho de cada pacote (em letras), para não pesar na ponte do Android

// Só PDF e DjVu são artigos; cadernos, textos e páginas HTML ficam de fora.
export const isArticle = d => !!d && !d.kind;
const norm = IX.normDoi;
const hash = s => { let a = 0x811c9dc5, b = 7; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 16777619); b = (Math.imul(b, 31) + c) | 0; } return (a >>> 0).toString(36) + (b >>> 0).toString(36); };

// ---------- estado deste aparelho ----------
let conf = null;
async function cfg() {
  if (!conf) {
    conf = Object.assign({ since: 0, auto: true, metas: {}, falta: [], enviados: {}, fora: {}, dois: {} }, await db.kvGet(KV, {}));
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
// todos os DOIs que aparecem no texto, na ordem
const acharDois = t => { const L = []; let r = String(t || ''); for (let i = 0; i < 8; i++) { const d = findDoi(r); if (!d) break; if (!L.includes(d)) L.push(d); r = r.slice(r.indexOf(d) + d.length); } return L; };
const bate = (titulo, txt) => { const w = words(titulo), set = new Set(words(txt)); return w.length > 0 && w.filter(x => set.has(x)).length >= w.length * 0.7; };
const paraArt = (doc, m) => ({
  doc: isArticle(doc) ? doc.id : '', doi: norm(m.doi), t: m.title || (isArticle(doc) ? S.docTitle(doc) : 'DOI ' + norm(m.doi)), t0: !m.title, au: (m.authors || []).map(a => ({ f: a.family || '', g: a.given || '' })),
  j: m.journal || '', y: String(m.year || ''), vol: m.volume || '', num: m.issue || '', pp: m.pages || '',
});
// O DOI achado no texto só vale se o título que o Crossref dá para ele também estiver nas primeiras páginas
// (o primeiro DOI de um PDF às vezes é o de outro artigo).
// PDF suplementar que veio do Paperleaf (doc.supl = { id, n, art }): tudo o que se marca nele vai para o artigo
export const supDe = d => d && d.supl && d.supl.id ? { id: d.supl.id, doc: d.id } : undefined;
export async function artMeta(doc) {
  if (supDe(doc)) return { certo: true, art: Object.assign({}, doc.supl.art, { doc: '' }) };
  const c = await cfg(), m = Object.assign({}, c.metas[doc.id], doc.meta && doc.meta.title ? doc.meta : doc.meta && doc.meta.doi ? { doi: doc.meta.doi } : {});
  if (!m.doi && c.dois[doc.id]) m.doi = c.dois[doc.id];
  let certo = !!(m.title && m.doi);
  if (!certo) {
    try {
      if (m.doi) { Object.assign(m, await crossref(norm(m.doi))); certo = true; }
      else {
        const txt = await firstPages(doc);
        for (const doi of acharDois(txt).slice(0, 4)) {
          let r; try { r = await crossref(doi); } catch (e) { if (/não encontrado/.test(e.message)) continue; throw e; }
          if (bate(r.title, txt)) { Object.assign(m, r); break; }
        }
        certo = true;   // sem DOI que sirva: não adianta tentar de novo
      }
    } catch (e) { console.warn('dados do artigo', e); if (/não encontrado/.test(e.message)) certo = true; }
    if (m.title) { c.metas[doc.id] = m; await guardar(); }
  }
  return { certo, art: paraArt(doc, m) };
}

// ---------- fila de envio ----------
const fila = () => db.kvGet(KV_FILA, []);
const comTrava = fn => navigator.locks && navigator.locks.request ? navigator.locks.request('leitor-paperleaf', fn) : fn();

export async function enviar(doc, itens, dados) {
  const { art, certo } = dados && dados.art ? dados : await artMeta(doc), c = await cfg();
  if (!certo && isArticle(doc) && !c.falta.includes(doc.id)) { c.falta.push(doc.id); await guardar(); }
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
      await db.kvSet(KV_FILA + ':' + id, { v: 1, art, itens: L, sup: supDe(doc) });
      f.push(id);
    }
    await db.kvSet(KV_FILA, f);
  });
  const r = await entregar();
  setTimeout(() => IX.lerIndice(), 3000);
  return r;
}

// um pacote já montado (nota de livro) entra na mesma fila
export async function mandarPacote(pkg) {
  await comTrava(async () => { const f = await fila(), id = Date.now().toString(36) + uid(''); await db.kvSet(KV_FILA + ':' + id, pkg); f.push(id); await db.kvSet(KV_FILA, f); });
  const r = await entregar(); setTimeout(() => IX.lerIndice(), 3000); return r;
}

// Entrega o que está na fila. Resolve com 'local', 'drive' ou 'fila' (ainda não deu).
let entregando = null, motivo = null;   // motivo: por que o último envio ficou na fila
export function entregar() { return entregando = (entregando || Promise.resolve()).catch(() => {}).then(() => comTrava(despachar)); }
async function despachar() {
  motivo = null;
  let onde = 'local';
  for (const id of await fila()) {
    const pkg = await db.kvGet(KV_FILA + ':' + id, null);
    if (pkg) {
      let r = 'fila';
      try { r = await canal(id, pkg); } catch (e) { console.warn('Paperleaf', e); motivo = e; }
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
  } else if (await temPaperleaf()) { await entrada(id, pkg); return 'local'; }
  const nome = 'pl-envio-' + id + '.json', blob = new Blob([txt], { type: 'application/json' });
  let falha = null;
  if (await temDrive()) try { await (await import('./sync.js')).uploadToPaperleaf(nome, blob); return 'drive'; } catch (e) { falha = e; }
  // sem o Drive, ou com ele fora do ar: vai pelo Dr Cloud ou pela pasta do Syncthing, se um deles estiver ligado
  const foi = await (await import('./pasta.js')).mandarPaperleaf(nome, blob).catch(() => false); if (foi) return foi;
  if (falha) throw falha;
  return 'fila';
}
// No navegador, o login do Google vence em uma hora e só pode ser renovado num toque.
// Chamada no começo de cada envio pedido por você, antes de qualquer espera longa.
export async function preparar() {
  if (isAndroidApp || await temPaperleaf() || !(await temDrive())) return;
  try { await (await import('./sync.js')).getToken(true); } catch (e) { console.warn('login para o Paperleaf', e); }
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
const AVISO = { local: isAndroidApp ? 'Enviado ao Paperleaf.' : 'Enviado ao Paperleaf deste navegador.', drive: 'Enviado ao Paperleaf pelo Google Drive.', pasta: 'Enviado ao Paperleaf pela pasta do Syncthing.', drcloud: 'Enviado ao Paperleaf pelo Dr Cloud.' };
function porque() {
  const c = motivo && motivo.code;
  if (c === 'login' || c === 'noclient' || c === 'auth') return 'Guardado, mas ainda não foi: falta entrar no Google. Toque em Sincronizar no Glaux e o envio segue sozinho.';
  if (c === 'net') return 'Guardado para o Paperleaf. Sem internet agora; vai sozinho depois.';
  if (motivo) return 'Guardado, mas o envio ao Paperleaf falhou: ' + motivo.message;
  return isAndroidApp ? 'Guardado para o Paperleaf. Vai quando ele estiver instalado aqui ou com a sincronização do Drive ligada.'
    : 'Guardado, mas ainda não foi: o Paperleaf não foi aberto neste navegador. Abra-o aqui, ou ligue o Google Drive no Glaux.';
}
export const avisar = (r, oq) => { const t = AVISO[r] || porque(); toast(oq ? oq + ': ' + t[0].toLowerCase() + t.slice(1) : t, AVISO[r] ? 2600 : 8000); };

// ---------- o que cada anotação vira no Paperleaf ----------
const onde = a => ({ p: pageNum(a.pageKey) || '', pg: a.pageKey, y: Math.round(a.rects && a.rects[0] ? a.rects[0][1] : a.y || 0) });
const ehCita = a => a.cat === 'chave';
const ehDado = a => (a.cat === 'parametro' || ehCita(a)) && ((a.kind === 'hl' && (!a.style || a.style === 'highlight') && a.text && a.text !== '(continuação)') || (a.kind === 'note' && a.quote));
// "cit": 1 é citação-chave (a frase vale); 0 é dado-chave (vale o número e a condição)
const itemDado = a => Object.assign({ tipo: 'dado', cit: ehCita(a) ? 1 : 0, id: a.id, q: a.kind === 'note' ? a.quote : a.text }, onde(a));
const sigDado = a => hash((ehCita(a) ? '##' : '') + itemDado(a).q);
const itemTrecho = a => Object.assign({ tipo: 'trecho', id: a.id, x: a.text, nota: a.note || '', cat: a.cat || '' }, onde(a));
const textoNota = a => (a.kind === 'note' ? a.text : a.note) || '';
const temNota = a => (a.kind === 'hl' || a.kind === 'note') && !!(textoNota(a) || a.audioId);
// trecho ou nota que já foi, mas com outro tipo (Importante, Dúvida, Citar) ou, antes da 1.18.0, sem o tipo
const mudouTipo = (a, ex) => a.cat !== 'parametro' && !ehCita(a) && (a.cat || '') !== (a.plC || '') && !!(a.plT || a.plN || (ex && (ex.i.includes('q_' + a.id) || ex.i.includes('n_' + a.id))));
const sigNota = a => hash(JSON.stringify([textoNota(a), a.audioId || '', a.plFig || '']));
function tituloNota(a) {
  const l = textoNota(a).split('\n').map(x => x.replace(/^[#>*\-\s]+/, '').trim()).find(Boolean) || '';
  const t = l.length > 60 ? l.slice(0, 60).replace(/\s+\S*$/, '') + '…' : l;
  // título cortado no meio de uma fórmula ficaria quebrado
  return t && (t.match(/\$/g) || []).length % 2 === 0 ? t : (a.audioId && !t ? 'Nota de voz, ' : 'Nota do Glaux, ') + pageLabel(a.pageKey);
}
async function itemNota(a) {
  const it = Object.assign({ tipo: 'nota', id: a.id, t: tituloNota(a), md: textoNota(a), q: (a.kind === 'hl' ? a.text : a.quote) || '', cat: a.cat || '', fig: a.plFig || '', quando: a.created }, onde(a));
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
  let itens = [], marcas = [], dados = 0, citas = 0;
  const tipos = [];
  for (const a of await S.annots(docId)) {
    if (c.auto && ehDado(a) && Math.max(a.created || 0, a.catAt || 0) >= c.since) {
      const s = sigDado(a);
      if (a.pl !== s && !vistos.has(a.id + s)) { vistos.add(a.id + s); itens.push(Object.assign(itemDado(a), { auto: true })); marcas.push([a, 'pl', s]); ehCita(a) ? citas++ : dados++; }
    }
    if (a.plNota && temNota(a)) {
      const s = sigNota(a);
      if (a.plN !== s && !vistos.has(a.id + s)) { vistos.add(a.id + s); itens.push(await itemNota(a)); marcas.push([a, 'plN', s]); }
    }
  }
  // sem resposta do outro app em 4 s, os tipos ficam para a próxima: nada pode segurar os dados-chave
  const lido = await Promise.race([IX.lerIndice().then(() => true), new Promise(r => setTimeout(r, 4000, false))]);
  // um Paperleaf antigo neste aparelho não conhece a citação-chave: ela espera ele ser atualizado
  if (citas && lido && IX.estado() !== 'ausente' && IX.versao() < 3) {
    const f = marcas.filter(m => m[1] === 'pl' && ehCita(m[0]));
    for (const [a, , s] of f) vistos.delete(a.id + s);
    marcas = marcas.filter(m => !f.includes(m)); itens = itens.filter(i => !i.cit); citas = 0;
  }
  // era dado ou citação-chave e virou outro tipo: sai de lá e vai para a coluna do tipo novo
  if (!lido || IX.estado() === 'ausente' || IX.versao() >= 3) for (const a of await S.annots(docId)) if (a.pl && !ehDado(a) && a.kind === 'hl' && a.text && !vistos.has(a.id + '>' + a.cat)) {
    vistos.add(a.id + '>' + a.cat); tipos.push(Object.assign(itemTrecho(a), { era: 1 })); marcas.push([a, 'pl', ''], [a, 'plT', '1'], [a, 'plC', a.cat || '']);
  }
  // um Paperleaf antigo neste aparelho perderia os tipos: espera ele ser atualizado
  if (lido && (IX.estado() === 'ausente' || IX.versao() >= 2)) {
    const ex = noPaperleaf(doc), ids = new Set(marcas.filter(m => m[1] === 'plN').map(m => m[0].id));
    for (const a of await S.annots(docId)) if (!ids.has(a.id) && mudouTipo(a, ex) && !vistos.has(a.id + ':' + a.cat)) { vistos.add(a.id + ':' + a.cat); tipos.push({ tipo: 'cat', id: a.id, cat: a.cat || '' }); marcas.push([a, 'plC', a.cat || '']); }
  }
  if (!itens.length && !tipos.length) return;
  const r = await enviar(doc, [...itens, ...tipos]);
  for (const [a, k, s] of marcas) {
    const now = (await S.annots(docId)).find(x => x.id === a.id);
    if (now) { now[k] = s; if (k === 'plN') now.plC = a.cat || ''; await S.putAnnot(now, { noUndo: true }); }
  }
  if (!itens.length) return;   // só o tipo mudou: vai em silêncio
  avisar(r, dados === itens.length ? (dados === 1 ? 'Dado-chave' : dados + ' dados-chave') : citas === itens.length ? (citas === 1 ? 'Citação-chave' : citas + ' citações-chave') : dados || citas ? itens.length + ' itens' : itens.length === 1 ? 'Comentário' : itens.length + ' comentários');
}

const filaDocs = new Set();
const rodar = debounce(async () => {
  const L = [...filaDocs]; filaDocs.clear();
  for (const id of L) await varrer(id).catch(e => console.warn('Paperleaf', e));
}, 2500);
export async function startPaperleaf() {
  const c = await cfg();
  S.on('annots', p => { if (p && p.docId) { filaDocs.add(p.docId); rodar(); } });
  IX.lerIndice(); iniciar();
  if (window.BroadcastChannel && !isAndroidApp) new BroadcastChannel('paperleaf').onmessage = e => { if (e.data === 'indice') { IX.lerIndice(); tentar().catch(() => {}); } };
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
  for (const e of ['sync', 'pasta']) S.on(e, st => { if (st.state === 'idle') tentar().catch(() => {}); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) IX.lerIndice(), tentar().catch(() => {}); });
  // dados-chave que chegaram enquanto o app estava fechado
  for (const a of await S.allAnnots()) if ((ehDado(a) && !a.pl && Math.max(a.created || 0, a.catAt || 0) >= c.since) || (a.plNota && !a.plN) || mudouTipo(a)) filaDocs.add(a.docId);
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

// ---------- DOI: a identidade do artigo ----------
// Campo do DOI com a conferência: dados do Crossref e o que o Paperleaf já tem desse artigo.
// st: { art, certo, ex } — ex é o artigo que já existe no Paperleaf (ou null).
function blocoDoi(doc, aoMudar) {
  if (supDe(doc)) {
    const st = { art: Object.assign({}, doc.supl.art, { doc: '' }), certo: true, ex: null };
    const ver = () => { st.ex = IX.achar(st.art); aoMudar && aoMudar(st); }, tira = IX.aoMudarIndice(ver);
    IX.lerIndice(); setTimeout(ver);
    return { st, tira, el: h('div.plsit.ja', h('p', h('b', 'Material suplementar'), ' de “' + limpa(st.art.t) + '”. O que você enviar entra na página desse artigo, com a indicação de que veio do suplementar.')), pronto: async () => true };
  }
  if (!isAndroidApp) import('./sync.js').then(m => m.preloadLogin()).catch(() => {});   // para a janela do Google abrir logo no toque
  const artigo = isArticle(doc), st = { art: null, certo: false, ex: null };
  const inp = h('input', { type: 'text', autocomplete: 'off', placeholder: '10.xxxx/…', 'aria-label': 'DOI do artigo' });
  const bt = h('button.sbtn', { type: 'button', onclick: () => conferir() }, 'Conferir DOI');
  const refl = h('p.muted', artigo ? 'Conferindo os dados do artigo…' : ''), sit = h('div.plsit', { role: 'status' });
  const refa = a => [a.t0 ? '' : limpa(a.t), a.au.map(x => x.f).slice(0, 3).join(', ') + (a.au.length > 3 ? ' e outros' : ''), a.j, a.y].filter(Boolean).join(' · ');
  const pinta = async () => {
    const a = st.art, e = IX.estado(); clear(sit); sit.className = 'plsit';
    st.ex = a && (a.doi || a.doc) ? IX.achar({ doi: a.doi, doc: a.doc, t: a.t0 ? '' : a.t }) : null;
    if (!a) sit.append(artigo ? '' : 'Informe o DOI do artigo a que este texto pertence.');
    else if (st.ex) {
      sit.classList.add('ja');
      const n = IX.contagem(st.ex);
      sit.append(h('p', h('b', a.doi && st.ex.doi === a.doi ? 'Este DOI já está no Paperleaf' : 'Este artigo já está no Paperleaf'), n ? ', com ' + n + '.' : '.', ' O que você enviar entra junto, na mesma página.'),
        h('button.sbtn.small', { type: 'button', onclick: () => IX.abrirNoPaperleaf(st.ex) }, 'Ver no Paperleaf'));
    } else if (e === 'ok') sit.append(a.doi ? 'Ainda não está no Paperleaf. Vai ser criada uma página com este DOI.' : 'Sem DOI, o Paperleaf só reconhece o artigo por este PDF ou pelo título. Se tiver o DOI, escreva acima.');
    else if (e === 'antigo') sit.append('Para conferir o que já foi enviado, atualize o Paperleaf para a versão 1.1.0 e abra-o uma vez. O envio funciona assim mesmo.');
    else if (!isAndroidApp) {
      const d = await temDrive(); if (st.art !== a) return;
      sit.append(h('p', 'O Paperleaf ainda não foi aberto neste navegador, onde está o Glaux. ' + (d ? 'O envio vai pelo Google Drive e aparece no Paperleaf quando ele sincronizar.' : 'Para o envio chegar, abra o Paperleaf aqui ou ligue o Google Drive no Glaux.')));
      if (!d) sit.append(h('button.sbtn.small', { type: 'button', onclick: () => window.open(new URL('paperleaf/', location.origin + location.pathname.replace(/[^/]*$/, '')), 'paperleaf') }, 'Abrir o Paperleaf neste navegador'));
    }
    else sit.append('O Paperleaf não está neste aparelho, então não dá para conferir aqui o que ele já tem. Ao receber, ele junta pelo DOI.');
    if (a && a.doi) {
      const c = await cfg(), o = (await S.allDocs()).find(d => d.id !== doc.id && isArticle(d) && [d.meta && d.meta.doi, c.metas[d.id] && c.metas[d.id].doi].some(x => norm(x) === a.doi));
      if (o && artigo && st.art === a) sit.append(h('p.muted', 'Você também tem este artigo no Glaux como “' + S.docTitle(o) + '”.'));
    }
    aoMudar && aoMudar(st);
  };
  const por = (r, aviso) => { st.art = r.art; st.certo = r.certo; if (r.art.doi) inp.value = r.art.doi; refl.textContent = aviso || refa(r.art) || (r.certo ? '' : 'Sem internet: os dados do artigo vão depois.'); return pinta(); };
  // devolve true se o DOI escrito vale
  async function conferir() {
    const doi = norm(inp.value);
    if (doi && !/^10\.\d{4,9}\/\S+$/.test(doi)) { refl.textContent = 'Isso não parece um DOI. Ele começa com 10. e tem uma barra, como 10.1021/ma991234.'; return false; }
    if (!doi) {
      if (!artigo) { refl.textContent = 'Informe o DOI.'; return false; }
      const m = Object.assign({}, doc.meta, { doi: '' }), c = await cfg();
      doc.meta = m; delete c.metas[doc.id]; delete c.dois[doc.id]; await guardar(); await S.saveDoc(doc);
      await por({ certo: true, art: paraArt(doc, m) }); return true;
    }
    bt.disabled = true; refl.textContent = 'Consultando o Crossref…';
    let r = null, erro = '';
    try { r = await crossref(doi); r.title = limpa(r.title); } catch (e) { erro = /não encontrado/.test(e.message) ? 'O Crossref não conhece este DOI. Confira se está certo; se estiver, pode enviar assim mesmo.' : 'Não consegui consultar o Crossref agora. O DOI fica guardado e os dados vão depois.'; }
    bt.disabled = false;
    if (r && artigo) {
      try { if (!bate(r.title, await firstPages(doc))) erro = 'Atenção: o título deste DOI (“' + limpa(r.title) + '”) não aparece no começo do PDF. Confira se é mesmo este artigo.'; } catch (e) { /* PDF sem texto */ }
    }
    const c = await cfg(), m = artigo ? Object.assign({}, doc.meta, r || {}, { doi }) : Object.assign({}, r || {}, { doi });
    delete c.metas[doc.id]; if (r) c.metas[doc.id] = m; c.dois[doc.id] = doi; await guardar();
    doc.meta = artigo ? m : Object.assign({}, doc.meta, { doi }); await S.saveDoc(doc);
    await por({ certo: !!r || /não conhece/.test(erro), art: paraArt(doc, m) }, erro); return true;
  }
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); conferir(); } });
  const tira = IX.aoMudarIndice(() => { if (sit.isConnected) pinta(); });
  (async () => {
    IX.lerIndice();
    if (artigo) await por(await artMeta(doc));
    else { inp.value = norm(doc.meta && doc.meta.doi) || doiDoMd(doc.md); if (inp.value) await conferir(); else await pinta(); }
  })().catch(e => { console.error(e); refl.textContent = 'Não consegui conferir: ' + e.message; });
  return {
    st, tira,
    el: h('div', h('div.inrow.pldoi', h('label.field', h('span', 'DOI'), inp), bt), refl, sit),
    pronto: async () => { if (!st.art || norm(inp.value) !== st.art.doi) return conferir(); return true; },
  };
}
const limpa = t => String(t || '').replace(/<[^>]+>/g, '');

// ---------- textos .md do Leitor ----------
// O DOI de um .md: no cabeçalho (doi: …) ou numa linha "DOI: …"
export function doiDoMd(t) {
  t = String(t || '');
  const cab = /^\s*---\n([\s\S]*?)\n---/.exec(t), m = (cab && /^doi:\s*["']?([^"'\n]+)/mi.exec(cab[1])) || /\bdoi(?:\.org\/|\s*:\s*\[?)\s*(10\.\d{4,9}\/[^\s"<>\])]+)/i.exec(t);
  const d = m ? norm(m[1]).replace(/[.,;]+$/, '') : '';
  return /^10\.\d{4,9}\/\S+$/.test(d) ? d : '';
}
const sigTexto = d => hash(d.name + '\n' + (d.md || ''));
async function itensTexto(d) {
  let md = String(d.md || '').replace(/^\s*---\n[\s\S]*?\n---\n/, '');
  const h1 = /^\s*#\s+(.+?)\s*#*\s*(?:\n|$)/.exec(md);
  if (h1 && h1[1].trim() === d.name.trim()) md = md.slice(h1[0].length);   // o título já vai à parte
  const figs = [];
  for (const m of md.matchAll(/!\[([^\]\n]*)\]\(img:([\w-]+)\)/g)) {
    if (figs.some(f => f.id === m[2])) continue;
    const b = await S.audioBlob(m[2]);
    if (b) figs.push({ tipo: 'fig', id: m[2], n: m[1].split('|')[0].trim() || 'Imagem de “' + d.name + '”', cap: '', b: { type: b.type || 'image/png', b64: await blobToB64(b) } });
  }
  md = md.replace(/!\[([^\]\n]*)\]\(img:([\w-]+)\)/g, (m, l, id) => figs.some(f => f.id === id) ? '![' + l.split('|')[0] + '](fig:f_' + id + ')' : '')
    .replace(/!?\[([^\]\n]*)\]\(audio:[\w-]+\)/g, (m, l) => '*(áudio no Glaux' + (l ? ': ' + l : '') + ')*');
  return [...figs, { tipo: 'nota', id: d.id, t: d.name, md: md.trim(), q: '', fig: '', quando: d.added }];
}
export async function openSendText(doc) {
  let go = null;
  const bl = blocoDoi(doc, st => { if (go) { go.disabled = false; go.textContent = st.ex ? 'Juntar ao artigo' : 'Enviar'; } });
  const m = modal('Artigo desta nota', h('div', h('p', h('b', doc.name)), bl.el,
    h('p.muted', doc.plTxt ? doc.plTxt === sigTexto(doc) ? 'Já foi enviado e não mudou desde então.' : 'Mudou desde o último envio. A nota de lá recebe o texto novo, e a versão anterior fica no histórico.' : 'O texto vira uma nota .md na página do artigo. O DOI fica guardado neste texto.')), [
    { label: 'Só guardar o DOI', onclick: async fechar => { if (await bl.pronto()) { fechar(); toast('DOI guardado nesta nota.'); } } },
    { label: 'Enviar', primary: true, onclick: async fechar => {
      go.disabled = true;
      try {
        await preparar();
        if (!await bl.pronto()) { go.disabled = false; return; }
        const r = await enviar(doc, await itensTexto(doc), bl.st);
        doc.plTxt = sigTexto(doc); await S.saveDoc(doc);
        fechar(); avisar(r, 'Texto');
      } catch (e) { console.error(e); go.disabled = false; toast('Não consegui enviar: ' + e.message, 6000); }
    } },
  ], { wide: true, focus: false, onclose: bl.tira });
  go = m.box.querySelector('.modal-foot .pbtn');
}

// faixa no topo do texto: de que artigo é a nota, e o envio
export function faixaDoi(doc) {
  const doi = norm(doc.meta && doc.meta.doi), s = doi && doc.plTxt ? (doc.plTxt === sigTexto(doc) ? 'Enviada ao Paperleaf' : 'Mudou desde o último envio') : '';
  return h('div.tddoi', h('span.muted.grow', doi ? 'Artigo: DOI ' + doi + (s ? ' · ' + s : '') : 'Esta nota é de um artigo?'),
    h('button.sbtn.small', { type: 'button', onclick: () => openSendText(doc) }, !doi ? 'Informar o DOI para o Paperleaf' : s === 'Enviada ao Paperleaf' ? 'Ver ou trocar o DOI' : s ? 'Enviar de novo' : 'Enviar ao Paperleaf'));
}
// cria um texto .md já preso ao artigo
export async function criarNota(app, doc) {
  toast('Criando a nota…');
  const { art } = await artMeta(doc), t = 'Notas: ' + limpa(art.t);
  const d = await (await import('./textdoc.js')).createTextDoc(t);
  d.md = '# ' + t + '\n\n[Abrir o PDF](leitor://' + doc.id + '/p1)\n\n';
  d.meta = Object.assign({}, d.meta, { artigo: doc.id }, art.doi ? { doi: art.doi } : {});
  d.projects = (doc.projects || []).slice();
  d.area = S.areaOf(doc);
  await S.saveDoc(d, { noUndo: true });
  await app.openDoc(d.id);
  toast(art.doi ? 'Nota presa ao DOI ' + art.doi + '.' : 'Não achei o DOI deste PDF. Informe-o no alto da nota.', 5000);
}

// ---------- janela "Exportar o artigo para o Paperleaf" ----------
const cortes = new Map();   // figuras já cortadas nesta sessão
// no suplementar, a figura 1 é a S1
const numS = (doc, n) => supDe(doc) ? 'S' + String(n).replace(/^s/i, '') : n;
const nfig = x => (fold(String(x || '')).match(/s?\d+/) || [''])[0];
export async function openSend(doc) {
  if (!isArticle(doc)) { toast('Só artigos (PDF ou DjVu) vão para o Paperleaf.'); return; }
  const c = await cfg(), enviados = new Set(c.enviados[doc.id] || []), fora = new Set(c.fora[doc.id] || []);
  const anns = (await S.annots(doc.id)).slice().sort((a, b) => pageNum(a.pageKey) - pageNum(b.pageKey) || onde(a).y - onde(b).y);
  const later = (await S.readLater()).filter(x => x.fromDocId === doc.id);
  const textos = (await S.allDocs()).filter(d => d.kind === 'text' && d.meta && (d.meta.doi || d.meta.artigo));
  const linhas = [];
  // rid: como o item se chama no Paperleaf, para saber se já está lá (ou se foi apagado lá)
  const linha = (key, txt, sub, faz, { rid, ja, marca } = {}) => {
    const cb = h('input', { type: 'checkbox' }), nota = h('span.muted'), l = { key, cb, faz, marca, rid, tocado: false };
    l.ver = () => {
      const ex = bl.st.ex, id = typeof rid === 'function' ? ex && rid(ex) : rid;
      const la = !!(ex && id && ex.i.includes(id)), apagado = !!(ex && id && ex.d.includes(id));
      const foi = la || ja || enviados.has(key);
      nota.textContent = [sub, apagado ? 'apagado no Paperleaf' : foi ? 'já enviado' : fora.has(key) ? 'você deixou de fora' : ''].filter(Boolean).join(' · ');
      if (!l.tocado) cb.checked = !apagado && !foi && !fora.has(key);
    };
    linhas.push(l); cb.addEventListener('change', () => { l.tocado = true; conta(); });
    return h('label.plrow', cb, h('span.grow', h('span.clamp', txt), nota));
  };
  const marcar = (ls, v) => { ls.forEach(l => { l.cb.checked = v; l.tocado = true; }); conta(); };
  const secao = (t, L, dica) => {
    if (!L.length) return null;
    const s = h('section.plsec', h('div.inrow', h('h3', t + ' (' + L.length + ')'),
      h('button.sbtn.small', { type: 'button', onclick: () => { const ls = linhas.filter(l => s.contains(l.cb)); marcar(ls, ls.some(l => !l.cb.checked)); } }, 'Marcar ou desmarcar')), dica ? h('p.muted', dica) : null, L);
    return s;
  };
  const digest = await S.digest();   // antes do bloco do DOI: ele chama as seções abaixo assim que tiver os dados
  let go = null;
  const bl = blocoDoi(doc, () => { titulo.textContent = bl.st.art && !bl.st.art.t0 ? limpa(bl.st.art.t) : S.docTitle(doc); verTextos(); linhas.forEach(l => l.ver()); conta(); });
  const pl = a => pageLabel(a.pageKey);
  const dados = anns.filter(a => ehDado(a) && !ehCita(a) && !a.pl), citas = anns.filter(a => ehDado(a) && ehCita(a) && !a.pl);
  // destaque com nota vai como nota (ela leva o trecho junto); sem nota, como trecho
  const tre = anns.filter(a => a.kind === 'hl' && !ehDado(a) && a.text && a.text !== '(continuação)' && !temNota(a));
  const notas = anns.filter(a => temNota(a) && !a.plNota);
  const hls = new Set(anns.filter(a => a.kind === 'hl').map(a => fold(a.text || '').replace(/\s+/g, ' ').trim()));
  const dg = digest.items.filter(it => it.src.doc === doc.id && (it.quote || it.note || it.images.length) && !(it.quote && !it.note && !it.images.length && hls.has(fold(it.quote).replace(/\s+/g, ' ').trim())));
  const titulo = h('b', S.docTitle(doc)), resumo = h('span.muted.grow');
  const figs = h('div.plfigs'), figSt = h('p.muted'), sTxt = h('div');
  const tudo = h('button.sbtn.small', { type: 'button', onclick: () => marcar(linhas, linhas.some(l => !l.cb.checked)) }, 'Marcar tudo');
  const corpo = h('div', h('p', titulo), bl.el,
    h('div.inrow.pltudo', resumo, tudo),
    secao('Comentários', notas.map(a => linha('n:' + a.id, textoNota(a) || 'Nota de voz', pl(a), () => itemNota(a), { rid: 'n_' + a.id, ja: !!a.plN, marca: [a, 'plN', () => sigNota(a)] })), 'As notas que você fez dentro do PDF. No Paperleaf ficam na aba Comentários.'),
    sTxt,
    secao('Dados-chave ainda não enviados', dados.map(a => linha('d:' + a.id, itemDado(a).q, pl(a), () => itemDado(a), { rid: 'd_' + a.id, marca: [a, 'pl', () => sigDado(a)] })), 'Os antigos “Parâmetro”. Os novos vão sozinhos.'),
    secao('Citações-chave ainda não enviadas', citas.map(a => linha('d:' + a.id, itemDado(a).q, pl(a), () => itemDado(a), { rid: 'd_' + a.id, marca: [a, 'pl', () => sigDado(a)] })), 'Ficam em destaque logo abaixo do abstract.'),
    secao('Trechos destacados', tre.map(a => linha('t:' + a.id, a.text, [a.cat && catInfo(a.cat).label, pl(a)].filter(Boolean).join(' · '), () => itemTrecho(a), { rid: 'q_' + a.id, ja: !!a.plT, marca: [a, 'plT', () => '1'] })), 'Cada um vai para a coluna do seu tipo: Importante, Dúvida, Citar ou só destacado.'),
    secao('Do Digest', dg.map(it => linha('g:' + it.id, it.quote || it.note || 'Imagem', it.page ? 'p. ' + it.page : '', () => itensDigest(it), { rid: (it.images.length ? 'f_dg' : it.quote ? 'q_dg' : 'n_dg') + it.id + (it.images.length ? '_0' : '') }))),
    h('section.plsec', h('h3', 'Figuras do PDF'), figSt, figs),
    secao('Para ler depois', later.map(x => linha('l:' + x.id, x.title || x.ref, [x.venue, x.year].filter(Boolean).join(', '), () => ({ tipo: 'later', id: x.id, doi: norm(x.doi), t: x.title, au: (x.authors || []).map(nome), j: x.venue || '', y: String(x.year || ''), c: x.cites })))));
  // textos .md que já têm este DOI
  let doiTxt = null;
  function verTextos() {
    const doi = bl.st.art ? bl.st.art.doi || '' : ''; if (doi === doiTxt) return; doiTxt = doi;
    for (const l of linhas.filter(l => sTxt.contains(l.cb))) linhas.splice(linhas.indexOf(l), 1);
    clear(sTxt);
    const L = textos.filter(d => d.meta.artigo === doc.id || (doi && norm(d.meta.doi) === doi));
    const s = secao('Notas .md deste artigo', L.map(d => linha('x:' + d.id, d.name, d.plTxt && d.plTxt !== sigTexto(d) ? 'mudou desde o último envio' : '', () => itensTexto(d), { rid: d.plTxt && d.plTxt !== sigTexto(d) ? '' : 'n_' + d.id, ja: d.plTxt === sigTexto(d), marca: [d, 'plTxt', () => sigTexto(d)] })), 'Vão para “Minhas notas”, em Meu material.');
    if (s) sTxt.appendChild(s);
  }
  const auto = h('input', { type: 'checkbox' }); auto.checked = c.auto;
  auto.addEventListener('change', async () => { c.auto = auto.checked; await guardar(); });
  corpo.appendChild(h('label.check', auto, h('span', 'Enviar sozinho todo destaque do tipo Dado-chave ou Citação-chave')));
  const espera = (await fila()).length;
  if (espera) corpo.appendChild(h('div.inrow', h('span.muted', espera + (espera === 1 ? ' envio na fila.' : ' envios na fila.')), h('button.sbtn.small', { type: 'button', onclick: async () => { await preparar(); avisar(await entregar()); } }, 'Tentar agora')));
  let aberta = true;
  const m = modal('Exportar o artigo para o Paperleaf', corpo, [
    { label: 'Cancelar' },
    { label: 'Exportar', primary: true, onclick: async fechar => {
      go.disabled = true; go.textContent = 'Enviando…';
      try {
        await preparar();
        if (!await bl.pronto()) { conta(); return; }
        const L = linhas.filter(l => l.cb.checked), itens = [];
        for (const l of L) itens.push(...[await l.faz()].flat());
        const r = await enviar(doc, itens, bl.st);
        c.enviados[doc.id] = [...new Set([...enviados, ...L.map(l => l.key)])];
        c.fora[doc.id] = linhas.filter(l => !l.cb.checked && !c.enviados[doc.id].includes(l.key)).map(l => l.key);
        await guardar();
        for (const { marca } of L) if (marca) { const [a, k, v] = marca; a[k] = v(); if (k === 'plT' || k === 'plN') a.plC = a.cat || ''; if (k === 'plTxt') await S.saveDoc(a); else await S.putAnnot(a, { noUndo: true }); }
        fechar(); avisar(r, L.length === 1 ? '1 item' : L.length ? L.length + ' itens' : 'Artigo');
      } catch (e) { console.error(e); conta(); toast('Não consegui enviar: ' + e.message, 6000); }
    } },
  ], { wide: true, focus: false, onclose: () => { aberta = false; bl.tira(); } });
  go = m.box.querySelector('.modal-foot .pbtn');
  function conta() {
    if (!go) return;
    const n = linhas.filter(l => l.cb.checked).length, q = n + (n === 1 ? ' item' : ' itens');
    go.disabled = false; go.textContent = n ? (bl.st.ex ? 'Juntar ' + q + ' ao artigo' : 'Exportar ' + q) : bl.st.ex ? 'Atualizar só os dados' : 'Exportar só o artigo';
    resumo.textContent = linhas.length ? n + ' de ' + linhas.length + ' marcados' : '';
    tudo.textContent = linhas.some(l => !l.cb.checked) ? 'Marcar tudo' : 'Desmarcar tudo'; tudo.style.display = linhas.length ? '' : 'none';
  }
  linhas.forEach(l => l.ver()); conta();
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
        F = (await figures(pdfjs, hd.pdf, 2, (n, N) => { figSt.textContent = 'Cortando figuras… página ' + n + ' de ' + N + '. Espere terminar para elas irem junto.'; })).filter(x => x.img);
        cortes.set(doc.id, F);
      }
    }
    if (!aberta) return;
    figSt.textContent = F.length ? 'Confira os cortes. ' + (supDe(doc) ? 'No Paperleaf elas ficam em Gráficos, embaixo das do artigo.' : 'No Paperleaf elas ficam em “Cortados do PDF”, e você guarda as que quiser.') : 'Não achei figuras com legenda. Use a ferramenta de recorte na página.';
    for (const f of F) figs.appendChild(h('figure.plf', h('img', { src: f.img, alt: 'Figura ' + f.id }), linha('f:' + f.id, 'Fig. ' + numS(doc, f.id), 'p. ' + f.n, () => ({ tipo: 'fig', auto: true, id: hash(doc.id + 'f' + f.id), n: 'Fig. ' + numS(doc, f.id), p: f.n, pg: 'p' + f.n, y: Math.round(f.box[1]), cap: semNumero(f.cap), box: [f.n].concat(f.box), b: { type: 'image/png', b64: f.img.split(',')[1] } }), { rid: ex => 'f_' + ex.id + '_' + (supDe(doc) ? doc.supl.id + '_' : '') + nfig('Fig. ' + numS(doc, f.id)) })));
    linhas.forEach(l => l.ver()); conta();
  } catch (e) { console.error(e); figSt.textContent = 'Não consegui procurar as figuras: ' + e.message; }
}
// um trecho do Digest: imagens viram gráficos guardados; texto vira trecho (ou nota, se só tem nota)
async function itensDigest(it) {
  const lugar = { p: it.page || '', pg: it.pageKey || (it.page ? 'p' + it.page : ''), y: 0 }, out = [];
  for (let i = 0; i < it.images.length; i++) {
    const b = await S.audioBlob(String(it.images[i]).split('.')[0]);
    if (b) out.push(Object.assign({ tipo: 'fig', id: 'dg' + it.id + '_' + i, n: 'Recorte do Digest', cap: it.quote || '', nota: it.note || '', tags: it.tags || [], b: { type: b.type || 'image/png', b64: await blobToB64(b) } }, lugar));
  }
  if (out.length) return out;
  if (it.quote) return [Object.assign({ tipo: 'trecho', id: 'dg' + it.id, x: it.quote, nota: it.note || '', tags: it.tags || [] }, lugar)];
  return [Object.assign({ tipo: 'nota', id: 'dg' + it.id, t: tituloNota({ kind: 'note', text: it.note, pageKey: lugar.pg || 'p1' }), md: it.note, q: '', fig: '', quando: Date.parse(it.created) || Date.now() }, lugar)];
}

// ---------- aviso ao abrir ----------
// O artigo aberto já está no Paperleaf, por outro PDF ou de outra época? O DOI é procurado aqui mesmo, sem internet.
const avisados = new Set();
export const noPaperleaf = d => supDe(d) ? IX.achar(d.supl.art) : isArticle(d) && !IX.vazio() ? IX.achar({ doi: (d.meta && d.meta.doi) || (conf && ((conf.metas[d.id] || {}).doi || conf.dois[d.id])), doc: d.id }) : null;
export const rotuloEnvio = d => noPaperleaf(d) ? 'No Paperleaf: enviar o que falta…' : 'Exportar o artigo para o Paperleaf…';
export async function aoAbrir(doc) {
  if (!isArticle(doc) || avisados.has(doc.id)) return;
  const c = await cfg(); await IX.lerIndice();
  filaDocs.add(doc.id); rodar();
  if (IX.vazio() || avisados.has(doc.id) || supDe(doc)) return;
  avisados.add(doc.id);
  let ex = noPaperleaf(doc);
  if (!ex) {
    const txt = await firstPages(doc), d = acharDois(txt).find(x => { const a = IX.achar({ doi: x }); return a && a.doi === norm(x) && bate(a.t, txt); });
    if (!d) return;
    c.dois[doc.id] = norm(d); await guardar(); ex = noPaperleaf(doc);
  }
  if (!ex || ex.l.includes(doc.id)) return;   // este mesmo PDF já foi enviado: o menu e a biblioteca mostram
  const n = IX.contagem(ex);
  toast('Este artigo já está no Paperleaf' + (n ? ', com ' + n : '') + '. O que você enviar entra junto.', 7000);
}
const nome = s => { const p = String(s).trim().split(/\s+/); return { f: p.pop() || '', g: p.join(' ') }; };
// "Fig. 3. Espectro…" vira "Espectro…" (o número já vai à parte)
const semNumero = t => String(t || '').replace(/^\s*(?:supplementary\s+)?fig(?:ure|ura)?s?\s*\.?\s*S?\d+\s*[.:|–—-]?\s*/i, '');

export async function sendAnnot(a, doc) { await preparar(); avisar(await enviar(doc, [ehDado(a) ? itemDado(a) : itemTrecho(a)]), ehDado(a) ? (ehCita(a) ? 'Citação-chave' : 'Dado-chave') : 'Trecho'); if (!ehDado(a)) { a.plT = '1'; a.plC = a.cat || ''; await S.putAnnot(a, { noUndo: true }); } }
export async function sendText(doc, q, pageKey, y) { await preparar(); avisar(await enviar(doc, [{ tipo: 'trecho', id: hash(doc.id + pageKey + q), x: q, p: pageNum(pageKey) || '', pg: pageKey, y: Math.round(y || 0) }]), 'Trecho'); }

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
      if (r && !mexeu) { if (!opts.para) num.value = 'Fig. ' + numS(doc, r.id); cap.value = semNumero(r.cap); }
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
        await preparar();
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
export const isLink = q => q.get('de') === 'paperleaf' || ['sup', 'doi', 't', 'pg', 'p', 'recortar'].some(k => q.has(k));
export async function openLink(app, q) {
  if (q.has('sup')) return suplDoNavegador(app, q);
  const todos = await S.allDocs(), docs = todos.filter(d => isArticle(d) && !supDe(d)), c = await cfg();
  const doi = norm(q.get('doi')), t = fold(q.get('t') || '').replace(/[^a-z0-9]+/g, ' ').trim();
  const doisDe = d => [d.meta && d.meta.doi, c.metas[d.id] && c.metas[d.id].doi].map(norm);
  const titDe = d => [S.docTitle(d), c.metas[d.id] && c.metas[d.id].title, d.name].map(x => fold(x || '').replace(/[^a-z0-9]+/g, ' ').trim());
  const d = todos.find(x => x.id === q.get('doc')) || (doi && docs.find(x => doisDe(x).includes(doi))) || (t && docs.find(x => titDe(x).includes(t)));
  if (!d) {
    modal(doi || t ? 'Este artigo não está neste Glaux' : 'Este documento não está neste Glaux', h('div', h('p', 'Importe o arquivo aqui, ou ligue a sincronização do Glaux neste aparelho, e tente de novo pelo Paperleaf.'), doi ? h('p.muted', 'DOI ' + doi) : null), [
      doi ? { label: 'Abrir a página da revista', onclick: f => { f(); openExternal('https://doi.org/' + encodeURI(doi)); } } : null, { label: 'Fechar', primary: true, onclick: f => f() }]);
    return;
  }
  return irPara(app, d, q);
}
// abre o documento na página pedida e, se for o caso, já com o recorte de figura
async function irPara(app, d, q) {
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

// ---------- PDF suplementar ----------
// O Paperleaf guarda o arquivo; aqui ele vira um documento que sabe de que artigo é (doc.supl).
// s: { id, n, arq, art }; ler(): os bytes, só pedidos se o PDF ainda não está aqui.
const titS = s => 'Suplementar: ' + (limpa(s.art.t) || s.n);
export async function abrirSupl(app, s, ler, q) {
  if (!s || !/^[\w-]{1,80}$/.test(s.id || '') || !s.art) throw new Error('o pedido do Paperleaf veio incompleto');
  const docs = await S.allDocs(), txt = (x, n = 600) => String(x || '').slice(0, n);
  const a = s.art, art = { id: txt(a.id, 80), doi: norm(txt(a.doi, 200)), t: txt(a.t), doc: txt(a.doc, 80), au: (Array.isArray(a.au) ? a.au : []).slice(0, 200).map(x => ({ f: txt(x && x.f, 120), g: txt(x && x.g, 120) })), j: txt(a.j, 200), y: txt(a.y, 10), vol: txt(a.vol, 40), num: txt(a.num, 40), pp: txt(a.pp, 40) };
  const supl = { id: s.id, n: txt(s.n, 200), art };
  let d = docs.find(x => x.supl && x.supl.id === s.id);
  if (!d) {
    toast('Trazendo o material suplementar…', 15000);
    const bytes = await ler();
    if (!bytes || bytes[0] !== 0x25 || bytes[1] !== 0x50) throw new Error('o arquivo não é um PDF');
    d = await (await import('./export.js')).importPdfBytes(txt(s.arq, 200) || 'suplementar.pdf', bytes);
    d.name = titS({ art, n: supl.n }); d.supl = supl; delete d.restored; delete d.adobe;
    const p = artigoDe(docs, d); d.area = S.areaOf(p); if (p) d.projects = (p.projects || []).slice();
    await S.saveDoc(d, { noUndo: true });
    if (app.library && app.library.root.isConnected) app.library.renderMain();
    app.indexAll();
  } else if (JSON.stringify(d.supl) !== JSON.stringify(supl)) {   // mudou o título ou o DOI lá
    if (d.name === titS(d.supl)) d.name = titS(supl);
    d.supl = supl; await S.saveDoc(d, { noUndo: true });
  }
  await irPara(app, d, q);
  toast('Material suplementar de “' + limpa(art.t) + '”.', 4000);
}
// no navegador os dois apps ficam no mesmo endereço: o PDF é lido direto do banco do Paperleaf
async function suplDoNavegador(app, q) {
  const o = await new Promise((s, j) => { const r = indexedDB.open('paperleaf'); r.onsuccess = () => s(r.result); r.onerror = () => j(r.error); });
  const pega = (st, k) => new Promise((s, j) => { const r = o.transaction(st).objectStore(st).get(k); r.onsuccess = () => s(r.result); r.onerror = () => j(r.error); });
  try {
    if (!o.objectStoreNames.contains('recs')) throw new Error('o Paperleaf não foi aberto neste navegador');
    const r = await pega('recs', q.get('sup')), a = r && await pega('recs', r.art);
    if (!r || !a || r.k !== 'sup') throw new Error('este arquivo não está mais no Paperleaf');
    const art = { id: a.id, doi: a.doi || '', t: a.t, doc: (a.leitor || [])[0] || '', au: (a.au || []).map(x => typeof x === 'string' ? { f: x, g: '' } : x), j: a.j || '', y: a.y || '', vol: a.vol || '', num: a.num || '', pp: a.pp || '' };
    await abrirSupl(app, { id: r.id, n: r.n, arq: r.arq, art }, async () => { const b = await pega('blobs', r.b); return b && new Uint8Array(await b.blob.arrayBuffer()); }, q);
  } finally { o.close(); }
}
// o artigo de um suplementar e os suplementares de um artigo, entre os documentos deste Leitor
export function artigoDe(docs, d) {
  const a = supDe(d) && d.supl.art; if (!a) return null;
  return docs.find(x => x.id === a.doc && !x.supl) || (a.doi && docs.find(x => isArticle(x) && !x.supl && x.meta && norm(x.meta.doi) === a.doi)) || null;
}
export const suplsDe = (docs, d) => isArticle(d) && !supDe(d) ? docs.filter(x => { const p = supDe(x) && artigoDe(docs, x); return p && p.id === d.id; }) : [];
// linhas de menu que levam de um ao outro
export function menuSupl(app, docs, d) {
  const p = artigoDe(docs, d);
  return (p ? [{ icon: 'article', label: 'Abrir o artigo deste suplementar', onclick: () => app.openDoc(p.id) }] : [])
    .concat(suplsDe(docs, d).map((x, i, L) => ({ icon: 'article', label: 'Abrir o material suplementar' + (L.length > 1 ? ': ' + (x.supl.n || i + 1) : ''), onclick: () => app.openDoc(x.id) })));
}
