// Typographic chips (src/editor/spaces.js): a no-break space, {space}, a line break inside a paragraph, a thin space,
// and soft and no-break hyphens. Each is found outside code, shown as a chip, and written back exactly as it came in:
// the blocks leave every one alone, a second pass changes nothing, and options on {space …} this doesn't know are kept.
// The renderer draws {space} as a span of its characters; the literal characters pass through untouched.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { Marked } from '../demo/vendor/marked/marked.esm.js';
import { markdownExtras } from '../src/editor/markdown-extras.js';
import { SPACE, findSpaces, spaceWidth, spaceChars, spaceHTML, spacesToText, stripSpaces, findLineBreaks, findTypoChars,
  typographicChips, typographicMarks, SPACE_INSERTS, TYPO_CHARS, TYPO_KINDS, MAX_SPACES, MAX_EM, BREAK_LINE, VSPACE, MAX_LINES, MAX_VEM,
  findBreakLines, findVSpaces, vspaceAmount, vspaceHTML, vspaceClass, VSPACE_CSS, writeSpaceAmount, typoReplacement, typoGroup, TYPO_GROUPS } from '../src/editor/spaces.js';
import { amountFrom, TYPO_LABELS } from '../src/editor/space-dialog.js';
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

const NB = '\u00a0', THIN = '\u2009', SHY = '\u00ad', NBH = '\u2011';
const PAGE = `# Spaces

See p.${NB}94, a run of 10${NB}km, and 10${THIN}000 people {cite bell-1992-ritual | cue:"Bell 1992" | locator:"p.${NB}94"}.

Name:{space 3}Date:{space 2em | comment:"form gap" | future:yes}Place:{space}End{space 2cm}.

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

test('{space …}: found outside code, its width read, options it doesn\'t know kept as written', () => {
  const found = findSpaces(PAGE);
  assert.deepEqual(found.map(s => s.raw), ['{space 3}', '{space 2em | comment:"form gap" | future:yes}', '{space}', '{space 2cm}', '{space 2}']);
  for (const s of found) assert.equal(PAGE.slice(s.start, s.end), s.raw);
  assert.deepEqual(found.map(s => s.count ?? s.em ?? null), [3, 2, 1, null, 2]);
  assert.equal(found[1].options, 'comment:"form gap" | future:yes');
  assert.match(found[3].problem, /number of spaces/);
  assert.deepEqual(spaceWidth('0.75em'), { em: 0.75 });
  assert.deepEqual(spaceWidth(String(MAX_SPACES)), { count: MAX_SPACES });
  assert.ok(spaceWidth(String(MAX_SPACES + 1)).problem);
  assert.ok(spaceWidth(`${MAX_EM + 1}em`).problem);
  assert.ok(spaceWidth('0.3em').problem, 'not a quarter');
  assert.ok(spaceWidth('0em').problem);
  // Not a tag: other words, a space before the brace, braces inside.
  for (const t of ['{spaces}', '{ space}', '{space 2 em}', '{Space}', '{space {x}}']) assert.equal(findSpaces(t).length, 0, t);
  assert.ok(SPACE.test('{space 2em | a:b}'));
});

test('the characters a forced space stands for, and its HTML (no style attribute)', () => {
  assert.equal(spaceChars({ count: 3 }), NB.repeat(3));
  assert.equal(spaceChars({ em: 2 }), '\u2003\u2003');
  assert.equal(spaceChars({ em: 1.5 }), '\u2003\u2002');
  assert.equal(spaceChars({ em: 0.25 }), '\u2005');
  assert.equal(spaceChars({ em: 0.75 }), '\u2002\u2005');
  assert.equal(spaceHTML(findSpaces('{space 2em}')[0]), '<span class="di-space" data-di-space="2em">\u2003\u2003</span>');
  assert.equal(spaceHTML(findSpaces('{space}')[0]), `<span class="di-space" data-di-space="1">${NB}</span>`);
  assert.equal(spaceHTML(findSpaces('{space 2cm}')[0]), `<span class="di-space">${NB}</span>`, 'a width not known: one space');
  assert.ok(!/style=/.test(spaceHTML({ em: 3 })));
});

test('the renderer: {space} drawn as a span, in captions too; the literal characters untouched; code left alone', () => {
  const r = renderArticle(PAGE, { render: marked() });
  assert.ok(r.html.includes(`Name:<span class="di-space" data-di-space="3">${NB.repeat(3)}</span>Date:<span class="di-space" data-di-space="2em">\u2003\u2003</span>Place:`));
  assert.ok(r.html.includes(`Place:<span class="di-space" data-di-space="1">${NB}</span>End<span class="di-space">${NB}</span>.`));
  assert.ok(r.html.includes(`Masks<span class="di-space" data-di-space="2">${NB}${NB}</span>in a row`), 'a figure caption');
  assert.equal(r.html.split('{space').length - 1, 2, 'no tag left but the two in code');
  assert.ok(r.html.includes('<code>{space 9}</code>'));
  assert.ok(r.html.includes(`{space}${NB}line\\`), 'a code block as written');
  for (const ch of [NB, THIN, SHY, NBH]) assert.ok(r.html.includes(ch), `U+${ch.codePointAt(0).toString(16)}`);
  assert.ok(r.html.includes(`p.${NB}94`) && r.html.includes(`Extra${SHY}ordinary`) && r.html.includes(`T${NBH}shirt`));
  // Markdown's own line breaks: the backslash form and two spaces.
  assert.ok(r.html.includes('breaks<br>') && r.html.includes('spaces<br>'));
  // The width it doesn't know is reported.
  assert.ok(r.crossref.some(p => p.code === 'space' && /2cm/.test(p.message)));
  assert.ok(!r.crossref.some(p => p.code === 'space' && !/2cm/.test(p.message)));
  // Print (and Pages, and HTML export, which take the same article) carry the span.
  assert.ok(printDocument('A{space 2em}B', {}, { render: marked() }).includes('A<span class="di-space" data-di-space="2em">\u2003\u2003</span>B'));
});

test('a host\'s helpers: {space} to its characters for any Markdown renderer, or stripped to one space', () => {
  const t = 'A{space 3}B `{space}` C{space 1.5em | x:y}D';
  assert.equal(spacesToText(t), `A${NB.repeat(3)}B \`{space}\` C\u2003\u2002D`);
  assert.equal(stripSpaces(t), 'A B `{space}` C D');
  assert.equal(spacesToText('nothing here'), 'nothing here');
  // Through a plain Markdown renderer the characters survive.
  assert.ok(marked()(spacesToText('Name:{space 3}Date')).includes(`Name:${NB.repeat(3)}Date`));
});

