// Dados do Paperleaf. Cada coisa (artigo, tema, técnica, nota, dado-chave, gráfico, trecho, post-it…) é um registro:
//   { id, k: tipo, up: hora da última edição, dev: aparelho que editou, del?: hora em que foi para a lixeira, ...campos }
// Entre dois aparelhos vale sempre o registro editado por último; o que ficou para trás vai para o histórico.
import { db } from './db.js';
import { uid, hash, norm, cleanDoi } from './util.js';
import { deviceLabel } from './platform.js';

export const DIA = 86400000, PRAZO = 30 * DIA, POR_APARELHO = 2;
export const TIPOS = { art: 'Artigo', tema: 'Tema', tec: 'Técnica', nota: 'Nota', dado: 'Dado-chave', fig: 'Gráfico', trecho: 'Trecho', post: 'Post-it', later: 'Ler depois', sup: 'Material suplementar', aux: 'Nota auxiliar', liv: 'Nota de livro' };
const COM_HISTORICO = new Set(['art', 'tema', 'tec', 'nota', 'dado', 'fig', 'trecho', 'post', 'sup', 'aux', 'liv']);

export const R = new Map();        // todos os registros, na memória
export const H = new Map();        // versões anteriores
export const me = { id: '', name: '' };
export const cfg = {};             // configurações só deste aparelho

const subs = new Set();
export const onChange = f => subs.add(f);
const emit = o => subs.forEach(f => f(o));
let ver = 0; const memo = new Map();
const bump = () => { ver++; memo.clear(); };
const once = (key, fn) => { const m = memo.get(key); if (m) return m; const v = fn(); memo.set(key, v); return v; };

// ---------- abrir ----------
export async function load() {
  Object.assign(cfg, await db.kv('cfg', {}));
  let d = await db.kv('me', null);
  if (!d) { d = { id: uid('d'), name: deviceLabel() }; await db.setKv('me', d); }
  Object.assign(me, d);
  for (const r of await db.all('recs')) R.set(r.id, r);
  for (const h of await db.all('hist')) H.set(h.id, h);
  bump();
  await saveAparelho();
  await limpar();
  try { await navigator.storage?.persist?.(); } catch (e) { /* o navegador decide */ }
}
export async function setCfg(o) { Object.assign(cfg, o); await db.setKv('cfg', { ...cfg }); }
export async function setNome(name) { me.name = name.trim() || me.name; await db.setKv('me', { ...me }); await saveAparelho(); }
// cada aparelho deixa o seu nome, para o histórico mostrar "Editado no Tab S8"
async function saveAparelho() { const r = R.get('dev_' + me.id); if (!r || r.name !== me.name) await save({ id: 'dev_' + me.id, k: 'dev', name: me.name }); }
export const nomeDe = d => d === me.id ? me.name + ' (este aparelho)' : R.get('dev_' + d)?.name || 'Outro aparelho';

// ---------- gravar ----------
const limpo = o => { const n = {}; for (const k of Object.keys(o).sort()) if (o[k] !== undefined) n[k] = o[k]; return n; };
const conteudo = r => { const { up, dev, ...c } = r; return JSON.stringify(limpo(c)); };

function histOps(old, at) {
  if (!old || old.z || !COM_HISTORICO.has(old.k)) return [];
  const id = old.id + '|' + old.up + '|' + old.dev;
  if (H.has(id)) return [];
  const h = { id, rec: old.id, up: old.up, dev: old.dev, at, v: old };
  H.set(id, h);
  return [['hist', h], ...podar(old.id)];
}
// fica com as 2 últimas versões de cada aparelho, por 30 dias depois de terem sido trocadas
function podar(rec) {
  const now = Date.now(), n = {}, ops = [];
  for (const h of versoes(rec)) {
    n[h.dev] = (n[h.dev] || 0) + 1;
    if (n[h.dev] > POR_APARELHO || now - h.at > PRAZO) { H.delete(h.id); ops.push(['hist', h.id, true]); }
  }
  return ops;
}
export const versoes = rec => [...H.values()].filter(h => h.rec === rec).sort((a, b) => b.up - a.up);

