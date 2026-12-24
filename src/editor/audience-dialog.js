// draft.inator: the dialogs for anonymous wording. Insert → Anonymous wording… (and a chip, or Ctrl+E, on a passage)
// opens a Public field and a Reviewer field, with "Omit for reviewers"; Tools → Check anonymity… lists what may still
// identify the authors in the reviewer copy, each a suggestion the writer wraps, goes to, or dismisses. Built like the
// editor's other dialogs (a <dialog class="di-dialog"> in the editor, named by its heading), so the movable-dialog
// hook finds them; plain browser JavaScript, elements made with the editor's el(), no inline handlers.
import { describePassage, writeAnonymous, writeInline, writeBlock, needsBlock, REVIEWERS } from './audience.js';
import { ANONYMITY_RULES, applyFix } from './anonymity.js';

let ids = 0;

/**
 * The Anonymous wording dialog.
 * @param {object} editor  { el, root, getText, getSelection, replace(a, b, text, select), announce, focus }
 * @param {object|null} passage  The passage to change (findAudience's item), or null to insert one.
 */
export function openAnonymous(editor, passage = null) {
  const { el } = editor, n = ++ids, opener = document.activeElement;
  const text = editor.getText();
  const [selA, selB] = editor.getSelection();
  let pub = '', rev = '', omit = false, editable = true, why = '';
  if (passage) {
    const d = describePassage(passage, text);
    editable = d.simple; pub = d.public; rev = d.reviewers; omit = !rev;
    if (!editable) why = `This passage is for ${d.audiences.map(a => (a === 'otherwise' ? 'everyone else' : a)).join(', ')}, not just reviewers and everyone else. Change it as text (View → Tidy off).`;
  } else pub = text.slice(selA, selB);
  const field = (label, value, hint) => {
    const id = `di-anon-${n}-${label.toLowerCase()}`;
    const box = el('textarea', { id, rows: '3', spellcheck: 'true', 'aria-describedby': id + '-hint' });
    box.value = value;
    return { box, wrap: el('div', { class: 'di-anon-field' }, [el('label', { for: id, text: label }), box, el('p', { class: 'hint', id: id + '-hint', text: hint })]) };
  };
  const P = field('Public', pub, 'What the public copy says: Markdown, citations and all.');
  const R = field('Reviewer', rev, 'What reviewers read in its place: neutral wording, such as “An earlier study”.');
  const omitId = `di-anon-${n}-omit`;
  const omitBox = el('input', { type: 'checkbox', id: omitId });
  omitBox.checked = omit;
  const out = el('output', { class: 'di-code' });
  const problem = el('p', { class: 'di-error', role: 'alert' });
  const cancel = el('button', { type: 'button', class: 'di-quiet', text: 'Cancel' });
  const unwrap = passage && editable && el('button', { type: 'button', class: 'di-quiet', text: 'Keep the public wording only', title: 'Take the passage out, leaving its public wording as ordinary text' });
  const save = el('button', { type: 'submit', class: 'di-primary', text: passage ? 'Save' : 'Insert' });
  const titleId = `di-anon-${n}-title`;
  const form = el('form', { method: 'dialog' }, [
    el('h2', { id: titleId, text: passage ? 'Anonymous wording' : 'Insert anonymous wording' }),
    el('p', { class: 'hint', text: 'Two wordings for one passage: the public copy reads the first; the reviewer copy (View → Audience → Reviewer copy, File → Download reviewer copy) reads the second, or nothing.' }),
    why && el('p', { class: 'di-error', text: why }),
    P.wrap, el('div', { class: 'di-import-choice' }, [omitBox, el('label', { for: omitId, text: 'Omit for reviewers (the reviewer copy leaves it out)' })]), R.wrap,
    el('h3', { text: 'What it writes' }), out, problem,
    el('div', { class: 'di-actions' }, [unwrap, el('span', { class: 'di-spacer' }), cancel, save].filter(Boolean))]);
  const dialog = el('dialog', { class: 'di-dialog di-ask di-anon-dialog', 'aria-labelledby': titleId }, [form]);
  editor.root.append(dialog);
  // A phrase is written inline, more than a phrase as a block; a passage keeps its form while it fits.
  const written = () => {
    const p = P.box.value, r = omitBox.checked ? '' : R.box.value;
    if (passage?.kind === 'inline' && !needsBlock(p) && !needsBlock(r)) return writeInline({ [REVIEWERS]: r, otherwise: p }, passage);
    if (passage?.kind === 'block') return writeBlock({ cases: [{ audiences: [REVIEWERS], text: r, options: passage.cases[0].options }], otherwise: p, form: passage.cases[0].form });
    return writeAnonymous(p, r);
  };
  const opened = passage ? passage.raw : null;
  function draw() {
    R.box.disabled = omitBox.checked;
    out.textContent = written();
    problem.textContent = '';
    const same = opened != null && out.textContent === opened;
    if (same || !editable) { save.setAttribute('aria-disabled', 'true'); save.title = editable ? 'Nothing changed yet' : 'Change this passage as text'; }
    else { save.removeAttribute('aria-disabled'); save.removeAttribute('title'); }
  }
  for (const x of [P.box, R.box]) x.addEventListener('input', draw);
  omitBox.addEventListener('change', draw);
  const close = () => { dialog.close(); dialog.remove(); if (opener?.isConnected && opener !== document.body) opener.focus(); else editor.focus(); };
  const still = () => !passage || editor.getText().slice(passage.start, passage.end) === passage.raw;
  cancel.addEventListener('click', close);
  dialog.addEventListener('cancel', e => { e.preventDefault(); close(); });
  if (unwrap) unwrap.addEventListener('click', () => {
    if (!still()) { problem.textContent = 'The article changed while this was open. Cancel and try again.'; return; }
    dialog.close(); dialog.remove();
    const keep = describePassage(passage, text).public;
    editor.replace(passage.start, passage.end, keep, [0, keep.length]);
    editor.announce('The public wording is now ordinary text; reviewers read it too.');
  });
  form.addEventListener('submit', e => {
    e.preventDefault();
    if (save.getAttribute('aria-disabled') === 'true') { problem.textContent = editable ? 'Nothing changed yet.' : why; return; }
    if (!P.box.value.trim()) { problem.textContent = 'Write the public wording first.'; P.box.focus(); return; }
    if (!omitBox.checked && !R.box.value.trim()) { problem.textContent = 'Write what reviewers read, or tick “Omit for reviewers”.'; R.box.focus(); return; }
    if (!still()) { problem.textContent = 'The article changed while this was open. Cancel and try again.'; return; }
    let line = written();
    dialog.close(); dialog.remove();
    const a = passage ? passage.start : selA, b = passage ? passage.end : selB;
    // A new block goes on lines of its own.
    if (!passage && line.startsWith('{access reviewers}\n')) {
      const v = editor.getText();
      if (a > 0 && v[a - 1] !== '\n') line = '\n\n' + line;
      if (b < v.length && v[b] !== '\n') line += '\n\n';
    }
    editor.replace(a, b, line, [line.length, line.length]);
    editor.announce(omitBox.checked ? 'Anonymous wording saved: the reviewer copy leaves it out.' : 'Anonymous wording saved.');
  });
  draw();
  dialog.showModal();
  (passage ? P.box : (pub ? R.box : P.box)).focus();
}

