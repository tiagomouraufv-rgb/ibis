import { useState } from 'react';
import { tryEvaluate } from '../lib/formula';

/** Calculadora científica simples (para simulados de editais que permitem calculadora). */
export default function Calculator({ onClose }: { onClose: () => void }) {
  const [expr, setExpr] = useState('');
  const [hist, setHist] = useState<{ e: string; v: string }[]>([]);
  const [ans, setAns] = useState(0);
  const r = expr.trim() ? tryEvaluate(expr, { ans }) : { value: null, error: null };
  const run = () => {
    if (r.value == null) return;
    const v = Number(r.value.toPrecision(10));
    setHist([{ e: expr, v: String(v).replace('.', ',') }, ...hist].slice(0, 6)); setAns(v); setExpr('');
  };
  return (
    <div className="card calc" role="dialog" aria-label="Calculadora">
      <div className="row spread"><strong>Calculadora</strong><button className="ghost" aria-label="Fechar calculadora" onClick={onClose}>×</button></div>
      <input className="mono" style={{ width: '100%', marginTop: 8 }} autoFocus value={expr} placeholder="ex.: ln(2)/0,2  ou  100*(100/120)^2"
        onChange={(e) => setExpr(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') run(); }} aria-label="Expressão" />
      <div className="mono small" style={{ minHeight: 22, marginTop: 6 }}>{r.value != null ? `= ${String(Number(r.value.toPrecision(10))).replace('.', ',')}` : r.error ? <span className="muted">{r.error}</span> : ''}</div>
      <div className="row" style={{ gap: 4 }}>
        {['(', ')', '^', 'sqrt(', 'exp(', 'ln(', 'log(', 'pi', 'ans'].map((k) => <button key={k} style={{ minHeight: 34, padding: '0 8px' }} onClick={() => setExpr(expr + k)}>{k}</button>)}
        <button className="primary" style={{ minHeight: 34 }} onClick={run}>=</button>
      </div>
      {hist.map((h, i) => <div key={i} className="mono tiny muted" style={{ marginTop: 4 }}>{h.e} = {h.v}</div>)}
      <div className="tiny muted" style={{ marginTop: 6 }}>Funções: sin cos tan (radianos), exp, ln, log (base 10), sqrt. “ans” é o último resultado.</div>
    </div>
  );
}
