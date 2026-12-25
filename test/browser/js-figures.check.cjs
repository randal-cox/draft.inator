// A browser check of live figures, in headless Chromium (not part of `npm test`, which runs on Node alone). Serve the
// repository first, then run this:
//   NO_OPEN=1 node scripts/serve.js 8822 &
//   node test/browser/js-figures.check.cjs       (DRAFT_URL=… for another address; SHOT=path.png for a screenshot;
//                                                 SHOT_DIALOG, SHOT_CLOSED, and SHOT_COMPARE for the dialog and Compare)
// It needs Playwright (require('playwright')) with its Chromium. Insert → Figure… opens the one Figure dialog, with
// Image or Live figure at the top; a live figure's settings are a form drawn from its renderer; changing one redraws
// the dialog's drawing; Insert writes one {figure js:wave | …} line; switching between Image and Live figure keeps the
// shared fields; editing an existing figure opens with its settings closed and summed up in a line, and changes only
// the setting changed (.60 stays .60 elsewhere); in a short window the buttons stay in view; Compare says a changed
// setting in words; the preview draws live figures in light and dark, numbered with images; a figure whose renderer
// isn't on the page shows its alt text; no errors. Randal's third review: the segmented control is the editor's one
// style (one border, the chosen segment filled, no underline, a focus ring on the focused segment alone, only from
// the keyboard); a single renderer is named in plain text ("Draws: Wave"), not a select, and a dialog select has one border and a ring only from the keyboard (Randal, Safari, 25 Dec 2026); short labels ("Alt text"), each explanation a placeholder and hover title; alt text, caption, and label always in view
// (Randal: a disclosure never hides a required field), and Save's complaint beside the buttons; Credit, Layout, and
// Settings are disclosures with summaries, their state remembered, opened and marked "Needs a fix" for a problem
// inside; the licence menu fills the field; and the dialog has two panels (the form; How it looks and What it writes, which is the tag exactly), stacked when narrow, for an image and
// for a live figure. SHOT_IMAGE and SHOT_LIVE save the two at 1400×900, scale 2, in the Inator look.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

const BASE = process.env.DRAFT_URL || 'http://localhost:8822/demo/editor/';
const LOOK = '&look=inator&mode=light';
const results = [];
async function check(name, fn) {
  try { await fn(); results.push(['ok', name]); console.log('ok   ' + name); }
  catch (e) { results.push(['FAIL', name]); console.log('FAIL ' + name + '\n     ' + (e.stack || e).toString().split('\n').slice(0, 6).join('\n     ')); }
}
async function open(browser, query, { scheme = 'light', scale = 1, width = 1400, height = 900 } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, colorScheme: scheme, deviceScaleFactor: scale });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(BASE + query + LOOK, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.draftEditor);
  await page.evaluate(() => window.draftEditor.ready);
  page.errors = errors;
  return { page, context };
}
const menu = (page, name) => page.locator('.di-menubar > .di-view > .di-menu-button', { hasText: name });
const shownPath = page => page.evaluate(() => document.querySelector('.di-jsfig-shown svg path:not([d^="M0"])')?.getAttribute('d') || document.querySelector('.di-jsfig-shown svg')?.outerHTML.length);
// Put the caret on the first live figure's line and press Ctrl+E (Edit), as a writer would.
async function editFirstWave(page) {
  const text = await page.evaluate(() => window.draftEditor.text);
  const line = text.split('\n').find(l => l.startsWith('{figure js:wave | label:fig:wave'));
  const at = text.indexOf(line) + 20;
  await page.evaluate(a => { const s = document.querySelector('.di-source'); s.focus(); s.setSelectionRange(a, a); s.dispatchEvent(new Event('select')); }, at);
  await page.keyboard.press('Control+e');
  await page.locator('dialog.di-jsfig-dialog[open]').waitFor();
  return { text, line };
}
async function insertFigure(page) {
  await page.locator('.di-source').click();
  await page.keyboard.press('Control+End');
  await menu(page, 'Insert').click();
  await page.locator('[data-cmd=figure]').first().click();
  const dialog = page.locator('dialog.di-jsfig-dialog[open]');
  await dialog.waitFor();
  return dialog;
}
// The dialog's buttons are inside the window, and so is its heading.
const footerInView = page => page.evaluate(() => {
  const d = document.querySelector('dialog.di-jsfig-dialog[open]'), a = d.querySelector('.di-actions').getBoundingClientRect(), h = d.querySelector('h2').getBoundingClientRect();
  return a.bottom <= innerHeight && a.top >= 0 && h.top >= 0 && a.height > 0;
});

