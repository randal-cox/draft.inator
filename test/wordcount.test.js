// Tools → Word count (src/editor/wordcount.js) and the Tools menu (src/editor/tools-menu.js): the counting rules,
// part by part; the selection; code, maths, and citations; the limit; the settings' layers; the front matter round trip
// of the word_count group; and that it all runs in plain Node.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { wordCount, wordCountLine, citationWords, citationWorks, wordsIn, PARTS, THINGS, formatCount } from '../src/editor/wordcount.js';
import { thingText, OPEN_KEY, countColumns, ROW_ICONS, openCount, openWordCount, countChoices, sameChoices, forThisCount, countedLine, countReport, choicesForDocument, partNotes, countNotes, limitNote } from '../src/editor/wordcount-dialog.js';
import { reportText } from '../src/editor/report.js';
import { numberDocument } from '../src/editor/numbering.js';
import { resolveToolsMenu, RESERVED_TOOLS } from '../src/editor/tools-menu.js';
import { resolveDocument, readDocumentSettings, writeDocumentSettings, withSetting, describeDocument, SETTINGS, GROUPS } from '../src/editor/document.js';

const ALL = { word_count: { body: true, headings: true, abstract: true, quotes: true, captions: true, tables: true, footnotes: true, references: true } };
const part = (r, id) => r.parts.find(p => p.id === id);
const words = (r, id) => part(r, id).words;

const FIXTURE = `---
title: Front matter is never counted
document:
  word_count:
    limit: 3
---
# A title here

## Abstract

Short abstract words.

## Introduction

Two words {cite bell-1992 | cue:"Bell 1992" | locator:94} and $x$ here, see {ref fig:m}.
- 1. item one
- [x] item two

> Quoted line
lazy line

{figure /x.png | alt:"alt text is not counted" | caption:"A mask $y$" | credit:"Ann Cox" | label:fig:m}

{table label:tab:t | title:"Counts here" | caption:"Note."}
| A b | C |
| --- | - |
| 1 | two |
{/table}

\`\`\`
code words here
\`\`\`

$$a+b$$ {#eq:a}

Text[^1] with \`code\` and [a link](http://x.com/a-b-c) and https://example.com/path.

[^1]: The footnote text.
    More footnote.

{cite endnote}

References
----------

Bell, C. 1992. Ritual.
`;

test('each part of the fixture, counted by its Markdown', () => {
  const r = wordCount(FIXTURE, ALL, { references: ['Bell, Catherine. 1992. Ritual Theory.'] });
  assert.equal(words(r, 'headings'), 4, '“A title here” and “Introduction”');
  assert.equal(words(r, 'abstract'), 4, 'the heading Abstract and its section');
  // Two words and x here see Figure 1 (8); item one, item two (4, list marks and the task box aren't words);
  // Text with and a link and <one web address> (7). Code, footnote marks, and link addresses aren't words.
  assert.equal(words(r, 'body'), 19);
  assert.equal(words(r, 'quotes'), 4, 'a lazy line belongs to its quote');
  assert.equal(words(r, 'captions'), 6, 'a figure\'s caption (its maths one word) and a table\'s title and caption; never alt or credit');
  assert.equal(words(r, 'tables'), 5, 'the cells, not the delimiter row');
  assert.equal(words(r, 'footnotes'), 5, 'a definition and its indented continuation');
  assert.equal(words(r, 'references'), 10, 'the References section (setext heading) and the list passed in');
  assert.equal(r.words, 19 + 4 + 4 + 4 + 6 + 5 + 5 + 10);
  assert.deepEqual(r.citations, { count: 1, words: 3, counted: false });
  assert.deepEqual(r.maths, { inline: 2, displayed: 1 });
  assert.equal(r.code, 2, 'a fenced block and a code span, not counted');
  assert.equal(r.limit, 0, 'the front matter is not read for settings here: the caller resolves them');
  assert.equal(r.selection, null);
});