test('line breaks: a backslash or trailing spaces, when the paragraph goes on', () => {
  const text = [
    'One\\', 'two  ', 'three   ', '', 'Escaped\\\\', 'not', '# Heading  ', 'below', 'end  ', '- item', 'para\\', '```',
    'code\\', 'more', '```', '> quoted  ', '> on', 'tab\t', 'x', '| a |  ', '| b |'
  ].join('\n');
  const br = findLineBreaks(text);
  const at = s => text.indexOf(s);
  assert.deepEqual(br.map(b => [text.slice(b.start, b.end), b.form]), [['\\', 'backslash'], ['  ', 'spaces'], ['  ', 'spaces']]);
  assert.equal(br[0].start, at('One\\') + 3);
  assert.equal(br[2].start, at('> quoted  ') + 8, 'inside a quote');
  // The chip for spaces says so; both are fixed (moving a backslash would make it something else).
  const chips = typographicChips('a  \nb\\\nc').filter(c => c.kind === 'line-break');
  assert.deepEqual(chips.map(c => [c.text, c.fixed]), [['↵ spaces', true], ['↵', true]]);
});

test('the literal characters: runs as one chip, never in code', () => {
  const t = `a${NB}${NB}b ${THIN} \`${NB}\` ${SHY}${NBH}`;
  assert.deepEqual(findTypoChars(t).map(c => [c.kind, c.count]), [['nbsp', 2], ['thin-space', 1], ['soft-hyphen', 1], ['nb-hyphen', 1]]);
  const chips = typographicChips(t);
  assert.deepEqual(chips.map(c => c.text), ['nbsp ×2', 'thin', 'soft -', 'nb -']);
  assert.ok(chips.every(c => c.explain && c.title && TYPO_KINDS.includes(c.kind)));
  assert.deepEqual(Object.values(TYPO_CHARS).map(d => d.kind), ['nbsp', 'thin-space', 'soft-hyphen', 'nb-hyphen']);
  // With the markers shown as written, the same stretches are marked instead.
  const marks = typographicMarks(t);
  assert.deepEqual(marks.map(m => m.class), chips.map(c => `di-typo-mark di-typo-mark-${c.kind}`));
});

