// Avaliador seguro de expressões (sem eval): números, variáveis, + - * / ^, parênteses e funções.
type Tok = { t: 'num'; v: number } | { t: 'id'; v: string } | { t: 'op'; v: string };

const FUNCS: Record<string, (x: number) => number> = {
  sqrt: Math.sqrt, exp: Math.exp, ln: Math.log, log: Math.log10, sin: Math.sin, cos: Math.cos, tan: Math.tan,
  asin: Math.asin, acos: Math.acos, atan: Math.atan, abs: Math.abs,
};
const CONSTS: Record<string, number> = { pi: Math.PI, e: Math.E };

function tokenize(src: string): Tok[] {
  const s = src.replace(/×|·/g, '*').replace(/÷/g, '/').replace(/−/g, '-');
  const out: Tok[] = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) { i++; continue; }
    if (/[0-9.,]/.test(c)) {
      let j = i;
      while (j < s.length && /[0-9.,]/.test(s[j])) j++;
      let num = s.slice(i, j).replace(',', '.');
      if (j < s.length && /[eE]/.test(s[j]) && /[-+0-9]/.test(s[j + 1] ?? '')) {
        let k = j + 1; if (/[-+]/.test(s[k])) k++;
        while (k < s.length && /[0-9]/.test(s[k])) k++;
        num += s.slice(j, k); j = k;
      }
      const v = Number(num);
      if (!Number.isFinite(v)) throw new Error(`Número inválido: ${num}`);
      out.push({ t: 'num', v }); i = j; continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      let j = i; while (j < s.length && /[A-Za-z0-9_]/.test(s[j])) j++;
      out.push({ t: 'id', v: s.slice(i, j) }); i = j; continue;
    }
    if ('+-*/^()'.includes(c)) { out.push({ t: 'op', v: c }); i++; continue; }
    throw new Error(`Caractere inesperado: ${c}`);
  }
  return out;
}

export function evaluate(src: string, vars: Record<string, number> = {}): number {
  const toks = tokenize(src);
  let p = 0;
  const peek = () => toks[p];
  const eat = (v?: string) => {
    const t = toks[p];
    if (!t || (v && !(t.t === 'op' && t.v === v))) throw new Error(v ? `Esperava "${v}"` : 'Expressão incompleta');
    p++; return t;
  };
  function expr(): number {
    let v = term();
    while (peek()?.t === 'op' && (peek()!.v === '+' || peek()!.v === '-')) { const op = eat().v; const r = term(); v = op === '+' ? v + r : v - r; }
    return v;
  }
  function term(): number {
    let v = unary();
    while (peek()?.t === 'op' && (peek()!.v === '*' || peek()!.v === '/')) { const op = eat().v; const r = unary(); v = op === '*' ? v * r : v / r; }
    return v;
  }
  function unary(): number {
    if (peek()?.t === 'op' && (peek()!.v === '-' || peek()!.v === '+')) { const op = eat().v; const v = unary(); return op === '-' ? -v : v; }
    return power();
  }
  function power(): number {
    const b = atom();
    if (peek()?.t === 'op' && peek()!.v === '^') { eat(); return Math.pow(b, unary()); }
    return b;
  }
  function atom(): number {
    const t = peek();
    if (!t) throw new Error('Expressão incompleta');
    if (t.t === 'num') { p++; return t.v; }
    if (t.t === 'id') {
      p++;
      if (FUNCS[t.v.toLowerCase()] && peek()?.t === 'op' && peek()!.v === '(') { eat('('); const v = expr(); eat(')'); return FUNCS[t.v.toLowerCase()](v); }
      if (t.v in vars) return vars[t.v];
      if (t.v.toLowerCase() in CONSTS) return CONSTS[t.v.toLowerCase()];
      throw new Error(`Variável desconhecida: ${t.v}`);
    }
    if (t.v === '(') { eat('('); const v = expr(); eat(')'); return v; }
    throw new Error(`Símbolo inesperado: ${t.v}`);
  }
  const v = expr();
  if (p < toks.length) throw new Error('Sobrou algo no fim da expressão');
  return v;
}

export function tryEvaluate(src: string, vars: Record<string, number> = {}): { value: number | null; error: string | null } {
  try { const v = evaluate(src, vars); return Number.isFinite(v) ? { value: v, error: null } : { value: null, error: 'Resultado inválido' }; }
  catch (e) { return { value: null, error: (e as Error).message }; }
}

export const fmt = (n: number, d = 2) => n.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
