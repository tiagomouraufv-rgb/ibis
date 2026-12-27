import type { Card } from '../types';
import { clozeBack, clozeFront } from '../lib/cloze';
import { Md } from '../ui';

/** Texto da frente e do verso de um sub-item de cartão (frente, invertido ou lacuna n). */
export function faces(card: Card, sub: string): { front: string; back: string } {
  if (card.kind === 'cloze' && sub.startsWith('c')) {
    const n = Number(sub.slice(1));
    return { front: clozeFront(card.front, n), back: clozeBack(card.front, n) + (card.back ? `\n\n${card.back}` : '') };
  }
  if (sub === 'r') return { front: card.back, back: card.front };
  return { front: card.front, back: card.back };
}

export default function CardFace({ card, sub, showBack }: { card: Card; sub: string; showBack: boolean }) {
  const f = faces(card, sub);
  return (
    <div className="flash">
      <Md className="front" text={f.front} />
      {showBack && <div className="back"><Md text={f.back || '_(sem verso)_'} /></div>}
    </div>
  );
}