test('defaults: body text, headings, the abstract, and quotes count; captions, tables, footnotes, references, and citations don\'t', () => {
  assert.deepEqual(PARTS.filter(p => p.counts).map(p => p.id), ['body', 'headings', 'abstract', 'quotes']);
  const r = wordCount(FIXTURE, undefined, { references: ['Not counted by default.'] });
  assert.equal(r.words, 19 + 4 + 4 + 4);
  assert.deepEqual(r.parts.map(p => p.counts), [true, true, true, true, false, false, false, false]);
  assert.equal(words(r, 'captions'), 6, 'a part that doesn\'t count is still counted, for the dialog');
});

test('front matter never counts, and a body without it counts the same', () => {
  const body = FIXTURE.replace(/^---[\s\S]*?\n---\n/, '');
  const a = wordCount(FIXTURE, ALL), b = wordCount(body, ALL);
  assert.deepEqual({ ...a, selection: null }, { ...b, selection: null });
  assert.equal(wordCount('---\ntitle: Many words in a title\n---\n', ALL).words, 0);
});

test('citations count as their cue words, with prefix and page, in the part they\'re in, when the settings say so', () => {
  assert.equal(citationWords('bell-1992 | cue:"Bell 1992" | locator:94'), 'Bell 1992 94');
  assert.equal(citationWords('a | prefix:see | cue:"Ann Cox 1995"; local:b-2001'), 'see Ann Cox 1995; b-2001', 'no cue: the id');
  assert.equal(citationWords('a | note:"Old 1990"'), 'Old 1990', 'note: is the cue before 0.6');
  assert.equal(citationWords('pending-1 | cue:"Smith" | comment:"never counted"'), 'Smith');
  const text = 'One {cite bell-1992 | cue:"Bell 1992" | locator:94}.\n\n> Quoted {cite a | cue:"Ann"}.';
  const off = wordCount(text), on = wordCount(text, { word_count: { citations: true } });
  assert.equal(off.words, 2);
  assert.equal(on.words, 2 + 3 + 1);
  assert.equal(words(on, 'quotes'), 2, 'in the quote it\'s in');
  assert.deepEqual(on.citations, { count: 2, words: 4, counted: true });
  assert.ok(on.characters > off.characters, 'cue words are characters too when they count');
  const caption = '{figure /x.png | caption:"Masks {cite a | cue:\\"Ann Cox\\"}"}';
  assert.equal(wordCount(caption, { word_count: { captions: true, citations: true } }).words, 3, 'in a caption, with the caption');
  assert.equal(wordCount(caption, { word_count: { captions: true } }).words, 1);
});

test('maths: inline is one word; displayed is not counted; code is never counted', () => {
  const r = wordCount('Where $\\frac{a}{b}$ is big and $5 and $10 are prices.\n\n$$\nx + y\n$$\n\n`code here` ok\n\n```js\nlots of code\n```\n\n~~~\nmore\n~~~');
  assert.equal(r.words, 10 + 1, 'Where <maths> is big and 5 and 10 are prices (10); ok');
  assert.deepEqual(r.maths, { inline: 1, displayed: 1 });
  assert.equal(r.code, 3);
});

test('cross-references count as they read, by the settings\' words', () => {
  const text = '{figure /x.png | caption:"x" | label:fig:a}\n\nSee {ref fig:a} and {ref fig:none}.';
  assert.equal(wordCount(text).words, 6, 'See Figure 1 and, for a label that doesn\'t exist, the label as written (fig none)');
  assert.equal(wordCount(text, { words: { fig: 'Plate number' } }).words, 7);
});

test('characters with and without spaces, and paragraphs', () => {
  const r = wordCount('# Head\n\nOne **two** three.\nFour.\n\n- a b\n- c\n\nfive_six seven_');
  assert.equal(r.words, 1 + 4 + 3 + 3, 'an underscore joins nothing: five, six, seven');
  assert.equal(r.paragraphs, 5, 'the heading, the paragraph, two items, the last line');
  assert.equal(r.characters, 'Head'.length + 'One two three. Four.'.length + 'a b'.length + 'c'.length + 'five_six seven'.length);
  assert.equal(r.charactersNoSpaces, 'Head'.length + 'Onetwothree.Four.'.length + 'ab'.length + 'c'.length + 'five_sixseven'.length);
});

