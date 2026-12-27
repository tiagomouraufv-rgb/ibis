import { db, uid } from './db';
import type { Topic } from './types';

// Árvore inicial de Física (editável pelo usuário na Biblioteca).
export const PHYSICS_TREE: Record<string, string[]> = {
  'Mecânica clássica': ['Cinemática e dinâmica', 'Leis de conservação', 'Mecânica lagrangiana e hamiltoniana', 'Oscilações', 'Corpo rígido', 'Gravitação'],
  'Eletromagnetismo': ['Eletrostática', 'Magnetostática', 'Equações de Maxwell', 'Ondas eletromagnéticas', 'Eletrodinâmica relativística'],
  'Termodinâmica e Mecânica Estatística': ['Leis da termodinâmica', 'Ensembles', 'Gases quânticos', 'Transições de fase'],
  'Mecânica quântica': ['Postulados e formalismo', 'Oscilador harmônico', 'Momento angular e spin', 'Teoria de perturbação', 'Espalhamento', 'Átomo de hidrogênio'],
  'Óptica': ['Óptica geométrica', 'Óptica ondulatória', 'Interferência e difração', 'Óptica de Fourier', 'Holografia', 'Pinças ópticas', 'Interação luz-matéria'],
  'Física da matéria condensada': ['Estrutura cristalina', 'Bandas de energia', 'Semicondutores', 'Supercondutividade', 'Magnetismo'],
  'Física moderna e relatividade': ['Relatividade restrita', 'Relatividade geral', 'Física atômica', 'Física nuclear', 'Partículas elementares'],
  'Métodos matemáticos': ['Álgebra linear', 'Equações diferenciais', 'Análise complexa', 'Transformadas de Fourier'],
  'Ensino de Física': ['Metodologias ativas', 'Experimentação', 'Avaliação', 'História e epistemologia'],
};

export async function seedTopicsIfEmpty(): Promise<void> {
  if ((await db.topics.count()) > 0) return;
  const rows: Topic[] = [];
  let order = 0;
  for (const [parent, children] of Object.entries(PHYSICS_TREE)) {
    const pid = uid();
    rows.push({ id: pid, parentId: null, title: parent, order: order++ });
    children.forEach((c, i) => rows.push({ id: uid(), parentId: pid, title: c, order: i }));
  }
  await db.topics.bulkPut(rows);
}
