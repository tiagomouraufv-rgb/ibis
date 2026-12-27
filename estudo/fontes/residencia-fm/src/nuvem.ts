import { criarNuvem } from './comum/nuvem';
import { db } from './db';
import { EIXOS } from './data/conteudo';
import { SEED_EDITAIS } from './data/editais';
import { SEED_CASO, SEED_QUESTIONS } from './data/exemplos';
import { TABLES, download, exportBackup } from './lib/files';

type F = Record<string, unknown>;

export const nuvem = criarNuvem({
  app: 'Residência FM',
  banco: 'residencia-fm',
  db: () => db,
  tabelas: TABLES,
  fabrica: () => ({
    topics: EIXOS.flatMap((e, order) => [{ title: e.title, order, ref: e.ref }, ...e.topics.map(([, title], i) => ({ title, order: i }))]),
    editais: SEED_EDITAIS as unknown as F[],
    questions: SEED_QUESTIONS.map((q) => ({ ...q, fonte: 'exemplo', verificada: true })),
    casos: [{ ...SEED_CASO }],
  }),
  // os exemplos nasceram com ids diferentes em cada aparelho: o que vale é o texto
  iguais: {
    questions: (f) => (f.fonte === 'exemplo' ? String(f.enunciado) : null),
    cards: (f) => [f.deckId, f.kind, f.front, f.back].join('\n'),
    casos: (f) => (f.fonte === 'exemplo' ? String(f.titulo) : null),
  },
});
export const FAZ_BACKUP = async () => download(await exportBackup(), `residencia-fm-antes-da-nuvem-${new Date().toISOString().slice(0, 10)}.zip`);