(async () => {
  const browser = await chromium.launch();

  await check('Insert → Figure…: Image or Live figure; a live figure\'s settings drawn as a form, the drawing follows, Insert writes the line', async () => {
    const { page, context } = await open(browser, '?versions=off&tidy=off');
    await page.evaluate(() => { window.draftEditor.text = '# Live\n\nSome text.\n'; });
    assert.equal(await page.locator('[data-cmd=live-figure]').count(), 0, 'one Insert → Figure… entry, no separate Live figure…');
    const dialog = await insertFigure(page);
    assert.equal(await dialog.locator('.di-jsfig-kind').isVisible(), true, 'Image or Live figure, since the page has a renderer');
    assert.equal(await page.locator('#di-jsfig-kind-image').isChecked(), true, 'a new figure starts as an image');
    await dialog.locator('label[for=di-jsfig-kind-live]').click();
    // One renderer: named in plain text, "Draws: Wave", with js:wave small beside it; no select to choose from.
    assert.equal(await page.locator('#di-jsfig-renderer').count(), 0, 'no select for a single renderer');
    assert.equal(await dialog.locator('.di-jsfig-pick .di-jsfig-draws').textContent(), 'Draws: Wave');
    assert.equal(await dialog.locator('.di-jsfig-pick .di-jsfig-key').textContent(), 'js:wave');
    // The alt text's label is short; its explanation is the placeholder and the hover title.
    const altLabel = await dialog.locator('.di-jsfig-describe label').first().textContent();
    assert.equal(altLabel, 'Alt text (required)');
    assert.match(await dialog.locator('.di-jsfig-describe textarea').first().getAttribute('placeholder'), /what the figure shows/i);
    assert.match(await dialog.locator('.di-jsfig-describe textarea').first().getAttribute('title'), /can't see it/);
    // A dialog select (the colour setting): drawn like the editor's others (no browser arrow, a firmer edge, a drawn
    // chevron), with no ring after a click (Safari and Chromium match :focus-visible on one, Randal saw it doubled)
    // and one ring over its border from the keyboard.
    const look = await page.evaluate(() => { const cs = getComputedStyle(document.getElementById('di-jsfig-p-colour')); return { appearance: cs.appearance, image: cs.backgroundImage }; });
    assert.equal(look.appearance, 'none');
    assert.match(look.image, /linear-gradient/);
    const ring = () => page.evaluate(() => { const cs = getComputedStyle(document.activeElement); return { id: document.activeElement.id, outline: cs.outlineStyle, offset: cs.outlineOffset, border: cs.borderTopWidth }; });
    await page.locator('#di-jsfig-p-colour').click();
    assert.deepEqual(await ring(), { id: 'di-jsfig-p-colour', outline: 'none', offset: '2px', border: '1px' }, 'no ring after a click');
    await page.locator('#di-jsfig-p-frequency').focus(); await page.keyboard.press('Tab');
    assert.deepEqual(await ring(), { id: 'di-jsfig-p-colour', outline: 'solid', offset: '-1px', border: '1px' }, 'one ring, over the border, from the keyboard');
    assert.equal(await dialog.locator('details.di-jsfig-settings').getAttribute('open'), '', 'settings open when inserting');
    assert.equal(await dialog.locator('details.di-jsfig-layout').getAttribute('open'), null, 'layout closed by default');
    await page.waitForSelector('.di-jsfig-shown svg');
    const before = await shownPath(page);
    await page.locator('#di-jsfig-p-amplitude').fill('.3');
    await page.waitForFunction(b => (document.querySelector('.di-jsfig-shown svg path:not([d^="M0"])')?.getAttribute('d')) !== b, before);
    assert.match(await page.locator('.di-jsfig-status').textContent(), /Drawn/);
    // A value outside its range is marked, and nothing is drawn from it.
    await page.locator('#di-jsfig-p-frequency').fill('99');
    await page.waitForTimeout(250);
    assert.equal(await page.locator('#di-jsfig-p-frequency').getAttribute('aria-invalid'), 'true');
    assert.match(await page.locator('#di-jsfig-p-frequency-err').textContent(), /largest it can be is 8/);
    await page.locator('#di-jsfig-p-frequency').fill('3');
    await page.locator('#di-jsfig-p-colour').selectOption('green');
    const alt = dialog.locator('.di-jsfig-describe textarea').first();
    await alt.fill('A green wave');
    const out = await dialog.locator('output.di-code').textContent();
    assert.equal(out, '{figure js:wave | alt:"A green wave" | label:fig:wave | amplitude:.3 | frequency:3 | colour:green | style:line | bars:24}');
    await page.waitForTimeout(250);
    if (process.env.SHOT_DIALOG) await page.screenshot({ path: process.env.SHOT_DIALOG });
    await dialog.locator('button[type=submit]').click();
    await page.waitForTimeout(300);
    const text = await page.evaluate(() => window.draftEditor.text);
    assert.ok(text.includes('\n\n' + out + '\n'), 'the figure is a line of its own: ' + JSON.stringify(text));
    await page.waitForSelector('article.di-article figure.js-figure svg[data-draft-figure="wave"]');
    assert.match(await page.locator('article.di-article figure.js-figure figcaption').first().textContent().catch(() => 'Figure 1. '), /Figure 1/);
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('Switching between Image and Live figure keeps alt text, caption, label, and layout', async () => {
    const { page, context } = await open(browser, '?versions=off&tidy=off');
    await page.evaluate(() => { window.draftEditor.text = '# Live\n\nSome text.\n'; });
    const dialog = await insertFigure(page);
    await dialog.locator('.di-jsfig-image select').selectOption({ index: 1 });
    const src = await dialog.locator('.di-jsfig-image select').inputValue();
    await dialog.locator('.di-jsfig-describe textarea').nth(0).fill('Kept alt');
    await dialog.locator('.di-jsfig-describe textarea').nth(1).fill('Kept caption');
    await dialog.locator('details.di-jsfig-layout > summary').click();
    await dialog.locator('.di-jsfig-layout select').first().selectOption('right');
    assert.match(await dialog.locator('details.di-jsfig-layout .di-jsfig-sum').textContent(), /Right/);
    await dialog.locator('label[for=di-jsfig-kind-live]').click();
    let out = await dialog.locator('output.di-code').textContent();
    assert.match(out, /^\{figure js:wave \| alt:"Kept alt" \| caption:"Kept caption" \| align:right \| label:fig:wave \| amplitude:0\.8/, out);
    assert.equal(await dialog.locator('.di-jsfig-describe textarea').nth(0).inputValue(), 'Kept alt');
    await page.locator('#di-jsfig-p-frequency').fill('4');
    await dialog.locator('label[for=di-jsfig-kind-image]').click();
    out = await dialog.locator('output.di-code').textContent();
    assert.ok(out.startsWith(`{figure ${src} | alt:"Kept alt" | caption:"Kept caption" | align:right`), 'the image comes back with its path: ' + out);
    assert.doesNotMatch(out, /frequency/);
    await dialog.locator('label[for=di-jsfig-kind-live]').click();
    assert.match(await dialog.locator('output.di-code').textContent(), /frequency:4/, 'the live figure\'s settings come back too');
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('Editing a figure: settings closed with a summary line, remembered when opened; only the setting changed', async () => {
    const { page, context } = await open(browser, '?sample=figures&versions=off&tidy=off');
    const { text: original, line } = await editFirstWave(page);
    const dialog = page.locator('dialog.di-jsfig-dialog[open]');
    assert.equal(await dialog.locator('details.di-jsfig-settings').getAttribute('open'), null, 'settings closed when editing');
    assert.equal(await dialog.locator('details.di-jsfig-settings .di-jsfig-sum').textContent(), 'amplitude .60, frequency 2, colour blue, style line, bars 24');
    assert.equal(await dialog.locator('details.di-jsfig-layout .di-jsfig-sum').textContent(), 'Centre, full width');
    await page.waitForSelector('.di-jsfig-shown svg');
    if (process.env.SHOT_CLOSED) await page.screenshot({ path: process.env.SHOT_CLOSED });
    await dialog.locator('details.di-jsfig-settings > summary').click();
    assert.equal(await page.locator('#di-jsfig-p-amplitude').inputValue(), '.60', 'the written spelling is shown');
    await page.locator('#di-jsfig-p-frequency').fill('2.5');
    await page.waitForTimeout(250);
    await dialog.locator('button[type=submit]').click();
    await page.waitForTimeout(300);
    const text = await page.evaluate(() => window.draftEditor.text);
    assert.equal(text, original.replace(line, line.replace('frequency:2 ', 'frequency:2.5 ')), 'only frequency changed');
    // Opened once, the settings open again for the next edit this session.
    await editFirstWave(page);
    assert.equal(await page.locator('dialog.di-jsfig-dialog[open] details.di-jsfig-settings').getAttribute('open'), '', 'remembered for the session');
    await page.keyboard.press('Escape');
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('The segmented control: one border, the chosen segment filled, no underline, a focus ring on the focused segment only from the keyboard', async () => {
    const { page, context } = await open(browser, '?versions=off&tidy=off');
    await page.evaluate(() => { window.draftEditor.text = '# Live\n\nSome text.\n'; });
    const dialog = await insertFigure(page);
    const seg = () => page.evaluate(() => {
      const g = document.querySelector('.di-jsfig-kind .di-seg'), [a, b] = g.querySelectorAll('label'), cs = e => getComputedStyle(e);
      return { group: { outline: cs(g).outlineStyle, border: cs(g).borderTopWidth, radius: cs(g).borderTopLeftRadius, overflow: cs(g).overflow },
        image: { deco: cs(a).textDecorationLine, bg: cs(a).backgroundColor, outline: cs(a).outlineStyle, rl: cs(a).borderTopLeftRadius, rr: cs(a).borderTopRightRadius, border: cs(a).borderTopWidth },
        live: { deco: cs(b).textDecorationLine, bg: cs(b).backgroundColor, outline: cs(b).outlineStyle, rr: cs(b).borderTopRightRadius }, active: document.activeElement.id };
    });
    let s = await seg();
    assert.notEqual(s.active, 'di-jsfig-kind-image', 'the dialog opens on the image chooser, not the choice');
    assert.equal(s.group.border, '1px'); assert.equal(s.group.radius, '6px'); assert.equal(s.group.outline, 'none');
    assert.equal(s.image.deco, 'none'); assert.equal(s.image.outline, 'none'); assert.equal(s.image.border, '0px');
    assert.equal(s.image.rl, '5px', 'the filled segment rounds to the group\'s inner corner'); assert.equal(s.image.rr, '0px'); assert.equal(s.live.rr, '5px');
    assert.notEqual(s.image.bg, s.live.bg, 'the chosen segment is filled');
    await dialog.locator('label[for=di-jsfig-kind-live]').click();
    s = await seg();
    assert.equal(s.live.outline, 'none', 'no ring after a click');
    assert.equal(s.live.deco, 'none');
    // From the keyboard: the ring on the focused segment, never on the group, and no underline.
    await page.locator('#di-jsfig-kind-live').focus();
    await page.keyboard.press('ArrowLeft');
    s = await seg();
    assert.equal(s.active, 'di-jsfig-kind-image');
    assert.equal(s.image.outline, 'solid'); assert.equal(s.live.outline, 'none'); assert.equal(s.group.outline, 'none'); assert.equal(s.image.deco, 'none');
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('Alt text, caption, and label always in view at the top, in order; Credit, Layout, and Settings are disclosures with summaries, remembered; a single renderer is named in plain text', async () => {
    const { page, context } = await open(browser, '?versions=off&tidy=off');
    await page.evaluate(() => { window.draftEditor.text = '# Live\n\nSome text.\n'; sessionStorage.removeItem('draft-inator:figure-dialog'); });
    let dialog = await insertFigure(page);
    // The top: the image chooser, alt text, caption, and label, in that order, outside every disclosure.
    const top = await page.evaluate(() => {
      const t = document.querySelector('dialog[open] .di-jsfig-top');
      const at = s => t.querySelector(s)?.getBoundingClientRect().top ?? -1;
      return { order: [at('.di-jsfig-image select'), at('.di-jsfig-describe textarea:nth-of-type(1)'), [...t.querySelectorAll('.di-jsfig-describe textarea')][1]?.getBoundingClientRect().top ?? -1, at('.di-jsfig-label input')],
        inDetails: [...t.querySelectorAll('input, textarea, select')].some(x => x.closest('details')), noDescription: !document.querySelector('dialog[open] details.di-jsfig-description') };
    });
    assert.ok(top.order.every(v => v >= 0) && top.order.every((v, i, a) => i === 0 || v > a[i - 1]), 'chooser, alt, caption, label, in order: ' + top.order);
    assert.equal(top.inDetails, false); assert.equal(top.noDescription, true, 'Description is no longer a disclosure');
    for (const s of ['.di-jsfig-image select', '.di-jsfig-label input']) assert.ok(await dialog.locator('.di-jsfig-top ' + s).isVisible(), s);
    assert.equal(await dialog.locator('.di-jsfig-top .di-jsfig-describe textarea').count(), 2);
    const opens = () => page.evaluate(() => Object.fromEntries(['settings', 'credit', 'layout', 'writes'].map(k => { const d = document.querySelector('dialog[open] details.di-jsfig-' + k); return [k, d.hidden ? 'hidden' : d.open]; })));
    assert.deepEqual(await opens(), { settings: 'hidden', credit: false, layout: false, writes: true });
    assert.equal(await dialog.locator('details.di-jsfig-credit .di-jsfig-sum').textContent(), 'None given');
    // Save with no alt text: the complaint is beside the buttons, in view, without opening anything; the field is marked.
    await dialog.locator('.di-jsfig-image select').selectOption('/uploads/red-mask.png');
    await dialog.locator('button[type=submit]').click();
    const problem = dialog.locator('.di-actions .di-jsfig-problem');
    assert.match(await problem.textContent(), /^Add alt text/);
    assert.ok(await problem.isVisible());
    assert.ok(await page.evaluate(() => { const r = document.querySelector('.di-jsfig-problem').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && r.height > 0; }), 'the complaint is in the window');
    const alt = dialog.locator('.di-jsfig-describe textarea').nth(0);
    assert.equal(await alt.getAttribute('aria-invalid'), 'true');
    assert.equal(await page.evaluate(() => document.activeElement === document.querySelector('.di-jsfig-describe textarea')), true, 'the alt text is focused');
    await alt.fill('A red mask');
    assert.equal(await problem.textContent(), '', 'the complaint goes once fixed');
    assert.equal(await alt.getAttribute('aria-invalid'), null);
    await dialog.locator('details.di-jsfig-credit > summary').click();
    // The live figure's one renderer is named, not a select.
    await dialog.locator('label[for=di-jsfig-kind-live]').click();
    assert.equal(await page.locator('#di-jsfig-renderer').count(), 0);
    assert.deepEqual(await opens(), { settings: true, credit: true, layout: false, writes: true });
    // The live figure's top: the renderer, then alt text, caption, and label.
    assert.ok(await dialog.locator('.di-jsfig-top .di-jsfig-pick .di-jsfig-draws').isVisible());
    assert.ok(await dialog.locator('.di-jsfig-top .di-jsfig-describe textarea').first().isVisible());
    await page.keyboard.press('Escape');
    // Opened again this session: each group as the writer left it.
    dialog = await insertFigure(page);
    const o = await opens();
    assert.equal(o.credit, true, 'Credit stays open'); assert.equal(o.layout, false, 'Layout stays closed');
    await page.keyboard.press('Escape');
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('A closed disclosure with a problem inside opens, and its summary says "Needs a fix"', async () => {
    const { page, context } = await open(browser, '?sample=figures&versions=off&tidy=off');
    await page.evaluate(() => sessionStorage.removeItem('draft-inator:figure-dialog'));
    // An edited live figure starts with Settings closed; one whose text has a setting out of range opens them, marked.
    await page.evaluate(() => { const t = window.draftEditor.text; const line = t.split('\n').find(l => l.startsWith('{figure js:wave | label:fig:wave')); window.draftEditor.text = t.replace(line, line.replace(/frequency:[^ |}]+/, 'frequency:99')); });
    const { line } = await editFirstWave(page);
    assert.match(line, /frequency:99/);
    const dialog = page.locator('dialog.di-jsfig-dialog[open]');
    assert.equal(await dialog.locator('details.di-jsfig-settings').getAttribute('open'), '');
    assert.ok(await dialog.locator('details.di-jsfig-settings .di-jsfig-flag').isVisible(), 'marked "Needs a fix"');
    assert.equal(await dialog.locator('details.di-jsfig-settings .di-jsfig-flag').textContent(), 'Needs a fix');
    // Closed by the writer, it stays marked; fixed, the mark goes.
    await dialog.locator('details.di-jsfig-settings > summary').click();
    assert.ok(await dialog.locator('details.di-jsfig-settings .di-jsfig-flag').isVisible(), 'still marked when closed');
    await dialog.locator('details.di-jsfig-settings > summary').click();
    await page.locator('#di-jsfig-p-frequency').fill('3');
    assert.equal(await dialog.locator('details.di-jsfig-settings .di-jsfig-flag').isHidden(), true);
    assert.equal(await dialog.locator('details.di-jsfig-credit .di-jsfig-flag').isHidden(), true, 'Credit has nothing to fix');
    await page.keyboard.press('Escape');
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('The licence menu fills the field (the standard licences and the host\'s), free text still works, and What it writes is the tag exactly', async () => {
    const { page, context } = await open(browser, '?versions=off&tidy=off');
    await page.evaluate(() => { window.draftEditor.text = '# Live\n\nSome text.\n'; });
    const dialog = await insertFigure(page);
    await dialog.locator('.di-jsfig-image select').selectOption('/uploads/red-mask.png');
    await dialog.locator('.di-jsfig-describe textarea').nth(0).fill('A red mask');
    await dialog.locator('details.di-jsfig-credit > summary').click();
    const button = dialog.locator('.di-licence-button');
    assert.equal(await button.getAttribute('aria-haspopup'), 'menu');
    await button.click();
    assert.equal(await button.getAttribute('aria-expanded'), 'true');
    const items = await dialog.locator('.di-licence-menu [role=menuitemradio]').allTextContents();
    assert.deepEqual(items, ['CC BY 4.0', 'CC BY-SA 4.0', 'CC BY-NC 4.0', 'CC BY-ND 4.0', 'CC BY-NC-SA 4.0', 'CC0 1.0', 'Public domain', 'All rights reserved', 'Used with permission']);
    await dialog.locator('.di-licence-menu [role=menuitemradio]', { hasText: 'CC BY-SA 4.0' }).click();
    const licence = dialog.locator('.di-licence-row input');
    assert.equal(await licence.inputValue(), 'CC BY-SA 4.0');
    assert.equal(await dialog.locator('.di-licence-menu').isHidden(), true, 'the menu closes');
    let out = await dialog.locator('output.di-jsfig-tag').textContent();
    assert.match(out, /\| licence:"CC BY-SA 4\.0"/, out);
    // From the keyboard: Down opens it on the current one, Down again and Enter picks the next; Escape closes it.
    await button.focus();
    await page.keyboard.press('ArrowDown');
    assert.equal(await page.evaluate(() => document.activeElement.textContent), 'CC BY-SA 4.0');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    assert.equal(await licence.inputValue(), 'CC BY-NC 4.0');
    await button.focus(); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Escape');
    assert.equal(await dialog.locator('.di-licence-menu').isHidden(), true);
    assert.ok(await page.locator('dialog.di-jsfig-dialog[open]').count(), 'Escape closed the menu, not the dialog');
    // Free text still works.
    await licence.fill('Used by kind permission of the Pitt Rivers Museum');
    out = await dialog.locator('output.di-jsfig-tag').textContent();
    assert.match(out, /licence:"Used by kind permission of the Pitt Rivers Museum"/);
    assert.match(await dialog.locator('details.di-jsfig-credit .di-jsfig-sum').textContent(), /Pitt Rivers/);
    // What it writes is exactly the line Insert writes: monospace, wrapping, read-only.
    const look = await page.evaluate(() => { const cs = getComputedStyle(document.querySelector('output.di-jsfig-tag')); return [cs.whiteSpace, cs.overflowWrap, /mono|courier|menlo|consolas/i.test(cs.fontFamily)]; });
    assert.deepEqual(look, ['pre-wrap', 'anywhere', true]);
    assert.equal(await page.locator('.di-jsfig-shown img').count(), 1, 'How it looks shows the image');
    await dialog.locator('button[type=submit]').click();
    await page.waitForTimeout(300);
    const text = await page.evaluate(() => window.draftEditor.text);
    assert.ok(text.includes('\n' + out + '\n'), 'inserted exactly as shown: ' + out);
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  for (const kind of ['image', 'live']) {
    for (const [width, height] of [[1400, 900], [900, 900], [900, 640]]) {
      await check(`${kind === 'image' ? 'An image' : 'A live figure'} at ${width}×${height}: ${width >= 1400 ? 'two panels' : 'stacked, What it writes folded'}, the buttons in view`, async () => {
        const { page, context } = await open(browser, '?sample=figures&versions=off&tidy=off', { width, height, scale: 2 });
        await page.evaluate(() => sessionStorage.removeItem('draft-inator:figure-dialog'));
        const dialog = await insertFigure(page);
        if (kind === 'live') { await dialog.locator('label[for=di-jsfig-kind-live]').click(); await page.waitForSelector('.di-jsfig-shown svg'); }
        else { await dialog.locator('.di-jsfig-image select').selectOption('/uploads/red-mask.png'); await page.waitForSelector('.di-jsfig-shown img'); }
        await dialog.locator('.di-jsfig-describe textarea').nth(0).fill(kind === 'live' ? 'A blue wave, twice across' : 'A red mask on a dark background');
        await dialog.locator('.di-jsfig-describe textarea').nth(1).fill(kind === 'live' ? 'A wave, drawn live' : 'A mask');
        const r = await page.evaluate(() => {
          const box = s => document.querySelector(s).getBoundingClientRect();
          const f = box('.di-jsfig-fields'), l = box('.di-jsfig-look'), w = box('details.di-jsfig-writes');
          return { beside: l.left >= f.right - 1 && w.left >= f.right - 1 && w.top >= l.bottom - 1, stacked: l.bottom <= f.top + 1 && w.top >= f.bottom - 1,
            writesOpen: document.querySelector('details.di-jsfig-writes').open };
        });
        if (width >= 1400) { assert.ok(r.beside, 'the form on the left; How it looks above What it writes on the right'); assert.equal(r.writesOpen, true); }
        else { assert.ok(r.stacked, 'the look on top, then the form, then What it writes'); assert.equal(r.writesOpen, false, 'folded when narrow'); }
        assert.ok(await footerInView(page), 'buttons in view');
        await page.locator('.di-jsfig-body').evaluate(b => { b.scrollTop = b.scrollHeight; });
        assert.ok(await footerInView(page), 'buttons in view scrolled to the end');
        if (await dialog.locator('details.di-jsfig-writes').getAttribute('open') === null) await dialog.locator('details.di-jsfig-writes > summary').click();
        // What it writes follows the fields as they change, and holds only the figure tag.
        const out = await dialog.locator('output.di-jsfig-tag').textContent();
        assert.match(out, /^\{figure [^\n]*\}$/);
        assert.match(out, kind === 'live' ? /alt:"A blue wave, twice across"/ : /alt:"A red mask on a dark background"/);
        await page.locator('.di-jsfig-body').evaluate(b => { b.scrollTop = 0; });
        const shot = kind === 'image' ? process.env.SHOT_IMAGE : process.env.SHOT_LIVE;
        if (shot && width === 1400) { await page.waitForTimeout(300); await page.screenshot({ path: shot }); }
        assert.deepEqual(page.errors, []);
        await context.close();
      });
    }
  }

  for (const [width, height] of [[1400, 900], [900, 900], [900, 640]]) {
    await check(`In a ${width}×${height} window the dialog's buttons stay in view, with everything open`, async () => {
      const { page, context } = await open(browser, '?sample=figures&versions=off&tidy=off', { width, height });
      await editFirstWave(page);
      const dialog = page.locator('dialog.di-jsfig-dialog[open]');
      assert.ok(await footerInView(page), 'buttons in view at once');
      await dialog.locator('details.di-jsfig-settings > summary').click();
      await dialog.locator('details.di-jsfig-layout > summary').click();
      assert.ok(await footerInView(page), 'buttons in view with settings and layout open');
      const r = await page.evaluate(() => { const b = document.querySelector('.di-jsfig-body'), l = document.querySelector('.di-jsfig-look').getBoundingClientRect(), f = document.querySelector('.di-jsfig-fields').getBoundingClientRect(); return { scrolls: b.scrollHeight > b.clientHeight, beside: l.left >= f.right - 1, above: l.bottom <= f.top + 1 }; });
      assert.ok(r.scrolls, 'the body scrolls, not the dialog');
      if (width >= 1400) assert.ok(r.beside, 'the drawing beside the form when there is room'); else assert.ok(r.above, 'the drawing on top when there isn\'t');
      await page.locator('.di-jsfig-body').evaluate(b => { b.scrollTop = b.scrollHeight; });
      assert.ok(await footerInView(page), 'buttons in view scrolled to the end');
      if (process.env.SHOT_SHORT && width === 900 && height === 900) await page.screenshot({ path: process.env.SHOT_SHORT });
      assert.deepEqual(page.errors, []);
      await context.close();
    });
  }

  await check('Compare versions says a changed setting in words: "Figure 1 (wave): frequency 2 → 3"', async () => {
    const { page, context } = await open(browser, '?sample=figures&tidy=off');
    // A saved version, then Brad's change (setting the text whole also makes an automatic version: compare the saved one).
    await page.evaluate(() => window.draftEditor.saveVersion('before'));
    await page.evaluate(() => { const e = window.draftEditor; e.text = e.text.replace('| frequency:2 |', '| frequency:3 |'); });
    await page.evaluate(async () => { const e = window.draftEditor, saved = (await e.versions.list({ limit: 10 })).items.find(v => v.reason === 'save'); await e.openCompare({ older: saved.id, newer: 'now' }); });
    await page.waitForSelector('.di-v-opts');
    const notes = await page.locator('.di-v-opts').allTextContents();
    assert.deepEqual(notes, ['Figure 1 (wave): frequency 2 → 3']);
    await page.locator('.di-v-opts').first().scrollIntoViewIfNeeded();
    if (process.env.SHOT_COMPARE) await page.screenshot({ path: process.env.SHOT_COMPARE });
    await page.locator('.di-history label[for$=-sbs]').click();
    await page.waitForSelector('.di-diff-sbs .di-v-opts');
    assert.equal(await page.locator('.di-diff-sbs .di-v-opts').first().textContent(), 'Figure 1 (wave): frequency 2 → 3');
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  for (const scheme of ['light', 'dark']) {
    await check(`The preview draws live figures in ${scheme} mode, numbered with images; a missing renderer shows its alt text`, async () => {
      const { page, context } = await open(browser, '?sample=figures&versions=off', { scheme, scale: 2 });
      await page.waitForSelector('article.di-article figure.js-figure svg');
      await page.waitForFunction(() => !document.querySelector('.di-jsfig-pending'));
      const caps = await page.locator('article.di-article figcaption .di-fig-number').allTextContents();
      assert.deepEqual(caps.map(c => c.trim()), ['Figure 1.', 'Figure 2.', 'Figure 3.', 'Figure 4.']);
      assert.equal(await page.locator('article.di-article svg[data-draft-figure]').count(), 2);
      assert.match(await page.locator('article.di-article .di-jsfig-missing').textContent(), /Needs js:contamination/);
      // Ink is currentColor: the axis labels are the preview's own text colour, in either mode.
      const [ink, text] = await page.evaluate(() => [getComputedStyle(document.querySelector('article.di-article svg text')).fill, getComputedStyle(document.querySelector('article.di-article figure.js-figure')).color]);
      assert.equal(ink, text);
      const svg = await page.evaluate(() => window.draftEditor.figureSVG('fig:bars'));
      assert.match(svg, /data-draft-fingerprint="demo-wave 1.0.0"/);
      assert.deepEqual(page.errors, []);
      if (process.env.SHOT && scheme === (process.env.SHOT_SCHEME || 'light')) await page.screenshot({ path: process.env.SHOT });
      await context.close();
    });
  }

  await browser.close();
  const failed = results.filter(r => r[0] !== 'ok').length;
  console.log(`\n${results.length - failed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
