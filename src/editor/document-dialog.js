// draft.inator: File → Document settings…, the dialog. Tabs on the left (General, Numbering, Placement, Citations,
// What counts, Layout, and Page) and the settings on the right, the common ones first and the rarely changed ones in
// a disclosure ("More numbering options") with a one-line summary. A setting says where its value comes from only
// when that isn't the built-in default ("Set by the site", "Set in this document"), as a quiet badge, with Reset
// beside it. A bundle, when there is one, stays in view as one compact line ("APA 7 (customized) · figures inline"), and
// the buttons stay in view; only the settings scroll. Each tab that has one shows a small live example beside its
// settings (Numbering: "Eq. 1", "(1)", "Figure 1."; Placement: where things go; Citations: one citation and its entry,
// as citation.inator formats it; What counts: the count). A bundle changed afterwards reads "APA 7 (customized)" in
// Start from, and choosing "APA 7" again puts its values back after a confirm. The preview follows each change as it's
// made; Cancel (or Escape) puts it back; Save writes only what changed. A real form: labels, fieldset names, and a tab
// list with the arrow keys. It's a plain <dialog> with aria-labelledby naming its <h2>, built whole before showModal(), so
// floating.js's watchDialogs makes it movable by that heading. No inline handlers, no inline styles: the host's
// Content Security Policy is strict.
import { SETTINGS, LAYER_NAMES, BUNDLES, END_PARTS, describeDocument, getPath, withSetting, documentChanges, documentNames, captionSeparator, validValue, readLength, sameValue, shortValue, inTextKind, endOrder, appendicesMove } from './document.js';
import { makeDisclosure } from './disclosure.js';
import { pageSection } from './page-settings.js';

/**
 * The dialog's tabs, in order: the setting groups (document.js `group`) each holds, and the settings that go in a
 * disclosure, closed by default, below the common ones. A tab whose groups have no settings yet shows `empty`: Layout
 * fills when the `layout` group lands (#146's `layout.clear_at`). Page holds the `page` group, arranged by page-settings.js.
 * A group added to SETTINGS shows in its tab with no change here.
 */
export const DOCUMENT_TABS = Object.freeze([
  { id: 'general', label: 'General', groups: ['general'] },
  { id: 'numbering', label: 'Numbering', groups: ['numbering', 'words'],
    more: [{ key: 'numbering', label: 'More numbering options', paths: ['numbering.section_level', 'words.eq', 'words.separator'] }] },
  { id: 'placement', label: 'Placement', groups: ['placement'],
    more: [{ key: 'placement', label: 'More placement options', paths: ['placement.end_order', 'print.new_page_before'] }] },
  { id: 'citations', label: 'Citations', groups: ['citations'],
    more: [{ key: 'citations', label: 'More citation options', paths: ['citations.heading'] }] },
  { id: 'counts', label: 'What counts', groups: ['word_count'],
    more: [{ key: 'limits', label: 'Other limits', paths: ['word_count.limits.characters', 'word_count.limits.characters_no_spaces', 'word_count.limits.paragraphs', 'word_count.limits.pages', 'word_count.words_per_page'] }] },
  { id: 'layout', label: 'Layout', groups: ['layout'] },
  { id: 'page', label: 'Page', groups: ['page'] }
].map(t => Object.freeze(t)));

/**
 * What "Start from" says for the bundle in effect: its name, with "(customized)" once any setting it sets has been
 * changed ("APA 7 (customized)"); '' for no bundle. The base is still the bundle (`bundle: apa-7` stays in the front
 * matter, the changes beside it): never "None".
 * @param {object} r  describeDocument()'s result.
 */
export function bundleChoiceLabel(r) {
  if (!r?.bundle) return '';
  return r.bundle.changed.length ? `${r.bundle.label} (customized)` : r.bundle.label;
}

/**
 * The compact line under the title while a bundle is in effect: "APA 7", or "APA 7 (customized) · figures inline"; ''
 * with no bundle (nothing is shown).
 */
export function bundleLineText(r) {
  if (!r?.bundle) return '';
  const said = r.bundle.changed.map(p => { const s = SETTINGS.find(x => x.path === p); return `${s.short || s.label.toLowerCase()} ${shortValue(s, getPath(r.settings, p))}`; });
  return said.length ? `${bundleChoiceLabel(r)} · ${said.join('; ')}` : r.bundle.label;
}

/**
 * The small live examples beside a tab's settings, as lines of [what, how it reads], from resolved settings.
 * Numbering: a reference, an equation's number, and the captions. Placement: what each section holds and what
 * collects at the end. Pure, so tests read it without a dialog.
 * @param {string} tab  'numbering' or 'placement'.
 * @param {object} settings  Resolved settings.
 * @param {object} [refNames]  The host's refNames, which win over the words.
 * @returns {Array<[string, string]>}
 */
