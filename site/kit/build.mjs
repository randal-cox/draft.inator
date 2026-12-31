// The site kit's builder: one masthead, footer, and look round a project's own words. It reads site/site.config.mjs
// and CITATION.cff, and writes the pages the config names, How to cite, and the layout GitHub Pages puts round the
// Markdown documents. No packages: Node alone.
//   node site/kit/build.mjs            writes them
//   node site/kit/build.mjs --check    says which are out of date, and fails if any is
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const OUT = /^(?:[a-z][a-z0-9+.-]*:|#)/i;
const KIT = 'site/kit/';

/** What CITATION.cff says: title, version, date, url, and the authors (family, given, orcid). Only what the kit uses. */
export function readCitation(text) {
  const one = k => new RegExp(`^${k}:\\s*"?([^"\\n]*?)"?\\s*$`, 'm').exec(text)?.[1] || '';
  const authors = [...(/^authors:\n((?:[ \t].*\n?)*)/m.exec(text)?.[1] || '').matchAll(/-\s+family-names:\s*"?([^"\n]+?)"?\s*\n((?:\s+(?!-)[^\n]*\n?)*)/g)]
    .map(([, family, rest]) => ({ family, given: /given-names:\s*"?([^"\n]+?)"?\s*$/m.exec(rest)?.[1] || '', orcid: /orcid:\s*"?(?:https:\/\/orcid\.org\/)?([\dX-]+)"?/m.exec(rest)?.[1] || '' }));
  return { title: one('title'), version: one('version'), date: one('date-released'), url: one('repository-code') || one('url'), authors };
}

/** The citation in APA, Chicago, MLA, and BibTeX, each with the authors' ORCIDs. */
export function citations(c) {
  const [y, m, d] = c.date.split('-').map(Number);
  const month = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][m - 1];
  const short = month.length > 4 ? (month === 'September' ? 'Sept.' : month.slice(0, 3) + '.') : month;
  const initials = a => a.given.split(/[\s-]+/).map(w => w[0] + '.').join(' ');
  const id = a => (a.orcid ? ` (ORCID ${a.orcid})` : '');
  const list = (names, and) => (names.length < 2 ? names.join('') : names.slice(0, -1).join(', ') + `, ${and} ` + names.at(-1));
  const later = a => `${a.given} ${a.family}${id(a)}`;
  const full = list(c.authors.map((a, i) => (i ? later(a) : `${a.family}, ${a.given}${id(a)}`)), 'and');
  const stop = s => (s.endsWith('.') ? s : s + '.');
  const key = `${c.authors[0].family}_${c.title}_${y}`.toLowerCase().replace(/[^a-z0-9]+/g, '_');
  const orcids = c.authors.filter(a => a.orcid);
  return [
    ['APA', `${stop(list(c.authors.map(a => `${a.family}, ${initials(a)}${id(a)}`), '&'))} (${y}). ${c.title} (Version ${c.version}) [Computer software]. ${c.url}`],
    ['Chicago', `${stop(full)} ${y}. ${c.title}. Version ${c.version}. Released ${month} ${d}, ${y}. ${c.url}.`],
    ['MLA', `${stop(full)} ${c.title}. Version ${c.version}, ${d} ${short} ${y}, ${c.url.replace(/^https?:\/\//, '')}.`],
    ['BibTeX', `@software{${key},\n  author  = {${c.authors.map(a => `${a.family}, ${a.given}`).join(' and ')}},\n${orcids.length ? `  orcid   = {${orcids.map(a => a.orcid).join(' and ')}},\n` : ''}  title   = {${c.title}},\n  version = {${c.version}},\n  year    = {${y}},\n  url     = {${c.url}}\n}`]
  ];
}

function citeBody(site, c) {
  return `    <div class="wrap top narrow">
      <h1>How to cite</h1>
      <p class="lede">If ${esc(c.title)} helped with something you published, please cite it. This is for version
        ${esc(c.version)}, the latest release; use the version you used.</p>
${c.authors.filter(a => a.orcid).map(a => `      <p>${esc(a.given)} ${esc(a.family)}’s ORCID is <a href="https://orcid.org/${a.orcid}">${a.orcid}</a>.</p>\n`).join('')}${citations(c).map(([name, text]) => { const i = name.toLowerCase(); return `      <section class="form">
        <div class="bar"><h2 id="${i}-h">${name}</h2><button type="button" class="copy" data-copy="${i}" aria-label="Copy ${name}">Copy</button></div>
        <pre id="${i}" tabindex="0" aria-labelledby="${i}-h">${esc(text)}</pre>
      </section>`; }).join('\n')}
${site.cite.more || ''}
    </div>`;
}

// Every license and notice of what is shipped, in one text file: what an app that includes the project has to keep.
const notices = (site, read) => [[site.name, site.license.text], ...site.uses.projects.filter(u => u.text).flatMap(u => [[`${u.name} (${u.version})`, u.text], ...(u.more || [])])]
  .map(([name, f]) => `${'='.repeat(78)}\n${name}\n${'='.repeat(78)}\n\n${read(f).trim()}\n`).join('\n');
// A license, or another plain text, as it is in its file.
const plainText = (label, text) => `<pre class="license" tabindex="0" aria-label="${esc(label)}">${esc(text.trim())}</pre>`;
const licenseBody = (site, text, read) => `    <div class="wrap top narrow">
      <h1>License</h1>
${site.license.say ? `      <p class="lede">${site.license.say}</p>\n` : ''}${site.license.summary ? read('site/pages/' + site.license.summary).trimEnd() + '\n' : ''}      <h2 id="full">The license in full</h2>
      ${plainText('License', text)}
    </div>`;
// The projects this one is built with, each with who made it, what it does here, and its license in full.
const usesBody = (site, read) => `    <div class="wrap top narrow">
      <h1>Built with</h1>
      <p class="lede">${site.uses.say}</p>
${site.uses.notices ? `      <p><a href="@${site.uses.notices}">Every notice in one file</a>, to put in your own app.</p>\n` : ''}${site.uses.projects.map(u => `      <section class="use${u.logo ? ' has-logo' : ''}">
${u.logo ? `        <img class="logo" src="@${esc(u.logo)}" alt="" width="88" height="64">\n` : ''}        <h2><a href="${esc(u.href)}">${esc(u.name)}</a></h2>
        <p>${u.what}</p>
        <p class="small">${esc(u.by)}. ${esc(u.version)}. ${esc(u.license)} license.</p>
${[[`The ${u.name} license`, u.text], ...(u.more || [])].filter(([, f]) => f).map(([t, f]) => `        <details><summary>${esc(t)}</summary>${plainText(t, read(f))}</details>`).join('\n')}
      </section>`).join('\n')}
    </div>`;

const link = (l, extra = '') => `<a${extra} href="${OUT.test(l.href) ? l.href : '@' + l.href}">${l.html || esc(l.label)}</a>`;
function shell(site, page) {
  const menu = m => (m.items ? `      <details class="menu">
        <summary>${esc(m.label)}</summary>
        <ul>
${m.items.map(i => `          <li><a href="${OUT.test(i.href) ? i.href : '@' + i.href}"><strong>${esc(i.label)}</strong><small>${esc(i.note)}</small></a></li>`).join('\n')}
        </ul>
      </details>` : `      ${link(m)}`);
  const csp = page.csp === false ? '' : `\n  <meta http-equiv="Content-Security-Policy" content="${page.csp || "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; object-src 'none'; base-uri 'none'"}">`;
  return `<!doctype html>
<!-- Written by site/kit/build.mjs from site/. Change it there. -->
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">${csp}
  <title>${page.title}</title>
  <meta name="description" content="${page.description}">
  <link rel="icon" href="@${site.icon}">
  <link rel="stylesheet" href="@${KIT}kit.css">
${(page.styles || []).map(s => `  <link rel="stylesheet" href="@${s}">\n`).join('')}  <script src="@${KIT}kit.js" defer></script>
</head>
<body class="${page.kind || 'page'}">
  <header class="mast">
    <a class="skip" href="#main">Skip to content</a>
    <a class="brand" href="@">
      <img src="@${site.mark}" alt="" width="50" height="50">
      <span><strong>${esc(site.name)}</strong><small>${esc(site.tagline)}</small></span>
    </a>
    <nav aria-label="Site">
${site.nav.map(menu).join('\n')}
      <a class="cite-link" href="@${site.cite.page}"><img src="@${KIT}cite-mark.svg" alt="" width="36" height="36"><span>How to cite</span></a>
    </nav>
  </header>
  <main id="main">
${page.body}
  </main>
  <footer class="foot">
    <nav aria-label="About ${esc(site.name)}">${site.about.map(a => link(a)).join(' ')}</nav>
${site.note ? `    <p>${site.note}</p>\n` : ''}  </footer>
${(page.scripts || []).map(s => `  <script ${/\.mjs$/.test(s) ? 'type="module" ' : ''}src="@${s}"></script>\n`).join('')}</body>
</html>
`;
}
// "@" starts an address from the site's root; `root` is how the page says that ("", "../", or Liquid for the layout).
const rooted = (html, root) => html.replace(/(\s(?:href|src))="@([^"]*)"/g, (m, a, u) => `${a}="${root + u || './'}"`);

