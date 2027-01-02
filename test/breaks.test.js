// Breaks ({break page}, {break column}, {break section | …}; src/editor/breaks.js): found only on a line of their own
// outside code, kept byte for byte (options too, and kinds not known), drawn as the data contract says, and written
// by the Break dialog with only what changed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { findBreaks, breakInsert, breakDeletion, breakHTML, breakLabel, breakChip, writeBreak, parseBreak } from '../src/editor/breaks.js';
import { validGap, readGap, columnStyleCSS, validLineWidth, validLineColor, readLineColor, lineLook } from '../src/editor/column-style.js';
import { printCSS, printHTML, paperArticle } from '../src/editor/print.js';
import { standaloneHTML } from '../src/editor/file-menu.js';
import { loadBlock, roundtripMarkdown } from './harness.js';

const root = new URL('..', import.meta.url).pathname;
const works = JSON.parse(fs.readFileSync(root + 'test/fixtures/works.json', 'utf8'));
globalThis.window = { DRAFT_WORKS: works };
const ctx = vm.createContext({ window: globalThis.window });
for (const f of ['src/editor/forms.js', 'src/blocks/citation.js', 'src/blocks/figure.js']) {
  vm.runInContext(fs.readFileSync(root + f, 'utf8'), Object.assign(ctx, { CMS: globalThis.window.CMS }));
}
const { renderArticle } = await import('../src/editor/editor.js');
const md = s => s.split(/\n{2,}/).map(p => (p.startsWith('<') || /^DRAFT/.test(p) ? p : `<p>${p}</p>`)).join('\n');

const PAGE = `# Letter

Dear editor, {cite bell-1992-ritual | cue:"Bell 1992" | locator:12}.

{break page}

## References

{cite endnote}

{break section | start:odd | columns:2 | tint:"yes"}

{figure /uploads/a.png | alt:"A mask" | caption:"End figure"}

{break column}

  {break section|start: continuous}  

{break rule | thickness:2}
`;

test('a page with breaks comes back byte for byte, and a second pass changes nothing', () => {
  for (const id of ['citation', 'figure']) {
    const block = loadBlock(root + `src/blocks/${id}.js`, works).components[id];
    const once = roundtripMarkdown(block, PAGE);
    assert.equal(once, PAGE, `${id}: unchanged`);
    assert.equal(roundtripMarkdown(block, once), once, `${id}: a second pass changes nothing`);
  }
  // The finder reads each break as it is written: kind, options, and spaces included.
  const found = findBreaks(PAGE);
  assert.deepEqual(found.map(b => b.raw), ['{break page}', '{break section | start:odd | columns:2 | tint:"yes"}', '{break column}',
    '  {break section|start: continuous}  ', '{break rule | thickness:2}']);
  assert.deepEqual(found.map(b => b.type), ['page', 'section', 'column', 'section', 'rule']);
  assert.deepEqual(found.map(b => [b.begins, b.columns]), [['new-page', null], ['odd', 2], ['new-page', null], ['continuous', null], ['new-page', null]]);
  for (const b of found) assert.equal(PAGE.slice(b.start, b.end), b.raw);
  // Options it doesn't know are kept, in place.
  assert.deepEqual(found[1].options.map(o => [o.raw, o.known]), [['start:odd', true], ['columns:2', true], ['tint:"yes"', false]]);
  // Nothing rewrites a line that wasn't changed: the dialog's own writing of each, unchanged, is what's there (trimmed).
  for (const b of found.filter(b => !/\|start: /.test(b.raw))) assert.equal(writeBreak(b, b), b.raw.trim());
});

test('not in code, and not when only mentioned in a line', () => {
  const text = [
    'Type {break page} on a line of its own.',
    '```', '{break page}', '```',
    '~~~~', '{break page}', '~~~', '{break page}', '~~~~',
    '    {break page}',
    '{break}', '{breaks page}', '{break Page}', '{break page now}', '> {break page}', '`{break page}`',
    '{break page}'
  ].join('\n');
  const found = findBreaks(text);
  assert.equal(found.length, 1);
  assert.equal(found[0].start, text.lastIndexOf('{break page}'));
  const r = renderArticle(text, { render: md });
  assert.equal(r.html.split('class="di-break ').length - 1, 1);
  assert.ok(r.html.includes('Type {break page} on a line of its own.'));
});

