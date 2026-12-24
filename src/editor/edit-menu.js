// draft.inator: the Edit menu, decided by configuration (the `edit` option of mountEditor), and the parts of Find
// and replace that don't need a page: the pattern (match case, whole word), where the matches are, which of them are
// inside a marker or maths (found, but never broken by a replace), and the text after Replace or Replace all. Kept
// apart from editor.js and find-bar.js so Node can test them (test/edit-menu.test.js). Plain browser JavaScript; also
// runs in Node.
//
// Randal (24 Dec 2026): an Edit menu between File and View, configured like File: Undo, Redo, Cut, Copy, Paste,
// Select all, Find…, and Find in versions…. See docs/editor.md, "The Edit menu".

const isFn = v => typeof v === 'function';

/** The Edit menu's items, in menu order. */
export const EDIT_ITEMS = ['undo', 'redo', 'cut', 'copy', 'paste', 'selectAll', 'find', 'findInVersions'];

/**
 * Which Edit items exist, from the editor's options. Like File: each comes back `false` (absent), `true` (the
 * editor's own), or the host's function (called when chosen). `edit: false` takes the whole menu out (and ⌘F is left
 * to the browser). Every item is on by default, except Find in versions…, which is on when the editor's own Versions
 * panel is (`versions`, from resolveFileMenu, is `true`); a host function shows it either way. Paste is also left out
 * by the editor where the browser can't read the clipboard from a menu (⌘V still works).
 * @param {object} o  mountEditor's options.
 * @param {{ versions?: boolean | Function }} [file]  resolveFileMenu's result.
 * @returns {{ undo, redo, cut, copy, paste, selectAll, find, findInVersions }}  Each false, true, or a function.
 */
export function resolveEditMenu(o = {}, file = {}) {
  const off = o.edit === false;
  const e = o.edit && typeof o.edit === 'object' ? o.edit : {};
  const has = k => Object.prototype.hasOwnProperty.call(e, k) && e[k] !== undefined;
  const onOff = (k, dflt) => (off ? false : has(k) ? (isFn(e[k]) ? e[k] : !!e[k]) : dflt);
  const out = {};
  for (const k of EDIT_ITEMS) out[k] = onOff(k, true);
  // Find in versions needs the editor's own panel, unless the host gives its own.
  if (!off) out.findInVersions = isFn(e.findInVersions) ? e.findInVersions : file.versions === true && (!has('findInVersions') || e.findInVersions !== false);
  return out;
}

// ---------- Find and replace ----------

const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const WORDCHAR = '[\\p{L}\\p{N}\\p{M}_]';

/**
 * The pattern for a Find: the query taken literally (no wildcards), case-insensitive unless `matchCase`, and with
 * `wholeWord` only where it isn't part of a longer word (letters, digits, and underscores in any script). Null for an
 * empty query.
 */
export function findRegExp(query, { matchCase = false, wholeWord = false } = {}) {
  const q = String(query ?? '');
  if (!q) return null;
  const body = escapeRe(q.normalize('NFC'));
  return new RegExp(wholeWord ? `(?<!${WORDCHAR})${body}(?!${WORDCHAR})` : body, matchCase ? 'gu' : 'giu');
}

/** Every match in `text`, in order: [{ start, end }], at most `limit`. */
export function findAll(text, query, options = {}, { limit = 10000 } = {}) {
  const re = findRegExp(query, options);
  if (!re) return [];
  const out = [];
  for (let m; out.length < limit && (m = re.exec(text));) {
    if (!m[0]) { re.lastIndex++; continue; }
    out.push({ start: m.index, end: m.index + m[0].length });
  }
  return out;
}

/** What a protected stretch is called, for the bar's messages. */
export const RANGE_NAMES = { citation: 'a citation marker', figure: 'a figure marker', math: 'maths', ref: 'a cross-reference', break: 'a break marker', 'table-marker': 'a table’s opening or closing line', table: 'a table' };

/**
 * Which match is inside (or partly inside) one of `ranges`: each match comes back with `inside`, the range it
 * touches, or null. Ranges: [{ from, to, kind, protect? }]; `protect` marks the ones a replace may not touch
 * (markers and maths); others (a table shown as a card in Tidy view) are only named.
 */
