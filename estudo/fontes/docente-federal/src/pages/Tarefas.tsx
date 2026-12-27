import { useLiveQuery } from 'dexie-react-hooks';
import { Link } from 'react-router-dom';
import { db } from '../db';
import { daysUntil, formatBr, isExpired, todayIso } from '../lib/dates';
import { projectSchedule } from '../lib/schedule';
import Calendar from '../components/Calendar';
import { Empty } from '../ui';

export default function Tarefas() {
  const contests = useLiveQuery(() => db.contests.toArray(), []);
  const points = useLiveQuery(() => db.points.toArray(), []);
  if (!contests || !points) return null;
  const today = todayIso();
  const active = contests.filter((c) => !isExpired(c) && c.examDate).sort((a, b) => a.examDate!.localeCompare(b.examDate!));
  const marks: Record<string, string> = {};
  for (const c of active) marks[c.examDate!] = `Prova: ${c.nome}`;
  const todayTasks = active.flatMap((c) => {
    const s = projectSchedule(points.filter((p) => p.contestId === c.id), today, c.examDate);
    return s.items.filter((i) => i.start <= today && today <= i.end).map((i) => ({ c, p: points.find((p) => p.id === i.pointId)! }));
  });
  return (
    <div>
      <h1>Tarefas e calendário</h1>
      <div className="grid2">
        <div className="card"><Calendar examDate={active[0]?.examDate ?? null} marks={marks} /></div>
        <div className="stack">
          <div className="card">
            <h2>Hoje</h2>
            {todayTasks.length === 0 ? <div className="muted">Nada projetado para hoje (ou sem datas de prova).</div> : todayTasks.map(({ c, p }) => (
              <div key={p.id} className="check"><div><Link to={`/concursos/${c.id}/ponto/${p.id}`}>Ponto {p.number}: {p.title}</Link><div className="small muted">{c.nome}</div></div></div>
            ))}
          </div>
          <div className="card">
            <h2>Próximas provas</h2>
            {active.length === 0 ? <Empty>Sem provas futuras.</Empty> : active.map((c) => (
              <div key={c.id} className="check"><div style={{ flex: 1 }}><Link to={`/concursos/${c.id}`}>{c.nome}</Link><div className="small muted">{formatBr(c.examDate!)}</div></div><strong>{daysUntil(c.examDate)} d</strong></div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
