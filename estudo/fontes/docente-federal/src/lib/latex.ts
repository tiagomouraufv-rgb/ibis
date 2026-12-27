import { marked, type Token, type Tokens } from 'marked';
import JSZip from 'jszip';
import type { Section } from '../types';

const ESC: Record<string, string> = {
  '\\': '\\textbackslash{}', '&': '\\&', '%': '\\%', '$': '\\$', '#': '\\#', '_': '\\_',
  '{': '\\{', '}': '\\}', '~': '\\textasciitilde{}', '^': '\\textasciicircum{}',
};
export const escapeLatex = (s: string) => s.replace(/[\\&%$#_{}~^]/g, (c) => ESC[c]);

interface Ctx { maths: string[]; figs: Map<string, { legenda: string; file: string; largura?: string }> ; headingBase: number; macros: Record<string, string> }

const MATH_RE = /\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g;

function protectMath(md: string, ctx: Ctx): string {
  return md.replace(MATH_RE, (_m, block, inline) => {
    const i = ctx.maths.length;
    ctx.maths.push(block != null ? `\\[\n${block.trim()}\n\\]` : `$${inline}$`);
    return `@@MATH${i}@@`;
  });
}
const restoreMath = (s: string, ctx: Ctx) => s.replace(/@@MATH(\d+)@@/g, (_m, i) => ctx.maths[Number(i)]);

function inline(tokens: Token[] | undefined, ctx: Ctx): string {
  if (!tokens) return '';
  return tokens.map((t) => {
    switch (t.type) {
      case 'text': {
        const tt = t as Tokens.Text;
        return tt.tokens ? inline(tt.tokens, ctx) : citeAndMacro(escapeKeepMarkers(tt.text), ctx);
      }
      case 'escape': return escapeLatex((t as Tokens.Escape).text);
      case 'strong': return `\\textbf{${inline((t as Tokens.Strong).tokens, ctx)}}`;
      case 'em': return `\\emph{${inline((t as Tokens.Em).tokens, ctx)}}`;
      case 'codespan': return `\\texttt{${escapeLatex((t as Tokens.Codespan).text)}}`;
      case 'br': return '\\\\\n';
      case 'link': return `\\href{${(t as Tokens.Link).href}}{${inline((t as Tokens.Link).tokens, ctx)}}`;
      case 'image': {
        const im = t as Tokens.Image;
        const m = /^fig:(.+)$/.exec(im.href);
        if (m) {
          const f = ctx.figs.get(m[1]);
          if (f) return figureEnv(f.file, im.text || f.legenda, m[1], f.largura);
        }
        return `[figura: ${escapeLatex(im.text)}]`;
      }
      default: return escapeLatex((t as { raw: string }).raw ?? '');
    }
  }).join('');
}

// protege marcadores [@chave] e [[macro]] antes de escapar o texto
function escapeKeepMarkers(text: string): string {
  const parts = text.split(/(\[@[^\]]+\]|\[\[[^\]]+\]\])/g);
  return parts.map((p) => (/^\[@|^\[\[/.test(p) ? p : escapeLatex(p))).join('');
}
function citeAndMacro(s: string, ctx: Ctx): string {
  return s
    .replace(/\[@([^\]]+)\]/g, (_m, k: string) => `\\cite{${k.split(/[;,]\s*@?/).map((x) => x.replace(/^@/, '').trim()).join(',')}}`)
    .replace(/\[\[([^\]]+)\]\]/g, (_m, name: string) => (name in ctx.macros ? `\\${name}{}` : `\\${name}{}`));
}

function figureEnv(file: string, caption: string, id: string, width = '0.8\\linewidth'): string {
  return `\n\\begin{figure}[htbp]\n  \\centering\n  \\includegraphics[width=${width}]{figuras/${file}}\n  \\caption{${escapeLatex(caption)}}\n  \\label{fig:${id}}\n\\end{figure}\n`;
}

const HEAD = ['chapter', 'section', 'subsection', 'subsubsection', 'paragraph'];

function blocks(tokens: Token[], ctx: Ctx): string {
  const out: string[] = [];
  for (const t of tokens) {
    switch (t.type) {
      case 'heading': {
        const h = t as Tokens.Heading;
        const lvl = Math.min(HEAD.length - 1, ctx.headingBase + h.depth - 1);
        out.push(`\\${HEAD[lvl]}{${inline(h.tokens, ctx)}}\n`);
        break;
      }
      case 'paragraph': out.push(inline((t as Tokens.Paragraph).tokens, ctx) + '\n'); break;
      case 'list': {
        const l = t as Tokens.List;
        const env = l.ordered ? 'enumerate' : 'itemize';
        out.push(`\\begin{${env}}\n${l.items.map((i) => `  \\item ${blocks(i.tokens, ctx).trim()}`).join('\n')}\n\\end{${env}}\n`);
        break;
      }
      case 'blockquote': out.push(`\\begin{quote}\n${blocks((t as Tokens.Blockquote).tokens, ctx).trim()}\n\\end{quote}\n`); break;
      case 'code': out.push(`\\begin{verbatim}\n${(t as Tokens.Code).text}\n\\end{verbatim}\n`); break;
      case 'text': { const tt = t as Tokens.Text; out.push(tt.tokens ? inline(tt.tokens, ctx) : escapeLatex(tt.text)); break; }
      case 'hr': out.push('\\bigskip\\hrule\\bigskip\n'); break;
      case 'table': {
        const tb = t as Tokens.Table;
        const cols = 'l'.repeat(tb.header.length);
        const row = (cells: Tokens.TableCell[]) => cells.map((c) => inline(c.tokens, ctx)).join(' & ') + ' \\\\';
        out.push(`\\begin{center}\\begin{tabular}{${cols}}\\hline\n${row(tb.header)}\\hline\n${tb.rows.map(row).join('\n')}\n\\hline\\end{tabular}\\end{center}\n`);
        break;
      }
      case 'space': break;
      default: out.push(escapeLatex((t as { raw: string }).raw ?? ''));
    }
  }
  return out.join('\n');
}

export interface FigureFile { id: string; legenda: string; file: string; largura?: string }

/** Markdown (com $math$, [@cite], [[macro]], ![cap](fig:ID)) → LaTeX. Não compila. */
export function mdToLatex(md: string, opts: { headingBase?: number; figures?: FigureFile[]; macros?: Record<string, string> } = {}): string {
  const ctx: Ctx = {
    maths: [], headingBase: opts.headingBase ?? 1, macros: opts.macros ?? {},
    figs: new Map((opts.figures ?? []).map((f) => [f.id, { legenda: f.legenda, file: f.file, largura: f.largura }])),
  };
  const protectedMd = protectMath(md, ctx);
  const toks = marked.lexer(protectedMd);
  return restoreMath(blocks(toks, ctx), ctx).replace(/\n{3,}/g, '\n\n').trim() + '\n';
}

export const estimatePages = (words: number, figures: number) => Math.max(0, Math.round((words / 450 + figures * 0.3) * 10) / 10);
export const countWords = (md: string) => (md.match(/\S+/g) ?? []).length;

export interface LatexInput {
  title: string; author: string; mode: 'chapter' | 'section'; macros: Record<string, string>; bib: string;
  sections: (Section & { figureFiles?: Record<string, { name: string; blob: Blob }> })[];
}
const slugify = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'secao';

/** Monta o pacote .tex (main, config, secoes/, figuras/, referencias.bib, README). */
export async function buildLatexZip(inp: LatexInput): Promise<{ blob: Blob; files: string[]; pages: number }> {
  const zip = new JSZip();
  const base = inp.mode === 'chapter' ? 0 : 1;
  const names: string[] = [];
  let words = 0, figs = 0;
  inp.sections.forEach((s, i) => {
    const name = `${String(i + 1).padStart(2, '0')}_${slugify(s.title)}`;
    names.push(name);
    const figFiles: FigureFile[] = s.figures.map((f) => ({ id: f.id, legenda: f.legenda, largura: f.largura, file: inp.sections[i].figureFiles?.[f.id]?.name ?? `${f.id}.png` }));
    s.figures.forEach((f) => { const ff = s.figureFiles?.[f.id]; if (ff) zip.file(`figuras/${ff.name}`, ff.blob); });
    words += countWords(s.body); figs += s.figures.length;
    const heading = `\\${base === 0 ? 'chapter' : 'section'}{${escapeLatex(s.title)}}\n\n`;
    zip.file(`secoes/${name}.tex`, heading + mdToLatex(s.body, { headingBase: base + 1, figures: figFiles, macros: inp.macros }));
  });
  const macros = Object.entries(inp.macros).map(([k, v]) => `\\newcommand{\\${k}}{${v}}`).join('\n');
  zip.file('config.tex', `% Pacotes e macros\n\\usepackage[utf8]{inputenc}\n\\usepackage[T1]{fontenc}\n\\usepackage[brazil]{babel}\n\\usepackage{amsmath,amssymb}\n\\usepackage{graphicx}\n\\usepackage{hyperref}\n\\usepackage{geometry}\n\\geometry{a4paper,margin=2.5cm}\n${macros}\n`);
  const docclass = base === 0 ? '\\documentclass[12pt,a4paper]{book}' : '\\documentclass[12pt,a4paper]{article}';
  zip.file('main.tex', [
    docclass, '\\input{config}', `\\title{${escapeLatex(inp.title)}}`, `\\author{${escapeLatex(inp.author)}}`, '\\date{\\today}',
    '\\begin{document}', '\\maketitle', ...names.map((n) => `\\input{secoes/${n}}`),
    ...(inp.bib.trim() ? ['\\bibliographystyle{plain}', '\\bibliography{referencias}'] : []),
    '\\end{document}', '',
  ].join('\n'));
  zip.file('referencias.bib', inp.bib);
  zip.file('README.md', '# Pacote LaTeX\n\nGerado pelo Docente Federal. **Não foi compilado pelo programa.** Compile com `pdflatex main && bibtex main && pdflatex main && pdflatex main` (ou no Overleaf, enviando este ZIP).\n\nConfira equações, figuras e citações antes de enviar.\n');
  const files = Object.keys(zip.files).filter((f) => !zip.files[f].dir);
  return { blob: await zip.generateAsync({ type: 'blob' }), files, pages: estimatePages(words, figs) };
}
