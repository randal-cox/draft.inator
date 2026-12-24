// numberDocument (src/editor/numbering.js): one text's numbers, found and counted in one place, for the preview and
// for a server or a build. The preview must number exactly as it does.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
import { loadBlock } from './harness.js';

const root = new URL('..', import.meta.url).pathname;
const works = JSON.parse(fs.readFileSync(root + 'test/fixtures/works.json', 'utf8'));
globalThis.window = { DRAFT_WORKS: works };
const ctx = vm.createContext({ window: globalThis.window });
for (const f of ['src/editor/forms.js', 'src/blocks/citation.js', 'src/blocks/figure.js']) {
  vm.runInContext(fs.readFileSync(root + f, 'utf8'), Object.assign(ctx, { CMS: globalThis.window.CMS }));
}
const { renderArticle } = await import('../src/editor/editor.js');
const { numberDocument, figureLabel, FIGURE_PATTERN, citePattern, codeFinder } = await import('../src/editor/numbering.js');
const { resolveDocument, DEFAULTS } = await import('../src/editor/document.js');
const { findMath, numberLabels } = await import('../src/editor/crossref.js');
const { sectionStarts } = await import('../src/editor/document.js');

const BY_SECTION = resolveDocument({ article: { numbering: { equation_style: 'by_section' } } });
// What the preview shows: each equation's number, in order, and each reference's words.
const shown = html => ({ equations: [...html.matchAll(/di-eq-number">\(([^)]*)\)/g)].map(m => m[1]),
  refs: [...html.matchAll(/class="di-ref" href="#[^"]*">([^<]*)</g)].map(m => m[1]) });
const counted = n => ({ equations: n.equations.map(e => String(e.number)), refs: n.refs.filter(r => r.words).map(r => r.words) });
const same = (text, settings) => {
  const preview = shown(renderArticle(text, { document: settings }).html), server = counted(numberDocument(text, settings));
  assert.deepEqual(server, preview);
  return server;
};

test('a heading inside a code block starts no section (cms.inator’s first case)', () => {
  const text = '```\n## not a heading\n```\n\n## One\n\n$$a$$ {#eq:a}\n\n{ref eq:a}';
  assert.deepEqual(same(text, BY_SECTION), { equations: ['1.1'], refs: ['Eq. 1.1'] });
  // The old documented example (finders without inCode) counted the heading in code: Eq. 2.1.
  const { numbers } = numberLabels(findMath(text).filter(m => m.kind === 'math' && m.display), BY_SECTION, { sections: sectionStarts(text, 2) });
  assert.equal(numbers.get('eq:a'), '2.1');
});

test('an equation inside a code block is not numbered (cms.inator’s second case)', () => {
  const text = '```\n$$z$$ {#eq:z}\n```\n\n$$a$$ {#eq:a}\n\n{ref eq:a}';
  assert.deepEqual(same(text, BY_SECTION), { equations: ['0.1'], refs: ['Eq. 0.1'] });
  assert.equal(numberDocument(text, BY_SECTION).labels['eq:z'], undefined);
  assert.equal(same(text, DEFAULTS).equations[0], '1');
});

test('figures, tables, code spans, and maths in tags count as the preview counts them', () => {
  const text = [
    '## A', '',
    '`$$q$$ {#eq:q}` is code.', '',
    '{figure /a.png | alt:"x" | caption:"See $$y$$ here" | label:fig:a}', '',
    '$$x$$ {#eq:x}', '',
    '{table | title:"Themes" | label:tab:t}', '| a | b |', '|---|---|', '| 1 | 2 |', '{/table}', '',
    '## B', '',
    '{figure /b.png | alt:"y" | label:"fig:b"}', '',
    '$$w$$', '',
    '$$v$$ {#eq:v}', '',
    '{ref eq:x} {ref eq:v} {ref fig:b} {ref tab:t} {ref eq:q}'].join('\n');
  for (const settings of [DEFAULTS, BY_SECTION, resolveDocument({ article: { numbering: { equations: 'all', equation_style: 'by_section', section_level: 2 }, words: { fig: 'Fig.', eq: '' } } })]) same(text, settings);
  const n = numberDocument(text, resolveDocument({ article: { numbering: { equations: 'all', equation_style: 'by_section' } } }));
  assert.deepEqual(n.equations.map(e => [e.label, e.number]), [['eq:x', '1.1'], [null, '2.1'], ['eq:v', '2.2']]);
  assert.deepEqual(n.unlabelled.map(e => e.number), ['2.1']);
  assert.deepEqual(n.figures.map(f => [f.label, f.number]), [['fig:a', 1], ['fig:b', 2]]);
  assert.deepEqual(n.tables.map(t => [t.label, t.number]), [['tab:t', 1]]);
  assert.deepEqual(n.labels['tab:t'], { kind: 'tab', number: 1, words: 'Table 1' });
  assert.deepEqual(n.refs.map(r => r.words), ['Eq. 1.1', 'Eq. 2.2', 'Figure 2', 'Table 1', null]);
});

// cms.inator cuts the text for each group of readers first, then numbers what's left.
const forGroup = (text, member) => text.replace(/\{only members\}\n([\s\S]*?)(?:\{otherwise\}\n([\s\S]*?))?\{end only\}\n?/g, (m, yes, no) => (member ? yes : no || ''));

test('numbered per group of readers: members and the public each get their own numbers, references matching', () => {
  const text = [
    '## Background', '', '$$a$$ {#eq:a}', '',
    '{only members}', '## Unpublished', '', '$$b$$ {#eq:b}', '', 'Members see {ref eq:b}.', '',
    '{otherwise}', 'A summary for the public.', '', '{end only}',
    '## Results', '', '$$c$$ {#eq:c}', '', 'See {ref eq:a} and {ref eq:c}.', ''].join('\n');
  const members = forGroup(text, true), everyone = forGroup(text, false);
  assert.ok(members.includes('eq:b') && !everyone.includes('eq:b'));
  assert.deepEqual(same(members, BY_SECTION), { equations: ['1.1', '2.1', '3.1'], refs: ['Eq. 2.1', 'Eq. 1.1', 'Eq. 3.1'] });
  assert.deepEqual(same(everyone, BY_SECTION), { equations: ['1.1', '2.1'], refs: ['Eq. 1.1', 'Eq. 2.1'] });
});

test('the demo samples number the same in the preview and in numberDocument', () => {
  for (const f of ['sample.md', 'sample-article.md', 'sample-equations.md', 'sample-import.md']) {
    const text = fs.readFileSync(root + 'demo/editor/' + f, 'utf8');
    for (const settings of [DEFAULTS, BY_SECTION, resolveDocument({ article: { numbering: { equations: 'all', equation_style: 'by_section', section_level: 3 } } })]) same(text, settings);
  }
});

test('the pure tag patterns are the blocks’ own', () => {
  assert.equal(FIGURE_PATTERN.source, globalThis.window.DraftForms.components.figure.pattern.source);
  assert.equal(citePattern().source, globalThis.window.DraftForms.components.citation.pattern.source);
  const other = { DRAFT_CITATION_KEYWORD: 'ref-cite', DRAFT_WORKS: [] };
  const c = vm.createContext({ window: other });
  for (const f of ['src/editor/forms.js', 'src/blocks/citation.js']) vm.runInContext(fs.readFileSync(root + f, 'utf8'), Object.assign(c, { CMS: other.CMS }));
  assert.equal(citePattern('ref-cite').source, other.DraftForms.components.citation.pattern.source);
});

test('a figure’s label is read as the Figure block reads it', () => {
  const { window: w } = loadBlock(root + 'src/blocks/figure.js');
  const bodies = ['/a.png | label:fig:a', '/a.png | label:"fig:a"', '/a.png | caption:"x | label:fig:no" | label:fig:yes',
    '/a.png | caption:"$a|b$ {cite x | cue:"label:fig:no"}" | label:fig:c', '/a.png | label:Fig:bad', '/a.png | label:fig:a | label:fig:b',
    '/a.png | label:fig:bad x | label:fig:ok', '/a.png', '/a.png | alt:a\\|label:fig:no', '"/a b.png" | label: fig:sp'];
  for (const b of bodies) assert.equal(figureLabel(b), w.DRAFT_FIGURE.parse(b).label || null, b);
});

test('codeFinder is the editor’s test for code', () => {
  const t = 'a `b` c\n```\nd\n```\ne';
  const inCode = codeFinder(t);
  assert.deepEqual([...t].map((_, i) => inCode(i) ? 1 : 0).join(''), '0011100011111111100');
});

test('renderArticle and numberDocument take a partial document object, filled in from the defaults', () => {
  const text = '{figure /a.png | alt:"x" | caption:"Cap" | label:fig:a}\n\n$$x$$ {#eq:x}\n\n{ref fig:a} {ref eq:x}';
  const r = renderArticle(text, { document: { words: { fig: 'Fig.' } } });
  assert.match(r.html, /Fig\. 1/);
  assert.deepEqual(shown(r.html).refs, ['Fig. 1', 'Eq. 1']);
  assert.deepEqual(numberDocument(text, { numbering: { equation_style: 'by_section' } }).refs.map(x => x.words), ['Figure 1', 'Eq. 0.1']);
  assert.deepEqual(numberDocument(text, { numbering: { equations: 'sometimes' } }).refs.map(x => x.words), ['Figure 1', 'Eq. 1']);
});

test('numberDocument runs in plain Node, with no window or document (a server, a Worker, a build)', () => {
  const script = `
    if (typeof window !== 'undefined' || typeof document !== 'undefined') throw new Error('a page is here');
    const { numberDocument } = await import(${JSON.stringify(new URL('../src/editor/numbering.js', import.meta.url).href)});
    const n = numberDocument('\`\`\`\\n## not a heading\\n\`\`\`\\n\\n## One\\n\\n$$a$$ {#eq:a}', { numbering: { equation_style: 'by_section' } });
    process.stdout.write(JSON.stringify(n.labels));`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', script], { encoding: 'utf8' });
  assert.equal(r.stderr, '');
  assert.deepEqual(JSON.parse(r.stdout), { 'eq:a': { kind: 'eq', number: '1.1', words: 'Eq. 1.1' } });
});
