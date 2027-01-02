// draft.inator: the Page tab of File → Document settings… (document-dialog.js): paper size (or a custom width and
// height), portrait or landscape, the headers and footers,
// what first pages carry, and margins and page numbering. The headers and footers are chosen on a small page: six
// buttons where they print (upper and lower; left, center, and right), each showing a hint of what it says, the one
// being edited highlighted. Choosing one reveals its editor beside the page, with room to work: the slot's text (a
// template, the document's default for every section), the tokens to put in it, a live preview of how it reads, and
// "Edit for this section in the text", which goes to (or writes) that section's {header right} … {header end} block,
// where anything richer is written (an image, a masthead, formatting) with the full editor and Grammarly. Clicking a
// header or footer in Pages layout opens this tab on that slot. The small page also draws the margins, as dashed lines
// around the text, to scale; clicking a margin (the strips at its sides, or the handles on its top and bottom lines)
// reveals the margins' editor in the same place: the four sides, with units, and "Same on all sides". Plain browser
// JavaScript, no inline handlers; the small page's proportions are custom properties set through the CSSOM (allowed
// under a strict style-src), never a style attribute.

import { automaticPaper, textRoom } from './print.js';
import { lengthMM, validValue } from './document.js';
import { SLOTS, TOKENS, slotTexts, pageNumbers } from './pages.js';

const SIDES = ['top', 'right', 'bottom', 'left'];
const SHORT = { 'header.left': 'UL', 'header.center': 'UC', 'header.right': 'UR', 'footer.left': 'LL', 'footer.center': 'LC', 'footer.right': 'LR' };

/**
 * The Page tab's body.
 * @param {object} o
 * @param {Function} o.el  The editor's element maker.
 * @param {Map<string, HTMLElement>} o.rowEls  The Page settings' rows as the dialog drew them, by path (each with its
 *   label, control, badge, and Reset).
 * @param {Map<string, { control: HTMLElement }>} o.rows  The dialog's rows, by path.
 * @param {string} o.id  A prefix for ids.
 * @param {boolean} o.readable  Whether the settings can be changed here.
 * @param {(o: { key: string, label: string, kids: Node[] }) => HTMLDetailsElement} o.disclosure  The dialog's
 *   disclosure maker (disclosure.js).
 * @param {() => object} [o.sample]  The document's {title}, {date}, {author}, page count, `sections` (each with its
 *   title, `own` slots from its blocks, and `slots` as they hold), and `section`, the one being written in (or the
 *   page clicked in Pages).
 * @param {(settings: object) => { width: string, height: string, margin: object }} [o.setupFor]  The page these
 *   settings give (print.js's pageSetup, with the host's page options and the locale), for the small page's shape and
 *   margins; with `{ ownMargins: true }`, the margins without the document's own (the placeholders: "Paper’s own: 18mm").
 * @param {(values: Record<string, any>) => void} [o.change]  Set several settings at once, by path.
 * @param {(path: string) => void} [o.editInText]  Go to, or write, this section's block for a slot (the dialog closes).
 * @param {(message: string) => void} [o.announce]
 * @param {Array<{ id: string, label: string, hint: string }>} [o.tokens]  The tokens offered for a slot (default TOKENS).
 * @param {(settings: object) => { header: object, footer: object }} [o.reads]  How each slot reads on an ordinary page
 *   (`{ header: { left, center, right }, footer: … }`), for an app with tokens of its own (default slotTexts, pages.js).
 * @param {string} [o.intro]  The line above it all; '' for none.
 * @returns {{ element: HTMLElement, disclosures: HTMLDetailsElement[], update: (settings: object) => void,
 *   focusSlot: (path: string) => void, select: (path: string|null) => void, selected: () => string|null }}
 *   Paths are settings' paths ('page.header.right').
 */
