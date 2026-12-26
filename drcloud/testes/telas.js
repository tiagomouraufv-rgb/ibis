// Usa as telas de verdade, clicando nos botões: 2 servidores de teste e 2 programas de PC, em tamanho de PC e de celular.
// Uso: node testes/telas.js SAIDA (a mesma pasta do pc/gera.sh). PROGRAMA="C:/.../Dr Cloud.exe" testa o programa instalado.
const { chromium } = require('playwright'), { spawn } = require('child_process'), fs = require('fs'), path = require('path');
const SAIDA = path.resolve(process.argv[2]), WEB = path.resolve(__dirname, '../web'), D = path.join(SAIDA, 'uso'), FOTOS = path.join(SAIDA, 'fotos');
const jars = p => fs.readdirSync(path.join(SAIDA, p)).map(f => path.join(SAIDA, p, f));
const CP = [path.join(SAIDA, 'classes'), path.join(SAIDA, 'testes'), ...jars('libs'), ...jars('testlibs')].join(path.delimiter);
const env = { ...process.env }; delete env.JAVA_TOOL_OPTIONS; delete env._JAVA_OPTIONS;
for (const p of [D, FOTOS]) { fs.rmSync(p, { recursive: true, force: true }); fs.mkdirSync(p, { recursive: true }); }
const HDS = ['HD-azul', 'HD-cofre'].map(x => path.join(D, x)); HDS.forEach(x => fs.mkdirSync(x));
const procs = [], dorme = ms => new Promise(r => setTimeout(r, ms));
const sobe = a => new Promise(ok => { const p = spawn('java', ['-cp', CP, ...a], { env }); procs.push(p); p.stdout.on('data', d => ok({ url: String(d).trim(), p })); p.stderr.on('data', d => console.log('ERR', String(d).slice(0, 600))); });
/** O programa do PC, com a pasta dele separada; escreve o endereço da tela em aberto.txt. */
const sobePc = async n => {
  const pasta = path.join(D, n), op = ['-Ddrcloud.semJanela=1', '-Ddrcloud.farol=8799', '-Ddrcloud.pasta=' + pasta, '-Ddrcloud.baixados=' + path.join(D, 'baixados-' + n), '-Ddrcloud.abre=' + path.join(D, 'abriu-' + n), '-Ddrcloud.discos=' + HDS.join(path.delimiter)];
  const p = process.env.PROGRAMA ? spawn(process.env.PROGRAMA, [], { env: { ...env, JAVA_TOOL_OPTIONS: op.join(' ') } }) : spawn('java', ['-cp', CP, ...op, 'com.tiago.drcloud.pc.Principal'], { env });
  procs.push(p);
  for (let i = 0; i < 150; i++) { try { return { url: fs.readFileSync(path.join(pasta, 'aberto.txt'), 'utf8'), p }; } catch (e) { await dorme(200); } }
  throw new Error('o programa do PC não abriu');
};
let falhas = 0;
const ok = (c, t) => { if (!c) { falhas++; console.log('FALHOU:', t); } };
const AULA = path.join(__dirname, 'aula.webm'), M = 'exemplo-de-mestra', P = 'exemplo-par';
(async () => {
  const srv = (n, porta) => sobe(['com.tiago.drcloud.nucleo.ServidorDeTeste', path.join(D, n), n, porta, '8799', WEB]);
  const [s1, s2, a, c] = await Promise.all([srv('Fold 4', '8801'), srv('Note 10', '8802'), sobePc('A'), sobePc('B')]);
  const nav = await chromium.launch();
  const abre = async (u, w, h) => { const x = await (await nav.newContext({ viewport: { width: w, height: h }, permissions: ['clipboard-read', 'clipboard-write'] })).newPage(); x.setDefaultTimeout(12000); x.on('pageerror', e => { falhas++; console.log('ERRO JS', e.message); }); x.on('console', m => { if (m.type() === 'error' && !/409|REFUSED/.test(m.text())) { falhas++; console.log('CONSOLE', m.text(), m.location().url.slice(-40)); } }); await x.goto(u); return x; };
  const A = await abre(a.url, 1280, 820), B = await abre(c.url, 390, 800), S1 = await abre(s1.url, 390, 800), S2 = await abre(s2.url, 390, 800);
  globalThis.pg = [A, B]; let n = 0; const foto = async (x, t) => { const larg = await x.evaluate(() => document.documentElement.scrollWidth - innerWidth); ok(larg <= 0, t + ' passa da largura ' + larg); await x.waitForTimeout(150); await x.screenshot({ path: `${FOTOS}/${String(++n).padStart(2, '0')}-${t}.png` }); };
  const bt = (x, t) => x.locator('button', { hasText: t }).last().click();
  const campo = (x, k, v) => x.fill(`[name=${k}]`, v);
  const Dl = x => x.locator('.dialogo');
  const marca = t => console.log(((Date.now() - t0) / 1000).toFixed(1), t); const t0 = Date.now();
  // criar
  await foto(B, 'entrada');
  await bt(A, 'Criar uma nuvem nova');
  await campo(A, 'mestra', M); await campo(A, 'mestra2', M + 'x'); await campo(A, 'pareamento', P); await campo(A, 'pareamento2', P);
  await Dl(A).locator('.pri').click(); await A.waitForSelector('.dialogo .erro:not([hidden])'); await foto(A, 'criar-erro');
  await campo(A, 'mestra2', M); await Dl(A).locator('.pri').click();
  await A.waitForSelector('.codigo.longo'); await foto(A, 'recuperacao'); const rec = await A.textContent('.codigo.longo');
  await A.keyboard.press('Escape'); ok(await A.isVisible('.codigo.longo'), 'Esc não pode esconder a chave de recuperação');
  await Dl(A).locator('.pri').click(); await A.waitForSelector('.dialogo .erro:not([hidden])'); await A.check('[name=ok]'); await Dl(A).locator('.pri').click();
  marca('criou');
  // servidores
  for (const [s, nome] of [[S1, 'Fold 4'], [S2, 'Note 10']]) {
    await foto(s, 'servidor-novo'); await bt(s, 'Mostrar código'); await s.waitForSelector('.codigo'); if (nome === 'Fold 4') await foto(s, 'servidor-codigo');
    await bt(A, 'Adicionar servidor'); await campo(A, 'c', await s.textContent('.codigo')); await Dl(A).locator('.pri').click();
    await A.waitForSelector(`.cartao:has-text("${nome}")`); await s.waitForSelector('text=Servidor ligado');
    marca('servidor ' + nome);
  }
  await foto(A, 'aparelhos');
  // endereço da rede privada digitado à mão
  await A.locator('.cartao', { hasText: 'Fold 4' }).locator('button', { hasText: 'Opções' }).click(); await bt(A, 'Digitar o endereço'); await campo(A, 'ip', '8.8.8.8'); await Dl(A).locator('.pri').click();
  await A.waitForSelector('text=não é um endereço da sua rede'); await foto(A, 'endereco'); await Dl(A).locator('[data-d=nao]').click();
  // adicionar aparelho
  await bt(A, 'Adicionar aparelho'); await A.waitForSelector('.qr'); await foto(A, 'convite'); const cod = await A.textContent('.dialogo .codigo');
  await bt(B, 'Entrar na minha nuvem'); await campo(B, 'c', cod.toLowerCase()); await Dl(B).locator('.pri').click();
  await B.waitForSelector('[name=s]'); await campo(B, 's', 'errada'); await Dl(B).locator('.pri').click(); await B.waitForSelector('.dialogo .erro:not([hidden])'); { const t = await B.textContent('.dialogo .erro'); ok(/Restam 4/.test(t), 'senha errada: ' + t); } await foto(B, 'senha-errada');
  await campo(B, 's', P); await Dl(B).locator('.pri').click(); await B.waitForSelector('nav');
  marca('entrou'); await A.waitForSelector('.dialogo', { state: 'detached' }); await A.waitForSelector('text=Não fui eu, desligar'); await foto(A, 'alerta');
  await bt(A, /^Fui eu/); await A.waitForSelector('text=Não fui eu, desligar', { state: 'detached' });
  await S1.waitForSelector('text=Quem usa esta nuvem'); await foto(S1, 'servidor-ligado');
  // arquivos
  await bt(A, 'Arquivos'); await bt(A, 'Nova pasta'); await campo(A, 'nome', 'Curso'); await Dl(A).locator('.pri').click(); await A.waitForSelector('.item'); await A.click('.item');
  await A.waitForSelector('text=Opções da pasta');
  fs.writeFileSync(D + '/nota.txt', 'E = mc² e ∮ E·dA = Q/ε₀\n'); fs.writeFileSync(D + '/pagina.html', '<script>parent.document.title="invadiu"</script>oi');
  const [fc] = await Promise.all([A.waitForEvent('filechooser'), bt(A, 'Enviar arquivos')]); await fc.setFiles([AULA, D + '/nota.txt', D + '/pagina.html', FOTOS + '/01-entrada.png']);
  await A.waitForSelector('.tarefa'); await A.waitForFunction(() => document.querySelectorAll('.item').length === 4); await foto(A, 'pasta');
  marca('enviou');
  // tablet vê e toca o vídeo, pulando
  await B.waitForSelector('.item:has-text("Curso")', { timeout: 30000 }); await B.click('.item'); await B.click('.item:has-text("aula.webm")'); await B.waitForSelector('video');
  await B.waitForFunction(() => document.querySelector('video').readyState >= 1);
  await B.evaluate(async () => { const v = document.querySelector('video'); v.muted = true; v.currentTime = 45; await new Promise(r => { v.onseeked = r; }); await v.play(); });
  await B.waitForFunction(() => document.querySelector('video').currentTime > 46); ok(true); await foto(B, 'video');
  await B.waitForTimeout(3500); ok(await B.evaluate(() => document.querySelector('video').currentTime > 48), 'o vídeo não pode recomeçar quando a tela se atualiza');
  await bt(B, 'Copiar link deste ponto'); await B.waitForFunction(() => /^Link copiado/.test(document.getElementById('recado').textContent)); const link = await B.evaluate(() => navigator.clipboard.readText()); ok(/^drcloud:a\?[0-9a-f]{32}&t=(4[6-9]|5\d)$/.test(link), 'link ' + link);
  marca('video');
  await bt(B, 'Deixar disponível'); await B.waitForSelector('text=Tirar deste aparelho', { timeout: 15000 });
  await bt(B, /^Baixar$/); await B.waitForSelector('text=Salvo em'); ok(fs.readFileSync(D + '/baixados-B/aula.webm').equals(fs.readFileSync(AULA)), 'baixado igual'); await foto(B, 'baixado');
  // abrir link no outro
  await bt(A, 'Meus arquivos'); await bt(A, 'Abrir link'); await campo(A, 'l', link); await Dl(A).locator('.pri').click(); await A.waitForFunction(() => { const v = document.querySelector('video'); return v && v.currentTime > 44; }); await foto(A, 'link-aberto');
  await bt(A, 'Voltar'); await A.click('.item:has-text("Curso")');
  await A.click('.item:has-text("nota.txt")'); await A.waitForSelector('text=∮ E·dA'); await bt(A, 'Mudar o nome'); await campo(A, 'nome', 'Gauss.txt'); await Dl(A).locator('.pri').click(); await A.waitForSelector('h1:has-text("Gauss.txt")');
  await bt(A, 'Mudar de pasta'); await A.selectOption('[name=p]', ''); await Dl(A).locator('.pri').click(); await A.waitForSelector('.dialogo', { state: 'detached' }); await bt(A, 'Voltar');
  await A.click('.item:has-text("pagina.html")'); await A.waitForSelector('text=invadiu'); ok(await A.title() === 'Dr Cloud', 'html não executa'); await bt(A, 'Mandar para a lixeira');
  await A.waitForFunction(() => document.querySelectorAll('.item').length === 2);
  await A.click('.item:has-text("entrada.png")'); await A.waitForFunction(() => { const i = document.querySelector('.visor img'); return i && i.naturalWidth === 390; }); await bt(A, 'Voltar');
  await A.fill('#busca', 'gau'); await A.waitForFunction(() => document.querySelectorAll('.item').length === 1); await A.fill('#busca', ''); await A.waitForTimeout(400);
  await A.locator('.trilha button').first().click(); await A.waitForSelector('.item:has-text("Gauss")');
  await bt(A, 'Lixeira'); await A.waitForSelector('text=Toque para recuperar'); await foto(A, 'lixeira'); await bt(A, 'Apagar tudo de vez'); await Dl(A).locator('.risco').click(); await A.waitForSelector('text=A lixeira está vazia');
  marca('arquivos');
  // editar em outro programa: a versão nova sobe sozinha
  await bt(A, 'Meus arquivos'); await A.click('.item:has-text("Gauss")'); await bt(A, /^Editar$/); await A.waitForSelector('text=em edição');
  const aberto = fs.readFileSync(D + '/abriu-A', 'utf8'); ok(/Gauss\.txt$/.test(aberto), 'abriu ' + aberto); fs.writeFileSync(aberto, 'Fluxo = Q/ε₀, corrigido\n');
  await A.waitForSelector('text=Salvo na nuvem às'); await A.waitForSelector('text=Versões anteriores'); await foto(A, 'edicao');
  await bt(A, 'Terminei'); await A.waitForSelector('text=em edição', { state: 'detached' }); ok(!fs.existsSync(aberto), 'a cópia aberta some');
  await bt(B, 'Arquivos'); await B.waitForSelector('.item:has-text("Gauss")', { timeout: 30000 }); await B.click('.item:has-text("Gauss")'); await B.waitForSelector('text=corrigido', { timeout: 30000 }); await foto(B, 'versoes'); await bt(B, 'Voltar');
  await bt(A, 'Apagar versões anteriores'); await Dl(A).locator('.risco').click(); await A.waitForSelector('h2:has-text("Versões anteriores")', { state: 'detached' }); await bt(A, 'Voltar');
  marca('edição');
  // pasta nos dois celulares
  await A.click('.item:has-text("Curso")'); await bt(A, 'Opções da pasta'); await foto(A, 'opcoes-pasta'); await bt(A, 'Guardar nos dois celulares'); await A.waitForSelector('text=Esta pasta fica nos dois');
  await A.click('.item:has-text("aula.webm")'); await A.waitForSelector('text=/Guardado no .* e no /', { timeout: 30000 }); await bt(A, 'Voltar');
  await bt(A, 'Aparelhos'); await A.waitForSelector('text=Os espaços se somam'); await foto(A, 'somar');
  marca('espelho');
  // backup em HD, em pastas comuns
  await bt(A, 'Backup'); await A.waitForSelector('text=Discos ligados sem backup'); await foto(A, 'backup-inicio');
  await bt(A.locator('.cartao', { hasText: 'HD-azul' }), 'Usar para backup'); await campo(A, 'nome', 'HD azul'); await foto(A, 'backup-hd'); await Dl(A).locator('.pri').click();
  await A.waitForSelector('text=arquivos copiados e conferidos'); await A.waitForSelector('text=Tudo o que está na nuvem tem cópia'); await foto(A, 'backup-feito');
  const hd = HDS[0] + '/Backup Dr Cloud/Arquivos'; ok(fs.readFileSync(hd + '/Curso/aula.webm').equals(fs.readFileSync(AULA)), 'cópia no HD'); ok(/corrigido/.test(fs.readFileSync(hd + '/Gauss.txt', 'utf8')), 'texto no HD');
  fs.writeFileSync(hd + '/Gauss.txt', 'mudado no HD\n');
  await bt(A, 'Arquivos'); await A.click('.item:has-text("Curso")'); await A.click('.item:has-text("aula.webm")'); await bt(A, 'Mandar para a lixeira'); await A.waitForSelector('.item:has-text("aula.webm")', { state: 'detached' });
  await bt(A, 'Backup'); await bt(A, 'Restaurar do HD'); await A.waitForSelector('text=Faltam na nuvem (1)'); await A.waitForSelector('text=Diferentes (1)'); await bt(A, /^Ver$/); await A.waitForSelector('.item:has-text("aula.webm")'); await foto(A, 'restaurar');
  await bt(A, 'Diferentes'); await A.waitForSelector('text=Meus arquivos'); await A.click('.grupo .item'); await A.waitForSelector('text=Restaurar 2 arquivos'); await bt(A, 'Restaurar 2 arquivos'); await A.waitForSelector('text=2 arquivos voltaram'); await foto(A, 'restaurado');
  await bt(A, 'Arquivos'); await A.click('.item:has-text("Gauss")'); await A.waitForSelector('text=mudado no HD'); await bt(A, 'Voltar'); await A.click('.item:has-text("Curso")'); await A.waitForSelector('.item:has-text("aula.webm")');
  // e cifrado
  await bt(A, 'Backup'); await A.locator('.cartao', { hasText: 'HD-cofre' }).locator('button').click(); await A.selectOption('[name=m]', 'cifrado'); await Dl(A).locator('.pri').click();
  const cofre = () => A.locator('.cartao', { hasText: 'só abre no Dr Cloud' }); await cofre().locator('text=Último backup').waitFor(); ok(!fs.existsSync(HDS[1] + '/Backup Dr Cloud/Arquivos') && fs.existsSync(HDS[1] + '/Backup Dr Cloud/indice.bin'), 'HD cifrado');
  await cofre().locator('button', { hasText: 'Conferir o HD' }).click(); await A.waitForSelector('text=Todos estão perfeitos'); await foto(A, 'backup-cifrado');
  await bt(B, 'Backup'); await B.waitForSelector('text=HD azul'); await foto(B, 'backup-estreito'); await bt(B, 'Aparelhos'); await foto(B, 'aparelhos-estreito');
  marca('backup');
  // segurança
  await bt(A, 'Segurança'); await A.waitForSelector('table'); await A.waitForTimeout(500); await foto(A, 'seguranca'); ok((await A.textContent('table')).includes('Enviou'), 'registro');
  await bt(A, 'Trocar a senha de pareamento'); await campo(A, 'p', 'par-novo-1'); await campo(A, 'p2', 'par-novo-1'); await Dl(A).locator('.pri').click(); await A.waitForSelector('text=pareamento trocada');
  await bt(B, 'Segurança'); await B.waitForSelector('table'); await B.waitForTimeout(500); await foto(B, 'seguranca'); await bt(B, 'Ajustes'); await foto(B, 'ajustes');
  // servidor cai: continua abrindo o guardado
  // antes, espera o B saber da aula que o A acabou de restaurar do HD: ele só conversa com os servidores de tempos em tempos
  await bt(B, 'Arquivos'); await B.click('.item:has-text("Curso")'); await B.waitForSelector('.item:has-text("aula.webm")', { timeout: 60000 }); marca('B em dia');
  s1.p.kill(); s2.p.kill(); await bt(B, 'Arquivos'); await B.waitForSelector('text=Nenhum servidor ao alcance', { timeout: 40000 }); await foto(B, 'sem-servidor');
  await B.click('.item:has-text("Curso")'); await B.click('.item:has-text("aula.webm")'); await B.waitForFunction(() => document.querySelector('video') && document.querySelector('video').readyState >= 1); marca('sem servidor');
  // proteções da porta local
  const base = new URL(a.url).origin, f = (u, o) => fetch(u, o).then(r => r.status).catch(e => String(e));
  ok(await f(base + '/') === 403, 'sem segredo'); ok(await f(a.url + 'api/estado', { method: 'POST', body: '{}', headers: { Origin: 'https://exemplo.com' } }) === 403, 'outra origem'); ok(fs.readFileSync(path.join(D, 'A', 'cofre.bin')).indexOf('chave') < 0 || process.platform !== 'win32', 'as chaves ficam protegidas pelo Windows');
  ok(await f(a.url + '..%2fidentidade.bin') === 404, 'fora da pasta web');
  await nav.close();
  console.log('falhas', falhas, rec.length);
})().catch(async e => { console.log('PAROU', e.message.slice(0, 400)); falhas++; if (globalThis.pg) { let k = 0; for (const x of globalThis.pg) { await x.screenshot({ path: `${FOTOS}/erro${++k}.png` }); console.log(await x.evaluate(() => JSON.stringify({ arq: S.arq, est: { l: S.est.ligados, s: S.est.sincronizando, t: S.est.tarefas }, rec: document.getElementById('recado').textContent }))); } } }).finally(() => { procs.forEach(p => p.kill()); process.exit(falhas ? 1 : 0); });
