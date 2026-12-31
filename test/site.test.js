// The website (index.html, the gallery, How to cite, and the docs' layout): one masthead and footer on every page,
// links that go somewhere, nothing inline, and a layout GitHub Pages and the local server both fill in.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { docPage } from '../scripts/site-page.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
const PAGES = { 'index.html': '', 'demo/index.html': '../', 'site/cite.html': '../', '_layouts/default.html': "{{ '/' | relative_url }}" };
// Each page's own way of saying "from the site's root", taken out.
const plain = (html, root) => html.replace(/(href|src)="([^"]*)"/g, (m, a, u) => (/^(https?:|#)/.test(u) ? m : `${a}="@${u === './' && !root ? '' : u.slice(root.length)}"`));
const part = (html, tag) => new RegExp(`<${tag} class="(?:mast|foot)">[\\s\\S]*?</${tag}>`).exec(html)?.[0];

test('every page has the same masthead and footer', () => {
  for (const tag of ['header', 'footer']) {
    const want = part(plain(read('index.html'), ''), tag);
    assert.ok(want);
    for (const [f, root] of Object.entries(PAGES)) assert.equal(part(plain(read(f), root), tag), want, `${f}: its ${tag} is not the front page's`);
  }
});

test('every link and picture on the site is there, and every sample a link names', () => {
  const samples = read('demo/editor/editor.mjs');
  for (const [f, root] of Object.entries(PAGES)) for (const [, u] of read(f).matchAll(/(?:href|src)="([^"]*)"/g)) {
    if (/^(https?:|#)/.test(u)) continue;
    const [rel, query] = (root.startsWith('{') ? u.replace(root, '') : path.posix.join(path.posix.dirname(f), u)).split('#')[0].split('?');
    const at = path.join(ROOT, rel);
    const ok = fs.existsSync(at) ? !fs.statSync(at).isDirectory() || ['index.html', 'README.md'].some(x => fs.existsSync(path.join(at, x))) : fs.existsSync(at.replace(/\.html$/, '.md'));
    assert.ok(ok, `${f}: ${u}`);
    const s = /^sample=(\w[\w-]*)$/.exec(query || '')?.[1];
    if (query) assert.ok(s && new RegExp(`'\\?sample=${s}'`).test(samples), `${f}: ${u}`);
  }
});

test('nothing inline, and every picture has its words', () => {
  for (const f of Object.keys(PAGES)) {
    const html = read(f);
    assert.doesNotMatch(html, /\son[a-z]+=|\sstyle=|<style|<script(?![^>]*\ssrc=)/i, f);
    for (const [img] of html.matchAll(/<img\b[^>]*>/g)) assert.match(img, /\salt="/, `${f}: ${img}`);
  }
});

test('the layout uses only the Liquid the local server fills in; a document becomes a page with its anchors', () => {
  for (const f of ['docs/writers.md', 'docs/README.md', 'CHANGELOG.md']) {
    const html = docPage(ROOT, path.join(ROOT, f)), [head, body] = [html.split('<article')[0], html.split('<article')[1]];
    assert.doesNotMatch(head, /\{[{%]/, 'a Liquid tag site-page.js does not know');
    assert.match(head, /<title>[^<]+ · Draft\.inator<\/title>/); assert.match(body, /<h2 id="[^"]+">/);
    assert.doesNotMatch(body, /href="(?!https?:)[^"]*\.md[#"]/);
  }
});

test('How to cite and CITATION.cff name the released version and its date', () => {
  const v = JSON.parse(read('package.json')).version, cff = read('CITATION.cff'), date = new RegExp(`^## ${v.replaceAll('.', '\\.')} · (\\S+)`, 'm').exec(read('CHANGELOG.md'))?.[1];
  assert.ok(cff.includes(`version: ${v}\n`), 'CITATION.cff: version'); assert.ok(cff.includes(`date-released: "${date}"`), 'CITATION.cff: date-released');
  assert.equal(new Set(read('site/cite.html').match(/\b\d+\.\d+\.\d+\b/g)).size, 1); assert.ok(read('site/cite.html').includes(v), 'site/cite.html: version');
});
