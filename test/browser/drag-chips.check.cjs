// A browser check of moving chips in Tidy view, in headless Chromium (not part of `npm test`, which runs on Node
// alone). Serve the repository first, then run this:
//   NO_OPEN=1 node scripts/serve.js 8840 &
//   node test/browser/drag-chips.check.cjs       (DRAFT_URL=… for another address; SHOT=file.png for a screenshot)
// It needs Playwright (require('playwright')) with its Chromium. Under the demo's strict Content Security Policy:
// dragging a citation chip into another sentence (the drop marker shows; the tag's bytes are kept), dragging a
// {break page} chip to another paragraph gap, one Undo per move, Escape cancelling a drag, a click still opening the
// form, a box's start refused below its end, and Alt+Shift+Arrow moving a chip and saying so.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

const BASE = process.env.DRAFT_URL || 'http://localhost:8840/demo/editor/';
const results = [];
async function check(name, fn) {
  try { await fn(); results.push(['ok', name]); console.log('ok   ' + name); }
  catch (e) { results.push(['FAIL', name]); console.log('FAIL ' + name + '\n     ' + (e.stack || e).toString().split('\n').slice(0, 4).join('\n     ')); }
}
const CITE = '{cite bell-1992 | cue:"Bell 1992" | page:94 | odd:"kept"}';
const TEXT = `The bell tolls twice beneath the water ${CITE}. Nobody answers it.\n\n{break page}\n\nThe crypt is dry inside. Its door is bent open.\n\nThe village leaves salt on the bank.\n`;

async function open(browser) {
  const context = await browser.newContext({ viewport: { width: 1200, height: 800 }, deviceScaleFactor: 2 });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' || /Content Security Policy/i.test(m.text())) errors.push(m.text()); });
  await page.goto(BASE + '?versions=off&layout=write', { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.draftEditor);
  await page.evaluate(() => window.draftEditor.ready);
  await page.evaluate(t => { window.draftEditor.text = t; }, TEXT);
  await page.waitForTimeout(200);
  page.errors = errors;
  return { page, context };
}
const text = page => page.evaluate(() => window.draftEditor.text);
const chip = (page, kind) => page.locator(`.di-tidy-host >> .di-tidy-${kind}`).first();
// The screen point of a text offset, from CodeMirror.
const pointAt = (page, at) => page.evaluate(n => {
  const v = document.querySelector('.di-tidy-host').tidyView, c = v.coordsAtPos(n);
  return { x: c.left + 1, y: (c.top + c.bottom) / 2 };
}, at);
const lineTop = (page, at) => page.evaluate(n => {
  const v = document.querySelector('.di-tidy-host').tidyView, b = v.lineBlockAt(n), r = v.contentDOM.getBoundingClientRect();
  return { x: r.left + 120, y: v.documentTop + b.top + 3 };
}, at);
async function drag(page, from, to, { steps = 8, hold, shot } = {}) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 3, from.y, { steps: 2 });
  await page.mouse.move(to.x, to.y, { steps });
  if (hold) await hold();
  if (shot) await page.screenshot({ path: shot });
  await page.mouse.up();
  await page.waitForTimeout(120);
}
const centre = async loc => { const b = await loc.boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };

(async () => {
  const browser = await chromium.launch();
  const { page, context } = await open(browser);

  await check('a click on a chip still opens its form', async () => {
    await chip(page, 'citation').click();
    const d = page.locator('dialog[open]');
    await d.waitFor({ timeout: 3000 });
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);
    assert.equal(await text(page), TEXT, 'opening and cancelling changes nothing');
  });

  await check('dragging a citation chip into another sentence moves its exact text, with a drop marker', async () => {
    const t = await text(page);
    const to = await pointAt(page, t.indexOf(' Its door') - 1);   // inside "inside", snapped to its end
    await drag(page, await centre(chip(page, 'citation')), to, {
      hold: async () => {
        assert.equal(await page.locator('.di-tidy-host >> .di-tidy-drop').isVisible(), true, 'the drop marker shows');
        assert.equal(await page.locator('.di-tidy-host >> .di-tidy-dragging').count(), 1, 'the chip is marked as moving');
      },
      shot: process.env.SHOT
    });
    const now = await text(page);
    assert.equal(now, TEXT.replace(' ' + CITE, '').replace('dry inside.', `dry inside ${CITE}.`));
    assert.equal(now.split(CITE).length, 2, 'the tag appears once, byte for byte');
    assert.equal(await page.locator('.di-tidy-host >> .di-tidy-drop').isVisible(), false, 'the marker goes');
  });

  await check('one Undo puts it back', async () => {
    await page.evaluate(() => window.draftEditor.undo ? window.draftEditor.undo() : document.querySelector('.di-tidy-host').tidyView.focus());
    if (await text(page) !== TEXT) { await page.keyboard.press('Control+z'); await page.waitForTimeout(100); }
    assert.equal(await text(page), TEXT);
  });

  await check('Escape cancels a drag', async () => {
    const t = await text(page);
    await drag(page, await centre(chip(page, 'citation')), await pointAt(page, t.indexOf('salt')), {
      hold: async () => { await page.keyboard.press('Escape'); await page.waitForTimeout(50); assert.equal(await page.locator('.di-tidy-host >> .di-tidy-drop').isVisible(), false); }
    });
    assert.equal(await text(page), TEXT);
    assert.equal(await page.locator('dialog[open]').count(), 0, 'and no form opens');
  });

  await check('dragging a {break page} chip moves its line to another paragraph gap', async () => {
    const t = await text(page);
    await drag(page, await centre(chip(page, 'break')), await lineTop(page, t.indexOf('The village')));
    assert.equal(await text(page), 'The bell tolls twice beneath the water ' + CITE + '. Nobody answers it.\n\nThe crypt is dry inside. Its door is bent open.\n\n{break page}\n\nThe village leaves salt on the bank.\n');
  });

  await check('Undo takes the break back in one step', async () => {
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(100);
    assert.equal(await text(page), TEXT);
  });

  await check('Alt+Shift+Right moves a citation to the next word edge, and a screen reader hears where', async () => {
    await page.evaluate(([n]) => { const v = document.querySelector('.di-tidy-host').tidyView; v.focus(); v.dispatch({ selection: { anchor: n } }); }, [TEXT.indexOf('{cite')]);
    await page.keyboard.press('Alt+Shift+ArrowRight');
    await page.waitForTimeout(100);
    assert.equal(await text(page), TEXT.replace(` ${CITE}. Nobody`, `. ${CITE} Nobody`), 'past the full stop');
    await page.keyboard.press('Alt+Shift+ArrowRight');
    await page.waitForTimeout(100);
    assert.equal(await text(page), TEXT.replace(` ${CITE}. Nobody`, `. Nobody ${CITE}`), 'past “Nobody”');
    await page.waitForTimeout(100);
    assert.match(await page.locator('.di-sr[role=status]').textContent(), /Moved Citation .*after “Nobody”/);
    await page.keyboard.press('Alt+Shift+ArrowLeft');
    await page.keyboard.press('Alt+Shift+ArrowLeft');
    await page.waitForTimeout(100);
    assert.equal(await text(page), TEXT, 'and back');
  });

  await check('Alt+Shift+Down moves a break past the next paragraph', async () => {
    await page.evaluate(n => { const v = document.querySelector('.di-tidy-host').tidyView; v.focus(); v.dispatch({ selection: { anchor: n } }); }, TEXT.indexOf('{break'));
    await page.keyboard.press('Alt+Shift+ArrowDown');
    await page.waitForTimeout(100);
    assert.match(await text(page), /bent open\.\n\n\{break page\}\n\nThe village/);
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(100);
    assert.equal(await text(page), TEXT);
  });

  await check('a box’s start dragged below its end is refused, with a note', async () => {
    const B = 'Intro.\n\n{box note}\nInside.\n{box end}\n\nAfter the box.\n';
    await page.evaluate(t => { window.draftEditor.text = t; }, B);
    await page.waitForTimeout(150);
    await drag(page, await centre(chip(page, 'box')), await lineTop(page, B.indexOf('After')));
    assert.equal(await text(page), B);
    assert.match(await page.locator('.di-tidy-host >> .di-tidy-note').textContent(), /start has to stay above its end/);
    // Holding Alt moves the whole box.
    await page.keyboard.down('Alt');
    await drag(page, await centre(chip(page, 'box')), await lineTop(page, B.length - 2));
    await page.keyboard.up('Alt');
    assert.equal(await text(page), 'Intro.\n\nAfter the box.\n\n{box note}\nInside.\n{box end}\n');
  });

  await check('nothing refused by the security policy, no errors', async () => { assert.deepEqual(page.errors, []); });
  await context.close();
  await browser.close();
  const failed = results.filter(r => r[0] !== 'ok').length;
  console.log(`\n${results.length - failed} of ${results.length} passed`);
  process.exit(failed ? 1 : 0);
})();
