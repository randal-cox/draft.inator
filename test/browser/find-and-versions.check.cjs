// A browser check of the Find window and the Versions list, in headless Chromium (not part of `npm test`, which runs
// on Node alone). Serve the repository first, then run this:
//   NO_OPEN=1 node scripts/serve.js 8817 &
//   DRAFT_URL=http://localhost:8817/demo/editor/ node test/browser/find-and-versions.check.cjs
// It needs Playwright (require('playwright')) with its Chromium. In Tidy view and the plain text box: ⌘F opens the
// window with the cursor in Find; every match is marked in the text (and the current one more strongly); it can be
// dragged and moved with the arrow keys, but never out of the window; Escape closes it and puts the cursor in the
// text; Wrap around off stops at the end. In the Versions panel: the header checkbox cycles all, none, and as before;
// Delete asks, and Undo and Redo work; Export and Import round-trip.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const BASE = process.env.DRAFT_URL || 'http://localhost:8817/demo/editor/';
let failed = 0;
async function check(name, fn) {
  try { await fn(); console.log('ok   ' + name); }
  catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + (e.stack || e).toString().split('\n').slice(0, 4).join('\n     ')); }
}
async function open(browser, query, scheme = 'light') {
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 }, colorScheme: scheme, acceptDownloads: true });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(BASE + query, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.draftEditor);
  await page.evaluate(() => window.draftEditor.ready);
  page.errors = errors;
  return { page, context };
}
const where = page => page.evaluate(() => { const r = document.querySelector('.di-find-dialog').getBoundingClientRect(); return { left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right), bottom: Math.round(r.bottom) }; });
// Marks drawn in the text: behind the plain box, or CodeMirror's in Tidy view.
const marks = page => page.evaluate(() => {
  const root = document.querySelector('.di-tidy-host')?.shadowRoot || document;
  return { all: root.querySelectorAll('.di-find-hit, .di-find-hit-card').length, current: root.querySelectorAll('.di-find-current, .di-find-current-card').length };
});

(async () => {
  const browser = await chromium.launch();
  for (const query of ['', '?tidy=off']) {
    const label = query ? 'the plain text box' : 'Tidy view';
    await check(`${label}: the Find window finds, marks, moves, and closes`, async () => {
      const { page, context } = await open(browser, query);
      await page.locator(query ? '.di-source' : '.di-tidy-host').click({ position: { x: 60, y: 30 } });
      await page.keyboard.press('Control+f');
      assert.equal(await page.evaluate(() => document.activeElement.classList.contains('di-fd-q')), true, 'the cursor is in Find');
      await page.keyboard.type('ma\\w+');
      await page.locator('label', { hasText: 'Grep' }).click();
      await page.waitForTimeout(150);
      assert.match(await page.locator('.di-fd-status').textContent(), /^Match \d+ of \d+\./);
      const m = await marks(page);
      assert.ok(m.all > 5, 'every match marked in the text');
      assert.equal(m.current, 1, 'one current match');
      const h = await page.locator('.di-fd-title').boundingBox();
      await page.mouse.move(h.x + 40, h.y + 10); await page.mouse.down(); await page.mouse.move(-400, -400, { steps: 4 }); await page.mouse.up();
      assert.deepEqual(await where(page).then(p => [p.left, p.top]), [8, 8], 'dragged off the window: kept inside it');
      await page.locator('.di-fd-title').focus();
      await page.keyboard.press('ArrowRight'); await page.keyboard.press('Shift+ArrowDown');
      assert.deepEqual(await where(page).then(p => [p.left, p.top]), [18, 58], 'arrow keys move it; Shift moves further');
      await page.locator('label', { hasText: 'Wrap around' }).click();
      for (let i = 0; i < 40; i++) await page.locator('.di-fd-buttons button', { hasText: /^Next$/ }).click();
      assert.match(await page.locator('.di-fd-status').textContent(), /Wrap around is off/);
      await page.locator('.di-fd-q').focus(); await page.keyboard.press('Escape');
      assert.equal(await page.locator('.di-find-dialog').isHidden(), true);
      assert.equal(await page.evaluate(() => !!document.activeElement.closest('.di-write')), true, 'Escape puts the cursor in the text');
      assert.deepEqual(await marks(page), { all: 0, current: 0 }, 'and the marks go');
      await page.keyboard.press('Control+f');
      assert.deepEqual(await where(page).then(p => [p.left, p.top]), [18, 58], 'it opens where it was left');
      assert.deepEqual(page.errors, []);
      await context.close();
    });
  }

  await check('Versions: select all cycles; Delete asks; Undo and Redo; Export and Import round-trip', async () => {
    const { page, context } = await open(browser, '');
    await page.evaluate(async () => {
      const v = window.draftEditor.versions, base = Date.now() - 864e5;
      for (let i = 0; i < 6; i++) await v.add({ text: 'Draft ' + i + '.', at: new Date(base + i * 6e5).toISOString() });
    });
    await page.locator('.di-menubar .di-menu-button', { hasText: 'File' }).click();
    await page.locator('[data-cmd=versions]').click();
    await page.waitForSelector('.di-v-row');
    const foot = () => page.locator('.di-v-footer').textContent();
    const n = Number((await foot()).match(/of (\d+)/)[1]);
    const rows = page.locator('.di-v-row .di-v-check');
    await rows.nth(1).click(); await rows.nth(3).click();
    const head = page.locator('.di-v-listhead input');
    assert.equal(await head.evaluate(b => b.indeterminate), true);
    await head.click(); assert.match(await foot(), new RegExp(`· ${n} selected`));
    await head.click(); assert.match(await foot(), /· 0 selected/);
    await head.click(); assert.match(await foot(), /· 2 selected/);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'di-'));
    const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('[data-tool=export]').click()]);
    await dl.saveAs(path.join(dir, 'two.json'));
    assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'two.json'), 'utf8')).count, 2, 'Export writes the selection');
    await page.locator('[data-tool=delete]').click();
    await page.locator('.di-v-top .di-v-confirm .di-danger').click();
    await page.waitForFunction(k => !document.querySelector('.di-v-footer').textContent.includes(`of ${k}`), n);
    assert.match(await foot(), new RegExp(`of ${n - 2}`));
    await page.locator('[data-tool=undo]').click();
    await page.waitForFunction(k => document.querySelector('.di-v-footer').textContent.includes(`of ${k}`), n);
    await page.locator('[data-tool=redo]').click();
    await page.waitForFunction(k => document.querySelector('.di-v-footer').textContent.includes(`of ${k - 2}`), n);
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('[data-tool=import]').click()]);
    await chooser.setFiles(path.join(dir, 'two.json'));
    await page.waitForFunction(k => document.querySelector('.di-v-footer').textContent.includes(`of ${k}`), n);
    assert.match(await page.locator('.di-v-note').textContent(), /^Imported 2 versions/);
    assert.deepEqual(page.errors, []);
    await context.close();
  });
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
