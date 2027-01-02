// A browser check of the gap and the line between a section's columns ({break section | columns:2 | gap:1cm |
// divider:yes}; src/editor/column-style.js): the Break dialog, the preview, Pages, and print, under the demo's strict
// Content Security Policy. Synthetic text only. Serve the repository (NO_OPEN=1 npm run demo -- 8931), then:
//   DRAFT_URL=http://localhost:8931/demo/editor/ node test/browser/columns.check.cjs     (BROWSER=webkit for WebKit)
// SHOTS=dir saves columns-dialog.png and columns-pages.png there.
const playwright = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');
const BASE = process.env.DRAFT_URL || 'http://localhost:8931/demo/editor/', KIND = process.env.BROWSER || 'chromium', SHOTS = process.env.SHOTS || '';
const CM = 96 / 2.54, WORDS = 'The ferry crossed at dawn and came back at dusk with salt, rope, and letters. '.repeat(14).trim();
const TEXT = `# Two columns\n\nOne column.\n\n{break section | start:continuous | columns:2}\n\n${WORDS}\n\n${WORDS}\n\n${WORDS}\n`;
let failed = 0;
async function check(name, fn) { try { await fn(); console.log('ok   ' + name); } catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + String(e.stack || e).split('\n').slice(0, 6).join('\n     ')); } }

