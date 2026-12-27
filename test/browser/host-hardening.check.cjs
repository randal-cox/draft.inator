// A browser check of what a host app needs to embed the editor cleanly, in headless Chromium (not part of `npm test`,
// which runs on Node alone). Serve the repository first, then run this:
//   NO_OPEN=1 node scripts/serve.js 8828 &
//   node test/browser/host-hardening.check.cjs       (DRAFT_URL=… for another address)
// It needs Playwright (require('playwright')) with its Chromium. On a bare host page (test/browser/host.html), under
// the strictest security policy the editor needs:
//   - editor.destroy(): mounting and destroying 20 times leaves the page's listeners on document and window, its
//     observers, its pending timers, and its broadcast channels as they were, and the host element empty;
//   - the editor is its own size container: side by side stacks in a 600 px box in a 1600 px window, and stays side by
//     side in a wide box;
//   - the spellcheck option and editor.setSpellcheck(), in the text box and in Tidy view, across turning Tidy off and on;
//   - host toolbar items: drawn like the editor's own, keyboard and tooltip included, grayed by isEnabled, a menu of
//     their own (Tools) that goes with its last item, and a group that hides when everything in it is hidden;
//   - the demo page as a host (/demo/editor/?host=items): its Word of the day button and Tools item, and its Browser
//     spellcheck switch.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

const BASE = process.env.DRAFT_URL || 'http://localhost:8828/';
const PAGE = BASE + 'test/browser/host.html';
const results = [];
async function check(name, fn) {
  try { await fn(); results.push(['ok', name]); console.log('ok   ' + name); }
  catch (e) { results.push(['FAIL', name]); console.log('FAIL ' + name + '\n     ' + (e.stack || e).toString().split('\n').slice(0, 6).join('\n     ')); }
}

// Counts what the page has outside the editor's own element: listeners on window and document (by target, type,
// function, and capture, as the browser dedupes them), observers observing, timers pending, channels open.
function track() {
  const T = window.__track = { listeners: [], timers: new Set(), intervals: new Set(), observers: new Set(), channels: new Set() };
  const cap = o => (typeof o === 'boolean' ? o : !!(o && o.capture));
  const add = EventTarget.prototype.addEventListener, remove = EventTarget.prototype.removeEventListener;
  EventTarget.prototype.addEventListener = function (type, fn, o) {
    if ((this === window || this === document) && fn && !(o && o.once)) {
      const c = cap(o);
      if (!T.listeners.some(x => x.t === this && x.type === type && x.fn === fn && x.c === c)) T.listeners.push({ t: this, type, fn, c, at: new Error().stack });
    }
    return add.call(this, type, fn, o);
  };
  EventTarget.prototype.removeEventListener = function (type, fn, o) {
    const c = cap(o);
    T.listeners = T.listeners.filter(x => !(x.t === this && x.type === type && x.fn === fn && x.c === c));
    return remove.call(this, type, fn, o);
  };
  const st = window.setTimeout, ct = window.clearTimeout, si = window.setInterval, ci = window.clearInterval;
  window.setTimeout = function (fn, ms, ...a) { const id = st.call(window, (...b) => { T.timers.delete(id); if (typeof fn === 'function') fn(...b); }, ms, ...a); T.timers.add(id); return id; };
  window.clearTimeout = function (id) { T.timers.delete(id); return ct.call(window, id); };
  window.setInterval = function (fn, ms, ...a) { const id = si.call(window, fn, ms, ...a); T.intervals.add(id); return id; };
  window.clearInterval = function (id) { T.intervals.delete(id); return ci.call(window, id); };
  for (const name of ['MutationObserver', 'ResizeObserver', 'IntersectionObserver']) {
    const Orig = window[name];
    if (!Orig) continue;
    window[name] = class extends Orig {
      observe(...a) { T.observers.add(this); return super.observe(...a); }
      disconnect() { T.observers.delete(this); return super.disconnect(); }
    };
  }
  const BC = window.BroadcastChannel;
  if (BC) window.BroadcastChannel = class extends BC {
    constructor(n) { super(n); T.channels.add(this); }
    close() { T.channels.delete(this); return super.close(); }
  };
  window.__counts = () => ({ listeners: T.listeners.length, timers: T.timers.size, intervals: T.intervals.size, observers: T.observers.size, channels: T.channels.size });
}

async function open(browser, { width = 1400, height = 900 } = {}) {
  const context = await browser.newContext({ viewport: { width, height } });
  const page = await context.newPage();
  await page.addInitScript(track);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(PAGE, { waitUntil: 'networkidle' });
  page.errors = errors;
  return { page, context };
}

