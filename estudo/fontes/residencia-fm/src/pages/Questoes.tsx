import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, uid, nowIso } from '../db';
import { pickQuestions } from '../lib/study';
import { questionsPrompt, simuladoPrompt } from '../lib/prompts';
import { parseQuestions, importAny, type ImportResult } from '../lib/importers';
import { DECK_MEUS } from '../seed';
import { letter } from '../lib/text';
import type { Question, QSource, Topic } from '../types';
import { Badge, Empty, Field, Md, PasteBox, PromptBox } from '../ui';

const FONTE: Record<QSource, string> = { prova: 'prova anterior', ia: 'gerada por IA', minha: 'minha', exemplo: 'exemplo inicial' };

function QuestionEditor({ q, topics, onClose }: { q: Question; topics: Topic[]; onClose: () => void }) {
  const [d, setD] = useState<Question>(q);
  const valid = d.enunciado.trim() && d.alternativas.filter((a) => a.trim()).length >= 2 && d.alternativas[d.correta]?.trim();
  return (
    <div className="card stack">
      <h2>{q.createdAt ? 'Editar questão' : 'Nova questão'}</h2>
      <Field label="Tópico"><select value={d.topicId ?? ''} onChange={(e) => setD({ ...d, topicId: e.target.value || null })}>
        <option value="">—</option>{topics.filter((t) => !t.parentId).map((p) => <optgroup key={p.id} label={p.title}>{topics.filter((t) => t.parentId === p.id).map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}</optgroup>)}
      </select></Field>
      <Field label="Enunciado (Markdown; equações com $...$)"><textarea value={d.enunciado} onChange={(e) => setD({ ...d, enunciado: e.target.value })} /></Field>
      {d.alternativas.map((a, i) => (
        <div key={i} className="row">
          <label className="row small"><input type="radio" name="correta" checked={d.correta === i} onChange={() => setD({ ...d, correta: i })} /> {letter(i)}</label>
          <input style={{ flex: 1 }} value={a} aria-label={`Alternativa ${letter(i)}`} onChange={(e) => setD({ ...d, alternativas: d.alternativas.map((x, j) => (j === i ? e.target.value : x)) })} />
          {d.alternativas.length > 2 && <button aria-label="Remover alternativa" onClick={() => setD({ ...d, alternativas: d.alternativas.filter((_, j) => j !== i), correta: d.correta === i ? 0 : d.correta > i ? d.correta - 1 : d.correta })}>×</button>}
        </div>
      ))}
      {d.alternativas.length < 6 && <div><button onClick={() => setD({ ...d, alternativas: [...d.alternativas, ''] })}>+ Alternativa</button></div>}
      <Field label="Explicação / resolução"><textarea value={d.explicacao} onChange={(e) => setD({ ...d, explicacao: e.target.value })} /></Field>
      <Field label="Fonte (ex.: INCA 2023, questão 12)"><input value={d.fonteRef ?? ''} onChange={(e) => setD({ ...d, fonteRef: e.target.value })} /></Field>
      <label className="row small"><input type="checkbox" checked={d.verificada} onChange={(e) => setD({ ...d, verificada: e.target.checked })} /> Conferi o gabarito e a explicação</label>
      <div className="row">
        <button className="primary" disabled={!valid} onClick={async () => { await db.questions.put({ ...d, alternativas: d.alternativas.map((a) => a.trim()), createdAt: d.createdAt || nowIso() }); onClose(); }}>Salvar</button>
        <button onClick={onClose}>Cancelar</button>
      </div>
    </div>
  );
}

