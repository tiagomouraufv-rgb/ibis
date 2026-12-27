// Sincronização sem o Google: por uma pasta do Syncthing ou pelo Dr Cloud. Um caminho por vez em cada aparelho.
// O mesmo caminho serve ao Dr Cloud (E.meio 'drcloud', drcloud.js): lá os arquivos ficam na área do app, na nuvem do dono.
// O Syncthing não sabe juntar dois arquivos editados ao mesmo tempo. Por isso cada aparelho grava só os seus:
//   pl2-<aparelho>-<0..15>.json.gz   tudo o que este aparelho tem (não só o que ele editou), com as versões anteriores
//   blob-<id>~<tamanho>~<tipo>       imagem, áudio, PDF ou vídeo; não muda depois de criado, então é um só para todos
//   pl-envio-<id>.json               o que o Glaux de outro aparelho mandou para cá
// Se outro aparelho já tem um arquivo igual ao que este gravaria, este não grava, e tira o seu se estiver velho.
import { gzipSync, gunzipSync, strToU8, strFromU8 } from '../vendor/fflate.js';
import { db } from './db.js';
import * as S from './store.js';
import { hash } from './util.js';
import { ponte, isAndroidApp, nativeCall, blobToB64 } from './platform.js';
import { importar } from './inbox.js';
import { tipoDe, GRANDE } from './drive.js';
import { criarAcesso, nomeArq, lerNome, textoErro } from './pastafs.js';
import { criarDrCloud } from './drcloud.js';

const SUB = 'Paperleaf', KV = 'pastaSync', PARTES = 16;
export const P = criarAcesso({ ponte, chamar: nativeCall, b64: blobToB64, ler: (k, d) => db.kv(k, d), gravar: (k, v) => db.setKv(k, v) });
export const DC = criarDrCloud({ app: SUB, android: isAndroidApp, nativo: ponte && ponte.drcloudPega ? novo => nativeCall('drcloudPega', novo) : null, ler: (k, d) => db.kv(k, d), gravar: (k, v) => db.setKv(k, v) });
const via = () => E.meio === 'drcloud' ? DC : P;
export const permissao = async v => { await estado(); return via().permissao(v); };

export const status = { state: 'off', msg: '', last: 0, auto: true, nome: '', marca: true, meio: '' };       // off | idle | busy | login | error
const ouvir = new Set(); export const onStatus = f => ouvir.add(f);
const st = (state, msg = '') => { Object.assign(status, { state, msg }); ouvir.forEach(f => f(status)); };
let E = null;
const estado = async novo => E && !novo ? E : (E = Object.assign({ nome: '', meio: 'syncthing', auto: true, marca: true, visto: {}, meu: {}, last: 0, envios: [] }, await db.kv(KV, {})));
const guardar = () => db.setKv(KV, E);
const contar = () => Object.assign(status, { meio: E.meio, nome: E.nome, last: E.last, auto: E.auto, marca: E.marca });

// meio: 'syncthing' ou 'drcloud'. Trocar não apaga nada do outro caminho
export async function escolher(meio = 'syncthing', diz) {
  const r = await (meio === 'drcloud' ? DC.escolher(diz || (() => {})) : P.escolher()); if (!r || r.msg) return r;
  if (atual) await atual;
  await estado(); Object.assign(E, { meio, nome: r.nome, marca: r.marca, visto: {}, meu: {}, last: 0 }); await guardar(); contar(); st('idle'); return r;
}
export async function parar() { await estado(); if (E.meio !== 'drcloud') await P.esquecer(); Object.assign(E, { nome: '', visto: {}, meu: {} }); await guardar(); contar(); st('off'); }
export async function automatica(v) { await estado(); E.auto = !!v; await guardar(); contar(); }
export const ligada = () => !!E?.nome;

