// draft.inator: Return in a dialog does what its main button does, wherever the focus is. Browsers do this from a text
// box only, and Safari gives no focus to a checkbox, a menu, or a button you click: the dialog itself has it, so Return
// did nothing (Randal, 1 Jan 2027: "The save is highlighted but I cannot hit return"). Plain browser JavaScript.

// A menu with its list open takes Return itself. Where the browser can't say, it is left alone.
const listOpen = select => { try { return select.matches(':open'); } catch { return true; } };

/**
 * The button Return presses for this key event, or null when it isn't for us: another key, a key held down, one a
 * dialog handled itself, a focus that has its own use for Return (a button, a link, a box of several lines), a dialog
 * with no main button, or one whose main button deletes.
 * @param {KeyboardEvent} e
 * @returns {HTMLElement|null}
 */
export function returnButton(e) {
  if (e.key !== 'Enter' || e.defaultPrevented || e.isComposing || e.repeat || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return null;
  const t = e.target, dialog = t?.closest?.('dialog[open]');
  if (!dialog) return null;
  const ours = t === dialog || (t.localName === 'input' && /^(checkbox|radio)$/.test(t.type)) || (t.localName === 'select' && !listOpen(t));
  const form = ours && (t.form || dialog.querySelector('form')), button = form && form.querySelector('button[type="submit"]');
  return button && !button.disabled && !button.hidden && !button.classList.contains('di-danger') ? button : null;
}

/** Listen for it on the editor. Returns what stops listening. */
export function watchReturn(root) {
  const key = e => { const b = returnButton(e); if (b) { e.preventDefault(); b.form.requestSubmit(b); } };
  root.addEventListener('keydown', key);
  return () => root.removeEventListener('keydown', key);
}