test('explain this chip: one sentence for each', () => {
  const said = [
    explainTypographic({ kind: 'nbsp' }), explainTypographic({ kind: 'nbsp', count: 2 }),
    explainTypographic({ kind: 'space' }), explainTypographic({ kind: 'space', count: 3 }), explainTypographic({ kind: 'space', em: 2 }),
    explainTypographic({ kind: 'space', width: '2cm', problem: true }),
    explainTypographic({ kind: 'line-break' }), explainTypographic({ kind: 'line-break', form: 'spaces' }),
    explainTypographic({ kind: 'thin-space' }), explainTypographic({ kind: 'soft-hyphen' }), explainTypographic({ kind: 'nb-hyphen' })
  ];
  assert.deepEqual(said, [
    'A non-breaking space: the words either side stay on one line.',
    'Two non-breaking spaces: the words either side stay on one line.',
    'A space that Markdown won’t collapse.',
    'Three spaces that Markdown won’t collapse.',
    'A space 2em wide that Markdown won’t collapse.',
    'A forced space of width “2cm”, which this editor doesn’t know, kept as written and drawn as one space.',
    'Starts a new line without starting a new paragraph.',
    'Starts a new line without starting a new paragraph, written as spaces at the end of the line (which are otherwise invisible).',
    'A thin space, narrower than a word space.',
    'A soft hyphen: a long word may break here, with a hyphen, at the end of a line; otherwise it doesn’t show.',
    'A non-breaking hyphen: the words either side stay on one line.'
  ]);
  for (const s of said) { assert.ok(!/click|this chip/i.test(s), s); assert.match(s, /\.$/); }
});

test('Insert ▸ Space ▸: its commands, in the menus and the context menu, and a host can turn them off', () => {
  assert.deepEqual(SPACE_INSERTS.map(s => [s.id, s.text]), [['space-nbsp', NB], ['space-forced', '{space}'], ['space-line-break', '\\\n'],
    ['space-thin', THIN], ['space-soft-hyphen', SHY], ['space-nb-hyphen', NBH], ['space-v-half', '{break space 0.5}'],
    ['space-v-1', '{break space 1}'], ['space-v-2', '{break space 2}'], ['space-v-custom', null]]);
  for (const s of SPACE_INSERTS) assert.equal(commandDef(s.id).label, s.label);
  const sub = layoutFor('insert', 'menu').flatMap(g => g.items).find(i => i.id === 'space');
  assert.deepEqual(sub.submenu, SPACE_INSERTS.map(s => s.id));
  assert.ok(INSERT_ITEMS.includes('space'));
  assert.equal(resolveInsert({ insert: { space: false } }).space, false);
  assert.deepEqual([...hiddenCommands(resolveInsert({ insert: { space: false } }))], SPACE_INSERTS.map(s => s.id));
  const has = id => !hiddenCommands(resolveInsert({ insert: { space: false } })).has(id);
  assert.ok(!layoutFor('insert', 'menu', { has }).flatMap(g => g.items).some(i => i.id === 'space'), 'the submenu goes with them');
  // The context menu's Insert ▸ Space ▸, on text, not in code; blank space not in a list (it is a block of lines).
  const items = line => contextMenuItems({ kind: 'empty', line, has: { space: true } });
  const spaceSub = line => (items(line).find(i => i.id === 'insert')?.submenu || []).find(i => i.id === 'space')?.submenu.map(i => i.id) || [];
  assert.deepEqual(spaceSub({}), SPACE_INSERTS.map(s => s.id));
  assert.deepEqual(spaceSub({ code: true }), []);
  assert.deepEqual(spaceSub({ list: 'ul' }), SPACE_INSERTS.filter(s => !s.block).map(s => s.id));
  // On a typographic chip: Edit… (the Space dialog); a line break written as a backslash or spaces (fixed) has no Remove.
  const chipMenu = (kind, fixed = false) => contextMenuItems({ kind: 'chip', chip: { kind, fixed }, has: {} }).filter(i => i !== 'separator').map(i => i.label);
  assert.ok(chipMenu('nbsp').includes('Edit…') && chipMenu('nbsp').includes('Remove'));
  assert.ok(!chipMenu('line-break', true).includes('Remove'));
});

