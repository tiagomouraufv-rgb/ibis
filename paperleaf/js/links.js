// Links entre páginas do Paperleaf (paperleaf://) e do Leitor (leitor://), e a janela que os monta.
// O endereço é texto comum dentro do Markdown: [Título](paperleaf://artigo/ID?em=dados). Pode ser copiado de um app e colado no outro.
import * as S from './store.js';
import { $, esc, norm, say } from './util.js';
import { rt, titulos } from './md.js';
import { ponte } from './platform.js';

const HOST = { art: 'artigo', nota: 'nota', aux: 'nota', liv: 'nota', tema: 'tema', tec: 'tecnica' }, ROTA = { artigo: 'art', nota: 'nota', tema: 'tema', tecnica: 'tec' };
export const NOME = { art: 'Artigo', nota: 'Nota', aux: 'Nota auxiliar', liv: 'Nota de livro', tema: 'Tema', tec: 'Técnica' };
export const rotulo = r => (r.k === 'tema' ? S.path(r) : r.t || 'Sem título').replace(/[[\]\n]/g, '');
export const urlDe = (r, q) => 'paperleaf://' + HOST[r.k] + '/' + r.id + (q ? '?' + q : '');
export const mdDe = (r, q, t) => `[${t || rotulo(r)}](${urlDe(r, q)})`;
// paperleaf://nota/ID?s=… -> caminho da tela
export function rotaDe(u) {
  const m = /^(?:paperleaf:\/\/)?(artigo|nota|tema|tecnica)\/([\w-]+)(?:\?(.*))?$/.exec(u || ''); return m ? ROTA[m[1]] + '/' + m[2] + (m[3] ? '?' + m[3] : '') : '';
}
export const lerLeitor = u => { const m = /^leitor:\/\/([\w-]+)\/([^?]*)(?:\?y=([\d.]+))?/.exec(u || ''); return m && { doc: m[1], pg: m[2] === 'top' ? '' : m[2], y: m[3] }; };

export const rotaRec = r => ROTA[HOST[r.k]] + '/' + r.id;
// tudo o que pode ser aberto ou ligado, do mexido por último para o mais antigo
function tudo() {
  const onde = r => r.k === 'art' ? [S.autoresCurto(r), r.j, r.y].filter(Boolean).join(', ') : r.k === 'nota' ? (S.ehComentario(r) ? 'Comentário em ' : 'Em ') + r.arts.map(a => S.autoresCurto(S.get(a)) + (S.get(a).y ? ', ' + S.get(a).y : '')).join(' e ') : r.tema ? 'Em ' + S.path(S.get(r.tema)) : '';
  return [...S.arts(), ...S.notas(), ...S.auxs(), ...S.livs(), ...S.temas(), ...S.tecs()].map(r => ({ r, t: rotulo(r), s: onde(r) })).sort((a, b) => b.r.up - a.r.up);
}
const GR = [['', 'Tudo'], ['art', 'Artigos'], ['notas', 'Notas'], ['tema', 'Temas'], ['tec', 'Técnicas']];
const linha = (id, nome, tipo, sub) => `<button type="button" class="ga" data-x="${esc(id)}" aria-pressed="false"><span>${nome}</span><small>${esc([tipo, sub].filter(Boolean).join(' · '))}</small></button>`;
const casa = (w, ...t) => { const s = norm(t.join(' ')); return w.every(x => s.includes(x)); };
const palavras = v => norm(v).split(/\s+/).filter(Boolean);

// lista com busca dentro de "el"; toque em um item chama fn(registro)
export function lista(el, fn, fora = '') {
  let g = ''; const T = tudo().filter(x => x.r.id !== fora);
  el.innerHTML = `<input type="search" aria-label="Procurar no Paperleaf" placeholder="Procurar artigo, nota, tema ou técnica"><div class="chips lkg">${GR.map(([k, n]) => `<button type="button" data-g="${k}" aria-pressed="${!k}">${n}</button>`).join('')}</div><div class="lks"></div>`;
  const i = el.querySelector('input'), d = el.querySelector('.lks');
  const des = () => { const w = palavras(i.value), L = T.filter(x => (!g || (g === 'notas' ? ['nota', 'aux', 'liv'].includes(x.r.k) : x.r.k === g)) && casa(w, x.t, x.s)); d.innerHTML = L.slice(0, 80).map(x => linha(x.r.id, rt(x.t), NOME[x.r.k], x.s)).join('') + (L.length > 80 ? `<p class="s" style="padding:10px">E mais ${L.length - 80}. Escreva um pedaço do nome.</p>` : '') || '<p class="s" style="padding:14px 0">Nada encontrado.</p>'; };
  i.oninput = e => { e.stopPropagation(); des(); }; des();
  el.onclick = e => { const b = e.target.closest('[data-g]'), x = e.target.closest('[data-x]'); if (b) { g = b.dataset.g; el.querySelectorAll('[data-g]').forEach(k => k.setAttribute('aria-pressed', k === b)); des(); } if (x) { d.querySelectorAll('.ga').forEach(k => k.setAttribute('aria-pressed', k === x)); fn(S.get(x.dataset.x)); } };
}
// lugares dentro de uma página: [nome, pedaço do endereço]
export function lugares(r) {
  if (r.k !== 'art') return titulos(r.md).map(h => ['  '.repeat(h.n - 1) + h.t, 's=' + h.id]);
  const a = r.id, L = [[a && r.abs, 'Abstract', 'abs'], [S.citasDe(a).length, 'Citações-chave', 'citas'], [1, 'Minhas notas', 'notas'], [S.dadosDe(a).length, 'Dados-chave', 'dados'], [S.tecsDe(a).length, 'Técnicas experimentais', 'tecnicas'], [S.figsDe(a).length, 'Gráficos', 'graficos'], [S.trechosDe(a).length, 'Trechos', 'trechos'], [S.supDe(a).length, 'Material suplementar', 'suplementar']];
  return [...L.filter(x => x[0]).map(x => [x[1], 'em=' + x[2]]), ...S.figsDe(a).map(f => [f.n + (f.p ? ', ' + S.pgn(f) : ''), 'em=fig-' + f.id])];
}

