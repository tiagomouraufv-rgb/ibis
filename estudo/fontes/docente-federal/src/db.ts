import Dexie, { type Table } from 'dexie';
import type {
  Topic, Material, Contest, Point, PointMaterial, Credential, TitleMatch,
  Section, SubmittedProject, LatexProject, StoredFile, Setting, ReadyRule,
} from './types';

export class AppDB extends Dexie {
  topics!: Table<Topic, string>;
  materials!: Table<Material, string>;
  contests!: Table<Contest, string>;
  points!: Table<Point, string>;
  pointMaterials!: Table<PointMaterial, string>;
  credentials!: Table<Credential, string>;
  titleMatches!: Table<TitleMatch, string>;
  sections!: Table<Section, string>;
  projects!: Table<SubmittedProject, string>;
  latex!: Table<LatexProject, string>;
  files!: Table<StoredFile, string>;
  settings!: Table<Setting, string>;

  constructor(name = 'docente-federal') {
    super(name);
    this.version(1).stores({
      topics: 'id, parentId',
      materials: 'id, type, state, updatedAt',
      contests: 'id, examDate',
      points: 'id, contestId',
      pointMaterials: 'id, pointId, materialId',
      credentials: 'id, tipo',
      titleMatches: 'id, contestId, credentialId',
      sections: 'id, kind',
      projects: 'id, contestId',
      latex: 'id, contestId',
      files: 'id',
      settings: 'key',
    });
  }
}

export let db = new AppDB();

/** Usado nos testes para isolar o banco. */
export function useTestDb(name: string) {
  db = new AppDB(name);
  return db;
}

export const uid = () =>
  (globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36));

export const nowIso = () => new Date().toISOString();

export const DEFAULT_RULE: ReadyRule = { minMaterials: 1, requireState: 'pronto', requireDirect: true };

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const s = await db.settings.get(key);
  return (s ? (s.value as T) : fallback);
}
export async function setSetting(key: string, value: unknown) {
  await db.settings.put({ key, value });
}

export async function saveFile(file: File | Blob, name?: string): Promise<StoredFile> {
  const f: StoredFile = {
    id: uid(),
    name: name ?? (file as File).name ?? 'arquivo',
    mime: file.type || 'application/octet-stream',
    size: file.size,
    blob: file,
    createdAt: nowIso(),
  };
  await db.files.put(f);
  return f;
}
