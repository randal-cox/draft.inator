// A browser check of the head's Save, Revert, and Discard changes… states, and of a failed save's message, driven as a
// person drives them, in the default (Tidy) view, in Chromium and WebKit (not part of `npm test`, which runs on Node
// alone). Serve the repository first, then run this:
//   NO_OPEN=1 node scripts/serve.js 8953 &
//   DRAFT_URL=http://localhost:8953/demo/editor/ node test/browser/edit-states.check.cjs              (both engines)
//   BROWSER=webkit DRAFT_URL=http://localhost:8953/demo/editor/ node test/browser/edit-states.check.cjs   (one)
// It needs Playwright (require('playwright')) with its Chromium and WebKit.
//
// Randal (30 Dec 2026, ?host=close): typing didn't change how Save and Revert looked; after Revert, Discard stayed
// lit with nothing to discard; after ⌘S, Save's look didn't change; a failed Done just sat there. Earlier checks
// passed while the page looked wrong, so this one asserts only on what is visible: aria-disabled, the classes, the
// computed look (lit and dimmed must differ in both themes), the message by the buttons, where the focus is, and
// whether the host's dialog is open. The two facts behind the states: Save and Revert, changed since the last save;
// Discard changes…, changed since the editor opened.
const playwright = require('playwright');
const assert = require('node:assert/strict');

const BASE = process.env.DRAFT_URL || 'http://localhost:8953/demo/editor/';
const ENGINES = process.env.BROWSER ? [process.env.BROWSER] : ['chromium', 'webkit'];
let failed = 0;
async function check(name, fn) {
  try { await fn(); console.log('ok   ' + name); }
  catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + (e.stack || e).toString().split('\n').slice(0, 6).join('\n     ')); }
}
async function open(browser, { query = '?host=close', colorScheme = 'light' } = {}) {
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 }, colorScheme });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(BASE + query, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.draftEditor);
  await page.evaluate(() => window.draftEditor.ready);
  await page.locator('.di-tidy-host .cm-content').waitFor();
  page.errors = errors;
  return { page, context };
}
const SEL = { save: '.di-head .di-save', revert: '.di-head .di-revert', discard: '.di-head .di-discard', done: '.di-head .di-close-done' };
// What each button shows: lit or dimmed (aria-disabled), its classes, and its computed look.
const looks = page => page.evaluate(sel => Object.fromEntries(Object.entries(sel).map(([k, q]) => {
  const b = document.querySelector(q), s = getComputedStyle(b);
  return [k, { lit: b.getAttribute('aria-disabled') !== 'true' && !b.disabled, cls: b.className, title: b.title,
    look: [s.color, s.backgroundColor, s.borderTopColor, s.borderTopStyle, s.opacity].join(' ') }];
})), SEL);
async function expect(page, want, when) {
  // States follow at once; a short wait lets a save's or revert's own work finish first.
  let got;
  for (let i = 0; i < 20; i++) {
    got = await looks(page);
    if (Object.entries(want).every(([k, v]) => got[k].lit === v)) break;
    await page.waitForTimeout(100);
  }
  const shown = Object.fromEntries(Object.entries(got).map(([k, v]) => [k, v.lit ? 'lit' : 'dimmed']));
  for (const [k, v] of Object.entries(want)) assert.equal(got[k].lit, v, `${when}: ${k} should be ${v ? 'lit' : 'dimmed'}; shown ${JSON.stringify(shown)}`);
  return got;
}
const typeAtEnd = async (page, words) => {
  await page.locator('.di-tidy-host .cm-content').click({ position: { x: 4, y: 4 } });
  await page.keyboard.press('Control+End');
  await page.keyboard.type(words);
};
const status = page => page.locator('.di-saved').textContent();
const waitStatus = (page, re) => page.waitForFunction(src => new RegExp(src).test(document.querySelector('.di-saved').textContent), re.source);
const hostDialogOpen = page => page.evaluate(() => document.querySelector('.demo-close-dialog').open);
const closes = page => page.evaluate(() => (window.demoCloses || []).length);

