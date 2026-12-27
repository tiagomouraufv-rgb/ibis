import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, DEFAULT_RULE, getSetting, setSetting } from '../../db';
import { coverageMatrix, typesForPoint } from '../../lib/coverage';
import { TYPE_LABEL } from '../../components/MaterialEditor';
import { Badge } from '../../ui';
import type { MaterialType, ReadyRule, MaterialState } from '../../types';

const COLS: MaterialType[] = ['redacao', 'aula', 'plano_aula', 'experimento'];

export default function Matriz({ contestId }: { contestId: string }) {
  const points = useLiveQuery(() => db.points.where('contestId').equals(contestId).sortBy('number'), [contestId]);
  const links = useLiveQuery(() => db.pointMaterials.toArray(), []);
  const materials = useLiveQuery(() => db.materials.toArray(), []);
  const rule = useLiveQuery(() => getSetting<ReadyRule>('readyRule', DEFAULT_RULE), []);
  if (!points || !links || !materials || !rule) return null;
  const matrix = coverageMatrix(points, links, materials, rule);
  const byId = new Map(materials.map((m) => [m.id, m]));
  const setRule = (p: Partial<ReadyRule>) => setSetting('readyRule', { ...rule, ...p });
  return (
    <div className="stack">
      <div className="card">
        <div className="row spread"><h2>Quando um ponto está “pronto”?</h2><Badge tone="blue">{matrix.ready}/{matrix.total} prontos</Badge></div>
        <div className="row">
          <span>Pelo menos</span>
          <input type="number" min={1} style={{ width: 64 }} value={rule.minMaterials} onChange={(e) => setRule({ minMaterials: Math.max(1, Number(e.target.value)) })} />
          <span>material(is) no estado</span>
          <select value={rule.requireState} onChange={(e) => setRule({ requireState: e.target.value as MaterialState })}>
            <option value="rascunho">rascunho ou mais</option><option value="revisao">em revisão ou mais</option><option value="pronto">pronto</option>
          </select>
          <label className="row"><input type="checkbox" checked={rule.requireDirect} onChange={(e) => setRule({ requireDirect: e.target.checked })} /> exigir ao menos um com cobertura direta</label>
        </div>
      </div>
      <div className="card scroll">
        <table>
          <thead><tr><th>Ponto</th>{COLS.map((c) => <th key={c}>{TYPE_LABEL[c]}</th>)}<th>Situação</th></tr></thead>
          <tbody>
            {points.map((p, i) => {
              const row = matrix.rows[i];
              const types = typesForPoint(p.id, links, byId);
              return (
                <tr key={p.id} className={row.ready ? 'cell-ready' : row.count ? 'cell-part' : 'cell-none'}>
                  <td><Link to={`../ponto/${p.id}`} relative="path">{p.number}. {p.title}</Link></td>
                  {COLS.map((c) => <td key={c}>{types.has(c) ? '✓' : '—'}</td>)}
                  <td>{row.ready ? <Badge tone="green">pronto</Badge> : row.count ? <Badge tone="amber">{row.count} material(is), incompleto</Badge> : <Badge tone="red">sem material</Badge>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {points.length === 0 && <div className="muted">Sem pontos. Importe o edital.</div>}
      </div>
    </div>
  );
}
