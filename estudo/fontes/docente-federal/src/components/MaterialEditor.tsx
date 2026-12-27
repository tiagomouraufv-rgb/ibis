import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, nowIso } from '../db';
import { renderMarkdown } from '../lib/markdown';
import { Field, FilePick, storeFiles, Badge } from '../ui';
import type { Material, MaterialState, MaterialType } from '../types';

export const TYPE_LABEL: Record<MaterialType, string> = {
  redacao: 'Redação', aula: 'Aula', plano_aula: 'Plano de aula', experimento: 'Experimento', projeto: 'Projeto', memorial: 'Memorial',
  referencia: 'Referência', artigo: 'Artigo', lista: 'Lista de exercícios', barema: 'Barema', tema: 'Tema', nota: 'Nota', outro: 'Outro',
};
export const STATE_LABEL: Record<MaterialState, string> = { rascunho: 'Rascunho', revisao: 'Em revisão', pronto: 'Pronto', arquivado: 'Arquivado' };

export function MarkdownPreview({ md }: { md: string }) {
  const html = useMemo(() => renderMarkdown(md), [md]);
  return <div className="md" dangerouslySetInnerHTML={{ __html: html }} />;
}

export default function MaterialEditor({ materialId, onClose }: { materialId: string; onClose: () => void }) {
  const stored = useLiveQuery(() => db.materials.get(materialId), [materialId]);
  const topics = useLiveQuery(() => db.topics.toArray(), []) ?? [];
  const files = useLiveQuery(async () => {
    const m = await db.materials.get(materialId);
    return m ? (await db.files.bulkGet(m.fileIds)).filter(Boolean) : [];
  }, [materialId]) ?? [];
  const [m, setM] = useState<Material | null>(null);
  const [preview, setPreview] = useState(true);
  const mexeu = useRef(false); // há edição ainda não gravada
  useEffect(() => { if (stored && !mexeu.current) setM(stored); }, [stored]);
  // salvamento automático com pequeno atraso
  useEffect(() => {
    if (!m || !mexeu.current) return;
    const t = setTimeout(() => { mexeu.current = false; void db.materials.put({ ...m, updatedAt: nowIso() }); }, 400);
    return () => clearTimeout(t);
  }, [m]);
  if (!m) return null;
  const set = (p: Partial<Material>) => { mexeu.current = true; setM({ ...m, ...p }); };
  const parents = topics.filter((t) => !t.parentId).sort((a, b) => a.order - b.order);

  return (
    <div className="card stack">
      <div className="row spread">
        <h2>Editar material</h2>
        <div className="row"><Badge tone="green">salvo automaticamente</Badge><button onClick={onClose}>Fechar</button></div>
      </div>
      <div className="grid2">
        <Field label="Título"><input value={m.title} onChange={(e) => set({ title: e.target.value })} /></Field>
        <Field label="Tipo">
          <select value={m.type} onChange={(e) => set({ type: e.target.value as MaterialType })}>
            {Object.entries(TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Field>
        <Field label="Estado">
          <select value={m.state} onChange={(e) => set({ state: e.target.value as MaterialState })}>
            {Object.entries(STATE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Field>
        <Field label="Origem">
          <select value={m.provenance.source} onChange={(e) => set({ provenance: { ...m.provenance, source: e.target.value as Material['provenance']['source'] } })}>
            <option value="minha">Escrito por mim</option><option value="ia">Gerado por IA</option><option value="pesquisa">Pesquisa (IA)</option><option value="importado">Importado</option>
          </select>
        </Field>
      </div>
      <label className="row small"><input type="checkbox" checked={m.provenance.verified} onChange={(e) => set({ provenance: { ...m.provenance, verified: e.target.checked } })} />
        Conteúdo verificado por mim {!m.provenance.verified && m.provenance.source !== 'minha' && <Badge tone="amber">não verificado</Badge>}</label>
      <Field label="Tópicos da biblioteca">
        <select multiple size={6} value={m.topicIds} onChange={(e) => set({ topicIds: Array.from(e.target.selectedOptions).map((o) => o.value) })}>
          {parents.map((p) => (
            <optgroup key={p.id} label={p.title}>
              {topics.filter((t) => t.parentId === p.id).sort((a, b) => a.order - b.order).map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
            </optgroup>
          ))}
        </select>
      </Field>
      <div className="row spread"><strong>Conteúdo (Markdown; equações com $…$ e $$…$$)</strong>
        <button onClick={() => setPreview(!preview)}>{preview ? 'Esconder pré-visualização' : 'Mostrar pré-visualização'}</button></div>
      <div className={preview ? 'split' : ''}>
        <textarea className="mono" style={{ minHeight: 320 }} value={m.body} onChange={(e) => set({ body: e.target.value })} />
        {preview && <div className="card" style={{ margin: 0, overflow: 'auto', maxHeight: 460 }}><MarkdownPreview md={m.body} /></div>}
      </div>
      <Field label="Links (um por linha)">
        <textarea style={{ minHeight: 60 }} value={m.links.join('\n')} onChange={(e) => set({ links: e.target.value.split('\n').map((s) => s.trim()).filter(Boolean) })} />
      </Field>
      <div>
        <div className="row"><strong>Arquivos</strong>
          <FilePick label="+ Anexar arquivo" multiple onFiles={async (fs) => set({ fileIds: [...m.fileIds, ...(await storeFiles(fs))] })} /></div>
        {files.map((f) => f && (
          <div key={f.id} className="row small" style={{ marginTop: 4 }}>
            <a href="#" onClick={(e) => { e.preventDefault(); window.open(URL.createObjectURL(f.blob), '_blank'); }}>{f.name}</a>
            <span className="muted">{Math.round(f.size / 1024)} KB</span>
            <button onClick={() => set({ fileIds: m.fileIds.filter((x) => x !== f.id) })}>remover</button>
          </div>
        ))}
      </div>
    </div>
  );
}
