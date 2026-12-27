// A browser check of the text pane's focus ring, in headless Chromium (not part of `npm test`, which runs on Node
// alone). Serve the repository first, then run this:
//   NO_OPEN=1 node scripts/serve.js 8810 &
//   node test/browser/focus-ring.check.cjs       (DRAFT_URL=… for another address)
// It needs Playwright (require('playwright')) with its Chromium. In Tidy view and in the plain text box, File → Start
// again and opening a menu with the mouse never show the ring, sampled every frame (Randal, 24 Dec 2026: Start again
// "briefly highlights the editor window … then went away"), while the keyboard still shows it. And a dialog's buttons:
// Revert's confirm, opened with the mouse, shows no ring on Cancel, which has the focus (Randal, 26 Dec 2026, Safari:
// a doubled ring outside the border); opened from the keyboard, one ring lying over the border (offset -1px).
// Then (Randal, 26 Dec 2026, Safari: a thick blue border round the whole text pane), after keys were used: none of
// the mouse's ways back to the text brings it (a dialog's Cancel, after moving and resizing it; the context menu closed
// by a click outside or by an item, Insert ▸ Break ▸ too; the Find window closed; a chip dragged, or clicked and its
// dialog canceled; a comment's thread closed; View → Arrangement; the arrangement keys and a click; a click in Pages);
// a click in the text takes off a ring the keyboard put there; and leaving the window with a key (⌘Tab, ⌘⇧4) and
// coming back doesn't bring it. File → Open…'s Bring in dialog (a Word file from Google Docs, or Markdown) shares the
// dialogs' buttons' rule. The Access passage dialog's checkboxes and radios (Randal, 27 Dec 2026, on #134: a square
// ring round a checkbox after a mouse click): none after the mouse, the control's own from the keyboard (WebKit showed
// the square one). ENGINE=webkit runs it in WebKit.
const playwright = require('playwright');
const engine = playwright[process.env.ENGINE || process.env.BROWSER || 'chromium'];
const assert = require('node:assert/strict');

