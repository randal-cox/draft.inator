// The gallery's pictures (site/shots/), taken from the demos as they are now. With Playwright installed (as the browser
// checks need it) and the demos served (NO_OPEN=1 npm run demo -- 8921):
//   DRAFT_URL=http://localhost:8921/ node scripts/site-shots.cjs [name …]
const { chromium } = require('playwright');
const path = require('node:path');
const BASE = process.env.DRAFT_URL || 'http://localhost:8921/', OUT = path.join(__dirname, '..', 'site', 'shots');
const menu = async (p, top, item) => {
  await p.locator('.di-menubar > .di-view > .di-menu-button', { hasText: top }).click();
  await p.locator('.di-menu:not([hidden]) [role^=menuitem]', { hasText: item }).first().click();
  await p.waitForTimeout(900);
};
const editor = '.di-editor';
const SHOTS = {
  editor: ['demo/editor/?sample=figures'],
  import: ['demo/editor/?sample=import'],
  equations: ['demo/editor/?sample=equations'],
  anonymity: ['demo/editor/?sample=anonymity', async p => { await menu(p, 'Tools', 'Check anonymity…'); await p.keyboard.press('Shift+Enter'); await p.waitForTimeout(400); }],
  access: ['demo/editor/?sample=access'],
  comments: ['demo/editor/?sample=comments'],
  history: ['demo/editor/?sample=history', p => menu(p, 'Tools', 'Who wrote what')],
  pages: ['demo/editor/?sample=pages'],
  boxes: ['demo/editor/?sample=boxes'],
  site: ['demo/site/', null, 'body']
};
(async () => {
  const browser = await chromium.launch(), only = process.argv.slice(2);
  await Promise.all(Object.entries(SHOTS).filter(([n]) => !only.length || only.includes(n)).map(async ([name, [url, act, sel]]) => {
    const p = await (await browser.newContext({ viewport: { width: 1280, height: 800 }, colorScheme: 'light' })).newPage();
    await p.goto(BASE + url); if (!sel) { await p.waitForFunction(() => window.draftEditor); await p.evaluate(() => window.draftEditor.ready); }
    await p.waitForTimeout(1800);
    if (act) await act(p);
    await (sel ? p : p.locator(editor)).screenshot({ path: path.join(OUT, name + '.jpg'), type: 'jpeg', quality: 78 });
  }));
  await browser.close();
})().catch(e => { console.error(e.message); process.exit(1); });
