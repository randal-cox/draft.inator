/* draft.inator: the Figure dialog for a live figure ({figure js:<name> | …}). The same Figure fields as an image (alt
   text, caption, credit, licence, source, alignment, width, wrap, and a fig: label), from the Figure block itself, plus
   a form drawn from the renderer's parameters (typed inputs with their ranges and help, choices as selects), and the
   figure drawn beside them as the settings change. When inserting, a list of the page's renderers to choose from.

   It writes the one {figure …} line and changes only what was changed: a setting not touched keeps its spelling
   (.60 stays .60), and settings the renderer doesn't know are reported and kept as written, never dropped.
   Only the host's registered renderers run (js-figures.js); nothing in the text is ever run. Loaded when opened.
   No inline event handlers. */
import { parseFigure, setOption, patchFigure, readParams, readValue, coerceParam, formatParam, renderFigure, DEFAULT_TIMEOUT } from './js-figures.js';

// The Figure block's options as one list of pieces after the source ("a:1 | b:2"), with one set.
function setExtra(extra, key, raw) {
  const fig = setOption(parseFigure('x' + (extra ? ' | ' + extra : '')), key, raw);
  return fig.pieces.slice(1).map(p => p.trim()).filter(Boolean).join(' | ');
}
const LABEL = /^fig:[a-z0-9][a-z0-9_-]*$/;

/**
 * Open the dialog: to insert a live figure at the caret, or to edit the one `range` covers.
 * @param {object} editor  The editor's bridge: { el, root, getText, getSelection, replace(a, b, text, sel), announce,
 *   focus, figure (the Figure block), forms (window.DraftForms), renderers() → Map, theme() → object, timeout?,
 *   labelsTaken(exceptStart) → Set }.
 * @param {{ start: number, end: number, match: string[] } | null} range  The figure to edit, or null to insert.
 */
