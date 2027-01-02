// draft.inator: comments. Notes left on a stretch of text for the next person, with replies going back and forth,
// never published. Two parts, both in the text, so a comment travels with the file, its versions, and its merges
// (Randal, 24 Dec 2026: not in the host; not inside the anchor tag):
//
//   Anchors, in the prose, paired by id so that comments may overlap:
//     The {comment id:k3x9}bell tolls twice{comment end | id:k3x9} beneath the water.   a stretch
//     The bell{comment point | id:p2m4} tolls.                                           a point
//
//   Anchors are id-paired tags: an opener and its end match by id, never by nesting, so they may cross each other
//   ({comment id:3} A {comment id:4} B {comment end | id:3} C {comment end | id:4}), cover the same words, and start
//   in one paragraph, box, or audience block and end in another. An opener with no end, an end with no opener, an id
//   used twice, and an id with no thread in the store (or a thread with no anchor) are problems, reported and kept.
//
//   The store, one block at the end of the text, like a references list, holding every thread as JSON keyed by id:
//     {comment threads}
//     {
//       "k3x9": {
//         "messages": [
//           { "by": "Mara Ellison", "at": "2026-12-24T10:00:00Z", "text": "Twice, or three times?" },
//           { "by": "Jun Park", "at": "2026-12-24T11:30:00Z", "text": "Three: see the *keeper's* notes." }
//         ],
//         "resolved": { "by": "Mara Ellison", "at": "2026-12-24T12:00:00Z" }
//       }
//     }
//     {comment end}
//
// In the shared tag language (docs/tag-language.md, PR #132) `comment` is a tag registered with `head: 'none'`, so its
// first piece, `id:k3x9`, is an option. An end line closes the opener with the same `id:` (an addition to the spec:
// "range tags" pair by id, so they may cross), and the store's plain `{comment end}` closes `{comment threads}`. The
// `comment:` option that any tag may carry (a writer's private note on that one tag) is a different thing: an option,
// never a tag word, and nothing here reads or writes it.
//
// Never published: stripComments() takes out every comment tag and the store; commentLeaks() and assertNoComments()
// fail a build if anything would leak. Round-trip safety: reading changes nothing; the writers here change only the
// anchors and the store entry they are asked to, and keep every other byte, unknown options on an anchor, and unknown
// keys in the JSON. A store that isn't valid JSON is kept as written and reported, never dropped or rewritten. Code
// (fenced or in a span) and HTML comments are never read. Pure: no window, no document; Node, a Worker, and the
// browser alike.

import { codeFinder } from './code.js';
import { splitSegments, decodeValue } from './box.js';

export const TAG = 'comment';
/** The store's head: `{comment threads}` … `{comment end}`. */
export const STORE = 'threads';
/** A comment's id: a letter or digit, then letters, digits, `_` and `-` (at most 32). `id:3` and `id:k3x9` alike. */
export const COMMENT_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/;
export const STORE_OPEN = `{${TAG} ${STORE}}`;
export const STORE_CLOSE = `{${TAG} end}`;
/** The store's one entry that isn't a thread: the places marked OK in the anonymity check (anonymity.js). */
export const OK_KEY = 'anonymity-ok';
/** Is a store entry that one? (A thread has `messages`; a comment someone gave this id stays a comment.) */
export const isOkEntry = (id, d) => id === OK_KEY && !!d && typeof d === 'object' && !Array.isArray(d) && !('messages' in d);

// ---------- Reading ----------
const blankAt = (s, j) => /^\n[ \t]*\n/.test(s.slice(j, j + 40));
// The index after a balanced {…} at s[i] (a backslash skips the next character), or -1. Not across a blank line.
function braceEnd(s, i) {
  for (let j = i, depth = 0; j < s.length; j++) {
    const c = s[j];
    if (c === '\\') { j++; continue; }
    if (c === '\n' && blankAt(s, j)) return -1;
    if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return j + 1;
  }
  return -1;
}
// $…$ by Pandoc's rule, or $$…$$: the index after it, or -1.
function mathEnd(s, i) {
  if (s[i + 1] === '$') { const z = s.indexOf('$$', i + 2); return z < 0 ? -1 : z + 2; }
  if (!s[i + 1] || /\s/.test(s[i + 1]) || (i > 0 && s[i - 1] === '\\')) return -1;
  for (let j = i + 1; j < s.length; j++) {
    const c = s[j];
    if (c === '\\') { j++; continue; }
    if (c === '\n') return -1;
    if (c === '$' && !/\s/.test(s[j - 1]) && !/\d/.test(s[j + 1] || '')) return j + 1;
  }
  return -1;
}
const TAG_START = new RegExp(`^\\{[ \\t\\n]*${TAG}(?=[ \\t\\n|}])`);
const LINE_OF_ITS_OWN = (text, a, z) => /(^|\n) {0,3}$/.test(text.slice(Math.max(0, a - 4), a)) && /^[ \t]*(\n|$)/.test(text.slice(z, z + 40));

/** A problem, located: { start, end, line, column, message } (line and column from 1). */
function located(text, start, end, message) {
  const before = text.slice(0, start), line = (before.match(/\n/g) || []).length + 1;
  return { code: 'comment', start, end, line, column: start - (before.lastIndexOf('\n') + 1) + 1, message };
}

/**
 * Read one comment tag (its whole text, braces and all): { type: 'open' | 'end' | 'store' | 'unknown', id, options,
 * segments, problems }. `options` are { key, value, raw } in order, every one kept; `id` is the `id:` option's value.
 */
export function readCommentTag(raw) {
  const m = TAG_START.exec(raw);
  if (!m || raw[raw.length - 1] !== '}') return null;
  const body = raw.slice(m[0].length, -1);
  const segments = splitSegments(body), problems = [], options = [];
  // The head: what comes before the first option (`end`, `threads`, or nothing), and options written without a |
  // between them (`{comment end id:3}`), read so they aren't lost.
  const first = segments[0].trim();
  const words = first ? first.split(/[ \t\n]+/) : [];
  let head = '';
  const pieces = [];
  if (words.length && !/^[A-Za-z][A-Za-z0-9_-]*:/.test(words[0])) { head = words[0]; if (words.length > 1) pieces.push(words.slice(1).join(' ')); }
  else if (first) pieces.push(first);
  pieces.push(...segments.slice(1).map(s => s.trim()));
  for (const p of pieces) {
    if (!p) continue;
    const kv = /^([A-Za-z][A-Za-z0-9_-]*):([\s\S]*)$/.exec(p);
    if (!kv) { options.push({ key: null, value: p, raw: p }); continue; }
    const d = decodeValue(kv[2]);
    options.push({ key: kv[1], value: d.value, raw: p });
    if (d.error) problems.push(`${kv[1]}: ${d.error}`);
  }
  const ids = options.filter(o => o.key === 'id');
  const id = ids.length ? ids[0].value : '';
  if (ids.length > 1) problems.push('id: is given twice; the first is used.');
  if (id && !COMMENT_ID.test(id)) problems.push(`“${id}” isn't a comment id (letters, digits, - and _, up to 32).`);
  let type = 'unknown';
  if (head === 'end') type = 'end';
  else if (head === 'point') { type = 'point'; if (!id) problems.push('A point comment needs its id: {comment point | id:3}.'); }
  else if (head === STORE && !id) type = 'store';
  else if (!head && id) type = 'open';
  else if (!head) problems.push('A comment tag needs its id: {comment id:3}.');
  else problems.push(`{comment ${head}} isn't a comment tag draft.inator knows. It's kept as written.`);
  return { type, head, id, options, segments, problems };
}

/** Does the text have anything that may be a comment tag? Cheap. */
export const hasComments = text => /\{[ \t\n]*comment(?=[ \t\n|}])/.test(String(text ?? ''));