test('each kind\'s HTML: a labeled separator, with a class for its print rule', () => {
  const html = l => breakHTML(findBreaks(l)[0]);
  assert.equal(html('{break page}'), '<div class="di-break di-break-page" role="separator" aria-label="Page break"><span>Page break</span></div>');
  assert.equal(html('{break column}'), '<div class="di-break di-break-column" role="separator" aria-label="Column break"><span>Column break</span></div>');
  assert.equal(html('{break section}'), '<div class="di-break di-break-section di-break-start-new-page" role="separator" aria-label="Section break, new page"><span>Section break · new page</span></div>');
  assert.equal(html('{break section | start:even | columns:3}'), '<div class="di-break di-break-section di-break-start-even" role="separator" aria-label="Section break, even page, 3 columns"><span>Section break · even page · 3 columns</span></div>');
  assert.equal(html('{break rule}'), '<div class="di-break di-break-rule" role="separator" aria-label="Break: rule"><span>Break: rule</span></div>');
  // Values it doesn't know aren't applied (kept as written): columns:9 is more than six; start:sideways isn't a start.
  assert.equal(breakLabel(findBreaks('{break section | columns:9 | start:sideways}')[0]), 'Section break · new page');
  // Section options mean nothing on a page break.
  assert.equal(breakLabel(findBreaks('{break page | start:odd}')[0]), 'Page break');
  assert.equal(breakChip(findBreaks('{break column}')[0]).text, 'Column break');
});

test('the article: breaks between paragraphs, and a section with columns wrapped up to the next section break', () => {
  const P = l => breakHTML(findBreaks(l)[0]);
  const r = renderArticle('One.\n\n{break page}\n\nTwo.\n{break section | columns:2}\nThree.\n\n{break column}\n\nFour.\n\n{break section | start:continuous}\n\nFive.', { render: md });
  assert.equal(r.html, ['<p>One.</p>', P('{break page}'), '<p>Two.</p>', P('{break section | columns:2}'), '<div class="di-columns di-columns-2">',
    '<p>Three.</p>', P('{break column}'), '<p>Four.</p>', '</div>', P('{break section | start:continuous}'), '<p>Five.</p>'].join('\n'));
  assert.equal(r.words, 5, 'a break is not words');
  // Columns to the end of the article; and a section that changes from two columns to three.
  const s = renderArticle('A.\n\n{break section | columns:2}\n\nB.\n\n{break section | columns:3}\n\nC.', { render: md }).html;
  assert.equal(s.split('<div class="di-columns').length - 1, 2);
  assert.equal(s.split('</div>').length - 1, s.split('<div').length - 1, 'every wrapper is closed');
  assert.ok(s.endsWith('<p>C.</p>\n</div>'));
});

test('Insert, Break: its own paragraph at the cursor', () => {
  const put = (v, a, b, line) => { const p = breakInsert(v, a, b, line); return v.slice(0, a) + p.text + v.slice(b ?? a); };
  assert.equal(put('', 0), '{break page}\n\n');
  assert.equal(put('One.\n\nTwo.', 4), 'One.\n\n{break page}\n\nTwo.');
  assert.equal(put('One.\n\nTwo.', 6, 6, '{break section}'), 'One.\n\n{break section}\n\nTwo.');
  assert.equal(put('One. Two.', 5, 9, '{break column}'), 'One. \n\n{break column}\n\n');
  const p = breakInsert('One.', 4);
  assert.equal(p.caret, p.text.length, 'the cursor goes after it');
});

test('the dialog writes only what changed, and keeps what it doesn\'t know', () => {
  const b = findBreaks('{break section | columns:2 | tint:"yes"}')[0];
  const w = change => writeBreak({ ...b, ...change }, b);
  assert.equal(w({}), '{break section | columns:2 | tint:"yes"}');
  assert.equal(w({ begins: 'odd' }), '{break section | columns:2 | tint:"yes" | start:odd}');
  assert.equal(w({ columns: 3 }), '{break section | columns:3 | tint:"yes"}');
  assert.equal(w({ columns: 1 }), '{break section | tint:"yes"}', 'back to the default: taken out');
  assert.equal(w({ type: 'page' }), '{break page | tint:"yes"}', 'a page break has no section options');
  assert.equal(writeBreak({ type: 'section', begins: 'continuous', columns: 2 }), '{break section | start:continuous | columns:2}');
  assert.equal(writeBreak({ type: 'section', begins: 'new-page', columns: 1 }), '{break section}');
  // A value written explicitly as the default stays while it isn't changed; one it couldn't read is replaced when set.
  const c = findBreaks('{break section | start:new-page | columns:x}')[0];
  assert.equal(writeBreak({ ...c, columns: 2 }, c), '{break section | start:new-page | columns:2}');
  assert.equal(writeBreak({ ...c }, c), '{break section | start:new-page | columns:x}');
  // A kind it doesn't know, kept.
  const d = findBreaks('{break rule | thickness:2}')[0];
  assert.equal(writeBreak(d, d), '{break rule | thickness:2}');
  assert.deepEqual(parseBreak('section', '| start:"odd"').start, 'odd');
});

