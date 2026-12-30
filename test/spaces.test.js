// Spaces and line breaks (src/editor/spaces.js), two things: a space ({space …}, and the literal no-break and thin
// spaces) and a line break (Markdown's backslash, trailing spaces, or {break line …} with the space after it); and the
// soft and no-break hyphens. Each is found outside code, shown as a chip, and written back exactly as it came in: the
// blocks leave every one alone, a second pass changes nothing, and options and amounts this doesn't know are kept (and
// reported). The renderer draws {space} as a span of its characters and {break line …} as a <br> and a gap.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { Marked } from '../demo/vendor/marked/marked.esm.js';
import { markdownExtras } from '../src/editor/markdown-extras.js';
import { SPACE, NOBREAK, findSpaces, spaceWidth, spaceChars, spaceHTML, spacesToText, stripSpaces, findLineBreaks, findTypoChars,
  typographicChips, typographicMarks, SPECIAL_INSERTS, TYPO_CHARS, TYPO_KINDS, SPACE_KINDS, HYPHEN_KINDS, MAX_SPACES, MAX_EM, BREAK_LINE,
  MAX_LINES, MAX_PT, MAX_VEM, LINE_SPACINGS, findBreakLines, lineAmount, lineBreakHTML, gapClass, LINE_BREAK_CSS, spaceSetting, writeSpace,
  checkSpace, lineSetting, lineAmountOf, writeLineBreak } from '../src/editor/spaces.js';
import { shown, SPACE_UNITS, LINE_UNITS, HYPHENS } from '../src/editor/space-dialog.js';
import { findBreaks } from '../src/editor/breaks.js';
import { printCSS } from '../src/editor/print.js';
import { standaloneHTML } from '../src/editor/file-menu.js';
import { explainTypographic } from '../src/editor/explain.js';
import { removeChip, contextMenuItems } from '../src/editor/context-menu.js';
import { resolveInsert, hiddenCommands, INSERT_ITEMS } from '../src/editor/offered.js';
import { layoutFor, commandDef } from '../src/editor/commands.js';
import { wordCount } from '../src/editor/wordcount.js';
import { printDocument } from '../src/editor/editor.js';
import { loadBlock, roundtripMarkdown } from './harness.js';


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


const NB = '\u00a0', THIN = '\u2009', NNB = '\u202f', SHY = '\u00ad', NBH = '\u2011', ZW = '\u200b', WJ = '\u2060';
const PAGE = `# Spaces

See p.${NB}94, a run of 10${NB}km, and 10${THIN}000 people, 5${NNB}%, {cite bell-1992-ritual | cue:"Bell 1992" | locator:"p.${NB}94"}.

Name:{space 3}Date:{space 2em | comment:"form gap" | future:yes}Place:{space}End{space 2cm}, Mr.{space nobreak}Smith{space 4 nobreak}x{space 2 wide}.

A line that breaks\\
here, and one with two spaces  
there, and three at the end of a paragraph   

Extra${SHY}ordinary and T${NBH}shirt.

{figure /uploads/a.png | alt:"A mask" | caption:"Masks{space 2}in a row"}

\`{space 9}\` stays code, and so does this:

\`\`\`
{space}${NB}line\\
\`\`\`
`;

test('the blocks write a page with every chip back byte for byte, and a second pass changes nothing', () => {
  for (const id of ['citation', 'figure']) {
    const block = loadBlock(root + `src/blocks/${id}.js`, works).components[id];
    const once = roundtripMarkdown(block, PAGE);
    assert.equal(once, PAGE, `${id}: unchanged`);
    assert.equal(roundtripMarkdown(block, once), once, `${id}: a second pass changes nothing`);
  }
  // Chips and marks are only how the text is shown: replacing each chip's stretch by its own text gives the page back.
  const chips = typographicChips(PAGE);
  let rebuilt = '', at = 0;
  for (const c of chips) { rebuilt += PAGE.slice(at, c.from) + PAGE.slice(c.from, c.to); at = c.to; }
  assert.equal(rebuilt + PAGE.slice(at), PAGE);
  assert.ok(chips.every((c, i) => i === 0 || c.from >= chips[i - 1].to), 'chips never overlap');
});

