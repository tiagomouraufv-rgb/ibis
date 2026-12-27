// Bancada TeX — interface (Fase 1)
import * as CM from "./vendor/cm.js";
import katex from "./vendor/katex/katex.mjs";
import * as D from "./dados-latex.js";
import { PdfPane } from "./pdf.js";
import * as AUX from "./auxiliar.js";
import { abrirAssistenteFiguras } from "./figuras.js";
import { abrirTabelaMatriz } from "./tabelas.js";
import * as EX from "./extras.js";
import * as COE from "./coedicao.js";
import { abrirTiTikz, instalarPacotes as ttInstalar } from "./titikz.js";

// ------------------------------------------------------------------ utilidades
const $ = (s, r = document) => r.querySelector(s);
const enc = encodeURIComponent;
function el(tag, attrs = {}, ...filhos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (k === "html") e.innerHTML = v;
    else if (k === "class") e.className = v;
    else e.setAttribute(k, v === true ? "" : v);
  }
  for (const f of filhos.flat()) if (f != null && f !== false) e.append(f.nodeType ? f : String(f));
  return e;
}
async function api(url, opts = {}) {
  const r = await fetch(url, opts);
  const ct = r.headers.get("content-type") || "";
  const d = ct.includes("json") ? await r.json() : await r.text();
  if (!r.ok) throw new Error((d && d.erro) || d || "Erro " + r.status);
  return d;
}
const post = (url, corpo) => api(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo || {}) });
const guarda = { ler(k, p) { try { const v = localStorage.getItem("bancada:" + k); return v == null ? p : JSON.parse(v); } catch { return p; } },
  gravar(k, v) { try { localStorage.setItem("bancada:" + k, JSON.stringify(v)); } catch {} } };
let toastTimer;
function aviso(msg, ms = 3500) {
  let t = $(".aviso-toast");
  if (!t) { t = el("div", { class: "aviso-toast", role: "status" }); document.body.append(t); }
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), ms);
}
function tempoRel(seg) {
  const d = Date.now() / 1000 - seg;
  if (d < 60) return "agora";
  if (d < 3600) return "há " + Math.round(d / 60) + " min";
  if (d < 86400) return "há " + Math.round(d / 3600) + " h";
  if (d < 172800) return "ontem";
  return "há " + Math.round(d / 86400) + " dias";
}
function tex2html(t, display = false) {
  try { return katex.renderToString(t, { throwOnError: false, displayMode: display, macros: { ...MACROS } }); }
  catch { return t; }
}
function modal({ titulo, campos = [], ok = "OK", texto = "" }) {
  return new Promise(res => {
    const inputs = {};
    const erro = el("div", { class: "erro-msg" });
    const fechar = v => { fundo.remove(); res(v); };
    const form = el("form", { class: "modal", onsubmit: e => { e.preventDefault(); const v = {}; for (const [k, i] of Object.entries(inputs)) v[k] = i.value.trim(); if (campos.some(c => c.obrigatorio && !v[c.nome])) { erro.textContent = "Preencha os campos."; return; } fechar(v); } },
      el("h2", {}, titulo), texto ? el("div", { style: "font-size:14px;line-height:1.5;color:#4A5260" }, texto) : null,
      ...campos.map(c => {
        let i;
        if (c.opcoes) i = el("select", { class: "campo" }, ...c.opcoes.map(o => el("option", { value: o, selected: o === c.valor }, o)));
        else i = el("input", { class: "campo", type: c.tipo || "text", value: c.valor || "", placeholder: c.dica || "", min: c.min, max: c.max });
        inputs[c.nome] = i;
        return el("label", {}, c.rotulo, i);
      }), erro,
      el("div", { class: "botoes" }, el("button", { type: "button", class: "bt", onclick: () => fechar(null) }, "Cancelar"), el("button", { type: "submit", class: "bt-prim" }, ok)));
    const fundo = el("div", { class: "fundo-modal", onclick: e => { if (e.target === fundo) fechar(null); } }, form);
    document.body.append(fundo);
    const primeiro = Object.values(inputs)[0];
    if (primeiro) { primeiro.focus(); primeiro.select && primeiro.select(); }
    else form.querySelector(".bt-prim").focus();
  });
}
let menuAberto = null;
function fecharMenu() { if (menuAberto) { menuAberto.remove(); menuAberto = null; } }
function menuEm(x, y, itens) {
  fecharMenu();
  const m = el("div", { class: "menu", role: "menu" });
  for (const it of itens) {
    if (!it) continue;
    if (it.sep) { m.append(el("div", { class: "sep" })); continue; }
    if (it.titulo) { m.append(el("div", { class: "titulo" }, it.titulo)); continue; }
    if (it.no) { m.append(it.no); continue; }
    m.append(el("button", { class: "item", role: "menuitem", onclick: () => { fecharMenu(); it.acao(); } },
      it.pv != null ? el("span", { class: "pv", html: it.pv }) : null, el("span", { class: "rotulo" }, it.rotulo),
      it.cmd ? el("span", { class: "cmd" }, it.cmd) : null));
  }
  document.body.append(m);
  menuAberto = m;
  const r = m.getBoundingClientRect();
  m.style.left = Math.max(6, Math.min(x, innerWidth - r.width - 6)) + "px";
  m.style.top = Math.max(6, Math.min(y, innerHeight - r.height - 6)) + "px";
  const f = m.querySelector(".item"); if (f) f.focus({ preventScroll: true });
  return m;
}
document.addEventListener("pointerdown", e => { if (menuAberto && !menuAberto.contains(e.target)) fecharMenu(); }, true);
document.addEventListener("keydown", e => { if (e.key === "Escape") fecharMenu(); });
async function copiar(txt) {
  try { await navigator.clipboard.writeText(txt); return true; }
  catch { const t = el("textarea", {}, txt); document.body.append(t); t.select(); const ok = document.execCommand("copy"); t.remove(); return ok; }
}

// --------------------------------------------------------------- KaTeX macros
const MACROS = {
  "\\ket": "\\left|#1\\right\\rangle", "\\bra": "\\left\\langle#1\\right|", "\\braket": "\\left\\langle#1\\middle|#2\\right\\rangle",
  "\\mel": "\\left\\langle#1\\middle|#2\\middle|#3\\right\\rangle", "\\expval": "\\left\\langle#1\\right\\rangle",
  "\\abs": "\\left|#1\\right|", "\\norm": "\\left\\|#1\\right\\|", "\\dv": "\\frac{\\mathrm{d}#1}{\\mathrm{d}#2}",
  "\\pdv": "\\frac{\\partial#1}{\\partial#2}", "\\bm": "\\boldsymbol{#1}", "\\vb": "\\mathbf{#1}", "\\qty": "\\left(#1\\right)",
  "\\grad": "\\nabla", "\\curl": "\\nabla\\times", "\\SI": "#1\\,\\mathrm{#2}", "\\si": "\\mathrm{#1}", "\\num": "#1",
  "\\nano": "n", "\\micro": "\\mu ", "\\milli": "m", "\\kilo": "k", "\\mega": "M", "\\pico": "p", "\\centi": "c", "\\giga": "G",
  "\\meter": "m", "\\metre": "m", "\\second": "s", "\\gram": "g", "\\watt": "W", "\\hertz": "Hz", "\\newton": "N", "\\joule": "J",
  "\\volt": "V", "\\ampere": "A", "\\kelvin": "K", "\\percent": "\\%", "\\per": "/", "\\electronvolt": "eV", "\\square": "\\Box",
};

// ===================================================================== INÍCIO
let INFO = null;
async function mostrarInicio() {
  $("#editor").hidden = true; $("#auxiliar").hidden = true; $("#inicio").hidden = false; document.title = "Bancada TeX";
  fecharProjeto();
  const [info, lista, modelos] = await Promise.all([api("/api/info"), api("/api/projetos"), api("/api/modelos")]);
  INFO = info;
  $("#in-aparelho").textContent = (info.aparelho === "tablet" ? "Tablet" : "Notebook");
  $("#in-aparelho").title = "Projetos em " + info.dados;
  $("#in-versao").textContent = "Versão " + info.versao + " · Procurar atualização"; $("#in-versao").onclick = configAtualiza;
  const alerta = $("#in-alerta"); alerta.innerHTML = "";
  if (!info.tex.pdflatex) alerta.append(el("div", { class: "alerta" }, el("b", {}, "O TeX Live não foi encontrado neste aparelho. "),
    "Os projetos abrem e podem ser editados, mas para compilar é preciso instalar o TeX Live. Veja o passo a passo no arquivo LEIA-ME."));
  const linkP = r => "#/p/" + enc(r.pasta) + "/" + enc(r.nome);
  const c = $("#in-continuar"), ult = lista.recentes[0];
  if (ult) {
    c.hidden = false; c.href = linkP(ult); c.innerHTML = "";
    c.append(el("div", { style: "flex:1 1 280px;min-width:0" }, el("div", { class: "rot" }, "CONTINUAR DE ONDE PAROU"),
      el("div", { class: "t" }, ult.nome),
      el("div", { class: "s" }, [ult.arquivo, ult.linha ? "linha " + ult.linha : null, "editado no " + (ult.aparelho || "notebook") + " " + tempoRel(ult.quando)].filter(Boolean).join(" · "))),
      el("span", { class: "bt-prim" }, "Abrir →"));
  } else c.hidden = true;
  const rec = $("#in-recentes"); rec.innerHTML = "";
  if (!lista.recentes.length) rec.append(el("p", { class: "em-breve" }, "Os projetos que você abrir aparecem aqui."));
  for (const r of lista.recentes.slice(0, 5)) {
    rec.append(el("a", { class: "proj-linha", href: linkP(r) }, el("div", { class: "info" }, el("div", { class: "t" }, r.nome),
      el("div", { class: "s" }, r.pasta + " · " + tempoRel(r.quando) + " · " + (r.aparelho || "")))));
  }
  let sel = guarda.ler("pasta", null);
  if (!lista.pastas.find(p => p.nome === sel)) sel = lista.pastas[0] && lista.pastas[0].nome;
  const grade = $("#in-pastas"), lst = $("#in-lista");
  const desenha = () => {
    grade.innerHTML = ""; lst.innerHTML = "";
    for (const p of lista.pastas) grade.append(el("button", { class: "pasta" + (p.nome === sel ? " ativa" : ""), onclick: () => { sel = p.nome; guarda.gravar("pasta", sel); desenha(); } },
      el("span", { class: "t" }, p.nome), el("span", { class: "n" }, p.projetos.length)));
    const pasta = lista.pastas.find(p => p.nome === sel);
    if (!pasta) return;
    lst.append(el("h3", { style: "font-size:12px;color:#5B6370;margin:6px 2px 2px;letter-spacing:.04em" }, pasta.nome.toUpperCase()));
    if (!pasta.projetos.length) lst.append(el("p", { class: "em-breve" }, "Pasta vazia. ", el("button", { class: "bt", onclick: () => apagarPasta(pasta.nome) }, "Apagar pasta")));
    for (const pr of pasta.projetos) {
      lst.append(el("div", { class: "proj-linha" },
        el("a", { class: "info", href: linkP(pr), style: "text-decoration:none;color:inherit" }, el("div", { class: "t" }, pr.nome), el("div", { class: "s" }, tempoRel(pr.modificado) + " · " + (pr.principal || "sem arquivo principal"))),
        pr.compartilhado ? el("span", { class: "selo co-selo", title: "Compartilhado pelo GitHub: " + pr.compartilhado }, "👥 coedição") : null,
        pr.classe ? el("span", { class: "selo" }, pr.classe) : null,
        el("button", { class: "mini", "aria-label": "Mais opções", onclick: e => menuProjeto(e, pr, lista) }, "⋯")));
    }
  };
  desenha();
  $("#in-nova-pasta").onclick = async () => {
    const v = await modal({ titulo: "Nova pasta", campos: [{ nome: "nome", rotulo: "Nome da pasta", dica: "Artigos", obrigatorio: true }], ok: "Criar" });
    if (!v) return;
    try { await post("/api/projetos", { acao: "nova-pasta", nome: v.nome }); guarda.gravar("pasta", v.nome); mostrarInicio(); } catch (e) { aviso(e.message); }
  };
  desenharModelos(modelos, lista, () => sel);
  configurarBuscaGlobal();
}
function desenharModelos(modelos, lista, pastaSel) {
  const g = $("#in-modelos"); g.innerHTML = "";
  for (const m of modelos.embutidos) g.append(el("button", { class: "modelo", onclick: () => novoProjeto(m.id, m.titulo, lista, pastaSel()) },
    el("span", { class: "cl" }, m.classe), el("span", { class: "t" }, m.titulo), el("span", { class: "d" }, m.desc)));
  g.append(el("button", { class: "modelo", style: "border-color:var(--dest);background:var(--dest-cl2)", onclick: () => novoEmBranco(lista, pastaSel()) },
    el("span", { class: "cl" }, "em branco"), el("span", { class: "t" }, "Projeto em branco"), el("span", { class: "d" }, "À mão ou com o auxiliar de template")));
  const meus = $("#in-meus"); meus.innerHTML = "";
  if (!modelos.meus.length) meus.append(el("p", { class: "em-breve", style: "margin:0" }, "Importe o .zip de uma revista ou salve um projeto como modelo (menu ⋯ de cada projeto)."));
  for (const m of modelos.meus) meus.append(el("div", { class: "meu" },
    el("button", { class: "bt", style: "flex:1;text-align:left;display:flex;justify-content:space-between;gap:8px", onclick: () => novoProjeto("meu:" + m.nome, m.nome, lista, pastaSel()) },
      el("span", {}, m.nome), el("span", { class: "selo" }, m.classe || m.principal || "")),
    el("button", { class: "mini", "aria-label": "Apagar modelo " + m.nome, title: "Apagar modelo", onclick: async () => {
      const v = await modal({ titulo: "Apagar o modelo " + m.nome + "?", texto: "Os projetos já criados com ele não mudam. O modelo vai para a pasta .lixeira.", ok: "Apagar" });
      if (v) try { await post("/api/modelos", { acao: "apagar", nome: m.nome }); mostrarInicio(); } catch (e) { aviso(e.message); } } }, "×")));
  const bt = $("#in-importar");
  const importar = async arq => {
    if (!arq) return;
    if (!/\.zip$/i.test(arq.name)) return aviso("Escolha um arquivo .zip.");
    const v = await modal({ titulo: "Importar modelo", ok: "Importar", campos: [{ nome: "n", rotulo: "Nome do modelo", valor: arq.name.replace(/\.zip$/i, ""), obrigatorio: true }] });
    if (!v) return;
    try { const r = await api("/api/modelos/importar?nome=" + enc(v.n), { method: "PUT", body: arq }); aviso(`Modelo "${r.nome}" importado (arquivo principal: ${r.principal}).`); mostrarInicio(); }
    catch (e) { aviso(e.message, 7000); }
  };
  bt.onclick = () => { const i = el("input", { type: "file", accept: ".zip,application/zip", style: "display:none" }); i.onchange = () => { importar(i.files[0]); i.remove(); }; document.body.append(i); i.click(); };
  bt.ondragover = e => { e.preventDefault(); bt.classList.add("arrastando"); };
  bt.ondragleave = () => bt.classList.remove("arrastando");
  bt.ondrop = e => { e.preventDefault(); bt.classList.remove("arrastando"); importar(e.dataTransfer.files[0]); };
}
function configurarBuscaGlobal() {
  const inp = $("#in-busca"), box = $("#in-resultados");
  let t;
  inp.oninput = () => { clearTimeout(t); t = setTimeout(async () => {
    const q = inp.value.trim();
    if (q.length < 2) { box.hidden = true; $("#in-colunas").hidden = false; return; }
    const r = await api("/api/buscar?q=" + enc(q));
    box.hidden = false; $("#in-colunas").hidden = true; box.innerHTML = "";
    box.append(el("h2", {}, `Resultados para “${q}”`, el("button", { class: "bt", onclick: () => { inp.value = ""; inp.oninput(); } }, "Limpar")));
    if (!r.resultados.length) box.append(el("p", { class: "em-breve" }, "Nada encontrado."));
    for (const x of r.resultados) box.append(el("a", { class: "res-linha", href: "#/p/" + enc(x.pasta) + "/" + enc(x.nome) + (x.arquivo ? "?arquivo=" + enc(x.arquivo) + "&linha=" + x.linha : "") },
      el("div", { class: "lc" }, x.pasta + " / " + x.nome + (x.arquivo ? " · " + x.arquivo + ":" + x.linha : "")), el("div", { class: "tx" }, x.texto)));
  }, 300); };
  if (inp.value.trim().length >= 2) inp.oninput();
}
async function apagarPasta(nome) {
  try { await post("/api/projetos", { acao: "apagar-pasta", nome }); mostrarInicio(); } catch (e) { aviso(e.message); }
}
async function novoProjeto(modelo, titulo, lista, pastaSel) {
  const pastas = lista.pastas.map(p => p.nome);
  if (!pastas.length) pastas.push("Geral");
  const v = await modal({ titulo: "Novo projeto: " + titulo, ok: "Criar projeto",
    campos: [{ nome: "nome", rotulo: "Nome do projeto", dica: "artigo-pinca-optica", obrigatorio: true }, { nome: "pasta", rotulo: "Pasta", opcoes: pastas, valor: pastaSel }] });
  if (!v) return;
  try { const r = await post("/api/projetos", { acao: "criar", pasta: v.pasta, nome: v.nome, modelo }); location.hash = "#/p/" + enc(r.pasta) + "/" + enc(r.nome); }
  catch (e) { aviso(e.message); }
}
let PENDENTE = null;
function novoEmBranco(lista, pastaSel) {
  const pastas = lista.pastas.map(p => p.nome); if (!pastas.length) pastas.push("Geral");
  let escolha = "auxiliar";
  const nome = el("input", { class: "campo", placeholder: "relatorio-ic-2026" });
  const pasta = el("select", { class: "campo" }, ...pastas.map(p => el("option", { value: p, selected: p === pastaSel }, p)));
  const erro = el("div", { class: "erro-msg" });
  const op = (id, titulo, tag, texto, extra) => el("button", { type: "button", class: "op-" + id + (id === escolha ? " sel" : ""), onclick: () => { escolha = id; caixa.querySelectorAll(".escolha button").forEach(b => b.classList.toggle("sel", b.classList.contains("op-" + id))); } },
    el("b", { style: "font-size:15px" }, titulo), tag ? el("span", { class: "tag" }, tag) : null, el("span", { style: "font-size:13px;color:#4A5260;line-height:1.5" }, texto), extra);
  const fechar = () => fundo.remove();
  const caixa = el("form", { class: "modal", style: "width:min(680px,100%)", onsubmit: async e => {
    e.preventDefault();
    if (!nome.value.trim()) { erro.textContent = "Dê um nome ao projeto."; return; }
    if (escolha === "auxiliar") { PENDENTE = { pasta: pasta.value, nome: nome.value.trim() }; fechar(); location.hash = "#/novo/auxiliar"; return; }
    try { const r = await post("/api/projetos", { acao: "criar", pasta: pasta.value, nome: nome.value.trim(), modelo: "branco" }); fechar(); location.hash = "#/p/" + enc(r.pasta) + "/" + enc(r.nome); }
    catch (e2) { erro.textContent = e2.message; }
  } },
    el("h2", {}, "Novo projeto em branco"), el("div", { style: "font-size:14px;color:#5B6370;margin-top:-8px" }, "Como você quer começar?"),
    el("div", { style: "display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px" }, el("label", {}, "Nome do projeto", nome), el("label", {}, "Pasta", pasta)),
    el("div", { class: "escolha" },
      op("branco", "Totalmente em branco", null, "Para escrever tudo à mão. O projeto começa só com o mínimo para compilar.",
        el("pre", {}, "\\documentclass{article}\n\\begin{document}\n\n\\end{document}")),
      op("auxiliar", "Auxiliar de template", "recomendado", "Marque o que o trabalho vai ter (figuras, equações, citações, links…) e o preâmbulo sai pronto. Você só escreve o texto.",
        el("span", { style: "font-size:12.5px;line-height:1.7" }, "☑ Tipo de documento e colunas", el("br"), "☑ Acentos, ç e outros idiomas", el("br"), "☑ Matemática, figuras e tabelas", el("br"), "☑ Estilo de citação e links clicáveis"))),
    erro, el("div", { class: "botoes" }, el("button", { type: "button", class: "bt", onclick: fechar }, "Cancelar"), el("button", { type: "submit", class: "bt-prim" }, "Continuar")));
  const fundo = el("div", { class: "fundo-modal", onclick: e => { if (e.target === fundo) fechar(); } }, caixa);
  document.body.append(fundo); nome.focus();
}
let AUXE = null;
function mostrarAuxiliar() {
  if (!PENDENTE) { location.hash = "#/"; return; }
  fecharProjeto();
  $("#inicio").hidden = true; $("#editor").hidden = true; $("#auxiliar").hidden = false; document.title = "Auxiliar de template · Bancada TeX";
  $("#aux-sub").textContent = PENDENTE.pasta + " / " + PENDENTE.nome;
  AUXE = AUX.INICIAL();
  desenharAuxiliar();
  $("#aux-criar").onclick = async () => {
    const S = AUXE, arquivos = { "main.tex": AUX.gerar(S) };
    if (S.refs !== "none") arquivos["referencias.bib"] = AUX.BIB_EXEMPLO;
    if (S.on.graphicx || S.tipo === "beamer") arquivos["figuras/"] = "";
    try { const r = await post("/api/projetos", { acao: "criar", pasta: PENDENTE.pasta, nome: PENDENTE.nome, arquivos }); PENDENTE = null; location.hash = "#/p/" + enc(r.pasta) + "/" + enc(r.nome); }
    catch (e) { aviso(e.message); }
  };
}
function desenharAuxiliar() {
  const S = AUXE, box = $("#aux-blocos"); box.innerHTML = "";
  for (const b of AUX.BLOCOS) {
    const sec = el("section", { class: "aux-bloco" }, el("h2", {}, b.t), el("div", { class: "h" }, b.h));
    for (const ln of b.linhas) {
      if (ln.rot) sec.append(el("div", { class: "aux-rot" }, ln.rot));
      const grade = el("div", { class: "aux-grade" });
      for (const [id, tt, ds, ex] of ln.itens) {
        const marcado = ln.g ? S[ln.g] === id : !!S.on[id];
        grade.append(el("button", { type: "button", class: "aux-op" + (ln.g ? " radio" : "") + (marcado ? " sel" : ""), "aria-pressed": marcado ? "true" : "false",
          onclick: () => { if (ln.g) S[ln.g] = id; else if (S.on[id]) delete S.on[id]; else S.on[id] = 1; desenharAuxiliar(); } },
          el("span", { class: "cx" }, marcado ? (ln.g ? "●" : "✓") : ""),
          el("span", { style: "display:flex;flex-direction:column;gap:3px;min-width:0" }, el("span", { class: "tt" }, tt), el("span", { class: "ds" }, ds), ex ? el("span", { class: "ex" }, ex) : null)));
      }
      sec.append(grade);
    }
    box.append(sec);
  }
  const code = AUX.gerar(S);
  $("#aux-pre").textContent = code;
  $("#aux-linhas").textContent = code.split("\n").length + " linhas";
  $("#aux-conta").textContent = (code.match(/\\usepackage/g) || []).length + " pacotes no preâmbulo";
}
function menuProjeto(ev, pr, lista) {
  const r = ev.currentTarget.getBoundingClientRect();
  menuEm(r.left - 160, r.bottom + 4, [
    { rotulo: "Renomear", acao: async () => { const v = await modal({ titulo: "Renomear projeto", campos: [{ nome: "n", rotulo: "Novo nome", valor: pr.nome, obrigatorio: true }], ok: "Renomear" });
      if (v) try { await post("/api/projetos", { acao: "renomear", pasta: pr.pasta, nome: pr.nome, paraNome: v.n }); mostrarInicio(); } catch (e) { aviso(e.message); } } },
    { rotulo: "Mover para outra pasta", acao: async () => { const v = await modal({ titulo: "Mover projeto", campos: [{ nome: "p", rotulo: "Pasta de destino", opcoes: lista.pastas.map(p => p.nome), valor: pr.pasta }], ok: "Mover" });
      if (v) try { await post("/api/projetos", { acao: "mover", pasta: pr.pasta, nome: pr.nome, paraPasta: v.p }); mostrarInicio(); } catch (e) { aviso(e.message); } } },
    { rotulo: "Salvar como modelo", acao: async () => { const v = await modal({ titulo: "Salvar como modelo", texto: "Uma cópia do projeto (sem o PDF) vira um modelo em “Meus modelos”.", campos: [{ nome: "m", rotulo: "Nome do modelo", valor: pr.nome, obrigatorio: true }], ok: "Salvar" });
      if (v) try { await post("/api/modelos", { acao: "salvar-projeto", pasta: pr.pasta, nome: pr.nome, modelo: v.m }); aviso("Modelo salvo."); mostrarInicio(); } catch (e) { aviso(e.message); } } },
    { sep: true },
    { rotulo: "Apagar (vai para a lixeira)", acao: async () => { const v = await modal({ titulo: "Apagar projeto?", texto: `O projeto "${pr.nome}" vai para a pasta .lixeira dentro da pasta da Bancada TeX. Dá para recuperar de lá.`, ok: "Apagar" });
      if (v) try { await post("/api/projetos", { acao: "apagar", pasta: pr.pasta, nome: pr.nome }); mostrarInicio(); } catch (e) { aviso(e.message); } } },
  ]);
}

