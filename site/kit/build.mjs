// The site kit's builder: one masthead, footer, and look round a project's own words. It reads site/site.json
// and CITATION.cff, and writes the pages the settings name, How to cite, and the layout GitHub Pages puts round the
// Markdown documents. No packages: Node alone.
//   node site/kit/build.mjs            writes them
//   node site/kit/build.mjs --check    says which are out of date, and fails if any is
//   node site/kit/build.mjs --licenses says what the licenses add up to, and what there is to decide
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { OUT, readCitation, citeBody, notices, licenseBody, usesBody, shell, rooted } from './pages.mjs';
import { footerError, readFooter } from './footer.mjs';
import { licenseSums, report } from './licenses.mjs';
import { checkColors, checkCss, checkHtml, namesIn } from './check.mjs';
import { STARTER } from './begin.mjs';
import { findInto } from './find.mjs';
import { oldParts, colors, readme } from './readme.mjs';
import { checkMilestones, milestonesBody } from './milestones.mjs';
import { markdown, withIds } from './markdown.mjs';
import { isProject, loadSettings, moveToJson, readSettings } from './settings.mjs';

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

/** Where a page's words are: in site/pages/, or, when the name starts with "@", from the project's own folder. */
export const wordsFile = b => (b.startsWith('@') ? path.posix.normalize(b.slice(1)) : `site/pages/${b}`);

// The files the settings name that aren't there yet, each with what belongs in it.
function missing(root, site) {
  const files = [...site.pages.filter(p => typeof p.body === 'string').map(p => [wordsFile(p.body), /\.json$/.test(p.body) ? 'your milestones' : /\.md$/i.test(p.body) ? 'what changed in each release' : `the words of the page ${p.title}`]),
    [site.mark, 'the logo'], [site.icon, 'the picture in the browser’s tab'], ...(site.styles || []).map(f => [f, 'your own colors and styles']),
    ...(site.cite ? [['CITATION.cff', 'who to cite, and which version']] : []), ...(site.license ? [[site.license.text, 'the license, word for word']] : []),
    ...(site.license?.summary ? [[`site/pages/${site.license.summary}`, 'the summary of the license']] : []),
    ...(site.uses?.projects || []).flatMap(u => [[u.text, `the license of ${u.name}`], ...(u.more || []).map(([t, f]) => [f, t])])];
  return files.filter(([f], i) => f && files.findIndex(([x]) => x === f) === i && !fs.statSync(path.join(root, f), { throwIfNoEntry: false })?.isFile()).map(([f, what]) => `${f} isn’t there yet. It holds ${what}.`);
}

/** What How to cite can't do without, and CITATION.cff doesn't have. */
export const citationLacks = c => [[c.title, 'title'], [c.version, 'version'], [/^\d{4}-\d\d-\d\d$/.test(c.date), 'date-released, such as "2027-01-31"'], [c.url, 'url'], [c.authors.length && c.authors.every(a => a.given), 'authors, each with family-names and given-names']].filter(([ok]) => !ok).map(([, what]) => what);

/** A Markdown document as a page's words. Its addresses start at the document, as they do on GitHub. One to a file that isn't a
 *  page goes to the file on GitHub, and one to nothing stays, for the check to find. */
