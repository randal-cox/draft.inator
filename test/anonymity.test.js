// The anonymity check's list (src/editor/anonymity.js) and its OKs in the comments' store. Synthetic text only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as A from '../src/editor/anonymity.js';
import * as C from '../src/editor/comments.js';
import { accessText, findAccess } from '../src/editor/access.js';
import { merge3 } from '../src/editor/merge.js';

const HOST = { defaultCondition: 'audience', conditions: [
  { id: 'audience', label: 'Audience', default: 'public', values: [{ id: 'public', label: 'Public' }, { id: 'reviewer', label: 'Reviewer', conceal: ['authors', 'comments'] }, { id: 'editor', label: 'Editor' }] },
  { id: 'medium', label: 'Medium', default: 'web', values: [{ id: 'web', label: 'Web page' }, { id: 'print', label: 'Print' }] }] };
const VIEW = { audience: 'public', medium: 'web' }, O = { host: HOST, identity: { names: ['Ada Lovelace', 'Grace Hopper'], sites: ['example.org/lovelace-lab'] } };
const [COPY] = A.anonymityCopies(HOST), at = '2026-12-31T12:00:00Z';
const SAMPLE = readFileSync(new URL('../demo/editor/sample-anonymity.md', import.meta.url), 'utf8');
const find = text => A.checkCopy(text, COPY, VIEW, O).findings;
const put = (text, r) => text.slice(0, r.start) + r.replace + text.slice(r.end);

test('the copies that hide the writers, or a field; one that hides only comments is not one', () => {
  assert.deepEqual(A.anonymityCopies(HOST), [{ id: 'audience:reviewer', condition: 'audience', value: 'reviewer', label: 'Reviewer' }]);
  const h = { conditions: [{ id: 'a', label: 'A', values: [{ id: 'x', conceal: ['comments'] }, { id: 'y', label: 'Y', conceal: ['field:grant'] }] }] };
  assert.deepEqual(A.anonymityCopies(h).map(c => c.id), ['a:y']);
});

test('the copy is checked whichever is previewed, in every medium', () => {
  const text = 'One.\n\n{access medium:print}\nSet by Ada Lovelace.\n{access end}\n';
  assert.deepEqual(find(text).map(f => f.text), ['Ada Lovelace'], 'shown to a reviewer only in print, found from the web page');
  assert.equal(A.checkCopy('Ada Lovelace.', COPY, { audience: 'reviewer', medium: 'web' }, O).findings.length, 1);
  assert.equal(A.checkCopy('Ada Lovelace.', null, VIEW, O).findings.length, 0, 'the public copy alone: names aren’t looked for');
  assert.equal(A.checkCopy('Words.', COPY, VIEW, { host: HOST }).unnamed, true);
});

test('fixing everything, one kind at a time, clears the reviewer copy and leaves everyone else’s words alone', () => {
  let text = SAMPLE, turns = 0;
  for (let left = find(text); left.length; left = find(text)) {
    assert.ok(++turns < 20);
    const f = left.find(x => x.fix), group = left.filter(x => x.rule === f.rule && x.text === f.text);
    text = put(text, A.fixAll(text, group));
  }
  assert.deepEqual(findAccess(text, HOST).problems, []);
  assert.equal(accessText(text, { audience: 'public', medium: 'web' }, HOST).trim(), SAMPLE.trim());
  const blind = accessText(text, { audience: 'reviewer', medium: 'web' }, HOST);
  assert.doesNotMatch(blind, /Lovelace|Hopper|lovelace-lab|our (?:previous|lab)|Example Foundation|Ellison/i);
  assert.match(blind, /In previous work we counted/); assert.match(blind, /A lab has a quiet room/); assert.match(blind, /and earlier work showed that such readings/);
  assert.ok(turns < find(SAMPLE).length, 'the same name in one go');
});

test('the words given in place of a finding are written escaped, and none leaves it out', () => {
  const text = 'So Ada Lovelace said.', f = find(text)[0];
  assert.equal(A.suggested(f), '[Author]');
  assert.equal(put(text, A.fixAll(text, [A.withWords(f, 'the first author')])), 'So {access audience:reviewer}the first author{access otherwise}Ada Lovelace{access end} said.');
  for (const w of ['', '{x} "y"', 'a {access end} b']) {
    const out = put(text, A.fixAll(text, [A.withWords(f, w)]));
    assert.deepEqual(findAccess(out, HOST).problems, [], w);
    assert.equal(findAccess(out, HOST).items.length, 1, w);
    assert.equal(accessText(out, VIEW, HOST), text, w);
  }
});