test('Delete takes out the line and one blank line', () => {
  const del = v => { const b = findBreaks(v)[0], d = breakDeletion(v, b); return v.slice(0, d.start) + v.slice(d.end); };
  assert.equal(del('One.\n\n{break page}\n\nTwo.'), 'One.\n\nTwo.');
  assert.equal(del('{break page}\n\nTwo.'), 'Two.');
  assert.equal(del('One.\n\n{break page}\n'), 'One.\n\n');
  assert.equal(del('One.\n{break page}\nTwo.'), 'One.\nTwo.');
});

test('first_page: a section option, read, drawn as data-di-first-page, written back as written, and kept by a second pass', () => {
  const line = '{break section | start:odd | first_page:no_header | keep:"me"}';
  const b = findBreaks(line)[0];
  assert.equal(b.firstPage, 'no_header');
  assert.deepEqual(b.options.map(o => [o.raw, o.known]), [['start:odd', true], ['first_page:no_header', true], ['keep:"me"', false]]);
  assert.equal(writeBreak(b, b), line, 'unchanged: byte for byte');
  const again = findBreaks(writeBreak(b, b))[0];
  assert.equal(writeBreak(again, again), line, 'a second pass changes nothing');
  assert.equal(writeBreak({ ...b, firstPage: 'blank' }, b), '{break section | start:odd | first_page:blank | keep:"me"}');
  assert.equal(writeBreak({ ...b, firstPage: null }, b), '{break section | start:odd | keep:"me"}', 'back to inheriting: taken out');
  assert.equal(writeBreak({ type: 'section', firstPage: 'same' }), '{break section | first_page:same}');
  assert.equal(findBreaks('{break section | first_page:sideways}')[0].firstPage, null, 'a value it doesn\'t know: kept as text, not used');
  assert.equal(writeBreak(findBreaks('{break section | first_page:sideways}')[0], findBreaks('{break section | first_page:sideways}')[0]), '{break section | first_page:sideways}');
  assert.equal(findBreaks('{break page | first_page:blank}')[0].firstPage, null, 'only a section has it');
  assert.match(breakHTML(b), / aria-label="Section break, odd page, no header on its first page" data-di-first-page="no_header"><span>/);
  assert.doesNotMatch(breakHTML(findBreaks('{break section}')[0]), /data-di-first-page/);
});

