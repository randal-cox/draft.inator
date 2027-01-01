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

  check('side by side the two bars end on the same line, at every width, in a short window, in Pages, and with rows hidden, customized, or left out', async () => {
    const same = async (p, why) => {
      const [e, b, w, r] = await Promise.all([edit(p), bar(p), p.locator('.di-write'), p.locator('.di-read')].map(box));
      near(e.t, b.t, `${why}: tops`); near(e.b, b.b, `${why}: bottoms`); near(w.t, r.t, `${why}: panes start`); near(w.b, r.b, `${why}: panes end`);
      const inside = await bar(p).evaluate(n => { const a = n.getBoundingClientRect(); return [...n.querySelectorAll('button')].filter(x => x.offsetWidth).every(x => { const r = x.getBoundingClientRect(); return r.bottom <= a.bottom + 1 && r.right <= a.right + 1; }); });
      assert.ok(inside, `${why}: nothing past the bar`);
      return e.h;
    };
    const p = await open(), heights = new Set();
    for (const pages of [false, true]) {
      if (pages) { await bar(p).locator('[data-cmd=pages]').click(); await p.locator('.di-sheet').first().waitFor(); }
      for (const width of [800, 960, 1100, 1300, 1600, 2000, 2560]) {
        await p.setViewportSize({ width, height: 900 }); await p.waitForTimeout(60);
        heights.add(Math.round(await same(p, `${width}${pages ? ' in Pages' : ''}`)));
      }
      for (const [width, height] of [[1100, 420], [800, 500]]) { await p.setViewportSize({ width, height }); await p.waitForTimeout(60); await same(p, `${width} × ${height}`); assert.ok((await box(p.locator('.di-write'))).h >= 78, 'the text keeps its room'); }
    }
    assert.ok(heights.size > 2, 'the rows wrapped to different heights');
    // Stacked and back, the bars are one row again.
    await p.setViewportSize({ width: 1300, height: 900 }); await layout(p, 'stacked'); await layout(p, 'split'); await same(p, 'back from Stacked');
    // Show toolbar off: the text starts at the top, beside the preview's bar; on again, as before.
    const show = async () => { await p.locator('.di-menubar .di-menu-button', { hasText: 'View' }).click(); await p.locator('.di-menu:not([hidden]) [role^=menuitem]', { hasText: 'Show toolbar' }).click(); };
    await show(); near((await box(p.locator('.di-write'))).t, (await box(bar(p))).t, 'no rows: the text from the top'); near((await box(p.locator('.di-write'))).b, (await box(p.locator('.di-read'))).b, 'both to the foot');
    await show(); await same(p, 'shown again');
    await p.close();
    for (const [why, options] of [['one row', () => ({ toolbarRows: { format: false, insert: false } })], ['no insert row', () => ({ toolbarRows: { insert: false } })],
      ['a writer’s own layout', () => ({ toolbarStore: { get: () => ({ view: ['arrangement', 'pages'], format: ['bold'] }), set() {} } })]]) {
      const q = await mount(options); await same(q, why); await q.close();
    }
    // Without the preview's bar, the preview starts at the top.
    const q = await mount(() => ({ toolbarRows: { view: false } }));
    near((await box(q.locator('.di-read'))).t, (await box(edit(q))).t, 'no bar: the preview from the top'); near((await box(q.locator('.di-read'))).b, (await box(q.locator('.di-write'))).b, 'both to the foot');
    await q.close();
  });

  check('Pages: the paper, Margins…, and Headers and footers… in the bar change what Document settings changes, once each; the Pages button stays put', async () => {
    const p = await open('?sample=details');
    const tools = p.locator('.di-pages-tools'), paper = p.locator('.di-paper-button'), fm = () => p.evaluate(() => window.draftEditor.text.split('\n---')[0]);
    assert.equal(await tools.isVisible(), false, 'not in Web');
    const at = await box(bar(p).locator('[data-cmd=pages]'));
    await bar(p).locator('[data-cmd=pages]').click(); await p.locator('.di-sheet').first().waitFor();
    const now = await box(bar(p).locator('[data-cmd=pages]')); near(at.l, now.l, 'the button across'); near(at.t, now.t, 'the button down');
    assert.deepEqual(await tools.locator('button').evaluateAll(l => l.map(b => b.textContent.replace('▾', ''))), [await paper.locator('.di-tb-label').innerText(), 'Margins…', 'Headers and footers…']);
    await p.evaluate(() => { window.seen = []; window.draftEditor.on('document', e => window.seen.push(e.paths)); });
    const before = await fm();
    // Automatic says so on the button and in the menu, with the paper it gives, and what it means on hover.
    assert.match(await paper.innerText(), /^Automatic \((Letter|A4)\)/); const auto = await paper.locator('.di-tb-label').innerText();
    // Three buttons alike: height, face, border, corners, and text; the same ring from the keyboard.
    const looks = await tools.locator('button').evaluateAll(l => l.map(b => { const s = getComputedStyle(b), t = getComputedStyle(b.querySelector('.di-tb-label')); return [b.offsetHeight, Math.round(b.getBoundingClientRect().top), s.backgroundColor, s.borderTopColor, s.borderTopWidth, s.borderRadius, s.color, s.textDecorationLine, t.fontSize, t.fontWeight].join(); }));
    assert.equal(new Set(looks).size, 1, looks.join(' | '));
    const rings = [], tab = KIND === 'webkit' ? 'Alt+Tab' : 'Tab'; await paper.focus();
    for (const key of [tab, tab, 'Shift+' + tab, 'Shift+' + tab]) { await p.keyboard.press(key); rings.push(await p.evaluate(() => { const b = document.activeElement, s = getComputedStyle(b); return [!!b.closest('.di-pages-tools'), s.outlineStyle, s.outlineWidth, s.outlineColor, s.outlineOffset].join(); })); }
    assert.equal(await p.evaluate(() => document.activeElement.classList.contains('di-paper-button')), true);
    assert.equal(new Set(rings).size, 1, rings.join(' | ')); assert.match(rings[0], /^true,(solid|auto)/);
    // The keyboard: Down opens the menu on the choice in force; the choices are the dialog's own.
    await paper.focus(); await p.keyboard.press('ArrowDown');
    const menu = p.locator('.di-row-menu'); assert.equal(await menu.getAttribute('aria-label'), 'Paper size');
    const labels = await menu.locator('[role=menuitemradio]').allInnerTexts();
    assert.equal(labels.length, 6); assert.equal(labels[5], 'Custom'); assert.equal(labels[0], auto); assert.match(await menu.locator('[role=menuitemradio]').first().getAttribute('title'), /Letter in the US and Canada/); assert.equal(await menu.locator('[aria-checked=true]').count(), 1);
    await menu.locator('[role=menuitemradio]', { hasText: 'A5' }).click();
    assert.equal(await paper.getAttribute('aria-label'), 'Paper size: A5'); assert.equal(await p.evaluate(() => document.activeElement.classList.contains('di-paper-button')), true);
    await p.waitForFunction(() => /A5/.test(document.querySelector('.di-pages-count').textContent));
    assert.deepEqual(await p.evaluate(() => window.seen), [['page.size']]);
    const byBar = await fm(); assert.notEqual(byBar, before); assert.match(byBar, /size: a5/);
    // Letter chosen, and Automatic, read differently even where Automatic gives Letter; Automatic is saved as before.
    const pick = async t => { await paper.click(); await menu.locator('[role=menuitemradio]', { hasText: t }).click(); return paper.getAttribute('aria-label'); };
    assert.equal(await pick(/^Letter/), 'Paper size: Letter'); assert.equal(await pick(/^Automatic/), `Paper size: ${auto}`); assert.match(await fm(), /size: auto/);
    await pick(/^A5/); await p.evaluate(() => { window.seen.length = 1; });
    // The one already in force changes nothing.
    await paper.click(); await menu.locator('[role=menuitemradio]', { hasText: 'A5' }).click(); assert.equal(await p.evaluate(() => window.seen.length), 1);
    // The dialog shows it, and its own Save writes the same.
    await bar(p).getByRole('button', { name: 'Margins…' }).click();
    const dialog = p.locator('dialog.di-doc-dialog'); await dialog.waitFor();
    assert.equal(await p.evaluate(() => document.activeElement.closest('[data-path]').dataset.path), 'page.margin.top');
    assert.deepEqual(await dialog.locator('[data-path="page.size"] option').allInnerTexts(), labels);
    assert.equal(await dialog.locator('[data-path="page.size"] select').inputValue(), 'a5');
    await dialog.locator('[data-path="page.margin.top"] input').fill('30mm'); await dialog.getByRole('button', { name: 'Save', exact: true }).click();
    assert.match(await fm(), /margin:[\s\S]*top: 30mm/); assert.equal(await p.evaluate(() => window.seen.length), 2);
    await p.close();
    const q = await open('?sample=details'); await q.evaluate(() => window.draftEditor.openDocumentSettings()); const d = q.locator('dialog.di-doc-dialog');
    await d.getByRole('tab', { name: 'Page' }).click(); await d.locator('[data-path="page.size"] select').selectOption('a5'); await d.getByRole('button', { name: 'Save', exact: true }).click();
    assert.equal(await q.evaluate(() => window.draftEditor.text.split('\n---')[0]), byBar, 'the same front matter as the dialog');
    await q.close();
    // Settings a host turned off, or handles itself, are not offered here either.
    const h = await mount(() => ({ file: { settings: false }, pageView: 'pages' })); assert.equal(await h.locator('.di-pages-tools').count(), 0); await h.close();
  });

  check('the Pages icon is one page, not two sheets: the same on its button, in View, and in Customize toolbar, and not Copy’s', async () => {
    const p = await open(), d = l => l.locator('svg path').first().getAttribute('d');
    const mine = await d(bar(p).locator('[data-cmd=pages]'));
    assert.match(mine, /^M4 2\.5h16v19H4z/);
    assert.notEqual(mine, await d(p.locator('.di-menu [data-cmd=copy]').first()));
    assert.equal(await bar(p).locator('[data-cmd=pages]').getAttribute('aria-label'), 'Pages view');
    await p.locator('.di-menubar .di-menu-button', { hasText: 'View' }).click(); await p.locator('.di-menu:not([hidden]) [role^=menuitem]', { hasText: 'Customize toolbar' }).click();
    const dialog = p.locator('dialog[open]'); await dialog.waitFor();
    assert.ok(await dialog.locator('svg path').evaluateAll((l, m) => l.some(x => x.getAttribute('d') === m), mine), 'in Customize toolbar');
    assert.equal(await p.locator('svg path').evaluateAll(l => l.filter(x => x.getAttribute('d').startsWith('M7 3h9l3 3')).length), 0, 'the old one is gone');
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
    await p.locator('.di-sheet').first().waitFor();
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
    const gap = (await box(panel)).t - (await box(toggle)).b; assert.ok(gap >= 0 && gap < 12, `right under its button: ${gap}`);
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