export function openJsFigure(editor, range = null) {
  const { el, figure, forms } = editor;
  const renderers = editor.renderers();
  const opener = document.activeElement;
  const raw = range ? range.match[0] : null;
  const taken = editor.labelsTaken(range ? range.start : -1);
  const first = [...renderers.keys()][0];
  let data = range ? figure.fromBlock(range.match) : fresh(first);
  let name = parseFigure(range ? raw : figure.toBlock(data)).name;
  const written = range ? readParams(parseFigure(raw), renderers.get(name) || {}).written : {};
  const fieldErrors = {};

  function fresh(n) {   // a new figure: every parameter written with its default, and a label of its own
    const r = renderers.get(n), extra = Object.entries(r?.params || {}).filter(([, s]) => s.default !== undefined).map(([k, s]) => k + ':' + formatParam(s, s.default)).join(' | ');
    let label = 'fig:' + n, i = 2;
    while (taken.has(label)) label = `fig:${n}-${i++}`;
    return { src: 'js:' + n, alt: '', label, extra };
  }

  const title = el('h2', { id: 'di-jsfig-title', text: range ? `Edit live figure (js:${name})` : 'Insert a live figure' });
  const picker = el('select', { id: 'di-jsfig-renderer', 'aria-describedby': 'di-jsfig-renderer-hint' },
    [...renderers].map(([n, r]) => el('option', { value: n, text: `${r.label || n} (js:${n})`, selected: n === name })));
  const pickRow = !range && el('div', { class: 'di-jsfig-pick' }, [el('label', { for: picker.id, text: 'What it draws' }), picker,
    el('p', { class: 'hint', id: 'di-jsfig-renderer-hint', text: 'Drawn by the site\'s own code, from the settings below. Only the settings are written in the text.' })]);
  const params = el('fieldset', { class: 'di-jsfig-params' });
  const shown = el('div', { class: 'di-jsfig-shown di-article', role: 'img' });
  const status = el('p', { class: 'di-jsfig-status hint', 'aria-live': 'polite' });
  const shared = el('fieldset', { class: 'di-jsfig-shared' });
  const problem = el('p', { class: 'di-error', role: 'alert' });
  const out = el('output', { class: 'di-code' });
  const cancel = el('button', { type: 'button', class: 'di-quiet', text: 'Cancel' });
  const save = el('button', { type: 'submit', class: 'di-primary', text: range ? 'Save' : 'Insert' });
  const form = el('form', { method: 'dialog', class: 'di-jsfig-form' }, [title, pickRow,
    el('div', { class: 'di-jsfig-sides' }, [params, el('div', { class: 'di-jsfig-look' }, [el('span', { class: 'di-eq-caption', id: 'di-jsfig-look', text: 'How it looks' }), shown, status])]),
    shared, problem, el('h3', { text: 'What it writes' }), out, el('div', { class: 'di-actions' }, [cancel, save])]);
  const dialog = el('dialog', { class: 'di-dialog di-jsfig-dialog', 'aria-labelledby': 'di-jsfig-title' }, [form]);
  editor.root.append(dialog);

  // The Figure block's own fields (an image's alt text, caption, and so on), drawn by its form, minus the image.
  function drawShared() {
    const fields = figure.fields.filter(f => !['src', 'extra'].includes(f.name)).map(f => (f.name === 'alt' ? { ...f, label: 'Alt text: what the figure shows, for people who can\'t see it' } : f));
    forms.drawForm({ fields }, shared, data, () => update());
    shared.prepend(el('legend', { text: 'The figure' }));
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
    const r = renderers.get(name);
    params.append(el('legend', { text: r ? `Settings for ${r.label || name}` : `Settings (js:${name})` }));
    if (!r) {
      params.append(el('p', { class: 'hint', text: `js:${name} isn't on this page, so this figure can't be drawn or its settings checked here. They are kept exactly as written:` }),
        el('code', { class: 'di-code', text: data.extra || '(none)' }));
      return;
    }
    const now = readParams(parseFigure(figure.toBlock(data)), r);
    for (const [k, spec] of Object.entries(r.params || {})) params.append(paramField(k, spec, range ? written[k] ?? now.written[k] : now.written[k]));
    params.append(el('div', { class: 'di-jsfig-unknown' }));
  }

  // The tag as it would be written: only what changed differs from the line in the text.
  const tagNow = () => (range ? patchFigure(raw, figure.toBlock(data)) : figure.toBlock(data));
  const opened = range ? tagNow() : null;
  let timer = null, controller = null;
  function update() {
    const tag = tagNow(), r = renderers.get(name);
    out.textContent = tag;
    shown.setAttribute('aria-label', readValue(data.alt || '') || 'The figure, as it will look');
    if (range && tag === opened) { save.setAttribute('aria-disabled', 'true'); save.title = 'Nothing changed yet'; }
    else { save.removeAttribute('aria-disabled'); save.removeAttribute('title'); }
    const box = params.querySelector('.di-jsfig-unknown');
    const p = r ? readParams(parseFigure(tag), r) : null;
    if (box) {
      box.textContent = '';
      const odd = p.errors.filter(e => e.code === 'unknown' || e.code === 'not-an-option' || e.code === 'repeated');
      if (odd.length) box.append(el('p', { class: 'di-error', text: `Kept as written, but js:${name} can't draw with ${odd.length === 1 ? 'it' : 'them'}: ` + odd.map(e => e.message.replace(/ \(kept as written\)$/, '')).join('; ') + '. Take them out in the text to draw the figure.' }));
    }
    clearTimeout(timer);
    timer = setTimeout(() => look(p), 150);
  }
  // Draw it, cancelling a drawing still under way. A slow or failing renderer says so here; the editor goes on.
  function look(p) {
    controller?.abort();
    const r = renderers.get(name);
    if (!r) { shown.textContent = ''; shown.append(el('p', { class: 'di-jsfig-note', text: `Needs js:${name}, which isn't on this page.` })); status.textContent = ''; return; }
    if (Object.keys(fieldErrors).length) { status.textContent = 'Not drawn: fix the setting marked above.'; return; }
    if (p.errors.length) { shown.textContent = ''; shown.append(el('ul', { class: 'di-jsfig-errors' }, p.errors.map(e => el('li', { text: e.message + '.' })))); status.textContent = 'Not drawn: the settings have problems.'; return; }
    const c = controller = new AbortController();
    shown.setAttribute('aria-busy', 'true'); status.textContent = 'Drawing…';
    const target = el('div');
    renderFigure(r, p.values, { el: target, theme: editor.theme(), signal: c.signal, width: Math.round(shown.getBoundingClientRect().width) || 480, timeout: editor.timeout || DEFAULT_TIMEOUT })
      .then(markup => { if (c !== controller) return; shown.innerHTML = markup; status.textContent = 'Drawn with these settings.'; },
        e => { if (e.name === 'AbortError' || c !== controller) return; shown.textContent = ''; shown.append(el('p', { class: 'di-jsfig-note', text: `It couldn't be drawn: ${e.message}.` })); status.textContent = 'Not drawn.'; })
      .finally(() => { if (c === controller) shown.removeAttribute('aria-busy'); });
  }

  picker.addEventListener('change', () => {
    const was = data;
    name = picker.value;
    data = { ...fresh(name), alt: was.alt, caption: was.caption, credit: was.credit, licence: was.licence, source: was.source, align: was.align, width: was.width, wrap: was.wrap };
    drawShared(); drawParams(); update();
    editor.announce(`${renderers.get(name).label || name}: its settings are shown.`);
  });

  function check() {
    if (Object.keys(fieldErrors).length) return 'Fix the settings marked: ' + Object.values(fieldErrors).join('; ') + '.';
    if (!String(data.alt || '').trim()) return 'Add alt text: what the figure shows, for people who can\'t see it.';
    if (data.label && !LABEL.test(data.label)) return 'A label starts with fig: and uses lowercase letters, digits, and hyphens, such as fig:wave.';
    if (data.label && taken.has(data.label)) return `${data.label} is already used in this article. Choose another label.`;
    const r = renderers.get(name);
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
    const p = check(); if (p) { problem.textContent = p; return; }
    let text = tagNow();
    const now = editor.getText();
    if (range) {
      if (now.slice(range.start, range.end) !== raw) { problem.textContent = 'The article changed while this was open. Cancel and try again.'; return; }
      close();
      editor.replace(range.start, range.end, text, null);
    } else {
      const [a, b] = editor.getSelection(), lineStart = now.lastIndexOf('\n', a - 1) + 1;   // a figure is a line of its own
      text = (a > lineStart ? '\n\n' : (lineStart > 0 && now[lineStart - 2] !== '\n' ? '\n' : '')) + text + '\n\n';
      close();
      editor.replace(a, b, text, null);
    }
    editor.announce(`Live figure ${range ? 'saved' : 'inserted'}${data.label ? `, labelled ${data.label}` : ''}.`);
  });

  drawShared(); drawParams(); update();
  dialog.showModal();
  (range ? params.querySelector('input, select') || shared.querySelector('textarea, input') : picker).focus();
  return dialog;
}
