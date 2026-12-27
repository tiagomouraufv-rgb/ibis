// O MathTi usando o Dr Cloud no computador, em dois navegadores. Uso: node testes/mathti.js SAIDA PASTA-DO-SITE (mathTi/web/site)
const { monta } = require('./base.js');
(async () => {
  const T = await monta(process.argv[2], 'mathti', 8870, { '/mathTi/': process.argv[3] }), { ok, foto, marca } = T, U = T.DONO + '/mathTi/';
  try {
    const bt = (x, t) => x.locator('.overlay button', { hasText: t }).last().click();
    const liga = async (x, t) => { await x.click('#hdrNuvem'); await foto(x, t + '-desligada'); await bt(x, 'Usar o Dr Cloud'); await x.waitForFunction(() => /confira o código \d+/.test(document.querySelector('.overlay').innerText)); await T.permite((await x.innerText('.overlay')).match(/confira o código (\d+)/)[1], t + '-pedido'); await x.waitForSelector('.overlay .pkok:has-text("Em dia")', { timeout: 30000 }); await x.waitForSelector('.nvlista h3'); await foto(x, t + '-ligada'); };
    const nova = async (x, nome, src) => { await x.click('#docTabs [aria-label="Nova folha"]'); await x.fill('#docName', nome); await escreve(x, src); };
    const escreve = async (x, src) => { await x.locator('section.region.math .mout, section.region .mout').first().click(); const ta = x.locator('section.region textarea.src').first(); await ta.fill(src); await x.locator('section.region.editing button', { hasText: 'Concluir' }).click(); await x.waitForTimeout(300); };
    const srcs = x => x.evaluate(() => FC._ui.state.regions.map(r => r.src || '').join('|')), abas = x => x.$$eval('#docTabs .dt-name', l => l.map(b => b.textContent)), sinc = async x => ok(await x.evaluate(() => FC.uiExt.nuvemSincroniza()), 'sincronizou');
    const A = await T.abre('pc', U, 1280, 820), B = await T.abre('celular', U, 390, 800); await A.waitForSelector('#docTabs .dt-tab'); await foto(A, 'pc'); await foto(B, 'celular');
    await nova(A, 'Vórtice', 'l := 3 ='); await liga(A, 'pc'); marca('PC ligado');
    ok(/Vórtice/.test(await A.innerText('.nvlista')) && (await A.locator('.nvitem').count()) === 1, 'só a folha com conteúdo sobe: ' + await A.innerText('.nvlista')); await bt(A, 'Fechar');
    await liga(B, 'celular'); await B.locator('.nvitem', { hasText: 'Vórtice' }).locator('button', { hasText: 'Abrir' }).click(); await B.waitForFunction(() => FC._ui.state.name === 'Vórtice'); ok(/l := 3/.test(await srcs(B)), 'a folha abriu no celular'); await foto(B, 'celular-aberta'); marca('aberta no celular');
    // muda em um, chega no outro
    await escreve(B, 'l := 7 ='); await sinc(B); await sinc(A); ok(/l := 7/.test(await srcs(A)), 'a mudança chegou ao PC: ' + await srcs(A));
    await A.click('#hdrUndo'); ok(/l := 3/.test(await srcs(A)), 'desfazer volta à versão de antes'); await A.click('#hdrRedo');
    // editando agora: não troca por baixo dos dedos
    await escreve(B, 'l := 8 ='); await sinc(B); await A.locator('section.region .mout').first().click(); await A.waitForTimeout(200); const ed = await A.evaluate(() => !!FC._ui.state.editing); await sinc(A); if (ed) ok(/l := 7/.test(await srcs(A)), 'não troca durante a edição'); else ok(false, 'não entrou em edição'); await A.locator('section.region.editing button', { hasText: 'Concluir' }).click(); await A.waitForTimeout(1000); await sinc(A); ok(/l := 8/.test(await srcs(A)), 'troca depois');
    // mudou nos dois: ficam as duas
    await escreve(A, 'l := 100 ='); await escreve(B, 'l := 200 ='); await A.evaluate(() => 1); await sinc(B); await sinc(A); const la = await abas(A); ok(la.includes('Vórtice') && la.includes('Vórtice (de outro aparelho)'), 'duas versões: ' + la); await foto(A, 'pc-conflito'); marca('conflito');
    await B.waitForTimeout(900); await sinc(B); ok(/l := 100/.test(await srcs(B)), 'o celular recebe a versão que ficou: ' + await srcs(B));
    // fechar não apaga da nuvem; apagar da nuvem não fecha no outro
    await A.locator('.dt-tab', { hasText: 'de outro aparelho' }).locator('.dt-x').click(); ok(/continua na sua nuvem/.test(T.dialogo), 'aviso ao fechar: ' + T.dialogo);
    await A.click('#hdrNuvem'); await A.waitForSelector('.nvitem:has-text("de outro aparelho")'); await A.locator('.nvitem').filter({ hasNotText: 'de outro' }).locator('button', { hasText: 'Apagar' }).click(); await A.waitForFunction(() => document.querySelectorAll('.nvitem').length === 1); await foto(A, 'pc-apagada');
    await sinc(B); await sinc(B); ok((await abas(B)).includes('Vórtice'), 'continua aberta no celular'); ok(await B.evaluate(async () => { await FC.uiExt.nuvemSincroniza(); return true; }), ''); await A.locator('.overlay button', { hasText: 'Sincronizar agora' }).click(); await A.waitForTimeout(1500); ok((await A.locator('.nvitem').count()) === 1, 'a apagada não volta sozinha');
    await bt(A, 'Procurar atualização'); await A.waitForFunction(() => /mais nova/.test(document.querySelector('.overlay').innerText)); await foto(A, 'pc-atualizacao');
    // servidor fora: avisa, não perde nada
    T.procs[0].kill(); await T.dorme(6000); await B.evaluate(() => FC.uiExt.nuvemSincroniza()); await B.click('#hdrNuvem'); await foto(B, 'celular-sem-servidor'); ok(/servidor/.test(await B.innerText('.overlay')), 'avisa que não há servidor: ' + await B.innerText('.overlay')); ok((await abas(B)).includes('Vórtice'), 'nada some');
  } catch (e) { T.falhas++; console.log('PAROU', e.message.slice(0, 600)); }
  await T.fim();
})();
