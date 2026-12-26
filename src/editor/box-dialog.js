// draft.inator: the Box dialog (Insert → Box…, or a box's chip, or Edit with the cursor in a box). Built like the
// Figure dialog (Randal's review, 26 Dec 2026): two panels, the form on the left and, on the right, the Preview (the
// box as the page draws it, with text around it, so a float shows its wrap) above What it writes (the exact line).
// When the dialog is narrow they stack (a container query, so it follows the dialog's own width): the preview on top,
// then the form, then What it writes. Only the body scrolls; the heading and the buttons stay in view.
//
// The top of the form is always in view: Preset, Title, and Label. The rest are the editor's shared disclosures
// (disclosure.js), closed by default, each with a one-line summary: Border & fill (border, border style, border
// colour, fill: "thin solid sky, fill sky") and Layout (width, float, align, padding: "Floats right, 40% wide, normal
// padding"). Labels name their fields and don't narrate: a hint is a hover title or a placeholder, and what a preset
// gives is the muted "Default: the preset's …" in the field itself.
//
// A new box wraps the selected lines; an existing one is written back with only the options that changed
// (writeBoxOpen), so everything else on its line stays as written. A <dialog> with an <h2> title, so the editor's
// movable-dialog hook picks it up. Plain browser JavaScript, elements made with the editor's el(), no inline handlers.

import { readBoxLine, resolveBox, writeBoxOpen, boxInsert, containerAround, boxUnwrap, boxClasses, boxStyleVars, checkBoxOption, boxLabel,
  BORDERS, STYLES, COLOURS, FILLS, BOX_LABEL } from './box.js';
import { makeDisclosure } from './disclosure.js';

const CUSTOM = '\u0000custom';
let ids = 0;

/** The Box dialog's fields always in view at the top of the form, in order. */
export const BOX_TOP_FIELDS = Object.freeze(['preset', 'title', 'label']);
/** The fields in each of its disclosures, in order: Border & fill, and Layout. */
export const BOX_GROUPS = Object.freeze({ border: Object.freeze(['border', 'style', 'colour', 'fill']), layout: Object.freeze(['width', 'float', 'align', 'padding']) });
/** The padding sizes the dialog offers, by the words a box's `padding:` takes (box.js), with the names it shows. */
export const PADDINGS = Object.freeze([
  { id: 'none', label: 'None' }, { id: 'small', label: 'Tight' }, { id: 'medium', label: 'Normal' }, { id: 'large', label: 'Roomy' }
]);

const said = (box, k) => (box.css?.[k] || box[k] || '');
/**
 * The Border & fill disclosure's summary, from a resolved box (resolveBox): what is drawn, the preset included.
 * "thin solid sky, fill sky", "medium double parchment, fill parchment", "thin solid, no fill", "no border, fill mint".
 * @param {object} box
 */
export function boxBorderSummary(box) {
  const line = box.style === 'none' ? 'no border' : [said(box, 'border') || 'thin', box.style || 'solid', said(box, 'colour')].filter(Boolean).join(' ');
  return `${line}, ${box.fill && box.fill !== 'none' ? `fill ${said(box, 'fill')}` : 'no fill'}`;
}

/**
 * The Layout disclosure's summary, from a resolved box: "Floats right, 40% wide, normal padding", "Full width, roomy
 * padding", "Centred, fits the text, padding 2em". A floating box with no width is 40% wide (the stylesheet's).
 * @param {object} box
 */
export function boxLayoutSummary(box) {
  const floating = box.float === 'left' || box.float === 'right';
  const place = floating ? `floats ${box.float}` : box.align === 'centre' ? 'centred' : box.align ? `at the ${box.align}` : '';
  const width = box.width === 'fit' ? 'fits the text' : box.width === 'full' ? 'full width' : box.width ? `${said(box, 'width')} wide` : floating ? '40% wide' : 'full width';
  const named = PADDINGS.find(p => p.id === box.padding);
  const padding = !box.padding ? 'normal padding' : named ? (named.id === 'none' ? 'no padding' : `${named.label.toLowerCase()} padding`) : `padding ${said(box, 'padding')}`;
  const s = [place, width, padding].filter(Boolean).join(', ');
  return s[0].toUpperCase() + s.slice(1);
}

