// Acesso à pasta que o Syncthing copia entre os aparelhos. O mesmo arquivo serve ao Glaux e ao Paperleaf.
// Cada app usa só a sua subpasta ("Glaux" ou "Paperleaf"), criada dentro da pasta que você escolheu.
// Computador: Chrome ou Edge, que deixam uma página ler e gravar numa pasta. Android: Pasta.java.
const PARTE = 1572864;
export const SEM_PASTA = 'Este navegador não deixa escolher pastas. Use o Chrome ou o Edge no computador, ou o app no Android.';

// imagens, áudios e PDFs levam o tamanho no nome: quem recebe sabe se o Syncthing já entregou o arquivo inteiro
export const nomeArq = (pre, id, blob) => `${pre}-${id}~${blob.size}~${((blob.type || '').split(';')[0] || 'application/octet-stream').replace('/', '+')}`;
export function lerNome(pre, nome) { const m = /^([a-z]+)-([\w-]+)~(\d+)~([\w.-]+)\+([\w.+-]+)$/.exec(nome); return m && m[1] === pre ? { id: m[2], size: +m[3], type: m[4] + '/' + m[5] } : null; }

// a pasta do reMarkable vai para o tablet de notas, que tem pouco espaço: a biblioteca não pode ir para lá
const ehRm = nomes => nomes.some(n => /^(leitor-|app-).*\.json$/.test(n) || /^mods-/.test(n));
function recusa(nome, nomes) {
  if (/^(Glaux|Paperleaf)$/i.test(nome)) return 'Escolha a pasta de fora, a que contém “' + nome + '”. O app cria e acha a subpasta sozinho.';
  if (ehRm(nomes)) return 'Esta é a pasta do reMarkable. Sua biblioteca inteira iria para ele. Crie outra pasta no Syncthing, só para os apps.';
  return '';
}

// o: { ponte, chamar(fn, ...args), b64(blob), ler(chave, padrao), gravar(chave, valor) }
export function criarAcesso(o) {
  const N = o.ponte, nativo = !!(N && N.pastaNome);
  const web = !N && typeof window.showDirectoryPicker === 'function';
  const pedir = async (fn, ...a) => { const r = await o.chamar(fn, ...a); if (!r.ok) throw new Error(r.msg || 'a pasta não respondeu'); return r.msg; };
  const A = {
    existe: nativo || web,
    async nome() { if (nativo) return N.pastaNome() || ''; const d = await o.ler('pastaDir', null); return d ? d.name : ''; },
    // devolve { nome, marca } (marca: o Syncthing já cuida dela), { msg } com o motivo da recusa, ou null se você cancelou
    async escolher() {
      if (nativo) {
        const r = await o.chamar('pastaEscolher'); if (!r.ok) return r.msg ? { msg: r.msg } : null;
        const j = JSON.parse(r.msg), m = recusa(j.nome, j.nomes); if (m) { N.pastaCancelar(); return { msg: m }; }
        N.pastaAceitar(); return { nome: j.nome, marca: j.nomes.includes('.stfolder') };
      }
      if (!web) return { msg: SEM_PASTA };
      let d; try { d = await window.showDirectoryPicker({ id: 'glaux-syncthing', mode: 'readwrite' }); } catch (e) { return e.name === 'AbortError' ? null : { msg: 'O navegador não abriu esta pasta: ' + e.message }; }
      const nomes = []; for await (const n of d.keys()) nomes.push(n);
      const m = recusa(d.name, nomes); if (m) return { msg: m };
      await o.gravar('pastaDir', d); return { nome: d.name, marca: nomes.includes('.stfolder') };
    },
    async esquecer() { if (nativo) N.pastaEsquecer(); else await o.gravar('pastaDir', null); },
    // no navegador, a permissão pode vencer quando ele fecha: só um toque pode pedir de novo
    async permissao(interativo) {
      if (nativo) return !!N.pastaNome();
      const d = await o.ler('pastaDir', null); if (!d) return false;
      if (!d.queryPermission) return true;
      let p = await d.queryPermission({ mode: 'readwrite' });
      if (p !== 'granted' && interativo) try { p = await d.requestPermission({ mode: 'readwrite' }); } catch (e) { /* sem toque */ }
      return p === 'granted';
    },
    // { lista() -> Map(nome -> {t, s}), ler(nome) -> Blob, gravar(nome, blob), apagar(nome), quando(nome) }
    async abrir(sub) {
      if (nativo) return {
        async lista() { return new Map(JSON.parse(await pedir('pastaLista', sub)).map(([n, t, s]) => [n, { t, s }])); },
        async ler(n) { const r = await fetch('/pasta/' + sub + '/' + encodeURIComponent(n), { cache: 'no-store' }); if (!r.ok) throw new Error('não consegui ler ' + n); return r.blob(); },
        async gravar(n, b) {
          const ref = 'p' + Math.random().toString(36).slice(2, 12);
          for (let i = 0; i === 0 || i < b.size; i += PARTE) if (!N.pastaParte(ref, await o.b64(b.slice(i, i + PARTE)), i === 0)) throw new Error('faltou espaço no aparelho');
          await pedir('pastaGravar', ref, sub, n);
        },
        apagar: n => pedir('pastaApagar', sub, n),
        async quando(n) { return (await this.lista()).get(n)?.t || 0; },
      };
      const raiz = await o.ler('pastaDir', null), d = await raiz.getDirectoryHandle(sub, { create: true }), arq = async n => (await d.getFileHandle(n)).getFile();
      return {
        async lista() {
          const m = new Map();
          for await (const [n, h] of d.entries()) if (h.kind === 'file') { if (n.includes('~')) { m.set(n, {}); continue; } try { const f = await h.getFile(); m.set(n, { t: f.lastModified, s: f.size }); } catch (e) { /* o Syncthing trocou o arquivo agora */ } }
          return m;
        },
        ler: arq,
        async gravar(n, b) { const w = await (await d.getFileHandle(n, { create: true })).createWritable(); try { await w.write(b); } catch (e) { try { await w.abort(); } catch (x) { /* já fechou */ } throw e; } await w.close(); },
        async apagar(n) { try { await d.removeEntry(n); } catch (e) { if (e.name !== 'NotFoundError') throw e; } },
        quando: async n => (await arq(n)).lastModified,
      };
    },
  };
  return A;
}
export const textoErro = e => e.name === 'NotFoundError' ? 'Não achei a pasta. Ela mudou de lugar ou de nome? Escolha de novo.' : e.name === 'QuotaExceededError' ? 'Falta espaço no disco deste aparelho.' : e.name === 'NotAllowedError' ? 'O navegador não deixou gravar na pasta. Toque em “Sincronizar pela pasta agora” e permita.' : e.message || String(e);
