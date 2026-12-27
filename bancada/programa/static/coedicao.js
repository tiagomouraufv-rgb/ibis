// Bancada TeX — coedição pelo GitHub (Fase 6): conta, compartilhar, pessoas, conflitos, histórico por autor.
export const CO = { conta: null };

const corAutor = nome => { let h = 0; for (const c of nome || "?") h = (h * 31 + c.charCodeAt(0)) % 360; return `hsl(${h} 55% 38%)`; };
const iniciais = nome => (nome || "?").split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0].toUpperCase()).join("");
function caixa(ctx, titulo, largura = 600) {
  const { el } = ctx;
  const fundo = el("div", { class: "fundo-modal" });
  const fechar = () => fundo.remove();
  fundo.onclick = e => { if (e.target === fundo) fechar(); };
  const cx = el("div", { class: "modal", style: `width:min(${largura}px,100%)` }, el("h2", {}, titulo));
  fundo.append(cx); document.body.append(fundo);
  return { cx, fechar, fundo };
}
const link = (ctx, url, txt) => ctx.el("a", { href: url, target: "_blank", rel: "noopener", class: "co-link" }, txt);

export async function lerConta(ctx) {
  try { CO.conta = await ctx.api("/api/github"); } catch { CO.conta = { ligado: false }; }
  return CO.conta;
}

