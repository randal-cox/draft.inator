// Page breaks ({pagebreak}, src/editor/pagebreak.js): found only on a line of their own outside code, kept byte for
// byte (options too), and drawn as the data contract says.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { findPageBreaks, pageBreakInsert, PAGE_BREAK_HTML } from '../src/editor/pagebreak.js';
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

Dear editor, {cite bell-1992-ritual | note:"Bell 1992" | locator:12}.

{pagebreak}

## References

{cite endnote}

{pagebreak odd}

{figure /uploads/a.png | alt:"A mask" | caption:"End figure"}

  {pagebreak}  
`;

test('a page with page breaks comes back byte for byte, and a second pass changes nothing', () => {
  for (const id of ['citation', 'figure']) {
    const block = loadBlock(root + `src/blocks/${id}.js`, works).components[id];
    const once = roundtripMarkdown(block, PAGE);
    assert.equal(once, PAGE, `${id}: unchanged`);
    assert.equal(roundtripMarkdown(block, once), once, `${id}: a second pass changes nothing`);
  }
  // The finder reads each break as it is written, options and spaces included.
  const found = findPageBreaks(PAGE);
  assert.deepEqual(found.map(b => b.raw), ['{pagebreak}', '{pagebreak odd}', '  {pagebreak}  ']);
  assert.deepEqual(found.map(b => b.options), ['', 'odd', '']);
  for (const b of found) assert.equal(PAGE.slice(b.start, b.end), b.raw);
});

test('not in code, and not when only mentioned in a line', () => {
  const text = [
    'Type {pagebreak} on a line of its own.',
    '```', '{pagebreak}', '```',
    '~~~~', '{pagebreak}', '~~~', '{pagebreak}', '~~~~',
    '    {pagebreak}',
    '{pagebreaks}', '{page break}', '> {pagebreak}',
    '{pagebreak}'
  ].join('\n');
  const found = findPageBreaks(text);
  assert.equal(found.length, 1);
  assert.equal(found[0].start, text.lastIndexOf('{pagebreak}'));
  const r = renderArticle(text, { render: md });
  assert.equal(r.html.split('class="page-break"').length - 1, 1);
  assert.ok(r.html.includes('Type {pagebreak} on a line of its own.'));
});

test('the HTML a host renders: a labelled separator', () => {
  const r = renderArticle('Page one.\n\n{pagebreak}\n\nPage two.\n{pagebreak odd}\nPage three.', { render: md });
  assert.equal(PAGE_BREAK_HTML, '<div class="page-break" role="separator" aria-label="Page break"><span>Page break</span></div>');
  assert.equal(r.html, `<p>Page one.</p>\n${PAGE_BREAK_HTML}\n<p>Page two.</p>\n${PAGE_BREAK_HTML}\n<p>Page three.</p>`);
  assert.equal(r.words, 6, 'a page break is not words');
});

test('Insert, Page break: its own paragraph at the cursor', () => {
  const put = (v, a, b) => { const p = pageBreakInsert(v, a, b); return v.slice(0, a) + p.text + v.slice(b ?? a); };
  assert.equal(put('', 0), '{pagebreak}\n\n');
  assert.equal(put('One.\n\nTwo.', 4), 'One.\n\n{pagebreak}\n\nTwo.');
  assert.equal(put('One.\n\nTwo.', 6), 'One.\n\n{pagebreak}\n\nTwo.');
  assert.equal(put('One. Two.', 5, 9), 'One. \n\n{pagebreak}\n\n');
  const p = pageBreakInsert('One.', 4);
  assert.equal(p.caret, p.text.length, 'the cursor goes after it');
});
