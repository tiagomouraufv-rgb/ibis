import { z } from 'zod';
import { db, uid, nowIso } from '../db';
import type { Edital, BaremaCat, Topic, Question, Caso, Card, CardKind, DateKind } from '../types';
import { subsFor, newState } from './srs';

export function extractJson(text: string): unknown {
  const t = text.trim();
  const fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(t);
  const candidate = fence ? fence[1] : t;
  try { return JSON.parse(candidate); } catch { /* tenta recortar */ }
  const a = candidate.indexOf('{'), b = candidate.lastIndexOf('}');
  if (a >= 0 && b > a) return JSON.parse(candidate.slice(a, b + 1));
  throw new Error('Não encontrei um JSON válido no texto colado.');
}

const num = z.coerce.number();
const nnum = z.union([z.null(), z.coerce.number()]).optional();
const iso = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'datas no formato AAAA-MM-DD');

export const editalSections = {
  instituicao: z.string().min(1),
  programa: z.string(),
  cidade: z.string(),
  ciclo_ingresso: num.int().min(2000).max(2100),
  vagas: z.object({ RT: nnum, RD: nnum, MN: nnum, observacao: z.string().optional() }),
  taxa: z.string(),
  objetiva: z.object({
    questoes: nnum, alternativas: nnum, calculadora: z.boolean().nullable().optional(),
    partes: z.array(z.object({ materia: z.string(), questoes: num, pontos: nnum })).default([]),
    observacao: z.string().optional(),
  }).nullable(),
  discursiva: z.string().nullable(),
  outras_etapas: z.array(z.string()),
  nota_final: z.object({
    formula: z.string(), variaveis: z.array(z.object({ id: z.string().regex(/^[A-Za-z_]\w*$/), nome: z.string(), max: num })),
    minimo: nnum, observacao: z.string().optional(),
  }).nullable(),
  datas: z.array(z.object({ rotulo: z.string(), inicio: iso, fim: iso.nullable().optional(), tipo: z.enum(['inscricao', 'prova', 'fase2', 'resultado', 'outro']).catch('outro') })),
  barema: z.object({
    maximo: nnum, observacao: z.string().optional(),
    categorias: z.array(z.object({
      nome: z.string(), teto: nnum,
      itens: z.array(z.object({
        descricao: z.string(), pontos: num, unidade: z.enum(['item', 'horas']).catch('item'),
        horas_por_unidade: nnum, fracionario: z.boolean().optional(), max_itens: nnum, teto: nnum, nota: z.string().optional(),
      })),
    })),
  }),
  entrevista: z.string().nullable(),
  conteudo: z.record(z.string(), z.enum(['sim', 'nao', '?']).catch('?')),
  bibliografia: z.array(z.string()),
  fonte: z.string(),
} as const;
type SecName = keyof typeof editalSections;
export interface SecReport { name: SecName; ok: boolean; error?: string }

export function validateEditalJson(raw: unknown): { reports: SecReport[]; data: Partial<Record<SecName, unknown>> } {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const reports: SecReport[] = [];
  const data: Partial<Record<SecName, unknown>> = {};
  for (const k of Object.keys(editalSections) as SecName[]) {
    if (!(k in obj)) continue;
    const r = editalSections[k].safeParse(obj[k]);
    if (r.success) { data[k] = r.data; reports.push({ name: k, ok: true }); }
    else reports.push({ name: k, ok: false, error: r.error.issues.slice(0, 3).map((i) => `${i.path.join('.') || '(raiz)'}: ${i.message}`).join('; ') });
  }
  return { reports, data };
}

type BaremaIn = z.infer<typeof editalSections.barema>;
export function toBarema(b: BaremaIn, old: BaremaCat[] = []): BaremaCat[] {
  const norm = (s: string) => s.trim().toLowerCase();
  return b.categorias.map((c) => {
    const oc = old.find((x) => norm(x.nome) === norm(c.nome));
    return {
      id: oc?.id ?? uid(), nome: c.nome, teto: c.teto ?? null,
      itens: c.itens.map((i) => ({
        id: oc?.itens.find((x) => norm(x.descricao) === norm(i.descricao))?.id ?? uid(),
        descricao: i.descricao, pontos: i.pontos, unidade: i.unidade, horasPorUnidade: i.horas_por_unidade ?? null,
        fracionario: i.fracionario ?? false, maxItens: i.max_itens ?? null, teto: i.teto ?? null, nota: i.nota,
      })),
    };
  });
}

