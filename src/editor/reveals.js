// draft.inator: Tools → Check anonymity…. For the copy the preview control shows (a reader's values per
// condition), places that may still say what the copy conceals, found by rules (no language model): the writers'
// names and the app's other identity terms, citations of their own work (flagged, never removed), phrases such as
// "our previous work", acknowledgement and funding sections, their own sites, front-matter fields the copy conceals,
// earlier spellings and passages that can't be read, numbering the copy leaves pointing at nothing, and the app's own
// findings (`findings`). Each is a suggestion a person confirms or dismisses: nothing is changed unasked (CLAUDE.md:
// nothing guessed silently). Findings are bound to the text and the reader context they were made for
// (accessRevision), so a stale one is dropped, never applied somewhere else. Pure: no window, no document.

import { hasAccess, findAccess, resolveAccess, readerContext, concealFor, accessCatalog, sourceOffset, writeNatural, writeBlock, selectorText } from './access.js';
import { codeFinder } from './code.js';

/** The kinds of finding, in the order the check lists them, with their headings. */
export const REVEAL_RULES = Object.freeze({
  problem: 'Passages that can’t be read',
  spelling: 'Earlier spellings',
  host: 'Found by the app',
  name: 'Names',
  'self-citation': 'Citations of the writers’ own work',
  phrase: 'Phrases that point to the writers',
  section: 'Acknowledgements, funding, and similar sections',
  site: 'The writers’ own sites',
  field: 'Front-matter fields this copy conceals',
  numbering: 'Numbering in this copy',
  footnote: 'Footnotes whose note is outside their passage'
});

