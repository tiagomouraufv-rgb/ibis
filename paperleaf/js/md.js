// Markdown com fórmulas LaTeX ($...$ no texto e $$...$$ separada). A regra das fórmulas é a mesma do Leitor.
import { marked } from '../vendor/marked.esm.js';
import DOMPurify from '../vendor/purify.es.mjs';
import katex from '../vendor/katex/katex.mjs';
import { esc } from './util.js';
import { CAIXAS, caixa, icone } from './caixas.js';

// 1: código (fica como está) · 2: $$...$$ · 3: \[...\] · 4: $...$ · 5: \(...\) · 6: \begin{equation}, o ambiente inteiro
export const RE = /(```[\s\S]*?(?:```|$)|`[^`\n]*`)|\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]|(?<![\\$])\$(?!\s)([^$\n]+?)(?<!\s)\$(?!\d)|\\\(([\s\S]+?)\\\)|(\\begin\{equation\*?\}[\s\S]+?\\end\{equation\*?\})/g;
export const temFormula = s => { RE.lastIndex = 0; let m; const t = String(s || ''); while ((m = RE.exec(t))) if (!m[1]) { RE.lastIndex = 0; return true; } return false; };

// ---------- equações numeradas (as mesmas marcas do Leitor) ----------
// \eqn dentro de $$...$$ numera a equação; \label{nome} dá um nome; \eqref{nome} cita "(n)"
const LAB = /\\label\{([^}]+)\}/;
const numerada = (t, env) => env ? !/^\\begin\{equation\*/.test(env) : /\\eqn(?![a-z])|\\label\{/i.test(t);
const limpa = t => t.replace(/\\(?:begin|end)\{equation\*?\}/g, '').replace(/\\eqn(?![a-z])/gi, '').replace(/\\label\{[^}]+\}/g, '').trim();
// todas as equações numeradas do texto, na ordem; "at" é onde cabe um \label{}
export function equacoes(src) {
  const L = []; let n = 0;
  for (const m of String(src || '').matchAll(RE)) {
    const t = m[2] ?? m[3] ?? m[6]; if (t === undefined || !numerada(t, m[6])) continue;
    L.push({ n: ++n, label: (LAB.exec(t) || [])[1] || '', tex: limpa(t), a: m.index, at: m.index + (m[6] ? m[0].lastIndexOf('\\end') : m[0].length - 2) });
  }
  return L;
}
// todas as equações separadas, com ou sem número, para escolher qual citar
export function separadas(src) {
  const N = equacoes(src);
  return [...String(src || '').matchAll(RE)].filter(m => (m[2] ?? m[3] ?? m[6]) !== undefined && limpa(m[2] ?? m[3] ?? m[6])).map(m => N.find(e => e.a === m.index) || { n: 0, label: '', tex: limpa(m[2] ?? m[3] ?? m[6]), a: m.index, at: m.index + (m[6] ? m[0].lastIndexOf('\\end') : m[0].length - 2) });
}
export const nomesDe = L => { const r = {}; for (const e of L) if (e.label && !(e.label in r)) r[e.label] = e.n; return r; };
export const citar = (s, nomes) => s.replace(/\\(eq)?ref\{([^}\n]+)\}/g, (m, p, k) => { const n = nomes[k] || '?'; return p ? '(' + n + ')' : String(n); });

export function tex(t, display, num) {
  t = limpa(t); if (num) t += ' \\tag{' + num + '}';
  try { return katex.renderToString(t, { displayMode: display, throwOnError: false }); } catch (e) { return esc(t); }
}
// n0: quantas equações numeradas vêm antes deste pedaço; nomes: número de cada \label
function hide(src, K, n0 = 0, nomes) {
  src = String(src || ''); nomes ??= /\\(?:eq)?ref\{/.test(src) ? nomesDe(equacoes(src)) : {};
  return citar(src.replace(RE, (m, code, dd, br, il, pr, env, em) => {
    if (code !== undefined) { K.push([m, false, 0, 1]); return '\uE004' + (K.length - 1) + '\uE005'; }
    let t = dd ?? br ?? il ?? pr ?? env; const sep = (dd ?? br ?? env) !== undefined;
    if (sep && /\n[ \t]*>/.test(t) && /^[ \t]*>/.test(src.slice(src.lastIndexOf('\n', em) + 1))) t = t.replace(/\n[ \t]*> ?/g, '\n');      // dentro de uma caixa ou citação
    K.push([citar(t, nomes), sep, sep && numerada(t, env) ? ++n0 : 0]);
    return '\uE000' + (K.length - 1) + '\uE001';
  }), nomes).replace(/\uE004(\d+)\uE005/g, (m, i) => K[i][0]);      // o código volta como estava
}
const show = (h, K, big) => h.replace(/\uE000(\d+)\uE001/g, (m, i) => K[i] ? tex(K[i][0], big && K[i][1], big && K[i][2]) : m);

// texto simples com fórmulas (abstract, legenda, post-it)
export function rt(s) { const K = []; return show(esc(hide(s, K)).replace(/\n/g, '<br>'), K, true); }
export const plain = s => String(s || '').replace(/```html[\s\S]*?```/gi, ' ').replace(/^(> ?)\[![^\]\s]+\][+-]?/gm, '$1').replace(/^\s*https?:\/\/\S+$/gm, m => youtubeId(m) ? '' : m).replace(/<\/?u>|==/g, '').replace(/^> ?/gm, '').replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*#`]/g, '').replace(/^\s*[-+] /gm, '').replace(/^\|?[\s:|-]+\|?$/gm, '').replace(/\|/g, ' ').replace(/\s+/g, ' ').trim();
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

