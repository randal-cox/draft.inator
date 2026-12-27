// The narrow host seams of docs.inator's 0014 and 0015 (data contract, "Host images", "Byline context", and
// "Read-only history"): the images option with an awaitable import and a resolver for retained images (asset:abc),
// what a Save shouldn't carry, {author} from the host's context only when the front matter names no one, and history
// the editor reads but never writes. Pure parts here; the browser parts in test/browser/host-seams.check.cjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { resolveImages, importedImage, hostImageURL, isImageAddress, figureSources, imageProblems, imageProblemsText, IMAGE_STATES, IMAGE_PATH } from '../src/editor/images.js';
import { frontMatterValues } from '../src/editor/pages.js';
import { resolveVersions, readOnlyStore, memoryStore, createBrowserVersions } from '../src/editor/versions.js';
import { resolveFileMenu } from '../src/editor/file-menu.js';
import { loadBlock, roundtripMarkdown } from './harness.js';

const root = new URL('..', import.meta.url).pathname;

test('images: a list is the items, as before; an object adds import and resolve; bad parts are reported, not used', () => {
  const list = [{ label: 'Mask', path: '/uploads/mask.jpg', url: 'https://cdn.example/mask.jpg' }];
  assert.deepEqual(resolveImages(list), { items: list, import: null, resolve: null, problems: [] });
  const imp = async () => ({}), res = () => null;
  const r = resolveImages({ items: list, import: imp, resolve: res });
  assert.equal(r.import, imp); assert.equal(r.resolve, res); assert.deepEqual(r.items, list);
  assert.deepEqual(resolveImages(undefined), { items: [], import: null, resolve: null, problems: [] });
  const bad = resolveImages({ items: [{ label: 'no path' }], import: 'yes', resolve: 3 });
  assert.equal(bad.import, null); assert.equal(bad.resolve, null); assert.equal(bad.items.length, 0);
  assert.equal(bad.problems.length, 3);
  assert.equal(resolveImages([{ path: '/a.png' }]).items[0].label, '/a.png', 'a label defaults to the path');
});

test('importedImage: the host answers { label, path, url? }; anything a figure can’t hold is refused with a reason', () => {
  assert.deepEqual(importedImage({ label: 'Mask', path: '/media/mask.jpg' }), { label: 'Mask', path: '/media/mask.jpg' });
  assert.deepEqual(importedImage({ path: 'asset:7f3a@3', url: 'https://host.example/r/7f3a/3.png' }, { name: 'mask.png' }),
    { label: 'mask.png', path: 'asset:7f3a@3', url: 'https://host.example/r/7f3a/3.png' });
  assert.throws(() => importedImage(null), /didn’t say where/);
  assert.throws(() => importedImage({ url: 'https://x/y.png' }), /didn’t give the image a path/);
  assert.throws(() => importedImage({ path: '/media/a b.png' }), /can’t hold/);
  assert.throws(() => importedImage({ path: '/media/a|b.png' }), /can’t hold/);
  assert.throws(() => importedImage({ path: 'js:wave' }), /can’t hold/, 'never a live figure');
  assert.throws(() => importedImage({ path: 'asset:abc' }), /no address/, 'a retained id needs an address to show it from');
  assert.throws(() => importedImage({ path: '/m/a.png', url: 'javascript:alert(1)' }), /can’t load from/);
  assert.ok(IMAGE_PATH.test('asset:abc') && IMAGE_PATH.test('/uploads/x.png') && !IMAGE_PATH.test('a"b'));
  assert.ok(isImageAddress('/x.png') && isImageAddress('blob:abc') && isImageAddress('data:image/png;base64,AA') && !isImageAddress('asset:abc') && !isImageAddress('data:text/html,x'));
});

