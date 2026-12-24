// draft.inator: the Edit menu, decided by configuration (the `edit` option of mountEditor), and the parts of Find
// and replace that don't need a page: the pattern (match case, whole word), where the matches are, which of them are
// inside a marker or maths (found, but never broken by a replace), and the text after Replace or Replace all. Kept
// apart from editor.js and find-dialog.js so Node can test them (test/edit-menu.test.js). Plain browser JavaScript; also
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
 * A repeat inside a repeat, such as `(a+)+` or `(\w*)*`: the shape that makes a regular expression take exponential
 * time on text it almost matches. Refused before searching (with the time limit in searchText as the second guard).
 */
export function riskyPattern(source) {
  return /\((?:[^()\\]|\\.)*(?:[+*]|\{\d+,\d*\})\)(?:[+*]|\{\d+,\d*\})/.test(String(source));
}

/**
 * Compile a Find: the query taken literally, or, with `regex`, as a JavaScript regular expression (checked first: an
 * error comes back in `error`, in words, for the Find window to show). Case-insensitive unless `matchCase`; with `wholeWord`,
 * only where it isn't part of a longer word (letters, digits, and underscores in any script).
 * @returns {{ re: RegExp | null, regex: boolean, error?: string }}  `re` null (with no error) for an empty query.
 */
export function compileFind(query, { matchCase = false, wholeWord = false, regex = false } = {}) {
  const q = String(query ?? '');
  if (!q) return { re: null, regex };
  let body = regex ? q : escapeRe(q.normalize('NFC'));
  if (regex && riskyPattern(q)) return { re: null, regex, error: 'This pattern has a repeat inside a repeat, such as (a+)+, which can take very long: write it without the outer repeat.' };
  if (wholeWord) body = `(?<!${WORDCHAR})(?:${body})(?!${WORDCHAR})`;
  try {
    return { re: new RegExp(body, (matchCase ? 'g' : 'gi') + 'mu'), regex };
  } catch (e) {
    return { re: null, regex, error: 'Not a valid pattern: ' + String(e?.message || e).replace(/^Invalid regular expression: (\/.*\/[a-z]*: )?/, '') + '.' };
  }
}

/** The pattern for a literal Find (as before regular expressions): null for an empty query. */
export function findRegExp(query, options = {}) {
  return compileFind(query, { ...options, regex: false }).re;
}

const clock = () => (globalThis.performance?.now ? performance.now() : Date.now());

/**
 * Every match of a compiled Find in `text`, in order: [{ start, end, groups, named }] (`groups`: the captured texts,
 * for $1 in a replacement), at most `limit`. A literal Find reads the whole text (it can't be slow). A regular
 * expression is run a line at a time, as grep does (so a match never spans lines), and stops once it has taken
 * `budget` ms: `stopped` then says at which offset, and the matches found so far are kept.
 * @returns {{ matches: object[], stopped: false | { at: number } }}
 */
export function searchText(text, compiled, { limit = 10000, budget = 200, now = clock } = {}) {
  const re = compiled?.re;
  const out = [];
  if (!re) return { matches: out, stopped: false };
  const run = (chunk, offset) => {
    re.lastIndex = 0;
    for (let m; out.length < limit && (m = re.exec(chunk));) {
      if (!m[0]) { re.lastIndex++; continue; }
      out.push({ start: offset + m.index, end: offset + m.index + m[0].length, groups: m.slice(1), named: m.groups || null });
    }
  };
  if (!compiled.regex) { run(text, 0); return { matches: out, stopped: false }; }
  const started = now();
  let at = 0;
  while (at <= text.length && out.length < limit) {
    let nl = text.indexOf('\n', at);
    if (nl < 0) nl = text.length;
    run(text.slice(at, nl), at);
    at = nl + 1;
    if (at <= text.length && now() - started > budget) return { matches: out, stopped: { at } };
  }
  return { matches: out, stopped: false };
}

/** Every match in `text`, in order: [{ start, end, groups, named }], at most `limit`. */
export function findAll(text, query, options = {}, { limit = 10000 } = {}) {
  return searchText(text, compileFind(query, options), { limit, budget: Infinity }).matches;
}

/**
 * A regular-expression replacement for one match: `$1`…`$99` (the groups), `$<name>`, `$&` (the whole match), and
 * `$$` (a dollar sign), as String.prototype.replace reads them; a group that isn't there stays as written.
 */
export function expandReplacement(rep, match, text) {
  const whole = text.slice(match.start, match.end), groups = match.groups || [];
  return String(rep).replace(/\$(\$|&|<([^>]*)>|(\d{1,2}))/g, (all, what, name, num) => {
    if (what === '$') return '$';
    if (what === '&') return whole;
    if (name !== undefined) return match.named && name in match.named ? (match.named[name] ?? '') : all;
    let n = Number(num);
    if (n >= 1 && n <= groups.length) return groups[n - 1] ?? '';
    if (num.length === 2 && Number(num[0]) >= 1 && Number(num[0]) <= groups.length) return (groups[Number(num[0]) - 1] ?? '') + num[1];
    return all;
  });
}

/** What a protected stretch is called, for the Find window’s messages. */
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

