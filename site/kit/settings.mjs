// The project's settings: one file to fill out, site/site.json, and what is wrong with it, as sentences. A project that
// works its settings out with a script can keep them in site/site.config.mjs instead. The guide lists every setting.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { readFooter } from './footer.mjs';
import { checkUses, FILE, loadPedigree, moveUses, readPedigree } from './pedigree.mjs';

const JSON_FILE = 'site/site.json', SCRIPT = 'site/site.config.mjs';
const GUIDE = 'See “The settings” in the kit’s reference.md.';
const fail = wrong => { throw Object.assign(new Error(wrong.join('\n')), { wrong }); };
const isText = s => typeof s === 'string' && !!s.trim();
const has = (root, f) => fs.existsSync(path.join(root, f));

/** Whether a folder is a project's own: it has the settings in it. */
export const isProject = root => has(root, JSON_FILE) || has(root, SCRIPT);

/** What is in site/site.json, finished or not. */
export function loadSettings(root) {
  if (!has(root, JSON_FILE)) fail([`There is no ${JSON_FILE}. ${has(root, SCRIPT) ? 'Move to it first, with --to-json.' : GUIDE}`]);
  try { return JSON.parse(fs.readFileSync(path.join(root, JSON_FILE), 'utf8').replace(/^\uFEFF/, '')); }
  catch (e) { fail([`${JSON_FILE} can’t be read: ${e.message}. Look just before that place for a comma or a quotation mark too many, or missing.`]); }
}

/** The settings, or an error with what is wrong in `wrong`. */
export async function readSettings(root) {
  if (has(root, JSON_FILE) && has(root, SCRIPT)) fail([`There are two files of settings, ${JSON_FILE} and ${SCRIPT}. Take one out.`]);
  let site;
  if (has(root, JSON_FILE)) site = loadSettings(root);
  else if (has(root, SCRIPT)) site = (await import(pathToFileURL(path.join(root, SCRIPT)).href)).default;
  else fail([`There is no ${JSON_FILE}. ${GUIDE}`]);
  const old = site?.uses, tree = readPedigree(root, site?.name);
  const wrong = checkSettings(site);
  if (old && tree.uses) wrong.push(`The family tree is in two places, uses and ${FILE}. Take uses out.`);
  else if (tree.uses) { site = { ...site, uses: tree.uses }; wrong.push(...tree.wrong); }
  // Everything at once. With nothing else wrong, build() says what the footer lacks.
  if (wrong.length && site && typeof site === 'object') wrong.push(...readFooter({ ...site, cite: site.cite === undefined ? { page: 'cite/' } : site.cite, license: site.license === undefined ? { page: 'license/' } : site.license }).wrong);
  if (wrong.length) fail(wrong);
  return site;
}

// Every setting there is. What is needed says what it is for, and `off` is how to go without one that can be.
const NEEDED = {
  name: ['the project’s name'], tagline: ['the line under the name', s => typeof s === 'string', '""'], mark: ['the logo’s file'], icon: ['the file of the picture in the browser’s tab'],
  cite: ['{ "page": … }, where How to cite goes', s => isText(s?.page), 'false'], license: ['{ "page": …, "text": … }, where License goes, and the license’s file', s => isText(s?.page) && isText(s?.text), 'false'],
  footer: ['the links at the foot of every page', s => s && typeof s === 'object'], readme: ['{ "tldr": … }, for the top of README.md', s => isText(s?.tldr) || isText(s?.omit), '{ "omit": "why" }'],
  pages: ['the list of pages with words of your own', s => Array.isArray(s) && s.length > 0]
};
const OPTIONAL = ['nav', 'uses', 'styles', 'docs', 'kit', 'note', 'home', 'navLabel', 'about'];   // about: the footer says what became of it

