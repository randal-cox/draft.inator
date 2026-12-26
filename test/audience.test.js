// Audience passages ({access …}; src/editor/audience.js) and the anonymity check (src/editor/anonymity.js): the
// grammar, code left alone, the round trip through the Cite and Figure blocks, the text for each audience, numbering in
// the reviewer copy, earlier spellings, merge zones, and the check's rules. Synthetic text only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { findAudience, resolveAudience, audienceText, AudienceError, writeInline, writeBlock, writeAnonymous, quoteValue,
  audienceZones, audienceChips, describePassage, visibleRanges, hasAudience, accessOptions, audienceOffers, audienceCopy, audienceCopyText, isAnonymous } from '../src/editor/audience.js';
import { resolveDocument } from '../src/editor/document.js';
import { checkAnonymity, applyFix, authorNames, authorsFromFrontMatter } from '../src/editor/anonymity.js';
import { merge3 } from '../src/editor/merge.js';
import { loadBlock, roundtripMarkdown } from './harness.js';

const root = new URL('..', import.meta.url).pathname;
const works = JSON.parse(fs.readFileSync(root + 'test/fixtures/works.json', 'utf8'));
globalThis.window = { DRAFT_WORKS: works };
const ctx = vm.createContext({ window: globalThis.window });
for (const f of ['src/editor/forms.js', 'src/blocks/citation.js', 'src/blocks/figure.js']) {
  vm.runInContext(fs.readFileSync(root + f, 'utf8'), Object.assign(ctx, { CMS: globalThis.window.CMS }));
}
const { renderArticle, printDocument } = await import('../src/editor/editor.js');
const md = s => s.split(/\n{2,}/).map(p => (p.startsWith('<') || /^DRAFT/.test(p) ? p : `<p>${p}</p>`)).join('\n');

const PAGE = `# A synthetic study

{access reviewers:"An earlier study" | otherwise:"Our earlier study"} found a small effect {cite bell-1992-ritual | cue:"Bell 1992"}.
Code is available{access reviewers:"" | otherwise:" on [GitHub](https://example.org/tool)"}.

{access reviewers:"as reported" | otherwise:"as we showed {cite turner-1969-ritual | cue:"Turner 1969"}" | note:"kept"}, the effect holds.

{access reviewers}
Acknowledgements are withheld for review.
{access otherwise}
## Acknowledgements

We thank the Example Foundation (grant 0000).
{access end}

{access case: members | colour:"green"}
Members read this.
{access case: reviewers, editors}
Reviewers and editors read this.
{access otherwise}
Everyone else reads this.
{access end}

\`{access reviewers:"x"}\` in code, and:

\`\`\`
{access reviewers}
not a passage
{access end}
\`\`\`

{figure /uploads/a.png | alt:"A mask" | caption:"A mask {cite bell-1992-ritual | cue:"Bell 1992"}"}
`;

test('a page with passages comes back byte for byte through the Cite and Figure blocks; a second pass changes nothing', () => {
  for (const id of ['citation', 'figure']) {
    const block = loadBlock(root + `src/blocks/${id}.js`, works).components[id];
    const once = roundtripMarkdown(block, PAGE);
    assert.equal(once, PAGE, `${id}: unchanged`);
    assert.equal(roundtripMarkdown(block, once), once, `${id}: a second pass changes nothing`);
  }
  // And the editor's own writer, given what it read and nothing changed, writes each inline passage as it was.
  const found = findAudience(PAGE);
  assert.deepEqual(found.problems, []);
  for (const it of found.items.filter(x => x.kind === 'inline')) {
    assert.equal(writeInline(Object.fromEntries(it.options.map(o => [o.key, o.value])), it), it.raw);
  }
});

