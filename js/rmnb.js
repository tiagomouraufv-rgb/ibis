// Cadernos do Leitor <-> cadernos do reMarkable (formato de página v6, OS 3.x), pela mesma pasta do
// Syncthing das notas (leitor-sync).
//
// Do Leitor para o reMarkable vai uma versão SIMPLES do caderno (o que o reMarkable sabe mostrar):
//   escrita à mão -> traços; figuras -> figuras (como as capturas do reMarkable 3.28+);
//   caixas de texto (Markdown, LaTeX) -> figura no mesmo lugar; texto que veio do reMarkable -> texto digitado.
//   Notas de voz, vídeos, áudios, links e notas adesivas ficam só no Leitor.
// Do reMarkable para o Leitor: o que foi escrito, apagado ou acrescentado lá entra no caderno ORIGINAL,
// sem trocar o resto (cada item enviado leva um código; o que some lá é apagado aqui, o que é novo lá é criado aqui).
// Cadernos começados no reMarkable chegam pela etiqueta: "Leitor" (Biblioteca), "Curso" ou "Pessoal".
// Os que saem daqui levam a etiqueta da parte onde estão.
//
// Edição nos dois lados ao mesmo tempo: o pacote do reMarkable diz qual versão nossa ele tinha ("base");
// o que foi criado aqui depois dela não é tomado por apagado lá. O código de cada item é fixo (nunca reaproveitado).
//
// Arquivos na pasta (um "pacote" de texto por caderno, uma linha por arquivo do reMarkable, em base64):
//   app-nb-<uuid>.json    Leitor -> reMarkable
//   leitor-nb-<uuid>.json reMarkable -> Leitor (gravado pelo script do reMarkable)
import * as S from './store.js';
import { toast, confirmBox } from './util.js';

const PW = 595.28, PH = 841.89;            // página do caderno do Leitor (A4, em pontos)
const RW = 1404;                            // largura da página do reMarkable 2
const RL = 1872;                            // largura dela com o caderno deitado (modo paisagem): 24 quadrados, medido na foto dele
const CEL = 78;                             // lado do quadrado do modelo quadriculado de lá
export const K = RW / PW;                   // ponto do Leitor -> unidade do reMarkable (A4 ocupa a largura da tela)
const HEADER = 'reMarkable .lines file, version=6          ';

// ---------------- utilidades ----------------
export function hash(s) {
  let a = 0x811c9dc5, b = 0x01000193 ^ 0x5bd1e995;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ c, 0x5bd1e995) >>> 0; b ^= b >>> 13;
  }
  return a.toString(36) + b.toString(36);
}
// 32 dígitos hexadecimais estáveis a partir de um texto
function hex32(s) {
  let out = '';
  for (let k = 0; out.length < 32; k++) {
    let a = 0x811c9dc5 ^ k;
    const t = k + ':' + s;
    for (let i = 0; i < t.length; i++) a = Math.imul(a ^ t.charCodeAt(i), 0x01000193) >>> 0;
    out += a.toString(16).padStart(8, '0');
  }
  return out.slice(0, 32);
}
export function uuidFrom(s) {
  const h = hex32(s).split('');
  h[12] = '4'; h[16] = '89ab'[parseInt(h[16], 16) & 3];
  const x = h.join('');
  return x.slice(0, 8) + '-' + x.slice(8, 12) + '-' + x.slice(12, 16) + '-' + x.slice(16, 20) + '-' + x.slice(20, 32);
}
export function u8ToB64(u8) {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
}
export function b64ToU8(b64) {
  const bin = atob(b64); const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u;
}
const utf8enc = s => new TextEncoder().encode(s);
const utf8dec = u => new TextDecoder('utf-8').decode(u);

// ---------------- gravação do .rm (porta do RmWriter do Timarkable, conferido com o rmscene) ----------------
class Buf {
  constructor() { this.u = new Uint8Array(4096); this.n = 0; this.dv = new DataView(new ArrayBuffer(8)); }
  grow(k) { if (this.n + k <= this.u.length) return; let m = this.u.length * 2; while (m < this.n + k) m *= 2; const v = new Uint8Array(m); v.set(this.u.subarray(0, this.n)); this.u = v; }
  u8(v) { this.grow(1); this.u[this.n++] = v & 0xff; }
  u16(v) { this.u8(v); this.u8(v >>> 8); }
  u32(v) { this.u8(v); this.u8(v >>> 8); this.u8(v >>> 16); this.u8(v >>> 24); }
  f32(v) { this.dv.setFloat32(0, v, true); for (let i = 0; i < 4; i++) this.u8(this.dv.getUint8(i)); }
  f64(v) { this.dv.setFloat64(0, v, true); for (let i = 0; i < 8; i++) this.u8(this.dv.getUint8(i)); }
  bytes(b) { this.grow(b.length); this.u.set(b, this.n); this.n += b.length; }
  vu(v) { do { let x = v % 128; v = Math.floor(v / 128); this.u8(v ? x | 0x80 : x); } while (v); }
  out() { return this.u.slice(0, this.n); }
}
const T_ID = 0xF, T_LEN4 = 0xC, T_B8 = 0x8, T_B4 = 0x4, T_B1 = 0x1;
const tag = (b, i, t) => b.vu(i * 16 + t);
function block(out, type, minV, curV, fn) { const b = new Buf(); fn(b); const d = b.out(); out.u32(d.length); out.u8(0); out.u8(minV); out.u8(curV); out.u8(type); out.bytes(d); }
function sub(out, i, fn) { const b = new Buf(); fn(b); const d = b.out(); tag(out, i, T_LEN4); out.u32(d.length); out.bytes(d); }
function id(b, i, p1, p2) { tag(b, i, T_ID); b.u8(p1); b.vu(p2); }
const bool = (b, i, v) => { tag(b, i, T_B1); b.u8(v ? 1 : 0); };
const int4 = (b, i, v) => { tag(b, i, T_B4); b.u32(v >>> 0); };
const float4 = (b, i, v) => { tag(b, i, T_B4); b.f32(v); };
const double8 = (b, i, v) => { tag(b, i, T_B8); b.f64(v); };
function lwwString(b, i, p1, p2, s) { sub(b, i, x => { id(x, 1, p1, p2); sub(x, 2, t => { const bs = utf8enc(s); t.vu(bs.length); t.u8(1); t.bytes(bs); }); }); }
function uuidLE(u) {
  const be = (u.replace(/-/g, '').match(/../g) || []).map(x => parseInt(x, 16));
  return new Uint8Array([be[3], be[2], be[1], be[0], be[5], be[4], be[7], be[6]].concat(be.slice(8)));
}
const hexBytes = h => new Uint8Array((h.match(/../g) || []).slice(0, 16).map(x => parseInt(x, 16)));
const bytesHex = u => Array.from(u, x => x.toString(16).padStart(2, '0')).join('');
const IMG_BASE = 2000000, TEXT_BASE = 1000000;
const ITEM_BASE = 500000;                  // códigos dos itens criados aqui (longe dos que o reMarkable cria)

