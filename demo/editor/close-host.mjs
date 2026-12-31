// ?host=close: the demo page pretends to be a host that can take the writer back (the `file.close` option;
// docs/versions-and-save.md, "Done, Save, and Discard"). By default the host shows the editor in a dialog of its own
// (`context: 'dialog'`): Done saves and closes it, Save saves and stays, Discard changes… goes back to the text as it
// was opened, and Escape or the head's × closes, asking first only when something is unsaved. With &context=page the
// editor is a page of the host's, and Done reads "Back". With &context=inline it sits inside a larger form.
// Every close is written in the host's log, with its reason, so it can be seen and checked. "Fail saves", in the
// host's bar just above the editor (so it can be reached while the dialog is open), makes the host refuse every save
// until it is unchecked, to see a failed Done keep the editor open with the error and the text.

const params = new URLSearchParams(location.search);

/** Whether this page is the close-flow host. */
export const closeHostOn = () => params.get('host') === 'close';

const make = (tag, props = {}, kids = []) => {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'text') n.textContent = v;
    else if (k === 'class') n.className = v;
    else n.setAttribute(k, v);
  }
  n.append(...kids);
  return n;
};

/**
 * Build the pretend host around the page's #editor element. Returns where to mount the editor, the `file` options to
 * add, and a wrapper for the demo's save (so "Fail saves" can refuse them).
 * @param {{ editor: () => object }} p  `editor()`: the mounted editor (window.draftEditor), once there.
 */
export function closeHost({ editor }) {
  const context = ['dialog', 'page', 'inline'].includes(params.get('context')) ? params.get('context') : 'dialog';
  document.body.classList.add('demo-close-host', 'demo-close-in-' + context);
  const old = document.getElementById('editor');
  const where = make('div', { id: 'editor', class: 'demo-close-editor', 'aria-label': 'draft.inator editor' });
  old.replaceWith(where);

  const log = make('ol', { class: 'demo-close-log', 'aria-live': 'polite', 'aria-label': 'What the host heard' });
  const fail = make('input', { type: 'checkbox', id: 'demo-fail-save' });
  const failLabel = make('label', { for: 'demo-fail-save' }, [fail, document.createTextNode(' Fail saves (the host refuses each save until you uncheck this)')]);
  const bar = make('p', { class: 'demo-close-bar', 'aria-label': 'The pretend host' }, [make('span', { text: 'Pretend host: ' }), failLabel]);
  const edit = make('button', { type: 'button', class: 'demo-close-edit', text: 'Edit “Masks in ritual”' });
  const variants = make('p', { class: 'demo-close-variants' }, [
    document.createTextNode('Try it as: '),
    make('a', { href: '?host=close', text: 'a dialog' }), document.createTextNode(', '),
    make('a', { href: '?host=close&context=page', text: 'a page' }), document.createTextNode(', or '),
    make('a', { href: '?host=close&context=inline', text: 'part of a form' }), document.createTextNode('.')
  ]);
  const list = make('section', { class: 'demo-close-list', 'aria-labelledby': 'demo-close-h' }, [
    make('h1', { id: 'demo-close-h', text: 'A pretend host: Articles' }),
    make('p', { text: `The editor below is shown as ${context === 'dialog' ? 'a dialog' : context === 'page' ? 'a page' : 'part of a larger form'} of this host (file.context: '${context}'). Each close is logged here.` }),
    variants,
    make('p', {}, [edit]),
    make('h2', { text: 'What the host heard' }), log
  ]);

  const say = text => { log.prepend(make('li', { text: `${new Date().toLocaleTimeString()} · ${text}` })); };
  let dialog = null, shell = null;
  if (context === 'dialog') {
    dialog = make('dialog', { class: 'demo-close-dialog', 'aria-label': 'Edit “Masks in ritual”' });
    where.remove(); dialog.append(bar, where);
    document.body.append(list, dialog);
    // The host's dialog: Escape is the editor's (it asks first when something is unsaved), never the dialog's own.
    dialog.addEventListener('cancel', e => { e.preventDefault(); editor()?.requestClose(); });
    edit.addEventListener('click', () => { dialog.showModal(); editor()?.focus(); });
    queueMicrotask(() => { dialog.showModal(); editor()?.ready.then(() => editor().focus()); });
  } else {
    shell = make('section', { class: 'demo-close-shell', 'aria-label': 'The article’s page' }, [bar, where]);
    document.body.append(list, shell);
    if (context === 'page') list.hidden = true;   // a page of its own: the list comes back with Back
    edit.addEventListener('click', () => { shell.hidden = false; if (context === 'page') list.hidden = true; editor()?.focus(); });
  }

  const close = async ({ reason, text, savedSinceOpen }) => {
    await new Promise(r => setTimeout(r, 150));   // a host's own work: putting its view back
    say(`close: reason “${reason}”, ${text.length.toLocaleString()} characters${savedSinceOpen ? ', saved during this sitting' : ''}`);
    window.demoCloses = (window.demoCloses || []).concat([{ reason, length: text.length, savedSinceOpen }]);
    if (dialog) dialog.close();
    else if (context === 'page') { list.hidden = false; shell.hidden = true; edit.focus(); }
    else edit.focus();
  };
  const save = hostSave => async text => {
    if (fail.checked) {
      say('save: refused (“Fail saves” is checked)');
      throw new Error('the pretend host refused this save (“Fail saves” is checked).');
    }
    const msg = await hostSave(text);
    say(`save: ${text.length.toLocaleString()} characters`);
    return msg;
  };
  const file = {
    close, context,
    ...(context === 'page' && { doneLabel: 'Back' }),
    ...(params.get('discard') === 'off' && { discard: false })
  };
  return { element: where, file, save, fullWindow: false };
}
