// Documento de texto (estilo "documento de texto" do GoodNotes, mas todo em Markdown):
// uma página em branco (folha.js) que já aparece formatada enquanto se escreve; equações LaTeX numeradas,
// tabelas, imagens/GIF, vídeo do YouTube, notas de voz, caixas de nota, links e sumário automático.
import { simItems } from './htmllib.js';
import { calloutMenu, calloutMd, listCallouts, calloutIcon } from './callouts.js';
import * as S from './store.js';
import { h, clear, btn, icon, toast, modal, popMenu, promptBox, copyText, uid, downloadBlob, shareFile, safeName, bindTwoFingerSwipe } from './util.js';
import { renderMarkdown, numberAll, headings, slugify, videoDe, LINHA_VIDEO, markdownForObsidian, plainText } from './md.js';
import { MdEditBase, parseTable, tableMarkdown } from './mdedit.js';
import { parseGo } from './embeds.js';
import { abrirLink } from './plindex.js';
import { escolher as escolherPl } from './ligapl.js';
import { criarFolha } from './folha.js';
import { blockKeys } from './inkpad.js';
import { buildMathPal } from './mathpal.js';
import * as NB from './notebook.js';
import { novoDesenho, editarDesenho, desenhoDe, salvarGif } from './desenhonota.js';
import { temAnimacao } from './desenhar.js';
import { recordVoiceNote } from './audio.js';
import { digestPanel } from './digestui.js';
import { openExternal, openUri } from './platform.js';
import { translatePop, wikiPop } from './lookup.js';
import { openPdf, pageList, pageLabel } from './pdfdoc.js';
import { makeDraggable, quoteMd, sourceLink, linkDoc } from './dnd.js';

export function isText(doc) { return !!doc && doc.kind === 'text'; }

export async function createTextDoc(name) {
  const n = name || 'Texto';
  const doc = { id: uid('d'), kind: 'text', name: n, added: Date.now(), opened: 0, lastKey: '', lastY: 0, meta: {}, projects: [], bookmarks: [], blanks: [], margins: {}, briefing: '', md: '# ' + n + '\n\n' };
  await S.saveDoc(doc);
  return doc;
}

// arquivos (imagens, áudios) usados no texto
export function textFileIds(md) {
  const ids = new Set();
  String(md || '').replace(/\]\((?:img|audio):([\w-]+)\)/g, (m, id) => { ids.add(id); return m; });
  return [...ids];
}

// páginas de destino para links: início e títulos
export function textTargets(doc) {
  return [{ key: 'top', kind: 'hd', n: 0, label: 'Início do texto' }].concat(headings(doc.md || '').map(x => ({ key: x.id, kind: 'hd', n: 0, label: ' '.repeat(x.level - 1) + x.text })));
}