test('Remove on a no-break, thin, or forced space leaves an ordinary space, unless one is there', () => {
  const rm = (t, kind) => { const c = typographicChips(t).find(x => x.kind === kind); const r = removeChip(t, c); return t.slice(0, r.start) + r.text + t.slice(r.end); };
  assert.equal(rm(`p.${NB}94`, 'nbsp'), 'p. 94');
  assert.equal(rm(`10${THIN}000`, 'thin-space'), '10 000');
  assert.equal(rm('a {space 3} b', 'space'), 'a  b');
  assert.equal(rm('a{space 3}b', 'space'), 'a b');
  assert.equal(rm(`Extra${SHY}ordinary`, 'soft-hyphen'), 'Extraordinary');
});

test('word count: a forced space is a gap, never a word', () => {
  assert.equal(wordCount('Name:{space 3}Date and{space 2em | x:y}more').words, wordCount('Name: Date and more').words);
  assert.equal(wordCount(`p.${NB}94`).words, wordCount('p. 94').words);
});

const BLANK = `# Blank space and line breaks

A verse{break line}goes on{break line | style:"tight"}
and on.

{break space 2}

A gap of half a line follows.

  {break space 0.5 | note:"keep"}  

{break space 1.5em}

{break space}

{break space 3cm}

\`{break line}\` and

\`\`\`
{break space 2}
\`\`\`
`;

test('{break line} and {break space …}: written back byte for byte, a second pass changes nothing, options kept', () => {
  for (const id of ['citation', 'figure']) {
    const block = loadBlock(root + `src/blocks/${id}.js`, works).components[id];
    const once = roundtripMarkdown(block, BLANK);
    assert.equal(once, BLANK, `${id}: unchanged`);
    assert.equal(roundtripMarkdown(block, once), once, `${id}: a second pass changes nothing`);
  }
  assert.deepEqual(findBreakLines(BLANK).map(b => [b.raw, b.options]), [['{break line}', ''], ['{break line | style:"tight"}', 'style:"tight"']]);
  const v = findVSpaces(BLANK);
  assert.deepEqual(v.map(x => x.raw), ['{break space 2}', '  {break space 0.5 | note:"keep"}  ', '{break space 1.5em}', '{break space}', '{break space 3cm}']);
  assert.deepEqual(v.map(x => x.lines ?? x.em ?? null), [2, 0.5, 1.5, 1, null]);
  assert.equal(v[1].options, 'note:"keep"');
  for (const x of v) assert.equal(BLANK.slice(x.start, x.end), x.raw);
  // They aren't page breaks: findBreaks leaves them to spaces.js.
  assert.equal(findBreaks(BLANK).length, 0);
  assert.ok(BREAK_LINE.test('a{break line}b') && VSPACE.test('{break space 2}') && !VSPACE.test('text {break space 2}'));
  // Chips: the tag form is a line break you can move; blank space shows its amount.
  const chips = typographicChips(BLANK);
  assert.deepEqual(chips.filter(c => c.kind === 'line-break').map(c => [c.text, !!c.fixed]), [['↵', false], ['↵', false]]);
  assert.deepEqual(chips.filter(c => c.kind === 'vspace').map(c => c.text), ['↕ 2 lines', '↕ ½ line', '↕ 1.5em', '↕ 1 line', '↕ 3cm?']);
  const pad = chips.find(c => c.text === '↕ ½ line');
  assert.equal(BLANK.slice(pad.from, pad.to), '{break space 0.5 | note:"keep"}', 'the chip leaves the spaces around the line');
});

