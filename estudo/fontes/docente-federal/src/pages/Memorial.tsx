import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, uid } from '../db';
import { Atelie } from './Projetos';
import { lattesPrompt } from '../lib/prompts';
import { extractJson } from '../lib/edital';
import { Badge, Empty, Field, FilePick, PromptBox, storeFiles, useMsg } from '../ui';
import { z } from 'zod';
import type { CredType } from '../types';

const TIPOS: CredType[] = ['artigo', 'congresso', 'orientacao', 'projeto', 'curso', 'docencia', 'formacao', 'experiencia', 'premio', 'livro', 'patente', 'outro'];
const lattesSchema = z.object({
  titulos: z.array(z.object({ tipo: z.enum(TIPOS as [CredType, ...CredType[]]).catch('outro'), titulo: z.string().min(1), ano: z.coerce.number().int().nullable().catch(null), detalhes: z.string().default('') })),
});

export function Documentos() {
  const creds = useLiveQuery(() => db.credentials.toArray(), []);
  const files = useLiveQuery(() => db.files.toArray(), []);
  const [paste, setPaste] = useState('');
  const [filter, setFilter] = useState('');
  const { setMsg, el } = useMsg();
  if (!creds || !files) return null;
  async function importLattes() {
    try {
      const parsed = lattesSchema.parse(extractJson(paste));
      const have = new Set(creds!.map((c) => `${c.tipo}|${c.titulo.toLowerCase()}|${c.ano}`));
      const fresh = parsed.titulos.filter((t) => !have.has(`${t.tipo}|${t.titulo.toLowerCase()}|${t.ano}`));
      await db.credentials.bulkPut(fresh.map((t) => ({ id: uid(), tipo: t.tipo, titulo: t.titulo, ano: t.ano, detalhes: t.detalhes, fileIds: [], origem: 'lattes' as const })));
      setMsg({ kind: 'ok', text: `${fresh.length} título(s) importado(s); ${parsed.titulos.length - fresh.length} duplicado(s) ignorado(s). Confira e anexe os PDFs.` });
      setPaste('');
    } catch (e) { setMsg({ kind: 'err', text: (e as Error).message }); }
  }
  const shown = creds.filter((c) => !filter || c.tipo === filter).sort((a, b) => (b.ano ?? 0) - (a.ano ?? 0));
  return (
    <div className="stack">
      <div className="card stack">
        <div className="row spread"><h2>Documentos acadêmicos (títulos)</h2>
          <button className="primary" onClick={() => db.credentials.put({ id: uid(), tipo: 'artigo', titulo: 'Novo título', ano: new Date().getFullYear(), detalhes: '', fileIds: [], origem: 'manual' })}>+ Novo título</button></div>
        <p className="muted small" style={{ margin: 0 }}>Cadastre aqui artigos, congressos, orientações etc. com o PDF comprovante. Eles alimentam a prova de títulos de todos os concursos.</p>
        <select value={filter} onChange={(e) => setFilter(e.target.value)} style={{ maxWidth: 220 }}><option value="">Todos os tipos</option>{TIPOS.map((t) => <option key={t}>{t}</option>)}</select>
        {shown.length === 0 && <Empty>Nenhum título cadastrado.</Empty>}
        {shown.map((c) => (
          <div key={c.id} className="card" style={{ margin: 0 }}>
            <div className="grid2">
              <Field label="Título"><input value={c.titulo} onChange={(e) => db.credentials.update(c.id, { titulo: e.target.value })} /></Field>
              <div className="row">
                <Field label="Tipo"><select value={c.tipo} onChange={(e) => db.credentials.update(c.id, { tipo: e.target.value as CredType })}>{TIPOS.map((t) => <option key={t}>{t}</option>)}</select></Field>
                <Field label="Ano"><input type="number" style={{ width: 90 }} value={c.ano ?? ''} onChange={(e) => db.credentials.update(c.id, { ano: e.target.value ? Number(e.target.value) : null })} /></Field>
              </div>
            </div>
            <Field label="Detalhes (periódico, nº de autores, carga horária…)"><input value={c.detalhes} onChange={(e) => db.credentials.update(c.id, { detalhes: e.target.value })} /></Field>
            <div className="row" style={{ marginTop: 8 }}>
              <FilePick label="+ PDF" accept="application/pdf" multiple onFiles={async (fs) => db.credentials.update(c.id, { fileIds: [...c.fileIds, ...(await storeFiles(fs))] })} />
              {c.fileIds.length === 0 ? <Badge tone="red">sem PDF</Badge> : c.fileIds.map((fid) => { const f = files.find((x) => x.id === fid); return f && <span key={fid} className="small">{f.name} <a href="#" onClick={(e) => { e.preventDefault(); db.credentials.update(c.id, { fileIds: c.fileIds.filter((x) => x !== fid) }); }}>×</a></span>; })}
              {c.origem === 'lattes' && <Badge>do Lattes</Badge>}
              <span style={{ flex: 1 }} /><button className="danger" onClick={() => confirm('Apagar este título?') && db.credentials.delete(c.id)}>Apagar</button>
            </div>
          </div>
        ))}
      </div>
      <PromptBox title="Importar títulos do Lattes (com IA)" hint="Cole na IA junto com seu Lattes (PDF/XML)." text={lattesPrompt('titulos')} />
      <div className="card stack">
        <h3>Colar JSON do Lattes</h3>
        <textarea className="mono" value={paste} onChange={(e) => setPaste(e.target.value)} />
        <div><button className="primary" disabled={!paste.trim()} onClick={importLattes}>Importar</button></div>
        {el}
      </div>
    </div>
  );
}

export default function Memorial() {
  return (
    <div className="stack">
      <h1>Memorial</h1>
      <PromptBox title="Rascunho de memorial a partir do Lattes" hint="A IA escreve um rascunho; revise tudo, ela pode errar fatos." text={lattesPrompt('memorial')} />
      <Atelie kinds={['memorial']} title="Seções do memorial (formação, ensino, pesquisa, extensão…), cada uma com avaliação como banca. A montagem final em LaTeX fica na aba “Projeto e memorial” de cada concurso. Seus certificados ficam na aba Certificados." />
    </div>
  );
}
