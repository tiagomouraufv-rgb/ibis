// Configurações: Google Drive, OpenAlex, cópias, aparência, versão e o passo a passo do Google Cloud.
import * as S from './store.js';
import * as Drive from './drive.js';
import { esc, quando, pl } from './util.js';
import { isAndroidApp } from './platform.js';

export const VERSAO = '1.7.1';
// certificado público da chave que assina os APKs deste repositório (não é segredo)
const SHA1 = '25:4D:5F:9C:E2:AB:4A:F4:60:CD:1F:AE:6B:A1:DD:72:5A:5D:15:84';
const pc = '💻 ', cel = '📱 ', web = '🌐 ';

export async function config() {
  const st = Drive.status, on = Drive.ligado(), cid = isAndroidApp ? '' : await Drive.clienteId(), n = S.lixeira().length, tema = localStorage.getItem('paperleaf-tema') || '';
  return `<div class="w sec cfg"><h1>Configurações</h1>
<section><h2>Google Drive</h2><p>${on ? st.state === 'login' ? 'Falta entrar na conta Google.' : st.state === 'error' ? 'Não deu certo da última vez: ' + esc(st.msg) : st.last ? 'Última sincronização: ' + quando(st.last) + '.' : 'Ligado.' : 'Ligue para ter a mesma biblioteca no celular, no tablet e no PC. Tudo fica na pasta “Paperleaf (sincronização)” do seu Drive.'}</p>${st.email ? `<p class="s">Conta: <b>${esc(st.email)}</b>${st.cota ? '<br>Espaço dessa conta: ' + Drive.textoCota(st.cota) + '.' : ''}</p>` : ''}
${isAndroidApp ? '' : `<label>ID do cliente do Google (versão web): o do tipo “Aplicativo da Web”<input id="cid" autocomplete="off" placeholder="1234…apps.googleusercontent.com" value="${esc(cid)}"></label>${cid && !S.cfg.clientId ? '<p class="s">Peguei o mesmo ID que você já usa no Glaux.</p>' : ''}`}
<div class="bar"><button class="pri" data-a="ligarDrive">${on ? st.state === 'login' ? 'Entrar na conta Google' : 'Sincronizar agora' : 'Entrar na conta Google e ligar'}</button>${on ? '<button data-a="trocarConta">Trocar de conta</button><button data-a="desligarDrive">Desligar neste aparelho</button>' : ''}</div>
<label>Nome deste aparelho, para o histórico de edições<input id="nome" autocomplete="off" value="${esc(S.me.name)}"></label>
<details style="margin-top:14px"><summary>Preparar o Google uma única vez (app Android)</summary><p style="margin-bottom:8px">O app Android precisa ser cadastrado no mesmo projeto do Google Cloud que você criou para o Leitor. Na versão web não é preciso: ela usa o mesmo ID do Leitor.</p><ol>
<li>${pc}No computador, abra <code>console.cloud.google.com</code> e entre com a sua conta Google.</li><li>${pc}No alto da página, confira se está escolhido o projeto do Leitor.</li><li>${pc}No menu, abra “Google Auth Platform” e depois “Clientes”.</li><li>${pc}Clique em “Criar cliente” e, em “Tipo de aplicativo”, escolha “Android”.</li><li>${pc}Nome: <code>Paperleaf</code>. Nome do pacote: <code>com.tiago.paperleaf</code></li><li>${pc}Impressão digital SHA-1: <code>${SHA1}</code></li><li>${pc}Clique em “Criar”. Não copie esse ID para a versão do computador: ela usa outro, o do tipo “Aplicativo da Web”.</li><li>${cel}No Paperleaf, volte aqui e toque em “Entrar na conta Google e ligar”. Se der erro, espere alguns minutos: o Google demora um pouco para reconhecer o cadastro.</li></ol></details></section>
<section><h2>OpenAlex</h2><p>É de lá que vêm as citações e as abas Cita e Citado por. Funciona sem chave, com um limite diário menor. A chave é grátis.</p><label>Chave do OpenAlex. Fica só neste aparelho<input id="oak" type="password" autocomplete="off" value="${esc(S.cfg.oaKey || '')}"></label><details><summary>Como pegar a chave</summary><ol><li>${web}Abra <code>openalex.org/signup</code> e crie a conta grátis.</li><li>${web}Abra “Settings” e depois “API key”.</li><li>${web}Copie a chave e cole aqui em cima.</li></ol></details></section>
<section><h2>Cópias de segurança</h2><p>O .zip traz as páginas em .md, as figuras, os áudios, as referências em .bib e o que o app usa para restaurar.</p><div class="bar"><button class="pri" data-a="copiaTudo">Baixar tudo em .zip</button><button data-a="restaurarZip">Restaurar uma cópia</button></div><p class="s" style="margin-top:10px">Para copiar só um tema, abra o tema e use “Mais”. Restaurar só acrescenta: nada do que está aqui é apagado.</p></section>
<section><h2>Lixeira</h2><p>${n ? pl(n, 'item', 'itens') + ' na lixeira.' : 'A lixeira está vazia.'} O que você apaga fica guardado por 30 dias.</p><div class="bar"><button data-a="ir" data-v="lixeira">Abrir a lixeira</button></div></section>
<section><h2>Aparência</h2><label>Cores<select id="tm">${[['', 'Igual ao aparelho'], ['light', 'Claro'], ['dark', 'Escuro']].map(([v, r]) => `<option value="${v}"${v === tema ? ' selected' : ''}>${r}</option>`).join('')}</select></label></section>
<section><h2>Versão ${VERSAO}</h2><div class="bar"><button data-a="atualizarApp">Procurar atualização</button></div></section></div>`;
}