/**
 * Every comment tag outside code, math, HTML comments, and other tags, in order: { start, end, raw, tag }; and the
 * store block, found by its lines; and problems. The store's insides (JSON) are never read as tags.
 */
function scan(text) {
  const tags = [], problems = [];
  let store = null;
  if (!hasComments(text)) return { tags, store, problems };
  const inCode = codeFinder(text);
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '\\') { i++; continue; }
    if (c === '<' && text.startsWith('<!--', i)) { const z = text.indexOf('-->', i + 4); i = z < 0 ? text.length : z + 2; continue; }
    if (c === '$' && !inCode(i)) { const z = mathEnd(text, i); if (z > 0) { i = z - 1; continue; } }
    if (c !== '{' || inCode(i)) continue;
    const z = braceEnd(text, i);
    if (!TAG_START.test(text.slice(i, i + 40))) { if (z > 0) i = z - 1; continue; }
    if (z < 0) { problems.push(located(text, i, Math.min(text.length, i + 9), 'This comment tag has no closing }. It is kept as text.')); continue; }
    const raw = text.slice(i, z), tag = readCommentTag(raw);
    if (tag.type === 'store') {
      if (!LINE_OF_ITS_OWN(text, i, z)) { problems.push(located(text, i, z, '{comment threads} goes on a line of its own. It is kept as text.')); tags.push({ start: i, end: z, raw, tag }); i = z - 1; continue; }
      // The store runs to {comment end} on a line of its own; with none, to the end of the text (so stripping it
      // fails closed: nothing after an unclosed store is published).
      const close = /(^|\n)( {0,3})\{[ \t]*comment[ \t]+end[ \t]*\}[ \t]*(?=\n|$)/g;
      close.lastIndex = z;
      const e = close.exec(text);
      const lineStart = text.lastIndexOf('\n', i - 1) + 1;
      const lineEnd = (a => (a < 0 ? text.length : a))(text.indexOf('\n', z));
      if (store) problems.push(located(text, i, z, 'A second {comment threads} block: comments are kept in one. Both are read.'));
      const s = { start: lineStart, open: { start: i, end: z }, bodyStart: Math.min(text.length, lineEnd + 1) };
      if (e) {
        const cs = e.index + e[1].length, ce = (a => (a < 0 ? text.length : a))(text.indexOf('\n', cs));
        Object.assign(s, { bodyEnd: cs, close: { start: cs + e[2].length, end: ce }, end: ce });
      } else {
        Object.assign(s, { bodyEnd: text.length, close: null, end: text.length });
        problems.push(located(text, i, z, 'The comment threads are never closed: {comment end} goes on a line of its own after them. Everything after {comment threads} is treated as comments.'));
      }
      s.json = text.slice(s.bodyStart, Math.max(s.bodyStart, s.bodyEnd));
      if (!store) store = s; else (store.more ||= []).push(s);
      i = s.end - 1;
      continue;
    }
    tags.push({ start: i, end: z, raw, tag });
    i = z - 1;
  }
  return { tags, store, problems };
}

/**
 * The store's JSON, read: { data, error }. `data` is { id: { messages: [...], resolved?, reopened?, … } } in the
 * order written; `error` says why it couldn't be read (then data is null and the store is kept as written).
 */
export function parseStore(json) {
  const s = String(json ?? '').trim();
  if (!s) return { data: {} };
  let data;
  try { data = JSON.parse(s); } catch (e) { return { data: null, error: `The comment threads aren't valid JSON (${e.message}). They are kept as written; fix them, or ask whoever edited them by hand.` }; }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return { data: null, error: 'The comment threads should be a JSON object, keyed by id. They are kept as written.' };
  for (const [id, t] of Object.entries(data)) {
    if (!COMMENT_ID.test(id)) return { data: null, error: `“${id}” in the comment threads isn't a comment id. They are kept as written.` };
    if (!t || typeof t !== 'object' || Array.isArray(t) || (t.messages != null && !Array.isArray(t.messages))) return { data: null, error: `The thread ${id} isn't { messages: [...] }. The threads are kept as written.` };
  }
  return { data };
}

/**
 * Every comment in a text: its anchors, its threads, the store, and every problem.
 * @param {string} text
 * @returns {{ anchors: Array<{ id, point: boolean, open: { start, end, raw }, close: { start, end, raw } | null,
 *   start: number, end: number, inner: { start, end } }>, threads: Array<object>, store: object | null,
 *   tags: Array<{ start, end, raw, tag }>, problems: Array<object> }}
 *   Each thread: { id, messages: [{ by, at, text, actor?, … }], resolved: { by, at } | null, reopened, open: boolean,
 *   tags (its `tags`, strings only: [] for none), urgent (tags holds "urgent"), suggest (the change it suggests,
 *   { was, text, accepted, rejected }, or null: suggest.js),
 *   anchor (its anchor, or null: a thread whose anchors were deleted), data (the JSON object, as written) }, in the
 *   order of their anchors, then threads with none. `store`: { start, end, open, close, bodyStart, bodyEnd, json,
 *   data, error }.
 */
export function findComments(text) {
  text = String(text ?? '');
  const { tags, store, problems } = scan(text);
  const anchors = [], open = new Map();
  for (const t of tags) {
    for (const p of t.tag.problems) problems.push(located(text, t.start, t.end, p));
    if (t.tag.type === 'point' && t.tag.id) {
      if (open.has(t.tag.id) || anchors.some(a => a.id === t.tag.id)) { problems.push(located(text, t.start, t.end, `A second comment with id:${t.tag.id}. Each comment's id is its own; this one is kept as text.`)); continue; }
      anchors.push({ id: t.tag.id, point: true, open: { start: t.start, end: t.end, raw: t.raw, tag: t.tag }, close: null, start: t.start, end: t.end, inner: { start: t.end, end: t.end } });
    } else if (t.tag.type === 'open') {
      if (open.has(t.tag.id) || anchors.some(a => a.id === t.tag.id)) { problems.push(located(text, t.start, t.end, `A second comment with id:${t.tag.id}. Each comment's id is its own; this one is kept as text.`)); continue; }
      open.set(t.tag.id, t);
    } else if (t.tag.type === 'end') {
      const o = t.tag.id && open.get(t.tag.id);
      if (!t.tag.id) { problems.push(located(text, t.start, t.end, '{comment end} needs the id of the comment it ends: {comment end | id:3}.')); continue; }
      if (!o) { problems.push(located(text, t.start, t.end, `{comment end | id:${t.tag.id}} with no {comment id:${t.tag.id}} before it. It is kept as text.`)); continue; }
      open.delete(t.tag.id);
      anchors.push({ id: o.tag.id, point: false, open: { start: o.start, end: o.end, raw: o.raw, tag: o.tag }, close: { start: t.start, end: t.end, raw: t.raw, tag: t.tag },
        start: o.start, end: t.end, inner: { start: o.end, end: t.start } });
    }
  }
  // An opener with no end: reported, and kept as an anchor at its place (unclosed), so its thread can still be found.
  for (const o of open.values()) {
    problems.push(located(text, o.start, o.end, `{comment id:${o.tag.id}} has no {comment end | id:${o.tag.id}} after it. Add one where the commented words end, or write {comment point | id:${o.tag.id}} for a comment on a point.`));
    anchors.push({ id: o.tag.id, point: true, unclosed: true, open: { start: o.start, end: o.end, raw: o.raw, tag: o.tag }, close: null, start: o.start, end: o.end, inner: { start: o.end, end: o.end } });
  }
  anchors.sort((a, b) => a.start - b.start);
  let data = {}, error = null;
  if (store) {
    const r = parseStore(store.json);
    data = r.data; error = r.error || null;
    Object.assign(store, { data, error });
    if (error) problems.push(located(text, store.open.start, store.open.end, error));
  }
  if (data && !error) {
    for (const a of anchors) if (!Object.prototype.hasOwnProperty.call(data, a.id)) problems.push(located(text, a.open.start, a.open.end, `The comment ${a.id} has no thread in {comment threads}. Its anchors are kept.`));
    for (const id of Object.keys(data)) if (!isOkEntry(id, data[id]) && !anchors.some(a => a.id === id)) problems.push(located(text, store.open.start, store.open.end, `The thread ${id} has no anchor in the text (its words were deleted). It is kept: delete it from the Comments list when it's done with.`));
  }
  const threads = [];
  const thread = (id, d) => {
    const t = d && typeof d === 'object' ? d : {};
    const messages = (Array.isArray(t.messages) ? t.messages : []).filter(m => m && typeof m === 'object').map(m => ({ ...m, by: str(m.by), at: str(m.at), text: str(m.text) }));
    const resolved = t.resolved && typeof t.resolved === 'object' ? { by: str(t.resolved.by), at: str(t.resolved.at) } : null;
    const reopened = t.reopened && typeof t.reopened === 'object' ? { by: str(t.reopened.by), at: str(t.reopened.at) } : null;
    const tags = Array.isArray(t.tags) ? t.tags.filter(x => typeof x === 'string') : [];
    return { id, messages, resolved, reopened, open: !resolved, tags, urgent: tags.includes(URGENT), suggest: readSuggest(t.suggest), anchor: anchors.find(a => a.id === id) || null, data: d ?? null };
  };
  const seen = new Set();
  for (const a of anchors) if (!seen.has(a.id)) { seen.add(a.id); threads.push(thread(a.id, data ? data[a.id] : undefined)); }
  if (data) for (const [id, d] of Object.entries(data)) if (!seen.has(id) && !isOkEntry(id, d)) { seen.add(id); threads.push(thread(id, d)); }
  return { anchors, threads, store: store || null, tags, problems };
}
const str = v => (v == null ? '' : String(v));
/**
 * A thread's suggested change (suggest.js): { was, text, accepted: { by, at } | null, rejected } or null when it has
 * none, or one this can't read (kept as written, and the thread is then an ordinary comment).
 */
