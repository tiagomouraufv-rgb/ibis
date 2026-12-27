import { db, uid, nowIso } from '../db';
import type { Attempt, Question, Topic } from '../types';
import { addCards } from './importers';
import { letter } from './text';

export interface Stat { done: number; correct: number; pct: number | null }

/** Acerto por tópico e por eixo (pai), opcionalmente só nos últimos N dias. */
export function statsBy(attempts: Attempt[], questions: Question[], topics: Topic[], sinceIso?: string) {
  const qTopic = new Map(questions.map((q) => [q.id, q.topicId]));
  const parent = new Map(topics.map((t) => [t.id, t.parentId]));
  const byTopic = new Map<string, Stat>();
  const byEixo = new Map<string, Stat>();
  const add = (m: Map<string, Stat>, k: string, ok: boolean) => {
    const s = m.get(k) ?? { done: 0, correct: 0, pct: null };
    s.done++; if (ok) s.correct++; s.pct = Math.round((s.correct / s.done) * 100); m.set(k, s);
  };
  for (const a of attempts) {
    if (sinceIso && a.at < sinceIso) continue;
    const t = qTopic.get(a.questionId);
    if (!t) continue;
    add(byTopic, t, a.correct);
    add(byEixo, parent.get(t) ?? t, a.correct);
  }
  return { byTopic, byEixo };
}

/** Registra a tentativa e, se errou, cria um cartão no baralho de erros (uma vez por questão). */
export async function recordAttempt(q: Question, chosen: number, deckErros: string, simuladoId?: string, ms?: number) {
  const correct = chosen === q.correta;
  await db.attempts.put({ id: uid(), questionId: q.id, correct, at: nowIso(), simuladoId, ms });
  if (!correct) {
    const exists = await db.cards.where('sourceQuestionId').equals(q.id).count();
    if (!exists) {
      const alts = q.alternativas.map((a, i) => `${letter(i)}) ${a}`).join('\n');
      await addCards(deckErros, q.topicId, [{
        kind: 'basic', tags: ['erro'],
        front: `${q.enunciado}\n\n${alts}`,
        back: `**${letter(q.correta)}) ${q.alternativas[q.correta]}**\n\n${q.explicacao}`,
      }], { sourceQuestionId: q.id });
    }
  }
  return correct;
}

/** Seleciona questões para um simulado: prioriza não feitas e as que você mais erra. */
export function pickQuestions(pool: Question[], attempts: Attempt[], n: number, seed = Date.now()): Question[] {
  const tries = new Map<string, { n: number; wrong: number }>();
  for (const a of attempts) { const t = tries.get(a.questionId) ?? { n: 0, wrong: 0 }; t.n++; if (!a.correct) t.wrong++; tries.set(a.questionId, t); }
  let s = seed % 2147483647 || 1;
  const rnd = () => (s = (s * 48271) % 2147483647) / 2147483647;
  const score = (q: Question) => { const t = tries.get(q.id); return (t ? (t.wrong / t.n) - t.n * 0.1 : 1) + rnd() * 0.6; };
  return [...pool].sort((a, b) => score(b) - score(a)).slice(0, n);
}
