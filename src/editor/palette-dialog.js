// draft.inator: the command palette (View → Command palette…, ⌘/ or Ctrl+/). A small dialog near the top of the
// window: a search field and, under it, every command the menus offer, filtered as you type (palette.js: fuzzy, with
// synonyms, recently used first). Each line shows the command's icon, its name, its menu path ("Insert ▸ Break ▸ Page
// break"), and its key. Up and Down (Home, End, Page Up, Page Down) move, Enter runs the command, Escape closes. A
// command that can't run now is shown dimmed with the reason, and Enter on it says the reason instead.
//
// The WAI-ARIA combobox pattern: the field owns the list (aria-controls) and names the line chosen
// (aria-activedescendant); focus stays in the field. Built like the other dialogs (a <dialog> in the editor with an
// <h2> title), so the editor's movable-dialog hook makes it movable and resizable. Plain browser JavaScript, elements
// made with the editor's el(), no inline handlers.
import { rankCommands } from './palette.js';

let ids = 0;

/**
 * Open the palette.
 * @param {object} editor  The editor's bridge: { el, root, entries() (paletteEntries' list, as the menus are now),
 *   face(entry) (a small copy of the command's icon or letters, or null), run(id), recent: { get(), use(id) },
 *   keyName(entry) (its key in this computer's words), announce, focus }.
 */
export function openPalette(editor) {
  const { el } = editor, n = ++ids, opener = document.activeElement;
  const id = s => `di-pal-${n}-${s}`;
  const entries = editor.entries();
  const titleId = id('heading'), listId = id('list'), statusId = id('status');
  const field = el('input', { type: 'text', class: 'di-pal-field', role: 'combobox', 'aria-autocomplete': 'list', 'aria-expanded': 'true',
    'aria-controls': listId, 'aria-labelledby': titleId, placeholder: 'Type a command, such as “table” or “word”', autocomplete: 'off', spellcheck: 'false' });
  const list = el('ul', { class: 'di-pal-list', role: 'listbox', id: listId, 'aria-label': 'Commands' });
  const status = el('p', { class: 'di-pal-status', id: statusId, role: 'status' });
  field.setAttribute('aria-describedby', statusId);
  const dialog = el('dialog', { class: 'di-dialog di-palette-dialog', 'aria-labelledby': titleId }, [
    el('h2', { id: titleId, text: 'Commands' }), field, list, status]);
  editor.root.append(dialog);

  let shown = [], active = 0;
  function draw() {
    shown = rankCommands(entries, field.value, editor.recent.get());
    active = Math.max(0, shown.findIndex(e => !e.disabled));
    list.replaceChildren(...shown.map((e, i) => {
      const face = editor.face(e);
      const key = editor.keyName(e);
      return el('li', { id: id('o' + i), role: 'option', class: 'di-pal-item' + (e.disabled ? ' di-pal-off' : ''), 'aria-selected': 'false',
        'aria-disabled': e.disabled ? 'true' : null, 'data-cmd': e.id, 'data-index': String(i) }, [
        el('span', { class: 'di-pal-face', 'aria-hidden': 'true' }, face ? [face] : []),
        el('span', { class: 'di-pal-text' }, [
          el('span', { class: 'di-pal-label', text: e.label.replace(/…$/, '') }),
          el('span', { class: 'di-pal-path', text: e.disabled && e.reason ? `${e.path.join(' ▸ ')} · ${e.reason}` : e.path.join(' ▸ ') })]),
        e.recent && !field.value.trim() ? el('span', { class: 'di-pal-recent', text: 'recent' }) : null,
        key ? el('kbd', { class: 'di-key', text: key }) : null].filter(Boolean));
    }));
    status.textContent = shown.length ? `${shown.length} command${shown.length === 1 ? '' : 's'}` : 'No command matches. Try another word.';
    mark();
  }
  function mark() {
    const items = list.children;
    for (let i = 0; i < items.length; i++) items[i].setAttribute('aria-selected', String(i === active));
    const cur = items[active];
    if (cur) { field.setAttribute('aria-activedescendant', cur.id); cur.scrollIntoView?.({ block: 'nearest' }); }
    else field.removeAttribute('aria-activedescendant');
  }
  const close = (refocus = true) => {
    if (!dialog.open) return;
    dialog.close(); dialog.remove();
    if (refocus) { if (opener?.isConnected && !dialog.contains(opener)) opener.focus(); else editor.focus(); }
  };
  function choose(i) {
    const e = shown[i];
    if (!e) return;
    if (e.disabled) { editor.announce(`${e.label.replace(/…$/, '')}: ${e.reason || 'not available now'}.`); status.textContent = `${e.label.replace(/…$/, '')}: ${e.reason || 'not available now'}.`; return; }
    editor.recent.use(e.id);
    // Back to where the writer was first, so a command that works on the selection finds it, and a dialog it opens
    // returns focus there.
    close(true);
    editor.run(e.id);
  }
  field.addEventListener('input', draw);
  field.addEventListener('keydown', e => {
    const last = shown.length - 1;
    const step = { ArrowDown: 1, ArrowUp: -1, PageDown: 8, PageUp: -8 }[e.key];
    if (step) { e.preventDefault(); if (shown.length) { active = Math.max(0, Math.min(last, active + step)); mark(); } }
    else if ((e.key === 'Home' || e.key === 'End') && e.ctrlKey) { e.preventDefault(); active = e.key === 'Home' ? 0 : last; mark(); }
    else if (e.key === 'Enter') { e.preventDefault(); choose(active); }
  });
  list.addEventListener('pointermove', e => { const li = e.target.closest('li[role=option]'); if (li && +li.dataset.index !== active) { active = +li.dataset.index; mark(); } });
  list.addEventListener('click', e => { const li = e.target.closest('li[role=option]'); if (li) { choose(+li.dataset.index); if (dialog.open) field.focus(); } });
  dialog.addEventListener('cancel', e => { e.preventDefault(); close(true); });
  draw();
  dialog.showModal();
  field.focus();
  return { dialog, close };
}
