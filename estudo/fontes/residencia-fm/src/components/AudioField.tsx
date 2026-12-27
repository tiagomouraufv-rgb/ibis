import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, saveFile } from '../db';
import { playFile, recorderMime, stopAudio } from '../lib/audio';
import { FilePick } from '../ui';

/** Gravar pelo microfone, anexar arquivo, ouvir e remover um áudio. */
export default function AudioField({ fileId, onChange, label }: { fileId: string | null | undefined; onChange: (id: string | null) => void; label: string }) {
  const file = useLiveQuery(() => (fileId ? db.files.get(fileId) : undefined), [fileId]);
  const [rec, setRec] = useState<MediaRecorder | null>(null);
  const [secs, setSecs] = useState(0);
  const [err, setErr] = useState('');
  const chunks = useRef<Blob[]>([]);
  const timer = useRef<number | null>(null);
  useEffect(() => () => { if (timer.current) clearInterval(timer.current); }, []);

  async function start() {
    setErr('');
    const mime = recorderMime();
    if (!navigator.mediaDevices?.getUserMedia || !mime) { setErr('Este navegador não grava áudio. Use “Anexar áudio”.'); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const r = new MediaRecorder(stream, { mimeType: mime });
      chunks.current = [];
      r.ondataavailable = (e) => { if (e.data.size) chunks.current.push(e.data); };
      r.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        if (timer.current) clearInterval(timer.current);
        const blob = new Blob(chunks.current, { type: mime.split(';')[0] });
        const ext = mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : 'webm';
        const f = await saveFile(blob, `gravacao-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.${ext}`);
        onChange(f.id); setRec(null);
      };
      r.start(); setRec(r); setSecs(0);
      timer.current = window.setInterval(() => setSecs((s) => s + 1), 1000);
    } catch { setErr('Sem permissão para o microfone. Libere no navegador (ícone de cadeado na barra de endereço).'); }
  }

  return (
    <div className="stack">
      <div className="small muted">{label}</div>
      {file ? (
        <div className="audio-chip">
          <button className="ghost" aria-label="Ouvir" onClick={() => playFile(file.id)}>▶</button>
          <button className="ghost" aria-label="Parar" onClick={stopAudio}>■</button>
          <span style={{ flex: 1 }} className="small">{file.name} · {Math.max(1, Math.round(file.size / 1024))} KB</span>
          <button onClick={() => onChange(null)}>Remover</button>
        </div>
      ) : rec ? (
        <div className="row"><span className="rec on" aria-hidden="true" /> Gravando… {Math.floor(secs / 60)}:{String(secs % 60).padStart(2, '0')}
          <button className="primary" onClick={() => rec.stop()}>Parar e salvar</button></div>
      ) : (
        <div className="row">
          <button onClick={start}><span className="rec" aria-hidden="true" /> Gravar</button>
          <FilePick label="Anexar áudio" accept="audio/*" onFiles={async ([f]) => onChange((await saveFile(f)).id)} />
        </div>
      )}
      {err && <div className="err">{err}</div>}
    </div>
  );
}
