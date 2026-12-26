// Material suplementar do artigo: PDF, figura ou vídeo anexado à mão.
// O PDF abre no Leitor, que fica sabendo de que artigo ele é; o vídeo abre no tocador do aparelho.
import * as S from './store.js';
import * as D from './dialogs.js';
import * as Drive from './drive.js';
import * as Pasta from './pasta.js';
import { V } from './pages.js';
import { $, esc, pl, say, tamanho } from './util.js';
import { isAndroidApp, abrirArquivo, openLeitor, saveFile } from './platform.js';
import { abrirPdf } from './pdf.js';

const MAX = 500e6, SOZINHO = 80;      // PDF com mais páginas do que isso só é cortado se você pedir
const EXT = { mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', mkv: 'video/x-matroska', avi: 'video/x-msvideo', wmv: 'video/x-ms-wmv', mpg: 'video/mpeg', mpeg: 'video/mpeg', '3gp': 'video/3gpp', pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml' };
const tipoDe = f => { const e = (f.name.split('.').pop() || '').toLowerCase(), t = /^(video|image)\/|pdf$/.test(f.type) ? f.type : EXT[e] || ''; return t === 'application/pdf' ? ['pdf', t] : t.startsWith('image/') ? ['img', t] : t.startsWith('video/') ? ['video', t] : ['', t]; };
const semNumero = t => String(t || '').replace(/^\s*(?:supplementary\s+)?fig(?:ure|ura)?s?\s*\.?\s*S?\d+\s*[.:|–—-]?\s*/i, '');

export async function anexar(art, files) {
  const novos = [], figs = [], pdfs = []; let fora = '';
  say('Guardando…', 60000);
  for (const f of files) {
    const [tipo, type] = tipoDe(f);
    if (!tipo) { fora = f.name + ': use um PDF, uma imagem ou um vídeo.'; continue; }
    if (f.size > MAX) { fora = f.name + ' tem ' + tamanho(f.size) + '. O limite é ' + tamanho(MAX) + '.'; continue; }
    const id = 's_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), b = await S.putBlob(f.slice(0, f.size, type));
    novos.push({ id, k: 'sup', art, tipo, n: f.name.replace(/\.[^.]+$/, '') || 'Suplementar', arq: f.name, type, size: f.size, b, criado: Date.now() });
    if (tipo === 'pdf') pdfs.push(id);
    // a imagem anexada também é um gráfico do suplementar
    if (tipo === 'img') { const m = f.name.match(/fig(?:ura|ure)?[\s._-]*s?(\d+)/i) || f.name.match(/\bs(\d+)\b/i); figs.push({ id: 'f_' + id, k: 'fig', art, sup: id, n: m ? 'Fig. S' + m[1] : 'Figura suplementar', cap: '', p: '', tags: [], b }); }
  }
  await S.saveMany([...novos, ...figs]); D.nav.render();
  say(fora || (novos.length ? pl(novos.length, 'arquivo anexado.', 'arquivos anexados.') : 'Nada foi anexado.'), fora ? 8000 : 3600);
  for (const id of pdfs) await cortar(id, true);
}

const cortando = new Set();
export const emCorte = id => cortando.has(id);
// corta as figuras do PDF com o mesmo recorte do Leitor; elas entram em Gráficos, embaixo dos do artigo
export async function cortar(id, sozinho) {
  if (cortando.has(id)) return; cortando.add(id);
  const s = S.get(id); let tarefa;
  try {
    const blob = await trazer(s); if (!blob) return;
    const [L, t] = await abrirPdf(blob); tarefa = t; const pdf = await t.promise;
    if (sozinho && pdf.numPages > SOZINHO) { await S.patch(id, { pags: pdf.numPages }); say(`Este PDF tem ${pdf.numPages} páginas. Toque em “Procurar figuras” se quiser cortá-las.`, 7000); return; }
    say('Procurando figuras no suplementar…', 60000);
    const { figures } = await import('./figcut.js');
    const F = (await figures(L, pdf, 2, (n, N) => say(`Cortando figuras do suplementar: página ${n} de ${N}…`, 60000))).filter(f => f.img);
    if (!S.vivo(id)) return;
    const novas = [];
    for (const f of F) {
      const num = String(f.id).toUpperCase().replace(/^S?/, 'S'), fid = idFig(s.art, id, num), old = S.get(fid);
      if (old && !old.z) continue;             // você já mexeu nela (ou apagou): fica como está
      novas.push({ id: fid, k: 'fig', art: s.art, sup: id, n: 'Fig. ' + num, p: String(f.n), cap: semNumero(f.cap), cap0: semNumero(f.cap), tags: [], src: { sup: id, pg: 'p' + f.n, y: Math.round(f.box[1]) }, box: [f.n, ...f.box], b: await S.putBlob(await (await fetch(f.img)).blob()) });
    }
    await S.saveMany([...novas, { ...S.get(id), pags: pdf.numPages, cf: F.length }]);
    say(F.length ? pl(F.length, 'figura do suplementar está', 'figuras do suplementar estão') + ' em Gráficos. Confira os cortes.' : 'Não achei figuras com legenda neste PDF. Dá para recortar à mão pelo Glaux.', 7000);
  } catch (e) { console.error(e); say('O PDF foi guardado, mas não consegui cortar as figuras: ' + (e.name === 'PasswordException' ? 'ele tem senha.' : e.message), 7000); }
  finally { tarefa?.destroy(); cortando.delete(id); D.nav.render(); }
}
export const idFig = (art, sup, num) => 'f_' + art + '_' + sup + '_' + S.nkey(num);

