// One setting's row: its label, control, badge, Reset, hint, and note, as Document settings draws it (document-dialog.js)
// and the page setup panel for other apps (page-panel.js). Plain browser JavaScript, no inline handlers.
import { validValue, readLength } from './document.js';

// Help longer than this goes to hover (the row's title), and stays as the control's description for a screen reader.
const LONG_HINT = 70;

/** What every row has, whatever its control: the badge (`from`), Reset, the note under it, the hint, and the label's line. */
export function rowParts(el, s, rid) {
  const fromId = rid + '-from', hintId = rid + '-hint';
  const from = el('span', { class: 'di-doc-badge', id: fromId, hidden: true });
  const reset = el('button', { type: 'button', class: 'di-link-button di-doc-reset', text: 'Reset', hidden: true });
  const note = el('p', { class: 'di-doc-note', hidden: true });
  const long = s.hint && s.hint.length > LONG_HINT;
  const hint = s.hint ? el('p', { class: long ? 'di-sr' : 'di-hint', id: hintId, text: s.hint }) : null;
  const describedBy = [fromId, hint && hintId].filter(Boolean).join(' ');
  const meta = el('span', { class: 'di-doc-meta' }, [from, reset]);
  const head = label => el('div', { class: 'di-doc-head' }, [label, meta]);
  return { from, reset, note, long, hint, describedBy, meta, head };
}

/**
 * The control for a setting of a simple type: a choice, a yes or no, a count, a word, a length, or a template.
 * @param {Function} el  The editor's element maker.
 * @param {object} s  The setting (SETTINGS, document.js).
 * @param {object} parts  rowParts's.
 * @param {{ rid: string, readable: boolean, locale?: string, changed: (s: object, value: any) => void }} o  `locale` says
 *   which unit a length typed without one gets (default: the browser's). `changed` is called with each
 *   value the setting takes; one it doesn't take is marked, said in the note, and not passed on.
 * @returns {{ control: HTMLElement, read: () => any, write: (v: any) => void, kids: Array<Node|null> }}
 */
export function simpleControl(el, s, { hint, note, describedBy, meta, head }, { rid, readable, changed, locale = globalThis.navigator?.language || '' }) {
  let control, read, write, kids;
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
  } else if (s.type === 'choice') {
    control = el('select', { id: rid, 'aria-describedby': describedBy, disabled: !readable }, s.choices.map(c => el('option', { value: String(c.value), text: c.label })));
    control.addEventListener('change', () => changed(s, s.choices[control.selectedIndex].value));
    read = () => s.choices[control.selectedIndex]?.value;
    write = v => { const i = s.choices.findIndex(c => c.value === v); if (i >= 0) control.selectedIndex = i; };
    kids = [head(el('label', { for: rid, text: s.label })), control, hint, note];
  } else {
    const listId = rid + '-list';
    const list = el('datalist', { id: listId }, (s.suggestions || []).filter(Boolean).map(w => el('option', { value: w })));
    // A word, a length (page.margin.*), or a header or footer's template (page.header.*, page.footer.*).
    control = el('input', { type: 'text', id: rid, class: s.type === 'template' ? 'di-slot-input' : 'di-short', list: s.suggestions ? listId : null, maxlength: String(s.max), autocomplete: 'off',
      spellcheck: s.type === 'template' ? 'true' : 'false', placeholder: s.placeholder || null, 'aria-describedby': describedBy, disabled: !readable });
    // A length without its unit gets the writer's own, said beside it while typing and written in the box on leaving.
    const lengthOf = () => readLength(control.value, locale, { paper: !!s.range });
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
  return { control, read, write, kids };
}

/** A row's element, from its kids. */
export const rowElement = (el, s, { long }, kids) => {
  const div = el('div', { class: 'di-doc-row' + (s.type === 'flag' ? ' di-doc-flag' : ''), 'data-path': s.path }, kids.filter(Boolean));
  if (long) div.title = s.hint;
  return div;
};

/** What takes the focus in a control. */
export const focusable = control => (control.tagName === 'FIELDSET' ? control.querySelector('input:checked') || control.querySelector('input') : control.tagName === 'OL' ? control.querySelector('button:not([disabled])') : control);
