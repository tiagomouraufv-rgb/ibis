// As janelas: editor de notas, dado-chave, post-it, gravação, recorte, comparação, temas, técnicas, histórico.
import * as S from './store.js';
import * as OA from './oa.js';
import { db } from './db.js';
import { $, esc, norm, pl, say, uid, debounce, quando, tempo, cleanDoi } from './util.js';
import { rt, pvw, temFormula } from './md.js';
import { V, md, val, desenho, aqui, audio } from './pages.js';
import { lerFiguras, PEDIDO_CLAUDE } from './backup.js';
import { copyText, isAndroidApp } from './platform.js';

const dlg = $('#dlg'), pop = $('#pop');
export const RELS = ['Mesma grandeza, outra condição', 'Confirma', 'Contradiz', 'Usa o método de', 'Continua'];
let nav = null;                         // { ir, render } vem do app.js
export const conectar = o => { nav = o; };

// ---------- abrir, fechar e não perder o que foi digitado ----------
let sujo = false, aoFechar = null, rascunho = null;
export const aberto = () => dlg.open || pop.open;
export function abrir(html, { fechar } = {}) {
  if (aoFechar) { const f = aoFechar; aoFechar = null; f(); }
  dlg.oninput = () => { sujo = true; }; dlg.innerHTML = html; sujo = false; aoFechar = fechar || null; rascunho = null;
  if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0;
}
export function fechar(forcar) {
  if (pop.open) { pop.close(); return true; }
  if (!dlg.open) return false;
  if (sujo && !forcar) {
    pop.innerHTML = `<h2>Sair sem salvar?</h2><p>O que você digitou nesta janela ainda não foi salvo.</p><div class="bar end"><button id="ss">Sair sem salvar</button><button class="pri" id="sc">Continuar editando</button></div>`;
    $('#ss').onclick = () => { pop.close(); fechar(true); }; $('#sc').onclick = () => pop.close(); pop.showModal(); return true;
  }
  sujo = false; dlg.close(); return true;
}
dlg.addEventListener('cancel', e => { if (e.target === dlg) { e.preventDefault(); fechar(); } });
dlg.addEventListener('close', e => { if (e.target !== dlg) return; const f = aoFechar; aoFechar = null; dlg.innerHTML = ''; dlg.oninput = null; f?.(); rascunho = null; db.setKv('rascunho', null); nav.fechou(); });
const fim = msg => { fechar(true); nav.render(); if (msg) say(msg); };
const BF = '<button type="button" data-a="fechar">Cancelar</button>';
// uma gravação que falha não pode parecer que deu certo: a janela fica aberta com o texto
const tentar = fn => async e => { e?.preventDefault?.(); try { await fn(e); } catch (x) { console.error(x); say('Não consegui salvar: ' + (x.message || x) + ' O texto continua aqui.', 8000); } };

export const fx = id => `<div class="fx"><button type="button" data-a="fx" data-v="${id}" data-w="$">Fórmula no texto</button><button type="button" data-a="fx" data-v="${id}" data-w="$$">Fórmula separada</button></div>`;
export function formula(id, w) {
  const el = $('#' + id), i = el.selectionStart, j = el.selectionEnd, q = el.value.slice(i, j) || 'x', D = w === '$$', a = D ? '\n\n$$' : '$', z = D ? '$$\n\n' : '$';
  el.focus(); el.setRangeText(a + q + z, i, j, 'end'); el.setSelectionRange(i + a.length, i + a.length + q.length); el.dispatchEvent(new Event('input', { bubbles: true }));
}
// prévia só quando há fórmula
function previa(i, o) { const u = () => { const v = $('#' + i).value, h = temFormula(v); $('#' + o).hidden = !h; $('#' + o).innerHTML = h ? rt(v) : ''; }; u(); $('#' + i).addEventListener('input', u); }
const area = (id, v, alt = 110, mais = '') => `<textarea id="${id}" style="min-height:${alt}px;font-family:inherit;font-size:16px"${mais}>${esc(v)}</textarea>`;
const listaTemas = () => `<datalist id="tl">${S.temas().map(S.path).sort((a, b) => a.localeCompare(b, 'pt')).map(p => `<option value="${esc(p)}">`).join('')}</datalist>`;

export function texto(titulo, valor, salvar) {
  abrir(`<form id="sf"><label>${titulo}${area('sm', valor, 140)}</label>${fx('sm')}<div id="sp" class="pv pre" style="margin-top:10px"></div><div class="bar end">${BF}<button class="pri">Salvar</button></div></form>`);
  previa('sm', 'sp'); $('#sf').onsubmit = tentar(async () => { await salvar($('#sm').value.trim()); fim('Salvo.'); });
}
export function perguntar(titulo, campos, fn, ok = 'Salvar') {
  abrir(`<h2>${titulo}</h2><form id="af">${campos.map(([id, l, v, ph, req]) => `<label style="margin-top:10px">${l}<input id="${id}" autocomplete="off" value="${esc(v)}" placeholder="${esc(ph || '')}"${id === 'ap' ? ' list="tl"' : ''}${req ? ' required' : ''}></label>`).join('')}${listaTemas()}<div class="bar end">${BF}<button class="pri">${ok}</button></div></form>`);
  $('#af').onsubmit = tentar(async () => { const m = await fn(k => $('#' + k).value.trim()); if (m !== false) fim(m); });
}
export function confirmar(titulo, txt, ok, fn, perigo) {
  abrir(`<h2>${titulo}</h2><p>${txt}</p><div class="bar end">${BF}<button id="ok" class="${perigo ? 'dan' : 'pri'}">${ok}</button></div>`);
  $('#ok').onclick = tentar(async () => { const m = await fn(); fim(m); });
}
function marcar(titulo, itens, on, fn, extra) {
  abrir(`<h2>${titulo}</h2><form id="mf"><fieldset style="max-height:52vh;overflow:auto"><legend>Marque quantos quiser</legend>${itens.map(([k, n]) => `<label><input type="checkbox" name="pk" value="${k}"${on.includes(k) ? ' checked' : ''}><span>${n}</span></label>`).join('') || '<p class="s" style="padding:8px 0">Nada para marcar ainda.</p>'}</fieldset>${extra ? '<label style="margin-top:12px">Criar outro tema ou subtema<input id="px2" autocomplete="off" placeholder="MEH-PPV / Filme"></label>' : ''}<div class="bar end">${BF}<button class="pri">Salvar</button></div></form>`);
  $('#mf').onsubmit = tentar(async () => { await fn([...dlg.querySelectorAll('[name=pk]:checked')].map(x => x.value), extra ? $('#px2').value.trim() : ''); fim('Salvo.'); });
}

