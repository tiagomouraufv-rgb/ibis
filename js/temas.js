// Temas do Curso: cada projeto do Curso é um tema, com página inicial, e cada pasta é uma página.
// Nada foi convertido: é o mesmo registro de projeto, com campos a mais. Biblioteca e Pessoal continuam com projetos e pastas.
//   tema:   resumo, capa, nota (texto que é a nota inicial)
//   página: pg_<id>_resumo, _est (0 a preparar, 1 em preparo, 2 pronta), _aula, _et (etiquetas), _ord
//   pit_<id>: post-it (temapits.js) · del_<id>: página apagada (para ela não voltar de outro aparelho)
// Cada campo tem o seu horário na sincronização: mexer em duas páginas em dois aparelhos não perde nada.
// As notas são textos comuns do app (com nota: 1), presos à página como qualquer documento.
import * as S from './store.js';
import { db } from './db.js';
import { h, clear, icon, btn, toast, modal, popMenu, promptBox, confirmBox, uid, downloadBlob } from './util.js';
import { renderMarkdown, displays, tasks, toggleTask } from './md.js';
import { hydrate } from './embeds.js';
import { criarFolha } from './folha.js';
import { createTextDoc, seguirLink } from './textdoc.js';
import { storeImage, pickImageFile } from './notebook.js';
import { openBriefing } from './dialogs.js';
import { vaultZip } from './obsidian.js';
import { pickDocument } from './picker.js';
import { levarProjeto, indexar } from './partes.js';
import { Pits, listaPits } from './temapits.js';

export const SITUACAO = ['A preparar', 'Em preparo', 'Pronta'];
const MIME_PAG = 'application/x-glaux-pagina';
const pl = (n, um, varios) => n + ' ' + (n === 1 ? um : varios);
const ordem = new Intl.Collator('pt-BR', { sensitivity: 'base', numeric: true });
const campo = (p, f, k) => p['pg_' + f + '_' + k];
const camposDe = (p, f) => Object.keys(p).filter(k => k.startsWith('pg_' + f + '_'));

// a página de cima. Se ela sumiu, ou se dois aparelhos puseram uma dentro da outra, a página sobe para o começo do tema
function deCima(p, f) {
  const por = new Map(p.folders.map(x => [x.id, x])), vistos = new Set(); let x = f;
  while (x && !vistos.has(x.id)) { vistos.add(x.id); x = por.get(x.parent); }
  return por.has(f.parent) && !(x && x.id === f.id && [...vistos].sort()[0] === f.id) ? f.parent : null;
}
// páginas de um tema (ou de dentro de uma página), na ordem escolhida; sem ordem, alfabética
export const paginas = (p, pai = null) => (p.folders || []).filter(f => deCima(p, f) === pai)
  .sort((a, b) => (campo(p, a.id, 'ord') ?? 1e9) - (campo(p, b.id, 'ord') ?? 1e9) || ordem.compare(a.name, b.name));
const abaixo = (p, id) => [id, ...paginas(p, id).flatMap(f => abaixo(p, f.id))];
const caminho = (p, id) => { const c = []; let f = (p.folders || []).find(x => x.id === id); while (f && c.length < 40) { c.unshift(f); const c1 = deCima(p, f); f = p.folders.find(x => x.id === c1); } return c; };
const paginaDe = (p, d) => { const f = (d.pfolders || {})[p.id]; return f && (p.folders || []).some(x => x.id === f) ? f : null; };
const curta = (t, cls = 't-md') => h('div.' + cls, { html: renderMarkdown(t || '') });

// ---------- capas: desenhos em linha dourada ----------
const semente = s => [...String(s)].reduce((a, c) => a + c.charCodeAt(0), 0);
function capa(p) {
  const k = (p.capa ?? semente(p.id)) % 4; let g = '';
  if (k === 0) { for (const y of [95, 165]) for (let r = 14; r < 560; r += 17) g += `<circle cx="420" cy="${y}" r="${r}" opacity="${(1 - r / 620).toFixed(2)}"/>`; g += '<path d="M420 0V84M420 106V154M420 176V260" stroke-width="7"/>'; }
  else if (k === 1) { for (let i = 0; i < 9; i++) g += `<ellipse cx="560" cy="130" rx="${60 + i * 26}" ry="${24 + i * 11}" transform="rotate(${-24 + i * 6} 560 130)" opacity="${(1 - i * .09).toFixed(2)}"/>`; g += '<circle cx="560" cy="130" r="15" fill="#D1AC3C"/>'; }
  else if (k === 2) { for (let x = 0; x < 11; x++) for (let y = 0; y < 6; y++) { const a = 330 + x * 46 + y * 20, b = 16 + y * 46; g += `<circle cx="${a}" cy="${b}" r="6" fill="#D1AC3C"/><path d="M${a} ${b}h46M${a} ${b}l20 46"/>`; } }
  else for (let i = 0; i < 16; i++) g += `<path d="M300 ${10 + i * 16}q80 ${-46 + i * 3} 160 0t160 0t180 0" opacity="${(.3 + i * .04).toFixed(2)}"/>`;
  return h('div.t-capa', { 'aria-hidden': 'true', html: `<svg viewBox="0 0 800 260" preserveAspectRatio="xMaxYMid slice"><g fill="none" stroke="#D1AC3C" stroke-width="1.6">${g}</g></svg>` });
}

// árvore aberta ou fechada: vale para este aparelho
const ramos = { ler() { try { return new Set(JSON.parse(localStorage.getItem('glaux-ramos') || '[]')); } catch (e) { return new Set(); } }, por(s) { try { localStorage.setItem('glaux-ramos', JSON.stringify([...s])); } catch (e) {} } };
const vista = { get v() { try { return localStorage.getItem('glaux-vista') || 'lista'; } catch (e) { return 'lista'; } }, set v(x) { try { localStorage.setItem('glaux-vista', x); } catch (e) {} } };

