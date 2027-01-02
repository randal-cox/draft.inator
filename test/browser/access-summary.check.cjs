// Browser check for Tools → Access summary… (who reads which words on a page, at a glance): every passage in order,
// what can't be read first with its fixes, going to a passage and back, Copy report, the grayed-out item, a hundred
// passages from the keyboard, and light and dark. Synthetic text only. Run a server (NO_OPEN=1 npm run demo -- 8921), then
//   DRAFT_URL=http://localhost:8921/demo/editor/ node test/browser/access-summary.check.cjs     (BROWSER=webkit for WebKit;
//   SHOT=folder for screenshots)
const playwright = require('playwright');
const assert = require('node:assert/strict');
const BASE = process.env.DRAFT_URL || 'http://localhost:8921/demo/editor/', KIND = process.env.BROWSER || 'chromium';
const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';
const results = [];
async function check(name, fn) {
  try { await fn(); results.push(true); console.log('ok   ' + name); }
  catch (e) { results.push(false); console.log('FAIL ' + name + '\n     ' + (e.stack || e).toString().split('\n').slice(0, 7).join('\n     ')); }
}
const BROKEN = 'One.\n\nA {access audience:bob}for bob{access end} here.\n\n{access audience:reviewer}\nNever closed.\n\n{access audience:reviewer}ok{access:otherwise}all{access end}\n';
(async () => {
  const browser = await playwright[KIND].launch(), errors = [];
  const open = async (text, { query = '?sample=access', scheme = 'light', size = { width: 1300, height: 900 } } = {}) => {
    const p = await (await browser.newContext({ viewport: size, colorScheme: scheme })).newPage();
    p.setDefaultTimeout(8000);
    p.on('pageerror', e => errors.push(e.message));
    await p.goto(BASE + query + '&mode=' + scheme); await p.waitForFunction(() => window.draftEditor); await p.evaluate(() => window.draftEditor.ready);
    if (text != null) await p.evaluate(t => { window.draftEditor.text = t; }, text);
    await p.waitForTimeout(400);
    return p;
  };
  const text = p => p.evaluate(() => window.draftEditor.text);
  const dlg = p => p.locator('dialog.di-asum'), cards = p => dlg(p).locator('.di-asum-passage'), broken = p => dlg(p).locator('.di-asum-broken');
  const item = p => p.locator('.di-menu[aria-label="Tools"] [data-cmd="access-summary"]');
  const menu = async p => { await p.locator('.di-menubar .di-menu-button', { hasText: 'Tools' }).click(); };
  const tools = async p => { await menu(p); await item(p).click(); await dlg(p).waitFor(); };
  const focused = p => p.evaluate(() => document.activeElement.textContent.trim());
  const selected = p => p.evaluate(() => { const s = document.querySelector('.di-tidy-host').tidyView.state, m = s.selection.main; return s.sliceDoc(m.from, m.to); });
  const shot = async (p, name) => { if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}/${KIND}-${name}.png` }); };

  await check('every passage in the order of the text, in the app’s labels, left-out wording said, links and Markdown as words; opening it changes nothing', async () => {
    const p = await open(), was = await text(p);
    await tools(p);
    assert.equal(await dlg(p).locator('h2').innerText(), 'Access summary');
    const got = await cards(p).evaluateAll(l => l.map(c => [...c.querySelectorAll('dl > div')].map(d => [...d.children].map(x => x.textContent).join(': '))));
    assert.equal(got.length, 4); assert.equal(await broken(p).count(), 0);
    assert.deepEqual(got[0], ['Reviewer: “An earlier study [withheld]”', 'Everyone else: “Our earlier study (Lovelace and Hopper 2024)”']);
    assert.deepEqual(got[1], ['Reviewer or Editor, and Print: “Line numbers are printed in the margin of this copy, for comments on paper.”', 'Everyone else: left out']);
    assert.deepEqual(got[2].map(x => x.split(':')[0]), ['Editor', 'Web page', 'Everyone else']);
    assert.match(got[2][1], /from the results page\.”$/); assert.doesNotMatch(got.flat().join(), /https?:|##/);
    assert.deepEqual([got[3][0], got[3][1].slice(0, 35)], ['Reviewer: left out', 'Everyone else: “Acknowledgements We']);
    assert.match(await cards(p).nth(2).innerText(), /Someone who fits two of these reads the first\./);
    await shot(p, 'light');
    await p.keyboard.press('Escape'); assert.equal(await dlg(p).count(), 0);
    assert.equal(await text(p), was);
    assert.equal(await p.evaluate(() => document.querySelector('.di-tidy-host').tidyView.state.selection.main.empty), true);
    await p.close();
  });

  await check('a click anywhere on a passage goes to it; Back to the summary returns to the same one; Done puts the bar away', async () => {
    const p = await open(), was = await text(p);
    await tools(p);
    await cards(p).nth(2).locator('dd').nth(1).click({ force: true });
    assert.equal(await dlg(p).count(), 0); assert.match(await selected(p), /^\{access case: audience:editor\}[\s\S]*on request\.\n\{access end\}$/);
    await p.waitForTimeout(200);   // the text scrolls on the next frame
    const v = await p.locator('.di-tidy-host .cm-scroller').boundingBox(), words = await p.locator('.cm-line', { hasText: 'available on request' }).boundingBox();
    assert.ok(words.y + words.height <= v.y + v.height && words.y >= v.y, 'its words are in view');
    await shot(p, 'gone-to');
    await p.getByRole('button', { name: 'Back to the summary' }).click(); await dlg(p).waitFor();
    assert.equal(await focused(p), await cards(p).nth(2).locator('.di-asum-go').innerText());
    assert.equal(await p.locator('.di-anon-back').count(), 0);
    await p.keyboard.press('Home'); await p.keyboard.press('Enter');
    assert.match(await selected(p), /^\{access audience:reviewer\}An earlier study[\s\S]*\{access end\}$/);
    await p.getByRole('button', { name: 'Done' }).click(); assert.equal(await p.locator('.di-anon-back').count(), 0);
    assert.equal(await text(p), was);
    await p.close();
  });

  await check('what can’t be read comes first, in red boxes, with its fixes; each is one Undo step, and focus goes on to the next', async () => {
    const p = await open(BROKEN);
    await tools(p);
    const n = await broken(p).count();
    assert.ok(n >= 2, String(n));
    assert.match(await dlg(p).locator('.di-asum-lists h3').first().innerText(), /can’t be read/i);
    const red = await broken(p).first().evaluate(x => { const e = document.createElement('i'); e.style.color = 'var(--di-error)'; x.append(e); const c = getComputedStyle(e).color; e.remove(); return getComputedStyle(x).borderTopColor === c; });
    assert.ok(red);
    assert.match(await broken(p).first().innerText(), /“bob” isn’t in this app’s list for Audience/);
    assert.ok(await broken(p).nth(1).locator('.di-asum-problem:visible').count() === 1, 'what follows from it is folded');
    await shot(p, 'broken');
    const before = await text(p);
    await broken(p).nth(1).locator('.di-asum-fixes .di-primary').first().click();
    const after = await text(p); assert.notEqual(after, before);
    assert.ok(await dlg(p).evaluate(d => d.contains(document.activeElement)));
    assert.match(await dlg(p).locator('.di-asum-said').innerText(), /\w/);
    await p.keyboard.press('Escape');
    await p.locator('.di-tidy-host .cm-content').focus(); await p.keyboard.press(MOD + '+z');
    assert.equal(await text(p), before);
    // A value the document may add.
    await tools(p);
    await broken(p).first().getByRole('button', { name: 'Add bob as an audience in this document' }).click();
    assert.match(await text(p), /^---\naccess:[\s\S]*bob/);
    assert.match(await cards(p).first().innerText(), /bob\s+“for bob”/);
    await p.close();
  });

  await check('with Tidy off, a passage is selected in the text box, and Back returns', async () => {
    const p = await open(null, { query: '?sample=access&tidy=off' });
    await tools(p); await p.keyboard.press('End'); await p.keyboard.press('Enter');
    assert.match(await p.evaluate(() => { const t = document.querySelector('textarea.di-source'); return t.value.slice(t.selectionStart, t.selectionEnd); }), /^\{access audience:reviewer\}\n\{access otherwise\}/);
    await p.getByRole('button', { name: 'Back to the summary' }).click(); await dlg(p).waitFor();
    assert.equal(await focused(p), 'Line 30');
    await p.close();
  });

  await check('a problem’s box goes to its marker', async () => {
    const p = await open('A {access audience:bob}for bob{access end} here.\n');
    await tools(p); await broken(p).locator('.di-asum-raw').click({ force: true });
    assert.equal(await selected(p), 'audience:bob');
    await p.close();
  });

  await check('grayed out with its reason when there is nothing, in the menu and the palette; absent where the app declares no readers', async () => {
    const p = await open('No passages. `{access audience:reviewer}code{access end}`\n');
    await menu(p);
    assert.equal(await item(p).isDisabled(), true); assert.equal(await item(p).getAttribute('title'), 'No passages for some readers on this page');
    await p.keyboard.press('Escape');
    const palette = async () => {
      await p.locator('.di-menubar .di-menu-button', { hasText: 'View' }).click(); await p.locator('.di-menu:not([hidden]) [role^=menuitem]', { hasText: 'Command palette…' }).click();
      const d = p.locator('.di-palette-dialog'); await d.waitFor(); await d.locator('input').fill('who reads');
      return d.locator('[role=option][data-cmd="access-summary"]');
    };
    const off = await palette();
    assert.equal(await off.getAttribute('aria-disabled'), 'true'); assert.match(await off.innerText(), /no passages for some readers on this page/);
    await p.keyboard.press('Escape');
    await p.evaluate(() => { window.draftEditor.text = '{access audience:reviewer}x{access end}\n'; });
    await palette(); await p.keyboard.press('Enter'); await dlg(p).waitFor();
    assert.equal(await cards(p).count(), 1);
    await p.close();
    // A page of its own whose app declares nothing: no item, though the text has a passage.
    const q = await open();
    const ids = await q.evaluate(async () => {
      const { mountEditor } = await import('/src/editor/editor.js'), box = document.createElement('div');
      document.body.append(box);
      mountEditor(box, { text: '{access audience:reviewer}x{access end}', render: t => t });
      return [...box.querySelectorAll('.di-menu[aria-label="Tools"] [data-cmd]')].map(x => x.dataset.cmd);
    });
    assert.ok(ids.includes('count')); assert.ok(!ids.includes('access-summary') && !ids.includes('reveals'));
    await q.close();
  });

  await check('Copy report says it holds every reader’s words, and gives text and a table', async () => {
    const p = await open();
    await p.evaluate(() => { window.__got = null; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { write: async ([i]) => { window.__got = await Promise.all(['text/plain', 'text/html'].map(async t => (await i.getType(t)).text())); } } }); });
    await tools(p);
    const b = dlg(p).getByRole('button', { name: 'Copy report' });
    assert.equal(await b.evaluate(x => document.getElementById(x.getAttribute('aria-describedby')).textContent), 'A copied report holds every reader’s words.');
    assert.equal(await dlg(p).locator('textarea').isVisible(), false);
    await b.click(); await p.waitForFunction(() => window.__got);
    const [plain, html] = await p.evaluate(() => window.__got);
    assert.match(plain, /^Access summary/); assert.match(plain, /Line 3 +Reviewer +“An earlier study \[withheld\]”/); assert.match(html, /<table/);
    await p.waitForFunction(() => document.querySelector('.di-asum-said').textContent === 'Copied');
    // Where the browser won't copy, the report is shown, selected.
    await p.evaluate(() => Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined }));
    await b.click();
    assert.equal(await p.evaluate(() => document.activeElement.value.slice(document.activeElement.selectionStart, document.activeElement.selectionEnd)), plain);
    await p.close();
  });

  await check('a hundred passages: quick to open, End and Home move, the buttons stay in view, and Back returns to the same place', async () => {
    const p = await open(Array.from({ length: 100 }, (_, k) => `Line {access audience:reviewer}r${k}{access otherwise}p${k}{access end}.`).join('\n\n') + '\n');
    await menu(p); const t = Date.now(); await item(p).click(); await cards(p).nth(99).waitFor({ state: 'attached' });
    assert.ok(Date.now() - t < 3000, `${Date.now() - t} ms`);
    await p.keyboard.press('End'); assert.equal(await focused(p), 'Line 199');
    await p.keyboard.press('ArrowUp'); assert.equal(await focused(p), 'Line 197');
    const inView = l => l.evaluate(x => { const r = x.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; });
    assert.ok(await inView(dlg(p).getByRole('button', { name: 'Close' }))); assert.ok(await inView(cards(p).nth(98)));
    await shot(p, 'hundred');
    await p.keyboard.press('Enter'); assert.match(await selected(p), /r98/);
    await p.getByRole('button', { name: 'Back to the summary' }).click(); await dlg(p).waitFor();
    assert.equal(await focused(p), 'Line 197'); assert.ok(await inView(cards(p).nth(98)));
    await p.close();
  });

  await check('readable in light and dark at 4.5:1 or better, and on a narrow screen without scrolling sideways', async () => {
    for (const scheme of ['light', 'dark']) {
      const p = await open(BROKEN + '\n{access audience:editor}e{access end}\n', { scheme });
      await tools(p); await shot(p, 'broken-' + scheme);
      const low = await dlg(p).evaluate(d => {
        const x = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
        const rgb = c => { x.clearRect(0, 0, 1, 1); x.fillStyle = c; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data]; };
        const lum = c => { const [r, g, z] = c.map(v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * z; };
        return [...d.querySelectorAll('p, dt, dd, code, button, h2, h3')].filter(n => n.textContent.trim()).flatMap(n => {
          let b = n, bg; do { bg = rgb(getComputedStyle(b).backgroundColor); b = b.parentElement; } while (bg[3] < 255 && b);
          const [a, z] = [lum(rgb(getComputedStyle(n).color)), lum(bg)].sort((p, q) => q - p), r = (a + .05) / (z + .05);
          return r < 4.5 ? [`${n.className || n.tagName} ${r.toFixed(2)}`] : [];
        });
      });
      assert.deepEqual(low, [], scheme);
      await p.close();
      const q = await open(null, { scheme }); await tools(q); await shot(q, scheme); await q.close();
    }
    const p = await open(null, { size: { width: 420, height: 800 } });
    await tools(p); await shot(p, 'narrow');
    assert.ok(await dlg(p).evaluate(d => d.scrollWidth <= d.clientWidth + 1 && d.querySelector('.di-asum-lists').scrollWidth <= d.querySelector('.di-asum-lists').clientWidth + 1));
    await p.close();
  });

  await check('no page errors', async () => assert.deepEqual(errors, []));
  await browser.close();
  const bad = results.filter(r => !r).length;
  console.log(`\n${results.length - bad} passed, ${bad} failed`);
  process.exit(bad ? 1 : 0);
})();