test('hostImageURL: an item’s address, else the resolver for a retained id; null fails closed; undefined is not the host’s', () => {
  const images = resolveImages({
    items: [{ label: 'Mask', path: '/uploads/mask.jpg', url: 'https://cdn.example/mask.jpg' }, { label: 'Bridge', path: 'asset:bridge', url: 'https://host.example/bridge.png' }],
    resolve: src => ({ 'asset:7f3a@3': 'https://host.example/r/7f3a/3.png', 'asset:obj': { url: 'blob:abc' }, 'asset:bad': 'javascript:alert(1)' }[src] ?? null)
  });
  assert.equal(hostImageURL('/uploads/mask.jpg', images), 'https://cdn.example/mask.jpg');
  assert.equal(hostImageURL('asset:bridge', images), 'https://host.example/bridge.png', 'a temporary id in the list bridges without a resolver');
  assert.equal(hostImageURL('asset:7f3a@3', images), 'https://host.example/r/7f3a/3.png');
  assert.equal(hostImageURL('asset:obj', images), 'blob:abc');
  assert.equal(hostImageURL('asset:gone', images), null, 'claimed and unknown: missing');
  assert.equal(hostImageURL('asset:bad', images), null, 'an answer that isn’t an image address is missing, never loaded');
  assert.equal(hostImageURL('/uploads/other.png', images), undefined, 'a plain path is left to the editor’s own rules');
  assert.equal(hostImageURL('js:wave', images), undefined, 'a live figure is never the resolver’s');
  assert.equal(hostImageURL('asset:abc', resolveImages([])), undefined, 'no resolver: as before (not an image file)');
  assert.equal(hostImageURL('asset:x', resolveImages({ resolve: () => { throw new Error('down'); } })), null, 'a resolver that throws: missing');
});

test('figureSources and imageProblems: image figures outside code, each with what the editor knows; the sentence for Save', () => {
  const text = [
    '{figure /uploads/a.png | alt:A}', '', '```', '{figure /uploads/in-code.png | alt:C}', '```', '',
    '{figure asset:gone | alt:G}', '', '{figure js:wave | alt:W}', '', '{figure "/uploads/b c.png" | alt:B}', ''
  ].join('\n');
  assert.deepEqual(figureSources(text).map(f => f.src), ['/uploads/a.png', 'asset:gone', '/uploads/b c.png']);
  const states = { '/uploads/a.png': { state: 'failed', message: 'the server said no' }, 'asset:gone': 'missing', '/uploads/b c.png': { state: 'ready' } };
  const list = imageProblems(text, src => states[src]);
  assert.deepEqual(list.map(p => [p.src, p.state]), [['/uploads/a.png', 'failed'], ['asset:gone', 'missing']]);
  assert.equal(list[0].message, '/uploads/a.png couldn’t be imported: the server said no');
  assert.equal(text.slice(list[1].start, list[1].end), '{figure asset:gone | alt:G}');
  assert.match(imageProblemsText(list), /^2 images can’t be saved with the page: .*asset:gone is not available from the app\. Upload them again, or remove those figures\.$/);
  assert.equal(imageProblemsText([]), '');
  assert.deepEqual(Object.keys(IMAGE_STATES), ['pending', 'failed', 'local', 'missing']);
});

test('round trip: a figure with a retained reference (asset:…) keeps every option; a second pass changes nothing', () => {
  // Tag by tag, as the block's own form reads and writes one (each fixture is one line: the block's pattern is a line).
  const { components } = loadBlock(root + 'src/blocks/figure.js');
  const f = components.figure, once = t => f.toBlock(f.fromBlock(t.match(new RegExp(f.pattern.source))));
  const quoted = '{figure "asset:snap-7f3a@3" | from:js:contamination | label:fig:contrast | alt:"Contrast" | caption:"Saved" | b0:.60 | fingerprint:engine-2026.12}';
  assert.equal(once(quoted), quoted);
  assert.equal(once(once(quoted)), quoted);
  assert.equal(roundtripMarkdown(f, quoted), quoted);
  // Written bare, the block reads the same source and writes it quoted, as it does an https: address (its rule for a
  // value holding a colon), with every option kept; after that, nothing changes. Bare or quoted is a decision for Randal.
  const bare = quoted.replace('"asset:snap-7f3a@3"', 'asset:snap-7f3a@3');
  assert.equal(f.fromBlock(bare.match(new RegExp(f.pattern.source))).src, 'asset:snap-7f3a@3');
  assert.equal(once(bare), quoted);
  assert.equal(once(once(bare)), quoted);
});

// The preview, with the blocks loaded as a page loads them.
globalThis.window = globalThis.window || { DRAFT_WORKS: [] };
const ctx = vm.createContext({ window: globalThis.window });
for (const f of ['src/editor/forms.js', 'src/blocks/citation.js', 'src/blocks/figure.js']) vm.runInContext(fs.readFileSync(root + f, 'utf8'), Object.assign(ctx, { CMS: globalThis.window.CMS }));
const { renderArticle, printDocument, notImageFile } = await import('../src/editor/editor.js');
const md = s => s.split(/\n{2,}/).map(p => (p.startsWith('<') ? p : `<p>${p}</p>`)).join('\n');

