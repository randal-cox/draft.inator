// draft.inator: Tools → Count…, the dialog (Word count… until Randal's second look). Always shown: the limit, then
// words, characters (with and without spaces), and paragraphs, and the things counted (figures, tables, equations,
// citations, footnotes, and cross-references, as the preview numbers them), each with the editor's icon for it, for
// the whole text and, under column headers "Whole text" and "Selection", for the selection if there is one. Folded
// away in two disclosures (<details>, which a keyboard and a screen reader open like a button): What counts (words in
// each part, which parts count, and the rules) and Notes (citations, maths, and code). Whether each is open is
// remembered in this browser. The counting is wordcount.js's, the same the status line uses, so the two always agree.
// Real tables with headers, a heading, keyboard order, Escape to close; no inline handlers, no inline styles. Icons are
// aria-hidden: each row's name is its text.
import { formatCount as f, THINGS, PARTS } from './wordcount.js';

let uid = 0;

/** Where the disclosures' open or closed state is kept, in this browser (localStorage). */
export const OPEN_KEY = 'draft.inator:word-count:open';
function remembered() {
  try { const v = JSON.parse(globalThis.localStorage?.getItem(OPEN_KEY) || '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; }
}
function remember(id, open) {
  try { globalThis.localStorage?.setItem(OPEN_KEY, JSON.stringify({ ...remembered(), [id]: !!open })); } catch { /* private mode: not remembered */ }
}

const plural = (n, one, many = one + 's') => `${f(n)} ${n === 1 ? one : many}`;

/**
 * How one thing reads in the dialog: "2 (numbered 2)", "5 (3 works)", "4 (1 to a missing label)".
 * @param {string} id  A THINGS id.
 * @param {object} t  wordCount's `things[id]`.
 * @returns {string}
 */
export function thingText(id, t) {
  const n = t?.count || 0;
  if (!n) return '0';
  if (id === 'figures' || id === 'tables' || id === 'equations') return `${f(n)} (numbered ${f(t.numbered || 0)})`;
  if (id === 'citations') return `${f(n)} (${plural(t.works || 0, 'work')})`;
  if (id === 'crossrefs' && t.missing) return `${f(n)} (${f(t.missing)} to a missing label)`;
  return f(n);
}

/** The editor's icon for each row of the dialog (its ICONS in editor.js): the same as in the Insert menu where there is one. */
export const ROW_ICONS = {
  words: 'words', characters: 'characters', charactersNoSpaces: 'characters', paragraphs: 'paragraphs',
  figures: 'figure', tables: 'table', equations: 'equation', citations: 'citation', footnotes: 'footnote', crossrefs: 'reference'
};

/**
 * The column headers of the dialog's two tables: none for the whole text alone (just the numbers, each row named),
 * "Whole text" and "Selection" when text is selected.
 * @param {boolean} selected
 * @returns {string[]|null}
 */
export const countColumns = selected => (selected ? ['Whole text', 'Selection'] : null);

/**
 * Open the dialog.
 * @param {object} bridge
 * @param {Function} bridge.el  The editor's element maker.
 * @param {HTMLElement} bridge.root  Where the dialog goes.
 * @param {(name: string) => Element} [bridge.icon]  The editor's icon maker (aria-hidden SVG); no icons without it.
 * @param {() => object} bridge.count  wordCount's result now (with `selection` when there is one).
 * @param {(() => void)|null} [bridge.openSettings]  Open File → Document settings… (null when the host took it out).
 * @param {() => void} [bridge.focus]  Where focus goes after, when the opener is gone.
 */
export function openCount(bridge) {
  const { el } = bridge;
  const opener = document.activeElement;
  const r = bridge.count();
  const sel = r.selection;
  const id = 'di-wc-' + (++uid);
  const title = el('h2', { id: id + '-t', text: 'Count' });
  const th = (text, scope = 'col') => el('th', { scope, text });
  const td = text => el('td', { text });
  // Column headers only when there are two columns to tell apart: the whole text alone is just the numbers.
  const columns = countColumns(!!sel);
  const head = () => columns && el('thead', { class: 'di-wc-head' }, [el('tr', {}, [el('td', {}), ...columns.map(c => th(c))])]);
  // A row's name, with the editor's icon for it (hidden from a screen reader, which reads the name).
  const named = (label, k) => el('th', { scope: 'row' }, [el('span', { class: 'di-wc-name' }, [
    bridge.icon && ROW_ICONS[k] && (i => (i.setAttribute('class', 'di-icon di-wc-icon'), i))(bridge.icon(ROW_ICONS[k])),
    el('span', { text: label })
  ].filter(Boolean))]);

  // Always shown: the headline numbers.
  const row = (label, k) => el('tr', {}, [named(label, k), td(f(r[k])), sel && td(f(sel[k]))].filter(Boolean));
  const summary = el('table', { class: 'di-wc-table di-wc-summary' + (sel ? ' di-wc-two' : '') }, [
    el('caption', { text: 'Text' }),
    head(),
    el('tbody', {}, [row('Words', 'words'), row('Characters (with spaces)', 'characters'), row('Characters (no spaces)', 'charactersNoSpaces'), row('Paragraphs', 'paragraphs')])
  ].filter(Boolean));
  const things = el('table', { class: 'di-wc-table di-wc-things' + (sel ? ' di-wc-two' : '') }, [
    el('caption', { text: 'Things in it' }),
    head(),
    el('tbody', {}, THINGS.map(t => el('tr', {}, [named(t.label, t.id), td(thingText(t.id, r.things[t.id])), sel && td(thingText(t.id, sel.things[t.id]))].filter(Boolean))))
  ].filter(Boolean));

  // What counts: the words in each part, and the rules.
  const shown = r.parts.filter(p => p.words || p.counts || (sel && sel.parts.find(x => x.id === p.id).words));
  const byPart = el('table', { class: 'di-wc-table di-wc-parts' }, [
    el('caption', { text: 'Words in each part' }),
    el('thead', { class: 'di-wc-head' }, [el('tr', {}, [th('Part'), th('Counts?'), th(sel ? 'Whole text' : 'Words'), sel && th('Selection')].filter(Boolean))]),
    el('tbody', {}, shown.map(p => el('tr', { class: p.counts ? '' : 'di-wc-off' }, [th(p.label, 'row'), td(p.counts ? 'Yes' : 'No'), td(f(p.words)),
      sel && td(f(sel.parts.find(x => x.id === p.id).words))].filter(Boolean))))
  ]);
  const counted = r.parts.filter(p => p.counts).map(p => p.label);
  const rules = [
    ...PARTS.filter(p => p.hint && shown.some(s => s.id === p.id)).map(p => `${p.label}: ${p.hint}`),
    `Citations: ${r.citations.counted ? 'counted as their cue words (prefix, cue, and page), in the part each is in' : 'not counted as words'}.`,
    'Inline maths is one word; a cross-reference counts as it reads (“Figure 2” is two words); a web address is one word.',
    'Never counted: front matter, code, displayed maths, alt text and credits, link addresses, footnote marks, and markers on a line of their own.'
  ];

  // Notes: citations, maths, and code.
  const c = r.citations, m = r.maths;
  const notes = [
    c.count ? `${plural(c.count, 'citation')} (${plural(c.words, 'cue word')}): ${c.counted ? 'counted, in the part each is in' : 'not counted'}.` : '',
    'Citations in a figure’s caption or a table’s title or caption are counted with the rest, here and in the status line.',
    m.inline ? `${plural(m.inline, 'piece')} of maths in a sentence: one word each.` : '',
    m.displayed ? `${plural(m.displayed, 'displayed equation')}: not counted as words.` : '',
    r.code ? `Code (${f(r.code)} block${r.code === 1 ? '' : 's'} or span${r.code === 1 ? '' : 's'}): not counted, and nothing in it is a figure, table, equation, or citation.` : '',
    'Numbered things are numbered as the preview numbers them (File → Document settings… says how). A footnote is a note with a mark in the text.',
    'Front matter is never counted.'
  ].filter(Boolean);

  const open = remembered();
  const disclosure = (key, label, peek, kids) => {
    const d = el('details', { class: 'di-wc-more', open: !!open[key] }, [
      el('summary', {}, [el('span', { class: 'di-wc-more-label', text: label }), peek && ' ', peek && el('span', { class: 'di-wc-peek', text: `(${peek})` })].filter(Boolean)),
      el('div', { class: 'di-wc-more-body' }, kids)
    ]);
    d.dataset.key = key;
    d.addEventListener('toggle', () => remember(key, d.open));
    return d;
  };
  const whatCounts = disclosure('parts', 'What counts', counted.length ? counted.join(', ') : 'Nothing', [
    byPart, el('ul', { class: 'di-wc-notes' }, rules.map(t => el('li', { text: t })))
  ]);
  const aside = disclosure('notes', 'Notes on citations, maths, and code', '', [el('ul', { class: 'di-wc-notes' }, notes.map(t => el('li', { text: t })))]);

  const limit = r.limit
    ? el('p', { class: 'di-wc-limit' + (r.over ? ' di-wc-over' : ''), role: r.over ? 'alert' : null,
      text: r.over ? `Over the limit of ${f(r.limit)} words by ${f(r.over)}.` : `Limit: ${f(r.limit)} words; ${f(r.limit - r.words)} to go.` })
    : null;
  const close = el('button', { type: 'submit', class: 'di-primary', text: 'Close' });
  const settings = bridge.openSettings && el('button', { type: 'button', class: 'di-quiet', text: 'Change what counts…' });
  const form = el('form', { method: 'dialog', class: 'di-wc-form' }, [
    title,
    el('p', { class: 'di-hint', text: sel ? 'For the whole text, and for what’s selected.' : 'For the whole text. Select some text first to count it too.' }),
    limit, summary, things, whatCounts, aside,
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
/** Its first name, for hosts that imported it before Randal's second look. */
export const openWordCount = openCount;
