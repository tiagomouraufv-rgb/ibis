// Sincronização sem o Google: por uma pasta do Syncthing ou pelo Dr Cloud. Um caminho por vez em cada aparelho.
// O mesmo caminho serve ao Dr Cloud (E.meio 'drcloud', drcloud.js): lá os arquivos ficam na área do app, na nuvem do dono.
// O Syncthing não sabe juntar dois arquivos editados ao mesmo tempo. Por isso cada aparelho grava só os seus:
//   gx1-<aparelho>-common.json     Digest, projetos, Ler depois e o que foi apagado
//   gx1-<aparelho>-doc-<id>.json   um documento com as anotações
//   arq-<id>~<tamanho>~<tipo>      PDF, áudio ou imagem; não muda depois de criado, então é um só para todos
// Quem recebe junta com as mesmas regras do Drive (sync.js). Se outro aparelho já tem um arquivo igual ao que
// este gravaria, este não grava, e tira o seu se estiver velho.
import * as S from './store.js';
import * as SY from './sync.js';
import { db } from './db.js';
import { isAndroidApp, nativeCall, blobToB64 } from './platform.js';
import { criarAcesso, nomeArq, lerNome, textoErro } from './pastafs.js';
import { criarDrCloud } from './drcloud.js';
import { espelhar } from './espelho.js';

const SUB = 'Glaux', KV = 'pastaSync';
let ponte = null;
if (isAndroidApp && window.AndroidBridge.pastaNome) {
  // as funções da pasta só respondem a quem lê esta chave: as páginas do próprio app
  let k = ''; try { const x = new XMLHttpRequest(); x.open('GET', '/chave/', false); x.send(); k = JSON.parse(x.responseText).chave; } catch (e) { console.error(e); }
  const B = window.AndroidBridge; ponte = {}; for (const f of ['pastaNome', 'pastaCancelar', 'pastaAceitar', 'pastaEsquecer', 'pastaParte']) ponte[f] = (...a) => B[f](...a, k);
  ponte.k = k; if (B.drcloudPega) ponte.drcloud = 1;
}
export const P = criarAcesso({ ponte: ponte || (isAndroidApp ? {} : null), chamar: (f, ...a) => nativeCall(f, ...a, ponte.k), b64: blobToB64, ler: (k, d) => db.kvGet(k, d), gravar: (k, v) => db.kvSet(k, v) });

export const DC = criarDrCloud({ app: SUB, android: isAndroidApp, nativo: ponte && ponte.drcloud ? novo => nativeCall('drcloudPega', novo, ponte.k) : null, ler: (k, d) => db.kvGet(k, d), gravar: (k, v) => db.kvSet(k, v) });
// para vídeos e links: liga o Dr Cloud na hora, mesmo que a sincronização deste aparelho use outro caminho
export async function ligarDrCloud(diz = () => {}) { if (await DC.permissao()) try { await DC.estado(); return; } catch (e) { if (e.code !== 'desligado') throw e; } const r = await DC.escolher(diz); if (r.msg) throw new Error(r.msg); }
const via = () => E.meio === 'drcloud' ? DC : P;

const status = { state: 'off', msg: '', last: 0, auto: true, nome: '', meio: '' };       // off | idle | busy | login | error
export const statusPasta = () => status;
const st = (state, msg = '') => { Object.assign(status, { state, msg }); S.emit('pasta', status); };
let E = null;
const estado = async () => E || (E = Object.assign({ dev: '', nome: '', meio: 'syncthing', auto: true, visto: {}, meu: {}, last: 0 }, await db.kvGet(KV, {})));
const guardar = () => { espelhar({ pasta: E.nome ? { meio: E.meio, nome: E.nome, auto: E.auto } : null }); return db.kvSet(KV, E); };
export async function faltaPrimeiraPasta() { await estado(); return !!E.nome && E.auto && !E.last; }