// ===================================================================== EDITOR
let P = null; // projeto aberto
const canal = "BroadcastChannel" in window ? new BroadcastChannel("bancada-tex") : null;
const LANG = CM.StreamLanguage.define(CM.stex);
const ESTILO = CM.HighlightStyle.define([
  { tag: CM.tags.tagName, color: "#6B3FA0" }, { tag: CM.tags.keyword, color: "#0E6E80" }, { tag: CM.tags.atom, color: "#A0520D" },
  { tag: CM.tags.bracket, color: "#7A818B" }, { tag: CM.tags.comment, color: "#6B7280", fontStyle: "italic" },
  { tag: CM.tags.number, color: "#0E6E80" }, { tag: CM.tags.string, color: "#A0520D" }, { tag: CM.tags.invalid, color: "#B42318" },
  { tag: CM.tags.special(CM.tags.variableName), color: "#0E6E80" }, { tag: CM.tags.variableName, color: "#0E6E80" },
]);
let previaLigada = guarda.ler("previa", true);
const DO_DRIVE = CM.Annotation.define();

// ---- contexto matemático: o cursor está dentro de uma equação?
const RE_AMB = /\\(begin|end)\{(equation\*?|align\*?|gather\*?|multline\*?|eqnarray\*?|displaymath|math|flalign\*?|alignat\*?)\}/g;
function contexto(state, pos) {
  const ini = Math.max(0, pos - 8000), fim = Math.min(state.doc.length, pos + 8000);
  const t = state.doc.sliceString(ini, fim).replace(/(^|[^\\])%[^\n]*/g, (m, a) => a + " ".repeat(m.length - a.length));
  const p = pos - ini;
  let aberto = null, m;
  RE_AMB.lastIndex = 0;
  while ((m = RE_AMB.exec(t)) && m.index < p) {
    if (m[1] === "begin") { if (m.index + m[0].length <= p) aberto = { env: m[2], i: m.index + m[0].length }; }
    else if (aberto && m[2] === aberto.env) aberto = null;
  }
  if (aberto) {
    const fimEnv = t.indexOf("\\end{" + aberto.env + "}", p);
    return { ini: ini + aberto.i, fim: ini + (fimEnv < 0 ? t.length : fimEnv), env: aberto.env, display: true };
  }
  for (const [a, b] of [["\\[", "\\]"], ["\\(", "\\)"]]) {
    let ia = t.lastIndexOf(a, p - 1);
    while (ia > 0 && t[ia - 1] === "\\") ia = t.lastIndexOf(a, ia - 1);
    const ib = t.lastIndexOf(b, p - 1);
    if (ia >= 0 && ia + 2 <= p && ia > ib) {
      const f = t.indexOf(b, p);
      return { ini: ini + ia + 2, fim: ini + (f < 0 ? t.length : f), env: a === "\\[" ? "displaymath" : "math", display: a === "\\[" };
    }
  }
  const par = Math.max(t.lastIndexOf("\n\n", p - 1), t.lastIndexOf("\n\r\n", p - 1), 0);
  let dentro = null, dd = null;
  for (let i = par; i < p; i++) {
    const ch = t[i];
    if (ch === "\\") { i++; continue; }
    if (ch === "$") {
      if (t[i + 1] === "$") { dd = dd === null ? i + 2 : null; i++; }
      else dentro = dentro === null ? i + 1 : null;
    }
  }
  const abre = dd !== null ? dd : dentro;
  if (abre !== null) {
    let f = abre;
    for (f = p; f < t.length; f++) { if (t[f] === "\\") { f++; continue; } if (t[f] === "$" || (t[f] === "\n" && t[f + 1] === "\n")) break; }
    return { ini: ini + abre, fim: ini + f, env: dd !== null ? "displaymath" : "math", display: dd !== null };
  }
  return null;
}
const emMatematica = view => !!contexto(view.state, view.state.selection.main.from);

function textoPrevia(txt, env) {
  let s = txt.replace(/(^|[^\\])%[^\n]*/g, "$1").replace(/\\label\{[^}]*\}/g, "").replace(/\\(nonumber|notag)\b/g, "");
  let abertas = 0;
  for (let i = 0; i < s.length; i++) { if (s[i] === "\\") { i++; continue; } if (s[i] === "{") abertas++; else if (s[i] === "}") abertas--; }
  if (abertas > 0) s += "}".repeat(abertas);
  const nl = (s.match(/\\left\b/g) || []).length - (s.match(/\\right\b/g) || []).length;
  if (nl > 0) s += " \\right.".repeat(nl);
  s = s.replace(/\{\s*\}/g, "{\\color{#D9822B}\\square}");
  if (/^(align|flalign|alignat|eqnarray)/.test(env)) s = "\\begin{aligned}" + s.replace(/\\\\\s*$/, "") + "\\end{aligned}";
  else if (/^(gather|multline)/.test(env)) s = "\\begin{gathered}" + s.replace(/\\\\\s*$/, "") + "\\end{gathered}";
  return s;
}
const efPrevia = CM.StateEffect.define();
function calcPrevia(state) {
  if (!previaLigada) return null;
  const sel = state.selection.main;
  const c = contexto(state, sel.head);
  if (!c) return null;
  const conteudo = state.doc.sliceString(c.ini, c.fim);
  if (!conteudo.trim()) return null;
  const linha = state.doc.lineAt(sel.head);
  return {
    pos: linha.from, above: true, strictSide: false, arrow: false,
    create: () => {
      const dom = el("div", { class: "cm-previa" }, el("div", { class: "rot" }, "prévia da equação · ao vivo"));
      const alvo = el("div");
      try { katex.render(textoPrevia(conteudo, c.env), alvo, { throwOnError: false, displayMode: true, macros: { ...MACROS }, errorColor: "#B42318" }); }
      catch (e) { alvo.textContent = String(e.message || e); }
      dom.append(alvo);
      return { dom };
    },
  };
}
const campoPrevia = CM.StateField.define({
  create: s => calcPrevia(s),
  update(v, tr) { return tr.docChanged || tr.selection || tr.effects.some(e => e.is(efPrevia)) ? calcPrevia(tr.state) : v; },
  provide: f => CM.showTooltip.from(f),
});

// ---- linhas com erro e destaque temporário
const efErros = CM.StateEffect.define();
const efFlash = CM.StateEffect.define();
function decoLinhas(state, linhas, classe) {
  const b = new CM.RangeSetBuilder();
  for (const n of [...new Set(linhas)].sort((a, b) => a - b)) {
    if (n >= 1 && n <= state.doc.lines) { const l = state.doc.line(n); b.add(l.from, l.from, CM.Decoration.line({ class: classe })); }
  }
  return b.finish();
}
const campoErros = CM.StateField.define({
  create: () => CM.Decoration.none,
  update(v, tr) { v = v.map(tr.changes); for (const e of tr.effects) { if (e.is(efErros)) v = decoLinhas(tr.state, e.value, "cm-linha-erro"); } return v; },
  provide: f => CM.EditorView.decorations.from(f),
});
const campoFlash = CM.StateField.define({
  create: () => CM.Decoration.none,
  update(v, tr) { v = v.map(tr.changes); for (const e of tr.effects) { if (e.is(efFlash)) v = e.value ? decoLinhas(tr.state, [e.value], "cm-flash") : CM.Decoration.none; } return v; },
  provide: f => CM.EditorView.decorations.from(f),
});

