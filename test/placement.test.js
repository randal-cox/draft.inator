// Placement, the citations group, and bundles (docs/document-settings.md): resolveDocument with bundles and overrides,
// the bundle's summary, placement in numberDocument (for servers) and in the preview's HTML, the dialog's pure parts,
// and round trips of the document: key with the new settings, unknown keys kept.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { Marked } from '../demo/vendor/marked/marked.esm.js';
import { markdownExtras } from '../src/editor/markdown-extras.js';
import { SETTINGS, DEFAULTS, BUNDLES, resolveDocument, describeDocument, bundleSummary, validValue, endOrder, appendicesMove,
  citationOptions, inTextKind, documentChanges, withSetting, readDocumentSettings, writeDocumentSettings, sameValue } from '../src/editor/document.js';
import { numberDocument, findFootnotes, appendixStart } from '../src/editor/numbering.js';
import { placeFootnotesHTML, footnoteList, newPageHTML, PAGE_FOOT_WORDS } from '../src/editor/placement.js';
import { printHTML } from '../src/editor/print.js';
import { splitFrontMatter } from '../src/editor/frontmatter.js';

const root = new URL('..', import.meta.url).pathname;
const freeze = o => { if (o && typeof o === 'object') { Object.values(o).forEach(freeze); Object.freeze(o); } return o; };

let renderArticle;
async function renderer() {
  if (renderArticle) return renderArticle;
  globalThis.window = globalThis.window || { DRAFT_WORKS: [] };
  const ctx = vm.createContext({ window: globalThis.window });
  for (const f of ['src/editor/forms.js', 'src/blocks/citation.js', 'src/blocks/figure.js']) vm.runInContext(fs.readFileSync(root + f, 'utf8'), Object.assign(ctx, { CMS: globalThis.window.CMS }));
  ({ renderArticle } = await import('../src/editor/editor.js'));
  return renderArticle;
}
const marked = () => { const m = new Marked({ gfm: true }); m.use(markdownExtras(m)); return s => m.parse(s); };

const PAPER = [
  'Intro, citing a note.[^a]', '',
  '## Methods', '',
  '{figure /mask.png | alt:"A mask" | caption:"A red mask" | label:fig:mask}', '',
  '{table label:tab:counts | title:"Counts"}', '| A |', '| - |', '| 1 |', '{/table}', '',
  'See {ref fig:mask} and {ref tab:counts}.[^b]', '',
  '## Results', '',
  '{figure /chart.png | alt:"A chart" | caption:"Results" | label:fig:chart}', '',
  'More.', '',
  '## Appendix A', '',
  'Extra material.', '',
  '[^a]: Note a.', '[^b]: Note b.', ''].join('\n');

test('every setting\'s default is valid, and every bundle\'s values are ones its settings take', () => {
  for (const s of SETTINGS) assert.ok(validValue(s, s.default), s.path);
  for (const [id, b] of Object.entries(BUNDLES)) {
    for (const s of SETTINGS) {
      const v = s.path.split('.').reduce((o, k) => o?.[k], b.settings);
      if (v !== undefined) assert.ok(validValue(s, v), `${id}: ${s.path}`);
    }
    assert.match(b.about, /starting point/i, `${id} says it's a starting point`);
    assert.doesNotMatch(b.about, /complian|conform(?!s? )/i);
  }
  assert.equal(validValue('placement.end_order', ['references', 'references']), false, 'no repeats');
  assert.equal(validValue('placement.end_order', []), false, 'an order needs something');
  assert.equal(validValue('print.new_page_before', []), true, 'no new pages is fine');
  assert.equal(validValue('print.new_page_before', ['colophon']), false);
});

