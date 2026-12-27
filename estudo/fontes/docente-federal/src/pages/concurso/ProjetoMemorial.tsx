import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, uid } from '../../db';
import { buildLatexZip, countWords, estimatePages } from '../../lib/latex';
import { download } from '../../lib/files';
import { Badge, Field, useMsg } from '../../ui';
import type { LatexProject, Section } from '../../types';

export default function ProjetoMemorial({ contestId }: { contestId: string }) {
  const [kind, setKind] = useState<'projeto' | 'memorial'>('projeto');
  const contest = useLiveQuery(() => db.contests.get(contestId), [contestId]);
  const sections = useLiveQuery(() => db.sections.toArray(), []);
  const saved = useLiveQuery(() => db.latex.where('contestId').equals(contestId).toArray(), [contestId]);
  const [lp, setLp] = useState<LatexProject | null>(null);
  const [macros, setMacros] = useState('');
  const { setMsg, el } = useMsg();

  useEffect(() => {
    if (!saved) return;
    const found = saved.find((x) => x.kind === kind);
    const next: LatexProject = found ?? { id: uid(), contestId, kind, mode: kind === 'projeto' ? 'chapter' : 'section', title: '', author: '', order: [], excluded: [], macros: {}, bib: '' };
    setLp(next);
    setMacros(Object.entries(next.macros).map(([k, v]) => `${k}=${v}`).join('\n'));
  }, [saved, kind, contestId]);

  if (!contest || !sections || !lp) return null;
  const req = kind === 'projeto' ? contest.projectReq : contest.memorialReq;
  const pool = sections.filter((s) => (kind === 'projeto' ? s.kind !== 'memorial' : s.kind === 'memorial'));
  const byId = new Map(pool.map((s) => [s.id, s]));
  const chosen = lp.order.map((id) => byId.get(id)).filter((s): s is Section => !!s && !lp.excluded.includes(s.id));
  const available = pool.filter((s) => !lp.order.includes(s.id));
  const words = chosen.reduce((n, s) => n + countWords(s.body), 0);
  const figs = chosen.reduce((n, s) => n + s.figures.length, 0);
  const pages = estimatePages(words, figs);
  const limit = req?.limitePaginas ?? null;

  const save = (p: Partial<LatexProject>) => { const n = { ...lp, ...p }; setLp(n); db.latex.put(n); };
  const move = (i: number, d: number) => { const o = [...lp.order]; const j = i + d; if (j < 0 || j >= o.length) return; [o[i], o[j]] = [o[j], o[i]]; save({ order: o }); };
  const parseMacros = (t: string) => Object.fromEntries(t.split('\n').map((l) => l.split(/=(.*)/s)).filter((a) => a[0]?.trim() && a[1] != null).map((a) => [a[0].trim(), a[1].trim()]));

  async function exportZip() {
    const withFigs = [];
    for (const s of chosen) {
      const figureFiles: Record<string, { name: string; blob: Blob }> = {};
      for (const f of s.figures) {
        const file = await db.files.get(f.fileId);
        if (file) figureFiles[f.id] = { name: `${f.id}-${file.name.replace(/[^\w.\-]+/g, '_')}`, blob: file.blob };
      }
      withFigs.push({ ...s, figureFiles });
    }
    const r = await buildLatexZip({ title: lp!.title || contest!.nome, author: lp!.author, mode: lp!.mode, macros: parseMacros(macros), bib: lp!.bib, sections: withFigs });
    download(r.blob, `${kind}-${contest!.nome.replace(/\W+/g, '_')}.zip`);
    setMsg({ kind: 'note', text: `Pacote gerado (${r.files.length} arquivos). O programa não compila o LaTeX: compile no Overleaf ou localmente e confira equações/figuras.` });
  }

  return (
    <div className="stack">
      <div className="row">
        <button className={kind === 'projeto' ? 'primary' : ''} onClick={() => setKind('projeto')}>Projeto</button>
        <button className={kind === 'memorial' ? 'primary' : ''} onClick={() => setKind('memorial')}>Memorial</button>
      </div>

      <div className="card">
        <h2>O que o edital pede</h2>
        {!req ? <div className="muted">O edital não trouxe exigência de {kind}. (Ou importe a seção “{kind}” na aba Edital.)</div> : (
          <>
            <div className="row">{req.exigido ? <Badge tone="blue">exigido</Badge> : <Badge>não exigido</Badge>}{limit && <Badge>limite {limit} páginas</Badge>}</div>
            {req.itens.length > 0 && <ul>{req.itens.map((i, k) => <li key={k}>{i}</li>)}</ul>}
            {req.criterios.length > 0 && <table><thead><tr><th>Critério</th><th>Peso</th></tr></thead><tbody>{req.criterios.map((c, k) => <tr key={k}><td>{c.criterio}</td><td>{c.peso}</td></tr>)}</tbody></table>}
            {req.observacoes && <p className="muted small">{req.observacoes}</p>}
          </>
        )}
      </div>

      <div className="card stack">
        <h2>Montagem em LaTeX</h2>
        <div className="grid2">
          <Field label="Título do documento"><input value={lp.title} onChange={(e) => save({ title: e.target.value })} /></Field>
          <Field label="Autor"><input value={lp.author} onChange={(e) => save({ author: e.target.value })} /></Field>
          <Field label="Importar seções como">
            <select value={lp.mode} onChange={(e) => save({ mode: e.target.value as 'chapter' | 'section' })}>
              <option value="chapter">Capítulos (classe book)</option><option value="section">Seções (classe article)</option>
            </select>
          </Field>
        </div>
        <div>
          <strong>Seções incluídas (na ordem)</strong>
          {lp.order.length === 0 && <div className="muted">Nenhuma. Adicione abaixo as seções criadas em Projetos ▸ Ateliê.</div>}
          {lp.order.map((id, i) => {
            const s = byId.get(id); if (!s) return null;
            const off = lp.excluded.includes(id);
            return (
              <div className="check" key={id} style={{ opacity: off ? .5 : 1, alignItems: 'center' }}>
                <span style={{ flex: 1 }}>{i + 1}. {s.title} <span className="muted small">· {countWords(s.body)} palavras · {s.figures.length} fig.</span></span>
                <button onClick={() => move(i, -1)} aria-label="Subir">↑</button><button onClick={() => move(i, 1)} aria-label="Descer">↓</button>
                <button onClick={() => save({ excluded: off ? lp.excluded.filter((x) => x !== id) : [...lp.excluded, id] })}>{off ? 'Incluir' : 'Excluir'}</button>
                <button onClick={() => save({ order: lp.order.filter((x) => x !== id) })}>Remover</button>
              </div>
            );
          })}
          {available.length > 0 && (
            <div className="row" style={{ marginTop: 8 }}>
              <select id="add-sec" defaultValue=""
                onChange={(e) => { if (e.target.value) { save({ order: [...lp.order, e.target.value] }); e.target.value = ''; } }}>
                <option value="">+ Adicionar seção…</option>{available.map((s) => <option key={s.id} value={s.id}>{s.title}</option>)}
              </select>
            </div>
          )}
        </div>
        <div className="row">
          <Badge tone={limit && pages > limit ? 'red' : 'blue'}>≈ {pages} página(s)</Badge>
          {limit && <span className="small muted">limite do edital: {limit}{pages > limit ? ' — acima do limite (estimativa)' : ''}</span>}
          <span className="small muted">Estimativa: palavras/450 + figuras×0,3. Não é o resultado da compilação.</span>
        </div>
        {req && req.itens.length > 0 && (
          <div>
            <strong>Itens exigidos × seções</strong>
            {req.itens.map((it, k) => {
              const hit = chosen.find((s) => s.title.toLowerCase().includes(it.toLowerCase().slice(0, 12)) || s.tags.some((t) => it.toLowerCase().includes(t.toLowerCase())));
              return <div key={k} className="small">{hit ? '✓' : '○'} {it}{hit && <span className="muted"> — {hit.title}</span>}</div>;
            })}
            <div className="small muted">Correspondência por título/tags das seções (dica, não garantia).</div>
          </div>
        )}
        <Field label="Macros (uma por linha: nome=definição LaTeX). Use [[nome]] no texto."><textarea className="mono" style={{ minHeight: 70 }} value={macros} onChange={(e) => setMacros(e.target.value)} onBlur={() => save({ macros: parseMacros(macros) })} /></Field>
        <Field label="Referências (BibTeX). Cite com [@chave] no texto."><textarea className="mono" style={{ minHeight: 90 }} value={lp.bib} onChange={(e) => save({ bib: e.target.value })} /></Field>
        <div className="row"><button className="primary" disabled={!chosen.length} onClick={exportZip}>Gerar pacote .tex (ZIP)</button></div>
        {el}
      </div>
    </div>
  );
}
