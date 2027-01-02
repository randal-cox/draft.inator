// A browser check of File → Print across sheets… (src/editor/tiles.js): a page larger than the everyday paper, printed
// in pieces to be joined. Synthetic text only. Serve the repository (NO_OPEN=1 npm run demo -- 8931), then:
//   DRAFT_URL=http://localhost:8931/demo/editor/ node test/browser/print-sheets.check.cjs     (BROWSER=webkit for WebKit)
// SHOTS=dir saves the dialog and the sheets there.
const playwright = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');
const BASE = process.env.DRAFT_URL || 'http://localhost:8931/demo/editor/', KIND = process.env.BROWSER || 'chromium', SHOTS = process.env.SHOTS || '';
const WORDS = 'The ferry crossed at dawn and came back at dusk with salt, rope, and letters. '.repeat(12).trim();
let failed = 0;
async function check(name, fn) { try { await fn(); console.log('ok   ' + name); } catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + String(e.stack || e).split('\n').slice(0, 6).join('\n     ')); } }

(async () => {
  const browser = await playwright[KIND].launch(), page = await (await browser.newContext({ viewport: { width: 1300, height: 900 }, locale: 'en-US' })).newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (/Content Security Policy/.test(m.text())) errors.push(m.text()); });
  await page.goto(BASE); await page.waitForFunction(() => window.draftEditor);
  const mount = (settings, body = Array(9).fill(WORDS).join('\n\n')) => page.evaluate(async ([settings, text]) => {
    const { mountEditor } = await import(new URL('../../src/editor/editor.js', location.href));
    document.body.replaceChildren();
    window.__ed = mountEditor(document.body.appendChild(document.createElement('div')), { text, document: { page: settings }, storageKey: null, versions: false, pageView: { default: 'pages' }, file: { print: true } });
    await window.__ed.ready; await new Promise(ok => setTimeout(ok, 1500));
  }, [settings, '# A large page\n\n' + body + '\n']);
  const item = () => page.evaluate(() => { const i = document.querySelector('.di-menubar [data-cmd="print-tiles"]'); return i && !i.hidden; });
  const ask = async () => { await page.evaluate(() => document.querySelector('.di-menubar [data-cmd="print-tiles"]').click()); const d = page.locator('dialog.di-tiles'); await d.waitFor(); return d; };
  const print = async d => {
    await page.evaluate(() => { window.__p = false; document.querySelectorAll('.di-print-frame').forEach(f => f.remove()); new MutationObserver(l => { for (const m of l) for (const n of m.addedNodes) if (n.classList?.contains('di-print-frame')) n.contentWindow.print = () => { window.__p = true; }; }).observe(document.body, { childList: true, subtree: true }); });
    await d.locator('.di-tiles-go').click(); await page.waitForFunction(() => window.__p, null, { timeout: 15000 });
  };
  await check('Offered only where a page is larger than the everyday paper', async () => {
    await mount({ size: 'letter' }); assert.equal(await item(), false);
    await mount({ size: 'letter', orientation: 'landscape' }); assert.equal(await item(), false, 'Letter on its side is Letter');
    await mount({ size: 'custom', width: '11in', height: '13in' }); assert.equal(await item(), true);
  });
  await check('11 × 13 in on Letter: said before printing; every character whole on a sheet, pieces at true size, joined where they say', async () => {
    const d = await ask(), says = d.locator('.di-tiles-says');
    assert.match(await says.textContent(), /^4 sheets a page, 2 across and 2 down/);
    await d.getByLabel('Overlap').selectOption('25.4'); assert.match(await says.textContent(), /^4 sheets/); await d.getByLabel('Overlap').selectOption('12.7');
    await d.getByLabel('Sheets of').selectOption('legal'); assert.match(await says.textContent(), /^2 sheets a page/);
    assert.equal(await d.getByText('In the print window, set Paper Size to Legal').isVisible(), KIND === 'webkit');
    await d.getByLabel('Sheets of').selectOption('letter');
    if (SHOTS) await d.screenshot({ path: path.join(SHOTS, `tiles-dialog-${KIND}.png`) });
    await print(d);
    const r = await page.evaluate(() => {
      const doc = document.querySelector('.di-print-frame').contentDocument, sheets = [...doc.querySelectorAll('.di-sheets > .di-tile')], mm = 96 / 25.4, g = doc.createRange(), seen = new Map();
      for (const s of sheets) {
        const view = s.querySelector('.di-tile-window').getBoundingClientRect(), w = doc.createTreeWalker(s.querySelector('.di-tile-window'), 4), pg = s.querySelector('.di-tile-window > .di-sheet'), key = pg.dataset.page; let k = 0;
        for (let t = w.nextNode(); t; t = w.nextNode()) for (const m of t.data.matchAll(/\S/g)) { g.setStart(t, m.index); g.setEnd(t, m.index + 1); const b = g.getClientRects()[0]; if (!b?.width) continue; const id = key + ':' + k++; if (b.left >= view.left - .5 && b.right <= view.right + .5 && b.top >= view.top - .5 && b.bottom <= view.bottom + .5) seen.set(id, (seen.get(id) || 0) + 1); else if (!seen.has(id)) seen.set(id, 0); }
      }
      const at = s => { const o = s.getBoundingClientRect(), c = s.querySelector('.di-tile-window > .di-sheet').getBoundingClientRect(), v = s.querySelector('.di-tile-window').getBoundingClientRect(); return { x: (v.left - c.left) / mm, y: (v.top - c.top) / mm, edge: (v.left - o.left) / mm, w: o.width / mm, page: c.width / mm, right: (v.right - c.left) / mm, marks: [...s.querySelectorAll('.di-tile-mark')].map(t => { const b = t.getBoundingClientRect(); return [(b.left + b.width / 2 - c.left) / mm, (b.top + b.height / 2 - c.top) / mm, b.width / mm]; }) }; };
      // The sheets cut where they lie over another and joined, in page coordinates; what ink of theirs still shows.
      const first = sheets.filter(s => s.querySelector('.di-sheet').dataset.page === sheets[0].querySelector('.di-sheet').dataset.page), lies = first.map(s => {
        const o = s.getBoundingClientRect(), c = s.querySelector('.di-tile-window > .di-sheet').getBoundingClientRect(), v = s.querySelector('.di-tile-window').getBoundingClientRect(), cut = x => !!s.querySelector(`.di-tile-cut[data-side=${x}]`);
        return { s, c, l: (cut('left') ? v.left : o.left) - c.left, t: (cut('top') ? v.top : o.top) - c.top, r: o.right - c.left, b: o.bottom - c.top };
      });
      const left = lies.flatMap((a, i) => [...a.s.querySelectorAll('.di-tile-mark, .di-tile-line, .di-tile-guide text')].filter(x => {
        const b = x.getBoundingClientRect();
        for (let u = 0; u <= 8; u++) for (let w = 0; w <= 8; w++) {
          const X = b.left + b.width * u / 8 - a.c.left, Y = b.top + b.height * w / 8 - a.c.top;
          if (X > a.l + .3 && Y > a.t + .3 && X < a.r && Y < a.b && !lies.slice(i + 1).some(n => X >= n.l - .3 && Y >= n.t - .3 && X <= n.r && Y <= n.b)) return true;
        }
        return false;
      }).map(x => `${i + 1}: ${x.getAttribute('class')} ${x.textContent}`));
      return { left, clipped: sheets.filter(s => { const o = s.getBoundingClientRect(); return [...s.querySelectorAll('.di-tile-guide text')].some(t => { const b = t.getBoundingClientRect(); return b.left < o.left || b.right > o.right || b.top < o.top || b.bottom > o.bottom; }); }).length, whole: sheets.every(s => /strict|size/.test(getComputedStyle(s.querySelector('.di-tile-window')).contain)), n: sheets.length, pages: new Set(sheets.map(s => s.querySelector('.di-sheet').dataset.page)).size, missing: [...seen.values()].filter(v => !v).length, chars: seen.size, at: sheets.slice(0, 4).map(at), words: sheets.slice(0, 4).map(s => s.querySelector('.di-tile-words')?.textContent), cuts: sheets.slice(0, 4).map(s => s.querySelectorAll('.di-tile-cut').length) };
    });
    assert.equal(r.clipped, 0, 'the words beside the lines are whole');
    assert.deepEqual(r.left, [], 'joined with the outside uncut, no mark, line, or word is left');
    assert.ok(r.whole, 'each piece laid out in one, or paper moves the page’s last lines off its foot');
    assert.equal(r.n, r.pages * 4); assert.ok(r.chars > 3000); assert.equal(r.missing, 0, `${r.missing} characters whole on no sheet`);
    const near = (a, b, what) => assert.ok(Math.abs(a - b) < 0.5, `${what}: ${a}, not ${b}`);
    near(r.at[0].page, 279.4, 'true size'); near(r.at[0].w, 215.9, 'Letter'); near(r.at[0].right - r.at[1].x, 12.7, 'overlap');
    // Registration marks: sheets 1 and 2 share one, at the same place on the page, on the line where 2 is cut.
    const shared = r.at[0].marks.filter(a => r.at[1].marks.some(b => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.1));
    assert.equal(shared.length, 1, JSON.stringify(r.at.map(x => x.marks))); near(shared[0][0], r.at[1].x, 'on the cut line'); near(shared[0][2], 4.4, 'its size');
    assert.deepEqual(r.cuts, [0, 1, 1, 2]); assert.match(r.words[3], /^(Page 1, )?row 2 of 2, column 2 of 2\. Cut here/);
  });
  if (KIND === 'chromium') await check('Printed: one Letter page for each sheet', async () => {
    const html = await page.evaluate(() => { const d = document.querySelector('.di-print-frame').contentDocument; return `<!DOCTYPE html><html><head><style>${[...d.adoptedStyleSheets[0].cssRules].map(r => r.cssText).join('\n')}</style></head><body>${d.querySelector('.di-sheets').outerHTML}</body></html>`; });
    const own = await (await browser.newContext()).newPage(); await own.setContent(html);
    const n = await own.locator('.di-sheets > .di-tile').count(), pdf = (await own.pdf({ preferCSSPageSize: true })).toString('latin1');
    if (SHOTS) require('node:fs').writeFileSync(path.join(SHOTS, 'tiles.html'), html);
    if (SHOTS) await own.pdf({ path: path.join(SHOTS, 'tiles.pdf'), preferCSSPageSize: true });
    const boxes = pdf.match(/\/MediaBox \[[^\]]*\]/g); assert.equal(boxes.length, n); assert.ok(boxes.every(b => /\[0 0 61[12](\.\d+)? 79[12](\.\d+)?\]/.test(b)), boxes[0]);
  });
  await check('A section that lies its own way: its pages are cut by their own sides, on sheets that lie as the rest do', async () => {
    await mount({ size: 'custom', width: '11in', height: '13in' }, `${WORDS}\n\n{break section | orientation:landscape}\n\n${Array(6).fill(WORDS).join('\n\n')}\n\n{break section}\n\n${WORDS}`);
    await print(await ask());
    const r = await page.evaluate(() => {
      const doc = document.querySelector('.di-print-frame').contentDocument, mm = 96 / 25.4, g = doc.createRange(), seen = new Map(), pages = new Map();
      for (const s of doc.querySelectorAll('.di-sheets > .di-tile')) {
        const box = s.querySelector('.di-tile-window'), view = box.getBoundingClientRect(), pg = box.querySelector('.di-sheet'), key = pg.dataset.page, size = pg.getBoundingClientRect(), o = s.getBoundingClientRect(), w = doc.createTreeWalker(box, 4); let k = 0;
        const held = pages.get(key) || { turned: pg.matches('.di-sheet-turned'), page: [size.width, size.height].map(v => Math.round(v / mm)), sheets: [] }; held.sheets.push([o.width, o.height].map(v => Math.round(v / mm)).join(' × ')); pages.set(key, held);
        for (let t = w.nextNode(); t; t = w.nextNode()) for (const m of t.data.matchAll(/\S/g)) { g.setStart(t, m.index); g.setEnd(t, m.index + 1); const b = g.getClientRects()[0]; if (!b?.width) continue; const id = key + ':' + k++; seen.set(id, seen.get(id) || (b.left >= view.left - .5 && b.right <= view.right + .5 && b.top >= view.top - .5 && b.bottom <= view.bottom + .5)); }
      }
      return { pages: [...pages.values()], chars: seen.size, missing: [...seen.values()].filter(v => !v).length };
    });
    const turned = r.pages.filter(p => p.turned), rest = r.pages.filter(p => !p.turned), say = JSON.stringify(r);
    assert.ok(turned.length && rest.length > 1, say); assert.equal(r.missing, 0, say); assert.ok(r.chars > 3000);
    for (const p of turned) assert.deepEqual(p.page, [330, 279], say); for (const p of rest) assert.deepEqual(p.page, [279, 330], say);
    assert.equal(new Set(r.pages.flatMap(p => p.sheets)).size, 1, say);
  });
  await check('A poster with more sheets than can print at once: said, and not printed; Cancel puts focus back', async () => {
    await mount({ size: 'custom', width: '5000mm', height: '9000mm' }, 'A banner.');
    const d = await ask(); assert.match(await d.locator('.di-tiles-says').textContent(), /more than can be printed at once/);
    await page.keyboard.press('Enter'); await d.locator('.di-tiles-go').click({ force: true }); assert.ok(await d.isVisible()); await page.keyboard.press('Escape'); await d.waitFor({ state: 'detached' });
  });
  await check('no errors, and nothing refused by the Content Security Policy', async () => assert.deepEqual(errors, []));
  await browser.close();
  console.log(`\n${failed ? failed + ' failed' : 'all passed'}`); process.exit(failed ? 1 : 0);
})();
