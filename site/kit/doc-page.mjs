// A Markdown document as a page of the site, for a local server: what GitHub Pages does with _layouts/default.html,
// closely enough to look at. The project passes its own Markdown renderer and the rule for a heading's anchor.
import fs from 'node:fs';
import path from 'node:path';
import { esc } from './build.mjs';

/** The page for `file` (a .md path under `root`), or null when the layout or the file isn't there. */
export function docPage(root, file, { render, slug }) {
  let layout, text, config = '';
  try { layout = fs.readFileSync(path.join(root, '_layouts/default.html'), 'utf8'); text = fs.readFileSync(file, 'utf8'); } catch { return null; }
  try { config = fs.readFileSync(path.join(root, '_config.yml'), 'utf8'); } catch { /* no description */ }
  const title = (/^#\s+(.+)$/m.exec(text)?.[1] || '').replace(/[`*]/g, ''), seen = new Map();
  const html = render(text)
    .replace(/<h([1-6])>([\s\S]*?)<\/h\1>/g, (all, n, inner) => {
      const words = inner.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
      const id = slug(words), k = seen.get(id) || 0;
      seen.set(id, k + 1);
      return `<h${n} id="${esc(k ? `${id}-${k}` : id)}">${inner}</h${n}>`;
    })
    // Links between the documents: README.md is its folder's page, any other .md its .html.
    .replace(/href="(?![a-z][a-z0-9+.-]*:)([^"#]*?)README\.md(#[^"]*)?"/gi, (m, dir, hash) => `href="${dir || './'}${hash || ''}"`)
    .replace(/href="(?![a-z][a-z0-9+.-]*:)([^"#]+)\.md(#[^"]*)?"/gi, (m, p, hash) => `href="${p}.html${hash || ''}"`);
  return layout
    .replace(/\{% if page\.title %\}([\s\S]*?)\{% endif %\}/g, (m, inner) => (title ? inner : ''))
    .replace(/\{\{ page\.title \| strip_html \| escape \}\}/g, () => esc(title))
    .replace(/\{\{ site\.description \| escape \}\}/g, () => esc(/^description:\s*(.+)$/m.exec(config)?.[1] || ''))
    .replace(/\{\{ '\/' \| relative_url \}\}/g, '/')
    .replace(/\{\{ content \}\}/g, () => html);
}
