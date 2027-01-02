/* draft.inator: the Figure dialog, for an image or a live figure ({figure js:<name> | …}), once the host has registered
   a renderer (without one, a figure opens the plain block dialog, as before). One dialog for both: a segmented choice
   at the top, Image or Live figure, and switching keeps what the two share (alt text, caption, credit, license,
   source, label, and layout). An image has the Figure block's image field. A live figure has a renderer to choose
   (when inserting; a select only for two or more, one is named in plain text, "Draws: Wave"), its settings as a form drawn from the renderer's parameters (typed inputs with their ranges and
   help, choices as selects), and the figure drawn as the settings change.

   Two panels (Randal's review): the form on the left; on the right, "How it looks" (the drawing, or the image) above
   "What it writes" (the exact tag, read-only, updated as fields change). When the dialog is narrow they stack: the
   look on top, then the form, then What it writes, which can be closed. A container query decides, so it follows the
   dialog's own width. The form is one column that scrolls; the buttons stay in view.
   The top of the form is always in view and holds, in order, the image chooser (or the renderer, when inserting a
   live figure), the alt text, the caption, and the label: alt text and label are required and the caption nearly so,
   and a disclosure never hides a required field (Randal, 25 Dec 2026). The rest are disclosures, each with a one-line
   summary when closed: Settings (live figures; open when inserting and closed when editing, Randal: "don't mess with
   it"), Credit (credit, license, and source, closed; the license has a quick menu of standard licenses beside it, and
   free text still works), and Layout (align, width, wrap, closed). Their open or closed state is remembered for the
   session. A field with a problem inside a closed disclosure opens it, and its summary is marked "Needs a fix". What
   Save complains about is said beside the buttons, which are always in view, and the field is marked.

   It writes the one {figure …} line and changes only what was changed: a setting not touched keeps its spelling
   (.60 stays .60), and settings the renderer doesn't know are reported and kept as written, never dropped.
   Only the host's registered renderers run (js-figures.js); nothing in the text is ever run. Loaded when opened.
   No inline event handlers. */
import { parseFigure, setOption, patchFigure, readParams, readValue, coerceParam, formatParam, renderFigure, SHARED_OPTIONS, DEFAULT_TIMEOUT } from './js-figures.js';
import { savedWords, differencesText } from './saved-figures.js';

// The Figure block's options as one list of pieces after the source ("a:1 | b:2"), with one set.
function setExtra(extra, key, raw) {
  const fig = setOption(parseFigure('x' + (extra ? ' | ' + extra : '')), key, raw);
  return fig.pieces.slice(1).map(p => p.trim()).filter(Boolean).join(' | ');
}
const LABEL = /^fig:[a-z0-9][a-z0-9_-]*$/;
/** The Figure fields a figure's layout is made of: in the Layout disclosure. */
export const LAYOUT_FIELDS = Object.freeze(['align', 'width', 'wrap']);
/**
 * The Figure dialog's labels, short (Randal: a label names the field, it doesn't narrate): each field's explanation is
 * its placeholder and its hover title. The Figure block's own labels, which Sveltia shows, are unchanged.
 * @param {'image'|'live'} kind
 * @returns {Record<string, { label: string, placeholder?: string, title?: string }>}
 */
export function shortLabels(kind) {
  const alt = `What the ${kind === 'live' ? 'figure' : 'image'} shows, for people who can't see it`;
  return {
    alt: { label: 'Alt text', placeholder: alt, title: alt },
    credit: { label: 'Credit', placeholder: 'Who made it', title: 'Who made it' },
    licence: { label: 'License', placeholder: 'Such as \u201cCC BY 4.0\u201d, or \u201cUsed with permission\u201d', title: 'Such as \u201cCC BY 4.0\u201d, or \u201cUsed with permission\u201d' },
    source: { label: 'Source', placeholder: 'A web address or a collection', title: 'Where it came from: a web address or a collection' },
    label: { label: 'Label', placeholder: 'fig:depth', title: 'To refer to it as {ref fig:\u2026}, such as fig:depth; it is numbered automatically' },
    wrap: { label: 'Let text wrap around it' },
    extra: { label: 'Other settings (kept as written)' }
  };
}

/**
 * How the dialog offers the renderers: with one, its name as plain text ("Draws: Wave", the js: name beside it, small
 * and muted); with two or more, a select. Null when there are none.
 * @param {Map<string, { label?: string }>} renderers
 * @returns {null|{ select: false, text: string, source: string }|{ select: true, options: { value: string, text: string }[] }}
 */
export function rendererChoice(renderers) {
  const list = [...(renderers || new Map())];
  if (!list.length) return null;
  if (list.length === 1) {
    const [n, r] = list[0];
    return isSaved(r) ? { select: false, text: `Saved: ${r.label || n}`, source: null } : { select: false, text: `Draws: ${r?.label || n}`, source: `js:${n}` };
  }
  return { select: true, options: list.map(([n, r]) => ({ value: n, text: isSaved(r) ? `${r.label || n} (saved)` : `${r?.label || n} (js:${n})` })) };
}
/** A renderer that draws a result the app kept, and never works it out again (`saved: true`). */
export const isSaved = r => r?.saved === true;
/** What the Figure dialog calls the figures an app draws: live, saved, or both, by the renderers it has. */
export function drawnKind(renderers) {
  const list = [...(renderers || new Map()).values()], saved = list.filter(isSaved).length;
  return !saved ? 'Live figure' : saved === list.length ? 'Saved figure' : 'Live or saved figure';
}

