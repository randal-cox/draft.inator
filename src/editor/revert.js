// draft.inator: Revert, the parts that don't need a page: which version File → Revert to last save and Revert to a
// named version ▸ go back to, whether Revert can do anything, the steps it takes, and the words of its confirm.
// Kept apart from editor.js so Node can test them (test/revert.test.js). Plain browser JavaScript; also runs in Node.
//
// Randal (26 Dec 2026): "We have a big Save. There should be Revert, as a button and in the File menu. I think this
// means revert to the last 'named' save." See docs/versions-and-save.md, "Revert".

import { whenLabel } from './versions.js';

/** How many named versions File → Revert to a named version ▸ lists before "More…" (which opens Versions…). */
export const REVERT_NAMED_LIMIT = 5;

const timeOf = iso => { const t = Date.parse(iso); return Number.isFinite(t) ? t : -Infinity; };

/**
 * What Revert can go back to, from versions (any order; the store's list is newest first): `last`, the newest *saved*
 * version (made by Save, Save a named version…, or a host's saveVersion(); a named one counts), or null; `named`, the
 * newest named versions of any kind, at most `limit`; `more`, whether there are more named versions than that.
 * Versions in Recently deleted (`deletedAt`) never count.
 * @param {object[]} infos  VersionInfo.
 * @returns {{ last: object|null, named: object[], more: boolean }}
 */
export function revertTargets(infos, { limit = REVERT_NAMED_LIMIT } = {}) {
  const live = (Array.isArray(infos) ? infos : []).filter(v => v && v.id != null && !v.deletedAt)
    .map((v, i) => [v, i]).sort((a, b) => timeOf(b[0].at) - timeOf(a[0].at) || a[1] - b[1]).map(([v]) => v);
  const last = live.find(v => v.kind === 'saved') || null;
  const named = live.filter(v => typeof v.name === 'string' && v.name.trim());
  return { last, named: named.slice(0, Math.max(0, limit)), more: named.length > limit };
}

/**
 * Whether Revert to `target` can do anything now: not without a target, not while its text is still being read
 * (`targetText` null or undefined), and not when the text already matches it. `why` says which, for a tooltip.
 * @returns {{ enabled: boolean, why: 'none'|'reading'|'same'|null }}
 */
export function revertState({ target = null, targetText = null, current = '' } = {}) {
  if (!target) return { enabled: false, why: 'none' };
  if (typeof targetText !== 'string') return { enabled: false, why: 'reading' };
  if (targetText === current) return { enabled: false, why: 'same' };
  return { enabled: true, why: null };
}

/**
 * Revert's steps, in order: keep the current text as a version (`reason: 'before-revert'`, always asked for, so the
 * writer's changes are a version they can go back to; a store that already has this text as its newest keeps that one
 * instead of a copy), replace the whole text with the target's, and add a restored version (`reason: 'revert'`,
 * `restoredFrom` the target), as Restore does (planRestore, versions.js).
 * @param {{ current: string, target: { id: string, text: string } }} p
 */
export function planRevert({ current, target }) {
  return [
    { add: { text: current, kind: 'auto', reason: 'before-revert' } },
    { replace: { start: 0, end: current.length, text: target.text } },
    { add: { text: target.text, kind: 'restored', reason: 'revert', restoredFrom: target.id } }
  ];
}

/**
 * When a version was made, as the Versions list says it (whenLabel, versions.js), in the reader's locale: "6:46 PM"
 * today, "Yesterday, 6:46 PM", "Dec 24, 6:46 PM" another day this year, else with the year. For the named versions
 * in File → Revert to a named version ▸.
 */
export function revertWhen(iso, { now = Date.now(), locale } = {}) {
  if (isNaN(new Date(iso))) return 'an unknown time';
  return whenLabel(iso, { now, locale }).replace(/^Today, /, '');
}

/** The same, in a sentence: "at 6:46 PM" today, "yesterday at 6:46 PM", or "on Dec 24, 6:46 PM". */
export function revertAt(iso, { now = Date.now(), locale } = {}) {
  if (isNaN(new Date(iso))) return 'at an unknown time';
  const w = whenLabel(iso, { now, locale });
  if (w.startsWith('Today, ')) return 'at ' + w.slice(7);
  if (w.startsWith('Yesterday, ')) return 'yesterday at ' + w.slice(11);
  return 'on ' + w;
}

/**
 * The confirm's question and its note: "Revert to the version saved at 2:32 PM?" (or "Revert to “sent to the
 * editor”, saved at 2:32 PM?" for a named one; "saved on Dec 24, 6:46 PM" another day), then "Your changes since
 * then are kept as a version you can go back to."
 * @returns {{ question: string, note: string }}
 */
export function revertQuestion(target, { now = Date.now(), locale } = {}) {
  const at = revertAt(target?.at, { now, locale });
  const verb = target?.kind === 'saved' ? 'saved' : 'kept';
  const question = target?.name ? `Revert to “${target.name}”, ${verb} ${at}?` : `Revert to the version ${verb} ${at}?`;
  return { question, note: 'Your changes since then are kept as a version you can go back to.' };
}
