import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, uid, nowIso } from '../db';
import { casoPrompt, correcaoPrompt } from '../lib/prompts';
import { parseCasos } from '../lib/importers';
import { parseFrontMatter } from '../lib/frontmatter';
import { estimateLines } from '../lib/text';
import type { Caso, Topic } from '../types';
import { Badge, DraftArea, Empty, Field, Md, PasteBox, PromptBox } from '../ui';

const FORMATOS: Record<string, string> = { INCA: 'INCA · caso em 4 itens de até 10 linhas', USP: 'USP · situação-problema', UNICAMP: 'UNICAMP · 4 questões', livre: 'Livre' };

function Timer() {
  const [left, setLeft] = useState<number | null>(null);
  useEffect(() => { if (left == null || left <= 0) return; const t = setTimeout(() => setLeft(left - 1), 1000); return () => clearTimeout(t); }, [left]);
  if (left == null) return <button onClick={() => setLeft(15 * 60)}>Cronômetro 15 min</button>;
  return <span className="row"><span className="mono" style={{ color: left === 0 ? 'var(--red)' : undefined }}>{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</span><button onClick={() => setLeft(null)}>Parar</button></span>;
}

function CasoView({ caso }: { caso: Caso }) {
  const saveItem = async (k: number, v: string) => {
    const c = await db.casos.get(caso.id); if (!c) return;
    await db.casos.update(caso.id, { itens: c.itens.map((it, j) => (j === k ? { ...it, resposta: v } : it)) });
  };
  return (
    <div className="stack">
      <div className="card">
        <div className="row spread"><h2 style={{ margin: 0 }}>{caso.titulo}</h2><div className="row"><Badge>{FORMATOS[caso.formato] ?? caso.formato}</Badge>{caso.fonte === 'ia' && <Badge tone="orange">gerado por IA</Badge>}<Timer /></div></div>
        <div style={{ marginTop: 10 }}><Md text={caso.enunciado} /></div>
      </div>
      {caso.itens.map((it, k) => {
        const lines = estimateLines(it.resposta);
        const over = it.limiteLinhas != null && lines > it.limiteLinhas;
        return (
          <div className="card stack" key={k}>
            <div className="row spread"><strong>Item {k + 1}. <span style={{ fontWeight: 400 }}><Md text={it.texto} /></span></strong>
              <span className="small" style={{ color: over ? 'var(--red)' : 'var(--muted)' }}>{lines}{it.limiteLinhas ? ` / ${it.limiteLinhas}` : ''} linhas (estimativa)</span></div>
            <DraftArea className="lined" style={{ minHeight: Math.max(5, it.limiteLinhas ?? 8) * 24 + 16 }} value={it.resposta} onSave={(v) => saveItem(k, v)} aria-label={`Resposta do item ${k + 1}`} placeholder="Escreva como na prova. Equações com $...$" />
            {over && <div className="err">Passou do limite de linhas. Na prova, o texto excedente não seria corrigido.</div>}
          </div>
        );
      })}
      <PromptBox title="Prompt de correção" hint="Cole na IA. A correção volta como estimativa." text={correcaoPrompt(caso)} />
      <div className="card">
        <PasteBox label="Cole a correção da IA (Markdown com front matter)" button="Salvar correção" onApply={async (t) => {
          const { data, body } = parseFrontMatter(t);
          const scores: Record<string, number> = {};
          for (const [k, v] of Object.entries((data.notas ?? {}) as Record<string, unknown>)) { const n = Number(v); if (Number.isFinite(n)) scores[k] = n; }
          const c = await db.casos.get(caso.id); if (!c) return;
          await db.casos.update(caso.id, { avaliacoes: [{ id: uid(), source: 'ia', scores, markdown: body.trim() || t, createdAt: nowIso() }, ...c.avaliacoes] });
          return 'Correção salva.';
        }} />
      </div>
      {caso.avaliacoes.map((a) => (
        <div className="card" key={a.id}>
          <div className="row spread"><div className="row"><Badge tone="orange">estimativa de IA</Badge><span className="small muted">{new Date(a.createdAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</span>
            {Object.entries(a.scores).map(([k, v]) => <Badge key={k}>{k}: {v}</Badge>)}</div>
            <button onClick={() => db.casos.update(caso.id, { avaliacoes: caso.avaliacoes.filter((x) => x.id !== a.id) })}>Apagar</button></div>
          <div style={{ marginTop: 8 }}><Md text={a.markdown} /></div>
        </div>
      ))}
      <div className="row">
        <button onClick={async () => { const c = await db.casos.get(caso.id); if (c && confirm('Apagar as respostas e começar de novo?')) await db.casos.update(caso.id, { itens: c.itens.map((i) => ({ ...i, resposta: '' })) }); }}>Limpar respostas</button>
        <button className="danger" onClick={() => confirm('Apagar este caso?') && db.casos.delete(caso.id)}>Apagar caso</button>
      </div>
    </div>
  );
}

function NovoCaso({ topics, onCreated }: { topics: Topic[]; onCreated: (id: string) => void }) {
  const [formato, setFormato] = useState('INCA');
  const [topic, setTopic] = useState('');
  const [manual, setManual] = useState({ titulo: '', enunciado: '', itens: '' });
  const t = topics.find((x) => x.id === topic) ?? null;
  return (
    <div className="grid2">
      <div className="card stack">
        <h2>Gerar caso com IA</h2>
        <Field label="Formato"><select value={formato} onChange={(e) => setFormato(e.target.value)}>{Object.entries(FORMATOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
        <Field label="Tópico (opcional)"><select value={topic} onChange={(e) => setTopic(e.target.value)}>
          <option value="">Qualquer</option>{topics.filter((x) => !x.parentId).map((p) => <optgroup key={p.id} label={p.title}>{topics.filter((x) => x.parentId === p.id).map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}</optgroup>)}
        </select></Field>
        <PromptBox compact title="Prompt de caso" text={casoPrompt(t, formato)} />
        <PasteBox label="Cole o JSON do caso" button="Adicionar" onApply={async (txt) => { const c = parseCasos(txt, topics, t?.id ?? null); await db.casos.bulkPut(c); if (c[0]) onCreated(c[0].id); return `${c.length} caso(s) adicionado(s).`; }} />
      </div>
      <div className="card stack">
        <h2>Escrever um caso (ex.: de prova anterior)</h2>
        <Field label="Título"><input value={manual.titulo} onChange={(e) => setManual({ ...manual, titulo: e.target.value })} /></Field>
        <Field label="Enunciado"><textarea value={manual.enunciado} onChange={(e) => setManual({ ...manual, enunciado: e.target.value })} /></Field>
        <Field label="Itens (um por linha)"><textarea value={manual.itens} onChange={(e) => setManual({ ...manual, itens: e.target.value })} /></Field>
        <div><button className="primary" disabled={!manual.titulo.trim() || !manual.itens.trim()} onClick={async () => {
          const id = uid();
          await db.casos.put({ id, topicId: t?.id ?? null, titulo: manual.titulo, formato, enunciado: manual.enunciado, fonte: 'minha', avaliacoes: [], createdAt: nowIso(),
            itens: manual.itens.split('\n').filter((l) => l.trim()).map((l) => ({ texto: l.trim(), limiteLinhas: formato === 'INCA' ? 10 : null, resposta: '' })) });
          setManual({ titulo: '', enunciado: '', itens: '' }); onCreated(id);
        }}>Criar</button></div>
      </div>
    </div>
  );
}

export default function Discursiva() {
  const casos = useLiveQuery(() => db.casos.orderBy('id').toArray(), []);
  const topics = useLiveQuery(() => db.topics.toArray(), []);
  const [sel, setSel] = useState<string | null>(null);
  const [novo, setNovo] = useState(false);
  if (!casos || !topics) return null;
  const sorted = [...casos].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const cur = sorted.find((c) => c.id === sel) ?? (novo ? undefined : sorted[0]);
  return (
    <div className="stack">
      <div className="row spread"><div><h1>Discursiva</h1><div className="muted small">Casos clínicos e situações-problema no formato de cada edital, com contador de linhas e correção pela IA.</div></div>
        <button className="primary" onClick={() => setNovo(!novo)}>{novo ? 'Fechar' : '+ Novo caso'}</button></div>
      {novo && <NovoCaso topics={topics} onCreated={(id) => { setSel(id); setNovo(false); }} />}
      <div className="split">
        <div className="narrow card" style={{ maxWidth: 320 }}>
          <h2>Casos</h2>
          {sorted.length === 0 && <div className="muted">Nenhum caso.</div>}
          {sorted.map((c) => {
            const done = c.itens.filter((i) => i.resposta.trim()).length;
            return (
              <button key={c.id} className="ghost" style={{ width: '100%', justifyContent: 'space-between', textAlign: 'left', background: cur?.id === c.id ? 'var(--teal-tint)' : undefined }} onClick={() => { setSel(c.id); setNovo(false); }}>
                <span>{c.titulo}<div className="tiny muted">{c.formato} · {done}/{c.itens.length} respondidos{c.avaliacoes.length ? ' · corrigido' : ''}</div></span>
              </button>
            );
          })}
        </div>
        <div className="wide">{cur ? <CasoView key={cur.id} caso={cur} /> : !novo && <Empty>Crie um caso para começar.</Empty>}</div>
      </div>
    </div>
  );
}
