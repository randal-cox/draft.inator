// Merging and comparing versions of prose (src/editor/merge.js; docs/merging.md): clean merges, conflicts, moves,
// atoms that are never cut, round-trip properties, resolve, and the two-way comparison.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { merge3, resolve, compare, splitUnits, tokenize, sentencesOf, alignUnits } from '../src/editor/merge.js';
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
