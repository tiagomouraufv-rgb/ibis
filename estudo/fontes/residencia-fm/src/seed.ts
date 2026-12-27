import { db, uid, nowIso, getSetting, setSetting } from './db';
import { EIXOS } from './data/conteudo';
import { SEED_EDITAIS } from './data/editais';
import { SEED_QUESTIONS, SEED_FORMULA_CARDS, SEED_CASO } from './data/exemplos';
import { addCards } from './lib/importers';
import type { Topic } from './types';

export const DECK_MEUS = 'deck-meus';
export const DECK_FORMULAS = 'deck-formulas';
export const DECK_ERROS = 'deck-erros';

/** Carrega os dados iniciais uma única vez (não sobrescreve nada que você já editou). */
export async function seedIfNeeded(): Promise<void> {
  if (await getSetting<boolean>('seeded-v1', false)) return;
  const topics: Topic[] = [];
  EIXOS.forEach((e, i) => {
    topics.push({ id: e.id, parentId: null, title: e.title, order: i, ref: e.ref });
    e.topics.forEach(([id, title], j) => topics.push({ id, parentId: e.id, title, order: j }));
  });
  await db.topics.bulkPut(topics);
  await db.editais.bulkPut(SEED_EDITAIS);
  await db.questions.bulkPut(SEED_QUESTIONS.map((q) => ({ ...q, id: uid(), fonte: 'exemplo' as const, verificada: true, createdAt: nowIso() })));
  await db.decks.bulkPut([
    { id: DECK_MEUS, nome: 'Meus conceitos', order: 0 },
    { id: DECK_FORMULAS, nome: 'Fórmulas e valores', order: 1 },
    { id: DECK_ERROS, nome: 'Erros de simulado', auto: 'erros', order: 2 },
  ]);
  await addCards(DECK_FORMULAS, null, SEED_FORMULA_CARDS);
  await db.casos.put({ ...SEED_CASO, id: uid(), createdAt: nowIso() });
  await setSetting('seeded-v1', true);
}
