// A live figure's saved drawing (src/editor/saved-figures.js): what the app's answer means, and that a broken one is
// never replaced by a live drawing without a word. Synthetic figures only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { savedFigure, askSaved, savedWords } from '../src/editor/saved-figures.js';
import { renderStatic, stampSVG, renderFigure, drawingKey } from '../src/editor/js-figures.js';
import { loadBlock } from './harness.js';

globalThis.window ||= { DRAFT_WORKS: [] };
const { renderArticle } = await import('../src/editor/editor.js');
const { components } = loadBlock(new URL('../src/blocks/figure.js', import.meta.url).pathname);

const drawn = [];
const wave = { label: 'Wave', fingerprint: 'wave 2', params: { amplitude: { type: 'number', default: 1, label: 'Amplitude' }, color: { type: 'string', default: 'blue' } },
  render: (p, ctx) => { drawn.push(ctx); return `<svg data-live="${p.amplitude}"></svg>`; }, toSVG: (p, ctx) => { drawn.push(ctx); return `<svg data-live="${p.amplitude}"></svg>`; } };
const TAG = '{figure js:wave | label:fig:w | alt:"A wave" | amplitude:.8 | color:green}';
const kept = (params, fingerprint = 'wave 2', name = 'wave') => stampSVG('<svg data-kept="1"><path d="M0 0"/></svg>', { name, label: 'fig:w', fingerprint, tag: TAG, params });

test('what the app’s answer means: nothing kept, sound, older, and broken', () => {
  const f = { name: 'wave', params: { amplitude: 0.8, color: 'green' }, renderer: wave }, state = a => savedFigure(a, f).state;
  assert.equal(state(null), 'none'); assert.equal(state(undefined), 'none');
  assert.equal(state(kept({ color: 'green', amplitude: 0.8 })), 'saved');
  assert.equal(state({ svg: kept({ amplitude: 0.8, color: 'green' }), valid: true }), 'saved');
  assert.equal(state('<svg id="unstamped"></svg>'), 'saved', 'nothing recorded to compare');
  const older = savedFigure(kept({ amplitude: 0.6, color: 'green' }, 'wave 1'), f);
  assert.deepEqual([older.state, older.differences], ['older', [{ key: 'amplitude', label: 'Amplitude', saved: '0.6', now: '0.8' }, { key: null, label: 'Drawing code', saved: 'wave 1', now: 'wave 2' }]]);
  assert.equal(savedWords(older), 'Saved figure, drawn with other settings. Amplitude was 0.6, now 0.8; Drawing code was wave 1, now wave 2.');
  for (const bad of [{ svg: kept({}), valid: false }, '', 'not a drawing', {}, kept({}, 'x', 'other'), Promise.resolve('<svg></svg>')]) assert.equal(state(bad), 'broken');
  assert.equal(savedWords(savedFigure({ valid: false, why: 'the file is gone.' }, f)), 'The saved figure isn’t available: the file is gone.');
  assert.equal(askSaved(() => { throw new Error('no disk'); }, { name: 'wave', tag: TAG, renderer: wave }).state, 'broken', 'an app that throws has a broken one, not none');
  const asked = []; askSaved(x => { asked.push(x); return null; }, { name: 'wave', label: 'fig:w', tag: TAG, renderer: wave });
  assert.deepEqual(asked, [{ name: 'wave', label: 'fig:w', tag: TAG, params: { amplitude: 0.8, color: 'green' } }]);
});

test('the preview: the saved drawing first, its differences said only in the editor, and a broken one never drawn live', () => {
  const draw = (answer, more = {}) => renderArticle(TAG, { render: t => t, components, figures: { renderers: { wave }, savedSVG: () => answer, ...more } });
  const plain = draw(null); assert.equal(plain.jsFigures.length, 1, 'nothing kept: live, as before');
  const ok = draw(kept({ amplitude: 0.8, color: 'green' }), { notes: true });
  assert.match(ok.html, /di-jsfig-saved"[^>]*><svg data-kept/); assert.doesNotMatch(ok.html, /saved-note/); assert.deepEqual(ok.jsFigures, []);
  const old = kept({ amplitude: 0.6, color: 'green' });
  assert.match(draw(old, { notes: true }).html, /data-kept[\s\S]*Amplitude was 0\.6, now 0\.8[\s\S]*<button type="button"[^>]*data-di-figure-tag=/);
  assert.doesNotMatch(draw(old).html, /saved-note|<button/, 'not for readers');
  const broken = draw({ svg: old, valid: false }, { notes: true });
  assert.deepEqual(broken.jsFigures, []); assert.doesNotMatch(broken.html, /data-kept|data-live/);
  assert.match(broken.html, /The saved figure isn’t available: it doesn’t match its fingerprint\./);
  assert.deepEqual(broken.crossref.map(c => c.code), ['figure-saved-broken']);
  assert.equal(draw({ valid: false }, { live: f => f.label === 'fig:w' }).jsFigures.length, 1, 'live once the writer asks');
});

test('static drawings: the saved one as it is, a broken one failed, never a live one in its place; and the renderer is told which figure it draws', async () => {
  const saved = answer => f => askSaved(() => answer, f), one = async a => (await renderStatic(TAG, { wave }, { saved: saved(a) }))[0];
  const old = kept({ amplitude: 0.6, color: 'green' }, 'wave 1'), s = await one(old);
  assert.deepEqual([s.status, s.saved, s.svg, s.fingerprint, s.params.amplitude], ['ok', 'older', old, 'wave 1', 0.6]);
  const b = await one({ valid: false }); assert.deepEqual([b.status, b.svg, b.errors[0].code], ['failed', null, 'saved-broken']);
  drawn.length = 0;
  const live = await one(null); assert.match(live.svg, /data-live="0.8"/); assert.equal(live.saved, undefined);
  await renderFigure(wave, { amplitude: 1 }, { label: 'fig:w', tag: TAG });
  for (const c of drawn) assert.deepEqual([c.label, c.tag], ['fig:w', TAG]);
  assert.notEqual(drawingKey('wave', wave, {}, 'light', 'fig:a'), drawingKey('wave', wave, {}, 'light', 'fig:b'));
});