// etiqueta do reMarkable de cada parte do Glaux
export const ETIQUETA = { biblioteca: 'Leitor', curso: 'Curso', pessoal: 'Pessoal' };
const areaDaEtiqueta = n => { const t = String(n || '').replace(/^#/, '').trim().toLowerCase(); return Object.keys(ETIQUETA).find(a => ETIQUETA[a].toLowerCase() === t) || ''; };

// página: { lines: [{key, tool, color, argb, thick, pts: [[x, y, speed, width, dir, pressure]]}],
//           images: [{key, ref, file, q: [8 números, unidades do reMarkable]}], text: '' }
// key de cada item = o código que ele terá no arquivo ("1:N"); sem num, é preenchido aqui em sequência
export function writePage(pg, author) {
  const out = new Buf();
  out.bytes(utf8enc(HEADER));
  const text = pg.text || '';
  const chars = Array.from(text);
  const nLines = text ? text.split('\n').length : 0;
  block(out, 0x09, 1, 1, b => { b.vu(1); sub(b, 0, s => { s.vu(16); s.bytes(uuidLE(author)); s.u16(1); }); });
  block(out, 0x00, 1, 1, b => { id(b, 1, 1, 1); bool(b, 2, true); bool(b, 3, false); });
  block(out, 0x0A, 0, 1, b => { int4(b, 1, 1); int4(b, 2, 0); int4(b, 3, nLines ? chars.length + 1 : 0); int4(b, 4, nLines); int4(b, 5, 0); });
  block(out, 0x0D, 0, 1, b => {
    sub(b, 1, s => { id(s, 1, 0, 0); id(s, 2, 0, 0); });
    sub(b, 2, s => { id(s, 1, 0, 0); bool(s, 2, true); });
    sub(b, 3, s => { id(s, 1, 0, 0); bool(s, 2, true); });
  });
  const refs = new Map();
  for (const im of pg.images || []) if (!refs.has(im.ref)) refs.set(im.ref, im.file);
  if (refs.size) block(out, 0x0E, 3, 3, b => sub(b, 1, s => {
    s.vu(refs.size);
    let ts = IMG_BASE;
    for (const [ref, file] of refs) {
      const t = ts++;
      sub(s, 0, e => {
        e.bytes(hexBytes(ref));
        lwwString(e, 1, 1, t, file);
        sub(e, 2, l => { id(l, 1, 0, 0); sub(l, 2, v => bool(v, 1, false)); });
      });
    }
  }));
  block(out, 0x01, 1, 1, b => { id(b, 1, 0, 11); id(b, 2, 0, 0); bool(b, 3, true); sub(b, 4, s => id(s, 1, 0, 1)); });
  if (nLines) block(out, 0x07, 1, 1, b => rootText(b, chars, pg.styles || [], pg.textPos, pg.textW));
  block(out, 0x02, 1, 2, b => { id(b, 1, 0, 1); lwwString(b, 2, 0, 0, ''); sub(b, 3, s => { id(s, 1, 0, 0); bool(s, 2, true); }); });
  block(out, 0x02, 1, 2, b => { id(b, 1, 0, 11); lwwString(b, 2, 0, 12, 'Layer 1'); sub(b, 3, s => { id(s, 1, 0, 0); bool(s, 2, true); }); });
  block(out, 0x04, 1, 1, b => { id(b, 1, 0, 1); id(b, 2, 0, 13); id(b, 3, 0, 0); id(b, 4, 0, 0); int4(b, 5, 0); sub(b, 6, s => { s.u8(2); id(s, 2, 0, 11); }); });
  let next = 14, nextTs = IMG_BASE + 10000, prev = -1;
  for (const im of pg.images || []) {
    const itemId = im.num || next++, left = prev, tsRef = nextTs++, tsGeo = nextTs++;
    im.key = '1:' + itemId;
    block(out, 0x0F, 2, 2, b => {
      id(b, 1, 0, 11); id(b, 2, 1, itemId); id(b, 3, left < 0 ? 0 : 1, left < 0 ? 0 : left); id(b, 4, 0, 0); int4(b, 5, 0);
      sub(b, 6, s => {
        s.u8(7);
        sub(s, 1, a => { id(a, 1, 1, tsRef); sub(a, 2, u => u.bytes(hexBytes(im.ref))); });
        id(s, 2, 1, tsGeo);
        sub(s, 3, v => { v.vu(16); const uv = [0, 0, 1, 0, 1, 1, 0, 1]; for (let k = 0; k < 4; k++) { v.f32(im.q[k * 2]); v.f32(im.q[k * 2 + 1]); v.f32(uv[k * 2]); v.f32(uv[k * 2 + 1]); } });
        sub(s, 4, ix => { ix.vu(6); for (const k of [0, 1, 2, 2, 3, 0]) ix.u32(k); });
        id(s, 5, 1, itemId);
      });
    });
    prev = itemId;
  }
  for (const ln of pg.lines || []) {
    const itemId = ln.num || next++, left = prev;
    ln.key = '1:' + itemId;
    block(out, 0x05, 2, 2, b => {
      id(b, 1, 0, 11); id(b, 2, 1, itemId); id(b, 3, left < 0 ? 0 : 1, left < 0 ? 0 : left); id(b, 4, 0, 0); int4(b, 5, 0);
      sub(b, 6, s => {
        s.u8(3);
        int4(s, 1, ln.tool); int4(s, 2, ln.color); double8(s, 3, ln.thick || 2); float4(s, 4, 0);
        sub(s, 5, p => {
          for (const q of ln.pts) {
            p.f32(q[0]); p.f32(q[1]);
            p.u16(Math.max(0, Math.min(65535, Math.round(q[2] || 0))));
            p.u16(Math.max(1, Math.min(65535, Math.round((q[3] || 2) * 4))));
            p.u8(q[4] || 0); p.u8(Math.max(0, Math.min(255, Math.round((q[5] === undefined ? 0.5 : q[5]) * 255))));
          }
        });
        id(s, 6, 0, 1);
        if (ln.argb !== undefined && ln.argb !== null) int4(s, 8, ln.argb);
      });
    });
    prev = itemId;
  }
  return out.out();
}

// texto digitado do reMarkable (um bloco por página, sem formatação)
function rootText(b, chars, styles, pos = [-468, 234], larg = 936) {
  id(b, 1, 0, 0);
  sub(b, 2, s => {
    sub(s, 1, s1 => sub(s1, 1, s2 => {
      s2.vu(1);
      sub(s2, 0, o => {
        id(o, 2, 1, TEXT_BASE); id(o, 3, 0, 0); id(o, 4, 0, 0); int4(o, 5, 0);
        const bs = utf8enc(chars.join(''));
        sub(o, 6, st => { st.vu(bs.length); st.u8(1); st.bytes(bs); });
      });
    }));
    const nls = []; chars.forEach((c, i) => { if (c === '\n') nls.push(i); });
    sub(s, 2, s1 => sub(s1, 1, s2 => {
      s2.vu(nls.length + 1);
      for (let i = 0; i <= nls.length; i++) {
        if (i === 0) { s2.u8(0); s2.vu(0); } else { s2.u8(1); s2.vu(TEXT_BASE + nls[i - 1]); }
        id(s2, 1, 1, 1);
        sub(s2, 2, f => { f.u8(17); f.u8(styles[i] || 1); });
      }
    }));
  });
  sub(b, 3, s => { s.f64(pos[0]); s.f64(pos[1]); });
  float4(b, 4, larg);
}

// ---------------- leitura do .rm (traços, figuras, texto) ----------------
class Rd {
  constructor(u8, i = 0, end = u8.length) { this.u = u8; this.i = i; this.end = end; this.dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength); }
  u8() { return this.u[this.i++]; }
  vu() { let r = 0, sh = 0; for (;;) { const c = this.u[this.i++]; r += (c & 0x7f) * Math.pow(2, sh); sh += 7; if (c < 0x80 || this.i >= this.end) return r; } }
  u32() { const v = this.dv.getUint32(this.i, true); this.i += 4; return v; }
  fields() {
    const out = [];
    while (this.i < this.end) {
      const t = this.vu(), idx = Math.floor(t / 16), typ = t & 15;
      let v;
      if (typ === 1) v = this.u8();
      else if (typ === 4) { v = { i: this.dv.getInt32(this.i, true), f: this.dv.getFloat32(this.i, true) }; this.i += 4; }
      else if (typ === 8) { v = this.dv.getFloat64(this.i, true); this.i += 8; }
      else if (typ === 0xC) { const n = this.u32(); v = { s: this.i, e: this.i + n }; this.i += n; }
      else if (typ === 0xF) { const a = this.u8(); v = a + ':' + this.vu(); }
      else throw new Error('campo desconhecido ' + typ);
      out.push({ idx, typ, v });
    }
    return out;
  }
}
const ANCORAS = ['0:281474976710654', '0:281474976710655'];
const ALTURA = { 1: 71, 2: 150, 3: 70, 4: 35, 5: 35, 6: 35, 7: 35 };     // altura da linha de cada estilo de parágrafo
const ANC_ANTIGA = 100;                    // o que a versão 2.5.2 e as de antes usavam para as duas, sempre
const get = (fs, idx, typ) => { const f = fs.find(x => x.idx === idx && (typ === undefined || x.typ === typ)); return f ? f.v : undefined; };

// ancoras: alturas já medidas nesta página para as âncoras especiais (só valem com o texto vazio)
export function readPage(u8, ancoras) {
  const out = { lines: [], images: [], text: '' };
  let head = ''; for (let i = 0; i < 33 && i < u8.length; i++) head += String.fromCharCode(u8[i]);
  if (!head.startsWith('reMarkable .lines file, version=6')) throw new Error('não é um arquivo .rm versão 6');
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const files = new Map();
  const textItems = [];
  const hidden = new Set();       // camadas escondidas no reMarkable (nó -> visível?)
  const groupOf = new Map();      // item de grupo (camada) -> nó
  const anchors = new Map();      // nó preso a um caractere do texto -> { id do caractere, x }
  const treeParent = new Map();
  let textPos = [-468, 234], temTexto = false;
  const styles = new Map();       // estilo do parágrafo (chave: caractere que abre o parágrafo)
  let p = 43;
  while (p + 8 <= u8.length) {
    const len = dv.getUint32(p, true), ver = u8[p + 6], type = u8[p + 7];
    const s = p + 8, e = Math.min(u8.length, s + len);
    p = s + len;
    try {
      if (type === 0x02) {                                 // nó: visível? preso ao texto (âncora)?
        const fs = new Rd(u8, s, e).fields();
        const node = get(fs, 1, 0xF), vis = get(fs, 3, 0xC);
        if (node && vis) { const vf = new Rd(u8, vis.s, vis.e).fields(); if (get(vf, 2, 1) === 0) hidden.add(node); }
        const an = get(fs, 7, 0xC), ax = get(fs, 10, 0xC);
        if (node && an) {
          const af = new Rd(u8, an.s, an.e).fields();
          const xf = ax ? new Rd(u8, ax.s, ax.e).fields() : [];
          anchors.set(node, { id: get(af, 2, 0xF), x: ((get(xf, 2, 4) || { f: 0 }).f) || 0 });
        }
      } else if (type === 0x01) {                          // árvore: nó -> nó de cima
        const fs = new Rd(u8, s, e).fields();
        const node = get(fs, 1, 0xF), par = get(fs, 4, 0xC);
        if (node && par) treeParent.set(node, get(new Rd(u8, par.s, par.e).fields(), 1, 0xF));
      } else if (type === 0x04) {
        const fs = new Rd(u8, s, e).fields();
        const val = get(fs, 6, 0xC);
        if (val) { const vf = new Rd(u8, val.s + 1, val.e).fields(); groupOf.set(get(fs, 2, 0xF), get(vf, 2, 0xF)); }
      } else if (type === 0x05) {
        const fs = new Rd(u8, s, e).fields();
        const item = get(fs, 2, 0xF), parent = get(fs, 1, 0xF), val = get(fs, 6, 0xC);
        if (!val || u8[val.s] !== 3) continue;
        const vf = new Rd(u8, val.s + 1, val.e).fields();
        const tool = (get(vf, 1, 4) || {}).i, color = (get(vf, 2, 4) || {}).i, thick = get(vf, 3, 8);
        const argbF = get(vf, 8, 4), pts = get(vf, 5, 0xC);
        const list = [];
        if (pts) {
          const size = ver >= 2 ? 14 : 24;
          for (let q = pts.s; q + size <= pts.e; q += size) {
            if (size === 14) list.push([dv.getFloat32(q, true), dv.getFloat32(q + 4, true), dv.getUint16(q + 10, true) / 4, u8[q + 13] / 255]);
            else list.push([dv.getFloat32(q, true), dv.getFloat32(q + 4, true), dv.getFloat32(q + 16, true), dv.getFloat32(q + 20, true)]);
          }
        }
        if (list.length) out.lines.push({ key: item, parent, tool, color, argb: argbF ? argbF.i >>> 0 : null, thick, pts: list });
      } else if (type === 0x0E) {                          // registro das figuras: id -> PNG
        const fs = new Rd(u8, s, e).fields();
        const top = get(fs, 1, 0xC);
        if (!top) continue;
        const r = new Rd(u8, top.s, top.e);
        const n = r.vu();
        for (let k = 0; k < n && r.i < top.e; k++) {
          r.vu(); const ln = r.u32(); const es = r.i, ee = r.i + ln; r.i = ee;
          const ref = bytesHex(u8.subarray(es, es + 16));
          const ef = new Rd(u8, es + 16, ee).fields();
          const lww = get(ef, 1, 0xC);
          if (!lww) continue;
          const lf = new Rd(u8, lww.s, lww.e).fields();
          const st = get(lf, 2, 0xC);
          if (!st) continue;
          const sr = new Rd(u8, st.s, st.e); const bl = sr.vu(); sr.u8();
          files.set(ref, utf8dec(u8.subarray(sr.i, Math.min(sr.i + bl, st.e))));
        }
      } else if (type === 0x0F) {                          // figura
        const fs = new Rd(u8, s, e).fields();
        const item = get(fs, 2, 0xF), parent = get(fs, 1, 0xF), val = get(fs, 6, 0xC);
        if (!val || u8[val.s] !== 7) continue;
        const vf = new Rd(u8, val.s + 1, val.e).fields();
        const r1 = get(vf, 1, 0xC), geo = get(vf, 3, 0xC);
        if (!r1 || !geo) continue;
        const rf = new Rd(u8, r1.s, r1.e).fields();
        const rr = get(rf, 2, 0xC);
        if (!rr) continue;
        const ref = bytesHex(u8.subarray(rr.s, rr.s + 16));
        const g = new Rd(u8, geo.s, geo.e); const n = g.vu();
        if (n < 16) continue;
        const v = []; for (let k = 0; k < n; k++) { v.push(dv.getFloat32(g.i, true)); g.i += 4; }
        const q = new Array(8).fill(0);
        for (let k = 0; k < 4; k++) {
          const tu = v[k * 4 + 2], tv = v[k * 4 + 3];
          const c = tv < 0.5 ? (tu < 0.5 ? 0 : 1) : (tu < 0.5 ? 3 : 2);
          q[c * 2] = v[k * 4]; q[c * 2 + 1] = v[k * 4 + 1];
        }
        out.images.push({ key: item, parent, ref, q });
      } else if (type === 0x07) {                          // texto digitado
        const fs = new Rd(u8, s, e).fields();
        const t = get(fs, 2, 0xC);
        if (!t) continue;
        temTexto = true;
        const f2 = new Rd(u8, t.s, t.e).fields();
        const pos = get(fs, 3, 0xC);
        if (pos && pos.e - pos.s >= 16) textPos = [dv.getFloat64(pos.s, true), dv.getFloat64(pos.s + 8, true)];
        const lt = get(fs, 4, 4); if (lt && lt.f > 0) out.textW = lt.f;
        const sb = get(f2, 2, 0xC);
        if (sb) {
          try {
            const sf = new Rd(u8, sb.s, sb.e).fields();
            const s1 = get(sf, 1, 0xC);
            if (s1) {
              const r = new Rd(u8, s1.s, s1.e);
              const n = r.vu();
              for (let k = 0; k < n && r.i < s1.e; k++) {
                const key = r.u8() + ':' + r.vu();
                const t1 = r.vu(); if ((t1 & 15) === 0xF) { r.u8(); r.vu(); }
                const t2 = r.vu(); const ln = r.u32(); const vs = r.i; r.i = vs + ln;
                if ((t2 & 15) === 0xC && ln >= 2) styles.set(key, u8[vs + 1]);
              }
            }
          } catch (x) { }
        }
        const a = get(f2, 1, 0xC); if (!a) continue;
        const f3 = new Rd(u8, a.s, a.e).fields();
        const b = get(f3, 1, 0xC); if (!b) continue;
        const r = new Rd(u8, b.s, b.e);
        const n = r.vu();
        for (let k = 0; k < n && r.i < b.e; k++) {
          r.vu(); const ln = r.u32(); const is = r.i, ie = r.i + ln; r.i = ie;
          const itf = new Rd(u8, is, ie).fields();
          const st = get(itf, 2, 0xF), left = get(itf, 3, 0xF), del = (get(itf, 5, 4) || { i: 0 }).i, v = get(itf, 6, 0xC);
          if (!st) continue;
          let chars = [], len = del;
          if (v) {
            const vr = new Rd(u8, v.s, v.e); const bl = vr.vu(); vr.u8();
            const str = utf8dec(u8.subarray(vr.i, Math.min(vr.i + bl, v.e)));
            chars = Array.from(str);
            len = Math.max(1, chars.length);             // item de formatação ocupa 1 posição
          }
          const [pa, pc] = st.split(':').map(Number);
          textItems.push({ a: pa, c: pc, left: left || '0:0', len, chars: v ? chars : null });
        }
      }
    } catch (x) { /* bloco que não entendemos: pula */ }
  }
  // texto: parágrafos e a altura de cada um (como o rmc: 71 por linha normal, 150 título...)
  const chars = orderText(textItems);
  out.text = chars.map(c => c.ch).join('');
  out.textPos = textPos;
  const LH = ALTURA;
  const anchorY = new Map();
  out.paras = [];
  let ypos = textPos[1] - 88, startKey = '0:0', cur = [];
  const flush = () => {
    const st = styles.get(startKey) || 1;
    anchorY.set(startKey, ypos);
    for (const c of cur) anchorY.set(c.id, ypos);
    out.paras.push({ text: cur.map(c => c.ch).join(''), style: st, y: ypos });
    ypos += LH[st] || 70;
  };
  for (const c of chars) {
    if (c.ch === '\n') { flush(); startKey = c.id; cur = []; anchorY.set(c.id, ypos); }
    else cur.push(c);
  }
  if (chars.length) flush();
  // Âncoras especiais. Quando a página ganha um bloco de texto, mesmo vazio, o reMarkable prende a escrita nelas:
  // a …654 (o que está acima do texto) fica no fim do primeiro parágrafo e a …655 (abaixo) no fim do último.
  // Conferido num caderno real, com o texto vazio em estilo de título: 234 - 88 + 150 = 296 para as duas.
  // Sem bloco de texto, vale o 100 do rmc.
  for (const id of ANCORAS) anchorY.set(id, ANC_ANTIGA);
  if (temTexto) {
    const alt = st => LH[st] || 70, vazio = textPos[1] - 88 + alt(styles.get('0:0') || 1);
    anchorY.set(ANCORAS[0], out.paras.length ? out.paras[0].y + alt(out.paras[0].style) : vazio);
    anchorY.set(ANCORAS[1], out.paras.length ? ypos : vazio);
  }
  if (!chars.length && ancoras) for (const id of ANCORAS) if (ancoras[id] !== undefined) anchorY.set(id, ancoras[id]);
  out.ancoras = Object.fromEntries(ANCORAS.map(id => [id, anchorY.get(id)]));
  out.semTexto = !chars.length;
  // camada de cada item e o deslocamento dos grupos presos ao texto
  const nodeOf = par => groupOf.has(par) ? groupOf.get(par) : par;
  const info = par => {
    let n = nodeOf(par), dx = 0, dy = 0, hid = false, guard = 0, anc = null;
    while (n && guard++ < 30) {
      if (hidden.has(n)) hid = true;
      const an = anchors.get(n);
      if (an) { dx += an.x; dy += anchorY.has(an.id) ? anchorY.get(an.id) : 0; if (ANCORAS.includes(an.id)) anc = an.id; }
      const up = treeParent.get(n);
      if (!up || up === '0:1' || up === n) break;
      n = up;
    }
    return { dx, dy, hid, anc };
  };
  out.lines = out.lines.filter(l => {
    const f = info(l.parent);
    if (f.hid) return false;
    l.anc = f.anc;
    if (f.dx || f.dy) for (const p of l.pts) { p[0] += f.dx; p[1] += f.dy; }
    return true;
  });
  out.images = out.images.filter(im => {
    const f = info(im.parent);
    if (f.hid) return false;
    im.anc = f.anc;
    if (f.dx || f.dy) for (let k = 0; k < 8; k += 2) { im.q[k] += f.dx; im.q[k + 1] += f.dy; }
    im.file = files.get(im.ref) || '';
    return !!im.file;
  });
  return out;
}

// ordem do texto (lista CRDT: cada trecho fica à direita do caractere "left"; irmãos: o mais novo primeiro)
function orderText(items) {
  if (!items.length) return [];
  const kids = new Map();
  for (const it of items) { if (!kids.has(it.left)) kids.set(it.left, []); kids.get(it.left).push(it); }
  for (const l of kids.values()) l.sort((x, y) => (y.c - x.c) || (y.a - x.a));
  const out = [];
  const st = [{ list: kids.get('0:0') || [], i: 0 }];
  let guard = 0;
  while (st.length && guard++ < 2000000) {
    const f = st[st.length - 1];
    if (f.list) {
      if (f.i >= f.list.length) { st.pop(); continue; }
      st.push({ it: f.list[f.i++], k: 0 });
    } else {
      const it = f.it;
      if (f.k >= it.len) { st.pop(); continue; }
      const k = f.k++;
      const key = it.a + ':' + (it.c + k);
      if (it.chars && k < it.chars.length) out.push({ ch: it.chars[k], id: key });
      const ch = kids.get(key);
      if (ch) st.push({ list: ch, i: 0 });
    }
  }
  return out;
}

// ---------------- cores e canetas ----------------
const RM_PAL = [[0, '#16191D'], [1, '#7F7F7F'], [6, '#3B6FD8'], [7, '#D33B3B'], [10, '#5BB85B'], [12, '#C04FC0'], [13, '#F2D33B']];
function rgbOf(hex) { const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '')); const v = m ? parseInt(m[1], 16) : 0x16191D; return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; }
function nearestRm(hex) {
  const [r, g, b] = rgbOf(hex);
  let best = 0, bd = 1e9;
  for (const [c, h] of RM_PAL) { const [r2, g2, b2] = rgbOf(h); const d = (r - r2) ** 2 + (g - g2) ** 2 + (b - b2) ** 2; if (d < bd) { bd = d; best = c; } }
  return best;
}
const PALETTE = { 0: '#16191D', 1: '#7F7F7F', 2: '#FFFFFF', 3: '#FBE84B', 4: '#8BD17C', 5: '#F48FB1', 6: '#3B6FD8', 7: '#D33B3B', 8: '#9E9E9E', 10: '#5BB85B', 11: '#4FC3D9', 12: '#C04FC0', 13: '#F2D33B' };
const HL_PALETTE = { 3: '#FBE84B', 4: '#A6E3A1', 5: '#F7A8C8', 8: '#C8C8C8', 9: '#FBE84B' };
const MARKERS = new Set([5, 18]);
function rmToHex(color, argb, hl) {
  if (argb !== null && argb !== undefined && (argb >>> 24) > 0) return '#' + (argb & 0xffffff).toString(16).padStart(6, '0').toUpperCase();
  return (hl ? HL_PALETTE[color] : PALETTE[color]) || (hl ? '#FBE84B' : '#16191D');
}

