// Mais de um Paperleaf aberto ao mesmo tempo neste aparelho: tela dividida (dois.html), outra janela no DeX ou no Windows.
// O que uma janela grava aparece nas outras na hora, e só uma delas fala com o Google Drive.
import * as S from './store.js';
import { db } from './db.js';
import { uid } from './util.js';
import { ponte, isAndroidApp } from './platform.js';

const eu = uid('j'), vistos = new Set(), T = navigator.locks, canal = 'BroadcastChannel' in window ? new BroadcastChannel('paperleaf-janelas') : null;
const ouve = {};
export const ouvir = (t, f) => { ouve[t] = f; };
export function mandar(m) { const x = { ...m, de: eu, n: uid('m') }; try { canal?.postMessage(x); if (ponte?.transmitir) ponte.transmitir(JSON.stringify(x)); } catch (e) { console.warn('janelas', e); } }
function chegou(m) { if (!m || m.de === eu || vistos.has(m.n)) return; vistos.add(m.n); if (vistos.size > 400) vistos.clear(); ouve[m.t]?.(m); }
if (canal) canal.onmessage = e => chegou(e.data);
window.__janMsg = s => { try { chegou(JSON.parse(s)); } catch (e) { /* não é nosso */ } };
S.ligarJanelas(L => mandar({ t: 'mud', L })); ouvir('mud', m => S.reler(m.L));

// ---------- texto ainda não salvo: cada janela guarda o seu ----------
if (T) T.request('pl-' + eu, () => new Promise(() => {}));
export const rascunho = v => v ? db.setKv('rascunho:' + eu, v) : db.del('kv', 'rascunho:' + eu);
// textos deixados por janelas que já não existem; "usa" devolve true quando ficou com um deles
export async function orfaos(usa) {
  const f = async () => {
    const vivas = T ? new Set((await T.query()).held.map(l => l.name)) : new Set();
    for (const k of await db.keys('kv')) { if (!String(k).startsWith('rascunho') || vivas.has('pl-' + k.slice(9)) || k.slice(9) === eu) continue; const r = await db.kv(k, null); await db.del('kv', k); if (r && usa(r)) return; }
  };
  return T ? T.request('pl-rascunho', f) : f();
}

// ---------- quem sincroniza ----------
export function lider(ganhou, perdeu) {
  if (!T) { ganhou(); return () => Promise.resolve(); }
  let tenho = false; const pede = o => new Promise(ok => { T.request('pl-drive', o, async () => { tenho = true; await ganhou(); ok(); return new Promise(() => {}); }).catch(() => { tenho = false; perdeu(); pede({}); }); });
  pede({}); return () => tenho ? Promise.resolve() : pede({ steal: true });
}

// ---------- tela dividida e outra janela ----------
let casca = null; try { casca = window.parent !== window && window.parent.__pl || null; } catch (e) { /* outra origem */ }
export const dividida = () => !!casca && casca.lados() > 1;
export const noOutroLado = rota => casca.abrir(window, rota);
export const fecharLado = () => casca.fechar(window);
export function aoLado(rota) {
  if (casca) { casca.abrir(window, rota); return; }
  location.href = 'dois.html#' + new URLSearchParams({ e: location.hash.replace(/^#\/?/, '') || 'home', d: rota });
}
if (casca) { casca.pronto(window); window.addEventListener('hashchange', () => casca.rota()); }
export function novaJanela(rota) {
  if (isAndroidApp) { if (ponte.novaJanela) ponte.novaJanela(rota); return; }
  const w = Math.min(1100, Math.round(screen.availWidth * .55)); window.open('index.html#/' + rota, '_blank', `popup,width=${w},height=${Math.round(screen.availHeight * .9)}`);
}
