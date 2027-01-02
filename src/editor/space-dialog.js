// draft.inator: the Space, Line break, and Hyphen dialogs (spaces.js). Insert ▸ Space… and Insert ▸ Line break… open
// the first two for a new one; clicking a chip in Tidy view (or Enter just before it) opens its dialog to change it in
// place, or Delete it.
//   Space: an amount (spaces, em, or thin spaces) and "Keep words together". One space kept together is written as the
//     literal U+00A0, thin spaces as their characters, anything else as {space …} (writeSpace).
//   Line break: the space after it, Single, 1.5, or Double with one click, or a custom amount in lines, points, or em.
//     Single keeps Markdown's backslash as typed; the others are {break line …} (writeLineBreak).
//   Hyphen: soft or non-breaking.
// Each writes only what changed: a tag's options after `|` stay as written. Built with the editor's el() (no inline
// handlers), a <dialog> named by its <h2>, laid out as the Break dialog is (breaks.js: radios with hints, What it
// writes, then Delete, Cancel, and Save); Escape or Cancel closes it, and Save stays unavailable until something would
// change.

import { spaceSetting, writeSpace, checkSpace, lineSetting, lineAmountOf, writeLineBreak, LINE_SPACINGS, MAX_SPACES, MAX_EM,
  MAX_LINES, MAX_PT, MAX_VEM } from './spaces.js';

let ids = 0;

/** What a dialog shows in What it writes: the invisible characters named. */
export const shown = s => String(s).replace(/\u00a0/g, '⍽').replace(/\u202f/g, '[thin nb]').replace(/\u2009/g, '[thin]')
  .replace(/\u00ad/g, '[soft hyphen]').replace(/\u2011/g, '[nb hyphen]').replace(/\n/g, '⏎');

/** The units each dialog offers, as the select shows them. */
export const SPACE_UNITS = Object.freeze([['spaces', 'spaces'], ['em', 'em'], ['thin', 'thin spaces']]);
export const LINE_UNITS = Object.freeze([['lines', 'lines'], ['pt', 'points (pt)'], ['em', 'em']]);
export const HYPHENS = Object.freeze([
  { id: 'soft-hyphen', label: 'Soft hyphen', hint: 'a place a long word may break', text: '\u00ad' },
  { id: 'nb-hyphen', label: 'Non-breaking hyphen', hint: 'the words either side stay on one line', text: '\u2011' }
]);

/** The parts every one of these dialogs (and the Link dialog) has: its frame, What it writes, the problem line, and the
 * buttons (`removeLabel`: what Delete is called). */
export function frame(editor, { name, title, found, body, removeLabel = 'Delete' }) {
  const { el } = editor, n = ++ids, titleId = `di-${name}-${n}-title`;
  const out = el('output', { class: 'di-code' });
  const problem = el('p', { class: 'di-error', role: 'alert' });
  const cancel = el('button', { type: 'button', class: 'di-quiet', text: 'Cancel' });
  const remove = found ? el('button', { type: 'button', class: 'di-quiet di-danger', text: removeLabel }) : null;
  const save = el('button', { type: 'submit', class: 'di-primary', text: found ? 'Save' : 'Insert' });
  const form = el('form', { method: 'dialog' }, [el('h2', { id: titleId, text: title }), ...body(n),
    el('h3', { text: 'What it writes' }), out, problem, el('div', { class: 'di-actions' }, [remove, el('span', { class: 'di-spacer' }), cancel, save])]);
  const dialog = el('dialog', { class: `di-dialog di-ask di-${name}-dialog`, 'aria-labelledby': titleId }, [form]);
  editor.root.append(dialog);
  const opener = document.activeElement;
  const close = () => { dialog.close(); dialog.remove(); if (opener?.isConnected) opener.focus(); else editor.focus(); };
  cancel.addEventListener('click', close);
  dialog.addEventListener('cancel', e => { e.preventDefault(); close(); });
  const still = () => !found || editor.getText().slice(found.start, found.end) === found.raw;
  const done = () => { dialog.close(); dialog.remove(); };
  // Save available or not, with the reason in its tooltip.
  const ready = (ok, why) => { if (ok) { save.removeAttribute('aria-disabled'); save.removeAttribute('title'); } else { save.setAttribute('aria-disabled', 'true'); save.title = why; } };
  return { el, n, form, dialog, out, problem, save, remove, still, done, ready };
}

