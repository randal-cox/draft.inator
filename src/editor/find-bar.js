// draft.inator: Find (Edit → Find…, ⌘F), one small bar at the top of the text pane, for the text and for all of its
// versions. In "This text": find and replace, with Next and Previous, Match case, Whole word, and Regular expression
// (".*"; `$1` groups in the replacement); Replace, and Replace all as one Undo step. A match inside a marker or maths
// is found (in Tidy view, in the marker's text behind its chip, and the bar says so), but a replace never touches one.
// In "All versions" (Edit → Find in versions… opens the bar there): the same query and options search every version,
// and the Versions panel lists what it found. The pure parts are in edit-menu.js. Plain browser JavaScript; no inline
// handlers.
import { compileFind, searchText, placeMatches, nextMatch, replaceMatches, replaceSummary, RANGE_NAMES } from './edit-menu.js';

let uid = 0;

/**
 * @param {object} p
 * @param {Function} p.el  The editor's element maker.
 * @param {object} p.source  The text pane (a <textarea>, or Tidy view's stand-in for one).
 * @param {(start: number, end: number, text: string) => void} p.replace  Puts text in as one Undo step.
 * @param {(text: string) => Array<{ from, to, kind, protect? }>} p.ranges  Markers and maths (`protect`), and other
 *   stretches shown as chips in Tidy view (tables), in a text.
 * @param {() => boolean} [p.tidyOn]  Whether Tidy view shows chips now.
 * @param {(msg: string) => void} [p.announce]
 * @param {((query: string, compiled: object) => void) | null} [p.versions]  Searches every version (the editor opens
 *   the Versions panel); null leaves out the scope switch.
 */
