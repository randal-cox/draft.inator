// Merging and comparing versions of prose (src/editor/merge.js; docs/merging.md): clean merges, conflicts, moves,
// atoms that are never cut, round-trip properties, resolve, and the two-way comparison.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { merge3, resolve, revert, compare, checkAudience, splitUnits, tokenize, sentencesOf, alignUnits } from '../src/editor/merge.js';
import { compareVersions, countWords, wordDelta } from '../src/editor/versions.js';

const P = (...paras) => paras.join('\n\n') + '\n';
const kinds = r => r.conflicts.map(c => c.kind);
// The text each side of every conflict would give (the merge view's three choices), for asserting on.
const resolved = (r, choice) => resolve(r, Object.fromEntries(r.conflicts.map(c => [c.id, choice]))).text;

const base = P(
  'The first paragraph sets the scene. It has two sentences.',
  'The second paragraph explains the method. Samples were taken weekly. The results follow.',
  'The third paragraph discusses limits.',
  'The fourth paragraph concludes.'
);

// ---------- Clean merges ----------

test('edits in different paragraphs merge on their own', () => {
  const mine = base.replace('sets the scene', 'sets the whole scene');
  const theirs = base.replace('discusses limits', 'discusses its limits');
  const r = merge3(base, mine, theirs);
  assert.equal(r.clean, true);
  assert.equal(r.text, base.replace('sets the scene', 'sets the whole scene').replace('discusses limits', 'discusses its limits'));
});

test('edits in different sentences of one paragraph merge on their own', () => {
  const mine = base.replace('Samples were taken weekly.', 'Samples were taken every week.');
  const theirs = base.replace('The results follow.', 'The results follow below.');
  const r = merge3(base, mine, theirs);
  assert.equal(r.clean, true, JSON.stringify(r.conflicts));
  assert.match(r.text, /Samples were taken every week\. The results follow below\./);
});

test('identical edits on both sides merge as one', () => {
  const both = base.replace('explains the method', 'describes the method');
  const r = merge3(base, both, both);
  assert.equal(r.clean, true);
  assert.equal(r.text, both);
  // Identical edits made among other, different ones in the same sentence still agree where they agree.
  const m2 = base.replace('The fourth paragraph concludes.', 'The fourth paragraph concludes, briefly.');
  const t2 = base.replace('The fourth paragraph concludes.', 'The fourth paragraph concludes, briefly.').replace('sets the scene', 'sets a scene');
  const r2 = merge3(base, m2, t2);
  assert.equal(r2.clean, true);
  assert.equal(r2.text, t2);
});

test("one side reflows a paragraph's line breaks while the other edits a word", () => {
  const b = P('Line one of a long paragraph that someone wrapped at a narrow width. The second sentence carries on here and ends.');
  const reflowed = P('Line one of a long paragraph\nthat someone wrapped at a narrow\nwidth. The second sentence carries\non here and ends.');
  const edited = P('Line one of a long paragraph that someone wrapped at a narrow width. The second sentence carries on there and ends.');
  for (const [m, t] of [[reflowed, edited], [edited, reflowed]]) {
    const r = merge3(b, m, t);
    assert.equal(r.clean, true);
    assert.equal(r.text, P('Line one of a long paragraph\nthat someone wrapped at a narrow\nwidth. The second sentence carries\non there and ends.'));
  }
});

test('one side adds a paragraph while the other edits elsewhere; deletions of untouched paragraphs merge', () => {
  const mine = base.replace('The third paragraph discusses limits.\n\n', 'The third paragraph discusses limits.\n\nA new paragraph from me.\n\n');
  const theirs = base.replace('The first paragraph sets the scene. It has two sentences.\n\n', '');
  const r = merge3(base, mine, theirs);
  assert.equal(r.clean, true);
  assert.equal(r.text, P('The second paragraph explains the method. Samples were taken weekly. The results follow.', 'The third paragraph discusses limits.', 'A new paragraph from me.', 'The fourth paragraph concludes.'));
});

test('both add the same new paragraph in the same place: once', () => {
  const add = base.replace('The fourth', 'An agreed addition.\n\nThe fourth');
  const r = merge3(base, add, add.replace('sets the scene', 'sets the stage'));
  assert.equal(r.clean, true);
  assert.equal((r.text.match(/An agreed addition/g) || []).length, 1);
  assert.match(r.text, /sets the stage/);
});

// ---------- Conflicts ----------

test('the same sentence edited differently is a conflict, with exact ranges and three choices', () => {
  const mine = base.replace('Samples were taken weekly.', 'Samples were taken daily.');
  const theirs = base.replace('Samples were taken weekly.', 'Samples were collected weekly.');
  const r = merge3(base, mine, theirs);
  assert.equal(r.clean, false);
  assert.deepEqual(kinds(r), ['edit']);
  const c = r.conflicts[0], reg = c.regions[0];
  assert.equal(r.text, mine);   // mine is kept until a person decides
  assert.equal(r.text.slice(reg.start, reg.end), reg.text.mine);
  assert.match(c.mine, /taken daily/);
  assert.match(c.theirs, /collected weekly/);
  assert.match(c.base, /taken weekly/);
  // Only that sentence is in conflict: the rest of the paragraph is outside the range.
  assert.doesNotMatch(c.mine, /method|results/);
  assert.equal(resolved(r, 'theirs'), theirs);
  assert.equal(resolved(r, 'mine'), mine);
  assert.equal(resolved(r, 'base'), base);
});

test("in word mode, edits to different words of one sentence merge; the same word doesn't", () => {
  const mine = base.replace('Samples were taken weekly.', 'Samples were taken daily.');
  const theirs = base.replace('Samples were taken weekly.', 'Blood samples were taken weekly.');
  assert.equal(merge3(base, mine, theirs).clean, false);
  const r = merge3(base, mine, theirs, { within: 'word' });
  assert.equal(r.clean, true);
  assert.match(r.text, /Blood samples were taken daily\./);
  const r2 = merge3(base, mine, base.replace('taken weekly', 'taken monthly'), { within: 'word' });
  assert.deepEqual(kinds(r2), ['edit']);
});

test('one side deletes a paragraph the other edited: a conflict, never a silent loss', () => {
  const mine = base.replace('The third paragraph discusses limits.\n\n', '');
  const theirs = base.replace('discusses limits', 'discusses three limits');
  for (const [m, t, kept] of [[mine, theirs, 'theirs'], [theirs, mine, 'mine']]) {
    const r = merge3(base, m, t);
    assert.deepEqual(kinds(r), ['delete-edit']);
    const c = r.conflicts[0];
    assert.equal(c.deletedBy, kept === 'theirs' ? 'mine' : 'theirs');
    assert.match(c[kept], /three limits/);
    assert.equal(resolved(r, kept), theirs);
    assert.equal(resolved(r, kept === 'theirs' ? 'mine' : 'theirs'), mine);
  }
  // Deleting a paragraph the other side left alone (or only reflowed) is clean.
  const r = merge3(base, mine, base.replace('The third paragraph discusses limits.', 'The third paragraph\ndiscusses limits.'));
  assert.equal(r.clean, true);
  assert.equal(r.text, mine);
});