test('sections named exactly: Abstract and References run to the next heading of their level or above; others don\'t', () => {
  const text = '## 1. Abstract:\n\nA b.\n\n### Inside\n\nC.\n\n## Methods\n\nD e f.\n\n## Bibliography\n\nG.\n\n## Referencing styles\n\nH.';
  const r = wordCount(text, ALL);
  assert.equal(words(r, 'abstract'), 2 + 2 + 1 + 1, 'numbered (the number is a word) and with a colon, its subsection too');
  assert.equal(words(r, 'references'), 2);
  assert.equal(words(r, 'headings'), 1 + 2);
  assert.equal(words(r, 'body'), 3 + 1, '“Referencing styles” is not a references section');
});

test('markers on a line of their own, comments, images, HTML tags, and entities are not words', () => {
  const text = '{break page}\n\n{only members}\n\nKept &amp; <b>bold</b> <!-- a hidden note -->\n\n![a picture of words](/x.png)\n\n{end only}\n\n[id]: https://example.com\n\n{cite x | cue:"Alone"}';
  const r = wordCount(text, { word_count: { citations: true } });
  assert.equal(r.words, 3, 'Kept bold, and a citation alone on its line is a citation, not a marker');
});

test('the selection: what\'s selected, by the same rules; clipped mid-paragraph; atoms whole', () => {
  const text = 'Alpha beta gamma {cite a | cue:"Ann Cox"} delta.\n\n```\ncode\n```\n\n$$x$$\n\nepsilon zeta.';
  const at = text.indexOf('beta'), to = text.indexOf('delta') + 2;
  const r = wordCount(text, { word_count: { citations: true } }, { selection: { start: at, end: to } });
  assert.equal(r.selection.words, 2 + 2 + 1, 'beta gamma, the citation whole, and “de”');
  assert.equal(r.selection.citations.count, 1);
  assert.equal('limit' in r.selection, false);
  const all = wordCount(text, {}, { selection: { start: 0, end: text.length }, references: ['Not in a selection'] });
  assert.equal(all.selection.words, all.words - 0, 'everything selected: the same count (the works cited list is never selected)');
  assert.equal(all.selection.code, 1);
  assert.equal(all.selection.maths.displayed, 1);
  assert.equal(wordCount(text, {}, { selection: { start: 3, end: 3 } }).selection, null, 'an empty selection is none');
  // Positions are in the text as given, front matter and all.
  const fm = '---\na: b\n---\n';
  const s = wordCount(fm + text, {}, { selection: { start: fm.length + at, end: fm.length + at + 4 } });
  assert.equal(s.selection.words, 1);
});

test('the limit: over it, the status line says “4,212 / 4,000 words” and warns', () => {
  const text = Array.from({ length: 4212 }, (_, i) => 'w' + i).join(' ');
  const r = wordCount(text, { word_count: { limit: 4000 } });
  assert.equal(r.words, 4212);
  assert.equal(r.over, 212);
  assert.deepEqual(wordCountLine(r), { text: '4,212 / 4,000 words', over: true, said: '4,212 words, 212 over the limit of 4,000' });
  const under = wordCount(text, { word_count: { limit: 5000 } });
  assert.equal(under.over, 0);
  assert.deepEqual(wordCountLine(under), { text: '4,212 / 5,000 words', over: false, said: '4,212 words of a limit of 5,000' });
  assert.deepEqual(wordCountLine(wordCount('one')), { text: '1 word', over: false, said: '1 word' });
  assert.equal(formatCount(1234567), '1,234,567');
});