export async function saveMany(list, { silent } = {}) {
  const ops = [], out = [];
  for (const r of list) {
    const old = R.get(r.id);
    if (old && conteudo(old) === conteudo(r)) { out.push(old); continue; }
    const n = limpo({ ...r, up: Math.max(Date.now(), (old?.up || 0) + 1), dev: me.id });
    ops.push(...histOps(old, n.up), ['recs', n]);
    R.set(n.id, n); out.push(n);
  }
  if (ops.length) { bump(); await db.batch(ops); emit({ local: true, silent }); avisa(ops); }
  return out;
}
export const save = async (r, o) => (await saveMany([r], o))[0];
export const patch = (id, o, opt) => save({ ...R.get(id), ...o }, opt);

// ---------- outras janelas do Paperleaf neste aparelho ----------
let avisa = () => {};
export const ligarJanelas = f => { avisa = ops => f(ops.filter(o => o[0] === 'recs' || o[0] === 'hist').map(o => [o[0], o[2] ? o[1] : o[1].id])); };
// outra janela gravou: relê do banco só o que mudou
export async function reler(L) {
  for (const [s, id] of L) { const v = await db.get(s, id), M = s === 'recs' ? R : H; if (v) M.set(id, v); else M.delete(id); }
  bump(); emit({ remote: true, janela: true });
}

// ---------- receber de outro aparelho ----------
export async function receber(recs, hists) {
  const ops = []; let n = 0;
  for (const r of recs) {
    if (!r || !r.id || !r.k || !r.up) continue;
    const old = R.get(r.id);
    if (old) {
      if (r.up < old.up || (r.up === old.up && (r.dev < old.dev || (r.dev === old.dev && !(r.z && !old.z))))) {
        // o daqui é mais novo: o outro fica guardado como versão anterior
        if (r.up !== old.up || r.dev !== old.dev) ops.push(...histOps(r, old.up));
        continue;
      }
      if (r.up !== old.up || r.dev !== old.dev) ops.push(...histOps(old, r.up));
    }
    R.set(r.id, r); ops.push(['recs', r]); n++;
  }
  const tocados = new Set();
  for (const h of hists || []) {
    if (!h || !h.id || H.has(h.id) || Date.now() - h.at > PRAZO) continue;
    H.set(h.id, h); ops.push(['hist', h]); tocados.add(h.rec);
  }
  for (const id of tocados) ops.push(...podar(id));
  if (ops.length) { bump(); await db.batch(ops); avisa(ops); }
  if (n) emit({ remote: true });
  return n;
}

// ---------- lixeira: 30 dias, sem apagar direto ----------
export const apagar = (...ids) => { const t = Date.now(); return saveMany(ids.map(i => ({ ...R.get(i), del: t }))); };
export const restaurar = id => { const { del, ...r } = R.get(id); return save(r); };
export const lixeira = () => [...R.values()].filter(r => r.del && !r.z && TIPOS[r.k]).sort((a, b) => b.del - a.del);
export const diasQueFaltam = r => Math.max(1, Math.ceil((r.del + PRAZO - Date.now()) / DIA));

