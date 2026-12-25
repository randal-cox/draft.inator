// draft.inator: what changed inside a tag, said by its options. Compare versions… and Who wrote what work on text, so a
// figure's frequency going from 2 to 3 is, to them, one marker swapped for another. This module reads the two tags
// ({figure …}, {box …}, {cite …}, or any tag in the same language: a word, a head, then `key:value` options after `|`)
// and compares their options by key, so the change can be said in words: "Figure 2 (wave): frequency 2 → 3".
//
// Pure (no window, no document): used by diff-view.js (Compare), authorship.js (Who wrote what), and tested in Node
// (test/tag-options.test.js). It only reads; nothing here writes a tag.
import { splitTop, readValue, JS_SOURCE } from './js-figures.js';

const KEY = /^([A-Za-z][A-Za-z0-9_-]*):([\s\S]*)$/;
/** What a tag's head is called in a change, by tag word. */
const HEADS = { figure: 'source', box: 'preset', cite: 'work' };
/** How a tag is named in a change, by tag word. */
const NAMES = { figure: 'Figure', box: 'Box', cite: 'Citation', table: 'Table', break: 'Break' };
/** Values longer than this are shortened in a description (a caption, say). */
export const VALUE_CHARS = 32;

/**
 * Read a tag's options. A citation can hold several works, split at top-level `;`; every other tag is one item.
 * @param {string} tag  The whole tag, `{word …}`.
 * @returns {{ word: string, items: Array<{ head: string, options: Array<{ key: string|null, raw: string, value: string|null }> }> } | null}
 *   null when it isn't a tag. An option without `key:` has key null (its text in `raw`).
 */
export function parseTagOptions(tag) {
  const m = /^\{([A-Za-z][A-Za-z0-9_-]*)(?=[\s|}])([\s\S]*)\}$/.exec(String(tag ?? '').trim());
  if (!m) return null;
  const word = m[1], body = m[2];
  const items = (word === 'cite' ? splitTop(body, ';') : [body]).map(item => {
    const pieces = splitTop(item, '|');
    const options = pieces.slice(1).map(p => p.trim()).filter(Boolean).map(t => {
      const k = KEY.exec(t);
      return k ? { key: k[1], raw: k[2].trim(), value: readValue(k[2]) } : { key: null, raw: t, value: null };
    });
    return { head: pieces[0].trim(), options };
  });
  return { word, items };
}

/**
 * Compare two tags' options by key (a key written twice is compared occurrence by occurrence; an option without a key
 * by its text). Works are paired in order; a work whose head differs is a changed head.
 * @param {string} before
 * @param {string} after
 * @returns {{ word: string, before: object, after: object, changes: Array<{ item: string|null, key: string|null,
 *   from: string|null, to: string|null }> } | null}  null when either isn't a tag, or they are different tags.
 *   `key` null is the head (an image's path, a box's preset, a cited work); `from` null: added; `to` null: removed.
 *   `item`: which work, for a citation of more than one.
 */
export function diffTagOptions(before, after) {
  const A = parseTagOptions(before), B = parseTagOptions(after);
  if (!A || !B || A.word !== B.word) return null;
  const changes = [];
  const many = A.items.length > 1 || B.items.length > 1;
  for (let i = 0; i < Math.max(A.items.length, B.items.length); i++) {
    const a = A.items[i], b = B.items[i];
    const item = many ? ((b || a).head.split(/\s+/)[0] || null) : null;
    if (!a || !b) { changes.push({ item, key: null, from: a ? a.head : null, to: b ? b.head : null }); continue; }
    if (a.head !== b.head) changes.push({ item, key: null, from: a.head, to: b.head });
    const keyed = list => {
      const seen = new Map(), out = new Map();
      for (const o of list) {
        const k = o.key == null ? '\u0000' + o.raw : o.key;
        const n = (seen.get(k) || 0) + 1; seen.set(k, n);
        out.set(n > 1 ? k + '\u0001' + n : k, o);
      }
      return out;
    };
    const ka = keyed(a.options), kb = keyed(b.options);
    for (const [k, o] of ka) {
      const p = kb.get(k);
      if (!p) changes.push({ item, key: o.key, from: o.key == null ? o.raw : o.value, to: null });
      else if (o.raw !== p.raw && o.value !== p.value) changes.push({ item, key: o.key, from: o.value, to: p.value });
    }
    for (const [k, p] of kb) if (!ka.has(k)) changes.push({ item, key: p.key, from: null, to: p.key == null ? p.raw : p.value });
  }
  return { word: A.word, before: A, after: B, changes };
}

// A value as a description shows it: bare when it is a word or a number, else in quotes; shortened when long.
function shown(v) {
  const t = String(v ?? '').replace(/\s+/g, ' ').trim();
  const cut = t.length > VALUE_CHARS ? t.slice(0, VALUE_CHARS - 1).trimEnd() + '…' : t;
  return /^[A-Za-z0-9_.+:/-]+$/.test(cut) ? cut : `“${cut}”`;
}