test('{space …}: found outside code, its width and nobreak read, options and words it doesn\'t know kept as written', () => {
  const found = findSpaces(PAGE);
  assert.deepEqual(found.map(s => s.raw), ['{space 3}', '{space 2em | comment:"form gap" | future:yes}', '{space}', '{space 2cm}',
    '{space nobreak}', '{space 4 nobreak}', '{space 2 wide}', '{space 2}']);
  for (const s of found) assert.equal(PAGE.slice(s.start, s.end), s.raw);
  assert.deepEqual(found.map(s => (s.problem ? null : s.count ?? s.em)), [3, 2, 1, null, 1, 4, null, 2]);
  assert.deepEqual(found.map(s => s.keep), [false, false, false, false, true, true, false, false]);
  assert.equal(found[1].options, 'comment:"form gap" | future:yes');
  assert.match(found[3].problem, /2cm/);
  assert.match(found[6].problem, /“wide”/);
  assert.deepEqual(spaceWidth('0.75em'), { keep: false, em: 0.75 });
  assert.deepEqual(spaceWidth(`nobreak ${MAX_SPACES}`), { count: MAX_SPACES, keep: true }, 'either order');
  for (const bad of [String(MAX_SPACES + 1), `${MAX_EM + 1}em`, '0.3em', '0em', '2 3', 'nobreak nobreak', '2pt']) assert.ok(spaceWidth(bad).problem, bad);
  assert.equal(NOBREAK, 'nobreak');
  // Not a tag: other words, a space before the brace, braces inside.
  for (const t of ['{spaces}', '{ space}', '{Space}', '{space {x}}']) assert.equal(findSpaces(t).length, 0, t);
  assert.ok(SPACE.test('{space 2em nobreak | a:b}'));
});

test('the characters a space stands for: breakable unless kept together; its HTML has no style attribute', () => {
  assert.equal(spaceChars({ count: 3 }), NB.repeat(3) + ZW, 'a line may wrap after them');
  assert.equal(spaceChars({ count: 3, keep: true }), NB.repeat(3));
  assert.equal(spaceChars({ em: 2 }), '\u2003\u2003');
  assert.equal(spaceChars({ em: 1.5, keep: true }), `${WJ}\u2003${WJ}\u2002${WJ}`, 'word joiners hold an em space together');
  assert.equal(spaceChars({ em: 0.25 }), '\u2005');
  assert.equal(spaceChars({ em: 0.75 }), '\u2002\u2005');
  assert.equal(spaceHTML(findSpaces('{space 2em}')[0]), '<span class="di-space" data-di-space="2em">\u2003\u2003</span>');
  assert.equal(spaceHTML(findSpaces('{space 3 nobreak}')[0]), `<span class="di-space" data-di-space="3 nobreak">${NB.repeat(3)}</span>`);
  assert.equal(spaceHTML(findSpaces('{space 2cm}')[0]), `<span class="di-space">${NB}</span>`, 'a width not known: one space');
  assert.ok(!/style=/.test(spaceHTML({ em: 3 })));
});

test('the renderer: {space} drawn as a span, in captions too; the literal characters untouched; code left alone', () => {
  const r = renderArticle(PAGE, { render: marked() });
  assert.ok(r.html.includes(`Name:<span class="di-space" data-di-space="3">${NB.repeat(3)}${ZW}</span>Date:<span class="di-space" data-di-space="2em">\u2003\u2003</span>Place:`));
  assert.ok(r.html.includes(`Mr.<span class="di-space" data-di-space="1 nobreak">${NB}</span>Smith`));
  assert.ok(r.html.includes(`Masks<span class="di-space" data-di-space="2">${NB}${NB}${ZW}</span>in a row`), 'a figure caption');
  assert.equal(r.html.split('{space').length - 1, 2, 'no tag left but the two in code');
  assert.ok(r.html.includes('<code>{space 9}</code>'));
  assert.ok(r.html.includes(`{space}${NB}line\\`), 'a code block as written');
  for (const ch of [NB, THIN, NNB, SHY, NBH]) assert.ok(r.html.includes(ch), `U+${ch.codePointAt(0).toString(16)}`);
  assert.ok(r.html.includes('breaks<br>') && r.html.includes('spaces<br>'));
  // The widths it doesn't know are reported.
  assert.ok(r.crossref.some(p => p.code === 'space' && /2cm/.test(p.message) && /one space/.test(p.message)));
  assert.ok(r.crossref.some(p => p.code === 'space' && /wide/.test(p.message)));
  assert.equal(r.crossref.filter(p => p.code === 'space').length, 2);
  assert.ok(printDocument('A{space 2em}B', {}, { render: marked() }).includes('A<span class="di-space" data-di-space="2em">\u2003\u2003</span>B'));
});

