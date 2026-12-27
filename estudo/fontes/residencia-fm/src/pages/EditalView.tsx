import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { z } from 'zod';
import { db, uid } from '../db';
import { useSettings } from '../hooks';
import { tryEvaluate, fmt } from '../lib/formula';
import { scoreBarema, gains } from '../lib/barema';
import { formatBr, seasonDates, todayIso } from '../lib/dates';
import { credMatchPrompt, pastExamsPrompt } from '../lib/prompts';
import { extractJson, parseQuestions } from '../lib/importers';
import { buildProofZip, download, safeName } from '../lib/files';
import { EIXOS } from '../data/conteudo';
import { AREA_LABEL, type Area, type Edital } from '../types';
import { Badge, DraftArea, Field, PasteBox, PromptBox } from '../ui';
import { EditalImporter, STATUS_LABEL } from './Editais';

function Simulator({ e }: { e: Edital }) {
  const nota = e.nota!;
  const vals = { ...Object.fromEntries(nota.variaveis.map((v) => [v.id, Math.round(v.max * 0.6 * 10) / 10])), ...(e.simulacao ?? {}) };
  const r = tryEvaluate(nota.formula, vals);
  const set = (id: string, v: number) => db.editais.update(e.id, { simulacao: { ...vals, [id]: v } });
  const max = tryEvaluate(nota.formula, Object.fromEntries(nota.variaveis.map((v) => [v.id, v.max]))).value;
  const below = r.value != null && nota.minimo != null && r.value < nota.minimo;
  return (
    <div className="card stack">
      <h2>Simulador da nota final</h2>
      <div className="mono small" style={{ background: 'var(--ground)', padding: '8px 10px', borderRadius: 8 }}>nota = {nota.formula}</div>
      {nota.variaveis.map((v) => (
        <label key={v.id} className="f">
          <span>{v.nome} ({v.id}): <strong style={{ color: 'var(--ink)' }}>{fmt(vals[v.id], 1)}</strong> / {v.max}</span>
          <input type="range" min={0} max={v.max} step={v.max / 100} value={vals[v.id]} onChange={(ev) => set(v.id, Number(ev.target.value))} />
        </label>
      ))}
      <div className="row" style={{ alignItems: 'baseline' }}>
        <span className="mono" style={{ fontSize: 36, fontWeight: 700, color: below ? 'var(--red)' : 'var(--teal)' }}>{r.value != null ? fmt(r.value) : '—'}</span>
        <span className="muted small">{r.error ?? (max != null ? `de ${fmt(max)}` : '')}{nota.minimo != null ? ` · mínimo ${fmt(nota.minimo, 1)}${below ? ' (abaixo)' : ''}` : ''}</span>
      </div>
      {nota.observacao && <div className="small muted">{nota.observacao}</div>}
    </div>
  );
}

