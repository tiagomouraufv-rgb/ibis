// Guarda tudo no próprio aparelho (IndexedDB). Nada sai daqui sem você ligar o Google Drive ou baixar uma cópia.
let dbp = null;
function open() {
  return dbp || (dbp = new Promise((res, rej) => {
    const r = indexedDB.open('paperleaf', 1);
    r.onupgradeneeded = () => {
      const d = r.result;
      d.createObjectStore('recs', { keyPath: 'id' });    // artigos, temas, notas, dados, figuras…
      d.createObjectStore('hist', { keyPath: 'id' });    // versões anteriores
      d.createObjectStore('blobs', { keyPath: 'id' });   // imagens e áudios
      d.createObjectStore('cache', { keyPath: 'id' });   // listas do OpenAlex (dá para baixar de novo)
      d.createObjectStore('kv', { keyPath: 'k' });       // configurações só deste aparelho
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }));
}
const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
async function write(stores, fn) {
  const d = await open();
  return new Promise((res, rej) => {
    const t = d.transaction(stores, 'readwrite');
    t.oncomplete = () => res(); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error || new Error('gravação interrompida'));
    fn(t);
  });
}
export const db = {
  async get(s, k) { return req((await open()).transaction(s).objectStore(s).get(k)); },
  async all(s) { return req((await open()).transaction(s).objectStore(s).getAll()); },
  async keys(s) { return req((await open()).transaction(s).objectStore(s).getAllKeys()); },
  put: (s, v) => write([s], t => t.objectStore(s).put(v)),
  del: (s, k) => write([s], t => t.objectStore(s).delete(k)),
  // várias gravações de uma vez: ou entram todas, ou nenhuma
  batch: ops => ops.length ? write([...new Set(ops.map(o => o[0]))], t => { for (const [s, v, del] of ops) del ? t.objectStore(s).delete(v) : t.objectStore(s).put(v); }) : Promise.resolve(),
  async kv(k, d) { const r = await this.get('kv', k); return r ? r.v : d; },
  setKv(k, v) { return this.put('kv', { k, v }); },
};
