// draft.inator: suggested changes. One person proposes other words for a stretch of text; someone else accepts or
// rejects them. The article keeps the author's own words until a suggestion is accepted.
//
// A suggestion is a comment thread (comments.js) that also holds the words proposed:
//
//   Gray water laps the {comment id:k3x9}lowest pews{comment end | id:k3x9}.
//
//   {comment threads}
//   {
//     "k3x9": {
//       "messages": [ { "by": "Jun Park", "at": "2027-01-02T10:00:00Z", "text": "Plainer." } ],
//       "suggest": { "was": "lowest pews", "text": "front pews" }
//     }
//   }
//   {comment end}
//
// Why there and not in the prose: the words proposed are never in the article, so nothing that reads it (the preview,
// numbering, a word count, a host's own renderer, an older draft.inator) can show them by mistake, and stripComments()
// takes the whole of it out, as it always has. Replies, merging, and urgency come with the thread.
//
//   was   The words it was made for, comment tags left out. '' for words to put in at a point.
//   text  The words proposed, as Markdown. '' to take the words out.
//   accepted, rejected   { by, at }, once decided; the thread is then resolved too.
//
// Nothing guessed silently: a suggestion whose words have changed since is `stale`, and isn't accepted unless asked
// again (force). Accepting changes only the stretch's words: every other byte stays, and every comment inside the
// stretch keeps its tags. A change that would break a tag is refused. Pure: no window, no document.

import { findComments, commentInsert, applyEdits, writeStore, newCommentId, hasComments, readThreads, messageOf, decision } from './comments.js';
import { myers, budgetOf } from './words.js';

// The text of [a, z) with its comment tags taken out (the tags alone, never their lines), and where they were.
function bare(text, a, z, tags) {
  let out = '', at = a;
  const inside = [];
  for (const t of tags) {
    if (t.end <= a || t.start >= z) continue;
    out += text.slice(at, t.start);
    inside.push({ at: out.length, raw: text.slice(t.start, t.end) });
    at = t.end;
  }
  return { words: out + text.slice(at, z), inside };
}

/** 'insert' | 'delete' | 'replace': what a suggestion does. */
export const suggestionKind = s => (!s.was ? 'insert' : !s.text ? 'delete' : 'replace');

/**
 * Every suggestion in a text, in order: { id, kind, was, text, now, stale, state, by, at, decided, thread, anchor }.
 * `state`: 'open', 'accepted', 'rejected', or 'closed' (resolved as a comment, with nothing decided). `now`: the words
 * there today. `stale` (open ones): those aren't the words it was made for, or its place is gone.
 * @param {string} text
 */
export function findSuggestions(text) {
  text = String(text ?? '');
  const { threads, tags } = findComments(text);
  return threads.filter(t => t.suggest).map(t => {
    const a = t.anchor, s = t.suggest;
    const now = a && !a.unclosed ? bare(text, a.inner.start, a.inner.end, tags).words : null;
    const state = s.accepted ? 'accepted' : s.rejected ? 'rejected' : t.open ? 'open' : 'closed';
    return { id: t.id, kind: suggestionKind(s), was: s.was, text: s.text, now, stale: state === 'open' && now !== s.was, state,
      by: t.messages[0]?.by || '', at: t.messages[0]?.at || '', decided: s.accepted || s.rejected || null, thread: t, anchor: a };
  });
}
/** The suggestion with this id, or null. */
export const suggestionOf = (text, id) => findSuggestions(text).find(s => s.id === id) || null;

/**
 * Where a suggestion for a selection would go, and the words it is for: { start, end, was }, or { error } inside code.
 * The ends move out of any tag, code span, or math they fall in, as a comment's do.
 */
export function suggestRange(text, start, end) {
  text = String(text ?? '');
  const r = commentInsert(text, start, end, 'x');
  if (r.error) return { error: 'A suggestion can\'t start or end inside code. Select around it.' };
  return { start: r.start, end: r.end, was: bare(text, r.start, r.end, findComments(text).tags).words };
}