// ---- autocompletar
const PACOTES_COMUNS = ["amsmath","amssymb","graphicx","xcolor","hyperref","cleveref","booktabs","siunitx","physics","bm","mathrsfs","subcaption","float","geometry","setspace","natbib","biblatex","babel","inputenc","fontenc","lmodern","tikz","pgfplots","listings","todonotes","caption","multirow","array","enumitem","fancyhdr","url","csquotes","chemfig","mhchem","braket","tensor","esint","upgreek","microtype","lipsum","appendix","titlesec","tabularx","longtable","wrapfig","placeins","xurl"];
function expandir(t, sel) {
  // troca ${...}: o 1º recebe a seleção; o cursor vai para o 2º (ou para o fim)
  let i = 0, cursor = -1, out = "", ultimo = 0, m;
  const re = /\$\{([^}]*)\}/g;
  while ((m = re.exec(t))) {
    out += t.slice(ultimo, m.index);
    if (i === 0) out += sel != null ? sel : m[1];
    else { if (cursor < 0) cursor = out.length; out += m[1]; }
    ultimo = m.index + m[0].length; i++;
  }
  out += t.slice(ultimo);
  return { texto: out, cursor: cursor < 0 ? out.length : cursor };
}
function pacotesDoTexto(t) {
  const s = new Set();
  for (const m of t.matchAll(/\\([a-zA-Z]+)/g)) if (D.PACOTE_DE[m[1]]) s.add(D.PACOTE_DE[m[1]]);
  for (const m of t.matchAll(/\\begin\{([^}]+)\}/g)) if (D.PACOTE_DE[m[1]]) s.add(D.PACOTE_DE[m[1]]);
  return [...s];
}
function aplicarModelo(t, { til = false } = {}) {
  return (view, c, from, to) => {
    let f = from;
    if (til && view.state.sliceDoc(from - 1, from) === " ") { f = from - 1; t = "~" + t; }
    if (view.state.sliceDoc(to, to + 1) === "}" && /\\begin\{/.test(view.state.sliceDoc(from, to))) to++;
    if (t.includes("${")) CM.snippet(t)(view, c, f, to);
    else view.dispatch({ changes: { from: f, to, insert: t }, selection: { anchor: f + t.length } });
    pacotesDoTexto(t).forEach(garantirPacote);
  };
}
function completar(ctx) {
  const antes = ctx.state.sliceDoc(Math.max(0, ctx.pos - 300), ctx.pos);
  let m;
  if ((m = /\\begin\{([a-zA-Z*]*)$/.exec(antes))) {
    return { from: ctx.pos - m[0].length, validFor: /^\\begin\{[a-zA-Z*]*$/,
      options: D.AMBIENTES.map(([n, t, d]) => ({ label: "\\begin{" + n + "}", displayLabel: n, detail: d, type: "class", apply: aplicarModelo(t) })) };
  }
  if ((m = /\\(?:ref|eqref|cref|Cref|autoref|pageref|vref|nameref)\{([^}]*)$/.exec(antes))) {
    return { from: ctx.pos - m[1].length, validFor: /^[^}]*$/,
      options: (P && P.simb ? P.simb.rotulos : []).map(r => ({ label: r.chave, detail: r.arquivo + ":" + r.linha, type: "variable" })) };
  }
  if ((m = /\\(?:cite|citep|citet|citealp|parencite|textcite|autocite|nocite|citeauthor|citeyear)(?:\[[^\]]*\])*\{([^}]*)$/.exec(antes))) {
    const ult = m[1].split(",").pop().replace(/^\s+/, "");
    return { from: ctx.pos - ult.length, validFor: /^[^,}\s]*$/,
      options: (P && P.simb ? P.simb.citacoes : []).map(c => ({ label: c.chave, detail: [(c.autor || "").split(" and ")[0].split(",")[0], c.ano].filter(Boolean).join(" ") + (c.titulo ? " — " + c.titulo.slice(0, 60) : ""), type: "text" })) };
  }
  if ((m = /\\(?:ac|acs|acl|acf|acp|acsp|aclp|acfp|Ac|Acp)\{([^}]*)$/.exec(antes))) {
    return { from: ctx.pos - m[1].length, validFor: /^[^}]*$/,
      options: (P && P.simb && P.simb.siglas ? P.simb.siglas : []).map(x => ({ label: x.sigla, detail: x.longa, type: "text" })) };
  }
  if ((m = /\\usepackage(?:\[[^\]]*\])?\{([^}]*)$/.exec(antes))) {
    const ult = m[1].split(",").pop().replace(/^\s+/, "");
    return { from: ctx.pos - ult.length, options: PACOTES_COMUNS.map(p => ({ label: p, type: "namespace" })) };
  }
  if ((m = /\\([a-zA-Z]*)$/.exec(antes))) {
    if (!m[1] && !ctx.explicit) return null;
    const ops = [];
    for (const [n, s] of D.GREGAS) ops.push({ label: "\\" + n, simb: s, type: "constant", boost: 2 });
    for (const [n, s] of D.SIMBOLOS) ops.push({ label: "\\" + n, simb: s, type: "constant" });
    const TIL = new Set(["ref", "eqref", "cref", "cite", "citep", "pageref"]);
    for (const [n, t, d, s] of D.COMANDOS) ops.push({ label: "\\" + n.replace(/[(|]$/, ""), detail: d, simb: s || "", type: "function", boost: 1, apply: aplicarModelo(t, { til: TIL.has(n) }) });
    ops.push({ label: "\\begin", detail: "abrir ambiente", type: "keyword", boost: 3, apply: (v, c, f, t) => { v.dispatch({ changes: { from: f, to: t, insert: "\\begin{}" }, selection: { anchor: f + 7 } }); setTimeout(() => CM.startCompletion(v), 10); } });
    const vistos = new Set();
    return { from: ctx.pos - m[0].length, validFor: /^\\[a-zA-Z]*$/, options: ops.filter(o => (vistos.has(o.label + o.detail) ? false : vistos.add(o.label + o.detail))) };
  }
  return null;
}

// ---- formatação
function envolver(view, a, b) {
  view.dispatch(view.state.changeByRange(r => {
    const t = view.state.sliceDoc(r.from, r.to);
    return { changes: { from: r.from, to: r.to, insert: a + t + b },
      range: r.empty ? CM.EditorSelection.cursor(r.from + a.length) : CM.EditorSelection.range(r.from + a.length, r.from + a.length + t.length) };
  }));
  view.focus();
}
function inserir(view, texto, cursorRel) {
  const r = view.state.selection.main;
  view.dispatch({ changes: { from: r.from, to: r.to, insert: texto }, selection: { anchor: r.from + (cursorRel == null ? texto.length : cursorRel) }, scrollIntoView: true });
  view.focus();
}
function inserirModelo(t, { matematica = false } = {}) {
  const view = viewFoco(); if (!view) return aviso("Abra um arquivo primeiro.");
  if (matematica && !emMatematica(view)) t = "$" + t + "$";
  const r = view.state.selection.main;
  if (r.empty && t.includes("${")) CM.snippet(t)(view, null, r.from, r.to);
  else { const e = expandir(t, r.empty ? null : view.state.sliceDoc(r.from, r.to)); inserir(view, e.texto, e.cursor); }
  pacotesDoTexto(t).forEach(garantirPacote);
  view.focus();
}
function comentar(view) {
  const st = view.state, linhas = new Set();
  for (const r of st.selection.ranges) for (let n = st.doc.lineAt(r.from).number; n <= st.doc.lineAt(r.to).number; n++) linhas.add(n);
  const ls = [...linhas].map(n => st.doc.line(n));
  const todas = ls.filter(l => l.text.trim()).every(l => /^\s*%/.test(l.text));
  const changes = [];
  for (const l of ls) {
    if (todas) { const m = /^(\s*)% ?/.exec(l.text); if (m) changes.push({ from: l.from + m[1].length, to: l.from + m[0].length }); }
    else if (l.text.trim()) changes.push({ from: l.from, insert: "% " });
  }
  view.dispatch({ changes }); view.focus(); return true;
}
function lista(view, env) {
  const st = view.state, r = st.selection.main;
  if (r.empty) return inserirLinhaPropria(view, `\\begin{${env}}\n\t\\item \n\\end{${env}}`, `\\begin{${env}}\n\t\\item `.length);
  const a = st.doc.lineAt(r.from), b = st.doc.lineAt(r.to);
  const itens = st.sliceDoc(a.from, b.to).split("\n").filter(x => x.trim()).map(x => "\t\\item " + x.trim().replace(/^\\item\s*/, ""));
  const t = `\\begin{${env}}\n${itens.join("\n")}\n\\end{${env}}`;
  view.dispatch({ changes: { from: a.from, to: b.to, insert: t } }); view.focus();
}
function inserirLinhaPropria(view, texto, cursorRel) {
  const r = view.state.selection.main, l = view.state.doc.lineAt(r.from);
  const pre = r.from > l.from && l.text.slice(0, r.from - l.from).trim() ? "\n" : "";
  inserir(view, pre + texto, pre.length + cursorRel);
}
function envolverAmbiente(view, env) {
  const st = view.state, r = st.selection.main;
  const sel = st.sliceDoc(r.from, r.to);
  const a = `\\begin{${env}}\n\t`, b = `\n\\end{${env}}`;
  if (!sel) return inserirLinhaPropria(view, a + b, a.length);
  view.dispatch({ changes: { from: r.from, to: r.to, insert: a + sel.replace(/\n/g, "\n\t") + b } }); view.focus();
  pacotesDoTexto(a).forEach(garantirPacote);
}
function ambienteEnvolvente(view) {
  const c = contexto(view.state, view.state.selection.main.from);
  if (!c || !/^(equation|align|gather|multline)/.test(c.env)) return null;
  const st = view.state.doc.toString();
  const ini = st.lastIndexOf("\\begin{" + c.env + "}", c.ini);
  const fim = st.indexOf("\\end{" + c.env + "}", c.fim);
  if (ini < 0 || fim < 0) return null;
  return { ...c, a: ini, b: fim + ("\\end{" + c.env + "}").length };
}
function trocarAmbiente(view, conv) {
  const e = ambienteEnvolvente(view);
  if (!e) return aviso("Coloque o cursor dentro de uma equação (equation ou align).");
  let corpo = view.state.sliceDoc(e.ini, e.fim), novo;
  if (conv === "estrela") novo = e.env.endsWith("*") ? e.env.slice(0, -1) : e.env + "*";
  else {
    novo = e.env.endsWith("*") ? "align*" : "align";
    if (!corpo.includes("&")) corpo = corpo.split("\\\\").map(l => l.replace(/(^|[^<>!&\\])=/, "$1&=")).join("\\\\");
  }
  view.dispatch({ changes: { from: e.a, to: e.b, insert: `\\begin{${novo}}${corpo}\\end{${novo}}` } });
  garantirPacote("amsmath");
}
async function porPartes(view) {
  const v = await modal({ titulo: "Equação por partes", ok: "Inserir", campos: [
    { nome: "n", rotulo: "Quantos casos?", tipo: "number", valor: "2", min: 2, max: 8 },
    { nome: "f", rotulo: "Lado esquerdo (opcional)", valor: "f(x) =" }] });
  if (!v) return;
  const n = Math.max(2, Math.min(8, parseInt(v.n) || 2));
  const linhas = Array.from({ length: n }, (_, i) => "\t${}, & \\text{se } ${}" + (i < n - 1 ? " \\\\" : ""));
  let t = (v.f ? v.f + "\n" : "") + "\\begin{cases}\n" + linhas.join("\n") + "\n\\end{cases}";
  if (!emMatematica(view)) t = "\\begin{equation}\n" + t + "\n\\end{equation}";
  const r = view.state.selection.main;
  CM.snippet(t)(view, null, r.from, r.to);
  garantirPacote("amsmath");
  view.focus();
}
const CORES_PERSONALIZADAS = new Map();
let ultimaCor = "red";
function aplicarCor(view, nome) {
  ultimaCor = nome;
  const cor = D.CORES.find(c => c[0] === nome);
  $("#cor-ind").style.background = cor ? cor[1] : "#" + nome.replace(/^cor/, "");
  if (emMatematica(view)) envolver(view, `{\\color{${nome}} `, "}"); else envolver(view, `\\textcolor{${nome}}{`, "}");
  garantirPacote("xcolor");
  if (!cor) garantirCorDefinida(nome);
}
function menuCores(view, x, y) {
  const grade = el("div", { class: "cores" }, ...D.CORES.map(([n, h]) => el("button", { title: n, "aria-label": n, style: "background:" + h, onclick: () => { fecharMenu(); aplicarCor(view, n); } })));
  const outra = el("input", { type: "color", value: "#C2410C", style: "width:100%;height:36px;border:none;background:none" });
  outra.addEventListener("change", () => { fecharMenu(); const hex = outra.value.slice(1).toUpperCase(); aplicarCor(view, "cor" + hex); });
  menuEm(x, y, [{ titulo: "Cor do texto selecionado" }, { no: grade }, { sep: true }, { titulo: "Outra cor (cria \\definecolor no preâmbulo)" }, { no: el("div", { style: "padding:0 8px 8px" }, outra) }]);
}
function menuSecao(view, x, y) {
  const niveis = [["chapter", "Capítulo"], ["section", "Seção"], ["subsection", "Subseção"], ["subsubsection", "Subsubseção"], ["paragraph", "Parágrafo com título"]];
  menuEm(x, y, niveis.map(([c, r]) => ({ rotulo: r, cmd: "\\" + c + "{}", acao: () => {
    const s = view.state.selection.main;
    if (s.empty) inserirLinhaPropria(view, `\\${c}{}`, c.length + 2); else envolver(view, `\\${c}{`, "}");
  } })));
}
function menuEquacao(view, x, y) {
  const env = n => () => envolverAmbiente(view, n);
  menuEm(x, y, [
    { rotulo: "Equação numerada", cmd: "equation", pv: tex2html("(1)"), acao: env("equation") },
    { rotulo: "Equação sem número", cmd: "equation*", acao: () => { envolverAmbiente(view, "equation*"); garantirPacote("amsmath"); } },
    { rotulo: "Na linha do texto", cmd: "$ … $", acao: () => envolver(view, "$", "$") },
    { rotulo: "Várias linhas alinhadas", cmd: "align", acao: () => { envolverAmbiente(view, "align"); garantirPacote("amsmath"); } },
    { sep: true },
    { rotulo: "Alternar numerada ↔ sem número", cmd: "equation ↔ equation*", acao: () => trocarAmbiente(view, "estrela") },
    { rotulo: "Converter em align (põe & antes do =)", cmd: "equation → align", acao: () => trocarAmbiente(view, "align") },
    { sep: true },
    { rotulo: previaLigada ? "Desligar a prévia ao vivo" : "Ligar a prévia ao vivo", acao: () => { previaLigada = !previaLigada; guarda.gravar("previa", previaLigada); for (const g of Object.values(G)) if (g.view) g.view.dispatch({ effects: efPrevia.of(null) }); } },
  ]);
}
function menuAmbiente(view, x, y) {
  const lista = ["itemize", "enumerate", "center", "figure", "table", "minipage", "quote", "abstract", "frame"];
  menuEm(x, y, [{ titulo: "Envolver a seleção em…" }, ...lista.map(n => ({ rotulo: n, acao: () => envolverAmbiente(view, n) })), { sep: true },
    { rotulo: "Outro ambiente…", acao: async () => { const v = await modal({ titulo: "Envolver em ambiente", campos: [{ nome: "n", rotulo: "Nome do ambiente", dica: "theorem", obrigatorio: true }], ok: "Envolver" }); if (v) envolverAmbiente(view, v.n); } }]);
}
function menuTransformar(view, x, y) {
  const r = view.state.selection.main;
  const sel = view.state.sliceDoc(r.from, r.to);
  if (emMatematica(view)) {
    const amostra = sel && sel.length <= 14 && !sel.includes("\n") ? sel : "x";
    const itens = [{ titulo: sel ? `Seleção dentro da equação: “${sel.length > 24 ? sel.slice(0, 24) + "…" : sel}”` : "Dentro da equação (sem seleção: insere com o cursor no meio)" }];
    for (const [rot, pv, ins, pkg] of D.MENU_MATEMATICA) {
      if (rot === "COR") { itens.push({ sep: true }, { rotulo: "Colorir…", pv: "<span style='display:inline-block;width:16px;height:16px;border-radius:4px;background:#C2410C'></span>", acao: () => menuCores(view, x, y) }); continue; }
      if (rot.startsWith("—")) { itens.push({ sep: true }, { titulo: rot.slice(1) }); continue; }
      itens.push({ rotulo: rot, cmd: ins.replace(/@/g, "…").replace(/\|/g, ""), pv: tex2html(pv.replace(/@/g, amostra)), acao: () => {
        const t = ins.replace(/@/g, sel);
        const iCur = t.indexOf("|");
        const txt = t.replace("|", "");
        const cursor = iCur >= 0 ? iCur : (sel ? txt.length : ins.indexOf("@"));
        inserir(view, txt, cursor);
        if (pkg) garantirPacote(pkg);
      } });
    }
    menuEm(x, y, itens);
  } else {
    menuEm(x, y, [
      { titulo: sel ? "Texto selecionado" : "Texto" },
      { rotulo: "Negrito", cmd: "\\textbf", acao: () => formatar("negrito") },
      { rotulo: "Itálico", cmd: "\\textit", acao: () => formatar("italico") },
      { rotulo: "Ênfase", cmd: "\\emph", acao: () => envolver(view, "\\emph{", "}") },
      { rotulo: "Sublinhado", cmd: "\\underline", acao: () => formatar("sublinhado") },
      { rotulo: "Cor…", acao: () => menuCores(view, x, y) },
      { sep: true },
      { rotulo: "Transformar em equação na linha", cmd: "$ … $", acao: () => envolver(view, "$", "$") },
      { rotulo: "Nota de rodapé", cmd: "\\footnote", acao: () => envolver(view, "\\footnote{", "}") },
      { rotulo: "Citação", cmd: "\\cite", acao: () => { envolver(view, "\\cite{", "}"); if (!sel) setTimeout(() => CM.startCompletion(view), 30); } },
      { rotulo: "Envolver em ambiente…", acao: () => menuAmbiente(view, x, y) },
      { rotulo: "Comentar / descomentar", cmd: "%", acao: () => comentar(view) },
      { sep: true },
      { rotulo: "Números com unidade → siunitx", cmd: "\\SI{1064}{\\nano\\meter}", acao: () => unidadesSelecao(view) },
      { rotulo: "Transformar em sigla…", cmd: "\\ac", acao: () => EX.abrirSiglas(ctxFerramentas()) },
      { rotulo: "Comentário para o coautor", cmd: "\\todo", acao: () => comentarioCoautor(view) },
    ]);
  }
}
function formatar(acao, botao) {
  if (acao === "titikz") return abrirTiTikzNoDocumento();
  const view = viewFoco(); if (!view) return aviso("Abra um arquivo primeiro.");
  const mat = emMatematica(view);
  const pos = botao ? botao.getBoundingClientRect() : { left: 200, bottom: 120 };
  const x = pos.left, y = pos.bottom + 4;
  switch (acao) {
    case "negrito": return mat ? envolver(view, "\\mathbf{", "}") : envolver(view, "\\textbf{", "}");
    case "italico": return mat ? envolver(view, "\\mathit{", "}") : envolver(view, "\\textit{", "}");
    case "sublinhado": return envolver(view, "\\underline{", "}");
    case "cor": return menuCores(view, x, y);
    case "sobre": return mat ? envolver(view, "^{", "}") : envolver(view, "\\textsuperscript{", "}");
    case "sub": return mat ? envolver(view, "_{", "}") : envolver(view, "\\textsubscript{", "}");
    case "itemize": case "enumerate": return lista(view, acao);
    case "secao": return menuSecao(view, x, y);
    case "equacao": return menuEquacao(view, x, y);
    case "partes": return porPartes(view);
    case "transformar": return menuTransformar(view, x, y);
    case "nota": return envolver(view, "\\footnote{", "}");
    case "comentar": return comentar(view);
    case "figura": return abrirAssistenteFiguras(ctxFerramentas());
    case "tabela": return abrirTabelaMatriz(ctxFerramentas(), { matematica: mat });
    case "ambiente": return menuAmbiente(view, x, y);
    case "titikz": return abrirTiTikzNoDocumento();
    case "mais": return menuEm(x, y, [{ titulo: "Mais ferramentas" },
      { rotulo: "TiTikz: desenhar figura TikZ", cmd: "tikzpicture", acao: () => abrirTiTikzNoDocumento() },
      { rotulo: "Química: molécula ou reação", cmd: "chemfig / \\ce", acao: () => EX.abrirQuimica(ctxFerramentas()) },
      { rotulo: "Montagem óptica", cmd: "tikz-optics", acao: () => EX.abrirOptica(ctxFerramentas()) },
      { rotulo: "Gráfico a partir de dados", cmd: "pgfplots", acao: () => EX.abrirGrafico(ctxFerramentas()) },
      { sep: true },
      { rotulo: "Colar texto do Word", cmd: "Ctrl+Shift+V", acao: () => EX.abrirWord(ctxFerramentas()) },
      { rotulo: "Número com unidade → siunitx", cmd: "\\SI", acao: () => unidadesSelecao(view) },
      { rotulo: "Siglas", cmd: "\\ac", acao: () => EX.abrirSiglas(ctxFerramentas()) },
      { rotulo: "Comentário para o coautor", cmd: "\\todo", acao: () => comentarioCoautor(view) }]);
  }
}

