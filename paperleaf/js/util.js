// Pequenas ferramentas de texto e de tela usadas em todo o app.
export const $ = (s, r = document) => r.querySelector(s);
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt() + ';');
export const norm = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
export const pl = (n, a, b) => n + ' ' + (n === 1 ? a : b);
export const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
export const dia = ms => ms ? new Date(ms).toLocaleDateString('pt-BR') : '';
export const quando = ms => ms ? new Date(ms).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
export const tempo = s => { s = Math.max(0, Math.round(s || 0)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

export const tamanho = n => n >= 1e6 ? (n / 1e6).toFixed(n < 1e7 ? 1 : 0).replace('.', ',') + ' MB' : Math.max(1, Math.round((n || 0) / 1e3)) + ' kB';

export function hash(s) {
  let a = 0x811c9dc5, b = 5381;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 16777619); b = (Math.imul(b, 33) + c) | 0; }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}
export function safeName(s, max = 90) {
  s = String(s || '').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').replace(/^[ .]+|[ .]+$/g, '');
  return s.slice(0, max).trim() || 'sem-titulo';
}
// DOI sem endereço na frente e em minúsculas: é ele que identifica o artigo
export function cleanDoi(s) {
  const m = String(s || '').match(/10\.\d{4,9}\/[^\s"<>]+/);
  if (!m) return '';
  let d = m[0];
  try { d = decodeURIComponent(d); } catch (e) { /* já estava sem códigos */ }
  for (;;) {
    const c = d.at(-1);
    if ('.,;:'.includes(c) || (c === ')' && !d.includes('(')) || c === ']' || c === '}') d = d.slice(0, -1); else break;
  }
  return d.toLowerCase();
}

let tm, aviso;   // o aviso fica guardado aqui: a janela em que ele apareceu pode ter sido esvaziada
export function say(t, ms = 3600) {
  const e = aviso ||= $('#toast'); e.textContent = t; e.hidden = false;
  // dentro de uma janela <dialog>, o aviso precisa estar nela para aparecer por cima
  const d = [...document.querySelectorAll('dialog[open]')].pop(); (d || document.body).appendChild(e);
  clearTimeout(tm); tm = setTimeout(() => { e.hidden = true; }, ms);
}