// ---------------- Leitor -> reMarkable ----------------
const EXPORTABLE = a => (a.kind === 'ink' && Array.isArray(a.pts) && a.pts.length) || (a.kind === 'img' && a.fileId) || (a.kind === 'tbox' && (a.md || '').trim());

function inkToLine(a, ox = -RW / 2) {
  const hl = a.tool === 'marker';
  const pts = [];
  const src = a.pts;
  for (let i = 0; i < src.length; i++) {
    const q = src[i], pr = q[2] > 0 ? q[2] : 0.5;
    const w = hl ? a.width : a.width * (0.55 + 0.9 * pr);
    let dx = 0, dy = 0;
    if (i > 0) { dx = q[0] - src[i - 1][0]; dy = q[1] - src[i - 1][1]; } else if (src.length > 1) { dx = src[1][0] - q[0]; dy = src[1][1] - q[1]; }
    const dir = Math.round(((Math.atan2(dy, dx) + 2 * Math.PI) % (2 * Math.PI)) * 255 / (2 * Math.PI)) & 255;
    pts.push([q[0] * K + ox, q[1] * K, Math.hypot(dx, dy) * K * 4, Math.max(0.5, w * K), dir, pr]);
  }
  if (hl) {
    const [r, g, b] = rgbOf(a.color);
    return { ann: a.id, tool: 18, color: 9, argb: (b | (g << 8) | (r << 16) | (0xFF << 24)) >>> 0, thick: 2, pts };
  }
  return { ann: a.id, tool: 17, color: nearestRm(a.color), thick: 2, pts };
}

// forma preenchida (vinda do reMarkable ou das formas do app): o contorno vira traço
function fillToLines(a, ox = -RW / 2) {
  return (a.fill || []).filter(pl => pl.length > 1).map(pl => ({ ann: a.id, tool: 17, color: nearestRm(a.color), thick: 2,
    pts: pl.concat([pl[0]]).map(q => [q[0] * K + ox, q[1] * K, 0, 2, 0, 0.5]) }));
}

async function pngOf(blob) {
  if (blob.type === 'image/png') return new Uint8Array(await blob.arrayBuffer());
  const u = URL.createObjectURL(blob);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('imagem')); i.src = u; });
    const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
    c.getContext('2d').drawImage(img, 0, 0);
    const b = await new Promise(r => c.toBlob(r, 'image/png'));
    return new Uint8Array(await b.arrayBuffer());
  } finally { URL.revokeObjectURL(u); }
}

// cantos (Leitor) de um retângulo girado
function corners(x, y, w, h, rot) {
  const cx = x + w / 2, cy = y + h / 2, t = (rot || 0) * Math.PI / 180, c = Math.cos(t), s = Math.sin(t);
  return [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].flatMap(([px, py]) => [cx + px * c - py * s, cy + px * s + py * c]);
}
const toRmQ = (q, ox = -RW / 2) => q.map((v, i) => i % 2 === 0 ? v * K + ox : v * K);

const NB_TPL = { blank: 'Blank', lined: 'P Lines medium', grid: 'P Grid medium', dots: 'P Dots S', cornell: 'P Cornell' };
const RM_TPL = t => { t = String(t || '').toLowerCase(); return t.includes('cornell') ? 'cornell' : t.includes('dot') ? 'dots' : t.includes('grid') ? 'grid' : t.includes('line') || t.includes('margin') ? 'lined' : 'blank'; };

function q(s) { return JSON.stringify(String(s)); }
function pageIdx(i) { let c = ''; for (let k = 0; k < 3; k++) { c = String.fromCharCode(97 + i % 26) + c; i = Math.floor(i / 26); } return 'b' + c; }

