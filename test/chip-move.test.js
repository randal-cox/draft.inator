// Moving a chip (src/editor/chip-move.js): Tidy view's drag and Alt+Shift+Arrow. The tag's bytes never change; only a
// single space beside it, or the blank line around a block, is added or taken away; the move is one replacement (one
// transaction, one Undo step); a box's start stays above its end.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moveChip, inlineTarget, lineTarget, stepChip, isLineChip, LINE_KINDS } from '../src/editor/chip-move.js';

const CITE = '{cite bell-1992 | cue:"Bell 1992" | page:94 | odd:"kept, unknown option"}';
const chipOf = (text, tag, kind, from = 0) => { const a = text.indexOf(tag, from); return { from: a, to: a + tag.length, kind }; };
// What the one replacement does, applied to the text: the same as the result.
const applied = (text, r) => r.changes.reduce((t, c) => t.slice(0, c.from) + c.insert + t.slice(c.to), text);
const tagsIn = (text, tag) => text.split(tag).length - 1;

test('a citation dragged into another sentence keeps its exact bytes, with one space either side as needed', () => {
  const t = `The bell tolls ${CITE}. The water is cold.`;
  const c = chipOf(t, CITE, 'citation');
  const r = moveChip(t, c, inlineTarget(t, t.indexOf('cold') + 4, { chips: [c], chip: c }), { chips: [c] });
  assert.equal(r.text, `The bell tolls. The water is cold ${CITE}.`);
  assert.equal(r.text.slice(r.from, r.to), CITE, 'from and to say where it is now');
  assert.equal(tagsIn(r.text, CITE), 1);
  assert.equal(r.changes.length, 1, 'one replacement: one transaction');
  assert.equal(applied(t, r), r.text);
  assert.equal(r.line, false);
});

test('a drop in the middle of a word goes to its nearer end, never splitting it', () => {
  const t = `Alpha ${CITE} beta gamma.`;
  const c = chipOf(t, CITE, 'citation');
  const mid = t.indexOf('gamma') + 1;   // g|amma: nearer its start
  assert.equal(inlineTarget(t, mid, { chips: [c], chip: c }), t.indexOf('gamma'));
  const late = t.indexOf('gamma') + 4;   // gamm|a: nearer its end
  assert.equal(inlineTarget(t, late, { chips: [c], chip: c }), t.indexOf('gamma') + 5);
  assert.equal(moveChip(t, c, t.indexOf('gamma'), { chips: [c] }).text, `Alpha beta ${CITE} gamma.`);
});

test('spacing: no double space left behind, no word glued to the tag, none before a full stop', () => {
  const t = `One ${CITE} two three.`;
  const c = chipOf(t, CITE, 'citation');
  assert.equal(moveChip(t, c, t.indexOf('.'), { chips: [c] }).text, `One two three ${CITE}.`);
  assert.equal(moveChip(t, c, 0, { chips: [c] }).text, `${CITE} One two three.`);
  const u = `(${CITE} see) more.`;
  const d = chipOf(u, CITE, 'citation');
  assert.equal(moveChip(u, d, u.indexOf('more') + 4, { chips: [d] }).text, '(see) more ' + CITE + '.');
});

test('a drop where it already is changes nothing; a drop inside another chip goes to its nearer edge', () => {
  const other = '{cite cox-1995 | cue:"Cox 1995"}';
  const t = `A ${CITE} b ${other} c.`;
  const c = chipOf(t, CITE, 'citation'), o = chipOf(t, other, 'citation');
  assert.equal(moveChip(t, c, c.from, { chips: [c, o] }), null);
  assert.equal(moveChip(t, c, c.to, { chips: [c, o] }), null);
  assert.equal(inlineTarget(t, o.from + 3, { chips: [c, o], chip: c }), o.from);
  assert.equal(inlineTarget(t, o.to - 3, { chips: [c, o], chip: c }), o.to);
});

