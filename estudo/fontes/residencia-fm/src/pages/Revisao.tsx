import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, uid } from '../db';
import { todayQueue, useSettings } from '../hooks';
import { schedule, previewIntervals, type Rating } from '../lib/srs';
import { playFile, speak, stopAudio, stopSpeaking, sleep, ttsAvailable } from '../lib/audio';
import CardFace, { faces } from '../components/CardFace';
import type { Card, CardState } from '../types';
import { Badge, Empty } from '../ui';

function HandsFree({ queue, cards, onClose }: { queue: CardState[]; cards: Map<string, Card>; onClose: () => void }) {
  const s = useSettings();
  const [idx, setIdx] = useState(0);
  const [phase, setPhase] = useState<'frente' | 'pausa' | 'verso' | 'fim'>('frente');
  const stop = useRef(false);
  const items = queue.filter((q) => cards.get(q.cardId)?.handsFree !== false);
  useEffect(() => {
    if (!s) return;
    stop.current = false;
    (async () => {
      for (let i = 0; i < items.length && !stop.current; i++) {
        const c = cards.get(items[i].cardId)!; const f = faces(c, items[i].sub);
        setIdx(i); setPhase('frente');
        if (items[i].sub !== 'r' && c.audioFront) await playFile(c.audioFront, s.ttsRate); else await speak(f.front, s.ttsRate);
        if (stop.current) break;
        setPhase('pausa'); await sleep(s.handsFreePause * 1000);
        if (stop.current) break;
        setPhase('verso');
        if (items[i].sub !== 'r' && c.audioBack) await playFile(c.audioBack, s.ttsRate); else await speak(f.back || 'Sem verso.', s.ttsRate);
        await sleep(1500);
      }
      if (!stop.current) setPhase('fim');
    })();
    return () => { stop.current = true; stopSpeaking(); stopAudio(); };
  }, [s?.ttsRate, s?.handsFreePause]); // eslint-disable-line
  const cur = items[idx] && cards.get(items[idx].cardId);
  return (
    <div className="hands stack">
      <div className="row spread"><strong>Modo mãos livres</strong><span className="small">{Math.min(idx + 1, items.length)} de {items.length}</span></div>
      {phase === 'fim' ? <div>Terminou. Os cartões continuam na fila normal para você avaliar.</div> : cur && (
        <div>
          <div className="small" style={{ color: '#9FB3BA' }}>{phase === 'frente' ? 'Ouvindo a pergunta…' : phase === 'pausa' ? 'Responda em voz alta…' : 'Resposta:'}</div>
          <div style={{ fontSize: 18, marginTop: 6 }}>{faces(cur, items[idx].sub).front.replace(/\*\*|\$/g, '')}</div>
        </div>
      )}
      {!ttsAvailable() && <div className="note">Este navegador não tem voz do sistema; só os cartões com áudio gravado serão tocados.</div>}
      <div><button onClick={() => { stop.current = true; stopSpeaking(); stopAudio(); onClose(); }}>Parar</button></div>
    </div>
  );
}

