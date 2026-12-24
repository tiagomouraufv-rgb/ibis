// As telas: início (abas), tema, técnica, artigo, lixeira. Cada função devolve o HTML; os toques são tratados em app.js.
import * as S from './store.js';
import { esc, norm, pl, dia, quando, tempo } from './util.js';
import { md as mdBase, rt, pvw } from './md.js';
import { secao as suplSec } from './supl.js';

// onde o usuário está; as escolhas de aba e ordem não vão para o Drive
export const V = { view: 'home', id: '', ht: 'temas', hs: 'm', tab: 'meu', tt: 'revisao', gf: '', gs: false, ft: 'meus', con: 'cita', sort: 'c', flt: '', open: '', listas: null, carregando: false };

const A = (a, v, rot, cls = 'lk', mais = '') => `<button class="${cls}" data-a="${a}"${v === undefined ? '' : ` data-v="${esc(v)}"`}${mais}>${rot}</button>`;
export const val = d => esc([d.v, d.u].filter(Boolean).join(' '));
export const desenho = (f, alt) => f.b ? `<img data-b="${f.b}" alt="${esc(alt ?? f.n + '. ' + String(f.cap || '').slice(0, 140))}">` : '<span class="imgx">Sem imagem</span>';
// a mesma imagem, que abre em tela cheia quando tocada
export const ampliar = (f, alt) => f.b ? `<button type="button" class="zm" data-a="ver" data-v="${f.id}" title="Ver em tela cheia">${desenho(f, alt)}</button>` : desenho(f, alt);
const solta = (b, l, alt = l) => `<button type="button" class="zm" data-a="ver" data-v="b:${b}" data-l="${esc(l)}" title="Ver em tela cheia"><img data-b="${b}" alt="${esc(alt || 'Figura')}"></button>`;
export const audio = n => n.voz ? `<audio controls preload="none" data-b="${n.voz.b}" aria-label="Nota de voz, ${tempo(n.voz.dur)}"></audio>` : '';
const tags = t => t?.length ? `<div class="tags">${t.map(x => `<span>${esc(x)}</span>`).join('')}</div>` : '';
const pag = r => esc(S.pgn(r));
const menu = itens => `<div class="menu"><button data-a="menu" aria-expanded="false">Mais</button><div hidden>${itens.filter(Boolean).map(([a, v, r, c]) => `<button data-a="${a}" data-v="${esc(v)}"${c ? ` class="${c}"` : ''}>${r}</button>`).join('')}</div></div>`;

// Markdown com gráficos e dados-chave vivos. previa: os links não funcionam (está dentro do editor)
export function md(src, previa, mais) {
  return mdBase(src, { ...mais,
    fig: (id, l) => {
      const f = S.get(id); if (!f || f.z || f.del) return `(${esc(l || 'gráfico')}: apagado)`;
      return `<span class="mdfig">${ampliar(f)}<small>${esc(f.n)}${f.p ? ', ' + pag(f) : ''}. ${rt(f.cap)} (${esc(S.autoresCurto(S.get(f.art) || {}))})</small></span>`;
    },
    img: (b, l) => `<span class="mdfig">${solta(b, l)}${l ? `<small>${rt(l)}</small>` : ''}</span>`,
    dado: (id, l) => {
      const d = S.get(id); if (!d || d.z || d.del) return esc(l) + ' (dado apagado)';
      const c = esc(S.cita(d)), v = d.v ? val(d) : esc(l);
      return `${v} (${previa ? `<span class="ck">${c}</span>` : d.src ? `<button class="lk" data-a="leitor" data-v="${d.id}" title="Ver o trecho no Leitor">${c}</button>` : `<button class="lk" data-a="art" data-v="${d.art}" data-to="dados">${c}</button>`})`;
    },
  });
}

// ---------- post-its ----------
export const aqui = () => (V.view === 'art' ? 'art:' : V.view === 'tema' ? 'tema:' : 'tec:') + V.id;
// partes da página que existem sempre: é a uma delas que o post-it solto fica preso
export function partes() {
  if (V.view === 'art') return ['topo', 'abs', 'breve', 'notas', 'ligadas', 'conectados', 'dados', 'tecnicas', 'graficos', 'trechos', 'suplementar', 'comentarios', 'l-cita', 'l-citado', 'l-ler'];
  if (V.view === 'tema') return ['topo', 'rasc', 'artigos', 'auxs', 'livros', 'dtema', ...(S.kids(V.id).length ? [] : ['graficos'])];
  return V.view === 'tec' ? ['topo', 'oque', 'artigos', 'graficos'] : [];
}
const solto = p => !!p.pos && partes().includes(p.pos.s);
const PEN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M4 20l1-4L16 5l3 3L8 19z"/></svg>';
const pit = (p, cls = '') => `<div class="pit${cls}" data-pid="${p.id}"><div class="pgrip" tabindex="0" role="button" aria-label="Mover o post-it: arraste ou use as setas"><i></i><button class="ped" data-a="pit" data-v="${p.id}" aria-label="Editar post-it">${PEN}</button></div><button class="ptx" data-a="pit" data-v="${p.id}">${rt(p.x)}</button></div>`;
const pits = on => { const L = S.posts().filter(p => p.em === aqui() && !solto(p) && (p.pos ? 'topo' : p.on) === on); return L.length ? `<div class="pits">${L.map(p => pit(p)).join('')}</div>` : ''; };
export const soltos = () => ['art', 'tema', 'tec'].includes(V.view) ? S.posts().filter(p => p.em === aqui() && solto(p)).map(p => pit(p, ' solto')).join('') + `<button class="colar" data-a="pit" aria-label="Colar um post-it aqui" title="Colar um post-it aqui"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 4h16v10l-6 6H4zM14 20v-6h6M9 10h6M12 7v6"/></svg></button>` : '';

