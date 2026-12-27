// Biblioteca de HTML e simulações HTML nas notas.
// - Documento "html": guarda a página inteira (doc.html) e os dados que ela salva (doc.store); sincroniza
//   pelo Drive como qualquer documento.
// - Cada página roda num iframe isolado (sandbox sem allow-same-origin): não enxerga o app, os PDFs nem
//   as contas. O localStorage da página é trocado por um armazenamento próprio, guardado no documento.
// - No Markdown: ![Título](html:ID) mostra a simulação da biblioteca; um bloco ```html mostra o código
//   escrito ali. Nada roda antes do toque em ▶.
import * as S from './store.js';
import { db } from './db.js';
import { h, icon, toast, uid, popMenu, promptBox, confirmBox, modal, downloadBlob, shareFile, safeName } from './util.js';
import { openExternal } from './platform.js';
import { shimDaPagina } from './htmlshim.js';

export const isHtmlFile = f => /\.(html?|xhtml)$/i.test((f && f.name) || '') || (f && f.type === 'text/html');
const MAX = 8 * 1024 * 1024;

export function htmlTitle(html, fallback) {
  const m = String(html || '').match(/<title[^>]*>([^<]{1,200})<\/title>/i);
  return (m && m[1].trim()) || fallback || 'Página HTML';
}

export async function createHtmlDoc(name, html, projectId, pasta) {
  if (html.length > MAX) throw new Error('o arquivo passa de 8 MB');
  const doc = { id: uid('d'), kind: 'html', name: name || htmlTitle(html), added: Date.now(), opened: 0, lastKey: '', lastY: 0, meta: {}, projects: projectId ? [projectId] : [], bookmarks: [], blanks: [], margins: {}, briefing: '', html };
  if (projectId && pasta) doc.pfolders = { [projectId]: pasta };
  await S.saveDoc(doc);
  return doc;
}

// lê o arquivo em UTF-8; páginas antigas (Windows-1252) não saem com os acentos trocados
async function readHtml(f) {
  const buf = await f.arrayBuffer();
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); }
  catch (e) { return new TextDecoder('windows-1252').decode(buf); }
}

export async function importHtmlFiles(files, projectId, pasta) {
  const out = [];
  // página que já existia: entra também no projeto (ou na página do tema) de onde veio o pedido
  const poe = async d => { if (projectId) { if (!(d.projects || []).includes(projectId)) d.projects = (d.projects || []).concat([projectId]); if (pasta) d.pfolders = Object.assign({}, d.pfolders, { [projectId]: pasta }); if (!S.naArea(d, S.area())) d.areas2 = (d.areas2 || []).concat([S.area()]); await S.saveDoc(d); } return d; };
  for (const f of files) {
    try {
      const html = await readHtml(f);
      const name = htmlTitle(html, f.name.replace(/\.(html?|xhtml)$/i, ''));
      const same = (await S.allDocs()).find(d => d.kind === 'html' && d.name === name);
      if (same && same.html === html) { out.push(await poe(same)); continue; }   // já está na biblioteca
      if (same && await confirmBox('Já existe “' + name + '”', 'Trocar pela versão nova? Os dados e os arquivos da página continuam, e as notas que a usam passam a mostrar a nova. Se cancelar, ela entra como outra página.', 'Trocar')) {
        const d = await S.getDoc(same.id); d.html = html; await S.saveDoc(d); out.push(await poe(d));
      } else out.push(await createHtmlDoc(name, html, projectId, pasta));
      warn(html);
      inlineLibs(html).catch(() => {});   // já guarda as bibliotecas no aparelho
    } catch (e) { toast('Não foi possível importar ' + f.name + ': ' + e.message, 6000); }
  }
  return out;
}

function warn(html) {
  const a = analyzeHtml(html);
  if (a.relativos.length) toast('Esta página usa arquivos que ficam ao lado dela (' + a.relativos[0] + '). Eles não vêm junto; peça tudo num único .html.', 8000);
  else if (a.soClaude) toast('Parte desta página só funciona dentro do Claude.', 6000);
  else if (a.compat && !(N && N.htmlPage)) toast('Esta página usa vídeo incorporado ou IndexedDB. Neste navegador essa parte não funciona no Glaux.', 8000);
}

export function pickHtmlFile() {
  return new Promise(res => {
    const inp = h('input', { type: 'file', accept: '.html,.htm,text/html', multiple: true, style: { display: 'none' } });
    inp.addEventListener('change', () => { res([...inp.files]); inp.remove(); });
    inp.addEventListener('cancel', () => { res([]); inp.remove(); });
    document.body.appendChild(inp); inp.click();
  });
}