test('gap: and divider: on a section with columns: read, drawn, written back as written, and nothing without them', () => {
  for (const v of ['0', '1cm', '8mm', '0.5in', '18pt', '100mm']) assert.ok(validGap(v), v);
  for (const v of ['', '1', '1 cm', '-1mm', '101mm', '9in', '2rem', '1cm; color: red', '10%', undefined]) assert.ok(!validGap(v), String(v));
  const line = '{break section | columns:2 | gap:"1cm" | keep:"me" | divider:yes}';
  const b = findBreaks(line)[0], w = (change, was = b) => writeBreak({ ...was, ...change }, was);
  assert.deepEqual([b.gap, b.divider], ['1cm', true]);
  assert.equal(w({}), line, 'byte for byte');
  assert.equal(w({}, findBreaks(w({}))[0]), line, 'a second pass changes nothing');
  assert.equal(w({ gap: '8mm' }), '{break section | columns:2 | gap:8mm | keep:"me" | divider:yes}');
  assert.equal(w({ gap: null, divider: false }), '{break section | columns:2 | keep:"me"}');
  assert.equal(w({ columns: 1 }), '{break section | keep:"me"}', 'they go with the columns');
  assert.equal(w({ type: 'page' }), '{break page | keep:"me"}');
  assert.equal(writeBreak({ type: 'section', begins: 'odd', columns: 2 }, b), '{break section | columns:2 | gap:"1cm" | keep:"me" | divider:yes | start:odd}', 'a caller that doesn\'t know them drops neither');
  assert.equal(writeBreak({ type: 'section', columns: 3, gap: '0', divider: true }), '{break section | columns:3 | gap:0 | divider:yes}');
  for (const odd of ['{break section | columns:2 | gap:wide | divider:dotted}', '{break section | gap:1cm | divider:yes}', '{break section | columns:2 | divider:no}']) {
    const o = findBreaks(odd)[0];
    assert.equal(writeBreak(o, o), odd);
    assert.match(writeBreak({ ...o, begins: 'even' }, o), new RegExp('^' + odd.slice(0, -1).replace(/\|/g, '\\|')), 'kept when something else changes');
  }
  assert.match(breakLabel(b), /· 2 columns · 1cm gap · line between$/);
  assert.match(breakChip(b).explain, /in two columns 1cm apart with a line between them/);
  // Drawn: a class and an attribute, never a style attribute; only valid values; and nothing for a break without them.
  const html = l => renderArticle(`A.\n\n${l}\n\nB.`, { render: md }).html;
  const both = html(line);
  assert.match(both, /<div class="di-columns di-columns-2 di-columns-divider" data-di-column-gap="1cm">/);
  assert.doesNotMatch(both, /style=/);
  assert.match(html('{break section | columns:2 | gap:wide}'), /<div class="di-columns di-columns-2">/);
  assert.doesNotMatch(html('{break section | gap:1cm | divider:yes}'), /di-columns|1cm|line between/, 'no columns, nothing to set apart');
  assert.equal(columnStyleCSS(both), '.di-paper .di-columns-2[data-di-column-gap="1cm"] { column-gap: min(1cm, 25%); }\n.di-paper .di-columns-divider { column-rule: 1px solid #777; }');
  assert.equal(columnStyleCSS(html('{break section | columns:3 | gap:0}')), '.di-paper .di-columns-3[data-di-column-gap="0"] { column-gap: min(0px, 16.67%); }');
  assert.equal(columnStyleCSS('<div class="di-columns di-columns-2" data-di-column-gap="1cm; } body { color: red">'), '', 'checked again');
  const plain = html('{break section | columns:2}');
  assert.equal(columnStyleCSS(plain), '');
  assert.doesNotMatch(printCSS({ article: plain }), /column-rule|data-di-column-gap/);
  // On paper and in a downloaded page; the preview's own style is left off the paper copy.
  const live = both.replace('data-di-column-gap="1cm"', 'data-di-column-gap="1cm" style="column-gap: min(1cm, 25%);"');
  assert.equal(paperArticle(live), paperArticle(both));
  assert.ok(printHTML({ article: live }).includes('.di-paper .di-columns-2[data-di-column-gap="1cm"] { column-gap: min(1cm, 25%); }'));
  assert.ok(standaloneHTML({ article: both }).includes('.di-article .di-columns-divider { column-rule: 1px solid #777; }'));
});

test('orientation: a section\'s own way up: read, drawn, written back as written, and not for a continuous one', () => {
  const line = '{break section | columns:2 | orientation:"landscape" | keep:"me"}', b = findBreaks(line)[0];
  const w = (change, was = b) => writeBreak({ ...was, ...change }, was);
  assert.equal(b.orientation, 'landscape');
  assert.equal(w({}), line, 'byte for byte');
  assert.equal(w({}, findBreaks(w({}))[0]), line, 'a second pass changes nothing');
  assert.equal(w({ orientation: 'portrait' }), '{break section | columns:2 | orientation:portrait | keep:"me"}');
  assert.equal(w({ orientation: null }), '{break section | columns:2 | keep:"me"}');
  assert.equal(w({ begins: 'continuous' }), '{break section | columns:2 | keep:"me" | start:continuous}', 'it goes when it stops being read');
  assert.equal(w({ type: 'page' }), '{break page | keep:"me"}');
  assert.equal(writeBreak({ type: 'section', begins: 'odd', columns: 2 }, b), line.replace('}', ' | start:odd}'), 'a caller that doesn\'t know it keeps it');
  assert.equal(writeBreak({ type: 'section', orientation: 'landscape' }), '{break section | orientation:landscape}');
  for (const odd of ['{break section | orientation:sideways}', '{break section | start:continuous | orientation:landscape}', '{break page | orientation:landscape}']) {
    const o = findBreaks(odd)[0];
    assert.equal(writeBreak(o, o), odd);
    assert.doesNotMatch(breakHTML(o), /data-di-orientation|landscape<|sideways/);
  }
  const cont = findBreaks('{break section | start:continuous | orientation:landscape}')[0];
  assert.equal(writeBreak({ ...cont, columns: 2 }, cont), '{break section | start:continuous | orientation:landscape | columns:2}', 'never read there, so not dropped');
  assert.match(breakLabel(b), /· new page · 2 columns · landscape$/);
  assert.match(breakChip(b).explain, /on landscape pages/);
  assert.match(breakHTML(findBreaks('{break section | orientation:landscape}')[0]), /aria-label="Section break, new page, landscape" data-di-orientation="landscape">/);
  assert.doesNotMatch(breakHTML(findBreaks('{break section}')[0]), /orientation/);
});

