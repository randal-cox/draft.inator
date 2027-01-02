// Live figures ({figure js:<name> | …}): the pure module (src/editor/js-figures.js) that hosts import, the Figure block
// reading and writing them (src/blocks/figure.js), the preview (renderArticle), and numbering. Round trips first:
// reading a figure and writing it back changes nothing, a second pass changes nothing, and changing one setting
// changes only that setting.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { loadBlock, roundtripMarkdown } from './harness.js';
import {
  parseFigure, serializeFigure, setOption, removeOption, patchFigure, findJsFigures, readParams, coerceParam, formatParam,
  parseNumber, checkRenderer, resolveRenderers, createFigureRegistry, renderFigure, renderStatic, stampSVG, readStamp,
  newFigureTag, drawingKey, readValue, writeValue, quoteValue, SHARED_OPTIONS
} from '../src/editor/js-figures.js';
import { numberDocument } from '../src/editor/numbering.js';

const root = new URL('..', import.meta.url).pathname;
const fixture = fs.readFileSync(root + 'test/fixtures/js-figures.md', 'utf8');
const CONTAMINATION = '{figure js:contamination | label:fig:contrast | alt:"Group difference across infiltration levels." | caption:"With and without screening." | align:center | width:full | wrap:no | chart:difference | b0:.60 | b1:.17 | e0:.50 | e1:.50 | de:.80 | db:.95 | N:202 | share:.50 | f:.50 | alpha:.05 | reps:500 | seed:1992}';
const { wave } = await import('../demo/editor/wave.mjs');

// A renderer shaped like contamination's: its settings typed, every one required (an existing recipe never changes
// because a default did).
const contamination = {
  label: 'Simulator chart', fingerprint: 'sha256:test',
  params: {
    chart: { type: 'enum', choices: ['difference', 'pvalue', 'positive', 'negative'], required: true },
    ...Object.fromEntries(['b0', 'b1', 'e0', 'e1', 'de', 'db', 'share', 'f'].map(k => [k, { type: 'number', min: 0, max: 1, required: true }])),
    N: { type: 'integer', min: 2, required: true }, alpha: { type: 'enum', choices: ['.001', '.01', '.05', '.1'], required: true },
    reps: { type: 'integer', min: 1, max: 10000, required: true }, seed: { type: 'integer', min: 0, max: 4294967295, required: true }
  },
  async toSVG(p) { return `<svg viewBox="0 0 10 10"><text>${p.chart} ${p.b0} ${p.seed}</text></svg>`; }
};

test('contamination\'s figure line (its docs/editor.md, line 59) round-trips byte for byte, through the pure module and the Figure block', () => {
  assert.ok(fixture.includes(CONTAMINATION));
  const fig = parseFigure(CONTAMINATION);
  assert.equal(fig.name, 'contamination');
  assert.equal(fig.src, 'js:contamination');
  assert.equal(serializeFigure(fig), CONTAMINATION);
  const { components } = loadBlock(root + 'src/blocks/figure.js');
  assert.equal(roundtripMarkdown(components.figure, CONTAMINATION), CONTAMINATION);
  // Known gap, for Randal to decide (it changes what the block writes): the Figure block respaces ` | ` between
  // options, so fig:tight's odd spacing (kept by the pure module, above) comes back normalised. Everything else in
  // the fixture comes back byte for byte. Until this harness kept the pattern's m flag, this assertion never ran.
  const tight = findJsFigures(fixture).find(x => x.label === 'fig:tight').tag;
  const respaced = '{figure js:wave | label:fig:tight | alt:"Odd spacing kept" | amplitude:1e-3 | frequency:+2 | colour:green | data-id:7 | style:bars | bars:12}';
  const once = roundtripMarkdown(components.figure, fixture);
  assert.equal(once, fixture.replace(tight, respaced));
  assert.equal(roundtripMarkdown(components.figure, once), once, 'a second pass changes nothing');
});

test('every js figure in the fixture round-trips through the pure module, and a second pass changes nothing', () => {
  const found = findJsFigures(fixture);
  assert.deepEqual(found.map(f => f.label), ['fig:contrast', 'fig:wave', 'fig:tight'], 'image figures and code are left alone');
  for (const f of found) {
    const once = serializeFigure(parseFigure(f.tag));
    assert.equal(once, f.tag);
    assert.equal(serializeFigure(parseFigure(once)), once);
  }
});