export class Temas {
  constructor(lib) {
    this.lib = lib; this.ed = null; this.abertas = new Map(); this.topo = 0;
    // a mesma nota mudou fora daqui (nuvem, desfazer, tela cheia ao lado)
    const chegou = d => { if (d && this.ed && d.id === this.ed.id && !this.meu && !this.ed.sujo) this.ed.folha.receber(d.md || ''); };
    S.on('docRemote', chegou); S.on('docs', chegou);
  }
  get ligado() { return this.lib.area === 'curso' && this.lib.view.startsWith('projeto:'); }
  get pid() { return this.lib.view.slice(8); }
  get fid() { return this.lib.folderOf === this.pid ? this.lib.folder : null; }
  get lugar() { return this.ligado ? { pid: this.pid, fid: this.fid, aba: this.lib.ptab } : undefined; }   // para o botão voltar
  get chave() { const l = this.lib; return [l.view, this.fid, l.ptab, l.q].join('|'); }

  async tema(id) { return (await S.projects()).find(p => p.id === (id || this.pid)); }
  // muda o tema a partir do que está gravado agora
  async muda(fn, id) { await this.fechar(); const p = await this.tema(id); if (!p) return null; await fn(p); return S.saveProject(p); }

  // atras: veio do botão voltar, não entra de novo no histórico
  async ir(pid, fid = null, aba = 'docs', atras = false) {
    await this.fechar();
    const l = this.lib;
    if (!atras && !l.app.split) history.pushState({ screen: 'library', tema: { pid, fid, aba } }, '');
    Object.assign(l, { view: 'projeto:' + pid, folder: fid, folderOf: pid, ptab: aba, q: '' });
    l.nav.classList.remove('open');
    if (fid) { const p = await this.tema(pid), s = ramos.ler(); s.add(pid); if (p) caminho(p, fid).slice(0, -1).forEach(f => s.add(f.id)); ramos.por(s); }
    await l.renderNav(); await l.renderMain();
  }
  async irCurso() { await this.fechar(); this.feita = null; const l = this.lib; Object.assign(l, { view: 'todos', folder: null, q: '' }); await l.renderNav(); await l.renderMain(); }
  // botão voltar: sobe um nível. Falso quando já está no Curso
  async subir() {
    if (!this.ligado) return;
    const p = await this.tema(), f = p && (p.folders || []).find(x => x.id === this.fid);
    if (f) await this.ir(p.id, f.parent || null); else await this.irCurso();
  }

  // ---------- barra lateral ----------
  arvore(nav, temas) {
    const l = this.lib, ab = ramos.ler();
    nav.append(h('div.navhead', h('span', 'TEMAS'), btn('plus', '', () => this.novoTema(), { iconOnly: true, title: 'Novo tema', cls: 'ibtn small' })));
    const ramo = (p, f, nv) => {
      const id = f ? f.id : p.id, filhas = paginas(p, f ? f.id : null), aqui = this.ligado && this.pid === p.id && (this.fid || null) === (f ? f.id : null);
      nav.append(h('div.t-ramo', { style: { paddingLeft: nv * 14 + 'px' } },
        filhas.length ? h('button.t-seta', { type: 'button', 'aria-expanded': String(ab.has(id)), 'aria-label': 'Páginas de ' + (f || p).name, onclick: () => { const s = ramos.ler(); s.has(id) ? s.delete(id) : s.add(id); ramos.por(s); l.renderNav(); } }, icon('fwd', 16)) : h('span.t-seta'),
        h('button.navitem', { type: 'button', 'aria-pressed': String(aqui), onclick: () => this.ir(p.id, f ? f.id : null) }, f ? null : icon('library', 18), h('span.grow', (f || p).name))));
      if (ab.has(id)) for (const x of filhas) ramo(p, x, nv + 1);
    };
    for (const p of temas) ramo(p, null, 0);
  }

  async novoTema() {
    const nome = h('input', { type: 'text', placeholder: 'Ex.: Óptica Física' }), res = h('textarea', { rows: 3, placeholder: 'Do que trata, em uma ou duas frases (opcional)' });
    const criar = async c => { if (!nome.value.trim()) { nome.focus(); return; } c(); const p = await S.saveProject({ name: nome.value.trim(), area: 'curso', resumo: res.value.trim() }); await this.ir(p.id); };
    const m = modal('Novo tema', h('div', h('label.field', h('span', 'Nome'), nome), h('label.field', h('span', 'Resumo'), res)), [{ label: 'Cancelar' }, { label: 'Criar', primary: true, onclick: criar }]);
    nome.addEventListener('keydown', e => { if (e.key === 'Enter') criar(m.close); });
  }

  // ---------- começo do Curso: cartões dos temas. Devolve os documentos que não estão em nenhum tema ----------
  async inicio(body, docs, temas) {
    const ids = new Set(temas.map(p => p.id));
    const u = await db.kvGet('temaUlt', null), up = u && temas.find(p => p.id === u.p), uf = up && (up.folders || []).find(f => f.id === u.f);
    if (uf) body.append(h('button.t-cont', { type: 'button', onclick: () => this.ir(up.id, uf.id) }, icon('bookmark', 20), h('span', h('b', 'Continuar em ' + uf.name), h('span.muted', up.name + ', última página aberta'))));
    body.append(h('div.t-cab', h('h2', 'Temas'), h('button.sbtn', { type: 'button', onclick: () => this.novoTema() }, icon('plus', 18), 'Novo tema')));
    if (!temas.length) body.append(h('p.muted', 'Um tema reúne, numa página inicial, o resumo, uma nota e as páginas com o material de cada assunto.'));
    body.append(h('div.t-temas', temas.map(p => {
      const n = docs.filter(d => !d.nota && (d.projects || []).includes(p.id)).length;
      return h('button.t-tema', { type: 'button', 'data-tema': p.id, onclick: () => this.ir(p.id) }, capa(p),
        h('div', h('b', p.name), p.resumo ? h('div.muted.clamp', { html: renderMarkdown(p.resumo) }) : null, h('span.muted', pl((p.folders || []).length, 'página', 'páginas') + ', ' + pl(n, 'material', 'materiais'))));
    })));
    return docs.filter(d => !(d.projects || []).some(x => ids.has(x)));
  }

  // ---------- cabeçalho: caminho até aqui ----------
  async trilha() {
    const p = await this.tema(), c = [h('button.crumb', { type: 'button', onclick: () => this.irCurso() }, 'Curso')];
    if (!p) return h('nav.crumbs');
    const L = caminho(p, this.fid), item = (t, f) => { c.push(h('span.muted', '›'), h('button.crumb', { type: 'button', onclick: () => this.ir(p.id, f) }, t)); };
    if (L.length) { item(p.name, null); for (const f of L.slice(0, -1)) item(f.name, f.id); }
    return h('nav.crumbs.grow', { 'aria-label': 'Onde você está' }, c);
  }

