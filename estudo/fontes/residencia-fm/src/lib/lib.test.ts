import { describe, it, expect, beforeEach } from 'vitest';
import { useTestDb, db } from '../db';
import { schedule, newState, buildQueue, subsFor, DAY, startOfDay, previewIntervals } from './srs';
import { clozeNumbers, clozeFront, clozeBack } from './cloze';
import { evaluate, tryEvaluate } from './formula';
import { scoreBarema } from './barema';
import { seasonDates, conflicts, nextProva } from './dates';
import { validateEditalJson, importEdital, parseQuestions, parseCardText, exportCardsText, parseAiCards, parseCasos, addCards, syncCardStates } from './importers';
import { estimateLines } from './text';
import { recordAttempt, statsBy, pickQuestions } from './study';
import { exportBackup, importBackup } from './files';
import { seedIfNeeded, DECK_ERROS } from '../seed';
import { SEED_EDITAIS } from '../data/editais';
import { EIXO_IDS } from '../data/conteudo';
import type { Credential, CredMatch, Edital, Question, Topic } from '../types';

let n = 0;
beforeEach(() => { useTestDb('t' + ++n + Math.random()); });

describe('revisão espaçada (SM-2)', () => {
  const now = new Date(2026, 9, 21, 10).getTime();
  it('novo → bom → bom → bom cresce 1, 3, ~8 dias', () => {
    let s = newState('c', 'f', now);
    s = schedule(s, 2, now); expect(s.interval).toBe(1);
    s = schedule(s, 2, now + DAY); expect(s.interval).toBe(3);
    s = schedule(s, 2, now + 4 * DAY); expect(s.interval).toBe(8);
    expect(s.due).toBe(startOfDay(now + 4 * DAY) + 8 * DAY + 4 * 3600000);
  });
  it('errei volta em 10 min, reduz facilidade e conta lapso', () => {
    let s = schedule(newState('c', 'f', now), 2, now);
    s = schedule(s, 0, now + DAY);
    expect(s.status).toBe('learning'); expect(s.lapses).toBe(1); expect(s.ease).toBeCloseTo(2.3);
    expect(s.due - (now + DAY)).toBe(600000);
  });
  it('fácil pula mais e aumenta facilidade; prévia legível', () => {
    const s = schedule(newState('c', 'f', now), 3, now);
    expect(s.interval).toBe(4); expect(s.ease).toBeCloseTo(2.65);
    expect(previewIntervals(newState('c', 'f', now), now)).toEqual({ 0: '10 min', 1: 'amanhã', 2: 'amanhã', 3: '4 dias' });
  });
  it('fila: aprendendo, revisões vencidas, depois novos até o limite', () => {
    const a = { ...schedule(newState('a', 'f', now), 0, now) };
    const b = { ...newState('b', 'f', now), status: 'review' as const, due: now - DAY };
    const c = { ...newState('c', 'f', now), status: 'review' as const, due: now + 3 * DAY };
    const news = [1, 2, 3].map((i) => newState('n' + i, 'f', now));
    const q = buildQueue([c, ...news, b, a], now, 2, 0);
    expect(q.map((x) => x.cardId)).toEqual(['a', 'b', 'n1', 'n2']);
    expect(buildQueue(news, now, 2, 2)).toEqual([]);
  });
  it('sub-itens por tipo de cartão', () => {
    expect(subsFor({ kind: 'basic', front: 'x' })).toEqual(['f']);
    expect(subsFor({ kind: 'reversed', front: 'x' })).toEqual(['f', 'r']);
    expect(subsFor({ kind: 'cloze', front: '{{c1::a}} e {{c2::b}} e {{c1::c}}' })).toEqual(['c1', 'c2']);
  });
});

describe('lacunas', () => {
  const t = 'O efeito {{c1::Compton}} domina; limiar de pares {{c2::1,022 MeV::energia}}.';
  it('frente e verso', () => {
    expect(clozeNumbers(t)).toEqual([1, 2]);
    expect(clozeFront(t, 1)).toBe('O efeito **[...]** domina; limiar de pares 1,022 MeV.');
    expect(clozeFront(t, 2)).toBe('O efeito Compton domina; limiar de pares **[energia]**.');
    expect(clozeBack(t, 2)).toBe('O efeito Compton domina; limiar de pares **1,022 MeV**.');
  });
});