function readSuggest(s) {
  if (!s || typeof s !== 'object' || typeof s.was !== 'string' || typeof s.text !== 'string') return null;
  const who = d => (d && typeof d === 'object' ? { by: str(d.by), at: str(d.at) } : null);
  return { was: s.was, text: s.text, accepted: who(s.accepted), rejected: who(s.rejected) };
}

/** The thread with this id (findComments' entry), or null. */
export function threadOf(text, id) {
  return findComments(text).threads.find(t => t.id === id) || null;
}

/** The comments whose anchors hold an offset (a stretch around it, or a point at it), innermost first. */
export function commentsAt(text, pos) {
  return findComments(text).anchors.filter(a => pos >= a.start && pos <= a.end).sort((x, y) => (x.end - x.start) - (y.end - y.start));
}

// ---------- Never published ----------
/**
 * The text with every comment taken out: every comment tag (anchors, and any `{comment …}` tag at all, known or
 * not), and the store with the blank lines before it. A tag alone on its line goes with its line. An unclosed store
 * is taken out to the end of the text (fail closed). Code and HTML comments are left as they are. Everything else is
 * kept byte for byte. For hosts and servers: run it before the Markdown renderer.
 * @param {string} text
 * @returns {string}
 */
export function stripComments(text) {
  text = String(text ?? '');
  if (!hasComments(text)) return text;
  return cutRanges(text, commentRanges(text)).text;
}

/**
 * The same text with every comment's bytes made spaces (line breaks kept), so offsets still line up: for counting a
 * selection's words without its comments.
 */
export function blankComments(text) {
  text = String(text ?? '');
  if (!hasComments(text)) return text;
  let out = '', at = 0;
  for (const [a, z] of commentRanges(text)) { out += text.slice(at, a) + text.slice(a, z).replace(/[^\n]/g, ' '); at = z; }
  return out + text.slice(at);
}

// [start, end) of each comment's bytes, sorted, not overlapping.
function commentRanges(text) {
  const { tags, store } = scan(text);
  const out = [];
  for (const t of tags) {
    // A tag alone on its line goes with the line's end, so no empty line is left in a paragraph.
    const ls = text.lastIndexOf('\n', t.start - 1) + 1, le = (a => (a < 0 ? text.length : a))(text.indexOf('\n', t.end));
    if (!text.slice(ls, t.start).trim() && !text.slice(t.end, le).trim() && le < text.length && ls > 0) out.push([ls, le + 1]);
    else out.push([t.start, t.end]);
  }
  for (const s of store ? [store, ...(store.more || [])] : []) {
    let a = s.start;
    // The blank lines before the store go with it when nothing but white space follows it.
    if (!text.slice(s.end).trim()) { while (a > 0 && /\s/.test(text[a - 1])) a--; out.push([a, text.length]); continue; }
    out.push([a, Math.min(text.length, s.end + 1)]);
  }
  out.sort((x, y) => x[0] - y[0]);
  const merged = [];
  for (const r of out) { const l = merged[merged.length - 1]; if (l && r[0] <= l[1]) l[1] = Math.max(l[1], r[1]); else merged.push([...r]); }
  return merged;
}
function cutRanges(text, ranges) {
  let out = '', at = 0;
  for (const [a, z] of ranges) { out += text.slice(at, a); at = z; }
  out += text.slice(at);
  // A text that ended with a line break still does.
  if (/\n$/.test(text) && out && !/\n$/.test(out)) out += '\n';
  return { text: out };
}

/**
 * For the editor's preview only: the text with each anchor made a placeholder (DRAFTCMS<n>X for an opener,
 * DRAFTCME<n>X for an end, DRAFTCMP<n>X for a point) that survives the Markdown renderer, and the store and every
 * other comment tag taken out. Returns { text, marks: [{ kind: 'start' | 'end' | 'point', id }] } (marks[n] is
 * placeholder n). commentMarkHTML() turns placeholders into empty spans the editor highlights between.
 */
export function commentPlaceholders(text) {
  text = String(text ?? '');
  if (!hasComments(text)) return { text, marks: [] };
  const { anchors } = findComments(text);
  const at = new Map();
  for (const a of anchors) {
    at.set(a.open.start, { kind: a.point ? 'point' : 'start', id: a.id });
    if (a.close) at.set(a.close.start, { kind: 'end', id: a.id });
  }
  const marks = [];
  let out = '', last = 0;
  for (const [a, z] of commentRanges(text)) {
    out += text.slice(last, a);
    // A range may be a tag's whole line: its tag is found inside it.
    const tagAt = [...at.keys()].find(k => k >= a && k < z);
    if (tagAt !== undefined) {
      const m = at.get(tagAt);
      const lineTag = text[z - 1] === '\n' && z - a > 0 && text.slice(a, z).trim().startsWith('{');
      out += `DRAFTCM${m.kind === 'start' ? 'S' : m.kind === 'end' ? 'E' : 'P'}${marks.push(m) - 1}X` + (lineTag ? '\n' : '');
    }
    last = z;
  }
  out += text.slice(last);
  if (/\n$/.test(text) && out && !/\n$/.test(out)) out += '\n';
  return { text: out, marks };
}

