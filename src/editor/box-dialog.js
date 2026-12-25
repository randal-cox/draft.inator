// draft.inator: the Box dialog (Insert → Box…, or a box's chip, or Edit with the cursor in a box). Title, preset,
// border, style, colour, fill, width, float, align, and label, with a live preview drawn by the same classes the page
// uses. A new box wraps the selected lines; an existing one is written back with only the options that changed
// (writeBoxOpen), so everything else on its line stays as written. Built like the other dialogs (a <dialog> in the
// editor with an <h2> title), so the editor's movable-dialog hook picks it up. Plain browser JavaScript, elements made
// with the editor's el(), no inline handlers.

import { readBoxLine, resolveBox, writeBoxOpen, boxInsert, containerAround, boxUnwrap, boxClasses, boxStyleVars, checkBoxOption, boxLabel,
  BORDERS, STYLES, COLOURS, FILLS, BOX_LABEL } from './box.js';

const CUSTOM = '\u0000custom';
let ids = 0;

/**
 * Open the Box dialog.
 * @param {object} editor  The editor's bridge: { el, root, getText, getSelection, replace(start, end, text, select),
 *   announce, focus }.
 * @param {object|null} found  The box (findBoxes' entry) to change, or null to insert one.
 * @param {{ presets: Record<string, object> }} o
 */