describe('fórmulas e calculadora', () => {
  it('avalia com variáveis, potência, funções e vírgula decimal', () => {
    expect(evaluate('((P1+2*P2)/3)*0.8+AC*0.2', { P1: 6.8, P2: 7, AC: 6 })).toBeCloseTo(6.7467, 3);
    expect(evaluate('2^3^2')).toBe(512);
    expect(evaluate('-2^2')).toBe(-4);
    expect(evaluate('ln(2)/0,2')).toBeCloseTo(3.4657, 3);
    expect(evaluate('1,00*(100/120)^2')).toBeCloseTo(0.6944, 3);
    expect(evaluate('sqrt(16)+pi-pi')).toBe(4);
    expect(evaluate('6.022e23/1e23')).toBeCloseTo(6.022);
    expect(tryEvaluate('2+').error).toBeTruthy();
    expect(tryEvaluate('X*2').error).toMatch(/desconhecida/);
  });
  it('as fórmulas de todos os editais iniciais avaliam', () => {
    for (const e of SEED_EDITAIS) {
      if (!e.nota) continue;
      const vars = Object.fromEntries(e.nota.variaveis.map((v) => [v.id, v.max]));
      expect(tryEvaluate(e.nota.formula, vars).error, e.id).toBeNull();
    }
    const usp = SEED_EDITAIS.find((e) => e.id === 'usp-fm-2027')!;
    expect(evaluate(usp.nota!.formula, { P1: 10, P2: 10, AC: 10 })).toBeCloseTo(10);
    const acc = SEED_EDITAIS.find((e) => e.id === 'accamargo-2025')!;
    expect(evaluate(acc.nota!.formula, { P: 10, C: 10, T: 10 })).toBeCloseTo(10);
  });
});

describe('barema', () => {
  const cred = (id: string, q: number, unidade: Credential['unidade'] = 'item', grad = true, pdf = true): Credential =>
    ({ id, tipo: 'x', titulo: id, quantidade: q, unidade, ano: 2020, detalhes: '', durante_graduacao: grad, fileIds: pdf ? ['f'] : [] });
  const m = (itemId: string, credentialId: string): CredMatch => ({ id: itemId + credentialId, editalId: 'e', itemId, credentialId });
  it('Erasto: horas por unidade, máximo de itens e teto', () => {
    const e = SEED_EDITAIS.find((x) => x.id === 'erasto-2027')!;
    const creds = [cred('rt', 700, 'horas'), cred('ev', 1), ...Array.from({ length: 20 }, (_, i) => cred('e' + i, 1))];
    const ms = [m('era-i2', 'rt'), ...creds.slice(2).map((c) => m('era-i4', c.id))];
    const s = scoreBarema(e.barema, ms, creds);
    expect(s.cats[1].total).toBe(2.4); // 700 h → 2 blocos de 300 h
    expect(s.cats[3].total).toBe(1.5); // 20 eventos, máx 15 × 0,1
    expect(s.total).toBe(3.9);
  });
  it('UNICAMP: estágio fracionário e teto da categoria', () => {
    const e = SEED_EDITAIS.find((x) => x.id === 'unicamp-2026')!;
    const creds = [cred('a', 1), cred('b', 150, 'horas'), cred('c', 600, 'horas')];
    const s = scoreBarema(e.barema, [m('uni-i1a', 'a'), m('uni-i1b', 'b'), m('uni-i1b', 'c')], creds);
    expect(s.cats[0].subtotal).toBe(2.5); // 1 + 0,5 + 1 (limitado a 1 por estágio)
    expect(s.cats[0].total).toBe(2);
  });
  it('INCA: só graduação e PDFs faltando', () => {
    const e = SEED_EDITAIS.find((x) => x.id === 'inca-2024')!;
    const creds = [cred('ic', 1, 'item', true, false), cred('ic2', 1, 'item', false)];
    const s = scoreBarema(e.barema, [m('inca-i3', 'ic'), m('inca-i3', 'ic2')], creds, true);
    expect(s.cats[2].total).toBe(5);
    expect(s.missingPdf).toBe(1);
  });
  it('somas máximas dos baremas iniciais batem com o máximo declarado', () => {
    for (const e of SEED_EDITAIS) {
      const sum = e.barema.reduce((a, c) => a + (c.teto ?? 0), 0);
      expect(Math.round(sum * 100) / 100, e.id).toBe(e.baremaMax);
    }
  });
});

