import Dexie, { type Table } from 'dexie';
import type {
  Edital, Topic, TopicNote, Question, Attempt, Simulado, Caso, Deck, Card, CardState, ReviewLog,
  Credential, CredMatch, StoredFile, Setting,
} from './types';

export class AppDB extends Dexie {
  editais!: Table<Edital, string>;
  topics!: Table<Topic, string>;
  notes!: Table<TopicNote, string>;
  questions!: Table<Question, string>;
  attempts!: Table<Attempt, string>;
  simulados!: Table<Simulado, string>;
  casos!: Table<Caso, string>;
  decks!: Table<Deck, string>;
  cards!: Table<Card, string>;
  cardStates!: Table<CardState, string>;
  reviewLogs!: Table<ReviewLog, string>;
  credentials!: Table<Credential, string>;
  credMatches!: Table<CredMatch, string>;
  files!: Table<StoredFile, string>;
  settings!: Table<Setting, string>;

  constructor(name = 'residencia-fm') {
    super(name);
    this.version(1).stores({
      editais: 'id, cicloIngresso',
      topics: 'id, parentId',
      notes: 'id, topicId',
      questions: 'id, topicId, fonte',
      attempts: 'id, questionId, at, simuladoId',
      simulados: 'id, startedAt',
      casos: 'id, topicId',
      decks: 'id, order',
      cards: 'id, deckId, topicId, sourceQuestionId',
      cardStates: 'id, cardId, due, status',
      reviewLogs: 'id, stateId, at',
      credentials: 'id, tipo',
      credMatches: 'id, editalId, credentialId',
      files: 'id',
      settings: 'key',
    });
  }
}

export let db = new AppDB();
export function useTestDb(name: string) { db = new AppDB(name); return db; }

export const uid = () => (globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36));
export const nowIso = () => new Date().toISOString();

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const s = await db.settings.get(key);
  return s ? (s.value as T) : fallback;
}
export async function setSetting(key: string, value: unknown) { await db.settings.put({ key, value }); }

export async function saveFile(file: Blob, name?: string): Promise<StoredFile> {
  const f: StoredFile = {
    id: uid(), name: name ?? (file as File).name ?? 'arquivo', mime: file.type || 'application/octet-stream',
    size: file.size, blob: file, createdAt: nowIso(),
  };
  await db.files.put(f);
  return f;
}

export const DEFAULTS = { newPerDay: 15, cicloAtual: 2027, ttsRate: 1, handsFreePause: 6 };
