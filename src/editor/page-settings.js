// draft.inator: the Page part of File → Document settings… (document-dialog.js): paper size, margins, the six header
// and footer slots as a grid around a small live page, the tokens to put in them, and page numbering. One builder that
// takes the Page group's fieldset as the dialog drew it (each setting a row, with where its value comes from and a way
// back) and arranges it, so it drops into the dialog as a section today and as a tab of its own in a tabbed dialog.
// Plain browser JavaScript, no inline handlers or styles.

import { SLOTS, TOKENS, slotTexts, pageNumbers } from './pages.js';

/**
 * Arrange the Page group's rows.
 * @param {object} o
 * @param {Function} o.el  The editor's element maker.
 * @param {HTMLFieldSetElement} o.fieldset  The group's fieldset, its rows inside (each `[data-path]`).
 * @param {Map<string, { control: HTMLElement }>} o.rows  The dialog's rows, by path.
 * @param {string} o.id  A prefix for ids.
 * @param {boolean} o.readable  Whether the settings can be changed here.
 * @param {() => object} [o.sample]  The document's {title}, {date}, {author}, page count, and sections, for the
 *   little page.
 * @param {(message: string) => void} [o.announce]
 * @returns {{ element: HTMLElement, update: (settings: object) => void, focusSlot: (path: string) => void,
 *   expand: (path: string|null) => void }}  `expand` opens a slot out (as focusing it does), or closes it (null).
 */
