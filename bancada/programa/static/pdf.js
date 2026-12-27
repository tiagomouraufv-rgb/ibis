// Bancada TeX — visualizador de PDF (pdf.js), usado no painel e na janela separada.
import * as pdfjsLib from "./vendor/pdf.min.mjs";
pdfjsLib.GlobalWorkerOptions.workerSrc = new URL("./vendor/pdf.worker.min.mjs", import.meta.url).href;

export class PdfPane {
  constructor(box, opts = {}) {
    this.box = box;
    this.opts = opts;
    this.doc = null;
    this.zoom = "largura";
    this.escala = 1;
    this.paginas = [];
    this.carregando = null;
    box.classList.add("pdf-rolagem");
    this.obs = new IntersectionObserver(es => {
      for (const e of es) if (e.isIntersecting) this._desenha(e.target._pg);
    }, { root: box, rootMargin: "600px 0px" });
    box.addEventListener("scroll", () => this._avisaPagina(), { passive: true });
    new ResizeObserver(() => { if (this.zoom === "largura" && this.doc) this._layout(true); }).observe(box);
  }

  async carregar(url) {
    const meu = Symbol();
    this.carregando = meu;
    const fracao = this.box.scrollHeight ? this.box.scrollTop / this.box.scrollHeight : 0;
    const esq = this.box.scrollLeft;
    let doc;
    try {
      doc = await pdfjsLib.getDocument({ url: url + (url.includes("?") ? "&" : "?") + "t=" + Date.now() }).promise;
    } catch (e) {
      if (this.carregando === meu) this._vazio("O PDF ainda não foi gerado. Clique em Compilar.");
      return false;
    }
    if (this.carregando !== meu) return false;
    const vps = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const p = await doc.getPage(i);
      vps.push({ pagina: p, base: p.getViewport({ scale: 1 }) });
    }
    if (this.carregando !== meu) return false;
    if (this.doc) this.doc.destroy();
    this.doc = doc;
    this.paginas = vps.map((v, i) => ({ n: i + 1, ...v, el: null, canvas: null, escalaDesenho: 0 }));
    this._layout(false);
    this.box.scrollTop = fracao * this.box.scrollHeight;
    this.box.scrollLeft = esq;
    this._avisaPagina();
    return true;
  }

  _vazio(msg) {
    this.box.innerHTML = "";
    const d = document.createElement("div");
    d.className = "pdf-vazio";
    d.textContent = msg;
    this.box.appendChild(d);
    this.paginas = [];
  }

  _calcEscala() {
    if (this.zoom === "largura") {
      const larg = Math.max(...this.paginas.map(p => p.base.width), 1);
      return Math.max(0.2, (this.box.clientWidth - 28) / larg);
    }
    return this.zoom;
  }

  _layout(manterPosicao) {
    const fracao = manterPosicao && this.box.scrollHeight ? this.box.scrollTop / this.box.scrollHeight : null;
    this.escala = this._calcEscala();
    this.obs.disconnect();
    this.box.innerHTML = "";
    for (const p of this.paginas) {
      const el = document.createElement("div");
      el.className = "pdf-pagina";
      el.style.width = Math.floor(p.base.width * this.escala) + "px";
      el.style.height = Math.floor(p.base.height * this.escala) + "px";
      el._pg = p;
      p.el = el;
      p.canvas = null;
      p.escalaDesenho = 0;
      el.addEventListener("dblclick", ev => {
        const r = el.getBoundingClientRect();
        const x = (ev.clientX - r.left) / this.escala, y = (ev.clientY - r.top) / this.escala;
        this.opts.aoDuploClique && this.opts.aoDuploClique(p.n, x, y);
      });
      this.box.appendChild(el);
      this.obs.observe(el);
    }
    if (fracao !== null) this.box.scrollTop = fracao * this.box.scrollHeight;
    this.opts.aoZoom && this.opts.aoZoom(this.escala);
  }

  async _desenha(p) {
    if (!p || p.escalaDesenho === this.escala) return;
    const escala = this.escala;
    p.escalaDesenho = escala;
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const vp = p.pagina.getViewport({ scale: escala * dpr });
    const c = document.createElement("canvas");
    c.width = Math.floor(vp.width);
    c.height = Math.floor(vp.height);
    c.style.width = Math.floor(p.base.width * escala) + "px";
    c.style.height = Math.floor(p.base.height * escala) + "px";
    try {
      await p.pagina.render({ canvasContext: c.getContext("2d"), viewport: vp }).promise;
    } catch (e) { p.escalaDesenho = 0; return; }
    if (p.escalaDesenho !== escala || !p.el) return;
    if (p.canvas) p.canvas.remove();
    p.canvas = c;
    p.el.prepend(c);
  }

  _avisaPagina() {
    if (!this.paginas.length) return;
    const meio = this.box.scrollTop + this.box.clientHeight / 3;
    let atual = 1;
    for (const p of this.paginas) if (p.el && p.el.offsetTop <= meio) atual = p.n;
    this.paginaAtual = atual;
    this.opts.aoMudarPagina && this.opts.aoMudarPagina(atual, this.paginas.length);
  }

  setZoom(z) {
    if (z === "mais") z = Math.min(5, this.escala * 1.2);
    if (z === "menos") z = Math.max(0.25, this.escala / 1.2);
    this.zoom = z;
    if (this.doc) this._layout(true);
  }

  destacar(pagina, x, y, w, h) {
    const p = this.paginas[pagina - 1];
    if (!p || !p.el) return;
    const alvo = p.el.offsetTop + y * this.escala - this.box.clientHeight / 3;
    this.box.scrollTo({ top: Math.max(0, alvo), behavior: "smooth" });
    const m = document.createElement("div");
    m.className = "pdf-marca";
    m.style.left = Math.max(0, x * this.escala - 4) + "px";
    m.style.top = Math.max(0, y * this.escala - 3) + "px";
    m.style.width = Math.max(30, (w || 300) * this.escala + 8) + "px";
    m.style.height = Math.max(14, (h || 12) * this.escala + 6) + "px";
    p.el.appendChild(m);
    setTimeout(() => m.remove(), 2200);
  }
}

// miniatura da 1ª página de um PDF (para o assistente de figuras). Devolve o canvas e o tamanho natural em pontos.
export async function miniaturaPdf(url, larguraPx, fundo = true) {
  const doc = await pdfjsLib.getDocument({ url }).promise;
  const pg = await doc.getPage(1);
  const base = pg.getViewport({ scale: 1 });
  const esc = larguraPx / base.width;
  const vp = pg.getViewport({ scale: esc });
  const c = document.createElement("canvas");
  c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
  const ctx = c.getContext("2d");
  if (fundo) { ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height); }
  await pg.render({ canvasContext: ctx, viewport: vp, background: fundo ? "#ffffff" : "rgba(0,0,0,0)" }).promise;
  doc.destroy();
  return { canvas: c, bp: [base.width, base.height] };
}
