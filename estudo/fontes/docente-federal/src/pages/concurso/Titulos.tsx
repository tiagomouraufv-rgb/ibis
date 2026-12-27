import { useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, uid } from '../../db';
import { computeTitles, planZip } from '../../lib/titulos';
import { titlesPrompt, mergeOrderPrompt } from '../../lib/prompts';
import { extractJson } from '../../lib/edital';
import { buildTitlesZip, mergePdfs, download } from '../../lib/files';
import { Badge, PromptBox, useMsg } from '../../ui';
import { z } from 'zod';
import type { Contest, Credential } from '../../types';

const assocSchema = z.object({ associacoes: z.array(z.object({ item_id: z.string(), titulo_id: z.string() })) });

export default function Titulos({ contestId }: { contestId: string }) {
  const contest = useLiveQuery(() => db.contests.get(contestId), [contestId]);
  const creds = useLiveQuery(() => db.credentials.toArray(), []);
  const matches = useLiveQuery(() => db.titleMatches.where('contestId').equals(contestId).toArray(), [contestId]);
  const files = useLiveQuery(() => db.files.toArray(), []);
  const [paste, setPaste] = useState('');
  const [order, setOrder] = useState('');
  const { setMsg, el } = useMsg();
  const result = useMemo(() => (contest && creds && matches ? computeTitles(contest, matches, creds) : null), [contest, creds, matches]);
  if (!contest || !creds || !matches || !files || !result) return null;
  const plan = planZip(contest, matches, creds, files);
  const credMap = new Map(creds.map((c) => [c.id, c]));

  async function applyPaste() {
    try {
      const parsed = assocSchema.parse(extractJson(paste));
      const items = new Set(contest!.rubricTitles.flatMap((c) => c.itens.map((i) => i.id)));
      const ok = parsed.associacoes.filter((a) => items.has(a.item_id) && credMap.has(a.titulo_id));
      const have = new Set(matches!.map((m) => `${m.itemId}|${m.credentialId}`));
      const fresh = ok.filter((a) => !have.has(`${a.item_id}|${a.titulo_id}`));
      await db.titleMatches.bulkPut(fresh.map((a) => ({ id: uid(), contestId, itemId: a.item_id, credentialId: a.titulo_id })));
      setMsg({ kind: 'ok', text: `${fresh.length} associação(ões) nova(s) aplicada(s); ${parsed.associacoes.length - ok.length} ignorada(s) por ids desconhecidos.` });
      setPaste('');
    } catch (e) { setMsg({ kind: 'err', text: (e as Error).message }); }
  }
  async function exportZip() {
    const blob = await buildTitlesZip(plan);
    download(blob, `titulos-${contest!.nome.replace(/\W+/g, '_')}.zip`);
  }
  async function exportMerged() {
    const list: { name: string; blob: Blob }[] = [];
    const wanted = order.trim()
      ? order.split('\n').map((l) => l.replace(/^[\s\d.\-)*]+/, '').trim()).filter(Boolean)
      : plan.entries.map((e) => e.path);
    for (const name of wanted) {
      const e = plan.entries.find((x) => x.path === name || x.path.replace(/\.pdf$/, '') === name.replace(/\.pdf$/, ''));
      const f = e && (await db.files.get(e.fileId));
      if (f) list.push({ name: e!.path, blob: f.blob });
    }
    if (!list.length) { setMsg({ kind: 'err', text: 'Nenhum arquivo correspondente encontrado na ordem informada.' }); return; }
    const r = await mergePdfs(list);
    download(r.blob, `titulos-unico-${contest!.nome.replace(/\W+/g, '_')}.pdf`);
    setMsg({ kind: r.skipped.length ? 'note' : 'ok', text: r.skipped.length ? `PDF gerado; pulei (não é PDF legível): ${r.skipped.join(', ')}` : `PDF único gerado com ${list.length} arquivo(s).` });
  }

  if (contest.rubricTitles.length === 0) return <div className="card">Este concurso não tem barema de títulos. Importe o edital na aba “Edital”.</div>;

  return (
    <div className="stack">
      <div className="card row spread">
        <div><h2 style={{ margin: 0 }}>Pontuação estimada</h2><div className="muted small">Calculada pelo programa (tetos e máximos aplicados). Cadastre seus títulos na aba Certificados.</div></div>
        <div className="row"><Badge tone="blue">{result.total} pts</Badge>{result.lost > 0 && <Badge tone="amber">{result.lost} pts perdidos por teto</Badge>}{result.missingPdfCount > 0 && <Badge tone="red">{result.missingPdfCount} sem PDF</Badge>}</div>
      </div>

      {result.categories.map((cat) => (
        <div className="card scroll" key={cat.categoryId}>
          <div className="row spread"><h3>{cat.nome}</h3><span className="small muted">{cat.total}{cat.cap != null && ` / teto ${cat.cap}`} pts{cat.lostByCap > 0 && ` · ${cat.lostByCap} cortados pelo teto da categoria`}</span></div>
          <table>
            <thead><tr><th>Item</th><th>Títulos associados</th><th>Contam</th><th>Pontos</th></tr></thead>
            <tbody>{cat.items.map((it) => (
              <tr key={it.itemId}>
                <td>{it.descricao}</td>
                <td>{it.credentials.map((c) => (
                  <div key={c.id} className="small">{c.titulo} {c.fileIds.length === 0 && <Badge tone="red">sem PDF</Badge>}{' '}
                    <a href="#" onClick={(e) => { e.preventDefault(); const m = matches.find((x) => x.itemId === it.itemId && x.credentialId === c.id); if (m) db.titleMatches.delete(m.id); }}>remover</a></div>
                ))}</td>
                <td>{it.units}{it.rawUnits > it.units && <span className="muted"> (de {it.rawUnits})</span>}</td>
                <td>{it.points}{it.lost > 0 && <span className="muted small"> (−{it.lost})</span>}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ))}

      <PromptBox title="Associar títulos aos itens com IA" hint="A IA só devolve as associações; os pontos são calculados aqui. Revise o resultado." text={titlesPrompt(contest, creds)} />
      <div className="card stack">
        <h3>Colar associações da IA</h3>
        <textarea className="mono" value={paste} onChange={(e) => setPaste(e.target.value)} placeholder='{ "associacoes": [ { "item_id": "...", "titulo_id": "..." } ] }' />
        <div><button className="primary" disabled={!paste.trim()} onClick={applyPaste}>Aplicar associações</button></div>
        {creds.length === 0 && <div className="note">Você ainda não cadastrou títulos. Cadastre-os na aba Certificados (manualmente ou importando do Lattes).</div>}
        <ManualAdd contest={contest} creds={creds} contestId={contestId} />
      </div>

      <div className="card stack">
        <h2>Entrega</h2>
        <div className="muted small">Só entram os títulos que contam para a pontuação (respeitando máximos). Arquivos nomeados como “1.01 - título.pdf”, mais índice em .md e .csv.</div>
        {plan.missing.length > 0 && <div className="note">Sem PDF anexado ({plan.missing.length}): {plan.missing.join('; ')}</div>}
        <div className="row"><button className="primary" disabled={!plan.entries.length} onClick={exportZip}>Baixar ZIP ({plan.entries.length} PDF)</button></div>
        <h3>PDF único (opcional)</h3>
        <PromptBox title="Pedir a ordem para a IA" text={mergeOrderPrompt(plan.entries.map((e) => e.path), contest)} />
        <textarea placeholder="Cole aqui a ordem devolvida pela IA (um nome por linha). Vazio = ordem do barema." value={order} onChange={(e) => setOrder(e.target.value)} />
        <div><button disabled={!plan.entries.length} onClick={exportMerged}>Gerar PDF único</button></div>
        {el}
      </div>
    </div>
  );
}

function ManualAdd({ contest, creds, contestId }: { contest: Contest; creds: Credential[]; contestId: string }) {
  const [item, setItem] = useState('');
  const [cred, setCred] = useState('');
  return (
    <div className="row">
      <strong className="small">Associar manualmente:</strong>
      <select value={item} onChange={(e) => setItem(e.target.value)}>
        <option value="">Item do barema…</option>
        {contest.rubricTitles.map((c) => <optgroup key={c.id} label={c.nome}>{c.itens.map((i) => <option key={i.id} value={i.id}>{i.descricao}</option>)}</optgroup>)}
      </select>
      <select value={cred} onChange={(e) => setCred(e.target.value)}>
        <option value="">Título…</option>{creds.map((c) => <option key={c.id} value={c.id}>{c.titulo}</option>)}
      </select>
      <button disabled={!item || !cred} onClick={async () => { await db.titleMatches.put({ id: uid(), contestId, itemId: item, credentialId: cred }); setCred(''); }}>Associar</button>
    </div>
  );
}
