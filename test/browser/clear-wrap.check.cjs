// A browser check of the Box button and of stopping text wrapping, in headless Chromium (not part of `npm test`, which
// runs on Node alone). Serve the repository first, then run this:
//   NO_OPEN=1 node scripts/serve.js 8859 &
//   node test/browser/clear-wrap.check.cjs       (DRAFT_URL=… for another address)
// It needs Playwright (require('playwright')) with its Chromium. Under the demo's strict Content Security Policy: the
// toolbar's Box button wraps the selected lines (and, in a quote, the whole quote); on ?sample=boxes a ## heading
// starts below a floated figure (and the quote after it too), and {break wrap} starts a paragraph below a floated box
// mid-section, on screen and in print, and is invisible there (no words, no marker, nothing a screen reader hears) while
// staying a chip in Tidy view's source; a {box} line inside a quote stays text.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

const BASE = process.env.DRAFT_URL || 'http://localhost:8859/demo/editor/';
const results = [];
async function check(name, fn) {
  try { await fn(); results.push(['ok', name]); console.log('ok   ' + name); }
  catch (e) { results.push(['FAIL', name]); console.log('FAIL ' + name + '\n     ' + (e.stack || e).toString().split('\n').slice(0, 4).join('\n     ')); }
}
async function open(browser, query, extra = {}) {
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 }, ...extra });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' || /Content Security Policy/i.test(m.text())) errors.push(m.text()); });
  await page.goto(BASE + query, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.draftEditor);
  await page.evaluate(() => window.draftEditor.ready);
  page.errors = errors;
  return { page, context };
}
// Where each thing is in the preview: top and bottom of the first element matching each selector.
const boxesOf = (page, sels) => page.evaluate(list => Object.fromEntries(list.map(([k, s]) => {
  const n = typeof s === 'string' ? document.querySelector(s) : [...document.querySelectorAll(s[0])].find(x => x.textContent.includes(s[1]));
  const r = n?.getBoundingClientRect();
  return [k, r ? { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right) } : null];
})), sels);

