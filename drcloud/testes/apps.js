// O Glaux e o Paperleaf usando o Dr Cloud no computador, clicando nos botões: ligar, sincronizar dois navegadores, pôr vídeo na nota.
// Uso: node testes/apps.js SAIDA (a mesma pasta do pc/gera.sh). SO=glaux ou SO=paperleaf roda só um; os dois podem rodar ao mesmo tempo.
const { chromium } = require('playwright'), { spawn } = require('child_process'), fs = require('fs'), path = require('path');
const SAIDA = path.resolve(process.argv[2]), RAIZ = path.resolve(__dirname, '../..'), D = path.join(SAIDA, 'apps' + (process.env.SO || '')), FOTOS = path.join(SAIDA, 'fotos-apps' + (process.env.SO || ''));
const jars = p => fs.readdirSync(path.join(SAIDA, p)).map(f => path.join(SAIDA, p, f)), CP = [path.join(SAIDA, 'classes'), path.join(SAIDA, 'testes'), ...jars('libs'), ...jars('testlibs')].join(path.delimiter);
const env = { ...process.env }; delete env.JAVA_TOOL_OPTIONS; delete env._JAVA_OPTIONS;
for (const p of [D, FOTOS]) { fs.rmSync(p, { recursive: true, force: true }); fs.mkdirSync(p, { recursive: true }); }
const SO = process.env.SO || '', B = SO === 'glaux' ? 8860 : 8850, PONTE = B + 1, DONO = 'https://tiagomouraufv-rgb.github.io', ORIGEM = DONO + '/ibis', procs = [], dorme = ms => new Promise(r => setTimeout(r, ms));
const TIPOS = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', wasm: 'application/wasm', webmanifest: 'application/json', webp: 'image/webp', png: 'image/png' };
// o endereço de verdade dos apps, servido desta pasta: assim valem as mesmas regras do Chrome para falar com o Dr Cloud
const site = r => { let f = path.join(RAIZ, decodeURIComponent(new URL(r.request().url()).pathname).replace(/^\/ibis/, '')); if (f.endsWith(path.sep)) f += 'index.html'; return fs.existsSync(f) ? r.fulfill({ body: fs.readFileSync(f), contentType: TIPOS[path.extname(f).slice(1)] || 'application/octet-stream' }) : r.fulfill({ status: 404, body: '' }); };
let falhas = 0; const ok = (c, t) => { if (!c) { falhas++; console.log('FALHOU:', t); } }, t0 = Date.now(), marca = t => console.log(((Date.now() - t0) / 1000).toFixed(1), t), pg = {};
const AULA = path.join(__dirname, 'aula.webm'), M = 'exemplo-de-mestra', P = 'exemplo-par';
(async () => {
  const servidor = await new Promise(r => { const p = spawn('java', ['-cp', CP, 'com.tiago.drcloud.nucleo.ServidorDeTeste', path.join(D, 'Fold 4'), 'Fold 4', String(B + 2), String(B + 9), path.resolve(__dirname, '../web')], { env }); procs.push(p); p.stdout.on('data', d => r(String(d).trim())); p.stderr.on('data', d => console.log('ERR', String(d).slice(0, 400))); });
  const pasta = path.join(D, 'PC'); { const p = spawn('java', ['-cp', CP, '-Ddrcloud.semJanela=1', '-Ddrcloud.farol=' + (B + 9), '-Ddrcloud.ponte=' + PONTE, '-Ddrcloud.pasta=' + pasta, 'com.tiago.drcloud.pc.Principal'], { env }); procs.push(p); p.stderr.on('data', d => console.log('PC', String(d).slice(0, 400))); }
  let url; for (let i = 0; i < 100 && !url; i++) { try { url = fs.readFileSync(path.join(pasta, 'aberto.txt'), 'utf8'); } catch (e) { await dorme(200); } }
  const nav = await chromium.launch();
  // cada navegador novo é um aparelho: tem os próprios dados
  const abre = async (nome, u, w, h) => { const c = await nav.newContext({ viewport: { width: w, height: h }, serviceWorkers: 'block' }); await c.route(DONO + '/**', site); await c.grantPermissions(['local-network-access'], { origin: DONO }); await c.addInitScript(p => { if (location.hostname !== '127.0.0.1') localStorage.setItem('drcloud-porta', p); window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('Glaux-Paperleaf', { create: true }); }, String(PONTE)); const x = pg[nome] = await c.newPage(); x.setDefaultTimeout(12000); x.on('pageerror', e => { falhas++; console.log('ERRO JS', nome, e.message); }); x.on('console', m => { if (m.type() === 'error' && !/Failed to load|net::|ERR_/.test(m.text())) console.log('CONSOLE', nome, m.text().slice(0, 300)); }); await x.goto(u); return x; };
  let n = 0; const foto = async (x, t) => { await x.waitForTimeout(200); const l = await x.evaluate(() => document.documentElement.scrollWidth - innerWidth); ok(l <= 0, t + ' passa da largura ' + l); await x.screenshot({ path: `${FOTOS}/${String(++n).padStart(2, '0')}-${t}.png` }); };
  const bt = (x, t) => x.locator('button', { hasText: t }).last().click(), dl = x => x.locator('.dialogo');
  const DR = await abre('drcloud', url, 1200, 800), S = await abre('servidor', servidor, 390, 800);
  // a nuvem, um servidor e uma aula
  await bt(DR, 'Criar uma nuvem nova'); for (const [k, v] of [['mestra', M], ['mestra2', M], ['pareamento', P], ['pareamento2', P]]) await DR.fill(`[name=${k}]`, v); await dl(DR).locator('.pri').click(); await DR.waitForSelector('.codigo.longo'); await DR.check('[name=ok]'); await dl(DR).locator('.pri').click();
  await bt(S, 'Mostrar código'); await S.waitForSelector('.codigo'); await bt(DR, 'Adicionar servidor'); await DR.fill('[name=c]', await S.textContent('.codigo')); await dl(DR).locator('.pri').click(); await DR.waitForSelector('.cartao:has-text("Fold 4")');
  await bt(DR, 'Arquivos'); fs.writeFileSync(D + '/lista.txt', 'x'); const [fc] = await Promise.all([DR.waitForEvent('filechooser'), bt(DR, 'Enviar arquivos')]); await fc.setFiles([AULA, D + '/lista.txt']); await DR.waitForFunction(() => document.querySelectorAll('.item').length === 2); marca('nuvem pronta');
  const permite = async (x, sel) => { await x.waitForFunction(s => /confira o código \S+/.test(document.querySelector(s)?.innerText || ''), sel); const c = (await x.locator(sel).first().innerText()).match(/confira o código (\S+)/)[1]; await DR.waitForSelector('.dialogo'); const t = await dl(DR).innerText(); ok(t.includes(c), 'o código aparece igual no Dr Cloud: ' + c + ' / ' + t); await foto(DR, 'pedido'); await dl(DR).locator('.pri').click(); };

  // Glaux em dois aparelhos
  const ajustes = async x => { await bt(x, 'Configurações'); await x.locator('.modal button', { hasText: 'Sincronização' }).first().click(); await x.waitForSelector('.caminhos'); };
  const liga = async (x, t) => { await ajustes(x); await foto(x, t + '-drive'); await x.locator('.caminhos button', { hasText: 'Dr Cloud' }).click(); await foto(x, t + '-drcloud'); await x.locator('.modal button', { hasText: 'Usar o Dr Cloud' }).click(); await permite(x, '.modal-body'); await x.waitForFunction(() => /Pronto: \d/.test(document.querySelector('.modal-body').innerText), null, { timeout: 40000 }); await foto(x, t + '-ligado'); };
  const G = await abre('glaux', ORIGEM + '/index.html', 1280, 820); globalThis.G = G;
  if (SO !== 'paperleaf') {
    await liga(G, 'glaux'); ok(/Dr Cloud \(em uso\)/.test(await G.innerText('.caminhos')), 'mostra em uso'); marca('Glaux ligado');
    // trocar para outro caminho pergunta antes, e cancelar não muda nada
    await G.locator('.caminhos button', { hasText: 'Google Drive' }).click(); await G.locator('.modal button', { hasText: /Conectar|Entrar|Ativar|Ligar/ }).last().click(); await G.waitForSelector('text=Trocar para Google Drive?'); await foto(G, 'glaux-trocar'); await bt(G, 'Cancelar'); ok(/Dr Cloud \(em uso\)/.test(await G.innerText('.caminhos')), 'cancelar mantém');
    await G.keyboard.press('Escape'); await G.locator('.modal-head button').last().click().catch(() => {});
    // nota com vídeo do Dr Cloud
    await G.locator('button', { hasText: 'Curso' }).first().click(); await G.locator('button', { hasText: 'Novo texto' }).first().click(); await bt(G, 'Criar'); await G.waitForSelector('[title^="Anexar vídeo"], [aria-label^="Anexar vídeo"]'); marca('nota'); await foto(G, 'glaux-nota');
    if (process.env.PARA === 'nota') throw new Error('parada pedida');
    await G.locator('[aria-label^="Anexar vídeo"], [title^="Anexar vídeo"]').first().click(); await foto(G, 'glaux-anexar'); await bt(G, 'Inserir do Dr Cloud'); await G.waitForSelector('.dcitem:has-text("aula.webm")'); await foto(G, 'glaux-escolher'); await G.click('.dcitem:has-text("aula.webm")');
    await G.waitForSelector('text=Reconhecido: Dr Cloud'); await bt(G, 'Pôr na nota'); await G.waitForSelector('.dcbox .ytthumb'); await foto(G, 'glaux-cartao'); await G.click('.dcbox .ytthumb');
    await G.waitForFunction(() => { const v = document.querySelector('.dcbox video'); return v && v.readyState >= 2 && v.currentTime > 0.3; }); ok(await G.evaluate(() => new Promise(r => { const v = document.querySelector('.dcbox video'); v.pause(); v.onseeked = () => r(Math.abs(v.currentTime - v.duration / 2) < 0.5); v.currentTime = v.duration / 2; })), 'pular no vídeo'); await foto(G, 'glaux-video'); marca('vídeo toca na nota');
    // arquivo que não toca entra só como link
    await G.locator('[aria-label^="Anexar vídeo"], [title^="Anexar vídeo"]').first().click(); await bt(G, 'Inserir do Dr Cloud'); await G.click('.dcitem:has-text("lista.txt")'); await G.waitForSelector('text=lista'); await G.waitForTimeout(600);
    // o outro aparelho recebe a nota, em tamanho de celular
    await G.evaluate(async () => { const s = await import('./js/pasta.js'); await s.sincronizarPasta(); });
    const G2 = await abre('glaux2', ORIGEM + '/index.html', 390, 800); await liga(G2, 'glaux-celular'); await G2.locator('.modal-head button').last().click(); await G2.locator('button', { hasText: 'Curso' }).first().click(); ok(/Texto \d/.test(await G2.innerText('.lbody')), 'a nota chegou ao outro aparelho'); await foto(G2, 'glaux-celular-curso');
    // no celular os botões mostram só o ícone: o nome tem de existir para o leitor de tela
    await G2.getByRole('button', { name: 'Anexar vídeo', exact: true }).click(); await bt(G2, 'Inserir do Dr Cloud'); await G2.click('.dcitem:has-text("aula.webm")'); await bt(G2, /^Guardar$/); await G2.getByRole('button', { name: 'Assistir ao vídeo aqui' }).click();
    await G2.waitForFunction(() => { const v = document.querySelector('.dcbox video'); return v && v.currentTime > 0.3; }); await foto(G2, 'glaux-celular-video'); await G2.locator('[title="Voltar"]').first().click(); await G2.waitForSelector('.menubtn');
    await G2.locator('[title="Menu"], [aria-label="Menu"], .menubtn').first().click(); await G2.waitForTimeout(400); await ajustes(G2); await G2.locator('.caminhos button', { hasText: 'Syncthing' }).click(); await G2.locator('.modal button', { hasText: 'Escolher a pasta' }).click(); await bt(G2, /^Trocar$/); await G2.waitForSelector('.caminhos :text("Syncthing (em uso)")'); ok(!/Dr Cloud \(em uso\)/.test(await G2.innerText('.caminhos')), 'glaux: trocou'); await foto(G2, 'glaux-celular-trocou');
    marca('Glaux no 2º aparelho');
  }
  // Paperleaf
  if (SO !== 'glaux') {
    const ligaP = async (x, t) => { await x.click('#caminhos button:has-text("Dr Cloud")'); await foto(x, t + '-drcloud'); await x.click('#pasta button:has-text("Usar o Dr Cloud")'); await permite(x, '#pastam'); await x.waitForFunction(() => /Dr Cloud em dia/.test(document.querySelector('#sync').innerText + document.querySelector('#sync').title), null, { timeout: 40000 }); await foto(x, t + '-ligado'); };
    const L = await abre('paperleaf', ORIGEM + '/paperleaf/index.html#config', 1280, 820); await L.waitForSelector('#caminhos'); await foto(L, 'paperleaf-drive'); await ligaP(L, 'paperleaf');
    ok(/Dr Cloud \(em uso\)/.test(await L.innerText('#caminhos')), 'paperleaf em uso'); marca('Paperleaf ligado');
    await L.click('#caminhos button:has-text("Syncthing")'); await foto(L, 'paperleaf-syncthing'); await L.click('#pasta button.pri'); await L.waitForSelector('text=Trocar para Syncthing?'); await foto(L, 'paperleaf-trocar'); await L.keyboard.press('Escape'); ok(/Dr Cloud \(em uso\)/.test(await L.innerText('#caminhos')), 'paperleaf: desistir mantém');
    await L.click('#pasta button.pri'); await L.locator('dialog button, .dlg button', { hasText: /^Trocar$/ }).click(); await L.waitForSelector('#caminhos :text("Syncthing (em uso)")'); ok(!/Dr Cloud \(em uso\)/.test(await L.innerText('#caminhos')), 'paperleaf: trocou'); await foto(L, 'paperleaf-trocou');
    const L2 = await abre('paperleaf2', ORIGEM + '/paperleaf/index.html#config', 390, 800); await L2.waitForSelector('#caminhos'); await ligaP(L2, 'paperleaf-celular'); marca('Paperleaf no 2º aparelho');
  }
  await bt(DR, 'Ajustes'); await DR.waitForSelector('text=Apps ligados à nuvem'); await foto(DR, 'apps-ligados');
  await nav.close(); console.log('falhas', falhas);
})().catch(async e => { falhas++; console.log('PAROU', e.message.slice(0, 600)); for (const [k, x] of Object.entries(pg)) await x.screenshot({ path: `${FOTOS}/erro-${k}.png` }).catch(() => {}); }).finally(() => { procs.forEach(p => p.kill()); process.exit(falhas ? 1 : 0); });