test('settings precedence: built-in, site, collection, host, article; invalid values fall through', () => {
  const layers = { site: { word_count: { captions: true, limit: 100 } }, collection: { word_count: { limit: 50 } },
    article: { word_count: { captions: false, citations: 'yes', limit: -1 } } };
  const d = describeDocument(layers);
  assert.equal(d.settings.word_count.captions, false, 'the article wins');
  assert.equal(d.settings.word_count.limit, 50, 'an invalid limit falls through to the collection');
  assert.equal(d.settings.word_count.citations, false, '“yes” isn\'t true');
  assert.deepEqual(d.notes.filter(n => n.layer === 'article').map(n => n.path).sort(), ['word_count.citations', 'word_count.limit']);
  const text = '{figure /x.png | caption:"Two words"}\n\nBody here.';
  assert.equal(wordCount(text, resolveDocument({ site: layers.site })).words, 4);
  assert.equal(wordCount(text, resolveDocument(layers)).words, 2);
  assert.equal(wordCount(text, { word_count: { captions: true } }).words, 4, 'a partial object is filled in from the defaults');
  assert.ok(GROUPS.some(g => g.id === 'word_count'));
  assert.deepEqual(SETTINGS.filter(s => s.group === 'word_count').map(s => s.path.slice(11)), [...PARTS.map(p => p.id), 'citations', 'limit',
    'limits.characters', 'limits.characters_no_spaces', 'limits.paragraphs', 'limits.pages', 'words_per_page']);
});

test('front matter: the word_count group written changing only what changed, and a second pass changes nothing', () => {
  const fm = '---\ntitle: A\ndocument:\n  words:\n    fig: Fig.   # kept\n---\n';
  const before = readDocumentSettings(fm).value;
  const next = withSetting(withSetting(withSetting(before, 'word_count.limit', 4000), 'word_count.captions', true), 'word_count.citations', false);
  const out = writeDocumentSettings(fm, before, next);
  assert.equal(out, '---\ntitle: A\ndocument:\n  words:\n    fig: Fig.   # kept\n  word_count:\n    captions: true\n    citations: false\n    limit: 4000\n---\n');
  // (Written in the settings' order, which is the dialog's.)
  const again = readDocumentSettings(out).value;
  assert.deepEqual(again.word_count, { limit: 4000, captions: true, citations: false }, 'read back as a number and booleans');
  assert.equal(writeDocumentSettings(out, again, structuredClone(again)), out);
  const back = ['limit', 'captions', 'citations'].reduce((v, k) => withSetting(v, 'word_count.' + k, undefined), again);
  assert.equal(writeDocumentSettings(out, again, back), fm, 'use the inherited settings: the group goes');
});

test('the Tools menu: Count on by default; false takes it out; a host function wins; host items checked', () => {
  const fn = () => {};
  assert.deepEqual(resolveToolsMenu({}), { count: true, compare: true, authorship: true, cues: true, items: [], problems: [] });
  assert.deepEqual(resolveToolsMenu({ tools: false }), { count: false, compare: false, authorship: false, cues: false, items: [], problems: [] });
  assert.equal(resolveToolsMenu({}).cues, true, 'Check cues… is on by default');
  assert.equal(resolveToolsMenu({ tools: { cues: false } }).cues, false);
  assert.equal(resolveToolsMenu({ tools: { compare: false } }).compare, false);
  assert.equal(resolveToolsMenu({ tools: { authorship: fn } }).authorship, fn);
  assert.equal(resolveToolsMenu({ tools: { count: false } }).count, false);
  assert.equal(resolveToolsMenu({ tools: { count: fn } }).count, fn);
  // wordCount, its first name, still works, and count wins when both are given.
  assert.equal(resolveToolsMenu({ tools: { wordCount: false } }).count, false);
  assert.equal(resolveToolsMenu({ tools: { wordCount: fn } }).count, fn);
  assert.equal(resolveToolsMenu({ tools: { count: true, wordCount: false } }).count, true);
  const run = () => {};
  const r = resolveToolsMenu({ tools: { items: [
    { id: 'readability', label: 'Readability…', run }, { id: 'readability', label: 'Again', run }, { id: 'word-count', label: 'Mine', run },
    { id: 'count', label: 'Mine too', run }, { id: 'Bad id', label: 'x', run }, { id: 'nolabel', label: ' ', run }, { id: 'norun', label: 'No run' }, null] } });
  assert.deepEqual(r.items, [{ id: 'readability', label: 'Readability…', run }]);
  assert.equal(r.problems.length, 7);
  assert.match(r.problems.join('\n'), /used twice[\s\S]*editor’s own[\s\S]*editor’s own[\s\S]*lowercase[\s\S]*label[\s\S]*run\(editor\)/);
  assert.deepEqual(RESERVED_TOOLS, ['count', 'word-count', 'compare-versions', 'who-wrote-what', 'check-cues']);
  assert.match(resolveToolsMenu({ tools: { items: 'x' } }).problems[0], /a list/);
});

