// Dados do app: documentos, anotações, Digest, projetos, gravações, configurações.
import { db } from './db.js';
import { uid } from './util.js';

const listeners = new Map();
export function on(ev, fn) { if (!listeners.has(ev)) listeners.set(ev, new Set()); listeners.get(ev).add(fn); return () => listeners.get(ev).delete(fn); }
export function emit(ev, data) { (listeners.get(ev) || []).forEach(fn => { try { fn(data); } catch (e) { console.error(e); } }); }

// ---------- partes do app: Curso, Biblioteca e Pessoal ----------
// Cada documento e cada projeto mora numa parte (campo "area"; sem o campo, é da Biblioteca) e pode
// aparecer também em outras ("areas2"). O Digest é um só, das três.
export const PARTES = ['curso', 'biblioteca', 'pessoal'];
export const areaOf = x => (x && PARTES.includes(x.area) ? x.area : 'biblioteca');
export const naArea = (x, a) => areaOf(x) === a || ((x && x.areas2) || []).includes(a);
let parte = 'biblioteca';
export const area = () => parte;
export function setArea(a) { if (PARTES.includes(a)) parte = a; }   // onde você está agora: o que nasce aqui fica aqui

// ---------- documentos ----------
export async function allDocs() { return (await db.all('docs')).sort((a, b) => (b.opened || b.added) - (a.opened || a.added)); }
export function getDoc(id) { return db.get('docs', id); }
export async function saveDoc(doc, opts = {}) {
  const old = quiet || opts.noUndo ? null : await db.get('docs', doc.id);
  if (old) recordDocChange(old, doc);
  await stampFields('docs', doc); await db.put('docs', doc); emit('docs', doc); dirty(); return doc;
}

// campos que nasceram com o valor de fábrica: na junção, perdem para qualquer escolha feita em outro aparelho
export async function marcaDeFabrica(doc, campos) {
  for (const k of campos) if (doc.fts && doc.fts[k]) doc.fts[k] = 1;
  await db.put('docs', doc);
}

// número de páginas do PDF, contado em segundo plano. Não mexe em "updated": contar não é editar,
// e um documento apagado em outro aparelho continua apagado
export async function anotaPaginas(id, fileId, np) {
  const d = await db.get('docs', id); if (!d || d.fileId !== fileId || d.np === np) return false;
  d.np = np; d.fts = Object.assign({}, d.fts, { np: Date.now() }); await db.put('docs', d); return true;
}

// ---------- desfazer / refazer (uma pilha por documento, como nos outros apps) ----------
// Cada passo guarda o "antes" e o "depois": anotações (traços, destaques, caixas, imagens…) ou
// campos do documento (páginas do caderno, páginas em branco, margens, marcadores, texto).
const stacks = new Map();
const CONTENT = ['pages', 'blanks', 'margins', 'bookmarks', 'md', 'name', 'coverColor', 'meta'];
let collecting = null;
function stackOf(docId) { if (!stacks.has(docId)) stacks.set(docId, { u: [], r: [] }); return stacks.get(docId); }
let lastUndoDoc = null;
function pushStep(docId, step) {
  if (!docId || quiet) return;
  lastUndoDoc = docId;
  if (collecting) { collecting.push(step); return; }
  const st = stackOf(docId);
  // várias gravações seguidas do mesmo campo de texto (digitação) viram um passo só
  const last = st.u[st.u.length - 1];
  if (step.t === 'doc' && !st.brk && last && last.t === 'doc' && step.at - last.at < 1500 && Object.keys(step.after).join() === Object.keys(last.after).join() && Object.keys(step.after).join() === 'md') {
    last.after = step.after; last.at = step.at;
  } else st.u.push(step);
  st.brk = false;
  if (st.u.length > 400) st.u.shift();
  st.r.length = 0;
  emit('undo', docId);
}
function recordDocChange(old, doc) {
  const before = {}, after = {};
  for (const k of CONTENT) if (JSON.stringify(old[k]) !== JSON.stringify(doc[k])) { before[k] = clone(old[k]); after[k] = clone(doc[k]); }
  if (Object.keys(after).length) pushStep(doc.id, { t: 'doc', before, after, at: Date.now() });
}
function clone(v) { return v === undefined ? undefined : JSON.parse(JSON.stringify(v)); }
// junta várias mudanças numa ação só (ex.: duplicar página = página nova + cópias dos traços)
export async function group(docId, fn) {
  const prev = collecting; collecting = [];
  let steps;
  try { return await fn(); }
  finally { steps = collecting; collecting = prev; if (steps.length) pushStep(docId, { t: 'multi', steps, at: Date.now() }); }
}
// a próxima mudança de texto começa um passo novo (não se junta à digitação anterior)
export function breakUndo(docId) { if (docId) stackOf(docId).brk = true; }
export function canUndo(docId) { return !!(stacks.get(docId) && stacks.get(docId).u.length); }
export function canRedo(docId) { return !!(stacks.get(docId) && stacks.get(docId).r.length); }

