// Capas dos temas do Curso: desenhos em linha dourada (icons/capas), sugeridos pelo título, ou uma imagem sua.
// No tema: capa = nome de um desenho, ou 'img' com a imagem em capaImg. Sem capa escolhida, vale a sugestão.
import { h, icon, modal, toast } from './util.js';
import { pickImageFile } from './notebook.js';

// nome · palavras do título, sem acento. A ordem importa: o assunto mais específico vem antes ("óptica quântica" é quântica)
const CAPAS = [
  ['orbitronica', 'Orbitrônica', /orbitron|orbital hall|momento angular orbital/],
  ['spintronica', 'Spintrônica', /spin|skyrmion|magnon/],
  ['holografia', 'Holografia', /hologra|modulador|\bslm\b|vortice optic|laguerre|luz estruturada/],
  ['pincas', 'Pinças ópticas', /pinca|tweezer|armadilha|aprisionamento/],
  ['supercondutividade', 'Supercondutividade', /supercondut|meissner|superfluid/],
  ['metamateriais', 'Metamateriais', /meta ?-?materi|metassuper|metasuper|cristais? fotonic|plasmon/],
  ['semicondutores', 'Semicondutores', /semi ?-?condut|estrutura de bandas|transistor|diodo|fotovolt|celulas? sola/],
  ['polimeros', 'Polímeros', /polimer|\bmeh|macromolec|materia mole|coloid/],
  ['nanociencia', 'Nanociência', /nano|grafen|bidimension|materiais 2d|fuleren/],
  ['biofisica', 'Biofísica', /biofis|biolog|\bdna\b|celula|medic/],
  ['relatividade', 'Relatividade', /relativ|gravita|espaco-?tempo|buracos? negro/],
  ['particulas', 'Partículas', /particula|teoria (quantica )?de campos|modelo padrao|altas energias|quark/],
  ['nuclear', 'Física nuclear', /nuclea|radioativ|radiac|fissao|fusao/],
  ['quantica', 'Mecânica quântica', /quant|schrodinger|fisica moderna/],
  ['atomica', 'Física atômica', /atom|molecul/],
  ['espectroscopia', 'Espectroscopia', /espectr|prisma|dispers|optica geometrica|absorcao|fotolumin/],
  ['fotonica', 'Lasers e fotônica', /laser|foton|fibras? optic|optoeletr/],
  ['magnetismo', 'Magnetismo', /(?<!eletro)(?<!eletro-)magnet/],
  ['optica', 'Óptica', /optic|interferen|difrac|polariza|\bluz\b/],
  ['eletromagnetismo', 'Eletromagnetismo', /eletromag|eletro-mag|eletric|eletrost|maxwell|eletrodin|fisica (iii|3)\b/],
  ['eletronica', 'Eletrônica', /eletronic|circuit|arduino|instrumenta/],
  ['estatistica', 'Física estatística', /estatist|probabil|estocast|browniano/],
  ['termodinamica', 'Termodinâmica', /termo|calor|entropi|temperatura/],
  ['fluidos', 'Fluidos', /fluid|hidro|aerodin|turbul/],
  ['ondas', 'Ondas', /ondas?\b|ondulat|acustic|vibrac|oscila|\bsom\b|fisica (ii|2)\b/],
  ['solido', 'Estado sólido', /solido|cristal|materia condensada|\brede|materiais/],
  ['astrofisica', 'Astrofísica', /astro|cosmo|estrel|galax|univers/],
  ['caos', 'Caos e computação', /caos|nao ?-?linear|computac|numeric|simula|program/],
  ['matematica', 'Métodos matemáticos', /matemat|calculo|algebra|fourier|equacoes|geometria|vetor|tensor/],
  ['experimental', 'Laboratório', /laborat|experiment|\blab\b|medidas|metrolog|pendulo/],
  ['mecanica', 'Mecânica', /mecanic|newton|lagrang|hamilton|cinemat|dinamica|gravidade|fisica (i|1|basica|geral)\b/],
  ['geral', 'Coruja do Glaux', /$^/],
];
const limpo = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const acha = t => { const s = limpo(t), c = CAPAS.find(x => x[2].test(s)); return c && c[0]; };
export const sugerida = (nome, resumo) => acha(nome) || acha(resumo) || 'geral';
const nomeDe = id => CAPAS.find(x => x[0] === id)[1];
const existe = id => CAPAS.some(x => x[0] === id);
const src = id => 'icons/capas/' + id + '.svg';

export function capaDe(p) {
  const minha = p.capa === 'img' && p.capaImg;
  return h('div.t-capa' + (minha ? '.foto' : ''), h('img', { src: minha || src(existe(p.capa) ? p.capa : sugerida(p.name, p.resumo)), alt: '', draggable: 'false' }));
}

// imagem do aparelho: reduzida, para ir junto com o tema na sincronização
async function reduz(f) {
  const b = await createImageBitmap(f), k = Math.min(1, 1200 / b.width, 900 / b.height), c = h('canvas');
  c.width = Math.round(b.width * k); c.height = Math.round(b.height * k);
  const x = c.getContext('2d'); x.fillStyle = '#0F253A'; x.fillRect(0, 0, c.width, c.height); x.drawImage(b, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', .8);
}

// janela de escolha. t: { name, resumo, capa, capaImg } · pronto({ capa, capaImg }): capa vazia volta para a sugestão
export function escolherCapa(t, pronto) {
  const sug = sugerida(t.name, t.resumo), auto = !(existe(t.capa) || (t.capa === 'img' && t.capaImg));
  const usa = o => { m.close(); pronto(o); };
  const cartao = (img, nome, ativa, o, cls = '') => h('button.t-op' + cls, { type: 'button', 'aria-pressed': String(ativa), onclick: () => usa(o) }, h('img', { src: img, alt: '', loading: 'lazy', draggable: 'false' }), h('span', nome));
  const m = modal('Capa do tema', h('div',
    h('div.t-ops', cartao(src(sug), 'Pelo título: ' + nomeDe(sug), auto, {}, '.sug'),
      t.capaImg ? cartao(t.capaImg, 'Sua imagem', t.capa === 'img', { capa: 'img', capaImg: t.capaImg }) : null,
      h('button.t-op.t-minha', { type: 'button', onclick: async () => {
        const f = await pickImageFile(); if (!f) return;
        try { usa({ capa: 'img', capaImg: await reduz(f) }); } catch (e) { toast('Não foi possível abrir esta imagem.'); }
      } }, icon('image', 26), h('span', t.capaImg ? 'Trocar a sua imagem' : 'Usar uma imagem sua'))),
    h('div.flabel', 'TODAS AS CAPAS'),
    h('div.t-ops', CAPAS.map(([id, n]) => cartao(src(id), n, !auto && t.capa === id, { capa: id })))), [], { wide: true });
}
