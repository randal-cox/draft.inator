// draft.inator: the Access dialogs. Insert → Access… (and a chip, or ⌘E, on a passage) lists the app's conditions
// and their values for each case, the wording each case reads, and what everyone else reads, and shows what it will
// write; it offers only the forms the app accepts (`forms`). Tools → Check what this copy reveals… lists what the
// copy the preview control shows may still reveal, each a suggestion the writer goes to, fixes in one click, or dismisses;
// the app's own findings are bound to the text and the preview control.s values they were made for, so stale ones are dropped.
// Built like the editor's other dialogs (a <dialog class="di-dialog"> in the editor, named by its heading), so the
// movable-dialog hook finds them; plain browser JavaScript, elements made with the editor's el(), no inline handlers.
import { describePassage, writeInline, writeNatural, writeBlock, needsBlock, accessCatalog, selectorText, explainMatch } from './access.js';
import { REVEAL_RULES, applyFix } from './reveals.js';
import { explainAccess } from './explain.js';

let ids = 0;

/**
 * The Access dialog.
 * @param {object} editor  { el, root, getText, getSelection, replace(a, b, text, select), announce, focus }
 * @param {object|null} passage  The passage to change (findAccess's item), or null to insert one.
 * @param {object} host  The app's declaration (mountEditor's `access`).
 * @param {object} [view]  The preview control's values ({ audience: ['reviewer'] }), to say which case that copy gets.
 */
