// Lacunas no formato do Anki: {{c1::texto}} ou {{c1::texto::dica}}
const RE = /\{\{c(\d+)::([\s\S]*?)(?:::([\s\S]*?))?\}\}/g;

export function clozeNumbers(text: string): number[] {
  const s = new Set<number>();
  for (const m of text.matchAll(RE)) s.add(Number(m[1]));
  return [...s].sort((a, b) => a - b);
}

/** Frente: a lacuna n vira [...] (ou [dica]); as demais aparecem normalmente. */
export function clozeFront(text: string, n: number): string {
  return text.replace(RE, (_m, num, body, hint) => (Number(num) === n ? `**[${hint ?? '...'}]**` : body));
}

/** Verso: o texto completo com a lacuna n destacada. */
export function clozeBack(text: string, n: number): string {
  return text.replace(RE, (_m, num, body) => (Number(num) === n ? `**${body}**` : body));
}

export function clozePlain(text: string): string {
  return text.replace(RE, (_m, _n, body) => body);
}
