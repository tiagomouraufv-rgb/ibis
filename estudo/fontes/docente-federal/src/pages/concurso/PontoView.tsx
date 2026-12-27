import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, uid, nowIso } from '../../db';
import { researchPrompt, correctionPrompt } from '../../lib/prompts';
import { parseFrontMatter } from '../../lib/frontmatter';
import MaterialEditor, { TYPE_LABEL, STATE_LABEL, MarkdownPreview } from '../../components/MaterialEditor';
import { Badge, Field, PromptBox, useMsg } from '../../ui';
import type { Coverage, Material, MaterialType } from '../../types';

function newMaterial(title: string, type: MaterialType, topicIds: string[], body = '', source: Material['provenance']['source'] = 'minha', verified = true): Material {
  const t = nowIso();
  return { id: uid(), title, type, state: 'rascunho', topicIds, body, links: [], fileIds: [], provenance: { source, verified }, createdAt: t, updatedAt: t };
}

export default function PontoView({ contestId }: { contestId: string }) {
  const { pid = '' } = useParams();
  const point = useLiveQuery(() => db.points.get(pid), [pid]);
  const contest = useLiveQuery(() => db.contests.get(contestId), [contestId]);
  const links = useLiveQuery(() => db.pointMaterials.where('pointId').equals(pid).toArray(), [pid]) ?? [];
  const materials = useLiveQuery(() => db.materials.toArray(), []) ?? [];
  const [editing, setEditing] = useState<string | null>(null);
  const [pick, setPick] = useState('');
  const [essayId, setEssayId] = useState('');
  const [paste, setPaste] = useState('');
  const [pasteKind, setPasteKind] = useState<'pesquisa' | 'correcao'>('pesquisa');
  const { setMsg, el } = useMsg();
  if (!point || !contest) return null;
  const byId = new Map(materials.map((m) => [m.id, m]));
  const linked = links.map((l) => ({ l, m: byId.get(l.materialId) })).filter((x): x is { l: typeof x.l; m: Material } => !!x.m);
  const linkedIds = new Set(links.map((l) => l.materialId));
  const essays = linked.filter((x) => x.m.type === 'redacao');
  const essay = byId.get(essayId) ?? essays[0]?.m;

  async function createHere(type: MaterialType) {
    const m = newMaterial(`${TYPE_LABEL[type]} — ${point!.title}`, type, point!.topicIds);
    await db.materials.put(m);
    await db.pointMaterials.put({ id: uid(), pointId: pid, materialId: m.id, coverage: 'direta' });
    setEditing(m.id);
  }
  async function link() {
    if (!pick) return;
    await db.pointMaterials.put({ id: uid(), pointId: pid, materialId: pick, coverage: 'direta' });
    setPick('');
  }
  async function savePaste() {
    const { data, body } = parseFrontMatter(paste);
    const isR = pasteKind === 'pesquisa';
    const m = newMaterial(
      isR ? `Pesquisa de provas anteriores — ponto ${point!.number}` : `Correção (estimativa de IA) — ponto ${point!.number}`,
      isR ? 'referencia' : 'nota', point!.topicIds, paste, isR ? 'pesquisa' : 'ia', false);
    m.provenance.note = isR ? 'Resultado de pesquisa feito por IA: confira as fontes antes de confiar.' : 'Avaliação estimada por IA, não é nota oficial.';
    await db.materials.put(m);
    await db.pointMaterials.put({ id: uid(), pointId: pid, materialId: m.id, coverage: isR ? 'complementar' : 'relacionada' });
    setPaste('');
    setMsg({ kind: 'ok', text: `Salvo na biblioteca como “não verificado”${Object.keys(data).length ? '' : ' (sem front matter reconhecido; guardei o texto inteiro)'}. ${body.length} caracteres.` });
  }

  return (
    <div className="stack">
      <div className="row spread">
        <div><Link to=".." relative="path">← Visão geral</Link><h2 style={{ marginTop: 6 }}>Ponto {point.number}: {point.title}</h2></div>
        <div className="row">
          <label className="row"><input type="checkbox" checked={point.done} onChange={(e) => db.points.update(pid, { done: e.target.checked })} /> Estudado</label>
          <label className="row"><input type="checkbox" checked={point.reviewed} onChange={(e) => db.points.update(pid, { reviewed: e.target.checked })} /> Revisado</label>
        </div>
      </div>
      <Field label="Anotações do ponto"><textarea style={{ minHeight: 70 }} value={point.notes} onChange={(e) => db.points.update(pid, { notes: e.target.value })} /></Field>

      <div className="card">
        <div className="row spread"><h3>Materiais deste ponto</h3>
          <div className="row">
            <select value={pick} onChange={(e) => setPick(e.target.value)}>
              <option value="">Vincular da biblioteca…</option>
              {materials.filter((m) => !linkedIds.has(m.id)).map((m) => <option key={m.id} value={m.id}>{m.title}</option>)}
            </select>
            <button disabled={!pick} onClick={link}>Vincular</button>
          </div>
        </div>
        <div className="row" style={{ margin: '8px 0' }}>
          {(['redacao', 'aula', 'plano_aula', 'experimento'] as MaterialType[]).map((t) => <button key={t} onClick={() => createHere(t)}>+ {TYPE_LABEL[t]}</button>)}
        </div>
        {linked.length === 0 && <div className="muted">Nenhum material vinculado.</div>}
        <table><tbody>
          {linked.map(({ l, m }) => (
            <tr key={l.id}>
              <td><a href="#" onClick={(e) => { e.preventDefault(); setEditing(m.id); }}>{m.title}</a> {!m.provenance.verified && m.provenance.source !== 'minha' && <Badge tone="amber">não verificado</Badge>}</td>
              <td>{TYPE_LABEL[m.type]}</td><td><Badge tone={m.state === 'pronto' ? 'green' : ''}>{STATE_LABEL[m.state]}</Badge></td>
              <td><select value={l.coverage} onChange={(e) => db.pointMaterials.update(l.id, { coverage: e.target.value as Coverage })}>
                <option value="direta">direta</option><option value="complementar">complementar</option><option value="relacionada">relacionada</option></select></td>
              <td><button onClick={() => db.pointMaterials.delete(l.id)}>desvincular</button></td>
            </tr>
          ))}
        </tbody></table>
      </div>
      {editing && <MaterialEditor key={editing} materialId={editing} onClose={() => setEditing(null)} />}

      <h2>IA para este ponto</h2>
      <PromptBox title="Pesquisar provas anteriores deste ponto" hint="A IA procura concursos que cobraram o ponto e o que pediram. Confira as fontes." text={researchPrompt(contest, point)} />
      <div className="card stack">
        <h3>Corrigir uma redação</h3>
        {essays.length === 0 ? <div className="muted">Vincule uma redação a este ponto para gerar o prompt de correção.</div> : (
          <>
            <Field label="Redação"><select value={essay?.id} onChange={(e) => setEssayId(e.target.value)}>{essays.map((x) => <option key={x.m.id} value={x.m.id}>{x.m.title}</option>)}</select></Field>
            {essay && <PromptBox title="Prompt de correção" hint="Usa o barema da redação deste concurso." text={correctionPrompt(point, contest.rubricEssay, essay.body)} />}
          </>
        )}
      </div>
      <div className="card stack">
        <h3>Trazer a resposta da IA</h3>
        <div className="row">
          <select value={pasteKind} onChange={(e) => setPasteKind(e.target.value as 'pesquisa' | 'correcao')}>
            <option value="pesquisa">Resultado de pesquisa</option><option value="correcao">Resultado de correção</option>
          </select>
          <span className="muted small">Cole o Markdown devolvido pela IA. Fica salvo como “não verificado”.</span>
        </div>
        <textarea className="mono" value={paste} onChange={(e) => setPaste(e.target.value)} />
        {paste.trim() && <details><summary>Pré-visualizar</summary><MarkdownPreview md={parseFrontMatter(paste).body} /></details>}
        <div><button className="primary" disabled={!paste.trim()} onClick={savePaste}>Salvar na biblioteca</button></div>
        {el}
      </div>
    </div>
  );
}
