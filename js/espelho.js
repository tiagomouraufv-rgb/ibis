// Cópia do essencial fora do banco do navegador (no Android, nas preferências do app): o que estava ligado na
// sincronização e as configurações, nunca as chaves. O Android guarda os dados do app dentro do WebView, e esse banco
// pode se perder inteiro (arquivo danificado, falta de espaço). Com a cópia, o app percebe que perdeu, religa a
// sincronização e baixa tudo de novo antes de ler a pasta do reMarkable.
import { db } from './db.js';
import { isAndroidApp } from './platform.js';
import { modal, h } from './util.js';

const SEM = ['geminiKey', 'claudeKey', 'oaKey'];
let k = null;
function chave() {
  if (k === null) { k = ''; try { const x = new XMLHttpRequest(); x.open('GET', '/chave/', false); x.send(); k = JSON.parse(x.responseText).chave; } catch (e) { console.error(e); } }
  return k;
}
const tem = () => isAndroidApp && !!window.AndroidBridge.espelhoLe;
function ler() { try { return JSON.parse(window.AndroidBridge.espelhoLe(chave())) || {}; } catch (e) { return {}; } }
export function espelhar(p) {
  if (!tem()) return;
  try { const a = ler(), n = Object.assign({}, a, p); if (JSON.stringify(a) !== JSON.stringify(n)) window.AndroidBridge.espelhoGrava(JSON.stringify(n), chave()); } catch (e) { console.warn(e); }
}
const semChaves = s => { const o = Object.assign({}, s); for (const c of SEM) delete o[c]; return o; };

// banco vazio com cópia guardada = os dados se perderam. Devolve { drive, pasta } do que foi religado, ou false
export async function recuperar() {
  if (!tem() || await db.kvGet('deviceId', '') || (await db.keys('docs')).length) return false;
  const e = ler(); if (!e.usado) return false;
  if (e.settings) await db.kvSet('settings', semChaves(e.settings));
  if (e.drive) await db.kvSet('sync', { enabled: true, last: 0, folderId: '', md5: {}, hash: {}, email: '' });
  // nome novo para este aparelho: assim ele lê de volta também o que ele mesmo tinha deixado na pasta
  if (e.pasta) await db.kvSet('pastaSync', { dev: 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), meio: e.pasta.meio, nome: e.pasta.nome, auto: e.pasta.auto, visto: {}, meu: {}, last: 0 });
  espelhar({ perdas: (e.perdas || []).concat(Date.now()).slice(-10) });
  return { drive: !!e.drive, pasta: e.pasta || null };
}
export async function espelharTudo() {
  if (!tem()) return;
  const s = await db.kvGet('sync', {}), p = await db.kvGet('pastaSync', {});
  espelhar({ usado: true, drive: !!s.enabled, pasta: p.nome ? { meio: p.meio, nome: p.nome, auto: p.auto } : null, settings: semChaves(await db.kvGet('settings', {})) });
}
export function avisarPerda(r) {
  const via = r.drive ? 'o Google Drive' : r.pasta ? (r.pasta.meio === 'drcloud' ? 'o Dr Cloud' : 'a pasta do Syncthing') : '';
  modal('Os dados deste aparelho se perderam', h('div',
    h('p', 'O armazenamento do Glaux neste aparelho voltou vazio. ' + (via ? 'O Glaux já religou ' + via + ' e está baixando tudo de novo. Deixe o app aberto, com a tela acesa, até o botão mostrar “Sincronizado”.' : 'A sincronização estava desligada. Se você tem uma cópia de segurança, use Configurações ▸ Cópia ▸ Restaurar cópia.')),
    h('p.muted', 'O que não tinha sido sincronizado antes da perda não volta. As chaves de IA e do OpenAlex precisam ser coladas de novo em Configurações.')), [{ label: 'Entendi', primary: true }]);
}
