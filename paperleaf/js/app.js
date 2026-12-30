// Paperleaf: liga as telas, os toques, a busca, o Drive e o que chega do Leitor.
import { voltarDesenho } from './desenhar.js';
import * as Des from './desenho.js';
import { publicar } from './indice.js';
import * as S from './store.js';
import * as OA from './oa.js';
import * as D from './dialogs.js';
import * as E from './editor.js';
import * as P from './pages.js';
import * as Post from './postits.js';
import * as Vis from './visor.js';
import * as Sup from './supl.js';
import * as B from './backup.js';
import * as Drive from './drive.js';
import * as Pasta from './pasta.js';
import * as J from './janelas.js';
import * as LK from './links.js';
import * as Sim from './simu.js';
import { ligarArrasto } from './arrastar.js';
import { V } from './pages.js';
import { config, VERSAO, CAMINHOS, emUso, verCaminho } from './config.js';
import { procurar } from './update.js';
import { receberEnvios, resumoEnvios } from './inbox.js';
import { $, esc, norm, pl, say, debounce } from './util.js';
import { rt, pvw } from './md.js';
import { ponte, aplicarTema, isAndroidApp, saveFile, openExternal, openLeitor, copyText } from './platform.js';

const M = $('#m');
let velho = false, alvo = null, desenhada = '', nota = null;      // nota: a que o endereço pediu para abrir

