import { useEffect, useState, useSyncExternalStore } from 'react';
import { nuvem, FAZ_BACKUP } from '../nuvem';
import { ENDERECO_CERTO, SITE, VERSAO, instala, procura } from './atualiza';

const hora = (t: number) => new Date(t).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

/** A chave do Dr Cloud. Desligada, o app continua só neste aparelho. */
export function CartaoNuvem() {
  const s = useSyncExternalStore(nuvem.ouvir, nuvem.ler);
  const [texto, setTexto] = useState(''), [ocupado, setOcupado] = useState(false);
  const liga = async () => {
    setOcupado(true);
    try {
      if (!s.ultima) { setTexto('Guardando um backup antes de juntar os aparelhos…'); await FAZ_BACKUP(); }
      setTexto(await nuvem.ligar(setTexto));
    } catch (e) { setTexto((e as Error).message); }
    setOcupado(false);
  };
  return (
    <div className="card stack">
      <h2>Sincronização pelo Dr Cloud (opcional)</h2>
      <label className="row"><input type="checkbox" checked={s.ligado} disabled={ocupado || !ENDERECO_CERTO} onChange={(e) => void (e.target.checked ? liga() : nuvem.desligar())} /> Usar o Dr Cloud para manter os mesmos dados no PC e no tablet</label>
      {!ENDERECO_CERTO && <div className="note">O Dr Cloud só aceita este app pelo endereço novo: <a href={SITE}>{SITE}</a>. Antes de mudar, exporte o backup aqui e importe lá.</div>}
      {!s.ligado && ENDERECO_CERTO && <p className="muted small">Precisa do Dr Cloud 0.5.0 neste aparelho. Na primeira vez, o app baixa um backup dos seus dados, por garantia, e depois junta o que há em cada aparelho: nada é apagado. Desligado, tudo continua só aqui.</p>}
      {s.ligado && <div className="small">{s.rodando ? 'Sincronizando…' : s.ultima ? `Última sincronização: ${hora(s.ultima)}` : 'Ainda não sincronizou.'}</div>}
      {texto && <div className="note" role="status">{texto}</div>}
      {s.ligado && s.erro && <div className="err" role="alert">{s.erro}</div>}
      {s.sumiram > 0 && (
        <div className="err stack">
          <div>{s.sumiram} registros sumiram deste aparelho de uma vez. O navegador pode ter limpado os dados. A sincronização parou até você escolher.</div>
          <div className="row">
            <button className="primary" onClick={() => void nuvem.sincroniza('voltar')}>Trazer de volta da nuvem</button>
            <button className="danger" onClick={() => confirm(`Apagar estes ${s.sumiram} registros também nos outros aparelhos?`) && void nuvem.sincroniza('apagar')}>Eu apaguei: apagar em todos</button>
          </div>
        </div>
      )}
      {s.ligado && (
        <div className="row">
          <button className="primary" disabled={s.rodando || ocupado} onClick={() => void nuvem.sincroniza()}>Sincronizar agora</button>
          {s.erro && <button disabled={ocupado} onClick={() => void liga()}>Ligar de novo</button>}
        </div>
      )}
    </div>
  );
}

export function CartaoAtualiza() {
  const [texto, setTexto] = useState(''), [nova, setNova] = useState(''), [ocupado, setOcupado] = useState(false);
  const olha = async (quieto: boolean) => {
    try { const v = await procura(); setNova(v); if (v) setTexto(`Há uma versão nova: ${v}.`); else if (!quieto) setTexto('Você já usa a versão mais nova.'); }
    catch { if (!quieto) setTexto('Não consegui olhar agora. Confira a internet e tente de novo.'); }
  };
  useEffect(() => { void olha(true); }, []);
  return (
    <div className="card stack">
      <h2>Atualização</h2>
      <div className="small">Versão {VERSAO}. Atualizar não mexe nos seus dados.</div>
      {texto && <div className="note" role="status">{texto}</div>}
      <div className="row">
        {nova
          ? <button className="primary" disabled={ocupado} onClick={async () => { setOcupado(true); setTexto('Baixando e conferindo…'); try { await instala(); } catch (e) { setTexto((e as Error).message); setOcupado(false); } }}>Atualizar para a {nova}</button>
          : <button disabled={ocupado} onClick={async () => { setOcupado(true); setTexto('Procurando…'); await olha(false); setOcupado(false); }}>Procurar atualização</button>}
      </div>
    </div>
  );
}