test('a host\'s helpers: {space} to its characters for any Markdown renderer, or stripped to one space', () => {
  const t = 'A{space 3}B `{space}` C{space 1.5em | x:y}D{space nobreak}E';
  assert.equal(spacesToText(t), `A${NB.repeat(3)}${ZW}B \`{space}\` C\u2003\u2002D${NB}E`);
  assert.equal(stripSpaces(t), 'A B `{space}` C D E');
  assert.equal(spacesToText('nothing here'), 'nothing here');
  assert.ok(marked()(spacesToText('Name:{space 3 nobreak}Date')).includes(`Name:${NB.repeat(3)}Date`));
});

test('line breaks: a backslash or trailing spaces, when the paragraph goes on', () => {
  const text = [
    'One\\', 'two  ', 'three   ', '', 'Escaped\\\\', 'not', '# Heading  ', 'below', 'end  ', '- item', 'para\\', '```',
    'code\\', 'more', '```', '> quoted  ', '> on', 'tab\t', 'x', '| a |  ', '| b |'
  ].join('\n');
  const br = findLineBreaks(text);
  assert.deepEqual(br.map(b => [text.slice(b.start, b.end), b.form]), [['\\', 'backslash'], ['  ', 'spaces'], ['  ', 'spaces']]);
  assert.equal(br[0].start, text.indexOf('One\\') + 3);
  assert.equal(br[2].start, text.indexOf('> quoted  ') + 8, 'inside a quote');
  const chips = typographicChips('a  \nb\\\nc').filter(c => c.kind === 'line-break');
  assert.deepEqual(chips.map(c => [c.text, c.fixed]), [['↵ spaces', true], ['↵', true]]);
});

test('the literal characters: runs as one chip, never in code', () => {
  const t = `a${NB}${NB}b ${THIN} ${NNB} \`${NB}\` ${SHY}${NBH}`;
  assert.deepEqual(findTypoChars(t).map(c => [c.kind, c.count]), [['nbsp', 2], ['thin-space', 1], ['thin-nbsp', 1], ['soft-hyphen', 1], ['nb-hyphen', 1]]);
  const chips = typographicChips(t);
  assert.deepEqual(chips.map(c => c.text), ['nbsp ×2', 'thin', 'thin nb', 'soft -', 'nb -']);
  assert.ok(chips.every(c => c.explain && c.title && TYPO_KINDS.includes(c.kind)));
  assert.deepEqual(Object.values(TYPO_CHARS).map(d => d.kind), ['nbsp', 'thin-space', 'thin-nbsp', 'soft-hyphen', 'nb-hyphen']);
  assert.deepEqual([...SPACE_KINDS, 'line-break', ...HYPHEN_KINDS].sort(), [...TYPO_KINDS].sort(), 'every kind has its dialog');
  const marks = typographicMarks(t);
  assert.deepEqual(marks.map(m => m.class), chips.map(c => `di-typo-mark di-typo-mark-${c.kind}`));
});

