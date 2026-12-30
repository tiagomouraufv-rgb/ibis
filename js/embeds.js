// Dá vida ao HTML do Markdown: vídeo do YouTube, imagens e áudios guardados no app,
// links internos (#título, outros documentos, Digest), caixas de destaque (> [!nota]) e sumário.
import { h, icon } from './util.js';
import { fileUrl } from './notebook.js';
import { slugify, videoDe } from './md.js';
import { openExternal } from './platform.js';
import { decorateCallout } from './callouts.js';
import { isEink, freezeIfGif } from './eink.js';
import { hydrateSim } from './htmllib.js';
import { daVida } from './desenhonota.js';


export function ytPlayer(id, t, titulo) {
  const box = h('div.ytbox');
  // e-ink não mostra vídeo: fica só o link (abre no navegador/app do YouTube)
  if (isEink()) { box.classList.add('ytlinkonly'); box.append(h('a.ytlink', { href: 'https://youtu.be/' + id + (t ? '?t=' + t : '') }, '▶ ' + (titulo || 'Vídeo do YouTube') + ' — abrir ↗')); return box; }
  const thumb = h('button.ytthumb', { type: 'button', 'aria-label': 'Assistir ao vídeo aqui' },
    h('img', { src: 'https://i.ytimg.com/vi/' + id + '/hqdefault.jpg', alt: '', loading: 'lazy' }), h('span.ytplay', '▶'));
  thumb.addEventListener('click', ev => {
    ev.preventDefault(); ev.stopPropagation();
    const f = h('iframe', {
      src: 'https://www.youtube-nocookie.com/embed/' + id + '?autoplay=1&rel=0&playsinline=1' + (t ? '&start=' + t : ''),
      allow: 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen',
      allowfullscreen: true, referrerpolicy: 'strict-origin-when-cross-origin', title: 'Vídeo do YouTube', frameborder: '0',
    });
    thumb.replaceWith(f);
  });
  box.append(thumb, h('div.vidpe', titulo ? h('span.vidtit', titulo) : null, h('a.ytlink', { href: 'https://youtu.be/' + id + (t ? '?t=' + t : '') }, 'Abrir no YouTube ↗')));
  return box;
}