// ---------- o que há no Leitor deste aparelho ----------
// { v:1, docs:[{ i: id, k: 'pdf'|'djvu'|'nb'|'text', t: título, au, n: páginas, p1: chave da 1ª página, toc: [[nome, nível, chave, página]], isbn, ed, y, pub }] }
let leit = null;
export async function doLeitor() {
  let t = '';
  if (ponte) { try { t = ponte.leitorIndice?.() || ''; } catch (e) { t = ''; } }
  else try {
    const d = await new Promise((s, j) => { const r = indexedDB.open('leitor-indice', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv', { keyPath: 'k' }); r.onsuccess = () => s(r.result); r.onerror = () => j(r.error); });
    t = await new Promise((s, j) => { const r = d.transaction('kv').objectStore('kv').get('indice'); r.onsuccess = () => s(r.result?.v || ''); r.onerror = () => j(r.error); }); d.close();
  } catch (e) { /* o Leitor nunca foi aberto aqui */ }
  try { leit = JSON.parse(t || '{}').docs || []; } catch (e) { leit = []; }
  return leit;
}
const TIPO = { pdf: 'PDF', djvu: 'DjVu', nb: 'Caderno', text: 'Texto' };
const SEM = '<p class="s" style="padding:14px 0">Ainda não sei o que há no Leitor deste aparelho. Atualize o Leitor de Pesquisa para a versão 1.20.0 ou mais nova e abra-o uma vez.</p>';
// lista dos documentos do Leitor; "so" filtra (só livros, por exemplo)
export async function listaLeitor(el, fn, so = () => true) {
  el.innerHTML = '<p class="s" style="padding:14px 0">Procurando…</p>'; const T = (await doLeitor()).filter(so); if (!el.isConnected) return;
  if (!T.length) { el.innerHTML = SEM; return; }
  el.innerHTML = '<input type="search" aria-label="Procurar no Leitor" placeholder="Procurar PDF, DjVu, caderno ou texto"><div class="lks"></div>';
  const i = el.querySelector('input'), d = el.querySelector('.lks'), des = () => { const w = palavras(i.value), L = T.filter(x => casa(w, x.t, x.au)); d.innerHTML = L.slice(0, 80).map(x => linha(x.i, esc(x.t), TIPO[x.k] || '', [x.au, x.n && x.k !== 'text' ? x.n + ' p.' : ''].filter(Boolean).join(' · '))).join('') + (L.length > 80 ? `<p class="s" style="padding:10px">E mais ${L.length - 80}. Escreva um pedaço do nome.</p>` : '') || '<p class="s" style="padding:14px 0">Nada encontrado.</p>'; };
  i.oninput = e => { e.stopPropagation(); des(); }; des();
  el.onclick = e => { const x = e.target.closest('[data-x]'); if (x) { d.querySelectorAll('.ga').forEach(k => k.setAttribute('aria-pressed', k === x)); fn(T.find(k => k.i === x.dataset.x)); } };
}
export const chaveDaPagina = (doc, n) => (doc.k === 'nb' ? doc.ps?.[n - 1] || 'top' : 'p' + n);
export const opcoesToc = doc => (doc.toc || []).map((s, i) => `<option value="${i}">${'&nbsp;&nbsp;'.repeat(Math.max(0, s[1] - 1))}${esc(s[0])}${s[3] ? ' (p. ' + esc(s[3]) + ')' : ''}</option>`).join('');

// ---------- a janela "Link" do editor ----------
// j: { janela, pronto, CX, liga } do editor; q: texto selecionado; aqui: { md, id } da nota aberta; por(texto) insere
export function janelaLink(j, q, aqui, por) {
  const tit = titulos(aqui.md); let aba = localStorage.getItem('paperleaf-link') || 'pl', alvo = null, doc = null, mexeu = !!q; if (aba === 'aqui' && !tit.length) aba = 'pl';
  j.janela(`<h2>Link</h2><div class="ftabs" role="tablist" style="margin:12px 0 10px">${[['pl', 'No Paperleaf'], ['le', 'No Leitor'], ['url', 'Site'], ...(tit.length ? [['aqui', 'Nesta nota']] : [])].map(([k, n]) => `<button type="button" role="tab" data-aba="${k}">${n}</button>`).join('')}</div><form id="lk"><div id="lkc"></div><div id="lkp"></div><label style="margin-top:10px">Texto do link<input id="lkt" autocomplete="off" value="${esc(q)}"></label><div class="bar end">${j.CX}<button class="pri" id="lki">Inserir</button></div></form>`, true); j.liga();
  const pop = $('#pop'), C = $('#lkc'), Pt = $('#lkp'), tx = $('#lkt'); tx.oninput = () => { mexeu = !!tx.value; };
  const nome = t => { if (!mexeu) tx.value = t.replace(/[[\]]/g, '').trim(); }, pode = () => { $('#lki').disabled = !url(); };
  const url = () => {
    if (aba === 'url') { let u = $('#lku')?.value.trim() || ''; if (!u) return ''; if (!/^[a-z]+:/i.test(u)) u = 'https://' + u; return /^(https?|mailto|obsidian|leitor|paperleaf):/i.test(u) ? u.replace(/ /g, '%20').replace(/\(/g, '%28').replace(/\)/g, '%29') : ''; }
    if (aba === 'aqui') return $('#lkh')?.value || '';
    if (aba === 'pl') return alvo ? urlDe(alvo, $('#lks')?.value || '') : '';
    if (!doc) return ''; const s = $('#lks')?.value, n = +$('#lkn')?.value; return 'leitor://' + doc.i + '/' + (s ? doc.toc[s][2] : n ? chaveDaPagina(doc, n) : '');
  };
  const parteP = () => {
    const L = lugares(alvo); Pt.innerHTML = L.length ? `<label style="margin-top:10px">Lugar da página<select id="lks"><option value="">Página inteira</option>${L.map(([n, k]) => `<option value="${esc(k)}">${esc(n)}</option>`).join('')}</select></label>` : ''; nome(rotulo(alvo)); pode();
    const s = $('#lks'); if (s) s.onchange = () => nome(rotulo(alvo) + (s.value ? ', ' + s.selectedOptions[0].textContent.trim() : ''));
  };
  const parteL = () => {
    const n = doc.k === 'text' ? 0 : doc.n;
    Pt.innerHTML = `<div class="tbn" style="max-width:none;grid-template-columns:minmax(0,1fr) 120px">${doc.toc?.length ? `<label>Capítulo ou seção<select id="lks"><option value="">Início ou página ao lado</option>${opcoesToc(doc)}</select></label>` : '<span class="s">Este documento não tem sumário aqui.</span>'}${n ? `<label>Página<input id="lkn" type="number" inputmode="numeric" min="1" max="${n}" placeholder="1 a ${n}"></label>` : ''}</div>`;
    const s = $('#lks'), p = $('#lkn'), d = () => { nome(doc.t + (s?.value ? ', ' + doc.toc[s.value][0] : p?.value ? ', p. ' + p.value : '')); pode(); }; if (s) s.onchange = () => { if (p) p.value = ''; d(); }; if (p) p.oninput = () => { if (s) s.value = ''; d(); }; d();
  };
  const des = () => {
    pop.querySelectorAll('[data-aba]').forEach(b => b.setAttribute('aria-selected', b.dataset.aba === aba)); C.onclick = null; Pt.innerHTML = ''; alvo = doc = null;
    if (aba === 'pl') lista(C, r => { alvo = r; parteP(); }, aqui.id); else if (aba === 'le') listaLeitor(C, d => { doc = d; parteL(); });
    else if (aba === 'aqui') { C.innerHTML = `<label>Título desta nota<select id="lkh">${tit.map(h => `<option value="#${h.id}">${'&nbsp;&nbsp;'.repeat(h.n - 1)}${esc(h.t)}</option>`).join('')}</select></label>`; const s = $('#lkh'); s.onchange = () => nome(s.selectedOptions[0].textContent); s.onchange(); }
    else { C.innerHTML = '<label>Endereço, ou um link copiado do Leitor ou do Paperleaf<input id="lku" autocomplete="off" inputmode="url" placeholder="https://…"></label>'; const u = $('#lku'); u.oninput = () => { const m = /^\s*\[([^\]]*)\]\(([^)\s]+)\)\s*$/.exec(u.value); if (m) { u.value = m[2]; nome(m[1]); } pode(); }; u.focus(); }
    pode();
  };
  pop.onclick = e => { const b = e.target.closest('[data-aba]'); if (b) { aba = b.dataset.aba; localStorage.setItem('paperleaf-link', aba); des(); } }; des();
  $('#lk').onsubmit = e => { e.preventDefault(); const u = url(); if (!u) { say(aba === 'url' ? 'Use um endereço que comece com https://' : 'Escolha para onde o link vai.'); return; } const t = tx.value.trim().replace(/[[\]]/g, '') || u; j.pronto(() => por(`[${t}](${u})`)); };
}
