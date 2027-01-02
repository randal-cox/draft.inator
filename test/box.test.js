// Boxes ({box …} … {box end}; src/editor/box.js): found only as block lines outside code, kept byte for byte (options
// this doesn't know too), written back with only what changed, checked so nothing unsafe reaches the page, and drawn
// as the data contract says, with citations, footnotes, and math inside numbered in their places.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { Marked } from '../demo/vendor/marked/marked.esm.js';
import { markdownExtras } from '../src/editor/markdown-extras.js';
import { findBoxes, readBoxLine, writeBoxOpen, resolveBox, boxPresets, boxOpenHTML, boxClasses, boxStyleVars, safeColor, checkBoxOption,
  decodeValue, encodeValue, splitSegments, boxInsert, boxUnwrap, boxChips, boxLabel, boxAt, applyBoxStyles, hasBoxes, BOX_CSS, BOX_END, PRESETS } from '../src/editor/box.js';
import { numberDocument } from '../src/editor/numbering.js';
import { standaloneHTML } from '../src/editor/file-menu.js';

const root = new URL('..', import.meta.url).pathname;
const works = JSON.parse(fs.readFileSync(root + 'test/fixtures/works.json', 'utf8'));
globalThis.window = globalThis.window || {};
Object.assign(globalThis.window, { DRAFT_WORKS: works });
const ctx = vm.createContext({ window: globalThis.window });
for (const f of ['src/editor/forms.js', 'src/blocks/citation.js', 'src/blocks/figure.js']) {
  vm.runInContext(fs.readFileSync(root + f, 'utf8'), Object.assign(ctx, { CMS: globalThis.window.CMS }));
}
const { renderArticle } = await import('../src/editor/editor.js');
const marked = () => { const m = new Marked({ gfm: true }); m.use(markdownExtras(m)); return s => m.parse(s); };

const PAGE = `# The sunken bell

Before the boxes, a citation {cite bell-1992-ritual | cue:"Bell 1992"}.

{box | title:"Read aloud" | border:2 | style:solid | fill:parchment | width:fit | float:right}
The bell tolls *twice* beneath the black water[^1].
{box end}

  { box read-aloud |label:box:bell|  color:#7A2E1F | zz:"kept | as written" | flag | comment:"for the GM" }
- One
- Two, with $x^2$
{box end}

\`\`\`
{box}
not a box
{box end}
\`\`\`

{box note | title:"See {cite bell-1992-ritual | cue:"a|b"} and $a|b$" | color:"rgb(10 20 30)"}
Inside.
{box end}

[^1]: A note from inside a box.
`;

test('boxes are found as block lines outside code, and every line is kept byte for byte', () => {
  const { boxes, problems } = findBoxes(PAGE);
  assert.equal(boxes.length, 3);
  assert.deepEqual(problems, []);
  assert.equal(boxes[0].box.title, 'Read aloud');
  assert.equal(boxes[0].box.float, 'right');
  assert.equal(boxes[1].open.line.head, 'read-aloud');
  assert.equal(boxes[1].box.title, 'Read aloud', 'the preset gives the title');
  assert.equal(boxes[1].box.label, 'box:bell');
  assert.equal(boxes[2].box.title, 'See {cite bell-1992-ritual | cue:"a|b"} and $a|b$', 'a whole tag and math are opaque inside a value');
  assert.equal(boxes[2].box.color, 'rgb(10 20 30)', 'color is read as color');
  for (const b of boxes) assert.equal(PAGE.slice(b.start, b.end), b.raw);
  assert.ok(!boxes.some(b => b.raw.includes('not a box')), 'fenced code is never read');
  assert.equal(hasBoxes('No boxes here.'), false);
});

test('round trip: writing every opener back with no changes is byte-identical, and a second pass changes nothing', () => {
  const once = PAGE.split('\n').map(l => (readBoxLine(l)?.type === 'open' ? writeBoxOpen(readBoxLine(l), {}) : l)).join('\n');
  assert.equal(once, PAGE);
  const twice = once.split('\n').map(l => (readBoxLine(l)?.type === 'open' ? writeBoxOpen(l, {}) : l)).join('\n');
  assert.equal(twice, once);
  // Changes that are what's written already are no change.
  const line = PAGE.split('\n').find(l => l.includes('read-aloud'));
  assert.equal(writeBoxOpen(line, { label: 'box:bell', head: 'read-aloud', color: '#7A2E1F' }), line);
});