/**
 * Suggest a change to [start, end) (words to put in at a point, when they're equal). Returns { text, id } or { error }.
 * @param {string} text
 * @param {{ start: number, end: number, to: string, by: string | { id?, name }, why?: string, at?: Date | string,
 *   id?: string }} s  `to`: the words proposed ('' to take the words out); `why`: the reason, if any.
 */
export function addSuggestion(text, { start, end, to, by, why = '', at, id }) {
  text = String(text ?? '');
  try {
    const r = suggestRange(text, start, end);
    if (r.error) return r;
    const words = String(to ?? '').replace(/\r\n?/g, '\n');
    if (words === r.was) return { error: 'Nothing is changed yet.' };
    if (hasComments(words)) return { error: 'The words proposed can\'t hold a comment tag.' };
    const sid = id || newCommentId(text), data = readThreads(text);
    if (Object.prototype.hasOwnProperty.call(data, sid)) return { error: `There is already a comment ${sid}.` };
    data[sid] = { messages: [messageOf(by, why, at, { empty: true })], suggest: { was: r.was, text: words } };
    const made = writeStore(applyEdits(text, commentInsert(text, r.start, r.end, sid).edits), data);
    // Accepting it must work on the day it's made: a stray { or ` in the words could swallow a tag.
    const tried = acceptSuggestion(made, sid, { by: 'x', at });
    if (tried.error) return { error: tried.error };
    return { text: made, id: sid };
  } catch (e) { return { error: e.message }; }
}

/**
 * The smallest part of an edited passage that holds every change, so a sentence edited in one place is marked there and
 * not from end to end: { start, end, to } for addSuggestion. It ends at spaces, and never inside a tag, code, or math.
 * A passage with comments in it is left as it is.
 */
export function narrowSuggestion(text, { start, end, to }) {
  text = String(text ?? ''); to = String(to ?? '').replace(/\r\n?/g, '\n');
  const same = { start, end, to }, was = text.slice(start, end);
  if (hasComments(was) || !was || !to || was === to) return same;
  const most = Math.min(was.length, to.length);
  let p = 0, q = 0;
  while (p < most && was[p] === to[p]) p++;
  const edge = (s, i) => i === 0 || i === s.length || /\s/.test(s[i - 1]);
  while (p > 0 && !(edge(was, p) && edge(to, p))) p--;
  while (q < most - p && was[was.length - 1 - q] === to[to.length - 1 - q]) q++;
  const before = (s, i) => i === s.length || i === 0 || /\s/.test(s[i]) || /\s/.test(s[i - 1]);
  while (q > 0 && !(before(was, was.length - q) && before(to, to.length - q))) q--;
  const r = commentInsert(text, start + p, end - q, 'x');
  if (r.error || r.start < start || r.end > end || r.start > start + p || r.end < end - q) return same;
  return { start: r.start, end: r.end, to: to.slice(r.start - start, to.length - (end - r.end)) };
}

const pieces = s => s.match(/[\p{L}\p{M}\p{N}]+|\s+|[^\p{L}\p{M}\p{N}\s]/gu) || [];
// `to`, with the tags that stood inside `was` put back beside the same words: a tag in words that are gone goes where
// they were.
function carry(was, to, inside) {
  if (!inside.length) return to;
  const A = pieces(was), B = pieces(to), pairs = myers(A, B, budgetOf(400_000)) || [];
  const starts = list => { let n = 0; return [...list.map(p => { const at = n; n += p.length; return at; }), n]; };
  const a = starts(A), b = starts(B);
  const place = at => {
    // The word just before the tag, if it is still there; else the word just after; else the end of the last one kept.
    let last = 0;
    for (const [i, j] of pairs) {
      if (a[i] + A[i].length <= at) { last = b[j] + B[j].length; if (a[i] + A[i].length === at) return last; }
      else { if (a[i] === at) return b[j]; break; }
    }
    return last;
  };
  let out = '', from = 0;
  for (const t of inside) { const p = Math.max(from, place(t.at)); out += to.slice(from, p) + t.raw; from = p; }
  return out + to.slice(from);
}
// Every comment's place, in order: the same before and after a change, or the change broke one.
const shape = text => findComments(text).tags.map(t => t.raw).sort().join('\n');

