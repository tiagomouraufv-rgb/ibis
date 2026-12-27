import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, nowIso } from '../db';
import { useSettings } from '../hooks';
import { statsBy } from '../lib/study';
import { explainPrompt, questionsPrompt, casoPrompt, cardsPrompt } from '../lib/prompts';
import { parseQuestions, parseCasos, parseAiCards, addCards } from '../lib/importers';
import { DECK_MEUS } from '../seed';
import type { StoredFile, Topic, TopicNote } from '../types';
import { Badge, Bar, DraftArea, Field, FilePick, Md, PasteBox, PromptBox, storeFiles } from '../ui';

function TopicPanel({ topic, parent }: { topic: Topic; parent: Topic | undefined }) {
  const note = useLiveQuery(() => db.notes.where('topicId').equals(topic.id).first(), [topic.id]);
  const info = useLiveQuery(async () => {
    const qs = await db.questions.where('topicId').equals(topic.id).toArray();
    const ids = new Set(qs.map((q) => q.id));
    const at = (await db.attempts.toArray()).filter((a) => ids.has(a.questionId));
    const cards = await db.cards.where('topicId').equals(topic.id).count();
    return { q: qs.length, done: at.length, ok: at.filter((a) => a.correct).length, cards };
  }, [topic.id]);
  const files = useLiveQuery(async () => (note?.fileIds.length ? (await db.files.bulkGet(note.fileIds)).filter((f): f is StoredFile => !!f) : []), [note?.fileIds.join()]) ?? [];
  const [edit, setEdit] = useState(false);
  const [tab, setTab] = useState<'explicar' | 'questoes' | 'caso' | 'cartoes'>('explicar');
  const s = useSettings();
  const topics = useLiveQuery(() => db.topics.toArray(), []) ?? [];
  const n: TopicNote = note ?? { id: `note-${topic.id}`, topicId: topic.id, body: '', links: [], fileIds: [], updatedAt: nowIso(), studied: false };
  const save = (p: Partial<TopicNote>) => db.notes.put({ ...n, ...p, updatedAt: nowIso() });
  if (!info || !s) return null;
  const pct = info.done ? Math.round((info.ok / info.done) * 100) : null;
  return (
    <div className="card stack">
      <div>
        <div className="tiny muted">{parent?.title} ›</div>
        <h2 style={{ margin: 0 }}>{topic.title}</h2>
      </div>
      <div className="grid3" style={{ gridTemplateColumns: 'repeat(3, minmax(0,1fr))', gap: 8 }}>
        <div className="stat" style={{ padding: 10, textAlign: 'center' }}><div style={{ fontSize: 20, fontWeight: 700 }}>{info.q}</div><div className="tiny muted">questões no banco</div></div>
        <div className="stat" style={{ padding: 10, textAlign: 'center' }}><div style={{ fontSize: 20, fontWeight: 700, color: pct != null && pct < 50 ? 'var(--orange)' : undefined }}>{pct != null ? `${pct}%` : '—'}</div><div className="tiny muted">acerto ({info.done})</div></div>
        <div className="stat" style={{ padding: 10, textAlign: 'center' }}><div style={{ fontSize: 20, fontWeight: 700 }}>{info.cards}</div><div className="tiny muted">cartões</div></div>
      </div>
      <label className="row small"><input type="checkbox" checked={n.studied} onChange={(e) => save({ studied: e.target.checked })} /> Já estudei este tópico</label>
      {parent?.ref && <div className="small"><strong>Bibliografia:</strong> {parent.ref}</div>}
      <div className="row"><Link className="btn" to={`/questoes?topic=${topic.id}`}>Treinar questões</Link><Link className="btn" to={`/cartoes?topic=${topic.id}`}>Cartões do tópico</Link></div>

      <div className="row spread"><strong>Meu resumo</strong><button onClick={() => setEdit(!edit)}>{edit ? 'Ver' : 'Editar'}</button></div>
      {edit ? <DraftArea className="mono" style={{ minHeight: 220 }} value={n.body} onSave={(v) => save({ body: v })} placeholder="Markdown; equações com $...$" />
        : n.body ? <Md text={n.body} /> : <div className="muted small">Sem resumo ainda. Clique em Editar, ou cole aqui a explicação da IA.</div>}
      <Field label="Links (um por linha)"><DraftArea style={{ minHeight: 50 }} value={n.links.join('\n')} onSave={(v) => save({ links: v.split('\n') })} /></Field>
      <div className="row"><FilePick label="+ Anexar PDF/arquivo" multiple onFiles={async (fs) => save({ fileIds: [...n.fileIds, ...(await storeFiles(fs))] })} />
        {files.map((f) => f && <span key={f.id} className="small"><a href="#" onClick={(e) => { e.preventDefault(); window.open(URL.createObjectURL(f.blob), '_blank'); }}>{f.name}</a> <a href="#" aria-label="Remover" onClick={(e) => { e.preventDefault(); save({ fileIds: n.fileIds.filter((x) => x !== f.id) }); }}>×</a></span>)}</div>

      <div className="tabs" style={{ marginBottom: 0 }}>
        {([['explicar', 'Explicação'], ['questoes', 'Gerar questões'], ['caso', 'Gerar caso'], ['cartoes', 'Sugerir cartões']] as const).map(([k, l]) => <button key={k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      {tab === 'explicar' && <><PromptBox compact title="Prompt: explicar com exemplo numérico" text={explainPrompt(topic, parent?.ref ?? '')} />
        <PasteBox label="Cole a explicação para guardar no resumo" button="Acrescentar ao resumo" onApply={async (t) => { await save({ body: `${n.body}${n.body ? '\n\n---\n\n' : ''}${t}` }); return 'Acrescentado ao resumo (confira as contas).'; }} /></>}
      {tab === 'questoes' && <><PromptBox compact title="Prompt: 20 questões deste tópico" text={questionsPrompt({ topic, n: 20, alternativas: 5, estilo: 'objetiva de residência', calculadora: true })} />
        <PasteBox label="Cole o JSON das questões" button="Adicionar ao banco" onApply={async (t) => { const r = parseQuestions(t, topics, topic.id); await db.questions.bulkPut(r.questions); return `${r.questions.length} questão(ões) adicionada(s) como “não verificada”.${r.errors.length ? ' ' + r.errors.join(' ') : ''}`; }} /></>}
      {tab === 'caso' && <><PromptBox compact title="Prompt: caso discursivo (formato INCA)" text={casoPrompt(topic, 'INCA')} />
        <PasteBox label="Cole o JSON do caso" button="Adicionar à Discursiva" onApply={async (t) => { const c = parseCasos(t, topics, topic.id); await db.casos.bulkPut(c); return `${c.length} caso(s) adicionado(s) em Discursiva.`; }} /></>}
      {tab === 'cartoes' && <><PromptBox compact title="Prompt: 15 cartões deste tópico" text={cardsPrompt(topic, 15)} />
        <PasteBox label="Cole o JSON dos cartões" button="Adicionar a “Meus conceitos”" onApply={async (t) => { const c = await addCards(DECK_MEUS, topic.id, parseAiCards(t)); return `${c.length} cartão(ões) adicionado(s). Revise-os em Meus cartões.`; }} /></>}
    </div>
  );
}

export default function Conteudo() {
  const [params, setParams] = useSearchParams();
  const topics = useLiveQuery(() => db.topics.toArray(), []);
  const editais = useLiveQuery(() => db.editais.toArray(), []);
  const data = useLiveQuery(async () => ({ attempts: await db.attempts.toArray(), questions: await db.questions.toArray(), notes: await db.notes.toArray() }), []);
  const [open, setOpen] = useState<string | null>(params.get('eixo'));
  const sel = params.get('topic');
  if (!topics || !editais || !data) return null;
  const st = statsBy(data.attempts, data.questions, topics);
  const eixos = topics.filter((t) => !t.parentId).sort((a, b) => a.order - b.order);
  const shown = editais.filter((e) => e.status !== 'nao_vou');
  const studied = new Set(data.notes.filter((n) => n.studied).map((n) => n.topicId));
  const selTopic = topics.find((t) => t.id === sel);
  const short = (n: string) => n.split(' — ')[0].split(' (')[0].replace('Hospital ', '');

  return (
    <div className="stack">
      <div><h1>Conteúdo programático consolidado</h1><div className="muted small">Um mapa único a partir dos editais. Cada coluna mostra se o edital cobra o eixo. Clique num eixo para abrir os tópicos.</div></div>
      <div className="split">
        <div className="wide card scroll" style={{ padding: 0 }}>
          <table style={{ minWidth: 640 }}>
            <thead><tr><th style={{ paddingLeft: 14 }}>Eixo / tópico</th>{shown.map((e) => <th key={e.id} style={{ textAlign: 'center' }} title={e.instituicao}>{short(e.instituicao)}</th>)}<th>Acerto</th></tr></thead>
            <tbody>
              {eixos.map((x) => {
                const s = st.byEixo.get(x.id);
                const kids = topics.filter((t) => t.parentId === x.id).sort((a, b) => a.order - b.order);
                const done = kids.filter((k) => studied.has(k.id)).length;
                return [
                  <tr key={x.id} style={{ background: open === x.id ? '#F6FAFA' : undefined }}>
                    <td style={{ paddingLeft: 14 }}><button className="ghost" style={{ padding: 0, minHeight: 0, fontWeight: 600, justifyContent: 'flex-start', textAlign: 'left' }} aria-expanded={open === x.id} onClick={() => setOpen(open === x.id ? null : x.id)}>{open === x.id ? '▾' : '▸'} {x.title}</button>
                      <div className="tiny muted">{done}/{kids.length} tópicos estudados</div></td>
                    {shown.map((e) => { const c = e.cobertura[x.id] ?? '?'; return <td key={e.id} className={`cov ${c === 'sim' ? 'sim' : c === 'nao' ? 'nao' : 'q'}`}>{c === 'sim' ? '●' : c === 'nao' ? '–' : '?'}</td>; })}
                    <td style={{ minWidth: 110 }}>{s ? <><Bar pct={s.pct!} low={s.pct! < 50} /><span className="tiny mono">{s.pct}% · {s.done}</span></> : <span className="tiny muted">—</span>}</td>
                  </tr>,
                  ...(open === x.id ? kids.map((k) => {
                    const ks = st.byTopic.get(k.id);
                    return (
                      <tr key={k.id} style={{ background: sel === k.id ? 'var(--teal-tint)' : '#F6FAFA' }}>
                        <td style={{ paddingLeft: 34 }} colSpan={shown.length + 1}>
                          <a href="#" onClick={(e) => { e.preventDefault(); setParams({ eixo: x.id, topic: k.id }); }} style={{ fontWeight: sel === k.id ? 600 : 400 }}>{k.title}</a>
                          {studied.has(k.id) && <Badge tone="green">estudado</Badge>}
                        </td>
                        <td className="tiny mono">{ks ? `${ks.pct}% · ${ks.done}` : '—'}</td>
                      </tr>
                    );
                  }) : []),
                ];
              })}
            </tbody>
          </table>
          <div className="row tiny muted" style={{ padding: '8px 14px', gap: 16 }}><span>● cobra (conteúdo ou bibliografia)</span><span>? edital não detalha</span><span>– não cobra</span></div>
        </div>
        <div className="narrow">
          {selTopic ? <TopicPanel key={selTopic.id} topic={selTopic} parent={topics.find((t) => t.id === selTopic.parentId)} />
            : <div className="card muted">Escolha um tópico para ver seu resumo, materiais, desempenho e os prompts de estudo.</div>}
        </div>
      </div>
    </div>
  );
}
