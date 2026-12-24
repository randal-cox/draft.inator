// draft.inator: Tools → Check anonymity. Places where the reviewer copy may still say who wrote the paper, found by
// rules (no language model): the authors' names, citations of the authors' own work, phrases such as "our previous
// work", acknowledgement and funding sections, the authors' own sites, earlier spellings of audience passages, and
// numbering that the reviewer copy would leave pointing at nothing. Each is a suggestion a person confirms or
// dismisses: nothing is changed unasked (CLAUDE.md: nothing guessed silently). Pure: no window, no document.

import { findAudience, visibleRanges, resolveAudience, writeInline, writeBlock, REVIEWERS } from './audience.js';
import { codeFinder } from './code.js';

/** The kinds of finding, in the order the check lists them, with their headings. */
export const ANONYMITY_RULES = Object.freeze({
  problem: 'Passages that can\'t be read',
  spelling: 'Earlier spellings',
  name: 'Author names',
  'self-citation': 'Citations of the authors’ own work',
  phrase: 'Phrases that point to the authors',
  section: 'Acknowledgements, funding, and similar sections',
  site: 'The authors’ own sites',
  numbering: 'Numbering in the reviewer copy'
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

const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * The authors' names, from front matter values or a host's list: strings ("Ada Lovelace", "Lovelace, Ada") or objects
 * ({ name } or { given, family }). Returns [{ full, family }] (family: the surname, for citations and cues).
 */
export function authorNames(list) {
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

/** The authors given in front matter (the parsed object): `author`, `authors`, `byline`. */
export function authorsFromFrontMatter(values) {
  if (!values || typeof values !== 'object') return [];
  return authorNames([values.author, values.authors, values.byline].flat().filter(Boolean));
}

const hostOf = u => { try { return new URL(/^[a-z]+:\/\//i.test(u) ? u : 'https://' + u).hostname.replace(/^www\./, '').toLowerCase(); } catch { return ''; } };

/**
 * Check a text's reviewer copy for things that may identify its authors.
 * @param {string} text  The article (the editor's body).
 * @param {object} [o]
 * @param {Array} [o.authors]  The authors (authorNames' input).
 * @param {string[]} [o.sites]  The authors' own sites (addresses or host names: "example.org", "github.com/ada").
 * @param {Array<{ id, note?, authors? }>} [o.works]  The works list (DRAFT_WORKS): a work whose `authors` (or `note`)
 *   names an author makes a citation of it a self-citation.
 * @param {string} [o.keyword]  The citation keyword (default 'cite').
 * @param {string|string[]} [o.audience]  The copy to check (default 'reviewers').
 * @param {object} [o.access]  The host's grammar, { groups, acceptEarlier } (audience.js, findAudience).
 * @returns {Array<{ rule, start, end, text, message, fix: null | { kind: 'wrap'|'wrap-block'|'spelling', start, end, replace } }>}
 *   In the order of the rules, then of the text. `fix.replace` is what the one-click fix writes over [start, end).
 */
export function checkAnonymity(text, o = {}) {
  text = String(text ?? '');
  const audience = o.audience || REVIEWERS, kw = o.keyword || 'cite';
  const authors = authorNames(o.authors), works = new Map((o.works || []).map(w => [w.id, w]));
  const sites = (o.sites || []).map(s => ({ raw: s, host: hostOf(s), path: (String(s).replace(/^[a-z]+:\/\//i, '').split('/').slice(1).join('/') || '').replace(/\/$/, '').toLowerCase() })).filter(s => s.host);
  const found = findAudience(text, o.access), shown = visibleRanges(text, audience, found);
  const inCode = codeFinder(text);
  const out = [];
  // Where a stretch is in the reviewer copy: in the text outside every passage (a fix can wrap it), or in a passage's
  // own reviewer wording (it has to be changed there), or not shown at all.
  const where = (a, z) => { const r = shown.find(x => a >= x.start && z <= x.end); return r ? (r.inline || r.block ? 'passage' : 'text') : null; };
  const wrapFix = (a, z, review) => ({ kind: 'wrap', start: a, end: z, replace: writeInline({ [REVIEWERS]: review, otherwise: text.slice(a, z) }) });
  const add = (rule, a, z, message, review = '[anonymised]') => {
    const w = where(a, z);
    if (!w || out.some(h => h.rule === rule && a < h.end && z > h.start)) return;
    out.push({ rule, start: a, end: z, text: text.slice(a, z), message: w === 'passage' ? message + ' It is in the reviewer wording of a passage: change it there.' : message,
      fix: w === 'text' && !/\n[ \t]*\n/.test(text.slice(a, z)) ? wrapFix(a, z, review) : null });
  };

  for (const p of found.problems) {
    const r = p.rewrite;
    out.push({ rule: p.spelling ? 'spelling' : 'problem', start: r ? r.start : p.start, end: r ? r.end : p.end, text: text.slice(r ? r.start : p.start, r ? r.end : p.end),
      message: `Line ${p.line}, column ${p.column}: ${p.message}`, fix: r ? { kind: 'spelling', start: r.start, end: r.end, replace: r.replace } : null });
  }

  // Citations (whole markers): a self-citation when a cited work's authors, its note, or the marker's cue name an author.
  const cites = [...text.matchAll(new RegExp(`\\{\\s*${escapeRe(kw)}\\s+((?:[^{}\\\\]|\\\\.)*)\\}`, 'g'))].filter(m => !inCode(m.index));
  const inCite = (a, z) => cites.some(m => a >= m.index && z <= m.index + m[0].length);
  for (const m of cites) {
    const body = m[1], ids = body.split(';').map(x => x.trim().split(/[\s|]/)[0].replace(/^local:/, '')).filter(Boolean);
    const cues = [...body.matchAll(/\b(?:cue|note):"((?:[^"\\]|\\.)*)"/g)].map(c => c[1]);
    const hit = authors.find(a => ids.some(id => { const w = works.get(id); return w && ((w.authors || []).some(n => authorNames([n])[0]?.family === a.family) || new RegExp(`\\b${escapeRe(a.family)}\\b`).test(w.note || '')); })
      || cues.some(c => new RegExp(`\\b${escapeRe(a.family)}\\b`).test(c)));
    if (hit) add('self-citation', m.index, m.index + m[0].length, `Cites work by ${hit.full}, one of the authors. Reviewers may read it as a self-citation; consider "[anonymised]" or citing it in the third person.`, '[anonymised citation]');
  }

  // Names, outside citations (those are self-citations above): the full name, then the surname alone.
  for (const a of authors) {
    for (const [name, what] of [[a.full, 'the name of an author'], [a.family, `the surname of ${a.full}, an author`]]) {
      if (!name || name.length < 2) continue;
      for (const m of text.matchAll(new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(name)}(?![\\p{L}\\p{N}])`, 'gu'))) {
        const z = m.index + m[0].length;
        if (inCode(m.index) || inCite(m.index, z) || out.some(h => h.rule === 'name' && m.index < h.end && z > h.start)) continue;
        add('name', m.index, z, `“${m[0]}” is ${what}.`, '[Author]');
      }
    }
  }

  for (const re of PHRASES) for (const m of text.matchAll(re)) if (!inCode(m.index)) add('phrase', m.index, m.index + m[0].length, `“${m[0]}” tells reviewers the authors wrote earlier work. Consider neutral wording.`, '[anonymised]');

  // Sections, heading to the next heading of the same or a higher level: wrapped whole, as a block for the public copy.
  for (const m of text.matchAll(SECTION)) {
    if (inCode(m.index)) continue;
    const level = m[1].length, rest = text.slice(m.index + m[0].length);
    const next = new RegExp(`\\n#{1,${level}}[ \\t]`).exec(rest);
    let z = m.index + m[0].length + (next ? next.index : rest.length);
    while (z > m.index && /\s/.test(text[z - 1])) z--;
    const w = where(m.index, m.index + m[0].length);
    if (!w) continue;
    out.push({ rule: 'section', start: m.index, end: z, text: text.slice(m.index, z), message: `The “${m[2]}” section usually names people, places, or funders. Leave it out of the reviewer copy, or give reviewers neutral wording.`,
      fix: w === 'text' ? { kind: 'wrap-block', start: m.index, end: z, replace: writeBlock({ cases: [{ audiences: [REVIEWERS], text: '' }], otherwise: text.slice(m.index, z) }) } : null });
  }
  for (const m of text.matchAll(THANKS)) {
    const z = m.index + m[0].length;
    if (inCode(m.index) || out.some(h => h.rule === 'section' && m.index >= h.start && m.index < h.end)) continue;
    const w = where(m.index, z);
    if (!w) continue;
    out.push({ rule: 'section', start: m.index, end: z, text: m[0], message: 'Thanks or funding can name the authors’ colleagues, places, and grants.',
      fix: w === 'text' ? { kind: 'wrap-block', start: m.index, end: z, replace: writeBlock({ cases: [{ audiences: [REVIEWERS], text: '' }], otherwise: m[0] }) } : null });
  }

  // The authors' own sites: any address (a link or bare) on one of their hosts (and path, when one is given).
  for (const m of text.matchAll(/\bhttps?:\/\/[^\s)<>\]"]+|\b(?:www\.)[^\s)<>\]"]+/gi)) {
    if (inCode(m.index)) continue;
    const host = hostOf(m[0]), path = m[0].replace(/^[a-z]+:\/\//i, '').split('/').slice(1).join('/').toLowerCase();
    const s = sites.find(x => (host === x.host || host.endsWith('.' + x.host)) && (!x.path || path.startsWith(x.path)));
    if (!s) continue;
    // A Markdown link is wrapped whole: [text](address).
    let a = m.index, z = a + m[0].length;
    const before = text.slice(0, a), link = /\[([^\]\n]*)\]\($/.exec(before);
    if (link && text[z] === ')') { a -= link[0].length; z++; }
    add('site', a, z, `${m[0]} is on ${s.raw}, one of the authors’ own sites.`, '[link removed for review]');
  }

  // Numbering: what the reviewer copy refers to that it no longer has.
  const review = resolveAudience(text, audience, o.access).text;
  if (review !== text) {
    const labelsIn = t => new Set([...t.matchAll(/\blabel:((?:fig|tab):[a-z0-9][a-z0-9_-]*)/g), ...t.matchAll(/\{#(eq:[a-z0-9][a-z0-9_-]*)\}/g)].map(m => m[1]));
    const have = labelsIn(review), had = labelsIn(text);
    for (const m of text.matchAll(/\{ref\s+([a-z]+:[a-z0-9][a-z0-9_-]*)\}/g)) {
      if (!had.has(m[1]) || have.has(m[1]) || !where(m.index, m.index + m[0].length)) continue;
      out.push({ rule: 'numbering', start: m.index, end: m.index + m[0].length, text: m[0], message: `The reviewer copy refers to ${m[1]}, which it leaves out. Reviewers would see a reference to nothing.`, fix: null });
    }
    const marks = t => new Set([...t.matchAll(/\[\^([^\]\s]+)\](?!:)/g)].map(m => m[1])), defs = t => new Set([...t.matchAll(/^\[\^([^\]\s]+)\]:/gm)].map(m => m[1]));
    const rm = marks(review), rd = defs(review);
    for (const m of text.matchAll(/\[\^([^\]\s]+)\](:)?/g)) {
      const def = !!m[2], id = m[1];
      if (!where(m.index, m.index + m[0].length)) continue;
      if (def ? !rm.has(id) && marks(text).has(id) : !rd.has(id) && defs(text).has(id))
        out.push({ rule: 'numbering', start: m.index, end: m.index + m[0].length, text: m[0], message: def ? `Footnote ${id}’s note stays in the reviewer copy, but the text that refers to it is left out.` : `Footnote ${id} is referred to in the reviewer copy, but its note is left out.`, fix: null });
    }
  }

  const order = Object.keys(ANONYMITY_RULES);
  return out.sort((x, y) => order.indexOf(x.rule) - order.indexOf(y.rule) || x.start - y.start);
}

/** Apply one finding's fix to the text: the new text, and where the change is ({ start, end } in the new text). */
export function applyFix(text, hit) {
  const f = hit.fix;
  if (!f || text.slice(f.start, f.end) !== hit.text) return null;
  let replace = f.replace;
  if (f.kind === 'wrap-block') {
    // A block is lines of its own: a line break before and after when the stretch doesn't start or end one.
    if (f.start > 0 && text[f.start - 1] !== '\n') replace = '\n' + replace;
    if (f.end < text.length && text[f.end] !== '\n') replace += '\n';
  }
  return { text: text.slice(0, f.start) + replace + text.slice(f.end), start: f.start, end: f.start + replace.length };
}