export function tabExample(tab, settings, refNames = {}) {
  if (tab === 'numbering') {
    const names = { ...documentNames(settings), ...refNames }, sep = captionSeparator(settings);
    const n = settings.numbering.equation_style === 'by_section' ? '2.1' : '1';
    return [['In the text', `see ${names.eq(n)}`], ['Equation', `(${n})`], ['Figure', `${names.fig(1)}${sep}`], ['Table', `${names.tab(1)}${sep}`]];
  }
  if (tab === 'placement') {
    const names = { ...documentNames(settings), ...refNames }, p = settings.placement;
    const inText = [], after = [];
    if (p.figures === 'inline') inText.push('figures');
    else if (p.figures === 'section') after.push('figures');
    else if (p.figures === 'end_placeholder') inText.push(`“[${names.fig(1)} about here]”`);
    else if (p.figures === 'end_thumbnail') inText.push('small copies of figures');
    if (p.tables === 'inline') inText.push('tables');
    else if (p.tables === 'section') after.push('tables');
    else if (p.tables === 'end_placeholder') inText.push(`“[${names.tab(1)} about here]”`);
    if (p.footnotes === 'inline') inText.push('notes after each paragraph');
    else if (p.footnotes === 'section') after.push('notes');
    else if (p.footnotes === 'page_foot') after.push('notes (in a typeset PDF, at each page’s foot)');
    const list = a => (a.length < 3 ? a.join(' and ') : `${a.slice(0, -1).join(', ')}, and ${a[a.length - 1]}`);
    const section = `Text${inText.length ? ` with ${list(inText)}` : ''}${after.length ? `, then ${list(after)}` : ''}`;
    const atEnd = { references: true, footnotes: p.footnotes === 'end', tables: String(p.tables).startsWith('end'), figures: String(p.figures).startsWith('end'), appendices: appendicesMove(settings) };
    const pages = settings.print?.new_page_before || [];
    const parts = endOrder(settings).filter(part => atEnd[part]);
    const each = parts.length > 1 && parts.every(part => pages.includes(part));
    const end = parts.map(part => END_PARTS.find(x => x.value === part).label + (!each && pages.includes(part) ? ' (new page)' : ''));
    return [['Each section', section], ['At the end', end.join(' → ') + (each ? ', each on a new page' : '')]];
  }
  return [];
}

/** Where the last tab shown is kept for the session (sessionStorage). */
export const TAB_KEY = 'draft.inator:document-settings:tab';

/**
 * Which tab a key moves to in the tab list (Up and Down, also Left and Right, so it works down the left or across
 * the top; Home and End), wrapping; null for any other key.
 */
export function tabKey(key, index, count) {
  if (key === 'ArrowDown' || key === 'ArrowRight') return (index + 1) % count;
  if (key === 'ArrowUp' || key === 'ArrowLeft') return (index - 1 + count) % count;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  return null;
}

const LAYER_SAID = { site: 'Set by the site', collection: 'Set by the collection', host: 'Set in this document', article: 'Set in this document' };

/**
 * Where a value comes from, as the row's badge, or '' for the built-in default (which needs no saying).
 * @param {object} r  describeDocument()'s result.
 * @param {string} path
 * @param {string} target  The writer's layer ('article' or 'host').
 * @param {boolean} [setHere]  The writer's layer sets it itself (not through a bundle).
 */
export function sourceBadge(r, path, target, setHere = false) {
  if (setHere) return 'Set in this document';
  const layer = r.from?.[path], b = r.bundled?.[path];
  if (b && BUNDLES[b]) return layer === target ? `From ${BUNDLES[b].label}` : `From the ${LAYER_NAMES[layer].toLowerCase()}’s ${BUNDLES[b].label}`;
  return layer && layer !== 'builtIn' ? LAYER_SAID[layer] || '' : '';
}

let uid = 0;
// A value as a writer reads it: a choice by its name ("By section"), a word in quotes, nothing as "(nothing)".
const show = (v, s) => {
  if (s?.type === 'flag' && typeof v === 'boolean') return (s.states || ['Yes', 'No'])[v ? 0 : 1].toLowerCase();
  if (s?.type === 'count' && Number.isInteger(v)) return v === 0 ? 'none' : v.toLocaleString('en-US');
  if (s && (s.type === 'order' || s.type === 'set' || s.type === 'choice')) return shortValue(s, v);
  if (Array.isArray(v)) return v.join(', ') || 'nothing';
  return v === '' ? '(nothing)' : typeof v === 'string' ? `“${v}”` : String(v);
};
// A closed disclosure's summary: each setting it holds, briefly ("sections ## headings (level 2) · equation word “Eq.”").
const peekOf = (paths, settings) => paths.filter(p => SETTINGS.some(s => s.path === p)).map(p => {
  const s = SETTINGS.find(x => x.path === p);
  return `${s.short || s.label.toLowerCase()} ${show(getPath(settings, p), s)}`;
}).join(' · ');
// Help longer than this goes to hover (the row's title), and stays as the control's description for a screen reader.
const LONG_HINT = 70;

