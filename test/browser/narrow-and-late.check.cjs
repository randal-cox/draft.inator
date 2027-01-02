// A browser check of two defects docs.inator reported (its 0020 and 0021), in Chromium and WebKit (not part of `npm test`).
// Serve the repository first, then run this:
//   NO_OPEN=1 node scripts/serve.js 8931 &
//   DRAFT_URL=http://localhost:8931/demo/editor/ node test/browser/narrow-and-late.check.cjs [webkit]
// Words typed just before Accept are never lost: the merge is made again with them in it, and a second Accept keeps
// both sides; decisions on conflicts are kept; Undo and Leave still work. And every menu and submenu opens inside a narrow window or frame,
// stays inside as the window narrows, and is still worked from the keyboard.
const pw = require('playwright');
const assert = require('node:assert/strict');
const BASE = process.env.DRAFT_URL || 'http://localhost:8931/demo/editor/';
const results = [];
async function check(name, fn) {
  try { await fn(); results.push(['ok', name]); console.log('ok   ' + name); }
  catch (e) { results.push(['FAIL', name]); console.log('FAIL ' + name + '\n     ' + (e.stack || e).toString().split('\n').slice(0, 6).join('\n     ')); }
}
(async () => {
  const browser = await pw[process.argv[2] || 'chromium'].launch();
  async function open(query, width) {
    const context = await browser.newContext({ viewport: { width, height: 820 } }), page = await context.newPage();
    page.errors = [];
    // WebKit's ResizeObserver notice is not a fault: it says sizes settle a frame later.
    page.on('pageerror', e => { if (!/^ResizeObserver loop/.test(e.message)) page.errors.push(e.message); });
    await page.goto(BASE + query, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.draftEditor);
    await page.evaluate(() => window.draftEditor.ready);
    return { page, context };
  }
  // Typing, then Accept `wait` ms later, all in the page so the two are as close as they are for a fast writer.
  const late = (page, words, wait) => page.evaluate(async ([words, wait]) => {
    const s = document.querySelector('.di-source');
    s.setRangeText(words, 0, 0, 'end'); s.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' }));
    if (wait) await new Promise(r => setTimeout(r, wait));
    document.querySelector('.di-m-foot .di-primary').click();
    await new Promise(r => setTimeout(r, 60));
    return { open: window.draftEditor.text.includes('Theirs here.') === false, text: window.draftEditor.text, said: document.querySelector('.di-merge').innerText };
  }, [words, wait]);
  const start = (page, conflict) => page.evaluate(conflict => {
    const ed = window.draftEditor, base = ed.text;
    const line = base.split('\n').find(l => /^[A-Z].{60,}/.test(l));
    if (conflict) ed.text = base.replace(line, 'Mine now. ' + line);
    window.result = null;
    ed.openMerge({ base, theirs: (conflict ? base.replace(line, 'Theirs now. ' + line) : base) + '\n\nTheirs here.\n', label: 'theirs' }).then(r => { window.result = r; });
  }, conflict);
  const accept = page => page.locator('.di-m-foot .di-primary').click();

  for (const width of [390, 1280]) for (const wait of [0, 35]) {
    await check(`${width}px, Accept ${wait} ms after typing: not lost, and a second Accept keeps both`, async () => {
      const { page, context } = await open('?host=seams&tidy=off', width);
      await start(page, false);
      const r = await late(page, 'Typed late.\n\n', wait);
      assert.ok(r.text.includes('Typed late.') && r.open, 'the typed words are there, and nothing was accepted yet');
      assert.match(r.said, /merged again/);
      assert.equal(await page.evaluate(() => window.result), null, 'the host has not been told it was accepted');
      await accept(page);
      await page.waitForFunction(() => window.result);
      const got = await page.evaluate(() => [window.result.accepted, window.result.text, window.draftEditor.text]);
      assert.equal(got[0], true);
      for (const t of got.slice(1)) assert.ok(t.includes('Typed late.') && t.includes('Theirs here.'), 'both sides kept');
      assert.deepEqual(page.errors, []);
      await context.close();
    });
  }
  await check('a decided conflict stays decided when it is merged again; two quick Accepts are safe; Undo works', async () => {
    const { page, context } = await open('?host=seams&tidy=off', 1280);
    await start(page, true);
    assert.equal(await page.locator('.di-m-foot .di-primary').isDisabled(), true, 'a conflict to decide');
    await page.locator('.di-m-conflict').first().getByRole('button', { name: /Keep both/ }).click();
    await page.waitForFunction(() => !document.querySelector('.di-m-foot .di-primary').disabled);
    await late(page, 'Typed late.\n\n', 0);
    assert.equal(await page.locator('.di-m-foot .di-primary').isDisabled(), false, 'still decided');
    const before = await page.evaluate(() => window.draftEditor.text);
    await page.evaluate(() => { const b = document.querySelector('.di-m-foot .di-primary'); b.click(); b.click(); });
    await page.waitForFunction(() => window.result);
    const text = await page.evaluate(() => window.draftEditor.text);
    for (const w of ['Typed late.', 'Mine now.', 'Theirs now.', 'Theirs here.']) assert.equal(text.split(w).length, 2, w + ' once');
    await page.evaluate(() => window.draftEditor.undo?.());
    if (await page.evaluate(() => typeof window.draftEditor.undo === 'function')) assert.equal(await page.evaluate(() => window.draftEditor.text), before);
    await context.close();
  });
  await check('leaving the merge straight after typing keeps the typed words', async () => {
    const { page, context } = await open('?host=seams&tidy=off', 1280);
    await start(page, false);
    await late(page, 'Typed late.\n\n', 0);
    await page.evaluate(() => [...document.querySelectorAll('.di-merge button')].find(b => /Leave/.test(b.textContent)).click());
    await page.waitForFunction(() => window.result);
    const r = await page.evaluate(() => [window.result.accepted, window.draftEditor.text]);
    assert.equal(r[0], false); assert.ok(r[1].includes('Typed late.') && !r[1].includes('Theirs here.'));
    await context.close();
  });

  const shown = page => page.evaluate(() => [...document.querySelectorAll('.di-menubar .di-menu')].filter(m => m.offsetWidth).map(m => { const r = m.getBoundingClientRect(); return { name: m.getAttribute('aria-label'), left: Math.round(r.left), right: Math.round(r.right), w: innerWidth }; }));
  const inside = (list, where) => { assert.ok(list.length, where + ': a menu is open'); for (const m of list) assert.ok(m.left >= 0 && m.right <= m.w, `${where}: ${JSON.stringify(m)}`); };
  for (const width of [354, 482, 700, 900]) await check(`${width}px: every menu and submenu opens inside the window`, async () => {
    const { page, context } = await open('?tidy=off', width);
    for (const b of await page.locator('.di-menubar > .di-view > .di-menu-button').all()) {
      if (!await b.isVisible()) continue;
      await b.click();
      inside(await shown(page), await b.innerText());
      for (const item of await page.locator('.di-menubar .di-view > .di-menu:not([hidden]) > .di-subwrap > [role^=menuitem]').all()) {
        if (!await item.isVisible() || await item.isDisabled()) continue;
        await item.focus(); await page.keyboard.press('ArrowRight');
        inside(await shown(page), await b.innerText() + ' ▸ ' + await item.innerText());
        await page.keyboard.press('ArrowLeft');
      }
      await page.keyboard.press('Escape');
      assert.equal(await page.evaluate(() => document.activeElement.className), 'di-menu-button', 'Escape goes back to the menu’s name');
    }
    await context.close();
  });
  await check('an open menu stays inside as the window narrows, and goes back when it widens', async () => {
    const { page, context } = await open('?tidy=off', 1000);
    const tools = page.locator('.di-menubar > .di-view > .di-menu-button', { hasText: 'Tools' });
    await tools.click(); await page.keyboard.press('End');
    const last = await page.evaluate(() => document.activeElement.textContent), was = (await shown(page))[0].left;
    await page.setViewportSize({ width: 390, height: 820 }); await page.waitForTimeout(150);
    inside(await shown(page), 'narrowed');
    assert.equal(await page.evaluate(() => document.activeElement.textContent), last, 'the same item has the focus');
    await page.setViewportSize({ width: 1000, height: 820 }); await page.waitForTimeout(150);
    assert.equal((await shown(page))[0].left, was);
    await context.close();
  });
  await browser.close();
  const bad = results.filter(r => r[0] !== 'ok').length;
  console.log(`\n${results.length - bad} of ${results.length} ok`);
  process.exit(bad ? 1 : 0);
})();