const BASE = process.env.DRAFT_URL || 'http://localhost:8810/demo/editor/';
const results = [];
async function check(name, fn) {
  try { await fn(); results.push(['ok', name]); console.log('ok   ' + name); }
  catch (e) { results.push(['FAIL', name]); console.log('FAIL ' + name + '\n     ' + (e.stack || e).toString().split('\n').slice(0, 4).join('\n     ')); }
}
async function open(browser, query) {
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
// The text pane: Tidy view's editor inside its shadow root, or the text box.
const PANE = "document.querySelector('.di-tidy-host')?.shadowRoot.querySelector('.cm-editor') || document.querySelector('.di-source')";
// Watch the ring every frame.
const watchRing = page => page.evaluate(pane => {
  const el = new Function('return ' + pane)();
  window.__ring = 0;
  const tick = () => { if (getComputedStyle(el).boxShadow !== 'none') window.__ring++; requestAnimationFrame(tick); };
  tick();
}, PANE);
const ringFrames = page => page.evaluate(() => { const n = window.__ring; window.__ring = 0; return n; });
const ringNow = page => page.evaluate(pane => getComputedStyle(new Function('return ' + pane)()).boxShadow !== 'none', PANE);
const menu = (page, name) => page.locator('.di-menubar > .di-view > .di-menu-button', { hasText: name });
// Every frame, the ring on the text pane: Tidy view's editor or its host, or the text box (box-shadow or outline).
const watchAll = page => page.evaluate(() => {
  window.__ring = 0;
  const tick = () => {
    const h = document.querySelector('.di-source'), el = h.shadowRoot ? h.shadowRoot.querySelector('.cm-editor') : h;
    const a = getComputedStyle(el), b = getComputedStyle(h);
    if (a.boxShadow !== 'none' || b.boxShadow !== 'none' || (b.outlineStyle !== 'none' && b.outlineWidth !== '0px')) window.__ring++;
    requestAnimationFrame(tick);
  };
  tick();
});
const ringClass = page => page.evaluate(() => document.querySelector('.di-source').classList.contains('di-ring'));
// The text as someone typing in it leaves it: a click on the first line, then a key (the keyboard was used last).
const typed = async page => { await page.locator('.di-write').click({ position: { x: 300, y: 30 } }); await page.keyboard.press('End'); await page.waitForTimeout(100); await ringFrames(page); };
async function drag(page, loc, dx, dy) {
  const b = await loc.boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2;
  await page.mouse.move(x, y); await page.mouse.down();
  for (let i = 1; i <= 8; i++) await page.mouse.move(x + dx * i / 8, y + dy * i / 8);
  await page.mouse.up();
}
const chipAt = page => page.evaluate(() => { const r = document.querySelector('.di-tidy-host').shadowRoot.querySelector('.di-tidy-chip').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
const cancel = d => d.getByRole('button', { name: /^(Cancel|Close|Done)$/ }).first().click();
// The mouse's ways back to the text (each after typed()), and the page each needs.
const MOUSE_PATHS = {
  'a dialog\'s Cancel, after moving and resizing it': ['', async page => {
    await menu(page, 'Insert').click(); await page.locator('.di-menu [data-cmd=figure]').first().click(); await page.waitForTimeout(300);
    const d = page.locator('dialog[open]');
    await drag(page, d.locator('.di-dlg-handle'), -40, 20); await drag(page, d.locator('.di-dlg-grip'), 40, 30); await cancel(d);
  }],
  'the context menu closed by a click outside': ['', async page => {
    await page.locator('.di-write').click({ button: 'right', position: { x: 300, y: 30 } }); await page.waitForTimeout(200);
    await page.locator('.di-write').click({ position: { x: 650, y: 30 } });
  }],
  'the context menu\'s Insert ▸ Break ▸ Page break': ['', async page => {
    await page.locator('.di-write').click({ button: 'right', position: { x: 100, y: 198 } }); await page.waitForTimeout(200);
    await page.locator('.di-context-menu [data-ctx-sub=insert]').hover(); await page.locator('.di-context-menu [data-ctx-sub=break]').hover();
    await page.locator('.di-context-menu [data-ctx=break-page]').click();
  }],
  'the Find window, typed in, moved, and closed': ['', async page => {
    await menu(page, 'Edit').click(); await page.locator('.di-menu [data-cmd=find]').first().click(); await page.waitForTimeout(300);
    await page.keyboard.type('mask'); await drag(page, page.locator('.di-find-dialog .di-fd-title'), -30, 10);
    await page.getByRole('button', { name: 'Close Find (Escape)' }).click();
  }],
  'a chip dragged': ['', async page => {
    const c = await chipAt(page);
    await page.mouse.move(c.x, c.y); await page.mouse.down(); await page.mouse.move(c.x + 3, c.y, { steps: 2 });
    await page.mouse.move(c.x + 120, c.y + 60, { steps: 10 }); await page.mouse.up();
  }],
  'a chip clicked and its dialog canceled': ['', async page => {
    const c = await chipAt(page); await page.mouse.click(c.x, c.y); await page.waitForTimeout(400); await cancel(page.locator('dialog[open]'));
  }],
  'a comment\'s thread opened and closed': ['?sample=comments', async page => {
    await page.locator('.di-article mark.di-comment-mark').first().click(); await page.waitForTimeout(400);
    await cancel(page.locator('dialog[open]').first());
  }],
  'View → Arrangement → Write only, and back': ['', async page => {
    for (let i = 0; i < 2; i++) {
      await menu(page, 'View').click(); await page.locator('.di-menu').getByText('Arrangement').hover(); await page.waitForTimeout(150);
      await page.locator('.di-menu [data-cmd=layout-toggle]').click(); await page.waitForTimeout(200);
    }
  }],
  'the arrangement keys, then a click in the text': ['', async page => {
    await page.keyboard.press('Control+Alt+2'); await page.waitForTimeout(200); await page.keyboard.press('Control+Alt+1'); await page.waitForTimeout(200);
    await page.locator('.di-write').click({ position: { x: 420, y: 30 } });
  }],
  'a click in Pages': ['?sample=pages', async page => {
    const b = await page.locator('.di-pages').boundingBox(); await page.mouse.click(b.x + b.width / 2, b.y + 200); await page.waitForTimeout(400);
    if (await page.locator('dialog[open]').count()) await cancel(page.locator('dialog[open]'));
  }]
};

(async () => {
  const browser = await engine.launch();
  for (const query of ['', '?tidy=off']) {
    const where = query ? 'the plain text box' : 'Tidy view';
    await check(`${where}: Start again and opening a menu never flash the focus ring; the keyboard still shows it`, async () => {
      const { page, context } = await open(browser, query);
      await watchRing(page);
      await menu(page, 'File').click();
      await page.locator('[data-cmd=reset]').click();
      await page.waitForTimeout(600);
      assert.equal(await page.evaluate(() => !!document.activeElement.closest('.di-write')), true, 'Start again leaves focus in the text');
      assert.equal(await ringFrames(page), 0, 'no ring after Start again, chosen with the mouse');
      await menu(page, 'Format').click();
      await page.waitForTimeout(300);
      assert.equal(await ringFrames(page), 0, 'no ring while opening a menu');
      await page.keyboard.press('Escape');
      await page.locator('.di-write').click({ position: { x: 200, y: 200 } });
      await page.waitForTimeout(200);
      assert.equal(await ringFrames(page), 0, 'no ring after a click in the text');
      // From the keyboard: Start again by Enter in the File menu leaves the ring on the text, where focus went.
      await menu(page, 'File').focus();
      await page.keyboard.press('Enter');
      await page.locator('[data-cmd=reset]').focus();
      await page.keyboard.press('Enter');
      await page.waitForTimeout(600);
      assert.equal(await ringNow(page), true, 'the keyboard brought focus to the text: the ring shows');
      await menu(page, 'Format').click();
      await page.waitForTimeout(100);
      assert.equal(await ringNow(page), false, 'and goes when focus leaves');
      assert.deepEqual(page.errors, []);
      await context.close();
    });
  }
  for (const query of ['', '?tidy=off']) {
    const where = query ? 'the plain text box' : 'Tidy view';
    await check(`${where}: a dialog's buttons show no ring after the mouse, and one ring over the border from the keyboard`, async () => {
      const { page, context } = await open(browser, query);
      const ring = () => page.evaluate(() => { const a = document.activeElement, s = getComputedStyle(a); return { text: a.textContent, style: s.outlineStyle, offset: s.outlineOffset }; });
      const box = query ? page.locator('.di-source') : page.locator('.di-tidy-host .cm-content');
      await box.focus(); await page.keyboard.press('Control+End'); await page.keyboard.type('\n\nSaved words.');
      await page.locator('.di-head button', { hasText: /^Save$/ }).click();
      await page.waitForFunction(() => /version saved/i.test(document.querySelector('.di-status').textContent));
      await box.focus(); await page.keyboard.press('Control+End'); await page.keyboard.type(' Typed since.');
      await page.waitForFunction(() => document.querySelector('.di-head .di-revert').getAttribute('aria-disabled') === 'false');
      const revert = page.locator('.di-head .di-revert'), dialog = page.locator('.di-revert-dialog');
      await revert.click();
      await dialog.waitFor();
      await page.waitForTimeout(100);
      let r = await ring();
      assert.equal(r.text, 'Cancel', 'Cancel has the focus');
      assert.equal(r.style, 'none', 'opened with the mouse: no ring');
      assert.match(await dialog.textContent(), /saved at \d{1,2}:\d\d/, 'a time in the question');
      assert.doesNotMatch(await dialog.textContent(), /at 0\d:\d\d [AP]M/, 'no leading zero on a 12-hour clock');
      // Tab to Revert: now from the keyboard, one ring over its border.
      await page.keyboard.press('Tab');
      r = await ring();
      assert.equal(r.text, 'Revert');
      assert.equal(r.style, 'solid', 'Tab shows the ring');
      assert.equal(r.offset, '-1px', 'over the border, not outside it');
      await page.keyboard.press('Escape');
      await dialog.waitFor({ state: 'hidden' });
      // Opened from the keyboard: Enter on the head's Revert.
      await revert.focus();
      await page.keyboard.press('Enter');
      await dialog.waitFor();
      r = await ring();
      assert.equal(r.text, 'Cancel');
      assert.equal(r.style, 'solid', 'opened from the keyboard: the ring shows');
      assert.equal(r.offset, '-1px');
      await page.keyboard.press('Escape');
      // Another dialog's buttons share the rule: Save a named version…, its Cancel clicked into focus, then Tab.
      await menu(page, 'File').click();
      await page.locator('[data-cmd=save-version]').click();
      const name = page.locator('.di-name-dialog');
      await name.waitFor();
      const cancel = name.locator('button', { hasText: /^Cancel$/ });
      await cancel.evaluate(b => b.focus());   // focus by script after the mouse chose the menu item
      r = await ring();
      assert.equal(r.style, 'none', 'Save a named version…: no ring on a button focused after the mouse');
      await page.keyboard.press('Tab');
      r = await ring();
      assert.equal(r.style, 'solid'); assert.equal(r.offset, '-1px');
      assert.deepEqual(page.errors, []);
      await context.close();
    });
  }
  for (const [name, [query, run]] of Object.entries(MOUSE_PATHS)) {
    await check(`${engine.name()}, Tidy view: after typing, ${name} never shows the ring`, async () => {
      const { page, context } = await open(browser, query);
      await watchAll(page); await typed(page);
      await run(page); await page.waitForTimeout(600);
      assert.equal(await ringFrames(page), 0, 'no ring after ' + name);
      assert.deepEqual(page.errors, []);
      await context.close();
    });
  }
  for (const query of ['', '?tidy=off']) {
    const where = query ? 'the plain text box' : 'Tidy view';
    await check(`${engine.name()}, ${where}: a click in the text takes off the ring the keyboard put there`, async () => {
      const { page, context } = await open(browser, query);
      await menu(page, 'File').focus(); await page.keyboard.press('Enter');
      await page.locator('[data-cmd=reset]').focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(600);
      assert.equal(await ringNow(page), true, 'the keyboard brought focus to the text: the ring shows');
      await page.locator('.di-write').click({ position: { x: 420, y: 30 } }); await page.waitForTimeout(100);
      assert.equal(await ringNow(page), false, 'a click in the text, where focus already was, takes it off');
      assert.equal(await ringClass(page), false);
      assert.deepEqual(page.errors, []);
      await context.close();
    });
    await check(`${engine.name()}, ${where}: leaving the window with a key and coming back doesn't bring the ring`, async () => {
      const { page, context } = await open(browser, query);
      await typed(page); await watchAll(page);
      // ⌘Tab (or ⌘⇧4): the key reaches the page, then the window loses focus; on return the browser refocuses the text.
      await page.keyboard.down(engine.name() === 'webkit' ? 'Meta' : 'Alt');
      await page.evaluate(() => { document.activeElement.blur(); window.dispatchEvent(new Event('blur')); });
      await page.keyboard.up(engine.name() === 'webkit' ? 'Meta' : 'Alt');
      await page.evaluate(() => { window.dispatchEvent(new Event('focus')); window.draftEditor.focus(); });
      await page.waitForTimeout(300);
      assert.equal(await page.evaluate(() => !!document.activeElement.closest('.di-write')), true, 'focus is back in the text');
      assert.equal(await ringFrames(page), 0, 'no ring on return');
      assert.deepEqual(page.errors, []);
      await context.close();
    });
  }
  await check(`${engine.name()}: File → Open…'s Bring in dialog: no ring on Replace the article after the mouse, one over the border from Tab`, async () => {
    const { page, context } = await open(browser, '');
    const ring = () => page.evaluate(() => { const a = document.activeElement, s = getComputedStyle(a); return { text: a.textContent, style: s.outlineStyle, offset: s.outlineOffset }; });
    await menu(page, 'File').click();
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.locator('.di-menu [data-cmd=open]').first().click()]);
    await chooser.setFiles({ name: 'notes.md', mimeType: 'text/markdown', buffer: Buffer.from('# Notes\n\nSome words.\n') });
    const ask = page.locator('dialog.di-ask');
    await ask.waitFor(); await page.waitForTimeout(100);
    let r = await ring();
    assert.equal(r.text, 'Replace the article', 'Replace the article has the focus');
    assert.equal(r.style, 'none', 'after the mouse: no ring');
    await page.keyboard.press('Shift+Tab');
    r = await ring();
    assert.equal(r.text, 'Insert at the cursor');
    assert.equal(r.style, 'solid', 'Tab shows the ring'); assert.equal(r.offset, '-1px', 'over the border');
    await page.keyboard.press('Escape');
    await ask.waitFor({ state: 'detached' });
    assert.deepEqual(page.errors, []);
    await context.close();
  });
  await check(`${engine.name()}: the Access passage dialog's checkboxes and radios: no ring after a click, the control's own ring from the keyboard`, async () => {
    const { page, context } = await open(browser, '');
    const ring = () => page.evaluate(() => {
      const a = document.activeElement, s = getComputedStyle(a), row = getComputedStyle(a.parentElement);
      return { type: a.type, style: s.outlineStyle, radius: s.borderTopLeftRadius, shadow: s.boxShadow, row: row.outlineStyle };
    });
    await page.evaluate(() => { const src = document.querySelector('.di-tidy-host').tidyView; const t = src.state.doc.toString(); const a = t.indexOf(' ') + 1; src.dispatch({ selection: { anchor: a, head: a + 4 } }); });
    await menu(page, 'Insert').click();
    await page.locator('.di-menu:not([hidden]) [role^=menuitem]', { hasText: 'Access…' }).first().click();
    const dialog = page.locator('dialog.di-access-dialog');
    await dialog.waitFor(); await page.waitForTimeout(100);
    // Randal, 27 Dec 2026, on #134: a square blue ring round a checkbox after a mouse click. Opened with the mouse,
    // the dialog puts focus on its first checkbox by script: no ring there.
    let r = await ring();
    assert.equal(r.type, 'checkbox', 'the first checkbox has the focus'); assert.equal(r.style, 'none', 'opened with the mouse: no ring');
    const other = dialog.getByLabel('Something for everyone else (otherwise)');
    for (const how of ['the box', 'its label']) {
      if (how === 'the box') await other.click(); else await dialog.locator('label', { hasText: 'Something for everyone else' }).click();
      r = await ring();
      assert.equal(r.type, 'checkbox', `a click on ${how} focuses the checkbox`);
      assert.equal(r.style, 'none', `a click on ${how}: no ring on the checkbox`);
      assert.equal(r.shadow, 'none'); assert.equal(r.row, 'none', 'nor round its line');
    }
    // A case's value, clicked (the cases are drawn again on a change): no ring on any of the dialog's boxes.
    await dialog.getByLabel('Editor', { exact: true }).click();
    assert.deepEqual(await dialog.locator('input:is([type=checkbox], [type=radio])').evaluateAll(xs => xs.filter(x => getComputedStyle(x).outlineStyle !== 'none').map(x => x.id)), [], 'a case\'s value, clicked: no ring');
    // From the keyboard: Shift+Tab and Tab back to a checkbox shows its ring (Chromium keeps a native box square).
    await other.click(); await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Tab');
    r = await ring();
    assert.equal(r.type, 'checkbox'); assert.equal(r.style, 'solid', 'the keyboard shows the ring');
    // The form's radios, where the dialog offers both forms: a click shows none; the arrow keys show a round ring.
    const radios = dialog.locator('input[type=radio]:not([disabled])');
    if (await radios.count() > 1) {
      await radios.first().click();
      r = await ring();
      assert.equal(r.type, 'radio'); assert.equal(r.style, 'none', 'a radio, clicked: no ring');
      await page.keyboard.press('ArrowDown');
      r = await ring();
      assert.equal(r.type, 'radio'); assert.equal(r.style, 'solid', 'an arrow key shows the ring'); assert.equal(r.radius, '50%', 'round, for a round button');
    }
    await page.keyboard.press('Escape');
    assert.deepEqual(page.errors, []);
    await context.close();
  });
  await browser.close();
  const failed = results.filter(r => r[0] !== 'ok').length;
  console.log(`\n${results.length - failed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