/**
 * Open the dialog.
 * @param {object} bridge  What the editor gives it:
 * @param {Function} bridge.el  The editor's element maker.
 * @param {HTMLElement} bridge.root  Where the dialog goes.
 * @param {() => { layers: object, article: { readable: boolean, kept: string[] } }} bridge.state  The layers now.
 * @param {'article'|'host'} bridge.target  The layer the writer's settings go in (the front matter, or the host's).
 * @param {string} [bridge.where]  Only when the buttons can't say it: where the settings are kept ("Kept when the page
 *   is saved."), or that they aren't. Empty for none.
 * @param {string} [bridge.applyLabel='Save']  The button's words ("Save" when the editor stores them itself; "Apply",
 *   or the host's own, when they go to the host, which stores them with its own Save).
 * @param {(value: object|undefined) => void} bridge.preview  Draw the preview with this as the target layer.
 * @param {(value: object|undefined) => void} bridge.save  Keep it (throws with a message the writer can act on).
 * @param {() => void} bridge.cancel  Put the preview back.
 * @param {(message: string) => void} bridge.announce
 * @param {object} [bridge.refNames]  The host's refNames, which win over the words.
 * @param {(settings: object) => string} [bridge.wordCount]  The word count with these settings, for What counts'
 *   example ("4,212 / 4,000 words, 212 over").
 * @param {(settings: object) => ({ inText: string, entry: string, heading?: string }|null)} [bridge.citeSample]  One
 *   citation and its list entry as citation.inator formats them with these settings, for the Citations tab's example;
 *   null (or none given) leaves the example out.
 * @param {(message: string) => boolean} [bridge.confirm]  Asks before choosing a bundle again undoes changes
 *   (default: the browser's confirm).
 * @param {string} [bridge.focusSetting]  A Page setting's path to open at (a header or footer clicked in Pages): the
 *   Page tab, that slot chosen and its text focused.
 * @param {() => object} [bridge.pageSample]  { title, date, author, pages, sections, section } for the Page tab's
 *   small page and its notes on the section being written in (page-settings.js).
 * @param {(settings: object, o?: { ownMargins?: boolean }) => object} [bridge.pageSetup]  The page these settings give
 *   (print.js's pageSetup), for the Page tab's small page; `ownMargins`: without the document's own margins.
 * @param {(path: string) => void} [bridge.editSlot]  Go to, or write, the block for a header or footer slot in the
 *   section being written in ("Edit for this section in the text"); called after the dialog closes.
 * @param {string} [bridge.tab]  The tab to open on (a DOCUMENT_TABS id); else the session's last, else General.
 * @param {Storage|null} [bridge.store]  Where the last tab and the disclosures are remembered (sessionStorage).
 */
