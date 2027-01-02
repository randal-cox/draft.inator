// The site kit's builder: one masthead, footer, and look round a project's own words. It reads site/site.config.mjs
// and CITATION.cff, and writes the pages the config names, How to cite, and the layout GitHub Pages puts round the
// Markdown documents. No packages: Node alone.
//   node site/kit/build.mjs            writes them
//   node site/kit/build.mjs --check    says which are out of date, and fails if any is
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { OUT, readCitation, citeBody, notices, licenseBody, usesBody, shell, rooted } from './pages.mjs';
import { footerError, readFooter } from './footer.mjs';

export { esc, readCitation, citations } from './pages.mjs';

// The file a local address opens, or '' when there is none. `made` is what the builder writes; `docs`, whether GitHub
// Pages makes a page of each Markdown file.
function opens(root, made, rel, docs) {
  const at = path.posix.normalize(rel || '.').replace(/\/$/, '');
  return [at, path.posix.join(at, 'index.html'), ...(docs ? [path.posix.join(at, 'README.md'), at.replace(/\.html$/, '.md')] : [])]
    .find(f => Object.hasOwn(made, f) || fs.statSync(path.join(root, f), { throwIfNoEntry: false })?.isFile()) || '';
}

/** What is wrong with the footer, as sentences (none: nothing). `made` is the pages not written yet, as { path: html }.
 *  For a project whose own script makes its pages, too. */
export function checkFooter(root, site, made = {}) {
  const { links, wrong } = readFooter(site), out = [...wrong];
  for (const { label, href } of links) {
    if (OUT.test(href)) continue;
    const [page, id] = href.replace(/^@/, '').split('#').map(decodeURIComponent), rel = path.posix.normalize(page.split('?')[0]);
    const file = rel.startsWith('..') ? '' : opens(root, made, rel, site.docs);
    if (!file) out.push(`The footer's ${label}: nothing at ${href}`);
    // A heading's id in a Markdown file is GitHub's to make, so only an HTML page's is looked for.
    else if (id && /\.html$/.test(file) && ![...(made[file] ?? fs.readFileSync(path.join(root, file), 'utf8')).matchAll(/\sid="([^"]*)"/g)].some(m => m[1] === id)) out.push(`The footer's ${label}: no id="${id}" at ${href}`);
  }
  return out;
}

/** Every page, as { path: html }. `root` is the project's folder. Fails, before anything is written, when a link is
 *  missing from the footer or goes nowhere. */
export async function build(root) {
  const read = f => fs.readFileSync(path.join(root, f), 'utf8');
  const site = (await import(pathToFileURL(path.join(root, 'site/site.config.mjs')).href)).default, c = site.cite ? readCitation(read('CITATION.cff')) : null;
  const out = {}, put = (file, page) => { out[file] = rooted(shell(site, page), '../'.repeat(file.split('/').length - 1)); };
  for (const p of site.pages) put(p.path, { ...p, title: p.home ? p.title : `${p.title} · ${site.name}`, body: (typeof p.body === 'function' ? p.body() : read('site/pages/' + p.body)).trimEnd() });
  if (site.cite) put(site.cite.page, { title: `How to cite · ${site.name}`, description: `How to cite ${c.title}, in APA, Chicago, MLA, and BibTeX.`, body: citeBody(site, c) });
  if (site.license) put(site.license.page, { title: `License · ${site.name}`, description: `The license of ${site.name}.`, body: licenseBody(site, read(site.license.text), read) });
  if (site.uses) put(site.uses.page, { title: `Built with · ${site.name}`, description: `The projects ${site.name} is built with, and their licenses.`, body: usesBody(site, read) });
  if (site.uses?.notices) out[site.uses.notices] = notices(site, read);
  if (site.docs) out['_layouts/default.html'] = rooted(shell(site, { kind: 'docs', csp: false,
    title: `{% if page.title %}{{ page.title | strip_html | escape }} · {% endif %}${site.name}`, description: '{{ site.description | escape }}',
    body: '    <article class="wrap doc">\n{{ content }}\n    </article>' }), "{{ '/' | relative_url }}");
  const wrong = checkFooter(root, site, out);
  if (wrong.length) throw footerError(wrong);
  return out;
}

/** What is wrong with the site, as sentences (none: nothing). For the project's own tests. */
export async function checkSite(root) {
  const wrong = [];
  let pages;
  try { pages = await build(root); } catch (e) { if (e.wrong) return e.wrong; throw e; }
  for (const [f, html] of Object.entries(pages)) {
    const at = path.join(root, f);
    if (!fs.existsSync(at) || fs.readFileSync(at, 'utf8') !== html) wrong.push(`${f} is out of date: run node site/kit/build.mjs`);
    if (!/\.html$/.test(f)) continue;
    if (/\son[a-z]+=|\sstyle=|<style|<script(?![^>]*\ssrc=)/i.test(html)) wrong.push(`${f}: something inline, which its Content Security Policy refuses`);
    for (const [img] of html.matchAll(/<img\b[^>]*>/g)) if (!/\salt="/.test(img)) wrong.push(`${f}: no alt: ${img}`);
    for (const [, u] of html.matchAll(/\s(?:href|src)="([^"]*)"/g)) {
      if (OUT.test(u)) continue;
      const liquid = "{{ '/' | relative_url }}", rel = (u.startsWith(liquid) ? u.slice(liquid.length) : path.posix.join(path.posix.dirname(f), u)).split(/[?#]/)[0];
      if (!opens(root, pages, rel, true)) wrong.push(`${f}: nothing at ${u}`);
    }
  }
  return wrong;
}

// The project the kit is in: the nearest folder above it with a site/site.config.mjs.
function rootOf(dir) {
  for (let d = dir; ; d = path.dirname(d)) {
    if (fs.existsSync(path.join(d, 'site/site.config.mjs'))) return d;
    if (d === path.dirname(d)) throw new Error('No site/site.config.mjs in any folder above the kit.');
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = rootOf(path.dirname(fileURLToPath(import.meta.url))), say = w => { w.forEach(x => console.error(x)); process.exitCode = w.length ? 1 : 0; };
  if (process.argv.includes('--check')) say(await checkSite(root)); else {
    let pages = {};
    try { pages = await build(root); } catch (e) { if (!e.wrong) throw e; say(e.wrong); }
    for (const [f, html] of Object.entries(pages)) { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), html); console.log(f); }
  }
}
