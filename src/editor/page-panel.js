// draft.inator: page setup for another app. The same panel as Document settings → Page (page-settings.js): paper, which
// way it lies, margins, and the six places in the headers and footers, on a small page drawn to scale. It is a panel,
// not a dialog: the app puts it in its own dialog or page, keeps the settings, and prints. It needs editor.css and
// nothing else of the editor. Plain browser JavaScript, no inline handlers or style attributes (strict Content Security
// Policies are fine). docs/page-setup.md has an example.
import { SETTINGS, describeDocument, getPath, withSetting, validValue } from './document.js';
import { makeDisclosure } from './disclosure.js';
import { pageSection } from './page-settings.js';
import { pageSetup } from './print.js';
import { TOKENS } from './pages.js';
import { rowParts, simpleControl, rowElement, focusable } from './settings-row.js';

const PAGE = SETTINGS.filter(s => s.group === 'page');
const MORE = ['page.first_page', 'page.section_first_page', 'page.numbering.start', 'page.numbering.from_section', 'page.numbering.restart_at_sections'];
let uid = 0;

function el(tag, attrs = {}, kids = []) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'text') n.textContent = v;
    else if (k === 'class') n.className = v;
    else if (v === true) n.setAttribute(k, '');
    else if (v !== false && v != null) n.setAttribute(k, v);
  }
  for (const kid of [].concat(kids)) if (kid) n.append(kid);
  return n;
}

/**
 * What is wrong with a page's settings, in words: values a setting doesn't take, and a custom paper without both sides.
 * Pure, so an app's server can ask too.
 * @param {object} page  Settings in draft's `page.*` shape.
 * @returns {Array<{ path: string, message: string }>}  Paths as `margin.top`, without `page.`.
 */
export function pageProblems(page) {
  const out = [], value = { page: page || {} };
  for (const s of PAGE) {
    const v = getPath(value, s.path);
    if (v !== undefined && !validValue(s, v)) out.push({ path: s.path.slice(5), message: `${s.label} doesn’t take “${typeof v === 'string' ? v : JSON.stringify(v)}”.` });
  }
  if (page?.size === 'custom') for (const k of ['width', 'height']) if (!page[k]) out.push({ path: k, message: `A custom paper needs a ${k}.` });
  return out;
}

/**
 * The page setup panel.
 * @param {object} [o]
 * @param {object} [o.page]  The settings to start from, in draft's `page.*` shape: { size, width, height, orientation,
 *   margin: { top, right, bottom, left }, header: { left, center, right }, footer: { … }, first_page, … }. Copied, and
 *   anything in it the panel doesn't know is kept as it was.
 * @param {object} [o.defaults]  The app's own page (pageSetup's `page`: { size, margin }), for what `page` leaves out.
 * @param {string} [o.locale]  For the everyday paper: Letter or A4 (default: the browser's).
 * @param {boolean} [o.readOnly]
 * @param {boolean} [o.more]  Also offer what first pages carry, and page numbering (default no: an app that numbers its
 *   own pages has no use for them). Settings it doesn't offer are kept.
 * @param {Array<{ id: string, label: string, hint: string }>} [o.tokens]  The tokens offered for a header or footer
 *   (default draft's, TOKENS in pages.js; `[]` for none).
 * @param {(settings: object) => { header: object, footer: object }} [o.reads]  How the six places read on an ordinary
 *   page. Needed with tokens of the app's own; without it draft's tokens are filled from `sample`.
 * @param {() => object} [o.sample]  { title, date, author, pages, sections } for the small page.
 * @param {(page: object, about: { path: string, problems: object[] }) => void} [o.onChange]  After each change the writer
 *   makes, with the settings as they are now: for the app's preview. Nothing is saved.
 * @param {(message: string) => void} [o.announce]  Says something to a screen reader; default: the panel's own live region.
 * @param {'light'|'dark'} [o.theme]  Default: as the system.
 * @param {string} [o.intro]  A line above it all.
 * @returns {{ element: HTMLElement, readonly value: object, readonly problems: object[], set: (page: object) => void,
 *   focus: (path?: string) => void }}  `value` is a copy. `problems` is pageProblems for it, and a field holding something
 *   it doesn't take; an app's Save should wait for it to be empty. `set` shows other settings, without calling onChange.
 */
