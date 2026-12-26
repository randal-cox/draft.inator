// A browser check of resizable dialogs (floating.js, resizable), in headless Chromium (not part of `npm test`, which
// runs on Node alone). Serve the repository first, then run this:
//   NO_OPEN=1 node scripts/serve.js 8869 &
//   node test/browser/resize.check.cjs      (DRAFT_URL=… for another address; SHOT=path.png for a screenshot;
//                                            ENGINE=webkit to run it in WebKit)
// It needs Playwright (require('playwright')). Every dialog the editor opens has a grip in its bottom-right corner;
// the Figure dialog, dragged by its grip, is stacked when narrow and two panels when wide (its container query follows
// its own width), its heading and buttons always in view; it opens again at the size it was left; the grip's arrow keys
// resize it and say the size; it never goes past the window or below the minimum; a double-click on the grip, or Enter,
// puts back its usual size; its right edge changes only its width; Document settings puts a tab's example above its
// settings when narrow and beside them when wide, and resized short (by its bottom edge) its body scrolls between its
// heading and its buttons; so does a dialog that scrolls as a whole (Citation), its grip staying in the corner; no
// errors.
const playwright = require('playwright');
const assert = require('node:assert/strict');

const BASE = process.env.DRAFT_URL || 'http://localhost:8869/demo/editor/';
const engine = playwright[process.env.ENGINE || 'chromium'];
let failed = 0;
async function check(name, fn) {
  try { await fn(); console.log('ok   ' + name); }
  catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + (e.stack || e).toString().split('\n').slice(0, 6).join('\n     ')); }
}
async function open(browser, query = '?versions=off&tidy=off') {
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(BASE + query, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.draftEditor);
  await page.evaluate(() => window.draftEditor.ready);
  page.errors = errors;
  return { page, context };
}
async function command(page, name, cmd, selector) {
  await page.locator('.di-source').click();
  await page.locator('.di-menubar .di-menu-button', { hasText: name }).first().click();
  await page.locator(`[data-cmd="${cmd}"]`).first().click();
  const d = page.locator(selector);
  await d.waitFor();
  await page.waitForTimeout(100);
  return d;
}
const box = d => d.evaluate(d => { const r = d.getBoundingClientRect(); return { left: Math.round(r.left), top: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height), right: Math.round(r.right), bottom: Math.round(r.bottom) }; });
// Drag from the middle of an element (or a point) by dx, dy, in steps, as a hand would.
async function drag(page, from, dx, dy) {
  const at = typeof from.x === 'number' ? from : await from.boundingBox().then(b => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 }));
  await page.mouse.move(at.x, at.y);
  await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(at.x + dx * i / 8, at.y + dy * i / 8);
  await page.mouse.up();
}
// Heading and buttons inside the dialog's box (in view, not scrolled away).
async function headAndFootInView(d) {
  return d.evaluate(d => {
    const r = d.getBoundingClientRect();
    const h = d.querySelector('.di-dlg-handle').getBoundingClientRect();
    const f = [...d.querySelectorAll('.di-actions')].at(-1).getBoundingClientRect();
    return h.top >= r.top && h.bottom <= r.bottom && f.top >= r.top && f.bottom <= r.bottom + 0.5;
  });
}
const said = page => page.evaluate(() => new Promise(ok => setTimeout(() => ok((document.querySelector('.di-editor > .di-status [role=status]') || document.querySelector('.di-editor [role=status][aria-live=polite]'))?.textContent || ''), 80)));