// ---------- início ----------
const HT = [['temas', 'Temas'], ['revistas', 'Revistas'], ['autores', 'Autores'], ['tecnicas', 'Técnicas'], ['todos', 'Todos']];
const ADD = A('novoArt', undefined, 'Adicionar artigo', 'pri');
export function home() {
  const k = V.ht, abas = `<nav class="tabs" aria-label="Organizar por"><div class="w" role="tablist">${HT.map(([v, n]) => `<button role="tab" data-a="ht" data-v="${v}" aria-selected="${v === k}">${n}</button>`).join('')}</div></nav>`;
  const T = S.arts();
  if (!T.length && !S.temas().length && k !== 'tecnicas') return abas + `<section class="w sec" style="padding-bottom:56px"><div class="vazio"><h2>Sua biblioteca começa aqui</h2><p>Adicione um artigo pelo DOI: o título, os autores, a revista e o abstract vêm prontos. Ou envie um artigo aberto no Leitor de Pesquisa, com os trechos e gráficos que você escolher.</p><div class="bar">${ADD}${A('ntema', '', 'Criar um tema', '')}${A('ir', 'config', 'Ligar o Google Drive', '')}</div></div></section>`;
  if (k === 'temas') {
    const sem = T.filter(a => !S.temasDe(a.id).length).length, ult = T.map(a => a.id).sort((p, q) => S.mexido(q) - S.mexido(p)).slice(0, 5);
    return abas + `<section class="w sec"><div class="hd"><h1 style="margin:0">Temas</h1><div class="bar">${A('ntema', '', 'Novo tema', '')}${ADD}</div></div>${S.kids('').length ? cartoes(S.kids('')) : '<p class="s">Nenhum tema ainda. Um tema é uma pasta com artigos, dados-chave lado a lado e a nota de revisão.</p>'}</section>
<section class="w sec alist"><div class="hd"><h2>Mexidos por último</h2>${sem ? A('semTema', undefined, pl(sem, 'artigo sem tema', 'artigos sem tema'), '') : ''}</div>${linhas(ult)}</section>`;
  }
  if (k === 'tecnicas') return abas + `<section class="w sec" style="padding-bottom:56px"><div class="hd"><h1 style="margin:0">Técnicas</h1>${A('ntec', undefined, 'Nova técnica', 'pri')}</div>${S.tecs().length ? `<ul class="list alist">${S.tecs().map(t => `<li><button class="row" data-a="tec" data-v="${t.id}"><span><h3>${esc(t.t)}</h3><span class="c2">${pvw(t.md) || 'Ainda sem explicação.'}</span></span><small>${pl(S.usosDe(t.id).length, 'artigo', 'artigos')}</small></button></li>`).join('')}</ul>` : '<p class="s">Guarde aqui a sua explicação de cada técnica experimental. Ela fica ligada aos artigos que a usam.</p>'}</section>`;
  if (k === 'todos') return abas + `<section class="w sec alist"><div class="hd"><h1 style="margin:0">Todos os artigos</h1><div class="bar"><select id="hs" aria-label="Mostrar">${[['m', 'Mexidos por último'], ['y', 'Mais recentes'], ['t', 'Título, de A a Z'], ['s', 'Sem tema']].map(([v, n]) => `<option value="${v}"${V.hs === v ? ' selected' : ''}>${n}</option>`).join('')}</select>${ADD}</div></div><div id="hl">${todosLista()}</div></section>`;
  return abas + `<section class="w sec alist" style="padding-bottom:56px"><div class="hd"><h1 style="margin:0">${k === 'revistas' ? 'Revistas' : 'Autores'}</h1>${ADD}</div>${grupos(k)}</section>`;
}
export function todosLista() {
  const k = V.hs === 's' ? 'm' : V.hs, L = S.arts().filter(a => V.hs !== 's' || !S.temasDe(a.id).length).map(a => a.id), g = S.get;
  return linhas(L.sort((p, q) => k === 't' ? g(p).t.localeCompare(g(q).t, 'pt') : k === 'y' ? (g(q).y || 0) - (g(p).y || 0) : S.mexido(q) - S.mexido(p)));
}
function grupos(k) {
  const m = new Map(), por = (c, n, o, i) => { if (!m.has(c)) m.set(c, { n, o, L: [] }); const x = m.get(c); if (n.length > x.n.length) x.n = n; if (!x.L.includes(i)) x.L.push(i); };
  for (const a of S.arts()) {
    if (k === 'revistas') { const j = a.j || 'Sem revista'; por(norm(j), j, a.j ? norm(j) : '~', a.id); }
    else for (const x of a.au || []) { const f = typeof x === 'string' ? x : x.f, g = typeof x === 'string' ? '' : x.g || ''; if (f) por(norm(f) + '|' + norm(g).slice(0, 1), S.nomeAutor(x), norm(f + ' ' + g), a.id); }
  }
  return [...m.values()].sort((a, b) => a.o.localeCompare(b.o, 'pt')).map(x => `<details${k === 'revistas' ? ' open' : ''}><summary>${esc(x.n)}<small>${pl(x.L.length, 'artigo', 'artigos')}</small></summary>${linhas(x.L.sort((p, q) => (S.get(q).y || 0) - (S.get(p).y || 0)))}</details>`).join('');
}
const guardados = a => S.figsDe(a).filter(f => !f.auto);
function cartoes(T) {
  return `<div class="ths">${T.map(t => {
    const L = S.artsDoTema(t), K = S.kids(t.id), F = L.map(a => guardados(a).find(f => f.b)).filter(Boolean).slice(0, 2);
    return `<button class="th" data-a="tema" data-v="${t.id}">${F.length ? `<span class="mini">${F.map(f => desenho(f, '')).join('')}</span>` : ''}<h3>${esc(t.t)}</h3><p>${K.length ? 'Subtemas: ' + esc(K.map(x => x.t).join(', ')) : pvw(t.md, 160) || 'Ainda sem nota de revisão.'}</p><small>${pl(L.length, 'artigo', 'artigos')}, ${pl(L.reduce((n, a) => n + guardados(a).length, 0), 'gráfico', 'gráficos')}</small></button>`;
  }).join('')}</div>`;
}
function linhas(L) {
  return `<ul class="list">${L.map(i => {
    const a = S.get(i), T = S.temasDe(i); let mv = '';
    if (V.view === 'tema') { const o = S.fam(S.get(V.id)).find(x => (a.temas || []).includes(x.id)); mv = `<div class="mv"><small>${o.id === V.id ? '' : 'No subtema ' + esc(o.t) + '. '}</small><button class="lk" data-a="mover" data-v="${i}" data-de="${o.id}">Mover ou indexar</button></div>`; }
    return `<li><button class="row" data-a="art" data-v="${i}"><span><h3>${rt(a.t)}</h3>${V.view === 'tema' ? '' : `<span>${pvw(a.brief) || '<span class="s">Ainda sem nota breve.</span>'}</span>`}<small>${esc(S.autoresCurto(a))}${a.j ? ', ' + esc(a.j) : ''}${T.length && V.view === 'home' ? '. Em: ' + esc(T.map(S.path).join('; ')) : ''}</small></span><small>${esc(a.y)}</small></button>${mv}</li>`;
  }).join('') || `<li class="s" style="padding:16px 4px">${V.view === 'home' ? (S.arts().length ? 'Todos os artigos já têm tema.' : 'Nenhum artigo ainda.') : 'Nenhum artigo neste tema ainda.'}</li>`}</ul>`;
}