function comentarioCoautor(view) {
  const nome = ((COE.CO.conta && COE.CO.conta.nome) || "").split(/\s+/)[0] || "Eu";
  const r = view.state.selection.main;
  const ins = `\\todo[author=${nome}]{}`;
  view.dispatch({ changes: { from: r.to, insert: ins }, selection: { anchor: r.to + ins.length - 1 }, scrollIntoView: true });
  view.focus();
  garantirPacote("todonotes");
}
function unidadesSelecao(view) {
  const r = view.state.selection.main;
  const a = r.empty ? view.state.doc.lineAt(r.from).from : r.from, b = r.empty ? view.state.doc.lineAt(r.from).to : r.to;
  const antes = view.state.sliceDoc(a, b), depois = EX.converterUnidades(antes);
  if (antes === depois) return aviso("Nenhum número com unidade reconhecido (ex.: 1064 nm, 25 °C, 3,2 mW/cm²).");
  view.dispatch({ changes: { from: a, to: b, insert: depois } });
  garantirPacote("siunitx");
  aviso(((depois.match(/\\SI\{/g) || []).length - (antes.match(/\\SI\{/g) || []).length) + " valor(es) convertido(s) para \\SI{…}{…}.");
}


// ---- TiTikz: editor de figuras TikZ
function ctxTiTikz(extra = {}) {
  return { el, api, post, aviso, modal, menuEm, copiar, katex: t => tex2html(t), CM, LANG, ESTILO, ...extra };
}
function abrirTiTikzSolto() {
  abrirTiTikz(ctxTiTikz({ aoSair: () => { if (location.hash.startsWith("#/titikz")) history.length > 1 ? history.back() : (location.hash = "#/"); } }));
}
function blocoTikzNoCursor(view) {
  const doc = view.state.doc, pos = view.state.selection.main.head, txt = doc.toString();
  const re = /\\begin\{(tikzpicture|circuitikz)\}[\s\S]*?\\end\{\1\}/g;
  let m;
  while ((m = re.exec(txt))) {
    if (pos >= m.index && pos <= m.index + m[0].length) {
      // inclui o comentário "% Feito no TiTikz" logo acima, se houver
      let ini = m.index;
      const antes = txt.slice(0, ini), mc = /(^|\n)([ \t]*% Feito no TiTikz[^\n]*\n)[ \t]*$/.exec(antes);
      if (mc) ini = mc.index + mc[1].length;
      return { de: ini, ate: m.index + m[0].length, codigo: txt.slice(ini, m.index + m[0].length) };
    }
  }
  const l = doc.lineAt(pos), mi = /\\input\{([^}]+)\}/.exec(l.text);
  if (mi) return { arquivo: /\.(tex|tikz)$/.test(mi[1]) ? mi[1] : mi[1] + ".tex" };
  return null;
}
async function abrirTiTikzNoDocumento() {
  const view = viewFoco();
  if (!P || !view) return abrirTiTikzSolto();
  const alvo = blocoTikzNoCursor(view);
  let codigo = null, rotulo = "Inserir no documento", existente = false;
  if (alvo && alvo.arquivo) {
    try { codigo = await api(P.base + "/arquivo?caminho=" + enc(alvo.arquivo)); existente = true; rotulo = "Atualizar " + alvo.arquivo; }
    catch { aviso("Não achei " + alvo.arquivo + ". Abrindo um desenho novo."); }
  } else if (alvo) { codigo = alvo.codigo; existente = true; rotulo = "Atualizar no documento"; }
  const aoInserir = async ({ texto, requisitos, arquivos = [], substituir }) => {
    if (substituir && alvo && alvo.arquivo) await api(P.base + "/arquivo?caminho=" + enc(alvo.arquivo), { method: "PUT", body: texto, headers: { "Content-Type": "text/plain; charset=utf-8" } });
    else if (substituir && alvo) {
      if (!/% Feito no TiTikz/.test(alvo.codigo)) texto = texto.replace(/^% Feito no TiTikz[^\n]*\n/, "");
      const ln = view.state.doc.lineAt(alvo.de), recuo = /^[ \t]*/.exec(ln.text)[0];
      if (recuo) texto = texto.split("\n").map((l, i) => (i && l ? recuo + l : l)).join("\n");
      const atual = view.state.sliceDoc(alvo.de, alvo.ate);
      const ini = view.state.doc.toString().indexOf(atual) >= 0 && atual === alvo.codigo ? alvo.de : view.state.doc.toString().indexOf(alvo.codigo);
      if (ini < 0) { aviso("O trecho original mudou; o desenho foi inserido no cursor."); ctxFerramentas().inserirTexto(texto); }
      else view.dispatch({ changes: { from: ini, to: ini + alvo.codigo.length, insert: texto }, selection: { anchor: ini } });
    } else {
      for (const a of arquivos) await api(P.base + "/arquivo?caminho=" + enc(a.caminho), { method: "PUT", body: a.conteudo, headers: { "Content-Type": "text/plain; charset=utf-8" } });
      if (arquivos.length) await recarregarArvore();
      ctxFerramentas().inserirTexto(texto);
    }
    await prepararPreambuloTikz(requisitos);
  };
  abrirTiTikz(ctxTiTikz({ blocoExistente: existente, aoSair: () => view.focus() }), { codigo, aoInserir, rotuloInserir: rotulo });
}
async function prepararPreambuloTikz(req) {
  if (!req || !P || !P.cfg.main) return;
  const pacotes = [...new Set(req.pacotes)];
  for (const p of pacotes) await garantirPacote(p);
  await carregarArquivo(P.cfg.main);
  const txt = estadoAtual(P.cfg.main).doc.toString();
  const doc = txt.indexOf("\\begin{document}");
  if (doc >= 0 && req.bibliotecas && req.bibliotecas.length) {
    const tem = new Set();
    for (const m of txt.slice(0, doc).replace(/%[^\n]*/g, "").matchAll(/\\usetikzlibrary\{([^}]*)\}/g)) m[1].split(",").forEach(b => tem.add(b.trim()));
    const falta = req.bibliotecas.filter(b => !tem.has(b));
    if (falta.length) { editarArquivo(P.cfg.main, { changes: { from: doc, insert: `\\usetikzlibrary{${falta.join(", ")}}\n` } }); aviso("Bibliotecas TikZ acrescentadas: " + falta.join(", ") + "."); }
  }
  for (const e of req.extras || []) await garantirPreambulo(e, e.startsWith("\\pgfplotsset") ? /\\pgfplotsset\{[^}]*compat/ : null);
  try {
    const v = await post("/api/titikz/verificar-pacotes", { pacotes });
    if (v.verificado && v.faltando.length) ttInstalar(v.faltando);
  } catch (e) { console.warn(e); }
}

// ---- contexto para os assistentes (figuras, tabelas, extras)
function ctxFerramentas() {
  return {
    P, el, api, enc, aviso, garantirPacote, garantirPreambulo, atualizarSimbolos,
    salvarTexto: async (caminho, txt) => { await api(P.base + "/arquivo?caminho=" + enc(caminho), { method: "PUT", body: txt, headers: { "Content-Type": "text/plain; charset=utf-8" } }); await recarregarArvore(); },
    textoPrincipal: async () => { await carregarArquivo(P.cfg.main); return estadoAtual(P.cfg.main).doc.toString(); },
    enviarArquivos: pasta => enviar(pasta),
    inserirTexto: (t, linhaPropria = true) => {
      const view = viewFoco(); if (!view) return aviso("Abra um arquivo .tex primeiro.");
      if (!linhaPropria) return inserir(view, t);
      const r = view.state.selection.main, l = view.state.doc.lineAt(r.to);
      const depois = view.state.sliceDoc(r.to, l.to).trim() ? "\n" : "";
      inserirLinhaPropria(view, t + depois, t.length + depois.length);
    },
  };
}

// ---- pacotes automáticos no preâmbulo
const EM_ANDAMENTO = new Set();
async function garantirPacote(pkg) {
  if (!P || !pkg || !P.cfg.main || EM_ANDAMENTO.has(pkg)) return;
  EM_ANDAMENTO.add(pkg);
  try {
    const f = await carregarArquivo(P.cfg.main);
    const txt = estadoAtual(P.cfg.main).doc.toString();
    const re = new RegExp("\\\\(usepackage|RequirePackage)(\\[[^\\]]*\\])?\\{[^}]*\\b" + pkg + "\\b[^}]*\\}");
    if (re.test(txt)) return;
    const classe = (/\\documentclass(?:\[[^\]]*\])?\{([^}]+)\}/.exec(txt) || [])[1] || "";
    if (classe === "beamer" && ["xcolor", "graphicx", "amsmath", "amssymb", "hyperref"].includes(pkg)) return;
    if (/^revtex/.test(classe) && ["graphicx"].includes(pkg)) return;
    const doc = txt.indexOf("\\begin{document}");
    if (doc < 0) return;
    let pos = doc;
    const mh = /^\\usepackage(?:\[[^\]]*\])?\{(?:hyperref|cleveref)\}/m.exec(txt);
    if (mh && mh.index < doc) pos = mh.index;
    editarArquivo(P.cfg.main, { changes: { from: pos, insert: `\\usepackage{${pkg}}\n` } });
    aviso(`Pacote ${pkg} acrescentado ao preâmbulo de ${P.cfg.main}.`);
    if (pkg === "siunitx" && /\\usepackage\[[^\]]*(brazil|brazilian|portuguese|portuges)[^\]]*\]\{babel\}/.test(txt))
      setTimeout(() => garantirPreambulo("\\sisetup{output-decimal-marker={,}}", /\\sisetup\{[^}]*decimal/), 300);
  } catch (e) { console.warn(e); }
  finally { EM_ANDAMENTO.delete(pkg); }
}
async function garantirPreambulo(linha, existe) {
  if (!P || !P.cfg.main) return;
  await carregarArquivo(P.cfg.main);
  const txt = estadoAtual(P.cfg.main).doc.toString();
  const doc = txt.indexOf("\\begin{document}");
  if (doc < 0 || (existe ? existe.test(txt.slice(0, doc)) : txt.slice(0, doc).includes(linha))) return;
  editarArquivo(P.cfg.main, { changes: { from: doc, insert: linha + "\n" } });
}
async function garantirCorDefinida(nome) {
  if (CORES_PERSONALIZADAS.has(nome) || !P.cfg.main) return;
  await carregarArquivo(P.cfg.main);
  const txt = estadoAtual(P.cfg.main).doc.toString();
  if (txt.includes(`\\definecolor{${nome}}`)) return;
  const doc = txt.indexOf("\\begin{document}");
  if (doc < 0) return;
  CORES_PERSONALIZADAS.set(nome, true);
  editarArquivo(P.cfg.main, { changes: { from: doc, insert: `\\definecolor{${nome}}{HTML}{${nome.slice(3)}}\n` } });
}

