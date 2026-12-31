// The website: the site kit's own checks on it (pages up to date, links that go somewhere, nothing inline), the
// gallery's examples, the documents as pages, and the version to cite.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, checkSite, readCitation, citations } from '../site/kit/build.mjs';
import { docPage } from '../scripts/site-page.js';
import { EXAMPLES, GROUPS } from '../site/examples/examples.mjs';
import { STARTERS } from '../try/starters.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

test('the site is up to date, and every link and picture on it is there', async () => { assert.deepEqual(await checkSite(ROOT), []); });

test('the same masthead and footer on every page', async () => {
  const part = (html, tag) => new RegExp(`<${tag} class="(?:mast|foot)">[\\s\\S]*?</${tag}>`).exec(html)[0].replace(/(href|src)="(?!https?:|#)(?:\.\.\/|\.\/|\{\{.*?\}\})?/g, '$1="');
  const pages = Object.entries(await build(ROOT)).filter(([f]) => f.endsWith('.html')).map(([, html]) => html);
  for (const tag of ['header', 'footer']) assert.equal(new Set(pages.map(p => part(p, tag))).size, 1, tag);
});

test('every example has its text or demo, its pictures, and works it can cite', () => {
  const works = new Set(JSON.parse(read('site/examples/citations.json')).records.map(r => r.id)), listed = read('site/examples/works.js'), samples = read('demo/editor/editor.mjs');
  assert.equal(new Set(EXAMPLES.map(e => e.id)).size, EXAMPLES.length);
  for (const id of works) assert.ok(listed.includes(`"${id}"`), `works.js: ${id}`);
  for (const e of EXAMPLES) {
    if (e.frame) {
      const [p, q] = e.frame.split('?');
      assert.ok(fs.existsSync(path.join(ROOT, p, p.endsWith('/') ? 'index.html' : '')), e.frame);
      if (q) assert.ok(samples.includes(`'?${q}'`), e.frame);
      continue;
    }
    const text = read('site/examples/' + e.text);
    for (const [, id] of text.matchAll(/\{cite ([a-z][\w-]*-\w[\w-]*)/g)) assert.ok(works.has(id), `${e.text}: ${id}`);
    for (const [, f] of text.matchAll(/\{figure \/pictures\/(\S+)/g)) assert.ok(fs.existsSync(path.join(ROOT, 'site/examples', f)), `${e.text}: ${f}`);
  }
  for (const e of GROUPS.flatMap(g => g.examples)) assert.ok(fs.existsSync(path.join(ROOT, 'site/shots', e.id + '.jpg')), `no picture of ${e.id}: scripts/site-shots.cjs`);
});

test('Try it starts from pages whose files are there', () => {
  for (const s of STARTERS) for (const [, f] of (s.html + s.js).matchAll(/['"](\.\.\/[^'"]+)['"]/g)) assert.ok(fs.existsSync(path.join(ROOT, 'try', f)), `${s.id}: ${f}`);
});

test('a document becomes a page with its anchors, and links to the other pages', () => {
  for (const f of ['docs/writers.md', 'docs/README.md', 'CHANGELOG.md']) {
    const html = docPage(ROOT, path.join(ROOT, f)), [head, body] = [html.split('<article')[0], html.split('<article')[1]];
    assert.doesNotMatch(head, /\{[{%]/, 'Liquid that doc-page.mjs does not know');
    assert.match(head, /<title>[^<]+ · Draft\.inator<\/title>/); assert.match(body, /<h2 id="[^"]+">/);
    assert.doesNotMatch(body, /href="(?!https?:)[^"]*\.md[#"]/);
  }
});

test('CITATION.cff names the released version and its date; every citation form has the ORCID', () => {
  const v = JSON.parse(read('package.json')).version, c = readCitation(read('CITATION.cff'));
  const date = new RegExp(`^## ${v.replaceAll('.', '\\.')} · (\\S+)`, 'm').exec(read('CHANGELOG.md'))?.[1];
  assert.equal(c.version, v, 'CITATION.cff: version (then node site/kit/build.mjs)'); assert.equal(c.date, date, 'CITATION.cff: date-released');
  for (const [name, text] of citations(c)) { assert.ok(text.includes('0009-0002-3427-7190'), name); assert.ok(text.includes(v), name); }
  const two = Object.fromEntries(citations({ ...c, authors: [{ family: 'Cox', given: 'Randal' }, { family: 'Quinn', given: 'Ada Mae' }] }));
  assert.match(two.APA, /^Cox, R\., & Quinn, A\. M\. \(/); assert.match(two.BibTeX, /Cox, Randal and Quinn, Ada Mae/);
});

test('every project shipped is on Built with, and its notices are in the one file an app can keep', () => {
  const text = read('site/notices.txt'), built = read('site/built-with.html');
  for (const dir of ['vendor', 'demo/vendor']) for (const d of fs.readdirSync(path.join(ROOT, dir))) {
    const files = fs.readdirSync(path.join(ROOT, dir, d)).filter(f => /LICEN[SC]E/i.test(f));
    assert.ok(files.length, `${dir}/${d} has no license file`);
    for (const f of files) assert.ok(text.includes(read(`${dir}/${d}/${f}`).trim()), `${dir}/${d}/${f} isn't in site/notices.txt`);
  }
  assert.ok(text.includes(read('LICENSE').trim()));
  assert.ok(built.includes('notices.txt'));
});
