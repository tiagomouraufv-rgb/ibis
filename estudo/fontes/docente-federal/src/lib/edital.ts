import { z } from 'zod';
import { db, uid, nowIso } from '../db';
import { deriveExamDate } from './dates';
import type { Contest, Point, TitleCategory, EssayItem, ProjectReq, MemorialReq } from '../types';

const num = z.coerce.number();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'use AAAA-MM-DD');

export const sectionSchemas = {
  concurso: z.object({
    nome: z.string().min(1), instituicao: z.string().default(''), area: z.string().default(''), edital: z.string().default(''),
  }),
  datas: z.array(z.object({ rotulo: z.string(), data: isoDate })),
  pontos: z.array(z.object({
    numero: num.int().positive(), titulo: z.string().min(1), dias_estudo_sugeridos: num.nonnegative().default(1),
  })),
  barema_redacao: z.array(z.object({ criterio: z.string(), peso: num })),
  barema_titulos: z.object({
    categorias: z.array(z.object({
      nome: z.string(), teto: num.nullable().optional(),
      itens: z.array(z.object({
        descricao: z.string(), pontos_por_unidade: num,
        max_itens: num.nullable().optional(), teto: num.nullable().optional(),
      })),
    })),
  }),
  projeto: z.object({
    exigido: z.boolean().default(true), itens: z.array(z.string()).default([]),
    limite_paginas: num.nullable().optional(),
    criterios: z.array(z.object({ criterio: z.string(), peso: num })).default([]),
    observacoes: z.string().optional(),
  }),
  memorial: z.object({
    exigido: z.boolean().default(true), itens: z.array(z.string()).default([]),
    limite_paginas: num.nullable().optional(),
    criterios: z.array(z.object({ criterio: z.string(), peso: num })).default([]),
    observacoes: z.string().optional(),
  }),
} as const;

export type SectionName = keyof typeof sectionSchemas;
export const SECTION_NAMES = Object.keys(sectionSchemas) as SectionName[];

/** Extrai o JSON de uma resposta colada (aceita cercas ```json e texto em volta). */
export function extractJson(text: string): unknown {
  const t = text.trim();
  const fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(t);
  const candidate = fence ? fence[1] : t;
  try { return JSON.parse(candidate); } catch { /* tenta recortar */ }
  const a = candidate.indexOf('{'), b = candidate.lastIndexOf('}');
  if (a >= 0 && b > a) return JSON.parse(candidate.slice(a, b + 1));
  throw new Error('Não encontrei um JSON válido no texto colado.');
}

export interface SectionReport { name: SectionName; ok: boolean; error?: string; summary?: string }
export interface Validated { reports: SectionReport[]; data: Partial<{ [K in SectionName]: z.infer<(typeof sectionSchemas)[K]> }> }

/** Valida cada seção separadamente: uma seção ruim não derruba as outras. */
export function validateEdital(raw: unknown): Validated {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const reports: SectionReport[] = [];
  const data: Record<string, unknown> = {};
  for (const name of SECTION_NAMES) {
    if (!(name in obj)) continue;
    const r = sectionSchemas[name].safeParse(obj[name]);
    if (r.success) {
      data[name] = r.data;
      const v = r.data as unknown;
      const summary = Array.isArray(v) ? `${v.length} item(ns)` : name === 'barema_titulos' ? `${(v as { categorias: unknown[] }).categorias.length} categoria(s)` : 'ok';
      reports.push({ name, ok: true, summary });
    } else {
      reports.push({ name, ok: false, error: r.error.issues.slice(0, 3).map((i) => `${i.path.join('.') || '(raiz)'}: ${i.message}`).join('; ') });
    }
  }
  return { reports, data: data as Validated['data'] };
}

const toEssay = (a: { criterio: string; peso: number }[]): EssayItem[] => a.map((x) => ({ id: uid(), criterio: x.criterio, peso: x.peso }));
// Mantém os ids de categorias/itens já existentes (mesmo nome/descrição) para não perder associações de títulos.
const toTitles = (b: NonNullable<Validated['data']['barema_titulos']>, old: TitleCategory[] = []): TitleCategory[] =>
  b.categorias.map((c) => {
    const oc = old.find((x) => x.nome.trim().toLowerCase() === c.nome.trim().toLowerCase());
    return {
      id: oc?.id ?? uid(), nome: c.nome, teto: c.teto ?? null,
      itens: c.itens.map((i) => {
        const oi = oc?.itens.find((x) => x.descricao.trim().toLowerCase() === i.descricao.trim().toLowerCase());
        return { id: oi?.id ?? uid(), descricao: i.descricao, pontosPorUnidade: i.pontos_por_unidade, maxItens: i.max_itens ?? null, tetoItem: i.teto ?? null };
      }),
    };
  });
const toReq = (p: NonNullable<Validated['data']['projeto']>): ProjectReq & MemorialReq => ({
  exigido: p.exigido, itens: p.itens, limitePaginas: p.limite_paginas ?? null,
  criterios: p.criterios, observacoes: p.observacoes,
});

/**
 * Importa seções validadas. Não destrutivo: com contestId existente, só substitui as
 * seções presentes; os pontos são mesclados por número (mantém feito/revisado/notas).
 */
export async function importEdital(v: Validated, contestId?: string): Promise<string> {
  const d = v.data;
  let c: Contest | undefined = contestId ? await db.contests.get(contestId) : undefined;
  if (!c) {
    if (!d.concurso) throw new Error('A seção "concurso" é necessária para criar um novo concurso.');
    c = {
      id: uid(), nome: d.concurso.nome, instituicao: d.concurso.instituicao, area: d.concurso.area, edital: d.concurso.edital,
      dates: [], examDate: null, examDateConfirmed: false, rubricEssay: [], rubricTitles: [],
      projectReq: null, memorialReq: null, notes: '', createdAt: nowIso(),
    };
  } else if (d.concurso) {
    Object.assign(c, { nome: d.concurso.nome, instituicao: d.concurso.instituicao, area: d.concurso.area, edital: d.concurso.edital });
  }
  if (d.datas) {
    c.dates = d.datas;
    if (!c.examDateConfirmed) c.examDate = deriveExamDate(d.datas);
  }
  if (d.barema_redacao) c.rubricEssay = toEssay(d.barema_redacao);
  if (d.barema_titulos) c.rubricTitles = toTitles(d.barema_titulos, c.rubricTitles);
  if (d.projeto) c.projectReq = toReq(d.projeto);
  if (d.memorial) c.memorialReq = toReq(d.memorial);
  await db.contests.put(c);

  if (d.pontos) {
    const existing = await db.points.where('contestId').equals(c.id).toArray();
    const byNum = new Map(existing.map((p) => [p.number, p]));
    const rows: Point[] = d.pontos.map((p) => {
      const old = byNum.get(p.numero);
      return old
        ? { ...old, title: p.titulo, studyDays: p.dias_estudo_sugeridos }
        : { id: uid(), contestId: c!.id, number: p.numero, title: p.titulo, studyDays: p.dias_estudo_sugeridos, done: false, reviewed: false, notes: '', topicIds: [] };
    });
    await db.points.bulkPut(rows);
  }
  return c.id;
}
