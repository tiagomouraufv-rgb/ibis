// Sincronização dos apps de estudo (Docente Federal e Residência FM) pelo Dr Cloud. Opcional e desligada de início.
//
// Cada aparelho grava só o próprio arquivo, d1-<aparelho>.json, com todas as fichas que conhece: { tabela: { id: [hora, ficha ou null] } }.
// null = apagada. Ao sincronizar, lê os arquivos dos outros e, ficha por ficha, vale a de hora maior; empate, a de resumo maior.
// Os anexos sobem uma vez cada, em arq-<id>, e chegam antes da ficha que fala deles.
// As marcas (o resumo e a hora da última versão vista de cada ficha) ficam num banco à parte: o dos seus dados não muda de formato.
import Dexie, { type Table } from 'dexie';
import { criarDrCloud } from './drcloud.js';

type Ficha = Record<string, unknown>;
type Par = [number, Ficha | null];
type Estado = Map<string, Map<string, Par>>;
interface Marca { k: string; h: string; t: number }

export interface ConfigNuvem {
  /** Nome do app, como o Dr Cloud conhece. */
  app: string;
  banco: string;
  db: () => Dexie;
  /** Tabelas de fichas; "files" (os anexos) vai à parte. */
  tabelas: readonly string[];
  /** Fichas de fábrica, que não passam na frente de nada que a pessoa editou. */
  fabrica: () => Record<string, Ficha[]>;
  /** Na 1ª ligação: duas fichas com o mesmo valor aqui são a mesma, mesmo criadas com ids diferentes em cada aparelho. */
  iguais: Record<string, (f: Ficha, todas: Map<string, Ficha>) => string | null>;
}
export interface Situacao { ligado: boolean; rodando: boolean; ultima: number; erro: string; sumiram: number; mudou: number }

const ARQUIVOS = 'files', SEP = '/';
const pk = (tabela: string) => (tabela === 'settings' ? 'key' : 'id');

/** JSON com as chaves em ordem: a mesma ficha dá sempre o mesmo texto. */
export function canonico(v: unknown): string {
  if (Array.isArray(v)) return '[' + v.map((x) => canonico(x === undefined ? null : x)).join(',') + ']';
  if (v && typeof v === 'object') {
    const o = v as Ficha;
    return '{' + Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => JSON.stringify(k) + ':' + canonico(o[k])).join(',') + '}';
  }
  return JSON.stringify(v) ?? 'null';
}
/** Resumo curto (106 bits), só para saber se mudou. */
export function resumo(v: unknown): string {
  const s = canonico(v), um = (semente: number) => {
    let a = 0xdeadbeef ^ semente, b = 0x41c6ce57 ^ semente;
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
  };
  return um(0) + '.' + um(7);
}
/** A versão x ganha da y? */
const ganha = (x: Par, y: Par) => x[0] !== y[0] ? x[0] > y[0] : (x[1] ? resumo(x[1]) : '') > (y[1] ? resumo(y[1]) : '');

/** Hora de uma ficha que já existia antes de ligar a nuvem. */
function nascida(f: Ficha): number {
  let t = 1;
  for (const c of ['updatedAt', 'finishedAt', 'lastReview', 'at', 'startedAt', 'createdAt']) {
    const v = f[c], n = typeof v === 'number' ? v : typeof v === 'string' ? Date.parse(v) : NaN;
    if (n > t) t = n;
  }
  return Math.min(t, Date.now());
}
/** Resumo sem o que muda a cada instalação: a mesma ficha de fábrica dá o mesmo valor em todos os aparelhos. */
const semId = (f: Ficha) => resumo({ ...f, id: undefined, parentId: undefined, createdAt: undefined });
function troca(v: unknown, de: Map<string, string>): unknown {
  const s = (x: string) => { const y = de.get(x); if (y) return y; const i = x.lastIndexOf(':'); const z = i > 0 ? de.get(x.slice(0, i)) : undefined; return z ? z + x.slice(i) : x; };
  if (typeof v === 'string') return s(v);
  if (Array.isArray(v)) return v.map((x) => troca(x, de));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [s(k), troca(x, de)]));
  return v;
}

