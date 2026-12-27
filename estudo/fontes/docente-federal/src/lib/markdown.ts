import { marked } from 'marked';
import katex from 'katex';
import DOMPurify from 'dompurify';
import 'katex/dist/katex.min.css';

const MATH_RE = /\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g;

/** Markdown + equações ($...$ e $$...$$) → HTML seguro. */
export function renderMarkdown(md: string, figureUrls: Record<string, string> = {}): string {
  const maths: string[] = [];
  const prot = md.replace(MATH_RE, (_m, block, inl) => {
    const tex = (block ?? inl) as string;
    let html: string;
    try { html = katex.renderToString(tex, { displayMode: block != null, throwOnError: false }); }
    catch { html = `<code>${tex.replace(/</g, '&lt;')}</code>`; }
    maths.push(html);
    return `@@M${maths.length - 1}@@`;
  }).replace(/!\[([^\]]*)\]\(fig:([^)]+)\)/g, (_m, cap, id) =>
    figureUrls[id] ? `![${cap}](${figureUrls[id]})` : `*[figura ${id}: ${cap}]*`);
  const html = marked.parse(prot, { async: false }) as string;
  const restored = html.replace(/@@M(\d+)@@/g, (_m, i) => maths[Number(i)]);
  return DOMPurify.sanitize(restored, { ADD_ATTR: ['xmlns'], USE_PROFILES: { html: true, svg: true, mathMl: true } });
}
