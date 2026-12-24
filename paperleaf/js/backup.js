// Cópias: cada página em .md (ou .zip com as figuras), um tema em .zip, tudo em .zip, e a restauração.
import { zipSync, unzipSync, Zip, ZipDeflate, strToU8, strFromU8 } from '../vendor/fflate.js';
import * as S from './store.js';
import { safeName, dia, norm, tempo } from './util.js';
import { rotaDe } from './links.js';
import { equacoes, nomesDe } from './md.js';

const ext = t => /jpe?g/.test(t) ? 'jpg' : /webp/.test(t) ? 'webp' : /gif/.test(t) ? 'gif' : /html/.test(t) ? 'html' : /mpeg|mp3/.test(t) ? 'mp3' : /wav/.test(t) ? 'wav' : /svg/.test(t) ? 'svg' : /png/.test(t) ? 'png' : /mp4/.test(t) ? 'm4a' : /ogg/.test(t) ? 'ogg' : /webm/.test(t) ? 'webm' : /pdf/.test(t) ? 'pdf' : 'bin';
const val = d => [d.v, d.u].filter(Boolean).join(' ');
const cell = x => String(x ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');

// nomes dos arquivos de figura e de áudio usados num .md; "up" = pastas acima até a raiz do .zip
function ctx(up = '') {
  const arq = new Map(), nomes = new Set(), ex = new Map();
  const por = (b, pasta, base) => {
    if (!arq.has(b)) { let n = safeName(base, 60).replace(/ /g, '-'), k = n, i = 2; while (nomes.has(k)) k = n + '-' + i++; nomes.add(k); arq.set(b, pasta + '/' + k); }
    return arq.get(b);
  };
  return { arq, up, fig: f => por(f.b, 'figuras', S.autoresCurto(S.get(f.art) || {}) + ' ' + (S.get(f.art)?.y || '') + ' ' + f.n), som: n => por(n.voz.b, 'audios', n.t),
    // o arquivo suplementar guarda o nome e a extensão que ele já tinha
    ex, sup: s => { const e = (s.arq || '').match(/\.(\w{1,5})$/); ex.set(s.b, e ? '.' + e[1].toLowerCase() : ''); if (arq.get(s.b)?.startsWith('figuras/')) return arq.get(s.b); return por(s.b, 'suplementar', S.autoresCurto(S.get(s.art) || {}) + ' ' + (S.get(s.art)?.y || '') + ' ' + s.n) + ex.get(s.b); }, img: (b, l) => por(b, 'figuras', l || 'imagem'), aud: (b, l) => por(b, 'audios', l || 'audio'), html: (b, l) => por(b, 'html', l || 'pagina') };
}
// troca as marcas internas (fig:, dado:) por texto e caminho que qualquer programa entende
// as equações citadas saem com o número já escrito, que qualquer programa entende
const numerado = t => { const L = equacoes(t), N = nomesDe(L); if (!L.length) return t; let r = '', p = 0; for (const e of L) { r += t.slice(p, e.at) + (/\s$/.test(t.slice(0, e.at)) ? '' : ' ') + '\\tag{' + e.n + '} '; p = e.at; } r += t.slice(p); return r.replace(/\\label\{[^}\n]+\}/g, '').replace(/\\eqn(?![a-z])/g, '').replace(/\\eqref\{([^}\n]+)\}/g, (m, k) => '(' + (N[k] || '?') + ')').replace(/\\ref\{([^}\n]+)\}/g, (m, k) => N[k] || '?'); };
const externo = (md, c) => numerado(String(md || ''))
  .replace(/!\[([^\]]*)\]\(fig:([\w-]+)\)/g, (m, l, id) => { const f = S.get(id); return f?.b ? `![${l || f.n}](${c.up}${c.fig(f)}.EXT:${f.b})\n*${f.n}${f.p ? ', ' + S.pgn(f) : ''}. ${cell(f.cap)}*` : `(${l || 'figura apagada'})`; })
  .replace(/!\[([^\]]*)\]\(img:([\w-]+)\)/g, (m, l, b) => `![${l}](${c.up}${c.img(b, l)}.EXT:${b})`)
  .replace(/!\[([^\]]*)\]\((audio|html):([\w-]+)\)/g, (m, l, k, b) => `[${l || (k === 'audio' ? 'Áudio' : 'Página HTML')}](${c.up}${c[k === 'audio' ? 'aud' : 'html'](b, l)}.EXT:${b})`)
  .replace(/(!?\[[^\]]*\]\()(paperleaf:\/\/[^)\s]+)\)/g, (m, a, u) => { const [k, i] = rotaDe(u).split('?')[0].split('/'), r = S.get(i); return r?.doi ? `${a}https://doi.org/${r.doi})` : m; })
  .replace(/\[([^\]]*)\]\(dado:([\w-]+)\)/g, (m, l, id) => { const d = S.get(id); return d && !d.z ? `${val(d) || l} (${S.cita(d)})` : l; });