// monta o pacote de um caderno do Leitor; devolve { text, items, pages }
export async function buildPack(doc, anns, modified) {
  const NB = await import('./notebook.js');
  const link = doc.rmNb;
  const rmId = link.rmId, author = uuidFrom(doc.id + '/autor');
  const pagesMap = Object.assign({}, link.pages || {});
  const files = [];
  const items = {}, marcas = {}, fresh = Object.assign({}, link.fresh || {}), nextNum = Object.assign({}, link.next || {});
  const pageEntries = [];
  const num = NB.numbering ? NB.numbering(doc, anns) : null;
  let order = 0;
  for (const p of doc.pages || []) {
    if (p.tpl === 'cover') continue;
    const rp = pagesMap[p.id] || (pagesMap[p.id] = uuidFrom(doc.id + '/pagina/' + p.id));
    const ox = oxDe(link, p, rp);
    const mine = anns.filter(a => a.pageKey === 'n' + p.id && EXPORTABLE(a));
    const pg = { lines: [], images: [], text: '' };
    const texts = [];
    for (const a of mine) {
      if (a.kind === 'ink') { if (a.fill) pg.lines.push(...fillToLines(a, ox)); else pg.lines.push(inkToLine(a, ox)); }
      else if (a.kind === 'tbox' && a.rmText) texts.push(a);
      else if (a.kind === 'img' || a.kind === 'tbox') {
        let png, w = a.w, hh = a.h;
        try {
          if (a.kind === 'img') png = await pngOf(await S.audioBlob(a.fileId));
          else { const r = await NB.rasterBox(NB.renderBoxHtml(a, num), a.w, 3); png = r.png; hh = r.h; }
        } catch (e) { png = null; }
        if (!png) {
          // a figura ainda não chegou a este aparelho: mandar sem ela a apagaria do reMarkable
          if (a.kind === 'img' && Object.values((link.items && link.items[rp]) || {}).includes(a.id)) throw new Error('uma figura do caderno ainda não chegou a este aparelho. Sincronize pelo Drive e tente de novo.');
          continue;
        }
        const ref = hex32(a.id + '/' + (a.updated || 0) + '/' + rmId);
        const file = uuidFrom(ref) + '.png';
        files.push([rmId + '/' + rp + '/' + file, png]);
        pg.images.push({ ann: a.id, ref, file, q: toRmQ(corners(a.x, a.y, w, hh, a.rot), ox) });
      }
    }
    if (texts.length) {
      Object.assign(pg, blocoDeTexto(texts, (link.textos || {})[rp], ox));
    }
    // código fixo: o item que já tem um continua com ele; os novos ganham o próximo número livre
    const antes = (link.items && link.items[rp]) || {}, livres = {};
    let n = nextNum[rp] || ITEM_BASE;
    for (const [key, ann] of Object.entries(antes)) {
      if (!/^1:\d+$/.test(key)) continue;
      const v = +key.slice(2); (livres[ann] = livres[ann] || []).push(v);
      if (v >= ITEM_BASE && v < TEXT_BASE) n = Math.max(n, v + 1);
    }
    const conhecidos = new Set(Object.values(antes));
    for (const it of pg.images.concat(pg.lines)) {
      const l = livres[it.ann];
      it.num = l && l.length ? l.shift() : n++;
      if (!conhecidos.has(it.ann)) fresh[it.ann] = modified;
    }
    nextNum[rp] = n;
    if (!link.items || !link.items[rp]) fresh['p:' + rp] = modified;
    const bytes = writePage(pg, author);
    files.push([rmId + '/' + rp + '.rm', bytes]);
    // códigos antigos continuam valendo até o reMarkable receber esta versão
    const m = {};
    for (const [key, ann] of Object.entries(antes)) if (!key.startsWith('texto')) m[key] = ann;
    for (const it of pg.lines.concat(pg.images)) if (it.key) m[it.key] = it.ann;
    texts.forEach((a, i) => { m['texto:' + i] = a.id; });
    const lido = readPage(bytes);
    m['texto#'] = textSig(lido);
    const mk = marcas[rp] = Object.assign({}, (link.marcas || {})[rp]);
    for (const it of lido.lines.concat(lido.images)) mk[it.key] = guardaMarca(mk[it.key], marca(it));
    for (const k of Object.keys(mk)) if (!m[k]) delete mk[k];
    m['textos#'] = lembra(antes['textos#'], antes['texto#'], m['texto#']);
    items[rp] = m;
    pageEntries.push({ id: rp, idx: pageIdx(order++), tpl: NB_TPL[p.tpl] || 'Blank' });
  }
  // páginas apagadas aqui: guarda os códigos, para não voltarem com um pacote antigo do reMarkable
  for (const [rp, m] of Object.entries(link.items || {})) if (!items[rp]) { items[rp] = m; if (link.marcas && link.marcas[rp]) marcas[rp] = link.marcas[rp]; }
  if (!pageEntries.length) {         // caderno só com capa: uma página em branco
    const rp = uuidFrom(doc.id + '/pagina/vazia');
    files.push([rmId + '/' + rp + '.rm', writePage({}, author)]);
    pageEntries.push({ id: rp, idx: pageIdx(0), tpl: 'Blank' });
  }
  // etiquetas: a da parte onde o caderno está e as outras que ele já tinha no reMarkable
  const area = S.areaOf(doc), tagAt = link.tagArea === area && link.tagAt ? link.tagAt : modified;
  const tags = (link.tags || []).concat([{ name: ETIQUETA[area], timestamp: tagAt }]);
  const pageTags = (link.pageTags || []).filter(t => pageEntries.some(e => e.id === t.pageId));
  let content = '{\n    "cPages": {\n        "lastOpened": { "timestamp": "1:1", "value": ' + q(pageEntries[0].id) + ' },\n'
    + '        "original": { "timestamp": "0:0", "value": -1 },\n        "pages": [\n'
    + pageEntries.map(e => '            {\n                "id": ' + q(e.id) + ',\n                "idx": { "timestamp": "1:2", "value": ' + q(e.idx) + ' },\n                "template": { "timestamp": "1:1", "value": ' + q(e.tpl) + ' }\n            }').join(',\n')
    + '\n        ],\n        "uuids": [ { "first": ' + q(author) + ', "second": 1 } ]\n    },\n'
    + '    "coverPageNumber": 0,\n    "customZoomCenterX": 0,\n    "customZoomCenterY": 936,\n    "customZoomOrientation": "portrait",\n'
    + '    "customZoomPageHeight": 1872,\n    "customZoomPageWidth": 1404,\n    "customZoomScale": 1,\n    "documentMetadata": {},\n    "extraMetadata": {},\n'
    + '    "fileType": "notebook",\n    "fontName": "",\n    "formatVersion": 2,\n    "lineHeight": -1,\n    "orientation": "portrait",\n'
    + '    "pageCount": ' + pageEntries.length + ',\n    "pageTags": ' + JSON.stringify(pageTags) + ',\n    "sizeInBytes": "0",\n    "tags": ' + JSON.stringify(tags) + ',\n    "textAlignment": "justify",\n    "textScale": 1,\n    "zoomMode": "bestFit"\n}\n';
  if (link.vista) content = JSON.stringify(Object.assign(JSON.parse(content), link.vista), null, 4) + '\n';
  const meta = '{\n    "createdTime": ' + q(String(doc.added || modified)) + ',\n    "lastModified": ' + q(String(modified)) + ',\n    "lastOpened": ' + q(String(modified)) + ',\n'
    + '    "lastOpenedPage": 0,\n    "parent": "",\n    "pinned": false,\n    "type": "DocumentType",\n    "visibleName": ' + q(doc.name || 'Caderno') + '\n}\n';
  files.unshift([rmId + '.metadata', utf8enc(meta)]);
  files.unshift([rmId + '.content', utf8enc(content)]);
  const lines = files.map(([path, u8], i) => (i ? ',' : '') + '[' + q(path) + ',"' + u8ToB64(u8) + '"]');
  const text = '{"app":"leitor-pesquisa","kind":"rm-notebook","v":1,"id":' + q(rmId) + ',"modified":' + modified + ',"name":' + q(doc.name || 'Caderno') + ',"origem":"leitor","recv":' + (link.recv || 0) + ',"files":[\n'
    + lines.join('\n') + '\n]}\n';
  return { text, items, marcas, pages: pagesMap, fresh, next: nextNum, tagArea: area, tagAt };
}

// As caixas do texto digitado no reMarkable, de volta a um bloco só. orig: o bloco como veio de lá. Se nada mudou aqui,
// ele volta igual, com as linhas em branco que o põem na altura certa. Se mudou, a altura de cada caixa é refeita.
function blocoDeTexto(caixas, orig, ox) {
  caixas = caixas.slice().sort((x, y) => x.y - y.y);
  const cheias = orig ? orig.paras.filter(p => p[0].trim()) : [];
  const igual = (a, p) => a.md === a.rmMd && a.rmPlain === p[0] && Math.abs(a.y * K - Math.max(0, p[2] - 10)) < 2 && Math.abs(a.x * K + ox - orig.pos[0]) < 2;
  if (orig && cheias.length === caixas.length && caixas.every((a, i) => igual(a, cheias[i])))
    return { text: orig.paras.map(p => p[0]).join('\n'), styles: orig.paras.map(p => p[1]), textPos: orig.pos, textW: orig.w || 936 };
  const linhas = [], styles = [], topo = caixas[0].y * K + 10;
  let y = topo;
  for (const a of caixas) {
    const mesmo = a.md === a.rmMd && a.rmPlain !== undefined, ate = a.y * K + 10;
    for (let n = Math.round((ate - y) / ALTURA[1]); n > 0; n--) { linhas.push(''); styles.push(1); y += ALTURA[1]; }
    for (const l of (mesmo ? a.rmPlain : plainOf(a.md)).split('\n')) { const st = a.rmStyle && (mesmo || a.rmStyle === 2) ? a.rmStyle : 1; linhas.push(l); styles.push(st); y += ALTURA[st] || 70; }
  }
  return { text: linhas.join('\n'), styles, textPos: [caixas[0].x * K + ox, topo + 88], textW: Math.max(100, caixas[0].w * K) };
}

// assinatura do texto digitado de uma página, e as últimas que já conhecemos
const textSig = parsed => hash(JSON.stringify((parsed.paras || []).filter(pa => pa.text.trim()).map(pa => [pa.text, pa.style, Math.round(pa.y)])));
const lembra = (lista, ...sigs) => [...new Set(String(lista || '').split(',').concat(sigs).filter(Boolean))].slice(-12).join(',');

// Markdown simples de volta a texto puro (texto digitado no Leitor numa caixa que veio do reMarkable)
function plainOf(md) {
  return String(md || '').replace(/^#{1,6}\s+/gm, '').replace(/^\s*[-*]\s+\[[ xX]\]\s+/gm, '').replace(/^\s*[-*]\s+/gm, '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/\*(.+?)\*/g, '$1');
}
const MD_OF = { 2: t => '## ' + t, 3: t => '**' + t + '**', 4: t => '- ' + t, 5: t => '  - ' + t, 6: t => '- [ ] ' + t, 7: t => '- [x] ' + t };

// ---------------- reMarkable -> Leitor ----------------
export function parsePack(text) {
  let o; try { o = JSON.parse(text); } catch (e) { return null; }
  if (!o || o.kind !== 'rm-notebook' || !o.id || !Array.isArray(o.files)) return null;
  o.map = new Map(o.files.map(([p, b]) => [p, b]));
  return o;
}

const VISTA = ['orientation', 'zoomMode', 'customZoomCenterX', 'customZoomCenterY', 'customZoomOrientation', 'customZoomPageHeight', 'customZoomPageWidth', 'customZoomScale'];
function pageOrder(o) {
  const c = o.map.get(o.id + '.content');
  let content = {};
  try { content = JSON.parse(utf8dec(b64ToU8(c))); } catch (e) { }
  const out = [];
  const cp = content.cPages;
  if (cp && Array.isArray(cp.pages)) {
    for (const p of cp.pages) {
      if (p.deleted && p.deleted.value) continue;
      out.push({ id: p.id, idx: (p.idx && p.idx.value) || '', tpl: (p.template && p.template.value) || 'Blank' });
    }
    out.sort((a, b) => a.idx < b.idx ? -1 : a.idx > b.idx ? 1 : 0);
  } else if (Array.isArray(content.pages)) content.pages.forEach(id => out.push({ id, idx: '', tpl: 'Blank' }));
  let name = '';
  try { name = JSON.parse(utf8dec(b64ToU8(o.map.get(o.id + '.metadata')))).visibleName || ''; } catch (e) { }
  const lista = v => Array.isArray(v) ? v.filter(t => t && t.name) : [];
  // caderno deitado: guarda como ele estava lá, para voltar igual
  let vista = null;
  if (content.orientation === 'landscape') { vista = {}; for (const k of VISTA) if (content[k] !== undefined) vista[k] = content[k]; }
  return { pages: out, name, tags: lista(content.tags), pageTags: lista(content.pageTags), vista };
}

// x do reMarkable onde a página do Glaux começa. Fica na página (rox), junto da largura; link.ox é das versões antigas
const oxDe = (link, page, rp) => page.rox !== undefined ? page.rox : link.ox && link.ox[rp] !== undefined ? link.ox[rp] : -RW / 2;

// anotação deslocada para a direita (uma cópia)
function deslocada(a, dx) {
  const c = JSON.parse(JSON.stringify(a));
  const r = v => Math.round(v * 100) / 100;
  if (c.pts) c.pts.forEach(p => { p[0] = r(p[0] + dx); });
  if (c.fill) c.fill.forEach(pl => pl.forEach(p => { p[0] = r(p[0] + dx); }));
  if (c.rects) c.rects.forEach(q => { q[0] += dx; });
  if (typeof c.x === 'number') c.x += dx;
  return c;
}

// começo e fim de uma anotação, na horizontal (null: não tem largura própria)
function extensao(a) {
  if (a.kind === 'ink') { let x0 = Infinity, x1 = -Infinity; for (const p of a.pts) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); } return [x0, x1]; }
  if (a.kind === 'img') { const c = corners(a.x, a.y, a.w, a.h, a.rot), xs = [c[0], c[2], c[4], c[6]]; return [Math.min(...xs), Math.max(...xs)]; }
  if (a.kind === 'tbox') return [a.x, a.x + a.w];
  return null;
}