test('blank space: amounts in lines or em, an unknown one kept and reported, drawn with classes (no style attribute)', () => {
  assert.deepEqual(vspaceAmount(undefined), { lines: 1 });
  assert.deepEqual(vspaceAmount('2.5'), { lines: 2.5 });
  assert.deepEqual(vspaceAmount('0.25em'), { em: 0.25 });
  for (const bad of ['0', '0.3', String(MAX_LINES + 1), `${MAX_VEM + 1}em`, '0.1em', '3cm', 'two']) assert.ok(vspaceAmount(bad).problem, bad);
  assert.equal(vspaceClass({ lines: 2 }), 'di-vspace-l4');
  assert.equal(vspaceClass({ em: 1.5 }), 'di-vspace-e6');
  assert.equal(vspaceHTML({ lines: 2 }), '<div class="di-vspace di-vspace-l4" data-di-vspace="2" aria-hidden="true"></div>');
  assert.equal(vspaceHTML({ problem: 'x' }), '<div class="di-vspace di-vspace-l2" aria-hidden="true"></div>');
  // Every class an amount can make has a rule; the editor's stylesheet carries the same rules.
  for (let i = 1; i <= MAX_LINES * 2; i++) assert.ok(VSPACE_CSS.includes(`.di-vspace-l${i} {`), i);
  for (let i = 1; i <= MAX_VEM * 4; i++) assert.ok(VSPACE_CSS.includes(`.di-vspace-e${i} {`), i);
  const editorCSS = fs.readFileSync(root + 'src/editor/editor.css', 'utf8');
  for (const rule of VSPACE_CSS.split('\n')) assert.ok(editorCSS.includes(rule), rule);
  // Print (and Pages layout, which uses the print stylesheet) and the HTML export carry them too.
  assert.ok(printCSS({ article: '' }).includes(VSPACE_CSS));
  assert.ok(standaloneHTML({ title: 'T', article: '' }).includes(VSPACE_CSS));
});

test('the renderer: {break line} as <br>, blank space as its block, in print too; code left alone', () => {
  const r = renderArticle(BLANK, { render: marked() });
  assert.ok(r.html.includes('A verse<br class="di-break-line">goes on<br class="di-break-line">'));
  assert.ok(r.html.includes('<div class="di-vspace di-vspace-l4" data-di-vspace="2" aria-hidden="true"></div>'));
  assert.ok(r.html.includes('<div class="di-vspace di-vspace-l1" data-di-vspace="0.5" aria-hidden="true"></div>'));
  assert.ok(r.html.includes('<div class="di-vspace di-vspace-e6" data-di-vspace="1.5em" aria-hidden="true"></div>'));
  assert.equal(r.html.split('class="di-vspace ').length - 1, 5);
  assert.ok(r.html.includes('<code>{break line}</code>') && r.html.includes('{break space 2}\n</code>'));
  assert.ok(r.crossref.some(p => p.code === 'space' && /3cm/.test(p.message) && /one line/.test(p.message)));
  assert.ok(!/<p>\s*<\/p>/.test(r.html), 'no empty paragraphs');
  const paper = printDocument('One.\n\n{break space 2}\n\nTwo{break line}three.', {}, { render: marked() });
  assert.ok(paper.includes('di-vspace-l4') && paper.includes('Two<br class="di-break-line">three.'));
  // A host's helpers: {break line} as Markdown's backslash; blank space left out (or drawn with vspaceHTML).
  assert.equal(spacesToText('a{break line}b\nc{break line}\nd\n\n{break space 2}\n'), 'a\\\nb\nc\\\nd\n\n\n');
  assert.equal(stripSpaces('a{break line}b\nc{break line}\nd'), 'a b\nc\nd');
  assert.ok(marked()(spacesToText('a{break line}b')).includes('a<br>b'));
  assert.equal(wordCount('A verse{break line}goes on.\n\n{break space 2}\n\nMore.').words, 5);
});