// ---- arquivos abertos, grupos e salvamento
const G = { A: { id: "A", abas: [], ativa: null, view: null }, B: { id: "B", abas: [], ativa: null, view: null } };
let grupoFoco = "A";
const ehTexto = c => /\.(tex|bib|cls|sty|bst|txt|md|csv|dat|bbx|cbx|def|cfg|clo|ltx|tikz|pgf|log|json|py)$/i.test(c) || !/\.[a-z0-9]+$/i.test(c);
function extensoes(caminho) {
  return [
    CM.basicSetup, LANG, CM.syntaxHighlighting(ESTILO), CM.EditorView.lineWrapping, CM.indentUnit.of("\t"),
    CM.EditorState.languageData.of(() => [{ closeBrackets: { brackets: ["(", "[", "{"] } }]),
    CM.autocompletion({ override: [completar], icons: false, activateOnTypingDelay: 60,
      addToOptions: [{ position: 20, render: c => { const s = el("span", { class: "simb" }, c.simb || ""); return s; } }] }),
    CM.Prec.high(CM.keymap.of([
      { key: "Mod-Enter", run: () => { compilar(); return true; } }, { key: "Mod-s", run: () => { compilar(); return true; }, preventDefault: true },
      { key: "Mod-b", run: () => { formatar("negrito"); return true; } }, { key: "Mod-i", run: () => { formatar("italico"); return true; } },
      { key: "Mod-u", run: () => { formatar("sublinhado"); return true; } }, { key: "Mod-/", run: v => comentar(v) },
      { key: "Mod-Shift-v", run: () => { EX.abrirWord(ctxFerramentas()); return true; }, preventDefault: true },
    ])),
    CM.EditorView.inputHandler.of((view, from, to, text) => {
      if (text !== '"' || !/\.tex$/i.test(caminho) || emMatematica(view)) return false;
      const ant = view.state.sliceDoc(from - 1, from);
      const t = !ant || /[\s(\[{~]/.test(ant) ? "``" : "''";
      view.dispatch({ changes: { from, to, insert: t }, selection: { anchor: from + 2 } });
      return true;
    }),
    campoPrevia, campoErros, campoFlash,
    CM.EditorView.updateListener.of(u => {
      if (u.docChanged) { const f = P && P.arquivos.get(caminho); if (f) { f.state = u.state; if (!u.transactions.some(t => t.annotation(DO_DRIVE))) marcarSujo(caminho); } }
      if (u.selectionSet || u.docChanged) { const l = u.state.doc.lineAt(u.state.selection.main.head); $("#rod-pos").textContent = `Ln ${l.number}, Col ${u.state.selection.main.head - l.from + 1}`; lembrarPosicao(caminho, l.number); }
      if (u.focusChanged && u.view.hasFocus) focarGrupo(u.view.dom.closest(".grupo").id === "grupoB" ? "B" : "A");
    }),
    CM.EditorView.domEventHandlers({ contextmenu: (e, view) => {
      if (e.pointerType === "touch") return false;
      const pos = view.posAtCoords({ x: e.clientX, y: e.clientY });
      const r = view.state.selection.main;
      if (pos != null && (r.empty || pos < r.from || pos > r.to)) view.dispatch({ selection: { anchor: pos } });
      e.preventDefault();
      menuTransformar(view, e.clientX, e.clientY);
      return true;
    } }),
  ];
}
async function carregarArquivo(caminho) {
  let f = P.arquivos.get(caminho);
  if (f) return f;
  const txt = await api(P.base + "/arquivo?caminho=" + enc(caminho));
  f = P.arquivos.get(caminho);
  if (f) return f;
  f = { caminho, state: CM.EditorState.create({ doc: typeof txt === "string" ? txt : JSON.stringify(txt, null, 1), extensions: extensoes(caminho) }), sujo: false, timer: null };
  P.arquivos.set(caminho, f);
  aplicarErrosEm(caminho);
  return f;
}
function grupoCom(caminho) { return Object.values(G).find(g => g.ativa === caminho && g.view); }
function estadoAtual(caminho) { const g = grupoCom(caminho); return g ? g.view.state : P.arquivos.get(caminho).state; }
function editarArquivo(caminho, spec) {
  const g = grupoCom(caminho);
  if (g) g.view.dispatch(spec);
  else { const f = P.arquivos.get(caminho); f.state = f.state.update(spec).state; marcarSujo(caminho); }
}
function marcarSujo(caminho) {
  const f = P.arquivos.get(caminho); if (!f) return;
  if (!f.sujo) { f.sujo = true; desenharAbas(); }
  $("#rod-salvo").textContent = "Salvando…";
  clearTimeout(f.timer); f.timer = setTimeout(() => salvar(caminho), 1200);
}
async function salvar(caminho) {
  const f = P && P.arquivos.get(caminho); if (!f || !f.sujo) return;
  clearTimeout(f.timer);
  const texto = estadoAtual(caminho).doc.toString();
  try {
    await api(P.base + "/arquivo?caminho=" + enc(caminho), { method: "PUT", body: texto, headers: { "Content-Type": "text/plain; charset=utf-8" } });
    if (estadoAtual(caminho).doc.toString() === texto) { f.sujo = false; desenharAbas(); }
    $("#rod-salvo").textContent = [...P.arquivos.values()].some(x => x.sujo) ? "Salvando…" : "Salvo automaticamente";
    if (/\.(tex|bib)$/.test(caminho)) { clearTimeout(P.timerSimb); P.timerSimb = setTimeout(atualizarSimbolos, 2500); }
    agendarSync(20000); agendarCo(30000);
  } catch (e) { $("#rod-salvo").textContent = "Erro ao salvar"; aviso("Não foi possível salvar " + caminho + ": " + e.message); }
}
async function salvarTudo() { if (P) await Promise.all([...P.arquivos.keys()].map(salvar)); }
function viewFoco() { const g = G[grupoFoco]; return g.view && g.ativa ? g.view : (G.A.view && G.A.ativa ? G.A.view : null); }
function focarGrupo(id) {
  grupoFoco = id;
  $("#grupoA").classList.toggle("foco", id === "A"); $("#grupoB").classList.toggle("foco", id === "B");
  desenharArvore();
}
async function abrirArquivo(caminho, { grupo, linha, foco = true } = {}) {
  if (!P) return;
  if (!ehTexto(caminho)) return abrirBinario(caminho);
  let gid = grupo || Object.values(G).find(g => g.abas.includes(caminho))?.id || grupoFoco;
  if (gid === "B" && $("#grupoB").hidden) mostrarGrupoB(true);
  const outro = gid === "A" ? "B" : "A";
  if (G[outro].abas.includes(caminho) && !grupo) gid = outro;
  else if (G[outro].abas.includes(caminho) && grupo) fecharAba(outro, caminho);
  const g = G[gid];
  let f;
  try { f = await carregarArquivo(caminho); } catch (e) { return aviso("Não foi possível abrir " + caminho + ": " + e.message); }
  if (!g.abas.includes(caminho)) g.abas.push(caminho);
  if (!g.view) {
    $(`#grupo${gid} .cm-host`).innerHTML = "";
    g.view = new CM.EditorView({ state: f.state, parent: $(`#grupo${gid} .cm-host`) });
  } else if (g.ativa !== caminho) {
    if (g.ativa && P.arquivos.get(g.ativa)) P.arquivos.get(g.ativa).state = g.view.state;
    g.view.setState(f.state);
  }
  g.ativa = caminho;
  focarGrupo(gid);
  desenharAbas();
  if (linha) irParaLinha(g.view, linha);
  if (foco) g.view.focus();
  lembrarAbertos();
}
function abrirBinario(caminho) {
  const url = P.base + "/arquivo?caminho=" + enc(caminho);
  if (/\.(png|jpe?g|gif|webp|svg)$/i.test(caminho)) {
    const fundo = el("div", { class: "fundo-modal", onclick: () => fundo.remove() },
      el("div", { class: "modal", style: "width:min(900px,100%)" }, el("h2", {}, caminho), el("img", { src: url, style: "max-width:100%;max-height:70vh;object-fit:contain;background:#fff" }),
        el("div", { class: "botoes" }, el("button", { class: "bt" }, "Fechar"))));
    document.body.append(fundo);
  } else window.open(url, "_blank");
}
function irParaLinha(view, n) {
  const l = view.state.doc.line(Math.max(1, Math.min(n, view.state.doc.lines)));
  view.dispatch({ selection: { anchor: l.from }, effects: [CM.EditorView.scrollIntoView(l.from, { y: "center" }), efFlash.of(l.number)] });
  setTimeout(() => { try { view.dispatch({ effects: efFlash.of(null) }); } catch {} }, 1600);
}
function fecharAba(gid, caminho) {
  const g = G[gid];
  salvar(caminho);
  const i = g.abas.indexOf(caminho);
  if (i < 0) return;
  g.abas.splice(i, 1);
  if (g.ativa === caminho) {
    P.arquivos.get(caminho).state = g.view.state;
    const prox = g.abas[Math.min(i, g.abas.length - 1)];
    if (prox) { g.view.setState(P.arquivos.get(prox).state); g.ativa = prox; }
    else { g.view.destroy(); g.view = null; g.ativa = null; vazioGrupo(gid); }
  }
  desenharAbas(); lembrarAbertos();
}
function vazioGrupo(gid) {
  const h = $(`#grupo${gid} .cm-host`);
  h.innerHTML = "";
  h.append(el("div", { class: "vazio-editor" }, gid === "B" ? "Painel da direita: toque em ⋯ ao lado de um arquivo e escolha “Abrir no painel da direita”, ou clique aqui e depois no arquivo." : "Abra um arquivo na lista à esquerda."));
  h.onclick = () => focarGrupo(gid);
}
function mostrarGrupoB(mostrar) {
  $("#grupoB").hidden = !mostrar;
  if (!mostrar) { for (const c of [...G.B.abas]) fecharAba("B", c); focarGrupo("A"); }
  else if (!G.B.view) vazioGrupo("B");
  guarda.gravar("dividido", mostrar);
  desenharAbas();
}
function desenharAbas() {
  if (!P) return;
  for (const g of Object.values(G)) {
    const bar = $(`#grupo${g.id} .abas`);
    bar.innerHTML = "";
    for (const c of g.abas) {
      const f = P.arquivos.get(c);
      bar.append(el("div", { class: "aba" + (c === g.ativa ? " ativa" : ""), role: "tab", title: c, onclick: () => abrirArquivo(c, { grupo: g.id }) },
        c.split("/").pop(), f && f.sujo ? el("span", { class: "sujo", title: "Salvando…" }) : null,
        el("button", { class: "x", "aria-label": "Fechar " + c, onclick: e => { e.stopPropagation(); fecharAba(g.id, c); } }, "×")));
    }
    bar.append(el("span", { class: "esp" }));
    if (g.id === "A") bar.append(el("button", { class: "ferr", title: $("#grupoB").hidden ? "Dividir: abrir um segundo painel de código" : "Fechar o painel da direita", "aria-label": "Dividir editor", onclick: () => mostrarGrupoB($("#grupoB").hidden), html: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 4v16"/></svg>' }));
  }
  desenharArvore();
}
let timerPos = null;
function lembrarPosicao(caminho, linha) {
  if (!P) return;
  P.pos = { arquivo: caminho, linha };
  clearTimeout(timerPos); timerPos = setTimeout(() => lembrarAbertos(), 2000);
}
function lembrarAbertos() {
  if (!P) return;
  post("/api/estado", { pasta: P.pasta, nome: P.nome, arquivo: P.pos?.arquivo || G.A.ativa, linha: P.pos?.linha || 1,
    abertos: { A: G.A.abas, B: G.B.abas, ativaA: G.A.ativa, ativaB: G.B.ativa } }).catch(() => {});
}

// ---- painel lateral
let painelAtual = guarda.ler("painel", "arquivos");
const pastasFechadas = new Set();
function mostrarPainel(nome) {
  const pn = $("#painel");
  if (painelAtual === nome && !pn.hidden && innerWidth <= 1100) { pn.hidden = true; return; }
  painelAtual = nome; guarda.gravar("painel", nome); pn.hidden = false;
  document.querySelectorAll(".atividades button").forEach(b => b.classList.toggle("ativo", b.dataset.painel === nome));
  desenharPainel();
}
function desenharPainel() {
  if (painelAtual === "arquivos") desenharArvore();
  else if (painelAtual === "matematica") desenharPaleta();
  else if (painelAtual === "gregas") desenharGregas();
  else if (painelAtual === "buscar") desenharBusca();
  else if (painelAtual === "referencias") desenharReferencias();
  else if (painelAtual === "rotulos") desenharRotulos();
  else if (painelAtual === "historico") desenharHistorico();
}
let abaHist = guarda.ler("abaHist", "co");
async function desenharHistorico() {
  const pn = $("#painel"); pn.innerHTML = "";
  if (P.cfg.coedicao) {
    pn.append(el("h3", {}, "Histórico"), el("div", { class: "co-abas" },
      el("button", { class: abaHist === "co" ? "on" : "", onclick: () => { abaHist = "co"; guarda.gravar("abaHist", "co"); desenharHistorico(); } }, "Coautores (GitHub)"),
      el("button", { class: abaHist === "local" ? "on" : "", onclick: () => { abaHist = "local"; guarda.gravar("abaHist", "local"); desenharHistorico(); } }, "Neste aparelho")));
    if (abaHist === "co") return COE.desenharHistoricoCo(ctxCo(), pn);
  } else pn.append(el("h3", {}, "Histórico"));
  pn.append(el("p", { class: "dica" }, "Uma versão dos arquivos de texto é guardada sozinha ao compilar (no máximo uma a cada 10 minutos). Você também pode salvar uma versão com nome, por exemplo antes de mandar para os revisores."),
    el("button", { class: "bt", style: "width:100%;margin-bottom:10px", onclick: async () => {
      const v = await modal({ titulo: "Salvar versão agora", campos: [{ nome: "n", rotulo: "Nome da versão (opcional)", dica: "versão enviada à revista" }], ok: "Salvar" });
      if (!v) return; await salvarTudo();
      const r = await post(P.base + "/historico", { acao: "salvar", nome: v.n });
      aviso(r.igual ? "Nada mudou desde a última versão." : "Versão salva."); desenharHistorico();
    } }, "+ Salvar versão agora"));
  let r;
  try { r = await api(P.base + "/historico"); } catch (e) { pn.append(el("p", { class: "dica" }, e.message)); return; }
  if (!r.versoes.length) pn.append(el("p", { class: "dica" }, "Nenhuma versão ainda. Compile ou salve uma versão."));
  for (const v of r.versoes) {
    const quando = new Date(v.quando * 1000).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
    pn.append(el("div", { class: "hist-item" },
      el("div", { class: "t" }, v.nome || (v.auto ? "Automática" : "Versão")), el("div", { class: "s" }, quando + " · " + (v.aparelho || "") + " · " + v.arquivos + " arquivo(s)"),
      el("div", { class: "bts" },
        el("button", { onclick: () => verMudancas(v) }, "Ver mudanças"),
        el("button", { onclick: () => pdfDiferencas(v) }, "PDF com as diferenças"),
        el("button", { onclick: async () => {
          const ok = await modal({ titulo: "Restaurar a versão de " + quando + "?", texto: "Todos os arquivos de texto voltam a como estavam. Antes, a situação atual é salva como uma versão, então dá para desfazer.", ok: "Restaurar" });
          if (ok) restaurar(v.id);
        } }, "Restaurar"))));
  }
}
async function verMudancas(v) {
  await salvarTudo();
  const r = await post(P.base + "/historico", { acao: "diff", id: v.id });
  const fundo = el("div", { class: "fundo-modal", onclick: e => { if (e.target === fundo) fundo.remove(); } });
  const caixa = el("div", { class: "modal", style: "width:min(900px,100%)" }, el("h2", {}, "Mudanças desde " + new Date(v.quando * 1000).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })),
    el("p", { class: "dica", style: "margin:0" }, "Em verde, o que entrou depois dessa versão; em vermelho, o que saiu."));
  if (!r.arquivos.length) caixa.append(el("p", {}, "Nenhuma diferença: os arquivos estão iguais a essa versão."));
  for (const a of r.arquivos) {
    const pre = el("pre", { class: "diff" });
    for (const l of a.diff.split("\n")) pre.append(el("span", { class: l.startsWith("+") ? "add" : l.startsWith("-") ? "del" : l.startsWith("@@") ? "hd" : "" }, l + "\n"));
    caixa.append(el("div", { style: "display:flex;align-items:center;gap:8px" }, el("b", { style: "font-family:var(--mono);font-size:13px;flex:1" }, a.arquivo + (a.estado !== "alterado" ? " (" + a.estado + ")" : "")),
      a.estado !== "novo" ? el("button", { class: "bt", onclick: () => { fundo.remove(); restaurar(v.id, a.arquivo); } }, "Restaurar só este arquivo") : null), pre);
  }
  caixa.append(el("div", { class: "botoes" }, el("button", { class: "bt", onclick: () => fundo.remove() }, "Fechar")));
  fundo.append(caixa); document.body.append(fundo);
}
async function restaurar(id, arquivo) {
  await salvarTudo();
  try {
    const r = await post(P.base + "/historico", { acao: "restaurar", id, arquivo });
    for (const c of r.restaurados) {
      if (!P.arquivos.has(c)) continue;
      const txt = await api(P.base + "/arquivo?caminho=" + enc(c));
      const st = estadoAtual(c);
      editarSemSujar(c, { changes: { from: 0, to: st.doc.length, insert: txt } });
    }
    await recarregarArvore(); aviso("Restaurado: " + r.restaurados.join(", ")); desenharHistorico(); agendarSync(3000);
  } catch (e) { aviso(e.message); }
}
async function pdfDiferencas(v) {
  await salvarTudo();
  aviso("Gerando o PDF com as diferenças (latexdiff)…", 20000);
  try {
    const r = await post(P.base + "/historico", { acao: "latexdiff", id: v.id });
    if (!r.ok) return aviso("Não consegui gerar o PDF das diferenças. " + (r.erros && r.erros[0] ? r.erros[0].msg : ""), 8000);
    aviso("Pronto: o PDF abriu numa nova aba.");
    window.open(P.base + "/diferencas.pdf?t=" + Date.now(), "_blank");
  } catch (e) { aviso(e.message, 8000); }
}
async function contarPalavras() {
  if (!P) return;
  await salvarTudo();
  try {
    const r = await api(P.base + "/palavras");
    $("#rod-palavras").textContent = r.total != null ? r.total.toLocaleString("pt-BR") + " palavras" : "Contar palavras";
    const fundo = el("div", { class: "fundo-modal", onclick: e => { if (e.target === fundo) fundo.remove(); } });
    const caixa = el("div", { class: "modal" }, el("h2", {}, (r.total ?? "?").toLocaleString("pt-BR") + " palavras"),
      el("p", { class: "dica", style: "margin:0" }, r.ferramenta === "texcount" ? "Contagem do texcount: texto, títulos e legendas, sem comandos nem equações." : "Estimativa (o texcount não foi encontrado neste aparelho)."));
    if (r.secoes.length) caixa.append(el("div", {}, ...r.secoes.map(s => el("div", { style: "display:flex;justify-content:space-between;padding:6px 2px;border-bottom:1px solid #ECEEF0;font-size:14px" + (s.tipo === "Subsection" ? ";padding-left:16px;color:#4A5260" : "") },
      el("span", {}, s.titulo), el("b", {}, s.palavras.toLocaleString("pt-BR"))))));
    caixa.append(el("div", { class: "botoes" }, el("button", { class: "bt", onclick: () => fundo.remove() }, "Fechar")));
    fundo.append(caixa); document.body.append(fundo);
  } catch (e) { aviso(e.message); }
}
function inserirRefCite(cmd, chave) {
  const view = viewFoco(); if (!view) return aviso("Abra um arquivo primeiro.");
  const st = view.state, pos = st.selection.main.head;
  const antes = st.sliceDoc(Math.max(0, pos - 200), pos);
  if (cmd === "cite" && /\\(?:cite|citep|citet|parencite|textcite|autocite)(?:\[[^\]]*\])*\{[^}]*$/.test(antes)) {
    const ult = antes.slice(-1);
    return inserir(view, (ult === "{" || ult === "," || ult === " " ? "" : ",") + chave);
  }
  let t = "\\" + cmd + "{" + chave + "}";
  const r = st.selection.main;
  if (r.empty && st.sliceDoc(pos - 1, pos) === " ") { view.dispatch({ changes: { from: pos - 1, to: pos, insert: "~" + t }, selection: { anchor: pos - 1 + t.length + 1 } }); view.focus(); }
  else inserir(view, t);
  if (cmd === "cref") garantirPacote("cleveref");
}
function desenharReferencias() {
  const pn = $("#painel"); pn.innerHTML = "";
  const cits = (P.simb && P.simb.citacoes) || [];
  const lista = el("div");
  const filtro = el("input", { class: "campo", type: "search", placeholder: "Filtrar por autor, ano, título ou chave", oninput: () => desenha() });
  function desenha() {
    lista.innerHTML = "";
    const q = filtro.value.trim().toLowerCase();
    const f = cits.filter(c => !q || [c.chave, c.autor, c.ano, c.titulo].join(" ").toLowerCase().includes(q));
    if (!cits.length) lista.append(el("p", { class: "dica" }, "Nenhuma referência encontrada. Crie um arquivo .bib no projeto (ex.: referencias.bib) e cole as entradas BibTeX nele."));
    for (const c of f) {
      const autor = (c.autor || "").split(" and ")[0].split(",")[0];
      lista.append(el("div", { class: "ref-item", title: "Inserir \\cite{" + c.chave + "}", onclick: () => inserirRefCite("cite", c.chave) },
        el("div", { style: "flex:1;min-width:0" }, el("div", { class: "k" }, c.chave), el("div", { class: "a" }, [autor, c.ano].filter(Boolean).join(" · ")), c.titulo ? el("div", { class: "ti" }, c.titulo) : null),
        el("button", { class: "ir", title: "Abrir no " + c.arquivo, "aria-label": "Abrir no .bib", onclick: e => { e.stopPropagation(); abrirNoBib(c); } }, "↗")));
    }
  }
  const doi = el("input", { class: "campo", placeholder: "Cole o DOI (ex.: 10.1364/OL.11.000288)" });
  const btDoi = el("button", { class: "bt", style: "flex:none" }, "Adicionar");
  btDoi.onclick = async () => {
    if (!doi.value.trim()) return;
    btDoi.disabled = true; btDoi.textContent = "Buscando…";
    try {
      const r = await post(P.base + "/doi", { doi: doi.value });
      doi.value = "";
      if (P.arquivos.has(r.arquivo)) { const txt = await api(P.base + "/arquivo?caminho=" + enc(r.arquivo)); const st = estadoAtual(r.arquivo); editarSemSujar(r.arquivo, { changes: { from: 0, to: st.doc.length, insert: txt } }); }
      await recarregarArvore(); await atualizarSimbolos();
      aviso(r.ja_existia ? `Essa referência já estava no ${r.arquivo} (chave ${r.chave}).` : `Referência ${r.chave} acrescentada ao ${r.arquivo}.`);
      desenharReferencias();
      agendarSync(3000);
    } catch (e) { aviso(e.message, 7000); }
    finally { btDoi.disabled = false; btDoi.textContent = "Adicionar"; }
  };
  doi.onkeydown = e => { if (e.key === "Enter") btDoi.click(); };
  pn.append(el("h3", {}, "Referências", el("span", { class: "acoes" }, el("button", { title: "Atualizar", "aria-label": "Atualizar", onclick: async () => { await atualizarSimbolos(); desenharReferencias(); } }, "↻"))),
    el("div", { style: "display:flex;gap:6px;margin-bottom:6px" }, doi, btDoi),
    el("p", { class: "dica" }, "Cole o DOI e a referência completa entra no .bib. Toque numa referência para inserir \\cite{…} no cursor (se o cursor já estiver dentro de um \\cite{…}, a chave é acrescentada)."), filtro, el("div", { style: "height:8px" }), lista);
  desenha();
}
async function abrirNoBib(c) {
  await carregarArquivo(c.arquivo);
  const d = estadoAtual(c.arquivo).doc;
  let linha = 1;
  for (let n = 1; n <= d.lines; n++) if (d.line(n).text.includes("{" + c.chave + ",") || d.line(n).text.includes("{" + c.chave + " ")) { linha = n; break; }
  abrirArquivo(c.arquivo, { linha });
}
function desenharRotulos() {
  const pn = $("#painel"); pn.innerHTML = "";
  const rots = (P.simb && P.simb.rotulos) || [];
  const temCref = P.simb && P.simb.pacotes.includes("cleveref");
  const grupos = [["Figuras", /^fig/i], ["Tabelas", /^tab/i], ["Equações", /^eq/i], ["Seções e capítulos", /^(sec|cap|chap|ch|app|subsec)/i], ["Outros", /./]];
  pn.append(el("h3", {}, "Rótulos", el("span", { class: "acoes" }, el("button", { title: "Atualizar", "aria-label": "Atualizar", onclick: async () => { await atualizarSimbolos(); desenharRotulos(); } }, "↻"))),
    el("p", { class: "dica" }, "Toque para inserir a referência no cursor (" + (temCref ? "\\cref" : "\\ref; equações com \\eqref") + "). A seta ↗ leva até onde o rótulo foi definido."));
  if (!rots.length) pn.append(el("p", { class: "dica" }, "Nenhum \\label{…} encontrado ainda."));
  const usados = new Set();
  for (const [titulo, rx] of grupos) {
    const itens = rots.filter(r => !usados.has(r) && rx.test(r.chave));
    if (!itens.length) continue;
    itens.forEach(r => usados.add(r));
    pn.append(el("h3", { style: "margin-top:12px" }, titulo));
    for (const r of itens) {
      const cmd = temCref ? "cref" : /^eq/i.test(r.chave) ? "eqref" : "ref";
      pn.append(el("div", { class: "ref-item", title: "Inserir \\" + cmd + "{" + r.chave + "}", onclick: () => inserirRefCite(cmd, r.chave) },
        el("div", { style: "flex:1;min-width:0" }, el("div", { class: "k" }, r.chave), el("div", { class: "ti" }, r.arquivo + ":" + r.linha)),
        el("button", { class: "ir", "aria-label": "Ir para a definição", title: "Ir para a definição", onclick: e => { e.stopPropagation(); abrirArquivo(r.arquivo, { linha: r.linha }); } }, "↗")));
    }
  }
}
function desenharArvore() {
  if (!P || painelAtual !== "arquivos") return;
  const pn = $("#painel");
  const rol = pn.scrollTop;
  pn.innerHTML = "";
  const acao = (t, a, f) => el("button", { title: t, "aria-label": t, onclick: f }, a);
  pn.append(el("h3", {}, "Arquivos", el("span", { class: "acoes" },
    acao("Novo arquivo", "+", () => novoArquivo("")), acao("Nova pasta", "▣", () => novaPasta("")), acao("Enviar arquivos (figuras etc.)", "⬆", () => enviar("")))));
  const itens = P.arvore || [];
  const visivel = c => { const partes = c.split("/"); for (let i = 1; i < partes.length; i++) if (pastasFechadas.has(partes.slice(0, i).join("/"))) return false; return true; };
  const ativo = G[grupoFoco].ativa;
  for (const it of itens) {
    if (!visivel(it.caminho)) continue;
    const nivel = it.caminho.split("/").length - 1;
    const nome = it.caminho.split("/").pop();
    const linha = el("div", { class: "arv-item" + (it.caminho === ativo ? " aberto" : ""), style: `padding-left:${6 + nivel * 16}px`, title: it.caminho,
      onclick: () => { if (it.pasta) { pastasFechadas.has(it.caminho) ? pastasFechadas.delete(it.caminho) : pastasFechadas.add(it.caminho); desenharArvore(); } else { abrirArquivo(it.caminho); if (innerWidth <= 1100) $("#painel").hidden = true; } } },
      el("span", { style: "width:12px;color:#8A919B" }, it.pasta ? (pastasFechadas.has(it.caminho) ? "▸" : "▾") : ""),
      el("span", { class: "nm" }, nome + (it.pasta ? "/" : "")),
      it.caminho === P.cfg.main ? el("span", { class: "principal" }, "principal") : null,
      el("button", { class: "mais", "aria-label": "Opções de " + nome, onclick: e => { e.stopPropagation(); menuItem(e, it); } }, "⋯"));
    pn.append(linha);
  }
  if (P.simb && P.simb.estrutura.length) {
    const est = el("div", { class: "estrutura" }, el("h3", {}, "Estrutura"));
    const nivel = { part: 0, chapter: 0, section: 0, subsection: 1, subsubsection: 2, paragraph: 2 };
    const temCap = P.simb.estrutura.some(s => s.nivel === "chapter");
    for (const s of P.simb.estrutura) {
      let n = nivel[s.nivel] ?? 1; if (temCap && s.nivel === "section") n = 1; if (temCap && s.nivel === "subsection") n = 2;
      est.append(el("div", { class: "estr-item n" + n, onclick: () => abrirArquivo(s.arquivo, { linha: s.linha }) }, s.titulo || "(sem título)"));
    }
    pn.append(est);
  }
  pn.scrollTop = rol;
}
function menuItem(e, it) {
  const r = e.currentTarget.getBoundingClientRect();
  const x = r.left, y = r.bottom + 2;
  if (it.pasta) return menuEm(x, y, [
    { rotulo: "Novo arquivo aqui", acao: () => novoArquivo(it.caminho + "/") },
    { rotulo: "Nova pasta aqui", acao: () => novaPasta(it.caminho + "/") },
    { rotulo: "Enviar arquivos para cá", acao: () => enviar(it.caminho + "/") },
    { sep: true }, { rotulo: "Renomear", acao: () => renomear(it) }, { rotulo: "Apagar", acao: () => apagar(it) }]);
  menuEm(x, y, [
    ehTexto(it.caminho) ? { rotulo: "Abrir no painel da esquerda", acao: () => abrirArquivo(it.caminho, { grupo: "A" }) } : { rotulo: "Visualizar", acao: () => abrirArquivo(it.caminho) },
    ehTexto(it.caminho) ? { rotulo: "Abrir no painel da direita", acao: () => abrirArquivo(it.caminho, { grupo: "B" }) } : null,
    /\.tex$/.test(it.caminho) && it.caminho !== P.cfg.main ? { rotulo: "Definir como arquivo principal", acao: async () => { P.cfg = await post(P.base + "/config", { main: it.caminho }); desenharArvore(); atualizarSimbolos(); } } : null,
    { sep: true }, { rotulo: "Renomear", acao: () => renomear(it) }, { rotulo: "Apagar", acao: () => apagar(it) }]);
}
async function recarregarArvore() { const r = await api(P.base + "/arvore"); P.arvore = r.itens; P.cfg = r.config; desenharArvore(); }
async function novoArquivo(pasta) {
  const v = await modal({ titulo: "Novo arquivo", campos: [{ nome: "n", rotulo: "Nome (com a extensão)", valor: pasta + "novo.tex", obrigatorio: true }], ok: "Criar" });
  if (!v) return;
  try { await api(P.base + "/arquivo?caminho=" + enc(v.n), { method: "PUT", body: "" }); await recarregarArvore(); abrirArquivo(v.n); } catch (e) { aviso(e.message); }
}
async function novaPasta(base) {
  const v = await modal({ titulo: "Nova pasta", campos: [{ nome: "n", rotulo: "Nome da pasta", valor: base, obrigatorio: true }], ok: "Criar" });
  if (!v) return;
  try { await post(P.base + "/acao", { acao: "nova-pasta", caminho: v.n }); recarregarArvore(); } catch (e) { aviso(e.message); }
}
function enviar(pasta) {
  return new Promise(res => {
    const i = el("input", { type: "file", multiple: true, style: "display:none" });
    i.onchange = async () => {
      for (const f of i.files) {
        try { await api(P.base + "/arquivo?caminho=" + enc(pasta + f.name), { method: "PUT", body: f }); } catch (e) { aviso(e.message); }
      }
      aviso(i.files.length + " arquivo(s) enviado(s).");
      await recarregarArvore();
      res();
    };
    document.body.append(i); i.click(); setTimeout(() => i.remove(), 60000);
  });
}
async function renomear(it) {
  const v = await modal({ titulo: "Renomear", campos: [{ nome: "n", rotulo: "Novo caminho", valor: it.caminho, obrigatorio: true }], ok: "Renomear" });
  if (!v || v.n === it.caminho) return;
  await salvarTudo();
  try {
    await post(P.base + "/acao", { acao: "renomear", de: it.caminho, para: v.n });
    for (const g of Object.values(G)) { g.abas = g.abas.map(c => (c === it.caminho ? v.n : c)); if (g.ativa === it.caminho) g.ativa = v.n; }
    if (P.arquivos.has(it.caminho)) { P.arquivos.set(v.n, P.arquivos.get(it.caminho)); P.arquivos.delete(it.caminho); }
    await recarregarArvore(); desenharAbas();
  } catch (e) { aviso(e.message); }
}
async function apagar(it) {
  const v = await modal({ titulo: "Apagar " + it.caminho + "?", texto: "Vai para a pasta .lixeira da Bancada TeX (dá para recuperar de lá).", ok: "Apagar" });
  if (!v) return;
  try {
    for (const g of Object.values(G)) for (const c of [...g.abas]) if (c === it.caminho || c.startsWith(it.caminho + "/")) fecharAba(g.id, c);
    await post(P.base + "/acao", { acao: "apagar", caminho: it.caminho });
    for (const c of [...P.arquivos.keys()]) if (c === it.caminho || c.startsWith(it.caminho + "/")) P.arquivos.delete(c);
    recarregarArvore();
  } catch (e) { aviso(e.message); }
}
function desenharPaleta() {
  const pn = $("#painel"); pn.innerHTML = "";
  pn.append(el("h3", {}, "Paleta matemática"), el("p", { class: "dica" }, "Toque para inserir no cursor. Fora de uma equação, o símbolo entra entre $ … $. Tab pula entre os campos."));
  for (const [titulo, itens] of D.PALETA) {
    const largo = titulo === "Matrizes" || titulo.startsWith("Física") || titulo === "Estruturas";
    const grade = el("div", { class: "pal-grade" + (largo ? " largo" : "") });
    for (const [rot, ins] of itens) grade.append(el("button", { title: ins.replace(/\$\{[^}]*\}/g, "□"), html: tex2html(rot), onclick: () => inserirModelo(ins, { matematica: true }) }));
    pn.append(el("div", { class: "pal-grupo" }, el("h3", {}, titulo), grade));
  }
  const amb = el("div", { class: "pal-grade largo" }, ...[["equation", "Equação"], ["equation*", "Sem número"], ["align", "Alinhadas"], ["cases", "Por partes"]].map(([n, r]) =>
    el("button", { onclick: () => { const v = viewFoco(); if (!v) return; if (n === "cases") return porPartes(v); envolverAmbiente(v, n); } }, r)));
  pn.append(el("div", { class: "pal-grupo" }, el("h3", {}, "Ambientes"), amb));
}
function desenharGregas() {
  const pn = $("#painel"); pn.innerHTML = "";
  pn.append(el("h3", {}, "Letras gregas"), el("p", { class: "dica" }, "Dica: no texto, digite \\alp e aperte Tab — o autocompletar já escreve \\alpha."));
  const grade = el("div", { class: "pal-grade" });
  for (const [n, s] of D.GREGAS) grade.append(el("button", { title: "\\" + n, style: "font-family:Georgia,'Cambria Math',serif;font-size:19px", onclick: () => inserirModelo("\\" + n + (/[a-z]$/.test(n) ? " " : ""), { matematica: true }) }, s));
  pn.append(grade);
}
function desenharBusca() {
  const pn = $("#painel"); pn.innerHTML = "";
  const res = el("div");
  let t;
  const inp = el("input", { class: "campo", type: "search", placeholder: "Buscar em todos os arquivos", value: P.ultimaBusca || "", oninput: () => { clearTimeout(t); t = setTimeout(busca, 300); } });
  async function busca() {
    P.ultimaBusca = inp.value;
    res.innerHTML = "";
    if (!inp.value.trim()) return;
    const r = await api(P.base + "/buscar?q=" + enc(inp.value));
    if (!r.resultados.length) res.append(el("p", { class: "dica" }, "Nada encontrado."));
    for (const x of r.resultados) res.append(el("div", { class: "busca-res", onclick: () => abrirArquivo(x.arquivo, { linha: x.linha }) }, el("div", { class: "ar" }, x.arquivo + ":" + x.linha), x.texto));
  }
  pn.append(el("h3", {}, "Buscar no projeto"), inp, el("p", { class: "dica", style: "margin-top:8px" }, "Para buscar e substituir só no arquivo aberto: Ctrl+F no editor."), res);
  inp.focus(); if (inp.value) busca();
}
async function atualizarSimbolos() {
  if (!P) return;
  try { P.simb = await api(P.base + "/simbolos"); if (painelAtual === "arquivos") desenharArvore(); else if (painelAtual === "rotulos" || painelAtual === "referencias") desenharPainel(); } catch {}
}

// ---- compilação, erros e PDF
let pdf = null, compilando = false;
async function compilar() {
  if (!P || compilando) return;
  compilando = true;
  const bt = $("#bt-compilar"); bt.disabled = true; bt.textContent = "Compilando…";
  $("#rod-ponto").className = "ponto rodando"; $("#rod-texto").textContent = "Compilando…";
  try {
    await salvarTudo();
    const r = await post(P.base + "/compilar");
    P.ultimo = r;
    if (r.pdf) { await pdf.carregar(P.base + "/pdf"); if (canal) canal.postMessage({ tipo: "compilado", projeto: P.chave }); }
    const ne = r.erros.length, na = r.avisos.length;
    $("#rod-ponto").className = "ponto " + (ne ? "erro" : "ok");
    $("#rod-texto").textContent = (r.pdf ? (ne ? "Compilado com erros" : "Compilado") : "A compilação falhou") + " em " + String(r.tempo).replace(".", ",") + " s";
    $("#rod-erros").innerHTML = "";
    $("#rod-erros").append(el("span", { class: ne ? "n-erros" : "" }, ne + (ne === 1 ? " erro" : " erros")), " · ", el("span", { class: na ? "n-avisos" : "" }, na + (na === 1 ? " aviso" : " avisos")));
    P.errosPorArquivo = {};
    for (const e of r.erros) if (e.arquivo && e.linha) (P.errosPorArquivo[e.arquivo] ||= []).push(e.linha);
    for (const c of P.arquivos.keys()) aplicarErrosEm(c);
    if (ne) mostrarProblemas(); else if (!$("#problemas").hidden) mostrarProblemas();
    atualizarSimbolos();
  } catch (e) {
    $("#rod-ponto").className = "ponto erro"; $("#rod-texto").textContent = "Falha: " + e.message;
  } finally { compilando = false; bt.disabled = false; bt.textContent = "▶ Compilar"; }
}
function aplicarErrosEm(caminho) {
  if (!P || !P.arquivos.has(caminho)) return;
  editarSemSujar(caminho, { effects: efErros.of((P.errosPorArquivo || {})[caminho] || []) });
}
function editarSemSujar(caminho, spec) {
  const g = grupoCom(caminho);
  if (g) g.view.dispatch(spec); else { const f = P.arquivos.get(caminho); f.state = f.state.update(spec).state; }
}
async function promptIA(e) {
  const r = P.ultimo || {};
  let trecho = "", ini = 0, fim = 0;
  if (e.arquivo && e.linha && (P.arvore || []).some(i => i.caminho === e.arquivo)) {
    try { await carregarArquivo(e.arquivo); const d = estadoAtual(e.arquivo).doc; ini = Math.max(1, e.linha - 3); fim = Math.min(d.lines, e.linha + 2);
      const ls = []; for (let n = ini; n <= fim; n++) ls.push(d.line(n).text); trecho = ls.join("\n"); } catch {}
  }
  const classe = (P.simb && P.ultimo && (P.arvore || []).length) ? await classeDoc() : "";
  return `Estou compilando um documento LaTeX (classe ${classe || "?"}, compilador ${P.cfg.compiler}) e recebi este erro:\n\n${(e.trecho || e.msg).trimEnd()}\n\n` +
    (e.arquivo ? `Arquivo: ${e.arquivo}, linha ${e.linha}.\n` : "") +
    (trecho ? `Trecho do código (linhas ${ini} a ${fim}):\n${trecho}\n\n` : "\n") +
    `Pacotes carregados: ${(P.simb && P.simb.pacotes.join(", ")) || "?"}.\n\nExplique em português, de forma simples, o que causou o erro e me mostre o trecho corrigido.`;
}
async function classeDoc() {
  try { await carregarArquivo(P.cfg.main); const t = estadoAtual(P.cfg.main).doc.toString(); return (/\\documentclass(?:\[[^\]]*\])?\{([^}]+)\}/.exec(t) || [])[1] || ""; } catch { return ""; }
}
function mostrarProblemas() {
  const box = $("#problemas"); box.hidden = false; box.innerHTML = "";
  const r = P.ultimo || { erros: [], avisos: [] };
  box.append(el("div", { class: "prob-cab" }, el("h2", {}, r.erros.length ? (r.pdf ? "A compilação terminou com erros" : "A compilação falhou") : "Sem erros"),
    el("button", { class: "bt", onclick: () => { const w = window.open("", "_blank"); if (w) { w.document.title = "Log"; w.document.body.innerHTML = "<pre style='white-space:pre-wrap;font:12px monospace'></pre>"; w.document.querySelector("pre").textContent = r.log || ""; } } }, "Ver log completo"),
    el("button", { class: "bt", "aria-label": "Fechar", onclick: () => (box.hidden = true) }, "×")));
  for (const e of r.erros) {
    const [tit, expl] = D.ERROS[e.tipo] || D.ERROS.outro;
    const noProjeto = e.arquivo && (P.arvore || []).some(i => i.caminho === e.arquivo);
    const iaBt = el("button", { class: "ia", onclick: async () => { const ok = await copiar(await promptIA(e)); iaBt.textContent = ok ? "✓ Prompt copiado" : "Não foi possível copiar"; setTimeout(() => (iaBt.textContent = "✦ Copiar prompt para a IA"), 2500); } }, "✦ Copiar prompt para a IA");
    box.append(el("div", { class: "prob e" },
      el("div", { class: "tit" }, el("b", {}, tit), el("span", { class: "loc" }, e.arquivo ? `${e.arquivo}${e.linha ? " · linha " + e.linha : ""}` : "")),
      el("pre", {}, (e.trecho || e.msg).trimEnd()),
      expl ? el("div", { class: "expl" }, el("b", {}, "O que isso costuma significar: "), expl) : null,
      el("div", { class: "linha-bt" },
        noProjeto && e.linha ? el("button", { onclick: () => abrirArquivo(e.arquivo, { linha: e.linha }) }, "Ir para a linha " + e.linha) : null,
        iaBt, el("span", { style: "align-self:center;font-size:12.5px;color:#5B6370" }, "depois cole em:"),
        el("a", { href: "https://claude.ai/new", target: "_blank", rel: "noopener" }, "Claude"),
        el("a", { href: "https://gemini.google.com/app", target: "_blank", rel: "noopener" }, "Gemini"),
        el("a", { href: "https://chatgpt.com/", target: "_blank", rel: "noopener" }, "ChatGPT"))));
  }
  if (r.avisos.length) {
    const d = el("details", {}, el("summary", { style: "cursor:pointer;font-size:13.5px;color:#8A4B08" }, r.avisos.length + " aviso(s): citações/referências indefinidas, texto saindo da margem…"));
    for (const a of r.avisos.slice(0, 80)) d.append(el("div", { style: "font-family:var(--mono);font-size:12px;padding:4px 0;border-bottom:1px solid #ECEEF0" }, a.msg));
    box.append(d);
  }
}
async function localizarNoPdf() {
  const v = viewFoco(); if (!v) return;
  const g = G[grupoFoco];
  const linha = v.state.doc.lineAt(v.state.selection.main.head).number;
  try {
    const r = await api(P.base + `/synctex?modo=view&arquivo=${enc(g.ativa)}&linha=${linha}`);
    if (r.erro) return aviso("Não encontrei essa posição no PDF. Compile de novo e tente outra vez.");
    if (document.body.dataset.vista === "codigo" && innerWidth <= 1100) definirVista("ambos");
    pdf.destacar(r.pagina, r.x, r.y, r.w, r.h);
    if (canal) canal.postMessage({ tipo: "destacar", projeto: P.chave, ...r });
  } catch (e) { aviso(e.message); }
}
async function synctexEdit(pg, x, y) {
  const r = await api(P.base + `/synctex?modo=edit&pagina=${pg}&x=${x.toFixed(1)}&y=${y.toFixed(1)}`);
  if (r.erro || !r.arquivo) return aviso("Não encontrei essa posição no código.");
  if (document.body.dataset.vista === "pdf" && innerWidth <= 1100) definirVista("ambos");
  abrirArquivo(r.arquivo, { linha: r.linha });
}
function definirVista(v) {
  document.body.dataset.vista = v; guarda.gravar("vista", v);
  document.querySelectorAll(".alternar-vista button").forEach(b => b.classList.toggle("ativo", b.dataset.vista === v));
}