test('explain this chip: one sentence for each', () => {
  const said = [
    explainTypographic({ kind: 'nbsp' }), explainTypographic({ kind: 'nbsp', count: 2 }),
    explainTypographic({ kind: 'space' }), explainTypographic({ kind: 'space', count: 3 }), explainTypographic({ kind: 'space', em: 2 }),
    explainTypographic({ kind: 'space', count: 3, keep: true }), explainTypographic({ kind: 'space', width: '2cm', problem: true }),
    explainTypographic({ kind: 'line-break' }), explainTypographic({ kind: 'line-break', form: 'spaces' }),
    explainTypographic({ kind: 'line-break', form: 'tag', lines: 2 }), explainTypographic({ kind: 'line-break', form: 'tag', lines: 1.5 }),
    explainTypographic({ kind: 'line-break', form: 'tag', pt: 12 }), explainTypographic({ kind: 'line-break', form: 'tag', lines: 3, alone: true }),
    explainTypographic({ kind: 'line-break', form: 'tag', width: '9cm', problem: true }),
    explainTypographic({ kind: 'thin-space' }), explainTypographic({ kind: 'thin-nbsp' }), explainTypographic({ kind: 'soft-hyphen' }), explainTypographic({ kind: 'nb-hyphen' })
  ];
  assert.deepEqual(said, [
    'A non-breaking space: the words either side stay on one line.',
    'Two non-breaking spaces: the words either side stay on one line.',
    'A space that Markdown won’t collapse.',
    'Three spaces that Markdown won’t collapse.',
    'A space 2em wide that Markdown won’t collapse.',
    'Three spaces that Markdown won’t collapse; the words either side stay on one line.',
    'A space of “2cm”, which this editor doesn’t know, kept as written and drawn as one space.',
    'Starts a new line without starting a new paragraph.',
    'Starts a new line without starting a new paragraph, written as spaces at the end of the line (which are otherwise invisible).',
    'Starts a new line without starting a new paragraph, with a blank line before it (double spacing).',
    'Starts a new line without starting a new paragraph, with half a line of space before it (1.5 line spacing).',
    'Starts a new line without starting a new paragraph, with 12pt of space before it.',
    'Adds 2 lines of space between the paragraphs.',
    'A line break with space after it of “9cm”, which this editor doesn’t know, kept as written and drawn as a single line break.',
    'A thin space, narrower than a word space.',
    'A thin non-breaking space, narrower than a word space: the words either side stay on one line.',
    'A soft hyphen: a long word may break here, with a hyphen, at the end of a line; otherwise it doesn’t show.',
    'A non-breaking hyphen: the words either side stay on one line.'
  ]);
  for (const s of said) { assert.ok(!/click|this chip/i.test(s), s); assert.match(s, /\.$/); }
});

test('Insert ▸ Space…, Line break…, and Special character ▸: in the menus and the context menu; a host can turn each off', () => {
  assert.equal(commandDef('space').label, 'Space…');
  assert.equal(commandDef('line-break').label, 'Line break…');
  assert.deepEqual(SPECIAL_INSERTS.map(s => [s.id, s.text]), [['soft-hyphen', SHY], ['nb-hyphen', NBH]]);
  for (const s of SPECIAL_INSERTS) assert.ok(commandDef(s.id).menuOnly && commandDef(s.id).label === s.label);
  const items = layoutFor('insert', 'menu').flatMap(g => g.items);
  assert.ok(items.some(i => i.id === 'space') && items.some(i => i.id === 'line-break'));
  assert.deepEqual(items.find(i => i.id === 'special').submenu, ['soft-hyphen', 'nb-hyphen']);
  assert.ok(!items.some(i => i.submenu?.includes('space')), 'Space is not a submenu any more');
  for (const k of ['space', 'lineBreak', 'special']) assert.ok(INSERT_ITEMS.includes(k), k);
  assert.deepEqual([...hiddenCommands(resolveInsert({ insert: { space: false } }))], ['space']);
  assert.deepEqual([...hiddenCommands(resolveInsert({ insert: { lineBreak: false } }))], ['line-break']);
  assert.deepEqual([...hiddenCommands(resolveInsert({ insert: { special: false } }))], ['soft-hyphen', 'nb-hyphen']);
  const has = id => !hiddenCommands(resolveInsert({ insert: { special: false } })).has(id);
  assert.ok(!layoutFor('insert', 'menu', { has }).flatMap(g => g.items).some(i => i.id === 'special'), 'the submenu goes with them');
  // The context menu's Insert ▸: Space… and Line break…, and Special character ▸; none in code, no line break in a heading.
  const all = { space: true, lineBreak: true, special: true };
  const ins = (line, h = all) => (contextMenuItems({ kind: 'empty', line, has: h }).find(i => i.id === 'insert')?.submenu || []).filter(i => i !== 'separator');
  const ids = line => ins(line).flatMap(i => (i.submenu ? [i.id, ...i.submenu.map(x => x.id)] : [i.id]));
  assert.deepEqual(ids({}), ['space', 'line-break', 'special', 'soft-hyphen', 'nb-hyphen']);
  assert.deepEqual(ids({ code: true }), []);
  assert.deepEqual(ids({ heading: 2 }), ['space', 'special', 'soft-hyphen', 'nb-hyphen']);
  assert.deepEqual(ins({}, { space: true }).map(i => i.id), ['space']);
  // On a typographic chip: Edit… (its dialog); a line break written as a backslash or spaces (fixed) has no Remove.
  const chipMenu = (kind, fixed = false) => contextMenuItems({ kind: 'chip', chip: { kind, fixed }, has: {} }).filter(i => i !== 'separator').map(i => i.label);
  assert.ok(chipMenu('nbsp').includes('Edit…') && chipMenu('nbsp').includes('Remove'));
  assert.ok(!chipMenu('line-break', true).includes('Remove'));
});