/** Cria ou atualiza um edital. Não destrutivo: só as seções presentes são substituídas. */
export async function importEdital(data: Partial<Record<SecName, unknown>>, editalId?: string): Promise<string> {
  const d = data as { [K in SecName]?: z.infer<(typeof editalSections)[K]> };
  let e = editalId ? await db.editais.get(editalId) : undefined;
  if (!e) {
    if (!d.instituicao) throw new Error('O JSON precisa ter "instituicao" para criar um edital novo.');
    e = {
      id: uid(), instituicao: d.instituicao, programa: 'Física Médica', cidade: '', cicloIngresso: new Date().getFullYear() + 1,
      status: 'interesse', vagas: {}, objetiva: null, discursiva: null, outrasEtapas: [], nota: null, datas: [], barema: [], baremaMax: null,
      cobertura: {}, bibliografia: [], fonte: '', fonteAno: '', notas: '',
    };
  }
  if (d.instituicao) e.instituicao = d.instituicao;
  if (d.programa != null) e.programa = d.programa;
  if (d.cidade != null) e.cidade = d.cidade;
  if (d.ciclo_ingresso) { e.cicloIngresso = d.ciclo_ingresso; e.fonteAno = `edital ${d.ciclo_ingresso}`; }
  if (d.vagas) {
    const v: Edital['vagas'] = {};
    (['RT', 'RD', 'MN'] as const).forEach((a) => { const n = d.vagas![a]; if (n != null) v[a] = n; });
    if (d.vagas.observacao) v.observacao = d.vagas.observacao;
    e.vagas = v;
  }
  if (d.taxa != null) e.taxa = d.taxa;
  if (d.objetiva !== undefined) e.objetiva = d.objetiva ? { questoes: d.objetiva.questoes ?? null, alternativas: d.objetiva.alternativas ?? null, calculadora: d.objetiva.calculadora ?? null, partes: d.objetiva.partes.map((p) => ({ materia: p.materia, questoes: p.questoes, pontos: p.pontos ?? null })), observacao: d.objetiva.observacao } : null;
  if (d.discursiva !== undefined) e.discursiva = d.discursiva;
  if (d.outras_etapas) e.outrasEtapas = d.outras_etapas;
  if (d.nota_final !== undefined) e.nota = d.nota_final ? { formula: d.nota_final.formula, variaveis: d.nota_final.variaveis, minimo: d.nota_final.minimo ?? null, observacao: d.nota_final.observacao } : null;
  if (d.datas) e.datas = d.datas.map((x) => ({ rotulo: x.rotulo, inicio: x.inicio, fim: x.fim ?? null, tipo: x.tipo as DateKind }));
  if (d.barema) { e.barema = toBarema(d.barema, e.barema); e.baremaMax = d.barema.maximo ?? null; e.baremaObs = d.barema.observacao; }
  if (d.entrevista !== undefined) e.entrevista = d.entrevista ?? undefined;
  if (d.conteudo) e.cobertura = { ...e.cobertura, ...d.conteudo };
  if (d.bibliografia) e.bibliografia = d.bibliografia;
  if (d.fonte != null) e.fonte = d.fonte;
  await db.editais.put(e);
  return e.id;
}

// ---------- Questões ----------
const qItem = z.object({
  enunciado: z.string().min(1),
  alternativas: z.array(z.string().min(1)).min(2).max(6),
  correta: z.union([z.coerce.number().int(), z.string().regex(/^[A-Fa-f]$/, 'use a letra A–F')]),
  explicacao: z.string().default(''),
  topico: z.string().optional(),
  fonte: z.enum(['ia', 'prova', 'minha']).catch('ia'),
  fonte_ref: z.string().optional(),
});
const qSchema = z.object({ questoes: z.array(z.unknown()).min(1, 'a lista "questoes" está vazia') });