/**
 * The match to go to from `at` (the cursor): the first starting at or after it, or before it going back. Past the
 * last (or before the first, going back) it wraps around to the other end, unless `wrap` is false: then -1.
 */
export function nextMatch(matches, at, { back = false, wrap = true } = {}) {
  if (!matches.length) return -1;
  if (back) {
    for (let i = matches.length - 1; i >= 0; i--) if (matches[i].start < at) return i;
    return wrap ? matches.length - 1 : -1;
  }
  const i = matches.findIndex(m => m.start >= at);
  return i < 0 ? (wrap ? 0 : -1) : i;
}

/**
 * The Find window's status line: "8 matches found.", "Match 3 of 8.", "No matches.", or the pattern's error.
 * @param {{ query?: string, error?: string, count?: number, at?: number, stopped?: boolean, ended?: 'next' | 'previous' | null }} s
 */
export function findStatus({ query = '', error = '', count = 0, at = -1, stopped = false, ended = null } = {}) {
  if (error) return error;
  if (!query) return '';
  const slow = stopped ? ' The pattern took too long and was stopped part way (over 200 ms): later matches aren’t counted. Try a simpler pattern.' : '';
  if (!count) return 'No matches.' + slow;
  const found = `${count} match${count === 1 ? '' : 'es'} found.`;
  if (ended) return `No more matches ${ended === 'previous' ? 'before' : 'after'} this point (Wrap around is off). ${found}` + slow;
  return (at < 0 ? found : `Match ${at + 1} of ${count}.`) + slow;
}

/**
 * Every match with its line, for Find all in this text: [{ i, line, before, match, after }] (line counted from 1;
 * `before` and `after` cut to `around` characters of the same line).
 */
export function matchLines(text, matches, { around = 40, most = 500 } = {}) {
  const out = [];
  let line = 1, at = 0;
  for (let i = 0; i < matches.length && out.length < most; i++) {
    const m = matches[i];
    for (let nl = text.indexOf('\n', at); nl >= 0 && nl < m.start; nl = text.indexOf('\n', nl + 1)) { line++; at = nl + 1; }
    const lineStart = text.lastIndexOf('\n', m.start - 1) + 1;
    let lineEnd = text.indexOf('\n', m.start);
    if (lineEnd < 0) lineEnd = text.length;
    const end = Math.min(m.end, lineEnd);
    const before = text.slice(Math.max(lineStart, m.start - around), m.start);
    out.push({ i, line, before: (m.start - around > lineStart ? '…' : '') + before.trimStart(), match: text.slice(m.start, end), after: text.slice(end, Math.min(lineEnd, end + around)) + (end + around < lineEnd ? '…' : '') });
  }
  return out;
}

/** The protected stretches' texts, as a count of each (to check that a replace left every one as it was). */
function markerCounts(text, ranges) {
  const c = new Map();
  for (const r of ranges) if (r.protect) { const s = text.slice(r.from, r.to); c.set(s, (c.get(s) || 0) + 1); }
  return c;
}
const keepsMarkers = (before, after) => [...before].every(([s, n]) => (after.get(s) || 0) >= n);

/**
 * Replace some of the matches with `replacement` (taken literally, or with `regex`, its `$1` groups filled in from
 * each match: expandReplacement), never one inside or across a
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
export function replaceMatches(text, matches, replacement, rangesOf = () => [], { regex = false } = {}) {
  const rep = String(replacement ?? '');
  const ranges = rangesOf(text);
  const placed = placeMatches(matches, ranges);
  const ok = placed.filter(m => !m.inside?.protect).sort((a, b) => a.start - b.start);
  const refused = placed.filter(m => m.inside?.protect);
  if (!ok.length) return { text, replaced: 0, refused, broke: false };
  const start = ok[0].start, end = ok[ok.length - 1].end;
  let insert = '', at = start;
  for (const m of ok) { insert += text.slice(at, m.start) + (regex ? expandReplacement(rep, m, text) : rep); at = m.end; }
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

/**
 * ⌘F, ⌘G, and ⇧⌘G (Ctrl on Windows and Linux), heard on the window before anything else (Safari opens its own find
 * on ⌘F unless the page takes the key first): what the editor does with a press, or null to leave it to the page and
 * the browser. `where` is where the focus is: 'ours' (in the editor, outside the Find window and the Versions panel,
 * which answer these keys themselves: 'own'), 'nobody' (the page's body, with one editor on the page), 'modal' (one of
 * the editor's modal dialogs is open), or 'elsewhere' (another field or editor on the page).
 * @param {{ key: string, metaKey?: boolean, ctrlKey?: boolean, altKey?: boolean, shiftKey?: boolean }} e
 * @param {'ours' | 'own' | 'nobody' | 'modal' | 'elsewhere'} where
 * @returns {'find' | 'next' | 'previous' | null}
 */
export function findShortcut(e, where) {
  if (!(e.metaKey || e.ctrlKey) || e.altKey) return null;
  if (where !== 'ours' && where !== 'nobody') return null;
  const k = (e.key || '').toLowerCase();
  if (k === 'f' && !e.shiftKey) return 'find';
  if (k === 'g') return e.shiftKey ? 'previous' : 'next';
  return null;
}
