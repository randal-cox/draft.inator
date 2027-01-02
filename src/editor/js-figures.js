// draft.inator: live JavaScript figures ("trusted JS figures"). A figure's source is an image, as always, or
// `js:<name>`, a renderer the host registered; its settings are ordinary options in the same {figure …} tag:
//
//   {figure js:wave | label:fig:wave | alt:"A sine wave" | caption:"One wave." | amplitude:.60 | frequency:2 | color:blue}
//
// The security boundary: only code the host registered runs. The page's text names a renderer and gives it typed
// values; it never carries code, and nothing here evaluates text (no eval, no Function, no import of a URL from the
// text). A page that names a renderer this page hasn't registered shows its saved static SVG, or its alt text.
//
// Pure (no window, no document, unless a caller passes one in), so the editor, a CMS's server (Node or a Worker), and a
// site's build read, write, check, and draw figures the same way:
//
//   parseFigure(tag) → { src, name, pieces, options }     serializeFigure(fig) → the tag, byte for byte
//   setOption(fig, key, raw) / removeOption(fig, key)     change one option; every other byte stays
//   readParams(fig, renderer) → { values, written, errors, warnings, unknown, missing }
//   renderFigure(renderer, params, ctx)                   async, cancelable (ctx.signal), with a time limit
//   renderStatic(text, renderers) → [{ label, name, svg, … }]   one stamped SVG per js figure, for print and export
//
// docs/editor.md ("Live figures") says how a host registers a renderer; docs/data-contract.md has the syntax.
import { FIGURE_PATTERN } from './numbering.js';
import { codeFinder } from './code.js';

/** A figure source that names a renderer: `js:` and a name (lowercase letters, digits, `-`, `_`). */
export const JS_SOURCE = /^js:([a-z][a-z0-9_-]*)$/;
/** A renderer's name, as registered. */
export const RENDERER_NAME = /^[a-z][a-z0-9_-]*$/;
/** The Figure block's own options: never a renderer's settings (a renderer can't declare a parameter by these names). */
export const SHARED_OPTIONS = Object.freeze(['alt', 'caption', 'credit', 'licence', 'source', 'align', 'width', 'wrap', 'label']);
/** The types a parameter can have. */
export const PARAM_TYPES = Object.freeze(['number', 'integer', 'string', 'enum', 'boolean']);
/** A number as it may be written: 2, -3, .60, 0.6, 1e-3, -0, +4.5E2. Written forms are kept as written. */
export const NUMBER = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
/** How long a renderer may take before the preview gives up on it (milliseconds). */
export const DEFAULT_TIMEOUT = 10000;
const KEY = /^([A-Za-z][A-Za-z0-9_-]*):([\s\S]*)$/;

// ---------- Reading and writing the tag ----------

// The tag's body in pieces at its top-level pipes, every byte kept (spaces included). The Figure block's notation
// (src/blocks/figure.js): inside balanced {…} and $…$ math nothing is an escape and pipes and quotes don't count;
// elsewhere a backslash escapes the next character, and a pipe inside "…" is text.
function braceEnd(s, i) {
  for (let j = i, depth = 0; j < s.length; j++) {
    const c = s[j];
    if (c === '\\') { j++; continue; }
    if (c === '\n') return -1;
    if (c === '{') depth++;
    else if (c === '}' && --depth === 0) return j + 1;
  }
  return -1;
}
function mathEnd(s, i) {
  if (s[i + 1] === '$' || !s[i + 1] || /\s/.test(s[i + 1])) return -1;
  for (let j = i + 1; j < s.length; j++) {
    const c = s[j];
    if (c === '\\') { j++; continue; }
    if (c === '\n') return -1;
    if (c === '$' && !/\s/.test(s[j - 1]) && !/\d/.test(s[j + 1] || '')) return j + 1;
  }
  return -1;
}
/**
 * A tag's body split at its top-level separators (`|` by default; a citation's works are split at `;`), every byte
 * kept: a separator inside balanced {…}, $…$ math, or "…" doesn't count, and a backslash escapes the next character.
 * @param {string} s
 * @param {string} [sep]
 */