// Phrases that say "we wrote this before". Each a whole-phrase rule; case doesn't matter.
const PHRASES = [
  /\b(?:our|my)\s+(?:own\s+)?(?:previous|earlier|prior|recent|past|published)\s+(?:work|works|study|studies|paper|papers|article|articles|research|findings|results|analysis|analyses|report|reports|experiments?|survey|book|chapter|thesis)\b/gi,
  /\b(?:we|I)\s+(?:have\s+)?(?:previously|earlier|recently|already|first)\s+(?:showed|shown|reported|found|described|demonstrated|published|proposed|argued|developed|introduced|presented)\b/gi,
  /\b(?:we|I)\s+previously\b/gi,
  /\bas\s+(?:we|I)\s+(?:have\s+)?(?:showed|shown|reported|argued|described|found|noted)\s+(?:in|elsewhere|before|previously)\b/gi,
  /\b(?:in|see)\s+(?:our|my)\s+(?:previous|earlier|prior|companion|forthcoming)\b/gi,
  /\b(?:our|my)\s+(?:lab|laboratory|group|research\s+group|team|institute|department|university)\b/gi
];
// Section headings that name people or money.
const SECTION = /^(#{1,6})[ \t]+(?:\d+[.)]?\s+)?(acknowledge?ments?|funding(?:\s+(?:information|sources?|statement))?|financial\s+support|author\s+contributions?|contributions|conflicts?\s+of\s+interests?|competing\s+interests?|declaration\s+of\s+interests?|data\s+(?:and\s+code\s+)?availability|ethics(?:\s+statement)?|about\s+the\s+authors?|correspondence)\b[^\n]*$/gim;
// Paragraphs that thank or fund, without a heading.
const THANKS = /^(?:we|I)\s+(?:would\s+like\s+to\s+)?(?:thank|are\s+grateful|gratefully\s+acknowledge|acknowledge)\b[^\n]*|^(?:this\s+(?:work|research|study|project)\s+(?:was|is)\s+(?:supported|funded|made\s+possible)|funded\s+by|supported\s+by)\b[^\n]*/gim;

// A phrase without the writers in it, where taking them out leaves good English: "our previous work" → "previous work",
// "our lab" → "a lab". Else a stand-in the writer types over.
function neutral(words) {
  const m = /^((?:in|see)\s+)?(?:our|my)\s+(?:own\s+)?([\s\S]+)$/i.exec(words);
  // "we previously showed" → "earlier work showed".
  const we = /^we\s+(?:have\s+)?(?:previously|earlier)\s+([a-z]+)$/i.exec(words);
  if (we) return (words[0] === 'W' ? 'Earlier' : 'earlier') + ' work ' + we[1];
  if (!m) return '[withheld]';
  const rest = /^(?:lab|laboratory|group|research\s+group|team|institute|department|university)$/i.test(m[2]) ? (/^i/i.test(m[2]) ? 'an ' : 'a ') + m[2] : m[2];
  const out = (m[1] || '') + rest;
  return /^[A-Z]/.test(words) ? out[0].toUpperCase() + out.slice(1) : out;
}

const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Names, from front matter values or the app's identity terms: strings ("Ada Lovelace", "Lovelace, Ada") or objects
 * ({ name } or { given, family }). Returns [{ full, family }] (family: the surname, for citations and cues).
 */
export function personNames(list) {
  const out = [];
  for (const a of [].concat(list || [])) {
    let full = '', family = '';
    if (typeof a === 'string') full = a.trim();
    else if (a && typeof a === 'object') {
      full = String(a.name || a.full || [a.given, a.family].filter(Boolean).join(' ') || '').trim();
      family = String(a.family || '').trim();
    }
    if (!full) continue;
    if (/,/.test(full)) { const [f, g] = full.split(',').map(x => x.trim()); family ||= f; full = g ? `${g} ${f}` : f; }
    family ||= full.split(/\s+/).pop();
    if (!out.some(x => x.full === full)) out.push({ full, family });
  }
  return out;
}

/** The writers given in front matter (the parsed object): `author`, `authors`, `byline`. */
export function namesFromFrontMatter(values) {
  if (!values || typeof values !== 'object') return [];
  return personNames([values.author, values.authors, values.byline].flat().filter(Boolean));
}

/** Every writer the check knows by name: the front matter's, then the app's identity terms' (as personNames gives them). */
export function writersOf({ frontMatter, identity } = {}) {
  return personNames([...namesFromFrontMatter(frontMatter).map(a => a.full), ...[].concat(identity?.names || [])]);
}

const hostOf = u => { try { return new URL(/^[a-z]+:\/\//i.test(u) ? u : 'https://' + u).hostname.replace(/^www\./, '').toLowerCase(); } catch { return ''; } };

/** A short, stable fingerprint of a text and a reader context: what a finding was made for (FNV-1a, 32 bits). */
export function accessRevision(text, context) {
  const ctx = context && typeof context === 'object' ? Object.keys(context).sort().map(k => `${k}=${[].concat(context[k] instanceof Set ? [...context[k]] : context[k]).map(String).sort().join(',')}`).join(';') : '';
  const s = `${ctx}\u0000${String(text ?? '')}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return `r${h.toString(36)}-${s.length}`;
}

/**
 * The selector a one-click fix writes for this copy: each condition whose chosen value conceals something
 * (`audience:reviewer`). Bare for the default condition when the host accepts only the bare spelling. null if none.
 */
export function concealingSelector(context, host) {
  const cat = accessCatalog(host), ctx = readerContext(context, cat), terms = [];
  for (const [cond, vals] of ctx.values) {
    const c = cat.conditions.get(cond);
    const hiding = [...vals].filter(v => c?.values.get(v)?.conceal?.length);
    if (hiding.length) terms.push({ condition: cond, values: hiding, qualified: !(cat.forms && !cat.forms.has('qualified') && cond === cat.defaultCondition) });
  }
  return terms.length ? selectorText(terms) : null;
}

/**
 * Check a text's copy for one reader: what it may still reveal.
 * @param {string} text  The article (the editor's body).
 * @param {object} o
 * @param {object} o.context  The reader's values per condition (the preview control's).
 * @param {object} o.host  The host's declaration (mountEditor's `access`).
 * @param {{ names?, sites?, terms? }} [o.identity]  The app's identity terms (its `identity()`).
 * @param {object} [o.frontMatter]  The page's front matter values (names and concealed fields come from it).
 * @param {Array<{ id, note?, authors? }>} [o.works]  The works list (DRAFT_WORKS): a work whose `authors` (or `note`)
 *   names a writer makes a citation of it a self-citation.
 * @param {string} [o.keyword]  The citation keyword (default 'cite').
 * @param {Array} [o.findings]  The app's own findings for this copy (hostFindings' result).
 * @returns {{ revision, conceal: string[], findings: Array<{ rule, start, end, text, message, revision,
 *   fix: null | { kind: 'wrap'|'wrap-block'|'spelling', start, end, replace, selector?, put? } }> }}   (`put`: what the
 *   copy's readers get in its place, `selector`: who they are; anonymity.js rewrites the fix with other words)
 *   In the order of the rules, then of the text. `fix.replace` is what the one-click fix writes over [start, end).
 */
export function checkReveals(text, o = {}) {
  text = String(text ?? '');
  const cat = accessCatalog(o.host), kw = o.keyword || 'cite';
  const revision = accessRevision(text, o.context);
  const conceal = concealFor(o.context, cat);
  const hidesAuthors = conceal.has('authors');
  const ident = o.identity || {};
  const fm = o.frontMatter && typeof o.frontMatter === 'object' ? o.frontMatter : {};
  const people = hidesAuthors ? writersOf({ frontMatter: fm, identity: ident }) : [];
  const works = new Map((o.works || []).map(w => [w.id, w]));
  const sites = (hidesAuthors ? [].concat(ident.sites || []) : []).map(s => ({ raw: s, host: hostOf(s), path: (String(s).replace(/^[a-z]+:\/\//i, '').split('/').slice(1).join('/') || '').replace(/\/$/, '').toLowerCase() })).filter(s => s.host);
  const terms = hidesAuthors ? [].concat(ident.terms || []).map(String).filter(t => t.trim().length > 1) : [];
  const fieldTerms = [...conceal].filter(k => k.startsWith('field:')).flatMap(k => { const v = fm[k.slice(6)]; return [].concat(v ?? []).filter(x => typeof x === 'string' && x.trim().length > 1).map(x => ({ field: k.slice(6), value: x.trim() })); });
  const found = findAccess(text, cat);
  const copy = resolveAccess(text, o.context, cat);
  const inCode = codeFinder(text);
  const out = [];
  // Where a stretch is in this copy: in the text outside every passage (a fix can wrap it), in a passage's own
  // wording for this copy (change it there), or not shown.
  const shown = copy.segments.map(s => ({ start: s.at, end: s.at + (s.to - s.from), inside: found.items.some(it => s.at >= it.start && s.at < it.end) }));
  const where = (a, z) => { const r = shown.find(x => a >= x.start && z <= x.end); return r ? (r.inside ? 'passage' : 'text') : null; };
  const sel = concealingSelector(o.context, cat);
  const inlineOK = !cat.forms || cat.forms.has('inline'), blockOK = !cat.forms || cat.forms.has('block');
  const wrapFix = (a, z, put) => (sel && inlineOK ? { kind: 'wrap', selector: sel, put, start: a, end: z, replace: writeNatural({ [sel]: put, otherwise: text.slice(a, z) }) } : null);
  const blockFix = (a, z) => (sel && blockOK ? { kind: 'wrap-block', selector: sel, put: '', start: a, end: z, replace: writeBlock({ cases: [{ selector: sel, text: '' }], otherwise: text.slice(a, z) }) } : null);
  const add = (rule, a, z, message, put = '[withheld]', fixable = true) => {
    const w = where(a, z);
    if (!w || out.some(h => h.rule === rule && a < h.end && z > h.start)) return;
    out.push({ rule, start: a, end: z, text: text.slice(a, z), message: w === 'passage' ? message + ' It is in this copy’s wording of a passage: change it there.' : message,
      fix: fixable && w === 'text' && !/\n[ \t]*\n/.test(text.slice(a, z)) ? wrapFix(a, z, put) : null });
  };

  for (const p of copy.problems) {
    const r = p.rewrite;
    out.push({ rule: p.spelling ? 'spelling' : 'problem', start: r ? r.start : p.start, end: r ? r.end : p.end, text: p.line ? text.slice(r ? r.start : p.start, r ? r.end : p.end) : '',
      message: p.line ? `Line ${p.line}, column ${p.column}: ${p.message}` : p.message, fix: r ? { kind: 'spelling', start: r.start, end: r.end, replace: r.replace } : null });
  }

  for (const f of o.findings || []) out.push({ rule: 'host', ...f, fix: null });

  // Citations (whole markers): a self-citation when a cited work's authors, its note, or the marker's cue name a
  // writer. Flagged, never removed: the writer chooses neutral wording or keeps the citation.
  const cites = [...text.matchAll(new RegExp(`\\{\\s*${escapeRe(kw)}\\s+((?:[^{}\\\\]|\\\\.)*)\\}`, 'g'))].filter(m => !inCode(m.index));
  const inCite = (a, z) => cites.some(m => a >= m.index && z <= m.index + m[0].length);
  for (const m of cites) {
    const body = m[1], ids = body.split(';').map(x => x.trim().split(/[\s|]/)[0].replace(/^local:/, '')).filter(Boolean);
    const cues = [...body.matchAll(/\b(?:cue|note):"((?:[^"\\]|\\.)*)"/g)].map(c => c[1]);
    const hit = people.find(a => ids.some(id => { const w = works.get(id); return w && ((w.authors || []).some(n => personNames([n])[0]?.family === a.family) || new RegExp(`\\b${escapeRe(a.family)}\\b`).test(w.note || '')); })
      || cues.some(c => new RegExp(`\\b${escapeRe(a.family)}\\b`).test(c)));
    if (hit) add('self-citation', m.index, m.index + m[0].length, `Cites work by ${hit.full}, one of the writers. Flagged, not removed: a reader may take it as a self-citation. Cite it in the third person, or keep it if it belongs.`, '', false);
  }

  // Names and the app's other terms, outside citations: the full name, then the surname alone.
  const lookFor = (rule, needle, message, put) => {
    for (const m of text.matchAll(new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(needle)}(?![\\p{L}\\p{N}])`, 'gu'))) {
      const z = m.index + m[0].length;
      if (inCode(m.index) || inCite(m.index, z) || out.some(h => (h.rule === 'name' || h.rule === 'field') && m.index < h.end && z > h.start)) continue;
      add(rule, m.index, z, message(m[0]), put);
    }
  };
  for (const a of people) for (const [name, what] of [[a.full, 'the name of a writer'], [a.family, `the surname of ${a.full}, a writer`]]) if (name && name.length > 1) lookFor('name', name, s => `“${s}” is ${what}.`, '[Author]');
  for (const t of terms) lookFor('name', t, s => `“${s}” is one of the app’s identity terms.`, '[withheld]');
  for (const f of fieldTerms) lookFor('field', f.value, s => `“${s}” is the page’s ${f.field}, which this copy conceals.`, '[withheld]');

  if (hidesAuthors) {
    for (const re of PHRASES) for (const m of text.matchAll(re)) if (!inCode(m.index)) add('phrase', m.index, m.index + m[0].length, `“${m[0]}” tells readers the writers wrote earlier work. Consider neutral wording.`, neutral(m[0]));
    // Sections, heading to the next heading of the same or a higher level: wrapped whole, as a block.
    for (const m of text.matchAll(SECTION)) {
      if (inCode(m.index)) continue;
      const level = m[1].length, rest = text.slice(m.index + m[0].length);
      const next = new RegExp(`\\n#{1,${level}}[ \\t]`).exec(rest);
      let z = m.index + m[0].length + (next ? next.index : rest.length);
      while (z > m.index && /\s/.test(text[z - 1])) z--;
      const w = where(m.index, m.index + m[0].length);
      if (!w) continue;
      out.push({ rule: 'section', start: m.index, end: z, text: text.slice(m.index, z), message: `The “${m[2]}” section usually names people, places, or funders. Leave it out of this copy, or give it neutral wording.`, fix: w === 'text' ? blockFix(m.index, z) : null });
    }
    for (const m of text.matchAll(THANKS)) {
      const z = m.index + m[0].length;
      if (inCode(m.index) || out.some(h => h.rule === 'section' && m.index >= h.start && m.index < h.end)) continue;
      const w = where(m.index, z);
      if (!w) continue;
      out.push({ rule: 'section', start: m.index, end: z, text: m[0], message: 'Thanks or funding can name the writers’ colleagues, places, and grants.', fix: w === 'text' ? blockFix(m.index, z) : null });
    }
    // The writers' own sites: any address (a link or bare) on one of their hosts (and path, when one is given).
    for (const m of text.matchAll(/\bhttps?:\/\/[^\s)<>\]"]+|\b(?:www\.)[^\s)<>\]"]+/gi)) {
      if (inCode(m.index)) continue;
      const h = hostOf(m[0]), path = m[0].replace(/^[a-z]+:\/\//i, '').split('/').slice(1).join('/').toLowerCase();
      const s = sites.find(x => (h === x.host || h.endsWith('.' + x.host)) && (!x.path || path.startsWith(x.path)));
      if (!s) continue;
      let a = m.index, z = a + m[0].length;
      const link = /\[([^\]\n]*)\]\($/.exec(text.slice(0, a));
      if (link && text[z] === ')') { a -= link[0].length; z++; }
      add('site', a, z, `${m[0]} is on ${s.raw}, one of the writers’ own sites.`, '[link withheld]');
    }
  }

  // Numbering: what this copy refers to that it no longer has.
  if (copy.text !== text) {
    const labelsIn = t => new Set([...t.matchAll(/\blabel:((?:fig|tab):[a-z0-9][a-z0-9_-]*)/g), ...t.matchAll(/\{#(eq:[a-z0-9][a-z0-9_-]*)\}/g)].map(m => m[1]));
    const have = labelsIn(copy.text), had = labelsIn(text);
    for (const m of text.matchAll(/\{ref\s+([a-z]+:[a-z0-9][a-z0-9_-]*)\}/g)) {
      if (!had.has(m[1]) || have.has(m[1]) || !where(m.index, m.index + m[0].length)) continue;
      out.push({ rule: 'numbering', start: m.index, end: m.index + m[0].length, text: m[0], message: `This copy refers to ${m[1]}, which it leaves out: readers would see a reference to nothing.`, fix: null });
    }
    const marks = t => new Set([...t.matchAll(/\[\^([^\]\s]+)\](?!:)/g)].map(m => m[1])), defs = t => new Set([...t.matchAll(/^\[\^([^\]\s]+)\]:/gm)].map(m => m[1]));
    const rm = marks(copy.text), rd = defs(copy.text);
    for (const m of text.matchAll(/\[\^([^\]\s]+)\](:)?/g)) {
      const def = !!m[2], id = m[1];
      if (!where(m.index, m.index + m[0].length)) continue;
      if (def ? !rm.has(id) && marks(text).has(id) : !rd.has(id) && defs(text).has(id))
        out.push({ rule: 'numbering', start: m.index, end: m.index + m[0].length, text: m[0], message: def ? `Footnote ${id}’s note stays in this copy, but the text that refers to it is left out.` : `Footnote ${id} is referred to in this copy, but its note is left out.`, fix: null });
    }
  }

  // Footnotes used only inside an access passage whose note is defined outside it: every copy that leaves the passage
  // out still carries the note, which can say what the passage withholds. Found for every copy, not only this one.
  const isDef = (t, i) => /^\[\^[^\]\s]+\]:/.test(t.slice(i)) && (i === 0 || t[i - 1] === '\n');
  const footRefs = [...text.matchAll(/\[\^([^\]\s]+)\]/g)].filter(m => !inCode(m.index)).map(m => ({ id: m[1], at: m.index, end: m.index + m[0].length, def: isDef(text, m.index) }));
  const partsOf = it => (it.kind === 'inline' ? it.options.map(o => [o.valueStart, o.valueEnd])
    : [...it.cases.map(c => c.part), it.otherwise?.part].filter(Boolean).map(p => [p.start, p.end]));
  for (const def of footRefs.filter(r => r.def)) {
    const uses = footRefs.filter(r => !r.def && r.id === def.id);
    if (!uses.length) continue;
    const it = found.items.find(x => uses.every(u => u.at >= x.start && u.end <= x.end) && partsOf(x).some(([a, z]) => uses.some(u => u.at >= a && u.end <= z)));
    if (!it || (def.at >= it.start && def.at < it.end)) continue;
    // Said once: this replaces the numbering finding for the same note.
    for (let k = out.length - 1; k >= 0; k--) if (out[k].rule === 'numbering' && out[k].start === def.at) out.splice(k, 1);
    const line = text.slice(0, it.start).split('\n').length;
    out.push({ rule: 'footnote', start: def.at, end: def.end, text: text.slice(def.at, def.end), message: `Footnote ${def.id} is used only inside the access passage at line ${line}, but its note is defined outside it, so copies that leave that wording out still carry the note. ${it.kind === 'inline' ? 'Write the passage as a block, with the note inside the part that uses it.' : 'Move the note inside the passage, into the part that uses it.'}`, fix: null });
  }

  onlyFixesThatWork(text, out, cat);
  const order = Object.keys(REVEAL_RULES);
  const findings = out.map(h => ({ ...h, revision })).sort((x, y) => order.indexOf(x.rule) - order.indexOf(y.rule) || x.start - y.start);
  return { revision, conceal: [...conceal], findings, copy: copy.text };
}

