// draft.inator: the anonymity check's list, for Tools → Check anonymity… and the mark beside Audience in the preview
// control. reveals.js finds the places (rules, no language model); here they are gathered for the copy that hides the
// writers, whichever copy is previewed, given an identity that survives edits elsewhere, and matched with the ones a
// person marked OK.
//
// The OKs are kept with the article (Randal, 31 Dec 2026), in the comments' store, under a key of their own:
//   {comment threads}
//   { "anonymity-ok": { "name-1k2j3h": { "rule": "name", "text": "Ada Lovelace", "copy": "audience:reviewer", "by": "…", "at": "…" } } }
//   {comment end}
// so they travel with the file, its versions, and its merges, and are never published: every host already takes the
// whole store out (stripComments), one with an older draft.inator too. Pure: no window, no document.

import { checkReveals, writersOf, applyFix } from './reveals.js';
import { accessCatalog, hasAccess, concealFor, writeNatural, writeBlock } from './access.js';
import { isSensitive, sensitiveFix } from './sensitive.js';
import { findComments, writeStore, stamp, OK_KEY, isOkEntry } from './comments.js';

export { OK_KEY };

/** One finding's kind, in a word or two, for the head of its card. */
export const RULE_NAMES = Object.freeze({
  'sensitive-name': 'Name to keep private', 'sensitive-topic': 'Topic to keep private',
  problem: 'A passage that can’t be read', spelling: 'An earlier spelling', host: 'Found by the app', name: 'Name', 'self-citation': 'Citing your own work',
  phrase: 'Phrase', section: 'Thanks or funding', site: 'Your own site', field: 'Hidden detail', numbering: 'Numbering', footnote: 'Footnote'
});
/** What can't be marked OK: a passage that can't be read keeps every copy from being made until it is fixed. */
export const mustFix = f => f.rule === 'problem' || f.rule === 'spelling';

/**
 * The copies that hide who wrote the page, or one of its fields: one per value that does ({ id: 'audience:reviewer',
 * condition, value, label }), in the app's order.
 */
export function anonymityCopies(host) {
  const out = [];
  for (const c of accessCatalog(host).conditions.values()) for (const v of c.values.values()) {
    if ((v.conceal || []).some(k => k === 'authors' || /^field:/.test(k))) out.push({ id: `${c.id}:${v.id}`, condition: c.id, value: v.id, label: v.label || v.id });
  }
  return out;
}

// The readers to check a copy for: its value, with every combination of the other conditions' values, so a name shown
// only in print is found from the web page too. Without passages the wording is the same in all of them: one is enough.
const MOST = 24;
function readersFor(copy, view, cat, text) {
  let list = [{ ...view, [copy.condition]: copy.value }];
  if (!hasAccess(text)) return list;
  for (const c of cat.conditions.values()) {
    if (c.id === copy.condition) continue;
    const next = list.flatMap(ctx => [view[c.id], ...[...c.values.keys()].filter(v => v !== view[c.id])].filter(v => v != null).map(v => ({ ...ctx, [c.id]: v })));
    if (next.length > MOST) break;
    list = next;
  }
  return list;
}