// tira de vez o que passou de 30 dias e as versões antigas vencidas
export async function limpar() {
  const now = Date.now(), ops = [], fora = r => ops.push(['recs', enterrar(r)]);
  const enterrar = r => { const n = { id: r.id, k: r.k, up: r.up, dev: r.dev, z: 1 }; R.set(n.id, n); return n; };
  for (const r of [...R.values()]) {
    if (r.z || !r.del || now - r.del <= PRAZO) continue;
    if (r.k === 'art') for (const f of [...R.values()]) {
      if (f.z || !(f.art === r.id || (f.k === 'nota' && f.arts?.length === 1 && f.arts[0] === r.id) || (f.k === 'post' && f.em === 'art:' + r.id))) continue;
      fora(f);
    }
    if (r.k === 'tema') for (const f of [...R.values()]) if (!f.z && (f.tema === r.id || (f.k === 'post' && f.em === 'tema:' + r.id))) fora(f);
    if (r.k === 'sup') for (const f of [...R.values()]) if (!f.z && f.k === 'fig' && f.sup === r.id) fora(f);
    fora(r);
  }
  for (const h of [...H.values()]) if (now - h.at > PRAZO || R.get(h.rec)?.z) { H.delete(h.id); ops.push(['hist', h.id, true]); }
  // imagens e áudios que ninguém mais usa
  const usados = blobsUsados();
  const novo = id => now - parseInt(id.slice(1, 9), 36) < 2 * DIA;      // pode ser de um texto ainda aberto em outra janela
  for (const id of await db.keys('blobs')) if (!usados.has(id) && !recentes.has(id) && !novo(id)) ops.push(['blobs', id, true]);
  if (ops.length) { bump(); await db.batch(ops); }
}
export const blobsDe = r => [r.b, r.b0, r.voz?.b, ...(r.carta?.im || []).map(x => x.b), ...(/\]\((?:img|audio|html):/.test(r.md || '') ? [...r.md.matchAll(/\]\((?:img|audio|html):([\w-]+)\)/g)].map(m => m[1]) : [])].filter(Boolean);
export function blobsUsados() {
  const s = new Set();
  for (const r of R.values()) blobsDe(r).forEach(b => s.add(b));
  for (const h of H.values()) blobsDe(h.v).forEach(b => s.add(b));
  return s;
}

// ---------- imagens e áudios ----------
const recentes = new Set(), urls = new Map();
export async function putBlob(blob, id = uid('b')) { recentes.add(id); await db.put('blobs', { id, blob }); urls.delete(id); return id; }
export const comTexto = x => [...R.values()].filter(r => !r.del && !r.z && typeof r.md === 'string' && r.md.includes(x));
export const getBlob = async id => (await db.get('blobs', id))?.blob || null;
export async function blobUrl(id) {
  if (urls.has(id)) return urls.get(id);
  const b = await getBlob(id); if (!b) return '';
  const u = URL.createObjectURL(b); urls.set(id, u); return u;
}

// ---------- consultas ----------
export const get = id => R.get(id);
export const vivo = id => { const r = R.get(id); return !!r && !r.del && !r.z; };
const todos = k => once('k:' + k, () => [...R.values()].filter(r => r.k === k && !r.del && !r.z));
const porTitulo = (a, b) => a.t.localeCompare(b.t, 'pt');
export const arts = () => todos('art');
export const temas = () => once('temas', () => { const ok = t => !t.pai || (vivo(t.pai) && ok(get(t.pai))); return todos('tema').filter(ok).sort(porTitulo); });
export const tecs = () => once('tecs', () => [...todos('tec')].sort(porTitulo));
const doArt = k => once('va:' + k, () => todos(k).filter(r => vivo(r.art)));
// Citação-chave (cit: 1) é a frase que vale citar, marcada com ## no Leitor ou escrita aqui. Dado-chave é valor e condição.
export const ehCita = d => d.k === 'dado' && !!d.q && !!d.cit;
export const dados = () => once('dados', () => doArt('dado').filter(d => !ehCita(d))), citas = () => once('citas', () => doArt('dado').filter(ehCita)), sups = () => doArt('sup'), figs = () => once('figs', () => doArt('fig').filter(f => !f.sup || vivo(f.sup))), trechos = () => doArt('trecho'), laters = () => doArt('later');
// uma nota que liga vários artigos continua viva se um deles for apagado
export const notas = () => once('notas', () => todos('nota').map(n => n.arts.every(vivo) ? n : { ...n, arts: n.arts.filter(vivo) }).filter(n => n.arts.length).sort((a, b) => (b.criada || b.up) - (a.criada || a.up)));
export const posts = () => todos('post');
// notas que pertencem a um tema: auxiliares da revisão e notas de livro (capítulo ou seção de um livro do Leitor)
const doTema = k => once('dt:' + k, () => { const T = new Set(temas().map(t => t.id)); return todos(k).filter(n => T.has(n.tema)).sort((a, b) => (a.criada || 0) - (b.criada || 0)); });
export const auxs = () => doTema('aux'), livs = () => doTema('liv');
export const auxDe = t => auxs().filter(n => n.tema === t), livDe = t => livs().filter(n => n.tema === t);
// "Silva, 3ª ed. · cap. 2 · p. 45 a 60"
export const refLivro = l => [autoresCurto({ au: String(l.au || '').split(/\s*;\s*/).filter(Boolean) }), l.ed, l.y].filter(Boolean).join(', ');
export const parteLivro = l => [l.cap, l.sec, l.pg && (l.fim && l.fim !== l.pg ? `p. ${l.pg} a ${l.fim}` : 'p. ' + l.pg)].filter(Boolean).join(' · ');
// o que vem do suplementar fica depois do que é do artigo
export const doSup = r => !!(r.sup || r.src?.sup);
export const pgn = r => r.p ? (doSup(r) ? 'supl., p. ' : 'p. ') + r.p : '';
const pag = r => (parseFloat(r.p) || 1e6) + (doSup(r) ? 1e7 : 0), numero = f => (parseFloat(nkey(f.n).replace(/\D/g, '')) || 1e6) + (f.sup || nkey(f.n)[0] === 's' ? 1e7 : 0);
export const supDe = a => sups().filter(s => s.art === a).sort((x, y) => x.criado - y.criado);
export const figsDeSup = s => figs().filter(f => f.sup === s);
export const dadosDe = a => dados().filter(d => d.art === a).sort((x, y) => pag(x) - pag(y));
export const figsDe = a => figs().filter(f => f.art === a).sort((x, y) => numero(x) - numero(y) || pag(x) - pag(y));
export const citasDe = a => citas().filter(d => d.art === a).sort((x, y) => pag(x) - pag(y));
// o destaque que virou dado-chave no Leitor depois de enviado não aparece duas vezes
export const trechosDe = a => trechos().filter(q => q.art === a && !(q.id.startsWith('q_') && vivo('d_' + q.id.slice(2)))).sort((x, y) => pag(x) - pag(y));