export function openDocumentSettings(bridge) {
  const { el } = bridge;
  const store = bridge.store === undefined ? globalThis.sessionStorage : bridge.store;
  const opener = document.activeElement;
  const start = bridge.state();
  const target = bridge.target;
  const original = start.layers[target];
  let draft = original === undefined ? undefined : structuredClone(original);
  const readable = start.article.readable;
  const id = 'di-doc-' + (++uid);

  const resolved = () => describeDocument({ ...start.layers, [target]: draft });

  const title = el('h2', { id: id + '-t', text: 'Document settings' });
  // The bundle, in view on every tab while there is one: "APA 7 (customized) · figures inline". Nothing without one.
  const bundleLine = el('p', { class: 'di-doc-bundle-line', role: 'status', 'aria-live': 'polite', id: id + '-bundle-line', hidden: true });
  const error = el('p', { class: 'di-error', role: 'alert' });
  const cancel = el('button', { type: 'button', class: 'di-quiet', text: 'Cancel' });
  const applyLabel = String(bridge.applyLabel || 'Save').trim() || 'Save';
  const saves = applyLabel === 'Save';
  const save = el('button', { type: 'submit', class: 'di-primary', text: applyLabel });
  // Only what the buttons can't say (a host that keeps the settings when the page is saved, or not at all).
  const where = bridge.where ? el('p', { class: 'di-hint di-doc-where', id: id + '-where', text: bridge.where }) : null;
  const form = el('form', { method: 'dialog', class: 'di-doc-form', ...(where && { 'aria-describedby': where.id }) });
  const dialog = el('dialog', { class: 'di-dialog di-doc-dialog', 'aria-labelledby': title.id }, [form]);

  const top = el('div', { class: 'di-doc-top' }, [title, bundleLine]);
  if (!readable) top.append(el('p', { class: 'di-doc-warn', role: 'note', text: 'This page’s document: key is written on one line or as a single value, which the editor keeps as is. Change these settings in the file itself.' }));

  const rows = new Map();
  const row = s => {
    const rid = `${id}-${s.path.replace(/\W/g, '-')}`;
    const fromId = rid + '-from', hintId = rid + '-hint';
    const from = el('span', { class: 'di-doc-badge', id: fromId, hidden: true });
    const reset = el('button', { type: 'button', class: 'di-link-button di-doc-reset', text: 'Reset', hidden: true });
    const note = el('p', { class: 'di-doc-note', hidden: true });
    const long = s.hint && s.hint.length > LONG_HINT;
    const hint = s.hint ? el('p', { class: long ? 'di-sr' : 'di-hint', id: hintId, text: s.hint }) : null;
    const describedBy = [fromId, hint && hintId].filter(Boolean).join(' ');
    const meta = el('span', { class: 'di-doc-meta' }, [from, reset]);
    const head = label => el('div', { class: 'di-doc-head' }, [label, meta]);
    let control, read, write, extra = null, kids;
    if (s.type === 'choice' && s.choices.length <= 2) {
      // A pair of choices: radios, in a fieldset of their own so a screen reader names the question.
      const radios = s.choices.map((c, i) => {
        const r = el('input', { type: 'radio', name: rid, id: `${rid}-${i}`, value: String(c.value), disabled: !readable });
        r.addEventListener('change', () => changed(s, c.value));
        return { r, c, label: el('label', { for: `${rid}-${i}`, class: 'di-doc-radio' }, [r, document.createTextNode(' ' + c.label)]) };
      });
      control = el('fieldset', { class: 'di-doc-choice', 'aria-describedby': describedBy }, [el('legend', { class: 'di-doc-legend' }, [el('span', { text: s.label }), meta]), ...radios.map(x => x.label)]);
      read = () => radios.find(x => x.r.checked)?.c.value;
      write = v => radios.forEach(x => { x.r.checked = x.c.value === v; });
      kids = [control, hint, note];
    } else if (s.type === 'flag') {
      // A part that counts or not: a checkbox, its label beside it.
      control = el('input', { type: 'checkbox', id: rid, 'aria-describedby': describedBy, disabled: !readable });
      control.addEventListener('change', () => changed(s, control.checked));
      read = () => control.checked;
      write = v => { control.checked = v === true; };
      kids = [head(el('label', { for: rid, class: 'di-doc-check' }, [control, document.createTextNode(' ' + s.label)])), hint, note];
    } else if (s.type === 'count') {
      control = el('input', { type: 'number', id: rid, class: 'di-short', min: String(s.min || 0), max: String(s.max), step: '1', inputmode: 'numeric', placeholder: s.min ? String(s.default) : 'None', 'aria-describedby': describedBy, disabled: !readable });
      control.addEventListener('input', () => {
        const t = control.value.trim(), v = t === '' ? (s.min ? s.default : 0) : Number(t);
        if (!validValue(s, v)) { note.textContent = s.min ? `A whole number, ${s.min} or more.` : 'A whole number, 0 or more (0 for none).'; note.hidden = false; control.setAttribute('aria-invalid', 'true'); return; }
        control.removeAttribute('aria-invalid');
        changed(s, v);
      });
      read = () => (control.value.trim() === '' ? (s.min ? s.default : 0) : Number(control.value));
      write = v => { if (read() !== v) control.value = v ? String(v) : ''; };
      kids = [head(el('label', { for: rid, text: s.label })), control, hint, note];
    } else if (s.path === 'bundle') {
      // Start from: the bundles, and, once a setting a bundle set is changed, "APA 7 (customized)" (selected) with
      // "APA 7" beside it, which puts the bundle's values back after a confirm. The options are redrawn by sync().
      control = el('select', { id: rid, 'aria-describedby': describedBy, disabled: !readable });
      let shown = [];
      const draw = r => {
        const now = r.settings.bundle, custom = bundleChoiceLabel(r) !== (r.bundle?.label || '');
        shown = s.choices.flatMap(c => (custom && c.value === now ? [{ value: c.value, label: bundleChoiceLabel(r), kind: 'custom' }, { value: c.value, label: c.label, kind: 'restore' }] : [{ value: c.value, label: c.label, kind: '' }]));
        control.replaceChildren(...shown.map(c => el('option', { value: c.value, text: c.label, 'data-kind': c.kind })));
        control.selectedIndex = Math.max(0, shown.findIndex(c => c.value === now && c.kind !== 'restore'));
      };
      control.addEventListener('change', () => {
        const c = shown[control.selectedIndex];
        if (c?.kind === 'restore') restoreBundle(); else if (c) changed(s, c.value);
      });
      read = () => shown[control.selectedIndex]?.value;
      write = () => draw(resolved());
      kids = [head(el('label', { for: rid, text: s.label })), control, hint, note];
    } else if (s.type === 'choice') {
      control = el('select', { id: rid, 'aria-describedby': describedBy, disabled: !readable }, s.choices.map(c => el('option', { value: String(c.value), text: c.label })));
      control.addEventListener('change', () => changed(s, s.choices[control.selectedIndex].value));
      read = () => s.choices[control.selectedIndex]?.value;
      write = v => { const i = s.choices.findIndex(c => c.value === v); if (i >= 0) control.selectedIndex = i; };
      if (s.path === 'citations.style') extra = el('p', { class: 'di-hint di-doc-intext', id: rid + '-intext' });
      kids = [head(el('label', { for: rid, text: s.label })), control, extra, hint, note];
    } else if (s.type === 'set') {
      // Checkboxes, one per part, in a fieldset that names the question.
      const boxes = s.items.map((it, i) => {
        const c = el('input', { type: 'checkbox', id: `${rid}-${i}`, value: it.value, disabled: !readable });
        c.addEventListener('change', () => changed(s, s.items.filter((x, j) => boxes[j].c.checked).map(x => x.value)));
        return { c, it, label: el('label', { for: `${rid}-${i}`, class: 'di-doc-radio' }, [c, document.createTextNode(' ' + it.label)]) };
      });
      control = el('fieldset', { class: 'di-doc-choice di-doc-set', 'aria-describedby': describedBy }, [el('legend', { class: 'di-doc-legend' }, [el('span', { text: s.label }), meta]), ...boxes.map(x => x.label)]);
      read = () => s.items.filter((x, j) => boxes[j].c.checked).map(x => x.value);
      write = v => boxes.forEach(x => { x.c.checked = v.includes(x.it.value); });
      kids = [control, hint, note];
    } else if (s.type === 'order') {
      // A list in order, each part with Move up and Move down (buttons, so it works from the keyboard and a screen
      // reader names each); focus stays on the part moved.
      const labelId = rid + '-label';
      const list = el('ol', { class: 'di-doc-order', 'aria-labelledby': labelId, 'aria-describedby': describedBy });
      let value = [];
      const move = (part, by) => {
        const v = [...value], i = v.indexOf(part), j = i + by;
        if (i < 0 || j < 0 || j >= v.length) return;
        [v[i], v[j]] = [v[j], v[i]];
        changed(s, v);
        const name = s.items.find(x => x.value === part).label;
        bridge.announce(`${name} moved to ${j + 1} of ${v.length}.`);
        const again = list.querySelector(`[data-part="${part}"] [data-by="${by}"]`);
        (again && !again.disabled ? again : list.querySelector(`[data-part="${part}"] button:not([disabled])`))?.focus();
      };
      write = v => {
        if (sameValue(v, value, s) && list.childElementCount) return;
        value = endOrder({ placement: { end_order: v } });
        list.replaceChildren(...value.map((part, i) => {
          const name = s.items.find(x => x.value === part).label;
          const up = el('button', { type: 'button', class: 'di-quiet di-doc-move', 'data-by': '-1', 'aria-label': `Move ${name} up`, title: `Move ${name} up`, text: '↑', disabled: !readable || i === 0 });
          const down = el('button', { type: 'button', class: 'di-quiet di-doc-move', 'data-by': '1', 'aria-label': `Move ${name} down`, title: `Move ${name} down`, text: '↓', disabled: !readable || i === value.length - 1 });
          up.addEventListener('click', () => move(part, -1)); down.addEventListener('click', () => move(part, 1));
          return el('li', { 'data-part': part }, [el('span', { text: name }), up, down]);
        }));
      };
      read = () => value;
      control = list;
      kids = [head(el('span', { class: 'di-doc-label', id: labelId, text: s.label })), list, hint, note];
    } else {
      const listId = rid + '-list';
      const list = el('datalist', { id: listId }, (s.suggestions || []).filter(Boolean).map(w => el('option', { value: w })));
      // A word, a length (page.margin.*), or a header or footer's template (page.header.*, page.footer.*).
      control = el('input', { type: 'text', id: rid, class: s.type === 'template' ? 'di-slot-input' : 'di-short', list: s.suggestions ? listId : null, maxlength: String(s.max), autocomplete: 'off',
        spellcheck: s.type === 'template' ? 'true' : 'false', placeholder: s.placeholder || null, 'aria-describedby': describedBy, disabled: !readable });
      // A length without its unit gets the writer's own, said beside it while typing and written in the box on leaving.
      const lengthOf = () => readLength(control.value, typeof navigator === 'undefined' ? '' : navigator.language, { paper: !!s.range });
      const typed = () => (s.type === 'length' ? lengthOf().value : control.value);
      const unit = s.type === 'length' ? el('p', { class: 'di-hint di-doc-unit', role: 'status' }) : null;
      const sayUnit = () => { if (unit) { const r = lengthOf(); unit.textContent = r.guessed && validValue(s, r.value) ? `Read as ${r.value}.` : ''; } };
      control.addEventListener('input', () => {
        const v = typed();
        sayUnit();
        if (!validValue(s, v)) {
          note.textContent = s.range ? 'From 2in (50mm) to 393in (10 meters), such as 11in, 28cm, or 280mm.' : s.type === 'length' ? 'A length, such as 20mm, 2cm, 0.75in, or 54pt; empty for the paper’s own.' : s.type === 'template' ? 'Too long, or not one line.' : s.empty ? 'Too long, or not one line.' : 'Needs a word: it can’t be empty.';
          note.hidden = false; control.setAttribute('aria-invalid', 'true'); return;
        }
        control.removeAttribute('aria-invalid');
        changed(s, v);
      });
      if (unit) control.addEventListener('change', () => { if (validValue(s, typed())) control.value = typed(); sayUnit(); });
      read = typed;
      write = v => { if (typed() !== v) { control.value = v; sayUnit(); } };
      kids = [head(el('label', { for: rid, text: s.label })), control, unit, list, hint, note];
    }
    reset.addEventListener('click', () => {
      draft = withSetting(draft, s.path, undefined);
      if (draft && !Object.keys(draft).length) draft = original === undefined ? undefined : {};
      sync();
      const r = resolved();
      bridge.announce(`${s.label}: back to ${show(getPath(r.settings, s.path), s)}${sourceBadge(r, s.path, target) ? ` (${sourceBadge(r, s.path, target).toLowerCase()})` : ''}.`);
      (rows.get(s.path).focusable() || save).focus();
    });
    rows.set(s.path, { s, from, reset, note, write, read, control, extra,
      focusable: () => (control.tagName === 'FIELDSET' ? control.querySelector('input:checked') || control.querySelector('input') : control.tagName === 'OL' ? control.querySelector('button:not([disabled])') : control) });
    const div = el('div', { class: 'di-doc-row' + (s.type === 'flag' ? ' di-doc-flag' : ''), 'data-path': s.path }, kids.filter(Boolean));
    if (long) div.title = s.hint;
    return div;
  };

  // The bundle in the General tab: what it sets, and what was changed since.
  const bundleList = el('ul', { class: 'di-doc-bundle-list', 'aria-label': 'What the bundle sets' });
  const bundleBox = el('div', { class: 'di-doc-bundle' }, [bundleList]);
  // Choosing the bundle again ("APA 7" beside "APA 7 (customized)"): this document's changes to what it sets go,
  // after a confirm that says how many. A change made by the site or collection isn't this document's to undo.
  const ask = typeof bridge.confirm === 'function' ? bridge.confirm : m => globalThis.confirm?.(m) ?? false;
  function restoreBundle() {
    const r = resolved();
    if (!r.bundle) return;
    const mine = r.bundle.changed.filter(p => getPath(draft, p) !== undefined);
    if (!mine.length) { bridge.announce(`The changes to ${r.bundle.label} come from the site, not this document.`); sync(); return; }
    if (!ask(`Use ${r.bundle.label}’s values again? This undoes ${mine.length} change${mine.length === 1 ? '' : 's'}.`)) { sync(); return; }
    for (const p of mine) draft = withSetting(draft, p, undefined);
    sync();
    bridge.announce(`${r.bundle.label}: ${mine.length} change${mine.length === 1 ? '' : 's'} undone.`);
  }

  // Tabs on the left (across the top in a narrow window): a tab list (arrow keys move and show; Home and End).
  const tablist = el('div', { role: 'tablist', 'aria-orientation': 'vertical', 'aria-label': 'Settings', class: 'di-doc-tabs' });
  const panels = el('div', { class: 'di-doc-panels' });
  const disclosures = [], samples = [];
  // A tab's example: a small box of [what, how it reads] lines, redrawn by sync(); hidden when it has nothing to show
  // (Citations without citation.inator's compiler, What counts without a count).
  const SAMPLE_TABS = ['numbering', 'placement', 'citations', 'counts'];
  function makeSample(tab) {
    const titleId = `${id}-ex-${tab}`;
    const lines = el('dl', { class: 'di-doc-sample-lines', 'aria-live': 'polite' });
    const box = el('aside', { class: 'di-doc-sample', 'aria-labelledby': titleId, 'data-tab': tab }, [el('p', { class: 'di-doc-sample-title', id: titleId, text: 'Example' }), lines]);
    const draw = r => {
      let said = [];
      if (tab === 'citations') {
        const c = typeof bridge.citeSample === 'function' ? bridge.citeSample(r.settings) : null;
        if (c) said = [['In the text', c.inText], [r.settings.citations.heading || c.heading || 'References', c.entry]];
      } else if (tab === 'counts') {
        if (typeof bridge.wordCount === 'function') said = [['This page', bridge.wordCount(r.settings)]];
      } else said = tabExample(tab, r.settings, bridge.refNames || {});
      box.hidden = !said.length;
      const text = said.map(x => x.join(': ')).join('\n');
      if (lines.dataset.said === text) return;
      lines.dataset.said = text;
      lines.replaceChildren(...said.flatMap(([k, v]) => [el('dt', { text: k }), el('dd', { text: v })]));
    };
    return { box, draw, tab };
  }
  let pageUI = null;
  const tabs = DOCUMENT_TABS.map(t => {
    const tab = el('button', { type: 'button', role: 'tab', id: `${id}-tab-${t.id}`, 'aria-controls': `${id}-panel-${t.id}`, 'aria-selected': 'false', tabindex: '-1', text: t.label, class: 'di-doc-tab', 'data-tab': t.id });
    const panel = el('div', { role: 'tabpanel', id: `${id}-panel-${t.id}`, 'aria-labelledby': tab.id, class: 'di-doc-panel', hidden: true, 'data-tab': t.id });
    const mine = SETTINGS.filter(s => t.groups.includes(s.group));
    const tucked = new Set((t.more || []).flatMap(m => m.paths));
    const common = mine.filter(s => !tucked.has(s.path));
    panel.append(el('h3', { class: 'di-doc-panel-title', text: t.label }));
    // The settings, and beside them (above them in a narrow dialog) the tab's live example, if it has one.
    const body = el('div', { class: 'di-doc-settings' });
    if (!mine.length) body.append(el('p', { class: 'di-hint di-doc-empty', text: t.empty || 'Nothing to set here yet.' }));
    if (t.id === 'page' && mine.length) {
      // Page: paper, the headers and footers chosen on a small page, first pages, then margins and numbering tucked
      // away (page-settings.js).
      pageUI = pageSection({ el, rowEls: new Map(mine.map(s => [s.path, row(s)])), rows, id, readable, sample: bridge.pageSample, setupFor: bridge.pageSetup, announce: bridge.announce, change: changedAll,
        disclosure: o => makeDisclosure(el, { ...o, key: 'document-settings:' + o.key, store }),
        editInText: typeof bridge.editSlot === 'function' ? path => editSlot(path) : null });
      for (const d of pageUI.disclosures) disclosures.push(d);
      body.append(pageUI.element);
    } else if (t.id === 'counts') {
      // Which parts count: a compact grid of checkboxes, then the word limit and the rest.
      const parts = common.filter(s => s.type === 'flag');
      if (parts.length) body.append(el('fieldset', { class: 'di-doc-group di-doc-parts' }, [el('legend', { text: 'Counted in the word count' }), ...parts.map(row)]));
      for (const s of common.filter(s => s.type !== 'flag')) body.append(row(s));
    } else for (const s of common) body.append(row(s));
    if (t.id === 'general') body.append(bundleBox);
    for (const m of t.more || []) {
      const held = mine.filter(s => m.paths.includes(s.path));
      if (!held.length) continue;
      const d = makeDisclosure(el, { key: 'document-settings:' + m.key, label: m.label, store, kids: held.map(row) });
      d.paths = held.map(s => s.path);
      disclosures.push(d);
      body.append(d);
    }
    const sample = SAMPLE_TABS.includes(t.id) ? makeSample(t.id) : null;
    if (sample) { samples.push(sample); panel.append(el('div', { class: 'di-doc-split' }, [body, sample.box])); }
    else panel.append(body);
    tablist.append(tab); panels.append(panel);
    return { tab, panel, t };
  });
  let current = -1;
  const showTab = (i, focus) => {
    tabs.forEach((x, j) => { x.tab.setAttribute('aria-selected', String(i === j)); x.tab.tabIndex = i === j ? 0 : -1; x.panel.hidden = i !== j; });
    if (i !== current) panels.scrollTop = 0;
    current = i;
    try { store?.setItem(TAB_KEY, tabs[i].t.id); } catch { /* not remembered */ }
    if (focus) tabs[i].tab.focus();
  };
  tabs.forEach((x, i) => {
    x.tab.addEventListener('click', () => showTab(i, true));
    x.tab.addEventListener('keydown', e => { const to = tabKey(e.key, i, tabs.length); if (to === null) return; e.preventDefault(); showTab(to, true); });
  });
  // Across the top in a narrow window (editor.css does the layout); the orientation follows.
  const narrow = typeof matchMedia === 'function' ? matchMedia('(max-width: 40rem)') : null;
  const orient = () => tablist.setAttribute('aria-orientation', narrow?.matches ? 'horizontal' : 'vertical');
  orient(); narrow?.addEventListener?.('change', orient);

  const unknown = start.article.kept.concat(describeDocument({ [target]: original }).notes.filter(n => n.layer === target && n.problem === 'unknown').map(n => n.path));
  const foot = el('div', { class: 'di-doc-foot' }, [error,
    unknown.length ? el('p', { class: 'di-hint di-doc-kept', text: `Also in this document’s settings, kept as written: ${unknown.join(', ')}.` }) : null,
    el('div', { class: 'di-actions' }, [where, cancel, save].filter(Boolean))].filter(Boolean));
  form.append(top, el('div', { class: 'di-doc-body' }, [tablist, panels]), foot);

  function changed(s, v) {
    draft = withSetting(draft, s.path, v);
    sync();
  }
  // Several settings in one step ({ path: value }): a custom paper's sides, turned.
  function changedAll(values) {
    for (const [path, v] of Object.entries(values)) draft = withSetting(draft, path, v);
    sync();
  }

  // Bring every row, the bundle, the summaries, the example, Save, and the preview up to date with the draft.
  function sync() {
    const r = resolved();
    for (const x of samples) x.draw(r);
    // With citation.inator's own example on the Citations tab, the line on the in-text form isn't needed.
    const citeShown = samples.some(x => x.tab === 'citations' && !x.box.hidden);
    for (const [path, row] of rows) {
      // What removing this one setting would give: the layers below and, here, the document's bundle.
      const mine = getPath(draft, path), v = getPath(r.settings, path);
      const set = mine !== undefined && validValue(row.s, mine);
      const upHere = set ? describeDocument({ ...start.layers, [target]: withSetting(draft, path, undefined) }) : r;
      const was = getPath(upHere.settings, path);
      if (row.extra) { const k = inTextKind(v); row.extra.textContent = k ? `Cites in the text: ${k}.` : 'Cites in the text as the site’s style does.'; row.extra.hidden = !!citeShown; }
      row.write(v);
      if (row.control.getAttribute('aria-invalid') === 'true' && validValue(row.s, row.read())) row.control.removeAttribute('aria-invalid');
      // The badge: only when the value isn't the built-in default.
      const badge = sourceBadge(r, path, target, set);
      row.from.textContent = badge;
      row.from.hidden = !badge;
      row.from.dataset.layer = set ? 'here' : r.from[path] || 'builtIn';
      row.reset.hidden = !set || !readable;
      const back = `${show(was, row.s)}${sourceBadge(upHere, path, target) ? `, ${sourceBadge(upHere, path, target).toLowerCase()}` : ', the built-in default'}`;
      row.reset.title = `Use ${back}`;
      row.reset.setAttribute('aria-label', `${row.s.label}: reset to ${back}`);
      if (mine !== undefined && !validValue(row.s, mine)) {
        row.note.textContent = `This document says ${show(mine, null)}, which this setting doesn’t take: kept as written, and the inherited value used.`;
        row.note.hidden = false;
      } else if (row.control.getAttribute('aria-invalid') !== 'true') row.note.hidden = true;
    }
    for (const d of disclosures) d.setSummary(peekOf(d.paths, r.settings));
    // The bundle, and what has been changed since it was chosen.
    bundleLine.textContent = bundleLineText(r);
    bundleLine.hidden = !r.bundle;
    if (r.bundle) {
      const def = BUNDLES[r.bundle.id];
      bundleLine.dataset.bundle = r.bundle.id;
      bundleList.replaceChildren(...r.bundle.sets.map(p => {
        const s = SETTINGS.find(x => x.path === p), own = getPath(def.settings, p), now = getPath(r.settings, p);
        const changedHere = !sameValue(own, now, s);
        return el('li', { class: changedHere ? 'di-doc-changed' : '' }, [document.createTextNode(`${s.label}: ${show(own, s)}`),
          changedHere ? el('strong', { text: ` (changed: ${show(now, s)})` }) : null].filter(Boolean));
      }));
      bundleBox.hidden = false;
    } else {
      delete bundleLine.dataset.bundle;
      bundleList.replaceChildren(); bundleBox.hidden = true;
    }
    const dirty = readable && documentChanges(original, draft).paths.length > 0;
    if (dirty) { save.removeAttribute('aria-disabled'); save.removeAttribute('title'); }
    else { save.setAttribute('aria-disabled', 'true'); save.title = readable ? 'Nothing has changed yet' : 'These settings can’t be changed here'; }
    error.textContent = '';
    pageUI?.update(r.settings);
    bridge.preview(draft);
  }
  // "Edit for this section in the text" (Page): what was changed here is kept (saved or applied), then the dialog
  // closes and the editor goes to the block.
  function editSlot(path) {
    const dirty = readable && documentChanges(original, draft).paths.length > 0;
    if (dirty) {
      try { bridge.save(draft); } catch (err) { error.textContent = (saves ? 'Not saved: ' : 'Not applied: ') + (err?.message || err); return; }
    }
    close(dirty);
    bridge.editSlot(path);
  }

  let closed = false;
  function close(kept) {
    if (closed) return;
    closed = true;
    narrow?.removeEventListener?.('change', orient);
    if (!kept) bridge.cancel();
    dialog.close(); dialog.remove();
    if (opener && opener.isConnected && typeof opener.focus === 'function' && !opener.closest('.di-menu')) opener.focus();
    else bridge.focus?.();
  }
  cancel.addEventListener('click', () => close(false));
  dialog.addEventListener('cancel', e => { e.preventDefault(); close(false); });
  form.addEventListener('submit', e => {
    e.preventDefault();
    if (save.getAttribute('aria-disabled') === 'true') { bridge.announce(save.title + '.'); return; }
    try {
      const { paths } = documentChanges(original, draft);
      bridge.save(draft);
      close(true);
      bridge.announce(`Document settings ${saves ? 'saved' : 'applied'}: ${paths.length} change${paths.length === 1 ? '' : 's'}.`);
    } catch (err) { error.textContent = (saves ? 'Not saved: ' : 'Not applied: ') + (err?.message || err); }
  });

  // The tab to open on: the one asked for, else the session's last, else General.
  let remembered = null;
  try { remembered = store?.getItem(TAB_KEY); } catch { /* none */ }
  const asked = bridge.focusSetting && pageUI && bridge.focusSetting.startsWith('page.') ? 'page' : bridge.tab;
  const want = [asked, remembered].map(k => tabs.findIndex(x => x.t.id === k)).find(i => i >= 0);
  showTab(want ?? 0, false);

  bridge.root.append(dialog);
  sync();
  dialog.showModal();
  if (bridge.focusSetting && rows.has(bridge.focusSetting) && pageUI && tabs[current].t.id === 'page') pageUI.focusSlot(bridge.focusSetting);
  else tabs[current].tab.focus({ preventScroll: true });
  return dialog;
}