// ---------- sincronização: carimbo de tempo por campo e lápides (itens apagados) ----------
let quiet = 0;   // >0 enquanto a sincronização aplica dados vindos da nuvem
export function quietly(on) { quiet += on ? 1 : -1; }
export function dirty() { if (!quiet) emit('dirty'); }
async function stampFields(store, rec) {
  const old = await db.get(store, rec.id);
  // número de páginas do PDF: quem grava uma cópia antiga não o apaga; arquivo trocado, conta de novo
  if (store === 'docs' && old && old.np) { if (old.fileId !== rec.fileId) { if (rec.np === old.np) delete rec.np; } else if (!rec.np) rec.np = old.np; }
  if (!old && !quiet && !rec.area && parte !== 'biblioteca') rec.area = parte;
  const now = Date.now();
  const fts = Object.assign({}, (old && old.fts) || rec.fts || {});
  let changed = !old;
  for (const k of Object.keys(rec)) {
    if (k === 'fts' || k === 'updated') continue;
    if (!old || JSON.stringify(old[k]) !== JSON.stringify(rec[k])) { fts[k] = now; changed = true; }
  }
  if (old) for (const k of Object.keys(old)) if (!(k in rec) && k !== 'fts' && k !== 'updated') { fts[k] = now; changed = true; }
  rec.fts = fts;
  if (changed || !rec.updated) rec.updated = now;
}
let tombCache = null;
export async function tombs() { if (!tombCache) tombCache = await db.kvGet('tombs', {}); return tombCache; }
export async function saveTombs() { await db.kvSet('tombs', await tombs()); }
async function tomb(ids) {
  const t = await tombs(); const now = Date.now(); let n = 0;
  for (const i of ids) if (i) { t[i] = now; n++; }
  if (n) { await db.kvSet('tombs', t); dirty(); }
}
async function untomb(id) { const t = await tombs(); if (t[id]) { delete t[id]; await db.kvSet('tombs', t); } }
export function resetAnnCache(docId) { if (docId) annCache.delete(docId); else annCache.clear(); }
export function resetCaches() { annCache.clear(); digestCache = null; tombCache = null; rlCache = null; }
// identificador curto deste aparelho (evita que dois aparelhos criem trechos do Digest com o mesmo número)
export async function deviceId() {
  let d = await db.kvGet('deviceId', '');
  if (!d) { d = Math.random().toString(36).slice(2, 6); await db.kvSet('deviceId', d); }
  window.DG_DEV = '-' + d;
  return d;
}

export async function addDocFromBytes(name, bytes, extra = {}) {
  const fileId = uid('f');
  const id = uid('d');
  const djvu = extra.format === 'djvu';
  await db.put('files', { id: fileId, blob: new Blob([bytes], { type: djvu ? 'image/vnd.djvu' : 'application/pdf' }) });
  const doc = Object.assign({
    id, name: name.replace(/\.(pdf|djvu|djv)$/i, ''), fileName: name, fileId, size: bytes.length, added: Date.now(), opened: 0,
    lastKey: 'p1', lastY: 0, meta: {}, projects: [], bookmarks: [], blanks: [], margins: {}, briefing: '',
  }, extra);
  await saveDoc(doc);
  return doc;
}

// troca o arquivo do PDF (novo id, para a sincronização mandar o arquivo novo) e apaga o antigo
export async function replaceDocFile(doc, bytes) {
  const old = doc.fileId;
  const fileId = uid('f');
  await db.put('files', { id: fileId, blob: new Blob([bytes], { type: 'application/pdf' }) });
  doc.fileId = fileId; doc.size = bytes.length;
  await saveDoc(doc, { noUndo: true });
  if (old) { await db.del('files', old); await tomb([old]); }
  const { forgetPdf } = await import('./pdfdoc.js');
  forgetPdf(doc.id);
  return doc;
}