test('changing a chip in place (the Space dialog): kinds, forms, and amounts, only what changed', () => {
  const text = `p.${NB}${NB}94 and a {space 2 | x:y} gap; Extra${SHY}ordinary; one\\\ntwo{break line}three  \nfour\n\n{break space 2 | k:v}\n`;
  const chip = kind => typographicChips(text).find(c => c.kind === kind);
  const found = (kind, list) => ({ ...list.find(x => x.start === chip(kind).from || (chip(kind).from >= x.start && chip(kind).from <= x.end)), kind });
  const apply = (f, choice) => { const r = typoReplacement(text, f, choice); return text.slice(0, r.start) + r.text + text.slice(r.end); };
  const nb = found('nbsp', findTypoChars(text));
  assert.ok(apply(nb, { kind: 'thin-space' }).startsWith(`p.${THIN}${THIN}94`), 'a run keeps its length');
  assert.ok(apply(nb, { kind: 'space', amount: '2' }).startsWith('p.{space 2}94'));
  assert.equal(apply(nb, { kind: 'nbsp' }), text, 'the same choice changes nothing');
  const sp = { ...findSpaces(text)[0], kind: 'space' };
  assert.ok(apply(sp, { kind: 'space', amount: '1.5em' }).includes('{space 1.5em | x:y}'), 'options kept');
  assert.ok(apply(sp, { kind: 'nbsp' }).includes(`a ${NB} gap`));
  assert.equal(apply(sp, { kind: 'space', amount: '2' }), text);
  const hy = found('soft-hyphen', findTypoChars(text));
  assert.ok(apply(hy, { kind: 'nb-hyphen' }).includes(`Extra${NBH}ordinary`));
  const lb = findLineBreaks(text).map(b => ({ ...b, kind: 'line-break' }));
  assert.ok(apply(lb[0], { kind: 'line-break', form: 'tag' }).includes('one{break line}\ntwo'));
  assert.ok(apply(lb[1], { kind: 'line-break', form: 'backslash' }).includes('two\\\nthree'));
  assert.ok(apply(lb[2], { kind: 'line-break', form: 'backslash' }).includes('three\\\nfour'), 'spaces become a backslash');
  assert.equal(apply(lb[2], { kind: 'line-break', form: 'spaces' }), text);
  const vs = { ...findVSpaces(text)[0], kind: 'vspace' };
  assert.ok(apply(vs, { kind: 'vspace', amount: '0.5' }).includes('{break space 0.5 | k:v}'));
  assert.equal(writeSpaceAmount('{space 3 | a:b}', null), '{space | a:b}');
  assert.equal(writeSpaceAmount('  {break space | a}  ', '2em'), '  {break space 2em | a}  ');
  // Groups: what a chip can become.
  assert.deepEqual(TYPO_GROUPS.space, ['nbsp', 'thin-space', 'space']);
  assert.equal(typoGroup('nb-hyphen'), 'hyphen');
  assert.equal(typoGroup('vspace'), 'vspace');
  // The dialog's amount, checked as the tag would be.
  assert.deepEqual(amountFrom('space', '3', 'count'), { amount: '3', value: { count: 3 } });
  assert.deepEqual(amountFrom('vspace', '1.5', 'em'), { amount: '1.5em', value: { em: 1.5 } });
  assert.match(amountFrom('vspace', '0.3', 'lines').problem, /^Lines in halves/);
  assert.equal(amountFrom('space', 'x', 'count').problem, 'Type a number.');
  for (const k of [...TYPO_GROUPS.space, ...TYPO_GROUPS.hyphen, 'backslash', 'tag', 'spaces']) assert.ok(TYPO_LABELS[k], k);
});

test('US spellings in what the chips, menus, and sentences say', () => {
  const words = [...SPACE_INSERTS.map(s => s.label), ...Object.values(TYPO_LABELS), ...typographicChips(PAGE + BLANK).flatMap(c => [c.text, c.title, c.explain])].join(' ');
  assert.ok(!/centre|colour|metre|grey|behaviour|recognis|organis/i.test(words), words);
});

test('the data contract gives hosts the same three patterns', () => {
  const doc = fs.readFileSync(root + 'docs/data-contract.md', 'utf8');
  for (const r of [SPACE, BREAK_LINE, VSPACE]) assert.ok(doc.includes('/' + r.source + '/'), r.source);
});
