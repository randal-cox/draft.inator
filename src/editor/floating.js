// draft.inator: windows that float over the editor and can be moved: the Find window (find-dialog.js), and every
// dialog the editor opens (Randal, 24 Dec 2026: "every dialog must be movable"). Dragged by its title bar, or moved
// from the keyboard with the arrow keys on the focused title bar (Shift for bigger steps); always kept inside the
// browser window; its place remembered for the session (sessionStorage). Every one can be resized too (Randal, 25 Dec
// 2026: "all dialogs should be resizable so users can get a little more space on a large screen"): by the grip in its
// bottom-right corner or its right and bottom edges, or from the keyboard with the arrow keys on the focused grip;
// never smaller than RESIZE's minimum or bigger than the window; its size remembered for the session beside its place;
// double-click the grip (or press Enter on it) for its usual size. Its heading and its buttons stay in view while the
// middle scrolls, at any size. watchDialogs(root) is the one place dialogs get this: any <dialog> that opens inside
// the editor (or is put there open) is made movable and resizable as it opens, so a new dialog needs nothing of its
// own. The pure parts (clampPosition, nudgePosition, dialogKey, clampSize, nudgeSize, edgeAt, readSize, writeSize) are
// tested in Node (test/edit-menu.test.js, test/dialogs.test.js). Plain browser JavaScript; no inline handlers.

/** How far one arrow key moves the window, in pixels; with Shift. */
export const NUDGE = Object.freeze({ step: 10, big: 50 });

/**
 * Keep a box inside the window: its whole self where it fits, else its top-left corner (so the title bar can always
 * be reached). Returns whole pixels.
 * @param {{ left: number, top: number, width: number, height: number }} box
 * @param {{ width: number, height: number }} view  The window's inner size.
 * @param {{ margin?: number }} [o]  The gap kept from the window's edges.
 * @returns {{ left: number, top: number }}
 */
export function clampPosition(box, view, { margin = 8 } = {}) {
  const fit = (at, size, room) => {
    const max = room - margin - size;
    const v = Number.isFinite(at) ? at : margin;
    return Math.round(max < margin ? margin : Math.min(Math.max(v, margin), max));
  };
  return { left: fit(box.left, box.width || 0, view.width), top: fit(box.top, box.height || 0, view.height) };
}

/**
 * Where an arrow key moves a box (before clamping): null for any other key.
 * @param {{ left: number, top: number }} pos
 * @param {string} key  KeyboardEvent.key.
 * @param {{ shift?: boolean }} [o]
 */
export function nudgePosition(pos, key, { shift = false } = {}) {
  const d = shift ? NUDGE.big : NUDGE.step;
  const move = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d] }[key];
  return move ? { left: pos.left + move[0], top: pos.top + move[1] } : null;
}

/**
 * Make `panel` (position: fixed) movable by `handle`. `place()` puts it at its remembered place, or else where
 * `initial()` says, kept inside the window.
 * @param {HTMLElement} panel
 * @param {HTMLElement} handle  Its title bar (focusable).
 * @param {object} o
 * @param {string} o.key  The sessionStorage key for its place.
 * @param {() => { left: number, top: number }} o.initial  Where it goes the first time.
 * @param {(msg: string) => void} [o.announce]  Said after a keyboard move.
 */