export function createPageSetup(o = {}) {
  const readable = !o.readOnly, id = 'di-page-setup-' + (++uid), locale = o.locale || globalThis.navigator?.language;
  let layer = { page: structuredClone(o.page || {}) };
  const live = el('p', { class: 'di-sr', role: 'status', 'aria-live': 'polite' });
  const announce = o.announce || (m => { live.textContent = m; });
  const rows = new Map(), known = PAGE.filter(s => o.more || !MORE.includes(s.path));
  const settingsNow = () => describeDocument({ article: layer }).settings;
  const setupFor = (settings, { ownMargins = false } = {}) => pageSetup({ page: o.defaults, locale,
    settings: ownMargins ? { ...settings, page: { ...(settings?.page || {}), margin: {} } } : settings });

  const put = (path, v) => {
    // A value that is the built-in one is left out, unless the app's own settings wrote it: nothing is added unasked.
    const s = PAGE.find(x => x.path === path);
    layer = withSetting(layer, path, v === s.default && getPath({ page: o.page || {} }, path) === undefined ? undefined : v);
    if (!layer.page) layer = { ...layer, page: {} };
  };
  const held = () => [...rows].filter(([, r]) => r.control.getAttribute('aria-invalid') === 'true' || !!r.control.querySelector?.('[aria-invalid="true"]'));
  const problems = () => {
    const out = pageProblems(layer.page);
    for (const [path, r] of held()) if (!out.some(p => p.path === path.slice(5))) out.push({ path: path.slice(5), message: `${r.s.label}: ${r.note.textContent}` });
    return out;
  };
  const value = () => structuredClone(layer.page);
  function draw() {
    const settings = settingsNow();
    for (const [path, r] of rows) {
      const mine = getPath(layer, path), v = getPath(settings, path), bad = r.control.getAttribute('aria-invalid') === 'true';
      if (!bad) r.write(v);
      if (mine !== undefined && !validValue(r.s, mine)) { r.note.textContent = `These settings say “${String(mine)}”, which this doesn’t take. It is kept as written, and isn’t used.`; r.note.hidden = false; }
      else if (!bad) r.note.hidden = true;
    }
    ui.update(settings);
  }
  const told = path => o.onChange?.(value(), { path: path.slice(5), problems: problems() });
  const changed = (s, v) => { put(s.path, v); draw(); told(s.path); };
  const row = s => {
    const parts = rowParts(el, s, `${id}-${s.path.replace(/\W/g, '-')}`);
    parts.meta.hidden = true;   // where a value comes from, and Reset, are draft's own
    const c = simpleControl(el, s, parts, { rid: `${id}-${s.path.replace(/\W/g, '-')}`, readable, changed, locale });
    // A value it doesn't take isn't passed on, but the app is told its Save should wait.
    c.control.addEventListener('input', () => { if (c.control.getAttribute('aria-invalid') === 'true') told(s.path); });
    rows.set(s.path, { s, note: parts.note, ...c });
    return rowElement(el, s, parts, c.kids);
  };
  const ui = pageSection({ el, rowEls: new Map(known.map(s => [s.path, row(s)])), rows, id, readable, announce, setupFor, sample: o.sample,
    tokens: o.tokens || TOKENS, reads: o.reads || null, intro: o.intro || '',
    change: values => { for (const [p, v] of Object.entries(values)) put(p, v); draw(); told(Object.keys(values)[0]); },
    disclosure: d => makeDisclosure(el, { ...d, key: 'page-setup:' + d.key }) });
  const element = el('div', { class: 'di-editor di-page-setup', ...(o.theme && { 'data-di-theme': o.theme }) }, [el('div', { class: 'di-doc-dialog' }, [ui.element]), live]);
  draw();
  return {
    element,
    get value() { return value(); },
    get problems() { return problems(); },
    set(page) {
      layer = { page: structuredClone(page || {}) };
      for (const r of rows.values()) r.control.removeAttribute('aria-invalid');
      draw();
    },
    focus(path) { if (path) ui.focusSlot('page.' + path); else focusable(rows.get('page.size').control)?.focus(); }
  };
}