test('quoted pipes, escaped braces, math, and markers stay inside their option', () => {
  const f = findJsFigures(fixture).find(x => x.label === 'fig:wave').fig;
  const alt = f.options.find(o => o.key === 'alt'), caption = f.options.find(o => o.key === 'caption');
  assert.equal(alt.value, 'A wave | with a quoted pipe');
  assert.equal(caption.value, 'Braces \\{a, b\\}, a lone \\}, math $x^{2}$, and {cite bell-1992-ritual | cue:"Bell 1992"}');
  assert.deepEqual(f.options.map(o => o.key), ['label', 'alt', 'caption', 'amplitude', 'frequency', 'color', 'style', 'bars']);
});

test('numbers keep their written form: .60, 1e-3, -0, and +2 are read as numbers and never respelled', () => {
  assert.equal(parseNumber('.60'), 0.6);
  assert.equal(parseNumber('1e-3'), 0.001);
  assert.ok(Object.is(parseNumber('-0'), -0));
  assert.equal(parseNumber('+2'), 2);
  for (const bad of ['', '0x10', '1_000', 'Infinity', 'NaN', '1.2.3', '.', '- 1']) assert.ok(Number.isNaN(parseNumber(bad)), bad);
  const n = { type: 'number' };
  assert.equal(formatParam(n, 0.6, '.60'), '.60', 'the same value keeps its spelling');
  assert.equal(formatParam(n, 0.001, '1e-3'), '1e-3');
  assert.equal(formatParam(n, -0, '-0'), '-0');
  assert.equal(formatParam(n, 0, '-0'), '0', '0 is not -0');
  assert.equal(formatParam(n, 0.65, '.60'), '0.65');
  const w = readParams(findJsFigures(fixture).find(x => x.label === 'fig:wave').fig, wave);
  assert.equal(w.written.amplitude, '-0');
  assert.ok(Object.is(w.values.amplitude, -0));
  assert.equal(w.written.frequency, '5e-1');
  const p = readParams(parseFigure(CONTAMINATION), contamination);
  assert.equal(p.written.b0, '.60');
  assert.equal(p.values.b0, 0.6);
  assert.deepEqual(p.errors, []);
});

test('changing one setting changes only that option; spacing and every other byte stay', () => {
  const changed = serializeFigure(setOption(parseFigure(CONTAMINATION), 'b0', '.65'));
  assert.equal(changed, CONTAMINATION.replace('b0:.60', 'b0:.65'));
  const tight = findJsFigures(fixture).find(x => x.label === 'fig:tight').tag;
  assert.equal(serializeFigure(setOption(parseFigure(tight), 'amplitude', '.75')), tight.replace('amplitude:1e-3   ', 'amplitude:.75   '));
  assert.equal(serializeFigure(setOption(parseFigure(tight), 'frequency', '3')), tight.replace('frequency:+2', 'frequency:3'));
  // A setting not written yet goes at the end; taking one out takes its pipe with it.
  assert.equal(serializeFigure(setOption(parseFigure('{figure js:wave | amplitude:1}'), 'bars', '8')), '{figure js:wave | amplitude:1 | bars:8}');
  assert.equal(serializeFigure(removeOption(parseFigure(CONTAMINATION), 'seed')), CONTAMINATION.replace(' | seed:1992', ''));
  assert.equal(serializeFigure(removeOption(parseFigure(CONTAMINATION), 'b1')), CONTAMINATION.replace(' b1:.17 |', ''));
});

test('patchFigure: a tag the Figure block wrote again changes the original only where an option differs', () => {
  const tight = '{figure js:wave|label:fig:t|alt:"x"|amplitude:.5   |  frequency:+2}';
  assert.equal(patchFigure(tight, '{figure js:wave | label:fig:t | alt:"y" | amplitude:.5 | frequency:+2}'), tight.replace('alt:"x"', 'alt:"y"'));
  assert.equal(patchFigure(tight, '{figure js:wave | label:fig:t | alt:"x" | amplitude:.5 | frequency:+2}'), tight, 'nothing changed: nothing changes');
  const added = '{figure js:wave | label:fig:t | alt:"x" | caption:"New" | amplitude:.5 | frequency:+2}';
  assert.equal(patchFigure(tight, added), added, 'an option added: the rewritten tag');
});

