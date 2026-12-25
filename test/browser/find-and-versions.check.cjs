// A browser check of the Find window and the Versions list, in headless Chromium (not part of `npm test`, which runs
// on Node alone). Serve the repository first, then run this:
//   NO_OPEN=1 node scripts/serve.js 8817 &
//   DRAFT_URL=http://localhost:8817/demo/editor/ node test/browser/find-and-versions.check.cjs
// (webkit: set BROWSER=webkit where Playwright has it.)
// It needs Playwright (require('playwright')) with its Chromium. In Tidy view and the plain text box: ⌘F opens the
// window with the cursor in Find; every match is marked in the text (and the current one more strongly); it can be
// dragged and moved with the arrow keys, but never out of the window; Escape closes it and puts the cursor in the
// text; Wrap around off stops at the end. Every dialog the editor opens can be moved with the arrow keys on its title
// bar; ⌘F from the page's body is caught on the window. In the Versions panel: pages of 25; a version opens in a
// dialog over the list without scrolling anything; Delete goes to Recently deleted with a notice whose Undo still works
// after the panel closes; Put back and Delete permanently; the header checkbox cycles all, none, and as before; Undo
// and Redo; Export and Import round-trip.
const playwright = require('playwright');
const engine = playwright[process.env.BROWSER || 'chromium'];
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
  const browser = await engine.launch();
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

  // Every dialog can be moved (floating.js, watchDialogs): each one opened here gets a title bar that the arrow keys move.
  await check('every dialog the editor opens is movable: its title bar moves it with the arrow keys', async () => {
    const { page, context } = await open(browser, '');
    const menu = async (name, cmd) => {
      await page.locator('.di-menubar .di-menu-button', { hasText: name }).click();
      await page.locator(`[data-cmd="${cmd}"]`).first().click();
    };
    const seen = [];
    for (const [name, cmd] of [['File', 'settings'], ['File', 'save-version'], ['Insert', 'table'], ['Insert', 'equation'], ['Insert', 'citation'], ['Insert', 'reference'], ['Insert', 'box'], ['Tools', 'count']]) {
      await page.locator('.di-tidy-host').click({ position: { x: 60, y: 30 } });
      if (!await page.locator('.di-menubar .di-menu-button', { hasText: name }).count()) continue;
      try { await menu(name, cmd); } catch { await page.keyboard.press('Escape'); continue; }
      const d = page.locator('.di-editor dialog[open]').last();
      await d.waitFor({ timeout: 3000 });
      assert.equal(await d.getAttribute('data-di-movable'), 'true', cmd + ': movable');
      const h = d.locator('.di-dlg-handle');
      const before = await d.boundingBox();
      await h.focus(); await page.keyboard.press('ArrowLeft'); await page.keyboard.press('Shift+ArrowUp');
      const after = await d.boundingBox();
      assert.ok(Math.round(after.x) === Math.max(8, Math.round(before.x) - 10) && Math.round(after.y) <= Math.round(before.y), `${cmd}: moved (${before.x},${before.y} → ${after.x},${after.y})`);
      seen.push(cmd);
      await page.keyboard.press('Escape');
      await page.waitForTimeout(100);
      if (await page.locator('.di-editor dialog[open]').count()) await page.evaluate(() => document.querySelectorAll('.di-editor dialog[open]').forEach(x => x.close()));
    }
    assert.ok(seen.length >= 4, 'dialogs checked: ' + seen.join(', '));
    console.log('     checked: ' + seen.join(', '));
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('⌘F and Ctrl+F from the page’s body are caught on the window (not left to the browser); a field outside keeps them', async () => {
    const { page, context } = await open(browser, '');
    const caught = () => page.evaluate(() => new Promise(ok => {
      document.activeElement?.blur?.();
      const e = new KeyboardEvent('keydown', { key: 'f', metaKey: true, bubbles: true, cancelable: true });
      document.body.dispatchEvent(e);
      ok({ prevented: e.defaultPrevented, open: !document.querySelector('.di-find-dialog').hidden });
    }));
    assert.deepEqual(await caught(), { prevented: true, open: true }, 'from document.body: ours');
    await page.keyboard.press('Escape');
    const outside = await page.evaluate(() => {
      const i = document.createElement('input'); document.body.append(i); i.focus();
      const e = new KeyboardEvent('keydown', { key: 'f', ctrlKey: true, bubbles: true, cancelable: true });
      i.dispatchEvent(e); i.remove();
      return e.defaultPrevented;
    });
    assert.equal(outside, false, 'a field outside the editor keeps ⌘F');
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('Versions: a page of 25; choosing one opens a movable dialog over the list (nothing scrolls); Delete, Undo after Escape; Recently deleted', async () => {
    const { page, context } = await open(browser, '');
    await page.evaluate(async () => {
      const v = window.draftEditor.versions, base = Date.now() - 864e5;
      for (let i = 0; i < 40; i++) await v.add({ text: 'Draft ' + i + ' zebra.\n\nMore words ' + i + '.', at: new Date(base + i * 6e5).toISOString() });
    });
    await page.locator('.di-menubar .di-menu-button', { hasText: 'File' }).click();
    await page.locator('[data-cmd=versions]').click();
    await page.waitForSelector('.di-v-row');
    const foot = () => page.locator('.di-v-foot-text').textContent();
    const n = Number((await foot()).match(/of (\d+)/)[1]);
    assert.equal(await page.locator('.di-v-row').count(), 25, 'a page of 25');
    assert.match(await foot(), new RegExp(`^1–25 of ${n}`));
    await page.locator('.di-v-page[aria-label="Next page"]').click();
    assert.match(await foot(), new RegExp(`^26–${n} of ${n}`));
    await page.locator('.di-v-rows').selectOption('50');
    assert.equal(await page.locator('.di-v-row').count(), n);
    await page.locator('.di-v-rows').selectOption('25');
    const scrolls = () => page.evaluate(() => [scrollY, document.querySelector('.di-versions').scrollTop, Math.round(document.querySelector('.di-v-groups').getBoundingClientRect().top)]);
    const before = await scrolls();
    await page.locator('.di-v-row .di-v-item').nth(3).click();
    await page.waitForSelector('.di-v-detail[open]');
    assert.deepEqual(await scrolls(), before, 'the page and the list stay where they were');
    assert.equal(await page.evaluate(() => document.activeElement.classList.contains('di-dlg-handle')), true, 'the dialog’s title bar has the focus');
    const d0 = await page.locator('.di-v-detail').boundingBox();
    await page.keyboard.press('ArrowLeft');
    assert.equal(Math.round((await page.locator('.di-v-detail').boundingBox()).x), Math.round(d0.x) - 10, 'moved with an arrow key');
    await page.locator('.di-v-detail button', { hasText: /^Delete$/ }).click();
    await page.waitForFunction(k => document.querySelector('.di-v-foot-text').textContent.includes(`of ${k - 1}`), n);
    assert.match(await page.locator('.di-v-notice').textContent(), /^Deleted 1 version\./);
    await page.keyboard.press('Escape');   // the panel closes: the notice and the history stay
    assert.equal(await page.locator('.di-versions').isHidden(), true);
    assert.equal(await page.locator('.di-v-notice').isVisible(), true, 'the notice stays');
    await page.locator('.di-v-notice-undo').click();
    await page.locator('.di-menubar .di-menu-button', { hasText: 'File' }).click();
    await page.locator('[data-cmd=versions]').click();
    await page.waitForFunction(k => document.querySelector('.di-v-foot-text').textContent.includes(`of ${k}`), n);
    // Delete two from the bar (no question), then Recently deleted: Put back one, Delete permanently the other (asked).
    const rows = page.locator('.di-v-row .di-v-check');
    await rows.nth(1).click(); await rows.nth(2).click();
    await page.locator('[data-tool=delete]').click();
    await page.waitForFunction(k => document.querySelector('.di-v-foot-text').textContent.includes(`of ${k - 2}`), n);
    await page.locator('[data-tool=trash]').click();
    await page.waitForFunction(() => /Recently deleted/.test(document.querySelector('.di-v-head h2').textContent));
    assert.match(await foot(), /^1–2 of 2/);
    await page.locator('.di-v-row .di-v-check').nth(0).click();
    await page.locator('[data-tool=putback]').click();
    await page.waitForFunction(() => /^1–1 of 1/.test(document.querySelector('.di-v-foot-text').textContent));
    await page.locator('.di-v-row .di-v-check').nth(0).click();
    await page.locator('[data-tool=purge]').click();
    await page.locator('.di-v-confirm[open]').waitFor();
    assert.match(await page.locator('.di-v-confirm h2').textContent(), /Delete 1 version permanently/);
    await page.locator('.di-v-confirm .di-danger').click();
    await page.waitForFunction(() => /^No deleted versions/.test(document.querySelector('.di-v-foot-text').textContent));
    await page.locator('[data-tool=trash]').click();
    await page.waitForFunction(k => document.querySelector('.di-v-foot-text').textContent.includes(`of ${k - 1}`), n);
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('Versions: Export and Import round-trip; Undo and Redo', async () => {
    const { page, context } = await open(browser, '');
    await page.evaluate(async () => {
      const v = window.draftEditor.versions, base = Date.now() - 864e5;
      for (let i = 0; i < 6; i++) await v.add({ text: 'Draft ' + i + '.', at: new Date(base + i * 6e5).toISOString() });
    });
    await page.locator('.di-menubar .di-menu-button', { hasText: 'File' }).click();
    await page.locator('[data-cmd=versions]').click();
    await page.waitForSelector('.di-v-row');
    const foot = () => page.locator('.di-v-foot-text').textContent();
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
    await page.waitForFunction(k => document.querySelector('.di-v-foot-text').textContent.includes(`of ${k - 2}`), n);
    await page.locator('[data-tool=undo]').click();
    await page.waitForFunction(k => document.querySelector('.di-v-foot-text').textContent.includes(`of ${k}`), n);
    await page.locator('[data-tool=redo]').click();
    await page.waitForFunction(k => document.querySelector('.di-v-foot-text').textContent.includes(`of ${k - 2}`), n);
    // Permanently, so Import has something to bring back.
    await page.locator('[data-tool=trash]').click();
    await page.waitForFunction(() => /Recently deleted/.test(document.querySelector('.di-v-head h2').textContent));
    await page.locator('.di-v-listhead input').click();
    await page.locator('[data-tool=purge]').click();
    await page.locator('.di-v-confirm .di-danger').click();
    await page.waitForFunction(() => /^No deleted versions/.test(document.querySelector('.di-v-foot-text').textContent));
    await page.locator('[data-tool=trash]').click();
    await page.waitForFunction(k => document.querySelector('.di-v-foot-text').textContent.includes(`of ${k - 2}`), n);
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('[data-tool=import]').click()]);
    await chooser.setFiles(path.join(dir, 'two.json'));
    await page.waitForFunction(k => document.querySelector('.di-v-foot-text').textContent.includes(`of ${k}`), n);
    assert.match(await page.locator('.di-v-note').textContent(), /^Imported 2 versions/);
    assert.deepEqual(page.errors, []);
    await context.close();
  });
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
