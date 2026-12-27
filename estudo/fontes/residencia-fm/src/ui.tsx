import React, { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { saveFile } from './db';
import { renderMarkdown } from './lib/markdown';

export function Badge({ children, tone = '' }: { children: ReactNode; tone?: '' | 'teal' | 'orange' | 'red' | 'green' }) {
  return <span className={`badge ${tone}`}>{children}</span>;
}
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="f"><span>{label}</span>{children}</label>;
}
export function Bar({ pct, low }: { pct: number; low?: boolean }) {
  return <div className={`bar ${low ? 'low' : ''}`} role="img" aria-label={`${pct}%`}><div style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} /></div>;
}
export function Empty({ children }: { children: ReactNode }) {
  return <div className="card muted" style={{ textAlign: 'center' }}>{children}</div>;
}

export async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; }
  catch {
    const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch { ok = false; }
    ta.remove(); return ok;
  }
}

/** Prompt pronto para copiar e colar na IA. */
export function PromptBox({ title, text, hint, compact }: { title: string; text: string; hint?: string; compact?: boolean }) {
  const [state, setState] = useState<'idle' | 'ok' | 'fail'>('idle');
  const [open, setOpen] = useState(false);
  const body = (
    <>
      <div className="row spread">
        <div><strong>{title}</strong>{hint && <div className="muted small">{hint}</div>}</div>
        <div className="row">
          <button onClick={() => setOpen(!open)}>{open ? 'Ocultar' : 'Ver'}</button>
          <button className="primary" onClick={async () => { setState((await copyText(text)) ? 'ok' : 'fail'); setTimeout(() => setState('idle'), 2500); }}>
            {state === 'ok' ? 'Copiado ✓' : state === 'fail' ? 'Falhou: use “Ver” e copie' : 'Copiar prompt'}
          </button>
        </div>
      </div>
      {open && <pre className="prompt">{text}</pre>}
    </>
  );
  return compact ? <div>{body}</div> : <div className="card">{body}</div>;
}

export function FilePick({ label, accept, multiple, onFiles, className }: { label: string; accept?: string; multiple?: boolean; onFiles: (f: File[]) => unknown; className?: string }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <button className={className} onClick={() => ref.current?.click()}>{label}</button>
      <input ref={ref} type="file" hidden accept={accept} multiple={multiple}
        onChange={async (e) => { const fs = Array.from(e.target.files ?? []); e.target.value = ''; if (fs.length) await onFiles(fs); }} />
    </>
  );
}
export async function storeFiles(files: File[]): Promise<string[]> {
  const ids: string[] = [];
  for (const f of files) ids.push((await saveFile(f)).id);
  return ids;
}

export function useMsg() {
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err' | 'note' | 'info'; text: string } | null>(null);
  return { setMsg, el: msg ? <div className={msg.kind} role="status">{msg.text}</div> : null };
}

export function Md({ text, className = '' }: { text: string; className?: string }) {
  const html = useMemo(() => renderMarkdown(text), [text]);
  return <div className={`md ${className}`} dangerouslySetInnerHTML={{ __html: html }} />;
}

/**
 * Textarea com rascunho local e gravação adiada (evita o cursor "pular" enquanto o banco atualiza).
 */
export function DraftArea({ value, onSave, delay = 400, ...rest }: { value: string; onSave: (v: string) => unknown; delay?: number } & Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange'>) {
  const [v, setV] = useState(value);
  const focused = useRef(false);
  const t = useRef<number | null>(null);
  useEffect(() => { if (!focused.current) setV(value); }, [value]);
  useEffect(() => () => { if (t.current) clearTimeout(t.current); }, []);
  return (
    <textarea {...rest} value={v}
      onFocus={() => { focused.current = true; }}
      onBlur={() => { focused.current = false; if (t.current) { clearTimeout(t.current); t.current = null; } if (v !== value) onSave(v); }}
      onChange={(e) => { const nv = e.target.value; setV(nv); if (t.current) clearTimeout(t.current); t.current = window.setTimeout(() => { t.current = null; onSave(nv); }, delay); }} />
  );
}

/** Área para colar a resposta da IA, com botão de aplicar. */
export function PasteBox({ label, placeholder, onApply, button = 'Importar' }: { label: string; placeholder?: string; onApply: (text: string) => Promise<string | void>; button?: string }) {
  const [text, setText] = useState('');
  const { setMsg, el } = useMsg();
  return (
    <div className="stack">
      <Field label={label}><textarea className="mono" value={text} placeholder={placeholder} onChange={(e) => setText(e.target.value)} /></Field>
      <div className="row">
        <FilePick label="Carregar arquivo (.json, .txt, .md)" accept=".json,.txt,.md,application/json,text/plain,text/markdown" onFiles={async ([f]) => setText(await f.text())} />
        <button className="primary" disabled={!text.trim()} onClick={async () => {
          try { const r = await onApply(text); setMsg({ kind: 'ok', text: r || 'Importado.' }); setText(''); }
          catch (e) { setMsg({ kind: 'err', text: (e as Error).message }); }
        }}>{button}</button>
      </div>
      {el}
    </div>
  );
}