// ---------- artigos ----------
export function novoArt(temaId) {
  const t = temaId && S.get(temaId);
  abrir(`<h2>Adicionar artigo</h2><form id="nf"><label style="margin-top:10px">DOI, endereço ou título<input id="nd" required autocomplete="off" placeholder="10.1021/…"></label><label style="margin-top:10px">Tema, com subtema se quiser<input id="nt" list="tl" autocomplete="off" placeholder="MEH-PPV / Filme" value="${t ? esc(S.path(t)) : ''}"></label>${listaTemas()}<div id="nr" aria-live="polite"></div><div class="bar end">${BF}<button class="pri" id="nb">Buscar e adicionar</button></div></form>`);
  const R = $('#nr'), B = $('#nb'), por = async o => {
    const old = S.acharArt({ doi: o.art.doi, t: o.art.doi ? '' : o.art.t });
    const a = old || await S.novoArt(o.art); if (!old) await OA.guardarResumo(a.id, o.oa);
    if ($('#nt').value.trim()) await S.porNoTema(a.id, await S.garantirTema($('#nt').value));
    fechar(true); nav.ir('art/' + a.id); say(old ? 'Este artigo já estava na biblioteca.' : 'Artigo adicionado.');
  };
  const ocup = (on, t) => { B.disabled = on; B.textContent = on ? t : 'Buscar e adicionar'; };
  const doi = async d => { const r = await OA.porDoi(d); if (!r) throw new Error('não achei este DOI. Confira se está completo.'); await por(r); };
  const manual = (msg, tit, d) => { R.innerHTML = `<p style="margin-top:14px">${esc(msg)}</p><button type="button" class="lk" id="nm" style="margin-top:6px">${d ? 'Adicionar só com o DOI e completar depois' : 'Adicionar só com este título'}</button>`; $('#nm').onclick = () => por({ art: d ? { t: 'DOI ' + d, doi: d, au: [] } : { t: tit, au: [] } }); };
  $('#nf').onsubmit = async e => {
    e.preventDefault(); const v = $('#nd').value.trim(), d = cleanDoi(v); if (!v || B.disabled) return;
    ocup(true, 'Buscando…'); R.innerHTML = '';
    try {
      if (d) { const j = S.artPorDoi(d); if (j) await por({ art: j }); else await doi(d); }
      else {
        const L = await OA.buscarTitulo(v);
        if (!L.length) manual('Não achei nenhum artigo com esse título.', v);
        else {
          R.innerHTML = `<p class="s" style="margin-top:14px">Qual destes é o artigo?</p>${L.map((x, i) => `<button type="button" class="cand" data-i="${i}"><b>${rt(x.t)}</b><span class="s">${esc([S.autoresCurto(x), x.j, x.y].filter(Boolean).join(', '))}</span></button>`).join('')}<button type="button" class="lk" id="nm" style="margin-top:12px">Nenhum destes: adicionar só com o título que digitei</button>`;
          R.querySelectorAll('.cand').forEach(b => { b.onclick = async () => { R.querySelectorAll('button').forEach(x => { x.disabled = true; }); try { await doi(L[b.dataset.i].doi); } catch (x) { await por({ art: L[b.dataset.i] }); } }; });
          $('#nm').onclick = () => por({ art: { t: v, au: [] } });
        }
      }
    } catch (x) { if (dlg.open) manual('Não consegui buscar: ' + x.message, v, d); }
    if (dlg.open && $('#nb')) ocup(false);
  };
}
export function editArt(id) {
  const a = S.get(id), c = (k, l, v, ph = '') => `<label>${l}<input id="${k}" autocomplete="off" value="${esc(v)}" placeholder="${esc(ph)}"></label>`;
  abrir(`<h2>Dados do artigo</h2><form id="ef"><label style="margin-top:10px">Título${area('xt', a.t, 70, ' required')}</label><label style="margin-top:10px">Autores, um por linha: Sobrenome, Nome${area('xa', (a.au || []).map(x => typeof x === 'string' ? x : [x.f, x.g].filter(Boolean).join(', ')).join('\n'), 110)}</label><div class="f4">${c('xj', 'Revista', a.j)}${c('xy', 'Ano', a.y)}${c('xv', 'Volume', a.vol)}${c('xn', 'Número', a.num)}${c('xp', 'Páginas ou código', a.pp)}${c('xd', 'DOI', a.doi, '10.1021/…')}</div><div class="bar" style="margin-top:14px"><button type="button" id="xb">Buscar tudo pelo DOI</button></div><div class="bar end">${BF}<button class="pri">Salvar</button></div></form>`);
  $('#xb').onclick = async () => {
    const d = cleanDoi($('#xd').value); if (!d) { say('Escreva o DOI primeiro.'); return; }
    const b = $('#xb'); b.disabled = true;
    try { const r = await OA.porDoi(d); if (!r) throw new Error('não achei este DOI.'); const x = r.art; $('#xt').value = x.t; $('#xa').value = x.au.map(p => [p.f, p.g].filter(Boolean).join(', ')).join('\n'); $('#xj').value = x.j || ''; $('#xy').value = x.y || ''; $('#xv').value = x.vol || ''; $('#xn').value = x.num || ''; $('#xp').value = x.pp || ''; dlg.oninput(); say('Preenchido. Confira e salve.'); }
    catch (x) { say('Não consegui buscar: ' + x.message); }
    if ($('#xb')) b.disabled = false;
  };
  $('#ef').onsubmit = tentar(async () => {
    const doi = cleanDoi($('#xd').value), g = k => $('#' + k).value.trim();
    if (!g('xt')) return; if (g('xd') && !doi) { say('Este DOI não parece completo. Ele começa com 10.'); return; }
    const n = { t: g('xt').replace(/\s+/g, ' '), au: g('xa').split('\n').map(l => l.trim()).filter(Boolean).map(l => { const [f, ...r] = l.split(','); return { f: f.trim(), g: r.join(',').trim() }; }), j: g('xj'), y: Number(g('xy')) || g('xy'), vol: g('xv'), num: g('xn'), pp: g('xp'), doi: doi || undefined };
    await S.patch(id, n);
    const outro = doi && S.arts().find(x => x.doi === doi && x.id !== id);
    if (outro) { confirmar('Este artigo já está na biblioteca', `Há outra página com o mesmo DOI: “${rt(outro.t)}”. Juntar as duas passa notas, dados, gráficos e temas para uma só.`, 'Juntar as duas', async () => { await S.juntarArts(outro.id, id); nav.ir('art/' + outro.id); return 'As duas páginas viraram uma.'; }); return; }
    fim('Dados salvos.');
  });
}
export const escolherTemas = id => marcar('Temas deste artigo', S.temas().map(t => [t.id, S.path(t)]).sort((a, b) => a[1].localeCompare(b[1], 'pt')).map(([k, n]) => [k, esc(n)]), S.temasDe(id).map(t => t.id), async (v, x) => { if (x) v.push(await S.garantirTema(x)); await S.patch(id, { temas: [...new Set(v)] }); }, true);
export const escolherArts = t => marcar('Artigos deste tema', S.arts().sort((a, b) => a.t.localeCompare(b.t, 'pt')).map(a => [a.id, rt(a.t)]), S.arts().filter(a => (a.temas || []).includes(t)).map(a => a.id), v => S.saveMany(S.arts().map(a => { const L = (a.temas || []).filter(x => x !== t); return { ...a, temas: v.includes(a.id) ? ((a.temas || []).includes(t) ? a.temas : [...L, t]) : L }; })));
export function mover(a, de, para) {
  const f = S.get(de);
  abrir(`<h2>Mover ou indexar</h2><p>${rt(S.get(a).t)}</p><p class="s">Hoje está em: ${esc(S.path(f))}</p><label style="margin-top:12px">Para qual tema<input id="mt" list="tl" autocomplete="off" placeholder="Agregação / Filme" value="${esc(para || '')}"></label>${listaTemas()}<div class="pick2"><button id="m1"><b>Levar para lá</b><span class="s">Sai de ${esc(S.path(f))}.</span></button><button id="m2"><b>Só indexar lá</b><span class="s">Aparece nos dois temas. É o mesmo artigo, sem cópia.</span></button></div><div class="bar end">${BF}</div>`);
  const go = sai => tentar(async () => {
    const v = $('#mt').value.trim(); if (!v.replace(/[\s/]/g, '')) { $('#mt').focus(); return; }
    const id = await S.garantirTema(v), L = (S.get(a).temas || []).filter(x => x !== id && !(sai && x === de));
    await S.patch(a, { temas: [...L, id] }); fim((sai ? 'Levado para ' : 'Indexado em ') + S.path(S.get(id)) + '.');
  });
  $('#m1').onclick = go(true); $('#m2').onclick = go(false);
}
export function lugar(id) {
  const t = S.get(id);
  perguntar('Mudar nome ou lugar', [['ap', 'Caminho do tema', S.path(t), 'MEH-PPV / Filme', 1]], async g => {
    const P = g('ap').split('/').map(x => x.trim().replace(/\s+/g, ' ')).filter(Boolean); if (!P.length) return false;
    const nome = P.pop(); let up = '', q = null;
    for (const n of P) { q = S.kids(up).find(x => norm(x.t) === norm(n)); if (!q) break; up = q.id; }   // só procura: criar vem depois
    if (up && S.fam(t).some(x => x.id === up)) { say('Um tema não pode ficar dentro dele mesmo.'); return false; }
    const pai = P.length ? await S.garantirTema(P.join('/')) : '';
    if (S.kids(pai).some(x => x.id !== id && norm(x.t) === norm(nome))) { say('Já existe um tema com esse nome nesse lugar.'); return false; }
    await S.patch(id, { t: nome, pai: pai || undefined }); return 'Agora em ' + S.path(S.get(id)) + '.';
  });
}
export function espiar(o) {
  const x = S.get(o), N = V.view === 'art' ? S.compartilham(V.id, o) : [];
  abrir(`<div class="peek"><h2>${rt(x.t)}</h2><small>${esc(S.autores(x))}. ${esc([x.j, x.y].filter(Boolean).join(', '))}</small><p>${rt(x.abs) || 'Este artigo está sem abstract.'}</p>${N.length ? `<h3>Notas que os dois compartilham</h3>${N.map(n => `<button class="note" data-a="nota" data-v="${n.id}"><span class="rel">${esc(n.rel || 'Ligação')}</span><h3>${esc(n.t)}</h3><p>${pvw(n.md)}</p></button>`).join('')}` : ''}<div class="bar end"><button data-a="fechar">Fechar</button><button class="pri" data-a="art" data-v="${o}">Abrir a página dele</button></div></div>`);
}