export function splitTop(s, sep = '|') {
  const out = [];
  let cur = '', q = false;
  for (let i = 0; i < s.length;) {
    const c = s[i], e = c === '{' ? braceEnd(s, i) : c === '$' ? mathEnd(s, i) : -1;
    if (e > 0) { cur += s.slice(i, e); i = e; continue; }
    if (c === '\\' && i + 1 < s.length) { cur += s.slice(i, i + 2); i += 2; continue; }
    if (c === '"') q = !q;
    if (c === sep && !q) out.push(cur), cur = '';
    else cur += c;
    i++;
  }
  out.push(cur);
  return out;
}
const splitPieces = s => splitTop(s, '|');

/**
 * A value as written, read as text: surrounding quotes taken off and backslash escapes undone, except \{ and \},
 * which stay (a brace that is text, as the Figure block keeps it). Whole {…} markers and $…$ math are kept as they are.
 * @param {string} raw
 */
export function readValue(raw) {
  let v = String(raw ?? '').trim();
  if (v.length > 1 && v[0] === '"' && v[v.length - 1] === '"') v = v.slice(1, -1);
  let out = '';
  for (let i = 0; i < v.length;) {
    const c = v[i], e = c === '{' ? braceEnd(v, i) : c === '$' ? mathEnd(v, i) : -1;
    if (e > 0) { out += v.slice(i, e); i = e; }
    else if (c === '\\' && i + 1 < v.length) { out += /[{}]/.test(v[i + 1]) ? v.slice(i, i + 2) : v[i + 1]; i += 2; }
    else { out += c; i++; }
  }
  return out;
}

/**
 * A value written for the tag: bare when it is a plain word or number, else quoted, with quotes, backslashes, and
 * braces escaped. readValue(writeValue(v)) === v for any one-line v without braces.
 * @param {string} text
 */
export function writeValue(text) {
  const v = String(text ?? '');
  return /^[A-Za-z0-9_.+-]+$/.test(v) ? v : quoteValue(v);
}