/** Every page, as { path: html }. `root` is the project's folder. */
export async function build(root) {
  const read = f => fs.readFileSync(path.join(root, f), 'utf8');
  const site = (await import(pathToFileURL(path.join(root, 'site/site.config.mjs')).href)).default, c = readCitation(read('CITATION.cff'));
  const out = {}, put = (file, page) => { out[file] = rooted(shell(site, page), '../'.repeat(file.split('/').length - 1)); };
  for (const p of site.pages) put(p.path, { ...p, title: p.home ? p.title : `${p.title} · ${site.name}`, body: (typeof p.body === 'function' ? p.body() : read('site/pages/' + p.body)).trimEnd() });
  put(site.cite.page, { title: `How to cite · ${site.name}`, description: `How to cite ${c.title}, in APA, Chicago, MLA, and BibTeX.`, body: citeBody(site, c) });
  if (site.license) put(site.license.page, { title: `License · ${site.name}`, description: `The license of ${site.name}.`, body: licenseBody(site, read(site.license.text), read) });
  if (site.uses) put(site.uses.page, { title: `Built with · ${site.name}`, description: `The projects ${site.name} is built with, and their licenses.`, body: usesBody(site, read) });
  if (site.uses?.notices) out[site.uses.notices] = notices(site, read);
  if (site.docs) out['_layouts/default.html'] = rooted(shell(site, { kind: 'docs', csp: false,
    title: `{% if page.title %}{{ page.title | strip_html | escape }} · {% endif %}${site.name}`, description: '{{ site.description | escape }}',
    body: '    <article class="wrap doc">\n{{ content }}\n    </article>' }), "{{ '/' | relative_url }}");
  return out;
}