test('the grammar: inline options, blocks, cases, otherwise, and options kept as written', () => {
  const { items } = findAudience(PAGE);
  assert.deepEqual(items.map(i => i.kind), ['inline', 'inline', 'inline', 'block', 'block']);
  assert.deepEqual(items[0].options.map(o => [o.key, o.value, o.quoted]), [['reviewers', 'An earlier study', true], ['otherwise', 'Our earlier study', true]]);
  assert.deepEqual(items[1].options.map(o => o.value), ['', ' on [GitHub](https://example.org/tool)']);
  // A whole marker inside a value is kept as written, its own quotes and all; an option the editor doesn't know stays.
  assert.equal(items[2].options[1].value, 'as we showed {cite turner-1969-ritual | cue:"Turner 1969"}');
  assert.deepEqual(items[2].options[2], { ...items[2].options[2], key: 'note', raw: 'note:"kept"', value: 'kept' });
  assert.deepEqual(items[3].cases.map(c => [c.audiences, c.form]), [[['reviewers'], 'plain']]);
  assert.ok(items[3].otherwise);
  assert.deepEqual(items[4].cases.map(c => [c.audiences, c.options, c.form]), [[['members'], ['colour:"green"'], 'case'], [['reviewers', 'editors'], [], 'case']]);
  // Escapes: \" and \\ are the value's; any other backslash (Markdown's \*, an escaped pipe or brace) is kept.
  const t = String.raw`{access reviewers:"a \"b\" c\\d \| e \{f\} 5 \* 3" | otherwise:x y}`;
  const it = findAudience(t).items[0];
  assert.equal(it.options[0].value, String.raw`a "b" c\d \| e \{f\} 5 \* 3`);
  assert.deepEqual([it.options[1].value, it.options[1].quoted], ['x y', false]);
  // A pipe inside quotes doesn't separate options.
  assert.equal(findAudience('{access reviewers:"a | b" | otherwise:"c"}').items[0].options[0].value, 'a | b');
  // Writing quotes and escapes so reading gives the value back, whole markers kept, a lone brace escaped.
  for (const v of ['plain', 'say "hi"', String.raw`back\slash`, 'end\\', String.raw`md \* and \[x\]`, 'see {cite a | cue:"B 1"} now', 'lone { brace', 'and } too', '']) {
    const w = writeInline({ reviewers: v, otherwise: 'o' });
    const back = findAudience(w).items[0].options[0].value;
    assert.equal(back, v.replace(/(^|[^\\])([{}])(?![^{]*\})/g, (m, a, b) => (v.includes('{cite') ? m : a + '\\' + b)), `value ${JSON.stringify(v)} via ${w}`);
  }
  assert.equal(quoteValue('a"b'), '"a\\"b"');
});

