// O editor de notas: página em branco no meio; Markdown em cima; figura, vídeo e tabela à esquerda;
// LaTeX à direita; dados-chave e gráficos embaixo, deste e de outros artigos (usar um de fora liga a nota a ele).
// Serve também para o rascunho do tema e a explicação da técnica.
import * as S from './store.js';
import { db } from './db.js';
import { $, esc, norm, pl, say, uid, debounce, tempo } from './util.js';
import { rt, youtubeId, separadas } from './md.js';
import { CAIXAS, icone, caixaMd } from './caixas.js';
import { ehHtml } from './simu.js';
import { janelaLink, mdDe, opcoesToc, listaLeitor, chaveDaPagina } from './links.js';
import { md, val, desenho, audio } from './pages.js';
import { criarFolha } from './folha.js';
import { SIMBOLOS } from './simbolos.js';
import * as Des from './desenho.js';
import { abrir, fim, tentar, listaTemas, estado, nav, mdTabela, cell, tok, mover, gravador, RELS } from './dialogs.js';

const dlg = $('#dlg'), pop = $('#pop');
const ic = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const IC = {
  fig: ic('<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.6"/><path d="M4 18l5.5-5 3.5 3 3-2.5 4 3.5"/>'),
  desenho: ic('<path d="M14 4l6 6-8.5 7.5-3-3z"/><path d="M8.5 14.5c-2.5 0-3 2-3 3.5S4.5 20 3 20c2 1.5 7.5 1.5 8.5-2.5"/>'),
  yt: ic('<rect x="2.5" y="5" width="19" height="14" rx="4"/><path d="M10 9l5 3-5 3z" fill="currentColor"/>'),
  tab: ic('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9.5h18M3 14.7h18M9 4v16M15 4v16"/>'),
  link: ic('<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>'),
  aud: ic('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/>'), html: ic('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9.5 9L7 12l2.5 3M14.5 9l2.5 3-2.5 3"/>'), cx: ic('<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M7.5 4.5v15M11 9.5h6M11 13.5h4"/>'),
  des: ic('<path d="M8 5L4 9l4 4M4 9h10a5 5 0 0 1 0 10h-3"/>'), ref: ic('<path d="M16 5l4 4-4 4M20 9H10a5 5 0 0 0 0 10h3"/>'),
};
const BT = [
  [['h1', 'H1', 'Título 1 (#)'], ['h2', 'H2', 'Título 2 (##)'], ['h3', 'H3', 'Título 3 (###)']],
  [['b', '<b>B</b>', 'Negrito (Ctrl+B)'], ['i', '<i>I</i>', 'Itálico (Ctrl+I)'], ['u', '<u>U</u>', 'Sublinhado (Ctrl+U)'], ['s', '<s>S</s>', 'Riscado'], ['m', '<mark>Realce</mark>', 'Realce']],
  [['ul', '• Lista', 'Lista'], ['ol', '1. Lista', 'Lista numerada'], ['tk', '☐ Tarefa', 'Lista de tarefas'], ['q', '❝', 'Citação'], ['c', '&lt;/&gt;', 'Código'], ['hr', '—', 'Linha separadora']],
];
const bt = (k, r, t, c = '') => `<button type="button" data-c="${k}" title="${esc(t)}" aria-label="${esc(t)}"${c ? ` class="${c}"` : ''}>${r}</button>`;

let F = null, N = null;       // a folha aberta e a nota que está nela
const tela = () => { const v = window.visualViewport; dlg.style.setProperty('--alt', (v ? v.height : innerHeight) + 'px'); dlg.style.setProperty('--topo', (v ? v.offsetTop : 0) + 'px'); };
const guardar = debounce(() => { if (N && dlg.open) nav.rascunho(ler()); }, 700);
const refs = t => [...new Set([...t.matchAll(/\]\((?:fig|dado):([\w-]+)\)/g)].map(m => S.get(m[1])?.art).filter(a => a && S.vivo(a)))];
const daNota = () => N.tipo === 'nota' ? [...new Set([...N.arts, ...N.usa])] : N.arts;
const curto = a => { const x = S.get(a); return S.autoresCurto(x) + (x.y ? ', ' + x.y : ''); };
const ler = () => { const { usa, orig, sec, ...n } = N; return { ...n, t: $('#et').value, md: F.valor(), ...(n.tipo === 'liv' ? { livro: lerLivro() } : {}) }; };

