// Tela inicial: Curso, Biblioteca e Pessoal, com Sincronizar e Configurações embaixo. O Boox não passa por aqui.
import * as S from './store.js';
import { h, clear, icon } from './util.js';
import { openSettings } from './dialogs.js';
import { NOME, DESCR, emblema } from './partes.js';
import { pintaSync, clicaSync } from './library.js';

export class Inicio {
  constructor(app) {
    this.app = app;
    this.root = h('div.screen.inicio');
    for (const e of ['sync', 'pasta']) S.on(e, () => this.syncBtn && pintaSync(this.syncBtn));
  }
  render() {
    this.syncBtn = h('button.inibtn.syncitem', { type: 'button', onclick: () => clicaSync() });
    pintaSync(this.syncBtn);
    clear(this.root).append(h('div.inimeio',
      h('img.inilogo', { src: 'icons/glaux/logo-escuro.webp', alt: 'Glaux Alexandria', width: 900, height: 327 }),
      h('div.iniblocos', S.PARTES.map(a => h('button.bloco', { type: 'button', 'data-parte': a, onclick: () => this.app.abrirParte(a) },
        emblema(a), h('span.blocotxt', h('b', NOME[a]), h('span', DESCR[a]))))),
      h('div.inibase', this.syncBtn, h('button.inibtn', { type: 'button', onclick: () => openSettings() }, icon('gear', 20), h('span', 'Configurações')))));
  }
}
