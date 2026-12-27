import { useState } from 'react';
import { monthGrid, MONTHS_PT, todayIso } from '../lib/dates';

/** Calendário do mês; sob cada dia, quantos dias faltam para a prova. Expirado: vermelho. */
export default function Calendar({ examDate, expired, marks = {} }: { examDate: string | null; expired?: boolean; marks?: Record<string, string> }) {
  const now = new Date();
  const base = examDate && expired ? new Date(examDate + 'T00:00:00') : now;
  const [ym, setYm] = useState({ y: base.getFullYear(), m: base.getMonth() });
  const cells = monthGrid(ym.y, ym.m, examDate, todayIso());
  const shift = (d: number) => setYm(({ y, m }) => { const x = new Date(y, m + d, 1); return { y: x.getFullYear(), m: x.getMonth() }; });
  return (
    <div>
      <div className="row spread" style={{ marginBottom: 8 }}>
        <button onClick={() => shift(-1)} aria-label="Mês anterior">‹</button>
        <strong style={{ textTransform: 'capitalize' }}>{MONTHS_PT[ym.m]} {ym.y}</strong>
        <button onClick={() => shift(1)} aria-label="Próximo mês">›</button>
      </div>
      <div className={`cal ${expired ? 'expired' : ''}`}>
        {['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map((d, i) => <div key={i} className="h">{d}</div>)}
        {cells.map((c) => (
          <div key={c.iso} className={`d ${c.inMonth ? '' : 'out'} ${c.isToday ? 'today' : ''} ${c.iso === examDate ? 'exam' : ''}`} title={marks[c.iso]}>
            {c.day}
            {!expired && c.daysToExam != null && c.daysToExam >= 0 && c.inMonth && <span className="n">{c.daysToExam === 0 ? 'prova' : c.daysToExam}</span>}
            {marks[c.iso] && <span className="n" style={{ fontWeight: 400 }}>{marks[c.iso].slice(0, 14)}</span>}
          </div>
        ))}
      </div>
      {expired && <div className="expired-label">Concurso expirado</div>}
    </div>
  );
}
