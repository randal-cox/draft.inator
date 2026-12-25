// The Edit menu decided by configuration, and Find and replace (src/editor/edit-menu.js): match case, whole word,
// regular expressions (checked, time-limited, with $1 groups), and a replace that never breaks a marker or maths.
// The Find window's option logic (Case sensitive, Entire word, Grep, Wrap around), its status line, and where it may
// be moved (floating.js) are here; the window itself (find-dialog.js) needs a browser: the pull request says what was
// checked there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveEditMenu, EDIT_ITEMS, compileFind, findRegExp, findAll, searchText, riskyPattern, expandReplacement,
  placeMatches, nextMatch, replaceMatches, replaceSummary, findStatus, matchLines
} from '../src/editor/edit-menu.js';
import { clampPosition, nudgePosition, NUDGE } from '../src/editor/floating.js';

// ---------- Which items ----------

test('Edit: every item on by default; Find in versions only with the editor’s own Versions panel', () => {
  const r = resolveEditMenu({}, { versions: false });
  assert.deepEqual(Object.keys(r), EDIT_ITEMS);
  for (const k of EDIT_ITEMS.filter(k => k !== 'findInVersions')) assert.equal(r[k], true, k);
  assert.equal(r.findInVersions, false);
  assert.equal(resolveEditMenu({}, { versions: true }).findInVersions, true);
  const host = () => {};
  assert.equal(resolveEditMenu({}, { versions: host }).findInVersions, false, 'a host’s own History page has no panel to search');
  assert.equal(resolveEditMenu({ edit: { findInVersions: host } }, {}).findInVersions, host, 'a host function shows it either way');
  assert.equal(resolveEditMenu({ edit: { findInVersions: false } }, { versions: true }).findInVersions, false);
});

test('Edit: an item turned off is absent; edit: false takes the whole menu (and ⌘F) away; a function wins', () => {
  const r = resolveEditMenu({ edit: { find: false, paste: false } }, { versions: true });
  assert.equal(r.find, false);
  assert.equal(r.paste, false);
  assert.equal(r.undo, true);
  const none = resolveEditMenu({ edit: false }, { versions: true });
  for (const k of EDIT_ITEMS) assert.equal(none[k], false, k);
  const fn = () => {};
  assert.equal(resolveEditMenu({ edit: { find: fn } }).find, fn);
});

// ---------- Find ----------

test('find: literal by default, case-insensitive; Match case and Whole word', () => {
  const text = 'Cat cat. concatenate CAT a.b axb';
  assert.deepEqual(findAll(text, 'cat').map(m => m.start), [0, 4, 12, 21]);
  assert.deepEqual(findAll(text, 'cat', { matchCase: true }).map(m => m.start), [4, 12]);
  assert.deepEqual(findAll(text, 'cat', { wholeWord: true }).map(m => m.start), [0, 4, 21]);
  assert.deepEqual(findAll(text, 'a.b').map(m => m.start), [25], 'the dot is a dot, not any character');
  assert.deepEqual(findAll('café cafés', 'café', { wholeWord: true }).map(m => m.start), [0], 'words in any script');
  assert.equal(findRegExp(''), null);
  assert.deepEqual(findAll('abc', ''), []);
});

test('find: a regular expression, matched a line at a time, with groups for the replacement', () => {
  const c = compileFind('(\\w+)@(\\w+)', { regex: true });
  assert.equal(c.error, undefined);
  const r = searchText('ann@uni and\nbo@lab', c);
  assert.equal(r.stopped, false);
  assert.deepEqual(r.matches.map(m => [m.start, m.end, m.groups]), [[0, 7, ['ann', 'uni']], [12, 18, ['bo', 'lab']]]);
  assert.deepEqual(searchText('one\ntwo', compileFind('one\\ntwo', { regex: true })).matches, [], 'grep-like: no match across lines');
  assert.deepEqual(searchText('a\nab\nb', compileFind('^a', { regex: true })).matches.map(m => m.start), [0, 2], '^ is each line’s start');
  assert.deepEqual(findAll('Ab ab', 'a.', { regex: true, matchCase: true }).map(m => m.start), [3]);
});

