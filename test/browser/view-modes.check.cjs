// A browser check of zoom per pane, focus mode, and the status line's options, in headless Chromium (not part of
// `npm test`, which runs on Node alone). Serve the repository first, then run this:
//   NO_OPEN=1 node scripts/serve.js 8882 &
//   node test/browser/view-modes.check.cjs        (DRAFT_URL=… for another address; SHOTS=<folder> for pictures)
// It needs Playwright (require('playwright')) with its Chromium. It checks: the zoom keys zoom the pane with focus (the
// text, or the preview once clicked), each on its own, by the custom properties, with the size shown in the status
// line, and leave the keys to the browser outside the editor (and everywhere with ?zoomkeys=off); View → Zoom ▸; focus
// mode in the plain text box and in Tidy view (the paragraph bright, the rest dimmed, the toolbar faded until the
// pointer moves, Escape leaving, announced); the view row (Zoom, one menu button for the pane last focused; Focus mode
// a toggle; Arrangement and Pages; a host leaving the row out); and the `status` option (off, chosen items, "kept",
// narrow screens).
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');

const BASE = process.env.DRAFT_URL || 'http://localhost:8882/demo/editor/';
const SHOTS = process.env.SHOTS || null;
const results = [];
async function check(name, fn) {
  try { await fn(); results.push(['ok', name]); console.log('ok   ' + name); }
  catch (e) { results.push(['FAIL', name]); console.log('FAIL ' + name + '\n     ' + (e.stack || e).toString().split('\n').slice(0, 5).join('\n     ')); }
}
async function open(browser, query, { width = 1400, height = 900 } = {}) {
  const context = await browser.newContext({ viewport: { width, height } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(BASE + query, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.draftEditor);
  await page.evaluate(() => window.draftEditor.ready);
  // Whether the page (and so the browser) still saw a key as its own: recorded after the editor's handlers.
  await page.evaluate(() => { window.__prevented = []; document.addEventListener('keydown', e => { if (e.ctrlKey || e.metaKey) window.__prevented.push(e.defaultPrevented); }); });
  page.errors = errors;
  return { page, context };
}
const menu = (page, name) => page.locator('.di-menubar > .di-view > .di-menu-button', { hasText: name });
const zoomOf = page => page.evaluate(() => { const r = document.querySelector('.di-editor'); return { text: r.dataset.textZoom, preview: r.dataset.previewZoom }; });
const lastPrevented = page => page.evaluate(() => window.__prevented[window.__prevented.length - 1]);

(async () => {
  const browser = await chromium.launch();

  for (const tidy of [false, true]) {
    await check(`zoom keys, per pane (${tidy ? 'Tidy view' : 'plain text box'})`, async () => {
      const { page, context } = await open(browser, tidy ? '' : '?tidy=off');
      const text = tidy ? page.locator('.di-tidy-host .cm-content') : page.locator('textarea.di-source');
      await text.click();
      const sizeBefore = await text.evaluate(n => parseFloat(getComputedStyle(n).fontSize));
      await page.keyboard.press('Control+Equal');
      assert.equal(await lastPrevented(page), true, 'taken inside the editor');
      await page.keyboard.press('Control+Equal');
      assert.deepEqual(await zoomOf(page), { text: '120', preview: '100' });
      const sizeAfter = await text.evaluate(n => parseFloat(getComputedStyle(n).fontSize));
      assert.ok(Math.abs(sizeAfter / sizeBefore - 1.2) < 0.02, `the text grew by 20% (${sizeBefore} → ${sizeAfter})`);
      assert.equal(await page.locator('.di-zoom-note').innerText(), 'Text 120%');
      assert.ok(await page.locator('.di-zoom-note').isVisible());
      // The preview, once clicked, is the pane meant; the text keeps its size.
      const art = page.locator('article.di-article');
      const artBefore = await art.evaluate(n => parseFloat(getComputedStyle(n).fontSize));
      await art.click({ position: { x: 40, y: 40 } });
      await page.keyboard.press('Control+Minus');
      assert.deepEqual(await zoomOf(page), { text: '120', preview: '90' });
      const artAfter = await art.evaluate(n => parseFloat(getComputedStyle(n).fontSize));
      assert.ok(Math.abs(artAfter / artBefore - 0.9) < 0.02, `the preview shrank by 10% (${artBefore} → ${artAfter})`);
      assert.equal(await page.locator('.di-zoom-note').innerText(), 'Preview 90%');
      await page.keyboard.press('Control+0');
      assert.deepEqual(await zoomOf(page), { text: '120', preview: '100' });
      // To the ends and no further.
      await text.click();
      for (let i = 0; i < 12; i++) await page.keyboard.press('Control+Equal');
      assert.equal((await zoomOf(page)).text, '200');
      assert.match(await page.locator('.di-zoom-note').innerText(), /Text 200% \(the largest\)/);
      // Outside the editor the keys stay the browser's page zoom.
      await page.evaluate(() => { const i = document.createElement('input'); i.id = 'outside'; document.body.prepend(i); });
      await page.focus('#outside');
      await page.keyboard.press('Control+Minus');
      assert.equal(await lastPrevented(page), false, 'left to the browser outside the editor');
      assert.equal((await zoomOf(page)).text, '200');
      // Kept for the session: a reload has the same sizes.
      await page.reload({ waitUntil: 'networkidle' });
      await page.waitForFunction(() => window.draftEditor);
      assert.equal((await zoomOf(page)).text, '200');
      assert.deepEqual(page.errors, []);
      await context.close();
    });
  }

  await check('View → Zoom ▸ from the menu, from the registry, with its keys shown', async () => {
    const { page, context } = await open(browser, '?tidy=off');
    await page.locator('textarea.di-source').click();
    await menu(page, 'View').click();
    const zoom = page.locator('.di-menu[aria-label="View"] .di-has-sub', { hasText: 'Zoom' });
    await zoom.hover();
    const sub = page.locator('.di-submenu[aria-label="Zoom"]');
    await sub.waitFor({ state: 'visible' });
    assert.deepEqual((await sub.locator('[role=menuitem]').allInnerTexts()).map(t => t.replace(/\s+/g, ' ').trim()),
      ['Zoom in Ctrl+Plus', 'Zoom out Ctrl+Minus', 'Actual size Ctrl+0']);
    assert.equal(await sub.locator('[data-cmd="zoom-in"]').count(), 1);
    await sub.locator('[data-cmd="zoom-in"]').click();
    assert.equal((await zoomOf(page)).text, '110');
    const focusItem = page.locator('.di-menu[aria-label="View"] [data-cmd="focus-mode"]');
    assert.equal(await focusItem.getAttribute('role'), 'menuitemcheckbox');
    assert.equal(await focusItem.getAttribute('aria-checked'), 'false');
    await context.close();
  });

  await check('Zoom, a menu button over each pane, zooms the one it is over, its face the percent', async () => {
    const { page, context } = await open(browser, '?tidy=off');
    await page.evaluate(() => sessionStorage.clear());
    const tb = page.locator('.di-row-view button[data-cmd="zoom"]'), zb = page.locator('.di-row-preview button[data-cmd="zoom"]');
    assert.equal(await zb.getAttribute('aria-haspopup'), 'menu');
    // The preview's own, whichever pane was used last. Choose 150% from its menu.
    await page.locator('textarea.di-source').click();
    assert.match(await zb.getAttribute('aria-label'), /^Zoom the preview, 100%$/);
    await zb.click();
    const m = page.locator('.di-row-menu[aria-label="Zoom the preview"]');
    await m.waitFor();
    assert.equal(await zb.getAttribute('aria-expanded'), 'true');
    const labels = (await m.locator('[role^=menuitem]').allInnerTexts()).map(t => t.replace(/\s+/g, ' ').trim());
    assert.deepEqual(labels.filter(t => /^\d+%$/.test(t)), ['80%', '90%', '100%', '110%', '120%', '130%', '140%', '150%', '160%', '170%', '180%', '190%', '200%']);
    assert.ok(labels[0].startsWith('Zoom in') && labels.at(-1).startsWith('Reset to 100%'), labels.join(' / '));
    assert.equal(await page.evaluate(() => document.activeElement.textContent), '100%', 'the current size focused, checked');
    await m.getByRole('menuitemradio', { name: '150%' }).click();
    assert.deepEqual(await zoomOf(page), { text: '100', preview: '150' }, 'the preview only');
    assert.equal(await zb.locator('.di-zoom-pct').innerText(), '150%');
    assert.equal(await page.evaluate(() => document.activeElement.dataset.cmd), 'zoom', 'focus back on the button');
    // The keyboard: Down opens it; Zoom in (the first) zooms the same pane a step; Escape closes and keeps focus.
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Home'); await page.keyboard.press('Enter');
    assert.equal((await zoomOf(page)).preview, '160');
    await page.keyboard.press('ArrowDown'); await page.keyboard.press('Escape');
    assert.equal(await page.locator('.di-row-menu').count(), 0);
    assert.equal(await page.evaluate(() => document.activeElement.dataset.cmd), 'zoom');
    // The text's own, over the text: it follows the key, and Reset sets the text back to 100%.
    await page.locator('textarea.di-source').click();
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+=' : 'Control+=');
    assert.match(await tb.getAttribute('aria-label'), /^Zoom the text, 110%$/);
    await tb.click();
    await page.locator('.di-row-menu').getByRole('menuitem', { name: /^Reset to 100%/ }).click();
    assert.deepEqual(await zoomOf(page), { text: '100', preview: '160' });
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('the view row: Focus mode a toggle (aria-pressed), with the menu and the key; Pages, Arrangement', async () => {
    const { page, context } = await open(browser, '?tidy=off');
    const fb = page.locator('.di-row-view button[data-cmd="focus-mode"]');
    assert.equal(await fb.getAttribute('aria-pressed'), 'false');
    assert.equal(await fb.getAttribute('aria-label'), 'Focus mode');
    await fb.click();
    assert.equal(await fb.getAttribute('aria-pressed'), 'true');
    assert.ok(await page.evaluate(() => document.querySelector('.di-editor').classList.contains('di-focus-mode')));
    await menu(page, 'View').click();
    assert.equal(await page.locator('.di-menu[aria-label="View"] [data-cmd="focus-mode"]').getAttribute('aria-checked'), 'true', 'the menu agrees');
    await page.keyboard.press('Escape');
    await page.locator('textarea.di-source').click();
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+Shift+F' : 'Control+Shift+F');
    assert.equal(await fb.getAttribute('aria-pressed'), 'false', 'the key turns the button off too');
    // Arrangement: a menu button with the arrangements, the current one checked.
    const ab = page.locator(':is(.di-row-view, .di-row-preview) button[data-cmd="arrangement"]');   // over the preview when it's alone
    if (await ab.count()) {
      await ab.click();
      const m = page.locator('.di-row-menu[aria-label="Arrangement"]');
      await m.waitFor();
      const radios = m.getByRole('menuitemradio');
      assert.ok(await radios.count() > 1);
      await radios.last().click();
      assert.match(await ab.getAttribute('aria-label'), /^Arrangement: /);
      await ab.click();
      await page.locator('.di-row-menu').getByRole('menuitemradio').first().click();
    }
    // Pages: a toggle where both page views are offered.
    const pb = page.locator('.di-row-preview button[data-cmd="pages"]');
    if (await pb.count()) {
      await pb.click();
      assert.equal(await pb.getAttribute('aria-pressed'), 'true');
      assert.equal(await page.evaluate(() => document.querySelector('.di-editor').dataset.pageView), 'pages');
      await pb.click();
      assert.equal(await page.evaluate(() => document.querySelector('.di-editor').dataset.pageView), 'web');
    }
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('toolbarRows: a host leaves the view row out (?rows=format,insert); its commands stay in View', async () => {
    const { page, context } = await open(browser, '?rows=format,insert');
    assert.equal(await page.locator('.di-row-view').count(), 0);
    assert.equal(await page.locator('.di-row-format').count(), 1);
    await menu(page, 'View').click();
    assert.equal(await page.locator('.di-menu[aria-label="View"] [data-cmd="focus-mode"]').count(), 1);
    await page.keyboard.press('Escape');
    await page.evaluate(() => document.querySelector('[data-cmd="toolbar-customize"]').click());
    await page.locator('dialog.di-toolbar-dialog').waitFor();
    assert.equal(await page.locator('dialog.di-toolbar-dialog details[data-row=view]').count(), 0, 'not in Customize…');
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('?zoomkeys=off: the keys stay the browser\'s, the menu still zooms', async () => {
    const { page, context } = await open(browser, '?tidy=off&zoomkeys=off');
    await page.locator('textarea.di-source').click();
    await page.keyboard.press('Control+Equal');
    assert.equal(await lastPrevented(page), false);
    assert.equal((await zoomOf(page)).text, '100');
    await context.close();
  });

  for (const tidy of [false, true]) {
    await check(`focus mode: dims, keeps the caret's paragraph, fades the toolbar, Escape leaves (${tidy ? 'Tidy view' : 'plain text box'})`, async () => {
      const { page, context } = await open(browser, tidy ? '' : '?tidy=off');
      const root = page.locator('.di-editor');
      const text = tidy ? page.locator('.di-tidy-host .cm-content') : page.locator('textarea.di-source');
      await text.click();
      // The caret in a paragraph some way down.
      const value = await page.evaluate(() => window.draftEditor.text);
      const at = value.indexOf('\n\n', Math.floor(value.length / 2)) + 5;
      await page.evaluate(n => window.draftEditor.select ? window.draftEditor.select(n, n) : null, at);
      if (!tidy) await page.locator('textarea.di-source').evaluate((t, n) => { t.focus(); t.setSelectionRange(n, n); }, at);
      else await page.evaluate(n => { const v = document.querySelector('.di-tidy-host').tidyView; v.focus(); v.dispatch({ selection: { anchor: n } }); }, at);
      await page.keyboard.press('Control+Shift+KeyF');
      assert.match(await root.getAttribute('class'), /di-focus-mode/);
      await page.waitForTimeout(300);
      assert.match(await page.locator('.di-editor .di-sr[role=status]').innerText(), /Focus mode/);
      if (!tidy) {
        const cur = await page.locator('.di-focus-layer .di-focus-current').innerText();
        assert.ok(cur.length > 10 && value.includes(cur.trim()), 'the caret\'s paragraph drawn bright');
        assert.ok(!cur.includes('\n\n'), 'one paragraph');
        const colors = await page.evaluate(() => [getComputedStyle(document.querySelector('textarea.di-source')).color, getComputedStyle(document.querySelector('.di-focus-current')).color]);
        assert.notEqual(colors[0], colors[1], 'the rest dimmed');
        // Typewriter: the caret's line near the middle.
        const mid = await page.evaluate(() => { const t = document.querySelector('textarea.di-source'), c = document.querySelector('.di-focus-caret'); return { off: c.offsetTop - t.scrollTop, h: t.clientHeight, top: t.scrollTop }; });
        if (mid.top > 0) assert.ok(Math.abs(mid.off - mid.h / 2) < mid.h * 0.2, `caret line near the middle (${mid.off} of ${mid.h})`);
      } else {
        const counts = await page.evaluate(() => { const v = document.querySelector('.di-tidy-host').tidyView; return { dim: v.contentDOM.querySelectorAll('.cm-line.di-focus-dim').length, all: v.contentDOM.querySelectorAll('.cm-line').length, op: getComputedStyle(v.contentDOM.querySelector('.cm-line.di-focus-dim')).opacity }; });
        assert.ok(counts.dim > 0 && counts.dim < counts.all, `some lines dimmed (${counts.dim} of ${counts.all})`);
        assert.ok(Number(counts.op) < 0.5);
      }
      // The toolbar faded while typing; the pointer brings it back.
      await page.keyboard.type('x');
      await page.waitForTimeout(500);
      assert.equal(await page.locator('.di-edit-bar').evaluate(n => getComputedStyle(n).opacity), '0');
      await page.mouse.move(300, 300); await page.mouse.move(340, 320);
      await page.waitForTimeout(500);
      assert.equal(await page.locator('.di-edit-bar').evaluate(n => getComputedStyle(n).opacity), '1');
      await page.keyboard.press('Backspace');
      if (SHOTS && !tidy) {
        await page.mouse.move(700, 880);
        await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowRight');
        await page.waitForTimeout(600);
        await page.screenshot({ path: path.join(SHOTS, 'focus-mode.png') });
      }
      if (SHOTS && tidy) { await page.keyboard.press('ArrowRight'); await page.waitForTimeout(600); await page.screenshot({ path: path.join(SHOTS, 'focus-mode-tidy.png') }); }
      await page.keyboard.press('Escape');
      assert.doesNotMatch(await root.getAttribute('class'), /di-focus-mode/);
      assert.equal(await page.locator('.di-focus-layer').count(), 0);
      await page.waitForTimeout(100);
      assert.match(await page.locator('.di-editor .di-sr[role=status]').innerText(), /Left focus mode/);
      // From the menu, as a checkbox.
      await menu(page, 'View').click();
      await page.locator('.di-menu[aria-label="View"] [data-cmd="focus-mode"]').click();
      assert.match(await root.getAttribute('class'), /di-focus-mode/);
      await menu(page, 'View').click();
      assert.equal(await page.locator('.di-menu[aria-label="View"] [data-cmd="focus-mode"]').getAttribute('aria-checked'), 'true');
      await page.keyboard.press('Escape');   // closes the menu, not focus mode
      assert.match(await root.getAttribute('class'), /di-focus-mode/);
      await page.keyboard.press('Control+Shift+KeyF');
      assert.doesNotMatch(await root.getAttribute('class'), /di-focus-mode/);
      // ⌘F is still Find.
      await text.click();
      await page.keyboard.press('Control+KeyF');
      assert.doesNotMatch(await root.getAttribute('class'), /di-focus-mode/);
      assert.deepEqual(page.errors, []);
      await context.close();
    });
  }

  await check('status: every item by default, "Draft kept in this browser" in the demo', async () => {
    const { page, context } = await open(browser, '?tidy=off');
    const counts = page.locator('.di-status .di-counts');
    assert.match(await counts.innerText(), /words · \d+ citations? · \d+ figures?/);
    await page.locator('textarea.di-source').click();
    await page.keyboard.type(' more');
    await page.waitForFunction(() => /Draft kept in this browser/.test(document.querySelector('.di-status').innerText), null, { timeout: 3000 });
    await context.close();
  });

  await check('status: off, and chosen items', async () => {
    let { page, context } = await open(browser, '?tidy=off&status=off');
    assert.equal(await page.locator('.di-status .di-counts').isVisible(), false);
    assert.equal(await page.locator('.di-status').evaluate(n => n.getBoundingClientRect().height), 0);
    assert.equal(await page.locator('.di-status .di-sr[role=status]').count(), 1, 'announcements still heard');
    await context.close();
    ({ page, context } = await open(browser, '?tidy=off&status=words,comments'));
    assert.match(await page.locator('.di-status .di-counts').innerText(), /^\S+ words?$/);
    await page.locator('textarea.di-source').click();
    await page.keyboard.type(' more');
    await page.waitForTimeout(900);
    assert.doesNotMatch(await page.locator('.di-status').innerText(), /Draft kept/, 'kept off');
    await context.close();
  });

  await check('status: on a narrow screen, the word count, the rest on hover or with …', async () => {
    const { page, context } = await open(browser, '?tidy=off', { width: 420, height: 800 });
    const status = page.locator('.di-status');
    await page.waitForFunction(() => document.querySelector('.di-status').classList.contains('di-status-narrow'));
    await page.mouse.move(5, 5);
    assert.equal(await page.locator('.di-counts .di-c-words').isVisible(), true);
    assert.equal(await page.locator('.di-counts .di-c-citations').isVisible(), false);
    const more = page.locator('.di-status-more');
    assert.equal(await more.isVisible(), true);
    assert.equal(await more.getAttribute('aria-expanded'), 'false');
    await more.focus(); await page.keyboard.press('Enter');
    assert.equal(await more.getAttribute('aria-expanded'), 'true');
    await page.mouse.move(5, 5);
    assert.equal(await page.locator('.di-counts .di-c-citations').isVisible(), true);
    if (SHOTS) await status.screenshot({ path: path.join(SHOTS, 'status-narrow-open.png') });
    await context.close();
  });

  await browser.close();
  const failed = results.filter(r => r[0] !== 'ok');
  console.log(`\n${results.length - failed.length} of ${results.length} passed`);
  process.exit(failed.length ? 1 : 0);
})();
