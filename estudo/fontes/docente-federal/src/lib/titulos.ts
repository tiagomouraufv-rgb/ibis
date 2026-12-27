import type { Contest, Credential, TitleMatch, StoredFile } from '../types';

export interface ItemResult {
  itemId: string;
  descricao: string;
  units: number; // itens contados (após max)
  rawUnits: number; // itens associados
  points: number; // após teto do item
  lost: number; // perdido por max/teto do item
  credentials: Credential[];
  missingPdf: Credential[];
}
export interface CategoryResult {
  categoryId: string;
  nome: string;
  items: ItemResult[];
  subtotal: number;
  cap: number | null;
  total: number; // após teto da categoria
  lostByCap: number;
}
export interface TitlesResult { categories: CategoryResult[]; total: number; lost: number; missingPdfCount: number }

/** A IA só devolve associações; os totais, tetos e perdas são calculados aqui. */
export function computeTitles(
  contest: Pick<Contest, 'rubricTitles'>, matches: TitleMatch[], creds: Credential[],
): TitlesResult {
  const credMap = new Map(creds.map((c) => [c.id, c]));
  let total = 0, lost = 0, missing = 0;
  const categories: CategoryResult[] = contest.rubricTitles.map((cat) => {
    const items: ItemResult[] = cat.itens.map((it) => {
      const cs = matches
        .filter((m) => m.itemId === it.id)
        .map((m) => credMap.get(m.credentialId))
        .filter((c): c is Credential => !!c);
      const raw = cs.length;
      const units = it.maxItens != null ? Math.min(raw, it.maxItens) : raw;
      const uncapped = units * it.pontosPorUnidade;
      const points = it.tetoItem != null ? Math.min(uncapped, it.tetoItem) : uncapped;
      const fullRaw = raw * it.pontosPorUnidade;
      const missingPdf = cs.filter((c) => c.fileIds.length === 0);
      return {
        itemId: it.id, descricao: it.descricao, units, rawUnits: raw, points,
        lost: round(fullRaw - points), credentials: cs, missingPdf,
      };
    });
    const subtotal = round(items.reduce((s, i) => s + i.points, 0));
    const catTotal = cat.teto != null ? Math.min(subtotal, cat.teto) : subtotal;
    const lostByCap = round(subtotal - catTotal);
    total += catTotal;
    lost += lostByCap + items.reduce((s, i) => s + i.lost, 0);
    missing += items.reduce((s, i) => s + i.missingPdf.length, 0);
    return { categoryId: cat.id, nome: cat.nome, items, subtotal, cap: cat.teto, total: round(catTotal), lostByCap };
  });
  return { categories, total: round(total), lost: round(lost), missingPdfCount: missing };
}

const round = (n: number) => Math.round(n * 100) / 100;

const slug = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9]+/g, ' ').trim().split(' ').slice(0, 6).join(' ');

export interface ZipEntry { path: string; fileId: string; item: string; credential: string }
export interface ZipPlan { entries: ZipEntry[]; indexMd: string; indexCsv: string; missing: string[] }

/** Nomes como "1.01 - titulo curto.pdf", na ordem do barema; só os PDFs que contam. */
export function planZip(
  contest: Pick<Contest, 'rubricTitles'>, matches: TitleMatch[], creds: Credential[], files: Pick<StoredFile, 'id' | 'name'>[],
): ZipPlan {
  const credMap = new Map(creds.map((c) => [c.id, c]));
  const fileMap = new Map(files.map((f) => [f.id, f]));
  const entries: ZipEntry[] = [];
  const missing: string[] = [];
  const used = new Set<string>();
  const res = computeTitles(contest, matches, creds);
  res.categories.forEach((cat, ci) => {
    let n = 0;
    cat.items.forEach((it) => {
      // só os itens contados (respeitando max): os primeiros "units"
      it.credentials.slice(0, it.units).forEach((c) => {
        n++;
        const prefix = `${ci + 1}.${String(n).padStart(2, '0')}`;
        if (!c.fileIds.length) { missing.push(`${prefix} - ${c.titulo}`); return; }
        c.fileIds.forEach((fid, k) => {
          if (!fileMap.has(fid) || used.has(fid)) return;
          used.add(fid);
          const suffix = c.fileIds.length > 1 ? ` (${k + 1})` : '';
          entries.push({ path: `${prefix} - ${slug(c.titulo) || 'titulo'}${suffix}.pdf`, fileId: fid, item: it.descricao, credential: c.titulo });
        });
      });
    });
  });
  const indexMd = ['# Índice dos títulos', '', '| Arquivo | Item do barema | Título |', '|---|---|---|',
    ...entries.map((e) => `| ${e.path} | ${e.item} | ${e.credential} |`),
    ...(missing.length ? ['', '## Sem PDF anexado', ...missing.map((m) => `- ${m}`)] : [])].join('\n');
  const q = (s: string) => `"${s.replace(/"/g, '""')}"`;
  const indexCsv = ['arquivo,item,titulo', ...entries.map((e) => [q(e.path), q(e.item), q(e.credential)].join(','))].join('\n');
  return { entries, indexMd, indexCsv, missing };
}
