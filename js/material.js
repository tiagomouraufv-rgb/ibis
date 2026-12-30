// Material dos temas do Curso: a barra por tipo, artigos e livros, pastas de cada tipo, e links para páginas de PDF nas notas.
//   documento: np (número de páginas do PDF), tipoPdf ('a' ou 'l', quando você escolheu à mão), art_<tema> (a pasta em que está)
//   tema:      af_<id> (nome de uma pasta), aft_<id> (o que ela guarda; sem isso, artigos), limArt (até quantas páginas é artigo; vale o último que você salvou)
// Tudo em campos soltos: na sincronização cada um tem o seu horário, e dois aparelhos não apagam a mudança um do outro.
import * as S from './store.js';
import { db } from './db.js';
import { h, clear, icon, toast, modal, popMenu, promptBox, confirmBox, uid, fold } from './util.js';
import { pdfjs, PDF_OPTS, isDjvu, openPdf, getPage } from './pdfdoc.js';
import { pickDocument } from './picker.js';

const ordem = new Intl.Collator('pt-BR', { sensitivity: 'base', numeric: true });
const porNome = L => L.slice().sort((a, b) => ordem.compare(S.docTitle(a), S.docTitle(b)));
const pl = (n, um, varios) => n + ' ' + (n === 1 ? um : varios);
export const ehPdf = d => !!d && !d.kind;
export const LIMITE = 80;

// ---------- artigo ou livro ----------
export const numPag = d => d.np || (typeof d.pages === 'number' ? d.pages : 0);   // DjVu já guardava em "pages"
export const classe = (d, lim) => d.tipoPdf || (numPag(d) > lim ? 'l' : 'a');
export const limite = temas => { let v = LIMITE, t = 0; for (const p of temas) if (p.limArt && ((p.fts || {}).limArt || 0) >= t) { v = p.limArt; t = (p.fts || {}).limArt || 0; } return v; };
export const paginasDe = d => numPag(d) ? pl(numPag(d), 'página', 'páginas') : 'páginas ainda não contadas';

// conta as páginas dos PDFs que ainda não têm a conta, um por vez. Só os que já estão neste aparelho: não baixa nada
const falhou = new Set(); let contando = null, fila = null;
export function contar(docs, pronto) {
  const L = docs.filter(d => ehPdf(d) && !numPag(d) && !falhou.has(d.id));
  if (!L.length) return contando || Promise.resolve();
  if (contando) return new Promise(ok => { const antes = fila; fila = () => { contar(docs, pronto).then(ok); if (antes) antes(); }; });
  return contando = (async () => {
    let n = 0, ult = Date.now();
    for (const d of L) {
      try {
        const f = await db.get('files', d.fileId);
        if (!f) { falhou.add(d.id); continue; }
        const data = new Uint8Array(await f.blob.arrayBuffer());
        const pdf = isDjvu(d) ? await (await import('./djvudoc.js')).openDjvu(data) : await pdfjs.getDocument(Object.assign({ data }, PDF_OPTS)).promise;
        const np = pdf.numPages; await pdf.destroy();
        await S.anotaPaginas(d.id, d.fileId, np); n++;
      } catch (e) { console.warn('contar páginas', e); falhou.add(d.id); }
      if (n && Date.now() - ult > 4000) { ult = Date.now(); n = 0; S.dirty(); if (pronto) pronto(); }
      await new Promise(r => setTimeout(r, 30));
    }
    if (n) { S.dirty(); if (pronto) pronto(); }
  })().finally(() => { contando = null; const f = fila; fila = null; if (f) f(); });
}

