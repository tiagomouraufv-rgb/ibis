// O que é arrastado do Leitor (trecho selecionado ou recorte) e solto aqui vira texto ou figura já com o link para a página.
// No navegador vem pelo arrastar comum; no Android, pelo do sistema (MainActivity chama __nativeDrop).
import * as S from './store.js';
import * as E from './editor.js';
import { menor } from './editor.js';
import * as D from './dialogs.js';
import { V } from './pages.js';
import { $, uid, say } from './util.js';
import { b64ToBlob } from './platform.js';

const MIME = 'application/x-leitor', lim = s => String(s || '').replace(/[[\]\n]/g, ' ').trim();
const fonte = p => p.docId ? `[${lim(p.title) || 'Glaux'}${p.label ? ', ' + lim(p.label) : ''}](leitor://${p.docId}/${p.pageKey || ''}${p.y ? '?y=' + Math.round(p.y) : ''})` : '';
const citacao = p => p.text.trim().split(/\n+/).map(l => '> ' + l).join('\n') + (p.docId ? '\n>\n> ' + fonte(p) : '');
async function emMd(p) {
  if (!p.blob) return citacao(p);
  const b = await S.putBlob(await menor(p.blob)); return `![${lim(p.title) || 'Recorte'}](img:${b})` + (p.docId ? '\n\nFonte: ' + fonte(p) : '');
}
let render = () => {};

async function soltar(x, y, p) {
  // documento inteiro, arrastado da lista: vira link na nota aberta
  if (p.kind === 'doc') { const ed = E.aberta(); if (!ed || $('#pop').open) { say('Abra uma nota e solte o documento em cima dela.', 5000); return; } ed.F.ponto(x, y); ed.F.inserir(fonte(p)); say('Link para o documento colocado na nota.'); return; }
  if (!p.blob && !p.text?.trim()) return;
  const ed = E.aberta();
  if (ed && !$('#pop').open) { ed.F.ponto(x, y); ed.F.inserir(await emMd(p), true); say(p.blob ? 'Figura na nota, com o link para a página.' : 'Trecho na nota, com o link para a página.'); return; }
  if (D.aberto()) { say('Feche esta janela e solte de novo.'); return; }
  const em = s => !!document.elementFromPoint(x, y)?.closest?.(s), foi = (id, m) => { render(); setTimeout(() => document.getElementById(id)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 60); say(m, 5000); };
  if (V.view === 'art') {
    const a = S.get(V.id), n = /^p(\d+)$/.exec(p.pageKey || ''), src = { doc: p.docId, pg: p.pageKey, y: p.y }, base = { art: a.id, src, p: n ? n[1] : undefined, de: 'Leitor' };
    if (p.docId && (a.leitor || []).includes(p.docId) && !em('#notas,#ligadas')) {
      if (p.blob) { const f = await S.save({ ...base, id: uid('f'), k: 'fig', n: 'Recorte', cap: '', tags: [], b: await S.putBlob(await menor(p.blob)) }); V.tab = 'meu'; V.ft = 'meus'; foi('fig-' + f.id, 'Guardado em Gráficos. Use “Editar legenda” para dar o número e a legenda.'); }
      else { await S.save({ ...base, id: uid('q'), k: 'trecho', x: p.text.trim(), note: '', tags: [] }); V.tab = 'meu'; foi('trechos', 'Guardado em Trechos.'); }
      return;
    }
    // veio de outro PDF: vira nota; se ele também é um artigo daqui, a nota liga os dois
    const o = p.docId && S.arts().find(b => b.id !== a.id && (b.leitor || []).includes(p.docId));
    await S.save({ id: uid('n'), k: 'nota', arts: o ? [a.id, o.id] : [a.id], t: (o ? 'De ' + S.autoresCurto(o) : lim(p.title) || 'Do Glaux').slice(0, 80), md: await emMd(p), criada: Date.now() }); V.tab = 'meu'; foi(o ? 'ligadas' : 'notas', o ? 'Virou uma nota que liga os dois artigos.' : 'Virou uma nota deste artigo.'); return;
  }
  if (V.view === 'tema' && !em('#rasc')) { const r = await S.save({ id: uid('x'), k: 'aux', tema: V.id, t: (lim(p.title) || 'Do Glaux').slice(0, 80), md: await emMd(p), criada: Date.now() }); V.tt = 'revisao'; foi(r ? 'auxs' : '', 'Virou uma nota auxiliar deste tema.'); return; }
  if (V.view === 'tema' || V.view === 'tec') { const t = S.get(V.id); await S.patch(t.id, { md: ((t.md || '').trim() + '\n\n' + await emMd(p)).trim() + '\n' }); foi(V.view === 'tema' ? 'rasc' : 'oque', 'Entrou no fim do texto, com o link para a página.'); return; }
  say('Abra um artigo, um tema ou uma nota e solte em cima dela.', 5000);
}
const falhou = e => { console.error(e); say('Não consegui guardar o que foi solto: ' + (e.message || e), 7000); };

export function ligarArrasto(r) {
  render = r; const nosso = e => e.dataTransfer?.types && [...e.dataTransfer.types].includes(MIME);
  // antes do editor, que senão colaria só o texto
  document.addEventListener('dragover', e => { if (nosso(e)) { e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'copy'; document.documentElement.dataset.solta = ''; } }, true);
  document.addEventListener('dragleave', e => { if (!e.relatedTarget) delete document.documentElement.dataset.solta; }, true);
  document.addEventListener('drop', e => {
    delete document.documentElement.dataset.solta; if (!nosso(e)) return; e.preventDefault(); e.stopPropagation();
    let p; try { p = JSON.parse(e.dataTransfer.getData(MIME)); } catch (x) { return; } if (p.b64) p.blob = b64ToBlob(p.b64, p.mime || 'image/png'); soltar(e.clientX, e.clientY, p).catch(falhou);
  }, true);
  window.__nativeDrop = (x, y, json, b64, mime) => { let p = {}; try { p = JSON.parse(json || '{}'); } catch (e) { p = { text: json }; } if (b64) p.blob = b64ToBlob(b64, mime || 'image/png'); soltar(x, y, p).catch(falhou); };
}