// ---- abrir/fechar projeto
function fecharProjeto() {
  if (!P) return;
  const baseCo = P.cfg && P.cfg.coedicao ? P.base : null;
  clearTimeout(timerCo);
  salvarTudo().then(() => { agendarSync(500); if (baseCo) post(baseCo + "/coedicao", { acao: "sincronizar" }).catch(() => {}); });
  for (const g of Object.values(G)) { if (g.view) g.view.destroy(); g.view = null; g.abas = []; g.ativa = null; }
  P = null;
}
async function abrirProjeto(pasta, nome) {
  fecharProjeto();
  $("#inicio").hidden = true; $("#auxiliar").hidden = true; $("#editor").hidden = false;
  document.title = nome + " · Bancada TeX";
  $("#ed-nome").textContent = "/ " + pasta + " / " + nome;
  P = { pasta, nome, chave: pasta + "/" + nome, base: "/api/p/" + enc(pasta) + "/" + enc(nome), arquivos: new Map(), simb: null };
  $("#problemas").hidden = true;
  $("#rod-palavras").textContent = "Contar palavras";
  $("#rod-ponto").className = "ponto"; $("#rod-texto").textContent = "Ainda não compilado"; $("#rod-erros").innerHTML = "";
  vazioGrupo("A");
  try { const r = await api(P.base + "/arvore"); P.arvore = r.itens; P.cfg = r.config; }
  catch (e) { aviso("Projeto não encontrado."); location.hash = "#/"; return; }
  $("#ed-compilador").value = P.cfg.compiler || "pdflatex";
  $("#grupoB").hidden = true;
  mostrarPainel(painelAtual === "arquivos" || innerWidth > 1100 ? painelAtual : "arquivos");
  if (innerWidth <= 1100) $("#painel").hidden = true;
  $("#pdf-baixar").href = P.base + "/pdf?baixar=1";
  await atualizarSimbolos();
  let est = null;
  try { est = (await api("/api/estado")).recentes.find(r => r.pasta === pasta && r.nome === nome); } catch {}
  const existe = c => (P.arvore || []).some(i => i.caminho === c);
  const ab = est && est.abertos;
  if (ab && ab.A && ab.A.some(existe)) {
    for (const c of ab.A.filter(existe)) await abrirArquivo(c, { grupo: "A", foco: false });
    if (ab.B && ab.B.some(existe)) { mostrarGrupoB(true); for (const c of ab.B.filter(existe)) await abrirArquivo(c, { grupo: "B", foco: false }); if (existe(ab.ativaB)) await abrirArquivo(ab.ativaB, { grupo: "B", foco: false }); }
    if (existe(ab.ativaA)) await abrirArquivo(ab.ativaA, { grupo: "A", foco: false });
    if (est.arquivo && existe(est.arquivo)) await abrirArquivo(est.arquivo, { linha: est.linha });
  } else if (P.cfg.main) await abrirArquivo(P.cfg.main);
  post("/api/estado", { pasta, nome }).catch(() => {});
  agendarSync(1500);
  CO_ESTADO = { estado: "", pendentes: [] }; indicadorCo(); agendarCo(1200);
  const ok = await pdf.carregar(P.base + "/pdf");
  if (ok) $("#rod-texto").textContent = "PDF da última compilação";
  else compilar();
}