export function pageSection({ el, fieldset, rows, id, readable, sample = () => ({}), announce = () => {} }) {
  const row = path => fieldset.querySelector(`[data-path="${path}"]`);
  const control = path => rows.get(path)?.control;
  let lastField = control('page.header.left');

  // The six slots, in a grid around a small page that shows them filled in.
  const thumbHead = SLOTS.slice(0, 3).map(s => el('span', { class: `di-thumb-slot di-thumb-${s.col}` }));
  const thumbFoot = SLOTS.slice(3).map(s => el('span', { class: `di-thumb-slot di-thumb-${s.col}` }));
  const thumbCaption = el('p', { class: 'di-hint di-page-thumb-caption', id: id + '-thumb-cap' });
  const thumb = el('div', { class: 'di-page-thumb', role: 'img', 'aria-describedby': thumbCaption.id }, [
    el('div', { class: 'di-thumb-band di-thumb-head' }, thumbHead),
    el('div', { class: 'di-thumb-text', 'aria-hidden': 'true' }, Array.from({ length: 9 }, (_, i) => el('span', { class: 'di-thumb-line' + (i === 0 ? ' di-thumb-heading' : '') }))),
    el('div', { class: 'di-thumb-band di-thumb-foot' }, thumbFoot)]);
  const grid = el('div', { class: 'di-page-grid', role: 'group', 'aria-label': 'Headers and footers: six places on every page' });
  const slotRows = new Map(SLOTS.map(s => [s.path, row('page.' + s.path)]));
  for (const r of slotRows.values()) r?.classList.add('di-slot-row');
  for (const s of SLOTS.slice(0, 3)) grid.append(slotRows.get(s.path));
  grid.append(el('div', { class: 'di-page-thumb-wrap' }, [thumb, thumbCaption]));
  for (const s of SLOTS.slice(3)) grid.append(slotRows.get(s.path));
  for (const s of SLOTS) {
    const c = control('page.' + s.path);
    c?.classList.add('di-slot-field');
    c?.addEventListener('focus', () => { lastField = c; });
  }
  // Six slots side by side leave each one narrow, so the slot being edited opens out: focused (clicked, tabbed to, or
  // opened from a page's margin), it takes the grid's full width, larger, with the other five as a row of small fields
  // above it; leaving the slots (not for a token button, which keeps the focus) closes it again.
  let expanded = null, collapseTimer = 0;
  function expand(r) {
    clearTimeout(collapseTimer);
    if (expanded === r) return;
    expanded?.classList.remove('di-slot-expanded');
    expanded = r;
    grid.classList.toggle('di-page-grid-expanded', !!r);
    grid.dataset.expanded = r ? r.dataset.path.replace(/^page\./, '') : '';
    r?.classList.add('di-slot-expanded');
  }
  grid.addEventListener('focusin', e => { const r = e.target.closest?.('.di-slot-row'); if (r) expand(r); });
  grid.addEventListener('focusout', () => {
    clearTimeout(collapseTimer);
    collapseTimer = setTimeout(() => { if (!grid.contains(grid.ownerDocument.activeElement)) expand(null); }, 0);
  });

  // The tokens, as buttons that put one into the header or footer last chosen, at its cursor.
  const tokenHint = el('p', { class: 'di-hint', id: id + '-tokens-hint', text: 'Put a token in the header or footer last chosen, at its cursor:' });
  const tokens = el('div', { class: 'di-page-tokens', role: 'group', 'aria-labelledby': tokenHint.id }, TOKENS.map(t => {
    const b = el('button', { type: 'button', class: 'di-token', text: `{${t.id}}`, title: `${t.label}: ${t.hint}`, 'aria-label': `Insert {${t.id}}, ${t.label.toLowerCase()}`, disabled: !readable });
    // A click mustn't take the focus from the slot (it would close up under the pointer); the keyboard's does, and the
    // click puts it back.
    b.addEventListener('mousedown', e => { if (expanded) e.preventDefault(); });
    b.addEventListener('click', () => {
      const f = lastField || control('page.header.left');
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
  const blocksHint = el('p', { class: 'di-hint', text: 'These are every section’s. A section can have its own: a block anywhere in it, such as {header right} on a line, its text on the next lines, then {header end}. It never shows in the text. A block that starts with an image, ![Name](logo.svg), lays out as a masthead: the image, then its next line large and the rest small beside it.' });

  // Margins, and page numbering, behind disclosures: set once, rarely changed.
  const margins = el('details', { class: 'di-doc-more' }, [el('summary', { text: 'Margins' }),
    el('div', { class: 'di-page-margins' }, ['top', 'right', 'bottom', 'left'].map(side => row('page.margin.' + side)))]);
  const numbering = el('details', { class: 'di-doc-more' }, [el('summary', { text: 'Page numbers' }),
    ...['page.numbering.start', 'page.numbering.from_section', 'page.numbering.restart_at_sections'].map(row)]);

  const intro = el('p', { class: 'di-hint', text: 'For Pages layout and printing: the paper, and what each page carries in its margins.' });
  const legend = fieldset.querySelector(':scope > legend');
  fieldset.classList.add('di-doc-page');
  fieldset.replaceChildren(...[legend, intro, row('page.size'), grid, tokenHint, tokens, blocksHint, row('page.first_page'), row('page.section_first_page'), margins, numbering].filter(Boolean));

  function update(settings) {
    const s = sample() || {};
    const sections = s.sections?.length ? s.sections : [{ title: '' }];
    const count = Math.max(2, s.pages || 2);
    const numbers = pageNumbers(Array.from({ length: count }, () => 0), settings);
    const shown = slotTexts(1, { ...numbers[1], section: 0 }, { ...s, sections: [{ title: sections[0]?.title || '', slots: {} }] }, settings);
    const filled = SLOTS.map(x => shown[x.row][x.col]);
    [...thumbHead, ...thumbFoot].forEach((span, i) => { span.textContent = filled[i]; });
    const said = SLOTS.map((x, i) => filled[i] && `${x.label}: “${filled[i]}”`).filter(Boolean);
    thumb.setAttribute('aria-label', `Page 2, as it prints${said.length ? ': ' + said.join('; ') : ': nothing in its margins'}.`);
    thumbCaption.textContent = `Page 2 of ${s.pages || 'the document'}${sections[0]?.title ? `, in “${sections[0].title}”` : ''}.`;
  }
  function focusSlot(path) {
    const details = control(path)?.closest('details');
    if (details) details.open = true;
    const c = control(path);
    if (c) { c.scrollIntoView({ block: 'center' }); (c.tagName === 'FIELDSET' ? c.querySelector('input') : c).focus(); }
  }
  return { element: fieldset, update, focusSlot, expand: path => expand(path ? slotRows.get(path.replace(/^page\./, '')) : null) };
}