test('marker options changed differently on each side: a conflict over the whole marker', () => {
  const b = P('As shown before {cite smith2020 | page:94} the effect holds. Another sentence.');
  const m = P('As shown before {cite smith2020 | page:95} the effect holds. Another sentence.');
  const t = P('As shown before {cite smith2020 | page:94 | cue:"see"} the effect holds. Another sentence.');
  for (const within of ['sentence', 'word']) {
    const r = merge3(b, m, t, { within });
    assert.deepEqual(kinds(r), ['edit'], within);
    assert.equal(resolved(r, 'theirs'), t);
    assert.equal(resolved(r, 'mine'), m);
  }
  // Changed on one side only: clean, whole.
  const r = merge3(b, m, b.replace('Another sentence.', 'Another sentence, longer.'));
  assert.equal(r.clean, true);
  assert.equal(r.text, P('As shown before {cite smith2020 | page:95} the effect holds. Another sentence, longer.'));
});

test('both add different paragraphs at the same place: a conflict with mine, theirs, and both', () => {
  const mine = base.replace('The fourth', 'Mine is new here.\n\nThe fourth');
  const theirs = base.replace('The fourth', 'Theirs is new here.\n\nThe fourth');
  const r = merge3(base, mine, theirs);
  assert.deepEqual(kinds(r), ['insert']);
  assert.equal(r.text, mine);
  assert.equal(resolved(r, 'theirs'), theirs);
  assert.equal(resolved(r, 'both'), base.replace('The fourth', 'Mine is new here.\n\nTheirs is new here.\n\nThe fourth'));
  assert.equal(resolved(r, 'base'), base);
});

test('resolve: own wording, undecided conflicts keep their (moved) ranges, and sources mark the choice', () => {
  const mine = base.replace('sets the scene', 'sets the stage').replace('Samples were taken weekly.', 'Samples were taken daily.');
  const theirs = base.replace('sets the scene', 'paints the scene').replace('Samples were taken weekly.', 'Samples were collected weekly.');
  const r = merge3(base, mine, theirs);
  assert.equal(r.conflicts.length, 2);
  const first = r.conflicts[0].id, second = r.conflicts[1];
  const half = resolve(r, { [first]: { text: 'The first paragraph describes the scene. ' } });
  assert.equal(half.conflicts.length, 1);
  assert.equal(half.conflicts[0].id, second.id);
  const reg = half.conflicts[0].regions[0];
  assert.equal(half.text.slice(reg.start, reg.end), reg.text.mine);
  assert.match(half.text, /^The first paragraph describes the scene\. It has two sentences\./);
  assert.ok(half.sources.some(s => s.from === 'chosen'));
  const done = resolve(half, { [second.id]: 'theirs' });
  assert.equal(done.clean, true);
  assert.match(done.text, /Samples were collected weekly\./);
});

// ---------- Moves ----------

test('a paragraph moved by one side and edited by the other: moved and edited', () => {
  const moved = P(
    'The first paragraph sets the scene. It has two sentences.',
    'The third paragraph discusses limits.',
    'The second paragraph explains the method. Samples were taken weekly. The results follow.',
    'The fourth paragraph concludes.'
  );
  const edited = base.replace('Samples were taken weekly.', 'Samples were taken every Monday.');
  for (const [m, t] of [[moved, edited], [edited, moved]]) {
    const r = merge3(base, m, t);
    assert.equal(r.clean, true, JSON.stringify(r.conflicts));
    assert.equal(r.text, moved.replace('Samples were taken weekly.', 'Samples were taken every Monday.'));
  }
});

test('a paragraph moved to the end keeps paragraphs apart and the ending as it was', () => {
  const b = 'Alpha one here.\n\nBeta two here.\n\nGamma three here.';
  const m = 'Beta two here.\n\nGamma three here.\n\nAlpha one here.';
  const t = 'Alpha one here.\n\nBeta two here, edited.\n\nGamma three here.';
  const r = merge3(b, m, t);
  assert.equal(r.clean, true);
  assert.equal(r.text, 'Beta two here, edited.\n\nGamma three here.\n\nAlpha one here.');
});

test('a paragraph moved and edited by the same side is still found', () => {
  const b = P('Intro words that stay.', 'A paragraph with plenty of distinctive words about sampling frogs.', 'Middle words that stay.', 'Closing words that stay.');
  const m = P('Intro words that stay.', 'Middle words that stay.', 'Closing words that stay.', 'A paragraph with plenty of distinctive words about sampling many frogs.');
  const t = b.replace('Closing words', 'Final words');
  const r = merge3(b, m, t);
  assert.equal(r.clean, true, JSON.stringify(r.conflicts));
  assert.equal(r.text, m.replace('Closing words', 'Final words'));
});

test('both moved the same paragraph to different places: a conflict, the paragraph never doubled silently', () => {
  const b = P('One para here.', 'Two para here.', 'Three para here.', 'Four para here.');
  const m = P('Two para here.', 'One para here.', 'Three para here.', 'Four para here.');
  const t = P('Two para here.', 'Three para here.', 'Four para here.', 'One para here.');
  const r = merge3(b, m, t);
  assert.deepEqual(kinds(r), ['move']);
  assert.equal(r.conflicts[0].regions.length, 2);
  assert.equal((r.text.match(/One para/g) || []).length, 1);
  assert.equal(resolved(r, 'mine'), m);
  assert.equal(resolved(r, 'theirs'), t);
});

test('the same new paragraph added by both sides in different places: a conflict, not two copies', () => {
  const b = P('One para here.', 'Two para here.');
  const m = P('One para here.', 'Two para here.', 'Same new words.');
  const t = P('Same new words.', 'One para here.', 'Two para here.');
  const r = merge3(b, m, t);
  assert.deepEqual(kinds(r), ['move']);
  assert.equal(r.conflicts[0].added, true);
  assert.equal(resolved(r, 'mine'), m);
  assert.equal(resolved(r, 'theirs'), t);
});

test('moved by one side, deleted by the other: a conflict', () => {
  const b = P('One para here.', 'Two para here.', 'Three para here.');
  const m = P('Two para here.', 'Three para here.', 'One para here.');
  const t = P('Two para here.', 'Three para here.');
  const r = merge3(b, m, t);
  assert.deepEqual(kinds(r), ['delete-edit']);
  assert.equal(r.conflicts[0].moved, true);
  assert.equal(resolved(r, 'theirs'), t);
  assert.equal(resolved(r, 'mine'), m);
});

// ---------- Atoms ----------

test('tokenize keeps markers, maths, code, footnotes, links, tags, and URLs whole', () => {
  const t = tokenize('See {cite smith2020 | page:94 | cue:"a {b}"} and $x^2 + y$ with `a b` [^n1] [a link](https://x.org/a b) <em>hi</em> https://x.org/p?q=1. {ref eq:n}').map(x => x.text);
  for (const atom of ['{cite smith2020 | page:94 | cue:"a {b}"}', '$x^2 + y$', '`a b`', '[^n1]', '<em>', '</em>', 'https://x.org/p?q=1', '{ref eq:n}']) assert.ok(t.includes(atom), atom + ' in ' + JSON.stringify(t));
  const blocks = tokenize('Text before.\n{figure img/a.png | width:half | caption:"A {cite b}"}\n{break page}\n$$\na = b\n$$ {#eq:a}\nafter.').filter(x => x.kind === 'block').map(x => x.text);
  assert.deepEqual(blocks, ['{figure img/a.png | width:half | caption:"A {cite b}"}', '{break page}', '$$\na = b\n$$ {#eq:a}']);
  assert.equal(tokenize('[^1]: A note.')[0].text, '[^1]:');
});

