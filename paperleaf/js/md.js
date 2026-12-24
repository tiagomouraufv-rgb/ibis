// Markdown com fórmulas LaTeX ($...$ no texto e $$...$$ separada). A regra das fórmulas é a mesma do Leitor.
import { marked } from '../vendor/marked.esm.js';
import DOMPurify from '../vendor/purify.es.mjs';
import katex from '../vendor/katex/katex.mjs';
import { esc } from './util.js';

// 1: código (fica como está) · 2: $$...$$ · 3: \[...\] · 4: $...$ · 5: \(...\)
export const RE = /(```[\s\S]*?(?:```|$)|`[^`\n]*`)|\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|(?<![\\$])\$(?!\s)([^$\n]+?)(?<!\s)\$(?!\d)|\\\(([\s\S]+?)\\\)/g;
export const temFormula = s => { RE.lastIndex = 0; let m; const t = String(s || ''); while ((m = RE.exec(t))) if (!m[1]) { RE.lastIndex = 0; return true; } return false; };

export function tex(t, display) {
  try { return katex.renderToString(t, { displayMode: display, throwOnError: false }); } catch (e) { return esc(t); }
}
function hide(src, K) {
  return String(src || '').replace(RE, (m, code, dd, br, il, pr) => {
    if (code !== undefined) return m;
    K.push([dd ?? br ?? il ?? pr, dd !== undefined || br !== undefined]);
    return '\uE000' + (K.length - 1) + '\uE001';
  });
}
const show = (h, K, big) => h.replace(/\uE000(\d+)\uE001/g, (m, i) => K[i] ? tex(K[i][0], big && K[i][1]) : m);

// texto simples com fórmulas (abstract, legenda, post-it)
export function rt(s) { const K = []; return show(esc(hide(s, K)).replace(/\n/g, '<br>'), K, true); }
export const plain = s => String(s || '').replace(/^\s*https?:\/\/\S+$/gm, m => youtubeId(m) ? '' : m).replace(/<\/?u>|==/g, '').replace(/^> ?/gm, '').replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*#`]/g, '').replace(/^\s*[-+] /gm, '').replace(/^\|?[\s:|-]+\|?$/gm, '').replace(/\|/g, ' ').replace(/\s+/g, ' ').trim();
// uma ou duas linhas de prévia, com as fórmulas desenhadas no tamanho do texto
export function pvw(s, max = 420) { const K = []; let t = plain(hide(s, K)); if (t.length > max) t = t.slice(0, max).replace(/\uE000\d*$/, '') + '…'; return show(esc(t), K, false); }

// endereço do YouTube: código do vídeo e segundo em que começa
export function youtubeId(url) {
  const m = String(url || '').match(/(?:youtube\.com\/(?:watch\?(?:[^\s#]*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/|youtube-nocookie\.com\/embed\/)([\w-]{11})(?![\w-])/);
  if (!m) return null;
  const t = String(url).match(/[?&#](?:t|start)=(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?/);
  return { id: m[1], t: t ? (+t[1] || 0) * 3600 + (+t[2] || 0) * 60 + (+t[3] || 0) : 0 };
}
// uma linha só com o endereço vira o vídeo: miniatura, e o toque começa a tocar ali mesmo
export const YT = /^[ \t]*<?(https?:\/\/(?:www\.|m\.)?(?:youtube\.com|youtu\.be|youtube-nocookie\.com)\/[^\s<>]+)>?[ \t]*$/gm;
const video = y => `<span class="yt"><button type="button" data-a="yt" data-v="${y.id}" data-t="${y.t}" aria-label="Tocar o vídeo aqui"><img src="https://i.ytimg.com/vi/${y.id}/hqdefault.jpg" alt="" loading="lazy"><i aria-hidden="true"></i></button></span>`;
// ==texto== é o realce, como no Leitor e no Obsidian
marked.use({ extensions: [{ name: 'realce', level: 'inline', start: s => s.indexOf('=='), tokenizer(s) { const m = /^==(?=\S)([^\n]*?\S)==/.exec(s); return m ? { type: 'realce', raw: m[0], tokens: this.lexer.inlineTokens(m[1]) } : undefined; }, renderer(t) { return '<mark>' + this.parser.parseInline(t.tokens) + '</mark>'; } }] });
const tarefa = h => h.replace(/<input[^>]*type="checkbox"[^>]*>/g, m => `<span class="cx">${/ checked/.test(m) ? '☑' : '☐'}</span>`);

const URI = /^(?:(?:https?|mailto|leitor|obsidian):|[^a-z]|[a-z+.-]+(?:[^a-z+.\-:]|$))/i;
// fig(id), dado(id, texto) e img(id, legenda) devolvem o HTML do que está citado na nota
export function md(src, { fig, dado, img } = {}) {
  const K = [], T = [];
  let t = hide(src, K)
    .replace(/\[([^\]]*)\]\(dado:([\w-]+)\)/g, (m, l, id) => { T.push(dado ? dado(id, l) : esc(l)); return '\uE002' + (T.length - 1) + '\uE003'; })
    .replace(/!\[([^\]]*)\]\(fig:([\w-]+)\)/g, (m, l, id) => { T.push(fig ? fig(id, l) : esc(l)); return '\uE002' + (T.length - 1) + '\uE003'; })
    .replace(/!\[([^\]]*)\]\(img:([\w-]+)\)/g, (m, l, id) => { T.push(img ? img(id, l) : esc(l)); return '\uE002' + (T.length - 1) + '\uE003'; })
    .replace(YT, (m, u) => { const y = youtubeId(u); if (!y) return m; T.push(video(y)); return '\n\uE002' + (T.length - 1) + '\uE003\n'; });
  const h = DOMPurify.sanitize(tarefa(marked.parse(t, { breaks: true, gfm: true })), { ALLOWED_URI_REGEXP: URI, FORBID_TAGS: ['style', 'form', 'input', 'button', 'iframe'], FORBID_ATTR: ['style', 'id', 'name'] });
  return show(h, K, true).replace(/\uE002(\d+)\uE003/g, (m, i) => T[i] ?? m);
}
