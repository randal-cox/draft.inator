// draft.inator: the Find window (Edit → Find…, ⌘F), for the text and for all of its versions. A small window that
// floats over the editor and stays open while you write (Randal, 24 Dec 2026, after his look at PR #106; its layout
// after BBEdit's Find window, in the editor's own look): the Find and Replace boxes on the left, a column of buttons on
// the right (Next, Previous, Find all; Replace, Replace all, Replace & find), "Matching:" (Case sensitive, Entire word,
// Grep, Show matches) and "Search in:" (This text or All versions; Wrap around) below, and a status line. Dragged by its
// title bar, or moved with the arrow keys there (floating.js); Escape closes it and puts the cursor back in the text.
//
// Every match is shown in the text (find-highlight.js: behind the plain text box, CodeMirror marks in Tidy view) and in
// the preview where the browser can; the current one more strongly, scrolled into view. A match inside a citation or
// figure marker, math, a cross-reference, a break, or a wrapped table's marker lines is found (in Tidy view, the chip
// is marked) but never replaced. In "All versions" the same query and options search every version, and the Versions
// panel lists what it found. The pure parts are in edit-menu.js. Plain browser JavaScript; no inline handlers.
import { compileFind, searchText, placeMatches, nextMatch, replaceMatches, replaceSummary, findStatus, matchLines, RANGE_NAMES } from './edit-menu.js';
import { movable, resizable } from './floating.js';
import { textareaHighlighter, previewHighlighter } from './find-highlight.js';
import { sourceOffset } from './access.js';

let uid = 0;
const PREFS = 'draft-inator:find-options';

/**
 * @param {object} p
 * @param {Function} p.el  The editor's element maker.
 * @param {object} p.source  The text pane (a <textarea>, or Tidy view's stand-in for one).
 * @param {(start: number, end: number, text: string) => void} p.replace  Puts text in as one Undo step.
 * @param {(text: string) => Array<{ from, to, kind, protect? }>} p.ranges  Markers and math (`protect`), and other
 *   stretches shown as chips in Tidy view (tables), in a text.
 * @param {() => boolean} [p.tidyOn]  Whether Tidy view shows chips now.
 * @param {(msg: string) => void} [p.announce]
 * @param {((query: string, compiled: object) => void) | null} [p.versions]  Searches every version (the editor opens
 *   the Versions panel); null leaves out "All versions".
 * @param {(() => { text: string, segments: Array } | null) | null} [p.copy]  The copy the preview control shows
 *   (resolveAccess's result), for "Search in: This copy": matches in that copy, found in the text where it holds them
 *   as written; null leaves it out.
 * @param {HTMLElement} [p.preview]  The preview, for its highlights.
 * @param {() => DOMRect | null} [p.anchor]  The text pane's box: the window first opens at its top right.
 */
