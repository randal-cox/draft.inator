// Document settings (src/editor/document.js): the layers and their precedence, round trips through the front matter,
// numbering by section and of every equation, the words, and that all of it runs in Node with no page at all.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
import { SETTINGS, DEFAULTS, resolveDocument, describeDocument, siteLayers, mergeLayers, documentChanges, withSetting,
  readDocumentSettings, writeDocumentSettings, sectionStarts, documentNames, captionSeparator } from '../src/editor/document.js';
import { findMath, numberLabels, refText, REF_NAMES, checkCrossrefs } from '../src/editor/crossref.js';
import { HOST_EVENTS } from '../src/editor/host.js';
import { splitFrontMatter, joinFrontMatter } from '../src/editor/frontmatter.js';

const root = new URL('..', import.meta.url).pathname;
const freeze = o => { if (o && typeof o === 'object') { Object.values(o).forEach(freeze); Object.freeze(o); } return o; };

test('the built-in settings are today\'s behavior', () => {
  assert.deepEqual(resolveDocument(), DEFAULTS);
  assert.deepEqual(DEFAULTS, { bundle: 'none', numbering: { equations: 'labeled', equation_style: 'plain', section_level: 2 },
    words: { fig: 'Figure', tab: 'Table', eq: 'Eq.', separator: '.' },
    placement: { figures: 'inline', tables: 'inline', footnotes: 'end', end_order: ['appendices', 'references', 'footnotes', 'tables', 'figures'] },
    print: { new_page_before: [] }, citations: { style: 'site', heading: '' },
    layout: { clear_at: 2 },
    word_count: { body: true, headings: true, abstract: true, quotes: true, captions: false, tables: false, footnotes: false,
      references: false, citations: false, limit: 0, limits: { characters: 0, characters_no_spaces: 0, paragraphs: 0, pages: 0 },
      words_per_page: 500 },
    page: { size: 'auto', width: '', height: '', orientation: 'portrait', margin: { top: '', right: '', bottom: '', left: '' }, header: { left: '', center: '', right: '{title}' },
      footer: { left: '', center: '{page}', right: '' }, first_page: 'no_header', section_first_page: 'same', numbering: { start: 1, from_section: 1, restart_at_sections: false } } });
  const names = documentNames(DEFAULTS);
  for (const k of ['eq', 'fig', 'tab']) assert.equal(names[k](3), REF_NAMES[k](3), `words.${k} reads as REF_NAMES did`);
  assert.equal(captionSeparator(DEFAULTS), '.');
  const text = 'A $$x$$ {#eq:a} and $$y$$ then $$z$$ {#eq:b}.';
  const items = findMath(text).filter(m => m.kind === 'math' && m.display);
  assert.deepEqual([...numberLabels(items).numbers], [['eq:a', 1], ['eq:b', 2]], 'no settings: as before');
  assert.deepEqual([...numberLabels(items, DEFAULTS).numbers], [['eq:a', 1], ['eq:b', 2]]);
  assert.equal(numberLabels(items).byStart.size, 2, 'the unlabeled one is not numbered');
});

test('layers cascade: built-in, then site, then collection, then the host\'s, then the article\'s front matter', () => {
  const layers = freeze({
    site: { words: { fig: 'Fig.', tab: 'Tab.', eq: 'Equation' }, numbering: { equations: 'all' } },
    collection: { words: { tab: 'Exhibit' } },
    host: { words: { eq: 'Eqn.' } },
    article: { words: { eq: '' } }
  });
  const d = describeDocument(layers);
  assert.equal(d.settings.words.fig, 'Fig.');
  assert.equal(d.settings.words.tab, 'Exhibit');
  assert.equal(d.settings.words.eq, '', 'the article wins, key by key');
  assert.equal(d.settings.numbering.equations, 'all');
  assert.equal(d.settings.numbering.equation_style, 'plain');
  assert.ok(Object.entries(d.from).filter(([k]) => !/^(numbering|words)\./.test(k)).every(([, v]) => v === 'builtIn'));
  const fromWords = Object.fromEntries(Object.entries(d.from).filter(([k]) => /^(numbering|words)\./.test(k)));
  assert.deepEqual(fromWords, { 'numbering.equations': 'site', 'numbering.equation_style': 'builtIn', 'numbering.section_level': 'builtIn',
    'words.fig': 'site', 'words.tab': 'collection', 'words.eq': 'article', 'words.separator': 'builtIn' });
  assert.deepEqual(resolveDocument({ builtIn: { words: { fig: 'Fig' } } }).words.fig, 'Fig', 'a caller\'s own built-in layer');
});

