// Guarda os arquivos do app para funcionar sem internet. Seus dados ficam no IndexedDB, não aqui.
const CACHE = 'leitor-v2.4.0';
const FILES = [
  './', 'index.html', 'app.css', 'manifest.webmanifest',
  'js/app.js', 'js/db.js', 'js/util.js', 'js/store.js', 'js/pdfdoc.js', 'js/viewer.js', 'js/reader.js', 'js/library.js', 'js/temas.js', 'js/temapits.js',
  'js/digestui.js', 'js/dialogs.js', 'js/export.js', 'js/obsidian.js', 'js/ai.js', 'js/prompts.js', 'js/audio.js', 'js/tts.js', 'js/digest-core.js', 'js/platform.js', 'js/textsel.js', 'js/lookup.js', 'js/md.js', 'js/notebook.js', 'js/sync.js', 'js/pasta.js', 'js/pastafs.js', 'js/drcloud.js', 'js/textdoc.js', 'js/mdedit.js', 'js/embeds.js', 'js/mathpal.js', 'js/refs.js', 'js/form.js', 'js/windows.js', 'js/dnd.js', 'js/eink.js', 'js/callouts.js', 'js/columns.js', 'js/inkpad.js', 'js/share.js', 'js/webmfix.js', 'js/eraser.js', 'js/picker.js', 'js/shapes.js', 'js/calc.js', 'js/adobe.js', 'js/nkdb.js', 'js/myshapes.js', 'js/aipanel.js', 'js/calcmat.js', 'js/elements.js', 'js/remarkable.js', 'js/rmreturn.js', 'js/rmsync.js', 'js/rmv6.js', 'js/rmnb.js', 'js/htmllib.js', 'js/htmlshim.js', 'js/update.js', 'js/mdimport.js', 'js/djvudoc.js', 'js/djvuworker.js', 'js/djvumeta.js', 'js/paperleaf.js', 'js/plindex.js','js/ligapl.js', 'js/figcut.js', 'js/folha.js', 'js/partes.js', 'js/inicio.js', 'js/video.js',
  'vendor/pdf.min.mjs', 'vendor/codemirror.js', 'vendor/marked.esm.js', 'vendor/purify.es.mjs', 'vendor/katex/katex.mjs', 'vendor/katexhtml/katex.css', 'vendor/katexhtml/katex.min.js', 'vendor/katexhtml/auto-render.min.js', 'vendor/katex/katex.min.css', 'vendor/pdf.worker.min.mjs', 'vendor/pdf-lib.esm.min.js', 'vendor/fflate.js', 'vendor/djvu-rs/djvu_rs.js', 'vendor/djvu-rs/scalar/djvu_rs.js', 'vendor/djvu-rs/scalar/djvu_rs_bg.wasm', 'vendor/djvu-rs/simd128/djvu_rs.js', 'vendor/djvu-rs/simd128/djvu_rs_bg.wasm',
  'vendor/pdfjs/standard_fonts/FoxitDingbats.pfb', 'vendor/pdfjs/standard_fonts/FoxitFixed.pfb', 'vendor/pdfjs/standard_fonts/FoxitFixedBold.pfb', 'vendor/pdfjs/standard_fonts/FoxitFixedBoldItalic.pfb', 'vendor/pdfjs/standard_fonts/FoxitFixedItalic.pfb', 'vendor/pdfjs/standard_fonts/FoxitSerif.pfb', 'vendor/pdfjs/standard_fonts/FoxitSerifBold.pfb', 'vendor/pdfjs/standard_fonts/FoxitSerifBoldItalic.pfb', 'vendor/pdfjs/standard_fonts/FoxitSerifItalic.pfb', 'vendor/pdfjs/standard_fonts/FoxitSymbol.pfb', 'vendor/pdfjs/standard_fonts/LiberationSans-Bold.ttf', 'vendor/pdfjs/standard_fonts/LiberationSans-BoldItalic.ttf', 'vendor/pdfjs/standard_fonts/LiberationSans-Italic.ttf', 'vendor/pdfjs/standard_fonts/LiberationSans-Regular.ttf',
  'icons/glaux/logo-escuro.webp', 'icons/glaux/logo-claro.webp', 'icons/glaux/curso.webp', 'icons/glaux/biblioteca.webp', 'icons/glaux/pessoal.webp', 'icons/glaux/moldura.png', 'icons/glaux/icone-192.png', 'icons/glaux/icone-512.png',
];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  // só os caches do Leitor: o Paperleaf mora no mesmo endereço e tem os dele
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('leitor-') && k !== CACHE && k !== 'leitor-htmllibs').map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;   // IA, Crossref, fontes: direto pela rede
  if (/\/(paperleaf|timarkable|estudo|bancada)\//.test(u.pathname)) return;   // outros apps deste endereço
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request).then(resp => {
    const copy = resp.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); return resp;
  })));
});