test('paragraphs: blank lines inside code, tables, and front matter do not split; indented continuations stay', () => {
  const text = '---\ntitle: x\n\nnote: y\n---\n\nIntro.\n\n```\ncode\n\nmore code\n```\n\n{table title:"T"}\n| a | b |\n| - | - |\n\n| 1 | 2 |\n{/table}\n\n[^1]: A note.\n\n    Its second paragraph.\n\nEnd.\n';
  const s = splitUnits(text);
  assert.deepEqual(s.units.map(u => u.content.split('\n')[0]), ['---', 'Intro.', '```', '{table title:"T"}', '[^1]: A note.', 'End.']);
  assert.equal(s.prefix + s.units.map(u => u.content + (u.sep ?? '')).join('') + s.trailing, text);
  assert.equal(s.units[0].whole, true);
});

test('a merge never cuts an atom: every marker in the result is one some side wrote', () => {
  const b = P('Effects were seen {cite a2020 | page:3} in $n = 10$ cases[^1]. They were small.', '{figure f.png | width:half}', '{break page}', 'More text {ref fig:f} here.');
  const m = b.replace('page:3', 'page:4').replace('$n = 10$', '$n = 12$').replace('width:half', 'width:full');
  const t = b.replace('page:3}', 'page:3 | cue:"x"}').replace('[^1]', '[^2]').replace('width:half', 'width:third').replace('{break page}', '{break column}');
  for (const within of ['sentence', 'word']) {
    const r = merge3(b, m, t, { within });
    for (const choice of ['mine', 'theirs', 'both', 'base']) {
      const text = resolved(r, choice);
      for (const re of [/\{[^{}]*\}/g, /\$[^$]+\$/g, /\[\^\w+\]/g]) for (const atom of text.match(re) || []) {
        assert.ok([b, m, t].some(x => x.includes(atom)), `${atom} (${within}, ${choice})`);
      }
    }
  }
});

// ---------- Sentences ----------

test('sentences: abbreviations, initials, and numbers do not end one; capitals after a stop do', () => {
  const toks = tokenize('Dr. Smith saw it, e.g. on p. 94. Then J. Doe left! “Why?” she asked. Fig. 2 shows it.');
  const sent = sentencesOf(toks);
  const groups = [];
  toks.forEach((t, i) => { (groups[sent[i]] ||= []).push(t.text); });
  assert.deepEqual(groups.map(g => g.join('').trim()), ['Dr. Smith saw it, e.g. on p. 94.', 'Then J. Doe left!', '“Why?” she asked.', 'Fig. 2 shows it.']);
});

// ---------- Round-trip properties ----------

// A small deterministic random source, so failures can be replayed.
function rng(seed) { let s = seed >>> 0; return () => ((s = (Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9) >>> 0) / 2 ** 32); }
const WORDS = ['alpha', 'beta', 'gamma', 'delta', 'frog', 'pond', 'water', 'sample', 'weekly', 'result', '{cite x | page:2}', '$a+b$', '[^1]'];
function randomDoc(r) {
  const paras = [];
  for (let p = 0; p < 2 + Math.floor(r() * 5); p++) {
    const sents = [];
    for (let s = 0; s < 1 + Math.floor(r() * 3); s++) {
      const w = Array.from({ length: 3 + Math.floor(r() * 6) }, () => WORDS[Math.floor(r() * WORDS.length)]);
      sents.push(w[0][0].toUpperCase() + w[0].slice(1) + ' ' + w.slice(1).join(r() < 0.2 ? '\n' : ' ') + '.');
    }
    paras.push(sents.join(' '));
  }
  return paras.join('\n\n') + (r() < 0.5 ? '\n' : '');
}
function edit(doc, r) {
  const paras = doc.replace(/\n$/, '').split('\n\n');
  const n = 1 + Math.floor(r() * 3);
  for (let e = 0; e < n; e++) {
    const k = Math.floor(r() * paras.length), what = r();
    if (what < 0.5) { const w = paras[k].split(' '); w[Math.floor(r() * w.length)] = WORDS[Math.floor(r() * WORDS.length)]; paras[k] = w.join(' '); }
    else if (what < 0.65 && paras.length > 1) paras.splice(k, 1);
    else if (what < 0.8) paras.splice(k, 0, 'Inserted ' + WORDS[Math.floor(r() * WORDS.length)] + ' paragraph.');
    else if (what < 0.9 && paras.length > 1) { const [x] = paras.splice(k, 1); paras.splice(Math.floor(r() * (paras.length + 1)), 0, x); }
    else paras[k] = paras[k].replace(/ /g, () => (r() < 0.3 ? '\n' : ' '));
  }
  return paras.join('\n\n') + (doc.endsWith('\n') ? '\n' : '');
}

test('round trip: merge3(b, b, x) === x, merge3(b, x, b) === x, merge3(b, x, x) === x, cleanly', () => {
  const r = rng(20261224);
  for (let n = 0; n < 300; n++) {
    const b = randomDoc(r), x = edit(b, r);
    for (const [m, t] of [[b, x], [x, b], [x, x]]) {
      const out = merge3(b, m, t);
      assert.equal(out.text, x, `case ${n}`);
      assert.equal(out.clean, true, `case ${n}`);
    }
  }
  for (const [b, x] of [['', 'New text.'], ['Old text.', ''], ['', ''], ['\n\n', 'A.\n'], ['A.', 'A.\n\n\n']]) {
    assert.equal(merge3(b, b, x).text, x); assert.equal(merge3(b, x, b).text, x); assert.equal(merge3(b, x, x).text, x);
  }
});

test('random merges: ranges are exact, and a second pass changes nothing', () => {
  const r = rng(7);
  for (let n = 0; n < 300; n++) {
    const b = randomDoc(r), m = edit(b, r), t = edit(b, r);
    const out = merge3(b, m, t);
    const again = merge3(b, out.text, out.text);
    assert.equal(again.text, out.text, `case ${n}`);
    // The ranges are exact: each region holds mine's text for it.
    for (const c of out.conflicts) for (const reg of c.regions) assert.equal(out.text.slice(reg.start, reg.end), reg.text.mine, `case ${n}`);
  }
});