/**
 * One change in words: "frequency 2 → 3", "colour teal (added)", "bars 24 (removed)", "source a.png → js:wave".
 * @param {{ item?: string|null, key: string|null, from: string|null, to: string|null }} c
 * @param {string} [word]  The tag's word, to name its head.
 */
export function changeText(c, word = '') {
  const key = c.key ?? HEADS[word] ?? 'head';
  const what = c.from == null ? `${key} ${shown(c.to)} (added)` : c.to == null ? `${key} ${shown(c.from)} (removed)` : `${key} ${shown(c.from)} → ${shown(c.to)}`;
  return c.item ? `${c.item}: ${what}` : what;
}

/**
 * How a tag is named in a description: "Figure 2 (wave)" (a live figure, numbered), "Figure 3", "Figure (fig:depth)",
 * "Box (read-aloud)", "Citation (bell-1992)".
 * @param {{ word: string, items: Array<{ head: string, options: object[] }> }} parsed  parseTagOptions's result.
 * @param {{ number?: number|string|null }} [o]  The figure's number, when the caller knows it.
 */
export function tagTitle(parsed, { number = null } = {}) {
  const name = NAMES[parsed.word] || parsed.word[0].toUpperCase() + parsed.word.slice(1);
  const first = parsed.items[0] || { head: '', options: [] };
  const label = first.options.find(o => o.key === 'label')?.value || null;
  if (parsed.word === 'figure') {
    const js = JS_SOURCE.exec(readValue(first.head));
    const n = number != null && number !== '' ? ' ' + number : '';
    return name + n + (js ? ` (${js[1]})` : !n && label ? ` (${label})` : '');
  }
  if (parsed.word === 'cite') return name + ' (' + parsed.items.map(it => it.head.split(/\s+/)[0]).filter(Boolean).join(', ') + ')';
  const head = first.head && first.head !== '|' ? first.head : label;
  return head ? `${name} (${head})` : name;
}

/**
 * A whole change in words: "Figure 2 (wave): frequency 2 → 3; colour blue → teal". Empty when nothing changed.
 * @param {object} diff  diffTagOptions's result.
 * @param {{ number?: number|string|null, title?: boolean }} [o]  `title` false leaves the tag's name off.
 */
export function describeTagChange(diff, { number = null, title = true } = {}) {
  if (!diff || !diff.changes.length) return '';
  const list = diff.changes.map(c => changeText(c, diff.word)).join('; ');
  return title ? `${tagTitle(diff.after, { number })}: ${list}` : list;
}

/**
 * The whole tags in a stretch of text, outside nothing in particular: `{word …}` with balanced braces, in order.
 * @param {string} text
 * @returns {Array<{ start: number, end: number, tag: string, word: string }>}
 */
export function tagsIn(text) {
  const s = String(text ?? ''), out = [];
  for (let i = 0; i < s.length; i++) {
    if (s[i] !== '{' || !/[A-Za-z]/.test(s[i + 1] || '')) continue;
    let depth = 0, j = i;
    for (; j < s.length; j++) {
      const c = s[j];
      if (c === '\\') { j++; continue; }
      if (c === '\n' && depth === 1 && s[j + 1] === '\n') break;
      if (c === '{') depth++;
      else if (c === '}' && --depth === 0) break;
    }
    if (depth !== 0 || j >= s.length) continue;
    const tag = s.slice(i, j + 1), m = /^\{([A-Za-z][A-Za-z0-9_-]*)(?=[\s|}])/.exec(tag);
    if (m) { out.push({ start: i, end: j + 1, tag, word: m[1] }); i = j; }
  }
  return out;
}

/** The tag words whose option changes are described: the blocks a writer edits with a dialog. */
export const DESCRIBED_TAGS = Object.freeze(['figure', 'box', 'cite']);

/**
 * The option changes between the tags in a deleted stretch and an inserted one (a changed marker, as a comparison
 * gives it: removed whole, added whole). Tags are paired in order, by word; pairs with no option change are left out.
 * @param {string} removed
 * @param {string} added
 * @param {{ words?: string[] }} [o]  Which tags to describe (DESCRIBED_TAGS; the citation keyword a site uses can be added).
 * @returns {Array<{ before: string, after: string, diff: object }>}
 */
export function tagChanges(removed, added, { words = DESCRIBED_TAGS } = {}) {
  const A = tagsIn(removed).filter(t => words.includes(t.word)), B = tagsIn(added).filter(t => words.includes(t.word));
  const out = [];
  const used = new Set();
  for (const a of A) {
    const k = B.findIndex((b, n) => !used.has(n) && b.word === a.word);
    if (k < 0) continue;
    used.add(k);
    const diff = diffTagOptions(a.tag, B[k].tag);
    if (diff && diff.changes.length) out.push({ before: a.tag, after: B[k].tag, diff });
  }
  return out;
}
