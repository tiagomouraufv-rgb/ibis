// Ponte com o app Android (quando o Paperleaf roda dentro do APK). No navegador, cai nas funções da web.
// Um vídeo do YouTube dentro de uma nota é uma página de fora, e o Android oferece a ponte a ela também.
// Por isso cada chamada leva uma chave que só os arquivos do próprio app conseguem ler (MainActivity.Bridge).
const B = window.AndroidBridge || null, LIVRES = ['isNight', 'setDark'];
let chave = '';
if (B) try { const x = new XMLHttpRequest(); x.open('GET', '/chave/', false); x.send(); chave = JSON.parse(x.responseText).chave; } catch (e) { console.error(e); }
export const ponte = B && new Proxy(B, { get: (t, k) => typeof t[k] !== 'function' ? t[k] : (...a) => t[k](...a, ...(LIVRES.includes(k) ? [] : [chave])) });
const N = ponte;
export const isAndroidApp = !!N;

let seq = 0;
const cbs = {};
window.__nativeCb = (id, ok, msg) => { const f = cbs[id]; delete cbs[id]; if (f) f({ ok: !!ok, msg: msg || '' }); };

export async function blobToB64(blob) {
  const buf = new Uint8Array(await blob.arrayBuffer());
  let s = '';
  for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
  return btoa(s);
}
export function b64ToBlob(b64, type) {
  const bin = atob(b64), u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return new Blob([u], { type: type || 'application/octet-stream' });
}

// na tela dividida os dois lados usam a mesma ponte: o número da chamada leva a marca de quem pediu
const janela = Math.random().toString(36).slice(2, 8) + '.';
// chamada a uma função da ponte que responde por window.__nativeCb(id, ok, msg)
export function nativeCall(fn, ...args) {
  const id = janela + ++seq;
  const p = new Promise(r => { cbs[id] = r; });
  N[fn](id, ...args);
  return p;
}

// No navegador baixa para Downloads; no app Android abre o "Salvar como".
export async function saveFile(blob, name) {
  if (N && N.arqParte && blob.size > 6e6) {            // grande demais para passar de uma vez pela ponte
    const r = 'salvar', n = nomeArq(name); if (!await paraArquivo(r, blob, n, true)) return { ok: false, msg: 'Faltou espaço para preparar o arquivo.' };
    return nativeCall('arqSalvar', r, n, blob.type || 'application/octet-stream');
  }
  if (N) return nativeCall('saveFile', await blobToB64(blob), name, blob.type || 'application/octet-stream');
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  return { ok: true, msg: '' };
}

// ---------- arquivos grandes no Android ----------
const nomeArq = n => String(n).replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/^\.+/, '').trim().slice(-110) || 'arquivo';
async function paraArquivo(ref, blob, name, sempre) {
  if (!sempre && N.arqTem(ref, name, String(blob.size))) return true;
  for (let i = 0; i < blob.size; i += 1572864) if (!N.arqParte(ref, name, await blobToB64(blob.slice(i, i + 1572864)), i === 0)) return false;
  return N.arqTem(ref, name, String(blob.size));
}
// Abre no app do aparelho (vídeo no tocador) ou, com "sup", no Leitor. Resolve com '' ou com o motivo da falha.
export async function abrirArquivo(ref, blob, name, type, sup = '') {
  if (!N?.arqParte) return 'atualize o Paperleaf';
  const n = nomeArq(name); if (!await paraArquivo(ref, blob, n)) return 'faltou espaço no aparelho';
  const r = await nativeCall('arqAbrir', ref, n, type, sup); return r.ok ? '' : r.msg || 'não abriu';
}

export function openExternal(url) { if (N) N.openExternal(url); else window.open(url, '_blank', 'noopener'); }

export async function copyText(t) {
  if (N) { N.copyText(t); return true; }
  try { await navigator.clipboard.writeText(t); return true; } catch (e) { return false; }
}

// Abre o Leitor de Pesquisa na página (e na altura) de um trecho.
export function openLeitor(p) {
  const q = new URLSearchParams();
  for (const k in p) if (p[k] !== undefined && p[k] !== null && p[k] !== '') q.set(k, p[k]);
  if (N) return N.openLeitor('leitor://abrir?' + q);          // false: o Leitor não está instalado (ou é antigo)
  window.open('../?' + q, 'leitor-pesquisa');
  return true;
}

// "Igual ao aparelho": no navegador o CSS resolve; no app Android quem sabe é o sistema.
export function aplicarTema() {
  const t = localStorage.getItem('paperleaf-tema') || (N ? (N.isNight() ? 'dark' : 'light') : '');
  if (t) document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme;
  if (N) N.setDark(t === 'dark');
}

export function deviceLabel() {
  if (N) { try { const d = JSON.parse(N.deviceInfo()); return (d.name || d.model || 'Android').trim(); } catch (e) { return 'Android'; } }
  const u = navigator.userAgent;
  return (/Windows/.test(u) ? 'Windows' : /Android/.test(u) ? 'Android' : /Mac/.test(u) ? 'Mac' : /Linux/.test(u) ? 'Linux' : 'Computador') + ' (navegador)';
}

export const nativeInbox = N && N.inboxList ? {
  list: () => { try { return JSON.parse(N.inboxList()); } catch (e) { return []; } },
  read: n => N.inboxRead(n),
  done: n => N.inboxDone(n),
} : null;
