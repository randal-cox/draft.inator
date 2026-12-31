// Browser check for the preview's own bar (Randal, 31 Dec 2026): the buttons that edit sit over the text alone, and the
// preview has a bar of its own over it and outside it, with the preview control, its marks, "Headers and footers…" in
// Pages, and the preview's buttons. It goes with the preview, and holds up in every arrangement, narrow and short
// windows, focus mode, Plain, print, and with what a host turns off. Synthetic text only. Serve the repository
// (NO_OPEN=1 npm run demo -- 8921), then:
//   DRAFT_URL=http://localhost:8921/demo/editor/ node test/browser/preview-bar.check.cjs     (BROWSER=webkit for WebKit)
const playwright = require('playwright');
const assert = require('node:assert/strict');
const BASE = process.env.DRAFT_URL || 'http://localhost:8921/demo/editor/', KIND = process.env.BROWSER || 'chromium';
const results = [];
(async () => {
  const browser = await playwright[KIND].launch(), errors = [];
  const watch = p => p.on('pageerror', e => errors.push(e.message));
  const open = async (query = '?sample=anonymity', { width = 1300, height = 900, colorScheme = 'light' } = {}) => {
    const p = await (await browser.newContext({ viewport: { width, height }, colorScheme })).newPage(); watch(p);
    await p.goto(BASE + query); await p.waitForFunction(() => window.draftEditor); await p.evaluate(() => window.draftEditor.ready);
    await p.waitForTimeout(700);
    return p;
  };
  // An editor in a page of its own, with the options given (a function's source, run in the page).
  const mount = async (options, { width = 1200, height = 800 } = {}) => {
    const p = await (await browser.newContext({ viewport: { width, height } })).newPage(); watch(p);
    await p.goto(BASE); await p.waitForFunction(() => window.draftEditor);
    await p.evaluate(`(async () => {
      const { mountEditor } = await import(new URL('../../src/editor/editor.js', location.href));
      document.body.replaceChildren(); localStorage.clear();
      const host = document.body.appendChild(document.createElement('div')); host.id = 'mine';
      window.mine = mountEditor(host, { text: '# Masks\\n\\nA short synthetic page.\\n', storageKey: null, versions: false, ...(${options})() });
      await window.mine.ready;
    })()`);
    await p.waitForTimeout(500);
    return p;
  };
  const checks = [];
  const check = (name, fn) => checks.push([name, fn]);
  const box = l => l.evaluate(n => { const r = n.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; });
  const bar = p => p.locator('.di-preview-bar'), edit = p => p.locator('.di-edit-bar');
  const layout = async (p, id) => { await p.locator('.di-menubar .di-menu-button', { hasText: 'View' }).click(); await p.locator('.di-menu:not([hidden]) [role^=menuitem]', { hasText: 'Arrangement' }).first().hover(); await p.locator(`[role=menuitemradio][data-layout="${id}"]`).click(); await p.waitForTimeout(200); };
  const near = (a, b, why) => assert.ok(Math.abs(a - b) <= 1.5, `${why}: ${a} and ${b}`);

  check('side by side: the rows over the text alone, the bar over the preview alone and outside it, the menus over both', async () => {
    const p = await open();
    const [e, b, w, r, m, root] = await Promise.all([edit(p), bar(p), p.locator('.di-write'), p.locator('.di-read'), p.locator('.di-menubar'), p.locator('.di-editor')].map(box));
    assert.ok(e.r <= b.l + 1.5, 'the rows stop where the preview starts');
    near(e.l, w.l, 'rows and text start'); near(e.b, w.t, 'the text starts under its rows');
    near(b.l, r.l, 'bar and preview start'); near(b.r, r.r, 'bar and preview end'); near(b.b, r.t, 'the preview starts under its bar');
    assert.ok(m.w > root.w - 4, 'the menus span both');
    const tops = await edit(p).locator('.di-row-insert button').evaluateAll(l => new Set(l.map(n => Math.round(n.getBoundingClientRect().top))).size);
    assert.ok(tops > 1, 'a row wraps onto more lines');
    // Scrolled, the bar stays and nothing slides under it.
    await p.locator('.di-read').evaluate(n => { n.scrollTop = 200; });
    near((await box(bar(p))).t, b.t, 'the bar stays put');
    await p.close();
  });

  check('what is in the bar: the mark without opening anything, Pages, the preview’s zoom, and comments; none of them over the text', async () => {
    const p = await open();
    assert.match(await bar(p).locator('.di-anon-mark:visible').innerText(), /^⚠ 12 to check$/);
    assert.equal(await p.locator('.di-access-panel').isHidden(), true);
    assert.equal(await p.locator('.di-access-panel .di-anon-mark').count(), 0);
    assert.deepEqual(await bar(p).locator('[data-cmd]').evaluateAll(l => l.map(b => b.dataset.cmd)), ['pages', 'zoom', 'preview-comments']);
    assert.equal(await edit(p).locator('[data-cmd=pages], [data-cmd=preview-comments]').count(), 0);
    assert.equal(await edit(p).locator('[data-cmd=arrangement]').count(), 1);
    await bar(p).locator('[data-cmd=pages]').click();
    assert.equal(await bar(p).locator('[data-cmd=pages]').getAttribute('aria-pressed'), 'true');
    assert.equal(await p.locator('.di-pages').isVisible(), true);
    assert.equal(await bar(p).locator('[data-cmd=zoom]').isDisabled(), true, 'Pages fit the width: nothing to zoom');
    assert.equal(await bar(p).getByRole('button', { name: 'Headers and footers…' }).isVisible(), true);
    await bar(p).locator('[data-cmd=pages]').click(); assert.equal(await bar(p).locator('[data-cmd=zoom]').isDisabled(), false);
    await p.close();
  });

  check('each Zoom changes the pane it sits over, whichever pane was used last', async () => {
    const p = await open();
    const zooms = () => p.evaluate(() => { const d = document.querySelector('.di-editor').dataset; return [d.textZoom, d.previewZoom]; });
    await p.locator('.di-write').click({ position: { x: 200, y: 60 } });
    await bar(p).locator('[data-cmd=zoom]').click();
    assert.equal(await p.locator('.di-row-menu').getAttribute('aria-label'), 'Zoom the preview');
    await p.locator('.di-row-menu [role=menuitemradio]', { hasText: /^130%/ }).click();
    assert.deepEqual(await zooms(), ['100', '130']);
    await edit(p).locator('[data-cmd=zoom]').click(); await p.locator('.di-row-menu [role=menuitemradio]', { hasText: /^90%/ }).click();
    assert.deepEqual(await zooms(), ['90', '130']);
    assert.equal(await bar(p).locator('[data-cmd=zoom]').getAttribute('aria-label'), 'Zoom the preview, 130%');
    assert.equal(await edit(p).locator('[data-cmd=zoom]').getAttribute('aria-label'), 'Zoom the text, 90%');
    await p.close();
  });

  check('Write only: no bar. Preview only: no rows, the bar holds Arrangement, and focus follows it there and back', async () => {
    const p = await open();
    await layout(p, 'write');
    assert.equal(await bar(p).isVisible(), false); assert.equal(await edit(p).isVisible(), true);
    await edit(p).locator('[data-cmd=arrangement]').focus(); await p.keyboard.press('Enter');
    await p.locator('.di-row-menu [role=menuitemradio]', { hasText: 'Preview only' }).focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(200);
    assert.equal(await edit(p).isVisible(), false); assert.equal(await bar(p).isVisible(), true);
    assert.equal(await p.locator('.di-menubar').isVisible(), true);
    assert.equal(await p.evaluate(() => !!document.activeElement.closest('.di-preview-bar') && document.activeElement.dataset.cmd), 'arrangement');
    await p.keyboard.press('Enter');
    await p.locator('.di-row-menu [role=menuitemradio]', { hasText: 'Side by side' }).focus(); await p.keyboard.press('Enter'); await p.waitForTimeout(200);
    assert.equal(await p.evaluate(() => !!document.activeElement.closest('.di-edit-bar') && document.activeElement.dataset.cmd), 'arrangement');
    assert.equal(await bar(p).locator('[data-cmd=arrangement]').count(), 0);
    await p.close();
  });

  check('stacked, and side by side when narrow: rows, text, bar, preview, one under the other, both panes the same height', async () => {
    for (const [width, id] of [[1300, 'stacked'], [600, 'split'], [390, 'split']]) {
      const p = await open('?sample=anonymity', { width });
      if (id !== 'split') await layout(p, id);
      const [e, w, b, r] = await Promise.all([edit(p), p.locator('.di-write'), bar(p), p.locator('.di-read')].map(box));
      near(e.b, w.t, 'rows, then text'); near(w.b, b.t, 'text, then bar'); near(b.b, r.t, 'bar, then preview'); near(w.h, r.h, `panes at ${width}`);
      const over = await p.locator('.di-editor').evaluate(n => [...n.querySelectorAll('.di-preview-bar button, .di-edit-bar button')].filter(x => x.offsetWidth && x.getBoundingClientRect().right > n.getBoundingClientRect().right).length);
      assert.equal(over, 0, `nothing past the edge at ${width}`);
      await p.close();
    }
  });

  check('a short window: the rows scroll and the text keeps its room; the open panel stays inside the editor', async () => {
    for (const [width, height] of [[1100, 420], [390, 844], [1300, 500]]) {
      const p = await open('?sample=anonymity', { width, height });
      assert.ok((await box(p.locator('.di-write'))).h >= 78, `the text has room at ${width} × ${height}`);
      await p.locator('.di-access-toggle').click();
      const [q, e] = [await box(p.locator('.di-access-panel')), await box(p.locator('.di-editor'))];
      assert.ok(q.t >= e.t && q.b <= e.b + 1 && q.l >= e.l && q.r <= e.r + 1, `panel inside at ${width} × ${height}: ${JSON.stringify([q, e])}`);
      await p.close();
    }
  });

  check('the panel closes on Escape (back on its button), on a click in the bar, the page, or the text, and when the preview goes', async () => {
    const p = await open(), panel = p.locator('.di-access-panel'), toggle = p.locator('.di-access-toggle');
    await toggle.focus(); await p.keyboard.press('Enter'); assert.equal(await panel.isVisible(), true);
    await p.locator('.di-access-panel select').first().focus(); await p.keyboard.press('Escape');
    assert.equal(await panel.isVisible(), false); assert.equal(await p.evaluate(() => document.activeElement.classList.contains('di-access-toggle')), true);
    for (const at of [async () => { const b = await box(bar(p)); await p.mouse.click(b.l + 3, b.t + 3); }, () => p.locator('.di-read').click({ position: { x: 500, y: 500 } }), () => p.locator('.di-write').click({ position: { x: 200, y: 60 } })]) {
      await toggle.click(); assert.equal(await panel.isVisible(), true); await at(); assert.equal(await panel.isVisible(), false);
    }
    await toggle.click(); await p.keyboard.press(process.platform === 'darwin' ? 'Meta+\\' : 'Control+\\'); await p.waitForTimeout(200);
    assert.equal(await bar(p).isVisible(), false);
    await p.keyboard.press(process.platform === 'darwin' ? 'Meta+\\' : 'Control+\\'); await p.waitForTimeout(200);
    assert.equal(await bar(p).isVisible(), true); assert.equal(await panel.isVisible(), false, 'it does not come back open');
    await p.close();
  });

  check('names and order for a screen reader and the keyboard: menus, rows, text, the bar, the preview; every button named', async () => {
    const p = await open();
    assert.equal(await bar(p).getAttribute('role'), 'group'); assert.equal(await bar(p).getAttribute('aria-label'), 'Preview controls');
    assert.deepEqual(await p.locator('.di-editor [role=toolbar]').evaluateAll(l => l.map(n => n.getAttribute('aria-label'))), ['View', 'Formatting', 'Insert', 'Preview']);
    const order = await p.evaluate(() => { const all = [...document.querySelectorAll('.di-editor *')]; return ['.di-menubar', '.di-edit-bar', '.di-write', '.di-access-toggle', '.di-anon-mark', '.di-row-preview', '.di-read'].map(s => all.indexOf(document.querySelector(s))); });
    assert.deepEqual(order, order.slice().sort((a, b) => a - b));
    assert.equal(await bar(p).locator('button:visible').evaluateAll(l => l.filter(b => !(b.getAttribute('aria-label') || b.textContent).trim()).length), 0);
    assert.equal(await p.locator('.di-editor').evaluate(n => [...n.querySelectorAll('*')].filter(x => [...x.attributes].some(a => a.name.startsWith('on'))).length), 0, 'no inline handlers');
    await p.close();
  });

  check('Show toolbar off hides the buttons in both bars and keeps the preview control; Versions, in the preview’s place, takes the bar’s too', async () => {
    const p = await open();
    await p.locator('.di-menubar .di-menu-button', { hasText: 'View' }).click(); await p.locator('.di-menu:not([hidden]) [role^=menuitem]', { hasText: 'Show toolbar' }).click();
    assert.equal(await edit(p).isVisible(), false); assert.equal(await p.locator('.di-access-toggle').isVisible(), true); assert.equal(await bar(p).locator('[data-cmd]:visible').count(), 0);
    await p.locator('.di-menubar .di-menu-button', { hasText: 'View' }).click(); await p.locator('.di-menu:not([hidden]) [role^=menuitem]', { hasText: 'Show toolbar' }).click();
    assert.equal(await bar(p).locator('[data-cmd=pages]').isVisible(), true);
    await p.locator('.di-menubar .di-menu-button', { hasText: 'File' }).click(); await p.locator('.di-menu:not([hidden]) [role^=menuitem]', { hasText: /^Versions/ }).click(); await p.waitForTimeout(500);
    assert.equal(await p.locator('.di-editor.di-versions-open').count(), 1); assert.equal(await bar(p).isVisible(), false);
    await p.close();
  });

  check('Plain fills the window without either bar, from Stacked too', async () => {
    const p = await open();
    await layout(p, 'stacked');
    await edit(p).locator('[data-cmd=plain]').click(); await p.waitForTimeout(200);
    assert.equal(await bar(p).isVisible(), false); assert.equal(await edit(p).isVisible(), false);
    assert.ok((await box(p.locator('.di-write'))).h > 850, 'the whole window');
    await p.close();
  });

  check('focus mode fades the bar with the rows, and the pointer brings both back', async () => {
    const p = await open(), seen = () => p.evaluate(() => ['.di-edit-bar', '.di-preview-bar'].map(s => getComputedStyle(document.querySelector(s)).opacity));
    await p.locator('.di-write').click({ position: { x: 200, y: 60 } });
    await edit(p).locator('[data-cmd=focus-mode]').click(); await p.locator('.di-write').click({ position: { x: 200, y: 60 } });
    await p.keyboard.type('a'); await p.waitForTimeout(700);
    assert.deepEqual(await seen(), ['0', '0']);
    await p.mouse.move(500, 500); await p.mouse.move(540, 540); await p.waitForTimeout(500);
    assert.deepEqual(await seen(), ['1', '1']);
    await p.close();
  });

  check('printed, the bar is not there', async () => {
    const p = await open(); await p.emulateMedia({ media: 'print' });
    assert.equal(await bar(p).isVisible(), false); assert.equal(await edit(p).isVisible(), false);
    await p.close();
  });

  check('hosts: no access conditions leaves the buttons; toolbarRows without the view row leaves them out, and the bar goes when empty; a host’s own item stays over the text', async () => {
    let p = await mount(() => ({ toolbar: { items: [{ id: 'hello', label: 'Say hello', onClick: () => { window.said = true; }, row: 'format' }] } }));
    assert.equal(await p.locator('.di-access-bar').count(), 0); assert.equal(await bar(p).isVisible(), true); assert.equal(await bar(p).locator('[data-cmd=zoom]').isVisible(), true);
    await edit(p).locator('[data-host=hello]').click(); assert.equal(await p.evaluate(() => window.said), true);
    await p.close();
    p = await mount(() => ({ toolbarRows: { view: false } }));
    assert.equal(await bar(p).isVisible(), false); assert.equal(await edit(p).locator('.di-row').count(), 2);
    await p.close();
    p = await mount(() => ({ toolbarRows: { view: false, format: false, insert: false } }));
    assert.equal(await edit(p).isVisible(), false); assert.equal(await p.locator('.di-menubar').isVisible(), true);
    await p.close();
    p = await mount(() => ({ toolbarStore: { get: () => ({ view: ['arrangement', 'tidy'] }), set() {} } }));
    assert.equal(await bar(p).isVisible(), false, 'a writer’s layout without the preview’s buttons is kept');
    await p.close();
  });

  check('long names wrap inside the bar, and it reads in dark', async () => {
    const p = await open('?sample=anonymity', { width: 760, colorScheme: 'dark' });
    await p.locator('.di-access-toggle-text').evaluate(n => { n.textContent = 'Previewing: Members of the synthetic reading group and their invited guests · Printed handout for the second session of the winter'; });
    const [t, b] = [await box(p.locator('.di-access-toggle')), await box(bar(p))];
    assert.ok(t.r <= b.r && t.h > 40, 'two lines, inside');
    const c = await bar(p).evaluate(n => { const s = getComputedStyle(n); return [s.color, s.backgroundColor]; });
    assert.notEqual(c[0], c[1]);
    await p.close();
  });

  // A few at a time: each has a page of its own.
  let i = 0;
  await Promise.all(Array.from({ length: 3 }, async () => {
    while (i < checks.length) {
      const [name, fn] = checks[i++];
      try { await fn(); results.push(true); console.log('ok   ' + name); }
      catch (e) { results.push(false); console.log('FAIL ' + name + '\n     ' + (e.stack || e).toString().split('\n').slice(0, 7).join('\n     ')); }
    }
  }));
  if (errors.length) { results.push(false); console.log('FAIL page errors\n     ' + [...new Set(errors)].join('\n     ')); }
  await browser.close();
  console.log(`${results.filter(Boolean).length} of ${results.length} passed (${KIND})`);
  process.exit(results.every(Boolean) ? 0 : 1);
})();