describe('temporada', () => {
  const ed = (id: string, ciclo: number, prova: string): Edital => ({ ...SEED_EDITAIS[0], id, cicloIngresso: ciclo, status: 'interesse', datas: [{ rotulo: 'P', inicio: prova, tipo: 'prova' }] });
  it('projeta datas de edital anterior e detecta choque', () => {
    const a = ed('a', 2027, '2026-11-08');
    const b = ed('b', 2026, '2025-11-09');
    expect(seasonDates(b, 2027)[0]).toMatchObject({ inicio: '2026-11-09', projected: true, inicioReal: '2025-11-09' });
    expect(conflicts([a, b], 2027, '2026-10-21')).toHaveLength(1);
    expect(nextProva(a, 2027, '2026-10-21')!.inicio).toBe('2026-11-08');
    expect(conflicts([a, { ...b, status: 'nao_vou' }], 2027, '2026-10-21')).toHaveLength(0);
  });
});

describe('importações', () => {
  it('edital por seções, não destrutivo, com ids de barema estáveis', async () => {
    const v = validateEditalJson({
      instituicao: 'Hosp X', ciclo_ingresso: 2027, vagas: { RT: 2 },
      datas: [{ rotulo: 'Prova', inicio: '2026-11-15', tipo: 'prova' }, { rotulo: 'ruim', inicio: '15/11/2026', tipo: 'prova' }],
      barema: { maximo: 10, categorias: [{ nome: 'IC', teto: 2, itens: [{ descricao: 'IC', pontos: 1, unidade: 'item' }] }] },
      nota_final: { formula: 'P*0.7+C*0.3', variaveis: [{ id: 'P', nome: 'Prova', max: 10 }, { id: 'C', nome: 'Currículo', max: 10 }] },
      conteudo: { rt: 'sim', mn: 'talvez' },
    });
    expect(v.reports.find((r) => r.name === 'datas')!.ok).toBe(false);
    const id = await importEdital(v.data);
    const e1 = (await db.editais.get(id))!;
    expect(e1.vagas.RT).toBe(2); expect(e1.cobertura.mn).toBe('?'); expect(e1.datas).toEqual([]);
    const itemId = e1.barema[0].itens[0].id;
    await importEdital(validateEditalJson({ barema: { categorias: [{ nome: 'IC', teto: 2, itens: [{ descricao: 'IC', pontos: 1.5, unidade: 'item' }] }] } }).data, id);
    const e2 = (await db.editais.get(id))!;
    expect(e2.barema[0].itens[0]).toMatchObject({ id: itemId, pontos: 1.5 });
    expect(e2.nota!.formula).toBe('P*0.7+C*0.3');
    await expect(importEdital(validateEditalJson({ vagas: { RT: 1 } }).data)).rejects.toThrow();
  });
  it('questões: letra ou índice, tópico por id ou nome, erros apontados', () => {
    const topics: Topic[] = [{ id: 'rt', parentId: null, title: 'Radioterapia', order: 0 }, { id: 'rt-um', parentId: 'rt', title: 'Cálculo de unidades monitoras', order: 0 }];
    const r = parseQuestions('```json\n' + JSON.stringify({ questoes: [
      { enunciado: 'a', alternativas: ['1', '2', '3'], correta: 'B', topico: 'rt-um' },
      { enunciado: 'b', alternativas: ['1', '2'], correta: 1, topico: 'Radioterapia › Cálculo de unidades monitoras' },
      { enunciado: 'c', alternativas: ['1', '2'], correta: 'E' },
    ] }) + '\n```', topics, null);
    expect(r.questions.map((q) => [q.correta, q.topicId])).toEqual([[1, 'rt-um'], [1, 'rt-um']]);
    expect(r.errors).toHaveLength(1);
  });
  it('Anki texto (tab, html, tags), CSV e exportação', () => {
    const anki = '#separator:tab\n#html:true\n#tags column:3\nFrente<br>2\tVerso &amp; mais\tfis med\n{{c1::Compton}} domina\t\tx';
    const p = parseCardText(anki);
    expect(p[0]).toEqual({ front: 'Frente\n2', back: 'Verso & mais', tags: ['fis', 'med'], kind: 'basic' });
    expect(p[1].kind).toBe('cloze');
    expect(parseCardText('frente;verso\n"a;b";"c ""d"""')[1]).toMatchObject({ front: 'a;b', back: 'c "d"' });
    const out = exportCardsText([{ front: 'a\nb', back: 'c', tags: ['t'] }]);
    expect(parseCardText(out)[0]).toEqual({ front: 'a\nb', back: 'c', tags: ['t'], kind: 'basic' });
    expect(parseAiCards('{"cartoes":[{"frente":"x","verso":"y","tipo":"reversed"}]}')[0].kind).toBe('reversed');
  });
  it('casos discursivos', () => {
    const c = parseCasos(JSON.stringify({ casos: [{ titulo: 'T', enunciado: 'E', formato: 'INCA', itens: [{ texto: 'i', limite_linhas: 10 }] }] }), [], 'x');
    expect(c[0]).toMatchObject({ titulo: 'T', topicId: 'x', itens: [{ texto: 'i', limiteLinhas: 10, resposta: '' }] });
  });
  it('cartões criam estados e sincronizam lacunas', async () => {
    const [card] = await addCards('d', null, [{ kind: 'cloze', front: '{{c1::a}}', back: '', tags: [] }]);
    expect(await db.cardStates.where('cardId').equals(card.id).count()).toBe(1);
    await syncCardStates({ ...card, front: '{{c1::a}} {{c2::b}}' });
    expect((await db.cardStates.where('cardId').equals(card.id).toArray()).map((s) => s.sub).sort()).toEqual(['c1', 'c2']);
    await syncCardStates({ ...card, kind: 'basic', front: 'x' });
    expect((await db.cardStates.where('cardId').equals(card.id).toArray()).map((s) => s.sub)).toEqual(['f']);
  });
});

