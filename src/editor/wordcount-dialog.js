// draft.inator: Tools → Count…, the dialog (Word count… until Randal's second look). Always shown: the limit, then
// words, characters (with and without spaces), and paragraphs, and the things counted (figures, tables, equations,
// citations, footnotes, and cross-references, as the preview numbers them), each with the editor's icon for it, for
// the whole text and, under column headers "Whole text" and "Selection", for the selection if there is one. Folded
// away in two disclosures (<details>, which a keyboard and a screen reader open like a button): What counts (words in
// each part, with a switch for each part and for citations, for this count only, and the rules) and Notes (citations,
// maths, and code). Whether each is open is remembered in this browser. The counting is wordcount.js's, the same the
// status line uses, so the two agree unless the writer changed what counts for this count (which the dialog says).
// Copy report puts it on the clipboard (report.js). Real tables with headers, a heading, keyboard order, Escape to
// close; no inline handlers, no inline styles. Icons are aria-hidden: each row's name is its text.
//
// The heading and the buttons stay in view and only the middle scrolls (Randal, 24 Dec 2026: with a selection, in
// Safari, he got "a strange half-dialog, half-menu with no contents"). A selection adds the column headers, which
// made the dialog taller than a laptop's window; focusing Close then scrolled the whole dialog to its foot as it
// opened, so its top (heading and all) was out of sight, and Safari can leave a top-layer dialog scrolled as it opens
// unpainted. Now the dialog never scrolls as a whole, and Close is focused without scrolling.
//
// The dialog is a <dialog> with aria-labelledby naming its <h2>, built whole before showModal(): the shape floating.js's
// watchDialogs (PR #106) makes movable by that heading. Keep it so.
import { formatCount as f, THINGS, PARTS } from './wordcount.js';
import { asSettings } from './document.js';
import { reportText, reportDate, copyReport } from './report.js';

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
 * How one thing reads in the dialog: "3 (2 numbered)" when some are numbered and some aren't, just "2" when all or
 * none are; "7 (6 works)"; "4 (1 to a missing label)".
 * @param {string} id  A THINGS id.
 * @param {object} t  wordCount's `things[id]`.
 * @returns {string}
 */
