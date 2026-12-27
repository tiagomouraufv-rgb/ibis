import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db';
import { useSettings } from '../hooks';
import { editalPrompt } from '../lib/prompts';
import { extractJson, importEdital, validateEditalJson, type SecReport } from '../lib/importers';
import { formatBr, seasonDates, todayIso } from '../lib/dates';
import { OUTROS_PROGRAMAS } from '../data/editais';
import { AREA_LABEL, type Area, type Edital } from '../types';
import { Badge, FilePick, PromptBox } from '../ui';

export const STATUS_LABEL: Record<Edital['status'], string> = { interesse: 'interesse', inscrito: 'inscrito', nao_vou: 'não vou' };

export function vagasText(e: Edital) {
  return (Object.keys(AREA_LABEL) as Area[]).filter((a) => e.vagas[a]).map((a) => `${a} ${e.vagas[a]}`).join(' · ') || '—';
}

export function EditalImporter({ editalId, onDone }: { editalId?: string; onDone?: (id: string) => void }) {
  const [text, setText] = useState('');
  const [rep, setRep] = useState<{ reports: SecReport[]; data: Record<string, unknown> } | null>(null);
  const [err, setErr] = useState('');
  const nav = useNavigate();
  return (
    <div className="stack">
      <PromptBox title="1. Prompt para a IA ler o edital" hint="Copie, cole na IA junto com o PDF do edital e traga o JSON de volta." text={editalPrompt()} />
      <div className="card stack">
        <strong>2. Cole a resposta da IA (ou carregue o arquivo que ela gerou)</strong>
        <textarea className="mono" value={text} onChange={(e) => setText(e.target.value)} placeholder='{ "instituicao": "...", "datas": [ ... ] }' />
        <div className="row"><FilePick label="Carregar arquivo (.json, .txt)" accept=".json,.txt,application/json,text/plain" onFiles={async ([f]) => setText(await f.text())} /><button className="primary" disabled={!text.trim()} onClick={() => { setErr(''); try { setRep(validateEditalJson(extractJson(text))); } catch (e) { setErr((e as Error).message); setRep(null); } }}>Validar</button></div>
        {err && <div className="err">{err}</div>}
        {rep && <>
          <table><tbody>{rep.reports.map((r) => <tr key={r.name}><td>{r.name}</td><td>{r.ok ? <Badge tone="green">ok</Badge> : <span className="err">{r.error}</span>}</td></tr>)}</tbody></table>
          {rep.reports.some((r) => !r.ok) && <div className="note">Seções com erro serão ignoradas; as válidas entram.{editalId ? ' Seções ausentes ficam como estão.' : ''}</div>}
          <div><button className="primary" disabled={!rep.reports.some((r) => r.ok)} onClick={async () => {
            try { const id = await importEdital(rep.data, editalId); setText(''); setRep(null); if (onDone) onDone(id); else nav(`/editais/${id}`); }
            catch (e) { setErr((e as Error).message); }
          }}>Confirmar importação</button></div>
        </>}
      </div>
    </div>
  );
}

export default function Editais() {
  const editais = useLiveQuery(() => db.editais.toArray(), []);
  const s = useSettings();
  const [adding, setAdding] = useState(false);
  if (!editais || !s) return null;
  const today = todayIso();
  const sorted = [...editais].sort((a, b) => b.cicloIngresso - a.cicloIngresso || a.instituicao.localeCompare(b.instituicao));
  return (
    <div className="stack">
      <div className="row spread">
        <div><h1>Editais</h1><div className="muted small">Comparação lado a lado. O selo mostra de que ano é o dado; editais antigos servem de referência até sair o novo.</div></div>
        <button className="primary" onClick={() => setAdding(!adding)}>{adding ? 'Fechar' : '+ Importar edital (IA)'}</button>
      </div>
      {adding && <EditalImporter />}
      <div className="card scroll" style={{ padding: 0 }}>
        <table style={{ minWidth: 980 }}>
          <thead><tr><th style={{ paddingLeft: 14 }}>Instituição</th><th>Vagas</th><th>Prova objetiva</th><th>Discursiva</th><th>Outras etapas</th><th>Nota final</th><th>Prova</th></tr></thead>
          <tbody>
            {sorted.map((e) => {
              const prova = seasonDates(e, s.cicloAtual).find((d) => d.tipo === 'prova');
              const atual = e.cicloIngresso === s.cicloAtual;
              return (
                <tr key={e.id} style={{ opacity: e.status === 'nao_vou' ? 0.55 : 1 }}>
                  <td style={{ paddingLeft: 14 }}><Link to={`/editais/${e.id}`} style={{ fontWeight: 600 }}>{e.instituicao}</Link>
                    <div className="tiny muted">{e.cidade}</div>
                    <div className="row" style={{ gap: 4, marginTop: 4 }}><Badge tone={atual ? 'teal' : 'orange'}>{e.fonteAno || `ciclo ${e.cicloIngresso}`}</Badge>{e.status !== 'interesse' && <Badge>{STATUS_LABEL[e.status]}</Badge>}</div></td>
                  <td>{vagasText(e)}</td>
                  <td className="small">{e.objetiva ? <>{e.objetiva.questoes ?? '?'} q{e.objetiva.alternativas ? ` · ${e.objetiva.alternativas} alt.` : ''}{e.objetiva.calculadora ? ' · calculadora' : ''}
                    <div className="muted">{e.objetiva.partes.map((p) => `${p.questoes} ${p.materia.toLowerCase()}`).join(', ')}</div></> : '—'}</td>
                  <td className="small">{e.discursiva ? e.discursiva.slice(0, 90) + (e.discursiva.length > 90 ? '…' : '') : '—'}</td>
                  <td className="small">{e.outrasEtapas.join('; ') || '—'}</td>
                  <td className="small mono">{e.nota?.formula ?? '—'}{e.nota?.minimo != null && <div className="muted">mín. {e.nota.minimo}</div>}</td>
                  <td className="small">{prova ? <>{formatBr(prova.inicioReal)}<div className="tiny muted">{prova.projected ? `${s.cicloAtual}: a confirmar` : prova.inicio < today ? 'feita' : ''}</div></> : '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="grid2">
        <div className="card">
          <h2>O que se repete entre os editais</h2>
          <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 1.6 }}>
            <li><strong>Bibliografia núcleo:</strong> Attix (dosimetria), Khan &amp; Gibbons (radioterapia), Bushberg (imagem), Cherry, Sorenson &amp; Phelps (medicina nuclear).</li>
            <li><strong>SUS</strong> em quase todos; Português e inglês técnico em alguns.</li>
            <li><strong>Discursiva</strong> em USP, UNICAMP e INCA (caso clínico ou situação-problema).</li>
            <li><strong>Currículo</strong> em todos, com baremas diferentes; <strong>entrevista</strong> em UNICAMP, Erasto e A.C.Camargo.</li>
          </ul>
        </div>
        <div className="card">
          <h2>Outros programas (lista da ABFM)</h2>
          <div className="row" style={{ gap: 6 }}>{OUTROS_PROGRAMAS.map((p) => <Badge key={p}>{p}</Badge>)}</div>
          <p className="small muted">Importe o edital de qualquer um deles quando sair. <a href="https://abfm.org.br/paginas/especializacao-e-residencia.php" target="_blank" rel="noreferrer">Lista da ABFM</a></p>
        </div>
      </div>
      <div className="small muted">Ciclo de ingresso atual: <span className="mono">{s.cicloAtual}</span> (muda em <Link to="/config">Configurações</Link>).</div>
    </div>
  );
}
