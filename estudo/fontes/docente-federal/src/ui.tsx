import { useRef, useState, type ReactNode } from 'react';
import { saveFile } from './db';

export function Badge({ children, tone = '' }: { children: ReactNode; tone?: '' | 'green' | 'amber' | 'red' | 'blue' }) {
  return <span className={`badge ${tone}`}>{children}</span>;
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="f"><span>{label}</span>{children}</label>;
}

export async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; }
  catch {
    const ta = document.createElement('textarea');
    ta.value = text; document.body.appendChild(ta); ta.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch { ok = false; }
    ta.remove(); return ok;
  }
}

/** Mostra um prompt gerado pelo app, com botão de copiar (para colar na IA). */
export function PromptBox({ title, text, hint }: { title: string; text: string; hint?: string }) {
  const [state, setState] = useState<'idle' | 'ok' | 'fail'>('idle');
  const [open, setOpen] = useState(false);
  return (
    <div className="card">
      <div className="row spread">
        <div><h3>{title}</h3>{hint && <div className="muted small">{hint}</div>}</div>
        <div className="row">
          <button onClick={() => setOpen(!open)}>{open ? 'Ocultar' : 'Ver prompt'}</button>
          <button className="primary" onClick={async () => { setState((await copyText(text)) ? 'ok' : 'fail'); setTimeout(() => setState('idle'), 2500); }}>
            {state === 'ok' ? 'Copiado ✓' : state === 'fail' ? 'Falhou — selecione e copie' : 'Copiar prompt'}
          </button>
        </div>
      </div>
      {open && <pre className="prompt">{text}</pre>}
    </div>
  );
}

/** Botão que abre o seletor de arquivos e devolve os File escolhidos. */
export function FilePick({ label, accept, multiple, onFiles }: { label: string; accept?: string; multiple?: boolean; onFiles: (f: File[]) => unknown }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <button onClick={() => ref.current?.click()}>{label}</button>
      <input ref={ref} type="file" hidden accept={accept} multiple={multiple}
        onChange={async (e) => { const fs = Array.from(e.target.files ?? []); e.target.value = ''; if (fs.length) await onFiles(fs); }} />
    </>
  );
}

/** Anexar arquivos ao banco local e devolver os ids. */
export async function storeFiles(files: File[]): Promise<string[]> {
  const ids: string[] = [];
  for (const f of files) ids.push((await saveFile(f)).id);
  return ids;
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="card muted" style={{ textAlign: 'center' }}>{children}</div>;
}

export function useMsg() {
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err' | 'note'; text: string } | null>(null);
  const el = msg ? <div className={msg.kind}>{msg.text}</div> : null;
  return { setMsg, el };
}