// ---------- navegação (endereço depois do #) ----------
function lerRota() {
  const [cam, qs] = decodeURIComponent(location.hash.replace(/^#\/?/, '')).split('?'); let [v = 'home', a = '', b = ''] = cam.split('/');
  const q = new URLSearchParams(qs || '');
  if (v === 'nota') {                    // a nota abre por cima da página dela
    const n = S.vivo(a) && S.get(a), art = n && (n.arts || []).find(S.vivo); nota = n ? { id: a, sec: q.get('s') } : null; if (!n) say('Esta nota não está mais aqui.');
    [v, a, b] = art ? ['art', art, ''] : n?.tema ? ['tema', n.tema, ''] : ['home', '', '']; history.replaceState(null, '', '#/' + (a ? v + '/' + a : 'home'));
  } else if (q.get('em') || q.get('s')) {
    const em = q.get('em') || '', f = em.startsWith('fig-') && S.get(em.slice(4)); alvo = { to: em, sec: q.get('s'), ...(f ? { ft: f.auto ? 'auto' : 'meus' } : {}) }; if (alvo.ft) V.ft = alvo.ft;
  }
  const era = V.view + V.id + V.tab + V.tt;
  if (['art', 'tema', 'tec'].includes(v) && S.vivo(a)) {
    if (v !== V.view || a !== V.id) { V.open = ''; V.flt = ''; V.gf = ''; V.listas = null; if (v === 'art' && !alvo?.ft) V.ft = S.figsDe(a).some(f => !f.auto) || !S.figsDe(a).length ? 'meus' : 'auto'; }
    V.view = v; V.id = a; V.tab = v === 'art' && ['com', 'cita', 'citado', 'ler'].includes(b) ? b : 'meu'; if (v === 'tema') V.tt = ['dados', 'graficos'].includes(b) ? b : 'revisao';
  } else if (v === 'config' || v === 'lixeira') { V.view = v; V.id = ''; } else { V.view = 'home'; V.id = ''; if (a) V.ht = a; }
  return era !== V.view + V.id + V.tab + V.tt;
}
function ir(rota, o) {
  alvo = o || null; if (o?.ft) V.ft = o.ft;
  Vis.fechar(); if (D.aberto()) D.fechar(true);
  if ('#/' + rota === location.hash) desenhar(true); else location.hash = '#/' + rota;
}
window.addEventListener('hashchange', () => { Vis.fechar(); if (D.aberto()) D.fechar(true); lerRota(); desenhar(true); });

async function desenhar(topo) {
  velho = false; const y = scrollY, rota = V.view + V.id;
  if (['art', 'tema', 'tec'].includes(V.view) && !S.vivo(V.id)) { V.view = 'home'; V.id = ''; history.replaceState(null, '', '#/home'); }
  const html = V.view === 'config' ? await config() : { home: P.home, tema: P.tema, tec: P.tec, art: P.art, lixeira: P.lixeira }[V.view]();
  if (rota !== V.view + V.id && V.view !== 'home') return;             // mudou de tela enquanto montava
  M.innerHTML = html + P.soltos(); Post.arrumar();
  document.title = (S.get(V.id)?.t ? S.get(V.id).t.slice(0, 70) + ' · ' : '') + 'Paperleaf';
  const el = topo && (alvo?.to && document.getElementById(alvo.to) || alvo?.sec && M.querySelector(`.draft [data-h="${CSS.escape(alvo.sec)}"]`));
  if (el) el.scrollIntoView(); else scrollTo(0, topo && desenhada !== V.view + V.id ? 0 : y);
  desenhada = V.view + V.id; alvo = null;
  if (nota && !D.aberto()) { const n = nota; nota = null; E.abrirNota(n.id, n.sec); }
  if (V.view === 'art' && !['meu', 'com'].includes(V.tab)) carregarListas();
}
const render = () => desenhar(false);
Post.ligar({ render });
ligarArrasto(render);
Vis.conectar(async (b, fig) => { if (await Des.editar(b, fig, escolher, E.aberta)) render(); });
D.conectar({ ir, render, escolher, link: abrirLink, rascunho: J.rascunho, fechou: () => { if (velho) render(); } });

// ---------- links ----------
// na tela dividida o link abre do outro lado; fora dela, salva a nota aberta e troca de página
async function seguir(rota) { if (J.dividida()) { await J.noOutroLado(rota); return; } if (await E.salvarAberta()) ir(rota); }
function abrirLink(u, de) {
  if (u[0] === '#') { const c = de?.closest?.('.draft,.pv'), h = c?.querySelector(`[data-h="${CSS.escape(u.slice(1))}"]`); if (h) h.scrollIntoView({ block: 'start', behavior: 'smooth' }); else E.aberta()?.F.secao(u.slice(1)); return; }
  const l = LK.lerLeitor(u); if (l) { if (!openLeitor(l)) say('Não consegui abrir o Glaux. Instale ou atualize o Glaux Alexandria para a versão 1.20.0.', 7000); return; }
  const r = LK.rotaDe(u); if (r) { if (S.vivo(r.split('?')[0].split('/')[1])) seguir(r); else say('Esta página não está mais aqui. Ela pode estar na lixeira.', 5000); return; }
  if (/^(https?|mailto|obsidian):/i.test(u)) openExternal(u);
}
window.__ir = r => ir(r);
// o outro lado vai trocar de página, ou este lado vai fechar: guarda o que está aberto
window.__sair = async () => { if (E.aberta()) return E.salvarAberta(); while (D.aberto() && D.fechar()) if (D.aberto()) return false; return true; };
const escolherPagina = (titulo, fn) => { D.abrir(`<h2>${titulo}</h2><div id="lkc" style="margin-top:12px"></div><div class="bar end"><button data-a="fechar">Cancelar</button></div>`); LK.lista($('#lkc'), r => { D.fechar(true); fn(LK.rotaRec(r)); }); };

// ---------- imagens e áudios guardados no aparelho ----------
async function encher(el) {
  const id = el.dataset.b, u = await S.blobUrl(id); if (!el.isConnected || el.dataset.b !== id) return;
  if (u) { el.src = u; el.removeAttribute('data-falta'); if (el.tagName === 'IMG') Des.daVida(el, id).catch(e => console.warn('desenho', e)); } else el.dataset.falta = '1';
}
// na aba de gráficos do tema podem ser centenas: cada imagem só é carregada quando chega perto da tela
const perto = new IntersectionObserver(L => L.forEach(e => { if (e.isIntersecting) { perto.unobserve(e.target); encher(e.target); } }), { rootMargin: '800px' });
const pedir = el => el.closest('.gal') ? perto.observe(el) : encher(el);
new MutationObserver(L => { for (const m of L) for (const n of m.addedNodes) if (n.nodeType === 1) { if (n.matches?.('[data-b]')) pedir(n); n.querySelectorAll?.('[data-b]').forEach(pedir); } }).observe(document.body, { childList: true, subtree: true });
window.addEventListener('pl-blobs', () => document.querySelectorAll('[data-falta]').forEach(encher));

// ---------- citações ----------
async function carregarListas() {
  const id = V.id; if (V.listas?.id === id || V.carregando || V.tab === 'ler') return;
  const c = await OA.listas(id); if (V.id !== id) return;
  if (c) { V.listas = { ...c, id }; render(); } else if (navigator.onLine !== false) atualizar(id, true);
}
async function atualizar(id, quieto) {
  if (V.carregando) return; V.carregando = true; render();
  let msg = '';
  try { const r = await OA.atualizar(id); if (V.id === id) V.listas = { ...(await OA.listas(id)), id }; msg = r.novos ? pl(r.novos, 'artigo novo cita', 'artigos novos citam') + ' este.' : quieto ? '' : 'Citações atualizadas.'; }
  catch (e) { msg = 'Não consegui atualizar: ' + e.message; if (V.id === id && !V.listas) V.listas = { id, cita: [], citado: [], at: 0 }; }
  V.carregando = false; render(); if (msg) say(msg, 6000);
}
async function abrirLinha(k) {
  V.open = V.open === k ? '' : k; $('#lst').innerHTML = P.lista(); [...document.querySelectorAll('[data-a=abrirLinha]')].find(b => b.dataset.v === k)?.focus();
  const x = P.daLista().find(x => P.chave(x) === k); if (!x || x.abs !== undefined || !V.open) return;
  const n = S.naBib(x); let abs = n ? S.get(n).abs : '';
  if (!abs) try { abs = await OA.abstractPor(x); } catch (e) { say('Não consegui buscar o abstract: ' + e.message); }
  x.abs = abs || ''; if (V.open === k && $('#lst')) $('#lst').innerHTML = P.lista();
}
const daLinha = k => P.daLista().find(x => P.chave(x) === k);
async function depois(k) {
  const x = daLinha(k), id = S.idLater(V.id, x), l = S.get(id);
  if (l && !l.del && !l.z) { await S.apagar(id); say('Saiu de Ler depois.'); }
  else { await S.save({ ...(l && !l.z ? l : {}), id, k: 'later', art: V.id, w: x.w, doi: x.doi, t: x.t, au: x.au, j: x.j, y: x.y, c: x.c, de: x.de, del: undefined }); say('Guardado em Ler depois.'); }
  render();
}
async function adicionar(k, b) {
  const x = daLinha(k); b.disabled = true; let r = null;
  try { if (x.doi) r = await OA.porDoi(x.doi); } catch (e) { /* sem internet: entra com o que já se sabe */ }
  const a = await S.novoArt(r?.art || { doi: x.doi, t: x.t, au: x.au, j: x.j, y: x.y, abs: x.abs || '' });
  if (r?.oa) await OA.guardarResumo(a.id, r.oa); else if (x.w) await OA.guardarResumo(a.id, { w: x.w, c: x.c || 0, refs: [], at: Date.now() });
  render(); say('Adicionado. Já aparece em Artigos conectados.');
}

// ---------- arquivos ----------
function escolher(accept, varios, fn) { const i = $('#arq'); i.accept = accept; i.multiple = varios; i.value = ''; i.onchange = () => { if (i.files.length) fn([...i.files]); }; i.click(); }
async function baixar(fn, preparando = 'Preparando…') {
  say(preparando, 60000);
  try { const f = await fn(), r = await saveFile(f.blob, f.name); say(r.ok ? (isAndroidApp ? 'Salvo: ' : 'Salvo em Downloads: ') + f.name + (f.figuras ? '. As figuras vão junto só no .zip.' : '') : r.msg || 'Não foi salvo.', 6000); }
  catch (e) { console.error(e); say('Não consegui gerar o arquivo: ' + e.message, 6000); }
}

// ---------- gráfico em tela cheia ----------
// as setas passam pelos gráficos do mesmo lugar: a aba do tema, os gráficos do artigo, a nota ou a cover letter
function ver(v, b) {
  const L = [...(b.closest('#gal,.figs,.cims,.draft,.pv,#em,dialog') || b.parentElement).querySelectorAll('[data-a=ver]')];
  Vis.ver(L.map(x => ({ v: x.dataset.v, l: x.dataset.l })), L.indexOf(b), !D.aberto() && V.view !== 'art');
}

// ---------- Leitor ----------
function abrirNoLeitor(r, extra = {}) {
  // o trecho está no PDF suplementar, não no do artigo
  const sp = r.src?.sup && S.vivo(r.src.sup) && S.get(r.src.sup); if (sp) { Sup.abrir(sp.id, { pg: r.src.pg, y: r.src.y === undefined ? '' : Math.round(r.src.y), ...extra }); return; }
  const a = r.k === 'art' ? r : S.get(r.art || r.arts?.[0]), doc = r.src?.doc || (a.leitor || [])[0];
  if (!doc && !a.doi) { say('Este artigo não tem DOI nem veio do Glaux, então não sei qual PDF abrir.', 6000); return; }
  const y = r.src?.y;
  if (!openLeitor({ doc, doi: a.doi, t: doc ? '' : a.t, pg: r.src?.pg, p: r.src?.pg ? '' : r.p, y: y === undefined ? '' : Math.round(y), ...extra })) say('Não consegui abrir o Glaux. Instale ou atualize o Glaux Alexandria para a versão 1.16.0.', 7000);
}

// ---------- apagar ----------
function apagar(id) {
  const r = S.get(id), tipo = { art: 'o artigo', tema: 'o tema', tec: 'a técnica', nota: 'a nota', dado: S.ehCita(r) ? 'a citação-chave' : 'o dado-chave', fig: 'o gráfico', trecho: 'o trecho', post: 'o post-it', sup: 'este arquivo suplementar', aux: 'a nota auxiliar', liv: 'a nota de livro' }[r.k];
  let mais = '';
  if (r.k === 'art') { const n = [[S.notas().filter(x => x.arts.length === 1 && x.arts[0] === id && !S.ehComentario(x)).length, 'nota', 'notas'], [S.comentariosDe(id).length, 'comentário', 'comentários'], [S.citasDe(id).length, 'citação-chave', 'citações-chave'], [S.dadosDe(id).length, 'dado-chave', 'dados-chave'], [S.figsDe(id).length, 'gráfico', 'gráficos'], [S.trechosDe(id).length, 'trecho', 'trechos'], [S.supDe(id).length, 'arquivo suplementar', 'arquivos suplementares']].filter(x => x[0]).map(([k, a, b]) => pl(k, a, b)); mais = (n.length ? ' Vai junto: ' + n.join(', ') + '.' : '') + ' O PDF no Glaux não muda.'; }
  if (r.k === 'tema') mais = ' Os artigos continuam na biblioteca.' + (S.kids(id).length ? ' Os subtemas vão junto.' : '') + (S.auxDe(id).length + S.livDe(id).length ? ' As notas auxiliares e as notas de livro dele também.' : '');
  if (r.k === 'sup') { const n = S.figsDeSup(id).length; mais = n ? ` ${n === 1 ? 'A figura cortada dele sai' : 'As ' + n + ' figuras cortadas dele saem'} de Gráficos junto, e ${n === 1 ? 'volta' : 'voltam'} se você restaurar.` : ''; }
  if (r.k === 'tec') mais = ' Ela some dos artigos que a usam até você restaurar.';
  D.confirmar('Apagar ' + tipo + '?', 'Fica 30 dias na lixeira, em Configurações, e dá para restaurar.' + mais, 'Apagar', async () => {
    const pai = r.k === 'tema' && r.pai && S.vivo(r.pai) ? 'tema/' + r.pai : r.k === 'tec' ? 'home/tecnicas' : 'home/temas', daqui = r.id === V.id;
    await S.apagar(id); if (daqui) ir(pai); return 'Foi para a lixeira.';
  }, true);
}

// ---------- os toques ----------
const T = {
  ir: v => { if (v.startsWith('home/')) V.ht = v.slice(5); ir(v); }, voltar: () => { if (history.length > 1) history.back(); else ir('home'); },
  ht: v => { V.ht = v; history.replaceState(null, '', '#/home/' + v); render().then(() => $(`[data-a=ht][data-v="${v}"]`)?.focus()); },
  semTema: () => { V.hs = 's'; ir('home/todos'); }, menu: (v, b) => { const m = b.nextElementSibling, o = m.hidden; fecharMenus(); m.hidden = !o; b.setAttribute('aria-expanded', o); },
  art: (v, b) => ir('art/' + v, { to: b.dataset.to, ft: b.dataset.ft }), tema: v => ir('tema/' + v), tec: v => ir('tec/' + v),
  tab: v => { V.open = ''; V.flt = ''; V.gf = ''; history.replaceState(null, '', '#/art/' + V.id + (v === 'meu' ? '' : '/' + v)); V.tab = v; render(); },
  tt: v => { V.tt = v; history.replaceState(null, '', '#/tema/' + V.id + (v === 'revisao' ? '' : '/' + v)); return render().then(() => $(`[data-a=tt][data-v="${v}"]`)?.focus()); },
  ver, carta: D.carta, lerCarta: D.lerCarta,
  con: v => { V.con = v; render(); }, ft: v => { V.ft = v; render(); },
  fechar: () => D.fechar(), fx: (v, b) => D.formula(v, b.dataset.w),
  novoArt: v => D.novoArt(v), editArt: D.editArt, escolherTemas: D.escolherTemas, escolherArts: () => D.escolherArts(V.id), espiar: D.espiar,
  ntema: v => D.perguntar(v ? 'Novo subtema de ' + esc(S.get(v).t) : 'Novo tema', [['an', 'Nome', '', v ? 'Filme' : 'MEH-PPV', 1]], async g => { const id = await S.garantirTema((v ? S.path(S.get(v)) + ' / ' : '') + g('an')); if (!id) return false; ir('tema/' + id); return ''; }, 'Criar'),
  ntec: () => D.perguntar('Nova técnica', [['an', 'Nome', '', 'UV-vis', 1]], async g => { if (!g('an')) return false; ir('tec/' + (await S.garantirTec(g('an'))).id); return ''; }, 'Criar'),
  mover: (v, b) => D.mover(v, b.dataset.de), lugar: D.lugar,
  abs: id => D.texto('Abstract', S.get(id).abs, v => S.patch(id, { abs: v })), breve: id => D.texto('Minha nota breve', S.get(id).brief, v => S.patch(id, { brief: v })),
  novaNota: id => E.editor({ tipo: 'nota', arts: [id], t: '', md: '' }), nota: E.abrirNota, gravar: D.gravar,
  ligar: E.ligar,
  novaAux: v => E.notaDoTema('aux', v), novoLiv: v => E.escolherLivro(L => E.notaDoTema('liv', v, { livro: L, t: L.sec || L.cap || '' }), () => E.notaDoTema('liv', v)), livLeitor: v => { const l = S.get(v).livro; abrirLink('leitor://' + l.doc + '/' + (l.key || (l.pg ? 'p' + l.pg : ''))); }, lerInteira: D.lerInteira,
  copiarLink: async v => say(await copyText(LK.mdDe(S.get(v))) ? 'Link copiado. Cole em qualquer nota do Paperleaf ou do Glaux.' : 'Não consegui copiar.', 5000),
  aoLado: v => J.aoLado(LK.rotaRec(S.get(v))), novaJanela: v => J.novaJanela(LK.rotaRec(S.get(v))), fecharLado: J.fecharLado,
  dividir: () => escolherPagina('O que abrir ao lado?', J.aoLado),
  simRodar: (v, b) => Sim.rodar(b), simTela: (v, b) => Sim.tela(b),
  rascunho: () => { const t = S.get(V.id); E.editor({ tipo: 'tema', id: t.id, arts: S.artsDoTema(t), t: t.t, md: t.md || '' }); },
  tabela: async () => { const t = S.get(V.id), L = P.porGrandeza(S.dados().filter(d => S.artsDoTema(t).includes(d.art))).flat(); await S.patch(t.id, { md: ((t.md || '').trim() + '\n\n' + D.mdTabela(L)).trim() + '\n' }); await T.tt('revisao'); $('#rasc')?.scrollIntoView(); say('Tabela copiada para o fim da nota de revisão.'); },
  anexarSup: id => escolher('application/pdf,.pdf,image/*,video/*,.mkv,.avi,.mov,.wmv', true, L => Sup.anexar(id, L)), abrirSup: v => Sup.abrir(v), cortarSup: v => Sup.cortar(v), nomeSup: Sup.renomear,
  dado: D.dado, cita: D.cita, trecho: D.trecho, pit: D.postit, usoTec: v => D.usoTec(v), verTec: D.verTec, edTec: D.editTec, figTec: v => D.usoTec(S.get(v).tec, v),
  comparar: D.comparar, editFig: D.editFig, importarFigs: v => D.importarFigs(v), guardarFig: async id => { await S.patch(id, { auto: undefined }); render(); say('Guardado nas suas. A legenda foi junto.'); },
  revisar: id => D.revisar(id, f => abrirNoLeitor(S.get(f), { recortar: f, n: S.get(f).n, cap: S.get(f).cap, box: S.get(f).box ? JSON.stringify(S.get(f).box) : '' })), recorteLeitor: id => abrirNoLeitor(S.get(id), { recortar: 'novo' }),
  leitor: v => abrirNoLeitor(S.get(v)), abrirLeitor: v => abrirNoLeitor(S.get(v)), doi: v => openExternal('https://doi.org/' + encodeURI(v)),
  abrirLinha, depois, adicionar, atualizar: id => atualizar(id),
  hist: D.historico, apagar, restaurar: async id => { await S.restaurar(id); render(); say('Restaurado.'); },
  baixarMd: id => baixar(() => B.paginaMd(id)), baixarZip: id => baixar(() => B.paginaZip(id)), copiaTema: id => baixar(() => B.copiaZip(id), 'Juntando o tema…'), copiaTudo: () => baixar(() => B.copiaZip(), 'Juntando tudo…'),
  baixarBib: id => baixar(async () => ({ name: S.path(S.get(id)).replace(/ \/ /g, ' - ') + '.bib', blob: new Blob([B.bib(S.artsDoTema(S.get(id)))], { type: 'application/x-bibtex' }) })),
  copiarBib: async id => say(await copyText(B.bib([id])) ? 'Referência copiada.' : 'Não consegui copiar.'),
  restaurarZip: () => escolher('.zip,application/zip', false, async ([f]) => { say('Lendo a cópia…', 60000); try { const n = await B.restaurarZip(f); render(); say(n ? pl(n, 'item voltou', 'itens voltaram') + ' da cópia.' : 'Tudo o que está na cópia já está aqui.', 6000); } catch (e) { say('Não consegui restaurar: ' + e.message, 7000); } }),
  sync: async () => {
    const d = Drive.ligado(), p = Pasta.status.state !== 'off'; if (!d && !p) { ir('config'); return; }
    // o navegador só pergunta uma coisa por toque: a permissão da pasta vem antes do login do Google
    if (p) { await Pasta.permissao(true); await assumir(); const r = await Pasta.sincronizar({ interativo: true }), nc = Pasta.status.meio === 'drcloud' ? 'Dr Cloud' : 'Pasta'; if (!d) { avisar(r); return; } const g = await Drive.sincronizar(true); if (g.ok && r.ok) avisar({ ok: true, recebidos: r.recebidos + g.recebidos }); else { if (V.view === 'config') render(); say(r.ok ? (nc === 'Pasta' ? 'A pasta do Syncthing' : 'O Dr Cloud') + ' está em dia. Google Drive: ' + g.msg : g.ok ? 'O Google Drive está em dia. ' + nc + ': ' + r.msg : 'Não sincronizou. ' + nc + ': ' + r.msg + ' Google Drive: ' + g.msg, 8000); } return; }
    await assumir(); await sincronizar();
  },
  caminho: k => { verCaminho(k); render(); },
  usarDrcloud: () => soEste('drcloud', async trocar => {
    const diz = t => { const m = $('#pastam'); if (m) m.textContent = t; }; document.querySelectorAll('#pasta .bar button').forEach(b => { b.disabled = true; });
    await assumir(); const r = await Pasta.escolher('drcloud', diz); if (r?.msg) { render(); const m = $('#pastam'); if (m) m.textContent = r.msg; say(r.msg, 9000); return; }
    if (trocar) await Drive.desligar(); render(); avisar(await Pasta.sincronizar({ interativo: true }));
  }),
  pastaEscolher: () => soEste('syncthing', async trocar => { const r = await Pasta.escolher(); if (!r) return; if (r.msg) { say(r.msg, 9000); return; } await assumir(); if (trocar && Drive.ligado()) await Drive.desligar(); render(); say('Pasta escolhida: ' + r.nome + '.', 5000); }),
  pastaTudo: async () => { const dc = Pasta.status.meio === 'drcloud'; await Pasta.permissao(true); await assumir(); const r = await Pasta.sincronizar({ interativo: true, tudo: true }); if (V.view === 'config') render(); say(r.ok ? 'Pronto: ' + pl(r.artigos, 'artigo está', 'artigos estão') + (dc ? ' na sua nuvem' : ' na pasta') + ', com notas, figuras e áudios.' + (r.faltam ? ' ' + pl(r.faltam, 'arquivo não foi, porque não está', 'arquivos não foram, porque não estão') + ' neste aparelho.' : '') + (dc ? '' : ' Agora espere o Syncthing copiar.') : 'Não enviou: ' + r.msg, 9000); },
  pastaAgora: async () => { await Pasta.permissao(true); await assumir(); avisar(await Pasta.sincronizar({ interativo: true })); },
  pastaParar: () => D.confirmar(Pasta.status.meio === 'drcloud' ? 'Parar de usar o Dr Cloud?' : 'Parar de usar a pasta?', 'Nada é apagado: os dados continuam neste aparelho e ' + (Pasta.status.meio === 'drcloud' ? 'na sua nuvem.' : 'os arquivos continuam na pasta.'), 'Parar', async () => { await assumir(); await Pasta.parar(); render(); }), ligarDrive: () => soEste('drive', async trocar => { await assumir(); if ($('#cid')) await S.setCfg({ clientId: $('#cid').value.trim() }); const r = await Drive.sincronizar(true); if (trocar && Drive.ligado()) await Pasta.parar(); avisar(r); }), trocarConta: async () => { await assumir(); if ($('#cid')) await S.setCfg({ clientId: $('#cid').value.trim() }); avisar(await Drive.trocarConta()); }, desligarDrive: async () => { await assumir(); await Drive.desligar(); render(); say('Desligado neste aparelho. Nada foi apagado do Drive.'); },
  // o vídeo começa a tocar no lugar da miniatura
  yt: (v, b) => { if (navigator.onLine === false) { say('O vídeo precisa de internet.'); return; } const f = document.createElement('iframe'); f.src = 'https://www.youtube-nocookie.com/embed/' + v + '?autoplay=1&rel=0&playsinline=1' + (+b.dataset.t ? '&start=' + b.dataset.t : ''); f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen'; f.allowFullscreen = true; f.referrerPolicy = 'strict-origin-when-cross-origin'; f.title = 'Vídeo do YouTube'; b.replaceWith(f); },
  atualizarApp: () => procurar(VERSAO),
};
// ao ligar um caminho, o outro sai de uso neste aparelho, depois de perguntar
async function soEste(k, f) {
  const l = emUso(), o = l.filter(x => x !== k); if (!o.length || l.includes(k)) return f(false);      // entrar de novo no caminho em uso não mexe no outro
  D.confirmar('Trocar para ' + CAMINHOS[k] + '?', 'Este aparelho deixa de usar: ' + o.map(x => CAMINHOS[x]).join(' e ') + '. Nada é apagado: os dados continuam aqui e no caminho antigo. Para os aparelhos continuarem iguais, escolha o mesmo caminho em todos.', 'Trocar', () => { setTimeout(() => Promise.resolve(f(true)).catch(e => say(e.message, 7000))); });
}
async function sincronizar() { avisar(await Drive.sincronizar(true)); }
function avisar(r) { if (r.cancelado) return; if (V.view === 'config') render(); say(r.ok ? (r.recebidos ? 'Sincronizado. ' + pl(r.recebidos, 'mudança recebida', 'mudanças recebidas') + '.' : 'Sincronizado.') : V.view === 'config' && r.msg ? 'Não sincronizou. O motivo está aqui em Configurações.' : 'Não sincronizou: ' + (r.msg || 'tente de novo.'), 6000); }
const fecharMenus = () => document.querySelectorAll('.menu>div:not([hidden])').forEach(m => { m.hidden = true; m.previousElementSibling.setAttribute('aria-expanded', 'false'); });
document.addEventListener('click', e => {
  if (e.target.closest('a[download]')) return;      // o próprio app salvando um arquivo: deixa o navegador baixar
  const l = e.target.closest('a[href]'); if (l) { e.preventDefault(); abrirLink(l.getAttribute('href'), l); }
  const b = e.target.closest('button[data-a]'); if (!b || b.dataset.a !== 'menu') fecharMenus(); if (!b || b.disabled) return;
  if (b.closest('#res')) $('#res').hidden = true;
  Promise.resolve(T[b.dataset.a](b.dataset.v ?? '', b)).catch(x => { console.error(x); say('Algo deu errado: ' + (x.message || x), 7000); });
});
M.addEventListener('input', e => {
  if (e.target.id === 'hs') { V.hs = e.target.value; $('#hl').innerHTML = P.todosLista(); }
  else if (e.target.id === 'flt') { V.flt = e.target.value; $('#lst').innerHTML = P.lista(); }
  else if (e.target.id === 'gflt' || e.target.id === 'gsel') { if (e.target.id === 'gflt') V.gf = e.target.value; else V.gs = !!e.target.value; $('#gal').innerHTML = P.galLista(); }
  else if (e.target.id === 'srt') { V.sort = e.target.value; $('#lst').innerHTML = P.lista(); }
});
M.addEventListener('change', async e => {
  const v = e.target.value.trim();
  if (e.target.id === 'oak') { await S.setCfg({ oaKey: v }); say(v ? 'Chave guardada neste aparelho.' : 'Chave apagada.'); }
  else if (e.target.id === 'cid') await S.setCfg({ clientId: v });
  else if (e.target.id === 'pauto') { const v = e.target.checked; await assumir(); await Pasta.automatica(v); say(v ? 'Sincroniza sozinho.' : 'Só sincroniza quando você tocar.'); }
  else if (e.target.id === 'nome') { await S.setNome(v); say('Nome guardado.'); }
  else if (e.target.id === 'tm') { if (v) localStorage.setItem('paperleaf-tema', v); else localStorage.removeItem('paperleaf-tema'); aplicarTema(); }
});

// ---------- busca ----------
function buscar() {
  const w = norm($('#q').value).split(/[^a-z0-9]+/).filter(x => x.length > 1 && !['do', 'de', 'da', 'em', 'the', 'of'].includes(x)), R = $('#res'); if (!w.length) { R.hidden = true; return; }
  const hit = (...t) => { const s = norm(t.join(' ')).replace(/-/g, ' '); return w.every(x => s.includes(x)); }, g = S.get, op = (a, v, t, s, m = '') => `<button data-a="${a}" data-v="${v}"${m}><b>${t}</b><small>${s}</small></button>`, tA = i => rt(g(i).t);
  const L = [
    ...S.temas().filter(t => hit(S.path(t), t.md)).map(t => op('tema', t.id, 'Tema: ' + esc(S.path(t)), pl(S.artsDoTema(t).length, 'artigo', 'artigos'))),
    ...S.tecs().filter(t => hit(t.t, t.md)).map(t => op('tec', t.id, 'Técnica: ' + esc(t.t), pl(S.usosDe(t.id).length, 'artigo', 'artigos'))),
    ...S.arts().filter(a => hit(a.t, S.autores(a), a.j, a.y, a.brief, a.doi)).map(a => op('art', a.id, 'Artigo: ' + rt(a.t), esc(S.autoresCurto(a)) + ', ' + esc(a.y))),
    ...S.dados().filter(x => hit(x.g, x.v, x.u, x.c, x.q, g(x.art).t)).map(x => op('art', x.art, `Dado: ${rt(x.g) || 'A completar'}, ${P.val(x)}`, tA(x.art), ' data-to="dados"')),
    ...S.citas().filter(x => hit(x.q)).map(x => op('art', x.art, 'Citação-chave: “' + pvw(x.q, 140) + '”', tA(x.art), ' data-to="citas"')),
    ...S.figs().filter(f => hit(f.n, f.cap, (f.tags || []).join(' '))).map(f => op('art', f.art, 'Gráfico: ' + pvw(f.cap || f.n, 140), `${tA(f.art)}${f.p ? ', ' + esc(S.pgn(f)) : ''}${f.auto ? ', cortado do PDF' : ''}`, ` data-to="fig-${f.id}" data-ft="${f.auto ? 'auto' : 'meus'}"`)),
    ...S.notas().filter(n => hit(n.t, n.md, S.ehComentario(n) ? n.q : '', ...n.arts.map(a => g(a).t))).map(n => op('nota', n.id, (S.ehComentario(n) ? 'Comentário: ' : 'Nota: ') + esc(n.t), n.arts.map(tA).join(' e '))),
    ...[...S.auxs(), ...S.livs()].filter(n => hit(n.t, n.md, ...Object.values(n.livro || {}))).map(n => op('nota', n.id, (n.k === 'liv' ? 'Nota de livro: ' : 'Nota auxiliar: ') + esc(n.t), esc(n.k === 'liv' ? n.livro?.t : S.path(S.get(n.tema))))),
    ...S.trechos().filter(q => hit(q.x, q.note, (q.tags || []).join(' '))).map(q => op('art', q.art, 'Trecho: “' + pvw(q.x, 140) + '”', tA(q.art), ' data-to="trechos"')),
    ...S.sups().filter(s => hit(s.n, s.arq, 'suplementar', g(s.art).t)).map(s => op('art', s.art, 'Suplementar: ' + esc(s.n), tA(s.art), ' data-to="suplementar"')),
    ...S.posts().filter(p => S.vivo(p.em.split(':')[1]) && hit(p.x)).map(p => { const [k, i] = p.em.split(':'); return op(...(k === 'tema' && ['dtema', 'graficos'].includes(p.on) ? ['ir', `tema/${i}/${p.on === 'dtema' ? 'dados' : 'graficos'}`] : [k, i]), 'Post-it: ' + pvw(p.x, 140), rt(g(i).t)); }),
    ...S.arts().filter(a => a.carta && hit(a.carta.md, a.carta.tx)).map(a => op('art', a.id, 'Cover letter de: ' + rt(a.t), esc(a.y), ' data-to="carta"')),
    ...S.arts().filter(a => !hit(a.t, S.autores(a), a.j, a.y, a.brief, a.doi) && hit(a.t, a.abs)).map(a => op('art', a.id, 'No abstract de: ' + rt(a.t), esc(a.y))),
  ];
  R.innerHTML = L.slice(0, 60).join('') + (L.length > 60 ? `<p class="s" style="padding:12px 14px">E mais ${L.length - 60}. Escreva mais uma palavra.</p>` : '') || '<p class="s" style="padding:12px 14px">Nada encontrado.</p>'; R.hidden = false;
}
$('#q').addEventListener('input', debounce(buscar, 90)); $('#q').addEventListener('focus', buscar);
document.addEventListener('pointerdown', e => { if (!e.target.closest('.find')) $('#res').hidden = true; });
document.addEventListener('keydown', e => { if (e.key === 'Escape') { $('#res').hidden = true; fecharMenus(); } });

// ---------- Android: botão voltar ----------
window.__voltar = () => {
  if (voltarDesenho()) return true;
  if (!$('#res').hidden) { $('#res').hidden = true; return true; }
  if (document.querySelector('.menu>div:not([hidden])')) { fecharMenus(); return true; }
  if (Sim.fecharTela() || Vis.fechar() || D.fechar()) return true;
  if (V.view !== 'home') { history.back(); return true; }
  return false;
};

// ---------- mudanças que chegam de fora ----------
const mudou = debounce(() => { if (D.aberto() || (M.contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName))) velho = true; else render(); }, 150);
S.onChange(o => { if (o.remote) mudou(); });
// artigos que chegaram do Leitor sem abstract nem citações: busca pelo DOI
const tentados = new Set();
async function completar() {
  for (const a of S.arts().filter(a => a.doi && (a.leitor?.length || a.t0) && !S.oa(a.id) && !tentados.has(a.id)).slice(0, 10)) {
    tentados.add(a.id); let r; try { r = await OA.porDoi(a.doi); } catch (e) { tentados.delete(a.id); return; }
    if (!r) continue;
    const now = S.get(a.id), o = {}; for (const k of ['abs', 'j', 'y', 'vol', 'num', 'pp']) if (!now[k] && r.art[k]) o[k] = r.art[k];
    if (now.t0 && now.t === now.t0 && r.art.t) { o.t = r.art.t; o.t0 = undefined; if (!now.au?.length) o.au = r.art.au; }
    if (Object.keys(o).length) await S.patch(a.id, o); await OA.guardarResumo(a.id, r.oa); mudou();
  }
}
async function entrada() { const L = await receberEnvios(); completar(); if (!L.length) return; mudou(); const t = resumoEnvios(L); if (t) say(t, 6000); Drive.agendar(2000); }
window.__temaMudou = aplicarTema; aplicarTema();
// o Leitor pediu para abrir um artigo daqui
function rota() { const u = ponte?.rotaPendente?.(); if (!u) return; const r = LK.rotaDe(u) || (/^(home|art|tema|tec|nota)\//.test(u) ? u : ''); if (r && S.vivo(r.split('?')[0].split('/')[1])) E.salvarAberta().then(ok => ok && ir(r)); else say('Esta página não está mais aqui.'); }
window.__rota = rota;
window.__envio = entrada; window.addEventListener('pl-envio', entrada);
document.addEventListener('visibilitychange', () => { if (!document.hidden) entrada(); });
// só uma janela sincroniza; as outras mostram o estado dela, e quem toca em sincronizar assume
let assumir = () => Promise.resolve();
let sou = null;
// o botão do alto mostra o Drive; se só a pasta está ligada, ou se o Drive parou e a pasta está em dia, mostra a pasta
function resumo() {
  const d = Drive.status, p = Pasta.status, f = s => ({ state: s.state, msg: s.msg, last: s.last });
  if (d.state === 'off' && p.state !== 'off') return { ...f(p), pasta: 1, dc: p.meio === 'drcloud' };
  return ['error', 'login'].includes(d.state) && p.state === 'idle' && p.last && p.auto ? { ...f(d), salvo: 1, dc: p.meio === 'drcloud' } : f(d);
}
const mostrar = s => { sou = resumo(); if (s.state === 'idle') completar(); pintar(sou); J.mandar({ t: 'st', s: sou }); };
Drive.onStatus(mostrar);
Pasta.onStatus(s => { mostrar(s); const m = $('#pastam'); if (m && s.state === 'busy') { m.textContent = s.msg; document.querySelectorAll('#pasta .bar button').forEach(b => { b.disabled = true; }); } else if (m && V.view === 'config') mudou(); });
J.ouvir('st', m => { pintar(m.s); if (m.s.state === 'idle') window.dispatchEvent(new Event('pl-blobs')); }); J.ouvir('oi', () => { if (sou) J.mandar({ t: 'st', s: sou }); });
function pintar(s) {
  const b = $('#sync'), h = s.last ? new Date(s.last).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '';
  b.dataset.s = s.salvo ? 'login' : s.state; const t = s.dc && s.salvo ? 'Drive parou; Dr Cloud em dia' : s.dc && s.state === 'idle' ? (h ? 'Dr Cloud em dia às ' + h : 'Dr Cloud ligado') : s.dc && s.state === 'login' ? 'Ligar o Dr Cloud' : s.salvo ? 'Drive parou; pasta em dia' : s.pasta && s.state === 'idle' ? (h ? 'Pasta em dia às ' + h : 'Pasta ligada') : s.pasta && s.state === 'login' ? 'Liberar a pasta' : { off: 'Só neste aparelho', idle: h ? 'Sincronizado às ' + h : 'Drive ligado', busy: 'Sincronizando…', login: 'Entrar no Google', error: 'Não sincronizou' }[s.state];
  b.querySelector('span').textContent = t; b.title = s.msg || t; b.setAttribute('aria-label', t);
}

// ---------- começar ----------
(async () => {
  try {
    await S.load(); await Drive.iniciar(); await Pasta.iniciar(); assumir = J.lider(async () => { await Pasta.mandar(true); await Drive.mandar(true); }, () => { Pasta.mandar(false); Drive.mandar(false); }); J.mandar({ t: 'oi' }); lerRota(); await desenhar(true);
    await entrada(); await publicar(); rota(); Drive.automatico(); Pasta.automatico(); if (!D.aberto()) await J.orfaos(E.recuperar);
  } catch (e) { console.error(e); M.innerHTML = `<div class="w sec"><div class="vazio"><h2>Não consegui abrir a biblioteca</h2><p>${esc(e.message || e)}</p><p>Seus dados não foram apagados. Feche outras janelas do Paperleaf e abra de novo.</p></div></div>`; }
})();
if (!isAndroidApp && 'serviceWorker' in navigator && location.protocol === 'https:') {
  const tinha = !!navigator.serviceWorker.controller, t0 = Date.now(); let foi = false;
  navigator.serviceWorker.register('./sw.js').catch(() => {});
  navigator.serviceWorker.ready.then(r => r.active?.postMessage('conferir'));
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (tinha && !foi && Date.now() - t0 < 20000 && !D.aberto()) { foi = true; location.reload(); } });
}
