// draft.inator: windows that float over the editor and can be moved: the Find window (find-dialog.js), and every
// dialog the editor opens (Randal, 24 Dec 2026: "every dialog must be movable"). Dragged by its title bar, or moved
// from the keyboard with the arrow keys on the focused title bar (Shift for bigger steps); always kept inside the
// browser window; its place remembered for the session (sessionStorage). watchDialogs(root) is the one place dialogs
// get this: any <dialog> that opens inside the editor (or is put there open) is made movable as it opens, so a new
// dialog needs nothing of its own. The pure parts (clampPosition, nudgePosition, dialogKey) are tested in Node
// (test/edit-menu.test.js, test/dialogs.test.js). Plain browser JavaScript; no inline handlers.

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
  return {
    /** Put it at its remembered place (or its first), inside the window. Call once it is shown (it needs its size). */
    place() { return set(remembered() || initial(), { save: false }); },
    get position() { return pos && { ...pos }; }
  };
}

/**
 * The name a dialog's place is remembered under: its own di-…-dialog class (or another class naming it), else its
 * heading's id; the same kind of dialog opens where that kind was left.
 * @param {{ className?: string, id?: string }} dialog
 * @param {string} [headingId]
 */
export function dialogKey(dialog, headingId = '') {
  const classes = String(dialog.className || '').split(/\s+/).filter(c => c && !['di-dialog', 'di-ask', 'di-moved', 'di-moving'].includes(c));
  const name = classes.find(c => /-dialog$/.test(c)) || classes[0] || dialog.id || headingId || 'dialog';
  return 'draft-inator:dialog:' + name;
}

/** The text a title bar is given when a dialog has no heading of its own. */
const HINT = 'Arrow keys move the dialog; with Shift, further.';
let hintId = 0;

/**
 * Make one dialog movable (once): its heading (the element its aria-labelledby names, else its first h2 or h3)
 * becomes the title bar, focusable, with a hint for screen readers; with no heading, a bar is put at its top, named
 * from its aria-label. The first move takes it out of the browser's centring; it keeps that place while open, and
 * opens there next time (for the session).
 * @param {HTMLDialogElement} dialog
 * @param {{ announce?: (msg: string) => void }} [o]
 */
export function makeDialogMovable(dialog, { announce = () => {} } = {}) {
  if (!dialog || dialog.dataset.diMovable) return null;
  dialog.dataset.diMovable = 'true';
  dialog.dataset.diTransient = 'true';
  const labelled = (dialog.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean)[0];
  let handle = labelled && dialog.querySelector('#' + CSS.escape(labelled));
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
  // Out of the browser's centring the first time it moves (a drag or a key): the class turns the centring off.
  const takeOver = () => {
    if (dialog.classList.contains('di-moved')) return;
    const r = dialog.getBoundingClientRect();
    dialog.classList.add('di-moved');
    dialog.style.left = Math.round(r.left) + 'px'; dialog.style.top = Math.round(r.top) + 'px';
  };
  handle.addEventListener('pointerdown', e => { if (e.button === 0 && !e.target.closest('button, input, select, textarea, a')) takeOver(); }, true);
  handle.addEventListener('keydown', e => { if (e.target === handle && /^Arrow/.test(e.key) && !e.altKey && !e.ctrlKey && !e.metaKey) takeOver(); }, true);
  // Where it was left last time, if this kind of dialog was moved this session.
  let remembered = null;
  try { remembered = JSON.parse(globalThis.sessionStorage?.getItem(key) || 'null'); } catch { remembered = null; }
  if (remembered && Number.isFinite(remembered.left) && Number.isFinite(remembered.top)) {
    dialog.classList.add('di-moved');
    m.place();
  }
  return m;
}

/**
 * The one hook: every <dialog> that opens inside `root` is made movable (makeDialogMovable) as it opens, and again
 * placed where its kind was left. Returns a function that stops watching.
 * @param {HTMLElement} root  The editor.
 * @param {{ announce?: (msg: string) => void }} [o]
 */
export function watchDialogs(root, { announce = () => {} } = {}) {
  const seen = d => { if (d instanceof HTMLElement && d.localName === 'dialog' && d.open) makeDialogMovable(d, { announce }); };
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