// código colado: pede o nome e o código
export async function pasteHtml(projectId, pasta) {
  const code = await promptBox('Colar código HTML', 'Cole aqui a página inteira (de <!DOCTYPE html> até </html>) ou só o trecho com <canvas>, <script> etc.', '', 'Continuar', true);
  if (!code || !code.trim()) return null;
  const name = await promptBox('Nome', 'Nome da página na biblioteca', htmlTitle(code, 'Simulação'), 'Criar');
  if (name === null) return null;
  return createHtmlDoc(name.trim() || 'Simulação', code, projectId, pasta);
}

// ---------------- página isolada ----------------
// Mesmo jeito do HTMLTi: iframe com sandbox (sem acesso ao app) e um script no começo da página (htmlshim.js)
const SANDBOX = 'allow-scripts allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox allow-downloads allow-pointer-lock';
const PERMISSOES = 'fullscreen *; autoplay *; clipboard-write *; encrypted-media *; picture-in-picture *; microphone *; camera *; accelerometer *; gyroscope *';
const N = window.AndroidBridge || null;

export function analyzeHtml(texto) {
  const doc = new DOMParser().parseFromString(texto, 'text/html');
  const remoto = u => /^(https?:)?\/\//i.test(u || '');
  const attr = (sel, a) => [...doc.querySelectorAll(sel)].map(e => e.getAttribute(a));
  const scripts = attr('script[src]', 'src'), estilos = attr('link[rel~="stylesheet"][href]', 'href');
  return {
    relativos: scripts.concat(estilos, attr('img[src]', 'src')).filter(u => u && !remoto(u) && !/^(data:|blob:|#|javascript:|mailto:|about:)/i.test(u)),
    soClaude: /api\.anthropic\.com|window\.claude\b/.test(texto),
    // vídeo incorporado, IndexedDB e cookies não funcionam no isolamento total
    compat: /\bindexedDB\b|document\.cookie/.test(texto) || !!doc.querySelector('iframe') || /<iframe\b/i.test(texto),
  };
}

// ---------- bibliotecas da internet (MathJax, KaTeX, Plotly, three.js…) ----------
// Cada uma é guardada no aparelho na primeira vez e depois entra na página como data:, sem precisar de rede.
const LIBS = 'leitor-htmllibs';
const libMem = new Map();
const isFont = u => /fonts\.(googleapis|gstatic)\.com/i.test(u);
async function getLib(url) {
  let c = null;
  try { c = await caches.open(LIBS); const m = await c.match(url); if (m) return m; } catch (e) { /* sem cache */ }
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 20000);
  try {
    const r = await fetch(url, { signal: ctl.signal, credentials: 'omit' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const buf = await r.arrayBuffer();   // só guarda o que chegou inteiro
    const mk = () => new Response(buf, { headers: { 'Content-Type': r.headers.get('Content-Type') || '' } });
    if (c) try { await c.put(url, mk()); } catch (e) { /* sem espaço */ }
    return mk();
  } finally { clearTimeout(t); }
}
function b64(buf) {
  const u = new Uint8Array(buf); let s = '';
  for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
  return btoa(s);
}
function lib(kind, url) {
  const k = kind + url;
  if (!libMem.has(k)) {
    const p = (async () => {
      const r = await getLib(url);
      if (kind === 'js') return 'data:text/javascript;charset=utf-8;base64,' + b64(await r.arrayBuffer());
      let css = (await r.text()).replace(/url\(\s*(['"]?)(?!data:|https?:|#)([^'")]+)\1\s*\)/gi, (m, q, u) => 'url("' + new URL(u, url).href + '")');
      // fontes (as do KaTeX, por exemplo) vão junto
      const fonts = [...new Set([...css.matchAll(/url\("(https:[^"]+\.woff2)[^"]*"\)/g)].map(m => m[1]))].slice(0, 40);
      await Promise.all(fonts.map(async f => { try { const d = 'data:font/woff2;base64,' + b64(await (await getLib(f)).arrayBuffer()); css = css.split('url("' + f + '")').join('url("' + d + '")'); } catch (e) { /* fica a da internet */ } }));
      return css.replace(/<\/style/gi, '<\\/style');
    })();
    libMem.set(k, p); p.catch(() => libMem.delete(k));
  }
  return libMem.get(k);
}
const decode = u => u.replace(/&amp;/g, '&');
const absUrl = u => { u = decode(u); return u.startsWith('//') ? 'https:' + u : u.replace(/^http:/i, 'https:'); };
// troca <script src="https://…"> e <link rel=stylesheet> pelas cópias; o que não der continua vindo da internet
export async function inlineLibs(html) {
  const jobs = [];
  html.replace(/<script\b[^>]*?\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]*>/gi, (tag, a, b) => {
    const u = a || b || '';
    if (/^(https?:)?\/\//i.test(u) && !isFont(u) && !/\btype\s*=\s*["']?module/i.test(tag)) jobs.push(lib('js', absUrl(u)).then(d => [tag, tag.replace(u, () => d).replace(/^<script/i, m => m + ' data-copia-de="' + absUrl(u).replace(/&/g, '&amp;').replace(/"/g, '&quot;') + '"').replace(/\s(?:integrity|crossorigin|referrerpolicy)(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?/gi, '')]));
    return tag;
  });
  html.replace(/<link\b[^>]*>/gi, tag => {
    const u = (tag.match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/i) || []).slice(1).find(Boolean) || '';
    if (/\brel\s*=\s*["']?stylesheet/i.test(tag) && /^(https?:)?\/\//i.test(u) && !isFont(u)) {
      const media = (tag.match(/\bmedia\s*=\s*"([^"]*)"/i) || [])[1];
      jobs.push(lib('css', absUrl(u)).then(css => [tag, '<style' + (media ? ' media="' + media + '"' : '') + '>' + css + '</style>']));
    }
    return tag;
  });
  let falhas = 0;
  for (const r of await Promise.allSettled(jobs)) { if (r.status === 'fulfilled') html = html.split(r.value[0]).join(r.value[1]); else falhas++; }
  return { html, falhas };
}

let katexParts = null;
function katexFiles() {
  if (!katexParts) {
    katexParts = Promise.all(['katex.css', 'katex.min.js', 'auto-render.min.js'].map(async f => {
      const r = await fetch(new URL('../vendor/katexhtml/' + f, import.meta.url));
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.text();
    })).then(([css, js, auto]) => ({ css, js, auto }));
    katexParts.catch(() => { katexParts = null; });
  }
  return katexParts;
}

// ---------- dados salvos: item a item, com data (vale a mudança mais recente entre os aparelhos) ----------
export function mergeItems(a, b) {
  const out = Object.assign({}, a || {});
  for (const k in b || {}) if (!out[k] || (b[k].t || 0) > (out[k].t || 0)) out[k] = b[k];
  return out;
}
function stateOf(doc) {
  if (doc.htmlState) return doc.htmlState;
  const out = {};   // páginas da 1.14: { chave: valor }
  for (const k in doc.store || {}) out['l:' + k] = { v: doc.store[k], t: 1 };
  return out;
}
async function saveState(id, itens) {
  const d = await S.getDoc(id);
  if (!d) return;
  d.htmlState = mergeItems(stateOf(d), itens);
  delete d.store;
  await S.saveDoc(d, { noUndo: true });
}
async function clearState(doc) {
  const d = await S.getDoc(doc.id), st = stateOf(d), now = Date.now();
  d.htmlState = {};
  for (const k in st) d.htmlState[k] = { x: 1, t: now };
  delete d.store;
  await S.saveDoc(d);
}

function buildPage(html, init) {
  const data = JSON.stringify(init).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  const sc = '<script>(' + shimDaPagina.toString().replace(/<\/script/gi, '<\\/script') + ')(' + data + ');</' + 'script>';
  const put = m => html.slice(0, m.index + m[0].length) + sc + html.slice(m.index + m[0].length);
  const head = /<head\b[^>]*>/i.exec(html);
  if (head) return put(head);
  const tag = /<html\b[^>]*>/i.exec(html);
  if (tag) return html.slice(0, tag.index + tag[0].length) + '<head>' + sc + '</head>' + html.slice(tag.index + tag[0].length);
  if (!/<body\b/i.test(html)) html = '<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:8px;font-family:system-ui,sans-serif}</style>' + html.replace(/^\s*<!doctype[^>]*>/i, '');
  return '<!DOCTYPE html>' + sc + html.replace(/^\s*<!doctype[^>]*>/i, '');
}

// mensagens das páginas (cada iframe tem um código próprio)
const handlers = new Map();
let listening = false;
function listen() {
  if (listening) return;
  listening = true;
  window.addEventListener('message', e => {
    const d = e.data;
    if (!d || typeof d !== 'object' || !d.lancador || !d.app) return;
    const hd = handlers.get(d.app);
    if (hd && e.source === hd.win()) hd.fn(d);
  });
}

// cria o iframe isolado. opts: { doc (guarda dados e arquivos), title, onHeight }
function makeFrame(html, opts = {}) {
  listen();
  const token = uid('hf'), doc = opts.doc || null, title = opts.title || 'Página HTML';
  // no Android, a página que precisa de YouTube, IndexedDB ou cookies ganha um endereço só dela:
  // continua sem enxergar o Leitor, e essas funções passam a existir
  const compat = !!(N && N.htmlPage && analyzeHtml(html).compat);
  const f = h('iframe.htmlframe', { sandbox: SANDBOX + (compat ? ' allow-same-origin' : ''), allow: PERMISSOES, title });
  let itens = null, timer = null;
  const flush = async () => { clearTimeout(timer); timer = null; const it = itens; itens = null; if (it && doc) await saveState(doc.id, it); };
  handlers.set(token, {
    win: () => f.contentWindow,
    fn: async d => {
      if (d.lancador === 'altura') { if (opts.onHeight) opts.onHeight(+d.h || 0); return; }
      if (d.lancador === 'estado' && doc && d.itens && typeof d.itens === 'object') { itens = d.itens; clearTimeout(timer); timer = setTimeout(flush, 500); return; }
      if (d.lancador !== 'pedido') return;
      let resultado = null, erro = null;
      try { resultado = await answer(d.tipo, d.dados || {}, doc, title); } catch (x) { erro = (x && x.message) || String(x); }
      if (f.contentWindow) f.contentWindow.postMessage({ lancador: 'resposta', id: d.id, resultado, erro }, '*');
    },
  });
  (async () => {
    const st = doc ? stateOf((await S.getDoc(doc.id)) || doc) : {};
    const page = buildPage((await inlineLibs(String(html || ''))).html, { app: token, nome: title, aparelho: '', itens: st });
    if (!compat) { f.srcdoc = page; return; }
    const host = 'p-' + (doc ? doc.id : token).toLowerCase().replace(/[^a-z0-9]/g, '') + '.leitorhtml.invalid';
    N.htmlPage(host, page);
    f.src = 'https://' + host + '/';
  })().catch(e => { console.error(e); toast('Não consegui abrir a página: ' + e.message, 6000); });
  // grava o que falta e libera quando o iframe sai da tela
  const bye = () => { if (document.visibilityState === 'hidden') flush(); };
  document.addEventListener('visibilitychange', bye);
  const mo = new MutationObserver(() => { if (!f.isConnected) { mo.disconnect(); document.removeEventListener('visibilitychange', bye); handlers.delete(token); flush(); } });
  setTimeout(() => mo.observe(document.body, { childList: true, subtree: true }), 0);
  return f;
}

// ---------- pedidos da página ----------
let queue = Promise.resolve();
const inQueue = fn => { const p = queue.then(fn, fn); queue = p.catch(() => {}); return p; };
async function answer(tipo, dados, doc, title) {
  if (tipo === 'latex') return katexFiles();
  if (tipo === 'lib') { if (!/^https?:\/\//i.test(dados.url || '')) throw new Error('endereço inválido'); return lib('js', absUrl(dados.url)); }
  if (tipo === 'abrir') { if (/^https?:\/\//i.test(dados.url || '')) openExternal(dados.url); return null; }
  if (tipo === 'exportar') return inQueue(() => exportFile(dados, doc, title));
  if (tipo === 'escolher') return inQueue(() => chooseFiles(dados, doc));
  if (tipo === 'listar') return doc ? (await pageFiles(doc.id)).filter(x => !dados.pasta || x.pasta === dados.pasta) : [];
  if (tipo === 'ler') { const b = doc && await readPageFile(doc.id, dados.caminho); if (!b) throw new Error('Arquivo não encontrado: ' + dados.caminho); return b; }
  throw new Error('Pedido desconhecido: ' + tipo);
}

// ---------- arquivos da página: exportados/ (o que ela gerou) e importados/ (o que você escolheu) ----------
const EXT = { txt: 'text/plain', csv: 'text/csv', json: 'application/json', html: 'text/html', md: 'text/markdown', pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', mp3: 'audio/mpeg', wav: 'audio/wav', mp4: 'video/mp4', webm: 'video/webm', zip: 'application/zip', xml: 'application/xml' };
const extOf = n => (/\.([^.]{1,8})$/.exec(n) || ['', ''])[1].toLowerCase();
function fits(nome, accept) {
  if (!accept) return true;
  const ext = extOf(nome), mime = EXT[ext] || 'application/octet-stream';
  return accept.split(',').map(s => s.trim().toLowerCase()).filter(Boolean).some(a => a.startsWith('.') ? a === '.' + ext : a.endsWith('/*') ? mime.startsWith(a.slice(0, -1)) : a === mime);
}
const kb = n => n < 1048576 ? Math.max(1, Math.round(n / 1024)) + ' KB' : (n / 1048576).toFixed(1).replace('.', ',') + ' MB';
export async function pageFiles(id) {
  const d = await S.getDoc(id), fs = (d && d.htmlFiles) || {};
  return Object.keys(fs).filter(k => !fs[k].x).map(k => ({ caminho: k, pasta: k.split('/')[0], nome: k.slice(k.indexOf('/') + 1), tamanho: fs[k].s || 0, modificado: fs[k].t, fileId: fs[k].f })).sort((a, b) => b.modificado - a.modificado);
}
async function readPageFile(id, caminho) {
  const x = (await pageFiles(id)).find(y => y.caminho === caminho);
  const f = x && await db.get('files', x.fileId);
  return f && f.blob;
}
async function writePageFile(id, pasta, nome, blob) {
  const type = blob.type || EXT[extOf(nome)] || 'application/octet-stream';
  const data = new Blob([await blob.arrayBuffer()], { type });   // cópia própria (o arquivo do aparelho pode sumir)
  const fileId = uid('hx');
  await db.put('files', { id: fileId, blob: data });
  const d = await S.getDoc(id);
  const key = pasta + '/' + nome, old = (d.htmlFiles || {})[key];
  d.htmlFiles = Object.assign({}, d.htmlFiles, { [key]: { f: fileId, s: data.size, t: Date.now() } });
  await S.saveDoc(d, { noUndo: true });
  if (old && old.f) await S.dropFile(old.f);
}
async function dropPageFile(id, caminho) {
  const d = await S.getDoc(id), old = (d.htmlFiles || {})[caminho];
  if (!old) return;
  d.htmlFiles = Object.assign({}, d.htmlFiles, { [caminho]: { x: 1, t: Date.now() } });
  await S.saveDoc(d, { noUndo: true });
  if (old.f) await S.dropFile(old.f);
}
async function exportFile({ blob, nome, perguntar }, doc, title) {
  if (!(blob instanceof Blob)) throw new Error('Conteúdo inválido.');
  nome = String(nome || 'arquivo').replace(/[<>:"/\\|?*\u0000-\u001F]/g, ' ').trim().slice(0, 90) || 'arquivo';
  if (!extOf(nome)) { const e = Object.keys(EXT).find(k => EXT[k] === String(blob.type).split(';')[0]); if (e) nome += '.' + e; }
  if (!doc) { await downloadBlob(blob, nome); return { nome }; }
  if (perguntar !== false) {
    const n = await promptBox('Salvar arquivo de “' + title + '”', 'Fica nos “Arquivos da página” (⋯) e aparece nos outros aparelhos.', nome, 'Salvar');
    if (n === null) return null;
    const clean = n.replace(/[<>:"/\\|?*\u0000-\u001F]/g, ' ').trim();
    if (clean) nome = extOf(clean) || !extOf(nome) ? clean : clean + '.' + extOf(nome);
  }
  const names = new Set((await pageFiles(doc.id)).filter(x => x.pasta === 'exportados').map(x => x.nome));
  if (names.has(nome) && (perguntar === false || !await confirmBox('Já existe', 'Já existe “' + nome + '”. Trocar pelo novo? Se cancelar, os dois ficam guardados.', 'Trocar'))) {
    const e = extOf(nome), base = e ? nome.slice(0, -e.length - 1) : nome;
    for (let i = 2; names.has(nome); i++) nome = base + ' ' + i + (e ? '.' + e : '');
  }
  await writePageFile(doc.id, 'exportados', nome, blob);
  toast('“' + nome + '” ficou nos arquivos da página (⋯ ▸ Arquivos da página).', 5000);
  return { nome, caminho: 'exportados/' + nome };
}
function pickDevice(accept, multiple) {
  return new Promise(res => {
    const inp = h('input', { type: 'file', style: { display: 'none' } });
    if (accept) inp.setAttribute('accept', accept);
    inp.multiple = !!multiple;
    inp.addEventListener('change', () => { res([...inp.files]); inp.remove(); });
    inp.addEventListener('cancel', () => { res([]); inp.remove(); });
    document.body.appendChild(inp); inp.click();
  });
}
function chooseFiles({ accept, multiple }, doc) {
  return new Promise(res => {
    let done = false, m = null;
    const fin = l => { if (!done) { done = true; res(l); if (m) m.close(); } };
    const device = async () => {
      const out = [];
      for (const f of await pickDevice(accept, multiple)) { if (doc) await writePageFile(doc.id, 'importados', f.name, f); out.push({ nome: f.name, blob: f, modificado: f.lastModified }); }
      if (out.length || !doc) fin(out);
    };
    const list = h('div.simfiles');
    m = modal(multiple ? 'Escolher arquivos' : 'Escolher arquivo', h('div', h('p.muted', doc ? 'Arquivos já guardados nesta página, ou um do aparelho (uma cópia fica guardada).' : 'A página pediu um arquivo.'), list), [
      { label: 'Cancelar', onclick: c => c() },
      { label: 'Escolher do aparelho…', primary: true, onclick: () => device().catch(e => { toast(e.message); fin([]); }) },
    ], { focus: false, onclose: () => fin([]) });
    if (doc) pageFiles(doc.id).then(l => l.filter(x => fits(x.nome, accept)).forEach(x => list.appendChild(h('button.sbtn', { type: 'button', onclick: async () => { const b = await readPageFile(doc.id, x.caminho); if (b) fin([{ nome: x.nome, blob: b, modificado: x.modificado }]); else toast('Este arquivo ainda não chegou neste aparelho. Sincronize e tente de novo.'); } }, x.nome + ' · ' + kb(x.tamanho)))));
  });
}
export async function openPageFiles(doc) {
  const list = h('div.simfiles');
  const render = async () => {
    const l = await pageFiles(doc.id);
    list.replaceChildren(...(l.length ? l.map(x => h('div.simfile',
      h('span.grow', h('b', x.nome), h('span.muted', ' ' + (x.pasta === 'exportados' ? 'gerado pela página' : 'escolhido por você') + ' · ' + kb(x.tamanho))),
      ...[['share', 'Compartilhar'], ['download', 'Salvar uma cópia'], ['trash', 'Apagar']].map(([ic, t]) => h('button.ibtn', { type: 'button', title: t, 'aria-label': t + ' ' + x.nome, onclick: async () => {
        if (ic === 'trash') { if (await confirmBox('Apagar', 'Apagar “' + x.nome + '”? Some também dos outros aparelhos.', 'Apagar', true)) { await dropPageFile(doc.id, x.caminho); render(); } return; }
        const b = await readPageFile(doc.id, x.caminho);
        if (!b) { toast('Este arquivo ainda não chegou neste aparelho.'); return; }
        if (ic === 'share' && await shareFile(b, x.nome, b.type)) return;
        downloadBlob(b, x.nome);
      } }, icon(ic, 18))))) : [h('p.muted', 'Nada guardado ainda. O que a página gerar (CSV, imagem…) e os arquivos que você abrir nela ficam aqui.')]));
  };
  modal('Arquivos de “' + S.docTitle(doc) + '”', list, [{ label: 'Fechar', primary: true, onclick: c => c() }], { focus: false });
  render();
}

// ---------------- tela cheia ----------------
let current = null;
export function htmlViewOpen() { return !!current; }
// fecha a tela (chamado pelo "voltar"); devolve true se havia uma aberta
export function closeHtmlView() {
  if (!current) return false;
  const c = current; current = null;
  c.el.remove();
  if (c.onclose) c.onclose();
  return true;
}

// abre uma página da biblioteca (doc) ou um código solto (src) ocupando a tela
export async function openHtmlView(src, opts = {}) {
  if (current) closeHtmlView();
  let doc = src && typeof src === 'object' ? src : null;
  const title = doc ? S.docTitle(doc) : (opts.title || 'Simulação');
  if (doc) { doc.opened = Date.now(); S.saveDoc(doc, { noUndo: true }); }
  const stage = h('div.htmlstage');
  const load = () => { stage.replaceChildren(makeFrame(doc ? doc.html : src, { doc, title })); };
  // fecha direto: history.back() só desfaria a troca de aba (#) dentro da página
  const back = () => { if (history.state && history.state.screen === 'html') history.replaceState({ screen: 'library' }, ''); closeHtmlView(); };
  const bar = h('header.htmlbar',
    h('button.ibtn', { type: 'button', 'aria-label': 'Voltar', title: 'Voltar', onclick: back }, icon('back', 22)),
    h('h2.grow.clamp', title),
    h('button.ibtn', { type: 'button', title: 'Recarregar', 'aria-label': 'Recarregar', onclick: load }, icon('refresh', 20)),
    doc ? h('button.ibtn', { type: 'button', title: 'Mais opções', 'aria-label': 'Mais opções', onclick: e => htmlDocMenu(doc, e.clientX - 220, e.clientY + 10, { reload: load, after: () => { bar.querySelector('h2').textContent = S.docTitle(doc); } }) }, icon('more', 20)) : null,
    h('button.ibtn', { type: 'button', title: 'Tela cheia', 'aria-label': 'Tela cheia', onclick: () => { const f = stage.querySelector('iframe'); const t = f || stage; (t.requestFullscreen || t.webkitRequestFullscreen || (() => {})).call(t); } }, icon('widthfull', 20)));
  const el = h('div.htmlview', { role: 'dialog', 'aria-label': title }, bar, stage);
  document.body.appendChild(el);
  current = { el, onclose: opts.onclose };
  history.pushState({ screen: 'html' }, '');
  load();
}

// opções de um documento HTML (biblioteca e tela cheia)
export function htmlDocItems(doc, cb = {}) {
  return [
    { icon: 'text', label: 'Editar código HTML', onclick: () => editCode(doc, cb.reload) },
    { icon: 'folder', label: 'Arquivos da página…', onclick: () => openPageFiles(doc) },
    { icon: 'upload', label: 'Trocar por uma versão nova…', onclick: async () => { const f = (await pickHtmlFile())[0]; if (!f) return; const d = await S.getDoc(doc.id); d.html = doc.html = await readHtml(f); await S.saveDoc(d); toast('Versão nova guardada. Os dados e os arquivos continuam.'); cb.reload && cb.reload(); } },
    { icon: 'share', label: 'Compartilhar o HTML…', onclick: async () => { const b = new Blob([doc.html || ''], { type: 'text/html' }), n = safeName(S.docTitle(doc)) + '.html'; if (!await shareFile(b, n, 'text/html')) downloadBlob(b, n); } },
    { icon: 'download', label: 'Baixar o arquivo .html', onclick: () => downloadBlob(new Blob([doc.html || ''], { type: 'text/html' }), safeName(S.docTitle(doc)) + '.html') },
    { icon: 'copy', label: 'Copiar o código para inserir numa nota', onclick: async () => { try { await navigator.clipboard.writeText('![' + S.docTitle(doc) + '](html:' + doc.id + ')'); toast('Copiado. Cole numa nota, texto ou caixa de caderno.'); } catch (e) { toast('Não consegui copiar.'); } } },
    { icon: 'trash', label: 'Apagar os dados salvos pela página', onclick: async () => { if (await confirmBox('Apagar dados', 'Apagar o que esta página guardou (progresso, configurações)? O código e os arquivos continuam.', 'Apagar', true)) { await clearState(doc); toast('Dados apagados.'); cb.reload && cb.reload(); } } },
  ];
}
function htmlDocMenu(doc, x, y, cb) {
  popMenu(x, y, [
    { icon: 'note', label: 'Renomear', onclick: async () => { const n = await promptBox('Renomear', 'Nome', doc.name, 'Salvar'); if (n && n.trim()) { const d = await S.getDoc(doc.id); d.name = doc.name = n.trim(); await S.saveDoc(d); cb.after && cb.after(); } } },
    ...htmlDocItems(doc, cb),
  ]);
}

export function editCode(doc, after) {
  const ta = h('textarea.htmlcode', { spellcheck: 'false', rows: 18 });
  ta.value = doc.html || '';
  modal('Código de “' + S.docTitle(doc) + '”', ta, [
    { label: 'Cancelar', onclick: c => c() },
    { label: 'Salvar', primary: true, onclick: async c => {
      if (ta.value.length > MAX) { toast('O código passa de 8 MB.'); return; }
      const d = await S.getDoc(doc.id); d.html = doc.html = ta.value; await S.saveDoc(d); c(); toast('Código salvo.'); after && after();
    } },
  ], { wide: true });
}

// ---------------- simulação dentro do Markdown ----------------
// el: <div class="simcard" data-sim="ID"> ou data-code="(código)"
export function hydrateSim(el) {
  const id = el.dataset.sim || '';
  const code = el.dataset.code ? decodeURIComponent(el.dataset.code) : '';
  let title = el.dataset.title || 'Simulação';
  const box = h('div.simbox');
  const stop = e => e.stopPropagation();
  ['click', 'pointerdown', 'pointerup', 'mousedown', 'touchstart', 'dblclick'].forEach(ev => box.addEventListener(ev, stop));
  const stage = h('div.simstage');
  const runBtn = h('button.sbtn.simrun', { type: 'button' }, icon('play', 16), h('span', 'Rodar'));
  const fullBtn = h('button.ibtn.small', { type: 'button', title: 'Abrir em tela cheia', 'aria-label': 'Abrir em tela cheia' }, icon('widthfull', 18));
  const head = h('div.simhead', icon('html', 18), h('span.simtitle.grow', title), runBtn, fullBtn);
  box.append(head, stage);
  let doc = null, running = false;
  const getDoc = async () => { if (!id) return null; doc = await S.getDoc(id); return doc; };
  const idle = (msg) => {
    running = false;
    runBtn.replaceChildren(icon('play', 16), h('span', 'Rodar'));
    stage.replaceChildren(h('button.simidle', { type: 'button', onclick: run }, h('span.simplay', '▶'), h('span', msg || 'Toque para rodar a simulação aqui')));
  };
  async function run() {
    const d = await getDoc();
    if (id && !d) { stage.replaceChildren(h('p.muted.pad', 'Esta simulação não está na biblioteca deste aparelho (foi apagada ou ainda não sincronizou).')); return; }
    running = true;
    runBtn.replaceChildren(icon('stop', 16), h('span', 'Parar'));
    const f = makeFrame(d ? d.html : code, { doc: d, title, onHeight: hh => { if (hh > 40) f.style.height = Math.min(Math.max(hh + 4, 160), 1600) + 'px'; } });
    f.style.height = '380px';
    stage.replaceChildren(f);
  }
  runBtn.addEventListener('click', () => running ? idle() : run());
  fullBtn.addEventListener('click', async () => { const d = await getDoc(); if (id && !d) { toast('Simulação não encontrada na biblioteca.'); return; } openHtmlView(d || code, { title }); });
  idle();
  if (id) getDoc().then(d => { if (d) { title = S.docTitle(d); head.querySelector('.simtitle').textContent = title; } });
  el.replaceWith(box);
  return box;
}

// itens "HTML" do menu de figuras (cadernos e textos). x, y: onde abrir a lista da biblioteca;
// put(md) põe a simulação na página ou no texto
export function simItems(x, y, put) {
  const ref = async d => put('![' + S.docTitle(d).replace(/[[\]\n]/g, '') + '](html:' + d.id + ')');
  const saved = 'Inserida. Também ficou guardada na coluna HTML da biblioteca.';
  return [
    { icon: 'html', label: 'HTML: escolher da biblioteca…', onclick: async () => {
      const docs = (await S.allDocs()).filter(d => d.kind === 'html').sort((a, b) => S.docTitle(a).localeCompare(S.docTitle(b), 'pt-BR'));
      if (!docs.length) { toast('A coluna HTML da biblioteca está vazia. Use “HTML: importar arquivo”.', 5000); return; }
      popMenu(x, y, docs.map(d => ({ icon: 'html', label: S.docTitle(d), onclick: () => ref(d) })));
    } },
    { icon: 'upload', label: 'HTML: importar arquivo .html…', onclick: async () => {
      const made = await importHtmlFiles(await pickHtmlFile());
      for (const d of made) await ref(d);
      if (made.length) toast(saved);
    } },
    { icon: 'plus', label: 'HTML: colar código (guarda na biblioteca)…', onclick: async () => { const d = await pasteHtml(); if (d) { await ref(d); toast(saved); } } },
    { icon: 'text', label: 'HTML: colar código só aqui…', onclick: async () => {
      const code = await promptBox('Código HTML só nesta nota', 'O código fica escrito na própria nota e não vai para a biblioteca.', '', 'Inserir', true);
      if (!code || !code.trim()) return;
      if (/^[ \t]*```/m.test(code)) { toast('Este código tem ``` no meio. Use “colar código (guarda na biblioteca)”.', 6000); return; }
      await put('```html\n' + code.trim() + '\n```');
    } },
  ];
}