// ---------- tema ----------
const vb = d => !d.v && d.g && d.c ? '—' : !d.v ? A('dado', d.id, 'Completar') : d.src ? `<button class="lk" data-a="leitor" data-v="${d.id}" title="Ver o trecho no Leitor" aria-label="${val(d)}, ver o trecho no Leitor">${val(d)}</button>` : val(d);
export function porGrandeza(D) {
  const m = new Map(); for (const d of D) { const k = norm((d.g || '').trim()); m.has(k) ? m.get(k).push(d) : m.set(k, [d]); }
  return [...m.values()].sort((a, b) => !a[0].g - !b[0].g || b.length - a.length);
}
const legenda = f => `<figcaption><b>${esc(f.n)}</b>${f.p ? ', ' + pag(f) : ''}. ${rt(f.cap)}</figcaption>`;
export function tema() {
  const t = S.get(V.id), L = S.artsDoTema(t), K = S.kids(t.id), D = S.dados().filter(d => L.includes(d.art)), F = K.length ? [] : figsDoTema(t), k = V.tt === 'graficos' && K.length ? 'revisao' : V.tt, up = [];
  for (let q = t.pai && S.get(t.pai); q; q = q.pai && S.get(q.pai)) up.unshift(q);
  const X = S.tecs().map(q => [q, S.usosDe(q.id).filter(u => L.includes(u.art)).length]).filter(x => x[1]);
  return `<div class="w sec" id="topo"><nav class="path" aria-label="Caminho">${A('ir', 'home', 'Início')}${up.map(q => `<span>/</span>${A('tema', q.id, esc(q.t))}`).join('')}</nav><div class="hd" style="margin:6px 0"><h1 style="margin:0">${esc(t.t)}</h1><div class="bar">${A('pit', '', 'Post-it', '')}${A('ntema', t.id, 'Novo subtema', '')}${menu([['copiarLink', t.id, 'Copiar link desta página'], ['aoLado', t.id, 'Abrir ao lado'], ['novaJanela', t.id, 'Abrir em nova janela'], ['lugar', t.id, 'Mudar nome ou lugar'], ['copiaTema', t.id, 'Cópia do tema em .zip'], ['baixarMd', t.id, 'Baixar a página em .md'], ['baixarBib', t.id, 'Baixar as referências em .bib'], ['hist', t.id, 'Histórico de edições'], ['apagar', t.id, 'Apagar o tema', 'dan']])}</div></div><p class="s">${pl(L.length, 'artigo', 'artigos')}</p>${pits('topo')}${K.length ? pits('graficos') : ''}${K.length ? `<div class="chips"><span class="s">Subtemas</span>${K.map(q => A('tema', q.id, `${esc(q.t)} (${S.artsDoTema(q).length})`, '')).join('')}</div>` : ''}${X.length ? `<div class="chips"><span class="s">Técnicas usadas</span>${X.map(([q, k]) => A('tec', q.id, `${esc(q.t)} (${k})`, '')).join('')}</div>` : ''}</div>
<nav class="tabs" aria-label="Partes do tema" style="margin-top:28px"><div class="w" role="tablist">${[['revisao', 'Revisão'], ['dados', `Dados-chave (${D.length})`], ...(K.length ? [] : [['graficos', `Gráficos (${F.length})`]])].map(([v, n]) => `<button role="tab" data-a="tt" data-v="${v}" aria-selected="${v === k}">${n}</button>`).join('')}</div></nav>
${k === 'dados' ? `<section class="w sec" id="dtema" style="padding-bottom:56px"><div class="hd"><h2>Dados-chave lado a lado</h2><div class="bar">${D.length ? A('tabela', undefined, 'Levar a tabela para a nota de revisão', '') : ''}${L.length ? A('dado', '', 'Novo dado', 'pri') : ''}</div></div>${pits('dtema')}${D.length ? `<p class="s">Clique em um valor para ver o trecho no Leitor.</p><table><thead><tr><th scope="col">Valor</th><th scope="col">Condição</th><th scope="col">Artigo</th></tr></thead>${porGrandeza(D).map(G => `<tbody><tr class="grp"><th colspan="3" scope="rowgroup">${rt(G[0].g) || 'A completar'}</th></tr>${G.map(d => `<tr><td class="v">${vb(d)}</td><td>${rt(d.c)}${d.g || !d.q ? '' : `<span class="qt">“${rt(d.q)}”</span>`}</td><td><button class="lk" data-a="art" data-v="${d.art}" data-to="dados">${rt(S.get(d.art).t)}</button><br><small>${d.p ? pag(d) + '. ' : ''}</small><button class="lk" style="font-size:14px" data-a="dado" data-v="${d.id}" aria-label="Editar o dado ${val(d)}">Editar</button></td></tr>`).join('')}</tbody>`).join('')}</table>` : '<p class="s">Os dados-chave dos artigos deste tema aparecem juntos aqui.</p>'}</section>` : k === 'graficos' ? galeria(F) : `<div class="low"><div class="w two"><section id="rasc"><div class="hd"><h2>Nota de revisão</h2><div class="bar">${t.md ? A('lerInteira', t.id, 'Abrir em janela inteira', '') : ''}${A('rascunho', undefined, 'Editar', 'pri')}</div></div>${pits('rasc')}<div class="draft${t.md ? ' jan' : ''}"${t.md ? ' tabindex="0" role="region" aria-label="Nota de revisão"' : ''}>${t.md ? md(t.md) : '<p class="s">Escreva aqui a revisão do tema e ponha os gráficos e dados à medida que precisar deles.</p>'}</div></section><section class="alist" id="artigos"><div class="hd"><h2>Artigos</h2><div class="bar">${A('escolherArts', undefined, 'Escolher artigos', '')}${A('novoArt', t.id, 'Adicionar', '')}</div></div>${linhas(L)}</section></div></div>${doTema(t.id)}`}`;
}
// abaixo da nota de revisão: as notas auxiliares e, ao lado, as notas de livro
const cartaoNota = (n, mais = '') => `<button class="note" data-a="nota" data-v="${n.id}"><h3>${esc(n.t)}</h3>${mais}<p>${pvw(n.md)}</p><small>${dia(n.up)}</small></button>`;
function doTema(id) {
  const X = S.auxDe(id), B = S.livDe(id);
  return `<div class="w cols sec" style="padding-bottom:56px"><section id="auxs"><div class="hd"><h2>Notas auxiliares</h2>${A('novaAux', id, 'Nova nota', 'pri')}</div>${pits('auxs')}${X.map(n => cartaoNota(n)).join('') || '<p class="s">Contas, ideias e rascunhos que apoiam a revisão deste tema.</p>'}</section><section id="livros"><div class="hd"><h2>Notas de livro</h2>${A('novoLiv', id, 'Nova nota de livro', 'pri')}</div>${pits('livros')}${B.map(n => cartaoNota(n, `<span class="lvr">${LIVRO}<span><b>${esc(n.livro?.t)}</b>${esc([S.refLivro(n.livro || {}), S.parteLivro(n.livro || {})].filter(Boolean).join(' · '))}</span></span>`) + (n.livro?.doc ? `<p class="s" style="margin:-4px 0 14px 18px">${A('livLeitor', n.id, 'Abrir no Leitor')}</p>` : '')).join('') || '<p class="s">Notas ligadas a um capítulo ou a uma seção de um livro que está no Leitor. No Leitor, use “IA” e escolha “Paperleaf (nota de livro)”.</p>'}</section></div>`;
}
const LIVRO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v15H6.5A1.5 1.5 0 0 0 5 19.5zM5 19.5A1.5 1.5 0 0 0 6.5 21H19v-3M9 7h6"/></svg>';
// a aba de gráficos existe só na menor coleção (tema sem subtema): todos os gráficos, artigo por artigo, para achar um artigo pela figura
const figsDoTema = t => { const L = new Set(S.artsDoTema(t)); return S.figs().filter(f => f.b && L.has(f.art)); };
function galeria(F) {
  const n = F.filter(f => !f.auto).length;
  return `<section class="w sec" id="graficos" style="padding-bottom:56px">${pits('graficos')}${F.length ? `<div class="tool"><input id="gflt" type="search" aria-label="Filtrar os gráficos" placeholder="Filtrar por legenda, título ou autor" value="${esc(V.gf)}">${n && n < F.length ? `<select id="gsel" aria-label="Mostrar"><option value="">Todos os gráficos</option><option value="1"${V.gs ? ' selected' : ''}>Só os que eu guardei</option></select>` : ''}</div><div id="gal">${galLista()}</div>` : '<p class="s">Os gráficos dos artigos deste tema aparecem aqui, separados por artigo.</p>'}</section>`;
}
export function galLista() {
  const w = norm(V.gf).split(/\s+/).filter(Boolean), F = figsDoTema(S.get(V.id)), soMeus = V.gs && F.some(f => !f.auto), m = new Map();
  for (const f of F) {
    const a = S.get(f.art), s = w.length ? norm([f.n, f.cap, (f.tags || []).join(' '), a.t, S.autores(a), a.y].join(' ')) : '';
    if ((soMeus && f.auto) || !w.every(x => s.includes(x))) continue;
    m.has(f.art) ? m.get(f.art).add(f.id) : m.set(f.art, new Set([f.id]));
  }
  return [...m].sort((p, q) => S.get(p[0]).t.localeCompare(S.get(q[0]).t, 'pt', { sensitivity: 'base', ignorePunctuation: true, numeric: true })).map(([id, X]) => {
    const a = S.get(id), L = S.figsDe(id).filter(f => X.has(f.id));
    return `<section class="gart"><h3><button class="lk" data-a="art" data-v="${id}">${rt(a.t)}</button></h3><small>${esc([S.autoresCurto(a), a.j, a.y].filter(Boolean).join(', '))}</small><div class="gal">${L.map(f => `<figure>${ampliar(f)}<figcaption>${esc(f.n)}${f.p ? ', ' + pag(f) : ''}</figcaption></figure>`).join('')}</div></section>`;
  }).join('') || '<p class="s">Nenhum gráfico com esse filtro.</p>';
}