test('keys and values it doesn\'t know are ignored, noted, and never removed from what it was given', () => {
  const article = freeze({ profile: 'manuscript', numbering: { equations: 'sometimes', figures_and_tables: 'together', equation_style: 'by_section' },
    words: { fig: '', tab: 'x'.repeat(31) }, house: { color: 'red' } });
  const d = describeDocument({ site: { numbering: { equations: 'all' } }, article });
  assert.equal(d.settings.numbering.equations, 'all', 'an invalid value falls through to the layer below');
  assert.equal(d.settings.numbering.equation_style, 'by_section');
  assert.equal(d.settings.words.fig, 'Figure', 'a figure must be called something');
  assert.equal(d.settings.words.tab, 'Table', 'too long');
  assert.deepEqual(d.notes.filter(n => n.layer === 'article').map(n => `${n.problem}:${n.path}`).sort(),
    ['invalid:numbering.equations', 'invalid:words.fig', 'invalid:words.tab', 'unknown:house.color', 'unknown:numbering.figures_and_tables', 'unknown:profile']);
  assert.equal(Object.keys(d.settings).sort().join(), 'bundle,citations,layout,numbering,page,placement,print,word_count,words', 'the result holds only settings');
  // Setting one value keeps every other key, known or not; removing the last value of a group removes the group.
  const next = withSetting(article, 'words.eq', 'Equation');
  assert.deepEqual(next, { ...article, words: { ...article.words, eq: 'Equation' } });
  assert.deepEqual(withSetting({ words: { fig: 'Fig.' }, x: 1 }, 'words.fig', undefined), { x: 1 });
  assert.deepEqual(withSetting({ numbering: 'odd' }, 'numbering.equations', undefined), { numbering: 'odd' }, 'a scalar in the way is kept');
  // A second pass changes nothing.
  assert.deepEqual(describeDocument({ site: { numbering: { equations: 'all' } }, article: structuredClone(article) }), d);
});

test('US spelling only (Randal, 26 Dec 2026): equations: labelled is a value the setting doesn\'t take, noted and kept', () => {
  const article = freeze({ numbering: { equations: 'labelled' } });
  const d = describeDocument({ site: { numbering: { equations: 'all' } }, article });
  assert.equal(d.settings.numbering.equations, 'all', 'treated as not set, as any invalid value is; never read as labeled');
  assert.deepEqual(d.notes.map(n => `${n.problem}:${n.path}:${n.value}`), ['invalid:numbering.equations:labelled']);
  assert.equal(resolveDocument({ article: { numbering: { equations: 'labeled' } } }).numbering.equations, 'labeled');
  assert.equal(DEFAULTS.numbering.equations, 'labeled');
});

test('site and collection layers from DRAFT_DOCUMENT and documentDefaults (which wins)', () => {
  const global = freeze({ words: { fig: 'Fig.', tab: 'Tab.' }, profiles: { x: {} }, collections: { essays: { words: { fig: 'Plate' } }, notes: 'odd' } });
  const { site, collection } = siteLayers({ global, defaults: { words: { tab: 'Table' } }, collection: 'essays' });
  assert.deepEqual(site, { words: { fig: 'Fig.', tab: 'Table' } });
  assert.deepEqual(collection, { words: { fig: 'Plate' } });
  assert.equal(siteLayers({ global, collection: 'notes' }).collection, undefined, 'a collection that isn\'t a map is ignored');
  assert.deepEqual(siteLayers({}), { site: undefined, collection: undefined });
  assert.deepEqual(mergeLayers({ a: { b: 1, c: 2 } }, { a: { c: 3 } }), { a: { b: 1, c: 3 } });
  assert.equal(resolveDocument({ site, collection }).words.fig, 'Plate');
});