test('a dialog edit rewrites only the options it changed, in place; unknown options, comment:, and spelling are kept', () => {
  const line = '  { box read-aloud |label:box:bell|  color:#7A2E1F | zz:"kept | as written" | flag | comment:"for the GM" }  ';
  const r = readBoxLine(line);
  assert.deepEqual(r.options.filter(o => !o.known).map(o => o.raw), ['zz:"kept | as written"', 'flag', 'comment:"for the GM"']);
  const next = writeBoxOpen(r, { color: 'sky', float: 'left' });
  assert.equal(next, '  { box read-aloud |label:box:bell|  color:sky | zz:"kept | as written" | flag | comment:"for the GM" | float:left}  ',
    'color changed where it was; float added at the end');
  assert.equal(writeBoxOpen(next, {}), next, 'a second pass changes nothing');
  assert.equal(writeBoxOpen(next, { color: 'sky', float: 'left' }), next, 'the same edit again changes nothing');
  const removed = writeBoxOpen(r, { label: null, head: '' });
  assert.equal(removed, '  { box |  color:#7A2E1F | zz:"kept | as written" | flag | comment:"for the GM" }  ');
  assert.equal(writeBoxOpen('{box | color:red}', { color: 'blue' }), '{box | color:blue}', 'the key keeps its spelling');
  assert.equal(writeBoxOpen('{box}', { title: 'A "quoted" {Word} and {ref box:a}', fill: 'mint' }), '{box | title:"A \\"quoted\\" \\{Word\\} and {ref box:a}" | fill:mint}');
  assert.equal(writeBoxOpen('{box title:"x"}', { head: 'note' }), '{box note | title:"x"}', 'a preset goes before options written without one');
  assert.equal(writeBoxOpen(null, { head: 'sidebar', title: 'Spells', width: '30%' }), '{box sidebar | title:Spells | width:30%}');
});

test('values: quoting and escaping as the tag language says', () => {
  assert.deepEqual(splitSegments(' | title:"a|b" | x:\\| | y:{ref a|b} | z:$a|b$'), [' ', ' title:"a|b" ', ' x:\\| ', ' y:{ref a|b} ', ' z:$a|b$']);
  assert.deepEqual(decodeValue('"a \\" b \\\\ c \\| d \\* e"'), { value: 'a " b \\ c | d \\* e', quoted: true });
  assert.equal(decodeValue('"open').error, 'A quote isn\'t closed.');
  assert.equal(decodeValue('"a" b').error, 'Something follows the closing quote.');
  assert.equal(decodeValue('  bare words  ').value, 'bare words');
  assert.equal(encodeValue('parchment'), 'parchment');
  assert.equal(encodeValue('40%'), '40%');
  assert.equal(encodeValue('Read aloud'), '"Read aloud"');
  assert.equal(encodeValue(''), '""');
  for (const v of ['A "b" \\ c', 'x | y ; z', 'see {cite a | cue:"b"} and $x|y$', 'a } b {']) assert.equal(decodeValue(encodeValue(v)).value, v.replace(/ +/g, ' '));
});

