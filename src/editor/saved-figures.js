// A live figure's saved drawing, when the app keeps one (the `figures.savedSVG` option; docs/editor.md, "Saved
// drawings"). The app says what it kept and whether it is sound; this says what that means for the figure in the text:
//   none     the app kept nothing: the figure is drawn live, as ever
//   saved    the saved drawing, made with the settings the text has now
//   older    the saved drawing, made with other settings, or by another version of the drawing code: still shown, and said
//   broken   the app kept one and it can't be trusted or read: said, and never replaced by a live drawing silently
// No window and no document, so a host's server reads it the same way.
import { readStamp, readParams, parseFigure } from './js-figures.js';

const same = (a, b) => Object.is(a, b) || (typeof a === 'number' && typeof b === 'number' && a === b);
const shown = v => (v === undefined ? 'not set' : v === true ? 'yes' : v === false ? 'no' : String(v));

/**
 * What the app's answer means for one figure.
 * @param {null|undefined|string|{ svg?: string, valid?: boolean, why?: string }} answer  What `savedSVG` returned: nothing
 *   kept; the SVG; or the SVG and whether it passed the app's own check (`valid: false`, with `why` in a few words).
 * @param {{ name: string, params?: object, renderer?: object }} figure  The renderer's name, the settings the text has now
 *   (readParams's `values`; left out, they aren't compared), and the renderer, for its settings' labels and its version.
 * @returns {{ state: 'none'|'saved'|'older'|'broken', svg: string|null, why: string,
 *   differences: Array<{ key: string|null, label: string, saved: string, now: string }> }}
 */
export function savedFigure(answer, { name, params, renderer } = {}) {
  const broken = why => ({ state: 'broken', svg: null, why: String(why || '').trim().replace(/[.!?]+$/, ''), differences: [] });
  if (answer == null) return { state: 'none', svg: null, why: '', differences: [] };
  const a = typeof answer === 'string' ? { svg: answer } : answer;
  if (typeof a.then === 'function') return broken('the app answered with a promise, not a drawing');
  if (a.valid === false) return broken(a.why || 'it doesn’t match its fingerprint');
  if (typeof a.svg !== 'string' || !/<svg\b[\s\S]*<\/svg>/i.test(a.svg)) return broken('it isn’t an SVG drawing');
  const stamp = readStamp(a.svg);
  if (stamp && stamp.renderer && stamp.renderer !== name) return broken(`it was drawn by js:${stamp.renderer}`);
  const differences = [];
  if (stamp && params) {
    const was = stamp.params || {}, keys = [...new Set([...Object.keys(renderer?.params || {}), ...Object.keys(was), ...Object.keys(params)])];
    for (const key of keys) if (!same(was[key], params[key])) differences.push({ key, label: renderer?.params?.[key]?.label || key, saved: shown(was[key]), now: shown(params[key]) });
    const now = renderer?.fingerprint ? String(renderer.fingerprint) : '';
    if (now && stamp.fingerprint && String(stamp.fingerprint) !== now) differences.push({ key: null, label: 'Drawing code', saved: String(stamp.fingerprint), now });
  }
  return { state: differences.length ? 'older' : 'saved', svg: a.svg, why: '', differences };
}

/** Asks the app for a figure's saved drawing and reads the answer; an app that throws has a broken one, not none. */
export function askSaved(savedSVG, { name, label = null, tag, renderer }) {
  if (typeof savedSVG !== 'function') return savedFigure(null);
  let params;
  if (renderer) { const p = readParams(parseFigure(tag), renderer); if (!p.errors.length) params = p.values; }
  let answer;
  try { answer = savedSVG({ name, label, tag, ...(params && { params: { ...params } }) }); }
  catch (e) { answer = { valid: false, why: `it couldn’t be read: ${String(e?.message || e)}` }; }
  return savedFigure(answer, { name, params, renderer });
}

/** What differs, in words: "Amplitude was 0.6, now 0.8; Color was green, now red". */
export const differencesText = list => list.map(d => `${d.label} was ${d.saved}, now ${d.now}`).join('; ');

/** What is said beside or in place of a saved drawing; '' when there is nothing to say. */
export function savedWords(s) {
  if (s.state === 'older') return `Saved figure, drawn with other settings. ${differencesText(s.differences)}.`;
  if (s.state === 'broken') return `The saved figure isn’t available${s.why ? `: ${s.why}` : ''}.`;
  return '';
}