export async function deleteDoc(id) {
  const doc = await getDoc(id);
  if (!doc) return;
  const anns = await db.byIndex('annots', 'docId', id);
  const recs = await db.byIndex('recordings', 'docId', id);
  const audio = anns.filter(a => a.audioId).map(a => a.audioId).concat(anns.filter(a => a.fileId).map(a => a.fileId)).concat(recs.map(r => r.fileId));
  if (doc.md) String(doc.md).replace(/\]\((?:img|audio):([\w-]+)\)/g, (m, fid) => { audio.push(fid); return m; });
  for (const k in doc.htmlFiles || {}) if (doc.htmlFiles[k].f) audio.push(doc.htmlFiles[k].f);
  await db.delMany('annots', anns.map(a => a.id));
  await db.delMany('recordings', recs.map(r => r.id));
  await db.delMany('files', [doc.fileId].concat(audio).filter(Boolean));
  await db.del('texts', id);
  await db.del('docs', id);
  annCache.delete(id);
  await tomb([id, doc.fileId].concat(anns.map(a => a.id), recs.map(r => r.id), audio));
  emit('docs', null);
}

export function docTitle(doc) { return (doc && ((doc.meta && doc.meta.title) || doc.name)) || 'Documento'; }

// ---------- anotações ----------
// kinds: hl (destaque/sublinhado/tachado), ink (traço), note (nota digitada e/ou de voz), link
const annCache = new Map();
export async function annots(docId) {
  if (!annCache.has(docId)) annCache.set(docId, await db.byIndex('annots', 'docId', docId));
  return annCache.get(docId);
}
export async function allAnnots() { return db.all('annots'); }


async function rawPut(a) {
  const list = await annots(a.docId);
  const i = list.findIndex(x => x.id === a.id);
  if (i >= 0) list[i] = a; else list.push(a);
  await db.put('annots', a);
  await untomb(a.id);
  dirty();
}
async function rawDel(a) {
  const list = await annots(a.docId);
  const i = list.findIndex(x => x.id === a.id);
  if (i >= 0) list.splice(i, 1);
  await db.del('annots', a.id);
  await tomb([a.id]);
}

export async function putAnnot(a, opts = {}) {
  const list = await annots(a.docId);
  // o traço da caneta já entra na lista antes de ser gravado (para aparecer na hora): sem "created", é novo
  const before = (a.created && list.find(x => x.id === a.id)) || null;
  if (!a.id) a.id = uid('a');
  if (!a.created) a.created = Date.now();
  a.updated = Date.now();
  await rawPut(a);
  if (!opts.noUndo) pushStep(a.docId, { t: 'ann', group: [{ before: before && clone(before), after: clone(a) }], at: Date.now() });
  emit('annots', { docId: a.docId, pageKey: a.pageKey, id: a.id });
  return a;
}

export async function delAnnot(a, opts = {}) {
  await rawDel(a);
  if (!opts.noUndo) pushStep(a.docId, { t: 'ann', group: [{ before: clone(a), after: null }], at: Date.now() });
  emit('annots', { docId: a.docId, pageKey: a.pageKey, id: a.id });
}

// apaga vários traços como uma só ação de desfazer
export async function delAnnots(arr, opts = {}) {
  if (!arr.length) return;
  const fora = new Set(arr.map(a => a.id));
  for (const d of new Set(arr.map(a => a.docId))) { const l = await annots(d), fica = l.filter(x => !fora.has(x.id)); l.length = 0; for (const x of fica) l.push(x); }
  await db.delMany('annots', [...fora]);
  await tomb([...fora]);
  if (!opts.noUndo) pushStep(arr[0].docId, { t: 'ann', group: arr.map(a => ({ before: clone(a), after: null })), at: Date.now() });
  emit('annots', { docId: arr[0].docId });
}