(async () => {
  const browser = await engine.launch();

  await check('every dialog has a grip in its bottom-right corner, a button named Resize with its keys described', async () => {
    const { page, context } = await open(browser);
    for (const [name, cmd] of [['File', 'settings'], ['Insert', 'figure'], ['Insert', 'table'], ['Insert', 'equation'], ['Insert', 'citation'], ['Insert', 'box'], ['Tools', 'count']]) {
      const d = await command(page, name, cmd, '.di-editor dialog[open]');
      const g = d.locator('.di-dlg-grip');
      assert.equal(await g.count(), 1, cmd);
      assert.equal(await g.getAttribute('aria-label'), 'Resize', cmd);
      assert.match(await page.locator('#' + await g.getAttribute('aria-describedby')).textContent(), /Arrow keys resize/, cmd);
      const [r, gr] = [await box(d), await box(g)];
      assert.ok(r.right - gr.right <= 2 && r.bottom - gr.bottom <= 2, `${cmd}: grip in the corner (${JSON.stringify([r, gr])})`);
      await page.keyboard.press('Escape');
      await page.evaluate(() => document.querySelectorAll('.di-editor dialog[open]').forEach(x => x.close()));
    }
    const find = await command(page, 'Edit', 'find', '.di-find-dialog');
    assert.equal(await find.locator('.di-dlg-grip').count(), 1, 'the Find window too');
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('Figure: dragged by its grip, stacked when narrow, two panels when wide; opens again at that size; arrow keys resize it and say so; Enter and a double-click put back its usual size', async () => {
    const { page, context } = await open(browser);
    let d = await command(page, 'Insert', 'figure', 'dialog.di-jsfig-dialog[open]');
    const usual = await box(d);
    const panels = () => d.evaluate(d => getComputedStyle(d.querySelector('.di-jsfig-side')).display === 'contents' ? 1 : 2);
    // Narrower: one column (the look on top, then the form).
    await drag(page, d.locator('.di-dlg-grip'), 600 - usual.width, -150);
    let now = await box(d);
    assert.ok(Math.abs(now.width - 600) <= 2, 'narrowed to 600: ' + now.width);
    assert.equal(now.left, usual.left, 'the top-left corner stays where it was');
    assert.equal(await panels(), 1, 'stacked when narrow');
    assert.ok(await headAndFootInView(d), 'heading and buttons in view, narrow and short');
    assert.ok(await d.locator('.di-jsfig-body').evaluate(b => b.scrollHeight > b.clientHeight), 'its body scrolls');
    // Wider: two panels.
    await drag(page, d.locator('.di-dlg-grip'), 1150 - now.width, 760 - now.height);
    now = await box(d);
    assert.ok(Math.abs(now.width - 1150) <= 2 && Math.abs(now.height - 760) <= 2, 'widened to 1150 × 760: ' + JSON.stringify(now));
    assert.equal(await panels(), 2, 'two panels when wide');
    assert.ok(await headAndFootInView(d), 'heading and buttons in view, wide');
    const shot = process.env.SHOT;
    if (shot) { const n = page.errors.length; await page.screenshot({ path: shot }); page.errors.splice(n); }   // (WebKit refuses Playwright's own screenshot style under the page's CSP)
    // Never past the window (8 pixels short of its edges).
    await drag(page, d.locator('.di-dlg-grip'), 2000, 2000);
    now = await box(d);
    assert.equal(now.right, 1400 - 8, 'stops 8 pixels short of the right edge');
    assert.equal(now.bottom, 900 - 8, 'stops 8 pixels short of the bottom');
    // Never below the minimum.
    await drag(page, d.locator('.di-dlg-grip'), -2000, -2000);
    now = await box(d);
    assert.deepEqual([now.width, now.height], [280, 160], 'the smallest size');
    await drag(page, d.locator('.di-dlg-grip'), 1100 - 280, 700 - 160);
    const left = await box(d);
    assert.deepEqual([left.width, left.height], [1100, 700]);
    await page.keyboard.press('Escape');
    await d.waitFor({ state: 'hidden' });
    // Opens again at that size and place (remembered for the session).
    d = await command(page, 'Insert', 'figure', 'dialog.di-jsfig-dialog[open]');
    now = await box(d);
    assert.deepEqual([now.left, now.top, now.width, now.height], [left.left, left.top, 1100, 700], 'opens again at the size it was left');
    assert.equal(await panels(), 2);
    assert.deepEqual(await page.evaluate(() => JSON.parse(sessionStorage.getItem('draft-inator:dialog:di-jsfig-dialog:size'))), { width: 1100, height: 700 });
    // The keyboard: the grip's arrow keys, Shift for 50 pixels; the size is said.
    await d.locator('.di-dlg-grip').focus();
    await page.keyboard.press('Shift+ArrowLeft');
    await page.keyboard.press('ArrowUp');
    now = await box(d);
    assert.deepEqual([now.width, now.height], [1050, 690], 'Shift+Left 50 narrower, Up 10 shorter');
    assert.equal(await said(page), '1050 by 690 pixels.');
    for (let i = 0; i < 6; i++) await page.keyboard.press('Shift+ArrowLeft');
    now = await box(d);
    assert.equal(await panels(), 1, 'narrowed from the keyboard, it stacks again: ' + now.width);
    // Enter on the grip: its usual size, forgotten.
    await page.keyboard.press('Enter');
    now = await box(d);
    assert.equal(now.width, usual.width, 'Enter: the usual width');
    assert.equal(await said(page), 'Usual size.');
    assert.equal(await page.evaluate(() => sessionStorage.getItem('draft-inator:dialog:di-jsfig-dialog:size')), null, 'forgotten');
    // A double-click: the same.
    await drag(page, d.locator('.di-dlg-grip'), -200, -100);
    assert.equal((await box(d)).width, usual.width - 200);
    await d.locator('.di-dlg-grip').dblclick();
    assert.equal((await box(d)).width, usual.width, 'double-click: the usual width');
    assert.equal(await page.evaluate(() => sessionStorage.getItem('draft-inator:dialog:di-jsfig-dialog:size')), null);
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('Figure: its right edge changes only its width', async () => {
    const { page, context } = await open(browser);
    const d = await command(page, 'Insert', 'figure', 'dialog.di-jsfig-dialog[open]');
    const was = await box(d);
    const edge = await d.evaluate(d => { const r = d.getBoundingClientRect(); return { x: r.right - 2, y: r.top + 300 }; });
    await drag(page, edge, -200, 40);
    const now = await box(d);
    assert.deepEqual([now.left, now.width, now.height], [was.left, was.width - 200, was.height], 'narrower by 200, as tall as before');
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('Document settings: narrowed, a tab’s example goes above its settings, widened, beside them; resized short, its heading and buttons stay while the body scrolls', async () => {
    const { page, context } = await open(browser);
    const d = await command(page, 'File', 'settings', 'dialog.di-doc-dialog[open]');
    await d.locator('.di-doc-tab', { hasText: 'Numbering' }).click();
    const beside = () => d.evaluate(d => { const a = [...d.querySelectorAll('.di-doc-sample')].find(x => x.offsetParent); return a ? getComputedStyle(a).position === 'sticky' : null; });
    const was = await box(d);
    assert.equal(await beside(), true, 'the example beside its settings at its usual size');
    await drag(page, d.locator('.di-dlg-grip'), 560 - was.width, 0);
    let now = await box(d);
    assert.ok(Math.abs(now.width - 560) <= 2, 'narrowed: ' + now.width);
    assert.equal(await beside(), false, 'narrow: the example above its settings');
    await drag(page, d.locator('.di-dlg-grip'), 1000 - now.width, 0);
    assert.equal(await beside(), true, 'wide again: beside them');
    // Its bottom edge: shorter. The body scrolls; the heading and the buttons stay, and the grip in the corner.
    now = await box(d);
    const bottom = { x: now.left + now.width / 2, y: now.bottom - 2 };
    await drag(page, bottom, 0, 360 - now.height);
    now = await box(d);
    assert.ok(Math.abs(now.height - 360) <= 2, 'shorter: ' + now.height);
    assert.ok(await headAndFootInView(d), 'heading and buttons in view');
    const panels = d.locator('.di-doc-panels');
    assert.ok(await panels.evaluate(p => p.scrollHeight > p.clientHeight), 'the body scrolls');
    await panels.evaluate(p => { p.scrollTop = 1e6; });
    assert.ok(await headAndFootInView(d), 'heading and buttons in view, scrolled to the end');
    const g = await box(d.locator('.di-dlg-grip'));
    assert.ok(now.right - g.right <= 2 && now.bottom - g.bottom <= 2, 'the grip in the corner');
    // The heading is still the title bar: the arrow keys move it, at its new size.
    await d.locator('.di-dlg-handle').focus();
    await page.keyboard.press('ArrowRight');
    const moved = await box(d);
    assert.deepEqual([moved.left, moved.width, moved.height], [now.left + 10, now.width, now.height]);
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('Citation (a dialog that scrolls as a whole): resized short, its heading, buttons, and grip stay in view however far it is scrolled', async () => {
    const { page, context } = await open(browser);
    const d = await command(page, 'Insert', 'citation', '.di-editor dialog[open]');
    await d.locator('.di-dlg-grip').focus();
    for (let i = 0; i < 12; i++) await page.keyboard.press('Shift+ArrowUp');
    const now = await box(d);
    assert.ok(now.height < 400, 'shorter: ' + now.height);
    for (const at of [0, 150, 1e6]) {
      await d.evaluate((d, y) => { d.scrollTop = y; }, at);
      await page.waitForTimeout(30);
      assert.ok(await headAndFootInView(d), 'heading and buttons in view, scrolled to ' + at);
      const g = await box(d.locator('.di-dlg-grip'));
      assert.ok(now.right - g.right <= 2 && now.bottom - g.bottom <= 2, 'the grip in the corner, scrolled to ' + at);
    }
    assert.ok(await d.evaluate(d => d.scrollTop > 0), 'it scrolled');
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await browser.close();
  process.exit(failed ? 1 : 0);
})();