test('a bundle sets a group at once; anything written beside it wins, and is listed as changed', () => {
  const d = describeDocument(freeze({ article: { bundle: 'apa-7', placement: { figures: 'inline' } } }));
  assert.equal(d.settings.citations.style, 'apa');
  assert.equal(d.settings.citations.heading, 'References');
  assert.equal(d.settings.placement.tables, 'end');
  assert.equal(d.settings.placement.figures, 'inline', 'the article\'s own key wins over its bundle');
  assert.equal(d.from['placement.tables'], 'article');
  assert.equal(d.bundled['placement.tables'], 'apa-7');
  assert.equal(d.bundled['placement.figures'], undefined);
  assert.deepEqual(d.bundle.changed, ['placement.figures']);
  assert.equal(d.bundle.summary, 'APA 7, changed: figures inline');
  assert.equal(bundleSummary(d.bundle, d.settings), d.bundle.summary);
  // The same value written beside it is not a change.
  assert.equal(describeDocument({ article: { bundle: 'apa-7', placement: { figures: 'end' } } }).bundle.summary, 'APA 7');
  // Lists compare by their items; a set in any order.
  assert.equal(describeDocument({ article: { bundle: 'apa-7', print: { new_page_before: ['appendices', 'figures', 'tables', 'footnotes', 'references'] } } }).bundle.changed.length, 0);
  assert.equal(describeDocument({ article: { bundle: 'apa-7', placement: { end_order: ['references', 'tables', 'footnotes', 'figures', 'appendices'] } } }).bundle.summary,
    'APA 7, changed: end order References, Tables, Notes, Figures, Appendices');
});

test('a bundle at the site, overridden by the collection and the article; a stronger bundle (or none) replaces a weaker one', () => {
  const site = { bundle: 'apa-7', words: { fig: 'Fig.' } };
  const a = describeDocument({ site, collection: { placement: { tables: 'inline' } }, article: { words: { eq: 'Eq.' } } });
  assert.equal(a.bundle.layer, 'site');
  assert.deepEqual(a.bundle.changed, ['words.eq', 'placement.tables']);
  assert.equal(a.settings.words.fig, 'Fig.', 'the site\'s own key stands');
  // The article picks Chicago: what APA set and Chicago doesn't goes back to what it was before APA.
  const c = describeDocument({ site, article: { bundle: 'chicago-author-date' } });
  assert.equal(c.bundle.id, 'chicago-author-date');
  assert.equal(c.settings.words.eq, 'Eq.', 'APA\'s Equation is gone');
  assert.equal(c.from['words.eq'], 'builtIn');
  assert.equal(c.settings.words.fig, 'Fig.', 'the site\'s own key is not the bundle\'s, so it stays');
  assert.equal(c.settings.citations.style, 'chicago-author-date');
  assert.deepEqual(c.settings.placement.end_order, ['appendices', 'footnotes', 'references', 'tables', 'figures']);
  const none = describeDocument({ site, article: { bundle: 'none' } });
  assert.equal(none.bundle, null);
  assert.equal(none.settings.placement.tables, 'inline');
  assert.equal(none.settings.citations.style, 'site');
  assert.equal(none.settings.words.fig, 'Fig.');
  // An unknown bundle is noted, kept, and changes nothing.
  const odd = describeDocument({ article: { bundle: 'mla-9' } });
  assert.deepEqual(odd.notes, [{ layer: 'article', path: 'bundle', problem: 'invalid', value: 'mla-9' }]);
  assert.deepEqual(odd.settings, DEFAULTS);
  // resolveDocument of a resolved object is the same object (a server may resolve twice).
  assert.deepEqual(resolveDocument({ article: c.settings }), c.settings);
});

test('the end order: as written, then what it leaves out (appendices first, where written)', () => {
  assert.deepEqual(endOrder(DEFAULTS), ['appendices', 'references', 'footnotes', 'tables', 'figures']);
  assert.deepEqual(endOrder({ placement: { end_order: ['references', 'tables', 'figures'] } }), ['appendices', 'references', 'tables', 'figures', 'footnotes']);
  assert.deepEqual(endOrder({ placement: { end_order: ['nonsense'] } }), endOrder(DEFAULTS), 'an order it can\'t read is the default');
  assert.equal(appendicesMove(DEFAULTS), false);
  assert.equal(appendicesMove(resolveDocument({ article: { bundle: 'apa-7' } })), true);
});

