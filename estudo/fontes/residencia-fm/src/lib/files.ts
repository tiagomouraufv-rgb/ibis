import JSZip from 'jszip';
import { db, nowIso } from '../db';

export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export const safeName = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w.-]+/g, '_').slice(0, 60);

export const TABLES = ['editais', 'topics', 'notes', 'questions', 'attempts', 'simulados', 'casos', 'decks', 'cards', 'cardStates', 'reviewLogs', 'credentials', 'credMatches', 'settings'] as const;
type AnyTable = { toArray(): Promise<unknown[]>; bulkPut(r: unknown[]): Promise<unknown> };
const T = (name: string) => (db as unknown as Record<string, AnyTable>)[name];

export async function exportBackup(): Promise<Blob> {
  const zip = new JSZip();
  zip.file('meta.json', JSON.stringify({ app: 'residencia-fm', version: 1, exportedAt: nowIso() }, null, 2));
  for (const t of TABLES) zip.file(`data/${t}.json`, JSON.stringify(await T(t).toArray()));
  const files = await db.files.toArray();
  zip.file('data/files.json', JSON.stringify(files.map(({ blob: _b, ...rest }) => rest)));
  for (const f of files) zip.file(`files/${f.id}`, f.blob);
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
}

export async function importBackup(blob: Blob | ArrayBuffer): Promise<Record<string, number>> {
  const zip = await JSZip.loadAsync(blob);
  const metaRaw = zip.file('meta.json');
  const meta = metaRaw ? JSON.parse(await metaRaw.async('string')) : null;
  if (!meta || meta.app !== 'residencia-fm') throw new Error('Arquivo inválido: não é um backup do Residência FM.');
  const counts: Record<string, number> = {};
  for (const t of TABLES) {
    const f = zip.file(`data/${t}.json`);
    if (!f) continue;
    const rows = JSON.parse(await f.async('string'));
    await T(t).bulkPut(rows); // mescla por id; não apaga nada
    counts[t] = rows.length;
  }
  const fl = zip.file('data/files.json');
  if (fl) {
    const metas = JSON.parse(await fl.async('string')) as { id: string; name: string; mime: string; size: number; createdAt: string }[];
    for (const m of metas) {
      const entry = zip.file(`files/${m.id}`);
      if (!entry) continue;
      await db.files.put({ ...m, blob: new Blob([await entry.async('arraybuffer')], { type: m.mime }) });
    }
    counts.files = metas.length;
  }
  return counts;
}

/** ZIP com os comprovantes associados a um barema, renomeados na ordem dos itens. */
export async function buildProofZip(entries: { path: string; fileId: string }[], index: string): Promise<Blob> {
  const zip = new JSZip();
  for (const e of entries) { const f = await db.files.get(e.fileId); if (f) zip.file(e.path, f.blob); }
  zip.file('indice.md', index);
  return zip.generateAsync({ type: 'blob' });
}