// ------------------------------------------------------------------ conta do GitHub
export async function janelaConta(ctx, { depois } = {}) {
  const { el, post, aviso } = ctx;
  await lerConta(ctx);
  const { cx, fechar } = caixa(ctx, "Conta do GitHub", 620);
  const C = CO.conta;
  if (C.ligado) {
    const nome = el("input", { class: "campo", value: C.nome || "" });
    const email = el("input", { class: "campo", value: C.email || "" });
    cx.append(
      el("div", { class: "conta" }, el("span", { class: "co-avatar", style: `background:${corAutor(C.nome)}` }, iniciais(C.nome || C.login)),
        el("div", {}, el("b", {}, "@" + C.login), el("div", { style: "font-size:12.5px;color:#4A5260" }, "Conectado neste aparelho"))),
      C.doisfatores === false ? el("div", { class: "alerta" }, el("b", {}, "Ative a verificação em duas etapas. "),
        "Ela impede que alguém entre na sua conta só com a senha (e, com isso, veja os artigos ainda não publicados). ", link(ctx, "https://github.com/settings/security", "Abrir a configuração de segurança do GitHub")) : null,
      el("p", { class: "dica", style: "margin:0" }, "Nome e e-mail aparecem no histórico (“Tiago editou metodos.tex”). O e-mail padrão é um endereço do GitHub que esconde o seu e-mail verdadeiro."),
      el("label", {}, "Seu nome no histórico", nome), el("label", {}, "E-mail no histórico", email),
      el("div", { class: "botoes" },
        el("button", { class: "bt", onclick: async () => { const v = await ctx.modal({ titulo: "Sair da conta do GitHub?", texto: "Os projetos continuam neste aparelho. A coedição para até você entrar de novo.", ok: "Sair" }); if (v) { await post("/api/github", { acao: "sair" }); await lerConta(ctx); fechar(); } } }, "Sair"),
        el("button", { class: "bt-prim", onclick: async () => { await post("/api/github", { acao: "identidade", nome: nome.value, email: email.value }); await lerConta(ctx); fechar(); aviso("Identidade salva."); if (depois) depois(); } }, depois ? "Salvar e continuar" : "Salvar")));
    return;
  }
  const erro = el("div", { class: "erro-msg" });
  const cid = el("input", { class: "campo", value: C.client_id || "", placeholder: "Ov23li… ou Iv1.…" });
  const area = el("div", { style: "display:flex;flex-direction:column;gap:10px" });
  const bEntrar = el("button", { class: "bt-prim" }, "Entrar com o GitHub");
  bEntrar.onclick = async () => {
    erro.textContent = "";
    try {
      const r = await post("/api/github", { acao: "dispositivo", client_id: cid.value });
      area.innerHTML = "";
      const st = el("div", { class: "dica", style: "margin:0" }, "Esperando você autorizar no GitHub…");
      area.append(el("div", { class: "co-codigo-caixa" },
        el("div", { class: "dica", style: "margin:0" }, "1. Copie este código:"),
        el("div", { class: "co-codigo" }, r.codigo),
        el("button", { class: "bt", onclick: () => ctx.copiar(r.codigo).then(() => aviso("Código copiado.")) }, "Copiar código"),
        el("div", { class: "dica", style: "margin:8px 0 0" }, "2. Abra a página do GitHub, cole o código e toque em “Authorize”:"),
        el("a", { class: "bt-prim", href: r.url, target: "_blank", rel: "noopener", style: "text-decoration:none;text-align:center" }, "Abrir " + r.url.replace(/^https?:\/\//, ""))), st);
      const t0 = Date.now();
      const passo = async () => {
        if (!document.body.contains(area)) return;
        let v; try { v = await post("/api/github", { acao: "verificar" }); } catch (e) { st.textContent = e.message; return; }
        if (v.estado === "ok") { await lerConta(ctx); fechar(); aviso("Conectado ao GitHub como @" + v.login); janelaConta(ctx, { depois }); return; }
        if (v.estado === "esperando" && Date.now() - t0 < 900000) return setTimeout(passo, Math.max(2, r.intervalo) * 1000);
        st.textContent = v.estado === "expirou" ? "O código expirou. Feche e tente de novo." : "O GitHub recusou: " + (v.msg || v.estado);
      };
      setTimeout(passo, Math.max(2, r.intervalo) * 1000);
    } catch (e) { erro.textContent = e.message; }
  };
  const tok = el("input", { class: "campo", type: "password", placeholder: "ghp_…" });
  const bTok = el("button", { class: "bt", onclick: async () => {
    erro.textContent = "";
    try { const r = await post("/api/github", { acao: "token", token: tok.value }); await lerConta(ctx); fechar(); aviso("Conectado ao GitHub como @" + r.login); janelaConta(ctx, { depois }); }
    catch (e) { erro.textContent = e.message; }
  } }, "Entrar com o token");
  area.append(el("label", {}, "Client ID do app “Bancada TeX” no GitHub", cid), bEntrar);
  cx.append(
    el("p", { style: "font-size:13.5px;color:#4A5260;line-height:1.55;margin:0" }, "A coedição guarda cada projeto compartilhado num repositório ", el("b", {}, "privado"), " no GitHub. Você e cada coautor precisam de uma conta gratuita."),
    el("ol", { class: "co-passos" },
      el("li", {}, "Sem conta? ", link(ctx, "https://github.com/signup", "Crie uma conta gratuita no GitHub"), "."),
      el("li", {}, "Ative a ", link(ctx, "https://github.com/settings/security", "verificação em duas etapas"), " (protege os artigos não publicados)."),
      el("li", {}, "Entre por um dos dois jeitos abaixo (passo a passo no LEIA-ME, seção “Coedição”).")),
    el("div", { class: "fig-rot" }, "JEITO 1 · ENTRAR COM O GITHUB (RECOMENDADO)"), area,
    el("details", { class: "co-det" }, el("summary", {}, "Jeito 2 · colar um token de acesso"),
      el("p", { class: "dica" }, "Crie um token clássico com o acesso “repo” marcado: ", link(ctx, "https://github.com/settings/tokens/new?scopes=repo,read:user,user:email&description=Bancada%20TeX", "abrir a página de criar token"), ". Em “Expiration”, escolha a validade (quando vencer, crie outro e cole aqui)."),
      el("div", { style: "display:flex;gap:8px" }, tok, bTok)),
    erro, el("div", { class: "botoes" }, el("button", { class: "bt", onclick: fechar }, "Cancelar")));
}

// ------------------------------------------------------------------ compartilhar
export async function abrirCompartilhar(ctx) {
  const { el, post, aviso } = ctx;
  const P = ctx.P();
  if (!P) return;
  await lerConta(ctx);
  if (!CO.conta.ligado) return janelaConta(ctx, { depois: () => abrirCompartilhar(ctx) });
  if (P.cfg.coedicao) return janelaPessoas(ctx);
  const { cx, fechar } = caixa(ctx, "Compartilhar “" + P.nome + "”", 600);
  const nome = el("input", { class: "campo", value: P.nome.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "") });
  const erro = el("div", { class: "erro-msg" });
  const bt = el("button", { class: "bt-prim" }, "Criar repositório privado e enviar");
  bt.onclick = async () => {
    bt.disabled = true; bt.textContent = "Enviando o projeto ao GitHub…"; erro.textContent = "";
    try {
      await ctx.salvarTudo();
      const r = await post(P.base + "/coedicao", { acao: "compartilhar", nome: nome.value });
      await ctx.recarregarConfig();
      fechar(); aviso("Projeto compartilhado em " + r.repo + " (privado).", 6000);
      ctx.atualizarIndicador();
      janelaPessoas(ctx);
    } catch (e) { erro.textContent = e.message; bt.disabled = false; bt.textContent = "Criar repositório privado e enviar"; }
  };
  cx.append(
    el("div", { class: "co-privado" }, "🔒 O repositório é sempre ", el("b", {}, "privado"), ": só você e as pessoas que você convidar conseguem ver."),
    el("p", { style: "font-size:13.5px;color:#4A5260;line-height:1.55;margin:0" }, "O projeto vai para o seu GitHub (@" + CO.conta.login + "). Depois você convida os coautores pelo nome de usuário do GitHub deles. Cada um edita no próprio aparelho, e a Bancada TeX junta as mudanças sozinha: ao abrir o projeto, alguns segundos depois de salvar, a cada 2 minutos e ao fechar."),
    el("label", {}, "Nome do repositório no GitHub", nome), erro,
    el("div", { class: "botoes" }, el("button", { class: "bt", onclick: fechar }, "Cancelar"), bt));
}

export async function janelaPessoas(ctx) {
  const { el, post, aviso } = ctx;
  const P = ctx.P();
  const { cx, fechar } = caixa(ctx, "Pessoas com acesso", 600);
  const corpo = el("div", { style: "display:flex;flex-direction:column;gap:10px" }, el("p", { class: "dica" }, "Carregando…"));
  cx.append(corpo, el("div", { class: "botoes" }, el("button", { class: "bt", onclick: fechar }, "Fechar")));
  const desenha = r => {
    corpo.innerHTML = "";
    corpo.append(el("div", { class: "co-privado" }, r.privado ? "🔒 Repositório privado " : "⚠ Repositório NÃO está privado ", link(ctx, r.url, r.repo)));
    for (const p of r.pessoas) corpo.append(el("div", { class: "co-pessoa" },
      el("span", { class: "co-avatar", style: `background:${corAutor(p.login)}` }, iniciais(p.login)),
      el("div", { style: "flex:1" }, el("b", {}, "@" + p.login), el("span", { class: "dica", style: "margin:0 0 0 8px" }, [p.dono ? "dono" : "coautor", p.voce ? "você" : ""].filter(Boolean).join(" · "))),
      r.admin && !p.dono ? el("button", { class: "bt", onclick: async () => { const v = await ctx.modal({ titulo: "Remover @" + p.login + "?", texto: "A pessoa perde o acesso ao repositório. A cópia que já está no aparelho dela continua lá.", ok: "Remover" }); if (v) try { desenha(await post(P.base + "/coedicao", { acao: "remover", usuario: p.login })); } catch (e) { aviso(e.message); } } }, "Remover") : null));
    for (const c of r.convites) corpo.append(el("div", { class: "co-pessoa" },
      el("span", { class: "co-avatar", style: "background:#9AA1AB" }, "?"),
      el("div", { style: "flex:1" }, el("b", {}, "@" + c.login), el("span", { class: "dica", style: "margin:0 0 0 8px" }, "convite enviado, ainda não aceito")),
      el("button", { class: "bt", onclick: async () => { try { desenha(await post(P.base + "/coedicao", { acao: "remover", convite: c.id })); } catch (e) { aviso(e.message); } } }, "Cancelar convite")));
    if (r.admin) {
      const u = el("input", { class: "campo", placeholder: "nome de usuário no GitHub (ex.: maria-silva)" });
      const erro = el("div", { class: "erro-msg" });
      const convidar = async () => {
        erro.textContent = "";
        try { desenha(await post(P.base + "/coedicao", { acao: "convidar", usuario: u.value })); aviso("Convite enviado. A pessoa recebe um e-mail do GitHub."); }
        catch (e) { erro.textContent = e.message; }
      };
      u.onkeydown = e => { if (e.key === "Enter") convidar(); };
      corpo.append(el("div", { class: "fig-rot", style: "margin-top:6px" }, "CONVIDAR COAUTOR"), el("div", { style: "display:flex;gap:8px" }, u, el("button", { class: "bt-prim", onclick: convidar }, "Convidar")), erro,
        el("p", { class: "dica", style: "margin:0" }, "Depois de convidar, a pessoa abre a Bancada TeX dela e toca em Início → “Abrir projeto compartilhado”. Lá aparece o convite: é só tocar em “Aceitar e baixar”. Ela precisa de uma conta gratuita no GitHub (o nome de usuário aparece no perfil dela, em github.com)."));
    } else corpo.append(el("p", { class: "dica", style: "margin:0" }, "Só o dono (@" + r.dono + ") pode convidar ou remover pessoas."));
    corpo.append(el("details", { class: "co-det" }, el("summary", {}, "Mais opções"),
      el("button", { class: "bt", style: "margin-top:8px", onclick: async () => {
        const v = await ctx.modal({ titulo: "Desligar a coedição neste aparelho?", texto: "O projeto continua aqui e no GitHub, mas este aparelho para de enviar e receber mudanças. Para apagar o repositório, use o site do GitHub (Settings → Delete this repository).", ok: "Desligar" });
        if (!v) return;
        await post(P.base + "/coedicao", { acao: "desligar" }); await ctx.recarregarConfig(); ctx.atualizarIndicador(); fechar(); aviso("Coedição desligada neste aparelho.");
      } }, "Desligar a coedição neste aparelho")));
  };
  try { desenha(await post(P.base + "/coedicao", { acao: "pessoas" })); }
  catch (e) { corpo.innerHTML = ""; corpo.append(el("div", { class: "alerta" }, e.message)); }
}

// ------------------------------------------------------------------ conflitos
export function blocosConflito(txt) {
  const linhas = txt.split("\n"), blocos = [];
  for (let i = 0; i < linhas.length; i++) {
    if (!linhas[i].startsWith("<<<<<<< ")) continue;
    let m = -1, f = -1;
    for (let k = i + 1; k < linhas.length; k++) {
      if (m < 0 && linhas[k] === "=======") m = k;
      else if (m >= 0 && linhas[k].startsWith(">>>>>>> ")) { f = k; break; }
    }
    if (m < 0 || f < 0) continue;
    blocos.push({ ini: i, fim: f, nomeA: linhas[i].slice(8), nomeB: linhas[f].slice(8), a: linhas.slice(i + 1, m), b: linhas.slice(m + 1, f) });
    i = f;
  }
  return blocos;
}
export async function resolverConflitos(ctx, arquivo) {
  const { el, aviso } = ctx;
  const txt = await ctx.textoDe(arquivo);
  const blocos = blocosConflito(txt);
  if (!blocos.length) { aviso("Não há mais trechos em conflito em " + arquivo + "."); return; }
  const escolha = blocos.map(() => null);
  const { cx, fechar } = caixa(ctx, "Resolver conflito em " + arquivo.split("/").pop(), 1000);
  cx.append(el("p", { class: "dica", style: "margin:0" }, "Você e outra pessoa mudaram o mesmo trecho antes de sincronizar. Escolha, em cada trecho, qual versão fica (ou fique com as duas e ajuste depois no editor). Até resolver, este arquivo não é enviado."));
  const lista = el("div", { style: "display:flex;flex-direction:column;gap:14px" });
  const aplicar = el("button", { class: "bt-prim", disabled: true }, "Aplicar escolhas");
  const conta = el("span", { class: "dica", style: "margin:0;flex:1" });
  const atual = () => { const n = escolha.filter(Boolean).length; conta.textContent = `${n} de ${blocos.length} trecho(s) resolvido(s)`; aplicar.disabled = n < blocos.length; };
  blocos.forEach((b, i) => {
    const lado = (qual, nome, linhas) => {
      const d = el("button", { class: "co-lado", onclick: () => { escolha[i] = qual; marcar(); atual(); } },
        el("div", { class: "co-lado-cab", style: `border-color:${corAutor(nome)}` }, el("span", { class: "co-ponto", style: `background:${corAutor(nome)}` }), nome),
        el("pre", {}, linhas.join("\n") || "(vazio)"));
      d.dataset.q = qual; return d;
    };
    const A = lado("a", b.nomeA, b.a), B = lado("b", b.nomeB, b.b);
    const ambas = el("button", { class: "fig-bt", onclick: () => { escolha[i] = "ab"; marcar(); atual(); } }, "Ficar com as duas (a sua primeiro)");
    const marcar = () => { A.classList.toggle("on", escolha[i] === "a"); B.classList.toggle("on", escolha[i] === "b"); ambas.classList.toggle("on", escolha[i] === "ab"); };
    lista.append(el("div", { class: "co-conflito" }, el("div", { class: "fig-rot" }, `TRECHO ${i + 1} · LINHA ${b.ini + 1}`), el("div", { class: "co-lados" }, A, B), ambas));
  });
  aplicar.onclick = async () => {
    const linhas = txt.split("\n");
    for (let i = blocos.length - 1; i >= 0; i--) {
      const b = blocos[i], e = escolha[i];
      linhas.splice(b.ini, b.fim - b.ini + 1, ...(e === "a" ? b.a : e === "b" ? b.b : [...b.a, ...b.b]));
    }
    await ctx.gravarTexto(arquivo, linhas.join("\n"));
    fechar(); aviso("Conflito resolvido. Enviando…");
    ctx.sincronizarAgora();
  };
  cx.append(lista, el("div", { class: "botoes", style: "align-items:center" }, conta,
    el("button", { class: "bt", onclick: () => { fechar(); ctx.abrirNaLinha(arquivo, blocos[0].ini + 1); } }, "Resolver à mão no editor"),
    el("button", { class: "bt", onclick: fechar }, "Depois"), aplicar));
  atual();
}

// ------------------------------------------------------------------ histórico da coedição
export async function desenharHistoricoCo(ctx, alvo) {
  const { el, post, aviso, tempoRel } = ctx;
  const P = ctx.P();
  alvo.append(el("p", { class: "dica" }, "Cada envio ao GitHub vira uma linha: quem mudou, quando e o quê."));
  const lista = el("div", {}, el("p", { class: "dica" }, "Carregando…"));
  alvo.append(lista);
  let r;
  try { r = await post(P.base + "/coedicao", { acao: "historico" }); }
  catch (e) { lista.innerHTML = ""; lista.append(el("div", { class: "alerta" }, e.message)); return; }
  lista.innerHTML = "";
  if (!r.commits.length) lista.append(el("p", { class: "dica" }, "Nada ainda."));
  for (const c of r.commits) {
    const titulo = c.titulo.replace(new RegExp("^" + c.autor.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s+"), "");
    lista.append(el("div", { class: "hist-item co-hist" },
      el("div", { class: "co-hist-cab" }, el("span", { class: "co-avatar pq", style: `background:${corAutor(c.autor)}` }, iniciais(c.autor)),
        el("div", { style: "min-width:0;flex:1" }, el("div", { class: "t" }, c.autor, el("span", { class: "s", style: "font-weight:400" }, " · " + tempoRel(c.quando))),
          el("div", { class: "s co-hist-o" }, titulo))),
      c.detalhes.length ? el("div", { class: "s co-hist-det" }, c.detalhes.slice(0, 4).join(" · ") + (c.detalhes.length > 4 ? " …" : "")) : null,
      el("div", { class: "bts" },
        el("button", { title: "Ver o que mudou nesta versão", onclick: () => verCommit(ctx, c) }, "Mudanças"),
        el("button", { title: "PDF com tudo o que mudou desde esta versão (latexdiff)", onclick: () => ctx.pdfDiferencasCo(c) }, "PDF das mudanças"),
        el("button", { onclick: async () => {
          const ok = await ctx.modal({ titulo: "Voltar os textos para esta versão?", texto: `Os arquivos de texto voltam a como estavam depois de “${c.titulo}” (${new Date(c.quando * 1000).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}). Antes, a situação atual é guardada no histórico deste aparelho. A volta é enviada aos coautores como uma nova mudança, então nada se perde.`, ok: "Restaurar" });
          if (ok) ctx.restaurarCo(c.sha);
        } }, "Restaurar"))));
  }
}
async function verCommit(ctx, c) {
  const { el, post, aviso } = ctx;
  const P = ctx.P();
  let r;
  try { r = await post(P.base + "/coedicao", { acao: "detalhe", sha: c.sha }); } catch (e) { return aviso(e.message); }
  const { cx, fechar } = caixa(ctx, c.titulo, 900);
  const cor = corAutor(c.autor);
  cx.append(el("div", { class: "conta" }, el("span", { class: "co-avatar", style: `background:${cor}` }, iniciais(c.autor)),
    el("div", {}, el("b", {}, c.autor), el("div", { style: "font-size:12.5px;color:#4A5260" }, new Date(c.quando * 1000).toLocaleString("pt-BR")))),
    el("p", { class: "dica", style: "margin:0" }, "Em destaque, as linhas que " + c.autor.split(" ")[0] + " escreveu; riscado, o que saiu."));
  for (const a of r.arquivos) {
    const pre = el("pre", { class: "diff" });
    for (const l of (a.diff || "(arquivo binário: figura ou PDF)").split("\n"))
      pre.append(el("span", { class: l.startsWith("+") ? "add co-add" : l.startsWith("-") ? "del" : l.startsWith("@@") ? "hd" : "", style: l.startsWith("+") ? `border-left:3px solid ${cor}` : null }, l + "\n"));
    cx.append(el("div", { style: "display:flex;align-items:center;gap:8px" }, el("b", { style: "font-family:var(--mono);font-size:13px;flex:1" }, a.arquivo + (a.estado !== "modified" ? " (" + ({ added: "novo", removed: "apagado" }[a.estado] || a.estado) + ")" : "")),
      el("span", { class: "dica", style: "margin:0" }, `+${a.mais} −${a.menos}`),
      a.estado !== "removed" && /\.(tex|bib|sty|cls|txt|md|csv|dat)$/i.test(a.arquivo) ? el("button", { class: "bt", onclick: () => { fechar(); ctx.restaurarCo(c.sha, a.arquivo); } }, "Restaurar só este arquivo") : null), pre);
  }
  cx.append(el("div", { class: "botoes" }, el("button", { class: "bt", onclick: fechar }, "Fechar")));
}

// ------------------------------------------------------------------ abrir projeto compartilhado (tela inicial)
export async function abrirCompartilhados(ctx) {
  const { el, post, aviso } = ctx;
  await lerConta(ctx);
  if (!CO.conta.ligado) return janelaConta(ctx, { depois: () => abrirCompartilhados(ctx) });
  const { cx, fechar } = caixa(ctx, "Abrir projeto compartilhado", 640);
  const corpo = el("div", { style: "display:flex;flex-direction:column;gap:10px" }, el("p", { class: "dica" }, "Procurando convites e projetos no GitHub…"));
  cx.append(corpo, el("div", { class: "botoes" }, el("button", { class: "bt", onclick: () => { fechar(); janelaConta(ctx); } }, "Conta: @" + CO.conta.login), el("button", { class: "bt", onclick: fechar }, "Fechar")));
  let r;
  try { r = await post("/api/github", { acao: "disponiveis" }); } catch (e) { corpo.innerHTML = ""; corpo.append(el("div", { class: "alerta" }, e.message)); return; }
  corpo.innerHTML = "";
  const baixar = async (repo, nomeSug, convite, bt) => {
    const v = await ctx.modal({ titulo: "Baixar para este aparelho", campos: [{ nome: "p", rotulo: "Pasta", valor: "Compartilhados", obrigatorio: true }, { nome: "n", rotulo: "Nome do projeto", valor: nomeSug, obrigatorio: true }], ok: "Baixar" });
    if (!v) return;
    bt.disabled = true; bt.textContent = "Baixando…";
    try { const x = await post("/api/github", { acao: "baixar", repo, convite, pasta: v.p, nome: v.n }); fechar(); aviso(`Projeto baixado (${x.arquivos} arquivos).`); location.hash = "#/p/" + encodeURIComponent(x.pasta) + "/" + encodeURIComponent(x.nome); }
    catch (e) { aviso(e.message, 7000); bt.disabled = false; bt.textContent = convite ? "Aceitar e baixar" : "Baixar"; }
  };
  if (r.convites.length) {
    corpo.append(el("div", { class: "fig-rot" }, "CONVITES PARA VOCÊ"));
    for (const c of r.convites) {
      const bt = el("button", { class: "bt-prim" }, "Aceitar e baixar");
      bt.onclick = () => baixar(c.repo, (c.descricao.split(":").slice(1).join(":").trim() || c.repo.split("/")[1]), c.id, bt);
      corpo.append(el("div", { class: "co-pessoa" }, el("span", { class: "co-avatar", style: `background:${corAutor(c.de)}` }, iniciais(c.de)),
        el("div", { style: "flex:1;min-width:0" }, el("b", {}, c.descricao.replace(/^Bancada TeX:\s*/, "") || c.repo), el("div", { class: "dica", style: "margin:0" }, "@" + c.de + " convidou você · " + c.repo)), bt));
    }
  }
  const fora = r.repos.filter(x => !x.local), aqui = r.repos.filter(x => x.local);
  if (fora.length) {
    corpo.append(el("div", { class: "fig-rot" }, "NO GITHUB, AINDA NÃO NESTE APARELHO"));
    for (const x of fora) {
      const bt = el("button", { class: "bt" }, "Baixar");
      bt.onclick = () => baixar(x.repo, x.nome, null, bt);
      corpo.append(el("div", { class: "co-pessoa" }, el("span", { class: "co-avatar", style: `background:${corAutor(x.dono)}` }, iniciais(x.dono)),
        el("div", { style: "flex:1;min-width:0" }, el("b", {}, x.nome), el("div", { class: "dica", style: "margin:0" }, x.repo + (x.atualizado ? " · " + ctx.tempoRel(x.atualizado) : ""))), bt));
    }
  }
  if (aqui.length) {
    corpo.append(el("div", { class: "fig-rot" }, "JÁ ESTÃO NESTE APARELHO"));
    for (const x of aqui) corpo.append(el("a", { class: "co-pessoa", href: "#/p/" + x.local.split("/").map(encodeURIComponent).join("/"), onclick: fechar, style: "text-decoration:none;color:inherit" },
      el("span", { class: "co-avatar", style: `background:${corAutor(x.dono)}` }, iniciais(x.dono)), el("div", { style: "flex:1" }, el("b", {}, x.nome), el("div", { class: "dica", style: "margin:0" }, "em " + x.local)), "Abrir →"));
  }
  if (!r.convites.length && !r.repos.length) corpo.append(el("p", { class: "dica" }, "Nenhum convite nem projeto compartilhado ainda. Peça para o dono do projeto convidar o seu usuário do GitHub (@" + CO.conta.login + "). O convite aparece aqui."));
}
