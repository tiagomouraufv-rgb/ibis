// Procurar atualização: no Android compara com a última versão publicada no GitHub e abre o instalador;
// no navegador, troca os arquivos guardados pela versão nova.
import { say, esc } from './util.js';
import { isAndroidApp, nativeCall } from './platform.js';
import { confirmar } from './dialogs.js';

const nums = v => String(v).split('.').map(Number);
export const maisNova = (a, b) => { const x = nums(a), y = nums(b); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); return false; };
export async function procurar(atual) {
  if (!isAndroidApp) {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (!reg) { location.reload(); return; }
    say('Procurando atualização…');
    try { await reg.update(); } catch (e) { say('Não consegui procurar: ' + e.message); return; }
    say(reg.installing || reg.waiting ? 'Baixando a versão nova. O app recarrega sozinho.' : 'Você já tem a versão mais nova.'); return;
  }
  say('Procurando atualização…');
  try {
    const r = await fetch('https://api.github.com/repos/tiagomouraufv-rgb/ibis/releases?per_page=40', { cache: 'no-store' });
    if (!r.ok) throw new Error('o GitHub respondeu ' + r.status);
    let best = null;
    for (const x of await r.json()) { const m = /^paperleaf-v(\d+\.\d+\.\d+)$/.exec(x.tag_name || ''), a = m && (x.assets || []).find(f => /^Paperleaf-[\d.]+\.apk$/.test(f.name)); if (a && !x.draft && (!best || maisNova(m[1], best.v))) best = { v: m[1], url: a.browser_download_url }; }
    if (!best || !maisNova(best.v, atual)) { say('Você já tem a versão mais nova (' + atual + ').'); return; }
    confirmar('Atualização disponível', `Versão nova: ${esc(best.v)}. A sua é ${esc(atual)}. O app baixa o arquivo e abre o instalador do Android. Seus dados continuam.`, 'Baixar e instalar', async () => { say('Baixando…', 60000); const k = await nativeCall('installUpdate', best.url); return k.ok ? 'Baixado. Confirme na janela do Android.' : k.msg; });
  } catch (e) { say('Não consegui procurar: ' + e.message); }
}