// vídeo do OneDrive/SharePoint: com o código de incorporação toca aqui; com link comum, abre a página do OneDrive
// (no app Android, dentro do próprio app: window.AndroidBridge.openPage)
export function odPlayer(url, titulo) {
  const v = videoDe(url), box = h('div.ytbox.odbox'), fora = String(url).replace(/#incorporar$/, ''), N = window.AndroidBridge, noApp = !!(N && N.openPage);
  if (!v || v.tipo !== 'od') return box;
  const link = h('a.ytlink', { href: fora }, 'Abrir no OneDrive ↗');
  if (isEink()) { box.classList.add('ytlinkonly'); link.textContent = '▶ ' + (titulo || 'Vídeo do OneDrive') + ' — abrir ↗'; box.append(link); return box; }
  const pagina = () => { if (noApp) N.openPage(fora, titulo || 'Vídeo do OneDrive'); else openExternal(fora); };
  const capa = h('button.ytthumb.odthumb', { type: 'button', 'aria-label': v.dentro ? 'Assistir ao vídeo aqui' : 'Abrir o vídeo' },
    h('span.odnome', titulo || 'Vídeo do OneDrive'), h('span.ytplay', '▶'), h('span.oddica', v.dentro ? 'OneDrive' : noApp ? 'OneDrive · abre dentro do app' : 'OneDrive · abre em outra aba'));
  capa.addEventListener('click', ev => {
    ev.preventDefault(); ev.stopPropagation();
    if (!v.dentro) { pagina(); return; }
    capa.replaceWith(h('iframe', { src: fora, allow: 'autoplay; fullscreen; encrypted-media; picture-in-picture', allowfullscreen: true, referrerpolicy: 'strict-origin-when-cross-origin', title: titulo || 'Vídeo do OneDrive', frameborder: '0' }));
  });
  box.append(capa, h('div.vidpe', titulo ? h('span.vidtit', titulo) : null,
    noApp && v.dentro ? h('button.ytlink', { type: 'button', title: 'Use também para entrar na conta Microsoft', onclick: ev => { ev.preventDefault(); ev.stopPropagation(); pagina(); } }, 'Abrir em página inteira') : null, link));
  return box;
}

// vídeo ou áudio do Dr Cloud: toca direto da nuvem, sem baixar. Quem busca e decifra é o Dr Cloud deste aparelho
export function dcPlayer(id, t, titulo) {
  const box = h('div.ytbox.dcbox'), nome = titulo || 'Vídeo do Dr Cloud', N = window.AndroidBridge, link = 'drcloud:a?' + id + (t ? '&t=' + t : '');
  const fora = N ? h('button.ytlink', { type: 'button', onclick: ev => { ev.preventDefault(); ev.stopPropagation(); openExternal(link); } }, 'Abrir no Dr Cloud ↗') : null;
  if (isEink()) { box.classList.add('ytlinkonly'); box.append(fora ? h('span', '▶ ' + nome + ' ') : h('span', '▶ ' + nome + ' (Dr Cloud)'), fora || ''); return box; }
  const diz = h('span.oddica', { role: 'status' }, 'Dr Cloud' + (t ? ' · começa em ' + Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0') : ''));
  const capa = h('button.ytthumb.odthumb', { type: 'button', 'aria-label': 'Assistir ao vídeo aqui' }, h('span.odnome', nome), h('span.ytplay', '▶'), diz);
  let indo = false;
  capa.addEventListener('click', async ev => {
    ev.preventDefault(); ev.stopPropagation(); if (indo) return; indo = true; diz.textContent = 'Abrindo…';
    try {
      const { ligarDrCloud, DC } = await import('./pasta.js'); await ligarDrCloud(m => { diz.textContent = m; });
      const f = await DC.ve(id); if (!/^(video|audio)\//.test(f.mime || '')) throw new Error('Este arquivo não é vídeo nem áudio. Abra-o pelo Dr Cloud.');
      const v = h('video', { controls: true, autoplay: true, playsinline: true, preload: 'metadata', title: titulo || f.nome });
      v.addEventListener('loadedmetadata', () => { if (t) v.currentTime = t; }, { once: true });
      v.addEventListener('error', () => { if (!v.isConnected) return; v.replaceWith(capa); diz.textContent = 'Não tocou. Confira se um servidor do Dr Cloud está ligado e toque de novo.'; });
      v.src = await DC.url(id); capa.replaceWith(v);
    } catch (e) { diz.textContent = e.message; }
    indo = false;
  });
  box.append(capa, h('div.vidpe', titulo ? h('span.vidtit', titulo) : null, fora));
  return box;
}

const tituloDe = d => { try { return decodeURIComponent(d.dataset.title || ''); } catch (e) { return ''; } };

export function hydrate(el, ctx = {}) {
  // títulos com identificador (para links internos e sumário)
  el.querySelectorAll('h1, h2, h3, h4, h5, h6').forEach(hd => {
    let id = ctx.headingId ? ctx.headingId(hd) : null;
    if (!id) { const used = ctx.used || (ctx.used = {}); id = slugify(hd.textContent); if (used[id]) id += '-' + (++used[id]); else used[id] = 1; }
    hd.id = id;
  });
  // imagens guardadas no app (img:ID)
  el.querySelectorAll('img[src^="#img-"]').forEach(img => {
    const id = img.getAttribute('src').slice(5);
    img.removeAttribute('src'); img.classList.add('mdimg'); img.draggable = false;
    img.dataset.file = id;
    if (img.getAttribute('width')) { img.style.width = img.getAttribute('width') + 'px'; img.removeAttribute('width'); }
    fileUrl(id).then(u => { if (u) { img.src = u; freezeIfGif(img); daVida(img, id).catch(e => console.warn('desenho', e)); } else img.alt = '(imagem não encontrada)'; });
  });
  // vídeo do YouTube: miniatura; toque para assistir aqui mesmo
  el.querySelectorAll('div.yt[data-yt]').forEach(d => {
    const id = d.dataset.yt; const t = +d.dataset.t || 0;
    d.replaceWith(ytPlayer(id, t, tituloDe(d)));
  });
  el.querySelectorAll('div.od[data-od]').forEach(d => d.replaceWith(odPlayer(decodeURIComponent(d.dataset.od), tituloDe(d))));
  el.querySelectorAll('div.dc[data-dc]').forEach(d => d.replaceWith(dcPlayer(d.dataset.dc, +d.dataset.t || 0, tituloDe(d))));
  // simulação HTML: cartão com ▶ (roda num iframe isolado só depois do toque)
  el.querySelectorAll('div.simcard').forEach(d => hydrateSim(d));
  // áudio (nota de voz)
  el.querySelectorAll('div.aud[data-audio]').forEach(d => {
    const a = h('audio', { controls: true, preload: 'metadata' });
    fileUrl(d.dataset.audio).then(u => { if (u) a.src = u; });
    d.replaceWith(h('div.audbox', h('span.audtitle', icon('mic', 16), d.dataset.title || 'Áudio'), a));
  });
  // > [!nota] Título  →  caixa de destaque
  el.querySelectorAll('blockquote').forEach(bq => {
    const p = bq.firstElementChild;
    if (!p || p.tagName !== 'P') return;
    const m = p.innerHTML.match(/^\s*\[!([\wÀ-ÿ-]+)\]([+-]?)\s*([^<\n]*)(<br>)?/i);
    if (!m) return;
    p.innerHTML = p.innerHTML.slice(m[0].length);
    if (!p.textContent.trim() && !p.querySelector('img, .katex')) p.remove();
    const t = decorateCallout(bq, m[1], m[2], m[3].trim());
    if (ctx.calloutIds) bq.id = ctx.calloutIds();
    void t;
  });
  // sumário ([[sumario]])
  el.querySelectorAll('div.toc-ph').forEach(d => { const t = ctx.toc && ctx.toc(); if (t) d.replaceWith(t); else d.remove(); });
  // links
  el.querySelectorAll('a[href]').forEach(a => {
    const href = a.getAttribute('href');
    if (/^#(go|pl|dc)=/.test(href)) a.classList.add('golink');
    else if (/^#dg=/.test(href)) a.classList.add('dglink');
    else if (/^#h-/.test(href)) a.classList.add('inlink');
    else if (/^https?:/i.test(href)) a.classList.add('extlink');
    a.addEventListener('click', ev => { ev.preventDefault(); ev.stopPropagation(); if (ctx.onLink) ctx.onLink(href, ev); });
  });
  // caixas de tarefa
  if (ctx.onTask) el.querySelectorAll('input[type=checkbox]').forEach((cb, i) => {
    cb.disabled = false;
    cb.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); ctx.onTask(i); });
  });
  return el;
}

// '#go=doc~chave~y' -> { docId, key, y }
export function parseGo(href) {
  const m = /^#go=([\w-]+)~([\w-]*)~(\d+)/.exec(href || '');
  return m ? { docId: m[1], key: m[2], y: +m[3] } : null;
}
