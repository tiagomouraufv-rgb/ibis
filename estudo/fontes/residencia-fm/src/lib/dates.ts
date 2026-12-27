import type { Edital, EditalDate } from '../types';

export function toIso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export const todayIso = (now = new Date()) => toIso(now);
const utc = (s: string) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
export const daysBetween = (a: string, b: string) => Math.round((utc(b) - utc(a)) / 86_400_000);
export function addYears(iso: string, n: number): string { const [y, m, d] = iso.split('-'); return `${Number(y) + n}-${m}-${d}`; }
export function formatBr(iso: string): string { const [y, m, d] = iso.split('-'); return `${d}/${m}/${y}`; }
export const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

export interface SeasonDate extends EditalDate { editalId: string; projected: boolean; inicioReal: string }

/** Datas do edital trazidas para o ciclo atual. Edital de ciclo anterior → datas projetadas (+N anos). */
export function seasonDates(e: Edital, cicloAtual: number): SeasonDate[] {
  const delta = cicloAtual - e.cicloIngresso;
  return e.datas.map((d) => ({
    ...d, editalId: e.id, projected: delta !== 0, inicioReal: d.inicio,
    inicio: delta ? addYears(d.inicio, delta) : d.inicio,
    fim: d.fim ? (delta ? addYears(d.fim, delta) : d.fim) : null,
  }));
}

export function nextProva(e: Edital, cicloAtual: number, today: string): SeasonDate | null {
  const ps = seasonDates(e, cicloAtual).filter((d) => d.tipo === 'prova' && d.inicio >= today).sort((a, b) => a.inicio.localeCompare(b.inicio));
  return ps[0] ?? null;
}

/** Provas (confirmadas ou projetadas) a até 1 dia de distância entre editais diferentes. */
export function conflicts(editais: Edital[], cicloAtual: number, today: string): { a: Edital; b: Edital; da: SeasonDate; dbb: SeasonDate }[] {
  const all = editais.filter((e) => e.status !== 'nao_vou').flatMap((e) => seasonDates(e, cicloAtual).filter((d) => d.tipo === 'prova' && d.inicio >= today).map((d) => ({ e, d })));
  const out: { a: Edital; b: Edital; da: SeasonDate; dbb: SeasonDate }[] = [];
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
    if (all[i].e.id === all[j].e.id) continue;
    if (Math.abs(daysBetween(all[i].d.inicio, all[j].d.inicio)) <= 1) out.push({ a: all[i].e, b: all[j].e, da: all[i].d, dbb: all[j].d });
  }
  return out;
}

/** Posição (0–100%) de uma data numa janela [start, start+days). */
export const pos = (iso: string, start: string, days: number) => Math.max(0, Math.min(100, (daysBetween(start, iso) / days) * 100));
