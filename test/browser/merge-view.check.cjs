// A browser check of the merge view, in headless Chromium (not part of `npm test`, which runs on Node alone).
// Serve the repository first, then run this:
//   node scripts/serve.js 8810 &          (NO_OPEN=1 stops it opening a browser)
//   node test/browser/merge-view.check.cjs
// It needs Playwright (require('playwright')) with its Chromium. It uses the demo's File → Simulate someone else's
// save, so it checks what a writer would see: a conflict decided, Accept, and Undo; a clean merge in one click (from
// the bar offering a newer version); an audience conflict showing who would read each choice; Compare two versions;
// and Undo this version's changes.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

const BASE = process.env.DRAFT_URL || 'http://localhost:8810/demo/editor/';
const results = [];
async function check(name, fn) {
  try { await fn(); results.push(['ok', name]); console.log('ok   ' + name); }
  catch (e) { results.push(['FAIL', name]); console.log('FAIL ' + name + '\n     ' + (e.stack || e).toString().split('\n').slice(0, 4).join('\n     ')); }
}

async function open(browser, query, { dark = false } = {}) {
  const context = await browser.newContext({ colorScheme: dark ? 'dark' : 'light', viewport: { width: 1400, height: 900 } });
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
const text = page => page.evaluate(() => window.draftEditor.text);
// The writer's own change: words put in after `after` (one undoable step, as typing would be).
const writeAfter = (page, after, words) => page.evaluate(([a, w]) => { const t = window.draftEditor.text; window.draftEditor.insert(w, { at: t.indexOf(a) + a.length }); }, [after, words]);
async function simulate(page, item) {
  await page.getByRole('menuitem', { name: 'File' }).click();
  await page.getByRole('menuitem', { name: 'Simulate someone else’s save' }).hover();   // a submenu opens on hover
  await page.getByRole('menuitem', { name: item }).click();
  await page.locator('dialog.demo-notice').getByRole('button', { name: 'OK' }).click();
}
const settle = page => page.evaluate(async () => { await new Promise(r => setTimeout(r, 300)); });
const merge = page => page.locator('section.di-merge');
const live = page => merge(page).locator('[role=status]').first();

(async () => {
  const browser = await chromium.launch();

  await check('a conflict: decided by keys, Undo in the view, Accept saves, and Undo puts the text back', async () => {
    const { page, context } = await open(browser, '');
    await writeAfter(page, 'A mask changes who ', 'truly ');
    const before = await text(page);
    await simulate(page, 'In the sentence you changed (a conflict)');
    await page.locator('.di-head').getByRole('button', { name: 'Save' }).click();
    await merge(page).waitFor({ state: 'visible' });
    assert.match(await merge(page).locator('.di-m-summary').innerText(), /1 needs you/);
    const accept = merge(page).getByRole('button', { name: 'Accept the merge' });
    assert.equal(await accept.isDisabled(), true, 'Accept is off while a conflict is undecided');
    assert.match(await merge(page).locator('.di-m-why').innerText(), /1 conflict to decide/);
    // Yours, theirs, and the original side by side, the differing words marked.
    const cols = merge(page).locator('.di-m-conflict .di-m-col h4');
    assert.deepEqual(await cols.allTextContents(), ['Yours', 'Theirs', 'What it was'], 'three columns');
    assert.ok(await merge(page).locator('.di-m-mine ins').count() > 0, 'yours shows what you inserted');
    assert.ok(await merge(page).locator('.di-m-theirs ins').count() > 0, 'theirs shows what they inserted');
    // What merged on its own is there too, collapsed.
    await merge(page).locator('.di-m-review summary').click();
    assert.match(await merge(page).locator('.di-m-review').innerText(), /checked again against the sources/);
    // Keys: N to the conflict, 2 takes theirs; the live region says so; ⌘Z (Ctrl+Z) undoes the choice.
    await merge(page).locator('h2').focus();
    await page.keyboard.press('n');
    assert.match(await page.evaluate(() => document.activeElement.textContent), /Conflict 1 of 1/);
    await page.keyboard.press('2');
    await page.waitForTimeout(80);
    assert.match(await live(page).innerText(), /Conflict 1 settled: took theirs/);
    assert.equal(await accept.isDisabled(), false, 'Accept is on once every conflict is decided');
    assert.match(await merge(page).locator('.di-m-conflict .di-m-state').first().innerText(), /Decided: took theirs/);
    await page.keyboard.press('Control+z');
    assert.equal(await accept.isDisabled(), true, 'undone: undecided again');
    await page.keyboard.press('Control+Shift+z');
    assert.equal(await accept.isDisabled(), false, 'redone');
    // Edit: E opens a box holding yours; Use these words settles it with the person's own wording.
    await merge(page).getByRole('button', { name: 'Edit…' }).focus();
    await page.keyboard.press('e');
    const box = merge(page).getByLabel('Your own wording for this place');
    await box.waitFor();
    assert.match(await box.inputValue(), /^A mask changes who truly may speak/);
    await box.fill('A mask changes who may speak, and when.');
    await merge(page).getByRole('button', { name: 'Use these words' }).click();
    assert.match(await merge(page).locator('.di-m-conflict .di-m-state').first().innerText(), /your own wording/);
    await merge(page).getByRole('button', { name: 'Undo', exact: true }).click();
    await merge(page).getByRole('button', { name: 'Keep yours' }).click();
    assert.equal(await merge(page).getByRole('button', { name: 'Keep yours' }).getAttribute('aria-pressed'), 'true');
    await accept.click();
    await merge(page).waitFor({ state: 'hidden' });
    await page.waitForFunction(() => /Saved/.test(document.querySelector('.di-status').textContent));
    const after = await text(page);
    assert.match(after, /A mask changes who truly may speak/, 'your words kept');
    assert.match(after, /checked again against the sources/, 'their change elsewhere brought in');
    assert.doesNotMatch(after, /In short/, 'their wording of your sentence not taken');
    // Undo in the text puts back the text as it was before the merge.
    await page.evaluate(() => window.draftEditor.focus());
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(100);
    const undone = await text(page);
    if (undone !== before) { const i = [...undone].findIndex((c, k) => c !== before[k]); console.log('     differs at', i, JSON.stringify(undone.slice(i - 40, i + 80)), '\n     expected', JSON.stringify(before.slice(i - 40, i + 80))); }
    assert.equal(undone, before);
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('a newer version offered while writing; a clean merge is one click, and the next Save goes through', async () => {
    const { page, context } = await open(browser, '?tidy=off&look=plain', { dark: true });   // the plain text box, dark, and the editor's own colours (look.js)
    await writeAfter(page, 'A mask changes who ', 'truly ');
    await simulate(page, 'In another paragraph (merges on its own)');
    const bar = page.locator('.di-offer');
    await bar.waitFor({ state: 'visible' });
    assert.match(await bar.innerText(), /Ana \(simulated\) saved a newer version/);
    await bar.getByRole('button', { name: 'Bring in their changes' }).click();
    await merge(page).waitFor({ state: 'visible' });
    assert.match(await merge(page).locator('.di-m-summary').innerText(), /none need you/);
    assert.equal(await merge(page).locator('.di-m-conflict').count(), 0);
    assert.equal(await merge(page).locator('.di-m-review').getAttribute('open'), null, 'collapsed');
    const accept = merge(page).getByRole('button', { name: 'Accept the merge' });
    assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Accept the merge', 'focus is on Accept: one click (or Enter)');
    // Dark: the panel follows the editor's dark tokens.
    const bg = await merge(page).evaluate(n => getComputedStyle(n).backgroundColor);
    assert.equal(bg, 'rgb(23, 22, 20)');
    await accept.click();
    await merge(page).waitFor({ state: 'hidden' });
    const after = await text(page);
    assert.match(after, /truly may speak/); assert.match(after, /checked again against the sources/);
    await page.locator('.di-head').getByRole('button', { name: 'Save' }).click();
    await page.waitForFunction(() => /Saved/.test(document.querySelector('.di-status').textContent));
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('an audience conflict says who will read each choice before it is answered; the answer confirms it', async () => {
    const { page, context } = await open(browser, '?sample=members');
    await writeAfter(page, 'Members asked for the workshop to run again in the spring.', ' The hall is booked for 12 April.');
    await simulate(page, 'Opening the members’ part to everyone');
    await page.locator('.di-head').getByRole('button', { name: 'Save' }).click();
    await merge(page).waitFor({ state: 'visible' });
    const card = merge(page).locator('.di-m-conflict').first();
    assert.match(await card.locator('h3').innerText(), /Words would change who can read them/);
    assert.match(await card.locator('.di-m-written').innerText(), /yours: members only/);
    const readers = await card.locator('.di-m-readers').innerText();
    assert.match(readers, /Keep yours: everyone/);
    assert.match(readers, /Keep the original: members only|Take theirs: everyone/);
    const accept = merge(page).getByRole('button', { name: 'Accept the merge' });
    assert.equal(await accept.isDisabled(), true);
    await card.getByRole('button', { name: 'Keep yours' }).click();
    assert.equal(await accept.isDisabled(), false, 'the answer, with its readers shown, confirms the change it makes');
    assert.match(await merge(page).locator('.di-m-audience').innerText(), /Confirmed by your answer/);
    await accept.click();
    await merge(page).waitFor({ state: 'hidden' });
    await page.waitForFunction(() => /Saved/.test(document.querySelector('.di-status').textContent));

    // Compare two versions (the Versions panel, on the merge engine's compare).
    await page.getByRole('menuitem', { name: 'File' }).click();
    await page.getByRole('menuitem', { name: 'Versions…' }).click();
    const panel = page.locator('section.di-versions');
    await panel.waitFor({ state: 'visible' });
    // Two selected, then the bar's Compare: a dialog over the list.
    await panel.locator('.di-v-row .di-v-check').nth(0).click();
    await panel.locator('.di-v-row .di-v-check').nth(1).click();
    await panel.locator('[data-tool=compare]').click();
    const two = panel.locator('.di-v-two[open]');
    const n = await two.locator('select').first().locator('option').count();
    assert.ok(n >= 2, 'at least two versions to compare');
    await two.locator('select').first().selectOption({ index: n - 1 });   // the oldest
    await two.getByRole('button', { name: 'Compare', exact: true }).click();
    await page.waitForFunction(() => /From the first to the second/.test(document.querySelector('.di-v-two .di-v-summary').textContent));
    assert.ok(await two.locator('.di-v-diff ins, .di-v-diff del').count() > 0, 'the words that differ are marked');
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('a second round: someone saves again before the merged text is saved; decisions stand, only what is new comes back', async () => {
    const { page, context } = await open(browser, '');
    await writeAfter(page, 'A mask changes who ', 'truly ');
    await simulate(page, 'In the sentence you changed (a conflict)');
    await page.locator('.di-head').getByRole('button', { name: 'Save' }).click();
    await merge(page).waitFor({ state: 'visible' });
    await merge(page).getByRole('button', { name: 'Keep yours' }).click();
    // Ana saves again, while the view is open.
    await simulate(page, 'In another paragraph (merges on its own)');
    await merge(page).getByRole('button', { name: 'Accept the merge' }).click();
    await page.waitForFunction(() => /Someone saved again/.test(document.querySelector('section.di-merge:not([hidden]) .di-m-intro')?.textContent || ''));
    assert.equal(await merge(page).locator('.di-m-conflict').count(), 0, 'nothing that needs you: your decision is in the text');
    await merge(page).getByRole('button', { name: 'Accept the merge' }).click();
    await page.waitForFunction(() => /Saved/.test(document.querySelector('.di-status').textContent));
    const after = await text(page);
    assert.match(after, /truly may speak/);
    assert.equal((after.match(/checked again against the sources/g) || []).length, 2, 'both of her later changes are in');
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('Undo this version’s changes takes out what one version changed and keeps what came after', async () => {
    const { page, context } = await open(browser, '');
    await writeAfter(page, 'A mask changes who ', 'truly ');
    await page.evaluate(() => window.draftEditor.saveVersion('first change'));
    await writeAfter(page, 'In the threshold between one state and the next', ', always');
    await page.evaluate(() => window.draftEditor.saveVersion('second change'));
    await settle(page);
    await page.getByRole('menuitem', { name: 'File' }).click();
    await page.getByRole('menuitem', { name: 'Versions…' }).click();
    const panel = page.locator('section.di-versions');
    await panel.locator('.di-v-item[aria-label*="first change"]').first().click();
    await panel.getByRole('button', { name: 'Undo this version’s changes' }).click();
    await merge(page).waitFor({ state: 'visible' });
    assert.match(await merge(page).locator('h2').innerText(), /Undo the changes of the version of/);
    assert.match(await merge(page).locator('.di-m-summary').innerText(), /none need you/);
    await merge(page).getByRole('button', { name: 'Undo its changes' }).click();
    await merge(page).waitFor({ state: 'hidden' });
    const after = await text(page);
    assert.doesNotMatch(after, /truly/, 'the first change is undone');
    assert.match(after, /the next, always/, 'the later change stays');
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  // Pictures for a person to look at (light and dark), in the scratch folder given, if any.
  if (process.env.SHOTS) for (const dark of [false, true]) {
    const { page, context } = await open(browser, '?sample=members', { dark });
    await writeAfter(page, 'Members asked for the workshop to run again in the spring.', ' The hall is booked for 12 April.');
    await writeAfter(page, 'Everyone who came to the workshop on Saturday', ' afternoon');
    await simulate(page, 'Opening the members’ part to everyone');
    await page.locator('.di-head').getByRole('button', { name: 'Save' }).click();
    await merge(page).waitFor({ state: 'visible' });
    await page.screenshot({ path: `${process.env.SHOTS}/merge-${dark ? 'dark' : 'light'}.png`, fullPage: false });
    await context.close();
  }

  await browser.close();
  const failed = results.filter(r => r[0] !== 'ok').length;
  console.log(`\n${results.length - failed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
