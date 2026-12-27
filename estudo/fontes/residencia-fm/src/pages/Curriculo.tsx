import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, uid, setSetting } from '../db';
import { scoreBarema, gains } from '../lib/barema';
import { fmt } from '../lib/formula';
import { interviewPrompt, scenarioPrompt } from '../lib/prompts';
import type { Credential } from '../types';
import { Badge, Bar, DraftArea, Empty, Field, FilePick, PromptBox, storeFiles } from '../ui';

const TIPOS = ['Estágio', 'Iniciação científica', 'Monitoria', 'Extensão', 'Liga acadêmica', 'Apresentação em evento', 'Participação em evento', 'Curso', 'Artigo', 'Língua estrangeira', 'Prêmio', 'Pós-graduação', 'Experiência profissional', 'Histórico escolar', 'Outro'];

function CredRow({ c }: { c: Credential }) {
  const files = useLiveQuery(async () => (await db.files.bulkGet(c.fileIds)).filter(Boolean), [c.fileIds.join()]) ?? [];
  const up = (p: Partial<Credential>) => db.credentials.update(c.id, p);
  return (
    <div className="card stack" style={{ marginBottom: 8 }}>
      <div className="grid2">
        <Field label="Título"><input value={c.titulo} onChange={(e) => up({ titulo: e.target.value })} /></Field>
        <div className="row" style={{ alignItems: 'flex-end' }}>
          <Field label="Tipo"><select value={c.tipo} onChange={(e) => up({ tipo: e.target.value })}>{TIPOS.map((t) => <option key={t}>{t}</option>)}</select></Field>
          <Field label="Quantidade"><input type="number" min={0} style={{ width: 90 }} value={c.quantidade} onChange={(e) => up({ quantidade: Number(e.target.value) })} /></Field>
          <Field label="Unidade"><select value={c.unidade} onChange={(e) => up({ unidade: e.target.value as Credential['unidade'] })}><option value="item">item</option><option value="horas">horas</option><option value="meses">meses</option></select></Field>
          <Field label="Ano"><input type="number" style={{ width: 90 }} value={c.ano ?? ''} onChange={(e) => up({ ano: e.target.value ? Number(e.target.value) : null })} /></Field>
        </div>
      </div>
      <Field label="Detalhes (instituição, bolsa, autoria, periódico…)"><input value={c.detalhes} onChange={(e) => up({ detalhes: e.target.value })} /></Field>
      <div className="row">
        <label className="row small"><input type="checkbox" checked={c.durante_graduacao} onChange={(e) => up({ durante_graduacao: e.target.checked })} /> Feito durante a graduação</label>
        <FilePick label="+ PDF" accept="application/pdf,image/*" multiple onFiles={async (fs) => up({ fileIds: [...c.fileIds, ...(await storeFiles(fs))] })} />
        {c.fileIds.length === 0 ? <Badge tone="red">sem comprovante</Badge> : files.map((f) => f && (
          <span key={f.id} className="small"><a href="#" onClick={(e) => { e.preventDefault(); window.open(URL.createObjectURL(f.blob), '_blank'); }}>{f.name}</a> <a href="#" aria-label="Remover arquivo" onClick={(e) => { e.preventDefault(); up({ fileIds: c.fileIds.filter((x) => x !== f.id) }); }}>×</a></span>
        ))}
        <span style={{ flex: 1 }} />
        <button className="danger" onClick={async () => { if (confirm('Apagar este certificado?')) { await db.credMatches.where('credentialId').equals(c.id).delete(); await db.credentials.delete(c.id); } }}>Apagar</button>
      </div>
    </div>
  );
}

export default function Curriculo() {
  const [params] = useSearchParams();
  const creds = useLiveQuery(() => db.credentials.toArray(), []);
  const editais = useLiveQuery(() => db.editais.toArray(), []);
  const matches = useLiveQuery(() => db.credMatches.toArray(), []);
  const [ent, setEnt] = useState(params.get('edital') ?? '');
  const notes = useLiveQuery(() => db.settings.get(`entrevista-${ent}`), [ent]);
  if (!creds || !editais || !matches) return null;
  const e = editais.find((x) => x.id === ent) ?? editais.find((x) => x.entrevista) ?? editais[0];
  const sorted = [...creds].sort((a, b) => (b.ano ?? 0) - (a.ano ?? 0));

  return (
    <div className="stack">
      <div className="row spread">
        <div><h1>Currículo e entrevista</h1><div className="muted small">Cadastre cada certificado uma vez. Cada edital pontua do seu jeito (com tetos); a associação a itens é feita na página do edital.</div></div>
        <button className="primary" onClick={() => db.credentials.put({ id: uid(), tipo: 'Estágio', titulo: 'Novo certificado', quantidade: 1, unidade: 'item', ano: new Date().getFullYear(), detalhes: '', durante_graduacao: true, fileIds: [] })}>+ Certificado</button>
      </div>

      <div className="card">
        <h2>Pontuação em cada edital</h2>
        <div className="grid3">{editais.filter((x) => x.barema.length).map((x) => {
          const ms = matches.filter((m) => m.editalId === x.id);
          const s = scoreBarema(x.barema, ms, creds, /gradua/i.test(x.baremaObs ?? ''));
          const g = gains(x.barema, s)[0];
          const max = x.baremaMax ?? 10;
          return (
            <div key={x.id}>
              <div className="row spread"><Link to={`/editais/${x.id}`} style={{ fontWeight: 600 }}>{x.instituicao.split(' — ')[0].split(' (')[0]}</Link><span className="mono">{fmt(s.total)} / {max}</span></div>
              <Bar pct={(s.total / max) * 100} low={s.total / max < 0.4} />
              <div className="tiny muted" style={{ marginTop: 4 }}>{ms.length === 0 ? 'Nenhum certificado associado ainda.' : g ? `Maior ganho possível: ${g.descricao} (+${fmt(g.ganho)})` : 'Barema completo.'}</div>
            </div>
          );
        })}</div>
      </div>

      <div>
        <h2>Meus certificados ({creds.length})</h2>
        {sorted.length === 0 && <Empty>Nenhum certificado cadastrado.</Empty>}
        {sorted.map((c) => <CredRow key={c.id} c={c} />)}
      </div>

      {e && <div className="card stack">
        <div className="row spread">
          <h2 style={{ margin: 0 }}>Treino de entrevista</h2>
          <select value={e.id} onChange={(ev) => setEnt(ev.target.value)} aria-label="Edital">{editais.map((x) => <option key={x.id} value={x.id}>{x.instituicao}</option>)}</select>
        </div>
        <div className="small">{e.entrevista ? <><strong>Critérios do edital:</strong> {e.entrevista}</> : <span className="muted">Este edital não traz critérios de entrevista; o prompt usa critérios gerais.</span>}</div>
        <PromptBox compact title="Prompt: simular entrevista (uma pergunta por vez)" text={interviewPrompt(e, creds)} />
        <PromptBox compact title="Prompt: cenário simulado (estilo A.C.Camargo)" text={scenarioPrompt(e)} />
        <Field label="Minhas anotações do treino (respostas que funcionaram, pontos a melhorar)">
          <DraftArea value={(notes?.value as string) ?? ''} onSave={(v) => setSetting(`entrevista-${e.id}`, v)} />
        </Field>
        <div className="tiny muted">Dica: grave suas respostas como áudio num cartão (Meus cartões) para revisar no modo mãos livres.</div>
      </div>}
    </div>
  );
}