test('numbering by section: off by default; "2.1" restarting at each ## heading, outside code; figures stay plain', () => {
  const text = [
    '# Title', '', '$$a$$ {#eq:intro}', '', '## One', '', '$$b$$ {#eq:b}', '', '```', '## not a heading', '```', '',
    '$$c$$ {#eq:c}', '', '## Two', '', '$$d$$ {#eq:d}', '', '### Two, part', '', '$$e$$ {#eq:e}', ''].join('\n');
  const code = [...text.matchAll(/```[\s\S]*?```/g)].map(m => [m.index, m.index + m[0].length]);
  const inCode = at => code.some(([x, y]) => at >= x && at < y);
  const math = findMath(text).filter(m => m.kind === 'math' && m.display);
  const fig = { start: text.indexOf('$$d$$') + 1, label: 'fig:x' };
  const settings = resolveDocument({ article: { numbering: { equation_style: 'by_section' } } });
  const sections = sectionStarts(text, settings.numbering.section_level, inCode);
  assert.equal(sections.length, 2, 'the heading in code is not a section');
  const { numbers } = numberLabels([...math, fig], settings, { sections });
  assert.deepEqual(Object.fromEntries(numbers), { 'eq:intro': '0.1', 'eq:b': '1.1', 'eq:c': '1.2', 'eq:d': '2.1', 'fig:x': 1, 'eq:e': '2.2' });
  assert.equal(refText('eq:d', numbers, documentNames(settings)), 'Eq. 2.1');
  // Another level counts as a section when the document says so.
  const level3 = resolveDocument({ article: { numbering: { equation_style: 'by_section', section_level: 3 } } });
  const n3 = numberLabels(math, level3, { sections: sectionStarts(text, 3, inCode) }).numbers;
  assert.deepEqual([n3.get('eq:d'), n3.get('eq:e')], ['0.4', '1.1']);
  // Plain (the default) ignores sections even when given.
  assert.equal(numberLabels(math, DEFAULTS, { sections }).numbers.get('eq:d'), 4);
});

test('labeled only, or every displayed equation (unlabeled ones by position)', () => {
  const text = '$$a$$ {#eq:a}\n\n$$b$$\n\nInline $c$ is never numbered.\n\n$$d$$ {#eq:d}\n\n$$a2$$ {#eq:a}';
  const math = findMath(text).filter(m => m.kind === 'math' && m.display);
  const labeled = numberLabels(math);
  assert.deepEqual(Object.fromEntries(labeled.numbers), { 'eq:a': 1, 'eq:d': 2 });
  const all = numberLabels(math, resolveDocument({ site: { numbering: { equations: 'all' } } }));
  assert.deepEqual(Object.fromEntries(all.numbers), { 'eq:a': 1, 'eq:d': 3 });
  assert.equal(all.byStart.get(text.indexOf('$$b$$')), 2, 'the unlabeled one has a number nothing can refer to');
  assert.equal(all.diagnostics[0].code, 'label-duplicate', 'a label used twice is still reported, and not numbered again');
  assert.equal(all.byStart.size, 3);
  assert.deepEqual(checkCrossrefs('$$x$$ {#eq:x}\n\n{ref eq:x}', { settings: all }), []);
});

test('words: what figures, tables, and equations are called, and the caption separator', () => {
  const s = resolveDocument({ article: { words: { fig: 'Fig.', tab: 'Tab.', eq: 'Equation', separator: ':' } } });
  const names = documentNames(s);
  assert.deepEqual([names.fig(2), names.tab(1), names.eq('2.1')], ['Fig. 2', 'Tab. 1', 'Equation 2.1']);
  assert.equal(documentNames(resolveDocument({ article: { words: { eq: '' } } })).eq(3), '(3)', 'empty: a bare number in brackets');
  assert.equal(captionSeparator(s), ':');
});