test('Remove on a no-break, thin, or forced space leaves an ordinary space, unless one is there', () => {
  const rm = (t, kind) => { const c = typographicChips(t).find(x => x.kind === kind); const r = removeChip(t, c); return t.slice(0, r.start) + r.text + t.slice(r.end); };
  assert.equal(rm(`p.${NB}94`, 'nbsp'), 'p. 94');
  assert.equal(rm(`10${THIN}000`, 'thin-space'), '10 000');
  assert.equal(rm(`5${NNB}%`, 'thin-nbsp'), '5 %');
  assert.equal(rm('a {space 3} b', 'space'), 'a  b');
  assert.equal(rm('a{space 3 nobreak}b', 'space'), 'a b');
  assert.equal(rm(`Extra${SHY}ordinary`, 'soft-hyphen'), 'Extraordinary');
});

test('word count: a space or a line break is a gap, never a word', () => {
  assert.equal(wordCount('Name:{space 3 nobreak}Date and{space 2em | x:y}more').words, wordCount('Name: Date and more').words);
  assert.equal(wordCount(`p.${NB}94`).words, wordCount('p. 94').words);
  assert.equal(wordCount('A verse{break line 2}goes on{break line 12pt | x:y}more.').words, 5);
});

const BREAKS = `# Line breaks

A verse{break line}goes on{break line | style:"tight"}
and on{break line 2}
doubled{break line 1.5}and a half{break line 12pt}twelve points{break line 0.5em}and em{break line 9cm}unknown.

{break line 3}

After three lines.

  {break line 18pt | note:"keep"}  

{break line}

{break space 2}

\`{break line 2}\` and

\`\`\`
{break line 2}
\`\`\`
`;

test('{break line …}: written back byte for byte, a second pass changes nothing, options and unknown amounts kept', () => {
  for (const id of ['citation', 'figure']) {
    const block = loadBlock(root + `src/blocks/${id}.js`, works).components[id];
    const once = roundtripMarkdown(block, BREAKS);
    assert.equal(once, BREAKS, `${id}: unchanged`);
    assert.equal(roundtripMarkdown(block, once), once, `${id}: a second pass changes nothing`);
  }
  const b = findBreakLines(BREAKS);
  assert.deepEqual(b.map(x => x.raw), ['{break line}', '{break line | style:"tight"}', '{break line 2}', '{break line 1.5}', '{break line 12pt}',
    '{break line 0.5em}', '{break line 9cm}', '{break line 3}', '{break line 18pt | note:"keep"}', '{break line}']);
  assert.deepEqual(b.map(x => (x.problem ? null : x.pt ? `${x.pt}pt` : x.em ? `${x.em}em` : x.lines)), [1, 1, 2, 1.5, '12pt', '0.5em', null, 3, '18pt', 1]);
  assert.deepEqual(b.map(x => x.alone), [false, false, false, false, false, false, false, true, true, true]);
  assert.equal(b[1].options, 'style:"tight"');
  assert.equal(b[8].options, 'note:"keep"');
  for (const x of b) assert.equal(BREAKS.slice(x.start, x.end), x.raw);
  // Not a page break: findBreaks leaves {break line} to spaces.js. {break space …} is no longer a tag of its own
  // (never released): `{break space 2}` is plain text, as `{break kind 2}` always was.
  assert.equal(findBreaks(BREAKS).length, 0);
  assert.ok(BREAK_LINE.test('a{break line 2}b') && !BREAK_LINE.test('{break lines}'));
  const chips = typographicChips(BREAKS).filter(c => c.kind === 'line-break');
  assert.deepEqual(chips.map(c => c.text), ['↵', '↵', '↵ double', '↵ 1.5', '↵ 12pt', '↵ 0.5em', '↵ 9cm?', '↵ 3 lines', '↵ 18pt', '↵']);
  assert.ok(chips.every(c => !c.fixed), 'a tag moves like any chip');
  const pad = chips.find(c => c.text === '↵ 18pt');
  assert.equal(BREAKS.slice(pad.from, pad.to), '{break line 18pt | note:"keep"}', 'the chip leaves the spaces around the line');
});