/** What is wrong with the settings, as sentences. What the footer and the licenses lack, they say themselves. */
export function checkSettings(site) {
  if (!site || typeof site !== 'object' || Array.isArray(site)) return [`The settings are not a list of names and values. ${GUIDE}`];
  const wrong = [], known = [...Object.keys(NEEDED), ...OPTIONAL];
  for (const k of Object.keys(site)) if (!known.includes(k)) wrong.push(`${k} is not a setting. The settings are ${known.filter(x => x !== 'about').join(', ')}.`);
  for (const [k, [what, ok = isText, off]] of Object.entries(NEEDED)) {
    if (ok(site[k]) || (off === 'false' && site[k] === false)) continue;
    if (k === 'footer' && (site.about || site.footer === undefined)) continue;   // the footer's own check has better words for these
    wrong.push(`${k} is ${site[k] === undefined ? 'missing' : 'not filled in'}: ${what}${off ? `, or ${off} to go without` : ''}.`);
  }
  for (const [i, m] of (site.nav || []).entries()) {
    const at = isText(m?.label) ? `The menus: ${m.label}` : `The menus: number ${i + 1}`, items = m?.items;
    if (!isText(m?.label) && !isText(m?.html)) wrong.push(`${at} needs its name, in "label".`);
    if (items ? !Array.isArray(items) || !items.length || items.some(x => !isText(x?.label) || !isText(x?.href)) : !isText(m?.href)) wrong.push(items ? `${at} opens a list. Each line in it needs its name, in "label", and its address, in "href".` : `${at} needs its address, in "href", or a list of its own, in "items".`);
  }
  const PARTS = { path: 'its address, in "path", such as guide/index.html', title: 'its title, in "title"', description: 'a sentence that says what it is, in "description"', body: 'the name of its file in site/pages/, in "body"' };
  for (const [i, p] of (Array.isArray(site.pages) ? site.pages : []).entries()) for (const k of Object.keys(PARTS)) if (!isText(p?.[k]) && !(k === 'body' && typeof p?.body === 'function')) wrong.push(`The page ${[p?.title, p?.path].find(isText) || `number ${i + 1}, in "pages",`} needs ${PARTS[k]}.`);
  if (site.uses) wrong.push(...checkUses(site.uses, site.name));
  return wrong;
}

/** site/site.json, as text, from settings that a script makes. Fails when something in them can't be written down. */
export function toJson(site) {
  const wrong = [], look = (v, at) => {
    if (typeof v === 'function') {
      const page = /^pages\[(\d+)\]\.body$/.exec(at), p = page && site.pages[page[1]];
      wrong.push(p ? `The words of the page ${p.title || p.path} are made by your script. Put the function that makes them in a file in site/pages/, such as gallery.mjs, with “export default”, and give that file’s name as the page’s body. The setup page can do this for you.` : `Your script works out ${at} as it runs, and site.json can only hold what it comes to. Write that down in its place.`);
    }
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) look(x, Array.isArray(v) ? `${at}[${k}]` : at ? `${at}.${k}` : k);
  };
  look(site, '');
  if (wrong.length) fail(wrong);
  return JSON.stringify(site, null, 2) + '\n';
}

/** Moves older settings to site/site.json and site/pedigree/, and says what to do next. */
export async function moveToJson(root) {
  const script = has(root, SCRIPT) && !has(root, JSON_FILE);
  if (!script && !has(root, JSON_FILE)) fail([`There is no ${SCRIPT} to move from.`]);
  const site = JSON.parse(toJson(script ? (await import(pathToFileURL(path.join(root, SCRIPT)).href)).default : loadSettings(root)));
  if (!script && !site.uses) fail([`There is a ${JSON_FILE} already.`]);
  if (site.uses && loadPedigree(root)) fail([`There is a ${FILE} already.`]);
  const tree = !!site.uses;
  fs.writeFileSync(path.join(root, JSON_FILE), toJson(moveUses(root, site)));
  return `Wrote ${JSON_FILE}${tree ? `, and the family tree in ${FILE}, with its icons beside it` : ''}. Look ${tree ? 'them' : 'it'} over,${script ? ` take out ${SCRIPT},` : ''} and build.`;
}
