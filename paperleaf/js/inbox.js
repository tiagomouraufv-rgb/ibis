// Caixa de entrada: o que o Leitor de Pesquisa manda para cá.
// No Android os pacotes chegam direto do app do Leitor; no navegador, por um banco compartilhado; de outro aparelho, pelo Drive.
import * as S from './store.js';
import { nativeInbox, b64ToBlob } from './platform.js';
import { hash, norm } from './util.js';
import { semTags } from './oa.js';

const stem = t => norm(t).split(/[^a-z0-9]+/).filter(x => x.length > 3).map(x => x.slice(0, 6));
const UN = 'cm⁻¹|cm-1|cm\\^-1|nm|µm|μm|um|mm|cm|km|pm|Å|meV|keV|MeV|eV|°C|K|mW|kW|µW|μW|W|pN|fN|nN|N|kHz|MHz|GHz|THz|Hz|ms|µs|μs|ns|ps|fs|s|min|h|mV|kV|V|mA|A|mM|µM|μM|nM|M|mol/L|g/mol|kDa|Da|mg/mL|g/L|mg|µg|kg|g|mPa|kPa|MPa|GPa|Pa|kbar|bar|T|%';
const RE_V = new RegExp('((?:[-−–]\\s?)?\\d+(?:[.,]\\d+)?(?:\\s*(?:±|\\+/-)\\s*\\d+(?:[.,]\\d+)?)?(?:\\s*[×x]\\s*10\\s*\\^?\\s*[-−]?\\d+)?)\\s*(' + UN + ')(?![\\wÀ-ÿ])');
// lê o número e a unidade de um trecho; a grandeza só entra se já existir uma com esse nome
export function lerValor(q) {
  let m = q.match(RE_V);
  if (!m) { const n = q.match(/\d+(?:[.,]\d+)?(?:\s*±\s*\d+(?:[.,]\d+)?)?/); if (n) m = [n[0], n[0], '']; }
  const w = stem(q), g = [...new Set(S.dados().map(d => d.g).filter(Boolean))].find(g => { const k = stem(g); return k.length && k.every(x => w.includes(x)); });
  return { g: g || '', v: m ? m[1].trim() : '', u: m ? m[2].replace(/cm(?:-1|\^-1)/, 'cm⁻¹') : '' };
}

