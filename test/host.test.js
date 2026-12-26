// The editor's API for hosts (src/editor/host.js): events, the debounce on typing, provenance, and body-only mode.
// mountEditor itself needs a browser; these are its pure parts (the pull request says what was checked in one).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEmitter, changeFeed, inputSource, insertedRange, provenance, detailsFields, selectionInfo } from '../src/editor/host.js';
import { splitFrontMatter } from '../src/editor/frontmatter.js';
import { splitStore } from '../src/editor/comments.js';

test('on() returns an unsubscribe; off() removes; a listener that throws stops nothing', () => {
  const errors = [], heard = [];
  const ev = createEmitter({ onError: (e, type) => errors.push([e.message, type]) });
  const a = p => heard.push(['a', p]), b = () => { throw new Error('boom'); }, c = p => heard.push(['c', p]);
  const stopA = ev.on('change', a); ev.on('change', b); ev.on('change', c);
  assert.equal(ev.has('change'), true);
  assert.equal(ev.has('provenance'), false);
  ev.emit('change', 1);
  stopA(); ev.off('change', c);
  ev.emit('change', 2);
  assert.deepEqual(heard, [['a', 1], ['c', 1]]);
  assert.deepEqual(errors, [['boom', 'change'], ['boom', 'change']]);
  assert.throws(() => ev.on('change', 'nope'), TypeError);
});

test('a listener that unsubscribes itself while called does not skip the next one', () => {
  const ev = createEmitter(), heard = [];
  const stop = ev.on('x', () => { heard.push(1); stop(); });
  ev.on('x', () => heard.push(2));
  ev.emit('x'); ev.emit('x');
  assert.deepEqual(heard, [1, 2, 2]);
});

// A fake clock, so the debounce is tested without waiting.
function clock() {
  let now = 0, next = 1;
  const timers = new Map();
  return {
    setTimer: (fn, ms) => { const id = next++; timers.set(id, { fn, at: now + ms }); return id; },
    clearTimer: id => timers.delete(id),
    advance(ms) {
      now += ms;
      for (const [id, t] of [...timers].sort((x, y) => x[1].at - y[1].at)) if (t.at <= now) { timers.delete(id); t.fn(); }
    }
  };
}

test('typing is reported once per pause of 300 ms, with the text as it is then', () => {
  const c = clock(), sent = [];
  let text = 'a';
  const feed = changeFeed(p => sent.push(p), { read: () => text, ...c });
  feed.baseline('a');
  for (const t of ['ab', 'abc', 'abcd']) { text = t; feed.changed('typing'); c.advance(100); }
  assert.deepEqual(sent, []);
  c.advance(200);
  assert.deepEqual(sent, [{ text: 'abcd', source: 'typing' }]);
  c.advance(1000);
  assert.equal(sent.length, 1);
});

test('other changes are reported at once; typing still waiting goes with them, or is flushed first', () => {
  const c = clock(), sent = [];
  let text = '';
  const feed = changeFeed(p => sent.push(p), { read: () => text, ...c });
  feed.baseline('');
  text = 'x'; feed.changed('typing');
  feed.flush();   // what replaceAs and Save do before changing anything
  text = 'x{cite a}'; feed.changed('block');
  text = 'x{cite a}y'; feed.changed('typing');
  text = 'x{cite a}'; feed.changed('undo');   // undo can't flush first: it takes the waiting typing with it
  c.advance(500);
  assert.deepEqual(sent, [{ text: 'x', source: 'typing' }, { text: 'x{cite a}', source: 'block' }]);
});

test('nothing is reported when the text is what was last reported', () => {
  const c = clock(), sent = [];
  let text = 'same';
  const feed = changeFeed(p => sent.push(p), { read: () => text, ...c });
  feed.baseline('same');
  feed.changed('api');                         // set to what it was
  text = 'samex'; feed.changed('typing'); text = 'same'; feed.changed('typing');   // typed and undone in one pause
  c.advance(300);
  text = 'new'; feed.changed('api'); feed.changed('other');   // the same change seen twice
  feed.flush();                                // nothing waiting: nothing sent
  assert.deepEqual(sent, [{ text: 'new', source: 'api' }]);
});