const figMd = (f, c) => `### ${f.n}${f.p ? ', ' + S.pgn(f) : ''}\n\n${f.b ? `![${cell(f.n)}](${c.up}${c.fig(f)}.EXT:${f.b})\n\n` : ''}${f.cap || ''}\n${f.tec && S.vivo(f.tec) ? '\nTécnica: ' + S.get(f.tec).t + '\n' : ''}${f.tags?.length ? '\nEtiquetas: ' + f.tags.join(', ') + '\n' : ''}${f.note ? '\n> ' + f.note.replace(/\n/g, '\n> ') + '\n' : ''}`;
const somMd = (n, c) => n.voz ? `[Nota de voz, ${tempo(n.voz.dur)}](${c.up}${c.som(n)}.EXT:${n.voz.b})\n\n` : '';
const pits = em => { const P = S.posts().filter(p => p.em === em); return P.length ? '## Post-its\n\n' + P.map(p => '> ' + p.x.replace(/\n/g, '\n> ')).join('\n\n') + '\n\n' : ''; };
const tabela = (D, comArt) => `| Grandeza | Valor | Condição | ${comArt ? 'Artigo' : 'Página'} |\n|---|---|---|---|\n` + D.map(d => `| ${cell(d.g || 'A completar')} | ${cell(val(d))} | ${cell(d.c)} | ${comArt ? cell(S.cita(d)) : cell(S.doSup(d) ? S.pgn(d) : d.p)} |`).join('\n') + '\n\n';