test('line spacing: lines from 1 in quarters, points, or em, an unknown amount kept and reported; drawn with classes', () => {
  assert.deepEqual(lineAmount(undefined), { lines: 1 });
  assert.deepEqual(lineAmount('2.25'), { lines: 2.25 });
  assert.deepEqual(lineAmount('12pt'), { pt: 12 });
  assert.deepEqual(lineAmount('0.25em'), { em: 0.25 });
  for (const bad of ['0.5', '0', '1.3', String(MAX_LINES + 1), '0pt', `${MAX_PT + 1}pt`, '1.5pt', `${MAX_VEM + 1}em`, '0.1em', '3cm', 'two']) assert.ok(lineAmount(bad).problem, bad);
  assert.equal(gapClass({ lines: 1 }), null);
  assert.equal(gapClass({ lines: 2 }), 'di-gap-l4');
  assert.equal(gapClass({ lines: 1.5 }), 'di-gap-l2');
  assert.equal(gapClass({ pt: 12 }), 'di-gap-p12');
  assert.equal(gapClass({ em: 1.5 }), 'di-gap-e6');
  assert.equal(lineBreakHTML({ lines: 1 }), '<br class="di-break-line">');
  assert.equal(lineBreakHTML({ lines: 2 }), '<br class="di-break-line" data-di-break="2"><span class="di-break-gap di-gap-l4" aria-hidden="true"></span>');
  assert.equal(lineBreakHTML({ pt: 12, alone: true }), '<div class="di-break-gap di-gap-p12" data-di-break="12pt" aria-hidden="true"></div>');
  assert.equal(lineBreakHTML({ lines: 1, alone: true }), '');
  assert.equal(lineBreakHTML({ lines: 1, problem: 'x' }), '<br class="di-break-line">');
  // Every class an amount can make has a rule; the editor's stylesheet carries the same rules.
  for (let i = 1; i <= (MAX_LINES - 1) * 4; i++) assert.ok(LINE_BREAK_CSS.includes(`.di-gap-l${i} {`), i);
  for (let i = 1; i <= MAX_PT; i++) assert.ok(LINE_BREAK_CSS.includes(`.di-gap-p${i} {`), i);
  for (let i = 1; i <= MAX_VEM * 4; i++) assert.ok(LINE_BREAK_CSS.includes(`.di-gap-e${i} {`), i);
  assert.ok(!/--di-line[,)]/.test(LINE_BREAK_CSS), 'not --di-line, the editor\'s border color');
  const editorCSS = fs.readFileSync(root + 'src/editor/editor.css', 'utf8');
  for (const rule of LINE_BREAK_CSS.split('\n')) assert.ok(editorCSS.includes(rule), rule);
  assert.ok(printCSS({ article: '' }).includes(LINE_BREAK_CSS));
  assert.ok(standaloneHTML({ title: 'T', article: '' }).includes(LINE_BREAK_CSS));
});

test('the renderer: {break line …} as <br> and its gap, alone as a block; in print too; code left alone', () => {
  const r = renderArticle(BREAKS, { render: marked() });
  assert.ok(r.html.includes('A verse<br class="di-break-line">goes on<br class="di-break-line">'));
  assert.ok(r.html.includes('and on<br class="di-break-line" data-di-break="2"><span class="di-break-gap di-gap-l4" aria-hidden="true"></span>'));
  assert.ok(r.html.includes('doubled<br class="di-break-line" data-di-break="1.5"><span class="di-break-gap di-gap-l2" aria-hidden="true"></span>and a half'));
  assert.ok(r.html.includes('<span class="di-break-gap di-gap-p12" aria-hidden="true"></span>twelve points'));
  assert.ok(r.html.includes('<span class="di-break-gap di-gap-e2" aria-hidden="true"></span>and em<br class="di-break-line">unknown.'));
  assert.ok(r.html.includes('<div class="di-break-gap di-gap-l8" data-di-break="3" aria-hidden="true"></div>'));
  assert.ok(r.html.includes('<div class="di-break-gap di-gap-p18" data-di-break="18pt" aria-hidden="true"></div>'));
  assert.equal(r.html.split('<div class="di-break-gap').length - 1, 2, 'a single one alone adds nothing');
  assert.ok(r.html.includes('{break space 2}'), 'no longer a tag: plain text');
  assert.ok(r.html.includes('<code>{break line 2}</code>') && r.html.includes('{break line 2}\n</code>'));
  assert.ok(r.crossref.some(p => p.code === 'space' && /9cm/.test(p.message) && /single line break/.test(p.message)));
  assert.ok(!/<p>\s*<\/p>/.test(r.html), 'no empty paragraphs');
  const paper = printDocument('One.\n\n{break line 2}\n\nTwo{break line}three.', {}, { render: marked() });
  assert.ok(paper.includes('di-gap-l4') && paper.includes('Two<br class="di-break-line">three.'));
  // A host's helpers: a single {break line} as Markdown's backslash; one with space after it as its HTML.
  assert.equal(spacesToText('a{break line}b\nc{break line}\nd\n\n{break line}\n'), 'a\\\nb\nc\\\nd\n\n\n');
  assert.equal(spacesToText('a{break line 2}b'), `a${lineBreakHTML({ lines: 2 })}b`);
  assert.equal(stripSpaces('a{break line}b\nc{break line 2}\nd\n\n{break line 3}\n'), 'a b\nc\nd\n\n\n');
  assert.ok(marked()(spacesToText('a{break line}b')).includes('a<br>b'));
});

