// draft.inator: View → Toolbar → Customize…, a dialog for which buttons each row shows, and in what order. A list per
// row: a checkbox for each command the row can hold (menu-only ones too, such as Heading 1 or Code block), Move up and
// Move down buttons (or drag a line), and Restore defaults. Saving a layout the same as the default forgets it, so a
// later change to the defaults reaches this writer too. The menus never change: everything stays reachable there.
// Built like the other dialogs (a <dialog> in the editor with an <h2> title), so the editor's movable-dialog hook picks
// it up. Plain browser JavaScript, elements made with the editor's el(), no inline handlers.

let ids = 0;

/**
 * Open the dialog.
 * @param {object} editor  The editor's bridge: { el, root, rows: [{ id, label, choices: [{ id, label, face }] }],
 *   current: { [row]: [ids shown] }, defaults: { [row]: [ids shown] }, save(layout | null), announce, focus }.
 *   `face(id)` gives a small copy of the button's look (its icon or letters), or null.
 */
export function openToolbarDialog(editor) {
  const { el } = editor, n = ++ids, opener = document.activeElement;
  const id = s => `di-tbc-${n}-${s}`;
  // The working state: per row, every choice in order, each shown or not.
  const state = {};
  const fill = from => {
    for (const row of editor.rows) {
      const shown = (from[row.id] || []).filter(x => row.choices.some(c => c.id === x));
      const rest = row.choices.map(c => c.id).filter(x => !shown.includes(x));
      state[row.id] = [...shown.map(x => ({ id: x, on: true })), ...rest.map(x => ({ id: x, on: false }))];
    }
  };
  fill(editor.current);
  const lists = {};
  const labelOf = (row, x) => editor.rows.find(r => r.id === row).choices.find(c => c.id === x).label;
  let dragging = null;
  function drawRow(row, focus) {
    const list = lists[row];
    const items = state[row];
    list.replaceChildren(...items.map((it, i) => {
      const name = labelOf(row, it.id);
      const box = el('input', { type: 'checkbox', id: id(`${row}-${it.id}`), checked: it.on || null });
      box.checked = it.on;
      box.addEventListener('change', () => { it.on = box.checked; editor.announce(`${name} ${it.on ? 'shown' : 'hidden'}.`); });
      const up = el('button', { type: 'button', class: 'di-quiet di-tbc-move', 'data-by': '-1', 'aria-label': `Move ${name} up`, title: `Move ${name} up`, text: '↑', disabled: i === 0 });
      const down = el('button', { type: 'button', class: 'di-quiet di-tbc-move', 'data-by': '1', 'aria-label': `Move ${name} down`, title: `Move ${name} down`, text: '↓', disabled: i === items.length - 1 });
      up.addEventListener('click', () => move(row, it.id, -1));
      down.addEventListener('click', () => move(row, it.id, 1));
      const face = editor.rows.find(r => r.id === row).choices.find(c => c.id === it.id).face?.(it.id);
      const li = el('li', { 'data-cmd': it.id, draggable: 'true' }, [
        el('label', { for: box.id, class: 'di-tbc-name' }, [box, face && el('span', { class: 'di-tbc-face', 'aria-hidden': 'true' }, [face]), el('span', { text: name })].filter(Boolean)), up, down]);
      // Dragging a line is a shortcut for the mouse; Move up and Move down do the same from the keyboard.
      li.addEventListener('dragstart', e => { dragging = { row, id: it.id }; li.classList.add('di-tbc-dragging'); e.dataTransfer?.setData('text/plain', it.id); });
      li.addEventListener('dragend', () => { dragging = null; li.classList.remove('di-tbc-dragging'); });
      li.addEventListener('dragover', e => { if (dragging?.row === row) e.preventDefault(); });
      li.addEventListener('drop', e => {
        if (dragging?.row !== row || dragging.id === it.id) return;
        e.preventDefault();
        const from = items.findIndex(x => x.id === dragging.id), to = items.findIndex(x => x.id === it.id);
        const [moved] = items.splice(from, 1); items.splice(to, 0, moved);
        drawRow(row);
        editor.announce(`${labelOf(row, moved.id)} moved to ${to + 1} of ${items.length}.`);
      });
      return li;
    }));
    if (focus) {
      const again = list.querySelector(`[data-cmd="${focus.id}"] [data-by="${focus.by}"]`);
      (again && !again.disabled ? again : list.querySelector(`[data-cmd="${focus.id}"] button:not([disabled])`))?.focus();
    }
  }
  function move(row, x, by) {
    const items = state[row], i = items.findIndex(it => it.id === x), j = i + by;
    if (i < 0 || j < 0 || j >= items.length) return;
    [items[i], items[j]] = [items[j], items[i]];
    drawRow(row, { id: x, by });
    editor.announce(`${labelOf(row, x)} moved to ${j + 1} of ${items.length}.`);
  }
  const sections = editor.rows.map(row => {
    const legendId = id(row.id + '-legend');
    lists[row.id] = el('ol', { class: 'di-tbc-list', 'aria-labelledby': legendId });
    return el('fieldset', { class: 'di-tbc-row' }, [el('legend', { id: legendId, text: row.label }), lists[row.id]]);
  });
  const titleId = id('heading');
  const hint = el('p', { class: 'hint', id: id('hint'), text: 'Tick the buttons to show, and put them in order. The menus keep every command, whatever is shown here.' });
  const restore = el('button', { type: 'button', class: 'di-quiet', text: 'Restore defaults' });
  const cancel = el('button', { type: 'button', class: 'di-quiet', text: 'Cancel' });
  const save = el('button', { type: 'submit', class: 'di-primary', text: 'Save' });
  const form = el('form', { method: 'dialog', novalidate: true }, [el('h2', { id: titleId, text: 'Customize the toolbar' }), hint,
    el('div', { class: 'di-tbc-rows' }, sections), el('div', { class: 'di-actions' }, [restore, el('span', { class: 'di-spacer' }), cancel, save])]);
  const dialog = el('dialog', { class: 'di-dialog di-toolbar-dialog', 'aria-labelledby': titleId, 'aria-describedby': hint.id }, [form]);
  editor.root.append(dialog);
  const drawAll = () => { for (const row of editor.rows) drawRow(row.id); };
  const close = () => { dialog.close(); dialog.remove(); if (opener?.isConnected) opener.focus(); else editor.focus(); };
  restore.addEventListener('click', () => { fill(editor.defaults); drawAll(); editor.announce('Defaults restored here. Save to keep them.'); });
  cancel.addEventListener('click', close);
  dialog.addEventListener('cancel', e => { e.preventDefault(); close(); });
  form.addEventListener('submit', e => {
    e.preventDefault();
    const layout = Object.fromEntries(editor.rows.map(row => [row.id, state[row.id].filter(it => it.on).map(it => it.id)]));
    const same = editor.rows.every(row => layout[row.id].join(' ') === (editor.defaults[row.id] || []).join(' '));
    dialog.close(); dialog.remove();
    editor.save(same ? null : layout);
    editor.announce(same ? 'Toolbar: the default buttons.' : 'Toolbar saved.');
    if (opener?.isConnected) opener.focus(); else editor.focus();
  });
  drawAll();
  dialog.showModal();
  lists[editor.rows[0].id].querySelector('input')?.focus();
}
