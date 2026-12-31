// draft.inator: the Link dialog (links.js): a link's address and its title, changed in place. A click on a link's chip
// in Tidy view opens it, and so does Enter just before the chip, or ⌘K or ⌘E with the cursor in the link. The words are
// text, changed where they stand, so the dialog only shows them. Only the address or title that changed is written; the
// rest of the link stays byte for byte. Remove link keeps the words. The frame and the buttons are the Space dialog's.

import { frame } from './space-dialog.js';
import { isAddress, writeLinkEnd } from './links.js';

/**
 * @param {{ el: Function, root: HTMLElement, getText: () => string, replace: Function, announce: Function, focus: Function }} editor
 * @param {object} link  One of findLinks'.
 */
export function openLinkDialog(editor, link) {
  let address, title;
  const words = link.raw.slice(1, link.words.end - link.start).replace(/\s+/g, ' ').trim();
  const f = frame(editor, { name: 'link', title: 'Link', found: link, removeLabel: 'Remove link', body: n => {
    const { el } = editor, id = `di-link-${n}`;
    address = el('input', { type: 'text', id: id + '-address', inputmode: 'url', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-describedby': id + '-hint' });
    title = el('input', { type: 'text', id: id + '-says', autocomplete: 'off', 'aria-describedby': id + '-says-hint' });
    address.value = link.address; title.value = link.title;
    return [
      words ? el('p', { class: 'hint', text: `On the words “${words.length > 80 ? words.slice(0, 79).trimEnd() + '…' : words}”. Change them in the text.` }) : null,
      el('div', { class: 'di-link-field' }, [el('label', { for: address.id, text: 'Address' }), address,
        el('p', { class: 'hint', id: id + '-hint', text: 'A full address (https://…), or a place on this site (/about, #methods).' })]),
      el('div', { class: 'di-link-field' }, [el('label', { for: title.id, text: 'Title (optional)' }), title,
        el('p', { class: 'hint', id: id + '-says-hint', text: 'Shown by most browsers when the pointer rests on the link.' })])
    ];
  } });
  const problem = () => (isAddress(address.value) ? '' : 'A link needs an address. To keep only the words, use Remove link.');
  const end = () => writeLinkEnd(link, { address: address.value, title: title.value });
  const was = link.raw.slice(link.close.start - link.start);
  function draw() {
    const p = problem();
    f.problem.textContent = p;
    f.out.textContent = p ? '' : link.raw.slice(0, link.close.start - link.start) + end();
    f.ready(!p && end() !== was, p || 'Nothing changed yet');
  }
  const moved = () => { if (f.still()) return false; f.problem.textContent = 'The article changed while this was open. Cancel and try again.'; return true; };
  address.addEventListener('input', draw);
  title.addEventListener('input', draw);
  f.remove.addEventListener('click', () => {
    if (moved()) return;
    const text = link.raw.slice(1, link.words.end - link.start);
    f.done();
    editor.replace(link.start, link.end, text, [text.length, text.length]);
    editor.announce('Link removed; its words stay. Undo puts it back.');
    editor.focus();
  });
  f.form.addEventListener('submit', e => {
    e.preventDefault();
    if (problem()) { draw(); address.focus(); return; }
    const text = end();
    if (text === was) { f.problem.textContent = 'Nothing changed yet.'; return; }
    if (moved()) return;
    f.done();
    editor.replace(link.close.start, link.close.end, text, [text.length, text.length]);
    editor.announce('Saved: link.');
    editor.focus();
  });
  draw();
  f.dialog.showModal();
  address.focus(); address.select();
}