test('the Details panel is debounced like typing, and keeps its own name', () => {
  const c = clock(), sent = [];
  let text = '';
  const feed = changeFeed(p => sent.push(p), { read: () => text, ...c });
  text = '---\ntitle: A\n---\n'; feed.changed('details');
  c.advance(300);
  assert.deepEqual(sent, [{ text, source: 'details' }]);
});

test('inputSource names undo, redo, paste, and drop; everything else is typing', () => {
  assert.equal(inputSource('historyUndo'), 'undo');
  assert.equal(inputSource('historyRedo'), 'redo');
  assert.equal(inputSource('insertFromPaste'), 'paste');
  assert.equal(inputSource('insertFromDrop'), 'drop');
  assert.equal(inputSource('deleteByDrag'), 'drop');
  for (const t of ['insertText', 'deleteContentBackward', 'deleteByCut', 'insertLineBreak', undefined, '']) assert.equal(inputSource(t), 'typing');
});

test('insertedRange finds what went in, replacing a selection or not, with a hint for repeated letters', () => {
  assert.deepEqual(insertedRange('hello world', 'hello big world'), { start: 6, end: 10 });
  assert.deepEqual(insertedRange('', 'all new'), { start: 0, end: 7 });
  assert.deepEqual(insertedRange('keep THIS end', 'keep that end', 5), { start: 5, end: 9 });   // replaced a selection
  assert.deepEqual(insertedRange('aa', 'aaaa', 1), { start: 1, end: 3 });      // "aa" pasted at 1
  assert.deepEqual(insertedRange('aa', 'aaaa', 0), { start: 0, end: 2 });
  assert.deepEqual(insertedRange('abc', 'abcabc', 3), { start: 3, end: 6 });  // at the end
  assert.deepEqual(insertedRange('same', 'same'), { start: 4, end: 4 });       // nothing changed
  const before = 'One. Two.', after = 'One. Pasted. Two.', r = insertedRange(before, after, 5);
  assert.equal(after.slice(r.start, r.end), 'Pasted. ');
});

test('a provenance payload carries the words at the range, and copies detail', () => {
  const detail = { types: ['text/plain', 'text/html'] };
  const p = provenance('paste', 'One. Pasted. Two.', { start: 5, end: 13 }, detail);
  assert.deepEqual(p, { kind: 'paste', range: { start: 5, end: 13 }, text: 'Pasted. ', detail: { types: ['text/plain', 'text/html'] } });
  assert.notEqual(p.detail, detail);
  assert.deepEqual(provenance('insert', 'abc', { start: 1, end: 2 }).detail, {});
});

// Body-only mode: without fields (or with bodyOnly), mountEditor's load() keeps the text whole. These texts look like
// files with front matter; none may be split or rewritten.
const FRONT_MATTER_LIKE = [
  '---\ntitle: "A"\ndate: 2026-12-23\n---\nThe body.\n',
  '\ufeff---\ntitle: B\n...\nBody after a YAML end marker.',
  '---\n---\n',
  '---\ntitle: unterminated\n\nNo closing line, so it is all body.',
  'Body first.\n\n---\n\nA thematic break, then more.',
  'A {comment id:a}word{comment end | id:a}.\n\n{comment threads}\n{ "a": { "messages": [] } }\n{comment end}\n'
];

test('body-only mode: no Details panel without fields, or with bodyOnly whatever fields say', () => {
  const collections = [{ name: 'essays', fields: [{ name: 'title', widget: 'string' }] }];
  assert.equal(detailsFields({}, collections), null);
  assert.equal(detailsFields({ bodyOnly: true, collection: 'essays' }, collections), null);
  assert.equal(detailsFields({ bodyOnly: true, fields: collections[0].fields }), null);
  assert.equal(detailsFields({ bodyOnly: true, collection: 'not-there' }), null);   // not even looked up
  assert.equal(detailsFields({ collection: 'essays' }, collections), collections[0].fields);
  assert.throws(() => detailsFields({ collection: 'not-there' }, collections), /No collection "not-there"/);
});

