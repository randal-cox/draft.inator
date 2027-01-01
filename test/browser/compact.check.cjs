// A browser check of `head: 'menus'`, `detailsTitle: false`, and a renderer's `saved: true` (not part of `npm test`).
//   NO_OPEN=1 node scripts/serve.js 8932 &
//   DRAFT_URL=http://localhost:8932/demo/editor/ node test/browser/compact.check.cjs [webkit]
const pw = require('playwright');
const assert = require('node:assert/strict');
const BASE = process.env.DRAFT_URL || 'http://localhost:8932/demo/editor/';
const results = [];
async function check(name, fn) {
  try { await fn(); results.push(1); console.log('ok   ' + name); }
  catch (e) { results.push(0); console.log('FAIL ' + name + '\n     ' + (e.stack || e).toString().split('\n').slice(0, 7).join('\n     ')); }
}
(async () => {
  const browser = await pw[process.argv[2] || 'chromium'].launch();
  async function open(query, width = 1280) {
    const context = await browser.newContext({ viewport: { width, height: 850 } }), page = await context.newPage();
    page.errors = []; page.setDefaultTimeout(6000); page.on('pageerror', e => { if (!/^ResizeObserver loop/.test(e.message)) page.errors.push(e.message); });
    page.on('console', m => { if (m.type() === 'error' && !/favicon/.test(m.location().url)) page.errors.push(m.text() + ' ' + m.location().url); });
    await page.goto(BASE + query, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.draftEditor); await page.evaluate(() => window.draftEditor.ready);
    return { page, context };
  }
  const Q = '?sample=details&host=compact&tidy=off';
  const where = page => page.evaluate(() => {
    const r = e => { const b = e.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom, w: b.width }; };
    const save = [...document.querySelectorAll('.di-head button')].find(b => b.textContent === 'Save'), menus = [...document.querySelectorAll('.di-menu-button')];
    return { save: r(save), last: r(menus.at(-1)), title: !!document.querySelector('.di-title, .di-label'), heads: document.querySelectorAll('.di-head').length, page: document.documentElement.scrollWidth, w: innerWidth };
  });
  await check('Save is at the right of the menus, on their row, and there is no title strip', async () => {
    const { page, context } = await open(Q);
    const p = await where(page);
    assert.equal(p.title, false); assert.equal(p.heads, 1);
    assert.ok(p.save.left > p.last.right && p.save.top < p.last.bottom && p.save.bottom > p.last.top, 'the same row: ' + JSON.stringify(p));
    assert.ok(p.save.right > p.w - 40, 'at the right');
    assert.equal(await page.locator('[role=menubar] .di-head').count(), 0, 'not inside the menubar, whose children are menus');
    assert.deepEqual(page.errors, []);
    await context.close();
  });
  for (const width of [354, 482, 768]) await check(`${width}px: Save is in view, and nothing is too wide`, async () => {
    const { page, context } = await open(Q, width);
    const p = await where(page);
    assert.ok(p.save.left >= 0 && p.save.right <= width && p.page <= width, JSON.stringify(p));
    await context.close();
  });
  await check('the button, File → Save, and the key all save; typing goes on after the button', async () => {
    const { page, context } = await open(Q);
    const said = () => page.evaluate(() => document.querySelector('.di-status').innerText);
    const type = async w => { await page.locator('.di-source').click(); await page.keyboard.press('End'); await page.keyboard.type(w); };
    await type(' One.');
    await page.locator('.di-head').getByRole('button', { name: 'Save' }).click();
    await page.waitForFunction(() => /Saved/.test(document.querySelector('.di-status').innerText));
    assert.equal(await page.evaluate(() => document.activeElement.className.includes('di-source')), true, 'the focus stays in the text');
    await type(' Two.');
    await page.keyboard.press('ControlOrMeta+s');
    await page.waitForFunction(() => /Saved/.test(document.querySelector('.di-status').innerText));
    await type(' Three.');
    await page.getByRole('menuitem', { name: 'File', exact: true }).click();
    await page.locator('.di-menubar .di-menu:not([hidden]) [data-cmd=save]').click();
    await page.waitForFunction(() => /Saved/.test(document.querySelector('.di-status').innerText));
    assert.match(await said(), /Saved/);
    await context.close();
  });
  await check('a failed save is said under the buttons, and focus mode does not hide it', async () => {
    const { page, context } = await open('?host=compact&tidy=off');
    const r = await page.evaluate(async () => {
      const e = document.querySelector('.di-save-error'); e.textContent = 'Not saved: the demo says so. Your text is kept.';
      const a = e.getBoundingClientRect(), s = [...document.querySelectorAll('.di-head button')].find(b => b.textContent === 'Save').getBoundingClientRect();
      document.querySelector('.di-editor').classList.add('di-focus-mode'); document.activeElement.blur();
      await new Promise(r => setTimeout(r, 700));
      const shown = getComputedStyle(document.querySelector('.di-toolbars')).opacity; e.textContent = '';
      await new Promise(r => setTimeout(r, 700));
      return { under: a.top >= s.bottom - 1, w: a.width, shown, faded: getComputedStyle(document.querySelector('.di-toolbars')).opacity };
    });
    assert.ok(r.under && r.w > 300, JSON.stringify(r)); assert.equal(r.shown, '1'); assert.equal(r.faded, '0');
    await context.close();
  });
  await check('the closed Details line has no title; the Title field does; without the option it has both', async () => {
    const a = await open(Q), b = await open('?sample=details&tidy=off');
    const peek = p => p.evaluate(() => [document.querySelector('.di-details-peek').textContent, document.querySelector('.di-details-body input').value]);
    const [x, title] = await peek(a.page), [y] = await peek(b.page);
    assert.ok(title && !x.includes(title) && x.length > 3, x); assert.ok(y.includes(title) && y.endsWith(x), y);
    assert.equal(await b.page.locator('.di-head .di-title').count(), 1, 'the strip is there by default');
    await a.context.close(); await b.context.close();
  });
  await check('a saved figure: its chip, its hover words, and its dialog say Saved; a live one still says Live', async () => {
    const { page, context } = await open('?host=compact');
    const chips = await page.evaluate(async () => {
      const ed = window.draftEditor; ed.text = '{figure js:saved-wave | label:fig:saved | alt:"A wave." | caption:"Kept."}\n\n' + '{figure js:wave | label:fig:wave | alt:"A wave." | caption:"Live."}\n';
      await new Promise(r => setTimeout(r, 900)); return [...document.querySelector('.di-tidy-host').shadowRoot.querySelectorAll('.di-tidy-figure')].map(e => {
        const box = e.querySelector('.di-card-thumb').getBoundingClientRect(), svg = e.querySelector('.di-card-thumb svg'), r = svg?.getBoundingClientRect();
        return [e.querySelector('.di-card-kind').textContent, e.querySelector('.di-card-path').textContent, /^(Saved|Live)$/.test(e.querySelector('.di-card-thumb').textContent),
          !!svg && r.width > 30 && r.left >= box.left && r.right <= box.right && r.top >= box.top && r.bottom <= box.bottom && !!svg.getAttribute('viewBox')];
      });
    });
    assert.deepEqual(chips, [['Saved', 'Wave, as saved on 3 March', false, true], ['Live', 'js:wave', false, true]], 'each box shows its own figure, whole, with the word beside the number');
    assert.equal(await page.locator('.di-tidy-figure').first().getAttribute('data-explain'), 'Figure 1 (saved: Wave, as saved on 3 March).');
    await page.locator('.di-tidy-figure').first().click();
    const d = page.locator('dialog.di-jsfig-dialog[open]'); await d.waitFor();
    await page.waitForFunction(() => /as it was saved/.test(document.querySelector('.di-jsfig-status').textContent));
    assert.equal(await d.locator('h2').innerText(), 'Edit saved figure: Wave, as saved on 3 March');
    assert.equal(await d.locator('.di-jsfig-settings').isVisible(), false);
    const before = await page.evaluate(() => window.draftEditor.text);
    await d.locator('.di-jsfig-describe textarea').nth(1).fill('Kept, and captioned.');
    await d.getByRole('button', { name: 'Save' }).click();
    assert.equal(await page.evaluate(() => window.draftEditor.text), before.replace('"Kept."', '"Kept, and captioned."'), 'only the caption changed');
    await page.locator('.di-tidy-figure').nth(1).click(); await d.waitFor();
    assert.match(await d.locator('h2').innerText(), /^Edit live figure/); assert.equal(await d.locator('.di-jsfig-settings').isVisible(), true);
    await d.getByRole('button', { name: 'Cancel' }).click();
    // Choosing in a new figure: the settings come and go with the choice.
    await page.evaluate(() => { window.draftEditor.text = ''; sessionStorage.clear(); });
    await page.getByRole('menuitem', { name: 'Insert', exact: true }).click(); await page.locator('.di-menubar .di-menu:not([hidden]) [data-cmd=figure]').click(); await d.waitFor();
    await d.locator('label[for=di-jsfig-kind-live]').click();
    const pick = d.locator('#di-jsfig-renderer');
    assert.deepEqual(await pick.locator('option').allTextContents(), ['Wave (js:wave)', 'Wave, as saved on 3 March (saved)']);
    await pick.selectOption('saved-wave'); assert.equal(await d.locator('.di-jsfig-settings').isVisible(), false);
    await pick.selectOption('wave'); assert.equal(await d.locator('.di-jsfig-settings').isVisible(), true);
    await context.close();
  });
  await check('the small picture follows the settings, says why when there is none, and typing is not disturbed', async () => {
    const { page, context } = await open('?host=compact');
    const set = text => page.evaluate(async text => { window.draftEditor.text = text; await new Promise(r => setTimeout(r, 900)); }, text);
    const thumb = () => page.evaluate(() => document.querySelector('.di-tidy-host').shadowRoot.querySelector('.di-tidy-figure .di-card-thumb').innerHTML);
    await set('{figure js:wave | alt:"A wave." | frequency:2}\n\nWords.\n'); const two = await thumb();
    await set('{figure js:wave | alt:"A wave." | frequency:5}\n\nWords.\n'); const five = await thumb();
    assert.match(two, /<svg/); assert.match(five, /<svg/); assert.notEqual(two, five);
    await set('{figure js:wave | alt:"A wave." | frequency:99}\n\nWords.\n'); assert.equal(await thumb(), 'Needs a fix');
    await set('{figure js:nobody | alt:"A wave."}\n\nWords.\n'); assert.equal(await thumb(), 'Not on this page');
    await set('{figure js:wave | alt:"A wave." | frequency:3}\n\nWords.\n');
    await page.locator('.di-tidy-host .cm-line', { hasText: 'Words.' }).click(); await page.keyboard.press('End'); await page.keyboard.type(' More words, typed at once.', { delay: 15 });
    await page.waitForTimeout(500);
    assert.ok((await page.evaluate(() => window.draftEditor.text)).includes('Words. More words, typed at once.'));
    assert.match(await thumb(), /<svg/); assert.deepEqual(page.errors, []);
    await context.close();
  });
  await browser.close();
  console.log(`\n${results.filter(Boolean).length} of ${results.length} ok`);
  process.exit(results.every(Boolean) ? 0 : 1);
})();
