// Tipos centrais do Docente Federal. Tudo é guardado localmente (IndexedDB).

export type ID = string;

export type MaterialType =
  | 'redacao' | 'aula' | 'plano_aula' | 'experimento' | 'projeto' | 'memorial'
  | 'referencia' | 'artigo' | 'lista' | 'barema' | 'tema' | 'nota' | 'outro';

export type MaterialState = 'rascunho' | 'revisao' | 'pronto' | 'arquivado';

export type Coverage = 'direta' | 'complementar' | 'relacionada';

export interface Topic {
  id: ID;
  parentId: ID | null;
  title: string;
  order: number;
}

export interface Provenance {
  source: 'minha' | 'ia' | 'pesquisa' | 'importado';
  verified: boolean;
  note?: string;
}

export interface Material {
  id: ID;
  title: string;
  type: MaterialType;
  state: MaterialState;
  topicIds: ID[];
  body: string; // Markdown (com $...$ para equações)
  links: string[];
  fileIds: ID[];
  provenance: Provenance;
  createdAt: string;
  updatedAt: string;
}

export interface Point {
  id: ID;
  contestId: ID;
  number: number;
  title: string;
  studyDays: number;
  done: boolean;
  reviewed: boolean;
  notes: string;
  topicIds: ID[];
}

export interface PointMaterial {
  id: ID;
  pointId: ID;
  materialId: ID;
  coverage: Coverage;
}

export interface EssayItem { id: string; criterio: string; peso: number }
export interface TitleItem {
  id: string;
  descricao: string;
  pontosPorUnidade: number;
  maxItens: number | null; // máximo de itens contáveis
  tetoItem: number | null; // teto de pontos neste item
}
export interface TitleCategory {
  id: string;
  nome: string;
  teto: number | null;
  itens: TitleItem[];
}

export interface ProjectReq { exigido: boolean; itens: string[]; limitePaginas: number | null; criterios: { criterio: string; peso: number }[]; observacoes?: string }
export interface MemorialReq { exigido: boolean; itens: string[]; limitePaginas: number | null; criterios: { criterio: string; peso: number }[]; observacoes?: string }

export interface ContestDate { rotulo: string; data: string } // data ISO yyyy-mm-dd

export interface Contest {
  id: ID;
  nome: string;
  instituicao: string;
  area: string;
  edital: string;
  dates: ContestDate[];
  examDate: string | null; // yyyy-mm-dd
  examDateConfirmed: boolean;
  rubricEssay: EssayItem[];
  rubricTitles: TitleCategory[];
  projectReq: ProjectReq | null;
  memorialReq: MemorialReq | null;
  notes: string;
  createdAt: string;
}

export type CredType =
  | 'artigo' | 'congresso' | 'orientacao' | 'projeto' | 'curso' | 'docencia'
  | 'formacao' | 'experiencia' | 'premio' | 'livro' | 'patente' | 'outro';

export interface Credential {
  id: ID;
  tipo: CredType;
  titulo: string;
  ano: number | null;
  detalhes: string;
  fileIds: ID[];
  origem: 'manual' | 'lattes';
}

export interface TitleMatch {
  id: ID;
  contestId: ID;
  itemId: string; // id do TitleItem no barema
  credentialId: ID;
}

export type SectionKind = 'secao' | 'proposta' | 'memorial';

export interface Figure { id: ID; legenda: string; fileId: ID; largura?: string }

export interface Evaluation {
  id: ID;
  source: 'ia' | 'minha' | 'banca';
  perfil?: string;
  scores: Record<string, number>;
  markdown: string;
  createdAt: string;
}

export interface Section {
  id: ID;
  kind: SectionKind;
  title: string;
  body: string;
  figures: Figure[];
  parts: string[]; // para propostas: plano de trabalho, cronograma etc.
  tags: string[];
  version: number;
  evaluations: Evaluation[];
  updatedAt: string;
}

export interface SubmittedProject {
  id: ID;
  contestId: ID | null;
  titulo: string;
  nota: string;
  fileIds: ID[];
  itensAtendidos: string[];
  createdAt: string;
}

export interface LatexProject {
  id: ID;
  contestId: ID;
  kind: 'projeto' | 'memorial';
  mode: 'chapter' | 'section';
  title: string;
  author: string;
  order: ID[];
  excluded: ID[];
  macros: Record<string, string>;
  bib: string;
}

export interface StoredFile {
  id: ID;
  name: string;
  mime: string;
  size: number;
  blob: Blob;
  createdAt: string;
}

export interface Setting { key: string; value: unknown }

export interface ReadyRule { minMaterials: number; requireState: MaterialState; requireDirect: boolean }