// ---------- pastas ----------
// cada pasta guarda um tipo só: artigos, livros, cadernos, textos, páginas HTML ou vídeos
const GRUPOS = { a: ['Artigos', 'artigo', 'artigos'], l: ['Livros', 'livro', 'livros'], notebook: ['Cadernos', 'caderno', 'cadernos'], text: ['Textos', 'texto', 'textos'], html: ['HTML', 'página HTML', 'páginas HTML'], video: ['Vídeos', 'vídeo', 'vídeos'] };
export const grupo = (d, lim) => ehPdf(d) ? classe(d, lim) : d.kind;
export const guarda = (p, f) => p['aft_' + f] || 'a';
export const pastasDe = (p, g) => Object.keys(p).filter(k => k.startsWith('af_') && p[k] && guarda(p, k.slice(3)) === g).map(k => ({ id: k.slice(3), nome: p[k] })).sort((a, b) => ordem.compare(a.nome, b.nome));
// se o PDF mudou de lado (artigo ou livro), a pasta antiga não vale mais: ele aparece fora das pastas, nunca some
export const pastaDe = (p, d, lim) => { const f = d['art_' + p.id]; return f && p['af_' + f] && guarda(p, f) === grupo(d, lim) ? f : null; };

const TIPOS = [['tudo', 'Tudo', 'cards'], ['pdf', 'PDF', 'doc'], ['notebook', 'Caderno', 'notebook'], ['text', 'Texto', 'text'], ['html', 'HTML', 'html'], ['video', 'Vídeo', 'video']];
const tipoDe = d => d.kind || 'pdf';

