#!/usr/bin/env node
// Sets a project up to use the kit, one step at a time, on a page in your browser. Run it in your project's folder:
//   node ../masthead.inator/kit/setup.mjs     the first time, or to move to a newer kit
//   node site/kit/setup.mjs                   after that, to change something
// It writes nothing until you press a button or fill something in, and then only the kit's own files, listed in save() below.
// Only your computer can reach it. The site it shows is on a second address, so that the site's own scripts can't reach this.
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { execFile, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import { begin, changes, githubAt, look, NEWS, SAYS, STARTER, starter } from './begin.mjs';
import { oldReadme, build, checkSite, citationLacks, docBody, stillToDo, wordsFile } from './build.mjs';
import { withoutOld } from './readme.mjs';
import { find, findInto } from './find.mjs';
import { readFooter, STANDARD } from './footer.mjs';
import { licenseSums, readLicense } from './licenses.mjs';
import { emptyMilestones, milestonesBody } from './milestones.mjs';
import { citeBody, esc, licenseBody, OUT, readCitation, rooted, shell, usesBody } from './pages.mjs';
import { FILE, FOLDER, loadPedigree, readPedigree, same, savePedigree, slug } from './pedigree.mjs';
import { loadSettings, toJson } from './settings.mjs';

const KIT = path.dirname(fileURLToPath(import.meta.url)), JSON_FILE = 'site/site.json';
const PICTURES = { svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' };
const COLORS = { navy: '#071f4a', cyan: '#28cce6', gold: '#e5b762' };   // masthead.css's own
const stop = (...wrong) => { throw Object.assign(new Error(wrong.join('\n')), { wrong }); };
const there = f => fs.statSync(f, { throwIfNoEntry: false })?.isFile() || false;
const text = f => (there(f) ? fs.readFileSync(f, 'utf8') : '');

/** Which step a sentence belongs to. One that fits nowhere is at the end, where all of them are. */
export function stepOf(s) {
  if (/: the script stopped|: its default export has to/.test(s)) return 'pages';
  if (/, an? (?:ancestor|descendant)|pedigree|icon isn’t there|has a logo:|of the (?:ancestor|descendant)s|one of the ancestors|family tree|the (?:license of|notices)|^License: (?!.*\bthe settings name no)/i.test(s)) return 'family';
  if (/^The milestone|your milestones/.test(s)) return 'milestones';
  if (/what changed in each release/.test(s)) return 'links';
  if (/^CITATION|^cite |who to cite/.test(s)) return 'cite';
  if (/^license |LICENSE|the license, word for word/.test(s)) return 'license';
  if (/^readme|^README/.test(s)) return 'readme';
  if (/^The footer’s own/.test(s)) return 'links';
  if (/^The (?:page|words)\b|^The builder/.test(s)) return /^The builder/.test(s) ? 'finish' : 'pages';
  if (/^The footer|^footer|^about/.test(s)) return 'links';
  if (/^name |^tagline |^mark |^icon |holds the logo|browser’s tab/.test(s)) return 'name';
  if (/\.css\b|hard to read|^styles/.test(s)) return 'colors';
  if (/^pages|^The menus|^nav|site\/pages\/|\.html\b/.test(s)) return 'pages';
  return 'finish';
}
// The kit's sentences name the settings. On the page there are boxes instead, so some say it another way here.
const SAY = [
  [/^(?:site\/pages\/)?(\S+) has the starter’s words in it\./, (m, f) => `${f} isn’t finished. Press Edit, write your own words, and turn off the reminder.`], [/^name is /, 'Give your project its name.'], [/^footer\.pedigree is missing/, 'Say what your project is built with.'], [/^readme is /, 'Write the TL;DR.'], [/^The menus: (?!number)(.+?) needs its address.*/, (m, l) => `The menus: say where ${l} goes.`], [/^The menus: (?!number)(.+?) opens a list.*/, (m, l) => `The menus: ${l} has nothing in it yet. Drag a page into it, or delete it.`],
  [/^footer\.(\w+) is not an address a link can use: (.+)$/, (m, k, a) => `${STANDARD[k] || k}: ${a} isn’t an address a link can use.`], [/^footer\.(\w+) is left out with no reason/, (m, k) => `Say why there is no ${STANDARD[k] || k}.`],
  [/^footer\.(\w+) goes to the same place as (?:footer\.)?(\w+).*$/, (m, a, b) => `${STANDARD[a] || a} and ${STANDARD[b] || b} go to the same place. Give each its own.`], [/^readme /, 'Write the TL;DR.'],
  [/^tagline is /, 'Write the line under the name, or leave it blank.'], [/^(mark|icon) is /, (m, k) => `Choose ${k === 'mark' ? 'a logo' : 'a picture for the browser’s tab'}.`],
  [/^footer\.(\w+) is missing/, (m, k) => `Give ${STANDARD[k]} an address${k === 'milestones' ? '' : ', or say why there is none'}.`],
  [/^(.+), an? (?:ancestor|descendant), needs (.+)\.$/, (m, who, all) => `${who} still needs ${all.split('; ').map(x => x.replace(/^\w+, /, '')).join('; ')}.`],
  [/^(.+), an? (?:ancestor|descendant): does it go out with (.+)\? .*/, (m, who, us) => `Does ${who} go out with ${us}?`],
  [/^site\/pages\/(\S+\.html) isn’t there yet\./, (m, f) => `${f} has no words yet. Press “Start one for me”.`],
  [/^site\/pedigree\/(.+) belongs to no project here\./, (m, f) => `No project uses the picture ${f}. Remove it, or give it to one.`],
  [/^CITATION\.cff isn’t there yet/, 'Say who made it, so that people can cite it.'], [/^(\S+) isn’t there yet\. It holds the license, word for word/, (m, f) => 'Choose a license.'], [/^(\S+) isn’t there yet\. It holds your milestones/, 'Add what you are working on now.'],
  [/^(\S+) isn’t there yet\. It holds the picture in the browser’s tab/, (m, f) => 'Choose a picture for the browser’s tab.'],
  [/^(\S+) isn’t there yet\. It holds the logo/, 'Choose a logo.'],
  [/^(\S+) isn’t there yet\. It holds (.+)\.$/, (m, f, what) => `Put ${what} in ${f}.`]
];
const plain = s => s.replace(/\bfooter\.(\w+)/g, (m, k) => STANDARD[k] || m).replace(/, in "\w+"(?=[,.])/g, '');
const say = s => { for (const [is, to] of SAY) if (is.test(s)) return s.replace(new RegExp(is.source + (is.source.endsWith('$') ? '' : '.*')), to); return plain(s); };

const settings = root => { const s = loadSettings(root); return s && typeof s === 'object' ? s : stop(`${JSON_FILE} is not a list of settings.`); };
const sheet = site => (site.styles || [])[0] || 'site/site.css';
const colorsOf = css => Object.fromEntries(Object.entries(COLORS).map(([k, own]) => [k, new RegExp(`--${k}:\\s*(#[0-9a-f]{6})\\b`, 'i').exec(css)?.[1] || own]));

/** A stylesheet with these colors in its first :root, and everything else as it was. */
export function setColors(css, set) {
  for (const [k, v] of Object.entries(set)) {
    const is = new RegExp(`(--${k}:\\s*)[^;}]+`), now = is.exec(css);
    if (now) css = css.replace(is, (m, a) => a + v); else if (v.toLowerCase() === COLORS[k]) continue;
    else if (/:root\s*\{/.test(css)) css = css.replace(/:root\s*\{/, m => `${m} --${k}: ${v};`); else css = `:root { --${k}: ${v}; }\n${css}`;
  }
  return css;
}

/** Everything the page shows. `rev` changes when a file does, whoever changed it. */
export async function state(root) {
  const site = settings(root), tree = loadPedigree(root), cff = text(path.join(root, 'CITATION.cff')), c = readCitation(cff), has = f => there(path.join(root, f || ''));
  let wrong;
  try { wrong = await checkSite(root); } catch (e) { wrong = [`The builder stopped: ${e.message}`]; }
  try { wrong = [...new Set([...wrong, ...await stillToDo(root, site)])]; } catch { /* then the check has said why */ }
  const old = wrong.filter(w => /run node site\/kit\/build\.mjs$/.test(w)), folder = path.join(root, FOLDER), icons = fs.existsSync(folder) ? fs.readdirSync(folder).filter(f => /\.(?:svg|png|jpe?g|webp)$/i.test(f)) : [];
  return {
    rev: revision(root), site, tree, colors: colorsOf((site.styles || []).map(f => text(path.join(root, f))).join('\n')), sheet: sheet(site),
    pages: (Array.isArray(site.pages) ? site.pages : []).map(p => { const f = typeof p.body === 'string' ? wordsFile(p.body) : ''; return { path: p.path, title: p.title, description: p.description, file: f, there: has(f), words: /\.html$/.test(f) ? text(path.join(root, f)) : null, kind: kindOf(site, p) }; }),
    miles: milesOf(root, site), license: licenseOf(root, site), github: githubFrom(root, site), documents: documents(root), facts: facts(root), changes: changes(root), strays: strays(root), oldReadme: (() => { try { return oldReadme(root, { ...site, uses: tree ? { page: tree.page || 'site/pedigree.html' } : site.uses }); } catch { return []; } })(),
    has: { mark: has(site.mark), icon: has(site.icon), cite: has('CITATION.cff'), license: has(site.license?.text) }, cite: { ...c, home: /^url:\s*"?([^"\s]+)/m.exec(cff)?.[1] || '', lacks: cff ? citationLacks(c) : [], boxes: cff ? citationBoxes(cff) : null, guess: authorFrom(root) },
    icons: Object.fromEntries([...(tree?.descendants || []), ...(tree?.ancestors || [])].filter(u => u?.name).map(u => [u.name, u.icon || icons.find(f => same(f.replace(/\.\w+$/, '')) === same(u.name)) || ''])),
    wrong: wrong.filter(w => !old.includes(w)).map(w => ({ step: stepOf(w), says: say(w) })), drawn: !old.length && !wrong.some(w => /isn’t there yet|missing|not filled in/.test(w))
  };
}
const same0 = h => String(h || '').replace(/^@|[?#].*$/g, '').replace(/^\.\//, '').replace(/(?:^|\/)index\.html$/, '').replace(/\/$/, '');
const kindOf = (site, p) => (p.home || same0(p.path) === '' ? 'home' : typeof site.footer?.milestones === 'string' && same0(p.path) === same0(site.footer.milestones) ? 'milestones' : /\.md$/i.test(p.body) && same0(p.path) === same0(site.footer?.whatsNew) ? 'news' : '');
// Where a list of milestones is kept: the project's own, which its app reads too, or one for the website alone.
const LISTS = ['information/milestones.json', 'site/milestones.json'];
// The Milestones page, and its list, where it has one. `theirs` is a list the project keeps for its own app.
function milesOf(root, site) {
  const p = (site.pages || []).find(x => kindOf(site, x) === 'milestones'), lists = LISTS.filter(f => there(path.join(root, f))), theirs = lists[0] === LISTS[0] ? LISTS[0] : '';
  if (!p || !/\.json$/.test(p.body)) return { file: '', by: p ? wordsFile(String(p.body)) : '', theirs, lists };
  try { const f = wordsFile(p.body); return { file: f, lists, list: there(path.join(root, f)) ? JSON.parse(text(path.join(root, f))) : emptyMilestones(site.name, today()) }; } catch { return { file: wordsFile(p.body), lists, broken: true }; }
}
// Takes the icon from a project of the family tree: its name there, and its files, by any name it goes by, unless another uses them.
function clearIcon(root, tree, u) {
  const was = u.icon; delete u.icon;
  for (const f of iconFiles(root)) if ((f === was || same(f.replace(/\.\w+$/, '')) === same(u.name)) && !JSON.stringify(tree).includes(JSON.stringify(f))) fs.rmSync(path.join(root, FOLDER, f));
}
const iconFiles = root => (fs.existsSync(path.join(root, FOLDER)) ? fs.readdirSync(path.join(root, FOLDER)).filter(f => /\.(?:svg|png|jpe?g|webp)$/i.test(f)) : []);
const strays = root => { try { return readPedigree(root, '').wrong.map(w => /^site\/pedigree\/(.+) belongs to no project here/.exec(w)?.[1]).filter(Boolean); } catch { return []; } };
const iconOf = (root, u) => u.icon || iconFiles(root).find(f => same(f.replace(/\.\w+$/, '')) === same(u.name)) || '';
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const KINDS = Object.keys(SAYS);
// Which standard license the file is, or '' when it isn't one of them, or has more in it.
function licenseOf(root, site) { const f = site.license?.text || 'LICENSE', t = text(path.join(root, f)), { found, rest } = t ? readLicense(t) : { found: [], rest: [] }; const is = found.length === 1 && !rest.length ? found[0] : ''; return { file: f, is, usual: SAYS[is] || '', found, holder: /^copyright (?:\(c\)|©)?\s*[\d,–-]*\s*(.+)$/im.exec(t)?.[1]?.trim() || '' }; }
const json = f => { try { return JSON.parse(text(f)); } catch { return null; } };
function authorFrom(root) { const a = json(path.join(root, 'package.json'))?.author, name = String((typeof a === 'string' ? a : a?.name) || '').replace(/\s*[<(].*$/, '').trim(), at = name.lastIndexOf(' '); return at > 0 ? { given: name.slice(0, at), family: name.slice(at + 1) } : { given: '', family: '' }; }
const git = (root, ...a) => { const r = spawnSync('git', ['-C', root, ...a], { encoding: 'utf8' }); return r.status === 0 ? r.stdout.trim() : ''; };
/** The version, and the day it came out, as the project's own files say them: [what, where it says so], or nothing. */
export function facts(root) {
  const read = f => text(path.join(root, f)), pkg = json(path.join(root, 'package.json')), tag = git(root, 'describe', '--tags', '--abbrev=0'), line1 = f => /^version\s*=\s*["']([^"']+)["']/m.exec(read(f))?.[1];
  const version = [[pkg?.version, 'package.json'], [line1('pyproject.toml'), 'pyproject.toml'], [line1('Cargo.toml'), 'Cargo.toml'], [/^v?(\d[\w.+-]*)\s*$/.exec(read('VERSION'))?.[1], 'VERSION'], [/^v?(\d[\w.+-]*)$/.exec(tag)?.[1], 'the latest tag in Git']].find(([v]) => v) || null;
  const log = changes(root), v = version?.[0].replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), said = v && new RegExp(`^#+ .*(?<![\\w.-])v?${v}(?![\\w+-]|\\.\\d).*?(\\d{4}-\\d\\d-\\d\\d)`, 'm').exec(read(log))?.[1];
  const tagged = version && [`v${version[0]}`, version[0]].map(t => git(root, 'log', '-1', '--format=%cs', `refs/tags/${t}`)).find(Boolean);
  return { version, date: said ? [said, log] : tagged ? [tagged, 'its tag in Git'] : null, bare: !!pkg && !pkg.version };
}
// Where the address on GitHub came from, when it is what one of the project's own files says.
function githubFrom(root, site) { const now = site.footer?.github, [[repo, from] = []] = githubAt(root); const says = from === 'package.json' && /^[^\S\n]*"repository"\s*:\s*(?:\{[^}]*\}|"[^"]*")/m.exec(text(path.join(root, from)))?.[0].replace(/\s+/g, ' ').trim(); return { found: repo ? `https://github.com/${repo}` : '', from: repo && now === `https://github.com/${repo}` ? from : '', says: says || '' }; }
// How many Markdown documents there are, not counting READMEs, other people's, or the kit's.
function documents(root) { let n = 0; const go = (dir, deep) => { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { if (e.name.startsWith('.') || /^(?:node_modules|vendor|third[_-]party|kit)$/i.test(e.name)) continue; if (e.isDirectory() && deep) go(path.join(dir, e.name), deep - 1); else if (e.isFile() && /\.md$/i.test(e.name) && !/^readme/i.test(e.name)) n++; } }; go(root, 3); return n; }

/** CITATION.cff, as this page writes it. */
export function citationText({ title, version, date, url, people, license }) {
  return `cff-version: 1.2.0\nmessage: "If you use ${title}, please cite it."\ntitle: "${title}"\ntype: software\nauthors:\n${people.map(p => `  - family-names: "${p.family}"\n    given-names: "${p.given}"\n${p.orcid ? `    orcid: "https://orcid.org/${p.orcid}"\n` : ''}`).join('')}version: "${version}"\ndate-released: "${date}"\nurl: "${url}"\n${license ? `license: ${license}\n` : ''}`;
}
// What goes in the boxes, when the file is one this page could have written. Any other is changed in an editor, so that nothing in it is lost.
function citationBoxes(cff) { const c = readCitation(cff), v = { title: c.title, version: c.version, date: c.date, url: /^url:\s*"?([^"\s]+)/m.exec(cff)?.[1] || '', people: c.authors, license: /^license: (\S+)$/m.exec(cff)?.[1] || '' }; return citationText(v) === cff ? v : null; }

// The files a person might change, here or in an editor of their own.
function revision(root) {
  const h = crypto.createHash('sha1'), add = f => { const s = fs.statSync(f, { throwIfNoEntry: false }); if (s?.isFile()) h.update(`${f} ${s.size} ${s.mtimeMs}\n`); };
  for (const f of ['CITATION.cff', 'package.json', changes(root) || 'CHANGELOG.md', 'information/milestones.json', 'LICENSE', 'LICENSE.md', 'LICENSE.txt', 'README.md']) add(path.join(root, f));
  for (const d of ['site', 'site/pages', 'site/pedigree', 'site/licenses']) if (fs.existsSync(path.join(root, d))) for (const f of fs.readdirSync(path.join(root, d)).sort()) add(path.join(root, d, f));
  return h.digest('hex');
}

// A page's words as they are now, finished or not, or as they would be with what is typed and not saved.
function draft(root, site, p) {
  if (typeof p.words === 'string') return p.words;
  const f = wordsFile(String(p.body)), words = text(path.join(root, f)), list = /\.json$/.test(f) && json(path.join(root, f));
  if (list?.milestones) return milestonesBody({ ...list, milestones: list.milestones.map(m => ({ ...m, title: m.title || 'A milestone', summary: m.summary || '' })) }, p.title);
  if (/\.md$/i.test(f) && words) return docBody(root, site, p);
  return (/\.html$/.test(f) && words) || `<section class="wrap top"><h1>${esc(p.title)}</h1><p class="lede">This page’s words go in ${esc(f)}.</p></section>`;
}

// The settings with one page's title, sentence, and name in the menus changed, and everything else as it was.
function retitled(site, { page, title, description, label, words }) {
  const name = i => (typeof label === 'string' && label.trim() && i.href && !/[?#]/.test(i.href) && same0(i.href) === same0(page) ? { ...i, label: line(label) } : i);
  return { ...site, nav: (site.nav || []).map(m => (m.items ? { ...m, items: m.items.map(name) } : name(m))), pages: site.pages.map(p => (p.path === page ? { ...p, ...(line(title) ? { title: line(title) } : {}), ...(typeof description === 'string' ? { description: line(description) } : {}), ...(typeof words === 'string' ? { words } : {}) } : p)) };
}

/** The site as it would be now: what the builder makes, or, while something is missing, the pages with a stand-in for it. */
export async function preview(root, typed) {
  if (!typed) try { return await build(root); } catch { /* not finished: below */ }
  const read = f => (f ? text(path.join(root, f)) : ''), given = typed ? retitled(settings(root), typed) : settings(root), tree = loadPedigree(root), c = readCitation(read('CITATION.cff')), out = {};
  const set = given.footer || {}, { links } = readFooter({ ...given, footer: set }), ok = new Set(links.map(l => l.role));
  const named = list => (Array.isArray(list) ? list : []).filter(u => u?.name).map(({ icon, ...u }) => {
    const f = icon || (fs.existsSync(path.join(root, FOLDER)) && fs.readdirSync(path.join(root, FOLDER)).find(x => x !== 'pedigree.json' && same(x.replace(/\.\w+$/, '')) === same(u.name)));
    return { href: '', by: '', version: '', license: '', ...u, ...(f ? { logo: f.startsWith('@') ? f.slice(1) : FOLDER + f } : {}), what: u.what || '', uses: named((u.uses || []).filter(x => typeof x === 'object')) };
  });
  const uses = tree ? { page: tree.page || 'site/pedigree.html', say: tree.say || '', usedBy: named(tree.descendants), projects: named(tree.ancestors) } : given.uses;
  const license = given.license && { page: 'site/license.html', text: 'LICENSE', ...given.license }, cite = given.cite && { page: 'site/cite.html', ...given.cite };
  const site = { ...given, name: given.name || 'Your project', tagline: given.tagline || '', mark: given.mark || 'site/mark.svg', icon: given.icon || 'site/icon.svg', nav: (Array.isArray(given.nav) ? given.nav : []).filter(m => m?.label || m?.html).map(m => (m.items ? { ...m, items: m.items.filter(i => i?.label).map(i => ({ ...i, href: i.href || '#' })) } : { ...m, href: m.href || '#' })), cite, license, uses, about: undefined,
    footer: Object.fromEntries(Object.keys(STANDARD).filter(k => !({ pedigree: uses, license, cite })[k]).map(k => [k, ok.has(k) || (k !== 'milestones' && set[k]?.omit) ? set[k] : `not-yet/${k}`])) };
  const put = (f, page) => { try { out[f] = rooted(shell(site, page), '../'.repeat(f.split('/').length - 1)); } catch (e) { out[f] = `<!doctype html><p>${esc(e.message)}</p>`; } };
  for (const p of Array.isArray(given.pages) ? given.pages : []) if (p?.path) put(p.path, { ...p, title: esc(p.title), body: draft(root, site, p) });
  const soon = (title, says) => `<section class="wrap top"><h1>${title}</h1><p class="lede">${says}</p></section>`;
  if (cite) put(cite.page, { title: 'How to cite', body: citationLacks(c).length ? soon('How to cite', 'This is written from CITATION.cff, once it is filled in.') : citeBody(site, c) });
  const sums = () => { try { return given.license.sums ? licenseSums({ ...site, uses }, read) : ''; } catch { return ''; } };
  if (license) put(license.page, { title: 'License', body: licenseBody({ ...site, uses: uses && { notices: tree?.notices || given.uses?.notices }, license }, read(license.text) || 'Your license goes here, word for word.', read, license.text && read(license.text) ? sums() : '') });
  if (uses) put(uses.page, { title: 'Pedigree', body: usesBody(site, read) });
  return out;
}

const inSite = (root, f) => { const at = path.resolve(root, f); return at.startsWith(path.join(path.resolve(root), 'site') + path.sep) && !/[\\/]kit[\\/]/.test(path.relative(root, at)) ? at : stop(`${f} isn’t in site/, so it isn’t written from here.`); };
const put = (at, body) => { fs.mkdirSync(path.dirname(at), { recursive: true }); fs.writeFileSync(at, body); };
const line = s => String(s ?? '').replace(/[\r\n]+/g, ' ').trim();

// The folder a project's neighbors are in: the one it is in itself, unless someone says another.
const whereIs = (root, folder) => path.resolve(root, line(folder) || '..');
/** What isn't in the family tree yet, here and in the folder the other projects are in. Nothing is written. */
export function kinAround(root, folder) {
  const at = whereIs(root, folder), site = settings(root);
  if (!fs.statSync(at, { throwIfNoEntry: false })?.isDirectory()) stop(`There is no folder ${line(folder)}.`);
  const { descendants, notes, from } = find(root, site, loadPedigree(root) || {}, [at]), files = Object.entries(from).map(([file, names]) => ({ file, names }));
  return { folder: path.basename(at), files, looked: fs.readdirSync(at, { withFileTypes: true }).filter(e => e.isDirectory() && !e.name.startsWith('.') && path.resolve(at, e.name) !== path.resolve(root)).length, descendants: descendants.map(u => u.name), notes };
}

/** The only ways this page changes a project. Each returns a sentence when there is something to say. */
export const save = {
  begin: async root => (await begin(root, KIT)).join('\n'),
  // All the settings, as they are after a change. Whatever this page has no box for is still there.
  site(root, { site }) { if (!site || typeof site !== 'object') stop('There are no settings to save.'); put(path.join(root, JSON_FILE), toJson(site)); },
  tree(root, { tree }) { if (!tree || typeof tree !== 'object') stop('There is no family tree to save.'); savePedigree(root, tree); },
  colors(root, { set }) {
    const site = settings(root), good = Object.fromEntries(Object.entries(set || {}).filter(([k, v]) => COLORS[k] && /^#[0-9a-f]{6}$/i.test(v))), at = inSite(root, sheet(site)), css = text(at), now = setColors(css, good);
    if (now === css) return;
    put(at, now);
    if (!site.styles?.length) put(path.join(root, JSON_FILE), toJson({ ...site, styles: [sheet(site)] }));
  },
  // A picture for the logo, the tab, or a project in the family tree, which is named as its project is.
  // A tab's picture that was the logo stays the logo.
  picture(root, { what, name, type, base64 }) {
    const ext = Object.keys(PICTURES).find(k => PICTURES[k] === type), site = settings(root), body = Buffer.from(String(base64 || ''), 'base64');
    if (!ext || !body.length) stop('That isn’t an SVG, PNG, JPEG, or WebP picture.');
    if (what === 'mark' || what === 'icon') {
      const at = k => path.join(root, site[k] || `site/${k}.svg`), both = what === 'mark' && there(at('mark')) && there(at('icon')) && fs.readFileSync(at('mark')).equals(fs.readFileSync(at('icon'))), now = { ...site };
      for (const k of both ? ['mark', 'icon'] : [what]) { now[k] = `site/${k}.${ext}`; put(inSite(root, now[k]), body); }
      put(path.join(root, JSON_FILE), toJson(now));
      return;
    }
    const tree = loadPedigree(root), u = [...(tree?.descendants || []), ...(tree?.ancestors || [])].find(x => x?.name === name);
    if (!u) stop(`${name} isn’t in the family tree.`);
    clearIcon(root, tree, u);
    put(path.join(root, FOLDER, `${slug(name)}.${ext}`), body);
    u.icon = `${slug(name)}.${ext}`;
    savePedigree(root, tree);
  },
  // A project's icon, taken out of the family tree, and its file too, unless something else uses it.
  noPicture(root, { name }) {
    const tree = loadPedigree(root), u = [...(tree?.descendants || []), ...(tree?.ancestors || [])].find(x => x?.name === name);
    if (!u) return;
    clearIcon(root, tree, u);
    savePedigree(root, tree);
  },
  // A picture in the folder that no project uses.
  strayPicture(root, { file }) { if (!strays(root).includes(file)) stop(`${file} is used, or isn’t there.`); fs.rmSync(path.join(root, FOLDER, file)); },
  // What is left of the README's old top and bottom, and only that. The page has shown it first.
  tidyReadme(root, { parts }) {
    const s = text(path.join(root, 'README.md')), site = settings(root), tree = loadPedigree(root), now = oldReadme(root, { ...site, uses: tree ? { page: tree.page || 'site/pedigree.html' } : site.uses });
    if (JSON.stringify(now) !== JSON.stringify(parts)) stop('README.md changed since this page last looked. Look at what it would take out again.');
    put(path.join(root, 'README.md'), withoutOld(s, now));
  },
  sameIcon(root) { const site = settings(root), f = `site/icon${path.extname(site.mark)}`; if (!there(path.join(root, site.mark))) stop('Put the logo in first.'); put(inSite(root, f), fs.readFileSync(path.join(root, site.mark))); put(path.join(root, JSON_FILE), toJson({ ...site, icon: f })); },
  // A page's title, sentence, name in the menus, and words, all at once.
  edit(root, { words, ...to }) {
    const site = settings(root), p = site.pages.find(x => x.path === to.page), f = p && wordsFile(String(p.body));
    if (!p) stop(`${to.page} isn’t one of the pages.`);
    if (typeof words === 'string') { if (!/\.html$/.test(f)) stop(`${f} isn’t changed from here.`); put(inSite(root, f), words); }
    put(path.join(root, JSON_FILE), toJson(retitled(site, to)));
  },
  start(root, { file }) { const site = settings(root), p = site.pages.find(x => wordsFile(String(x.body)) === file); if (!p) stop(`${file} isn’t one of the pages.`); if (there(inSite(root, file))) stop(`${file} is there already.`); put(inSite(root, file), starter(p, site.name)); },
  page(root, { title, description }) {
    const site = settings(root), id = slug(line(title));
    if (!id) stop('Give the page a title.');
    if (site.pages.some(p => p.path === `${id}/index.html` || p.body === `${id}.html`) || fs.existsSync(path.join(root, id))) stop(`There is already something at ${id}/. Choose another title.`);
    const p = { path: `${id}/index.html`, title: line(title), description: line(description) || line(title), body: `${id}.html` };
    put(path.join(root, JSON_FILE), toJson({ ...site, nav: [...(site.nav || []), { href: `${id}/`, label: p.title }], pages: [...site.pages, p] }));
    if (!there(path.join(root, 'site/pages', p.body))) put(path.join(root, 'site/pages', p.body), starter({ ...p, title: esc(p.title) }, site.name));
  },
  // A page and its words, for good. Only one this site draws: never Home, or Milestones.
  async remove(root, { page }) {
    const site = settings(root), p = site.pages.find(x => x.path === page), f = p && wordsFile(String(p.body)), at = p && path.join(root, p.path);
    if (!p || kindOf(site, p)) stop('That page can’t be deleted: every site has it.');
    if (!/\.html$/.test(p.path) || !path.resolve(at).startsWith(path.resolve(root) + path.sep)) stop(`${p.path} isn’t a page this can delete.`);
    const mine = there(at) && text(at).includes('masthead.css') , others = site.pages.some(x => x !== p && x.body === p.body), goes = i => i.href && !/[?#]/.test(i.href) && same0(i.href) === same0(p.path);
    const nav = (site.nav || []).filter(m => m.items || !goes(m)).map(m => (m.items ? { ...m, items: m.items.filter(i => !goes(i)) } : m));
    put(path.join(root, JSON_FILE), toJson({ ...site, nav, pages: site.pages.filter(x => x !== p) }));
    if (mine) fs.rmSync(at);
    if (!others && there(path.join(root, f)) && !p.body.startsWith('@')) fs.rmSync(inSite(root, f));
    return `${p.title} is deleted.`;
  },
  miles(root, { list }) {
    const { file } = milesOf(root, settings(root));
    if (!file || !Array.isArray(list?.milestones)) stop('There is no list of milestones to save.');
    put(path.join(root, file), JSON.stringify({ ...list, updatedAt: today() }, null, 2) + '\n');
  },
  // From a page written by hand, or none, to a list; or from one list to the other. What was there stays where it is.
  useMiles(root, { from } = {}) {
    const site = settings(root), { file, lists } = milesOf(root, site), f = from || lists[0] || LISTS[1], body = `@${f}`, have = site.pages.find(p => kindOf(site, p) === 'milestones');
    if (!LISTS.includes(f)) stop('Choose one of the lists.');
    if (from ? !lists.includes(from) : lists.length > 1 && !file) stop(from ? `${from} isn’t there.` : 'This project has two lists. Choose one.');
    if (file && (!from || from === file)) return;
    if (!there(path.join(root, f))) put(path.join(root, f), JSON.stringify(emptyMilestones(site.name, today()), null, 2) + '\n');
    const pages = have ? site.pages.map(p => (p === have ? { ...p, body } : p)) : [...site.pages, { path: 'milestones/index.html', title: 'Milestones', description: 'What is done, what is under way, and what is planned.', body }];
    put(path.join(root, JSON_FILE), toJson({ ...site, pages, footer: { ...site.footer, ...(have ? {} : { milestones: 'milestones/' }) } }));
  },
  cite(root, v) {
    const was = text(path.join(root, 'CITATION.cff')), clean = x => line(x).replace(/["\\]/g, ''), one = Object.fromEntries(['title', 'version', 'date', 'url'].map(k => [k, clean(v[k])])), lacks = [];
    if (was && !citationBoxes(was)) stop('CITATION.cff has more in it than these boxes. Change it in your editor, so that nothing in it is lost.');
    const people = (Array.isArray(v.people) ? v.people : []).map(p => ({ given: clean(p?.given), family: clean(p?.family), orcid: clean(p?.orcid) })).filter(p => p.given || p.family || p.orcid);
    if (!people.length || people.some(p => !p.given || !p.family)) lacks.push('a given name and a family name for each person');
    if (!one.title) lacks.push('what to call it');
    if (!one.version) lacks.push('a version');
    if (!/^\d{4}-\d\d-\d\d$/.test(one.date)) lacks.push('a date');
    if (!one.url) lacks.push('the website’s address');
    if (lacks.length) stop(`It still needs ${lacks.join('; ')}.`);
    if (!/^https?:\/\/\S+$/.test(one.url)) stop('The website’s address starts with https://.');
    for (const p of people) { const id = /(\d{4}-){3}\d{3}[\dX]/.exec(p.orcid)?.[0]; if (p.orcid && !id) stop(`${p.given} ${p.family}’s ORCID should look like 0000-0002-1825-0097. Leave it blank if there is none.`); p.orcid = id || ''; }
    const license = citationBoxes(was)?.license;
    put(path.join(root, 'CITATION.cff'), citationText({ ...one, url: one.url.replace(/\/?$/, '/'), people, license }));
    if (v.alsoPackage && facts(root).bare) { const at = path.join(root, 'package.json'), was = text(at), { name, ...rest } = JSON.parse(was); put(at, JSON.stringify({ ...(name ? { name } : {}), version: one.version, ...rest }, null, /^([ \t]+)"/m.exec(was)?.[1] || 2) + (was.endsWith('\n') ? '\n' : '')); }
  },
  // A standard license, word for word. One with words of its own is never written over.
  license(root, { id, holder, year }) {
    const site = settings(root), now = licenseOf(root, site), at = path.join(root, now.file), who = line(holder);
    if (!KINDS.includes(id)) stop('Choose a license from the list.');
    if (path.dirname(path.resolve(at)) !== path.resolve(root)) stop(`${now.file} isn’t at the top of your project, so it isn’t written from here.`);
    if (there(at) && !KINDS.includes(now.is)) stop(`${now.file} has words that aren’t a standard license’s, so it isn’t written over. Change it in your editor.`);
    let words = text(path.join(KIT, `license-${id}.txt`));
    if (words.includes('YEAR HOLDER')) { if (!who) stop('Say who holds the copyright: you, or whoever made it.'); words = words.replace('YEAR HOLDER', () => `${/^\d{4}$/.test(year) ? year : today().slice(0, 4)} ${who}`); }
    put(at, words);
    const set = site.license || { page: 'site/license.html' };
    put(path.join(root, JSON_FILE), toJson({ ...site, license: { ...set, text: now.file, say: !set.say || Object.values(SAYS).includes(set.say) ? SAYS[id] : set.say, sums: set.sums ?? !set.summary } }));
  },
  ownLicense(root, { words }) { const f = licenseOf(root, settings(root)).file; if (there(path.join(root, f))) stop(`${f} is there already. Change it in your editor.`); if (!String(words || '').trim()) stop('Paste the whole license first.'); if (/[\\/]/.test(f)) stop(`Put it in ${f} yourself.`); put(path.join(root, f), String(words).trim() + '\n'); },
  // What's new as a page, drawn from the project's own list of changes, which is begun if there is none. Or an address again.
  news(root, { on }) {
    const site = settings(root), has = site.pages.find(p => kindOf(site, p) === 'news'), { github } = site.footer || {};
    if (!on) { if (has) put(path.join(root, JSON_FILE), toJson({ ...site, pages: site.pages.filter(p => p !== has), footer: { ...site.footer, whatsNew: typeof github === 'string' ? `${github.replace(/\/$/, '')}/releases` : '' } })); return; }
    const f = changes(root) || 'CHANGELOG.md', page = NEWS(f);
    if (has) return;
    if (site.pages.some(p => p.path === page.path)) stop(`There is already a page at ${page.path}. Give its address, news/, or delete it first.`);
    if (!changes(root)) put(path.join(root, f), `# What’s new\n\n## ${facts(root).version?.[0] || readCitation(text(path.join(root, 'CITATION.cff'))).version || '0.1.0'} · not released yet\n\n- The first version.\n`);
    put(path.join(root, JSON_FILE), toJson({ ...site, pages: [...site.pages, page], footer: { ...site.footer, whatsNew: 'news/' } }));
  },
  // Puts in what look found, and a person chose.
  adopt: (root, { folder, names }) => { findInto(root, settings(root), [whereIs(root, folder)], Array.isArray(names) ? names : []); },
  async draw(root) { const made = Object.entries(await build(root)); for (const [f, body] of made) put(path.join(root, f), body); return `${made.length} files are written. Nothing is committed: that is yours to do.`; }
};

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.txt': 'text/plain', '.md': 'text/plain', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.woff2': 'font/woff2' };
const typeOf = f => { const t = TYPES[path.extname(f).toLowerCase()] || 'application/octet-stream'; return /^(?:text|application\/json)/.test(t) ? `${t}; charset=utf-8` : t; };
const STAND_IN = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect x="5" y="5" width="54" height="54" rx="10" fill="none" stroke="#a5c2e4" stroke-width="3" stroke-dasharray="7 5"/></svg>';
// A page of the site, as it is shown beside the steps: links to other sites open in a tab of their own, since none of them
// may open in there, and the page says which one it is, so that the setup page can follow.
const TELLS = 'setup-shows.js';
const shownHere = html => html.replace(/<a\b(?![^>]*\starget=)(?=[^>]*\shref="(?:https?:)?\/\/)/gi, '<a target="_blank" rel="noopener"').replace(/<\/head>|$/i, m => `<script src="/${TELLS}"></script>${m}`);
const local = (req, port) => [`127.0.0.1:${port}`, `localhost:${port}`].includes(req.headers.host);
const listen = (server, port) => new Promise((done, no) => server.once('error', no).listen(port, '127.0.0.1', () => done(server.address().port)));

/** Starts both addresses: this page's, and the site's. Returns { url, site, token, close }. */
export async function serve(root, { port = 0 } = {}) {
  const token = crypto.randomBytes(24).toString('hex');
  let mine, theirs, typed = null, working = Promise.resolve();
  const show = http.createServer(async (req, res) => {
    const end = (code, type, body) => res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }).end(/^text\/html/.test(type) ? shownHere(String(body)) : body);
    try {
      if (!local(req, theirs) || !['GET', 'HEAD'].includes(req.method)) return end(403, 'text/plain', 'Not here.');
      let rel = path.posix.normalize(decodeURIComponent(new URL(req.url, 'http://localhost').pathname)).slice(1);
      if (!rel || rel.endsWith('/')) rel += 'index.html';
      if (rel.split(/[\\/]/).some(p => p.startsWith('.'))) return end(404, 'text/plain', 'Not here.');
      const made = fs.existsSync(path.join(root, JSON_FILE)) ? await preview(root, new URL(req.url, 'http://localhost').searchParams.has('typed') && typed) : {}, at = path.join(root, rel);
      if (rel === TELLS) return end(200, 'text/javascript', `if (parent !== window) parent.postMessage({ page: location.pathname.slice(1), search: location.search }, 'http://127.0.0.1:${mine}');\n`);
      if (Object.hasOwn(made, rel)) return end(200, typeOf(rel), made[rel]);
      if (there(at) && fs.realpathSync(at).startsWith(fs.realpathSync(root) + path.sep)) return end(200, typeOf(rel), fs.readFileSync(at));
      if (Object.hasOwn(made, rel + '/index.html') || there(path.join(at, 'index.html'))) return res.writeHead(302, { location: `/${rel}/` }).end();
      if (/^site\/(?:mark|icon)\.\w+$/.test(rel)) return end(200, 'image/svg+xml', STAND_IN);
      return end(404, 'text/html; charset=utf-8', '<!doctype html><html lang="en"><meta name="color-scheme" content="light dark"><title>Nothing here yet</title><h1>Nothing here yet</h1><p>This page isn’t written, or is made when your site is published.</p><p><a href="/">Back to Home</a></p></html>');
    } catch (e) { end(500, 'text/plain; charset=utf-8', e.message); }
  });
  const main = http.createServer(async (req, res) => {
    const end = (code, body, type = 'application/json') => res.writeHead(code, { 'content-type': `${type}; charset=utf-8`, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer',
      'content-security-policy': `default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' blob: http://127.0.0.1:${theirs}; frame-src http://127.0.0.1:${theirs}; base-uri 'none'; form-action 'none'; frame-ancestors 'none'` }).end(type === 'application/json' ? JSON.stringify(body) : body);
    try {
      if (!local(req, mine)) return end(403, 'Not here.', 'text/plain');
      const at = new URL(req.url, 'http://localhost').pathname;
      if (req.method === 'GET' && at === '/') return end(200, text(path.join(KIT, 'setup.html')).replace('TOKEN', token).replace('SITE', `http://127.0.0.1:${theirs}/`), 'text/html');
      const own = { '/masthead.css': 1, '/kit.css': 1, '/setup.css': 1, '/setup.js': 1 }[at];
      if (req.method === 'GET' && own) return end(200, text(path.join(KIT, at.slice(1))), typeOf(at).split(';')[0]);
      // Everything else needs the word this page was given, which a page on any other site can't know.
      if (req.headers['x-setup'] !== token) return end(403, { wrong: ['This page is from before. Run the setup again, and use the page it opens.'] });
      if (req.method === 'GET' && at === '/state') {
        if (!fs.existsSync(path.join(root, JSON_FILE)) || new URL(req.url, 'http://localhost').searchParams.has('look')) return end(200, { look: await look(root, KIT), folder: path.basename(root) });
        const was = new URL(req.url, 'http://localhost').searchParams.get('rev');
        return end(200, was && was === revision(root) ? { same: true } : await state(root));
      }
      const does = at.slice(1);
      if (req.method === 'GET' && at === '/kin') return end(200, kinAround(root, new URL(req.url, 'http://localhost').searchParams.get('folder')));
      // The picture that is there, for this page to look at: an address on the other port would hide what is in it.
      if (req.method === 'GET' && at === '/mine') {
        const q = new URL(req.url, 'http://localhost').searchParams, what = q.get('what'), tree = what === 'tree' && loadPedigree(root), u = tree && [...(tree.descendants || []), ...(tree.ancestors || [])].find(x => x?.name === q.get('name')), i = u ? iconOf(root, u) : '';
        const f = what === 'tree' ? i && !i.startsWith('@') && path.join(root, FOLDER, path.basename(i)) : path.join(root, settings(root)[what === 'icon' ? 'icon' : 'mark'] || '');
        return end(200, f && there(f) && PICTURES[path.extname(f).slice(1)] ? { type: PICTURES[path.extname(f).slice(1)], base64: fs.readFileSync(f).toString('base64') } : {});
      }
      if (req.method !== 'POST' || (does !== 'typed' && !Object.hasOwn(save, does))) return end(404, { wrong: ['There is nothing like that here.'] });
      let size = 0; const parts = [];
      for await (const d of req) { if ((size += d.length) > 8e6) return end(413, { wrong: ['That file is too big. Keep it under 5 MB.'] }); parts.push(d); }
      const given = JSON.parse(Buffer.concat(parts).toString() || '{}');
      // What is typed in the page's editor, to show before it is saved. It is kept here, and never written.
      if (does === 'typed') { typed = given; return end(200, {}); }
      // One at a time, and never over a change made somewhere else since this page last looked.
      const run = working.then(async () => {
        if (given.rev && given.rev !== revision(root) && ['site', 'tree', 'edit', 'miles'].includes(does)) stop('Something changed in the project since this page last looked, so that wasn’t saved. Here is how it is now: make your change again.');
        return save[does](root, given);
      });
      working = run.catch(() => {});
      const said = await run;
      return end(200, { said: said || '', state: fs.existsSync(path.join(root, JSON_FILE)) ? await state(root) : null });
    } catch (e) { end(e.wrong ? 409 : 500, { wrong: e.wrong || [`That didn’t work: ${e.message}`] }); }
  });
  mine = await listen(main, port);
  theirs = await listen(show, 0);
  return { url: `http://127.0.0.1:${mine}/`, site: `http://127.0.0.1:${theirs}/`, token, close: () => { for (const s of [main, show]) { s.close(); s.closeAllConnections(); } } };
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.resolve(process.argv[2] || '.');
  if (!fs.statSync(root, { throwIfNoEntry: false })?.isDirectory()) { console.error(`There is no folder ${root}.`); process.exit(1); }
  const { url } = await serve(root, { port: Number(process.env.PORT) || 0 });
  console.log(`Setting up ${path.basename(root)}: ${url}\nKeep this open while you work. Press Ctrl+C when you are done.`);
  if (!process.env.NO_OPEN) execFile(process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'explorer' : 'xdg-open', [url], () => {});
}
