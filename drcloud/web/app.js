'use strict';
const $ = i => document.getElementById(i);
const E = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const S = { est: {}, tela: 'arquivos', pasta: '', lixeira: false, busca: '', arq: null, itens: [], envios: [], fins: {}, sel: new Set(), abertas: new Set() };
let conta = 0;

async function api(acao, dados) {
  let r;
  try {
    r = await fetch('api/' + acao, { method: 'POST', body: JSON.stringify(dados || {}) });
  } catch (e) {
    throw new Error('O Dr Cloud foi fechado neste aparelho. Abra de novo.');
  }
  const j = await r.json();
  if (!r.ok) throw new Error(j.erro || 'Não deu certo.');
  return j;
}

let some;
function recado(t) {
  $('recado').textContent = t;
  $('recado').className = 'sim';
  clearTimeout(some);
  some = setTimeout(() => { $('recado').className = ''; }, 4500);
}

const tamanho = n => {
  const u = ['bytes', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  while (n >= 1000 && i < 4) { n /= 1024; i++; }
  return (i ? n.toFixed(n < 10 ? 1 : 0).replace('.', ',') : n) + ' ' + u[i];
};
const dia = t => new Date(t).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short', year: 'numeric' });
const hora = t => dia(t) + ', ' + new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
const faz = t => {
  if (!t) return 'ainda não usou';
  const m = Math.round((Date.now() - t) / 60000);
  return m < 3 ? 'usando agora' : m < 60 ? 'usou há ' + m + ' min' : m < 1440 ? 'usou há ' + Math.round(m / 60) + ' h' : 'usou em ' + dia(t);
};
const b = (a, t, c, extra) => `<button data-a="${a}" class="${c || ''}" ${extra || ''}>${t}</button>`;

// ---------- perguntas por cima da tela ----------

let fecharDialogo = null;
/**
 * Mostra uma pergunta. campos: [{n, r (rótulo), t (tipo), v, dica}]. "faz" recebe os valores;
 * se der erro, a frase aparece ali mesmo e nada do que foi digitado se perde. Devolve o resultado de "faz" ou null.
 */
function pergunta(o) {
  return new Promise(pronto => {
    const campo = c => c.t === 'marca'
      ? `<label class="marca"><input type="checkbox" name="${c.n}"${c.v ? ' checked' : ''}><span>${c.r}</span></label>`
      : `<label>${c.r}${c.t === 'longo' ? `<textarea name="${c.n}" autocapitalize="characters" autocomplete="off" spellcheck="false"></textarea>`
        : c.t === 'lista' ? `<select name="${c.n}">${c.op.map(x => `<option value="${E(x[0])}"${x[0] === c.v ? ' selected' : ''}>${E(x[1])}</option>`).join('')}</select>`
        : `<input type="${c.t || 'text'}" name="${c.n}" value="${E(c.v || '')}" autocomplete="${c.t === 'password' ? 'new-password' : 'off'}" autocapitalize="off" spellcheck="false">`}${c.dica ? `<small>${c.dica}</small>` : ''}</label>`;
    $('fundo').innerHTML = `<form class="dialogo" role="dialog" aria-modal="true" aria-label="${E(o.titulo)}"><h1>${o.titulo}</h1>${o.html || ''}${(o.campos || []).map(campo).join('')}<p class="erro" hidden></p>
      <div class="botoes">${o.semCancelar ? '' : `<button type="button" data-d="nao">${o.nao || 'Cancelar'}</button>`}${o.sim === null ? '' : `<button class="${o.risco ? 'risco' : 'pri'}">${o.sim || 'Continuar'}</button>`}</div></form>`;
    $('fundo').hidden = false;
    const f = $('fundo').firstChild, erro = f.querySelector('.erro');
    const acaba = v => { $('fundo').hidden = true; $('fundo').innerHTML = ''; fecharDialogo = null; pronto(v); };
    fecharDialogo = o.semCancelar ? () => {} : () => acaba(null);
    const nao = f.querySelector('[data-d=nao]');
    if (nao) nao.onclick = () => acaba(null);
    f.onsubmit = async ev => {
      ev.preventDefault();
      const v = {};
      for (const c of o.campos || []) v[c.n] = c.t === 'marca' ? f.elements[c.n].checked : f.elements[c.n].value;
      const bs = [...f.querySelectorAll('button')], sim = bs[bs.length - 1], texto = sim.textContent;
      bs.forEach(x => { x.disabled = true; });
      sim.textContent = o.fazendo || 'Aguarde…';
      erro.hidden = true;
      try {
        acaba(o.faz ? await o.faz(v) : v);
      } catch (e) {
        bs.forEach(x => { x.disabled = false; });
        sim.textContent = texto;
        erro.textContent = e.message;
        erro.hidden = false;
        erro.scrollIntoView({ block: 'nearest' });
      }
    };
    const p = f.querySelector('input:not([type=checkbox]),textarea');
    if (p) p.focus();
    if (o.aberto) o.aberto(f, acaba);
  });
}

/** Faz algo que exige a senha mestra: só pergunta se ela não foi digitada nos últimos 5 minutos. */
async function comMestra(acao, dados, titulo) {
  if (S.est.mestraAberta) try {
    return await api(acao, dados);
  } catch (e) {
    if (!/Digite a senha mestra/.test(e.message)) throw e;
  }
  return pergunta({ titulo: titulo || 'Senha mestra', campos: [{ n: 'm', r: 'Senha mestra', t: 'password' }], fazendo: 'Conferindo…',
    faz: v => { if (!v.m) throw new Error('Digite a senha mestra.'); return api(acao, Object.assign({}, dados, { mestra: v.m })); } });
}

const desenhoQr = l => `<svg class="qr" viewBox="0 0 ${l.length} ${l.length}" shape-rendering="crispEdges" role="img" aria-label="QR code"><path fill="#000" d="${l.map((r, y) => [...r].map((c, x) => c === '1' ? `M${x} ${y}h1v1h-1z` : '').join('')).join('')}"/></svg>`;

/** Lê o código de outra tela: pela câmera no celular, digitando em qualquer aparelho. */
async function pedeCodigo(titulo, texto) {
  if (S.est.sistema === 'Android') {
    const como = await escolhe(titulo, texto, [['camera', 'Ler com a câmera', 'pri'], ['digita', 'Digitar o código']]);
    if (!como) return null;
    if (como === 'camera') {
      const r = await api('lerQr');
      return r.texto || null;
    }
  }
  return pergunta({ titulo, html: `<p>${texto}</p>`, campos: [{ n: 'c', r: 'Código de 16 letras e números' }], faz: async v => { if (v.c.replace(/[\s-]/g, '').length !== 16) throw new Error('O código tem 16 letras e números.'); return v.c; } });
}

function escolhe(titulo, texto, opcoes) {
  return pergunta({ titulo, sim: null, html: `<p>${texto || ''}</p>${opcoes.map(o => `<button type="button" class="escolha ${o[2] || ''}" data-v="${o[0]}">${o[1]}</button>`).join('')}`,
    aberto: (f, acaba) => f.querySelectorAll('[data-v]').forEach(x => { x.onclick = () => acaba(x.dataset.v); }) });
}

// ---------- telas ----------

const camposSenhas = [
  { n: 'mestra', r: 'Senha mestra', t: 'password', dica: 'Para gerenciar tudo. Pelo menos 10 letras ou números.' }, { n: 'mestra2', r: 'Repita a senha mestra', t: 'password' },
  { n: 'pareamento', r: 'Senha de pareamento', t: 'password', dica: 'Só para adicionar aparelhos. Pelo menos 6 letras ou números.' }, { n: 'pareamento2', r: 'Repita a senha de pareamento', t: 'password' }];
const confereSenhas = v => {
  if (v.mestra !== v.mestra2) throw new Error('As duas senhas mestras estão diferentes.');
  if (v.pareamento !== v.pareamento2) throw new Error('As duas senhas de pareamento estão diferentes.');
};

const mostraRecuperacao = c => pergunta({ titulo: 'Chave de recuperação', semCancelar: true, sim: 'Já anotei',
  html: `<p>Anote esta chave em <b>papel</b> e guarde em lugar seguro. Se você perder os aparelhos ou esquecer a senha mestra, só ela abre a nuvem de novo.</p><div class="codigo longo">${E(c)}</div><p><b>Ela só aparece agora.</b> Não tire foto nem mande por mensagem.</p>`,
  campos: [{ n: 'ok', r: 'Anotei e conferi letra por letra', t: 'marca' }], faz: async v => { if (!v.ok) throw new Error('Anote a chave e marque a caixinha.'); return true; } });

const T = {
  modo: () => `<div class="inicio"><div><img src="img/logo.jpg" alt="Dr Cloud"><h1>Para que serve este celular?</h1><p class="m">Dá para mudar depois só limpando os dados do app, então confira antes.</p>
    ${b('modo:usa', 'Usar a nuvem<small>Abrir, enviar e baixar os meus arquivos</small>', 'escolha')}${b('modo:guarda', 'Ser um servidor<small>Celular que fica ligado em casa e guarda os arquivos cifrados</small>', 'escolha')}</div></div>`,

  entrada: () => `<div class="inicio"><div><img src="img/logo.jpg" alt="Dr Cloud">${S.est.expulso ? `<div class="cartao alerta"><b>${E(S.est.expulso)}</b><br><small>O que o app guardava aqui foi apagado. Os arquivos que você salvou em Downloads continuam no aparelho.</small></div>` : ''}
    <h1>Sua nuvem</h1>
    ${b('entra', 'Entrar na minha nuvem<small>Já uso o Dr Cloud em outro aparelho</small>', 'escolha')}${b('cria', 'Criar uma nuvem nova<small>É a primeira vez que uso</small>', 'escolha')}${b('recupera', 'Recuperar o acesso<small>Perdi os aparelhos ou esqueci a senha mestra</small>', 'escolha')}${S.est.sistema === 'PC' ? b('recuperaDoHd', 'Começar de novo pelo HD<small>Os celulares servidores quebraram e tenho um backup cifrado</small>', 'escolha') : ''}
    <p class="m">Versão ${E(S.est.versao)}</p></div></div>`,

  arquivos: () => S.arq ? T.arquivo() : `<div class="dentro">${avisos()}${edicoes()}<div class="trilha">${trilha()}</div>
    ${S.lixeira ? '' : `<input class="busca" type="search" id="busca" placeholder="Buscar em toda a nuvem" aria-label="Buscar" value="${E(S.busca)}">`}
    <div class="botoes" style="margin-bottom:10px">${S.lixeira ? b('esvazia', 'Apagar tudo de vez', 'risco', S.itens.length ? '' : 'disabled')
      : daApp() ? '' : b('enviar', 'Enviar arquivos', 'pri') + (S.est.sistema === 'PC' ? b('enviarPasta', 'Enviar pasta') : '') + b('novaPasta', 'Nova pasta') + (S.pasta ? b('estaPasta', 'Opções da pasta') : b('lixeira', 'Lixeira') + b('abrirLink', 'Abrir link'))}</div>
    ${daApp() ? '<p class="m">Dados dos seus apps. Só o próprio app mexe neles, e eles ficam sempre nos dois celulares.</p>' : S.itens.eu && S.itens.eu.espelhado && !S.lixeira && !S.busca ? '<p class="m">Esta pasta fica nos dois celulares servidores.</p>' : ''}<div id="lista">${lista()}</div></div>`,

  arquivo: () => {
    const ed = (S.est.edicoes || []).find(x => x.id === S.arq.id), f = S.arq, v = S.versao ? '/' + S.versao : '', u = `ver/${f.id}${v}`, m = f.mime;
    const pode = f.abre && !(S.est.sistema === 'Android' && m === 'application/pdf');
    const visor = !pode ? '' : m.startsWith('video/') ? `<video id="tocador" src="${u}" controls playsinline preload="metadata"></video>` : m.startsWith('audio/') ? `<audio id="tocador" src="${u}" controls preload="metadata"></audio>`
      : m.startsWith('image/') ? `<img src="${u}" alt="${E(f.nome)}">` : m === 'application/pdf' ? `<iframe src="${u}" title="${E(f.nome)}"></iframe>` : m.startsWith('text/') && f.tam < 2e6 ? '<pre id="texto">Abrindo…</pre>' : '';
    const toca = /^(video|audio)\//.test(m);
    return `<div class="dentro"><div class="trilha" id="cima">${b('fechaArquivo', '‹ Voltar')}</div>${visor ? `<div class="visor" data-de="${u} ${f.arq}">${visor}</div>` : ''}<div id="baixo"><h1>${E(f.nome)}</h1>
      <p class="m">${tamanho(f.tam)} · ${hora(f.mudou)} · enviado por ${E(f.por)}<br>${f.em.length ? 'Guardado no ' + E(f.em.join(' e no ')) : 'Não está em nenhum servidor'}${f.aqui ? ' · também neste aparelho' : ''}</p>
      ${ed ? edicoes(ed.id) : ''}${f.abre ? '' : `<div class="cartao alerta">O celular que guarda este arquivo está desligado ou fora da rede.</div>`}
      ${S.versao ? `<div class="cartao">Você está vendo uma versão antiga. ${b('versao:', 'Ver a atual')}</div>` : f.app ? `<div class="botoes">${b('salva', 'Baixar', '', f.abre ? '' : 'disabled')}</div>` : `<div class="botoes">${f.abre && !toca && !m.startsWith('image/') ? b('edita', 'Editar', 'pri') : ''}${f.abre && !visor ? b('abreFora', 'Abrir só para ver') : ''}${b('salva', 'Baixar', '', f.abre ? '' : 'disabled')}${f.aqui ? b('solta', 'Tirar deste aparelho') : b('guarda', 'Deixar disponível sem internet', '', f.abre ? '' : 'disabled')}
      ${b('copiaLink', toca ? 'Copiar link deste ponto' : 'Copiar link')}${visor ? b('abreFora', 'Abrir em outro app') : ''}${b('renomeia', 'Mudar o nome')}${b('move', 'Mudar de pasta')}${b('joga', 'Mandar para a lixeira', 'risco')}</div>`}
      ${(f.velhas || []).length ? `<h2>Versões anteriores</h2>${f.velhas.slice().reverse().map(x => b('versao:' + x.arq, `<span class="texto">${hora(x.mudou)}<small>${tamanho(x.tam)}${x.por ? ' · ' + E(x.por) : ''}</small></span>`, 'item')).join('')}${S.versao ? '' : `<p class="m">Elas ocupam ${tamanho(f.velhas.reduce((s, x) => s + x.tam, 0))}.</p>${b('apagaVelhas', 'Apagar versões anteriores', 'risco')}`}` : ''}</div></div>`;
  },

  aparelhos: () => {
    const a = S.apa;
    if (!a) return '<div class="dentro"><p class="m">Abrindo…</p></div>';
    const vivos = a.aparelhos.filter(x => !x.saiu), srv = vivos.filter(x => x.servidor), apa = vivos.filter(x => !x.servidor), fora = a.aparelhos.filter(x => x.saiu);
    return `<div class="dentro">${avisos()}<h1>Aparelhos</h1><p class="m">Uma lista só para todos os servidores: o que você muda aqui vale em todos.</p>
      <div class="botoes" style="margin-bottom:18px">${b('convida', 'Adicionar aparelho', 'pri')}${b('servidorNovo', 'Adicionar servidor')}</div>
      <h2>Servidores</h2>${srv.map(x => `<div class="cartao"><div class="linha"><div class="cresce"><i class="luz ${x.ligado ? 'sim' : ''}"></i><b>${E(x.nome)}</b><br><small>${x.ligado ? 'Ligado' : 'Fora do alcance'}${x.estado ? ` · ${tamanho(x.estado.livre)} livres de ${tamanho(x.estado.total)}` : ''}</small></div>${b('mexe:' + x.id, 'Opções')}</div>${x.estado ? `<div class="barra"><i style="width:${Math.round(100 - 100 * x.estado.livre / x.estado.total)}%"></i></div>` : ''}</div>`).join('') || '<div class="cartao alerta">Sua nuvem ainda não tem servidor. Abra o Dr Cloud no celular velho, escolha <b>Ser um servidor</b> e toque em <b>Adicionar servidor</b> aqui.</div>'}
      ${srv.length > 1 ? `<div class="cartao linha"><div class="cresce"><b>${a.espelho.tudo ? 'Tudo fica em dois celulares' : 'Os espaços se somam'}</b><br><small>${a.espelho.tudo ? 'Se um quebrar, o outro tem tudo.' : 'Cada arquivo fica em um celular. Para guardar uma pasta nos dois, abra a pasta e toque em Opções da pasta.'}${a.espelho.faltam ? ` Falta copiar ${a.espelho.faltam} ${a.espelho.faltam === 1 ? 'arquivo' : 'arquivos'}: os dois precisam estar ligados.` : ''}</small></div>${b('espelhaTudo', 'Mudar')}</div>` : ''}
      <h2>Aparelhos que usam a nuvem</h2>${apa.map(x => `<div class="cartao linha"><div class="cresce"><b>${E(x.nome)}</b>${x.eu ? '<span class="selo">este</span>' : ''}<br><small>${E(x.sistema)} · ${x.eu ? 'usando agora' : faz(x.visto)} · desde ${dia(x.entrou)}</small></div>${b('mexe:' + x.id, 'Opções')}</div>`).join('')}
      <h2>Desligar sozinho</h2><div class="cartao linha"><div class="cresce">${a.parado === '0' ? 'Desativado.' : `Aparelho parado há ${E(a.parado)} dias perde o acesso.`}</div>${b('parado', 'Mudar')}</div>
      ${fora.length ? `<h2>Desligados</h2>${fora.map(x => `<div class="cartao"><b>${E(x.nome)}</b><br><small>Sem acesso desde ${hora(x.saiu)}${x.saiuPor === 'parado' ? ', por falta de uso' : ''}</small></div>`).join('')}` : ''}</div>`;
  },

  seguranca: () => {
    const r = S.reg, nome = id => { const x = S.apa && S.apa.aparelhos.find(y => y.id === id); return x ? E(x.nome) + (x.servidor ? ' (servidor)' : '') : 'Aparelho'; };
    const semanas = r ? Object.keys(r.semanas).sort().reverse() : [];
    return `<div class="dentro">${avisos()}<h1>Segurança</h1><h2>Registro da semana</h2><p class="m">Quem trocou dados com a nuvem. Não mostra quais arquivos.${r && r.servidores.length ? ' Contado por: ' + E(r.servidores.join(', ')) + '.' : ''}</p>
      ${!r ? '<p class="m">Lendo…</p>' : semanas.length ? semanas.slice(0, S.maisSemanas ? 26 : 2).map(s => `<div class="cartao"><b>Semana de ${dia(s + 'T12:00')}</b><div class="tabela"><table><tr><th>Aparelho</th><th>Dias de uso</th><th>Enviou</th><th>Recebeu</th></tr>${Object.keys(r.semanas[s]).map(q => { const x = r.semanas[s][q]; return `<tr><td>${nome(q)}</td><td>${Object.keys(x.dias).length}</td><td>${tamanho(x.enviou)}</td><td>${tamanho(x.recebeu)}</td></tr>`; }).join('')}</table></div></div>`).join('') + (semanas.length > 2 && !S.maisSemanas ? b('maisSemanas', 'Ver semanas anteriores') : '')
        : '<p>Nenhum servidor respondeu agora. Ligue um servidor para ver o registro.</p>'}
      <h2>Senhas</h2><div class="botoes">${b('trocaPareamento', 'Trocar a senha de pareamento')}${b('trocaSenhas', 'Trocar a senha mestra')}</div><p class="m" style="margin-top:12px">Trocar a senha mestra também cria outra chave de recuperação, e a antiga deixa de valer.</p></div>`;
  },

  backup: () => S.rest ? T.restaurar() : (() => {
    const h = S.hds;
    if (!h) return '<div class="dentro"><p class="m">Procurando os HDs…</p></div>';
    const com = h.discos.filter(x => x.id), ligados = com.filter(x => x.onde), longe = com.filter(x => !x.onde), novos = h.discos.filter(x => !x.id), ocupado = (S.est.tarefas || []).some(x => !x.acabou && /^(Backup|Conferindo|Restaurando|Comparando)/.test(x.nome));
    const situacao = x => (x.ultimo ? `Último backup: ${hora(x.ultimo)}. Tem ${x.quantos} ${x.quantos === 1 ? 'arquivo' : 'arquivos'}, ${tamanho(x.tam)}.${x.faltou ? ` <span class="erro">Faltaram ${x.faltou}.</span>` : ''}` : x.onde ? 'Este PC ainda não fez backup neste HD.' : '') + `<br>${x.modo === 'cifrado' ? 'Cifrado: só abre no Dr Cloud.' : 'Pastas comuns: abre em qualquer computador.'}`;
    return `<div class="dentro">${avisos()}<h1>Backup em HD</h1>
      <div class="cartao ${h.semCopia ? 'alerta' : ''}">${!h.arquivos ? 'A nuvem ainda não tem arquivos.' : h.semCopia ? `<b>${h.semCopia} de ${h.arquivos} ${h.arquivos === 1 ? 'arquivo não tem' : 'arquivos não têm'} cópia em nenhum HD.</b>` : '<b>Tudo o que está na nuvem tem cópia em um HD.</b>'}</div>
      ${ligados.map(x => `<div class="cartao"><b>${E(x.nome)}</b> <small>${E(x.disco)} · ${tamanho(x.livre)} livres</small><p class="m">${x.desta ? situacao(x) : 'Este backup é de outra nuvem.'}</p>${x.desta ? `<div class="botoes">${b('fazBackup:' + x.id, 'Fazer backup', 'pri', ocupado ? 'disabled' : '')}${b('restaurar:' + x.id, 'Restaurar do HD', '', ocupado ? 'disabled' : '')}${b('confereHd:' + x.id, 'Conferir o HD', '', ocupado ? 'disabled' : '')}</div>` : ''}</div>`).join('')}
      ${ligados.length ? '' : '<p>Ligue o HD externo na USB. Ele aparece aqui sozinho.</p>'}
      ${novos.length ? `<h2>Discos ligados sem backup</h2>${novos.map(x => `<div class="cartao linha"><div class="cresce"><b>${E(x.disco)}</b><br><small>${tamanho(x.livre)} livres de ${tamanho(x.total)}</small></div>${b('usaHd:' + h.discos.indexOf(x), 'Usar para backup', ligados.length ? '' : 'pri')}</div>`).join('')}` : ''}
      ${longe.length ? `<h2>Outros HDs</h2>${longe.map(x => `<div class="cartao linha"><div class="cresce"><b>${E(x.nome)}</b> <small>não está ligado</small><p class="m">${situacao(x)}</p></div>${b('esqueceHd:' + x.id, 'Tirar da lista')}</div>`).join('')}` : ''}
      <p class="m">O Dr Cloud não apaga nada do HD: o que sai da nuvem continua nele, e o que muda vai para "Versões anteriores".</p></div>`;
  })(),

  restaurar: () => {
    const r = S.rest, g = {}, q = r.mostra, l = r.itens.filter(x => x.estado === q), n = e => r.itens.filter(x => x.estado === e).length;
    for (const x of l) { const i = x.c.lastIndexOf('/'); (g[x.c.slice(0, i + 1)] = g[x.c.slice(0, i + 1)] || []).push(x); }
    const pastas = Object.keys(g).sort(), esc = r.itens.filter(x => S.sel.has(x.k)), caixa = (a, t, sim, meio, c) => b(a, `<span class="caixa">${sim ? '✓' : meio ? '–' : ''}</span><span class="texto">${t}</span>`, 'item ' + (c || ''), `role="checkbox" aria-checked="${sim ? 'true' : meio ? 'mixed' : 'false'}"`);
    return `<div class="dentro"><div class="trilha">${b('fechaRestaurar', '‹ Voltar')}</div><h1>Restaurar de ${E(r.nome)}</h1>
      <p>${n('igual')} ${n('igual') === 1 ? 'arquivo está igual' : 'arquivos estão iguais'} na nuvem e no HD. Escolha o que deve voltar:</p>
      <div class="botoes">${[['falta', 'Faltam na nuvem'], ['diferente', 'Diferentes'], ['antiga', 'Versões antigas']].map(x => b('mostra:' + x[0], `${x[1]} (${n(x[0])})`, q === x[0] ? 'escolhido' : '', `aria-pressed="${q === x[0]}"`)).join('')}</div>
      <p class="m">${{ falta: 'Estão no HD e não estão na nuvem, ou nenhum celular ligado à nuvem tem mais.', diferente: 'Existem nos dois, com conteúdo diferente. Nada é perdido: a mais nova fica valendo e a outra entra em Versões anteriores.', antiga: 'Conteúdo antigo que o HD guardou. Volta como versão anterior do arquivo.' }[q]}</p>
      ${pastas.length ? pastas.map((p, i) => { const t = g[p], m = t.filter(x => S.sel.has(x.k)).length, ab = S.abertas.has(q + p); return `<div class="grupo">${caixa('restPasta:' + i, `${E(p.slice(0, -1).replace(/\//g, ' › ') || 'Meus arquivos')}<small>${t.length} ${t.length === 1 ? 'arquivo' : 'arquivos'}, ${tamanho(t.reduce((s, x) => s + x.tam, 0))}</small>`, m === t.length, m, 'forte')}${b('restAbre:' + i, ab ? 'Esconder' : 'Ver', '', `aria-expanded="${ab}"`)}</div>${ab ? t.slice(0, 300).map(x => caixa('restMarca:' + x.k, `${E(x.c.slice(p.length))}<small>${tamanho(x.tam)} · ${hora(x.mudou)}</small>`, S.sel.has(x.k), false, 'dentroDe')).join('') + (t.length > 300 ? `<p class="m">e mais ${t.length - 300}: marque a pasta para incluir todos.</p>` : '') : ''}`; }).join('') : '<div class="vazio"><p>Nenhum.</p></div>'}
      <div class="botoes rodape">${b('restaura', esc.length ? `Restaurar ${esc.length} ${esc.length === 1 ? 'arquivo' : 'arquivos'} (${tamanho(esc.reduce((s, x) => s + x.tam, 0))})` : 'Escolha o que restaurar', 'pri', esc.length ? '' : 'disabled')}</div></div>`;
  },

  ajustes: () => {
    const e = S.est, a = S.atu || {};
    return `<div class="dentro"><h1>Ajustes</h1><div class="cartao"><b>Dr Cloud ${E(e.versao)}</b><p class="m">${a.situacao === 'nova' ? `Tem versão nova: ${E(a.nova)}.<br>${E(a.notas).replace(/\n/g, '<br>')}` : a.situacao === 'baixando' ? `Baixando a versão nova: ${a.porcento}%` : a.situacao === 'instalando' ? 'Instalando…' : a.situacao === 'atual' ? 'Você já tem a versão mais nova.' : a.situacao === 'erro' ? 'Não consegui procurar versão nova agora.' : 'O app procura versão nova quando abre.'}</p>
      <div class="botoes">${a.situacao === 'nova' ? b('atualiza', 'Atualizar agora', 'pri') : b('procuraAtualizacao', 'Procurar atualização', '', /procurando|baixando|instalando/.test(a.situacao) ? 'disabled' : '')}</div></div>
      ${permissoes()}
      ${e.apps ? `<div class="cartao"><b>Apps ligados à nuvem</b>${e.apps.length ? e.apps.map(x => `<div class="linha" style="margin-top:10px"><div class="cresce">${E(x.app)}<br><small>desde ${dia(x.desde)}${x.visto ? ' · ' + faz(x.visto) : ''}</small></div>${b('desligaApp:' + x.id, 'Desligar')}</div>`).join('') : `<p class="m">Para usar, abra um dos seus apps neste aparelho (Glaux, Paperleaf, MathTi, Docente Federal, Residência FM ou Bancada TeX) e escolha Dr Cloud na sincronização dele.</p>`}${S.inicio && S.inicio.sim !== undefined ? `<div class="linha" style="margin-top:14px"><div class="cresce">${S.inicio.sim ? 'O Dr Cloud abre junto com o Windows.' : 'O Dr Cloud só funciona depois que você o abre.'}</div>${b('inicio', S.inicio.sim ? 'Não abrir sozinho' : 'Abrir junto com o Windows')}</div>` : ''}</div>` : ''}
      ${S.noArquivos ? `<div class="cartao"><b>No app Arquivos do Android</b><div class="linha"><div class="cresce"><p class="m">${S.noArquivos.sim ? 'A sua nuvem aparece como "Dr Cloud" no app Arquivos e no "Abrir" e "Salvar em" dos outros apps. Cada app só recebe o que você escolher. Apagar por lá manda para a lixeira.' : 'Desligado: a nuvem só abre por este app, pelo Glaux e pelo Paperleaf.'}</p></div>${b('noArquivos', S.noArquivos.sim ? 'Desligar' : 'Ligar')}</div></div>` : ''}
      ${S.vizinhos ? `<div class="cartao"><b>Apps do navegador e do Termux</b><div class="linha"><div class="cresce"><p class="m">${S.vizinhos.sim ? 'Ligado: o Docente Federal, a Residência FM e a Bancada TeX acham a nuvem neste aparelho. Um aviso fixo mostra que o Dr Cloud está acordado para eles.' : 'Ligue só se você usa o Docente Federal, a Residência FM (pelo Chrome) ou a Bancada TeX (pelo Termux) neste aparelho. O Glaux, o Paperleaf e o MathTi não precisam disto.'}</p></div>${b('vizinhos', S.vizinhos.sim ? 'Desligar' : 'Ligar')}</div></div>` : ''}
      <div class="cartao"><b>Fora de casa</b><p class="m">Ligue a Rede Mesh da NordVPN (ou o Tailscale) neste aparelho e nos servidores, com a mesma conta. Depois, abra o Dr Cloud uma vez em casa, com tudo ligado: ele guarda o endereço sozinho. Já está fora? Em Aparelhos, toque em Opções no servidor e em Digitar o endereço. Se nada responder no 5G, troque o protocolo do APN de IPv4/IPv6 para IPv4 no Android.</p></div>
      ${e.naNuvem ? `<div class="cartao"><b>Sair da nuvem</b><p class="m">Desliga este aparelho e apaga o que o app guarda nele. Os arquivos da nuvem continuam nos servidores.</p>${b('sair', 'Sair neste aparelho', 'risco')}</div>` : ''}</div>`;
  },

  servidor: () => {
    const s = S.est.servidor;
    if (!s) return `<div class="inicio"><div><img src="img/logo.jpg" alt="Dr Cloud"><h1>Preparar este servidor</h1><p>Para guardar os arquivos e continuar ligado com a tela apagada, o app precisa de três permissões.</p>${permissoes(true)}<div class="botoes">${b('ligaServidor', 'Ligar o servidor', 'pri')}</div></div></div>`;
    const apa = (s.aparelhos || []).filter(x => !x.saiu && !x.servidor), outros = (s.aparelhos || []).filter(x => !x.saiu && x.servidor && !x.eu);
    return `<div class="meio"><div class="dentro"><div class="linha" style="margin-bottom:16px"><img src="img/icone.jpg" width="56" height="56" alt="" style="border-radius:14px;margin-right:14px"><div class="cresce"><h1 style="margin:0">${E(s.nome)}</h1><span class="m"><i class="luz ${s.naNuvem ? 'sim' : ''}"></i>${s.naNuvem ? 'Servidor ligado' : s.desligado ? 'Desligado da nuvem' : 'À espera de uma nuvem'}</span></div></div>
      ${S.janela ? `<div class="cartao alerta">${desenhoQr(S.janela.qr)}<div class="codigo">${E(S.janela.codigo)}</div><p>${s.naNuvem ? 'No aparelho novo, escolha <b>Recuperar o acesso</b> e leia este código.' : 'No aparelho que usa a nuvem, abra <b>Aparelhos</b>, toque em <b>Adicionar servidor</b> e leia este código.'}</p><p class="m">Vale até ${new Date(S.janela.vence).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}.</p>${b('fechaJanela', 'Esconder o código')}</div>`
        : s.desligado ? '<div class="cartao alerta">Este celular foi desligado da nuvem. Para usá-lo de novo, limpe os dados do app nas configurações do Android.</div>'
        : s.naNuvem ? '' : `<div class="cartao"><b>Ligar à sua nuvem</b><p class="m">Mostre o código e leia com o celular, o tablet ou o PC que já usa a nuvem.</p>${b('janela', 'Mostrar código', 'pri')}</div>`}
      <div class="cartao"><b>Espaço</b><div class="barra"><i style="width:${Math.round(100 - 100 * s.livre / s.total)}%"></i></div><small>${tamanho(s.livre)} livres de ${tamanho(s.total)} · ${s.arquivos} ${s.arquivos === 1 ? 'arquivo' : 'arquivos'} da nuvem, ${tamanho(s.usado)}</small></div>
      ${permissoes()}
      ${s.naNuvem ? `<h2>Quem usa esta nuvem</h2>${apa.map(x => `<div class="cartao"><b>${E(x.nome)}</b><br><small>${E(x.sistema)} · ${faz(x.visto)}</small></div>`).join('')}<p class="m">${outros.length ? 'Outros servidores: ' + E(outros.map(x => x.nome).join(', ')) + '. ' : ''}Para adicionar ou desligar um aparelho, use o Dr Cloud no seu celular, tablet ou PC.</p>
      <div class="cartao"><b>Perdeu todos os aparelhos?</b><p class="m">Com a chave de recuperação, um aparelho novo volta para a nuvem.</p>${b('janela', 'Mostrar código de recuperação')}</div>` : ''}
      <p class="m">Os arquivos ficam cifrados: ninguém consegue abri-los neste celular. Endereços: ${E((s.enderecos || []).join(', ')) || 'sem rede'} · versão ${E(S.est.versao)}</p>
      ${(S.atu || {}).situacao === 'nova' ? `<div class="cartao alerta"><b>Tem versão nova: ${E(S.atu.nova)}</b><br>${b('atualiza', 'Atualizar agora', 'pri')}</div>` : b('procuraAtualizacao', 'Procurar atualização')}</div></div>`;
  }
};

function permissoes(todas) {
  const p = S.perm;
  if (!p) return '';
  const l = [['avisos', 'Mostrar avisos', 'Para o alerta de aparelho novo aparecer'], ['bateria', 'Funcionar com a tela apagada', S.est.modo === 'guarda' ? 'Sem isso, o Android desliga o servidor' : 'Ajuda o alerta a chegar mais rápido'], ['arquivos', 'Guardar na memória do celular', 'Os arquivos continuam lá mesmo se o app for desinstalado']]
    .filter(x => p[x[0]] !== undefined && (todas || !p[x[0]]));
  return l.map(x => `<div class="cartao linha"><div class="cresce"><b>${x[1]}</b><br><small>${x[2]}</small></div>${p[x[0]] ? '<span class="selo">Pronto</span>' : b('permite:' + x[0], 'Permitir', 'pri')}</div>`).join('');
}

function avisos() {
  const e = S.est;
  // o cartão fica na tela durante cada nova tentativa: se sumisse e voltasse, a lista pularia debaixo do dedo
  if (e.ligados || !e.servidores) S.sozinho = false; else if (!e.sincronizando) S.sozinho = true;
  return (e.alertas || []).map(a => `<div class="cartao alerta" role="alert"><b>${E(a.titulo)}</b><p>${E(a.texto)}<br><small>${hora(a.t)}</small></p><div class="botoes">${a.tipo === 'aparelho' ? b('leu:' + a.id, 'Fui eu') + b('naoFuiEu:' + a.alvo, 'Não fui eu, desligar', 'risco') : b('leu:' + a.id, 'Entendi')}</div></div>`).join('')
    + (S.sozinho ? `<div class="cartao">Nenhum servidor ao alcance agora. Você ainda pode abrir o que está guardado neste aparelho. ${b('tentaDeNovo', 'Tentar de novo')}</div>` : '');
}

const daApp = () => !S.lixeira && !S.busca && S.itens.eu && S.itens.eu.app;

/** O que está aberto em outros programas. */
function edicoes(so) {
  return (S.est.edicoes || []).filter(x => !so || x.id === so).map(x => `<div class="cartao"><b>${E(x.nome)}</b> <span class="selo">em edição</span><br><small class="${x.erro ? 'erro' : ''}">${x.erro ? 'A última mudança ainda não subiu: ' + E(x.erro) : x.falta ? 'Enviando a versão nova…' : x.salvo ? 'Salvo na nuvem às ' + new Date(x.salvo).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : 'Aberto em outro programa. Cada vez que você salvar, a versão nova sobe.'}${x.outro ? `<br>Alguém mudou este arquivo em outro aparelho. A sua versão ficou como "${E(x.outro)}".` : ''}</small><div class="botoes" style="margin-top:10px">${b('termina:' + x.k, 'Terminei', 'pri')}${b('abreEdicao:' + x.k, 'Abrir de novo')}</div></div>`).join('');
}

const trilha = () => S.lixeira ? b('vai:', '‹ Meus arquivos') + '<span>/</span><button>Lixeira</button>' : S.busca ? '<button>Resultado da busca</button>' : [{ id: '', nome: 'Meus arquivos' }].concat(S.caminho || []).map(p => b('vai:' + p.id, E(p.nome))).join('<span>/</span>');

function lista() {
  if (!S.itens.length) return `<div class="vazio"><p>${S.lixeira ? 'A lixeira está vazia.' : S.busca ? 'Nada com este nome.' : S.est.servidores ? 'Nada aqui ainda. Toque em <b>Enviar arquivos</b>.' : 'Primeiro, adicione um servidor.'}</p>${S.est.servidores || S.lixeira || S.busca ? '' : b('ir:aparelhos', 'Ir para Aparelhos', 'pri')}</div>`;
  return S.itens.map(f => {
    const ext = f.pasta ? '' : (f.nome.match(/\.([^.]{1,4})$/) || [0, '?'])[1].toUpperCase();
    return b((S.lixeira ? 'volta:' : f.pasta ? 'vai:' : 'ver:') + f.id, `<span class="tipo ${f.pasta ? 'pasta' : ''}">${f.pasta ? '▤' : E(ext)}</span><span class="texto">${E(f.nome)}<small>${S.lixeira ? 'Toque para recuperar' : f.pasta ? (f.app ? 'Dados dos seus apps' : f.espelha ? 'Pasta, nos dois celulares' : 'Pasta') : tamanho(f.tam) + ' · ' + dia(f.mudou) + (f.em.length ? ' · ' + E(f.em.join(' e ')) : '')}</small></span>${f.aqui ? '<span class="selo">aqui</span>' : ''}`, 'item' + (f.pasta || f.abre ? '' : ' longe'));
  }).join('');
}

const ABAS = [['arquivos', 'Arquivos'], ['aparelhos', 'Aparelhos'], ['backup', 'Backup'], ['seguranca', 'Segurança'], ['ajustes', 'Ajustes']];

/** Redesenha só se algo mudou, sem mexer no vídeo que está tocando nem no que está sendo digitado. */
function desenha(forca) {
  const e = S.est;
  let h;
  if (!e.modo) h = e.sistema ? T.modo() : '';
  else if (e.modo === 'guarda') h = e.servidor && !S.preparando ? `<div class="moldura">${T.servidor()}</div>` : T.servidor();
  else if (!e.naNuvem) h = T.entrada();
  else {
    const n = (e.alertas || []).length;
    h = `<div class="moldura"><div class="meio">${T[S.tela]()}</div><nav aria-label="Partes do app"><img src="img/logo.jpg" alt="Dr Cloud">${ABAS.filter(a => a[0] !== 'backup' || e.sistema === 'PC').map(a => b('ir:' + a[0], a[1] + (a[0] === 'aparelhos' && n ? `<span class="bolinha">${n}</span>` : ''), '', S.tela === a[0] ? 'aria-current="page"' : '')).join('')}<div class="estado m"><i class="luz ${e.ligados ? 'sim' : ''}"></i>${e.ligados} de ${e.servidores} ${e.servidores === 1 ? 'servidor' : 'servidores'}</div></nav></div>`;
  }
  const chave = [e.modo, e.naNuvem, S.tela, S.pasta, S.arq && S.arq.id, S.versao, S.lixeira, !!S.rest].join();
  if (h === S.html) return;
  const mesma = chave === S.chave, ativo = document.activeElement;
  S.html = h;
  S.chave = chave;
  const visor = mesma && document.querySelector('.visor');
  if (visor) { // arquivo aberto: atualiza o que está em volta sem recarregar o vídeo
    const novo = document.createElement('template');
    novo.innerHTML = h;
    const v = novo.content.querySelector('.visor');
    if (v && v.dataset.de === visor.dataset.de) {
      for (const q of ['#cima', '#baixo', 'nav']) document.querySelector(q).replaceWith(novo.content.querySelector(q));
      return;
    }
  }
  const antes = document.querySelector('.meio'), topo = mesma && antes ? antes.scrollTop : 0, digitando = ativo && ativo.id === 'busca' ? ativo.selectionStart : -1, foco = ativo && ativo.dataset ? ativo.dataset.a : '';
  $('app').innerHTML = h;
  const meio = document.querySelector('.meio');
  if (meio) meio.scrollTop = topo;
  if (digitando >= 0 && $('busca')) { $('busca').focus(); $('busca').setSelectionRange(digitando, digitando); }
  else if (mesma && foco) { const x = [...document.querySelectorAll('[data-a]')].find(y => y.dataset.a === foco); if (x) x.focus(); }
  if (S.arq && S.tela === 'arquivos') prepara();
}

function prepara() {
  const t = $('tocador'), x = $('texto');
  if (t) {
    t.onerror = () => recado('O vídeo ou áudio parou. Se não voltar, tente "Abrir em outro app".');
    if (S.ponto) { const p = S.ponto; S.ponto = 0; t.onloadedmetadata = () => { t.currentTime = p; }; }
  }
  if (x) fetch(`ver/${S.arq.id}${S.versao ? '/' + S.versao : ''}`).then(r => r.ok ? r.text() : r.json().then(j => j.erro)).then(s => { x.textContent = s; });
}

function desenhaTarefas() {
  const t = (S.est.tarefas || []).map(x => ({ nome: x.nome, feito: x.feito, total: x.total, acabou: x.acabou, erro: x.erro, fim: x.fim, nota: x.nota, a: x.acabou ? 'limpa:' + x.n : 'para:' + x.n }));
  const l = S.envios.map(x => ({ nome: 'Enviando ' + x.nome, feito: x.feito, total: x.total, acabou: x.acabou, erro: x.erro, fim: 'Enviado e conferido.', a: x.acabou ? 'limpaEnvio:' + x.n : 'paraEnvio:' + x.n, espera: x.espera })).concat(t);
  const h = l.slice(0, 4).map(x => `<div class="tarefa"><div class="linha"><div class="cresce"><b>${E(x.nome)}</b><br><small class="${x.erro ? 'erro' : ''}">${x.erro ? E(x.erro) : x.acabou ? E(x.fim) : x.espera ? 'Na fila' : x.nota ? E(x.nota) : x.total && x.feito >= x.total ? 'Conferindo a cópia…' : tamanho(x.feito) + ' de ' + tamanho(x.total)}</small></div>${b(x.a, x.acabou ? 'Ok' : 'Parar')}</div>${x.acabou ? '' : `<div class="barra"><i style="width:${x.total ? Math.min(100, 100 * x.feito / x.total) : 0}%"></i></div>`}</div>`).join('') + (l.length > 4 ? `<div class="tarefa"><small>e mais ${l.length - 4}</small></div>` : '');
  if (h !== S.htmlT) $('tarefas').innerHTML = S.htmlT = h;
}

// ---------- manter a tela em dia ----------

async function relista() {
  const n = ++conta, r = await api('lista', { pasta: S.pasta, lixeira: S.lixeira, busca: S.busca });
  if (n !== conta) return;
  S.itens = r.itens;
  S.itens.eu = S.pasta && !S.lixeira ? await api('ve', { id: S.pasta }).catch(() => null) : null;
  S.caminho = r.caminho;
  S.rev = r.revisao;
}

async function atualizaTela(forca) {
  S.est = await api('estado');
  if (S.est.sistema === 'Android') S.perm = await api('permissoes');
  if (S.est.modo) S.atu = await api('atualizacao');
  if (S.est.modo === 'usa' && S.est.naNuvem) {
    if (S.est.revisao !== S.rev || forca) await relista();
    // se a pessoa voltou enquanto a resposta vinha, o arquivo não reabre
    const a = S.arq; if (a) { let n = null; try { n = await api('ve', { id: a.id }); } catch (e) { } if (S.arq === a) S.arq = n; }
    if (S.tela === 'aparelhos' || S.tela === 'seguranca') S.apa = await api('aparelhos');
    if (S.tela === 'ajustes' && S.est.sistema === 'PC') S.inicio = await api('inicio');
    if (S.tela === 'ajustes' && S.est.sistema === 'Android') { S.noArquivos = await api('noArquivos'); S.vizinhos = await api('vizinhos'); }
    if (S.tela === 'backup' && !S.rest) S.hds = await api('hds');
    if (S.tela === 'seguranca' && (!S.reg || forca)) S.reg = await api('registro');
    for (const t of S.est.tarefas) if (t.acabou && !t.erro) { // deu certo: o aviso some sozinho
      if (!S.fins[t.n]) S.fins[t.n] = Date.now();
      if (!t.fim || Date.now() - S.fins[t.n] > (/^(Backup|Conferindo|Restaurando)/.test(t.nome) ? 6e5 : 8000)) await api('limpaTarefa', { n: t.n });
    }
  } else { S.itens = []; S.arq = null; S.rev = -1; }
  if (S.janela && (!S.est.servidor || !S.est.servidor.codigo)) S.janela = null;
  desenha(forca);
  desenhaTarefas();
  perguntaApp();
}

const SO_DELE = 'guarda e lê os dados dele';
const PERMISSAO = { Glaux: 'guarda e lê os dados dele, vê os nomes dos seus arquivos e toca os seus vídeos e áudios', Cursos: 'guarda e lê os dados dele, vê os nomes dos seus arquivos e lê os que estão na pasta das aulas que você indicar' };
let perguntando = '';
/** Um app aberto neste aparelho pediu para usar a nuvem. */
async function perguntaApp() {
  const p = (S.est.pedidos || [])[0];
  if (!p || p.id === perguntando || fecharDialogo) return;
  perguntando = p.id;
  const pc = S.est.sistema === 'PC', inicio = pc ? await api('inicio') : {};
  const v = await pergunta({ titulo: `${E(p.app)} quer usar a nuvem`, nao: 'Não permitir', sim: 'Permitir', campos: inicio.sim === false ? [{ n: 'inicio', r: 'Abrir o Dr Cloud junto com o Windows, para o app sempre achar a nuvem', t: 'marca', v: true }] : [],
    html: `<p>Confira se este código é o mesmo que aparece no ${E(p.app)}:</p><div class="codigo">${E(p.codigo)}</div><p class="m">Se permitir, o ${E(p.app)} ${pc ? 'deste PC' : 'deste aparelho'} ${PERMISSAO[p.app] || SO_DELE}. Ele não muda nem apaga os seus arquivos.</p><p>Se você não pediu isso agora, toque em Não permitir.</p>`,
    faz: async x => { await api('respondeApp', { id: p.id, sim: true }); if (x.inicio) await api('inicio', { sim: true }); return x; } });
  if (v) recado(`Pronto. O ${p.app} já usa a sua nuvem.`); else await api('respondeApp', { id: p.id, sim: false }).catch(() => {});
}

let relogio, rodando = false;
async function volta() {
  clearTimeout(relogio);
  if (!rodando) {
    rodando = true;
    try { await atualizaTela(); } catch (e) { if (!S.est.sistema) $('app').innerHTML = `<div class="inicio"><p>${E(e.message)}</p></div>`; }
    rodando = false;
  }
  const ativo = S.envios.some(x => !x.acabou) || (S.est.tarefas || []).some(x => !x.acabou) || S.est.sincronizando || /procurando|baixando/.test((S.atu || {}).situacao);
  relogio = setTimeout(volta, document.hidden ? 20000 : ativo ? 700 : 3000);
}
window.mudou = volta;
document.addEventListener('visibilitychange', () => { if (!document.hidden) volta(); });

// ---------- enviar ----------

function envia(arquivos, pasta) {
  for (const f of arquivos) S.envios.push({ n: ++conta, arq: f, nome: f.name, total: f.size, feito: 0, pasta, espera: true });
  desenhaTarefas();
  proximoEnvio();
}

let enviando = false;
async function proximoEnvio() {
  if (enviando) return;
  enviando = true;
  for (let x; (x = S.envios.find(y => y.espera && !y.acabou));) {
    x.espera = false;
    try {
      const pasta = typeof x.pasta === 'function' ? await x.pasta() : x.pasta;
      await new Promise((ok, falha) => {
        const r = x.xhr = new XMLHttpRequest();
        r.open('PUT', `enviar?nome=${encodeURIComponent(x.nome)}&pasta=${pasta}`);
        r.upload.onprogress = e => { x.feito = e.loaded; desenhaTarefas(); };
        r.onload = () => { if (r.status === 200) ok(); else { let m = 'Não deu certo.'; try { m = JSON.parse(r.responseText).erro; } catch (e) { /* fica a frase padrão */ } falha(new Error(m)); } };
        r.onerror = () => falha(new Error('O envio foi interrompido.'));
        r.onabort = () => falha(new Error('Envio cancelado.'));
        r.send(x.arq);
      });
      setTimeout(() => { S.envios = S.envios.filter(y => y !== x); desenhaTarefas(); }, 5000);
    } catch (e) { x.erro = e.message; }
    x.acabou = true;
    x.arq = null;
    try { await atualizaTela(true); } catch (e) { /* a próxima volta redesenha */ }
  }
  enviando = false;
}

$('arquivos').onchange = e => { envia([...e.target.files], S.pasta); e.target.value = ''; };
$('pasta').onchange = e => {
  const ids = {}, raiz = S.pasta;
  const abre = async c => { if (!c) return raiz; if (!ids[c]) { const i = c.lastIndexOf('/'), pai = await abre(i < 0 ? '' : c.slice(0, i)); ids[c] = (await api('criaPasta', { pasta: pai, nome: c.slice(i + 1) })).id; } return ids[c]; };
  for (const f of [...e.target.files]) { const c = f.webkitRelativePath; envia([f], () => abre(c.slice(0, c.lastIndexOf('/')))); }
  e.target.value = '';
};
document.addEventListener('dragover', e => e.preventDefault());
document.addEventListener('drop', e => {
  e.preventDefault();
  if (!S.est.naNuvem || S.tela !== 'arquivos' || S.lixeira || !e.dataTransfer.files.length) return;
  const itens = [...e.dataTransfer.items], arqs = [...e.dataTransfer.files].filter((f, i) => { const x = itens[i] && itens[i].webkitGetAsEntry && itens[i].webkitGetAsEntry(); return !x || x.isFile; });
  if (arqs.length < e.dataTransfer.files.length) recado('Para enviar uma pasta, use o botão Enviar pasta.');
  envia(arqs, S.pasta);
});

// ---------- botões ----------

async function abreArquivo(id, ponto) {
  S.arq = await api('ve', { id });
  S.versao = '';
  S.ponto = ponto || 0;
  S.tela = 'arquivos';
  S.html = '';
}

async function escolhePasta(fora) {
  const op = [['', 'Meus arquivos']], anda = async (pai, nivel) => { for (const f of (await api('lista', { pasta: pai })).itens) if (f.pasta && f.id !== fora) { op.push([f.id, '\u00a0\u00a0\u00a0'.repeat(nivel) + f.nome]); await anda(f.id, nivel + 1); } };
  await anda('', 1);
  return op;
}

async function mudaDePasta(f) {
  const op = await escolhePasta(f.id);
  return pergunta({ titulo: 'Mudar de pasta', campos: [{ n: 'p', r: 'Para onde vai', t: 'lista', op, v: f.pai }], sim: 'Mudar', faz: v => v.p === f.pai ? true : api('muda', { id: f.id, pai: v.p }) });
}

const renomeia = f => pergunta({ titulo: 'Mudar o nome', campos: [{ n: 'nome', r: 'Nome', v: f.nome }], sim: 'Salvar', faz: v => api('muda', { id: f.id, nome: v.nome }) });

const A = {
  async modo(m) { if (m === 'guarda') S.preparando = true; await api('modo', { modo: m }); },
  async ligaServidor() { await api('ligaServidor'); S.preparando = false; },
  permite: q => api('permite', { qual: q }),
  ir(t) { S.tela = t; S.arq = null; S.rest = null; if (t === 'backup') S.hds = null; if (t === 'arquivos') { S.pasta = ''; S.lixeira = false; S.busca = ''; } if (t === 'seguranca') S.reg = null; },

  async cria() {
    const c = await pergunta({ titulo: 'Criar a nuvem', html: '<p>Crie duas senhas. Elas não são enviadas a ninguém, nem aos servidores.</p>', campos: camposSenhas, sim: 'Criar', fazendo: 'Criando…', faz: v => { confereSenhas(v); return api('cria', { mestra: v.mestra, pareamento: v.pareamento }); } });
    if (!c) return;
    await mostraRecuperacao(c.recuperacao);
    S.tela = 'aparelhos';
  },
  async entra() {
    const c = await pedeCodigo('Entrar na minha nuvem', 'No aparelho que já usa a nuvem, abra <b>Aparelhos</b> e toque em <b>Adicionar aparelho</b>. O código aparece lá.');
    if (!c) return;
    if (await pergunta({ titulo: 'Senha', html: '<p>Digite a senha de pareamento. A senha mestra também serve.</p>', campos: [{ n: 's', r: 'Senha', t: 'password' }], sim: 'Entrar', fazendo: 'Entrando…', faz: v => api('entra', { codigo: c, senha: v.s }) })) { S.tela = 'arquivos'; recado('Pronto: este aparelho já usa a sua nuvem.'); }
  },
  async recupera() {
    const c = await pedeCodigo('Recuperar o acesso', 'Em um celular servidor, toque em <b>Mostrar código de recuperação</b>.');
    if (!c) return;
    const r = await pergunta({ titulo: 'Recuperar o acesso', campos: [{ n: 'r', r: 'Chave de recuperação', t: 'longo', dica: 'As 56 letras e números que você anotou.' }].concat(camposSenhas), sim: 'Recuperar', fazendo: 'Conferindo…', faz: v => { confereSenhas(v); return api('recupera', { codigo: c, recuperacao: v.r, mestra: v.mestra, pareamento: v.pareamento }); } });
    if (!r) return;
    await mostraRecuperacao(r.recuperacao);
    S.tela = 'aparelhos';
    recado('Acesso recuperado. Desligue da lista os aparelhos que você perdeu.');
  },

  // arquivos
  async vai(p) { S.pasta = p; S.lixeira = false; S.busca = ''; S.arq = null; await relista(); },
  ver: id => abreArquivo(id),
  fechaArquivo() { S.arq = null; },
  versao(v) { S.versao = v; S.html = ''; },
  enviar() { if (!S.est.servidores) throw new Error('Primeiro, adicione um servidor em Aparelhos.'); $('arquivos').click(); },
  enviarPasta() { if (!S.est.servidores) throw new Error('Primeiro, adicione um servidor em Aparelhos.'); $('pasta').click(); },
  novaPasta: () => pergunta({ titulo: 'Nova pasta', campos: [{ n: 'nome', r: 'Nome da pasta' }], sim: 'Criar', faz: v => { if (!v.nome.trim()) throw new Error('Dê um nome para a pasta.'); return api('criaPasta', { pasta: S.pasta, nome: v.nome }); } }),
  async estaPasta() {
    const f = await api('ve', { id: S.pasta }), o = await escolhe(E(f.nome), '', [['espelha', f.espelha ? 'Guardar em um celular só<small>Hoje esta pasta fica nos dois</small>' : 'Guardar nos dois celulares<small>Se um quebrar, o outro tem esta pasta. Ocupa o dobro</small>'], ['nome', 'Mudar o nome'], ['move', 'Mudar de lugar'], ['joga', 'Mandar para a lixeira', 'risco']]);
    if (o === 'espelha') {
      if (!f.espelha && S.est.servidores < 2) throw new Error('Para isso, a nuvem precisa de dois celulares servidores.');
      await api('espelhaPasta', { id: f.id, sim: !f.espelha });
      recado(f.espelha ? 'O que for novo fica em um celular só. As cópias que já existem continuam.' : 'Pronto. A cópia vai de um celular para o outro sozinha.');
    }
    if (o === 'nome') await renomeia(f);
    if (o === 'move') await mudaDePasta(f);
    if (o === 'joga') { await api('lixeira', { id: f.id, poe: true }); S.pasta = f.pai || ''; recado('A pasta e o que está nela foram para a lixeira.'); }
  },
  renomeia: () => renomeia(S.arq),
  move: () => mudaDePasta(S.arq),
  async joga() { await api('lixeira', { id: S.arq.id, poe: true }); S.arq = null; recado('Foi para a lixeira. Dá para recuperar.'); },
  async lixeira() { S.lixeira = true; S.busca = ''; await relista(); },
  async volta(id) { await api('lixeira', { id, poe: false }); recado('Recuperado.'); },
  async esvazia() {
    if (!await pergunta({ titulo: 'Apagar de vez?', html: '<p>Tudo o que está na lixeira será apagado dos servidores, com as versões antigas. <b>Não dá para desfazer.</b></p>', sim: 'Apagar de vez', risco: true })) return;
    const r = await comMestra('esvazia', {}, 'Confirme com a senha mestra');
    if (r) recado('Lixeira vazia.');
  },
  salva: () => api('salva', { id: S.arq.id }),
  guarda: () => api('guarda', { id: S.arq.id }),
  async solta() { await api('solta', { id: S.arq.id }); S.html = ''; },
  edita: () => api('edita', { id: S.arq.id }),
  abreEdicao: k => api('abreEdicao', { k }),
  async termina(k) {
    try { await api('terminaEdicao', { k }); recado('Pronto. A última versão está na nuvem.'); } catch (e) {
      if (/^Feche/.test(e.message)) throw e;
      if (await pergunta({ titulo: 'A última mudança não subiu', html: `<p>${E(e.message)}</p><p>Se você esperar, ela sobe quando um servidor responder. Descartar apaga só o que ainda não subiu.</p>`, nao: 'Esperar', sim: 'Descartar a mudança', risco: true })) await api('terminaEdicao', { k, assim: true });
    }
  },
  async apagaVelhas() {
    if (!await pergunta({ titulo: 'Apagar versões anteriores?', html: '<p>A versão atual continua. As anteriores saem dos servidores. <b>Não dá para desfazer.</b></p>', sim: 'Apagar', risco: true })) return;
    if (await comMestra('apagaVelhas', { id: S.arq.id }, 'Confirme com a senha mestra')) recado('Versões anteriores apagadas.');
  },
  abreFora: () => api('abreFora', { id: S.arq.id }),
  async copiaLink() {
    const t = $('tocador'), r = await api('link', { id: S.arq.id, t: t ? Math.floor(t.currentTime) : 0 });
    try { await navigator.clipboard.writeText(r.link); recado(t && t.currentTime >= 1 ? 'Link copiado, já neste ponto. Só abre em aparelhos da sua nuvem.' : 'Link copiado. Só abre em aparelhos da sua nuvem.'); } catch (e) {
      if (S.est.sistema === 'Android') { await api('copia', { texto: r.link }); recado('Link copiado. Só abre em aparelhos da sua nuvem.'); } else await pergunta({ titulo: 'Link do arquivo', html: `<div class="codigo longo">${E(r.link)}</div>`, sim: null, nao: 'Fechar' });
    }
  },
  abrirLink: () => pergunta({ titulo: 'Abrir link', campos: [{ n: 'l', r: 'Link do Dr Cloud', dica: 'Começa com drcloud:' }], sim: 'Abrir', faz: async v => { const r = await api('abreLink', { link: v.l }); await abreArquivo(r.id, r.t); return true; } }),

  // aparelhos
  async convida() {
    if (!S.est.servidores) throw new Error('Primeiro, adicione um servidor.');
    const antes = new Set((await api('aparelhos')).aparelhos.map(x => x.id)), c = await api('convida');
    let r;
    await pergunta({ titulo: 'Adicionar aparelho', sim: null, nao: 'Fechar',
      html: `<p>No aparelho novo, abra o Dr Cloud, escolha <b>Entrar na minha nuvem</b> e leia ou digite este código:</p>${desenhoQr(c.qr)}<div class="codigo">${E(c.codigo)}</div><p>Depois, digite nele a senha de pareamento.</p><p class="m">Vale por 10 minutos e para um aparelho só.</p>`,
      aberto: (f, acaba) => { r = setInterval(async () => { try { await api('sincroniza'); const n = (await api('aparelhos')).aparelhos.find(x => !antes.has(x.id)); if (n && fecharDialogo) { acaba(true); recado(n.nome + ' entrou na sua nuvem.'); } } catch (e) { /* tenta na próxima */ } }, 3000); } });
    clearInterval(r);
  },
  async servidorNovo() {
    const c = await pedeCodigo('Adicionar servidor', 'No celular velho, abra o Dr Cloud, escolha <b>Ser um servidor</b> e toque em <b>Mostrar código</b>.');
    if (!c) return;
    const r = await comMestra('incluiServidor', { codigo: c });
    if (r) recado(r.nome + ' agora guarda os arquivos da sua nuvem.');
  },
  async mexe(id) {
    const x = S.apa.aparelhos.find(y => y.id === id), o = await escolhe(E(x.nome), x.servidor ? 'Servidor' : E(x.sistema), [['nome', 'Mudar o nome']].concat(x.servidor ? [['ip', 'Digitar o endereço<small>Para achar o servidor fora de casa, pela Rede Mesh da NordVPN ou pelo Tailscale</small>']] : [], [['desliga', x.eu ? 'Sair neste aparelho' : 'Desligar da nuvem', 'risco']]));
    if (o === 'ip' && await pergunta({ titulo: 'Endereço de ' + E(x.nome), html: '<p>No celular servidor, abra o NordVPN em <b>Rede Mesh</b> (ou o Tailscale) e copie os números que aparecem embaixo do nome dele.</p>', campos: [{ n: 'ip', r: 'Endereço', dica: 'Começa com 100. Exemplo: 100.94.10.20' }], sim: 'Testar e guardar', fazendo: 'Procurando…', faz: v => api('enderecoServidor', { id, ip: v.ip }) })) recado('Servidor encontrado por este endereço.');
    if (o === 'nome') { const n = await pergunta({ titulo: 'Mudar o nome', campos: [{ n: 'nome', r: 'Nome', v: x.nome }] }); if (n) await comMestra('nomeAparelho', { id, nome: n.nome }); }
    if (o === 'desliga') await desliga(x);
  },
  async naoFuiEu(id) { S.apa = await api('aparelhos'); await desliga(S.apa.aparelhos.find(y => y.id === id)); },
  leu: id => api('leu', { id }),
  async parado() {
    const o = await escolhe('Desligar sozinho', 'Aparelho que ficar este tempo sem usar a nuvem perde o acesso. Para voltar, é preciso adicionar de novo.', [['30', 'Depois de 30 dias'], ['90', 'Depois de 90 dias'], ['0', 'Nunca']]);
    if (o) await comMestra('parado', { dias: +o });
  },
  async espelhaTudo() {
    const e = S.apa.espelho, o = await escolhe('Como usar os dois celulares', 'Vale para a nuvem inteira.', [['0', 'Somar os espaços<small>Cada arquivo fica em um. Você escolhe as pastas que ficam nos dois</small>'], ['1', 'Guardar tudo nos dois<small>Se um quebrar, nada se perde. O espaço é o do menor</small>']]);
    if (o && (o === '1') !== e.tudo) await comMestra('espelhaTudo', { sim: o === '1' });
  },

  // backup em HD
  async usaHd(i) {
    const x = S.hds.discos[+i], v = await pergunta({ titulo: 'Usar para backup', html: `<p>O Dr Cloud cria a pasta <b>Backup Dr Cloud</b> neste disco. O que já existe nele não é tocado.</p>`, sim: 'Usar este HD',
      campos: [{ n: 'nome', r: 'Nome para reconhecer o HD', v: x.disco.replace(/ \(.:\)$/, '') }, { n: 'm', r: 'Como guardar', t: 'lista', op: [['comum', 'Pastas comuns: abre em qualquer computador'], ['cifrado', 'Cifrado: só abre no Dr Cloud']], dica: 'Em pastas comuns, quem pegar o HD lê os arquivos. Cifrado, ninguém lê, e com a chave de recuperação ele basta para recomeçar a nuvem.' }],
      faz: async q => { await api('cadastraHd', { onde: x.onde, nome: q.nome, cifrado: q.m === 'cifrado' }); return q; } });
    if (v) await api('fazBackup', { onde: x.onde, nome: v.nome });
  },
  fazBackup: id => { const x = S.hds.discos.find(y => y.id === id); return api('fazBackup', { onde: x.onde, nome: x.nome }); },
  confereHd: id => { const x = S.hds.discos.find(y => y.id === id); return api('confereHd', { onde: x.onde, nome: x.nome }); },
  esqueceHd: id => api('esqueceHd', { id }),
  async restaurar(id) {
    const x = S.hds.discos.find(y => y.id === id), t = await api('comparaHd', { onde: x.onde, nome: x.nome });
    for (let r; ;) {
      r = await api('comparado', { n: t.tarefa });
      if (r.erro) throw new Error(r.erro);
      if (r.acabou) { S.rest = { onde: x.onde, nome: x.nome, itens: r.dado.itens }; break; }
      await atualizaTela();
      await new Promise(ok => setTimeout(ok, 400));
    }
    S.sel = new Set(S.rest.itens.filter(y => y.estado === 'falta').map(y => y.k));
    S.abertas = new Set();
    S.rest.mostra = !S.sel.size && S.rest.itens.some(y => y.estado === 'diferente') ? 'diferente' : 'falta';
  },
  fechaRestaurar() { S.rest = null; },
  mostra(q) { S.rest.mostra = q; },
  restMarca(k) { if (!S.sel.delete(k)) S.sel.add(k); },
  restPasta(i) { const l = pastaDoHd(i).itens, tudo = l.every(x => S.sel.has(x.k)); for (const x of l) if (tudo) S.sel.delete(x.k); else S.sel.add(x.k); },
  restAbre(i) { const p = S.rest.mostra + pastaDoHd(i).nome; if (!S.abertas.delete(p)) S.abertas.add(p); },
  async restaura() {
    if (!S.est.ligados) throw new Error('Nenhum servidor ao alcance. Ligue um celular servidor e tente de novo.');
    await api('restauraHd', { onde: S.rest.onde, nome: S.rest.nome, quais: [...S.sel] });
    S.rest = null;
  },
  async recuperaDoHd() {
    const d = (await api('hds')).discos.filter(x => x.modo === 'cifrado');
    if (!d.length) throw new Error('Não achei um HD com backup cifrado. Ligue o HD na USB e tente de novo.');
    const r = await pergunta({ titulo: 'Começar de novo pelo HD', sim: 'Abrir', fazendo: 'Conferindo…', campos: [{ n: 'onde', r: 'HD', t: 'lista', op: d.map(x => [x.onde, x.nome + ', ' + x.disco]), v: d[0].onde }, { n: 'r', r: 'Chave de recuperação', t: 'longo', dica: 'As 56 letras e números que você anotou.' }].concat(camposSenhas),
      faz: v => { confereSenhas(v); return api('recuperaDoHd', { onde: v.onde, recuperacao: v.r, mestra: v.mestra, pareamento: v.pareamento }); } });
    if (!r) return;
    await mostraRecuperacao(r.recuperacao);
    S.tela = 'aparelhos';
    recado('Agora adicione um servidor. Depois, em Backup, toque em Restaurar do HD.');
  },
  async sair() { S.apa = await api('aparelhos'); await desliga(S.apa.aparelhos.find(x => x.eu)); },
  tentaDeNovo: () => api('sincroniza'),

  // segurança e ajustes
  maisSemanas() { S.maisSemanas = true; },
  async trocaPareamento() {
    const v = await pergunta({ titulo: 'Senha de pareamento', campos: [{ n: 'p', r: 'Senha nova', t: 'password', dica: 'Pelo menos 6 letras ou números.' }, { n: 'p2', r: 'Repita a senha nova', t: 'password' }], faz: async x => { if (x.p !== x.p2) throw new Error('As duas estão diferentes.'); if (x.p.length < 6) throw new Error('Use pelo menos 6 letras ou números.'); return x; } });
    if (v && await comMestra('trocaPareamento', { pareamento: v.p }, 'Confirme com a senha mestra')) recado('Senha de pareamento trocada.');
  },
  async trocaSenhas() {
    const c = await pergunta({ titulo: 'Trocar a senha mestra', campos: [{ n: 'atual', r: 'Senha mestra atual', t: 'password' }].concat(camposSenhas), sim: 'Trocar', fazendo: 'Trocando…', faz: v => { confereSenhas(v); return api('trocaSenhas', { atual: v.atual, mestra: v.mestra, pareamento: v.pareamento }); } });
    if (c) await mostraRecuperacao(c.recuperacao);
  },
  noArquivos: () => api('noArquivos', { sim: !S.noArquivos.sim }),
  vizinhos: () => api('vizinhos', { sim: !S.vizinhos.sim }),
  inicio: () => api('inicio', { sim: !S.inicio.sim }),
  async desligaApp(id) {
    const x = S.est.apps.find(y => y.id === id);
    if (await pergunta({ titulo: `Desligar o ${E(x.app)}?`, html: '<p>Ele para de usar a nuvem neste aparelho. Os dados dele continuam no app e na nuvem.</p>', sim: 'Desligar', risco: true })) await api('desligaApp', { id });
  },
  procuraAtualizacao: () => api('procuraAtualizacao'),
  atualiza: () => api('atualiza'),
  async janela() { S.janela = await api('janela'); },
  async fechaJanela() { await api('fechaJanela'); S.janela = null; },

  para: n => api('para', { n: +n }),
  limpa: n => api('limpaTarefa', { n: +n }),
  paraEnvio(n) { const x = S.envios.find(y => y.n === +n); if (!x) return; if (x.espera) { x.acabou = true; S.envios = S.envios.filter(y => y !== x); } else if (x.xhr) x.xhr.abort(); },
  limpaEnvio(n) { S.envios = S.envios.filter(y => y.n !== +n); }
};

/** A pasta de número i na tela de restaurar, na ordem em que aparece. */
function pastaDoHd(i) {
  const de = x => x.c.slice(0, x.c.lastIndexOf('/') + 1), l = S.rest.itens.filter(x => x.estado === S.rest.mostra), nome = [...new Set(l.map(de))].sort()[+i];
  return { nome, itens: l.filter(x => de(x) === nome) };
}

async function desliga(x) {
  const so = x && x.servidor ? (await api('aparelhos')).espelho.soEm[x.id] || 0 : 0;
  if (!x || !await pergunta({ titulo: x.eu ? 'Sair neste aparelho?' : `Desligar ${E(x.nome)}?`, risco: true, sim: x.eu ? 'Sair' : 'Desligar',
    html: x.servidor ? '<p>Este servidor sai da nuvem. ' + (so ? `<b>${so} ${so === 1 ? 'arquivo só existe' : 'arquivos só existem'} nele e ${so === 1 ? 'deixa' : 'deixam'} de abrir.</b> Antes, faça o backup no HD pelo PC, ou guarde tudo nos dois celulares.` : 'Tudo o que está nele também está em outro.') + '</p>' : `<p>${x.eu ? 'O app apaga o que guarda aqui.' : 'O acesso é cortado em todos os servidores.'} O que já foi salvo em Downloads continua no aparelho.</p>` })) return;
  if (await comMestra('desliga', { id: x.id }, 'Confirme com a senha mestra')) recado(x.nome + ' foi desligado da nuvem.');
}

document.addEventListener('click', async e => {
  const x = e.target.closest('[data-a]');
  if (!x || x.disabled) return;
  const i = x.dataset.a.indexOf(':'), nome = i < 0 ? x.dataset.a : x.dataset.a.slice(0, i), arg = i < 0 ? undefined : x.dataset.a.slice(i + 1);
  x.disabled = true;
  try {
    await A[nome](arg);
  } catch (erro) { recado(erro.message); }
  x.disabled = false;
  try { await atualizaTela(true); } catch (erro) { recado(erro.message); }
  volta();
});

let esperaBusca;
document.addEventListener('input', e => {
  if (e.target.id !== 'busca') return;
  S.busca = e.target.value;
  clearTimeout(esperaBusca);
  esperaBusca = setTimeout(async () => { await relista(); desenha(true); }, 200);
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && fecharDialogo) fecharDialogo(); });

/** Botão Voltar do Android: devolve true se havia para onde voltar aqui dentro. */
window.voltar = () => {
  if (fecharDialogo) { fecharDialogo(); return true; }
  if (!S.est.naNuvem) return false;
  if (S.rest) S.rest = null;
  else if (S.arq) A.fechaArquivo();
  else if (S.lixeira || S.busca) { S.lixeira = false; S.busca = ''; }
  else if (S.pasta) S.pasta = (S.caminho.slice(-2, -1)[0] || { id: '' }).id;
  else if (S.tela !== 'arquivos') S.tela = 'arquivos';
  else return false;
  atualizaTela(true);
  return true;
};
/** Link drcloud: tocado em outro app. */
window.abreLink = async l => { try { const r = await api('abreLink', { link: l }); await abreArquivo(r.id, r.t); await atualizaTela(true); } catch (e) { recado(e.message); } };

volta().then(() => { if (location.hash.startsWith('#drcloud:')) { const l = decodeURIComponent(location.hash.slice(1)); history.replaceState(null, '', location.pathname); window.abreLink(l); } });
