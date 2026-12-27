import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, uid, nowIso, saveFile } from '../db';
import { bancaPrompt, BANCA_PROFILES, type BancaProfile } from '../lib/prompts';
import { parseFrontMatter } from '../lib/frontmatter';
import { countWords, estimatePages } from '../lib/latex';
import { MarkdownPreview } from './MaterialEditor';
import { Badge, Field, FilePick, PromptBox, useMsg } from '../ui';
import type { Section } from '../types';

const PROPOSAL_PARTS = ['Plano de trabalho', 'Cronograma', 'Objetivos específicos', 'Metodologia', 'Resultados esperados', 'Orçamento / infraestrutura', 'Referências'];
const PROFILE_LABEL: Record<BancaProfile, string> = { esp: 'Especialista da subárea', outra: 'Professor de outra subárea', coord: 'Coordenador de colegiado' };

export default function SectionEditor({ sectionId, onClose }: { sectionId: string; onClose: () => void }) {
  const stored = useLiveQuery(() => db.sections.get(sectionId), [sectionId]);
  const [s, setS] = useState<Section | null>(null);
  const [profile, setProfile] = useState<BancaProfile>('esp');
  const [paste, setPaste] = useState('');
  const [mine, setMine] = useState('');
  const { setMsg, el } = useMsg();
  const mexeu = useRef(false); // há edição ainda não gravada
  useEffect(() => { if (stored && !mexeu.current) setS(stored); }, [stored]);
  useEffect(() => {
    if (!s || !mexeu.current) return;
    const t = setTimeout(() => { mexeu.current = false; void db.sections.put({ ...s, updatedAt: nowIso() }); }, 400);
    return () => clearTimeout(t);
  }, [s]);
  if (!s) return null;
  const set = (p: Partial<Section>) => { mexeu.current = true; setS({ ...s, ...p }); };

  function saveEvaluation(source: 'ia' | 'minha' | 'banca') {
    const text = source === 'minha' ? mine : paste;
    const { data, body } = parseFrontMatter(text);
    const scores: Record<string, number> = {};
    const raw = (data.notas ?? {}) as Record<string, unknown>;
    for (const [k, v] of Object.entries(raw)) { const n = Number(v); if (Number.isFinite(n)) scores[k] = n; }
    set({ evaluations: [...s!.evaluations, { id: uid(), source, perfil: typeof data.perfil === 'string' ? data.perfil : profile, scores, markdown: body.trim() || text, createdAt: nowIso() }] });
    if (source === 'minha') setMine(''); else setPaste('');
    setMsg({ kind: 'ok', text: 'Avaliação salva.' });
  }
  const words = countWords(s.body);

  return (
    <div className="card stack">
      <div className="row spread">
        <h2>{s.kind === 'proposta' ? 'Proposta de trabalho' : s.kind === 'memorial' ? 'Seção do memorial' : 'Seção do projeto'}</h2>
        <div className="row"><Badge tone="green">salvo automaticamente</Badge><button onClick={onClose}>Fechar</button></div>
      </div>
      <Field label="Título"><input value={s.title} onChange={(e) => set({ title: e.target.value })} /></Field>
      <Field label="Tags (separadas por vírgula; ajudam a casar com os itens do edital)"><input value={s.tags.join(', ')} onChange={(e) => set({ tags: e.target.value.split(',').map((t) => t.trim()).filter(Boolean) })} /></Field>

      {s.kind === 'proposta' && (
        <div>
          <strong className="small">Partes da proposta (clique para inserir o título no texto)</strong>
          <div className="row" style={{ marginTop: 4 }}>
            {PROPOSAL_PARTS.map((p) => (
              <button key={p} className={s.parts.includes(p) ? 'primary' : ''} onClick={() => !s.parts.includes(p) && set({ parts: [...s.parts, p], body: `${s.body.trimEnd()}\n\n## ${p}\n\n` })}>{p}</button>
            ))}
          </div>
        </div>
      )}

      <div className="row spread"><strong>Texto (Markdown; equações $…$; citações [@chave]; macros [[nome]])</strong><span className="small muted">{words} palavras · ≈ {estimatePages(words, s.figures.length)} pág.</span></div>
      <div className="split">
        <textarea className="mono" style={{ minHeight: 320 }} value={s.body} onChange={(e) => set({ body: e.target.value })} />
        <div className="card" style={{ margin: 0, overflow: 'auto', maxHeight: 460 }}><MarkdownPreview md={s.body} /></div>
      </div>
      <p className="small muted" style={{ margin: 0 }}>Pré-visualização das figuras aparece no LaTeX; aqui o Markdown mostra o texto e as equações.</p>

      <div>
        <div className="row"><strong>Figuras</strong>
          <FilePick label="+ Adicionar figura" accept="image/*,.pdf" onFiles={async ([f]) => {
            const stored = (await saveFile(f)).id; const id = 'fig' + (s.figures.length + 1) + '_' + uid().slice(0, 4);
            set({ figures: [...s.figures, { id, legenda: f.name.replace(/\.\w+$/, ''), fileId: stored }] });
          }} /></div>
        {s.figures.map((f) => (
          <div key={f.id} className="row small" style={{ marginTop: 6 }}>
            <input value={f.legenda} style={{ flex: 1, minWidth: 160 }} onChange={(e) => set({ figures: s.figures.map((x) => (x.id === f.id ? { ...x, legenda: e.target.value } : x)) })} />
            <code>![{f.legenda}](fig:{f.id})</code>
            <button onClick={() => set({ body: `${s.body.trimEnd()}\n\n![${f.legenda}](fig:${f.id})\n` })}>Inserir no texto</button>
            <button onClick={() => set({ figures: s.figures.filter((x) => x.id !== f.id) })}>Remover</button>
          </div>
        ))}
      </div>

      <h2>Avaliação como banca</h2>
      <Field label="Perfil do membro da banca">
        <select value={profile} onChange={(e) => setProfile(e.target.value as BancaProfile)}>{(Object.keys(BANCA_PROFILES) as BancaProfile[]).map((k) => <option key={k} value={k}>{PROFILE_LABEL[k]}</option>)}</select>
      </Field>
      <PromptBox title="Prompt de avaliação" hint="Cole na IA; ela julga só este trecho." text={bancaPrompt(s, profile)} />
      <textarea className="mono" placeholder="Cole aqui a resposta da IA (Markdown com front matter)" value={paste} onChange={(e) => setPaste(e.target.value)} />
      <div className="row"><button className="primary" disabled={!paste.trim()} onClick={() => saveEvaluation('ia')}>Salvar como “estimativa de IA”</button></div>
      <details><summary>Registrar minha própria avaliação / de uma banca real</summary>
        <textarea placeholder="Comentários" value={mine} onChange={(e) => setMine(e.target.value)} />
        <div className="row"><button disabled={!mine.trim()} onClick={() => saveEvaluation('minha')}>Salvar como minha</button><button disabled={!mine.trim()} onClick={() => saveEvaluation('banca')}>Salvar como de banca real</button></div>
      </details>
      {el}
      {s.evaluations.map((e) => (
        <div className="card" key={e.id} style={{ margin: 0 }}>
          <div className="row spread">
            <div className="row"><Badge tone={e.source === 'ia' ? 'amber' : 'green'}>{e.source === 'ia' ? 'estimativa de IA' : e.source === 'minha' ? 'minha avaliação' : 'banca real'}</Badge>{e.perfil && e.source === 'ia' && <span className="small muted">{e.perfil}</span>}<span className="small muted">{e.createdAt.slice(0, 10)}</span></div>
            <button onClick={() => set({ evaluations: s.evaluations.filter((x) => x.id !== e.id) })}>apagar</button>
          </div>
          {Object.keys(e.scores).length > 0 && <div className="row small">{Object.entries(e.scores).map(([k, v]) => <Badge key={k}>{k}: {v}</Badge>)}</div>}
          <MarkdownPreview md={e.markdown} />
        </div>
      ))}
    </div>
  );
}