// n: { id?, tipo: 'nota'|'tema'|'tec'|'aux'|'liv', tema (aux e liv), livro (liv), arts, t, md, rel, fig, temaTxt }
export function editor(n, sujoJa) {
  const nota = n.tipo === 'nota', dt = n.tipo === 'aux' || n.tipo === 'liv', livro = n.tipo === 'liv', old = n.id && S.get(n.id), T1 = nota ? S.temasDe(n.arts[0]) : [];
  const tit = { tec: 'Nome da técnica', tema: 'Nome do tema', nota: 'Título da nota', aux: 'Título da nota auxiliar', liv: 'Título da nota' }[n.tipo], outro = S.arts().some(a => !n.arts.slice(0, 1).includes(a.id));
  const soDeste = { nota: 'deste artigo', tema: 'deste tema', tec: 'dos artigos que a usam', aux: 'deste tema', liv: 'deste tema' }[n.tipo];
  let latex = innerWidth > 900 && localStorage.getItem('paperleaf-latex') !== '0';
  abrir(`<div class="fcab"><button type="button" data-a="fechar">Fechar</button><span class="fnome">${{ nota: n.id ? 'Nota' : 'Nova nota', tema: 'Nota de revisão do tema', tec: 'Explicação da técnica', aux: 'Nota auxiliar', liv: 'Nota de livro' }[n.tipo]}</span>${n.id ? `<div class="menu"><button type="button" data-a="menu" aria-expanded="false">Mais</button><div hidden><button type="button" data-a="copiarLink" data-v="${n.id}">Copiar link desta página</button><button type="button" data-a="aoLado" data-v="${n.id}">Abrir ao lado</button><button type="button" data-a="novaJanela" data-v="${n.id}">Abrir em nova janela</button><button type="button" data-a="hist" data-v="${n.id}">Histórico de edições</button>${nota || dt ? `<button type="button" data-a="baixarMd" data-v="${n.id}">Baixar em .md</button><button type="button" data-a="apagar" data-v="${n.id}" class="dan">Apagar a nota</button>` : ''}</div></div>` : ''}<button type="button" class="pri" id="es">Salvar</button></div>
<div class="fbar" role="toolbar" aria-label="Formatar o texto">${bt('des', IC.des, 'Desfazer (Ctrl+Z)')}${bt('ref', IC.ref, 'Refazer')}<i></i>${BT.map(g => g.map(x => bt(...x)).join('')).join('<i></i>')}<i></i>${bt('eq', '$x$', 'Fórmula no texto')}${bt('eqs', '$$', 'Fórmula separada')}${bt('num', '(n)', 'Numerar a equação em que está o cursor')}${bt('refe', 'ref', 'Citar uma equação')}<i></i>${bt('cx', IC.cx, 'Caixa de nota')}${bt('link', IC.link, 'Link para uma página, um PDF, um caderno ou um site')}</div>
<div class="fesq" role="toolbar" aria-label="Inserir">${bt('fig', IC.fig + '<span>Figura</span>', 'Inserir uma figura ou um GIF deste aparelho')}${bt('desenho', IC.desenho + '<span>Desenho</span>', 'Desenhar em tela cheia; vira uma figura da nota')}${bt('aud', IC.aud + '<span>Áudio</span>', 'Gravar um áudio dentro da nota')}${bt('yt', IC.yt + '<span>YouTube</span>', 'Inserir um vídeo do YouTube')}${bt('tab', IC.tab + '<span>Tabela</span>', 'Criar uma tabela')}${bt('html', IC.html + '<span>HTML</span>', 'Inserir uma página HTML, como uma simulação')}${bt('latex', '<b class="sig">Σ</b><span>LaTeX</span>', 'Mostrar ou esconder os símbolos', 'fsig')}</div>
<div class="fpag" id="fpag"><div class="fcol"><input id="et" class="ftit" autocomplete="off" aria-label="${tit}" placeholder="${tit}" value="${esc(n.t)}">${nota ? '<details class="fdet" id="fdet"><summary id="fres"></summary><div id="fcam"></div></details>' : livro ? camposLivro(n.livro || {}) : ''}${old?.voz ? audio(old) : ''}${old?.q ? `<blockquote class="qt" style="margin:12px 0 0">“${rt(old.q)}”</blockquote>` : ''}<div id="fol" class="draft"></div></div></div>
<aside class="fdir" id="fdir" aria-label="Símbolos de LaTeX"${latex ? '' : ' hidden'}><div class="fdh"><b>LaTeX</b><button type="button" data-c="sair" title="Leva o cursor para depois da fórmula (Tab)">Sair da fórmula</button></div>${SIMBOLOS.map(([t, L]) => `<h3>${t}</h3><div class="fsim">${L.map(([r, c]) => `<button type="button" data-s="${esc(c)}" title="${esc(c.replace('@', '…'))}">${esc(r)}</button>`).join('')}</div>`).join('')}</aside>
<div class="fbai" role="toolbar" aria-label="Material dos artigos">${bt('dado', 'Dado-chave', 'Inserir dado-chave ' + soDeste)}${bt('gra', 'Gráficos ' + soDeste, 'Inserir um gráfico ' + soDeste)}${bt('gra2', 'Gráficos de outro artigo', 'Inserir um gráfico de outro artigo')}${bt('dado2', 'Dados-chave de outro artigo', 'Inserir dados-chave de outro artigo')}${bt('tre', 'Trechos', 'Inserir um trecho ' + soDeste)}</div>`,
  { fechar: () => { F?.destruir(); F = N = null; removeEventListener('resize', tela); window.visualViewport?.removeEventListener('resize', tela); window.visualViewport?.removeEventListener('scroll', tela); } }, 'folha');
  tela(); addEventListener('resize', tela); window.visualViewport?.addEventListener('resize', tela); window.visualViewport?.addEventListener('scroll', tela);
  N = { ...n, arts: [...n.arts], usa: nota ? refs(n.md) : [], temaTxt: n.temaTxt ?? (T1[0] ? S.path(T1[0]) : '') };
  N.tm = n.tipo === 'tema' ? n.id : n.tema;
  const mexeu = () => { estado.sujo = true; guardar(); };
  const usou = debounce(() => {
    if (!N || !nota) return; const antes = daNota(), u = refs(F.valor()); if (u.join() === N.usa.join()) return;
    N.usa = u; const novos = daNota().filter(a => !antes.includes(a)); sobre(); guardar();
    if (novos.length) say('Nota ligada também a ' + novos.map(curto).join(' e ') + '.', 5000);
  }, 60);
  F = criarFolha($('#fol'), {
    texto: n.md, dica: 'Escreva aqui. # faz um título, **negrito**, $x$ uma fórmula.', nome: 'Texto', salvar: () => $('#es').click(), muda: () => { mexeu(); usou(); },
    dado: () => chaves(daNota()), editarTabela: (t, fn) => tabela(lerTabela(t), fn), imagens: L => imagem(L[0]), desenho: (b, fig) => Des.editar(b, fig, nav.escolher, aberta), link: u => nav.link(u),
  });
  if (livro) ligaLivro();
  if (nota) sobre(); if (n.sec) setTimeout(() => F?.secao(n.sec), 120);
  estado.sujo = !!sujoJa; dlg.oninput = e => { if (!e.target.closest('#fol')) mexeu(); };
  // os botões não podem tirar o cursor do texto (no celular, o teclado fecharia)
  dlg.querySelectorAll('.fbar,.fesq,.fdir,.fbai').forEach(x => { x.onpointerdown = e => { if (e.pointerType === 'mouse' && e.target.closest('button')) e.preventDefault(); }; x.onmousedown = e => { if (e.target.closest('button')) e.preventDefault(); }; });
  $('#fpag').onclick = e => { if (e.target.id === 'fpag' || e.target.classList.contains('fcol')) { F.fim(); F.foco(); } };
  dlg.querySelector('.fcab .menu')?.addEventListener('click', e => { if (estado.sujo && e.target.closest('div>button[data-v]')) { e.stopPropagation(); say('Salve antes, para não perder o que você acabou de escrever.', 5000); } });
  const C = {
    des: () => F.desfazer(), ref: () => F.refazer(), h1: () => F.linha('# '), h2: () => F.linha('## '), h3: () => F.linha('### '),
    b: () => F.envolver('**', '**'), i: () => F.envolver('*', '*'), u: () => F.envolver('<u>', '</u>'), s: () => F.envolver('~~', '~~'), m: () => F.envolver('==', '=='), c: () => F.envolver('`', '`'),
    ul: () => F.linha('- '), ol: () => F.linha('1. '), tk: () => F.linha('- [ ] '), q: () => F.linha('> '), hr: () => F.inserir('---', true), eq: () => F.equacao(false), eqs: () => F.equacao(true), sair: () => F.sair(),
    link, num: numerar, refe: citarEq, cx: caixaNota, aud: somAqui, html: paginaHtml, yt: video, tab: () => tabela(null, t => F.inserir(t, true)), fig: () => nav.escolher('image/*', false, L => imagem(L[0])), desenho: () => Des.novo(nav.escolher, aberta),
    latex: () => { const d = $('#fdir'); d.hidden = !d.hidden; if (innerWidth > 900) localStorage.setItem('paperleaf-latex', d.hidden ? '0' : '1'); },
    dado: () => chaves(daNota()), gra: () => graficos(daNota(), 'Gráficos ' + (nota && daNota().length > 1 ? 'dos artigos desta nota' : soDeste)), tre: () => trechos(daNota()),
    gra2: () => outro ? arvore('Gráficos de outro artigo', 'fig') : say('Ainda não há outro artigo na biblioteca.'), dado2: () => outro ? arvore('Dados-chave de outro artigo', 'dado') : say('Ainda não há outro artigo na biblioteca.'),
  };
  dlg.onclick = e => { const b = e.target.closest('button'); if (!b || !F) return; if (b.dataset.c) C[b.dataset.c]?.(); else if (b.dataset.s) F.simbolo(b.dataset.s); };
  $('#es').onclick = tentar(async () => {
    const d = ler();
    if (dt) {
      const L = livro ? lerLivro() : undefined, t = d.t.trim() || (L && [L.cap, L.sec].filter(Boolean).pop()) || (L?.t) || 'Sem título';
      const r = await S.save({ ...(old || { id: uid(n.tipo === 'liv' ? 'v' : 'x'), criada: Date.now() }), k: n.tipo, tema: n.tema, t, md: d.md, livro: L }); fim(livro ? 'Nota de livro salva.' : 'Nota auxiliar salva.'); document.getElementById(r.k === 'liv' ? 'livros' : 'auxs')?.scrollIntoView({ block: 'nearest' }); return;
    }
    if (!nota) {
      const o = S.get(n.id), nm = d.t.replace(/\//g, '-').trim(), rep = (n.tipo === 'tec' ? S.tecs() : S.kids(o.pai || '')).some(x => x.id !== n.id && norm(x.t) === norm(nm));
      await S.patch(n.id, { md: d.md, t: nm && !rep ? nm : o.t }); fim(rep ? 'Texto salvo. O nome não mudou, porque já existe outro igual.' : 'Salvo.'); return;
    }
    const arts = [...new Set([...N.arts, ...refs(d.md)])], liga = arts.length > 1;
    const r = await S.save({ ...(old || { id: uid('n'), criada: Date.now() }), k: 'nota', arts, t: d.t.trim() || 'Sem título', md: d.md, rel: liga ? d.rel || undefined : undefined, fig: S.nkey(d.fig).toUpperCase() || undefined });
    await S.puxar(r); const a = arts[0], tv = (d.temaTxt || '').trim(), dif = tv && !T1.some(t => norm(S.path(t)) === norm(tv));
    if (dif && !T1.length) await S.porNoTema(a, await S.garantirTema(tv));
    const g = S.figDaNota(r); fim(liga ? `Salva. A nota aparece nos ${arts.length} artigos.` : g ? `Nota salva junto de ${g.n}.` : 'Nota salva.');
    if (dif && T1.length) mover(a, T1[0].id, tv);
  });
  if ((nota || dt) && !n.id && !n.t) $('#et').focus(); else if (innerWidth > 900) { F.fim(); F.foco(); }
}

// ---------- a que artigos a nota pertence ----------
function sobre() {
  const L = daNota(), liga = L.length > 1, T1 = S.temasDe(L[0]);
  $('#fres').innerHTML = `<span>${liga ? 'Liga ' + L.map(a => esc(curto(a))).join(' + ') : esc(curto(L[0])) + (N.fig ? ', gráfico ' + esc(N.fig) : '')}</span>`;
  $('#fcam').innerHTML = `<ul class="flig">${L.map(a => `<li><span>${rt(S.get(a).t)}</span>${L.length > 1 ? `<button type="button" class="lk" data-tira="${a}">Desligar</button>` : ''}</li>`).join('')}</ul><button type="button" id="fmais">Ligar a outro artigo</button><div class="f4"><span hidden></span>${liga ? `<label>Relação entre os artigos<select id="erel"><option value="">Sem dizer qual</option>${RELS.map(r => `<option${r === N.rel ? ' selected' : ''}>${r}</option>`).join('')}</select></label>` : `<label>Número do gráfico, se a nota for sobre um<input id="enf" autocomplete="off" value="${esc(N.fig || '')}"></label>`}<label>${liga ? "Tema do primeiro artigo" : "Tema do artigo"}<input id="etm" list="tl" autocomplete="off" placeholder="MEH-PPV / Filme" value="${esc(N.temaTxt)}"></label></div>${T1.length > 1 ? `<p class="s">Também está em: ${esc(T1.slice(1).map(S.path).join('; '))}</p>` : ''}${listaTemas()}`;
  const c = (id, k) => { const e = $('#' + id); if (e) e.oninput = () => { N[k] = e.value; }; }; c('erel', 'rel'); c('enf', 'fig'); c('etm', 'temaTxt');
  $('#fmais').onclick = () => arvore('Ligar a outro artigo', 'liga', a => { if (!daNota().includes(a)) { N.arts.push(a); estado.sujo = true; guardar(); } sobre(); });
  $('#fcam').querySelectorAll('[data-tira]').forEach(b => { b.onclick = () => { const a = b.dataset.tira; if (N.usa.includes(a)) { say('A nota usa um gráfico ou dado deste artigo. Tire da página primeiro.', 5000); return; } if (N.arts.length < 2 && !N.usa.length) return; N.arts = N.arts.filter(x => x !== a); estado.sujo = true; guardar(); sobre(); }; });
}

// ---------- as janelas pequenas ----------
function janela(html, larga) { pop.onclose = null; pop.oninput = null; pop.onclick = null; pop.className = larga ? 'larga' : ''; pop.innerHTML = html; if (!pop.open) pop.showModal(); pop.scrollTop = 0; }
const pronto = fn => { pop.close(); fn?.(); };
const CX = '<button type="button" id="kc">Cancelar</button>', liga = () => { $('#kc').onclick = () => pronto(() => F?.foco()); };

const link = () => janelaLink({ janela, pronto, CX, liga }, F.selecao(), { md: F.valor(), id: N.id }, x => F.inserir(x));

// ---------- áudio, página HTML, caixa e equações ----------
function somAqui() {
  let G = null, arq = null;
  janela(`<h2>Áudio na nota</h2><form id="sa"><div id="sag"></div><p class="s">Ou <button type="button" class="lk" id="sae">escolha um arquivo de áudio</button>. <span id="san"></span></p><label style="margin-top:10px">Nome, se quiser<input id="sat" autocomplete="off"></label><div class="bar end">${CX}<button class="pri" id="sai" disabled>Inserir na nota</button></div></form>`); liga();
  G = gravador($('#sag'), ok => { $('#sai').disabled = !ok; if (ok) { arq = null; $('#san').textContent = ''; } }); pop.onclose = e => { if (e.target === pop) { G.fechar(); pop.onclose = null; } };
  $('#sae').onclick = () => nav.escolher('audio/*', false, L => { arq = L[0]; $('#san').textContent = arq.name; $('#sai').disabled = false; });
  $('#sa').onsubmit = tentar(async () => {
    const x = arq ? { blob: arq, dur: await duracao(arq) } : G.pega(); if (!x) return; const nome = $('#sat').value.trim().replace(/[[\]]/g, ''), b = await S.putBlob(x.blob instanceof File ? new Blob([x.blob], { type: x.blob.type || 'audio/mpeg' }) : x.blob);
    pronto(() => F.inserir(`![${nome || 'Áudio'} ${tempo(x.dur)}](audio:${b})`, true));
  });
}
const duracao = f => new Promise(r => { const a = new Audio(), u = URL.createObjectURL(f), k = v => { URL.revokeObjectURL(u); r(Number.isFinite(v) ? v : 0); }; a.onloadedmetadata = () => k(a.duration); a.onerror = () => k(0); a.src = u; });
function paginaHtml() {
  let arq = null;
  janela(`<h2>Página HTML</h2><p class="s">Uma simulação ou um gráfico interativo. Ela roda isolada, só quando você tocar em Rodar.</p><form id="ph"><div class="bar" style="margin-top:12px"><button type="button" id="phe">Escolher um arquivo .html</button><span class="s" id="phn"></span></div><label style="margin-top:12px">Ou cole o código<textarea id="phc" style="min-height:120px" spellcheck="false" placeholder="&lt;!DOCTYPE html&gt;…"></textarea></label><label style="margin-top:10px">Nome<input id="pht" autocomplete="off" placeholder="Simulação"></label><div class="bar end">${CX}<button class="pri">Inserir na nota</button></div></form>`); liga();
  $('#phe').onclick = () => nav.escolher('text/html,.html,.htm', false, ([f]) => { if (!ehHtml(f)) { say('Escolha um arquivo .html'); return; } arq = f; $('#phn').textContent = f.name; $('#phc').value = ''; if (!$('#pht').value) $('#pht').value = f.name.replace(/\.[^.]+$/, ''); });
  $('#phc').oninput = () => { if ($('#phc').value.trim()) { arq = null; $('#phn').textContent = ''; } };
  $('#ph').onsubmit = tentar(async () => {
    const h = arq ? await arq.text() : $('#phc').value; if (!h.trim()) { say('Escolha um arquivo ou cole o código.'); return; }
    const nome = ($('#pht').value.trim() || (h.match(/<title[^>]*>([^<]+)</i) || [])[1]?.trim() || 'Simulação').replace(/[[\]]/g, ''), b = await S.putBlob(new Blob([h], { type: 'text/html' }));
    pronto(() => F.inserir(`![${nome}](html:${b})`, true));
  });
}
function caixaNota() {
  const q = F.selecao().trim();
  janela(`<h2>Caixa de nota</h2><p class="s">${q ? 'O trecho selecionado vai para dentro da caixa.' : 'Escolha o tipo e escreva dentro dela.'}</p><div class="cxs">${CAIXAS.map((t, i) => `<button type="button" data-k="${i}" style="--co:${t.color}">${icone(t, 20)}<span>${t.label}</span></button>`).join('')}</div><div class="bar end">${CX}</div>`); liga();
  pop.onclick = e => { const b = e.target.closest('[data-k]'); if (!b) return; const x = caixaMd(CAIXAS[b.dataset.k], q); pronto(() => F.inserir(x, true, q ? undefined : x.length)); };
}
const nomeLivre = () => { const t = F.valor(); for (let i = 1; ; i++) if (!t.includes('{eq' + i + '}')) return 'eq' + i; };
function numerar() {
  const p = F.cursor(), t = F.valor(), e = separadas(t).find(e => p >= e.a && p <= e.at + 2);
  if (!e) { F.inserir('$$\n\n\\eqn\n$$', true, 3); return; }
  if (e.n) say(`Esta já é a equação (${e.n}).`); else { F.inserirEm(e.at, (/\s$/.test(t.slice(0, e.at)) ? '' : ' ') + '\\eqn' + (t[e.at - 1] === '\n' ? '\n' : ' ')); say('Equação numerada.'); }
}
function citarEq() {
  const L = separadas(F.valor()); if (!L.length) { say('Esta nota ainda não tem equação separada. Crie uma com o botão $$.', 5000); return; }
  janela(`<h2>Citar equação</h2><p class="s">Toque na equação. A que ainda não tem número ganha um.</p><div class="opts">${L.map((e, i) => `<button type="button" class="gt eqo" data-e="${i}"><span>${rt('$$' + e.tex + '$$')}</span><b>${e.n ? '(' + e.n + ')' : 'sem número'}</b></button>`).join('')}</div><div class="bar end">${CX}</div>`); liga();
  pop.onclick = x => { const b = x.target.closest('[data-e]'); if (!b) return; const e = L[b.dataset.e], nome = e.label || nomeLivre(), nl = F.valor()[e.at - 1] === '\n'; pronto(() => { if (!e.label) F.inserirEm(e.at, (nl ? '' : ' ') + (e.n ? '' : '\\eqn ') + '\\label{' + nome + '}' + (nl ? '\n' : ' ')); F.inserir('\\eqref{' + nome + '}'); }); };
}

// ---------- de que livro é a nota ----------
const CL = [['t', 'Título do livro'], ['au', 'Autores, separados por ponto e vírgula'], ['ed', 'Edição'], ['isbn', 'ISBN'], ['pub', 'Editora'], ['y', 'Ano'], ['cap', 'Capítulo'], ['sec', 'Seção'], ['pg', 'Da página'], ['fim', 'Até a página']];
const camposLivro = l => `<details class="fdet" id="ldet"${l.t ? '' : ' open'}><summary><span id="lres"></span></summary><div id="fcam"><div class="bar"><button type="button" id="lesc">${l.doc ? 'Trocar o livro ou a seção' : 'Escolher um livro do Glaux'}</button><button type="button" id="labr"${l.doc ? '' : ' hidden'}>Abrir no Glaux</button></div><div class="f4">${CL.map(([k, r]) => `<label>${r}<input data-l="${k}" autocomplete="off" value="${esc(l[k] ?? '')}"></label>`).join('')}</div></div></details>`;
const lerLivro = () => { const L = { ...(N.livro || {}) }; dlg.querySelectorAll('[data-l]').forEach(i => { L[i.dataset.l] = i.value.trim() || undefined; }); return L; };
function ligaLivro() {
  const res = () => { N.livro = lerLivro(); $('#lres').textContent = [N.livro.t, S.refLivro(N.livro), S.parteLivro(N.livro)].filter(Boolean).join(' · ') || 'De que livro é esta nota?'; $('#labr').hidden = !N.livro.doc; };
  res(); $('#fcam').oninput = res; $('#labr').onclick = () => nav.link('leitor://' + N.livro.doc + '/' + (N.livro.key || ''));
  $('#lesc').onclick = () => escolherLivro(L => { dlg.querySelectorAll('[data-l]').forEach(i => { i.value = L[i.dataset.l] ?? ''; }); N.livro = L; res(); if (!$('#et').value.trim()) $('#et').value = L.sec || L.cap || ''; estado.sujo = true; guardar(); });
}
// escolhe o livro e o capítulo ou a seção pelo que o Leitor deste aparelho tem
export function escolherLivro(fn, aMao) {
  janela(`<h2>Livro do Glaux</h2><form id="lv"><div id="lvl" style="margin-top:12px"></div><div id="lvp"></div><div class="bar end">${aMao ? '<button type="button" id="lvm">Escrever os dados à mão</button>' : ''}${CX}<button class="pri" id="lvi" disabled>Usar</button></div></form>`, true); liga(); if (aMao) $('#lvm').onclick = () => pronto(aMao); let D = null;
  listaLeitor($('#lvl'), d => { D = d; $('#lvi').disabled = false; $('#lvp').innerHTML = `<div class="tbn" style="max-width:none;grid-template-columns:minmax(0,1fr) 110px 110px">${d.toc?.length ? `<label>Capítulo ou seção<select id="lvs"><option value="">Livro inteiro ou páginas ao lado</option>${opcoesToc(d)}</select></label>` : '<span class="s">Sem sumário: use as páginas.</span>'}<label>Da página<input id="lv1" type="number" min="1" max="${d.n}"></label><label>Até<input id="lv2" type="number" min="1" max="${d.n}"></label></div>`; }, d => d.k === 'pdf' || d.k === 'djvu');
  $('#lv').onsubmit = e => { e.preventDefault(); if (!D) return; const s = $('#lvs')?.value, L = { doc: D.i, fmt: D.k, t: D.t, au: D.au, ed: D.ed, isbn: D.isbn, pub: D.pub, y: D.y }; if (s) Object.assign(L, secaoDe(D, +s)); const a = $('#lv1').value, b = $('#lv2').value; if (a) { L.pg = a; L.key = chaveDaPagina(D, +a); } if (b) L.fim = b; for (const k in L) if (L[k] === undefined || L[k] === '') delete L[k]; pronto(() => fn(L)); };
}
// capítulo (nível 1) e seção em que a escolha está, com as páginas dela
function secaoDe(d, i) {
  const s = d.toc[i], o = { key: s[2], pg: s[3] ? String(s[3]) : '' }; let c = i; while (c > 0 && d.toc[c][1] > 1) c--;
  o.cap = d.toc[c][0]; if (c !== i) o.sec = s[0]; const f = d.toc.slice(i + 1).find(x => x[1] <= s[1]); const q = f ? f[3] - 1 : d.n; if (s[3] && q >= s[3]) o.fim = String(q); return o;
}
function video() {
  janela(`<h2>Vídeo do YouTube</h2><form id="yf"><label style="margin-top:10px">Cole o endereço do vídeo<input id="yu" required autocomplete="off" inputmode="url" placeholder="https://www.youtube.com/watch?v=…"></label><div id="yv" class="pv pre" style="margin-top:10px" hidden></div><div class="bar end">${CX}<button class="pri" id="yb" disabled>Inserir na nota</button></div></form>`); liga(); $('#yu').focus();
  const url = () => { const y = youtubeId($('#yu').value); return y ? 'https://www.youtube.com/watch?v=' + y.id + (y.t ? '&t=' + y.t : '') : ''; };
  $('#yu').oninput = () => { const u = url(); $('#yb').disabled = !u; $('#yv').hidden = !$('#yu').value.trim(); $('#yv').innerHTML = u ? md(u, true) : '<p class="s">Este não parece ser o endereço de um vídeo do YouTube.</p>'; };
  $('#yf').onsubmit = e => { e.preventDefault(); const u = url(); if (u) pronto(() => F.inserir(u, true)); };
}
// fotos de celular são grandes demais para sincronizar: reduz as que passam de 2000 px
export async function menor(f) {
  try {
    const b = await createImageBitmap(f), m = Math.max(b.width, b.height); if (m <= 2000 || f.type === 'image/gif') return f;
    const c = document.createElement('canvas'); c.width = Math.round(b.width * 2000 / m); c.height = Math.round(b.height * 2000 / m); c.getContext('2d').drawImage(b, 0, 0, c.width, c.height);
    return await new Promise(r => c.toBlob(x => r(x || f), f.type === 'image/png' ? 'image/png' : 'image/jpeg', 0.9));
  } catch (e) { return f; }
}
function imagem(f) {
  if (!f || !F) return; if (!f.type.startsWith('image/')) { say('Este arquivo não é uma imagem.'); return; }
  const u = URL.createObjectURL(f);
  janela(`<h2>Inserir figura</h2><form id="mg"><figure style="margin-top:10px"><img src="${u}" alt="" style="max-height:38vh"></figure><label style="margin-top:10px">Legenda, se quiser<input id="mgl" autocomplete="off"></label><div class="bar end">${CX}<button class="pri">Inserir na nota</button></div></form>`); liga(); $('#mgl').focus();
  $('#mg').onsubmit = tentar(async () => { const l = $('#mgl').value.trim().replace(/[[\]]/g, ''), b = await S.putBlob(await menor(f)); URL.revokeObjectURL(u); pronto(() => F.inserir(`![${l}](img:${b})`, true)); });
}

// ---------- tabela ----------
const semBarra = s => s.replace(/\$[^$\n]+\$/g, m => m.replace(/\\\|/g, '\\Vert ').replace(/\|/g, '\\vert '));
export function lerTabela(t) {
  const L = t.trim().split('\n').map(l => l.trim().replace(/^\||(?<!\\)\|$/g, '').split(/(?<!\\)\|/).map(c => c.trim().replace(/\\\|/g, '|')));
  return L.length < 2 ? null : [L[0], ...L.slice(2)].map(l => L[0].map((x, i) => l[i] ?? ''));
}
export const fazerTabela = G => { const l = r => '| ' + r.map(c => cell(semBarra(c.trim()))).join(' | ') + ' |'; return [l(G[0]), '|' + G[0].map(() => '---').join('|') + '|', ...G.slice(1).map(l)].join('\n'); };
function tabela(G, fn) {
  const nova = !G; let D = G || [['', '', ''], ['', '', ''], ['', '', '']]; const MC = 12, ML = 60;
  janela(`<h2>${nova ? 'Criar tabela' : 'Editar tabela'}</h2><form id="tb"><div class="tbn"><label>Colunas<input id="tc" type="number" inputmode="numeric" min="1" max="${MC}" value="${D[0].length}"></label><label>Linhas, sem contar o título<input id="tl2" type="number" inputmode="numeric" min="1" max="${ML}" value="${Math.max(1, D.length - 1)}"></label></div><div class="tbg" id="tg"></div><p class="s">A primeira linha é o título das colunas. Aceita $LaTeX$ e colar células do Excel. Enter vai para a célula de baixo.</p><div class="bar end">${CX}<button class="pri">${nova ? 'Gerar' : 'Atualizar'}</button></div></form>`, true); liga();
  const pega = () => $('#tg').querySelectorAll('input').forEach(i => { const [l, c] = i.dataset.k.split('.'); (D[l] ||= [])[c] = i.value; });
  const des = () => {
    const c = Math.min(MC, Math.max(1, +$('#tc').value || 1)), l = Math.min(ML, Math.max(1, +$('#tl2').value || 1)) + 1;
    $('#tg').innerHTML = `<div style="grid-template-columns:repeat(${c},minmax(104px,1fr))">${Array.from({ length: l }, (_, i) => Array.from({ length: c }, (_, j) => `<input data-k="${i}.${j}" autocomplete="off" aria-label="${i ? 'Linha ' + i : 'Título'}, coluna ${j + 1}"${i ? '' : ` class="tt" placeholder="Coluna ${j + 1}"`} value="${esc(D[i]?.[j] ?? '')}">`).join('')).join('')}</div>`;
  };
  const cel = (l, c) => $('#tg').querySelector(`[data-k="${l}.${c}"]`);
  des(); $('#tc').oninput = $('#tl2').oninput = e => { if (!e.target.value) return; pega(); des(); }; if (nova) $('#tc').select(); else cel(0, 0).focus();
  $('#tb').onkeydown = e => { if (e.key !== 'Enter' || !e.target.matches('input')) return; e.preventDefault(); if (!e.target.dataset.k) { cel(0, 0).focus(); return; } const [l, c] = e.target.dataset.k.split('.').map(Number); (cel(l + 1, c) || cel(0, c + 1) || $('#tb .pri')).focus(); };
  $('#tg').onpaste = e => {
    const t = e.clipboardData.getData('text/plain').replace(/\r/g, '').replace(/\n$/, ''), k = e.target.dataset.k; if (!k || !/[\t\n]/.test(t)) return; e.preventDefault(); pega();
    const [l, c] = k.split('.').map(Number), P = t.split('\n').map(x => x.split('\t')); P.forEach((r, i) => r.forEach((x, j) => { if (l + i <= ML && c + j < MC) (D[l + i] ||= [])[c + j] = x.trim(); }));
    $('#tc').value = Math.min(MC, Math.max(+$('#tc').value, c + Math.max(...P.map(r => r.length)))); $('#tl2').value = Math.min(ML, Math.max(+$('#tl2').value, l + P.length - 1)); des();
  };
  $('#tb').onsubmit = e => { e.preventDefault(); pega(); const c = +$('#tc').value || 1, l = (+$('#tl2').value || 1) + 1, Z = Array.from({ length: Math.min(l, ML + 1) }, (_, i) => Array.from({ length: Math.min(c, MC) }, (_, j) => D[i]?.[j] ?? '')); pronto(() => { fn(fazerTabela(Z)); F.foco(); }); };
}

// ---------- gráficos, trechos e dados ----------
const cartFig = f => `<button type="button" class="gf" data-f="${f.id}">${desenho(f)}<b>${esc(f.n)}${f.p ? ', ' + esc(S.pgn(f)) : ''}</b><span class="c2">${rt(f.cap)}</span></button>`;
function painelFigs(L, comNome) {
  return L.map(a => { const T = S.figsDe(a), g = T.filter(f => !f.auto), p = T.filter(f => f.auto); return T.length ? `${comNome ? `<h3>${rt(S.get(a).t)}</h3>` : ''}${g.length ? `<div class="gfs">${g.map(cartFig).join('')}</div>` : ''}${p.length ? `<p class="s" style="margin-top:12px">Cortados do PDF, ainda não guardados</p><div class="gfs">${p.map(cartFig).join('')}</div>` : ''}` : ''; }).join('') || '<p class="s" style="padding:14px 0">Nenhum gráfico guardado aqui ainda.</p>';
}
const porFig = id => { const f = S.get(id); pronto(() => F.inserir(`![${f.n.replace(/[[\]]/g, '')}](fig:${id})`, true)); };
const tocaFig = e => { const b = e.target.closest('[data-f]'); if (b) porFig(b.dataset.f); };
function graficos(L, titulo) { janela(`<h2>${titulo}</h2><p class="s">Toque em um gráfico para pôr na nota.</p><div class="opts">${painelFigs(L, L.length > 1)}</div><div class="bar end">${CX}</div>`, true); liga(); pop.onclick = tocaFig; }
function trechos(L) {
  const Q = L.flatMap(a => [...S.citasDe(a).map(d => ({ ...d, x: d.q, tipo: 'Citação-chave. ' })), ...S.trechosDe(a)]);
  janela(`<h2>Trechos</h2><p class="s">Toque em um trecho para pôr na nota como citação.</p><div class="opts">${Q.map(q => `<button type="button" class="gt" data-q="${q.id}">“${rt(q.x)}”<small>${q.tipo || ''}${esc(S.cita(q))}</small></button>`).join('') || '<p class="s" style="padding:14px 0">Nenhum trecho guardado ainda.</p>'}</div><div class="bar end">${CX}</div>`); liga();
  pop.onclick = e => { const b = e.target.closest('[data-q]'); if (!b) return; const q = S.get(b.dataset.q); pronto(() => F.inserir('> ' + (q.x || q.q).replace(/\n/g, '\n> ') + ` (${S.cita(q)})`, true)); };
}

const stem = t => norm(t).split(/[^a-z0-9]+/).filter(x => x.length > 3).map(x => x.slice(0, 6));
const linhaDado = (d, src) => `<label class="o" data-s="${esc(norm([d.g, d.v, d.u, d.c, d.q, S.get(d.art).t].join(' ')))}"><input type="checkbox" value="${d.id}"><span><b>${rt(d.g) || 'A completar'}${d.v ? ': ' + val(d) : ''}</b><small>${esc([d.c, src ? S.cita(d) : d.p && 'p. ' + d.p].filter(Boolean).join(', '))}</small>${d.q ? `<span class="qt">“${rt(d.q)}”</span>` : ''}</span></label>`;
const BDADO = '<button type="button" id="kt" disabled>Inserir como tabela</button><button type="button" class="pri" id="kg" disabled>Inserir no texto</button>';
function ligaDados() {
  const sel = () => [...pop.querySelectorAll('.o input:checked')].map(x => S.get(x.value));
  $('#kg').onclick = () => { const L = sel().map(tok); pronto(() => { F.limparComando(); const { a } = F.volta(); F.inserir((a && !/[\s(]$/.test(a) ? ' ' : '') + (L.length > 1 ? L.slice(0, -1).join(', ') + ' e ' + L.at(-1) : L[0])); }); };
  $('#kt').onclick = () => { const D = sel(); pronto(() => { F.limparComando(); F.inserir(mdTabela(D), true); }); };
  return () => { $('#kt').disabled = $('#kg').disabled = !sel().length; };
}
function chaves(scope) {
  const { a, b } = F.volta(), par = stem(a.slice(a.lastIndexOf('\n\n') + 1) + ' ' + b.split('\n\n')[0]);
  const D = S.dados().filter(d => scope.includes(d.art)), fit = d => { const g = stem(d.g); return g.length > 0 && g.filter(x => par.includes(x)).length * 2 > g.length; }, H = D.filter(fit);
  janela(`<h2>Dados-chave</h2><input id="kf" type="search" aria-label="Filtrar dados-chave" placeholder="Filtrar por grandeza, valor ou condição"><div class="opts">${H.length ? `<section><h3>Combinam com este parágrafo</h3>${H.map(d => linhaDado(d, 1)).join('')}</section>` : ''}${scope.map(a => [a, D.filter(d => d.art === a && !H.includes(d))]).filter(x => x[1].length).map(([a, L]) => `<section><h3>${rt(S.get(a).t)}</h3>${L.map(d => linhaDado(d)).join('')}</section>`).join('') || (H.length ? '' : '<p class="s" style="padding:14px 0">Nenhum dado-chave nestes artigos ainda.</p>')}</div><div class="bar end">${CX}${BDADO}</div>`); liga();
  const upd = ligaDados();
  pop.oninput = e => { if (e.target.id === 'kf') { const w = norm(e.target.value).split(/\s+/); pop.querySelectorAll('.o').forEach(o => { o.hidden = !w.every(x => o.dataset.s.includes(x)); }); pop.querySelectorAll('.opts section').forEach(x => { x.hidden = !x.querySelector('.o:not([hidden])'); }); } else upd(); };
}

// ---------- árvore para escolher outro artigo: primeiro os do mesmo tema, depois todos ----------
// tipo: 'fig' | 'dado' | 'liga' (só escolher o artigo; aí vale o fn)
export function arvore(titulo, tipo, fn, principal) {
  const base = principal ? [principal] : N ? (N.tipo === 'nota' ? daNota().slice(0, 1) : N.arts) : [], fora = principal || (N?.tipo === 'nota' ? base[0] : '');
  const ja = N ? daNota() : base, ok = a => a !== fora && !(tipo === 'liga' && ja.includes(a)), g = S.get;
  const conta = a => { if (tipo === 'liga') return ''; const n = tipo === 'fig' ? S.figsDe(a).length : S.dadosDe(a).length; return n ? tipo === 'fig' ? pl(n, 'gráfico', 'gráficos') : pl(n, 'dado-chave', 'dados-chave') : tipo === 'fig' ? 'sem gráficos' : 'sem dados-chave'; };
  const art = a => `<button type="button" class="ga" data-x="${a}"><span>${rt(g(a).t)}</span><small>${esc([curto(a), conta(a), N && ja.includes(a) ? 'já ligado' : ''].filter(Boolean).join(' · '))}</small></button>`;
  const temas = N?.tm ? [g(N.tm)] : [...new Set(base.flatMap(a => S.temasDe(a)))], abertos = new Set(temas.flatMap(t => { const r = []; for (let p = t; p; p = p.pai && g(p.pai)) r.push(p.id); return r; }));
  const no = t => { const D = S.arts().filter(a => ok(a.id) && (a.temas || []).includes(t.id)).map(a => a.id), K = S.kids(t.id), n = S.artsDoTema(t).filter(ok).length; return `<details${abertos.has(t.id) ? ' open' : ''}><summary>${esc(t.t)}<small>${n}</small></summary><div class="ram">${K.map(no).join('')}${D.map(art).join('') || (K.length ? '' : '<p class="s">Nenhum outro artigo aqui.</p>')}</div></details>`; };
  // subtemas irmãos também são "o mesmo tema"; os do próprio subtema vêm antes
  const raiz = t => t.pai && g(t.pai) ? raiz(g(t.pai)) : t, familia = N?.tm ? temas : [...new Set(temas.map(raiz))];
  const mesmo = [...new Set([...temas, ...familia].flatMap(t => S.artsDoTema(t)))].filter(ok), sem = S.arts().map(a => a.id).filter(a => ok(a) && !S.temasDe(a).length);
  const lista = () => `<h3>${N?.tm ? 'Deste tema' : 'Do mesmo tema'}${temas.length ? `<small> ${esc(familia.map(S.path).join('; '))}</small>` : ''}</h3>${mesmo.map(art).join('') || `<p class="s">${temas.length ? 'Nenhum outro artigo neste tema.' : 'Este artigo ainda não tem tema.'}</p>`}<h3>Todos os temas</h3>${S.kids('').map(no).join('') || '<p class="s">Nenhum tema ainda.</p>'}${sem.length ? `<details><summary>Sem tema<small>${sem.length}</small></summary><div class="ram">${sem.map(art).join('')}</div></details>` : ''}`;
  janela(`<h2>${titulo}</h2><div class="arv${tipo === 'liga' ? ' so' : ''}" id="arv"><div class="arl"><input id="kf" type="search" aria-label="Procurar em todos os artigos" placeholder="Procurar em todos os artigos"><div class="art" id="art">${lista()}</div></div>${tipo === 'liga' ? '' : '<div class="ard" id="ard"><p class="s" style="padding:14px 0">Escolha um artigo na lista.</p></div>'}</div><div class="bar end"><button type="button" id="kv" hidden>Outro artigo</button>${CX}${tipo === 'dado' ? BDADO : ''}</div>`, true); liga();
  const upd = tipo === 'dado' ? ligaDados() : null, volta = () => { $('#arv').classList.remove('viu'); $('#kv').hidden = true; }; $('#kv').onclick = volta;
  pop.oninput = e => {
    if (e.target.id !== 'kf') { upd?.(); return; }
    const w = norm(e.target.value).split(/\s+/).filter(Boolean);
    $('#art').innerHTML = !w.length ? lista() : S.arts().filter(a => ok(a.id)).filter(a => { const s = norm([a.t, S.autores(a), a.j, a.y, a.doi, ...S.temasDe(a.id).map(S.path)].join(' ')); return w.every(x => s.includes(x)); }).slice(0, 80).map(a => art(a.id)).join('') || '<p class="s" style="padding:14px 0">Nenhum artigo encontrado.</p>';
  };
  pop.onclick = e => {
    const b = e.target.closest('[data-x]'); if (!b) { tocaFig(e); return; } const a = b.dataset.x;
    if (tipo === 'liga') { pronto(() => fn(a)); return; }
    pop.querySelectorAll('.ga').forEach(x => x.setAttribute('aria-pressed', x.dataset.x === a));
    $('#ard').innerHTML = `<h3>${rt(g(a).t)}</h3>` + (tipo === 'fig' ? painelFigs([a]) : S.dadosDe(a).map(d => linhaDado(d)).join('') || '<p class="s" style="padding:14px 0">Nenhum dado-chave neste artigo ainda.</p>'); $('#ard').scrollTop = 0;
    $('#arv').classList.add('viu'); $('#kv').hidden = false; upd?.();
  };
}

export function abrirNota(id, sec) {
  const n = S.notas().find(x => x.id === id); if (n) { editor({ tipo: 'nota', ...n, sec }); return; }
  const x = S.get(id); if (x && (x.k === 'aux' || x.k === 'liv') && S.vivo(id)) editor({ ...x, tipo: x.k, arts: S.artsDoTema(S.get(x.tema)), sec });
}
export const notaDoTema = (tipo, tema, o = {}) => editor({ tipo, tema, arts: S.artsDoTema(S.get(tema)), t: '', md: '', ...o }, !!(o.md || o.livro));
export const ligar = id => { if (!S.arts().some(a => a.id !== id)) { say('Adicione outro artigo primeiro.'); return; } arvore('Ligar a qual artigo?', 'liga', a => editor({ tipo: 'nota', arts: [id, a], t: '', md: '' }), id); };
// nota aberta agora, para receber o que é arrastado; salvar por fora (antes de trocar de página)
export const aberta = () => F && dlg.open ? { F, N, md: F.valor() } : null;
export async function salvarAberta() { if (!F || !dlg.open) return true; if (!estado.sujo) return true; await $('#es').onclick(); return !dlg.open; }
export function recuperar(r) {
  if (!r || (r.id && !S.vivo(r.id)) || (r.tema && !S.vivo(r.tema))) return false;
  r.arts = (r.arts || []).filter(S.vivo); if (r.tipo === 'nota' && !r.arts.length) return false;
  editor(r, true); nav.rascunho(r); say('Este texto não tinha sido salvo da última vez.', 6000); return true;
}
