import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, nowIso } from '../db';
import { recordAttempt } from '../lib/study';
import { letter } from '../lib/text';
import { DECK_ERROS } from '../seed';
import Calculator from '../components/Calculator';
import type { Question } from '../types';
import { Badge, Bar, Md } from '../ui';

function useClock(startedAt: string | undefined, minutes: number | null | undefined, stopped: boolean) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { if (stopped) return; const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, [stopped]);
  if (!startedAt) return { label: '', over: false };
  const elapsed = Math.floor((now - new Date(startedAt).getTime()) / 1000);
  const total = minutes ? minutes * 60 : null;
  const v = total ? Math.min(total, Math.max(0, total - elapsed)) : Math.max(0, elapsed);
  const h = Math.floor(v / 3600), m = Math.floor((v % 3600) / 60), s = v % 60;
  return { label: `${total ? '' : '+'}${h ? `${h}:` : ''}${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`, over: !!total && elapsed >= total };
}

export default function Simulado() {
  const { id = '' } = useParams();
  const sim = useLiveQuery(() => db.simulados.get(id), [id]);
  const data = useLiveQuery(async () => {
    const s = await db.simulados.get(id);
    if (!s) return null;
    const qs = (await db.questions.bulkGet(s.questionIds)).filter((q): q is Question => !!q);
    return { qs, topics: await db.topics.toArray() };
  }, [id]);
  const [i, setI] = useState(0);
  const [pick, setPick] = useState<number | null>(null);
  const [calc, setCalc] = useState(false);
  const clock = useClock(sim?.startedAt, sim?.tempoMin, !!sim?.finishedAt);
  useEffect(() => { setPick(null); }, [i]);
  useEffect(() => { if (sim && !sim.startedAt) db.simulados.update(sim.id, { startedAt: nowIso() }); }, [sim?.id, sim?.startedAt]); // simulado importado: começa ao abrir
  if (sim === undefined || data === undefined) return null;
  if (!sim || !data) return <div className="card">Simulado não encontrado. <Link to="/questoes">Voltar</Link></div>;
  const { qs, topics } = data;
  if (!qs.length) return <div className="card">Este simulado não tem questões. <Link to="/questoes">Voltar</Link></div>;
  const q = qs[Math.min(i, qs.length - 1)];
  const answered = sim.answers[q.id];
  const revealed = !!sim.finishedAt || (sim.modo === 'treino' && answered != null);
  const tname = (tid: string | null) => topics.find((t) => t.id === tid)?.title ?? '—';
  const correctCount = qs.filter((x) => sim.answers[x.id] === x.correta).length;

  async function confirm() {
    if (pick == null) return;
    await db.simulados.update(id, { answers: { ...sim!.answers, [q.id]: pick } });
    if (sim!.modo === 'treino') await recordAttempt(q, pick, DECK_ERROS, id);
  }
  async function finish() {
    if (sim!.modo === 'prova' && !confirmUnanswered()) return;
    if (sim!.modo === 'prova') for (const x of qs) { const a = sim!.answers[x.id]; if (a != null) await recordAttempt(x, a, DECK_ERROS, id); }
    await db.simulados.update(id, { finishedAt: nowIso() });
  }
  function confirmUnanswered() {
    const blank = qs.filter((x) => sim!.answers[x.id] == null).length;
    return blank === 0 || window.confirm(`${blank} questão(ões) em branco. Finalizar mesmo assim?`);
  }

  if (sim.finishedAt && i === -1) setI(0);
  const byEixo = new Map<string, { n: number; ok: number }>();
  if (sim.finishedAt) for (const x of qs) {
    const e = topics.find((t) => t.id === x.topicId)?.parentId ?? 'outros';
    const s = byEixo.get(e) ?? { n: 0, ok: 0 }; s.n++; if (sim.answers[x.id] === x.correta) s.ok++; byEixo.set(e, s);
  }

  return (
    <div className="stack">
      <div className="row spread">
        <div><Link to="/questoes">← Questões</Link><h1 style={{ marginTop: 6 }}>{sim.nome}</h1>
          <div className="small muted">{qs.length} questões · modo {sim.modo === 'treino' ? 'treino (corrige a cada questão)' : 'prova (gabarito no fim)'}</div></div>
        <div className="row">
          {!sim.finishedAt && <span className="mono" style={{ fontSize: 22, color: clock.over ? 'var(--red)' : undefined }} aria-label="Tempo">{clock.label}</span>}
          <button onClick={() => setCalc(!calc)}>Calculadora</button>
          {!sim.finishedAt && <button className="primary" onClick={finish}>Finalizar</button>}
        </div>
      </div>
      {clock.over && !sim.finishedAt && <div className="note">O tempo acabou. Você pode continuar, mas na prova real teria parado aqui.</div>}

      {sim.finishedAt && (
        <div className="card">
          <div className="row spread"><h2 style={{ margin: 0 }}>Resultado: {correctCount}/{qs.length} ({Math.round((correctCount / qs.length) * 100)}%)</h2><Badge tone="green">erros viraram cartões de revisão</Badge></div>
          <div className="grid3" style={{ marginTop: 10 }}>{[...byEixo].map(([e, s]) => (
            <div key={e}><div className="row spread small"><span>{topics.find((t) => t.id === e)?.title ?? 'Sem tópico'}</span><span className="mono">{s.ok}/{s.n}</span></div><Bar pct={(s.ok / s.n) * 100} low={s.ok / s.n < 0.5} /></div>
          ))}</div>
        </div>
      )}

      <div className="split">
        <div className="wide card stack">
          <div className="row" style={{ gap: 6 }}>
            <Badge>Questão {i + 1} de {qs.length}</Badge><Badge tone="teal">{tname(q.topicId)}</Badge>
            {q.fonte === 'ia' && !q.verificada && <Badge tone="orange">gerada por IA · não verificada</Badge>}
            {q.fonte === 'prova' && <Badge tone="teal">prova anterior{q.fonteRef ? ` · ${q.fonteRef}` : ''}</Badge>}
          </div>
          <Md text={q.enunciado} className="front" />
          <div className="stack">
            {q.alternativas.map((a, k) => {
              const chosen = (answered ?? pick) === k;
              let cls = chosen ? 'sel' : '';
              if (revealed) cls = k === q.correta ? 'right' : answered === k ? 'wrong' : '';
              return (
                <button key={k} className={`alt ${cls}`} disabled={revealed} aria-pressed={chosen}
                  onClick={async () => { if (sim.modo === 'prova') await db.simulados.update(id, { answers: { ...sim.answers, [q.id]: k } }); else setPick(k); }}>
                  <span className="l">{letter(k)}</span><span style={{ flex: 1 }}><Md text={a} /></span>
                  {revealed && k === q.correta && <strong style={{ color: 'var(--green)' }}>correta</strong>}
                  {revealed && answered === k && k !== q.correta && <strong style={{ color: 'var(--red)' }}>sua resposta</strong>}
                </button>
              );
            })}
          </div>
          {sim.modo === 'treino' && !revealed && <div><button className="primary" disabled={pick == null} onClick={confirm}>Confirmar resposta</button></div>}
          {revealed && (
            <div className={answered === q.correta ? 'ok' : 'err'}>
              <strong>{answered == null ? 'Em branco.' : answered === q.correta ? 'Correto.' : `Resposta correta: ${letter(q.correta)}.`}</strong>
              {q.explicacao && <div style={{ color: 'var(--ink)', marginTop: 6 }}><Md text={q.explicacao} /></div>}
            </div>
          )}
          <div className="row spread">
            <button disabled={i === 0} onClick={() => setI(i - 1)}>← Anterior</button>
            <button disabled={i >= qs.length - 1} onClick={() => setI(i + 1)}>Próxima →</button>
          </div>
        </div>
        <div className="narrow card">
          <h2>Questões</h2>
          <div className="navq">
            {qs.map((x, k) => {
              const a = sim.answers[x.id];
              const showRes = !!sim.finishedAt || (sim.modo === 'treino' && a != null);
              const cls = k === i ? 'cur' : showRes ? (a === x.correta ? 'ok' : 'bad') : a != null ? 'ans' : '';
              return <button key={x.id} className={cls} aria-label={`Questão ${k + 1}`} onClick={() => setI(k)}>{k + 1}</button>;
            })}
          </div>
          <div className="tiny muted" style={{ marginTop: 8 }}>{sim.modo === 'prova' && !sim.finishedAt ? 'Destacadas: respondidas.' : 'Verde: acerto · vermelho: erro · escuro: atual'}</div>
        </div>
      </div>
      {calc && <Calculator onClose={() => setCalc(false)} />}
    </div>
  );
}
