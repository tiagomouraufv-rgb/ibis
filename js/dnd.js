// Arrastar e soltar: figura recortada ou texto selecionado -> caderno ou texto.
// Dentro da janela (e na tela dividida) o app cuida do arrastar; no app Android o arrastar
// passa pelo sistema, e por isso funciona também entre janelas do DeX (e para outros apps).
import { h, toast } from './util.js';
import { blobToB64, b64ToBytes } from './platform.js';

const N = window.AndroidBridge || null;
import * as S from './store.js';
import { MIME_DOC } from './partes.js';

const MIME = 'application/x-leitor';

// payload: { kind: 'image'|'text', text, blob?, docId, pageKey, y, title, label }
export async function payloadForTransfer(p) {
  const o = Object.assign({}, p);
  delete o.blob;
  if (p.blob) { o.b64 = await blobToB64(p.blob); o.mime = p.blob.type || 'image/png'; }
  return o;
}
export function payloadFromTransfer(o) {
  if (o && o.b64 && !o.blob) o.blob = new Blob([b64ToBytes(o.b64)], { type: o.mime || 'image/png' });
  return o;
}

// começa a arrastar a partir de um toque/caneta/mouse em "el"
// No app Android o arrastar é sempre o do sistema (passa entre janelas do DeX); o arrastar HTML do
// próprio WebView fica desligado, porque ele não leva os dados do app para a outra janela.
// cedo: prepara os dados já (recorte), para o arrastar começar no primeiro movimento
export function makeDraggable(el, getPayload, cedo) {
  el.classList.add('dragsrc');
  let ready = null, preparing = null;
  const prepare = () => { if (!preparing) preparing = (async () => { ready = await payloadForTransfer(await getPayload()); return ready; })(); return preparing; };
  if (cedo) prepare().catch(e => console.warn('arrastar', e));
  if (!N) {
    el.setAttribute('draggable', 'true');
    // mouse no navegador: arrastar do próprio navegador (funciona entre janelas)
    el.addEventListener('dragstart', e => {
      if (!ready) { e.preventDefault(); return; }
      e.dataTransfer.setData(MIME, JSON.stringify(ready));
      if (ready.text) e.dataTransfer.setData('text/plain', ready.text);
      e.dataTransfer.effectAllowed = 'copy';
    });
  } else {
    el.setAttribute('draggable', 'false');
    el.addEventListener('dragstart', e => e.preventDefault());
  }
  // mouse (computador, DeX): prepara os dados ao passar por cima, para o arrastar começar na hora
  el.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') prepare(); });
  el.addEventListener('pointerdown', async e => {
    if (e.pointerType === 'mouse' && !N) { prepare(); return; }
    e.preventDefault(); e.stopPropagation();
    if (N && N.startDrag) {
      const t = ready || await prepare();
      const o = Object.assign({}, t); const b64 = o.b64 || ''; delete o.b64;
      let ok = false;
      try { ok = N.startDrag(JSON.stringify(o), b64); } catch (er) { ok = false; }
      if (ok) return;
    }
    customDrag(e, await getPayload());
  });
}

// arrastar feito pelo app (dedo/caneta), dentro da janela
export function customDrag(e0, p) {
  const ghost = p.kind === 'image' && p.blob ? h('img.dragghost', { src: URL.createObjectURL(p.blob), alt: '' }) : h('div.dragghost.txt', (p.text || '').slice(0, 90) + ((p.text || '').length > 90 ? '…' : ''));
  document.body.appendChild(ghost);
  document.body.classList.add('dragging');
  const move = (x, y) => { ghost.style.left = (x + 12) + 'px'; ghost.style.top = (y + 12) + 'px'; };
  move(e0.clientX, e0.clientY);
  const mv = e => { e.preventDefault(); move(e.clientX, e.clientY); realce(document.elementFromPoint(e.clientX, e.clientY)); };
  const end = e => {
    document.removeEventListener('pointermove', mv, true);
    document.removeEventListener('pointerup', end, true);
    document.removeEventListener('pointercancel', cancel, true);
    ghost.remove(); document.body.classList.remove('dragging'); realce(null);
    window.leitorApp.dropAt(e.clientX, e.clientY, p);
  };
  const cancel = () => { document.removeEventListener('pointermove', mv, true); document.removeEventListener('pointerup', end, true); ghost.remove(); document.body.classList.remove('dragging'); };
  document.addEventListener('pointermove', mv, true);
  document.addEventListener('pointerup', end, true);
  document.addEventListener('pointercancel', cancel, true);
}

