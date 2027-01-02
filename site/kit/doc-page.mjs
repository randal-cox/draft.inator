// A Markdown document as a page of the site, for a local server: what GitHub Pages does with _layouts/default.html,
// closely enough to look at. A project can pass its own Markdown renderer, and its rule for a heading's address.
import fs from 'node:fs';
import path from 'node:path';
import { esc } from './build.mjs';
import { markdown, slug as github, withIds } from './markdown.mjs';

/** The page for `file` (a .md path under `root`), or null when the layout or the file isn't there. */
export function docPage(root, file, { render = markdown, slug = github } = {}) {
  let layout, text, config = '';
  try { layout = fs.readFileSync(path.join(root, '_layouts/default.html'), 'utf8'); text = fs.readFileSync(file, 'utf8'); } catch { return null; }
  try { config = fs.readFileSync(path.join(root, '_config.yml'), 'utf8'); } catch { /* no description */ }
  const title = (/^#\s+(.+)$/m.exec(text)?.[1] || '').replace(/[`*]/g, '');
  let drawn = render(text);
  // A server from before 0.1.0 hands over the text as it was typed. bin/serve can run one on a newer branch.
  if (drawn.includes(`<pre>${esc(text)}</pre>`)) { drawn = markdown(text); slug = github; }
  const html = withIds(drawn, slug)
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
