import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, setSetting } from '../db';
import { useSettings } from '../hooks';
import { exportBackup, importBackup, download } from '../lib/files';
import { speak, ttsAvailable, ptVoice } from '../lib/audio';
import { Field, FilePick, useMsg } from '../ui';
import { nuvem } from '../nuvem';
import { CartaoAtualiza, CartaoNuvem } from '../comum/Ajustes';

export default function Config() {
  const s = useSettings();
  const { setMsg, el } = useMsg();
  const [busy, setBusy] = useState(false);
  const stats = useLiveQuery(async () => ({
    editais: await db.editais.count(), questoes: await db.questions.count(), cartoes: await db.cards.count(), arquivos: await db.files.count(),
    mb: (await db.files.toArray()).reduce((n, f) => n + f.size, 0) / 1048576,
  }), []);
  if (!s) return null;
  return (
    <div className="stack">
      <h1>Configurações</h1>
      <div className="card stack">
        <h2>Estudo</h2>
        <div className="row">
          <Field label="Cartões novos por dia"><input type="number" min={0} max={200} value={s.newPerDay} onChange={(e) => setSetting('newPerDay', Math.max(0, Number(e.target.value)))} style={{ width: 120 }} /></Field>
          <Field label="Ciclo de ingresso (ano em que começa a residência)"><input type="number" min={2020} max={2100} value={s.cicloAtual} onChange={(e) => setSetting('cicloAtual', Number(e.target.value))} style={{ width: 160 }} /></Field>
        </div>
        <div className="small muted">O ciclo define a temporada no Painel: editais de ciclos anteriores aparecem com datas projetadas para este ano.</div>
      </div>
      <div className="card stack">
        <h2>Voz e modo mãos livres</h2>
        {!ttsAvailable() ? <div className="note">Este navegador não oferece voz do sistema. Áudios gravados continuam funcionando.</div> : (
          <div className="small">Voz em uso: {ptVoice()?.name ?? 'padrão do sistema (instale uma voz em português nas configurações do Windows ou do Android, se soar estrangeira)'}</div>
        )}
        <div className="row">
          <Field label={`Velocidade da fala: ${s.ttsRate.toFixed(2).replace('.', ',')}×`}><input type="range" min={0.6} max={1.6} step={0.05} value={s.ttsRate} onChange={(e) => setSetting('ttsRate', Number(e.target.value))} style={{ width: 220 }} /></Field>
          <Field label="Pausa para responder (segundos)"><input type="number" min={1} max={60} value={s.handsFreePause} onChange={(e) => setSetting('handsFreePause', Math.max(1, Number(e.target.value)))} style={{ width: 120 }} /></Field>
          {ttsAvailable() && <button onClick={() => speak('Camada semirredutora: o logaritmo natural de dois dividido pelo coeficiente de atenuação.', s.ttsRate)}>Testar voz</button>}
        </div>
      </div>
      <div className="card stack">
        <h2>Seus dados</h2>
        <p className="small muted" style={{ margin: 0 }}>Tudo fica neste navegador, neste aparelho. Para levar do PC ao tablet, ligue o Dr Cloud abaixo ou exporte o backup e importe no outro aparelho. Limpar os dados do navegador apaga tudo: faça backup com frequência.</p>
        {stats && <div className="small">{stats.editais} editais · {stats.questoes} questões · {stats.cartoes} cartões · {stats.arquivos} arquivos ({stats.mb.toFixed(1)} MB)</div>}
        <div className="row">
          <button className="primary" disabled={busy} onClick={async () => {
            setBusy(true);
            try { download(await exportBackup(), `residencia-fm-backup-${new Date().toISOString().slice(0, 10)}.zip`); setMsg({ kind: 'ok', text: 'Backup gerado. Guarde no Drive.' }); }
            catch (e) { setMsg({ kind: 'err', text: (e as Error).message }); }
            setBusy(false);
          }}>Exportar backup (ZIP)</button>
          <FilePick label="Importar backup…" accept=".zip" onFiles={async ([f]) => {
            if (nuvem.ler().ligado && !confirm('A sincronização está ligada: o que estiver neste backup passa a valer em todos os seus aparelhos, mesmo se for mais antigo. Importar assim mesmo?')) return;
            try { const c = await importBackup(f); setMsg({ kind: 'ok', text: `Importado: ${Object.entries(c).map(([k, v]) => `${k} ${v}`).join(', ')}. Nada foi apagado; registros iguais foram atualizados.` }); }
            catch (e) { setMsg({ kind: 'err', text: (e as Error).message }); }
          }} />
        </div>
        {el}
      </div>
      <CartaoNuvem />
      <CartaoAtualiza />
      <div className="card small muted">
        <h2 style={{ color: 'var(--ink)' }}>Sobre a IA e os dados dos editais</h2>
        O app nunca chama uma IA sozinho: ele monta prompts para você copiar e colar, e só importa o que você confirma. Questões e casos gerados por IA ficam marcados como “não verificados”; correções são estimativas. Os 6 editais iniciais foram levantados em outubro de 2026 a partir dos editais oficiais (link em cada um); confira sempre no edital antes de decidir algo.
      </div>
    </div>
  );
}
