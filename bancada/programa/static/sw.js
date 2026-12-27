// Service worker mínimo: permite instalar a Bancada TeX como aplicativo. Não guarda cache (tudo vem do servidor local).
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", () => {});