test('an inline chip can’t be dropped on a box or break line, or in code', () => {
  const t = `Text ${CITE} here.\n\n{break page}\n\nSome \`code here\` too.`;
  const c = chipOf(t, CITE, 'citation'), b = chipOf(t, '{break page}', 'break');
  assert.equal(inlineTarget(t, b.from + 3, { chips: [c, b], chip: c }), null);
  assert.equal(inlineTarget(t, t.indexOf('here`'), { chips: [c, b], chip: c }), null);
});

test('a second move back is the first undone: the text is as it was', () => {
  const t = `The bell water ${CITE}. Nobody answers it.`;
  let c = chipOf(t, CITE, 'citation'), now = t;
  const seen = [];
  for (const dir of ['right', 'right', 'right']) { const r = stepChip(now, c, dir, { chips: [c] }); now = r.text; c = { ...c, from: r.from, to: r.to }; seen.push(now); }
  assert.deepEqual(seen, [`The bell water. ${CITE} Nobody answers it.`, `The bell water. Nobody ${CITE} answers it.`, `The bell water. Nobody answers ${CITE} it.`]);
  for (const _ of [1, 2, 3]) { const r = stepChip(now, c, 'left', { chips: [c] }); now = r.text; c = { ...c, from: r.from, to: r.to }; }
  assert.equal(now, t);
});

test('the keyboard stops at a paragraph’s end, and only moves inline chips left and right', () => {
  const t = `Ends here ${CITE}.\n\nNext paragraph.`;
  const c = chipOf(t, CITE, 'citation');
  assert.equal(stepChip(t, c, 'right', { chips: [c] }), null);
  assert.equal(stepChip(t, c, 'down', { chips: [c] }), null);
});

test('a {break page} moves as its own paragraph between paragraphs, with one blank line around it', () => {
  const t = 'One.\n\n{break page | odd:x}\n\nTwo two.\n\nThree.\n';
  const b = chipOf(t, '{break page | odd:x}', 'break');
  assert.ok(isLineChip(t, b));
  const down = stepChip(t, b, 'down', { chips: [b] });
  assert.equal(down.text, 'One.\n\nTwo two.\n\n{break page | odd:x}\n\nThree.\n');
  assert.equal(down.text.slice(down.from, down.to), '{break page | odd:x}');
  assert.equal(down.line, true);
  const end = stepChip(down.text, { ...b, from: down.from, to: down.to }, 'down', { chips: [] });
  assert.equal(end.text, 'One.\n\nTwo two.\n\nThree.\n\n{break page | odd:x}\n');
  // Dropped in the middle of a paragraph: the nearest gap between paragraphs.
  const mid = lineTarget(t, t.indexOf('two.') + 3, { chip: b, chips: [b] });   // nearer the paragraph's end
  assert.equal(moveChip(t, b, mid, { chips: [b] }).text, 'One.\n\nTwo two.\n\n{break page | odd:x}\n\nThree.\n');
  assert.equal(moveChip(t, b, 0, { chips: [b] }).text, '{break page | odd:x}\n\nOne.\n\nTwo two.\n\nThree.\n');
  for (const r of [down, end]) assert.equal(r.changes.length, 1);
});

test('a figure line moves whole; nothing goes between a table’s rows', () => {
  const fig = '{figure /uploads/a.png | caption:"A mask" | label:fig:mask}';
  const t = `Intro.\n\n${fig}\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\nEnd.`;
  const f = chipOf(t, fig, 'figure');
  const tb = { from: t.indexOf('| a'), to: t.indexOf('| 2 |') + 5, kind: 'table' };
  const at = lineTarget(t, t.indexOf('|---'), { chip: f, chips: [f, tb] });
  assert.ok(at === tb.from || at === tb.to + 1, 'before or after the table, not inside it');
  const r = moveChip(t, f, tb.to + 1, { chips: [f, tb] });
  assert.equal(r.text, `Intro.\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n${fig}\n\nEnd.`);
});