const URI = /^(?:(?:https?|mailto|leitor|paperleaf|obsidian):|[^a-z]|[a-z+.-]+(?:[^a-z+.\-:]|$))/i;
// título -> endereço dentro do texto, igual ao do Leitor
export const slug = t => 'h-' + String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
export function titulos(src) {
  const L = [], ja = {};
  String(src || '').replace(/```[\s\S]*?(?:```|$)/g, m => ' '.repeat(m.length)).replace(/^(#{1,6})\s+(.+)$/gm, (m, h, t) => { t = t.replace(/[*_`=$]/g, '').trim(); let id = slug(t); if (ja[id]) id += '-' + ++ja[id]; else ja[id] = 1; L.push({ n: h.length, t, id }); return m; });
  return L;
}
const player = (id, l) => `<span class="aud">${l && !/^Áudio(?: \d+:\d+)?$/.test(l) ? `<small>${esc(l)}</small>` : ''}<audio controls preload="metadata" data-b="${id}" aria-label="${esc(l || 'Áudio')}"></audio></span>`;
const PLAY = '<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M7 4.5v15l13-7.5z"/></svg>';
const simulacao = (l, id, cod) => `<span class="sim" ${id ? `data-sim="${id}"` : `data-cod="${esc(encodeURIComponent(cod))}"`} data-l="${esc(l)}"><span class="simh"><b>${esc(l)}</b><button type="button" data-a="simRodar">${PLAY}<span>Rodar</span></button><button type="button" data-a="simTela">Tela inteira</button></span></span>`;

// títulos com endereço e caixas de nota
function arrumar(h) {
  if (!/<h[1-6]|\[!/.test(h)) return h;
  const d = document.createElement('template'); d.innerHTML = h; const ja = {};
  d.content.querySelectorAll('h1,h2,h3,h4,h5,h6').forEach(e => { let s = slug(e.textContent.replace(/[*_`=$\uE000-\uE005]/g, '')); if (ja[s]) s += '-' + ++ja[s]; else ja[s] = 1; e.dataset.h = s; });
  [...d.content.querySelectorAll('blockquote')].reverse().forEach(q => {
    const p = q.firstElementChild, m = p?.tagName === 'P' && /^\s*\[!([^\]\s]+)\]([+-]?)[ \t]*(.*?)[ \t]*(?:<br>\n?|\n|$)([\s\S]*)$/.exec(p.innerHTML); if (!m) return;
    const t = caixa(m[1]) || { ...CAIXAS[0], id: m[1].toLowerCase(), label: m[1] }, c = document.createElement(m[2] ? 'details' : 'div');
    c.className = 'cxn'; c.setAttribute('style', '--co:' + t.color); if (m[2] === '+') c.open = true;
    if (m[4].trim()) p.innerHTML = m[4]; else p.remove();
    c.innerHTML = `<${m[2] ? 'summary' : 'div'} class="cxt">${icone(t)}<span>${m[3] || esc(t.label)}</span></${m[2] ? 'summary' : 'div'}>`; c.append(...q.childNodes); q.replaceWith(c);
  });
  return d.innerHTML;
}

// fig(id), dado(id, texto) e img(id, legenda) devolvem o HTML do que está citado na nota.
// n0 e nomes: numeração das equações, quando o pedaço é parte de um texto maior
export function md(src, { fig, dado, img, n0, nomes } = {}) {
  const K = [], T = [], por = h => { T.push(h); return '\uE002' + (T.length - 1) + '\uE003'; };
  let t = hide(src, K, n0, nomes)
    .replace(/^[ \t]*```html[^\n]*\n([\s\S]*?)\n?[ \t]*```[ \t]*$/gim, (m, c) => '\n' + por(simulacao('Simulação', '', c)) + '\n')
    .replace(/\[([^\]]*)\]\(dado:([\w-]+)\)/g, (m, l, id) => por(dado ? dado(id, l) : esc(l)))
    .replace(/!\[([^\]]*)\]\(fig:([\w-]+)\)/g, (m, l, id) => por(fig ? fig(id, l) : esc(l)))
    .replace(/!\[([^\]]*)\]\(img:([\w-]+)\)/g, (m, l, id) => por(img ? img(id, l) : esc(l)))
    .replace(/!\[([^\]]*)\]\(audio:([\w-]+)\)/g, (m, l, id) => por(player(id, l)))
    .replace(/!\[([^\]]*)\]\(html:([\w-]+)\)/g, (m, l, id) => por(simulacao(l || 'Simulação', id)))
    .replace(/\[\[#([^\]|\n]+)(?:\|([^\]\n]+))?\]\]/g, (m, h, l) => `[${l || h}](#${slug(h)})`)
    .replace(YT, (m, u) => { const y = youtubeId(u); return y ? '\n' + por(video(y)) + '\n' : m; });
  const h = arrumar(DOMPurify.sanitize(tarefa(marked.parse(t, { breaks: true, gfm: true })), { ALLOWED_URI_REGEXP: URI, FORBID_TAGS: ['style', 'form', 'input', 'button', 'iframe'], FORBID_ATTR: ['style', 'id', 'name'] }));
  return show(h, K, true).replace(/\uE002(\d+)\uE003/g, (m, i) => T[i] ?? m);
}