// ---------- cover letter ----------
export const temCarta = a => !!(a.carta && (a.carta.md || a.carta.im?.length));
function cartaSec(a) {
  if (!temCarta(a)) return '';
  const { md: t = '', im = [] } = a.carta;
  return `<section class="carta" id="carta"><div class="hd"><h2>Cover letter</h2>${A('carta', a.id, 'Editar')}</div>${im.length ? `<div class="cims">${im.map(x => solta(x.b, x.n, 'Cover letter, ' + x.n)).join('')}</div>` : ''}${t ? `<div class="draft${t.length > 600 ? ' corta' : ''}">${md(t)}</div>${t.length > 600 ? A('lerCarta', a.id, 'Ler inteira') : ''}` : ''}</section>`;
}

// ---------- técnica ----------
export function tec() {
  const t = S.get(V.id), U = S.usosDe(t.id), F = S.figs().filter(f => f.tec === t.id && !f.auto);
  return `<div class="w sec" id="topo"><nav class="path" aria-label="Caminho">${A('ir', 'home', 'Início')}<span>/</span>${A('ir', 'home/tecnicas', 'Técnicas')}</nav><div class="hd" style="margin:6px 0"><h1 style="margin:0">${esc(t.t)}</h1><div class="bar">${A('pit', '', 'Post-it', '')}${menu([['copiarLink', t.id, 'Copiar link desta página'], ['aoLado', t.id, 'Abrir ao lado'], ['novaJanela', t.id, 'Abrir em nova janela'], ['baixarMd', t.id, 'Baixar a página em .md'], ['hist', t.id, 'Histórico de edições'], ['apagar', t.id, 'Apagar a técnica', 'dan']])}</div></div><p class="s">${U.length ? 'Usada em ' + pl(U.length, 'artigo', 'artigos') : 'Nenhum artigo usa esta técnica ainda'}</p>${pits('topo')}</div>
<div class="low" style="margin-top:24px"><div class="w two"><section id="oque"><div class="hd"><h2>O que é</h2>${A('edTec', t.id, 'Editar', 'pri')}</div>${pits('oque')}<div class="draft">${t.md ? md(t.md) : '<p class="s">Escreva aqui a sua explicação da técnica. Ela aparece em todos os artigos que a usam.</p>'}</div></section><section id="artigos"><div class="hd"><h2>Artigos que usam</h2></div>${U.map(u => `<div class="uso"><button class="lk" data-a="art" data-v="${u.art}" data-to="tecnicas">${rt(S.get(u.art).t)}</button><small>${esc([u.c, u.p && 'p. ' + u.p].filter(Boolean).join(', '))}</small></div>`).join('') || '<p class="s">Adicione a técnica na página de um artigo.</p>'}</section></div></div>
<section class="w sec" id="graficos" style="padding-bottom:56px"><div class="hd"><h2>Gráficos feitos com ela</h2></div><div class="figs">${F.map(f => `<figure>${ampliar(f)}${legenda(f)}<button class="lk s" data-a="art" data-v="${f.art}" data-to="graficos">${rt(S.get(f.art).t)}</button><br>${A('comparar', f.id, 'Comparar')}</figure>`).join('') || '<p class="s">Os gráficos em que você indicar esta técnica aparecem aqui.</p>'}</div></section>`;
}

