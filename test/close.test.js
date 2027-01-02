// The close flow (src/editor/close.js): what `file.close` turns on, what Escape does, Done's key, Discard's words and
// steps; the File commands in the registry (commands.js); and the pruning rule that keeps what a Discard set aside.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { resolveClose, escapeAction, isDoneKey, discardSummary, discardQuestion, planDiscard, unsavedQuestion, CLOSE_CONTEXTS, CLOSE_REASONS, DONE_LABEL, NO_CHANGES, failedSaveWords } from '../src/editor/close.js';
import { createCommandRegistry, FILE_COMMAND_DEFS, ROWS, familyCommands, rowChoices, toolbarKnown, SYNONYMS } from '../src/editor/commands.js';
import { prunable, VERSION_REASONS, memoryStore, createBrowserVersions, applyReplace } from '../src/editor/versions.js';

const fn = async () => {};

test('without file.close nothing is on: only Save, as before', () => {
  for (const o of [{}, { file: {} }, { file: { save: true } }, { file: { close: null } }, { file: { close: false } }, { done: () => {} }]) {
    const c = resolveClose(o);
    assert.equal(c.on, false); assert.equal(c.close, null); assert.equal(c.discard, false); assert.deepEqual(c.problems, []);
  }
  // Context and label alone turn nothing on either.
  assert.equal(resolveClose({ file: { context: 'dialog', doneLabel: 'Back' } }).on, false);
});

test('with file.close: Done, Discard on unless false, context page by default, the host\'s label', () => {
  const c = resolveClose({ file: { close: fn } });
  assert.deepEqual({ ...c, close: typeof c.close }, { on: true, close: 'function', context: 'page', doneLabel: 'Done', discard: true, problems: [] });
  assert.equal(resolveClose({ file: { close: fn, discard: false } }).discard, false);
  assert.equal(resolveClose({ file: { close: fn, context: 'dialog' } }).context, 'dialog');
  assert.equal(resolveClose({ file: { close: fn, context: 'inline' } }).context, 'inline');
  assert.equal(resolveClose({ file: { close: fn, doneLabel: '  Save  &  close ' } }).doneLabel, 'Save & close');
  assert.deepEqual(CLOSE_CONTEXTS, ['dialog', 'page', 'inline']);
  assert.deepEqual(CLOSE_REASONS, ['done', 'discard']);
  assert.equal(DONE_LABEL, 'Done');
  assert.equal(NO_CHANGES, 'No changes since you opened this');
});

test('what it can\'t use is said, and the default used', () => {
  const c = resolveClose({ file: { close: 'yes', context: 'modal', doneLabel: '' } });
  assert.equal(c.on, false);
  assert.equal(c.context, 'page');
  assert.equal(c.doneLabel, 'Done');
  assert.equal(c.problems.length, 3);
  assert.match(c.problems.join(' '), /must be a function/);
  assert.match(c.problems.join(' '), /'dialog', 'page', or 'inline'/);
  assert.equal(resolveClose({ file: { close: fn, doneLabel: 'x'.repeat(41) } }).doneLabel, 'Done');
});

test('Escape: only in a dialog with close; closes when clean, asks when not, never closes over changes', () => {
  assert.equal(escapeAction({ on: true, context: 'dialog', dirty: false }), 'close');
  assert.equal(escapeAction({ on: true, context: 'dialog', dirty: true }), 'ask');
  for (const context of ['page', 'inline']) for (const dirty of [true, false]) assert.equal(escapeAction({ on: true, context, dirty }), 'ignore');
  assert.equal(escapeAction({ on: false, context: 'dialog', dirty: true }), 'ignore');
  assert.equal(escapeAction(), 'ignore');
});

test('Done\'s key: ⌘Enter on a Mac, Ctrl+Enter elsewhere; not with Shift or Alt, nor the other platform\'s key', () => {
  const k = (mods = {}) => ({ key: 'Enter', ...mods });
  assert.equal(isDoneKey(k({ metaKey: true }), true), true);
  assert.equal(isDoneKey(k({ ctrlKey: true }), true), false);
  assert.equal(isDoneKey(k({ ctrlKey: true }), false), true);
  assert.equal(isDoneKey(k({ metaKey: true }), false), false);
  assert.equal(isDoneKey(k({ ctrlKey: true, shiftKey: true }), false), false);
  assert.equal(isDoneKey(k({ ctrlKey: true, altKey: true }), false), false);
  assert.equal(isDoneKey(k(), false), false);
  assert.equal(isDoneKey({ key: 's', ctrlKey: true }, false), false);
  assert.equal(isDoneKey(k({ ctrlKey: true, isComposing: true }), false), false);
  assert.equal(isDoneKey(null), false);
});

