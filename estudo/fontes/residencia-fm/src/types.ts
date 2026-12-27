// Tipos do Residência FM. Tudo fica guardado localmente (IndexedDB).

export type Area = 'RT' | 'RD' | 'MN';
export const AREA_LABEL: Record<Area, string> = { RT: 'Radioterapia', RD: 'Radiodiagnóstico / Imagem', MN: 'Medicina Nuclear' };

export type Cobertura = 'sim' | 'nao' | '?';
export type DateKind = 'inscricao' | 'prova' | 'fase2' | 'resultado' | 'outro';

export interface EditalDate { rotulo: string; inicio: string; fim?: string | null; tipo: DateKind }

export interface ScoreVar { id: string; nome: string; max: number }

export interface BaremaItem {
  id: string;
  descricao: string;
  pontos: number; // por unidade
  unidade: 'item' | 'horas';
  horasPorUnidade?: number | null; // quando unidade = horas
  fracionario?: boolean; // horas/horasPorUnidade sem arredondar para baixo
  maxItens?: number | null;
  teto?: number | null;
  nota?: string;
}
export interface BaremaCat { id: string; nome: string; teto: number | null; itens: BaremaItem[] }

export interface ObjetivaParte { materia: string; questoes: number; pontos?: number | null }

export interface Edital {
  id: string;
  instituicao: string;
  programa: string;
  cidade: string;
  cicloIngresso: number; // ano de início do programa (ex.: 2027)
  status: 'interesse' | 'inscrito' | 'nao_vou';
  vagas: Partial<Record<Area, number>> & { observacao?: string };
  taxa?: string;
  objetiva: { questoes: number | null; alternativas: number | null; partes: ObjetivaParte[]; calculadora: boolean | null; observacao?: string } | null;
  discursiva: string | null;
  outrasEtapas: string[];
  nota: { formula: string; variaveis: ScoreVar[]; minimo?: number | null; observacao?: string } | null;
  datas: EditalDate[];
  barema: BaremaCat[];
  baremaMax: number | null;
  baremaObs?: string;
  entrevista?: string;
  cobertura: Record<string, Cobertura>; // eixoId → cobra?
  bibliografia: string[];
  fonte: string; // URL do edital
  fonteAno: string; // ex.: "edital 2027"
  notas: string;
  simulacao?: Record<string, number>;
}

export interface Topic { id: string; parentId: string | null; title: string; order: number; ref?: string }
export interface TopicNote { id: string; topicId: string; body: string; links: string[]; fileIds: string[]; updatedAt: string; studied: boolean }

export type QSource = 'prova' | 'ia' | 'minha' | 'exemplo';
export interface Question {
  id: string;
  topicId: string | null;
  enunciado: string;
  alternativas: string[];
  correta: number;
  explicacao: string;
  fonte: QSource;
  fonteRef?: string;
  verificada: boolean;
  createdAt: string;
}
export interface Attempt { id: string; questionId: string; correct: boolean; at: string; simuladoId?: string; ms?: number }

export interface Simulado {
  id: string;
  nome: string;
  editalId?: string | null;
  questionIds: string[];
  answers: Record<string, number | null>;
  modo: 'treino' | 'prova';
  tempoMin: number | null;
  startedAt: string;
  finishedAt?: string | null;
}

export interface Evaluation { id: string; source: 'ia' | 'minha'; scores: Record<string, number>; markdown: string; createdAt: string }
export interface CaseItem { texto: string; limiteLinhas: number | null; resposta: string }
export interface Caso {
  id: string;
  topicId: string | null;
  titulo: string;
  formato: string;
  enunciado: string;
  itens: CaseItem[];
  avaliacoes: Evaluation[];
  fonte: QSource;
  createdAt: string;
}

export interface Deck { id: string; nome: string; auto?: 'erros' | null; order: number }
export type CardKind = 'basic' | 'reversed' | 'cloze';
export interface Card {
  id: string;
  deckId: string;
  topicId: string | null;
  kind: CardKind;
  front: string;
  back: string;
  audioFront?: string | null; // fileId
  audioBack?: string | null;
  ttsFront?: boolean;
  ttsBack?: boolean;
  autoplay?: boolean;
  handsFree?: boolean;
  tags: string[];
  createdAt: string;
  sourceQuestionId?: string | null;
}
export interface CardState {
  id: string; // `${cardId}:${sub}`
  cardId: string;
  sub: string; // 'f', 'r' (invertido), 'c1', 'c2'...
  status: 'new' | 'learning' | 'review';
  due: number; // ms
  interval: number; // dias
  ease: number;
  reps: number;
  lapses: number;
  lastReview?: number | null;
}
export interface ReviewLog { id: string; stateId: string; at: number; rating: 0 | 1 | 2 | 3 }

export interface Credential {
  id: string;
  tipo: string;
  titulo: string;
  quantidade: number; // horas, meses ou 1
  unidade: 'item' | 'horas' | 'meses';
  ano: number | null;
  detalhes: string;
  durante_graduacao: boolean;
  fileIds: string[];
}
export interface CredMatch { id: string; editalId: string; itemId: string; credentialId: string }

export interface StoredFile { id: string; name: string; mime: string; size: number; blob: Blob; createdAt: string }
export interface Setting { key: string; value: unknown }