(async () => {
  for (const name of ENGINES) {
    const browser = await playwright[name].launch();
    const L = s => `${name}: ${s}`;

    for (const colorScheme of ['light', 'dark']) await check(L(`lit and dimmed look plainly different (${colorScheme})`), async () => {
      const { page, context } = await open(browser, { colorScheme });
      const off = await expect(page, { save: false, revert: false, discard: false, done: true }, 'opened');
      await typeAtEnd(page, ' x');
      const on = await expect(page, { save: true, revert: true, discard: true }, 'typed');
      // Not only the opacity: the words' colour and the outline's style change too.
      for (const k of ['save', 'revert', 'discard']) {
        assert.match(on[k].cls, /di-quiet/, k);
        assert.notEqual(off[k].look, on[k].look, `${k}: dimmed and lit look the same`);
        assert.match(on[k].look, / solid /, `${k} lit: a solid outline (${on[k].look})`);
        assert.match(off[k].look, / dashed /, `${k} dimmed: a dashed outline (${off[k].look})`);
        assert.notEqual(off[k].look.split(') ')[0], on[k].look.split(') ')[0], `${k}: the words change colour`);
      }
      await context.close();
    });

    await check(L('type, ⌘S, type, Revert: Save and Revert follow the last save, Discard the opening'), async () => {
      const { page, context } = await open(browser);
      await expect(page, { save: false, revert: false, discard: false, done: true }, 'opened');
      await typeAtEnd(page, ' Lit.');
      await expect(page, { save: true, revert: true, discard: true, done: true }, 'typed');
      await page.keyboard.press('ControlOrMeta+s');
      await waitStatus(page, /Saved/);
      let s = await expect(page, { save: false, revert: false, discard: true }, 'after ⌘S');
      assert.equal(s.save.title, 'No changes since your last save');
      await page.keyboard.type(' More.');
      await expect(page, { save: true, revert: true, discard: true }, 'typed after the save');
      await page.locator(SEL.revert).click();
      await page.locator('.di-revert-dialog button[type=submit]').click();
      await waitStatus(page, /Reverted/);
      await page.waitForFunction(() => !!document.activeElement?.closest('.di-tidy-host'));   // Revert gives the text the focus back
      await expect(page, { save: false, revert: false, discard: true }, 'after Revert (back to the save, which differs from the opening)');
      // Undo puts the typing back. (Redo after Undoing a Revert is left out: it brings back the text as opened, not
      // the reverted text, on main too; a separate fix. Undo and Redo are checked on a plain change below.)
      await page.keyboard.press('ControlOrMeta+z');
      await expect(page, { save: true, revert: true, discard: true }, 'after Undo');
      assert.deepEqual(page.errors, []);
      await context.close();
    });

    await check(L('type, Revert with nothing saved: back to the text as opened, so nothing to discard either'), async () => {
      const { page, context } = await open(browser);
      await typeAtEnd(page, ' Gone soon.');
      await expect(page, { save: true, revert: true, discard: true }, 'typed');
      await page.locator(SEL.revert).click();
      assert.match(await page.locator('.di-revert-dialog').textContent(), /Revert to the text as you opened it\?/);
      await page.locator('.di-revert-dialog button[type=submit]').click();
      await waitStatus(page, /Reverted/);
      await page.waitForFunction(() => !!document.activeElement?.closest('.di-tidy-host'));   // Revert gives the text the focus back
      await expect(page, { save: false, revert: false, discard: false }, 'after Revert');
      await page.keyboard.press('ControlOrMeta+z');
      await expect(page, { save: true, revert: true, discard: true }, 'after Undo');
      await context.close();
    });

    await check(L('Undo and Redo of a single change; a version restored'), async () => {
      const { page, context } = await open(browser);
      await typeAtEnd(page, 'Q');
      await expect(page, { save: true, revert: true, discard: true }, 'typed');
      await page.keyboard.press('ControlOrMeta+z');
      await expect(page, { save: false, revert: false, discard: false }, 'undone to the opening');
      await page.keyboard.press('ControlOrMeta+Shift+z');
      await expect(page, { save: true, revert: true, discard: true }, 'redone');
      await page.keyboard.press('ControlOrMeta+s');
      await waitStatus(page, /Saved/);
      await expect(page, { save: false, revert: false, discard: true }, 'saved');
      // A version restored from Versions…: one whose text isn't the current text (the text as opened, kept before the
      // first change), chosen in the panel, then Restore.
      const id = await page.evaluate(async () => {
        for (const v of (await window.draftEditor.versions.list({ limit: 50 })).items)
          if ((await window.draftEditor.versions.read(v.id)).text !== window.draftEditor.text) return v.id;
        return null;
      });
      assert.ok(id, 'a version to restore');
      await page.locator('.di-menu-button', { hasText: /^File$/ }).click();
      await page.locator('.di-menu:not([hidden]) [data-cmd=versions]').click();
      await page.locator(`.di-v-item[data-id="${id}"]`).click();
      await page.getByRole('button', { name: 'Restore this version' }).click();
      await page.locator('dialog[open] button', { hasText: /^Restore/ }).click({ timeout: 1500 }).catch(() => {});
      await waitStatus(page, /Restored/);
      await expect(page, { save: true, revert: true }, 'after a version restored');
      await context.close();
    });

    await check(L('Discard changes…: lit after typing; discarded, closed, and dimmed when shown again'), async () => {
      const { page, context } = await open(browser);
      await typeAtEnd(page, ' Throw away.');
      await expect(page, { save: true, revert: true, discard: true }, 'typed');
      await page.locator(SEL.discard).click();
      await page.locator('.di-close-dialog').waitFor({ state: 'visible' });
      await page.locator('.di-close-dialog button', { hasText: /^Discard/ }).click();
      await page.waitForFunction(() => (window.demoCloses || []).length === 1);
      await page.locator('.demo-close-edit').click();   // the host shows the editor again
      await expect(page, { save: false, revert: false, discard: false }, 'shown again after Discard');
      await context.close();
    });

    // Randal (30 Dec 2026, Safari): Revert and Save scrolled the page down, and he got into a place where he couldn't type.
    const typesOn = async (page, when) => {
      const was = await page.evaluate(() => window.draftEditor.text.length);
      await page.keyboard.type('q');
      await page.waitForTimeout(60);
      assert.equal(await page.evaluate(() => window.draftEditor.text.length), was + 1, 'typing still reaches the text ' + when);
    };
    const top = page => page.evaluate(() => Math.round(document.querySelector('.di-tidy-host').shadowRoot.querySelector('.cm-scroller').scrollTop));
    const line = (page, n) => page.locator('.di-tidy-host .cm-line').nth(n);

    await check(L('Revert, Save, and Undo keep the place, and typing goes on there'), async () => {
      const { page, context } = await open(browser);
      await line(page, 6).click();
      await page.keyboard.type('Here ');
      const at = await top(page);
      await page.locator(SEL.save).click();
      await waitStatus(page, /Saved/);
      assert.equal(await top(page), at, 'Save doesn\'t scroll');
      await typesOn(page, 'after Save is clicked');
      await page.locator(SEL.revert).click();
      await page.locator('.di-revert-dialog button[type=submit]').click();
      await waitStatus(page, /Reverted/);
      await page.waitForTimeout(250);
      assert.equal(await top(page), at, 'Revert doesn\'t scroll');
      await typesOn(page, 'after Revert');
      assert.match(await page.evaluate(() => window.draftEditor.text), /Here q/, 'the caret stayed by the same words');
      await context.close();
    });

    await check(L('a click on the head, Cancel in Discard, and the citation panel under the pointer never take typing away'), async () => {
      const { page, context } = await open(browser);
      await line(page, 6).click();
      await typesOn(page, 'at first');
      await page.locator('.di-head').click({ position: { x: 300, y: 15 } });
      await typesOn(page, 'after a click on the head\'s empty part');
      await page.locator(SEL.discard).click();
      await page.locator('.di-close-dialog button[data-choice=cancel]').click();
      await page.waitForTimeout(500);
      await typesOn(page, 'after Cancel');
      await page.mouse.move(5, 5); await page.waitForTimeout(700);   // a panel opened as the pointer crossed the preview closes
      await page.locator('.di-read a.citation-cite').first().hover();
      await page.waitForFunction(() => document.querySelector('.di-read citation-inspector')?.hasAttribute('open'));
      await typesOn(page, 'with the citation panel open under the pointer');
      await context.close();
    });

    await check(L('the citation panel itself gives the focus back to text in a shadow root (cite.inator 0.6.3, #214); a click opens it at its heading'), async () => {
      const { page, context } = await open(browser);
      await page.evaluate(() => { const h = document.querySelector('.di-tidy-host'); if (h) delete h.focus; });   // without the editor's own help
      await line(page, 6).click();
      await typesOn(page, 'at first');
      await page.mouse.move(5, 5); await page.waitForTimeout(700);
      const cite = page.locator('.di-read a.citation-cite').first(), open_ = () => page.waitForFunction(() => document.querySelector('.di-read citation-inspector')?.hasAttribute('open'));
      await cite.hover(); await open_();
      await typesOn(page, 'with the panel open under the pointer');
      await cite.click(); await open_();
      await page.waitForFunction(() => { let e = document.activeElement; while (e?.shadowRoot?.activeElement) e = e.shadowRoot.activeElement; return /^H\d$/.test(e?.tagName || '') || e?.getAttribute('role') === 'heading'; }, null, { timeout: 4000 });
      await context.close();
    });

    await check(L('a dimmed button pressed says nothing on the page; no ring round the whole editor'), async () => {
      const { page, context } = await open(browser);
      const was = await status(page);
      for (const k of ['save', 'revert', 'discard']) await page.locator(SEL[k]).click({ force: true });
      await page.waitForTimeout(200);
      assert.equal(await status(page), was);
      const look = await page.evaluate(() => { const s = getComputedStyle(document.querySelector('.di-editor')); const q = document.createElement('i'); q.style.color = 'var(--di-accent)'; document.querySelector('.di-editor').append(q); const accent = getComputedStyle(q).color; q.remove(); return { edge: s.borderTopColor, accent }; });
      assert.notEqual(look.edge, look.accent, 'the editor\'s edge is a plain line');
      await context.close();
    });

    await check(L('a failed save: Done shows why by the buttons, keeps the text and the focus; the next save clears it and Done closes'), async () => {
      const { page, context } = await open(browser);
      await page.locator('.demo-close-dialog label[for=demo-fail-save]').click();
      await typeAtEnd(page, ' These must survive.');
      const typed = await page.evaluate(() => window.draftEditor.text);
      const alert = page.locator('.di-head .di-save-error');
      assert.equal(await alert.isVisible(), false, 'no message before a failure');
      await page.locator(SEL.done).click();
      await alert.waitFor({ state: 'visible' });
      assert.equal(await alert.getAttribute('role'), 'alert');
      const words = await alert.textContent();
      assert.match(words, /^Not saved: the pretend host refused this save/, 'says it failed, with the host\'s reason');
      assert.match(words, /text is kept/); assert.match(words, /try again/);
      assert.match(await status(page), /Not saved: the pretend host refused/, 'the status line too: ' + await status(page));
      await page.waitForTimeout(500);   // long enough for a close, had one been called
      assert.equal(await hostDialogOpen(page), true, 'the editor stays open');
      assert.equal(await closes(page), 0);
      assert.equal(await page.evaluate(() => document.activeElement?.classList.contains('di-close-done')), true, 'the focus is on Done');
      assert.equal(await page.evaluate(() => window.draftEditor.text), typed, 'the text is kept');
      await expect(page, { save: true, revert: true, discard: true, done: true }, 'after the failure: still unsaved');
      // Pressed again, still failing: still said.
      await page.keyboard.press('Enter');   // Done has the focus
      await page.waitForTimeout(400);
      assert.equal(await alert.isVisible(), true, 'said again');
      // The host accepts again: Save clears the message; then Done closes.
      await page.locator('.demo-close-dialog label[for=demo-fail-save]').click();
      await page.locator(SEL.save).click();
      await waitStatus(page, /Saved/);
      assert.equal(await alert.isVisible(), false, 'cleared by the save that worked');
      await expect(page, { save: false, revert: false, discard: true }, 'after the save that worked');
      await page.locator(SEL.done).click();
      await page.waitForFunction(() => (window.demoCloses || []).length === 1);
      assert.equal(await hostDialogOpen(page), false, 'closed');
      assert.deepEqual(page.errors, []);
      await context.close();
    });

    // Randal's step 11 (dark mode): on a page set to dark over a light system, the red line kept the light red, 2:1. Every demo look,
    // light and dark, both as the system's choice and as the page's own over a light system.
    await check(L('the failed-save line is easy to read in every look, light and dark (4.5:1 or better)'), async () => {
      const low = [];
      for (const look of ['inator', 'kr', 'plain']) for (const [mode, colorScheme] of [['system', 'light'], ['system', 'dark'], ['dark', 'light']]) {
        const { page, context } = await open(browser, { query: `?host=close&look=${look}&mode=${mode}`, colorScheme });
        await page.locator('.demo-close-dialog label[for=demo-fail-save]').click();
        await typeAtEnd(page, ' Refused.');
        await page.locator(SEL.done).click();
        await page.locator('.di-head .di-save-error').waitFor({ state: 'visible' });
        const ratio = await page.evaluate(() => {
          const line = document.querySelector('.di-head .di-save-error');
          const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
          const rgb = v => { c.clearRect(0, 0, 1, 1); c.fillStyle = v; c.fillRect(0, 0, 1, 1); return [...c.getImageData(0, 0, 1, 1).data]; };
          const lum = ([r, g, b]) => [r, g, b].map(x => x / 255).map(x => (x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4)).reduce((t, x, i) => t + x * [.2126, .7152, .0722][i], 0);
          let n = line, back;
          for (; n; n = n.parentElement) { back = rgb(getComputedStyle(n).backgroundColor); if (back[3] === 255) break; }
          const [a, b] = [lum(rgb(getComputedStyle(line).color)), lum(back)].sort((x, y) => y - x);
          return (a + .05) / (b + .05);
        });
        if (ratio < 4.5) low.push(`${look}, mode ${mode}, system ${colorScheme}: ${ratio.toFixed(2)}:1`);
        await context.close();
      }
      assert.deepEqual(low, [], 'too faint');
    });

    await check(L('a failed save, then Done when the host accepts: closes'), async () => {
      const { page, context } = await open(browser);
      await page.locator('.demo-close-dialog label[for=demo-fail-save]').click();
      await typeAtEnd(page, ' Once refused.');
      await page.locator(SEL.done).click();
      await page.locator('.di-head .di-save-error').waitFor({ state: 'visible' });
      await page.locator('.demo-close-dialog label[for=demo-fail-save]').click();
      await page.locator(SEL.done).click();
      await page.waitForFunction(() => (window.demoCloses || []).length === 1);
      assert.equal(await hostDialogOpen(page), false, 'closed');
      await context.close();
    });

    await browser.close();
  }
  console.log(failed ? `${failed} failed` : 'all passed');
  process.exit(failed ? 1 : 0);
})();