test('a clean merge keeps every word each side added', () => {
  const b = P('Alpha beta gamma. Delta epsilon.', 'Zeta eta theta.', 'Iota kappa.');
  const m = P('Alpha beta gamma mine. Delta epsilon.', 'Zeta eta theta.', 'Iota kappa.', 'Lambda mine new.');
  const t = P('Alpha beta gamma. Delta epsilon theirs.', 'Theirs para.', 'Zeta eta theta.', 'Iota kappa.');
  const r = merge3(b, m, t);
  assert.equal(r.clean, true);
  for (const w of ['mine', 'theirs', 'Lambda', 'Theirs']) assert.match(r.text, new RegExp(w));
  // Sources say who brought each stretch.
  const from = w => r.sources.find(s => r.text.slice(s.start, s.end).includes(w))?.from;
  assert.equal(from('Lambda'), 'mine');
  assert.equal(from('Theirs para'), 'theirs');
  assert.equal(from('Iota'), 'base');
});

test('a merge over the work budget is simplified and says so, never wrong', () => {
  const b = P('One two three four.', 'Five six seven eight.');
  const m = b.replace('two', 'TWO'), t = b.replace('three', 'THREE');
  const r = merge3(b, m, t, { maxWork: 3 });
  assert.equal(r.simplified, true);
  assert.equal(r.clean, false);
  assert.equal(resolved(r, 'theirs'), t);
  assert.equal(merge3(b, b, t, { maxWork: 3 }).text, t);
});

test('alignUnits pairs changed paragraphs in place and moved ones out of place', () => {
  const A = splitUnits(P('Keep me here.', 'Change some of these words please.', 'Move me later.')).units;
  const B = splitUnits(P('Keep me here.', 'Change some of those words please.', 'New one.', 'Move me later.')).units;
  const { aToB } = alignUnits(A, B);
  assert.deepEqual(aToB, [0, 1, 3]);
});

// ---------- Comparing two versions ----------

test('compare: any two versions, with ranges in both, markers shown whole', () => {
  const a = P('Effects {cite a | page:3} were small.', 'Old paragraph goes.', 'Stays the same.');
  const b = P('Stays the same.', 'Effects {cite a | page:4} were tiny.', 'A new one.');
  const r = compare(a, b);
  const types = r.blocks.map(x => x.type);
  assert.ok(types.includes('moved') || types.includes('moved-from'), types.join());
  assert.ok(types.includes('del') && types.includes('ins'), types.join());
  const changed = r.blocks.find(x => x.parts);
  const dels = changed.parts.filter(p => p.type === 'del').map(p => p.text);
  assert.ok(dels.includes('{cite a | page:3}'), JSON.stringify(changed.parts));
  for (const p of changed.parts) {
    if (p.a) assert.equal(a.slice(...p.a), p.text);
    if (p.b) assert.equal(b.slice(...p.b), p.text);
  }
  for (const x of r.blocks) { if (x.a && !x.parts) assert.equal(a.slice(...x.a), x.text ?? a.slice(...x.a)); if (x.b && x.type === 'ins') assert.equal(b.slice(...x.b), x.text); }
  assert.equal(compare(a, a).identical, true);
});

test('compare agrees with the Versions panel on words added and removed for plain prose', () => {
  const a = 'The quick brown fox jumps over the dog.\n\nSecond.', b = 'The slow brown fox leaps over the lazy dog.\n\nSecond.';
  const r = compare(a, b), v = compareVersions(a, b);
  assert.equal(r.added, v.added);
  assert.equal(r.removed, v.removed);
});

// ---------- Audience zones (cms.inator's review) ----------

// A tiny parser of cms.inator's three marker lines, as a host would supply it: {only <group>} opens a part for that
// group, {otherwise} turns it to everyone else, {end only} closes it. Marker lines are structure; broken structure is
// reported as a problem, not guessed at.
function testZones(text) {
  const out = [];
  let at = 0, open = null;   // { zone, from, words, marker }
  const close = (end) => {
    if (!open.words) out.push({ start: open.marker[0], end, problem: 'empty' });
    out.push({ start: open.from, end: open.end ?? end, zone: open.zone });
  };
  for (const line of text.split('\n')) {
    const s = at, e = at + line.length, t = line.trim();
    let m;
    if ((m = /^\{only ([^}]+)\}$/.exec(t))) {
      if (open) { out.push({ start: s, end: e, problem: 'nested' }); }
      else open = { zone: m[1], from: e, words: false, marker: [s, e] };
      out.push({ start: s, end: e, marker: true });
    } else if (t === '{otherwise}') {
      out.push({ start: s, end: e, marker: true });
      if (!open) out.push({ start: s, end: e, problem: 'unmatched' });
      else { open.end = s; close(s); open = { zone: 'not ' + open.zone, from: e, words: true, marker: [s, e] }; }
    } else if (t === '{end only}') {
      out.push({ start: s, end: e, marker: true });
      if (!open) out.push({ start: s, end: e, problem: 'unmatched' });
      else { open.end = s; close(s); open = null; }
    } else if (open && t) open.words = true;
    at = e + 1;
  }
  if (open) { out.push({ start: open.marker[0], end: open.marker[1], problem: 'unclosed' }); out.push({ start: open.from, end: text.length, zone: open.zone }); }
  return out;
}
const Z = { zones: testZones };
const A_ = 'A paragraph everyone reads.', G_ = 'G paragraph for members only.', X_ = 'X another members paragraph.', Z_ = 'Z closing paragraph for all.';
const S_ = 'S a secret sentence.';
const OPEN = '{only members}', END = '{end only}';
const hasAudience = r => r.conflicts.some(c => c.kind === 'audience');
// No choice a person didn't make: the merged text, as held, never has S where everyone reads it unless it is in conflict.
const secretSafe = (r) => {
  const zones = testZones(r.text).filter(z => z.zone === 'members');
  const at = r.text.indexOf('S a secret');
  if (at < 0) return true;
  return zones.some(z => at >= z.start && at < z.end) || r.conflicts.some(c => c.regions.some(g => at >= g.start && at < g.end));
};

test('the parser for these tests: zones, markers, and problems', () => {
  const t = P(A_, OPEN, G_, END, Z_);
  const zs = testZones(t);
  const members = zs.find(z => z.zone === 'members');
  assert.match(t.slice(members.start, members.end), /G paragraph/);
  assert.doesNotMatch(t.slice(members.start, members.end), /A paragraph|Z closing/);
  assert.deepEqual(testZones(P(A_, END)).filter(z => z.problem).map(z => z.problem), ['unmatched']);
  assert.deepEqual(testZones(P(OPEN, END)).filter(z => z.problem).map(z => z.problem), ['empty']);
});

test('audience (a): mine adds S to G; theirs moves G out to the public text', () => {
  const base = P(A_, OPEN, G_, X_, END, Z_);
  const mine = P(A_, OPEN, G_ + ' ' + S_, X_, END, Z_);
  const theirs = P(A_, G_, OPEN, X_, END, Z_);
  assert.equal(merge3(base, mine, theirs).clean, true);   // without zones, a clean merge (the leak cms.inator found)
  const r = merge3(base, mine, theirs, Z);
  assert.equal(r.clean, false);
  assert.ok(hasAudience(r), JSON.stringify(r.conflicts));
  const c = r.conflicts.find(x => x.kind === 'audience');
  assert.deepEqual(c.zones.mine, ['members']);
  assert.deepEqual(c.zones.merged, [null]);
  assert.ok(secretSafe(r));
  // Every choice is a person's: theirs is G without S, where theirs put it.
  assert.equal(resolve(r, { [c.id]: 'theirs' }).text, theirs);
});