export const kids = id => temas().filter(t => (t.pai || '') === id);
export const path = t => t.pai && get(t.pai) ? path(get(t.pai)) + ' / ' + t.t : t.t;
export const fam = t => [t, ...kids(t.id).flatMap(fam)];
export const temasDe = a => (get(a)?.temas || []).map(get).filter(t => t && temas().includes(t));
export const artsDoTema = t => once('at:' + t.id, () => { const F = new Set(fam(t).map(x => x.id)); return arts().filter(a => (a.temas || []).some(i => F.has(i))).sort((p, q) => mexido(q.id) - mexido(p.id)).map(a => a.id); });
export const tecsDe = a => (get(a)?.uso || []).filter(u => vivo(u.t)).map(u => ({ ...u, tec: get(u.t) }));
export const usosDe = t => arts().flatMap(a => (a.uso || []).filter(u => u.t === t).map(u => ({ ...u, art: a.id })));

// última vez que algo do artigo mudou (o próprio artigo ou o que está preso a ele)
const mexidos = () => once('mexidos', () => {
  const m = new Map(), v = (a, t) => m.set(a, Math.max(m.get(a) || 0, t));
  for (const r of R.values()) {
    if (r.k === 'art') v(r.id, r.up); else if (r.k === 'nota') (r.arts || []).forEach(a => v(a, r.up));
    else if (r.art && r.k !== 'oa') v(r.art, r.up); else if (r.k === 'post' && r.em?.startsWith('art:')) v(r.em.slice(4), r.up);
  }
  return m;
});
export const mexido = a => mexidos().get(a) || 0;

// número do gráfico: "Fig. 2", "figura 2" e "2" são o mesmo; "S1" é do material suplementar
export const nkey = x => (norm(String(x || '')).match(/s?\d+/) || [''])[0];
export function figDaNota(n) {
  if (!n.fig || n.arts.length > 1) return null;
  const L = figsDe(n.arts[0]).filter(f => nkey(f.n) === nkey(n.fig));
  return L.find(f => !f.auto) || L[0] || null;
}
export const notasDaFig = f => notas().filter(n => figDaNota(n) === f);
// se a nota é de um gráfico que ainda está só nos "cortados do PDF", ele passa para os guardados
export async function puxar(n) { const f = figDaNota(n); if (f && f.auto) { await patch(f.id, { auto: undefined }); return true; } return false; }