export function criarNuvem(cfg: ConfigNuvem, bancoDeMarcas = cfg.banco + '-nuvem') {
  const m = new Dexie(bancoDeMarcas) as Dexie & { marcas: Table<Marca, string>; kv: Table<{ k: string; v: unknown }, string> };
  m.version(1).stores({ marcas: 'k', kv: 'k' });
  const ler = async <T,>(k: string, d: T): Promise<T> => { const r = await m.kv.get(k); return r ? (r.v as T) : d; };
  const gravar = async (k: string, v: unknown) => { await m.kv.put({ k, v }); };
  const dc = criarDrCloud({ app: cfg.app, android: false, ler, gravar });
  const todas = [...cfg.tabelas, ARQUIVOS];

  let sit: Situacao = { ligado: false, rodando: false, ultima: 0, erro: '', sumiram: 0, mudou: 0 };
  const ouvintes = new Set<() => void>();
  const diz = (p: Partial<Situacao>) => { sit = { ...sit, ...p }; ouvintes.forEach((f) => f()); };

  /** As fichas deste aparelho. A dos anexos vai sem o conteúdo. */
  async function locais(): Promise<Map<string, Map<string, Ficha>>> {
    const r = new Map<string, Map<string, Ficha>>();
    for (const t of todas) {
      const fs = (await cfg.db().table(t).toArray()) as Ficha[];
      r.set(t, new Map(fs.map((f) => { if (t !== ARQUIVOS) return [String(f[pk(t)]), f]; const { blob: _b, ...x } = f; return [String(f.id), x]; })));
    }
    return r;
  }

  const lidos = new Map<string, { h: string; estado: Estado }>();
  async function outros(meu: string) {
    const la = await dc.lista(), r: { nome: string; h: string; estado: Estado }[] = [];
    for (const [nome, x] of la) {
      if (!/^d1-[\w-]+\.json$/.test(nome) || nome === meu) continue;
      let l = lidos.get(nome);
      if (!l || l.h !== x.h) {
        const o = JSON.parse(await (await dc.ler(nome)).text()) as { v: number; fichas: Record<string, Record<string, Par>> };
        if (o.v !== 1) throw new Error('Outro aparelho usa uma versão mais nova deste app. Atualize este aqui.');
        const e: Estado = new Map();
        for (const t of todas) e.set(t, new Map(Object.entries(o.fichas[t] ?? {}).filter(([, p]) => Array.isArray(p) && typeof p[0] === 'number')));
        l = { h: x.h, estado: e };
        lidos.set(nome, l);
      }
      r.push({ nome, ...l });
    }
    return { la, r };
  }

  /** 1ª ligação: a mesma ficha de fábrica nasceu com id diferente em cada aparelho. Passa a usar o id que já está na nuvem. */
  async function unifica(deFora: Estado[]) {
    const minhas = await locais(), de = new Map<string, string>();
    for (const [t, chave] of Object.entries(cfg.iguais)) {
      const la = new Map<string, string>(), la1 = new Map<string, Ficha>();
      for (const e of deFora) for (const [id, [, f]] of e.get(t)!) if (f && !la1.has(id)) la1.set(id, f);
      for (const [id, f] of [...la1].sort(([a], [b]) => (a < b ? -1 : 1))) { const c = chave(f, la1); if (c && !la.has(c)) la.set(c, id); }
      const aqui = minhas.get(t)!;
      for (const [id, f] of aqui) { const c = chave(f, aqui), novo = c ? la.get(c) : undefined; if (c && novo && novo !== id && !aqui.has(novo)) { de.set(id, novo); la.delete(c); } }
    }
    if (!de.size) return;
    const db = cfg.db();
    await db.transaction('rw', cfg.tabelas.map((t) => db.table(t)), async () => {
      for (const t of cfg.tabelas) {
        const tab = db.table(t);
        for (const f of (await tab.toArray()) as Ficha[]) {
          const n = troca(f, de) as Ficha;
          if (canonico(n) === canonico(f)) continue;
          if (n[pk(t)] !== f[pk(t)]) await tab.delete(f[pk(t)] as string);
          await tab.put(n);
        }
      }
    });
  }

  async function passo(sumiu: 'perguntar' | 'voltar' | 'apagar') {
    const db = cfg.db();
    let eu = await ler('aparelho', '');
    if (!eu) await gravar('aparelho', eu = crypto.randomUUID().slice(0, 8));
    const meu = `d1-${eu}.json`, primeira = !(await ler('ja', false));
    const { la, r: fora } = await outros(meu);
    if (primeira) await unifica(fora.map((x) => x.estado));

    // 1. o que mudou aqui desde a última vez
    const marcas = new Map((await m.marcas.toArray()).map((x) => [x.k, x]));
    const aqui = await locais(), agora = Date.now(), novas: Marca[] = [];
    const deFabrica = new Set<string>();
    if (primeira) for (const [t, fs] of Object.entries(cfg.fabrica())) for (const f of fs) deFabrica.add(t + SEP + semId(f));
    const meuEstado: Estado = new Map();
    const marca = (k: string, h: string, t: number) => { const x = { k, h, t }; marcas.set(k, x); novas.push(x); return x; };
    for (const t of todas) {
      const e = new Map<string, Par>();
      meuEstado.set(t, e);
      for (const [id, f] of aqui.get(t)!) {
        const k = t + SEP + id, h = resumo(f);
        let x = marcas.get(k);
        if (!x || x.h !== h) {
          x = marca(k, h, x ? Math.max(agora, x.t + 1) : !primeira ? agora : deFabrica.has(t + SEP + semId(f)) ? 0 : nascida(f));
        }
        e.set(id, [x.t, f]);
      }
    }
    const faltam = [...marcas.values()].filter((x) => { const i = x.k.indexOf(SEP); return todas.includes(x.k.slice(0, i)) && !aqui.get(x.k.slice(0, i))!.has(x.k.slice(i + 1)); });
    const sumidas = faltam.filter((x) => x.h), vivas = [...marcas.values()].filter((x) => x.h).length;
    // muita coisa sumiu de uma vez: pode ser o navegador que limpou os dados. Nada é apagado nos outros sem a pessoa dizer
    if (sumiu === 'perguntar' && sumidas.length > 20 && sumidas.length > vivas / 2) { diz({ sumiram: sumidas.length }); return; }
    if (sumiu === 'voltar') for (const x of sumidas) { marcas.delete(x.k); await m.marcas.delete(x.k); }
    for (const x of faltam) {
      const i = x.k.indexOf(SEP);
      if (sumiu === 'voltar' && x.h) continue;
      const y = x.h ? marca(x.k, '', Math.max(agora, x.t + 1)) : x;
      meuEstado.get(x.k.slice(0, i))!.set(x.k.slice(i + 1), [y.t, null]);
    }
    if (novas.length) await m.marcas.bulkPut(novas);

    // 2. o que os outros têm de mais novo
    const entra = new Map<string, Par>();
    const candidatos = fora.map((x) => x.estado);
    // o meu próprio arquivo também conta: é ele que devolve o que sumiu daqui
    if (la.has(meu) && (primeira || sumiu === 'voltar')) {
      const o = JSON.parse(await (await dc.ler(meu)).text()) as { fichas: Record<string, Record<string, Par>> };
      candidatos.push(new Map(todas.map((t) => [t, new Map(Object.entries(o.fichas[t] ?? {}))])));
    }
    for (const e of candidatos) for (const t of todas) for (const [id, p] of e.get(t)!) {
      const k = t + SEP + id, tenho = entra.get(k) ?? meuEstado.get(t)!.get(id);
      if (!tenho || ganha(p, tenho)) entra.set(k, p);
    }
    let trouxe = 0;
    if (entra.size) {
      const anexos = new Map<string, Blob>();
      for (const [k, [, f]] of entra) if (f && k.startsWith(ARQUIVOS + SEP)) {
        const id = k.slice(ARQUIVOS.length + 1), tem = (await db.table(ARQUIVOS).get(id)) as { blob?: Blob } | undefined;
        if (tem?.blob) { anexos.set(id, tem.blob); continue; }
        if (!la.has('arq-' + id)) { entra.delete(k); continue; } // o anexo ainda está subindo do outro aparelho: fica para a próxima
        const b = await dc.ler('arq-' + id);
        if (typeof f.size === 'number' && b.size !== f.size) throw new Error('O anexo "' + String(f.name) + '" chegou incompleto. Tente de novo.');
        anexos.set(id, new Blob([await b.arrayBuffer()], { type: String(f.mime ?? '') }));
      }
      const feitas: Marca[] = [];
      await db.transaction('rw', todas.map((t) => db.table(t)), async () => {
        for (const [k, p] of entra) {
          const i = k.indexOf(SEP), t = k.slice(0, i), id = k.slice(i + 1), tab = db.table(t);
          let agoraAqui = (await tab.get(id)) as Ficha | undefined;
          if (agoraAqui && t === ARQUIVOS) { const { blob: _b, ...x } = agoraAqui; agoraAqui = x; }
          // mudou aqui enquanto a nuvem respondia: a mudança da pessoa vai na próxima rodada
          if ((agoraAqui ? resumo(agoraAqui) : '') !== (marcas.get(k)?.h ?? '')) continue;
          const [hora, f] = p;
          if (f && String(f[pk(t)]) !== id) continue;
          if (f) await tab.put(t === ARQUIVOS ? { ...f, blob: anexos.get(id)! } : f); else if (agoraAqui) await tab.delete(id);
          const h = f ? resumo(f) : '';
          if (h !== (agoraAqui ? resumo(agoraAqui) : '')) trouxe++;
          feitas.push({ k, h, t: hora });
          meuEstado.get(t)!.set(id, p);
        }
      });
      if (feitas.length) await m.marcas.bulkPut(feitas);
    }

    // 3. manda os anexos que faltam lá e, por último, o arquivo deste aparelho
    for (const [id, [, f]] of meuEstado.get(ARQUIVOS)!) {
      if (!f || la.has('arq-' + id)) continue;
      const x = (await db.table(ARQUIVOS).get(id)) as { blob?: Blob } | undefined;
      if (x?.blob) await dc.gravar('arq-' + id, x.blob);
    }
    const fichas = Object.fromEntries(todas.map((t) => [t, Object.fromEntries(meuEstado.get(t)!)]));
    const h = resumo(fichas);
    if (h !== (await ler('mandado', '')) || !la.has(meu)) {
      await dc.gravar(meu, new Blob([JSON.stringify({ v: 1, app: cfg.app, fichas })], { type: 'application/json' }));
      await gravar('mandado', h);
    }
    if (primeira) await gravar('ja', true);
    const ultima = Date.now();
    await gravar('ultima', ultima);
    diz({ ultima, erro: '', sumiram: 0, mudou: sit.mudou + trouxe });
  }

  let denovo = false;
  async function sincroniza(sumiu: 'perguntar' | 'voltar' | 'apagar' = 'perguntar'): Promise<void> {
    if (!sit.ligado) return;
    if (sit.rodando) { denovo = true; return; }
    diz({ rodando: true });
    try {
      // duas abas abertas: uma de cada vez
      const faz = () => passo(sumiu);
      if (navigator.locks) await navigator.locks.request('nuvem-' + bancoDeMarcas, faz); else await faz();
    } catch (e) {
      const x = e as Error & { code?: string };
      diz({ erro: x.message });
    } finally { diz({ rodando: false }); }
    if (denovo) { denovo = false; if (!sit.erro) agenda(1000); }
  }

  let relogio: ReturnType<typeof setTimeout> | undefined;
  function agenda(ms: number) { clearTimeout(relogio); relogio = setTimeout(() => void sincroniza(), ms); }

  return {
    ler: () => sit,
    ouvir: (f: () => void) => { ouvintes.add(f); return () => { ouvintes.delete(f); }; },
    sincroniza,
    /** Pede a permissão no Dr Cloud (a pessoa confere um código) e faz a primeira sincronização. Devolve o motivo, se não deu. */
    async ligar(andamento: (t: string) => void): Promise<string> {
      const r = await dc.escolher(andamento) as { nome?: string; msg?: string };
      if (!r.nome) return r.msg ?? 'O Dr Cloud não respondeu.';
      await gravar('ligado', true);
      diz({ ligado: true, erro: '' });
      andamento('Sincronizando…');
      await sincroniza();
      return '';
    },
    async desligar() { await gravar('ligado', false); clearTimeout(relogio); diz({ ligado: false, erro: '', sumiram: 0 }); },
    /** Ao abrir o app: volta a sincronizar, se estava ligado. */
    async iniciar() {
      diz({ ligado: await ler('ligado', false), ultima: await ler('ultima', 0) });
      if (sit.ligado) void sincroniza();
      Dexie.on('storagemutated', (partes) => { if (sit.ligado && Object.keys(partes).some((p) => p.startsWith(`idb://${cfg.banco}/`))) agenda(8000); });
      document.addEventListener('visibilitychange', () => { if (sit.ligado) void sincroniza(); });
      setInterval(() => { if (sit.ligado && document.visibilityState === 'visible') void sincroniza(); }, 120000);
    },
  };
}
export type Nuvem = ReturnType<typeof criarNuvem>;
