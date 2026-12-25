// draft.inator: Tools → Count…, the dialog (Word count… until Randal's second look). Always shown: the limit, then
// words, characters (with and without spaces), and paragraphs, and the things counted (figures, tables, equations,
// citations, footnotes, and cross-references, as the preview numbers them), each with the editor's icon for it, for
// the whole text and, under column headers "Whole text" and "Selection", for the selection if there is one. Folded
// away in two disclosures (<details>, which a keyboard and a screen reader open like a button): What counts (words in
// each part, with a switch for each part and for citations, for this count, and Use for the document or Back to
// document settings when they differ) and Notes (only those that apply to this text: citations, cross-references,
// maths, code, figures, front matter). Whether each is open is remembered in this browser. The counting is
// wordcount.js's, the same the status line uses, so the two agree unless the writer changed what counts for this count
// (which the dialog says).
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
import { limitPhrase, limitsNote, LIMIT_FROM as FROM } from './limits.js';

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

/**
 * The document's settings (the article layer: the front matter's `document:` value, or a body-only host's) with what
 * counts set as `choices` says, changing only the `word_count` keys whose choice differs from the settings in force
 * (`settings`, every layer resolved). Everything else, unknown keys included, is kept. Returns `article` itself when
 * nothing differs. For Count's Use for the document; the editor writes the result with writeDocumentSettings, so only
 * the changed keys reach the page.
 * @param {object|undefined} article  The article layer now (undefined: none).
 * @param {object} settings  The settings in force.
 * @param {{ parts?: Record<string, boolean>, citations?: boolean }} choices
 * @returns {object|undefined}
 */
export function choicesForDocument(article, settings, choices) {
  const wc = asSettings(settings).word_count, set = {};
  for (const p of PARTS) if (typeof choices?.parts?.[p.id] === 'boolean' && choices.parts[p.id] !== !!wc[p.id]) set[p.id] = choices.parts[p.id];
  if (typeof choices?.citations === 'boolean' && choices.citations !== !!wc.citations) set.citations = choices.citations;
  if (!Object.keys(set).length) return article;
  const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v);
  if (article !== undefined && !isMap(article)) throw new Error('the document’s settings are written in a form the editor keeps as it is');
  const had = article?.word_count;
  if (had !== undefined && had !== null && !isMap(had)) throw new Error('word_count is written in a form the editor keeps as it is');
  return { ...(article || {}), word_count: { ...(had || {}), ...set } };
}

/**
 * The notes under Count's What counts table: what a part takes in, only for the parts this text has (captions when it
 * has figures or tables; the abstract and the references when they have words).
 * @param {object} result  wordCount's result.
 * @returns {string[]}
 */
export function partNotes(result) {
  const r = result || {}, t = r.things || {}, words = id => (r.parts || []).find(p => p.id === id)?.words || 0;
  return [
    (t.figures?.count || t.tables?.count) ? 'Captions: figure captions, and table titles and captions.' : '',
    words('abstract') ? 'Abstract: the section headed “Abstract”, up to the next heading of its level.' : '',
    words('references') ? 'References: the works cited list, and the section headed “References” or the like.' : ''
  ].filter(Boolean);
}

/**
 * Count's Notes: one for each kind of thing this text has that counts in a way worth saying (citations,
 * cross-references, maths, code, figures' alt text, front matter), and nothing for what it hasn't. `topics` names
 * them, for the disclosure's label ("Notes on citations and maths"); both are empty when nothing applies.
 * @param {object} result  wordCount's result.
 * @param {{ frontMatter?: boolean }} [o]  Whether the page has front matter.
 * @returns {{ topics: string[], notes: string[] }}
 */
export function countNotes(result, { frontMatter = false } = {}) {
  const r = result || {}, c = r.citations || {}, m = r.maths || {}, t = r.things || {};
  const topics = [], notes = [];
  if (c.count) {
    topics.push('citations');
    notes.push(`${plural(c.count, 'citation')} (${plural(c.words, 'cue word')}): ${c.counted ? 'counted, each in its part' : 'not counted'}.`);
  }
  if (t.crossrefs?.count) { topics.push('cross-references'); notes.push('A cross-reference counts as it reads: “Figure 2” is two words.'); }
  if (m.inline || m.displayed) topics.push('maths');
  if (m.inline) notes.push(`Maths in a sentence: one word each (${f(m.inline)}).`);
  if (m.displayed) notes.push(`${plural(m.displayed, 'displayed equation')}: not counted.`);
  if (r.code) { topics.push('code'); notes.push(`Code: not counted (${f(r.code)}).`); }
  if (t.figures?.count) { topics.push('figures'); notes.push('Figures’ alt text and credits: not counted.'); }
  if (frontMatter) { topics.push('front matter'); notes.push('Front matter: not counted.'); }
  return { topics, notes };
}

/** How the limit's layer reads: "set by the site" (limits.js's LIMIT_FROM). */
const LIMIT_FROM = FROM;

