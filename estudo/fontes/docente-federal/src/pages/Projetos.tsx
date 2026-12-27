import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, uid, nowIso } from '../db';
import SectionEditor from '../components/SectionEditor';
import { Badge, Empty, Field, FilePick, storeFiles } from '../ui';
import { countWords } from '../lib/latex';
import type { SectionKind } from '../types';

function Submetidos() {
  const projects = useLiveQuery(() => db.projects.toArray(), []);
  const contests = useLiveQuery(() => db.contests.toArray(), []);
  const files = useLiveQuery(() => db.files.toArray(), []);
  if (!projects || !contests || !files) return null;
  async function add() {
    await db.projects.put({ id: uid(), contestId: null, titulo: 'Novo projeto submetido', nota: '', fileIds: [], itensAtendidos: [], createdAt: nowIso() });
  }
  return (
    <div className="stack">
      <div className="row spread"><p className="muted" style={{ margin: 0 }}>Projetos que você já submeteu (PDF, slides, ZIP com .tex), com os itens que o edital pedia.</p><button className="primary" onClick={add}>+ Registrar projeto</button></div>
      {projects.length === 0 && <Empty>Nenhum projeto registrado.</Empty>}
      {projects.map((p) => {
        const c = contests.find((x) => x.id === p.contestId);
        const itens = c?.projectReq?.itens ?? [];
        return (
          <div className="card stack" key={p.id}>
            <div className="grid2">
              <Field label="Título"><input value={p.titulo} onChange={(e) => db.projects.update(p.id, { titulo: e.target.value })} /></Field>
              <Field label="Concurso">
                <select value={p.contestId ?? ''} onChange={(e) => db.projects.update(p.id, { contestId: e.target.value || null, itensAtendidos: [] })}>
                  <option value="">—</option>{contests.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
                </select>
              </Field>
            </div>
            {itens.length > 0 && (
              <div><strong className="small">Itens do edital atendidos</strong>
                {itens.map((it) => (
                  <label key={it} className="row small"><input type="checkbox" checked={p.itensAtendidos.includes(it)}
                    onChange={(e) => db.projects.update(p.id, { itensAtendidos: e.target.checked ? [...p.itensAtendidos, it] : p.itensAtendidos.filter((x) => x !== it) })} /> {it}</label>
                ))}
                <Badge tone={p.itensAtendidos.length === itens.length ? 'green' : 'amber'}>{p.itensAtendidos.length}/{itens.length}</Badge>
              </div>
            )}
            <Field label="Notas"><textarea style={{ minHeight: 60 }} value={p.nota} onChange={(e) => db.projects.update(p.id, { nota: e.target.value })} /></Field>
            <div className="row">
              <FilePick label="+ Anexar arquivo (PDF, slides, ZIP…)" multiple onFiles={async (fs) => db.projects.update(p.id, { fileIds: [...p.fileIds, ...(await storeFiles(fs))] })} />
              {p.fileIds.map((fid) => { const f = files.find((x) => x.id === fid); return f && (
                <span key={fid} className="small"><a href="#" onClick={(e) => { e.preventDefault(); window.open(URL.createObjectURL(f.blob), '_blank'); }}>{f.name}</a> <a href="#" onClick={(e) => { e.preventDefault(); db.projects.update(p.id, { fileIds: p.fileIds.filter((x) => x !== fid) }); }}>×</a></span>
              ); })}
              <span style={{ flex: 1 }} /><button className="danger" onClick={() => confirm('Apagar este registro?') && db.projects.delete(p.id)}>Apagar</button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Atelie({ kinds, title }: { kinds: SectionKind[]; title: string }) {
  const sections = useLiveQuery(() => db.sections.toArray(), []);
  const [editing, setEditing] = useState<string | null>(null);
  if (!sections) return null;
  const list = sections.filter((s) => kinds.includes(s.kind));
  async function add(kind: SectionKind) {
    const id = uid();
    await db.sections.put({ id, kind, title: kind === 'proposta' ? 'Proposta de trabalho' : 'Nova seção', body: '', figures: [], parts: [], tags: [], version: 1, evaluations: [], updatedAt: nowIso() });
    setEditing(id);
  }
  return (
    <div className="stack">
      <div className="row spread">
        <p className="muted" style={{ margin: 0 }}>{title}</p>
        <div className="row">
          {kinds.includes('secao') && <button className="primary" onClick={() => add('secao')}>+ Nova seção</button>}
          {kinds.includes('proposta') && <button onClick={() => add('proposta')}>+ Proposta de trabalho</button>}
          {kinds.includes('memorial') && <button className="primary" onClick={() => add('memorial')}>+ Nova seção do memorial</button>}
        </div>
      </div>
      {list.length === 0 && <Empty>Nada aqui ainda.</Empty>}
      {list.map((s) => {
        const ia = s.evaluations.filter((e) => e.source === 'ia').length;
        return (
          <div key={s.id} className="card row spread" style={{ cursor: 'pointer', marginBottom: 8 }} onClick={() => setEditing(s.id)}>
            <div><strong>{s.title}</strong><div className="small muted">{s.kind === 'proposta' ? 'Proposta · ' : ''}{countWords(s.body)} palavras · {s.figures.length} figura(s)</div></div>
            <div className="row">{ia > 0 && <Badge tone="amber">{ia} estimativa(s) de IA</Badge>}
              <button className="danger" onClick={(e) => { e.stopPropagation(); if (confirm('Apagar esta seção?')) { db.sections.delete(s.id); if (editing === s.id) setEditing(null); } }}>Apagar</button></div>
          </div>
        );
      })}
      {editing && <SectionEditor key={editing} sectionId={editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

export { Atelie };

export default function Projetos() {
  const [tab, setTab] = useState<'sub' | 'atelie'>('sub');
  return (
    <div>
      <h1>Projetos</h1>
      <div className="tabs" style={{ cursor: 'pointer' }}>
        <a className={tab === 'sub' ? 'active' : ''} onClick={() => setTab('sub')}>Submetidos</a>
        <a className={tab === 'atelie' ? 'active' : ''} onClick={() => setTab('atelie')}>Ateliê (seções reutilizáveis)</a>
      </div>
      {tab === 'sub' ? <Submetidos /> : <Atelie kinds={['secao', 'proposta']} title="Blocos reutilizáveis (ex.: pinça óptica, holografia, interação luz-matéria) e propostas de trabalho. Cada um tem avaliação como membro de banca. Monte o projeto final na aba do concurso." />}
    </div>
  );
}
