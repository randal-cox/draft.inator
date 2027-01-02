// The family tree's own folder, site/pedigree/: pedigree.json, with the descendants and the ancestors, and their icons
// beside it. An icon named as its project is, such as draft-inator.svg, finds its project by itself.
import fs from 'node:fs';
import path from 'node:path';

export const FOLDER = 'site/pedigree/', FILE = FOLDER + 'pedigree.json';
export const same = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
export const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const KNOWN = ['page', 'say', 'notices', 'descendants', 'ancestors'], isText = s => typeof s === 'string' && !!s.trim();

/** pedigree.json as it is, or null when there is none. Fails with a sentence when it can't be read. */
export function loadPedigree(root) {
  const f = path.join(root, FILE);
  if (!fs.existsSync(f)) return null;
  try { return JSON.parse(fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '')); }
  catch (e) { const wrong = [`${FILE} can’t be read: ${e.message}. Look just before that place for a comma or a quotation mark too many, or missing.`]; throw Object.assign(new Error(wrong[0]), { wrong }); }
}

/** The pedigree as the pages use it, and what is wrong with it: { uses, wrong }. */
export function readPedigree(root, name) {
  const p = loadPedigree(root), wrong = [], used = new Set();
  if (!p) return { uses: undefined, wrong };
  const icons = fs.readdirSync(path.join(root, FOLDER)).filter(f => /\.(?:svg|png|jpe?g|webp)$/i.test(f));
  for (const k of Object.keys(p)) if (!KNOWN.includes(k)) wrong.push(`${FILE}: ${k} is not one of its settings: ${KNOWN.join(', ')}.`);
  for (const k of ['descendants', 'ancestors']) if (p[k] !== undefined && !Array.isArray(p[k])) { wrong.push(`${FILE}: ${k} is a list.`); p[k] = []; }
  const withIcon = u => {
    if (!u || typeof u !== 'object') return u;
    const { icon, ...rest } = u, file = icon || icons.find(f => same(f.replace(/\.\w+$/, '')) === same(u.name)), at = icon?.startsWith('@') ? icon.slice(1) : file && FOLDER + file;
    if (at) { used.add(at); if (!fs.existsSync(path.join(root, at))) wrong.push(`${u.name}’s icon isn’t there: ${at}`); }
    if (u.logo) wrong.push(`${u.name} has a logo: here it is called icon, and is a file in ${FOLDER}`);
    return { ...rest, ...(at ? { logo: at } : {}), ...(Array.isArray(u.uses) ? { uses: u.uses.map(withIcon) } : {}) };
  };
  const uses = { page: p.page || 'site/pedigree.html', say: p.say || '', ...(p.notices ? { notices: p.notices } : {}), projects: (p.ancestors || []).map(withIcon), usedBy: (p.descendants || []).map(withIcon) };
  for (const f of icons) if (!used.has(FOLDER + f)) wrong.push(`${FOLDER}${f} belongs to no project here. Name it as its project is named, or write it in that project’s icon.`);
  // One with no answer about going out with yours is asked about, and never passed over.
  return { uses, wrong: [...wrong, ...checkUses({ ...uses, projects: uses.projects.map(u => (u && typeof u === 'object' ? { ...u, ships: u.ships ?? null } : u)) }, name)] };
}

/** What each project still needs, as sentences. One that was found for you is on no page until someone has filled it in. */
export function checkUses(uses, name) {
  const wrong = [];
  for (const [list, kind, need] of [['usedBy', 'a descendant', { href: 'its address' }], ['projects', 'an ancestor', { href: 'its address', by: 'who made it', version: 'its version', license: 'its license' }]]) for (const [i, u] of (uses[list] || []).entries()) {
    if (!isText(u?.name)) { wrong.push(`Number ${i + 1} of the ${kind.split(' ')[1]}s needs a name.`); continue; }
    const gone = Object.entries(need).filter(([k]) => !isText(u[k])).map(([k, what]) => `${k}, ${what}`);
    if (gone.length) wrong.push(`${u.name}, ${kind}, needs ${gone.join('; ')}.`);
    if (u.ships === null) wrong.push(`${u.name}, ${kind}: does it go out with ${name}? Write true or false for ships.`);
  }
  return wrong;
}

/** Moves `uses` from older settings into the folder, its icons too: returns the settings without it. */
export function moveUses(root, { uses, ...rest }) {
  if (!uses) return rest;
  fs.mkdirSync(path.join(root, FOLDER), { recursive: true });
  const entry = ({ logo, ...u }) => {
    let icon;
    if (logo) { const from = path.join(root, logo), to = path.basename(logo); icon = fs.existsSync(from) ? to : logo; if (/^site\/(?:logos|pedigree)\//.test(logo)) { if (fs.existsSync(from) && logo !== FOLDER + to) fs.copyFileSync(from, path.join(root, FOLDER, to)); } else icon = '@' + logo; }
    const { name, ...more } = u;
    return { name, ...(icon ? { icon } : {}), ...more, ...(Array.isArray(u.uses) ? { uses: u.uses.map(x => (typeof x === 'string' ? x : entry(x))) } : {}) };
  };
  // Where the logos came from goes with them.
  const from = path.join(root, 'site/logos/README.md'), to = path.join(root, FOLDER, 'README.md');
  if (fs.existsSync(from) && !fs.existsSync(to)) fs.copyFileSync(from, to);
  savePedigree(root, { page: uses.page, ...(uses.notices ? { notices: uses.notices } : {}), say: uses.say || '', descendants: (uses.usedBy || []).map(entry), ancestors: (uses.projects || []).map(u => ({ ...entry(u), ships: u.ships ?? null })) });
  return rest;
}
export const savePedigree = (root, p) => { fs.mkdirSync(path.join(root, FOLDER), { recursive: true }); fs.writeFileSync(path.join(root, FILE), JSON.stringify(p, null, 2) + '\n'); };