export function movable(panel, handle, { key, initial, announce = () => {} }) {
  const storage = (() => { try { return globalThis.sessionStorage || null; } catch { return null; } })();
  const view = () => ({ width: document.documentElement.clientWidth || innerWidth, height: document.documentElement.clientHeight || innerHeight });
  const size = () => ({ width: panel.offsetWidth, height: panel.offsetHeight });
  let pos = null;
  function set(p, { save = true } = {}) {
    pos = clampPosition({ ...p, ...size() }, view());
    panel.style.left = pos.left + 'px';
    panel.style.top = pos.top + 'px';
    if (save) { try { storage?.setItem(key, JSON.stringify(pos)); } catch { /* private mode: not remembered */ } }
    return pos;
  }
  function remembered() {
    try { const p = JSON.parse(storage?.getItem(key) || 'null'); return p && Number.isFinite(p.left) && Number.isFinite(p.top) ? p : null; } catch { return null; }
  }
  let drag = null;
  handle.addEventListener('pointerdown', e => {
    if (e.button !== 0 || e.target.closest('button, input, select, textarea, a')) return;
    e.preventDefault();
    const r = panel.getBoundingClientRect();
    drag = { id: e.pointerId, dx: e.clientX - r.left, dy: e.clientY - r.top };
    handle.setPointerCapture?.(e.pointerId);
    panel.classList.add('di-moving');
  });
  handle.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    set({ left: e.clientX - drag.dx, top: e.clientY - drag.dy }, { save: false });
  });
  const stop = e => {
    if (!drag || e.pointerId !== drag.id) return;
    drag = null;
    panel.classList.remove('di-moving');
    if (pos) set(pos);
  };
  handle.addEventListener('pointerup', stop);
  handle.addEventListener('pointercancel', stop);
  handle.addEventListener('keydown', e => {
    if (e.target !== handle || e.altKey || e.ctrlKey || e.metaKey) return;
    const next = nudgePosition(pos || panel.getBoundingClientRect(), e.key, { shift: e.shiftKey });
    if (!next) return;
    e.preventDefault();
    const was = pos && { ...pos };
    const now = set(next);
    if (was && was.left === now.left && was.top === now.top) announce('At the edge of the window.');
  });
  const onResize = () => {
    if (!panel.isConnected && panel.dataset.diTransient) { removeEventListener('resize', onResize); return; }
    if (!panel.hidden && panel.open !== false && pos) set(pos, { save: false });
  };
  addEventListener('resize', onResize);
  onRelease(panel, () => removeEventListener('resize', onResize));
  return {
    /** Put it at its remembered place (or its first), inside the window. Call once it is shown (it needs its size). */
    place() { return set(remembered() || initial(), { save: false }); },
    /** Keep it inside the window where it is (after its size changed); nothing if it has not been placed. */
    fit() { return pos ? set(pos, { save: false }) : null; },
    /** Keep it inside the window where it is now, and remember that place (after a resize the writer made). */
    keep() { const r = panel.getBoundingClientRect(); return set(pos || { left: r.left, top: r.top }); },
    get position() { return pos && { ...pos }; }
  };
}

/** Numbers the screen-reader hints given to title bars and grips. */
let hintId = 0;

/** Resizing: one arrow key's step in pixels, and with Shift; the smallest a dialog may be; the gap kept from the window's edges. */
export const RESIZE = Object.freeze({ step: 10, big: 50, minWidth: 280, minHeight: 160, margin: 8 });

/**
 * A size kept between the smallest a dialog may be and the room the window leaves it (from `at`, its top-left corner,
 * to the window's far edges less the margin; with no `at`, the whole window less a margin each side). A window
 * smaller than the minimum wins: the dialog is never bigger than the window. Returns whole pixels.
 * @param {{ width: number, height: number }} size
 * @param {{ width: number, height: number }} view  The window's inner size.
 * @param {{ at?: { left: number, top: number } | null, margin?: number, minWidth?: number, minHeight?: number }} [o]
 * @returns {{ width: number, height: number }}
 */
export function clampSize(size, view, { at = null, margin = RESIZE.margin, minWidth = RESIZE.minWidth, minHeight = RESIZE.minHeight } = {}) {
  const fit = (want, min, room, start) => {
    const hi = Math.max(room - margin - (Number.isFinite(start) ? Math.max(start, 0) : margin), 0);
    const lo = Math.min(min, hi);
    const v = Number.isFinite(want) ? want : min;
    return Math.round(Math.min(Math.max(v, lo), hi));
  };
  return { width: fit(size.width, minWidth, view.width, at?.left), height: fit(size.height, minHeight, view.height, at?.top) };
}

/**
 * What an arrow key does to a size (before clamping): Right and Left wider and narrower, Down and Up taller and
 * shorter; null for any other key.
 * @param {{ width: number, height: number }} size
 * @param {string} key  KeyboardEvent.key.
 * @param {{ shift?: boolean }} [o]
 */
export function nudgeSize(size, key, { shift = false } = {}) {
  const d = shift ? RESIZE.big : RESIZE.step;
  const change = { ArrowRight: [d, 0], ArrowLeft: [-d, 0], ArrowDown: [0, d], ArrowUp: [0, -d] }[key];
  return change ? { width: size.width + change[0], height: size.height + change[1] } : null;
}