export default function Revisao() {
  const s = useSettings();
  const decks = useLiveQuery(() => db.decks.orderBy('order').toArray(), []) ?? [];
  const [deck, setDeck] = useState('');
  const [queue, setQueue] = useState<CardState[] | null>(null);
  const [cards, setCards] = useState<Map<string, Card>>(new Map());
  const [show, setShow] = useState(false);
  const [done, setDone] = useState(0);
  const [hands, setHands] = useState(false);
  const [rate, setRate] = useState(1);

  const load = useCallback(async () => {
    if (!s) return;
    const q = await todayQueue(s.newPerDay, deck || null);
    const cs = await db.cards.bulkGet([...new Set(q.map((x) => x.cardId))]);
    setCards(new Map(cs.filter((c): c is Card => !!c).map((c) => [c.id, c])));
    setQueue(q.filter((x) => cs.some((c) => c?.id === x.cardId))); setShow(false);
  }, [s?.newPerDay, deck]); // eslint-disable-line
  useEffect(() => { load(); }, [load]);

  const cur = queue?.[0];
  const card = cur ? cards.get(cur.cardId) : undefined;
  const now = Date.now();

  // tocar automaticamente
  useEffect(() => {
    if (!card || !cur || hands) return;
    if (!show) { if (cur.sub !== 'r' && card.audioFront && card.autoplay !== false) playFile(card.audioFront, rate); else if (card.ttsFront) speak(faces(card, cur.sub).front, s?.ttsRate); }
    else { if (cur.sub !== 'r' && card.audioBack && card.autoplay !== false) playFile(card.audioBack, rate); else if (card.ttsBack) speak(faces(card, cur.sub).back, s?.ttsRate); }
    return () => { stopAudio(); stopSpeaking(); };
  }, [cur?.id, show, hands]); // eslint-disable-line

  const answer = useCallback(async (r: Rating) => {
    if (!cur || !queue) return;
    const t = Date.now();
    const next = schedule(cur, r, t);
    await db.cardStates.put(next);
    await db.reviewLogs.put({ id: uid(), stateId: cur.id, at: t, rating: r });
    const rest = queue.slice(1);
    setQueue(r === 0 ? [...rest, next] : rest);
    setShow(false); setDone((d) => d + 1);
  }, [cur, queue]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || hands) return;
      if (!show && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); setShow(true); }
      else if (show && ['1', '2', '3', '4'].includes(e.key)) answer((Number(e.key) - 1) as Rating);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [show, answer, hands]);

  if (!s || !queue) return null;
  const counts = { novo: queue.filter((q) => q.status === 'new').length, aprendendo: queue.filter((q) => q.status === 'learning').length, revisao: queue.filter((q) => q.status === 'review').length };
  const prev = cur ? previewIntervals(cur, now) : null;

  return (
    <div className="stack">
      <div className="row spread">
        <div><h1>Revisão</h1><div className="muted small">Seus cartões, as fórmulas e os erros de simulado numa fila só. Atalhos: espaço mostra a resposta; 1–4 avaliam.</div></div>
        <div className="row">
          <select value={deck} onChange={(e) => setDeck(e.target.value)} aria-label="Baralho"><option value="">Todos os baralhos</option>{decks.map((d) => <option key={d.id} value={d.id}>{d.nome}</option>)}</select>
          <button disabled={!queue.length} onClick={() => setHands(true)}>Modo mãos livres</button>
          <Link className="btn" to="/cartoes">Meus cartões</Link>
        </div>
      </div>
      <div className="row" style={{ gap: 6 }}><Badge tone="teal">{counts.novo} novos</Badge><Badge tone="orange">{counts.aprendendo} reaprendendo</Badge><Badge>{counts.revisao} revisões</Badge>{done > 0 && <Badge tone="green">{done} feitos agora</Badge>}</div>
      {hands && <HandsFree queue={queue} cards={cards} onClose={() => setHands(false)} />}
      {!hands && (!cur || !card ? (
        <Empty>Nada para revisar agora. Volte amanhã, ou crie cartões em <Link to="/cartoes">Meus cartões</Link>.{done > 0 && ' Bom trabalho hoje.'}</Empty>
      ) : (
        <div className="card stack">
          <div className="row spread small muted">
            <span>{decks.find((d) => d.id === card.deckId)?.nome}{cur.sub === 'r' ? ' · invertido' : cur.sub.startsWith('c') ? ` · lacuna ${cur.sub.slice(1)}` : ''}</span>
            <Link to={`/cartoes?card=${card.id}`}>Editar cartão</Link>
          </div>
          <CardFace card={card} sub={cur.sub} showBack={show} />
          <div className="row" style={{ justifyContent: 'center' }}>
            {cur.sub !== 'r' && card.audioFront && <button onClick={() => playFile(card.audioFront!, rate)}>▶ Áudio da frente</button>}
            {show && cur.sub !== 'r' && card.audioBack && <button onClick={() => playFile(card.audioBack!, rate)}>▶ Áudio do verso</button>}
            {ttsAvailable() && <button onClick={() => speak(show ? faces(card, cur.sub).back : faces(card, cur.sub).front, s.ttsRate)}>Ler em voz alta</button>}
            {(card.audioFront || card.audioBack) && <select value={rate} onChange={(e) => setRate(Number(e.target.value))} aria-label="Velocidade do áudio"><option value={0.75}>0,75×</option><option value={1}>1×</option><option value={1.5}>1,5×</option></select>}
          </div>
          {!show ? <button className="primary" style={{ minHeight: 52 }} onClick={() => setShow(true)}>Mostrar resposta</button> : (
            <div className="rate">
              <button className="r0" onClick={() => answer(0)}>Errei<span className="tiny">{prev![0]}</span></button>
              <button className="r1" onClick={() => answer(1)}>Difícil<span className="tiny">{prev![1]}</span></button>
              <button className="r2" onClick={() => answer(2)}>Bom<span className="tiny">{prev![2]}</span></button>
              <button className="r3" onClick={() => answer(3)}>Fácil<span className="tiny">{prev![3]}</span></button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
