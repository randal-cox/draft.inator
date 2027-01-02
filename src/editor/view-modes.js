// draft.inator: how the editor is shown, never what it writes: zoom per pane, focus mode, and the status line's items.
//   - Zoom (View → Zoom ▸): the text pane and the preview each have their own size, 80% to 200% in steps of 10%, set
//     as CSS custom properties (--di-text-zoom, --di-preview-zoom), never the browser's zoom, and kept for the session.
//   - Focus mode (View → Focus mode, ⇧⌘F): the paragraph with the caret stays bright, the rest of the text dims, the
//     caret's line stays near the middle (typewriter scrolling), and the toolbar fades until the pointer moves.
//   - The status line's items: the host's `status` option (false, or { words, citations, … } each on or off).
// The rules are pure (Node tests them: test/view-modes.test.js); textareaFocusLayer is the one part that needs a page.

/** Zoom, in percent: the smallest, the largest, and the step between. */
export const ZOOM_MIN = 80, ZOOM_MAX = 200, ZOOM_STEP = 10;

/** The panes that zoom on their own. */
export const ZOOM_PANES = Object.freeze(['text', 'preview']);

/** A zoom as one of the steps: rounded to the nearest 10%, within 80–200%; anything not a number is 100%. */
export function clampZoom(pct) {
  const n = Number(pct);
  if (!Number.isFinite(n)) return 100;
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(n / ZOOM_STEP) * ZOOM_STEP));
}

/** The next zoom: `dir` 1 (in), -1 (out), or 0 (actual size, 100%). Stays put at either end. */
export function zoomStep(pct, dir) {
  if (!dir) return 100;
  return clampZoom(clampZoom(pct) + Math.sign(dir) * ZOOM_STEP);
}

/** A zoom as the multiplier the stylesheet uses (120 → 1.2). */
export const zoomScale = pct => clampZoom(pct) / 100;

