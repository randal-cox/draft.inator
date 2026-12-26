// draft.inator: the Space dialog. Clicking a typographic chip in Tidy view (or Enter just before it) opens it, to change
// the chip in place: the kind of space (no-break, thin, or forced, with a forced space's width), the kind of hyphen
// (soft or no-break), how a line break is written (Markdown's backslash or {break line}), or blank space's height.
// Insert ▸ Space ▸ Blank space, custom… opens it for a new one. It writes only what changed (typoReplacement,
// spaces.js): a forced space's or blank space's options after `|` stay as written. Built with the editor's el() (no
// inline handlers), a <dialog> named by its <h2>; Escape or Cancel closes it, and Save stays unavailable until
// something would change.

import { spaceWidth, vspaceAmount, typoReplacement, typoGroup, TYPO_GROUPS, MAX_SPACES, MAX_EM, MAX_LINES, MAX_VEM } from './spaces.js';

let ids = 0;

/**
 * The amount a dialog's fields make, as written in the tag (`3`, `2em`, `1.5`), or a problem in words.
 * @param {'space'|'vspace'} kind
 * @param {string} number  As typed.
 * @param {'count'|'lines'|'em'} unit
 * @returns {{ amount: string|null, value?: object, problem?: string }}
 */
export function amountFrom(kind, number, unit) {
  const n = String(number ?? '').trim();
  if (!/^(\d+(?:\.\d+)?|\.\d+)$/.test(n)) return { amount: null, problem: 'Type a number.' };
  const amount = unit === 'em' ? `${+n}em` : String(+n);
  const r = kind === 'space' ? spaceWidth(amount) : vspaceAmount(amount);
  if (r.problem) return { amount, problem: r.problem.replace(/^\{[^}]*\}: /, '').replace(/^./, c => c.toUpperCase()) + '.' };
  return { amount, value: r };
}

/** What each kind is called in the dialog. */
export const TYPO_LABELS = Object.freeze({
  nbsp: 'Non-breaking space', 'thin-space': 'Thin space', space: 'Forced space (a width you choose)',
  'soft-hyphen': 'Soft hyphen (a place a long word may break)', 'nb-hyphen': 'Non-breaking hyphen',
  backslash: 'A backslash at the end of the line (Markdown’s own)', tag: '{break line}, spelled out', spaces: 'Spaces at the end of the line, as written'
});

/**
 * Open the dialog. `editor`: `{ el, root, getText, replace(a, b, text, selection), insert(text, label), announce,
 * focus }`. `found`: the chip's stretch (`{ start, end, kind, raw?, count?, em?, lines?, form?, options? }`), or null
 * for new blank space (`kind: 'vspace'`).
 */
