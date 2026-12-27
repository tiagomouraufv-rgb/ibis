import YAML from 'yaml';

export interface Parsed { data: Record<string, unknown>; body: string }

export function parseFrontMatter(text: string): Parsed {
  const t = text.replace(/^﻿/, '');
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(t);
  if (!m) return { data: {}, body: t };
  try {
    const data = YAML.parse(m[1]);
    return { data: data && typeof data === 'object' ? (data as Record<string, unknown>) : {}, body: m[2] };
  } catch {
    return { data: {}, body: t };
  }
}

export function stringifyFrontMatter(data: Record<string, unknown>, body: string): string {
  return `---\n${YAML.stringify(data).trimEnd()}\n---\n\n${body.trimStart()}`;
}
