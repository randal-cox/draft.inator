// A browser check of names and keyboard reach in headless Chromium and WebKit (not part of `npm test`, which runs on
// Node alone). Serve the repository first, then run this:
//   NO_OPEN=1 node scripts/serve.js 8810 &
//   node test/browser/toolbar-names.check.cjs       (DRAFT_URL=… for another address)
// It needs Playwright (require('playwright')) with its Chromium and WebKit. Reported by contamination (Dec 2026):
//   - the Superscript and Subscript buttons show "x²" and "x₂", so their names start with that (WCAG 2.5.3, Label in
//     Name), as the Equation palette's keys do; B, I, S, and H are named Bold, Italic, Strikethrough, and Heading;
//   - the Page break button is named "Page break", its hint in the tooltip only;
//   - the view row's buttons are named for their command (Focus mode, Show resolved comments), toggles exposed as
//     pressed or not, and Zoom's name holds the percent its face shows;
//   - the Equation dialog's preview ("How it reads") is reached by Tab, scrolls with the arrow keys, and shows a ring
//     from the keyboard and none after a click.
const { chromium, webkit } = require('playwright');
const assert = require('node:assert/strict');

const BASE = process.env.DRAFT_URL || 'http://localhost:8810/demo/editor/';
const results = [];
async function check(name, fn) {
  try { await fn(); results.push(['ok', name]); console.log('ok   ' + name); }
  catch (e) { results.push(['FAIL', name]); console.log('FAIL ' + name + '\n     ' + (e.stack || e).toString().split('\n').slice(0, 4).join('\n     ')); }
}
async function open(browser) {
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.draftEditor);
  await page.evaluate(() => window.draftEditor.ready);
  page.errors = errors;
  return { page, context };
}
const ring = loc => loc.evaluate(el => { const s = getComputedStyle(el); return s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0; });

(async () => {
  for (const [engine, type] of [['Chromium', chromium], ['WebKit', webkit]]) {
    const browser = await type.launch();
    await check(`${engine}: glyph buttons are named for what they show; Page break's hint is in its tooltip only`, async () => {
      const { page, context } = await open(browser);
      const name = cmd => page.locator(`.di-row-format [data-cmd=${cmd}], .di-row-insert [data-cmd=${cmd}]`).first();
      const names = {};
      for (const cmd of ['heading', 'bold', 'italic', 'strike', 'sup', 'sub', 'break-page']) {
        const b = name(cmd);
        names[cmd] = [await b.getAttribute('aria-label'), (await b.innerText()).trim(), await b.getAttribute('title')];
      }
      assert.deepEqual(names.sup.slice(0, 2), ['x², Superscript', 'x²']);
      assert.deepEqual(names.sub.slice(0, 2), ['x₂, Subscript', 'x₂']);
      for (const cmd of ['heading', 'bold', 'italic', 'strike']) {
        const [label, shown] = names[cmd];
        assert.ok(label.startsWith(shown), `${cmd}: "${label}" starts with "${shown}"`);
      }
      assert.equal(names['break-page'][0], 'Page break');
      assert.equal(names['break-page'][2], 'Page break (Insert, then Break, has column and section breaks)');
      await page.getByRole('button', { name: 'x², Superscript' }).waitFor();
      assert.deepEqual(page.errors, []);
      await context.close();
    });
    await check(`${engine}: the view row's buttons are named for their command; toggles say pressed, menu buttons their state`, async () => {
      const { page, context } = await open(browser);
      const b = cmd => page.locator(`:is(.di-row-view, .di-row-preview) [data-cmd="${cmd}"]`).first();
      assert.equal(await b('focus-mode').getAttribute('aria-label'), 'Focus mode');
      const mac = await page.evaluate(() => /Mac|iPhone|iPad/.test(navigator.platform));
      assert.equal(await b('focus-mode').getAttribute('title'), `Focus mode: the paragraph you are in bright, the rest dimmed (${mac ? '⇧⌘F' : 'Ctrl+Shift+F'})`);
      assert.equal(await b('show-resolved').getAttribute('aria-label'), 'Show resolved comments');
      assert.equal(await b('preview-comments').getAttribute('aria-label'), 'Show comments in preview');
      assert.equal(await b('palette').getAttribute('aria-label'), 'Command palette');
      assert.equal(await b('plain').getAttribute('aria-label'), 'Plain: just the text');
      // The zoom button's name carries what its face shows (Label in Name): the percent.
      const z = b('zoom');
      assert.ok((await z.getAttribute('aria-label')).includes((await z.innerText()).replace('▾', '').trim()), 'Zoom: its name holds the percent shown');
      await page.getByRole('button', { name: 'Focus mode', pressed: false }).waitFor();
      await b('focus-mode').click();
      await page.getByRole('button', { name: 'Focus mode', pressed: true }).waitFor();
      assert.deepEqual(page.errors, []);
      await context.close();
    });
    await check(`${engine}: the Equation preview is reached by Tab, scrolls with the arrow keys, and rings for the keyboard only`, async () => {
      const { page, context } = await open(browser);
      await page.locator('.di-row-insert [data-cmd=equation]').click();
      const dialog = page.locator('dialog.di-equation-dialog');
      await dialog.waitFor();
      const tex = dialog.locator('.di-eq-tex'), shown = dialog.locator('.di-eq-shown');
      await tex.fill(Array.from({ length: 30 }, (_, i) => `a_{${i}} x^{${i}}`).join(' + '));
      await page.waitForFunction(() => { const s = document.querySelector('.di-eq-shown'); return s && s.scrollWidth > s.clientWidth + 50; });
      assert.equal(await shown.getAttribute('role'), 'group');
      assert.equal(await shown.getAttribute('aria-label'), 'How it reads');
      await tex.focus();
      await page.keyboard.press('Tab');
      assert.equal(await shown.evaluate(el => document.activeElement === el), true, 'Tab from the LaTeX goes to the preview');
      assert.equal(await ring(shown), true, 'a ring, from the keyboard');
      const before = await shown.evaluate(el => el.scrollLeft);
      for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight');
      await page.waitForTimeout(300);
      assert.ok(await shown.evaluate(el => el.scrollLeft) > before, 'the arrow keys scroll it');
      await tex.click();
      await shown.click();
      assert.equal(await shown.evaluate(el => document.activeElement === el), true, 'a click focuses it too');
      assert.equal(await ring(shown), false, 'but draws no ring');
      assert.deepEqual(page.errors, []);
      await context.close();
    });
    await browser.close();
  }
  const failed = results.filter(r => r[0] !== 'ok').length;
  console.log(`\n${results.length - failed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
