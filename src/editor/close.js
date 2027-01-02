// draft.inator: the editor's close flow, the parts that don't need a page: what the host's `file.close` option turns
// on, what Escape does, the ⌘Enter key, and the words of Discard's confirm. Kept apart from editor.js so Node can test
// them (test/close.test.js). Plain browser JavaScript; also runs in Node.
//
// Randal (30 Dec 2026): the big Save button usually means "I'm done, take me back". With continuous versions, "save
// and keep editing" is rarer, and sometimes he wants to throw away what he did since opening. So a host that can take
// the writer back passes `file.close`, and the head's primary button becomes Done (save, then close); Save stays,
// secondary; Discard changes… goes back to the text as it was opened, keeping a version first. Without `close`,
// nothing changes. See docs/versions-and-save.md, "Done, Save, and Discard".

import { wordDelta } from './words.js';
import { stripComments, threadChanges } from './comments.js';
import { revertWhen } from './revert.js';

/** Where the host shows the editor: in a dialog of its own, as a page of its own, or inside a larger form. */
export const CLOSE_CONTEXTS = Object.freeze(['dialog', 'page', 'inline']);

/** Why the editor asked the host to close: Done (saved, or nothing to save) or Discard changes… (the opening text). */
export const CLOSE_REASONS = Object.freeze(['done', 'discard']);

/** Why Save and Discard changes… are dimmed when nothing differs from the text as it was opened. */
export const NO_CHANGES = 'No changes since you opened this';

/**
 * What a failed save says by the buttons (and is spoken, role=alert): that it failed and why (the host's own words,
 * from the status line's "Not saved: …"), that the text is kept, and that it can be tried again.
 * @param {string} status  The status line's words for the failure.
 */
export function failedSaveWords(status) {
  const why = String(status || '').replace(/^Not saved:\s*/i, '').trim().replace(/[.\s]+$/, '');
  return `Not saved${why ? `: ${why}` : ''}. Your text is kept here, so you can try again.`;
}

/** Done's label when the host gives none. */
export const DONE_LABEL = 'Done';

const isFn = v => typeof v === 'function';

/**
 * What the `file` option's close flow turns on. `file.close(event)` is the host's: called with `{ reason, text,
 * savedSinceOpen }` and awaited; a rejection keeps the editor open and says why. Without it, `on` is false and
 * nothing else here matters: only Save shows, as before.
 *
 * - `context`: `'dialog'`, `'page'` (the default), or `'inline'`; anything else is `'page'`, with a problem said.
 * - `doneLabel`: Done's words in the head and in File ("Back", "Save & close"); trimmed, at most 40 characters;
 *   default "Done".
 * - `discard`: Discard changes… in the head and in File; on with `close` unless `false`.
 *
 * @param {object} o  mountEditor's options.
 * @returns {{ on: boolean, close: Function|null, context: string, doneLabel: string, discard: boolean, problems: string[] }}
 */
export function resolveClose(o = {}) {
  const f = o.file && typeof o.file === 'object' ? o.file : {};
  const problems = [];
  const close = isFn(f.close) ? f.close : null;
  if (f.close !== undefined && f.close !== null && f.close !== false && !close) problems.push('file.close must be a function ({ reason, text }) => …; it was left out.');
  let context = 'page';
  if (f.context !== undefined) {
    if (CLOSE_CONTEXTS.includes(f.context)) context = f.context;
    else problems.push(`file.context must be 'dialog', 'page', or 'inline' (it was ${JSON.stringify(f.context)}); 'page' is used.`);
  }
  let doneLabel = DONE_LABEL;
  if (f.doneLabel !== undefined) {
    const t = typeof f.doneLabel === 'string' ? f.doneLabel.replace(/\s+/g, ' ').trim() : '';
    if (t && t.length <= 40) doneLabel = t;
    else problems.push('file.doneLabel must be a short string (1 to 40 characters); "Done" is used.');
  }
  return { on: !!close, close, context, doneLabel, discard: !!close && f.discard !== false, problems };
}

/**
 * What Escape does in the editor (with nothing of the editor's own open to close first: a menu, a dialog, Plain):
 * `'ignore'` (left to the page) except in a dialog with `close`, where it is `'close'` with nothing unsaved and
 * `'ask'` with unsaved changes. It never closes over unsaved changes without asking.
 * @param {{ on: boolean, context: string, dirty: boolean }} p
 * @returns {'ignore'|'close'|'ask'}
 */
