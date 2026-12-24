// Guarda os arquivos do app para funcionar sem internet. Seus dados ficam no IndexedDB, não aqui.
const CACHE = 'paperleaf-v1.2.0';
const FILES = [
  './',
  'index.html',
  'app.css',
  'manifest.webmanifest',
  'icons/simbolo.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'fonts/ibm-plex-sans-latin-400-normal.woff2',
  'fonts/ibm-plex-sans-latin-500-normal.woff2',
  'fonts/ibm-plex-sans-latin-600-normal.woff2',
  'fonts/ibm-plex-sans-latin-ext-400-normal.woff2',
  'fonts/source-serif-4-latin-400-italic.woff2',
  'fonts/source-serif-4-latin-400-normal.woff2',
  'fonts/source-serif-4-latin-600-normal.woff2',
  'fonts/source-serif-4-latin-ext-400-normal.woff2',
  'fonts/source-serif-4-latin-ext-600-normal.woff2',
  'js/app.js',
  'js/backup.js',
  'js/config.js',
  'js/db.js',
  'js/dialogs.js',
  'js/drive.js',
  'js/editor.js',
  'js/folha.js',
  'js/inbox.js',
  'js/indice.js',
  'js/md.js',
  'js/oa.js',
  'js/pages.js',
  'js/platform.js',
  'js/simbolos.js',
  'js/store.js',
  'js/update.js',
  'js/util.js',
  'vendor/codemirror.js',
  'vendor/fflate.js',
  'vendor/katex/fonts/KaTeX_AMS-Regular.woff2',
  'vendor/katex/fonts/KaTeX_Caligraphic-Bold.woff2',
  'vendor/katex/fonts/KaTeX_Caligraphic-Regular.woff2',
  'vendor/katex/fonts/KaTeX_Fraktur-Bold.woff2',
  'vendor/katex/fonts/KaTeX_Fraktur-Regular.woff2',
  'vendor/katex/fonts/KaTeX_Main-Bold.woff2',
  'vendor/katex/fonts/KaTeX_Main-BoldItalic.woff2',
  'vendor/katex/fonts/KaTeX_Main-Italic.woff2',
  'vendor/katex/fonts/KaTeX_Main-Regular.woff2',
  'vendor/katex/fonts/KaTeX_Math-BoldItalic.woff2',
  'vendor/katex/fonts/KaTeX_Math-Italic.woff2',
  'vendor/katex/fonts/KaTeX_SansSerif-Bold.woff2',
  'vendor/katex/fonts/KaTeX_SansSerif-Italic.woff2',
  'vendor/katex/fonts/KaTeX_SansSerif-Regular.woff2',
  'vendor/katex/fonts/KaTeX_Script-Regular.woff2',
  'vendor/katex/fonts/KaTeX_Size1-Regular.woff2',
  'vendor/katex/fonts/KaTeX_Size2-Regular.woff2',
  'vendor/katex/fonts/KaTeX_Size3-Regular.woff2',
  'vendor/katex/fonts/KaTeX_Size4-Regular.woff2',
  'vendor/katex/fonts/KaTeX_Typewriter-Regular.woff2',
  'vendor/katex/katex.min.css',
  'vendor/katex/katex.mjs',
  'vendor/marked.esm.js',
  'vendor/purify.es.mjs',
];
const encher = () => caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))));
self.addEventListener('install', e => e.waitUntil(encher().then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('paperleaf-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
// outros apps no mesmo endereço podem limpar o que guardamos: ao abrir, confere e guarda de novo
self.addEventListener('message', e => { if (e.data === 'conferir') e.waitUntil(caches.has(CACHE).then(ok => ok || encher())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || !u.pathname.startsWith(new URL('./', location).pathname)) return;
  e.respondWith(caches.open(CACHE).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