// a barra e o conteúdo dela. t: Temas (temas.js) · onde(d): em que página o documento está, quando não é nesta
export class Material {
  constructor(t) { this.t = t; this.lugar = ''; }
  // cada página começa em PDF (ou em Tudo, se não houver PDF); mudar de página fecha a pasta
  pronto(L) {
    const l = this.t.pid + '|' + (this.t.fid || '');
    if (l !== this.lugar) { this.lugar = l; this.tipo = L.some(ehPdf) || !L.length ? 'pdf' : 'tudo'; this.sub = 'a'; this.pasta = null; }
  }
  // o tipo que está na tela: null em Tudo
  get grupo() { return this.tipo === 'tudo' ? null : this.tipo === 'pdf' ? this.sub : this.tipo; }
  desenhar(p, L, titulo, onde, temas) {
    this.pronto(L);
    const lib = this.t.lib, sec = h('section', { 'data-s': 'material' });
    this.ultimo = { titulo, onde };
    this.lim = limite(temas);
    const cl = d => classe(d, this.lim), pasta = d => pastaDe(p, d, this.lim), doTipo = k => L.filter(d => k === 'tudo' || tipoDe(d) === k), pdfs = L.filter(ehPdf), arts = pdfs.filter(d => cl(d) === 'a'), livros = pdfs.filter(d => cl(d) === 'l');
    if (this.pasta && (!p['af_' + this.pasta] || guarda(p, this.pasta) !== this.grupo)) this.pasta = null;
    const vai = o => { Object.assign(this, o); this.repintar(); };
    const linha = (d, comPasta) => {
      const f = comPasta && pasta(d), o = onde && onde(d);
      return h('div.t-doc', lib.row(d, ehPdf(d) ? (cl(d) === 'a' ? 'Artigo' : 'Livro') + ', ' + paginasDe(d) : null),
        f || o ? h('span.muted', [f ? 'pasta ' + p['af_' + f] : '', o ? 'na página ' + o : ''].filter(Boolean).join(' · ')) : null);
    };
    const grade = (l, comPasta) => h('div.t-mat', porNome(l).map(d => linha(d, comPasta)));
    const vazio = t => h('p.t-vazio', t);
    const nome = TIPOS.find(x => x[0] === this.tipo)[1], novo = this.tipo === 'tudo' ? 'Adicionar material' : 'Adicionar em ' + nome;
    sec.append(h('div.t-cab', h('h2', titulo)),
      h('div.t-tipos', h('div.t-tl', { role: 'tablist', 'aria-label': 'Tipo de material' }, TIPOS.map(([k, n, ic]) => h('button', { type: 'button', role: 'tab', 'data-tipo': k, 'aria-selected': String(this.tipo === k), onclick: () => vai({ tipo: k, pasta: null }) }, icon(ic, 20), h('span', n + ' ', h('small', String(doTipo(k).length)))))),
        h('button.t-mais', { type: 'button', title: novo, 'aria-label': novo, onclick: e => this.mais(e, p) }, icon('plus', 26))));
    if (this.tipo === 'tudo') {
      for (const [n, l] of [['Artigos', arts], ['Livros', livros], ['Cadernos', doTipo('notebook')], ['Textos', doTipo('text')], ['HTML', doTipo('html')], ['Vídeos', doTipo('video')]]) if (l.length) sec.append(h('h3.t-gr', n), grade(l, true));
      if (!L.length) sec.append(vazio('Nada aqui ainda. Toque no + da barra.'));
    } else {
      const g = this.grupo, G = GRUPOS[g], l = g === 'a' ? arts : g === 'l' ? livros : doTipo(g);
      const b = (k, n, x, ic) => h('button', { type: 'button', 'data-sub': k, 'aria-pressed': String(this.sub === k), onclick: () => vai({ sub: k, pasta: null }) }, icon(ic, 18), n + ' ' + x.length);
      const seg = this.tipo === 'pdf' ? h('div.seg.t-seg', { role: 'group', 'aria-label': 'Artigos ou livros' }, b('a', 'Artigos', arts, 'article'), b('l', 'Livros', livros, 'library')) : null;
      const nova = this.pasta ? null : h('button.sbtn', { type: 'button', onclick: () => this.novaPasta() }, icon('folder', 18), 'Nova pasta');
      if (seg || nova) sec.append(h('div.t-sub', seg, nova, seg ? h('button.sbtn.t-regra', { type: 'button', onclick: () => this.regra(pdfs) }, 'Artigo: até ' + this.lim + ' páginas') : null));
      if (this.pasta) {
        const f = { id: this.pasta, nome: p['af_' + this.pasta] }, x = l.filter(d => pasta(d) === f.id);
        sec.append(h('div.t-cab', h('div.t-acoes', h('button.sbtn', { type: 'button', onclick: () => vai({ pasta: null }) }, icon('back', 18), G[0]), h('h3.t-gr', f.nome)), this.btPasta(f)),
          x.length ? grade(x) : vazio('Pasta vazia. Use o + da barra. Para trazer o que já está no tema: ⋯ ▸ Mover para uma pasta.'));
      } else {
        const n = f => l.filter(d => pasta(d) === f.id).length, soltos = l.filter(d => !pasta(d));
        // numa página aparecem as pastas que têm algo dela, e as que ainda estão vazias
        const usadas = new Set(this.todos.map(pasta).filter(Boolean)), P = pastasDe(p, g).filter(f => n(f) || !this.t.fid || !usadas.has(f.id));
        if (P.length) sec.append(h('div.t-mat.t-pastas', P.map(f => h('div.foldertile.t-pasta', { 'data-art': f.id }, h('button.folderopen', { type: 'button', onclick: () => vai({ pasta: f.id }) }, icon('folder', 24), h('span', h('b', f.nome), h('span.muted', pl(n(f), G[1], G[2])))), this.btPasta(f)))));
        if (soltos.length) sec.append(P.length ? h('h3.t-gr', 'Fora das pastas') : '', grade(soltos));
        else if (!l.length) sec.append(vazio(g === 'l' ? 'Nenhum livro aqui. PDF com mais de ' + this.lim + ' páginas entra aqui sozinho.' : 'Nada deste tipo ainda. Toque no + da barra.'));
      }
    }
    return sec;
  }
  // troca só esta parte da tela: não fecha a nota que você está escrevendo
  async repintar() {
    const velha = this.t.lib.main && this.t.lib.main.querySelector('.tema > [data-s="material"]'); if (!velha || !this.t.ligado) return;
    const p = await this.t.tema(); if (!p) return;
    const docs = await this.t.materialDe(p); if (!velha.isConnected) return;
    velha.replaceWith(this.desenhar(p, docs, this.ultimo.titulo, this.ultimo.onde, await this.t.lib.projetos()));
  }

