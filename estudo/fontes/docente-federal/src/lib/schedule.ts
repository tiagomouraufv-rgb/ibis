import type { Point } from '../types';
import { addDays, daysBetween } from './dates';

export interface ScheduledPoint { pointId: string; number: number; start: string; end: string; days: number }

/**
 * Projeta o cronograma: pontos pendentes em ordem, cada um com seus dias de estudo,
 * a partir de hoje. Informa se cabe antes da prova (folga em dias; negativa = estoura).
 */
export function projectSchedule(points: Point[], today: string, examDate: string | null) {
  const pending = points.filter((p) => !p.done).sort((a, b) => a.number - b.number);
  let cursor = today;
  const items: ScheduledPoint[] = [];
  for (const p of pending) {
    const days = Math.max(1, Math.round(p.studyDays || 1));
    const end = addDays(cursor, days - 1);
    items.push({ pointId: p.id, number: p.number, start: cursor, end, days });
    cursor = addDays(end, 1);
  }
  const totalDays = items.reduce((s, i) => s + i.days, 0);
  const slack = examDate ? daysBetween(today, examDate) - totalDays : null;
  return { items, totalDays, slack };
}

export function progress(points: Point[]) {
  const total = points.length;
  const done = points.filter((p) => p.done).length;
  return { total, done, pct: total ? Math.round((done / total) * 100) : 0 };
}