// Comentário: nota que nasceu dentro do PDF, no Leitor. Um texto .md do Leitor preso ao artigo não tem lugar na página e é nota sua.
export const ehComentario = n => n.k === 'nota' && n.de === 'Leitor' && n.arts.length < 2 && !!(n.src || n.id.startsWith('n_dg'));
export const comentariosDe = a => notas().filter(n => n.arts[0] === a && ehComentario(n)).sort((x, y) => pag(x) - pag(y) || (x.src?.y || 0) - (y.src?.y || 0));
// o comentário feito no mesmo destaque de um trecho ou de um dado-chave
export const comentarioDe = r => /^[qd]_/.test(r.id) && vivo('n_' + r.id.slice(2)) ? get('n_' + r.id.slice(2)) : null;
// tipos de destaque do Leitor (os mesmos ids e cores de lá); o dado-chave tem o seu lugar
export const CATS = [['importante', 'Importante', '#FFB866'], ['duvida', 'Dúvida', '#9CCBFA'], ['citar', 'Citar', '#A6E3A1'], ['', 'Só destacado', '#FFE36E']];
// trechos por tipo; o destaque que tem comentário entra com o texto destacado
export function porCategoria(a) {
  const T = trechosDe(a), tem = new Set(T.map(q => q.id.slice(2)));
  for (const n of comentariosDe(a)) if (n.q && !['parametro', 'chave'].includes(n.cat) && !tem.has(n.id.slice(2)) && !vivo('d_' + n.id.slice(2))) T.push({ id: n.id, x: n.q, p: n.p, src: n.src, cat: n.cat, com: n });
  T.sort((x, y) => pag(x) - pag(y) || (x.src?.y || 0) - (y.src?.y || 0));
  return CATS.map(([id, nome, cor]) => ({ id, nome, cor, L: T.filter(q => (CATS.some(c => c[0] === q.cat) ? q.cat : '') === id) }));
}

// ---------- autores ----------
export const nomeAutor = a => typeof a === 'string' ? a : [a.g, a.f].filter(Boolean).join(' ');
export const autores = a => (a.au || []).map(nomeAutor).join(', ');
export function autoresCurto(a) {
  const L = a.au || [], f = x => typeof x === 'string' ? x : x.f || x.g || '';
  return !L.length ? (a.t || '').slice(0, 40) : f(L[0]) + (L.length > 2 ? ' et al.' : L[1] ? ' e ' + f(L[1]) : '');
}
export const cita = d => { const a = get(d.art) || {}; return autoresCurto(a) + (a.y ? ', ' + a.y : '') + (d.p ? ', ' + pgn(d) : ''); };