/** The Figure fields always in view at the top of the form, in order, after the image chooser (or the renderer). */
export const TOP_FIELDS = Object.freeze(['alt', 'caption', 'label']);
/** The Figure fields in each disclosure (the image, alt text, caption, and label stay at the top, outside them). */
export const GROUPS = Object.freeze({ credit: Object.freeze(['credit', 'licence', 'source']), layout: LAYOUT_FIELDS });
/** Where the disclosures' open or closed state is kept for the session (sessionStorage). */
export const DISCLOSURE_KEY = 'draft-inator:figure-dialog';
/** The license quick menu's standard licenses, in order; a host adds its own with mountEditor's `figures.licenses`. */
export const LICENSES = Object.freeze(['CC BY 4.0', 'CC BY-SA 4.0', 'CC BY-NC 4.0', 'CC BY-ND 4.0', 'CC BY-NC-SA 4.0', 'CC0 1.0', 'Public domain', 'All rights reserved']);

/**
 * The license quick menu's choices: the standard ones (LICENSES), then the host's (strings, or { value, label }), each
 * once (a host's entry with a standard one's value, in any case, replaces nothing and isn't repeated).
 * @param {Array<string|{ value: string, label?: string }>} [extra]
 * @returns {{ value: string, label: string }[]}
 */
export function licenseChoices(extra = []) {
  const out = [], seen = new Set();
  for (const c of [...LICENSES, ...(Array.isArray(extra) ? extra : [])]) {
    const value = String(typeof c === 'object' && c ? c.value ?? '' : c ?? '').trim();
    if (!value || seen.has(value.toLowerCase())) continue;
    seen.add(value.toLowerCase());
    out.push({ value, label: String(typeof c === 'object' && c.label ? c.label : value) });
  }
  return out;
}

/**
 * Whether each disclosure starts open: the session's remembered choice, else Credit and Layout closed, What it writes open, and Settings open when inserting and closed when editing (remembered apart). Settings
 * with problems open anyway, so they are seen.
 * @param {{ editing: boolean, remembered?: { layout?: boolean, credit?: boolean, writes?: boolean, settingsInsert?: boolean, settingsEdit?: boolean }, problems?: boolean }} o
 * @returns {{ settings: boolean, credit: boolean, layout: boolean, writes: boolean }}
 */
export function disclosureStates({ editing, remembered = {}, problems = false }) {
  const kept = remembered[editing ? 'settingsEdit' : 'settingsInsert'];
  const or = (k, d) => (typeof remembered[k] === 'boolean' ? remembered[k] : d);
  return { settings: problems || (typeof kept === 'boolean' ? kept : !editing), credit: or('credit', false), layout: or('layout', false), writes: or('writes', true) };
}

