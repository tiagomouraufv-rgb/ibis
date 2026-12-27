import { describe, it, expect, beforeEach } from 'vitest';
import JSZip from 'jszip';
import { useTestDb, db, uid } from '../db';
import { daysUntil, isExpired, deriveExamDate, monthGrid, daysBetween, addDays } from './dates';
import { projectSchedule } from './schedule';
import { coverageMatrix } from './coverage';
import { computeTitles, planZip } from './titulos';
import { extractJson, validateEdital, importEdital } from './edital';
import { parseFrontMatter, stringifyFrontMatter } from './frontmatter';
import { mdToLatex, buildLatexZip, escapeLatex, estimatePages } from './latex';
import { editalPrompt, bancaPrompt } from './prompts';
import { exportBackup, importBackup } from './files';
import type { Point, Material, PointMaterial, Credential, TitleMatch, Contest } from '../types';

let n = 0;
beforeEach(() => { useTestDb('t' + ++n + Math.random()); });

describe('datas', () => {
  it('conta dias e detecta expirado', () => {
    expect(daysBetween('2026-10-16', '2026-10-26')).toBe(10);
    expect(daysUntil('2026-10-26', '2026-10-16')).toBe(10);
    expect(isExpired({ examDate: '2026-01-01' }, '2026-10-16')).toBe(true);
    expect(isExpired({ examDate: '2026-12-01' }, '2026-10-16')).toBe(false);
    expect(isExpired({ examDate: null })).toBe(false);
    expect(addDays('2026-02-27', 3)).toBe('2026-03-02');
  });
  it('deriva data da prova escrita', () => {
    expect(deriveExamDate([{ rotulo: 'Inscrições', data: '2026-01-01' }, { rotulo: 'Prova didática', data: '2026-03-02' }, { rotulo: 'Prova escrita', data: '2026-03-01' }])).toBe('2026-03-01');
    expect(deriveExamDate([{ rotulo: 'Inscrições', data: '2026-01-01' }])).toBeNull();
  });
  it('gera grade do mês com contagem', () => {
    const g = monthGrid(2026, 9, '2026-10-26', '2026-10-16');
    expect(g.length % 7).toBe(0);
    expect(g.find((c) => c.iso === '2026-10-16')!.isToday).toBe(true);
    expect(g.find((c) => c.iso === '2026-10-16')!.daysToExam).toBe(10);
  });
});

const pt = (number: number, studyDays: number, done = false): Point => ({ id: 'p' + number, contestId: 'c', number, title: 't' + number, studyDays, done, reviewed: false, notes: '', topicIds: [] });

describe('cronograma', () => {
  it('projeta e calcula folga', () => {
    const r = projectSchedule([pt(1, 3), pt(2, 2, true), pt(3, 4)], '2026-10-16', '2026-10-30');
    expect(r.totalDays).toBe(7);
    expect(r.items[0]).toMatchObject({ start: '2026-10-16', end: '2026-10-18' });
    expect(r.items[1].start).toBe('2026-10-19');
    expect(r.slack).toBe(14 - 7);
  });
});

describe('cobertura', () => {
  const mat = (id: string, state: Material['state']): Material => ({ id, title: id, type: 'redacao', state, topicIds: [], body: '', links: [], fileIds: [], provenance: { source: 'minha', verified: true }, createdAt: '', updatedAt: '' });
  it('aplica a regra de pronto', () => {
    const links: PointMaterial[] = [
      { id: 'l1', pointId: 'p1', materialId: 'a', coverage: 'direta' },
      { id: 'l2', pointId: 'p2', materialId: 'b', coverage: 'relacionada' },
      { id: 'l3', pointId: 'p3', materialId: 'c', coverage: 'direta' },
    ];
    const r = coverageMatrix([pt(1, 1), pt(2, 1), pt(3, 1)], links, [mat('a', 'pronto'), mat('b', 'pronto'), mat('c', 'rascunho')], { minMaterials: 1, requireState: 'pronto', requireDirect: true });
    expect(r.rows.map((x) => x.ready)).toEqual([true, false, false]);
    expect(r.ready).toBe(1);
  });
});

