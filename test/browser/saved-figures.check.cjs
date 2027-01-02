// A browser check of live figures whose drawings the app keeps (docs/editor.md, "Saved drawings"). Not part of `npm test`.
//   NO_OPEN=1 node scripts/serve.js 8810 &
//   BROWSER=webkit node test/browser/saved-figures.check.cjs     (chromium by default; DRAFT_URL=…; SHOTS=folder for pictures)
const pw = require('playwright');
const assert = require('node:assert/strict');
const BASE = process.env.DRAFT_URL || 'http://localhost:8810/demo/editor/', SHOTS = process.env.SHOTS || '';
(async () => {
  const browser = await pw[process.env.BROWSER || 'chromium'].launch();
  const page = await (await browser.newContext({ viewport: { width: 1400, height: 950 }, locale: 'en-US' })).newPage();
  page.setDefaultTimeout(5000);
  const results = [], errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (/Content Security Policy/i.test(m.text()) && !SHOTS) errors.push(m.text()); });
  const check = async (name, fn) => { try { await fn(); results.push('ok   ' + name); } catch (e) { results.push('FAIL ' + name + '\n     ' + String(e.stack || e).split('\n').slice(0, 6).join('\n     ')); } };
  await page.goto(BASE + '?host=saved&versions=off', { waitUntil: 'networkidle' });
  await page.evaluate(() => window.draftEditor.ready);
  const fig = id => page.locator(`.di-article figure[id="fig:${id}"]`).first();
  await fig('same').waitFor({ state: 'attached' });
  const dialog = page.locator('dialog.di-jsfig-dialog');
  const bodyText = () => page.evaluate(() => window.draftEditor.text);
  // As in Safari: no scroll anchoring, a click that doesn't move focus, and the cursor at the start of the text.
  await page.evaluate(() => {
    const st = new CSSStyleSheet(); st.replaceSync('* { overflow-anchor: none !important; }'); document.adoptedStyleSheets = [...document.adoptedStyleSheets, st];
    document.addEventListener('mousedown', e => { if (e.target.closest('.di-jsfig-saved-note button')) e.preventDefault(); }, true);
  });
  // Runs `act` from a figure's button; its figure must be where it was, at once and after, with focus still in it.
  const stays = async (id, name, act) => {
    await page.locator('.di-write .cm-content, .di-write textarea').filter({ visible: true }).first().click({ position: { x: 60, y: 20 } }); await page.waitForTimeout(600);
    const pane = f => f.evaluate(x => { const r = x.closest('.di-read'); return [x.getBoundingClientRect().top - r.getBoundingClientRect().top, r.scrollTop, r.scrollHeight - r.clientHeight]; });
    await fig(id).evaluate(x => x.scrollIntoView({ block: 'center' })); await page.waitForTimeout(400);
    const was = await pane(fig(id));
    await fig(id).getByRole('button', { name }).click(); await act();
    for (const t of [60, 500, 900]) {
      await page.waitForTimeout(t); const now = await pane(fig(id));
      // At the very foot of the article the pane can't scroll further, so what is taken out there moves it a little.
      assert.ok(Math.abs(now[0] - was[0]) <= 2 || (now[1] >= now[2] - 1 && Math.abs(now[0] - was[0]) < 60), `${id} moved: ${JSON.stringify([was, now])}`);
    }
    assert.ok(await fig(id).evaluate(x => x.contains(document.activeElement)), 'focus stays at the figure');
  };
  const shot = async n => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/saved-${n}.png` }); };
  await check('Each as the app keeps it: the same says nothing, an older one says what differs, a damaged one is not drawn', async () => {
    assert.equal(await fig('same').locator('.di-jsfig-saved svg').count(), 1); assert.equal(await fig('same').locator('.di-jsfig-saved-note').count(), 0);
    assert.match(await fig('older').locator('.di-jsfig-saved-note').textContent(), /Amplitude was 0\.4, now 0\.6/);
    assert.equal(await fig('damaged').locator('svg').count(), 0);
    assert.match(await fig('damaged').textContent(), /isn’t available: it doesn’t match its fingerprint/);
    await fig('older').scrollIntoViewIfNeeded(); await shot('preview');
  });
  await check('What the editor gives an app to keep: the saved drawing as it is, and the damaged one failed', async () => {
    const r = await page.evaluate(async () => (await window.draftEditor.figureSVGs()).filter(f => /same|older|damaged/.test(f.label)).map(f => [f.label, f.status, f.saved || null, f.params.amplitude]));
    assert.deepEqual(r, [['fig:same', 'ok', 'saved', 0.6], ['fig:older', 'ok', 'older', 0.4], ['fig:damaged', 'failed', null, 0.6]]);
  });
  await check('Compare… on an older one: both drawings to look at, Save only after choosing; Cancel changes nothing', async () => {
    const was = await bodyText();
    await fig('older').getByRole('button', { name: 'Compare…' }).click(); await dialog.waitFor();
    assert.equal(await page.evaluate(() => document.activeElement?.id), 'di-jsfig-use-saved');
    assert.match(await dialog.locator('.di-jsfig-differs').textContent(), /What differs: Amplitude was 0\.4, now 0\.6\./);
    const save = dialog.getByRole('button', { name: 'Save', exact: true });
    assert.equal(await save.getAttribute('aria-disabled'), 'true');
    const drawing = () => dialog.locator('.di-jsfig-shown').innerHTML();
    await page.waitForTimeout(300); const saved = await drawing(); assert.match(saved, /<svg/); await shot('dialog');
    await dialog.getByLabel('A new drawing').check(); await page.waitForTimeout(400);
    assert.notEqual(await drawing(), saved); assert.equal(await save.getAttribute('aria-disabled'), null);
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    assert.match(await fig('older').textContent(), /was 0\.4/); assert.equal(await bodyText(), was);
  });
  await check('Choosing the new one: the app keeps it, and the words go; the text is not changed', async () => {
    const was = await bodyText();
    await stays('older', 'Compare…', async () => {
      await dialog.getByLabel('A new drawing').check(); await dialog.getByRole('button', { name: 'Save', exact: true }).click();
    });
    assert.equal(await fig('older').locator('.di-jsfig-saved svg').count(), 1); assert.equal(await fig('older').locator('.di-jsfig-saved-note').count(), 0);
    assert.equal(await bodyText(), was);
  });
  await check('A damaged one: drawn again only when asked', async () => {
    await stays('damaged', 'Draw it again…', async () => {
      assert.match(await dialog.locator('.di-jsfig-differs').textContent(), /takes its place only if you choose it/);
      await dialog.getByLabel('A new drawing').check(); await dialog.getByRole('button', { name: 'Save', exact: true }).click();
    });
    assert.equal(await fig('damaged').locator('.di-jsfig-saved svg').count(), 1);
  });
  await check('A setting changed in the text: the saved drawing stays, and says so; not on paper', async () => {
    await page.evaluate(() => { const e = window.draftEditor; e.text = e.text.replace(/(fig:same[^}]*)amplitude:0\.6/, '$1amplitude:0.9'); });
    await page.waitForTimeout(700);
    assert.match(await fig('same').textContent(), /was 0\.6, now 0\.9/);
    await page.evaluate(() => { window.draftEditor.pageView = 'pages'; }); await page.waitForTimeout(1500);
    const sheets = await page.evaluate(() => { const r = document.querySelector('.di-pages').shadowRoot; return [r.querySelectorAll('.di-jsfig-saved svg').length, r.querySelectorAll('.di-jsfig-saved-note').length]; });
    assert.deepEqual(sheets, [3, 0]);
  });
  await check('no errors', async () => assert.deepEqual(errors, []));
  await browser.close();
  console.log(results.join('\n'));
  if (results.some(r => r.startsWith('FAIL'))) process.exit(1);
  console.log('\nall passed');
})();
