// A browser check of the command palette and of "explain this chip", in headless Chromium (not part of `npm test`,
// which runs on Node alone). Serve the repository first, then run this:
//   NO_OPEN=1 node scripts/serve.js 8883 &
//   node test/browser/palette.check.cjs       (DRAFT_URL=… for another address; SHOTS=<folder> to keep screenshots)
// It needs Playwright (require('playwright')) with its Chromium. It checks:
//   - View → Command palette… and Ctrl+/ open it, with focus in its search field, near the top of the window;
//   - each line shows its name, menu path, and key; Insert ▸ Break ▸ Page break is there; typing "hr" puts Horizontal
//     rule first, "word" Count…; arrow keys move the chosen line (aria-activedescendant), and Escape closes;
//   - Enter runs a command (Horizontal rule puts in ---), and it is then first in the list, marked recent;
//   - Edit, away from a block, is dimmed with its reason;
//   - the view row's Command palette button opens it; View's commands are in it, Focus mode with its button's icon,
//     and running it from there presses the view row's button;
//   - hovering a citation chip shows its sentence above it after a short delay, describing the chip
//     (aria-describedby), and the cursor just before a chip shows it too.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');

const BASE = process.env.DRAFT_URL || 'http://localhost:8883/demo/editor/';
const SHOTS = process.env.SHOTS || null;
const results = [];
async function check(name, fn) {
  try { await fn(); results.push(['ok', name]); console.log('ok   ' + name); }
  catch (e) { results.push(['FAIL', name]); console.log('FAIL ' + name + '\n     ' + (e.stack || e).toString().split('\n').slice(0, 6).join('\n     ')); }
}