export function openAccessDialog(editor, passage, host, view = null) {
  const { el } = editor, n = ++ids, opener = document.activeElement;
  const cat = accessCatalog(host);
  const forms = cat.forms || new Set(['block', 'inline', 'case', 'qualified', 'bare']);
  const conds = [...cat.conditions.values()];
  const text = editor.getText();
  const [selA, selB] = editor.getSelection();
  const d = passage ? describePassage(passage, text) : { kind: null, form: 'plain', cases: [{ selector: '', terms: [], text: text.slice(selA, selB), options: [] }], otherwise: null };
  // Each case's choices: the values ticked per condition, and any terms this app doesn't declare (kept as written).
  const state = d.cases.map(c => {
    const picked = new Map(), kept = [];
    for (const t of c.terms || []) {
      const cond = t.qualified === false ? cat.defaultCondition : t.condition;
      if (cond && cat.conditions.has(cond) && t.values.every(v => cat.conditions.get(cond).values.has(v))) picked.set(cond, new Set(t.values));
      else kept.push(t);
    }
    return { picked, kept, text: c.text, options: c.options || [], selector: c.selector, touched: false, broken: c.terms == null };
  });
  const bareOK = forms.has('bare') && !!cat.defaultCondition, qualifiedOK = forms.has('qualified');
  let bare = bareOK && (!qualifiedOK || (passage && d.cases.some(c => (c.terms || []).some(t => t.qualified === false))));
  const startKind = passage ? passage.kind : forms.has('inline') && !needsBlock(d.cases[0].text) ? 'inline' : 'block';
  let kind = startKind;
  const titleId = `di-access-${n}-title`;
  const casesBox = el('div', { class: 'di-access-cases' });
  const otherId = `di-access-${n}-other`, otherOnId = `di-access-${n}-other-on`;
  const otherOn = el('input', { type: 'checkbox', id: otherOnId });
  otherOn.checked = d.otherwise != null;
  const otherBox = el('textarea', { id: otherId, rows: '3', spellcheck: 'true', 'aria-describedby': otherId + '-hint' });
  otherBox.value = d.otherwise ?? '';
  const out = el('output', { class: 'di-code' });
  const explainOut = el('ul', { class: 'di-access-explain' });
  const problem = el('p', { class: 'di-error', role: 'alert' });
  const addCase = el('button', { type: 'button', class: 'di-quiet', text: 'Add a case' });
  const cancel = el('button', { type: 'button', class: 'di-quiet', text: 'Cancel' });
  const unwrap = passage && el('button', { type: 'button', class: 'di-quiet', text: 'Take the passage out', title: 'Take the passage out, leaving the otherwise wording (or nothing) as ordinary text' });
  const save = el('button', { type: 'submit', class: 'di-primary', text: passage ? 'Save' : 'Insert' });
  const kindRow = el('div', { class: 'di-access-row', role: 'radiogroup', 'aria-label': 'Form' });
  for (const [k, label] of [['inline', 'Inline: a phrase inside a paragraph'], ['block', 'Block: lines of their own']]) {
    if (!forms.has(k) && kind !== k) continue;
    const id = `di-access-${n}-kind-${k}`;
    const r = el('input', { type: 'radio', name: `di-access-${n}-kind`, id, value: k });
    r.checked = kind === k;
    r.disabled = !!passage && passage.kind !== k;
    r.addEventListener('change', () => { if (r.checked) { kind = k; draw(); } });
    kindRow.append(el('span', { class: 'di-access-choice' }, [r, el('label', { for: id, text: label })]));
  }
  const bareBox = bareOK && qualifiedOK ? el('input', { type: 'checkbox', id: `di-access-${n}-bare` }) : null;
  if (bareBox) { bareBox.checked = bare; bareBox.addEventListener('change', () => { bare = bareBox.checked; state.forEach(s => { s.touched = true; }); draw(); }); }
  const intro = conds.length
    ? 'Wording for some readers only. The app says who: tick the values each case is for (any value of one condition, and every condition ticked). The first case that matches is shown; everyone else reads the otherwise wording, or nothing.'
    : 'This app declares no access conditions, so a passage can’t name its readers here. Change it as text (View → Tidy off).';
  const form = el('form', { method: 'dialog' }, [
    el('h2', { id: titleId, text: passage ? 'Access passage' : 'Insert access passage' }),
    el('p', { class: 'hint', text: intro }),
    kindRow.childNodes.length > 1 ? kindRow : null,
    bareBox && el('div', { class: 'di-access-choice' }, [bareBox, el('label', { for: bareBox.id, text: `Write ${cat.conditions.get(cat.defaultCondition).label.toLowerCase()} values bare ({access ${[...cat.conditions.get(cat.defaultCondition).values.keys()][0] || 'value'}})` })]),
    casesBox, addCase,
    el('div', { class: 'di-access-choice' }, [otherOn, el('label', { for: otherOnId, text: 'Something for everyone else (otherwise)' })]),
    el('div', { class: 'di-access-field' }, [el('label', { for: otherId, text: 'Everyone else reads' }), otherBox, el('p', { class: 'hint', id: otherId + '-hint', text: 'Leave the box unticked for nothing at all.' })]),
    el('h3', { text: 'What it writes' }), out, explainOut, problem,
    el('div', { class: 'di-actions' }, [unwrap, el('span', { class: 'di-spacer' }), cancel, save].filter(Boolean))]);
  const dialog = el('dialog', { class: 'di-dialog di-ask di-access-dialog', 'aria-labelledby': titleId }, [form]);
  editor.root.append(dialog);

  const selectorOf = s => {
    if (!s.touched && s.selector) return s.selector;
    const terms = [];
    for (const c of conds) { const v = s.picked.get(c.id); if (v?.size) terms.push({ condition: c.id, values: [...c.values.keys()].filter(x => v.has(x)), qualified: !(bare && c.id === cat.defaultCondition) }); }
    return [selectorText(terms), selectorText(s.kept)].filter(Boolean).join(' ');
  };
  // Redrawing the cases replaces their controls: the one that had focus (a value just ticked from the keyboard) gets it
  // back, by its id, with its text selection, so focus never drops to the page.
  function drawCases() {
    const had = casesBox.contains(document.activeElement) ? document.activeElement : null;
    const keep = had && { id: had.id, sel: 'selectionStart' in had && had.type !== 'checkbox' ? [had.selectionStart, had.selectionEnd] : null, ring: had.classList.contains('di-ring') };
    casesBox.replaceChildren();
    state.forEach((s, i) => {
      const legendId = `di-access-${n}-case-${i}`;
      const groups = conds.map(c => {
        const boxes = [...c.values.values()].map(v => {
          const id = `${legendId}-${c.id}-${v.id}`;
          const b = el('input', { type: 'checkbox', id });
          b.checked = !!s.picked.get(c.id)?.has(v.id);
          b.addEventListener('change', () => {
            const set = s.picked.get(c.id) || new Set();
            if (b.checked) set.add(v.id); else set.delete(v.id);
            s.picked.set(c.id, set); s.touched = true; draw();
          });
          return el('span', { class: 'di-access-choice' }, [b, el('label', { for: id, text: v.label })]);
        });
        return el('fieldset', { class: 'di-access-cond' }, [el('legend', { text: c.label }), ...boxes]);
      });
      const tid = `${legendId}-text`;
      const area = el('textarea', { id: tid, rows: '3', spellcheck: 'true' });
      area.value = s.text;
      area.addEventListener('input', () => { s.text = area.value; draw(false); });
      const remove = state.length > 1 && el('button', { type: 'button', class: 'di-quiet', text: `Remove case ${i + 1}` });
      if (remove) remove.addEventListener('click', () => { state.splice(i, 1); draw(); casesBox.querySelector('textarea')?.focus(); });
      casesBox.append(el('fieldset', { class: 'di-access-case', 'aria-labelledby': legendId }, [
        el('legend', { id: legendId, text: state.length > 1 ? `Case ${i + 1}${i ? ' (if the cases above don’t match)' : ''}` : 'Who reads it' }),
        s.broken ? el('p', { class: 'di-error', text: `As written, “${s.selector}” can’t be read: tick the values it is for, or change it as text.` }) : null,
        s.kept.length ? el('p', { class: 'hint', text: `Also requires ${selectorText(s.kept)}, which this app doesn’t declare (kept as written).` }) : null,
        ...groups,
        el('div', { class: 'di-access-field' }, [el('label', { for: tid, text: 'They read' }), area]),
        remove]));
    });
    if (keep?.id) {
      const back = [...casesBox.querySelectorAll('[id]')].find(x => x.id === keep.id);
      if (back) {
        back.focus({ preventScroll: true });
        if (keep.ring) back.classList.add('di-ring');
        if (keep.sel) try { back.setSelectionRange(...keep.sel); } catch { /* not a text box */ }
      }
    }
  }
  const written = () => {
    const cases = state.map(s => ({ selector: selectorOf(s), text: s.text, options: s.options }));
    const other = otherOn.checked ? otherBox.value : null;
    if (kind === 'inline') {
      const values = {};
      if (passage?.kind === 'inline') for (const o of passage.options) values[o.key] = null;
      for (const c of cases) values[c.selector] = c.text;
      if (other != null) values.otherwise = other;
      return passage?.kind === 'inline' ? writeInline(values, passage) : writeNatural(values);
    }
    return writeBlock({ cases, otherwise: other, form: cases.length > 1 ? 'case' : passage?.kind === 'block' ? d.form : 'plain' });
  };
  const opened = passage ? passage.raw : null;
  const why = () => {
    if (!conds.length) return 'This app declares no access conditions.';
    if (state.some(s => !selectorOf(s))) return 'Tick at least one value for each case.';
    const keys = state.map(selectorOf);
    if (new Set(keys).size !== keys.length) return 'Two cases are for the same readers: the second would never be shown.';
    if (kind === 'inline' && [...state.map(s => s.text), otherOn.checked ? otherBox.value : ''].some(needsBlock)) return 'That wording is more than a phrase: choose Block.';
    if (state.length > 1 && kind === 'block' && !forms.has('case')) return 'This app doesn’t accept several cases in a block.';
    return '';
  };
  function draw(redrawCases = true) {
    if (redrawCases) drawCases();
    addCase.hidden = !conds.length || (kind === 'block' && !forms.has('case'));
    otherBox.disabled = !otherOn.checked;
    const w = written();
    out.textContent = w;
    explainOut.replaceChildren(...state.map((s, i) => {
      const terms = conds.filter(c => s.picked.get(c.id)?.size).map(c => ({ condition: c.id, conditionLabel: c.label, values: [...s.picked.get(c.id)], labels: [...s.picked.get(c.id)].map(v => c.values.get(v).label) }));
      return el('li', { text: explainAccess({ terms, next: i > 0 }) });
    }), otherOn.checked ? el('li', { text: explainAccess({ otherwise: true }) }) : el('li', { text: 'Readers no case matches read nothing here.' }));
    if (view) {
      try {
        const it = { kind, bad: false, options: [], cases: [] };
        if (kind === 'inline') it.options = state.map(s => ({ bound: boundOf(s), otherwise: false })).concat(otherOn.checked ? [{ otherwise: true, value: otherBox.value }] : []);
        else { it.cases = state.map(s => ({ bound: boundOf(s), part: { start: 0, end: 0 } })); it.otherwise = otherOn.checked ? { part: { start: 0, end: 0 } } : null; }
        if (state.every(s => boundOf(s).length)) explainOut.append(el('li', { class: 'di-access-now', text: `In the copy the preview control shows: ${explainMatch(it, view, cat)}` }));
      } catch { /* a view this dialog can't say: nothing */ }
    }
    problem.textContent = '';
    const same = opened != null && w === opened, blocked = why();
    if (same || blocked) { save.setAttribute('aria-disabled', 'true'); save.title = same ? 'Nothing changed yet' : blocked; }
    else { save.removeAttribute('aria-disabled'); save.removeAttribute('title'); }
  }
  const boundOf = s => conds.filter(c => s.picked.get(c.id)?.size).map(c => ({ condition: c.id, values: [...s.picked.get(c.id)] }));
  otherOn.addEventListener('change', () => draw(false));
  otherBox.addEventListener('input', () => draw(false));
  addCase.addEventListener('click', () => { state.push({ picked: new Map(), kept: [], text: '', options: [], selector: '', touched: true }); draw(); casesBox.lastElementChild?.querySelector('input')?.focus(); });
  const close = () => { dialog.close(); dialog.remove(); if (opener?.isConnected && opener !== document.body) opener.focus(); else editor.focus(); };
  const still = () => !passage || editor.getText().slice(passage.start, passage.end) === passage.raw;
  cancel.addEventListener('click', close);
  dialog.addEventListener('cancel', e => { e.preventDefault(); close(); });
  if (unwrap) unwrap.addEventListener('click', () => {
    if (!still()) { problem.textContent = 'The article changed while this was open. Cancel and try again.'; return; }
    dialog.close(); dialog.remove();
    const keep = d.otherwise ?? '';
    editor.replace(passage.start, passage.end, keep, [0, keep.length]);
    editor.announce(keep ? 'The otherwise wording is now ordinary text; every reader reads it.' : 'The passage is out.');
  });
  form.addEventListener('submit', e => {
    e.preventDefault();
    if (save.getAttribute('aria-disabled') === 'true') { problem.textContent = why() || 'Nothing changed yet.'; return; }
    if (!still()) { problem.textContent = 'The article changed while this was open. Cancel and try again.'; return; }
    let line = written();
    dialog.close(); dialog.remove();
    const a = passage ? passage.start : selA, b = passage ? passage.end : selB;
    if (!passage && kind === 'block') {
      const v = editor.getText();
      if (a > 0 && v[a - 1] !== '\n') line = '\n\n' + line;
      if (b < v.length && v[b] !== '\n') line += '\n\n';
    }
    editor.replace(a, b, line, [line.length, line.length]);
    editor.announce(passage ? 'Access passage saved.' : 'Access passage inserted.');
  });
  draw();
  dialog.showModal();
  (casesBox.querySelector('input') || otherOn).focus();
  return { dialog };
}

