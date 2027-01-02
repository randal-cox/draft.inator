// A browser check of links as chips in Tidy view (src/editor/links.js, link-dialog.js), in Chromium and WebKit (not part
// of `npm test`, which runs on Node alone). Serve the repository first, then run this:
//   NO_OPEN=1 node scripts/serve.js 8961 &
//   node test/browser/links.check.cjs       (BROWSER=webkit for one engine; DRAFT_URL=…; SHOTS=<folder> for screenshots)
// It needs Playwright (require('playwright')) with its Chromium and WebKit. It checks what a writer sees and does: the
// sample loads byte for byte; the words are real text and the address isn't on the page; typing a link by hand, with
// ⌘K, or into one's address never throws the cursor; Backspace, Delete, cut, typing over a selection, and Undo; the
// dialog, by mouse, Enter, and ⌘K; the context menu; copy and Find; the names a screen reader gets; light and dark;
// Tidy off; and no errors, with nothing refused by the Content Security Policy.
const playwright = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const BASE = process.env.DRAFT_URL || 'http://localhost:8961/demo/editor/';
const SHOTS = process.env.SHOTS || null;
const ENGINES = process.env.BROWSER ? [process.env.BROWSER] : ['chromium', 'webkit'];
const SAMPLE = fs.readFileSync(path.join(__dirname, '../../demo/editor/sample-links.md'), 'utf8');
const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';
const LAB = '[the lab site](https://example.org/lovelace-lab/masks)';
let failed = 0;

