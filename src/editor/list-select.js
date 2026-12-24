// draft.inator: choosing rows in a list with checkboxes, the "inator" way (Randal, 24 Dec 2026; the Versions panel):
// a header checkbox that cycles all → none → the selection you had, ranges with Shift, and the footer's
// "1–N of M · K selected". Pure (Sets of ids in, Sets out); tested in Node (test/versions-extras.test.js). Plain
// browser JavaScript; also runs in Node.

const same = (a, b) => a.size === b.size && [...a].every(x => b.has(x));

/** The header checkbox: 'all' (checked), 'some' (indeterminate), or 'none', for the rows shown. */
export function headerState(selected, visible) {
  const ids = [...visible];
  const n = ids.filter(id => selected.has(id)).length;
  return !ids.length || !n ? 'none' : n === ids.length ? 'all' : 'some';
}

/**
 * A click on the header checkbox. The first selects every row shown (keeping any selected rows that are hidden by a
 * filter); the second selects none of them; the third goes back to the selection from before the first click. When
 * that selection was none or all of the rows shown, the cycle is just all and none. Any other change to the selection
 * starts the cycle again: pass `memo` back only if nothing else changed the selection since.
 * @param {{ selected: Set, visible: Iterable, memo?: { before: Set, step: 1 | 2, after: Set } | null }} p
 * @returns {{ selected: Set, memo: object | null, state: 'all' | 'some' | 'none' }}
 */
export function cycleSelectAll({ selected, visible, memo = null }) {
  const shown = [...visible];
  let m = memo && same(memo.after, selected) ? memo : null;
  let next;
  if (!m) {
    const state = headerState(selected, shown);
    if (state === 'all') {   // nothing to add: this click clears the rows shown (and a third click won't bring them back)
      next = new Set([...selected].filter(id => !shown.includes(id)));
      return { selected: next, memo: null, state: headerState(next, shown) };
    }
    next = new Set([...selected, ...shown]);
    m = state === 'none' ? null : { before: new Set(selected), step: 1 };
    return { selected: next, memo: m && { ...m, after: next }, state: 'all' };
  }
  if (m.step === 1) {
    next = new Set([...selected].filter(id => !shown.includes(id)));
    return { selected: next, memo: { ...m, step: 2, after: next }, state: headerState(next, shown) };
  }
  next = new Set(m.before);
  return { selected: next, memo: null, state: headerState(next, shown) };
}

/**
 * Shift-click or Shift+arrow: every row from `anchor` to `to` (in the order shown) takes the state `to` gets (on,
 * unless `on` says otherwise); rows outside the range are left as they were.
 * @param {Array} order  The ids in the order shown.
 * @returns {Set}
 */
export function rangeSelect(order, anchor, to, selected, { on = true } = {}) {
  const a = order.indexOf(anchor), b = order.indexOf(to);
  const next = new Set(selected);
  if (b < 0) return next;
  const [from, end] = a < 0 ? [b, b] : a < b ? [a, b] : [b, a];
  for (let i = from; i <= end; i++) on ? next.add(order[i]) : next.delete(order[i]);
  return next;
}

/** The list's footer: "1–12 of 40 · 3 selected" ("No versions" when there are none; "0 of 40" when a filter hides all). */
export function listFooter({ shown, total, selected = 0, noun = 'versions' }) {
  if (!total) return `No ${noun}`;
  const range = shown ? `1–${shown} of ${total}` : `0 of ${total}`;
  return `${range} · ${selected} selected`;
}