const radio = (el, n, name, x, checked, change) => {
  const id = `di-${name}-${n}-${x.id}`;
  const r = el('input', { type: 'radio', name: `di-${name}-${n}`, id, value: x.id, 'aria-describedby': x.hint ? id + '-hint' : null });
  r.checked = checked;
  r.addEventListener('change', () => { if (r.checked) change(x.id); });
  return el('div', { class: 'di-import-choice' }, [r, el('label', { for: id }, [el('span', { text: x.label }), x.hint && el('small', { id: id + '-hint', text: ' ' + x.hint })])]);
};

/**
 * The Space dialog. `editor`: `{ el, root, getText, replace(a, b, text, selection), insert(text, label), announce,
 * focus }`. `found`: the chip's stretch (findSpaces' or findTypoChars', with `kind` and `raw`), or null for a new one.
 */
export function openSpaceDialog(editor, { found = null } = {}) {
  const start = found ? spaceSetting(found) : { unit: 'spaces', number: 1, keep: false };
  let number, unit, keep, hint;
  const f = frame(editor, { name: 'space', title: 'Space', found, body: n => {
    const { el } = editor, numId = `di-space-${n}-number`, unitId = `di-space-${n}-unit`, hintId = `di-space-${n}-hint`, keepId = `di-space-${n}-keep`;
    number = el('input', { id: numId, type: 'number', min: '0.25', step: 'any', inputmode: 'decimal', 'aria-describedby': hintId });
    number.value = String(start.number);
    unit = el('select', { id: unitId }, SPACE_UNITS.map(([v, text]) => el('option', { value: v, text })));
    unit.value = start.unit;
    hint = el('p', { class: 'hint', id: hintId });
    keep = el('input', { type: 'checkbox', id: keepId, 'aria-describedby': keepId + '-hint' });
    keep.checked = start.keep;
    return [
      el('div', { class: 'di-break-columns' }, [el('label', { for: numId, text: 'Amount' }),
        el('div', { class: 'di-space-amount' }, [number, el('label', { for: unitId, class: 'di-sr', text: 'Unit' }), unit]), hint]),
      el('div', { class: 'di-import-choice di-space-keep' }, [keep, el('label', { for: keepId }, [el('span', { text: 'Keep words together' }),
        el('small', { id: keepId + '-hint', text: ' the words either side stay on one line' })])]),
      found?.problem ? el('p', { class: 'hint', text: `Written now: ${found.raw}, which this editor doesn’t know. Saving replaces it.` }) : null,
      found?.options ? el('p', { class: 'hint di-space-kept', text: `Also kept as written: ${found.options}` }) : null
    ];
  } });
  const setting = () => ({ unit: unit.value, number: number.value.trim(), keep: keep.checked });
  function result() {
    const s = setting(), c = checkSpace(s);
    if (c.problem) return c;
    return writeSpace({ ...s, number: +s.number }, found?.kind === 'space' ? found.raw : '');
  }
  function draw() {
    hint.textContent = unit.value === 'em' ? `An em is the size of the text; in quarters, up to ${MAX_EM}.` : `Up to ${MAX_SPACES}.`;
    const r = result();
    f.problem.textContent = r.problem || '';
    f.out.textContent = r.problem ? '' : shown(r.text);
    const same = found && !r.problem && r.text === found.raw;
    // The same setting as what's there (a bare {space} stays bare): nothing to save.
    const unchanged = found && !found.problem && JSON.stringify({ ...spaceSetting(found) }) === JSON.stringify({ ...setting(), number: +setting().number });
    f.ready(!r.problem && !same && !unchanged, r.problem || 'Nothing changed yet');
  }
  number.addEventListener('input', draw);
  unit.addEventListener('change', draw);
  keep.addEventListener('change', draw);
  f.remove?.addEventListener('click', () => {
    if (!f.still()) { f.problem.textContent = 'The article changed while this was open. Cancel and try again.'; return; }
    const t = editor.getText(), spaced = /[ \t\n]/.test(t[found.start - 1] || '\n') || /[ \t\n]/.test(t[found.end] || '\n');
    f.done();
    editor.replace(found.start, found.end, spaced ? '' : ' ', [0, 0]);
    editor.announce('Space deleted: an ordinary space in its place.');
    editor.focus();
  });
  f.form.addEventListener('submit', e => {
    e.preventDefault();
    const r = result();
    if (r.problem) { f.problem.textContent = r.problem; number.focus(); return; }
    if (f.save.getAttribute('aria-disabled') === 'true') { f.problem.textContent = 'Nothing changed yet.'; return; }
    if (!f.still()) { f.problem.textContent = 'The article changed while this was open. Cancel and try again.'; return; }
    f.done();
    if (found) { editor.replace(found.start, found.end, r.text, [r.text.length, r.text.length]); editor.announce('Saved: space.'); }
    else editor.insert(r.text, 'Space');
    editor.focus();
  });
  draw();
  f.dialog.showModal();
  number.focus(); number.select?.();
}