export function pageSection({ el, rowEls, rows, id, readable, disclosure, sample = () => ({}), setupFor = null, editInText = null, change = () => {}, announce = () => {},
  tokens: TOKEN_LIST = TOKENS, reads: readsAs = null, intro = 'For Pages layout and printing: the paper, and what each page carries in its margins.' }) {
  const control = path => rows.get(path)?.control;
  let selected = null, lastSettings = null;

  // The small page: six buttons where the headers and footers print, around lines standing for the text.
  const buttons = new Map(SLOTS.map(s => {
    const b = el('button', { type: 'button', class: `di-mini-slot di-mini-${s.col}`, 'data-slot': s.path, 'aria-pressed': 'false' },
      [el('span', { class: 'di-mini-where', 'aria-hidden': 'true', text: SHORT[s.path] }), el('span', { class: 'di-mini-text', 'aria-hidden': 'true' })]);
    b.addEventListener('click', () => { select('page.' + s.path); control('page.' + s.path)?.focus(); });
    return [s.path, b];
  }));
  // The margins: the text's area drawn to scale inside dashed lines, and a way in from each side.
  const marginButtons = new Map(SIDES.map(side => {
    // Each shows the direction it sets: ↔ for the sides, ↕ for the top and bottom (on the dashed lines, in the left margin).
    const name = `${side[0].toUpperCase()}${side.slice(1)} margin`;
    const b = el('button', { type: 'button', class: `di-mini-margin di-mini-margin-${side}`, 'data-side': side, 'aria-pressed': 'false', 'aria-label': name, title: name },
      [el('span', { class: 'di-mini-arrow', 'aria-hidden': 'true', text: side === 'left' || side === 'right' ? '↔' : '↕' })]);
    b.addEventListener('click', () => { select('margins'); control('page.margin.' + (same() ? 'top' : side))?.focus(); });
    return [side, b];
  }));
  const mini = el('div', { class: 'di-mini-page', role: 'group', 'aria-label': 'Headers, footers, and margins' }, [
    el('div', { class: 'di-mini-body', 'aria-hidden': 'true' }, Array.from({ length: 14 }, (_, i) => el('span', { class: 'di-mini-line' + (i === 0 ? ' di-mini-heading' : '') }))),
    ...marginButtons.values(),
    el('div', { class: 'di-mini-band di-mini-head' }, SLOTS.slice(0, 3).map(s => buttons.get(s.path))),
    el('div', { class: 'di-mini-band di-mini-foot' }, SLOTS.slice(3).map(s => buttons.get(s.path)))]);

  // The editor a place reveals: its text (the dialog's row for it), the tokens, how it reads, and the way to the text.
  const editTitle = el('h4', { class: 'di-slot-edit-title', id: id + '-slot-title' });
  const slotRows = el('div', { class: 'di-slot-rows' }, SLOTS.map(s => { const r = rowEls.get('page.' + s.path); if (r) { r.classList.add('di-slot-row'); r.hidden = true; } return r; }).filter(Boolean));
  const tokenHint = el('p', { class: 'di-hint', id: id + '-tokens-hint', text: 'Tokens, put in at the cursor:' });
  const tokens = el('div', { class: 'di-page-tokens', role: 'group', 'aria-labelledby': tokenHint.id }, TOKEN_LIST.map(t => {
    const b = el('button', { type: 'button', class: 'di-token', text: `{${t.id}}`, title: `${t.label}: ${t.hint}`, 'aria-label': `Insert {${t.id}}, ${t.label.toLowerCase()}`, disabled: !readable });
    b.addEventListener('mousedown', e => e.preventDefault());   // a click leaves the cursor in the slot's text
    b.addEventListener('click', () => {
      const f = selected && control(selected);
      if (!f) return;
      const a = f.selectionStart ?? f.value.length, z = f.selectionEnd ?? a, ins = `{${t.id}}`;
      f.value = f.value.slice(0, a) + ins + f.value.slice(z);
      f.focus();
      f.setSelectionRange(a + ins.length, a + ins.length);
      f.dispatchEvent(new Event('input', { bubbles: true }));
      announce(`${ins} put in ${f.labels?.[0]?.textContent || 'the slot'}.`);
    });
    return b;
  }));
  const reads = el('p', { class: 'di-slot-reads', 'aria-live': 'polite' });
  const sectionNote = el('p', { class: 'di-hint di-slot-section', id: id + '-slot-section' });
  const inText = el('button', { type: 'button', class: 'di-quiet di-slot-in-text', text: 'Edit for this section in the text', 'aria-describedby': sectionNote.id });
  inText.addEventListener('click', () => { if (selected && editInText) editInText(selected); });
  const inTextHint = el('p', { class: 'di-hint', text: 'For an image, a logo with a title and a line under it, or formatting: a block in the text, for this section and the ones after it. A block that starts with an image, ![Name](logo.svg), lays out as a masthead.' });
  const editor = el('div', { class: 'di-slot-editor', role: 'region', 'aria-labelledby': editTitle.id, hidden: true }, [
    editTitle, slotRows, tokenHint, tokens, reads, sectionNote, editInText ? inText : null, editInText ? inTextHint : null].filter(Boolean));
  // The margins' editor, revealed by a margin on the small page: four sides, or one for all of them.
  const marginPaths = SIDES.map(side => 'page.margin.' + side);
  const sameId = id + '-margins-same';
  const sameBox = el('input', { type: 'checkbox', id: sameId, disabled: !readable });
  const sameLabel = el('label', { for: sameId, class: 'di-doc-check di-margins-same' }, [sameBox, document.createTextNode(' Same on all sides')]);
  const topLabel = rowEls.get('page.margin.top')?.querySelector('label');
  const topWords = topLabel?.textContent || 'Top margin';
  const same = () => sameBox.checked;
  const marginGrid = el('div', { class: 'di-page-margins' }, marginPaths.map(p => rowEls.get(p)).filter(Boolean));
  const marginTitle = el('h4', { class: 'di-slot-edit-title', id: id + '-margins-title', text: 'Margins' });
  const marginEditor = el('div', { class: 'di-slot-editor di-margin-editor', role: 'region', 'aria-labelledby': marginTitle.id, hidden: true }, [
    marginTitle, sameLabel, marginGrid, el('p', { class: 'di-hint', text: 'A length with its unit: 20mm, 2cm, 0.75in, or 54pt. Empty for the paper’s own. The headers and footers print inside the top and bottom margins.' })]);
  const showSame = () => {
    for (const side of SIDES.slice(1)) { const r = rowEls.get('page.margin.' + side); if (r) r.hidden = same(); }
    if (topLabel) topLabel.textContent = same() ? 'All sides' : topWords;
    marginGrid.classList.toggle('di-margins-one', same());
  };
  // With one value for all sides, the top's value is copied to the others as it's typed (each a setting of its own).
  const copyTop = () => {
    if (!same()) return;
    const v = control('page.margin.top')?.value ?? '';
    for (const side of SIDES.slice(1)) { const c = control('page.margin.' + side); if (c && c.value !== v) { c.value = v; c.dispatchEvent(new Event('input', { bubbles: true })); } }
  };
  control('page.margin.top')?.addEventListener('input', copyTop);
  sameBox.addEventListener('change', () => { showSame(); copyTop(); announce(same() ? 'Margins: the same on all sides.' : 'Margins: each side its own.'); control('page.margin.top')?.focus(); });
  let sameSet = false;   // set once from the values the dialog opens with, then the writer's

  const split = el('div', { class: 'di-page-slots' }, [el('div', { class: 'di-mini-wrap' }, [mini]), el('div', { class: 'di-slot-side' }, [editor, marginEditor])]);

  // Page numbering, behind a disclosure: set once, rarely changed.
  const numberPaths = ['page.numbering.start', 'page.numbering.from_section', 'page.numbering.restart_at_sections'];
  const numbering = disclosure({ key: 'page-numbers', label: 'Page numbers', kids: numberPaths.map(p => rowEls.get(p)).filter(Boolean) });
  numbering.paths = numberPaths;

  // The paper: its size, a custom one's width and height (shown only then), and which way it lies. The fields say the
  // page as it lies: turning a custom page swaps them, and typing a wider page than it is tall makes it landscape.
  const sides = ['page.width', 'page.height'], valid = (s, p) => { const v = s?.page?.[p.slice(5)]; return !!v && validValue(p, v); };
  const sized = s => s?.page?.size === 'custom' && sides.every(p => valid(s, p));
  const sideRows = el('div', { class: 'di-page-margins di-page-sides' }, sides.map(p => rowEls.get(p)).filter(Boolean));
  const paperNote = el('p', { class: 'di-doc-note di-paper-note', role: 'status', hidden: true });
  let named = null;   // the page before Custom was chosen, which its width and height start from
  control('page.size')?.addEventListener('change', () => {
    if (lastSettings?.page?.size !== 'custom' || sized(lastSettings) || !named) return;
    change({ 'page.width': named.width, 'page.height': named.height });
  });
  control('page.orientation')?.addEventListener('change', () => {
    if (!sized(lastSettings)) return;
    const { width, height, orientation } = lastSettings.page, w = lengthMM(width), h = lengthMM(height);
    if (orientation === 'landscape' ? w < h : w > h) change({ 'page.width': height, 'page.height': width });
  });
  for (const p of sides) control(p)?.addEventListener('input', () => {
    if (!sized(lastSettings)) return;
    const w = lengthMM(lastSettings.page.width), h = lengthMM(lastSettings.page.height), lies = w > h ? 'landscape' : 'portrait';
    if (w !== h && lies !== lastSettings.page.orientation) { change({ 'page.orientation': lies }); announce(`Orientation: ${lies}.`); }
  });
  function drawPaper(settings, setup) {
    const custom = settings.page?.size === 'custom';
    sideRows.hidden = !custom;
    if (!custom) named = setup;
    // A page written wider than tall with no orientation is landscape all the same: say so.
    const w = lengthMM(setup.width), h = lengthMM(setup.height);
    if (w !== h) for (const r of control('page.orientation')?.querySelectorAll?.('input') || []) r.checked = r.value === (w > h ? 'landscape' : 'portrait');
    const room = textRoom(setup);
    const said = custom && !sized(settings) ? `Give the paper a width and a height. Until then, pages are ${setup.size}.`
      : Math.min(room.width, room.height) < 25 ? 'These margins leave too little room for text on this paper. Use smaller margins or a larger paper.' : '';
    if (paperNote.textContent !== said) paperNote.textContent = said;
    paperNote.hidden = !said;
  }

  const element = el('div', { class: 'di-doc-page' }, [
    intro ? el('p', { class: 'di-hint', text: intro }) : null,
    el('div', { class: 'di-page-paper' }, [rowEls.get('page.size'), sideRows, rowEls.get('page.orientation'), paperNote].filter(Boolean)), el('h4', { class: 'di-page-subhead', text: 'Headers, footers, and margins' }), split,
    rowEls.get('page.first_page'), rowEls.get('page.section_first_page'), numberPaths.some(p => rowEls.get(p)) ? numbering : null].filter(Boolean));

  const labelOf = path => SLOTS.find(s => 'page.' + s.path === path)?.label || '';
  function select(path) {
    if (path && path.startsWith('page.margin.')) path = 'margins';
    selected = path === 'margins' || (path && buttons.has(path.replace(/^page\./, ''))) ? path : null;
    const slot = selected && selected !== 'margins';
    for (const [p, b] of buttons) { const on = 'page.' + p === selected; b.setAttribute('aria-pressed', String(on)); b.classList.toggle('di-mini-current', on); }
    for (const b of marginButtons.values()) { b.setAttribute('aria-pressed', String(selected === 'margins')); b.classList.toggle('di-mini-current', selected === 'margins'); }
    for (const s of SLOTS) { const r = rowEls.get('page.' + s.path); if (r) r.hidden = 'page.' + s.path !== selected; }
    editor.hidden = !slot; marginEditor.hidden = selected !== 'margins';
    if (!slot) { split.dataset.selected = selected || ''; if (lastSettings) update(lastSettings); return; }
    split.dataset.selected = selected ? selected.replace(/^page\./, '') : '';
    if (selected) editTitle.textContent = `${labelOf(selected)} ${selected.includes('header') ? 'header' : 'footer'}`;
    if (lastSettings) update(lastSettings);
  }

  const cap = t => t && t[0].toUpperCase() + t.slice(1);
  function update(settings) {
    lastSettings = settings;
    const s = sample() || {};
    const sections = s.sections?.length ? s.sections : [{ title: '' }];
    const count = Math.max(2, s.pages || 2);
    const numbers = pageNumbers(Array.from({ length: count }, () => 0), settings);
    // Page 2 as it is drawn, where it is (`second`); else the first section stands for it.
    const title = (sections[s.second?.section] || sections[0])?.title || '';
    const shown = readsAs ? readsAs(settings) : slotTexts(1, { ...numbers[1], section: 0, heading: s.second?.heading ?? title }, { ...s, sections: [{ title, slots: {} }] }, settings);
    for (const x of SLOTS) {
      const b = buttons.get(x.path), text = shown[x.row][x.col];
      b.querySelector('.di-mini-text').textContent = text;
      b.classList.toggle('di-mini-filled', !!text);
      b.setAttribute('aria-label', `${x.label}: ${text ? `“${text}”` : 'empty'}`);
    }
    // Which page the places show is said to a screen reader alone.
    mini.setAttribute('aria-label', `Headers, footers, and margins, as on page 2 of ${s.pages || 'the document'}${title ? `, in “${title}”` : ''}`);
    drawMargins(settings);
    if (!selected || selected === 'margins') return;
    const p = selected.replace(/^page\./, ''), [row, col] = p.split('.');
    const said = shown[row][col];
    reads.textContent = said ? `On page 2 it reads: “${said}”.` : 'On page 2 it’s empty.';
    // The section being written in: a block of its own (or one it keeps from an earlier section) wins over the setting.
    const at = Number.isInteger(s.section) ? s.section : null, sec = at === null ? null : sections[at];
    const own = sec?.own?.[p], held = sec?.slots?.[p];
    const name = sec ? (sec.title ? `“${sec.title}”` : at === 0 ? 'the first section' : `section ${at + 1}`) : null;
    if (own !== undefined) sectionNote.textContent = `In ${name}, a block in the text sets this place: “${own}”. The setting here is the default for sections without one.`;
    else if (held !== undefined) sectionNote.textContent = `${cap(name)} keeps an earlier section’s block for this place: “${held}”.`;
    else sectionNote.textContent = name ? `${cap(name)} uses this setting.` : '';
    sectionNote.hidden = !sectionNote.textContent;
  }

  // The small page's shape and margins, to scale (custom properties: percentages of the page's width and height), and
  // each side's button and field saying what it is now ("Top margin: 18 mm").
  function drawMargins(settings) {
    if (!setupFor) return;
    let setup, own;
    try { setup = setupFor(settings); own = setupFor(settings, { ownMargins: true }); } catch { return; }
    const w = lengthMM(setup.width), h = lengthMM(setup.height);
    if (!w || !h) return;
    const auto = [...(control('page.size')?.options || [])].find(x => x.value === 'auto'), words = automaticPaper(setupFor);
    if (auto && auto.textContent !== words) auto.textContent = words;
    drawPaper(settings, setup);
    // To scale, the longer side the same length for every paper, so landscape is portrait turned: wider and shorter. A
    // very long strip is drawn less long, so its six places can still be chosen.
    const ratio = Math.min(3, Math.max(1 / 3, w / h));
    mini.style.setProperty('--di-mini-ratio', ratio === w / h ? `${w} / ${h}` : String(ratio));
    mini.style.setProperty('--di-mini-w', `${(Math.min(1, ratio) * 100).toFixed(2)}%`);
    for (const side of SIDES) {
      const mm = lengthMM(setup.margin[side]) ?? 0, of = side === 'top' || side === 'bottom' ? h : w;
      mini.style.setProperty('--di-mini-m' + side[0], `${Math.min(45, (mm / of) * 100).toFixed(2)}%`);
      marginButtons.get(side).setAttribute('aria-label', `${side[0].toUpperCase()}${side.slice(1)} margin: ${setup.margin[side]}`);
      const c = control('page.margin.' + side);
      if (c && own?.margin?.[side]) c.placeholder = `Paper’s own: ${own.margin[side]}`;
    }
    if (!sameSet) {
      sameSet = true;
      sameBox.checked = SIDES.every(x => (control('page.margin.' + x)?.value ?? '') === (control('page.margin.top')?.value ?? '')) && new Set(SIDES.map(x => setup.margin[x])).size === 1;
      showSame();
    }
  }

  function focusSlot(path) {
    if (path.startsWith('page.margin.')) { select('margins'); control(same() ? 'page.margin.top' : path)?.focus(); return; }
    const details = control(path)?.closest('details');
    if (details) details.open = true;
    if (buttons.has(path.replace(/^page\./, ''))) select(path);
    const c = control(path);
    if (c) { c.scrollIntoView?.({ block: 'center' }); (c.tagName === 'FIELDSET' ? c.querySelector('input') : c).focus(); }
  }
  return { element, disclosures: [numbering], update, focusSlot, select, selected: () => selected };
}