test('a box’s start and end move a line at a time, and a start never goes below its end', () => {
  const open = '{box note | title:"Bells" | mystery:kept}';
  const t = `Intro.\n\n${open}\nA\nB\n{box end}\n\nAfter.`;
  const o = chipOf(t, open, 'box'), e = chipOf(t, '{box end}', 'box-end'), chips = [o, e];
  assert.equal(stepChip(t, o, 'down', { chips }).text, `Intro.\n\nA\n${open}\nB\n{box end}\n\nAfter.`);
  assert.equal(stepChip(t, e, 'up', { chips }).text, `Intro.\n\n${open}\nA\n{box end}\nB\n\nAfter.`);
  assert.equal(stepChip(t, e, 'down', { chips }).text, `Intro.\n\n${open}\nA\nB\n\n{box end}\nAfter.`);
  const refused = moveChip(t, o, t.length, { chips });
  assert.match(refused.refused, /start has to stay above its end/);
  const endUp = moveChip(t, e, 0, { chips });
  assert.match(endUp.refused, /end has to stay below its start/);
  // Stepping the start down: B, then the line before its end is as far as it goes.
  let now = t, c = o;
  for (;;) { const r = stepChip(now, c, 'down', { chips: [c, chipOf(now, '{box end}', 'box-end')] }); if (!r || r.refused) { assert.ok(r?.refused); break; } now = r.text; c = { ...c, from: r.from, to: r.to }; }
  assert.equal(now, `Intro.\n\nA\nB\n${open}\n{box end}\n\nAfter.`);
});

test('with Alt, a box’s start brings the whole box: start, text, and end', () => {
  const open = '{box note}';
  const t = `Intro.\n\n${open}\nA\n{box end}\n\nMiddle.\n\nAfter.\n`;
  const o = chipOf(t, open, 'box'), e = chipOf(t, '{box end}', 'box-end'), chips = [o, e];
  const at = lineTarget(t, t.indexOf('After'), { chip: o, chips, whole: true });
  const r = moveChip(t, o, at, { chips, whole: true });
  assert.equal(r.text, `Intro.\n\nMiddle.\n\n${open}\nA\n{box end}\n\nAfter.\n`);
  assert.equal(r.text.slice(r.from, r.to), open);
});

test('a box can’t be moved inside another', () => {
  const t = 'P.\n\n{box}\nA\n{box end}\n\n{box note}\nB\nC\n{box end}\n';
  const o = chipOf(t, '{box}', 'box'), e1 = chipOf(t, '{box end}', 'box-end');
  const o2 = chipOf(t, '{box note}', 'box'), e2 = chipOf(t, '{box end}', 'box-end', e1.to);
  const r = moveChip(t, o, t.indexOf('C\n'), { chips: [o, e1, o2, e2], whole: true });
  assert.ok(r === null || r.refused, 'refused (or no gap there)');
  const s = moveChip(t, e1, t.indexOf('C\n'), { chips: [o, e1, o2, e2] });
  assert.ok(s.refused);
});

test('every kind that sits on its own line is a line kind', () => {
  assert.deepEqual([...LINE_KINDS].sort(), ['box', 'box-end', 'break', 'figure', 'table']);
  assert.equal(isLineChip('a {break page} b', { from: 2, to: 14, kind: 'break' }), false, 'not alone on its line');
});

test('round trip: moving there and back gives the text back byte for byte', () => {
  const t = `Alpha beta ${CITE} gamma.\n\nDelta epsilon.\n\n{break column}\n\nZeta.`;
  const c = chipOf(t, CITE, 'citation');
  const there = moveChip(t, c, t.indexOf('epsilon'), { chips: [c] });
  const back = moveChip(there.text, { ...c, from: there.from, to: there.to }, there.text.indexOf(' gamma'), { chips: [] });
  assert.equal(back.text, t);
  const b = chipOf(t, '{break column}', 'break');
  const up = moveChip(t, b, t.indexOf('Delta'), { chips: [b] });
  const down = moveChip(up.text, { ...b, from: up.from, to: up.to }, up.text.indexOf('Zeta'), { chips: [] });
  assert.equal(down.text, t);
});