// Where a place is that can't hold an access passage, said for the writer; null when it isn't one of these.
const HOLDERS = { table: 'a table’s title or caption', figure: 'a figure’s own details', box: 'a box’s title or settings' };
function holderAt(text, at) {
  const from = text.lastIndexOf('\n\n', at) + 1, open = [...text.slice(from, at).matchAll(/\{\s*([a-z][\w-]*)/gi)].filter(m => HOLDERS[m[1].toLowerCase()]).pop();
  return open ? HOLDERS[open[1].toLowerCase()] : 'an equation, a tag, or a hidden note';
}
/**
 * Keep a one-click wrap only where a passage can be read: inside a table's caption, a figure's details, an equation,
 * or a hidden comment the tags would be plain words, the name would still be there, and each try would nest another.
 * Read with the passages in place, all at once; any not read then is tried alone, so one bad place spoils no other.
 */
function onlyFixesThatWork(text, out, cat) {
  const wraps = out.filter(h => h.fix?.kind === 'wrap').sort((a, b) => a.start - b.start);
  if (!wraps.length) return;
  const works = list => {
    let t = '', at = 0;
    const starts = new Map();
    for (const h of list) {
      if (h.fix.start < at) continue;   // overlaps the one before: tried alone
      t += text.slice(at, h.fix.start); starts.set(t.length, h); t += h.fix.replace; at = h.fix.end;
    }
    return new Set(findAccess(t + text.slice(at), cat).items.map(it => starts.get(it.start)).filter(Boolean));
  };
  const good = works(wraps);
  for (const h of wraps) {
    if (good.has(h) || works([h]).has(h)) continue;
    h.fix = null;
    h.message += ` It is in ${holderAt(text, h.start)}, where one copy can’t read differently from the others: reword it there for everyone, or mark it OK.`;
  }
}

/**
 * Whether the page has anything for Tools → Check anonymity… to check, in any copy the app offers, not only the one
 * the preview control shows: the menu item is grayed out when it hasn't. Leans to on: only a page the check could say
 * nothing about grays it out. In order, the cheap ones first:
 *   'app'      the app has a check of its own (`host.findings`), whose answer isn't known until it is asked;
 *   'passage'  an access passage, a near miss, or an earlier spelling in the text, or a problem in the declaration;
 *   'names'    some copy conceals the writers, there is wording, and no name is known: the check says so;
 *   'found'    the rules find something in the text for some copy.
 * Without passages every copy is the whole text, and copies differ only in what they conceal, so one run of the rules
 * for a reader with every value (concealing all that any copy does) stands for all of them.
 * @param {string} text
 * @param {object} o  checkReveals' options (without `context` and `findings`).
 * @returns {null | 'app' | 'passage' | 'names' | 'found'}
 */
export function revealsToCheck(text, o = {}) {
  text = String(text ?? '');
  const cat = accessCatalog(o.host);
  if (typeof o.host?.findings === 'function') return 'app';
  if (hasAccess(text) || cat.problems.length) return 'passage';
  const context = Object.fromEntries([...cat.conditions.values()].map(c => [c.id, [...c.values.keys()]]));
  const conceal = concealFor(context, cat);
  if (!text.trim() || !conceal.size) return null;   // the other rules need a passage
  if (conceal.has('authors') && !writersOf(o).length) return 'names';
  return checkReveals(text, { ...o, context }).findings.length ? 'found' : null;
}

/**
 * The app's findings (its `findings(copy)` result), made safe and bound to the copy they were made for: each
 * { message, start?, end? (offsets in the copy's text), text? } becomes a finding located in the source where it can
 * be (resolveAccess's `segments`), with `revision`. Anything else is dropped.
 */
export function hostFindings(list, copy, revision) {
  const out = [];
  for (const f of Array.isArray(list) ? list : []) {
    if (!f || typeof f.message !== 'string' || !f.message.trim()) continue;
    const a = Number.isInteger(f.start) ? sourceOffset(copy.segments, f.start) : -1;
    const z = Number.isInteger(f.end) && a >= 0 ? sourceOffset(copy.segments, f.end, true) : a;
    out.push({ rule: 'host', start: a, end: Math.max(a, z), text: typeof f.text === 'string' ? f.text : a >= 0 ? copy.source.slice(a, Math.max(a, z)) : '', message: f.message.trim(), revision });
  }
  return out;
}

/** Apply one finding's fix to the text: the new text, and where the change is ({ start, end } in the new text). */
export function applyFix(text, hit) {
  const f = hit.fix;
  if (!f || text.slice(f.start, f.end) !== (f.was ?? hit.text)) return null;
  let replace = f.replace;
  if (f.kind === 'wrap-block') {
    if (f.start > 0 && text[f.start - 1] !== '\n') replace = '\n' + replace;
    if (f.end < text.length && text[f.end] !== '\n') replace += '\n';
  }
  return { text: text.slice(0, f.start) + replace + text.slice(f.end), start: f.start, end: f.start + replace.length };
}
