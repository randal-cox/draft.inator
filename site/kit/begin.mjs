// What a project has, and what it needs to use the kit: for a new project, one that has an older copy, and one that is ready.
// look() changes nothing and says what begin() would do. setup.mjs shows it, and waits for a yes.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { FILE, loadPedigree, moveUses, slug } from './pedigree.mjs';
import { toJson } from './settings.mjs';
import { readLicense } from './licenses.mjs';
import { emptyMilestones } from './milestones.mjs';

const JSON_FILE = 'site/site.json', SCRIPT = 'site/site.config.mjs';
export const STARTER = '<!-- starter -->';
/** The usual licenses, and a friendly sentence for the top of the License page. */
export const SAYS = { 'MIT': 'Use it for anything, and keep this notice with your copy.', 'BSD-3-Clause': 'Use it for anything, keep this notice with your copy, and don’t use our names to promote yours.', 'Apache-2.0': 'Use it for anything, and keep the license and notices with your copy.', 'MPL-2.0': 'Use it for anything. If you change these files and give them out, share those changes.', 'GPL-3.0': 'Use it and change it. If you give out something built from it, share that under the same license.', 'Unlicense': 'Use it for anything. Nothing is asked in return.' };
/** Which usual license a text is, word for word, or ''. */
export const usual = t => { const { found, rest } = t ? readLicense(t) : { found: [], rest: [] }; return found.length === 1 && !rest.length && SAYS[found[0]] ? found[0] : ''; };
/** The file that says what changed in each release, or ''. */
export const changes = root => fs.readdirSync(root).find(f => /^(?:changelog|changes|history|news)\.md$/i.test(f)) || '';
/** What's new as a page, drawn from that file. */
export const NEWS = f => ({ path: 'news/index.html', title: 'What’s new', description: 'Each release, and what changed.', body: `@${f}` });
const json = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const text = f => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };
const git = (root, ...a) => { const r = spawnSync('git', ['-C', root, ...a], { encoding: 'utf8' }); return r.status === 0 ? r.stdout.trim() : null; };
const web = u => (/github\.com[:/]([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/.exec(u || '') || [])[1];
const files = dir => fs.readdirSync(dir, { recursive: true }).filter(f => fs.statSync(path.join(dir, f)).isFile());
const sameKit = (a, b) => files(a).every(f => fs.existsSync(path.join(b, f)) && fs.readFileSync(path.join(a, f)).equals(fs.readFileSync(path.join(b, f))));

/** The settings a project's script makes, as it is now, and not as it was when first read. */
const fromScript = async root => { const f = path.join(root, SCRIPT); return (await import(`${pathToFileURL(f).href}?at=${fs.statSync(f).mtimeMs}-${Date.now()}`)).default; };

// Pages whose words the script makes itself. Each gets a file: the script as it is, giving only that page's words.
const made = (root, site) => (site.pages || []).flatMap((p, i) => {
  if (typeof p.body !== 'function') return [];
  let f = `${slug(p.title)}.mjs`;
  for (let n = 2; fs.existsSync(path.join(root, 'site/pages', f)); n++) f = `${slug(p.title)}-${n}.mjs`;
  return [{ i, f, title: p.title, words: p.body }];
});
/** Writes those files, and fails, with none of them left, unless each gives the very words the script does. */
async function writeMade(root, site) {
  const list = made(root, site), script = text(path.join(root, SCRIPT)), put = [], same = async (at, p) => { try { return await (await import(pathToFileURL(at).href)).default() === await p.words(); } catch { return false; } };
  for (const p of list) {
    const at = path.join(root, 'site/pages', p.f);
    fs.mkdirSync(path.dirname(at), { recursive: true });
    fs.writeFileSync(at, `// The words of ${p.title}, moved here from ${SCRIPT}.\n` + script.replace(/(\bfrom\s*|\bimport\s*\(?\s*)(['"])(\.\.?\/)/g, (m, a, q, up) => a + q + (up === './' ? '../' : '../../')).replace(/^export default\b/m, 'const settings =').trimEnd() + `\n\nexport default settings.pages[${p.i}].body;\n`);
    put.push(at);
    if (!await same(at, p)) { for (const f of put) fs.rmSync(f); const wrong = [`The words of the page ${p.title} are made in ${SCRIPT}, and couldn’t be moved by themselves. Put the function that makes them in a file in site/pages/, such as ${p.f}, with “export default”, and give that file’s name as the page’s body.`]; throw Object.assign(new Error(wrong[0]), { wrong }); }
    site.pages[p.i] = { ...site.pages[p.i], body: p.f };
  }
}

/** Older settings, with the links of the footer in their places and no more of what has gone. `home` is the website's
 *  address: a link that starts with it is to a page of the project's own. */
export function newer(old, home = '') {
  const { about, ...site } = old, footer = { ...site.footer };
  delete footer.reportProblem;
  if (footer.builtWith) { if (!site.uses) footer.pedigree = footer.builtWith; delete footer.builtWith; }
  const roles = { 'whatsnew': 'whatsNew', 'milestones': 'milestones', 'roadmap': 'milestones', 'github': 'github' }, gone = ['reportaproblem', 'license', 'builtwith', 'pedigree', 'howtocite'];
  for (const l of about || []) {
    const k = (l.label || '').toLowerCase().replace(/[^a-z]/g, '');
    if (roles[k]) footer[roles[k]] ??= l.href; else if (!gone.includes(k)) (footer.more ||= []).push({ href: l.href, label: l.label });
  }
  const own = h => (home && typeof h === 'string' && h.startsWith(home) && h.length > home.length ? h.slice(home.length) : h);
  for (const k of Object.keys(footer)) footer[k] = k === 'more' ? footer.more.map(l => ({ ...l, href: own(l.href) })) : own(footer[k]);
  return { ...site, pages: (site.pages || []).map(p => ({ ...p })), ...(site.license && !site.license.summary ? { license: { sums: true, ...site.license } } : {}), footer, readme: site.readme || { tldr: '' } };
}

const homeOf = root => /^url:\s*"?([^"\s]+)/m.exec(text(path.join(root, 'CITATION.cff')))?.[1]?.replace(/\/?$/, '/') || '';

/** The project on GitHub, as each of its own files says it: [[owner/name, where it says so]]. */
export function githubAt(root) {
  const pkg = json(path.join(root, 'package.json')) || {}, cff = text(path.join(root, 'CITATION.cff'));
  return [[web(git(root, 'remote', 'get-url', 'origin')), 'Git'], [web(pkg.repository?.url || pkg.repository), 'package.json'], [web(/^repository-code:\s*"?([^"\s]+)/m.exec(cff)?.[1]), 'CITATION.cff']].filter(([r]) => r);
}

/** What the files that are already there say about a new project. What they don't say is left blank. */
export function firstSettings(root) {
  const pkg = json(path.join(root, 'package.json')) || {}, cff = text(path.join(root, 'CITATION.cff')), one = k => new RegExp(`^${k}:\\s*"?([^"\\n]*?)"?\\s*$`, 'm').exec(cff)?.[1] || '';
  const repo = githubAt(root)[0]?.[0], github = repo ? `https://github.com/${repo}` : '';
  const license = fs.readdirSync(root).find(f => /^(?:licen[cs]e|copying)(?:\.(?:md|txt))?$/i.test(f)) || 'LICENSE', name = one('title') || pkg.name || path.basename(root), about = pkg.description || '', log = changes(root), say = SAYS[usual(text(path.join(root, license)))];
  return {
    name, tagline: '', mark: 'site/mark.svg', icon: 'site/icon.svg', nav: [], cite: { page: 'site/cite.html' }, license: { page: 'site/license.html', text: license, ...(say ? { say } : {}), sums: true },
    footer: { ...(log ? { whatsNew: 'news/' } : github ? { whatsNew: `${github}/releases` } : {}), milestones: 'milestones/', ...(github ? { github } : {}) }, readme: { tldr: about },
    ...(fs.existsSync(path.join(root, '_config.yml')) ? { docs: true } : {}),
    pages: [
      { path: 'index.html', home: true, title: name, description: about || name, body: 'home.html' },
      { path: 'milestones/index.html', title: 'Milestones', description: 'What is done, what is under way, and what is planned.', body: fs.existsSync(path.join(root, 'information/milestones.json')) ? '@information/milestones.json' : '@site/milestones.json' },
      ...(log ? [NEWS(log)] : [])
    ]
  };
}

/** What the project is, and what would happen to it: { kind, does, first }. `first` is what a person has to do before that. */
export async function look(root, kit) {
  const has = f => fs.existsSync(path.join(root, f)), does = [], first = [], ready = has(JSON_FILE), old = !ready && has(SCRIPT);
  let site = null, report = false;
  if (path.resolve(root) === os.homedir() || path.resolve(root) === path.parse(path.resolve(root)).root) return { kind: 'nowhere', does, first: ['This isn’t a project’s folder. Go to your project’s folder in the terminal, and run this again.'] };
  if (ready && old !== true && has(SCRIPT)) first.push(`There are two files of settings, ${JSON_FILE} and ${SCRIPT}. Take out the one you don’t use.`);
  if (ready) { site = json(path.join(root, JSON_FILE)); if (!site) first.push(`${JSON_FILE} can’t be read. Look in it for a comma or a quotation mark too many, or missing.`); }
  if (old) {
    try {
      const was = await fromScript(root);
      report = !!was.footer?.reportProblem || (was.about || []).some(l => /^report a problem$/i.test((l.label || '').trim()));
      site = newer(was, homeOf(root));
      for (const p of made(root, site)) does.push(`Move the words of ${p.title}, which that script makes, to site/pages/${p.f}.`);
      toJson({ ...site, pages: site.pages.map(p => (typeof p.body === 'function' ? { ...p, body: '' } : p)) });
    } catch (e) { first.push(...(e.wrong || [`${SCRIPT} doesn’t run: ${e.message}`])); }
    does.push(`Write ${JSON_FILE} from your settings, and take out ${SCRIPT}. Notes you wrote in that file aren’t carried over.`);
  }
  const own = path.join(root, site?.kit || 'site/kit'), here = fs.existsSync(own) && fs.realpathSync(own) === fs.realpathSync(kit), fresh = here || (fs.existsSync(own) && sameKit(kit, own));
  if (!fresh) does.unshift(fs.existsSync(own) ? `Put the new kit in ${site?.kit || 'site/kit/'}, over the older one.` : 'Put the kit in site/kit/. It is a small folder, and nothing is installed.');
  if (site?.uses) { if (loadPedigree(root)) first.push(`The family tree is in two places, the settings and ${FILE}. Take one out.`); else does.push(`Move what you are built with to ${FILE}, with its icons beside it. The footer calls it Pedigree now.`); }
  if (report) does.push('Take “Report a problem” out of the footer. GitHub is there, and is where people report one.');
  if (!ready && !old) does.push(`Write ${JSON_FILE}, with what your files already say. You fill in the rest here.`);
  const changes = (old || ready) && does.length > 0, dirty = changes && git(root, 'status', '--porcelain', '--untracked-files=no');
  if (dirty) first.push('You have changes that aren’t committed. Commit them first, so that you can see what this changes, and undo it.');
  const kept = changes && git(root, 'rev-parse', '--git-dir') === null ? 'This folder isn’t in Git, so this can’t be undone. Make a copy of it first.' : '';
  return { kind: ready ? 'ready' : old ? 'older' : 'new', does, first, kept };
}

/** Does what look() says. Fails, with nothing changed, while there is something to do first. */
export async function begin(root, kit) {
  const { kind, first, does } = await look(root, kit);
  if (first.length) throw Object.assign(new Error(first.join('\n')), { wrong: first });
  const site = kind === 'new' ? firstSettings(root) : kind === 'older' ? newer(await fromScript(root), homeOf(root)) : json(path.join(root, JSON_FILE)), own = path.join(root, site.kit || 'site/kit');
  if (kind === 'older') await writeMade(root, site);
  if (!fs.existsSync(own) || fs.realpathSync(own) !== fs.realpathSync(kit)) fs.cpSync(kit, own, { recursive: true });
  if (kind !== 'ready' || site.uses) {
    const all = toJson(moveUses(root, JSON.parse(toJson(site))));
    fs.mkdirSync(path.join(root, 'site'), { recursive: true });
    fs.writeFileSync(path.join(root, JSON_FILE), all);
    if (kind === 'older') fs.rmSync(path.join(root, SCRIPT));
  }
  if (kind === 'new' && site.pages[1].body === '@site/milestones.json' && !fs.existsSync(path.join(root, 'site/milestones.json'))) fs.writeFileSync(path.join(root, 'site/milestones.json'), JSON.stringify(emptyMilestones(site.name, new Date().toISOString().slice(0, 10)), null, 2) + '\n');
  return does;
}

/** A page to begin from. It says that it is one, and the check does too, until its first line is taken out. */
export const starter = (page, name) => `${STARTER}\n` + (page.home ? `<section class="hero">
  <div class="wrap">
    <div>
      <h1>What it does, in a few words</h1>
      <p class="lede">${name} is for … It helps them …</p>
      <p class="go"><a class="button" href="@milestones/">See what is done</a></p>
    </div>
  </div>
</section>
<section class="wrap tldr">
  <h2>Why use it</h2>
  <ul>
    <li><strong>The first reason.</strong> One or two sentences.</li>
    <li><strong>The second reason.</strong> One or two sentences.</li>
    <li><strong>The third reason.</strong> One or two sentences.</li>
  </ul>
</section>
` : `<article class="wrap top narrow">
  <h1>${page.title}</h1>
  <p>Your words go here.</p>
</article>
`);
