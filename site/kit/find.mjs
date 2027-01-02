// What a project is built with, and who uses it, read from the files that are already there: package.json and what it
// installed, folders of other people's code, and your other projects' own lists. Nothing is run, and nothing is looked up
// on the web. What can't be read is left blank, and the builder waits for a person to fill it in.
import fs from 'node:fs';
import path from 'node:path';
import { readLicense } from './licenses.mjs';
import { FILE, FOLDER, loadPedigree, same, savePedigree, slug } from './pedigree.mjs';

const site = u => String(u || '').replace(/^git\+/, '').replace(/^git@github\.com:/, 'https://github.com/').replace(/^(?:github:)?([\w.-]+\/[\w.-]+)$/, 'https://github.com/$1').replace(/^(?:git|ssh):\/\/(?:git@)?/, 'https://').replace(/\.git(#.*)?$/, '');
const place = u => site(u).toLowerCase().replace(/[#?].*$/, '').replace(/^https?:\/\/(?:www\.)?|\/+$/g, '');
const LICENSE = /^(?:licen[cs]e|copying|unlicense)(?:[.-][\w.-]*)?$/i, LOGO = /^(?:logo|icon|mark)\.(?:svg|png)$/i;
const TOOLS = {
  node: { name: 'Node.js', href: 'https://nodejs.org/', by: 'The OpenJS Foundation and Node.js contributors', license: 'MIT', ships: false, note: 'Node.js is a trademark of the OpenJS Foundation.' },
  jekyll: { name: 'Jekyll', href: 'https://jekyllrb.com/', by: 'Tom Preston-Werner and Jekyll contributors', version: 'The version GitHub Pages runs', license: 'MIT', ships: false }
};
const UNREAD = ['requirements.txt', 'pyproject.toml', 'Pipfile', 'environment.yml', 'Gemfile', 'Cargo.toml', 'go.mod', 'composer.json', 'pom.xml', 'build.gradle', 'Package.swift', 'DESCRIPTION', 'renv.lock'];

const files = d => { try { return fs.readdirSync(d); } catch { return []; } };
const json = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const isDir = f => fs.statSync(f, { throwIfNoEntry: false })?.isDirectory() || false;

/** What one folder of someone's code says about itself. */
function about(dir, name) {
  const pkg = json(path.join(dir, 'package.json')) || {}, license = files(dir).find(f => LICENSE.test(f)), text = license ? fs.readFileSync(path.join(dir, license), 'utf8') : '';
  const readme = files(dir).find(f => /^(?:readme|source)\.md$/i.test(f)), says = readme ? fs.readFileSync(path.join(dir, readme), 'utf8') : '';
  const npm = /npm[^\n]{0,12}?((?:@[\w.-]+\/)?[a-z][\w.-]*)@(\d[\w.-]*)/i.exec(says);
  const makers = [...text.matchAll(/^\W*(?:portions\s+)?copyright\s+(?=\(c\)|©|\d{4})(?:\(c\)|©)?[\s\d,+–-]*(?:present\b)?[\s,]*(?:by\s+)?(.+)$/gim)].map(m => m[1].replace(/\s*[<(](?:https?:|[^<(]*@)[^>)]*[>)]/g, '').replace(/\s*all rights reserved.*/i, '').replace(/[\s.,]+$/, '').replace(/ other contributors$/, ' others')).filter(Boolean);
  const who = pkg.author ? (pkg.author.name || String(pkg.author)).replace(/\s*[<(].*$/, '') : [...new Set(makers)].slice(0, 3).join(', and ');
  const version = pkg.version || /\bversion\b[^\d\n]{0,12}(\d+\.\d+[\w.-]*)/i.exec(says)?.[1] || npm?.[2] || '', { found } = text ? readLicense(text) : { found: [] };
  return { name: pkg.name || name, href: site(pkg.homepage || pkg.repository?.url || (typeof pkg.repository === 'string' ? pkg.repository : '')) || (npm ? `https://www.npmjs.com/package/${npm[1]}` : ''), by: who.replace(/\.$/, ''), version: version && `Version ${version}`,
    license: (typeof pkg.license === 'string' ? pkg.license : pkg.license?.type) || found.join(' AND '), file: license && path.join(dir, license), logo: files(dir).find(f => LOGO.test(f)), inside: files(dir).filter(f => /third.?party|notice/i.test(f) && /\.(?:txt|md)$/i.test(f)).map(f => path.join(dir, f)) };
}

// Folders named vendor or third_party, wherever they are, each with the projects in it that have a license of their own.
function vendored(root) {
  const out = [], look = (dir, deep) => { for (const f of files(dir)) {
    const at = path.join(dir, f);
    if (f.startsWith('.') || f === 'node_modules' || !isDir(at) || fs.lstatSync(at).isSymbolicLink()) continue;
    if (/^(?:vendor|third[_-]party)$/i.test(f)) { for (const p of files(at)) if (isDir(path.join(at, p)) && files(path.join(at, p)).some(x => LICENSE.test(x))) out.push([p, path.join(at, p)]); } else if (deep) look(at, deep - 1);
  } };
  look(root, 4);
  return out;
}

/** What is not in the settings yet: { ancestors, descendants, copies: [[from, to]], notes, from: { file: [names] } }. `others` are folders of your other
 *  projects, or a folder with them in it. */
export function find(root, settings, tree, others = []) {
  const listed = tree.ancestors || [], ancestors = [], descendants = [], copies = [], notes = [], from = {}, rel = f => path.relative(root, f).split(path.sep).join('/');
  const known = u => [...listed, ...ancestors].some(p => same(p.name) === same(u.name) || (u.href && place(p.href) === place(u.href)) || (u.text && [p.text, ...(p.more || []).map(([, f]) => f)].includes(u.text)));
  const keep = (from, to) => { if (!fs.existsSync(path.join(root, to))) copies.push([from, to]); return to; };
  const add = (u, ships, dir, file) => {
    from[file] ||= [];
    const inside = dir && !rel(dir).split('/').includes('node_modules'), at = f => (inside ? rel(f) : null);
    const text = u.file && (at(u.file) || (ships === false ? '' : `site/licenses/${slug(u.name)}.txt`)), entry = { name: u.name, href: u.href || '', by: u.by || '', version: u.version || '', license: u.license || '', ...(text ? { text } : {}), ...(inside && u.inside?.length ? { more: u.inside.map(f => [`Notices that come with ${u.name}`, rel(f)]) } : {}), ships, what: '', ...(u.note ? { note: u.note } : {}), ...(u.uses?.length ? { uses: u.uses } : {}) };
    if (known(entry)) return;
    if (u.logo) keep(path.join(dir, u.logo), `${FOLDER}${slug(u.name)}${path.extname(u.logo)}`);   // the icon's name says whose it is
    if (text && !inside) keep(u.file, text);
    ancestors.push(entry);
    from[file].push(entry.name);
  };
  const pkg = json(path.join(root, 'package.json')) || {}, lock = json(path.join(root, 'package-lock.json'))?.packages || {}, modules = path.join(root, 'node_modules');
  const installed = n => { const dir = path.join(modules, n), l = lock[`node_modules/${n}`] || {}; return isDir(dir) ? [about(dir, n), dir] : [{ name: n, version: l.version && `Version ${l.version}`, license: l.license, href: `https://www.npmjs.com/package/${n}` }]; };
  for (const [set, ships] of [[pkg.dependencies, null], [pkg.optionalDependencies, null], [pkg.peerDependencies, false], [pkg.devDependencies, false]]) for (const n of Object.keys(set || {})) {
    const [u, dir] = installed(n), turn = ships === false ? [] : Object.keys((dir ? json(path.join(dir, 'package.json')) : lock[`node_modules/${n}`])?.dependencies || {});
    if (turn.length) {
      const more = new Set(), walk = names => { for (const x of names) if (x !== n && !more.has(x)) { more.add(x); walk(Object.keys((json(path.join(modules, x, 'package.json')) || lock[`node_modules/${x}`])?.dependencies || {})); } };
      walk(turn);
      const all = [...more], past = all.filter(x => !turn.includes(x));
      notes.push(`${n} brings ${all.length} more with it: ${all.slice(0, 8).join(', ')}${all.length > 8 ? `, and ${all.length - 8} others` : ''}.${past.length ? ` The tree stops at what ${n} uses itself, so ${past.length} of them ${past.length === 1 ? 'isn’t' : 'aren’t'} in it.` : ''} If any go out with yours, list them as ancestors too, with their licenses, so that License counts them.`);
    }
    add({ ...u, uses: turn.map(t => { const [x] = installed(t); return { name: x.name, href: x.href, license: x.license || '' }; }) }, ships, dir, 'package.json');
    if (!dir) notes.push(`${n} isn’t installed here, so its maker and its license file couldn’t be read. Run npm install, and look again.`);
  }
  for (const [n, dir] of vendored(root)) add(about(dir, n), null, dir, `${rel(path.dirname(dir))}/`);
  if (pkg.engines?.node || Object.values(pkg.scripts || {}).some(s => /\bnode\b/.test(s))) { const v = /\d+(?:\.\d+)*/.exec(pkg.engines?.node || '')?.[0]; add({ ...TOOLS.node, version: v ? `Version ${v} or newer` : '' }, false, null, 'package.json'); }
  if (fs.existsSync(path.join(root, '_config.yml')) || settings.docs) add(TOOLS.jekyll, false, null, fs.existsSync(path.join(root, '_config.yml')) ? '_config.yml' : 'GitHub Pages');
  for (const f of UNREAD) if (fs.existsSync(path.join(root, f))) notes.push(`${f} is here, and isn’t one this can read: add what it lists yourself.`);

  // Who uses this one, from the lists your other projects keep.
  const mine = [pkg.repository?.url || pkg.repository, settings.footer?.github, /^url:\s*"?([^"\s]+)/m.exec(fs.existsSync(path.join(root, 'CITATION.cff')) ? fs.readFileSync(path.join(root, 'CITATION.cff'), 'utf8') : '')?.[1]].filter(x => typeof x === 'string').map(place);
  for (const o of others) {
    const at = path.resolve(o);
    if (!isDir(at)) { notes.push(`There is no folder ${o}.`); continue; }
    const near = [at, ...files(at).map(f => path.join(at, f))].filter(d => isDir(d) && path.resolve(d) !== path.resolve(root)), lists = near.filter(d => fs.existsSync(path.join(d, 'site/site.json')));
    for (const d of near) if (fs.existsSync(path.join(d, 'site/site.config.mjs'))) notes.push(`${path.basename(d)} keeps its settings in a script, which isn’t run from here, so its list wasn’t read.`);
    for (const d of lists) {
      const s = json(path.join(d, 'site/site.json')), theirs = json(path.join(d, FILE))?.ancestors || s?.uses?.projects || [], cff = path.join(d, 'CITATION.cff');
      if (!s?.name || !theirs.some(p => same(p.name) === same(settings.name) || mine.includes(place(p.href)))) continue;
      if ([...(tree.descendants || []), ...descendants].some(u => same(u.name) === same(s.name))) continue;
      const mark = s.mark && path.join(d, s.mark);
      if (mark && fs.existsSync(mark)) keep(mark, `${FOLDER}${slug(s.name)}${path.extname(mark)}`);
      descendants.push({ name: s.name, href: (fs.existsSync(cff) && /^url:\s*"?([^"\s]+)/m.exec(fs.readFileSync(cff, 'utf8'))?.[1]) || (typeof s.footer?.github === 'string' ? s.footer.github : ''), what: '' });
    }
  }
  return { ancestors, descendants, copies, notes, from };
}

// Only those with the names in `only`, where there is one, and what goes with them.
function pick(all, only) {
  if (!only) return all;
  const out = [...all.ancestors, ...all.descendants].filter(u => !only.includes(u.name)).map(u => `${FOLDER}${slug(u.name)}.`);
  return { ...all, ancestors: all.ancestors.filter(u => only.includes(u.name)), descendants: all.descendants.filter(u => only.includes(u.name)), copies: all.copies.filter(([, to]) => !out.some(o => to.startsWith(o))) };
}

/** Puts what it found in site/pedigree/, with the icons and licenses that go with it, and says what is left for a person. */
export function findInto(root, settings, others, only) {
  if (settings.uses) { const wrong = ['The family tree has a folder of its own now. Move yours there first, with --to-json.']; throw Object.assign(new Error(wrong[0]), { wrong }); }
  const tree = loadPedigree(root) || { page: 'site/pedigree.html', say: 'Each project it is built with, and its license.' }, { ancestors, descendants, copies, notes } = pick(find(root, settings, tree, others), only), all = [...descendants, ...ancestors], lines = [];
  if (all.length) {
    for (const [from, to] of copies) { fs.mkdirSync(path.dirname(path.join(root, to)), { recursive: true }); fs.copyFileSync(from, path.join(root, to)); }
    savePedigree(root, { ...tree, descendants: [...(tree.descendants || []), ...descendants], ancestors: [...(tree.ancestors || []), ...ancestors] });
  }
  lines.push(ancestors.length ? `Ancestors, now in ${FILE}: ${ancestors.map(p => p.name).join(', ')}.` : 'Ancestors: none that aren’t listed already.');
  if (others.length) lines.push(descendants.length ? `Descendants: ${descendants.map(p => p.name).join(', ')}. They go on a public page, so take out any project that isn’t public.` : 'Descendants: none that aren’t listed already.');
  else lines.push('Descendants: to look for them, name the folder your other projects are in, such as --find ..');
  const icons = new Set(files(path.join(root, FOLDER)).map(f => same(f.replace(/\.\w+$/, '')))), bare = all.filter(p => !icons.has(same(p.name)));
  if (bare.length) lines.push(`No icon came with these. Where one has an official logo, and its rules let you use it, save it in ${FOLDER} by this name:`, ...bare.map(p => `  ${p.name}: ${slug(p.name)}.svg, or .png`));
  if (all.length) lines.push('Say what each one does here, if you like. Some of the rest may be blank: build, and it says what to fill in.');
  return [...lines, ...new Set(notes)].join('\n');
}
