// O começo comum dos testes no navegador: uma nuvem de verdade (um servidor e o programa do PC) e um navegador para cada aparelho.
const { chromium } = require('playwright'), { spawn } = require('child_process'), fs = require('fs'), path = require('path');
const TIPOS = { html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', webmanifest: 'application/json', json: 'application/json', png: 'image/png', woff2: 'font/woff2' };
const DONO = 'https://tiagomouraufv-rgb.github.io', dorme = ms => new Promise(r => setTimeout(r, ms));
// saida: a pasta do pc/gera.sh; nome: do teste; B: primeira porta; sites: { '/mathTi/': pasta no disco }
exports.monta = async (saida, nome, B, sites = {}) => {
  saida = path.resolve(saida); const D = path.join(saida, nome), FOTOS = path.join(saida, 'fotos-' + nome), PONTE = B + 1, procs = [], t0 = Date.now();
  const jars = p => fs.readdirSync(path.join(saida, p)).map(f => path.join(saida, p, f)), CP = [path.join(saida, 'classes'), path.join(saida, 'testes'), ...jars('libs'), ...jars('testlibs')].join(path.delimiter);
  const env = { ...process.env }; delete env.JAVA_TOOL_OPTIONS; delete env._JAVA_OPTIONS;
  for (const p of [D, FOTOS]) { fs.rmSync(p, { recursive: true, force: true }); fs.mkdirSync(p, { recursive: true }); }
  const T = { D, FOTOS, PONTE, DONO, dorme, falhas: 0, procs };
  T.ok = (c, t) => { if (!c) { T.falhas++; console.log('FALHOU:', t); } };
  T.marca = t => console.log(((Date.now() - t0) / 1000).toFixed(1), t);
  const site = r => { const u = decodeURIComponent(new URL(r.request().url()).pathname); for (const k in sites) if (u.startsWith(k)) { let f = path.join(sites[k], u.slice(k.length)); if (u.endsWith('/')) f = path.join(f, 'index.html'); if (fs.existsSync(f)) return r.fulfill({ body: fs.readFileSync(f), contentType: TIPOS[path.extname(f).slice(1)] || 'application/octet-stream' }); } return r.fulfill({ status: 404, body: '' }); };
  const servidor = await new Promise(r => { const p = spawn('java', ['-cp', CP, 'com.tiago.drcloud.nucleo.ServidorDeTeste', path.join(D, 'Fold 4'), 'Fold 4', String(B + 2), String(B + 9), path.resolve(__dirname, '../web')], { env }); procs.push(p); p.stdout.on('data', d => r(String(d).trim())); p.stderr.on('data', d => console.log('ERR', String(d).slice(0, 400))); });
  const pasta = path.join(D, 'PC'); { const p = spawn('java', ['-cp', CP, '-Ddrcloud.semJanela=1', '-Ddrcloud.farol=' + (B + 9), '-Ddrcloud.ponte=' + PONTE, '-Ddrcloud.pasta=' + pasta, 'com.tiago.drcloud.pc.Principal'], { env }); procs.push(p); p.stderr.on('data', d => console.log('PC', String(d).slice(0, 400))); }
  let url; for (let i = 0; i < 100 && !url; i++) { try { url = fs.readFileSync(path.join(pasta, 'aberto.txt'), 'utf8'); } catch (e) { await dorme(200); } }
  const nav = await chromium.launch(); let n = 0;
  T.abre = async (nome, u, w, h) => { const c = await nav.newContext({ viewport: { width: w, height: h }, serviceWorkers: 'block' }); await c.route(DONO + '/**', site); if (u.startsWith('file:')) await c.grantPermissions(['local-network-access']); else for (const o of [DONO, new URL(u).origin]) await c.grantPermissions(['local-network-access'], { origin: o }); await c.addInitScript(p => { if (location.hostname !== '127.0.0.1') localStorage.setItem('drcloud-porta', p); }, String(PONTE)); const x = await c.newPage(); x.setDefaultTimeout(15000); x.on('pageerror', e => { T.falhas++; console.log('ERRO JS', nome, e.message); }); x.on('dialog', d => { T.dialogo = d.message(); d.accept(); }); await x.goto(u); return x; };
  T.foto = async (x, t) => { await x.waitForTimeout(200); const l = await x.evaluate(() => document.documentElement.scrollWidth - innerWidth); T.ok(l <= 0, t + ' passa da largura ' + l); await x.screenshot({ path: `${FOTOS}/${String(++n).padStart(2, '0')}-${t}.png` }); };
  const bt = (x, t) => x.locator('button', { hasText: t }).last().click(), dl = x => x.locator('.dialogo');
  const DR = T.DR = await T.abre('drcloud', url, 1200, 800), S = await T.abre('servidor', servidor, 390, 800), M = 'exemplo-de-mestra', P = 'exemplo-par';
  await bt(DR, 'Criar uma nuvem nova'); for (const [k, v] of [['mestra', M], ['mestra2', M], ['pareamento', P], ['pareamento2', P]]) await DR.fill(`[name=${k}]`, v); await dl(DR).locator('.pri').click(); await DR.waitForSelector('.codigo.longo'); await DR.check('[name=ok]'); await dl(DR).locator('.pri').click();
  await bt(S, 'Mostrar código'); await S.waitForSelector('.codigo'); await bt(DR, 'Adicionar servidor'); await DR.fill('[name=c]', await S.textContent('.codigo')); await dl(DR).locator('.pri').click(); await DR.waitForSelector('.cartao:has-text("Fold 4")'); T.marca('nuvem pronta');
  // confere que o código é o mesmo nos dois lados e clica em Permitir
  T.permite = async (codigo, t) => { await DR.waitForSelector('.dialogo'); const x = await dl(DR).innerText(); T.ok(x.includes(codigo), 'o código aparece igual no Dr Cloud: ' + codigo + ' / ' + x); if (t) await T.foto(DR, t); await dl(DR).locator('.pri').click(); };
  T.fim = async () => { await nav.close(); for (const p of procs) p.kill(); console.log('falhas', T.falhas); process.exitCode = T.falhas ? 1 : 0; };
  return T;
};