test('the counting runs in plain Node, with no window or document (a server, a Worker, a build)', () => {
  const script = `
    if (typeof window !== 'undefined' || typeof document !== 'undefined') throw new Error('a page is here');
    const w = await import(${JSON.stringify(new URL('../src/editor/wordcount.js', import.meta.url).href)});
    const t = await import(${JSON.stringify(new URL('../src/editor/tools-menu.js', import.meta.url).href)});
    const r = w.wordCount('# Hi\\n\\nTwo words {cite a | cue:"Ann"}.', { word_count: { citations: true, limit: 2 } });
    process.stdout.write(w.wordCountLine(r).text + ' ' + t.resolveToolsMenu({}).count);`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', script], { encoding: 'utf8' });
  assert.equal(r.stderr, '');
  assert.equal(r.stdout, '4 / 2 words true');
});

const THINGS_TEXT = `Intro {cite bell-1992 | cue:"Bell 1992"} and {cite local:bell-1992; cox-1995}[^n] see {ref fig:a}, {ref tab:t}, and {ref fig:gone}.

{figure /a.png | caption:"Masks {cite ann-2001} and {ref eq:e}" | label:fig:a}

{figure /b.png | caption:"Not numbered"}

{table label:tab:t | title:"Counts {cite dee-2010}" | caption:"Note."}
| A | B |
| - | - |
| 1 | 2 |
{/table}

| Bare | table |
| ---- | ----- |
| 3    | 4     |

$$a = b$$ {#eq:e}

$$c = d$$

Code: \`{cite in-code}\` and \`[^n]\` and \`{ref fig:a}\`.

\`\`\`
{figure /c.png | caption:"In code" | label:fig:c}
$$e = f$$ {#eq:f}
{table title:"In code"}
| x | y |
| - | - |
{/table}
\`\`\`

Twice[^n], and a mark with no note[^none].

[^n]: The note, {cite eve-2020}.
[^unused]: Defined, never marked.
`;

test('things: figures, tables, equations (numbered and not), citations and works, footnotes, and cross-references', () => {
  assert.deepEqual(THINGS.map(t => t.label), ['Figures', 'Tables', 'Equations', 'Citations', 'Footnotes', 'Cross-references']);
  const r = wordCount(THINGS_TEXT);
  assert.deepEqual(Object.keys(r.things), THINGS.map(t => t.id), 'in the dialog\'s order');
  assert.deepEqual(r.things, {
    figures: { count: 2, numbered: 1 },
    tables: { count: 2, numbered: 1 },
    equations: { count: 2, numbered: 1 },
    citations: { count: 5, works: 5 },
    footnotes: { count: 1 },
    crossrefs: { count: 4, missing: 1 }
  });
  // Numbered as the preview numbers them (numberDocument): figures, tables, and equations.
  const n = numberDocument(THINGS_TEXT);
  assert.equal(r.things.figures.numbered, n.figures.length);
  assert.equal(r.things.tables.numbered, n.tables.length);
  assert.equal(r.things.equations.numbered, n.equations.length);
  // Every equation numbered: both displayed equations are.
  assert.deepEqual(wordCount(THINGS_TEXT, { numbering: { equations: 'all' } }).things.equations, { count: 2, numbered: 2 });
  assert.deepEqual(citationWorks('local:a | cue:"A"; b; "q|x"'), ['a', 'b', '"q|x"']);
});