/** HTML with commentPlaceholders' placeholders made empty marker spans (a paragraph holding only one, just the span). */
export function commentMarkHTML(html, marks) {
  const esc = v => String(v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const span = (k, n) => { const m = marks[n]; if (!m) return ''; return `<span class="di-comment-anchor" data-di-comment="${esc(m.id)}" data-di-edge="${m.kind}"></span>`; };
  return String(html).replace(/<p>\s*DRAFTCM([SEP])(\d+)X\s*<\/p>/g, (x, k, n) => span(k, +n)).replace(/DRAFTCM([SEP])(\d+)X/g, (x, k, n) => span(k, +n));
}

/** The error assertNoComments throws: `leaks` lists each. */
export class CommentLeakError extends Error {
  constructor(leaks) {
    super('Comments would be published: ' + leaks.map(l => l.message).join(' '));
    this.name = 'CommentLeakError';
    this.leaks = leaks;
  }
}

const HTML_CODE = /<(code|pre|script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi;
const escHTML = s => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/**
 * What of the comments in `source` shows in `output` (a page's HTML, or Markdown on its way out): a comment tag
 * (outside code), the store's opener, the editor's highlight classes, or a message's words (12 characters or more,
 * and not in the article itself). Empty when nothing leaks.
 * @param {string} output
 * @param {string} [source]  The text the output was made from, for its messages.
 * @returns {Array<{ kind: 'tag' | 'store' | 'mark' | 'message', message: string, id?: string }>}
 */
export function commentLeaks(output, source = '') {
  const out = String(output ?? ''), leaks = [];
  const outside = out.replace(HTML_CODE, ' ').replace(/(`+)[^`]*?\1/g, ' ');
  if (/\{[ \t\n]*comment[ \t\n]+threads[ \t\n]*\}/.test(outside)) leaks.push({ kind: 'store', message: 'The comment threads ({comment threads}) are in the output.' });
  for (const m of outside.matchAll(/\{[ \t\n]*comment(?=[ \t\n|}])[^{}\n]*\}/g)) { leaks.push({ kind: 'tag', message: `A comment tag is in the output: ${m[0].slice(0, 60)}` }); break; }
  if (/\bdi-comment-(?:mark|point|anchor)\b|\bdi-suggest-(?:del|ins)\b|data-di-comment=/.test(out)) leaks.push({ kind: 'mark', message: 'The editor\'s comment highlights are in the output.' });
  if (source && hasComments(source)) {
    const article = stripComments(source);
    for (const t of findComments(source).threads) {
      for (const m of t.messages) {
        const words = m.text.trim();
        if (words.length < 12 || article.includes(words)) continue;
        if (out.includes(words) || out.includes(escHTML(words))) leaks.push({ kind: 'message', id: t.id, message: `A message in the comment ${t.id} is in the output.` });
      }
    }
  }
  return leaks;
}

/** Throw a CommentLeakError if commentLeaks(output, source) finds anything: for a build that must fail closed. */
export function assertNoComments(output, source = '') {
  const leaks = commentLeaks(output, source);
  if (leaks.length) throw new CommentLeakError(leaks);
  return true;
}

// ---------- The store kept out of the editing views ----------
/**
 * Split the store off the end of a text: { body, store }, where `store` is the blank lines before the store and the
 * store itself (and anything after it, white space only), and body + store is the text, exactly. A store anywhere
 * else stays in the body (and findComments reports nothing about where it is: it still works).
 */
export function splitStore(text) {
  text = String(text ?? '');
  const { store } = scan(text);
  if (!store || store.more || text.slice(store.end).trim()) return { body: text, store: '' };
  let a = store.start;
  while (a > 0 && /\s/.test(text[a - 1])) a--;
  return { body: text.slice(0, a), store: text.slice(a) };
}

// ---------- Writing ----------
/** An instant as the store writes it: ISO 8601 in UTC, to the second (2026-12-24T10:00:00Z). */
export const stamp = (d = new Date()) => new Date(d).toISOString().replace(/\.\d{3}Z$/, 'Z');

/**
 * The store's JSON as this writes it: two-space indents, one message per line, and braces in text escaped (\u007b,
 * \u007d) so nothing in a message can ever read as a tag. Keys are kept in their order, unknown ones included.
 */
export function formatStore(data) {
  const j = v => JSON.stringify(v).replace(/[{}\u2028\u2029]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
  const ids = Object.keys(data || {});
  if (!ids.length) return '{}';
  const thread = t => {
    const keys = Object.keys(t);
    return '{\n' + keys.map(k => {
      if (k === 'messages' && Array.isArray(t.messages)) {
        return `    "messages": [${t.messages.length ? '\n' + t.messages.map(m => '      ' + obj(m)).join(',\n') + '\n    ' : ''}]`;
      }
      return `    ${j(k)}: ${valueOf(t[k])}`;
    }).join(',\n') + '\n  }';
  };
  const obj = m => (m && typeof m === 'object' && !Array.isArray(m) ? '{ ' + Object.keys(m).map(k => `${j(k)}: ${valueOf(m[k])}`).join(', ') + ' }' : j(m));
  const valueOf = v => (v && typeof v === 'object' && !Array.isArray(v) ? obj(v)
    : Array.isArray(v) && v.every(x => x === null || typeof x !== 'object') ? '[' + v.map(j).join(', ') + ']' : j(v));   // ["urgent", "later"]
  return '{\n' + ids.map(id => `  ${j(id)}: ${thread(data[id] && typeof data[id] === 'object' ? data[id] : {})}`).join(',\n') + '\n}';
}

/** A new id, unique in the text: four letters and digits, starting with a letter (k3x9). */
export function newCommentId(text, random = Math.random) {
  const { anchors, store } = findComments(text);
  const used = new Set([...anchors.map(a => a.id), ...Object.keys(store?.data || {})]);
  for (;;) {
    const a = 'abcdefghijkmnpqrstuvwxyz', b = a + '23456789';
    let id = a[Math.floor(random() * a.length)];
    for (let i = 0; i < 3; i++) id += b[Math.floor(random() * b.length)];
    if (!used.has(id)) return id;
  }
}

/** The opener and end tags for an id. */
export const commentOpen = id => `{${TAG} id:${id}}`;
export const commentClose = id => `{${TAG} end | id:${id}}`;
export const commentPoint = id => `{${TAG} point | id:${id}}`;

// Where a selection's ends may go: never inside a tag, a code span, or math; never before a line's Markdown marks
// (a heading's #, a list's -, a quote's >), so the line keeps its meaning.
function settle(text, start, end) {
  const inCode = codeFinder(text);
  const spans = [];
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '\\') { i++; continue; }
    if (c === '{' || c === '$' || c === '`') {
      const z = c === '{' ? braceEnd(text, i) : c === '$' ? mathEnd(text, i) : (m => (m ? i + m[0].length : -1))(/^(`+)[\s\S]*?[^`]\1(?!`)/.exec(text.slice(i)));
      if (z > 0) { spans.push([i, z]); i = z - 1; }
    }
  }
  const within = p => spans.find(([a, z]) => p > a && p < z);
  const s = within(start); if (s) start = s[0];
  const e = within(end); if (e) end = e[1];
  const mark = /^ {0,3}(?:#{1,6}[ \t]+|>[ \t]?|[-*+][ \t]+|\d{1,9}[.)][ \t]+|\[\^[^\]]+\]:[ \t]*)*/;
  const ls = text.lastIndexOf('\n', start - 1) + 1, lead = mark.exec(text.slice(ls))[0].length;
  if (start < ls + lead) start = Math.min(ls + lead, Math.max(start, end));
  while (end > start && text[end - 1] === '\n') end--;
  if (inCode(start) || (end > start && inCode(end - 1))) return null;
  return { start, end };
}

/**
 * Where a new comment's anchors go, for a selection [start, end) (a point when they're equal): { edits, id, start,
 * end }, `edits` later first ({ start, end, text }), or { error } when the selection is inside code.
 */
export function commentInsert(text, start, end, id) {
  text = String(text ?? '');
  const s = settle(text, Math.min(start, end), Math.max(start, end));
  if (!s) return { error: 'Comments can\'t start or end inside code. Select around it.' };
  if (s.end <= s.start) return { id, start: s.start, end: s.start, edits: [{ start: s.start, end: s.start, text: commentPoint(id) }] };
  return { id, start: s.start, end: s.end, edits: [{ start: s.end, end: s.end, text: commentClose(id) }, { start: s.start, end: s.start, text: commentOpen(id) }] };
}

/** Apply edits (later first, not overlapping) to a text. */
export function applyEdits(text, edits) {
  let out = String(text);
  for (const e of [...edits].sort((a, b) => b.start - a.start)) out = out.slice(0, e.start) + e.text + out.slice(e.end);
  return out;
}

/**
 * The text with its store set to `data` (formatStore's JSON), in place; or a new store at the end, after a blank
 * line; or no store at all when `data` is empty. Throws, changing nothing, when the store can't be read.
 */
export function writeStore(text, data) {
  text = String(text ?? '');
  const { store } = findComments(text);
  if (store?.error) throw new Error(store.error);
  const empty = !data || !Object.keys(data).length;
  if (store) {
    if (empty) {
      // Remove the store and the blank lines before it.
      let a = store.start; const z = Math.min(text.length, store.end + (text[store.end] === '\n' ? 1 : 0));
      if (!text.slice(z).trim()) { while (a > 0 && /\s/.test(text[a - 1])) a--; return text.slice(0, a) + (/\n$/.test(text) && a > 0 ? '\n' : ''); }
      return text.slice(0, a) + text.slice(z);
    }
    const closeLine = store.close ? '' : '\n' + STORE_CLOSE;
    return text.slice(0, store.bodyStart) + formatStore(data) + '\n' + text.slice(store.close ? store.bodyEnd : text.length) + closeLine;
  }
  if (empty) return text;
  const body = text.replace(/\s+$/, ''), nl = /\n$/.test(text) || !text ? '\n' : '';
  return (body ? body + '\n\n' : '') + STORE_OPEN + '\n' + formatStore(data) + '\n' + STORE_CLOSE + nl;
}

/** The store's data, a copy to change and hand to writeStore. Throws when the store can't be read. */
export const readThreads = text => storeData(text);
const storeData = text => { const { store } = findComments(text); if (store?.error) throw new Error(store.error); return structuredClone(store?.data || {}); };
const person = by => (by && typeof by === 'object' ? { name: str(by.name).trim(), actor: by } : { name: str(by).trim(), actor: null });
/** Who decided something, and when, as the store keeps it: { by, at }. */
export function decision(by, at) {
  const p = person(by);
  if (!p.name) throw new Error('A name is needed for that.');
  return { by: p.name, at: stamp(at || new Date()) };
}
/** One message, as the store keeps it. `empty`: it may have no words (a suggestion with no reason given). */
export const messageOf = (by, text, at, { empty = false } = {}) => message(by, text, at, empty);
function message(by, text, at, empty = false) {
  const p = person(by), words = str(text).replace(/\r\n?/g, '\n').trim();
  if (!p.name) throw new Error('A comment needs a name to go with it.');
  if (!words && !empty) throw new Error('A comment needs some words.');
  const m = { by: p.name, at: stamp(at || new Date()), text: words };
  if (p.actor && p.actor.id != null) m.actor = { id: str(p.actor.id), ...(p.actor.kind ? { kind: str(p.actor.kind) } : {}) };
  return m;
}

/**
 * Add a comment: its anchors around [start, end) and its first message. Returns { text, id } or { error }.
 * @param {string} text
 * @param {{ start: number, end: number, by: string | { id?, name }, text: string, at?: Date | string, id?: string,
 *   tags?: string[] }} c  `tags`: the thread's tags, such as ['urgent'].
 */
export function addComment(text, { start, end, by, text: words, at, id, tags }) {
  text = String(text ?? '');
  const cid = id || newCommentId(text);
  try {
    const data = storeData(text), m = message(by, words, at);
    const ins = commentInsert(text, start, end, cid);
    if (ins.error) return { error: ins.error };
    data[cid] = { messages: [m], ...(Array.isArray(tags) && tags.length ? { tags: [...new Set(tags.map(String))] } : {}) };
    return { text: writeStore(applyEdits(text, ins.edits), data), id: cid, start: ins.start, end: ins.end };
  } catch (e) { return { error: e.message }; }
}

/** Add a reply to a thread. Returns { text } or { error }. */
export function replyTo(text, id, { by, text: words, at }) {
  try {
    const data = storeData(text);
    const t = data[id] && typeof data[id] === 'object' ? data[id] : (data[id] = {});
    (Array.isArray(t.messages) ? t.messages : (t.messages = [])).push(message(by, words, at));
    return { text: writeStore(text, data) };
  } catch (e) { return { error: e.message }; }
}

/** Resolve (resolved: true) or reopen a thread, recording who and when. Returns { text } or { error }. */
export function setResolved(text, id, resolved, { by, at } = {}) {
  try {
    const data = storeData(text), p = person(by);
    if (!p.name) throw new Error('A name is needed to resolve or reopen a comment.');
    const t = data[id] && typeof data[id] === 'object' ? data[id] : (data[id] = { messages: [] });
    const when = { by: p.name, at: stamp(at || new Date()) };
    if (resolved) { t.resolved = when; delete t.reopened; }
    else {
      // A suggestion: one rejected is open again; one accepted is in the text already.
      if (t.suggest?.accepted) throw new Error('This suggestion was accepted, so its words are in the text. Suggest changing them back.');
      if (t.suggest?.rejected) { t.suggest = { ...t.suggest }; delete t.suggest.rejected; }
      delete t.resolved; t.reopened = when;
    }
    return { text: writeStore(text, data) };
  } catch (e) { return { error: e.message }; }
}

/**
 * Delete a thread: its anchors (the words between them stay) and its entry in the store. Returns { text } or
 * { error }.
 */
export function deleteThread(text, id) {
  try {
    const data = storeData(text);
    delete data[id];
    const { anchors } = findComments(text);
    const edits = [];
    for (const a of anchors.filter(x => x.id === id)) { edits.push({ start: a.open.start, end: a.open.end, text: '' }); if (a.close) edits.push({ start: a.close.start, end: a.close.end, text: '' }); }
    return { text: writeStore(applyEdits(text, edits), data) };
  } catch (e) { return { error: e.message }; }
}

// ---------- Merging (merge.js calls this) ----------
const mkey = m => JSON.stringify([str(m?.by), str(m?.at), str(m?.text)]);
const later = (a, b) => (str(a?.at) > str(b?.at) ? a : b);
/**
 * Merge three versions of the store's data, thread by thread and message by message: messages either side added
 * are all kept (ordered by time); a thread either side deleted is gone unless the other side added to it; resolving
 * and reopening take the later of the two sides' changes; tags merge as a set (either side's additions and removals). Unknown keys: mine's, then theirs' where mine didn't change.
 * @returns {object} the merged data.
 */
export function mergeStores(base = {}, mine = {}, theirs = {}) {
  base = base || {}; mine = mine || {}; theirs = theirs || {};
  const ids = [...new Set([...Object.keys(base), ...Object.keys(mine), ...Object.keys(theirs)])];
  const out = {};
  for (const id of ids) {
    const b = base[id], m = mine[id], t = theirs[id];
    // The places marked OK merge as a set: either side's new ones are kept, one either side took back is gone.
    if ([b, m, t].some(x => x) && [b, m, t].every(x => !x || isOkEntry(id, x))) {
      const all = { ...b, ...t, ...m }, has = (x, k) => Object.prototype.hasOwnProperty.call(x || {}, k);
      const kept = Object.entries(all).filter(([k]) => !has(b, k) || (has(m, k) && has(t, k)));
      if (kept.length) out[id] = Object.fromEntries(kept);
      continue;
    }
    const msgs = x => (x && Array.isArray(x.messages) ? x.messages : []);
    const bk = new Set(msgs(b).map(mkey));
    const added = x => msgs(x).filter(y => !bk.has(mkey(y)));
    if (b && (!m || !t)) {
      // Deleted by one side: gone, unless the other side added messages since.
      const other = m || t;
      if (!other || !added(other).length) continue;
    }
    const keep = msgs(b).filter(y => (!m || msgs(m).some(z => mkey(z) === mkey(y))) && (!t || msgs(t).some(z => mkey(z) === mkey(y))));
    const seen = new Set(keep.map(mkey));
    const extra = [...added(m), ...added(t)].filter(y => !seen.has(mkey(y)) && seen.add(mkey(y)));
    extra.sort((x, y) => (str(x.at) < str(y.at) ? -1 : str(x.at) > str(y.at) ? 1 : 0));
    const merged = { ...(b || {}) };
    for (const side of [t, m]) if (side) for (const k of Object.keys(side)) if (k !== 'messages' && JSON.stringify(side[k]) !== JSON.stringify(b?.[k])) merged[k] = side[k];
    // Tags, as a set: a tag either side added is on, one either side took off is off, the rest as they were.
    const tl = x => (x && Array.isArray(x.tags) ? x.tags : null);
    if (tl(m) || tl(t) || tl(b)) {
      const bt = tl(b) || [], mt = m ? tl(m) || [] : bt, tt = t ? tl(t) || [] : bt;
      if ((!m || Array.isArray(m.tags) || m.tags == null) && (!t || Array.isArray(t.tags) || t.tags == null)) {
        const off = new Set([...bt.filter(x => !mt.includes(x)), ...bt.filter(x => !tt.includes(x))]);
        const tags = [...new Set([...bt, ...mt, ...tt])].filter(x => !off.has(x) || (!bt.includes(x)));
        if (tags.length) merged.tags = tags; else delete merged.tags;
      }
    }
    // Resolved or reopened: the later change wins.
    const state = x => (x ? (x.resolved ? { resolved: x.resolved } : x.reopened ? { reopened: x.reopened } : {}) : null);
    const sb = JSON.stringify(state(b)), sm = state(m), st = state(t);
    const cm = m && JSON.stringify(sm) !== sb, ct = t && JSON.stringify(st) !== sb;
    let s = cm && ct ? (later(sm.resolved || sm.reopened, st.resolved || st.reopened) === (sm.resolved || sm.reopened) ? sm : st) : cm ? sm : ct ? st : state(b) || sm || st || {};
    delete merged.resolved; delete merged.reopened;
    merged.messages = [...keep, ...extra];
    // A suggestion decided on either side is decided. Accepted wins over rejected: its words are in the text by then.
    const sug = [m, t].map(x => x?.suggest).filter(x => x && typeof x === 'object');
    const yes = sug.find(x => x.accepted), no = sug.find(x => x.rejected), undone = no && !yes && b?.suggest?.rejected && sug.some(x => !x.rejected);
    if (yes) { merged.suggest = { ...merged.suggest, accepted: yes.accepted }; delete merged.suggest.rejected; s = { resolved: yes.accepted }; }
    else if (no && !undone) { merged.suggest = { ...merged.suggest, rejected: no.rejected }; s = { resolved: no.rejected }; }
    Object.assign(merged, s);
    out[id] = merged;
  }
  return out;
}

/**
 * For merge.js: the three texts without their stores, and the merged store to put back at the end ('' for none).
 * When a store can't be read, null: the merge then treats the text as it is (and the store as words).
 */
export function separateStores(base, mine, theirs) {
  const parts = [base, mine, theirs].map(x => {
    const text = String(x ?? ''), { store } = findComments(text);
    if (!store) return { text, data: {} , had: false };
    if (store.error || store.more) return null;
    let a = store.start; while (a > 0 && /\s/.test(text[a - 1])) a--;
    const z = Math.min(text.length, store.end + (text[store.end] === '\n' ? 1 : 0));
    const rest = text.slice(0, a) + (text.slice(z).trim() ? '\n\n' + text.slice(z).replace(/^\s+/, '') : (/\n$/.test(text) ? '\n' : ''));
    return { text: rest, data: store.data, had: true };
  });
  if (parts.some(p => !p)) return null;
  if (!parts.some(p => p.had)) return { texts: parts.map(p => p.text), append: text => text };
  const data = mergeStores(parts[0].data, parts[1].data, parts[2].data);
  return { texts: parts.map(p => p.text), data, append: text => writeStore(text, data) };
}

// ---------- Comparing versions (history-panels.js, versions-panel.js) ----------
// Randal (26 Dec 2026): "Compare versions looks wild with comment JSON." Compare versions… and Who wrote what work on
// words, so the threads block came out as raw JSON. They compare the text without it (storeless), and say what
// happened to the threads in words (threadChanges), diffed by thread and message; the anchors stay in the text and are
// drawn as small chips (diff-view.js commentChipNodes), like Tidy view's.

/**
 * The text without its threads block (and the blank lines before it), and the block's data: { text, data, error }.
 * `error`: the block couldn't be read (then `text` keeps it, as written, so nothing is hidden). No block: data {}.
 */
export function storeless(text) {
  text = String(text ?? '');
  if (!hasComments(text)) return { text, data: {}, error: null };
  const { store } = findComments(text);
  if (!store) return { text, data: {}, error: null };
  if (store.error || store.more) return { text, data: null, error: store.error || 'More than one {comment threads} block.' };
  let a = store.start; while (a > 0 && /\s/.test(text[a - 1])) a--;
  const z = Math.min(text.length, store.end + (text[store.end] === '\n' ? 1 : 0));
  const rest = text.slice(0, a) + (text.slice(z).trim() ? '\n\n' + text.slice(z).replace(/^\s+/, '') : (/\n$/.test(text) ? '\n' : ''));
  return { text: rest, data: store.data || {}, error: null };
}

const cut = (t, n) => { t = String(t ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t; };
const names = list => (list.length < 3 ? list.join(' and ') : list.slice(0, -1).join(', ') + ', and ' + list[list.length - 1]);

/**
 * What happened to the comment threads between two versions of a text, in words, thread by thread and message by
 * message: "New comment by Mara Ellison on “masks were carved”", "Comment k3x9: Jun Park replied", "Comment r2d5
 * resolved by Ada Quinn", "Comment r2d5 reopened by Jun Park", "Comment k3x9 marked urgent", "Comment k3x9 deleted",
 * "Comment k3x9: its words were deleted". Each: { id, kind, text, detail? } (`detail`: the words of the new
 * message(s), plain). Threads in the newer text's order, then those deleted. A block that can't be read on either
 * side gives one entry (kind 'unreadable') and nothing else.
 * @param {string} before
 * @param {string} after
 * @returns {Array<{ id: string|null, kind: string, text: string, detail?: string }>}
 */
export function threadChanges(before, after) {
  const A = storeless(before), B = storeless(after);
  if (A.error || B.error) return [{ id: null, kind: 'unreadable', text: `The comment threads couldn’t be read in the ${A.error ? 'older' : 'newer'} version, so they are compared as text.` }];
  const fa = findComments(String(before ?? '')), fb = findComments(String(after ?? ''));
  const ta = new Map(fa.threads.map(t => [t.id, t])), tb = new Map(fb.threads.map(t => [t.id, t]));
  const out = [], push = (id, kind, text, detail) => out.push({ id, kind, text, ...(detail ? { detail } : {}) });
  const plain = m => cut(messagePlain(m.text), 80);
  for (const t of fb.threads) {
    if (!t.data && !t.messages.length) continue;   // an anchor with no thread, in both or only here: not a thread change
    const o = ta.get(t.id), name = `${t.suggest ? 'Suggestion' : 'Comment'} ${t.id}`;
    if (!o || (!o.data && !o.messages.length)) {
      const first = t.messages[0], quote = t.anchor ? quoteOf(String(after), t.anchor, 60) : '';
      push(t.id, 'new', `New ${t.suggest ? 'suggestion' : 'comment'}${first?.by ? ' by ' + first.by : ''}${quote ? ` on “${quote}”` : t.anchor?.point ? ' at a point' : ''}`, [t.suggest && suggestSays(t.suggest), first && plain(first)].filter(Boolean).join(' '));
      const replies = t.messages.slice(1);
      if (replies.length) push(t.id, 'reply', `${name}: ${names([...new Set(replies.map(m => m.by || 'someone'))])} replied`, replies.map(plain).join(' / '));
      if (t.resolved) push(t.id, 'resolved', `${name} ${decidedAs(t)}${t.resolved.by ? ' by ' + t.resolved.by : ''}`);
      if (t.urgent) push(t.id, 'tag', `${name} marked urgent`);
      continue;
    }
    const had = new Set(o.messages.map(mkey)), has = new Set(t.messages.map(mkey));
    const added = t.messages.filter(m => !had.has(mkey(m))), gone = o.messages.filter(m => !has.has(mkey(m)));
    if (added.length) push(t.id, 'reply', `${name}: ${names([...new Set(added.map(m => m.by || 'someone'))])} ${added.length > 1 && new Set(added.map(m => m.by)).size === 1 ? `replied (${added.length})` : 'replied'}`, added.map(plain).join(' / '));
    if (gone.length) push(t.id, 'removed-message', `${name}: ${gone.length === 1 ? `a message by ${gone[0].by || 'someone'}` : `${gone.length} messages`} taken out`);
    if (o.open && !t.open) push(t.id, 'resolved', `${name} ${decidedAs(t)}${t.resolved?.by ? ' by ' + t.resolved.by : ''}`);
    else if (!o.open && t.open) push(t.id, 'reopened', `${name} reopened${t.reopened?.by ? ' by ' + t.reopened.by : ''}`);
    for (const g of t.tags.filter(x => !o.tags.includes(x))) push(t.id, 'tag', g === URGENT ? `${name} marked urgent` : `${name} tagged “${g}”`);
    for (const g of o.tags.filter(x => !t.tags.includes(x))) push(t.id, 'tag', g === URGENT ? `${name} no longer urgent` : `${name}: tag “${g}” taken off`);
    if (o.anchor && !t.anchor) push(t.id, 'unanchored', `${name}: its words were deleted`);
    else if (!o.anchor && t.anchor) push(t.id, 'anchored', `${name}: back on “${quoteOf(String(after), t.anchor, 60)}”`);
    else if (o.anchor && t.anchor && !o.anchor.point && !t.anchor.point) {
      const qa = quoteOf(String(before), o.anchor, 60), qb = quoteOf(String(after), t.anchor, 60);
      if (qa !== qb) push(t.id, 'words', `${name}: now on “${qb}”`);
    }
  }
  // The anonymity check's OKs: how many places were marked, or taken back.
  const oks = f => { const d = f.store?.data?.[OK_KEY]; return isOkEntry(OK_KEY, d) ? Object.keys(d) : []; };
  const oa = oks(fa), ob = oks(fb), on = ob.filter(k => !oa.includes(k)).length, off = oa.filter(k => !ob.includes(k)).length;
  const places = n => `${n} place${n === 1 ? '' : 's'}`;
  if (on) push(OK_KEY, 'anonymity', `${places(on)} marked OK in the anonymity check`);
  if (off) push(OK_KEY, 'anonymity', `${places(off)} no longer marked OK in the anonymity check`);
  for (const o of fa.threads) {
    if (tb.has(o.id) && (tb.get(o.id).data || tb.get(o.id).messages.length)) continue;
    if (!o.data && !o.messages.length) continue;
    push(o.id, 'deleted', `Comment ${o.id} deleted`, o.messages[0] ? `${o.messages[0].by}: ${plain(o.messages[0])}` : '');
  }
  return out;
}

/** threadChanges' list in a line, for a summary: "2 comment changes" (empty for none). */
export const threadChangesText = list => { const n = list.filter(c => c.kind !== 'unreadable').length; return n ? `${n} comment change${n === 1 ? '' : 's'}` : ''; };

/**
 * A comment anchor's words for a chip in a comparison (diff-view.js): { kind: 'start' | 'end' | 'point', id }, or null
 * when the text isn't one comment anchor.
 */
export function anchorChip(raw) {
  const t = readCommentTag(String(raw ?? ''));
  if (!t || !t.id || !['open', 'end', 'point'].includes(t.type)) return null;
  return { kind: t.type === 'open' ? 'start' : t.type, id: t.id };
}

// ---------- A message's Markdown, a safe subset ----------
// Messages are stored as Markdown and shown with a little of it: *emphasis* (or _emphasis_), **strong** (or
// __strong__), `code`, [links](https://…) (http and https only), line breaks, and paragraphs (a blank line). Nothing
// else is read: every other character, HTML included, is text. parseMessage gives a tree of plain objects, which the
// dialogs build into DOM nodes one by one (messageNodes in comments-dialog.js), never through innerHTML.

/** A link's address, if a message may link to it: http or https, absolute. Otherwise ''. */
export function safeLink(href) {
  const s = String(href ?? '').trim();
  if (!/^https?:\/\//i.test(s)) return '';
  try { const u = new URL(s); return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : ''; } catch { return ''; }
}

const ESCAPABLE = /[\\`*_[\]()<>{}#!~|.+-]/;
const isSpace = c => c === undefined || /\s/.test(c);
const isWord = c => c !== undefined && /[\p{L}\p{N}]/u.test(c);

// Inline Markdown: [{ type: 'text', text } | { type: 'br' } | { type: 'code', text } | { type: 'em' | 'strong',
// children } | { type: 'link', href, children }].
function inline(s, inLink = false) {
  const out = [];
  let buf = '';
  const text = t => { buf += t; };
  const flush = () => { if (buf) { const last = out[out.length - 1]; if (last && last.type === 'text') last.text += buf; else out.push({ type: 'text', text: buf }); buf = ''; } };
  const push = node => { flush(); out.push(node); };
  for (let i = 0; i < s.length;) {
    const c = s[i];
    if (c === '\\' && i + 1 < s.length && ESCAPABLE.test(s[i + 1])) { text(s[i + 1]); i += 2; continue; }
    if (c === '\n') { push({ type: 'br' }); i++; continue; }
    if (c === '`') {
      let n = 1; while (s[i + n] === '`') n++;
      const fence = '`'.repeat(n);
      let j = s.indexOf(fence, i + n);
      while (j >= 0 && (s[j + n] === '`' || s[j - 1] === '`')) j = s.indexOf(fence, j + 1);
      if (j > i + n - 1 && j >= 0) {
        let code = s.slice(i + n, j).replace(/\n/g, ' ');
        if (/^ .*[^ ].* $/.test(code)) code = code.slice(1, -1);
        push({ type: 'code', text: code }); i = j + n; continue;
      }
      text(fence); i += n; continue;
    }
    if (c === '[' && !inLink) {
      // [words](address): the words may hold brackets in pairs; the address has no spaces.
      let depth = 0, j = i;
      for (; j < s.length; j++) {
        if (s[j] === '\\') { j++; continue; }
        if (s[j] === '[') depth++;
        else if (s[j] === ']' && --depth === 0) break;
      }
      const m = j < s.length && /^\(\s*([^\s()]+(?:\([^\s()]*\)[^\s()]*)*)\s*\)/.exec(s.slice(j + 1));
      if (m) {
        const href = safeLink(m[1]);
        const label = s.slice(i + 1, j);
        if (href && label.trim()) { push({ type: 'link', href, children: inline(label, true) }); i = j + 1 + m[0].length; continue; }
      }
      text(c); i++; continue;
    }
    if (c === '*' || c === '_') {
      let n = 1; while (s[i + n] === c) n++;
      const opens = !isSpace(s[i + n]) && (c === '*' || !isWord(s[i - 1]));
      const closer = (from, want) => {
        // The first run of the same mark after some words, not after a space, that can close: its [start, end).
        for (let p = from; p < s.length; p++) {
          if (s[p] === '\\') { p++; continue; }
          if (s[p] === '`') { let k = 1; while (s[p + k] === '`') k++; const z = s.indexOf('`'.repeat(k), p + k); if (z > 0) { p = z + k - 1; continue; } }
          if (s[p] !== c) continue;
          let q = p; while (s[q] === c) q++;
          if (p > from && !isSpace(s[p - 1]) && (c === '*' || !isWord(s[q])) && (want === 2 ? q - p >= 2 : q - p !== 2)) return [p, q];
          p = q - 1;
        }
        return null;
      };
      if (opens && n >= 2) {
        const z = closer(i + 2, 2);
        if (z) { push({ type: 'strong', children: inline(s.slice(i + 2, z[1] - 2), inLink) }); i = z[1]; continue; }
      }
      if (opens && n !== 2) {
        const z = closer(i + 1, 1);
        if (z) { push({ type: 'em', children: inline(s.slice(i + 1, z[1] - 1), inLink) }); i = z[1]; continue; }
      }
      text(c); i++; continue;
    }
    text(c); i++;
  }
  flush();
  return out;
}

/**
 * A message's text as a tree, for showing it: an array of paragraphs, each an array of inline nodes ({ type: 'text',
 * text }, { type: 'br' }, { type: 'code', text }, { type: 'em' | 'strong', children }, { type: 'link', href,
 * children }). Only those: everything else in the message is text.
 * @param {string} text
 * @returns {Array<Array<object>>}
 */
export function parseMessage(text) {
  return String(text ?? '').replace(/\r\n?/g, '\n').trim().split(/\n[ \t]*\n\s*/).filter(p => p.trim()).map(p => inline(p.replace(/[ \t]+\n/g, '\n')));
}

/** A message's words without its Markdown marks, on one line: for lists, chips, and spoken labels. */
export function messagePlain(text) {
  const words = nodes => nodes.map(n => (n.type === 'text' || n.type === 'code' ? n.text : n.type === 'br' ? ' ' : words(n.children))).join('');
  return parseMessage(text).map(words).join(' ').replace(/\s+/g, ' ').trim();
}

// ---------- Tags on a thread (urgent, for now) ----------
/** The tag the editor offers: a thread marked urgent. Any other tag in a thread's `tags` is kept as written. */
export const URGENT = 'urgent';

/**
 * Add a tag to a thread, or take it off (on: false), keeping its other tags in their order. Returns { text } or
 * { error }. A `tags` that isn't a list (edited by hand) is kept as written and refused.
 */
export function setTag(text, id, tag, on) {
  try {
    const data = storeData(text);
    if (!data[id] || typeof data[id] !== 'object') throw new Error(`There is no thread ${id}.`);
    const t = data[id];
    if (t.tags != null && !Array.isArray(t.tags)) throw new Error(`The thread ${id}'s tags aren't a list. They are kept as written.`);
    const tags = (t.tags || []).filter(x => x !== tag);
    if (on) tags.push(tag);
    else if (tags.length === (t.tags || []).length) return { text };
    if (tags.length) t.tags = tags; else delete t.tags;
    return { text: writeStore(text, data) };
  } catch (e) { return { error: e.message }; }
}

// ---------- Words for people ----------
/** A thread's first words, for lists and chips: "Mara Ellison: Twice, or three times?" (Markdown marks left out). */
export function threadSummary(t, n = 80) {
  const m = t.messages[0];
  if (!m && !t.suggest) return 'A comment with no messages';
  const words = [t.suggest && suggestSays(t.suggest), m && messagePlain(m.text)].filter(Boolean).join(' ');
  return `${m?.by || 'Someone'}: ${words.length > n ? words.slice(0, n - 1).trimEnd() + '…' : words}`;
}

/** What a suggestion does, in words: "Replace “lowest pews” with “front pews”." */
export function suggestSays(s, n = 60) {
  const q = x => `“${cut(x, n) || (x ? 'a space' : '')}”`;
  return !s.was ? `Insert ${q(s.text)}.` : !s.text ? `Delete ${q(s.was)}.` : `Replace ${q(s.was)} with ${q(s.text)}.`;
}

/** The commented words (anchors and other tags taken out), cut to n characters. */
export function quoteOf(text, anchor, n = 120) {
  if (!anchor || anchor.point) return '';
  const words = stripComments(String(text).slice(anchor.inner.start, anchor.inner.end)).replace(/\s+/g, ' ').trim();
  return words.length > n ? words.slice(0, n - 1).trimEnd() + '…' : words;
}

/** A time as a comment shows it: "24 Dec 2026, 10:00" (in the reader's time zone, when the browser knows it). */
export function whenText(at) {
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return str(at);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const p = x => String(x).padStart(2, '0');
  return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}, ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** How a thread that isn't open was closed: 'accepted', 'rejected', or 'resolved'. */
export const decidedAs = t => (t.suggest?.accepted ? 'accepted' : t.suggest?.rejected ? 'rejected' : 'resolved');

/** "3 comments", "1 comment" (open threads), then suggestions and the resolved ones: "3 comments, 2 suggestions, 1 resolved". */
export function countText(threads) {
  const open = threads.filter(t => t.open).length, done = threads.length - open, sug = threads.filter(t => t.open && t.suggest).length, notes = open - sug;
  const said = [(notes || !sug) && `${notes} comment${notes === 1 ? '' : 's'}`, sug && `${sug} suggestion${sug === 1 ? '' : 's'}`].filter(Boolean).join(', ');
  return said + (done ? `, ${done} resolved` : '');
}

/**
 * The comments as a report for Copy report (report.js): a section per thread, its quote and state, then each
 * message's author and time with its words.
 * @param {string} text
 * @param {{ title?: string, date?: string, resolved?: boolean }} [o]  `resolved: false` leaves resolved threads out.
 */
export function commentsReport(text, { title = 'Comments', date = '', resolved = true } = {}) {
  const { threads } = findComments(text);
  const shown = threads.filter(t => resolved || t.open);
  return {
    title, date,
    sections: shown.map(t => ({
      heading: `${t.anchor ? (t.anchor.point ? 'At a point' : `On “${quoteOf(text, t.anchor, 70)}”`) : 'Its text was deleted'} (${t.open ? 'open' : `${decidedAs(t)} by ${t.resolved.by || 'someone'}${t.resolved.at ? `, ${whenText(t.resolved.at)}` : ''}`}${t.urgent ? ', urgent' : ''})`,
      rows: [...(t.suggest ? [['Suggestion', suggestSays(t.suggest, 400)]] : []), ...t.messages.filter(m => m.text || !t.suggest).map(m => [`${m.by}, ${whenText(m.at)}`, m.text.replace(/\s+/g, ' ')])]
    })),
    notes: [shown.length ? countText(shown) + '.' : 'No comments.']
  };
}