/**
 * Which edge a pointer is on, for resizing by an edge: 'e' (right), 's' (bottom), 'se' (both), or '' (neither). `box`
 * is where the edges are (the dialog's own, or just inside its scroll bars, so a scroll bar is never taken from it).
 * @param {{ x: number, y: number }} point
 * @param {{ right: number, bottom: number }} box
 * @param {number} [band]  How near an edge counts, in pixels.
 */
export function edgeAt(point, box, band = 6) {
  const near = (v, edge) => v <= edge && v >= edge - band;
  return (near(point.y, box.bottom) ? 's' : '') + (near(point.x, box.right) ? 'e' : '');
}

/** The sessionStorage key a dialog's size is kept under: beside its place's. */
export const sizeKey = key => key + ':size';

/**
 * The size this kind of dialog was left at this session, or null (never resized, put back to its usual size, or not
 * readable).
 * @param {{ getItem(k: string): string | null } | null} storage
 * @param {string} key  Its place's key (dialogKey).
 */
export function readSize(storage, key) {
  try {
    const s = JSON.parse(storage?.getItem(sizeKey(key)) || 'null');
    return s && Number.isFinite(s.width) && Number.isFinite(s.height) && s.width > 0 && s.height > 0
      ? { width: Math.round(s.width), height: Math.round(s.height) } : null;
  } catch { return null; }
}

/**
 * Keep a size for the session (whole pixels), or forget it (null: back to its usual size). False if it could not be
 * kept (private mode): it still works, it just isn't remembered.
 * @param {{ setItem(k: string, v: string): void, removeItem(k: string): void } | null} storage
 * @param {string} key
 * @param {{ width: number, height: number } | null} size
 */
export function writeSize(storage, key, size) {
  try {
    if (!storage) return false;
    if (size) storage.setItem(sizeKey(key), JSON.stringify({ width: Math.round(size.width), height: Math.round(size.height) }));
    else storage.removeItem(sizeKey(key));
    return true;
  } catch { return false; }
}

const RESIZE_HINT = 'Arrow keys resize the dialog; with Shift, further. Enter puts back its usual size.';

/**
 * Make `panel` resizable (once): a grip in its bottom-right corner (a button: dragged, or the arrow keys when focused,
 * Enter or a double-click for its usual size), and its right and bottom edges dragged. Its heading (`handle`, or the
 * part of the panel holding it) and its last row of buttons stay in view while the rest scrolls. Its size is kept for
 * the session under sizeKey(key), and put back when it is made.
 * @param {HTMLElement} panel
 * @param {object} o
 * @param {string} o.key  Its place's sessionStorage key.
 * @param {HTMLElement} [o.handle]  Its title bar.
 * @param {(msg: string) => void} [o.announce]  Said after a keyboard resize.
 * @param {() => void} [o.before]  Called as a resize starts (to take it out of the browser's centering).
 * @param {(o: { kept: boolean }) => void} [o.after]  Called after its size changes (to keep it inside the window);
 *   `kept` when the writer resized it (so its place is remembered with its size).
 */