function CurriculoBarema({ e }: { e: Edital }) {
  const creds = useLiveQuery(() => db.credentials.toArray(), []) ?? [];
  const matches = useLiveQuery(() => db.credMatches.where('editalId').equals(e.id).toArray(), [e.id]) ?? [];
  const files = useLiveQuery(() => db.files.toArray(), []) ?? [];
  const [onlyGrad, setOnlyGrad] = useState(/gradua/i.test(e.baremaObs ?? ''));
  const [item, setItem] = useState('');
  const [cred, setCred] = useState('');
  const score = useMemo(() => scoreBarema(e.barema, matches, creds, onlyGrad), [e.barema, matches, creds, onlyGrad]);
  if (!e.barema.length) return <div className="card"><h2>Currículo</h2><div className="muted">Sem barema cadastrado.</div></div>;
  const g = gains(e.barema, score).slice(0, 3);

  async function zip() {
    const entries: { path: string; fileId: string }[] = []; const lines = ['# Comprovantes — ' + e.instituicao, ''];
    score.cats.forEach((c, ci) => {
      let n = 0;
      c.items.forEach((it) => it.creds.forEach((cr) => cr.fileIds.forEach((fid, k) => {
        n++; const f = files.find((x) => x.id === fid); if (!f) return;
        const ext = f.name.includes('.') ? f.name.slice(f.name.lastIndexOf('.')) : '.pdf';
        const path = `${ci + 1}.${String(n).padStart(2, '0')} - ${safeName(cr.titulo)}${cr.fileIds.length > 1 ? `_${k + 1}` : ''}${ext}`;
        entries.push({ path, fileId: fid }); lines.push(`- ${path} — ${c.nome} › ${it.descricao}`);
      })));
    });
    download(await buildProofZip(entries, lines.join('\n')), `comprovantes-${safeName(e.instituicao)}.zip`);
  }
  const assoc = z.object({ associacoes: z.array(z.object({ item_id: z.string(), certificado_id: z.string() })) });

  return (
    <div className="card stack">
      <div className="row spread">
        <h2 style={{ margin: 0 }}>Currículo — minha pontuação</h2>
        <div className="row"><Badge tone="teal">{fmt(score.total)}{e.baremaMax ? ` / ${e.baremaMax}` : ''}</Badge>{score.missingPdf > 0 && <Badge tone="red">{score.missingPdf} sem PDF</Badge>}</div>
      </div>
      {e.baremaObs && <div className="small muted">{e.baremaObs}</div>}
      <label className="row small"><input type="checkbox" checked={onlyGrad} onChange={(ev) => setOnlyGrad(ev.target.checked)} /> Contar só atividades da graduação</label>
      <div className="scroll"><table>
        <thead><tr><th>Item</th><th>Meus certificados</th><th className="num">Pontos</th></tr></thead>
        <tbody>{score.cats.map((c, ci) => c.items.map((it, ii) => (
          <tr key={it.itemId}>
            <td>{ii === 0 && <div className="tiny muted">{c.nome}{c.teto != null ? ` (teto ${fmt(c.teto)})` : ''}</div>}{it.descricao}{it.nota && <div className="tiny" style={{ color: 'var(--orange-ink)' }}>{it.nota}</div>}</td>
            <td className="small">{it.creds.map((cr) => (
              <div key={cr.id}>{cr.titulo}{cr.unidade !== 'item' ? ` (${cr.quantidade} ${cr.unidade})` : ''} {cr.fileIds.length === 0 && <Badge tone="red">sem PDF</Badge>}{' '}
                <a href="#" onClick={(ev) => { ev.preventDefault(); const m = matches.find((x) => x.itemId === it.itemId && x.credentialId === cr.id); if (m) db.credMatches.delete(m.id); }}>remover</a></div>
            ))}</td>
            <td className="num">{fmt(it.points)}{ii === c.items.length - 1 && c.subtotal !== c.total && <div className="tiny" style={{ color: 'var(--orange)' }}>categoria: {fmt(c.total)}</div>}</td>
          </tr>
        )))}</tbody>
      </table></div>
      {g.length > 0 && <div className="info">Onde ainda dá para ganhar: {g.map((x) => `${x.descricao} (+${fmt(x.ganho)})`).join(' · ')}</div>}
      <div className="row">
        <select value={item} onChange={(ev) => setItem(ev.target.value)} aria-label="Item do barema">
          <option value="">Item do barema…</option>
          {e.barema.map((c) => <optgroup key={c.id} label={c.nome}>{c.itens.map((i) => <option key={i.id} value={i.id}>{i.descricao}</option>)}</optgroup>)}
        </select>
        <select value={cred} onChange={(ev) => setCred(ev.target.value)} aria-label="Certificado">
          <option value="">Certificado…</option>{creds.map((c) => <option key={c.id} value={c.id}>{c.titulo}</option>)}
        </select>
        <button disabled={!item || !cred} onClick={async () => { await db.credMatches.put({ id: uid(), editalId: e.id, itemId: item, credentialId: cred }); setCred(''); }}>Associar</button>
        <button onClick={zip} disabled={!score.cats.some((c) => c.items.some((i) => i.creds.some((cr) => cr.fileIds.length)))}>Baixar ZIP dos comprovantes</button>
      </div>
      {creds.length === 0 && <div className="note">Cadastre seus certificados em <Link to="/curriculo">Currículo e entrevista</Link>.</div>}
      <details>
        <summary>Associar com IA</summary>
        <PromptBox compact title="Prompt de associação" hint="A IA só associa; os pontos são calculados aqui." text={credMatchPrompt(e, creds)} />
        <div style={{ marginTop: 10 }}>
          <PasteBox label="Cole o JSON devolvido" onApply={async (t) => {
            const a = assoc.parse(extractJson(t));
            const items = new Set(e.barema.flatMap((c) => c.itens.map((i) => i.id)));
            const have = new Set(matches.map((m) => `${m.itemId}|${m.credentialId}`));
            const ok = a.associacoes.filter((x) => items.has(x.item_id) && creds.some((c) => c.id === x.certificado_id) && !have.has(`${x.item_id}|${x.certificado_id}`));
            await db.credMatches.bulkPut(ok.map((x) => ({ id: uid(), editalId: e.id, itemId: x.item_id, credentialId: x.certificado_id })));
            return `${ok.length} associação(ões) aplicada(s).`;
          }} />
        </div>
      </details>
    </div>
  );
}

