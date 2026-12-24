#!/usr/bin/env node
// Keeps the documentation honest (test/docs.test.js runs it; or `node tools/docs-check.js`):
//   - every export of src/editor/*.js is named in docs/api.md,
//   - every option mountEditor reads, and every host event, is named in docs/api.md,
//   - every relative link in the repository's Markdown (README.md, AGENTS.md, CHANGELOG.md, docs/, examples/)
//     points at a file that exists, and an anchor on a Markdown link at a heading that exists.
// Plain Node, no dependencies. It reads the source as text: a regular expression per kind of export, nothing clever.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Every name a module exports: `export function|const|let|class NAME`, and `export { a, b as c }` (c). */
export function exportsOf(source) {
  const names = new Set();
  for (const m of source.matchAll(/^export\s+(?:async\s+)?(?:function\*?|const|let|var|class)\s+([A-Za-z_$][\w$]*)/gm)) names.add(m[1]);
  for (const m of source.matchAll(/^export\s*\{([^}]*)\}/gm)) {
    for (const part of m[1].split(',')) { const n = part.trim().split(/\s+as\s+/).pop(); if (n) names.add(n); }
  }
  return [...names];
}

/** { 'src/editor/x.js': [names] } for every module in src/editor. */
export function editorExports(root = ROOT) {
  const dir = path.join(root, 'src/editor');
  return Object.fromEntries(fs.readdirSync(dir).filter(f => f.endsWith('.js')).sort()
    .map(f => ['src/editor/' + f, exportsOf(fs.readFileSync(path.join(dir, f), 'utf8'))]));
}

/** The options mountEditor reads: `o.name` in editor.js, file-menu.js, and versions.js, and `options.name` in host.js. */
export function editorOptions(root = ROOT) {
  const names = new Set();
  const src = rel => fs.readFileSync(path.join(root, rel), 'utf8').replace(/^\s*(\/\/|\*).*$/gm, '');
  for (const rel of ['src/editor/editor.js', 'src/editor/file-menu.js', 'src/editor/versions.js']) {
    for (const m of src(rel).matchAll(/\bo\.([a-z][A-Za-z]*)/g)) names.add(m[1]);
  }
  const details = /export function detailsFields[\s\S]*?\n\}/.exec(src('src/editor/host.js'));
  for (const m of (details ? details[0] : '').matchAll(/\boptions\.([a-z][A-Za-z]*)/g)) names.add(m[1]);
  return [...names].sort();
}

/** The events `editor.on()` accepts (HOST_EVENTS in host.js). */
export function hostEvents(root = ROOT) {
  const m = /HOST_EVENTS\s*=\s*Object\.freeze\(\[([^\]]*)\]/.exec(fs.readFileSync(path.join(root, 'src/editor/host.js'), 'utf8'));
  return m ? [...m[1].matchAll(/'([^']+)'/g)].map(x => x[1]) : [];
}

/** Whether `doc` names `name` in code: `name`, `name(…)`, or `name: …` inside backticks. */
export const names = (doc, name) => new RegExp('`' + name.replace(/[$]/g, '\\$') + '(?![\\w$])[^`\\n]*`').test(doc);

/** What docs/api.md leaves out: { exports: ['file: name'], options: [...], events: [...] }. */
export function undocumented(root = ROOT) {
  const doc = fs.readFileSync(path.join(root, 'docs/api.md'), 'utf8');
  const exports = Object.entries(editorExports(root)).flatMap(([file, list]) => list.filter(n => !names(doc, n)).map(n => `${file}: ${n}`));
  const options = editorOptions(root).filter(n => !names(doc, n));
  const events = hostEvents(root).filter(n => !doc.includes(`'${n}'`));
  return { exports, options, events };
}

// ---------- Links ----------

/** GitHub's anchor for a heading: lower case, punctuation dropped (letters, digits, spaces, _ and - kept), spaces → -. */
export function slug(heading) {
  return heading.trim().toLowerCase()
    .replace(/<[^>]+>/g, '').replace(/`/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-');
}

/** The text outside fenced code and inline code, so `](x)` in an example isn't taken for a link. */
function prose(md, { inline = true } = {}) {
  let out = '', fence = null;
  for (const line of md.split('\n')) {
    const f = /^\s{0,3}(`{3,}|~{3,})/.exec(line);
    if (fence) { if (f && f[1][0] === fence[0] && f[1].length >= fence.length) fence = null; out += '\n'; continue; }
    if (f) { fence = f[1]; out += '\n'; continue; }
    out += (inline ? line.replace(/(`+)[\s\S]*?\1/g, '') : line) + '\n';
  }
  return out;
}

/** The anchors a Markdown file has: one per heading (GitHub numbers repeats: x, x-1, x-2), and explicit ids. */
export function anchorsOf(md) {
  const seen = new Map(), out = new Set();
  for (const m of prose(md, { inline: false }).matchAll(/^#{1,6}\s+(.+?)\s*#*\s*$/gm)) {
    const s = slug(m[1]), n = seen.get(s) || 0;
    out.add(n ? `${s}-${n}` : s); seen.set(s, n + 1);
  }
  for (const m of md.matchAll(/\bid="([^"]+)"/g)) out.add(m[1]);
  return out;
}

/** The Markdown files whose links are checked. */
export function markdownFiles(root = ROOT) {
  const out = ['README.md', 'AGENTS.md', 'CHANGELOG.md', 'CLAUDE.md'].filter(f => fs.existsSync(path.join(root, f)));
  const walk = rel => {
    for (const e of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
      const r = path.posix.join(rel, e.name);
      if (e.isDirectory()) walk(r); else if (e.name.endsWith('.md')) out.push(r);
    }
  };
  for (const d of ['docs', 'examples']) if (fs.existsSync(path.join(root, d))) walk(d);
  return out;
}

/** Relative links that don't resolve: [{ file, link, why }]. */
export function brokenLinks(root = ROOT) {
  const bad = [], anchors = new Map();
  const anchorsFor = rel => { if (!anchors.has(rel)) anchors.set(rel, anchorsOf(fs.readFileSync(path.join(root, rel), 'utf8'))); return anchors.get(rel); };
  for (const file of markdownFiles(root)) {
    const text = prose(fs.readFileSync(path.join(root, file), 'utf8'));
    const links = [...text.matchAll(/\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g), ...text.matchAll(/\bhref="([^"]+)"/g)].map(m => m[1]);
    for (const link of links) {
      if (/^[a-z][a-z0-9+.-]*:/i.test(link)) continue;   // http:, https:, mailto:
      const [target, anchor] = link.split('#');
      const rel = target ? path.posix.normalize(path.posix.join(path.posix.dirname(file), decodeURI(target))) : file;
      if (rel.startsWith('..')) { bad.push({ file, link, why: 'outside the repository' }); continue; }
      if (!fs.existsSync(path.join(root, rel))) { bad.push({ file, link, why: 'no such file' }); continue; }
      if (anchor && rel.endsWith('.md') && !anchorsFor(rel).has(decodeURI(anchor))) bad.push({ file, link, why: `no heading #${anchor} in ${rel}` });
    }
  }
  return bad;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const u = undocumented(), links = brokenLinks();
  const problems = [...u.exports.map(x => `undocumented export ${x}`), ...u.options.map(x => `undocumented option ${x}`),
    ...u.events.map(x => `undocumented event ${x}`), ...links.map(l => `${l.file}: ${l.link} (${l.why})`)];
  for (const p of problems) console.log(p);
  console.log(problems.length ? `${problems.length} problem(s)` : 'docs ok');
  process.exit(problems.length ? 1 : 0);
}
