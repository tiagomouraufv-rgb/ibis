import { useLiveQuery } from 'dexie-react-hooks';
import { db, DEFAULTS } from './db';
import { buildQueue, startOfDay } from './lib/srs';

export function useSettings() {
  return useLiveQuery(async () => {
    const rows = await db.settings.toArray();
    const m = Object.fromEntries(rows.map((r) => [r.key, r.value]));
    return {
      newPerDay: (m.newPerDay as number) ?? DEFAULTS.newPerDay,
      cicloAtual: (m.cicloAtual as number) ?? DEFAULTS.cicloAtual,
      ttsRate: (m.ttsRate as number) ?? DEFAULTS.ttsRate,
      handsFreePause: (m.handsFreePause as number) ?? DEFAULTS.handsFreePause,
    };
  }, []);
}

/** Quantos novos cartões já foram vistos pela primeira vez hoje. */
export async function newDoneToday(now = Date.now()): Promise<number> {
  const sod = startOfDay(now);
  const logs = await db.reviewLogs.where('at').aboveOrEqual(sod).toArray();
  const firsts = new Set<string>();
  for (const l of logs) firsts.add(l.stateId);
  // estados cujo primeiro registro é de hoje
  let n = 0;
  for (const id of firsts) {
    const first = await db.reviewLogs.where('stateId').equals(id).first();
    if (first && first.at >= sod) n++;
  }
  return n;
}

export async function todayQueue(newPerDay: number, deckId?: string | null, now = Date.now()) {
  let states = await db.cardStates.toArray();
  if (deckId) {
    const ids = new Set((await db.cards.where('deckId').equals(deckId).primaryKeys()) as string[]);
    states = states.filter((s) => ids.has(s.cardId));
  }
  return buildQueue(states, now, newPerDay, await newDoneToday(now));
}

export function useDueCount() {
  const s = useSettings();
  return useLiveQuery(async () => (s ? (await todayQueue(s.newPerDay)).length : 0), [s?.newPerDay]) ?? 0;
}
