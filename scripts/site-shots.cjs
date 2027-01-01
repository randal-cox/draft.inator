// The gallery's pictures and the README's banner (site/shots/), taken from the demos as they are now. With Playwright installed (as the browser
// checks need it) and the demos served (NO_OPEN=1 npm run demo -- 8921):
//   DRAFT_URL=http://localhost:8921/ node scripts/site-shots.cjs [name …]
const { chromium } = require('playwright');
const path = require('node:path');
const BASE = process.env.DRAFT_URL || 'http://localhost:8921/', OUT = path.join(__dirname, '..', 'site', 'shots');
const menu = async (p, top, item) => {
  await p.locator('.di-menubar > .di-view > .di-menu-button', { hasText: top }).click();
  await p.locator('.di-menu:not([hidden]) [role^=menuitem]', { hasText: item }).first().click();
  await new Promise(r => setTimeout(r, 900));
};
// What to do in an example before its picture is taken.
const FIRST = {
  review: async p => { await menu(p, 'Tools', 'Check anonymity…'); },
  history: async p => { await menu(p.frameLocator('#stage'), 'Tools', 'Who wrote what'); }
};
(async () => {
  const { GROUPS } = await import(require('node:url').pathToFileURL(path.join(__dirname, '../site/examples/examples.mjs')).href);
  const browser = await chromium.launch(), only = process.argv.slice(2);
  const wanted = GROUPS.flatMap(g => g.examples).filter(e => !only.length || only.includes(e.id));
  const one = async e => {
    const p = await (await browser.newContext({ viewport: { width: 1280, height: 952 }, colorScheme: 'light' })).newPage();
    const errors = [];
    p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); }); p.on('pageerror', x => errors.push(x.message));
    await p.goto(BASE + 'demo/example.html?show=' + e.id);
    if (!e.frame) { await p.waitForFunction(() => window.draftEditor); await p.evaluate(() => window.draftEditor.ready); }
    await p.waitForTimeout(2200);
    if (FIRST[e.id]) await FIRST[e.id](p);
    const box = await p.locator('#stage').boundingBox();
    await p.screenshot({ path: path.join(OUT, e.id + '.jpg'), type: 'jpeg', quality: 80, clip: { x: 0, y: box.y, width: 1280, height: 800 } });
    console.log(e.id, Math.round(box.y), Math.round(box.height), errors.join(' | '));
    await p.close();
  };
  for (let i = 0; i < wanted.length; i += 4) await Promise.all(wanted.slice(i, i + 4).map(one));
  // Last, the picture at the top of the README, which shows the article's.
  if (!only.length || only.includes('banner') || only.includes('article')) {
    const p = await (await browser.newContext({ viewport: { width: 1280, height: 640 }, deviceScaleFactor: 2 })).newPage();
    await p.goto(require('node:url').pathToFileURL(path.join(__dirname, 'banner.html')).href);
    await p.screenshot({ path: path.join(OUT, 'banner.jpg'), type: 'jpeg', quality: 86 }); console.log('banner');
  }
  await browser.close();
})().catch(e => { console.error(e.message); process.exit(1); });
