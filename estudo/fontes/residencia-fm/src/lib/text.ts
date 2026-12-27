/** Estimativa de linhas manuscritas numa folha de prova (~ 75 caracteres por linha). */
export function estimateLines(text: string, charsPerLine = 75): number {
  if (!text.trim()) return 0;
  return text.split('\n').reduce((n, l) => n + Math.max(1, Math.ceil(l.length / charsPerLine)), 0);
}
export const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
export const letter = (i: number) => String.fromCharCode(65 + i);
