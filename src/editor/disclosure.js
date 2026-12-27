// draft.inator: the editor's shared disclosure, for settings a writer rarely changes. A <details> (a keyboard and a
// screen reader open it like a button) whose summary is its label and, while closed, a one-line summary of what it
// holds ("Sections at ## · “Eq.” · “.” after the number"). Its open or closed state is remembered for the session
// (sessionStorage), per key, so a writer who opens "More numbering options" finds it open next time. Closed by default.
// No inline handlers or styles (the host's Content Security Policy is strict); the look is .di-disclosure in editor.css.

/** Where the open or closed states are kept for the session (sessionStorage), one object for every disclosure. */
export const DISCLOSURE_KEY = 'draft.inator:disclosures';

const storeOf = store => (store === undefined ? globalThis.sessionStorage : store);

/** Every remembered state, `{ key: true|false }`. Never throws (private mode, no storage: `{}`). */
export function readDisclosures(store) {
  try {
    const v = JSON.parse(storeOf(store)?.getItem(DISCLOSURE_KEY) || '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch { return {}; }
}

/** Remember one disclosure's state for the session. Never throws. */
export function rememberDisclosure(key, open, store) {
  try { storeOf(store)?.setItem(DISCLOSURE_KEY, JSON.stringify({ ...readDisclosures(store), [key]: !!open })); } catch { /* not remembered */ }
}

/**
 * A disclosure: `<details class="di-disclosure">` with its label and a summary shown while closed.
 * @param {Function} el  The editor's element maker.
 * @param {{ key: string, label: string, summary?: string, kids?: Node[], store?: Storage|null, open?: boolean }} o
 *   `key` names its remembered state; `open` is the state when nothing is remembered (default closed).
 * @returns {HTMLDetailsElement & { setSummary: (text: string) => void }}
 */
export function makeDisclosure(el, { key, label, summary = '', kids = [], store, open = false }) {
  const remembered = readDisclosures(store)[key];
  const peek = el('span', { class: 'di-disclosure-sum', text: summary });
  const d = el('details', { class: 'di-disclosure', 'data-key': key, open: remembered === undefined ? open : remembered === true }, [
    el('summary', {}, [el('span', { class: 'di-disclosure-label', text: label }), peek]),
    el('div', { class: 'di-disclosure-body' }, kids)
  ]);
  d.addEventListener('toggle', () => rememberDisclosure(key, d.open, store));
  d.setSummary = text => { peek.textContent = text; };
  return d;
}