// soltar vindo do navegador (outra janela) ou de arquivos de imagem
export function bindDrop() {
  // documento da biblioteca ou trecho do app: antes do editor de texto, que senão colaria só as palavras
  const nosso = e => { const t = [...((e.dataTransfer && e.dataTransfer.types) || [])]; return t.includes(MIME_DOC) ? MIME_DOC : t.includes(MIME) ? MIME : ''; };
  document.addEventListener('dragover', e => { if (!nosso(e)) return; e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'copy'; realce(e.target); }, true);
  document.addEventListener('dragend', () => realce(null), true);
  document.addEventListener('drop', e => {
    realce(null);
    const t = nosso(e); if (!t) return;
    e.preventDefault(); e.stopPropagation();
    const d = e.dataTransfer.getData(t); if (!d) return;
    window.leitorApp.dropAt(e.clientX, e.clientY, t === MIME_DOC ? { kind: 'doc', docId: d } : payloadFromTransfer(JSON.parse(d)));
  }, true);
  document.addEventListener('dragover', e => {
    const t = [...(e.dataTransfer ? e.dataTransfer.types : [])];
    const editable = e.target.closest && e.target.closest('input, textarea, [contenteditable="true"]');
    if (t.includes('Files') || (t.includes('text/plain') && !editable)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; }
  });
  document.addEventListener('drop', e => {
    const dt = e.dataTransfer; if (!dt) return;
    const f = [...(dt.files || [])].find(x => /^image\//.test(x.type));
    if (f) { e.preventDefault(); window.leitorApp.dropAt(e.clientX, e.clientY, { kind: 'image', blob: f, title: f.name }); return; }
    // texto comum (de outra janela ou de outro app), fora de um campo de digitação: vira citação
    const t = dt.getData('text/plain');
    const editable = e.target.closest && e.target.closest('input, textarea, [contenteditable="true"]');
    if (t && t.trim() && !editable) { e.preventDefault(); window.leitorApp.dropAt(e.clientX, e.clientY, { kind: 'text', text: t.trim() }); }
  });
  // soltar vindo do sistema Android (outra janela do DeX ou outro app)
  window.__nativeDrop = (x, y, json, b64, mime) => {
    let p = {};
    try { p = json ? JSON.parse(json) : {}; } catch (e) { p = { kind: 'text', text: String(json || '') }; }
    if (b64) { p.kind = 'image'; p.b64 = b64; p.mime = mime || p.mime || 'image/png'; }
    if (!p.kind) p.kind = 'text';
    window.leitorApp.dropAt(x, y, payloadFromTransfer(p));
  };
}

// texto com a fonte (link de volta)
export function sourceLink(p) {
  if (!p.docId) return '';
  return '[' + (p.title || 'fonte') + (p.label ? ', ' + p.label : '') + '](leitor://' + p.docId + '/' + (p.pageKey || '') + (p.y ? '?y=' + Math.round(p.y) : '') + ')';
}
export function quoteMd(p) {
  const q = String(p.text || '').trim().split(/\n+/).map(l => '> ' + l).join('\n');
  const s = sourceLink(p);
  return q + (s ? '\n>\n> — ' + s : '');
}
// link para um documento inteiro
export function linkDoc(d) {
  return '[' + S.docTitle(d).replace(/[[\]\n]/g, ' ') + '](leitor://' + d.id + '/' + (d.kind === 'text' ? 'top' : d.kind ? '' : 'p1') + ')';
}
// mostra onde o que está sendo arrastado vai cair
let marcado = null;
export function realce(el) {
  const n = el && el.closest ? el.closest('.foldertile, .parte, .splitroot .library') : null;
  if (n === marcado) return;
  if (marcado) marcado.classList.remove('dropok');
  marcado = n; if (n) n.classList.add('dropok');
}
// dedo ou caneta, com a tela dividida: segurar um documento da lista e arrastar para o outro lado.
// Segurar e soltar sem mexer abre o menu de opções.
export function arrastaLinha(el, d, menu) {
  let t = 0, e0 = null, pronto = false, ghost = null;
  const fim = () => { clearTimeout(t); t = 0; pronto = false; el.classList.remove('seguro'); if (ghost) { ghost.remove(); ghost = null; } realce(null); };
  el.addEventListener('touchstart', e => {
    if (!window.leitorApp.split || e.touches.length > 1) return fim();
    e0 = e.touches[0];
    t = setTimeout(() => { pronto = true; el.classList.add('seguro'); if (navigator.vibrate) navigator.vibrate(12); }, 350);
  }, { passive: true });
  el.addEventListener('touchmove', e => {
    const p = e.touches[0]; if (!e0) return;
    if (!pronto) { if (Math.hypot(p.clientX - e0.clientX, p.clientY - e0.clientY) > 8) fim(); return; }
    e.preventDefault();
    if (!ghost) { if (Math.hypot(p.clientX - e0.clientX, p.clientY - e0.clientY) < 8) return; ghost = h('div.dragghost.txt', S.docTitle(d)); document.body.appendChild(ghost); }
    ghost.style.left = (p.clientX + 12) + 'px'; ghost.style.top = (p.clientY - 40) + 'px';
    realce(document.elementFromPoint(p.clientX, p.clientY));
  }, { passive: false });
  el.addEventListener('touchend', e => {
    if (!pronto) return fim();
    e.preventDefault();   // não abre o documento
    const p = e.changedTouches[0], levou = !!ghost;
    fim();
    if (levou) window.leitorApp.dropAt(p.clientX, p.clientY, { kind: 'doc', docId: d.id }); else menu(p.clientX, p.clientY);
  });
  el.addEventListener('touchcancel', fim);
  el.addEventListener('contextmenu', e => { if (t || pronto) { e.preventDefault(); e.stopImmediatePropagation(); } });
}
export function noDrop() { toast('Solte sobre a página de um caderno ou sobre um texto.'); }