/**
 * Each limit as Count's top line shows it, closest to full first: "3,240 of 4,000 words (81%), set by the site", with
 * its level ('ok', 'near', 'over') and how full its bar is (0 to 100). For a document with only a word limit, the old
 * line ("Limit: 4,000 words; 760 to go.") is kept by the dialog; this is for several, or other units.
 * @param {object} status  limits.js's limitStatus result.
 * @returns {Array<{ text: string, level: string, fill: number, unit: string }>}
 */
export function limitRows(status) {
  const ls = [...(status?.limits || [])].sort((a, b) => b.ratio - a.ratio);
  return ls.map(l => ({ unit: l.unit, level: l.level, fill: Math.min(100, l.percent),
    text: (l.level === 'over' ? 'Over: ' : '') + limitPhrase(l) + (l.estimate ? ` (an estimate, at ${f(l.wordsPerPage)} words a page)` : '') }));
}

/**
 * The word limit as Count's What counts shows it: "Word limit: 4,000 words, set by the site." or "No word limit."
 * @param {object} result  wordCount's result.
 * @param {string} [from]  The layer that set it (describeDocument's `from['word_count.limit']`).
 * @returns {string}
 */
export function limitNote(result, from) {
  if (!result?.limit) return 'No word limit.';
  return `Word limit: ${f(result.limit)} words${LIMIT_FROM[from] ? ', ' + LIMIT_FROM[from] : ''}.`;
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
export function countReport(result, { title = '', date = reportDate(), changed = false, limits = null } = {}) {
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
      ...(several(limits) ? limitRows(limits).map(x => `Limit: ${x.text}.`)
        : [r.limit ? (r.over ? `Over the limit of ${f(r.limit)} words by ${f(r.over)}.` : `Limit: ${f(r.limit)} words; ${f(r.limit - r.words)} to go.`) : ''])
    ].filter(Boolean)
  };
}