// divide o Markdown em blocos (parágrafos, títulos, listas, tabelas, equações, código)
export function splitBlocks(md) { return blockRanges(md).map(b => b.md); }
// os mesmos blocos com a posição de cada um no texto: { md, a, b }
export function blockRanges(md) {
  const lines = String(md || '').replace(/\r/g, '').split('\n');
  const out = []; let cur = null; let fence = null; let math = false; let env = false; let pos = 0;
  const flush = () => { if (cur) { out.push({ md: cur.l.join('\n'), a: cur.a, b: cur.b }); cur = null; } };
  for (const line of lines) {
    const t = line.trim(), a = pos; pos += line.length + 1;
    const push = () => { if (!cur) cur = { l: [], a }; cur.l.push(line); cur.b = a + line.length; };
    if (fence) { push(); if (t.startsWith(fence)) fence = null; continue; }
    if (math) { push(); if (((line.match(/\$\$/g) || []).length % 2) === 1) math = false; continue; }
    if (env) { push(); if (/\\end\{equation\*?\}/.test(line)) env = false; continue; }
    if (/^(```|~~~)/.test(t)) { fence = t.slice(0, 3); push(); continue; }
    if (((line.match(/\$\$/g) || []).length % 2) === 1) { math = true; push(); continue; }
    if (/\\begin\{equation\*?\}/.test(line) && !/\\end\{equation/.test(line)) { env = true; push(); continue; }
    if (t === '') { flush(); continue; }
    if (/^#{1,6}\s/.test(t)) { flush(); push(); flush(); continue; }
    push();
  }
  flush();
  return out;
}

// link de uma nota: outro documento, Paperleaf, Dr Cloud, Digest, Obsidian ou a internet
export async function seguirLink(app, href, lado = 0) {
  const g = parseGo(href);
  if (g) {
    const alvo = { docId: g.docId, pageKey: g.key || 'top', y: g.y };
    const d = await S.getDoc(g.docId);
    if (app.split) app.openInOther(lado, alvo); else if (d && !d.kind) app.abreAoLado(alvo); else app.linkTarget(alvo).then(done => { if (!done) app.openAt(g.docId, g.key, g.y); });
    return;
  }
  if (/^#pl=/.test(href)) { abrirLink(decodeURIComponent(href.slice(4))); return; }
  if (/^#dc=/.test(href)) { import('./video.js').then(V => V.abrirDrCloud(decodeURIComponent(href.slice(4)))); return; }
  if (/^#dg=/.test(href)) { app.showDigest(href.slice(4)); return; }
  if (/^#ob=/.test(href)) { openUri('obsidian://' + decodeURIComponent(href.slice(4))); return; }
  if (/^(https?:|mailto:)/i.test(href)) openExternal(href);
}

export class TextScreen extends MdEditBase {
  constructor(app, side = 0) {
    super();
    this.app = app;
    this.sideIdx = side;
    this.doc = null;
    this.troca = new Map();   // parágrafo que mudou de começo: chave antiga -> nova (a escrita à mão ao lado acompanha)
    this.root = h('div.reader.textdoc.textbar');
    this.build();
    S.on('links', () => { if (this.root.isConnected && this.doc) this.paintBacklinks(); });
    S.on('docs', d => { if (this.doc && (!d || d.id === this.doc.id)) this.paintDoi(); });
    S.on('docRemote', d => {
      if (!this.doc || d.id !== this.doc.id || !this.root.isConnected) return;
      const meu = this.dirty ? this.folha.valor() : null;      // texto digitado agora e ainda não gravado fica
      Object.assign(this.doc, JSON.parse(JSON.stringify(d)));
      if (meu === null) this.folha.receber(this.doc.md || '', this.voltando);
      this.titleEl.textContent = S.docTitle(this.doc);
      this.updateInfo();
    });
    document.addEventListener('selectionchange', () => { clearTimeout(this.selT); this.selT = setTimeout(() => this.onSelection(), 250); });
    document.addEventListener('keydown', e => {
      if (!this.root.isConnected || e.target.closest('input, textarea, .cm-editor') || (this.app.split && this.app.side !== this.sideIdx)) return;
      if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z')) { e.preventDefault(); if (e.shiftKey) this.redo(); else this.undo(); }
      if ((e.ctrlKey || e.metaKey) && e.key === 'y') { e.preventDefault(); this.redo(); }
    });
  }

  // os blocos (parágrafos, títulos, tabelas…) do texto que está na página
  get faixas() { const t = this.folha.valor(); if (!this._fx || this._fx.t !== t) this._fx = { t, l: blockRanges(t) }; return this._fx.l; }
  get blocks() { return this.faixas.map(b => b.md); }

  // ---------- estrutura da tela ----------
  build() {
    this.titleEl = h('div.rtitle');
    this.infoEl = h('div.rpage');
    this.fmtSlot = h('div.fmtslot');
    this.bar = this.toolbar();
    this.fmtSlot.appendChild(this.bar);
    const top = h('header.rtop',
      btn('back', '', () => this.app.showLibrary(), { title: 'Biblioteca', iconOnly: true }),
      btn('list', '', () => this.toggleSide(), { title: 'Painel lateral: sumário, ligações, busca', iconOnly: true }),
      h('div.rtitles', this.titleEl, this.infoEl),
      this.fmtSlot,
      btn('split', '', () => this.app.split ? this.app.exitSplit(this.sideIdx) : this.app.chooseSplit(this.doc), { title: 'Dividir a tela / fechar a divisão', iconOnly: true, cls: 'ibtn no-eink' }),
      btn('swap', '', () => this.app.reader.recentMenu(null, this.doc && this.doc.id, this.sideIdx), { title: 'Arquivos recentes (ou deslize dois dedos na página)', iconOnly: true }),
      btn('upload', 'Exportar', () => openTextExport(this.doc), { cls: 'pbtn' }),
      this.fitBtn = btn('fitpage', '', () => this.bestFit(), { title: 'Melhor ajuste: o texto ocupa a largura da tela. Toque de novo para a coluna de leitura.', iconOnly: true }),
      btn('more', '', e => this.moreMenu(e), { title: 'Mais opções', iconOnly: true }));
    this.side = h('aside.side');
    this.article = h('article.tdoc.md', { 'aria-label': 'Documento de texto' });
    this.folha = criarFolha(this.article, this.ctx = {
      onLink: href => this.onLink(href), voltas: new Map(), onVolta: (el, e) => this.abrirVolta(el, e),
      toc: () => this.tocElement(headings(this.folha.valor())),
      tabela: (a, b) => this.tableEditor(a, b), figura: (a, img) => this.imgSelect(a, img), imagens: l => this.colar(l),
      desfazer: () => this.undo(), refazer: () => this.redo(), salvar: () => this.saveNow(),
      muda: calado => this.mudou(calado), mexeu: () => { cancelAnimationFrame(this.inkRaf); this.inkRaf = requestAnimationFrame(() => { if (this.inkPad && this.inkPad.on && !this.inkPad.op) this.inkPad.layout(); }); },
    });
    this.cur = { ta: this.folha.ta };   // a barra e o painel de matemática escrevem sempre na página
    this.flow = h('div.tdflow', this.article);
    this.doiBar = h('div');   // de que artigo é esta nota (Paperleaf)
    this.pane = h('main.tdpane', this.doiBar, this.flow);
    new ResizeObserver(() => { if (this.inkPad && this.inkPad.on) this.inkPad.layout(); }).observe(this.article);
    this.mathPal = buildMathPal(code => this.insertMath(code), () => this.toggleMathPal(), {
      ai: { kind: 'text', doc: () => { if (this.dirty) this.saveNow(); return this.doc; }, viewer: () => null, selection: () => String(window.getSelection() || '').trim(), goTo: () => {} } });
    this.mathPal.classList.add('open');
    this.right = h('aside.rpanel');
    // barra lateral: inserir coisas no texto
    const rb = (ic, label, fn) => btn(ic, '', fn, { title: label, iconOnly: true, cls: 'ibtn tool' });
    const tblBtn = rb('table', 'Tabela: escolha linhas e colunas', e => this.tableMenu(e));
    this.rail = h('nav.rail', { 'aria-label': 'Inserir' },
      rb('undo', 'Desfazer', () => this.undo()),
      rb('redo', 'Refazer', () => this.redo()),
      h('div.rsep'),
      rb('image', 'Figura: imagem, GIF ou simulação HTML', e => this.imageMenu(e)),
      rb('desenho', 'Desenho: caneta, pincel, formas e imagens em tela cheia; vira figura', () => this.desenho()),
      rb('video', 'Anexar vídeo do Dr Cloud, do OneDrive ou do YouTube', () => this.addVideo()),
      rb('mic', 'Nota de voz', () => this.addAudio()),
      rb('callout', 'Caixa de nota (callout): Nota, Dica, Atenção, Pergunta, Exemplo…', e => { const r = e.currentTarget.getBoundingClientRect(); calloutMenu(r.right + 8, r.top, t => this.addBlock(calloutMd(t, '@'))); }),
      tblBtn,
      rb('link', 'Link (selecione o texto antes, se quiser)', e => this.linkMenu(e)),
      rb('hrule', 'Linha separadora', () => this.addBlock('---\n\n@')),
      rb('list', 'Sumário automático (pelos títulos #, ##, ###)', () => this.addBlock('[[sumario]]')),
      h('div.rsep'),
      rb('sigma', 'Mostrar/esconder os símbolos de matemática', () => { this.mathPal.setTab('math'); this.toggleMathPal(); }),
      rb('calc', 'Calculadora física: λ ↔ eV ↔ cm⁻¹, feixe gaussiano, pinças, física médica, unidades', () => { const open = this.mathPal.classList.contains('open') && this.mathPal.dataset.tab === 'calc'; this.mathPal.setTab(open ? 'math' : 'calc'); this.mathPal.classList.toggle('open', !open || this.mathPrefOpen !== false); this.mathPal.classList.toggle('wide', !open); }),
      this.inkBtn = rb('pen', 'Folha de escrita à mão ao lado do texto (S Pen)', () => this.toggleInk()),
      this.aiRail = rb('ai', 'IA: perguntar ao texto (sua chave) ou mandar ao NotebookLM / Gemini', () => { const open = this.mathPal.classList.contains('open') && this.mathPal.dataset.tab === 'ai'; this.mathPal.setTab(open ? 'math' : 'ai'); this.mathPal.classList.toggle('open', !open || this.mathPrefOpen !== false); this.mathPal.classList.toggle('wide', !open); }),
      this.fitRail = rb('fitpage', 'Melhor ajuste: o texto ocupa a largura da tela', () => this.bestFit()),
      h('div.grow'),
      h('div.penhint', 'Toque na página para escrever'));
    this.selMenu = h('div.selmenu.tdsel', { role: 'toolbar', 'aria-label': 'Ações do trecho selecionado' });
    this.root.append(top, h('div.rbody', this.rail, this.side, this.pane, this.mathPal, this.right), this.selMenu);
    // toque na folha fora do texto (margem, embaixo): escreve no fim
    this.flow.addEventListener('click', e => { if ((e.target === this.article || e.target === this.flow) && e.clientY > this.folha.v.contentDOM.getBoundingClientRect().bottom - 4) this.folha.cursor(this.folha.valor().length); });
    this.pane.addEventListener('scroll', () => { clearTimeout(this.scT); this.scT = setTimeout(() => this.savePos(), 500); }, { passive: true });
    bindTwoFingerSwipe(this.pane, () => this.app.reader.quickSwitch(this.doc && this.doc.id, this.sideIdx), () => this.app.reader.recentMenu(null, this.doc && this.doc.id, this.sideIdx));
  }

  toolbar() {
    const b = (...a) => this.btn(...a);
    return h('div.fmtbar', { role: 'toolbar', 'aria-label': 'Formatação' },
      ...this.commonButtons(),
      b('Página de PDF', 'Ligar uma página de um artigo ou livro', () => this.linkPagina()),
      b('Link', 'Link: seção deste texto, outro PDF, caderno ou texto, Digest, Obsidian ou site', e => this.linkMenu(e)),
      h('span.fsep'),
      b('Concluir', 'Concluir: guarda e esconde o teclado', () => this.commit(), '.done'));
  }
  async paintDoi() {
    const { faixaDoi } = await import('./paperleaf.js');
    if (this.doc) this.doiBar.replaceChildren(faixaDoi(this.doc));
  }
  toggleMathPal() { this.mathPrefOpen = !this.mathPal.classList.contains('open'); this.mathPal.classList.toggle('open', this.mathPrefOpen); }

  // ---------- abrir ----------
  async open(doc, at) {
    try { if (localStorage.getItem('leitor-textfit')) this.bestFit(true); } catch (e) {}
    if (this.doc && this.dirty) await this.saveNow();
    this.imgDeselect(); this.hideSel();
    this.doc = doc; this.troca.clear(); this.chaves = this.chavesDe = null;
    this.folha.abrir(doc.md || '');
    this.titleEl.textContent = S.docTitle(doc);
    this.right.classList.remove('open');
    this.mathPal.classList.toggle('open', this.app.split ? !!this.mathPrefSplit : this.mathPrefOpen !== false);
    this.paintBacklinks(); this.updateInfo();
    this.paintDoi();
    this.toggleInk(!!doc.inkOpen, true);
    doc.opened = Date.now();
    S.saveDoc(doc);
    this.app.reader.noteRecent(doc.id);
    requestAnimationFrame(() => {
      if (at && at.key && at.key !== 'top') this.scrollToKey(at.key, true);
      else if (at && at.key === 'top') this.pane.scrollTop = 0;
      else if (doc.lastPos) this.folha.irPara(doc.lastPos, 'start', doc.lastOff || 0);
      else this.pane.scrollTop = doc.lastY || 0;
    });
    if (this.sideOpen) this.renderSide();
  }

  // ---------- folha de escrita à mão ----------
  bestFit(force) {
    const on = force !== undefined ? force : !this.root.classList.contains('fitwide');
    this.root.classList.toggle('fitwide', on);
    if (this.fitBtn) this.fitBtn.setAttribute('aria-pressed', String(on));
    if (this.fitRail) this.fitRail.setAttribute('aria-pressed', String(on));
    try { localStorage.setItem('leitor-textfit', on ? '1' : ''); } catch (e) {}
    if (force === undefined) {
      toast(on ? 'Melhor ajuste: texto na largura da tela.' : 'Coluna de leitura.', 1500);
      if (this.app.split) for (const r of this.app.readers) if (r.root.isConnected && r.active && r.active.doc) r.active.bestFit(on);
    }
    return on;
  }

  async toggleInk(on, silent) {
    on = on === undefined ? !(this.inkPad && this.inkPad.on) : !!on;
    if (on && !this.app.reader.settings) this.app.reader.settings = await S.settings();
    if (on && !this.inkPad) { const { InkPad } = await import('./inkpad.js'); this.inkPad = new InkPad(this); }
    if (!this.inkPad) { this.inkBtn.setAttribute('aria-pressed', 'false'); return; }
    if (on) { if (!this.inkPad.on) this.flow.appendChild(this.inkPad.col); this.inkPad.renderBar(); await this.inkPad.load(); }
    else this.inkPad.col.remove();
    this.flow.classList.toggle('withink', on);
    this.inkBtn.setAttribute('aria-pressed', String(on));
    if (!silent && this.doc && !!this.doc.inkOpen !== on) { this.doc.inkOpen = on; S.saveDoc(this.doc); }
    if (!silent && on) toast('Folha de escrita aberta: escreva com a S Pen ao lado do texto. Cada traço acompanha o parágrafo ao lado.', 3500);
  }

  // ---------- desenho ----------
  // links que chegam a este texto: faixa no topo e marcas "←" ao lado dos títulos de destino
  chegando() { return this.doc && this.app.linksTo ? this.app.linksTo(this.doc.id).filter(l => l.docId !== this.doc.id) : []; }
  irVolta(l) { this.app.openAt(l.docId, l.pageKey, l.rects ? l.rects[0][1] : 0); }
  paintBacklinks() {
    const inc = this.chegando();
    this.article.querySelectorAll('.backbar').forEach(e => e.remove());
    const m = new Map();
    for (const l of inc) if (l.target.pageKey && l.target.pageKey !== 'top') m.set(l.target.pageKey, (m.get(l.target.pageKey) || 0) + 1);
    if (JSON.stringify([...m]) !== JSON.stringify([...this.ctx.voltas])) { this.ctx.voltas = m; this.folha.redesenhar(); }
    if (!inc.length) return;
    this.article.prepend(h('div.backbar', h('span.bbl', '← Links de volta:'),
      inc.slice(0, 6).map(l => h('button.bbchip', { type: 'button', title: (l.text ? '“' + l.text + '”' : '') + ' → ' + pageLabel(l.target.pageKey, this.doc), onclick: e => { e.stopPropagation(); this.irVolta(l); } }, l.srcTitle + (l.srcLabel ? ' · ' + l.srcLabel : ''))),
      inc.length > 6 ? h('button.bbchip', { type: 'button', onclick: e => { e.stopPropagation(); this.toggleSide('ligacoes'); } }, '+' + (inc.length - 6)) : null));
  }
  abrirVolta(el, e) {
    const a = this.folha.v.state.doc.lineAt(this.folha.v.posAtDOM(el)).from;
    const hd = headings(this.folha.valor()).find(x => x.at === a); if (!hd) return;
    const ls = this.chegando().filter(l => l.target.pageKey === hd.id);
    if (ls.length === 1) this.irVolta(ls[0]);
    else popMenu(e.clientX, e.clientY + 8, ls.map(l => ({ icon: 'back', label: 'De: ' + l.srcTitle + ' · ' + l.srcLabel, onclick: () => this.irVolta(l) })));
  }

  tocElement(list) {
    if (!list.length) return h('div.toc.muted', 'Sumário: escreva títulos com #, ## ou ### e eles aparecem aqui.');
    return h('nav.toc', h('div.toctitle', 'Sumário'), list.map(x => h('a.toclvl' + Math.min(x.level, 4), { href: '#' + x.id, onclick: e => { e.preventDefault(); e.stopPropagation(); this.scrollToKey(x.id, true); } }, x.text)));
  }

  updateInfo() {
    const words = plainText(this.blocks.join('\n')).split(/\s+/).filter(Boolean).length;
    this.infoEl.textContent = words + ' palavra' + (words === 1 ? '' : 's') + (this.dirty ? ' · salvando…' : '');
  }

  // posição no texto de um título (h-…), de uma caixa de nota (co-bloco-n) ou do início
  posDe(key) {
    if (!key || key === 'top') return 0;
    const co = /^co-(\d+)-(\d+)$/.exec(key);
    if (co) { const b = this.faixas[+co[1]]; if (!b) return -1; const l = [...b.md.matchAll(/^>\s*\[!([^\]\s]+)\]/gm)][+co[2]]; return b.a + (l ? l.index : 0); }
    const hd = headings(this.folha.valor()).find(x => x.id === key); return hd ? hd.at : -1;
  }
  scrollToKey(key, flash) {
    const p = this.posDe(key); if (p < 0) return;
    if (!p) this.pane.scrollTop = 0; else this.folha.irPara(p);
    if (flash) this.folha.acender(p, p);
  }

  savePos() {
    if (!this.doc || !this.root.isConnected) return;
    const y = this.pane.getBoundingClientRect().top;
    this.doc.lastY = Math.round(this.pane.scrollTop);
    this.doc.lastPos = this.doc.lastY > 8 ? this.folha.noTopo(y + 20) : 0;
    this.doc.lastOff = this.doc.lastPos ? Math.round(this.folha.topoDe(this.doc.lastPos) - y) : 0;
    const p = this.folha.noTopo(y + 40);
    let key = 'top';
    for (const hd of headings(this.folha.valor())) { if (hd.at <= p) key = hd.id; else break; }
    this.doc.lastKey = this.doc.lastY ? key : 'top';
    S.saveDoc(this.doc);
  }

  // ---------- salvar e desfazer ----------
  joined() { return this.folha.valor(); }
  scheduleSave() {
    if (!this.dirty) this.desde = Date.now();
    this.dirty = true; clearTimeout(this.svT);
    this.svT = setTimeout(() => this.saveNow(), Date.now() - this.desde > 2500 ? 0 : 700);   // digitação sem pausa também é guardada
    clearTimeout(this.infT); this.infT = setTimeout(() => this.updateInfo(), 150);
  }
  // o texto da página mudou (calado: veio do desfazer ou da nuvem)
  mudou(calado) {
    if (!this.doc) return;
    const de = this.chaves, para = this.chaves = blockKeys(this.blocks);
    if (this.chavesDe === this.doc.id && de) this.acompanhar(de, para);
    this.chavesDe = this.doc.id;
    if (calado) return;
    this.imgSel && this.imgDeselect();
    this.scheduleSave();
    if (this.sideOpen && this.sideTab === 'sumario') { clearTimeout(this.sdT); this.sdT = setTimeout(() => this.renderSide(), 600); }
  }
  // começo de parágrafo editado: a escrita à mão que estava ao lado dele continua ao lado dele
  acompanhar(de, para) {
    let a = 0, x = de.length, y = para.length;
    while (a < x && a < y && de[a] === para[a]) a++;
    while (x > a && y > a && de[x - 1] === para[y - 1]) { x--; y--; }
    if (a === x || a === y) return;
    for (let k = a; k < x; k++) {
      const o = de[k], n = para[Math.min(k, y - 1)]; if (para.includes(o)) continue;
      for (const [q, w] of this.troca) if (w === o) this.troca.set(q, n);
      this.troca.set(o, n);
    }
  }
  ancora(k) { return this.troca.get(k) || k; }
  async saveNow() {
    clearTimeout(this.svT);
    const doc = this.doc;
    if (!doc) return;
    const md = this.folha.valor();
    this.dirty = false;
    if (md !== doc.md) { doc.md = md; await S.saveDoc(doc); this.app.refreshLinkIndex && this.app.refreshLinkIndex(); }
    if (this.troca.size && this.doc === doc) {
      const t = new Map(this.troca);
      for (const a of (await S.annots(doc.id)).slice()) if (a.kind === 'ink' && a.anchor && t.has(a.anchor)) await S.putAnnot(Object.assign({}, a, { anchor: t.get(a.anchor) }), { noUndo: true });
      if (this.doc === doc) for (const [k, n] of t) if (this.troca.get(k) === n) this.troca.delete(k);
    }
    this.updateInfo();
  }
  // a próxima mudança é um passo novo do desfazer
  async passo() { await this.saveNow(); if (this.doc) S.breakUndo(this.doc.id); }
  snapshot() { if (this.doc) { if (this.dirty) this.saveNow(); S.breakUndo(this.doc.id); } }
  // desfazer/refazer do documento inteiro (texto e escrita à mão), passo a passo
  async undo() { await this.andar('undo', 'Nada para desfazer.'); }
  async redo() { await this.andar('redo', 'Nada para refazer.'); }
  async andar(f, nada) {
    await this.saveNow();
    if (!this.doc) return;
    this.voltando = true;
    try { if (!(await S[f](this.doc.id))) toast(nada, 1500); else S.breakUndo(this.doc.id); } finally { this.voltando = false; }
  }

  // ---------- escrever ----------
  get editando() { return this.folha.focada(); }
  need() { return true; }
  // conclui: guarda e esconde o teclado
  commit() { this.hideSel(); this.folha.v.contentDOM.blur(); this.saveNow(); }

  // MdEditBase: fontes para numerar e citar equações
  async sources() { return [{ id: 0, md: this.folha.valor() }]; }
  isCurrent() { return true; }
  async setSource(id, md) { this.folha.receber(md); this.scheduleSave(); }
  wrapSel(a, z) { this.snapshot(); this.folha.envolver(a, z); }
  linePrefix(p) { this.snapshot(); this.folha.linha(p); }
  blockAt(t) { this.addBlock(t); }

  // o bloco onde está a posição p (ou null, numa linha vazia)
  blocoEm(p) { return this.faixas.find(b => b.a <= p && p <= b.b) || null; }

  // insere um bloco novo (imagem, vídeo, nota…) depois do parágrafo do cursor; '@' = onde o cursor fica
  addBlock(text) {
    const k = text.indexOf('@');
    this.poeBloco(k < 0 ? text : text.slice(0, k) + text.slice(k + 1), k);
  }
  poeBloco(x, k = -1, em) {
    this.snapshot();
    const t = this.folha.valor(), p = em === undefined ? this.ta.selectionEnd : em, bl = em === undefined ? this.blocoEm(p) : null, at = bl ? bl.b : p;
    const a = t.slice(0, at), b = t.slice(at);
    const pre = !a.trim() || a.endsWith('\n\n') ? '' : a.endsWith('\n') ? '\n' : '\n\n', pos = b.startsWith('\n\n') ? '' : b.startsWith('\n') ? '\n' : '\n\n';
    const i = at + pre.length;
    this.folha.trocar(at, at, pre + x + pos, k >= 0 ? i + k : i + x.length + 2);
    if (k >= 0) this.ta.focus();
    this.snapshot();
    return i;
  }
  // simulação HTML: bloco próprio, já mostrando o cartão com ▶
  addSim(md) { this.poeBloco(md); }

  async colar(arqs) {
    for (const f of arqs) {
      try { const im = await NB.storeImage(f); this.poeBloco('![](img:' + im.fileId + ')'); this.selectImage(im.fileId); } catch (er) { toast(er.message); }
    }
  }

  imageMenu(e) {
    const r = e.currentTarget.getBoundingClientRect();
    const put = blob => blob && this.colar([blob]);
    popMenu(r.left, r.bottom + 4, [
      { icon: 'copy', label: 'Colar imagem copiada', onclick: async () => { const b = await NB.clipboardImage(); if (b) put(b); else toast('Nenhuma imagem copiada. Copie uma imagem (ou use Ctrl+V dentro do texto).'); } },
      { icon: 'image', label: 'Escolher arquivo (foto, figura, GIF)…', onclick: async () => put(await NB.pickImageFile()) },
      { icon: 'desenho', label: 'Desenhar em tela cheia', onclick: () => this.desenho() },
      '-',
      ...simItems(r.left, r.bottom + 4, md => this.addSim(md)),
    ]);
  }

  async desenho() {
    const t = this.doc.id, id = await novoDesenho(t, md => { if (!this.root.isConnected || this.doc?.id !== t) return false; this.poeBloco(md); return true; });
    if (id) this.selectImage(id);
  }
  async editaDesenho(id) {
    const t = this.doc.id; this.imgDeselect(); this.snapshot();
    const n = await editarDesenho(t, id, () => this.root.isConnected && this.doc?.id === t && this.folha); if (n) { this.snapshot(); this.selectImage(n); }
  }

  async addVideo() {
    const V = await import('./video.js'), r = await V.anexarVideo({ nota: true });
    if (!r) return;
    if (r.so) this.insert('[' + (r.arquivo ? '' : '▶ ') + (r.titulo || 'Vídeo do ' + V.origemVideo(r.url)) + '](' + V.limpaUrl(r.url) + ')');
    else this.poeBloco(V.mdVideo(r.url, r.titulo));
  }

  async addAudio() {
    const r = await recordVoiceNote('Nota de voz');
    if (!r) return;
    this.poeBloco('![Nota de voz · ' + new Date().toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) + '](audio:' + r.audioId + ')');
  }

  insertTable(rows, cols) { this.poeBloco(this.tableText(rows, cols)); }

  // figura ou trecho arrastado para cá: entra entre os parágrafos, onde foi solto
  async dropAt(x, y, p) {
    if (p.kind === 'doc') {   // documento arrastado da biblioteca: vira link (ou o vídeo)
      const d = await S.getDoc(p.docId); if (!d || d.id === this.doc.id) return;
      this.folha.ponto(x, y);
      if (d.kind === 'video') this.poeBloco((await import('./video.js')).mdVideo(d.url, S.docTitle(d).replace(/[[\]\n]/g, ' ')));
      else this.insert(linkDoc(d));
      toast(d.kind === 'video' ? 'Vídeo colocado na nota.' : 'Link para “' + S.docTitle(d) + '” colocado na nota.');
      return;
    }
    const f = this.faixas, fim = this.folha.valor().length;
    const i = f.findIndex((b, k) => y < (this.folha.topoDe(b.a) + (f[k + 1] ? this.folha.topoDe(f[k + 1].a) : this.folha.topoDe(fim) + 26)) / 2);
    const at = i < 0 ? fim : f[i].a;
    const src = p.docId && p.docId !== this.doc.id ? sourceLink(p) : '';
    if (p.kind === 'image' && p.blob) {
      let im;
      try { im = await NB.storeImage(p.blob); } catch (e) { toast(e.message); return; }
      this.poeBloco('![](img:' + im.fileId + ')' + (src ? '\n\n*Fonte: ' + src + '*' : ''), -1, at);
      this.selectImage(im.fileId);
      toast('Figura inserida no texto.');
      return;
    }
    if (p.text) {
      this.poeBloco(p.docId === this.doc.id ? '> ' + p.text : quoteMd(p), -1, at);
      toast('Trecho inserido no texto.');
    }
  }

  // ---------- links ----------
  async linkPagina() {
    const ta = this.ta, s = ta.selectionStart, e = ta.selectionEnd;
    const md = await (await import('./material.js')).escolherPagina({ pids: this.doc.projects || [], texto: ta.value.slice(s, e) }); if (!md) return;
    this.snapshot(); ta.focus(); ta.setSelectionRange(s, e); this.insert(md + (e > s ? '' : ' '));
  }
  async linkMenu() {
    const ta = this.ta; const s = ta.selectionStart, e = ta.selectionEnd;
    const selText = ta.value.slice(s, e);
    const r = await pickLinkTarget(this.doc);
    if (!r) return;
    this.snapshot(); ta.focus(); ta.setSelectionRange(s, e);
    if (r.wiki) this.insert('[[#' + r.wiki + (selText ? '|' + selText : '') + ']]');
    else this.insert('[' + (selText || r.label) + '](' + r.href + ')');
  }

  onLink(href) {
    if (/^#h-/.test(href)) { this.scrollToKey(href.slice(1), true); return; }
    const g = parseGo(href);
    if (g) {
      if (!this.app.split && g.docId === this.doc.id) { this.scrollToKey(g.key || 'top', true); return; }
    }
    seguirLink(this.app, href, this.sideIdx);
  }

  // ---------- tamanho das imagens: ![legenda|largura](img:ID) ----------
  imgSelect(p, img) {
    this.imgDeselect();
    const id = img.dataset.file; if (!id) return;
    const wrap = h('div.imgsel');
    const place = () => {
      const r = img.getBoundingClientRect(), a = this.article.getBoundingClientRect();
      Object.assign(wrap.style, { left: (r.left - a.left) + 'px', top: (r.top - a.top) + 'px', width: r.width + 'px', height: r.height + 'px' });
    };
    const full = () => { const cs = getComputedStyle(this.article); return this.article.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight); };
    const set = w => { this.setImgWidth(p, id, Math.round(w)); };
    const handle = h('div.imghandle', { title: 'Arraste para mudar o tamanho' });
    handle.addEventListener('pointerdown', e => {
      e.preventDefault(); e.stopPropagation();
      handle.setPointerCapture(e.pointerId);
      const x0 = e.clientX, w0 = img.getBoundingClientRect().width;
      const mv = ev => { img.style.width = Math.max(40, Math.min(full(), w0 + (ev.clientX - x0))) + 'px'; place(); };
      const up = () => { handle.removeEventListener('pointermove', mv); handle.removeEventListener('pointerup', up); set(img.getBoundingClientRect().width); };
      handle.addEventListener('pointermove', mv); handle.addEventListener('pointerup', up);
    });
    // a barra não pode passar da tela: em figura encostada à direita, ela anda para a esquerda
    const cabe = () => { bar.style.left = '0'; const b = bar.getBoundingClientRect(), m = this.flow.getBoundingClientRect(); bar.style.left = Math.min(0, Math.max(m.left + 4 - b.left, m.right - 8 - b.right)) + 'px'; };
    const bar = h('div.imgbar', [25, 50, 75, 100].map(p => h('button', { type: 'button', onclick: ev => { ev.stopPropagation(); set(full() * p / 100); } }, p + '%')),
      h('button', { type: 'button', title: 'Tamanho original', onclick: ev => { ev.stopPropagation(); this.setImgWidth(p, id, 0); } }, 'Original'),
      h('button.danger', { type: 'button', onclick: ev => { ev.stopPropagation(); const m = this.imgEm(p, id); this.imgDeselect(); if (m) { this.snapshot(); this.folha.tirar(m.a, m.b); this.snapshot(); } } }, 'Remover'));
    desenhoDe(id).then(d => { if (!d || !wrap.isConnected) return; bar.prepend(h('button', { type: 'button', onclick: ev => { ev.stopPropagation(); this.editaDesenho(id); } }, 'Editar desenho'), temAnimacao(d) ? h('button', { type: 'button', onclick: ev => { ev.stopPropagation(); salvarGif(id); } }, 'GIF') : ''); cabe(); });
    wrap.append(handle, bar);
    this.article.appendChild(wrap);
    place(); cabe();
    this.imgSel = { wrap, id };
    setTimeout(() => {
      this.imgOff = ev => { if (!wrap.contains(ev.target) && ev.target !== img) this.imgDeselect(); };
      document.addEventListener('pointerdown', this.imgOff, true);
    }, 0);
  }
  imgDeselect() {
    if (this.imgSel) { this.imgSel.wrap.remove(); this.imgSel = null; }
    if (this.imgOff) { document.removeEventListener('pointerdown', this.imgOff, true); this.imgOff = null; }
  }
  // onde está a figura no Markdown (a primeira com esse arquivo a partir de p)
  imgEm(p, id) {
    const re = new RegExp('!\\[([^\\]|]*)(?:\\|\\d+)?\\]\\(img:' + id + '\\)', 'g'); re.lastIndex = Math.max(0, p);
    const t = this.folha.valor(), m = re.exec(t) || (re.lastIndex = 0, re.exec(t));
    return m ? { a: m.index, b: m.index + m[0].length, alt: m[1] } : null;
  }
  setImgWidth(p, id, w) {
    const m = this.imgEm(p, id); if (!m) return;
    this.snapshot();
    this.folha.trocar(m.a, m.b, '![' + m.alt + (w ? '|' + w : '') + '](img:' + id + ')');
    this.snapshot();
    this.selectImage(id, m.a);
  }
  // depois de inserir/colar: já mostra o ajuste de tamanho
  selectImage(id, p = 0) {
    requestAnimationFrame(() => {
      const L = [...this.article.querySelectorAll(`img.mdimg[data-file="${id}"]`)], img = L.find(x => this.folha.v.posAtDOM(x) >= p) || L[0];
      if (!img) return;
      const go = () => { img.scrollIntoView({ block: 'nearest' }); this.imgSelect(this.folha.v.posAtDOM(img), img); };
      if (img.complete && img.naturalWidth) go(); else img.addEventListener('load', go, { once: true });
    });
  }

  // ---------- tabela ----------
  tableEditor(ini, fim) {
    const lines = this.folha.valor().slice(ini, fim).split('\n');
    const a = lines.findIndex(l => l.trim().startsWith('|'));
    let b = a; while (b + 1 < lines.length && lines[b + 1].trim().startsWith('|')) b++;
    const t = a >= 0 ? parseTable(lines.slice(a, b + 1).join('\n')) : null;
    if (!t) { this.folha.cursor(ini + 1); return; }
    const grid = h('div.tegrid');
    const render = () => {
      clear(grid);
      grid.style.gridTemplateColumns = 'repeat(' + t.head.length + ', minmax(110px, 1fr)) 36px';
      const cell = (row, j, isHead) => { const inp = h('input' + (isHead ? '.th' : ''), { type: 'text', value: row[j] || '' }); inp.addEventListener('input', () => { row[j] = inp.value; }); return inp; };
      t.head.forEach((_, j) => grid.appendChild(cell(t.head, j, true)));
      grid.appendChild(h('span'));
      t.rows.forEach((row, ri) => {
        row.forEach((_, j) => grid.appendChild(cell(row, j)));
        grid.appendChild(h('button.ibtn.small', { type: 'button', title: 'Apagar esta linha', onclick: () => { t.rows.splice(ri, 1); render(); } }, icon('trash', 16)));
      });
      t.head.forEach((_, j) => grid.appendChild(h('button.sbtn.small', { type: 'button', title: 'Apagar esta coluna', onclick: () => { if (t.head.length < 2) return; t.head.splice(j, 1); t.align.splice(j, 1); t.rows.forEach(r => r.splice(j, 1)); render(); } }, '✕ col.')));
    };
    render();
    const m = modal('Tabela', h('div.teditor',
      h('p.muted', 'Edite as células. Pode usar $equações$ e **negrito** dentro delas.'),
      h('div.tescroll', grid),
      h('div.btnrow',
        h('button.sbtn', { type: 'button', onclick: () => { t.rows.push(t.head.map(() => '')); render(); } }, '+ Linha'),
        h('button.sbtn', { type: 'button', onclick: () => { t.head.push('Coluna ' + (t.head.length + 1)); t.align.push('l'); t.rows.forEach(r => r.push('')); render(); } }, '+ Coluna'),
        h('button.sbtn', { type: 'button', onclick: () => { m.close(); this.folha.cursor(ini + 2); } }, 'Editar como texto'))), [
      { label: 'Cancelar' },
      { label: 'Salvar', primary: true, onclick: c => {
        c();
        this.snapshot();
        lines.splice(a, b - a + 1, ...tableMarkdown(t).split('\n'));
        this.folha.trocar(ini, fim, lines.join('\n'));
        this.snapshot();
      } },
    ], { wide: true, focus: false });
  }

  // ---------- seleção no texto formatado: Digest, realce, link, nota… ----------
  hideSel() { this.selMenu.classList.remove('show'); }
  onSelection() {
    if (!this.root.isConnected || !this.doc || !this.folha.focada()) { this.hideSel(); return; }
    const a = this.ta.selectionStart, z = this.ta.selectionEnd, bruto = this.folha.valor().slice(a, z);
    const text = a === z ? '' : plainText(bruto);
    const rect = text ? this.folha.caixa(a, z) : null;
    if (!rect) { this.hideSel(); return; }
    const sel = { a, z, bruto };
    const b = (ic, label, fn) => h('button.mbtn', { type: 'button', onpointerdown: e => e.preventDefault(), onclick: () => { this.hideSel(); fn(); } }, icon(ic, 18), h('span', label));
    clear(this.selMenu);
    this.selMenu.append(
      b('digest', 'Digest', () => this.toDigest(sel, text)),
      b('marker', 'Realçar', () => this.wrapSel('==', '==')),
      b('link', 'Link', async () => { const r = await pickLinkTarget(this.doc); if (r) this.wrapText(sel, r.wiki ? '[[#' + r.wiki + '|' : '[', r.wiki ? ']]' : '](' + r.href + ')'); }),
      b('callout', 'Caixa', () => calloutMenu(Math.max(8, rect.left), rect.bottom + 8, t => this.calloutFromSel(sel, t))),
      b('note', 'Nota', () => { this.addBlock('> [!note] Sobre “' + text.slice(0, 60) + (text.length > 60 ? '…' : '') + '”\n> @'); }),
      b('copy', 'Copiar', () => { copyText(text); toast('Copiado.'); }),
      b('translate', 'Traduzir', () => translatePop(text, rect, this.doc)),
      b('wiki', 'Wikipédia', () => wikiPop(text, rect)),
      b('sigma', 'Índice n,k', async () => (await import('./nkdb.js')).nkPop(text, rect)));
    const dg = h('button.mbtn', { type: 'button', title: 'Arraste o trecho para um caderno, outro texto ou o Paperleaf' }, icon('grip', 18), h('span', 'Arrastar'));
    makeDraggable(dg, () => ({ kind: 'text', text, docId: this.doc.id, pageKey: this.nearestHeading(a), y: 0, title: S.docTitle(this.doc), label: pageLabel(this.nearestHeading(a), this.doc) }));
    dg.addEventListener('pointerdown', e => (e.pointerType !== 'mouse' || window.AndroidBridge) && setTimeout(() => this.hideSel(), 60));
    this.selMenu.appendChild(dg);
    this.selMenu.classList.add('show');
    const mr = this.selMenu.getBoundingClientRect();
    this.selMenu.style.left = Math.max(8, Math.min(innerWidth - mr.width - 8, rect.left + rect.width / 2 - mr.width / 2)) + 'px';
    this.selMenu.style.top = (rect.top - mr.height - 10 > 60 ? rect.top - mr.height - 10 : rect.bottom + 10) + 'px';
  }

  // onde está agora o trecho que foi selecionado (o texto pode ter mudado enquanto uma janela estava aberta)
  achar(sel) {
    const t = this.folha.valor();
    if (t.slice(sel.a, sel.z) === sel.bruto) return sel;
    const k = t.indexOf(sel.bruto); return k < 0 ? null : { a: k, z: k + sel.bruto.length, bruto: sel.bruto };
  }
  // põe marcas em volta do trecho
  wrapText(sel, a, z) {
    const s = this.achar(sel);
    if (!s) { toast('Esse trecho mudou. Selecione de novo.', 3500); return; }
    this.snapshot();
    const e = /^\s*/.exec(s.bruto)[0].length, d = /\s*$/.exec(s.bruto)[0].length, x = s.bruto.slice(e, s.bruto.length - d);
    this.folha.trocar(s.a + e, s.z - d, a + x + z, s.a + e + a.length + x.length + z.length);
    this.snapshot();
  }

  // o trecho selecionado vira uma caixa de nota (o resto do parágrafo fica antes e depois)
  calloutFromSel(sel, t) {
    const s = this.achar(sel); if (!s) return;
    this.snapshot();
    const v = this.folha.valor(), antes = v.slice(0, s.a).replace(/[ \t]+$/, ''), dep = v.slice(s.z).replace(/^[ \t]+/, '');
    const pre = !antes.trim() || antes.endsWith('\n\n') ? '' : antes.endsWith('\n') ? '\n' : '\n\n', pos = !dep || dep.startsWith('\n\n') ? '' : dep.startsWith('\n') ? '\n' : '\n\n';
    const co = calloutMd(t, s.bruto.trim().replace(/^>\s?/gm, ''));
    this.folha.trocar(antes.length, v.length - dep.length, pre + co + pos, antes.length + pre.length + co.length + pos.length);
    this.snapshot();
    toast('Caixa “' + t.label + '” criada.');
  }

  nearestHeading(p) {
    let key = 'top';
    for (const x of headings(this.folha.valor())) { if (x.at <= p) key = x.id; else break; }
    return key;
  }

  toDigest(sel, text) {
    const d = { doc: this.doc.id, name: S.docTitle(this.doc), page: 0, pageKey: this.nearestHeading(sel.a), quote: text, note: '', tags: [], area: [] };
    digestPanel(this.right, d, {
      onContinue: () => toast('Continuação não se aplica a textos: selecione o trecho inteiro.'),
      onClose: () => this.right.classList.remove('open'),
      onSaved: it => { this.right.classList.remove('open'); toast('Salvo no Digest.'); if (it) this.wrapText(sel, '[', '](digest:' + it.id + ')'); },
    });
    this.right.classList.add('open');
  }

  // ---------- painel lateral ----------
  toggleSide(tab) {
    if (tab && this.sideOpen && this.sideTab !== tab) { this.sideTab = tab; this.renderSide(); return; }
    this.sideOpen = !this.sideOpen;
    if (tab) this.sideTab = tab;
    this.sideTab = this.sideTab || 'sumario';
    this.side.classList.toggle('open', this.sideOpen);
    if (this.sideOpen) this.renderSide();
  }
  async renderSide() {
    const sd = this.side; clear(sd);
    const tabs = [['sumario', 'Sumário'], ['ligacoes', 'Ligações'], ['busca', 'Busca']];
    sd.appendChild(h('div.stabs', { role: 'tablist' }, tabs.map(([id, l]) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(this.sideTab === id), onclick: () => { this.sideTab = id; this.renderSide(); } }, l))));
    const body = h('div.sbody'); sd.appendChild(body);
    if (this.sideTab === 'sumario') {
      // títulos e caixas de nota, na ordem do texto
      const f = this.tocFilter || 'tudo';
      body.appendChild(h('div.chips.pad', [['tudo', 'Tudo'], ['titulos', 'Títulos'], ['caixas', 'Caixas de nota']].map(([id, l]) => h('button.chip', { type: 'button', 'aria-pressed': String(f === id), onclick: () => { this.tocFilter = id; this.renderSide(); } }, l))));
      const srcs = this.blocks;
      const all = headings(srcs.join('\n\n'));
      const cos = listCallouts(srcs);
      let hp = 0, any = false;
      const cCount = {};
      srcs.forEach((md, i) => {
        const nh = headings(md).length;
        if (f !== 'caixas') for (const x of all.slice(hp, hp + nh)) { any = true; body.appendChild(h('button.srow.toc' + Math.min(x.level, 4), { type: 'button', onclick: () => this.scrollToKey(x.id, true) }, h('span.clamp', x.text))); }
        hp += nh;
        if (f !== 'titulos') for (const c of cos.filter(x => x.i === i)) {
          any = true;
          const n = cCount[i] = (cCount[i] || 0); cCount[i]++;
          const ic = calloutIcon(c.t, 16); ic.style.color = c.t.color;
          body.appendChild(h('button.srow.cotoc', { type: 'button', onclick: () => this.scrollToKey('co-' + i + '-' + n, true) }, ic, h('div.grow', h('div.clamp', c.title), c.text ? h('div.muted.clamp', c.text.slice(0, 90)) : null)));
        }
      });
      if (!any) body.appendChild(h('p.muted.pad', f === 'caixas' ? 'Nenhuma caixa de nota. Use o botão ▣ da barra lateral, “Caixa” no menu de seleção ou “▣ Caixa” na barra de edição.' : 'Escreva títulos com #, ## ou ### (no começo da linha) e o sumário aparece aqui.'));
    } else if (this.sideTab === 'ligacoes') {
      const docs = await S.allDocs();
      const md = this.joined();
      const out = [];
      md.replace(/\[([^\]]*)\]\((leitor:\/\/[^)]+|digest:[\w-]+|paperleaf:\/\/[^)\s]+|https?:[^)\s]+)\)/g, (m, t, href) => { out.push({ t, href }); return m; });
      body.appendChild(h('div.shead', h('span', 'Saindo deste texto')));
      if (!out.length) body.appendChild(h('p.muted.pad', 'Use o botão 🔗 da barra (ou selecione um trecho e toque em Link).'));
      for (const o of out) {
        const go = /^leitor:\/\/([\w-]+)\/([\w-]*)/.exec(o.href);
        const d = go && docs.find(x => x.id === go[1]);
        const where = go ? (d ? S.docTitle(d) + (go[2] ? ', ' + pageLabel(go[2], d) : '') : 'documento apagado') : o.href.startsWith('digest:') ? 'Digest' : o.href;
        body.appendChild(h('button.srow', { type: 'button', onclick: () => this.onLink(go ? '#go=' + go[1] + '~' + go[2] + '~0' : o.href.startsWith('digest:') ? '#dg=' + o.href.slice(7) : o.href.startsWith('paperleaf:') ? '#pl=' + encodeURIComponent(o.href) : o.href) }, icon('fwd', 16), h('div.grow', h('div.clamp', o.t || '(link)'), h('div.muted.clamp', '→ ' + where))));
      }
      body.appendChild(h('div.shead', h('span', 'Chegando aqui')));
      await this.app.refreshLinkIndex();
      const inc = this.app.linksTo(this.doc.id).filter(a => a.docId !== this.doc.id);
      if (!inc.length) body.appendChild(h('p.muted.pad', 'Nenhum link aponta para este texto.'));
      for (const a of inc) {
        body.appendChild(h('button.srow', { type: 'button', onclick: () => this.app.openAt(a.docId, a.pageKey, a.rects ? a.rects[0][1] : 0) }, icon('back', 16), h('div.grow', h('div.clamp', a.srcTitle + ' · ' + a.srcLabel), h('div.muted.clamp', (a.text ? '“' + a.text + '” ' : '') + '→ ' + pageLabel(a.target.pageKey, this.doc)))));
      }
    } else {
      const inp = h('input', { type: 'search', placeholder: 'Buscar neste texto…', value: this.q || '' });
      const res = h('div');
      const run = () => {
        clear(res); this.q = inp.value;
        const q = inp.value.trim().toLowerCase(); if (q.length < 2) return;
        this.blocks.forEach((b, i) => {
          const t = plainText(b); const k = t.toLowerCase().indexOf(q);
          if (k >= 0) res.appendChild(h('button.srow', { type: 'button', onclick: () => { const x = this.faixas[i]; if (x) { this.folha.irPara(x.a, 'center'); this.folha.acender(x.a, x.b); } } },
            h('div.clamp', (k > 30 ? '…' : '') + t.slice(Math.max(0, k - 30), k), h('mark', t.slice(k, k + q.length)), t.slice(k + q.length, k + 80))));
        });
        if (!res.children.length) res.appendChild(h('p.muted.pad', 'Nada encontrado.'));
      };
      inp.addEventListener('input', run);
      body.append(h('div.pad', inp), res);
      run(); setTimeout(() => inp.focus(), 30);
    }
  }

  moreMenu(e) {
    popMenu(e.clientX - 220, e.clientY + 10, [
      { icon: 'note', label: 'Renomear', onclick: async () => { const n = await promptBox('Renomear', 'Nome', this.doc.name, 'Salvar'); if (n && n.trim()) { this.doc.name = n.trim(); await S.saveDoc(this.doc); this.titleEl.textContent = n.trim(); } } },
      { icon: 'doc', label: 'Editar tudo como Markdown', onclick: () => this.sourceMode() },
      { icon: 'bookmark', label: this.doc.fav ? 'Tirar dos favoritos' : 'Favoritar ★', onclick: async () => { this.doc.fav = !this.doc.fav; await S.saveDoc(this.doc); toast(this.doc.fav ? 'Nos favoritos.' : 'Fora dos favoritos.'); } },
      { icon: 'share', label: 'Compartilhar… (menu do Android)', onclick: async () => { await this.saveNow(); (await import('./share.js')).shareDoc(this.doc); } },
      { icon: 'article', label: 'Enviar ao Paperleaf (pelo DOI)…', onclick: async () => { await this.saveNow(); (await import('./paperleaf.js')).openSendText(this.doc); } },
      { icon: 'link', label: 'Copiar link deste título (colar numa nota daqui ou do Paperleaf)', onclick: () => { this.savePos(); const k = this.doc.lastKey || 'top'; copyText('[' + S.docTitle(this.doc) + (k === 'top' ? '' : ', ' + pageLabel(k, this.doc)) + '](leitor://' + this.doc.id + '/' + (k === 'top' ? '' : k) + ')'); toast('Link copiado.'); } },
      { icon: 'list', label: 'Sumário, ligações e busca', onclick: () => this.toggleSide() },
      { icon: 'folder', label: 'Projetos…', onclick: async () => { const { openProjectsDialog } = await import('./dialogs.js'); openProjectsDialog(this.doc); } },
      { icon: 'digest', label: 'Abrir o Digest', onclick: () => this.app.showDigest() },
      document.documentElement.dataset.eink ? null : { icon: 'pages', label: 'Abrir em nova janela (DeX, computador)', onclick: () => this.app.newWindow(this.doc.id) },
      { icon: 'gear', label: 'Configurações', onclick: () => this.app.openSettings() },
    ]);
  }

  // o texto inteiro numa caixa só (para colar ou reorganizar muita coisa de uma vez)
  sourceMode() {
    const ta = h('textarea.tdsource', { spellcheck: true });
    ta.value = this.joined();
    modal('Markdown do texto inteiro', ta, [
      { label: 'Cancelar' },
      { label: 'Aplicar', primary: true, onclick: c => { c(); this.snapshot(); this.folha.receber(ta.value); this.scheduleSave(); this.snapshot(); } },
    ], { wide: true });
  }
}

// ---------- escolher destino de link (usado no texto) ----------
export async function pickLinkTarget(doc) {
  const docs = await S.allDocs();
  const dg = await S.digest();
  const st = await S.settings();
  return new Promise(resolve => {
    let type = 'secao', done = false;
    const state = { docId: '', key: '', url: 'https://', file: '', dg: '', sec: '' };
    const tabs = h('div.chips'); const panel = h('div.lbpanel');
    let pl = null;
    const render = async () => {
      clear(tabs); clear(panel);
      for (const [id, l] of [['secao', 'Seção deste texto'], ['doc', 'PDF, caderno ou texto'], ['pl', 'Paperleaf'], ['digest', 'Digest'], ['obsidian', 'Obsidian'], ['url', 'Site']]) tabs.appendChild(h('button.chip', { type: 'button', 'aria-pressed': String(type === id), onclick: () => { type = id; render(); } }, l));
      if (type === 'secao') {
        const hs = headings(doc.md || '');
        if (!hs.length) { panel.appendChild(h('p.muted', 'Este texto ainda não tem títulos (#, ##, ###).')); return; }
        if (!state.sec) state.sec = hs[0].text;
        const sel = h('select', { onchange: () => { state.sec = sel.value; } }, hs.map(x => h('option', { value: x.text }, ' '.repeat(x.level - 1) + x.text)));
        sel.value = state.sec;
        panel.appendChild(h('label.field', h('span', 'Título'), sel));
      } else if (type === 'doc') {
        const others = docs.filter(d => d.id !== doc.id);
        if (!others.length) { panel.appendChild(h('p.muted', 'Não há outros documentos na biblioteca.')); return; }
        if (!state.docId) state.docId = others[0].id;
        const ds = h('select', { onchange: () => { state.docId = ds.value; state.key = ''; render(); } }, others.map(d => h('option', { value: d.id }, (d.kind === 'notebook' ? '📓 ' : d.kind === 'text' ? '📝 ' : '📄 ') + S.docTitle(d))));
        ds.value = state.docId;
        const d = others.find(x => x.id === state.docId);
        let pages = [];
        try { pages = d.kind === 'notebook' ? NB.nbPageList(d) : d.kind === 'text' ? textTargets(d) : pageList(d, await openPdf(d)); } catch (e) { pages = []; }
        if (!state.key && pages[0]) state.key = pages[0].key;
        const ps = h('select', { onchange: () => { state.key = ps.value; } }, pages.map(p => h('option', { value: p.key }, p.kind === 'hd' ? p.label : p.kind === 'nb' ? (p.n ? 'Página ' + p.n : 'Capa') : p.kind === 'pdf' ? 'Página ' + p.n : 'Página em branco')));
        ps.value = state.key;
        panel.append(h('label.field', h('span', 'Documento'), ds), h('label.field', h('span', d.kind === 'text' ? 'Seção' : 'Página'), ps));
      } else if (type === 'pl') pl = escolherPl(panel);
      else if (type === 'digest') {
        const inp = h('input', { type: 'search', placeholder: 'Buscar no Digest…' });
        const list = h('div.picklist.short');
        const fill = () => { clear(list); for (const it of dgFilter(dg, { text: inp.value }, 'recentes').slice(0, 40)) list.appendChild(h('button.pickrow', { type: 'button', 'aria-pressed': String(state.dg === it.id), onclick: () => { state.dg = it.id; fill(); } }, h('span.clamp', it.quote || it.note), h('span.muted', it.src.name))); };
        inp.addEventListener('input', fill); fill();
        panel.append(inp, list);
      } else if (type === 'obsidian') {
        const inp = h('input', { type: 'text', placeholder: 'Nome da nota no Obsidian', value: state.file });
        inp.addEventListener('input', () => { state.file = inp.value; });
        panel.append(h('label.field', h('span', 'Nota do Obsidian'), inp));
      } else {
        const inp = h('input', { type: 'url', value: state.url });
        inp.addEventListener('input', () => { state.url = inp.value; });
        panel.append(h('label.field', h('span', 'Endereço do site'), inp));
      }
    };
    render();
    modal('Link', h('div', tabs, panel), [
      { label: 'Cancelar' },
      { label: 'Inserir link', primary: true, onclick: c => {
        let r = null;
        if (type === 'secao') { if (!state.sec) return; r = { wiki: state.sec, label: state.sec }; }
        else if (type === 'doc') { const d = docs.find(x => x.id === state.docId); if (!d) return; r = { href: 'leitor://' + d.id + '/' + (state.key === 'top' ? '' : state.key), label: S.docTitle(d) + (state.key && state.key !== 'top' ? ', ' + pageLabel(state.key, d) : '') }; }
        else if (type === 'pl') { r = pl && pl.valor(); if (!r) { toast('Escolha uma página do Paperleaf.'); return; } }
        else if (type === 'digest') { if (!state.dg) { toast('Escolha um trecho do Digest.'); return; } const it = dgFind(dg, state.dg); r = { href: 'digest:' + state.dg, label: 'Digest: ' + ((it && (it.quote || it.note)) || '').slice(0, 40) }; }
        else if (type === 'obsidian') { if (!state.file.trim()) return; r = { href: 'obsidian://open?' + (st.obsidianVault ? 'vault=' + encodeURIComponent(st.obsidianVault) + '&' : '') + 'file=' + encodeURIComponent(state.file.trim()), label: state.file.trim() }; }
        else { if (!/^(https?:\/\/.+\..+|(paperleaf|leitor):\/\/\w+\/.*)/.test(state.url)) { toast('Endereço inválido.'); return; } r = { href: state.url.trim(), label: state.url.trim() }; }
        done = true; c(); resolve(r);
      } },
    ], { wide: true, focus: false, onclose: () => { if (!done) resolve(null); } });
  });
}

// ---------- exportar ----------
async function obsidianMd(doc, files, folder) {
  const docs = await S.allDocs();
  const name = safeName(doc.name);
  let md = doc.md || '';
  const blocks = splitBlocks(md);
  const num = numberAll([{ id: 0, md }]);
  md = markdownForObsidian(md, 0, num.labels);
  void blocks;
  for (const id of textFileIds(md)) {
    const b = await S.audioBlob(id);
    if (!b) continue;
    const ext = /png/.test(b.type) ? 'png' : /jpe?g/.test(b.type) ? 'jpg' : /gif/.test(b.type) ? 'gif' : /webp/.test(b.type) ? 'webp' : /mp4/.test(b.type) ? 'm4a' : /ogg/.test(b.type) ? 'ogg' : 'webm';
    const fn = name + '-' + id + '.' + ext;
    if (files) files[folder + '/Anexos/' + fn] = new Uint8Array(await b.arrayBuffer());
    md = md.replace(new RegExp('!\\[([^\\]]*)\\]\\((?:img|audio):' + id + '\\)', 'g'), (m, alt) => { const w = (alt.match(/\|(\d+)$/) || [])[1]; return '![[' + fn + (w ? '|' + w : '') + ']]'; });
  }
  md = md.replace(/\[([^\]]*)\]\(leitor:\/\/([\w-]+)\/([\w-]*)[^)]*\)/g, (m, t, id, key) => { const d = docs.find(x => x.id === id); return t + (d ? ' (→ ' + S.docTitle(d) + (key ? ', ' + pageLabel(key, d) : '') + ')' : ''); });
  md = md.replace(/\[([^\]]*)\]\(digest:[\w-]+\)/g, '$1');
  md = md.replace(/^[ \t]*(https?:\/\/(?:www\.)?(?:youtube\.com|youtu\.be)\/\S+)[ \t]*$/gm, '![]($1)')
    .replace(/^[ \t]*!\[([^\]\n]*)\]\((https?:\/\/[^\s)]+)\)[ \t]*$/gm, (m, t, u) => { const v = videoDe(u); return v && v.tipo === 'od' ? '[▶ ' + (t || 'Vídeo do OneDrive') + '](' + u.replace(/#incorporar$/, '') + ')' : m; });
  md = md.replace(/^([ \t]*)!\[([^\]\n]*)\]\((drcloud:a\?[^\s)]+)\)[ \t]*$/gm, (m, a, t, u) => a + '[▶ ' + (t || 'Vídeo do Dr Cloud') + '](' + u + ')');
  md = md.replace(/^[ \t]*\[\[(?:sumario|sumário|toc)\]\][ \t]*$/gim, '');
  return md;
}

export async function textObsidianFiles(doc, folder = 'Textos') {
  const files = {};
  const md = await obsidianMd(doc, files, folder);
  files[folder + '/' + safeName(doc.name) + '.md'] = new TextEncoder().encode(md);
  return files;
}

// PDF: blocos desenhados em sequência numa página A4 (texto e equações viram imagem).
// opts.rm (versão para o reMarkable): bloco maior que a página é cortado entre linhas (em vez de encolhido),
// cada palavra ganha uma camada de texto invisível (dá para selecionar, buscar e destacar) e os trechos do
// Digest deste texto vão num pacote escondido que o RM2 Digest recebe. opts.rmOut recebe { digest }.
export async function textPdf(doc, opts = {}) {
  const PL = await import('../vendor/pdf-lib.esm.min.js');
  const { PDFDocument, rgb, StandardFonts } = PL;
  const rm = !!opts.rm;
  const pdf = await PDFDocument.create();
  pdf.setTitle(doc.name); pdf.setCreator('Glaux Alexandria');
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const W = 595.28, H = 841.89, M = 56, CW = W - 2 * M;
  let page = pdf.addPage([W, H]); let y = M;
  const pagesOut = [page];
  const newPage = () => { page = pdf.addPage([W, H]); pagesOut.push(page); y = M; };
  const need = hh => { if (y + hh > H - M && y > M) newPage(); };
  const blocks = splitBlocks(doc.md || '');
  const num = numberAll(blocks.map((md, i) => ({ id: i, md })));
  const hs = headings(doc.md || '');
  const tocHtml = '<p><b>Sumário</b></p><ul>' + hs.map(x => '<li style="margin-left:' + (x.level - 1) * 14 + 'px;list-style:none">' + x.text.replace(/</g, '&lt;') + '</li>').join('') + '</ul>';
  const where = [];   // por bloco: índice da página onde começa
  const fontKeys = new Map();
  // camada de texto invisível: cada palavra no lugar dela, esticada para a largura medida (Tz)
  const textLayer = (pg, words, ox, oy, k) => {
    if (!words || !words.length) return;
    let key = fontKeys.get(pg);
    if (!key) { key = pg.node.newFontDictionary('LtTx', font.ref); fontKeys.set(pg, key); }
    const ops = [PL.beginText(), PL.setTextRenderingMode(PL.TextRenderingMode.Invisible)];
    for (const wd of words) {
      let t = wd.t.replace(/[^\x20-\x7e\xa0-\xff–—‘’“”•…]/g, '');
      if (!t) continue;
      let enc; try { enc = font.encodeText(t); } catch (e) { continue; }
      const size = Math.max(2, wd.fs * k);
      const natural = font.widthOfTextAtSize(t, size);
      const tz = natural > 0 ? Math.max(20, Math.min(400, (wd.w * k) / natural * 100)) : 100;
      const bx = ox + wd.x * k, by = H - (oy + (wd.y + wd.h * 0.78) * k);
      ops.push(PL.setFontAndSize(key, size), PL.setCharacterSqueeze(tz), PL.setTextMatrix(1, 0, 0, 1, bx, by), PL.showText(enc));
    }
    ops.push(PL.endText());
    pg.pushOperators(...ops);
  };
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i].trim();
    const im = b.match(/^!\[[^\]]*?(?:\|(\d+))?\]\(img:([\w-]+)\)$/);
    const au = b.match(/^!\[([^\]]*)\]\(audio:([\w-]+)\)$/);
    const vm = [...b.matchAll(LINHA_VIDEO)][0], yt = vm && videoDe(vm[2]);
    try {
      if (im) {
        const blob = await S.audioBlob(im[2]); if (!blob) continue;
        let bytes = new Uint8Array(await blob.arrayBuffer()); let img;
        if (/png/.test(blob.type)) img = await pdf.embedPng(bytes);
        else if (/jpe?g/.test(blob.type)) img = await pdf.embedJpg(bytes);
        else { const u = URL.createObjectURL(blob); const el = await new Promise((res, rej) => { const x = new Image(); x.onload = () => res(x); x.onerror = rej; x.src = u; }); const c = document.createElement('canvas'); c.width = el.naturalWidth; c.height = el.naturalHeight; c.getContext('2d').drawImage(el, 0, 0); URL.revokeObjectURL(u); bytes = new Uint8Array(await (await new Promise(r => c.toBlob(r, 'image/png'))).arrayBuffer()); img = await pdf.embedPng(bytes); }
        let w = Math.min(CW, im[1] ? +im[1] * 0.75 : img.width * 0.75), hh = w * img.height / img.width;
        if (hh > H - 2 * M) { hh = H - 2 * M; w = hh * img.width / img.height; }
        need(hh + 10);
        where[i] = pagesOut.length - 1;
        page.drawImage(img, { x: M + (CW - w) / 2, y: H - y - hh, width: w, height: hh });
        y += hh + 12;
        continue;
      }
      let html;
      if (au) { html = '<p>🎙 ' + (au[1] || 'Nota de voz') + ' <i>(áudio anexado a este PDF)</i></p>'; const blob = await S.audioBlob(au[2]); if (blob && !rm) await pdf.attach(new Uint8Array(await blob.arrayBuffer()), 'audio-' + au[2] + '.webm', { mimeType: blob.type || 'audio/webm', description: au[1] || 'Nota de voz' }); }
      else if (yt) html = '<p>▶ ' + (vm[1] ? vm[1].replace(/[&<]/g, c => c === '&' ? '&amp;' : '&lt;') + ' · ' : '') + (yt.tipo === 'dc' ? 'Vídeo do Dr Cloud' : yt.tipo === 'yt' ? 'Vídeo do YouTube: https://youtu.be/' + yt.id + (yt.t ? '?t=' + yt.t : '') : 'Vídeo do OneDrive: ' + vm[2].replace(/#incorporar$/, '').replace(/&/g, '&amp;').replace(/</g, '&lt;')) + '</p>';
      else if (/^\[\[(sumario|sumário|toc)\]\]$/i.test(b)) html = tocHtml;
      else html = renderMarkdown(b, num.starts[i] || 0, num.labels);
      const r = await NB.rasterBox(html, CW, 3, { words: rm });
      const png = await pdf.embedPng(r.png);
      let hh = r.h, w = CW;
      if (!rm || hh <= H - 2 * M) {
        if (hh > H - 2 * M) { const k = (H - 2 * M) / hh; hh *= k; w *= k; }
        need(hh);
        where[i] = pagesOut.length - 1;
        page.drawImage(png, { x: M, y: H - y - hh, width: w, height: hh });
        if (rm) textLayer(page, r.words, M, y, w / CW);
        y += hh + 4;
        continue;
      }
      // bloco maior que a página (versão reMarkable): corta entre linhas e continua na página seguinte
      if (H - M - y < 90) newPage();
      where[i] = pagesOut.length - 1;
      const bottoms = [...new Set((r.words || []).map(wd => Math.round(wd.y + wd.h + 1)))].sort((a, b2) => a - b2);
      let o = 0;
      while (o < hh - 0.5) {
        const avail = H - M - y;
        let c = hh;
        if (hh - o > avail) {
          const cands = bottoms.filter(v => v > o + 30 && v <= o + avail);
          c = cands.length ? cands[cands.length - 1] : o + avail;
        }
        page.pushOperators(PL.pushGraphicsState(), PL.rectangle(M - 2, H - y - (c - o), CW + 4, c - o), PL.clip(), PL.endPath());
        page.drawImage(png, { x: M, y: H - (y - o) - hh, width: CW, height: hh });
        page.pushOperators(PL.popGraphicsState());
        textLayer(page, (r.words || []).filter(wd => wd.y >= o - 1 && wd.y + wd.h <= c + 1).map(wd => Object.assign({}, wd, { y: wd.y - o })), M, y, 1);
        y += c - o + 4;
        o = c;
        if (o < hh - 0.5) newPage();
      }
    } catch (e) {
      console.warn('bloco', e);
      need(16);
      where[i] = pagesOut.length - 1;
      page.drawText(plainText(b).slice(0, 500), { x: M, y: H - y - 12, size: 10, font, maxWidth: CW, lineHeight: 13, color: rgb(0.1, 0.1, 0.1) });
      y += 30;
    }
  }
  if (rm) {
    // Digest: o trecho é procurado no texto de cada bloco para saber em que página do PDF ele ficou
    const { embedRmPackage } = await import('./export.js');
    const norm = t => plainText(String(t || '')).toLowerCase().replace(/\s+/g, ' ').trim();
    const texts = blocks.map(b => norm(b));
    const pageFor = it => {
      const q = norm(it.quote).slice(0, 60);
      if (q.length >= 6) { const k = texts.findIndex(t => t.includes(q)); if (k >= 0 && where[k] !== undefined) return where[k]; }
      if (it.pageKey && it.pageKey !== 'top') { const hd = hs.find(x => x.id === it.pageKey); if (hd) { const k = blocks.findIndex(bb => /^#{1,6}\s/.test(bb.trim()) && norm(bb).includes(norm(hd.text))); if (k >= 0 && where[k] !== undefined) return where[k]; } }
      return 0;
    };
    const dg = await S.digest();
    const digest = dg.items.filter(it => it.src.doc === doc.id).map(it => ({ ext: it.id, pdfPage: pageFor(it), pdfPageEnd: -1, quote: it.quote, note: it.note, tags: it.tags, area: it.area, created: it.created, updated: it.updated }));
    embedRmPackage(pdf, { app: 'leitor-pesquisa', kind: 'rm', v: 1, exported: Date.now(), doc: { id: doc.id, name: doc.name, text: true }, pages: pagesOut.map(() => ({ w: W, h: H })), notes: [], digest });
    if (opts.rmOut) { opts.rmOut.notes = 0; opts.rmOut.digest = digest.length; opts.rmOut.pages = pagesOut.length; }
  }
  return pdf.save();
}

export function openTextExport(doc) {
  if (!doc) return;
  const name = safeName(doc.name);
  modal('Exportar texto', h('div',
    h('p.muted', 'Markdown: o arquivo .md abre no Obsidian e em qualquer editor (equações numeradas com \\tag, imagens e áudios no pacote). PDF: o texto e as equações saem como imagem.'),
    h('div.btnrow',
      h('button.pbtn', { type: 'button', onclick: async () => { toast('Gerando…'); const { zipSync } = await import('../vendor/fflate.js'); downloadBlob(new Blob([zipSync(await textObsidianFiles(doc))], { type: 'application/zip' }), name + '-Obsidian.zip'); } }, 'Pacote Obsidian (.zip)'),
      h('button.sbtn', { type: 'button', onclick: async () => { const md = await obsidianMd(doc, null, 'Textos'); downloadBlob(new Blob([md], { type: 'text/markdown' }), name + '.md'); } }, 'Só o arquivo .md'),
      h('button.sbtn', { type: 'button', onclick: async () => { toast('Gerando o PDF…', 8000); downloadBlob(new Blob([await textPdf(doc)], { type: 'application/pdf' }), name + '.pdf'); } }, 'Salvar PDF'),
      h('button.sbtn', { type: 'button', onclick: async () => { toast('Gerando o PDF…', 8000); shareFile(new Blob([await textPdf(doc)], { type: 'application/pdf' }), name + '.pdf'); } }, 'Compartilhar PDF'),
      h('button.sbtn', { type: 'button', onclick: async () => (await import('./remarkable.js')).sendToRemarkable(doc) }, 'Enviar ao reMarkable'))), [{ label: 'Fechar' }]);
}