test('audience (b): mine adds S to G; theirs removes the two markers', () => {
  const base = P(A_, OPEN, G_, X_, END, Z_);
  const mine = P(A_, OPEN, G_ + ' ' + S_, X_, END, Z_);
  const theirs = P(A_, G_, X_, Z_);
  assert.equal(merge3(base, mine, theirs).clean, true);
  const r = merge3(base, mine, theirs, Z);
  assert.ok(hasAudience(r), JSON.stringify(r.conflicts));
  assert.equal(r.clean, false);
  assert.ok(secretSafe(r));
  // The same with the markers as lines inside one paragraph (no blank lines round them).
  const lines = (...l) => l.join('\n') + '\n';
  const r2 = merge3(lines(A_, OPEN, G_, END, Z_), lines(A_, OPEN, G_ + ' ' + S_, END, Z_), lines(A_, G_, Z_), Z);
  assert.ok(hasAudience(r2), JSON.stringify(r2));
});

test('audience (c): mine adds S as its own paragraph inside the part; theirs removes the markers', () => {
  const base = P(A_, OPEN, G_, X_, END, Z_);
  const mine = P(A_, OPEN, G_, S_, X_, END, Z_);
  const theirs = P(A_, G_, X_, Z_);
  assert.equal(merge3(base, mine, theirs).clean, true);
  const r = merge3(base, mine, theirs, Z);
  assert.ok(hasAudience(r), JSON.stringify(r.conflicts));
  assert.ok(secretSafe(r));
  const c = r.conflicts.find(x => x.kind === 'audience' && /S a secret/.test(x.mine));
  assert.ok(c);
  assert.equal(resolve(r, { [c.id]: 'theirs' }).text.includes('S a secret'), false);
});

test('audience (d): no markers; mine puts markers round G; theirs moves G to the top', () => {
  const base = P(A_, Z_, G_);
  const mine = P(A_, Z_, OPEN, G_, END);
  const theirs = P(G_, A_, Z_);
  assert.equal(merge3(base, mine, theirs).clean, true);
  const r = merge3(base, mine, theirs, Z);
  assert.ok(hasAudience(r), JSON.stringify(r.conflicts));
  assert.equal(r.clean, false);
  // The markers left wrapped round nothing are flagged, not guessed at.
  assert.ok(r.conflicts.some(c => c.problem === 'empty' || c.problems?.includes('empty') || /G paragraph/.test(c.mine)));
});

test('audience (e): mine deletes the part, markers and all; theirs adds S inside it', () => {
  const base = P(A_, OPEN, G_, X_, END, Z_);
  const mine = P(A_, Z_);
  const theirs = P(A_, OPEN, G_, S_, X_, END, Z_);
  assert.equal(merge3(base, mine, theirs).clean, true);
  const r = merge3(base, mine, theirs, Z);
  assert.ok(hasAudience(r), JSON.stringify(r.conflicts));
  assert.ok(secretSafe(r));
  const c = r.conflicts.find(x => x.kind === 'audience');
  assert.deepEqual(c.zones.theirs, ['members']);
  assert.equal(r.text, mine);   // mine held until a person decides
});

test('audience: both sides wrapping the same paragraph for different groups still asks', () => {
  const base = P(A_, G_, Z_);
  const mine = P(A_, OPEN, G_, END, Z_);
  const theirs = P(A_, '{only staff}', G_, END, Z_);
  const r = merge3(base, mine, theirs, Z);
  assert.equal(r.clean, false);
  assert.ok(r.conflicts.length);
  // And the same wrapping on both sides merges once, cleanly.
  const same = merge3(base, mine, mine, Z);
  assert.equal(same.clean, true);
  assert.equal(same.text, mine);
});

test('audience: zones change nothing when words keep their audience', () => {
  const base = P(A_, OPEN, G_, X_, END, Z_);
  const mine = base.replace('G paragraph', 'G paragraph, edited,');
  const theirs = base.replace('Z closing', 'Z final closing').replace('A paragraph', 'A first paragraph');
  const r = merge3(base, mine, theirs, Z);
  assert.equal(r.clean, true, JSON.stringify(r.conflicts));
  assert.deepEqual(r, merge3(base, mine, theirs));
  // Round trips stay exact with zones on.
  for (const x of [mine, theirs, P(A_, Z_), P(A_, G_, Z_)]) {
    for (const [m, t] of [[base, x], [x, base], [x, x]]) {
      const out = merge3(base, m, t, Z);
      assert.equal(out.text, x);
      assert.equal(out.clean, true);
    }
  }
});

test('audience: marker structure the merge broke is flagged, not guessed at', () => {
  // Mine takes the part away (markers removed, G for everyone); theirs adds an {otherwise} and Y inside it. Merged on
  // words alone, the {otherwise} would be left with no part to belong to.
  const base = P(A_, OPEN, G_, END, Z_);
  const mine = P(A_, G_, Z_);
  const theirs = P(A_, OPEN, G_, '{otherwise}', 'Y for everyone else.', END, Z_);
  assert.equal(merge3(base, mine, theirs).clean, true);
  const r = merge3(base, mine, theirs, Z);
  assert.equal(r.clean, false);
  // Merged on words, the {otherwise} is orphaned: the audience is unclear, so every paragraph either side changed is
  // asked about, and the held text (mine at each) has no orphan left.
  const orphan = r.conflicts.find(c => c.kind === 'audience' && c.theirs.trim() === '{otherwise}');
  assert.ok(orphan, JSON.stringify(r.conflicts));
  assert.deepEqual(orphan.unclear, ['merged']);
  assert.ok(r.conflicts.some(c => c.kind === 'audience' && /Y for everyone/.test(c.theirs)));
  assert.equal(r.text, mine);
  // Answering "theirs" to the orphan alone puts it back, and checkAudience says so before Accept.
  const back = resolve(r, { [orphan.id]: 'theirs' }).text;
  const check = checkAudience(base, mine, theirs, back, Z);
  assert.equal(check.ok, false);
  assert.ok(check.changes.some(c => c.why === 'problem' && c.problem === 'unmatched'), JSON.stringify(check));
  // A problem one of the versions already had still makes that whole text's audience unclear: every stretch either
  // side wrote or changed asks (cms.inator: a clean merge here could leave words public).
  const broken = P(A_, END, Z_);
  const b2 = merge3(broken, broken.replace('Z closing', 'Z final'), broken.replace('A paragraph', 'A first paragraph'), Z);
  assert.equal(b2.clean, false);
  assert.deepEqual(kinds(b2), ['audience', 'audience']);
  assert.deepEqual(b2.conflicts[0].unclear, ['base', 'mine', 'theirs', 'merged']);
  // Unchanged by both, it stays as it is, cleanly.
  assert.equal(merge3(broken, broken, broken, Z).clean, true);
});

