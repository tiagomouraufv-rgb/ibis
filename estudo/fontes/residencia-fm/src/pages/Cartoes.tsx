import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, uid, nowIso } from '../db';
import { addCards, deleteCard, exportCardsText, parseAiCards, parseCardText, syncCardStates } from '../lib/importers';
import { cardsPrompt } from '../lib/prompts';
import { describeDue } from '../lib/srs';
import { clozeNumbers, clozePlain } from '../lib/cloze';
import { download, safeName } from '../lib/files';
import { ttsAvailable, speak } from '../lib/audio';
import AudioField from '../components/AudioField';
import CardFace from '../components/CardFace';
import { DECK_MEUS } from '../seed';
import type { Card, CardKind, Topic } from '../types';
import { Badge, Empty, Field, FilePick, PasteBox, PromptBox } from '../ui';

const KIND: Record<CardKind, string> = { basic: 'Frente e verso', reversed: 'Frente e verso + invertido', cloze: 'Lacuna' };

function Editor({ card, topics, decks, onClose }: { card: Card; topics: Topic[]; decks: { id: string; nome: string }[]; onClose: () => void }) {
  const [c, setC] = useState<Card>(card);
  const [preview, setPreview] = useState(false);
  const isNew = !card.createdAt;
  const set = (p: Partial<Card>) => setC({ ...c, ...p });
  const clozeOk = c.kind !== 'cloze' || clozeNumbers(c.front).length > 0;
  async function save(close: boolean) {
    const final = { ...c, createdAt: c.createdAt || nowIso() };
    await db.cards.put(final);
    await syncCardStates(final);
    if (close) onClose();
    else setC({ ...final, id: uid(), front: '', back: '', audioFront: null, audioBack: null, createdAt: '' });
  }
  return (
    <div className="card stack">
      <div className="row spread"><h2 style={{ margin: 0 }}>{isNew ? 'Novo cartão' : 'Editar cartão'}</h2><button onClick={onClose}>Fechar</button></div>
      <div className="grid2">
        <Field label="Baralho"><select value={c.deckId} onChange={(e) => set({ deckId: e.target.value })}>{decks.map((d) => <option key={d.id} value={d.id}>{d.nome}</option>)}</select></Field>
        <Field label="Tópico do conteúdo"><select value={c.topicId ?? ''} onChange={(e) => set({ topicId: e.target.value || null })}>
          <option value="">—</option>{topics.filter((t) => !t.parentId).map((p) => <optgroup key={p.id} label={p.title}>{topics.filter((t) => t.parentId === p.id).map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}</optgroup>)}
        </select></Field>
      </div>
      <div className="row" role="group" aria-label="Tipo de cartão">
        {(Object.keys(KIND) as CardKind[]).map((k) => <button key={k} className={c.kind === k ? 'primary' : ''} aria-pressed={c.kind === k} onClick={() => set({ kind: k })}>{KIND[k]}</button>)}
      </div>
      <Field label={c.kind === 'cloze' ? 'Texto com lacunas: {{c1::resposta}} (ou {{c1::resposta::dica}})' : 'Frente'}>
        <textarea value={c.front} onChange={(e) => set({ front: e.target.value })} />
      </Field>
      {c.kind === 'cloze' && <div className="row"><button onClick={() => { const n = Math.max(0, ...clozeNumbers(c.front)) + 1; set({ front: `${c.front}{{c${n}::}}` }); }}>+ Lacuna c{Math.max(0, ...clozeNumbers(c.front)) + 1}</button>
        <span className="small muted">{clozeNumbers(c.front).length} lacuna(s) → {clozeNumbers(c.front).length} cartão(ões) na revisão</span></div>}
      <Field label={c.kind === 'cloze' ? 'Observação extra no verso (opcional)' : 'Verso'}><textarea value={c.back} onChange={(e) => set({ back: e.target.value })} /></Field>
      <div className="small muted">Aceita Markdown e equações ($\mu_{'{en}'}/\rho$). Cole imagens como link Markdown.</div>
      <div className="grid2">
        <AudioField label="Áudio da frente" fileId={c.audioFront} onChange={(id) => set({ audioFront: id })} />
        <AudioField label="Áudio do verso (ex.: sua explicação gravada)" fileId={c.audioBack} onChange={(id) => set({ audioBack: id })} />
      </div>
      <fieldset style={{ border: '1px solid var(--border)', borderRadius: 8 }}>
        <legend className="small muted">Na revisão</legend>
        <label className="row small"><input type="checkbox" checked={c.autoplay !== false} onChange={(e) => set({ autoplay: e.target.checked })} /> Tocar os áudios gravados automaticamente</label>
        <label className="row small"><input type="checkbox" checked={!!c.ttsFront} onChange={(e) => set({ ttsFront: e.target.checked })} /> Ler a frente em voz alta (voz do sistema) quando não houver áudio</label>
        <label className="row small"><input type="checkbox" checked={!!c.ttsBack} onChange={(e) => set({ ttsBack: e.target.checked })} /> Ler o verso em voz alta quando não houver áudio</label>
        <label className="row small"><input type="checkbox" checked={c.handsFree !== false} onChange={(e) => set({ handsFree: e.target.checked })} /> Incluir no modo mãos livres</label>
      </fieldset>
      <div className="row">
        <button className="primary" disabled={!c.front.trim() || !clozeOk} onClick={() => save(true)}>Salvar</button>
        {isNew && <button disabled={!c.front.trim() || !clozeOk} onClick={() => save(false)}>Salvar e criar outro</button>}
        <button onClick={() => setPreview(!preview)}>{preview ? 'Esconder prévia' : 'Prévia'}</button>
        {ttsAvailable() && <button onClick={() => speak(c.kind === 'cloze' ? clozePlain(c.front) : c.front)}>Ouvir voz do sistema</button>}
        {!clozeOk && <span className="small" style={{ color: 'var(--red)' }}>Marque ao menos uma lacuna.</span>}
      </div>
      {preview && <div className="card" style={{ margin: 0 }}><CardFace card={c} sub={c.kind === 'cloze' ? `c${clozeNumbers(c.front)[0] ?? 1}` : 'f'} showBack /></div>}
    </div>
  );
}

