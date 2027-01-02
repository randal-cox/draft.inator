// The pages, as text: the masthead and footer round a page's own words, How to cite, License, and Built with. Pure, so
// it runs in Node (build.mjs) and in a browser (a page that lets you try the masthead). `site` is the project's
// site.config.mjs; an address that starts with "@" starts at the site's root, until rooted() writes it.
import { footerLinks } from './footer.mjs';
export const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const OUT = /^(?:[a-z][a-z0-9+.-]*:|#)/i;
const kitOf = site => site.kit || 'site/kit/';   // where the project keeps the kit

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

export function citeBody(site, c) {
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
export const notices = (site, read) => [[site.name, site.license.text], ...(site.uses.projects || []).filter(u => u.text).flatMap(u => [[`${u.name} (${u.version})`, u.text], ...(u.more || [])])]
  .map(([name, f]) => `${'='.repeat(78)}\n${name}\n${'='.repeat(78)}\n\n${read(f).trim()}\n`).join('\n');
// A license, or another plain text, as it is in its file.
const plainText = (label, text) => `<pre class="license" tabindex="0" aria-label="${esc(label)}">${esc(text.trim())}</pre>`;
export const licenseBody = (site, text, read) => `    <div class="wrap top narrow">
      <h1>License</h1>
${site.license.say ? `      <p class="lede">${site.license.say}</p>\n` : ''}${site.license.summary ? read('site/pages/' + site.license.summary).trimEnd() + '\n' : ''}      <h2 id="full">The license in full</h2>
      ${plainText('License', text)}
    </div>`;
// The projects this one is built with, each with who made it, what it does here, and its license in full.
export const usesBody = (site, read) => `    <div class="wrap top narrow">
      <h1>Built with</h1>
      <p class="lede">${site.uses.say}</p>
${site.uses.notices ? `      <p><a href="@${site.uses.notices}">Every notice in one file</a>, to put in your own app.</p>\n` : ''}${(site.uses.projects || []).map(u => `      <section class="use${u.logo ? ' has-logo' : ''}">
${u.logo ? `        <img class="logo" src="@${esc(u.logo)}" alt="" width="88" height="64">\n` : ''}        <h2><a href="${esc(u.href)}">${esc(u.name)}</a></h2>
        <p>${u.what}</p>
        <p class="small">${esc(u.by)}. ${esc(u.version)}. ${esc(u.license)} license.</p>
${[[`The ${u.name} license`, u.text], ...(u.more || [])].filter(([, f]) => f).map(([t, f]) => `        <details><summary>${esc(t)}</summary>${plainText(t, read(f))}</details>`).join('\n')}
      </section>`).join('\n')}
${site.uses.usedBy ? `      <h2 id="used-by">Used by</h2>
${site.uses.usedBy.map(u => `      <section class="use${u.logo ? ' has-logo' : ''}">
${u.logo ? `        <img class="logo" src="@${esc(u.logo)}" alt="" width="88" height="64">\n` : ''}        <h3><a href="${esc(u.href)}">${esc(u.name)}</a></h3>
        <p>${u.what}</p>
      </section>`).join('\n')}\n` : ''}    </div>`;

const link = (l, extra = '') => `<a${extra} href="${OUT.test(l.href) ? l.href : '@' + l.href}">${l.html || esc(l.label)}</a>`;
/** The masthead alone, for a page the project makes itself; so with footer(). rooted() writes their addresses. */
export function masthead(site) {
  const menu = m => (m.items ? `      <details class="menu">
        <summary>${esc(m.label)}</summary>
        <ul>
${m.items.map(i => `          <li><a href="${OUT.test(i.href) ? i.href : '@' + i.href}"><strong>${esc(i.label)}</strong><small>${esc(i.note)}</small></a></li>`).join('\n')}
        </ul>
      </details>` : `      ${link(m)}`);
  const navigation = (site.nav || []).map(menu).join('\n');
  const citation = site.cite ? `      <a class="cite-link" href="@${site.cite.page}"><img src="@${kitOf(site)}cite-mark.svg" alt="" width="36" height="36"><span>How to cite</span></a>` : '';
  return `  <header class="mast">
    <a class="skip" href="#main">Skip to content</a>
    <a class="brand" href="${esc(site.home || '@')}">
      <img src="@${site.mark}" alt="" width="50" height="50">
      <span><strong>${esc(site.name)}</strong><small>${esc(site.tagline)}</small></span>
    </a>
${navigation || citation ? `    <nav aria-label="${esc(site.navLabel || 'Site')}">
${navigation}${navigation && citation ? '\n' : ''}${citation}
    </nav>` : ''}
  </header>`;
}
/** The footer alone. */
export const footer = site => `  <footer class="foot">
    <nav aria-label="About ${esc(site.name)}">${footerLinks(site).map(a => link(a)).join(' ')}</nav>
${site.note ? `    <p>${site.note}</p>\n` : ''}  </footer>`;

/** A whole page: the masthead, `page.body`, and the footer. */
export function shell(site, page) {
  const csp = page.csp === false ? '' : `\n  <meta http-equiv="Content-Security-Policy" content="${page.csp || "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; object-src 'none'; base-uri 'none'"}">`;
  return `<!doctype html>
<!-- Written by ${kitOf(site)}build.mjs from site/. Change it there. -->
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">${csp}
  <title>${page.title}</title>
  <meta name="description" content="${page.description}">
  <link rel="icon" href="@${site.icon}">
  <link rel="stylesheet" href="@${kitOf(site)}masthead.css">
  <link rel="stylesheet" href="@${kitOf(site)}kit.css">
${[...(site.styles || []), ...(page.styles || [])].map(s => `  <link rel="stylesheet" href="@${s}">\n`).join('')}  <script src="@${kitOf(site)}kit.js" defer></script>
</head>
<body class="${page.kind || 'page'}">
${masthead(site)}
  <main id="main">
${page.body}
  </main>
${footer(site)}
${(page.scripts || []).map(s => `  <script ${/\.mjs$/.test(s) ? 'type="module" ' : ''}src="@${s}"></script>\n`).join('')}</body>
</html>
`;
}
// "@" starts an address from the site's root; `root` is how the page says that ("", "../", or Liquid for the layout).
export const rooted = (html, root) => html.replace(/(\s(?:href|src))="@([^"]*)"/g, (m, a, u) => `${a}="${root + u || './'}"`);