export function docBody(root, site, p) {
  const f = wordsFile(p.body), github = typeof site.footer?.github === 'string' && /^https:\/\/github\.com\/[^/]+\/[^/]+/.exec(site.footer.github)?.[0];
  const to = (u, link) => {
    if (OUT.test(u)) return u;
    const [, at, rest] = /^([^?#]*)(.*)$/.exec(u), rel = path.posix.join(path.posix.dirname(f), decodeURI(at)).replace(/^\//, ''), s = fs.statSync(path.join(root, rel), { throwIfNoEntry: false }), page = /\.html$/.test(rel) || (s?.isDirectory() && fs.existsSync(path.join(root, rel, 'index.html')));
    if (rel.startsWith('..')) return u;
    if (link && s && !page && site.docs && /\.md$/i.test(rel)) return `@${rel.replace(/(^|\/)README\.md$/i, '$1').replace(/\.md$/i, '.html')}${rest}`;
    return link && s && !page && github ? `${github}/${s.isDirectory() ? 'tree' : 'blob'}/HEAD/${rel}${rest}` : `@${rel}${rest}`;
  };
  const html = withIds(markdown(fs.readFileSync(path.join(root, f), 'utf8'))).replace(/(<t[hd]) style="[^"]*"/g, '$1').replace(/(<[a-z][^<>]*?\s)(href|src)="([^"]*)"/gi, (m, tag, k, u) => `${tag}${k}="${to(u, k.toLowerCase() === 'href')}"`);
  return `    <article class="wrap top doc">\n${/<h1\b/.test(html) ? '' : `<h1>${p.title}</h1>\n`}${html}\n    </article>`;
}

// A page's words are HTML, a script whose default export returns it, a list of milestones, or a Markdown document.
function listOf(root, b) { try { return JSON.parse(fs.readFileSync(path.join(root, wordsFile(b)), 'utf8')); } catch (e) { throw footerError([`The milestones can’t be read, in ${wordsFile(b)}: ${e.message}`]); } }
async function wordsOf(root, p, site) {
  if (typeof p.body === 'function') return p.body();
  if (/\.md$/i.test(p.body)) return docBody(root, site, p);
  const at = path.join(root, wordsFile(p.body));
  if (/\.mjs$/.test(p.body)) {
    let words;
    try { words = await (await import(`${pathToFileURL(at).href}?at=${fs.statSync(at).mtimeMs}`)).default(); } catch (e) {
      // The first place in the project's own file, where the error says one.
      const line = String(e?.stack || '').split('\n').map(l => l.includes(path.basename(at)) && /:(\d+)(?::\d+)?\)?$/.exec(l)?.[1]).find(Boolean);
      throw footerError([`${wordsFile(p.body)}${line ? `, line ${line}` : ''}: the script stopped, so the page ${p.title} has no words. It says: ${e?.message || e}`]);
    }
    if (typeof words !== 'string') throw footerError([`${wordsFile(p.body)}: its default export has to return the words of the page ${p.title}, as text.`]);
    return words;
  }
  if (!/\.json$/.test(p.body)) return fs.readFileSync(at, 'utf8');
  const list = listOf(root, p.body);
  return Array.isArray(list?.milestones) ? milestonesBody(list, p.title) : '';
}

// What is wrong in the pages and stylesheets the project writes itself.
async function checkOwn(root, site) {
  const read = f => fs.readFileSync(path.join(root, f), 'utf8'), there = f => fs.statSync(path.join(root, f), { throwIfNoEntry: false })?.isFile(), wrong = [];
  const words = new Map();   // one page that can't be read doesn't hide what is wrong in the others
  for (const p of site.pages) try { words.set(p, await wordsOf(root, p, site)); } catch (e) { if (!e.wrong) throw e; wrong.push(...e.wrong); }
  for (const p of words.keys()) if (/\.json$/.test(p.body)) wrong.push(...checkMilestones(listOf(root, p.body)));
  for (const [p, w] of words) if (w.includes(STARTER)) wrong.push(`${wordsFile(p.body)} has the starter’s words in it. Write your own, and take out the line ${STARTER}`);
  for (const [p, w] of words) wrong.push(...checkHtml(typeof p.body === 'string' ? wordsFile(p.body) : p.path, w, { lines: /\.html$/.test(p.body) }));
  const kit = ['masthead.css', 'kit.css'].map(f => (site.kit || 'site/kit/') + f), all = (site.styles || []), some = [...new Set(site.pages.flatMap(p => p.styles || []))].filter(f => !all.includes(f) && there(f));
  const scripts = [...new Set(site.pages.flatMap(p => p.scripts || []))].filter(there), known = new Set([...kit, ...all, ...some, ...scripts].flatMap(f => namesIn(read(f))));
  for (const f of [...all, ...some]) wrong.push(...checkCss(f, read(f), { known, has: u => there(path.posix.join(path.posix.dirname(f), u)) }));
  const sheets = list => list.map(f => [f, read(f)]);
  wrong.push(...checkColors(sheets([...kit, ...all]), 2), ...some.flatMap(f => checkColors(sheets([...kit, ...all, f]), 3 + all.length - 1).filter(w => w.startsWith(f))));
  return [...new Set(wrong)];
}

/** Every page, as { path: html }. `root` is the project's folder. Fails, before anything is written, when a link is
 *  missing from the footer or goes nowhere. */
export async function build(root) {
  const read = f => fs.readFileSync(path.join(root, f), 'utf8');
  const site = await readSettings(root), absent = missing(root, site);
  if (absent.length) throw footerError([...absent, ...readFooter(site).wrong]);
  const miles = site.pages.filter(p => /\.json$/.test(p.body)).flatMap(p => checkMilestones(listOf(root, p.body)));
  if (miles.length) throw footerError(miles);
  const c = site.cite ? readCitation(read('CITATION.cff')) : null, lacks = c ? citationLacks(c) : [];
  if (lacks.length) throw footerError([`CITATION.cff needs ${lacks.join('; ')}.`]);
  const out = {}, put = (file, page) => { out[file] = rooted(shell(site, page), '../'.repeat(file.split('/').length - 1)); };
  for (const p of site.pages) put(p.path, { ...p, title: p.home ? p.title : `${p.title} · ${site.name}`, body: (await wordsOf(root, p, site)).trimEnd() });
  if (site.cite) put(site.cite.page, { title: `How to cite · ${site.name}`, description: `How to cite ${c.title}, in APA, Chicago, MLA, and BibTeX.`, body: citeBody(site, c) });
  if (site.license) put(site.license.page, { title: `License · ${site.name}`, description: `The license of ${site.name}.`, body: licenseBody(site, read(site.license.text), read, site.license.sums ? licenseSums(site, read) : '') });
  if (site.uses) put(site.uses.page, { title: `Pedigree · ${site.name}`, description: `The projects that use ${site.name}, and the projects it is built with, with their licenses.`, body: usesBody(site, read) });
  if (site.uses?.notices) out[site.uses.notices] = notices(site, read);
  if (site.docs) out['_layouts/default.html'] = rooted(shell(site, { kind: 'docs', csp: false,
    title: `{% if page.title %}{{ page.title | strip_html | escape }} · {% endif %}${site.name}`, description: '{{ site.description | escape }}',
    body: '    <article class="wrap doc">\n{{ content }}\n    </article>' }), "{{ '/' | relative_url }}");
  const nowhere = (site.nav || []).flatMap(m => m.items || [m]).filter(l => !OUT.test(l.href) && !opens(root, out, l.href.replace(/^@/, '').split(/[?#]/)[0], true));
  const wrong = [...checkFooter(root, site, out), ...nowhere.map(l => `The menus: ${l.label || 'a link'} goes to ${l.href}, and there is nothing there.`)];
  if (wrong.length) throw footerError(wrong);
  if (!site.readme.omit) {
    const type = { '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' }[path.extname(site.mark).toLowerCase()];
    const mark = type === 'image/svg+xml' ? { type, text: read(site.mark) } : { type, base64: fs.readFileSync(path.join(root, site.mark)).toString('base64') };
    const kit = site.kit || 'site/kit/', has = f => fs.existsSync(path.join(root, f)), home = has('CITATION.cff') ? /^url:\s*"?([^"\s]+)/m.exec(read('CITATION.cff'))?.[1] : '';
    Object.assign(out, readme(site, has('README.md') ? read('README.md') : '', { mark, cite: { type: 'image/svg+xml', text: read(kit + 'cite-mark.svg') } }, colors([kit + 'masthead.css', ...(site.styles || [])].map(read)), home));
    const gone = readmeLinks(out['README.md'], site.readme.url || home).filter(([rel]) => !opens(root, out, rel, true));
    if (gone.length) throw footerError([...new Set(gone.map(([, u]) => `README.md: nothing at ${u}`))]);
  }
  return out;
}

/** What can be said before the settings are finished: files that aren't there, and what is wrong in those that are. The
 *  check stops at the first thing it can't go past; the setup page says all of it, each in its own step. */
export async function stillToDo(root, settings) {
  const isFile = f => typeof f === 'string' && !!fs.statSync(path.join(root, f), { throwIfNoEntry: false })?.isFile(), pages = (Array.isArray(settings.pages) ? settings.pages : []).filter(p => typeof p?.body === 'string' && p.body);
  const site = { ...settings, pages }, said = missing(root, site), lacks = site.cite && isFile('CITATION.cff') ? citationLacks(readCitation(fs.readFileSync(path.join(root, 'CITATION.cff'), 'utf8'))) : [];
  if (lacks.length) said.push(`CITATION.cff needs ${lacks.join('; ')}.`);
  return [...said, ...await checkOwn(root, { ...site, pages: pages.filter(p => isFile(wordsFile(p.body))), styles: (site.styles || []).filter(isFile) })];
}

// The addresses in the parts of a README that the kit writes, as [where in the project, as written]. Other sites' are left out.
const readmeLinks = (text, url) => [...text.replace(/<!-- masthead:end\b[^]*?<!-- masthead:foot\b/, '').matchAll(/\s(href|src|srcset)="([^"]*)"/g)].map(([, k, u]) => [k !== 'href' ? u : u.startsWith(url) ? u.slice(url.length).split(/[?#]/)[0] : null, u]).filter(([rel]) => rel !== null);

/** What the README still has of an older top or bottom (readme.mjs). */
export function oldReadme(root, site) {
  const text = f => { try { return fs.readFileSync(path.join(root, f), 'utf8'); } catch { return ''; } };
  return site.readme?.omit || readFooter(site).wrong.length ? [] : oldParts(site, text('README.md'), /^url:\s*"?([^"\s]+)/m.exec(text('CITATION.cff'))?.[1] || '');
}

/** What is wrong with the site, as sentences (none: nothing). For the project's own tests. */
export async function checkSite(root) {
  let pages, site;
  try { pages = await build(root); site = await readSettings(root); } catch (e) { if (e.wrong) return e.wrong; throw e; }
  const wrong = await checkOwn(root, site), ids = html => [...html.matchAll(/\sid="([^"]*)"/g)].map(m => m[1]), old = [], free = new Set(site.pages.filter(p => p.csp).map(p => p.path));
  for (const [f, html] of Object.entries(pages)) {
    const at = path.join(root, f);
    if (!fs.existsSync(at) || fs.readFileSync(at, 'utf8') !== html) old.push(f);
    if (!/\.html$/.test(f)) continue;
    const inline = /<[a-z][^<>]*?\s((?:on[a-z]+|style)="[^"]*")|(<style)|(<script(?![^>]*\ssrc=))/i.exec(html);
    if (inline) wrong.push(`${f}: the page’s own rules refuse something inline, ${inline[1] || (inline[2] || inline[3]) + '>'}: put it in a ${/^(?:style|<style)/i.test(inline[1] || inline[2] || '') ? 'stylesheet' : 'script'} of its own`);
    for (const [img] of html.matchAll(/<img\b[^>]*>/g)) if (!/\salt="/.test(img)) wrong.push(`${f}: a picture with no description: give it alt="…", or alt="" if it only decorates: ${img}`);
    const own = ids(html), twice = own.find((x, i) => own.indexOf(x) < i);
    if (twice) wrong.push(`${f}: two things have id="${twice}"`);
    if (!free.has(f)) for (const [, u] of html.matchAll(/<(?:img|script|iframe|video|audio|source)\b[^>]*\ssrc="((?:https?:)?\/\/[^"]*)"/gi)) wrong.push(`${f}: this loads from another site, which the page’s own rules refuse: ${u}`);
    for (const [, u] of html.matchAll(/\s(?:href|src)="([^"]*)"/g)) {
      if (OUT.test(u) && !/^#./.test(u)) continue;
      const liquid = "{{ '/' | relative_url }}", rel = (u.startsWith(liquid) ? u.slice(liquid.length) : path.posix.join(path.posix.dirname(f), u)).split(/[?#]/)[0];
      const to = u.startsWith('#') ? f : opens(root, pages, rel, true), id = decodeURIComponent(u.split('#')[1] || '');
      if (!to) wrong.push(`${f}: nothing at ${u}`);
      else if (id && !u.startsWith(liquid) && /\.html$/.test(to) && !ids(pages[to] ?? fs.readFileSync(path.join(root, to), 'utf8')).includes(id)) wrong.push(`${f}: no id="${id}" at ${u}`);
    }
  }
  const before = oldReadme(root, site).map(p => (p.from === p.to ? p.from : `${p.from} to ${p.to}`));
  if (before.length) wrong.push(`README.md still has parts of its old top or bottom, which the new ones replace. Take out line${before.length > 1 || / /.test(before[0]) ? 's' : ''} ${before.length > 2 ? before.slice(0, -1).join(', ') + ', and ' + before.at(-1) : before.join(' and ')}.`);
  if (old.length) wrong.push(old.length > 1 ? `${old.length} files are out of date, ${old[0]} among them: run node site/kit/build.mjs` : `${old[0]} is out of date: run node site/kit/build.mjs`);
  return wrong;
}

// The project the kit is in: the nearest folder above it with the settings.
function rootOf(dir) {
  for (let d = dir; ; d = path.dirname(d)) {
    if (isProject(d)) return d;
    if (d === path.dirname(d)) { const wrong = ['No folder above the kit has a site/site.json. Run setup.mjs, beside this file, in your project’s folder, and it makes one with you.']; throw Object.assign(new Error(wrong[0]), { wrong }); }
  }
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const say = w => { w.forEach(x => console.error(x)); process.exitCode = w.length ? 1 : 0; };
  try {
    const root = rootOf(path.dirname(fileURLToPath(import.meta.url))), does = a => process.argv.includes(a);
    if (does('--to-json')) console.log(await moveToJson(root));
    else if (does('--find')) console.log(findInto(root, loadSettings(root), process.argv.slice(process.argv.indexOf('--find') + 1).filter(a => !a.startsWith('--'))));
    else if (does('--licenses')) console.log(report(await readSettings(root), f => fs.readFileSync(path.join(root, f), 'utf8')));
    else {
      const made = Object.entries(does('--check') ? {} : await build(root));
      for (const [f, html] of made) { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), html); console.log(f); }
      // The pages are written, so you can look at them. What is wrong with them is said every time.
      const wrong = await checkSite(root);
      if (wrong.length) { console.error(`\nTo fix (${wrong.length}):`); say(wrong); } else console.log('\nNothing to fix.');
    }
  } catch (e) { if (!e.wrong) throw e; say(e.wrong); }
}
