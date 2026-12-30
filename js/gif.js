// Gera um GIF animado (GIF89a) quadro a quadro. Cópia idêntica em js/ e paperleaf/js/.
// Paleta única de 256 cores, tirada das cores mais usadas; cada quadro guarda só o retângulo que mudou.

// LZW do GIF: códigos de 9 a 12 bits, blocos de 255 bytes
function lzw(px, out) {
  let tam = 9, prox = 258, buf = 0, n = 0, bloco = [];
  const tab = new Map();
  const byte = b => { bloco.push(b); if (bloco.length === 255) { out.push(255, ...bloco); bloco = []; } };
  const poe = c => { buf |= c << n; n += tam; while (n >= 8) { byte(buf & 255); buf >>>= 8; n -= 8; } };
  out.push(8); poe(256);
  let pre = px[0];
  for (let i = 1; i < px.length; i++) {
    const k = px[i], ch = pre << 8 | k, c = tab.get(ch);
    if (c !== undefined) { pre = c; continue; }
    poe(pre);
    if (prox < 4096) { tab.set(ch, prox); if (prox === 1 << tam) tam++; prox++; }
    else { poe(256); tab.clear(); tam = 9; prox = 258; }
    pre = k;
  }
  poe(pre); poe(257); if (n > 0) byte(buf & 255);
  if (bloco.length) out.push(bloco.length, ...bloco);
  out.push(0);
}

// w, h: tamanho; n: quadros; cs: centésimos de segundo por quadro; quadro(i) devolve os pixels RGBA
export async function gif(w, h, n, cs, quadro, conta = () => {}) {
  const chave = (d, i) => (d[i] >> 3) << 10 | (d[i + 1] >> 3) << 5 | d[i + 2] >> 3, hist = new Map();
  for (let q = 0; q < n; q += Math.max(1, Math.floor(n / 6))) { const d = quadro(q); for (let i = 0; i < d.length; i += 4) { const k = chave(d, i), e = hist.get(k); if (e) { e[0]++; e[1] += d[i]; e[2] += d[i + 1]; e[3] += d[i + 2]; } else hist.set(k, [1, d[i], d[i + 1], d[i + 2]]); } }
  const pal = [...hist.values()].sort((a, b) => b[0] - a[0]).slice(0, 256).map(e => [e[1] / e[0], e[2] / e[0], e[3] / e[0]].map(Math.round));
  while (pal.length < 256) pal.push([255, 255, 255]);
  const perto = new Int16Array(32768).fill(-1);
  const cor = (d, i) => { const k = chave(d, i); let c = perto[k]; if (c < 0) { let m = 1e9; for (let j = 0; j < 256; j++) { const p = pal[j], e = (p[0] - d[i]) ** 2 + (p[1] - d[i + 1]) ** 2 + (p[2] - d[i + 2]) ** 2; if (e < m) { m = e; c = j; } } perto[k] = c; } return c; };
  const partes = [], c = x => [...x].map(q => q.charCodeAt(0)), d2 = x => [x & 255, x >> 8 & 255];
  partes.push(new Uint8Array([...c('GIF89a'), ...d2(w), ...d2(h), 0xF7, 0, 0, ...pal.flat(), 0x21, 0xFF, 11, ...c('NETSCAPE2.0'), 3, 1, 0, 0, 0]));
  let antes = null;
  for (let q = 0; q < n; q++) {
    const d = quadro(q), at = new Uint8Array(w * h); for (let i = 0; i < at.length; i++) at[i] = cor(d, i * 4);
    let x0 = 0, y0 = 0, x1 = w - 1, y1 = h - 1;
    if (antes) { x0 = w; y0 = h; x1 = y1 = -1; for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) if (at[i] !== antes[i]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; y1 = y; } if (x1 < 0) x0 = y0 = x1 = y1 = 0; }
    const W = x1 - x0 + 1, H = y1 - y0 + 1, px = new Uint8Array(W * H); for (let y = 0; y < H; y++) px.set(at.subarray((y0 + y) * w + x0, (y0 + y) * w + x0 + W), y * W);
    const o = [0x21, 0xF9, 4, 4, ...d2(cs), 0, 0, 0x2C, ...d2(x0), ...d2(y0), ...d2(W), ...d2(H), 0]; lzw(px, o); partes.push(new Uint8Array(o)); antes = at;
    if (q % 4 === 3) { conta((q + 1) / n); await new Promise(r => setTimeout(r)); }
  }
  partes.push(new Uint8Array([0x3B]));
  return new Blob(partes, { type: 'image/gif' });
}