/**
 * Open the Box dialog.
 * @param {object} editor  The editor's bridge: { el, root, getText, getSelection, replace(start, end, text, select),
 *   announce, focus, store? (where disclosures are remembered; default sessionStorage) }.
 * @param {object|null} found  The box (findBoxes' entry) to change, or null to insert one.
 * @param {{ presets: Record<string, object> }} o
 */
export function openBox(editor, found, { presets }) {
  const { el } = editor, n = ++ids, opener = document.activeElement;
  const was = found ? found.open.line : null;
  // What's written now, option by option ('' when not given): the starting point, and what "changed" is measured from.
  const start = { head: was ? was.head : '' };
  for (const k of ['title', 'label', 'border', 'style', 'colour', 'fill', 'width', 'align', 'float', 'padding']) {
    const own = was?.options.find(x => x.known && x.name === k && !x.duplicate);
    start[k] = own ? (own.ok ? own.value : own.value ?? '') : '';
  }
  const state = { ...start };
  const id = s => `di-boxdlg-${n}-${s}`;   // not di-box-N: the preview's boxes have those ids
  const errorsShown = {};
  // A field: its label, its control (and a custom value's input), and its problem, said only when there is one.
  const field = (key, label, control, extra) => {
    const err = el('p', { class: 'di-error di-boxdlg-error', id: id(key + '-error'), hidden: true });
    (extra || control).setAttribute('aria-describedby', err.id);
    if (extra) control.setAttribute('aria-describedby', err.id);
    errorsShown[key] = err;
    return el('div', { class: 'di-boxdlg-field', 'data-field': key }, [el('label', { for: control.id, text: label }), control, extra, err]);
  };
  const select = (key, choices, title) => el('select', { id: id(key), title }, choices.map(([v, t]) => el('option', { value: v, text: t })));
  const preset = () => (state.head && presets[state.head] ? presets[state.head] : null);

  // Preset: the built-in and the site's, and a name that isn't one here, kept.
  const presetChoices = [['', 'None'], ...Object.entries(presets).map(([k, p]) => [k, p.label || k])];
  if (start.head && !presets[start.head]) presetChoices.push([start.head, `Keep as written: ${start.head}`]);
  const presetSel = select('preset', presetChoices, 'A named look; the options below change it for this box only');
  const titleIn = el('input', { type: 'text', id: id('title'), autocomplete: 'off', title: 'A heading on the box’s top line; screen readers announce the box by it' });
  const labelIn = el('input', { type: 'text', id: id('label'), autocomplete: 'off', spellcheck: 'false', placeholder: 'box:name',
    title: 'To refer to it as {ref box:name}, which reads as its title' });
  // A choice of words, with Custom… for anything else (a number of pixels, a CSS colour, a length).
  const withCustom = (key, words, customLabel, placeholder, title) => {
    const s = select(key, [['', 'Default'], ...words, [CUSTOM, customLabel]], title);
    const input = el('input', { type: 'text', id: id(key + '-custom'), class: 'di-boxdlg-custom', autocomplete: 'off', spellcheck: 'false', placeholder, 'aria-label': `${key}, custom value` });
    const v = start[key];
    if (v === '' || words.some(([w]) => w === v)) s.value = v; else { s.value = CUSTOM; input.value = v; }
    input.hidden = s.value !== CUSTOM;
    const sync = () => { input.hidden = s.value !== CUSTOM; state[key] = s.value === CUSTOM ? input.value.trim() : s.value; draw(); };
    s.addEventListener('change', () => { sync(); if (!input.hidden) input.focus(); });
    input.addEventListener('input', sync);
    return { s, input };
  };
  const cap = w => w[0].toUpperCase() + w.slice(1);
  const border = withCustom('border', BORDERS.map(b => [b, cap(b)]), 'Pixels…', 'such as 2');
  const style = select('style', [['', 'Default'], ...STYLES.map(s => [s, cap(s)])]);
  const colour = withCustom('colour', COLOURS.map(c => [c.id, c.label]), 'A CSS colour…', 'such as #7a2e1f');
  const fill = withCustom('fill', [['none', 'None'], ...FILLS.map(c => [c.id, c.label])], 'A CSS colour…', 'such as #f6edd6');
  const width = withCustom('width', [['fit', 'Fit the text'], ['full', 'The full column'], ['25%', 'A quarter'], ['33%', 'A third'], ['40%', '40%'], ['50%', 'Half'], ['66%', 'Two thirds']],
    'Other…', 'such as 60% or 30em');
  const padding = withCustom('padding', PADDINGS.map(p => [p.id, p.label]), 'Other…', 'such as 1.5em', 'Space between the border and the text');
  const floatSel = select('float', [['', 'Default'], ['none', 'No: text above and below'], ['left', 'Left: text wraps on its right'], ['right', 'Right: text wraps on its left']],
    'Text wraps around a floating box; on a narrow screen it is full width');
  const alignSel = select('align', [['', 'Default'], ['left', 'Left'], ['centre', 'Centre'], ['right', 'Right']], 'For a box that doesn’t float');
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
  // Each select's "Default" choice, and the title's placeholder, say what the preset gives.
  const selects = { border: border.s, style, colour: colour.s, fill: fill.s, width: width.s, float: floatSel, align: alignSel, padding: padding.s };
  const words = { padding: v => PADDINGS.find(p => p.id === v)?.label.toLowerCase(), colour: v => COLOURS.find(c => c.id === v)?.label.toLowerCase(),
    fill: v => FILLS.find(c => c.id === v)?.label.toLowerCase() };

  const top = el('div', { class: 'di-boxdlg-top' }, [field('preset', 'Preset', presetSel), field('title', 'Title', titleIn), field('label', 'Label', labelIn)]);
  const store = editor.store;
  const groups = {
    border: makeDisclosure(el, { key: 'box-dialog:border', label: 'Border & fill', store, kids: [el('div', { class: 'di-boxdlg-pairs' }, [
      field('border', 'Border', border.s, border.input), field('style', 'Border style', style),
      field('colour', 'Border colour', colour.s, colour.input), field('fill', 'Fill', fill.s, fill.input)])] }),
    layout: makeDisclosure(el, { key: 'box-dialog:layout', label: 'Layout', store, kids: [el('div', { class: 'di-boxdlg-pairs' }, [
      field('width', 'Width', width.s, width.input), field('float', 'Float', floatSel),
      field('align', 'Align', alignSel), field('padding', 'Padding', padding.s, padding.input)])] })
  };
  const extras = was ? was.options.filter(x => !x.known) : [];
  const kept = extras.length ? el('p', { class: 'hint di-boxdlg-kept', text: `Also kept as written: ${extras.map(x => x.raw).join(' | ')}` }) : null;

  // A new box with the cursor (or the selection) in a block quote or a list goes around the whole quote or list: a
  // box can't go inside one. The dialog says so before Insert.
  const around = found ? null : (() => { const [a, b] = editor.getSelection(); return containerAround(editor.getText(), a, b); })();
  const aroundNote = around && el('p', { class: 'hint di-boxdlg-around', role: 'note', id: id('around'),
    text: `The cursor is in a ${around.kind === 'quote' ? 'block quote' : 'list'}. A box can’t go inside one, so this box goes around the whole ${around.kind === 'quote' ? 'quote' : 'list'}.` });
  const sample = (found ? editor.getText().slice(found.inner.start, found.inner.end) : around ? editor.getText().slice(around.start, around.end) : (() => { const [a, b] = editor.getSelection(); return editor.getText().slice(a, b); })())
    .replace(/\{[^{}\n]*\}/g, '').replace(/[#*_`>[\]]/g, '').replace(/\s+/g, ' ').trim().slice(0, 220) || 'Text in the box.';
  // The live preview: the box as the page draws it, with lines of text around it, so a float shows its wrap.
  const pTitle = el('p', { class: 'di-box-title' });
  const pBox = el('aside', { class: 'di-box', 'aria-hidden': 'true' }, [pTitle, el('p', { text: sample })]);
  const filler = 'Text of the article around the box, to show how it sits and how lines wrap beside it when it floats. ';
  const stage = el('div', { class: 'di-article di-box-stage', role: 'group', 'aria-labelledby': id('look') },
    [el('p', { class: 'di-boxdlg-filler', 'aria-hidden': 'true', text: filler }), pBox, el('p', { class: 'di-boxdlg-filler', 'aria-hidden': 'true', text: filler.repeat(3) })]);
  const spoken = el('p', { class: 'di-sr', 'aria-live': 'polite' });
  const look = el('div', { class: 'di-boxdlg-look' }, [el('h3', { id: id('look'), text: 'Preview' }), stage, spoken]);
  const out = el('output', { class: 'di-code di-boxdlg-tag', 'aria-label': 'The box line this writes' });
  const writes = makeDisclosure(el, { key: 'box-dialog:writes', label: 'What it writes', store, open: true, kids: [out] });
  writes.classList.add('di-boxdlg-writes');

  const problem = el('p', { class: 'di-error di-boxdlg-problem', role: 'alert' });
  const cancel = el('button', { type: 'button', class: 'di-quiet', text: 'Cancel' });
  const remove = found && el('button', { type: 'button', class: 'di-quiet di-danger', text: 'Remove the box', title: 'Takes out the box’s two lines; its text stays' });
  const save = el('button', { type: 'submit', class: 'di-primary', text: found ? 'Save' : 'Insert' });
  const titleId = id('heading');
  const fields = el('div', { class: 'di-boxdlg-fields' }, [top, groups.border, groups.layout, kept]);
  const side = el('div', { class: 'di-boxdlg-side' }, [look, writes]);
  const body = el('div', { class: 'di-boxdlg-body' }, [aroundNote, el('div', { class: 'di-boxdlg-grid' }, [fields, side])]);
  const form = el('form', { method: 'dialog', novalidate: true, class: 'di-boxdlg-form' }, [el('h2', { id: titleId, text: found ? 'Box' : 'Insert a box' }), body,
    el('div', { class: 'di-actions' }, [remove, problem, cancel, save].filter(Boolean))]);
  const dialog = el('dialog', { class: 'di-dialog di-ask di-box-dialog', 'aria-labelledby': titleId, 'aria-describedby': aroundNote ? id('around') : null }, [form]);
  editor.root.append(dialog);

  // The changes from what's written: only these are rewritten.
  const changes = () => Object.fromEntries(Object.keys(state).filter(k => (state[k] || '') !== (start[k] || '')).map(k => [k, state[k] || null]));
  const checked = ['border', 'colour', 'fill', 'width', 'padding', 'label'];
  const errors = () => {
    const bad = {};
    for (const k of checked) {
      if (!state[k] || state[k] === start[k]) continue;
      const c = checkBoxOption(k, state[k]);
      if (!c.ok) bad[k] = c.message;
    }
    return bad;
  };
  const inputOf = { border: border.input, colour: colour.input, fill: fill.input, width: width.input, padding: padding.input, label: labelIn };
  function draw() {
    const bad = errors();
    for (const k of checked) {
      if (bad[k]) inputOf[k].setAttribute('aria-invalid', 'true'); else inputOf[k].removeAttribute('aria-invalid');
      errorsShown[k].textContent = bad[k] || ''; errorsShown[k].hidden = !bad[k];
    }
    const p = preset();
    titleIn.placeholder = p?.title ? `Default: the preset’s “${p.title}”` : '';
    for (const [k, s] of Object.entries(selects)) {
      const given = p && p[k] ? (words[k]?.(p[k]) || p[k]) : '';
      s.options[0].textContent = given ? `Default: the preset’s ${given}` : 'Default';
      s.classList.toggle('di-boxdlg-default', s.value === '');
    }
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
    groups.border.setSummary(boxBorderSummary(box));
    groups.layout.setSummary(boxLayoutSummary(box));
    writes.setSummary(line);
    clearTimeout(draw.t); draw.t = setTimeout(() => { spoken.textContent = `Preview: ${boxLabel(box, ', ')}.`; }, 600);
    if (problem.textContent && !Object.keys(bad).length) problem.textContent = '';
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
    if (Object.keys(bad).length) {
      // Said beside the buttons, always in view; a disclosure holding a field with a problem opens.
      problem.textContent = Object.values(bad).join(' ');
      for (const [g, keys] of Object.entries(BOX_GROUPS)) if (keys.some(k => bad[k])) groups[g].open = true;
      inputOf[Object.keys(bad)[0]].focus();
      return;
    }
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
  return dialog;
}