(async () => {
  const browser = await chromium.launch();

  await check('the toolbar\'s Box button: labelled, in the insert row, and it wraps the selected lines', async () => {
    const { page, context } = await open(browser, '?versions=off&tidy=off');
    const button = page.locator('.di-row-insert button[data-cmd=box]');
    assert.equal((await button.textContent()).trim(), 'Box');
    assert.equal(await button.getAttribute('aria-label'), 'Box');
    assert.ok(await button.locator('svg.di-icon').count(), 'with the box icon');
    await page.evaluate(() => { window.draftEditor.text = 'Before.\n\nThe bell tolls.\n\nAfter.'; });
    await page.evaluate(() => { const s = document.querySelector('.di-source'); s.focus(); s.setSelectionRange(9, 24); });
    await button.click();
    const dialog = page.locator('dialog.di-box-dialog');
    await dialog.waitFor();
    assert.equal(await dialog.locator('.di-boxdlg-around').count(), 0);
    await dialog.getByLabel('Preset').selectOption('note');
    await dialog.getByRole('button', { name: 'Insert' }).click();
    await page.waitForTimeout(200);
    assert.equal(await page.evaluate(() => window.draftEditor.text), 'Before.\n\n{box note}\nThe bell tolls.\n{box end}\n\nAfter.');
    assert.equal(await page.locator('.di-article aside.di-box').count(), 1);
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('the Box button with the cursor in a quote: the dialog says so, and the box goes around the whole quote', async () => {
    const { page, context } = await open(browser, '?versions=off&tidy=off');
    const text = 'Before.\n\n> The quick brown fox\n> jumps over the lazy dog.\n\nAfter.';
    await page.evaluate(t => { window.draftEditor.text = t; }, text);
    await page.evaluate(at => { const s = document.querySelector('.di-source'); s.focus(); s.setSelectionRange(at, at); }, text.indexOf('brown'));
    await page.locator('.di-row-insert button[data-cmd=box]').click();
    const dialog = page.locator('dialog.di-box-dialog');
    await dialog.waitFor();
    assert.match(await dialog.locator('.di-boxdlg-around').textContent(), /around the whole quote/);
    assert.ok((await dialog.getAttribute('aria-describedby')).endsWith('-around'));
    await dialog.getByRole('button', { name: 'Insert' }).click();
    await page.waitForTimeout(200);
    assert.equal(await page.evaluate(() => window.draftEditor.text), 'Before.\n\n{box}\n> The quick brown fox\n> jumps over the lazy dog.\n{box end}\n\nAfter.');
    assert.equal(await page.locator('.di-article aside.di-box blockquote').count(), 1, 'one quote, whole, inside the box');
    assert.match(await page.locator('#di-live, [aria-live]').allTextContents().then(x => x.join(' ')), /around the whole block quote/);
    await context.close();
  });

  for (const media of ['screen', 'print']) {
    await check(`?sample=boxes (${media}): a ## heading and the quote after it start below the floated figure; {break wrap} below the box`, async () => {
      const { page, context } = await open(browser, '?sample=boxes&versions=off&tidy=off');
      if (media === 'print') await page.emulateMedia({ media: 'print' });
      const at = await boxesOf(page, [['box', '.di-article .di-box-float-right'], ['wrap', '.di-article .di-break-wrap'],
        ['after', ['.di-article p', 'The water is cold']], ['fig', '.di-article figure.wrap'], ['beside', ['.di-article p', 'The mask hangs']],
        ['h2', ['.di-article h2', 'The crypt']], ['quote', '.di-article blockquote']]);
      for (const [k, v] of Object.entries(at)) assert.ok(v, `${k} drawn`);
      assert.ok(at.after.top >= at.box.bottom, `{break wrap}: the paragraph after it starts below the box (${at.after.top} ≥ ${at.box.bottom})`);
      assert.ok(at.beside.top < at.fig.bottom, 'the paragraph after the figure wraps beside it');
      assert.ok(at.h2.top >= at.fig.bottom, `the heading starts below the figure (${at.h2.top} ≥ ${at.fig.bottom})`);
      assert.ok(at.quote.top >= at.fig.bottom && at.quote.right > at.fig.left, 'and so does the quote after it, full width');
      assert.equal(await page.locator('.di-article .di-clear').count(), 1, 'one clear, before the heading after the figure');
      // Randal: "in the actual render it says 'Stop wrapping' and that should be invisible".
      const wrap = await page.evaluate(() => {
        const n = document.querySelector('.di-article .di-break-wrap'), r = n.getBoundingClientRect(), cs = getComputedStyle(n);
        const pseudo = w => getComputedStyle(n, w).content;
        return { text: n.textContent, inner: n.innerText, height: r.height, border: cs.borderTopStyle, clear: cs.clear,
          hidden: n.getAttribute('aria-hidden'), role: n.getAttribute('role'), label: n.getAttribute('aria-label'),
          before: pseudo('::before'), after: pseudo('::after'), says: document.querySelector('.di-article').innerText.includes('Stop wrapping') };
      });
      assert.equal(wrap.text, '', 'no text in it');
      assert.equal(wrap.inner, '');
      assert.equal(wrap.says, false, 'the preview never says "Stop wrapping"');
      assert.equal(wrap.height, 0, 'no height');
      assert.equal(wrap.border, 'none', 'no rule');
      assert.ok(['none', 'normal'].includes(wrap.before) && ['none', 'normal'].includes(wrap.after), 'no marker drawn');
      assert.equal(wrap.clear, 'both', 'but it still clears');
      assert.equal(wrap.hidden, 'true', 'and a screen reader doesn\'t hear it');
      assert.equal(wrap.role, null);
      assert.equal(wrap.label, null);
      const tree = await page.locator('.di-article').ariaSnapshot();
      assert.doesNotMatch(tree, /Stop wrapping/, 'not in the accessibility tree');
      assert.deepEqual(page.errors, []);
      await context.close();
    });
  }

  await check('{break wrap} typed mid-section stops a floated box\'s wrap there; a ## heading does by default', async () => {
    const { page, context } = await open(browser, '?versions=off&tidy=off');
    const filler = 'Words that run on and on beside the box. '.repeat(3);
    await page.evaluate(t => { window.draftEditor.text = t; },
      `{box | float:left | width:40%}\nA box with a few lines of text in it, enough to be taller than one paragraph beside it.\n{box end}\n\n${filler}\n\n{break wrap}\n\nBelow the box.`);
    await page.waitForTimeout(400);
    const at = await boxesOf(page, [['box', '.di-article .di-box'], ['first', ['.di-article p', 'Words that']], ['below', ['.di-article p', 'Below the box']]]);
    assert.ok(at.first.top < at.box.bottom, 'the first paragraph wraps beside the box');
    assert.ok(at.below.top >= at.box.bottom, 'the paragraph after {break wrap} is below it');
    // Without the break: a ## heading (layout.clear_at's default, 2).
    await page.evaluate(t => { window.draftEditor.text = t; },
      `{box | float:left | width:40%}\nA box with a few lines of text in it, enough to be taller than one paragraph beside it.\n{box end}\n\nShort.\n\n## Heading`);
    await page.waitForTimeout(400);
    const h = await boxesOf(page, [['box', '.di-article .di-box'], ['h2', '.di-article h2']]);
    assert.ok(h.h2.top >= h.box.bottom, 'a ## heading starts below the box by default');
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('{break wrap} stays a chip in Tidy view\'s source, where the writer sees it, while the preview shows nothing', async () => {
    const { page, context } = await open(browser, '?versions=off');
    await page.evaluate(() => { window.draftEditor.text = 'Before.\n\n{break wrap}\n\nAfter.'; });
    await page.waitForTimeout(400);
    const chip = page.locator('.di-tidy-host >> .di-tidy-break').first();
    assert.equal(await chip.isVisible(), true, 'a chip in the source');
    assert.equal(await chip.getAttribute('data-words'), 'Stop wrapping', 'labelled, as the other break chips are');
    assert.equal(await page.locator('.di-article .di-break-wrap').count(), 1);
    assert.equal((await page.locator('.di-article').innerText()).includes('Stop wrapping'), false);
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('a {box} line straight after a quote line stays text, inside the quote, with its sentence whole', async () => {
    const { page, context } = await open(browser, '?versions=off&tidy=off');
    await page.evaluate(() => { window.draftEditor.text = '> The quote begins\n{box note}\ninside\n{box end}\nand ends.'; });
    await page.waitForTimeout(400);
    assert.equal(await page.locator('.di-article .di-box').count(), 0);
    assert.equal(await page.locator('.di-article blockquote').count(), 1);
    assert.match(await page.locator('.di-article blockquote').textContent(), /The quote begins\s+\{box note\}\s+inside\s+\{box end\}\s+and ends\./);
    await context.close();
  });

  await browser.close();
  const failed = results.filter(r => r[0] === 'FAIL').length;
  console.log(failed ? `${failed} failed` : 'all passed');
  process.exit(failed ? 1 : 0);
})();
