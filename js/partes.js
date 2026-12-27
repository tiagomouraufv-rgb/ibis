// As três partes do Glaux Alexandria: Curso, Biblioteca e Pessoal.
// Um documento mora numa parte e pode aparecer (indexado) em outras.
import * as S from './store.js';
import { h, clear, modal, toast } from './util.js';

export const NOME = { curso: 'Curso', biblioteca: 'Biblioteca', pessoal: 'Pessoal' };
export const DESCR = { curso: 'Aulas, listas e vídeos', biblioteca: 'Pesquisa: artigos, cadernos e notas', pessoal: 'Seus documentos e leituras' };
export const emblema = a => h('img.emblema', { src: 'icons/glaux/' + a + '.webp', alt: '', draggable: 'false' });
export const MIME_DOC = 'application/x-leitor-doc';

// três botões com os emblemas, para trocar de parte (e soltar um documento em cima)
export function trocador(atual, ir) {
  return h('div.partes', { role: 'group', 'aria-label': 'Partes' }, S.PARTES.map(a =>
    h('button.parte', { type: 'button', 'data-parte': a, 'aria-pressed': String(a === atual), onclick: () => ir(a) }, emblema(a), h('span', NOME[a]))));
}

const lista = v => v.length < 2 ? v.join('') : v.slice(0, -1).join(', ') + ' e ' + v[v.length - 1];
export const ondeEsta = d => lista(S.PARTES.filter(a => S.naArea(d, a)).map(a => NOME[a]));

// muda de parte: sai dos projetos da parte antiga (as pastas são de lá)
export async function mover(id, a, projeto, pasta) {
  const d = await S.getDoc(id); if (!d) return;
  const ps = new Map((await S.projects()).map(p => [p.id, p]));
  d.area = a; d.areas2 = (d.areas2 || []).filter(x => x !== a);
  d.projects = (d.projects || []).filter(p => { const pr = ps.get(p); return pr && (S.areaOf(pr) === a || d.areas2.includes(S.areaOf(pr))); });
  if (projeto && !d.projects.includes(projeto)) d.projects.push(projeto);
  if (projeto && pasta) d.pfolders = Object.assign({}, d.pfolders, { [projeto]: pasta });
  if (d.pfolders) d.pfolders = Object.fromEntries(Object.entries(d.pfolders).filter(([p]) => d.projects.includes(p)));
  await S.saveDoc(d, { noUndo: true });
}
export async function indexar(id, a, projeto, pasta) {
  const d = await S.getDoc(id); if (!d) return;
  if (!S.naArea(d, a)) d.areas2 = (d.areas2 || []).concat([a]);
  if (projeto && !(d.projects || []).includes(projeto)) d.projects = (d.projects || []).concat([projeto]);
  if (projeto && pasta) d.pfolders = Object.assign({}, d.pfolders, { [projeto]: pasta });
  await S.saveDoc(d, { noUndo: true });
}
export async function tirar(id, a) {
  const d = await S.getDoc(id); if (!d) return;
  const ps = new Map((await S.projects()).map(p => [p.id, p]));
  d.areas2 = (d.areas2 || []).filter(x => x !== a);
  d.projects = (d.projects || []).filter(p => !ps.has(p) || S.areaOf(ps.get(p)) !== a);
  await S.saveDoc(d, { noUndo: true });
}

// janela "Levar para outra parte": Mover ou Só indexar. para: a parte já escolhida (ao soltar)
export async function levar(id, para, projeto, pasta) {
  const d = await S.getDoc(id); if (!d) return;
  const dono = S.areaOf(d);
  let a = para && para !== dono ? para : S.PARTES.find(x => x !== dono && !S.naArea(d, x)) || S.PARTES.find(x => x !== dono);
  const corpo = h('div.levar');
  const pinta = () => {
    const ja = S.naArea(d, a);
    clear(corpo).append(
      h('p', h('b', S.docTitle(d)), ' está em ' + ondeEsta(d) + '. Levar para:'),
      h('div.chips', S.PARTES.filter(x => x !== dono).map(x => h('button.chip.partechip', { type: 'button', 'aria-pressed': String(x === a), onclick: () => { a = x; pinta(); } }, emblema(x), NOME[x]))),
      h('div.levaracts',
        h('button.pbtn', { type: 'button', onclick: async () => { m.close(); await mover(id, a, projeto, pasta); toast('Movido para ' + NOME[a] + '.'); } }, 'Mover para ' + NOME[a]),
        ja ? h('button.sbtn', { type: 'button', onclick: async () => { m.close(); await tirar(id, a); toast('Não aparece mais em ' + NOME[a] + '.'); } }, 'Tirar de ' + NOME[a] + ' (continua em ' + NOME[dono] + ')')
          : h('button.sbtn', { type: 'button', onclick: async () => { m.close(); await indexar(id, a, projeto, pasta); toast('Agora aparece também em ' + NOME[a] + '.'); } }, 'Só indexar (aparece nas duas)')),
      h('p.muted', ja ? 'É o mesmo documento nas duas partes.' : 'Mover tira o documento dos projetos de ' + NOME[dono] + '. Indexar não copia: é o mesmo documento, com as mesmas anotações.'));
  };
  const m = modal('Levar para outra parte', corpo);
  pinta();
}

// projeto inteiro: os documentos que são só dele vão junto; os que também estão em outro projeto ficam indexados
export async function levarProjeto(pr, feito) {
  const de = S.areaOf(pr), docs = (await S.allDocs()).filter(d => (d.projects || []).includes(pr.id));
  const ps = new Map((await S.projects()).map(p => [p.id, p]));
  const m = modal(de === 'curso' ? 'Levar o tema para outra parte' : 'Levar o projeto para outra parte', h('div.levar',
    h('p', h('b', pr.name), ' está em ' + NOME[de] + ' e tem ' + docs.length + ' documento(s). Eles vão junto. Os que também estão em outro projeto de ' + NOME[de] + ' ficam nas duas partes.' + (de === 'curso' ? ' Lá ele vira projeto, e as páginas viram pastas. Resumos e post-its ficam guardados e voltam se ele voltar para o Curso.' : '')),
    h('div.levaracts', S.PARTES.filter(a => a !== de).map(a => h('button.sbtn', { type: 'button', onclick: async () => {
      m.close();
      pr.area = a; await S.saveProject(pr); ps.set(pr.id, pr);
      for (const x of docs) {
        const d = await S.getDoc(x.id); if (!d) continue;
        const outro = d.projects.some(p => p !== pr.id && ps.has(p) && S.areaOf(ps.get(p)) === de);
        if (S.areaOf(d) === de && !outro) await mover(d.id, a, pr.id); else await indexar(d.id, a);
      }
      toast((de === 'curso' ? 'Tema' : 'Projeto') + ' levado para ' + NOME[a] + '.'); feito && feito(a);
    } }, emblema(a), NOME[a])))));
}
