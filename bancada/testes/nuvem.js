// Duas Bancadas (PC e tablet) com um Dr Cloud de verdade, e o botão de atualização.
// Uso: node nuvem.js SAIDA-DO-DRCLOUD   (antes: bash bancada/gera.sh)
const { monta } = require('../../drcloud/testes/base.js'), { spawn, execSync } = require('child_process'), fs = require('fs'), path = require('path'), http = require('http'), crypto = require('crypto');
(async () => {
  const T = await monta(process.argv[2], 'bancada', 8930), { ok, foto, marca, dorme } = T;
  try {
    const AQUI = path.resolve(__dirname, '..'), v = JSON.parse(fs.readFileSync(AQUI + '/versao.json')), abre = d => execSync(`unzip -q ${AQUI}/${v.zip} -d ${d}`);
    // o "site": o mesmo programa com número maior
    const S = T.D + '/site'; fs.mkdirSync(S); abre(S); const py = S + '/bancada-tex/bancada.py'; fs.writeFileSync(py, fs.readFileSync(py, 'utf8').replace(/^VERSAO = .*/m, 'VERSAO = "9.0.0"')); execSync('zip -qr bancada-tex-9.0.0.zip bancada-tex', { cwd: S });
    const zip = fs.readFileSync(S + '/bancada-tex-9.0.0.zip'), sha256 = crypto.createHash('sha256').update(zip).digest('hex'); let estraga = true;
    const web = http.createServer((q, r) => q.url === '/versao.json' ? r.end(JSON.stringify({ versao: '9.0.0', zip: 'bancada-tex-9.0.0.zip', tam: zip.length, sha256 })) : r.end(estraga ? Buffer.concat([zip.subarray(0, -1), Buffer.from('x')]) : zip)).listen(0, '127.0.0.1'); await new Promise(r => web.on('listening', r));
    const liga = async (nome, porta) => {
      const d = `${T.D}/${nome}`; fs.mkdirSync(d); abre(d); const P = { porta, prog: d + '/bancada-tex', dados: d + '/dados', url: `http://localhost:${porta}` };
      P.p = spawn('python3', [P.prog + '/bancada.py', '--sem-navegador'], { env: { ...process.env, BANCADA_PORTA: porta, BANCADA_DIR: P.dados, BANCADA_CONF: d + '/conf', BANCADA_DRCLOUD: `http://127.0.0.1:${T.PONTE}`, BANCADA_SITE: `http://127.0.0.1:${web.address().port}/` }, detached: true }); T.procs.push({ kill: () => { try { process.kill(-P.p.pid); } catch (e) { } } });
      P.p.stderr.on('data', x => /Traceback|Error/.test(x) && console.log(nome, String(x).slice(0, 600)));
      for (let i = 0; i < 60; i++) { if (await fetch(P.url + '/api/info').catch(() => 0)) break; await dorme(200); }
      P.arq = r => path.join(P.dados, r); P.ler = r => { try { return fs.readFileSync(P.arq(r), 'utf8'); } catch (e) { return null; } }; P.por = (r, t) => { fs.mkdirSync(path.dirname(P.arq(r)), { recursive: true }); fs.writeFileSync(P.arq(r), t); };
      P.api = async (u, c, h) => { const r = await fetch(P.url + '/api/' + u, c && { method: 'POST', headers: { 'Content-Type': 'application/json', ...h }, body: JSON.stringify(c) }); return { status: r.status, ...(await r.json()) }; };
      P.sinc = async () => { let r; for (let i = 0; i < 30; i++) { r = await P.api('sync', { acao: 'agora' }); if (!r.ocupado) break; await dorme(300); } return r; };
      return P;
    };
    const PC = await liga('notebook', 8941), TB = await liga('tab', 8942);
    const longo = 'projetos/Física/' + 'Relatório de pinça óptica '.repeat(4).trim() + '/figuras/' + 'medição com acento é ç ã '.repeat(4).trim() + '.txt';
    PC.por('projetos/Física/Vórtices 100%/main.tex', 'primeira'); PC.por('projetos/Física/Vórtices 100%/figuras/f#1 & a.bin', 'y'.repeat(400000)); PC.por(longo, 'nome longo');
    ok((await PC.api('sync')).via === '' && (await PC.sinc()).ok === false, 'começa desligada'); ok((await PC.api('sync', { acao: 'via', via: 'drcloud' })).status >= 400, 'não liga sem permissão');
    ok((await PC.api('sync', { acao: 'desligar' }, { Origin: 'https://outro.site' })).status >= 400, 'outra página não manda');

    const A = await T.abre('pc', PC.url + '/', 1280, 820), B = await T.abre('tablet', TB.url + '/', 800, 1100);
    const pareia = async (x, t) => {
      await x.waitForSelector('#in-versao'); await x.locator('#inicio [data-sync]').click(); ok(await x.locator('input[name=via][value=""]').isChecked(), 'desligada marcada'); await foto(x, t + '-chave');
      await x.locator('input[name=via][value=drcloud]').click(); const c = x.locator('.modal div', { hasText: /^\d{3,}$/ }); await c.waitFor(); await foto(x, t + '-codigo'); await T.permite((await c.textContent()).trim(), t + '-permitir');
      await x.waitForFunction(() => document.querySelector('input[name=via][value=drcloud]')?.checked); await foto(x, t + '-ligado'); await x.locator('.modal button', { hasText: 'Fechar' }).click(); await x.waitForFunction(() => /Sincronizado · Dr Cloud/.test(document.querySelector('#inicio [data-sync] .txt').textContent));
    };
    await pareia(A, 'pc'); marca('PC ligado'); await pareia(B, 'tablet'); await TB.sinc(); marca('tablet ligado');
    for (const r of ['projetos/Física/Vórtices 100%/main.tex', 'projetos/Física/Vórtices 100%/figuras/f#1 & a.bin', longo]) ok(TB.ler(r) === PC.ler(r) && TB.ler(r), 'chegou: ' + r.slice(0, 50));
    let r = await PC.sinc(); ok(r.ok && !r.enviados && !r.recebidos, 'sem mudança não envia nada ' + JSON.stringify(r).slice(0, 300));
    // editar, apagar, conflito
    const M = 'projetos/Física/Vórtices 100%/main.tex'; TB.por(M, 'segunda, no tablet'); await TB.sinc(); await PC.sinc(); ok(PC.ler(M) === 'segunda, no tablet', 'edição chegou ao PC');
    fs.unlinkSync(PC.arq(longo)); await PC.sinc(); await TB.sinc(); ok(TB.ler(longo) === null && fs.readdirSync(TB.dados + '/.lixeira').length === 1, 'apagado, com cópia na lixeira');
    PC.por(M, 'do PC'); TB.por(M, 'do tablet'); await PC.sinc(); r = await TB.sinc(); ok(r.conflitos?.length === 1, 'conflito'); await PC.sinc(); ok(PC.ler(M) === 'do tablet' && PC.ler(r.conflitos[0].copia) === 'do PC', 'as duas versões ficaram nos dois'); marca('edição, exclusão e conflito');
    // desligar em um não mexe no outro; ligar de novo não pede código
    await A.locator('#inicio [data-sync]').click(); await A.locator('input[name=via][value=""]').click(); await A.waitForFunction(() => document.querySelector('input[name=via][value=""]')?.checked && !/Última/.test(document.querySelector('.modal')?.innerText)); ok((await PC.sinc()).ok === false, 'desligou');
    await A.locator('input[name=via][value=drcloud]').click(); await A.waitForFunction(() => /Última|Ainda não/.test(document.querySelector('.modal')?.innerText)); await A.locator('.modal button', { hasText: 'Fechar' }).click(); ok((await PC.sinc()).ok, 'religou sem código');

    // atualização: a estragada é recusada, a boa entra e reabre sozinha
    ok((await PC.api('atualizacao', {}, { Origin: 'https://outro.site' })).status >= 400, 'outra página não atualiza');
    fs.writeFileSync(PC.prog + '/meu.txt', 'meu'); await A.locator('#in-versao').click(); const bt = A.locator('button', { hasText: 'Atualizar agora' }); await bt.click(); await A.waitForSelector('text=Nada foi trocado'); await foto(A, 'pc-atualizacao-recusada'); ok((await PC.api('info')).versao === v.versao, 'a atual continua');
    estraga = false; await bt.click(); await A.waitForFunction(() => /9\.0\.0/.test(document.querySelector('#in-versao')?.textContent)); await foto(A, 'pc-atualizado'); ok(PC.ler(M) === 'do tablet' && fs.existsSync(PC.prog + '/meu.txt') && /0\.8\.0/.test(fs.readFileSync(PC.prog + '/.antes/bancada.py', 'utf8')), 'projetos intactos e versão anterior guardada'); ok((await PC.sinc()).ok, 'sincroniza depois de atualizar'); marca('atualizou');
    // Dr Cloud fechado
    T.procs[1].kill(); await dorme(800); r = await TB.sinc(); ok(!r.ok && /Abra o Dr Cloud/.test(r.erro), 'avisa que está fechado: ' + r.erro); ok(TB.ler(M) === 'do tablet', 'nada mudou');
    web.close();
  } catch (e) { T.falhas++; console.log('ERRO', e.stack.slice(0, 900)); }
  await T.fim();
})();