/**
 * The Line break dialog. `found`: findLineBreaks' stretch (with `raw`), or null for a new one (Single writes
 * Markdown's backslash and a new line; the others `{break line …}` and a new line).
 */
export function openLineBreakDialog(editor, { found = null } = {}) {
  const start = found ? lineSetting(found) : { choice: 'single', number: 1, unit: 'lines' };
  const state = { choice: start.choice };
  let number, unit, custom, hint, set;
  const choices = [...LINE_SPACINGS, { id: 'custom', label: 'Custom', hint: 'an amount you choose' }];
  const f = frame(editor, { name: 'line-break', title: 'Line break', found, body: n => {
    const { el } = editor, numId = `di-line-break-${n}-number`, unitId = `di-line-break-${n}-unit`, hintId = `di-line-break-${n}-hint`;
    set = el('fieldset', { class: 'di-import-item' }, [el('legend', { text: 'Space after it' }),
      ...choices.map(x => radio(el, n, 'line-break', x, x.id === state.choice, v => { state.choice = v; draw(); }))]);
    number = el('input', { id: numId, type: 'number', min: '0.25', step: 'any', inputmode: 'decimal', 'aria-describedby': hintId });
    number.value = String(start.number);
    unit = el('select', { id: unitId }, LINE_UNITS.map(([v, text]) => el('option', { value: v, text })));
    unit.value = start.unit;
    hint = el('p', { class: 'hint', id: hintId });
    custom = el('div', { class: 'di-break-columns' }, [el('label', { for: numId, text: 'Custom amount' }),
      el('div', { class: 'di-space-amount' }, [number, el('label', { for: unitId, class: 'di-sr', text: 'Unit' }), unit]), hint]);
    const typed = found && found.form !== 'tag'
      ? el('p', { class: 'hint', text: found.form === 'spaces' ? 'Written now as spaces at the end of the line. Single keeps them as typed.' : 'Written now as Markdown’s backslash at the end of the line. Single keeps it as typed.' }) : null;
    return [set, custom, typed,
      found?.problem ? el('p', { class: 'hint', text: `Written now: ${found.raw}, an amount this editor doesn’t know. Saving replaces it.` }) : null,
      found?.options ? el('p', { class: 'hint', text: `Also kept as written: ${found.options}` }) : null];
  } });
  function result() {
    const a = lineAmountOf({ choice: state.choice, number: number.value, unit: unit.value });
    if (a.problem) return a;
    if (found) return { rep: writeLineBreak(editor.getText(), found, a.amount) };
    return { text: a.amount ? `{break line ${a.amount}}\n` : '\\\n' };
  }
  function draw() {
    custom.hidden = state.choice !== 'custom';
    hint.textContent = unit.value === 'pt' ? `Space after the line, in whole points, up to ${MAX_PT}.` : unit.value === 'em' ? `Space after the line; an em is the size of the text; in quarters, up to ${MAX_VEM}.` : `Line spacing, in quarters, from 1 (single) to ${MAX_LINES}: 2 is double.`;
    const r = result();
    f.problem.textContent = r.problem || '';
    f.out.textContent = r.problem ? '' : shown((r.text ?? r.rep.text).replace(/\n$/, '\n'));
    const same = found && r.rep && r.rep.text === found.raw;
    f.ready(!r.problem && !same, r.problem || 'Nothing changed yet');
  }
  number.addEventListener('input', draw);
  unit.addEventListener('change', draw);
  f.remove?.addEventListener('click', () => {
    if (!f.still()) { f.problem.textContent = 'The article changed while this was open. Cancel and try again.'; return; }
    f.done();
    editor.replace(found.start, found.end, found.form === 'tag' && !found.alone && !/\n/.test(editor.getText()[found.end] || '\n') ? ' ' : '', [0, 0]);
    editor.announce('Line break deleted.');
    editor.focus();
  });
  f.form.addEventListener('submit', e => {
    e.preventDefault();
    const r = result();
    if (r.problem) { f.problem.textContent = r.problem; number.focus(); return; }
    if (f.save.getAttribute('aria-disabled') === 'true') { f.problem.textContent = 'Nothing changed yet.'; return; }
    if (!f.still()) { f.problem.textContent = 'The article changed while this was open. Cancel and try again.'; return; }
    f.done();
    if (found) { editor.replace(r.rep.start, r.rep.end, r.rep.text, [r.rep.text.length, r.rep.text.length]); editor.announce('Saved: line break.'); }
    else editor.insert(r.text, 'Line break');
    editor.focus();
  });
  draw();
  f.dialog.showModal();
  (set.querySelector('input:checked') || set.querySelector('input')).focus();
}