export function resizable(panel, { key, handle = null, announce = () => {}, before = () => {}, after = () => {} }) {
  const storage = (() => { try { return globalThis.sessionStorage || null; } catch { return null; } })();
  const view = () => ({ width: document.documentElement.clientWidth || innerWidth, height: document.documentElement.clientHeight || innerHeight });
  const cs = getComputedStyle(panel);
  // Two kinds: one whose middle already scrolls on its own (the Figure and Count dialogs: the panel itself never
  // scrolls), and one that scrolls as a whole, whose heading and buttons are kept in view here.
  // (Read before the classes below change them: a computed style is live.)
  const ownBody = /hidden|clip/.test(cs.overflowY);
  const was = { bg: cs.backgroundColor, pt: cs.paddingTop, pb: cs.paddingBottom, pl: cs.paddingLeft, pr: cs.paddingRight };
  for (const [k, v] of Object.entries(was)) panel.style.setProperty('--di-dlg-' + k, v);
  panel.classList.add('di-resizable', ownBody ? 'di-dlg-own-body' : 'di-dlg-scrolls');
  const hint = document.createElement('span');
  hint.className = 'di-sr';
  hint.id = 'di-dlg-size-hint-' + ++hintId;
  hint.textContent = RESIZE_HINT;
  const grip = document.createElement('button');
  grip.type = 'button';
  grip.className = 'di-dlg-grip';
  grip.setAttribute('aria-label', 'Resize');
  grip.setAttribute('aria-describedby', hint.id);
  grip.title = 'Drag to resize; double-click for the usual size';
  const foot = document.createElement('div');
  foot.className = 'di-dlg-resize';
  foot.append(grip, hint);
  // The heading and the buttons kept in view: the title bar, or the part of the panel holding it (so a heading in a
  // row with a close button keeps the button), and the last row of buttons beside it.
  function mark() {
    if (ownBody) return;
    let head = handle;
    while (head && head.parentElement && head.parentElement !== panel && !(head.parentElement.localName === 'form' && head.parentElement.parentElement === panel)) head = head.parentElement;
    if (!head || !panel.contains(head)) return;
    head.classList.add('di-dlg-head');
    const rows = [...head.parentElement.children].filter(c => c.classList.contains('di-actions') && (head.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING));
    rows.at(-1)?.classList.add('di-dlg-foot');
    if (getComputedStyle(panel).scrollPaddingTop === 'auto') panel.style.scrollPaddingTop = head.offsetHeight + 'px';
    const f = rows.at(-1);
    if (f && getComputedStyle(panel).scrollPaddingBottom === 'auto') panel.style.scrollPaddingBottom = (f.offsetHeight + 16) + 'px';
  }
  let size = null;
  function apply(s, { save = true } = {}) {
    size = { width: s.width, height: s.height };
    panel.classList.add('di-sized');
    panel.style.width = size.width + 'px';
    panel.style.height = size.height + 'px';
    if (save) writeSize(storage, key, size);
    return size;
  }
  const current = () => size || (r => ({ width: Math.round(r.width), height: Math.round(r.height) }))(panel.getBoundingClientRect());
  const at = () => { const r = panel.getBoundingClientRect(); return { left: r.left, top: r.top }; };
  function reset() {
    size = null;
    panel.classList.remove('di-sized');
    panel.style.width = ''; panel.style.height = '';
    writeSize(storage, key, null);
    after({ kept: false });
  }
  // Dragging: the grip (both ways) or an edge (one way, or both at the corner).
  let drag = null;
  function start(e, edge) {
    e.preventDefault();
    before();
    const r = panel.getBoundingClientRect();
    drag = { id: e.pointerId, edge, x: e.clientX, y: e.clientY, width: r.width, height: r.height, at: { left: r.left, top: r.top }, target: e.currentTarget };
    e.currentTarget.setPointerCapture?.(e.pointerId);
    panel.classList.add('di-resizing');
  }
  function moveTo(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const want = {
      width: drag.edge.includes('e') ? drag.width + e.clientX - drag.x : drag.width,
      height: drag.edge.includes('s') ? drag.height + e.clientY - drag.y : drag.height
    };
    apply(clampSize(want, view(), { at: drag.at }), { save: false });
  }
  function stop(e) {
    if (!drag || e.pointerId !== drag.id) return;
    drag = null;
    panel.classList.remove('di-resizing');
    if (size) { apply(size); after({ kept: true }); }
  }
  grip.addEventListener('pointerdown', e => { if (e.button === 0) start(e, 'se'); });
  // The grip's events come up to the panel; an edge drag captures the panel itself.
  panel.addEventListener('pointermove', moveTo);
  panel.addEventListener('pointerup', stop);
  panel.addEventListener('pointercancel', stop);
  // The edges: just inside the panel's border, or its scroll bars where it has them.
  // Not on a control, nor on the scroll bar of something inside (a dialog with no padding, like Document settings,
  // has its own parts at its edges).
  const takenBy = e => {
    const t = e.target;
    if (t === panel || t === foot) return false;
    if (!(t instanceof Element) || t.closest('button, input, select, textarea, a, summary, label, [tabindex], [contenteditable]')) return true;
    const r = t.getBoundingClientRect();
    return e.clientX > r.left + t.clientLeft + t.clientWidth || e.clientY > r.top + t.clientTop + t.clientHeight;
  };
  const edgeOf = e => {
    if (takenBy(e)) return '';
    const r = panel.getBoundingClientRect();
    const vbar = panel.offsetWidth - panel.clientWidth - panel.clientLeft * 2 > 1;
    const hbar = panel.offsetHeight - panel.clientHeight - panel.clientTop * 2 > 1;
    return edgeAt({ x: e.clientX, y: e.clientY }, {
      right: vbar ? r.left + panel.clientLeft + panel.clientWidth : r.right,
      bottom: hbar ? r.top + panel.clientTop + panel.clientHeight : r.bottom
    });
  };
  panel.addEventListener('pointermove', e => {
    if (drag) return;
    const edge = edgeOf(e);
    if (edge) panel.dataset.diEdge = edge; else delete panel.dataset.diEdge;
  });
  panel.addEventListener('pointerleave', () => { if (!drag) delete panel.dataset.diEdge; });
  panel.addEventListener('pointerdown', e => {
    if (e.button !== 0 || drag) return;
    const edge = edgeOf(e);
    if (edge) start(e, edge);
  });
  // The keyboard: the arrow keys on the focused grip (Shift for bigger steps); Enter or Space, or a double-click, for
  // its usual size. (A click from a pointer, which ends every drag, does nothing.)
  grip.addEventListener('keydown', e => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const was = current();
    const next = nudgeSize(was, e.key, { shift: e.shiftKey });
    if (!next) return;
    e.preventDefault();
    before();
    const now = apply(clampSize(next, view(), { at: at() }));
    after({ kept: true });
    if (now.width === was.width && now.height === was.height) announce(next.width < was.width || next.height < was.height ? 'At the smallest size.' : 'At the edge of the window.');
    else announce(`${now.width} by ${now.height} pixels.`);
  });
  grip.addEventListener('click', e => { if (e.detail === 0) { reset(); announce('Usual size.'); } });
  grip.addEventListener('dblclick', e => { e.preventDefault(); reset(); announce('Usual size.'); });
  // Fit the window as it is (its size, then its place); the grip goes back at the end if something was added after it.
  function fit() {
    if (foot.nextElementSibling || !foot.isConnected) panel.append(foot);
    if (size) apply(clampSize(size, view()), { save: false });
    after({ kept: false });
  }
  const onResize = () => {
    if (!panel.isConnected && panel.dataset.diTransient) { removeEventListener('resize', onResize); return; }
    if (size && !panel.hidden && panel.open !== false) fit();
  };
  addEventListener('resize', onResize);
  onRelease(panel, () => removeEventListener('resize', onResize));
  panel.append(foot);
  mark();
  const kept = readSize(storage, key);
  if (kept) apply(clampSize(kept, view()), { save: false });
  return {
    fit,
    /** Back to its usual size (and forgotten). */
    reset,
    get size() { return size && { ...size }; },
    grip
  };
}