function Banco({ topics }: { topics: Topic[] }) {
  const questions = useLiveQuery(() => db.questions.toArray(), []);
  const attempts = useLiveQuery(() => db.attempts.toArray(), []);
  const [eixo, setEixo] = useState('');
  const [fonte, setFonte] = useState('');
  const [onlyUnverified, setOnlyUnverified] = useState(false);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [edit, setEdit] = useState<Question | null>(null);
  const [genTopic, setGenTopic] = useState('');
  if (!questions || !attempts) return null;
  const parent = new Map(topics.map((t) => [t.id, t.parentId]));
  const tname = new Map(topics.map((t) => [t.id, t.title]));
  const list = questions.filter((x) => (!eixo || x.topicId === eixo || parent.get(x.topicId ?? '') === eixo) && (!fonte || x.fonte === fonte)
    && (!onlyUnverified || !x.verificada) && (!q || x.enunciado.toLowerCase().includes(q.toLowerCase())));
  const stats = new Map<string, { n: number; ok: number }>();
  for (const a of attempts) { const s = stats.get(a.questionId) ?? { n: 0, ok: 0 }; s.n++; if (a.correct) s.ok++; stats.set(a.questionId, s); }
  const gt = topics.find((t) => t.id === genTopic) ?? null;
  const blank: Question = { id: uid(), topicId: null, enunciado: '', alternativas: ['', '', '', '', ''], correta: 0, explicacao: '', fonte: 'minha', verificada: true, createdAt: '' };

  return (
    <div className="stack">
      <div className="row">
        <select value={eixo} onChange={(e) => setEixo(e.target.value)} aria-label="Filtrar por eixo ou tópico">
          <option value="">Todos os eixos</option>
          {topics.filter((t) => !t.parentId).map((p) => <optgroup key={p.id} label={p.title}><option value={p.id}>{p.title} (todo o eixo)</option>{topics.filter((t) => t.parentId === p.id).map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}</optgroup>)}
        </select>
        <select value={fonte} onChange={(e) => setFonte(e.target.value)} aria-label="Filtrar por fonte"><option value="">Todas as fontes</option>{Object.entries(FONTE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <label className="row small"><input type="checkbox" checked={onlyUnverified} onChange={(e) => setOnlyUnverified(e.target.checked)} /> só não verificadas</label>
        <input placeholder="Buscar no enunciado…" value={q} onChange={(e) => setQ(e.target.value)} style={{ flex: 1, minWidth: 160 }} />
        <button className="primary" onClick={() => setEdit(blank)}>+ Nova questão</button>
      </div>
      {edit && <QuestionEditor q={edit} topics={topics} onClose={() => setEdit(null)} />}
      <div className="small muted">{list.length} de {questions.length} questões · {questions.filter((x) => !x.verificada).length} não verificadas</div>
      {list.length === 0 && <Empty>Nenhuma questão com estes filtros.</Empty>}
      {list.slice(0, 200).map((x) => {
        const s = stats.get(x.id);
        return (
          <div key={x.id} className="card" style={{ marginBottom: 8 }}>
            <div className="row spread" style={{ alignItems: 'flex-start' }}>
              <button className="ghost" style={{ textAlign: 'left', flex: 1, justifyContent: 'flex-start', padding: 0 }} aria-expanded={open === x.id} onClick={() => setOpen(open === x.id ? null : x.id)}>
                {x.enunciado.length > 160 ? x.enunciado.slice(0, 160) + '…' : x.enunciado}
              </button>
              <div className="row" style={{ gap: 4 }}>
                <Badge tone={x.fonte === 'prova' ? 'teal' : x.verificada ? 'green' : 'orange'}>{FONTE[x.fonte]}{!x.verificada ? ' · não verificada' : ''}</Badge>
                {s && <Badge>{s.ok}/{s.n} acertos</Badge>}
              </div>
            </div>
            <div className="tiny muted">{tname.get(x.topicId ?? '') ?? 'sem tópico'}{x.fonteRef ? ` · ${x.fonteRef}` : ''}</div>
            {open === x.id && (
              <div className="stack" style={{ marginTop: 10 }}>
                <Md text={x.enunciado} />
                {x.alternativas.map((a, i) => <div key={i} className={i === x.correta ? 'ok' : ''} style={{ padding: '4px 8px' }}><strong>{letter(i)})</strong> {a}</div>)}
                {x.explicacao && <div className="info"><Md text={x.explicacao} /></div>}
                <div className="row">
                  <button onClick={() => setEdit(x)}>Editar</button>
                  {!x.verificada && <button onClick={() => db.questions.update(x.id, { verificada: true })}>Marcar como verificada</button>}
                  <button className="danger" onClick={async () => { if (confirm('Apagar esta questão?')) { await db.attempts.where('questionId').equals(x.id).delete(); await db.questions.delete(x.id); } }}>Apagar</button>
                </div>
              </div>
            )}
          </div>
        );
      })}
      <div className="card stack">
        <h2>Gerar questões com IA</h2>
        <Field label="Tópico"><select value={genTopic} onChange={(e) => setGenTopic(e.target.value)}>
          <option value="">Escolha…</option>{topics.filter((t) => !t.parentId).map((p) => <optgroup key={p.id} label={p.title}>{topics.filter((t) => t.parentId === p.id).map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}</optgroup>)}
        </select></Field>
        {gt && <PromptBox compact title={`Prompt: 20 questões sobre ${gt.title}`} text={questionsPrompt({ topic: gt, n: 20, alternativas: 5, estilo: 'objetiva de residência', calculadora: true })} />}
        <PasteBox label="Cole o JSON das questões" button="Adicionar ao banco" onApply={async (t) => {
          const r = parseQuestions(t, topics, gt?.id ?? null); await db.questions.bulkPut(r.questions);
          return `${r.questions.length} questão(ões) adicionada(s) como “não verificada”.${r.errors.length ? ' ' + r.errors.join(' ') : ''}`;
        }} />
      </div>
    </div>
  );
}

function Montar({ topics }: { topics: Topic[] }) {
  const [params] = useSearchParams();
  const editais = useLiveQuery(() => db.editais.toArray(), []) ?? [];
  const questions = useLiveQuery(() => db.questions.toArray(), []);
  const attempts = useLiveQuery(() => db.attempts.toArray(), []);
  const [editalId, setEditalId] = useState(params.get('edital') ?? '');
  const topicParam = params.get('topic');
  const eixoParam = params.get('eixo');
  const eixos = topics.filter((t) => !t.parentId).sort((a, b) => a.order - b.order);
  const ed = editais.find((e) => e.id === editalId);
  const defaultSel = useMemo(() => {
    if (topicParam) return new Set([topicParam]);
    if (eixoParam) return new Set([eixoParam]);
    if (ed) return new Set(eixos.filter((x) => (ed.cobertura[x.id] ?? '?') !== 'nao').map((x) => x.id));
    return new Set(eixos.map((x) => x.id));
  }, [ed?.id, topicParam, eixoParam, eixos.length]); // eslint-disable-line
  const [sel, setSel] = useState<Set<string> | null>(null);
  const chosen = sel ?? defaultSel;
  const specific = ed?.objetiva?.partes.find((p) => /espec|física/i.test(p.materia))?.questoes ?? ed?.objetiva?.questoes ?? 20;
  const [n, setN] = useState<number | null>(null);
  const [tempo, setTempo] = useState<number | null>(null);
  const [modo, setModo] = useState<'treino' | 'prova'>('treino');
  const [onlyVer, setOnlyVer] = useState(false);
  const nav = useNavigate();
  if (!questions || !attempts) return null;
  const parent = new Map(topics.map((t) => [t.id, t.parentId]));
  const pool = questions.filter((q) => q.topicId && (chosen.has(q.topicId) || chosen.has(parent.get(q.topicId) ?? '')) && (!onlyVer || q.verificada));
  const nq = n ?? Math.min(specific, 20);
  const tm = tempo ?? Math.round(nq * 3);

  async function start() {
    const qs = pickQuestions(pool, attempts!, nq);
    const id = uid();
    await db.simulados.put({ id, nome: ed ? `Estilo ${ed.instituicao.split(' — ')[0].split(' (')[0]}` : 'Simulado livre', editalId: ed?.id ?? null,
      questionIds: qs.map((q) => q.id), answers: {}, modo, tempoMin: tm || null, startedAt: nowIso() });
    nav(`/simulado/${id}`);
  }
  const toggle = (id: string) => { const s = new Set(chosen); if (s.has(id)) s.delete(id); else s.add(id); setSel(s); };

  return (
    <div className="grid2">
      <div className="card stack">
        <h2>Montar simulado</h2>
        <Field label="Formato de edital"><select value={editalId} onChange={(e) => { setEditalId(e.target.value); setSel(null); setN(null); setTempo(null); }}>
          <option value="">Livre</option>{editais.map((e) => <option key={e.id} value={e.id}>{e.instituicao}</option>)}
        </select></Field>
        {ed?.objetiva && <div className="info">{ed.objetiva.partes.map((p) => `${p.questoes} ${p.materia}`).join(' · ')}{ed.objetiva.alternativas ? ` · ${ed.objetiva.alternativas} alternativas` : ''}{ed.objetiva.calculadora ? ' · calculadora permitida' : ''}</div>}
        <div className="row">
          <Field label="Questões"><input type="number" min={1} max={200} value={nq} onChange={(e) => setN(Math.max(1, Number(e.target.value)))} style={{ width: 100 }} /></Field>
          <Field label="Tempo (min, 0 = sem)"><input type="number" min={0} value={tm} onChange={(e) => setTempo(Math.max(0, Number(e.target.value)))} style={{ width: 120 }} /></Field>
          <Field label="Modo"><select value={modo} onChange={(e) => setModo(e.target.value as 'treino' | 'prova')}><option value="treino">Treino (corrige a cada questão)</option><option value="prova">Prova (gabarito no fim)</option></select></Field>
        </div>
        <label className="row small"><input type="checkbox" checked={onlyVer} onChange={(e) => setOnlyVer(e.target.checked)} /> Só questões verificadas</label>
        <div className="small">{pool.length} questões disponíveis com estes filtros. {pool.length < nq && <span style={{ color: 'var(--orange)' }}>Menos que o pedido: gere mais na aba Banco.</span>}</div>
        <div><button className="primary" disabled={!pool.length} onClick={start}>Começar</button></div>
      </div>
      <div className="card">
        <h2>Eixos e tópicos</h2>
        {topicParam && <div className="info" style={{ marginBottom: 8 }}>Filtrando o tópico: {topics.find((t) => t.id === topicParam)?.title}</div>}
        {eixos.map((x) => (
          <label key={x.id} className="row small" style={{ padding: '4px 0' }}>
            <input type="checkbox" checked={chosen.has(x.id)} onChange={() => toggle(x.id)} /> {x.title}
            {ed && <span className="tiny muted">({ed.cobertura[x.id] === 'sim' ? 'cobrado' : ed.cobertura[x.id] === 'nao' ? 'não cobrado' : 'não detalhado'})</span>}
          </label>
        ))}
        <div className="tiny muted" style={{ marginTop: 6 }}>Questões que você erra mais e as que nunca fez têm prioridade.</div>
      </div>
    </div>
  );
}

function PedirIA({ topics }: { topics: Topic[] }) {
  const editais = useLiveQuery(() => db.editais.toArray(), []) ?? [];
  const [editalId, setEditalId] = useState('');
  const ed = editais.find((e) => e.id === editalId) ?? null;
  const eixos = topics.filter((t) => !t.parentId).sort((a, b) => a.order - b.order);
  const [sel, setSel] = useState<Set<string> | null>(null);
  const chosen = sel ?? new Set(eixos.filter((x) => !ed || (ed.cobertura[x.id] ?? '?') !== 'nao').map((x) => x.id));
  const specific = ed?.objetiva?.partes.reduce((a, p) => a + p.questoes, 0) ?? 30;
  const [n, setN] = useState<number | null>(null);
  const [tempo, setTempo] = useState<number | null>(null);
  const [foco, setFoco] = useState('');
  const [topic, setTopic] = useState('');
  const [last, setLast] = useState<ImportResult | null>(null);
  const nav = useNavigate();
  const nq = n ?? Math.min(specific, 40);
  const tm = tempo ?? nq * 3;
  const tp = topics.find((t) => t.id === topic) ?? null;
  const toggle = (id: string) => { const x = new Set(chosen); if (x.has(id)) x.delete(id); else x.add(id); setSel(x); };
  return (
    <div className="stack">
      <div className="info">Peça à IA um simulado inteiro ou questões de um tópico; depois cole a resposta (ou carregue o arquivo) no quadro 3. O app reconhece sozinho se é simulado, questões, caso discursivo, cartões ou edital.</div>
      <div className="grid2">
        <div className="card stack">
          <h2>1. Simulado completo</h2>
          <Field label="No formato do edital"><select value={editalId} onChange={(e) => { setEditalId(e.target.value); setSel(null); setN(null); setTempo(null); }}>
            <option value="">Livre</option>{editais.map((e) => <option key={e.id} value={e.id}>{e.instituicao}</option>)}
          </select></Field>
          {ed?.objetiva && <div className="small muted">{ed.objetiva.partes.map((p) => `${p.questoes} ${p.materia}`).join(' · ')}{ed.objetiva.alternativas ? ` · ${ed.objetiva.alternativas} alternativas` : ''}</div>}
          <div className="row">
            <Field label="Questões"><input type="number" min={5} max={100} value={nq} onChange={(e) => setN(Math.max(1, Number(e.target.value)))} style={{ width: 100 }} /></Field>
            <Field label="Tempo (min)"><input type="number" min={0} value={tm} onChange={(e) => setTempo(Math.max(0, Number(e.target.value)))} style={{ width: 110 }} /></Field>
          </div>
          <div className="small">{eixos.map((x) => <label key={x.id} className="row" style={{ padding: '2px 0' }}><input type="checkbox" checked={chosen.has(x.id)} onChange={() => toggle(x.id)} /> {x.title}</label>)}</div>
          <Field label="Foco extra (opcional)"><input value={foco} placeholder="ex.: mais cálculo de UM e braquiterapia" onChange={(e) => setFoco(e.target.value)} /></Field>
          <PromptBox compact title="Prompt do simulado" hint={nq > 30 ? 'Simulados grandes: se a IA cortar a resposta, peça “continue” e cole tudo junto, ou peça em duas partes.' : undefined}
            text={simuladoPrompt({ edital: ed, topics, n: nq, tempoMin: tm, eixos: [...chosen], foco: foco.trim() || undefined })} />
        </div>
        <div className="card stack">
          <h2>2. Questões de um tópico</h2>
          <Field label="Tópico"><select value={topic} onChange={(e) => setTopic(e.target.value)}>
            <option value="">Escolha…</option>{eixos.map((p) => <optgroup key={p.id} label={p.title}>{topics.filter((t) => t.parentId === p.id).map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}</optgroup>)}
          </select></Field>
          {tp ? <PromptBox compact title={`Prompt: 20 questões sobre ${tp.title}`} text={questionsPrompt({ topic: tp, n: 20, alternativas: ed?.objetiva?.alternativas ?? 5, estilo: ed ? `prova de ${ed.instituicao}` : 'objetiva de residência', calculadora: ed?.objetiva?.calculadora ?? true })} />
            : <div className="small muted">Escolha um tópico para gerar o prompt. As questões entram no banco e aparecem nos simulados que você montar.</div>}
          <div className="small muted">Outros prompts: casos discursivos em Discursiva; cartões em Meus cartões ou em Conteúdo; edital em Editais.</div>
        </div>
      </div>
      <div className="card stack">
        <h2>3. Importar a resposta da IA</h2>
        <PasteBox label="Cole aqui o JSON (ou carregue o arquivo .json/.txt que a IA gerou)" button="Importar" onApply={async (t) => {
          const r = await importAny(t, { deckId: DECK_MEUS, fallbackTopic: tp?.id ?? null }); setLast(r); return r.message;
        }} />
        {last?.simuladoId && <div className="row"><button className="primary" onClick={() => nav(`/simulado/${last.simuladoId}`)}>Começar o simulado agora</button><span className="small muted">Ele também fica no Histórico.</span></div>}
        {last?.editalId && <div><button onClick={() => nav(`/editais/${last.editalId}`)}>Abrir o edital importado</button></div>}
        <div className="tiny muted">Tudo que vem da IA entra como “não verificado”. No simulado, a explicação aparece ao corrigir; se achar erro, edite a questão no Banco.</div>
      </div>
    </div>
  );
}

function Historico() {
  const sims = useLiveQuery(async () => (await db.simulados.toArray()).sort((a, b) => (a.startedAt ? 1 : 0) - (b.startedAt ? 1 : 0) || b.startedAt.localeCompare(a.startedAt)), []);
  const questions = useLiveQuery(() => db.questions.toArray(), []);
  if (!sims || !questions) return null;
  const qm = new Map(questions.map((q) => [q.id, q]));
  if (!sims.length) return <Empty>Nenhum simulado ainda.</Empty>;
  return (
    <div className="card scroll" style={{ padding: 0 }}>
      <table>
        <thead><tr><th style={{ paddingLeft: 14 }}>Simulado</th><th>Data</th><th>Situação</th><th className="num">Acertos</th><th /></tr></thead>
        <tbody>{sims.map((s) => {
          const ans = s.questionIds.filter((id) => s.answers[id] != null);
          const ok = ans.filter((id) => qm.get(id)?.correta === s.answers[id]).length;
          return (
            <tr key={s.id}>
              <td style={{ paddingLeft: 14 }}>{s.nome}<div className="tiny muted">{s.questionIds.length} questões · {s.modo}</div></td>
              <td className="small">{s.startedAt ? new Date(s.startedAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : 'importado, não iniciado'}</td>
              <td>{s.finishedAt ? <Badge tone="green">concluído</Badge> : s.startedAt ? <Badge tone="orange">em andamento</Badge> : <Badge tone="teal">pronto para começar</Badge>}</td>
              <td className="num">{ok}/{s.questionIds.length}</td>
              <td><Link to={`/simulado/${s.id}`}>{s.finishedAt ? 'Rever' : s.startedAt ? 'Continuar' : 'Começar'}</Link></td>
            </tr>
          );
        })}</tbody>
      </table>
    </div>
  );
}

export default function Questoes() {
  const [params] = useSearchParams();
  const topics = useLiveQuery(() => db.topics.toArray(), []);
  const [tab, setTab] = useState<'montar' | 'ia' | 'banco' | 'hist'>(params.get('tab') === 'ia' ? 'ia' : 'montar');
  if (!topics) return null;
  return (
    <div>
      <h1>Questões e simulados</h1>
      <div className="tabs">
        <button className={tab === 'montar' ? 'active' : ''} onClick={() => setTab('montar')}>Montar simulado</button>
        <button className={tab === 'ia' ? 'active' : ''} onClick={() => setTab('ia')}>Pedir à IA / importar</button>
        <button className={tab === 'banco' ? 'active' : ''} onClick={() => setTab('banco')}>Banco de questões</button>
        <button className={tab === 'hist' ? 'active' : ''} onClick={() => setTab('hist')}>Histórico</button>
      </div>
      {tab === 'montar' && <Montar key={params.toString()} topics={topics} />}
      {tab === 'ia' && <PedirIA topics={topics} />}
      {tab === 'banco' && <Banco topics={topics} />}
      {tab === 'hist' && <Historico />}
    </div>
  );
}