/** A value always quoted, as new free text is written (quotes, backslashes, and braces escaped). */
export function quoteValue(text) {
  return '"' + String(text ?? '').replace(/[\r\n]+/g, ' ').replace(/[\\"{}]/g, c => '\\' + c) + '"';
}

/**
 * Read a figure tag (the whole `{figure …}` line, or its body). Nothing is lost: `pieces` are the body's pipe-separated
 * parts exactly as written, spaces and all, and serializeFigure joins them back.
 * @param {string} input
 * @returns {{ src: string, name: string|null, pieces: string[],
 *   options: Array<{ index: number, key: string|null, raw: string, value: string|null, quoted: boolean }> }}
 *   `name`: the renderer a `js:` source names (null for an image). `options`: every option after the source, in
 *   order; `raw` the value as written (trimmed), `value` it read as text; an option without `name:` has key null.
 */
export function parseFigure(input) {
  const s = String(input ?? '');
  const m = /^\{figure ([\s\S]*)\}$/.exec(s);
  const pieces = splitPieces(m ? m[1] : s);
  const src = readValue(pieces[0]);
  const js = JS_SOURCE.exec(src);
  const options = pieces.slice(1).map((p, i) => {
    const t = p.trim(), k = KEY.exec(t);
    return k ? { index: i + 1, key: k[1], raw: k[2].trim(), value: readValue(k[2]), quoted: /^\s*"/.test(k[2]) }
      : { index: i + 1, key: null, raw: t, value: null, quoted: false };
  });
  return { src, name: js ? js[1] : null, pieces, options };
}

/** The tag again, from parseFigure's result: byte for byte what was read, with any changes made through setOption. */
export function serializeFigure(fig) {
  return '{figure ' + fig.pieces.join('|') + '}';
}

/**
 * Set one option's value, as written (`raw`: already quoted if it needs to be; see writeValue). Only that option's
 * value changes: its key, the spaces around it, and every other option stay as they were. An option not there yet goes
 * at the end. Returns a new parsed figure.
 */
export function setOption(fig, key, raw) {
  const pieces = fig.pieces.slice();
  const at = fig.options.find(o => o.key === key);
  if (at) {
    const p = pieces[at.index], lead = /^\s*/.exec(p)[0], trail = /\s*$/.exec(p)[0];
    pieces[at.index] = lead + key + ':' + raw + trail;
  } else {
    const last = pieces.length - 1;
    if (!/\s$/.test(pieces[last])) pieces[last] += ' ';
    pieces.push(' ' + key + ':' + raw);
  }
  return parseFigure(pieces.join('|'));
}

/** Take one option out (the first with that key), and the pipe before it. Returns a new parsed figure. */
export function removeOption(fig, key) {
  const at = fig.options.find(o => o.key === key);
  if (!at) return fig;
  const pieces = fig.pieces.slice();
  const wasLast = at.index === pieces.length - 1, trail = /\s*$/.exec(pieces[at.index])[0];
  pieces.splice(at.index, 1);
  if (wasLast) pieces[pieces.length - 1] = pieces[pieces.length - 1].replace(/\s*$/, trail);
  return parseFigure(pieces.join('|'));
}

/**
 * The smallest change from one tag to another: where both have the same source and the same options in the same order,
 * only the options whose text differs are replaced, so spacing and every untouched option stay byte for byte. Otherwise
 * (an option added, removed, or moved), `rewritten` as it is.
 * @param {string} original  The tag as it was in the text.
 * @param {string} rewritten  The same figure, written again (by the Figure block's form, say).
 */
export function patchFigure(original, rewritten) {
  const a = parseFigure(original), b = parseFigure(rewritten);
  if (a.pieces.length !== b.pieces.length || a.pieces[0].trim() !== b.pieces[0].trim()) return rewritten;
  if (a.options.some((o, i) => o.key !== b.options[i].key)) return rewritten;
  const pieces = a.pieces.map((p, i) => {
    if (i === 0 || p.trim() === b.pieces[i].trim()) return p;
    return /^\s*/.exec(p)[0] + b.pieces[i].trim() + /\s*$/.exec(p)[0];
  });
  return '{figure ' + pieces.join('|') + '}';
}

/**
 * Every figure tag in a text that names a renderer: lines of their own, outside code (as the Figure block finds them).
 * @param {string} text
 * @returns {Array<{ start: number, end: number, tag: string, fig: object, name: string, label: string|null }>}
 */
export function findJsFigures(text) {
  const s = String(text ?? ''), inCode = codeFinder(s), out = [];
  for (const m of s.matchAll(new RegExp(FIGURE_PATTERN.source, 'gm'))) {
    if (inCode(m.index)) continue;
    const fig = parseFigure(m[0]);
    if (!fig.name) continue;
    const label = fig.options.find(o => o.key === 'label' && /^[a-z][a-z0-9]*:[a-z0-9][a-z0-9_-]*$/.test(o.value || ''));
    out.push({ start: m.index, end: m.index + m[0].length, tag: m[0], fig, name: fig.name, label: label ? label.value : null });
  }
  return out;
}

// ---------- Typed parameters ----------

/** A number as written, or NaN. `.60`, `1e-3`, and `-0` are numbers; `0x10`, `1_000`, `Infinity`, and `` are not. */
export function parseNumber(text) {
  const t = String(text ?? '').trim();
  return NUMBER.test(t) ? Number(t) : NaN;
}
const choicesOf = spec => (spec.choices || []).map(c => (typeof c === 'object' && c ? { value: String(c.value), label: c.label || String(c.value) } : { value: String(c), label: String(c) }));
const BOOL = { yes: true, true: true, no: false, false: false };

/**
 * One value, as written, read for its parameter. `{ value }`, or `{ error }` saying what is wrong in plain words.
 * @param {object} spec  The parameter: { type, min, max, choices, … }.
 * @param {string} text  The value as text (readValue's result).
 */
export function coerceParam(spec, text) {
  const t = String(text ?? '').trim();
  switch (spec.type) {
    case 'number': case 'integer': {
      const n = parseNumber(t);
      if (Number.isNaN(n) || !Number.isFinite(n)) return { error: `needs a number, not “${t}”` };
      if (spec.type === 'integer' && !Number.isInteger(n)) return { error: `needs a whole number, not ${t}` };
      if (spec.min != null && n < spec.min) return { error: `is ${t}; the smallest it can be is ${spec.min}` };
      if (spec.max != null && n > spec.max) return { error: `is ${t}; the largest it can be is ${spec.max}` };
      return { value: n };
    }
    case 'enum': {
      const c = choicesOf(spec);
      return c.some(x => x.value === t) ? { value: t } : { error: `is “${t}”; choose one of ${c.map(x => x.value).join(', ')}` };
    }
    case 'boolean':
      return t.toLowerCase() in BOOL ? { value: BOOL[t.toLowerCase()] } : { error: `needs yes or no, not “${t}”` };
    case 'string':
      if (spec.maxLength != null && t.length > spec.maxLength) return { error: `is longer than ${spec.maxLength} characters` };
      return { value: String(text ?? '') };
    default:
      return { error: `has a type this version doesn't know (${spec.type})` };
  }
}

/**
 * A parameter's value written for the tag. Where the value it had is the same (0.6 for `.60`), the old spelling stays,
 * so an untouched setting never changes in a diff.
 * @param {object} spec
 * @param {*} value
 * @param {string} [was]  How it was written before, if it was.
 */
export function formatParam(spec, value, was) {
  if (was != null) {
    const before = coerceParam(spec, readValue(was));
    if (!before.error && Object.is(before.value, value)) return was;
  }
  if (spec.type === 'boolean') return was != null && /^(true|false)$/i.test(readValue(was)) ? String(!!value) : value ? 'yes' : 'no';
  if (spec.type === 'number' || spec.type === 'integer') return Object.is(value, -0) ? '-0' : String(value);
  return writeValue(value);
}

/**
 * Check a renderer before it is used: its name, render function, and parameter schema. Returns a list of problems
 * (empty when it is fine); the editor leaves a renderer with problems out, and says why in the console.
 */
export function checkRenderer(name, r) {
  const out = [];
  if (!RENDERER_NAME.test(String(name))) out.push(`“${name}” isn't a renderer name (lowercase letters, digits, - and _, starting with a letter)`);
  if (!r || typeof r !== 'object') return out.concat('a renderer is an object');
  if (typeof r.render !== 'function' && typeof r.toSVG !== 'function') out.push('a renderer needs render(params, ctx) or toSVG(params)');
  for (const [k, spec] of Object.entries(r.params || {})) {
    if (SHARED_OPTIONS.includes(k)) out.push(`parameter ${k} has the name of a Figure option; call it something else`);
    if (!KEY.test(k + ':')) out.push(`parameter “${k}” isn't a name (letters, digits, - and _, starting with a letter)`);
    if (!spec || !PARAM_TYPES.includes(spec.type)) { out.push(`parameter ${k} needs a type: ${PARAM_TYPES.join(', ')}`); continue; }
    if (spec.type === 'enum' && !choicesOf(spec).length) out.push(`parameter ${k} is an enum without choices`);
    if (spec.default !== undefined) {
      const d = coerceParam(spec, spec.type === 'boolean' ? (spec.default ? 'yes' : 'no') : String(spec.default));
      if (d.error) out.push(`parameter ${k}'s default ${d.error}`);
    }
  }
  return out;
}

/**
 * A figure's settings, read for its renderer. Unknown settings are reported, never dropped (they stay in the tag);
 * settings not written use the schema's default (a warning, or an error for a parameter marked `required`).
 * @param {object} fig  parseFigure's result.
 * @param {object} renderer
 * @returns {{ values: object, written: object, errors: Array<{ key: string|null, code: string, message: string }>,
 *   warnings: Array<{ key: string, code: string, message: string }>, unknown: string[], missing: string[] }}
 *   `values`: every parameter, typed (defaults filled in); `written`: each parameter's value as the tag writes it.
 */
export function readParams(fig, renderer) {
  const schema = (renderer && renderer.params) || {}, name = fig.name || '?';
  const values = {}, written = {}, errors = [], warnings = [], unknown = [], missing = [], seen = new Set();
  for (const o of fig.options) {
    if (!o.key) { errors.push({ key: null, code: 'not-an-option', message: `“${o.raw}” isn't a setting (write name:value)` }); continue; }
    if (SHARED_OPTIONS.includes(o.key)) continue;
    if (!Object.hasOwn(schema, o.key)) {
      unknown.push(o.key);
      errors.push({ key: o.key, code: 'unknown', message: `${o.key} isn't a setting of js:${name} (kept as written)` });
      continue;
    }
    if (seen.has(o.key)) { errors.push({ key: o.key, code: 'repeated', message: `${o.key} is written more than once` }); continue; }
    seen.add(o.key);
    const r = coerceParam(schema[o.key], o.value);
    written[o.key] = o.raw;
    if (r.error) errors.push({ key: o.key, code: 'invalid', message: `${o.key} ${r.error}` });
    else values[o.key] = r.value;
  }
  for (const [k, spec] of Object.entries(schema)) {
    if (seen.has(k)) continue;
    missing.push(k);
    if (spec.required) errors.push({ key: k, code: 'missing', message: `${k} must be written` });
    else if (spec.default !== undefined) {
      values[k] = spec.default;
      warnings.push({ key: k, code: 'default', message: `${k} isn't written; it uses the default, ${spec.default}` });
    }
  }
  if (!errors.length && typeof renderer?.validate === 'function') {
    let more;
    try { more = renderer.validate({ ...values }); } catch (e) { more = [String(e && e.message || e)]; }
    for (const m of [].concat(more || [])) errors.push(typeof m === 'string' ? { key: null, code: 'validate', message: m } : { key: m.key ?? null, code: 'validate', message: String(m.message) });
  }
  return { values, written, errors, warnings, unknown, missing };
}

/**
 * A new figure's tag for a renderer: every parameter written with its default (so a later change of default can't
 * change this figure), then the given Figure options.
 * @param {string} name
 * @param {object} renderer
 * @param {{ alt?: string, caption?: string, label?: string }} [shared]
 */
export function newFigureTag(name, renderer, shared = {}) {
  const parts = ['js:' + name];
  for (const k of ['label', 'alt', 'caption']) if (shared[k]) parts.push(k + ':' + (k === 'label' ? shared[k] : quoteValue(shared[k])));
  for (const [k, spec] of Object.entries(renderer.params || {})) if (spec.default !== undefined) parts.push(k + ':' + formatParam(spec, spec.default));
  return '{figure ' + parts.join(' | ') + '}';
}

// ---------- Renderers ----------

/**
 * The renderers a page has, by name: the host's own (mountEditor's `figures.renderers`) over the global registry
 * (window.DraftFigures, which blocks register into). Each is checked; one with problems is left out, with `problems`.
 * @param {...(object|Map|null)} sources  Plain objects or Maps of name → renderer, first wins.
 * @returns {Map<string, object> & { problems: Array<{ name: string, problems: string[] }> }}
 */
export function resolveRenderers(...sources) {
  const out = new Map(), problems = [];
  for (const src of sources) {
    if (!src) continue;
    const entries = src instanceof Map ? [...src] : Object.entries(src);
    for (const [name, r] of entries) {
      if (out.has(name)) continue;
      const p = checkRenderer(name, r);
      if (p.length) problems.push({ name, problems: p });
      else out.set(name, r);
    }
  }
  out.problems = problems;
  return out;
}

/** A registry of renderers (window.DraftFigures is one): register(name, renderer), get(name), names(). */
export function createFigureRegistry() {
  const renderers = {};
  return {
    renderers,
    register(name, renderer) {
      const p = checkRenderer(name, renderer);
      if (p.length) throw new TypeError(`DraftFigures.register(${JSON.stringify(name)}): ${p.join('; ')}.`);
      renderers[name] = renderer;
      return renderer;
    },
    get: name => renderers[name] || null,
    names: () => Object.keys(renderers)
  };
}

function abortError(why) {
  const e = new Error(why || 'The drawing was canceled.');
  e.name = 'AbortError';
  return e;
}

/**
 * Draw one figure: the renderer's render (or toSVG), raced against `signal` and a time limit. Resolves to the drawing's
 * markup (an SVG string, usually); rejects with an AbortError when canceled, or an Error when the renderer fails or
 * takes too long. The renderer gets `signal` too, to stop its own work.
 * @param {object} renderer
 * @param {object} params  Typed values (readParams's `values`).
 * @param {{ el?: HTMLElement, theme?: object, signal?: AbortSignal, width?: number, timeout?: number, prefer?: 'render'|'toSVG', label?: string|null, tag?: string|null }} [ctx]
 *   `label` and `tag` say which figure it is; the renderer gets them too (toSVG as its second argument).
 * @returns {Promise<string>}
 */
export function renderFigure(renderer, params, ctx = {}) {
  const { el = null, theme = { mode: 'light' }, signal, width = 640, timeout = DEFAULT_TIMEOUT, prefer = 'render', label = null, tag = null } = ctx;
  if (signal?.aborted) return Promise.reject(abortError());
  const useSVG = typeof renderer.toSVG === 'function' && (prefer === 'toSVG' || typeof renderer.render !== 'function');
  return new Promise((resolve, reject) => {
    let done = false;
    const finish = (fn, v) => { if (done) return; done = true; clearTimeout(timer); signal?.removeEventListener('abort', onAbort); fn(v); };
    const onAbort = () => finish(reject, abortError());
    const timer = setTimeout(() => finish(reject, new Error(`it took longer than ${Math.round(timeout / 100) / 10} seconds`)), timeout);
    signal?.addEventListener('abort', onAbort, { once: true });
    Promise.resolve().then(() => (useSVG ? renderer.toSVG({ ...params }, { label, tag }) : renderer.render({ ...params }, { el, theme, signal, width, label, tag })))
      .then(out => markupOf(out, el)).then(markup => finish(resolve, markup), e => finish(reject, e?.name === 'AbortError' ? e : new Error(String(e?.message || e || 'it failed'))));
  });
}

// What a renderer gave back, as markup: a string as it is; an element's outerHTML; nothing: what it drew into `el`.
function markupOf(out, el) {
  if (typeof out === 'string') return out;
  if (out && typeof out.outerHTML === 'string') return out.outerHTML;
  if (out == null && el) return el.innerHTML;
  throw new Error('it returned nothing to show');
}

const xml = v => String(v ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/**
 * Mark a drawing with what made it, so the SVG alone says how to make it again: on its <svg>, data-draft-figure (the
 * renderer), data-draft-label, data-draft-fingerprint, role="img", and aria-label (the alt text); inside it, a <title>
 * (the alt text) and a <metadata> holding JSON: { "draft-figure": 1, renderer, label, fingerprint, tag, params }. `tag`
 * is the whole {figure …} line, so the parameters and seed are in it exactly as written. Stamping twice changes nothing.
 * @param {string} svg
 * @param {{ name: string, label?: string|null, fingerprint?: string, tag?: string, params?: object, alt?: string }} info
 */
export function stampSVG(svg, info) {
  const s = String(svg ?? '').trim(), m = /<svg\b[^>]*>/i.exec(s);
  if (!m) throw new Error('it returned something that isn\'t an SVG drawing');
  if (/\bdata-draft-figure=/.test(m[0])) return s;
  let open = m[0].replace(/\s*\/?>$/, '');
  const add = (k, v) => { if (v != null && v !== '' && !new RegExp('\\s' + k + '=').test(open)) open += ` ${k}="${xml(v)}"`; };
  add('xmlns', 'http://www.w3.org/2000/svg');
  add('data-draft-figure', info.name);
  add('data-draft-label', info.label);
  add('data-draft-fingerprint', info.fingerprint);
  add('role', 'img');
  add('aria-label', info.alt);
  const selfClosing = /\/>$/.test(m[0]);
  const meta = { 'draft-figure': 1, renderer: info.name, label: info.label || null, fingerprint: info.fingerprint || null, tag: info.tag || null, params: info.params || {} };
  const inner = (info.alt ? `<title>${xml(info.alt)}</title>` : '') + `<metadata>${xml(JSON.stringify(meta))}</metadata>`;
  const before = s.slice(0, m.index), after = s.slice(m.index + m[0].length);
  return selfClosing ? `${before}${open}>${inner}</svg>${after}` : `${before}${open}>${inner}${after}`;
}

/**
 * Read the record stampSVG left in a drawing: { renderer, label, fingerprint, tag, params }, or null.
 * @param {string} svg
 */
export function readStamp(svg) {
  const m = /<metadata>([\s\S]*?)<\/metadata>/.exec(String(svg ?? ''));
  if (!m) return null;
  try {
    const j = JSON.parse(m[1].replace(/&(lt|gt|quot|amp);/g, (x, k) => ({ lt: '<', gt: '>', quot: '"', amp: '&' }[k])));
    return j && j['draft-figure'] ? j : null;
  } catch { return null; }
}

const savedBroken = k => `the saved figure isn't available${k.why ? `: ${k.why}` : ''}`;

/**
 * Static drawings of every js figure in a text, for servers, builds, exports, and print: each figure's SVG from its
 * renderer's toSVG (or else render, into a detached element, when a `document` is at hand), stamped with what made it
 * (stampSVG). Where a host keeps these files is up to the host; the label (or the figure's place) names each one.
 * @param {string} text  The article's Markdown.
 * @param {object|Map} renderers  name → renderer.
 * @param {{ document?: Document, timeout?: number, width?: number, signal?: AbortSignal, saved?: (f: object) => object }} [options]
 *   `saved({ name, label, tag, renderer })` → what the app kept (askSaved, saved-figures.js): a saved drawing is given as
 *   it is, with `saved: 'saved'` or `'older'`; a broken one is `failed`, and is never drawn live instead.
 * @returns {Promise<Array<{ start: number, end: number, label: string|null, name: string, tag: string,
 *   status: 'ok'|'missing'|'invalid'|'failed', svg: string|null, fingerprint: string|null, params: object,
 *   errors: object[], warnings: object[] }>>}
 */
export async function renderStatic(text, renderers, options = {}) {
  const all = resolveRenderers(renderers);
  const doc = options.document || globalThis.document || null;
  const out = [];
  for (const f of findJsFigures(text)) {
    const r = all.get(f.name);
    const base = { start: f.start, end: f.end, label: f.label, name: f.name, tag: f.tag, svg: null, fingerprint: r?.fingerprint ? String(r.fingerprint) : null, params: {}, errors: [], warnings: [] };
    if (!r) { out.push({ ...base, status: 'missing', errors: [{ key: null, code: 'missing-renderer', message: `js:${f.name} isn't registered here` }] }); continue; }
    const p = readParams(f.fig, r), kept = options.saved?.({ name: f.name, label: f.label, tag: f.tag, renderer: r });
    if (kept?.state === 'broken') { out.push({ ...base, status: 'failed', params: p.values, warnings: p.warnings, errors: [{ key: null, code: 'saved-broken', message: savedBroken(kept) }] }); continue; }
    if (kept?.svg) { const stamp = readStamp(kept.svg); out.push({ ...base, status: 'ok', saved: kept.state, svg: kept.svg, fingerprint: stamp?.fingerprint || null, params: stamp?.params || p.values, warnings: p.warnings }); continue; }
    if (p.errors.length) { out.push({ ...base, status: 'invalid', params: p.values, errors: p.errors, warnings: p.warnings }); continue; }
    try {
      let el = null;
      if (typeof r.toSVG !== 'function') {
        if (!doc) throw new Error(`js:${f.name} has no toSVG, and there is no document to draw it in`);
        el = doc.createElement('div');
      }
      const markup = await renderFigure(r, p.values, { el, signal: options.signal, timeout: options.timeout, width: options.width, prefer: 'toSVG', label: f.label, tag: f.tag, theme: { mode: 'light', static: true } });
      const alt = f.fig.options.find(o => o.key === 'alt');
      const svg = stampSVG(markup, { name: f.name, label: f.label, fingerprint: base.fingerprint, tag: f.tag, params: p.values, alt: alt ? alt.value : '' });
      out.push({ ...base, status: 'ok', svg, params: p.values, warnings: p.warnings });
    } catch (e) {
      if (e?.name === 'AbortError') throw e;
      out.push({ ...base, status: 'failed', params: p.values, warnings: p.warnings, errors: [{ key: null, code: 'failed', message: `js:${f.name} couldn't draw: ${e.message}` }] });
    }
  }
  return out;
}

/**
 * A key for one drawing: the renderer, its fingerprint, the typed values, the theme's mode, and the figure's label (a
 * renderer is told it). Its tag isn't in the key: a new caption alone doesn't draw it again. The same key, the same
 * drawing (renderers are expected to be deterministic: a seed is a parameter like any other).
 */
export function drawingKey(name, renderer, values, mode = 'light', label = null) {
  const sorted = Object.keys(values).sort().map(k => [k, Object.is(values[k], -0) ? '-0' : values[k]]);
  return JSON.stringify([name, renderer?.fingerprint ? String(renderer.fingerprint) : '', mode, sorted, ...(label ? [label] : [])]);
}