/**
 * The name a dialog's place is remembered under: its own di-…-dialog class (or another class naming it), else its
 * heading's id; the same kind of dialog opens where that kind was left.
 * @param {{ className?: string, id?: string }} dialog
 * @param {string} [headingId]
 */
export function dialogKey(dialog, headingId = '') {
  const classes = String(dialog.className || '').split(/\s+/).filter(c => c && !['di-dialog', 'di-ask', 'di-moved', 'di-moving', 'di-resizable', 'di-resizing', 'di-sized'].includes(c) && !c.startsWith('di-dlg-'));
  const name = classes.find(c => /-dialog$/.test(c)) || classes[0] || dialog.id || headingId || 'dialog';
  return 'draft-inator:dialog:' + name;
}

/** The text a title bar is given when a dialog has no heading of its own. */
const HINT = 'Arrow keys move the dialog; with Shift, further.';

/**
 * Make one dialog movable (once): its heading (the element its aria-labelledby names, else its first h2 or h3)
 * becomes the title bar, focusable, with a hint for screen readers; with no heading, a bar is put at its top, named
 * from its aria-label. The first move takes it out of the browser's centering; it keeps that place while open, and
 * opens there next time (for the session).
 * @param {HTMLDialogElement} dialog
 * @param {{ announce?: (msg: string) => void }} [o]
 */