// ---- sincronização: Google Drive ou Dr Cloud, à escolha
let SYNC = { ligado: false }, timerSync = null, sincronizando = false;
function agendarSync(ms) { if (!SYNC.ligado) return; clearTimeout(timerSync); timerSync = setTimeout(() => sincronizar(), ms); }
function indicadorSync() {
  for (const b of document.querySelectorAll("[data-sync]")) {
    b.classList.remove("ok", "erro", "rodando");
    const t = b.querySelector(".txt");
    if (!SYNC.ligado) { t.textContent = "Sincronização desligada"; b.title = "Toque para ligar a sincronização"; continue; }
    if (sincronizando || SYNC.estado === "rodando") { b.classList.add("rodando"); t.textContent = "Sincronizando…"; b.title = ""; continue; }
    if (SYNC.estado === "erro") { b.classList.add("erro"); t.textContent = "Não sincronizado"; b.title = SYNC.msg || ""; continue; }
    b.classList.add("ok");
    t.textContent = SYNC.ultimo ? "Sincronizado · " + SYNC.onde : SYNC.onde;
    b.title = SYNC.ultimo ? "Última sincronização: " + new Date(SYNC.ultimo * 1000).toLocaleString("pt-BR") : "";
  }
}
async function lerSync() { try { SYNC = await api("/api/sync"); } catch {} indicadorSync(); return SYNC; }
async function sincronizar({ avisar = false } = {}) {
  if (!SYNC.ligado || sincronizando) return;
  sincronizando = true; indicadorSync();
  let r;
  try { await salvarTudo(); r = await post("/api/sync", { acao: "agora" }); } catch (e) { r = { ok: false, erro: e.message }; }
  sincronizando = false;
  await lerSync();
  if (!r.ok) { if (avisar || !r.ocupado) aviso("Sincronização: " + (r.erro || "falhou"), 6000); return; }
  if (r.conflitos && r.conflitos.length) aviso("Conflito em " + r.conflitos.map(c => c.arquivo.split("/").pop()).join(", ") + ": o mesmo arquivo foi editado nos dois aparelhos. As duas versões foram mantidas (a outra ficou como “(conflito …)”).", 10000);
  else if (avisar) aviso(`Sincronizado: ${r.enviados} enviado(s), ${r.recebidos} recebido(s).`);
  if (!(r.recebidos || r.apagados || (r.conflitos && r.conflitos.length))) return;
  if (P) await aplicarMudancasDoDrive(r.alterados || []);
  else if (!$("#inicio").hidden) mostrarInicio();
}
async function aplicarMudancasDoDrive(alterados) {
  const pref = "projetos/" + P.pasta + "/" + P.nome + "/";
  const meus = alterados.filter(a => a.startsWith(pref)).map(a => a.slice(pref.length));
  if (!meus.length) return;
  try { await recarregarArvore(); } catch { aviso("Este projeto foi apagado no outro aparelho."); location.hash = "#/"; return; }
  const existe = c => (P.arvore || []).some(i => i.caminho === c);
  for (const c of meus) {
    const f = P.arquivos.get(c);
    if (!f) continue;
    if (!existe(c)) { for (const g of Object.values(G)) if (g.abas.includes(c)) fecharAba(g.id, c); P.arquivos.delete(c); continue; }
    if (f.sujo) continue;
    try {
      const txt = await api(P.base + "/arquivo?caminho=" + enc(c));
      const st = estadoAtual(c);
      if (st.doc.toString() !== txt) editarSemSujar(c, { changes: { from: 0, to: st.doc.length, insert: txt }, annotations: DO_DRIVE.of(true) });
    } catch {}
  }
  atualizarSimbolos();
  aviso("Arquivos atualizados com as mudanças do outro aparelho.");
}
async function configSync() {
  await lerSync();
  const fundo = el("div", { class: "fundo-modal" });
  let parar = false;
  const fechar = () => { parar = true; fundo.remove(); };
  fundo.onclick = e => { if (e.target === fundo) fechar(); };
  const caixa = el("div", { class: "modal", style: "width:min(560px,100%)" });
  const texto = t => el("p", { style: "font-size:13.5px;color:#4A5260;line-height:1.55;margin:0" }, t);
  const reabrir = () => { fechar(); configSync(); };
  const erro = el("div", { class: "erro-msg", role: "alert" });
  const tenta = f => async () => { erro.textContent = ""; try { await f(); } catch (e) { erro.textContent = e.message; } };
  const cabeca = () => [el("h2", {}, "Sincronização"), texto("Mantém os projetos iguais no notebook e no tablet. É opcional: escolha um caminho, e o mesmo nos dois aparelhos.")];

  // a chave: um caminho de cada vez
  const opcao = (via, nome, desc, aoEscolher) => el("label", { class: "conta", style: "cursor:pointer;flex-direction:row;align-items:flex-start" },
    el("input", { type: "radio", name: "via", value: via, ...(SYNC.via === via ? { checked: "" } : {}), onchange: tenta(aoEscolher) }),
    el("div", {}, el("b", {}, nome), el("div", { style: "font-size:12.5px;color:#4A5260" }, desc)));
  const escolhe = async via => { SYNC = await post("/api/sync", { acao: "via", via }); indicadorSync(); if (SYNC.ligado) sincronizar({ avisar: true }); reabrir(); };

  function telaChave() {
    caixa.replaceChildren(...cabeca(),
      opcao("", "Desligada", "Os projetos ficam só neste aparelho.", async () => { await post("/api/sync", { acao: "desligar" }); await lerSync(); reabrir(); }),
      opcao("drive", "Google Drive", SYNC.tem_drive ? SYNC.email || "Conta Google conectada" : "Pasta “Bancada TeX (sincronização)” do seu Drive. Precisa de um cliente do Google Cloud.", async () => { if (SYNC.tem_drive) await escolhe("drive"); else telaDrive(); }),
      opcao("drcloud", "Dr Cloud", SYNC.tem_nuvem ? "Já permitido neste aparelho." : "A nuvem dos seus celulares. Precisa do Dr Cloud aberto neste aparelho.", async () => { if (SYNC.tem_nuvem) await escolhe("drcloud"); else await telaNuvem(); }));
    if (SYNC.ligado) {
      caixa.append(el("div", { style: "font-size:12.5px;color:#4A5260" }, SYNC.ultimo ? "Última sincronização: " + new Date(SYNC.ultimo * 1000).toLocaleString("pt-BR") : "Ainda não sincronizou."));
      if (SYNC.estado === "erro") caixa.append(el("div", { class: "alerta" }, SYNC.msg));
      if (SYNC.via === "drcloud" && !SYNC.tem_nuvem) caixa.append(el("div", { class: "botoes" }, el("button", { class: "bt", onclick: tenta(telaNuvem) }, "Ligar de novo ao Dr Cloud")));
      caixa.append(el("p", { style: "font-size:13px;color:#4A5260;line-height:1.55;margin:0" }, "É automática: ao abrir o app, ao abrir e fechar um projeto, alguns segundos depois de cada alteração e a cada 3 minutos. Se o mesmo arquivo for editado nos dois aparelhos ao mesmo tempo, as duas versões são mantidas."));
    }
    caixa.append(erro, el("div", { class: "botoes" }, el("button", { class: "bt", onclick: fechar }, "Fechar"),
      SYNC.ligado ? el("button", { class: "bt-prim", onclick: () => { fechar(); sincronizar({ avisar: true }); } }, "Sincronizar agora") : null));
  }

  async function telaNuvem() {
    const { codigo } = await post("/api/sync", { acao: "pedir" });
    caixa.replaceChildren(el("h2", {}, "Ligar ao Dr Cloud"), texto("Abra o Dr Cloud neste mesmo aparelho, confira se o código é igual a este e aperte Permitir."),
      el("div", { style: "font-size:34px;font-weight:700;letter-spacing:6px;text-align:center;padding:10px" }, codigo), erro,
      el("div", { class: "botoes" }, el("button", { class: "bt", onclick: reabrir }, "Cancelar")));
    for (let i = 0; i < 200 && !parar; i++) {
      await new Promise(r => setTimeout(r, 1000));
      if (parar) return;
      const r = await post("/api/sync", { acao: "verificar" }).catch(e => { erro.textContent = e.message; return null; });
      if (!r) return;
      if (r.ligado) return escolhe("drcloud");
    }
  }

  function telaDrive() {
    const cid = el("input", { class: "campo", placeholder: "123456-abc.apps.googleusercontent.com", value: SYNC.client_id || "" });
    const sec = el("input", { class: "campo", type: "password", placeholder: "GOCSPX-…" });
    const entrar = el("button", { class: "bt-prim", onclick: tenta(async () => {
      const r = await post("/api/sync", { acao: "login", client_id: cid.value, client_secret: sec.value });
      window.open(r.url, "_blank");
      entrar.textContent = "Esperando o login no Google…"; entrar.disabled = true;
      const t0 = Date.now();
      const espera = setInterval(async () => {
        await lerSync();
        const deu = SYNC.via === "drive" && SYNC.ligado;
        if (deu || parar || Date.now() - t0 > 300000) { clearInterval(espera); if (!parar) fechar(); if (deu) { aviso("Sincronização ligada: " + SYNC.email); sincronizar({ avisar: true }); } }
      }, 2000);
    }) }, "Entrar com a conta Google e ligar");
    caixa.replaceChildren(el("h2", {}, "Sincronização pelo Google Drive"),
      texto("Mantém os projetos iguais no notebook e no tablet, numa pasta do seu Google Drive. É preciso preparar uma vez, no Google Cloud, um cliente do tipo “App para computador” (passo a passo completo no LEIA-ME, seção “Sincronização”). Depois cole aqui os dois códigos:"),
      el("label", {}, "ID do cliente (Client ID)", cid), el("label", {}, "Chave secreta do cliente (Client secret)", sec),
      el("p", { style: "font-size:12.5px;color:#6B7280;margin:0" }, "Os códigos e o acesso à sua conta ficam guardados só neste aparelho. Faça o mesmo login no outro aparelho, com os mesmos códigos e a mesma conta Google."),
      erro, el("div", { class: "botoes" }, el("button", { class: "bt", onclick: reabrir }, "Cancelar"), entrar));
  }

  telaChave();
  fundo.append(caixa); document.body.append(fundo);
}