export function matchTopic(name: string | undefined, topics: Topic[]): string | null {
  if (!name) return null;
  const n = name.trim().toLowerCase();
  const byId = topics.find((t) => t.id === name);
  if (byId) return byId.id;
  const exact = topics.find((t) => t.title.toLowerCase() === n);
  if (exact) return exact.id;
  const last = n.split('›').pop()!.trim();
  const part = topics.filter((t) => t.parentId).find((t) => t.title.toLowerCase().includes(last) || last.includes(t.title.toLowerCase()));
  return part?.id ?? null;
}

export function parseQuestions(text: string, topics: Topic[], fallbackTopic: string | null): { questions: Question[]; errors: string[] } {
  const r = qSchema.safeParse(extractJson(text));
  if (!r.success) throw new Error(r.error.issues.slice(0, 3).map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
  const errors: string[] = [];
  const questions: Question[] = [];
  r.data.questoes.forEach((item, i) => {
    const pq = qItem.safeParse(item);
    if (!pq.success) { errors.push(`Questão ${i + 1} ignorada (${pq.error.issues.map((x) => `${x.path.join('.')}: ${x.message}`).join('; ')}).`); return; }
    const q = pq.data;
    const correta = typeof q.correta === 'string' ? q.correta.toUpperCase().charCodeAt(0) - 65 : q.correta;
    if (correta < 0 || correta >= q.alternativas.length) { errors.push(`Questão ${i + 1} ignorada (alternativa correta fora da lista).`); return; }
    questions.push({
      id: uid(), topicId: matchTopic(q.topico, topics) ?? fallbackTopic, enunciado: q.enunciado, alternativas: q.alternativas, correta,
      explicacao: q.explicacao, fonte: q.fonte, fonteRef: q.fonte_ref, verificada: q.fonte === 'minha', createdAt: nowIso(),
    });
  });
  return { questions, errors };
}

// ---------- Casos discursivos ----------
const casoSchema = z.object({
  casos: z.array(z.object({
    titulo: z.string(), enunciado: z.string(), formato: z.string().default('livre'), topico: z.string().optional(),
    itens: z.array(z.object({ texto: z.string(), limite_linhas: nnum })).min(1),
  })),
});
export function parseCasos(text: string, topics: Topic[], fallbackTopic: string | null): Caso[] {
  const r = casoSchema.parse(extractJson(text));
  return r.casos.map((c) => ({
    id: uid(), topicId: matchTopic(c.topico, topics) ?? fallbackTopic, titulo: c.titulo, formato: c.formato, enunciado: c.enunciado,
    itens: c.itens.map((i) => ({ texto: i.texto, limiteLinhas: i.limite_linhas ?? null, resposta: '' })), avaliacoes: [], fonte: 'ia', createdAt: nowIso(),
  }));
}

// ---------- Cartões: Anki (texto) e CSV ----------
function htmlToText(s: string): string {
  return s.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(div|p)>/gi, '\n').replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();
}

function splitCsvLine(line: string, sep: string): string[] {
  const out: string[] = []; let cur = ''; let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === '"' && line[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"') q = true;
    else if (c === sep) { out.push(cur); cur = ''; }
    else cur += c;
  }
  out.push(cur);
  return out;
}

export interface ParsedCard { front: string; back: string; tags: string[]; kind: CardKind }

