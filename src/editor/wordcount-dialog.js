// draft.inator: Tools → Word count…, the dialog. Words, characters (with and without spaces), and paragraphs, for the
// whole text and for the selection if there is one; then words in each part, saying which parts count (the document's
// settings, in File → Document settings…); then citations, maths, and code, and the limit. The counting is
// wordcount.js's, the same the status line uses, so the two always agree. Real tables with headers, a heading, keyboard
// order, Escape to close; no inline handlers, no inline styles.
import { formatCount as f } from './wordcount.js';

let uid = 0;

/**
 * Open the dialog.
 * @param {object} bridge
 * @param {Function} bridge.el  The editor's element maker.
 * @param {HTMLElement} bridge.root  Where the dialog goes.
 * @param {() => object} bridge.count  wordCount's result now (with `selection` when there is one).
 * @param {(() => void)|null} [bridge.openSettings]  Open File → Document settings… (null when the host took it out).
 * @param {() => void} [bridge.focus]  Where focus goes after, when the opener is gone.
 */
export function openWordCount(bridge) {
  const { el } = bridge;
  const opener = document.activeElement;
  const r = bridge.count();
  const sel = r.selection;
  const id = 'di-wc-' + (++uid);
  const title = el('h2', { id: id + '-t', text: 'Word count' });
  const th = (text, scope = 'col') => el('th', { scope, text });
  const td = text => el('td', { text });
  const cols = sel ? ['', 'Document', 'Selection'] : ['', 'Document'];
  const row = (label, k) => el('tr', {}, [th(label, 'row'), td(f(r[k])), sel && td(f(sel[k]))].filter(Boolean));
  const summary = el('table', { class: 'di-wc-table di-wc-summary' }, [
    el('caption', { text: sel ? 'What counts, in the document and in the selection' : 'What counts' }),
    el('thead', {}, [el('tr', {}, cols.map((c, i) => (i ? th(c) : el('td', {}))))]),
    el('tbody', {}, [row('Words', 'words'), row('Characters (with spaces)', 'characters'), row('Characters (no spaces)', 'charactersNoSpaces'), row('Paragraphs', 'paragraphs')])
  ]);
  const shown = r.parts.filter(p => p.words || p.counts || (sel && sel.parts.find(x => x.id === p.id).words));
  const byPart = el('table', { class: 'di-wc-table di-wc-parts' }, [
    el('caption', { text: 'Words in each part' }),
    el('thead', {}, [el('tr', {}, [th('Part'), th('Counts?'), th('Document'), sel && th('Selection')].filter(Boolean))]),
    el('tbody', {}, shown.map(p => el('tr', { class: p.counts ? '' : 'di-wc-off' }, [th(p.label, 'row'), td(p.counts ? 'Yes' : 'No'), td(f(p.words)),
      sel && td(f(sel.parts.find(x => x.id === p.id).words))].filter(Boolean))))
  ]);
  const c = r.citations, m = r.maths;
  const notes = [
    c.count ? `${f(c.count)} citation${c.count === 1 ? '' : 's'} (${f(c.words)} cue word${c.words === 1 ? '' : 's'}): ${c.counted ? 'counted, in the part each is in' : 'not counted'}.` : '',
    m.inline ? `${f(m.inline)} piece${m.inline === 1 ? '' : 's'} of maths in a sentence: one word each.` : '',
    m.displayed ? `${f(m.displayed)} displayed equation${m.displayed === 1 ? '' : 's'}: not counted.` : '',
    r.code ? `Code (${f(r.code)} block${r.code === 1 ? '' : 's'} or span${r.code === 1 ? '' : 's'}): not counted.` : '',
    'Front matter is never counted.'
  ].filter(Boolean);
  const limit = r.limit
    ? el('p', { class: 'di-wc-limit' + (r.over ? ' di-wc-over' : ''), role: r.over ? 'alert' : null,
      text: r.over ? `Over the limit of ${f(r.limit)} words by ${f(r.over)}.` : `Limit: ${f(r.limit)} words; ${f(r.limit - r.words)} to go.` })
    : null;
  const close = el('button', { type: 'submit', class: 'di-primary', text: 'Close' });
  const settings = bridge.openSettings && el('button', { type: 'button', class: 'di-quiet', text: 'Change what counts…' });
  const form = el('form', { method: 'dialog', class: 'di-wc-form' }, [
    title,
    el('p', { class: 'di-hint', text: sel ? 'For the whole text, and for what’s selected.' : 'For the whole text. Select some text first to count it too.' }),
    limit, summary, byPart,
    el('ul', { class: 'di-wc-notes' }, notes.map(t => el('li', { text: t }))),
    el('div', { class: 'di-actions' }, [settings, close].filter(Boolean))
  ].filter(Boolean));
  const dialog = el('dialog', { class: 'di-dialog di-wc-dialog', 'aria-labelledby': title.id }, [form]);

  let closed = false;
  function done(then) {
    if (closed) return;
    closed = true;
    dialog.close(); dialog.remove();
    if (then) { then(); return; }
    if (opener && opener.isConnected && typeof opener.focus === 'function' && !opener.closest('.di-menu')) opener.focus();
    else bridge.focus?.();
  }
  form.addEventListener('submit', e => { e.preventDefault(); done(); });
  dialog.addEventListener('cancel', e => { e.preventDefault(); done(); });
  if (settings) settings.addEventListener('click', () => done(bridge.openSettings));
  bridge.root.append(dialog);
  dialog.showModal();
  close.focus();
  return dialog;
}
