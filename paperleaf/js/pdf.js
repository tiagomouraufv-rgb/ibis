// Transforma as páginas de um PDF pequeno (a cover letter) em imagens, para abrir igual em todos os aparelhos.
// O pdf.js é o mesmo do Leitor e só é carregado quando você escolhe um PDF.
const VEND = new URL('../vendor/pdfjs/', import.meta.url).href;
export const MAX = 20;

// devolve { paginas: [Blob], texto, total }; "andou(i, n)" avisa o progresso
export async function paginasDoPdf(file, andou) {
  const L = await import('../vendor/pdfjs/pdf.min.mjs');
  L.GlobalWorkerOptions.workerSrc = VEND + 'pdf.worker.min.mjs';
  const tarefa = L.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false, standardFontDataUrl: VEND + 'standard_fonts/' });
  try {
    const pdf = await tarefa.promise.catch(e => { throw new Error(e.name === 'PasswordException' ? 'este PDF tem senha.' : 'não consegui abrir este PDF.'); });
    const n = Math.min(pdf.numPages, MAX), paginas = [], texto = [];
    for (let i = 1; i <= n; i++) {
      andou?.(i, n);
      const p = await pdf.getPage(i), v1 = p.getViewport({ scale: 1 }), vp = p.getViewport({ scale: 1600 / Math.max(v1.width, v1.height * 0.7) });
      const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
      await p.render({ canvasContext: g, viewport: vp }).promise;
      const b = await new Promise(r => c.toBlob(r, 'image/webp', 0.88)); if (!b) throw new Error('faltou memória para ler a página ' + i + '.');
      paginas.push(b); texto.push((await p.getTextContent()).items.map(x => x.str + (x.hasEOL ? ' ' : '')).join('')); c.width = c.height = 0;
    }
    return { paginas, texto: texto.join(' ').replace(/\s+/g, ' ').trim().slice(0, 20000), total: pdf.numPages };
  } finally { tarefa.destroy(); }
}