test('the citations group: options for citation.inator\'s compiler, never formatting of its own', () => {
  assert.deepEqual(citationOptions(DEFAULTS), { citationStyle: 'chicago-author-date' });
  assert.deepEqual(citationOptions(DEFAULTS, { citationStyle: 'harvard' }), { citationStyle: 'harvard' }, 'site: the host\'s style');
  assert.deepEqual(citationOptions(resolveDocument({ article: { bundle: 'apa-7' } }), { citationStyle: 'harvard' }), { citationStyle: 'apa', endnotesHeading: 'References' });
  assert.deepEqual(citationOptions(resolveDocument({ article: { citations: { style: 'vancouver', heading: '  Sources ' } } })), { citationStyle: 'vancouver', endnotesHeading: 'Sources' });
  assert.equal(inTextKind('vancouver'), 'numeric');
  assert.equal(inTextKind('apa'), 'author–date');
  assert.equal(inTextKind('site'), null);
  // Every style offered is one the vendored compiler takes.
  const src = fs.readFileSync(root + 'vendor/citation-inator/citation-compiler.mjs', 'utf8');
  const styles = JSON.parse(/citationStyles = \/\* @__PURE__ \*\/ new Set\((\[[^\]]*\])\)/.exec(src)[1]);
  for (const c of SETTINGS.find(s => s.path === 'citations.style').choices) if (c.value !== 'site') assert.ok(styles.includes(c.value), c.value);
});

test('numberDocument gives servers the plan: sections, appendices, where each thing goes, and the end in order', () => {
  const plain = numberDocument(PAPER);
  assert.ok(plain.placement.figures.every(f => f.place === 'inline' && f.marker === 'none'));
  assert.deepEqual(plain.footnotes.map(f => [f.label, f.number]), [['a', 1], ['b', 2]]);
  assert.equal(plain.placement.appendices, PAPER.indexOf('## Appendix A'));
  assert.deepEqual(plain.placement.end.map(e => e.part), ['appendices', 'references', 'footnotes', 'tables', 'figures']);
  assert.equal(plain.placement.end[0].moves, false, 'appendices left first stay where they are');
  const apa = numberDocument(PAPER, resolveDocument({ article: { bundle: 'apa-7', placement: { figures: 'section', footnotes: 'section' } } }));
  assert.deepEqual(apa.placement.figures.map(f => [f.label, f.number, f.place, f.section]), [['fig:mask', 1, 'section', 1], ['fig:chart', 2, 'section', 2]]);
  assert.deepEqual(apa.placement.tables.map(t => [t.label, t.number, t.place]), [['tab:counts', 1, 'end']]);
  assert.deepEqual(apa.placement.footnotes.map(f => [f.label, f.section]), [['a', 0], ['b', 1]]);
  assert.deepEqual(apa.placement.end.map(e => [e.part, e.newPage]), [['references', true], ['footnotes', true], ['tables', true], ['figures', true], ['appendices', true]]);
  assert.deepEqual([...apa.numbers], [...plain.numbers], 'placement never changes a number');
  const ph = numberDocument(PAPER, { placement: { figures: 'end_placeholder', tables: 'end_placeholder' } });
  assert.deepEqual(ph.placement.figures.map(f => [f.place, f.marker]), [['end', 'placeholder'], ['end', 'placeholder']]);
});

test('footnotes and appendices are found as the Markdown finds them, outside code', () => {
  const t = 'A[^x] b[^y] c[^none] `[^x]`\n\n```\n## Appendix Z\n[^y]: not here\n```\n\n### Appendix too deep\n\n# Appendices\n\n[^y]: Why.\n    More of why[^x].\n[^x]: Ex.\n';
  const inCode = at => t.slice(0, at).split('```').length % 2 === 0;
  assert.deepEqual(findFootnotes(t, inCode).map(f => [f.label, f.number]), [['x', 1], ['y', 2]]);
  assert.equal(appendixStart(t, 2, inCode), t.indexOf('# Appendices'));
  assert.equal(appendixStart('## Appendixes are not this', 2), null);
});

