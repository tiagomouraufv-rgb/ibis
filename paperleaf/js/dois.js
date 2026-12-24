// Duas páginas na mesma tela: cada lado é um Paperleaf inteiro, então dá para ter duas notas abertas ao mesmo tempo.
(() => {
  const D = document.getElementById('d'), E = document.getElementById('e'), R = document.getElementById('r'), B = document.getElementById('b');
  const q = new URLSearchParams(location.hash.slice(1)), url = r => 'index.html#/' + (r || 'home'); let uso = E;
  E.src = url(q.get('e')); R.src = url(q.get('d'));
  const F = [E, R], vivos = () => F.filter(f => !f.hidden), de = w => F.find(f => f.contentWindow === w), outro = f => f === E ? R : E;
  const marca = () => { D.classList.toggle('um', vivos().length < 2); for (const f of F) try { f.contentDocument.documentElement.toggleAttribute('data-lado', !f.hidden && vivos().length > 1); } catch (e) { /* ainda abrindo */ } rota(); };
  const rota = () => { try { const h = f => f.hidden ? '' : f.contentWindow.location.hash.replace(/^#\/?/, ''); history.replaceState(null, '', '#' + new URLSearchParams(h(R) && h(E) ? { e: h(E), d: h(R) } : { e: h(E) || h(R), um: 1 })); } catch (e) { /* ainda abrindo */ } };
  window.__pl = {
    lados: () => vivos().length, rota,
    pronto: w => { marca(); w.addEventListener('pointerdown', () => { uso = de(w); }, true); w.addEventListener('focus', () => { uso = de(w); }); },
    // abre no lado que não é o de quem pediu (e traz o lado de volta, se estava fechado)
    abrir: async (w, r) => { const f = outro(de(w)); if (f.hidden) { f.hidden = false; f.src = 'about:blank'; await new Promise(k => setTimeout(k, 30)); f.src = url(r); marca(); return; } if (await f.contentWindow.__sair?.() === false) return; f.contentWindow.__ir ? f.contentWindow.__ir(r) : (f.src = url(r)); },
    fechar: async w => { const f = de(w); if (await f.contentWindow.__sair?.() === false) return; f.hidden = true; f.src = 'about:blank'; uso = outro(f); marca(); },
  };
  if (q.get('um')) { R.hidden = true; R.src = 'about:blank'; marca(); }

  // ---------- a divisória ----------
  const deitada = () => getComputedStyle(B).cursor === 'row-resize', por = p => { p = Math.min(.8, Math.max(.2, p)); D.style.setProperty('--a', p + 'fr'); D.style.setProperty('--b', 1 - p + 'fr'); localStorage.setItem('paperleaf-divisao', p); };
  let p0 = +localStorage.getItem('paperleaf-divisao') || .5; por(p0);
  B.onpointerdown = e => { B.setPointerCapture(e.pointerId); D.classList.add('puxa'); B.onpointermove = m => por(p0 = deitada() ? m.clientY / innerHeight : m.clientX / innerWidth); };
  B.onpointerup = B.onpointercancel = () => { B.onpointermove = null; D.classList.remove('puxa'); };
  B.ondblclick = () => por(p0 = .5); B.onkeydown = e => { const k = { ArrowLeft: -.05, ArrowUp: -.05, ArrowRight: .05, ArrowDown: .05 }[e.key]; if (k) { e.preventDefault(); por(p0 = Math.min(.8, Math.max(.2, p0 + k))); } };

  // ---------- Android: o app fala com a página de fora, e ela repassa ----------
  const todos = (n, ...a) => vivos().forEach(f => f.contentWindow[n]?.(...a)), um = (n, ...a) => (uso.hidden ? outro(uso) : uso).contentWindow[n]?.(...a);
  for (const n of ['__nativeCb', '__temaMudou', '__janMsg', '__updProgress']) window[n] = (...a) => todos(n, ...a);
  window.__envio = () => vivos()[0].contentWindow.__envio?.(); window.__rota = () => um('__rota');
  window.__voltar = () => um('__voltar') || (vivos().length > 1 ? (window.__pl.fechar(uso.contentWindow), true) : false);
  window.__nativeDrop = (x, y, ...r) => { const f = vivos().find(f => { const c = f.getBoundingClientRect(); return x >= c.left && x <= c.right && y >= c.top && y <= c.bottom; }); if (f) { const c = f.getBoundingClientRect(); f.contentWindow.__nativeDrop?.(x - c.left, y - c.top, ...r); } };
})();
