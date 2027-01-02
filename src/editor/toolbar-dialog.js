// draft.inator: View → Customize toolbar…, a dialog for the rows' order, which buttons each row shows, in what order,
// and where its dividers go. Each row is a disclosure (the first row open, the rest closed), its summary saying how
// many buttons it shows ("11 shown, 3 hidden"). Beside it, a grip and Move up and Move down move the whole row: drag
// the grip (or the row's header), or, on the grip, the same keys as for a button. Inside, a list: a grip and a checkbox for each command the row can hold (menu-only
// ones too, such as Heading 1 or Code block), and a line for each divider. Drag a grip to move a line (pointer
// events, so a finger works too, with a drop line where it will land); drag a divider out of the list, or press its ×,
// to remove it; Add divider puts a new one after the shown buttons. From the keyboard, the usual sortable-list
// pattern: on a grip, Space picks the line up, the arrow keys (Home, End) move it, Space drops it, Escape puts it back,
// each step announced. Restore defaults is per row. Saving a layout the same as the default forgets it, so a later
// change to the defaults reaches this writer too. The menus never change: everything stays reachable there.
// Built like the other dialogs (a <dialog> in the editor with an <h2> title), so the editor's movable-dialog hook picks
// it up. Plain browser JavaScript, elements made with the editor's el(), no inline handlers. The list logic
// (reorderKey, moveItem, dropIndex) is pure and Node-tested (test/toolbar-dialog.test.js).
import { makeDisclosure } from './disclosure.js';
import { TOOLBAR_DIVIDER, tidyDividers } from './commands.js';

/** `list` with the item at `from` moved to `to` (a new list; `to` is its place afterwards). */
export function moveItem(list, from, to) {
  const out = list.slice();
  if (from < 0 || from >= out.length) return out;
  const [x] = out.splice(from, 1);
  out.splice(Math.max(0, Math.min(to, out.length)), 0, x);
  return out;
}

/** Where a dragged line lands: how many of the other lines' middles (`mids`, top to bottom) are above `y`. */
export function dropIndex(mids, y) {
  let i = 0;
  while (i < mids.length && mids[i] < y) i++;
  return i;
}

/**
 * The keyboard's sortable list, one key at a time. `state`: `{ order: [keys], lifted: null | { key, origin } }`, the
 * line with focus `key`. Space or Enter picks it up, or drops it; while it's up, ArrowUp, ArrowDown, Home, and End move
 * it, and Escape puts it back where it was. `name(key)` words a line for the announcement. Returns the next state,
 * `handled` (the key was used: the caller stops it, so Escape doesn't close the dialog), and `message` (to announce),
 * or the state unchanged and `handled: false`.
 */
export function reorderKey(state, key, focus, name = k => k) {
  const { order, lifted } = state;
  const n = order.length, at = order.indexOf(focus), pos = i => `${i + 1} of ${n}`;
  const same = { order, lifted, handled: false, message: '' };
  if (at < 0) return same;
  if (key === ' ' || key === 'Enter') {
    if (!lifted) return { order, lifted: { key: focus, origin: at }, handled: true,
      message: `${name(focus)} picked up, at ${pos(at)}. Arrow keys to move it, Space to drop it, Escape to put it back.` };
    return { order, lifted: null, handled: true, message: `${name(focus)} dropped at ${pos(at)}.` };
  }
  if (!lifted || lifted.key !== focus) return same;
  if (key === 'Escape') {
    return { order: moveItem(order, at, lifted.origin), lifted: null, handled: true, message: `${name(focus)} put back at ${pos(lifted.origin)}.` };
  }
  const to = { ArrowUp: at - 1, ArrowDown: at + 1, Home: 0, End: n - 1 }[key];
  if (to === undefined) return same;
  const clamped = Math.max(0, Math.min(n - 1, to));
  if (clamped === at) return { order, lifted, handled: true, message: `${name(focus)} is ${at ? 'last' : 'first'}, at ${pos(at)}.` };
  return { order: moveItem(order, at, clamped), lifted, handled: true, message: `${name(focus)} moved to ${pos(clamped)}.` };
}

/**
 * The rows' order to keep with a layout: `order` where it differs from the default (`defaults`, the rows shown, in
 * their default order), else null (the default: a later change to it reaches this writer).
 */
export function orderToKeep(order, defaults) {
  return order.join(' ') === defaults.join(' ') ? null : order.slice();
}

