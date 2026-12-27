// A browser check of what a host trial found (contamination's writing desk, Dec 2026), in headless Chromium, on a
// host-like page (host-trial.html: a strict policy without blob:, and page CSS for every textarea, input, label, and
// heading in its panel). Not part of `npm test`, which runs on Node alone. Serve the repository first:
//   NO_OPEN=1 node scripts/serve.js 8830 &
//   node test/browser/host-trial.check.cjs       (DRAFT_URL=… for another address)
// Synthetic text only.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

const BASE = process.env.DRAFT_URL || 'http://localhost:8830/test/browser/host-trial.html';
const results = [];
async function check(name, fn) {
  try { await fn(); results.push(['ok', name]); console.log('ok   ' + name); }
  catch (e) { results.push(['FAIL', name]); console.log('FAIL ' + name + '\n     ' + (e.stack || e).toString().split('\n').slice(0, 5).join('\n     ')); }
}
async function open(browser, query = '', viewport = { width: 1280, height: 900 }) {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' || /Content Security Policy|violates/.test(m.text())) errors.push(m.text()); });
  await page.goto(BASE + query, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.draftEditor);
  await page.evaluate(() => window.draftEditor.ready);
  page.errors = errors;
  return { page, context };
}
const caretAt = (page, needle, extra = 1) => page.evaluate(([n, x]) => {
  const s = document.querySelector('.di-source'); s.focus(); const at = s.value.indexOf(n) + x; s.setSelectionRange(at, at);
}, [needle, extra]);
const menu = (page, name) => page.locator('.di-menubar > .di-view > .di-menu-button', { hasText: name });