/** The Hyphen dialog: a soft or non-breaking hyphen (findTypoChars' stretch, with `kind` and `raw`), changed or deleted. */
export function openHyphenDialog(editor, { found }) {
  const state = { kind: found.kind };
  let set;
  const f = frame(editor, { name: 'hyphen', title: 'Hyphen', found, body: n => {
    set = el => el('fieldset', { class: 'di-import-item' }, [el('legend', { text: 'Kind' }),
      ...HYPHENS.map(x => radio(el, n, 'hyphen', x, x.id === state.kind, v => { state.kind = v; draw(); }))]);
    set = set(editor.el);
    return [set];
  } });
  const text = () => HYPHENS.find(h => h.id === state.kind).text.repeat(found.count || 1);
  function draw() { f.out.textContent = shown(text()); f.ready(text() !== found.raw, 'Nothing changed yet'); }
  f.remove.addEventListener('click', () => {
    if (!f.still()) { f.problem.textContent = 'The article changed while this was open. Cancel and try again.'; return; }
    f.done(); editor.replace(found.start, found.end, '', [0, 0]); editor.announce('Hyphen deleted.'); editor.focus();
  });
  f.form.addEventListener('submit', e => {
    e.preventDefault();
    if (f.save.getAttribute('aria-disabled') === 'true') { f.problem.textContent = 'Nothing changed yet.'; return; }
    if (!f.still()) { f.problem.textContent = 'The article changed while this was open. Cancel and try again.'; return; }
    const t = text();
    f.done(); editor.replace(found.start, found.end, t, [t.length, t.length]); editor.announce(`Saved: ${HYPHENS.find(h => h.id === state.kind).label.toLowerCase()}.`); editor.focus();
  });
  draw();
  f.dialog.showModal();
  set.querySelector('input:checked').focus();
}