test('find: a pattern that isn’t valid, or has a repeat inside a repeat, is an error in words, not a search', () => {
  const bad = compileFind('a[', { regex: true });
  assert.equal(bad.re, null);
  assert.match(bad.error, /^Not a valid pattern: .*character class/i);
  assert.doesNotMatch(bad.error, /\/a\[/, 'without the pattern repeated back');
  for (const p of ['(a+)+', '(\\w*)*b', '(x+){2,}', '(?:ab+)*']) {
    assert.ok(riskyPattern(p), p);
    assert.match(compileFind(p, { regex: true }).error, /repeat inside a repeat/);
  }
  for (const p of ['a+b+', '(ab)+', '\\(a+\\)+', '[(a+)]+']) assert.ok(!riskyPattern(p), p);
  assert.ok(compileFind('(a+)+', { regex: false }).re, 'taken literally, it is harmless');
});

test('find: a regular expression stops after its time on a long text, keeping what it found, and says so', () => {
  let t = 0;
  const now = () => (t += 50);   // each line "takes" 50 ms
  const text = Array.from({ length: 20 }, (_, i) => `line ${i}`).join('\n');
  const r = searchText(text, compileFind('line', { regex: true }), { budget: 200, now });
  assert.ok(r.stopped, 'stopped');
  assert.ok(r.matches.length >= 3 && r.matches.length < 20, `kept the first ${r.matches.length}`);
  assert.equal(text.slice(0, r.stopped.at).split('\n').length - 1, r.matches.length, 'stopped at the line after the last searched');
  const literal = searchText(text, compileFind('line'), { budget: 0, now });
  assert.equal(literal.matches.length, 20, 'a literal search can’t be slow, and isn’t limited');
});

test('find: the next match from the cursor, wrapping both ways', () => {
  const m = [{ start: 2 }, { start: 8 }, { start: 15 }];
  assert.equal(nextMatch(m, 0), 0);
  assert.equal(nextMatch(m, 9), 2);
  assert.equal(nextMatch(m, 16), 0, 'wraps to the first');
  assert.equal(nextMatch(m, 8, { back: true }), 0);
  assert.equal(nextMatch(m, 1, { back: true }), 2, 'wraps to the last');
  assert.equal(nextMatch([], 3), -1);
});

// ---------- Replace never breaks a marker ----------

// Markers for these tests: {cite …} and $…$ (protected), and "TABLE" (only named, as a card in Tidy view).
const rangesOf = text => {
  const out = [];
  for (const m of text.matchAll(/\{cite [^}]*\}/g)) out.push({ from: m.index, to: m.index + m[0].length, kind: 'citation', protect: true });
  for (const m of text.matchAll(/\$[^$\n]+\$/g)) out.push({ from: m.index, to: m.index + m[0].length, kind: 'math', protect: true });
  for (const m of text.matchAll(/TABLE[^\n]*/g)) out.push({ from: m.index, to: m.index + m[0].length, kind: 'table' });
  return out;
};

test('replace all: one change, matches inside a marker or maths left alone and counted', () => {
  const text = 'Smith said {cite smith2020} and $smith$ agreed with Smith.';
  const matches = findAll(text, 'smith');
  assert.equal(matches.length, 4);
  const placed = placeMatches(matches, rangesOf(text));
  assert.deepEqual(placed.map(m => m.inside?.kind ?? null), [null, 'citation', 'math', null]);
  const r = replaceMatches(text, matches, 'Jones', rangesOf);
  assert.equal(r.text, 'Jones said {cite smith2020} and $smith$ agreed with Jones.');
  assert.equal(r.replaced, 2);
  assert.equal(r.refused.length, 2);
  assert.equal(text.slice(0, r.start) + r.insert + text.slice(r.end), r.text, 'one stretch: a single Undo step');
  assert.match(replaceSummary(r, 'smith'), /^Replaced 2 matches; 2 matches inside a citation marker or maths left as they are, so nothing breaks\. Undo takes them all back in one step\.$/);
});