test('the line\'s look and balance: read, drawn only from checked values, and written back as written', () => {
  for (const v of ['1pt', '0.5pt', '2px', '1mm', '12pt']) assert.ok(validLineWidth(v), v);
  for (const v of ['', '0', '0pt', '2', '13pt', '1rem', '1pt; color: red', undefined]) assert.ok(!validLineWidth(v), String(v));
  for (const v of ['rose', 'ink', '#7a2e1f', 'teal', 'rgb(1, 2, 3)']) assert.ok(validLineColor(v), v);
  for (const v of ['', 'transparent', 'url(x)', 'red; x: y', 'var(--x)']) assert.ok(!validLineColor(v), v);
  // As typed (Randal, 2 Jan 2027): three digits, any notation, palette names in any case, and a # left out is put in.
  for (const [typed, color, guessed] of [['#73a', '#73a', false], [' 73a ', '#73a', true], ['7A2E1F', '#7A2E1F', true], ['Rose', 'rose', false], ['Teal', 'Teal', false], ['oklch(60% .15 30)', 'oklch(60% .15 30)', false]])
    assert.deepEqual(readLineColor(typed), { color, guessed, ok: true }, typed);
  for (const v of ['reddish', '7a2e1', '#12', 'url(x)']) assert.equal(readLineColor(v).ok, false, v);
  for (const v of ['#73a', 'oklch(60% .15 30 / 50%)', 'rgb(1, 2, 3)', 'color(display-p3 1 .5 0)']) {
    const t = writeBreak({ ...findBreaks('{break section | columns:2 | divider:yes}')[0], lineColor: v }, findBreaks('{break section | columns:2 | divider:yes}')[0]);
    assert.equal(findBreaks(t)[0].lineColor, v, t); assert.equal(writeBreak(findBreaks(t)[0], findBreaks(t)[0]), t);
  }
  const line = '{break section | columns:2 | divider:yes | divider_width:"2pt" | keep:"me" | divider_style:dashed | divider_color:rose | balance:no}';
  const b = findBreaks(line)[0], w = (change, was = b) => writeBreak({ ...was, ...change }, was);
  assert.deepEqual([b.lineWidth, b.lineStyle, b.lineColor, b.balance], ['2pt', 'dashed', 'rose', false]);
  assert.equal(w({}), line, 'byte for byte');
  assert.equal(w({}, findBreaks(w({}))[0]), line);
  assert.equal(w({ lineStyle: null, lineColor: '#7a2e1f' }), '{break section | columns:2 | divider:yes | divider_width:"2pt" | keep:"me" | divider_color:#7a2e1f | balance:no}');
  assert.equal(w({ divider: false }), '{break section | columns:2 | keep:"me" | balance:no}', 'the look goes with the line');
  assert.equal(w({ balance: true }), line.replace(' | balance:no', ''));
  assert.equal(w({ columns: 1 }), '{break section | keep:"me"}');
  assert.equal(writeBreak({ type: 'section', begins: 'odd', columns: 2 }, b), line.replace('}', ' | start:odd}'), 'a caller that doesn\'t know them drops none');
  for (const odd of ['{break section | columns:2 | divider_width:2pt | divider_color:rose}', '{break section | balance:no}', '{break section | columns:2 | divider:yes | divider_style:wavy | divider_width:99pt | divider_color:url(x) | balance:perhaps}',
    '{break section | columns:2 | divider:yes | divider_style:solid | balance:yes}']) {
    const o = findBreaks(odd)[0];
    assert.equal(writeBreak(o, o), odd);
    assert.match(writeBreak({ ...o, begins: 'even' }, o), new RegExp('^' + odd.slice(0, -1).replace(/[|()]/g, '\\$&')), 'kept when something else changes');
  }
  assert.match(breakLabel(b), /2pt dashed rose line between · each column filled in turn$/);
  assert.match(breakChip(b).explain, /with a 2pt dashed rose line between them, each filled before the next/);
  const html = l => renderArticle(`A.\n\n${l}\n\nB.`, { render: md }).html, drawn = html(line);
  assert.match(drawn, /<div class="di-columns di-columns-2 di-columns-divider di-columns-fill" data-di-divider-width="2pt" data-di-divider-style="dashed" data-di-divider-color="rose">/);
  assert.match(html('{break section | columns:2 | divider:yes | divider_style:wavy | divider_color:url(x)}'), /<div class="di-columns di-columns-2 di-columns-divider">/);
  assert.match(html('{break section | columns:2 | divider_width:2pt}'), /<div class="di-columns di-columns-2">/, 'no line, no look');
  assert.match(columnStyleCSS(drawn), /\[data-di-divider-width="2pt"\]\[data-di-divider-style="dashed"\]\[data-di-divider-color="rose"\] \{ column-rule: max\(1px, 2pt\) dashed var\(--di-line-rose, #b5545c\); --di-rule-width: 2pt;/);
  assert.doesNotMatch(columnStyleCSS(drawn.replace('data-di-divider-color="rose"', 'data-di-divider-color="red; } body { color: red"')), /body/, 'checked again');
  assert.deepEqual(lineLook({ style: 'double' }), { width: '2.25pt', style: 'double', color: null });
  assert.equal(lineLook({ width: '6pt', gap: '1mm' }).width, 'min(6pt, 1mm)', 'never wider than the gap');
});

test('readGap: a number alone gets the unit its writer expects, and the unit is always written', () => {
  const g = (v, l) => readGap(v, l).gap;
  for (const l of ['en-GB', 'fr-CA', 'de-DE', 'fr', '', undefined]) assert.deepEqual(['1', '1.5', '3', '8', '12'].map(v => g(v, l)), ['1cm', '1.5cm', '3cm', '8mm', '12mm'], String(l));
  assert.deepEqual(['1', '.5', '0,5', '18'].map(v => g(v, 'en-US')), ['1in', '0.5in', '0.5in', '18pt']);
  assert.equal(g('1,5', 'de-DE'), '1.5cm');
  for (const [v, want] of [['1 cm', '1cm'], ['8MM', '8mm'], ['0', '0'], ['0.0', '0'], ['.5in', '0.5in']]) assert.deepEqual(readGap(v, 'en-US'), { gap: want, guessed: false, ok: true }, v);
  assert.deepEqual(readGap('  '), { gap: null, guessed: false, ok: true });
  assert.equal(readGap('1', 'en-US').guessed, true);
  for (const v of ['wide', '-1', '1rem', '400', '1cm; color: red', '1.2.3']) assert.equal(readGap(v, 'en-GB').ok, false, v);
  // In the article itself a number alone is still no gap: it would mean something else on another reader's computer.
  assert.equal(parseBreak('{break section | columns:2 | gap:1}').gap, null);
});

test('a section with its own way up and its columns\' look: both are kept, whichever one changes', () => {
  const line = '{break section | columns:2 | divider:yes | divider_color:rose | orientation:landscape | balance:no}', b = findBreaks(line)[0];
  const w = change => writeBreak({ ...b, ...change }, b);
  assert.equal(w({}), line);
  assert.equal(w({ lineColor: 'sky' }), line.replace('rose', 'sky'));
  assert.equal(w({ orientation: 'portrait' }), line.replace('landscape', 'portrait'));
  assert.equal(w({ columns: 1 }), '{break section | orientation:landscape}');
  assert.equal(w({ begins: 'continuous' }), '{break section | columns:2 | divider:yes | divider_color:rose | balance:no | start:continuous}');
  assert.match(breakLabel(b), /rose line between · each column filled in turn · landscape$/);
});