// ---------- criar ----------
export const idArt = doi => 'a_' + hash(doi);
export const artPorDoi = doi => doi ? arts().find(a => a.doi === doi) : null;
export function acharArt({ doi, leitor, t }) {
  doi = cleanDoi(doi);
  return artPorDoi(doi) || (leitor && arts().find(a => (a.leitor || []).includes(leitor) && (!doi || !a.doi || a.doi === doi)))
    || (t && arts().find(a => norm(a.t) === norm(t) && (!doi || !a.doi))) || null;
}
// o que o Leitor precisa saber para ligar o PDF suplementar a este artigo
export const paraLeitor = a => ({ id: a.id, doi: a.doi || '', t: a.t, doc: (a.leitor || [])[0] || '', au: (a.au || []).map(x => typeof x === 'string' ? { f: x, g: '' } : { f: x.f || '', g: x.g || '' }), j: a.j || '', y: a.y || '', vol: a.vol || '', num: a.num || '', pp: a.pp || '' });
export async function novoArt(o) {
  const doi = cleanDoi(o.doi), id = doi ? idArt(doi) : uid('a');
  const old = R.get(id);          // estava na lixeira ou já venceu: volta com o que tinha
  return save({ temas: [], uso: [], abs: '', brief: '', criado: Date.now(), ...(old && !old.z ? old : {}), ...o, del: undefined, id, k: 'art', doi: doi || undefined });
}
// o mesmo nome no mesmo lugar dá o mesmo id em qualquer aparelho, e os dois viram um só ao sincronizar
function idNome(p, chave) { const id = p + hash(chave), r = R.get(id); return !r || r.z ? id : uid(p); }
export async function garantirTema(caminho) {
  let id = '';
  for (const n of String(caminho).split('/').map(x => x.trim().replace(/\s+/g, ' ')).filter(Boolean)) {
    let t = kids(id).find(x => norm(x.t) === norm(n));
    if (!t) t = await save({ id: idNome('t_', id + '/' + norm(n)), k: 'tema', t: n, md: '', pai: id || undefined });
    id = t.id;
  }
  return id;
}
export async function garantirTec(nome) {
  const n = nome.trim().replace(/\s+/g, ' ');
  return tecs().find(x => norm(x.t) === norm(n)) || save({ id: idNome('e_', norm(n)), k: 'tec', t: n, md: '' });
}
export const porNoTema = (a, t) => { const L = get(a).temas || []; return L.includes(t) ? null : patch(a, { temas: [...L, t] }); };

// dois registros do mesmo artigo (um veio sem DOI): junta tudo no primeiro e manda o segundo para a lixeira
export async function juntarArts(fica, sai) {
  const A = get(fica), B = get(sai), L = [];
  const lista = (x, y, key) => { const v = [...(x || [])]; for (const i of y || []) if (!v.some(j => key(j) === key(i))) v.push(i); return v; };
  L.push({ ...A, abs: A.abs || B.abs, brief: [A.brief, B.brief].filter(Boolean).join('\n'), au: A.au?.length ? A.au : B.au, j: A.j || B.j, y: A.y || B.y,
    carta: A.carta && B.carta ? { md: [A.carta.md, B.carta.md].filter(Boolean).join('\n\n'), im: lista(A.carta.im, B.carta.im, x => x.b), tx: [A.carta.tx, B.carta.tx].filter(Boolean).join(' ') } : A.carta || B.carta,
    temas: lista(A.temas, B.temas, x => x), uso: lista(A.uso, B.uso, x => x.t), leitor: lista(A.leitor, B.leitor, x => x) });
  for (const r of R.values()) {
    if (r.z || r.id === sai || r.k === 'oa') continue;
    if (r.art === sai) L.push({ ...r, art: fica });
    else if (r.k === 'nota' && r.arts.includes(sai)) L.push({ ...r, arts: [...new Set(r.arts.map(a => a === sai ? fica : a))] });
    else if (r.k === 'post' && r.em === 'art:' + sai) L.push({ ...r, em: 'art:' + fica });
  }
  L.push({ ...B, del: Date.now(), leitor: [] });
  await saveMany(L);
}

// ---------- citações (OpenAlex) ----------
export const oa = a => R.get('oa_' + a);
const porW = () => once('porW', () => { const m = new Map(); for (const a of arts()) { const w = oa(a.id)?.w; if (w) m.set(w, a.id); } return m; });
export const artPorW = w => porW().get(w);
export const naBib = x => (x.w && artPorW(x.w)) || artPorDoi(x.doi)?.id || '';
const ligacoes = () => once('lig', () => {
  const L = []; for (const a of arts()) for (const w of oa(a.id)?.refs || []) { const b = artPorW(w); if (b && b !== a.id) L.push([a.id, b]); } return L;
});
export const citaNaBib = a => ligacoes().filter(e => e[0] === a).map(e => e[1]);
export const citadoNaBib = a => ligacoes().filter(e => e[1] === a).map(e => e[0]);
export const compartilham = (a, b) => notas().filter(n => n.arts.includes(a) && n.arts.includes(b));
export const conectadosPorMim = a => arts().map(x => x.id).filter(o => o !== a && compartilham(a, o).length);
export const idLater = (art, x) => 'l_' + art + '_' + hash(x.doi || x.w || norm(x.t));