// Mount an editor in a new box (window.__ed), with one of the option sets below (the page's policy allows no eval, so
// options with functions are written here, in the page, and chosen by name).
const mount = (page, { box = '', tidy = false, preset = 'none', n = 0 } = {}) => page.evaluate(async ({ box, tidy, preset, n }) => {
  const { mountEditor } = await import('/src/editor/editor.js');
  const codemirror = tidy ? await import('/vendor/codemirror/codemirror.mjs') : null;
  document.querySelectorAll('.host-box').forEach(n => n.remove());
  const host = document.createElement('div');
  host.className = 'host-box';
  if (box) host.style.cssText = box;
  const el = document.createElement('div');
  host.append(el); document.body.append(host);
  const extra = {
    none: {},
    save: { save: async () => 'Saved' },
    spellOff: { spellcheck: false },
    keep: { storageKey: 'destroy-keep' },
    destroy: { storageKey: 'destroy-check-' + n, versions: { key: 'destroy-check-' + n }, save: async () => 'Saved',
      toolbar: { items: [{ id: 'x', label: 'Mine', icon: 'table', menu: 'Tools', row: 'insert', onClick() {} }] } },
    items: { toolbar: { items: [
      { id: 'count', label: 'Word count', icon: 'table', menu: 'Tools', row: 'insert', group: 'tools', onClick(ed) { window.__clicked = (window.__clicked || 0) + 1; window.__got = typeof ed.insert; } },
      { id: 'shout', label: 'Shout', glyph: '!', row: 'format', group: 'blocks', key: 'Shift+1', isEnabled: ed => ed.text.includes('shout'), onClick() { window.__shout = true; } }
    ] } }
  }[preset];
  window.__ed = mountEditor(el, { text: '# Title\n\nSome words, enough to see.\n', render: md => '<p>' + md.replace(/[<&]/g, '') + '</p>', layout: 'split', ...(codemirror && { tidy: { codemirror } }), ...extra });
  await window.__ed.ready;
}, { box, tidy, preset, n });

const spellAttrs = page => page.evaluate(() => {
  const n = document.querySelector('.di-tidy-host')?.shadowRoot.querySelector('.cm-content') || document.querySelector('textarea.di-source');
  return ['spellcheck', 'autocorrect', 'autocapitalize'].map(a => n.getAttribute(a)).join(' ');
});