test('the preview numbers and words things from the settings (renderArticle), and refNames still wins', async () => {
  globalThis.window = globalThis.window || { DRAFT_WORKS: [] };
  const ctx = vm.createContext({ window: globalThis.window });
  for (const f of ['src/editor/forms.js', 'src/blocks/citation.js', 'src/blocks/figure.js']) vm.runInContext(fs.readFileSync(root + f, 'utf8'), Object.assign(ctx, { CMS: globalThis.window.CMS }));
  const { renderArticle } = await import('../src/editor/editor.js');
  const md = t => t.split(/\n{2,}/).map(p => (/^DRAFTPH\d+X$/.test(p.trim()) ? p : `<p>${p}</p>`)).join('\n');
  const text = '## One\n\n$$a$$ {#eq:a}\n\n## Two\n\n$$b$$ {#eq:b}\n\n$$c$$\n\n{figure /x.png | alt:"x" | caption:"A mask" | label:fig:m}\n\n{table label:tab:t | title:"Counts"}\n| A |\n| - |\n| 1 |\n{/table}\n\nSee {ref eq:b}, {ref fig:m}, and {ref tab:t}.';
  const plain = renderArticle(text, { render: md }).html;
  assert.match(plain, /\(2\)<\/span>/); assert.match(plain, />Eq\. 2</); assert.match(plain, /Figure 1\.<\/span>/); assert.match(plain, /Table 1\.<\/span>/);
  const doc = resolveDocument({ article: { numbering: { equations: 'all', equation_style: 'by_section' }, words: { fig: 'Fig.', separator: ':' } } });
  const html = renderArticle(text, { render: md, document: doc }).html;
  assert.match(html, /\(2\.1\)<\/span>/); assert.match(html, /\(2\.2\)<\/span>/, 'the unlabeled one too');
  assert.match(html, />Eq\. 2\.1</); assert.match(html, />Fig\. 1</); assert.match(html, /Fig\. 1:<\/span>/); assert.match(html, /Table 1:<\/span>/);
  const host = renderArticle(text, { render: md, document: doc, refNames: { fig: n => `Plate ${n}` } }).html;
  assert.match(host, />Plate 1</, 'a host\'s refNames win over the words');
  // Its word count is the word count's (wordcount.js), by the same settings, as the status line's and the dialog's.
  const { wordCount } = await import('../src/editor/wordcount.js');
  const counted = resolveDocument({ article: { word_count: { captions: true, tables: true } } });
  assert.equal(renderArticle(text, { render: md, document: counted }).words, wordCount(text, counted).words);
  assert.equal(renderArticle(text, { render: md }).words, wordCount(text).words);
  assert.notEqual(wordCount(text, counted).words, wordCount(text).words);
});

test('front matter: the document: key, read and written changing only what changed (and a second pass, nothing)', () => {
  const file = '---\n# kept\ntitle: "Masks"\ndocument:   # how it is numbered\n  numbering:\n    equations: all\n    figures_and_tables: together   # a later setting\n  house: {color: red}\nlayout: essay\n---\n# Masks\n\nBody.\n';
  const { frontMatter, body } = splitFrontMatter(file);
  const read = readDocumentSettings(frontMatter);
  assert.deepEqual(read, { value: { numbering: { equations: 'all', figures_and_tables: 'together' } }, readable: true, kept: ['house'] });
  assert.equal(writeDocumentSettings(frontMatter, read.value, structuredClone(read.value)), frontMatter, 'no change, no write');
  const next = withSetting(withSetting(read.value, 'numbering.equation_style', 'by_section'), 'words.fig', 'Fig.');
  const { paths } = documentChanges(read.value, next);
  assert.deepEqual(paths, ['numbering.equation_style', 'words.fig']);
  const fm = writeDocumentSettings(frontMatter, read.value, next);
  assert.equal(fm, '---\n# kept\ntitle: "Masks"\ndocument:   # how it is numbered\n  numbering:\n    equations: all\n    figures_and_tables: together   # a later setting\n    equation_style: by_section\n  house: {color: red}\n  words:\n    fig: Fig.\nlayout: essay\n---\n');
  assert.equal(joinFrontMatter({ frontMatter: fm, body }).endsWith(body), true, 'the body is untouched');
  const again = readDocumentSettings(fm).value;
  assert.equal(writeDocumentSettings(fm, again, structuredClone(again)), fm, 'a second pass changes nothing');
  // Back to inherited: the key goes, and an emptied group with it; the unknown key and the comments stay.
  const back = writeDocumentSettings(fm, again, withSetting(withSetting(again, 'words.fig', undefined), 'numbering.equation_style', undefined));
  assert.equal(back, frontMatter);
  // A page with no front matter, or none of it about the document.
  const fresh = writeDocumentSettings('', undefined, { words: { eq: 'Equation' } });
  assert.equal(fresh, '---\ndocument:\n  words:\n    eq: Equation\n---\n');
  assert.equal(writeDocumentSettings(fresh, readDocumentSettings(fresh).value, {}), '---\n---\n', 'an emptied document: is removed');
});