// ---------- A finding's identity ----------
// The words around a place, as everyone else reads them: a fix beside it (a reviewer's wording put in, everyone else's
// kept) and a comment put on it change nothing here, so an OK stays an OK. Rewriting the sentence asks again.
const plain = s => s.replace(/\{access (?!otherwise|end)[^{}]*\}(?:(?!\{access )[\s\S])*\{access otherwise\}/g, '').replace(/\{access [^{}]*\}/g, '')
  .replace(/\{comment [^{}]*\}/g, '').replace(/\s+/g, ' ');
/** The words before and after a place, plain, at most `n` characters each, cut between words. */
export function around(text, f, n = 90) {
  if (!(f.start >= 0)) return { before: '', after: '' };
  const from = Math.max(0, text.lastIndexOf('\n\n', f.start - 1) + 1), z = text.indexOf('\n\n', f.end), to = z < 0 ? text.length : z;
  const b = plain(text.slice(Math.max(from, f.start - 1200), f.start)).trimStart(), a = plain(text.slice(f.end, Math.min(to, f.end + 1200))).trimEnd();
  const before = b.length > n ? '…' + b.slice(-n).replace(/^\S*\s/, '') : b, after = a.length > n ? a.slice(0, n).replace(/\s\S*$/, '') + '…' : a;
  return { before, after };
}
function hash(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(36);
}
/** A finding's id: its rule, its words, the copy, and the words just around it. The same place after edits elsewhere. */
export function findingId(text, f, copyId = '') {
  const { before, after } = around(text, f, 400);
  return `${f.rule}-${hash([copyId, f.rule, f.text.replace(/\s+/g, ' ').trim(), f.start >= 0 ? '' : f.message, before.slice(-24), after.slice(0, 24)].join('\u0000'))}`;
}

// ---------- The OKs, in the store ----------
/** The places marked OK: { id: { rule, text?, copy?, by?, at } }. Empty when there are none, or the store can't be read. */
export function readOks(text) {
  const d = findComments(text).store?.data?.[OK_KEY];
  return d && isOkEntry(OK_KEY, d) ? d : {};
}
/**
 * The text with findings marked OK (`on`), or no longer: { text } or { error }. Only the store changes.
 * @param {string} text  The whole body, store and all.
 * @param {Array<{ id, rule, text }>} findings
 * @param {{ copy?: string, by?: string, at?, hide?: (words: string) => boolean }} [o]  `hide`: words that must not be
 *   kept here (the app's private names and topics). One of those names or topics marked OK keeps neither its words nor
 *   a copy: it is for every copy.
 */
export function setOks(text, findings, on, { copy = '', by = '', at, hide } = {}) {
  try {
    const { store } = findComments(text);
    if (store?.error) throw new Error(store.error);
    const data = structuredClone(store?.data || {}), had = data[OK_KEY];
    if (had && !isOkEntry(OK_KEY, had)) throw new Error(`A comment has the id ${OK_KEY}, so OKs can’t be kept.`);
    const oks = had || {};
    for (const f of findings) {
      if (!on) { delete oks[f.id]; continue; }
      const own = isSensitive(f), words = String(f.text || f.message || '').replace(/\s+/g, ' ').trim();
      oks[f.id] = { rule: f.rule, ...(!own && !hide?.(words) && { text: words.slice(0, 80) }), ...(!own && copy && { copy }), ...(by && { by }), at: stamp(at || new Date()) };
    }
    if (Object.keys(oks).length) data[OK_KEY] = oks; else delete data[OK_KEY];
    return { text: writeStore(text, data) };
  } catch (e) { return { error: e.message }; }
}

/** The text with everything marked OK as `oks` has it ({ id: entry }): { text } or { error }. */
export function putOks(text, oks) {
  try {
    const { store } = findComments(text);
    if (store?.error) throw new Error(store.error);
    const data = structuredClone(store?.data || {});
    if (data[OK_KEY] && !isOkEntry(OK_KEY, data[OK_KEY])) return { text };
    if (Object.keys(oks).length) data[OK_KEY] = structuredClone(oks); else delete data[OK_KEY];
    return { text: writeStore(text, data) };
  } catch (e) { return { error: e.message }; }
}

// ---------- The check ----------
/**
 * Every place to look at for one copy.
 * @param {string} text  The body, without the store.
 * @param {object|null} copy  One of anonymityCopies, or null: only the copy previewed is checked.
 * @param {object} view  The preview control's values.
 * @param {object} o  checkReveals' options (`host`, `identity`, `frontMatter`, `works`, `keyword`).
 * @returns {{ findings: Array, unnamed: boolean }}  Each finding is checkReveals', with `id`, and `here` when it is
 *   only in the copy previewed. `unnamed`: the copy hides the writers, but no writer's name is known.
 */
export function checkCopy(text, copy, view, o) {
  const cat = accessCatalog(o.host), seen = new Set(), findings = [], ids = new Map();
  const take = (ctx, here) => {
    for (const f of checkReveals(text, { ...o, context: ctx }).findings) {
      const k = `${f.rule}:${f.start}:${f.end}:${f.start < 0 ? f.message : ''}`;
      if (seen.has(k)) continue;
      seen.add(k);
      findings.push({ ...f, here, id: findingId(text, f, copy?.id) });
    }
  };
  if (copy) for (const ctx of readersFor(copy, view, cat, text)) take(ctx, false);
  // The copy previewed too, for what isn't about names: passages that can't be read, and numbering it breaks.
  if (!copy || view[copy.condition] !== copy.value) take(view, !!copy);
  const order = Object.keys(RULE_NAMES);
  findings.sort((a, b) => order.indexOf(a.rule) - order.indexOf(b.rule) || a.start - b.start);
  // The same words with the same words around them, twice: told apart by their order.
  for (const f of findings) { const n = (ids.get(f.id) || 0) + 1; ids.set(f.id, n); if (n > 1) f.id += `-${n}`; }
  const hides = concealFor(copy ? { ...view, [copy.condition]: copy.value } : view, cat).has('authors');
  return { findings, unnamed: hides && !writersOf(o).length, hides };
}

/** For the mark in the preview control: { total, left, unnamed } for one copy, `left` those neither fixed nor OK. */
export function anonymityStatus(text, copy, view, o, oks) {
  const r = checkCopy(text, copy, view, o);
  return { total: r.findings.length, left: r.findings.filter(f => mustFix(f) || !own(oks, f.id)).length, unnamed: r.unnamed };
}
const own = (x, k) => Object.prototype.hasOwnProperty.call(x || {}, k);

// ---------- Fixing ----------
/** What a fix gives the copy to read, before the writer changes it ('' for left out); null where there is no such fix. */
export const suggested = f => (f.fix?.selector || f.fix?.kind === 'replace' ? f.fix.put : null);
/** The finding with its fix giving `words` in place of the suggestion ('' leaves the place out of that copy, or, for a
 * name or topic to keep private, out of the page). `text`: the page, for one of those. */
export function withWords(f, words, text = '') {
  if (f.fix?.kind === 'replace') return { ...f, fix: sensitiveFix(text, f.fix.start, f.fix.end, words) };
  if (!f.fix?.selector) return f;
  const w = String(words ?? '').trim(), { selector, kind } = f.fix;
  return { ...f, fix: { ...f.fix, put: w, replace: kind === 'wrap-block' ? writeBlock({ cases: [{ selector, text: w }], otherwise: f.text }) : writeNatural({ [selector]: w, otherwise: f.text }) } };
}
/**
 * Fix places at once, as one change: { start, end, replace, edits } to write over the text, or null when any of them
 * changed. `edits`: each place as it is after the change ({ start, now, was }), for taking one back (undoEdit).
 */
export function fixAll(text, list) {
  const sorted = [...list].sort((a, b) => a.start - b.start), edits = [];
  if (!sorted.length) return null;
  const start = sorted[0].fix?.start, end = sorted[sorted.length - 1].fix?.end;
  let out = '', at = start;
  for (const f of sorted) {
    const r = applyFix(text, f);
    if (!r || f.fix.start < at) return null;
    const now = r.text.slice(r.start, r.end);
    out += text.slice(at, f.fix.start);
    edits.push({ start: start + out.length, now, was: text.slice(f.fix.start, f.fix.end), ...(isSensitive(f) && { plain: true }), ...(f.fix.kind === 'unlink' && { inner: -1 }) });
    out += now; at = f.fix.end;
  }
  return { start, end, replace: out, edits };
}
/** Where two texts differ, as one stretch: { a, end, words } (`was` from `a` to `end` became `words`), or null. */
export function span(was, now) {
  if (was === now) return null;
  let a = 0, z = 0;
  while (a < was.length && a < now.length && was[a] === now[a]) a++;
  while (z < was.length - a && z < now.length - a && was[was.length - 1 - z] === now[now.length - 1 - z]) z++;
  return { a, end: was.length - z, words: now.slice(a, now.length - z) };
}
/**
 * Take back a run's changes, last first, and leave what was typed between them. The log holds changes
 * ({ start, now, was }, each in the text as it then was) and typing ({ typed, a, end, by }). A change typed over is
 * left as it is; returns how many were.
 * @param {{ getText(): string, replace(a, b, text, select) }} editor
 */
export function undoLog(editor, log) {
  const later = [];
  let missed = 0;
  for (const e of [...log].reverse()) {
    if (e.typed) { later.unshift({ ...e }); continue; }
    let at = e.start;
    const before = [];
    for (const u of later) {
      if (at + e.now.length <= u.a) before.push(u);
      else if (at >= u.end) at += u.by;
      else { at = -1; break; }
    }
    if (at < 0 || !editor.getText().startsWith(e.now, at)) { missed++; continue; }
    editor.replace(at, at + e.now.length, e.was, null);
    const by = e.was.length - e.now.length;
    for (const u of before) { u.a += by; u.end += by; }
  }
  return missed;
}
/**
 * Keep an earlier fix's place ({ start, now, was }) right after one more change to the text, `n` ({ start, was, now },
 * in the text as it was just before it). `inner`: a link whose words were kept (-1), or put back around them (1), so a
 * fix in the words is still there, a character along; and the words of a link removed can be changed in their turn.
 */
export function follow(e, n) {
  const z = n.start + n.was.length, i = n.start - e.start;
  if (e.inner && i >= 0 && z <= e.start + e.now.length) {
    const put = (s, k) => s.slice(0, k) + n.now + s.slice(k + n.was.length);
    e.now = put(e.now, i); e.was = put(e.was, i + 1);
  } else if (z <= e.start) e.start += n.now.length - n.was.length;
  else if (n.inner && i <= 0 && e.start + e.now.length <= z) e.start += n.inner;
}
/** Where a fix is now, to take it back: at its place, or the only place its words are; else -1. `plain` words, put in
 * for everyone, could be anyone's: only at their place. */
export function locateEdit(text, e) {
  if (text.startsWith(e.now, e.start)) return e.start;
  if (e.plain) return -1;
  const i = text.indexOf(e.now);
  return i >= 0 && text.indexOf(e.now, i + 1) < 0 ? i : -1;
}
