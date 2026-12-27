import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db';
import { formatBr } from '../../lib/dates';
import { EditalImporter } from '../Concursos';
import { Field } from '../../ui';

export default function EditalTab({ contestId }: { contestId: string }) {
  const c = useLiveQuery(() => db.contests.get(contestId), [contestId]);
  if (!c) return null;
  return (
    <div className="stack">
      <div className="card stack">
        <h2>Dados do concurso</h2>
        <div className="grid2">
          <Field label="Nome"><input value={c.nome} onChange={(e) => db.contests.update(contestId, { nome: e.target.value })} /></Field>
          <Field label="Instituição"><input value={c.instituicao} onChange={(e) => db.contests.update(contestId, { instituicao: e.target.value })} /></Field>
          <Field label="Edital"><input value={c.edital} onChange={(e) => db.contests.update(contestId, { edital: e.target.value })} /></Field>
        </div>
        <h3>Datas</h3>
        {c.dates.length === 0 ? <div className="muted">Nenhuma data importada.</div> : (
          <table><tbody>{c.dates.map((d, i) => <tr key={i}><td>{d.rotulo}</td><td>{formatBr(d.data)}</td></tr>)}</tbody></table>
        )}
        <Field label="Anotações"><textarea value={c.notes} onChange={(e) => db.contests.update(contestId, { notes: e.target.value })} /></Field>
      </div>
      <div className="card">
        <h2>Reimportar / atualizar edital</h2>
        <p className="muted small">Retificações do edital: gere o JSON de novo com a IA e cole. A reimportação não apaga seu progresso: pontos são mesclados pelo número e seções ausentes ficam como estão.</p>
      </div>
      <EditalImporter contestId={contestId} onDone={() => { /* permanece na aba */ }} />
    </div>
  );
}