export default function Cartoes() {
  const [params, setParams] = useSearchParams();
  const decks = useLiveQuery(() => db.decks.orderBy('order').toArray(), []);
  const topics = useLiveQuery(() => db.topics.toArray(), []);
  const [deck, setDeck] = useState<string>(DECK_MEUS);
  const topicFilter = params.get('topic');
  const cards = useLiveQuery(() => (topicFilter ? db.cards.where('topicId').equals(topicFilter).toArray() : db.cards.where('deckId').equals(deck).toArray()), [deck, topicFilter]);
  const states = useLiveQuery(() => db.cardStates.toArray(), []);
  const counts = useLiveQuery(async () => { const m = new Map<string, number>(); for (const c of await db.cards.toArray()) m.set(c.deckId, (m.get(c.deckId) ?? 0) + 1); return m; }, []);
  const [editing, setEditing] = useState<Card | null>(null);
  const [q, setQ] = useState('');
  const [newDeck, setNewDeck] = useState('');
  const [tools, setTools] = useState<'' | 'import' | 'ia'>('');
  const editId = params.get('card');
  useEffect(() => { if (editId) db.cards.get(editId).then((c) => { if (c) { setEditing(c); setDeck(c.deckId); } }); }, [editId]);
  if (!decks || !topics || !cards || !states || !counts) return null;
  const now = Date.now();
  const curDeck = decks.find((d) => d.id === deck);
  const list = cards.filter((c) => !q || (c.front + ' ' + c.back).toLowerCase().includes(q.toLowerCase())).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const blank = (): Card => ({ id: uid(), deckId: deck, topicId: topicFilter, kind: 'basic', front: '', back: '', tags: [], createdAt: '', autoplay: true, handsFree: true });
  const close = () => { setEditing(null); if (editId) { params.delete('card'); setParams(params); } };

  return (
    <div className="stack">
      <div className="row spread">
        <div><h1>Meus cartões</h1><div className="muted small">Você cria, o app agenda (como no Anki). Erros de simulado viram cartões sozinhos.</div></div>
        <div className="row">
          <button onClick={() => setTools(tools === 'import' ? '' : 'import')}>Importar / exportar</button>
          <button onClick={() => setTools(tools === 'ia' ? '' : 'ia')}>Sugestões da IA</button>
          <button className="primary" onClick={() => setEditing(blank())}>+ Novo cartão</button>
        </div>
      </div>

      {editing && <Editor key={editing.id} card={editing} topics={topics} decks={decks} onClose={close} />}

      {tools === 'import' && (
        <div className="grid2">
          <div className="card stack">
            <h2>Importar para “{curDeck?.nome}”</h2>
            <div className="small muted">No Anki: Arquivo › Exportar › “Notas em texto puro” (.txt). Também aceita CSV com frente;verso;tags.</div>
            <FilePick label="Escolher arquivo .txt ou .csv" accept=".txt,.csv,.tsv,text/plain,text/csv" onFiles={async ([f]) => {
              const parsed = parseCardText(await f.text()); await addCards(deck, null, parsed); alert(`${parsed.length} cartão(ões) importado(s).`);
            }} />
            <PasteBox label="…ou cole o texto aqui" onApply={async (t) => { const p = parseCardText(t); await addCards(deck, null, p); return `${p.length} cartão(ões) importado(s).`; }} />
            <div className="tiny muted">Áudios e imagens de baralhos do Anki não vêm no texto exportado; só frente, verso e etiquetas.</div>
          </div>
          <div className="card stack">
            <h2>Exportar</h2>
            <div className="small muted">Gera um .txt que o Anki importa (Arquivo › Importar).</div>
            <button onClick={async () => { const cs = await db.cards.where('deckId').equals(deck).toArray(); download(new Blob([exportCardsText(cs)], { type: 'text/plain' }), `${safeName(curDeck?.nome ?? 'baralho')}.txt`); }}>Exportar “{curDeck?.nome}”</button>
          </div>
        </div>
      )}
      {tools === 'ia' && (
        <div className="card stack">
          <PromptBox compact title="Prompt: 15 cartões" hint="Para um tópico específico, use a tela Conteúdo." text={cardsPrompt(null, 15)} />
          <PasteBox label={`Cole o JSON; os cartões vão para “${curDeck?.nome}”`} onApply={async (t) => { const c = await addCards(deck, null, parseAiCards(t)); return `${c.length} cartão(ões) adicionado(s). Confira o conteúdo.`; }} />
        </div>
      )}

      <div className="split">
        <div className="narrow card" style={{ maxWidth: 300 }}>
          <h2>Baralhos</h2>
          {decks.map((d) => (
            <button key={d.id} className="ghost" style={{ width: '100%', justifyContent: 'space-between', background: d.id === deck && !topicFilter ? 'var(--teal-tint)' : undefined }}
              onClick={() => { setDeck(d.id); if (topicFilter) { params.delete('topic'); setParams(params); } }}>
              <span>{d.nome}{d.auto ? <span className="tiny muted"> automático</span> : null}</span><span className="mono small">{counts.get(d.id) ?? 0}</span>
            </button>
          ))}
          <div className="row" style={{ marginTop: 10 }}>
            <input placeholder="Novo baralho" value={newDeck} onChange={(e) => setNewDeck(e.target.value)} style={{ flex: 1, minWidth: 0 }} aria-label="Nome do novo baralho" />
            <button disabled={!newDeck.trim()} onClick={async () => { const id = uid(); await db.decks.put({ id, nome: newDeck.trim(), order: decks.length }); setNewDeck(''); setDeck(id); }}>+</button>
          </div>
          {curDeck && !curDeck.auto && curDeck.id !== DECK_MEUS && (
            <div className="row" style={{ marginTop: 10 }}>
              <button onClick={async () => { const n = prompt('Novo nome do baralho', curDeck.nome); if (n?.trim()) await db.decks.update(curDeck.id, { nome: n.trim() }); }}>Renomear</button>
              <button className="danger" onClick={async () => {
                if (!confirm(`Apagar o baralho "${curDeck.nome}" e seus ${counts.get(curDeck.id) ?? 0} cartões?`)) return;
                for (const c of await db.cards.where('deckId').equals(curDeck.id).toArray()) await deleteCard(c.id);
                await db.decks.delete(curDeck.id); setDeck(DECK_MEUS);
              }}>Apagar</button>
            </div>
          )}
        </div>
        <div className="wide stack">
          {topicFilter && <div className="info">Cartões do tópico: {topics.find((t) => t.id === topicFilter)?.title}</div>}
          <input placeholder="Buscar nos cartões…" value={q} onChange={(e) => setQ(e.target.value)} />
          {list.length === 0 && <Empty>Nenhum cartão aqui ainda.</Empty>}
          {list.map((c) => {
            const st = states.filter((s) => s.cardId === c.id);
            const next = st.sort((a, b) => a.due - b.due)[0];
            return (
              <div key={c.id} className="card row spread" style={{ marginBottom: 0, alignItems: 'flex-start' }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 500, overflowWrap: 'anywhere' }}>{(c.kind === 'cloze' ? clozePlain(c.front) : c.front).slice(0, 140)}</div>
                  <div className="row tiny muted" style={{ gap: 6, marginTop: 4 }}>
                    <span>{KIND[c.kind]}</span>{c.topicId && <span>· {topics.find((t) => t.id === c.topicId)?.title}</span>}
                    {(c.audioFront || c.audioBack) && <Badge tone="teal">áudio</Badge>}
                    {next && <span>· próxima: {describeDue(next, now)}</span>}{st.some((s) => s.lapses > 2) && <Badge tone="orange">difícil</Badge>}
                  </div>
                </div>
                <div className="row"><button onClick={() => setEditing(c)}>Editar</button><button className="danger" aria-label="Apagar cartão" onClick={() => confirm('Apagar este cartão?') && deleteCard(c.id)}>×</button></div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
