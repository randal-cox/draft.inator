// Headers, footers, and page numbers (src/editor/pages.js): the templates, the counters with restarts and continuous
// sections, the section blocks ({header right} … {header end}) and how slots are inherited, the page settings, and
// the CSS @page rules print.js writes from them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SLOTS, TOKENS, templateParts, tokensIn, fillTemplate, pageNumbers, pageValues, slotTexts, customPages, formatDate, joinNames,
  frontMatterValues, findSlotBlocks, slotHTML, htmlSections, inheritSlots, pageBoxCSS, usesSection, SLOT_OPEN, SLOT_CLOSE, slotsOff, slotMarkup } from '../src/editor/pages.js';
import { resolveDocument, describeDocument, validValue, readDocumentSettings, writeDocumentSettings, withSetting, DEFAULTS, LENGTH, SETTINGS } from '../src/editor/document.js';
const SETTINGS_BY = new Map(SETTINGS.map(s => [s.path, s]));
import { printCSS, printHTML, pageSetup, shortPageCSS, textRoom } from '../src/editor/print.js';
import { renderArticle } from '../src/editor/editor.js';
import { wordCount } from '../src/editor/wordcount.js';

const nums = list => list.map(n => n.page);
// A small Markdown renderer for the tests: headings and paragraphs (the editor's placeholders pass through).
const render = md => md.split(/\n{2,}/).map(p => p.trim()).filter(Boolean).map(p => { const h = /^(#{1,6}) (.*)$/.exec(p); return h ? `<h${h[1].length}>${h[2]}</h${h[1].length}>` : `<p>${p}</p>`; }).join('\n');
const draw = text => renderArticle(text, { render });

test('six slots and eight tokens', () => {
  assert.deepEqual(SLOTS.map(s => s.path), ['header.left', 'header.center', 'header.right', 'footer.left', 'footer.center', 'footer.right']);
  assert.deepEqual(SLOTS.map(s => s.box), ['top-left', 'top-center', 'top-right', 'bottom-left', 'bottom-center', 'bottom-right']);
  assert.deepEqual(TOKENS.map(t => t.id), ['page', 'pages', 'section', 'heading', 'section-page', 'section-pages', 'title', 'date', 'author']);
});

test('templates: tokens filled in, unknown tokens and other braces kept as written', () => {
  assert.deepEqual(templateParts('Page {page} of {pages}'), [{ text: 'Page ' }, { token: 'page' }, { text: ' of ' }, { token: 'pages' }]);
  assert.deepEqual(templateParts('{chapter} {page}'), [{ text: '{chapter} ' }, { token: 'page' }]);
  assert.deepEqual([...tokensIn('{section} · {section-page}/{section-pages}')], ['section', 'section-page', 'section-pages']);
  assert.equal(fillTemplate('Page {page} of {pages}', { page: 3, pages: 12 }), 'Page 3 of 12');
  assert.equal(fillTemplate('{title} — {Page} {nope} {page}', { title: 'T' }), 'T — {Page} {nope} ', 'a missing value is empty');
  assert.equal(fillTemplate(''), '');
});

test('page numbers: from 1, from another start, from a later section, restarting at each section', () => {
  const sections = [0, 0, 1, 1, 1, 2];
  assert.deepEqual(nums(pageNumbers(sections)), [1, 2, 3, 4, 5, 6]);
  assert.equal(pageNumbers(sections)[0].pages, 6);
  const start = pageNumbers(sections, { page: { numbering: { start: 5 } } });
  assert.deepEqual(nums(start), [5, 6, 7, 8, 9, 10]);
  assert.equal(start[0].pages, 10, '{pages} is the last page\'s number');
  const front = pageNumbers(sections, { page: { numbering: { from_section: 2 } } });
  assert.deepEqual(nums(front), [null, null, 1, 2, 3, 4], 'front matter unnumbered');
  assert.equal(front[2].pages, 4);
  const restart = pageNumbers(sections, { page: { numbering: { restart_at_sections: true } } });
  assert.deepEqual(nums(restart), [1, 2, 1, 2, 3, 1]);
  assert.equal(restart[0].pages, 6, '{pages} counts without restarts');
  assert.deepEqual(restart.map(n => [n.sectionPage, n.sectionPages]), [[1, 2], [2, 2], [1, 3], [2, 3], [3, 3], [1, 1]]);
  assert.deepEqual(nums(pageNumbers(sections, { page: { numbering: { from_section: 9 } } })), [null, null, null, null, null, null], 'no such section: none numbered');
  assert.deepEqual(nums(pageNumbers([])), []);
});

test('a continuous section: its page count includes the page it starts on; it takes over (and restarts) from the next page', () => {
  // Section 1 starts part way down page 2 (continuous) and runs to page 4.
  const pages = [[0], [0, 1], [1], [1]];
  const r = pageNumbers(pages, { page: { numbering: { restart_at_sections: true } } });
  assert.deepEqual(r.map(n => n.section), [0, 0, 1, 1], 'page 2 is section 0\'s: the section at its top');
  assert.deepEqual(nums(r), [1, 2, 1, 2], 'restarted on the first page that begins in section 1');
  assert.deepEqual(r.map(n => [n.sectionPage, n.sectionPages]), [[1, 2], [2, 2], [2, 3], [3, 3]], 'section 1 holds three pages, the shared one first');
});

test('slots on a page: the first page without its header (built-in), or without either, or the same', () => {
  const ctx = { title: 'Bridges', sections: [{ title: 'Intro', slots: {} }] };
  const n = pageNumbers([0, 0]);
  assert.deepEqual(slotTexts(0, n[0], ctx, DEFAULTS), { header: { left: '', center: '', right: '' }, footer: { left: '', center: '1', right: '' } });
  assert.deepEqual(slotTexts(1, n[1], ctx, DEFAULTS), { header: { left: '', center: '', right: 'Bridges' }, footer: { left: '', center: '2', right: '' } });
  const s = resolveDocument({ article: { page: { first_page: 'blank', footer: { center: 'Page {page} of {pages}' }, header: { left: '{section}' } } } });
  assert.equal(slotTexts(0, n[0], ctx, s).footer.center, '', 'nothing on the first page');
  assert.equal(slotTexts(1, n[1], ctx, s).footer.center, 'Page 2 of 2');
  assert.equal(slotTexts(1, n[1], ctx, s).header.left, 'Intro');
  const same = resolveDocument({ article: { page: { first_page: 'same' } } });
  assert.equal(slotTexts(0, n[0], ctx, same).header.right, 'Bridges');
  assert.deepEqual(slotTexts(1, n[1], ctx, s, { blank: true }).footer, { left: '', center: '', right: '' }, 'a page left blank carries nothing');
  assert.deepEqual(pageValues(n[1], ctx), { page: 2, pages: 2, section: 'Intro', heading: '', 'section-page': 2, 'section-pages': 2, title: 'Bridges', date: '', author: '' });
});

const DOC = `# Bridges

Intro text.

{header right}
Part one
{header end}

{break section}

## Keeping them

{footer center}
{section-page} of {section-pages}
{footer end}

More.

{break section | start:continuous | columns:2}

## Appendix

Last.
`;

test('section blocks: each sets a slot for its section; a section without one inherits the section before\'s', () => {
  const f = findSlotBlocks(DOC);
  assert.deepEqual(f.blocks.map(b => [b.path, b.text, b.section]), [['header.right', 'Part one', 0], ['footer.center', '{section-page} of {section-pages}', 1]]);
  assert.deepEqual(f.own, [{ 'header.right': 'Part one' }, { 'footer.center': '{section-page} of {section-pages}' }, {}]);
  assert.deepEqual(f.sections, [{ 'header.right': 'Part one' }, { 'header.right': 'Part one', 'footer.center': '{section-page} of {section-pages}' },
    { 'header.right': 'Part one', 'footer.center': '{section-page} of {section-pages}' }], 'inherited from the last section that set it');
  assert.deepEqual(f.problems, []);
  // On pages: section 2 (continuous, from page 3) keeps section 1's footer and section 0's header.
  const ctx = { title: 'T', sections: inheritSlots([{ title: 'Bridges', slots: f.own[0] }, { title: 'Keeping them', slots: f.own[1] }, { title: 'Appendix', slots: f.own[2] }]) };
  const settings = resolveDocument({ article: { page: { header: { left: '{section}' } } } });
  const n = pageNumbers([[0], [1, 2], [2]], settings);
  const pages = n.map((x, i) => slotTexts(i, x, ctx, settings));
  assert.equal(pages[0].header.right, '', 'no header on page 1 (built-in)');
  assert.equal(pages[1].header.right, 'Part one', 'inherited by section 1');
  assert.equal(pages[1].footer.center, '1 of 1', 'section 1\'s own footer: page 2 is all it has');
  assert.equal(pages[1].header.left, 'Keeping them', 'a continuous section takes over from the next page, not this one');
  assert.equal(pages[2].header.left, 'Appendix');
  assert.equal(pages[2].footer.center, '2 of 2', 'section 2 inherits the footer; its pages are the shared one and this');
});

test('section blocks: the first of two wins and the second is reported; unclosed, stray, nested, and code are text', () => {
  const two = '{header left}\nA\n{header end}\n\n{header left}\nB\n{header end}\n';
  const f = findSlotBlocks(two);
  assert.deepEqual(f.own, [{ 'header.left': 'A' }]);
  assert.deepEqual(f.blocks.map(b => b.used), [true, false]);
  assert.match(f.problems[0].message, /first one is used/);
  assert.match(findSlotBlocks('{footer right}\nx\n').problems[0].message, /never closed/);
  assert.match(findSlotBlocks('{header end}\n').problems[0].message, /no \{header …\} line/);
  assert.match(findSlotBlocks('{header left}\n{footer right}\nx\n{footer end}\n{header end}').problems[0].message, /can't go inside/);
  assert.deepEqual(findSlotBlocks('```\n{header left}\nA\n{header end}\n```\n').blocks, [], 'inside code: text');
  assert.equal(findSlotBlocks('{header center}\nA\n{header end}').blocks[0].path, 'header.center');
  // center is the only spelling: {header centre} is reported, kept as text, and its end line goes with it, unremarked.
  const odd = findSlotBlocks('{header centre}\nA\n{header end}');
  assert.deepEqual(odd.blocks, []);
  assert.deepEqual(odd.problems.map(p => p.message), ['“centre” isn\'t a place for a header (left, center, or right). Kept as text.']);
  assert.ok(SLOT_OPEN.test('{footer right}') && SLOT_CLOSE.test('{footer end}') && !SLOT_OPEN.test('{header top}') && !SLOT_OPEN.test('text {header left}'));
  assert.equal(findSlotBlocks('{header right}\n  Two  \n  lines\n{header end}').blocks[0].text, 'Two lines', 'lines joined by spaces');
});

test('section blocks are never drawn in the text, don\'t count as words, and leave the text as it was', () => {
  const r = draw(DOC);
  assert.doesNotMatch(r.html.replace(/<template[\s\S]*?<\/template>/g, ''), /Part one|section-page|\{header|\{footer/);
  assert.match(r.html, /<template class="di-slot" data-di-slot="header.right">Part one<\/template>/);
  assert.equal(wordCount('Intro text.\n\n{header right}\nPart one here\n{header end}\n').words, 2);
  // Nothing writes them: reading is all, so a second pass finds the same.
  assert.deepEqual(findSlotBlocks(DOC), findSlotBlocks(DOC));
  assert.equal(slotHTML({ path: 'footer.left', text: 'a < "b"', used: false }), '<template class="di-slot" data-di-slot="footer.left" data-di-unused="">a &lt; &quot;b&quot;</template>');
});

test('sections in HTML: titles at the section level, own slots, and inherited ones', () => {
  const secs = htmlSections(draw(DOC).html, 2);
  assert.equal(secs.length, 3);
  assert.deepEqual(secs.map(s => s.title), ['Bridges', 'Keeping them', 'Appendix'], 'the first heading when none is at the level (section 0 has only the # title)');
  assert.deepEqual(secs.map(s => s.own), [{ 'header.right': 'Part one' }, { 'footer.center': '{section-page} of {section-pages}' }, {}]);
  assert.equal(secs[2].slots['header.right'], 'Part one');
  assert.ok(customPages(DEFAULTS, secs) && usesSection(DEFAULTS, secs));
  assert.ok(!customPages(DEFAULTS, htmlSections('<p>x</p>')), 'built-in slots and no blocks: CSS print as before');
});

test('settings: page size, margins, six templates, first page, numbering; layers, validation, front matter round trip', () => {
  assert.deepEqual(DEFAULTS.page.header, { left: '', center: '', right: '{title}' });
  assert.deepEqual(DEFAULTS.page.footer, { left: '', center: '{page}', right: '' });
  assert.ok(validValue('page.margin.top', '20mm') && validValue('page.margin.top', '') && validValue('page.margin.top', '0.75in'));
  assert.ok(!validValue('page.margin.top', '20') && !validValue('page.margin.top', '1in; color: red') && !LENGTH.test('-1mm'));
  assert.ok(validValue('page.footer.center', 'Page {page} of {pages}') && !validValue('page.footer.center', 'a\nb') && !validValue('page.footer.center', 'x'.repeat(201)));
  assert.ok(!validValue('page.numbering.start', 0) && validValue('page.numbering.start', 1));
  const d = describeDocument({ site: { page: { size: 'a4', header: { left: 'Hollowmere Review' } } }, article: { page: { header: { left: 'Mine' }, margin: { top: 'big' } } } });
  assert.equal(d.settings.page.header.left, 'Mine');
  assert.equal(d.from['page.header.left'], 'article');
  assert.equal(d.from['page.size'], 'site');
  assert.equal(d.settings.page.margin.top, '', 'an invalid margin falls through');
  assert.deepEqual(d.notes.filter(n => n.layer === 'article').map(n => n.path), ['page.margin.top']);
  // Written into front matter changing only what changed, braces and all; a second pass changes nothing.
  const fm = '---\ntitle: A\ndocument:\n  words:\n    fig: Fig.   # kept\n---\n';
  const before = readDocumentSettings(fm).value;
  const next = withSetting(withSetting(before, 'page.footer.center', 'Page {page} of {pages}'), 'page.numbering.restart_at_sections', true);
  const out = writeDocumentSettings(fm, before, next);
  assert.match(out, /fig: Fig\. {3}# kept/);
  assert.deepEqual(readDocumentSettings(out).value.page, { footer: { center: 'Page {page} of {pages}' }, numbering: { restart_at_sections: true } });
  assert.equal(writeDocumentSettings(out, readDocumentSettings(out).value, readDocumentSettings(out).value), out);
});

test('the page from the settings: paper size and margins in pageSetup', () => {
  const s = resolveDocument({ article: { page: { size: 'a5', margin: { left: '2cm' } } } });
  assert.deepEqual(pageSetup({ settings: s, locale: 'en-US' }), { size: 'A5', width: '148mm', height: '210mm', margin: { top: '18mm', right: '18mm', bottom: '18mm', left: '2cm' } });
  assert.equal(pageSetup({ settings: DEFAULTS, locale: 'en-US' }).size, 'Letter', '"auto": by the locale, as before');
});

test('landscape and custom paper: the longer side across, sides as written, and never half a size', async () => {
  const setup = (page, o = {}) => pageSetup({ settings: resolveDocument({ article: { page } }), locale: 'en-US', ...o });
  const own = { top: '1in', right: '1.25in', bottom: '1in', left: '1.25in' };
  assert.deepEqual(setup({ orientation: 'landscape' }), { size: 'Letter, landscape', width: '11in', height: '8.5in', margin: own }, 'the automatic paper, turned; the margins stay on the sides they name');
  assert.deepEqual([setup({ size: 'a4', orientation: 'landscape' })].map(s => [s.size, s.width, s.height]), [['A4, landscape', '297mm', '210mm']]);
  assert.deepEqual(setup({ size: 'custom', width: '11in', height: '13in' }), { size: '11 × 13 in', width: '11in', height: '13in', margin: { top: '1in', right: '1in', bottom: '1in', left: '1in' } });
  const shape = p => { const s = setup({ size: 'custom', ...p }); return [s.size, s.width, s.height]; };
  assert.deepEqual(shape({ width: '11in', height: '13in', orientation: 'landscape' }), ['13 × 11 in', '13in', '11in']);
  assert.deepEqual(shape({ width: '13in', height: '11in', orientation: 'landscape' }), ['13 × 11 in', '13in', '11in'], 'already across: not turned back');
  assert.deepEqual(shape({ width: '13in', height: '11in' }), ['13 × 11 in', '13in', '11in'], 'as written');
  assert.deepEqual(shape({ width: '11in', height: '30cm' }), ['11 in × 30 cm', '11in', '30cm']);
  assert.equal(setup({ size: 'custom', width: '148mm', height: '210mm' }).margin.top, '18mm', 'a small paper, smaller margins');
  // Half a size, or one no page can be, is left aside, and the paper is the automatic one.
  for (const p of [{}, { width: '11in' }, { width: '11in', height: '900in' }, { width: '1in', height: '13in' }, { width: '11', height: '13in' }, { width: '0', height: '13in' }]) assert.deepEqual(shape(p), ['Letter', '8.5in', '11in'], JSON.stringify(p));
  // A host's own page (the print option) can be a custom one, which a document's automatic paper takes.
  assert.equal(setup({}, { page: { size: 'custom', width: '13in', height: '11in' } }).size, '13 × 11 in');
  assert.equal(setup({ size: 'a5' }, { page: { size: 'custom', width: '13in', height: '11in' } }).size, 'A5');
  assert.equal(pageSetup({ page: { size: 'constructor' } }).size, 'A4');
  // What prints: the page's shape, and pictures no taller than a short page has room for.
  const css = printCSS({ article: '<p>A</p>', settings: resolveDocument({ article: { page: { size: 'a5', orientation: 'landscape' } } }) });
  assert.match(css, /@page \{ size: 210mm 148mm;/);
  assert.match(css, /\.fig img \{ max-height: 89mm; \}/);
  const { sheetCSS } = await import('../src/editor/paginate.js');
  assert.match(sheetCSS(setup({ size: 'custom', width: '11in', height: '13in' })), /\.di-sheet \{[^}]*width: 11in; height: 13in;/);
  for (const size of ['letter', 'a4', 'legal', 'a5']) assert.equal(shortPageCSS(setup({ size })), '', `${size}, upright: as before`);
  assert.deepEqual(textRoom(setup({ size: 'a5', margin: { left: '100mm', right: '100mm' } })), { width: 0, height: 174 });
});

test('landscape on upright paper (WebKit ignores @page size): turned by the paper\u2019s width, and the paper to choose in words', async () => {
  const { turnedPrintCSS, paperToChoose } = await import('../src/editor/print.js');
  const setup = (page, locale = 'en-US') => pageSetup({ settings: { page }, locale });
  const css = turnedPrintCSS(setup({ size: 'letter', orientation: 'landscape' }));
  const line = +/max-width: ([\d.]+)mm/.exec(css)[1] / 25.4 * 96;
  // WebKit's widths, in px: Letter upright 765 (816 once turned); lying, 990, and 900 with half-inch printer margins.
  assert.ok(line > 816 && line < 900, String(line)); assert.match(css, /translateX\(215\.9mm\) rotate\(90deg\)/);
  for (const page of [{ size: 'letter' }, { size: 'a4' }, { size: 'custom', width: '11in', height: '13in' }, { size: 'custom', width: '12in', height: '11in' }]) assert.equal(turnedPrintCSS(setup(page)), '', JSON.stringify(page));
  assert.ok(turnedPrintCSS(setup({ size: 'custom', width: '13in', height: '11in' })));
  const say = (page, locale = 'en-US') => paperToChoose(setup(page, locale), locale);
  assert.equal(say({ size: 'auto' }), ''); assert.equal(say({ size: 'letter', orientation: 'landscape' }), ''); assert.equal(say({ size: 'a4' }, 'de-DE'), '');
  assert.equal(say({ size: 'a4' }), 'A4'); assert.equal(say({ size: 'letter' }, 'de-DE'), 'Letter'); assert.equal(say({ size: 'a5', orientation: 'landscape' }), 'A5');
  assert.equal(say({ size: 'custom', width: '13in', height: '11in' }), '11 × 13 in'); assert.equal(say({ size: 'custom', width: '8.5in', height: '11in' }), '');
});

test('{heading}: the first heading that starts on a page, or else the last one before it', async () => {
  const { runningHeadings } = await import('../src/editor/pages.js');
  assert.deepEqual(runningHeadings([[], ['A'], [], ['B', 'C'], [], ['D']]), ['', 'A', 'A', 'B', 'C', 'D']);
  assert.deepEqual(runningHeadings([]), []);
  const settings = { page: { header: { left: '{heading} · {page}' } } }, n = pageNumbers([0, 0], settings);
  assert.equal(slotTexts(1, { ...n[1], heading: 'The ferry' }, {}, settings).header.left, 'The ferry · 2');
  assert.equal(slotTexts(1, n[1], {}, settings).header.left, '· 2', 'no heading yet: empty');
  assert.ok(customPages(settings), 'so Print uses the drawn pages');
  // CSS alone can't follow headings: nothing wrong is printed there.
  assert.doesNotMatch(pageBoxCSS(settings, { setup: pageSetup({ settings }) }), /heading/);
});

test('a section that lies its own way: which sections, the named page in print CSS, and the drawn sheets', async () => {
  const { sectionOrientations } = await import('../src/editor/pages.js');
  const { turnedSetup, turnedPrintCSS, turnedSheetsCSS } = await import('../src/editor/print.js');
  assert.deepEqual(sectionOrientations([{}, { ownOrientation: 'landscape' }, { continuous: true }, { continuous: true, ownOrientation: 'portrait' }, {}, { ownOrientation: 'sideways' }]),
    [null, 'landscape', 'landscape', 'landscape', null, null]);
  const letter = pageSetup({ settings: { page: { size: 'letter' } } }), lying = pageSetup({ settings: { page: { size: 'letter', orientation: 'landscape' } } });
  assert.deepEqual([turnedSetup(letter, 'landscape').width, turnedSetup(letter, 'portrait'), turnedSetup(letter, null), turnedSetup(lying, 'portrait').width], [letter.height, null, null, letter.width]);
  const article = renderArticle('A.\n\n{break section | orientation:landscape}\n\nB.\n\n{break section}\n\nC.', { render }).html;
  const css = printCSS({ article, settings: { page: { size: 'letter' } } });
  assert.match(css, /@page di-section-1 \{ size: 11in 8\.5in; \}/); assert.doesNotMatch(css, /@page di-section-2 \{ size/);
  assert.match(css, /\.di-section-1 \{ page: di-section-1; \}/);
  const plain = printCSS({ article: article.replace(/ data-di-orientation="landscape"/, ''), settings: { page: { size: 'letter' } } });
  assert.doesNotMatch(plain, /@page di-section/, 'nothing without it');
  // WebKit: of the two kinds of sheet, only the one lying is turned to fill upright paper.
  assert.equal(turnedPrintCSS(letter), '');
  assert.match(turnedPrintCSS(letter, { mixed: true }), /:is\(\.di-sheet\.di-sheet-turned, \.di-noted\.di-noted-turned\) \{ transform/);
  assert.match(turnedPrintCSS(lying, { mixed: true }), /:is\(\.di-sheet:not\(\.di-sheet-turned\), \.di-noted:not\(\.di-noted-turned\)\) \{ transform/);
  assert.match(turnedPrintCSS(lying), /\.di-sheets > :is\(\.di-sheet, \.di-noted\) \{ transform/, 'one way for all: as before');
  assert.match(turnedSheetsCSS(letter), /@page di-turned \{ size: 11in 8\.5in; margin: 0; \}/);
});

test('landscape and custom paper in front matter: read and written back unchanged, and nothing unknown dropped', () => {
  for (const v of ['50mm', '11in', '60in', '5000mm', '1000cm', '']) assert.ok(validValue('page.width', v), v);
  for (const v of ['49mm', '1001cm', '394in', '0', '11', '11 in', 11]) assert.ok(!validValue('page.height', v), String(v));
  assert.ok(validValue('page.margin.top', '0') && validValue('page.margin.top', '5mm'), 'a margin has no such range');
  const fm = '---\ntitle: A\ndocument:\n  page:\n    size: custom   # the press sheet\n    width: 11in\n    height: 900in\n    bleed: 3mm\n    orientation: sideways\n---\n';
  const value = readDocumentSettings(fm).value;
  assert.equal(writeDocumentSettings(fm, value, value), fm, 'nothing changed, nothing written');
  const d = describeDocument({ article: value });
  assert.deepEqual(d.notes.map(n => [n.path, n.problem]).sort(), [['page.bleed', 'unknown'], ['page.height', 'invalid'], ['page.orientation', 'invalid']]);
  const out = writeDocumentSettings(fm, value, withSetting(value, 'page.width', '12in'));
  assert.equal(out, fm.replace('11in', '12in'), 'only the width, the comment and the values it does not take kept');
  const again = readDocumentSettings(out).value;
  assert.equal(writeDocumentSettings(out, again, again), out, 'a second pass changes nothing');
  const plain = '---\ntitle: A\n---\n';
  const turned = writeDocumentSettings(plain, undefined, withSetting(undefined, 'page.orientation', 'landscape'));
  assert.deepEqual(readDocumentSettings(turned).value, { page: { orientation: 'landscape' } });
});

test('CSS @page boxes: the built-in slots as before; tokens as counters and text; named pages for sections', () => {
  const setup = pageSetup({ locale: 'en-GB' });
  const css = pageBoxCSS(DEFAULTS, { setup, title: 'Bridges' });
  assert.match(css, /@top-right \{ content: "Bridges";/);
  assert.match(css, /@bottom-center \{ content: counter\(page\);/);
  assert.match(css, /@page :first \{ @top-left \{ content: none; \} @top-center \{ content: none; \} @top-right \{ content: none; \} \}/);
  const s = resolveDocument({ article: { page: { first_page: 'same', footer: { center: 'Page {page} of {pages}', left: '{author}, {date}' }, header: { right: '' } } } });
  const c2 = pageBoxCSS(s, { setup, author: 'Mara "M" Ellison', date: '21 November 2026' });
  assert.match(c2, /@bottom-center \{ content: "Page " counter\(page\) " of " counter\(pages\);/);
  assert.match(c2, /@bottom-left \{ content: "Mara \\"M\\" Ellison, 21 November 2026";/, 'escaped');
  assert.doesNotMatch(c2, /@top-right|:first/, 'an empty slot is left out; the same first page');
  assert.doesNotMatch(pageBoxCSS(DEFAULTS, { setup, pageNumbers: false }), /counter/);
  // Sections: {section} and section blocks as named pages; the counters of a section can't be done in CSS.
  const secs = htmlSections(draw(DOC).html, 2);
  const c3 = pageBoxCSS(resolveDocument({ article: { page: { header: { left: '{section}' } } } }), { setup, sections: secs, named: true });
  assert.match(c3, /@page \{[^\n]*\n {2}@top-left \{ content: "Bridges";/);
  assert.match(c3, /@page di-section-1 \{\n {2}@top-left \{ content: "Keeping them";[^\n]*\n {2}@top-right \{ content: "Part one";[^\n]*\n {2}@bottom-center \{ content: " of "; /);
  assert.match(c3, /@page di-section-2 \{/);
});

test('printHTML gives each section a named page when the slots need it, and its stylesheet the rules', () => {
  const article = draw(DOC).html;
  const settings = resolveDocument({ article: { page: { header: { left: '{section}' } } } });
  const html = printHTML({ article, settings, title: 'Bridges' });
  assert.match(html, /<div class="di-section di-section-0">[\s\S]*<div class="di-section di-section-1">[\s\S]*<div class="di-section di-section-2">/);
  assert.match(printCSS({ article, settings }), /\.di-paper \.di-section-1 \{ page: di-section-1; \}/);
  assert.doesNotMatch(printHTML({ article: '<p>x</p>', settings }), /di-section-0/, 'one section: no wrapping');
});

test('{title}, {date}, and {author} from front matter; dates written out; names joined with an Oxford comma', () => {
  assert.equal(formatDate('2026-11-21', 'en-GB'), '21 November 2026');
  assert.equal(formatDate('2026-11-21', 'en-US'), 'November 21, 2026');
  assert.equal(formatDate('Autumn 2026'), 'Autumn 2026', 'as written when not an ISO date');
  assert.equal(formatDate('', 'en-GB', new Date(2026, 11, 25)), '25 December 2026', 'today when none');
  assert.equal(joinNames(['A']), 'A');
  assert.equal(joinNames(['A', 'B']), 'A & B');
  assert.equal(joinNames(['A', 'B', 'C']), 'A, B, & C');
  assert.deepEqual(frontMatterValues({ title: 'Masks', date: '2026-11-21', authors: ['Mara Ellison', 'Jun Park'] }, { locale: 'en-GB' }),
    { title: 'Masks', date: '21 November 2026', author: 'Mara Ellison & Jun Park' });
  assert.equal(frontMatterValues({}, { title: 'From the heading' }).title, 'From the heading');
});

test('section first pages: page.section_first_page, a break\'s first_page: over it, inherited by later sections', () => {
  // Pages: 0 0 | 1 1 | 2 | 3 3 (sections at each page's top).
  const n = pageNumbers([0, 0, 1, 1, 2, 3, 3]);
  assert.deepEqual(n.map(x => x.sectionStart), [false, false, true, false, true, true, false]);
  const sections = inheritSlots([{ title: 'A' }, { title: 'B', ownFirstPage: 'no_header' }, { title: 'C' }, { title: 'D', ownFirstPage: 'blank' }]);
  assert.deepEqual(sections.map(s => s.firstPage), [undefined, 'no_header', 'no_header', 'blank'], 'held until a section sets another');
  const ctx = { title: 'T', sections };
  const settings = resolveDocument({ article: { page: { first_page: 'same', header: { left: 'H' }, footer: { left: 'F' } } } });
  const said = n.map((x, i) => { const t = slotTexts(i, x, ctx, settings); return t.header.left + '/' + t.footer.left; });
  assert.deepEqual(said, ['H/F', 'H/F', '/F', 'H/F', '/F', '/', 'H/F']);
  // The document's setting, for sections without a break saying otherwise; the document's first page keeps its own rule.
  const plain = inheritSlots([{ title: 'A' }, { title: 'B' }, { title: 'C' }, { title: 'D' }]);
  const doc = resolveDocument({ article: { page: { section_first_page: 'no_header', header: { left: 'H' } } } });
  assert.deepEqual(n.map((x, i) => slotTexts(i, x, { sections: plain }, doc).header.left), ['', 'H', '', 'H', '', '', 'H']);
  assert.equal(slotsOff(2, n[2], { sections: plain }, doc).rule, 'no_header');
  assert.equal(slotsOff(0, n[0], { sections: plain }, doc).rule, 'no_header', 'page 1: page.first_page (built-in no_header)');
  assert.ok(customPages(doc), 'a document setting of its own: the drawn pages print');
  assert.ok(customPages(DEFAULTS, [{}, { ownFirstPage: 'no_header' }]), 'and a break\'s');
  assert.ok(!customPages(DEFAULTS, [{}, { ownFirstPage: 'same' }]));
  assert.equal(validValue(SETTINGS_BY.get('page.section_first_page'), 'no_header'), true);
  assert.equal(validValue(SETTINGS_BY.get('page.section_first_page'), 'sideways'), false);
  // From the article's HTML (printHTML's path): the break marker carries it.
  const secs = htmlSections(draw('# T\n\nOne.\n\n{break section | first_page:blank}\n\n## Two\n\nTwo.\n').html);
  assert.deepEqual(secs.map(s => s.firstPage), [undefined, 'blank']);
});

test('header and footer blocks with an image, formatting, or both: a masthead, laid out; plain blocks as before', () => {
  const brand = slotMarkup(['![Example Press](example-press-mark.svg)', '**Example Press**', 'Notes from the *river* towns']);
  assert.equal(brand.brand, true);
  assert.equal(brand.html, '<span class="di-brand di-brand-lines-2"><img class="di-brand-icon" src="example-press-mark.svg" alt="Example Press">'
    + '<span class="di-brand-text"><span class="di-brand-title"><strong>Example Press</strong></span> <span class="di-brand-sub">Notes from the <em>river</em> towns</span></span></span>');
  assert.equal(brand.text, 'Example Press Notes from the river towns');
  assert.deepEqual(slotMarkup(['Part two: {section}']), { html: 'Part two: {section}', text: 'Part two: {section}', rich: false, brand: false }, 'plain: unchanged');
  assert.equal(slotMarkup(['a **b** c_d * e']).html, 'a <strong>b</strong> c_d * e');
  assert.equal(slotMarkup(['![x](javascript:alert)', 'T']).html.includes('<img'), false, 'only site paths and http(s) addresses by default');
  assert.equal(slotMarkup(['![x](data:image/svg+xml,abc)']).html.includes('<img'), false);
  assert.equal(slotMarkup(['![a "b"](https://e.org/m.svg?x=1&y=2)', '<b>T</b>']).html,
    '<span class="di-brand di-brand-lines-1"><img class="di-brand-icon" src="https://e.org/m.svg?x=1&amp;y=2" alt="a &quot;b&quot;"><span class="di-brand-text"><span class="di-brand-title">&lt;b&gt;T&lt;/b&gt;</span></span></span>', 'escaped');
  assert.equal(slotMarkup(['![M](m.svg)', 'T'], { imageURL: p => '/uploads/' + p }).html.includes('src="/uploads/m.svg"'), true, 'the host\'s imageURL');
  assert.equal(slotMarkup(['![M](m.svg) T'], { imageURL: () => null }).html, '<span class="di-brand di-brand-lines-1"><span class="di-brand-text"><span class="di-brand-title">T</span></span></span>');
  // In the article: the block's lines kept, a template holding the masthead; the text round-trips untouched.
  const text = '{header left}\n![Example Press](mark.svg)\n**Example Press**\nNotes\n{header end}\n\n# T\n\nOne.\n';
  const f = findSlotBlocks(text);
  assert.deepEqual(f.blocks[0].lines, ['![Example Press](mark.svg)', '**Example Press**', 'Notes']);
  const html = draw(text).html;
  assert.match(html, /<template class="di-slot" data-di-slot="header.left"><span class="di-brand di-brand-lines-2"><img class="di-brand-icon" src="mark.svg"/);
  assert.doesNotMatch(html.replace(/<template[\s\S]*?<\/template>/g, ''), /Example Press|mark\.svg/, 'never drawn in the text');
  const secs = htmlSections(html);
  assert.equal(secs[0].own['header.left'], 'Example Press Notes', 'as plain text, for CSS print and the dialog');
  assert.match(secs[0].rich['header.left'], /^<span class="di-brand/);
  assert.ok(customPages(DEFAULTS, secs), 'the drawn pages print it');
  assert.equal(wordCount(text).words, 2, 'not counted');
  // Inherited like text: a later section's plain block for the place replaces the masthead.
  const held = inheritSlots([{ own: { 'header.left': 'X' }, ownRich: { 'header.left': '<b>X</b>' } }, {}, { own: { 'header.left': 'Y' } }]);
  assert.deepEqual(held.map(s => s.rich['header.left']), ['<b>X</b>', '<b>X</b>', undefined]);
});

test('Pages in columns: a box that doesn\'t fit goes on in the next column, and only from the last on the next page', async () => {
  const { overflowPlan, flowsAcrossColumns, partAt, sheetCSS } = await import('../src/editor/paginate.js');
  // One column: a block kept whole (a heading, figure, box, …) moves to the next page, unless it's first on it.
  assert.equal(overflowPlan({ whole: true, placed: 3, columns: false, box: true }), 'next-page');
  assert.equal(overflowPlan({ whole: true, placed: 0, columns: false, box: true }), 'split', 'first on the page: split there');
  assert.equal(overflowPlan({ whole: false, placed: 3, columns: false, box: false }), 'split', 'a paragraph: split at a line');
  // Columns: a box is split here, so the rest of this column and the columns after it are used before the next page.
  assert.equal(overflowPlan({ whole: true, placed: 3, columns: true, box: true }), 'split');
  assert.equal(overflowPlan({ whole: true, placed: 3, columns: true, box: false }), 'next-page', 'a figure or table in columns as before');
  assert.equal(flowsAcrossColumns({ columns: true, box: true }), true);
  assert.equal(flowsAcrossColumns({ columns: false, box: true }), false, 'one column: boxes never break inside');
  // The split box (and its part on the next page) may break between columns; others keep break-inside: avoid.
  const css = sheetCSS(pageSetup(DEFAULTS));
  assert.match(css, /\.di-paper \.di-columns \.di-box\.di-flow \{ break-inside: auto; page-break-inside: auto; \}/);
  assert.match(printCSS(DEFAULTS), /\.di-paper \.di-box \{[^}]*break-inside: avoid/, 'on paper, boxes still don\'t split by themselves');
  // The preview follows the cursor to the part of a split block that holds its word.
  assert.deepEqual(partAt([10, 6, 4], 0), { part: 0, word: 0 });
  assert.deepEqual(partAt([10, 6, 4], 12), { part: 1, word: 2 });
  assert.deepEqual(partAt([10, 6, 4], 16), { part: 2, word: 0 });
  assert.deepEqual(partAt([10, 6, 4], 99), { part: 2, word: 3 }, 'past the end: the last word');
  assert.deepEqual(partAt([], 3), { part: 0, word: 0 });
  // The demo (?sample=columns): its box is inside the two-column section, which the paginator splits between columns.
  const { readFileSync } = await import('node:fs');
  const html = renderArticle(readFileSync(new URL('../demo/editor/sample-columns.md', import.meta.url), 'utf8'), { render }).html;
  assert.match(html, /<div class="di-columns di-columns-2">[\s\S]*<aside class="di-box[^"]*"[\s\S]*<\/aside>[\s\S]*<\/div>/);
});

test('a length typed without its unit gets the writer’s own: inches in the US, metric elsewhere', async () => {
  const { readLength } = await import('../src/editor/document.js');
  const paper = (v, l) => readLength(v, l, { paper: true }).value, margin = (v, l) => readLength(v, l).value;
  assert.deepEqual(['11', '8.5', '.5', '210'].map(v => paper(v, 'en-US')), ['11in', '8.5in', '0.5in', '210in']);
  assert.deepEqual(['28', '29,7', '210', '297'].map(v => paper(v, 'de-DE')), ['28cm', '29.7cm', '210mm', '297mm']);
  assert.deepEqual([margin('1', 'en-US'), margin('54', 'en-US'), margin('2', 'fr-FR'), margin('18', 'en')], ['1in', '54pt', '2cm', '18mm']);
  for (const [typed, v] of [['11 in', '11in'], ['28 CM', '28cm'], ['0', '0'], ['', ''], ['wide', 'wide'], ['11i', '11i']]) assert.deepEqual(readLength(typed, 'en-US', { paper: true }), { value: v, guessed: false }, typed);
});