/**
 * Tools → Check what this copy reveals…: the findings, grouped by rule, each with Go to it, a one-click fix (where
 * one can be made), and Dismiss. Nothing is changed until the writer chooses.
 * @param {object} editor  { el, root, getText, replace(a, b, text, select), select(a, b), announce, focus }
 * @param {object} run
 * @param {() => { revision, findings, conceal }} run.check  The rules, on the text and the preview control.s values as they are now.
 * @param {() => string} run.revision  The revision now (accessRevision of the text and the preview control.s values).
 * @param {(revision) => Promise<Array>|null} [run.host]  The app's own findings for that revision (hostFindings'
 *   result), or null when the app has none.
 * @param {string} run.copyLabel  The copy, in words ("Audience: Reviewer · Medium: Web page").
 * @param {{ names: number, sites: number, terms: number }} run.known  How many identity terms the check knew.
 */
export function openRevealCheck(editor, run) {
  const { el } = editor, n = ++ids, opener = document.activeElement;
  const titleId = `di-reveal-${n}-title`;
  const dismissed = new Set();
  let hostState = { revision: null, findings: [], status: run.host ? 'asking' : 'none' };
  const list = el('div', { class: 'di-reveal-results' });
  const summary = el('p', { class: 'di-reveal-summary', role: 'status' });
  const hostNote = el('p', { class: 'hint', 'aria-live': 'polite' });
  const close = el('button', { type: 'button', class: 'di-primary', text: 'Close' });
  const head = el('p', { class: 'hint' });
  const dialog = el('dialog', { class: 'di-dialog di-reveal-check', 'aria-labelledby': titleId }, [
    el('h2', { id: titleId, text: 'Check what this copy reveals' }), head, summary, hostNote, list, el('div', { class: 'di-actions' }, [close])]);
  editor.root.append(dialog);
  const key = h => `${h.rule}:${h.text}:${h.start}`;
  async function askHost() {
    if (!run.host) return;
    const rev = run.revision();
    hostState = { revision: rev, findings: [], status: 'asking' };
    let got = [];
    try { got = (await run.host(rev)) || []; } catch (e) { if (hostState.revision === rev) hostState = { revision: rev, findings: [], status: 'failed', error: e?.message || String(e) }; draw(false); return; }
    // Bound to the revision it was asked for: if the text or the preview control changed meanwhile, it is stale and dropped.
    if (hostState.revision !== rev || run.revision() !== rev) return;
    hostState = { revision: rev, findings: got.filter(f => f.revision === rev), status: 'done' };
    draw(false);
  }
  function draw(focusAfter) {
    const now = run.check();
    if (run.host && hostState.revision !== now.revision) { askHost(); }
    const fromHost = hostState.revision === now.revision ? hostState.findings : [];
    const hits = [...now.findings, ...fromHost].filter(h => !dismissed.has(key(h)));
    const order = Object.keys(REVEAL_RULES);
    hits.sort((x, y) => order.indexOf(x.rule) - order.indexOf(y.rule) || x.start - y.start);
    const k = run.known;
    head.textContent = `For ${run.copyLabel()}. ${now.conceal.length ? `This copy conceals ${now.conceal.join(', ')}.` : 'This copy conceals nothing, so names aren’t looked for.'} ${now.conceal.includes('authors') ? `${k.names ? `Names: ${k.names}.` : 'No names given (front matter author or authors, or the app’s identity terms).'} ${k.sites ? `Sites: ${k.sites}.` : ''}` : ''} Rules only, no AI: each finding is a suggestion for you to confirm, and the copy is only as private as the place it is made keeps it.`.replace(/\s+/g, ' ');
    hostNote.textContent = hostState.status === 'asking' ? 'Asking the app for its own findings…' : hostState.status === 'failed' ? `The app’s own check didn’t answer (${hostState.error}).` : hostState.status === 'done' ? `The app’s own check found ${fromHost.length || 'nothing'}.` : '';
    list.replaceChildren();
    summary.textContent = hits.length ? `${hits.length} place${hits.length === 1 ? '' : 's'} where this copy may reveal more than it should.` : 'Nothing found by these rules. Read the copy yourself too: rules can’t see everything.';
    let group = null;
    for (const h of hits) {
      if (h.rule !== group) { group = h.rule; list.append(el('h3', { text: REVEAL_RULES[h.rule] || h.rule })); }
      const shown = h.text.length > 90 ? h.text.slice(0, 89) + '…' : h.text;
      const go = h.start >= 0 && el('button', { type: 'button', class: 'di-quiet', text: 'Go to it' });
      const fix = h.fix && el('button', { type: 'button', class: 'di-primary', text: h.fix.kind === 'spelling' ? 'Rewrite as {access …}' : h.fix.kind === 'wrap-block' ? 'Leave out of this copy' : 'Withhold in this copy' });
      const dismiss = el('button', { type: 'button', class: 'di-quiet', text: 'Dismiss' });
      const item = el('div', { class: 'di-reveal-hit', role: 'group', 'aria-label': `${REVEAL_RULES[h.rule] || h.rule}: ${shown || h.message}` },
        [shown ? el('code', { text: shown }) : null, el('p', { text: h.message }), el('div', { class: 'di-reveal-actions' }, [go, fix, dismiss].filter(Boolean))]);
      if (go) go.addEventListener('click', () => { dialog.close(); dialog.remove(); editor.select(h.start, h.end); editor.announce(`At ${shown || 'the place found'}.`); });
      dismiss.addEventListener('click', () => { dismissed.add(key(h)); editor.announce('Dismissed.'); draw(true); });
      if (fix) fix.addEventListener('click', () => {
        if (h.revision !== run.revision()) { editor.announce('The text changed since this was found. Checking again.'); draw(true); return; }
        const r = applyFix(editor.getText(), h);
        if (!r) { editor.announce('The text there changed. Checking again.'); draw(true); return; }
        editor.replace(h.fix.start, h.fix.end, r.text.slice(r.start, r.end), null);
        editor.announce(h.fix.kind === 'spelling' ? 'Rewritten as {access …}.' : 'Done: this copy now reads the neutral wording. Click its chip to change it; Undo takes it out.');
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

/**
 * A problem chip's dialog (Tidy view): what is wrong with an access marker, in a sentence, and its one-click fix where
 * there is one (`chip.fix`: the marker a typo most likely means, or "Add bob as an audience in this document"). Nothing
 * changes until the writer chooses the fix.
 * @param {object} editor  { el, root, announce, focus }
 * @param {object} chip  accessChips' chip, with `problem` and `fix`.
 * @param {{ apply: (fix) => string|void, edit: (() => void)|null }} act  Apply the fix (returns what to announce);
 *   open the passage in the Access dialog (null when the marker isn't part of one).
 */
export function openAccessFix(editor, chip, act) {
  const { el } = editor, n = ++ids, opener = document.activeElement;
  const titleId = `di-access-fix-${n}-title`;
  const fix = chip.fix && el('button', { type: 'button', class: 'di-primary', text: chip.fix.label });
  const edit = act.edit && el('button', { type: 'button', class: 'di-quiet', text: 'Change the passage…' });
  const cancel = el('button', { type: 'button', text: fix || edit ? 'Cancel' : 'Close' });
  const dialog = el('dialog', { class: 'di-dialog di-access-fix', 'aria-labelledby': titleId }, [
    el('h2', { id: titleId, text: 'Access problem' }),
    el('p', { class: 'di-access-fix-message', text: chip.problem }),
    chip.fix?.addValues ? el('p', { class: 'hint', text: 'The value goes in this document’s front matter (access:). It makes copies of this document only: it gives nobody access on the site’s server.' }) : null,
    el('div', { class: 'di-actions' }, [cancel, edit, fix].filter(Boolean))].filter(Boolean));
  editor.root.append(dialog);
  const close = refocus => { dialog.close(); dialog.remove(); if (refocus) { if (opener?.isConnected && opener !== document.body) opener.focus(); else editor.focus(); } };
  cancel.addEventListener('click', () => close(true));
  dialog.addEventListener('cancel', e => { e.preventDefault(); close(true); });
  if (edit) edit.addEventListener('click', () => { close(false); act.edit(); });
  if (fix) fix.addEventListener('click', () => {
    close(false);
    let said;
    try { said = act.apply(chip.fix); } catch (e) { editor.announce(`Not changed: ${e?.message || e}`); editor.focus(); return; }
    editor.announce(said || 'Fixed.');
    editor.focus();
  });
  dialog.showModal();
  (fix || edit || cancel).focus();
  return { dialog };
}
