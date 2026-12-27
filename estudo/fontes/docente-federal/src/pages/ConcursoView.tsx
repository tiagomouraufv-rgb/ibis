import { Link, NavLink, Route, Routes, useNavigate, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db';
import { daysUntil, formatBr, isExpired, todayIso } from '../lib/dates';
import { projectSchedule, progress } from '../lib/schedule';
import Calendar from '../components/Calendar';
import { Badge, Field } from '../ui';
import PontoView from './concurso/PontoView';
import Matriz from './concurso/Matriz';
import Titulos from './concurso/Titulos';
import ProjetoMemorial from './concurso/ProjetoMemorial';
import EditalTab from './concurso/EditalTab';

function Geral({ id }: { id: string }) {
  const c = useLiveQuery(() => db.contests.get(id), [id]);
  const points = useLiveQuery(() => db.points.where('contestId').equals(id).sortBy('number'), [id]);
  if (!c || !points) return null;
  const expired = isExpired(c);
  const d = daysUntil(c.examDate);
  const sched = projectSchedule(points, todayIso(), expired ? null : c.examDate);
  const sById = new Map(sched.items.map((i) => [i.pointId, i]));
  const pr = progress(points);
  return (
    <div className="grid2">
      <div className="card">
        <Calendar examDate={c.examDate} expired={expired} />
        <div className="stack" style={{ marginTop: 14 }}>
          <Field label="Data da prova (editável)">
            <input type="date" value={c.examDate ?? ''} onChange={(e) => db.contests.update(id, { examDate: e.target.value || null, examDateConfirmed: !!e.target.value })} />
          </Field>
          {c.examDate && !c.examDateConfirmed && <div className="note">Data deduzida do edital pela IA — confirme no edital oficial (editar acima confirma).</div>}
          {!c.examDate && <div className="note">Sem data de prova: o calendário não mostra a contagem regressiva.</div>}
          {!expired && d != null && <div><strong>{d}</strong> dias para a prova.</div>}
          {!expired && sched.slack != null && (
            sched.slack >= 0
              ? <div className="ok">Pelo cronograma projetado, sobram {sched.slack} dia(s) antes da prova.</div>
              : <div className="err">O cronograma projetado estoura em {-sched.slack} dia(s): reveja os dias por ponto.</div>)}
        </div>
      </div>
      <div className="card">
        <div className="row spread"><h2>Pontos do programa</h2><Badge tone="blue">{pr.done}/{pr.total} · {pr.pct}%</Badge></div>
        <div className="progress" style={{ marginBottom: 6 }}><div style={{ width: `${pr.pct}%` }} /></div>
        {points.length === 0 && <div className="muted">Nenhum ponto. Importe o edital na aba “Edital”.</div>}
        {points.map((p) => {
          const s = sById.get(p.id);
          return (
            <div key={p.id} className="check">
              <input type="checkbox" checked={p.done} onChange={(e) => db.points.update(p.id, { done: e.target.checked })} aria-label={`Ponto ${p.number} estudado`} />
              <div style={{ flex: 1 }}>
                <Link to={`ponto/${p.id}`} style={{ textDecoration: p.done ? 'line-through' : 'none' }}>{p.number}. {p.title}</Link>
                <div className="small muted">
                  <input type="number" min={0} value={p.studyDays} style={{ width: 56, padding: '2px 6px' }} onChange={(e) => db.points.update(p.id, { studyDays: Number(e.target.value) })} /> dia(s) sugerido(s)
                  {s && !p.done && !expired && <> · projeção {formatBr(s.start)} → {formatBr(s.end)}</>}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function ConcursoView() {
  const { id = '' } = useParams();
  const c = useLiveQuery(() => db.contests.get(id), [id]);
  const nav = useNavigate();
  if (c === undefined) return null;
  if (!c) return <div className="card">Concurso não encontrado. <Link to="/concursos">Voltar</Link></div>;
  const expired = isExpired(c);
  const tab = (to: string, label: string, end = false) => <NavLink to={`/concursos/${id}${to ? `/${to}` : ''}`} end={end} className={({ isActive }) => (isActive ? 'active' : '')}>{label}</NavLink>;
  async function remove() {
    if (!confirm(`Apagar o concurso "${c!.nome}" e seus pontos? Materiais da biblioteca são mantidos.`)) return;
    const pts = await db.points.where('contestId').equals(id).primaryKeys();
    await db.transaction('rw', db.contests, db.points, db.pointMaterials, db.titleMatches, db.latex, async () => {
      await db.pointMaterials.where('pointId').anyOf(pts).delete();
      await db.points.where('contestId').equals(id).delete();
      await db.titleMatches.where('contestId').equals(id).delete();
      await db.latex.where('contestId').equals(id).delete();
      await db.contests.delete(id);
    });
    nav('/concursos');
  }
  return (
    <div>
      <div className="row spread">
        <div>
          <h1>{c.nome} {expired && <Badge tone="red">Concurso expirado</Badge>}</h1>
          <div className="muted small">{c.instituicao} {c.edital && `· edital ${c.edital}`} {c.examDate && `· prova ${formatBr(c.examDate)}`}</div>
        </div>
        <button className="danger" onClick={remove}>Apagar</button>
      </div>
      <div className="tabs">
        {tab('', 'Visão geral', true)}{tab('matriz', 'Matriz de cobertura')}{tab('titulos', 'Títulos')}{tab('projeto', 'Projeto e memorial')}{tab('edital', 'Edital')}
      </div>
      <Routes>
        <Route index element={<Geral id={id} />} />
        <Route path="ponto/:pid" element={<PontoView contestId={id} />} />
        <Route path="matriz" element={<Matriz contestId={id} />} />
        <Route path="titulos" element={<Titulos contestId={id} />} />
        <Route path="projeto" element={<ProjetoMemorial contestId={id} />} />
        <Route path="edital" element={<EditalTab contestId={id} />} />
      </Routes>
    </div>
  );
}