test('things: a citation in a caption counts, in the status line\'s count and the dialog\'s alike', () => {
  const text = '{figure /x.png | caption:"Masks {cite a | cue:\\"Ann\\"}"}\n\n{table title:"T {cite b}"}\n| a |\n| - |\n| 1 |\n{/table}\n\nBody {cite c}.';
  const r = wordCount(text);
  assert.equal(r.things.citations.count, 3);
  assert.equal(r.citations.count, 3, 'the same number the notes give');
});

test('things in code are never counted', () => {
  const code = 'A `{cite x}` and `{ref fig:a}`.\n\n```\n{figure /c.png | caption:"c" | label:fig:c}\n$$x$$ {#eq:x}\n| a | b |\n| - | - |\n| 1 | 2 |\n[^1]\n```\n\n~~~\n{cite y}\n~~~\n\n[^1]: Note.';
  const r = wordCount(code);
  for (const t of THINGS) assert.equal(r.things[t.id].count, 0, t.id);
});

test('things in the selection: any thing any of which is selected', () => {
  const at = THINGS_TEXT.indexOf('{figure /b.png'), to = THINGS_TEXT.indexOf('$$c = d$$');
  const r = wordCount(THINGS_TEXT, {}, { selection: { start: at, end: to } });
  assert.deepEqual(r.selection.things, {
    figures: { count: 1, numbered: 0 },
    tables: { count: 2, numbered: 1 },
    equations: { count: 1, numbered: 1 },
    citations: { count: 1, works: 1 },
    footnotes: { count: 0 },
    crossrefs: { count: 0, missing: 0 }
  });
  const intro = wordCount(THINGS_TEXT, {}, { selection: { start: 0, end: THINGS_TEXT.indexOf('\n') } }).selection.things;
  assert.deepEqual(intro.citations, { count: 2, works: 2 }, 'bell-1992 and local:bell-1992 are one work');
  assert.deepEqual(intro.footnotes, { count: 1 });
  assert.deepEqual(intro.crossrefs, { count: 3, missing: 1 });
  const whole = wordCount(THINGS_TEXT, {}, { selection: { start: 0, end: THINGS_TEXT.length } });
  assert.deepEqual(whole.selection.things, whole.things, 'everything selected: the same things');
});

test('how each thing reads in the dialog', () => {
  // Randal: "3 (2 numbered)"; just the number when all are numbered, or none.
  assert.equal(thingText('figures', { count: 2, numbered: 2 }), '2');
  assert.equal(thingText('tables', { count: 2, numbered: 0 }), '2');
  assert.equal(thingText('equations', { count: 3, numbered: 2 }), '3 (2 numbered)');
  assert.equal(thingText('figures', { count: 1200, numbered: 1 }), '1,200 (1 numbered)');
  assert.equal(thingText('figures', { count: 0, numbered: 0 }), '0');
  assert.equal(thingText('citations', { count: 5, works: 1 }), '5 (1 work)');
  assert.equal(thingText('citations', { count: 1200, works: 3 }), '1,200 (3 works)');
  assert.equal(thingText('crossrefs', { count: 4, missing: 1 }), '4 (1 to a missing label)');
  assert.equal(thingText('crossrefs', { count: 4, missing: 0 }), '4');
  assert.equal(thingText('footnotes', { count: 0 }), '0');
  assert.equal(OPEN_KEY, 'draft.inator:word-count:open');
});

test('the Count dialog: column headers only with a selection, an icon for every row, and its first name kept', () => {
  assert.equal(countColumns(false), null, 'the whole text alone: no header row, just the numbers');
  assert.deepEqual(countColumns(true), ['Whole text', 'Selection']);
  for (const k of ['words', 'characters', 'charactersNoSpaces', 'paragraphs', ...THINGS.map(t => t.id)]) assert.ok(ROW_ICONS[k], k);
  // The things use the Insert menu's own icons.
  assert.deepEqual(THINGS.map(t => ROW_ICONS[t.id]), ['figure', 'table', 'equation', 'citation', 'footnote', 'reference']);
  assert.equal(openWordCount, openCount);
});

