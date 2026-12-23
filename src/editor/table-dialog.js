// draft.inator: the table editor. A grid to type in, columns and rows added or removed, each column's alignment, a
// paste from Excel, Google Sheets, or Numbers spread across the grid, and the table's caption, label, style, and
// notes. It writes an ordinary Markdown table (wrapped in {table …} … {/table} when it has a caption, label, style, or
// notes) as one undoable step, and opens the table the cursor is in. See tables.js for the format.
import { writeTableBlock, parsePastedGrid, tableAt, findTables, TABLE_LABEL, TABLE_STYLES } from './tables.js';

const STYLE_NAMES = { '': 'The site\'s usual', compact: 'Compact', striped: 'Striped rows', plain: 'Plain (no lines)' };
const ALIGN_NAMES = { '': 'Default', left: 'Left', center: 'Centre', right: 'Right' };

/**
 * @param {object} editor  The editor's bridge: { el, root, getText, getSelection, replace, announce, focus }.
 */
export function openTable(editor) {
  const { el } = editor;
  const text = editor.getText(), [selStart, selEnd] = editor.getSelection();
  const existing = tableAt(text, selStart);
  const taken = new Set(findTables(text).filter(t => t.options?.label && !(existing && t.start === existing.start)).map(t => t.options.label));
  const opener = document.activeElement;

  const start = existing ? structuredClone(existing.table) : { header: ['', ''], align: ['', ''], rows: [['', ''], ['', '']] };
  const t = { header: start.header.slice(), align: start.align.slice(), rows: start.rows.map(r => r.slice()) };
  const o = existing?.options ? { ...existing.options, extra: existing.options.extra.slice() } : { label: '', caption: '', style: '', notes: '', extra: [] };
  const opened = existing ? text.slice(existing.start, existing.end) : null;
  let focusAt = [0, 0];   // [row, col]; row 0 is the header

  const title = el('h2', { text: existing ? 'Edit table' : 'Insert a table', id: 'di-tab-title' });
  const field = (id, label, input, hint) => el('div', { class: 'di-tab-field' }, [el('label', { for: id, text: label }), input, hint && el('p', { class: 'hint', text: hint })]);
  const caption = el('input', { type: 'text', id: 'di-tab-caption', value: o.caption });
  const label = el('input', { type: 'text', id: 'di-tab-label', value: o.label.replace(/^tab:/, ''), spellcheck: 'false', autocomplete: 'off' });
  const style = el('select', { id: 'di-tab-style' }, TABLE_STYLES.map(s => el('option', { value: s, text: STYLE_NAMES[s], selected: s === o.style })));
  const notes = el('textarea', { id: 'di-tab-notes', rows: '2', class: 'di-wrap' }); notes.value = o.notes;
  const meta = el('div', { class: 'di-tab-meta' }, [
    field('di-tab-caption', 'Caption (above the table)', caption),
    field('di-tab-label', 'Label, to number it and refer to it', el('div', { class: 'di-eq-label' }, [el('span', { text: 'tab:', 'aria-hidden': 'true' }), label]),
      'Such as themes. Refer to it as {ref tab:themes}; tables are numbered on their own.'),
    field('di-tab-style', 'Style', style),
    field('di-tab-notes', 'Notes (under the table)', notes)
  ]);

  const grid = el('table', { class: 'di-tab-grid', 'aria-label': 'The table\'s cells' });
  const tools = el('div', { class: 'di-tab-tools' });
  const mk = (txt, fn, title) => { const b = el('button', { type: 'button', class: 'di-quiet', text: txt, title: title || txt }); b.addEventListener('click', fn); return b; };
  tools.append(
    mk('Add a row', () => { t.rows.splice(focusAt[0], 0, Array(t.header.length).fill('')); focusAt = [focusAt[0] + 1, focusAt[1]]; redraw(); }, 'Add a row below the one you\'re in'),
    mk('Add a column', () => { const c = focusAt[1] + 1; t.header.splice(c, 0, ''); t.align.splice(c, 0, ''); t.rows.forEach(r => r.splice(c, 0, '')); focusAt = [focusAt[0], c]; redraw(); }, 'Add a column to the right of the one you\'re in'),
    mk('Remove this row', () => { if (focusAt[0] === 0 || !t.rows.length) return say('The header row stays; remove a body row.'); t.rows.splice(focusAt[0] - 1, 1); focusAt = [Math.min(focusAt[0], t.rows.length), focusAt[1]]; redraw(); }),
    mk('Remove this column', () => { if (t.header.length < 2) return say('A table keeps at least one column.'); const c = focusAt[1]; t.header.splice(c, 1); t.align.splice(c, 1); t.rows.forEach(r => r.splice(c, 1)); focusAt = [focusAt[0], Math.min(c, t.header.length - 1)]; redraw(); }));
  const live = el('p', { class: 'di-sr', role: 'status', 'aria-live': 'polite' });
  const say = m => { live.textContent = ''; setTimeout(() => { live.textContent = m; }, 30); };

  function redraw() {
    grid.textContent = '';
    const alignRow = el('tr', { class: 'di-tab-align' }, t.align.map((a, c) => {
      const sel = el('select', { 'aria-label': `Column ${c + 1}: alignment` }, Object.keys(ALIGN_NAMES).map(k => el('option', { value: k, text: ALIGN_NAMES[k], selected: k === a })));
      sel.addEventListener('change', () => { t.align[c] = sel.value; draw(); });
      return el('td', {}, [sel]);
    }));
    const row = (cells, r) => el('tr', {}, cells.map((v, c) => {
      const input = el('input', { type: 'text', value: v, 'data-r': r, 'data-c': c, 'aria-label': r === 0 ? `Column ${c + 1} heading` : `Row ${r}, column ${c + 1}` });
      input.addEventListener('focus', () => { focusAt = [r, c]; });
      input.addEventListener('input', () => { (r === 0 ? t.header : t.rows[r - 1])[c] = input.value; draw(); });
      input.addEventListener('paste', e => paste(e, r, c));
      input.addEventListener('keydown', e => move(e, r, c));
      return el(r === 0 ? 'th' : 'td', {}, [input]);
    }));
    grid.append(el('thead', {}, [alignRow, row(t.header, 0)]), el('tbody', {}, t.rows.map((cells, i) => row(cells, i + 1))));
    draw();
    const target = grid.querySelector(`input[data-r="${focusAt[0]}"][data-c="${focusAt[1]}"]`);
    if (target && dialog.open) target.focus();
  }
  // A paste of several cells (from a spreadsheet: tabs and lines) fills the grid from here, growing it as needed.
  function paste(e, r, c) {
    const s = e.clipboardData?.getData('text/plain') || '';
    if (!/[\t\n]/.test(s.replace(/\n$/, ''))) return;   // one cell's worth: the ordinary paste
    e.preventDefault();
    const cells = parsePastedGrid(s);
    const need = c + Math.max(...cells.map(x => x.length));
    while (t.header.length < need) { t.header.push(''); t.align.push(''); t.rows.forEach(x => x.push('')); }
    cells.forEach((line, i) => {
      const rr = r + i;
      if (rr > 0) while (t.rows.length < rr) t.rows.push(Array(t.header.length).fill(''));
      line.forEach((v, j) => { (rr === 0 ? t.header : t.rows[rr - 1])[c + j] = v; });
    });
    redraw();
    say(`Pasted ${cells.length} row${cells.length === 1 ? '' : 's'} of ${Math.max(...cells.map(x => x.length))} cell${cells.length === 1 ? '' : 's'}.`);
  }
  // Up and Down move between rows (Tab and Shift+Tab already move between cells); Enter on the last row adds one.
  function move(e, r, c) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter') {
      if (e.key === 'Enter' && r === t.rows.length) { e.preventDefault(); t.rows.push(Array(t.header.length).fill('')); focusAt = [r + 1, c]; redraw(); return; }
      const to = r + (e.key === 'ArrowUp' ? -1 : 1);
      const next = grid.querySelector(`input[data-r="${to}"][data-c="${c}"]`);
      if (next) { e.preventDefault(); next.focus(); }
    }
  }

  const out = el('code', { class: 'di-code' });
  const problem = el('p', { class: 'di-error', role: 'alert' });
  const cancel = el('button', { type: 'button', class: 'di-quiet', text: 'Cancel' });
  const save = el('button', { type: 'submit', class: 'di-primary', text: existing ? 'Save' : 'Insert' });
  const written = () => writeTableBlock({ ...o, label: label.value.trim() ? 'tab:' + label.value.trim() : '', caption: caption.value.trim(), style: style.value, notes: notes.value.trim().replace(/\s*\n\s*/g, ' ') }, t);
  function check() {
    const name = label.value.trim();
    if (name && !TABLE_LABEL.test('tab:' + name)) return 'A label uses lowercase letters, digits, and hyphens, such as themes.';
    if (name && taken.has('tab:' + name)) return `tab:${name} is already used in this article. Choose another label.`;
    if (!t.header.some(Boolean) && !t.rows.some(r => r.some(Boolean))) return 'Type something in the table first.';
    return '';
  }
  function draw() {
    out.textContent = written();
    const same = existing && out.textContent === opened;
    if (same) { save.setAttribute('aria-disabled', 'true'); save.title = 'Nothing changed yet'; }
    else { save.removeAttribute('aria-disabled'); save.removeAttribute('title'); }
    problem.textContent = '';
  }
  for (const x of [caption, label, notes]) x.addEventListener('input', draw);
  style.addEventListener('change', draw);

  const form = el('form', { method: 'dialog', class: 'di-tab-form' }, [title,
    el('p', { class: 'hint', text: 'Type in the cells, or paste cells straight from Excel, Google Sheets, or Numbers.' }),
    el('div', { class: 'di-tab-scroll' }, [grid]), tools, meta, live,
    el('h3', { text: 'What it writes' }), out, problem, el('div', { class: 'di-actions' }, [cancel, save])]);
  const dialog = el('dialog', { class: 'di-dialog di-table-dialog', 'aria-labelledby': 'di-tab-title' }, [form]);
  editor.root.append(dialog);

  const close = () => { dialog.close(); dialog.remove(); if (opener?.isConnected) opener.focus(); else editor.focus(); };
  cancel.addEventListener('click', close);
  dialog.addEventListener('cancel', e => { e.preventDefault(); close(); });
  form.addEventListener('submit', e => {
    e.preventDefault();
    if (save.getAttribute('aria-disabled') === 'true') { problem.textContent = 'Nothing changed yet.'; return; }
    const p = check(); if (p) { problem.textContent = p; return; }
    let md = written();
    const now = editor.getText();
    if (existing) {
      if (now.slice(existing.start, existing.end) !== opened) { problem.textContent = 'The article changed while this was open. Cancel and try again.'; return; }
      dialog.close(); dialog.remove();
      editor.replace(existing.start, existing.end, md, [md.length, md.length]);
    } else {
      const before = now.slice(0, selStart), after = now.slice(selEnd);   // a table is a paragraph of its own
      md = (before && !/\n\n$/.test(before) ? (/\n$/.test(before) ? '\n' : '\n\n') : '') + md + (after && !/^\n\n/.test(after) ? (/^\n/.test(after) ? '\n' : '\n\n') : '\n');
      dialog.close(); dialog.remove();
      editor.replace(selStart, selEnd, md, [md.length, md.length]);
    }
    editor.announce(`Table ${existing ? 'saved' : 'inserted'}${label.value.trim() ? `, labelled tab:${label.value.trim()}` : ''}.`);
  });

  redraw();
  dialog.showModal();
  (grid.querySelector('input[data-r="0"][data-c="0"]') || caption).focus();
}