// Nota de livro: capítulo ou seção de um livro do Leitor, com o que ele mandou junto
async function importarLivro({ livro: L, id, t, md, tema, blobs = [], quando }) {
  const x = 'v_' + id, old = S.get(x); if (!L?.t || !id || (old && !old.z)) return null;
  const T = S.vivo(tema?.id) && S.get(tema.id).k === 'tema' ? tema.id : await S.garantirTema(tema?.t || 'Livros');
  for (const b of blobs) if (/^[\w-]+$/.test(b.id) && !(await S.getBlob(b.id))) await S.putBlob(b64ToBlob(b.b64, b.type), b.id);
  const r = await S.save({ id: x, k: 'liv', tema: T, t: t || L.sec || L.cap || L.t, md: md || '', livro: L, criada: quando || Date.now(), de: 'Leitor' });
  return { nota: r, novo: false, n: { liv: 1, cat: 0 }, total: 1, rep: 0 };
}
export async function importar(pkg) {
  if (pkg?.v === 1 && pkg.livro) return importarLivro(pkg);
  if (!pkg || pkg.v !== 1 || !pkg.art || !Array.isArray(pkg.itens)) return null;
  const A = { ...pkg.art, t: semTags(pkg.art.t).trim(), j: semTags(pkg.art.j).trim() };      // o Crossref manda <i>, <sub>…
  // anotações feitas no PDF suplementar: o artigo é o que está ligado a ele, e o PDF dele não é o do artigo
  const sup = pkg.sup?.id ? { sup: pkg.sup.id, doc: pkg.sup.doc } : null;
  let a = (sup && S.vivo(pkg.art.id) && S.get(pkg.art.id)) || S.acharArt({ doi: A.doi, leitor: A.doc, t: A.t }), novo = false;
  if (!a) { a = await S.novoArt({ doi: A.doi, t: A.t || 'Artigo sem título', au: A.au || [], j: A.j, y: A.y, vol: A.vol, num: A.num, pp: A.pp, abs: A.abs || '', leitor: A.doc ? [A.doc] : [], ...(A.t0 ? { t0: A.t } : {}) }); novo = true; }
  else {
    const o = {};
    for (const k of ['j', 'y', 'vol', 'num', 'pp', 'doi', 'abs']) if (!a[k] && A[k]) o[k] = A[k];
    if (a.t0 && a.t === a.t0 && !A.t0 && A.t) { o.t = A.t; o.t0 = undefined; }     // veio com o nome do arquivo; agora chegou o título
    if (!a.au?.length && A.au?.length) o.au = A.au;
    if (A.doc && !(a.leitor || []).includes(A.doc)) o.leitor = [...(a.leitor || []), A.doc];
    if (Object.keys(o).length) a = await S.patch(a.id, o);
  }
  const n = { dado: 0, fig: 0, trecho: 0, nota: 0, com: 0, later: 0, cita: 0, cat: 0 }, L = [];
  // o mesmo artigo importado duas vezes no Leitor: o que já veio do outro PDF não entra repetido
  const txtDe = r => r.k === 'dado' ? r.q : r.k === 'trecho' ? r.x : r.k === 'nota' ? (r.md ? r.md + '|' + (r.q || '') : '') : '';
  const jaTem = new Set([...S.dadosDe(a.id), ...S.citasDe(a.id), ...S.trechosDe(a.id), ...S.notas().filter(x => x.arts.includes(a.id))]
    .filter(r => r.src?.doc && r.src.doc !== A.doc && txtDe(r)).map(r => r.k + ':' + norm(txtDe(r))));
  let rep = 0;
  for (const it of pkg.itens) {
    if (it.tipo === 'cat') {                     // o tipo do destaque, de um trecho ou comentário que já está aqui
      for (const r of [S.get('q_' + it.id), S.get('n_' + it.id)]) if (r && !r.z && r.de === 'Leitor' && r.cat0 !== it.cat) { L.push({ ...r, cat: it.cat, cat0: it.cat }); n.cat++; }
      continue;
    }
    const src = it.pg || it.p ? { doc: A.doc, ...sup, pg: it.pg, y: it.y } : undefined;
    const { b, voz, ...txt } = it, s0 = hash(JSON.stringify(txt) + (b?.b64?.length || '') + (voz?.b64?.length || ''));
    const id = it.para && S.get(it.para) ? it.para : it.tipo === 'fig' && it.auto ? 'f_' + a.id + '_' + (sup ? sup.sup + '_s' + S.nkey(it.n).replace(/^s/, '') : S.nkey(it.n)) : { dado: 'd_', fig: 'f_', trecho: 'q_', nota: 'n_', later: 'l_' }[it.tipo] + it.id;
    const old = S.get(id), há = old && !old.z;
    if (há && old.s0 === s0 && !it.para) { if (old.del && !it.auto) await S.restaurar(id); continue; }
    if (há && old.del && it.auto) continue;      // você apagou aqui: o envio automático não traz de volta
    if (!há && jaTem.size && jaTem.has(it.tipo + ':' + norm(txtDe({ ...it, k: it.tipo })))) { rep++; continue; }
    // o tipo que você trocou aqui fica, até mudar de novo no Leitor
    const cat = it.cat === undefined ? { cat: old?.cat, cat0: old?.cat0 } : { cat: há && old.cat0 === it.cat ? old.cat : it.cat, cat0: it.cat };
    const base = { ...(há ? old : {}), del: undefined, id, art: a.id, s0, src, p: it.p ? String(it.p) : old?.p, de: 'Leitor' };
    if (it.tipo === 'dado') {
      const l = lerValor(it.q || '');
      // o que você decidiu aqui (dado ou citação) vale até o tipo mudar de novo no Leitor
      const c1 = it.cit ? 1 : undefined, cit = há && old.cit0 === c1 ? old.cit : c1;
      L.push({ ...base, k: 'dado', cit, cit0: c1, q: it.q, g: old?.g || l.g, v: há && old.v !== old.v0 ? old.v : l.v, u: há && old.v !== old.v0 ? old.u : l.u, v0: l.v, c: old?.c || '' });
    } else if (it.tipo === 'fig') {
      const nb = b ? await S.putBlob(b64ToBlob(b.b64, b.type)) : old?.b;
      L.push({ ...base, k: 'fig', sup: sup && S.vivo(sup.sup) ? sup.sup : old?.sup, n: há ? old.n : it.n || 'Recorte', cap: há && old.cap && (!it.cap || old.cap !== old.cap0) ? old.cap : it.cap || '', cap0: it.cap || '', tags: old?.tags || it.tags || [], b: há && old.rev && it.auto && !it.para ? old.b : nb,
        auto: it.auto && !sup ? (há ? old.auto : 1) : undefined, pdf: (it.auto && !sup) || old?.pdf ? 1 : undefined, rev: it.para ? 1 : old?.rev, note: it.nota || old?.note, box: it.box || old?.box });
    } else if (it.tipo === 'trecho') {
      if (it.era && S.vivo('d_' + it.id)) L.push({ ...S.get('d_' + it.id), del: Date.now() });     // deixou de ser dado ou citação-chave no Leitor
      L.push({ ...base, ...cat, k: 'trecho', x: it.x, note: it.nota || old?.note || '', tags: old?.tags || it.tags || [] });
    } else if (it.tipo === 'nota') {
      const { art, ...r } = base;
      L.push({ ...r, ...cat, k: 'nota', arts: há ? old.arts : [a.id], t: há ? old.t : it.t || 'Nota do Leitor', md: it.md || '', q: it.q, fig: it.fig ? (sup ? 'S' + String(it.fig).replace(/^\s*s/i, '') : it.fig) : undefined, criada: old?.criada || it.quando || Date.now(),
        voz: voz ? { b: await S.putBlob(b64ToBlob(voz.b64, voz.type)), dur: voz.dur, type: voz.type } : old?.voz });
    } else if (it.tipo === 'later') {
      const x = { w: it.w, doi: it.doi, t: it.t, au: it.au || [], j: it.j || '', y: it.y || '', c: it.c };
      const lid = S.idLater(a.id, x); if (S.get(lid)) continue;
      L.push({ id: lid, k: 'later', art: a.id, de: 'Leitor', ...x });
    } else continue;
    n[S.ehCita(L.at(-1)) ? 'cita' : it.tipo === 'nota' && S.ehComentario(L.at(-1)) ? 'com' : it.tipo]++;
  }
  await S.saveMany(L);
  for (const r of L) if (r.k === 'nota') await S.puxar(S.get(r.id));
  return { art: a, novo, n, total: L.length, rep };
}

