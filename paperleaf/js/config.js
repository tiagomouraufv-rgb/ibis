// Configurações: Google Drive, OpenAlex, cópias, aparência, versão e o passo a passo do Google Cloud.
import * as S from './store.js';
import * as Drive from './drive.js';
import * as Pasta from './pasta.js';
import { SEM_PASTA } from './pastafs.js';
import { esc, quando, pl } from './util.js';
import { isAndroidApp } from './platform.js';

export const VERSAO = '1.10.0';
// certificado público da chave que assina os APKs deste repositório (não é segredo)
const SHA1 = '25:4D:5F:9C:E2:AB:4A:F4:60:CD:1F:AE:6B:A1:DD:72:5A:5D:15:84';
const pc = '💻 ', cel = '📱 ', web = '🌐 ';

// um caminho por vez em cada aparelho
export const CAMINHOS = { drive: 'Google Drive', drcloud: 'Dr Cloud', syncthing: 'Syncthing' };
export const emUso = () => [Drive.ligado() && 'drive', Pasta.status.state !== 'off' && (Pasta.status.meio === 'drcloud' ? 'drcloud' : 'syncthing')].filter(Boolean);
let ve = '';
export const verCaminho = k => { ve = k; };
function caminhos() {
  const l = emUso(), v = ve || l[0] || 'drive';
  return [v, `<section id="caminhos"><h2>Sincronização</h2><p>Por onde este aparelho troca dados com os outros:</p><div class="bar" role="group" aria-label="Por onde sincronizar">${Object.entries(CAMINHOS).map(([k, t]) => `<button data-a="caminho" data-v="${k}" aria-pressed="${k === v}"${k === v ? ' class="pri"' : ''}>${t}${l.includes(k) ? ' (em uso)' : ''}</button>`).join('')}</div><p class="s">${l.length ? 'Em uso neste aparelho: ' + l.map(k => CAMINHOS[k]).join(' e ') + '.' + (l.length > 1 ? ' Escolha um dos dois e desligue o outro.' : '') : 'Nenhum caminho ligado: os dados ficam só neste aparelho.'}</p></section>`];
}

// a nuvem nos celulares do dono
function drcloud() {
  const p = Pasta.status, on = p.state !== 'off' && p.meio === 'drcloud', oc = p.state === 'busy' ? ' disabled' : '';
  const txt = !on ? 'A sua nuvem, guardada nos seus celulares servidores e cifrada. O Paperleaf só enxerga os próprios dados.' : p.state === 'busy' ? p.msg : p.state === 'login' || p.state === 'error' ? 'Não deu certo da última vez: ' + p.msg : p.last ? 'Última sincronização: ' + quando(p.last) + '.' : 'Ligado.';
  return `<section id="pasta"><h2>Dr Cloud</h2><p role="status" id="pastam">${esc(txt)}</p>${!Pasta.DC.existe ? '<p class="s">Atualize o app para usar o Dr Cloud.</p>' : `<div class="bar">${!on || p.state === 'login' ? `<button class="pri" data-a="usarDrcloud"${oc}>Usar o Dr Cloud</button>` : ''}${on ? `<button${p.state === 'login' ? '' : ' class="pri"'} data-a="pastaAgora"${oc}>Sincronizar agora</button><button data-a="pastaTudo"${oc}>Enviar tudo de novo</button><button data-a="pastaParar"${oc}>Parar de usar</button>` : ''}</div>`}
${on ? `<label class="ck"><input type="checkbox" id="pauto"${p.auto ? ' checked' : ''}> Sincronizar sozinho, sem eu tocar</label>` : ''}
<details style="margin-top:14px"><summary>Como preparar</summary><ol>${isAndroidApp ? '<li>📱 Instale o Dr Cloud neste aparelho e entre na sua nuvem.</li><li>📱 Volte aqui e toque em “Usar o Dr Cloud”.</li>' : '<li>💻 Abra o programa Dr Cloud neste computador e entre na sua nuvem.</li><li>🌐 Clique aqui em “Usar o Dr Cloud”. Se o navegador perguntar se o site pode acessar apps neste dispositivo, permita.</li><li>💻 Na janela do Dr Cloud, confira o código e clique em “Permitir”.</li>'}<li>Repita em cada aparelho.</li></ol></details></section>`;
}