export function escapeAction({ on = false, context = 'page', dirty = false } = {}) {
  if (!on || context !== 'dialog') return 'ignore';
  return dirty ? 'ask' : 'close';
}

/**
 * Whether a key press is Done's: ⌘Enter on a Mac, Ctrl+Enter elsewhere, without Shift or Alt (and without the other
 * platform's modifier).
 */
export function isDoneKey(e, mac = false) {
  if (!e || e.key !== 'Enter' || e.shiftKey || e.altKey || e.isComposing) return false;
  return mac ? !!e.metaKey && !e.ctrlKey : !!e.ctrlKey && !e.metaKey;
}

const plural = (n, one, many = one + 's') => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
const list = parts => (parts.length < 3 ? parts.join(' and ') : parts.slice(0, -1).join(', ') + ', and ' + parts[parts.length - 1]);

/**
 * What Discard changes… would lose: the words added and removed since the editor opened (comments aside), and the
 * comment threads begun or changed. `line`: "Your changes since 3:12 PM: 214 words added, 12 removed, and 3 new
 * comments." (another day: "since Dec 24, 6:46 PM"); `changed`: whether there is anything to lose at all.
 * @param {{ opening: string, current: string, openedAt?: string, now?: number, locale?: string }} p
 * @returns {{ changed: boolean, added: number, removed: number, newComments: number, commentChanges: number, line: string }}
 */
export function discardSummary({ opening = '', current = '', openedAt, now = Date.now(), locale } = {}) {
  const changed = opening !== current;
  const d = wordDelta(stripComments(opening), stripComments(current));
  const threads = changed ? threadChanges(opening, current).filter(c => c.kind !== 'unreadable') : [];
  const newComments = threads.filter(c => c.kind === 'new').length;
  const commentChanges = threads.length - newComments;
  const parts = [];
  if (d.added) parts.push(plural(d.added, 'word') + ' added');
  if (d.removed) parts.push(d.added ? `${d.removed.toLocaleString('en-US')} removed` : plural(d.removed, 'word') + ' removed');
  if (newComments) parts.push(plural(newComments, 'new comment'));
  if (commentChanges) parts.push(plural(commentChanges, 'other comment change'));
  if (changed && !parts.length) parts.push(d.spacing ? 'changes in spacing' : 'changes to markup and settings');
  const since = openedAt && !isNaN(new Date(openedAt)) ? ` since ${revertWhen(openedAt, { now, locale })}` : ' since you opened it';
  const line = changed ? `Your changes${since}: ${list(parts)}.` : 'No changes since you opened it.';
  return { changed, added: d.added, removed: d.removed, newComments, commentChanges, line };
}

/**
 * Discard's confirm: the question, what will be lost, and whether it can be got back. With versions, "They are kept
 * as a version (“before discard”) you can go back to."; without, "This can’t be undone after the editor closes."
 * @returns {{ question: string, note: string, recover: string }}
 */
export function discardQuestion(summary, { versions = false } = {}) {
  return {
    question: 'Discard your changes?',
    note: summary.line,
    recover: versions ? 'They are kept as a version (“before discard”) you can go back to in Versions.' : 'This can’t be undone once the editor closes.'
  };
}

/**
 * Discard's steps, in order: keep the current text as a version (`reason: 'before-discard'`, so it is recoverable;
 * never pruned), put back the opening text (the whole text replaced, one Undo step), and mark it
 * (`reason: 'discard'`). Without versions, only the middle step.
 * @param {{ current: string, opening: string, versions?: boolean }} p
 */
export function planDiscard({ current, opening, versions = true }) {
  return [
    versions && { add: { text: current, kind: 'auto', reason: 'before-discard' } },
    { replace: { start: 0, end: current.length, text: opening } },
    versions && { add: { text: opening, kind: 'auto', reason: 'discard' } }
  ].filter(Boolean);
}

/**
 * The confirm shown when Escape or the head's Close is pressed in a dialog with unsaved changes: the question, what
 * would be lost, and the choices, Keep editing first (it has the focus), then Discard changes (when offered), then
 * Done's own label (save, then close).
 */
export function unsavedQuestion(summary, { doneLabel = DONE_LABEL, discard = true } = {}) {
  return {
    question: 'Close the editor? Your changes aren’t saved.',
    note: summary.line,
    choices: ['keep', ...(discard ? ['discard'] : []), 'done'],
    labels: { keep: 'Keep editing', discard: 'Discard changes', done: doneLabel }
  };
}