describe('estudo', () => {
  it('erro vira cartão (uma vez) e estatística por eixo', async () => {
    await seedIfNeeded();
    const q = (await db.questions.toArray()).find((x) => x.topicId === 'rt-um')!;
    expect(await recordAttempt(q, (q.correta + 1) % 5, DECK_ERROS)).toBe(false);
    await recordAttempt(q, (q.correta + 1) % 5, DECK_ERROS);
    expect(await recordAttempt(q, q.correta, DECK_ERROS)).toBe(true);
    expect(await db.cards.where('deckId').equals(DECK_ERROS).count()).toBe(1);
    const st = statsBy(await db.attempts.toArray(), await db.questions.toArray(), await db.topics.toArray());
    expect(st.byEixo.get('rt')).toMatchObject({ done: 3, correct: 1, pct: 33 });
  });
  it('seleção prioriza questões erradas e não feitas', () => {
    const qs = ['a', 'b', 'c'].map((id) => ({ id } as Question));
    const at = [{ id: '1', questionId: 'a', correct: true, at: '' }, { id: '2', questionId: 'a', correct: true, at: '' }, { id: '3', questionId: 'b', correct: false, at: '' }];
    expect(pickQuestions(qs, at, 3, 7).map((q) => q.id).at(-1)).toBe('a');
  });
  it('linhas estimadas', () => {
    expect(estimateLines('')).toBe(0);
    expect(estimateLines('a'.repeat(160) + '\nb')).toBe(4);
  });
});