export function placeMatches(matches, ranges = []) {
  const sorted = [...ranges].sort((a, b) => a.from - b.from);
  return matches.map(m => {
    const hit = sorted.find(r => m.start < r.to && m.end > r.from && r.protect) || sorted.find(r => m.start < r.to && m.end > r.from) || null;
    return { ...m, inside: hit };
  });
}

/** The match to go to from `at` (the cursor): the first starting at or after it, or before it going back; wrapping. */
export function nextMatch(matches, at, { back = false } = {}) {
  if (!matches.length) return -1;
  if (back) {
    for (let i = matches.length - 1; i >= 0; i--) if (matches[i].start < at) return i;
    return matches.length - 1;
  }
  const i = matches.findIndex(m => m.start >= at);
  return i < 0 ? 0 : i;
}

/** The protected stretches' texts, as a count of each (to check that a replace left every one as it was). */
function markerCounts(text, ranges) {
  const c = new Map();
  for (const r of ranges) if (r.protect) { const s = text.slice(r.from, r.to); c.set(s, (c.get(s) || 0) + 1); }
  return c;
}
const keepsMarkers = (before, after) => [...before].every(([s, n]) => (after.get(s) || 0) >= n);

/**
 * Replace some of the matches with `replacement` (taken literally: `$1` is just text), never one inside or across a
 * marker or maths, and never so that a marker or maths stops being what it was (a `$` or brace put in beside one).
 * The result is one change, the stretch from the first replaced match to the last (`start`, `end`, `insert`), so the
 * editor puts it in as a single Undo step.
 * @param {string} text
 * @param {Array<{ start, end }>} matches  The ones to replace (all, for Replace all; one, for Replace).
 * @param {string} replacement
 * @param {(text: string) => Array<{ from, to, kind, protect? }>} [rangesOf]  The markers and maths in a text.
 * @returns {{ text: string, replaced: number, refused: Array<{ start, end, inside }>, broke: boolean,
 *   start?: number, end?: number, insert?: string }}  `broke`: refused as a whole, as it would have changed a marker.
 */
export function replaceMatches(text, matches, replacement, rangesOf = () => []) {
  const rep = String(replacement ?? '');
  const ranges = rangesOf(text);
  const placed = placeMatches(matches, ranges);
  const ok = placed.filter(m => !m.inside?.protect).sort((a, b) => a.start - b.start);
  const refused = placed.filter(m => m.inside?.protect);
  if (!ok.length) return { text, replaced: 0, refused, broke: false };
  const start = ok[0].start, end = ok[ok.length - 1].end;
  let insert = '', at = start;
  for (const m of ok) { insert += text.slice(at, m.start) + rep; at = m.end; }
  insert += text.slice(at, end);
  const after = text.slice(0, start) + insert + text.slice(end);
  if (!keepsMarkers(markerCounts(text, ranges), markerCounts(after, rangesOf(after)))) return { text, replaced: 0, refused: placed, broke: true };
  return { text: after, replaced: ok.length, refused, broke: false, start, end, insert };
}

/** What Replace all says it did. */
export function replaceSummary({ replaced, refused = [], broke = false }, query) {
  const n = (k, w) => `${k} ${w}${k === 1 ? '' : 'es'}`;
  if (broke) return `Nothing replaced: the new text would change a marker or maths beside a match. Edit those by hand.`;
  if (!replaced && !refused.length) return `No matches for “${query}”.`;
  const kinds = [...new Set(refused.map(m => RANGE_NAMES[m.inside?.kind] || 'a marker'))];
  const left = refused.length ? `${refused.length === 1 ? 'one match' : `${refused.length} matches`} inside ${kinds.join(' or ')} left as ${refused.length === 1 ? 'it is' : 'they are'}, so nothing breaks` : '';
  if (!replaced) return `Nothing replaced: ${left}.`;
  return `Replaced ${n(replaced, 'match')}${left ? `; ${left}` : ''}. Undo takes ${replaced === 1 ? 'it' : 'them all'} back in one step.`;
}