test('a document: key the editor can\'t read is kept as is, reported, and never written over', () => {
  const flow = '---\ndocument: {words: {fig: Fig.}}\n---\n';
  assert.deepEqual(readDocumentSettings(flow), { value: undefined, readable: false, kept: [] });
  assert.throws(() => writeDocumentSettings(flow, undefined, { words: { fig: 'Plate' } }), /keeps as is/);
  assert.deepEqual(readDocumentSettings('---\ndocument:\ntitle: A\n---\n'), { value: undefined, readable: true, kept: [] }, 'a bare key is no settings');
  assert.deepEqual(readDocumentSettings('---\ntitle: A\n---\n').value, undefined);
});

test('documentChanges names only known settings that changed', () => {
  const before = { numbering: { equations: 'all' }, mine: 1 };
  const after = { numbering: { equations: 'labeled' }, mine: 2, words: { fig: 'Fig.' } };
  const { changes, paths } = documentChanges(before, after);
  assert.deepEqual(paths, ['numbering.equations', 'words.fig']);
  assert.deepEqual(changes, { numbering: { equations: 'labeled' }, words: { fig: 'Fig.' } });
  const removed = documentChanges(before, {});
  assert.ok('equations' in removed.changes.numbering && removed.changes.numbering.equations === undefined, 'undefined: back to inherited');
  assert.equal(SETTINGS.every(s => s.default === undefined || [1, 2, 3].includes(s.path.split('.').length)), true);
  assert.deepEqual(documentChanges({ word_count: { limits: { pages: 2, mine: 1 } } }, { word_count: { limits: { pages: 3, mine: 9 } } }).paths,
    ['word_count.limits.pages'], 'a limit three deep, and nothing unknown beside it');
});

test('hosts can listen for the document event', () => {
  assert.deepEqual([...HOST_EVENTS], ['change', 'provenance', 'version', 'document', 'input', 'selection']);
});

test('the settings and numbering run in plain Node, with no window or document (a server, a Worker, a build)', () => {
  const script = `
    if (typeof window !== 'undefined' || typeof document !== 'undefined') throw new Error('a page is here');
    const d = await import(${JSON.stringify(new URL('../src/editor/document.js', import.meta.url).href)});
    const c = await import(${JSON.stringify(new URL('../src/editor/crossref.js', import.meta.url).href)});
    const text = '## A\\n\\n$$x$$ {#eq:x}\\n\\n## B\\n\\n$$y$$ {#eq:y}\\n\\n{ref eq:y}';
    const settings = d.resolveDocument({ site: { words: { eq: 'Equation' } }, article: { numbering: { equation_style: 'by_section' } } });
    const items = c.findMath(text).filter(m => m.kind === 'math' && m.display);
    const { numbers } = c.numberLabels(items, settings, { sections: d.sectionStarts(text, settings.numbering.section_level) });
    process.stdout.write(c.refText('eq:y', numbers, d.documentNames(settings)));`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', script], { encoding: 'utf8' });
  assert.equal(r.stderr, '');
  assert.equal(r.stdout, 'Equation 2.1');
});