// meio: 'syncthing' ou 'drcloud'. Trocar não apaga nada do outro caminho
export async function escolherPasta(meio = 'syncthing', diz) {
  const r = await (meio === 'drcloud' ? DC.escolher(diz || (() => {})) : P.escolher()); if (!r || r.msg) return r;
  if (atual) await atual.catch(() => {});
  await estado(); if (!E.dev) E.dev = 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  Object.assign(E, { meio, nome: r.nome, visto: {}, meu: {}, last: 0 }); await guardar();
  Object.assign(status, { meio, nome: r.nome, last: 0, auto: E.auto }); st('idle'); return r;
}
export async function pararPasta() { await estado(); if (E.meio !== 'drcloud') await P.esquecer(); Object.assign(E, { nome: '', visto: {}, meu: {} }); await guardar(); status.nome = ''; st('off'); }
export async function automaticoPasta(v) { await estado(); E.auto = status.auto = !!v; await guardar(); st(status.state, status.msg); }

const errado = (code, msg) => Object.assign(new Error(msg), { code });
let atual = null;
// tudo: regrava todos os arquivos deste aparelho, mesmo os que outro já deixou lá
export function sincronizarPasta(o = {}) {
  if (atual) return o.tudo ? atual.catch(() => {}).then(() => sincronizarPasta(o)) : atual;
  return (atual = (async () => {
    await estado(); if (!E.nome) return { skipped: true };
    // o pedido de permissão tem de vir logo depois do toque
    if (!await via().permissao(!!o.interativo)) { const m = E.meio === 'drcloud' ? 'O Dr Cloud não reconhece mais este app. Ligue de novo em Configurações.' : isAndroidApp ? 'O Android perdeu o acesso à pasta. Escolha de novo.' : 'Toque em “Sincronizar” para o navegador liberar a pasta.'; st('login', m); throw errado('login', m); }
    return SY.exclusivo(() => rodar(o));
  })().finally(() => { atual = null; }));
}
async function rodar({ tudo, diz }) {
  const fala = m => { st('busy', m); if (diz) diz(m); }, mudou = {}, n = { up: 0, down: 0, files: 0, faltam: 0 };
  fala(E.meio === 'drcloud' ? 'Lendo a sua nuvem…' : 'Lendo a pasta…');
  try {
    const d = await via().abrir(SUB), L = await d.lista();
    // 1. o que os outros aparelhos deixaram
    const outros = new Set(), re = /^gx1-([a-z0-9]+)-(common|doc-.+)\.json$/;
    S.quietly(true);
    try {
      for (const [nome, f] of L) {
        const m = re.exec(nome); if (!m || m[1] === E.dev) continue;
        let v = E.visto[nome];
        if (!v || v.t !== f.t || v.s !== f.s) {
          let texto, data; try { texto = await (await d.ler(nome)).text(); data = JSON.parse(texto); } catch (e) { continue; }      // o Syncthing ainda está trazendo: fica para a próxima
          if (m[2] === 'common') await SY.mergeCommon(data, mudou); else await SY.mergeDocBundle(data, mudou);
          v = E.visto[nome] = { t: f.t, s: f.s, h: SY.hash(texto) }; fala('Recebendo… (' + (++n.down) + ')');
        }
        outros.add(m[2] + '|' + v.h);
      }
      await SY.applyTombs(mudou);
    } finally { S.quietly(false); }
    for (const x in E.visto) if (!L.has(x)) delete E.visto[x];
    await guardar();

    // 2. PDFs, áudios e imagens
    const la = new Map();
    for (const [nome, f] of L) { const a = lerNome('arq', nome); if (a && (f.s === undefined || f.s === a.size)) la.set(a.id, { ...a, nome }); }
    const usados = await SY.neededFiles(), tenho = new Set(await db.keys('files')), tombs = await S.tombs();
    const soQuandoAbrir = (await S.settings()).syncLazyPdf ? new Set((await db.all('docs')).map(x => x.fileId).filter(Boolean)) : new Set();
    for (const id of usados) {
      const a = la.get(id);
      if (tenho.has(id)) {
        if (a || tombs[id]) continue;
        const f = await db.get('files', id); if (!f || !f.blob) continue;
        fala('Gravando arquivos… (' + (++n.files) + ')'); await d.gravar(nomeArq('arq', id, f.blob), f.blob);
      } else if (!a) n.faltam++;
      else if (!soQuandoAbrir.has(id) && await trazer(d, a)) fala('Trazendo arquivos… (' + (++n.files) + ')');
    }

    // 3. o que há neste aparelho
    const docs = await db.all('docs'), meus = new Set();
    const por = async (suf, dados) => {
      const texto = SY.stable(dados), h = SY.hash(texto), nome = `gx1-${E.dev}-${suf}.json`; meus.add(nome);
      if (L.has(nome) && E.meu[nome] === h && !tudo) return;
      if (!tudo && outros.has(suf + '|' + h)) { if (L.has(nome)) await d.apagar(nome); delete E.meu[nome]; return; }
      await d.gravar(nome, new Blob([texto], { type: 'application/json' })); E.meu[nome] = h;
      if (++n.up % 20 === 0) await guardar(); fala('Gravando anotações… (' + n.up + ')');
    };
    await por('common', await SY.localCommon());
    for (const x of docs) await por('doc-' + x.id, await SY.localDocBundle(x));

    // 4. o que foi apagado sai da pasta
    for (const nome of L.keys()) {
      if (nome.startsWith(`gx1-${E.dev}-`) && !meus.has(nome)) { await d.apagar(nome); delete E.meu[nome]; continue; }
      const a = lerNome('arq', nome); if (a && tombs[a.id] && !usados.has(a.id)) await d.apagar(nome);
    }
    E.last = status.last = Date.now(); await guardar(); st('idle', E.meio === 'drcloud' ? 'Dr Cloud em dia' : 'Pasta em dia');
    return { ...n, docs: docs.length };
  } catch (e) { console.warn('pasta', e); const m = textoErro(e); await guardar(); st('error', m); throw errado('pasta', m); }
  finally { SY.avisarMudancas(mudou); }
}
async function trazer(d, a) {
  let b; try { b = await d.ler(a.nome); } catch (e) { return false; }
  if (b.size !== a.size) return false;      // ainda chegando
  await db.put('files', { id: a.id, blob: new Blob([await b.arrayBuffer()], { type: a.type }) }); return true;
}
// PDF que só vem quando você abre (opção “baixar só quando abrir”)
export async function buscarNaPasta(id) {
  await estado(); if (!E.nome || !await via().permissao(false)) return false;
  const d = await via().abrir(SUB); for (const n of (await d.lista()).keys()) { const a = lerNome('arq', n); if (a && a.id === id && await trazer(d, a)) return true; }
  return false;
}
// pacote para um Paperleaf de outro aparelho, quando o Drive não está disponível
export async function mandarPaperleaf(nome, blob) {
  await estado(); if (!E.nome || !await via().permissao(false)) return false;
  await (await via().abrir('Paperleaf')).gravar(nome, blob); return E.meio === 'drcloud' ? 'drcloud' : 'pasta';
}
export const temPasta = async () => !!(await estado()).nome;

let ligado = false;
export async function iniciarPasta() {
  await estado(); Object.assign(status, { meio: E.meio, nome: E.nome, last: E.last, auto: E.auto }); st(E.nome ? 'idle' : 'off');
  if (ligado) return; ligado = true;
  const vai = () => { if (E.nome && E.auto && status.state !== 'busy') sincronizarPasta().catch(() => {}); };
  const eink = () => !!document.documentElement.dataset.eink; let t = null, tique = 0;
  S.on('dirty', () => { clearTimeout(t); t = setTimeout(vai, eink() ? 60000 : 12000); });
  document.addEventListener('visibilitychange', () => { clearTimeout(t); vai(); });
  setInterval(() => { tique++; if (document.visibilityState === 'visible' && (!eink() || tique % 5 === 0)) vai(); }, 2 * 60000);
  setTimeout(vai, 2500);
}