// Whether the limits are more than the one word limit Count always showed (then each gets its own line and bar).
const several = st => !!st && (st.limits.length > 1 || (st.limits.length === 1 && st.limits[0].unit !== 'words'));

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
 * @param {(choices: object) => ((() => void)|null)} [bridge.useForDocument]  Write these choices into the document's
 *   settings (one write; throws, changing nothing, if it can't); returns a function that puts them back, or null when
 *   nothing changed. Without it, no Use for the document.
 * @param {() => boolean} [bridge.frontMatter]  Whether the page has front matter (for its note).
 * @param {() => string} [bridge.limitFrom]  The layer that set the word limit ('site', 'collection', 'host', 'article').
 * @param {(result: object) => object} [bridge.limits]  limits.js's limitStatus for a count: every limit the document
 *   has (words, characters, paragraphs, pages), each with a bar. Without it, only the word limit.
 * @param {() => string} [bridge.title]  The document's title, for Copy report.
 * @param {(msg: string) => void} [bridge.announce]  The editor's live region (the dialog also has its own).
 * @param {() => void} [bridge.focus]  Where focus goes after, when the opener is gone.
 */
export function openCount(bridge) {
  const { el } = bridge;
  const opener = document.activeElement;
  const id = 'di-wc-' + (++uid);
  const docSettings = () => asSettings(bridge.settings ? bridge.settings() : undefined);
  const docChoices = () => countChoices(docSettings());
  let choices = bridge.viewing?.get?.() || docChoices();
  const changed = () => !sameChoices(choices, docChoices());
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
  // When the switches differ from the document's settings: send them to the document (a page change, said so), or
  // back to the document's. After sending, Undo puts the document's settings back.
  const useBtn = bridge.useForDocument && el('button', { type: 'button', class: 'di-quiet di-wc-use', text: 'Save to document', title: 'Make these choices the document’s own settings (Undo puts them back)' });
  const back = el('button', { type: 'button', class: 'di-quiet di-wc-back', text: 'Restore', title: 'Count by the document’s settings again' });
  const undoBtn = bridge.useForDocument && el('button', { type: 'button', class: 'di-quiet di-wc-undo', text: 'Undo' });
  const state = el('div', { class: 'di-wc-state' }, [stateText, el('span', { class: 'di-wc-state-actions' }, [useBtn, back, undoBtn].filter(Boolean))]);
  let undo = null, failed = '';
  const rulesList = el('ul', { class: 'di-wc-notes' });
  const limitLine = el('p', { class: 'di-hint di-wc-limit-note' });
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
  const whatCounts = disclosure('parts', 'What counts', [state, byPart, rulesList, citeSwitch, limitLine].filter(Boolean));
  const aside = disclosure('notes', 'Notes', [notesList]);
  const asideLabel = aside.querySelector('.di-wc-more-label');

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
    stateText.textContent = failed || (isChanged ? 'Changed for this count.' : 'Matches the document’s settings.');
    if (useBtn) useBtn.disabled = !isChanged;
    back.disabled = !isChanged;
    if (undoBtn) undoBtn.hidden = !undo || isChanged;
    state.classList.toggle('di-wc-changed', isChanged);
    const counted = r.parts.filter(p => p.counts).map(p => p.label);
    whatCounts.peek.textContent = `(${counted.length ? counted.join(', ') : 'Nothing'}${isChanged ? '; changed for this count' : ''})`;
    const hints = partNotes(r);
    rulesList.replaceChildren(...hints.map(t => el('li', { text: t })));
    rulesList.hidden = !hints.length;
    const lims = bridge.limits ? bridge.limits(r) : null;
    limitLine.textContent = lims ? limitsNote(lims) : limitNote(r, bridge.limitFrom?.());
    const { topics, notes } = countNotes(r, { frontMatter: !!bridge.frontMatter?.() });
    notesList.replaceChildren(...notes.map(t => el('li', { text: t })));
    asideLabel.textContent = topics.length ? `Notes on ${listed(topics)}` : 'Notes';
    aside.hidden = !notes.length;
    if (several(lims)) {
      limitSlot.replaceChildren(el('ul', { class: 'di-wc-limits', 'aria-label': 'Limits' }, limitRows(lims).map(x => {
        const bar = el('span', { class: 'di-wc-bar-fill' });
        bar.style.width = x.fill + '%';
        return el('li', { class: 'di-wc-limit-row', 'data-level': x.level }, [el('span', { class: 'di-wc-bar', 'aria-hidden': 'true' }, [bar]), el('span', { text: x.text })]);
      })));
    } else limitSlot.replaceChildren(...(r.limit ? [el('p', { class: 'di-wc-limit' + (r.over ? ' di-wc-over' : ''),
      text: r.over ? `Over the limit of ${f(r.limit)} words by ${f(r.over)}.` : `Limit: ${f(r.limit)} words; ${f(r.limit - r.words)} to go.` })] : []));
  }
  fill();

  // Said inside the dialog (a live region outside a modal dialog may not be read while it is open).
  const status = el('p', { class: 'di-sr', role: 'status', 'aria-live': 'polite' });
  const say = msg => { status.textContent = ''; setTimeout(() => { status.textContent = msg; }, 30); bridge.announce?.(msg); };
  function recount(next, { said, keepUndo = false } = {}) {
    choices = next;
    failed = '';
    if (!keepUndo) undo = null;
    bridge.viewing?.set?.(changed() ? choices : null);
    r = count();
    fill();
    say(`${said || (changed() ? 'Changed for this count' : 'Matches the document’s settings')}: ${plural(r.words, 'word')}.`);
  }
  const firstSwitch = () => boxes[PARTS[0].id] || citeBox;
  for (const p of PARTS) boxes[p.id].addEventListener('change', () => recount({ ...choices, parts: { ...choices.parts, [p.id]: boxes[p.id].checked } }));
  citeBox.addEventListener('change', () => recount({ ...choices, citations: citeBox.checked }));
  back.addEventListener('click', () => { recount(docChoices()); firstSwitch().focus(); });
  if (useBtn) useBtn.addEventListener('click', () => {
    const was = choices;
    let putBack;
    try { putBack = bridge.useForDocument(was); }
    catch (e) { failed = `Not saved: ${e?.message || e}.`; fill(); say(failed); return; }
    undo = putBack ? () => { undo = null; putBack(); recount(was, { said: 'Document settings put back' }); (useBtn.disabled ? firstSwitch() : useBtn).focus(); } : null;
    recount(docChoices(), { said: 'Saved to the document’s settings', keepUndo: true });
    (undoBtn && !undoBtn.hidden ? undoBtn : firstSwitch()).focus();
  });
  if (undoBtn) undoBtn.addEventListener('click', () => undo?.());

  // Copy report: a plain-text report (and a simple table) for an email. Where the browser won't copy for the page,
  // the report is shown selected, for ⌘C.
  const manualBox = el('textarea', { class: 'di-wc-manual', readonly: true, rows: '8', 'aria-label': 'The report, to copy', hidden: true });
  const copy = el('button', { type: 'button', class: 'di-quiet', text: 'Copy report' });
  copy.addEventListener('click', () => {
    const report = countReport(r, { title: bridge.title?.() || '', changed: changed(), limits: bridge.limits ? bridge.limits(r) : null });
    copyReport(report, { announce: say, fallback: text => { manualBox.value = text; manualBox.hidden = false; manualBox.focus(); manualBox.select(); } });
  });

  const close = el('button', { type: 'submit', class: 'di-primary', text: 'Close' });
  const form = el('form', { method: 'dialog', class: 'di-wc-form' }, [
    el('div', { class: 'di-wc-top' }, [title,
      !sel && el('p', { class: 'di-hint', text: 'Select some text first to count it too.' })].filter(Boolean)),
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
  bridge.root.append(dialog);
  dialog.showModal();
  // Close without scrolling: the dialog opens at its top, heading in view (see the note at the top of this file).
  try { close.focus({ preventScroll: true }); } catch { close.focus(); }
  dialog.scrollTop = 0;
  const opened = bridge.limits ? bridge.limits(r) : null;
  if (several(opened)) { const over = limitRows(opened).filter(x => x.level === 'over'); if (over.length) say(`Over the limit: ${over.map(x => x.text).join('; ')}.`); }
  else if (r.over) say(`Over the limit of ${f(r.limit)} words by ${f(r.over)}.`);
  return dialog;
}
/** Its first name, for hosts that imported it before Randal's second look. */
export const openWordCount = openCount;