test('Count for this viewing: switches start from the document, change only what counts, and say so', () => {
  const doc = { word_count: { captions: true, limit: 500 }, words: { fig: 'Fig.' } };
  const start = countChoices(doc);
  assert.deepEqual(start, { parts: { body: true, headings: true, abstract: true, quotes: true, captions: true, tables: false, footnotes: false, references: false }, citations: false });
  assert.ok(sameChoices(start, countChoices(doc)));
  const mine = { ...start, parts: { ...start.parts, headings: false }, citations: true };
  assert.ok(!sameChoices(start, mine));
  const s = forThisCount(doc, mine);
  assert.equal(s.word_count.headings, false);
  assert.equal(s.word_count.citations, true);
  assert.equal(s.word_count.limit, 500, 'the limit is the document\'s');
  assert.equal(s.words.fig, 'Fig.', 'everything else is the document\'s');
  assert.equal(doc.word_count.headings, undefined, 'the document\'s settings are not changed');
  assert.deepEqual(forThisCount(doc, null).word_count, forThisCount(doc, start).word_count);
  // The counts follow.
  const text = '# A heading here\n\nOne two three {cite bell-1992 | cue:"Bell 1992"}.\n';
  assert.equal(wordCount(text, forThisCount(doc, start)).words, 6);
  assert.equal(wordCount(text, forThisCount(doc, mine)).words, 5, 'no heading words, and the cue counts');
  assert.equal(countedLine(wordCount(text, forThisCount(doc, mine)), { changed: true }),
    'Counted: body text, abstract, block quotes, and captions; citations counted as their cue words; changed for this count.');
  assert.equal(countedLine(wordCount(text, {})), 'Counted: body text, headings, abstract, and block quotes; citations not counted.');
});

test('Count\'s Use for the document: only the word_count keys that differ are written, the rest kept, and a second pass changes nothing', () => {
  const fm = '---\ntitle: A\nmystery: [1, 2]   # not ours\ndocument:\n  words:\n    fig: Fig.   # kept\n  someday: yes\n---\n';
  const article = readDocumentSettings(fm).value;
  const site = { word_count: { captions: true } };
  const settings = describeDocument({ site, article }).settings;
  const start = countChoices(settings);
  assert.equal(choicesForDocument(article, settings, start), article, 'nothing differs: the article itself, nothing to write');
  // Headings off, and captions off (on from the site): both differ from the settings in force, so both are written.
  const mine = { ...start, parts: { ...start.parts, headings: false, captions: false } };
  const next = choicesForDocument(article, settings, mine);
  assert.deepEqual(next.word_count, { headings: false, captions: false });
  assert.equal(next.someday, 'yes', 'an unknown setting is kept');
  assert.equal(article.word_count, undefined, 'the article value given is not changed');
  const out = writeDocumentSettings(fm, article, next);
  assert.equal(out, fm.replace('  someday: yes\n', '  someday: yes\n  word_count:\n    headings: false\n    captions: false\n'));
  // Read back, the settings in force match the choices, so a second pass writes nothing.
  const again = readDocumentSettings(out).value;
  const now = describeDocument({ site, article: again }).settings;
  assert.ok(sameChoices(countChoices(now), mine));
  assert.equal(choicesForDocument(again, now, mine), again);
  assert.equal(writeDocumentSettings(out, again, choicesForDocument(again, now, mine)), out);
  // Undo: writing the old value back gives the page back byte for byte.
  assert.equal(writeDocumentSettings(out, again, article), fm);
  // A page with no document: key, and one with no front matter at all.
  const plain = '---\ntitle: B\n---\n';
  const n2 = choicesForDocument(undefined, resolveDocument({}), { ...countChoices({}), citations: true });
  assert.deepEqual(n2, { word_count: { citations: true } });
  const w2 = writeDocumentSettings(plain, undefined, n2);
  assert.equal(w2, '---\ntitle: B\ndocument:\n  word_count:\n    citations: true\n---\n');
  assert.equal(writeDocumentSettings(w2, readDocumentSettings(w2).value, undefined), plain, 'undone: the key goes');
  const w3 = writeDocumentSettings('', undefined, n2);
  assert.equal(readDocumentSettings(w3).value.word_count.citations, true);
  // A word_count written in a form the editor keeps as is: not overwritten.
  assert.throws(() => choicesForDocument({ word_count: 'strict' }, resolveDocument({}), { ...countChoices({}), citations: true }), /keeps as it is/);
});