function pasta() {
  const p = Pasta.status, on = p.state !== 'off' && p.meio !== 'drcloud', oc = p.state === 'busy' ? ' disabled' : '';
  const txt = !on ? 'O app grava tudo numa pasta deste aparelho, e o Syncthing copia a pasta para os outros. Não passa pelo Google.' : p.state === 'busy' ? p.msg : p.state === 'login' || p.state === 'error' ? 'Não deu certo da última vez: ' + p.msg : p.last ? 'Última sincronização: ' + quando(p.last) + '.' : 'Pasta escolhida. Toque em “Enviar tudo para a pasta”.';
  return `<section id="pasta"><h2>Pasta do Syncthing (sem o Google)</h2><p role="status" id="pastam">${esc(txt)}</p>${on ? `<p class="s">Pasta: <b>${esc(p.nome)}</b>${p.marca ? '' : '<br>Não vi a marca do Syncthing nela. Confira no Syncthing se esta pasta está compartilhada.'}</p>` : ''}
${!Pasta.P.existe ? `<p class="s">${isAndroidApp ? 'Atualize o app para usar a pasta.' : SEM_PASTA}</p>` : `<div class="bar">${on ? `<button class="pri" data-a="pastaTudo"${oc}>Enviar tudo para a pasta</button><button data-a="pastaAgora"${oc}>Sincronizar pela pasta agora</button><button data-a="pastaEscolher"${oc}>Trocar de pasta</button><button data-a="pastaParar"${oc}>Parar de usar</button>` : '<button class="pri" data-a="pastaEscolher">Escolher a pasta do Syncthing</button>'}</div>`}
${on ? `<label class="ck"><input type="checkbox" id="pauto"${p.auto ? ' checked' : ''}> Sincronizar pela pasta sozinho, sem eu tocar</label>` : ''}
<details style="margin-top:14px"><summary>Como preparar</summary><ol><li>No Syncthing, crie uma pasta nova, por exemplo “Glaux-Paperleaf”, e compartilhe com os seus aparelhos. Não use a pasta do reMarkable: a biblioteca inteira iria para ele.</li><li>Em cada aparelho, toque aqui em “Escolher a pasta do Syncthing” e escolha essa pasta. O app cria dentro dela a subpasta “Paperleaf”. No Glaux, escolha a mesma pasta.</li><li>No aparelho mais completo, toque em “Enviar tudo para a pasta” e espere o Syncthing terminar.</li><li>Nos outros aparelhos, toque em “Sincronizar pela pasta agora”.</li></ol><p class="s">O login do Google e a chave do OpenAlex nunca vão para a pasta.</p></details></section>`;
}