export function createFindDialog({ el, source, replace, ranges, tidyOn = () => false, announce = () => {}, versions = null, copy = null, preview = null, anchor = () => null }) {
  const id = 'di-find-' + ++uid;
  const T = (tag, attrs, kids) => el(tag, attrs, kids);
  const q = T('textarea', { id: id + '-q', class: 'di-fd-q', rows: '3', autocomplete: 'off', spellcheck: 'false', 'aria-describedby': id + '-s ' + id + '-keys' });
  const r = T('textarea', { id: id + '-r', class: 'di-fd-r', rows: '2', autocomplete: 'off', spellcheck: 'false' });
  const box = (key, label, title) => {
    const input = T('input', { type: 'checkbox', id: id + '-' + key });
    return { input, label: T('label', { class: 'di-fd-opt', for: input.id, ...(title && { title }) }, [input, document.createTextNode(' ' + label)]) };
  };
  const matchCase = box('c', 'Case sensitive'), wholeWord = box('w', 'Entire word');
  const grep = box('x', 'Grep (regex)', 'A JavaScript regular expression, matched a line at a time, as grep does; $1 in Replace puts back a group');
  const showAll = box('h', 'Show matches', 'Mark every match in the text and the preview');
  const wrap = box('a', 'Wrap around', 'After the last match, go on from the top (and back from the first, to the end)');
  showAll.input.checked = true; wrap.input.checked = true;
  const scopeText = T('input', { type: 'radio', name: id + '-scope', id: id + '-st', value: 'text', checked: true });
  const scopeAll = T('input', { type: 'radio', name: id + '-scope', id: id + '-sa', value: 'versions' });
  const scopeCopy = T('input', { type: 'radio', name: id + '-scope', id: id + '-sc', value: 'copy' });
  const button = (text, cls, title) => T('button', { type: 'button', class: cls, text, ...(title && { title }) });
  const next = button('Next', 'di-primary', 'Next match (Enter, ⌘G)');
  const prev = button('Previous', 'di-quiet', 'Previous match (Shift+Enter, ⇧⌘G)');
  const findAll = button('Find all', 'di-quiet', 'List every match');
  const one = button('Replace', 'di-quiet', 'Replace the selected match');
  const all = button('Replace all', 'di-quiet', 'Replace every match, as one Undo step');
  const oneNext = button('Replace & find', 'di-quiet', 'Replace the selected match and go to the next (Enter in Replace)');
  const close = T('button', { type: 'button', class: 'di-fd-close', 'aria-label': 'Close Find (Escape)', title: 'Close (Escape)', text: '×' });
  const title = T('span', { id: id + '-t', class: 'di-fd-title-text', text: 'Find' });
  const handle = T('div', { class: 'di-fd-title', tabindex: '0', 'aria-label': 'Move the Find window', 'aria-describedby': id + '-move' }, [
    title, T('span', { class: 'di-sr', id: id + '-move', text: 'Arrow keys move the window; with Shift, further.' }), close
  ]);
  const error = T('p', { class: 'di-fd-error', id: id + '-e', role: 'alert', hidden: true });
  const status = T('p', { class: 'di-fd-status', id: id + '-s', role: 'status', 'aria-live': 'polite' });
  const results = T('ul', { class: 'di-fd-results', 'aria-label': 'Every match in the text', hidden: true });
  const keys = T('p', { class: 'di-sr', id: id + '-keys', text: 'Enter finds the next match, Shift+Enter the previous; Option+Enter or Alt+Enter starts a new line.' });
  const element = T('div', { class: 'di-find-dialog', role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': id + '-t', hidden: true }, [
    handle,
    T('div', { class: 'di-fd-body' }, [
      T('div', { class: 'di-fd-fields' }, [T('label', { for: q.id, text: 'Find:' }), q, T('label', { for: r.id, text: 'Replace:' }), r, keys]),
      T('div', { class: 'di-fd-buttons', role: 'group', 'aria-label': 'Find and replace' }, [next, prev, findAll, T('span', { class: 'di-fd-gap', 'aria-hidden': 'true' }), one, all, oneNext])
    ]),
    T('fieldset', { class: 'di-fd-row' }, [T('legend', { text: 'Matching:' }), matchCase.label, wholeWord.label, grep.label, showAll.label]),
    T('fieldset', { class: 'di-fd-row' }, [T('legend', { text: 'Search in:' }),
      (versions || copy) && T('span', { class: 'di-fd-scope', role: 'radiogroup', 'aria-label': 'Search in' }, [
        T('label', { for: scopeText.id, class: 'di-fd-opt', title: 'The exact text, every access passage' }, [scopeText, document.createTextNode(copy ? ' This text (exact source)' : ' This text')]),
        copy && T('label', { for: scopeCopy.id, class: 'di-fd-opt', title: 'The copy the preview control shows' }, [scopeCopy, document.createTextNode(' This copy')]),
        versions && T('label', { for: scopeAll.id, class: 'di-fd-opt' }, [scopeAll, document.createTextNode(' All versions')])
      ].filter(Boolean)),
      wrap.label].filter(Boolean)),
    error, status, results
  ]);
  const place = movable(element, handle, {
    key: 'draft-inator:find-window',
    // The first time: at the top right of the window (over the preview, where it hides the least of the text).
    initial: () => {
      const a = anchor() || { top: 80 };
      return { left: document.documentElement.clientWidth - element.offsetWidth - 24, top: a.top + 12 };
    },
    announce
  });  // Resizable like every dialog: its grip, its right and bottom edges, or the arrow keys on the focused grip.
  const sized = resizable(element, { key: 'draft-inator:find-window', handle, announce, after: ({ kept }) => (kept ? place.keep() : place.fit()) });


  // The options, kept for the session.
  const OPTS = { c: matchCase, w: wholeWord, x: grep, h: showAll, a: wrap };
  try {
    const saved = JSON.parse(sessionStorage.getItem(PREFS) || 'null');
    if (saved) for (const [k, b] of Object.entries(OPTS)) if (typeof saved[k] === 'boolean') b.input.checked = saved[k];
  } catch { /* no session storage */ }
  const keepOpts = () => { try { sessionStorage.setItem(PREFS, JSON.stringify(Object.fromEntries(Object.entries(OPTS).map(([k, b]) => [k, b.input.checked])))); } catch { /* not kept */ } };

  const plain = !source.tidy;
  const layer = plain ? textareaHighlighter(source) : null;
  const inPreview = preview ? previewHighlighter(preview) : null;
  let matches = [], at = -1, compiled = null, stopped = false, ended = null;
  const inVersions = () => !!versions && scopeAll.checked;
  const opts = () => ({ matchCase: matchCase.input.checked, wholeWord: wholeWord.input.checked, regex: grep.input.checked });

  // Compile the query; a pattern that isn't valid (or would be slow) is said, not searched.
  function compile() {
    compiled = compileFind(q.value, opts());
    error.hidden = !compiled.error; error.textContent = compiled.error || '';
    if (compiled.error) q.setAttribute('aria-invalid', 'true'); else q.removeAttribute('aria-invalid');
    return compiled;
  }
  const inCopy = () => !!copy && scopeCopy.checked;
  function search() {
    compile();
    const text = source.value;
    let found = searchText(text, compiled);
    if (inCopy()) {
      // The preview control's copy: each match found in the text where the copy holds the same words, as written.
      const c = copy() || { text, segments: [{ from: 0, to: text.length, at: 0 }] };
      const inC = searchText(c.text, compiled);
      const mapped = [];
      for (const m of inC.matches) {
        const a = sourceOffset(c.segments, m.start), z = sourceOffset(c.segments, m.end, true);
        if (a >= 0 && z >= a && text.slice(a, z) === c.text.slice(m.start, m.end)) mapped.push({ ...m, start: a, end: z });
      }
      found = { ...inC, matches: mapped };
    }
    stopped = found.stopped;
    matches = placeMatches(found.matches, compiled.re ? ranges(text) : []);
    return matches;
  }
  function where(m) {
    if (!m?.inside) return '';
    const name = RANGE_NAMES[m.inside.kind] || 'a marker';
    return tidyOn() ? ` Inside ${name}, shown as a chip: the match is in its marker text.` : ` Inside ${name}.`;
  }
  function describe() {
    if (inVersions()) { status.textContent = compiled?.error ? '' : q.value ? 'Next, or Find all, searches every version; the Versions panel lists them.' : ''; return; }
    if (compiled?.error) { status.textContent = ''; return; }
    status.textContent = findStatus({ query: q.value, count: matches.length, at, stopped, ended }) + (at >= 0 && !ended ? where(matches[at]) : '');
  }
  // Draw the matches in the text and the preview (all of them with Show matches; the current one always).
  function paint({ reveal = false } = {}) {
    const showing = !element.hidden && !inVersions() && !compiled?.error && matches.length > 0;
    const everything = showAll.input.checked;
    if (!showing) { layer?.clear(); source.clearFind?.(); inPreview?.clear(); return; }
    if (layer) { layer.set({ text: source.value, matches, current: at, all: everything }); if (reveal) layer.reveal(); }
    else source.findMarks?.({ matches, current: at, all: everything, reveal });
    if (inPreview) { if (everything && compiled?.re) inPreview.set(compiled.re); else inPreview.clear(); }
  }
  // Make match i the current one: selected in the text (without taking the cursor from this window), marked, and
  // scrolled to the middle of the pane.
  function show(i) {
    at = i; ended = null;
    const m = matches[i];
    if (m) {
      if (source.selectQuietly) source.selectQuietly(m.start, m.end);
      else source.setSelectionRange(m.start, m.end);
    }
    paint({ reveal: true });
    markResult();
    describe();
  }
  function go(back) {
    if (inVersions()) { searchVersions(); return; }
    search();
    if (!matches.length) { at = -1; ended = null; paint(); describe(); return; }
    const cur = matches[at];
    const onIt = cur && source.selectionStart === cur.start && source.selectionEnd === cur.end;
    const from = back ? (onIt ? cur.start : source.selectionStart) : (onIt ? cur.start + 1 : source.selectionStart);
    const i = nextMatch(matches, from, { back, wrap: wrap.input.checked });
    if (i < 0) { ended = back ? 'previous' : 'next'; paint(); describe(); announce(status.textContent); return; }
    show(i);
  }
  function searchVersions() {
    compile();
    if (!q.value) { status.textContent = 'Type a word or phrase to find.'; return; }
    if (compiled.error) return;
    status.textContent = 'Searching every version: the Versions panel lists what it finds.';
    versions(q.value, compiled);
  }
  // Find all in this text: every match listed under the status line, each one a button that goes to it.
  function listAll() {
    if (inVersions()) { searchVersions(); return; }
    search();
    results.replaceChildren();
    if (!matches.length) { results.hidden = true; at = -1; paint(); describe(); return; }
    const text = source.value;
    for (const row of matchLines(text, matches)) {
      const b = T('button', { type: 'button', class: 'di-fd-result', 'data-i': String(row.i) }, [
        T('span', { class: 'di-fd-line', text: 'Line ' + row.line }), document.createTextNode(' ' + row.before),
        T('mark', { text: row.match }), document.createTextNode(row.after)
      ]);
      results.append(T('li', {}, [b]));
    }
    results.hidden = false;
    at = -1; paint();
    status.textContent = findStatus({ query: q.value, count: matches.length, stopped }) + (matches.length > 500 ? ' The first 500 are listed.' : ' Choose one to go to it.');
  }
  function markResult() {
    for (const b of results.querySelectorAll('.di-fd-result')) b.setAttribute('aria-current', String(Number(b.dataset.i) === at));
  }
  results.addEventListener('click', e => {
    const b = e.target.closest('.di-fd-result');
    if (!b) return;
    if (!matches[Number(b.dataset.i)]) search();
    show(Number(b.dataset.i));
  });
  // Typing in Find searches as you type: the first match from the cursor becomes the current one.
  const again = () => {
    results.hidden = true; results.replaceChildren();
    if (inVersions()) { compile(); paint(); describe(); return; }
    search(); at = -1; ended = null;
    if (matches.length) { const i = nextMatch(matches, source.selectionStart); show(i); } else { paint(); describe(); }
  };
  q.addEventListener('input', again);
  for (const b of [matchCase, wholeWord, grep]) b.input.addEventListener('change', () => { keepOpts(); again(); });
  showAll.input.addEventListener('change', () => { keepOpts(); paint(); });
  wrap.input.addEventListener('change', () => { keepOpts(); ended = null; describe(); });
  function setScope() {
    const v = inVersions();
    for (const b of [prev, one, all, oneNext]) b.disabled = v;
    r.disabled = v;
    title.textContent = v ? 'Find in all versions' : inCopy() ? 'Find in this copy' : 'Find';
    again();
  }
  for (const radio of [scopeText, scopeAll, scopeCopy]) radio.addEventListener('change', setScope);
  next.addEventListener('click', () => go(false));
  prev.addEventListener('click', () => go(true));
  findAll.addEventListener('click', listAll);

  const refusal = m => `Not replaced: this match is inside ${RANGE_NAMES[m.inside.kind] || 'a marker'}, and replacing it could break it. Edit it with its form instead (⌘E or Ctrl+E in the text).`;
  // Replace the current match (when it is selected in the text); with `andFind`, then go to the next. If no match is
  // selected yet, the first press goes to the next match, so you see what would be replaced.
  function replaceOne(andFind) {
    search();
    if (compiled.error) return;
    const m = matches[at];
    if (!m || source.selectionStart !== m.start || source.selectionEnd !== m.end) { go(false); return; }
    if (m.inside?.protect) { status.textContent = refusal(m); if (andFind) go(false); return; }
    const res = replaceMatches(source.value, [m], r.value, ranges, { regex: compiled.regex });
    if (!res.replaced) { status.textContent = replaceSummary(res, q.value); return; }
    replace(res.start, res.end, res.insert);
    const after = res.start + res.insert.length;
    search(); at = -1;
    if (andFind && matches.length) {
      const i = nextMatch(matches, after, { wrap: wrap.input.checked });
      if (i >= 0) show(i); else { ended = 'next'; paint(); describe(); }
    } else {
      if (source.selectQuietly) source.selectQuietly(res.start, after); else source.setSelectionRange(res.start, after);
      paint(); describe();
    }
    status.textContent = 'Replaced one. ' + status.textContent;
  }
  one.addEventListener('click', () => replaceOne(false));
  oneNext.addEventListener('click', () => replaceOne(true));
  all.addEventListener('click', () => {
    search();
    if (compiled.error) return;
    if (!matches.length) { describe(); return; }
    if (stopped) { status.textContent = 'Not replaced: the pattern took too long to find every match (over 200 ms), so Replace all would miss some. Try a simpler pattern.'; return; }
    const res = replaceMatches(source.value, matches, r.value, ranges, { regex: compiled.regex });
    if (res.replaced) replace(res.start, res.end, res.insert);
    const msg = replaceSummary(res, q.value);
    search(); at = -1; paint();
    status.textContent = msg;
    announce(msg);
  });

  // The text changed while the window is open (you wrote, or Undo): find again, keeping the window where it is.
  let retime = null;
  source.addEventListener('input', () => {
    if (element.hidden || inVersions() || !q.value) return;
    clearTimeout(retime);
    retime = setTimeout(() => {
      const cur = matches[at];
      search();
      at = cur ? matches.findIndex(m => m.start === cur.start && m.end === cur.end) : -1;
      paint(); describe();
    }, 150);
  });
  // The preview is drawn again after a pause: mark it again.
  let previewWatch = null;
  if (preview && typeof MutationObserver === 'function') {
    let pending = false;
    previewWatch = new MutationObserver(() => {
      if (pending || element.hidden || !showAll.input.checked || !compiled?.re || inVersions()) return;
      pending = true;
      requestAnimationFrame(() => { pending = false; if (!element.hidden && compiled?.re) inPreview?.set(compiled.re); });
    });
    previewWatch.observe(preview, { childList: true, subtree: true, characterData: true });
  }

  function hide() {
    if (element.hidden) return;
    element.hidden = true;
    layer?.clear(); source.clearFind?.(); inPreview?.clear();
    const m = matches[at];
    source.focus();
    if (m && m.end <= source.value.length) source.setSelectionRange(m.start, m.end);
  }
  close.addEventListener('click', hide);
  // Option (Alt)+Enter puts a new line in a box; Enter alone is Next (in Find) or Replace & find (in Replace).
  const newline = t => { const a = t.selectionStart, b = t.selectionEnd; t.setRangeText('\n', a, b, 'end'); t.dispatchEvent(new Event('input', { bubbles: true })); };
  element.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); hide(); return; }
    const mod = e.ctrlKey || e.metaKey;
    if (e.key === 'Enter' && (e.target === q || e.target === r)) {
      e.preventDefault();
      if (e.altKey) { newline(e.target); return; }
      if (mod) return;
      if (e.target === q) go(e.shiftKey); else if (!r.disabled) replaceOne(true);
      return;
    }
    if (mod && !e.altKey && (e.key || '').toLowerCase() === 'g') { e.preventDefault(); go(e.shiftKey); return; }
    if (mod && !e.altKey && !e.shiftKey && (e.key || '').toLowerCase() === 'f') { e.preventDefault(); q.focus(); q.select(); }
  });

  return {
    element,
    /** Take it down (editor.destroy()): its marks, and its watch on the preview. */
    destroy() { layer?.clear(); inPreview?.clear(); previewWatch?.disconnect(); previewWatch = null; },
    get open() { return !element.hidden; },
    get scope() { return inVersions() ? 'versions' : inCopy() ? 'copy' : 'text'; },
    /** The window's place (for tests and the console). */
    get position() { return place.position; },
    /**
     * Open the window, for this text or (with `scope: 'versions'`) all versions: the selection (up to 1000
     * characters) becomes the search, and the cursor goes to the Find box.
     */
    show({ scope: want = 'text' } = {}) {
      const sel = source.value.slice(source.selectionStart, source.selectionEnd);
      if (sel && sel.length <= 1000) q.value = sel;
      if (versions || copy) { scopeAll.checked = !!versions && want === 'versions'; scopeCopy.checked = !!copy && want === 'copy'; scopeText.checked = !scopeAll.checked && !scopeCopy.checked; }
      const opening = element.hidden;
      element.hidden = false;
      if (opening) { sized.fit(); place.place(); }
      setScope();
      q.focus(); q.select();
      if (!inVersions()) {
        const i = matches.findIndex(m => m.start === source.selectionStart && m.end === source.selectionEnd);
        if (i >= 0) show(i);
      }
    },
    hide,
    /** ⌘G and ⇧⌘G from the text: the next (or previous) match, or open the window when there's nothing to find. */
    next(back = false) {
      if (!q.value || (element.hidden && inVersions())) { this.show(); return; }
      if (!element.hidden) { go(back); return; }
      // The window is closed: go to the match in the text (which has the cursor), and say where it is.
      search();
      if (compiled.error || !matches.length) { announce(findStatus({ query: q.value, error: compiled.error, count: 0 })); return; }
      const i = nextMatch(matches, back ? source.selectionStart : source.selectionEnd, { back, wrap: wrap.input.checked });
      if (i < 0) { announce(findStatus({ query: q.value, count: matches.length, ended: back ? 'previous' : 'next' })); return; }
      at = i;
      source.setSelectionRange(matches[i].start, matches[i].end);
      announce(findStatus({ query: q.value, count: matches.length, at: i }));
    }
  };
}