test('undoing one version’s changes uses the zones too', () => {
  // V had G for everyone; W put it in the members part; since then S was added to G. Undoing W would publish S.
  const V = P(A_, G_, Z_), W = P(A_, OPEN, G_, END, Z_), current = P(A_, OPEN, G_ + ' ' + S_, END, Z_);
  assert.equal(revert(V, W, current).clean, true);
  const r = revert(V, W, current, Z);
  assert.ok(hasAudience(r), JSON.stringify(r.conflicts));
  assert.equal(revert(V, W, W, Z).text, V);   // nothing since: a clean undo
});

test('audience: random merges with zones on keep ranges exact; with no markers in sight, nothing changes', () => {
  const r = rng(1224);
  for (let n = 0; n < 200; n++) {
    let b = randomDoc(r);
    const plain = merge3(b, edit(b, r), edit(b, r));
    const withMarkers = n % 2 === 0;
    if (withMarkers) { const paras = b.replace(/\n$/, '').split('\n\n'); paras.splice(1, 0, OPEN); paras.splice(Math.min(paras.length, 3), 0, END); b = paras.join('\n\n') + '\n'; }
    const m = edit(b, r), t = edit(b, r);
    const out = merge3(b, m, t, Z);
    for (const c of out.conflicts) for (const reg of c.regions) assert.equal(out.text.slice(reg.start, reg.end), reg.text.mine, `case ${n}`);
    if (!withMarkers) assert.deepEqual(merge3(b, m, t, Z), merge3(b, m, t), `case ${n}`);
    assert.ok(plain);
  }
});

// ---------- Audience after cms.inator's second review ----------

test('audience: a choice held in one conflict can change who reads paragraphs outside it, and is caught', () => {
  // cms.inator's case: no blank line between a marker and its first paragraph. Mine edits P; theirs changes the
  // marker line to {only members, editors}, moves Q into the {otherwise} part, and adds S to R there. The first
  // paragraph is a conflict holding mine, so the line reads {only editors} again: S, written for people who are
  // neither members nor editors, and Q would reach members, unmarked, unless the check runs on the held text.
  const base = P('{only editors}\nP for editors. Second sentence.', 'Q for editors.', '{otherwise}\nR for the rest.', '{end only}\nZ closing.');
  const mine = P('{only editors}\nP for editors. Second sentence, edited.', 'Q for editors.', '{otherwise}\nR for the rest.', '{end only}\nZ closing.');
  const theirs = P('{only members, editors}\nP for editors. Second sentence.', '{otherwise}\nR for the rest. S new sentence.', 'Q for editors.', '{end only}\nZ closing.');
  const r = merge3(base, mine, theirs, Z);
  assert.equal(r.clean, false);
  const first = r.conflicts.find(c => /P for editors/.test(c.mine));
  assert.ok(first && first.kind === 'audience', JSON.stringify(r.conflicts));
  assert.match(r.text, /^\{only editors\}\n/);   // mine held
  const inConflict = at => r.conflicts.some(c => c.regions.some(g => at >= g.start && at < g.end));
  // S is not in the held text at all, or only inside a conflict; so is Q, which theirs moved.
  const s = r.text.indexOf('S new sentence');
  assert.ok(s < 0 || inConflict(s), r.text);
  assert.ok(inConflict(r.text.indexOf('Q for editors')), JSON.stringify(r.conflicts));
  assert.ok(r.conflicts.some(c => /S new sentence/.test(c.theirs)), JSON.stringify(r.conflicts));
  // The held text passes the word-by-word check wherever no conflict stands.
  for (const ch of checkAudience(base, mine, theirs, r.text, Z).changes) {
    assert.ok(r.conflicts.some(c => c.regions.some(g => ch.start < g.end && ch.end > g.start)), JSON.stringify(ch));
  }
});

test('checkAudience: what a final text changes, with each zone; the person’s own words are theirs to place', () => {
  const base = P(A_, OPEN, G_, END, Z_);
  const mine = P(A_, OPEN, G_ + ' ' + S_, END, Z_);
  const theirs = P(A_, G_, Z_);
  // Theirs alone, entire, is what theirs meant. Mine entire keeps G for members, where theirs had made it public: a
  // change from what one side meant, listed (fewer readers or more, draft.inator can't tell; a person can).
  assert.equal(checkAudience(base, mine, theirs, theirs, Z).ok, true);
  const kept = checkAudience(base, mine, theirs, mine, Z);
  assert.deepEqual(kept.changes.map(c => [c.why, c.text, c.zones]), [['moved', 'G paragraph for members only.', { base: 'members', mine: 'members', theirs: null, text: 'members' }]]);
  // Mine's words with theirs' markers: S (mine's) reaches everyone; G was moved to everyone by theirs alone, so it's
  // what theirs meant and isn't listed.
  const leak = P(A_, G_ + ' ' + S_, Z_);
  const c = checkAudience(base, mine, theirs, leak, Z);
  assert.equal(c.ok, false);
  assert.equal(c.changes.length, 1, JSON.stringify(c.changes));
  assert.equal(c.changes[0].why, 'mine');
  assert.match(c.changes[0].text, /^S a secret sentence/);
  assert.deepEqual(c.changes[0].zones, { mine: 'members', text: null });
  assert.equal(c.changes[0].text, leak.slice(c.changes[0].start, c.changes[0].end));
  // Words nobody wrote (typed in the merge view) stand where the person put them.
  assert.equal(checkAudience(base, mine, theirs, P(A_, G_, Z_, 'Brand new closing words.'), Z).ok, true);
  // Without zones there is nothing to check.
  assert.equal(checkAudience(base, mine, theirs, leak).ok, true);
});

// Random texts with parts for some readers, every word written once (b…, m…, t…), so where each word came from is
// certain: an oracle for "words reach new readers" that doesn't share checkAudience's alignment.
function zoneWorld(seed) {
  const r = rng(seed);
  let n = 0;
  const word = p => p + (++n);
  const sentence = p => { const w = Array.from({ length: 2 + Math.floor(r() * 4) }, () => word(p)); return w.join(' ') + '.'; };
  const para = p => Array.from({ length: 1 + Math.floor(r() * 2) }, () => sentence(p)).join(' ');
  const GROUPS = ['members', 'editors', 'members, editors'];
  const group = () => GROUPS[Math.floor(r() * GROUPS.length)];
  const baseDoc = () => {
    const paras = Array.from({ length: 3 + Math.floor(r() * 4) }, () => para('b'));
    const i = Math.floor(r() * paras.length), j = i + 1 + Math.floor(r() * (paras.length - i));
    const attach = r() < 0.5;   // a marker as a paragraph's first line, or a paragraph of its own
    const end = '{end only}', open = `{only ${group()}}`;
    if (attach && j < paras.length) paras[j] = end + '\n' + paras[j]; else paras.splice(j, 0, end);
    if (r() < 0.4 && j - i > 1) paras.splice(i + 1 + Math.floor(r() * (j - i - 1)), 0, '{otherwise}');
    if (attach) paras[i] = open + '\n' + paras[i]; else paras.splice(i, 0, open);
    return paras.join('\n\n') + '\n';
  };
  const editDoc = (doc, p) => {
    const paras = doc.replace(/\n$/, '').split('\n\n');
    for (let e = 0, k; e < 1 + Math.floor(r() * 3); e++) {
      k = Math.floor(r() * paras.length);
      const what = r();
      if (what < 0.25) paras[k] = paras[k].replace(/[bmt]\d+/, () => word(p));
      else if (what < 0.45) paras[k] += ' ' + sentence(p);
      else if (what < 0.6) paras.splice(k, 0, para(p));
      else if (what < 0.7 && paras.length > 2) paras.splice(k, 1);
      else if (what < 0.85 && paras.length > 1) { const [x] = paras.splice(k, 1); paras.splice(Math.floor(r() * (paras.length + 1)), 0, x); }
      else paras[k] = paras[k].replace(/\{only [^}]+\}/, () => `{only ${group()}}`);
    }
    return paras.join('\n\n') + '\n';
  };
  const b = baseDoc();
  return { base: b, mine: editDoc(b, 'm'), theirs: editDoc(b, 't') };
}
const zoneAtText = (text, at) => {
  const z = testZones(text).find(e => !e.marker && !e.problem && at >= e.start && at < e.end);
  return z ? z.zone : null;
};
const wordsAt = text => [...text.matchAll(/\b[bmt]\d+\b/g)].map(m => ({ w: m[0], at: m.index }));
// Words in `text` whose readers no version gave them.
function leaks({ base, mine, theirs }, text) {
  const had = new Map();
  for (const t of [base, mine, theirs]) for (const { w, at } of wordsAt(t)) { if (!had.has(w)) had.set(w, new Set()); had.get(w).add(zoneAtText(t, at)); }
  return wordsAt(text).filter(({ w, at }) => had.has(w) && !had.get(w).has(zoneAtText(text, at)));
}

