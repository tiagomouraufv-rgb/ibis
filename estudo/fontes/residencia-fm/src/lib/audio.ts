import { db } from '../db';

/** Texto falável: tira marcações de Markdown/LaTeX simples. */
export function speakable(md: string): string {
  return md
    .replace(/\{\{c\d+::([\s\S]*?)(?:::[\s\S]*?)?\}\}/g, '$1')
    .replace(/\$\$?([^$]+)\$\$?/g, (_m, t: string) => t.replace(/\\[a-zA-Z]+/g, ' ').replace(/[{}_^\\]/g, ' '))
    .replace(/[*#>`|]/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\s+/g, ' ').trim();
}

export function ttsAvailable(): boolean { return typeof window !== 'undefined' && 'speechSynthesis' in window; }

export function ptVoice(): SpeechSynthesisVoice | null {
  if (!ttsAvailable()) return null;
  const vs = speechSynthesis.getVoices();
  return vs.find((v) => v.lang === 'pt-BR') ?? vs.find((v) => v.lang.startsWith('pt')) ?? null;
}

/** Fala o texto com a voz do sistema; resolve ao terminar (ou ao cancelar). */
export function speak(text: string, rate = 1): Promise<void> {
  return new Promise((resolve) => {
    if (!ttsAvailable() || !text.trim()) { resolve(); return; }
    const u = new SpeechSynthesisUtterance(speakable(text));
    u.lang = 'pt-BR'; u.rate = rate;
    const v = ptVoice(); if (v) u.voice = v;
    u.onend = () => resolve(); u.onerror = () => resolve();
    speechSynthesis.speak(u);
  });
}
export function stopSpeaking() { if (ttsAvailable()) speechSynthesis.cancel(); }

let current: HTMLAudioElement | null = null;
/** Toca um áudio guardado no app; resolve ao terminar. */
export async function playFile(fileId: string, rate = 1): Promise<void> {
  const f = await db.files.get(fileId);
  if (!f) return;
  stopAudio();
  const url = URL.createObjectURL(f.blob);
  const a = new Audio(url);
  a.playbackRate = rate;
  current = a;
  await new Promise<void>((resolve) => {
    a.onended = () => resolve(); a.onerror = () => resolve(); a.onpause = () => { if (a.currentTime < a.duration) resolve(); };
    a.play().catch(() => resolve());
  });
  URL.revokeObjectURL(url);
  if (current === a) current = null;
}
export function stopAudio() { if (current) { current.pause(); current = null; } }

export function recorderMime(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  for (const m of ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg']) if (MediaRecorder.isTypeSupported?.(m)) return m;
  return '';
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
