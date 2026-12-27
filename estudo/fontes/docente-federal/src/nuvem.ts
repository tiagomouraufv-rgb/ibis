import { criarNuvem } from './comum/nuvem';
import { db } from './db';
import { PHYSICS_TREE } from './seed';
import { TABLES, download, exportBackup } from './lib/files';

const arvore = Object.entries(PHYSICS_TREE).flatMap(([t, fs], i) => [{ title: t, order: i }, ...fs.map((title, order) => ({ title, order }))]);

export const nuvem = criarNuvem({
  app: 'Docente Federal',
  banco: 'docente-federal',
  db: () => db,
  tabelas: TABLES,
  fabrica: () => ({ topics: arvore }),
  // cada aparelho criou a árvore de temas com ids próprios: o que vale é o nome, dentro do mesmo tema-pai
  iguais: { topics: (f, todas) => (f.parentId ? String(todas.get(String(f.parentId))?.title) : '') + ' › ' + String(f.title) },
});
export const FAZ_BACKUP = async () => download(await exportBackup(), `docente-federal-antes-da-nuvem-${new Date().toISOString().slice(0, 10)}.zip`);
