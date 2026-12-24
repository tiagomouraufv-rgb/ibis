// Páginas HTML dentro das notas (simulações, gráficos interativos), do mesmo jeito que no Leitor:
// cada uma roda isolada, sem enxergar o app nem as suas notas, e só depois de você tocar em Rodar.
import * as S from './store.js';
import { db } from './db.js';
import { $, esc, say, uid } from './util.js';
import { saveFile, openExternal } from './platform.js';
import { shimDaPagina } from './htmlshim.js';

const SANDBOX = 'allow-scripts allow-forms allow-modals allow-popups allow-popups-to-escape-sandbox allow-downloads allow-pointer-lock';
export const ehHtml = f => /\.(html?|xhtml)$/i.test(f?.name || '') || f?.type === 'text/html';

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
async function inlineLibs(html) {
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

// ---------- a página isolada ----------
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

const ouvintes = new Map();
window.addEventListener('message', e => { const d = e.data, o = d && typeof d === 'object' && d.lancador && ouvintes.get(d.app); if (o && o.win() === e.source) o.fn(d); });

async function responder(tipo, d, nome) {
  if (tipo === 'latex') return katexFiles();
  if (tipo === 'lib') { if (!/^https?:\/\//i.test(d.url || '')) throw new Error('endereço inválido'); return lib('js', absUrl(d.url)); }
  if (tipo === 'abrir') { if (/^https?:\/\//i.test(d.url || '')) openExternal(d.url); return null; }
  if (tipo === 'exportar') { const n = d.nome || nome + '.txt', r = await saveFile(d.blob, n); say(r.ok ? 'Salvo: ' + n : r.msg || 'Não foi salvo.'); return { nome: n, caminho: n }; }
  if (tipo === 'listar') return [];
  throw new Error('Isto só funciona com a página aberta na biblioteca do Leitor.');
}
// o que a página guarda (posição de um controle, por exemplo) fica neste aparelho
function quadro(html, id, nome, altura) {
  const app = uid('hf'), f = document.createElement('iframe'); f.setAttribute('sandbox', SANDBOX); f.allow = 'fullscreen *; autoplay *; clipboard-write *'; f.title = nome;
  ouvintes.set(app, { win: () => f.contentWindow, fn: async d => {
    if (d.lancador === 'altura') { altura?.(+d.h || 0); return; }
    if (d.lancador === 'estado') { if (id && d.itens && typeof d.itens === 'object') db.setKv('simu:' + id, d.itens); return; }
    if (d.lancador !== 'pedido') return; let resultado = null, erro = null;
    try { resultado = await responder(d.tipo, d.dados || {}, nome); } catch (x) { erro = x?.message || String(x); }
    f.contentWindow?.postMessage({ lancador: 'resposta', id: d.id, resultado, erro }, '*');
  } });
  (async () => { const itens = id ? await db.kv('simu:' + id, {}) : {}; f.srcdoc = buildPage((await inlineLibs(String(html || ''))).html, { app, nome, aparelho: '', itens }); })().catch(e => say('Não consegui abrir a página: ' + e.message, 6000));
  const mo = new MutationObserver(() => { if (!f.isConnected) { mo.disconnect(); ouvintes.delete(app); } }); setTimeout(() => mo.observe(document.body, { childList: true, subtree: true }), 500);
  return f;
}
async function fonte(cx) {
  if (cx.dataset.cod) return decodeURIComponent(cx.dataset.cod);
  const b = await S.getBlob(cx.dataset.sim); if (!b) { say('Este arquivo HTML ainda não chegou a este aparelho. Sincronize e tente de novo.', 5000); return null; }
  return b.text();
}
export async function rodar(bt) {
  const cx = bt.closest('.sim'), velho = cx.querySelector('iframe'), rot = bt.querySelector('span');
  if (velho) { velho.remove(); rot.textContent = 'Rodar'; return; }
  const h = await fonte(cx); if (h === null) return;
  const f = quadro(h, cx.dataset.sim, cx.dataset.l, a => { if (a > 40) f.style.height = Math.min(Math.max(a + 4, 160), 1600) + 'px'; }); cx.append(f); rot.textContent = 'Parar';
}
export async function tela(bt) {
  const cx = bt.closest('.sim'), h = await fonte(cx); if (h === null) return; const d = $('#sim');
  d.innerHTML = `<div class="vcab"><span><b>${esc(cx.dataset.l)}</b></span><button type="button" data-sf>Fechar</button></div>`; d.append(quadro(h, cx.dataset.sim, cx.dataset.l)); d.showModal();
  d.querySelector('[data-sf]').onclick = fecharTela; d.onclose = () => { d.innerHTML = ''; };
}
export const fecharTela = () => { const d = $('#sim'); if (!d.open) return false; d.close(); return true; };