test('replace: a match across a marker’s edge is refused too; a table shown as a card is only named', () => {
  const text = 'see {cite a} here\nTABLE cell x';
  const across = [{ start: 4, end: 12 }];   // "{cite a}" whole
  assert.equal(replaceMatches(text, across, 'Z', rangesOf).replaced, 0);
  const edge = [{ start: 0, end: 6 }];      // "see {c"
  const r = replaceMatches(text, edge, 'Z', rangesOf);
  assert.equal(r.replaced, 0);
  assert.match(replaceSummary(r, 'x'), /^Nothing replaced: one match inside a citation marker left as it is/);
  const cell = findAll(text, 'x');
  const t = replaceMatches(text, cell, 'y', rangesOf);
  assert.equal(t.text, 'see {cite a} here\nTABLE cell y', 'a table’s cells can be replaced');
});

test('replace: refused as a whole when the new text would change a marker beside a match', () => {
  const text = 'cost 5 and $x$ here';
  // Putting a "$" before the maths would pair it with the next "$" differently.
  const r = replaceMatches(text, findAll(text, 'cost 5'), 'cost $5', rangesOf);
  assert.equal(r.broke, true);
  assert.equal(r.text, text);
  assert.match(replaceSummary(r, 'cost 5'), /would change a marker or maths/);
  const ok = replaceMatches('Smith', [{ start: 0, end: 5 }], '{cite smith}', rangesOf);
  assert.equal(ok.text, '{cite smith}', 'adding a marker is fine: none was broken');
});

test('replace with a regular expression: $1 groups, $&, $$, and $<name>; the marker rule still holds', () => {
  const c = compileFind('(?<first>\\w+) (\\w+)', { regex: true });
  const text = 'Ada Lovelace {cite ada lovelace}';
  const { matches } = searchText(text, c);
  const r = replaceMatches(text, matches, '$2, $<first> ($&) $$1 $9', rangesOf, { regex: true });
  assert.equal(r.text, 'Lovelace, Ada (Ada Lovelace) $1 $9 {cite ada lovelace}');
  assert.equal(r.refused.length, 1, 'the match inside the citation ("cite ada") stays');
  assert.equal(expandReplacement('$10', { start: 0, end: 1, groups: ['a'] }, 'x'), 'a0', '$10 with one group is $1 then 0');
  const lit = replaceMatches('a b', [{ start: 0, end: 3, groups: ['a'] }], '$1', () => []);
  assert.equal(lit.text, '$1', 'without regex, $1 is just text');
});

test('replace: a second pass finds nothing more to change (round trip)', () => {
  const text = 'colour and {cite colour2020} and colour';
  const once = replaceMatches(text, findAll(text, 'colour', { wholeWord: true }), 'color', rangesOf).text;
  const twice = replaceMatches(once, findAll(once, 'colour', { wholeWord: true }), 'color', rangesOf);
  assert.equal(twice.replaced, 0);
  assert.equal(twice.text, once);
  assert.equal(once, 'color and {cite colour2020} and color');
});

// ---------- The Find window (Randal, 24 Dec 2026): its options, status line, and place ----------

test('Find window: Case sensitive, Entire word, and Grep combine', () => {
  const text = 'Mask masks MASK mask-maker unmask\nmask';
  const at = (q, o) => findAll(text, q, o).map(m => m.start);
  assert.deepEqual(at('mask'), [0, 5, 11, 16, 29, 34], 'plain: case-insensitive, inside words too');
  assert.deepEqual(at('mask', { matchCase: true }), [5, 16, 29, 34]);
  assert.deepEqual(at('mask', { wholeWord: true }), [0, 11, 16, 34], 'a hyphen ends a word; “masks” and “unmask” are other words');
  assert.deepEqual(at('mask', { wholeWord: true, matchCase: true }), [16, 34]);
  assert.deepEqual(at('m\\w+k', { regex: true }), [0, 5, 11, 16, 21, 29, 34], 'grep: a pattern, inside words too (“masks”, “mak” of “maker”)');
  assert.deepEqual(at('m\\w+k', { regex: true, wholeWord: true, matchCase: true }), [16, 34], 'grep with Entire word and Case sensitive');
  assert.deepEqual(at('^mask', { regex: true }), [0, 34], 'grep: ^ is each line’s start');
  assert.deepEqual(at('mask$', { regex: true }), [29, 34], 'and $ each line’s end');
});

