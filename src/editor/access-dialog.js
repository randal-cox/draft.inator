// draft.inator: the Access dialogs. Insert → Access… (and a chip, or ⌘E, on a passage) lists the app's conditions
// and their values for each case, the wording each case reads, and what everyone else reads, and shows what it will
// write; it offers only the forms the app accepts (`forms`). Tools → Check what this copy reveals… lists what the
// copy the preview control shows may still reveal, each a suggestion the writer goes to, fixes in one click, or dismisses;
// the app's own findings are bound to the text and the preview control.s values they were made for, so stale ones are dropped.
// Built like the editor's other dialogs (a <dialog class="di-dialog"> in the editor, named by its heading), so the
// movable-dialog hook finds them; plain browser JavaScript, elements made with the editor's el(), no inline handlers.
import { describePassage, writeInline, writeNatural, writeBlock, needsBlock, accessCatalog, selectorText, explainMatch, findAccess } from './access.js';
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
  // When what it would write can't be saved: the last form that could be, or nothing, and why (never broken output).
  const outNote = el('p', { class: 'hint di-access-out-note', hidden: true });
  // Why Save can't save, next to it, in plain words naming the case; a link to that case where there is one.
  const whyId = `di-access-${n}-why`;
  const whyEl = el('p', { class: 'di-access-why', id: whyId, role: 'status' });
  const explainOut = el('ul', { class: 'di-access-explain' });
  const problem = el('p', { class: 'di-error', role: 'alert' });
  const addCase = el('button', { type: 'button', class: 'di-quiet', text: 'Add a case' });
  const cancel = el('button', { type: 'button', class: 'di-quiet', text: 'Cancel' });
  const unwrap = passage && el('button', { type: 'button', class: 'di-quiet', text: 'Take the passage out', title: 'Take the passage out, leaving the otherwise wording (or nothing) as ordinary text' });
  const save = el('button', { type: 'submit', class: 'di-primary', text: passage ? 'Save' : 'Insert', 'aria-describedby': whyId });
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
  // A passage whose markers are neither all inside one paragraph nor each on a line of its own (`mixed`): its problem,
  // and its fixes, first. Save writes it as a block too.
  const mixed = passage?.mixed || null;
  const mixedFixes = (mixed?.fixes || []).map((f, k) => {
    const b = el('button', { type: 'button', class: k ? 'di-quiet' : 'di-primary', text: f.label });
    b.addEventListener('click', () => {
      if (editor.getText().slice(f.start, f.end) !== f.was) { problem.textContent = 'The article changed while this was open. Cancel and try again.'; return; }
      dialog.close(); dialog.remove();
      const lead = f.replace.length - f.replace.trimStart().length;
      editor.replace(f.start, f.end, f.replace, [lead, lead]);
      editor.announce(f.form === 'close' ? 'Added {access end}: the passage ends after this paragraph.' : f.form === 'block' ? 'Each marker is now on a line of its own: the passage is a block.' : 'The passage is now one paragraph: it is inline.');
    });
    return b;
  });
  const mixedBox = mixed && el('div', { class: 'di-access-mixed', role: 'group', 'aria-label': 'Problem' }, [
    el('p', { class: 'di-error', text: mixed.message }),
    mixedFixes.length ? el('div', { class: 'di-actions di-access-mixed-fixes' }, mixedFixes) : null].filter(Boolean));
  const form = el('form', { method: 'dialog' }, [
    el('h2', { id: titleId, text: passage ? 'Access passage' : 'Insert access passage' }),
    mixedBox,
    el('p', { class: 'hint', text: intro }),
    kindRow.childNodes.length > 1 ? kindRow : null,
    bareBox && el('div', { class: 'di-access-choice' }, [bareBox, el('label', { for: bareBox.id, text: `Write ${cat.conditions.get(cat.defaultCondition).label.toLowerCase()} values bare ({access ${[...cat.conditions.get(cat.defaultCondition).values.keys()][0] || 'value'}})` })]),
    casesBox, addCase,
    el('div', { class: 'di-access-choice' }, [otherOn, el('label', { for: otherOnId, text: 'Something for everyone else (otherwise)' })]),
    el('div', { class: 'di-access-field' }, [el('label', { for: otherId, text: 'Everyone else reads' }), otherBox, el('p', { class: 'hint', id: otherId + '-hint', text: 'Leave the box unticked for nothing at all.' })]),
    el('h3', { text: 'What it writes' }), out, outNote, explainOut, problem,
    el('div', { class: 'di-actions' }, [unwrap, whyEl, cancel, save].filter(Boolean))]);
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
  // Each case's controls, for marking the one a problem is in (markCases).
  let caseEls = [];
  function drawCases() {
    caseEls = [];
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
      // The case's problem (markCases): focusable, so Save and the reason beside it can take focus to it.
      const err = el('p', { class: 'di-error di-access-case-error', id: `${legendId}-error`, tabindex: '-1', hidden: true });
      const fs = el('fieldset', { class: 'di-access-case', 'aria-labelledby': legendId }, [
        el('legend', { id: legendId, text: state.length > 1 ? `Case ${i + 1}${i ? ' (if the cases above don’t match)' : ''}` : 'Who reads it' }),
        err,
        s.kept.length ? el('p', { class: 'hint', text: `Also requires ${selectorText(s.kept)}, which this app doesn’t declare (kept as written).` }) : null,
        ...groups,
        el('div', { class: 'di-access-field' }, [el('label', { for: tid, text: 'They read' }), area]),
        remove]);
      casesBox.append(fs);
      caseEls.push({ fs, err, boxes: [...fs.querySelectorAll('input[type=checkbox]')], area });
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
  // Everything that stops a save, in plain words, each naming its case (`at`: the case's index) and the control it is
  // about (`on`: 'values', 'text', or 'other'). The first is said beside Save.
  const caseName = i => state.length > 1 ? `Case ${i + 1}` : 'The passage';
  const termsOf = s => new Map(conds.filter(c => s.picked.get(c.id)?.size).map(c => [c.id, s.picked.get(c.id)]));
  function issues() {
    if (!conds.length) return [{ msg: 'This app declares no access conditions.' }];
    const found = [];
    state.forEach((s, i) => {
      if (s.broken && !s.touched) found.push({ at: i, on: 'values', msg: `${caseName(i)}: as written, “${s.selector}” can’t be read. Tick the values it is for, or change it as text.` });
      else if (!selectorOf(s)) found.push({ at: i, on: 'values', msg: `${caseName(i)} needs at least one value ticked.` });
    });
    // A case for readers an earlier case already takes is never shown: the same values, or fewer of them.
    const keys = state.map(selectorOf);
    state.forEach((s, j) => {
      if (!keys[j] || found.some(f => f.at === j)) return;
      for (let i = 0; i < j; i++) {
        if (!keys[i]) continue;
        if (keys[i] === keys[j]) { found.push({ at: j, on: 'values', msg: `Case ${j + 1} is for the same readers as case ${i + 1}, so it would never be shown: tick other values, or remove it.` }); return; }
        const a = state[i], ti = termsOf(a), tj = termsOf(s);
        if (a.kept.length || s.kept.length || a.broken || s.broken || !ti.size) continue;
        if ([...ti].every(([c, vs]) => tj.has(c) && [...tj.get(c)].every(v => vs.has(v)))) {
          found.push({ at: j, on: 'values', msg: `Case ${j + 1} would never be shown: every reader it is for already reads case ${i + 1}. Tick other values, or remove it.` });
          return;
        }
      }
    });
    if (state.length > 1 && kind === 'block' && !forms.has('case')) found.push({ msg: 'This app doesn’t accept several cases in a block: remove all but one.' });
    const other = otherOn.checked ? otherBox.value : '';
    if (!state.some(s => s.text.trim()) && !other.trim()) found.push({ at: 0, on: 'text', msg: `The passage has no wording: type what ${state.length > 1 ? 'case 1’s readers' : 'they'} read${otherOn.checked ? ', or what everyone else reads' : ''}.` });
    if (kind === 'inline') {
      const fix = forms.has('block') && !(passage && passage.kind === 'inline') ? 'choose Block' : 'keep it to a phrase, or change it as text';
      state.forEach((s, i) => { if (needsBlock(s.text)) found.push({ at: i, on: 'text', msg: `${caseName(i)}’s wording is more than a phrase (paragraphs, a heading, or a list): ${fix}.` }); });
      if (needsBlock(other)) found.push({ on: 'other', msg: `The otherwise wording is more than a phrase (paragraphs, a heading, or a list): ${fix}.` });
    }
    // Last, what it would write must read back as one passage without a problem of its grammar (a wording that holds a
    // marker of its own, say). Values the app doesn't declare were already there, kept as written: not this dialog's.
    if (!found.length) {
      const GRAMMAR = new Set(['syntax', 'reserved', 'order', 'orphan', 'unclosed', 'nested', 'near-miss', 'earlier-spelling', 'inside-marker', 'duplicate']);
      let back = null;
      try { back = findAccess(written(), host); } catch (e) { found.push({ msg: `What it would write can’t be read: ${e.message}` }); }
      const bad = back && back.problems.find(p => GRAMMAR.has(p.code));
      if (bad) found.push({ msg: `What it would write can’t be read back: ${String(bad.message).replace(/\s*Rewrite it as [\s\S]*$/, '')} Check the wording for braces or {access …} markers.` });
      else if (back && back.items.length !== 1) found.push({ msg: 'What it would write doesn’t read back as one passage. Check the wording for {access …} markers.' });
    }
    return found;
  }
  // Each case's own problems shown in it, its controls marked (aria-invalid) and described by the message.
  function markCases(found) {
    caseEls.forEach((c, i) => {
      const mine = found.filter(f => f.at === i);
      c.err.textContent = mine.map(f => f.msg).join(' ');
      c.err.hidden = !mine.length;
      c.fs.classList.toggle('di-access-invalid', mine.length > 0);
      const mark = (nodes, on) => nodes.forEach(x => {
        if (on) { x.setAttribute('aria-invalid', 'true'); x.setAttribute('aria-describedby', c.err.id); }
        else { x.removeAttribute('aria-invalid'); x.removeAttribute('aria-describedby'); }
      });
      mark(c.boxes, mine.some(f => f.on === 'values'));
      mark([c.area], mine.some(f => f.on === 'text'));
    });
    const other = found.find(f => f.on === 'other');
    if (other) otherBox.setAttribute('aria-invalid', 'true'); else otherBox.removeAttribute('aria-invalid');
    otherBox.setAttribute('aria-describedby', otherId + '-hint' + (other ? ' ' + whyId : ''));
  }
  // Focus where a problem is: its case's message (focusable), or the otherwise box.
  const goTo = f => {
    if (f && Number.isInteger(f.at) && caseEls[f.at]) { const m = caseEls[f.at].err; m.focus(); m.scrollIntoView?.({ block: 'nearest' }); }
    else if (f?.on === 'other') otherBox.focus();
  };
  let lastGood = passage ? passage.raw : null, draws = 0;
  function draw(redrawCases = true) {
    if (redrawCases) drawCases();
    addCase.hidden = !conds.length || (kind === 'block' && !forms.has('case'));
    otherBox.disabled = !otherOn.checked;
    const found = issues(), w = found.length ? null : written();
    if (w != null) lastGood = w;
    // Never broken output: the last form that could be written, or nothing, and why.
    out.textContent = w ?? lastGood ?? '';
    out.hidden = w == null && lastGood == null;
    outNote.hidden = !found.length;
    outNote.textContent = !found.length ? '' : lastGood != null ? `The last form that could be written. Not yet: ${found[0].msg}` : `Nothing to write yet: ${found[0].msg}`;
    // A fresh Insert dialog isn't marked wrong before anything is done in it (the reason beside Save says it).
    markCases(draws++ || passage ? found : found.filter(f => !Number.isInteger(f.at)));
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
    const same = opened != null && w === opened, first = found[0];
    if (same || first) save.setAttribute('aria-disabled', 'true'); else save.removeAttribute('aria-disabled');
    save.removeAttribute('title');
    // The reason beside Save: a link to the case it names (or the otherwise box), else plain words.
    whyEl.classList.toggle('di-access-why-quiet', !first);
    if (first && (Number.isInteger(first.at) || first.on === 'other')) {
      const go = el('button', { type: 'button', class: 'di-link-button', text: first.msg, title: Number.isInteger(first.at) && state.length > 1 ? `Go to case ${first.at + 1}` : 'Go to it' });
      go.addEventListener('click', () => goTo(first));
      whyEl.replaceChildren(go);
    } else whyEl.textContent = first ? first.msg : same ? 'Nothing changed yet.' : '';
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
    if (save.getAttribute('aria-disabled') === 'true') {
      const first = issues()[0];
      // Focus goes to the problem (its case's message); one with no place is said beside Save already.
      if (first && (Number.isInteger(first.at) || first.on === 'other')) goTo(first);
      else whyEl.querySelector('button')?.focus();
      editor.announce?.(first ? first.msg : 'Nothing changed yet.');
      return;
    }
    if (!still()) { problem.textContent = 'The article changed while this was open. Cancel and try again.'; return; }
    let line = written();
    dialog.close(); dialog.remove();
    const a = passage ? passage.start : selA, b = passage ? passage.end : selB;
    if ((!passage || passage.mixed) && kind === 'block') {
      const v = editor.getText();
      if (a > 0 && v[a - 1] !== '\n') line = '\n\n' + line;
      if (b < v.length && v[b] !== '\n') line += '\n\n';
    }
    editor.replace(a, b, line, [line.length, line.length]);
    editor.announce(passage ? 'Access passage saved.' : 'Access passage inserted.');
  });
  draw();
  dialog.showModal();
  (mixedFixes[0] || casesBox.querySelector('input') || otherOn).focus();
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
  // Every fix (a passage of mixed form has two: each marker on a line of its own, and, where it can be, one paragraph);
  // the first is the primary one.
  const fixes = (chip.fixes?.length ? chip.fixes : chip.fix ? [chip.fix] : []).map((f, k) => ({ f, b: el('button', { type: 'button', class: k ? 'di-quiet' : 'di-primary', text: f.label }) }));
  const fix = fixes[0]?.b || null;
  const edit = act.edit && el('button', { type: 'button', class: 'di-quiet', text: 'Change the passage…' });
  const cancel = el('button', { type: 'button', text: fix || edit ? 'Cancel' : 'Close' });
  const dialog = el('dialog', { class: 'di-dialog di-access-fix', 'aria-labelledby': titleId }, [
    el('h2', { id: titleId, text: 'Access problem' }),
    el('p', { class: 'di-access-fix-message', text: chip.problem }),
    chip.fix?.addValues ? el('p', { class: 'hint', text: 'The value goes in this document’s front matter (access:). It makes copies of this document only: it gives nobody access on the site’s server.' }) : null,
    el('div', { class: 'di-actions' }, [cancel, edit, ...fixes.slice(1).map(x => x.b), fix].filter(Boolean))].filter(Boolean));
  editor.root.append(dialog);
  const close = refocus => { dialog.close(); dialog.remove(); if (refocus) { if (opener?.isConnected && opener !== document.body) opener.focus(); else editor.focus(); } };
  cancel.addEventListener('click', () => close(true));
  dialog.addEventListener('cancel', e => { e.preventDefault(); close(true); });
  if (edit) edit.addEventListener('click', () => { close(false); act.edit(); });
  for (const { f, b } of fixes) b.addEventListener('click', () => {
    close(false);
    let said;
    try { said = act.apply(f); } catch (e) { editor.announce(`Not changed: ${e?.message || e}`); editor.focus(); return; }
    editor.announce(said || 'Fixed.');
    editor.focus();
  });
  dialog.showModal();
  (fix || edit || cancel).focus();
  return { dialog };
}
