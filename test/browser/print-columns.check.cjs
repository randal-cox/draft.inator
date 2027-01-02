// A browser check that a section's columns print, and that printing from Web prints the whole article: real columns on
// the drawn pages (src/editor/print-columns.js), since Safari prints CSS columns as one. Synthetic text only.
// Serve the repository (NO_OPEN=1 npm run demo -- 8931), then:
//   DRAFT_URL=http://localhost:8931/demo/editor/ node test/browser/print-columns.check.cjs     (BROWSER=webkit for WebKit)
const playwright = require('playwright');
const assert = require('node:assert/strict');
const BASE = process.env.DRAFT_URL || 'http://localhost:8931/demo/editor/', KIND = process.env.BROWSER || 'chromium';
const WORDS = 'The ferry crossed at dawn and came back at dusk with salt, rope, and letters. '.repeat(14).trim();
let failed = 0;
async function check(name, fn) { try { await fn(); console.log('ok   ' + name); } catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + String(e.stack || e).split('\n').slice(0, 6).join('\n     ')); } }

(async () => {
  const browser = await playwright[KIND].launch();
  const page = await (await browser.newContext({ viewport: { width: 1400, height: 1000 }, locale: 'en-GB' })).newPage(), errors = [];
  await page.addInitScript(() => { const q = () => { const w = window; w.print = () => {}; }; q(); });   // no print window
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (/Content Security Policy/.test(m.text())) errors.push(m.text()); });
  await page.goto(BASE + '?sample=pages'); await page.waitForFunction(() => window.draftEditor); await page.evaluate(() => window.draftEditor.ready);
  const set = async (text, view) => { await page.evaluate(([t, v]) => { window.draftEditor.text = t; window.draftEditor.pageView = v; }, [text, view]); await page.waitForTimeout(1500); };
  // Safari prints CSS columns as one, so Print sets them as real ones (print-columns.js). Playwright can't print from
  // WebKit: what is checked is the print frame, and that every character is where the columns on screen had it.
  const PRINTS = { paragraphs: 'columns:2 | gap:1cm | divider:yes}\n\n' + Array(4).fill(WORDS).join('\n\n'), three: 'columns:3}\n\n' + Array(5).fill(WORDS).join('\n\n'),
    lists: 'columns:2}\n\n' + [1, 2, 3, 4, 5, 6].map(i => `${i}. ${WORDS.slice(0, 400)}`).join('\n'), box: `columns:2}\n\n${WORDS}\n\n{box note | title:"Kept"}\n${WORDS}\n\n${WORDS}\n{box end}\n\n${WORDS}`,
    look: 'columns:2 | gap:1cm | divider:yes | divider_width:3pt | divider_style:dashed | divider_color:#7a2e1f | balance:no}\n\n' + Array(4).fill(WORDS).join('\n\n'),
    breaks: `columns:2}\n\n${WORDS}\n\n{break column}\n\n## Next\n\n${WORDS}` };
  for (const view of ['web', 'pages']) await check(`Print from ${view}: real columns on as many pages as it takes, nothing cut off, every word where the columns had it`, async () => {
    for (const [name, body] of Object.entries(PRINTS)) {
      await set(`# Columns\n\n{break section | start:continuous | ${body}\n`, view);
      const r = await page.evaluate(async () => {
        document.querySelectorAll('.di-print-frame').forEach(f => f.remove());
        document.querySelector('.di-menubar [data-cmd="print"]').click();
      setTimeout(() => document.querySelector('dialog.di-print-paper .di-print-go')?.click(), 200);   // Safari's note about a paper that isn't the usual one
        let f; for (let i = 0; i < 80 && !(f = document.querySelector('.di-print-frame'))?.contentDocument?.querySelector('.di-colset'); i++) await new Promise(ok => setTimeout(ok, 50));
        const sh = f.contentDocument.querySelector('.di-sheets'), chars = root => {
          const out = [], w = root.ownerDocument.createTreeWalker(root, 4), g = root.ownerDocument.createRange();
          for (let x = w.nextNode(); x; x = w.nextNode()) for (const m of x.data.matchAll(/\S/g)) { g.setStart(x, m.index); g.setEnd(x, m.index + 1); const q = g.getClientRects()[0]; if (q?.width) out.push([m[0], q.left, q.bottom]); }
          return out;
        };
        const cut = [...sh.querySelectorAll('.di-sheet-body')].filter(b => chars(b).some(c => c[2] > b.getBoundingClientRect().bottom + 1)).length;
        const cells = [...sh.querySelectorAll('.di-colset')].map(d => [...d.children].map(c => c.textContent.trim().length));
        const css = [...sh.querySelectorAll('.di-colset')].filter(d => getComputedStyle(d).columnCount !== 'auto').length;
        return { pages: sh.querySelectorAll('.di-sheet').length, cut, css, cells, text: sh.textContent.replace(/[\s-]/g, '').length, starts: [...sh.querySelectorAll('ol')].map(o => o.start),
          line: (c => c && [getComputedStyle(c, '::before').borderLeftWidth, getComputedStyle(c, '::before').borderLeftStyle, getComputedStyle(c, '::before').borderLeftColor])(sh.querySelector('.di-col + .di-col')) };
      });
      assert.equal(r.cut, 0, `${name}: cut off ${JSON.stringify(r)}`); assert.equal(r.css, 0); assert.ok(r.cells[0].every(n => n > 20), `${name}: words in each column ${JSON.stringify(r.cells)}`);
      assert.ok(r.text >= body.split('}').slice(1).join('}').replace(/\{[^}]*\}|[\s#-]|\d\. /g, '').length, `${name}: all the words`);
      if (name === 'look') assert.deepEqual(r.line, ['4px', 'dashed', 'rgb(122, 46, 31)']);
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
  await check('Print from Web with a footer of its own and no columns: as many pages as it takes', async () => {
    await set('# One column\n\n' + Array(9).fill(WORDS).join('\n\n') + '\n', 'web');
    const r = await page.evaluate(async () => {
      document.querySelectorAll('.di-print-frame').forEach(f => f.remove());
      document.querySelector('.di-menubar [data-cmd="print"]').click();
      setTimeout(() => document.querySelector('dialog.di-print-paper .di-print-go')?.click(), 200);   // Safari's note about a paper that isn't the usual one
      for (let i = 0; i < 80 && !document.querySelector('.di-print-frame')?.contentDocument?.querySelector('.di-sheet'); i++) await new Promise(ok => setTimeout(ok, 50));
      const b = [...document.querySelector('.di-print-frame').contentDocument.querySelectorAll('.di-sheet-body')];
      return [b.length, b.filter(x => x.scrollHeight > x.clientHeight + 20).length];
    });
    assert.ok(r[0] > 2, `${r[0]} pages`); assert.equal(r[1], 0, 'none too full');
  });
  await check('no errors, and nothing refused by the Content Security Policy', async () => assert.deepEqual(errors, []));
  await browser.close();
  console.log(`\n${failed ? failed + ' failed' : 'all passed'}`); process.exit(failed ? 1 : 0);
})();
