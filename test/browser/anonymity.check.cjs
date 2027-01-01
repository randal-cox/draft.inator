// Browser check for Tools → Check anonymity… and its mark in the preview control (Randal, 31 Dec 2026): one place at a
// time from the keyboard, all of a name at once, what is done folded away and taken back, OKs kept with the article and
// never shown, and the mark's counts. Synthetic text only. Run a server (NO_OPEN=1 npm run demo -- 8921), then
//   DRAFT_URL=http://localhost:8921/demo/editor/ node test/browser/anonymity.check.cjs     (BROWSER=webkit for WebKit)
const playwright = require('playwright');
const assert = require('node:assert/strict');
const BASE = process.env.DRAFT_URL || 'http://localhost:8921/demo/editor/', KIND = process.env.BROWSER || 'chromium';
const results = [];
async function check(name, fn) {
  try { await fn(); results.push(true); console.log('ok   ' + name); }
  catch (e) { results.push(false); console.log('FAIL ' + name + '\n     ' + (e.stack || e).toString().split('\n').slice(0, 7).join('\n     ')); }
}
(async () => {
  const browser = await playwright[KIND].launch(), errors = [];
  const open = async (text, query = '?sample=anonymity', scheme = 'light') => {
    const p = await (await browser.newContext({ viewport: { width: 1300, height: 900 }, colorScheme: scheme })).newPage();
    p.on('pageerror', e => errors.push(e.message));
    await p.goto(BASE + query + '&mode=' + scheme); await p.waitForFunction(() => window.draftEditor); await p.evaluate(() => window.draftEditor.ready);
    if (text != null) await p.evaluate(t => { window.draftEditor.text = t; }, text);
    await p.waitForTimeout(700);
    return p;
  };
  const text = p => p.evaluate(() => window.draftEditor.text);
  const dlg = p => p.locator('dialog.di-anon'), card = p => dlg(p).locator('.di-anon-card');
  const tools = async p => { await p.locator('.di-menubar > .di-view > .di-menu-button', { hasText: 'Tools' }).click(); await p.locator('.di-menu:not([hidden]) [role^=menuitem]', { hasText: 'Check anonymity…' }).first().click(); await dlg(p).waitFor(); };
  // The mark is in the preview's bar, seen without opening the preview control.
  const panel = async p => { await p.waitForTimeout(600); return p.locator('.di-preview-bar .di-anon-mark:visible'); };
  const focused = p => p.evaluate(() => (document.activeElement.innerText || document.activeElement.tagName).replace(/\s+/g, ' ').trim());

  await check('the mark in the preview’s bar says how many are left while Public is previewed, and opens the check on Reviewer; a page with no passages shows it too', async () => {
    const p = await open();
    const m = await panel(p);
    assert.equal(await m.count(), 1); assert.match(await m.innerText(), /^⚠ \d+ to check$/);
    const n = Number(/\d+/.exec(await m.innerText())[0]);
    await m.click(); await dlg(p).waitFor();
    assert.match(await card(p).innerText(), /^Name · 4 places with these words/); assert.equal(await dlg(p).locator('.di-anon-count').innerText(), `0 of ${n} done · ${n} left`);
    assert.equal(await p.locator('.di-access-panel').isHidden(), true);
    assert.match(await focused(p), /^Fix it/);
    await p.close();
  });

  await check('cleared from the keyboard in a few presses: Shift+Enter for a name everywhere, Enter for the rest; the mark turns to a check, Public is unchanged', async () => {
    const p = await open(), was = await text(p);
    await tools(p);
    assert.match(await card(p).innerText(), /Fix all 4/);
    let presses = 0;
    for (; presses < 20 && await card(p).locator('.di-anon-pos').count(); presses++) await p.keyboard.press(/Fix all/.test(await card(p).innerText()) ? 'Shift+Enter' : 'Enter');
    assert.ok(presses <= 9, `${presses} presses`);
    assert.match(await card(p).innerText(), /Nothing left to check\./);
    assert.match(await dlg(p).locator('.di-anon-count').innerText(), /^All \d+ done$/);
    await dlg(p).getByRole('button', { name: 'Save' }).click();
    assert.match(await (await panel(p)).innerText(), /Nothing left to check/);
    const r = await p.evaluate(() => [window.draftEditor.accessText({ audience: 'public', medium: 'web' }), window.draftEditor.accessText({ audience: 'reviewer', medium: 'web' })].map(x => x.text ?? x));
    assert.equal(r[0].trim(), was.trim());
    assert.doesNotMatch(r[1], /Lovelace|Hopper|our previous|Example Foundation|Ellison/);
    // Each press is one Undo step in the text.
    await p.locator('.di-tidy-host .cm-content').click();
    for (let i = 0; i < presses; i++) await p.keyboard.press(process.platform === 'darwin' ? 'Meta+z' : 'Control+z');
    assert.equal(await text(p), was);
    await p.close();
  });

  await check('It’s OK is kept with the article, never shown, still there after a reload of the text, and Check again brings it back; ⌘Z takes back the last thing', async () => {
    const p = await open('By Ada Lovelace.\n\nGrace Hopper read it.\n');
    await tools(p);
    await p.keyboard.press('o');
    assert.match(await card(p).innerText(), /^Name\n[\s\S]*Grace Hopper/);
    const kept = await text(p);
    assert.match(kept, /\{comment threads\}\n\{\n {2}"anonymity-ok": \{\n {4}"name-[^"]+": \{ "rule": "name", "text": "Ada Lovelace", "copy": "audience:reviewer"/);
    assert.doesNotMatch(await p.locator('.di-article').innerText(), /anonymity|comment threads/);
    assert.doesNotMatch(await p.locator('.di-tidy-host .cm-content').innerText(), /anonymity|comment threads/);
    await p.keyboard.press(process.platform === 'darwin' ? 'Meta+z' : 'Control+z');
    assert.match(await card(p).innerText(), /^Name\n[\s\S]*Ada Lovelace/); assert.doesNotMatch(await text(p), /anonymity-ok/);
    await dlg(p).getByRole('button', { name: 'Save' }).click();
    await p.evaluate(t => { window.draftEditor.text = t; }, kept); await p.waitForTimeout(600);
    assert.match(await (await panel(p)).innerText(), /1 to check/);
    assert.equal(await p.evaluate(() => window.draftEditor.comments().length), 0, 'not a comment');
    await (await panel(p)).click(); await dlg(p).waitFor();
    assert.match(await card(p).innerText(), /Grace Hopper/);
    await dlg(p).locator('summary', { hasText: 'Marked OK (1)' }).click();
    await dlg(p).getByRole('button', { name: 'Check “Ada Lovelace” again' }).click();
    assert.match(await card(p).innerText(), /Ada Lovelace/); assert.equal(await text(p), 'By Ada Lovelace.\n\nGrace Hopper read it.\n');
    await p.close();
  });

  await check('other words typed over the suggestion, Enter in the box; letters typed there are letters; Take back puts the words back', async () => {
    const p = await open('By Ada Lovelace.\n\nGrace Hopper read it.\n');
    await tools(p);
    await dlg(p).getByLabel('Reviewer reads').fill('');
    await dlg(p).getByLabel('Reviewer reads').pressSequentially('one of so many');
    await p.keyboard.press('Enter');
    assert.match(await text(p), /^By \{access audience:reviewer\}one of so many\{access otherwise\}Ada Lovelace\{access end\}\./);
    assert.match(await focused(p), /^Fix it/);
    await dlg(p).locator('summary', { hasText: 'Fixed (1)' }).click();
    await dlg(p).getByRole('button', { name: 'Take back the fix of “Ada Lovelace”' }).click();
    assert.equal(await text(p), 'By Ada Lovelace.\n\nGrace Hopper read it.\n');
    await p.close();
  });

  await check('Enter never marks OK: where there is no fix it shows the place in the text, and Back to the check goes on from there', async () => {
    const p = await open('In {access audience:reviewer}our previous work{access otherwise}2024{access end} we read. Ada Lovelace timed it.\n');
    await tools(p);
    await p.keyboard.press('s');
    assert.match(await card(p).innerText(), /^Phrase/); assert.match(await focused(p), /^Show in text/);
    await p.keyboard.press('Enter');
    assert.equal(await dlg(p).count(), 0);
    assert.equal(await p.evaluate(() => String(document.querySelector('.di-tidy-host').tidyView.state.sliceDoc(...(s => [s.from, s.to])(document.querySelector('.di-tidy-host').tidyView.state.selection.main)))), 'our previous work');
    await p.getByRole('button', { name: 'Back to the check' }).click(); await dlg(p).waitFor();
    assert.match(await card(p).innerText(), /^Phrase/);
    assert.match(await dlg(p).locator('.di-anon-row').innerText(), /Ada Lovelace[\s\S]*skipped/);
    assert.doesNotMatch(await text(p), /anonymity-ok/);
    await p.keyboard.press('Escape'); assert.equal(await dlg(p).count(), 0);
    await p.close();
  });

  await check('Cancel puts back everything done since it opened, text and OKs, in one Undo step; Save keeps it; Escape asks, and a second Escape cancels; a new run’s Cancel goes back only to the last Save', async () => {
    const p = await open(), was = await text(p), rows = dlg(p).locator('.di-anon-row');
    const press = async (...ks) => { for (const k of ks) await p.keyboard.press(k); };
    await tools(p);
    await press('Shift+Enter', 'o', 'Enter');
    const done = await text(p);
    assert.notEqual(done, was); assert.match(done, /anonymity-ok/);
    await press('Escape');
    assert.equal(await dlg(p).count(), 1); assert.match(await dlg(p).locator('.di-anon-keep').innerText(), /Press Escape again to undo everything done here, or Save to keep it\./);
    await press('Escape');
    assert.equal(await dlg(p).count(), 0); assert.equal(await text(p), was);
    // Anything done after the first Escape: the next one asks again.
    await tools(p); await press('Shift+Enter', 'Escape'); await card(p).locator('.di-primary').focus(); await press('Enter', 'Escape');
    assert.equal(await dlg(p).count(), 1);
    await dlg(p).getByRole('button', { name: 'Cancel' }).click();
    assert.equal(await dlg(p).count(), 0); assert.equal(await text(p), was);
    await tools(p); await press('Shift+Enter', 'o'); await dlg(p).getByRole('button', { name: 'Save' }).click();
    const kept = await text(p);
    await tools(p);
    // In this run: an OK and a fix from the last one taken back, and another place fixed.
    await dlg(p).locator('summary', { hasText: 'Marked OK (1)' }).click(); await dlg(p).getByRole('button', { name: /^Check .* again$/ }).click();
    await dlg(p).locator('summary', { hasText: 'Fixed (4)' }).click(); await dlg(p).getByRole('button', { name: /^Take back the fix/ }).click();
    await rows.last().click(); await dlg(p).locator('.di-primary').click();
    assert.notEqual(await text(p), kept);
    await dlg(p).getByRole('button', { name: 'Cancel' }).click();
    assert.equal(await text(p), kept);
    // Typing in the text during a run stays; what the check did goes.
    await tools(p); await press('Enter', 't');
    await p.evaluate(() => { const v = document.querySelector('.di-tidy-host').tidyView; v.dispatch({ changes: { from: 0, insert: 'Typed. ' } }); });
    await p.getByRole('button', { name: 'Back to the check' }).click(); await dlg(p).waitFor();
    await dlg(p).getByRole('button', { name: 'Cancel' }).click();
    assert.equal(await text(p), 'Typed. ' + kept);
    await p.close();
  });

  await check('Save from the keyboard: ⌘S midway keeps what is done and leaves the page’s own Save alone; with nothing left, Enter saves', async () => {
    const p = await open(), was = await text(p), mod = process.platform === 'darwin' ? 'Meta' : 'Control';
    await tools(p); assert.equal(await dlg(p).locator('.di-anon-midway').isVisible(), false, 'nothing to save yet');
    await p.keyboard.press('Shift+Enter'); assert.equal(await dlg(p).locator('.di-anon-midway').isVisible(), true);
    await p.keyboard.press(`${mod}+s`); assert.equal(await dlg(p).count(), 0);
    const mid = await text(p); assert.notEqual(mid, was); assert.equal(await p.locator('.di-editor').getByRole('button', { name: 'Save', exact: true }).first().isEnabled(), true, 'the page itself is not saved'); assert.equal(await p.locator('dialog[open]').count(), 0);
    await tools(p); assert.match(await dlg(p).locator('.di-anon-count').innerText(), /^4 of \d+ done/, 'the rest is found again');
    await p.locator('.di-anon-field input').focus(); await p.keyboard.press(`${mod}+s`); assert.equal(await dlg(p).count(), 0, 'from the words’ box too'); assert.equal(await text(p), mid);
    await tools(p);
    for (let i = 0; i < 20 && await card(p).locator('.di-anon-pos').count(); i++) await p.keyboard.press(/Fix all/.test(await card(p).innerText()) ? 'Shift+Enter' : 'Enter');
    assert.match(await focused(p), /^Save/); assert.equal(await dlg(p).locator('.di-anon-save').evaluate(b => document.getElementById(b.getAttribute('aria-describedby')).textContent), '✓ Nothing left to check.');
    assert.match(await focused(p), /(Return|Enter)$/);
    const done = await text(p); await p.keyboard.press('Enter'); assert.equal(await dlg(p).count(), 0); assert.equal(await text(p), done);
    await p.close();
  });

  await check('Fix all is there for one place too, so Shift+Enter alone goes through every fix, and the last press saves', async () => {
    const p = await open('Ada Lovelace ran it, and Ada Lovelace wrote it up with Grace Hopper.\n'), all = () => card(p).getByRole('button', { name: /^Fix all/ });
    await tools(p); assert.match(await all().innerText(), /^Fix all 2/);
    await p.keyboard.press('Shift+Enter'); assert.match(await all().innerText(), /^Fix all 1/); assert.equal(await all().getAttribute('aria-keyshortcuts'), 'Shift+Enter');
    await p.keyboard.press('Shift+Enter'); assert.equal(await card(p).locator('.di-anon-pos').count(), 0);
    const done = await text(p); await p.keyboard.press('Shift+Enter'); assert.equal(await dlg(p).count(), 0, 'saved'); assert.equal(await text(p), done); assert.doesNotMatch(done.replace(/\{access otherwise\}.*?\{access end\}/g, ''), /Lovelace|Hopper/);
    await p.close();
  });

  await check('a name in a table’s caption has no fix that can’t work: the others are fixed once, it says why, and the text stays readable', async () => {
    const table = '{table label:tab:a | caption:"Ada Lovelace kept count."}\n| a |\n| - |\n| b |\n{/table}', p = await open(`Ada Lovelace began.\n\n${table}\n\nThen Ada Lovelace stopped.\n`);
    await tools(p);
    assert.match(await card(p).innerText(), /Fix all 2/);
    await p.keyboard.press('Shift+Enter');
    const after = await text(p);
    assert.ok(after.includes(table)); assert.equal(after.match(/\{access audience/g).length, 2);
    assert.match(await card(p).innerText(), /a table’s title or caption/); assert.equal(await card(p).getByRole('button', { name: /^Fix/ }).count(), 0);
    assert.match(await dlg(p).locator('.di-anon-count').innerText(), /^2 of 3 done/);
    await p.keyboard.press('o');
    assert.match(await card(p).innerText(), /Nothing left to check/);
    await p.close();
  });

  await check('how far along: a count and a bar, the one being done and each still to do in a red box; a box clicked is done next; a skipped one stays red', async () => {
    const p = await open(), rows = dlg(p).locator('.di-anon-row'), count = dlg(p).locator('.di-anon-count');
    await tools(p);
    const red = l => l.evaluate(x => { const s = getComputedStyle(x), e = document.createElement('i'); e.style.color = 'var(--di-error)'; x.append(e); const c = getComputedStyle(e).color; e.remove(); return s.borderTopColor === c; });
    assert.ok(await red(card(p))); assert.ok(await red(rows.first()));
    assert.match(await rows.first().innerText(), /Grace Hopper[\s\S]*2 places/);
    const n = await rows.count();
    await p.keyboard.press('Shift+Enter');
    assert.equal(await count.innerText(), '4 of 12 done · 8 left'); assert.equal(await rows.count(), n - 1);
    assert.deepEqual(await dlg(p).locator('progress').evaluate(x => [x.value, x.max]), [4, 12]);
    await rows.last().click();
    assert.match(await card(p).innerText(), /^Your own site/); assert.match(await focused(p), /^Fix it/);
    await p.keyboard.press('s');
    assert.equal(await count.innerText(), '4 of 12 done · 8 left');
    assert.match(await rows.last().innerText(), /skipped/); assert.ok(await red(rows.last()));
    assert.equal(await card(p).locator('.di-anon-set').count(), 3, 'fix, OK, and not now');
    await p.close();
  });

  await check('Page… is in the preview’s bar, in Print and in Web, where the rest of the bar stays put; it opens its settings', async () => {
    const p = await open(null, '?sample=pages');
    assert.equal(await p.locator('.di-pages-bar').getByText('Headers and footers…').count(), 0);
    const link = p.locator('.di-preview-bar').getByRole('button', { name: 'Page', exact: true });
    assert.equal(await link.isVisible(), true);
    await p.locator('.di-preview-bar [data-cmd="pages"]').click(); assert.equal(await link.isVisible(), true);
    await p.locator('.di-preview-bar [data-cmd="pages"]').click(); await link.click();
    await p.locator('dialog[open]').waitFor();
    await p.close();
  });

  await check('readable in light and dark: the mark and the check at 4.5:1 or better', async () => {
    for (const scheme of ['light', 'dark']) {
      const p = await open('By Ada Lovelace.\n', '?sample=anonymity', scheme);
      const ratio = l => l.evaluate(b => {
        const rgb = c => { const x = document.createElement('canvas').getContext('2d'); x.fillStyle = c; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data]; };
        const lum = c => { const [r, g, z] = c.map(v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * z; };
        let n = b, bg; do { bg = rgb(getComputedStyle(n).backgroundColor); n = n.parentElement || n.getRootNode().host; } while (bg[3] < 255 && n);
        const [a, z] = [lum(rgb(getComputedStyle(b).color)), lum(bg)].sort((x, y) => y - x); return (a + .05) / (z + .05);
      });
      assert.ok(await ratio(await panel(p)) >= 4.5, scheme + ' to check');
      await (await panel(p)).click(); await dlg(p).waitFor();
      assert.ok(await ratio(card(p).locator('mark')) >= 4.5, scheme + ' mark');
      await p.keyboard.press('Enter');
      assert.ok(await ratio(card(p).locator('.di-anon-clear')) >= 4.5, scheme + ' done');
      await dlg(p).getByRole('button', { name: 'Save' }).click();
      assert.ok(await ratio(await panel(p)) >= 4.5, scheme + ' clear');
      await p.close();
    }
  });

  await check('no page errors', async () => assert.deepEqual(errors, []));
  await browser.close();
  const bad = results.filter(r => !r).length;
  console.log(`\n${results.length - bad} passed, ${bad} failed`);
  process.exit(bad ? 1 : 0);
})();
