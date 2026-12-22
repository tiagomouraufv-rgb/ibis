// Biblioteca de HTML e simulações HTML nas notas.
// - Documento "html": guarda a página inteira (doc.html) e os dados que ela salva (doc.store); sincroniza
//   pelo Drive como qualquer documento.
// - Cada página roda num iframe isolado (sandbox sem allow-same-origin): não enxerga o app, os PDFs nem
//   as contas. O localStorage da página é trocado por um armazenamento próprio, guardado no documento.
// - No Markdown: ![Título](html:ID) mostra a simulação da biblioteca; um bloco ```html mostra o código
//   escrito ali. Nada roda antes do toque em ▶.
import * as S from './store.js';
import { h, icon, toast, uid, popMenu, promptBox, confirmBox, modal, downloadBlob, safeName } from './util.js';

export const isHtmlFile = f => /\.(html?|xhtml)$/i.test((f && f.name) || '') || (f && f.type === 'text/html');
const MAX = 8 * 1024 * 1024;

export function htmlTitle(html, fallback) {
  const m = String(html || '').match(/<title[^>]*>([^<]{1,200})<\/title>/i);
  return (m && m[1].trim()) || fallback || 'Página HTML';
}

export async function createHtmlDoc(name, html, projectId) {
  if (html.length > MAX) throw new Error('o arquivo passa de 8 MB');
  const doc = { id: uid('d'), kind: 'html', name: name || htmlTitle(html), added: Date.now(), opened: 0, lastKey: '', lastY: 0, meta: {}, projects: projectId ? [projectId] : [], bookmarks: [], blanks: [], margins: {}, briefing: '', html, store: {} };
  await S.saveDoc(doc);
  return doc;
}

// lê o arquivo em UTF-8; páginas antigas (Windows-1252) não saem com os acentos trocados
async function readHtml(f) {
  const buf = await f.arrayBuffer();
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); }
  catch (e) { return new TextDecoder('windows-1252').decode(buf); }
}

