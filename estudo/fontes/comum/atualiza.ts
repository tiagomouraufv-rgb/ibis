// Versão nova: a lista de arquivos fica no site do app, em versao.json.
//  - No PC, o app roda por um servidor pequeno (servidor.mjs), que baixa os arquivos, confere um por um e troca.
//  - No tablet e no celular, o app instalado do site troca sozinho; o botão só apressa.
declare const __VERSAO__: string;
declare const __SITE__: string;
export const VERSAO = __VERSAO__;
export const SITE = __SITE__;
export const NO_PC = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
/** Endereço de onde o Dr Cloud aceita este app. */
export const ENDERECO_CERTO = location.hostname === 'localhost' || SITE.startsWith(location.origin + '/');

const maisNova = (a: string, b: string) => {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
};
/** A versão que está no site, se for mais nova que esta; senão, ''. */
export async function procura(): Promise<string> {
  const r = await fetch(SITE + 'versao.json?' + Date.now(), { cache: 'no-store' });
  if (!r.ok) throw new Error('O site não respondeu (' + r.status + ').');
  const { versao } = await r.json() as { versao: string };
  return maisNova(versao, VERSAO) ? versao : '';
}
/** Instala e abre a versão nova. Os seus dados não são tocados. */
export async function instala(): Promise<void> {
  if (NO_PC) {
    const r = await fetch('/atualiza', { method: 'POST', headers: { 'X-Estudo': '1' } }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) as { ok?: boolean; erro?: string } : {};
    if (!j.ok) throw new Error(j.erro || 'O programa da janela preta não respondeu. Feche a janela, abra o iniciar.bat de novo e tente outra vez.');
  }
  const reg = await navigator.serviceWorker?.getRegistration();
  if (reg) {
    const trocou = new Promise<void>((ok) => navigator.serviceWorker.addEventListener('controllerchange', () => ok(), { once: true }));
    await reg.update();
    if (reg.installing || reg.waiting) await Promise.race([trocou, new Promise((ok) => setTimeout(ok, 20000))]);
  }
  location.reload();
}