// ---------- artigo ----------
export const CON = [['cita', 'Cita este artigo', S.citadoNaBib], ['citado', 'Citados por este artigo', S.citaNaBib], ['eu', 'Conectados por mim', S.conectadosPorMim]];
const origem = n => (n.de === 'Leitor' ? 'Veio do Leitor' : n.voz ? 'Gravada aqui' : 'Escrita aqui') + ', ' + dia(n.criada || n.up);
export function art() {
  const id = V.id, a = S.get(id), h = S.oa(id), N = S.notas(), own = N.filter(n => n.arts.length < 2 && n.arts[0] === id && !S.figDaNota(n) && !S.ehComentario(n)), lk = N.filter(n => n.arts.length > 1 && n.arts.includes(id));
  const L = S.laters().filter(l => l.art === id), C = S.comentariosDe(id).filter(n => !S.figDaNota(n)), G = CON.map(([k, n, fn]) => [k, n, fn(id)]), con = G.find(g => g[0] === V.con)[2];
  const meta = [a.vol && a.vol + (a.num ? '(' + a.num + ')' : ''), a.pp].filter(Boolean).join(', ');
  return `<div class="w top"><div id="topo">${A('voltar', undefined, 'Voltar')}<h1 style="margin-top:6px">${rt(a.t)}</h1><div class="meta"><span>${esc(S.autores(a)) || 'Sem autores'}</span><span>${esc([a.j, meta, a.y].filter(Boolean).join(', '))}</span>${h ? `<span><strong>${h.c}</strong> ${h.c === 1 ? 'citação' : 'citações'} em ${dia(h.at)}</span>` : ''}${a.doi ? A('doi', a.doi, 'Página da revista') : ''}${A('abrirLeitor', id, 'Abrir no Leitor')}${temCarta(a) ? '' : A('carta', id, 'Adicionar cover letter')}${A('pit', '', 'Colar post-it')}${menu([['copiarLink', id, 'Copiar link desta página'], ['aoLado', id, 'Abrir ao lado'], ['novaJanela', id, 'Abrir em nova janela'], ['editArt', id, 'Editar dados do artigo'], ['baixarMd', id, 'Baixar a página em .md'], ['baixarZip', id, 'Baixar em .zip, com as figuras'], ['copiarBib', id, 'Copiar referência em BibTeX'], ['hist', id, 'Histórico de edições'], ['apagar', id, 'Apagar o artigo', 'dan']])}</div><div class="chips"><span class="s">Temas</span>${S.temasDe(id).map(t => A('tema', t.id, esc(S.path(t)), '')).join('')}${A('escolherTemas', id, S.temasDe(id).length ? 'Mudar' : 'Escolher')}</div>${pits('topo')}</div>${cartaSec(a)}
<section class="abs" id="abs"><h2>Abstract</h2><p>${rt(a.abs) || 'Sem abstract.'}</p><div class="act">${A('abs', id, a.abs ? 'Editar abstract' : 'Adicionar abstract')}${A('cita', '', 'Nova citação-chave')}</div>${pits('abs')}${citasSec(id)}</section>
<section class="mine brief" id="breve"><small>Minha nota breve</small><p>${rt(a.brief) || 'Ainda sem nota breve.'}</p>${A('breve', id, 'Editar')}</section></div>
<nav class="tabs" aria-label="Partes da página"><div class="w" role="tablist">${[['meu', 'Meu material'], ['com', 'Comentários (' + C.length + ')'], ['cita', 'Cita' + (h ? ' (' + h.refs.length + ')' : '')], ['citado', 'Citado por' + (h ? ' (' + h.c + ')' : '')], ['ler', 'Ler depois (' + L.length + ')']].map(([k, n]) => `<button role="tab" data-a="tab" data-v="${k}" aria-selected="${V.tab === k}">${n}</button>`).join('')}</div></nav>
${V.tab === 'com' ? comentariosSec(C) : V.tab !== 'meu' ? `<section class="w sec" id="l-${V.tab}" style="min-height:50vh">${ferramentas(id)}<div id="lst">${lista()}</div></section>` : `<div class="low"><div class="w cols tri"><section id="notas"><div class="hd"><h2>Minhas notas</h2><div class="bar">${A('gravar', id, 'Gravar áudio', '')}${A('novaNota', id, 'Nova nota', 'pri')}</div></div>${pits('notas')}${own.map(n => `${n.voz ? audio(n) : ''}<button class="note" data-a="nota" data-v="${n.id}">${n.fig ? `<span class="rel">Espera o gráfico ${esc(n.fig)}</span>` : ''}<h3>${esc(n.t)}</h3><p>${pvw(n.md)}</p><small>${origem(n)}</small></button>`).join('') || '<p class="s">Nenhuma nota ainda.</p>'}</section>
<section id="ligadas"><div class="hd"><h2>Ligadas a outros artigos</h2>${A('ligar', id, 'Ligar', '', ' aria-label="Ligar a outro artigo"')}</div>${ligadas(id, lk)}</section>
<section class="con" id="conectados"><div class="hd" style="min-height:44px"><h2>Artigos conectados</h2></div><div class="gd" role="tablist" aria-label="Tipo de conexão">${G.map(([k, n, l]) => `<button role="tab" data-a="con" data-v="${k}" aria-selected="${V.con === k}"><span>${n}</span><span>${l.length}</span></button>`).join('')}</div><ul>${con.map(o => `<li>${A('espiar', o, rt(S.get(o).t))}<small>${V.con === 'eu' ? pl(S.compartilham(id, o).length, 'nota em comum', 'notas em comum') : esc([S.get(o).j, S.get(o).y].filter(Boolean).join(', '))}</small></li>`).join('') || `<li class="s">${V.con === 'eu' ? 'Aparece aqui quando você juntar este artigo com outro em uma nota.' : h ? 'Aparece aqui quando o outro artigo entrar na biblioteca.' : 'Abra a aba “Cita” e toque em Atualizar para o app saber quem cita quem.'}</li>`}</ul></section></div></div>
${dadosSec(id)}${tecsSec(id)}${figsSec(id)}${trechosSec(id)}${suplSec(id, A, pits('suplementar'))}`}`;
}
// tema por tema, os outros artigos um embaixo do outro; os que têm nota em comum vêm antes, com a nota
function ligadas(id, lk) {
  const T = S.temasDe(id), vistos = new Set(), com = a => lk.filter(n => n.arts.includes(a));
  const item = a => { const r = S.get(a), N = com(a); vistos.add(a); return `<li${N.length ? ' class="tem"' : ''}>${A('art', a, rt(r.t))}<small>${esc([S.autoresCurto(r), r.y].filter(Boolean).join(', '))}</small>${N.map(n => `<button class="note" data-a="nota" data-v="${n.id}"><span class="rel">${esc(n.rel || 'Ligação')}</span><h3>${esc(n.t)}</h3><p>${pvw(n.md, 160)}</p></button>`).join('')}</li>`; };
  const grupo = (cab, L) => `<section><h3>${cab}<small>${L.length}</small></h3>${L.length ? `<ul>${L.sort((a, b) => !com(a).length - !com(b).length || S.get(a).t.localeCompare(S.get(b).t, 'pt')).map(item).join('')}</ul>` : '<p class="s">Nenhum outro artigo neste tema.</p>'}</section>`;
  const h = T.map(t => grupo(A('tema', t.id, esc(S.path(t))), S.artsDoTema(t).filter(a => a !== id))).join('');
  const fora = [...new Set(lk.flatMap(n => n.arts))].filter(a => a !== id && !vistos.has(a));
  return h || fora.length ? `<div class="jan lgs" tabindex="0" role="region" aria-label="Artigos ligados, por tema">${h}${fora.length ? grupo(T.length ? 'De outros temas' : 'Sem tema em comum', fora) : ''}</div>` : '<p class="s">Escolha um tema para este artigo, ou use Ligar para juntar dois artigos em uma nota.</p>';
}
function dadosSec(id) {
  const D = S.dadosDe(id);
  return `<section class="w sec" id="dados"><div class="hd"><h2>Dados-chave</h2>${A('dado', '', 'Novo dado', 'pri')}</div>${pits('dados')}${D.length ? `<table><thead><tr><th scope="col">Grandeza</th><th scope="col">Valor</th><th scope="col">Condição</th><th scope="col">Página</th></tr></thead><tbody>${D.map(d => `<tr><th scope="row"><button class="lk" data-a="dado" data-v="${d.id}" aria-label="Editar ${esc(d.g || 'dado sem nome')}">${rt(d.g) || 'Completar'}</button>${d.q ? `<small class="qt" style="font-weight:400">“${rt(d.q)}”</small>` : ''}</th><td class="v">${vb(d)}</td><td>${rt(d.c)}</td><td>${S.doSup(d) ? pag(d) : esc(d.p)}</td></tr>`).join('')}</tbody></table>` : '<p class="s">Marque um valor ou uma condição no Leitor com “Dado-chave” (#) e ele aparece aqui. Também dá para anotar à mão em “Novo dado”.</p>'}</section>`;
}
function tecsSec(id) {
  return `<section class="w sec" id="tecnicas"><div class="hd"><h2>Técnicas experimentais</h2>${A('usoTec', '', 'Adicionar técnica', 'pri')}</div>${pits('tecnicas')}${S.tecsDe(id).map(u => `<div class="uso"><b>${esc(u.tec.t)}</b><span>${rt([u.c, u.p && 'p. ' + u.p].filter(Boolean).join(', ')) || 'Sem detalhes deste artigo.'}</span><div class="act">${A('verTec', u.t, u.tec.md ? 'Rever a técnica' : 'Escrever a explicação')}${A('usoTec', u.t, 'Editar neste artigo')}</div></div>`).join('') || '<p class="s">Adicione as técnicas que o artigo usou. A sua explicação de cada uma fica a um clique daqui.</p>'}</section>`;
}
const notasFig = f => S.notasDaFig(f).map(n => `${n.voz ? audio(n) : ''}<button class="gn mine" data-a="nota" data-v="${n.id}"><small>${S.ehComentario(n) ? 'Seu comentário no Leitor' : 'Sua nota'}${n.p ? ', ' + pag(n) : ''}</small><p>${pvw(n.md) || esc(n.t)}</p></button>`).join('');
const cartao = (f, au) => `<figure id="fig-${f.id}">${ampliar(f)}${legenda(f)}${au ? '' : (f.tec && S.vivo(f.tec) ? `<p class="s">Técnica: ${A('verTec', f.tec, esc(S.get(f.tec).t))}</p>` : '') + tags(f.tags) + (f.note ? `<div class="mine att"><small>Sua nota, feita no Leitor</small><p>${rt(f.note)}</p></div>` : '') + notasFig(f) + pits('f:' + f.id)}<div class="act">${au ? (f.auto ? A('guardarFig', f.id, 'Guardar nas minhas') : '<span class="s">Já está nas suas</span>') : A('figTec', f.id, f.tec ? 'Mudar técnica' : 'Indicar técnica') + A('comparar', f.id, 'Comparar')}${A('revisar', f.id, 'Revisar corte')}${A('editFig', f.id, 'Editar legenda')}${f.src ? A('leitor', f.id, 'Ver na página') : ''}${A('apagar', f.id, 'Apagar')}</div></figure>`;
function figsSec(id) {
  const T = S.figsDe(id), F = T.filter(f => !f.sup), X = T.filter(f => f.sup), mine = F.filter(f => !f.auto), P = F.filter(f => f.pdf), au = V.ft === 'auto', L = au ? P : mine;
  return `<section class="w sec" id="graficos"><div class="hd"><h2>Gráficos</h2><div class="bar">${A('recorteLeitor', id, 'Recorte manual', 'pri')}${A('importarFigs', id, 'Importar figuras', '')}</div></div>${pits('graficos')}<div class="ftabs" role="tablist"><button role="tab" data-a="ft" data-v="meus" aria-selected="${!au}">Os que eu guardei (${mine.length})</button><button role="tab" data-a="ft" data-v="auto" aria-selected="${au}">Cortados do PDF (${P.length})</button></div>${au ? '<p class="s" style="margin-bottom:18px">O Leitor cortou estas figuras e copiou as legendas. Confira antes de citar.</p>' : ''}<div class="figs">${L.map(f => cartao(f, au)).join('') || (au ? '<p class="s">No Leitor, abra o artigo e use “Enviar ao Paperleaf”: ele corta as figuras do PDF e copia as legendas.</p>' : '<p class="s">Nada aqui ainda. Envie um recorte pelo Leitor, guarde um dos cortados do PDF ou importe uma imagem.</p>')}</div>${X.length ? `<h3 class="supt" id="figsup">Do material suplementar (${X.length})</h3><div class="figs">${X.map(f => cartao(f, false)).join('')}</div>` : ''}</section>`;
}
const linkCom = n => n ? A('nota', n.id, n.voz && !n.md ? 'Ouvir o comentário' : 'Ver o comentário') : '';
function trechosSec(id) {
  const G = S.porCategoria(id).filter(g => g.L.length);
  return `<section class="w sec" id="trechos"><div class="hd"><h2>Trechos</h2>${A('trecho', '', 'Novo trecho', '')}</div>${pits('trechos')}${G.length ? `<div class="cats">${G.map(g => `<section style="--cor:${g.cor}" data-cat="${g.id}"><h3>${g.nome}<small>${g.L.length}</small></h3>${g.L.map(q => `<div class="tre"><blockquote>“${rt(q.x)}”</blockquote><small>${pag(q)}</small>${tags(q.tags)}${q.note ? `<div class="mine att"><small>Sua nota</small><p>${rt(q.note)}</p></div>` : ''}<div class="act">${q.src ? A('leitor', q.id, 'Ver na página') : ''}${q.com ? linkCom(q.com) : linkCom(S.comentarioDe(q)) + A('trecho', q.id, 'Editar')}</div></div>`).join('')}</section>`).join('')}</div>` : '<p class="s">Envie um trecho pelo Leitor ou escreva um aqui.</p>'}</section>`;
}
// frases marcadas com ## no Leitor (ou escritas aqui): em destaque, logo abaixo do abstract
function citasSec(id) {
  const L = S.citasDe(id);
  return L.length ? `<div class="citas" id="citas"><h2>Citações-chave</h2>${L.map(d => `<div class="tre"><blockquote>“${rt(d.q)}”</blockquote><div class="act"><small>${pag(d)}</small>${d.src ? A('leitor', d.id, 'Ver na página') : ''}${linkCom(S.comentarioDe(d))}${A('cita', d.id, 'Editar')}</div></div>`).join('')}</div>` : '';
}
// notas feitas dentro do PDF, no Leitor. O título que veio de lá é o começo do próprio texto: não precisa aparecer duas vezes
const repete = n => { const t = norm(n.t).replace(/…$/, '').trim(); return !!t && norm(n.md).replace(/^[#>*\-\s]+/, '').startsWith(t); };
function comentariosSec(C) {
  const cat = n => S.CATS.find(c => c[0] && c[0] === n.cat);
  return `<div class="low" style="min-height:50vh"><section class="w" id="comentarios"><p class="s" style="margin-bottom:18px">O que você anotou dentro do PDF, no Leitor, na ordem das páginas. Os comentários sobre um gráfico ficam embaixo dele, em Meu material.</p>${C.length ? `<div class="coms">${C.map(n => `<div class="com"${cat(n) ? ` style="--cor:${cat(n)[2]}"` : ''}>${n.q ? `<blockquote>“${rt(n.q)}”</blockquote>` : ''}${n.voz ? audio(n) : ''}<button class="note" data-a="nota" data-v="${n.id}">${repete(n) ? '' : `<h3>${rt(n.t)}</h3>`}<p>${pvw(n.md, 900)}</p><small>${[pag(n), cat(n)?.[1], n.fig && 'espera o gráfico ' + esc(n.fig), dia(n.criada || n.up)].filter(Boolean).join(', ')}</small></button>${n.src ? A('leitor', n.id, 'Ver na página') : ''}</div>`).join('')}</div>` : '<p class="s">Nenhum comentário ainda. Eles chegam quando você exporta o artigo pelo Leitor ou marca “Enviar ao Paperleaf” na nota.</p>'}</section></div>`;
}
// ---------- cita, citado por, ler depois ----------
const RF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 6.3M20 4v7h-7"/></svg>';
function ferramentas(id) {
  const at = V.listas?.at;
  return `<div class="tool"><input id="flt" type="search" aria-label="Filtrar a lista" placeholder="Filtrar por título ou autor" value="${esc(V.flt)}"><select id="srt" aria-label="Ordenar"><option value="c"${V.sort === 'c' ? ' selected' : ''}>Mais citados</option><option value="y"${V.sort === 'y' ? ' selected' : ''}>Mais recentes</option></select><button class="ref${V.carregando ? ' busy' : ''}" data-a="atualizar" data-v="${id}"${V.carregando ? ' disabled' : ''}>${RF}Atualizar</button><span class="s">${V.carregando ? 'Buscando no OpenAlex…' : at ? 'Atualizado em ' + dia(at) : 'Ainda não buscado neste aparelho'}</span></div>`;
}
export function daLista() {
  if (V.tab === 'ler') return S.laters().filter(l => l.art === V.id);
  return V.listas?.[V.tab] || [];
}
export const chave = x => x.w || x.doi || x.id;
export function lista() {
  const w = norm(V.flt), T = daLista(), L = T.filter(x => norm(x.t + ' ' + S.autores(x)).includes(w)).sort((p, q) => (Number(q[V.sort]) || 0) - (Number(p[V.sort]) || 0)), h = S.oa(V.id);
  const parcial = V.tab === 'citado' && h && T.length && T.length < h.c ? `<p class="s" style="margin-bottom:12px">Mostro ${T.length} dos ${h.c}: os 100 mais citados e os 100 mais novos.</p>` : '';
  return parcial + `<ul class="list">${L.map(x => {
    const k = chave(x), n = S.naBib(x), l = S.get(S.idLater(V.id, x)), dep = l && !l.del && !l.z, op = V.open === k;
    return `<li><button class="row" data-a="abrirLinha" data-v="${esc(k)}" aria-expanded="${op}"><span>${rt(x.t)}${n ? '<span class="badge">Na biblioteca</span>' : ''}${x.novo ? '<span class="badge new">Novo</span>' : ''}${dep && V.tab !== 'ler' ? '<span class="badge">Ler depois</span>' : ''}</span><small>${esc(x.y)}</small></button>${op ? `<div class="det"><small>${esc(S.autores(x))}. ${esc([x.j, x.y].filter(Boolean).join(', '))}.${x.c !== undefined ? ` <b>${pl(x.c, 'citação', 'citações')}</b>` : ''}</small><p>${x.abs === undefined ? 'Buscando o abstract…' : rt(x.abs) || 'O portal não trouxe o abstract deste artigo.'}</p>${dep && V.tab === 'ler' ? `<small>Marcado ${x.de === 'Leitor' ? 'no Leitor' : 'aqui no Paperleaf'}</small>` : ''}<div class="act">${x.doi ? A('doi', x.doi, 'Página da revista') : ''}<button class="lk" data-a="depois" data-v="${esc(k)}">${dep ? 'Tirar de Ler depois' : 'Ler depois'}</button>${n ? A('art', n, 'Abrir a página dele') : `<button class="lk" data-a="adicionar" data-v="${esc(k)}">Adicionar à biblioteca</button>`}</div></div>` : ''}</li>`;
  }).join('') || `<li class="s" style="padding:16px 4px">${T.length ? 'Nada com esse filtro.' : V.tab === 'ler' ? 'Marque “Ler depois” em um artigo das abas ao lado.' : V.listas ? 'O OpenAlex não tem nada nesta lista.' : 'Toque em Atualizar para buscar.'}</li>`}</ul>`;
}

// ---------- lixeira ----------
const nomeDe = r => r.k === 'art' ? rt(r.t) : r.k === 'tema' ? esc(S.path(r)) : S.ehCita(r) ? '“' + pvw(r.q, 160) + '”' : r.k === 'dado' ? esc(r.g || 'Dado') + (r.v ? ': ' + val(r) : '') : r.k === 'fig' ? esc(r.n) + '. ' + pvw(r.cap, 120) : r.k === 'trecho' ? '“' + pvw(r.x, 160) + '”' : r.k === 'post' ? pvw(r.x, 160) : r.k === 'later' ? rt(r.t) : esc(r.t);
export function lixeira() {
  const L = S.lixeira();
  return `<div class="w sec" style="padding-bottom:64px"><nav class="path">${A('ir', 'config', 'Configurações')}</nav><h1 style="margin-top:6px">Lixeira</h1><p class="s" style="margin-bottom:20px">O que você apaga fica aqui por 30 dias e depois sai sozinho. Não dá para apagar antes.</p><ul class="list">${L.map(r => `<li><div class="row"><span><small>${S.ehCita(r) ? 'Citação-chave' : S.TIPOS[r.k]}${r.art && S.get(r.art)?.t ? ', ' + pvw(S.get(r.art).t, 70) : ''}</small><br>${nomeDe(r)}<br><small>Apagado em ${quando(r.del)}. ${S.diasQueFaltam(r) === 1 ? 'Falta 1 dia' : 'Faltam ' + S.diasQueFaltam(r) + ' dias'}.</small></span>${A('restaurar', r.id, 'Restaurar', '')}</div></li>`).join('') || '<li class="s" style="padding:16px 4px">A lixeira está vazia.</li>'}</ul></div>`;
}