test('Count\'s notes: only what applies to this text, short', () => {
  const plain = wordCount('# Title\n\nJust some words here.\n', {});
  assert.deepEqual(countNotes(plain), { topics: [], notes: [] }, 'plain prose: no notes at all');
  assert.deepEqual(partNotes(plain), []);
  assert.deepEqual(countNotes(plain, { frontMatter: true }), { topics: ['front matter'], notes: ['Front matter: not counted.'] });
  const text = '## Abstract\n\nShort.\n\n## Body\n\nWhere $n$ is {cite bell-1992 | cue:"Bell 1992"}, see {ref fig:a}.\n\n' +
    '{figure /a.png | caption:"A" | label:fig:a}\n\n$$x = 1$$\n\n`code`\n';
  const r = wordCount(text, {});
  const n = countNotes(r);
  assert.deepEqual(n.topics, ['citations', 'cross-references', 'maths', 'code', 'figures']);
  assert.deepEqual(n.notes, [
    '1 citation (2 cue words): not counted.',
    'A cross-reference counts as it reads: “Figure 2” is two words.',
    'Maths in a sentence: one word each (1).',
    '1 displayed equation: not counted.',
    'Code: not counted (1).',
    'Figures’ alt text and credits: not counted.'
  ]);
  assert.deepEqual(partNotes(r), ['Captions: figure captions, and table titles and captions.', 'Abstract: the section headed “Abstract”, up to the next heading of its level.']);
  for (const t of [...n.notes, ...partNotes(r)]) assert.doesNotMatch(t, /never|always|Front matter/, 'nothing defensive or beside the point');
});

test('Count\'s word limit: quiet when there is none, and where it comes from when there is', () => {
  assert.equal(limitNote(wordCount('One two.', {})), 'No word limit.');
  const r = wordCount('One two three.', { word_count: { limit: 4000 } });
  assert.equal(limitNote(r, 'site'), 'Word limit: 4,000 words, set by the site.');
  assert.equal(limitNote(r, 'article'), 'Word limit: 4,000 words, set for this page.');
  assert.equal(limitNote(r), 'Word limit: 4,000 words.');
  assert.equal(wordCountLine(r).text, '3 / 4,000 words');
});

test('Count\'s report: title, date, both columns with a selection, and what counted', () => {
  const text = '# Masks\n\nOne two three four.\n\n{figure /a.png | caption:"A" | label:fig:a}\n\n{figure /b.png | caption:"B"}\n';
  const r = wordCount(text, {}, { selection: { start: text.indexOf('One'), end: text.indexOf('four') } });
  const rep = countReport(r, { title: 'Masks', date: '24 Dec 2026' });
  assert.equal(reportText(rep), [
    'Count: Masks',
    '24 Dec 2026',
    '',
    'Text',
    '                          Whole text  Selection',
    'Words                              5          3',
    'Characters (with spaces)          24         13',
    'Characters (no spaces)            21         11',
    'Paragraphs                         2          1',
    '',
    'Things in it',
    '                      Whole text  Selection',
    'Figures           2 (1 numbered)          0',
    'Tables                         0          0',
    'Equations                      0          0',
    'Citations                      0          0',
    'Footnotes                      0          0',
    'Cross-references               0          0',
    '',
    'Counted: body text, headings, abstract, and block quotes; citations not counted.',
    ''
  ].join('\n'));
  const alone = reportText(countReport(wordCount(text, {}), { title: '', date: '1 Jan 2027', changed: true }));
  assert.match(alone, /^Count\n1 Jan 2027\n\nText\nWords {2,}5\n/);
  assert.match(alone, /changed for this count\.\n$/);
});

test('wordsIn is the Versions panel\'s tokenizer', () => {
  assert.equal(wordsIn('don’t stop—12.5 well-known'), 4);
});
