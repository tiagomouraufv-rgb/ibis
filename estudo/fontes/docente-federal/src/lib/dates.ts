import type { Contest, ContestDate } from '../types';

export function toIso(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function todayIso(now: Date = new Date()): string {
  return toIso(now);
}

export function parseIso(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1);
}

const utc = (s: string) => {
  const [y, m, d] = s.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
};

export function daysBetween(fromIso: string, toIsoStr: string): number {
  return Math.round((utc(toIsoStr) - utc(fromIso)) / 86400000);
}

export function addDays(iso: string, n: number): string {
  const d = parseIso(iso);
  d.setDate(d.getDate() + n);
  return toIso(d);
}

/** Dias até o concurso (negativo se já passou). null sem data. */
export function daysUntil(examDate: string | null, today: string = todayIso()): number | null {
  if (!examDate) return null;
  return daysBetween(today, examDate);
}

/** Expirado é calculado (não guardado): data da prova anterior a hoje. */
export function isExpired(c: Pick<Contest, 'examDate'>, today: string = todayIso()): boolean {
  if (!c.examDate) return false;
  return c.examDate < today;
}

/** Escolhe a data da prova: prova escrita > prova > primeira data com "prova". */
export function deriveExamDate(dates: ContestDate[]): string | null {
  const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const valid = dates.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d.data));
  const pick = (re: RegExp) => valid.filter((d) => re.test(norm(d.rotulo))).map((d) => d.data).sort()[0];
  return pick(/prova.*escrita|escrita/) ?? pick(/prova/) ?? null;
}

export interface CalCell { iso: string; day: number; inMonth: boolean; isToday: boolean; daysToExam: number | null }

/** Grade de calendário (semanas começando no domingo) para o mês. month: 0-11 */
export function monthGrid(year: number, month: number, examDate: string | null, today: string = todayIso()): CalCell[] {
  const first = new Date(year, month, 1);
  const start = new Date(year, month, 1 - first.getDay());
  const cells: CalCell[] = [];
  const total = Math.ceil((first.getDay() + new Date(year, month + 1, 0).getDate()) / 7) * 7;
  for (let i = 0; i < total; i++) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    const iso = toIso(d);
    cells.push({
      iso, day: d.getDate(), inMonth: d.getMonth() === month, isToday: iso === today,
      daysToExam: examDate ? daysBetween(iso, examDate) : null,
    });
  }
  return cells;
}

export function formatBr(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

export const MONTHS_PT = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