test('validation: unsafe fills and colors are refused, kept in the text, reported, and never reach the page', () => {
  for (const ok of ['#fff', '#F6EDD6', '#f6edd680', 'rgb(1, 2, 3)', 'rgba(1,2,3,.5)', 'rgb(1 2 3 / 50%)', 'hsl(30 50% 40%)', 'hsla(30, 50%, 40%, 0.3)', 'rebeccapurple', 'Red',
    '#73a', 'hwb(194 0% 0%)', 'lab(50% 40 -20)', 'lch(52% 72 50deg / .5)', 'oklab(40% .1 .1)', 'oklch(60% .15 30)', 'rgb(none 0 0)', 'color(display-p3 1 .5 0 / 50%)'])
    assert.ok(safeColor(ok), ok);
  for (const bad of ['url(x)', 'red;background:url(x)', 'var(--x)', 'expression(alert(1))', '#12345', 'rgb(1,2)', 'red /* */', 'calc(1px)', 'oklch(60%, .15, 30)', 'oklch(from red l c h)', 'color(url(x) 1 1 1)', 'color-mix(in srgb, red, var(--x))', 'lab(1 2)', '"red"', 'inherit', 'currentcolor', 'red}body{display:none'])
    assert.equal(safeColor(bad), null, bad);
  const line = '{box | fill:"red;background:url(https://example.org/x)" | color:var(--evil) | width:300% | border:99 | radius:x | padding:3vh | align:middle | float:up | style:groove | label:spell}';
  const r = readBoxLine(line);
  assert.equal(r.options.filter(o => !o.ok).length, 10);
  assert.equal(r.problems.length, 10);
  assert.equal(writeBoxOpen(r, {}), line, 'kept as written');
  const html = boxOpenHTML(resolveBox(r));
  assert.equal(html, '<aside class="di-box" aria-label="Box">', 'none of it reaches the page');
  assert.ok(checkBoxOption('border', '2').ok && checkBoxOption('border', '2px').ok && checkBoxOption('border', 'thick').ok);
  assert.ok(checkBoxOption('width', '66%').ok && checkBoxOption('width', '30em').ok && checkBoxOption('width', '60ch').ok && checkBoxOption('width', 'fit').ok);
  assert.ok(!checkBoxOption('width', '5%').ok && !checkBoxOption('width', '30px').ok);
  assert.equal(checkBoxOption('align', 'center').value, 'center');
  // center is the only spelling (Randal, 26 Dec 2026): centre is refused as any unknown word is, and never guessed.
  assert.deepEqual(checkBoxOption('align', 'centre'), { ok: false, message: 'align: left, center, or right; not centre.' });
  const old = resolveBox(readBoxLine('{box | align:centre}'));
  assert.deepEqual(boxClasses(old), ['di-box'], 'not drawn as centered');
  assert.deepEqual(boxClasses(resolveBox(readBoxLine('{box | align:center}'))), ['di-box', 'di-box-align-center']);
  // Presets from a site are checked the same way.
  const { presets, problems } = boxPresets({ presets: { spell: { title: 'Spell', fill: 'url(x)', border: 'thin', onclick: 'x' }, 'Bad Name': {} } });
  assert.deepEqual(presets.spell, { label: 'spell', title: 'Spell', border: 'thin' });
  assert.equal(problems.length, 3);
});

test('drawn HTML: an aside named by its title, classes for words, custom values as data attributes only', () => {
  const { boxes } = findBoxes(PAGE);
  assert.equal(boxOpenHTML(boxes[0].box, { id: 'di-box-1' }),
    '<aside class="di-box di-box-border-custom di-box-style-solid di-box-fill-parchment di-box-width-fit di-box-float-right di-box-titled" aria-labelledby="di-box-1-title" data-di-box-border="2px"><p class="di-box-title" id="di-box-1-title">Read aloud</p>');
  assert.equal(boxOpenHTML(boxes[1].box),
    '<aside class="di-box di-box-preset-read-aloud di-box-border-medium di-box-style-double di-box-color-custom di-box-fill-parchment di-box-radius-small di-box-titled" id="box:bell" aria-labelledby="box:bell-title" data-di-box-color="#7a2e1f"><p class="di-box-title" id="box:bell-title">Read aloud</p>');
  assert.deepEqual(boxStyleVars(boxes[1].box), { '--di-box-color': '#7a2e1f' });
  assert.ok(!/style=/.test(boxOpenHTML(boxes[1].box)), 'never a style attribute (a strict security policy refuses them)');
  const none = resolveBox(readBoxLine('{box | float:left | align:center}'));
  assert.deepEqual(boxClasses(none), ['di-box', 'di-box-float-left'], 'align is for boxes that don\'t float');
  assert.equal(boxOpenHTML(resolveBox(readBoxLine('{box warning | title:""}'))).startsWith('<aside class="di-box di-box-preset-warning'), true);
  assert.match(boxOpenHTML(resolveBox(readBoxLine('{box warning | title:""}'))), /aria-label="Warning">$/, 'no title: named by its preset');
  assert.match(boxOpenHTML(resolveBox(readBoxLine('{box | title:"<b>&"}'))), /aria-label="&lt;b&gt;&amp;"><p class="di-box-title">&lt;b&gt;&amp;<\/p>$/);
  const unknown = resolveBox(readBoxLine('{box no-such-preset | fill:sky}'));
  assert.deepEqual(boxClasses(unknown), ['di-box', 'di-box-fill-sky'], 'a preset that isn\'t here: drawn by its own options');
});