export function openBox(editor, found, { presets }) {
  const { el } = editor, n = ++ids, opener = document.activeElement;
  const was = found ? found.open.line : null;
  // What's written now, option by option ('' when not given): the starting point, and what "changed" is measured from.
  const start = { head: was ? was.head : '' };
  for (const k of ['title', 'label', 'border', 'style', 'colour', 'fill', 'width', 'align', 'float']) {
    const own = was?.options.find(x => x.known && x.name === k && !x.duplicate);
    start[k] = own ? (own.ok ? own.value : own.value ?? '') : '';
  }
  const state = { ...start };
  const id = s => `di-box-${n}-${s}`;
  const field = (key, label, control, hint) => {
    const h = el('p', { class: 'hint', id: id(key + '-hint'), text: hint || '' });
    control.setAttribute('aria-describedby', h.id);
    return el('div', { class: 'di-box-field' }, [el('label', { for: control.id, text: label }), control, h]);
  };
  const select = (key, choices) => {
    const s = el('select', { id: id(key) }, choices.map(([v, t]) => el('option', { value: v, text: t })));
    return s;
  };
  const presetName = () => state.head && presets[state.head] ? presets[state.head] : null;
  const from = key => { const p = presetName(); return p && p[key] ? `the preset's: ${p[key]}` : 'none'; };

  // Preset: the built-in and the site's, and a name that isn't one here, kept.
  const presetChoices = [['', 'None'], ...Object.entries(presets).map(([k, p]) => [k, p.label || k])];
  if (start.head && !presets[start.head]) presetChoices.push([start.head, `Keep as written: ${start.head}`]);
  const presetSel = select('preset', presetChoices);
  const titleIn = el('input', { type: 'text', id: id('title'), autocomplete: 'off' });
  const labelIn = el('input', { type: 'text', id: id('label'), autocomplete: 'off', spellcheck: 'false', placeholder: 'box:name' });
  // A choice of words, with Custom… for anything else (a number of pixels, a CSS colour, a length).
  const withCustom = (key, words, customLabel, placeholder) => {
    const s = select(key, [['', 'Default'], ...words, [CUSTOM, customLabel]]);
    const input = el('input', { type: 'text', id: id(key + '-custom'), autocomplete: 'off', spellcheck: 'false', placeholder, 'aria-label': `${key}, custom value` });
    const v = start[key];
    if (v === '' || words.some(([w]) => w === v)) s.value = v; else { s.value = CUSTOM; input.value = v; }
    input.hidden = s.value !== CUSTOM;
    const sync = () => { input.hidden = s.value !== CUSTOM; state[key] = s.value === CUSTOM ? input.value.trim() : s.value; draw(); };
    s.addEventListener('change', () => { sync(); if (!input.hidden) input.focus(); });
    input.addEventListener('input', sync);
    return { s, input };
  };
  const border = withCustom('border', BORDERS.map(b => [b, b[0].toUpperCase() + b.slice(1)]), 'Pixels…', 'such as 2');
  const style = select('style', [['', 'Default'], ...STYLES.map(s => [s, s[0].toUpperCase() + s.slice(1)])]);
  const colour = withCustom('colour', COLOURS.map(c => [c.id, c.label]), 'A CSS colour…', 'such as #7a2e1f');
  const fill = withCustom('fill', [['none', 'None'], ...FILLS.map(c => [c.id, c.label])], 'A CSS colour…', 'such as #f6edd6');
  const width = withCustom('width', [['fit', 'Fit the text'], ['full', 'The full column'], ['25%', 'A quarter'], ['33%', 'A third'], ['40%', '40%'], ['50%', 'Half'], ['66%', 'Two thirds']],
    'Other…', 'such as 60% or 30em');
  const floatSel = select('float', [['', 'Default'], ['none', 'No: text above and below'], ['left', 'Left: text wraps on its right'], ['right', 'Right: text wraps on its left']]);
  const alignSel = select('align', [['', 'Default'], ['left', 'Left'], ['centre', 'Centre'], ['right', 'Right']]);
  presetSel.value = start.head; titleIn.value = start.title; labelIn.value = start.label;
  style.value = STYLES.includes(start.style) ? start.style : '';
  floatSel.value = ['none', 'left', 'right'].includes(start.float) ? start.float : '';
  alignSel.value = ['left', 'centre', 'right'].includes(start.align) ? start.align : start.align === 'center' ? 'centre' : '';
  presetSel.addEventListener('change', () => { state.head = presetSel.value; draw(); });
  titleIn.addEventListener('input', () => { state.title = titleIn.value; draw(); });
  labelIn.addEventListener('input', () => { state.label = labelIn.value.trim(); draw(); });
  style.addEventListener('change', () => { state.style = style.value; draw(); });
  floatSel.addEventListener('change', () => { state.float = floatSel.value; draw(); });
  alignSel.addEventListener('change', () => { state.align = alignSel.value; draw(); });

  const hints = {};
  const grid = el('div', { class: 'di-box-grid' }, [
    field('preset', 'Preset', presetSel, 'A named look; the options below change it for this box only.'),
    field('title', 'Title', titleIn, ''),
    field('border', 'Border', border.s, ''), field('style', 'Border style', style, ''),
    field('colour', 'Border colour', colour.s, ''), field('fill', 'Fill', fill.s, ''),
    field('width', 'Width', width.s, ''), field('float', 'Float', floatSel, 'Text wraps around a floating box; on a narrow screen it is full width.'),
    field('align', 'Align', alignSel, 'For a box that doesn’t float.'), field('label', 'Label', labelIn, 'Only to refer to it: {ref box:name} reads as its title.')
  ]);
  // The custom inputs go right after their selects.
  for (const x of [border, colour, fill, width]) x.s.after(x.input);
  for (const k of ['title', 'border', 'style', 'colour', 'fill', 'width', 'label']) hints[k] = grid.querySelector(`#${CSS.escape(id(k + '-hint'))}`);
  const extras = was ? was.options.filter(x => !x.known) : [];
  const kept = extras.length ? el('p', { class: 'hint', text: `Also kept as written: ${extras.map(x => x.raw).join(' | ')}` }) : null;

  // The live preview: the box as the page draws it, with lines of text around it, so a float shows its wrap.
  // A new box with the cursor (or the selection) in a block quote or a list goes around the whole quote or list: a
  // box can't go inside one. The dialog says so before Insert.
  const around = found ? null : (() => { const [a, b] = editor.getSelection(); return containerAround(editor.getText(), a, b); })();
  const aroundNote = around && el('p', { class: 'hint di-box-around', role: 'note', id: id('around'),
    text: `The cursor is in a ${around.kind === 'quote' ? 'block quote' : 'list'}. A box can’t go inside one, so this box goes around the whole ${around.kind === 'quote' ? 'quote' : 'list'}.` });
  const sample = (found ? editor.getText().slice(found.inner.start, found.inner.end) : around ? editor.getText().slice(around.start, around.end) : (() => { const [a, b] = editor.getSelection(); return editor.getText().slice(a, b); })())
    .replace(/\{[^{}\n]*\}/g, '').replace(/[#*_`>[\]]/g, '').replace(/\s+/g, ' ').trim().slice(0, 220) || 'Text in the box.';
  const pTitle = el('p', { class: 'di-box-title' });
  const pBox = el('aside', { class: 'di-box', 'aria-hidden': 'true' }, [pTitle, el('p', { text: sample })]);
  const filler = 'Text of the article around the box, to show how it sits and how lines wrap beside it when it floats. ';
  const stage = el('div', { class: 'di-article di-box-stage', role: 'group', 'aria-label': 'Preview' },
    [el('p', { class: 'di-box-filler', 'aria-hidden': 'true', text: filler }), pBox, el('p', { class: 'di-box-filler', 'aria-hidden': 'true', text: filler.repeat(3) })]);
  const said = el('p', { class: 'di-sr', 'aria-live': 'polite' });

  const out = el('output', { class: 'di-code' });
  const problem = el('p', { class: 'di-error', role: 'alert' });
  const cancel = el('button', { type: 'button', class: 'di-quiet', text: 'Cancel' });
  const remove = found && el('button', { type: 'button', class: 'di-quiet di-danger', text: 'Remove the box', title: 'Takes out the box’s two lines; its text stays' });
  const save = el('button', { type: 'submit', class: 'di-primary', text: found ? 'Save' : 'Insert' });
  const titleId = id('heading');
  const form = el('form', { method: 'dialog', novalidate: true }, [el('h2', { id: titleId, text: found ? 'Box' : 'Insert a box' }), aroundNote, grid, kept,
    el('h3', { text: 'Preview' }), stage, said, el('h3', { text: 'What it writes' }), out, problem,
    el('div', { class: 'di-actions' }, [remove, el('span', { class: 'di-spacer' }), cancel, save].filter(Boolean))]);
  const dialog = el('dialog', { class: 'di-dialog di-ask di-box-dialog', 'aria-labelledby': titleId, 'aria-describedby': aroundNote ? id('around') : null }, [form]);
  editor.root.append(dialog);

  // The changes from what's written: only these are rewritten.
  const changes = () => Object.fromEntries(Object.keys(state).filter(k => (state[k] || '') !== (start[k] || '')).map(k => [k, state[k] || null]));
  const errors = () => {
    const bad = {};
    for (const k of ['border', 'colour', 'fill', 'width', 'label']) {
      if (!state[k] || state[k] === start[k]) continue;
      const c = checkBoxOption(k, state[k]);
      if (!c.ok) bad[k] = c.message;
    }
    return bad;
  };
  function draw() {
    const bad = errors();
    for (const [k, input] of [['border', border.input], ['colour', colour.input], ['fill', fill.input], ['width', width.input], ['label', labelIn]]) {
      if (bad[k]) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid');
    }
    const p = presetName();
    hints.title.textContent = p?.title && !state.title ? `Empty: the preset’s, “${p.title}”.` : 'A heading on the box’s top line, and its name for screen readers.';
    for (const k of ['border', 'colour', 'fill', 'width']) hints[k].textContent = bad[k] || (state[k] ? '' : `Default: ${from(k)}.`);
    hints.style.textContent = state.style ? '' : `Default: ${from('style')}.`;
    hints.label.textContent = bad.label || 'Only to refer to it: {ref box:name} reads as its title.';
    alignSel.disabled = (state.float || p?.float || 'none') !== 'none';
    const line = found ? writeBoxOpen(was, changes()) : writeBoxOpen(null, cleaned());
    out.textContent = line;
    // The preview: the box as resolved from what would be written (invalid values left out, as the page does).
    const r = readBoxLine(line) || readBoxLine('{box}');
    const box = resolveBox(r, presets);
    pBox.className = boxClasses(box).join(' ');
    for (const k of ['border', 'colour', 'fill', 'radius', 'padding', 'width']) pBox.style.removeProperty('--di-box-' + k);
    for (const [k, v] of Object.entries(boxStyleVars(box))) pBox.style.setProperty(k, v);
    pTitle.textContent = box.title; pTitle.hidden = !box.title;
    clearTimeout(draw.t); draw.t = setTimeout(() => { said.textContent = `Preview: ${boxLabel(box, ', ')}.`; }, 600);
    problem.textContent = '';
    const same = found && line === was.raw;
    if (same) { save.setAttribute('aria-disabled', 'true'); save.title = 'Nothing changed yet'; }
    else { save.removeAttribute('aria-disabled'); save.removeAttribute('title'); }
  }
  const cleaned = () => Object.fromEntries(Object.entries(state).filter(([, v]) => v));
  const close = () => { clearTimeout(draw.t); dialog.close(); dialog.remove(); if (opener?.isConnected) opener.focus(); else editor.focus(); };
  // The article mustn't have changed under the dialog.
  const still = () => !found || (editor.getText().slice(found.start, found.end) === found.raw);
  cancel.addEventListener('click', close);
  dialog.addEventListener('cancel', e => { e.preventDefault(); close(); });
  if (remove) remove.addEventListener('click', () => {
    if (!still()) { problem.textContent = 'The article changed while this was open. Cancel and try again.'; return; }
    const value = editor.getText();
    dialog.close(); dialog.remove();
    for (const r of boxUnwrap(value, found)) editor.replace(r.start, r.end, '', [0, 0]);
    editor.announce('Box removed; its text stays.');
  });
  form.addEventListener('submit', e => {
    e.preventDefault();
    const bad = errors();
    if (Object.keys(bad).length) { problem.textContent = Object.values(bad).join(' '); return; }
    if (save.getAttribute('aria-disabled') === 'true') { problem.textContent = 'Nothing changed yet.'; return; }
    if (!still()) { problem.textContent = 'The article changed while this was open. Cancel and try again.'; return; }
    if (state.label && !BOX_LABEL.test(state.label)) { problem.textContent = checkBoxOption('label', state.label).message; return; }
    const line = out.textContent;
    dialog.close(); dialog.remove();
    if (found) {
      editor.replace(found.open.start, found.open.end, line, [line.length, line.length]);
      editor.announce(`Saved: ${boxLabel(resolveBox(readBoxLine(line), presets), ', ')}.`);
    } else {
      const [a, b] = editor.getSelection();
      const ins = boxInsert(editor.getText(), a, b, line);
      editor.replace(ins.start, ins.end, ins.text, ins.caret);
      editor.announce(ins.around ? `Box inserted around the whole ${ins.around === 'quote' ? 'block quote' : 'list'} (a box can’t go inside one).`
        : `Box inserted${a !== b ? ' around the selected text' : ''}. Type its text on the line inside it.`);
    }
  });
  draw();
  dialog.showModal();
  (found ? presetSel : titleIn).focus();
}
