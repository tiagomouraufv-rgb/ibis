import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, uid, nowIso } from '../db';
import MaterialEditor, { TYPE_LABEL, STATE_LABEL } from '../components/MaterialEditor';
import { Badge, Empty } from '../ui';
import type { MaterialType } from '../types';

export default function Biblioteca() {
  const topics = useLiveQuery(() => db.topics.toArray(), []);
  const materials = useLiveQuery(() => db.materials.toArray(), []);
  const [sel, setSel] = useState<string>('');
  const [type, setType] = useState<'' | MaterialType>('');
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [newTopic, setNewTopic] = useState('');
  if (!topics || !materials) return null;
  const parents = topics.filter((t) => !t.parentId).sort((a, b) => a.order - b.order);
  const childIds = (pid: string) => topics.filter((t) => t.parentId === pid).map((t) => t.id);
  const inSel = (topicIds: string[]) => {
    if (!sel) return true;
    const isParent = parents.some((p) => p.id === sel);
    const wanted = isParent ? [sel, ...childIds(sel)] : [sel];
    return topicIds.some((t) => wanted.includes(t));
  };
  const list = materials
    .filter((m) => m.state !== 'arquivado' && inSel(m.topicIds) && (!type || m.type === type) && (!q || m.title.toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const count = (ids: string[]) => materials.filter((m) => m.state !== 'arquivado' && m.topicIds.some((t) => ids.includes(t))).length;

  async function create() {
    const t = nowIso();
    const id = uid();
    await db.materials.put({ id, title: 'Novo material', type: 'nota', state: 'rascunho', topicIds: sel ? [sel] : [], body: '', links: [], fileIds: [], provenance: { source: 'minha', verified: true }, createdAt: t, updatedAt: t });
    setEditing(id);
  }
  async function addTopic() {
    if (!newTopic.trim()) return;
    const parent = parents.find((p) => p.id === sel);
    await db.topics.put({ id: uid(), parentId: parent ? parent.id : null, title: newTopic.trim(), order: Date.now() });
    setNewTopic('');
  }

  return (
    <div>
      <div className="row spread"><h1>Biblioteca</h1><button className="primary" onClick={create}>+ Novo material</button></div>
      <p className="muted">Materiais reutilizáveis por área/tópico: uma aula serve a vários pontos e concursos.</p>
      <div className="grid2" style={{ gridTemplateColumns: 'minmax(220px, 280px) 1fr' }}>
        <div className="card">
          <div className="check" style={{ padding: 4 }}><a href="#" onClick={(e) => { e.preventDefault(); setSel(''); }} style={{ fontWeight: sel === '' ? 700 : 400 }}>Todos ({materials.filter((m) => m.state !== 'arquivado').length})</a></div>
          {parents.map((p) => (
            <div key={p.id}>
              <div style={{ padding: '6px 4px' }}><a href="#" onClick={(e) => { e.preventDefault(); setSel(p.id); }} style={{ fontWeight: sel === p.id ? 700 : 600 }}>{p.title}</a> <span className="muted small">{count([p.id, ...childIds(p.id)])}</span></div>
              {topics.filter((t) => t.parentId === p.id).sort((a, b) => a.order - b.order).map((t) => (
                <div key={t.id} style={{ padding: '3px 4px 3px 18px' }}><a href="#" onClick={(e) => { e.preventDefault(); setSel(t.id); }} style={{ fontWeight: sel === t.id ? 700 : 400 }}>{t.title}</a> <span className="muted small">{count([t.id])}</span></div>
              ))}
            </div>
          ))}
          <div className="row" style={{ marginTop: 10 }}>
            <input placeholder={parents.some((p) => p.id === sel) ? 'Novo subtópico' : 'Nova área'} value={newTopic} onChange={(e) => setNewTopic(e.target.value)} style={{ flex: 1, minWidth: 0 }} />
            <button onClick={addTopic}>+</button>
          </div>
        </div>
        <div>
          <div className="row" style={{ marginBottom: 10 }}>
            <input placeholder="Buscar por título…" value={q} onChange={(e) => setQ(e.target.value)} style={{ flex: 1 }} />
            <select value={type} onChange={(e) => setType(e.target.value as '' | MaterialType)}>
              <option value="">Todos os tipos</option>{Object.entries(TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
          {list.length === 0 && <Empty>Nenhum material aqui.</Empty>}
          {list.map((m) => (
            <div key={m.id} className="card row spread" style={{ marginBottom: 8, cursor: 'pointer' }} onClick={() => setEditing(m.id)}>
              <div><strong>{m.title}</strong><div className="small muted">{TYPE_LABEL[m.type]} · {m.topicIds.map((t) => topics.find((x) => x.id === t)?.title).filter(Boolean).join(', ') || 'sem tópico'}</div></div>
              <div className="row">{!m.provenance.verified && m.provenance.source !== 'minha' && <Badge tone="amber">não verificado</Badge>}<Badge tone={m.state === 'pronto' ? 'green' : ''}>{STATE_LABEL[m.state]}</Badge></div>
            </div>
          ))}
        </div>
      </div>
      {editing && <div style={{ marginTop: 14 }}><MaterialEditor key={editing} materialId={editing} onClose={() => setEditing(null)} /></div>}
    </div>
  );
}