// ---------- editor (notas, rascunho do tema, explicação da técnica) ----------
const CMD = '\\dadochave';
const tok = d => `[${(val2(d) || d.q || 'dado').replace(/[\[\]]/g, '')}](dado:${d.id})`, val2 = d => [d.v, d.u].filter(Boolean).join(' ');
const cell = x => String(x ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
export const mdTabela = D => '| Grandeza | Valor e fonte | Condição |\n|---|---|---|\n' + D.map(x => '| ' + [x.g || 'A completar', tok(x), x.c].map(cell).join(' | ') + ' |').join('\n');
const guardarRasc = debounce(() => { if (rascunho && dlg.open) db.setKv('rascunho', rascunho); }, 700);
// n: { id?, tipo: 'nota'|'tema'|'tec', arts, t, md, rel, fig }
export function editor(n, sujoJa) {
  const nota = n.tipo === 'nota', um = nota && n.arts.length === 1, liga = nota && n.arts.length > 1, T1 = um ? S.temasDe(n.arts[0]) : [];
  const old = n.id && S.get(n.id), F = S.figs().filter(f => n.arts.includes(f.art)), Q = S.trechos().filter(q => n.arts.includes(q.art));
  abrir(`<label>${n.tipo === 'tec' ? 'Nome da técnica' : n.tipo === 'tema' ? 'Nome do tema' : 'Título da nota'}<input id="et" autocomplete="off" value="${esc(n.t)}"></label>${um ? `<div class="f4"><label>Tema do artigo, com subtema se quiser<input id="etm" list="tl" autocomplete="off" placeholder="MEH-PPV / Filme" value="${esc(n.temaTxt ?? (T1[0] ? S.path(T1[0]) : ''))}"></label><label>Número do gráfico, se a nota for sobre um<input id="enf" autocomplete="off" value="${esc(n.fig || '')}"></label></div>${T1.length > 1 ? `<p class="s">Também está em: ${esc(T1.slice(1).map(S.path).join('; '))}</p>` : ''}${listaTemas()}` : ''}${old?.voz ? audio(old) : ''}${old?.q ? `<blockquote class="qt" style="margin:12px 0 0">“${rt(old.q)}”</blockquote>` : ''}${liga ? `<fieldset style="max-height:26vh;overflow:auto"><legend>Artigos ligados por esta nota (dois ou mais)</legend>${S.arts().sort((a, b) => n.arts.includes(b.id) - n.arts.includes(a.id) || a.t.localeCompare(b.t, 'pt')).map(a => { const on = n.arts.includes(a.id); return `<label><input type="checkbox" name="ea" value="${a.id}"${on ? ' checked' : ''}${on && n.arts.length < 3 ? ' disabled' : ''}><span>${rt(a.t)}</span></label>`; }).join('')}</fieldset><label style="margin-top:10px">Relação<select id="erel">${RELS.map(r => `<option${r === n.rel ? ' selected' : ''}>${r}</option>`).join('')}</select></label>` : ''}
<div class="ed"><label>Markdown. Digite \\dadochave para inserir um dado<textarea id="em">${esc(n.md)}</textarea></label><div><label>Como fica</label><div class="pv" id="pv"></div></div></div>
<div class="bar"><button id="kb">Dado-chave</button>${fx('em').replace('class="fx"', 'class="fx" style="margin:0"')}<select id="ins" aria-label="Inserir gráfico ou trecho"><option value="">Inserir gráfico ou trecho…</option>${F.map(f => `<option value="${f.id}">${esc(f.n + ': ' + String(f.cap || '').slice(0, 70))}</option>`).join('')}${Q.map(q => `<option value="${q.id}">“${esc(q.x.slice(0, 60))}…”</option>`).join('')}</select></div>
<div class="bar end">${n.id ? `<button data-a="hist" data-v="${n.id}">Histórico</button>${nota ? `<button data-a="baixarMd" data-v="${n.id}">Baixar .md</button><button data-a="apagar" data-v="${n.id}" class="dan">Apagar</button>` : ''}` : ''}${BF}<button class="pri" id="es">Salvar</button></div>`);
  sujo = !!sujoJa;
  const ler = () => ({ ...n, t: $('#et').value, md: $('#em').value, rel: $('#erel')?.value, fig: $('#enf') ? S.nkey($('#enf').value).toUpperCase() : n.fig, temaTxt: $('#etm')?.value });
  const pv = () => { $('#pv').innerHTML = md($('#em').value, true) || '<p class="s">A prévia aparece aqui.</p>'; }, pvD = debounce(() => { if ($('#pv')) pv(); }, 120); pv();
  dlg.oninput = e => {
    if (e.target.id === 'ins') return; sujo = true;
    if (e.target.name === 'ea') { const v = e.target.value, on = e.target.checked, y = dlg.scrollTop, d = ler(); editor({ ...d, arts: on ? [...n.arts, v] : n.arts.filter(x => x !== v) }, true); dlg.scrollTop = y; return; }
    rascunho = ler(); guardarRasc();
    if (e.target.id === 'em') { pvD(); if (!/^delete/.test(e.inputType || '') && e.target.value.slice(0, e.target.selectionStart).endsWith(CMD)) chaves(n.arts); }
  };
  $('#kb').onclick = () => chaves(n.arts);
  $('#ins').onchange = e => {
    const r = S.get(e.target.value), em = $('#em'); e.target.value = ''; if (!r) return;
    em.setRangeText(r.k === 'fig' ? `\n\n![${r.n}](fig:${r.id})\n\n` : `\n\n> ${r.x}${r.p ? ` (p. ${r.p})` : ''}\n\n`, em.selectionStart, em.selectionEnd, 'end'); em.dispatchEvent(new Event('input', { bubbles: true })); em.focus();
  };
  $('#es').onclick = tentar(async () => {
    const d = ler();
    if (!nota) {
      const o = S.get(n.id), nm = d.t.replace(/\//g, '-').trim(), rep = (n.tipo === 'tec' ? S.tecs() : S.kids(o.pai || '')).some(x => x.id !== n.id && norm(x.t) === norm(nm));
      await S.patch(n.id, { md: d.md, t: nm && !rep ? nm : o.t }); fim(rep ? 'Texto salvo. O nome não mudou, porque já existe outro igual.' : 'Salvo.'); return;
    }
    const r = await S.save({ ...(old || { id: uid('n'), criada: Date.now() }), k: 'nota', arts: n.arts, t: d.t.trim() || 'Sem título', md: d.md, rel: liga ? d.rel || RELS[0] : undefined, fig: um ? d.fig || undefined : undefined });
    await S.puxar(r); const a = n.arts[0], tv = (d.temaTxt || '').trim(), dif = um && tv && !T1.some(t => norm(S.path(t)) === norm(tv));
    if (dif && !T1.length) await S.porNoTema(a, await S.garantirTema(tv));
    const g = S.figDaNota(r); fim(liga ? `Salva. A nota aparece nos ${n.arts.length} artigos.` : g ? `Nota salva junto de ${g.n}.` : 'Nota salva.');
    if (dif && T1.length) mover(a, T1[0].id, tv);
  });
}
export const abrirNota = id => { const n = S.notas().find(x => x.id === id); if (n) editor({ tipo: 'nota', ...n }); };
export const recuperar = async () => { const r = await db.kv('rascunho', null); if (!r) return; await db.setKv('rascunho', null); if (r.id && !S.vivo(r.id)) return; r.arts = (r.arts || []).filter(S.vivo); if (r.tipo === 'nota' && !r.arts.length) return; editor(r, true); rascunho = r; await db.setKv('rascunho', r); say('Este texto não tinha sido salvo da última vez.', 6000); };

// ---------- dados-chave ----------
const stem = t => norm(t).split(/[^a-z0-9]+/).filter(x => x.length > 3).map(x => x.slice(0, 6));
export function chaves(scope) {
  const em = $('#em'), at = em.selectionStart, cmd = em.value.slice(0, at).endsWith(CMD), st = cmd ? at - CMD.length : at, A = em.value.slice(0, st), B = em.value.slice(at), par = stem(A.slice(A.lastIndexOf('\n\n') + 1) + ' ' + B.split('\n\n')[0]);
  const D = S.dados().filter(d => scope.includes(d.art)), fit = d => { const g = stem(d.g); return g.length > 0 && g.filter(x => par.includes(x)).length * 2 > g.length; }, H = D.filter(fit);
  const row = (d, src) => `<label class="o" data-s="${esc(norm([d.g, d.v, d.u, d.c, d.q, S.get(d.art).t].join(' ')))}"><input type="checkbox" value="${d.id}"><span><b>${rt(d.g) || 'A completar'}${d.v ? ': ' + val(d) : ''}</b><small>${esc([d.c, src ? S.cita(d) : d.p && 'p. ' + d.p].filter(Boolean).join(', '))}</small>${d.q ? `<span class="qt">“${rt(d.q)}”</span>` : ''}</span></label>`;
  pop.innerHTML = `<h2>Dados-chave</h2><input id="kf" type="search" aria-label="Filtrar dados-chave" placeholder="Filtrar por grandeza, valor ou condição"><div class="opts">${H.length ? `<section><h3>Combinam com este parágrafo</h3>${H.map(d => row(d, 1)).join('')}</section>` : ''}${scope.map(a => [a, D.filter(d => d.art === a && !H.includes(d))]).filter(x => x[1].length).map(([a, L]) => `<section><h3>${rt(S.get(a).t)}</h3>${L.map(d => row(d)).join('')}</section>`).join('') || (H.length ? '' : '<p class="s" style="padding:14px 0">Nenhum dado-chave nestes artigos ainda.</p>')}</div><div class="bar end"><button id="kc">Cancelar</button><button id="kt">Inserir como tabela</button><button class="pri" id="kg">Inserir no texto</button></div>`;
  const sel = () => [...pop.querySelectorAll('.o input:checked')].map(x => S.get(x.value)), upd = () => { $('#kt').disabled = $('#kg').disabled = !sel().length; }; upd();
  pop.oninput = e => { if (e.target.id === 'kf') { const w = norm(e.target.value).split(/\s+/); pop.querySelectorAll('.o').forEach(o => { o.hidden = !w.every(x => o.dataset.s.includes(x)); }); pop.querySelectorAll('.opts section').forEach(x => { x.hidden = !x.querySelector('.o:not([hidden])'); }); } else upd(); };
  const por = t => { pop.close(); em.focus(); em.setRangeText(t, st, at, 'end'); em.dispatchEvent(new Event('input', { bubbles: true })); };
  $('#kc').onclick = () => { pop.close(); em.focus(); };
  $('#kg').onclick = () => { const L = sel().map(tok); por((A && !/[\s(]$/.test(A) ? ' ' : '') + (L.length > 1 ? L.slice(0, -1).join(', ') + ' e ' + L.at(-1) : L[0])); };
  $('#kt').onclick = () => por('\n\n' + mdTabela(sel()) + '\n\n'); pop.showModal();
}
export function dado(id) {
  const noTema = V.view === 'tema' && !id, L = noTema ? S.artsDoTema(S.get(V.id)) : [], d = S.get(id) || { art: noTema ? L[0] : V.id, g: '', v: '', u: '', c: '', p: '' };
  const op = k => [...new Set(S.dados().map(x => x[k]).filter(Boolean))].map(x => `<option value="${esc(x)}">`).join('');
  abrir(`<h2>${id ? 'Dado-chave' : 'Novo dado'}</h2>${id && !d.g ? '<p class="s">O app leu o número e a unidade no trecho. Confira e complete.</p>' : ''}<form id="df">${d.q ? `<blockquote style="margin:10px 0 0">“${rt(d.q)}”</blockquote>${d.src ? `<button type="button" class="lk" data-a="leitor" data-v="${d.id}">Ver no Leitor</button>` : ''}` : ''}${noTema ? `<label>Artigo<select id="da">${L.map(k => `<option value="${k}">${esc(S.get(k).t)}</option>`).join('')}</select></label>` : ''}<div class="f4"><label>Grandeza<input id="dg" list="lg" required value="${esc(d.g)}" autocomplete="off"></label><label>Valor<input id="dv" required value="${esc(d.v)}" placeholder="500 ± 2" autocomplete="off"></label><label>Unidade<input id="du" list="lu" value="${esc(d.u)}" autocomplete="off"></label><label>Condição<input id="dc" list="lc" value="${esc(d.c)}" placeholder="Filme, solução, temperatura" autocomplete="off"></label><label>Página<input id="dp" inputmode="numeric" value="${esc(d.p)}" autocomplete="off"></label></div><datalist id="lg">${op('g')}</datalist><datalist id="lu">${op('u')}</datalist><datalist id="lc">${op('c')}</datalist><p class="s" style="margin-top:12px">Use o mesmo nome de grandeza em todos os artigos. É ele que junta os valores na tabela do tema.</p><div class="bar end">${id ? `<button type="button" data-a="hist" data-v="${id}">Histórico</button><button type="button" class="dan" data-a="apagar" data-v="${id}">Apagar</button>` : ''}${BF}<button class="pri">Salvar</button></div></form>`);
  $('#df').onsubmit = tentar(async () => { const o = {}; for (const k of 'gvucp') o[k] = $('#d' + k).value.trim(); if (!o.g || !o.v) return; await S.save({ ...(id ? d : { id: uid('d'), k: 'dado', art: noTema ? $('#da').value : V.id }), ...o }); fim('Dado salvo.'); });
}

// ---------- trechos ----------
export function trecho(id) {
  const q = S.get(id) || { x: '', p: '', note: '', tags: [] };
  abrir(`<h2>${id ? 'Trecho' : 'Novo trecho'}</h2><form id="tf"><label style="margin-top:10px">Trecho${area('qx', q.x, 110, ' required')}</label>${fx('qx')}<label style="margin-top:10px">Minha nota${area('qn', q.note || '', 80)}</label><div class="f4"><span hidden></span><label>Página<input id="qp" inputmode="numeric" value="${esc(q.p)}" autocomplete="off"></label><label>Etiquetas, separadas por vírgula<input id="qt" value="${esc((q.tags || []).join(', '))}" autocomplete="off"></label></div><div id="qv" class="pv pre" style="margin-top:10px"></div><div class="bar end">${id ? `<button type="button" data-a="hist" data-v="${id}">Histórico</button><button type="button" class="dan" data-a="apagar" data-v="${id}">Apagar</button>` : ''}${BF}<button class="pri">Salvar</button></div></form>`);
  previa('qx', 'qv');
  $('#tf').onsubmit = tentar(async () => { const x = $('#qx').value.trim(); if (!x) return; await S.save({ ...(id ? q : { id: uid('q'), k: 'trecho', art: V.id }), x, note: $('#qn').value.trim(), p: $('#qp').value.trim(), tags: etiq('#qt') }); fim('Trecho salvo.'); });
}
const etiq = s => $(s).value.split(',').map(t => t.trim()).filter(Boolean);

// ---------- técnicas ----------
export const editTec = id => { const t = S.get(id); editor({ tipo: 'tec', id, arts: S.usosDe(id).map(u => u.art), t: t.t, md: t.md || '' }); };
export function verTec(id) {
  const t = S.get(id); if (!t.md) { editTec(id); return; }
  abrir(`<div class="peek"><h2>${esc(t.t)}</h2><div class="draft">${md(t.md, true)}</div><div class="bar end"><button data-a="fechar">Fechar</button><button data-a="tec" data-v="${id}">Abrir a página da técnica</button><button class="pri" data-a="edTec" data-v="${id}">Editar</button></div></div>`);
}
export function usoTec(id, figId) {
  const f = figId && S.get(figId), t = id && S.vivo(id) && S.get(id), a = V.id, usoDe = x => (S.get(a).uso || []).find(u => u.t === x), u = (t && usoDe(t.id)) || { c: '', p: '' };
  abrir(`<h2>${f ? 'Técnica usada em ' + esc(f.n) : t ? esc(t.t) + ' neste artigo' : 'Adicionar técnica'}</h2><form id="tf"><div class="f4"><label>Técnica<input id="tn" list="tx" required autocomplete="off" placeholder="UV-vis" value="${esc(t ? t.t : '')}"${t && !f ? ' readonly' : ''}></label><label>Como foi usada neste artigo<input id="tc" autocomplete="off" placeholder="Filme sobre quartzo" value="${esc(u.c)}"></label><label>Página<input id="tp" inputmode="numeric" autocomplete="off" value="${esc(u.p || f?.p || '')}"></label></div><datalist id="tx">${S.tecs().map(x => `<option value="${esc(x.t)}">`).join('')}</datalist><p class="s" style="margin-top:12px">Se a técnica ainda não existir, ela é criada, e você escreve a explicação depois.</p><div class="bar end">${t ? `<button type="button" id="tr">${f ? 'Tirar do gráfico' : 'Tirar do artigo'}</button>` : ''}${BF}<button class="pri">Salvar</button></div></form>`);
  $('#tn').addEventListener('input', () => { const x = S.tecs().find(x => norm(x.t) === norm($('#tn').value.trim())), v = x && usoDe(x.id); if (v) { $('#tc').value = v.c || ''; $('#tp').value = v.p || ''; } });
  $('#tf').onsubmit = tentar(async () => {
    if (!$('#tn').value.trim()) return; const x = await S.garantirTec($('#tn').value), L = (S.get(a).uso || []).filter(v => v.t !== x.id);
    await S.patch(a, { uso: [...L, { t: x.id, c: $('#tc').value.trim(), p: $('#tp').value.trim() }] }); if (f) await S.patch(figId, { tec: x.id });
    fim(x.md ? 'Técnica salva.' : 'Técnica salva. Falta escrever a explicação.');
  });
  if (t) $('#tr').onclick = tentar(async () => {
    if (f) await S.patch(figId, { tec: undefined });
    else await S.saveMany([{ ...S.get(a), uso: (S.get(a).uso || []).filter(v => v.t !== id) }, ...S.figsDe(a).filter(g => g.tec === id).map(g => ({ ...g, tec: undefined }))]);
    fim(f ? 'Técnica tirada do gráfico.' : 'Técnica tirada do artigo. A explicação continua guardada.');
  });
}

// ---------- post-it ----------
const lugares = () => V.view === 'art' ? [['topo', 'Topo da página'], ['abs', 'Abstract'], ['notas', 'Minhas notas'], ['dados', 'Dados-chave'], ['tecnicas', 'Técnicas'], ['graficos', 'Gráficos'], ['trechos', 'Trechos'], ...S.figsDe(V.id).filter(f => !f.auto).map(f => ['f:' + f.id, f.n])] : V.view === 'tema' ? [['topo', 'Topo da página'], ['dtema', 'Dados-chave lado a lado'], ['rasc', 'Rascunho da revisão'], ['graficos', 'Gráficos']] : [['topo', 'Topo da página'], ['oque', 'O que é']];
export function postit(id) {
  const p = S.get(id) || { x: '', on: 'topo' };
  abrir(`<h2>${id ? 'Editar post-it' : 'Novo post-it'}</h2><form id="pf"><label style="margin-top:12px">O que você quer destacar<textarea id="pxx" required style="min-height:110px;font-family:inherit;font-size:16px;background:var(--mine);color:var(--mineink)">${esc(p.x)}</textarea></label>${fx('pxx')}<div id="pvv" class="pv pre" style="margin-top:10px"></div><label style="margin-top:12px">Colar em<select id="pon">${lugares().map(([v, n]) => `<option value="${v}"${v === p.on ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select></label><div class="bar end">${id ? `<button type="button" class="dan" data-a="apagar" data-v="${id}">Apagar</button>` : ''}${BF}<button class="pri">Salvar</button></div></form>`);
  previa('pxx', 'pvv');
  $('#pf').onsubmit = tentar(async () => { const x = $('#pxx').value.trim(), on = $('#pon').value; if (!x) return; const r = await S.save({ ...(id ? p : { id: uid('p'), k: 'post', em: aqui() }), on, x }); if (on.startsWith('f:')) V.ft = 'meus'; fim('Post-it colado.'); $(`[data-a=pit][data-v="${r.id}"]`)?.scrollIntoView({ block: 'center' }); });
  $('#pxx').focus();
}

// ---------- nota de áudio ----------
export function gravar(art) {
  let mr = null, st = null, pedacos = [], t0 = 0, dur = 0, iv = 0, blob = null;
  const solta = () => { clearInterval(iv); st?.getTracks().forEach(t => t.stop()); st = null; };
  abrir(`<h2>Nota de áudio</h2><form id="gf"><div class="rec"><button type="button" class="pri" id="gb">Gravar</button><output id="gt">0:00</output></div><audio id="ga" controls hidden></audio><p class="s" id="gm"></p><label>Título<input id="gi" autocomplete="off" placeholder="Nota de áudio"></label><label style="margin-top:10px">Texto, se quiser. É por ele que a busca acha o áudio${area('gx', '', 90)}</label>${fx('gx')}<div id="gv" class="pv pre" style="margin-top:10px"></div><label style="margin-top:12px">Número do gráfico, se for sobre um<input id="gn" autocomplete="off" style="display:block;max-width:120px"></label><div class="bar end">${BF}<button class="pri" id="gs" disabled>Salvar</button></div></form>`, { fechar: () => { if (mr?.state === 'recording') { mr.onstop = null; mr.stop(); } solta(); } });
  previa('gx', 'gv');
  $('#gb').onclick = async () => {
    const b = $('#gb');
    if (mr?.state === 'recording') { b.disabled = true; mr.stop(); return; }
    try {
      b.disabled = true;
      if (!navigator.mediaDevices || !window.MediaRecorder) throw new Error('este navegador não grava áudio aqui');
      st = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      if (!$('#gb')) { solta(); return; }
      const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find(m => MediaRecorder.isTypeSupported(m)) || '';
      mr = new MediaRecorder(st, mime ? { mimeType: mime } : undefined); pedacos = [];
      mr.ondataavailable = e => { if (e.data.size) pedacos.push(e.data); };
      mr.onstop = () => { dur = Math.max(0.5, (Date.now() - t0) / 1000); solta(); blob = new Blob(pedacos, { type: mr.mimeType || 'audio/webm' }); const a = $('#ga'); if (!a) return; a.src = URL.createObjectURL(blob); a.hidden = false; $('#gt').textContent = tempo(dur); b.textContent = 'Gravar de novo'; b.disabled = false; $('#gs').disabled = false; };
      mr.start(1000); t0 = Date.now(); sujo = true; $('#ga').hidden = true; $('#gs').disabled = true; $('#gm').textContent = 'Gravando. Toque em Parar quando terminar.'; b.textContent = 'Parar'; b.disabled = false;
      iv = setInterval(() => { const o = $('#gt'); if (o) o.textContent = tempo((Date.now() - t0) / 1000); }, 250);
    } catch (e) { solta(); if ($('#gm')) { $('#gm').textContent = 'Não consegui usar o microfone: ' + (e.name === 'NotAllowedError' ? 'a permissão foi negada. Libere o microfone para o Paperleaf nas configurações do ' + (isAndroidApp ? 'Android' : 'navegador') + '.' : e.message); b.disabled = false; } }
  };
  $('#gf').onsubmit = tentar(async () => {
    if (!blob) return; const b = await S.putBlob(blob);
    const n = await S.save({ id: uid('n'), k: 'nota', criada: Date.now(), arts: [art], t: $('#gi').value.trim() || 'Nota de áudio', md: $('#gx').value.trim(), voz: { b, dur, type: blob.type }, fig: S.nkey($('#gn').value).toUpperCase() || undefined });
    await S.puxar(n); const g = S.figDaNota(n); if (g) V.ft = 'meus'; fim(g ? `Áudio ligado a ${g.n}.` : 'Áudio nas notas do artigo.'); document.getElementById(g ? 'fig-' + g.id : 'notas')?.scrollIntoView();
  });
}

// ---------- gráficos ----------
export function editFig(id) {
  const f = S.get(id);
  abrir(`<h2>Legenda de ${esc(f.n)}</h2><form id="lf"><div class="crop"><figure>${desenho(f)}</figure><div><label>Número ou nome<input id="ln" required autocomplete="off" value="${esc(f.n)}"></label><label>Página<input id="lp" inputmode="numeric" autocomplete="off" value="${esc(f.p)}"></label><label>Etiquetas, separadas por vírgula<input id="lt" autocomplete="off" value="${esc((f.tags || []).join(', '))}"></label></div></div><label style="margin-top:10px">Legenda${area('lc', f.cap, 120)}</label>${fx('lc')}<div id="lv" class="pv pre" style="margin-top:10px"></div><div class="bar end"><button type="button" data-a="hist" data-v="${id}">Histórico</button>${BF}<button class="pri">Salvar</button></div></form>`);
  previa('lc', 'lv');
  $('#lf').onsubmit = tentar(async () => { await S.patch(id, { n: $('#ln').value.trim() || f.n, p: $('#lp').value.trim(), cap: $('#lc').value.trim(), tags: etiq('#lt') }); fim('Legenda salva.'); });
}
export function comparar(id) {
  const X = S.get(id), P = S.figs().filter(f => !f.auto || f.id === id), Y = P.find(f => f.art !== X.art) || P.find(f => f.id !== id) || X;
  const um = (k, f) => `<div><label>${k === 'c1' ? 'Primeiro gráfico' : 'Segundo gráfico'}<select id="${k}">${P.map(g => `<option value="${g.id}"${g.id === f.id ? ' selected' : ''}>${esc(g.n + ', ' + S.autoresCurto(S.get(g.art)) + ' ' + (S.get(g.art).y || '') + ': ' + S.get(g.art).t.slice(0, 60))}</option>`).join('')}</select></label><figure id="${k}f" style="margin-top:10px"></figure></div>`;
  abrir(`<h2>Comparar gráficos</h2><div class="ed">${um('c1', X)}${um('c2', Y)}</div><p class="s" id="same" hidden>Para ligar dois artigos, escolha gráficos de artigos diferentes.</p><div class="bar end"><button data-a="fechar">Fechar</button><button class="pri" id="cn">Escrever nota ligando os dois</button></div>`);
  const up = () => { for (const k of ['c1', 'c2']) { const f = S.get($('#' + k).value); $('#' + k + 'f').innerHTML = desenho(f) + `<figcaption>${rt(f.cap)}</figcaption>`; } const s = S.get($('#c1').value).art === S.get($('#c2').value).art; $('#same').hidden = !s; $('#cn').disabled = s; sujo = false; };
  up(); $('#c1').onchange = $('#c2').onchange = up; dlg.oninput = null;
  $('#cn').onclick = () => { const f = S.get($('#c1').value), g = S.get($('#c2').value); editor({ tipo: 'nota', arts: [f.art, g.art], rel: RELS[0], t: 'Comparação de ' + f.n + ' e ' + g.n, md: `![${f.n}](fig:${f.id})\n\n![${g.n}](fig:${g.id})\n\nO que muda entre os dois: ` }, true); };
}
export async function importarFigs(art, files) {
  if (!files) {
    abrir(`<h2>Importar figuras</h2><p>Escolha imagens (PNG, JPEG) ou o .zip que o Claude preparou.</p><div class="pick2"><button id="i1"><b>Escolher arquivos</b><span class="s">Uma ou várias imagens, ou um .zip.</span></button><button id="i2"><b>Copiar o pedido para o Claude</b><span class="s">Cole em uma conversa com o PDF anexado. Ele devolve o .zip pronto.</span></button></div><div class="bar end">${BF}</div>`);
    $('#i1').onclick = () => nav.escolher('image/*,.zip,application/zip', true, L => importarFigs(art, L));
    $('#i2').onclick = async () => say(await copyText(PEDIDO_CLAUDE) ? 'Pedido copiado. Cole na conversa com o Claude.' : 'Não consegui copiar.');
    return;
  }
  let F; try { F = await lerFiguras(files); } catch (e) { say('Não consegui ler: ' + e.message, 6000); return; }
  if (!F.length) { say('Não achei imagens nesse arquivo.'); return; }
  const U = F.map(f => URL.createObjectURL(f.blob));
  abrir(`<h2>${pl(F.length, 'figura', 'figuras')} para guardar</h2><form id="if"><div class="figs2">${F.map((f, i) => `<figure><img src="${U[i]}" alt="Figura ${i + 1}"><label style="display:flex;gap:10px;align-items:center;min-height:44px;font-size:16px"><input type="checkbox" checked data-on="${i}" style="width:20px;min-height:20px;height:20px;margin:0">Guardar esta</label><label>Número<input data-n="${i}" value="${esc(f.n)}"></label><label>Página<input data-p="${i}" inputmode="numeric" value="${esc(f.p)}"></label><label>Legenda<textarea data-c="${i}">${esc(f.cap)}</textarea></label></figure>`).join('')}</div><div class="bar end">${BF}<button class="pri">Guardar</button></div></form>`, { fechar: () => U.forEach(u => URL.revokeObjectURL(u)) });
  $('#if').onsubmit = tentar(async () => {
    const g = (k, i) => dlg.querySelector(`[data-${k}="${i}"]`), L = [];
    for (let i = 0; i < F.length; i++) if (g('on', i).checked) L.push({ id: uid('f'), k: 'fig', art, n: g('n', i).value.trim() || 'Figura', p: g('p', i).value.trim(), cap: g('c', i).value.trim(), tags: [], b: await S.putBlob(F[i].blob) });
    await S.saveMany(L); V.ft = 'meus'; fim(pl(L.length, 'figura guardada.', 'figuras guardadas.'));
  });
}
// Revisar corte: aqui dá para apertar as bordas da imagem. Para abrir mais o corte é preciso a página do PDF, que está no Leitor.
export async function revisar(id, abrirNoLeitor) {
  const f = S.get(id), src = await S.blobUrl(f.b0 || f.b); if (!src) { say('A imagem ainda não chegou neste aparelho.'); return; }
  const im = new Image(); im.src = src; try { await im.decode(); } catch (e) { say('Não consegui abrir a imagem.'); return; }
  const W = im.naturalWidth, H = im.naturalHeight, M = Math.max(12, W * .03); let b = f.b0 && f.corte ? { ...f.corte } : { x: 0, y: 0, w: W, h: H };
  abrir(`<h2>Revisar corte: ${esc(f.n)}</h2><p class="s">Puxe os quadradinhos para apertar as bordas.${f.src ? ' Se faltou um pedaço da figura, recorte de novo na página, pelo Leitor.' : ''}</p>${f.src ? '<div class="bar" style="margin-top:12px"><button id="cl">Recortar de novo na página, no Leitor</button></div>' : ''}<div class="crop"><div id="stage"><img src="${src}" alt="" draggable="false"><div id="sel" tabindex="0" role="group" aria-label="Área do corte. As setas movem; Shift com as setas muda o tamanho.">${[['nw', 0, 0], ['n', 50, 0], ['ne', 100, 0], ['e', 100, 50], ['se', 100, 100], ['s', 50, 100], ['sw', 0, 100], ['w', 0, 50]].map(([h, x, y]) => `<i data-h="${h}" style="left:${x}%;top:${y}%;cursor:${h}-resize"></i>`).join('')}</div></div><div><small>Como vai ficar</small><canvas id="cv" style="max-width:100%;max-height:300px;display:block;margin-top:6px;border:1px solid var(--line);border-radius:8px"></canvas><div class="bar end">${f.b0 ? '<button id="cr">Voltar à imagem inteira</button>' : ''}${BF}<button class="pri" id="cs">Salvar</button></div></div></div>`);
  const est = $('#stage'), cl = (v, m, x) => Math.max(m, Math.min(x, v));
  const place = () => { const e = $('#sel').style; e.left = b.x / W * 100 + '%'; e.top = b.y / H * 100 + '%'; e.width = b.w / W * 100 + '%'; e.height = b.h / H * 100 + '%'; };
  const pinta = () => { const c = $('#cv'); c.width = Math.round(b.w); c.height = Math.round(b.h); const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, -Math.round(b.x), -Math.round(b.y)); };
  arrastar(est, () => b, v => { b = v; sujo = true; place(); }, pinta, W, H, M); place(); pinta();
  if ($('#cl')) $('#cl').onclick = () => { fechar(true); abrirNoLeitor(id); };
  if ($('#cr')) $('#cr').onclick = () => { b = { x: 0, y: 0, w: W, h: H }; sujo = true; place(); pinta(); };
  $('#cs').onclick = tentar(async () => {
    if (b.w >= W - 1 && b.h >= H - 1) { if (f.b0) await S.patch(id, { b: f.b0, b0: undefined, corte: undefined }); fim(f.b0 ? 'A imagem inteira voltou.' : ''); return; }
    const blob = await new Promise(r => $('#cv').toBlob(r, 'image/png')); await S.patch(id, { b: await S.putBlob(blob), b0: f.b0 || f.b, corte: b, rev: 1 }); fim('Corte atualizado.');
  });
}
// arrastar para marcar, mover ou puxar as bordas de um retângulo (coordenadas da imagem)
export function arrastar(st, get, set, fimArrasto, W, H, M) {
  const cl = (v, m, x) => Math.max(m, Math.min(x, v)); let g = null;
  const at = e => { const r = st.getBoundingClientRect(); return [cl((e.clientX - r.left) / r.width * W, 0, W), cl((e.clientY - r.top) / r.height * H, 0, H)]; };
  st.onpointerdown = e => { if (e.button) return; e.preventDefault(); const h = e.target.closest('[data-h]')?.dataset.h; g = { m: h || (e.target.closest('#sel') ? 'mv' : 'new'), o: at(e), b: { ...get() } }; st.setPointerCapture(e.pointerId); };
  st.onpointermove = e => {
    if (!g) return; const [x, y] = at(e), [ox, oy] = g.o, o = g.b;
    if (g.m === 'mv') set({ ...o, x: cl(o.x + x - ox, 0, W - o.w), y: cl(o.y + y - oy, 0, H - o.h) });
    else if (g.m === 'new') { const w = Math.abs(x - ox), h = Math.abs(y - oy); set(w < M || h < M ? { ...o } : { x: Math.min(x, ox), y: Math.min(y, oy), w, h }); }
    else { let l = o.x, t = o.y, R = o.x + o.w, B = o.y + o.h; if (g.m.includes('w')) l = cl(l + x - ox, 0, R - M); if (g.m.includes('e')) R = cl(R + x - ox, l + M, W); if (g.m.includes('n')) t = cl(t + y - oy, 0, B - M); if (g.m.includes('s')) B = cl(B + y - oy, t + M, H); set({ x: l, y: t, w: R - l, h: B - t }); }
  };
  st.onpointerup = st.onpointercancel = () => { if (g) { g = null; fimArrasto(); } };
  st.onkeydown = e => { const k = Math.max(2, W / 150), d = { ArrowLeft: [-k, 0], ArrowRight: [k, 0], ArrowUp: [0, -k], ArrowDown: [0, k] }[e.key]; if (!d) return; e.preventDefault(); const b = get(); set(e.shiftKey ? { ...b, w: cl(b.w + d[0], M, W - b.x), h: cl(b.h + d[1], M, H - b.y) } : { ...b, x: cl(b.x + d[0], 0, W - b.w), y: cl(b.y + d[1], 0, H - b.h) }); fimArrasto(); };
}

// ---------- histórico ----------
const corpo = r => r.k === 'nota' || r.k === 'tema' || r.k === 'tec' ? `<p><b>${esc(r.t)}</b></p>` + (md(r.md, true) || '<p class="s">Sem texto.</p>')
  : r.k === 'art' ? `<p><b>${rt(r.t)}</b></p><p class="s">${esc(S.autores(r))}</p>${r.brief ? `<p>Nota breve: ${rt(r.brief)}</p>` : ''}${r.abs ? `<p>${rt(r.abs)}</p>` : ''}<p class="s">Temas: ${esc((r.temas || []).map(S.get).filter(t => t && !t.z).map(S.path).join('; ') || 'nenhum')}</p>`
  : r.k === 'dado' ? `<p><b>${esc(r.g)}</b>: ${val(r)}</p><p>${esc(r.c)}</p>` : r.k === 'fig' ? desenho(r).replace('<img', '<img style="max-height:200px"') + `<p><b>${esc(r.n)}</b>. ${rt(r.cap)}</p>` : `<p>${rt(r.x)}</p>${r.note ? `<p>${rt(r.note)}</p>` : ''}`;
export function historico(id) {
  const r = S.get(id), L = S.versoes(id);
  abrir(`<h2>Histórico de edições</h2><p class="s">Ficam as 2 últimas versões de cada aparelho, por 30 dias. Depois resta só a atual.</p><div class="hv"><b>Versão atual</b><br><small>${quando(r.up)}, ${esc(S.nomeDe(r.dev))}</small><div class="pv">${corpo(r)}</div></div>${L.map((h, i) => `<div class="hv"><div class="hd" style="margin:0"><span><b>${quando(h.up)}</b><br><small>${esc(S.nomeDe(h.dev))}</small></span><button data-h="${i}">Voltar a esta versão</button></div><div class="pv">${corpo(h.v)}</div></div>`).join('') || '<p style="padding:16px 0">Ainda não há versões anteriores. Elas aparecem quando você editar e salvar.</p>'}<div class="bar end"><button data-a="fechar">Fechar</button></div>`);
  dlg.querySelectorAll('button[data-h]').forEach(b => { b.onclick = tentar(async () => { await S.save({ ...L[b.dataset.h].v, del: undefined }); fim('Versão de ' + quando(L[b.dataset.h].up) + ' de volta. A que estava antes ficou no histórico.'); }); });
}