export async function importHtmlFiles(files, projectId) {
  const out = [];
  for (const f of files) {
    try {
      const html = await readHtml(f);
      out.push(await createHtmlDoc(htmlTitle(html, f.name.replace(/\.(html?|xhtml)$/i, '')), html, projectId));
    } catch (e) { toast('Não foi possível importar ' + f.name + ': ' + e.message, 6000); }
  }
  return out;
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
export async function pasteHtml(projectId) {
  const code = await promptBox('Colar código HTML', 'Cole aqui a página inteira (de <!DOCTYPE html> até </html>) ou só o trecho com <canvas>, <script> etc.', '', 'Continuar', true);
  if (!code || !code.trim()) return null;
  const name = await promptBox('Nome', 'Nome da página na biblioteca', htmlTitle(code, 'Simulação'), 'Criar');
  if (name === null) return null;
  return createHtmlDoc(name.trim() || 'Simulação', code, projectId);
}

// ---------------- página isolada ----------------
// script posto no começo da página: armazenamento próprio e aviso de altura para o app
function shim(token, store) {
  const data = JSON.stringify(store || {}).replace(/</g, '\\u003c');
  return '<script>(function(){try{Object.defineProperty(window,"AndroidBridge",{value:undefined,configurable:false,writable:false})}catch(e){}var T=' + JSON.stringify(token) + ',D=' + data + ';' +
    'function send(m){m.__leitorHtml=T;try{parent.postMessage(m,"*")}catch(e){}}' +
    'var tm=0;function save(){clearTimeout(tm);tm=setTimeout(function(){send({type:"store",data:D})},400)}' +
    'function mk(A,keep){var ch=keep?save:function(){};var o={getItem:function(k){k=String(k);return Object.prototype.hasOwnProperty.call(A,k)?A[k]:null},' +
    'setItem:function(k,v){A[String(k)]=String(v);ch()},removeItem:function(k){delete A[String(k)];ch()},' +
    'clear:function(){for(var k in A)delete A[k];ch()},key:function(i){return Object.keys(A)[i]||null}};' +
    'Object.defineProperty(o,"length",{get:function(){return Object.keys(A).length}});' +
    'return typeof Proxy==="function"?new Proxy(o,{get:function(t,k){return (typeof k==="symbol"||k in t)?t[k]:t.getItem(k)},set:function(t,k,v){t.setItem(k,v);return true},deleteProperty:function(t,k){t.removeItem(k);return true}}):o}' +
    'try{Object.defineProperty(window,"localStorage",{value:mk(D,true),configurable:true})}catch(e){}' +
    'try{Object.defineProperty(window,"sessionStorage",{value:mk({},false),configurable:true})}catch(e){}' +
    'function hgt(){var b=document.body;if(!b)return;var r=b.getBoundingClientRect(),cs=getComputedStyle(b);send({type:"h",h:Math.ceil(r.bottom+(parseFloat(cs.marginBottom)||0))})}' +
    'addEventListener("load",function(){hgt();if(window.ResizeObserver&&document.body)new ResizeObserver(hgt).observe(document.body);setTimeout(hgt,600)});' +
    '})();<\/script>';
}

function buildSrcdoc(html, token, store) {
  let s = String(html || '');
  const sc = shim(token, store);
  if (!/<html[\s>]/i.test(s) && !/<body[\s>]/i.test(s) && !/<head[\s>]/i.test(s)) {
    // só um trecho: monta a página em volta
    return '<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' + sc + '<style>body{margin:8px;font-family:system-ui,sans-serif}</style></head><body>' + s + '</body></html>';
  }
  if (/<head[^>]*>/i.test(s)) return s.replace(/<head[^>]*>/i, m => m + sc);
  if (/<html[^>]*>/i.test(s)) return s.replace(/<html[^>]*>/i, m => m + '<head>' + sc + '</head>');
  return sc + s;
}

// mensagens das páginas (cada iframe tem um código próprio)
const handlers = new Map();
let listening = false;
function listen() {
  if (listening) return;
  listening = true;
  window.addEventListener('message', e => {
    const d = e.data;
    if (!d || typeof d !== 'object' || !d.__leitorHtml) return;
    const hd = handlers.get(d.__leitorHtml);
    if (hd && e.source === hd.win()) hd.fn(d);
  });
}

// cria o iframe isolado. opts: { doc (guarda os dados), onHeight }
function makeFrame(html, opts = {}) {
  listen();
  const token = uid('hf');
  const f = h('iframe.htmlframe', {
    sandbox: 'allow-scripts allow-forms allow-modals allow-popups allow-pointer-lock allow-downloads',
    allow: 'fullscreen; autoplay; accelerometer; gyroscope', allowfullscreen: true, referrerpolicy: 'no-referrer',
    title: opts.title || 'Página HTML',
  });
  f.srcdoc = buildSrcdoc(html, token, opts.doc ? opts.doc.store : {});
  handlers.set(token, {
    win: () => f.contentWindow,
    fn: async d => {
      if (d.type === 'h' && opts.onHeight) opts.onHeight(+d.h || 0);
      if (d.type === 'store' && opts.doc && d.data && typeof d.data === 'object') {
        const doc = await S.getDoc(opts.doc.id);
        if (!doc) return;
        doc.store = d.data; opts.doc.store = d.data;
        await S.saveDoc(doc, { noUndo: true });
      }
    },
  });
  // libera o código quando o iframe sai da tela
  const mo = new MutationObserver(() => { if (!f.isConnected) { handlers.delete(token); mo.disconnect(); } });
  setTimeout(() => mo.observe(document.body, { childList: true, subtree: true }), 0);
  return f;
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
  const back = () => { if (history.state && history.state.screen === 'html') history.back(); else closeHtmlView(); };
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
    { icon: 'download', label: 'Baixar o arquivo .html', onclick: () => downloadBlob(new Blob([doc.html || ''], { type: 'text/html' }), safeName(S.docTitle(doc)) + '.html') },
    { icon: 'copy', label: 'Copiar o código para inserir numa nota', onclick: async () => { try { await navigator.clipboard.writeText('![' + S.docTitle(doc) + '](html:' + doc.id + ')'); toast('Copiado. Cole numa nota, texto ou caixa de caderno.'); } catch (e) { toast('Não consegui copiar.'); } } },
    { icon: 'trash', label: 'Apagar os dados salvos pela página', onclick: async () => { if (await confirmBox('Apagar dados', 'Apagar o que esta página guardou (progresso, configurações)? O código continua.', 'Apagar', true)) { const d = await S.getDoc(doc.id); d.store = {}; doc.store = {}; await S.saveDoc(d); toast('Dados apagados.'); cb.reload && cb.reload(); } } },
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