// grava a página com o começo e a largura novos; passo: página -> { dx, w, rox, por: Map(anotação -> dx só dela) }
async function desloca(doc, passo, anns) {
  if (!passo.size) return false;
  const de = a => { const t = passo.get(a.pageKey); return t ? (t.por && t.por.has(a.id) ? t.por.get(a.id) : t.dx) : 0; };
  const link = doc.rmNb; link.ox = link.ox || {};
  for (const page of doc.pages) {
    const t = passo.get('n' + page.id); if (!t) continue;
    page.w = t.w; page.rox = t.rox;
    const rp = link.pages && link.pages[page.id]; if (rp) link.ox[rp] = t.rox;
  }
  const puts = anns.filter(a => de(a)).map(a => deslocada(a, de(a)));
  S.mapUndo(doc.id, a => de(a) ? deslocada(a, de(a)) : a,
    p => { const t = passo.get('n' + p.id); if (t) { p.w = t.w; p.rox = t.rox; } });
  await S.saveDoc(doc, { noUndo: true });
  if (puts.length) await S.putAnnotsGroup(puts, { noUndo: true });
  return true;
}

// Deixa a folha do Glaux como a do reMarkable, sem mudar nada de lugar lá. Devolve { mudou, mexeu }
// (mexeu: algum traço daqui saiu do lugar e precisa ir de novo para o reMarkable).
async function acertaFolha(doc) {
  if (doc.rmNb.vista) return folhaDeitada(doc);
  // em pé: a página que já é larga continua larga (girar no reMarkable não a estreita)
  const larga = await folhaDeitada(doc, await passouDaFolha(doc));
  return { mudou: (await abreEsquerda(doc)) || larga.mudou, mexeu: larga.mexeu };
}

// a página já tem a largura da folha deitada?
const folhaLarga = page => page.rox === -RL / 2 && Math.abs(page.w - RL / K) < 0.01;

// Páginas em pé com escrita do reMarkable fora de -702 a 702 mas dentro da folha deitada: foram escritas com ele
// deitado e lá continuam com os mesmos 24 quadrados.
async function passouDaFolha(doc) {
  const link = doc.rmNb, anns = await S.annots(doc.id), out = new Set();
  for (const page of doc.pages || []) {
    const rp = link.pages && link.pages[page.id];
    if (!rp || page.tpl === 'cover' || folhaLarga(page)) continue;
    const ox = oxDe(link, page, rp);
    let x0 = 0, x1 = 0, t0 = 0, t1 = 0;
    for (const a of anns) {
      if (a.pageKey !== 'n' + page.id) continue;
      const e = extensao(a); if (!e) continue;
      const i = e[0] * K + ox, f = e[1] * K + ox;
      t0 = Math.min(t0, i); t1 = Math.max(t1, f);
      if (/^rn/.test(a.id)) { x0 = Math.min(x0, i); x1 = Math.max(x1, f); }
    }
    if ((x0 < -RW / 2 - 10 || x1 > RW / 2 + 10) && t0 > -RL / 2 - 30 && t1 < RL / 2 + 30) out.add(page.id);
  }
  return out;
}

// Caderno deitado: a folha vai de -936 a 936 e o que passa disso não aparece no reMarkable. A página do Glaux
// fica com essa largura. O que foi feito no Glaux na faixa que sobrava, e cabe na folha, é trazido para dentro.
async function folhaDeitada(doc, so) {
  const link = doc.rmNb, anns = await S.annots(doc.id), passo = new Map();
  let mexeu = false;
  for (const page of doc.pages || []) {
    if (page.tpl === 'cover' || (so && !so.has(page.id))) continue;
    const dx = (oxDe(link, page, (link.pages || {})[page.id]) + RL / 2) / K, w = RL / K;
    if (Math.abs(dx) < 0.01 && Math.abs(page.w - w) < 0.01) continue;
    const por = new Map();
    for (const a of anns) {
      if (a.pageKey !== 'n' + page.id || /^rn/.test(a.id)) continue;
      const e = extensao(a); if (!e) continue;
      const m = a.kind === 'ink' ? (a.width || 1) : 0, x0 = e[0] + dx - m, x1 = e[1] + dx + m;
      if (x1 - x0 > w || (x0 >= 0 && x1 <= w)) continue;
      por.set(a.id, x0 < 0 ? dx - x0 : dx - (x1 - w)); mexeu = true;
    }
    passo.set('n' + page.id, { dx, w, rox: -RL / 2, por });
  }
  return { mudou: await desloca(doc, passo, anns), mexeu };
}

// Caderno em pé: o que foi escrito no reMarkable à esquerda da folha faz a página crescer para a esquerda, e tudo o
// que está nela vai junto. Cresce de quadrado em quadrado, para a escrita continuar no mesmo lugar do quadriculado.
async function abreEsquerda(doc) {
  const link = doc.rmNb, anns = await S.annots(doc.id), passo = new Map();
  for (const page of doc.pages || []) {
    const rp = link.pages && link.pages[page.id];
    if (!rp || page.tpl === 'cover' || folhaLarga(page)) continue;
    let min = 0;
    for (const a of anns) if (a.pageKey === 'n' + page.id && /^rn/.test(a.id)) { const e = extensao(a); if (e) min = Math.min(min, e[0]); }
    if (min > -1) continue;
    const q = CEL / K, dx = Math.ceil((6 - min) / q) * q;
    passo.set('n' + page.id, { dx, w: Math.ceil((page.w || PW) + dx), rox: oxDe(link, page, rp) - dx * K });
  }
  return desloca(doc, passo, anns);
}

// cadernos que já tinham chegado com escrita fora da folha (até a 2.5.0): conserta uma vez, ao abrir o app
export function consertaEsquerda() {
  // uma janela por vez, para não deslocar duas vezes
  return navigator.locks ? navigator.locks.request('glaux-esquerda', conserta) : conserta();
}
async function conserta() {
  for (const d of await S.allDocs()) {
    if (!d.rmNb) continue;
    try {
      const igual = d.rmNb.sentSig && (await signature(d)) === d.rmNb.sentSig;
      const r = await acertaFolha(d);
      if (!r.mudou) continue;
      if (r.mexeu) { delete d.rmNb.sentSig; await S.saveDoc(d, { noUndo: true }); }
      else if (igual) { d.rmNb.sentSig = await signature(d); await S.saveDoc(d, { noUndo: true }); }
      S.emit('docRemote', d);
    } catch (e) { console.warn(e); }
  }
}

// ---------------- cadernos e traços repetidos ----------------
// Se este aparelho perde o que tinha guardado e relê a pasta do reMarkable antes de se juntar à nuvem, o mesmo caderno
// nasce duas vezes, ou os mesmos traços entram em dobro com outro nome. Aqui os iguais viram um só. Fica sempre o mais
// antigo: a escolha depende só dos dados, então todos os aparelhos escolhem o mesmo.
const igualA = (a, b) => {
  const perto = (x, y) => Math.abs((x || 0) - (y || 0)) < 0.1;
  if (a.kind === 'ink') return a.color === b.color && a.tool === b.tool && perto(a.width, b.width) && a.pts.every((p, i) => perto(p[0], b.pts[i][0]) && perto(p[1], b.pts[i][1]));
  return perto(a.x, b.x) && perto(a.y, b.y) && perto(a.w, b.w) && perto(a.rot, b.rot) && (a.kind === 'img' ? perto(a.h, b.h) : a.md === b.md);
};
const grupoDe = a => a.pageKey + '|' + a.kind + '|' + (a.kind === 'ink' ? a.pts.length : '');
const maisVelho = (a, b) => (a.created || 0) - (b.created || 0) || (a.id < b.id ? -1 : 1);
// id repetido -> anotação que fica. Só sai o que veio do reMarkable ("rn…")
export function repetidos(anns) {
  const por = new Map(), sai = new Map();
  for (const a of anns.filter(EXPORTABLE).sort(maisVelho)) {
    const k = grupoDe(a); if (!por.has(k)) por.set(k, []);
    const g = por.get(k), fica = /^rn/.test(a.id) && g.find(b => igualA(a, b));
    if (fica) sai.set(a.id, fica); else g.push(a);
  }
  return sai;
}
// os códigos do reMarkable que apontavam para o repetido passam a apontar para o que ficou
function religa(link, sai) {
  const fresh = link.fresh || {};
  for (const m of Object.values(link.items || {})) for (const k in m) { const b = sai.get(m[k]); if (!b) continue; if (!(m[k] in fresh)) delete fresh[b.id]; m[k] = b.id; }
  for (const id of sai.keys()) delete fresh[id];
}
async function tiraTracos(doc) {
  const anns = await S.annots(doc.id), sai = repetidos(anns); if (!sai.size) return 0;
  religa(doc.rmNb, sai); delete doc.rmNb.sentSig;
  await S.saveDoc(doc, { noUndo: true });
  await S.delAnnots(anns.filter(a => sai.has(a.id)), { noUndo: true });
  S.emit('docRemote', doc); return sai.size;
}
// dois cadernos do Glaux para o mesmo caderno do reMarkable: passa tudo da cópia para o original e só então tira a cópia
async function juntaCopia(doc, copia) {
  const link = doc.rmNb, lc = copia.rmNb, anns = (await S.annots(copia.id)).slice(), muda = [];
  for (const k of ['pages', 'items', 'marcas', 'ox']) link[k] = link[k] || {};
  // o mesmo código do reMarkable, com a mesma marca, é o mesmo item (a caixa de texto daqui volta de lá como figura)
  const ja = new Set(), meus = new Set((await S.annots(doc.id)).map(a => a.id));
  for (const [rp, mc] of Object.entries(lc.items || {})) for (const k in mc) {
    const m = (link.items[rp] || {})[k], x = ((link.marcas[rp] || {})[k]) || [], y = ((lc.marcas || {})[rp] || {})[k] || [];
    if (meus.has(m) && m !== mc[k] && x.some(p => y.some(q => mesmaMarca(p, q)))) ja.add(mc[k]);
  }
  for (const pc of copia.pages) {
    const rp = (lc.pages || {})[pc.id], minhas = anns.filter(a => a.pageKey === 'n' + pc.id && !ja.has(a.id));
    let p = rp && doc.pages.find(x => link.pages[x.id] === rp);
    if (!p) {
      if (!minhas.length) continue;
      p = JSON.parse(JSON.stringify(pc)); if (doc.pages.some(x => x.id === p.id)) p.id += 'c';
      doc.pages.push(p);
      if (rp) { link.pages[p.id] = rp; if (lc.ox && lc.ox[rp] !== undefined) link.ox[rp] = lc.ox[rp]; }
    }
    const dx = rp ? (oxDe(lc, pc, rp) - oxDe(link, p, rp)) / K : 0;
    for (const a of minhas) muda.push(Object.assign(dx ? deslocada(a, dx) : JSON.parse(JSON.stringify(a)), { docId: doc.id, pageKey: 'n' + p.id }));
    if (p.tpl !== 'cover' && p.h < pc.h) p.h = pc.h;
  }
  const vivos = new Set((await S.annots(doc.id)).concat(muda).map(a => a.id));
  for (const [rp, mc] of Object.entries(lc.items || {})) {
    const m = link.items[rp] = link.items[rp] || {}, mk = link.marcas[rp] = link.marcas[rp] || {};
    for (const k in mc) if (!vivos.has(m[k]) && vivos.has(mc[k])) { m[k] = mc[k]; if ((lc.marcas || {})[rp] && lc.marcas[rp][k]) mk[k] = lc.marcas[rp][k]; }
  }
  doc.projects = [...new Set((doc.projects || []).concat(copia.projects || []))];
  delete link.sentSig;
  await S.saveDoc(doc, { noUndo: true });
  await S.putAnnotsGroup(muda, { noUndo: true });
  for (const r of await S.recordings(copia.id)) await S.saveRecording(Object.assign({}, r, { docId: doc.id }));
  await S.deleteDoc(copia.id);
}
const aberto = id => { const A = window.leitorApp; return !!A && (A.readers || []).some(r => r && r.root && r.root.isConnected && r.doc && r.doc.id === id); };
export function consertaRepetidos() { return navigator.locks ? navigator.locks.request('glaux-repetidos', semRepetidos) : semRepetidos(); }
async function semRepetidos() {
  const por = new Map(), n = { cadernos: 0, tracos: 0 };
  for (const d of await S.allDocs()) if (d.rmNb && d.rmNb.rmId) por.set(d.rmNb.rmId, (por.get(d.rmNb.rmId) || []).concat(d));
  for (const l of por.values()) {
    const eco = d => (/^rmnb/.test(d.id) ? 1 : 0);      // "rmnb…": o que nasceu da pasta do reMarkable
    l.sort((a, b) => eco(a) - eco(b) || (a.added || 0) - (b.added || 0) || (a.id < b.id ? -1 : 1));
    try {
      for (const c of l.slice(1)) if (eco(c) && !aberto(c.id)) { await juntaCopia(l[0], c); n.cadernos++; }
      n.tracos += await tiraTracos(l[0]);
    } catch (e) { console.warn(e); }
  }
  return n;
}