test('the Figure block writes a js: source bare, and edits a live figure\'s caption without touching its settings', () => {
  const { components, window } = loadBlock(root + 'src/blocks/figure.js');
  const { parse, build } = window.DRAFT_FIGURE;
  const d = parse(CONTAMINATION.slice(8, -1));
  assert.equal(d.src, 'js:contamination');
  d.caption = 'A new caption';
  assert.equal(build(d), CONTAMINATION.replace('caption:"With and without screening."', 'caption:"A new caption"'));
  assert.equal(build({ src: 'js:wave', alt: 'x', extra: 'amplitude:.5' }), '{figure js:wave | alt:"x" | amplitude:.5}');
  assert.equal(build({ src: 'js:Not A Name', alt: 'x' }), '{figure "js:Not A Name" | alt:"x"}', 'only a renderer name is bare');
  const html = components.figure.toPreview(d, () => null);
  assert.match(html, /needs js:contamination/);
  assert.doesNotMatch(html, /<img/);
});

test('unknown settings are reported as errors and kept, never dropped', () => {
  const tight = findJsFigures(fixture).find(x => x.label === 'fig:tight');
  const p = readParams(tight.fig, wave);
  assert.deepEqual(p.unknown, ['data-id']);
  assert.deepEqual(p.errors.map(e => [e.key, e.code]), [['data-id', 'unknown']]);
  assert.ok(serializeFigure(tight.fig).includes('data-id:7'));
  const r = readParams(parseFigure(CONTAMINATION.replace('seed:1992', 'seed:1992 | sede:3')), contamination);
  assert.deepEqual(r.unknown, ['sede']);
  // US spelling only (Randal, 26 Dec 2026): the wave's colour: is a setting it doesn't have, reported and kept.
  const old = readParams(parseFigure('{figure js:wave | colour:green}'), wave);
  assert.deepEqual(old.unknown, ['colour']);
  assert.equal(readParams(parseFigure('{figure js:wave | color:green}'), wave).values.color, 'green');
  const odd = readParams(parseFigure('{figure js:wave | amplitude:1 | amplitude:.5 | stray}'), wave);
  assert.deepEqual(odd.errors.map(e => e.code).sort(), ['not-an-option', 'repeated']);
});

test('typed settings: ranges, whole numbers, choices, yes or no, defaults, required, and the renderer\'s own checks', () => {
  assert.deepEqual(coerceParam({ type: 'number', min: 0, max: 1 }, '.5'), { value: 0.5 });
  assert.match(coerceParam({ type: 'number', min: 0, max: 1 }, '1.5').error, /largest it can be is 1/);
  assert.match(coerceParam({ type: 'number', min: 0 }, '-1').error, /smallest it can be is 0/);
  assert.match(coerceParam({ type: 'number' }, 'abc').error, /needs a number/);
  assert.match(coerceParam({ type: 'integer' }, '2.5').error, /whole number/);
  assert.deepEqual(coerceParam({ type: 'integer' }, '1e3'), { value: 1000 });
  assert.deepEqual(coerceParam({ type: 'enum', choices: [{ value: 'a' }, 'b'] }, 'b'), { value: 'b' });
  assert.match(coerceParam({ type: 'enum', choices: ['a', 'b'] }, 'c').error, /choose one of a, b/);
  assert.deepEqual(coerceParam({ type: 'boolean' }, 'yes'), { value: true });
  assert.deepEqual(coerceParam({ type: 'boolean' }, 'false'), { value: false });
  assert.match(coerceParam({ type: 'boolean' }, 'maybe').error, /yes or no/);
  assert.deepEqual(coerceParam({ type: 'string' }, 'a b'), { value: 'a b' });
  assert.equal(formatParam({ type: 'boolean' }, true), 'yes');
  assert.equal(formatParam({ type: 'boolean' }, false, 'true'), 'false', 'true/false stays true/false');
  // Not written: the default, with a warning; or, for a required setting, an error.
  const p = readParams(parseFigure('{figure js:wave | amplitude:.5}'), wave);
  assert.equal(p.values.frequency, 2);
  assert.deepEqual(p.missing, ['frequency', 'color', 'style', 'bars']);
  assert.ok(p.warnings.every(w => w.code === 'default'));
  const q = readParams(parseFigure(CONTAMINATION.replace(' | seed:1992', '')), contamination);
  assert.deepEqual(q.errors.map(e => [e.key, e.code]), [['seed', 'missing']]);
  const bad = readParams(parseFigure(CONTAMINATION.replace('N:202', 'N:2.5').replace('b1:.17', 'b1:2')), contamination);
  assert.deepEqual(bad.errors.map(e => e.key).sort(), ['N', 'b1']);
  const v = readParams(parseFigure('{figure js:wave | frequency:8 | style:bars | bars:10}'), wave);
  assert.deepEqual(v.errors.map(e => [e.key, e.code]), [['bars', 'validate']]);
});