  btPasta(f) {
    return h('button.ibtn', { type: 'button', 'aria-label': 'Opções da pasta ' + f.nome, onclick: e => {
      const r = e.currentTarget.getBoundingClientRect();
      popMenu(r.right - 260, r.bottom + 4, [
        { icon: 'note', label: 'Renomear', onclick: async () => { const n = await promptBox('Renomear pasta', 'Nome', f.nome, 'Salvar'); if (n && n.trim()) await this.t.muda(q => { q['af_' + f.id] = n.trim(); }); } },
        { icon: 'folder', label: 'Desfazer a pasta (o que está nela fica no tema)', onclick: async () => { if (await confirmBox('Desfazer a pasta', 'Desfazer a pasta “' + f.nome + '”? O que está nela volta para fora das pastas. Nada é apagado.', 'Desfazer a pasta')) { this.pasta = null; await this.t.muda(q => { delete q['af_' + f.id]; delete q['aft_' + f.id]; }); } } },
      ]);
    } }, icon('more', 18));
  }
  async novaPasta(docId) {
    const d = docId && await S.getDoc(docId), g = d ? grupo(d, this.lim || LIMITE) : this.grupo; if (!g) return;
    const n = await promptBox('Nova pasta de ' + GRUPOS[g][2], 'Nome da pasta', '', 'Criar'); if (!n || !n.trim()) return;
    const id = uid('af'); await this.t.muda(q => { q['af_' + id] = n.trim(); if (g !== 'a') q['aft_' + id] = g; });
    if (docId) await this.por(docId, id);
  }
  // põe o documento numa pasta (ou fora delas). Um PDF solto numa pasta de artigos vira artigo, e numa de livros, livro
  async por(docId, pasta) {
    const pid = this.t.pid, p = await this.t.tema(), d = await S.getDoc(docId); if (!d || !p) return;
    const lim = this.lim || LIMITE, g = pasta && guarda(p, pasta);
    if (pasta && g !== grupo(d, lim)) {
      if (!ehPdf(d) || !'al'.includes(g)) { toast('A pasta “' + p['af_' + pasta] + '” é só para ' + GRUPOS[g][2] + '.'); return; }
      d.tipoPdf = g;
    }
    await this.t.fechar();
    if (!(d.projects || []).includes(pid)) { d.projects = (d.projects || []).concat([pid]); if (this.t.fid) d.pfolders = Object.assign({}, d.pfolders, { [pid]: this.t.fid }); }
    if (pasta) d['art_' + pid] = pasta; else delete d['art_' + pid];
    await S.saveDoc(d);
    toast(pasta ? 'Na pasta “' + p['af_' + pasta] + '”.' : 'Fora das pastas.');
  }
  // criado com uma pasta aberta: entra nela, se for do tipo dela. Só marca; quem chama salva
  marcar(d) {
    if (!this.t.ligado || !this.pasta || d.nota || this.lugar !== this.t.pid + '|' + (this.t.fid || '') || grupo(d, this.lim || LIMITE) !== this.grupo) return false;
    d['art_' + this.t.pid] = this.pasta; return true;
  }
  // o que entra a mais no ⋯ de um documento, dentro de um tema
  menu(d) {
    if (!this.t.ligado || d.nota || !GRUPOS[grupo(d, this.lim || LIMITE)]) return [];
    const a = ehPdf(d) && classe(d, this.lim || LIMITE) === 'a';
    return [
      { icon: 'folder', label: 'Mover para uma pasta de ' + GRUPOS[grupo(d, this.lim || LIMITE)][2] + '…', onclick: () => this.mover(d.id) },
      ehPdf(d) ? { icon: a ? 'library' : 'article', label: a ? 'Isto é um livro' : 'Isto é um artigo', onclick: async () => {
        const x = await S.getDoc(d.id); if (!x) return;
        x.tipoPdf = a ? 'l' : 'a'; delete x['art_' + this.t.pid];
        await S.saveDoc(x); toast(a ? 'Agora está em Livros.' : 'Agora está em Artigos.');
      } } : null,
      { icon: 'close', label: 'Tirar deste tema (continua no Curso)', onclick: async () => {
        const x = await S.getDoc(d.id), pid = this.t.pid; if (!x) return;
        x.projects = (x.projects || []).filter(i => i !== pid); if (x.pfolders) { x.pfolders = Object.assign({}, x.pfolders); delete x.pfolders[pid]; } delete x['art_' + pid];
        await S.saveDoc(x); toast('Tirado do tema.');
      } },
      '-',
    ];
  }
  async mover(id) {
    const p = await this.t.tema(), d = await S.getDoc(id); if (!p || !d) return;
    const lim = this.lim || LIMITE, atual = pastaDe(p, d, lim), vai = f => { m.close(); this.por(id, f); };
    const m = modal('Mover “' + S.docTitle(d) + '” para', h('div.picklist',
      pastasDe(p, grupo(d, lim)).filter(f => f.id !== atual).map(f => h('button.pickrow.t-lin', { type: 'button', onclick: () => vai(f.id) }, icon('folder', 18), h('b', f.nome))),
      atual ? h('button.pickrow.t-lin', { type: 'button', onclick: () => vai(null) }, icon('doc', 18), h('b', 'Fora das pastas')) : null,
      h('button.pickrow.t-lin', { type: 'button', onclick: () => { m.close(); this.novaPasta(id); } }, icon('plus', 18), h('b', 'Nova pasta…'))));
  }
  regra(pdfs) {
    const v = h('b', String(this.lim)), conta = h('p'), r = h('input', { type: 'range', min: 20, max: 300, step: 5, value: this.lim, 'aria-label': 'Até quantas páginas é artigo' });
    const ver = () => { v.textContent = r.value; const a = pdfs.filter(d => classe(d, +r.value) === 'a').length; conta.textContent = 'Aqui: ' + pl(a, 'artigo', 'artigos') + ' e ' + pl(pdfs.length - a, 'livro', 'livros') + '.'; };
    r.addEventListener('input', ver); ver();
    modal('O que é artigo e o que é livro', h('div', h('p', 'Até ', v, ' páginas é artigo. Acima disso, livro.'), r, conta, h('p.muted', 'Vale para todos os temas. Se um PDF cair no lado errado, troque no ⋯ dele: a sua escolha vale mais que a contagem.')), [
      { label: 'Cancelar' },
      { label: 'Salvar', primary: true, onclick: async c => { c(); await this.t.fechar(); const n = +r.value; for (const p of await this.t.lib.projetos()) if (p.limArt !== n) { p.limArt = n; await S.saveProject(p); } this.repintar(); } },
    ]);
  }