test('the Space dialog: amount, Keep words together, and what it writes; only what changed', () => {
  const W = s => writeSpace(s).text;
  assert.equal(W({ unit: 'spaces', number: 1, keep: false }), '{space}');
  assert.equal(W({ unit: 'spaces', number: 1, keep: true }), NB, 'the plain keep-together case is the literal U+00A0');
  assert.equal(W({ unit: 'spaces', number: 3, keep: false }), '{space 3}');
  assert.equal(W({ unit: 'spaces', number: 3, keep: true }), '{space 3 nobreak}');
  assert.equal(W({ unit: 'em', number: 1.5, keep: false }), '{space 1.5em}');
  assert.equal(W({ unit: 'em', number: 1, keep: true }), '{space 1em nobreak}');
  assert.equal(W({ unit: 'thin', number: 1, keep: false }), THIN);
  assert.equal(W({ unit: 'thin', number: 2, keep: true }), NNB + NNB);
  // A tag's options stay, even for one space kept together; thin spaces can't carry them.
  assert.equal(writeSpace({ unit: 'em', number: 2, keep: false }, '{space 3 | x:y}').text, '{space 2em | x:y}');
  assert.equal(writeSpace({ unit: 'spaces', number: 1, keep: true }, '{space 3 | x:y}').text, '{space nobreak | x:y}');
  assert.match(writeSpace({ unit: 'thin', number: 1, keep: false }, '{space | x:y}').problem, /options/);
  // What's there, read back as the dialog's setting; written again, the same text.
  for (const [t, want] of [[`${NB}${NB}`, { unit: 'spaces', number: 2, keep: true }], [THIN, { unit: 'thin', number: 1, keep: false }],
    [NNB, { unit: 'thin', number: 1, keep: true }], ['{space}', { unit: 'spaces', number: 1, keep: false }],
    ['{space 2em nobreak}', { unit: 'em', number: 2, keep: true }], ['{space 2cm}', { unit: 'spaces', number: 1, keep: false }]]) {
    const f = [...findSpaces(t).map(x => ({ ...x, kind: 'space' })), ...findTypoChars(t)][0];
    assert.deepEqual(spaceSetting(f), want, t);
  }
  for (const t of ['{space}', '{space 3}', '{space 2em nobreak}', NB, THIN, NNB + NNB]) {
    const f = [...findSpaces(t).map(x => ({ ...x, kind: 'space' })), ...findTypoChars(t)][0];
    assert.equal(writeSpace(spaceSetting(f), f.kind === 'space' ? f.raw : '').text, t, `${t}: unchanged`);
  }
  assert.equal(checkSpace({ unit: 'spaces', number: 'x' }).problem, 'Type a number.');
  assert.match(checkSpace({ unit: 'spaces', number: '1.5' }).problem, /whole number/);
  assert.match(checkSpace({ unit: 'em', number: '0.3' }).problem, /quarters/);
  assert.deepEqual(checkSpace({ unit: 'em', number: '0.75' }), {});
  assert.deepEqual(SPACE_UNITS.map(u => u[0]), ['spaces', 'em', 'thin']);
  assert.equal(shown(`a${NB}b${THIN}c${NNB}\n`), 'a⍽b[thin]c[thin nb]⏎');
});

