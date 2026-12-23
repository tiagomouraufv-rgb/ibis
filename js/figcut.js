// Recorte automático de figuras: acha "Fig. N" no texto do PDF, junta a legenda e recorta a figura que está ao lado dela.
const CAP = /^\s*(?:supplementary\s+)?(fig(?:ure|ura)?s?)\s*\.?\s*(S?\d+)\s*(?:[.:|–—-]|\(\s*(?:color|a\b)|[A-Z(])/i;
// põe sub e sobrescritos e pedaços soltos na linha a que pertencem
function ord(ls) {
  const it = ls.flatMap(l => l.p),
    H = Math.max(...it.map(i => i.h)),
    R = [];
  for (const i of it.filter(i => i.h > H * 0.75).sort((a, b) => a.y - b.y)) {
    const r = R.find(r => Math.abs(r.y - i.y) < H * 0.4);
    r ? r.p.push(i) : R.push({ y: i.y, p: [i] });
  }
  for (const i of it.filter(i => i.h <= H * 0.75)) {
    const r = R.reduce((a, b) => (Math.abs(b.y - i.y) < Math.abs(a.y - i.y) ? b : a));
    r.p.push(i);
  }
  return R.map(r => {
    r.p.sort((a, b) => a.x - b.x);
    let s = '',
      e = null;
    for (const i of r.p) {
      s += (e !== null && i.x - e > H * 0.16 && !s.endsWith(' ') ? ' ' : '') + i.s;
      e = i.x + i.w;
    }
    return s.trim();
  })
    .join(' ')
    .replace(/\s+/g, ' ');
}
// o que aparece no mesmo lugar da margem em várias páginas é apagado antes do recorte
async function running(pages) {
  const P = [];
  for (const { n, pg, vp, rot } of pages) {
    const c = document.createElement('canvas');
    c.width = vp.width;
    c.height = vp.height;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#fff';
    g.fillRect(0, 0, c.width, c.height);
    await pg.render({ canvasContext: g, viewport: vp }).promise;
    const d = g.getImageData(0, 0, c.width, c.height).data,
      b = new Uint8Array(c.width * c.height);
    for (let i = 0; i < b.length; i++) b[i] = d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2] < 720 ? 1 : 0;
    P.push({ n, rot, w: c.width, h: c.height, b });
  }
  // compara linha a linha (alto e pé) e coluna a coluna (lados): só conta como repetido se o desenho for quase igual
  const iou = (p, q, at, len) => {
    let i = 0,
      u = 0;
    for (let k = 0; k < len; k++) {
      const a = p.b[at(k)],
        b = q.b[at(k)];
      i += a & b;
      u += a | b;
    }
    return u < 4 ? -1 : i / u;
  };
  return (g, n, sc) => {
    const me = P.find(p => p.n === n),
      { w, h } = me,
      eq = P.filter(p => p !== me && p.w === w && p.h === h),
      sets = [eq.filter(p => p.n % 2 === n % 2), eq].filter(q => q.length >= 2);
    let top = 0,
      bot = h;
    const rep = (at, len) => sets.some(q => q.filter(p => iou(me, p, at, len) > 0.8).length >= Math.max(2, q.length * 0.5));
    for (let y = 0; y < h * 0.12; y++) if (rep(k => y * w + k, w)) top = y + 1;
    for (let y = h - 1; y > h * 0.88; y--) if (rep(k => y * w + k, w)) bot = y;
    g.fillStyle = '#fff';
    for (const t of me.rot)
      if (P.filter(p => p.rot.some(o => o.s === t.s && Math.abs(o.x - t.x) < 2)).length >= 3)
        g.fillRect((t.x - (t.dn ? t.h * 0.4 : t.h)) * sc, (t.dn ? t.y - 1 : t.y - t.w - 1) * sc, t.h * 1.4 * sc, (t.w + 2) * sc);
    return [top, bot];
  };
}
// de cada número fica a legenda de verdade ("Fig. 3."), não a frase do texto que começa com "Figure 3 shows"
export function best(figs) {
  const m = new Map(),
    pt = x => (x.img ? 2 : 0) + (/^\s*\S+\s*S?\d+\s*[.:|]/i.test(x.cap) ? 1 : 0);
  for (const x of figs) {
    const o = m.get(x.id);
    if (!o || pt(x) > pt(o)) m.set(x.id, x);
  }
  return [...m.values()].sort((a, b) => a.n - b.n);
}
// texto da página em linhas, com a posição de cada uma (medidas na escala 1)
async function linesOf(pdfjs, pg) {
  const vp = pg.getViewport({ scale: 1 }),
    tc = await pg.getTextContent();
  const all = tc.items
      .filter(i => i.str && i.str.trim())
      .map(i => {
        const t = pdfjs.Util.transform(vp.transform, i.transform),
          h = Math.hypot(t[2], t[3]);
        return { s: i.str, x: t[4], y: t[5], h, w: i.width, rot: Math.abs(t[1]) > Math.abs(t[0]), dn: t[1] > 0 };
      }),
    rot = all.filter(i => i.rot && i.s.trim().length > 1),
    it = all.filter(i => !i.rot);
  // linhas: mesma altura e vizinhas na horizontal (uma coluna não se junta com a outra)
  it.sort((a, b) => a.y - b.y || a.x - b.x);
  const L = [];
  for (const i of it) {
    const l = L.find(l => Math.abs(l.y - i.y) < Math.max(2, i.h * 0.35) && i.x - l.x1 < i.h * 1.1 && l.x0 - (i.x + i.w) < i.h * 1.1);
    if (l) {
      l.p.push(i);
      l.x0 = Math.min(l.x0, i.x);
      l.x1 = Math.max(l.x1, i.x + i.w);
      l.h = Math.max(l.h, i.h);
    } else L.push({ y: i.y, x0: i.x, x1: i.x + i.w, h: i.h, p: [i] });
  }
  for (const l of L) {
    l.p.sort((a, b) => a.x - b.x);
    let s = '',
      e = null;
    for (const i of l.p) {
      s += (e !== null && i.x - e > i.h * 0.18 && !s.endsWith(' ') ? ' ' : '') + i.s;
      e = i.x + i.w;
    }
    l.s = s.replace(/\s+/g, ' ').trim();
  }
  return { vp, L, rot, it };
}
// legendas da página ("Fig. 3. …"), cada uma com todas as suas linhas
function captionsOf(L, W) {
  const wide = L.filter(l => l.x1 - l.x0 > W * 0.3);
  const mid = W / 2,
    two = wide.filter(l => l.x1 < mid + 8 || l.x0 > mid - 8).length > wide.length * 0.6 && wide.length > 8;
  const cont = l => L.some(p => p !== l && Math.abs(p.x0 - l.x0) < 3 && l.y - p.y > l.h * 0.7 && l.y - p.y < l.h * 1.45 && Math.abs(p.h - l.h) < l.h * 0.06);
  const caps = L.filter(l => CAP.test(l.s) && !cont(l));
  const blocks = caps.map(c => {
    const ls = [c];
    let last = c;
    for (const l of L.filter(l => l !== c && l.y > c.y - 2 && (l.y > c.y + 1 || l.x0 > c.x1 - 2)).sort((a, b) => a.y - b.y)) {
      if (l.x1 < c.x0 - 15 || l.x0 > c.x1 + (Math.abs(l.y - c.y) < 2 ? c.h * 5 : 15)) continue;
      if (two && c.x0 < mid - 20 && c.x1 < mid + 8 && l.x0 > mid - 8) continue;
      if (l.y - last.y > Math.max(last.h, l.h) * 2.1 || caps.includes(l) || Math.abs(l.h - c.h) > c.h * 0.45) break;
      if (ls.gap && l.y - last.y > ls.gap * 1.45 && l.y - last.y > c.h * 1.35) break;
      if (l.y - last.y > c.h * 0.8 && !ls.gap) ls.gap = l.y - last.y;
      ls.push(l);
      last = l;
    }
    return { c, ls, x0: Math.min(...ls.map(l => l.x0)), x1: Math.max(...ls.map(l => l.x1)), y0: c.y - c.h, y1: last.y + 3 };
  });
  return { wide, mid, two, blocks };
}
const capText = b => ord(b.ls).replace(/(\w)- (?=[a-z])/g, '$1');
// legenda mais perto de um retângulo [x, y, w, h] da página (para o recorte manual)
export async function captionNear(pdfjs, pg, [x, y, w, h]) {
  const { vp, L } = await linesOf(pdfjs, pg);
  const gap = b => Math.max(0, b.y0 - (y + h), y - b.y1) + Math.max(0, b.x0 - (x + w), x - b.x1);
  const b = captionsOf(L, vp.width).blocks.sort((p, q) => gap(p) - gap(q))[0];
  return b && gap(b) < 60 ? { id: CAP.exec(b.c.s)[2], cap: capText(b) } : null;
}
export async function figures(pdfjs, pdf, scale = 2, progress) {
  const out = [];
  let sizes = {};
  const pages = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const pg = await pdf.getPage(n),
      { vp, L, rot, it } = await linesOf(pdfjs, pg);
    it.forEach(i => {
      const k = Math.round(i.h * 2) / 2;
      sizes[k] = (sizes[k] || 0) + i.s.length;
    });
    pages.push({ n, pg, vp, L, rot });
  }
  if (!Object.keys(sizes).length) return []; // PDF escaneado: não há texto para achar as legendas
  const body = +Object.entries(sizes).sort((a, b) => b[1] - a[1])[0][0];
  const mask = await running(pages);
  for (const { n, pg, vp, L } of pages) {
    const W = vp.width,
      H = vp.height;
    if (!L.length) continue;
    const { wide, mid, two, blocks } = captionsOf(L, W);
    if (!blocks.length) continue;
    if (progress) progress(n, pdf.numPages);
    const cv = document.createElement('canvas');
    cv.width = W * scale;
    cv.height = H * scale;
    const g = cv.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#fff';
    g.fillRect(0, 0, cv.width, cv.height);
    await pg.render({ canvasContext: g, viewport: pg.getViewport({ scale }) }).promise;
    const [top, bot] = mask(g, n, scale);
    const med = a => (a.length ? a.sort((p, q) => p - q)[a.length >> 1] : null);
    const lr = med(wide.filter(l => l.x1 < mid + 8).map(l => l.x1)),
      rl = med(wide.filter(l => l.x0 > mid - 8).map(l => l.x0));
    const minx = Math.min(...wide.map(l => l.x0), W * 0.1),
      maxx = Math.max(...wide.map(l => l.x1), W * 0.9);
    for (const b of blocks) {
      const one = two && (b.x1 < mid + 8 || b.x0 > mid - 8);
      const X0 = one && b.x0 > mid - 8 ? Math.min(b.x0, rl || mid) - 5 : minx - 6,
        X1 = one && b.x1 < mid + 8 ? Math.max(b.x1, lr || mid) + 5 : maxx + 6,
        cw = X1 - X0;
      const inb = l => blocks.some(k => k.ls.includes(l));
      const isBody = l =>
        l.x1 > X0 + 3 &&
        l.x0 < X1 - 3 &&
        (inb(l) || (Math.min(l.x1, X1) - Math.max(l.x0, X0) > cw * 0.62 && l.h >= body * 0.85 && /[a-z]{3,}.*\s[a-z]{2,}/.test(l.s)));
      let up = Math.max(
        top ? top + 4 : H * 0.045,
        ...L.filter(l => l.y < b.y0 - 1 && (isBody(l) || (l.y < H * 0.075 && l.h <= body * 1.1))).map(l => l.y + l.h * 0.35),
      );
      for (let k = 0; k < 3; k++) {
        const z = L.find(
          l =>
            l.y > up + 1 &&
            l.y < b.y0 - 30 &&
            l.y - up < body * 2.4 &&
            l.x0 < X0 + 30 &&
            l.x1 > X0 &&
            l.h >= body * 0.85 &&
            l.h <= body * 1.35 &&
            /[a-z]{3,}/.test(l.s) &&
            L.some(m => isBody(m) && m.y < l.y && l.y - m.y < body * 2.6),
        );
        if (!z) break;
        up = z.y + z.h * 0.35;
      }
      const dn = Math.min(H * 0.95, bot - 1, ...L.filter(l => l.y > b.y1 + 1 && isBody(l)).map(l => l.y - l.h * 1.1));
      const trim = (ya, yb, xa = X0, xb = X1) => {
        const x = Math.max(0, Math.round(xa * scale)),
          y = Math.round(ya * scale),
          w = Math.min(cv.width - x, Math.round((xb - xa) * scale)),
          h = Math.round((yb - ya) * scale);
        if (h < 30 * scale) return null;
        const d = g.getImageData(x, y, w, h).data;
        let a = w,
          c = -1,
          t = h,
          e = -1;
        for (let j = 0; j < h; j++)
          for (let i = 0; i < w; i++) {
            const k = (j * w + i) * 4;
            if (d[k] + d[k + 1] + d[k + 2] < 720) {
              if (i < a) a = i;
              if (i > c) c = i;
              if (j < t) t = j;
              if (j > e) e = j;
            }
          }
        if (c < 0 || c - a < 50 * scale || e - t < 40 * scale) return null;
        {
          const cnt = j => {
            let q = 0;
            for (let i = a; i <= c; i++) {
              const k = (j * w + i) * 4;
              if (d[k] + d[k + 1] + d[k + 2] < 720) q++;
            }
            return q;
          };
          let j = t;
          while (j < t + 4 * scale && cnt(j) > (c - a) * 0.9) j++;
          /* fio separador da diagramação */ if (j > t && j < t + 4 * scale) {
            while (j < t + 4 * scale && cnt(j) > 0) j++;
            if (cnt(j) === 0 && cnt(j + 1) === 0 && cnt(j + 2) === 0) return trim(ya + (j + 1) / scale, yb, xa, xb);
          }
        }
        return { x: x + a - 6, y: y + t - 6, w: c - a + 13, h: e - t + 13 };
      };
      // legenda ao lado da figura
      const side = () => {
        if (b.x1 - b.x0 > W * 0.45) return null;
        const c = [];
        for (const [xa, xb] of [
          [minx - 6, b.x0 - 10],
          [b.x1 + 10, maxx + 6],
        ]) {
          if (xb - xa < W * 0.25) continue;
          const bl = L.filter(l => l.x1 > xa && l.x0 < xb && l.h >= body * 0.85 && l.x1 - l.x0 > W * 0.3 && /[a-z]{3,}.*\s[a-z]{2,}/.test(l.s));
          if (bl.some(l => l.y > b.y0 && l.y < b.y1)) continue;
          const t = trim(
            Math.max(H * 0.045, top ? top + 4 : 0, ...bl.filter(l => l.y < b.y1).map(l => l.y + l.h * 0.35)),
            Math.min(H * 0.95, bot - 1, ...bl.filter(l => l.y > b.y1).map(l => l.y - l.h * 1.1)),
            xa,
            xb,
          );
          if (t) c.push(t);
        }
        return c.sort((p, q) => q.w * q.h - p.w * p.h)[0] || null;
      };
      const r = trim(up, b.y0 - 2) || side() || trim(b.y1 + 2, dn);
      const txt = capText(b);
      if (!r) {
        out.push({ n, id: CAP.exec(b.c.s)[2], cap: txt, img: null });
        continue;
      }
      const o = document.createElement('canvas');
      o.width = r.w;
      o.height = r.h;
      const q = o.getContext('2d');
      q.fillStyle = '#fff';
      q.fillRect(0, 0, r.w, r.h);
      q.drawImage(cv, -r.x, -r.y);
      out.push({
        n,
        id: CAP.exec(b.c.s)[2],
        cap: txt,
        w: r.w,
        h: r.h,
        box: [r.x, r.y, r.w, r.h].map(v => Math.round((v / scale) * 10) / 10),
        img: o.toDataURL('image/png'),
      });
    }
  }
  return best(out);
}
