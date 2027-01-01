// draft.inator: Tools → Check anonymity…, one place at a time (Randal, 31 Dec 2026: "It should feel like I am just
// CRANKING through this stuff"). Each place is shown in its sentence with what the copy's readers will read instead,
// filled in: Enter fixes it and goes on, O marks it OK, S skips it, and a name found many times can be done in one
// press. What is left stays in red boxes, with how far along it is; what is done folds away, where each can be taken
// back or looked at again. Save (⌘S, at any time) keeps it all, and once nothing is left Enter is Save; Cancel puts everything back as it was. Nothing changes until the writer chooses (CLAUDE.md: nothing guessed silently). What is found, and what a fix writes, is anonymity.js.
// A <dialog class="di-dialog"> like the editor's others, so it can be moved; no inline handlers.
import { isSensitive } from './sensitive.js';
import { RULE_NAMES, mustFix, around, suggested, withWords, fixAll, follow, locateEdit, span, undoLog } from './anonymity.js';

let ids = 0;
// The keys as the writer's own keyboard has them.
const MAC = /Mac|iPhone|iPad/.test(globalThis.navigator?.platform || '');
const ENTER = MAC ? 'Return' : 'Enter', SHIFT = MAC ? '⇧ ' : 'Shift+', SAVE_KEY = MAC ? '⌘S' : 'Ctrl+S';
const count = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const short = (t, n = 70) => { t = String(t ?? '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t; };
// A place's words for a list: a heading without its #, a link's words alone.
const label = f => short(String(f.text || f.message).replace(/^#+\s*/, '').replace(/\[([^\]]+)\]\([^)\s]*\)/g, '$1'));

/**
 * What a run remembers while its dialog is closed to look at the text: what was fixed and skipped, and the place.
 * `start`: how things were when it began ({ text, oks, fixed }), for Cancel; null once saved. `log`: each change made
 * since, with what was typed in between, and `after`: the text after the last of them.
 */
export const newRun = () => ({ copy: null, at: null, skipped: new Set(), fixed: [], open: {}, start: null, log: [], after: null });

/**
 * @param {object} editor  { el, root, getText, replace(a, b, text, select), select(a, b), announce, focus }
 * @param {object} run
 * @param {Array<{ id, label }>} run.copies  The copies that hide the writers (anonymityCopies); empty: the one previewed.
 * @param {(copy) => { findings, unnamed, hides }} run.check  checkCopy on the text as it is now.
 * @param {boolean} run.conditions  The app has access conditions, so the page has copies.
 * @param {boolean} run.sensitive  The app gives names and topics to keep private: findings that isSensitive, in every
 *   copy, whose fix changes the words for everyone.
 * @param {() => boolean} run.listFailed  That list couldn't be read.
 * @param {(copy) => Promise<Array>} [run.host]  The app's own findings for that copy, with ids.
 * @param {() => object} run.oks  What is marked OK (readOks).
 * @param {(findings, on: boolean, copy) => { error? }} run.setOk  Mark or unmark.
 * @param {(oks) => void} run.putOks  Put what was marked OK back as it was (Cancel).
 * @param {() => string} run.viewLabel  The copy previewed, in words.
 * @param {boolean} run.canFix  False where the writer may only comment.
 * @param {object} run.state  newRun(), kept by the editor between openings.
 * @param {(finding, back: () => void) => void} run.show  Go to a place in the text, with a way back.
 */
export function openAnonymity(editor, run) {
  const { el } = editor, n = ++ids, opener = document.activeElement, st = run.state;
  const id = s => `di-anon-${n}-${s}`;
  const key = (b, k, keys) => { b.append(el('kbd', { 'aria-hidden': 'true', text: k })); b.setAttribute('aria-keyshortcuts', keys); return b; };
  const head = el('p', { id: id('head'), class: 'di-anon-head' });
  const card = el('div', { class: 'di-anon-card' });
  const said = el('p', { class: 'di-sr', role: 'status' });
  const hostNote = el('p', { class: 'hint', 'aria-live': 'polite' });
  const folds = el('div', { class: 'di-anon-folds' });
  const cancel = el('button', { type: 'button', class: 'di-quiet', text: 'Cancel', title: 'Undo everything done here since it opened' });
  const save = key(el('button', { type: 'button', class: 'di-quiet di-anon-save', title: 'Keep what was done here' }, ['Save ']), SAVE_KEY, MAC ? 'Meta+S' : 'Control+S');
  const midway = el('p', { class: 'hint di-anon-midway', text: 'You can save now. What’s left is found again next time.', hidden: true });
  const keepNote = el('p', { class: 'di-anon-keep', role: 'status' });
  // Said for as long as a private name or topic replaced here stands: this page's older versions are not this page.
  const oldNote = el('p', { class: 'hint di-anon-old', role: 'status' });
  const barLabel = el('p', { class: 'di-anon-count' }), bar = el('progress', { class: 'di-anon-bar', 'aria-label': 'Checked so far' });
  const progress = el('div', { class: 'di-anon-progress' }, [barLabel, bar]);
  const todo = el('div', { class: 'di-anon-todo' });
  const pick = run.copies.length > 1 ? el('select', { id: id('copy') }, run.copies.map(c => el('option', { value: c.id, text: c.label }))) : null;
  const dialog = el('dialog', { class: 'di-dialog di-anon', 'aria-labelledby': id('title'), 'aria-describedby': id('head') }, [
    el('h2', { id: id('title'), text: 'Check anonymity' }),
    pick && el('p', { class: 'di-anon-pick' }, [el('label', { for: pick.id, text: 'Copy' }), pick]),
    head, progress, card, said, hostNote, todo, folds, oldNote, keepNote, el('div', { class: 'di-actions' }, [midway, cancel, save])].filter(Boolean));
  editor.root.append(dialog);

  let copy = run.copies.find(c => c.id === st.copy) || run.copies[0] || null;
  let host = { text: null, copy: null, list: [], status: run.host ? 'asking' : 'none' };
  let last = null;      // what ⌘Z takes back: { undo, said }
  let now = null;       // the place shown
  const say = t => { said.textContent = t; };
  // What the writer typed since the last thing done here (Show in text, or between runs): the places of the fixes after
  // it move with it, and Cancel leaves it be.
  function sync() {
    const text = editor.getText(), d = st.after == null ? null : span(st.after, text);
    st.after = text;
    if (!d) return;
    const typed = { typed: true, a: d.a, end: d.end, by: d.words.length - (d.end - d.a) };
    for (const x of st.fixed) for (const e of x.edits) if (e.start >= typed.end) e.start += typed.by;
    if (st.start) st.log.push(typed);
  }
  sync();
  if (!st.start) Object.assign(st, { start: { text: editor.getText(), oks: structuredClone(run.oks()), fixed: structuredClone(st.fixed) }, log: [] });
  const okText = o => JSON.stringify(o), changed = () => st.log.some(x => !x.typed) || okText(run.oks()) !== okText(st.start.oks);
  // Every change to the text goes through here, so that Cancel can take all of them back.
  function write(start, end, words, edits) {
    editor.replace(start, end, words, null);
    st.log.push(...edits); st.after = editor.getText();
  }
  const fresh = () => host.text === editor.getText() && host.copy === copy?.id;

  async function askHost() {
    const text = editor.getText(), was = copy;
    host = { text, copy: was?.id, list: [], status: 'asking' };
    const mine = host;
    try { mine.list = (await run.host(was)) || []; mine.status = 'done'; } catch (e) { mine.status = 'failed'; mine.error = e?.message || String(e); }
    // An answer for a text or a copy that has changed since is dropped. The card being read stays as it is.
    if (host === mine && fresh() && dialog.open) draw({ keep: true });
  }

  function gather() {
    const r = run.check(copy), oks = run.oks();
    const all = [...r.findings, ...(fresh() ? host.list : [])];
    const isOk = f => !mustFix(f) && Object.prototype.hasOwnProperty.call(oks, f.id);
    return { ...r, all, ok: all.filter(isOk), skipped: all.filter(f => !isOk(f) && st.skipped.has(f.id)), left: all.filter(f => !isOk(f) && !st.skipped.has(f.id)) };
  }
  // The next place: the one shown before if it is still left, else the first left after it, else the first.
  function next(left) {
    if (!left.length) return null;
    const same = left.find(f => f.id === st.at?.id);
    if (same) return same;
    const order = Object.keys(RULE_NAMES), rank = f => order.indexOf(f.rule);
    return (st.at && left.find(f => rank(f) > rank(st.at) || (f.rule === st.at.rule && f.start >= st.at.start))) || left[0];
  }
  // The same words found elsewhere, with the same kind of fix: done together.
  // A name that is an ordinary word too ("Will") is always done one place at a time.
  const alike = (f, left) => (f.careful ? [f] : left).filter(x => x.rule === f.rule && x.text === f.text && !x.careful === !f.careful && !!x.fix === !!f.fix && !!x.here === !!f.here);

  function draw({ keep = false, focus = false } = {}) {
    if (run.host && !fresh()) askHost();
    const g = gather(), was = now, had = card.contains(document.activeElement);
    now = next(g.left);
    st.at = now || st.at; st.copy = copy?.id || null;
    const every = run.sensitive ? 'Names and topics the app asks to keep private come first, in every copy: fixing one changes the words for everyone. ' : '';
    head.textContent = !run.conditions ? 'Names and topics the app asks to keep private. Fixing one changes the words for everyone.'
      : copy ? `${every}${every ? 'Then the' : 'The'} ${copy.label} copy: anything that could show who wrote it.`
      : `${every}${every ? 'Then the' : 'The'} copy you are previewing (${run.viewLabel()}): access passages that can’t be read, and references that lead nowhere. It isn’t meant to hide the writers, so ${every ? 'their names' : 'names'} aren’t looked for.`;
    hostNote.textContent = (run.listFailed?.() ? 'The app’s list of names and topics to keep private couldn’t be read, so they weren’t looked for. ' : '') + (host.status === 'asking' ? 'Asking the app for its own findings…' : host.status === 'failed' ? `The app’s own check didn’t answer (${host.error}).` : '');
    // Words being typed aren't thrown away when the app's findings come in.
    if (!(keep && was && now && was.id === now.id)) drawCard(g);
    else card.querySelector('.di-anon-pos')?.replaceChildren(...position(g));
    drawProgress(g); drawTodo(g); drawFolds(g);
    oldNote.textContent = replaced() ? OLD : '';
    keepNote.textContent = '';
    // Drawn again under the focus (the app's findings came in): the keys go on working.
    if (focus || (had && !card.contains(document.activeElement))) focusCard();
  }
  const position = g => { const n = alike(now, g.left).length; return [el('b', { text: RULE_NAMES[now.rule] || now.rule }), n > 1 ? ` · ${n} places with these words` : '']; };
  // Fixes still in the text: one the writer has since rewritten, or undone there, isn't counted.
  const standing = () => { const t = editor.getText(); return st.fixed.filter(x => x.edits.some(e => locateEdit(t, e) >= 0)); };
  const OLD = 'Changed for everyone from here on. Earlier versions of this page may still hold the old words.';
  const replaced = () => standing().some(isSensitive);
  function drawProgress(g) {
    const done = standing().reduce((s, x) => s + x.edits.length, 0) + g.ok.length, left = g.left.length + g.skipped.length;
    progress.hidden = !(done + left);
    barLabel.textContent = left ? `${done} of ${done + left} done · ${left} left` : `All ${done} done`;
    bar.max = done + left || 1; bar.value = done;
    card.classList.toggle('di-anon-open', !!now);
    midway.hidden = !(left && done);
    save.querySelector('kbd').textContent = left ? SAVE_KEY : ENTER;   // with nothing left, the focus is on it
    for (const [c, on] of [['di-primary', !left && done > 0], ['di-quiet', left || !done]]) save.classList.toggle(c, !!on);
  }
  // What else is left, each its own red box, the same words together: click one to do it now. Skipped ones stay here.
  function drawTodo(g) {
    const mine = now ? new Set(alike(now, g.left)) : new Set(), rows = [];
    const rest = g.all.filter(f => !mine.has(f) && (g.left.includes(f) || g.skipped.includes(f)));
    while (rest.length) {
      const f = rest[0], group = alike(f, rest), skipped = group.filter(x => g.skipped.includes(x)).length;
      for (const x of group) rest.splice(rest.indexOf(x), 1);
      const b = el('button', { type: 'button', class: 'di-anon-row' }, [el('b', { text: label(f) }), ' ',
        el('span', { text: [RULE_NAMES[f.rule] || f.rule, group.length > 1 && `${group.length} places`, skipped && (skipped === group.length ? 'skipped' : `${skipped} skipped`)].filter(Boolean).join(' · ') })]);
      b.addEventListener('click', () => { for (const x of group) st.skipped.delete(x.id); st.at = f; last = null; draw({ focus: true }); });
      rows.push(el('li', {}, [b]));
    }
    const top = todo.querySelector('ul')?.scrollTop || 0;
    todo.replaceChildren(...(rows.length ? [el('h3', { id: id('todo'), text: now ? 'Also to check' : 'Still to check' }), el('ul', { 'aria-labelledby': id('todo') }, rows)] : []));
    if (rows.length) todo.querySelector('ul').scrollTop = top;
  }

  function drawCard(g) {
    if (!now) {
      const parts = [];
      if (g.unnamed) parts.push(el('p', { class: 'di-anon-alert', text: 'No writer’s name is known, so names weren’t looked for. Fill in the page’s author, then check again.' }));
      const doneText = g.skipped.length ? `${count(g.skipped.length, 'place')} skipped.` : g.unnamed ? 'Nothing else to check.' : run.listFailed?.() ? 'Nothing else found.' : copy || run.sensitive ? 'Nothing left to check.' : 'Nothing found.';
      parts.push(el('p', { class: 'di-anon-done' + (g.skipped.length || g.unnamed ? '' : ' di-anon-clear'), id: id('done') }, [g.skipped.length || g.unnamed || run.listFailed?.() ? null : copy || run.sensitive ? el('span', { 'aria-hidden': 'true', text: '✓ ' }) : null, doneText].filter(Boolean)));
      if (g.skipped.length) {
        const again = el('button', { type: 'button', class: 'di-primary', text: 'Go through them' });
        again.addEventListener('click', () => { st.skipped.clear(); st.at = null; draw({ focus: true }); });
        parts.push(el('div', { class: 'di-anon-actions' }, [again]));
      } else if (!copy && run.sensitive) parts.push(el('p', { class: 'hint', text: 'Give the page one last read yourself: this finds only the words on the app’s list, not a nickname or a hint.' }));
      else if (copy && !g.unnamed) parts.push(el('p', { class: 'hint', text: 'Give that copy one last read yourself: this can’t catch everything, such as a hint only a colleague would get.' }));
      card.replaceChildren(...parts);
      return;
    }
    const f = now, group = alike(f, g.left), many = group.length, put = suggested(f);
    const forAll = isSensitive(f), canFix = run.canFix && !!f.fix, ctx = around(editor.getText(), f), kind = f.fix?.kind;
    const quote = el('blockquote', { class: 'di-anon-quote' }, f.start >= 0 ? [ctx.before, el('mark', { text: kind === 'wrap-block' ? short(f.text, 220) : f.text }), ctx.after] : [f.text || f.message]);
    const why = el('p', { id: id('why'), class: 'hint', text: (f.here ? `In the copy you are previewing (${run.viewLabel()}). ` : '') + f.message });
    const input = canFix && put != null ? el('input', { type: 'text', id: id('put'), autocomplete: 'off', placeholder: 'nothing: left out' }) : null;
    if (input) input.value = put;
    const field = input && el('div', { class: 'di-anon-field' }, [el('label', { for: input.id, text: forAll ? 'Everyone reads' : `${copy ? copy.label : 'This copy'} reads` }), input,
      el('span', { class: 'hint', text: forAll ? 'This changes the words themselves, for everyone, in every copy.' : 'Everyone else reads what’s there now.' })]);
    const btn = (text, cls, k, keys, act) => { const b = key(el('button', { type: 'button', class: cls }, [text + ' ']), k, keys); b.addEventListener('click', act); return b; };
    const words = () => (input ? input.value : null);
    const fix = canFix && btn(kind === 'spelling' ? 'Rewrite it' : kind === 'unlink' ? 'Remove the link' : 'Fix it', 'di-primary', ENTER, 'Enter', () => doFix([f], words()));
    // Always there, for one place too: the buttons keep their places, and Shift+Enter goes all the way (Randal, 1 Jan 2027).
    const fixMany = canFix && btn(kind === 'unlink' ? `Remove all ${many} link${many > 1 ? 's' : ''}` : `Fix all ${many}`, 'di-quiet', SHIFT + ENTER, 'Shift+Enter', () => doFix(group, words()));
    const ok = !mustFix(f) && btn('It’s OK', 'di-quiet', 'O', 'O', () => doOk([f]));
    const okMany = !mustFix(f) && btn(`OK all ${many}`, 'di-quiet', SHIFT + 'O', 'Shift+O', () => doOk(group));
    const skip = btn('Skip', 'di-quiet', 'S', 'S', () => { st.skipped.add(f.id); last = { undo: () => { st.skipped.delete(f.id); st.at = f; }, said: 'Back to the one skipped.' }; draw({ focus: true }); say('Skipped.'); });
    const go = f.start >= 0 && btn('Show in text', canFix ? 'di-quiet' : 'di-primary', 'T', 'T', () => { shut(); run.show(f); });
    input?.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); if (!e.repeat) (e.shiftKey ? fixMany : fix).click(); } });
    card.replaceChildren(...[el('p', { class: 'di-anon-pos', id: id('pos') }, position(g)), quote, why, field,
      el('div', { class: 'di-anon-actions', role: 'group', 'aria-describedby': `${id('pos')} ${id('why')}` },
        [[fix, fixMany], [ok, okMany], [skip, go]].map(x => x.filter(Boolean)).filter(x => x.length).map(x => el('div', { class: 'di-anon-set' }, x)))].filter(Boolean));
  }
  // Enter goes on: on Fix it, or, where there is no fix, on Show in text (never on It's OK, so a run of Enters can
  // not wave through something unread). With nothing left, on Save: the same key finishes (Randal, 1 Jan 2027).
  function focusCard() {
    if (now) save.removeAttribute('aria-describedby'); else save.setAttribute('aria-describedby', id('done'));
    (card.querySelector('.di-primary') || card.querySelector('.di-anon-actions [aria-keyshortcuts=S]') || card.querySelector('.di-anon-actions button') || save).focus();
  }

  function doFix(list, words) {
    sync();
    const text = editor.getText();
    const r = fixAll(text, words == null ? list : list.map(f => withWords(f, words, text)));
    if (!r) { draw({ focus: true }); say('The text there changed. Checked again.'); return; }
    const unlink = list[0].fix.kind === 'unlink';
    const item = { unlink, label: label(list[0]), words: words == null ? null : String(words).trim(), edits: r.edits, rule: list[0].rule };
    // Earlier fixes move with the text.
    for (const x of st.fixed) for (const e of x.edits) for (const n of r.edits) follow(e, n);
    write(r.start, r.end, r.replace, r.edits.map(e => ({ ...e })));
    st.fixed.push(item);
    last = { undo: () => takeBack(item), said: 'Taken back.' };
    draw({ focus: true });
    say(`${unlink ? 'Link removed' : 'Fixed'}${list.length > 1 ? ` ${count(list.length, 'place')}` : ''}${isSensitive(item) ? ', for everyone' : ''}. ${leftText()}`);
  }
  const leftText = () => { const k = gather().left.length; return k ? `${k} left.` : 'Nothing left to check.'; };
  // Put a fix's words back as they were: each place where the fix still is. Says how many could not be.
  function takeBack(item) {
    let missed = 0;
    sync();
    for (const e of [...item.edits].sort((a, b) => b.start - a.start)) {
      const at = locateEdit(editor.getText(), e);
      if (at < 0) { missed++; continue; }
      write(at, at + e.now.length, e.was, [{ start: at, now: e.was, was: e.now }]);
      for (const x of st.fixed) if (x !== item) for (const y of x.edits) follow(y, { start: at, was: e.now, now: e.was, inner: e.inner ? 1 : 0 });
    }
    st.fixed.splice(st.fixed.indexOf(item), 1); st.at = null;
    return missed;
  }
  function doOk(list) {
    const r = run.setOk(list, true, copy);
    if (r?.error) { say(`Not kept: ${r.error}`); return; }
    last = { undo: () => { run.setOk(list, false, copy); st.at = list[0]; }, said: 'No longer marked OK.' };
    draw({ focus: true });
    say(`Marked OK. ${leftText()}`);
  }

  // The words after a place, to tell two of the same apart; not a lone full stop.
  const context = f => { const a = short(around(editor.getText(), f, 40).after, 40); return /\p{L}{2}/u.test(a) ? a : ''; };
  function drawFolds(g) {
    const row = (words, note, does, name, act) => {
      const b = el('button', { type: 'button', class: 'di-quiet', text: does, 'aria-label': name });
      b.addEventListener('click', act);
      return el('li', {}, [el('span', { class: 'di-anon-what' }, [el('b', { text: words }), note ? ` ${note}` : ''].filter(Boolean)), b]);
    };
    const fold = (k, title, rows) => {
      if (!rows.length) return null;
      const d = el('details', { class: 'di-disclosure', open: !!st.open[k] }, [el('summary', {}, [el('span', { class: 'di-disclosure-label', text: title })]), el('ul', { class: 'di-anon-list' }, rows)]);
      d.addEventListener('toggle', () => { st.open[k] = d.open; });
      return d;
    };
    // A row's button gives focus back to its list, or to the card once the list is gone.
    const after = (k, t) => { draw(); (folds.querySelector(`[data-fold=${k}] li button`) || card.querySelector('.di-primary') || save).focus(); say(t); };
    const mark = (d, k) => { if (d) d.dataset.fold = k; return d; };
    const fixed = standing(), nFixed = fixed.reduce((s, x) => s + x.edits.length, 0);
    folds.replaceChildren(...[
      mark(fold('fixed', `✓ Fixed (${nFixed})`, fixed.map(x => row(`“${x.label}”`, `${x.edits.length > 1 ? `×${x.edits.length} ` : ''}${x.unlink ? '→ link removed' : x.words == null ? '' : x.words ? `→ ${x.words}` : '→ left out'}`, 'Take back', `Take back the fix of “${x.label}”`,
        () => { last = null; const m = takeBack(x); after('fixed', m ? `${count(m, 'place')} changed since, so ${m === 1 ? 'it was' : 'they were'} left as ${m === 1 ? 'it is' : 'they are'}.` : 'Taken back.'); }))), 'fixed'),
      mark(fold('ok', `✓ Marked OK (${g.ok.length})`, g.ok.map(f => row(`“${label(f)}”`, context(f), 'Check again', `Check “${label(f)}” again`,
        () => { last = null; const r = run.setOk([f], false, copy); st.at = f; after('ok', r?.error ? `Not changed: ${r.error}` : 'No longer marked OK.'); }))), 'ok')
    ].filter(Boolean));
  }

  const shut = () => { dialog.close(); dialog.remove(); };
  const leave = () => { shut(); if (opener?.isConnected && opener !== document.body && !opener.closest?.('[hidden]')) opener.focus(); else editor.focus(); };
  const keep = () => { Object.assign(st, { start: null, log: [], after: editor.getText() }); leave(); };
  // Everything as it was when the run began. With nothing else changed since, that is one change, to the same bytes;
  // where the writer has also typed in the text meanwhile (Show in text), their typing stays, and only what was done
  // here is taken back, last first.
  function putBack() {
    sync();
    let missed = 0;
    if (!st.log.some(x => x.typed)) {
      const d = span(editor.getText(), st.start.text);
      if (d) editor.replace(d.a, d.end, d.words, null);
      st.fixed = st.start.fixed;
    } else { missed = undoLog(editor, st.log); st.fixed = []; }
    if (okText(run.oks()) !== okText(st.start.oks)) run.putOks(st.start.oks);
    return missed;
  }
  cancel.addEventListener('click', () => {
    const had = changed(), missed = had ? putBack() : 0;
    keep();
    if (had) editor.announce(missed ? `Taken back, except ${count(missed, 'place')} changed since.` : 'Everything done in the check was taken back.');
  });
  save.addEventListener('click', () => { const old = replaced(); keep(); if (old) editor.announce(OLD); });
  // Escape never throws work away, or keeps it, unasked: the first says what a second does, and the second cancels.
  function escape() {
    if (!changed()) { keep(); return; }
    if (keepNote.textContent) { cancel.click(); return; }
    save.focus(); keepNote.textContent = 'Press Escape again to undo everything done here, or Save to keep it.';
  }
  dialog.addEventListener('cancel', e => { if (e.target !== dialog) return; e.preventDefault(); escape(); });
  // The key itself is taken below, since a browser may close a dialog on a second Escape without asking. Closed so by
  // anything else, it is Cancel.
  dialog.addEventListener('close', () => { if (dialog.isConnected) cancel.click(); });
  pick?.addEventListener('change', () => { copy = run.copies.find(c => c.id === pick.value); Object.assign(st, { at: null }); st.skipped.clear(); draw(); });
  // One key each, wherever the focus is in the dialog except in a box being typed in; held down, a key counts once.
  dialog.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !e.isComposing) { e.preventDefault(); if (!e.repeat) escape(); return; }
    const typing = e.target.matches?.('input, select, textarea');
    if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'z') {
      if (typing && e.target.value !== (now && suggested(now))) return;   // the box's own Undo
      e.preventDefault();
      if (!last) { say('Nothing to take back.'); return; }
      const l = last; last = null; l.undo(); draw({ focus: true }); say(l.said);
      return;
    }
    // Save, midway too. The page's own ⌘S never hears it.
    if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 's') { e.preventDefault(); e.stopPropagation(); if (!e.repeat) save.click(); return; }
    if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.repeat) { if (e.key === 'Enter') e.preventDefault(); return; }
    const want = e.key === 'Enter' ? (e.shiftKey ? 'Shift+Enter' : null) : /^[ost]$/i.test(e.key) ? (e.shiftKey ? 'Shift+' : '') + e.key.toUpperCase() : null;
    const b = want && [...card.querySelectorAll('button')].find(x => x.getAttribute('aria-keyshortcuts') === want);
    if (b) { e.preventDefault(); b.click(); }
  });
  if (pick) pick.value = copy.id;
  draw();
  dialog.showModal();
  focusCard();
  return { dialog, refresh: () => draw({ keep: true }), close: keep };
}