let atual = null;
// tudo: regrava todos os arquivos deste aparelho, mesmo os que outro já deixou lá
export function sincronizar(o = {}) {
  if (atual) return o.tudo ? atual.then(() => sincronizar(o)) : atual;
  return (atual = rodar(o).finally(() => { atual = null; }));
}
async function rodar({ interativo, tudo }) {
  await estado(); if (!E.nome) return { ok: false };
  const n = { recebidos: 0, up: 0, files: 0, faltam: 0 }, fala = m => st('busy', m);
  try {
    // o pedido de permissão tem de vir logo depois do toque
    if (!await via().permissao(!!interativo)) { const msg = E.meio === 'drcloud' ? 'O Dr Cloud não reconhece mais este app. Toque em “Usar o Dr Cloud” para ligar de novo.' : isAndroidApp ? 'O Android perdeu o acesso à pasta. Escolha de novo.' : 'Toque em “Sincronizar pela pasta agora” para o navegador liberar a pasta.'; st('login', msg); return { ok: false, msg }; }
    fala(E.meio === 'drcloud' ? 'Lendo a sua nuvem…' : 'Lendo a pasta…');
    const d = await via().abrir(SUB), L = await d.lista(), outros = new Set();
    // 1. o que os outros aparelhos deixaram
    for (const [nome, f] of L) {
      const m = /^pl2-(\w+)-(\d+)\.json\.gz$/.exec(nome); if (!m || m[1] === S.me.id) continue;
      let v = E.visto[nome];
      if (!v || v.t !== f.t || v.s !== f.s) {
        let t, j; try { t = strFromU8(gunzipSync(new Uint8Array(await (await d.ler(nome)).arrayBuffer()))); j = JSON.parse(t); } catch (e) { continue; }      // o Syncthing ainda está trazendo: fica para a próxima
        n.recebidos += await S.receber(j.recs || [], j.hist || []); v = E.visto[nome] = { t: f.t, s: f.s, h: hash(t) };
      }
      outros.add(m[2] + '|' + v.h);
    }
    for (const x in E.visto) if (!L.has(x)) delete E.visto[x];
    // 2. o que o Glaux de outro aparelho mandou
    const feitos = [];
    for (const nome of L.keys()) if (/^pl-envio-[\w-]+\.json$/.test(nome)) {
      if (!E.envios.includes(nome)) {
        try { if (await importar(JSON.parse(await (await d.ler(nome)).text()))) n.recebidos++; } catch (e) { console.warn(nome, e); continue; }
        E.envios = [...E.envios, nome].slice(-500);
      }
      feitos.push(nome);
    }
    await guardar(); await S.limpar();
    // 3. imagens, áudios, PDFs e vídeos
    const la = new Map(), usados = S.blobsUsados(), daqui = new Set(await db.keys('blobs')), grandes = new Set(S.sups().filter(s => s.size > GRANDE).map(s => s.b)); let baixou = 0;
    for (const [nome, f] of L) { const a = lerNome('blob', nome); if (a && (f.s === undefined || f.s === a.size)) la.set(a.id, { ...a, nome }); }
    for (const id of usados) {
      const a = la.get(id);
      if (daqui.has(id)) { if (!a) { const b = await S.getBlob(id); if (!b) continue; fala('Gravando arquivos… (' + (++n.files) + ')'); await d.gravar(nomeArq('blob', id, b), b); } }
      else if (!a) n.faltam++;
      else if (!grandes.has(id) && await trazer(d, a)) { fala('Trazendo arquivos… (' + (++n.files) + ')'); baixou++; }      // vídeo grande só vem quando você abre
    }
    if (baixou) window.dispatchEvent(new Event('pl-blobs'));
    for (const [id, a] of la) if (!usados.has(id) && !daqui.has(id) && Date.now() - await d.quando(a.nome).catch(() => Date.now()) > 35 * S.DIA) await d.apagar(a.nome);
    // 4. o que há neste aparelho
    const J = Array.from({ length: PARTES }, () => ({ v: 1, recs: [], hist: [] })), parte = id => parseInt(hash(id).slice(0, 6), 36) % PARTES, ordem = (a, b) => a.id < b.id ? -1 : 1;
    for (const r of S.R.values()) J[parte(r.id)].recs.push(r);
    for (const h of S.H.values()) J[parte(h.rec)].hist.push(h);
    for (let i = 0; i < PARTES; i++) {
      const nome = `pl2-${S.me.id}-${i}.json.gz`; J[i].recs.sort(ordem); J[i].hist.sort(ordem);
      const t = JSON.stringify(J[i]), h = hash(t);
      if (!tudo && ((L.has(nome) && E.meu[nome] === h) || (!L.has(nome) && !J[i].recs.length && !J[i].hist.length))) continue;
      if (!tudo && outros.has(i + '|' + h)) { if (L.has(nome)) await d.apagar(nome); delete E.meu[nome]; continue; }
      fala('Gravando as anotações…'); await d.gravar(nome, new Blob([gzipSync(strToU8(t), { mtime: 0 })], { type: 'application/gzip' })); E.meu[nome] = h; n.up++;
    }
    for (const nome of feitos) await d.apagar(nome);
    E.last = Date.now(); await guardar(); contar(); st('idle');
    return { ok: true, ...n, artigos: S.arts().length };
  } catch (e) { console.warn('pasta', e); const msg = textoErro(e); st('error', msg); return { ok: false, msg }; }
}
async function trazer(d, a) {
  let b; try { b = await d.ler(a.nome); } catch (e) { return false; }
  if (b.size !== a.size) return false;      // ainda chegando
  const t = a.type === 'application/octet-stream' ? tipoDe(a.id) : a.type;
  await S.putBlob(new Blob([await b.arrayBuffer()], { type: t }), a.id); return true;
}
// um arquivo suplementar grande, pedido na hora
export async function buscarBlob(id) {
  await estado(); if (!E.nome || !await via().permissao(true)) return null;
  const d = await via().abrir(SUB); for (const n of (await d.lista()).keys()) { const a = lerNome('blob', n); if (a?.id === id && await trazer(d, a)) return S.getBlob(id); }
  return null;
}

let mando = false, tm = 0;       // com mais de uma janela aberta, só uma mexe na pasta
export async function mandar(v) { mando = v; if (v) { await estado(!atual); contar(); if (atual) return; st(E.nome ? 'idle' : 'off'); agendar(2500); } }
export async function iniciar() { await estado(); contar(); st(E.nome ? 'idle' : 'off'); }
export function agendar(ms = 7000) { if (!mando || !E?.nome || !E.auto) return; clearTimeout(tm); tm = setTimeout(() => sincronizar(), ms); }
export function automatico() {
  S.onChange(o => { if (o.local || o.janela) agendar(); });
  setInterval(() => { if (!document.hidden) agendar(0); }, 2 * 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) agendar(600); });
}
