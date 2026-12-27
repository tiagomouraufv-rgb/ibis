import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db';
import { useDueCount, useSettings } from '../hooks';
import { conflicts, daysBetween, formatBr, nextProva, seasonDates, todayIso } from '../lib/dates';
import { statsBy } from '../lib/study';
import Gantt from '../components/Gantt';
import { Bar, Empty } from '../ui';

export default function Painel() {
  const s = useSettings();
  const due = useDueCount();
  const editais = useLiveQuery(() => db.editais.toArray(), []);
  const data = useLiveQuery(async () => ({
    attempts: await db.attempts.toArray(), questions: await db.questions.toArray(), topics: await db.topics.toArray(),
  }), []);
  if (!s || !editais || !data) return null;
  const today = todayIso();
  const ciclo = s.cicloAtual;
  const active = editais.filter((e) => e.status !== 'nao_vou');
  const provas = active.map((e) => ({ e, d: nextProva(e, ciclo, today) })).filter((x) => x.d).sort((a, b) => a.d!.inicio.localeCompare(b.d!.inicio));
  const confirmed = provas.filter((x) => !x.d!.projected);
  const next = confirmed[0] ?? provas[0];
  const open = active.flatMap((e) => seasonDates(e, ciclo).filter((d) => !d.projected && d.fim && d.inicio <= today && d.fim >= today).map((d) => ({ e, d })));
  const upcoming = active.flatMap((e) => seasonDates(e, ciclo).filter((d) => !d.projected && d.inicio > today && daysBetween(today, d.inicio) <= 21).map((d) => ({ e, d })))
    .sort((a, b) => a.d.inicio.localeCompare(b.d.inicio));
  const clash = conflicts(active, ciclo, today);
  const since = new Date(Date.now() - 30 * 86400000).toISOString();
  const st = statsBy(data.attempts, data.questions, data.topics, since);
  const eixos = data.topics.filter((t) => !t.parentId).sort((a, b) => a.order - b.order);
  const weakest = eixos.map((e) => ({ e, s: st.byEixo.get(e.id) })).filter((x) => x.s && x.s.done >= 3).sort((a, b) => a.s!.pct! - b.s!.pct!)[0];
  const untouched = eixos.find((e) => !st.byEixo.get(e.id));
  const short = (n: string) => n.split(' — ')[0].split(' (')[0];

  return (
    <div className="stack">
      <div>
        <div className="small muted">{new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</div>
        <h1>Temporada de seleção → ingresso em março de {ciclo}</h1>
      </div>

      <div className="grid3">
        <div className="stat">
          <div className="k">Próxima prova</div>
          {next ? <>
            <div className="v" style={{ color: 'var(--orange)' }}>{daysBetween(today, next.d!.inicio)} dias</div>
            <Link to={`/editais/${next.e.id}`} style={{ fontWeight: 600 }}>{short(next.e.instituicao)}</Link>
            <div className="small muted">{next.d!.rotulo} · {formatBr(next.d!.inicio)}{next.d!.projected ? ' (previsto pelo edital anterior)' : ''}</div>
          </> : <div className="muted">Nenhuma prova futura cadastrada.</div>}
        </div>
        <div className="stat">
          <div className="k">Prazos abertos agora</div>
          {open.length ? open.map(({ e, d }, i) => (
            <div key={i} style={{ marginTop: 6 }}><Link to={`/editais/${e.id}`} style={{ fontWeight: 600 }}>{short(e.instituicao)}</Link>
              <div className="small muted">{d.rotulo} até {formatBr(d.fim!)}</div></div>
          )) : <div className="muted" style={{ marginTop: 6 }}>Nenhum prazo em andamento.</div>}
        </div>
        <div className="stat">
          <div className="k">Revisão de hoje</div>
          <div className="v">{due}</div>
          <div className="small muted">cartões na fila</div>
          <Link className="btn primary" to="/revisao" style={{ marginTop: 8 }}>Revisar agora</Link>
        </div>
      </div>

      <div className="card">
        <h2>Calendário da temporada</h2>
        {editais.length === 0 ? <Empty>Nenhum edital.</Empty> : <Gantt editais={active} ciclo={ciclo} today={today} />}
        {clash.map((c, i) => (
          <div key={i} className="note" style={{ marginTop: 10 }}>
            Possível choque: {short(c.a.instituicao)} ({formatBr(c.da.inicio)}{c.da.projected ? ', previsto' : ''}) e {short(c.b.instituicao)} ({formatBr(c.dbb.inicio)}{c.dbb.projected ? ', previsto' : ''}). Confira quando os editais saírem.
          </div>
        ))}
        {upcoming.length > 0 && (
          <div style={{ marginTop: 12 }}>
            <strong className="small">Próximas 3 semanas</strong>
            {upcoming.map(({ e, d }, i) => <div key={i} className="small" style={{ marginTop: 4 }}><span className="mono">{formatBr(d.inicio)}</span> · {short(e.instituicao)}: {d.rotulo}</div>)}
          </div>
        )}
      </div>

      <div className="grid2">
        <div className="card">
          <h2>Sugestão para hoje</h2>
          <div className="stack">
            <div className="row spread"><span><strong>Revisão:</strong> {due} cartões</span><Link to="/revisao">Abrir</Link></div>
            {weakest && <div className="row spread"><span><strong>Reforço:</strong> {weakest.e.title} ({weakest.s!.pct}% de acerto)</span><Link to={`/conteudo?eixo=${weakest.e.id}`}>Estudar</Link></div>}
            {untouched && <div className="row spread"><span><strong>Ainda sem questões:</strong> {untouched.title}</span><Link to={`/questoes?eixo=${untouched.id}`}>Treinar</Link></div>}
            <div className="row spread"><span><strong>Simulado curto:</strong> 20 questões{next ? ` no formato ${short(next.e.instituicao)}` : ''}</span><Link to={`/questoes${next ? `?edital=${next.e.id}` : ''}`}>Montar</Link></div>
            <div className="row spread"><span><strong>Simulado da IA:</strong> peça um simulado inteiro no formato do edital</span><Link to="/questoes?tab=ia">Pedir</Link></div>
            <div className="row spread"><span><strong>Discursiva:</strong> um caso, com correção pela IA</span><Link to="/discursiva">Abrir</Link></div>
          </div>
        </div>
        <div className="card">
          <h2>Acerto por eixo (últimos 30 dias)</h2>
          {eixos.map((e) => {
            const x = st.byEixo.get(e.id);
            return (
              <div key={e.id} style={{ marginBottom: 8 }}>
                <div className="row spread small"><span>{e.title}</span><span className="mono">{x ? `${x.pct}% · ${x.done} q` : '—'}</span></div>
                <Bar pct={x?.pct ?? 0} low={!!x && x.pct! < 50} />
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