// ---------------- marca do conteúdo de um item ----------------
// O reMarkable reaproveita códigos: apagada a página, o próximo traço pode ganhar o código de um que já existiu.
// Por isso, ao lado de cada código fica uma marca do que ele era: quantos pontos, onde começa e a forma.
function marca(it) {
  if (it.q) return 'f.' + it.q.slice(0, 6).map(v => Math.round(v).toString(36)).join('.') + '.' + (it.file || '');
  const p = it.pts, n = p.length, a = p[0], v = [n, a[0], a[1]];
  for (const i of [n >> 2, n >> 1, n - 1]) v.push(p[i][0] - a[0], p[i][1] - a[1]);
  return 't.' + v.map(x => Math.round(x).toString(36)).join('.');
}
function mesmaMarca(m, k) {
  if (m === k) return true;
  const a = m.split('.'), b = k.split('.');
  if (a[0] !== b[0] || a.length !== b.length || a[0] === 'f' && a.slice(7).join() !== b.slice(7).join()) return false;
  const f = a[0] === 'f' ? 7 : a.length;
  if (a[0] === 't' && a[1] !== b[1]) return false;
  for (let i = 1; i < f; i++) if (Math.abs(parseInt(a[i], 36) - parseInt(b[i], 36)) > 2) return false;
  return true;
}
const guardaMarca = (l, m) => (l || []).filter(x => x !== m).concat(m).slice(-40);     // guarda todas as versões que ele ainda pode ter

// ---------------- o mesmo item com outro código, e as âncoras ----------------
// diferença de altura entre dois traços com o mesmo desenho e o mesmo x (null: são traços diferentes)
function mesmaForma(p, q) {
  const n = p.length;
  if (n !== q.length) return null;
  const dy = p[0][1] - q[0][1], passo = Math.max(1, Math.floor(n / 16));
  for (let i = 0; i < n; i += passo) if (Math.abs(p[i][0] - q[i][0]) > 1.5 || Math.abs(p[i][1] - q[i][1] - dy) > 1.5) return null;
  return Math.abs(p[n - 1][0] - q[n - 1][0]) > 1.5 || Math.abs(p[n - 1][1] - q[n - 1][1] - dy) > 1.5 ? null : dy;
}
const tracosDe = (a, ox) => (a.fill ? fillToLines(a, ox) : [inkToLine(a, ox)]).map(l => l.pts);

// O reMarkable às vezes refaz a página inteira com códigos novos (por exemplo, ao criar um bloco de texto).
// Devolve código novo -> anotação daqui, para o que não mudou: assim ela não é apagada e criada de novo.
// Se a página toda aparecer deslocada na vertical, a altura da âncora é que está errada: corrige pela escrita conhecida.
function mesmosItens(parsed, sumidos, ox, rmId, velhos) {
  const out = new Map(), novos = parsed.lines.filter(l => l.novo), porN = new Map();
  for (const l of novos) { const n = l.pts.length; if (!porN.has(n)) porN.set(n, []); porN.get(n).push(l); }
  const tintas = sumidos.filter(a => a.kind === 'ink' && a.pts && a.pts.length).map(a => ({ a, tr: tracosDe(a, ox) }));
  let ajuste = null;
  if (parsed.semTexto) for (const id of ANCORAS) {
    const ds = [];
    for (const { tr } of tintas) for (const p of tr) {
      if (p.length < 6) continue;
      let m = null;
      for (const l of porN.get(p.length) || []) { if (l.anc !== id) continue; const d = mesmaForma(p, l.pts); if (d !== null && (m === null || Math.abs(d) < Math.abs(m))) m = d; }
      if (m !== null) ds.push(m);
    }
    if (ds.length < 3) continue;
    ds.sort((x, y) => x - y);
    const med = ds[ds.length >> 1];
    if (Math.abs(med) <= 2 || ds.filter(d => Math.abs(d - med) <= 2).length < ds.length * 0.8) continue;
    for (const l of parsed.lines) if (l.anc === id) for (const p of l.pts) p[1] += med;
    for (const im of parsed.images) if (im.anc === id) for (let k = 1; k < 8; k += 2) im.q[k] += med;
    parsed.ancoras[id] += med;
    ajuste = Object.assign(ajuste || {}, { [id]: parsed.ancoras[id] });
  }
  // pela marca de quando foi visto lá: vale mesmo que a anotação tenha sido mexida aqui nesse meio-tempo
  const usados = new Set(), feitos = new Set(), livres = parsed.lines.concat(parsed.images).filter(i => i.novo);
  for (const [annId, ms] of velhos) {
    const it = livres.find(i => !usados.has(i) && ms.some(m => mesmaMarca(m, marca(i))));
    if (it) { usados.add(it); feitos.add(annId); out.set(it.key, annId); }
  }
  for (const { a, tr } of tintas) {
    if (feitos.has(a.id)) continue;
    const par = [];
    for (const p of tr) {
      const l = (porN.get(p.length) || []).find(l => !usados.has(l) && !par.includes(l) && Math.abs(mesmaForma(p, l.pts) ?? 99) <= 2);
      if (!l) break;
      par.push(l);
    }
    if (par.length === tr.length) for (const l of par) { usados.add(l); out.set(l.key, a.id); }
  }
  for (const a of sumidos) {
    if ((a.kind !== 'img' && a.kind !== 'tbox') || feitos.has(a.id)) continue;
    const ref = hex32(a.id + '/' + (a.updated || 0) + '/' + rmId), c = toRmQ(corners(a.x, a.y, a.w, a.h || 0, a.rot), ox);
    const im = parsed.images.find(im => im.novo && !out.has(im.key) && (a.kind === 'img' || im.ref === ref) && (a.kind === 'tbox' && a.rot ? true : [0, 1, 2, 3].every(k => Math.abs(im.q[k] - c[k]) <= 3)));
    if (im) out.set(im.key, a.id);
  }
  return { iguais: out, ajuste };
}

// Itens que a 2.5.2 (e as de antes) trouxe com a altura errada da âncora: vão para o lugar certo. Só mexe no que
// ainda está exatamente onde aquela versão pôs, então pode rodar de novo sem deslocar duas vezes.
function subiuErrado(parsed, map, byId, ox) {
  const puts = [];
  for (const it of parsed.lines.concat(parsed.images)) {
    const dif = it.anc ? parsed.ancoras[it.anc] - ANC_ANTIGA : 0, a = Math.abs(dif) > 1 && byId.get(map[it.key]);
    if (!a || !/^rn/.test(a.id)) continue;
    const dy = dif / K;
    if (a.kind === 'ink' && it.pts) {
      const p = it.pts[0], q = a.pts[0];
      if (a.pts.length === it.pts.length && Math.abs((p[0] - ox) / K - q[0]) < 0.6 && Math.abs((p[1] - dif) / K - q[1]) < 0.6)
        puts.push(Object.assign({}, a, { pts: a.pts.map(p => [p[0], Math.round((p[1] + dy) * 100) / 100].concat(p.slice(2))) }));
    } else if (a.kind === 'img' && it.q) {
      const cy = (it.q[1] + it.q[3] + it.q[5] + it.q[7]) / 4;
      if (Math.abs((cy - dif) / K - (a.y + a.h / 2)) < 0.6) puts.push(Object.assign({}, a, { y: a.y + dy }));
    }
  }
  return puts;
}

// pacote já juntado por uma versão que lia a altura errada: acerta o que está aqui
async function acertaAlturas(doc, o, rmPages) {
  const link = doc.rmNb, anns = await S.annots(doc.id), byId = new Map(anns.map(a => [a.id, a])), puts = [];
  for (const rp of rmPages) {
    const page = doc.pages.find(p => (link.pages || {})[p.id] === rp.id), b64 = o.map.get(o.id + '/' + rp.id + '.rm');
    if (!page || !b64) continue;
    let parsed; try { parsed = readPage(b64ToU8(b64), (link.anc || {})[rp.id]); } catch (e) { continue; }
    const p = subiuErrado(parsed, (link.items || {})[rp.id] || {}, byId, oxDe(link, page, rp.id));
    for (const a of p) { const f = a.kind === 'ink' ? Math.max(...a.pts.map(q => q[1])) : a.y + a.h; if (page.h < f + 30) page.h = Math.ceil(f + 30); }
    puts.push(...p);
  }
  if (puts.length) { await S.saveDoc(doc, { noUndo: true }); await S.putAnnotsGroup(puts, { noUndo: true }); }
  return puts.length > 0;
}

function lineToInk(l, docId, pageKey, idv, ox = -RW / 2) {
  const hl = MARKERS.has(l.tool);
  const pts = l.pts.map(p => [Math.round((p[0] - ox) / K * 100) / 100, Math.round(p[1] / K * 100) / 100, Math.round((p[3] || 0.5) * 100) / 100]);
  const avgW = l.pts.reduce((s, p) => s + (p[2] || 0), 0) / l.pts.length / K;
  const avgP = pts.reduce((s, p) => s + p[2], 0) / pts.length;
  const width = hl ? Math.max(6, avgW || 12) : Math.max(0.3, (avgW || 1.5) / (0.55 + 0.9 * avgP));
  return { id: idv, kind: 'ink', tool: hl ? 'marker' : 'pen', docId, pageKey, color: rmToHex(l.color, l.argb, hl), width: Math.round(width * 100) / 100, pts };
}