(async () => {
  const browser = await chromium.launch();

  await check('a citation with two cue: opens saying so; Save is available and writes one cue', async () => {
    const { page, context } = await open(browser);
    await caretAt(page, '{cite bell', 3);
    await page.keyboard.press('Control+e');
    const dlg = page.locator('dialog.di-dialog[open]');
    await dlg.waitFor();
    assert.match(await dlg.locator('.di-repair').innerText(), /second cue/);
    assert.equal(await dlg.locator('.di-repair').isVisible(), true);
    const save = dlg.locator('button[type=submit]');
    assert.equal(await save.getAttribute('aria-disabled'), null, 'Save is available');
    await save.click();
    const v = await page.evaluate(() => window.draftEditor.text);
    // The first is kept: since #122 a cue the marker has is the writer's own, so it isn't replaced by the description.
    assert.match(v, /\{cite bell-1992-ritual \| cue:"Bell \(1992\)"\}/);
    assert.equal((v.match(/cue:/g) || []).length, 1);
    await context.close();
  });

  await check('a new citation from the toolbar writes one cue', async () => {
    const { page, context } = await open(browser);
    await caretAt(page, 'and more', 0);
    await page.locator('.di-row-insert button[data-cmd=citation]').click();
    const dlg = page.locator('dialog.di-dialog[open]');
    await dlg.locator('select').first().selectOption('turner-1969-ritual');
    await dlg.locator('button[type=submit]').click();
    const v = await page.evaluate(() => window.draftEditor.text);
    assert.match(v, /\{cite turner-1969-ritual \| cue:"Turner 1969"\}/);
    await context.close();
  });

  await check('Cross-reference lists a figure while the Figure block is off', async () => {
    const { page, context } = await open(browser);
    await caretAt(page, 'and more', 0);
    await menu(page, 'Insert').click();
    await page.locator('.di-menu [data-cmd=reference]').click();
    const dlg = page.locator('dialog.di-ref-dialog[open]');
    await dlg.waitFor();
    const opts = await dlg.locator('.di-ref-option').allInnerTexts();
    assert.ok(opts.some(t => /Figure 1/.test(t) && /fig:demo/.test(t)), opts.join(' / '));
    assert.ok(opts.some(t => /Eq\. 1/.test(t)), 'and the equation');
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('insert and layouts: turned-off items leave the menus, the row, and the keys', async () => {
    const { page, context } = await open(browser, '?insert=off');
    for (const cmd of ['table', 'footnote', 'rule', 'break-page', 'equation']) {
      assert.equal(await page.locator(`[data-cmd="${cmd}"]`).count(), 0, cmd);
    }
    await menu(page, 'Insert').click();
    const items = await page.locator('.di-menu[aria-label=Insert]').innerText();
    assert.doesNotMatch(items, /Table|Footnote|Horizontal rule|Break|Equation/);
    assert.match(items, /Citation|Cross-reference/);
    await page.keyboard.press('Escape');
    await menu(page, 'View').click();
    assert.doesNotMatch(await page.locator('.di-menu[aria-label=View]').innerText(), /Arrangement/);
    await page.keyboard.press('Escape');
    await caretAt(page, 'and more', 0);
    await page.keyboard.press('Control+m');
    await page.waitForTimeout(300);
    assert.equal(await page.locator('dialog.di-equation-dialog[open]').count(), 0, '⌘M is gone');
    await page.evaluate(() => window.draftEditor.setLayout('split'));
    assert.equal(await page.evaluate(() => document.querySelector('.di-editor').dataset.layout), 'write', 'setLayout keeps to the layouts given');
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('the Figure dialog on a js: source with no renderer shows a note, never an image load (no CSP report)', async () => {
    const { page, context } = await open(browser, '?blocks=both');
    await caretAt(page, '{figure js', 2);
    await page.keyboard.press('Control+e');
    const dlg = page.locator('dialog.di-jsfig-dialog[open]');
    await dlg.waitFor();
    await page.waitForTimeout(300);
    assert.match(await dlg.locator('.di-jsfig-shown').innerText(), /js:demo-chart/);
    assert.match(await dlg.locator('.di-jsfig-params').textContent(), /kept exactly as written/);
    assert.equal(await page.locator('img[src^="js:"]').count(), 0);
    assert.equal(await dlg.locator('button[type=submit]').getAttribute('aria-disabled'), 'true', 'opening changes nothing');
    assert.deepEqual(page.errors, [], 'no CSP violation');
    await context.close();
  });

  await check('the Equation dialog fits a 900 px window, its buttons in view; a long equation starts at its left edge', async () => {
    const { page, context } = await open(browser);
    await caretAt(page, '\\Delta', 0);
    await page.keyboard.press('Control+m');
    const dlg = page.locator('dialog.di-equation-dialog[open]');
    await dlg.waitFor();
    await page.waitForTimeout(200);
    const box = await dlg.boundingBox();
    assert.ok(box.y >= 0 && box.y + box.height <= 900, `dialog ${box.y}–${box.y + box.height}`);
    const save = await dlg.locator('.di-actions button[type=submit]').boundingBox();
    assert.ok(save.y + save.height <= box.y + box.height && save.y >= box.y, 'Save inside the visible dialog');
    const fit = await page.evaluate(() => {
      const shown = document.querySelector('.di-eq-shown'), inner = shown.firstElementChild;
      return { over: shown.scrollWidth > shown.clientWidth, left: inner.getBoundingClientRect().left - shown.getBoundingClientRect().left, jc: getComputedStyle(shown).justifyContent };
    });
    assert.match(fit.jc, /safe center/);
    if (fit.over) assert.ok(fit.left >= 0, `the start is reachable (offset ${fit.left})`);
    // Host CSS doesn't reach the dialog's controls or title.
    const st = await page.evaluate(() => {
      const t = getComputedStyle(document.querySelector('.di-eq-tex')), h = getComputedStyle(document.querySelector('.di-equation-dialog h2'));
      const l = getComputedStyle(document.querySelector('.di-eq-sides label')), cap = document.querySelector('.di-eq-caption');
      const name = getComputedStyle(document.querySelector('#di-eq-name'));
      return { pad: t.paddingTop, border: t.borderTopWidth, minH: t.minHeight, h2: h.fontSize, h2t: h.textTransform, lab: l.fontSize, labelGap: Math.abs(document.querySelector('.di-eq-sides label').getBoundingClientRect().top - cap.getBoundingClientRect().top), namePad: name.paddingTop, nameSize: name.fontSize, nameMargin: name.marginTop };
    });
    assert.equal(st.border, '1px');
    assert.notEqual(st.pad, '20px');
    assert.ok(parseFloat(st.h2) > 19, 'the title keeps its size, not the host\'s 1rem: ' + st.h2);
    assert.equal(st.h2t, 'none');
    assert.notEqual(st.lab, '9px');
    assert.ok(st.labelGap <= 2, `LaTeX and How it reads line up (${st.labelGap}px)`);
    assert.notEqual(st.namePad, '18px'); assert.notEqual(st.nameSize, '22px'); assert.equal(st.nameMargin, '0px');
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check("'input' comes at every keystroke; 'change' after the pause; 'selection' follows the caret", async () => {
    const { page, context } = await open(browser);
    await caretAt(page, 'and more', 0);
    await page.evaluate(() => { window.heard.selection.length = 0; });
    await page.keyboard.type('x');
    const at = await page.evaluate(() => ({ input: window.heard.input.length, change: window.heard.change.length }));
    assert.equal(at.input, 1, 'input at once');
    assert.equal(at.change, 0, 'change waits');
    await page.waitForTimeout(400);
    assert.equal(await page.evaluate(() => window.heard.change.length), 1);
    const sel = await page.evaluate(() => window.heard.selection.at(-1));
    const want = await page.evaluate(() => window.draftEditor.text.indexOf('xand more') + 1);
    assert.deepEqual([sel.start, sel.end, sel.line], [want, want, 3]);
    await page.keyboard.press('ArrowLeft');
    assert.equal(await page.evaluate(() => window.heard.selection.at(-1).start), want - 1);
    await context.close();
    const z = await open(browser, '?delay=0');
    await caretAt(z.page, 'and more', 0);
    await z.page.keyboard.type('y');
    assert.equal(await z.page.evaluate(() => window.heard.change.length), 1, 'changeDelay: 0 reports at once');
    await z.context.close();
  });

  await browser.close();
  const failed = results.filter(r => r[0] !== 'ok').length;
  console.log(`\n${results.length - failed} of ${results.length} passed`);
  process.exit(failed ? 1 : 0);
})();