async function applyStep(docId, step, dir) {
  if (step.t === 'multi') { const list = dir === 'undo' ? step.steps.slice().reverse() : step.steps; for (const s2 of list) await applyStep(docId, s2, dir); return; }
  if (step.t === 'doc') {
    const doc = await getDoc(docId); if (!doc) return;
    const vals = dir === 'undo' ? step.before : step.after;
    for (const k of Object.keys(vals)) { if (vals[k] === undefined) delete doc[k]; else doc[k] = clone(vals[k]); }
    await saveDoc(doc, { noUndo: true });
    emit('docRemote', doc);
    return;
  }
  for (const s of step.group || []) {
    const target = dir === 'undo' ? s.before : s.after;
    const other = dir === 'undo' ? s.after : s.before;
    if (target) { const t = clone(target); t.updated = Date.now(); await rawPut(t); }
    else if (other) await rawDel(other);
  }
  emit('annots', { docId });
}
// a página cresceu para a esquerda: os passos guardados acompanham, para o desfazer não devolver nada ao lugar antigo
export function mapUndo(docId, annFn, pageFn) {
  const st = stacks.get(docId); if (!st) return;
  const go = s => {
    if (s.t === 'multi') s.steps.forEach(go);
    else if (s.t === 'ann') s.group = (s.group || []).map(g => ({ before: g.before && annFn(g.before), after: g.after && annFn(g.after) }));
    else for (const v of [s.before, s.after]) if (v && v.pages) v.pages.forEach(pageFn);
  };
  st.u.forEach(go); st.r.forEach(go);
}
export async function undo(docId) {
  docId = docId || lastUndoDoc;   // sem documento: o último que mudou
  const st = stacks.get(docId); const s = st && st.u.pop(); if (!s) return false;
  await applyStep(docId, s, 'undo'); st.r.push(s); emit('undo', docId); return true;
}
export async function redo(docId) {
  docId = docId || lastUndoDoc;
  const st = stacks.get(docId); const s = st && st.r.pop(); if (!s) return false;
  await applyStep(docId, s, 'redo'); st.u.push(s); emit('undo', docId); return true;
}

// ---------- arquivos de áudio ----------
// apaga um arquivo solto daqui e dos outros aparelhos
export async function dropFile(id) { await db.del('files', id); await tomb([id]); dirty(); }

export async function saveAudio(blob) {
  const id = uid('au');
  const { withDuration } = await import('./webmfix.js');
  blob = await withDuration(blob);   // grava a duração certa no arquivo (o player mostrava um tempo errado)
  await db.put('files', { id, blob, durFixed: true });
  return id;
}
export async function audioBlob(id) {
  const f = await db.get('files', id);
  if (!f) return null;
  // gravações antigas (WebM sem duração): corrige uma vez e guarda
  if (!f.durFixed && /webm/i.test((f.blob && f.blob.type) || '')) {
    const { withDuration } = await import('./webmfix.js');
    const fixed = await withDuration(f.blob);
    f.blob = fixed; f.durFixed = true;
    try { await db.put('files', f); } catch (e) {}
  }
  return f.blob;
}

// ---------- gravações sincronizadas ----------
export async function recordings(docId) { return (await db.byIndex('recordings', 'docId', docId)).sort((a, b) => a.started - b.started); }
export async function allRecordings() { return db.all('recordings'); }
export function saveRecording(r) { r.updated = Date.now(); return db.put('recordings', r).then(() => { emit('recordings', r); dirty(); }); }
export async function deleteRecording(r) { await db.del('recordings', r.id); await db.del('files', r.fileId); await tomb([r.id, r.fileId]); emit('recordings', r); }

// ---------- Digest ----------
let digestCache = null;
export async function digest() {
  if (!digestCache) {
    const raw = await db.kvGet('digest', null);
    digestCache = raw ? dgParse(JSON.stringify(raw)).store : dgEmpty();
  }
  return digestCache;
}
export async function saveDigest(st, opts = {}) {
  const old = digestCache || await digest();
  const keep = new Set(st.items.map(i => i.id));
  const gone = old.items.filter(i => !keep.has(i.id)).map(i => i.id);
  if (gone.length && !opts.fromSync) await tomb(gone);
  digestCache = st;
  dirty();
  await db.kvSet('digest', JSON.parse(dgSerialize(st)));
  emit('digest', st);
}

