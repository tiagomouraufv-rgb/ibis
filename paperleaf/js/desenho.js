// O desenho (desenhar.js) nas notas do Paperleaf: abrir a tela, guardar a figura, editar e salvar como GIF.
// A figura entra como qualquer outra: ![legenda](img:ID). Editar cria outra imagem e troca o ID.
import * as S from './store.js';
import { say } from './util.js';
import { saveFile, isAndroidApp } from './platform.js';
import { desenhar, lerDesenho, temAnimacao, gifDoDesenho, botaoTocar } from './desenhar.js';

export const desenhoDe = async b => lerDesenho(await S.getBlob(b));
let ocupado = false;
async function abrir(base, escolher) {
  if (ocupado) return null; ocupado = true;
  try {
    const desenho = base ? await desenhoDe(base) : null; if (base && !desenho) { say('Esta figura não foi feita no Desenho.'); return null; }
    const r = await desenhar({ app: 'paperleaf', base, desenho, imagem: () => new Promise(ok => escolher('image/*', false, L => ok(L[0]))), salvar: saveFile }); if (!r) return null;
    return { b: await S.putBlob(r.blob), pronto: r.pronto };
  } catch (e) { console.error(e); say('Não consegui guardar o desenho: ' + e.message, 6000); return null; } finally { ocupado = false; }
}
const FECHOU = 'A nota foi fechada. O desenho ficou guardado: toque em Desenho para recuperar.';
// aberta: () => a nota aberta no editor, ou null
export async function novo(escolher, aberta) {
  const n = aberta()?.N, r = await abrir(null, escolher); if (!r) return;
  if (!n || aberta()?.N !== n) { say(FECHOU, 7000); return; }
  aberta().F.inserir(`![](img:${r.b})`, true); await r.pronto();
}
// a figura pode ser uma imagem da nota (img:) ou um gráfico que veio do Glaux (fig:), que muda no próprio registro
export async function editar(b, fig, escolher, aberta) {
  const n = aberta()?.N, r = await abrir(b, escolher); if (!r) return false;
  if (fig) await S.patch(fig, { b: r.b });
  else if (n) { if (aberta()?.N !== n) { say(FECHOU, 7000); return false; } aberta().F.trocarTudo(`](img:${b})`, `](img:${r.b})`); }
  else { let k = 0; for (const x of S.comTexto(`](img:${b})`)) { k++; await S.patch(x.id, { md: x.md.replaceAll(`](img:${b})`, `](img:${r.b})`) }); } if (!k) { say('A figura não está mais na nota.'); return false; } }
  await r.pronto(); document.querySelectorAll(`img[data-b="${b}"]`).forEach(i => { if (fig) { i.dataset.b = r.b; i.dataset.falta = '1'; } }); dispatchEvent(new Event('pl-blobs')); return r.b;
}
export async function salvarGif(b) {
  const d = await desenhoDe(b); if (!temAnimacao(d)) return; say('Gerando o GIF…', 20000);
  try { const r = await saveFile(await gifDoDesenho(d), 'desenho-' + new Date().toLocaleString('sv').replace(/\D/g, '').slice(0, 14) + '.gif'); say(r.ok ? (isAndroidApp ? 'GIF salvo.' : 'GIF salvo em Downloads.') : r.msg || 'O GIF não foi salvo.', 5000); } catch (e) { say('Não consegui gerar o GIF: ' + e.message, 6000); }
}
// mostra "Editar desenho" na folha e o botão de tocar na figura animada
export async function daVida(img, b) {
  if (img.closest('.dsn-tq')) { img.closest('.dsn-tq').classList.remove('dsn-tq', 'on'); img.closest('.mdfig')?.querySelectorAll('.dsn-pl,canvas').forEach(x => x.remove()); }
  const d = await desenhoDe(b); if (!d || !img.isConnected || img.dataset.b !== b) return;
  img.closest('.pfig')?.classList.add('tem-des'); if (temAnimacao(d) && img.closest('.mdfig')) botaoTocar(img, d);
}