test('audience: random merges with parts: no word in the held text reaches new readers outside a conflict', () => {
  let leaky = 0;
  for (let n = 0; n < 400; n++) {
    const v = zoneWorld(9000 + n);
    const r = merge3(v.base, v.mine, v.theirs, Z);
    for (const c of r.conflicts) for (const reg of c.regions) assert.equal(r.text.slice(reg.start, reg.end), reg.text.mine, `case ${n}`);
    const inConflict = (s, e) => r.conflicts.some(c => c.regions.some(g => s < g.end && e > g.start));
    for (const { w, at } of leaks(v, r.text)) { leaky++; assert.ok(inConflict(at, at + w.length), `case ${n}: ${w} leaks in ${JSON.stringify(r.text)}`); }
    // And by the word-by-word check: nothing it lists in the held text stands outside a conflict.
    for (const ch of checkAudience(v.base, v.mine, v.theirs, r.text, Z).changes) assert.ok(inConflict(ch.start, Math.max(ch.end, ch.start + 1)), `case ${n}: ${JSON.stringify(ch)}`);
  }
  assert.ok(leaky > 0);   // the held texts do hold such words, inside conflicts: the test is not empty
});

test('checkAudience: answering every conflict "mine", or every one "theirs", is caught whenever words reach new readers', () => {
  let caught = 0, texts = 0;
  for (let n = 0; n < 400; n++) {
    const v = zoneWorld(5000 + n);
    const r = merge3(v.base, v.mine, v.theirs, Z);
    for (const choice of ['mine', 'theirs']) {
      const text = resolved(r, choice);
      texts++;
      const found = leaks(v, text);
      if (!found.length) continue;
      caught++;
      const check = checkAudience(v.base, v.mine, v.theirs, text, Z);
      assert.equal(check.ok, false, `case ${n} (${choice})`);
      for (const { w, at } of found) assert.ok(check.changes.some(c => at >= c.start && at + w.length <= c.end), `case ${n} (${choice}): ${w} not listed in ${JSON.stringify(check.changes)}`);
    }
  }
  assert.ok(caught > 0 && caught < texts, `${caught} of ${texts}`);
});

test('audience: a marker problem in any version makes that merge’s audience unclear; one side mending a marker never merges cleanly', () => {
  // Base's part is never closed (a problem). Mine mends it; theirs adds S to Z, which in theirs is in the broken part.
  const base = P(A_, OPEN, G_, Z_);
  const mine = P(A_, OPEN, G_, END, Z_);
  const theirs = P(A_, OPEN, G_, Z_ + ' ' + S_);
  // Hosts may say only that there's a problem (no zones for the broken text), or also give the whole text the zone
  // "unclear" (cms.inator does both now). Each is safe.
  const problemOnly = text => { const zs = testZones(text); return zs.some(z => z.problem) ? zs.filter(z => z.problem || z.marker) : zs; };
  const wholeUnclear = text => { const zs = problemOnly(text); return zs.some(z => z.problem) ? [...zs, { start: 0, end: text.length, zone: 'unclear' }] : zs; };
  for (const zones of [testZones, problemOnly, wholeUnclear]) {
    const r = merge3(base, mine, theirs, { zones });
    assert.equal(r.clean, false, zones.name);
    const c = r.conflicts.find(x => /S a secret/.test(x.theirs));
    assert.ok(c && c.kind === 'audience', `${zones.name}: ${JSON.stringify(r.conflicts)}`);
    assert.ok(c.unclear.includes('base'), zones.name);
    assert.ok(!r.text.includes('S a secret'), zones.name);   // mine held
    // Answering theirs makes S public; the check lists it, as unclear at least.
    const out = resolved(r, 'theirs');
    const check = checkAudience(base, mine, theirs, out, { zones });
    const at = out.indexOf('S a secret');
    assert.ok(check.changes.some(x => at >= x.start && at < x.end), `${zones.name}: ${JSON.stringify(check)}`);
  }
  // A problem only in mine (theirs adds words elsewhere) asks too.
  const ok = P(A_, OPEN, G_, END, Z_);
  const r2 = merge3(ok, P(A_, OPEN, G_, Z_), ok.replace('A paragraph', 'A paragraph, with more words,'), { zones: problemOnly });
  assert.equal(r2.clean, false);
  assert.ok(r2.conflicts.every(c => c.kind === 'audience'));
});

// ---------- After cms.inator's third review ----------

// A host that, when the marker structure is broken, gives the whole text one zone, marker lines included (no marker
// entries): then every paragraph can become an audience conflict, side by side with no text round them.
const wholeZone = text => { const zs = testZones(text); return zs.some(z => z.problem) ? [...zs.filter(z => z.problem), { start: 0, end: text.length, zone: 'unclear' }] : zs; };

