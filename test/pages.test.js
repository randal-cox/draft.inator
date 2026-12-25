// Headers, footers, and page numbers (src/editor/pages.js): the templates, the counters with restarts and continuous
// sections, the section blocks ({header right} … {header end}) and how slots are inherited, the page settings, and
// the CSS @page rules print.js writes from them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SLOTS, TOKENS, templateParts, tokensIn, fillTemplate, pageNumbers, pageValues, slotTexts, customPages, formatDate, joinNames,
  frontMatterValues, findSlotBlocks, slotHTML, htmlSections, inheritSlots, pageBoxCSS, usesSection, SLOT_OPEN, SLOT_CLOSE } from '../src/editor/pages.js';
import { resolveDocument, describeDocument, validValue, readDocumentSettings, writeDocumentSettings, withSetting, DEFAULTS, LENGTH } from '../src/editor/document.js';
import { printCSS, printHTML, pageSetup } from '../src/editor/print.js';
import { renderArticle } from '../src/editor/editor.js';
import { wordCount } from '../src/editor/wordcount.js';

const nums = list => list.map(n => n.page);
// A small Markdown renderer for the tests: headings and paragraphs (the editor's placeholders pass through).
const render = md => md.split(/\n{2,}/).map(p => p.trim()).filter(Boolean).map(p => { const h = /^(#{1,6}) (.*)$/.exec(p); return h ? `<h${h[1].length}>${h[2]}</h${h[1].length}>` : `<p>${p}</p>`; }).join('\n');
const draw = text => renderArticle(text, { render });

test('six slots and eight tokens', () => {
  assert.deepEqual(SLOTS.map(s => s.path), ['header.left', 'header.center', 'header.right', 'footer.left', 'footer.center', 'footer.right']);
  assert.deepEqual(SLOTS.map(s => s.box), ['top-left', 'top-center', 'top-right', 'bottom-left', 'bottom-center', 'bottom-right']);
  assert.deepEqual(TOKENS.map(t => t.id), ['page', 'pages', 'section', 'section-page', 'section-pages', 'title', 'date', 'author']);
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
  assert.deepEqual(pageValues(n[1], ctx), { page: 2, pages: 2, section: 'Intro', 'section-page': 2, 'section-pages': 2, title: 'Bridges', date: '', author: '' });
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
  assert.equal(findSlotBlocks('{header centre}\nA\n{header end}').blocks[0].path, 'header.center', 'centre or center');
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