// ---- atualização: baixa a versão nova do site do programa, confere e reabre
async function configAtualiza() {
  const fundo = el("div", { class: "fundo-modal" }), fechar = () => fundo.remove();
  fundo.onclick = e => { if (e.target === fundo) fechar(); };
  const msg = el("div", { class: "conta", role: "status" }, "Procurando…"), botoes = el("div", { class: "botoes" }, el("button", { class: "bt", onclick: fechar }, "Fechar"));
  fundo.append(el("div", { class: "modal", style: "width:min(480px,100%)" }, el("h2", {}, "Atualização"), msg, el("p", { style: "font-size:13px;color:#4A5260;margin:0" }, "Os seus projetos ficam em outra pasta e não são tocados."), botoes));
  document.body.append(fundo);
  try {
    const v = await api("/api/atualizacao");
    msg.textContent = v.nova ? `Há uma versão nova: ${v.versao}. Você usa a ${v.atual}.` : `Você já usa a versão mais nova (${v.atual}).`;
    if (v.nova) botoes.append(el("button", { class: "bt-prim", onclick: async e => {
      e.target.disabled = true; msg.textContent = "Baixando e conferindo…";
      try {
        await salvarTudo();
        const r = await post("/api/atualizacao");
        msg.textContent = "Abrindo a versão " + r.versao + "…";
        for (let i = 0; i < 40; i++) {
          await new Promise(ok => setTimeout(ok, 700));
          const n = await api("/api/info").catch(() => null);
          if (n && n.versao === r.versao) return location.reload();
        }
        msg.textContent = "A versão nova foi instalada. Feche a janela preta e abra a Bancada TeX de novo.";
      } catch (x) { msg.textContent = x.message; e.target.disabled = false; }
    } }, "Atualizar agora"));
  } catch (e) { msg.textContent = e.message; }
}

// ---- coedição pelo GitHub (Fase 6)
let timerCo = null, CO_ESTADO = { estado: "", pendentes: [] }, coRodando = false;
const compartilhado = () => !!(P && P.cfg && P.cfg.coedicao);
function agendarCo(ms) { if (!compartilhado()) return; clearTimeout(timerCo); timerCo = setTimeout(() => sincronizarCo(), ms); }
function indicadorCo() {
  const b = $("#co-bt"); if (!b) return;
  b.classList.remove("ok", "erro", "rodando", "conflito");
  const t = b.querySelector(".txt");
  if (!compartilhado()) { t.textContent = "Compartilhar"; b.title = "Compartilhar este projeto com coautores (GitHub, repositório privado)"; return; }
  if (coRodando) { b.classList.add("rodando"); t.textContent = "Coedição…"; b.title = "Juntando as mudanças com o GitHub"; return; }
  if (CO_ESTADO.pendentes.length) { b.classList.add("conflito"); t.textContent = "Conflito para resolver"; b.title = CO_ESTADO.pendentes.join(", "); return; }
  if (CO_ESTADO.estado === "erro") { b.classList.add("erro"); t.textContent = "Coedição: não enviado"; b.title = CO_ESTADO.msg || ""; return; }
  b.classList.add("ok"); t.textContent = "Coedição"; b.title = CO_ESTADO.quando ? "Em dia com o GitHub (" + new Date(CO_ESTADO.quando).toLocaleTimeString("pt-BR") + ")" : P.cfg.coedicao.repo;
}
function difSimples(a, b) {
  let i = 0; const m = Math.min(a.length, b.length);
  while (i < m && a.charCodeAt(i) === b.charCodeAt(i)) i++;
  let j = 0; while (j < m - i && a.charCodeAt(a.length - 1 - j) === b.charCodeAt(b.length - 1 - j)) j++;
  return { from: i, to: a.length - j, insert: b.slice(i, b.length - j) };
}
async function sincronizarCo({ avisar = false } = {}) {
  if (!compartilhado() || coRodando) return;
  const proj = P;
  coRodando = true; indicadorCo();
  let r;
  try {
    await salvarTudo();
    const t0 = {}; for (const [c] of proj.arquivos) try { t0[c] = estadoAtual(c).doc.toString(); } catch {}
    r = await post(proj.base + "/coedicao", { acao: "sincronizar" });
    if (P !== proj) return;
    if (r.ocupado) return;
    CO_ESTADO = { estado: "ok", pendentes: r.pendentes || [], quando: Date.now() };
    if ((r.mudou || []).length) await aplicarMudancasCo(r.mudou, t0);
    if (r.pendentes && r.pendentes.length) aviso("Você e um coautor mudaram o mesmo trecho de " + r.pendentes.map(c => c.split("/").pop()).join(", ") + ". Toque em “Conflito para resolver”, no alto, para escolher.", 10000);
    else if (r.conflitos && r.conflitos.some(c => c.copia)) aviso("A mesma figura foi trocada pelos dois lados: a do coautor ficou como “" + r.conflitos.find(c => c.copia).copia + "”.", 9000);
    else if (avisar) aviso(r.enviado ? "Enviado: " + r.mensagem : (r.mudou || []).length ? "Recebidas as mudanças dos coautores." : "Tudo em dia com o GitHub.");
  } catch (e) {
    CO_ESTADO = { estado: "erro", pendentes: CO_ESTADO.pendentes, msg: e.message };
    if (avisar) aviso("Coedição: " + e.message, 7000);
  } finally { coRodando = false; indicadorCo(); }
}
async function aplicarMudancasCo(mudou, t0) {
  try { await recarregarArvore(); } catch { return; }
  const existe = c => (P.arvore || []).some(i => i.caminho === c);
  let algum = false;
  for (const c of mudou) {
    const f = P.arquivos.get(c);
    if (!f) continue;
    if (!existe(c)) { for (const g of Object.values(G)) if (g.abas.includes(c)) fecharAba(g.id, c); P.arquivos.delete(c); continue; }
    let tS; try { tS = await api(P.base + "/arquivo?caminho=" + enc(c)); } catch { continue; }
    if (typeof tS !== "string") continue;
    const tE = estadoAtual(c).doc.toString();
    if (tE === tS) continue;
    algum = true;
    if (t0[c] == null || tE === t0[c]) editarSemSujar(c, { changes: difSimples(tE, tS), annotations: DO_DRIVE.of(true) });
    else {
      // você digitou enquanto juntava: aplica só o que veio do coautor, por cima do que você digitou
      const A = CM.ChangeSet.of([difSimples(t0[c], tS)], t0[c].length), U = CM.ChangeSet.of([difSimples(t0[c], tE)], t0[c].length);
      editarArquivo(c, { changes: A.map(U) });
    }
  }
  atualizarSimbolos();
  if (algum) aviso("Chegaram mudanças dos coautores.");
}
function ctxCo() {
  return {
    P: () => P, el, api, post, aviso, modal, copiar, tempoRel, salvarTudo,
    recarregarConfig: async () => { const r = await api(P.base + "/arvore"); P.arvore = r.itens; P.cfg = r.config; },
    atualizarIndicador: () => { indicadorCo(); agendarCo(500); },
    sincronizarAgora: () => sincronizarCo({ avisar: true }),
    textoDe: async c => (P.arquivos.has(c) ? estadoAtual(c).doc.toString() : String(await api(P.base + "/arquivo?caminho=" + enc(c)))),
    gravarTexto: async (c, txt) => {
      if (P.arquivos.has(c)) { const st = estadoAtual(c); editarArquivo(c, { changes: difSimples(st.doc.toString(), txt) }); await salvar(c); }
      else await api(P.base + "/arquivo?caminho=" + enc(c), { method: "PUT", body: txt, headers: { "Content-Type": "text/plain; charset=utf-8" } });
    },
    abrirNaLinha: (c, linha) => abrirArquivo(c, { linha }),
    restaurarCo: async (sha, arquivo) => {
      await salvarTudo();
      try {
        const r = await post(P.base + "/coedicao", { acao: "restaurar", sha, arquivo });
        for (const c of r.restaurados) {
          if (!P.arquivos.has(c)) continue;
          const txt = await api(P.base + "/arquivo?caminho=" + enc(c));
          editarSemSujar(c, { changes: difSimples(estadoAtual(c).doc.toString(), txt) });
        }
        await recarregarArvore(); aviso("Restaurado: " + r.restaurados.join(", ") + ". Enviando aos coautores…"); agendarCo(1500);
      } catch (e) { aviso(e.message, 7000); }
    },
    pdfDiferencasCo: async c => {
      await salvarTudo();
      aviso("Gerando o PDF com as mudanças desde essa versão (latexdiff)…", 30000);
      try {
        const r = await post(P.base + "/coedicao", { acao: "latexdiff", sha: c.sha });
        if (!r.ok) return aviso("Não consegui gerar o PDF das mudanças. " + (r.erros && r.erros[0] ? r.erros[0].msg : ""), 8000);
        aviso("Pronto: o PDF abriu numa nova aba."); window.open(P.base + "/diferencas.pdf?t=" + Date.now(), "_blank");
      } catch (e) { aviso(e.message, 8000); }
    },
  };
}
function menuCo(ev) {
  if (!P) return;
  if (!compartilhado()) return COE.abrirCompartilhar(ctxCo());
  const r = ev.currentTarget.getBoundingClientRect();
  menuEm(r.left, r.bottom + 4, [
    { titulo: "Coedição · " + P.cfg.coedicao.repo },
    ...CO_ESTADO.pendentes.map(c => ({ rotulo: "Resolver conflito em " + c.split("/").pop(), acao: () => COE.resolverConflitos(ctxCo(), c) })),
    CO_ESTADO.pendentes.length ? { sep: true } : null,
    { rotulo: "Sincronizar agora", acao: () => sincronizarCo({ avisar: true }) },
    { rotulo: "Pessoas com acesso…", acao: () => COE.janelaPessoas(ctxCo()) },
    { rotulo: "Histórico dos coautores", acao: () => { abaHist = "co"; mostrarPainel("historico"); if ($("#painel").hidden) $("#painel").hidden = false; } },
    { rotulo: "Conta do GitHub…", acao: () => COE.janelaConta(ctxCo()) },
    CO_ESTADO.estado === "erro" ? { titulo: "Último erro: " + CO_ESTADO.msg } : null,
  ]);
}

// ---- inicialização
function iniciar() {
  pdf = new PdfPane($("#pdf-caixa"), {
    aoDuploClique: (pg, x, y) => synctexEdit(pg, x, y),
    aoMudarPagina: (n, t) => ($("#pdf-pag").textContent = `Página ${n} de ${t}`),
  });
  $("#pdf-mais").onclick = () => pdf.setZoom("mais");
  $("#pdf-menos").onclick = () => pdf.setZoom("menos");
  $("#pdf-largura").onclick = () => pdf.setZoom("largura");
  $("#pdf-local").onclick = localizarNoPdf;
  $("#pdf-janela").onclick = () => { if (P) window.open("pdf.html#" + enc(P.pasta) + "/" + enc(P.nome), "bancada-pdf", "popup,width=900,height=1000"); };
  $("#bt-compilar").onclick = compilar;
  $("#ed-compilador").onchange = async e => { P.cfg = await post(P.base + "/config", { compiler: e.target.value }); aviso("Compilador: " + e.target.selectedOptions[0].textContent + ". Compile de novo."); };
  document.querySelectorAll(".formatacao [data-f]").forEach(b => b.addEventListener("click", () => formatar(b.dataset.f, b)));
  document.querySelectorAll(".formatacao button").forEach(b => b.addEventListener("mousedown", e => e.preventDefault()));
  document.querySelectorAll(".atividades button").forEach(b => b.onclick = () => mostrarPainel(b.dataset.painel));
  document.querySelectorAll(".alternar-vista button").forEach(b => b.onclick = () => definirVista(b.dataset.vista));
  definirVista(guarda.ler("vista", "ambos"));
  $("#rod-estado").onclick = () => P && P.ultimo && mostrarProblemas();
  $("#rod-palavras").onclick = contarPalavras;
  $("#rod-erros").onclick = () => P && P.ultimo && mostrarProblemas();
  const larg = guarda.ler("pdfLargura", null); if (larg) document.documentElement.style.setProperty("--pdf-largura", larg + "px");
  const div = $("#divisor");
  div.addEventListener("pointerdown", e => {
    div.setPointerCapture(e.pointerId); div.classList.add("arrastando");
    const corpo = $(".corpo").getBoundingClientRect();
    const mover = ev => { const w = Math.max(220, Math.min(corpo.right - ev.clientX, corpo.width - 380)); document.documentElement.style.setProperty("--pdf-largura", w + "px"); };
    const soltar = ev => { div.classList.remove("arrastando"); div.removeEventListener("pointermove", mover); div.removeEventListener("pointerup", soltar);
      guarda.gravar("pdfLargura", parseInt(getComputedStyle(document.documentElement).getPropertyValue("--pdf-largura"))); };
    div.addEventListener("pointermove", mover); div.addEventListener("pointerup", soltar);
  });
  document.querySelectorAll("[data-sync]").forEach(b => b.onclick = configSync);
  $("#co-bt").onclick = menuCo;
  $("#in-compartilhados").onclick = () => COE.abrirCompartilhados(ctxCo());
  COE.lerConta(ctxCo());
  setInterval(() => { if (!document.hidden) agendarCo(100); }, 120000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) agendarCo(800); });
  lerSync().then(() => agendarSync(800));
  setInterval(() => { if (!document.hidden) agendarSync(100); }, 180000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) agendarSync(600); });
  if (canal) canal.onmessage = ev => {
    const m = ev.data;
    if (m.tipo === "sync-login") { lerSync(); return; }
    if (!P || m.projeto !== P.chave) return;
    if (m.tipo === "ir") { abrirArquivo(m.arquivo, { linha: m.linha }); window.focus(); }
    if (m.tipo === "pedir-compilar") compilar();
  };
  document.addEventListener("visibilitychange", () => { if (document.hidden) salvarTudo(); });
  window.addEventListener("beforeunload", e => { if (P && [...P.arquivos.values()].some(f => f.sujo)) { salvarTudo(); e.preventDefault(); e.returnValue = ""; } });
  window.addEventListener("hashchange", rota);
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
  rota();
}
async function rota() {
  const h = location.hash.replace(/^#\/?/, "");
  if (h.startsWith("novo/auxiliar")) return mostrarAuxiliar();
  if (h.startsWith("titikz")) { if (!document.getElementById("titikz")) { if ($("#inicio").hidden && $("#editor").hidden) await mostrarInicio().catch(() => {}); abrirTiTikzSolto(); } return; }
  if (document.getElementById("titikz") && !P) document.getElementById("titikz").remove();
  const m = /^p\/([^/?]+)\/([^/?]+)(?:\?(.*))?/.exec(h);
  if (m) {
    const pasta = decodeURIComponent(m[1]), nome = decodeURIComponent(m[2]);
    const q = new URLSearchParams(m[3] || "");
    if (!P || P.pasta !== pasta || P.nome !== nome) await abrirProjeto(pasta, nome);
    if (q.get("arquivo") && P) abrirArquivo(q.get("arquivo"), { linha: parseInt(q.get("linha")) || 1 });
  } else mostrarInicio().catch(e => aviso("O servidor da Bancada TeX não respondeu. Ele está aberto? " + e.message, 8000));
}
iniciar();
