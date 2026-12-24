// draft.inator: Edit → Find… (⌘F), a small bar at the top of the text pane: find and replace in the text, with Next
// and Previous, Match case, and Whole word; Replace, and Replace all as one Undo step. A match inside a marker or
// maths is found (in Tidy view, in the marker's text behind its chip, and the bar says so), but a replace never touches
// one. The pure parts are in edit-menu.js. Plain browser JavaScript; no inline handlers.
import { findAll, placeMatches, nextMatch, replaceMatches, replaceSummary, RANGE_NAMES } from './edit-menu.js';

let uid = 0;

/**
 * @param {object} p
 * @param {Function} p.el  The editor's element maker.
 * @param {object} p.source  The text pane (a <textarea>, or Tidy view's stand-in for one).
 * @param {(start: number, end: number, text: string) => void} p.replace  Puts text in as one Undo step.
 * @param {(text: string) => Array<{ from, to, kind, protect? }>} p.ranges  Markers and maths (`protect`), and other
 *   stretches shown as chips in Tidy view (tables), in a text.
 * @param {() => boolean} p.tidyOn  Whether Tidy view shows chips now.
 * @param {(msg: string) => void} p.announce
 */
export function createFindBar({ el, source, replace, ranges, tidyOn = () => false, announce = () => {} }) {
  const id = 'di-find-' + ++uid;
  const q = el('input', { type: 'search', id: id + '-q', class: 'di-find-q', autocomplete: 'off', spellcheck: 'false', 'aria-describedby': id + '-s' });
  const r = el('input', { type: 'text', id: id + '-r', class: 'di-find-r', autocomplete: 'off', spellcheck: 'false' });
  const matchCase = el('input', { type: 'checkbox', id: id + '-c' });
  const wholeWord = el('input', { type: 'checkbox', id: id + '-w' });
  const prev = el('button', { type: 'button', class: 'di-quiet', text: 'Previous', title: 'Previous match (Shift+Enter)' });
  const next = el('button', { type: 'button', class: 'di-quiet', text: 'Next', title: 'Next match (Enter)' });
  const one = el('button', { type: 'button', class: 'di-quiet', text: 'Replace' });
  const all = el('button', { type: 'button', class: 'di-quiet', text: 'Replace all' });
  const close = el('button', { type: 'button', class: 'di-quiet', text: 'Close', 'aria-label': 'Close Find' });
  const status = el('p', { class: 'di-find-status', id: id + '-s', role: 'status', 'aria-live': 'polite' });
  const element = el('div', { class: 'di-find', role: 'search', 'aria-label': 'Find and replace in the text', hidden: true }, [
    el('div', { class: 'di-find-row' }, [el('label', { for: q.id, text: 'Find' }), q, prev, next,
      el('label', { class: 'di-find-opt', for: matchCase.id }, [matchCase, document.createTextNode(' Match case')]),
      el('label', { class: 'di-find-opt', for: wholeWord.id }, [wholeWord, document.createTextNode(' Whole word')]), close]),
    el('div', { class: 'di-find-row' }, [el('label', { for: r.id, text: 'Replace with' }), r, one, all]),
    status
  ]);
  let matches = [], at = -1;
  const opts = () => ({ matchCase: matchCase.checked, wholeWord: wholeWord.checked });

  function search() {
    const text = source.value;
    matches = placeMatches(findAll(text, q.value, opts()), q.value ? ranges(text) : []);
    return matches;
  }
  function where(m) {
    if (!m?.inside) return '';
    const name = RANGE_NAMES[m.inside.kind] || 'a marker';
    if (tidyOn()) return ` · inside ${name}, shown as a chip: the match is in its marker text`;
    return ` · inside ${name}`;
  }
  function describe() {
    if (!q.value) { status.textContent = ''; return; }
    if (!matches.length) { status.textContent = `No matches for “${q.value}”.`; return; }
    status.textContent = at < 0 ? `${matches.length} match${matches.length === 1 ? '' : 'es'}.` : `Match ${at + 1} of ${matches.length}${where(matches[at])}.`;
  }
  // Show a match: select it in the text (scrolled into view), keeping the cursor in the bar.
  function show(i) {
    at = i;
    const m = matches[i];
    if (!m) { describe(); return; }
    const back = document.activeElement;
    source.focus();
    source.setSelectionRange(m.start, m.end);
    if (back && element.contains(back)) back.focus();
    describe();
  }
  function go(back) {
    search();
    if (!matches.length) { at = -1; describe(); return; }
    const cur = matches[at];
    const from = cur && source.selectionStart === cur.start && source.selectionEnd === cur.end ? (back ? cur.start : cur.start + 1) : (back ? source.selectionStart : source.selectionStart);
    show(nextMatch(matches, from, { back }));
  }
  q.addEventListener('input', () => { search(); at = -1; if (matches.length) show(nextMatch(matches, source.selectionStart)); else describe(); });
  for (const box of [matchCase, wholeWord]) box.addEventListener('change', () => { search(); at = -1; if (matches.length) show(nextMatch(matches, source.selectionStart)); else describe(); });
  next.addEventListener('click', () => go(false));
  prev.addEventListener('click', () => go(true));

  one.addEventListener('click', () => {
    search();
    let m = matches[at];
    // The selected match, or else the next one: Replace first shows what it would replace.
    if (!m || source.selectionStart !== m.start || source.selectionEnd !== m.end) { go(false); return; }
    if (m.inside?.protect) {
      status.textContent = `Not replaced: this match is inside ${RANGE_NAMES[m.inside.kind] || 'a marker'}, and replacing it could break it. Edit it with its form instead (⌘E or Ctrl+E in the text).`;
      return;
    }
    const res = replaceMatches(source.value, [m], r.value, ranges);
    if (!res.replaced) { status.textContent = replaceSummary(res, q.value); return; }
    replace(res.start, res.end, res.insert);
    const after = res.start + res.insert.length;
    search();
    at = -1;
    if (matches.length) show(nextMatch(matches, after)); else describe();
    status.textContent = `Replaced one. ` + status.textContent;
    q.focus();
  });
  all.addEventListener('click', () => {
    search();
    if (!matches.length) { describe(); return; }
    const res = replaceMatches(source.value, matches, r.value, ranges);
    if (res.replaced) replace(res.start, res.end, res.insert);
    const msg = replaceSummary(res, q.value);
    search(); at = -1;
    status.textContent = msg;
    announce(msg);
    q.focus();
  });

  function hide() {
    element.hidden = true;
    const m = matches[at];
    source.focus();
    if (m && source.value.slice(m.start, m.end).length === m.end - m.start) source.setSelectionRange(m.start, m.end);
  }
  close.addEventListener('click', hide);
  element.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); hide(); return; }
    const mod = e.ctrlKey || e.metaKey;
    if (e.key === 'Enter' && e.target === q) { e.preventDefault(); go(e.shiftKey); return; }
    if (e.key === 'Enter' && e.target === r && !mod) { e.preventDefault(); one.click(); return; }
    if (mod && !e.altKey && (e.key || '').toLowerCase() === 'g') { e.preventDefault(); go(e.shiftKey); return; }
    if (mod && !e.altKey && !e.shiftKey && (e.key || '').toLowerCase() === 'f') { e.preventDefault(); q.focus(); q.select(); }
  });

  return {
    element,
    get open() { return !element.hidden; },
    /** Open the bar: the selection (one line, short) becomes the search; the cursor goes to the Find box. */
    show() {
      const sel = source.value.slice(source.selectionStart, source.selectionEnd);
      if (sel && sel.length <= 200 && !sel.includes('\n')) q.value = sel;
      element.hidden = false;
      q.focus(); q.select();
      search(); at = -1;
      const i = matches.findIndex(m => m.start === source.selectionStart && m.end === source.selectionEnd);
      at = i; describe();
    },
    hide,
    /** ⌘G and ⇧⌘G from the text. */
    next(back = false) { if (q.value) go(back); else this.show(); }
  };
}