  // ---------- o botão + ----------
  mais(e, p) {
    const lib = this.t.lib, r = e.currentTarget.getBoundingClientRect(), ev = { currentTarget: { getBoundingClientRect: () => r } }, k = this.tipo, todo = k === 'tudo';
    const arq = accept => { const i = h('input', { type: 'file', accept, multiple: true, style: { display: 'none' } }); i.addEventListener('change', () => { this.anexar([...i.files]); i.remove(); }); document.body.append(i); i.click(); };
    const limpo = fn => async () => { await this.t.fechar(); fn(); };
    popMenu(r.right - 280, r.bottom + 6, [
      todo || k === 'pdf' ? { icon: 'doc', label: 'PDF ou DjVu do aparelho…', onclick: () => arq('application/pdf,.pdf,.djvu,.djv,image/vnd.djvu,image/x-djvu') } : null,
      todo || k === 'notebook' ? { icon: 'notebook', label: 'Novo caderno', onclick: limpo(() => lib.newNotebook()) } : null,
      todo || k === 'text' ? { icon: 'text', label: 'Novo texto', onclick: limpo(() => lib.newText()) } : null,
      k === 'text' ? { icon: 'upload', label: 'Texto .md do aparelho…', onclick: () => arq('.md,.markdown,.txt,text/markdown,text/plain,image/*') } : null,
      todo || k === 'html' ? { icon: 'html', label: 'Página HTML…', onclick: limpo(() => lib.newHtml(ev)) } : null,
      todo || k === 'video' ? { icon: 'video', label: 'Vídeo por link…', onclick: limpo(() => lib.newVideo()) } : null,
      '-',
      { icon: 'library', label: 'Já está no Glaux…', onclick: () => this.trazer(todo ? null : d => tipoDe(d) === k) },
    ]);
  }
  async anexar(files) {
    if (!files.length) return;
    await this.t.fechar();
    const L = []; let naPasta = false;
    for (const n of (await this.t.lib.app.importFiles(files, this.t.pid, this.t.fid, true)) || []) {
      const d = await S.getDoc(n.id); if (!d) continue;
      if (this.marcar(d)) { naPasta = true; await S.saveDoc(d, { noUndo: true }); }
      L.push(d);
    }
    if (!L.length) return;
    // a tela vai para onde o material entrou; se parte dele entrou na pasta aberta, fica nela
    const g = d => grupo(d, this.lim), nome = naPasta && (await this.t.tema())['af_' + this.pasta], pdfs = L.filter(ehPdf);
    this.mostrar(naPasta ? this.grupo : L.some(d => g(d) === this.grupo) ? this.grupo : g(L[0]), naPasta);
    if (!pdfs.length) { if (nome) toast('Na pasta “' + nome + '”.'); return; }
    const arts = pdfs.filter(d => g(d) === 'a'), livros = pdfs.filter(d => g(d) === 'l');
    toast(pdfs.length === 1 ? paginasDe(pdfs[0]) + ': entrou em ' + GRUPOS[g(pdfs[0])][0] + (nome ? ', pasta ' + nome : '') + '.' : [arts.length ? pl(arts.length, 'artigo', 'artigos') : '', livros.length ? pl(livros.length, 'livro', 'livros') : ''].filter(Boolean).join(' e ') + '.', 4500);
  }
  mostrar(g, mantem) { if (this.tipo !== 'tudo') { if (g === 'a' || g === 'l') { this.tipo = 'pdf'; this.sub = g; } else this.tipo = g; if (!mantem) this.pasta = null; } this.repintar(); }
  async trazer(so) {
    await this.t.parar();
    const pid = this.t.pid, fid = this.t.fid;
    pickDocument(this.t.lib.app, { title: 'Trazer um documento do Glaux', so, onpick: async d0 => {
      if (!S.naArea(d0, 'curso')) { const { indexar } = await import('./partes.js'); await indexar(d0.id, 'curso', pid, fid); }
      // vindo da página inicial, o que já está numa página do tema continua nela
      const ja = await S.getDoc(d0.id); if (fid || !(ja.projects || []).includes(pid)) await this.t.lib.moveDoc(d0.id, pid, fid, true);
      if (ehPdf(d0) && !numPag(d0)) await contar([d0]);
      const d = await S.getDoc(d0.id);
      const entrou = this.marcar(d); if (entrou) await S.saveDoc(d);
      this.mostrar(grupo(d, this.lim), entrou);
      toast('“' + S.docTitle(d) + '” aparece aqui também, sem cópia.');
    } });
  }
}