// ---------- de onde os pacotes chegam ----------
const LDB = 'paperleaf-entrada';
function abrirEntrada() {
  return new Promise((res, rej) => {
    const r = indexedDB.open(LDB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('envios', { keyPath: 'id' });
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
const pr = r => new Promise((s, j) => { r.onsuccess = () => s(r.result); r.onerror = () => j(r.error); });
let rodando = null;
export function receberEnvios() { return rodando || (rodando = (navigator.locks ? navigator.locks.request('pl-entrada', ler) : ler()).finally(() => { rodando = null; })); }
async function ler() {
  const out = [];
  if (nativeInbox) for (const nome of nativeInbox.list()) {
    const txt = nativeInbox.read(nome); if (!txt) continue;      // não deu para ler agora: tenta na próxima
    try { const r = await importar(JSON.parse(txt)); if (r) out.push(r); nativeInbox.done(nome); }
    catch (e) { console.warn('envio com problema', nome, e); if (e instanceof SyntaxError) nativeInbox.done(nome); }
  } else {
    const d = await abrirEntrada();
    for (const p of await pr(d.transaction('envios').objectStore('envios').getAll())) {
      try { const r = await importar(p.pkg); if (r) out.push(r); await pr(d.transaction('envios', 'readwrite').objectStore('envios').delete(p.id)); }
      catch (e) { console.warn('envio com problema', e); }
    }
    d.close();
  }
  return out;
}
export function resumoEnvios(L) {
  const s = { dado: 0, fig: 0, trecho: 0, nota: 0, com: 0, later: 0, cita: 0, liv: 0 }; let t = 0;
  for (const r of L) { t += r.total - r.n.cat; for (const k in s) s[k] += r.n[k] || 0; }
  const p = [[s.dado, 'dado-chave', 'dados-chave'], [s.cita, 'citação-chave', 'citações-chave'], [s.fig, 'gráfico', 'gráficos'], [s.trecho, 'trecho', 'trechos'], [s.com, 'comentário', 'comentários'], [s.nota, 'nota', 'notas'], [s.liv, 'nota de livro', 'notas de livro'], [s.later, 'artigo para ler depois', 'artigos para ler depois']].filter(x => x[0]).map(([n, a, b]) => n + ' ' + (n === 1 ? a : b));
  return t ? 'Chegou do Leitor: ' + p.join(', ') + '.' : L.some(r => r.novo) ? 'Chegou um artigo do Leitor.' : L.some(r => r.rep) ? 'O que chegou do Leitor já estava neste artigo.' : '';
}
if (!nativeInbox && 'BroadcastChannel' in window) { const c = new BroadcastChannel('paperleaf'); c.onmessage = e => { if (e.data === 'envio') window.dispatchEvent(new Event('pl-envio')); }; }