/** The remembered states (`store`: sessionStorage, or anything with getItem and setItem). Never throws. */
export function readDisclosures(store) {
  try { const v = JSON.parse(store?.getItem(DISCLOSURE_KEY) || '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; }
}
/** Remember one disclosure's state for the session: `which` is 'credit', 'layout', 'writes',
 * 'settingsInsert', or 'settingsEdit' (or 'kind', with 'image' or 'live': what a new figure starts as). */
export function rememberDisclosure(store, which, open) {
  try { store?.setItem(DISCLOSURE_KEY, JSON.stringify({ ...readDisclosures(store), [which]: which === 'kind' ? String(open) : !!open })); } catch { /* storage off: not remembered */ }
}

/**
 * A renderer's settings in a line, for the closed disclosure: "amplitude .60, frequency 2, color blue". Each as written
 * in the figure, or its default (marked) when it isn't written; settings the renderer doesn't know follow, as written.
 * @param {object|null} renderer
 * @param {string} extra  The figure's other options, as the Figure block holds them ("amplitude:.60 | frequency:2").
 */
export function settingsSummary(renderer, extra) {
  const fig = parseFigure('x' + (extra ? ' | ' + extra : ''));
  const said = [], seen = new Set();
  for (const [k, spec] of Object.entries(renderer?.params || {})) {
    const o = fig.options.find(x => x.key === k);
    if (o) { said.push(`${k} ${o.value}`); seen.add(k); }
    else if (spec.default !== undefined) said.push(`${k} ${spec.type === 'boolean' ? (spec.default ? 'yes' : 'no') : spec.default} (default)`);
  }
  for (const o of fig.options) if (!seen.has(o.key) && !SHARED_OPTIONS.includes(o.key)) said.push(o.key ? `${o.key} ${o.value}` : o.raw);
  return said.join(', ') || 'No settings';
}

/** The layout in a line, for its closed disclosure: "Center, full width, text wraps", or "The site's defaults". */
export function layoutSummary(data) {
  const width = { third: 'a third of the width', half: 'half width', 'two-thirds': 'two-thirds width', full: 'full width' };
  const bits = [data.align && data.align[0].toUpperCase() + data.align.slice(1), data.width && (width[data.width] || data.width),
    data.wrap === true || data.wrap === 'yes' ? 'text wraps' : null].filter(Boolean);
  return bits.length ? bits.join(', ') : 'The site\'s defaults';
}

/** The credit in a line, for its closed disclosure: "Ann Cox, CC BY 4.0, archive.org", or "None given". */
export function creditSummary(data) {
  const bits = ['credit', 'licence', 'source'].map(k => readValue(String(data[k] || '')).trim()).filter(Boolean);
  return bits.length ? bits.join(', ') : 'None given';
}

/** The fields an image and a live figure share: kept when switching between them. */
export const SHARED_FIELDS = Object.freeze(['alt', 'caption', 'credit', 'licence', 'source', 'label', ...LAYOUT_FIELDS]);

/**
 * The figure's data switched to the other kind, keeping the shared fields (SHARED_FIELDS). `target` is what that kind
 * had before (when switching back), or a fresh figure of that kind; its own fields (an image's path, a live figure's
 * renderer and settings) come from it. A label is kept, or the target's used when there is none.
 * @param {object} data  The Figure block's data now.
 * @param {object} target  The other kind's data.
 */
export function switchKind(data, target) {
  const out = { ...target };
  for (const k of SHARED_FIELDS) if (data[k] !== undefined && data[k] !== '') out[k] = data[k]; else if (k !== 'label') delete out[k];
  if (!out.label && target.label) out.label = target.label;
  delete out.order;   // the option order of the tag the dialog opened with belongs to that kind
  return out;
}

/**
 * Open the dialog: to insert a figure at the caret, or to edit the one `range` covers.
 * @param {object} editor  The editor's bridge: { el, root, getText, getSelection, replace(a, b, text, sel), announce,
 *   focus, figure (the Figure block), forms (window.DraftForms), renderers() → Map, theme() → object, timeout?,
 *   labelsTaken(exceptStart) → Set, store? (sessionStorage), imageURL?(path) → string|null (where the image is shown
 *   from), licenses? (the host's extra licenses for the quick menu) }.
 * @param {{ start: number, end: number, match: string[] } | null} range  The figure to edit, or null to insert.
 * @param {{ kind?: 'image'|'live' }} [o]  Which kind a new figure starts as (live, when the page has a renderer).
 */
export function openJsFigure(editor, range = null, { look: startLook = false, kind: startKind } = {}) {
  const { el, figure, forms } = editor;
  const renderers = editor.renderers();
  const store = editor.store === undefined ? globalThis.sessionStorage : editor.store;
  const opener = document.activeElement;
  const raw = range ? range.match[0] : null;
  const taken = editor.labelsTaken(range ? range.start : -1);
  const first = [...renderers.keys()][0];
  const opened = range ? parseFigure(raw) : null;
  const remembered = readDisclosures(store);
  // A new figure starts as asked, else as the last one inserted this session, else as an image.
  let kind = range ? (opened.name ? 'live' : 'image') : !renderers.size ? 'image' : (startKind || (remembered.kind === 'live' ? 'live' : 'image'));
  const editingLive = !!(range && opened.name);   // an existing live figure keeps its renderer
  let data = range ? figure.fromBlock(range.match) : kind === 'live' ? fresh(first) : { src: '', alt: '' };
  let name = kind === 'live' ? parseFigure(figure.toBlock(data)).name : first;
  const written = editingLive ? readParams(opened, renderers.get(name) || {}).written : {};
  const stash = { image: null, live: null };   // what the other kind had, for switching back
  const fieldErrors = {};

  function fresh(n) {   // a new live figure: every parameter written with its default, and a label of its own
    const r = renderers.get(n), extra = Object.entries(r?.params || {}).filter(([, s]) => s.default !== undefined).map(([k, s]) => k + ':' + formatParam(s, s.default)).join(' | ');
    let label = 'fig:' + n, i = 2;
    while (taken.has(label)) label = `fig:${n}-${i++}`;
    return { src: 'js:' + n, alt: '', label, extra };
  }

  const title = el('h2', { id: 'di-jsfig-title', text: range ? 'Edit figure' : 'Insert a figure' });
  // Image or live figure: two radios drawn as the editor's segmented control (arrow keys move between them, as radios
  // do). Without a renderer on the page there is only Image, and the choice isn't shown.
  const kindImage = el('input', { type: 'radio', name: 'di-jsfig-kind', id: 'di-jsfig-kind-image', value: 'image', checked: kind === 'image' });
  const kindLive = el('input', { type: 'radio', name: 'di-jsfig-kind', id: 'di-jsfig-kind-live', value: 'live', checked: kind === 'live' });
  const kindRow = el('fieldset', { class: 'di-jsfig-kind' }, [el('legend', { class: 'di-sr', text: 'What kind of figure' }),
    el('div', { class: 'di-seg' }, [kindImage, el('label', { for: kindImage.id, text: 'Image' }), kindLive, el('label', { for: kindLive.id, text: drawnKind(renderers) })])]);
  if (!renderers.size) kindRow.hidden = true;
  // The renderer: a select only when there are two or more to choose from; with one, its name as plain text.
  const choice = rendererChoice(renderers);
  const picker = el('select', { id: 'di-jsfig-renderer' },
    (choice?.options || []).map(c => el('option', { value: c.value, text: c.text, selected: c.value === name })));
  const pickRow = choice && !choice.select
    ? el('div', { class: 'di-jsfig-pick di-jsfig-pick-one' }, [el('span', { class: 'di-jsfig-draws', text: choice.text }),
      choice.source && el('code', { class: 'di-jsfig-key', text: choice.source, title: `Drawn by the site's code, ${choice.source}` })].filter(Boolean))
    : el('div', { class: 'di-jsfig-pick' }, [el('label', { for: picker.id, text: 'What it draws' }), picker]);
  const imageBox = el('div', { class: 'di-jsfig-image' });
  const describeBox = el('div', { class: 'di-jsfig-describe' });   // alt text and caption
  const labelBox = el('div', { class: 'di-jsfig-label' });
  // A disclosure: its title, a mark when something in it needs a fix, and what it holds in a line when closed.
  const group = (key, heading, box) => {
    const sum = el('span', { class: 'di-jsfig-sum' });
    const flag = el('span', { class: 'di-jsfig-flag', text: 'Needs a fix', hidden: true });
    const d = el('details', { class: `di-jsfig-disclosure di-jsfig-${key}` }, [el('summary', {}, [el('span', { class: 'di-jsfig-sum-title', text: heading }), flag, sum]), box]);
    return { d, sum, flag, box };
  };
  const params = el('div', { class: 'di-jsfig-params' });
  const G = {
    settings: group('settings', 'Settings', params),
    credit: group('credit', 'Credit', el('div', { class: 'di-jsfig-credit-fields' })),
    layout: group('layout', 'Layout', el('div', { class: 'di-jsfig-layout-fields' })),
    writes: group('writes', 'What it writes', el('div', { class: 'di-jsfig-writes-body' }))
  };
  const settings = G.settings.d, layout = G.layout.d;
  const extraBox = el('div', { class: 'di-jsfig-extra' });
  const shown = el('div', { class: 'di-jsfig-shown di-article' });
  const lookCaption = el('p', { class: 'di-jsfig-look-caption' });
  const status = el('p', { class: 'di-jsfig-status hint', 'aria-live': 'polite' });
  // A figure whose drawing the app keeps (the host's figures.savedSVG): the saved one, or a new one with these settings.
  // Both can be looked at, and what differs is listed, before Save changes anything.
  const figureNow = tag => ({ name, label: data.label || null, tag, renderer: renderers.get(name) });
  const startsNew = editingLive && !!editor.drawnNow?.({ name, label: data.label || null, tag: raw });
  let drawingShown = startsNew ? 'new' : 'saved', kept = null;
  const useSaved = el('input', { type: 'radio', name: 'di-jsfig-drawing', id: 'di-jsfig-use-saved', value: 'saved', checked: !startsNew });
  const useNew = el('input', { type: 'radio', name: 'di-jsfig-drawing', id: 'di-jsfig-use-new', value: 'new', checked: startsNew });
  const whichBox = el('fieldset', { class: 'di-jsfig-which', hidden: true }, [el('legend', { class: 'di-sr', text: 'Which drawing to show' }),
    el('label', { for: useSaved.id }, [useSaved, document.createTextNode(' The saved figure')]), el('label', { for: useNew.id }, [useNew, document.createTextNode(' A new drawing')])]);
  const differs = el('p', { class: 'di-jsfig-differs hint', id: 'di-jsfig-differs' });
  for (const r of [useSaved, useNew]) r.addEventListener('change', () => { if (r.checked) { drawingShown = r.value; update(); } });
  const look = el('div', { class: 'di-jsfig-look' }, [el('h3', { class: 'di-jsfig-side-title', id: 'di-jsfig-look', text: 'How it looks' }), whichBox, differs, shown, lookCaption, status]);
  // What it writes: the exact tag, read-only, wrapping; a disclosure, so a narrow dialog can fold it away.
  const out = el('output', { class: 'di-code di-jsfig-tag', 'aria-label': 'The figure tag this writes' });
  G.writes.box.append(out);
  const problem = el('p', { class: 'di-error di-jsfig-problem', id: 'di-jsfig-problem', role: 'alert' });
  const cancel = el('button', { type: 'button', class: 'di-quiet', text: 'Cancel' });
  const save = el('button', { type: 'submit', class: 'di-primary', text: range ? 'Save' : 'Insert' });
  const fields = el('div', { class: 'di-jsfig-fields' }, [el('div', { class: 'di-jsfig-top' }, [pickRow, imageBox, describeBox, labelBox]),
    settings, G.credit.d, layout, extraBox]);
  const side = el('div', { class: 'di-jsfig-side' }, [look, G.writes.d]);
  const body = el('div', { class: 'di-jsfig-body' }, [kindRow, el('div', { class: 'di-jsfig-grid' }, [fields, side])]);
  const form = el('form', { method: 'dialog', class: 'di-jsfig-form' }, [title, body, el('div', { class: 'di-actions' }, [problem, cancel, save])]);
  const dialog = el('dialog', { class: 'di-dialog di-jsfig-dialog', 'aria-labelledby': 'di-jsfig-title' }, [form]);
  editor.root.append(dialog);

  // The disclosures: as remembered for the session, else the defaults (disclosureStates). Only a writer's own opening
  // or closing is remembered (a toggle event also follows the dialog's own setting of it).
  const problemsAtOpen = editingLive && renderers.get(name) ? readParams(opened, renderers.get(name)).errors.length > 0 : false;
  const start = disclosureStates({ editing: !!range, remembered, problems: problemsAtOpen });
  const state = {};
  const memoryKey = which => (which === 'settings' ? (range ? 'settingsEdit' : 'settingsInsert') : which);
  const setOpen = (which, open) => { state[which] = open; G[which].d.open = open; };
  for (const which of Object.keys(G)) {
    setOpen(which, start[which]);
    G[which].d.addEventListener('toggle', () => { const d = G[which].d; if (d.open !== state[which]) { state[which] = d.open; rememberDisclosure(store, memoryKey(which), d.open); } });
  }

  // The Figure block's own fields, drawn by its form: the shared ones, the layout, and (for an image) its path and any
  // other options it holds.
  const spec = n => figure.fields.find(f => f.name === n);
  const draw = (names, box) => { const short = shortLabels(kind); forms.drawForm({ fields: names.map(n => spec(n) && { ...spec(n), ...(short[n] || {}) }).filter(Boolean) }, box, data, () => update()); };
  function drawShared() {
    imageBox.textContent = '';
    if (kind === 'image') draw(['src'], imageBox);
    draw(['alt', 'caption'], describeBox);
    draw(['label'], labelBox);
    for (const g of ['credit', 'layout']) draw(GROUPS[g], G[g].box);
    draw(kind === 'image' ? ['extra'] : [], extraBox);
    licenseMenu();
  }

  // The license's quick menu: a small chevron button beside the field, listing standard licenses (and the host's).
  // Choosing one fills the field, as typing would; the field still takes any text.
  const choices = licenseChoices(editor.licenses);
  function licenseMenu() {
    const row = G.credit.box.children[GROUPS.credit.indexOf('licence')];
    const input = row?.querySelector('input, textarea');
    if (!input) return;
    const menuId = 'di-jsfig-licenses';
    const button = el('button', { type: 'button', class: 'di-license-button', 'aria-label': 'Standard licenses', title: 'Standard licenses',
      'aria-haspopup': 'menu', 'aria-expanded': 'false', 'aria-controls': menuId });
    const menu = el('div', { class: 'di-license-menu', id: menuId, role: 'menu', 'aria-label': 'Standard licenses', hidden: true });
    const items = choices.map(c => el('button', { type: 'button', role: 'menuitemradio', tabindex: '-1', 'data-value': c.value, text: c.label }));
    menu.append(...items);
    const wrap = el('div', { class: 'di-license-row' });
    input.replaceWith(wrap);
    wrap.append(input, button, menu);
    const isOpen = () => !menu.hidden;
    const shut = (back = true) => { menu.hidden = true; button.setAttribute('aria-expanded', 'false'); if (back) button.focus(); };
    const show = (at = 'current') => {
      const now = input.value.trim().toLowerCase();
      items.forEach(b => b.setAttribute('aria-checked', String(b.dataset.value.toLowerCase() === now)));
      menu.hidden = false; button.setAttribute('aria-expanded', 'true');
      const i = at === 'last' ? items.length - 1 : Math.max(0, at === 'current' ? items.findIndex(b => b.getAttribute('aria-checked') === 'true') : 0);
      items[i]?.focus();
    };
    const pick = b => {
      input.value = b.dataset.value;
      input.dispatchEvent(new Event('input', { bubbles: true }));   // forms.js's own handler stores it
      shut(false); input.focus();
      editor.announce(`License: ${b.dataset.value}.`);
    };
    button.addEventListener('click', () => (isOpen() ? shut() : show()));
    button.addEventListener('keydown', e => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); show(e.key === 'ArrowUp' ? 'last' : 'current'); } });
    menu.addEventListener('click', e => { const b = e.target.closest('[role=menuitemradio]'); if (b) pick(b); });
    menu.addEventListener('keydown', e => {
      const i = items.indexOf(document.activeElement);
      const go = j => { e.preventDefault(); items[(j + items.length) % items.length].focus(); };
      if (e.key === 'ArrowDown') go(i + 1);
      else if (e.key === 'ArrowUp') go(i - 1);
      else if (e.key === 'Home') go(0);
      else if (e.key === 'End') go(items.length - 1);
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); shut(); }
      else if (e.key === 'Tab') shut(false);
    });
    // A click anywhere else in the dialog closes it.
    dialog.addEventListener('pointerdown', e => { if (isOpen() && !wrap.contains(e.target)) shut(false); });
  }

  // One parameter's input: typed, with its range, its help, and what's wrong with it.
  function paramField(key, spec, was) {
    const id = 'di-jsfig-p-' + key, hintId = id + '-hint', errId = id + '-err';
    const value = was != null ? readValue(was) : spec.default !== undefined ? String(spec.type === 'boolean' ? (spec.default ? 'yes' : 'no') : spec.default) : '';
    const span = [spec.min != null && `from ${spec.min}`, spec.max != null && `to ${spec.max}`].filter(Boolean).join(' ');
    const hints = [spec.help, span && span[0].toUpperCase() + span.slice(1) + '.', was == null && spec.default !== undefined && `Not written in the figure: it uses the default, ${spec.default}. Change it to write it.`].filter(Boolean);
    const described = [hints.length && hintId, errId].filter(Boolean).join(' ');
    let input;
    if (spec.type === 'enum') {
      const choices = (spec.choices || []).map(c => (typeof c === 'object' ? c : { value: String(c), label: String(c) }));
      input = el('select', { id, 'aria-describedby': described }, choices.map(c => el('option', { value: String(c.value), text: c.label || String(c.value), selected: String(c.value) === value })));
      if (!choices.some(c => String(c.value) === value)) input.prepend(el('option', { value, text: `${value} (not one of the choices)`, selected: true }));
    } else if (spec.type === 'boolean') {
      input = el('input', { type: 'checkbox', id, checked: /^(yes|true)$/i.test(value), 'aria-describedby': described });
    } else if (spec.type === 'number' || spec.type === 'integer') {
      input = el('input', { type: 'number', id, value, step: spec.step ?? (spec.type === 'integer' ? 1 : 'any'), min: spec.min, max: spec.max, inputmode: spec.type === 'integer' ? 'numeric' : 'decimal', 'aria-describedby': described });
    } else input = el('input', { type: 'text', id, value, spellcheck: 'false', 'aria-describedby': described });
    const err = el('p', { class: 'di-error di-jsfig-field-error', id: errId });
    const label = el('label', { for: id }, [document.createTextNode(spec.label || key), el('code', { class: 'di-jsfig-key', text: key })]);
    const row = el('div', { class: 'di-jsfig-param' + (spec.type === 'boolean' ? ' check' : '') }, spec.type === 'boolean'
      ? [input, label, hints.length && el('p', { class: 'hint', id: hintId, text: hints.join(' ') }), err]
      : [label, input, hints.length && el('p', { class: 'hint', id: hintId, text: hints.join(' ') }), err]);
    const flag = message => {
      err.textContent = message || '';
      if (message) { input.setAttribute('aria-invalid', 'true'); fieldErrors[key] = `${spec.label || key}: ${message}`; }
      else { input.removeAttribute('aria-invalid'); delete fieldErrors[key]; }
    };
    const changed = () => {
      const text = spec.type === 'boolean' ? (input.checked ? 'yes' : 'no') : input.value;
      if (spec.type !== 'string' && !String(text).trim()) { flag('write a value'); update(); return; }
      const r = coerceParam(spec, text);
      if (r.error) { flag(r.error); update(); return; }
      flag('');
      // A number keeps the spelling it had while it means the same (.60 for 0.6); otherwise it is written as typed.
      const before = was != null ? coerceParam(spec, readValue(was)) : null;
      const rawNow = before && !before.error && Object.is(before.value, r.value) ? was
        : (spec.type === 'number' || spec.type === 'integer') ? String(text).trim() : formatParam(spec, r.value, was ?? undefined);
      data.extra = setExtra(data.extra, key, rawNow);
      update();
    };
    input.addEventListener(spec.type === 'enum' || spec.type === 'boolean' ? 'change' : 'input', changed);
    // A value written in the text that its parameter can't take shows its problem at once.
    if (was != null) { const r = coerceParam(spec, readValue(was)); if (r.error) flag(r.error); }
    return row;
  }

  function drawParams() {
    params.textContent = '';
    for (const k of Object.keys(fieldErrors)) delete fieldErrors[k];
    if (kind !== 'live') return;
    const r = renderers.get(name);
    if (!r) {
      params.append(el('p', { class: 'hint', text: `js:${name} isn't on this page, so this figure can't be drawn or its settings checked here. They are kept exactly as written:` }),
        el('code', { class: 'di-code', text: data.extra || '(none)' }));
      return;
    }
    const now = readParams(parseFigure(figure.toBlock(data)), r);
    for (const [k, spec] of Object.entries(r.params || {})) params.append(paramField(k, spec, editingLive ? written[k] ?? now.written[k] : now.written[k]));
    params.append(el('div', { class: 'di-jsfig-unknown' }));
  }

  // Which parts show, for the kind chosen.
  function showKind() {
    const live = kind === 'live', r = live ? renderers.get(name) : null;
    // A saved figure with nothing to set has no Settings; anything written there by hand is still shown.
    settings.hidden = !live || (isSaved(r) && !Object.keys(r.params || {}).length && !String(data.extra || '').trim()); imageBox.hidden = live;
    if (live) shown.setAttribute('role', 'img'); else shown.removeAttribute('role');
    pickRow.hidden = !live || editingLive;
    dialog.classList.toggle('di-jsfig-is-image', !live);
    if (editingLive && live) title.textContent = isSaved(r) ? `Edit saved figure: ${r.label || name}` : `Edit live figure (js:${name})`;
    else title.textContent = range ? 'Edit figure' : 'Insert a figure';
  }

  // The tag as it would be written: only what changed differs from the line in the text.
  const tagNow = () => (range ? patchFigure(raw, figure.toBlock(data)) : figure.toBlock(data));
  const openedTag = range ? tagNow() : null;
  let timer = null, controller = null;
  function update() {
    const tag = tagNow(), r = kind === 'live' ? renderers.get(name) : null;
    out.textContent = tag;
    const sums = { layout: layoutSummary(data), credit: creditSummary(data), writes: tag,
      ...(kind === 'live' ? { settings: settingsSummary(r, data.extra) } : {}) };
    for (const [k, v] of Object.entries(sums)) { G[k].sum.textContent = v; G[k].sum.title = v; }
    lookCaption.textContent = readValue(String(data.caption || ''));
    if (kind === 'live') shown.setAttribute('aria-label', readValue(data.alt || '') || 'The figure, as it will look');
    else { shown.removeAttribute('aria-label'); showImage(); }
    kept = kind === 'live' && editingLive && editor.saved ? editor.saved(figureNow(tag)) : null;
    if (kept?.state === 'none') kept = null;
    whichBox.hidden = !kept; differs.hidden = !kept;
    differs.textContent = !kept ? '' : kept.state === 'broken' ? `${savedWords(kept)} A new drawing takes its place only if you choose it and save.`
      : kept.differences.length ? `What differs: ${differencesText(kept.differences)}.` : 'Its settings are the same as the text’s.';
    const redrawing = kept && (drawingShown === 'new' ? !startsNew || editor.keeps : startsNew);
    if (range && tag === openedTag && !redrawing) { save.setAttribute('aria-disabled', 'true'); save.title = 'Nothing changed yet'; }
    else { save.removeAttribute('aria-disabled'); save.removeAttribute('title'); if (problem.textContent === 'Nothing changed yet.') problem.textContent = ''; }
    const box = params.querySelector('.di-jsfig-unknown');
    const p = r ? readParams(parseFigure(tag), r) : null;
    if (box) {
      box.textContent = '';
      const odd = p.errors.filter(e => e.code === 'unknown' || e.code === 'not-an-option' || e.code === 'repeated');
      if (odd.length) box.append(el('p', { class: 'di-error', text: `Kept as written, but js:${name} can't draw with ${odd.length === 1 ? 'it' : 'them'}: ` + odd.map(e => e.message.replace(/ \(kept as written\)$/, '')).join('; ') + '. Take them out in the text to draw the figure.' }));
    }
    // A complaint already shown follows the fields: it goes, or changes, as they are fixed.
    if (problem.textContent && complained) { const now = check(); problem.textContent = now; if (!now) complained = false; }
    const alt = altInput();
    if (alt?.getAttribute('aria-invalid') === 'true' && String(data.alt || '').trim()) { alt.removeAttribute('aria-invalid'); alt.removeAttribute('aria-errormessage'); }
    markDisclosures(p);
    clearTimeout(timer);
    if (kind === 'live') timer = setTimeout(() => drawLook(p), 150);
  }
  // A disclosure never hides a problem: one with a field marked (or, for Settings, settings with problems) is marked
  // "Needs a fix" in its summary, and opens when the problem first appears (not remembered as the writer's choice).
  const flagged = new Set();
  function markDisclosures(p) {
    for (const k of ['settings', 'credit', 'layout']) {
      const g = G[k];
      const bad = !g.d.hidden && (!!g.box.querySelector('[aria-invalid="true"]') || (k === 'settings' && kind === 'live' && (Object.keys(fieldErrors).length > 0 || !!p?.errors.length)));
      g.flag.hidden = !bad;
      g.d.classList.toggle('di-jsfig-needs-fix', bad);
      if (bad && !flagged.has(k) && !g.d.open) setOpen(k, true);
      if (bad) flagged.add(k); else flagged.delete(k);
    }
  }
  const altInput = () => describeBox.querySelector('textarea, input');
  let complained = false;
  // An image's look: the picture itself, as the preview loads it (an upload not yet saved included).
  let shownSrc = null;
  function showImage() {
    if (data.src === shownSrc && shown.firstChild) return;
    shownSrc = data.src;
    shown.textContent = ''; status.textContent = '';
    const url = data.src ? (forms.assets?.[data.src] || (editor.imageURL ? editor.imageURL(data.src) : data.src)) : null;
    if (url) shown.append(el('img', { src: url, alt: '' }));   // the alt text is in the form beside it
    else shown.append(el('p', { class: 'di-jsfig-note', text: data.src ? `${data.src} can't be shown here.` : 'Choose or upload an image to see it here.' }));
  }
  // Draw it, canceling a drawing still under way. A slow or failing renderer says so here; the editor goes on.
  function drawLook(p) {
    controller?.abort();
    const r = renderers.get(name);
    if (kept && drawingShown === 'saved') {
      controller = null; shown.removeAttribute('aria-busy'); shown.textContent = '';
      if (kept.svg) shown.innerHTML = kept.svg; else shown.append(el('p', { class: 'di-jsfig-note', text: savedWords(kept) }));
      status.textContent = kept.svg ? 'Shown as it was saved.' : 'Not shown.';
      return;
    }
    if (!r) { shown.textContent = ''; shown.append(el('p', { class: 'di-jsfig-note', text: `Needs js:${name}, which isn't on this page.` })); status.textContent = ''; return; }
    if (Object.keys(fieldErrors).length) { status.textContent = 'Not drawn: fix the setting marked in Settings.'; return; }
    if (p.errors.length) { shown.textContent = ''; shown.append(el('ul', { class: 'di-jsfig-errors' }, p.errors.map(e => el('li', { text: e.message + '.' })))); status.textContent = 'Not drawn: the settings have problems.'; return; }
    const c = controller = new AbortController();
    shown.setAttribute('aria-busy', 'true'); status.textContent = 'Drawing…';
    const target = el('div');
    renderFigure(r, p.values, { el: target, theme: editor.theme(), signal: c.signal, width: Math.round(shown.getBoundingClientRect().width) || 480, timeout: editor.timeout || DEFAULT_TIMEOUT, label: data.label || null, tag: tagNow() })
      .then(markup => { if (c !== controller) return; shown.innerHTML = markup; status.textContent = isSaved(r) ? 'Shown as it was saved.' : kept ? (editor.keeps ? 'Drawn with these settings. Save puts it in place of the saved figure.' : 'Drawn with these settings. Save shows it until this page is closed.') : 'Drawn with these settings.'; },
        e => { if (e.name === 'AbortError' || c !== controller) return; shown.textContent = ''; shown.append(el('p', { class: 'di-jsfig-note', text: `It couldn't be drawn: ${e.message}.` })); status.textContent = 'Not drawn.'; })
      .finally(() => { if (c === controller) shown.removeAttribute('aria-busy'); });
  }

  picker.addEventListener('change', () => {
    const auto = data.label === fresh(name).label;   // the label the last renderer gave it, not one the writer chose
    name = picker.value;
    data = switchKind(data, fresh(name));
    if (auto) data.label = fresh(name).label;
    showKind(); drawShared(); drawParams(); update();
    editor.announce(isSaved(renderers.get(name)) ? `${renderers.get(name).label || name}: a saved figure.` : `${renderers.get(name).label || name}: its settings are shown.`);
  });
  function setKind(next) {
    if (next === kind) return;
    stash[kind] = data;
    kind = next;
    if (!range) rememberDisclosure(store, 'kind', kind);
    if (kind === 'live') name = stash.live ? parseFigure(figure.toBlock(stash.live)).name || first : picker.value || first;
    data = switchKind(data, stash[kind] || (kind === 'live' ? fresh(name) : { src: '', alt: '' }));
    controller?.abort(); clearTimeout(timer);
    shownSrc = null; shown.textContent = ''; status.textContent = '';
    if (kind === 'live' && !stash.live) setOpen('settings', disclosureStates({ editing: false, remembered: readDisclosures(store) }).settings);
    showKind(); drawShared(); drawParams(); update();
    editor.announce(kind === 'live' && isSaved(renderers.get(name)) ? 'Saved figure: shown as it was saved. Alt text, caption, and layout are kept.' : kind === 'live' ? 'Live figure: drawn by the site\'s code from its settings. Alt text, caption, and layout are kept.' : 'Image: alt text, caption, and layout are kept.');
  }
  kindImage.addEventListener('change', () => { if (kindImage.checked) setKind('image'); });
  kindLive.addEventListener('change', () => { if (kindLive.checked) setKind('live'); });

  function check() {
    // An upload the host is still importing, or one it couldn't: nothing is written until the image is the app's.
    const importing = kind === 'image' ? imageBox.querySelector('[data-di-import]') : null;
    if (importing?.getAttribute('data-di-import') === 'pending') return 'Wait: the image is still being imported.';
    if (importing?.getAttribute('data-di-import') === 'failed') return (importing.querySelector('.di-import-note')?.textContent || 'The image couldn’t be imported.') + ' Choose an image, or upload it again.';
    if (kind === 'image' && !data.src) return 'Choose or upload an image.';
    if (kind === 'live' && Object.keys(fieldErrors).length) return 'Fix the settings marked: ' + Object.values(fieldErrors).join('; ') + '.';
    if (!String(data.alt || '').trim()) return `Add alt text: what the ${kind === 'image' ? 'image' : 'figure'} shows, for people who can't see it.`;
    if (data.label && !LABEL.test(data.label) && kind === 'live') return 'A label starts with fig: and uses lowercase letters, digits, and hyphens, such as fig:wave.';
    if (data.label && taken.has(data.label)) return `${data.label} is already used in this article. Choose another label.`;
    const r = kind === 'live' ? renderers.get(name) : null;
    const bad = r ? readParams(parseFigure(tagNow()), r).errors.filter(e => !['unknown', 'not-an-option', 'repeated'].includes(e.code)) : [];
    if (bad.length) return 'Fix these settings: ' + bad.map(e => e.message).join('; ') + '.';
    return '';
  }
  const close = () => { controller?.abort(); clearTimeout(timer); dialog.close(); dialog.remove(); if (opener?.isConnected) opener.focus(); else editor.focus(); };
  cancel.addEventListener('click', close);
  dialog.addEventListener('cancel', e => { e.preventDefault(); close(); });
  form.addEventListener('submit', e => {
    e.preventDefault();
    if (save.getAttribute('aria-disabled') === 'true') { problem.textContent = 'Nothing changed yet.'; return; }
    const p = check();
    if (p) {
      // Said beside the buttons, always in view; the field it is about is marked, and a disclosure holding it opens.
      problem.textContent = p; complained = true;
      if (kind === 'live' && /setting/i.test(p)) setOpen('settings', true);
      if (/^Add alt text/.test(p)) { const a = altInput(); a?.setAttribute('aria-invalid', 'true'); a?.setAttribute('aria-errormessage', problem.id); a?.focus(); }
      markDisclosures(kind === 'live' && renderers.get(name) ? readParams(parseFigure(tagNow()), renderers.get(name)) : null);
      return;
    }
    let text = tagNow();
    const now = editor.getText();
    if (range) {
      if (now.slice(range.start, range.end) !== raw) { problem.textContent = 'The article changed while this was open. Cancel and try again.'; return; }
      close();
      if (text !== raw) editor.replace(range.start, range.end, text, null);
      if (kept) {
        const f = { name, label: data.label || null, tag: text };
        if (drawingShown === 'new') { editor.redraw(f); return; }
        if (startsNew) editor.useSaved(f);
      }
    } else {
      const [a, b] = editor.getSelection(), lineStart = now.lastIndexOf('\n', a - 1) + 1;   // a figure is a line of its own
      text = (a > lineStart ? '\n\n' : (lineStart > 0 && now[lineStart - 2] !== '\n' ? '\n' : '')) + text + '\n\n';
      close();
      editor.replace(a, b, text, null);
    }
    editor.announce(`${kind !== 'live' ? 'Figure' : isSaved(renderers.get(name)) ? 'Saved figure' : 'Live figure'} ${range ? 'saved' : 'inserted'}${data.label ? `, labeled ${data.label}` : ''}.`);
  });

  showKind(); drawShared(); drawParams(); update();
  dialog.showModal();
  // What it writes starts folded in a narrow dialog (stacked), unless the writer opened it this session.
  if (typeof remembered.writes !== 'boolean' && getComputedStyle(side).display === 'contents') setOpen('writes', false);
  // Focus goes to the first thing to fill in, not the Image or Live figure choice (whose focus ring would then show
  // before a key was pressed): the image, the renderer, a setting, or the alt text.
  const focusFirst = startLook && kept ? (startsNew ? useNew : useSaved) : kind === 'live'
    ? (!pickRow.hidden && choice?.select && picker) || (settings.open && params.querySelector('input, select')) || altInput() || labelBox.querySelector('input')
    : (range ? altInput() : null) || imageBox.querySelector('select') || altInput();
  (focusFirst || cancel).focus();
  return dialog;
}
