// Docente Federal e Residência FM no PC (servidor.mjs) e no tablet (site), com um Dr Cloud de verdade.
// Uso: node nuvem.js SAIDA-DO-DRCLOUD PASTA-DOS-ZIPS docente-federal|residencia-fm
const { monta } = require('../../drcloud/testes/base.js'), { spawn, execSync } = require('child_process'), fs = require('fs'), path = require('path'), http = require('http');
const [, , SAIDA, ZIPS, APP] = process.argv, DOC = APP === 'docente-federal', PORTA = DOC ? 4173 : 4174, SITE = path.resolve(__dirname, '..', APP);
(async () => {
  const T = await monta(SAIDA, APP, DOC ? 8890 : 8910, { [`/ibis/estudo/${APP}/`]: SITE }), { ok, foto, marca } = T;
  try {
    const zip = fs.readdirSync(ZIPS).find(f => f.startsWith(APP) && f.endsWith('.zip')); execSync(`unzip -q ${path.resolve(ZIPS, zip)} -d ${T.D}`); const P = path.join(T.D, APP);
    // o "site" da atualização: uma cópia com número maior
    const S2 = path.join(T.D, 'site'); fs.cpSync(SITE, S2, { recursive: true }); const vj = JSON.parse(fs.readFileSync(S2 + '/versao.json')); let estraga = true;
    const web = http.createServer((q, r) => { const u = decodeURIComponent(q.url.split('?')[0]).slice(1); if (u === 'versao.json') return r.end(JSON.stringify({ ...vj, versao: '9.0.0' })); const b = fs.readFileSync(path.join(S2, u)); r.end(estraga && u.endsWith('.css') ? Buffer.concat([b, Buffer.from(' ')]) : b); }).listen(0, '127.0.0.1'); await new Promise(r => web.on('listening', r));
    const cfg = JSON.parse(fs.readFileSync(P + '/app.json')); ok(cfg.site === `${T.DONO}/ibis/estudo/${APP}/` && cfg.porta === PORTA, 'app.json'); fs.writeFileSync(P + '/app.json', JSON.stringify({ ...cfg, site: `http://127.0.0.1:${web.address().port}/` }));
    const srv = spawn(process.execPath, [P + '/servidor.mjs'], { cwd: '/' }); T.procs.push(srv); await new Promise(r => { srv.stdout.once('data', r); srv.stderr.on('data', d => console.log('SRV', String(d).slice(0, 300))); });
    const fora = await fetch(`http://127.0.0.1:${PORTA}/%2e%2e/app.json`).then(r => r.status), semC = await fetch(`http://127.0.0.1:${PORTA}/atualiza`, { method: 'POST' }).then(r => r.status); ok(fora >= 400 && semC === 403, 'o servidor recusa o que não é dele: ' + fora + ' ' + semC);

    const A = await T.abre('pc', `http://localhost:${PORTA}/`, 1280, 820), B = await T.abre('tablet', `${T.DONO}/ibis/estudo/${APP}/`, 800, 1100);
    const vai = (x, t) => x.locator('nav a', { hasText: t }).first().click(), n = (x, t) => x.evaluate(([b, t]) => new Promise(r => { const q = indexedDB.open(b); q.onsuccess = () => { const d = q.result, c = d.transaction(t).objectStore(t).getAll(); c.onsuccess = () => { d.close(); r(c.result.map(o => ({ ...o, blob: o.blob && o.blob.size }))); }; }; }), [APP, t]);
    const status = x => x.locator('.card', { hasText: 'Sincronização pelo Dr Cloud' });
    const liga = async (x, t) => { await vai(x, 'Config'); const cx = status(x).locator('input[type=checkbox]'); ok(!(await cx.isChecked()), 'começa desligado'); await foto(x, t + '-desligado'); const [dl] = await Promise.all([x.waitForEvent('download'), cx.click()]); ok(/antes-da-nuvem/.test(dl.suggestedFilename()), 'backup antes de juntar'); await x.waitForFunction(() => /confira o código \d+/.test(document.body.innerText)); await T.permite((await x.innerText('body')).match(/confira o código (\d+)/)[1], t + '-pedido'); await x.waitForFunction(() => /Última sincronização/.test(document.body.innerText)); await foto(x, t + '-ligado'); };
    const sinc = async x => { await vai(x, 'Config'); await status(x).locator('button', { hasText: 'Sincronizar agora' }).click(); await x.waitForTimeout(150); await x.waitForFunction(() => !/Sincronizando…/.test(document.body.innerText)); const e = status(x).locator('.err'); ok(!(await e.count()), 'sem erro: ' + (await e.allInnerTexts())); };
    const igual = async t => { const l = async x => JSON.stringify((await n(x, t)).sort((a, b) => ((a.id || a.key) < (b.id || b.key) ? -1 : 1)).map(o => Object.fromEntries(Object.entries(o).sort()))); const a = await l(A), b = await l(B); ok(a === b, `${t}: PC e tablet iguais (${a.length} e ${b.length})`); };
    await A.waitForSelector('nav'); await B.waitForSelector('nav'); await A.waitForTimeout(500);
    const temas = (await n(A, 'topics')).length;
    if (DOC) {
      const novo = async (x, tit, corpo) => { await vai(x, 'Biblioteca'); await x.locator('a', { hasText: 'Holografia' }).first().click(); await x.locator('button', { hasText: 'Novo material' }).click(); await x.locator('label.f', { hasText: 'Título' }).locator('input').fill(tit); await x.locator('textarea.mono').fill(corpo); await x.waitForTimeout(700); };
      await novo(A, 'Aula de holografia', 'I = |R + O|^2'); await A.locator('input[type=file]').last().setInputFiles({ name: 'figura.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(300000, 'x') }); await A.waitForTimeout(700); await novo(B, 'Vórtices', 'l = 1');
      await liga(A, 'pc'); marca('PC ligado'); await liga(B, 'tablet'); await sinc(A); marca('tablet ligado');
      ok((await n(A, 'topics')).length === temas && (await n(B, 'topics')).length === temas, 'a árvore de temas não dobrou'); const mb = await n(B, 'materials'), hol = (await n(A, 'topics')).find(t => t.title === 'Holografia').id;
      ok(mb.length === 2 && mb.every(m => m.topicIds[0] === hol), 'os dois materiais, no mesmo tema'); ok((await n(B, 'files'))[0].blob === 300000, 'o anexo chegou inteiro');
      // editar no tablet e ver no PC com o editor aberto; abrir sem mexer não conta como mudança
      await vai(A, 'Biblioteca'); await A.locator('.card', { hasText: 'Aula de holografia' }).last().click(); await A.waitForTimeout(700); const antes = JSON.stringify(await n(A, 'materials')); await A.waitForTimeout(600); ok(antes === JSON.stringify(await n(A, 'materials')), 'abrir não muda a ficha');
      await vai(B, 'Biblioteca'); await B.locator('.card', { hasText: 'Aula de holografia' }).last().click(); await B.locator('textarea.mono').fill('I = editado no tablet'); await B.waitForTimeout(700); await sinc(B);
      await A.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await A.waitForFunction(() => document.querySelector('textarea.mono')?.value === 'I = editado no tablet'); await foto(A, 'pc-recebeu'); marca('edição passou');
      // apagar em um apaga no outro
      await vai(A, 'Certificados'); await A.locator('button', { hasText: 'Novo título' }).click(); await A.waitForTimeout(300); if (!(await n(A, 'credentials')).length) ok(false, 'não criou título'); await sinc(A); await sinc(B); ok((await n(B, 'credentials')).length === 1, 'o título chegou'); await vai(B, 'Certificados'); await B.locator('button.danger').first().click(); await B.waitForTimeout(300); await sinc(B); await sinc(A); ok((await n(A, 'credentials')).length === 0, 'apagado nos dois');
      for (const t of ['topics', 'materials', 'credentials', 'settings', 'files']) await igual(t);
    } else {
      const q0 = (await n(A, 'questions')).length, c0 = (await n(A, 'cards')).length;
      // no tablet, antes de ligar: revisa dois cartões; no PC, escreve um resumo
      await vai(B, 'Revis'); for (let i = 0; i < 2; i++) { await B.locator('button', { hasText: 'Mostrar resposta' }).click(); await B.locator('button.r2').click(); await B.waitForTimeout(200); }
      await vai(A, 'Conte'); await A.locator('td button.ghost').first().click(); await A.locator('td a').first().click(); await A.locator('button', { hasText: 'Editar' }).first().click(); await A.locator('textarea.mono').first().fill('Resumo do PC'); await A.waitForTimeout(700);
      await liga(A, 'pc'); marca('PC ligado'); await liga(B, 'tablet'); await sinc(A); marca('tablet ligado');
      for (const x of [A, B]) ok((await n(x, 'questions')).length === q0 && (await n(x, 'cards')).length === c0 && (await n(x, 'casos')).length === 1 && (await n(x, 'topics')).length === temas, 'os exemplos não dobraram');
      const st = await n(A, 'cardStates'), logs = await n(A, 'reviewLogs'), cards = new Set((await n(A, 'cards')).map(c => c.id)); ok(logs.length === 2 && logs.every(l => st.find(s => s.id === l.stateId && s.reps > 0 && cards.has(s.cardId))), 'a revisão do tablet vale no PC'); ok((await n(B, 'notes')).some(x => x.body === 'Resumo do PC'), 'o resumo chegou ao tablet');
      for (const t of ['topics', 'editais', 'questions', 'cards', 'cardStates', 'reviewLogs', 'notes', 'casos', 'decks', 'settings']) await igual(t);
    }
    marca('iguais');
    // o navegador do tablet perdeu tudo: pergunta antes, e traz de volta
    const t0 = (await n(B, 'topics')).length; await B.evaluate(([b]) => new Promise(r => { const q = indexedDB.open(b); q.onsuccess = () => { const d = q.result, x = d.transaction(['topics'], 'readwrite'); x.objectStore('topics').clear(); if (d.objectStoreNames.contains('cards')) 0; x.oncomplete = () => { d.close(); r(); }; }; }), [APP]);
    await B.evaluate(([b, l]) => new Promise(r => { const q = indexedDB.open(b); q.onsuccess = () => { const d = q.result, x = d.transaction(l, 'readwrite'); l.forEach(t => x.objectStore(t).clear()); x.oncomplete = () => { d.close(); r(); }; }; }), [APP, DOC ? ['materials', 'files', 'settings'] : ['editais', 'questions', 'cards', 'cardStates', 'decks', 'casos', 'notes', 'settings', 'reviewLogs']]);
    await vai(B, 'Config'); await status(B).locator('button', { hasText: 'Sincronizar agora' }).click(); await B.waitForSelector('text=sumiram deste aparelho'); await foto(B, 'sumiu'); ok((await n(A, 'topics')).length === t0, 'o PC não perdeu nada'); await B.locator('button', { hasText: 'Trazer de volta' }).click(); await B.waitForFunction(() => !/sumiram/.test(document.body.innerText)); ok((await n(B, 'topics')).length === t0, 'voltou'); await sinc(A); await igual('topics'); marca('perda e volta');
    // atualização: a página procura no site; o arquivo adulterado é recusado; depois troca, com os dados no lugar
    await A.route(T.DONO + '/**/versao.json*', r => r.fulfill({ json: { ...vj, versao: '9.0.0' }, headers: { 'access-control-allow-origin': '*' } })); await vai(A, 'Painel'); await vai(A, 'Config'); const bt = A.locator('button', { hasText: 'Atualizar para a 9.0.0' }); await bt.click(); await A.waitForSelector('text=chegou diferente do esperado'); ok(!fs.existsSync(P + '/app-antes'), 'nada trocado'); await foto(A, 'atualizar-recusou');
    estraga = false; fs.writeFileSync(P + '/app/marca-velha.txt', 'x'); await Promise.all([A.waitForEvent('load'), bt.click()]); await A.waitForSelector('nav'); ok(fs.existsSync(P + '/app-antes/marca-velha.txt') && !fs.existsSync(P + '/app/marca-velha.txt') && fs.existsSync(P + '/app/index.html'), 'trocou a pasta'); ok((await n(A, 'topics')).length === t0, 'os dados continuam'); marca('atualizado');
    // servidor da nuvem fora
    T.procs[0].kill(); await T.dorme(4000); await vai(B, 'Config'); await status(B).locator('button', { hasText: 'Sincronizar agora' }).click(); await B.waitForSelector('.err'); await foto(B, 'sem-servidor'); ok(/servidor/i.test(await status(B).locator('.err').innerText()), 'avisa'); web.close();
  } catch (e) { T.falhas++; console.log('PAROU', e.message.slice(0, 700)); }
  await T.fim(); process.exit();
})();