describe('títulos', () => {
  const contest = {
    rubricTitles: [{ id: 'cat1', nome: 'Produção', teto: 10, itens: [
      { id: 'i1', descricao: 'Artigo', pontosPorUnidade: 4, maxItens: 2, tetoItem: null },
      { id: 'i2', descricao: 'Congresso', pontosPorUnidade: 1, maxItens: null, tetoItem: 2 },
    ] }],
  } as Pick<Contest, 'rubricTitles'>;
  const cred = (id: string, withFile: boolean): Credential => ({ id, tipo: 'artigo', titulo: 'Título ' + id, ano: 2020, detalhes: '', fileIds: withFile ? ['f' + id] : [], origem: 'manual' });
  const creds = ['a', 'b', 'c', 'd', 'e', 'f'].map((x, i) => cred(x, i < 5));
  const m = (itemId: string, credentialId: string): TitleMatch => ({ id: uid(), contestId: 'c', itemId, credentialId });
  const matches = [m('i1', 'a'), m('i1', 'b'), m('i1', 'c'), m('i2', 'd'), m('i2', 'e'), m('i2', 'f')];

  it('calcula teto, máximo, perdas e PDFs faltando', () => {
    const r = computeTitles(contest, matches, creds);
    const [i1, i2] = r.categories[0].items;
    expect(i1.units).toBe(2); expect(i1.points).toBe(8); expect(i1.lost).toBe(4);
    expect(i2.points).toBe(2); expect(i2.lost).toBe(1);
    expect(r.categories[0].subtotal).toBe(10);
    expect(r.categories[0].total).toBe(10);
    expect(r.total).toBe(10);
    expect(r.missingPdfCount).toBe(1);
  });
  it('planeja o ZIP só com o que conta, na ordem do barema', () => {
    const plan = planZip(contest, matches, creds, ['fa', 'fb', 'fc', 'fd', 'fe'].map((id) => ({ id, name: id + '.pdf' })));
    expect(plan.entries.map((e) => e.path)).toEqual(['1.01 - Titulo a.pdf', '1.02 - Titulo b.pdf', '1.03 - Titulo d.pdf', '1.04 - Titulo e.pdf']);
    expect(plan.indexMd).toContain('| Arquivo |');
    expect(plan.indexCsv.split('\n')[0]).toBe('arquivo,item,titulo');
  });
});

const EDITAL = {
  concurso: { nome: 'UFX Física', instituicao: 'UFX', area: 'Física', edital: '12/2026' },
  datas: [{ rotulo: 'Prova escrita', data: '2026-12-01' }],
  pontos: [{ numero: 1, titulo: 'Cinemática', dias_estudo_sugeridos: 2 }, { numero: 2, titulo: 'Ótica', dias_estudo_sugeridos: '3' }],
  barema_redacao: [{ criterio: 'Clareza', peso: 2 }],
  barema_titulos: { categorias: [{ nome: 'Produção', teto: 20, itens: [{ descricao: 'Artigo', pontos_por_unidade: 2, max_itens: 5 }] }] },
  projeto: { exigido: true, itens: ['Introdução'], limite_paginas: 10, criterios: [] },
  memorial: 'quebrado',
};

describe('edital', () => {
  it('extrai JSON de resposta com cerca e texto', () => {
    expect(extractJson('Claro!\n```json\n{"a":1}\n```\nfim')).toEqual({ a: 1 });
    expect(extractJson('texto {"a":2} fim')).toEqual({ a: 2 });
    expect(() => extractJson('nada')).toThrow();
  });
  it('valida por seção: uma ruim não derruba as outras', () => {
    const v = validateEdital(EDITAL);
    expect(v.reports.find((r) => r.name === 'memorial')!.ok).toBe(false);
    expect(v.reports.filter((r) => r.ok).length).toBe(6);
  });
  it('importa e reimporta sem destruir progresso', async () => {
    const id = await importEdital(validateEdital(EDITAL));
    const c = (await db.contests.get(id))!;
    expect(c.examDate).toBe('2026-12-01');
    expect(c.rubricTitles[0].itens[0].maxItens).toBe(5);
    const pts = await db.points.where('contestId').equals(id).sortBy('number');
    expect(pts.map((p) => p.studyDays)).toEqual([2, 3]);
    await db.points.update(pts[0].id, { done: true, notes: 'ok' });
    await importEdital(validateEdital({ pontos: [{ numero: 1, titulo: 'Cinemática (rev.)', dias_estudo_sugeridos: 4 }, { numero: 3, titulo: 'Novo', dias_estudo_sugeridos: 1 }] }), id);
    const after = await db.points.where('contestId').equals(id).sortBy('number');
    expect(after.map((p) => p.number)).toEqual([1, 2, 3]);
    expect(after[0]).toMatchObject({ done: true, notes: 'ok', title: 'Cinemática (rev.)', studyDays: 4 });
    expect((await db.contests.get(id))!.rubricTitles.length).toBe(1); // seções ausentes preservadas
    const itemId = (await db.contests.get(id))!.rubricTitles[0].itens[0].id;
    await importEdital(validateEdital({ barema_titulos: EDITAL.barema_titulos }), id);
    expect((await db.contests.get(id))!.rubricTitles[0].itens[0].id).toBe(itemId); // ids estáveis
  });
  it('exige a seção concurso para criar', async () => {
    await expect(importEdital(validateEdital({ pontos: [] }))).rejects.toThrow();
  });
});

