// draft.inator: a small window that floats over the editor and can be moved (the Find window, find-dialog.js). Dragged
// by its title bar, or moved from the keyboard with the arrow keys on the focused title bar (Shift for bigger steps);
// always kept inside the browser window; its place remembered for the session (sessionStorage). The pure parts
// (clampPosition, nudgePosition) are tested in Node (test/edit-menu.test.js). Plain browser JavaScript; no inline
// handlers.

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
  addEventListener('resize', () => { if (!panel.hidden && pos) set(pos, { save: false }); });
  return {
    /** Put it at its remembered place (or its first), inside the window. Call once it is shown (it needs its size). */
    place() { return set(remembered() || initial(), { save: false }); },
    get position() { return pos && { ...pos }; }
  };
}
