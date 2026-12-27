import { Link } from 'react-router-dom';
import type { Edital } from '../types';
import { seasonDates, pos, daysBetween, toIso, MONTHS, formatBr } from '../lib/dates';

/** Calendário da temporada: 4 meses a partir do mês anterior ao atual. */
export default function Gantt({ editais, ciclo, today }: { editais: Edital[]; ciclo: number; today: string }) {
  const t = new Date(today + 'T00:00:00');
  const start = toIso(new Date(t.getFullYear(), t.getMonth() - 1, 1));
  const endD = new Date(t.getFullYear(), t.getMonth() + 3, 1);
  const days = daysBetween(start, toIso(endD));
  const months = [0, 1, 2, 3].map((i) => { const d = new Date(t.getFullYear(), t.getMonth() - 1 + i, 1); return { name: MONTHS[d.getMonth()], days: new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate() }; });
  const end = toIso(new Date(endD.getTime() - 86400000));
  const tp = pos(today, start, days);
  return (
    <div className="scroll">
      <div className="gantt">
        <div className="head"><div /><div className="months" style={{ gridTemplateColumns: months.map((m) => `${m.days}fr`).join(' ') }}>{months.map((m) => <div key={m.name}>{m.name}</div>)}</div></div>
        {editais.map((e) => {
          const ds = seasonDates(e, ciclo).filter((d) => (d.fim ?? d.inicio) >= start && d.inicio <= end && d.tipo !== 'outro' && d.tipo !== 'resultado');
          const projected = e.cicloIngresso !== ciclo;
          return (
            <div className="g-row" key={e.id}>
              <div><Link to={`/editais/${e.id}`} style={{ fontWeight: 600, fontSize: 14 }}>{e.instituicao.split(' — ')[0].split(' (')[0]}</Link>
                <div className="tiny muted">{projected ? `previsto (base: ${e.fonteAno})` : e.fonteAno}{e.status === 'inscrito' ? ' · inscrito' : ''}</div></div>
              <div className="track">
                <div className="today" style={{ left: `${tp}%` }} />
                {ds.map((d, i) => {
                  const title = `${d.rotulo}: ${formatBr(d.inicioReal)}${projected ? ' (ano anterior)' : ''}${d.fim ? ` a ${formatBr(d.fim)}` : ''}`;
                  if (d.tipo === 'prova') return <span key={i} title={title} className={`dot ${projected ? 'proj' : ''}`} style={{ left: `${pos(d.inicio, start, days)}%` }} />;
                  const l = pos(d.inicio, start, days); const r = pos(d.fim ?? d.inicio, start, days);
                  return <span key={i} title={title} className={`seg ${d.tipo === 'fase2' ? 'f2' : ''} ${projected ? 'proj' : ''}`} style={{ left: `${l}%`, width: `${Math.max(1, r - l)}%` }} />;
                })}
              </div>
            </div>
          );
        })}
      </div>
      <div className="row tiny muted" style={{ marginTop: 8, gap: 16 }}>
        <span><span className="badge teal">▬</span> inscrições</span><span style={{ color: 'var(--orange)' }}>● prova</span><span>▬ (escuro) 2ª fase</span>
        <span>tracejado = previsto pelo edital anterior</span><span style={{ color: 'var(--orange)' }}>| hoje</span>
      </div>
    </div>
  );
}
