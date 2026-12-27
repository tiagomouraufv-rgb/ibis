import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db';
import { daysUntil, formatBr, isExpired } from '../lib/dates';
import { Badge, Empty } from '../ui';

export default function Painel() {
  const contests = useLiveQuery(() => db.contests.toArray(), []);
  const points = useLiveQuery(() => db.points.toArray(), []);
  if (!contests || !points) return null;
  const active = contests.filter((c) => !isExpired(c)).sort((a, b) => (a.examDate ?? '9').localeCompare(b.examDate ?? '9'));
  const past = contests.filter((c) => isExpired(c));
  return (
    <div>
      <h1>Painel</h1>
      <p className="muted">Seus concursos em andamento.</p>
      {contests.length === 0 && <Empty>Nenhum concurso ainda. <Link to="/concursos">Adicione um edital</Link> para começar.</Empty>}
      <div className="grid2">
        {active.map((c) => {
          const ps = points.filter((p) => p.contestId === c.id);
          const done = ps.filter((p) => p.done).length;
          const d = daysUntil(c.examDate);
          return (
            <Link key={c.id} to={`/concursos/${c.id}`} style={{ textDecoration: 'none', color: 'inherit' }}>
              <div className="card">
                <div className="row spread"><h2>{c.nome}</h2>{d != null ? <Badge tone={d <= 14 ? 'amber' : 'blue'}>{d === 0 ? 'hoje' : `${d} dias`}</Badge> : <Badge>sem data</Badge>}</div>
                <div className="muted small">{c.instituicao} {c.examDate && `· prova ${formatBr(c.examDate)}`}</div>
                <div className="progress" style={{ margin: '10px 0 4px' }}><div style={{ width: `${ps.length ? (done / ps.length) * 100 : 0}%` }} /></div>
                <div className="small muted">{done}/{ps.length} pontos estudados</div>
              </div>
            </Link>
          );
        })}
      </div>
      {past.length > 0 && (
        <>
          <h2 style={{ marginTop: 20 }}>Concursos passados</h2>
          <div className="row">{past.map((c) => <Link key={c.id} to={`/concursos/${c.id}`}><Badge tone="red">{c.nome} · expirado</Badge></Link>)}</div>
        </>
      )}
    </div>
  );
}