function mdArt(id, c) {
  const a = S.get(id), h = S.oa(id), D = S.dadosDe(id), U = S.tecsDe(id), F = S.figsDe(id).filter(f => !f.auto), Q = S.trechosDe(id), N = S.notas().filter(n => n.arts.includes(id) && !S.ehComentario(n)), C = S.comentariosDe(id), K = S.citasDe(id), L = S.laters().filter(l => l.art === id);
  let s = `# ${a.t}\n\n${S.autores(a)}\n\n${[a.j && `*${a.j}*`, a.vol && a.vol + (a.num ? `(${a.num})` : ''), a.pp, a.y].filter(Boolean).join(', ')}\n\n`;
  if (a.doi) s += `DOI: [${a.doi}](https://doi.org/${a.doi})\n\n`;
  if (h) s += `Citações: ${h.c} (em ${dia(h.at)})\n\n`;
  const T = S.temasDe(id); if (T.length) s += 'Temas: ' + T.map(S.path).join('; ') + '\n\n';
  if (a.brief) s += '## Nota breve\n\n' + a.brief + '\n\n';
  s += pits('art:' + id);
  if (a.carta && (a.carta.md || a.carta.im?.length)) s += '## Cover letter\n\n' + (a.carta.md ? externo(a.carta.md, c) + '\n\n' : '') + (a.carta.im || []).map(x => `![${cell(x.n)}](${c.up}${c.img(x.b, 'cover letter ' + S.autoresCurto(a) + ' ' + (a.y || '') + ' ' + x.n)}.EXT:${x.b})\n\n`).join('');
  if (a.abs) s += '## Abstract\n\n' + a.abs + '\n\n';
  if (K.length) s += '## Citações-chave\n\n' + K.map(d => `> ${d.q.replace(/\n/g, '\n> ')}\n\n${d.p ? S.pgn(d) + '\n\n' : ''}`).join('');
  if (D.length) s += '## Dados-chave\n\n' + tabela(D);
  if (U.length) s += '## Técnicas experimentais\n\n' + U.map(u => `- **${u.tec.t}**${u.c || u.p ? ': ' + [u.c, u.p && 'p. ' + u.p].filter(Boolean).join(', ') : ''}`).join('\n') + '\n\n';
  if (N.length) s += '## Notas\n\n' + N.map(n => `### ${n.t}\n\n${n.arts.length > 1 ? `*${n.rel || 'Liga'}: ${n.arts.filter(x => x !== id).map(x => S.get(x).t).join('; ')}*\n\n` : ''}${somMd(n, c)}${externo(n.md, c)}\n\n`).join('');
  if (C.length) s += '## Comentários feitos no Leitor\n\n' + C.map(n => `### ${n.t}${n.p ? ', ' + S.pgn(n) : ''}\n\n${n.q ? '> ' + n.q.replace(/\n/g, '\n> ') + '\n\n' : ''}${somMd(n, c)}${externo(n.md, c)}\n\n`).join('');
  if (F.length) s += '## Gráficos\n\n' + F.map(f => figMd(f, c)).join('\n') + '\n';
  if (Q.length) s += '## Trechos\n\n' + S.CATS.map(([k, nome]) => [nome, Q.filter(q => (S.CATS.some(c => c[0] === q.cat) ? q.cat : '') === k)]).filter(x => x[1].length).map(([nome, L]) => `### ${nome}\n\n` + L.map(q => `> ${q.x}\n\n${S.pgn(q)}${q.note ? (q.p ? '. ' : '') + q.note : ''}\n\n`).join('')).join('');
  const W = S.supDe(id); if (W.length) s += '## Material suplementar\n\n' + W.map(x => `- [${cell(x.n)}](${(p => encodeURI(c.up + p) + (p.startsWith('figuras/') ? '.EXT:' + x.b : ''))(c.sup(x))})`).join('\n') + '\n\n';
  if (L.length) s += '## Ler depois\n\n' + L.map(l => `- ${l.t}${l.doi ? ` (https://doi.org/${l.doi})` : ''}`).join('\n') + '\n';
  return s;
}
const livroMd = (l = {}) => `*${[l.t, l.au && String(l.au).replace(/\s*;\s*/g, ', '), l.ed && (/ed/i.test(l.ed) ? l.ed : l.ed + 'ª ed.'), l.pub, l.y, l.isbn && 'ISBN ' + l.isbn, S.parteLivro(l)].filter(Boolean).join('. ')}*\n\n`;
const mdDoTema = (id, c) => { const n = S.get(id); return `# ${n.t}\n\nTema: ${S.path(S.get(n.tema))}\n\n${n.livro ? livroMd(n.livro) : ''}${externo(n.md, c)}\n`; };
function mdTema(id, c) {
  const t = S.get(id), A = S.artsDoTema(t), D = S.dados().filter(d => A.includes(d.art)).sort((a, b) => norm(a.g).localeCompare(norm(b.g)));
  return `# ${S.path(t)}\n\n${pits('tema:' + id)}${externo(t.md, c)}\n\n${S.auxDe(id).length ? '## Notas auxiliares\n\n' + S.auxDe(id).map(n => `### ${n.t}\n\n${externo(n.md, c)}\n\n`).join('') : ''}${S.livDe(id).length ? '## Notas de livro\n\n' + S.livDe(id).map(n => `### ${n.t}\n\n${livroMd(n.livro)}${externo(n.md, c)}\n\n`).join('') : ''}${D.length ? '## Dados-chave lado a lado\n\n' + tabela(D, true) : ''}${A.length ? '## Artigos\n\n' + A.map(i => { const a = S.get(i); return `- ${S.autoresCurto(a)}${a.y ? ', ' + a.y : ''}. ${a.t}${a.doi ? `. https://doi.org/${a.doi}` : ''}`; }).join('\n') + '\n' : ''}`;
}
function mdTec(id, c) {
  const t = S.get(id), U = S.usosDe(id);
  return `# ${t.t}\n\n${pits('tec:' + id)}${externo(t.md, c)}\n\n${U.length ? '## Artigos que usam\n\n' + U.map(u => `- ${S.get(u.art).t}${u.c || u.p ? ' (' + [u.c, u.p && 'p. ' + u.p].filter(Boolean).join(', ') + ')' : ''}`).join('\n') + '\n' : ''}`;
}
const mdNota = (id, c) => { const n = S.get(id); return `# ${n.t}\n\n${n.arts.map(a => '*' + S.get(a).t + '*' + (S.get(a).doi ? ` DOI: [${S.get(a).doi}](https://doi.org/${S.get(a).doi})` : '')).join('\n')}\n\n${somMd(n, c)}${externo(n.md, c)}\n`; };
const FAZ = { art: mdArt, tema: mdTema, tec: mdTec, nota: mdNota, aux: mdDoTema, liv: mdDoTema };
const lf = s => s.replace(/\n{3,}/g, '\n\n').trim() + '\n';

// põe a extensão certa e devolve os arquivos citados
async function anexos(c, textos) {
  const out = {}, e = {};
  for (const [b, n] of c.arq) {
    const x = await S.getBlob(b);
    if (n.startsWith('suplementar/')) { if (x) out[n + (c.ex.get(b) || '')] = x; continue; }      // pode ser grande: entra direto do banco
    e[b] = x ? ext(x.type) : 'bin'; if (x) out[n + '.' + e[b]] = new Uint8Array(await x.arrayBuffer()); }
  const troca = s => s.replace(/\.EXT:([\w-]+)/g, (m, b) => '.' + (e[b] || 'bin'));
  return { out, textos: Object.fromEntries(Object.entries(textos).map(([k, v]) => [k, troca(v)])) };
}
const nomePag = r => safeName(r.k === 'art' ? S.autoresCurto(r) + ' ' + (r.y || '') + ' ' + r.t : r.k === 'tema' ? S.path(r).replace(/ \/ /g, ' - ') : r.t);
export async function paginaMd(id) {
  const r = S.get(id), c = ctx(), { textos } = await anexos(c, { x: lf(FAZ[r.k](id, c)) });
  return { name: nomePag(r) + '.md', blob: new Blob([textos.x], { type: 'text/markdown' }), figuras: c.arq.size };
}
export async function paginaZip(id) {
  const r = S.get(id), c = ctx(), { out, textos } = await anexos(c, { x: lf(FAZ[r.k](id, c)) }), n = nomePag(r);
  return zip(n + '.zip', { [n + '.md']: strToU8(textos.x), ...out });
}
const STORE = /\.(gif|mp3|png|jpe?g|webp|m4a|ogg|webm|mp4|m4v|mov|mkv|avi|wmv|pdf)$/i;
const zipMem = (name, files) => ({ name, blob: new Blob([zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, [v, { level: STORE.test(k) ? 0 : 6 }]])))], { type: 'application/zip' }) });