test('conflicts side by side never join paragraphs: the held text and every answer keep them apart', () => {
  // cms.inator's smallest case: base's part is never closed; mine closes it; theirs adds S at the end.
  const base = P('A', OPEN, 'G', 'Z'), mine = P('A', OPEN, 'G', END, 'Z'), theirs = P('A', OPEN, 'G', 'Z', 'S');
  const r = merge3(base, mine, theirs, { zones: wholeZone });
  assert.equal(r.clean, false);
  assert.equal(r.text, mine);   // mine held, its paragraphs apart
  for (const c of r.conflicts) for (const reg of c.regions) assert.equal(r.text.slice(reg.start, reg.end), reg.text.mine);
  assert.equal(resolved(r, 'mine'), mine);
  assert.equal(resolved(r, 'theirs'), theirs);
  assert.equal(resolved(r, 'base'), base);
  assert.equal(resolved(r, 'both'), P('A', OPEN, 'G', END, 'Z', 'S'));
  // Answering one at a time gives the same, and what is left still holds its ranges exactly.
  let step = r;
  while (step.conflicts.length) {
    step = resolve(step, { [step.conflicts[0].id]: 'theirs' });
    for (const c of step.conflicts) for (const reg of c.regions) assert.equal(step.text.slice(reg.start, reg.end), reg.text.mine);
  }
  assert.equal(step.text, theirs);
  // Leaving out the first paragraph (an empty answer of one's own) leaves no blank lines at the start.
  const first = r.conflicts.find(c => c.mine.trim() === 'A');
  assert.equal(resolve(r, { [first.id]: { text: '' } }).text, P(OPEN, 'G', END, 'Z'));
});

// Paragraphs that are the same, and separate, in all three texts; and whether any one paragraph of `text` holds two
// of them. A paragraph is known by its first word or marker (every word is written once in these texts).
const paraId = s => /\b[bmt]\d+\b|\{[^}\n]*\}/.exec(s)?.[0];
function joined({ base, mine, theirs }, text) {
  const keys = t => new Set(splitUnits(t).units.map(u => u.key));
  const [kb, km, kt] = [base, mine, theirs].map(keys);
  const ids = new Set([...kb].filter(k => km.has(k) && kt.has(k)).map(paraId).filter(Boolean));
  return splitUnits(text).units.filter(u => (u.content.match(/\b[bmt]\d+\b|\{[^}\n]*\}/g) || []).filter(w => ids.has(w)).length > 1).map(u => u.content);
}

test('random merges, zones on and off: no answer joins two paragraphs that are separate in all three texts', () => {
  let conflicts = 0;
  for (let n = 0; n < 400; n++) {
    const v = zoneWorld(31000 + n);
    for (const zones of [undefined, testZones, wholeZone]) {
      const r = merge3(v.base, v.mine, v.theirs, zones ? { zones } : {});
      conflicts += r.conflicts.length;
      assert.deepEqual(joined(v, r.text), [], `case ${n} (${zones?.name}, held)`);
      for (const choice of ['mine', 'theirs', 'both', 'base']) assert.deepEqual(joined(v, resolved(r, choice)), [], `case ${n} (${zones?.name}, ${choice})`);
    }
  }
  assert.ok(conflicts > 0);
});

test('both re-breaking a paragraph’s lines differently keeps the writer’s line breaks, without asking (question 4)', () => {
  const b = P('One two three four five six. Seven eight nine ten.', 'Other paragraph here.');
  const m = P('One two three\nfour five six. Seven eight\nnine ten.', 'Other paragraph here.');
  const t = P('One two three four\nfive six. Seven eight nine\nten.', 'Other paragraph here.');
  const r = merge3(b, m, t);
  assert.equal(r.clean, true);
  assert.equal(r.text, m);   // the writer's breaks, never a mix of the two
  assert.equal(r.spacing, 1);   // counted, for the view to mention
  // With the other side's word edit too: the edit is taken, the writer's breaks kept.
  const e = merge3(b, m, t.replace('Seven eight', 'Seven EIGHT').replace('Other paragraph', 'Other edited paragraph'));
  assert.equal(e.clean, true);
  assert.equal(e.text, P('One two three\nfour five six. Seven EIGHT\nnine ten.', 'Other edited paragraph here.'));
  // One side alone re-breaking still gives its breaks, with the other's edit.
  assert.equal(merge3(b, b.replace('nine', 'NINE'), t).text, t.replace('nine', 'NINE'));
});

test('checkAudience checks every copy: words both in their old place and where one side moved them', () => {
  // cms.inator's case: mine moves P into the members' part; the final text has P there and in its old public place.
  const P_ = 'P a paragraph that moves.';
  const base = P(A_, P_, OPEN, G_, END, Z_), mine = P(A_, OPEN, G_, P_, END, Z_);
  const twice = P(A_, P_, OPEN, G_, P_, END, Z_);
  const c = checkAudience(base, mine, base, twice, Z);
  assert.equal(c.ok, false);
  assert.deepEqual(c.changes.map(x => [x.why, x.text, x.start]), [['moved', P_, twice.indexOf(P_)]]);   // the public copy
  // P only in its old place is flagged as before; only where mine put it, it passes.
  assert.equal(checkAudience(base, mine, base, base, Z).changes[0]?.why, 'moved');
  assert.equal(checkAudience(base, mine, base, mine, Z).ok, true);
  // A third copy, matched to no version, is the same words: public again, it is listed too.
  const thrice = twice + '\n' + P_ + '\n';
  const third = checkAudience(base, mine, base, thrice, Z).changes.filter(x => x.start >= twice.length);
  assert.ok(third.length && third.every(x => x.why === 'elsewhere'), JSON.stringify(third));
});

// What each side meant for each word: its zone in the side that wrote it; for a base word, the zone the sides agree
// on, or the one a side changed it to where only one did (none when both changed it differently: always asked).
function intended({ base, mine, theirs }) {
  const zoneOf = t => new Map(wordsAt(t).map(({ w, at }) => [w, zoneAtText(t, at)]));
  const [zb, zm, zt] = [base, mine, theirs].map(zoneOf);
  const out = new Map();
  for (const w of new Set([...zb.keys(), ...zm.keys(), ...zt.keys()])) {
    const b = zb.get(w), inM = zm.has(w), inT = zt.has(w), m = zm.get(w), t = zt.get(w);
    let z;
    if (inM && inT) z = m === t ? [m] : m === b ? [t] : t === b ? [m] : [];
    else if (inM) z = [m];
    else if (inT) z = [t];
    else z = [b];
    out.set(w, z);
  }
  return out;
}

test('checkAudience: random mixed answers (mine, theirs, both, base): every copy of words outside the zone meant is listed', () => {
  const CHOICES = ['mine', 'theirs', 'both', 'base'];
  let listed = 0, texts = 0;
  for (let n = 0; n < 600; n++) {
    const v = zoneWorld(41000 + n);
    const r = merge3(v.base, v.mine, v.theirs, Z);
    if (!r.conflicts.length) continue;
    const meant = intended(v);
    const pick = rng(n + 1);
    for (let k = 0; k < 4; k++) {
      const text = resolve(r, Object.fromEntries(r.conflicts.map(c => [c.id, CHOICES[Math.floor(pick() * 4)]]))).text;
      texts++;
      const check = checkAudience(v.base, v.mine, v.theirs, text, Z);
      if (check.unclear.length) continue;   // a marker problem: every word a side touched is listed anyway
      for (const { w, at } of wordsAt(text)) {
        if (meant.get(w).includes(zoneAtText(text, at))) continue;
        listed++;
        assert.ok(check.changes.some(c => at >= c.start && at + w.length <= c.end), `case ${n}.${k}: ${w} at ${at} not listed in ${JSON.stringify(text)}: ${JSON.stringify(check.changes)}`);
      }
    }
  }
  assert.ok(listed > 0, `${listed} in ${texts}`);
});