  // ---------- desenho ----------
  // a tela é montada fora da vista e trocada de uma vez: sem piscar e sem perder o ponto da rolagem
  async tela(m, vez) {
    const l = this.lib, p = await this.tema();
    if (!p || S.areaOf(p) !== 'curso') return this.irCurso();
    const cab = await l.cabecalho(await this.trilha()), body = cab.body, busca = l.q.trim().length >= 2;
    const depois = busca ? await l.renderBody(body) : await this.desenhar(body, p), chave = this.chave;
    if (vez !== l.vez || m !== l.main) return;   // já tem outro desenho mais novo a caminho
    const topo = this.feita === chave ? this.topo : 0;
    clear(m); m.append(...cab.partes);
    this.feita = chave; this.pedido = null;
    if (depois) depois();
    m.scrollTop = this.topo = topo;
    if (!m.dataset.rolo) { m.dataset.rolo = '1'; m.addEventListener('scroll', () => { if (this.ligado && this.feita === this.chave) this.topo = m.scrollTop; }, { passive: true }); }
  }
  async desenhar(body, p) {
    const lib = this.lib;
    const docs = (await lib.docs()).filter(d => (d.projects || []).includes(p.id));
    const f = this.fid && (p.folders || []).find(x => x.id === this.fid) || null;
    if (!f) lib.folder = null;
    lib.folderOf = p.id;
    const cont = new Map(), ed = new Map();
    for (const a of await S.allAnnots()) { cont.set(a.docId, (cont.get(a.docId) || 0) + 1); ed.set(a.docId, Math.max(ed.get(a.docId) || 0, a.updated || a.created || 0)); }
    lib.annCount = cont; lib.annEdit = ed;
    const pal = h('div.tema', { 'data-tema': p.id, 'data-pagina': f ? f.id : '' });
    const em = f ? f.id : '', pits = listaPits(p, em), temPits = f || lib.ptab === 'docs' || !lib.ptab;
    this.pits = new Pits(pal, { editar: id => this.postit(id), gravar: async (id, pos) => { const q = await this.tema(p.id); if (q && q['pit_' + id]) { q['pit_' + id] = Object.assign({}, q['pit_' + id], { pos }); await S.saveProject(q); } } });
    const fixos = pits.filter(x => !x.pos), faixa = temPits && fixos.length ? h('div.pits', fixos.map(x => this.pits.desenhar(x))) : null;
    if (f) { this.pagina(pal, p, f, docs, faixa); db.kvSet('temaUlt', { p: p.id, f: f.id }); }
    else await this.capaDoTema(pal, p, docs, faixa);
    if (temPits) {
      for (const x of pits) if (x.pos) pal.append(this.pits.desenhar(x));
    }
    body.append(pal);
    if (temPits) body.append(h('button.colar', { type: 'button', title: 'Colar um post-it aqui', 'aria-label': 'Colar um post-it aqui', onclick: () => this.postit() }, icon('note', 24)));
    this.soltarArquivos(pal);
    // depois de entrar na tela: os post-its precisam das medidas
    return () => { if (temPits) this.pits.por(pits); };
  }