async function run(engine) {
  const browser = await playwright[engine].launch();
  const check = async (name, fn) => {
    try { await fn(); console.log(`ok   ${engine}: ${name}`); }
    catch (e) { failed++; console.log(`FAIL ${engine}: ${name}\n     ` + (e.stack || e).toString().split('\n').slice(0, 7).join('\n     ')); }
  };
  const errors = [];
  const open = async colorScheme => {
    const page = await (await browser.newContext({ viewport: { width: 1300, height: 850 }, colorScheme })).newPage();
    page.setDefaultTimeout(5000);
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error' || /Content Security Policy/i.test(m.text())) errors.push(m.text()); });
    await page.goto(BASE + '?sample=links&versions=off', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.draftEditor);
    await page.evaluate(() => window.draftEditor.ready);
    return page;
  };
  const page = await open('light');
  const text = () => page.evaluate(() => window.draftEditor.text);
  const view = fn => page.evaluate(`(() => { const v = document.querySelector('.di-tidy-host').tidyView; return ${fn}; })()`);
  const set = async (t, a = 0, z = a) => {
    await page.evaluate(([t, a, z]) => { window.draftEditor.text = t; const v = document.querySelector('.di-tidy-host').tidyView; v.focus(); v.dispatch({ selection: { anchor: a, head: z } }); }, [t, a, z]);
    await page.waitForTimeout(60);
  };
  const caret = () => view('v.state.selection.main.head');
  const arrows = page.locator('.di-tidy-host .di-tidy-link'), bars = page.locator('.di-tidy-host .di-tidy-link-open');
  const dlg = page.locator('dialog.di-link-dialog');
  const key = async (...ks) => { for (const k of ks) await page.keyboard.press(k); await page.waitForTimeout(40); };
  const shown = () => page.locator('.di-tidy-host .cm-content').evaluate(x => x.textContent);

  await check('the sample loads byte for byte; ten links are chips, their words text, the rest as written', async () => {
    assert.equal(await text(), SAMPLE);
    assert.equal(await arrows.count(), 10); assert.equal(await bars.count(), 10);
    const t = await shown();
    assert.ok(t.includes('kept at the lab site, with a longer guide for visitors'), t.slice(0, 200));
    assert.ok(!t.includes('lovelace-lab'), 'no address in the page’s text');
    for (const s of ['[the archive][archive]', 'https://example.org/bare', '<https://example.org/angle>', '`[words](https://example.org/code)`', '\\[words](https://example.org/escaped)', '[to be found]()']) assert.ok(t.includes(s), s);
    assert.equal(await page.locator('.di-tidy-host .di-tidy-citation').count(), 1, 'the citation in a link’s words keeps its chip');
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `links-${engine}-light.png`) });
  });

  await check('a screen reader’s names, and the tooltip with the whole address', async () => {
    assert.equal(await arrows.first().getAttribute('aria-label'), 'Link to https://example.org/lovelace-lab/masks. Click, or press Enter just before it, to change it.');
    assert.equal(await bars.first().getAttribute('aria-label'), 'Start of a link to https://example.org/lovelace-lab/masks');
    await arrows.nth(1).hover();
    const tip = page.locator('.di-tidy-host .di-tidy-tip');
    await tip.waitFor({ state: 'visible' });
    assert.equal(await tip.textContent(), 'https://example.org/lovelace-lab/guides/handling-and-storage?edition=2&section=light is where “a longer guide” goes, titled “Handling and storage”.');
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `links-${engine}-tip.png`) });
    await page.mouse.move(5, 5);
  });

  await check('typing a link by hand: a chip only once it is whole, the cursor after it', async () => {
    await set('', 0);
    const all = `See ${LAB}, and [masks](https://example.org/Mask_(theater) "The mask") too.`;
    for (const [i, c] of [...all].entries()) {
      await page.keyboard.type(c);
      const want = i + 1 > all.indexOf(' "The mask")') + 11 ? 2 : i + 1 >= 4 + LAB.length ? 1 : 0;
      assert.equal(await arrows.count(), want, all.slice(0, i + 1));
    }
    assert.equal(await text(), all); assert.equal(await caret(), all.length);
  });

  await check('⌘K puts a link in; its address, typed over https://, stays as written until the cursor leaves', async () => {
    await set('See the lab here.', 4, 11);
    await key(`${MOD}+k`);
    assert.equal(await text(), 'See [the lab](https://) here.');
    await page.keyboard.type('https://example.org/lab');
    assert.equal(await text(), 'See [the lab](https://example.org/lab) here.');
    assert.equal(await arrows.count(), 0, 'no chip over the address being typed');
    await key('ArrowRight');
    assert.equal(await arrows.count(), 1);
    await page.keyboard.type('!');
    assert.equal(await text(), 'See [the lab](https://example.org/lab)! here.');
  });

  await check('typing at each edge: before the link, in its words, and after it', async () => {
    const t = `a ${LAB} b`;
    await set(t, 2); await page.keyboard.type('x'); assert.equal(await text(), `a x${LAB} b`);
    await set(t, 2); await key('ArrowRight'); await page.keyboard.type('x'); assert.equal(await text(), t.replace('[the', '[xthe'));
    await set(t, 15); await page.keyboard.type('x'); assert.equal(await text(), t.replace('site]', 'sitex]'));
    await set(t, 15); await key('ArrowRight'); assert.equal(await caret(), 2 + LAB.length); await page.keyboard.type('x'); assert.equal(await text(), `a ${LAB}x b`);
    await set(`para\n\n${LAB}`, 6); await key('Enter'); assert.equal(await dlg.count(), 0); assert.equal(await text(), `para\n\n\n${LAB}`);
  });

  await check('a click on the first word puts the cursor in the words, not in a form', async () => {
    await set(`a ${LAB} b`, 0);
    const c = await view('(() => { const c = v.coordsAtPos(3, 1); return { x: c.left, y: (c.top + c.bottom) / 2 }; })()');
    await page.mouse.click(c.x + 2, c.y);
    assert.equal(await dlg.count(), 0); assert.equal(await caret(), 3);
  });

  await check('Backspace after the arrow takes the link away and keeps the words; Undo and Redo', async () => {
    const t = `a ${LAB} b`;
    await set(t, 2 + LAB.length);
    await key('Backspace');
    assert.equal(await text(), 'a the lab site b'); assert.equal(await caret(), 14);
    await key(`${MOD}+z`); assert.equal(await text(), t); assert.equal(await arrows.count(), 1);
    await key(`${MOD}+Shift+z`); assert.equal(await text(), 'a the lab site b');
    await set(t, 15); await key('Delete'); assert.equal(await text(), 'a the lab site b', 'Delete just before the arrow');
  });

  await check('Backspace at the start of the words deletes what is before the link; Delete before it, its first letter', async () => {
    await set(`a  ${LAB}`, 4); await key('Backspace'); assert.equal(await text(), `a ${LAB}`);
    await set(LAB, 1); await key('Backspace'); assert.equal(await text(), LAB);
    await set(LAB, 0); await key('Delete'); assert.equal(await text(), LAB.replace('[the', '[he'));
    await set('[ab](c)', 3); await key('Backspace', 'Backspace'); assert.equal(await text(), '[](c)'); assert.equal(await arrows.count(), 1);
    await page.keyboard.type('z'); assert.equal(await text(), '[z](c)');
    await key('Backspace', 'Backspace'); assert.equal(await text(), '', 'an empty link goes whole');
  });

  await check('a selection that ends inside a link: cut, or typed over, leaves no half; one Undo', async () => {
    const t = `a ${LAB} b`;
    await set(t, 0, 6); await page.keyboard.type('x'); assert.equal(await text(), 'x lab site b');
    await key(`${MOD}+z`); assert.equal(await text(), t);
    await set(t, 11, 2 + LAB.length + 2); await key('Backspace'); assert.equal(await text(), 'a the lab ');
    await key(`${MOD}+z`); assert.equal(await text(), t);
    await set(t, 3, 15); await page.keyboard.type('here'); assert.equal(await text(), t.replace('the lab site', 'here'));
  });

  await check('the dialog: a click opens it; only what changed is written; Undo; Remove link', async () => {
    const t = "a [w](<https://example.org/a b>  'T') b";
    await set(t);
    await arrows.first().click(); await dlg.waitFor();
    assert.equal(await dlg.getByLabel('Address').inputValue(), 'https://example.org/a b');
    assert.equal(await dlg.getByLabel('Title (optional)').inputValue(), 'T');
    assert.equal(await dlg.locator('button[type=submit]').getAttribute('aria-disabled'), 'true');
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `links-${engine}-dialog.png`) });
    await dlg.getByLabel('Address').fill('');
    assert.match(await dlg.locator('.di-error').textContent(), /needs an address/);
    await dlg.getByLabel('Address').fill('https://example.org/c');
    await page.keyboard.press('Enter'); await dlg.waitFor({ state: 'detached' });
    const now = t.replace('<https://example.org/a b>', '<https://example.org/c>');
    assert.equal(await text(), now); assert.equal(await caret(), now.length - 2);
    assert.equal(await arrows.count(), 1);
    await key(`${MOD}+z`); assert.equal(await text(), t);
    await arrows.first().click(); await dlg.waitFor(); await page.keyboard.press('Escape'); await dlg.waitFor({ state: 'detached' });
    assert.equal(await text(), t);
    await arrows.first().click(); await dlg.waitFor(); await dlg.getByRole('button', { name: 'Remove link' }).click();
    assert.equal(await text(), 'a w b');
  });

  await check('the keyboard: Enter at the end of the words, and ⌘K or ⌘E in the link, open it', async () => {
    const t = `a ${LAB} b`;
    for (const [at, k] of [[15, 'Enter'], [6, `${MOD}+k`], [6, `${MOD}+e`]]) {
      await set(t, at); await key(k); await dlg.waitFor();
      await page.keyboard.press('Escape'); await dlg.waitFor({ state: 'detached' });
      await page.keyboard.type('x'); assert.equal((await text()).length, t.length + 1, `${k}: typing goes on in the text`);
    }
  });

  await check('the context menu: Edit link…, Remove link, Copy address', async () => {
    await set(`a ${LAB} b`);
    await arrows.first().click({ button: 'right' });
    const menu = page.locator('.di-context-menu');
    await menu.waitFor();
    assert.equal(await menu.locator('[data-ctx=chip-edit]').textContent(), 'Edit link…');
    assert.equal(await menu.locator('[data-ctx=chip-move]').count(), 0);
    await menu.locator('[data-ctx=chip-remove]').click();
    assert.equal(await text(), 'a the lab site b');
  });

  await check('in an access passage: a chip that opens the Link dialog, and only its words in "Wording in this copy"', async () => {
    const link = '[the {cite turner-1969-ritual | cue:"Turner 1969"} mask](https://example.org/Mask_(theater) "The mask")';
    for (const [t, chips] of [[`We {access audience:public}saw ${link} there{access otherwise}saw it{access end}.`, 1],
      [`{access audience:public}\nWe saw ${link} there.\n{access end}\n`, 1], ['We {access audience:public:"saw [the mask](https://example.org/Mask_(theater)) there" | otherwise:"saw it"}.', 0]]) {
      await set(t);
      assert.equal(await arrows.count(), chips, t);
      await page.waitForFunction(() => /mask/.test(document.querySelector('.di-access-words')?.textContent || ''));
      const words = await page.locator('.di-access-words').first().textContent();
      assert.match(words, chips ? /saw the \(?Turner 1969\)? mask there/ : /^saw the mask there$/, words);
      assert.doesNotMatch(words, /↗|link to|example|[[\]]/i);
      if (!chips) continue;
      await arrows.first().click(); await dlg.waitFor(); await page.keyboard.press('Escape'); await dlg.waitFor({ state: 'detached' });
      assert.equal(await text(), t);
    }
  });

  await check('copying a link and pasting it keeps its Markdown', async () => {
    const t = `a ${LAB} b `;
    await set(t, 2, 2 + LAB.length); await key(`${MOD}+c`);
    await set(t, t.length); await key(`${MOD}+v`);
    assert.equal(await text(), t + LAB); assert.equal(await caret(), t.length + LAB.length);
  });

  await check('Find marks a match in the words, and the arrow for one in the address', async () => {
    await set(`a ${LAB} b`);
    await key(`${MOD}+f`);
    const q = page.locator('.di-find-dialog textarea').first();
    await q.fill('lab site'); await page.waitForTimeout(400);
    assert.ok(await page.locator('.di-tidy-host .di-find-hit').count() >= 1);
    await q.fill('lovelace'); await page.waitForTimeout(400);
    assert.equal(await page.locator('.di-tidy-host .di-find-hit .di-tidy-link').count(), 1);
    assert.equal(await text(), `a ${LAB} b`);
    await page.keyboard.press('Escape');
  });

  await check('Tidy off shows the link as written, and on again brings its chips back', async () => {
    await set(`a ${LAB} b`);
    const tidy = on => page.evaluate(on => { const v = document.querySelector('.di-tidy-host'); const b = [...document.querySelectorAll('[data-cmd="view-tidy"], [data-cmd="tidy"]')][0]; b.click(); }, on);
    await tidy(); await page.waitForTimeout(80);
    assert.equal(await shown(), `a ${LAB} b`); assert.equal(await page.locator('.di-tidy-link-words').count(), 0);
    await tidy(); await page.waitForTimeout(80);
    assert.equal(await arrows.count(), 1);
  });

  await check('dark: the arrow and the underline stand out from the page', async () => {
    const dark = await open('dark');
    if (SHOTS) await dark.screenshot({ path: path.join(SHOTS, `links-${engine}-dark.png`) });
    for (const p of [page, dark]) {
      if (p === page) await set(SAMPLE);
      const ratio = await p.locator('.di-tidy-host .di-tidy-link').first().evaluate(x => {
        const c = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
        const lum = s => { c.fillStyle = s; c.fillRect(0, 0, 1, 1); const [r, g, b] = [...c.getImageData(0, 0, 1, 1).data].map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
        const s = getComputedStyle(x), [a, b] = [lum(s.color), lum(s.backgroundColor)].sort((m, n) => n - m);
        return (a + .05) / (b + .05);
      });
      assert.ok(ratio >= 4.5, `contrast ${ratio.toFixed(2)}`);
    }
  });

  await check('no errors, and nothing refused by the Content Security Policy', async () => assert.deepEqual(errors, []));
  await browser.close();
}

(async () => {
  await Promise.all(ENGINES.map(run));
  console.log(failed ? `${failed} failed` : 'all passed');
  process.exit(failed ? 1 : 0);
})();