export function openSpaceDialog(editor, { kind, found = null }) {
  const { el } = editor, n = ++ids;
  const opener = document.activeElement;
  const group = typoGroup(found ? found.kind : kind);
  const state = { kind: found ? found.kind : kind, form: found?.form || 'backslash' };
  const amounted = k => k === 'space' || k === 'vspace';
  // The amount fields start at what's written (a run of no-break spaces offers its length as a forced space's width).
  const startAmount = !found ? { number: '1', unit: 'lines' } : found.em ? { number: String(found.em), unit: 'em' }
    : found.kind === 'vspace' ? { number: String(found.problem ? 1 : found.lines || 1), unit: 'lines' }
    : { number: String(found.problem ? 1 : found.count || 1), unit: 'count' };
  const vertical = group === 'vspace';
  const titleId = `di-space-${n}-title`, numId = `di-space-${n}-number`, unitId = `di-space-${n}-unit`, hintId = `di-space-${n}-hint`;
  const radios = (name, legend, list, value, change) => el('fieldset', { class: 'di-import-item' }, [el('legend', { text: legend }),
    ...list.map(id => {
      const rid = `di-space-${n}-${name}-${id}`;
      const r = el('input', { type: 'radio', name: `di-space-${n}-${name}`, id: rid, value: id });
      r.checked = id === value;
      r.addEventListener('change', () => { if (r.checked) change(id); });
      return el('div', { class: 'di-import-choice' }, [r, el('label', { for: rid, text: TYPO_LABELS[id] })]);
    })]);
  const kindSet = group === 'space' || group === 'hyphen' ? radios('kind', 'Kind', TYPO_GROUPS[group], state.kind, v => { state.kind = v; draw(); }) : null;
  const forms = found?.form === 'spaces' ? ['spaces', 'backslash', 'tag'] : ['backslash', 'tag'];
  const formSet = group === 'line-break' ? radios('form', 'Written as', forms, state.form, v => { state.form = v; draw(); }) : null;
  const number = el('input', { id: numId, type: 'number', min: '0.25', step: 'any', inputmode: 'decimal', 'aria-describedby': hintId });
  number.value = startAmount.number;
  const unit = el('select', { id: unitId }, [el('option', { value: vertical ? 'lines' : 'count', text: vertical ? 'lines' : 'spaces' }), el('option', { value: 'em', text: 'em (the size of the text)' })]);
  unit.value = startAmount.unit === 'em' ? 'em' : vertical ? 'lines' : 'count';
  const hint = el('p', { class: 'hint', id: hintId, text: vertical
    ? `Lines in halves, up to ${MAX_LINES}; or em in quarters, up to ${MAX_VEM}.`
    : `Up to ${MAX_SPACES} spaces; or em in quarters, up to ${MAX_EM}.` });
  const amountBox = el('div', { class: 'di-break-columns' }, [el('label', { for: numId, text: vertical ? 'Height' : 'Width' }),
    el('div', { class: 'di-space-amount' }, [number, el('label', { for: unitId, class: 'di-sr', text: 'Unit' }), unit]), hint]);
  const note = found?.problem ? el('p', { class: 'hint', text: `Written now: ${found.raw.trim()}, an amount this editor doesn’t know. Saving replaces it.` }) : null;
  const kept = found?.options ? el('p', { class: 'hint di-space-kept', text: '' }) : null;
  const out = el('output', { class: 'di-code' });
  const problem = el('p', { class: 'di-error', role: 'alert' });
  const cancel = el('button', { type: 'button', class: 'di-quiet', text: 'Cancel' });
  const save = el('button', { type: 'submit', class: 'di-primary', text: found ? 'Save' : 'Insert' });
  const heading = { space: 'Space', hyphen: 'Hyphen', 'line-break': 'Line break', vspace: 'Blank space' }[group] || 'Space';
  const form = el('form', { method: 'dialog' }, [el('h2', { id: titleId, text: heading }), kindSet, formSet, amountBox, note, kept,
    el('h3', { text: 'What it writes' }), out, problem, el('div', { class: 'di-actions' }, [el('span', { class: 'di-spacer' }), cancel, save])]);
  const dialog = el('dialog', { class: 'di-dialog di-ask di-space-dialog', 'aria-labelledby': titleId }, [form]);
  editor.root.append(dialog);

  // What Save would write now: a replacement for `found`, or the text of a new tag.
  function result() {
    let amount = null;
    if (amounted(state.kind)) {
      const r = amountFrom(state.kind, number.value, unit.value);
      if (r.problem) return { problem: r.problem };
      amount = r.amount;
      // The amount it already had, written as it was (a bare {space} stays bare at one).
      const had = found && found.kind === state.kind && !found.problem && (found.em ? r.value.em === found.em : !r.value.em && (r.value.count ?? r.value.lines) === (found.count ?? found.lines));
      if (had) return { rep: { start: found.start, end: found.end, text: found.raw } };
    }
    if (!found) return { text: typoReplacement('{break space}', { start: 0, end: 13, kind: 'vspace', raw: '{break space}' }, { kind: 'vspace', amount }).text };
    return { rep: typoReplacement(editor.getText(), found, { kind: state.kind, amount, form: state.form }) };
  }
  function draw() {
    amountBox.hidden = !amounted(state.kind);
    const r = result();
    problem.textContent = r.problem || '';
    const shown = r.text ?? r.rep?.text ?? '';
    out.textContent = shown.replace(/\u00a0/g, '⍽').replace(/\u2009/g, '[thin]').replace(/\u00ad/g, '[soft hyphen]').replace(/\u2011/g, '‑').replace(/\n/g, '⏎').trim();
    if (kept) kept.textContent = amounted(state.kind) && found.kind === state.kind ? `Also kept as written: ${found.options}` : `Its options (${found.options}) go with it.`;
    const same = found && r.rep && r.rep.text === editor.getText().slice(found.start, found.end);
    if (same || r.problem) { save.setAttribute('aria-disabled', 'true'); save.title = r.problem ? r.problem : 'Nothing changed yet'; }
    else { save.removeAttribute('aria-disabled'); save.removeAttribute('title'); }
  }
  number.addEventListener('input', draw);
  unit.addEventListener('change', draw);
  const close = () => { dialog.close(); dialog.remove(); if (opener?.isConnected) opener.focus(); else editor.focus(); };
  cancel.addEventListener('click', close);
  dialog.addEventListener('cancel', e => { e.preventDefault(); close(); });
  form.addEventListener('submit', e => {
    e.preventDefault();
    const r = result();
    if (r.problem) { problem.textContent = r.problem; number.focus(); return; }
    if (save.getAttribute('aria-disabled') === 'true') { problem.textContent = 'Nothing changed yet.'; return; }
    if (found && editor.getText().slice(found.start, found.end) !== (found.raw ?? editor.getText().slice(found.start, found.end))) {
      problem.textContent = 'The article changed while this was open. Cancel and try again.'; return;
    }
    dialog.close(); dialog.remove();
    if (found) {
      editor.replace(r.rep.start, r.rep.end, r.rep.text, [r.rep.text.length, r.rep.text.length]);
      editor.announce(`Saved: ${(TYPO_LABELS[state.kind] || heading).replace(/ \(.*\)$/, '')}.`);
    } else editor.insert(r.text, 'Blank space');
    editor.focus();
  });
  draw();
  dialog.showModal();
  const first = amounted(state.kind) ? number : form.querySelector('input:checked') || form.querySelector('input');
  first.focus();
  if (first === number) number.select?.();
}