test('the preview: figures and tables at the end in the settings\' order, placeholders where they were, new pages marked', async () => {
  const render = await renderer();
  const md = marked();
  const settings = resolveDocument({ article: { bundle: 'apa-7', placement: { figures: 'end_placeholder' } } });
  const html = render(PAPER, { render: md, document: settings }).html;
  const at = s => { const i = html.indexOf(s); assert.ok(i >= 0, `has ${s}`); return i; };
  assert.match(html, /<p class="di-placeholder"><a href="#fig:mask">\[Figure 1 about here\]<\/a><\/p>/);
  assert.doesNotMatch(html, /Table 1 about here/, 'tables at the end with no placeholder (APA 7\'s "end")');
  // The order: the text, notes, tables, figures, then appendices; a new page before each.
  const notes = at('<div class="footnote">'), tables = at('<section class="di-end-tables"'), figures = at('<section class="di-end-figures"'), app = at('Appendix A</h2>');
  assert.ok(at('More.') < notes && notes < tables && tables < figures && figures < app, 'in the settings\' order');
  assert.equal(html.split(newPageHTML()).length - 1, 4, 'notes, tables, figures, appendices (no references: nothing cited)');
  assert.match(html, /<figure class="fig" id="fig:mask">/, 'no align or width at the end');
  assert.match(html, /<figure class="di-table" id="tab:counts"><figcaption class="di-table-title"><span class="di-fig-number">Table 1\.<\/span> Counts/);
  assert.match(html, /<td>1<\/td>/, 'the table\'s Markdown is still drawn');
  assert.match(html, /<a class="di-ref" href="#fig:mask">Figure 1<\/a>/, 'references still read and link');
});

test('the preview: things at the end of their section, and footnotes inline or by section, keeping their numbers', async () => {
  const render = await renderer();
  const md = marked();
  const bySection = render(PAPER, { render: md, document: { placement: { figures: 'section', tables: 'section', footnotes: 'section' } } }).html;
  const results = bySection.indexOf('<h2 id="results">') >= 0 ? bySection.indexOf('<h2 id="results">') : bySection.indexOf('Results</h2>');
  const mask = bySection.indexOf('id="fig:mask"'), see = bySection.indexOf('See <a');
  assert.ok(see < mask && mask < results, 'the figure follows the section\'s text, before the next heading');
  assert.match(bySection, /<div class="di-section-end">/);
  assert.match(bySection, /<div class="footnote di-notes-section"><ol><li value="1" id="fn:a">/);
  assert.match(bySection, /<div class="footnote di-notes-section"><ol><li value="2" id="fn:b">/);
  assert.doesNotMatch(bySection, /DRAFTFN/);
  assert.equal((bySection.match(/<div class="footnote">/g) || []).length, 0, 'no list left at the end');
  const inline = render(PAPER, { render: md, document: { placement: { footnotes: 'inline' } } }).html;
  assert.match(inline, /Intro, citing a note\.<sup id="fnref:a">.*?<\/p><aside class="footnote di-notes-inline" aria-label="Notes"><ol><li value="1" id="fn:a">/s);
  assert.doesNotMatch(inline, /<div class="footnote">/);
  // Thumbnails link to the figure at the end.
  const thumb = render(PAPER, { render: md, document: { placement: { figures: 'end_thumbnail' } } }).html;
  assert.match(thumb, /<a class="di-thumb" href="#fig:mask" aria-label="Figure 1, at the end"><img src="\/mask.png" alt=""><\/a>/);
});