describe('front matter', () => {
  it('faz round-trip', () => {
    const t = stringifyFrontMatter({ tipo: 'pesquisa', ponto: 3 }, '# Corpo');
    const p = parseFrontMatter(t);
    expect(p.data).toEqual({ tipo: 'pesquisa', ponto: 3 });
    expect(p.body.trim()).toBe('# Corpo');
    expect(parseFrontMatter('sem fm').body).toBe('sem fm');
  });
});

describe('latex', () => {
  it('escapa e converte', () => {
    expect(escapeLatex('50% & a_b')).toBe('50\\% \\& a\\_b');
    const out = mdToLatex('# Título\n\nTexto com **negrito**, $E=mc^2$ e 100% [@lei2020].\n\n$$\\int_0^1 x\\,dx$$\n\n- a\n- b\n');
    expect(out).toContain('\\section{Título}');
    expect(out).toContain('\\textbf{negrito}');
    expect(out).toContain('$E=mc^2$');
    expect(out).toContain('100\\%');
    expect(out).toContain('\\cite{lei2020}');
    expect(out).toContain('\\[\n\\int_0^1 x\\,dx\n\\]');
    expect(out).toContain('\\begin{itemize}');
  });
  it('insere figuras e macros', () => {
    const out = mdToLatex('![Pinça](fig:f1)\n\nUse [[lambda]].', { figures: [{ id: 'f1', legenda: 'Pinça', file: 'pinca.png' }], macros: { lambda: '\\lambda' } });
    expect(out).toContain('\\includegraphics[width=0.8\\linewidth]{figuras/pinca.png}');
    expect(out).toContain('\\lambda{}');
  });
  it('monta o pacote', async () => {
    const res = await buildLatexZip({
      title: 'Projeto', author: 'Fulano', mode: 'chapter', macros: {}, bib: '@book{a,title={x}}',
      sections: [{ id: 's', kind: 'secao', title: 'Pinça óptica', body: '# Intro\n\ntexto', figures: [{ id: 'f1', legenda: 'x', fileId: 'z' }], parts: [], tags: [], version: 1, evaluations: [], updatedAt: '', figureFiles: { f1: { name: 'f1.png', blob: new Blob(['x']) } } }],
    });
    expect(res.files).toEqual(expect.arrayContaining(['main.tex', 'config.tex', 'referencias.bib', 'README.md', 'secoes/01_pinca_optica.tex', 'figuras/f1.png']));
    const zip = await JSZip.loadAsync(res.blob);
    const main = await zip.file('main.tex')!.async('string');
    expect(main).toContain('{book}');
    expect(main).toContain('\\input{secoes/01_pinca_optica}');
    expect(estimatePages(900, 2)).toBe(2.6);
  });
});

describe('prompts', () => {
  it('contêm a estrutura esperada', () => {
    expect(editalPrompt()).toContain('barema_titulos');
    const p = bancaPrompt({ title: 'T', body: 'corpo', kind: 'secao' }, 'esp');
    expect(p).toContain('corpo'); expect(p).toContain('ESTIMATIVA');
  });
});

describe('backup', () => {
  it('exporta e importa dados e arquivos', async () => {
    const id = await importEdital(validateEdital(EDITAL));
    await db.files.put({ id: 'f1', name: 'a.pdf', mime: 'application/pdf', size: 3, blob: new Blob(['abc'], { type: 'application/pdf' }), createdAt: '' });
    const blob = await exportBackup();
    await db.delete(); await db.open();
    expect(await db.contests.count()).toBe(0);
    const r = await importBackup(blob);
    expect(r.counts.contests).toBe(1);
    expect((await db.contests.get(id))!.nome).toBe('UFX Física');
    const f = (await db.files.get('f1'))!;
    expect(await f.blob.text()).toBe('abc');
    await expect(importBackup(new Blob(['x']))).rejects.toThrow();
  });
});