test('renderArticle with images: a retained id the host knows is drawn from its address; one it doesn’t is said to be missing', () => {
  const text = '{figure asset:7f3a@3 | alt:"Kept" | label:fig:kept}\n\n{figure asset:gone | alt:"Gone"}\n\n{figure chart:sales | alt:"Drawn"}\n';
  const images = { resolve: src => (src === 'asset:7f3a@3' ? 'https://host.example/r/7f3a/3.png' : src.startsWith('asset:') ? null : undefined) };
  // undefined from the resolver is not an address either: the host claims every scheme it is asked about.
  const r = renderArticle(text, { render: md, images });
  assert.match(r.html, /<img src="https:\/\/host\.example\/r\/7f3a\/3\.png" alt="Kept">/);
  assert.match(r.html, /asset:gone isn't available from the app\./);
  assert.deepEqual(r.missingImages, ['asset:gone', 'chart:sales']);
  const before = renderArticle(text, { render: md });
  assert.match(before.html, /asset:7f3a@3 isn't an image file: the site draws it\./, 'without images, as before');
  assert.deepEqual(before.missingImages, []);
  assert.ok(notImageFile('asset:abc'), 'notImageFile is unchanged: the host’s images decide first');
  const paper = printDocument(text, {}, { render: md, images });
  assert.match(paper, /host\.example\/r\/7f3a\/3\.png/, 'print draws the retained rendition too, never a recomputation');
});

test('{author}: the host’s context only when the front matter names no one; the front matter always wins; nothing written', () => {
  assert.equal(frontMatterValues({ author: 'Ann Cox' }, { author: 'Roster Person' }).author, 'Ann Cox');
  assert.equal(frontMatterValues({ authors: ['A', 'B', 'C'] }, { author: 'Roster' }).author, 'A, B, & C');
  assert.equal(frontMatterValues({}, { author: 'Ann Cox' }).author, 'Ann Cox');
  assert.equal(frontMatterValues({ title: 'T' }, { author: ['Ann Cox', 'Bo Li'] }).author, 'Ann Cox & Bo Li');
  assert.equal(frontMatterValues({ author: '' }, { author: 'Ann Cox' }).author, 'Ann Cox', 'an empty author names no one');
  assert.equal(frontMatterValues({}).author, '', 'no context: as before');
  const values = { title: 'T' };
  frontMatterValues(values, { author: 'Ann Cox' });
  assert.deepEqual(values, { title: 'T' }, 'the values are never changed');
});

test('read-only history: versions { store, readOnly } reads the host’s store, writes nothing, and offers no Save a named version or Revert', async () => {
  const added = [];
  const store = { list: async () => ({ items: [{ id: 'r2', at: '2026-12-26T10:00:00Z', kind: 'saved' }], more: false }), read: async id => ({ id, text: 'x' }),
    add: async f => { added.push(f); return { version: { id: 'n' } }; }, rename: async () => ({}), remove: async () => {}, restore: async () => {}, where: 'the app' };
  const v = resolveVersions({ versions: { store, readOnly: true } });
  assert.equal(v.on, true); assert.equal(v.readOnly, true); assert.equal(v.outbox, false); assert.equal(v.store, store);
  assert.equal(resolveVersions({ versions: { store } }).readOnly, undefined, 'without the switch, as before');
  assert.equal(resolveVersions({ versions: false }).on, false);
  const view = readOnlyStore(store);
  assert.deepEqual(Object.keys(view).sort(), ['list', 'read', 'restore', 'where']);
  assert.equal(view.add, undefined); assert.equal(view.rename, undefined); assert.equal(view.remove, undefined);
  assert.deepEqual((await view.list({ limit: 1 })).items.map(i => i.id), ['r2']);
  assert.equal(Object.isFrozen(view), true);
  const menu = resolveFileMenu({ versions: { store, readOnly: true } });
  assert.equal(menu.versions, true); assert.equal(menu.saveVersion, false); assert.equal(menu.revert, false);
  const own = () => {};
  assert.equal(resolveFileMenu({ versions: { store, readOnly: true }, file: { revert: own } }).revert, own, 'a host’s own function still shows');
  assert.equal(resolveFileMenu({ versions: { store } }).revert, true, 'a writing store keeps Revert');
  assert.equal(added.length, 0);
  // A browser store is never read only (it is the editor's own).
  const b = createBrowserVersions({ key: 't', kv: memoryStore() });
  assert.equal(resolveVersions({ versions: b }).readOnly, undefined);
});
