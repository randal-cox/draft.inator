// draft.inator: File → Export → Markdown, plain…: what ordinary Markdown can't hold, said before the file is made
// (markdown-export.js makes it). Opening it changes nothing; Cancel makes no file. No inline handlers or styles.
const GROUPS = [['check', 'Check these first'], ['changed', 'Changed'], ['left-out', 'Left out'], ['kept', 'Kept as written']];
const SHOWN = 8;   // places named for one line; the rest are counted
let ids = 0;

/**
 * Ask before downloading the plain copy. Resolves true for Download, false for Cancel (or Escape).
 * @param {{ el: Function, root: HTMLElement, lost: Array<{ how: string, what: string, where?: string[] }>, copy?: string }} o
 *   `lost`: cleanMarkdown's; `copy`: whose copy it is, in words, where the article has passages for some readers.
 * @returns {Promise<boolean>}
 */
export function askMarkdown({ el, root, lost, copy = '' }) {
  const id = `di-mdx-${++ids}`, opener = root.ownerDocument.activeElement;
  const places = list => `${list.slice(0, SHOWN).join(', ')}${list.length > SHOWN ? `, and ${list.length - SHOWN} more` : ''}`;
  const row = l => el('li', {}, [el('span', { text: `${l.what}.` }), l.where?.length ? el('span', { class: 'di-mdx-where', text: places(l.where) }) : null].filter(Boolean));
  const groups = GROUPS.map(([how, name]) => [how, name, lost.filter(l => l.how === how)]).filter(g => g[2].length);
  const list = groups.length
    ? el('div', { class: 'di-mdx-lost', role: 'region', 'aria-label': 'What changes', tabindex: '0' }, groups.flatMap(([how, name, rows]) => [el('h3', { text: name }), el('ul', { class: `di-mdx-${how}` }, rows.map(row))]))
    : el('p', { text: 'Nothing is lost: the article is already ordinary Markdown.' });
  const go = el('button', { type: 'submit', class: 'di-primary', text: 'Download' }), cancel = el('button', { type: 'button', class: 'di-quiet', text: 'Cancel' });
  const dialog = el('dialog', { class: 'di-dialog di-ask di-mdx', 'aria-labelledby': `${id}-title`, 'aria-describedby': `${id}-says` }, [
    el('form', { method: 'dialog' }, [el('h2', { id: `${id}-title`, text: 'Export plain Markdown' }),
      el('div', { id: `${id}-says` }, [el('p', { class: 'hint', text: 'A copy in ordinary Markdown, for GitHub, Pandoc, or a blog. Your article stays as it is.' }),
        copy ? el('p', { class: 'di-mdx-copy', text: `This copy is for: ${copy}` }) : null].filter(Boolean)),
      list, el('div', { class: 'di-actions' }, [el('span', { class: 'di-spacer' }), cancel, go])])]);
  return new Promise(resolve => {
    const done = yes => { dialog.close(); dialog.remove(); opener?.focus?.(); resolve(yes); };
    cancel.addEventListener('click', () => done(false));
    dialog.addEventListener('cancel', e => { e.preventDefault(); done(false); });
    dialog.querySelector('form').addEventListener('submit', e => { e.preventDefault(); done(true); });
    root.append(dialog); dialog.showModal(); go.focus();
  });
}