test('the Line break dialog: Single, 1.5, Double, or custom lines, points, or em; Single keeps the backslash as typed', () => {
  assert.deepEqual(LINE_SPACINGS.map(x => [x.label, x.amount]), [['Single', null], ['1.5', '1.5'], ['Double', '2']]);
  assert.deepEqual(LINE_UNITS.map(u => u[0]), ['lines', 'pt', 'em']);
  assert.deepEqual(lineAmountOf({ choice: 'double' }), { amount: '2' });
  assert.deepEqual(lineAmountOf({ choice: 'single' }), { amount: null });
  assert.deepEqual(lineAmountOf({ choice: 'custom', number: '12', unit: 'pt' }), { amount: '12pt' });
  assert.deepEqual(lineAmountOf({ choice: 'custom', number: '1', unit: 'lines' }), { amount: null }, 'one line is single');
  assert.deepEqual(lineAmountOf({ choice: 'custom', number: '2.5', unit: 'lines' }), { amount: '2.5' });
  assert.match(lineAmountOf({ choice: 'custom', number: '0.5', unit: 'lines' }).problem, /^Line spacing in quarters/);
  assert.equal(lineAmountOf({ choice: 'custom', number: '', unit: 'pt' }).problem, 'Type a number.');
  const text = 'one\\\ntwo{break line | x:y}three  \nfour{break line 2}five{break line 9cm}six';
  const lb = findLineBreaks(text).map(b => ({ ...b, raw: text.slice(b.start, b.end) }));
  const apply = (f, amount) => { const r = writeLineBreak(text, f, amount); return text.slice(0, r.start) + r.text + text.slice(r.end); };
  assert.deepEqual(lb.map(lineSetting).map(s => s.choice), ['single', 'single', 'single', 'double', 'single']);
  assert.deepEqual(lineSetting({ form: 'tag', pt: 12 }), { choice: 'custom', number: 12, unit: 'pt' });
  assert.deepEqual(lineSetting({ form: 'tag', lines: 3 }), { choice: 'custom', number: 3, unit: 'lines' });
  assert.equal(apply(lb[0], null), text, 'single: the backslash as typed');
  assert.ok(apply(lb[0], '2').startsWith('one{break line 2}\ntwo'), 'a backslash given an amount becomes the tag; the new line stays');
  assert.ok(apply(lb[1], '12pt').includes('two{break line 12pt | x:y}three'), 'options kept');
  assert.equal(apply(lb[1], null), text);
  assert.ok(apply(lb[2], '1.5').includes('three{break line 1.5}\nfour'), 'trailing spaces too');
  assert.equal(apply(lb[2], null), text, 'single: the spaces as typed');
  assert.ok(apply(lb[3], null).includes('four{break line}five'), 'double back to single');
  assert.equal(apply(lb[3], '2'), text);
  assert.ok(apply(lb[4], '2').includes('five{break line 2}six'), 'an unknown amount replaced only when asked');
  assert.deepEqual(HYPHENS.map(h => h.text), [SHY, NBH]);
});

test('US spellings in what the chips, menus, dialogs, and sentences say', () => {
  const words = [commandDef('space').label, commandDef('space').title, commandDef('line-break').title, ...SPECIAL_INSERTS.map(s => s.label),
    ...SPACE_UNITS.flat(), ...LINE_UNITS.flat(), ...LINE_SPACINGS.flatMap(x => [x.label, x.hint]), ...HYPHENS.flatMap(h => [h.label, h.hint]),
    ...typographicChips(PAGE + BREAKS).flatMap(c => [c.text, c.title, c.explain])].join(' ');
  assert.ok(!/centre|colour|metre|grey|behaviour|recognis|organis/i.test(words), words);
});

test('the data contract gives hosts the same two patterns, and no {break space}', () => {
  const doc = fs.readFileSync(root + 'docs/data-contract.md', 'utf8');
  for (const r of [SPACE, BREAK_LINE]) assert.ok(doc.includes('/' + r.source + '/'), r.source);
  const at = doc.indexOf('### Spaces and line breaks (0.6.1)');
  assert.ok(at > 0, 'the section is there');
  const section = doc.slice(at, doc.indexOf('\n### ', at + 5));
  for (const t of ['{space 3 nobreak}', '{break line 2}', '{break line 12pt}', 'LINE_BREAK_CSS', 'lineBreakHTML']) assert.ok(section.includes(t), t);
  assert.ok(!/vspace|VSPACE/.test(doc), 'no blank-space tag left');
});