(async () => {
  const browser = await chromium.launch();
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.setViewportSize({ width: 1280, height: 860 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.draftEditor);
  await page.evaluate(() => window.draftEditor.ready);
  await page.evaluate(() => localStorage.removeItem('draft-inator:palette-recent'));
  const dlg = page.locator('dialog.di-palette-dialog');
  const field = dlg.locator('.di-pal-field');
  const ids = () => dlg.locator('.di-pal-item').evaluateAll(xs => xs.map(x => x.dataset.cmd));

  await check('View → Command palette… opens it, focus in the search field, near the top', async () => {
    await page.locator('.di-menubar .di-menu-button', { hasText: 'View' }).click();
    const item = page.locator('.di-menu [data-cmd="palette"]');
    assert.match(await item.textContent(), /Command palette…\s*Ctrl\+\//);
    await item.click();
    await dlg.waitFor();
    assert.ok(await field.evaluate(f => f === document.activeElement));
    const box = await dlg.boundingBox();
    assert.ok(box.y < 860 * 0.2, `top at ${box.y}`);
    assert.ok((await ids()).length > 40, 'every command listed');
  });

  await check('lines show name, menu path, and key; Insert ▸ Break ▸ Page break is there', async () => {
    const pb = dlg.locator('.di-pal-item[data-cmd="break-page"]');
    assert.equal(await pb.locator('.di-pal-label').textContent(), 'Page break');
    assert.equal(await pb.locator('.di-pal-path').textContent(), 'Insert ▸ Break');
    assert.equal(await dlg.locator('.di-pal-item[data-cmd="bold"] kbd').textContent(), 'Ctrl+B');
    assert.ok(await dlg.locator('.di-pal-item[data-cmd="bold"] .di-pal-face').evaluate(f => f.children.length === 1), 'an icon or letters');
  });

  await check('Edit, away from a block, is dimmed with its reason', async () => {
    const ed = dlg.locator('.di-pal-item[data-cmd="edit"]');
    assert.equal(await ed.getAttribute('aria-disabled'), 'true');
    assert.match(await ed.locator('.di-pal-path').textContent(), /put the cursor in a citation/);
  });

  await check('fuzzy with synonyms: "hr" → Horizontal rule, "word" → Count…; arrows move; Escape closes', async () => {
    await field.fill('word');
    assert.equal((await ids())[0], 'count');
    await field.fill('hr');
    assert.equal((await ids())[0], 'rule');
    const first = await field.getAttribute('aria-activedescendant');
    await field.press('ArrowDown');
    const second = await field.getAttribute('aria-activedescendant');
    assert.notEqual(first, second);
    assert.equal(await dlg.locator('#' + second).getAttribute('aria-selected'), 'true');
    await field.press('ArrowUp');
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'palette.png') });
    await field.press('Escape');
    await dlg.waitFor({ state: 'detached' });
  });

  await check('Ctrl+/ opens it from the text; Enter runs Horizontal rule; then it is first, marked recent', async () => {
    const host = page.locator('.di-tidy-host');
    await host.locator('.cm-content').click({ position: { x: 5, y: 5 } });
    const before = await page.evaluate(() => window.draftEditor.text);
    await page.keyboard.press('Control+/');
    await dlg.waitFor();
    await field.fill('horizontal');
    await field.press('Enter');
    await dlg.waitFor({ state: 'detached' });
    const after = await page.evaluate(() => window.draftEditor.text);
    assert.equal((after.match(/---/g) || []).length, (before.match(/---/g) || []).length + 1, 'one more ---');
    await page.keyboard.press('Control+/');
    await dlg.waitFor();
    const list = await ids();
    assert.equal(list[0], 'rule');
    assert.equal(await dlg.locator('.di-pal-item').first().locator('.di-pal-recent').textContent(), 'recent');
    await field.press('Escape');
    await page.keyboard.press('Control+z');
  });

  await check('hovering a citation chip shows its sentence above it, describing the chip', async () => {
    const chip = page.locator('.di-tidy-host .di-tidy-citation').first();
    await chip.scrollIntoViewIfNeeded();
    await chip.hover();
    const tip = page.locator('.di-tidy-host .di-tidy-tip');
    await page.waitForTimeout(150);
    assert.equal(await tip.isVisible(), false, 'not at once');
    await tip.waitFor({ state: 'visible', timeout: 2000 });
    const text = await tip.textContent();
    assert.match(text, /^Cites Bell 1992, page 94, shown as “.+”\.$/);
    assert.equal(await chip.getAttribute('aria-describedby'), await tip.getAttribute('id'));
    assert.equal(await chip.getAttribute('aria-description'), text);
    const t = await tip.boundingBox(), c = await chip.boundingBox();
    assert.ok(t.y + t.height <= c.y + 1, 'above the chip');
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'explain-chip.png') });
    await page.mouse.move(5, 5);
    await tip.waitFor({ state: 'hidden', timeout: 2000 });
  });

  await check('the cursor just before a chip shows its sentence too', async () => {
    const chip = page.locator('.di-tidy-host .di-tidy-citation').nth(1);
    await chip.scrollIntoViewIfNeeded();
    // A click on the words just before the chip puts the cursor there (a click on the chip would open its form).
    const c = await chip.boundingBox();
    await page.mouse.click(c.x - 1, c.y + c.height / 2);
    await page.mouse.move(5, 5);
    const tip = page.locator('.di-tidy-host .di-tidy-tip');
    await tip.waitFor({ state: 'visible', timeout: 2000 });
    assert.match(await tip.textContent(), /^Cites Turner 1969, after “see”/);
    await page.keyboard.press('Escape');
    await tip.waitFor({ state: 'hidden', timeout: 2000 });
  });

  await check('the view row\'s Command palette button opens it; View\'s commands are in it (Focus mode, with its icon); running one presses its button', async () => {
    await page.locator('.di-row-view button[data-cmd="palette"]').click();
    await dlg.waitFor();
    await field.fill('focus mode');
    const fm = dlg.locator('.di-pal-item[data-cmd="focus-mode"]');
    assert.equal((await ids())[0], 'focus-mode');
    assert.equal(await fm.locator('.di-pal-path').textContent(), 'View');
    await field.press('Enter');
    await dlg.waitFor({ state: 'detached' });
    assert.equal(await page.locator('.di-row-view button[data-cmd="focus-mode"]').getAttribute('aria-pressed'), 'true');
    await page.locator('.di-row-view button[data-cmd="focus-mode"]').click();
    assert.equal(await page.locator('.di-row-view button[data-cmd="focus-mode"]').getAttribute('aria-pressed'), 'false');
    for (const id of ['tidy', 'show-resolved', 'preview-comments', 'proofread', 'plain']) {
      await page.locator('.di-row-view button[data-cmd="palette"]').click();
      await dlg.waitFor();
      assert.equal(await dlg.locator(`.di-pal-item[data-cmd="${id}"]`).count(), 1, `${id} in the palette`);
      if (id === 'proofread') assert.equal(await dlg.locator('.di-pal-item[data-cmd="proofread"] .di-pal-face svg').count(), 1, 'with the same icon as its button');
      await field.press('Escape');
      await dlg.waitFor({ state: 'detached' });
    }
  });

  await check('no errors on the page', async () => { assert.deepEqual(errors, []); });
  await browser.close();
  const failed = results.filter(r => r[0] === 'FAIL').length;
  console.log(`\n${results.length - failed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