// ---------- link para uma página de PDF ----------
const semColchete = t => String(t).replace(/[[\]\n]/g, ' ').replace(/\s+/g, ' ').trim();
export const linkPagina = (d, key, texto) => '[' + (semColchete(texto || '') || semColchete(S.docTitle(d)) + ', p. ' + key.slice(1)) + '](leitor://' + d.id + '/' + key + ')';

// escolhe o PDF e a página, vendo a página. Devolve o link em Markdown, ou null. pid: tema da nota (os PDFs dele vêm primeiro)
export async function escolherPagina({ pids = [], texto = '' } = {}) {
  let docs = (await S.allDocs()).filter(ehPdf); const lim = limite(await S.projects());
  if (!docs.length) { toast('Ainda não há PDF no Glaux.'); return null; }
  return new Promise(resolve => {
    const doTema = d => (d.projects || []).some(x => pids.includes(x)), cl = d => classe(d, lim);
    let sub = docs.some(d => doTema(d) && cl(d) === 'a') || !docs.some(d => cl(d) === 'l') ? 'a' : 'l', d = null, n = 1, N = 0, vez = 0, feito = null, mexeu = !!texto;
    const seg = h('div.seg.t-seg', { role: 'group', 'aria-label': 'Artigos ou livros' }), q = h('input', { type: 'search', placeholder: 'Procurar pelo nome', 'aria-label': 'Procurar PDF' }), lista = h('div.picklist.t-lista');
    const folha = h('div.t-folhinha'), num = h('input', { type: 'number', min: 1, value: 1, inputmode: 'numeric', 'aria-label': 'Página' }), rng = h('input', { type: 'range', min: 1, max: 1, value: 1, 'aria-label': 'Correr as páginas' }), de = h('span'), tx = h('input', { type: 'text', value: texto });
    const lado = h('div', folha, h('label.field', de, h('div.t-num2', num, rng)), h('label.field', h('span', 'Texto do link'), tx), h('p.muted', 'É a página do PDF, que pode não ser o número impresso no livro. Confira pela figura.')), nada = h('p.muted.pad', 'Escolha um PDF na lista.');
    lado.hidden = true;
    const pinta = () => {
      clear(seg).append(...[['a', 'Artigos'], ['l', 'Livros']].map(([k, t]) => h('button', { type: 'button', 'data-sub': k, 'aria-pressed': String(sub === k), onclick: () => { sub = k; pinta(); } }, t + ' ' + docs.filter(x => cl(x) === k).length)));
      const w = fold(q.value.trim()).split(/\s+/).filter(Boolean), L = porNome(docs.filter(x => cl(x) === sub && w.every(y => fold(S.docTitle(x)).includes(y))));
      const item = x => h('button.pickrow', { type: 'button', 'data-id': x.id, 'aria-pressed': String(!!d && d.id === x.id), onclick: () => escolhe(x) }, h('b', S.docTitle(x)), h('span.muted', paginasDe(x)));
      const a = L.filter(doTema), b = L.filter(x => !doTema(x));
      clear(lista).append(...(a.length ? [h('div.flabel', 'DESTE TEMA'), ...a.map(item)] : []), ...(b.length ? [a.length || pids.length ? h('div.flabel', 'OUTROS DO GLAUX') : '', ...b.slice(0, 150).map(item)] : []));
      if (!L.length) lista.append(h('p.muted.pad', 'Nada com esse nome aqui.'));
    };
    const rotulo = () => { if (!mexeu) tx.value = S.docTitle(d) + ', p. ' + n; de.textContent = N ? 'Página, de 1 a ' + N : 'Página'; };
    const mostra = async () => {
      const v = ++vez, x = d, k = n;
      await new Promise(r => setTimeout(r, 120)); if (v !== vez) return;
      try {
        const hd = await openPdf(x); if (v !== vez) return;
        if (N !== hd.pdf.numPages) { N = hd.pdf.numPages; num.max = rng.max = N; if (n > N) { poe(N); return; } rotulo(); }
        const pg = await getPage(hd, k), b = pg.getViewport({ scale: 1 }), vp = pg.getViewport({ scale: 520 / b.width }), c = h('canvas', { role: 'img', 'aria-label': 'Página ' + k });
        c.width = vp.width; c.height = vp.height; await pg.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
        if (v === vez) folha.replaceChildren(c);
      } catch (e) { if (v === vez) folha.replaceChildren(h('p.muted.pad', e.message)); }
    };
    const poe = (v, campo) => { n = Math.max(1, Math.min(N || 99999, Math.round(+v) || 1)); if (campo !== num) num.value = n; if (campo !== rng) rng.value = n; rotulo(); mostra(); };
    const escolhe = x => { d = x; N = numPag(x); num.max = rng.max = N || 1; nada.hidden = true; lado.hidden = false; ok.disabled = false; folha.replaceChildren(h('p.muted.pad', 'Abrindo…')); poe(1); pinta(); };
    q.addEventListener('input', pinta); num.addEventListener('input', () => poe(num.value, num)); num.addEventListener('change', () => { num.value = n; }); rng.addEventListener('input', () => poe(rng.value, rng)); tx.addEventListener('input', () => { mexeu = !!tx.value.trim(); });
    pinta();
    const m = modal('Ligar uma página de PDF', h('div.t-escolha', h('div', seg, q, lista), h('div', nada, lado)), [
      { label: 'Cancelar' },
      { label: 'Inserir link', primary: true, onclick: c => { if (!d) return; feito = linkPagina(d, 'p' + n, tx.value); c(); } },
    ], { wide: true, focus: false, onclose: () => { vez++; resolve(feito); } });
    m.box.classList.add('t-largo');
    const ok = m.box.querySelector('.modal-foot .pbtn'); ok.disabled = true;
    contar(docs, async () => { if (!m.box.isConnected) return; docs = (await S.allDocs()).filter(ehPdf); pinta(); });
  });
}

