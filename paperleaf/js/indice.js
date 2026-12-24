// Resumo da biblioteca para o Leitor de Pesquisa conferir, pelo DOI, o que já está aqui.
// Fica só neste aparelho: no Android, num arquivo que só o Leitor (mesma assinatura) lê; no navegador, no banco do app.
import * as S from './store.js';
import { db } from './db.js';
import { debounce } from './util.js';
import { ponte } from './platform.js';

export function montar() {
  const M = new Map(), CONTA = ['nota', 'dado', 'fig', 'trecho'];
  for (const a of S.arts()) M.set(a.id, { id: a.id, doi: a.doi || '', t: a.t || '', l: a.leitor || [], n: {}, i: [], d: [] });
  for (const r of S.R.values()) {
    if (r.z || (!CONTA.includes(r.k))) continue;
    for (const id of r.arts || [r.art]) {
      const e = M.get(id), k = r.k === 'nota' && S.ehComentario(r) ? 'com' : S.ehCita(r) ? 'cita' : r.k; if (!e) continue;
      if (!r.del) e.n[k] = (e.n[k] || 0) + 1;
      if (r.de === 'Leitor' || r.sup) (r.del ? e.d : e.i).push(r.id);     // d: apagado aqui, o Leitor não marca para enviar de novo
    }
  }
  // v 4: o Leitor pode montar links para notas, temas e técnicas, e escolher o tema de uma nota de livro
  const p = [...S.notas(), ...S.auxs(), ...S.livs(), ...S.tecs()].map(n => ({ id: n.id, k: n.k === 'tec' ? 'tecnica' : 'nota', t: (n.t || '').slice(0, 160), s: n.k === 'nota' ? n.arts.map(a => S.autoresCurto(S.get(a))).join(', ') : n.tema ? S.path(S.get(n.tema)) : '' }));
  return JSON.stringify({ v: 4, arts: [...M.values()], temas: S.temas().map(t => ({ id: t.id, t: S.path(t) })), pag: p });
}
let ultimo = '';
export async function publicar() {
  const t = montar(); if (t === ultimo) return;
  try {
    if (ponte) ponte.guardarIndice?.(t);
    else { await db.setKv('indice', t); if ('BroadcastChannel' in window) { const c = new BroadcastChannel('paperleaf'); c.postMessage('indice'); c.close(); } }
    ultimo = t;
  } catch (e) { console.warn('índice', e); }
}
S.onChange(debounce(publicar, 800));
