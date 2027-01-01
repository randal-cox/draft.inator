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
    assert.match(await d.getByRole('alert').textContent(), /needs a length/); assert.equal(await save.getAttribute('aria-disabled'), 'true');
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
  // Safari prints CSS columns as one, so Print sets them as real ones (print-columns.js). Playwright can't print from
  // WebKit: what is checked is the print frame, and that every character is where the columns on screen had it.
  const PRINTS = { paragraphs: 'columns:2 | gap:1cm | divider:yes}\n\n' + Array(4).fill(WORDS).join('\n\n'), three: 'columns:3}\n\n' + Array(5).fill(WORDS).join('\n\n'),
    lists: 'columns:2}\n\n' + [1, 2, 3, 4, 5, 6].map(i => `${i}. ${WORDS.slice(0, 400)}`).join('\n'), box: `columns:2}\n\n${WORDS}\n\n{box note | title:"Kept"}\n${WORDS}\n\n${WORDS}\n{box end}\n\n${WORDS}`,
    breaks: `columns:2}\n\n${WORDS}\n\n{break column}\n\n## Next\n\n${WORDS}` };
  for (const view of ['web', 'pages']) await check(`Print from ${view}: real columns on as many pages as it takes, nothing cut off, every word where the columns had it`, async () => {
    for (const [name, body] of Object.entries(PRINTS)) {
      await set(`# Columns\n\n{break section | start:continuous | ${body}\n`, view);
      const r = await page.evaluate(async () => {
        document.querySelectorAll('.di-print-frame').forEach(f => f.remove());
        document.querySelector('.di-menubar [data-cmd="print"]').click();
        let f; for (let i = 0; i < 80 && !(f = document.querySelector('.di-print-frame'))?.contentDocument?.querySelector('.di-colset'); i++) await new Promise(ok => setTimeout(ok, 50));
        const sh = f.contentDocument.querySelector('.di-sheets'), chars = root => {
          const out = [], w = root.ownerDocument.createTreeWalker(root, 4), g = root.ownerDocument.createRange();
          for (let x = w.nextNode(); x; x = w.nextNode()) for (const m of x.data.matchAll(/\S/g)) { g.setStart(x, m.index); g.setEnd(x, m.index + 1); const q = g.getClientRects()[0]; if (q?.width) out.push([m[0], q.left, q.bottom]); }
          return out;
        };
        const cut = [...sh.querySelectorAll('.di-sheet-body')].filter(b => chars(b).some(c => c[2] > b.getBoundingClientRect().bottom + 1)).length;
        const cells = [...sh.querySelectorAll('.di-colset')].map(d => [...d.children].map(c => c.textContent.trim().length));
        const css = [...sh.querySelectorAll('.di-colset')].filter(d => getComputedStyle(d).columnCount !== 'auto').length;
        return { pages: sh.querySelectorAll('.di-sheet').length, cut, css, cells, text: sh.textContent.replace(/[\s-]/g, '').length, starts: [...sh.querySelectorAll('ol')].map(o => o.start) };
      });
      assert.equal(r.cut, 0, `${name}: cut off ${JSON.stringify(r)}`); assert.equal(r.css, 0); assert.ok(r.cells[0].every(n => n > 20), `${name}: words in each column ${JSON.stringify(r.cells)}`);
      assert.ok(r.text >= body.split('}').slice(1).join('}').replace(/\{[^}]*\}|[\s#-]|\d\. /g, '').length, `${name}: all the words`);
      if (name === 'lists') assert.ok(r.starts.length > 1 && r.starts.every((s, i) => !i || s >= r.starts[i - 1]) && r.starts.at(-1) > 1, `numbers go on: ${r.starts}`);
    }
    await set(`# Columns\n\n{break section | start:continuous | ${PRINTS.box}\n`, 'pages');
    const off = await page.evaluate(async () => {
      const m = await import('/src/editor/print-columns.js'), root = document.querySelector('.di-pages').shadowRoot, sh = root.querySelector('.di-sheets'), g = document.createRange();
      const at = () => { const o = [], w = document.createTreeWalker(sh, 4); for (let x = w.nextNode(); x; x = w.nextNode()) for (const c of x.data.matchAll(/\S/g)) { g.setStart(x, c.index); g.setEnd(x, c.index + 1); const q = g.getClientRects()[0]; if (q?.width) o.push([c[0], q.left, q.top]); } return o; };
      const was = at(), css = new CSSStyleSheet(); css.replaceSync(m.PRINT_COLUMNS_CSS); root.adoptedStyleSheets = [...root.adoptedStyleSheets, css]; m.setPrintColumns(sh);
      const now = at(); let j = 0, far = 0; for (const c of was) { while (j < now.length && now[j][0] !== c[0] && now[j][0] === '-') j++; const z = now[j++]; if (!z || z[0] !== c[0] || Math.hypot(z[1] - c[1], z[2] - c[2]) > 3) far++; }
      root.adoptedStyleSheets = root.adoptedStyleSheets.slice(0, -1); return [far, was.length];
    });
    assert.ok(off[0] <= off[1] * 0.03, `moved: ${off}`);
  });
  await check('no errors, and nothing refused by the Content Security Policy', async () => assert.deepEqual(errors, []));
  await browser.close();
  console.log(`\n${failed ? failed + ' failed' : 'all passed'}`); process.exit(failed ? 1 : 0);
})();
