// A browser check of File → Export ▸ Word… (src/editor/docx-export.js and docx-export-dialog.js): the dialog that says
// what is lost, the file it saves, and that file brought back in. Synthetic text only. Serve the repository
// (NO_OPEN=1 npm run demo -- 8931), then:
//   DRAFT_URL=http://localhost:8931/demo/editor/ node test/browser/docx-export.check.cjs     (BROWSER=webkit for WebKit)
// SHOTS=dir saves the dialog there, wide and narrow, light and dark, and the file.
const playwright = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const BASE = process.env.DRAFT_URL || 'http://localhost:8931/demo/editor/', KIND = process.env.BROWSER || 'chromium', SHOTS = process.env.SHOTS || '';
const TEXT = fs.readFileSync(path.join(__dirname, '../fixtures/docx-export.md'), 'utf8').replace('/img/red.png', '/demo/sveltia/seed/static/uploads/red-mask.png')
  .replace('{figure /img/gone.png', '{figure /demo/wave.svg | alt:"A drawn wave"}\n\n{figure /img/gone.png') + '\n';
const WAVE = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 40"><path d="M0 20Q20 0 40 20T80 20" stroke="#024" fill="none"/></svg>';
let failed = 0;
async function check(name, fn) { try { await fn(); console.log('ok   ' + name); } catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + String(e.stack || e).split('\n').slice(0, 6).join('\n     ')); } }

(async () => {
  const browser = await playwright[KIND].launch(), page = await (await browser.newContext({ viewport: { width: 1300, height: 900 }, locale: 'en-US', acceptDownloads: true })).newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (/Content Security Policy/.test(m.text())) errors.push(m.text()); });
  await page.route('**/demo/wave.svg', r => r.fulfill({ contentType: 'image/svg+xml', body: WAVE }));
  await page.goto(BASE); await page.waitForFunction(() => window.draftEditor);
  const mount = (text, file = {}) => page.evaluate(async ([text, file]) => {
    const { mountEditor } = await import(new URL('../../src/editor/editor.js', location.href)), { Marked } = await import(new URL('../vendor/marked/marked.esm.js', location.href));
    const { markdownExtras } = await import(new URL('../../src/editor/markdown-extras.js', location.href)), katex = (await import(new URL('../../vendor/katex/katex.mjs', location.href))).default;
    const m = new Marked({ gfm: true }); m.use(markdownExtras(m));
    document.body.replaceChildren();
    window.__ed = mountEditor(document.body.appendChild(document.createElement('div')), { text, render: s => m.parse(s), math: { katex }, slug: 'fen-road', storageKey: null, versions: false, file });
    await window.__ed.ready; await new Promise(ok => setTimeout(ok, 600));
  }, [text, file]);
  const ask = async () => { await page.evaluate(() => document.querySelector('.di-menubar [data-cmd="export-docx"]').click()); const d = page.locator('dialog.di-docx'); await d.waitFor(); return d; };
  const save = async d => { const [got] = await Promise.all([page.waitForEvent('download'), d.locator('.di-docx-go').click()]); return { name: got.suggestedFilename(), bytes: fs.readFileSync(await got.path()) }; };

  let file;
  await check('The dialog says what is lost before anything is saved; Escape and Cancel save nothing', async () => {
    await mount(TEXT);
    const before = await page.evaluate(() => window.__ed.text);
    let downloads = 0; page.on('download', () => downloads++);
    let d = await ask();
    const lines = await d.locator('li').allTextContents();
    assert.ok(lines.some(l => /^1 comment, which stays in the article/.test(l)), lines.join('\n'));
    assert.ok(lines.some(l => /^1 picture that couldn’t be read.*“A cart that left”/.test(l)), lines.join('\n'));
    assert.ok(lines.some(l => /^1 live figure/.test(l)), lines.join('\n'));
    assert.equal(await d.getByRole('button', { name: 'Save', exact: true }).evaluate(b => b === document.activeElement), true, 'focus starts on Save');
    if (SHOTS) for (const [w, scheme] of [[1300, 'light'], [1300, 'dark'], [390, 'light'], [390, 'dark']]) {
      // Opened in each theme, as a writer would: the dialog's sticky parts take its color when it opens.
      await page.keyboard.press('Escape'); await page.setViewportSize({ width: w, height: 800 }); await page.emulateMedia({ colorScheme: scheme }); d = await ask(); await page.waitForTimeout(300);
      await page.screenshot({ path: path.join(SHOTS, `docx-dialog-${KIND}-${w}-${scheme}.png`) });
    }
    await page.setViewportSize({ width: 390, height: 800 });
    const box = await d.evaluate(x => { const b = x.getBoundingClientRect(); return { left: b.left, right: b.right, over: x.scrollWidth - x.clientWidth }; });
    assert.ok(box.left >= 0 && box.right <= 390 && box.over <= 0, JSON.stringify(box));
    await page.setViewportSize({ width: 1300, height: 900 }); await page.emulateMedia({ colorScheme: 'light' });
    await page.keyboard.press('Escape'); await d.waitFor({ state: 'detached' });
    d = await ask(); await d.getByRole('button', { name: 'Cancel' }).click(); await d.waitFor({ state: 'detached' });
    await page.waitForTimeout(300);
    assert.equal(downloads, 0); assert.equal(await page.evaluate(() => window.__ed.text), before);
  });
  await check('Save downloads the file, named as the other exports are, with its pictures: an SVG drawn as a PNG', async () => {
    file = await save(await ask());
    assert.equal(file.name, 'fen-road.docx');
    assert.equal(file.bytes.readUInt32LE(0), 0x04034b50);
    if (SHOTS) fs.writeFileSync(path.join(SHOTS, `fen-road-${KIND}.docx`), file.bytes);
    assert.equal(file.bytes.toString('latin1').split('word/media/image').length - 1, 4, 'two pictures, each named in its entry and the directory');
  });
  await check('The browser’s own XML reader takes every part, and the import brings the article back', async () => {
    const r = await page.evaluate(async b64 => {
      const { docxToMarkdown } = await import(new URL('../../src/editor/docx.js', location.href));
      const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0)), bad = [];
      const parseXML = s => { const d = new DOMParser().parseFromString(s, 'application/xml'); if (d.querySelector('parsererror')) bad.push(d.querySelector('parsererror').textContent); return d; };
      return { bad, md: (await docxToMarkdown(bytes, { parseXML })).markdown };
    }, file.bytes.toString('base64'));
    assert.deepEqual(r.bad, []);
    for (const want of ['# The fen road', '## What we did', '++low++', '$$ \\sum_{i=1}^{n}', '{table label:tab:1', '{break section | orientation:landscape}', 'alt:"A drawn wave"', '[^1]: Because of the *fen*']) assert.ok(r.md.includes(want), want + '\n' + r.md);
    assert.ok(!/SECRET|Cara/.test(r.md));
  });
  await check('A host chooses its formats; an article with nothing lost says so', async () => {
    await mount('# Plain\n\nWords.', { export: ['markdown'] });
    assert.equal(await page.locator('.di-menubar [data-cmd="export-docx"]').count(), 0);
    await mount('# Plain\n\nWords.');
    const d = await ask();
    assert.equal(await d.locator('li').count(), 0); assert.match(await d.textContent(), /Everything in this article has a place in Word/);
    await d.getByRole('button', { name: 'Cancel' }).click();
  });
  await check('No page errors, and nothing the content policy refused', async () => assert.deepEqual(errors, []));
  await browser.close();
  console.log(failed ? `${failed} failed` : 'all passed');
  process.exit(failed ? 1 : 0);
})();
