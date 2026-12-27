import type { BaremaCat, Credential, CredMatch } from '../types';

export interface ItemScore { itemId: string; descricao: string; units: number; points: number; lost: number; creds: Credential[]; missingPdf: number; nota?: string }
export interface CatScore { id: string; nome: string; items: ItemScore[]; subtotal: number; teto: number | null; total: number }
export interface BaremaScore { cats: CatScore[]; total: number; lost: number; missingPdf: number }

const r2 = (n: number) => Math.round(n * 100) / 100;

/** A IA (ou você) só associa certificados a itens; os pontos, máximos e tetos são calculados aqui. */
export function scoreBarema(barema: BaremaCat[], matches: CredMatch[], creds: Credential[], onlyGraduacao = false): BaremaScore {
  const cm = new Map(creds.map((c) => [c.id, c]));
  let total = 0, lost = 0, missing = 0;
  const cats = barema.map((cat) => {
    const items = cat.itens.map((it) => {
      const cs = matches.filter((m) => m.itemId === it.id).map((m) => cm.get(m.credentialId)).filter((c): c is Credential => !!c)
        .filter((c) => !onlyGraduacao || c.durante_graduacao);
      let units: number;
      if (it.unidade === 'horas' && it.horasPorUnidade) {
        const per = cs.map((c) => (it.fracionario ? c.quantidade / it.horasPorUnidade! : Math.floor(c.quantidade / it.horasPorUnidade!)));
        units = it.fracionario ? per.reduce((a, b) => a + Math.min(1, b), 0) : per.reduce((a, b) => a + b, 0);
      } else units = cs.length;
      const counted = it.maxItens != null ? Math.min(units, it.maxItens) : units;
      const raw = units * it.pontos;
      let pts = counted * it.pontos;
      if (it.teto != null) pts = Math.min(pts, it.teto);
      const miss = cs.filter((c) => c.fileIds.length === 0).length;
      missing += miss;
      return { itemId: it.id, descricao: it.descricao, units: r2(counted), points: r2(pts), lost: r2(raw - pts), creds: cs, missingPdf: miss, nota: it.nota };
    });
    const subtotal = r2(items.reduce((s, i) => s + i.points, 0));
    const t = cat.teto != null ? Math.min(subtotal, cat.teto) : subtotal;
    total += t;
    lost += (subtotal - t) + items.reduce((s, i) => s + i.lost, 0);
    return { id: cat.id, nome: cat.nome, items, subtotal, teto: cat.teto, total: r2(t) };
  });
  return { cats, total: r2(total), lost: r2(lost), missingPdf: missing };
}

/** Itens onde ainda dá para ganhar pontos, do maior ganho possível ao menor. */
export function gains(barema: BaremaCat[], score: BaremaScore): { descricao: string; ganho: number }[] {
  const out: { descricao: string; ganho: number }[] = [];
  barema.forEach((cat, ci) => {
    const cs = score.cats[ci];
    const catRoom = cat.teto != null ? cat.teto - cs.total : Infinity;
    cat.itens.forEach((it, ii) => {
      const is = cs.items[ii];
      const itemMax = it.teto ?? (it.maxItens != null ? it.maxItens * it.pontos : it.pontos * 3);
      const room = Math.min(itemMax - is.points, catRoom);
      if (room > 0.001) out.push({ descricao: it.descricao, ganho: r2(room) });
    });
  });
  return out.sort((a, b) => b.ganho - a.ganho);
}