// junta a versão do reMarkable ao caderno do Leitor (cria o caderno se for novo)
export async function applyPack(o) {
  const NB = await import('./notebook.js');
  const { pages: rmPages, name, tags, pageTags, vista } = pageOrder(o);
  let doc = (await S.allDocs()).find(d => d.rmNb && d.rmNb.rmId === o.id);
  const out = { doc: null, added: 0, removed: 0, created: false };
  // a etiqueta mais nova diz a parte
  const tag = tags.map(t => ({ area: areaDaEtiqueta(t.name), at: +t.timestamp || 0 })).filter(t => t.area).sort((x, y) => y.at - x.at)[0];
  if (doc) doc = await seguirEtiqueta(doc, tag, tags, pageTags);
  // (até a 2.5.3 os códigos reaproveitados se perdiam: junta de novo, uma vez, o último pacote. Só quando ele diz qual
  // versão nossa tinha, para não tomar por apagado o que foi feito aqui depois.)
  if (doc && doc.rmNb.recv === o.modified && (doc.rmNb.v || 1) >= (typeof o.base === 'number' ? 3 : 2)) {
    // já juntado por uma versão que não olhava a posição do caderno
    const igual = doc.rmNb.sentSig && (await signature(doc)) === doc.rmNb.sentSig;
    const subiu = await acertaAlturas(doc, o, rmPages), virou = !!vista && !doc.rmNb.vista;
    if (virou) doc.rmNb.vista = vista;
    const r = await acertaFolha(doc);
    if (subiu || virou || r.mudou) {
      if (r.mexeu) delete doc.rmNb.sentSig; else if (igual) doc.rmNb.sentSig = await signature(doc);
      await S.saveDoc(doc, { noUndo: true });
      S.emit('docRemote', doc);
    }
    out.doc = doc; return out;
  }
  if (!doc) {
    doc = { id: 'rmnb' + hex32(o.id).slice(0, 16), area: tag ? tag.area : 'biblioteca', kind: 'notebook', name: name || o.name || 'Caderno do reMarkable', added: Date.now(), opened: 0,
      lastKey: '', lastY: 0, meta: {}, projects: [], bookmarks: [], blanks: [], margins: {}, briefing: '', pages: [], tpl: 'lined', coverColor: '',
      rmNb: { rmId: o.id, origin: 'remarkable', pages: {}, items: {}, tagArea: tag ? tag.area : '', tagAt: tag ? tag.at : 0, tags: outras(tags), pageTags } };
    const ex = await S.getDoc(doc.id);
    if (ex) doc = ex;
    out.created = !ex;
  }
  const link = doc.rmNb;
  link.pages = link.pages || {}; link.items = link.items || {}; link.ox = link.ox || {};
  // cadernos trazidos pela versão 1 (sem as âncoras do texto nem a largura extra): refaz do zero
  if (link.origin === 'remarkable' && (link.v || 1) < 2 && !out.created) {
    const old = await S.annots(doc.id);
    const mine = new Set([].concat(...Object.values(link.items).map(m => Object.values(m))));
    const gone = old.filter(a => mine.has(a.id));
    if (gone.length) await S.delAnnots(gone, { noUndo: true });
    const pg = new Set(Object.keys(link.pages));
    doc.pages = doc.pages.filter(p => !pg.has(p.id) || old.some(a => a.pageKey === 'n' + p.id && !mine.has(a.id)));
    link.pages = {}; link.items = {}; link.ox = {}; delete link.recv;
  }
  link.v = 3;
  link.marcas = link.marcas || {};
  if (vista) link.vista = vista; else delete link.vista;
  const meia = (vista ? RL : RW) / 2;
  // base: a nossa versão que o reMarkable tinha (só o script novo informa). atrasado: já mandamos outra depois
  const base = typeof o.base === 'number' ? o.base : null;
  const atrasado = base !== null && (link.sent || 0) > base;
  // (sem sentSig: já havia coisa daqui por mandar quando chegou o pacote anterior)
  const localNovo = !out.created && (await signature(doc)) !== link.sentSig;
  const fresh = link.fresh = link.fresh || {};
  const novoAqui = k => base !== null && fresh[k] > base;   // o reMarkable ainda não recebeu: não foi apagado lá
  // O item que veio com um código que já temos é o mesmo de antes? (os dois lados podem dar o mesmo código a itens
  // diferentes, e o reMarkable reaproveita os dele)
  const tumbas = await S.tombs();
  const conhecido = (rpid, m, it, page) => {
    const annId = m[it.key];
    if (!annId || novoAqui(annId)) return false;
    const ms = (link.marcas[rpid] || {})[it.key];
    if (ms) return ms.some(x => mesmaMarca(x, marca(it)));
    // sem marca (até a 2.5.3): compara com o que está aqui
    const a = byId.get(annId);
    if (!a) return tumbas[annId] !== undefined || !page;      // apagado aqui: continua apagado. Se nunca chegou, é novo
    if (!page) return true;
    if (a.kind === 'ink' ? !it.pts : !it.q) return false;
    if (a.kind !== 'ink') return a.kind === 'tbox' || (a.updated || 0) > Math.max(link.sent || 0, (link.recvAt || 0) + 5000)
      || Math.abs(it.q[0] - (a.x * K + oxDe(link, page, rpid))) < 5 && Math.abs(it.q[1] - a.y * K) < 5 || !!a.rot;
    const ts = tracosDe(a, oxDe(link, page, rpid));
    if (ts.some(t => mesmaForma(t, it.pts) !== null)) return true;
    return (a.updated || 0) > Math.max(link.sent || 0, (link.recvAt || 0) + 5000);     // mudado aqui e ainda não enviado
  };
  const rev = new Map(Object.entries(link.pages).map(([lp, rp]) => [rp, lp]));
  const anns = await S.annots(doc.id);
  const byId = new Map(anns.map(a => [a.id, a]));
  const puts = [], dels = [];
  const seenPages = new Set();
  let prevIdx = doc.pages.length && doc.pages[0].tpl === 'cover' ? 0 : -1;      // página nova de lá: nunca antes da capa
  for (const rp of rmPages) {
    const b64 = o.map.get(o.id + '/' + rp.id + '.rm');
    let parsed = { lines: [], images: [], text: '' };
    if (b64) { try { parsed = readPage(b64ToU8(b64), (link.anc || {})[rp.id]); } catch (e) { console.warn(e); } }
    let lp = rev.get(rp.id);
    let page = lp ? doc.pages.find(p => p.id === lp) : null;
    // página apagada aqui e sem nada novo lá: continua apagada
    if (lp && !page && base !== null) {
      const m = link.items[rp.id] || {};
      if (!parsed.lines.concat(parsed.images).some(i => !conhecido(rp.id, m, i, null))
        && (!parsed.text || !parsed.text.trim() || m['texto#'] === textSig(parsed))) continue;
    }
    // o que só mudou de código lá continua sendo o mesmo daqui
    let iguais = new Map(), certos = [];
    const trocados = new Set();      // o código deles agora é de outro item
    if (!page) for (const i of parsed.lines.concat(parsed.images)) i.novo = !conhecido(rp.id, link.items[rp.id] || {}, i, null);
    if (page) {
      // primeiro, no lugar certo o que a 2.5.2 trouxe com a altura errada
      certos = subiuErrado(parsed, link.items[rp.id] || {}, byId, oxDe(link, page, rp.id));
      for (const a of certos) byId.set(a.id, a);
      const m = link.items[rp.id] || {}, tem = new Set(), oxp = oxDe(link, page, rp.id);
      for (const i of parsed.lines.concat(parsed.images)) { tem.add(i.key); i.novo = !conhecido(rp.id, m, i, page); if (i.novo && m[i.key]) trocados.add(m[i.key]); }
      const vivos = new Set(parsed.lines.concat(parsed.images).filter(i => !i.novo).map(i => m[i.key]));
      const sumidos = [...new Set(Object.values(m).filter(v => !vivos.has(v)))].map(k => byId.get(k)).filter(a => a && a.pageKey === 'n' + page.id && !a.rmText);
      // códigos que não vieram, ou que agora são de outro item (também os do que já foi apagado aqui)
      const mks = link.marcas[rp.id] || {}, novosK = new Set(parsed.lines.concat(parsed.images).filter(i => i.novo).map(i => i.key));
      const velhos = Object.entries(m).filter(([k, v]) => mks[k] && !vivos.has(v) && (!tem.has(k) || novosK.has(k))).map(([k, v]) => [v, mks[k]]);
      if (sumidos.length || velhos.length) {
        const r = mesmosItens(parsed, sumidos, oxp, o.id, velhos);
        iguais = r.iguais;
        if (r.ajuste) { link.anc = link.anc || {}; link.anc[rp.id] = Object.assign({}, link.anc[rp.id], r.ajuste); }
      }
    }
    puts.push(...certos);
    // tamanho: a página do reMarkable pode crescer para baixo e para os lados
    let maxY = 0, minX = -meia, maxX = meia;
    for (const l of parsed.lines) for (const p of l.pts) { maxY = Math.max(maxY, p[1]); minX = Math.min(minX, p[0] - 10); maxX = Math.max(maxX, p[0] + 10); }
    for (const im of parsed.images) for (let k = 0; k < 8; k += 2) { maxY = Math.max(maxY, im.q[k + 1]); minX = Math.min(minX, im.q[k]); maxX = Math.max(maxX, im.q[k]); }
    for (const pa of parsed.paras || []) if (pa.text.trim()) maxY = Math.max(maxY, pa.y + 80);
    if (vista) { minX = -meia; maxX = meia; }     // deitado: a largura é fixa
    const needH = Math.max(PH, maxY / K + 30);
    if (!page) {
      // margem esquerda: o que passou da folha para a esquerda continua visível (a página do Leitor fica mais larga)
      link.ox[rp.id] = Math.floor(minX);
      page = NB.newPage(RM_TPL(rp.tpl), vista ? RL / K : Math.max(PW, Math.ceil((maxX - link.ox[rp.id]) / K)), needH);
      page.rox = link.ox[rp.id];
      page.id = 'r' + hex32(o.id + '/' + rp.id).slice(0, 12);
      if (doc.pages.some(p => p.id === page.id)) page = doc.pages.find(p => p.id === page.id);
      else doc.pages.splice(prevIdx + 1, 0, page);
      link.pages[page.id] = rp.id;
    } else if (vista) { if (page.h < needH) page.h = Math.ceil(needH); }   // a largura acerta no fim (folhaDeitada)
    else {
      if (page.h < needH) page.h = Math.ceil(needH);
      const needW = folhaLarga(page) ? 0 : (maxX - oxDe(link, page, rp.id)) / K;
      if ((page.w || PW) < needW) page.w = Math.ceil(needW);
    }
    const ox = oxDe(link, page, rp.id);
    prevIdx = doc.pages.indexOf(page);
    seenPages.add(page.id);
    const pageKey = 'n' + page.id;
    const map = Object.assign({}, link.items[rp.id] || {});
    const present = new Set();
    // traços
    for (const l of parsed.lines) {
      present.add(l.key);
      if (iguais.has(l.key)) { map[l.key] = iguais.get(l.key); continue; }
      if (map[l.key] && !l.novo) continue;
      const idv = 'rn' + hash(o.id + '/' + rp.id + '/' + l.key + '/' + marca(l));
      map[l.key] = idv;
      if (!byId.has(idv)) { puts.push(lineToInk(l, doc.id, pageKey, idv, ox)); out.added++; }
    }
    // figuras
    for (const im of parsed.images) {
      present.add(im.key);
      if (iguais.has(im.key)) { map[im.key] = iguais.get(im.key); continue; }
      if (map[im.key] && !im.novo) continue;
      const pb = o.map.get(o.id + '/' + rp.id + '/' + im.file);
      if (!pb) { delete map[im.key]; continue; }     // a figura ainda não veio: fica para a próxima
      const idv = 'rn' + hash(o.id + '/' + rp.id + '/' + im.key + '/' + marca(im));
      map[im.key] = idv;
      if (byId.has(idv)) continue;
      try {
        const st = await NB.storeImage(new Blob([b64ToU8(pb)], { type: 'image/png' }));
        const qq = im.q.map((v, i) => i % 2 === 0 ? (v - ox) / K : v / K);
        const cx = (qq[0] + qq[2] + qq[4] + qq[6]) / 4, cy = (qq[1] + qq[3] + qq[5] + qq[7]) / 4;
        const w = Math.hypot(qq[2] - qq[0], qq[3] - qq[1]), hh = Math.hypot(qq[6] - qq[0], qq[7] - qq[1]);
        const rot = Math.round(Math.atan2(qq[3] - qq[1], qq[2] - qq[0]) * 180 / Math.PI * 10) / 10;
        const a = { id: idv, kind: 'img', docId: doc.id, pageKey, fileId: st.fileId, x: cx - w / 2, y: cy - hh / 2, w, h: hh };
        if (Math.abs(rot) > 0.05) a.rot = rot;
        puts.push(a); out.added++;
      } catch (e) { console.warn(e); }
    }
    // texto digitado no reMarkable -> uma caixa por parágrafo, na altura dele (assim a escrita à mão
    // presa ao texto fica no lugar certo); só refaz as caixas quando o texto muda
    const paras = (parsed.paras || []).filter(pa => pa.text.trim());
    const tsig = textSig(parsed);
    const oldText = Object.keys(map).filter(k => k === 'texto' || k.startsWith('texto:'));
    // texto que o reMarkable já tinha (não mexeu nele): vale o daqui
    link.textos = link.textos || {};
    if (paras.length) { if (!(atrasado && link.textos[rp.id])) link.textos[rp.id] = { pos: parsed.textPos, w: parsed.textW, paras: parsed.paras.map(p => [p.text, p.style, Math.round(p.y * 10) / 10]) }; }
    else if (!atrasado) delete link.textos[rp.id];
    const same = map['texto#'] === tsig || (atrasado && String(map['textos#'] || '').split(',').includes(tsig));
    if (same) oldText.forEach(k => present.add(k));
    else {
      for (const k of oldText) { const a = byId.get(map[k]); if (a && !((atrasado || localNovo) && a.md !== a.rmMd)) dels.push(a); delete map[k]; }
      paras.forEach((pa, i) => {
        const idv = 'rn' + hash(o.id + '/' + rp.id + '/texto/' + tsig + '/' + i);
        const key = 'texto:' + i;
        present.add(key); map[key] = idv;
        const md = (MD_OF[pa.style] || (t => t))(pa.text);
        puts.push({ id: idv, kind: 'tbox', docId: doc.id, pageKey, x: ((parsed.textPos ? parsed.textPos[0] : -468) - ox) / K,
          y: Math.max(0, pa.y - 10) / K, w: (parsed.textW || 936) / K, md, rmText: true, rmMd: md, rmPlain: pa.text, rmStyle: pa.style });
        out.added++;
      });
    }
    if (!same) map['texto#'] = tsig;
    map['textos#'] = lembra(map['textos#'], tsig); present.add('texto#'); present.add('textos#');
    // o que saiu daqui e foi apagado lá
    // (um item pode ter mais de um código: o que o reMarkable deu e o que foi daqui)
    const vivos = new Set([...present].map(k => map[k]));
    for (const [key, annId] of Object.entries(map)) {
      if (present.has(key)) continue;
      const a = byId.get(annId);
      if (a && novoAqui(annId)) continue;
      if (a && !vivos.has(annId)) { if (!dels.includes(a)) { dels.push(a); out.removed++; } }
      else if (a && atrasado) continue;
      delete map[key];
    }
    for (const id of trocados) {
      const a = byId.get(id);
      if (!a || vivos.has(id) || novoAqui(id) || dels.includes(a)) continue;
      dels.push(a); out.removed++;
    }
    // marcas do que veio agora; as nossas que ele ainda não recebeu continuam valendo
    const mk = {}, antes = link.marcas[rp.id] || {};
    for (const it of parsed.lines.concat(parsed.images)) if (map[it.key]) mk[it.key] = atrasado && !it.novo ? guardaMarca(antes[it.key], marca(it)) : [marca(it)];
    for (const k of Object.keys(antes)) if (!mk[k] && map[k]) mk[k] = antes[k];
    link.marcas[rp.id] = mk;
    link.items[rp.id] = map;
  }
  // páginas apagadas lá: somem daqui se só tinham o que foi para o reMarkable
  const rmSet = new Set(rmPages.map(p => p.id));
  for (const [lp, rp] of Object.entries(link.pages)) {
    if (rmSet.has(rp) || novoAqui('p:' + rp)) continue;
    const page = doc.pages.find(p => p.id === lp);
    if (!page) { delete link.pages[lp]; delete link.items[rp]; continue; }
    const sent = new Set(Object.values(link.items[rp] || {}));
    const extra = anns.filter(a => a.pageKey === 'n' + lp && !sent.has(a.id));
    if (extra.length) continue;           // tem nota de voz, link etc.: fica
    for (const a of anns.filter(x => x.pageKey === 'n' + lp)) dels.push(a);
    doc.pages.splice(doc.pages.indexOf(page), 1);
    delete link.pages[lp]; delete link.items[rp]; delete link.marcas[rp];
  }
  // páginas mudadas de ordem lá (quando não há nada daqui por mandar)
  if (!atrasado && !localNovo) {
    const ordem = rmPages.map(r => doc.pages.find(p => link.pages[p.id] === r.id)).filter(Boolean), la = new Set(ordem);
    let i = 0;
    doc.pages = doc.pages.map(p => la.has(p) ? ordem[i++] : p);
  }
  if (!doc.pages.length) doc.pages.push(NB.newPage('lined'));
  if (name && link.origin === 'remarkable') doc.name = name;
  if (!doc.lastKey || !doc.pages.some(p => 'n' + p.id === doc.lastKey)) doc.lastKey = 'n' + doc.pages[0].id;
  if (base !== null) for (const k of Object.keys(fresh)) if (fresh[k] <= base) delete fresh[k];
  link.recv = o.modified;
  link.recvAt = Date.now();
  await S.saveDoc(doc, { noUndo: true });
  // caderno novo aqui: o que é só valor de fábrica não pode vencer o que outro aparelho já escolheu (temas, capa…)
  if (out.created) await S.marcaDeFabrica(doc, ['area', 'projects', 'bookmarks', 'blanks', 'margins', 'meta', 'briefing', 'coverColor', 'tpl', 'added', 'opened', 'lastKey', 'lastY']);
  if (dels.length) await S.delAnnots(dels, { noUndo: true });
  const some = new Set(dels.map(a => a.id)), fica = puts.filter(a => !some.has(a.id));
  if (fica.length) await S.putAnnotsGroup(fica, { noUndo: true });
  const folha = await acertaFolha(doc);
  // o que acabou de vir não precisa voltar ao reMarkable
  // (menos quando há coisa daqui que ele ainda não tem)
  if (atrasado || localNovo || folha.mexeu) delete link.sentSig; else link.sentSig = await signature(doc);
  await S.saveDoc(doc, { noUndo: true });
  S.emit('docRemote', doc);       // caderno aberto na tela: mostra a folha com o tamanho novo
  out.doc = doc;
  return out;
}

