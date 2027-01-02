// A browser check of File → Export → Markdown, plain… (src/editor/markdown-export.js and its dialog). Synthetic text
// only. Serve the repository (NO_OPEN=1 npm run demo -- 8931), then:
//   DRAFT_URL=http://localhost:8931/demo/editor/ node test/browser/markdown-export.check.cjs     (BROWSER=webkit for WebKit)
// SHOTS=dir saves the dialog there, wide and narrow, light and dark.
const playwright = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const BASE = process.env.DRAFT_URL || 'http://localhost:8931/demo/editor/', KIND = process.env.BROWSER || 'chromium', SHOTS = process.env.SHOTS || '';
let failed = 0;
async function check(name, fn) { try { await fn(); console.log('ok   ' + name); } catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + String(e.stack || e).split('\n').slice(0, 6).join('\n     ')); } }
const TEXT = `---
title: The made-up ferry
slug: ferry
---

# The made-up ferry

{box note | title:"Mind the tide" | comment:"PRIVATE"}
The ferry crossed {comment id:a1}at dawn{comment end | id:a1}, as {cite turner-1969-ritual | cue:"Turner 1969"} says. See {ref fig:boat} and {ref fig:none}.
{box end}

{figure /uploads/red-mask.png | alt:"A boat" | caption:"The boat" | label:fig:boat | align:left | width:40%}

{access audience:editor}
EDITORS ONLY.
{access otherwise}
Everyone else.
{access end}

$$ a = b $$ {#eq:one}

{break page}

{widget big} and ++under++, x^2^.

{comment threads}
{ "a1": { "messages": [ { "by": "Pat Made-up", "at": "2026-12-24T10:02:00Z", "text": "PRIVATE thought" } ] } }
{comment end}
`;

(async () => {
  const browser = await playwright[KIND].launch(), page = await (await browser.newContext({ viewport: { width: 1300, height: 900 }, locale: 'en-US', acceptDownloads: true })).newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (/Content Security Policy/.test(m.text())) errors.push(m.text()); });
  await page.goto(BASE); await page.waitForFunction(() => window.draftEditor);
  const mount = (text, file = {}) => page.evaluate(async ([text, file]) => {
    const { mountEditor } = await import(new URL('../../src/editor/editor.js', location.href));
    document.body.replaceChildren();
    window.__ed = mountEditor(document.body.appendChild(document.createElement('div')), { text, slug: 'ferry', storageKey: null, versions: false, file,
      access: { conditions: [{ id: 'audience', label: 'Reader', values: [{ id: 'public', label: 'Everyone' }, { id: 'editor', label: 'Editor' }] }] } });
    await window.__ed.ready; await new Promise(ok => setTimeout(ok, 500));
  }, [text, file]);
  const open = async () => { await page.evaluate(() => document.querySelector('.di-menubar [data-cmd="export-plain-markdown"]').click()); const d = page.locator('dialog.di-mdx'); await d.waitFor(); return d; };
  const text = () => page.evaluate(() => window.__ed.text);

  await check('In Export, after Markdown; a host that lists its formats chooses it', async () => {
    await mount(TEXT, { export: ['markdown', 'html'] });
    assert.equal(await page.locator('.di-menubar [data-cmd="export-plain-markdown"]').count(), 0);
    await mount(TEXT);
    assert.deepEqual(await page.evaluate(() => [...document.querySelectorAll('.di-menubar [data-cmd^="export-"]')].map(b => b.dataset.cmd)), ['export-markdown', 'export-plain-markdown', 'export-html', 'export-pdf']);
  });
  await check('The dialog lists what is lost, whose copy it is, and nothing private; Cancel and Escape make no file', async () => {
    const before = await text(), d = await open(), says = await d.textContent();
    for (const s of ['1 box became ordinary paragraphs', '1 comment was left out', '{widget big}', '{ref fig:none}', 'This copy is for: Everyone']) assert.ok(says.includes(s), s);
    assert.doesNotMatch(says, /PRIVATE|EDITORS|Pat Made-up/);
    assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Download');
    assert.equal(await d.getAttribute('aria-labelledby').then(id => page.evaluate(i => document.getElementById(i).textContent, id)), 'Export plain Markdown');
    let files = 0; page.on('download', () => files++);
    await d.getByRole('button', { name: 'Cancel' }).click(); await d.waitFor({ state: 'detached' });
    await open(); await page.keyboard.press('Escape'); await d.waitFor({ state: 'detached' });
    await page.waitForTimeout(200); assert.equal(files, 0); assert.equal(await text(), before);
  });
  await check('Download, from the keyboard: ordinary Markdown, and the article unchanged', async () => {
    const before = await text(), d = await open(), [file] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Enter')]);
    assert.equal(file.suggestedFilename(), 'ferry-plain.md');
    const md = fs.readFileSync(await file.path(), 'utf8');
    assert.match(md, /^# The made-up ferry\n\n\*\*Mind the tide\*\*\n\nThe ferry crossed at dawn, as \(.*Turner.*1969.*\) says\. See Figure 1 and \{ref fig:none\}\.\n\n!\[A boat\]\(\/uploads\/red-mask\.png\)\n\n\*\*Figure 1\.\*\* The boat\n\nEveryone else\.\n\n\$\$ a = b \$\$ \(1\)\n\n\{widget big\} and under, x\^2\^\.\n/);
    assert.doesNotMatch(md, /PRIVATE|EDITORS|Pat Made-up|\{box|\{comment/);
    await d.waitFor({ state: 'detached' }); assert.equal(await text(), before);
  });
  await check('A passage that can’t be told apart stops it, and says where', async () => {
    await mount('One.\n\n{access end}\n\nTwo.\n');
    await page.evaluate(() => document.querySelector('.di-menubar [data-cmd="export-plain-markdown"]').click()); await page.waitForTimeout(200);
    assert.equal(await page.locator('dialog.di-mdx').count(), 0);
    assert.match(await page.evaluate(() => document.body.textContent), /Plain Markdown not made, so nothing private gets out: 3:1/);
  });
  await check('It fits at 1300 and 390 wide, in light and dark: nothing past the sides, the buttons in view', async () => {
    await mount(TEXT + '\n' + Array.from({ length: 12 }, (_, i) => `{unknown-${i} with a fairly long name}`).join(' ') + '\n');
    for (const colorScheme of ['light', 'dark']) for (const [width, height] of [[1300, 900], [390, 700]]) {
      await page.emulateMedia({ colorScheme }); await page.setViewportSize({ width, height });
      const d = await open();
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `mdexport-${width}-${colorScheme}.png`) });
      const r = await d.evaluate(n => { const b = n.getBoundingClientRect(), g = n.querySelector('.di-primary').getBoundingClientRect(), l = n.querySelector('.di-mdx-lost'); return { left: b.left, right: b.right, bottom: b.bottom, go: g.bottom, wide: l.scrollWidth - l.clientWidth, scrolls: l.scrollHeight > l.clientHeight }; });
      assert.ok(r.left >= 0 && r.right <= width && r.bottom <= height && r.go <= r.bottom && r.wide <= 0, JSON.stringify(r));
      await d.getByRole('button', { name: 'Cancel' }).click(); await d.waitFor({ state: 'detached' });
    }
  });
  await check('No page errors, and nothing the security policy refused', async () => assert.deepEqual(errors, []));
  await browser.close();
  process.exit(failed ? 1 : 0);
})();