/** What is wrong with the site, as sentences (none: nothing). For the project's own tests. */
export async function checkSite(root) {
  const wrong = [], pages = await build(root);
  for (const [f, html] of Object.entries(pages)) {
    const at = path.join(root, f);
    if (!fs.existsSync(at) || fs.readFileSync(at, 'utf8') !== html) wrong.push(`${f} is out of date: run node site/kit/build.mjs`);
    if (!/\.html$/.test(f)) continue;
    if (/\son[a-z]+=|\sstyle=|<style|<script(?![^>]*\ssrc=)/i.test(html)) wrong.push(`${f}: something inline, which its Content Security Policy refuses`);
    for (const [img] of html.matchAll(/<img\b[^>]*>/g)) if (!/\salt="/.test(img)) wrong.push(`${f}: no alt: ${img}`);
    for (const [, u] of html.matchAll(/\s(?:href|src)="([^"]*)"/g)) {
      if (OUT.test(u)) continue;
      const liquid = "{{ '/' | relative_url }}", rel = (u.startsWith(liquid) ? u.slice(liquid.length) : path.posix.join(path.posix.dirname(f), u)).split(/[?#]/)[0];
      const p = path.join(root, rel), has = x => fs.existsSync(path.join(p, x));
      const ok = pages[rel] || (fs.existsSync(p) ? !fs.statSync(p).isDirectory() || has('index.html') || has('README.md') : fs.existsSync(p.replace(/\.html$/, '.md')));
      if (!ok) wrong.push(`${f}: nothing at ${u}`);
    }
  }
  return wrong;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  if (process.argv.includes('--check')) { const w = await checkSite(root); w.forEach(x => console.error(x)); process.exitCode = w.length ? 1 : 0; } else {
    for (const [f, html] of Object.entries(await build(root))) { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), html); console.log(f); }
  }
}