export async function config() {
  const st = Drive.status, on = Drive.ligado(), cid = isAndroidApp ? '' : await Drive.clienteId(), n = S.lixeira().length, tema = localStorage.getItem('paperleaf-tema') || '';
  const [v, escolha] = caminhos();
  return `<div class="w sec cfg"><h1>Configurações</h1>
${escolha}
${v === 'drcloud' ? drcloud() : v === 'syncthing' ? pasta() : `<section><h2>Google Drive</h2><p>${on ? st.state === 'login' ? 'Falta entrar na conta Google.' : st.state === 'error' ? 'Não deu certo da última vez: ' + esc(st.msg) : st.last ? 'Última sincronização: ' + quando(st.last) + '.' : 'Ligado.' : 'Ligue para ter a mesma biblioteca no celular, no tablet e no PC. Tudo fica na pasta “Paperleaf (sincronização)” do seu Drive.'}</p>${st.email ? `<p class="s">Conta: <b>${esc(st.email)}</b>${st.cota ? '<br>Espaço dessa conta: ' + Drive.textoCota(st.cota) + '.' : ''}</p>` : ''}
${isAndroidApp ? '' : `<label>ID do cliente do Google (versão web): o do tipo “Aplicativo da Web”<input id="cid" autocomplete="off" placeholder="1234…apps.googleusercontent.com" value="${esc(cid)}"></label>${cid && !S.cfg.clientId ? '<p class="s">Peguei o mesmo ID que você já usa no Glaux.</p>' : ''}`}
<div class="bar"><button class="pri" data-a="ligarDrive">${on ? st.state === 'login' ? 'Entrar na conta Google' : 'Sincronizar agora' : 'Entrar na conta Google e ligar'}</button>${on ? '<button data-a="trocarConta">Trocar de conta</button><button data-a="desligarDrive">Desligar neste aparelho</button>' : ''}</div>
<details style="margin-top:14px"><summary>Preparar o Google uma única vez (app Android)</summary><p style="margin-bottom:8px">O app Android precisa ser cadastrado no mesmo projeto do Google Cloud que você criou para o Leitor. Na versão web não é preciso: ela usa o mesmo ID do Leitor.</p><ol>
<li>${pc}No computador, abra <code>console.cloud.google.com</code> e entre com a sua conta Google.</li><li>${pc}No alto da página, confira se está escolhido o projeto do Leitor.</li><li>${pc}No menu, abra “Google Auth Platform” e depois “Clientes”.</li><li>${pc}Clique em “Criar cliente” e, em “Tipo de aplicativo”, escolha “Android”.</li><li>${pc}Nome: <code>Paperleaf</code>. Nome do pacote: <code>com.tiago.paperleaf</code></li><li>${pc}Impressão digital SHA-1: <code>${SHA1}</code></li><li>${pc}Clique em “Criar”. Não copie esse ID para a versão do computador: ela usa outro, o do tipo “Aplicativo da Web”.</li><li>${cel}No Paperleaf, volte aqui e toque em “Entrar na conta Google e ligar”. Se der erro, espere alguns minutos: o Google demora um pouco para reconhecer o cadastro.</li></ol></details></section>`}
<section><h2>Este aparelho</h2><label>Nome deste aparelho, para o histórico de edições<input id="nome" autocomplete="off" value="${esc(S.me.name)}"></label></section>
<section><h2>OpenAlex</h2><p>É de lá que vêm as citações e as abas Cita e Citado por. Funciona sem chave, com um limite diário menor. A chave é grátis.</p><label>Chave do OpenAlex. Fica só neste aparelho<input id="oak" type="password" autocomplete="off" value="${esc(S.cfg.oaKey || '')}"></label><details><summary>Como pegar a chave</summary><ol><li>${web}Abra <code>openalex.org/signup</code> e crie a conta grátis.</li><li>${web}Abra “Settings” e depois “API key”.</li><li>${web}Copie a chave e cole aqui em cima.</li></ol></details></section>
<section><h2>Cópias de segurança</h2><p>O .zip traz as páginas em .md, as figuras, os áudios, as referências em .bib e o que o app usa para restaurar.</p><div class="bar"><button class="pri" data-a="copiaTudo">Baixar tudo em .zip</button><button data-a="restaurarZip">Restaurar uma cópia</button></div><p class="s" style="margin-top:10px">Para copiar só um tema, abra o tema e use “Mais”. Restaurar só acrescenta: nada do que está aqui é apagado.</p></section>
<section><h2>Lixeira</h2><p>${n ? pl(n, 'item', 'itens') + ' na lixeira.' : 'A lixeira está vazia.'} O que você apaga fica guardado por 30 dias.</p><div class="bar"><button data-a="ir" data-v="lixeira">Abrir a lixeira</button></div></section>
<section><h2>Aparência</h2><label>Cores<select id="tm">${[['', 'Igual ao aparelho'], ['light', 'Claro'], ['dark', 'Escuro']].map(([v, r]) => `<option value="${v}"${v === tema ? ' selected' : ''}>${r}</option>`).join('')}</select></label></section>
<section><h2>Versão ${VERSAO}</h2><div class="bar"><button data-a="atualizarApp">Procurar atualização</button></div></section></div>`;
}