export function makeDialogMovable(dialog, { announce = () => {} } = {}) {
  if (!dialog || dialog.dataset.diMovable) return null;
  dialog.dataset.diMovable = 'true';
  dialog.dataset.diTransient = 'true';
  const labeled = (dialog.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean)[0];
  let handle = labeled && dialog.querySelector('#' + CSS.escape(labeled));
  if (!handle) handle = dialog.querySelector('h2, h3');
  if (!handle) {
    handle = document.createElement('div');
    handle.className = 'di-dlg-bar';
    handle.textContent = dialog.getAttribute('aria-label') || 'Dialog';
    dialog.prepend(handle);
  }
  handle.classList.add('di-dlg-handle');
  if (handle.getAttribute('tabindex') !== '0') handle.setAttribute('tabindex', '0');
  const hint = document.createElement('span');
  hint.className = 'di-sr';
  hint.id = 'di-dlg-hint-' + ++hintId;
  hint.textContent = HINT;
  dialog.append(hint);
  handle.setAttribute('aria-describedby', [handle.getAttribute('aria-describedby'), hint.id].filter(Boolean).join(' '));
  const key = dialogKey(dialog, handle.id);
  const m = movable(dialog, handle, {
    key,
    initial: () => { const r = dialog.getBoundingClientRect(); return { left: r.left, top: r.top }; },
    announce
  });
  // Out of the browser's centering the first time it moves or is resized (a drag or a key): the class turns the
  // centering off.
  const takeOver = () => {
    if (dialog.classList.contains('di-moved')) return;
    const r = dialog.getBoundingClientRect();
    dialog.classList.add('di-moved');
    dialog.style.left = Math.round(r.left) + 'px'; dialog.style.top = Math.round(r.top) + 'px';
  };
  handle.addEventListener('pointerdown', e => { if (e.button === 0 && !e.target.closest('button, input, select, textarea, a')) takeOver(); }, true);
  handle.addEventListener('keydown', e => { if (e.target === handle && /^Arrow/.test(e.key) && !e.altKey && !e.ctrlKey && !e.metaKey) takeOver(); }, true);
  // Resizable, at the size this kind of dialog was left (if it was resized this session), before it is placed.
  const r = resizable(dialog, { key, handle, announce, before: takeOver, after: ({ kept }) => (kept ? m.keep() : m.fit()) });
  // Where it was left last time, if this kind of dialog was moved this session.
  let remembered = null;
  try { remembered = JSON.parse(globalThis.sessionStorage?.getItem(key) || 'null'); } catch { remembered = null; }
  if (remembered && Number.isFinite(remembered.left) && Number.isFinite(remembered.top)) {
    dialog.classList.add('di-moved');
    m.place();
  }
  const controls = { move: m, size: r, fit() { r.fit(); m.fit(); } };
  made.set(dialog, controls);
  return m;
}

/** The movable and resizable controls of each dialog made so (makeDialogMovable), to fit it again when it reopens. */
const made = new WeakMap();

/**
 * The one hook: every <dialog> that opens inside `root` is made movable and resizable (makeDialogMovable) as it
 * opens, and when it opens again is kept inside the window at its size and place. Returns a function that stops watching.
 * @param {HTMLElement} root  The editor.
 * @param {{ announce?: (msg: string) => void }} [o]
 */
// What movable and resizable left on the window for a panel (a resize listener each), so a host taking the editor
// down (editor.destroy()) can take it away: releaseFloating(root) for every panel inside root, root included.
const releasers = new WeakMap();
function onRelease(panel, fn) {
  if (!releasers.has(panel)) releasers.set(panel, []);
  releasers.get(panel).push(fn);
}
export function releaseFloating(root) {
  for (const n of [root, ...root.querySelectorAll('*')]) {
    const fns = releasers.get(n);
    if (!fns) continue;
    releasers.delete(n);
    for (const fn of fns) fn();
  }
}

export function watchDialogs(root, { announce = () => {} } = {}) {
  const seen = d => {
    if (!(d instanceof HTMLElement) || d.localName !== 'dialog' || !d.open) return;
    if (d.dataset.diMovable) made.get(d)?.fit();   // reopened: at its size and place, inside the window as it is now
    else makeDialogMovable(d, { announce });
  };
  root.querySelectorAll('dialog[open]').forEach(seen);
  if (typeof MutationObserver !== 'function') return () => {};
  const watch = new MutationObserver(records => {
    for (const r of records) {
      if (r.type === 'attributes') seen(r.target);
      else for (const n of r.addedNodes) { if (n.nodeType !== 1) continue; seen(n); n.querySelectorAll?.('dialog[open]').forEach(seen); }
    }
  });
  watch.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ['open'] });
  return () => watch.disconnect();
}