(async () => {
  const browser = await playwright[KIND].launch();
  const page = await (await browser.newContext({ viewport: { width: 1400, height: 1000 }, locale: 'en-GB' })).newPage(), errors = [];
  await page.addInitScript(() => { const q = () => { const w = window; w.print = () => {}; }; q(); });   // no print window
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (/Content Security Policy/.test(m.text())) errors.push(m.text()); });
  await page.goto(BASE + '?sample=pages'); await page.waitForFunction(() => window.draftEditor); await page.evaluate(() => window.draftEditor.ready);
  const look = where => page.evaluate(w => {
    const d = (w === 'web' ? document.querySelector('.di-read article.di-article') : document.querySelector('.di-pages').shadowRoot).querySelector(w === 'web' ? '.di-columns' : '.di-sheets .di-columns');
    if (!d) return null;
    // The gap as drawn: between the right of the first column's box and the left of the second's.
    const rs = [...d.querySelectorAll('p')].flatMap(p => [...p.getClientRects()]), xs = [...new Set(rs.map(r => Math.round(r.left)))].sort((a, b) => a - b);
    const scale = d.getBoundingClientRect().width / d.offsetWidth, first = rs.find(r => Math.round(r.left) === xs[0]);
    return { columns: xs.length, gap: (xs[1] - first.right) / scale, wide: d.offsetWidth, line: getComputedStyle(d).columnRuleStyle };
  }, where);
  const set = async (text, view) => { await page.evaluate(([t, v]) => { window.draftEditor.text = t; window.draftEditor.pageView = v; }, [text, view]); await page.waitForTimeout(1500); };
  const openBreak = async () => {
    await page.evaluate(() => { const v = document.querySelector('.di-tidy-host').tidyView, at = v.state.doc.toString().indexOf('{break section'); v.focus(); v.dispatch({ selection: { anchor: at }, scrollIntoView: true }); });
    await page.keyboard.press('Enter');
    const d = page.locator('dialog.di-break-dialog'); await d.waitFor(); return d;
  };
  const near = (a, b, what) => assert.ok(Math.abs(a - b) < 2, `${what}: ${a}, not ${b}`);

  await check('with neither option, the gap is the usual one and there is no line', async () => {
    await set(TEXT, 'web'); const w = await look('web'); near(w.gap, 32, 'Web'); assert.equal(w.line, 'none');
    await set(TEXT, 'pages'); const p = await look('pages'); near(p.gap, 0.7 * CM, 'Pages'); assert.equal(p.line, 'none');
  });
  await check('the Break dialog: shown with two columns or more; a wrong gap is said and not saved; Save writes both', async () => {
    const d = await openBreak(), gap = d.getByLabel('Gap between columns'), line = d.getByLabel('A line between the columns'), out = d.locator('output');
    await d.getByLabel('Columns', { exact: true }).selectOption('1');
    assert.equal(await gap.isVisible(), false); assert.equal(await line.isVisible(), false);
    await d.getByLabel('Columns', { exact: true }).selectOption('2');
    const save = d.getByRole('button', { name: 'Save' });
    await gap.fill('wide');
    assert.match(await d.getByRole('alert').first().textContent(), /needs a length/); assert.equal(await save.getAttribute('aria-disabled'), null, 'Save isn’t grayed by a mistake: its box is red');
    await save.click({ force: true }); assert.ok(await d.isVisible(), 'not saved'); assert.equal(await page.evaluate(() => document.activeElement.labels?.[0]?.textContent), 'Gap between columns');
    // A number alone is read in the writer's units, and says so; leaving the box writes it out.
    await gap.fill('8'); assert.equal(await d.locator('.hint:visible', { hasText: 'Read as' }).textContent(), 'Read as 8mm.'); await gap.blur(); assert.equal(await gap.inputValue(), '8mm');
    const [a, b] = [await d.getByLabel('Columns', { exact: true }).boundingBox(), await gap.boundingBox()]; assert.ok(Math.abs(a.y - b.y) < 3 && b.x > a.x + a.width, 'side by side');
    assert.equal(await d.getByLabel('Headers and footers on it').isVisible(), false); await d.locator('summary', { hasText: 'First page' }).click(); assert.equal(await d.getByLabel('Headers and footers on it').isVisible(), true); await d.locator('summary', { hasText: 'First page' }).click();
    await gap.fill('1 cm'); await line.check();
    assert.equal(await out.textContent(), '{break section | start:continuous | columns:2 | gap:1cm | divider:yes}');
    if (SHOTS) await d.screenshot({ path: path.join(SHOTS, 'columns-dialog.png') });
    await save.click(); await d.waitFor({ state: 'detached' });
    assert.equal(await page.evaluate(() => window.draftEditor.text), TEXT.replace('columns:2}', 'columns:2 | gap:1cm | divider:yes}'), 'only that line changed');
  });
  await check('drawn in Pages and in Web, by rule, with nothing past a page', async () => {
    await page.waitForTimeout(1500);
    const p = await look('pages'); near(p.gap, CM, 'Pages'); assert.equal(p.line, 'solid'); assert.equal(p.columns, 2);
    assert.ok(await page.evaluate(() => [...document.querySelector('.di-pages').shadowRoot.querySelectorAll('.di-sheets .di-sheet-body')].every(b => b.scrollHeight <= b.clientHeight + 1 && b.scrollWidth <= b.clientWidth + 1)));
    assert.equal(await page.evaluate(() => document.querySelector('.di-pages').shadowRoot.querySelectorAll('.di-columns[style]').length), 0);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'columns-pages.png') });
    await page.evaluate(() => { window.draftEditor.pageView = 'web'; }); await page.waitForTimeout(700);
    const w = await look('web'); near(w.gap, CM, 'Web'); assert.equal(w.line, 'solid');
  });
  await check('a very wide gap leaves the words their room', async () => {
    await set(TEXT.replace('columns:2', 'columns:2 | gap:100mm'), 'pages'); const p = await look('pages'); near(p.gap, p.wide / 4, 'a quarter of the width');
  });
  await check('print: the same gap and line', async () => {
    const html = await page.evaluate(() => { window.draftEditor.text = window.draftEditor.text.replace('gap:100mm', 'gap:1cm | divider:yes'); return new Promise(r => setTimeout(r, 900)).then(() => window.draftEditor.printHTML()); });
    const q = await browser.newPage(); await q.setContent(html);
    const s = await q.evaluate(() => { const c = getComputedStyle(document.querySelector('.di-columns')); return [c.columnGap, c.columnRuleStyle, document.querySelectorAll('.di-columns[style]').length]; });
    assert.match(s[0], /^(min\(|calc\()?1cm|^37\.79|^min\(37\.79/); assert.deepEqual(s.slice(1), ['solid', 0]);
    await q.close();
  });
  await check('Return saves after a click on the line’s checkbox or beside it, never while held down; no ring round the dialog', async () => {
    for (const where of ['label', 'beside']) {
      await set(TEXT, 'pages');
      const d = await openBreak(), line = () => page.evaluate(() => /\{break section[^}]*divider:yes/.test(window.draftEditor.text));
      await d.getByText('A line between the columns').click();
      if (where === 'beside') await d.locator('.di-actions').click({ position: { x: 200, y: 5 } });
      assert.notEqual(await d.evaluate(x => { x.focus(); return getComputedStyle(x).outlineStyle; }), 'auto');
      await d.evaluate(x => x.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', repeat: true, bubbles: true, cancelable: true })));
      assert.ok(await d.isVisible(), 'held down: still open');
      await page.keyboard.press('Enter'); await d.waitFor({ state: 'detached' }); assert.ok(await line(), where);
    }
  });
  await check('the line is drawn on a high-resolution screen with the page shown small, in Print and Annotated', async () => {
    const sharp = await (await browser.newContext({ viewport: { width: 1100, height: 1000 }, deviceScaleFactor: 2 })).newPage();
    await sharp.goto(BASE + '?sample=columns'); await sharp.waitForFunction(() => window.draftEditor); await sharp.evaluate(() => window.draftEditor.ready);
    for (const view of ['pages', 'annotated']) {
      const at = await sharp.evaluate(async v => {
        const e = window.draftEditor; e.text = e.text.replace(/columns:2[^}]*/, 'columns:2 | gap:8mm | divider:yes'); e.pageView = v; await new Promise(r => setTimeout(r, 1200));
        const d = document.querySelector('.di-pages').shadowRoot.querySelector('.di-columns'); d.scrollIntoView(); const r = d.getBoundingClientRect(); return { x: r.x + r.width / 2 - 3, y: Math.max(r.y + 20, 300) };
      }, view);
      const png = (await sharp.screenshot({ clip: { ...at, width: 6, height: 10 } })).toString('base64');
      const contrast = await sharp.evaluate(async u => { const i = new Image(); i.src = 'data:image/png;base64,' + u; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const k = c.getContext('2d'); k.drawImage(i, 0, 0); const a = [...k.getImageData(0, 8, i.width, 1).data].filter((_, n) => n % 4 === 0); return Math.max(...a) - Math.min(...a); }, png);
      assert.ok(contrast > 40, `${view}: contrast ${contrast}`);
    }
    await sharp.close();
  });
  await check('a box’s title stays in one column with its first lines, and leaves no empty top edge behind, wherever it falls', async () => {
    for (let n = 1; n <= 40; n += 3) {
      const r = await page.evaluate(async n => {
        const W = 'The ferry crossed at dawn and came back at dusk with salt. ';
        window.draftEditor.pageView = 'pages';
        window.draftEditor.text = `# T\n\n{break section | start:continuous | columns:2}\n\n${W.repeat(7)}\n\n${'Words here. '.repeat(n)}\n\n{box note | title:"From the ferryman's long book of crossings"}\n${W.repeat(16)}\n\n${W.repeat(12)}\n{box end}\n\n${W.repeat(8)}\n`;
        const sheets = () => document.querySelector('.di-pages').shadowRoot.querySelector('.di-sheets');
        for (let w = 0; w < 80 && (sheets().textContent.match(/Words here/g) || []).length !== n; w++) await new Promise(r => setTimeout(r, 50));
        await new Promise(r => setTimeout(r, 60));
        const title = sheets().querySelector('.di-box-title'), d = title.closest('.di-columns').getBoundingClientRect(), g = document.createRange();
        const lines = x => { g.selectNodeContents(x); return [...g.getClientRects()].filter(r => r.height); }, t = lines(title), next = lines(title.nextElementSibling)[0], second = t[0].left > d.left + d.width / 2;
        return { one: new Set(t.map(r => Math.round(r.left / 20))).size === 1, below: next.top > t.at(-1).top, edge: !second || title.parentElement.classList.contains('di-next-column') || t[0].top - d.top > 60, ferries: (sheets().textContent.match(/ferry/g) || []).length };
      }, n);
      assert.deepEqual(r, { one: true, below: true, edge: true, ferries: 44 }, `${n} times`);
    }
  });
  await check('orientation: chosen in the dialog; that section’s pages turn, a continuous one after it stays with them, and the next goes back; no words lost', async () => {
    const W = n => Array.from({ length: n }, (_, i) => `Ferry ${i} crossed at dawn and came back with salt.`).join(' ');
    await set(`# T\n\n${W(20)}\n\n{break section}\n\n## Wide\n\n${W(60)}\n\n{break section | start:continuous | columns:2}\n\n${W(40)}\n\n{break section}\n\n## Back\n\n${W(5)}\n`, 'pages');
    const d = await openBreak(), turn = d.getByLabel('This section’s pages');
    await d.locator('.di-disclosure', { hasText: 'Orientation' }).locator('button, summary').first().click();
    await d.getByLabel('The section starts').selectOption('continuous'); assert.ok(await turn.isDisabled(), 'not for a section on the same page'); assert.match(await d.locator('.di-disclosure', { hasText: 'Orientation' }).textContent(), /choose “On a new page”/, 'and it says why, where a writer looks for it');
    if (process.env.SHOT) await d.screenshot({ path: process.env.SHOT });
    await d.getByLabel('The section starts').selectOption('new-page'); assert.ok(await turn.isEnabled());
    await turn.selectOption('landscape');
    assert.equal(await d.locator('output').textContent(), '{break section | orientation:landscape}');
    await d.getByRole('button', { name: 'Save' }).click(); await d.waitFor({ state: 'detached' }); await page.waitForTimeout(1800);
    const r = await page.evaluate(() => [...document.querySelector('.di-pages').shadowRoot.querySelectorAll('.di-sheets .di-sheet')].map(s => { const b = s.querySelector('.di-sheet-body'); return [s.offsetWidth > s.offsetHeight, b.scrollHeight - b.clientHeight, (b.textContent.match(/Ferry/g) || []).length]; }));
    const way = r.map(x => x[0]);
    assert.ok(!way[0] && !way.at(-1) && way.slice(1, -1).length > 2 && way.slice(1, -1).every(Boolean), JSON.stringify(r));
    assert.ok(r.every(x => x[1] <= 1), JSON.stringify(r)); assert.equal(r.reduce((a, x) => a + x[2], 0), 125);
  });
  await check('the line’s look: shown with the line, chosen in menus or as a CSS color, drawn in Web and Pages', async () => {
    await set(TEXT, 'pages');
    const d = await openBreak(), out = d.locator('output'), thick = d.getByLabel('Thickness');
    assert.equal(await thick.isVisible(), false, 'no line, no look');
    await d.getByLabel('A line between the columns').check();
    await thick.selectOption('3pt'); await d.getByLabel('Style').selectOption('dashed'); await d.getByLabel('Color', { exact: true }).selectOption('css');
    const color = d.getByLabel('Line color, as CSS'), save = d.getByRole('button', { name: 'Save' }), error = d.locator('.di-break-notes .di-error');
    const red = () => color.evaluate(x => { const p = document.createElement('i'); p.style.color = 'var(--di-error)'; x.after(p); const c = getComputedStyle(p).color; p.remove(); return getComputedStyle(x).borderTopColor === c; });
    assert.equal(await error.isVisible(), false, 'nothing typed yet: no complaint'); assert.equal(await red(), false);
    await save.click(); assert.match(await error.textContent(), /Type a color/); assert.ok(await red(), 'until Save is pressed');
    await color.fill('reddish'); assert.match(await error.textContent(), /isn’t a CSS color/); assert.ok(await red(), 'a mistake turns its box red');
    assert.equal(await save.getAttribute('aria-disabled'), null, 'and Save isn’t grayed');
    await d.getByLabel('Thickness').focus(); await save.click(); assert.ok(await color.evaluate(x => x === x.getRootNode().activeElement), 'Save goes to the red box');
    if (process.env.SHOT) await d.screenshot({ path: process.env.SHOT });
    await color.fill('73a'); assert.match(await d.locator('.di-break-notes .hint').textContent(), /Read as #73a/); assert.equal(await red(), false); assert.match(await out.textContent(), /divider_color:#73a\}$/);
    await color.fill('#7a2e1f');
    assert.equal(await out.textContent(), '{break section | start:continuous | columns:2 | divider:yes | divider_width:3pt | divider_style:dashed | divider_color:#7a2e1f}');
    await d.getByRole('button', { name: 'Save' }).click(); await d.waitFor({ state: 'detached' }); await page.waitForTimeout(1500);
    const rule = where => page.evaluate(w => { const r = w === 'web' ? document.querySelector('.di-read article.di-article') : document.querySelector('.di-pages').shadowRoot.querySelector('.di-sheets'); const c = getComputedStyle(r.querySelector('.di-columns')); return [c.columnRuleWidth, c.columnRuleStyle, c.columnRuleColor]; }, where);
    assert.deepEqual(await rule('pages'), ['4px', 'dashed', 'rgb(122, 46, 31)']);
    await page.evaluate(() => { window.draftEditor.pageView = 'web'; }); await page.waitForTimeout(700);
    assert.deepEqual(await rule('web'), ['4px', 'dashed', 'rgb(122, 46, 31)']);
  });
  await check('balance:no: each column runs to the foot of the page before the next; short text stays in one; no words lost', async () => {
    const W = 'The ferry crossed at dawn and came back at dusk with salt. ';
    for (const [name, n] of [['short', 4], ['one page', 20], ['pages', 90]]) {
      const r = await page.evaluate(async ([t, n]) => {
        window.draftEditor.pageView = 'pages'; window.draftEditor.text = t; await new Promise(r => setTimeout(r, 1700));
        return [...document.querySelector('.di-pages').shadowRoot.querySelectorAll('.di-sheets .di-sheet-body')].map(b => {
          const d = b.querySelector('.di-columns'), B = b.getBoundingClientRect(), z = B.width / b.offsetWidth, g = document.createRange(); if (!d) return { words: (b.textContent.match(/ferry/g) || []).length, over: 0 };
          g.selectNodeContents(d); const D = d.getBoundingClientRect(), rs = [...g.getClientRects()].filter(r => r.width), first = rs.filter(r => r.left < D.left + D.width / 2), second = rs.length - first.length;
          return { words: (b.textContent.match(/ferry/g) || []).length, over: b.scrollHeight - b.clientHeight, side: d.scrollWidth - d.clientWidth, second, short: (B.bottom - Math.max(...first.map(r => r.bottom))) / z };
        });
      }, [`# T\n\n{break section | start:continuous | columns:2 | balance:no}\n\n${W.repeat(n)}\n\n{break section | start:continuous}\n\nAfter.\n`, n]);
      assert.equal(r.reduce((a, p) => a + p.words, 0), n, `${name}: ${JSON.stringify(r)}`);
      assert.ok(r.every(p => p.over <= 1 && !(p.side > 1)), JSON.stringify(r));
      if (name === 'short') assert.equal(r[0].second, 0, 'all in the first column'); else assert.ok(r[0].second > 0 && r[0].short < 45, `${name}: the first column is full: ${JSON.stringify(r)}`);
    }
  });
  await check('no errors, and nothing refused by the Content Security Policy', async () => assert.deepEqual(errors, []));
  await browser.close();
  console.log(`\n${failed ? failed + ' failed' : 'all passed'}`); process.exit(failed ? 1 : 0);
})();
