// O desenho (desenhar.js) nas notas .md do Glaux: abrir a tela, guardar a figura, editar, tocar e salvar como GIF.
// A figura entra como qualquer outra: ![|largura](img:ID). Editar cria outra imagem e troca o ID na nota.
import * as S from './store.js';
import { downloadBlob, popMenu, promptBox, toast } from './util.js';
import { storeImage, pickImageFile } from './notebook.js';
import { desenhar, lerDesenho, temAnimacao, gifDoDesenho, botaoTocar } from './desenhar.js';
import * as MF from './myshapes.js';
import { isEink } from './eink.js';

export const desenhoDe = async id => lerDesenho(await S.audioBlob(id));
const dataUrl = b => new Promise((ok, erro) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = () => erro(f.error); f.readAsDataURL(b); });
// as formas que ele guardou nos cadernos também servem aqui
async function minhas() {
  try {
    const st = await MF.load(), itens = [];
    for (const it of st.items) { const s = MF.asShape(it); if (s.kind === 'uimg') { const b = await S.audioBlob(s.fileId); if (!b) continue; s._src = await dataUrl(b); } itens.push(s); }
    return { cats: st.cats.map(c => [c.id, c.name]), itens };
  } catch (e) { console.warn(e); return undefined; }
}
let ocupado = false;
// base: a figura que vai ser editada. Devolve { id, w, antes (largura de antes), pronto } ou null
async function abrir(base) {
  if (ocupado) return null; ocupado = true;
  try {
    const desenho = base ? await desenhoDe(base) : null; if (base && !desenho) { toast('Esta figura não foi feita no Desenho.'); return null; }
    const st = window.leitorApp?.reader?.settings || {}, r = await desenhar({ app: 'glaux', base, desenho, imagem: pickImageFile, salvar: downloadBlob, soCaneta: !!st.penOnly, minhas: await minhas() }); if (!r) return null;
    return { id: (await storeImage(r.blob)).fileId, w: r.w, antes: desenho?.w, pronto: r.pronto };
  } catch (e) { console.error(e); toast('Não consegui guardar o desenho: ' + e.message); return null; } finally { ocupado = false; }
}
const troca = (md, id, r) => md.replace(new RegExp('!\\[([^\\]|\\n]*)(?:\\|(\\d+))?\\]\\(img:' + id + '\\)', 'g'), (m, alt, w) => `![${alt}${w ? '|' + Math.max(40, Math.round(w * r.w / (r.antes || r.w))) : ''}](img:${r.id})`);
async function mudaDoc(docId, f) { const d = await S.getDoc(docId); if (!d) return false; const md = f(d.md || ''); if (md === d.md) return false; d.md = md; await S.saveDoc(d); S.emit('docRemote', d); return true; }

// por: põe o texto onde está o cursor; devolve false se a nota não está mais aberta
export async function novoDesenho(docId, por) {
  const r = await abrir(null); if (!r) return null; const md = `![|${r.w}](img:${r.id})`;
  if (!por(md)) { if (!await mudaDoc(docId, t => t.trimEnd() + '\n\n' + md + '\n')) { toast('A nota não está mais aqui. Toque em Desenho em outra nota para recuperar o desenho.', 6000); return null; } toast('O desenho foi para o fim da nota.'); }
  await r.pronto(); return r.id;
}
// folha: a página em branco aberta (criarFolha), se houver; sem ela, muda a nota guardada
export async function editarDesenho(docId, id, folha) {
  const r = await abrir(id); if (!r) return null; const v = folha?.();
  if (v) { const t = v.valor(), n = troca(t, id, r); if (n === t) return null; let a = 0; while (t[a] === n[a]) a++; let b = 0; while (b < t.length - a && b < n.length - a && t[t.length - 1 - b] === n[n.length - 1 - b]) b++; v.trocar(a, t.length - b, n.slice(a, n.length - b)); }
  else if (!await mudaDoc(docId, t => troca(t, id, r))) { toast('A figura não está mais na nota.'); return null; }
  await r.pronto(); return r.id;
}
export async function salvarGif(id) {
  const d = await desenhoDe(id); if (!temAnimacao(d)) return; toast('Gerando o GIF…', 4000);
  try { await downloadBlob(await gifDoDesenho(d), 'desenho-' + new Date().toLocaleString('sv').replace(/\D/g, '').slice(0, 14) + '.gif'); } catch (e) { toast('Não consegui gerar o GIF: ' + e.message); }
}
// botão de tocar por cima da figura animada (na tela de tinta não)
export async function daVida(img, id) { if (isEink()) return; const d = await desenhoDe(id); if (temAnimacao(d) && img.isConnected) { if (img.complete) botaoTocar(img, d); else img.addEventListener('load', () => botaoTocar(img, d), { once: true }); } }

// tocar numa figura da nota do tema: editar, tamanho, legenda, GIF, tirar
export async function menuFigura(docId, img, folha, soDesenho) {
  const id = img.dataset.file, d = id && await desenhoDe(id); if (!id || soDesenho && !d) return; const r = img.getBoundingClientRect(), larg = img.closest('.tdoc').clientWidth;
  const re = new RegExp('!\\[([^\\]|\\n]*)(?:\\|\\d+)?\\]\\(img:' + id + '\\)');
  const muda = async f => { const v = folha?.(); if (v) { const m = re.exec(v.valor()); if (m) v.trocar(m.index, m.index + m[0].length, f(m[1])); } else await mudaDoc(docId, t => t.replace(re, (m, a) => f(a))); };
  popMenu(Math.max(8, r.left + 12), Math.min(innerHeight - 330, Math.max(8, r.top + 60)), [
    d && { icon: 'pen', label: 'Editar desenho', onclick: () => editarDesenho(docId, id, folha) },
    temAnimacao(d) && { icon: 'play', label: 'Salvar como GIF', onclick: () => salvarGif(id) },
    d && '-',
    ...[25, 50, 75, 100].map(p => ({ icon: 'image', label: 'Largura: ' + p + '%', onclick: () => muda(a => `![${a}|${Math.round((larg - 20) * p / 100)}](img:${id})`) })),
    { icon: 'text', label: 'Legenda…', onclick: async () => { const l = await promptBox('Legenda', 'Texto embaixo da figura', '', 'Pôr'); if (l && l.trim()) { const w = /\|\d+/.exec(re.exec(folha?.()?.valor() ?? (await S.getDoc(docId))?.md ?? '')?.[0] || ''); await muda(a => `![${a}${w ? w[0] : ''}](img:${id})\n\n*${l.trim().replace(/\*/g, '')}*`); } } },
    '-', { icon: 'trash', label: 'Tirar da nota', danger: true, onclick: () => muda(() => '') },
  ]);
}
