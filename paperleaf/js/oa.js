// Dados públicos dos artigos: Crossref (pelo DOI) e OpenAlex (abstract, quem cita e quem é citado).
import { db } from './db.js';
import * as S from './store.js';
import { cleanDoi, norm } from './util.js';

const CR = 'https://api.crossref.org/works', OA = 'https://api.openalex.org/works';
const CAMPOS = 'id,doi,title,authorships,primary_location,publication_year,cited_by_count';

async function pedir(url) {
  let r;
  try { r = await fetch(url); } catch (e) { throw new Error('sem internet ou o serviço não respondeu.'); }
  if (r.status === 404) return null;
  if (r.status === 429 || r.status === 402) throw new Error(S.cfg.oaKey ? 'o limite de consultas de hoje acabou. Tente amanhã.' : 'o limite de consultas sem chave acabou. Cole a chave grátis do OpenAlex em Configurações.');
  if (r.status === 401 || r.status === 403) throw new Error('o OpenAlex não aceitou a chave. Confira em Configurações.');
  if (!r.ok) throw new Error('o serviço respondeu com o erro ' + r.status + '.');
  return r.json();
}
const oaGet = (path, q = {}) => pedir(OA + path + '?' + new URLSearchParams({ ...q, ...(S.cfg.oaKey ? { api_key: S.cfg.oaKey } : {}) }));

export const semTags = s => String(s || '').replace(/<jats:title>[^<]*<\/jats:title>/g, '').replace(/<\/?(?:sub|sup|i|b|em|strong|scp|jats:\w+|mml:\w+|math\w*)[^>]*>/g, '').replace(/<[^>]+>/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const W = id => String(id || '').split('/').pop();
function abstractDe(inv) {
  if (!inv) return '';
  const p = []; for (const w in inv) for (const i of inv[w]) p[i] = w;
  return p.filter(Boolean).join(' ').replace(/^abstract[:.]?\s+/i, '');
}
const nome = n => { const p = String(n || '').trim().split(/\s+/); return p.length < 2 ? { f: p[0] || '', g: '' } : { f: p.pop(), g: p.join(' ') }; };
const deOA = o => ({ w: W(o.id), doi: cleanDoi(o.doi), t: semTags(o.title) || 'Sem título', au: (o.authorships || []).slice(0, 30).map(a => nome(a.author?.display_name)), j: o.primary_location?.source?.display_name || '', y: o.publication_year || '', c: o.cited_by_count || 0 });
const deCR = m => ({ doi: cleanDoi(m.DOI), t: semTags((m.title || [])[0]) || 'Sem título', au: (m.author || []).map(a => ({ f: a.family || a.name || '', g: a.given || '' })), j: semTags((m['container-title'] || [])[0]), y: ((m.issued || m.published || {})['date-parts'] || [[]])[0][0] || '', vol: m.volume || '', num: m.issue || '', pp: m.page || m['article-number'] || '', abs: semTags(m.abstract) });

export async function porDoi(doi) {
  doi = cleanDoi(doi); if (!doi) return null;
  const [c, o] = await Promise.allSettled([pedir(CR + '/' + encodeURIComponent(doi)), oaGet('/doi:' + encodeURIComponent(doi))]);
  const cr = c.value?.message && deCR(c.value.message), ob = o.value && deOA(o.value);
  if (!cr && !ob) { if (c.status === 'rejected' && o.status === 'rejected') throw c.reason; return null; }
  const r = { ...ob, ...(cr || {}), doi };
  if (!r.abs && o.value) r.abs = abstractDe(o.value.abstract_inverted_index);
  if (!r.au?.length && ob) r.au = ob.au;
  delete r.w; delete r.c;
  return { art: r, oa: ob ? resumo(o.value) : null };
}
export async function buscarTitulo(t) {
  const j = await pedir(CR + '?rows=6&select=DOI,title,author,issued,container-title,volume,issue,page&query.bibliographic=' + encodeURIComponent(t.slice(0, 300)));
  return (j?.message?.items || []).map(deCR).filter(x => x.doi && x.t);
}
const resumo = o => ({ w: W(o.id), c: o.cited_by_count || 0, refs: (o.referenced_works || []).map(W), at: Date.now() });
export const guardarResumo = (art, r) => r && S.save({ id: 'oa_' + art, k: 'oa', art, ...r }, { silent: true });

export async function abstractPor(x) {
  const o = await oaGet(x.w ? '/' + x.w : '/doi:' + encodeURIComponent(x.doi), { select: 'id,abstract_inverted_index' });
  let abs = o ? abstractDe(o.abstract_inverted_index) : '';
  if (!abs && x.doi) { const c = await pedir(CR + '/' + encodeURIComponent(x.doi)); abs = semTags(c?.message?.abstract); }
  return abs;
}

// atualiza citações e as listas "Cita" e "Citado por"
export async function atualizar(id) {
  const a = S.get(id), ant = await listas(id), h = S.oa(id);
  let o = null;
  if (a.doi) o = await oaGet('/doi:' + encodeURIComponent(a.doi), { select: CAMPOS + ',referenced_works,abstract_inverted_index' });
  else {
    const j = await oaGet('', { filter: 'title.search:' + a.t.replace(/[,:|"]/g, ' '), per_page: 5, select: CAMPOS + ',referenced_works,abstract_inverted_index' });
    o = (j?.results || []).find(x => norm(semTags(x.title)) === norm(a.t)) || null;
  }
  if (!o) throw new Error(a.doi ? 'o OpenAlex ainda não tem este artigo.' : 'não achei este título no OpenAlex. Coloque o DOI em “Editar dados”.');
  const r = resumo(o), cita = [];
  for (let i = 0; i < r.refs.length; i += 100) {
    const j = await oaGet('', { filter: 'ids.openalex:' + r.refs.slice(i, i + 100).join('|'), per_page: 100, select: CAMPOS });
    cita.push(...(j?.results || []).map(deOA));
  }
  const m = new Map();
  if (r.c) {
    const pag = sort => oaGet('', { filter: 'cites:' + r.w, per_page: 100, sort, select: CAMPOS });
    const [p, q] = r.c > 100 ? await Promise.all([pag('cited_by_count:desc'), pag('publication_date:desc')]) : [await pag('cited_by_count:desc'), null];
    for (const x of [...(p?.results || []), ...(q?.results || [])]) { const d = deOA(x); m.set(d.w, d); }
  }
  const citado = [...m.values()], vistos = ant && new Set(ant.citado.map(x => x.w));
  if (vistos) for (const x of citado) if (!vistos.has(x.w)) x.novo = 1;
  await db.put('cache', { id, cita, citado, at: r.at });
  await guardarResumo(id, r);
  if (!a.abs && o.abstract_inverted_index) await S.patch(id, { abs: abstractDe(o.abstract_inverted_index) });
  return { novos: vistos ? citado.filter(x => x.novo).length : 0, antes: h?.c, c: r.c };
}
export const listas = id => db.get('cache', id);
