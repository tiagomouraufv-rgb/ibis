// Procurar atualização: compara a versão do app com a última publicada no GitHub (Releases) e,
// no Android, baixa o APK e abre o instalador do sistema. No navegador, troca a versão guardada.
import { h, toast, modal } from './util.js';
import { isAndroidApp, nativeCall, openExternal } from './platform.js';

const REPO = 'tiagomouraufv-rgb/ibis';
const nums = v => String(v).replace(/^v/, '').split('.').map(n => parseInt(n, 10) || 0);
export function newer(a, b) {
  const x = nums(a), y = nums(b);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
}

// a página de Releases também tem os APKs do Timarkable: só valem os do Leitor (vX.Y.Z)
export function pickRelease(list) {
  let best = null;
  for (const r of list || []) {
    if (r.draft || r.prerelease || !/^v\d+\.\d+\.\d+$/.test(r.tag_name || '')) continue;
    const a = (r.assets || []).find(x => /^Leitor-[\d.]+\.apk$/.test(x.name));
    if (a && (!best || newer(r.tag_name, best.ver))) best = { ver: r.tag_name.slice(1), url: a.browser_download_url, size: a.size || 0 };
  }
  return best;
}

async function latest() {
  const r = await fetch('https://api.github.com/repos/' + REPO + '/releases?per_page=40', { cache: 'no-store', headers: { Accept: 'application/vnd.github+json' } });
  if (r.status === 403 || r.status === 429) throw new Error('o GitHub pediu para esperar um pouco. Tente de novo mais tarde.');
  if (!r.ok) throw new Error('o GitHub respondeu ' + r.status);
  return pickRelease(await r.json());
}

let busy = false;
export async function checkUpdate(current) {
  if (busy) return;
  busy = true;
  try {
    if (!isAndroidApp) return await updateWeb();
    toast('Procurando atualização…');
    let rel;
    try { rel = await latest(); }
    catch (e) { toast('Não consegui procurar: ' + (navigator.onLine === false ? 'sem internet.' : e.message), 6000); return; }
    if (!rel || !newer(rel.ver, current)) { toast('Você já tem a versão mais nova (' + current + ').', 4000); return; }
    offer(rel, current);
  } finally { busy = false; }
}

function offer(rel, current) {
  const status = h('p.muted', 'O app baixa o arquivo do GitHub e abre o instalador do Android. Seus documentos continuam.');
  const bar = h('progress', { max: 100, value: 0, style: { width: '100%', display: 'none' } });
  let working = false;
  modal('Atualização disponível', h('div', h('p', 'Versão nova: ', h('b', rel.ver), ' (a sua é ' + current + ')' + (rel.size ? ' · ' + Math.round(rel.size / 1048576) + ' MB' : '')), bar, status), [
    { label: 'Agora não', onclick: c => c() },
    { label: 'Baixar e instalar', primary: true, onclick: async () => {
      if (working) return;
      if (!window.AndroidBridge.installUpdate) { openExternal(rel.url); return; }
      working = true;
      bar.style.display = ''; bar.value = 0; status.textContent = 'Baixando…';
      window.__updProgress = p => { bar.value = p; status.textContent = 'Baixando… ' + p + '%'; };
      const r = await nativeCall('installUpdate', rel.url);
      working = false;
      bar.style.display = 'none';
      status.textContent = r.ok ? 'Baixado. Confirme em “Atualizar” na janela do Android. Se fechou sem querer, toque de novo em “Baixar e instalar”.' : r.msg;
    } },
  ], { focus: false });
}

// navegador: busca a versão nova dos arquivos; o app.js recarrega quando ela assume
async function updateWeb() {
  const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : null;
  if (!reg) { location.reload(); return; }
  toast('Procurando atualização…');
  try { await reg.update(); } catch (e) { toast('Não consegui procurar: ' + e.message, 5000); return; }
  if (reg.installing || reg.waiting) toast('Baixando a versão nova. Feche e abra o app se ele não recarregar sozinho.', 7000);
  else toast('Você já tem a versão mais nova.', 4000);
}
