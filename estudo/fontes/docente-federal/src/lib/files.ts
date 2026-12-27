import JSZip from 'jszip';
import { PDFDocument } from 'pdf-lib';
import { db, uid, nowIso } from '../db';
import type { ZipPlan } from './titulos';

export function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export async function buildTitlesZip(plan: ZipPlan): Promise<Blob> {
  const zip = new JSZip();
  for (const e of plan.entries) {
    const f = await db.files.get(e.fileId);
    if (f) zip.file(e.path, f.blob);
  }
  zip.file('indice.md', plan.indexMd);
  zip.file('indice.csv', plan.indexCsv);
  return zip.generateAsync({ type: 'blob' });
}

/** Junta PDFs na ordem dada. Arquivos que não são PDF válidos são pulados e listados. */
export async function mergePdfs(blobs: { name: string; blob: Blob }[]): Promise<{ blob: Blob; skipped: string[] }> {
  const out = await PDFDocument.create();
  const skipped: string[] = [];
  for (const b of blobs) {
    try {
      const src = await PDFDocument.load(await b.blob.arrayBuffer(), { ignoreEncryption: false });
      const pages = await out.copyPages(src, src.getPageIndices());
      pages.forEach((p) => out.addPage(p));
    } catch { skipped.push(b.name); }
  }
  const bytes = await out.save();
  return { blob: new Blob([bytes as BlobPart], { type: 'application/pdf' }), skipped };
}

// ---------- Backup completo ----------
export const TABLES = ['topics', 'materials', 'contests', 'points', 'pointMaterials', 'credentials', 'titleMatches', 'sections', 'projects', 'latex', 'settings'] as const;

export async function exportBackup(): Promise<Blob> {
  const zip = new JSZip();
  const meta = { app: 'docente-federal', version: 1, exportedAt: nowIso() };
  zip.file('meta.json', JSON.stringify(meta, null, 2));
  for (const t of TABLES) zip.file(`data/${t}.json`, JSON.stringify(await (db as unknown as Record<string, { toArray(): Promise<unknown[]> }>)[t].toArray()));
  const files = await db.files.toArray();
  zip.file('data/files.json', JSON.stringify(files.map(({ blob: _b, ...rest }) => rest)));
  for (const f of files) zip.file(`files/${f.id}`, f.blob);
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' });
}

export async function importBackup(blob: Blob | ArrayBuffer): Promise<{ counts: Record<string, number> }> {
  const zip = await JSZip.loadAsync(blob);
  const metaRaw = zip.file('meta.json');
  if (!metaRaw) throw new Error('Arquivo inválido: não é um backup do Docente Federal.');
  const meta = JSON.parse(await metaRaw.async('string'));
  if (meta.app !== 'docente-federal') throw new Error('Arquivo inválido: não é um backup do Docente Federal.');
  const counts: Record<string, number> = {};
  for (const t of TABLES) {
    const f = zip.file(`data/${t}.json`);
    if (!f) continue;
    const rows = JSON.parse(await f.async('string'));
    // mescla por id (não apaga o que já existe)
    await (db as unknown as Record<string, { bulkPut(r: unknown[]): Promise<unknown> }>)[t].bulkPut(rows);
    counts[t] = rows.length;
  }
  const fl = zip.file('data/files.json');
  if (fl) {
    const metas = JSON.parse(await fl.async('string')) as { id: string; name: string; mime: string; size: number; createdAt: string }[];
    for (const m of metas) {
      const entry = zip.file(`files/${m.id}`);
      if (!entry) continue;
      const data = await entry.async('arraybuffer');
      await db.files.put({ ...m, blob: new Blob([data], { type: m.mime }) });
    }
    counts.files = metas.length;
  }
  return { counts };
}

export { uid };