test('footnotes at the foot of each page (page_foot): one setting; on screen and in a browser\'s print, at the end of their section, said so on screen only', async () => {
  assert.ok(validValue('placement.footnotes', 'page_foot'));
  const plan = numberDocument(PAPER, resolveDocument({ article: { placement: { footnotes: 'page_foot' } } })).placement;
  assert.deepEqual(plan.footnotes.map(f => [f.label, f.number, f.place, f.section]), [['a', 1, 'page_foot', 0], ['b', 2, 'page_foot', 1]]);
  const render = await renderer();
  const html = render(PAPER, { render: marked(), document: { placement: { footnotes: 'page_foot' } } }).html;
  assert.match(html, new RegExp(`<div class="footnote di-notes-section di-notes-page-foot"><p class="di-notes-said">${PAGE_FOOT_WORDS.replace(/[.;]/g, '\\$&')}</p><ol><li value="1" id="fn:a">`));
  assert.match(html, /di-notes-page-foot"><p class="di-notes-said">[^<]*<\/p><ol><li value="2" id="fn:b">/);
  assert.equal((html.match(/<div class="footnote">/g) || []).length, 0, 'no list left at the end');
  const paper = printHTML({ article: html, title: 'T' });
  assert.match(paper, /\.di-notes-said/, 'print hides the on-screen line');
  // A round trip: the value is written and read back unchanged.
  const fm = '---\ntitle: T\ndocument:\n  placement:\n    footnotes: page_foot\n---\n';
  const { readDocumentSettings, writeDocumentSettings } = await import('../src/editor/document.js');
  const read = readDocumentSettings(splitFrontMatter(fm).frontMatter);
  assert.equal(read.value.placement.footnotes, 'page_foot');
  const front = splitFrontMatter(fm).frontMatter;
  assert.equal(writeDocumentSettings(front, read.value, read.value), front, 'no change, byte for byte');
  const once = writeDocumentSettings(front.replace('page_foot', 'end'), { placement: { footnotes: 'end' } }, { placement: { footnotes: 'page_foot' } });
  assert.equal(once, front);
  assert.equal(writeDocumentSettings(once, read.value, read.value), once, 'a second pass changes nothing');
});

test('notes whose labels share an id ([^a.b] and [^a-b]) are each placed, by section and inline', async () => {
  const render = await renderer();
  const text = ['One.[^a.b]', '', '## Two', '', 'Two.[^a-b]', '', '[^a.b]: First.', '[^a-b]: Second.', ''].join('\n');
  for (const mode of ['section', 'inline', 'page_foot']) {
    const html = render(text, { render: marked(), document: { placement: { footnotes: mode } } }).html;
    assert.match(html, /<li value="1" id="fn:a-b">/, mode);
    assert.match(html, /<li value="2" id="fn:a-b-2">/, mode);
    assert.doesNotMatch(html, /di-notes-rest/, `${mode}: none left over`);
  }
});

test('with the built-in settings (or a bundle-free page) the preview is exactly as before', async () => {
  const render = await renderer();
  const md = marked();
  const a = render(PAPER, { render: md }).html;
  assert.equal(render(PAPER, { render: md, document: DEFAULTS }).html, a);
  assert.equal(render(PAPER, { render: md, document: { placement: { end_order: ['appendices', 'references', 'footnotes', 'tables', 'figures'] } } }).html, a);
  assert.ok(a.indexOf('Appendix A') < a.indexOf('<div class="footnote">'), 'appendices where written, notes at the very end');
  assert.doesNotMatch(a, /di-break-settings|di-placeholder|di-end-/);
});

test('the works-cited heading follows the settings in the notes-only preview', async () => {
  const render = await renderer();
  const prev = globalThis.window.DRAFT_WORKS;
  globalThis.window.DRAFT_WORKS = [{ id: 'bell1992', note: 'Bell 1992', title: 'Faces' }];
  try {
    const text = 'Text {cite bell1992 | cue:"Bell 1992"}.\n\n## Appendix A\n\nMore.';
    const base = render(text, {}).html;
    assert.match(base, /<h2>Works cited<\/h2>/);
    const apa = render(text, { document: resolveDocument({ article: { bundle: 'apa-7' } }) }).html;
    assert.match(apa, /<h2>References<\/h2>/);
    assert.ok(apa.indexOf('References') < apa.indexOf('Appendix A'), 'APA 7: references, then appendices');
    assert.ok(apa.indexOf(newPageHTML()) < apa.indexOf('References'), 'a new page before References');
  } finally { globalThis.window.DRAFT_WORKS = prev; }
});

test('placeFootnotesHTML works on any renderer\'s list (a server\'s too), and leaves notes it can\'t place at the end', () => {
  const html = '<p>A<sup id="fnref:1"><a href="#fn:1">1</a></sup></p>\n<p>DRAFTFNSLOTX</p>\n<p>B</p>\n<section class="footnotes"><ol><li id="fn:1"><p>One</p></li></ol></section>\n';
  assert.equal(footnoteList(html).items.size, 1);
  const end = placeFootnotesHTML(html, [{ label: '1', section: 0 }], { mode: 'end', newPage: '<hr class="np">' });
  assert.ok(end.indexOf('<hr class="np"><section class="footnotes">') < end.indexOf('<p>B</p>'));
  assert.doesNotMatch(end, /DRAFTFN/);
  const rest = placeFootnotesHTML(html, [], { mode: 'inline' });
  assert.match(rest, /<div class="footnote di-notes-rest"><ol><li value="1" id="fn:1">/);
  assert.equal(placeFootnotesHTML('<p>DRAFTFNSEC0X</p>\n<p>x</p>', [], { mode: 'section' }), '<p>x</p>', 'no notes: markers go');
});

test('front matter: bundles, lists, and the new groups written changing only what changed; unknown keys kept; a second pass changes nothing', () => {
  const file = '---\ntitle: Paper   # kept\ndocument:\n  bundle: apa-7\n  placement:\n    figures: inline\n    callouts: margin   # a later setting\n  print:\n    new_page_before: [references, tables]\n---\nBody.\n';
  const { frontMatter } = splitFrontMatter(file);
  const read = readDocumentSettings(frontMatter);
  assert.deepEqual(read.value, { bundle: 'apa-7', placement: { figures: 'inline', callouts: 'margin' }, print: { new_page_before: ['references', 'tables'] } });
  assert.equal(writeDocumentSettings(frontMatter, read.value, structuredClone(read.value)), frontMatter, 'nothing changed: byte for byte');
  const d = describeDocument({ article: read.value });
  assert.equal(d.bundle.summary, 'APA 7, changed: figures inline; new pages before References, Tables');
  assert.deepEqual(d.notes, [{ layer: 'article', path: 'placement.callouts', problem: 'unknown' }]);
  // The same set in another order is no change.
  assert.deepEqual(documentChanges(read.value, withSetting(read.value, 'print.new_page_before', ['tables', 'references'])).paths, []);
  assert.ok(sameValue(['a', 'b'], ['b', 'a'], 'print.new_page_before'));
  assert.ok(!sameValue(['a', 'b'], ['b', 'a'], 'placement.end_order'));
  let next = withSetting(read.value, 'placement.figures', undefined);
  next = withSetting(next, 'citations.style', 'vancouver');
  next = withSetting(next, 'placement.end_order', ['references', 'figures', 'tables', 'footnotes', 'appendices']);
  next = withSetting(next, 'print.new_page_before', ['references']);
  const fm = writeDocumentSettings(frontMatter, read.value, next);
  assert.equal(fm, '---\ntitle: Paper   # kept\ndocument:\n  bundle: apa-7\n  placement:\n    callouts: margin   # a later setting\n    end_order: [references, figures, tables, footnotes, appendices]\n  print:\n    new_page_before: [references]\n  citations:\n    style: vancouver\n---\n');
  const again = readDocumentSettings(fm).value;
  assert.deepEqual(again, next);
  assert.equal(writeDocumentSettings(fm, again, structuredClone(again)), fm, 'a second pass changes nothing');
  // Back to the bundle: the article's keys go, the unknown one stays.
  let back = withSetting(again, 'placement.end_order', undefined);
  back = withSetting(withSetting(back, 'print.new_page_before', undefined), 'citations.style', undefined);
  assert.equal(writeDocumentSettings(fm, again, back), '---\ntitle: Paper   # kept\ndocument:\n  bundle: apa-7\n  placement:\n    callouts: margin   # a later setting\n---\n');
});

test('the dialog\'s tabs: seven, in order, every setting on one, with arrow keys that wrap, Home, and End', async () => {
  const { DOCUMENT_TABS, tabKey } = await import('../src/editor/document-dialog.js');
  assert.deepEqual(DOCUMENT_TABS.map(t => t.label), ['General', 'Numbering', 'Placement', 'Citations', 'What counts', 'Layout', 'Page']);
  const groups = DOCUMENT_TABS.flatMap(t => t.groups);
  for (const s of SETTINGS) assert.ok(groups.includes(s.group), `${s.path} is on a tab`);
  // Hooks: #146's layout group and the paged preview's page group drop into their tabs.
  assert.deepEqual(DOCUMENT_TABS.find(t => t.id === 'layout').groups, ['layout']);
  assert.deepEqual(DOCUMENT_TABS.find(t => t.id === 'page').groups, ['page']);
  // What goes in a disclosure is a real setting on that tab, and something common stays above it.
  for (const t of DOCUMENT_TABS) for (const m of t.more || []) {
    for (const p of m.paths) assert.ok(SETTINGS.some(s => s.path === p && t.groups.includes(s.group)), `${p} is on ${t.id}`);
    assert.ok(SETTINGS.some(s => t.groups.includes(s.group) && !m.paths.includes(s.path)), `${t.id} keeps something in view`);
  }
  assert.equal(tabKey('ArrowDown', 6, 7), 0);
  assert.equal(tabKey('ArrowUp', 0, 7), 6);
  assert.equal(tabKey('ArrowRight', 1, 7), 2);
  assert.equal(tabKey('Home', 2, 7), 0);
  assert.equal(tabKey('End', 0, 7), 6);
  assert.equal(tabKey('a', 0, 7), null);
  for (const file of ['document-dialog.js', 'disclosure.js']) {
    const src = fs.readFileSync(root + 'src/editor/' + file, 'utf8');
    assert.doesNotMatch(src, /\son[a-z]+\s*=|setAttribute\(['"]on|style=/, `no inline handlers or styles in ${file}`);
  }
});

test('a changed bundle reads "APA 7 (customized)", never None, and its base stays in the front matter', async () => {
  const { bundleChoiceLabel, bundleLineText } = await import('../src/editor/document-dialog.js');
  assert.equal(bundleChoiceLabel(describeDocument({})), '');
  assert.equal(bundleLineText(describeDocument({})), '', 'no line without a bundle');
  const plain = describeDocument({ article: { bundle: 'apa-7' } });
  assert.equal(bundleChoiceLabel(plain), 'APA 7');
  assert.equal(bundleLineText(plain), 'APA 7');
  const changed = describeDocument({ article: { bundle: 'apa-7', placement: { figures: 'inline' } } });
  assert.equal(changed.settings.bundle, 'apa-7', 'still APA 7 underneath');
  assert.equal(bundleChoiceLabel(changed), 'APA 7 (customized)');
  assert.equal(bundleLineText(changed), 'APA 7 (customized) · figures inline');
  // The same value as the bundle's isn't a change.
  assert.equal(bundleChoiceLabel(describeDocument({ article: { bundle: 'apa-7', placement: { figures: 'end' } } })), 'APA 7');
  // Saved: bundle: apa-7 with the change beside it; putting the bundle back removes only the change.
  const front = '---\ntitle: T\n---\n';
  const saved = writeDocumentSettings(front, undefined, { bundle: 'apa-7', placement: { figures: 'inline' } });
  assert.equal(saved, '---\ntitle: T\ndocument:\n  bundle: apa-7\n  placement:\n    figures: inline\n---\n');
  assert.equal(writeDocumentSettings(saved, { bundle: 'apa-7', placement: { figures: 'inline' } }, { bundle: 'apa-7' }), '---\ntitle: T\ndocument:\n  bundle: apa-7\n---\n');
});

test('the tabs\' live examples follow the settings: Numbering\'s words and numbers, Placement\'s order', async () => {
  const { tabExample } = await import('../src/editor/document-dialog.js');
  assert.deepEqual(tabExample('numbering', DEFAULTS), [['In the text', 'see Eq. 1'], ['Equation', '(1)'], ['Figure', 'Figure 1.'], ['Table', 'Table 1.']]);
  const s = resolveDocument({ article: { numbering: { equation_style: 'by_section' }, words: { eq: '', fig: 'Fig.', separator: ':' } } });
  assert.deepEqual(tabExample('numbering', s), [['In the text', 'see (2.1)'], ['Equation', '(2.1)'], ['Figure', 'Fig. 1:'], ['Table', 'Table 1:']]);
  assert.deepEqual(tabExample('numbering', DEFAULTS, { fig: n => `Plate ${n}` })[2], ['Figure', 'Plate 1.'], 'the host\'s refNames win');
  assert.deepEqual(tabExample('placement', DEFAULTS), [['Each section', 'Text with figures and tables'], ['At the end', 'References → Notes']]);
  assert.deepEqual(tabExample('placement', resolveDocument({ article: { bundle: 'apa-7' } })),
    [['Each section', 'Text'], ['At the end', 'References → Notes → Tables → Figures → Appendices, each on a new page']]);
  assert.deepEqual(tabExample('placement', resolveDocument({ article: { placement: { figures: 'end_placeholder', tables: 'section', footnotes: 'page_foot' }, print: { new_page_before: ['figures'] } } })),
    [['Each section', 'Text with “[Figure 1 about here]”, then tables and notes (in a typeset PDF, at each page’s foot)'], ['At the end', 'References → Figures (new page)']]);
  assert.deepEqual(tabExample('general', DEFAULTS), []);
});

test('a setting says where it comes from only when that isn\'t the built-in default', async () => {
  const { sourceBadge } = await import('../src/editor/document-dialog.js');
  const r = describeDocument({ site: { words: { fig: 'Fig.' } }, collection: { words: { tab: 'Tab.' } }, article: { bundle: 'apa-7', placement: { figures: 'inline' } } });
  assert.equal(sourceBadge(r, 'numbering.equations', 'article'), '', 'built-in: nothing');
  assert.equal(sourceBadge(r, 'words.fig', 'article'), 'Set by the site');
  assert.equal(sourceBadge(r, 'words.tab', 'article'), 'Set by the collection');
  assert.equal(sourceBadge(r, 'placement.tables', 'article'), 'From APA 7');
  assert.equal(sourceBadge(r, 'placement.figures', 'article', true), 'Set in this document');
  const s = describeDocument({ site: { bundle: 'apa-7' } });
  assert.equal(sourceBadge(s, 'citations.style', 'article'), 'From the site’s APA 7');
});

test('the shared disclosure remembers its state for the session, and never throws', async () => {
  const { readDisclosures, rememberDisclosure, DISCLOSURE_KEY } = await import('../src/editor/disclosure.js');
  const map = new Map(), store = { getItem: k => map.get(k) ?? null, setItem: (k, v) => map.set(k, v) };
  assert.deepEqual(readDisclosures(store), {});
  rememberDisclosure('document-settings:numbering', true, store);
  rememberDisclosure('figure:layout', false, store);
  assert.deepEqual(readDisclosures(store), { 'document-settings:numbering': true, 'figure:layout': false });
  map.set(DISCLOSURE_KEY, 'not json');
  assert.deepEqual(readDisclosures(store), {});
  const broken = { getItem() { throw new Error('private'); }, setItem() { throw new Error('private'); } };
  assert.deepEqual(readDisclosures(broken), {});
  rememberDisclosure('x', true, broken);
  assert.deepEqual(readDisclosures(null), {});
});

test('placement runs in plain Node, with no window or document', async () => {
  const { spawnSync } = await import('node:child_process');
  const script = `
    if (typeof window !== 'undefined' || typeof document !== 'undefined') throw new Error('a page is here');
    const d = await import(${JSON.stringify(new URL('../src/editor/document.js', import.meta.url).href)});
    const n = await import(${JSON.stringify(new URL('../src/editor/numbering.js', import.meta.url).href)});
    await import(${JSON.stringify(new URL('../src/editor/placement.js', import.meta.url).href)});
    const r = n.numberDocument(${JSON.stringify(PAPER)}, d.resolveDocument({ site: { bundle: 'apa-7' } }));
    process.stdout.write(r.placement.end.map(e => e.part).join(','));`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', script], { encoding: 'utf8' });
  assert.equal(r.stderr, '');
  assert.equal(r.stdout, 'references,footnotes,tables,figures,appendices');
});
