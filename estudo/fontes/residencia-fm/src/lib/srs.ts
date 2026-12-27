import type { Card, CardState } from '../types';
import { clozeNumbers } from './cloze';

export const DAY = 86_400_000;
export type Rating = 0 | 1 | 2 | 3; // errei, difícil, bom, fácil

export function startOfDay(ms: number): number { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); }
export function endOfDay(ms: number): number { return startOfDay(ms) + DAY - 1; }

/** Sub-itens revisáveis de um cartão: frente, invertido, ou uma lacuna por número. */
export function subsFor(card: Pick<Card, 'kind' | 'front'>): string[] {
  if (card.kind === 'reversed') return ['f', 'r'];
  if (card.kind === 'cloze') { const n = clozeNumbers(card.front); return n.length ? n.map((x) => `c${x}`) : ['f']; }
  return ['f'];
}

export function newState(cardId: string, sub: string, now: number): CardState {
  return { id: `${cardId}:${sub}`, cardId, sub, status: 'new', due: now, interval: 0, ease: 2.5, reps: 0, lapses: 0, lastReview: null };
}

/** Agendamento no estilo SM-2 (como o Anki), com dias inteiros. */
export function schedule(s: CardState, rating: Rating, now: number): CardState {
  const n = { ...s, lastReview: now };
  if (rating === 0) {
    n.lapses = s.status === 'review' ? s.lapses + 1 : s.lapses;
    n.ease = Math.max(1.3, s.ease - 0.2);
    n.reps = 0;
    n.interval = 0;
    n.status = 'learning';
    n.due = now + 10 * 60_000; // volta na mesma sessão
    return n;
  }
  let interval: number;
  if (rating === 1) {
    interval = s.reps === 0 ? 1 : Math.max(s.interval + 1, Math.round(s.interval * 1.2));
    n.ease = Math.max(1.3, s.ease - 0.15);
  } else if (rating === 2) {
    interval = s.reps === 0 ? 1 : s.reps === 1 ? 3 : Math.max(s.interval + 1, Math.round(s.interval * s.ease));
  } else {
    interval = s.reps === 0 ? 4 : Math.max(s.interval + 1, Math.round(s.interval * s.ease * 1.3));
    n.ease = s.ease + 0.15;
  }
  n.interval = interval;
  n.reps = s.reps + 1;
  n.status = 'review';
  n.due = startOfDay(now) + interval * DAY + 4 * 3_600_000; // 4h da manhã do dia devido
  return n;
}

/** Prévia do próximo intervalo de cada botão (para mostrar "amanhã", "3 dias"...). */
export function previewIntervals(s: CardState, now: number): Record<Rating, string> {
  const out = {} as Record<Rating, string>;
  ([0, 1, 2, 3] as Rating[]).forEach((r) => {
    const n = schedule(s, r, now);
    out[r] = r === 0 ? '10 min' : n.interval === 1 ? 'amanhã' : `${n.interval} dias`;
  });
  return out;
}

/**
 * Fila do dia: revisões vencidas (até o fim de hoje) primeiro, depois novos até o limite.
 * newDoneToday = quantos novos já foram introduzidos hoje.
 */
export function buildQueue(states: CardState[], now: number, newPerDay: number, newDoneToday: number): CardState[] {
  const eod = endOfDay(now);
  const learning = states.filter((s) => s.status === 'learning' && s.due <= eod).sort((a, b) => a.due - b.due);
  const review = states.filter((s) => s.status === 'review' && s.due <= eod).sort((a, b) => a.due - b.due);
  const fresh = states.filter((s) => s.status === 'new').sort((a, b) => a.due - b.due || a.id.localeCompare(b.id))
    .slice(0, Math.max(0, newPerDay - newDoneToday));
  return [...learning, ...review, ...fresh];
}

export function describeDue(s: CardState, now: number): string {
  if (s.status === 'new') return 'novo';
  const days = Math.round((startOfDay(s.due) - startOfDay(now)) / DAY);
  if (days <= 0) return 'hoje';
  if (days === 1) return 'amanhã';
  return `em ${days} dias`;
}