const opened = new Date(2026, 11, 30, 15, 12).toISOString();
const now = new Date(2026, 11, 30, 16, 0).getTime();

test('what Discard would lose: words added and removed, new comments, other comment changes, since a time', () => {
  const store = data => `\n\n{comment threads}\n${JSON.stringify(data)}\n{comment end}\n`;
  const msg = (by, text) => ({ by, at: '2026-12-30T15:20:00Z', text });
  const withAnchors = 'One {comment id:a}two{comment end | id:a} three four five.';
  const current = withAnchors.replace('three', 'tree') + ' {comment id:b}x{comment end | id:b} {comment id:c}y{comment end | id:c}' +
    store({ a: { messages: [msg('Ada', 'Hm.'), msg('Jun', 'Yes.')] }, b: { messages: [msg('Jun', 'New.')] }, c: { messages: [msg('Ada', 'Also.')] } });
  const opening = 'One {comment id:a}two{comment end | id:a} three.' + store({ a: { messages: [msg('Ada', 'Hm.')] } });
  const s = discardSummary({ opening, current, openedAt: opened, now, locale: 'en-US' });
  assert.equal(s.changed, true);
  assert.equal(s.newComments, 2);
  assert.equal(s.commentChanges, 1, 'a reply on a');
  assert.equal(s.added, 5, 'tree, four, five, x, y');
  assert.equal(s.removed, 1, 'three');
  assert.equal(s.line, 'Your changes since 3:12 PM: 5 words added, 1 removed, 2 new comments, and 1 other comment change.');
});

test('the summary\'s other cases: nothing, one word, spacing, markup, another day, no time', () => {
  assert.equal(discardSummary({ opening: 'a b', current: 'a b' }).line, 'No changes since you opened it.');
  assert.equal(discardSummary({ opening: 'a b', current: 'a b' }).changed, false);
  assert.equal(discardSummary({ opening: 'a', current: 'a b', openedAt: opened, now, locale: 'en-US' }).line, 'Your changes since 3:12 PM: 1 word added.');
  assert.equal(discardSummary({ opening: 'a b c', current: 'a', openedAt: opened, now, locale: 'en-US' }).line, 'Your changes since 3:12 PM: 2 words removed.');
  assert.equal(discardSummary({ opening: 'a b', current: 'a  b' }).line, 'Your changes since you opened it: changes in spacing.');
  assert.equal(discardSummary({ opening: 'a b', current: '**a** b' }).line, 'Your changes since you opened it: changes to markup and settings.');
  const days = discardSummary({ opening: 'a', current: 'a b', openedAt: new Date(2026, 11, 24, 18, 46).toISOString(), now, locale: 'en-US' });
  assert.equal(days.line, 'Your changes since Dec 24, 6:46 PM: 1 word added.');
  const many = discardSummary({ opening: '', current: Array.from({ length: 1214 }, (_, i) => 'w' + i).join(' ') });
  assert.match(many.line, /1,214 words added/);
});

test('Discard\'s confirm and the unsaved question', () => {
  const sum = { line: 'Your changes since 3:12 PM: 214 words added and 3 new comments.' };
  assert.deepEqual(discardQuestion(sum, { versions: true }), { question: 'Discard your changes?', note: sum.line, recover: 'They are kept as a version (“before discard”) you can go back to in Versions.' });
  assert.match(discardQuestion(sum).recover, /can’t be undone/);
  const q = unsavedQuestion(sum, { doneLabel: 'Save & close' });
  assert.deepEqual(q.choices, ['keep', 'discard', 'done'], 'Keep editing first: it has the focus');
  assert.equal(q.labels.done, 'Save & close');
  assert.deepEqual(unsavedQuestion(sum, { discard: false }).choices, ['keep', 'done']);
  assert.match(q.question, /aren’t saved/);
});

test('Discard\'s steps: keep what is there, put back the opening text, mark it; and what it kept is never pruned', async () => {
  assert.deepEqual(planDiscard({ current: 'mine', opening: 'was' }), [
    { add: { text: 'mine', kind: 'auto', reason: 'before-discard' } },
    { replace: { start: 0, end: 4, text: 'was' } },
    { add: { text: 'was', kind: 'auto', reason: 'discard' } }
  ]);
  assert.deepEqual(planDiscard({ current: 'mine', opening: 'was', versions: false }), [{ replace: { start: 0, end: 4, text: 'was' } }]);
  assert.equal(applyReplace('mine', planDiscard({ current: 'mine', opening: 'was' })[1].replace), 'was');
  assert.ok(VERSION_REASONS.includes('before-discard') && VERSION_REASONS.includes('discard'));
  assert.equal(prunable({ kind: 'auto', reason: 'before-discard' }), false);
  assert.equal(prunable({ kind: 'auto', reason: 'discard' }), true, 'the mark may go; what was kept may not');
  // A store takes both reasons.
  let t = Date.UTC(2026, 11, 30, 15);
  const store = createBrowserVersions({ key: 'doc', kv: memoryStore(), now: () => (t += 1000), compress: false, broadcast: false });
  const steps = planDiscard({ current: 'mine, typed since', opening: 'as opened' });
  await store.add(steps[0].add); await store.add(steps[2].add);
  const items = (await store.list()).items;
  assert.deepEqual(items.map(v => v.reason), ['discard', 'before-discard']);
});