export function createFindBar({ el, source, replace, ranges, tidyOn = () => false, announce = () => {}, versions = null }) {
  const id = 'di-find-' + ++uid;
  const q = el('input', { type: 'search', id: id + '-q', class: 'di-find-q', autocomplete: 'off', spellcheck: 'false', 'aria-describedby': id + '-s ' + id + '-e' });
  const r = el('input', { type: 'text', id: id + '-r', class: 'di-find-r', autocomplete: 'off', spellcheck: 'false' });
  const box = (key, label, title) => {
    const input = el('input', { type: 'checkbox', id: id + '-' + key });
    return { input, label: el('label', { class: 'di-find-opt', for: input.id, ...(title && { title }) }, [input, document.createTextNode(' ' + label)]) };
  };
  const matchCase = box('c', 'Match case'), wholeWord = box('w', 'Whole word'), regex = box('x', '.* Regular expression', 'A JavaScript regular expression, matched a line at a time, as grep does; $1 in Replace with puts back a group');
  const scopeText = el('input', { type: 'radio', name: id + '-scope', id: id + '-st', value: 'text', checked: true });
  const scopeAll = el('input', { type: 'radio', name: id + '-scope', id: id + '-sa', value: 'versions' });
  const scope = versions && el('div', { class: 'di-find-scope', role: 'radiogroup', 'aria-label': 'Where to find' }, [
    el('label', { for: scopeText.id }, [scopeText, document.createTextNode(' This text')]),
    el('label', { for: scopeAll.id }, [scopeAll, document.createTextNode(' All versions')])
  ]);
  const prev = el('button', { type: 'button', class: 'di-quiet', text: 'Previous', title: 'Previous match (Shift+Enter)' });
  const next = el('button', { type: 'button', class: 'di-quiet', text: 'Next', title: 'Next match (Enter)' });
  const findAll = el('button', { type: 'button', class: 'di-quiet', text: 'Find in all versions', hidden: true });
  const one = el('button', { type: 'button', class: 'di-quiet', text: 'Replace' });
  const all = el('button', { type: 'button', class: 'di-quiet', text: 'Replace all' });
  const close = el('button', { type: 'button', class: 'di-quiet', text: 'Close', 'aria-label': 'Close Find' });
  const error = el('p', { class: 'di-find-error', id: id + '-e', hidden: true });
  const status = el('p', { class: 'di-find-status', id: id + '-s', role: 'status', 'aria-live': 'polite' });
  const replaceRow = el('div', { class: 'di-find-row' }, [el('label', { for: r.id, text: 'Replace with' }), r, one, all]);
  const element = el('div', { class: 'di-find', role: 'search', 'aria-label': 'Find', hidden: true }, [
    el('div', { class: 'di-find-row' }, [el('label', { for: q.id, text: 'Find' }), q, prev, next, findAll, close]),
    el('div', { class: 'di-find-row' }, [scope, matchCase.label, wholeWord.label, regex.label].filter(Boolean)),
    replaceRow, error, status
  ]);
  let matches = [], at = -1, compiled = null, stopped = false;
  const inVersions = () => !!versions && scopeAll.checked;
  const opts = () => ({ matchCase: matchCase.input.checked, wholeWord: wholeWord.input.checked, regex: regex.input.checked });

  // Compile the query; a pattern that isn't valid (or would be slow) is said under the box, not searched.
  function compile() {
    compiled = compileFind(q.value, opts());
    error.hidden = !compiled.error; error.textContent = compiled.error || '';
    if (compiled.error) q.setAttribute('aria-invalid', 'true'); else q.removeAttribute('aria-invalid');
    return compiled;
  }
  function search() {
    compile();
    const text = source.value;
    const found = searchText(text, compiled);
    stopped = found.stopped;
    matches = placeMatches(found.matches, compiled.re ? ranges(text) : []);
    return matches;
  }
  function where(m) {
    if (!m?.inside) return '';
    const name = RANGE_NAMES[m.inside.kind] || 'a marker';
    return tidyOn() ? ` · inside ${name}, shown as a chip: the match is in its marker text` : ` · inside ${name}`;
  }
  const slowNote = () => (stopped ? ' The pattern took too long and was stopped part way (over 200 ms): later matches aren’t counted. Try a simpler pattern.' : '');
  function describe() {
    if (!q.value || compiled?.error) { status.textContent = ''; return; }
    if (inVersions()) { status.textContent = 'Enter, or Find in all versions, searches every version; the Versions panel lists them.'; return; }
    if (!matches.length) { status.textContent = `No matches for “${q.value}”.` + slowNote(); return; }
    status.textContent = (at < 0 ? `${matches.length} match${matches.length === 1 ? '' : 'es'}.` : `Match ${at + 1} of ${matches.length}${where(matches[at])}.`) + slowNote();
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
    if (inVersions()) { searchVersions(); return; }
    search();
    if (!matches.length) { at = -1; describe(); return; }
    const cur = matches[at];
    const onIt = cur && source.selectionStart === cur.start && source.selectionEnd === cur.end;
    show(nextMatch(matches, onIt && !back ? cur.start + 1 : source.selectionStart, { back }));
  }
  function searchVersions() {
    compile();
    if (!q.value) { status.textContent = 'Type a word or phrase to find.'; return; }
    if (compiled.error) return;
    status.textContent = 'Searching every version: the Versions panel lists what it finds.';
    versions(q.value, compiled);
  }
  const again = () => {
    if (inVersions()) { compile(); describe(); return; }
    search(); at = -1;
    if (matches.length) show(nextMatch(matches, source.selectionStart)); else describe();
  };
  q.addEventListener('input', again);
  for (const b of [matchCase, wholeWord, regex]) b.input.addEventListener('change', again);
  function setScope() {
    const v = inVersions();
    replaceRow.hidden = v; prev.hidden = v; next.hidden = v; findAll.hidden = !v;
    element.setAttribute('aria-label', v ? 'Find in all versions' : 'Find and replace in the text');
    again();
  }
  for (const radio of [scopeText, scopeAll]) radio.addEventListener('change', setScope);
  next.addEventListener('click', () => go(false));
  prev.addEventListener('click', () => go(true));
  findAll.addEventListener('click', searchVersions);

  const refusal = m => `Not replaced: this match is inside ${RANGE_NAMES[m.inside.kind] || 'a marker'}, and replacing it could break it. Edit it with its form instead (⌘E or Ctrl+E in the text).`;
  one.addEventListener('click', () => {
    search();
    if (compiled.error) return;
    const m = matches[at];
    // The selected match, or else the next one: Replace first shows what it would replace.
    if (!m || source.selectionStart !== m.start || source.selectionEnd !== m.end) { go(false); return; }
    if (m.inside?.protect) { status.textContent = refusal(m); return; }
    const res = replaceMatches(source.value, [m], r.value, ranges, { regex: compiled.regex });
    if (!res.replaced) { status.textContent = replaceSummary(res, q.value); return; }
    replace(res.start, res.end, res.insert);
    const after = res.start + res.insert.length;
    search(); at = -1;
    if (matches.length) show(nextMatch(matches, after)); else describe();
    status.textContent = 'Replaced one. ' + status.textContent;
    q.focus();
  });
  all.addEventListener('click', () => {
    search();
    if (compiled.error) return;
    if (!matches.length) { describe(); return; }
    if (stopped) { status.textContent = 'Not replaced: the pattern took too long to find every match (over 200 ms), so Replace all would miss some. Try a simpler pattern.'; return; }
    const res = replaceMatches(source.value, matches, r.value, ranges, { regex: compiled.regex });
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
    if (m && m.end <= source.value.length) source.setSelectionRange(m.start, m.end);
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
    get scope() { return inVersions() ? 'versions' : 'text'; },
    /**
     * Open the bar, in this text or (with `scope: 'versions'`) all versions: the selection (one line, short) becomes
     * the search; the cursor goes to the Find box.
     */
    show({ scope: want = 'text' } = {}) {
      const sel = source.value.slice(source.selectionStart, source.selectionEnd);
      if (sel && sel.length <= 200 && !sel.includes('\n')) q.value = sel;
      if (versions) { scopeAll.checked = want === 'versions'; scopeText.checked = !scopeAll.checked; }
      element.hidden = false;
      setScope();
      q.focus(); q.select();
      if (!inVersions()) { at = matches.findIndex(m => m.start === source.selectionStart && m.end === source.selectionEnd); describe(); }
    },
    hide,
    /** ⌘G and ⇧⌘G from the text. */
    next(back = false) { if (q.value && !element.hidden) go(back); else this.show(); }
  };
}