// ---------- projetos ----------
export async function projects() { return (await db.all('projects')).sort((a, b) => a.name.localeCompare(b.name, 'pt')); }
export async function saveProject(p) { if (!p.id) p.id = uid('pr'); if (!p.created) p.created = Date.now(); await stampFields('projects', p); await db.put('projects', p); emit('projects', p); dirty(); return p; }
export async function deleteProject(id) {
  await db.del('projects', id);
  await tomb([id]);
  for (const d of await allDocs()) if ((d.projects || []).includes(id)) { d.projects = d.projects.filter(x => x !== id); await saveDoc(d); }
  emit('projects', null); emit('docs', null);
}

// ---------- configurações ----------
const DEFAULTS = {
  aiProvider: 'gemini', claudeKey: '', claudeModel: 'claude-sonnet-5-5', refPopup: true, cropInSplit: true, einkMode: 'auto', einkProfile: 'auto', fastPen: true, booxPenStyle: 'pencil', booxRedrawDelay: 3, einkRefresh: 6, einkContrast: 2, einkVolumeKeys: true, syncLazyPdf: false, articleFont: 18, pageFit: false, linksOtherWindow: true,
  oaKey: '', geminiKey: '', geminiModel: 'gemini-3.8-flash', language: 'português do Brasil',
  researchContext: 'Pesquisador em fotônica e pinças ópticas (UFV): aprisionamento óptico de nanopartículas de semicondutores orgânicos (MEH-PPV/Pdots) e de micropartículas semicondutoras (Ge, Si); modelagem teórica com osciladores de Lorentz no Mathcad Prime; orienta alunos de graduação.',
  translateTo: 'pt', obsidianVault: '', obsidianFolder: 'Leituras', theme: 'auto', pdfMode: 'normal',
  penOnly: true, penButtonErase: true, eraserMode: 'stroke', eraserSize: 20, syncClientId: '', penWidth: 2, penColor: '#16191D', markerColor: '#FFE36E', ttsRate: 1,
};
let settingsCache = null;
export async function settings() {
  if (!settingsCache) settingsCache = Object.assign({}, DEFAULTS, await db.kvGet('settings', {}));
  return settingsCache;
}
export async function setSettings(patch) {
  const s = await settings();
  Object.assign(s, patch);
  await db.kvSet('settings', s);
  emit('settings', s);
  return s;
}

// ---------- texto indexado para a busca geral ----------
export function saveTexts(docId, pages) { return db.put('texts', { docId, pages }); }
export function getTexts(docId) { return db.get('texts', docId); }
export function allTexts() { return db.all('texts'); }

// grava várias anotações como uma só ação de desfazer (mover/redimensionar/duplicar)
export async function putAnnotsGroup(arr, opts = {}) {
  if (!arr.length) return;
  const list = await annots(arr[0].docId);
  const group = [];
  for (const a of arr) {
    if (!a.id) a.id = uid('a');
    if (!a.created) a.created = Date.now();
    a.updated = Date.now();
    const before = list.find(x => x.id === a.id) || null;
    group.push({ before: before && JSON.parse(JSON.stringify(before)), after: JSON.parse(JSON.stringify(a)) });
    await rawPut(a);
  }
  if (!opts.noUndo) pushStep(arr[0].docId, { t: 'ann', group, at: Date.now() });
  emit('annots', { docId: arr[0].docId });
}

// ---------- "ler depois" (artigos citados que você quer ler) ----------
let rlCache = null;
export async function readLater() { if (!rlCache) rlCache = await db.kvGet('readLater', []); return rlCache; }
export async function saveReadLaterItem(it) {
  const l = await readLater();
  if (!it.id) it.id = uid('rl');
  if (!it.added) it.added = Date.now();
  if (!it.area) it.area = parte;
  it.updated = Date.now();
  const i = l.findIndex(x => x.id === it.id);
  if (i >= 0) l[i] = it; else l.push(it);
  await db.kvSet('readLater', l);
  await untomb(it.id);
  emit('readLater', l); dirty();
  return it;
}
export async function delReadLater(id) {
  const l = await readLater();
  const i = l.findIndex(x => x.id === id);
  if (i < 0) return;
  l.splice(i, 1);
  await db.kvSet('readLater', l);
  await tomb([id]);
  emit('readLater', l);
}
export async function setReadLaterAll(list) { rlCache = list; await db.kvSet('readLater', list); emit('readLater', list); }
