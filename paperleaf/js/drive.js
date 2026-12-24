// Sincronização pelo Google Drive da sua conta, numa pasta criada pelo próprio app.
// Cada aparelho só escreve nos SEUS arquivos e lê os dos outros: dois aparelhos nunca gravam por cima um do outro.
//   pl1-<aparelho>-<0..15>.json.gz  o que foi editado por último nesse aparelho, com as versões anteriores dele
//   blob-<id>                       imagens e áudios
import { gzipSync, gunzipSync, strToU8, strFromU8 } from '../vendor/fflate.js';
import { db } from './db.js';
import * as S from './store.js';
import { hash } from './util.js';
import { isAndroidApp, nativeCall } from './platform.js';
import { importar } from './inbox.js';

const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const API = 'https://www.googleapis.com/drive/v3', UP = 'https://www.googleapis.com/upload/drive/v3';
const PASTA = 'Paperleaf (sincronização)', MP = 'application/vnd.google-apps.folder', PARTES = 16;

class Erro extends Error { constructor(code, msg) { super(msg); this.code = code; } }
export const status = { state: 'off', msg: '', last: 0, email: '' };      // off | idle | busy | login | error
const ouvir = new Set(); export const onStatus = f => ouvir.add(f);
const st = (state, msg = '') => { Object.assign(status, { state, msg }); ouvir.forEach(f => f(status)); };

let E = null;      // o que este aparelho lembra da última sincronização
const estado = async () => E || (E = Object.assign({ on: false, pasta: '', md5: {}, hash: {}, last: 0, email: '', envios: [] }, await db.kv('sync', {})));
const guardar = () => db.setKv('sync', E);
export async function iniciar() { await estado(); status.last = E.last; status.email = E.email; st(E.on ? 'idle' : 'off'); }
export const ligado = () => !!E?.on;

// ---------- login ----------
let tok = null;
// no navegador, o Leitor e o Paperleaf ficam no mesmo endereço: dá para aproveitar o ID do cliente e o login dele
export async function doLeitor(k) {
  if (isAndroidApp || !indexedDB.databases) return null;
  try {
    if (!(await indexedDB.databases()).some(d => d.name === 'leitor-pesquisa')) return null;
    const d = await new Promise((s, j) => { const r = indexedDB.open('leitor-pesquisa'); r.onsuccess = () => s(r.result); r.onerror = () => j(r.error); });
    const v = await new Promise((s, j) => { const r = d.transaction('kv').objectStore('kv').get(k); r.onsuccess = () => s(r.result?.v ?? null); r.onerror = () => j(r.error); });
    d.close(); return v;
  } catch (e) { return null; }
}
export const clienteId = async () => S.cfg.clientId || (await doLeitor('settings'))?.syncClientId || '';
async function token(interativo) {
  if (window.__driveTestToken) return window.__driveTestToken;            // só nos testes automáticos
  const bom = t => t && t.exp > Date.now() + 60000;
  if (!bom(tok)) tok = await db.kv('token', null);
  if (bom(tok)) return tok.token;
  if (!isAndroidApp) { const t = await doLeitor('syncToken'); if (bom(t) && t.token !== recusado) { tok = t; return t.token; } }
  const novo = isAndroidApp ? await loginAndroid(interativo) : await loginWeb(interativo);
  tok = { token: novo[0], exp: Date.now() + novo[1] * 1000 };
  await db.setKv('token', tok); return tok.token;
}
async function loginAndroid(interativo) {
  const r = await nativeCall('driveToken', !!interativo);
  if (r.ok) return [r.msg, 3300];
  throw new Erro(r.msg === 'need-consent' ? 'login' : 'auth', r.msg === 'need-consent' ? 'Toque em “Entrar” para autorizar o Google Drive.' : r.msg);
}
async function loginWeb(interativo) {
  const id = (await clienteId()).trim();
  if (!id) throw new Erro('login', 'Falta o ID do cliente do Google. Veja em Configurações.');
  if (!interativo) throw new Erro('login', 'Toque em “Entrar” para continuar sincronizando.');
  if (!window.google?.accounts?.oauth2) await new Promise((s, j) => {
    const e = Object.assign(document.createElement('script'), { src: 'https://accounts.google.com/gsi/client', async: true, onload: s, onerror: () => j(new Erro('net', 'Não consegui carregar o login do Google. Verifique a internet.')) });
    document.head.appendChild(e);
  });
  const r = await new Promise((s, j) => window.google.accounts.oauth2.initTokenClient({
    client_id: id, scope: SCOPE, login_hint: E.email || undefined,
    callback: r => r?.access_token ? s(r) : j(new Erro('login', 'Login não concluído: ' + (r?.error_description || r?.error || 'sem resposta'))),
    error_callback: e => j(new Erro('login', e?.type === 'popup_closed' ? 'Login cancelado.' : e?.type === 'popup_failed_to_open' ? 'O navegador bloqueou a janela de login. Permita pop-ups para este site.' : 'Login não concluído.')),
  }).requestAccessToken({ prompt: '' }));
  return [r.access_token, Number(r.expires_in) || 3300];
}