// com vídeos e PDFs suplementares, o .zip é montado aos pedaços para não encher a memória
async function zip(name, files) {
  if (!Object.values(files).some(v => v instanceof Blob)) return zipMem(name, files);
  const partes = []; let buf = [], n = 0, erro = null;
  const z = new Zip((e, d) => { if (e) { erro = e; return; } buf.push(d); n += d.length; if (n > 8e6) { partes.push(new Blob(buf)); buf = []; n = 0; } });
  for (const [k, v] of Object.entries(files)) {
    const f = new ZipDeflate(k, { level: STORE.test(k) ? 0 : 6 }); z.add(f);
    if (v instanceof Blob) for (let i = 0; i < v.size || !i; i += 4e6) f.push(new Uint8Array(await v.slice(i, i + 4e6).arrayBuffer()), i + 4e6 >= v.size);
    else f.push(v, true);
    if (erro) throw erro;
  }
  z.end(); if (erro) throw erro;
  return { name, blob: new Blob([...partes, ...buf], { type: 'application/zip' }) };
}

// ---------- referências ----------
export function bib(ids) {
  const usados = new Set();
  const tex = s => String(s || '').replace(/([&%#_])/g, '\\$1');
  return ids.map(S.get).map(a => {
    const f = a.au?.[0], base = (norm(typeof f === 'string' ? f : f?.f || 'autor').replace(/[^a-z]/g, '') || 'autor') + (a.y || ''); let k = base, i = 0;
    while (usados.has(k)) k = base + 'bcdefghijklmnopqrstuvwxyz'[i++]; usados.add(k);
    const c = [['title', `{${tex(a.t)}}`], ['author', (a.au || []).map(x => typeof x === 'string' ? x : x.g ? x.f + ', ' + x.g : x.f).map(tex).join(' and ')], ['journal', tex(a.j)], ['year', a.y], ['volume', a.vol], ['number', a.num], ['pages', String(a.pp || '').replace(/(\d)[-–](\d)/g, '$1--$2')], ['doi', a.doi]];
    return `@article{${k},\n${c.filter(x => x[1]).map(([n, v]) => `  ${n} = {${v}}`).join(',\n')}\n}`;
  }).join('\n\n') + '\n';
}

// ---------- tudo ou um tema ----------
const LEIA = `Cópia do Paperleaf

- artigos, temas, tecnicas: as páginas em Markdown (.md), com fórmulas LaTeX. Abrem no Obsidian, no VS Code ou em qualquer editor.
- figuras, audios, suplementar: os arquivos citados nas páginas.
- referencias.bib: as referências para o LaTeX, Zotero ou Mendeley.
- paperleaf-dados: o que o app usa para restaurar. Não mude os arquivos desta pasta.

Para restaurar: Paperleaf, Configurações, “Restaurar uma cópia”, e escolha este .zip. Restaurar só acrescenta: nada do que está no app é apagado.
`;
export async function copiaZip(temaId) {
  const t = temaId && S.get(temaId), A = t ? S.artsDoTema(t) : S.arts().map(a => a.id), TM = t ? S.fam(t) : S.temas(), sA = new Set(A);
  const TC = S.tecs().filter(x => !t || S.usosDe(x.id).some(u => sA.has(u.art)));
  const c = ctx('../'), P = {}, vistos = new Set();
  const por = (pasta, r) => { let n = pasta + '/' + nomePag(r), k = n, i = 2; while (vistos.has(norm(k))) k = n + ' (' + i++ + ')'; vistos.add(norm(k)); P[k + '.md'] = lf(FAZ[r.k](r.id, c)); };
  A.map(S.get).forEach(a => por('artigos', a)); TM.forEach(x => por('temas', x)); TC.forEach(x => por('tecnicas', x));
  const { out, textos } = await anexos(c, P), files = { 'LEIA-ME.txt': strToU8(LEIA), 'referencias.bib': strToU8(bib(A)), ...out };
  for (const k in textos) files[k] = strToU8(textos[k]);
  // o que o app precisa para voltar igual
  const ids = new Set([...A, ...TM.map(x => x.id), ...TC.map(x => x.id)]);
  if (t) for (let p = t.pai && S.get(t.pai); p; p = p.pai && S.get(p.pai)) ids.add(p.id);
  const meu = r => !t || ids.has(r.id) || (r.tema && ids.has(r.tema)) || (r.art && sA.has(r.art)) || (r.k === 'nota' && r.arts.some(a => sA.has(a))) || (r.k === 'post' && ids.has(r.em.split(':')[1])) || (r.k === 'later' && sA.has(r.art));
  const recs = [...S.R.values()].filter(r => !r.z && r.k !== 'dev' && meu(r)), rid = new Set(recs.map(r => r.id)), hist = [...S.H.values()].filter(h => rid.has(h.rec));
  files['paperleaf-dados/dados.json'] = strToU8(JSON.stringify({ app: 'Paperleaf', v: 1, em: new Date().toISOString(), tema: t ? S.path(t) : undefined, recs, hist }));
  const bl = new Set(); for (const r of [...recs, ...hist.map(h => h.v)]) for (const b of S.blobsDe(r)) bl.add(b);
  const tipos = {};
  // o arquivo suplementar já está na pasta dele: não vai duas vezes
  const onde = {}; for (const [b, n] of c.arq) if (n.startsWith('suplementar/') && files[n + (c.ex.get(b) || '')]) onde[b] = n + (c.ex.get(b) || '');
  files['paperleaf-dados/onde.json'] = strToU8(JSON.stringify(onde));
  for (const b of bl) { const x = await S.getBlob(b); if (x && onde[b]) tipos[b] = x.type; else if (x) { files['paperleaf-dados/blobs/' + b] = new Uint8Array(await x.arrayBuffer()); tipos[b] = x.type; } }
  files['paperleaf-dados/tipos.json'] = strToU8(JSON.stringify(tipos));
  return { ...await zip(`Paperleaf ${t ? nomePag(t) : 'tudo'} ${new Date().toISOString().slice(0, 10)}.zip`, files), artigos: A.length };
}
export async function restaurarZip(file) {
  let z; try { z = unzipSync(new Uint8Array(await file.arrayBuffer())); } catch (e) { throw new Error('este arquivo não é um .zip válido.'); }
  const raiz = Object.keys(z).find(k => k.endsWith('paperleaf-dados/dados.json')); if (!raiz) throw new Error('este .zip não é uma cópia do Paperleaf.');
  const pre = raiz.slice(0, -'dados.json'.length), d = JSON.parse(strFromU8(z[raiz])), tipos = z[pre + 'tipos.json'] ? JSON.parse(strFromU8(z[pre + 'tipos.json'])) : {};
  if (d.app !== 'Paperleaf' || !Array.isArray(d.recs)) throw new Error('este .zip não é uma cópia do Paperleaf.');
  for (const k in z) if (k.startsWith(pre + 'blobs/')) { const id = k.slice((pre + 'blobs/').length); if (/^[\w-]+$/.test(id) && !(await S.getBlob(id))) await S.putBlob(new Blob([z[k]], { type: tipos[id] || '' }), id); }
  const onde = z[pre + 'onde.json'] ? JSON.parse(strFromU8(z[pre + 'onde.json'])) : {}, base = pre.slice(0, -'paperleaf-dados/'.length);
  for (const id in onde) { const x = z[base + onde[id]]; if (x && /^[\w-]+$/.test(id) && !(await S.getBlob(id))) await S.putBlob(new Blob([x], { type: tipos[id] || '' }), id); }
  // o que já não existe aqui volta; o que existe só muda se a cópia for mais nova
  const voltam = d.recs.filter(r => { const o = S.get(r.id); return r.id && r.k && (!o || o.z); });
  await S.saveMany(voltam);
  const n = await S.receber(d.recs.filter(r => !voltam.includes(r)), d.hist);
  return voltam.length + n;
}
// figuras preparadas pelo Claude: imagens soltas ou .zip com figuras.json
export async function lerFiguras(files) {
  const F = [], img = n => /\.(png|jpe?g|webp|gif)$/i.test(n), tipo = n => /png$/i.test(n) ? 'image/png' : /webp$/i.test(n) ? 'image/webp' : /gif$/i.test(n) ? 'image/gif' : 'image/jpeg';
  const num = n => { const m = n.match(/fig(?:ura|ure)?[\s._-]*(s?\d+)/i) || n.match(/(s?\d+)/i); return m ? 'Fig. ' + m[1].toUpperCase() : 'Figura'; };
  for (const f of files) {
    if (img(f.name) || f.type.startsWith('image/')) { F.push({ n: num(f.name), cap: '', p: '', blob: f }); continue; }
    if (!/\.zip$/i.test(f.name)) continue;
    const z = unzipSync(new Uint8Array(await f.arrayBuffer())), jk = Object.keys(z).find(k => /figuras\.json$/i.test(k) && !k.startsWith('__MACOSX'));
    let L = []; if (jk) { try { const j = JSON.parse(strFromU8(z[jk])); L = Array.isArray(j) ? j : j.figuras || []; } catch (e) { throw new Error('o figuras.json deste .zip está com erro.'); } }
    for (const k of Object.keys(z)) {
      if (!img(k) || k.startsWith('__MACOSX')) continue;
      const nome = k.split('/').pop(), i = L.find(x => String(x.arquivo || '').split('/').pop() === nome) || {};
      F.push({ n: i.numero ? 'Fig. ' + S.nkey(i.numero).toUpperCase() : num(nome), cap: i.legenda || '', p: i.pagina ? String(i.pagina) : '', blob: new Blob([z[k]], { type: tipo(k) }) });
    }
  }
  return F;
}
export const PEDIDO_CLAUDE = `Vou anexar o PDF de um artigo científico. Recorte cada figura e devolva um único arquivo .zip com:
1. uma imagem PNG por figura, em boa resolução, com o nome fig1.png, fig2.png… (figS1.png para as do material suplementar);
2. um arquivo figuras.json com uma lista, um item por figura, com os campos "arquivo", "numero", "pagina" e "legenda". A legenda deve ser copiada do artigo, completa e no idioma original, com as fórmulas em LaTeX entre $ e $.
Não invente nada: se não conseguir recortar uma figura, diga qual foi.`;