(async () => {
  const browser = await chromium.launch();

  await check('destroy(): 20 mounts and destroys leave listeners, observers, timers, and channels as they were', async () => {
    const { page, context } = await open(browser);
    await page.waitForTimeout(300);
    const baseline = await page.evaluate(() => window.__counts());
    for (let i = 0; i < 20; i++) {
      const tidy = i % 2 === 0;
      await mount(page, { tidy, preset: 'destroy', n: i });
      await page.evaluate(async () => {
        const ed = window.__ed;
        ed.insert(' More words.', { at: ed.text.length });
        document.querySelector('.di-menubar .di-menu-button').click();   // a menu left open
        await new Promise(r => setTimeout(r, 50));
      });
      const during = await page.evaluate(() => window.__counts());
      assert.ok(during.listeners > baseline.listeners, 'mounted, the editor listens on the document');
      await page.evaluate(async () => {
        const host = window.__ed;
        await host.destroy();
        const el = document.querySelector('.host-box > div');
        if (el.childNodes.length || el.className || el.dataset.layout) throw new Error('the host element is left as it was given: ' + el.outerHTML.slice(0, 200));
        await host.destroy();   // twice is harmless
      });
    }
    await page.waitForTimeout(1500);   // announcements and CodeMirror's measuring finish
    const after = await page.evaluate(() => window.__counts());
    if (after.listeners !== baseline.listeners) console.log(await page.evaluate(() => window.__track.listeners.map(x => x.type + ' ' + x.at.split('\n').slice(2, 4).join(' | ')).join('\n')));
    assert.deepEqual(after, baseline);
    // A destroyed editor's host element can take a new editor, with nothing doubled.
    await mount(page, { preset: 'save' });
    assert.equal(await page.evaluate(() => document.querySelectorAll('.di-menubar').length), 1);
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('destroy(): an open merge resolves { accepted: false }, an open dialog closes, the recovery copy is kept', async () => {
    const { page, context } = await open(browser);
    await mount(page, { preset: 'keep' });
    const r = await page.evaluate(async () => {
      const ed = window.__ed;
      ed.insert('Unsaved words. ', { at: 0 });
      const merged = ed.openMerge({ theirs: ed.text + '\n\nTheirs.' });
      await new Promise(r => setTimeout(r, 50));
      await ed.destroy();
      return { merged: await merged, kept: Object.keys(localStorage).some(k => k.startsWith('destroy-keep:draft')), dialogs: document.querySelectorAll('dialog[open]').length };
    });
    assert.equal(r.merged.accepted, false);
    assert.equal(r.kept, true);
    assert.equal(r.dialogs, 0);
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('the editor is its own container: side by side stacks in a 600 px box in a 1600 px window', async () => {
    const { page, context } = await open(browser, { width: 1600, height: 1000 });
    const panes = () => page.evaluate(() => {
      const w = document.querySelector('.di-write').getBoundingClientRect(), r = document.querySelector('.di-read').getBoundingClientRect();
      const ed = document.querySelector('.di-editor').getBoundingClientRect();
      return { stacked: r.top >= w.bottom - 1, editorWidth: Math.round(ed.width), writeWidth: Math.round(w.width) };
    });
    await mount(page, { box: 'width: 600px; height: 700px;' });
    let p = await panes();
    assert.equal(p.editorWidth, 600, 'the editor fills its 600 px box');
    assert.equal(p.stacked, true, 'stacked in a narrow box');
    assert.ok(p.writeWidth > 560, 'the text pane takes the whole width');
    await mount(page, { box: 'width: 1200px; height: 700px;' });
    p = await panes();
    assert.equal(p.stacked, false, 'side by side in a wide box');
    assert.equal(p.editorWidth, 1200);
    // In a flex column with flex: 1 (the integration guide's layout), it still has its width.
    await mount(page, { box: 'display: flex; flex-direction: column; height: 600px; width: 900px;' });
    await page.evaluate(() => { const e = document.querySelector('.di-editor'); e.style.flex = '1'; e.style.minHeight = '0'; e.style.height = 'auto'; });
    p = await panes();
    assert.equal(p.editorWidth, 900);
    assert.equal(p.stacked, false);
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  for (const tidy of [false, true]) {
    const where = tidy ? 'Tidy view' : 'the text box';
    await check(`spellcheck in ${where}: the option, setSpellcheck(), and turning Tidy off and on`, async () => {
      const { page, context } = await open(browser);
      await mount(page, { tidy });
      assert.equal(await page.evaluate(() => window.__ed.spellcheck), true);
      assert.match(await spellAttrs(page), /^true/, 'on by default');
      await mount(page, { tidy, preset: 'spellOff' });
      assert.equal(await spellAttrs(page), 'false off off', 'spellcheck: false');
      assert.equal(await page.evaluate(() => window.__ed.spellcheck), false);
      if (tidy) {
        await page.evaluate(() => { const t = document.querySelector('[data-cmd=tidy]'); t.click(); t.click(); });
        assert.equal(await page.evaluate(() => document.querySelector('[data-cmd=tidy]').getAttribute('aria-checked')), 'true');
        assert.equal(await spellAttrs(page), 'false off off', 'still off after Tidy off and on');
      }
      await page.evaluate(() => window.__ed.setSpellcheck(true));
      assert.match(await spellAttrs(page), /^true/, 'setSpellcheck(true)');
      if (tidy) {
        await page.evaluate(() => document.querySelector('[data-cmd=tidy]').click());
        assert.match(await spellAttrs(page), /^true/, 'still on with Tidy off');
      }
      await page.evaluate(() => window.__ed.setSpellcheck(false));
      assert.equal(await spellAttrs(page), 'false off off', 'setSpellcheck(false)');
      assert.deepEqual(page.errors, []);
      await context.close();
    });
  }

  await check('host toolbar items look and behave like the editor\'s own', async () => {
    const { page, context } = await open(browser);
    await mount(page, { preset: 'items' });
    const info = await page.evaluate(() => {
      const b = document.querySelector('.di-row-insert [data-host=count]'), s = document.querySelector('.di-row-format [data-group=blocks] [data-host=shout]');
      const names = [...document.querySelectorAll('.di-menubar > .di-view > .di-menu-button')].map(x => x.textContent);
      const tools = [...document.querySelectorAll('.di-menu')].find(m => m.getAttribute('aria-label') === 'Tools');
      const groups = [...document.querySelectorAll('.di-row-insert > .di-group')].map(g => g.dataset.group);
      return { title: b.title, aria: b.getAttribute('aria-label'), icon: !!b.querySelector('svg.di-icon'), cls: b.type, names, item: tools.querySelector('[role=menuitem][data-host]').textContent, cmd: b.dataset.cmd,
        shoutDisabled: s.disabled, shoutTitle: s.title, groups };
    });
    assert.equal(info.title, 'Word count');
    assert.equal(info.aria, 'Word count');
    assert.equal(info.icon, true);
    assert.deepEqual(info.names.slice(-2), ['Insert', 'Tools'], 'the menubar in its order');
    assert.equal(info.cmd, 'host:count', 'a command in the registry');
    assert.equal(info.item, 'Word count');
    assert.equal(info.shoutDisabled, true, 'isEnabled false: grayed');
    assert.equal(info.shoutTitle, 'Shout (Shift+1)');
    assert.deepEqual(info.groups, ['numbered', 'pointers', 'layout', 'host', 'edit'], 'a group of its own is the host group, before Edit');
    // The keyboard: from Insert, Right opens Tools; End to the item, last after a line; Enter runs it.
    await page.locator('.di-menu-button', { hasText: 'Insert' }).focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('End');
    assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Word count');
    await page.keyboard.press('Enter');
    assert.equal(await page.evaluate(() => window.__clicked), 1);
    assert.equal(await page.evaluate(() => window.__got), 'function', 'onClick gets the editor object');
    assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Tools', 'focus back on the menu');
    await page.locator('.di-row-insert [data-host=count]').click();
    assert.equal(await page.evaluate(() => window.__clicked), 2);
    // isEnabled follows the text; refreshToolbar asks again.
    await page.evaluate(() => { window.__ed.insert('shout ', { at: 0 }); window.__ed.refreshToolbar(); });
    assert.equal(await page.evaluate(() => document.querySelector('[data-host=shout]').disabled), false);
    // The command palette lists it and runs it through the registry.
    await page.keyboard.press('Control+/');
    await page.locator('dialog.di-palette-dialog').waitFor();
    await page.keyboard.type('Word count');
    assert.equal(await page.evaluate(() => document.querySelector('dialog.di-palette-dialog .di-pal-item')?.dataset.cmd), 'host:count');
    await page.keyboard.press('Enter');
    assert.equal(await page.evaluate(() => window.__clicked), 3, 'run from the palette');
    // Added later, then removed: the line before the host's items goes with the last; a menu of the host's own goes with
    // its last item; the host group in the row goes when nothing is in it.
    const r = await page.evaluate(() => {
      const ed = window.__ed;
      const off = ed.addToolbarItem({ id: 'later', label: 'Later', menu: 'tools', onClick() {} });
      const both = document.querySelectorAll('.di-menu[aria-label=Tools] [data-host]').length;
      off();
      ed.removeToolbarItem('count');
      ed.addToolbarItem({ id: 'mine', label: 'Mine', menu: 'Review', onClick() {} });
      const review = [...document.querySelectorAll('.di-menu-button')].map(b => b.textContent).slice(-2).join(' ');
      ed.removeToolbarItem('mine');
      return { both, sep: document.querySelectorAll('.di-menu[aria-label=Tools] [data-host-sep]').length, review, reviewGone: !document.querySelector('.di-menu[aria-label=Review]'),
        group: !!document.querySelector('.di-row-insert [data-group=host]'), again: ed.removeToolbarItem('count'),
        tab: [...document.querySelectorAll('.di-menu-button')].filter(b => b.getAttribute('tabindex') === '0').length };
    });
    assert.equal(r.both, 2, "'tools' found the Tools menu");
    assert.equal(r.sep, 0, 'the line went with the last item');
    assert.equal(r.review, 'Tools Review', 'a menu of its own goes last');
    assert.equal(r.reviewGone, true, 'and goes with its last item');
    assert.equal(r.group, false);
    assert.equal(r.again, false);
    assert.equal(r.tab, 1, 'one menu in the tab order');
    // An item in Insert goes where the host group is (as its button would): before Edit, between lines; removing it
    // takes its line too. One naming an editor's group joins its end.
    const ins = await page.evaluate(() => {
      window.__ed.addToolbarItem({ id: 'ins', label: 'My block', menu: 'Insert', onClick() {} });
      const menu = document.querySelector('.di-menu[aria-label=Insert]');
      const mine = menu.querySelector('[data-host=ins]');
      const out = { before: mine.previousElementSibling.getAttribute('role'), after: mine.nextElementSibling.getAttribute('role'), then: mine.nextElementSibling.nextElementSibling.dataset.cmd };
      window.__ed.removeToolbarItem('ins');
      window.__ed.addToolbarItem({ id: 'num', label: 'Numbered thing', menu: 'Insert', row: 'insert', group: 'numbered', onClick() {} });
      const num = menu.querySelector('[data-host=num]');
      out.joins = num.previousElementSibling.dataset.cmd + ' ' + num.nextElementSibling.getAttribute('role');
      out.rowJoins = document.querySelector('.di-row-insert [data-group=numbered] [data-host=num]') ? 'yes' : 'no';
      window.__ed.removeToolbarItem('num');
      out.lines = menu.querySelectorAll('[data-host-sep]').length;
      return out;
    });
    assert.deepEqual(ins, { before: 'separator', after: 'separator', then: 'edit', joins: 'table separator', rowJoins: 'yes', lines: 0 });
    // View → Toolbar buttons hides host buttons with the editor's own.
    await page.evaluate(() => document.querySelector('[data-cmd=toolbar]').click());
    assert.equal(await page.evaluate(() => document.querySelector('[data-host=shout]').getClientRects().length), 0, 'not drawn');
    // A bad item is refused with a reason.
    const err = await page.evaluate(() => { try { window.__ed.addToolbarItem({ id: 'x y', label: 'X', onClick() {} }); return null; } catch (e) { return e.name; } });
    assert.equal(err, 'TypeError');
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  await check('a group with every button hidden takes no room (Edit, with Tidy on)', async () => {
    const { page, context } = await open(browser);
    await mount(page, { tidy: true });
    assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('[data-group=edit]')).display), 'none');
    await page.evaluate(() => document.querySelector('[data-cmd=tidy]').click());
    assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('[data-group=edit]')).display), 'flex');
    assert.deepEqual(page.errors, []);
    await context.close();
  });

  // The demo page as a host (/demo/editor/?host=items, the pull request's Try page): its own button and menu items are
  // there to see without the console, and its Browser spellcheck switch turns the browser's spellcheck off and on.
  await check('the demo with ?host=items: Word of the day in the insert row and Insert, an item in Tools, and a spellcheck switch', async () => {
    const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(BASE + 'demo/editor/?host=items&versions=off', { waitUntil: 'networkidle' });
    await page.evaluate(() => window.draftEditor.ready);
    const word = await page.evaluate(() => import('/demo/editor/host-items.mjs').then(m => m.wordOfTheDay()));
    const button = page.locator('.di-row-insert [data-group=host] [data-host=word-of-the-day]');
    assert.equal(await button.isVisible(), true, 'the host button is drawn in the insert row, in a fresh profile');
    assert.match(await button.textContent(), /Word of the day/, 'with its label');
    // Click it: today's word goes in at the cursor.
    await page.evaluate(() => window.draftEditor.insert('', { at: 0 }));
    await button.click();
    assert.ok(await page.evaluate(w => window.draftEditor.text.includes(w), word), 'the button inserts the word of the day');
    // Insert has it too; Tools has the host's own item, which opens the demo's message.
    await page.locator('.di-menu-button', { hasText: 'Insert' }).click();
    assert.equal(await page.locator('.di-menu[aria-label=Insert] [data-host=word-of-the-day]').isVisible(), true);
    await page.keyboard.press('Escape');
    await page.locator('.di-menu-button', { hasText: 'Tools' }).click();
    const about = page.locator('.di-menu[aria-label=Tools] [data-host=about-host-items]');
    assert.equal(await about.isVisible(), true, 'Tools lists the host item');
    await about.click();
    await page.locator('dialog.demo-notice').waitFor();
    await page.locator('dialog.demo-notice button.di-primary').click();
    // The Browser spellcheck switch, shown above the toolbar, drives setSpellcheck.
    const spell = page.locator('.di-host-header .demo-spellcheck');
    assert.equal(await spell.isVisible(), true);
    assert.equal(await spell.isChecked(), true, 'on at the start');
    assert.match(await spellAttrs(page), /^true/);
    await page.getByLabel('Browser spellcheck').uncheck();
    assert.equal(await page.evaluate(() => window.draftEditor.spellcheck), false);
    assert.equal(await spellAttrs(page), 'false off off', 'unchecked: the browser spellcheck is off');
    await page.getByLabel('Browser spellcheck').check();
    assert.match(await spellAttrs(page), /^true/, 'checked again: on');
    // ?spellcheck=off starts it off.
    await page.goto(BASE + 'demo/editor/?host=items&spellcheck=off&versions=off', { waitUntil: 'networkidle' });
    await page.evaluate(() => window.draftEditor.ready);
    assert.equal(await page.locator('.demo-spellcheck').isChecked(), false);
    assert.equal(await spellAttrs(page), 'false off off');
    assert.deepEqual(errors, []);
    await context.close();
  });

  await browser.close();
  const failed = results.filter(r => r[0] !== 'ok').length;
  console.log(`\n${results.length - failed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
