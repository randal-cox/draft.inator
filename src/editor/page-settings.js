// draft.inator: the Page tab of File → Document settings… (document-dialog.js): paper size, the headers and footers,
// what first pages carry, and margins and page numbering. The headers and footers are chosen on a small page: six
// buttons where they print (upper and lower; left, centre, and right), each showing a hint of what it says, the one
// being edited highlighted. Choosing one reveals its editor beside the page, with room to work: the slot's text (a
// template, the document's default for every section), the tokens to put in it, a live preview of how it reads, and
// "Edit for this section in the text", which goes to (or writes) that section's {header right} … {header end} block,
// where anything richer is written (an image, a masthead, formatting) with the full editor and Grammarly. Clicking a
// header or footer in Pages layout opens this tab on that slot. Plain browser JavaScript, no inline handlers or styles.

import { SLOTS, TOKENS, slotTexts, pageNumbers } from './pages.js';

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
 * @param {(path: string) => void} [o.editInText]  Go to, or write, this section's block for a slot (the dialog closes).
 * @param {(message: string) => void} [o.announce]
 * @returns {{ element: HTMLElement, disclosures: HTMLDetailsElement[], update: (settings: object) => void,
 *   focusSlot: (path: string) => void, select: (path: string|null) => void, selected: () => string|null }}
 *   Paths are settings' paths ('page.header.right').
 */
export function pageSection({ el, rowEls, rows, id, readable, disclosure, sample = () => ({}), editInText = null, announce = () => {} }) {
  const control = path => rows.get(path)?.control;
  let selected = null, lastSettings = null;

  // The small page: six buttons where the headers and footers print, around lines standing for the text.
  const buttons = new Map(SLOTS.map(s => {
    const b = el('button', { type: 'button', class: `di-mini-slot di-mini-${s.col}`, 'data-slot': s.path, 'aria-pressed': 'false' },
      [el('span', { class: 'di-mini-where', 'aria-hidden': 'true', text: SHORT[s.path] }), el('span', { class: 'di-mini-text', 'aria-hidden': 'true' })]);
    b.addEventListener('click', () => { select('page.' + s.path); control('page.' + s.path)?.focus(); });
    return [s.path, b];
  }));
  const miniCaption = el('p', { class: 'di-hint di-mini-caption', id: id + '-mini-cap' });
  const mini = el('div', { class: 'di-mini-page', role: 'group', 'aria-label': 'Headers and footers: choose a place on the page', 'aria-describedby': miniCaption.id }, [
    el('div', { class: 'di-mini-band di-mini-head' }, SLOTS.slice(0, 3).map(s => buttons.get(s.path))),
    el('div', { class: 'di-mini-body', 'aria-hidden': 'true' }, Array.from({ length: 10 }, (_, i) => el('span', { class: 'di-mini-line' + (i === 0 ? ' di-mini-heading' : '') }))),
    el('div', { class: 'di-mini-band di-mini-foot' }, SLOTS.slice(3).map(s => buttons.get(s.path)))]);

  // The editor a place reveals: its text (the dialog's row for it), the tokens, how it reads, and the way to the text.
  const editTitle = el('h4', { class: 'di-slot-edit-title', id: id + '-slot-title' });
  const slotRows = el('div', { class: 'di-slot-rows' }, SLOTS.map(s => { const r = rowEls.get('page.' + s.path); if (r) { r.classList.add('di-slot-row'); r.hidden = true; } return r; }).filter(Boolean));
  const tokenHint = el('p', { class: 'di-hint', id: id + '-tokens-hint', text: 'Tokens, put in at the cursor:' });
  const tokens = el('div', { class: 'di-page-tokens', role: 'group', 'aria-labelledby': tokenHint.id }, TOKENS.map(t => {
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
  const none = el('p', { class: 'di-hint di-slot-none', text: 'Choose a place on the page to edit what it says.' });
  const split = el('div', { class: 'di-page-slots' }, [el('div', { class: 'di-mini-wrap' }, [mini, miniCaption]), el('div', { class: 'di-slot-side' }, [none, editor])]);

  // Margins, and page numbering, behind disclosures: set once, rarely changed.
  const marginPaths = ['top', 'right', 'bottom', 'left'].map(side => 'page.margin.' + side);
  const numberPaths = ['page.numbering.start', 'page.numbering.from_section', 'page.numbering.restart_at_sections'];
  const margins = disclosure({ key: 'page-margins', label: 'Margins', kids: [el('div', { class: 'di-page-margins' }, marginPaths.map(p => rowEls.get(p)).filter(Boolean))] });
  margins.paths = marginPaths;
  const numbering = disclosure({ key: 'page-numbers', label: 'Page numbers', kids: numberPaths.map(p => rowEls.get(p)).filter(Boolean) });
  numbering.paths = numberPaths;

  const element = el('div', { class: 'di-doc-page' }, [
    el('p', { class: 'di-hint', text: 'For Pages layout and printing: the paper, and what each page carries in its margins.' }),
    rowEls.get('page.size'), el('h4', { class: 'di-page-subhead', text: 'Headers and footers' }), split,
    rowEls.get('page.first_page'), rowEls.get('page.section_first_page'), margins, numbering].filter(Boolean));

  const labelOf = path => SLOTS.find(s => 'page.' + s.path === path)?.label || '';
  function select(path) {
    selected = path && buttons.has(path.replace(/^page\./, '')) ? path : null;
    for (const [p, b] of buttons) { const on = 'page.' + p === selected; b.setAttribute('aria-pressed', String(on)); b.classList.toggle('di-mini-current', on); }
    for (const s of SLOTS) { const r = rowEls.get('page.' + s.path); if (r) r.hidden = 'page.' + s.path !== selected; }
    editor.hidden = !selected; none.hidden = !!selected;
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
    const shown = slotTexts(1, { ...numbers[1], section: 0 }, { ...s, sections: [{ title: sections[0]?.title || '', slots: {} }] }, settings);
    for (const x of SLOTS) {
      const b = buttons.get(x.path), text = shown[x.row][x.col];
      b.querySelector('.di-mini-text').textContent = text;
      b.classList.toggle('di-mini-filled', !!text);
      b.setAttribute('aria-label', `${x.label}: ${text ? `“${text}”` : 'empty'}`);
    }
    miniCaption.textContent = `Page 2 of ${s.pages || 'the document'}${sections[0]?.title ? `, in “${sections[0].title}”` : ''}, as the settings fill it in.`;
    if (!selected) return;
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

  function focusSlot(path) {
    const details = control(path)?.closest('details');
    if (details) details.open = true;
    if (buttons.has(path.replace(/^page\./, ''))) select(path);
    const c = control(path);
    if (c) { c.scrollIntoView?.({ block: 'center' }); (c.tagName === 'FIELDSET' ? c.querySelector('input') : c).focus(); }
  }
  return { element, disclosures: [margins, numbering], update, focusSlot, select, selected: () => selected };
}
