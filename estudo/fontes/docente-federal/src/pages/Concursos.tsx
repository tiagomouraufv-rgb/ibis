import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, uid, nowIso } from '../db';
import { daysUntil, formatBr, isExpired } from '../lib/dates';
import { editalPrompt } from '../lib/prompts';
import { extractJson, validateEdital, importEdital, type Validated } from '../lib/edital';
import { Badge, Field, PromptBox, Empty } from '../ui';

export function EditalImporter({ contestId, onDone }: { contestId?: string; onDone?: (id: string) => void }) {
  const [text, setText] = useState('');
  const [v, setV] = useState<Validated | null>(null);
  const [err, setErr] = useState('');
  const nav = useNavigate();

  function check() {
    setErr(''); setV(null);
    try { setV(validateEdital(extractJson(text))); } catch (e) { setErr((e as Error).message); }
  }
  async function confirm() {
    if (!v) return;
    try {
      const id = await importEdital(v, contestId);
      setText(''); setV(null);
      if (onDone) onDone(id); else nav(`/concursos/${id}`);
    } catch (e) { setErr((e as Error).message); }
  }
  const anyOk = v?.reports.some((r) => r.ok);
  return (
    <div className="stack">
      <PromptBox title="1. Prompt para a IA ler o edital" hint="Copie, cole na IA junto com o edital (PDF ou texto) e traga a resposta JSON de volta." text={editalPrompt()} />
      <div className="card stack">
        <h3>2. Cole aqui a resposta da IA</h3>
        <textarea className="mono" value={text} onChange={(e) => setText(e.target.value)} placeholder='{ "concurso": { ... }, "pontos": [ ... ] }' />
        <div className="row"><button className="primary" disabled={!text.trim()} onClick={check}>Validar</button></div>
        {err && <div className="err">{err}</div>}
        {v && (
          <>
            <table>
              <thead><tr><th>Seção</th><th>Resultado</th></tr></thead>
              <tbody>{v.reports.map((r) => (
                <tr key={r.name}><td>{r.name}</td><td>{r.ok ? <Badge tone="green">ok · {r.summary}</Badge> : <span className="err">{r.error}</span>}</td></tr>
              ))}</tbody>
            </table>
            {v.reports.length === 0 && <div className="err">Nenhuma seção conhecida encontrada no JSON.</div>}
            {anyOk && <div className="note">Seções com erro serão ignoradas; as válidas serão importadas. {contestId ? 'Pontos existentes são mesclados pelo número (seu progresso é mantido).' : ''}</div>}
            <div className="row"><button className="primary" disabled={!anyOk} onClick={confirm}>Confirmar importação</button></div>
          </>
        )}
      </div>
    </div>
  );
}

export default function Concursos() {
  const contests = useLiveQuery(() => db.contests.toArray(), []);
  const [mode, setMode] = useState<'list' | 'add' | 'manual'>('list');
  const [nome, setNome] = useState('');
  const [inst, setInst] = useState('');
  const nav = useNavigate();
  if (!contests) return null;
  const sorted = [...contests].sort((a, b) => (b.examDate ?? '').localeCompare(a.examDate ?? ''));

  async function createManual() {
    const id = uid();
    await db.contests.put({
      id, nome: nome.trim(), instituicao: inst.trim(), area: '', edital: '', dates: [], examDate: null, examDateConfirmed: false,
      rubricEssay: [], rubricTitles: [], projectReq: null, memorialReq: null, notes: '', createdAt: nowIso(),
    });
    nav(`/concursos/${id}`);
  }

  return (
    <div>
      <div className="row spread">
        <h1>Concursos</h1>
        <div className="row">
          <button className="primary" onClick={() => setMode(mode === 'add' ? 'list' : 'add')}>+ Adicionar edital (com IA)</button>
          <button onClick={() => setMode(mode === 'manual' ? 'list' : 'manual')}>Criar manualmente</button>
        </div>
      </div>
      {mode === 'add' && <EditalImporter />}
      {mode === 'manual' && (
        <div className="card stack">
          <Field label="Nome do concurso"><input value={nome} onChange={(e) => setNome(e.target.value)} /></Field>
          <Field label="Instituição"><input value={inst} onChange={(e) => setInst(e.target.value)} /></Field>
          <div><button className="primary" disabled={!nome.trim()} onClick={createManual}>Criar</button></div>
        </div>
      )}
      {mode === 'list' && sorted.length === 0 && <Empty>Nenhum concurso cadastrado.</Empty>}
      {mode === 'list' && sorted.map((c) => {
        const exp = isExpired(c); const d = daysUntil(c.examDate);
        return (
          <Link key={c.id} to={`/concursos/${c.id}`} style={{ textDecoration: 'none', color: 'inherit' }}>
            <div className="card row spread">
              <div><h2 style={{ margin: 0 }}>{c.nome}</h2><div className="muted small">{c.instituicao} {c.edital && `· edital ${c.edital}`} {c.examDate && `· prova ${formatBr(c.examDate)}`}</div></div>
              {exp ? <Badge tone="red">Concurso expirado</Badge> : d != null ? <Badge tone="blue">{d} dias</Badge> : <Badge>sem data</Badge>}
            </div>
          </Link>
        );
      })}
    </div>
  );
}