// do PDF aberto para uma nota: escolhe a nota, e o link entra no fim dela
export async function ligarNota(app, doc, key) {
  const temas = new Map((await S.projects()).map(p => [p.id, p])), meus = doc.projects || [];
  const notas = (await S.allDocs()).filter(d => d.kind === 'text' && d.id !== doc.id), perto = d => (d.projects || []).some(x => meus.includes(x));
  const onde = d => { const p = temas.get((d.projects || []).find(x => temas.has(x))); if (!p) return 'Texto em .md'; const f = (p.folders || []).find(x => x.id === (d.pfolders || {})[p.id]); return [p.name, f && f.name].filter(Boolean).join(' › '); };
  const q = h('input', { type: 'search', placeholder: 'Procurar nota ou tema', 'aria-label': 'Procurar nota' }), lista = h('div.picklist');
  const item = d => h('button.pickrow', { type: 'button', 'data-id': d.id, onclick: () => { m.close(); porNaNota(app, d.id, doc, key); } }, h('b', S.docTitle(d)), h('span.muted', onde(d)));
  const pinta = () => {
    const w = fold(q.value.trim()).split(/\s+/).filter(Boolean), L = notas.filter(d => w.every(y => fold(S.docTitle(d) + ' ' + onde(d)).includes(y))), a = L.filter(perto), b = L.filter(d => !perto(d));
    clear(lista).append(...(a.length ? [h('div.flabel', 'DO MESMO TEMA'), ...a.map(item)] : []), ...(b.length ? [a.length ? h('div.flabel', 'OUTRAS') : '', ...b.slice(0, 100).map(item)] : []));
    if (!L.length) lista.append(h('p.muted.pad', notas.length ? 'Nada com esse nome.' : 'Ainda não há nenhuma nota.'));
  };
  q.addEventListener('input', pinta); pinta();
  const m = modal('Ligar a página ' + key.slice(1) + ' em qual nota?', h('div', q, h('p.muted', 'O link entra no fim da nota.'), lista), [], { focus: false });
}
async function porNaNota(app, id, doc, key) {
  // o que está sendo digitado é guardado antes, para nada se perder
  for (const t of app.texts) if (t.doc && t.doc.id === id && t.dirty) await t.saveNow();
  for (const l of app.libs) if (l.temas.ed && l.temas.ed.id === id) await l.temas.grava(l.temas.ed);
  const d = await S.getDoc(id); if (!d) return;
  const md = String(d.md || '').trimEnd();
  S.breakUndo(id); d.md = (md ? md + '\n\n' : '') + linkPagina(doc, key) + '\n';
  await S.saveDoc(d); S.breakUndo(id); S.emit('docRemote', d);
  toast('Link colocado no fim de “' + S.docTitle(d) + '”.');
}
