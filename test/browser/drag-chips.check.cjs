// A browser check of moving chips in Tidy view, in headless Chromium (not part of `npm test`, which runs on Node
// alone). Serve the repository first, then run this:
//   NO_OPEN=1 node scripts/serve.js 8840 &
//   node test/browser/drag-chips.check.cjs       (DRAFT_URL=… for another address; SHOT=file.png for a screenshot)
// It needs Playwright (require('playwright')) with its Chromium. Under the demo's strict Content Security Policy:
// dragging a citation chip into another sentence (the drop marker shows; the tag's bytes are kept), dragging a
// {break page} chip to another paragraph gap, one Undo per move, Escape cancelling a drag, a click still opening the
// form, a box's start refused below its end, Alt+Shift+Arrow moving a chip and saying so, and footnotes: a reference
// shows its number, a click (or Enter) goes to its note, the note's chip goes back, a reference drags, Find marks them,
// and plain view shows them as written (FNSHOT=file.png for a screenshot of the footnote chips).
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

  // Footnotes: a reference shows its number; a click goes to the note (the cursor after its "[^b]:"); the note's
  // chip goes back; a reference drags like a citation; the text never changes by being shown.
  const FN = 'The bell tolls.[^b] Nobody answers it[^a].\n\n[^a]: The second note.\n[^b]: The bell is *cracked*, they say.\n';
  await check('a footnote reference is a chip showing its number, the note on hover', async () => {
    await page.evaluate(t => { window.draftEditor.text = t; }, FN);
    await page.waitForTimeout(200);
    const refs = page.locator('.di-tidy-host >> .di-tidy-footnote');
    assert.equal(await refs.count(), 2);
    assert.deepEqual(await refs.evaluateAll(els => els.map(e => e.dataset.words)), ['1', '2'], 'numbered in order of use');
    // Its name says how to open it; its note is in its description, the tooltip shown on hover (explain.js).
    assert.match(await refs.first().getAttribute('aria-label'), /^Footnote 1: “The bell is cracked, they say\.”/);
    assert.match(await refs.first().getAttribute('aria-description'), /^Footnote 1, which reads “The bell is cracked, they say\.”/);
    assert.equal(await page.locator('.di-tidy-host >> .di-tidy-footnote-def').count(), 2);
    assert.deepEqual(await page.locator('.di-tidy-host >> .di-tidy-footnote-def').evaluateAll(els => els.map(e => e.dataset.words)), ['2', '1']);
    assert.equal(await text(page), FN, 'showing chips changes nothing');
    if (process.env.FNSHOT) await page.locator('.di-tidy-host').screenshot({ path: process.env.FNSHOT });
  });

  await check('clicking a footnote goes to its note, ready to edit; the note’s chip goes back', async () => {
    await chip(page, 'footnote').click();
    await page.waitForTimeout(150);
    const sel = () => page.evaluate(() => document.querySelector('.di-tidy-host').tidyView.state.selection.main.head);
    assert.equal(await sel(), FN.indexOf('[^b]: ') + 6, 'the cursor is at the start of the note’s text');
    assert.equal(await page.locator('dialog[open]').count(), 0, 'no dialog');
    assert.match(await page.locator('.di-sr[role=status]').textContent(), /Footnote 1/);
    await page.keyboard.type('Old: ');
    assert.equal(await text(page), FN.replace('[^b]: The bell', '[^b]: Old: The bell'), 'typed straight into the note');
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(100);
    assert.equal(await text(page), FN);
    await page.locator('.di-tidy-host >> .di-tidy-footnote-def').nth(1).click();
    await page.waitForTimeout(150);
    assert.equal(await sel(), FN.indexOf('[^b]') + 4, 'back to just after where it’s used');
  });

  await check('Enter just before a footnote chip goes to the note too', async () => {
    await page.evaluate(n => { const v = document.querySelector('.di-tidy-host').tidyView; v.focus(); v.dispatch({ selection: { anchor: n } }); }, FN.indexOf('[^a]'));
    await page.keyboard.press('Enter');
    await page.waitForTimeout(100);
    assert.equal(await page.evaluate(() => document.querySelector('.di-tidy-host').tidyView.state.selection.main.head), FN.indexOf('[^a]: ') + 6);
    assert.equal(await text(page), FN);
  });

  await check('a footnote chip drags like a citation, hugging the word before it; a note’s chip stays put', async () => {
    await drag(page, await centre(chip(page, 'footnote')), await pointAt(page, FN.indexOf(' answers')));
    assert.equal(await text(page), FN.replace('tolls.[^b] Nobody', 'tolls. Nobody[^b]'));
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(100);
    assert.equal(await text(page), FN);
    const def = page.locator('.di-tidy-host >> .di-tidy-footnote-def').first();
    await drag(page, await centre(def), await pointAt(page, FN.indexOf('Nobody')));
    assert.equal(await text(page), FN, 'the note’s marker isn’t moved');
  });

  await check('Find marks a match inside a footnote chip', async () => {
    await page.evaluate(() => document.querySelector('.di-tidy-host').tidyView.focus());
    await page.keyboard.press('Control+f');
    await page.keyboard.type('[^a]');
    await page.waitForTimeout(200);
    const hit = await page.evaluate(() => document.querySelector('.di-tidy-host').shadowRoot.querySelectorAll('.di-find-hit .di-tidy-footnote, .di-find-hit .di-tidy-footnote-def').length);
    assert.equal(hit, 2, 'the reference and the note’s marker are both marked');
    await page.locator('.di-fd-q').focus();
    await page.keyboard.press('Escape');
    assert.equal(await text(page), FN);
  });

  await check('plain (non-Tidy) view shows footnotes as written', async () => {
    const p2 = await context.newPage();
    await p2.goto(BASE + '?versions=off&layout=write&tidy=off', { waitUntil: 'networkidle' });
    await p2.waitForFunction(() => window.draftEditor);
    await p2.evaluate(() => window.draftEditor.ready);
    await p2.evaluate(t => { window.draftEditor.text = t; }, FN);
    assert.equal(await p2.locator('textarea.di-source').inputValue(), FN);
    assert.equal(await p2.locator('.di-tidy-footnote').count(), 0);
    await p2.close();
  });

  await check('nothing refused by the security policy, no errors', async () => { assert.deepEqual(page.errors, []); });
  await context.close();
  await browser.close();
  const failed = results.filter(r => r[0] !== 'ok').length;
  console.log(`\n${results.length - failed} of ${results.length} passed`);
  process.exit(failed ? 1 : 0);
})();