test('the registry defines Done, Save, and Discard changes… once: in File and the head, never a row button', () => {
  const reg = createCommandRegistry();
  assert.deepEqual(FILE_COMMAND_DEFS.map(d => d.id), ['done', 'save', 'discard']);
  assert.equal(reg.get('done').label, 'Done'); assert.equal(reg.get('done').key, 'Enter');
  assert.equal(reg.get('save').key, 'S');
  assert.equal(reg.get('discard').label, 'Discard changes…');
  for (const d of FILE_COMMAND_DEFS) {
    assert.ok(reg.get(d.id).menuOnly && reg.get(d.id).file && reg.get(d.id).head, d.id);
    assert.equal(reg.get(d.id).group, null, `${d.id} is in no family`);
    for (const r of ROWS) {
      assert.ok(!familyCommands(r).some(x => x.id === d.id));
      assert.ok(!rowChoices(r).some(x => x.id === d.id), `${d.id} isn't offered in Customize toolbar`);
    }
    assert.ok(!toolbarKnown().includes(d.id));
    assert.ok(SYNONYMS[d.id]?.length, `${d.id} has words for the palette`);
  }
  const ran = [];
  const r2 = createCommandRegistry({ fallback: id => ran.push(id) });
  r2.run('done'); r2.run('discard');
  assert.deepEqual(ran, ['done', 'discard'], 'they run through the editor\'s commands, as the palette runs them');
  assert.throws(() => reg.define({ id: 'done', label: 'Mine' }), /already defined/);
});

test('guard: editor.js draws Done, Save, and Discard from the registry, binds their keys itself, and keeps the old head without close', () => {
  const src = fs.readFileSync(new URL('../src/editor/editor.js', import.meta.url), 'utf8');
  assert.match(src, /mi\('save', REG\.get\('save'\)\.label, \{ key: REG\.get\('save'\)\.key \}\)/);
  assert.match(src, /mi\('done', CLOSE\.doneLabel, \{ key: REG\.get\('done'\)\.key \}\)/);
  assert.match(src, /mi\('discard', REG\.get\('discard'\)\.label, \{ extra: \{ disabled: true \} \}\)/, 'File → Discard changes…, dimmed until something changed');
  assert.match(src, /headButton\('discard', 'di-quiet/, 'Discard changes… is a real (quiet) button');
  assert.match(src, /closeDone\.addEventListener\('click', e => \{ if \(e\.detail > 1\) return; doDone\(\{ fromButton: true \}\); \}\)/, 'a double-click on Done is one press');
  assert.doesNotMatch(src, /mi\('(done|discard)', '/, 'no label written by hand');
  assert.match(src, /headButton\('done', 'di-primary/, 'Done is the primary button');
  assert.match(src, /CLOSE\.on \? headButton\('save', 'di-quiet di-save'\) : el\('button', \{ type: 'button', class: 'di-primary', text: 'Save' \}\)/, 'without close, Save as before');
  assert.match(src, /d\.key && !d\.file && /, 'the text pane never runs a File key (⌘S is bound once, where File has Save)');
  // Nothing inline in the new code: no on* handlers and no HTML strings.
  for (const f of ['../src/editor/close.js', '../demo/editor/close-host.mjs']) {
    const s = fs.readFileSync(new URL(f, import.meta.url), 'utf8');
    assert.doesNotMatch(s, /\bon[a-z]+\s*=|innerHTML|setAttribute\('on/i, f);
  }
});

test('failedSaveWords: the failure and the host\'s reason, that the text is kept, and that it can be tried again', () => {
  assert.equal(failedSaveWords('Not saved: the pretend host refused this save (“Fail saves” is checked).'),
    'Not saved: the pretend host refused this save (“Fail saves” is checked). Your text is kept here, so you can try again.');
  assert.equal(failedSaveWords('Not saved: Network down'), 'Not saved: Network down. Your text is kept here, so you can try again.');
  assert.equal(failedSaveWords(''), 'Not saved. Your text is kept here, so you can try again.', 'no reason given');
  assert.equal(failedSaveWords('You no longer have permission to save this.'), 'Not saved: You no longer have permission to save this. Your text is kept here, so you can try again.');
});
