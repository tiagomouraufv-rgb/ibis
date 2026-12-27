// Dr Cloud, a nuvem dos celulares do dono, como caminho da sincronização. O mesmo arquivo serve ao Glaux e ao Paperleaf.
// O app conversa só com o programa Dr Cloud deste aparelho (127.0.0.1), que cifra tudo e fala com os servidores.
// Computador: a pessoa permite uma vez, na janela do Dr Cloud, conferindo um código. Android: o sistema prova qual app pediu.
const PC = 'http://127.0.0.1:' + (localStorage.getItem('drcloud-porta') || 8776), KV = 'drcloudBase';
const FECHADO = 'O Dr Cloud não respondeu neste computador. Abra o programa Dr Cloud e, se o navegador perguntar, permita o acesso a apps neste dispositivo.';
const falha = (msg, code) => Object.assign(new Error(msg), { code });
const dorme = ms => new Promise(r => setTimeout(r, ms));

// o: { app: 'Glaux' | 'Paperleaf', android, nativo(novo) -> {ok, msg} ou null, ler(chave, padrao), gravar(chave, valor) }
export function criarDrCloud(o) {
  let base = null;
  const cru = async (u, op) => { try { return await fetch(u, { cache: 'no-store', ...op }); } catch (e) { throw falha(o.android ? 'O Dr Cloud não respondeu neste aparelho. Abra o app Dr Cloud e tente de novo.' : FECHADO, 'fechado'); } };
  const json = async r => { let j = {}; try { j = await r.json(); } catch (e) { /* sem texto */ } if (!r.ok) throw falha(j.erro || 'O Dr Cloud não atendeu.', r.status === 401 ? 'desligado' : 'drcloud'); return j; };
  async function pega(novo) {
    if (!o.android) return (base = base || await o.ler(KV, ''));
    if (!o.nativo) throw falha('Atualize este app para usar o Dr Cloud.');
    const r = await o.nativo(!!novo); if (!r.ok) throw falha(r.msg || 'O Dr Cloud não está instalado neste aparelho.', 'desligado');
    return (base = r.msg);
  }
  // no Android o endereço muda cada vez que o Dr Cloud é aberto: se não responder, pergunta de novo
  async function vai(caminho, op) {
    const b = base || await pega(); if (!b) throw falha('Ligue o Dr Cloud neste aparelho.', 'desligado');
    let r; try { r = await cru(b + caminho, op); } catch (e) { if (!o.android) throw e; r = null; }
    if (o.android && (!r || r.status === 401)) { base = null; r = await cru(await pega() + caminho, op); }
    if (r.status === 401) { base = null; if (!o.android) await o.gravar(KV, ''); throw falha('O Dr Cloud não reconhece mais este app. Toque em “Usar o Dr Cloud” para ligar de novo.', 'desligado'); }
    return r;
  }
  const enc = encodeURIComponent;
  return {
    existe: !o.android || !!o.nativo,
    // diz(texto): andamento, com o código a conferir. Devolve { nome } ou { msg } com o motivo
    async escolher(diz) {
      try {
        if (o.android) { base = null; await pega(true); await json(await vai('estado')); return { nome: 'Dr Cloud', marca: true }; }
        diz('Procurando o Dr Cloud neste computador…');
        const b = await pega(); if (b) try { await json(await vai('estado')); return { nome: 'Dr Cloud', marca: true }; } catch (e) { if (e.code !== 'desligado') throw e; }
        const ola = await json(await cru(PC + '/ola')); if (!ola.pronto) return { msg: 'O Dr Cloud está aberto, mas ainda não entrou na sua nuvem. Entre por ele primeiro.' };
        const p = await json(await cru(PC + '/pede', { method: 'POST', body: JSON.stringify({ app: o.app }) }));
        diz('Na janela do Dr Cloud, confira o código ' + p.codigo + ' e clique em Permitir.');
        for (let i = 0; i < 180; i++) {
          await dorme(1000); const r = await json(await cru(PC + '/pedido/' + p.id));
          if (r.base) { await o.gravar(KV, base = r.base); return { nome: 'Dr Cloud', marca: true }; }
          if (r.acabou) return { msg: 'O pedido não foi permitido no Dr Cloud.' };
        }
        return { msg: 'O pedido venceu. Tente de novo.' };
      } catch (e) { return { msg: e.message }; }
    },
    estado: async () => json(await vai('estado')),
    async permissao() { try { return !!(base || await pega()); } catch (e) { return false; } },
    // mesma forma da pasta do Syncthing (pastafs.js). sub diferente do próprio app: só dá para deixar um envio
    async abrir(sub) {
      const env = async (n, b) => { await json(await vai((sub === o.app ? 'app/' : 'envio/') + enc(n), { method: 'PUT', body: b })); };
      const d = {
        async lista() { return new Map((await json(await vai('app'))).map(([n, t, s]) => [n, { t, s }])); },
        async ler(n) { const r = await vai('app/' + enc(n)); if (!r.ok) await json(r); return r.blob(); },
        gravar: env,
        async apagar(n) { await json(await vai('app/' + enc(n), { method: 'DELETE' })); },
        async quando(n) { return (await d.lista()).get(n)?.t || 0; },
      };
      return d;
    },
    // ---------- arquivos da nuvem (só o Glaux) ----------
    arquivos: async (pasta, busca) => json(await vai('lista?pasta=' + enc(pasta || '') + '&busca=' + enc(busca || ''))),
    ve: async id => json(await vai('ve/' + id)),
    async url(id) { await vai('estado'); return base + 'ver/' + id; },
  };
}