/** A row's summary: "11 shown, 3 hidden". */
export function rowSummary(items) {
  const cmds = items.filter(it => it.id !== TOOLBAR_DIVIDER);
  const on = cmds.filter(it => it.on).length;
  return `${on} shown, ${cmds.length - on} hidden`;
}

let ids = 0;
const GRIP = '⠿';

/**
 * Open the dialog.
 * @param {object} editor  The editor's bridge: { el, root, rows: [{ id, label, choices: [{ id, label, face }] }],
 *   current: { [row]: [ids and '|'] }, defaults: { [row]: [ids and '|'] }, defaultOrder: [rows], save(layout | null),
 *   announce, focus }. `rows` is in the order drawn now; `defaultOrder` the rows' default order (the menubar's).
 *   `face(id)` gives a small copy of the button's look (its icon or letters), or null.
 */
export function openToolbarDialog(editor) {
  const { el } = editor, n = ++ids, opener = document.activeElement;
  const id = s => `di-tbc-${n}-${s}`;
  let keys = 0;
  // The working state: per row, its lines in order: a command, shown or not, or a divider. Each line has a key.
  const state = {}, lifted = {};
  const choiceOf = (row, x) => editor.rows.find(r => r.id === row).choices.find(c => c.id === x);
  const fill = (row, from) => {
    const r = editor.rows.find(x => x.id === row);
    const list = tidyDividers((from[row] || []).filter(x => x === TOOLBAR_DIVIDER || r.choices.some(c => c.id === x)));
    const rest = r.choices.map(c => c.id).filter(x => !list.includes(x));
    state[row] = [...list.map(x => ({ key: `k${++keys}`, id: x, on: true })), ...rest.map(x => ({ key: `k${++keys}`, id: x, on: false }))];
    lifted[row] = null;
  };
  for (const row of editor.rows) fill(row.id, editor.current);
  const nameOf = (row, key) => {
    const it = state[row].find(x => x.key === key);
    return !it ? '' : it.id === TOOLBAR_DIVIDER ? 'Divider' : choiceOf(row, it.id).label;
  };
  const lists = {}, panels = {};
  const keysHelp = el('p', { class: 'di-sr', id: id('keys'), text: 'Press Space to pick it up, the arrow keys to move it, Space to drop it, or Escape to put it back.' });
  // The rows' order, and the row picked up from the keyboard (as for a button: reorderKey).
  let rowOrder = editor.rows.map(r => r.id), rowLifted = null;
  const rowLabel = row => editor.rows.find(r => r.id === row).label;
  const wraps = {}, rowGrips = {}, rowUps = {}, rowDowns = {};

  function line(row, it) {
    const divider = it.id === TOOLBAR_DIVIDER;
    const name = divider ? 'divider' : choiceOf(row, it.id).label;
    const grip = el('button', { type: 'button', class: 'di-tbc-grip', 'aria-label': `Move ${name}`, title: 'Drag to move', 'aria-describedby': keysHelp.id, text: GRIP });
    grip.addEventListener('keydown', e => onKey(row, it.key, e));
    grip.addEventListener('blur', () => { if (!syncing && lifted[row]?.key === it.key) drop(row, it.key); });
    grip.addEventListener('pointerdown', e => startDrag(row, it.key, grip, e));
    let body;
    if (divider) {
      const remove = el('button', { type: 'button', class: 'di-tbc-remove', 'aria-label': 'Remove divider', title: 'Remove divider', text: '×' });
      remove.addEventListener('click', () => removeDivider(row, it.key));
      body = [el('span', { class: 'di-tbc-divname' }, [el('span', { class: 'di-tbc-rule', 'aria-hidden': 'true' }), el('span', { text: 'divider' })]), remove];
    } else {
      const box = el('input', { type: 'checkbox', id: id(`${row}-${it.id}`) });
      box.checked = it.on;
      box.addEventListener('change', () => {
        it.on = box.checked;
        li.classList.toggle('di-tbc-off', !it.on);
        summarize(row);
        editor.announce(`${name} ${it.on ? 'shown' : 'hidden'}.`);
      });
      const face = choiceOf(row, it.id).face?.(it.id);
      body = [el('label', { for: box.id, class: 'di-tbc-name' },
        [box, face && el('span', { class: 'di-tbc-face', 'aria-hidden': 'true' }, [face]), el('span', { text: name })].filter(Boolean))];
    }
    const li = el('li', { class: 'di-tbc-item' + (divider ? ' di-tbc-divider' : '') + (!divider && !it.on ? ' di-tbc-off' : '')
      + (lifted[row]?.key === it.key ? ' di-tbc-lifted' : ''), 'data-key': it.key, 'data-cmd': divider ? null : it.id }, [grip, ...body]);
    return li;
  }
  const liOf = (row, key) => lists[row].querySelector(`li[data-key="${key}"]`);
  const gripOf = (row, key) => liOf(row, key)?.querySelector('.di-tbc-grip');
  function drawRow(row) {
    lists[row].replaceChildren(...state[row].map(it => line(row, it)));
    summarize(row);
  }
  function summarize(row) { panels[row].setSummary(rowSummary(state[row])); }
  // Put the lines in the state's order without moving the one with focus (moving it would lose focus): the lines
  // before it go in front of it, the ones after it to the end.
  let syncing = false;
  function syncOrder(row, focusKey) {
    syncing = true;
    const list = lists[row], at = state[row].findIndex(it => it.key === focusKey), anchor = liOf(row, focusKey);
    state[row].forEach((it, i) => { if (i < at) list.insertBefore(liOf(row, it.key), anchor); else if (i > at) list.append(liOf(row, it.key)); });
    syncing = false;
  }

  // The keyboard: a grip's Space picks its line up, and so on (reorderKey).
  function onKey(row, key, e) {
    const before = state[row].map(it => it.key);
    const next = reorderKey({ order: before, lifted: lifted[row] }, e.key, key, k => nameOf(row, k));
    if (!next.handled) return;
    e.preventDefault(); e.stopPropagation();
    const byKey = new Map(state[row].map(it => [it.key, it]));
    state[row] = next.order.map(k => byKey.get(k));
    lifted[row] = next.lifted;
    syncOrder(row, key);
    liOf(row, key).classList.toggle('di-tbc-lifted', !!next.lifted);
    editor.announce(next.message);
  }
  function drop(row, key) {
    lifted[row] = null;
    liOf(row, key)?.classList.remove('di-tbc-lifted');
    editor.announce(`${nameOf(row, key)} dropped at ${state[row].findIndex(it => it.key === key) + 1} of ${state[row].length}.`);
  }

  // The pointer (a mouse, a pen, or a finger): press a grip and drag. A drop line shows where the line will land;
  // a divider dragged out of the list is removed when let go. The list scrolls when the pointer nears its edge.
  let drag = null;
  function startDrag(row, key, grip, e) {
    if (e.button !== 0 || lifted[row]) return;
    e.preventDefault();
    grip.focus({ preventScroll: true });
    grip.setPointerCapture?.(e.pointerId);
    drag = { row, key, grip, x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY, active: false, to: null, out: false };
    const move = ev => { if (ev.pointerId === e.pointerId) onMove(ev); };
    const up = ev => { if (ev.pointerId === e.pointerId) endDrag(true); };
    const cancel = ev => { if (ev.pointerId === e.pointerId) endDrag(false); };
    grip.addEventListener('pointermove', move);
    grip.addEventListener('pointerup', up);
    grip.addEventListener('pointercancel', cancel);
    drag.off = () => { grip.removeEventListener('pointermove', move); grip.removeEventListener('pointerup', up); grip.removeEventListener('pointercancel', cancel); };
  }
  function onMove(e) {
    drag.x = e.clientX; drag.y = e.clientY;
    if (!drag.active) {
      if (Math.hypot(drag.x - drag.startX, drag.y - drag.startY) < 4) return;
      drag.active = true;
      liOf(drag.row, drag.key).classList.add('di-tbc-dragging');
      lists[drag.row].classList.add('di-tbc-sorting');
      drag.line = el('li', { class: 'di-tbc-dropline', 'aria-hidden': 'true' });
      lists[drag.row].append(drag.line);
      const tick = () => { if (!drag?.active) return; autoScroll(); place(); drag.frame = requestAnimationFrame(tick); };
      drag.frame = requestAnimationFrame(tick);
    }
    place();
  }
  function autoScroll() {
    const r = scroller.getBoundingClientRect(), edge = 36;
    if (drag.y < r.top + edge) scroller.scrollTop -= Math.ceil((r.top + edge - drag.y) / 4);
    else if (drag.y > r.bottom - edge) scroller.scrollTop += Math.ceil((drag.y - r.bottom + edge) / 4);
  }
  function place() {
    const { row, key } = drag, list = lists[row], lr = list.getBoundingClientRect();
    const divider = state[row].find(it => it.key === key).id === TOOLBAR_DIVIDER, m = 28;
    drag.out = divider && (drag.x < lr.left - m || drag.x > lr.right + m || drag.y < lr.top - m || drag.y > lr.bottom + m);
    liOf(row, key).classList.toggle('di-tbc-leaving', drag.out);
    const others = state[row].filter(it => it.key !== key).map(it => liOf(row, it.key));
    const rects = others.map(li => li.getBoundingClientRect());
    drag.to = dropIndex(rects.map(r => r.top + r.height / 2), drag.y);
    const gap = 1;
    const top = drag.to < rects.length ? rects[drag.to].top - lr.top - gap : rects.length ? rects[rects.length - 1].bottom - lr.top + gap : 0;
    drag.line.style.top = `${Math.round(top)}px`;   // a CSSOM style, not an inline style attribute (CSP allows it)
    drag.line.hidden = drag.out;
  }
  function endDrag(commit) {
    const d = drag;
    drag = null;
    d.off();
    if (!d.active) return;
    cancelAnimationFrame(d.frame);
    d.line?.remove();
    lists[d.row].classList.remove('di-tbc-sorting');
    liOf(d.row, d.key)?.classList.remove('di-tbc-dragging', 'di-tbc-leaving');
    if (!commit) return;
    if (d.out) { removeDivider(d.row, d.key); return; }
    const from = state[d.row].findIndex(it => it.key === d.key);
    if (d.to === null || d.to === from) return;
    state[d.row] = moveItem(state[d.row], from, d.to);
    drawRow(d.row);
    gripOf(d.row, d.key)?.focus({ preventScroll: true });
    editor.announce(`${nameOf(d.row, d.key)} moved to ${d.to + 1} of ${state[d.row].length}.`);
  }

  // Dividers: added after the shown buttons, removed by their × or by dragging them out.
  function addDivider(row) {
    const items = state[row];
    let at = items.length;
    while (at > 0 && items[at - 1].id !== TOOLBAR_DIVIDER && !items[at - 1].on) at--;
    const it = { key: `k${++keys}`, id: TOOLBAR_DIVIDER, on: true };
    items.splice(at, 0, it);
    drawRow(row);
    gripOf(row, it.key)?.focus();
    editor.announce(`Divider added at ${at + 1} of ${items.length}. Drag it, or press Space to pick it up, to move it.`);
  }
  function removeDivider(row, key) {
    const items = state[row], at = items.findIndex(it => it.key === key);
    if (at < 0) return;
    items.splice(at, 1);
    drawRow(row);
    const next = items[at] || items[at - 1];
    (next ? gripOf(row, next.key) : panels[row].querySelector('.di-tbc-add'))?.focus();
    editor.announce('Divider removed.');
  }

  const sections = editor.rows.map((row, k) => {
    lists[row.id] = el('ol', { class: 'di-tbc-list', 'aria-label': `${row.label}: buttons and dividers, in order` });
    const add = el('button', { type: 'button', class: 'di-quiet di-tbc-add', text: '+ Add divider' });
    const restore = el('button', { type: 'button', class: 'di-quiet di-tbc-restore', text: 'Restore defaults', 'aria-label': `Restore the ${row.label}'s defaults` });
    add.addEventListener('click', () => addDivider(row.id));
    restore.addEventListener('click', () => { fill(row.id, editor.defaults); drawRow(row.id); editor.announce(`${row.label}: defaults restored here. Save to keep them.`); });
    panels[row.id] = makeDisclosure(el, { key: `toolbar-${row.id}`, label: row.label, open: k === 0,
      kids: [lists[row.id], el('div', { class: 'di-tbc-tools' }, [add, el('span', { class: 'di-spacer' }), restore])] });
    panels[row.id].classList.add('di-tbc-row');
    panels[row.id].dataset.row = row.id;
    // The whole row: a grip (drag it, or Space and the arrow keys), and Move up and Move down.
    const grip = rowGrips[row.id] = el('button', { type: 'button', class: 'di-tbc-grip di-tbc-rowgrip', 'aria-label': `Move the ${row.label}`,
      title: 'Drag to move the row', 'aria-describedby': keysHelp.id, text: GRIP });
    const up = rowUps[row.id] = el('button', { type: 'button', class: 'di-tbc-rowmove', 'aria-label': `Move the ${row.label} up`, title: 'Move up', text: '↑' });
    const down = rowDowns[row.id] = el('button', { type: 'button', class: 'di-tbc-rowmove', 'aria-label': `Move the ${row.label} down`, title: 'Move down', text: '↓' });
    grip.addEventListener('keydown', e => onRowKey(row.id, e));
    grip.addEventListener('blur', () => { if (!syncing && rowLifted?.key === row.id) { rowLifted = null; wraps[row.id].classList.remove('di-tbc-lifted'); } });
    grip.addEventListener('pointerdown', e => startRowDrag(row.id, e, true));
    panels[row.id].querySelector('summary').addEventListener('pointerdown', e => startRowDrag(row.id, e, false));
    up.addEventListener('click', () => moveRowBy(row.id, -1, up));
    down.addEventListener('click', () => moveRowBy(row.id, 1, down));
    wraps[row.id] = el('div', { class: 'di-tbc-rowwrap', 'data-row': row.id }, [grip, panels[row.id], el('div', { class: 'di-tbc-rowmoves' }, [up, down])]);
    return wraps[row.id];
  });

  // Moving whole rows. The wraps are put in rowOrder's order without moving the one with focus (as syncOrder does).
  function syncRows(focusRow) {
    syncing = true;
    const at = rowOrder.indexOf(focusRow), anchor = wraps[focusRow];
    rowOrder.forEach((row, i) => { if (i < at) scroller.insertBefore(wraps[row], anchor); else if (i > at) scroller.append(wraps[row]); });
    syncing = false;
    rowButtons();
  }
  function rowButtons() {
    rowOrder.forEach((row, i) => { rowUps[row].disabled = i === 0; rowDowns[row].disabled = i === rowOrder.length - 1; });
  }
  const rowMoved = row => editor.announce(`${rowLabel(row)} moved to ${rowOrder.indexOf(row) + 1} of ${rowOrder.length}.`);
  function moveRowBy(row, by, button) {
    const at = rowOrder.indexOf(row), to = at + by;
    if (to < 0 || to >= rowOrder.length) return;
    rowOrder = moveItem(rowOrder, at, to);
    syncRows(row);
    // The button pressed keeps the focus, unless the row is now at that end: then its other button has it.
    (button.disabled ? (by < 0 ? rowDowns[row] : rowUps[row]) : button).focus({ preventScroll: true });
    wraps[row].scrollIntoView?.({ block: 'nearest' });
    rowMoved(row);
  }
  function onRowKey(row, e) {
    const next = reorderKey({ order: rowOrder, lifted: rowLifted }, e.key, row, rowLabel);
    if (!next.handled) return;
    e.preventDefault(); e.stopPropagation();
    rowOrder = next.order; rowLifted = next.lifted;
    syncRows(row);
    wraps[row].classList.toggle('di-tbc-lifted', !!next.lifted);
    editor.announce(next.message);
  }
  // The pointer: press a row's grip, or its header, and drag. From the header a press that doesn't move still opens
  // or closes the row; one that drags doesn't.
  let rowDrag = null;
  function startRowDrag(row, e, fromGrip) {
    if (e.button !== 0 || rowLifted || drag || rowDrag) return;
    if (fromGrip) { e.preventDefault(); rowGrips[row].focus({ preventScroll: true }); }
    const target = e.currentTarget;
    target.setPointerCapture?.(e.pointerId);
    rowDrag = { row, target, y: e.clientY, startX: e.clientX, startY: e.clientY, active: false, to: null };
    const move = ev => { if (ev.pointerId === e.pointerId) onRowMove(ev); };
    const up = ev => { if (ev.pointerId === e.pointerId) endRowDrag(true); };
    const cancel = ev => { if (ev.pointerId === e.pointerId) endRowDrag(false); };
    target.addEventListener('pointermove', move);
    target.addEventListener('pointerup', up);
    target.addEventListener('pointercancel', cancel);
    rowDrag.off = () => { target.removeEventListener('pointermove', move); target.removeEventListener('pointerup', up); target.removeEventListener('pointercancel', cancel); };
  }
  function onRowMove(e) {
    const d = rowDrag;
    d.y = e.clientY;
    if (!d.active) {
      if (Math.hypot(e.clientX - d.startX, e.clientY - d.startY) < 4) return;
      d.active = true;
      wraps[d.row].classList.add('di-tbc-dragging');
      scroller.classList.add('di-tbc-sorting');
      d.line = el('div', { class: 'di-tbc-dropline', 'aria-hidden': 'true' });
      scroller.append(d.line);
    }
    const others = rowOrder.filter(r => r !== d.row).map(r => wraps[r]), sr = scroller.getBoundingClientRect();
    const rects = others.map(w => w.getBoundingClientRect());
    d.to = dropIndex(rects.map(r => r.top + r.height / 2), d.y);
    const top = d.to < rects.length ? rects[d.to].top - sr.top - 4 : rects.length ? rects[rects.length - 1].bottom - sr.top + 4 : 0;
    d.line.style.top = `${Math.round(top + scroller.scrollTop)}px`;   // a CSSOM style (CSP allows it)
  }
  function endRowDrag(commit) {
    const d = rowDrag;
    rowDrag = null;
    d.off();
    if (!d.active) return;
    // A drag from the header isn't also a click that opens or closes the row.
    if (!d.target.classList.contains('di-tbc-rowgrip')) d.target.addEventListener('click', ev => ev.preventDefault(), { once: true, capture: true });
    d.line?.remove();
    scroller.classList.remove('di-tbc-sorting');
    wraps[d.row].classList.remove('di-tbc-dragging');
    const from = rowOrder.indexOf(d.row);
    if (!commit || d.to === null || d.to === from) return;
    rowOrder = moveItem(rowOrder, from, d.to);
    scroller.append(...rowOrder.map(r => wraps[r]));
    rowButtons();
    rowGrips[d.row].focus({ preventScroll: true });
    rowMoved(d.row);
  }
  const titleId = id('heading');
  const hint = el('p', { class: 'hint', id: id('hint'), text: 'Tick the buttons to show, and drag them by their grip (⠿) to put them in order. Move a whole row by its grip, or with ↑ and ↓. A row wraps at its dividers when narrow. The buttons for the preview (Pages, its comments, and a Zoom of its own) show over the preview. The menus keep every command, whatever is shown here.' });
  const cancel = el('button', { type: 'button', class: 'di-quiet', text: 'Cancel' });
  const save = el('button', { type: 'submit', class: 'di-primary', text: 'Save' });
  const scroller = el('div', { class: 'di-tbc-rows' }, sections);
  const form = el('form', { method: 'dialog', novalidate: true }, [el('h2', { id: titleId, text: 'Customize the toolbar' }), hint, keysHelp,
    scroller, el('div', { class: 'di-actions' }, [el('span', { class: 'di-spacer' }), cancel, save])]);
  const dialog = el('dialog', { class: 'di-dialog di-toolbar-dialog', 'aria-labelledby': titleId, 'aria-describedby': hint.id }, [form]);
  editor.root.append(dialog);
  const close = () => { if (drag) endDrag(false); if (rowDrag) endRowDrag(false); dialog.close(); dialog.remove(); if (opener?.isConnected) opener.focus(); else editor.focus(); };
  cancel.addEventListener('click', close);
  dialog.addEventListener('cancel', e => { e.preventDefault(); close(); });
  form.addEventListener('submit', e => {
    e.preventDefault();
    const layout = Object.fromEntries(editor.rows.map(row => [row.id, tidyDividers(state[row.id].filter(it => it.on).map(it => it.id))]));
    // The rows' order, kept only where it isn't the default (so a later change to the default reaches this writer).
    const order = orderToKeep(rowOrder, editor.defaultOrder || editor.rows.map(r => r.id));
    if (order) layout.order = order;
    const same = !order && editor.rows.every(row => layout[row.id].join(' ') === tidyDividers(editor.defaults[row.id] || []).join(' '));
    dialog.close(); dialog.remove();
    editor.save(same ? null : layout);
    editor.announce(same ? 'Toolbar: the default buttons.' : 'Toolbar saved.');
    if (opener?.isConnected) opener.focus(); else editor.focus();
  });
  for (const row of editor.rows) drawRow(row.id);
  rowButtons();
  dialog.showModal();
  lists[editor.rows[0].id].querySelector('.di-tbc-grip')?.focus();
}