// ---------- chamadas ----------
const q = encodeURIComponent;
let interativo = false, recusado = '';
async function call(method, url, o = {}, denovo = true) {
  const t = await token(interativo); let r;
  try { r = await fetch(url, { method, headers: { Authorization: 'Bearer ' + t, ...(o.headers || {}) }, body: o.body }); }
  catch (e) { throw new Erro('net', 'Sem conexão com o Google Drive.'); }
  if (r.status === 401 && denovo) { recusado = t; tok = null; await db.setKv('token', null); return call(method, url, o, false); }
  if (!r.ok && !(o.ok404 && r.status === 404)) {
    let m = ''; try { m = (await r.json()).error?.message || ''; } catch (e) { /* sem texto */ }
    if (r.status === 403 && /not been used|disabled/i.test(m)) throw new Erro('api', 'A “Google Drive API” não está ativada no seu projeto do Google Cloud.');
    throw new Erro('http', 'Erro do Google Drive: ' + r.status + ' ' + m);
  }
  return r;
}
async function listar(query) {
  const out = []; let page = '';
  do {
    const j = await (await call('GET', API + '/files?spaces=drive&pageSize=1000&fields=' + q('nextPageToken,files(id,name,md5Checksum,createdTime)') + '&q=' + q(query) + (page ? '&pageToken=' + q(page) : ''))).json();
    out.push(...(j.files || [])); page = j.nextPageToken || '';
  } while (page);
  return out;
}
const baixar = async id => new Uint8Array(await (await call('GET', API + '/files/' + id + '?alt=media')).arrayBuffer());
async function enviar(name, blob, id) {
  const f = '&fields=' + q('id,name,md5Checksum'), type = blob.type || 'application/octet-stream';
  // o Google pede outro caminho para arquivos com mais de 5 MB: primeiro o endereço, depois o arquivo
  if (blob.size > 5e6) {
    const r = await call(id ? 'PATCH' : 'POST', UP + '/files' + (id ? '/' + id : '') + '?uploadType=resumable' + f, { headers: { 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': type }, body: JSON.stringify(id ? {} : { name, parents: [E.pasta], mimeType: type }) });
    const para = r.headers.get('Location'); if (!para) throw new Erro('http', 'O Google Drive não aceitou o arquivo grande.');
    return (await call('PUT', para, { headers: { 'Content-Type': type }, body: blob })).json();
  }
  if (id) return (await call('PATCH', UP + '/files/' + id + '?uploadType=media' + f, { headers: { 'Content-Type': type }, body: blob })).json();
  const b = 'paperleaf' + Math.random().toString(36).slice(2);
  const body = new Blob(['--' + b + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n', JSON.stringify({ name, parents: [E.pasta], mimeType: type }), '\r\n--' + b + '\r\nContent-Type: ' + type + '\r\n\r\n', blob, '\r\n--' + b + '--'], { type: 'multipart/related; boundary=' + b });
  return (await call('POST', UP + '/files?uploadType=multipart' + f, { headers: { 'Content-Type': 'multipart/related; boundary=' + b }, body })).json();
}

// ---------- sincronizar ----------
const parte = id => parseInt(hash(id).slice(0, 6), 36) % PARTES;
const ordem = (a, b) => a.id < b.id ? -1 : 1;
let atual = null, outra = false;
let mando = false;       // com mais de uma janela aberta, só uma fala com o Drive
export async function mandar(v) { mando = v; if (v) { E = null; await iniciar(); agendar(1500); } }
export function sincronizar(comLogin) {
  if (atual) { outra = true; return atual; }
  return (atual = rodar(comLogin).finally(() => { atual = null; if (outra) { outra = false; agendar(1500); } }));
}
async function rodar(comLogin) {
  await estado();
  if (!E.on && !comLogin) return { ok: false };
  interativo = !!comLogin; st('busy');
  try {
    await token(interativo); interativo = false;
    if (!E.on) { E.on = true; await guardar(); }
    if (!E.email) { try { E.email = status.email = (await (await call('GET', API + '/about?fields=' + q('user(emailAddress)'))).json()).user?.emailAddress || ''; } catch (e) { /* só enfeite */ } }
    if (!E.pasta || (await call('GET', API + '/files/' + E.pasta + '?fields=id,trashed', { ok404: true }).then(r => r.ok ? r.json() : { trashed: true })).trashed) {
      const L = (await (await call('GET', API + '/files?spaces=drive&orderBy=createdTime&fields=' + q('files(id)') + '&q=' + q(`name='${PASTA}' and mimeType='${MP}' and trashed=false`))).json()).files;
      E.pasta = L?.[0]?.id || (await (await call('POST', API + '/files?fields=id', { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: PASTA, mimeType: MP }) })).json()).id;
      E.md5 = {}; E.hash = {}; await guardar();
    }
    const F = await listar(`'${E.pasta}' in parents and trashed=false`), nomes = new Map(F.map(f => [f.name, f]));
    // 1. o que os outros aparelhos editaram
    let recebidos = 0;
    for (const f of F) {
      const m = f.name.match(/^pl1-([\w]+)-(\d+)\.json\.gz$/);
      if (!m || m[1] === S.me.id || E.md5[f.id] === f.md5Checksum) continue;
      const j = JSON.parse(strFromU8(gunzipSync(await baixar(f.id))));
      recebidos += await S.receber(j.recs || [], j.hist || []);
      E.md5[f.id] = f.md5Checksum;
    }
    await guardar();
    // 2. o que o Leitor deixou no Drive (quando ele está num aparelho sem o Paperleaf)
    const feitos = [];
    for (const f of await listar("name contains 'pl-envio-' and trashed=false")) {
      if (!f.name.startsWith('pl-envio-')) continue;
      if (!E.envios.includes(f.name)) {
        try { if (await importar(JSON.parse(strFromU8(await baixar(f.id))))) recebidos++; } catch (e) { if (e instanceof Erro) throw e; console.warn(f.name, e); continue; }
        E.envios = [...E.envios, f.name].slice(-500);
      }
      feitos.push(f.id);
    }
    await S.limpar();
    // 3. imagens e áudios
    const grandes = new Set(S.sups().filter(s => s.size > GRANDE).map(s => s.b));      // vídeo grande só desce quando você abre
    const usados = S.blobsUsados(), daqui = new Set(await db.keys('blobs')); let baixou = 0;
    for (const id of usados) {
      const f = nomes.get('blob-' + id);
      if (daqui.has(id) && !f) await enviar('blob-' + id, await S.getBlob(id));
      else if (!daqui.has(id) && f && !(grandes.has(id) && !baixando.has(id))) { await S.putBlob(new Blob([await baixar(f.id)], { type: tipoDe(id) }), id); baixou++; }
    }
    for (const f of F) if (f.name.startsWith('blob-') && !usados.has(f.name.slice(5)) && Date.now() - Date.parse(f.createdTime) > 35 * S.DIA) await call('DELETE', API + '/files/' + f.id, { ok404: true });
    // 4. o que foi editado por último aqui
    const P = Array.from({ length: PARTES }, () => ({ v: 1, dev: S.me.id, recs: [], hist: [] }));
    for (const r of S.R.values()) if (r.dev === S.me.id) P[parte(r.id)].recs.push(r);
    for (const h of S.H.values()) if (h.dev === S.me.id) P[parte(h.rec)].hist.push(h);
    for (let i = 0; i < PARTES; i++) {
      const nome = `pl1-${S.me.id}-${i}.json.gz`, f = nomes.get(nome); P[i].recs.sort(ordem); P[i].hist.sort(ordem);
      const t = JSON.stringify(P[i]), h = hash(t);
      if ((f && E.hash[nome] === h) || (!f && !P[i].recs.length && !P[i].hist.length)) continue;
      await enviar(nome, new Blob([gzipSync(strToU8(t))], { type: 'application/gzip' }), f?.id);
      E.hash[nome] = h; await guardar();
    }
    for (const id of feitos) await call('DELETE', API + '/files/' + id, { ok404: true });
    E.last = status.last = Date.now(); await guardar(); st('idle');
    if (baixou) window.dispatchEvent(new Event('pl-blobs'));
    return { ok: true, recebidos };
  } catch (e) {
    interativo = false;
    st(e.code === 'login' ? 'login' : 'error', e.message || String(e));
    if (!e.code) console.error(e);
    return { ok: false, msg: e.message };
  }
}
// um arquivo suplementar grande, pedido na hora
const GRANDE = 20e6, baixando = new Set();
export async function baixarBlob(id, type) {
  if (!ligado()) return null;
  const f = (await listar(`name='blob-${id}' and '${E.pasta}' in parents and trashed=false`))[0]; if (!f) return null;
  baixando.add(id); try { await S.putBlob(new Blob([await baixar(f.id)], { type: type || tipoDe(id) }), id); } finally { baixando.delete(id); }
  return S.getBlob(id);
}
const tipoDe = id => { for (const r of S.R.values()) { if (r.k === 'sup' && r.b === id) return r.type; if (r.voz?.b === id) return r.voz.type || 'audio/webm'; if (r.b === id || r.b0 === id || r.md?.includes('(img:' + id + ')')) return 'image/png'; if (r.md?.includes('(audio:' + id + ')')) return 'audio/webm'; if (r.md?.includes('(html:' + id + ')')) return 'text/html'; } return 'application/octet-stream'; };
export async function desligar() { await estado(); E.on = false; await guardar(); tok = null; await db.setKv('token', null); st('off'); }

let tm = 0;
export function agendar(ms = 8000) { if (!mando || !ligado() || status.state === 'login') return; clearTimeout(tm); tm = setTimeout(() => sincronizar(), ms); }
export function automatico() {
  S.onChange(o => { if (o.local || o.janela) agendar(); });
  setInterval(() => { if (!document.hidden) agendar(0); }, 5 * 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - status.last > 60000) agendar(300); });
  window.addEventListener('online', () => agendar(500));
  agendar(400);
}