test('malformed, nested, and misplaced passages are problems, located by line and column, with clear words', () => {
  const cases = [
    ['{access reviewers:"a" | otherwise:"b"', /no closing \}/],
    ['{access reviewers:"a}', /closing brace .* no opening one/],
    ['x {access reviewers:"a {access members:"q"}" | otherwise:"b"} y', /can't be nested/],
    ['{access reviewers}\n{access reviewers:"a" | otherwise:"b"}\n{access end}', /can't be nested/],
    ['{access a}\n{access b}\n{access end}', /can't be nested/],
    ['{figure /a.png | caption:"{access reviewers:"x" | otherwise:"y"}"}', /inside another marker/],
    ['Maths $x {access a:"b"}$ here', /inside maths/],
    ['<!-- {access a:"b"} -->', /inside maths or an HTML comment/],
    ['{access reviewers}\nx', /never closed/],
    ['{access otherwise}', /no \{access …\} line before it/],
    ['{access end}', /no \{access …\} line before it/],
    ['a {access end} b', /must be on a line of its own/],
    ['{access reviewers:"a" | reviewers:"b"}', /given twice/],
    ['{access reviewers:a"b"}', /Quote the wording/],
    ['{access reviewers:"a\n\nb"}', /runs past the end of its paragraph/],
    ['{access}', /Expected an audience/],
    ['{access case:"x"}', /line of its own|part of the block form/],
    ['{access a}\n{access otherwise}\n{access case: b}\n{access end}', /otherwise part comes last/],
    ['{access a}\n{access otherwise}\n{access otherwise}\n{access end}', /second \{access otherwise\}/]
  ];
  for (const [text, re] of cases) {
    const { problems } = findAudience(text);
    assert.ok(problems.length, `a problem in ${JSON.stringify(text)}`);
    assert.match(problems[0].message, re, JSON.stringify(text));
    assert.ok(problems[0].line >= 1 && problems[0].column >= 1);
    assert.throws(() => audienceText(text, 'reviewers'), AudienceError);
  }
  const p = findAudience('Fine.\n\nThen {access reviewers:"a" | otherwise:"b"').problems[0];
  assert.deepEqual([p.line, p.column], [3, 43]);   // just past the end, where } was wanted
  try { audienceText('x\n{access end}', 'reviewers'); } catch (e) { assert.match(e.message, /^2:1 /); assert.equal(e.problems.length, 1); }
});

test('code is never read: spans and fences stay as written, for every audience', () => {
  const text = 'A `{access reviewers:"x" | otherwise:"y"}` span.\n\n```\n{access reviewers}\n{access end}\n```\n\n~~~~\n{access a:"b"}\n~~~~\n';
  assert.deepEqual(findAudience(text), { items: [], problems: [], notes: [] });
  for (const a of ['public', 'reviewers', 'members']) assert.equal(audienceText(text, a), text);
  // Text with no passages comes back as the same string.
  assert.equal(resolveAudience('Plain text.\n', 'reviewers').text, 'Plain text.\n');
  assert.equal(hasAudience('Plain {cite x}'), false);
});

test('audienceText: each audience reads its own wording; omitted text takes its space; blocks keep one blank line', () => {
  const pub = audienceText(PAGE, 'public'), rev = audienceText(PAGE, 'reviewers'), mem = audienceText(PAGE, 'members');
  assert.match(pub, /^Our earlier study found a small effect/m);
  assert.match(pub, /Code is available on \[GitHub\]\(https:\/\/example\.org\/tool\)\./);
  assert.match(pub, /## Acknowledgements\n\nWe thank the Example Foundation \(grant 0000\)\.\n\nEveryone else reads this\./);
  assert.match(rev, /^An earlier study found a small effect/m);
  assert.match(rev, /Code is available\.\n/);
  assert.match(rev, /as reported, the effect holds\.\n\nAcknowledgements are withheld for review\.\n\nReviewers and editors read this\.\n/);
  assert.ok(!/Acknowledgements\n|Example Foundation|GitHub|Our earlier/.test(rev));
  assert.match(mem, /Members read this\./);
  assert.ok(!/Everyone else reads this/.test(mem));
  // A reader in several audiences: the first case naming one of them.
  assert.match(audienceText(PAGE, ['editors', 'members']), /Members read this\./);
  // The resolved copy has no passages left: a second pass changes nothing.
  for (const t of [pub, rev, mem]) assert.equal(audienceText(t, 'reviewers'), t);
  // A whole block left out takes one blank line with it; an inline omission takes the space before it.
  assert.equal(audienceText('A.\n\n{access public}\nP\n{access end}\n\nB.\n', 'reviewers'), 'A.\n\nB.\n');
  assert.equal(audienceText('{access public}\nP\n{access end}\n\nB.', 'reviewers'), 'B.');
  assert.equal(audienceText('One {access reviewers:"" | otherwise:"two"} three.', 'reviewers'), 'One three.');
  assert.equal(audienceText('One {access reviewers:"" | otherwise:"two"}.', 'reviewers'), 'One.');
  // No option for the reader and no otherwise: nothing.
  assert.equal(audienceText('X{access members:"m"}Y', 'public'), 'XY');
});

test('numbering in the reviewer copy: a left-out figure or footnote is gone, the rest renumbered, and the check says so', () => {
  const text = `Intro.

{access reviewers}
{access otherwise}
{figure /uploads/a.png | alt:"Our lab" | caption:"Our lab" | label:fig:lab}

The lab[^1] is ours.

[^1]: At Example University.
{access end}

{figure /uploads/b.png | alt:"Results" | caption:"Results" | label:fig:results}

See {ref fig:results} and {ref fig:lab}.
`;
  const pub = renderArticle(text, { render: md, audience: 'public' }), rev = renderArticle(text, { render: md, audience: 'reviewers' });
  assert.match(pub.html, /Figure 2/);   // results is the second figure in the public copy
  assert.ok(!/Our lab|Example University/.test(rev.html));
  assert.match(rev.html, /Figure 1/);   // and the first in the reviewer copy
  assert.ok(rev.crossref.some(d => d.code === 'ref-missing' && d.label === 'fig:lab'), 'a reference to a left-out figure points nowhere');
  const hits = checkAnonymity(text, {}).filter(h => h.rule === 'numbering');
  assert.deepEqual(hits.map(h => h.text), ['{ref fig:lab}']);
  // A footnote whose note is left out, but whose marker stays, is listed too.
  const fn = 'Text[^2].\n\n{access reviewers}\n{access otherwise}\n[^2]: Funded by us.\n{access end}\n';
  assert.deepEqual(checkAnonymity(fn, {}).filter(h => h.rule === 'numbering').map(h => h.text), ['[^2]']);
  // renderArticle without `audience` draws the text as written (as before); with problems, they're in crossref.
  assert.match(renderArticle('a {access x:"y"}', { render: md }).html, /\{access x:"y"\}/);
  assert.ok(renderArticle('{access end}', { render: md, audience: 'public' }).crossref.some(d => d.code === 'audience'));
});

test('earlier spellings are problems with their {access …} rewriting', () => {
  const t = '{anonymous public:"Our \\"own\\" study" | review:"A study"} found.\n\n{only members, editors}\nM\n{otherwise}\nO\n{end only}\n';
  const { problems } = findAudience(t);
  assert.deepEqual(problems.map(p => p.rewrite?.replace), ['{access reviewers:"A study" | otherwise:"Our \\"own\\" study"}', '{access members, editors}', '{access otherwise}', '{access end}']);
  // Rewritten, the passages read the same for each audience.
  let fixed = t;
  for (const p of [...problems].reverse()) fixed = fixed.slice(0, p.rewrite.start) + p.rewrite.replace + fixed.slice(p.rewrite.end);
  assert.equal(audienceText(fixed, 'reviewers'), 'A study found.\n\nO\n');
  assert.equal(audienceText(fixed, 'public'), 'Our "own" study found.\n\nO\n');
  assert.equal(audienceText(fixed, 'members'), 'Our "own" study found.\n\nM\n');
  // The anonymity check offers the same rewriting.
  const hit = checkAnonymity(t, {}).find(h => h.rule === 'spelling');
  assert.equal(applyFix(t, hit).text.startsWith('{access reviewers:"A study"'), true);
});

// A host whose own button still writes cms.inator's earlier block spelling (access: { acceptEarlier: true }).
const EARLIER = 'Intro.\n\n{only members, editors}\nFor members.\n{otherwise}\nFor everyone.\n{end only}\n\nAfter.\n';
const SAME_NEW = 'Intro.\n\n{access members, editors}\nFor members.\n{access otherwise}\nFor everyone.\n{access end}\n\nAfter.\n';

test('acceptEarlier: the earlier block spelling reads as {access …}, with notes, not problems; the default still blocks', () => {
  // Default: problems, and no copy.
  assert.equal(findAudience(EARLIER).problems.length, 3);
  assert.throws(() => audienceText(EARLIER, 'members'), AudienceError);
  assert.deepEqual(accessOptions(undefined), { groups: null, acceptEarlier: false });
  assert.equal(accessOptions({ acceptEarlier: 'yes' }).acceptEarlier, false, 'only true turns it on');
  // Accepted: the same passage, the same copies, a note for each marker.
  const access = { acceptEarlier: true };
  const found = findAudience(EARLIER, access);
  assert.deepEqual(found.problems, []);
  assert.deepEqual(found.notes.map(n => [n.line, n.rewrite.replace]), [[3, '{access members, editors}'], [5, '{access otherwise}'], [7, '{access end}']]);
  assert.ok(found.notes.every(n => n.spelling));
  assert.deepEqual(found.items.map(it => [it.kind, it.cases.map(c => c.audiences), it.raw]),
    [['block', [['members', 'editors']], '{only members, editors}\nFor members.\n{otherwise}\nFor everyone.\n{end only}']]);
  for (const who of ['members', 'editors', 'public', 'reviewers', ['public', 'editors']]) {
    assert.equal(audienceText(EARLIER, who, access), audienceText(SAME_NEW, who), String(who));
  }
  assert.deepEqual(resolveAudience(EARLIER, 'members', access).notes.length, 3);
  // Nothing in the text changes by reading it: writing nothing back leaves it byte for byte, twice over.
  assert.equal(resolveAudience(EARLIER, 'members', access).problems.length, 0);
  // The anonymity check and renderArticle read it the same way; merges' zones too.
  assert.ok(!checkAnonymity(EARLIER, { access }).some(h => h.rule === 'spelling' || h.rule === 'problem'));
  assert.ok(checkAnonymity(EARLIER, {}).some(h => h.rule === 'spelling'));
  const r = renderArticle(EARLIER, { render: md, audience: 'members', access });
  assert.deepEqual(r.audience, []);
  assert.match(r.html, /For members/); assert.doesNotMatch(r.html, /For everyone|\{only|\{end only/);
  assert.ok(audienceZones(EARLIER, access).some(z => z.zone === 'access:members,editors'));
  assert.ok(audienceZones(EARLIER).some(z => z.problem));
  // Tidy view's chips.
  assert.equal(audienceChips(EARLIER, found).length, 3);
});

test('acceptEarlier: mixing the two spellings in one text fails closed', () => {
  const access = { acceptEarlier: true };
  // Two passages, one in each spelling.
  const two = EARLIER + '\n{access reviewers}\nR\n{access end}\n';
  const f = findAudience(two, access);
  assert.deepEqual(f.problems.filter(p => p.spelling).map(p => p.line), [3, 5, 7]);
  assert.ok(f.problems.every(p => /mixes/.test(p.message)));
  assert.deepEqual(f.notes, []);
  assert.throws(() => audienceText(two, 'members', access), AudienceError);
  // One passage, the spellings mixed inside it.
  const one = 'A\n\n{only members}\nM\n{access otherwise}\nO\n{end only}\n';
  assert.ok(findAudience(one, access).problems.length >= 2);
  assert.throws(() => audienceText(one, 'members', access), AudienceError);
  // An inline {access …} with an earlier block, too.
  assert.throws(() => audienceText('A {access members:"m" | otherwise:"o"}.\n\n' + EARLIER, 'members', access), AudienceError);
  // contamination's {anonymous …} is never accepted.
  assert.equal(findAudience('{anonymous public:"P" | review:"R"} x', access).problems.length, 1);
  // {only end} isn't read as a close.
  assert.ok(findAudience('{only end}\n', access).problems.length);
});

test('groups: audiences the site doesn\'t have are problems, located; the copies are refused', () => {
  const access = { groups: ['members', 'reviewers'] };
  const t = 'A {access reviewers:"r" | memebrs:"m" | otherwise:"o"}.\n\n{access case: members, editors}\nM\n{access otherwise}\nO\n{access end}\n';
  const { problems } = findAudience(t, access);
  assert.deepEqual(problems.map(p => [p.line, p.column, p.audience]), [[1, 27, ['memebrs']], [3, 1, ['editors']]]);
  assert.match(problems[0].message, /“memebrs” isn’t an audience this site has \(it has members, reviewers\)/);
  assert.throws(() => audienceText(t, 'members', access), AudienceError);
  assert.doesNotThrow(() => audienceText(t, 'members'), 'without groups, any name is an audience');
  assert.deepEqual(findAudience('{access members}\nM\n{access end}\n', access).problems, []);
  // `otherwise` is never an audience to check; an earlier spelling accepted is checked as well.
  assert.deepEqual(findAudience(EARLIER, { ...access, acceptEarlier: true }).problems.map(p => p.audience), [['editors']]);
  // renderArticle and the anonymity check report them.
  assert.equal(renderArticle(t, { render: md, audience: 'public', access }).audience.length, 2);
  assert.equal(checkAnonymity(t, { access }).filter(h => h.rule === 'problem').length, 2);
});

test('audienceOffers: the copies, the reviewer copy, and whether anonymous wording is offered', () => {
  const d = audienceOffers({});
  assert.deepEqual(d.copies.map(c => c.id), ['public', 'reviewers']);
  assert.equal(d.reviewer.id, 'reviewers'); assert.equal(d.anonymous, true);
  // insert: { anonymous: false } (or insert: false) keeps the reviewer copy but offers no anonymous wording or check.
  for (const insert of [{ anonymous: false }, false]) {
    const o = audienceOffers({ insert });
    assert.equal(o.reviewer.id, 'reviewers'); assert.equal(o.anonymous, false, JSON.stringify(insert));
  }
  // Other Insert items turned off (PR #135's `insert`) leave it on.
  assert.equal(audienceOffers({ insert: { table: false } }).anonymous, true);
  // No reviewers copy in the list: no reviewer items, no anonymous wording.
  const site = audienceOffers({ audiences: [{ id: 'public', label: 'Public' }, { id: 'members', label: 'Members' }] });
  assert.deepEqual([site.copies.map(c => c.id), site.reviewer, site.anonymous], [['public', 'members'], null, false]);
  assert.deepEqual(audienceOffers({ audiences: false }), { copies: [], reviewer: null, anonymous: false });
});

test('writing: a phrase inline, more than a phrase as a block; reviewers first, otherwise the public wording', () => {
  assert.equal(writeAnonymous('Our study', 'A study'), '{access reviewers:"A study" | otherwise:"Our study"}');
  assert.equal(writeAnonymous('Our study', ''), '{access reviewers:"" | otherwise:"Our study"}');
  assert.equal(writeAnonymous('## Acknowledgements\n\nWe thank X.', ''), '{access reviewers}\n{access otherwise}\n## Acknowledgements\n\nWe thank X.\n{access end}');
  assert.equal(writeBlock({ cases: [{ audiences: ['members'], text: 'M' }, { audiences: ['reviewers'], text: 'R' }], otherwise: 'O' }),
    '{access case: members}\nM\n{access case: reviewers}\nR\n{access otherwise}\nO\n{access end}');
  for (const w of [writeAnonymous('## A\n\nB', 'C'), writeAnonymous('Our', 'One')]) {
    assert.deepEqual(findAudience(w).problems, []);
    assert.equal(describePassage(findAudience(w).items[0], w).simple, true);
  }
  // Changing one value keeps the other option's bytes, and options it doesn't know, in place.
  const was = findAudience('{access reviewers:One | otherwise:"Our"  | note:"n"}').items[0];
  assert.equal(writeInline({ reviewers: 'Someone', otherwise: 'Our' }, was), '{access reviewers:"Someone" | otherwise:"Our" | note:"n"}');
});

test('chips, visible ranges, and merge zones follow the grammar', () => {
  const chips = audienceChips(PAGE);
  assert.equal(chips[0].text, 'Our earlier study ⇄ An earlier study');
  assert.match(chips[1].text, /omitted for reviewers/);
  assert.ok(chips.every(c => c.kind === 'access' && /Click/.test(c.title)));
  const v = visibleRanges('a {access reviewers:"R" | otherwise:"P"} b', 'reviewers');
  assert.deepEqual(v.map(r => [r.start, r.end, !!r.inline]), [[0, 2, false], [21, 22, true], [40, 42, false]]);
  // zones for merge3 (docs/merging.md 3a, case a): mine adds to a members' paragraph, theirs removes the markers.
  // Without zones the merge is clean and the new sentence is public; with them it is an audience conflict.
  const base = 'A.\n\n{access members}\n\nG.\n\n{access end}\n\nZ.\n', mine = base.replace('G.', 'G. S.'), theirs = 'A.\n\nG.\n\nZ.\n';
  assert.deepEqual(audienceZones(base).filter(e => e.zone).map(e => e.zone), ['access:members']);
  assert.deepEqual(merge3(base, mine, theirs).conflicts, []);
  assert.deepEqual(merge3(base, mine, theirs, { zones: audienceZones }).conflicts.map(c => c.kind), ['audience']);
});

test('the anonymity check: names, self-citations, phrases, sections, sites; suggestions with one-click wraps', () => {
  const text = `# A synthetic paper

Ada Lovelace and G. Hopper wrote this. In our previous work we previously showed it {cite 10.1177/1363460704040142 | cue:"Cox 1995"} and {cite bell-1992-ritual | cue:"Bell 1992"}.
The code is at [the repository](https://github.com/ada-example/tool), not \`Lovelace\` in code.

{access reviewers:"Hopper" | otherwise:"Lovelace"} again.

{access reviewers}
{access otherwise}
Lovelace thanks nobody here; it is left out.
{access end}

## Funding

This work was supported by the Example Foundation.

## Results

Fine.
`;
  const authors = ['Ada Lovelace', { given: 'Grace', family: 'Hopper' }, 'Cox, Robin'];
  const hits = checkAnonymity(text, { authors, sites: ['github.com/ada-example'], works });
  const by = r => hits.filter(h => h.rule === r).map(h => h.text);
  assert.deepEqual(by('name'), ['Ada Lovelace', 'Hopper', 'Hopper']);
  assert.ok(hits.find(h => h.rule === 'name' && h.text === 'Hopper' && h.start > text.indexOf('{access')).fix === null, 'inside reviewer wording: change it there');
  assert.deepEqual(by('self-citation'), ['{cite 10.1177/1363460704040142 | cue:"Cox 1995"}']);
  assert.deepEqual(by('phrase'), ['our previous work', 'we previously showed']);
  assert.deepEqual(by('section').map(t => t.split('\n')[0]), ['## Funding']);
  assert.deepEqual(by('site'), ['[the repository](https://github.com/ada-example/tool)']);
  // Nothing that only the public copy has, nothing in code.
  assert.ok(!hits.some(h => /thanks nobody|`Lovelace`/.test(h.text)));
  // One click wraps: the reviewer copy then no longer has it; the public copy is unchanged.
  let t = text;
  for (const h of hits.filter(x => x.fix).sort((a, b) => b.start - a.start)) { const r = applyFix(t, h); assert.ok(r, h.text); t = r.text; }
  assert.deepEqual(findAudience(t).problems, []);
  assert.equal(audienceText(t, 'public'), audienceText(text, 'public'));
  const after = checkAnonymity(t, { authors, sites: ['github.com/ada-example'], works });
  assert.deepEqual(after.filter(h => h.fix).map(h => h.rule), []);
  const rev = audienceText(t, 'reviewers');
  assert.ok(!/Ada Lovelace|our previous work|Example Foundation|github\.com\/ada-example|Cox 1995/.test(rev));
  // A stale finding (the text changed) is refused, not applied somewhere else.
  assert.equal(applyFix('changed', hits.find(h => h.fix)), null);
  // Authors in their forms.
  assert.deepEqual(authorNames(['Lovelace, Ada', { name: 'Grace Hopper' }]), [{ full: 'Ada Lovelace', family: 'Lovelace' }, { full: 'Grace Hopper', family: 'Hopper' }]);
  assert.deepEqual(authorsFromFrontMatter({ authors: ['Ada Lovelace'] }).map(a => a.family), ['Lovelace']);
  // No authors given: no name findings, the other rules still run.
  assert.ok(!checkAnonymity(text, {}).some(h => h.rule === 'name'));
});

// The anonymous part (Randal: "the anonymous who gets to see stuff"). A reviewer copy names nobody: not in the front
// matter, not in comments (their authors), not in {author} in headers and footers; and no audience's copy holds words
// meant for another, in any of the ways a copy leaves the editor. Synthetic names only.
const NAMED = `---
title: A synthetic study
author: Ada Quinn
authors: [Ada Quinn, Jun Park]
---
# A synthetic study

{access reviewers:"An earlier study" | otherwise:"Quinn and Park (2020)"} found a {comment id:k3x9}small{comment end | id:k3x9} effect.

{access reviewers}
Acknowledgements withheld for review.
{access otherwise}
We thank the Example Trust and Mara Ellison.
{access end}

{comment threads}
{"k3x9": {"messages": [{"by": "Mara Ellison", "at": "2026-12-24T10:00:00Z", "text": "How small, Ada Quinn?"}]}}
{comment end}
`;
const NAMES = /Ada|Quinn|Jun Park|Mara Ellison|Example Trust/;

test('anonymous: the reviewer copy as a file leaves out front matter, comments and their authors, and the public wording', () => {
  assert.equal(isAnonymous('reviewers'), true);
  assert.equal(isAnonymous(['editors', 'reviewers']), true);
  assert.equal(isAnonymous('public'), false);
  const rev = audienceCopyText(NAMED, 'reviewers');
  assert.doesNotMatch(rev, NAMES);
  assert.doesNotMatch(rev, /\{comment|\{access|^---/m);
  assert.match(rev, /An earlier study found a small effect\./);
  assert.match(rev, /Acknowledgements withheld for review\./);
  // The public copy: the public wording, still no comments or front matter (a copy to send, not the source).
  const pub = audienceCopyText(NAMED, 'public');
  assert.match(pub, /Quinn and Park \(2020\) found a small effect\./);
  assert.match(pub, /We thank the Example Trust/);
  assert.doesNotMatch(pub, /withheld|An earlier study|\{comment|How small/);
  // A second pass changes nothing; a text with nothing to take out comes back byte for byte.
  assert.equal(audienceCopyText(rev, 'reviewers'), rev);
  assert.equal(audienceCopyText('Plain text.\n', 'reviewers'), 'Plain text.\n');
  // Fails closed: a passage that can't be read means no copy.
  assert.throws(() => audienceCopyText('{access reviewers}\nWithheld.\n{access otherwise}\nWe thank Ada Quinn.\n', 'reviewers'), AudienceError);
  assert.equal(audienceCopy('{access end}\n', 'reviewers').problems.length, 1);
  // Located in the page as given: its front matter and comments counted in the line numbers.
  const late = audienceCopy('---\nauthor: Ada Quinn\n---\nA {comment id:k3x9}word{comment end | id:k3x9}.\n\n{access end}\n', 'reviewers');
  assert.deepEqual(late.problems.map(p => [p.line, p.column]), [[6, 1]]);
});

test('anonymous: the reviewer projection (preview, print, HTML export) names nobody; counts are the copy\'s', () => {
  const rev = renderArticle(NAMED, { render: md, audience: 'reviewers' });
  assert.doesNotMatch(rev.html, NAMES, 'no author, comment author, or public wording in the reviewer copy');
  assert.doesNotMatch(rev.html, /di-comment|k3x9/);
  // The public copy: the front matter is drawn as before (renderArticle doesn't hide it outside an anonymous copy),
  // and the reviewer wording is absent.
  const pub = renderArticle(NAMED, { render: md, audience: 'public' });
  assert.match(pub.html, /Quinn and Park/);
  assert.doesNotMatch(pub.html, /An earlier study|withheld/);
  // Word counts are each copy's own.
  assert.equal(rev.words, renderArticle(audienceCopyText(NAMED, 'reviewers'), { render: md }).words);
  assert.ok(rev.words !== pub.words);
  // Even in the editor's marked preview, an anonymous copy is rendered with comments taken out (the editor asks for
  // 'strip' there); 'mark' would leave only an id, never a name.
  const marked = renderArticle(NAMED, { render: md, audience: 'reviewers', comments: 'mark' });
  assert.doesNotMatch(marked.html, NAMES);
});

test('anonymous: printDocument fails closed on a passage it can\'t read, and prints no {author} in a reviewer copy', () => {
  const settings = resolveDocument({ article: { page: { footer: { left: '{author}' } } } });
  const withAuthor = printDocument(NAMED, settings, { render: md, author: 'Ada Quinn' });
  assert.match(withAuthor, /Ada Quinn/, 'the footer names the author outside a reviewer copy');
  const anon = printDocument(NAMED, settings, { render: md, author: 'Ada Quinn', audience: 'reviewers' });
  assert.doesNotMatch(anon, NAMES);
  assert.throws(() => printDocument('{access reviewers}\nWithheld.\n', settings, { render: md, audience: 'reviewers' }), AudienceError);
  // Without `audience`, as before: the text as written, no error.
  assert.match(printDocument('{access end}\n', settings, { render: md }), /\{access end\}/);
});
