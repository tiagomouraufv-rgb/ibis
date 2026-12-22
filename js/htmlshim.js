// Script posto no começo de cada página HTML aberta no Leitor. Portado do HTMLTi 2.3 (shimDoApp): troca
// algumas funções do navegador para a página funcionar isolada como funciona num arquivo aberto direto.
// Vai para dentro da página como texto (shimDaPagina.toString()), por isso não pode usar nada de fora.
/* eslint-disable no-var */
export function shimDaPagina(init) {
  // a página não enxerga as funções nativas do app Android
  try { Object.defineProperty(window, 'AndroidBridge', { value: undefined, configurable: false, writable: false }); } catch (e) { /* não existe */ }
  var itens = init.itens || {}, aparelho = init.aparelho, pendente = false;
  function tem(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function enviarEstado() {
    if (pendente) return;
    pendente = true;
    Promise.resolve().then(function () { pendente = false; parent.postMessage({ lancador: 'estado', app: init.app, itens: itens }, '*'); });
  }
  function vivo(k) { var it = itens[k]; return it && !it.x ? it : null; }
  function marcar(k, v) { var it = vivo(k); if (it && it.v === v) return; itens[k] = { v: v, t: Date.now(), a: aparelho }; enviarEstado(); }
  function apagar(k) { if (vivo(k)) { itens[k] = { x: 1, t: Date.now(), a: aparelho }; enviarEstado(); } }
  function chaves(prefixo) { return Object.keys(itens).filter(function (k) { return k.indexOf(prefixo) === 0 && !itens[k].x; }).map(function (k) { return k.slice(prefixo.length); }); }
  function criarStorage(fonte) {
    var api = {
      getItem: function (k) { return fonte.ler(String(k)); },
      setItem: function (k, v) { fonte.gravar(String(k), String(v)); },
      removeItem: function (k) { fonte.apagar(String(k)); },
      clear: function () { fonte.chaves().forEach(function (k) { fonte.apagar(k); }); },
      key: function (i) { var ks = fonte.chaves(); return i >= 0 && i < ks.length ? ks[i] : null; }
    };
    Object.defineProperty(api, 'length', { get: function () { return fonte.chaves().length; }, configurable: true });
    return new Proxy(api, {
      get: function (t, p) { if (p in t) return t[p]; if (typeof p === 'string') { var v = fonte.ler(p); return v === null ? undefined : v; } return undefined; },
      set: function (t, p, v) { if (typeof p === 'string' && !(p in t)) fonte.gravar(p, String(v)); return true; },
      deleteProperty: function (t, p) { if (typeof p === 'string') fonte.apagar(p); return true; },
      has: function (t, p) { return (p in t) || (typeof p === 'string' && fonte.ler(p) !== null); },
      ownKeys: function () { return fonte.chaves(); },
      getOwnPropertyDescriptor: function (t, p) {
        if (typeof p === 'string') { var v = fonte.ler(p); if (v !== null) return { value: v, writable: true, enumerable: true, configurable: true }; }
        return undefined;
      }
    });
  }
  var memoria = {};
  var fonteLocal = { ler: function (k) { var it = vivo('l:' + k); return it ? it.v : null; }, gravar: function (k, v) { marcar('l:' + k, v); }, apagar: function (k) { apagar('l:' + k); }, chaves: function () { return chaves('l:'); } };
  var fonteSessao = { ler: function (k) { return tem(memoria, k) ? memoria[k] : null; }, gravar: function (k, v) { memoria[k] = v; }, apagar: function (k) { delete memoria[k]; }, chaves: function () { return Object.keys(memoria); } };
  function definir(nome, valor) { try { Object.defineProperty(window, nome, { value: valor, configurable: true, enumerable: true, writable: true }); } catch (e) { /* mantém o original */ } }
  definir('localStorage', criarStorage(fonteLocal));
  definir('sessionStorage', criarStorage(fonteSessao));
  // Mesmo formato do armazenamento dos artefatos do claude.ai (window.storage)
  if (typeof window.storage === 'undefined') definir('storage', {
    get: function (key, shared) { return Promise.resolve().then(function () { var it = vivo('s:' + key); if (!it) throw new Error('Chave não encontrada: ' + key); return { key: key, value: it.v, shared: !!shared }; }); },
    set: function (key, value, shared) { return Promise.resolve().then(function () { marcar('s:' + key, value); return { key: key, value: value, shared: !!shared }; }); },
    delete: function (key, shared) { return Promise.resolve().then(function () { var havia = !!vivo('s:' + key); apagar('s:' + key); return { key: key, deleted: havia, shared: !!shared }; }); },
    list: function (prefix, shared) { return Promise.resolve().then(function () { return { keys: chaves('s:').filter(function (k) { return !prefix || k.indexOf(prefix) === 0; }), prefix: prefix, shared: !!shared }; }); }
  });

  // Conversa com o Leitor
  var seq = 0, esperando = {};
  function pedir(tipo, dados) {
    return new Promise(function (res, rej) { var id = ++seq; esperando[id] = [res, rej]; parent.postMessage({ lancador: 'pedido', app: init.app, id: id, tipo: tipo, dados: dados }, '*'); });
  }
  window.addEventListener('message', function (e) {
    if (e.source !== window.parent) return;
    var m = e.data;
    if (!m || m.lancador !== 'resposta' || !esperando[m.id]) return;
    var p = esperando[m.id]; delete esperando[m.id];
    if (m.erro) p[1](new Error(m.erro)); else p[0](m.resultado);
  });

  // Bibliotecas: a cópia guardada entra como data:, mas a página continua vendo o endereço original
  // (MathJax e outras montam a partir dele o endereço das extensões). As que a página carrega depois,
  // por código, também passam pela cópia guardada no aparelho.
  var srcDesc = Object.getOwnPropertyDescriptor(HTMLScriptElement.prototype, 'src'), origem = new WeakMap(), fila = Promise.resolve();
  Object.defineProperty(HTMLScriptElement.prototype, 'src', {
    configurable: true, enumerable: true,
    get: function () { return origem.get(this) || this.getAttribute('data-copia-de') || srcDesc.get.call(this); },
    set: function (u) {
      var el = this; u = String(u);
      if (!/^(https?:)?\/\//i.test(u) || el.type === 'module') { origem.delete(el); srcDesc.set.call(el, u); return; }
      if (u.slice(0, 2) === '//') u = 'https:' + u;
      origem.set(el, u);
      var copia = pedir('lib', { url: u }).catch(function () { return u; });
      fila = fila.then(function () { return copia; }).then(function (d) { if (origem.get(el) === u) srcDesc.set.call(el, d); });
    }
  });

  // Arquivos que o app gera (downloads) vão para exportados
  var blobs = {}, criarUrl = URL.createObjectURL, revogarUrl = URL.revokeObjectURL;
  URL.createObjectURL = function (obj) { var u = criarUrl.call(URL, obj); if (obj instanceof Blob) blobs[u] = obj; return u; };
  URL.revokeObjectURL = function (u) { setTimeout(function () { delete blobs[u]; revogarUrl.call(URL, u); }, 120000); };
  function exportar(conteudo, nome, opcoes) {
    var blob = conteudo instanceof Blob ? conteudo : new Blob([conteudo == null ? '' : conteudo], { type: 'text/plain' });
    return pedir('exportar', { blob: blob, nome: nome || 'arquivo', perguntar: !(opcoes && opcoes.perguntar === false) });
  }
  function capturarAncora(a) {
    if (!a || !a.hasAttribute || !a.hasAttribute('download')) return false;
    var href = a.href || '', nome = a.getAttribute('download') || '';
    if (blobs[href]) { exportar(blobs[href], nome); return true; }
    if (/^data:/i.test(href)) { fetch(href).then(function (r) { return r.blob(); }).then(function (b) { exportar(b, nome); }); return true; }
    return false;
  }
  var cliqueAncora = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () { if (capturarAncora(this)) return; return cliqueAncora.apply(this, arguments); };

  // Quando o app pede um arquivo, o Leitor mostra a pasta do app primeiro
  function paraFiles(lista) { return (lista || []).map(function (f) { return new File([f.blob], f.nome, { type: f.blob.type || '', lastModified: f.modificado || Date.now() }); }); }
  function escolherPara(input) {
    pedir('escolher', { accept: input.accept || '', multiple: !!input.multiple }).then(function (lista) {
      var files = paraFiles(lista);
      if (!files.length) { input.dispatchEvent(new Event('cancel')); return; }
      var dt = new DataTransfer();
      files.forEach(function (f) { dt.items.add(f); });
      input.files = dt.files;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
  }
  var cliqueInput = HTMLInputElement.prototype.click;
  HTMLInputElement.prototype.click = function () { if (this.type === 'file') { escolherPara(this); return; } return cliqueInput.apply(this, arguments); };
  if (HTMLInputElement.prototype.showPicker) {
    var mostrar = HTMLInputElement.prototype.showPicker;
    HTMLInputElement.prototype.showPicker = function () { if (this.type === 'file') { escolherPara(this); return; } return mostrar.apply(this, arguments); };
  }
  document.addEventListener('click', function (e) {
    var alvo = e.target;
    if (!alvo || !alvo.closest) return;
    var a = alvo.closest('a[download]');
    if (a && capturarAncora(a)) { e.preventDefault(); return; }
    if (alvo.tagName === 'INPUT' && alvo.type === 'file') { e.preventDefault(); escolherPara(alvo); }
  }, true);
  function acceptDeTipos(types) {
    var out = [];
    (types || []).forEach(function (t) { Object.keys(t.accept || {}).forEach(function (mime) { out.push(mime); [].concat(t.accept[mime] || []).forEach(function (x) { out.push(x); }); }); });
    return out.join(',');
  }
  definir('showOpenFilePicker', function (opts) {
    return pedir('escolher', { accept: acceptDeTipos(opts && opts.types), multiple: !!(opts && opts.multiple) }).then(function (lista) {
      var files = paraFiles(lista);
      if (!files.length) throw new DOMException('Nenhum arquivo escolhido.', 'AbortError');
      return files.map(function (f) { return { kind: 'file', name: f.name, getFile: function () { return Promise.resolve(f); } }; });
    });
  });
  definir('showSaveFilePicker', function (opts) {
    var nome = (opts && opts.suggestedName) || 'arquivo', partes = [];
    var gravador = {
      write: function (d) { if (d && typeof d === 'object' && !(d instanceof Blob) && !(d instanceof ArrayBuffer) && !ArrayBuffer.isView(d) && d.type === 'write') d = d.data; partes.push(d); return Promise.resolve(); },
      seek: function () { return Promise.resolve(); },
      truncate: function () { return Promise.resolve(); },
      abort: function () { partes = []; return Promise.resolve(); },
      close: function () { return exportar(new Blob(partes), nome).then(function () {}); }
    };
    return Promise.resolve({ kind: 'file', name: nome, createWritable: function () { partes = []; return Promise.resolve(gravador); }, getFile: function () { return Promise.resolve(new File(partes, nome)); } });
  });

  // O app roda em srcdoc, que herda o endereço do Leitor: um link "#aba" carregaria o Leitor
  // dentro do app. Aqui ele vira só uma troca de #, como num arquivo aberto direto.
  document.addEventListener('click', function (e) {
    var t = e.target;
    if (e.defaultPrevented || !t || !t.closest) return;
    var a = t.closest('a[href]');
    var h = a && a.getAttribute('href');
    if (!h || a.hasAttribute('download')) return;
    if (/^https?:/i.test(h) && e.isTrusted) { e.preventDefault(); pedir('abrir', { url: a.href }).catch(function () {}); return; }
    if (h.charAt(0) !== '#' || (a.target && a.target !== '_self')) return;
    e.preventDefault();
    if (h === '#' || h === '#top') { window.scrollTo(0, 0); if (location.hash) location.hash = ''; return; }
    location.hash = h;
  });
  ['pushState', 'replaceState'].forEach(function (nome) {
    var orig = history[nome];
    history[nome] = function (estado, titulo, url) {
      try { return orig.apply(history, arguments); }
      catch (e) {
        var frag = typeof url === 'string' && url.indexOf('#') >= 0 ? url.slice(url.indexOf('#')) : null;
        try { return frag ? orig.call(history, estado, titulo, 'about:srcdoc' + frag) : orig.call(history, estado, titulo); }
        catch (e2) { return orig.call(history, estado, titulo); }
      }
    };
  });

  // LaTeX: se a página terminar de carregar e ainda houver fórmula sem renderizar (biblioteca que não
  // carregou, carregou fora de ordem ou não existe), o Leitor renderiza com o KaTeX dele. Só mexe no que
  // está visível; o resto é feito quando a aba ou a resposta aparece.
  var LATEX = /\\\(|\\\[|\$\$|\\begin\{(equation|align|gather|multline|eqnarray|alignat|CD)\*?\}/;
  var IGNORAR = /^(SCRIPT|NOSCRIPT|STYLE|TEXTAREA|PRE|CODE|OPTION|SVG|MATH|MJX-CONTAINER|ANNOTATION)$/;
  var CLASSES = ['katex', 'MathJax', 'nao-latex', 'tex2jax_ignore'];
  var DELIMS = [{ left: '$$', right: '$$', display: true }, { left: '\\[', right: '\\]', display: true }, { left: '\\(', right: '\\)', display: false }];
  ['equation', 'equation*', 'align', 'align*', 'gather', 'gather*', 'multline', 'CD'].forEach(function (n) { DELIMS.push({ left: '\\begin{' + n + '}', right: '\\end{' + n + '}', display: true }); });
  var tentados = new WeakSet();
  function mjTex() { var m = window.MathJax; return (m && ((m.config && m.config.tex) || m.tex)) || {}; }
  // $x$ só quando a própria página diz que usa (sem isso, "R$ 10 e R$ 20" viraria fórmula)
  function usaCifrao() {
    var l = mjTex().inlineMath;
    if (l && l.some && l.some(function (d) { return d && d[0] === '$'; })) return true;
    return Array.prototype.some.call(document.scripts, function (s) { return !s.src && s.textContent.length < 200000 && s.textContent.indexOf('shimDaPagina') < 0 && /left\s*:\s*(['"])\$\1/.test(s.textContent); });
  }
  // comandos que a página definiu para o MathJax (\ket, \bra…) valem também aqui
  function macros() {
    var out = {}, m = mjTex().macros || {};
    Object.keys(m).forEach(function (k) {
      var v = m[k];
      if (typeof v === 'string') out['\\' + k] = v;
      else if (v && typeof v[0] === 'string' && v.length < 3) out['\\' + k] = v[0];
    });
    return out;
  }
  function latexVisivel(re) {
    var out = [], w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), n;
    while ((n = w.nextNode())) {
      if (!re.test(n.nodeValue)) continue;
      var p = n.parentElement, ok = !!p && !tentados.has(p);
      for (var e = p; ok && e; e = e.parentElement) if (IGNORAR.test(e.tagName.toUpperCase()) || CLASSES.some(function (c) { return e.classList.contains(c); })) ok = false;
      if (ok && p.getClientRects().length && out.indexOf(p) < 0) out.push(p);
    }
    return out;
  }
  var katexPronto = null, renderizando = false;
  function carregarKatex() {
    if (!katexPronto) katexPronto = pedir('latex', {}).then(function (k) {
      var st = document.createElement('style'); st.setAttribute('data-leitor', 'katex'); st.textContent = k.css;
      (document.head || document.documentElement).appendChild(st);
      // cópia própria, sem mexer no window.katex da página (se houver)
      var antigo = window.katex, antigoRender = window.renderMathInElement;
      (0, eval)(k.js); (0, eval)(k.auto);
      var meu = { katex: window.katex, render: window.renderMathInElement };
      window.katex = antigo; window.renderMathInElement = antigoRender;
      return meu;
    }).catch(function (e) { katexPronto = null; throw e; });
    return katexPronto;
  }
  function renderizarLatex() {
    if (renderizando || !document.body) return;
    var cifrao = usaCifrao(), lista = latexVisivel(cifrao ? new RegExp(LATEX.source + '|\\$[^$\\n]+\\$') : LATEX);
    if (!lista.length) return;
    renderizando = true;
    var delims = cifrao ? DELIMS.concat([{ left: '$', right: '$', display: false }]) : DELIMS, defs = macros();
    carregarKatex().then(function (k) {
      return new Promise(function (fim) {
        (function lote() {
          var t0 = performance.now(), antes = window.katex;
          window.katex = k.katex;   // o auto-render usa window.katex
          try {
            while (lista.length && performance.now() - t0 < 40) {
              var p = lista.shift(); tentados.add(p);
              try { k.render(p, { delimiters: delims, macros: defs, throwOnError: false, strict: 'ignore', trust: false, ignoredClasses: CLASSES }); } catch (e) { /* segue para a próxima */ }
            }
          } finally { window.katex = antes; }
          if (lista.length) setTimeout(lote, 0); else fim();
        })();
      });
    }).catch(function () {}).then(function () { renderizando = false; });
  }
  var esperaLatex = null, carregou = false;
  // MathJax da página funcionando: espera ele parar de mexer na página, para não renderizar por cima dele
  function agendarLatex(ms) {
    if (!carregou) return;
    var mj = window.MathJax && window.MathJax.typesetPromise;
    if (esperaLatex) { if (!mj) return; clearTimeout(esperaLatex); }
    esperaLatex = setTimeout(function () { esperaLatex = null; renderizarLatex(); }, mj ? Math.max(ms, 4000) : ms);
  }
  function mudou(ms) {
    return function (lista) {
      for (var i = 0; i < lista.length; i++) if (lista[i].type !== 'attributes' && lista[i].target.nodeType === 1) tentados.delete(lista[i].target);
      agendarLatex(ms);
    };
  }
  function comecarLatex() {
    if (carregou) return;
    carregou = true;
    agendarLatex(1200);   // tempo para a biblioteca da própria página renderizar primeiro
    new MutationObserver(mudou(400)).observe(document.body || document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'hidden', 'open'] });
  }
  window.addEventListener('load', comecarLatex);
  document.addEventListener('DOMContentLoaded', function () { setTimeout(comecarLatex, 8000); });   // biblioteca travada na rede

  // altura da página, para o cartão dentro das notas
  function altura() {
    var b = document.body; if (!b) return;
    parent.postMessage({ lancador: 'altura', app: init.app, h: Math.ceil(b.getBoundingClientRect().bottom + window.scrollY + (parseFloat(getComputedStyle(b).marginBottom) || 0)) }, '*');
  }
  window.addEventListener('load', function () { altura(); if (window.ResizeObserver && document.body) new ResizeObserver(altura).observe(document.body); setTimeout(altura, 600); });

  // API para os apps feitos para o Leitor
  definir('lancador', {
    versao: 2,
    app: init.nome,
    salvarArquivo: function (nome, conteudo, opcoes) { return exportar(conteudo, nome, opcoes); },
    listarArquivos: function (pasta) { return pedir('listar', { pasta: pasta || '' }); },
    lerArquivo: function (caminho) { return pedir('ler', { caminho: caminho }); },
    escolherArquivo: function (opcoes) { return pedir('escolher', { accept: (opcoes && opcoes.accept) || '', multiple: !!(opcoes && opcoes.multiple) }).then(paraFiles); }
  });
}
