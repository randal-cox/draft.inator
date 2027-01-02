// Browser check for names and topics the app asks to keep private (the `sensitive` option) in Tools → Check anonymity….
// Invented names only. Run a server (NO_OPEN=1 npm run demo -- 8921), then
//   DRAFT_URL=http://localhost:8921/demo/editor/ node test/browser/sensitive.check.cjs     (BROWSER=webkit for WebKit)
const playwright = require('playwright');
const assert = require('node:assert/strict');
const BASE = process.env.DRAFT_URL || 'http://localhost:8921/demo/editor/', KIND = process.env.BROWSER || 'chromium';
const results = [];
async function check(name, fn) {
  try { await fn(); results.push(true); console.log('ok   ' + name); }
  catch (e) { results.push(false); console.log('FAIL ' + name + '\n     ' + (e.stack || e).toString().split('\n').slice(0, 9).join('\n     ')); }
}
(async () => {
  const browser = await playwright[KIND].launch(), errors = [], logs = [];
  const open = async (text, query = '', scheme = 'light') => {
    const p = await (await browser.newContext({ viewport: { width: 1300, height: 900 }, colorScheme: scheme })).newPage();
    p.on('pageerror', e => errors.push(e.message)); p.on('console', m => logs.push(m.text()));
    await p.goto(BASE + '?sample=private' + query + '&mode=' + scheme); await p.waitForFunction(() => window.draftEditor); await p.evaluate(() => window.draftEditor.ready);
    if (text != null) await p.evaluate(t => { window.draftEditor.text = t; }, text);
    await p.waitForTimeout(700);
    return p;
  };
  const text = p => p.evaluate(() => window.draftEditor.text), Z = process.platform === 'darwin' ? 'Meta+z' : 'Control+z';
  const dlg = p => p.locator('dialog.di-anon'), card = p => dlg(p).locator('.di-anon-card'), mark = p => p.locator('.di-private-mark');
  const item = async p => { await p.locator('.di-menubar > .di-view > .di-menu-button', { hasText: 'Tools' }).click(); return p.locator('.di-menu:not([hidden]) [role^=menuitem]', { hasText: 'Check anonymity…' }).first(); };
  const start = async p => { await mark(p).click(); await dlg(p).waitFor(); };
  const button = (p, name) => dlg(p).getByRole('button', { name });

  await check('Escape after words were changed for everyone: the first asks, and the second puts them back', async () => {
    const was = 'Jun Park sat. Jun Park stood.\n', p = await open(was);
    await start(p); await p.keyboard.press('Shift+Enter'); assert.equal(await text(p), 'Tomas sat. Tomas stood.\n');
    await p.keyboard.press('Escape');
    assert.equal(await dlg(p).count(), 1); assert.match(await dlg(p).locator('.di-anon-keep').innerText(), /Press Escape again to undo/);
    await p.keyboard.press('Escape');
    assert.equal(await dlg(p).count(), 0); assert.equal(await text(p), was); assert.equal(await mark(p).innerText(), '⚠ 2 private words');
    await p.close();
  });

  for (const [query, where] of [['', 'with access conditions'], ['&access=off', 'with none']]) await check(`${where}: the mark counts them, the check shows them first, and one press changes the words for everyone`, async () => {
    const p = await open('Jun Park sat. Jun Park stood.\n\nJuno left the clinic.\n', query);
    assert.equal(await p.locator('.di-access-toggle').count(), query ? 0 : 1);
    assert.equal(await mark(p).innerText(), '⚠ 4 private words'); assert.ok(await mark(p).isVisible());
    assert.equal(await p.locator('.di-preview-bar .di-access-marks > .di-private-mark').count(), 1);   // in the preview's bar, outside the page
    assert.ok(await (await item(p)).isEnabled()); await p.keyboard.press('Escape');
    await start(p);
    assert.match(await card(p).innerText(), /^Name to keep private · 2 places with these words/);
    assert.match(await card(p).innerText(), /asked not to be named[\s\S]*Everyone reads[\s\S]*for everyone, in every copy/);
    assert.match(await dlg(p).locator('.di-anon-head').innerText(), /changes the words for everyone/);
    await p.keyboard.press('Shift+Enter');
    assert.match(await text(p), /^Tomas sat\. Tomas stood\.\n/);
    assert.match(await dlg(p).locator('.di-anon-old').innerText(), /Earlier versions of this page may still hold the old words/);
    await p.keyboard.press('Enter');
    await dlg(p).getByLabel('Everyone reads').fill('town'); await p.keyboard.press('Enter');
    assert.equal(await text(p), 'Tomas sat. Tomas stood.\n\nTomas left the town.\n');
    assert.match(await card(p).innerText(), /Nothing left to check/);
    await button(p, 'Save').click(); await p.waitForTimeout(600);
    assert.ok(await mark(p).isHidden());
    if (query) { assert.ok(await (await item(p)).isDisabled()); await p.keyboard.press('Escape'); }
    await p.close();
  });

  await check('Take back, ⌘Z, and Cancel put the same words back; Undo in the text does too', async () => {
    const was = 'Jun Park sat. Jun Park stood.\n\nJuno left the clinic.\n', p = await open(was, '&access=off');
    await start(p); await p.keyboard.press('Shift+Enter'); await p.keyboard.press(Z);
    assert.equal(await text(p), was);
    await p.keyboard.press('Shift+Enter');
    await dlg(p).locator('summary', { hasText: 'Fixed (2)' }).click(); await button(p, 'Take back the fix of “Jun Park”').click();
    assert.equal(await text(p), was); assert.equal(await dlg(p).locator('.di-anon-old').innerText(), '');
    await dlg(p).locator('.di-anon-row').first().click(); await p.keyboard.press('Enter'); await p.keyboard.press('Enter'); await p.keyboard.press('o');
    assert.match(await text(p), /anonymity-ok/);
    await button(p, 'Cancel').click(); assert.equal(await text(p), was);
    await start(p); await p.keyboard.press('Shift+Enter'); await button(p, 'Save').click();
    await p.locator('.di-tidy-host .cm-content').click(); await p.keyboard.press(Z);
    assert.equal(await text(p), was);
    await p.close();
  });

  await check('an OK keeps none of the words, in the page, the versions’ names, or this browser’s settings; Check again brings it back', async () => {
    const p = await open('Juno left the clinic.\n', '&access=off');
    await start(p); await p.keyboard.press('o'); await p.keyboard.press('o');
    const store = (await text(p)).split('{comment threads}')[1];
    assert.match(store, /"sensitive-name-\w+": \{ "rule": "sensitive-name", "at": "[^"]+" \}/); assert.doesNotMatch(store, /juno|jun|park|clinic|diagnos|tomas|health|guest/i);
    await button(p, 'Save').click(); await p.waitForTimeout(600);
    assert.equal(await mark(p).innerText(), '✓ Private words checked');
    const kept = await p.evaluate(() => JSON.stringify([Object.entries(localStorage).filter(([k]) => !k.includes('draft-inator-editor-private')), { ...sessionStorage }]));
    assert.doesNotMatch(kept, /juno|jun park|diagnos|asked not/i);
    await start(p); await dlg(p).locator('summary', { hasText: 'Marked OK (2)' }).click(); await button(p, 'Check “Juno” again').click();
    assert.match(await card(p).innerText(), /Juno/);
    await p.close();
  });

  await check('a word that can be ordinary is done one at a time; a bare address has no one-key fix, and Enter shows the whole of it in the text', async () => {
    const p = await open('Will it hold? Will Sato says Will knows.\n\nSee https://example.org/jun-park/kiln now.\n', '&access=off');
    await start(p);
    assert.match(await card(p).innerText(), /ordinary word/); assert.match(await card(p).innerText(), /Fix all 1/, 'only this place, though there are three');
    await p.keyboard.press('s'); await p.keyboard.press('Enter'); await p.keyboard.press('Enter');
    assert.match(await text(p), /^Will it hold\? a friend says a friend knows\./);
    assert.match(await card(p).innerText(), /change or remove it there by hand/); assert.equal(await button(p, /Fix it/).count(), 0);
    assert.equal(await card(p).locator('mark').innerText(), 'https://example.org/jun-park/kiln'); assert.equal(await button(p, /Remove the link/).count(), 0);
    await p.keyboard.press('Enter');
    assert.equal(await dlg(p).count(), 0); assert.ok(await p.getByRole('button', { name: 'Back to the check' }).isVisible());
    assert.equal(await p.evaluate(() => String(getSelection())), 'https://example.org/jun-park/kiln');
    await p.close();
  });

  await check('a link whose address has a name: the whole address, once; Remove the link keeps its words, in one step; It’s OK, Take back, ⌘Z, and Undo', async () => {
    const was = 'See [Juno\'s page](https://example.org/jun-park/juno).\n', p = await open(was), gone = 'See Tomas\'s page.\n';
    assert.equal(await mark(p).innerText(), '⚠ 2 private words');
    await start(p); await p.keyboard.press('Enter');
    assert.equal(await card(p).locator('mark').innerText(), 'https://example.org/jun-park/juno');
    assert.match(await card(p).innerText(), /This address has “jun-park”, a name the app asks to keep private/); assert.equal(await dlg(p).getByLabel('Everyone reads').count(), 0);
    if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${KIND}-link-card.png` });
    await p.keyboard.press('o'); assert.match(await card(p).innerText(), /Nothing left to check/); assert.doesNotMatch(await text(p), /anonymity-ok[\s\S]*(?:jun|example)/i); await p.keyboard.press(Z);
    await button(p, /^Remove the link/).click(); assert.equal(await text(p), gone);
    await p.keyboard.press(Z); assert.match(await text(p), /^See \[Tomas's page\]\(https/);
    await p.keyboard.press('Enter'); assert.equal(await text(p), gone); assert.match(await dlg(p).locator('.di-anon-count').innerText(), /^All 2 done/);
    await dlg(p).locator('summary', { hasText: 'Fixed (2)' }).click(); assert.match(await dlg(p).locator('.di-anon-list').innerText(), /→ link removed/);
    await button(p, 'Take back the fix of “Juno”').click(); assert.equal(await text(p), 'See Juno\'s page.\n');
    await button(p, /^Take back the fix of “https/).click(); assert.equal(await text(p), was);
    await p.keyboard.press('s'); await button(p, /^Remove the link/).click(); await button(p, 'Save').click();
    await p.locator('.di-tidy-host .cm-content').click(); await p.keyboard.press(Z); assert.equal(await text(p), was);
    await p.close();
  });

  await check('the demo page: passages for other readers too, whichever copy is previewed, and no access passage is written', async () => {
    const p = await open(), was = await text(p);
    await (await item(p)).click(); await dlg(p).waitFor();
    for (let i = 0; i < 30 && /to keep private/.test(await card(p).innerText()); i++) await p.keyboard.press(await button(p, /Fix all/).count() ? 'Shift+Enter' : await button(p, /Fix it|Remove the link/).count() ? 'Enter' : 's');
    const now = await text(p);
    assert.match(now, /\{access audience:reviewer\}Tomas kept the kiln log\.\{access otherwise\}/);
    assert.equal(now.split('{access').length, was.split('{access').length); assert.doesNotMatch(now, /\bJun\b|Juno|clinic|diagnosis|jun-park/);
    await p.close();
  });

  await check('readable in light and dark: the mark and the notes at 4.5:1 or better', async () => {
    for (const scheme of ['light', 'dark']) {
      const p = await open('Juno left.\n', '&access=off', scheme);
      const ratio = l => l.evaluate(b => {
        const rgb = c => { const x = document.createElement('canvas').getContext('2d'); x.fillStyle = c; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data]; };
        const lum = c => { const [r, g, z] = c.map(v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * z; };
        let n = b, bg; do { bg = rgb(getComputedStyle(n).backgroundColor); n = n.parentElement || n.getRootNode().host; } while (bg[3] < 255 && n);
        const [a, z] = [lum(rgb(getComputedStyle(b).color)), lum(bg)].sort((x, y) => y - x); return (a + .05) / (z + .05);
      });
      assert.ok(await ratio(mark(p)) >= 4.5, scheme + ' mark');
      if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${KIND}-${scheme}-mark.png` });
      await start(p);
      if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${KIND}-${scheme}-card.png` });
      assert.ok(await ratio(dlg(p).locator('.di-anon-field .hint')) >= 4.5, scheme + ' hint');
      await p.keyboard.press('Enter');
      assert.ok(await ratio(dlg(p).locator('.di-anon-old')) >= 4.5, scheme + ' note');
      if (process.env.SHOTS) await p.screenshot({ path: `${process.env.SHOTS}/${KIND}-${scheme}-done.png` });
      await p.close();
    }
  });

  await check('no page errors, and nothing private in the console', async () => { assert.deepEqual(errors, []); assert.doesNotMatch(logs.join('\n'), /juno|jun park|will sato|clinic|diagnos/i); });
  await browser.close();
  const bad = results.filter(r => !r).length;
  console.log(`\n${results.length - bad} passed, ${bad} failed`);
  process.exit(bad ? 1 : 0);
})();