  async capaDoTema(pal, p, docs, faixa) {
    const lib = this.lib, notas = this.textos(p, docs), ids = new Set(docs.map(d => d.id));
    const eqs = notas.flatMap(d => displays(d.md).map(t => [t, d])), pend = notas.flatMap(d => tasks(d.md).map(t => [t, d]));
    const dig = dgFilter(await S.digest(), {}, 'recentes').filter(it => ids.has(it.src.doc));
    const ler = (await S.readLater()).filter(x => (x.projects || []).includes(p.id)).sort((a, b) => a.added - b.added);
    const mat = docs.filter(d => !d.nota);
    pal.append(h('header.t-hero', { 'data-s': 'topo' }, capa(p), h('div.t-herotx', h('h1', p.name),
      p.resumo ? curta(p.resumo, 't-resumo') : h('div.t-resumo', h('p', 'Sem resumo ainda.')),
      h('div.btnrow', h('button.t-hb', { type: 'button', onclick: () => this.resumo() }, icon('pen', 18), 'Editar resumo'),
        h('button.t-hb', { type: 'button', onclick: () => this.muda(q => { q.capa = ((q.capa ?? semente(q.id)) + 1) % 4; }) }, 'Trocar capa'),
        h('button.t-hb', { type: 'button', 'aria-label': 'Opções do tema', onclick: e => this.menuTema(p, docs, e) }, icon('more', 20))))));
    const abas = [['docs', 'Início'], ['material', `Material (${mat.length})`], ['eq', `Equações (${eqs.length})`], ['pend', `Pendências (${pend.filter(x => !x[0].feita).length})`], ['digest', `Digest (${dig.length})`], ['ler', `Para ler (${ler.length})`]];
    if (!abas.some(a => a[0] === lib.ptab)) lib.ptab = 'docs';
    pal.append(h('div.t-abas', { role: 'tablist' }, abas.map(([id, t]) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(lib.ptab === id), onclick: () => this.ir(p.id, null, id) }, t))));
    const linhaDe = (d, x) => h('div.t-eq', x, h('button.sbtn.small', { type: 'button', onclick: () => this.irNota(p, d) }, this.ondeFica(p, d)));
    if (lib.ptab === 'eq') pal.append(h('section.t-folha', h('p.muted', eqs.length ? 'As equações em destaque das notas e dos textos deste tema.' : 'As equações entre $$ das notas e dos textos deste tema aparecem aqui.'), eqs.map(([t, d]) => linhaDe(d, h('div', { html: renderMarkdown(t) })))));
    else if (lib.ptab === 'pend') pal.append(h('section.t-folha', h('p.muted', pend.length ? 'Marcar aqui marca na nota.' : 'O que você escrever nas notas como pendência (- [ ]) aparece aqui.'), pend.map(([t, d]) => linhaDe(d, h('label.t-pend' + (t.feita ? '.feita' : ''), h('input', { type: 'checkbox', checked: t.feita, onchange: () => this.marcar(d.id, t.i) }), h('span', { html: renderMarkdown(t.texto).replace(/^<p>|<\/p>\s*$/g, '') }))))));
    else if (lib.ptab === 'digest') pal.append(dig.length ? h('div.dlist.pdigest', dig.map(it => lib.app.digestScreen.card(it))) : h('p.muted.pad', 'Nenhum trecho do Digest vem dos documentos deste tema ainda.'));
    else if (lib.ptab === 'ler') { if (ler.length) lib.renderReadLater(pal, ler, false); else pal.append(h('p.muted.pad', 'Nada aqui ainda. Num PDF deste tema, toque numa citação (o número da referência) e use “Ler depois”.')); }
    else if (lib.ptab === 'material') pal.append(h('section', mat.length ? this.grade(mat, d => { const c = caminho(p, paginaDe(p, d)); return c.length ? c[c.length - 1].name : 'Página inicial'; }) : h('p.muted.pad', 'Nenhum material ainda.')));
    else {
      const nota = docs.find(d => d.id === p.nota), soltas = docs.filter(d => d.nota && d.id !== p.nota && !paginaDe(p, d)), aqui = mat.filter(d => !paginaDe(p, d));
      const ini = h('section.t-folha', { 'data-s': 'nota' }, h('div.t-cab', h('h2', 'Nota inicial'), this.botoesNota(nota, () => this.notaInicial())), nota ? this.miolo(nota) : h('p.muted', 'Página em branco. Toque em Editar para escrever.'));
      const pgs = h('section', { 'data-s': 'paginas' }, this.cabPaginas('Páginas', null), this.lista(p, null, docs));
      if (faixa) pal.append(faixa);
      if (vista.v === 'quadro') pal.append(pgs, ini); else pal.append(h('div.t-duas', ini, pgs));
      if (soltas.length) pal.append(h('section', { 'data-s': 'notas' }, h('div.t-cab', h('h2', 'Outras notas')), soltas.map(d => this.nota(d, false))));
      pal.append(this.material(aqui, 'Material do tema'));
    }
  }

  pagina(pal, p, f, docs, faixa) {
    const aqui = docs.filter(d => paginaDe(p, d) === f.id), notas = aqui.filter(d => d.nota).sort((a, b) => a.added - b.added);
    const et = String(campo(p, f.id, 'et') || '').split(',').map(x => x.trim()).filter(Boolean), aula = campo(p, f.id, 'aula'), res = campo(p, f.id, 'resumo');
    const irmas = paginas(p, f.parent || null), i = irmas.findIndex(x => x.id === f.id), a = irmas[i - 1], s = irmas[i + 1], vazio = () => h('span.muted', 'Vazio');
    pal.append(
      h('header.t-topopag', { 'data-s': 'topo' }, h('div.t-cab', h('h1', f.name), btn('more', '', e => this.menuPagina(p, f, e), { iconOnly: true, title: 'Opções da página' })),
        h('div.t-campos',
          h('span', 'Situação'), h('div', this.situacao(p, f)),
          h('span', 'Aula'), h('button', { type: 'button', 'data-campo': 'aula', onclick: () => this.campoDe(f, 'aula', 'Aula', 'Número ou data', aula) }, aula || vazio()),
          h('span', 'Etiquetas'), h('button', { type: 'button', 'data-campo': 'et', onclick: () => this.campoDe(f, 'et', 'Etiquetas', 'Separe com vírgula', campo(p, f.id, 'et')) }, et.length ? et.map(x => h('span.t-et', x)) : vazio()))),
      h('section.t-res', { 'data-s': 'resumo' }, h('div.t-cab', h('h2', 'Resumo'), btn('pen', '', () => this.resumo(f), { iconOnly: true, title: 'Editar resumo' })), res ? curta(res) : h('p.muted', 'Toque no lápis para escrever o resumo desta página.')),
      ...(faixa ? [faixa] : []),
      h('section', { 'data-s': 'notas' }, h('div.t-cab', h('h2', 'Notas'), h('button.sbtn', { type: 'button', onclick: () => this.novaNota() }, icon('plus', 18), 'Nova nota')), notas.length ? notas.map((d, k) => this.nota(d, k === 0)) : h('p.muted', 'Nenhuma nota ainda.')),
      this.material(aqui.filter(d => !d.nota), 'Material'),
      h('section', { 'data-s': 'dentro' }, this.cabPaginas('Páginas dentro desta', f.id), this.lista(p, f.id, docs)),
      h('nav.t-pe', { 'aria-label': 'Página anterior e seguinte' }, a ? h('button.sbtn', { type: 'button', onclick: () => this.ir(p.id, a.id) }, icon('back', 18), a.name) : h('span'), s ? h('button.sbtn', { type: 'button', onclick: () => this.ir(p.id, s.id) }, s.name, icon('fwd', 18)) : null));
  }

  // ---------- páginas: lista e quadro ----------
  cabPaginas(t, pai) {
    const v = vista.v, bt = (id, n) => h('button', { type: 'button', 'aria-pressed': String(v === id), onclick: async () => { vista.v = id; await this.fechar(); this.lib.renderMain(); } }, n);
    return h('div.t-cab', h('h2', t), h('div.t-acoes', h('div.seg', { role: 'group', 'aria-label': 'Como mostrar as páginas' }, bt('lista', 'Lista'), bt('quadro', 'Quadro')),
      h('button.sbtn', { type: 'button', onclick: () => this.novaPagina(pai) }, icon('plus', 18), 'Nova página')));
  }
  situacao(p, f) { const e = campo(p, f.id, 'est') || 0; return h('button.t-est.e' + e, { type: 'button', title: 'Trocar a situação', onclick: () => this.muda(q => { q['pg_' + f.id + '_est'] = (e + 1) % 3; }) }, SITUACAO[e]); }
  lista(p, pai, docs) {
    const L = paginas(p, pai), n = f => { const s = new Set(abaixo(p, f.id)); return docs.filter(d => !d.nota && s.has(paginaDe(p, d))).length; };
    if (!L.length) return h('p.muted', 'Nenhuma página ainda.');
    const linha = (f, i) => {
      const k = paginas(p, f.id).length;
      const el = h('div.t-pag.foldertile', { 'data-folder': f.id }, h('button.t-pagir', { type: 'button', onclick: () => this.ir(p.id, f.id) }, h('span.t-num', String(i + 1)), h('b', f.name), h('span.muted', pl(n(f), 'material', 'materiais') + (k ? ', ' + pl(k, 'página dentro', 'páginas dentro') : ''))),
        this.situacao(p, f), h('button.ibtn', { type: 'button', 'aria-label': 'Opções de ' + f.name, onclick: e => this.menuPagina(p, f, e) }, icon('more', 18)));
      this.arrastaPagina(el, f, id => this.reordenar(p, pai, id, f.id));
      return el;
    };
    if (vista.v !== 'quadro') return h('div.t-pags', L.map(linha));
    return h('div.t-quadro', SITUACAO.map((t, e) => {
      const col = h('section', h('h3', t), L.filter(f => (campo(p, f.id, 'est') || 0) === e).map(linha));
      this.recebe(col, id => this.muda(q => { q['pg_' + id + '_est'] = e; }));
      return col;
    }));
  }
  // com o mouse: arrastar uma página para outro lugar da lista ou outra coluna do quadro
  arrastaPagina(el, f, solta) {
    if (!matchMedia('(pointer: fine)').matches) return;
    el.setAttribute('draggable', 'true');
    el.addEventListener('dragstart', e => { e.stopPropagation(); e.dataTransfer.setData(MIME_PAG, f.id); e.dataTransfer.effectAllowed = 'move'; });
    if (vista.v !== 'quadro') this.recebe(el, solta);
  }
  recebe(el, fn) {
    const nosso = e => [...e.dataTransfer.types].includes(MIME_PAG);
    el.addEventListener('dragover', e => { if (!nosso(e)) return; e.preventDefault(); e.stopPropagation(); el.classList.add('dropok'); });
    el.addEventListener('dragleave', () => el.classList.remove('dropok'));
    el.addEventListener('drop', e => { if (!nosso(e)) return; e.preventDefault(); e.stopPropagation(); el.classList.remove('dropok'); fn(e.dataTransfer.getData(MIME_PAG)); });
  }
  async reordenar(p, pai, id, alvo) {
    if (id === alvo) return;
    const L = paginas(p, pai).map(f => f.id), de = L.indexOf(id), para = L.indexOf(alvo); if (de < 0 || para < 0) return;
    L.splice(de, 1); L.splice(para, 0, id);
    await this.muda(q => L.forEach((x, i) => { q['pg_' + x + '_ord'] = i; }));
  }

  async novaPagina(pai) {
    const n = await promptBox('Nova página', 'Nome da página', '', 'Criar'); if (!n || !n.trim()) return;
    await this.muda(q => {
      const id = uid('pf'), L = paginas(q, pai);
      if (L.some(f => campo(q, f.id, 'ord') !== undefined)) { L.forEach((f, i) => { q['pg_' + f.id + '_ord'] = i; }); q['pg_' + id + '_ord'] = L.length; }
      q.folders = (q.folders || []).concat([{ id, name: n.trim(), parent: pai || null, t: Date.now() }]);
      const s = ramos.ler(); s.add(pai || q.id); ramos.por(s);
    });
  }
  menuPagina(p, f, e) {
    const r = e.currentTarget.getBoundingClientRect(), L = paginas(p, f.parent || null).map(x => x.id), i = L.indexOf(f.id), est = campo(p, f.id, 'est') || 0;
    popMenu(r.right - 260, r.bottom + 4, [
      ...SITUACAO.map((t, k) => k === est ? null : { icon: 'check', label: 'Situação: ' + t, onclick: () => this.muda(q => { q['pg_' + f.id + '_est'] = k; }) }),
      '-',
      i > 0 ? { icon: 'back', label: 'Pôr antes', onclick: () => this.reordenar(p, f.parent || null, f.id, L[i - 1]) } : null,
      i < L.length - 1 ? { icon: 'fwd', label: 'Pôr depois', onclick: () => this.reordenar(p, f.parent || null, f.id, L[i + 1]) } : null,
      { icon: 'note', label: 'Renomear', onclick: async () => { const n = await promptBox('Renomear página', 'Nome', f.name, 'Salvar'); if (n && n.trim()) await this.muda(q => { q.folders = q.folders.map(x => x.id === f.id ? Object.assign({}, x, { name: n.trim(), t: Date.now() }) : x); }); } },
      { icon: 'folder', label: 'Mover para dentro de…', onclick: () => this.lib.pickFolder(p, 'Mover “' + f.name + '” para', f.id, d => this.muda(q => { q.folders = q.folders.map(x => x.id === f.id ? Object.assign({}, x, { parent: d, t: Date.now() }) : x); })) },
      { icon: 'fwd', label: 'Mover para outro tema…', onclick: () => this.outroTema(p, f) },
      '-',
      { icon: 'trash', label: 'Apagar página (o conteúdo sobe um nível)', danger: true, onclick: () => this.apagarPagina(p, f) },
    ]);
  }
  async apagarPagina(p, f) {
    const some = ['resumo', 'aula', 'et'].some(k => campo(p, f.id, k));
    if (!(await confirmBox('Apagar página', 'Apagar a página “' + f.name + '”? As notas, os post-its, os documentos e as páginas de dentro dela passam para a página de cima.' + (some ? ' O resumo, a aula e as etiquetas dela são apagados.' : ''), 'Apagar página', true))) return;
    const up = f.parent || null;
    await this.fechar();
    if (this.fid === f.id) this.lib.folder = up;
    // primeiro os documentos: se algo parar no meio, nenhum fica preso a uma página que não existe
    for (const d of await S.allDocs()) if ((d.pfolders || {})[p.id] === f.id) await this.lib.moveDoc(d.id, p.id, up, true);
    await this.muda(q => {
      q.folders = q.folders.filter(x => x.id !== f.id).map(x => x.parent === f.id ? Object.assign({}, x, { parent: up, t: Date.now() }) : x);
      camposDe(q, f.id).forEach(k => delete q[k]); q['del_' + f.id] = Date.now();
      for (const x of listaPits(q, f.id)) q['pit_' + x.id] = { em: up || '', x: x.x, at: x.at };
    }, p.id);
  }
  // leva a página, as de dentro e tudo o que está nelas para outro tema
  async outroTema(p, f) {
    const L = (await this.lib.projetos()).filter(x => x.id !== p.id);
    if (!L.length) { toast('Só existe este tema.'); return; }
    const m = modal('Mover “' + f.name + '” para o tema', h('div.picklist', L.map(t => h('button.pickrow', { type: 'button', onclick: async () => {
      m.close(); await this.fechar();
      const de = await this.tema(p.id), ids = new Set(abaixo(de, f.id));
      await this.muda(q => {
        q.folders = (q.folders || []).concat(de.folders.filter(x => ids.has(x.id)).map(x => Object.assign({}, x, x.id === f.id ? { parent: null } : {}, { t: Date.now() })));
        for (const id of ids) { delete q['del_' + id]; camposDe(de, id).forEach(k => { q[k] = de[k]; }); listaPits(de, id).forEach(x => { q['pit_' + x.id] = de['pit_' + x.id]; }); }
        delete q['pg_' + f.id + '_ord'];
      }, t.id);
      for (const d of await S.allDocs()) if (ids.has((d.pfolders || {})[p.id])) {
        d.pfolders = Object.assign({}, d.pfolders, { [t.id]: d.pfolders[p.id] }); delete d.pfolders[p.id];
        d.projects = (d.projects || []).filter(x => x !== p.id && x !== t.id).concat([t.id]); await S.saveDoc(d, { noUndo: true });
      }
      await this.muda(q => { q.folders = q.folders.filter(x => !ids.has(x.id)); for (const id of ids) { q['del_' + id] = Date.now(); camposDe(q, id).forEach(k => delete q[k]); listaPits(q, id).forEach(x => delete q['pit_' + x.id]); } }, p.id);
      toast('Página movida para ' + t.name + '.'); await this.ir(t.id, f.id);
    } }, icon('library', 16), h('b', t.name)))));
  }

  menuTema(p, docs, e) {
    const lib = this.lib, r = e.currentTarget.getBoundingClientRect();
    popMenu(r.left, r.bottom + 4, [
      { icon: 'note', label: 'Renomear tema', onclick: async () => { const n = await promptBox('Renomear tema', 'Nome', p.name, 'Salvar'); if (n && n.trim()) await this.muda(q => { q.name = n.trim(); }); } },
      { icon: 'plus', label: 'Adicionar daqui do Curso…', onclick: () => lib.addToProject(p.id) },
      { icon: 'ai', label: p.aiContext ? 'Contexto da IA ✓' : 'Contexto da IA…', onclick: () => lib.projectContext(p) },
      { icon: 'ai', label: 'Resumo do tema (IA)', onclick: () => openBriefing(docs, 'Tema ' + p.name, { ctx: p.aiContext }) },
      { icon: 'share', label: 'Pacote do tema para o Obsidian', onclick: async () => { toast('Gerando…'); downloadBlob(await vaultZip(docs.map(d => d.id)), 'Obsidian-' + p.name + '.zip'); } },
      { icon: 'fwd', label: 'Levar para outra parte…', onclick: () => levarProjeto(p, () => this.irCurso()) },
      '-',
      { icon: 'trash', label: 'Apagar tema', danger: true, onclick: async () => {
        if (!(await confirmBox('Apagar tema', 'Apagar o tema “' + p.name + '”? As páginas, os resumos e os post-its dele são apagados. Os documentos e as notas continuam no Curso, fora dos temas.', 'Apagar', true))) return;
        await this.fechar(); await S.deleteProject(p.id); await this.irCurso();
      } },
    ]);
  }

  async resumo(f) {
    const p = await this.tema(), atual = (f ? campo(p, f.id, 'resumo') : p.resumo) || '';
    const t = await promptBox(f ? 'Resumo da página' : 'Resumo do tema', f ? 'Aceita LaTeX entre $.' : 'Aparece na capa e no cartão do tema. Aceita LaTeX entre $.', atual, 'Salvar', true);
    if (t !== null) await this.muda(q => { q[f ? 'pg_' + f.id + '_resumo' : 'resumo'] = t.trim(); });
  }
  async campoDe(f, k, t, rot, v) { const n = await promptBox(t, rot, v || '', 'Salvar'); if (n !== null) await this.muda(q => { q['pg_' + f.id + '_' + k] = n.trim(); }); }

  // ---------- material ----------
  grade(L, onde) { return h('div.t-mat', L.slice().sort((a, b) => ordem.compare(S.docTitle(a), S.docTitle(b))).map(d => h('div.t-doc', this.lib.row(d), onde ? h('span.muted', 'em ' + onde(d)) : null))); }
  material(L, t) {
    const lib = this.lib, arq = h('input', { type: 'file', accept: 'application/pdf,.pdf,.djvu,.djv,image/vnd.djvu,image/x-djvu', multiple: true, style: { display: 'none' } });
    arq.addEventListener('change', () => this.anexar([...arq.files]));
    const b = (ic, n, fn) => h('button', { type: 'button', onclick: fn }, icon(ic, 20), h('span', n));
    return h('section', { 'data-s': 'material' }, h('div.t-cab', h('h2', t)), arq,
      h('div.t-anexar', { role: 'group', 'aria-label': 'Anexar' }, b('doc', 'PDF', () => arq.click()), b('notebook', 'Caderno', () => lib.newNotebook()), b('text', 'Texto', () => lib.newText()), b('html', 'HTML', e => lib.newHtml(e)), b('video', 'Vídeo', () => lib.newVideo()), b('library', 'Do Glaux', () => this.trazer())),
      L.length ? this.grade(L) : null,
      matchMedia('(pointer: fine)').matches ? h('div.t-solta', 'Arraste arquivos para cá, ou use os botões acima') : L.length ? null : h('p.muted', 'Nada anexado ainda.'));
  }
  async anexar(files) { if (files.length) { await this.fechar(); await this.lib.app.importFiles(files, this.pid, this.fid, true); } }
  // arquivos do computador soltos em qualquer ponto da página
  soltarArquivos(pal) {
    const tem = e => [...e.dataTransfer.types].includes('Files');
    pal.addEventListener('dragover', e => { if (!tem(e)) return; e.preventDefault(); pal.classList.add('soltando'); });
    pal.addEventListener('dragleave', e => { if (!pal.contains(e.relatedTarget)) pal.classList.remove('soltando'); });
    pal.addEventListener('drop', e => {
      pal.classList.remove('soltando');
      if (!tem(e) || e.target.closest('.cm-content')) return;   // figura solta dentro da nota é da nota
      e.preventDefault(); e.stopPropagation(); this.anexar([...e.dataTransfer.files]);
    });
  }
  async trazer() {
    await this.fechar();
    const pid = this.pid, fid = this.fid;
    pickDocument(this.lib.app, { title: 'Trazer um documento do Glaux', onpick: async d => {
      if (!S.naArea(d, 'curso')) await indexar(d.id, 'curso', pid, fid);
      await this.lib.moveDoc(d.id, pid, fid, true); toast('“' + S.docTitle(d) + '” aparece aqui também, sem cópia.');
    } });
  }

  // ---------- notas ----------
  textos(p, docs) { const pos = new Map(); const anda = (pai, k) => paginas(p, pai).forEach((f, i) => { pos.set(f.id, k + String(i).padStart(3, '0')); anda(f.id, k + String(i).padStart(3, '0')); }); anda(null, '1'); return docs.filter(d => d.kind === 'text').map(d => [d.id === p.nota ? '0' : pos.get(paginaDe(p, d)) || '05', d]).sort((a, b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1].added - b[1].added).map(x => x[1]); }
  ondeFica(p, d) { if (d.id === p.nota) return 'Nota inicial'; const c = caminho(p, paginaDe(p, d)); return c.length ? c[c.length - 1].name : S.docTitle(d); }
  irNota(p, d) { if (!d.nota) return this.lib.app.openDoc(d.id); this.abertas.set(d.id, true); return this.ir(p.id, paginaDe(p, d)); }
  // da busca: a nota abre dentro da página onde ela mora
  async abrir(d, senao) { const p = d.nota && (await this.lib.projetos()).find(x => (d.projects || []).includes(x.id)); return p ? this.irNota(p, d) : senao(); }
  async marcar(id, i) { await this.fechar(); const d = await S.getDoc(id); if (!d) return; d.md = toggleTask(d.md, i); await S.saveDoc(d); S.emit('docRemote', d); }
  botoesNota(d, editar) {
    const eu = d && this.pedido === d.id;
    return h('div.t-acoes', eu ? h('button.pbtn', { type: 'button', onclick: async () => { await this.fechar(); this.lib.renderMain(); } }, icon('check', 18), 'Concluir') : h('button.sbtn', { type: 'button', onclick: editar }, icon('pen', 18), 'Editar'),
      d ? btn('more', '', e => this.menuNota(d, e), { iconOnly: true, title: 'Opções da nota' }) : null);
  }
  menuNota(d, e) {
    const r = e.currentTarget.getBoundingClientRect();
    popMenu(r.right - 260, r.bottom + 4, [
      { icon: 'text', label: 'Abrir em tela cheia, com todas as ferramentas', onclick: () => this.telaCheia(d.id) },
      { icon: 'note', label: 'Renomear', onclick: async () => { const n = await promptBox('Renomear nota', 'Nome', d.name, 'Salvar'); if (n && n.trim()) { await this.fechar(); const x = await S.getDoc(d.id); x.name = n.trim(); await S.saveDoc(x); } } },
      '-',
      { icon: 'trash', label: 'Apagar nota', danger: true, onclick: async () => { if (await confirmBox('Apagar nota', 'Apagar “' + S.docTitle(d) + '”? Com a sincronização ligada, ela some também dos outros aparelhos.', 'Apagar', true)) { await this.fechar(); await S.deleteDoc(d.id); } } },
    ]);
  }
  async telaCheia(id) { await this.fechar(); this.lib.app.openDoc(id); }
  miolo(d) {
    if (this.pedido === d.id) return this.editor(d);
    if (!String(d.md || '').trim()) return h('p.muted', 'Página em branco. Toque em Editar para escrever.');
    const el = h('div.tdoc.md', { html: renderMarkdown(d.md) });
    hydrate(el, { onLink: x => this.link(d, x), onTask: i => this.marcar(d.id, i) });
    return el;
  }
  link(d, x) { if (/^#h-/.test(x)) { const t = this.lib.main.querySelector('#' + CSS.escape(x.slice(1))); if (t) t.scrollIntoView({ block: 'start' }); } else seguirLink(this.lib.app, x, this.lib.sideIdx); }
  nota(d, primeira) {
    const ed = this.pedido === d.id, aberta = ed || (this.abertas.get(d.id) ?? primeira), el = h('details.t-nota', { open: aberta, 'data-nota': d.id }, h('summary', h('span', S.docTitle(d))));
    const cx = h('div.t-cx', h('div.t-cab', h('span'), this.botoesNota(d, () => this.editar(d.id))), this.miolo(d));
    el.append(cx); el.addEventListener('toggle', () => this.abertas.set(d.id, el.open));
    return el;
  }
  async editar(id) { await this.fechar(); this.pedido = id; this.abertas.set(id, true); await this.lib.renderMain(); }
  async criarNota(nome, inicial) {
    const pid = this.pid, fid = inicial ? null : this.fid, d = await createTextDoc(nome);
    Object.assign(d, { md: '', nota: 1, area: 'curso', projects: [pid] }); if (fid) d.pfolders = { [pid]: fid };
    await S.saveDoc(d, { noUndo: true }); return d;
  }
  async notaInicial() {
    const p = await this.tema(), ja = p.nota && await S.getDoc(p.nota);
    if (ja) return this.editar(ja.id);
    const d = await this.criarNota(p.name + ': nota inicial', true);
    this.pedido = d.id; await this.muda(q => { q.nota = d.id; });
  }
  async novaNota() {
    const n = await promptBox('Nova nota', 'Nome da nota', '', 'Criar'); if (n === null) return;
    await this.fechar(); const d = await this.criarNota(n.trim() || 'Nota'); await this.editar(d.id);
  }

  // ---------- escrever a nota ali mesmo: a mesma página em branco dos textos ----------
  editor(d) {
    const e = this.ed = { id: d.id }, papel = h('div.tdoc.md.t-papel');
    const poe = (a, b, x, cur) => { e.folha.trocar(a, b, x, cur); e.folha.v.focus(); };
    const bloco = (x, c) => { const t = e.folha.ta, a = t.selectionStart, v = t.value, q = a && v[a - 1] !== '\n' ? '\n\n' : ''; poe(a, t.selectionEnd, q + x, a + q.length + (c ?? x.length)); };
    const INS = [['text', 'Título', () => e.folha.linha('### ')], ['sigma', 'Equação', () => bloco('$$\n\n$$\n', 3)], ['check', 'Pendência', () => e.folha.linha('- [ ] ')], ['list', 'Lista', () => e.folha.linha('- ')],
      ['callout', 'Destaque', () => e.folha.linha('> ')], ['image', 'Figura', async () => { const f = await pickImageFile(); if (f) await figuras([f]); }]];
    const figuras = async L => { for (const f of L) try { bloco('![](img:' + (await storeImage(f)).fileId + ')\n\n'); } catch (er) { toast(er.message); } };
    const andar = async (f, nada) => { await this.grava(e); if (!(await S[f](d.id))) toast(nada, 1500); else S.breakUndo(d.id); };
    let menu = null;
    const fecha = () => { if (menu) { menu.remove(); menu = null; } };
    // a tecla / numa linha vazia abre a lista do que inserir
    const barra = () => {
      fecha();
      const v = e.folha.v, p = v.state.selection.main.head, l = v.state.doc.lineAt(p); if (l.text !== '/' || p !== l.to) return;
      const usa = i => { fecha(); e.folha.trocar(l.from, l.to, '', l.from); e.folha.v.focus(); INS[i][2](); };
      menu = h('div.t-cmd', { role: 'listbox', 'aria-label': 'Inserir' }, INS.map(([ic, n], i) => h('button', { type: 'button', role: 'option', 'aria-selected': String(!i), onmousedown: x => x.preventDefault(), onclick: () => usa(i) }, icon(ic, 18), n)));
      menu.usa = usa; papel.append(menu);
      requestAnimationFrame(() => { const c = menu && v.coordsAtPos(p), r = papel.getBoundingClientRect(); if (c) { menu.style.left = c.left - r.left + 'px'; menu.style.top = c.bottom - r.top + 6 + 'px'; menu.scrollIntoView({ block: 'nearest' }); } });
    };
    papel.addEventListener('keydown', x => {
      if (!menu) return;
      const L = [...menu.children], i = L.findIndex(b => b.getAttribute('aria-selected') === 'true');
      if (x.key === 'Enter' || x.key === 'Tab') menu.usa(i);
      else if (x.key === 'Escape') fecha();
      else if (x.key === 'ArrowDown' || x.key === 'ArrowUp') { L[i].setAttribute('aria-selected', 'false'); L[(i + (x.key === 'ArrowDown' ? 1 : L.length - 1)) % L.length].setAttribute('aria-selected', 'true'); }
      else return;
      x.preventDefault(); x.stopPropagation();
    }, true);
    papel.addEventListener('focusout', () => setTimeout(() => { if (menu && !papel.contains(document.activeElement)) fecha(); }, 150));
    e.folha = criarFolha(papel, {
      onLink: x => this.link(d, x), voltas: new Map(), onVolta() {}, toc: () => null, tabela: () => this.telaCheia(d.id), figura() {}, imagens: figuras,
      desfazer: () => andar('undo', 'Nada para desfazer.'), refazer: () => andar('redo', 'Nada para refazer.'), salvar: () => this.grava(e), mexeu() {},
      muda: calado => { if (calado || !e.folha) return; e.sujo = true; clearTimeout(e.t); e.t = setTimeout(() => this.grava(e), 700); barra(); },
    });
    e.folha.abrir(d.md || '');
    requestAnimationFrame(() => { if (this.ed === e) e.folha.cursor(e.folha.valor().length); });
    e.box = h('div.t-editor', h('div.t-ins', { role: 'group', 'aria-label': 'Inserir' }, INS.map(([ic, n, fn]) => h('button.sbtn.small', { type: 'button', onmousedown: x => x.preventDefault(), onclick: fn }, icon(ic, 16), n))), papel,
      h('p.muted', 'Numa linha vazia, digite / para inserir. LaTeX entre $ ou $$. Tabelas, voz e escrita à mão: ⋯ ▸ tela cheia.'));
    return e.box;
  }
  async grava(e) {
    clearTimeout(e.t); if (!e.sujo) return;
    e.sujo = false;
    const md = e.folha.valor(), d = await S.getDoc(e.id); if (!d || d.md === md) return;
    d.md = md; this.meu = true;
    try { await S.saveDoc(d); S.emit('docRemote', d); } finally { this.meu = false; }
  }
  // guarda e sai da edição; quem chama redesenha
  async fechar() { const e = this.ed; if (!e) return; this.ed = null; await this.grava(e); e.folha.v.destroy(); }
  // para de escrever e mostra a página pronta (antes de mexer em outra coisa dela)
  async parar() { if (this.escrevendo) { await this.fechar(); await this.lib.renderMain(); } }
  // enquanto você escreve, o que chega da nuvem não redesenha a página por cima
  get escrevendo() { return !!(this.ed && this.ed.box && this.ed.box.isConnected); }

  // ---------- post-it ----------
  async postit(id) {
    const p = await this.tema(), em = this.fid || '', o = id && p['pit_' + id], pos = id ? null : this.pits.noMeio(this.lib.main);
    const ta = h('textarea.pitta', { rows: 4 }); ta.value = o ? o.x : '';
    const fixo = h('input', { type: 'checkbox', checked: !!(o && !o.pos) }), prev = h('div.pit.pitprev', h('div.pittx'));
    const ver = () => { prev.hidden = !/\$|\*|`/.test(ta.value); prev.firstChild.innerHTML = renderMarkdown(ta.value); }; ta.addEventListener('input', ver); ver();
    modal(o ? 'Editar post-it' : 'Novo post-it', h('div', h('label.field', h('span', 'O que você quer destacar'), ta), prev, h('label.check', fixo, h('span', 'Fixo no alto da página'))), [
      o ? { label: 'Apagar', danger: true, onclick: async c => { c(); await this.muda(q => { delete q['pit_' + id]; }); toast('Post-it apagado.'); } } : { label: 'Cancelar' },
      { label: o ? 'Salvar' : 'Colar', primary: true, onclick: async c => {
        const x = ta.value.trim(); if (!x) { ta.focus(); return; }
        c();
        await this.muda(q => {
          const n = { em, x, at: o ? o.at || 0 : Date.now() }, lugar = o ? o.pos || { s: 'topo', x: .8, y: 40 } : pos;
          if (!fixo.checked && lugar) n.pos = lugar;
          q['pit_' + (id || uid('t'))] = n;
        });
        if (!o) toast(fixo.checked ? 'Post-it colado.' : 'Post-it colado. Arraste para onde quiser.');
      } },
    ]);
  }
}