test('a fix, or many at once, can be taken back, to the same bytes, also after edits around it', () => {
  const group = find(SAMPLE).filter(f => f.text === 'Ada Lovelace');
  assert.equal(group.length, 4);
  const r = A.fixAll(SAMPLE, group), fixed = put(SAMPLE, r);
  const back = (text, edits) => [...edits].sort((a, b) => b.start - a.start).reduce((t, e) => { const i = A.locateEdit(t, e); assert.ok(i >= 0); return t.slice(0, i) + e.was + t.slice(i + e.now.length); }, text);
  assert.equal(back(fixed, r.edits), SAMPLE);
  const one = A.fixAll(SAMPLE, [group[0]]), moved = 'New words first.\n\n' + put(SAMPLE, one);
  assert.equal(back(moved, one.edits), 'New words first.\n\n' + SAMPLE, 'found where it went');
  assert.equal(A.locateEdit('gone', one.edits[0]), -1);
  assert.equal(A.fixAll(SAMPLE.replace('Ada Lovelace built', 'Someone built'), group), null, 'a changed text is refused');
});

test('an OK holds through edits elsewhere, a fix beside it, and a comment on it; rewriting its sentence asks again', () => {
  const text = 'First.\n\nThere Ada Lovelace and Grace Hopper read aloud.\n\nLast.\n', [ada, grace] = find(text);
  const ids = t => find(t).map(f => f.id);
  assert.ok(ids('More words.\n\n' + text + 'And more.\n').includes(ada.id));
  assert.ok(ids(put(text, A.fixAll(text, [grace]))).includes(ada.id), 'the name beside it fixed');
  assert.ok(ids(text.replace('There Ada', '{comment id:a1b2}There{comment end | id:a1b2} Ada')).includes(ada.id));
  assert.ok(!ids(text.replace('There Ada Lovelace and', 'Alone, Ada Lovelace or')).includes(ada.id));
  const twice = 'Ada Lovelace.\n\nAda Lovelace.\n';
  assert.equal(new Set(ids(twice)).size, 2, 'the same words twice are two places');
});

test('OKs are kept in the store: round trip, a second pass the same, threads and unknown keys untouched, never published', () => {
  const text = 'Ada {comment id:a1b2}Lovelace{comment end | id:a1b2} and Ada Lovelace.\n\n{comment threads}\n{\n  "a1b2": {\n    "messages": [\n      { "by": "Jun Park", "at": "2026-12-24T10:00:00Z", "text": "Hm.", "x": 1 }\n    ],\n    "y": [1, 2]\n  }\n}\n{comment end}\n';
  const f = find(C.splitStore(text).body).find(x => x.text === 'Ada Lovelace');
  const on = A.setOks(text, [f], true, { copy: COPY.id, by: 'Mara Ellison', at }).text;
  assert.deepEqual(A.readOks(on), { [f.id]: { rule: 'name', text: 'Ada Lovelace', copy: 'audience:reviewer', by: 'Mara Ellison', at } });
  assert.equal(C.splitStore(on).body, C.splitStore(text).body, 'the words are not touched');
  assert.equal(A.setOks(on, [f], true, { copy: COPY.id, by: 'Mara Ellison', at }).text, on);
  assert.equal(A.setOks(on, [f], false).text, text, 'taken back: the same bytes');
  assert.equal(A.putOks(text, A.readOks(on)).text, on); assert.equal(A.putOks(on, {}).text, text, 'put back as they were');
  const c = C.findComments(on);
  assert.equal(c.threads.length, 1); assert.deepEqual(c.problems, []);
  assert.equal(C.stripComments(on), 'Ada Lovelace and Ada Lovelace.\n');
  // With no comments at all: a store of its own, gone with the last OK.
  const alone = A.setOks('By Ada Lovelace.\n', find('By Ada Lovelace.\n'), true, { at }).text;
  assert.equal(C.stripComments(alone), 'By Ada Lovelace.\n');
  assert.ok(C.commentLeaks(alone).length, 'and the leak check sees it');
  assert.equal(A.setOks(alone, find('By Ada Lovelace.\n'), false).text, 'By Ada Lovelace.\n');
  // A store that can't be read is never written over.
  const bad = 'By Ada Lovelace.\n\n{comment threads}\n{ nope\n{comment end}\n';
  assert.ok(A.setOks(bad, find('By Ada Lovelace.\n'), true).error); assert.deepEqual(A.readOks(bad), {});
  // A comment that has the id stays a comment.
  const taken = '{comment point | id:anonymity-ok}By Ada Lovelace.\n\n{comment threads}\n{\n  "anonymity-ok": { "messages": [] }\n}\n{comment end}\n';
  assert.equal(C.findComments(taken).threads.length, 1); assert.ok(A.setOks(taken, find('By Ada Lovelace.\n'), true).error);
});

