// Abre o app neste computador e troca os arquivos quando sai uma versão nova. Só atende este PC (127.0.0.1).
// Os seus dados ficam no navegador, no endereço http://localhost:PORTA, e não passam por aqui.
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { readFile, writeFile, mkdir, rename, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join, normalize, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const AQUI = dirname(fileURLToPath(import.meta.url));
const { nome, porta, site } = JSON.parse(await readFile(join(AQUI, 'app.json'), 'utf8'));
const APP = join(AQUI, 'app'), NOVA = join(AQUI, 'app-nova'), ANTES = join(AQUI, 'app-antes');
const TIPO = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf' };

// a troca parou no meio da última vez: volta a versão anterior
if (!existsSync(APP) && existsSync(ANTES)) await rename(ANTES, APP);

let trocando = false;
async function atualiza() {
  if (trocando) throw new Error('A atualização já está em andamento.');
  trocando = true;
  try {
    const r = await fetch(site + 'versao.json?' + Date.now()).catch(() => null);
    if (!r?.ok) throw new Error('Não consegui baixar a versão nova. Confira a internet.');
    const { versao, arquivos } = await r.json();
    await rm(NOVA, { recursive: true, force: true });
    for (const [p, [tam, sha]] of Object.entries(arquivos)) {
      if (!/^[\w][\w.@-]*(\/[\w][\w.@-]*)*$/.test(p)) throw new Error('A lista de arquivos veio com um nome estranho. Nada foi trocado.');
      const x = await fetch(site + p + '?' + versao).catch(() => null);
      if (!x?.ok) throw new Error('Não consegui baixar ' + p + '. Nada foi trocado.');
      const b = Buffer.from(await x.arrayBuffer());
      if (b.length !== tam || createHash('sha256').update(b).digest('hex') !== sha) throw new Error('O arquivo ' + p + ' chegou diferente do esperado. Nada foi trocado. Tente de novo em alguns minutos.');
      await mkdir(dirname(join(NOVA, p)), { recursive: true });
      await writeFile(join(NOVA, p), b);
    }
    if (!existsSync(join(NOVA, 'index.html'))) throw new Error('A versão nova veio incompleta. Nada foi trocado.');
    await rm(ANTES, { recursive: true, force: true });
    await rename(APP, ANTES);
    try { await rename(NOVA, APP); } catch (e) { await rename(ANTES, APP); throw e; }
    console.log('Atualizado para a versão ' + versao + '.');
  } finally { trocando = false; }
}

createServer(async (q, r) => {
  const fala = (c, o) => { r.writeHead(c, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); r.end(JSON.stringify(o)); };
  try {
    // só pelo endereço certo: outra página não consegue se passar por ele
    if (!['localhost:' + porta, '127.0.0.1:' + porta].includes(q.headers.host)) return fala(403, { erro: 'Endereço errado.' });
    const caminho = decodeURIComponent(new URL(q.url, 'http://x').pathname);
    if (caminho === '/atualiza') {
      if (q.method !== 'POST' || q.headers['x-estudo'] !== '1') return fala(403, { erro: 'Pedido recusado.' });
      try { await atualiza(); return fala(200, { ok: true }); } catch (e) { return fala(500, { erro: e.message }); }
    }
    if (q.method !== 'GET' && q.method !== 'HEAD') return fala(405, { erro: 'Pedido recusado.' });
    const f = normalize(join(APP, caminho === '/' ? 'index.html' : caminho));
    if (!f.startsWith(APP + sep)) return fala(403, { erro: 'Pedido recusado.' });
    const b = await readFile(f).catch(() => null);
    if (!b) return fala(404, { erro: 'Não existe.' });
    r.writeHead(200, { 'Content-Type': TIPO[extname(f)] || 'application/octet-stream', 'Content-Length': b.length, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' });
    r.end(q.method === 'HEAD' ? undefined : b);
  } catch (e) { fala(400, { erro: 'Pedido inválido.' }); }
}).on('error', (e) => {
  console.log(e.code === 'EADDRINUSE' ? `O ${nome} já está aberto em outra janela. Use http://localhost:${porta}` : e.message);
  process.exitCode = 1;
}).listen(porta, '127.0.0.1', () => console.log(`${nome} aberto. Endereço: http://localhost:${porta}\nPara fechar o programa, feche esta janela.`));
