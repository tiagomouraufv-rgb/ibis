// Vídeos do OneDrive/SharePoint e do YouTube. Nada é baixado: o app guarda só o endereço.
// - Na nota (.md), uma linha só com ![título](endereço) vira o cartão do vídeo.
// - Documento "video" (coluna Vídeos do Curso): guarda o endereço em doc.url.
// O OneDrive só deixa tocar dentro de outra página o endereço do "código de incorporação" (iframe).
// Um link comum de compartilhar abre no OneDrive; no app Android, numa página dentro do próprio app.
import * as S from './store.js';
import { h, clear, btn, icon, modal, toast } from './util.js';
import { openExternal } from './platform.js';
import { videoDe } from './md.js';
import { ytPlayer, odPlayer } from './embeds.js';

// o que foi colado: link, ou o código <iframe …> inteiro. Devolve o endereço guardado, ou ''
export function lerVideo(txt) {
  let t = String(txt || '').trim();
  const f = /<iframe[^>]*\ssrc\s*=\s*["']([^"']+)["']/i.exec(t);
  if (f) t = f[1].replace(/&amp;/g, '&');
  const m = /https:\/\/[^\s<>"']+/.exec(t);
  if (!m) return '';
  let u = m[0];
  const v = videoDe(u);
  if (!v) return '';
  if (v.tipo === 'yt') return 'https://youtu.be/' + v.id + (v.t ? '?t=' + v.t : '');
  if (f && !v.dentro) u = u.replace(/#.*$/, '') + '#incorporar';   // veio de um iframe: pode tocar dentro da nota
  return u.replace(/[()$*[\]\\]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());   // sem os sinais do Markdown
}
export const origemVideo = url => { const v = videoDe(url); return !v ? 'Vídeo' : v.tipo === 'yt' ? 'YouTube' : 'OneDrive'; };
export const limpaUrl = url => String(url || '').replace(/#incorporar$/, '');
export const mdVideo = (url, t) => (t ? '![' + t + '](' + url + ')' : url);
export function player(url, t) {
  const v = videoDe(url);
  if (!v) return h('p.muted', 'Endereço de vídeo não reconhecido.');
  return v.tipo === 'yt' ? ytPlayer(v.id, v.t, t) : odPlayer(url, t);
}

// janela "Anexar vídeo". nota: também oferece colocar só o link
export function anexarVideo({ nota = false, titulo = '', url = '' } = {}) {
  return new Promise(res => {
    let ok = false;
    const u = h('textarea', { rows: 3, placeholder: 'Link do OneDrive ou do YouTube, ou o código de incorporação do OneDrive', 'aria-label': 'Endereço do vídeo' }); u.value = url;
    const t = h('input', { type: 'text', value: titulo, placeholder: 'Ex.: Experimento de Young' });
    const info = h('p.vidinfo', { role: 'status' });
    const pinta = () => {
      const e = lerVideo(u.value), v = e && videoDe(e);
      info.textContent = !u.value.trim() ? 'O vídeo não é baixado: o app guarda só o endereço.'
        : !v ? 'Ainda não reconheci um vídeo do OneDrive ou do YouTube.'
          : v.tipo === 'yt' ? 'Reconhecido: YouTube. Toca dentro do app.'
            : v.dentro ? 'Reconhecido: OneDrive, código de incorporação. Toca dentro do app.'
              : window.AndroidBridge ? 'Reconhecido: link do OneDrive. Ao tocar, ele abre numa página dentro do app.'
                : 'Reconhecido: link do OneDrive. Ao tocar, ele abre no OneDrive. Para tocar aqui dentro, cole o código de incorporação.';
    };
    u.addEventListener('input', pinta); pinta();
    const fim = (c, so) => {
      const e = lerVideo(u.value);
      if (!e) { toast('Cole um link do OneDrive ou do YouTube.'); u.focus(); return; }
      ok = true; c(); res({ url: e, titulo: t.value.replace(/[[\]\n]/g, ' ').trim(), so });
    };
    modal('Anexar vídeo', h('div',
      h('label.field', h('span', 'Endereço do vídeo'), u), info,
      h('label.field', h('span', 'Título (opcional)'), t),
      h('details.vidajuda', h('summary', 'Como fazer o vídeo do OneDrive tocar dentro da nota'),
        h('ol', h('li', '💻 No PC, abra o OneDrive no navegador e clique no vídeo.'),
          h('li', 'Na barra de cima, clique em “…” e depois em “Incorporar” (Embed). Se o vídeo abriu no tocador, o caminho é Compartilhar e depois “Código de incorporação” (Embed code).'),
          h('li', 'Copie o código inteiro, que começa com <iframe, e cole no campo acima.')),
        h('p.muted', 'Em conta de universidade ou empresa, o vídeo só toca para quem tem acesso a ele e está conectado nessa conta.'))), [
      nota ? { label: 'Só o link', onclick: c => fim(c, true) } : null,
      { label: nota ? 'Pôr na nota' : 'Guardar', primary: true, onclick: c => fim(c, false) },
    ], { onclose: () => { if (!ok) res(null); } });
  });
}

export async function criarVideo(r, extra) {
  const doc = Object.assign({ id: 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8), kind: 'video', name: r.titulo || 'Vídeo do ' + origemVideo(r.url), url: r.url,
    added: Date.now(), opened: 0, lastKey: '', lastY: 0, meta: {}, projects: [], bookmarks: [], blanks: [], margins: {}, briefing: '' }, extra || {});
  return S.saveDoc(doc);
}

// tela do vídeo: sozinha ou num lado da tela dividida (assistir e escrever a nota ao lado)
export class VideoScreen {
  constructor(app, side) { this.app = app; this.sideIdx = side; this.doc = null; this.root = h('div.screen.vidscr'); }
  async open(doc) {
    this.doc = doc;
    doc.opened = Date.now(); await S.saveDoc(doc, { noUndo: true });
    clear(this.root).append(
      h('header.rtop',
        btn('back', '', () => this.app.showLibrary(), { title: 'Voltar', iconOnly: true }),
        h('div.rtitles', h('div.rtitle', S.docTitle(doc)), h('div.rpage', origemVideo(doc.url))), h('div.grow'),
        btn('split', '', () => this.app.split ? this.app.exitSplit(this.sideIdx) : this.app.chooseSplit(doc), { title: 'Dividir a tela / fechar a divisão', iconOnly: true, cls: 'ibtn no-eink' }),
        btn('note', '', () => this.editar(), { title: 'Trocar o título ou o endereço', iconOnly: true }),
        btn('share', '', () => openExternal(limpaUrl(doc.url)), { title: 'Abrir no ' + origemVideo(doc.url), iconOnly: true })),
      h('main.vidpane', h('div.vidpalco', player(doc.url, S.docTitle(doc)))));
  }
  async editar() {
    const r = await anexarVideo({ titulo: this.doc.name, url: this.doc.url }); if (!r) return;
    this.doc.url = r.url; if (r.titulo) this.doc.name = r.titulo;
    await S.saveDoc(this.doc, { noUndo: true }); this.open(this.doc);
  }
}
void icon;