describe('dados iniciais', () => {
  it('carrega uma vez só, com tudo coerente', async () => {
    await seedIfNeeded(); await seedIfNeeded();
    expect(await db.editais.count()).toBe(6);
    const topicIds = new Set((await db.topics.toArray()).map((t) => t.id));
    for (const q of await db.questions.toArray()) {
      expect(topicIds.has(q.topicId!), q.enunciado).toBe(true);
      expect(q.correta).toBeLessThan(q.alternativas.length);
    }
    for (const e of SEED_EDITAIS) for (const k of Object.keys(e.cobertura)) expect(EIXO_IDS).toContain(k);
    expect(await db.cardStates.count()).toBe(8 + 2 + 4); // 8 básicos + lacunas (2 + 4)
    expect(await db.casos.count()).toBe(1);
  });
  it('backup completo ida e volta', async () => {
    await seedIfNeeded();
    await db.files.put({ id: 'f1', name: 'a.webm', mime: 'audio/webm', size: 3, blob: new Blob(['abc'], { type: 'audio/webm' }), createdAt: '' });
    const blob = await exportBackup();
    await db.delete(); await db.open();
    const c = await importBackup(blob);
    expect(c.editais).toBe(6);
    expect(await (await db.files.get('f1'))!.blob.text()).toBe('abc');
    await expect(importBackup(new Blob(['x']))).rejects.toThrow();
  });
});

describe('importação central pela IA', () => {
  const sim = {
    simulado: { nome: 'Simulado Erasto #1', edital_id: 'erasto-2027', tempo_min: 60, modo: 'prova' },
    questoes: [
      { enunciado: 'Q1', alternativas: ['a', 'b', 'c', 'd', 'e'], correta: 'C', explicacao: 'x', topico: 'rt-um', fonte: 'ia' },
      { enunciado: 'Q2', alternativas: ['a', 'b'], correta: 'Z', topico: 'mn-pet' },
    ],
  };
  it('detecta o tipo pelo JSON', async () => {
    const { detectKind } = await import('./importers');
    expect(detectKind(sim)).toBe('simulado');
    expect(detectKind({ questoes: [] })).toBe('questoes');
    expect(detectKind({ casos: [] })).toBe('casos');
    expect(detectKind({ cartoes: [] })).toBe('cartoes');
    expect(detectKind({ instituicao: 'X' })).toBe('edital');
    expect(detectKind({ outra: 1 })).toBeNull();
  });
  it('simulado vira questões no banco + simulado pronto (relógio parado)', async () => {
    const { importAny } = await import('./importers');
    await seedIfNeeded();
    const r = await importAny('Aqui está:\n```json\n' + JSON.stringify(sim) + '\n```', { deckId: 'deck-meus' });
    expect(r.kind).toBe('simulado');
    const s = (await db.simulados.get(r.simuladoId!))!;
    expect(s).toMatchObject({ nome: 'Simulado Erasto #1', editalId: 'erasto-2027', tempoMin: 60, modo: 'prova', startedAt: '' });
    expect(s.questionIds).toHaveLength(1);
    expect(r.message).toMatch(/Questão 2/);
    const q = (await db.questions.get(s.questionIds[0]))!;
    expect(q).toMatchObject({ correta: 2, topicId: 'rt-um', verificada: false });
  });
  it('edital, cartões e erro para conteúdo desconhecido', async () => {
    const { importAny } = await import('./importers');
    await seedIfNeeded();
    const e = await importAny(JSON.stringify({ instituicao: 'Hospital Novo', ciclo_ingresso: 2027, vagas: { MN: 1 } }), { deckId: 'deck-meus' });
    expect((await db.editais.get(e.editalId!))!.vagas.MN).toBe(1);
    const c = await importAny(JSON.stringify({ cartoes: [{ frente: 'a', verso: 'b' }] }), { deckId: 'deck-meus' });
    expect(c.message).toMatch(/1 cartão/);
    await expect(importAny('{"x":1}', { deckId: 'deck-meus' })).rejects.toThrow(/Não reconheci/);
  });
  it('prompt de simulado respeita o formato do edital', async () => {
    const { simuladoPrompt } = await import('./prompts');
    const e = SEED_EDITAIS.find((x) => x.id === 'inca-2024')!;
    const p = simuladoPrompt({ edital: e, topics: [{ id: 'rt-um', parentId: 'rt', title: 'UM', order: 0 }], n: 30, tempoMin: 90, eixos: ['rt'] });
    expect(p).toContain('4 alternativas');
    expect(p).toContain('"edital_id": "inca-2024"');
    expect(p).toContain('rt-um = UM');
  });
});