test('Find window: Wrap around on goes round; off stops at either end', () => {
  const m = [{ start: 2 }, { start: 10 }, { start: 20 }];
  assert.equal(nextMatch(m, 21), 0, 'wraps to the first by default');
  assert.equal(nextMatch(m, 21, { wrap: false }), -1);
  assert.equal(nextMatch(m, 2, { back: true }), 2, 'back from the first wraps to the last');
  assert.equal(nextMatch(m, 2, { back: true, wrap: false }), -1);
  assert.equal(nextMatch(m, 11, { wrap: false }), 2, 'within the text, Wrap around makes no difference');
  assert.equal(nextMatch(m, 11, { back: true, wrap: false }), 1);
  assert.equal(nextMatch([], 0), -1);
});

test('Find window: the status line', () => {
  assert.equal(findStatus({ query: 'x', count: 8 }), '8 matches found.');
  assert.equal(findStatus({ query: 'x', count: 1 }), '1 match found.');
  assert.equal(findStatus({ query: 'x', count: 8, at: 2 }), 'Match 3 of 8.');
  assert.equal(findStatus({ query: 'x', count: 0 }), 'No matches.');
  assert.equal(findStatus({ query: '' }), '', 'nothing typed: nothing said');
  assert.equal(findStatus({ query: 'a[', error: 'Not a valid pattern: x.' }), 'Not a valid pattern: x.', 'a grep error is said as it is');
  assert.match(findStatus({ query: 'x', count: 3, ended: 'next' }), /^No more matches after this point \(Wrap around is off\)\. 3 matches found\.$/);
  assert.match(findStatus({ query: 'x', count: 3, ended: 'previous' }), /before this point/);
  assert.match(findStatus({ query: 'x', count: 2, stopped: { at: 9 } }), /^2 matches found\. The pattern took too long/);
});

test('Find window: Find all lists each match with its line', () => {
  const text = 'one mask\ntwo\nthree masks and a mask';
  const rows = matchLines(text, findAll(text, 'mask'));
  assert.deepEqual(rows.map(r => [r.line, r.match]), [[1, 'mask'], [3, 'mask'], [3, 'mask']]);
  assert.equal(rows[0].before, 'one ');
  assert.equal(rows[1].after, 's and a mask');
  const long = 'x'.repeat(100) + 'mask' + 'y'.repeat(100);
  const [r] = matchLines(long, findAll(long, 'mask'), { around: 10 });
  assert.equal(r.before, '…' + 'x'.repeat(10));
  assert.equal(r.after, 'y'.repeat(10) + '…');
});

test('Find window: kept inside the browser window, and moved by the arrow keys', () => {
  const view = { width: 1000, height: 700 };
  const box = { width: 400, height: 300 };
  assert.deepEqual(clampPosition({ ...box, left: 100, top: 50 }, view), { left: 100, top: 50 }, 'inside: left where it is');
  assert.deepEqual(clampPosition({ ...box, left: -50, top: -20 }, view), { left: 8, top: 8 }, 'off the top left: brought back, with a margin');
  assert.deepEqual(clampPosition({ ...box, left: 900, top: 650 }, view), { left: 592, top: 392 }, 'off the bottom right: all of it back in');
  assert.deepEqual(clampPosition({ width: 1200, height: 900, left: 300, top: 300 }, view), { left: 8, top: 8 }, 'bigger than the window: its title bar stays reachable');
  assert.deepEqual(clampPosition({ ...box, left: NaN, top: undefined }, view), { left: 8, top: 8 }, 'no place yet: the top left');
  assert.deepEqual(clampPosition({ ...box, left: 10.6, top: 20.2 }, view, { margin: 0 }), { left: 11, top: 20 }, 'whole pixels');
  assert.deepEqual(nudgePosition({ left: 100, top: 100 }, 'ArrowRight'), { left: 100 + NUDGE.step, top: 100 });
  assert.deepEqual(nudgePosition({ left: 100, top: 100 }, 'ArrowUp', { shift: true }), { left: 100, top: 100 - NUDGE.big });
  assert.equal(nudgePosition({ left: 0, top: 0 }, 'Enter'), null);
});