test('a renderer is checked before it is used: its name, its drawing function, and its schema', () => {
  assert.deepEqual(checkRenderer('wave', wave), []);
  assert.match(checkRenderer('Wave', wave).join(), /isn't a renderer name/);
  assert.match(checkRenderer('x', { params: {} }).join(), /needs render/);
  assert.match(checkRenderer('x', { render() {}, params: { width: { type: 'number' } } }).join(), /name of a Figure option/);
  assert.match(checkRenderer('x', { render() {}, params: { n: { type: 'float' } } }).join(), /needs a type/);
  assert.match(checkRenderer('x', { render() {}, params: { n: { type: 'enum' } } }).join(), /without choices/);
  assert.match(checkRenderer('x', { render() {}, params: { n: { type: 'number', max: 1, default: 2 } } }).join(), /default is 2/);
  assert.ok(SHARED_OPTIONS.includes('label'));
  const all = resolveRenderers({ wave }, { wave: { render() {} }, broken: {} });
  assert.equal(all.get('wave'), wave, 'the first source wins');
  assert.deepEqual(all.problems.map(p => p.name), ['broken']);
  const reg = createFigureRegistry();
  reg.register('wave', wave);
  assert.deepEqual(reg.names(), ['wave']);
  assert.throws(() => reg.register('bad name', wave), /isn't a renderer name/);
});

test('the global registry in forms.js: blocks register renderers by name, as they register blocks', () => {
  const window = {};
  vm.runInNewContext(fs.readFileSync(root + 'src/editor/forms.js', 'utf8'), { window, document: {} });
  window.DraftFigures.register('wave', wave);
  assert.deepEqual([...window.DraftFigures.names()], ['wave']);
  assert.throws(() => window.DraftFigures.register('wave', {}), /needs render/);
});

test('a new figure writes every setting with its default, so a later default can\'t change it', () => {
  assert.equal(newFigureTag('wave', wave, { label: 'fig:w', alt: 'A "wave"' }),
    '{figure js:wave | label:fig:w | alt:"A \\"wave\\"" | amplitude:0.8 | frequency:2 | color:blue | style:line | bars:24}');
  assert.equal(quoteValue('a "c" \\ d'), '"a \\"c\\" \\\\ d"');
  assert.equal(readValue(quoteValue('a "c" \\ d')), 'a "c" \\ d');
  assert.equal(writeValue('blue'), 'blue');
  assert.equal(writeValue('two words'), '"two words"');
});

test('rendering is async and cancelable; a slow or failing renderer rejects instead of hanging', async () => {
  const slow = { params: {}, render: (p, { signal }) => new Promise((ok, no) => { const t = setTimeout(() => ok('<svg/>'), 5000); signal.addEventListener('abort', () => { clearTimeout(t); no(Object.assign(new Error('stopped'), { name: 'AbortError' })); }); }) };
  const c = new AbortController();
  const p = renderFigure(slow, {}, { signal: c.signal });
  c.abort();
  await assert.rejects(p, e => e.name === 'AbortError');
  await assert.rejects(renderFigure(slow, {}, { signal: AbortSignal.abort() }), e => e.name === 'AbortError', 'already canceled');
  // A renderer that ignores the signal is canceled all the same.
  const deaf = { params: {}, render: () => new Promise(ok => setTimeout(() => ok('<svg/>'), 200)) };
  const d = new AbortController(), q = renderFigure(deaf, {}, { signal: d.signal });
  setTimeout(() => d.abort(), 10);
  await assert.rejects(q, e => e.name === 'AbortError');
  await assert.rejects(renderFigure(deaf, {}, { timeout: 20 }), /longer than/);
  await assert.rejects(renderFigure({ params: {}, render() { throw new Error('boom'); } }, {}), /boom/);
  await assert.rejects(renderFigure({ params: {}, render: async () => undefined }, {}), /returned nothing/);
  assert.match(await renderFigure(wave, { amplitude: 0.5, frequency: 2, color: 'blue', style: 'line', bars: 24 }), /^<svg/);
  assert.equal(await renderFigure({ params: {}, render: async (p, { el }) => { el.innerHTML = '<svg>x</svg>'; } }, {}, { el: { innerHTML: '' } }), '<svg>x</svg>', 'drawn into el');
});

test('renderStatic: one stamped SVG per js figure, with its renderer, fingerprint, tag, and settings; missing and invalid ones say so', async () => {
  const out = await renderStatic(fixture, { wave, contamination });
  assert.deepEqual(out.map(r => [r.label, r.status]), [['fig:contrast', 'ok'], ['fig:wave', 'ok'], ['fig:tight', 'invalid']]);
  const [c] = out;
  assert.match(c.svg, /^<svg viewBox="0 0 10 10" xmlns="http:\/\/www.w3.org\/2000\/svg" data-draft-figure="contamination" data-draft-label="fig:contrast" data-draft-fingerprint="sha256:test" role="img" aria-label="Group difference across infiltration levels.">/);
  assert.match(c.svg, /<title>Group difference across infiltration levels.<\/title>/);
  const stamp = readStamp(c.svg);
  assert.equal(stamp.tag, CONTAMINATION, 'the SVG alone carries the whole recipe, exactly as written');
  assert.equal(stamp.fingerprint, 'sha256:test');
  assert.equal(stamp.params.seed, 1992);
  assert.equal(stampSVG(c.svg, { name: 'x' }), c.svg, 'stamping twice changes nothing');
  assert.equal(out[2].errors[0].code, 'unknown');
  const missing = await renderStatic(CONTAMINATION, { wave });
  assert.equal(missing[0].status, 'missing');
  // render only, and no document (a server): it says so rather than failing silently.
  const noSVG = await renderStatic('{figure js:r | alt:x}', { r: { params: {}, render: async () => '<svg/>' } }, { document: null });
  if (!globalThis.document) assert.match(noSVG[0].errors[0].message, /no document/);
  const failing = await renderStatic('{figure js:r | alt:x}', { r: { params: {}, toSVG: async () => 'not svg' } });
  assert.equal(failing[0].status, 'failed');
});

test('a drawing\'s key follows its renderer, fingerprint, settings, and theme; the order of settings doesn\'t matter', () => {
  assert.equal(drawingKey('wave', wave, { a: 1, b: 2 }), drawingKey('wave', wave, { b: 2, a: 1 }));
  assert.notEqual(drawingKey('wave', wave, { a: 1 }), drawingKey('wave', wave, { a: 1 }, 'dark'));
  assert.notEqual(drawingKey('wave', wave, { a: 0 }), drawingKey('wave', wave, { a: -0 }));
});

test('numbering and cross-references treat js figures exactly like image figures', () => {
  const n = numberDocument(fixture);
  assert.deepEqual(n.figures.map(f => [f.label, f.number]), [['fig:contrast', 1], ['fig:wave', 2], ['fig:img', 3], ['fig:tight', 4]]);
  assert.deepEqual(n.refs.map(r => r.words), ['Figure 1', 'Figure 2', 'Figure 3']);
});

// The preview, as the editor draws it (renderArticle), with the blocks loaded as a page loads them.
const works = JSON.parse(fs.readFileSync(root + 'test/fixtures/works.json', 'utf8'));
globalThis.window = globalThis.window || { DRAFT_WORKS: works };
const ctx = vm.createContext({ window: globalThis.window });
for (const f of ['src/editor/forms.js', 'src/blocks/citation.js', 'src/blocks/figure.js']) vm.runInContext(fs.readFileSync(root + f, 'utf8'), Object.assign(ctx, { CMS: globalThis.window.CMS }));
const { renderArticle } = await import('../src/editor/editor.js');
const md = s => s.split(/\n{2,}/).map(p => (p.startsWith('<') || /^DRAFT/.test(p) ? p : `<p>${p}</p>`)).join('\n');

test('the preview: a figure not drawn yet is a placeholder listed to draw; a drawn one comes from the cache; numbering is shared', () => {
  const r = renderArticle(fixture, { render: md, figures: { renderers: { wave } } });
  assert.deepEqual(r.jsFigures.map(j => j.label), ['fig:wave'], 'only figures whose renderer is here and whose settings are fine');
  assert.match(r.html, /<figure class="fig js-figure" id="fig:wave"><div class="di-jsfig di-jsfig-pending" data-di-jsfig-key="[^"]+" role="img" aria-label="A wave \| with a quoted pipe" aria-busy="true">/);
  assert.match(r.html, /Figure 2\.<\/span> Braces \{a, b\}/);
  assert.match(r.html, /<a class="di-ref" href="#fig:contrast">Figure 1<\/a>/);
  assert.equal(r.figures, 4);
  const cache = new Map([[r.jsFigures[0].key, { markup: '<svg data-x="1"></svg>' }]]);
  const again = renderArticle(fixture, { render: md, figures: { renderers: { wave }, cache } });
  assert.deepEqual(again.jsFigures, []);
  assert.match(again.html, /<div class="di-jsfig" data-di-jsfig-key="[^"]+"><svg data-x="1"><\/svg><\/div>/);
});

test('the preview: a missing renderer shows the saved static SVG if the host gives one, else the alt text, caption, and what it needs', () => {
  const r = renderArticle(CONTAMINATION, { render: md, figures: { renderers: {} } });
  assert.match(r.html, /<div class="di-jsfig di-jsfig-missing" role="img" aria-label="Group difference across infiltration levels."><p>Group difference across infiltration levels.<\/p><p class="di-jsfig-note">Needs js:contamination, which isn't on this page.<\/p><\/div>/);
  assert.match(r.html, /<figcaption><span class="di-fig-number">Figure 1\.<\/span> With and without screening.<\/figcaption>/);
  const asked = [];
  const s = renderArticle(CONTAMINATION, { render: md, figures: { renderers: {}, staticSVG: f => (asked.push(f), '<svg id="saved"></svg>') } });
  assert.match(s.html, /<div class="di-jsfig di-jsfig-static" data-di-jsfig="js:contamination"><svg id="saved"><\/svg><\/div>/);
  assert.deepEqual(asked, [{ name: 'contamination', label: 'fig:contrast', tag: CONTAMINATION }]);
});

test('the preview: settings with problems are an accessible error, listed with the article\'s things to fix; the text is untouched', () => {
  const tag = '{figure js:wave | label:fig:w | alt:"A wave" | amplitude:7 | extra:1}';
  const r = renderArticle(tag, { render: md, figures: { renderers: { wave } } });
  assert.match(r.html, /<div class="di-jsfig di-jsfig-error" role="group" aria-label="fig:w can&#39;t be drawn">/);
  assert.match(r.html, /<li>amplitude is 7; the largest it can be is 1\.<\/li>/);
  assert.match(r.html, /<li>extra isn&#39;t a setting of js:wave \(kept as written\)\.<\/li>/);
  assert.deepEqual(r.crossref.filter(c => /^figure-/.test(c.code)).map(c => c.code), ['figure-invalid', 'figure-unknown']);
  assert.deepEqual(r.jsFigures, []);
});

test('the preview uses window.DraftFigures when the host passes no renderers', () => {
  globalThis.window.DraftFigures.register('wave', wave);
  try {
    const r = renderArticle('{figure js:wave | alt:"x" | amplitude:.5}', { render: md });
    assert.equal(r.jsFigures.length, 1);
  } finally { delete globalThis.window.DraftFigures.renderers.wave; }
});