/**
 * Tools → Check anonymity…: the findings, grouped by rule, each with Go to it, a one-click wrap (where one can be
 * made), and Dismiss. Nothing is changed until the writer chooses.
 * @param {object} editor  { el, root, getText, replace(a, b, text, select), select(a, b), announce, focus }
 * @param {() => Array} check  Runs the check on the text as it is now (checkAnonymity, with the editor's settings).
 * @param {{ authors: number, sites: number }} known  How many authors and sites the check knew, to say so.
 */
export function openAnonymityCheck(editor, check, known = { authors: 0, sites: 0 }) {
  const { el } = editor, n = ++ids, opener = document.activeElement;
  const titleId = `di-anoncheck-${n}-title`;
  const dismissed = new Set();
  const list = el('div', { class: 'di-anon-results' });
  const summary = el('p', { class: 'di-anon-summary', role: 'status' });
  const close = el('button', { type: 'button', class: 'di-primary', text: 'Close' });
  const knew = el('p', { class: 'hint', text: `${known.authors ? `Authors: ${known.authors}` : 'No authors given: names aren’t checked (front matter author/authors, or the host’s anonymity option)'}. ${known.sites ? `Sites: ${known.sites}.` : 'No authors’ sites given.'} Rules only, no AI: each finding is a suggestion for you to confirm.` });
  const dialog = el('dialog', { class: 'di-dialog di-anon-check', 'aria-labelledby': titleId }, [
    el('h2', { id: titleId, text: 'Check anonymity' }), knew, summary, list, el('div', { class: 'di-actions' }, [close])]);
  editor.root.append(dialog);
  const key = h => `${h.rule}:${h.text}:${h.start}`;
  function draw(focusAfter) {
    const hits = check().filter(h => !dismissed.has(key(h)));
    list.replaceChildren();
    summary.textContent = hits.length ? `${hits.length} place${hits.length === 1 ? '' : 's'} where the reviewer copy may still identify the authors.` : 'Nothing found by these rules. Read the reviewer copy yourself too: rules can’t see everything.';
    let group = null;
    for (const h of hits) {
      if (h.rule !== group) { group = h.rule; list.append(el('h3', { text: ANONYMITY_RULES[h.rule] || h.rule })); }
      const shown = h.text.length > 90 ? h.text.slice(0, 89) + '…' : h.text;
      const go = el('button', { type: 'button', class: 'di-quiet', text: 'Go to it' });
      const fix = h.fix && el('button', { type: 'button', class: 'di-primary', text: h.fix.kind === 'spelling' ? 'Rewrite as {access …}' : h.fix.kind === 'wrap-block' ? 'Leave out for reviewers' : 'Wrap in anonymous wording' });
      const dismiss = el('button', { type: 'button', class: 'di-quiet', text: 'Dismiss' });
      const item = el('div', { class: 'di-anon-hit', role: 'group', 'aria-label': `${ANONYMITY_RULES[h.rule]}: ${shown}` },
        [el('code', { text: shown }), el('p', { text: h.message }), el('div', { class: 'di-anon-actions' }, [go, fix, dismiss].filter(Boolean))]);
      go.addEventListener('click', () => { dialog.close(); dialog.remove(); editor.select(h.start, h.end); editor.announce(`At ${shown}.`); });
      dismiss.addEventListener('click', () => { dismissed.add(key(h)); editor.announce('Dismissed.'); draw(true); });
      if (fix) fix.addEventListener('click', () => {
        const r = applyFix(editor.getText(), h);
        if (!r) { editor.announce('The text there changed. Checking again.'); draw(true); return; }
        editor.replace(h.fix.start, h.fix.end, r.text.slice(r.start, r.end), null);
        editor.announce(h.fix.kind === 'spelling' ? 'Rewritten as {access …}.' : 'Wrapped: the reviewer copy now reads the neutral wording. Click its chip to change it; Undo takes it out.');
        draw(true);
      });
      list.append(item);
    }
    if (focusAfter) (list.querySelector('button') || close).focus();
  }
  close.addEventListener('click', () => { dialog.close(); dialog.remove(); if (opener?.isConnected && opener !== document.body) opener.focus(); else editor.focus(); });
  dialog.addEventListener('cancel', e => { e.preventDefault(); close.click(); });
  draw(false);
  dialog.showModal();
  (list.querySelector('button') || close).focus();
  return { refresh: () => draw(false), dialog };
}