/** Lê o texto exportado pelo Anki ("Notes in Plain Text", tabulação) ou CSV (; ou ,). */
export function parseCardText(text: string): ParsedCard[] {
  const lines = text.replace(/\r/g, '').split('\n');
  let sep = '\t'; let html = true; let tagsCol: number | null = null;
  const body: string[] = [];
  for (const l of lines) {
    if (l.startsWith('#')) {
      const m = /^#(\w+):(.*)$/.exec(l);
      if (m) {
        if (m[1] === 'separator') sep = ({ tab: '\t', comma: ',', semicolon: ';', pipe: '|', space: ' ' } as Record<string, string>)[m[2].trim().toLowerCase()] ?? m[2];
        if (m[1] === 'html') html = m[2].trim() === 'true';
        if (m[1] === 'tags column') tagsCol = Number(m[2]) - 1;
      }
      continue;
    }
    if (l.trim()) body.push(l);
  }
  if (!text.includes('#separator') && body.length && !body[0].includes('\t')) sep = body[0].includes(';') ? ';' : ',';
  return body.map((l) => {
    const cols = splitCsvLine(l, sep).map((c) => (html ? htmlToText(c) : c.trim()));
    const front = cols[0] ?? '';
    const back = cols[1] ?? '';
    const tagStr = tagsCol != null ? cols[tagsCol] ?? '' : cols[2] ?? '';
    const kind: CardKind = /\{\{c\d+::/.test(front) ? 'cloze' : 'basic';
    return { front, back, tags: tagStr.split(/\s+/).filter(Boolean), kind };
  }).filter((c) => c.front);
}

const aiCards = z.object({ cartoes: z.array(z.object({ frente: z.string().min(1), verso: z.string().default(''), tipo: z.enum(['basic', 'reversed', 'cloze']).catch('basic') })) });
export function parseAiCards(text: string): ParsedCard[] {
  return aiCards.parse(extractJson(text)).cartoes.map((c) => ({ front: c.frente, back: c.verso, tags: [], kind: c.tipo }));
}

export function exportCardsText(cards: Pick<Card, 'front' | 'back' | 'tags'>[]): string {
  const esc = (s: string) => s.replace(/\t/g, ' ').replace(/\n/g, '<br>');
  return ['#separator:tab', '#html:true', '#tags column:3', ...cards.map((c) => [esc(c.front), esc(c.back), c.tags.join(' ')].join('\t'))].join('\n');
}

/** Grava cartões e cria seus estados de revisão. */
export async function addCards(deckId: string, topicId: string | null, parsed: ParsedCard[], extra: Partial<Card> = {}): Promise<Card[]> {
  const now = Date.now();
  const cards: Card[] = parsed.map((p) => ({ id: uid(), deckId, topicId, kind: p.kind, front: p.front, back: p.back, tags: p.tags, createdAt: nowIso(), ...extra }));
  const states = cards.flatMap((c) => subsFor(c).map((s) => newState(c.id, s, now)));
  await db.transaction('rw', db.cards, db.cardStates, async () => { await db.cards.bulkPut(cards); await db.cardStates.bulkPut(states); });
  return cards;
}

/** Ao editar um cartão (ex.: novas lacunas), cria estados que faltam e remove os que sobraram. */
export async function syncCardStates(card: Card) {
  const want = new Set(subsFor(card));
  const have = await db.cardStates.where('cardId').equals(card.id).toArray();
  const now = Date.now();
  const toAdd = [...want].filter((s) => !have.some((h) => h.sub === s)).map((s) => newState(card.id, s, now));
  const toDel = have.filter((h) => !want.has(h.sub)).map((h) => h.id);
  await db.cardStates.bulkPut(toAdd);
  await db.cardStates.bulkDelete(toDel);
}

export async function deleteCard(cardId: string) {
  await db.transaction('rw', db.cards, db.cardStates, async () => {
    await db.cardStates.where('cardId').equals(cardId).delete();
    await db.cards.delete(cardId);
  });
}

// ---------- Simulado completo gerado pela IA ----------
const simSchema = z.object({
  simulado: z.object({
    nome: z.string().min(1),
    edital_id: z.string().optional().nullable(),
    tempo_min: nnum,
    modo: z.enum(['treino', 'prova']).catch('prova'),
  }),
  questoes: z.array(z.unknown()).min(1),
});

export interface ParsedSimulado { nome: string; editalId: string | null; tempoMin: number | null; modo: 'treino' | 'prova'; questions: Question[]; errors: string[] }

export function parseSimulado(text: string, topics: Topic[], editalIds: string[] = []): ParsedSimulado {
  const raw = extractJson(text);
  const r = simSchema.safeParse(raw);
  if (!r.success) throw new Error('Simulado inválido: ' + r.error.issues.slice(0, 3).map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
  const { questions, errors } = parseQuestions(JSON.stringify({ questoes: r.data.questoes }), topics, null);
  if (!questions.length) throw new Error('Nenhuma questão válida no simulado. ' + errors.join(' '));
  const eid = r.data.simulado.edital_id && editalIds.includes(r.data.simulado.edital_id) ? r.data.simulado.edital_id : null;
  return { nome: r.data.simulado.nome, editalId: eid, tempoMin: r.data.simulado.tempo_min ?? null, modo: r.data.simulado.modo, questions, errors };
}

export type ImportKind = 'edital' | 'simulado' | 'questoes' | 'casos' | 'cartoes';
export const KIND_LABEL: Record<ImportKind, string> = { edital: 'edital', simulado: 'simulado', questoes: 'questões', casos: 'casos discursivos', cartoes: 'cartões' };

/** Descobre o que a IA devolveu olhando as chaves do JSON. */
export function detectKind(raw: unknown): ImportKind | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  if ('simulado' in o && 'questoes' in o) return 'simulado';
  if ('questoes' in o) return 'questoes';
  if ('casos' in o) return 'casos';
  if ('cartoes' in o) return 'cartoes';
  if ('instituicao' in o || 'barema' in o || 'nota_final' in o || 'datas' in o) return 'edital';
  return null;
}

export interface ImportResult { kind: ImportKind; message: string; simuladoId?: string; editalId?: string }

/** Importa qualquer JSON devolvido pelos prompts do app. */
export async function importAny(text: string, opts: { deckId: string; fallbackTopic?: string | null }): Promise<ImportResult> {
  const raw = extractJson(text);
  const kind = detectKind(raw);
  if (!kind) throw new Error('Não reconheci o conteúdo. Use um dos prompts do app (edital, questões, simulado, caso ou cartões).');
  const topics = await db.topics.toArray();
  const json = JSON.stringify(raw);
  if (kind === 'edital') {
    const v = validateEditalJson(raw);
    if (!v.reports.some((r) => r.ok)) throw new Error('Nenhuma seção válida do edital: ' + v.reports.map((r) => `${r.name}: ${r.error}`).join('; '));
    const id = await importEdital(v.data);
    const bad = v.reports.filter((r) => !r.ok);
    return { kind, editalId: id, message: `Edital importado (${v.reports.filter((r) => r.ok).length} seções).${bad.length ? ` Ignoradas por erro: ${bad.map((b) => b.name).join(', ')}.` : ''}` };
  }
  if (kind === 'simulado') {
    const editais = (await db.editais.toCollection().primaryKeys()) as string[];
    const s = parseSimulado(json, topics, editais);
    const id = uid();
    await db.transaction('rw', db.questions, db.simulados, async () => {
      await db.questions.bulkPut(s.questions);
      await db.simulados.put({ id, nome: s.nome, editalId: s.editalId, questionIds: s.questions.map((q) => q.id), answers: {}, modo: s.modo, tempoMin: s.tempoMin, startedAt: '' }); // o relógio começa quando você abrir
    });
    return { kind, simuladoId: id, message: `Simulado “${s.nome}” criado com ${s.questions.length} questões (também guardadas no banco).${s.errors.length ? ' ' + s.errors.join(' ') : ''}` };
  }
  if (kind === 'questoes') {
    const r = parseQuestions(json, topics, opts.fallbackTopic ?? null);
    await db.questions.bulkPut(r.questions);
    return { kind, message: `${r.questions.length} questão(ões) adicionada(s) ao banco.${r.errors.length ? ' ' + r.errors.join(' ') : ''}` };
  }
  if (kind === 'casos') {
    const c = parseCasos(json, topics, opts.fallbackTopic ?? null);
    await db.casos.bulkPut(c);
    return { kind, message: `${c.length} caso(s) adicionado(s) em Discursiva.` };
  }
  const cards = await addCards(opts.deckId, opts.fallbackTopic ?? null, parseAiCards(json));
  return { kind, message: `${cards.length} cartão(ões) adicionado(s).` };
}
