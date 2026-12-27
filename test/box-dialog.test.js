// The Box dialog's pure parts (src/editor/box-dialog.js): which fields are always in view and which are in its
// disclosures, the disclosures' one-line summaries, and the padding sizes it offers, with `padding:` read and written
// back unchanged. The dialog itself is checked in Chromium: test/browser/box.check.cjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BOX_TOP_FIELDS, BOX_GROUPS, PADDINGS, boxBorderSummary, boxLayoutSummary } from '../src/editor/box-dialog.js';
import { readBoxLine, writeBoxOpen, resolveBox, boxPresets, boxClasses, boxStyleVars, checkBoxOption, SIZES, BOX_OPTIONS } from '../src/editor/box.js';

const { presets } = boxPresets();
const box = line => resolveBox(readBoxLine(line), presets);

test('the groups: Preset, Title, and Label at the top; Border & fill; Layout with Padding; every option the dialog sets is in one place', () => {
  assert.deepEqual(BOX_TOP_FIELDS, ['preset', 'title', 'label']);
  assert.deepEqual(BOX_GROUPS.border, ['border', 'style', 'colour', 'fill']);
  assert.deepEqual(BOX_GROUPS.layout, ['width', 'float', 'align', 'padding']);
  const all = [...BOX_TOP_FIELDS, ...Object.values(BOX_GROUPS).flat()];
  assert.equal(new Set(all).size, all.length, 'no field twice');
  for (const k of BOX_OPTIONS.filter(k => k !== 'radius')) assert.ok(all.includes(k), k);
});

test('padding sizes: None, Tight, Normal, and Roomy are the words box.js already reads', () => {
  assert.deepEqual(PADDINGS.map(p => p.id), SIZES);
  assert.deepEqual(PADDINGS.map(p => p.label), ['None', 'Tight', 'Normal', 'Roomy']);
  for (const p of PADDINGS) assert.equal(checkBoxOption('padding', p.id).ok, true);
});

test('padding: read, drawn (a class, or a checked custom length), and written back unchanged; a second pass changes nothing', () => {
  for (const line of ['{box | padding:large}', '{box note | padding:1.5em | zz:kept}', '  { box |  padding: "2rem" | comment:"x" }']) {
    const once = writeBoxOpen(readBoxLine(line), {});
    assert.equal(once, line);
    assert.equal(writeBoxOpen(once, {}), once);
  }
  assert.ok(boxClasses(box('{box | padding:small}')).includes('di-box-padding-small'));
  const custom = box('{box | padding:1.5em}');
  assert.ok(boxClasses(custom).includes('di-box-padding-custom'));
  assert.deepEqual(boxStyleVars(custom), { '--di-box-padding': '1.5em' });
  assert.equal(box('{box | padding:url(x)}').padding, '', 'an unsafe value never reaches the page');
  // The dialog changes only padding, in place, and keeps the rest as written.
  const line = '{box read-aloud | zz:"a | b" | padding:small | float:right}';
  assert.equal(writeBoxOpen(readBoxLine(line), { padding: 'large' }), '{box read-aloud | zz:"a | b" | padding:large | float:right}');
  assert.equal(writeBoxOpen(readBoxLine(line), { padding: null }), '{box read-aloud | zz:"a | b" | float:right}');
  assert.equal(writeBoxOpen(readBoxLine('{box | title:A}'), { padding: '2em' }), '{box | title:A | padding:2em}');
});

test('Border & fill summary: what is drawn, the preset included', () => {
  assert.equal(boxBorderSummary(box('{box note}')), 'thin solid sky, fill sky');
  assert.equal(boxBorderSummary(box('{box read-aloud}')), 'medium double parchment, fill parchment');
  assert.equal(boxBorderSummary(box('{box}')), 'thin solid, no fill');
  assert.equal(boxBorderSummary(box('{box | border:3 | colour:#7a2e1f | fill:none}')), '3px solid #7a2e1f, no fill');
  assert.equal(boxBorderSummary(box('{box | style:none | fill:mint}')), 'no border, fill mint');
  assert.equal(boxBorderSummary(box('{box note | fill:url(x)}')), 'thin solid sky, fill sky', 'an invalid value is left out, as the page does');
});

test('Layout summary: placement, width, and padding', () => {
  assert.equal(boxLayoutSummary(box('{box}')), 'Full width, normal padding');
  assert.equal(boxLayoutSummary(box('{box sidebar}')), 'Floats right, 40% wide, normal padding');
  assert.equal(boxLayoutSummary(box('{box | float:left}')), 'Floats left, 40% wide, normal padding');
  assert.equal(boxLayoutSummary(box('{box | align:center | width:fit | padding:2em}')), 'Centered, fits the text, padding 2em');
  assert.equal(boxLayoutSummary(box('{box | width:full | padding:large}')), 'Full width, roomy padding');
  assert.equal(boxLayoutSummary(box('{box | align:right | width:30em | padding:none}')), 'At the right, 30em wide, no padding');
  assert.equal(boxLayoutSummary(box('{box | padding:small}')), 'Full width, tight padding');
});