/**
 * Accept a suggestion: its words go in, and it is marked accepted. Returns { text, start, end } (the new words' place)
 * or { error }, with `stale: true` when the words have changed since and `force` wasn't given.
 * @param {string} text
 * @param {string} id
 * @param {{ by: string | { id?, name }, at?: Date | string, force?: boolean }} who
 */
export function acceptSuggestion(text, id, { by, at, force = false } = {}) {
  text = String(text ?? '');
  try {
    const s = suggestionOf(text, id);
    if (!s) return { error: `There is no suggestion ${id}.` };
    if (s.state !== 'open') return { error: s.state === 'closed' ? 'This suggestion is closed. Reopen it first.' : `This suggestion was already ${s.state}.` };
    if (s.now === null) return { error: 'The place this suggestion was for is gone from the text.', stale: true };
    if (s.stale && !force) return { error: 'These words have changed since the suggestion was made.', stale: true };
    const { start, end } = s.anchor.inner, { inside } = bare(text, start, end, findComments(text).tags);
    const words = carry(s.now, s.text, inside), before = shape(text);
    const data = readThreads(text), done = decision(by, at);
    data[id].suggest = { ...data[id].suggest, accepted: done };
    data[id].resolved = done; delete data[id].reopened;
    const next = writeStore(text.slice(0, start) + words + text.slice(end), data);
    if (shape(next) !== before) return { error: 'These words would break a tag in the text: look for a {, a $, or a ` with no partner.' };
    return { text: next, start, end: start + words.length };
  } catch (e) { return { error: e.message }; }
}

/** Reject a suggestion: the article's words stay as they are, and it is marked rejected. Returns { text } or { error }. */
export function rejectSuggestion(text, id, { by, at } = {}) {
  text = String(text ?? '');
  try {
    const s = suggestionOf(text, id);
    if (!s) return { error: `There is no suggestion ${id}.` };
    if (s.state !== 'open') return { error: s.state === 'closed' ? 'This suggestion is closed. Reopen it first.' : `This suggestion was already ${s.state}.` };
    const data = readThreads(text), done = decision(by, at);
    data[id].suggest = { ...data[id].suggest, rejected: done };
    data[id].resolved = done; delete data[id].reopened;
    return { text: writeStore(text, data) };
  } catch (e) { return { error: e.message }; }
}

/**
 * What changes, word by word, for showing it: [{ type: 'same' | 'del' | 'ins', text }]. Joined, 'same' and 'del' are
 * `was`, and 'same' and 'ins' are `to`, exactly. Two stretches with little in common are shown whole, one then the other.
 */
export function suggestionParts(was, to) {
  was = String(was ?? ''); to = String(to ?? '');
  const whole = [{ type: 'del', text: was }, { type: 'ins', text: to }].filter(p => p.text);
  const A = pieces(was), B = pieces(to), pairs = myers(A, B, budgetOf(400_000));
  if (!pairs) return whole;
  const kept = pairs.reduce((n, [i]) => n + (/\S/.test(A[i]) ? A[i].length : 0), 0);
  if (kept < Math.min(was.length, to.length) * 0.3) return whole;
  const out = [], push = (type, text) => { if (!text) return; const l = out[out.length - 1]; if (l && l.type === type) l.text += text; else out.push({ type, text }); };
  let i = 0, j = 0;
  for (const [x, y] of [...pairs, [A.length, B.length]]) {
    push('del', A.slice(i, x).join('')); push('ins', B.slice(j, y).join(''));
    if (x < A.length) push('same', A[x]);
    i = x + 1; j = y + 1;
  }
  return out;
}