test('the mark’s counts: OKs are not left; what can’t be read is, OK or not', () => {
  const text = 'By Ada Lovelace and Grace Hopper.\n', fs = find(text);
  const st = (t, oks) => A.anonymityStatus(t, COPY, VIEW, O, oks);
  assert.deepEqual(st(text, {}), { total: 2, left: 2, unnamed: false });
  assert.deepEqual(st(text, { [fs[0].id]: {} }), { total: 2, left: 1, unnamed: false });
  const bad = '{access audience:nobody}x{access end}\n', p = find(bad);
  assert.ok(p.length && p.every(A.mustFix)); assert.equal(st(bad, Object.fromEntries(p.map(f => [f.id, {}]))).left, p.length);
});

test('merging: both sides’ OKs are kept, one taken back is gone; versions say it in words', () => {
  const body = 'By Ada Lovelace and Grace Hopper.\n', [a, b] = find(body), ok = (t, f, on = true) => A.setOks(t, [f], on, { at }).text;
  const both = merge3(body, ok(body, a), ok(body, b));
  assert.deepEqual(Object.keys(A.readOks(both.text)).sort(), [a.id, b.id].sort());
  const base = ok(ok(body, a), b);
  assert.deepEqual(Object.keys(A.readOks(merge3(base, ok(base, a, false), base).text)), [b.id]);
  assert.deepEqual(C.threadChanges(body, base).map(c => c.text), ['2 places marked OK in the anonymity check']);
  assert.deepEqual(C.threadChanges(base, ok(base, a, false)).map(c => c.text), ['1 place no longer marked OK in the anonymity check']);
});

test('Cancel’s undo: the changes taken back, last first; typing before, between, and after them left; one typed over is counted', () => {
  const editor = t => ({ t, getText() { return this.t; }, replace(a, b, w) { this.t = this.t.slice(0, a) + w + this.t.slice(b); } });
  const was = 'x Ada y Ada z Ada w', e = editor(was), log = [];
  const fix = at => { log.push({ start: at, now: '[A]<Ada>', was: 'Ada' }); e.replace(at, at + 3, '[A]<Ada>'); };
  const type = (at, n, w) => { const old = e.t; e.replace(at, at + n, w); const d = A.span(old, e.t); log.push({ typed: true, a: d.a, end: d.end, by: d.words.length - (d.end - d.a) }); };
  fix(2); type(0, 0, 'Typed. '); fix(e.t.indexOf(' y Ada') + 3); type(e.t.length, 0, ' End.'); type(e.t.indexOf(' z '), 3, ' ZED '); fix(e.t.lastIndexOf('Ada'));
  assert.equal(e.t.split('[A]<Ada>').length, 4);
  assert.equal(A.undoLog(e, log), 0);
  assert.equal(e.t, 'Typed. x Ada y Ada ZED Ada w End.');
  log.length = 0; fix(e.t.indexOf('Ada')); type(e.t.indexOf('<Ada>') + 1, 3, 'Bea');
  assert.equal(A.undoLog(e, log), 1); assert.match(e.t, /\[A\]<Bea>/);
  assert.equal(A.span('same', 'same'), null);
});

test('a fix is offered only where it works: inside a table’s caption, a figure, a box, math, or a hidden note there is none', () => {
  const inside = ['{table label:tab:a | caption:"By Ada Lovelace."}\n| a |\n| - |\n| b |\n{/table}', '{figure /a.jpg | alt:"Ada Lovelace" | caption:"x"}', '{box title:"Ada Lovelace"}\nx\n{/box}',
    '{figure /a.jpg | caption:"In our previous work"}', '$$ Lovelace $$', '<!-- Ada Lovelace -->'];
  for (const t of inside) {
    const text = `Ada Lovelace wrote this.\n\n${t}\n\nSo did Ada Lovelace.\n`, list = find(text), stuck = list.filter(f => !f.fix);
    assert.equal(stuck.length, 1, t); assert.equal(list.length, 3, t);
    assert.match(stuck[0].message, /can’t read differently/, t);
    // The others are still fixed together, once, and the tag is left as it was.
    const out = put(text, A.fixAll(text, list.filter(f => f.fix))), left = find(out);
    assert.ok(out.includes(t), t);
    assert.deepEqual(left.map(f => [f.rule, !!f.fix]), [[stuck[0].rule, false]], t);
    assert.deepEqual(findAccess(out, HOST).problems, [], t);
  }
  assert.match(find(inside[0])[0].message, /a table’s title or caption/);
  for (const t of ['| a | b |\n| - | - |\n| Ada Lovelace | c |', '[Ada Lovelace](https://example.org/a)', '# By Ada Lovelace', '- Ada Lovelace'])
    assert.equal(find(put(t, A.fixAll(t, find(t)))).length, 0, t);
});
