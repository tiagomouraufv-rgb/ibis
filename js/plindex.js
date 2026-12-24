// O que o Paperleaf deste aparelho já tem: artigos por DOI e o que cada um recebeu do Leitor.
// Quem escreve o resumo é o Paperleaf (1.1.0 ou mais novo); aqui só se lê.
import { fold } from './util.js';
import { isAndroidApp, nativeCall, openUri } from './platform.js';

export const normDoi = d => String(d || '').trim().toLowerCase().replace(/^https?:\/\/(dx\.)?doi\.org\//, '').replace(/^doi:\s*/, '');
const semTag = t => fold(String(t || '').replace(/<[^>]+>/g, '')).replace(/[^a-z0-9]+/g, ' ').trim();

let est = 'ausente', arts = [], tems = [], pags = [], bruto = '', ver = 0;   // est: ok | ausente (sem Paperleaf aqui) | antigo (precisa atualizar)
const subs = new Set();
export const aoMudarIndice = f => { subs.add(f); return () => subs.delete(f); };
export const estado = () => est;
export const versao = () => ver;   // 2: o Paperleaf (1.4.0) já entende o tipo dos destaques; 3 (1.5.0): citação-chave e material suplementar; 4 (1.6.0): links para notas e temas, nota de livro
export const vazio = () => !arts.length;

async function ler() {
  if (isAndroidApp) {
    if (!window.AndroidBridge.paperleafIndice) return ['antigo', ''];
    const r = await nativeCall('paperleafIndice');
    return r.ok ? ['ok', r.msg] : [r.msg === 'ausente' ? 'ausente' : 'antigo', ''];
  }
  if (!indexedDB.databases || !(await indexedDB.databases()).some(d => d.name === 'paperleaf')) return ['ausente', ''];
  const d = await new Promise((s, j) => { const r = indexedDB.open('paperleaf'); r.onsuccess = () => s(r.result); r.onerror = () => j(r.error); });
  try {
    const v = await new Promise((s, j) => { const r = d.transaction('kv').objectStore('kv').get('indice'); r.onsuccess = () => s(r.result && r.result.v); r.onerror = () => j(r.error); });
    return v ? ['ok', v] : ['antigo', ''];
  } finally { d.close(); }
}
let lendo = null;
export function lerIndice() {
  return lendo || (lendo = (async () => {
    let e = 'antigo', t = '';
    try { [e, t] = await ler(); } catch (x) { console.warn('índice do Paperleaf', x); }
    if (e === est && t === bruto) return;
    let L = []; ver = 0; tems = []; pags = [];
    try { const o = JSON.parse(t || '{}'); ver = o.v || 0; L = Array.isArray(o.arts) ? o.arts : []; tems = o.temas || []; pags = o.pag || []; } catch (x) { e = 'antigo'; }
    est = e; bruto = t; arts = L;
    subs.forEach(f => f());
  })().finally(() => { lendo = null; }));
}

// mesma ordem de procura do Paperleaf: DOI, depois o mesmo PDF, depois o mesmo título (se um dos dois não tem DOI)
export function achar({ id, doi, doc, t }) {
  const mesmo = id && arts.find(a => a.id === id); if (mesmo) return mesmo;
  doi = normDoi(doi); const k = semTag(t);
  return (doi && arts.find(a => a.doi === doi)) || (doc && arts.find(a => a.l.includes(doc) && (!doi || !a.doi)))
    || (k && arts.find(a => semTag(a.t) === k && (!doi || !a.doi))) || null;
}
// "3 notas, 2 dados-chave e 1 gráfico"
export function contagem(a) {
  const p = [['nota', 'nota', 'notas'], ['com', 'comentário', 'comentários'], ['cita', 'citação-chave', 'citações-chave'], ['dado', 'dado-chave', 'dados-chave'], ['fig', 'gráfico', 'gráficos'], ['trecho', 'trecho', 'trechos']]
    .filter(([k]) => a.n[k]).map(([k, um, n]) => a.n[k] + ' ' + (a.n[k] === 1 ? um : n));
  return p.length > 1 ? p.slice(0, -1).join(', ') + ' e ' + p[p.length - 1] : p[0] || '';
}
export const abrirNoPaperleaf = a => abrirLink('paperleaf://artigo/' + a.id);

// ---------- links para uma página do Paperleaf ----------
// paperleaf://artigo|nota|tema|tecnica/ID?em=lugar (ou ?s=título)
const ROTA = { artigo: 'art', nota: 'nota', tema: 'tema', tecnica: 'tec' }, NOME = { artigo: 'Artigo', nota: 'Nota', tema: 'Tema', tecnica: 'Técnica' };
export function abrirLink(u) {
  const m = /^paperleaf:\/\/(artigo|nota|tema|tecnica)\/([\w-]{1,80})(\?[\w=&%.-]*)?$/.exec(u || ''); if (!m) return false;
  if (isAndroidApp) openUri(u);
  else window.open(new URL('paperleaf/#/' + ROTA[m[1]] + '/' + m[2] + (m[3] || ''), location.origin + location.pathname.replace(/[^/]*$/, '')), 'paperleaf');
  return true;
}
export const ligavel = () => est === 'ok' && ver >= 4;
export const temas = () => tems;
export const paginas = () => [...arts.map(a => ({ h: 'artigo', id: a.id, t: a.t, s: a.doi || '' })), ...tems.map(t => ({ h: 'tema', id: t.id, t: t.t, s: '' })), ...pags.map(p => ({ h: p.k, id: p.id, t: p.t, s: p.s || '' }))]
  .filter(p => ROTA[p.h]).map(p => ({ ...p, nome: NOME[p.h] }));