export default function EditalView() {
  const { id = '' } = useParams();
  const e = useLiveQuery(() => db.editais.get(id), [id]);
  const s = useSettings();
  const topics = useLiveQuery(() => db.topics.toArray(), []) ?? [];
  const [reimport, setReimport] = useState(false);
  const nav = useNavigate();
  if (e === undefined || !s) return null;
  if (!e) return <div className="card">Edital não encontrado. <Link to="/editais">Voltar</Link></div>;
  const today = todayIso();
  const ds = seasonDates(e, s.cicloAtual);
  const projected = e.cicloIngresso !== s.cicloAtual;
  const total = e.objetiva?.partes.reduce((a, p) => a + p.questoes, 0) ?? 0;

  return (
    <div className="stack">
      <div><Link to="/editais">← Editais</Link></div>
      <div className="row spread">
        <div>
          <h1>{e.instituicao}</h1>
          <div className="row" style={{ gap: 6 }}>
            {(Object.keys(AREA_LABEL) as Area[]).filter((a) => e.vagas[a]).map((a) => <Badge key={a} tone="teal">{AREA_LABEL[a]}: {e.vagas[a]}</Badge>)}
            <Badge tone={projected ? 'orange' : 'teal'}>{e.fonteAno}</Badge>{e.taxa && <Badge>taxa {e.taxa}</Badge>}<Badge>{e.cidade}</Badge>
          </div>
          {e.vagas.observacao && <div className="small muted" style={{ marginTop: 4 }}>{e.vagas.observacao}</div>}
        </div>
        <div className="row">
          <select value={e.status} onChange={(ev) => db.editais.update(id, { status: ev.target.value as Edital['status'] })} aria-label="Situação">
            {Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
          {e.fonte && <a className="btn" href={e.fonte} target="_blank" rel="noreferrer">Edital oficial</a>}
        </div>
      </div>
      {projected && <div className="note">Este é o edital de ingresso em {e.cicloIngresso}. Até sair o de {s.cicloAtual}, o calendário usa estas datas deslocadas para este ano (tracejadas). Quando sair, use “Atualizar com novo edital”.</div>}

      <div className="grid2">
        {e.nota ? <Simulator e={e} /> : <div className="card"><h2>Nota final</h2><div className="muted">Fórmula não cadastrada.</div></div>}
        <div className="card stack">
          <h2>Etapas</h2>
          {e.objetiva && <div>
            <strong>Prova objetiva</strong> — {e.objetiva.questoes ?? '?'} questões{e.objetiva.alternativas ? `, ${e.objetiva.alternativas} alternativas` : ''}{e.objetiva.calculadora ? ', calculadora permitida' : ''}
            {total > 0 && <div className="row" style={{ gap: 0, height: 14, borderRadius: 4, overflow: 'hidden', margin: '6px 0' }}>{e.objetiva.partes.map((p, i) => <span key={i} title={p.materia} style={{ width: `${(p.questoes / total) * 100}%`, height: '100%', background: ['#9CCFCB', '#5BA8A3', '#0B6E6E', '#084F4F'][i % 4] }} />)}</div>}
            <div className="small muted">{e.objetiva.partes.map((p) => `${p.questoes} ${p.materia}${p.pontos ? ` (${p.pontos} pts)` : ''}`).join(' · ')}</div>
            {e.objetiva.observacao && <div className="small" style={{ marginTop: 4 }}>{e.objetiva.observacao}</div>}
          </div>}
          {e.discursiva && <div><strong>Discursiva</strong> — {e.discursiva}</div>}
          {e.outrasEtapas.map((o, i) => <div key={i}>• {o}</div>)}
          {e.entrevista && <div className="small"><strong>Entrevista / cenários:</strong> {e.entrevista} <Link to={`/curriculo?edital=${e.id}`}>Treinar</Link></div>}
        </div>
      </div>

      <div className="grid2">
        <CurriculoBarema e={e} />
        <div className="card stack">
          <h2>Cronograma</h2>
          {[...ds].sort((a, b) => a.inicio.localeCompare(b.inicio)).map((d, i) => {
            const past = (d.fim ?? d.inicio) < today; const now = d.inicio <= today && (d.fim ?? d.inicio) >= today;
            return (
              <div key={i} className="row" style={{ gap: 10, borderBottom: '1px solid var(--line)', paddingBottom: 6, opacity: past ? 0.6 : 1 }}>
                <span className="mono small" style={{ width: 150, flex: 'none', color: now || d.tipo === 'prova' ? 'var(--orange)' : undefined, fontWeight: now ? 600 : 400 }}>
                  {formatBr(d.inicioReal)}{d.fim ? ` – ${formatBr(d.fim).slice(0, 5)}` : ''}</span>
                <span style={{ flex: 1 }}>{d.rotulo}{past && !projected ? ' ✓' : ''}{now ? ' — agora' : ''}</span>
              </div>
            );
          })}
          {projected && <div className="tiny muted">Datas do edital {e.cicloIngresso}.</div>}
        </div>
      </div>

      <div className="grid2">
        <div className="card stack">
          <h2>Conteúdo e bibliografia</h2>
          <div className="row" style={{ gap: 6 }}>{EIXOS.map((x) => {
            const c = e.cobertura[x.id] ?? '?';
            return <Badge key={x.id} tone={c === 'sim' ? 'teal' : ''}>{c === 'sim' ? '●' : c === 'nao' ? '–' : '?'} {x.title}</Badge>;
          })}</div>
          <div className="tiny muted">● cobra · ? o edital não detalha · – não cobra</div>
          <ul style={{ margin: 0, paddingLeft: 18 }}>{e.bibliografia.map((b, i) => <li key={i} className="small">{b}</li>)}</ul>
        </div>
        <div className="card stack">
          <h2>Provas anteriores</h2>
          <PromptBox compact title="Prompt: buscar questões de provas anteriores" hint="Só questões reais, com fonte." text={pastExamsPrompt(e, topics)} />
          <PasteBox label="Cole o JSON com as questões" button="Adicionar ao banco" onApply={async (t) => {
            const r = parseQuestions(t, topics, null);
            await db.questions.bulkPut(r.questions);
            return `${r.questions.length} questão(ões) adicionada(s) ao banco${r.errors.length ? `; ${r.errors.length} com problema: ${r.errors.join(' ')}` : ''}.`;
          }} />
        </div>
      </div>

      <div className="card stack">
        <Field label="Minhas anotações sobre este edital"><DraftArea value={e.notas} onSave={(v) => db.editais.update(id, { notas: v })} /></Field>
        <div className="row">
          <button onClick={() => setReimport(!reimport)}>{reimport ? 'Fechar' : 'Atualizar com novo edital (IA)'}</button>
          <Link className="btn" to={`/questoes?edital=${e.id}`}>Simulado no formato deste edital</Link>
          <span style={{ flex: 1 }} />
          <button className="danger" onClick={async () => {
            if (!confirm(`Apagar o edital "${e.instituicao}"? Questões, cartões e certificados continuam.`)) return;
            await db.credMatches.where('editalId').equals(id).delete(); await db.editais.delete(id); nav('/editais');
          }}>Apagar edital</button>
        </div>
        {reimport && <EditalImporter editalId={id} onDone={() => setReimport(false)} />}
      </div>
    </div>
  );
}