test('body-only mode: front matter-like text reaches the text box byte for byte', async () => {
  // load() in mountEditor, exactly: `if (!fields) return liftStore(text);` before anything splits it. liftStore only
  // keeps comment threads at the end beside the text box (comments.js), and whole() puts them back: byte for byte.
  const src = (await import('node:fs')).readFileSync(new URL('../src/editor/editor.js', import.meta.url), 'utf8');
  assert.match(src, /function load\(text\) \{\n\s+if \(!fields\) return liftStore\(text\);/, 'load() returns the text untouched without fields');
  assert.match(src, /const whole = \(\) => frontMatter \+ full\(\);/);
  assert.match(src, /const full = \(\) => source\.value \+ commentStore;/);
  assert.match(src, /const fields = detailsFields\(o, /, 'fields come from detailsFields (null in body-only mode)');
  for (const text of FRONT_MATTER_LIKE) {
    const fields = detailsFields({ bodyOnly: true, collection: 'essays' }, [{ name: 'essays', fields: [] }]);
    const load = t => (!fields ? t : splitFrontMatter(t).body);   // the same rule
    assert.equal(load(text), text);
    assert.equal(load(load(text)), text, 'a second pass changes nothing');
    const lifted = splitStore(text);
    assert.equal(lifted.body + lifted.store, text, 'the comment threads go back byte for byte');
  }
});

test("'input' hears every change at once, typing included; 'change' still waits for the pause", () => {
  const c = clock(), sent = [], heard = [];
  let text = 'a';
  const feed = changeFeed(p => sent.push(p), { read: () => text, input: p => heard.push(p), ...c });
  feed.baseline('a');
  for (const t of ['ab', 'abc']) { text = t; feed.changed('typing'); }
  feed.changed('typing');   // the same text twice: heard once
  assert.deepEqual(heard, [{ text: 'ab', source: 'typing' }, { text: 'abc', source: 'typing' }]);
  assert.deepEqual(sent, []);
  c.advance(300);
  assert.deepEqual(sent, [{ text: 'abc', source: 'typing' }]);
  text = 'abc{cite a}'; feed.changed('block');
  assert.deepEqual(heard.at(-1), { text: 'abc{cite a}', source: 'block' });
});

test("'input' reads nothing while nobody listens", () => {
  let reads = 0;
  const feed = changeFeed(() => {}, { read: () => { reads++; return 'x'; }, input: () => {}, wantsInput: () => false, wait: 0 });
  feed.baseline('');
  feed.changed('api');
  assert.equal(reads, 1, 'only the change itself read the text');
});

test('changeDelay: a wait of 0 reports typing at once', () => {
  const c = clock(), sent = [];
  let text = '';
  const feed = changeFeed(p => sent.push(p), { read: () => text, wait: 0, ...c });
  text = 'a'; feed.changed('typing');
  text = 'ab'; feed.changed('typing');
  assert.deepEqual(sent, [{ text: 'a', source: 'typing' }, { text: 'ab', source: 'typing' }]);
  const later = [];
  const slow = changeFeed(p => later.push(p), { read: () => text, wait: 1000, ...c });
  text = 'abc'; slow.changed('typing'); c.advance(999);
  assert.deepEqual(later, []);
  c.advance(1);
  assert.equal(later.length, 1);
});

test("selectionInfo: a 'selection' event's offsets, in order and in range, with the caret's line", () => {
  assert.deepEqual(selectionInfo('ab\ncd\nef', 4, 4), { start: 4, end: 4, line: 2 });
  assert.deepEqual(selectionInfo('ab\ncd\nef', 7, 1), { start: 1, end: 7, line: 3 });
  assert.deepEqual(selectionInfo('ab', -3, 99), { start: 0, end: 2, line: 1 });
  assert.deepEqual(selectionInfo('ab\n', 3, 3), { start: 3, end: 3, line: 2 });
});