/** Both panes' zoom from what the session kept (JSON, or nothing): `{ text, preview }`, 100 where unknown. */
export function readZoom(raw) {
  let v = null;
  try { v = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch { v = null; }
  const o = v && typeof v === 'object' ? v : {};
  return { text: o.text == null ? 100 : clampZoom(o.text), preview: o.preview == null ? 100 : clampZoom(o.preview) };
}

/** A pane's zoom in words, for the status line and screen readers: "Text 120%", "Preview 90%". */
export const zoomLabel = (pane, pct) => `${pane === 'preview' ? 'Preview' : 'Text'} ${clampZoom(pct)}%`;

// ⌘ on a Mac, Ctrl elsewhere, and not both; never with Alt (Ctrl+Alt is AltGr on many keyboards: AltGr+0 is "}").
const mod = (e, mac) => !!e && !e.altKey && !e.altGraph && (mac ? !!e.metaKey && !e.ctrlKey : !!e.ctrlKey && !e.metaKey);

/**
 * The zoom keys: ⌘+ or ⌘= (in), ⌘− (out), ⌘0 (actual size); Ctrl on Windows and Linux. Read by the key and by its
 * place on the keyboard (the numeric keypad too), so a layout where + needs Shift still works.
 * @returns {'in' | 'out' | 'reset' | null}
 */
export function zoomKey(e, mac) {
  if (!mod(e, mac)) return null;
  const k = e.key || '', c = e.code || '';
  if (k === '+' || k === '=' || c === 'Equal' || c === 'NumpadAdd') return 'in';
  if (k === '-' || k === '_' || k === '−' || c === 'Minus' || c === 'NumpadSubtract') return 'out';
  if (!e.shiftKey && (k === '0' || c === 'Digit0' || c === 'Numpad0')) return 'reset';
  return null;
}

/** Focus mode's key: ⇧⌘F (Ctrl+Shift+F). ⌘F alone is Find, and ⇧⌘G the previous match: neither is taken. */
export function focusKey(e, mac) {
  return mod(e, mac) && !!e.shiftKey && (e.code === 'KeyF' || (e.key || '').toLowerCase() === 'f');
}

/**
 * The paragraph around an offset: the run of lines that aren't blank, as `{ from, to }` (to: the end of its last
 * line, before the newline). On a blank line, an empty stretch at the offset (then every paragraph dims).
 */
export function paragraphAt(text, pos) {
  const s = String(text ?? '');
  const p = Math.max(0, Math.min(Number(pos) || 0, s.length));
  const lineStart = at => s.lastIndexOf('\n', at - 1) + 1;
  const lineEnd = at => { const n = s.indexOf('\n', at); return n < 0 ? s.length : n; };
  const blank = (a, b) => !/\S/.test(s.slice(a, b));
  let from = lineStart(p), to = lineEnd(p);
  if (blank(from, to)) return { from: p, to: p };
  while (from > 0) { const a = lineStart(from - 1); if (blank(a, from - 1)) break; from = a; }
  while (to < s.length) { const b = lineEnd(to + 1); if (blank(to + 1, b)) break; to = b; }
  return { from, to };
}

/** Typewriter scrolling: the scroll position that puts the caret's line in the middle of the view (never below 0). */
export function typewriterTop(caretTop, lineHeight, viewHeight) {
  return Math.max(0, Math.round(caretTop + lineHeight / 2 - viewHeight / 2));
}

/** The status line's items, in the order they show. */
export const STATUS_ITEMS = Object.freeze(['words', 'citations', 'figures', 'comments', 'problems', 'grammarly', 'kept']);

/**
 * The host's `status` option, resolved: `{ on, items: { words, … }, problems }`. `false` hides the status line (its
 * announcements still reach screen readers); an object turns items on or off, the rest at their defaults. Every item is
 * on by default except `kept` ("Draft kept in this browser"), which is off where the host owns saving (`hostSaves`:
 * `file: { save: false }`, or a versions store of the host's own): there it would say the wrong thing.
 * @param {boolean | object | undefined} status
 * @param {{ hostSaves?: boolean }} [context]
 */
export function resolveStatus(status, { hostSaves = false } = {}) {
  const items = Object.fromEntries(STATUS_ITEMS.map(k => [k, k === 'kept' ? !hostSaves : true]));
  const problems = [];
  if (status === false) return { on: false, items: Object.fromEntries(STATUS_ITEMS.map(k => [k, false])), problems };
  if (status === undefined || status === null || status === true) return { on: true, items, problems };
  if (typeof status !== 'object' || Array.isArray(status)) {
    problems.push('status should be false or an object of items ({ words: true, kept: false, … }); the defaults are used.');
    return { on: true, items, problems };
  }
  for (const [k, v] of Object.entries(status)) {
    if (!STATUS_ITEMS.includes(k)) { problems.push(`status.${k} is not an item of the status line (${STATUS_ITEMS.join(', ')}); left out.`); continue; }
    if (typeof v !== 'boolean') { problems.push(`status.${k} should be true or false; its default is used.`); continue; }
    items[k] = v;
  }
  return { on: true, items, problems };
}

/** Whether the host owns saving, for `kept`'s default: `file: { save: false }`, or the host's own versions store. */
export function hostOwnsSaving(o = {}, versions = {}) {
  return o.file?.save === false || !!(versions && versions.on && versions.store);
}

/**
 * The counts part of the status line as separate items: `[{ item, text }]`, only the items on, in order. `parts`:
 * { words, citations, figures, problems }, each the words for it ('' or nothing: nothing to say).
 */
export function statusCounts(parts, items) {
  return ['words', 'citations', 'figures', 'problems'].filter(k => items[k] && parts[k]).map(k => ({ item: k, text: parts[k] }));
}

/**
 * Focus mode for the plain text box: a layer over it, drawn with the same size, font, padding, and wrapping, that
 * shows only the caret's paragraph, at full strength, over the box's dimmed text (editor.css). The layer is
 * aria-hidden and lets every press through. It also finds where the caret's line is, for typewriter scrolling.
 * @param {HTMLTextAreaElement} box
 */
export function textareaFocusLayer(box) {
  const layer = document.createElement('div');
  layer.className = 'di-focus-layer';
  layer.setAttribute('aria-hidden', 'true');
  const inner = document.createElement('div');
  inner.className = 'di-focus-layer-text';
  layer.append(inner);
  let on = false, caret = null;
  const COPY = ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'lineHeight', 'letterSpacing', 'wordSpacing', 'tabSize', 'textIndent', 'textTransform',
    'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'overflowWrap', 'wordBreak', 'direction'];
  function fit() {
    if (!on) return;
    const cs = getComputedStyle(box);
    for (const k of COPY) layer.style[k] = cs[k];
    layer.style.whiteSpace = 'pre-wrap';
    layer.style.overflowWrap = cs.overflowWrap === 'normal' ? 'break-word' : cs.overflowWrap;
    const bl = parseFloat(cs.borderLeftWidth) || 0, bt = parseFloat(cs.borderTopWidth) || 0;
    layer.style.left = box.offsetLeft + bl + 'px';
    layer.style.top = box.offsetTop + bt + 'px';
    layer.style.width = box.clientWidth + 'px';
    layer.style.height = box.clientHeight + 'px';
    layer.style.maxWidth = cs.maxWidth === 'none' ? '' : box.clientWidth + 'px';
    layer.scrollTop = box.scrollTop;
  }
  const sync = () => { if (on) layer.scrollTop = box.scrollTop; };
  box.addEventListener('scroll', sync);
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => fit()) : null;
  return {
    element: layer,
    get on() { return on; },
    /** Draw the paragraph `{ from, to }` of `text` bright, with the caret at `at`. */
    draw(text, { from, to }, at) {
      if (!on) { on = true; if (!layer.isConnected) box.after(layer); ro?.observe(box); }
      fit();
      const a = Math.max(from, Math.min(at, to));
      const cur = document.createElement('span');
      cur.className = 'di-focus-current';
      caret = document.createElement('span');
      caret.className = 'di-focus-caret';
      cur.append(text.slice(from, a), caret, text.slice(a, to));
      inner.replaceChildren(text.slice(0, from), cur, text.slice(to) + '\n');
      sync();
    },
    /** Where the caret's line starts, and its height, in the box's scrolling coordinates. */
    caretLine() {
      if (!on || !caret) return null;
      const lh = parseFloat(getComputedStyle(box).lineHeight) || caret.offsetHeight || 20;
      return { top: caret.offsetTop, height: lh };
    },
    refit() { fit(); },
    clear() {
      if (!on) return;
      on = false; caret = null;
      ro?.disconnect();
      inner.replaceChildren();
      layer.remove();
    }
  };
}