// o arquivo pode ainda estar só no Drive (vídeos grandes só descem quando você pede)
async function trazer(s) {
  let b = await S.getBlob(s.b); if (b) return b;
  if (Pasta.ligada()) try { b = await Pasta.buscarBlob(s.b); if (b) return b; } catch (e) { console.warn(e); }
  if (Drive.ligado()) { say('Baixando do Google Drive (' + tamanho(s.size) + ')…', 600000); try { b = await Drive.baixarBlob(s.b, s.type); } catch (e) { say('Não consegui baixar: ' + e.message, 7000); return null; } }
  if (!b) say('Este arquivo ainda não chegou a este aparelho. Sincronize nos dois e tente de novo.', 7000); else say('Pronto.');
  return b;
}

// extra: página, altura e pedido de recorte, quando se abre a partir de um trecho ou de uma figura
export async function abrir(id, extra = {}) {
  const s = S.get(id);
  if (s.tipo === 'img') return;                // a imagem abre em tela cheia (visor)
  const b = await trazer(s); if (!b) return;
  if (s.tipo === 'video') return tocar(s, b);
  const a = S.get(s.art), limpo = Object.fromEntries(Object.entries(extra).filter(([, v]) => v !== undefined && v !== ''));
  if (!isAndroidApp) { openLeitor({ sup: id, ...limpo }); return; }
  say('Abrindo no Glaux…');
  const r = await abrirArquivo(s.b, b, (s.arq || s.n + '.pdf'), 'application/pdf', JSON.stringify({ id, n: s.n, arq: s.arq, art: S.paraLeitor(a), q: limpo }));
  if (r) say(r === 'ausente' ? 'O Glaux Alexandria não está instalado neste aparelho.' : r === 'antigo' ? 'Atualize o Glaux Alexandria para a versão 1.19.0: ela liga o PDF suplementar ao artigo.' : 'Não consegui abrir: ' + r, 8000);
}
async function tocar(s, b) {
  if (isAndroidApp) {
    say('Abrindo o vídeo…', 20000);
    const r = await abrirArquivo(s.b, b, s.arq || s.n + '.mp4', s.type); say(r ? (r === 'sem app' ? 'Nenhum app deste aparelho toca este tipo de vídeo.' : 'Não consegui abrir o vídeo: ' + r) : 'Vídeo aberto no tocador.', r ? 7000 : 1500); return;
  }
  // o navegador não deixa um site abrir o tocador do Windows: toca aqui, e o botão baixa o arquivo para abrir nele
  const u = URL.createObjectURL(b);
  D.abrir(`<h2>${esc(s.n)}</h2><video id="vid" controls autoplay playsinline src="${u}"></video><p class="s" id="vx" hidden>O navegador não toca este formato (${esc((s.arq || '').split('.').pop())}). Baixe e abra no tocador do computador.</p><div class="bar end"><button type="button" id="vb">Baixar para o tocador do computador</button><button data-a="fechar" class="pri">Fechar</button></div>`, { fechar: () => { $('#vid')?.pause(); URL.revokeObjectURL(u); } }, 'dvid');
  $('#vid').onerror = () => { if ($('#vx')) { $('#vx').hidden = false; $('#vid').hidden = true; } };
  $('#vb').onclick = async () => { await saveFile(b, s.arq || s.n + '.mp4'); say('Está em Downloads. Dois cliques abrem no tocador do computador.', 6000); };
}
export const renomear = id => { const s = S.get(id); D.perguntar('Nome do arquivo suplementar', [['an', 'Nome', s.n, '', 1]], async g => { if (!g('an')) return false; await S.patch(id, { n: g('an') }); return 'Nome guardado.'; }); };

const IC = { pdf: '<path d="M6 3h8l4 4v14H6zM14 3v4h4M9 13h6M9 17h6"/>', video: '<path d="M4 5h16v14H4zM10 9l5 3-5 3z"/>' };
export function secao(id, A, pits) {
  const L = S.supDe(id);
  return `<section class="w sec" id="suplementar"><div class="hd"><h2>Material suplementar</h2>${A('anexarSup', id, 'Anexar arquivo', L.length ? '' : 'pri')}</div>${pits}${L.length ? `<ul class="sups">${L.map(s => {
    const F = S.figsDeSup(s.id), img = s.tipo === 'img', falta = s.tipo === 'pdf' && s.cf === undefined && !emCorte(s.id);
    const info = [{ pdf: 'PDF', img: 'Figura', video: 'Vídeo' }[s.tipo], s.pags && pl(s.pags, 'página', 'páginas'), tamanho(s.size), s.tipo === 'pdf' && F.length && pl(F.length, 'figura em Gráficos', 'figuras em Gráficos'), emCorte(s.id) && 'procurando figuras…'].filter(Boolean).join(', ');
    const mini = img ? `<button type="button" class="zm" data-a="ver" data-v="b:${s.b}" data-l="${esc(s.n)}" title="Ver em tela cheia"><img data-b="${s.b}" alt="${esc(s.n)}"></button>` : `<button type="button" class="sic" data-a="abrirSup" data-v="${s.id}" aria-hidden="true" tabindex="-1"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round">${IC[s.tipo]}</svg></button>`;
    return `<li>${mini}<div><b>${esc(s.n)}</b><small>${info}</small><div class="act">${img ? '' : A('abrirSup', s.id, s.tipo === 'pdf' ? 'Abrir no Glaux' : 'Reproduzir')}${falta ? A('cortarSup', s.id, 'Procurar figuras') : ''}${A('nomeSup', s.id, 'Mudar nome')}${A('apagar', s.id, 'Apagar')}</div></div></li>`;
  }).join('')}</ul>` : '<p class="s">Anexe aqui o PDF, as figuras ou os vídeos suplementares do artigo. O PDF abre no Glaux, ligado a este artigo, e as figuras dele entram em Gráficos.</p>'}</section>`;
}