const outras = tags => tags.filter(t => !areaDaEtiqueta(t.name));
// etiqueta trocada no reMarkable: o caderno muda de parte aqui
async function seguirEtiqueta(doc, tag, tags, pageTags) {
  const link = doc.rmNb, foi = JSON.stringify([link.tags || [], link.pageTags || []]);
  const nova = tag && (tag.at > 1e12 ? tag.at > (link.tagAt || 0) : true) && tag.area !== (link.tagArea || 'biblioteca');
  link.tags = outras(tags); link.pageTags = pageTags;
  if (nova) { link.tagArea = tag.area; link.tagAt = tag.at; }
  if (nova || foi !== JSON.stringify([link.tags, link.pageTags])) await S.saveDoc(doc, { noUndo: true });
  if (nova && S.areaOf(doc) !== tag.area) { await (await import('./partes.js')).mover(doc.id, tag.area); doc = await S.getDoc(doc.id); }
  return doc;
}

// assinatura do que vai ao reMarkable (só manda de novo quando muda)
export async function signature(doc) {
  const anns = (await S.annots(doc.id)).filter(EXPORTABLE);
  return hash(JSON.stringify([doc.name, S.areaOf(doc), (doc.pages || []).map(p => [p.id, p.tpl]), anns.map(a => [a.id, a.pageKey, a.updated || 0]).sort()]));
}

// ---------------- ligar / desligar, enviar ----------------
// o quadriculado das páginas ligadas ao reMarkable é o de lá: [lado do quadrado, começo], em pontos (null: caderno só daqui)
export function gradeRm(doc, page) {
  if (!isLinked(doc) || page.tpl !== 'grid') return null;
  const ox = oxDe(doc.rmNb, page, (doc.rmNb.pages || {})[page.id]);
  return [CEL / K, ((((-ox) % CEL) + CEL) % CEL) / K];
}
// caderno deitado: lá, o que passa da folha não aparece
export function folhaCorta(doc, page) { return isLinked(doc) && (!!doc.rmNb.vista || folhaLarga(page)) && page.tpl !== 'cover'; }
// página nova num caderno deitado: já nasce com a folha de lá
export function folhaNova(doc, p) { if (doc.rmNb && doc.rmNb.vista) { p.w = RL / K; p.rox = -RL / 2; } }
export function isLinked(doc) { return !!(doc && doc.kind === 'notebook' && doc.rmNb && !doc.rmNb.off); }

export async function setLinked(doc, on) {
  if (on) {
    doc.rmNb = Object.assign({ rmId: uuidFrom(doc.id + '/caderno'), origin: 'leitor', pages: {}, items: {} }, doc.rmNb || {}, { off: false });
    delete doc.rmNb.sentSig;
  } else if (doc.rmNb) doc.rmNb.off = true;
  await S.saveDoc(doc, { noUndo: true });
  if (on) return exportNotebook(doc.id, { force: true });
  return true;
}

// liga ou desliga, perguntando antes (menu ⋯ da Biblioteca e do caderno aberto)
export async function toggleDialog(d) {
  if (isLinked(d)) {
    if (await confirmBox('Parar de sincronizar', 'O caderno “' + d.name + '” deixa de ir e voltar do reMarkable. A cópia que está lá continua lá.', 'Parar')) { await setLinked(d, false); toast('Sincronização do caderno desligada.'); }
    return;
  }
  if (!(await confirmBox('Sincronizar com o reMarkable', 'O caderno vai ao reMarkable numa versão simples: escrita à mão, figuras e as caixas de texto (como imagens, no mesmo lugar). Notas de voz, vídeos, áudios e links ficam só aqui.\n\nO que você escrever ou apagar no reMarkable volta para este caderno, sem mexer no resto. Ele chega lá com a etiqueta “' + ETIQUETA[S.areaOf(d)] + '”, da parte onde está aqui.\n\nNo reMarkable, o caderno chega quando a tela dele dorme e acorda.', 'Sincronizar'))) return;
  try { await setLinked(d, true); } catch (e) { toast('Não consegui: ' + e.message, 6000); }
}

// manda os cadernos ligados que mudaram (botão ⟳)
export async function exportAll() {
  let n = 0;
  for (const d of await S.allDocs()) if (isLinked(d)) { try { if (await exportNotebook(d.id)) n++; } catch (e) { console.warn(e); } }
  return n;
}

let warned = false;
export async function exportNotebook(docId, opts = {}) {
  await consertaRepetidos();        // nada vai em dobro para o reMarkable
  const doc = await S.getDoc(docId);
  if (!isLinked(doc)) return false;
  const sig = await signature(doc);
  if (!opts.force && sig === doc.rmNb.sentSig) return true;
  const RS = await import('./rmsync.js');
  if (!(await RS.rmSyncFolderName())) { if (opts.force) toast('Escolha antes a pasta do reMarkable (Configurações ▸ reMarkable).', 6000); return false; }
  const modified = Date.now();
  const anns = await S.annots(docId);
  let pack;
  try { pack = await buildPack(doc, anns, modified); }
  catch (e) { console.warn(e); if (opts.force) toast('Não mandei o caderno ao reMarkable: ' + e.message, 7000); return false; }
  try {
    await RS.writeSyncFile('app-nb-' + doc.rmNb.rmId + '.json', pack.text, { interactive: !!opts.force });
  } catch (e) {
    if (!warned || opts.force) { warned = true; toast('Não consegui gravar o caderno na pasta do reMarkable: ' + e.message, 7000); }
    return false;
  }
  const fresh = await S.getDoc(docId);
  if (!fresh || !fresh.rmNb) return false;
  fresh.rmNb.items = pack.items;
  fresh.rmNb.marcas = pack.marcas;
  fresh.rmNb.pages = pack.pages;
  for (const k of ['fresh', 'next', 'tagArea', 'tagAt']) fresh.rmNb[k] = pack[k];
  fresh.rmNb.sentSig = sig;
  fresh.rmNb.sent = modified;
  await S.saveDoc(fresh, { noUndo: true });
  if (opts.force) toast('Caderno na pasta do reMarkable. Ponha a tela do reMarkable para dormir e acorde para ele chegar lá.', 7000);
  return true;
}

// depois de cada mudança num caderno ligado, manda a nova versão (alguns segundos depois)
const pending = new Map();
let autoStarted = false;
export function startAutoExport() {
  if (autoStarted) return;
  autoStarted = true;
  consertaEsquerda().catch(e => console.warn(e));
  const later = async id => {
    if (!id) return;
    clearTimeout(pending.get(id));
    pending.set(id, setTimeout(async () => {
      pending.delete(id);
      try { await exportNotebook(id); } catch (e) { console.warn(e); }
    }, 5000));
  };
  S.on('annots', ev => { if (ev && ev.docId) S.getDoc(ev.docId).then(d => { if (isLinked(d)) later(d.id); }); });
  S.on('docs', d => { if (isLinked(d)) later(d.id); });
  // ao abrir, e sempre que chegam documentos de outro aparelho
  let tr = null; const ve = ms => { clearTimeout(tr); tr = setTimeout(() => consertaRepetidos().catch(e => console.warn(e)), ms); };
  ve(3000); S.on('docs', d => { if (!d) ve(1500); });
}