export function thingText(id, t) {
  const n = t?.count || 0;
  if (!n) return '0';
  if (id === 'figures' || id === 'tables' || id === 'equations') {
    const k = t.numbered || 0;
    return k > 0 && k < n ? `${f(n)} (${f(k)} numbered)` : f(n);
  }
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
 * What counts, as the dialog's switches hold it: each part, and citations. From document settings (or a partial).
 * @param {object} settings
 * @returns {{ parts: Record<string, boolean>, citations: boolean }}
 */
export function countChoices(settings) {
  const wc = asSettings(settings).word_count;
  return { parts: Object.fromEntries(PARTS.map(p => [p.id, !!wc[p.id]])), citations: !!wc.citations };
}

/** Whether two sets of choices are the same. */
export function sameChoices(a, b) {
  return !!a && !!b && a.citations === b.citations && PARTS.every(p => !!a.parts?.[p.id] === !!b.parts?.[p.id]);
}

/**
 * The settings to count with for this viewing: the document's, with what counts (each part, and citations) as
 * `choices` says. Everything else (the limit, numbering, words) is the document's. Never saved.
 * @param {object} settings  The document's settings.
 * @param {{ parts?: Record<string, boolean>, citations?: boolean }|null} choices  Null: the document's own.
 * @returns {object}
 */
export function forThisCount(settings, choices) {
  const s = asSettings(settings);
  if (!choices) return s;
  const wc = { ...s.word_count };
  for (const p of PARTS) if (typeof choices.parts?.[p.id] === 'boolean') wc[p.id] = choices.parts[p.id];
  if (typeof choices.citations === 'boolean') wc.citations = choices.citations;
  return { ...s, word_count: wc };
}

const listed = items => items.length <= 1 ? items.join('') : items.length === 2 ? items.join(' and ') : `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1]}`;

/**
 * One line saying what counted: "Counted: body text, headings, abstract, and block quotes; citations not counted;
 * changed for this count."
 * @param {object} result  wordCount's result (its `parts` and `citations`).
 * @param {{ changed?: boolean }} [o]
 * @returns {string}
 */
export function countedLine(result, { changed = false } = {}) {
  const parts = (result?.parts || []).filter(p => p.counts).map(p => p.label.toLowerCase());
  return `Counted: ${parts.length ? listed(parts) : 'nothing'}; citations ${result?.citations?.counted ? 'counted as their cue words' : 'not counted'}` +
    `${changed ? '; changed for this count' : ''}.`;
}

/**
 * The Count dialog as a report (report.js): the title, the date, the text and the things (with the selection's column
 * when there is one), what counted, and the limit.
 * @param {object} result  wordCount's result, with `selection` when there is one.
 * @param {{ title?: string, date?: string, changed?: boolean }} [o]
 * @returns {{ title: string, date: string, sections: object[], notes: string[] }}
 */
export function countReport(result, { title = '', date = reportDate(), changed = false } = {}) {
  const r = result, sel = r.selection;
  const columns = countColumns(!!sel);
  const row = (label, k) => [label, f(r[k]), ...(sel ? [f(sel[k])] : [])];
  return {
    title: title ? `Count: ${title}` : 'Count',
    date,
    sections: [
      { heading: 'Text', columns, rows: [row('Words', 'words'), row('Characters (with spaces)', 'characters'), row('Characters (no spaces)', 'charactersNoSpaces'), row('Paragraphs', 'paragraphs')] },
      { heading: 'Things in it', columns, rows: THINGS.map(t => [t.label, thingText(t.id, r.things[t.id]), ...(sel ? [thingText(t.id, sel.things[t.id])] : [])]) }
    ],
    notes: [
      countedLine(r, { changed }),
      r.limit ? (r.over ? `Over the limit of ${f(r.limit)} words by ${f(r.over)}.` : `Limit: ${f(r.limit)} words; ${f(r.limit - r.words)} to go.`) : ''
    ].filter(Boolean)
  };
}

/**
 * Open the dialog.
 * @param {object} bridge
 * @param {Function} bridge.el  The editor's element maker.
 * @param {HTMLElement} bridge.root  Where the dialog goes.
 * @param {(name: string) => Element} [bridge.icon]  The editor's icon maker (aria-hidden SVG); no icons without it.
 * @param {(settings?: object) => object} bridge.count  wordCount's result now (with `selection` when there is one),
 *   by the settings given (the document's when none are).
 * @param {() => object} [bridge.settings]  The document's settings now (what the switches start from).
 * @param {{ get: () => object|null, set: (choices: object|null) => void }} [bridge.viewing]  Where this viewing's
 *   choices are kept between openings (the editor keeps them in memory for the session; never saved). Without it,
 *   each opening starts from the document's settings.
 * @param {() => string} [bridge.title]  The document's title, for Copy report.
 * @param {(msg: string) => void} [bridge.announce]  The editor's live region (the dialog also has its own).
 * @param {(() => void)|null} [bridge.openSettings]  Open File → Document settings… (null when the host took it out).
 * @param {() => void} [bridge.focus]  Where focus goes after, when the opener is gone.
 */
export function openCount(bridge) {
  const { el } = bridge;
  const opener = document.activeElement;
  const id = 'di-wc-' + (++uid);
  const docSettings = () => asSettings(bridge.settings ? bridge.settings() : undefined);
  const docChoices = countChoices(docSettings());
  let choices = bridge.viewing?.get?.() || docChoices;
  const changed = () => !sameChoices(choices, docChoices);
  const count = () => bridge.count(changed() ? forThisCount(docSettings(), choices) : undefined);
  let r = count();
  const sel = r.selection;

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

  // The cells that change when what counts changes, filled by fill().
  const cells = {};
  const cell = (key) => (cells[key] = td(''));
  const row = (label, k) => el('tr', {}, [named(label, k), cell('all.' + k), sel && cell('sel.' + k)].filter(Boolean));
  const summary = el('table', { class: 'di-wc-table di-wc-summary' + (sel ? ' di-wc-two' : '') }, [
    el('caption', { text: 'Text' }),
    head(),
    el('tbody', {}, [row('Words', 'words'), row('Characters (with spaces)', 'characters'), row('Characters (no spaces)', 'charactersNoSpaces'), row('Paragraphs', 'paragraphs')])
  ].filter(Boolean));
  const things = el('table', { class: 'di-wc-table di-wc-things' + (sel ? ' di-wc-two' : '') }, [
    el('caption', { text: 'Things in it' }),
    head(),
    el('tbody', {}, THINGS.map(t => el('tr', {}, [named(t.label, t.id), cell('thing.' + t.id), sel && cell('selthing.' + t.id)].filter(Boolean))))
  ].filter(Boolean));

  // What counts, for this count: a switch for each part (in the table of words in each part) and for citations.
  const boxes = {};
  const partRows = {};
  const byPart = el('table', { class: 'di-wc-table di-wc-parts' }, [
    el('caption', { text: 'Words in each part' }),
    el('thead', { class: 'di-wc-head' }, [el('tr', {}, [th('Part'), th('Counts'), th(sel ? 'Whole text' : 'Words'), sel && th('Selection')].filter(Boolean))]),
    el('tbody', {}, PARTS.map(p => {
      const rid = `${id}-p-${p.id}`;
      const box = boxes[p.id] = el('input', { type: 'checkbox', id: rid + '-c', 'aria-labelledby': `${rid} ${rid}-c-l` });
      return (partRows[p.id] = el('tr', {}, [
        el('th', { scope: 'row', id: rid, text: p.label }),
        el('td', { class: 'di-wc-switch' }, [box, el('span', { class: 'di-sr', id: rid + '-c-l', text: 'counts' })]),
        cell('part.' + p.id), sel && cell('selpart.' + p.id)
      ].filter(Boolean)));
    }))
  ]);
  const citeBox = el('input', { type: 'checkbox', id: id + '-cite' });
  const citeSwitch = el('p', { class: 'di-wc-check' }, [citeBox, el('label', { for: id + '-cite', text: 'Citations count as their cue words' })]);
  const stateText = el('span', { class: 'di-wc-state-text' });
  const reset = el('button', { type: 'button', class: 'di-link-button', text: 'Reset' });
  const state = el('p', { class: 'di-wc-state' }, [stateText, ' ', reset]);
  const settingsLink = bridge.openSettings && el('button', { type: 'button', class: 'di-link-button di-wc-settings', text: 'Change the document’s settings…' });
  const rulesList = el('ul', { class: 'di-wc-notes' });
  const notesList = el('ul', { class: 'di-wc-notes' });
  const limitSlot = el('div', { class: 'di-wc-limit-slot' });

  const open = remembered();
  const disclosure = (key, label, kids) => {
    const peek = el('span', { class: 'di-wc-peek' });
    const d = el('details', { class: 'di-wc-more', open: !!open[key] }, [
      el('summary', {}, [el('span', { class: 'di-wc-more-label', text: label }), ' ', peek]),
      el('div', { class: 'di-wc-more-body' }, kids)
    ]);
    d.dataset.key = key;
    d.peek = peek;
    d.addEventListener('toggle', () => remember(key, d.open));
    return d;
  };
  const whatCounts = disclosure('parts', 'What counts', [
    el('p', { class: 'di-hint', text: 'For this count only: the document’s settings don’t change, and the status line counts by them.' }),
    state, byPart, citeSwitch, settingsLink, rulesList
  ].filter(Boolean));
  const aside = disclosure('notes', 'Notes on citations, maths, and code', [notesList]);

  // Everything that depends on what counts, from the count `r`.
  function fill() {
    const set = (k, v) => { if (cells[k]) cells[k].textContent = v; };
    for (const k of ['words', 'characters', 'charactersNoSpaces', 'paragraphs']) { set('all.' + k, f(r[k])); if (r.selection) set('sel.' + k, f(r.selection[k])); }
    for (const t of THINGS) { set('thing.' + t.id, thingText(t.id, r.things[t.id])); if (r.selection) set('selthing.' + t.id, thingText(t.id, r.selection.things[t.id])); }
    for (const p of r.parts) {
      set('part.' + p.id, f(p.words));
      if (r.selection) set('selpart.' + p.id, f(r.selection.parts.find(x => x.id === p.id)?.words || 0));
      if (boxes[p.id]) boxes[p.id].checked = !!p.counts;
      partRows[p.id]?.classList.toggle('di-wc-off', !p.counts);
    }
    citeBox.checked = !!r.citations.counted;
    const isChanged = changed();
    stateText.textContent = isChanged ? 'Changed for this count.' : 'Matches the document’s settings.';
    reset.hidden = !isChanged;
    state.classList.toggle('di-wc-changed', isChanged);
    const counted = r.parts.filter(p => p.counts).map(p => p.label);
    whatCounts.peek.textContent = `(${counted.length ? counted.join(', ') : 'Nothing'}${isChanged ? '; changed for this count' : ''})`;
    rulesList.replaceChildren(...[
      ...PARTS.filter(p => p.hint).map(p => `${p.label}: ${p.hint}`),
      `Citations: ${r.citations.counted ? 'counted as their cue words (prefix, cue, and page), in the part each is in' : 'not counted as words'}.`,
      'Inline maths is one word; a cross-reference counts as it reads (“Figure 2” is two words); a web address is one word.',
      'Never counted: front matter, code, displayed maths, alt text and credits, link addresses, footnote marks, and markers on a line of their own.'
    ].map(t => el('li', { text: t })));
    const c = r.citations, m = r.maths;
    notesList.replaceChildren(...[
      c.count ? `${plural(c.count, 'citation')} (${plural(c.words, 'cue word')}): ${c.counted ? 'counted, in the part each is in' : 'not counted'}.` : '',
      'Citations in a figure’s caption or a table’s title or caption are counted with the rest, here and in the status line.',
      m.inline ? `${plural(m.inline, 'piece')} of maths in a sentence: one word each.` : '',
      m.displayed ? `${plural(m.displayed, 'displayed equation')}: not counted as words.` : '',
      r.code ? `Code (${f(r.code)} block${r.code === 1 ? '' : 's'} or span${r.code === 1 ? '' : 's'}): not counted, and nothing in it is a figure, table, equation, or citation.` : '',
      'Numbered things are numbered as the preview numbers them (File → Document settings… says how). A footnote is a note with a mark in the text.',
      'Front matter is never counted.'
    ].filter(Boolean).map(t => el('li', { text: t })));
    limitSlot.replaceChildren(...(r.limit ? [el('p', { class: 'di-wc-limit' + (r.over ? ' di-wc-over' : ''),
      text: r.over ? `Over the limit of ${f(r.limit)} words by ${f(r.over)}.` : `Limit: ${f(r.limit)} words; ${f(r.limit - r.words)} to go.` })] : []));
  }
  fill();

  // Said inside the dialog (a live region outside a modal dialog may not be read while it is open).
  const status = el('p', { class: 'di-sr', role: 'status', 'aria-live': 'polite' });
  const say = msg => { status.textContent = ''; setTimeout(() => { status.textContent = msg; }, 30); bridge.announce?.(msg); };
  function recount(next) {
    choices = next;
    bridge.viewing?.set?.(changed() ? choices : null);
    r = count();
    fill();
    say(`${changed() ? 'Changed for this count' : 'Matches the document’s settings'}: ${plural(r.words, 'word')}.`);
  }
  for (const p of PARTS) boxes[p.id].addEventListener('change', () => recount({ ...choices, parts: { ...choices.parts, [p.id]: boxes[p.id].checked } }));
  citeBox.addEventListener('change', () => recount({ ...choices, citations: citeBox.checked }));
  reset.addEventListener('click', () => { recount(docChoices); (boxes[PARTS[0].id] || citeBox).focus(); });

  // Copy report: a plain-text report (and a simple table) for an email. Where the browser won't copy for the page,
  // the report is shown selected, for ⌘C.
  const manualBox = el('textarea', { class: 'di-wc-manual', readonly: true, rows: '8', 'aria-label': 'The report, to copy', hidden: true });
  const copy = el('button', { type: 'button', class: 'di-quiet', text: 'Copy report' });
  copy.addEventListener('click', () => {
    const report = countReport(r, { title: bridge.title?.() || '', changed: changed() });
    copyReport(report, { announce: say, fallback: text => { manualBox.value = text; manualBox.hidden = false; manualBox.focus(); manualBox.select(); } });
  });

  const close = el('button', { type: 'submit', class: 'di-primary', text: 'Close' });
  const form = el('form', { method: 'dialog', class: 'di-wc-form' }, [
    el('div', { class: 'di-wc-top' }, [title,
      el('p', { class: 'di-hint', text: sel ? 'For the whole text, and for what’s selected.' : 'For the whole text. Select some text first to count it too.' })]),
    el('div', { class: 'di-wc-body' }, [limitSlot, summary, things, whatCounts, aside, manualBox]),
    status,
    el('div', { class: 'di-actions' }, [copy, close])
  ]);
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
  if (settingsLink) settingsLink.addEventListener('click', () => done(bridge.openSettings));
  bridge.root.append(dialog);
  dialog.showModal();
  // Close without scrolling: the dialog opens at its top, heading in view (see the note at the top of this file).
  try { close.focus({ preventScroll: true }); } catch { close.focus(); }
  dialog.scrollTop = 0;
  if (r.over) say(`Over the limit of ${f(r.limit)} words by ${f(r.over)}.`);
  return dialog;
}
/** Its first name, for hosts that imported it before Randal's second look. */
export const openWordCount = openCount;
