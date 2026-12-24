// Code spans in linear time (src/editor/code.js, found by cms.inator): the same results as the quadratic matcher it
// replaced, which is kept here as the reference, on seeded random texts; and adversarial shapes stay fast.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { codeRanges, fenceRanges } from '../src/editor/code.js';
import { numberDocument } from '../src/editor/numbering.js';

// The matcher as it was in #100: for each run, look ahead for the next run of the length it needs.
const backslashesBefore = (s, i) => { let n = 0; while (i - n - 1 >= 0 && s[i - n - 1] === '\\') n++; return n; };
function spansInOld(s, offset, out) {
  for (const para of s.split(/(\n[ \t]*\n)/)) {
    const runs = [...para.matchAll(/`+/g)].map(m => [m.index, m[0].length]);
    for (let i = 0; i < runs.length; i++) {
      let [at, n] = runs[i];
      if (backslashesBefore(para, at) % 2) { at++; n--; }
      if (!n) continue;
      let j = i + 1;
      while (j < runs.length && runs[j][1] !== n) j++;
      if (j < runs.length) { out.push([offset + at, offset + runs[j][0] + n]); i = j; }
    }
    offset += para.length;
  }
}
function codeRangesOld(text) {
  const s = String(text ?? ''), out = [];
  let at = 0;
  for (const [a, z] of fenceRanges(s)) { spansInOld(s.slice(at, a), at, out); out.push([a, z]); at = z; }
  spansInOld(s.slice(at), at, out);
  return out;
}

// A small seeded generator (mulberry32), so a failure can be reproduced.
function rng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const PIECES = ['`', '``', '```', '````', '\\', '\\\\', '\\`', '\\``', '\n', '\n\n', '\n \t\n', 'a', 'b c', ' ', '\t',
  '\n```\n', '\n~~~\n', '\n````js\n', '\n   ```\n', '\n> ```\n', '\n- ```\n', '> ', '- ', '~', '$x$'];

test('code spans: identical to the old matcher on 20,000 seeded random texts', () => {
  const r = rng(20261224);
  for (let k = 0; k < 20000; k++) {
    const len = 1 + Math.floor(r() * 40);
    let s = '';
    for (let i = 0; i < len; i++) s += PIECES[Math.floor(r() * PIECES.length)];
    assert.deepEqual(codeRanges(s), codeRangesOld(s), `text #${k}: ${JSON.stringify(s)}`);
  }
});

test('code spans: identical on hand-picked cases', () => {
  for (const s of ['`a`', '``a`b``', '\\`a`', '\\``a`', '\\\\`a`', '`a\\`', '``` a ```', '`a\n\nb`', '`a\nb`',
    '\\``a'.repeat(5), '`` ` ``', '`a``b`', '```\ncode\n```\n`x`', '`', '\\`', '']) {
    assert.deepEqual(codeRanges(s), codeRangesOld(s), JSON.stringify(s));
  }
});

const timed = f => { const a = performance.now(); f(); return performance.now() - a; };
const SHAPES = {
  'escaped runs (\\``a)': '\\``a'.repeat(50000),
  'runs that never close (``a`)': '``a`'.repeat(50000),
  'rising runs (`, ``, ```, …)': Array.from({ length: 632 }, (_, i) => '`'.repeat(i + 1) + 'a').join('').slice(0, 200000),
  'escaped rising runs': Array.from({ length: 632 }, (_, i) => '\\' + '`'.repeat(i + 1) + 'a').join('').slice(0, 200000),
  'one backtick then many doubles': '`' + '``a'.repeat(66666),
  'backslash runs before backticks': ('\\'.repeat(9) + '`').repeat(20000),
  'single backticks across lines': '`\n'.repeat(100000),
  'block-quote markers': '>'.repeat(200000),
  'list markers': '- '.repeat(100000),
};

test('code spans: adversarial shapes of 200,000 characters take well under 50 ms', () => {
  for (const [name, s] of Object.entries(SHAPES)) {
    codeRanges(s);   // warm up
    const ms = Math.min(timed(() => codeRanges(s)), timed(() => codeRanges(s)));
    assert.ok(ms < 50, `${name}: ${ms.toFixed(1)} ms`);
  }
});

test('code spans: numberDocument on escaped runs no longer slows with size', () => {
  const s = '\\``a'.repeat(50000);
  numberDocument(s);
  assert.ok(timed(() => numberDocument(s)) < 200, 'numberDocument on 200,000 characters of \\``a');
});
