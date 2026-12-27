import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db';
import { exportBackup, importBackup, download } from '../lib/files';
import { FilePick, useMsg } from '../ui';
import { nuvem } from '../nuvem';
import { CartaoAtualiza, CartaoNuvem } from '../comum/Ajustes';

export default function Config() {
  const { setMsg, el } = useMsg();
  const [busy, setBusy] = useState(false);
  const stats = useLiveQuery(async () => ({
    concursos: await db.contests.count(), materiais: await db.materials.count(), arquivos: await db.files.count(),
    bytes: (await db.files.toArray()).reduce((n, f) => n + f.size, 0),
  }), []);
  return (
    <div className="stack">
      <h1>Configurações</h1>
      <div className="card stack">
        <h2>Seus dados</h2>
        <p className="muted">Tudo fica guardado neste navegador, neste aparelho. Para levar do PC ao tablet, ligue o Dr Cloud abaixo ou exporte um backup e importe no outro. Limpar os dados do navegador apaga tudo: faça backup com frequência.</p>
        {stats && <div className="small">{stats.concursos} concurso(s) · {stats.materiais} material(is) · {stats.arquivos} arquivo(s) ({(stats.bytes / 1048576).toFixed(1)} MB)</div>}
        <div className="row">
          <button className="primary" disabled={busy} onClick={async () => {
            setBusy(true);
            try { download(await exportBackup(), `docente-federal-backup-${new Date().toISOString().slice(0, 10)}.zip`); setMsg({ kind: 'ok', text: 'Backup gerado. Guarde-o no Drive.' }); }
            catch (e) { setMsg({ kind: 'err', text: (e as Error).message }); }
            setBusy(false);
          }}>Exportar backup (ZIP)</button>
          <FilePick label="Importar backup…" accept=".zip" onFiles={async ([f]) => {
            if (nuvem.ler().ligado && !confirm('A sincronização está ligada: o que estiver neste backup passa a valer em todos os seus aparelhos, mesmo se for mais antigo. Importar assim mesmo?')) return;
            try {
              const r = await importBackup(f);
              setMsg({ kind: 'ok', text: `Importado: ${Object.entries(r.counts).map(([k, v]) => `${k} ${v}`).join(', ')}. Registros com o mesmo id foram atualizados; nada foi apagado.` });
            } catch (e) { setMsg({ kind: 'err', text: (e as Error).message }); }
          }} />
        </div>
        {el}
      </div>
      <CartaoNuvem />
      <CartaoAtualiza />
      <div className="card">
        <h2>Sobre as IAs</h2>
        <p className="muted small">O programa nunca chama uma IA sozinho. Ele monta prompts para você copiar e colar. Tudo que a IA devolve é validado, mostrado e só entra depois da sua confirmação. Notas de IA são <em>estimativas</em>, e pesquisas ficam marcadas como “não verificado” até você conferir as fontes.</p>
      </div>
    </div>
  );
}