test('applyBoxStyles sets checked custom properties through the CSSOM, and refuses anything else', () => {
  const set = [];
  const fake = attrs => ({ getAttribute: k => (k in attrs ? attrs[k] : null), style: { setProperty: (k, v) => set.push([k, v]) } });
  const els = [fake({ 'data-di-box-fill': '#abc', 'data-di-box-width': '40%', 'data-di-box-border': '2px' }), fake({ 'data-di-box-fill': 'url(x)', 'data-di-box-color': 'red;x:y' })];
  assert.equal(applyBoxStyles({ querySelectorAll: () => els }), 3);
  assert.deepEqual(set, [['--di-box-border', '2px'], ['--di-box-fill', '#abc'], ['--di-box-width', '40%']]);
});

test('the preview: Markdown inside is drawn, citations and footnotes inside number in order, code is untouched', () => {
  const r = renderArticle(PAGE, { render: marked() });
  assert.equal(r.boxes, 3);
  assert.match(r.html, /<aside class="di-box [^"]*di-box-float-right[^"]*"[^>]*><p class="di-box-title"[^>]*>Read aloud<\/p>\s*<p>The bell tolls <em>twice<\/em> beneath the black water<sup id="fnref:1"><a class="footnote-ref" href="#fn:1">1<\/a><\/sup>\.<\/p>\s*<\/aside>/);
  assert.match(r.html, /<aside class="di-box di-box-preset-read-aloud[^>]*>.*?<ul>\s*<li>One<\/li>/s, 'a list inside a box');
  assert.match(r.html, /<pre><code>\{box\}\nnot a box\n\{box end\}\n<\/code><\/pre>/, 'code is untouched');
  assert.ok(!/\{box/.test(r.html.replace(/<pre>[\s\S]*?<\/pre>/g, '')), 'no box line is left as text outside code');
  // The citation in the third box's title is drawn in its title, once, after the article's first one.
  const cites = [...r.html.matchAll(/<a class="cite"/g)].length;
  assert.equal(cites, 2);
  assert.match(r.html, /<p class="di-box-title" id="di-box-3-title">See <a class="cite"[^>]*>[^<]*<\/a> and <span class="di-math">/);
  assert.equal(r.crossref.length, 0);
});

test('a box with citations and footnotes numbers them as if the box weren\'t there', () => {
  const text = 'One[^a] and {cite bell-1992-ritual | cue:"Bell"}.\n\n{box | title:"Aside"}\nTwo[^b], {cite bell-1992-ritual | cue:"Bell"}.\n{box end}\n\nThree[^c].\n\n[^a]: A.\n[^b]: B.\n[^c]: C.\n';
  const html = renderArticle(text, { render: marked() }).html;
  const order = [...html.matchAll(/href="#fn:(\w)">(\d)</g)].map(m => m[1] + m[2]);
  assert.deepEqual(order, ['a1', 'b2', 'c3']);
  const plain = renderArticle(text.replace('{box | title:"Aside"}\n', '').replace('\n{box end}', ''), { render: marked() }).html;
  assert.deepEqual([...plain.matchAll(/href="#fn:(\w)">(\d)</g)].map(m => m[1] + m[2]), order);
  // Equations inside a box keep their numbers, and {ref box:…} reads as the box's title.
  const eq = '$$ a $$ {#eq:a}\n\n{box | title:"The spell" | label:box:spell}\n$$ b $$ {#eq:b}\n{box end}\n\nSee {ref box:spell} and {ref eq:b}.\n';
  const n = numberDocument(eq);
  assert.equal(n.numbers.get('eq:b'), 2);
  assert.equal(n.labels['box:spell'].words, '“The spell”');
  assert.deepEqual(n.boxes, [{ start: 17, end: 86, label: 'box:spell', title: 'The spell' }]);
  const r = renderArticle(eq, { render: marked() });
  assert.match(r.html, /<a class="di-ref" href="#box:spell">“The spell”<\/a>/);
  assert.match(r.html, /<aside class="di-box di-box-titled" id="box:spell" aria-labelledby="box:spell-title">/);
  assert.equal(numberDocument('{box | label:box:x}\nA\n{box end}\n\n{ref box:x}').refs[0].words, 'the box', 'no title: "the box"');
});

test('unclosed, nested, orphaned, and malformed boxes give clear, located problems and stay text', () => {
  const p = t => findBoxes(t).problems.map(x => `${x.line}:${x.column} ${x.message}`);
  assert.deepEqual(p('A.\n\n{box | title:"Open"}\nNever closed.'), ['3:1 This box is never closed: add {box end} on a line of its own after its text. Until then it is shown as text.']);
  assert.deepEqual(p('{box end}'), ['1:1 {box end} with no {box …} line before it. It is kept as text.']);
  assert.deepEqual(p('{box}\n{box}\nx\n{box end}\n{box end}'), ['2:1 A box can\'t go inside another box. Close the first one ({box end}) before starting the next.']);
  assert.deepEqual(p('{box}\nx\n{box otherwise}\n{box end}'), ['3:1 Boxes have no otherwise part. The line is kept as text.']);
  assert.deepEqual(p('Some {box | title:"x"} in a line.'), ['1:6 A box line goes on a line of its own: {box …} above the text, {box end} below it. This one is kept as text.']);
  assert.deepEqual(p('{box | title:"x}\nA\n{box end}'), ['1:1 title: A quote isn\'t closed.']);
  assert.deepEqual(p('{box Bad! | fill:sky}\nA\n{box end}'), ['1:1 “Bad!” isn\'t a preset name (lowercase letters, digits, and hyphens). It\'s kept as written.']);
  assert.deepEqual(p('{box nope}\nA\n{box end}'), ['1:1 No box preset is called “nope” here: the box is drawn with its own options. It\'s kept as written.']);
  assert.deepEqual(p('`{box}`\n\n    {box}\n\n> {box}\n\n- {box}'), ['5:3 Boxes go at the top level of the page, not inside a list or a quote. This one is kept as text.',
    '7:3 Boxes go at the top level of the page, not inside a list or a quote. This one is kept as text.'], 'code spans and indented code aren\'t read; quotes and list items aren\'t block lines');
  const r = renderArticle('A.\n\n{box}\nNever closed.', { render: marked() });
  assert.match(r.html, /<p>\{box\}\nNever closed\.<\/p>/, 'an unclosed box stays as written');
  assert.equal(r.crossref.length, 1, 'and is listed with the things to fix');
});

test('Insert → Box wraps the selected lines, or makes an empty box at the cursor; Remove keeps the text', () => {
  const v = 'Before.\n\nThe bell tolls.\nTwice.\n\nAfter.';
  const a = v.indexOf('bell'), z = v.indexOf('Twice') + 3;
  const ins = boxInsert(v, a, z, '{box read-aloud}');
  const out = v.slice(0, ins.start) + ins.text + v.slice(ins.end);
  assert.equal(out, 'Before.\n\n{box read-aloud}\nThe bell tolls.\nTwice.\n{box end}\n\nAfter.');
  assert.equal(out.slice(ins.start + ins.caret[0], ins.start + ins.caret[1]), 'The bell tolls.\nTwice.');
  const empty = boxInsert('One.\nTwo.', 4, 4, '{box}');
  assert.equal('One.' + empty.text + '\nTwo.', 'One.\n\n{box}\n\n{box end}\n\n\nTwo.'.replace('\n\n\nTwo.', '\n\nTwo.').replace('{box end}\n\nTwo.', '{box end}\n\nTwo.'));
  const b = findBoxes(out).boxes[0];
  let back = out;
  for (const r of boxUnwrap(out, b)) back = back.slice(0, r.start) + back.slice(r.end);
  assert.equal(back, v);
  assert.equal(BOX_END, '{box end}');
  assert.equal(boxAt(out, out.indexOf('Twice')).start, b.start);
});

test('Tidy view: the opener and the end are chips; labels say what the box does', () => {
  const t = 'X\n  {box | title:"Spell slots" | float:right | fill:"#abc"}  \nY\n{box end}\n';
  const b = findBoxes(t).boxes[0];
  const [open, end] = boxChips(b);
  assert.equal(t.slice(open.from, open.to), '{box | title:"Spell slots" | float:right | fill:"#abc"}');
  assert.equal(open.text, 'Box: Spell slots · floats right · #abc fill');
  assert.equal(t.slice(end.from, end.to), '{box end}');
  assert.equal(end.kind, 'box-end');
  assert.equal(boxLabel(resolveBox(readBoxLine('{box note}'))), 'Box: Note · sky fill', 'a preset\'s title');
  assert.equal(boxLabel(resolveBox(readBoxLine('{box sidebar}'))), 'Box (Sidebar) · floats right · width 40% · stone fill');
});

test('the presets are bundles of valid options, and a site can add and change them', () => {
  for (const [name, p] of Object.entries(PRESETS)) for (const [k, v] of Object.entries(p)) if (k !== 'label') assert.ok(checkBoxOption(k, v).ok, `${name}.${k}`);
  const { presets } = boxPresets({ presets: { spell: { label: 'Spell', title: 'Spell', fill: 'lilac', color: 'lilac' }, note: { fill: 'mint' } } });
  assert.equal(presets.spell.fill, 'lilac');
  assert.deepEqual(presets.note, { label: 'note', fill: 'mint' }, 'a site\'s preset replaces the built-in one of that name');
  const box = resolveBox(readBoxLine('{box spell | fill:sky}'), presets);
  assert.equal(box.fill, 'sky', 'the box\'s own option wins over its preset');
  assert.equal(box.color, 'lilac');
});

test('the stylesheet: editor.css carries BOX_CSS as it is; exports carry it, light', () => {
  const css = fs.readFileSync(root + 'src/editor/editor.css', 'utf8');
  assert.ok(css.includes(BOX_CSS.trim()), 'editor.css and BOX_CSS are the same rules');
  assert.match(BOX_CSS, /break-inside: avoid/);
  assert.match(BOX_CSS, /@media print/);
  assert.ok(!/expression|url\(|javascript:/i.test(BOX_CSS));
  const html = standaloneHTML({ title: 'x', article: '<aside class="di-box"></aside>' });
  assert.ok(html.includes(BOX_CSS));
  assert.match(html, /<html lang="en" data-di-theme="light">/);
});

test('US spelling only (Randal, 26 Dec 2026): colour is an option boxes don\'t read, handled like any other, never mapped to color', () => {
  const old = readBoxLine('{box | colour:sky}'), odd = readBoxLine('{box | zz:sky}');
  assert.deepEqual(old.options.map(o => [o.key, o.known, o.ok]), [['colour', false, true]]);
  assert.deepEqual(old.problems, odd.problems, 'the same handling as any unknown option');
  assert.deepEqual(boxClasses(resolveBox(old)), ['di-box'], 'not drawn as a color');
  assert.deepEqual(boxClasses(resolveBox(readBoxLine('{box | color:sky}'))), ['di-box', 'di-box-color-sky']);
  assert.equal(writeBoxOpen(old, { fill: 'mint' }), '{box | colour:sky | fill:mint}', 'kept as written');
  const { presets, problems } = boxPresets({ presets: { spell: { colour: 'sky', fill: 'mint' } } });
  assert.deepEqual(presets.spell, { label: 'spell', fill: 'mint' });
  assert.deepEqual(problems, ['The box preset “spell” has colour, which boxes don\'t read.']);
});
