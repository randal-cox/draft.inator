// Access passages ({access …}; src/editor/access.js) and Check anonymity (src/editor/reveals.js): the
// grammar, the host's conditions, the one evaluator (AND across conditions, OR within one, first match), fail-closed
// problems, conceal, code left alone, the round trip through the Cite and Figure blocks, numbering per copy, earlier
// spellings, merge zones, and the check's rules. Synthetic text only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { findAccess, parseAccess, resolveAccess, accessText, AccessError, writeInline, writeNatural, naturalValue, writeBlock, writeAlternative, quoteValue,
  accessZones, accessChips, describePassage, hasAccess, accessCatalog, accessCopy, accessCopyText, readerContext, concealFor,
  explainMatch, parseSelector, selectorText, sourceOffset, selectorWords, accessChoice } from '../src/editor/access.js';
import { resolveDocument } from '../src/editor/document.js';
import { checkReveals, revealsToCheck, writersOf, hostFindings, applyFix, personNames, namesFromFrontMatter, accessRevision, concealingSelector } from '../src/editor/reveals.js';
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

// The demo's two condition sets: audience (public, reviewer, editor) and medium (web, print).
const HOST = {
  defaultCondition: 'audience',
  conditions: [
    { id: 'audience', label: 'Audience', default: 'public', values: [{ id: 'public', label: 'Public' },
      { id: 'reviewer', label: 'Reviewer', conceal: ['authors', 'comments', 'versions', 'running'] }, { id: 'editor', label: 'Editor' }] },
    { id: 'medium', label: 'Medium', default: 'web', values: [{ id: 'web', label: 'Web page' }, { id: 'print', label: 'Print' }] }
  ]
};
const R = { audience: ['reviewer'], medium: ['web'] }, P = { audience: ['public'], medium: ['web'] };

const PAGE = `# A synthetic study

{access audience:reviewer:"An earlier study" | otherwise:"Our earlier study"} found a small effect {cite bell-1992-ritual | cue:"Bell 1992"}.
Code is available{access reviewer:"" | otherwise:" on [GitHub](https://example.org/tool)"}.

{access audience:reviewer:"as reported" | otherwise:"as we showed {cite turner-1969-ritual | cue:"Turner 1969"}"}, the effect holds.

{access audience:reviewer}
Acknowledgements are withheld for review.
{access otherwise}
## Acknowledgements

We thank the Example Foundation (grant 0000).
{access end}

{access case: audience:editor | color:"green"}
Editors read this.
{access case: audience:reviewer medium:print}
Reviewers on paper read this.
{access otherwise}
Everyone else reads this.
{access end}

{access audience:reviewer}reviewer text, "quoted" {cite bell-1992-ritual | cue:"Bell 1992"}{access audience:editor}for editors{access otherwise}for everyone else{access end}

{access audience:editor}
Editors.
{access audience:reviewer}
Reviewers.
{access end}

\`{access audience:reviewer:"x"}\` in code, and:

\`\`\`
{access audience:reviewer}
not a passage
{access end}
\`\`\`

{figure /uploads/a.png | alt:"A mask" | caption:"A mask {cite bell-1992-ritual | cue:"Bell 1992"}"}
`;
// The same page with no option on a block line, so every copy can be made.
const READABLE = PAGE.replace(' | color:"green"', '');

test('a page with passages comes back byte for byte through the Cite and Figure blocks; a second pass changes nothing', () => {
  for (const id of ['citation', 'figure']) {
    const block = loadBlock(root + `src/blocks/${id}.js`, works).components[id];
    const once = roundtripMarkdown(block, PAGE);
    assert.equal(once, PAGE, `${id}: unchanged`);
    assert.equal(roundtripMarkdown(block, once), once, `${id}: a second pass changes nothing`);
  }
  // The one option on a block line (color:"green") is kept as written, and reported: draft reads none yet.
  const found = findAccess(PAGE, HOST);
  assert.deepEqual(found.problems.map(p => [p.code, p.line, p.column]), [['unknown-option', 16, 33]]);
  assert.deepEqual(findAccess(READABLE, HOST).problems, []);
  // The editor's own writer, given what it read and nothing changed, writes each inline passage as it was.
  for (const it of found.items.filter(x => x.kind === 'inline')) assert.equal(writeInline(Object.fromEntries(it.options.map(o => [o.key, o.value])), it), it.raw);
});

test('selectors: qualified and bare terms, AND across conditions, OR within one', () => {
  assert.deepEqual(parseSelector('audience:reviewer,editor medium:print').terms.map(t => [t.condition, t.values, t.qualified]),
    [['audience', ['reviewer', 'editor'], true], ['medium', ['print'], true]]);
  assert.deepEqual(parseSelector('members, studio').terms.map(t => [t.condition, t.values]), [[null, ['members', 'studio']]]);
  assert.deepEqual(parseSelector('audience: reviewer , editor').terms[0].values, ['reviewer', 'editor']);
  for (const bad of ['', 'Audience:x', 'audience:', 'a:b,', 'a:b;c:d', 'a:re\u200bv']) assert.ok(parseSelector(bad).error, JSON.stringify(bad));
  assert.equal(selectorText(parseSelector('audience:reviewer,editor medium:print').terms), 'audience:reviewer,editor medium:print');
  assert.equal(selectorText(parseSelector('members,studio').terms), 'members, studio');
  assert.equal(selectorWords(parseSelector('audience:reviewer,editor medium:print').terms, HOST), 'Audience Reviewer or Editor · Medium Print');
});

test('the grammar: inline options, blocks, cases, otherwise, and options kept as written', () => {
  const { items } = findAccess(PAGE, HOST);
  assert.deepEqual(items.map(i => i.kind), ['inline', 'inline', 'inline', 'block', 'block', 'inline', 'block']);
  // The natural form (Randal, 30 Dec 2026): a new {access …} starts the next case, inline and on lines of their own.
  assert.deepEqual(items[5].options.map(o => [o.key, o.value]), [['audience:reviewer', 'reviewer text, "quoted" {cite bell-1992-ritual | cue:"Bell 1992"}'], ['audience:editor', 'for editors'], ['otherwise', 'for everyone else']]);
  assert.deepEqual(items[6].cases.map(c => c.key), ['audience:editor', 'audience:reviewer']);
  assert.equal(accessText(READABLE, { audience: 'editor' }, HOST).includes('for editors\n\nEditors.\n'), true);
  assert.deepEqual(items[0].options.map(o => [o.key, o.value]), [['audience:reviewer', 'An earlier study'], ['otherwise', 'Our earlier study']]);
  assert.deepEqual(items[1].options[0].bound, [{ condition: 'audience', values: ['reviewer'], bare: true }]);
  assert.equal(items[2].options[1].value, 'as we showed {cite turner-1969-ritual | cue:"Turner 1969"}');
  assert.deepEqual(items[4].cases.map(c => [c.key, c.options, c.form]), [['audience:editor', ['color:"green"'], 'case'], ['audience:reviewer medium:print', [], 'case']]);
  // Escapes: \" and \\ are the value's; any other backslash (Markdown's \*, an escaped pipe or brace) is kept.
  const t = String.raw`{access audience:reviewer:"a \"b\" c\\d \| e \{f\} 5 \* 3" | otherwise:"x y"}`;
  assert.equal(findAccess(t, HOST).items[0].options[0].value, String.raw`a "b" c\d \| e \{f\} 5 \* 3`);
  assert.equal(findAccess('{access reviewer:"a | b" | otherwise:"c"}', HOST).items[0].options[0].value, 'a | b');
  for (const v of ['plain', 'say "hi"', String.raw`back\slash`, 'end\\', String.raw`md \* and \[x\]`, 'see {cite a | cue:"B 1"} now', 'lone { brace', 'and } too', '']) {
    const w = writeInline({ 'audience:reviewer': v, otherwise: 'o' });
    const back = findAccess(w, HOST).items[0].options[0].value;
    assert.equal(back, v.replace(/(^|[^\\])([{}])(?![^{]*\})/g, (m, a, b) => (v.includes('{cite') ? m : a + '\\' + b)), `value ${JSON.stringify(v)} via ${w}`);
  }
  assert.equal(quoteValue('a"b'), '"a\\"b"');
});

test('one evaluator: first match, set-valued contexts, defaults, and an explanation of which case matched', () => {
  const text = '{access case: audience:editor}\nE\n{access case: audience:reviewer}\nR\n{access otherwise}\nO\n{access end}\n';
  assert.equal(accessText(text, { audience: ['reviewer', 'editor'] }, HOST), 'E\n');
  assert.equal(accessText(text, { audience: 'reviewer' }, HOST), 'R\n');
  assert.equal(accessText(text, {}, HOST), 'O\n', 'audience defaults to public; medium to web');
  const it = findAccess(text, HOST).items[0];
  assert.equal(explainMatch(it, { audience: ['reviewer', 'editor'] }, HOST), 'Case 1 matched: audience is Editor.');
  assert.equal(explainMatch(it, { audience: 'reviewer' }, HOST), 'Case 2 matched, the first that does: audience is Reviewer.');
  assert.equal(explainMatch(it, {}, HOST), 'No case matched, so the otherwise part is shown.');
  // AND across conditions.
  const both = 'A.\n\n{access audience:reviewer,editor medium:print}\nPaper.\n{access end}\n\nB.\n';
  assert.equal(accessText(both, { audience: 'editor', medium: 'print' }, HOST), 'A.\n\nPaper.\n\nB.\n');
  assert.equal(accessText(both, { audience: 'editor', medium: 'web' }, HOST), 'A.\n\nB.\n');
  // The reader context: unknown conditions and values are errors; a declared default fills a gap.
  assert.deepEqual(readerContext({ audience: 'reviewer' }, HOST).values.get('medium'), new Set(['web']));
  assert.equal(readerContext({ region: 'north' }, HOST).problems.length, 1);
  assert.equal(readerContext({ audience: 'reveiwer' }, HOST).problems.length, 1);
});

test('fail closed: a passage with a problem is left out for every reader, never replaced by its otherwise part', () => {
  const noDefault = { conditions: HOST.conditions.map(c => ({ ...c, default: undefined })) };
  const cases = [
    [HOST, '{access region:north}\nN\n{access otherwise}\nO\n{access end}\n', 'unknown-condition'],
    [HOST, 'A {access audience:reviwer:"r" | otherwise:"o"} B', 'unknown-value'],
    [noDefault, '{access reviewer}\nR\n{access otherwise}\nO\n{access end}\n', 'bare-without-default'],
    [{ ...HOST, conditions: [...HOST.conditions, { id: 'editor', values: [{ id: 'yes' }] }] }, '{access editor}\nE\n{access otherwise}\nO\n{access end}\n', 'bare-clash'],
    [{ ...HOST, forms: ['block', 'qualified'] }, 'A {access audience:reviewer:"r" | otherwise:"o"} B', 'form'],
    [{ ...HOST, forms: ['block', 'inline', 'qualified'] }, '{access reviewer}\nR\n{access otherwise}\nO\n{access end}\n', 'form'],
    [noDefault, '{access medium:print}\nP\n{access otherwise}\nO\n{access end}\n', 'missing-context']
  ];
  for (const [host, text, code] of cases) {
    const r = resolveAccess(text, { audience: 'public' }, host);
    assert.ok(r.problems.some(p => p.code === code), `${code}: ${JSON.stringify(r.problems)}`);
    assert.doesNotMatch(r.text, /\bO\b|\bo\b|\bN\b|\bR\b|\bE\b|\bP\b|\br\b/, `${code}: nothing of the passage, not even otherwise: ${JSON.stringify(r.text)}`);
    assert.throws(() => accessText(text, { audience: 'public' }, host), AccessError);
  }
  // Problems with the host's declaration leave every passage out and refuse every copy.
  const bad = { conditions: [{ id: 'audience', values: [{ id: 'reviewer', conceal: ['authors', 'shoe-size'] }] }] };
  assert.equal(accessCatalog(bad).problems.length, 1);
  assert.throws(() => accessText('x {access audience:reviewer:"r" | otherwise:"o"}', { audience: 'reviewer' }, bad), /shoe-size/);
  for (const h of [{ conditions: [{ id: 'Bad', values: [] }] }, { defaultCondition: 'nope', conditions: [] }, { conditions: [{ id: 'a', default: 'z', values: [{ id: 'y' }] }] }]) assert.ok(accessCatalog(h).problems.length, JSON.stringify(h));
});

test('malformed, nested, misplaced, and near-miss passages are problems, located by line and column', () => {
  const cases = [
    ['{access audience:reviewer:"a" | otherwise:"b"', /no closing \}/],
    ['{access audience:reviewer:"a}', /closing brace .* no opening one/],
    ['x {access audience:reviewer:"a {access audience:editor:"q"}" | otherwise:"b"} y', /can't be nested/],
    ['{access audience:reviewer}\n{access audience:reviewer:"a" | otherwise:"b"}\n{access end}', /can't be nested/],
    // A second opener starts the next case (Randal, 30 Dec 2026), so a stray end after it leaves that block out too.
    ['{access audience:public}\nS\n{access audience:editor}\nS\n{access end}\nS\n{access end}', /no \{access …\} line before it\. The passage before it is left out too/],
    ['{figure /a.png | caption:"{access audience:reviewer:"x" | otherwise:"y"}"}', /inside another marker/],
    ['Maths $x {access audience:reviewer:"b"}$ here', /inside math/],
    ['<!-- {access audience:reviewer:"b"} -->', /inside math or an HTML comment/],
    ['{access audience:reviewer}\nx', /never closed/],
    ['{access otherwise}', /no \{access …\} line before it/],
    ['{access end}', /no \{access …\} line before it/],
    ['a {access end} b', /no \{access …\} before it in this paragraph/],
    ['a {access audience:reviewer} S', /must end there/],
    ['a {access audience:reviewer}S{access otherwise}o{access otherwise}p{access end}', /second \{access otherwise\}/],
    ['a {access audience:reviewer}S{access audience:reviewer}p{access end}', /given twice/],
    ['a {access audience:reviewer}S{access:otherwise}p{access end}', /Did you mean \{access otherwise\}\?/],
    ['{access-end}', /Did you mean \{access end\}\?/],
    // One paragraph (Randal, 30 Dec 2026): the opener on its own line and the inline end are one inline passage, so the
    // second end is an orphan, and the passage before it is left out with it.
    ['{access audience:reviewer}\nS {access end}\n{access end}', /with no \{access …\} line before it/],
    ['{access audience:reviewer:"a" | audience:reviewer:"b"}', /given twice/],
    ['{access audience:reviewer:a}', /second colon|Quote the wording/],
    ['{access audience:reviewer:"a\n\nb"}', /runs past the end of its paragraph/],
    ['{access}', /Expected who reads it/],
    ['{access case:"x"}', /line of its own|part of the block form/],
    ['{access audience:public}\n{access otherwise}\n{access case: audience:editor}\n{access end}', /otherwise part comes last/],
    ['{access audience:public}\n{access otherwise}\n{access otherwise}\n{access end}', /second \{access otherwise\}/],
    ['{Access audience:reviewer}\nS\n{access end}', /isn’t written exactly/],
    ['{ access audience:reviewer}\nS\n{access end}', /isn’t written exactly/],
    ['{acc\u200bess audience:reviewer}\nS\n{access end}', /isn’t written exactly/],
    ['{access audience:revie\u200bwer}\nS\n{access end}', /invisible character/]
  ];
  for (const [text, re] of cases) {
    const { problems } = findAccess(text, HOST);
    assert.ok(problems.length, `a problem in ${JSON.stringify(text)}`);
    assert.match(problems[0].message, re, JSON.stringify(text));
    assert.ok(problems[0].line >= 1 && problems[0].column >= 1 && problems[0].code);
    assert.throws(() => accessText(text, R, HOST), AccessError);
    assert.doesNotMatch(resolveAccess(text, R, HOST).text, /\bS\b/, 'a near miss never shows what it holds');
  }
  const p = findAccess('Fine.\n\nThen {access audience:reviewer:"a" | otherwise:"b"', HOST).problems[0];
  assert.deepEqual([p.line, p.column], [3, 51]);   // just past the end, where } was wanted
  try { accessText('x\n{access end}', R, HOST); assert.fail(); } catch (e) { assert.match(e.message, /^2:1 /); assert.equal(e.problems.length, 1); }
});

test('code is never read: spans and fences stay as written, for every reader', () => {
  const text = 'A `{access audience:reviewer:"x" | otherwise:"y"}` span.\n\n```\n{access audience:reviewer}\n{access end}\n```\n\n~~~~\n{access a:"b"}\n~~~~\n';
  assert.deepEqual(findAccess(text, HOST).items, []);
  assert.deepEqual(findAccess(text, HOST).problems, []);
  for (const c of [R, P, { audience: 'editor' }]) assert.equal(accessText(text, c, HOST), text);
  assert.equal(resolveAccess('Plain text.\n', R, HOST).text, 'Plain text.\n');
  assert.equal(hasAccess('Plain {cite x}'), false);
});

test('accessText: each reader gets their own wording; omitted text takes its space; blocks keep one blank line', () => {
  const pub = accessText(READABLE, P, HOST), rev = accessText(READABLE, R, HOST), ed = accessText(READABLE, { audience: 'editor' }, HOST);
  assert.match(pub, /^Our earlier study found a small effect/m);
  assert.match(pub, /Code is available on \[GitHub\]\(https:\/\/example\.org\/tool\)\./);
  assert.match(pub, /## Acknowledgements\n\nWe thank the Example Foundation \(grant 0000\)\.\n\nEveryone else reads this\./);
  assert.match(rev, /^An earlier study found a small effect/m);
  assert.match(rev, /Code is available\.\n/);
  assert.match(rev, /as reported, the effect holds\.\n\nAcknowledgements are withheld for review\.\n\nEveryone else reads this\.\n/);
  assert.match(accessText(READABLE, { audience: 'reviewer', medium: 'print' }, HOST), /Reviewers on paper read this\./);
  assert.ok(!/Acknowledgements\n|Example Foundation|GitHub|Our earlier/.test(rev));
  assert.match(ed, /Editors read this\./);
  for (const t of [pub, rev, ed]) assert.equal(accessText(t, R, HOST), t, 'a resolved copy has no passages left');
  assert.equal(accessText('A.\n\n{access audience:public}\nP\n{access end}\n\nB.\n', R, HOST), 'A.\n\nB.\n');
  assert.equal(accessText('{access audience:public}\nP\n{access end}\n\nB.', R, HOST), 'B.');
  assert.equal(accessText('One {access reviewer:"" | otherwise:"two"} three.', R, HOST), 'One three.');
  assert.equal(accessText('One {access reviewer:"" | otherwise:"two"}.', R, HOST), 'One.');
  assert.equal(accessText('X{access editor:"m"}Y', P, HOST), 'XY');
  // The copy maps back to the source (for Go to it).
  const src = 'ab {access reviewer:"RR" | otherwise:"P"} cd';
  const r = resolveAccess(src, R, HOST);
  assert.equal(r.text, 'ab RR cd');
  assert.equal(sourceOffset(r.segments, 3), src.indexOf('RR'));
  assert.equal(sourceOffset(r.segments, 5), src.indexOf('} cd') + 1);
});

test('conceal: restrictive across values; an unknown kind is an error; renderArticle and printDocument honour it', () => {
  const host = { conditions: [{ id: 'audience', values: [{ id: 'public' }, { id: 'reviewer', conceal: ['authors', 'comments'] }, { id: 'editor', conceal: ['versions', 'field:affiliation'] }] }] };
  assert.deepEqual([...concealFor({ audience: ['public', 'reviewer', 'editor'] }, host)].sort(), ['authors', 'comments', 'field:affiliation', 'versions']);
  assert.deepEqual([...concealFor({ audience: ['public'] }, host)], []);
});

test('numbering per copy: a left-out figure or footnote is gone, the rest renumbered, and the check says so', () => {
  const text = `Intro.

{access audience:public}
{figure /uploads/a.png | alt:"Our lab" | caption:"Our lab" | label:fig:lab}

The lab[^1] is ours.

[^1]: At Example University.
{access end}

{figure /uploads/b.png | alt:"Results" | caption:"Results" | label:fig:results}

See {ref fig:results} and {ref fig:lab}.
`;
  const pub = renderArticle(text, { render: md, access: P, conditions: HOST }), rev = renderArticle(text, { render: md, access: R, conditions: HOST });
  assert.match(pub.html, /Figure 2/);
  assert.ok(!/Our lab|Example University/.test(rev.html));
  assert.match(rev.html, /Figure 1/);
  assert.ok(rev.crossref.some(d => d.code === 'ref-missing' && d.label === 'fig:lab'));
  assert.deepEqual(checkReveals(text, { context: R, host: HOST }).findings.filter(h => h.rule === 'numbering').map(h => h.text), ['{ref fig:lab}']);
  const fn = 'Text[^2].\n\n{access audience:public}\n[^2]: Funded by us.\n{access end}\n';
  assert.deepEqual(checkReveals(fn, { context: R, host: HOST }).findings.filter(h => h.rule === 'numbering').map(h => h.text), ['[^2]']);
  // Fails closed in renderArticle too: a passage with a problem is left out and listed in `access` and crossref.
  const bad = renderArticle('a {access region:north:"y" | otherwise:"z"} b', { render: md, access: P, conditions: HOST });
  assert.doesNotMatch(bad.html, /\{access|"y"|\bz\b/);
  assert.ok(bad.access.length && bad.crossref.some(d => d.code === 'access'));
  // No reader context and no defaults: a passage is an error, never drawn as written.
  const none = renderArticle('a {access audience:reviewer:"y" | otherwise:"z"} b', { render: md });
  assert.doesNotMatch(none.html, /\{access|\by\b|\bz\b/);
  assert.ok(none.access.length);
  // A text with no passages draws as before.
  assert.equal(renderArticle('Plain.', { render: md }).access.length, 0);
});

test('earlier spellings are problems with their {access …} rewriting, and what they hold is left out', () => {
  const t = '{anonymous public:"Our \\"own\\" study" | review:"A study"} found.\n\n{only members, editors}\nM\n{otherwise}\nO\n{end only}\n';
  const { problems } = findAccess(t, HOST);
  assert.deepEqual(problems.map(p => p.rewrite?.replace), ['{access audience:reviewer}A study{access otherwise}Our "own" study{access end}', '{access members, editors}', '{access otherwise}', '{access end}']);
  assert.ok(problems.every(p => p.code === 'earlier-spelling'));
  assert.equal(resolveAccess(t, P, HOST).text, 'found.\n');
  let fixed = t;
  for (const p of [...problems].reverse()) fixed = fixed.slice(0, p.rewrite.start) + p.rewrite.replace + fixed.slice(p.rewrite.end);
  const groups = { defaultCondition: 'audience', conditions: [{ id: 'audience', default: 'public', values: [{ id: 'public' }, { id: 'reviewer' }, { id: 'members' }, { id: 'editors' }] }] };
  assert.equal(accessText(fixed, { audience: 'reviewer' }, groups), 'A study found.\n\nO\n');
  assert.equal(accessText(fixed, { audience: 'public' }, groups), 'Our "own" study found.\n\nO\n');
  assert.equal(accessText(fixed, { audience: 'members' }, groups), 'Our "own" study found.\n\nM\n');
  // Without a reviewer value in the catalog, the rewriting names audience:reviewer, which the writer then fixes.
  assert.match(findAccess(t, { conditions: [{ id: 'tier', values: [{ id: 'gold' }] }] }).problems[0].rewrite.replace, /^\{access audience:reviewer\}/);
  const hit = checkReveals(t, { context: R, host: HOST }).findings.find(h => h.rule === 'spelling');
  assert.ok(applyFix(t, hit).text.startsWith('{access audience:reviewer}A study'));
});

test('writing: a phrase inline, more than a phrase as a block; the selector as written', () => {
  assert.equal(writeAlternative('audience:reviewer', 'Our study', 'A study'), '{access audience:reviewer}A study{access otherwise}Our study{access end}');
  // The natural form (Randal, 30 Dec 2026): a lone brace and a backslash at the end are escaped, so the wording never
  // reads as a marker; whole markers are kept; an edit keeps the markers as written.
  for (const v of ['plain', 'say "hi" | x', 'see {cite a | cue:"B 1"} now', 'lone { brace', 'and } too', 'end\\', '']) {
    const w = writeNatural({ 'audience:reviewer': v, otherwise: 'o' });
    const it = findAccess(w, HOST).items[0];
    assert.ok(it && !it.bad && it.natural, w);
    assert.equal(it.options[0].value, naturalValue(v), w);
    assert.equal(resolveAccess(w, { audience: 'public' }, HOST).text, 'o');
  }
  const nat = findAccess('A {access  audience:reviewer}One{access otherwise}Our{access end} z', HOST).items[0];
  assert.equal(writeInline({ 'audience:reviewer': 'Two', otherwise: 'Our' }, nat), '{access  audience:reviewer}Two{access otherwise}Our{access end}');
  assert.equal(writeInline({ 'audience:editor': 'E' }, nat), '{access  audience:reviewer}One{access audience:editor}E{access otherwise}Our{access end}');
  assert.equal(writeAlternative('audience:reviewer', '## Acknowledgements\n\nWe thank X.', ''), '{access audience:reviewer}\n{access otherwise}\n## Acknowledgements\n\nWe thank X.\n{access end}');
  assert.equal(writeBlock({ cases: [{ selector: 'audience:editor', text: 'E' }, { selector: 'audience:reviewer medium:print', text: 'R' }], otherwise: 'O' }),
    '{access case: audience:editor}\nE\n{access case: audience:reviewer medium:print}\nR\n{access otherwise}\nO\n{access end}');
  const was = findAccess('{access reviewer:"One" | otherwise:"Our"  | editor:"n"}', HOST).items[0];
  assert.equal(writeInline({ reviewer: 'Someone', otherwise: 'Our' }, was), '{access reviewer:"Someone" | otherwise:"Our" | editor:"n"}');
  assert.equal(writeInline({ reviewer: null, 'audience:editor medium:print': 'P' }, was), '{access audience:editor medium:print:"P" | otherwise:"Our" | editor:"n"}');
  const d = describePassage(findAccess(PAGE, HOST).items[4], PAGE);
  assert.deepEqual(d.cases.map(c => [c.selector, c.text]), [['audience:editor', 'Editors read this.'], ['audience:reviewer medium:print', 'Reviewers on paper read this.']]);
  assert.equal(d.otherwise, 'Everyone else reads this.');
});

test('chips name the condition and values, and say what they do; merge zones follow the syntax alone', () => {
  const chips = accessChips(PAGE, findAccess(PAGE, HOST));
  // An inline passage: only its syntax is chips; its wordings stay text, between them (#203).
  const inl = findAccess(PAGE, HOST).items[0];
  const inline = chips.filter(c => c.from >= inl.start && c.to <= inl.end);
  assert.deepEqual(inline.map(c => c.text), ['Access: Audience Reviewer “', '” or otherwise “', '”']);
  assert.deepEqual(inline.map(c => PAGE.slice(c.from, c.to)), ['{access audience:reviewer:"', '" | otherwise:"', '"}']);
  assert.equal(inline[0].from, inl.start); assert.equal(inline[2].to, inl.end);
  assert.equal(PAGE.slice(inline[0].to, inline[1].from), 'An earlier study');
  assert.equal(PAGE.slice(inline[1].to, inline[2].from), 'Our earlier study');
  assert.ok(inline.every(c => c.fixed && c.kind === 'access-syntax'), 'the syntax chips can\'t be moved apart');
  assert.equal(inline[0].explain, 'Readers whose audience is Reviewer read “An earlier study”; everyone else reads “Our earlier study”.');
  const natStart = PAGE.indexOf('{access audience:reviewer}reviewer text');
  const block = chips.filter(c => c.from >= PAGE.indexOf('{access case: audience:editor') && c.from < natStart);
  // A natural inline passage: every marker a chip, each wording text between them (Randal, 30 Dec 2026).
  const nat = findAccess(PAGE, HOST).items[5];
  const natChips = chips.filter(c => c.from >= nat.start && c.to <= nat.end && c.kind === 'access-syntax');
  assert.deepEqual(natChips.map(c => c.text), ['Access: Audience Reviewer', 'or Audience Editor', 'otherwise', 'end']);
  assert.deepEqual(natChips.map(c => PAGE.slice(c.from, c.to)), ['{access audience:reviewer}', '{access audience:editor}', '{access otherwise}', '{access end}']);
  assert.equal(PAGE.slice(natChips[1].to, natChips[2].from), 'for editors');
  assert.ok(natChips.every(c => c.fixed && !c.bad));
  // A typo is a problem chip with its fix; an unknown value, with document values allowed, offers to add it.
  const typo = 'A {access audience:editor}e{access:otherwise}o{access end}.';
  const tc = accessChips(typo, findAccess(typo, HOST)).find(c => c.fix);
  assert.deepEqual([typo.slice(tc.from, tc.to), tc.fix.replace, tc.bad], ['{access:otherwise}', '{access otherwise}', true]);
  const bob = 'A {access audience:bob}b{access end}.';
  assert.equal(accessChips(bob, findAccess(bob, { ...HOST, documentValues: true }))[0].fix.label, 'Add bob as an audience in this document');
  assert.equal(accessChips(bob, findAccess(bob, HOST))[0].fix, null, 'no fix where the app doesn\'t allow document values');
  assert.ok(accessChips(bob, findAccess(bob, HOST))[0].bad);
  assert.deepEqual(block.map(c => c.text), ['Access: Audience Editor', 'Or Audience Reviewer · Medium Print', 'Otherwise', 'End of access passage']);
  assert.equal(block[1].explain, 'Otherwise, readers whose audience is Reviewer and whose medium is Print see this passage.');
  assert.ok(chips.every(c => /^access/.test(c.kind) && /Click/.test(c.title)));
  assert.ok(accessChips('{access region:x}\ny\n{access end}\n', findAccess('{access region:x}\ny\n{access end}\n', HOST))[0].bad);
  const base = 'A.\n\n{access members}\n\nG.\n\n{access end}\n\nZ.\n', mine = base.replace('G.', 'G. S.'), theirs = 'A.\n\nG.\n\nZ.\n';
  assert.deepEqual(accessZones(base).filter(e => e.zone).map(e => e.zone), ['access:members']);
  assert.deepEqual(merge3(base, mine, theirs).conflicts, []);
  assert.deepEqual(merge3(base, mine, theirs, { zones: accessZones }).conflicts.map(c => c.kind), ['audience']);
  assert.deepEqual(parseAccess('{access region:x}\ny\n{access end}\n').problems, [], 'zones never depend on the host');
});

test('an inline passage\'s wordings are text between its syntax chips: escapes are small chips, and the text is untouched', () => {
  const t = 'The {access audience:reviewer:"An \\"earlier\\" study {cite x | cue:"X"}" | otherwise:"Our \\\\ study"} found it.\n';
  const it = findAccess(t, HOST).items[0];
  const chips = accessChips(t, findAccess(t, HOST));
  // The chips and the text between them are the passage, byte for byte (Tidy view only draws; nothing is rewritten).
  let at = it.start, rebuilt = '';
  for (const c of chips) { assert.ok(c.from >= at); rebuilt += t.slice(at, c.from) + t.slice(c.from, c.to); at = c.to; }
  assert.equal(at, it.end); assert.equal(rebuilt, it.raw);
  assert.deepEqual(chips.filter(c => c.kind === 'access-escape').map(c => [t.slice(c.from, c.to), c.text]), [['\\"', '"'], ['\\"', '"'], ['\\\\', '\\']]);
  // A citation in a wording is left to its own chip (none of these covers it).
  const cite = t.indexOf('{cite');
  assert.ok(!chips.some(c => c.from <= cite && c.to > cite));
  // A passage that can't be read stays one chip.
  const bad = 'A {access audience:nobody:"x" | otherwise:"y"} b.\n';
  const one = accessChips(bad, findAccess(bad, HOST));
  assert.equal(one.length, 1); assert.ok(one[0].bad);
});

test('the preview is exactly the copy: no marks, whatever the options (Randal, 30 Dec 2026)', () => {
  const ctx = { audience: ['reviewer'] };
  const plain = resolveAccess(PAGE, ctx, HOST);
  assert.equal(plain.shown, undefined);
  // An old caller's `marks` option is ignored: the same copy.
  assert.deepEqual(resolveAccess(PAGE, ctx, HOST, { marks: true }).text, plain.text);
  const opts = { access: ctx, conditions: HOST };
  const html = renderArticle(PAGE, opts).html;
  assert.doesNotMatch(html, /di-access-anchor|di-access-shown|\u2045/);
  assert.equal(renderArticle(PAGE, { ...opts, accessMarks: true }).html, html);
  // A case nobody matches, and the reason in a few words.
  const none = findAccess('{access audience:editor:"E"} x.\n', HOST).items[0];
  assert.equal(accessChoice(none, readerContext(ctx, accessCatalog(HOST)), accessCatalog(HOST)).because, 'no wording matched and there is no otherwise');
});

test('Check anonymity: names, self-citations (flagged, not removed), phrases, sections, sites, fields', () => {
  const text = `# A synthetic paper

Ada Lovelace and G. Hopper wrote this. In our previous work we previously showed it {cite 10.1177/1363460704040142 | cue:"Cox 1995"} and {cite bell-1992-ritual | cue:"Bell 1992"}.
The code is at [the repository](https://github.com/ada-example/tool), not \`Lovelace\` in code. We work at Example University.

{access audience:reviewer:"Hopper" | otherwise:"Lovelace"} again.

{access audience:reviewer}
{access otherwise}
Lovelace thanks nobody here; it is left out.
{access end}

## Funding

This work was supported by the Example Foundation.

## Results

Fine.
`;
  const identity = { names: ['Ada Lovelace', { given: 'Grace', family: 'Hopper' }, 'Cox, Robin'], sites: ['github.com/ada-example'] };
  const host = { ...HOST, conditions: [{ ...HOST.conditions[0], values: HOST.conditions[0].values.map(v => (v.id === 'reviewer' ? { ...v, conceal: [...v.conceal, 'field:affiliation'] } : v)) }, HOST.conditions[1]] };
  const run = t => checkReveals(t, { context: R, host, identity, works, frontMatter: { affiliation: 'Example University' } });
  const { findings: hits, conceal } = run(text);
  assert.ok(conceal.includes('authors'));
  const by = r => hits.filter(h => h.rule === r).map(h => h.text);
  assert.deepEqual(by('name'), ['Ada Lovelace', 'Hopper', 'Hopper']);
  assert.ok(hits.find(h => h.rule === 'name' && h.text === 'Hopper' && h.start > text.indexOf('{access')).fix === null, 'inside this copy\'s wording: change it there');
  assert.deepEqual(by('self-citation'), ['{cite 10.1177/1363460704040142 | cue:"Cox 1995"}']);
  assert.equal(hits.find(h => h.rule === 'self-citation').fix, null, 'self-citations are flagged, never removed');
  assert.deepEqual(by('phrase'), ['our previous work', 'we previously showed']);
  assert.deepEqual(by('section').map(t => t.split('\n')[0]), ['## Funding']);
  assert.deepEqual(by('site'), ['[the repository](https://github.com/ada-example/tool)']);
  assert.deepEqual(by('field'), ['Example University']);
  assert.ok(!hits.some(h => /thanks nobody|`Lovelace`/.test(h.text)));
  // One click each: this copy then no longer has it; the public copy is unchanged.
  let t = text;
  for (const h of hits.filter(x => x.fix).sort((a, b) => b.start - a.start)) { const r = applyFix(t, h); assert.ok(r, h.text); t = r.text; }
  assert.deepEqual(findAccess(t, host).problems, []);
  assert.equal(accessText(t, P, host), accessText(text, P, host));
  assert.deepEqual(run(t).findings.filter(h => h.fix).map(h => h.rule), []);
  assert.ok(!/Ada Lovelace|our previous work|Example Foundation|github\.com\/ada-example|Example University/.test(accessText(t, R, host)));
  assert.equal(applyFix('changed', hits.find(h => h.fix)), null, 'a stale finding is refused');
  // A copy that conceals nothing about authors isn't searched for names.
  assert.ok(!checkReveals(text, { context: P, host, identity }).findings.some(h => h.rule === 'name'));
  assert.equal(concealingSelector(R, host), 'audience:reviewer');
  assert.deepEqual(personNames(['Lovelace, Ada', { name: 'Grace Hopper' }]), [{ full: 'Ada Lovelace', family: 'Lovelace' }, { full: 'Grace Hopper', family: 'Hopper' }]);
  assert.deepEqual(namesFromFrontMatter({ authors: ['Ada Lovelace'] }).map(a => a.family), ['Lovelace']);
});

test('Check anonymity is grayed out only when no copy has anything to check', () => {
  const identity = { names: ['Ada Lovelace'], sites: ['example.org/lab'] };
  const why = (text, o = {}) => revealsToCheck(text, { host: HOST, identity, ...o });
  const clean = '# Masks\n\nMost lines were louder with a mask on.\n';
  assert.equal(why(clean), null);
  assert.equal(why(''), null);
  // The public copy conceals nothing, but the reviewer copy would: the item shows whichever copy is shown.
  for (const t of ['Ada Lovelace counted.', 'In our previous work we counted.', '## Funding\n\nA grant.', 'We thank the Example Foundation.', 'See https://example.org/lab/data.'])
    assert.equal(why(`${clean}\n${t}\n`), 'found', t);
  // A passage, a near miss, an earlier spelling, or a declaration with a problem is always something to check.
  for (const t of ['{access audience:reviewer:"A" | otherwise:"B"}', '{Access audience:reviewer}', '{anonymous "A" | "B"}']) assert.equal(why(`${clean}\n${t}\n`), 'passage', t);
  assert.equal(why(clean, { host: { conditions: [{ id: 'audience', values: [{ id: 'reviewer', conceal: ['nonsense'] }] }] } }), 'passage');
  // No name known: the check can't look for one, and says so. The app's own check: unknown until asked.
  assert.equal(why(clean, { identity: {} }), 'names');
  assert.equal(why(clean, { identity: {}, frontMatter: { author: 'Grace Hopper' } }), null);
  assert.equal(why(clean, { host: { ...HOST, findings: () => [] } }), 'app');
  assert.deepEqual(writersOf({ frontMatter: { author: 'Grace Hopper' }, identity }).map(a => a.family), ['Hopper', 'Lovelace']);
  assert.deepEqual(writersOf(), []);
  // An app whose copies conceal nothing has nothing to check without a passage.
  assert.equal(why(`${clean}\nAda Lovelace counted.\n`, { host: { conditions: [{ id: 'groups', values: [{ id: 'members' }] }] } }), null);
  // Never grayed out while the check would find something, for any one copy.
  const sources = JSON.parse(fs.readFileSync(root + 'test/fixtures/access-cases.json', 'utf8')).cases.map(x => x.source).filter(x => typeof x === 'string');
  assert.ok(sources.length > 20);
  for (const c of sources) for (const audience of HOST.conditions[0].values) for (const medium of HOST.conditions[1].values)
    if (checkReveals(c, { context: { audience: audience.id, medium: medium.id }, host: HOST, identity }).findings.length) assert.ok(why(c), c);
});

test('the app\'s findings are bound to the revision they were made for; stale ones are dropped', () => {
  const text = 'Alpha {access reviewer:"beta" | otherwise:"gamma"} delta.';
  const rev = accessRevision(text, R);
  assert.notEqual(rev, accessRevision(text + ' ', R));
  assert.notEqual(rev, accessRevision(text, P));
  assert.equal(rev, accessRevision(text, { medium: ['web'], audience: 'reviewer' }));
  const copy = resolveAccess(text, R, HOST);
  const got = hostFindings([{ message: 'Links to a restricted page', start: copy.text.indexOf('beta'), end: copy.text.indexOf('beta') + 4 }, { nope: 1 }, { message: '' }], { segments: copy.segments, source: text }, rev);
  assert.equal(got.length, 1);
  assert.equal(text.slice(got[0].start, got[0].end), 'beta');
  assert.equal(got[0].revision, rev);
  const all = checkReveals(text, { context: R, host: HOST, findings: got });
  assert.ok(all.findings.some(h => h.rule === 'host' && h.revision === all.revision));
});

// A page that names people outside its passages: front matter, comments, {author}.
const NAMED = `---
title: A synthetic study
author: Ada Quinn
authors: [Ada Quinn, Jun Park]
affiliation: Example University
---
# A synthetic study

{access audience:reviewer:"An earlier study" | otherwise:"Quinn and Park (2020)"} found a {comment id:k3x9}small{comment end | id:k3x9} effect.

{access audience:reviewer}
Acknowledgements withheld for review.
{access otherwise}
We thank the Example Trust and Mara Ellison.
{access end}

{comment threads}
{"k3x9": {"messages": [{"by": "Mara Ellison", "at": "2026-12-24T10:00:00Z", "text": "How small, Ada Quinn?"}]}}
{comment end}
`;
const NAMES = /Ada|Quinn|Jun Park|Mara Ellison|Example Trust/;

test('a copy as a file leaves out front matter, comments and their authors, and the other readers\' wording', () => {
  const rev = accessCopyText(NAMED, R, HOST);
  assert.doesNotMatch(rev, NAMES);
  assert.doesNotMatch(rev, /\{comment|\{access|^---/m);
  assert.match(rev, /An earlier study found a small effect\./);
  const pub = accessCopyText(NAMED, P, HOST);
  assert.match(pub, /Quinn and Park \(2020\) found a small effect\./);
  assert.doesNotMatch(pub, /withheld|An earlier study|\{comment|How small/);
  assert.equal(accessCopyText(rev, R, HOST), rev);
  assert.equal(accessCopyText('Plain text.\n', R, HOST), 'Plain text.\n');
  assert.throws(() => accessCopyText('{access audience:reviewer}\nWithheld.\n{access otherwise}\nWe thank Ada Quinn.\n', R, HOST), AccessError);
  const late = accessCopy('---\nauthor: Ada Quinn\n---\nA {comment id:k3x9}word{comment end | id:k3x9}.\n\n{access end}\n', R, HOST);
  assert.deepEqual(late.problems.map(p => [p.line, p.column]), [[6, 1]]);
});

test('renderArticle and printDocument: a copy that conceals authors names nobody; counts are the copy\'s', () => {
  const rev = renderArticle(NAMED, { render: md, access: R, conditions: HOST });
  assert.doesNotMatch(rev.html, NAMES);
  assert.doesNotMatch(rev.html, /di-comment|k3x9/);
  assert.match(rev.html, /Example University/, 'only the author fields go: affiliation is not concealed by this host');
  const field = { ...HOST, conditions: [{ ...HOST.conditions[0], values: [{ id: 'public' }, { id: 'reviewer', conceal: ['authors', 'field:affiliation'] }] }, HOST.conditions[1]] };
  assert.doesNotMatch(renderArticle(NAMED, { render: md, access: R, conditions: field }).html, /Example University/);
  assert.doesNotMatch(renderArticle(NAMED, { render: md, access: R, conditions: { conditions: [{ id: 'audience', values: [{ id: 'reviewer', conceal: ['front-matter'] }] }, HOST.conditions[1]] } }).html, /Example University|Ada Quinn/);
  const pub = renderArticle(NAMED, { render: md, access: P, conditions: HOST });
  assert.match(pub.html, /Quinn and Park/);
  assert.doesNotMatch(pub.html, /An earlier study|withheld/);
  assert.equal(rev.words, renderArticle(accessCopyText(NAMED, R, HOST), { render: md }).words);
  assert.ok(rev.words !== pub.words);
  assert.doesNotMatch(renderArticle(NAMED, { render: md, access: R, conditions: HOST, comments: 'mark' }).html, NAMES, 'conceal comments wins over mark');
  const settings = resolveDocument({ article: { page: { footer: { left: '{author}' } } } });
  assert.match(printDocument(NAMED, settings, { render: md, author: 'Ada Quinn', access: P, conditions: HOST }), /Ada Quinn/);
  assert.doesNotMatch(printDocument(NAMED, settings, { render: md, author: 'Ada Quinn', access: R, conditions: HOST }), NAMES);
  assert.throws(() => printDocument('{access audience:reviewer}\nWithheld.\n', settings, { render: md, access: R, conditions: HOST }), AccessError);
  assert.doesNotThrow(() => printDocument('Plain.\n', settings, { render: md }));
});

test('leaks cms.inator found (shared cases too): folded braces, stray closers, unknown options, CR endings, earlier spellings in any case', () => {
  const codes = (t, ctx = P) => resolveAccess(t, ctx, HOST).problems.map(p => p.code);
  const leaks = (t, secret, ctx = P) => assert.ok(!resolveAccess(t, ctx, HOST).text.includes(secret), `${JSON.stringify(t)} shows ${secret}`);
  // Braces written another way: full-width and small forms fold (NFKC) to a marker; the source keeps its bytes.
  for (const [open, close] of [['\uff5b', '\uff5d'], ['\ufe5b', '\ufe5c'], ['{', '\uff5d'], ['\uff5b', '}']]) {
    const t = `A.\n\n${open}access audience:reviewer${close}\nSecret.\n\nMore secret.\n${open}access end${close}\n\nB.\n`;
    assert.deepEqual(codes(t), ['near-miss'], JSON.stringify(t));
    leaks(t, 'Secret'); leaks(t, 'More secret');
    assert.equal(resolveAccess(t, P, HOST).text, 'A.\n\nB.\n');
  }
  assert.deepEqual(codes('Say \uff5baccess audience:reviewer:"x"\uff5d here.'), ['near-miss']);
  assert.equal(resolveAccess('Braces \uff5bwritten\uff5d wide are text.', P, HOST).text, 'Braces \uff5bwritten\uff5d wide are text.');
  assert.ok(hasAccess('\uff5baccess end\uff5d') && hasAccess('{/access}') && hasAccess('{End only}'));
  // Stray closers: problems wherever they are; one after an opener leaves the block unclosed.
  for (const closer of ['{end access}', '{/access}', '{/access studio}', '{ /access }', '{End Access}']) {
    assert.deepEqual(codes(`A.\n\n${closer}\n\nB.\n`), ['near-miss'], closer);
    assert.deepEqual(codes(`A.\n\n{access audience:reviewer}\nSecret.\n${closer}\n\nTail.\n`), ['unclosed', 'near-miss'], closer);
    leaks(`A.\n\n{access audience:reviewer}\nSecret.\n${closer}\n\nTail.\n`, 'Tail');
  }
  // Options after | on any block line: none are read, so each is reported; the bytes stay.
  for (const t of ['{access audience:reviewer | x:1}\nS\n{access end}\n', '{access audience:reviewer}\nS\n{access otherwise | x:1}\nO\n{access end}\n',
    '{access audience:reviewer}\nS\n{access end | x:1}\n', '{access case: audience:editor}\nE\n{access case: audience:reviewer | tone:"dry"}\nS\n{access end}\n']) {
    assert.deepEqual(codes(t), ['unknown-option'], t);
    leaks(t, 'O'); leaks(t, 'S', R);
  }
  // CR and CRLF: read as LF; offsets, raw, and values in the text as written; the copy keeps its endings.
  const crlf = 'A.\r\n\r\n{access audience:reviewer:"one\r\ntwo" | otherwise:"three\r\nfour"} five.\r\n\r\n{access audience:reviewer}\r\nS\r\n{access end}\r\n';
  const found = findAccess(crlf, HOST);
  assert.deepEqual(found.problems, []);
  for (const it of found.items) assert.equal(crlf.slice(it.start, it.end), it.raw);
  assert.equal(found.items[0].options[1].value, 'three\r\nfour');
  assert.equal(found.items[0].options[1].raw, 'otherwise:"three\r\nfour"');
  assert.equal(accessText(crlf, P, HOST), 'A.\r\n\r\nthree\r\nfour five.\r\n');
  assert.equal(accessText(crlf, R, HOST), 'A.\r\n\r\none\r\ntwo five.\r\n\r\nS\r\n');
  assert.equal(accessText('Plain\r\ntext\r', P, HOST), 'Plain\r\ntext\r', 'text with no passages is byte for byte');
  const lone = 'A.\r{access audience:reviewer}\rSecret.\r{access end}\r\rB.\r';
  assert.equal(accessText(lone, P, HOST), 'A.\r\rB.\r', 'a lone CR ends a line, so the marker line is one');
  const p = resolveAccess('A.\r\n\r\n{Access audience:reviewer}\r\nS\r\n{access end}\r\n', P, HOST).problems[0];
  assert.deepEqual([p.code, p.line, p.column, p.start], ['near-miss', 3, 1, 6]);
  assert.equal(accessZones(crlf).find(z => z.zone === 'access:audience:reviewer').start, crlf.indexOf('one'));
  // Earlier spellings in any case: problems, and what they hold is left out.
  for (const t of ['{Only members}\nM\n{End only}\n', '{ONLY members}\nM\n{end Only}\n', '{only members}\nM\n{Otherwise}\nO\n{END ONLY}\n']) {
    assert.ok(codes(t).length && codes(t).every(c => c === 'earlier-spelling'), t);
    leaks(t, 'M'); leaks(t, 'O');
  }
  // An escaped brace is literal text, never a passage (Markdown shows "{access …}" to readers).
  assert.equal(accessText('Type \\{access audience:reviewer} to start.', P, HOST), 'Type \\{access audience:reviewer} to start.');
});

test('the check lists a footnote used inside a passage whose note is defined outside it', () => {
  const t = 'A.\n\n{access audience:reviewer}\nReviewers read a remark.[^r]\n{access end}\n\n[^r]: A remark for reviewers only.\n';
  for (const context of [P, R]) {
    const f = checkReveals(t, { context, host: HOST }).findings.filter(h => h.rule === 'footnote' || h.rule === 'numbering');
    assert.deepEqual(f.map(h => [h.rule, h.text]), [['footnote', '[^r]']], JSON.stringify(context));
    assert.match(f[0].message, /line 3/);
  }
  const inline = 'Text{access audience:reviewer:"" | otherwise:"[^1]"}.\n\n[^1]: Funded by the Example Trust.\n';
  assert.match(checkReveals(inline, { context: R, host: HOST }).findings.find(h => h.rule === 'footnote').message, /as a block/);
  // A note inside the passage, or one also used outside it, is not listed.
  assert.ok(!checkReveals('{access audience:reviewer}\nR.[^r]\n\n[^r]: In.\n{access end}\n', { context: R, host: HOST }).findings.some(h => h.rule === 'footnote'));
  assert.ok(!checkReveals('Out.[^r]\n\n{access audience:reviewer}\nR.[^r]\n{access end}\n\n[^r]: Shared.\n', { context: R, host: HOST }).findings.some(h => h.rule === 'footnote'));
});

test('document values (documentValues: true): read from the front matter, values only, written in one click, never without the option', async () => {
  const { documentValuesIn, withDocumentValues, addDocumentValue, accessCopy, accessCatalog: cat } = await import('../src/editor/access.js');
  const APP = { ...HOST, documentValues: true };
  const flow = '---\ntitle: T\naccess: { audience: [reviewer-2, bob] }\n---\n';
  assert.deepEqual(documentValuesIn(flow).values, { audience: ['reviewer-2', 'bob'] });
  assert.deepEqual(documentValuesIn('---\naccess:\n  audience:\n    - bob\n---\n').values, { audience: ['bob'] });
  const merged = cat(withDocumentValues(APP, flow));
  assert.deepEqual([...merged.conditions.get('audience').values.values()].filter(v => v.document).map(v => v.id), ['reviewer-2', 'bob']);
  assert.deepEqual(merged.problems, []);
  // Without the option the front matter isn't read; a new condition is a problem with the declaration.
  assert.equal(withDocumentValues(HOST, flow), HOST);
  assert.match(cat(withDocumentValues(APP, '---\naccess: { region: [north] }\n---\n')).problems[0].message, /add values, not conditions/);
  // The page: bob reads his wording in a copy, through accessCopy and renderArticle alike.
  const page = flow + 'A {access audience:bob}for bob{access otherwise}for all{access end}.\n';
  assert.equal(accessCopy(page, { audience: 'bob' }, APP).text, 'A for bob.\n');
  assert.equal(accessCopy(page, { audience: 'bob' }, HOST).problems[0]?.code, 'context', 'without the option, bob is no reader');
  assert.match(renderArticle(page, { render: md, access: { audience: ['bob'] }, conditions: APP }).html, /for bob/);
  assert.ok(renderArticle(page, { render: md, access: { audience: ['public'] }, conditions: HOST }).access.some(p => p.code === 'unknown-value'));
  // The fix: one value more, the rest of the front matter as written; a one-line access: stays one line.
  assert.equal(addDocumentValue(flow, 'audience', 'carol'), '---\ntitle: T\naccess: { audience: [reviewer-2, bob, carol] }\n---\n');
  assert.equal(addDocumentValue('---\ntitle: T\n---\n', 'audience', 'bob'), '---\ntitle: T\naccess:\n  audience: [bob]\n---\n');
  assert.equal(addDocumentValue('', 'audience', 'bob'), '---\naccess:\n  audience: [bob]\n---\n');
  const fix = findAccess('A {access audience:bob}b{access end}.', APP).problems[0].fix;
  assert.deepEqual(fix, { label: 'Add bob as an audience in this document', addValues: [{ condition: 'audience', value: 'bob' }] });
  assert.equal(findAccess('A {access audience:bob}b{access end}.', HOST).problems[0].fix, undefined);
});

// One rule for the form (Randal, 30 Dec 2026): markers inside one paragraph are inline, markers each on a line of their
// own are a block, and anything else is `mixed`: left out of every copy, its opener a problem chip, with a fix that
// puts each marker on a line of its own (and, where it can, one that joins the paragraphs). Every in-between state of
// turning an inline passage into a block is one of the three.
test('in-between states of an access passage: inline, block, or mixed with a fix, never unread', () => {
  const states = {
    'all inline': ['A {access audience:reviewer}r{access otherwise}o{access end} z.', 'inline'],
    'opener on its own line, the rest inline in its paragraph': ['A.\n{access audience:reviewer}\nr {access otherwise}o{access end} z.', 'inline'],
    'end on its own line in the paragraph': ['A {access audience:reviewer}r{access otherwise}o\n{access end}\nZ.', 'inline'],
    'middle marker on its own line in the paragraph': ['A {access audience:reviewer}r\n{access otherwise}\no{access end} z.', 'inline'],
    'every marker on its own line, one paragraph': ['A.\n{access audience:reviewer}\nr\n{access otherwise}\no\n{access end}\nZ.', 'block'],
    'every marker on its own line, across paragraphs': ['A.\n\n{access audience:reviewer}\nr\n\nr2\n{access otherwise}\no\n{access end}\n\nZ.', 'block'],
    'open inline, close on its own line in a later paragraph': ['A {access audience:reviewer}r\n\nr2\n{access end}\n\nZ.', 'mixed'],
    'open on its own line, close inline in a later paragraph': ['A.\n\n{access audience:reviewer}\nr\n\nr2 {access end} z.', 'mixed'],
    'open inline, middle on its own line in a later paragraph': ['A {access audience:reviewer}r\n\n{access otherwise}\no{access end} z.', 'mixed'],
    'open on its own line, middle inline in a later paragraph': ['A.\n\n{access audience:reviewer}\nr\n\nso {access otherwise}o\n{access end}\n\nZ.', 'mixed'],
    'open inline, a case on its own line in a later paragraph': ['A {access audience:reviewer}r\n\n{access audience:editor}\ne {access end} z.', 'mixed'],
    'all inline, the end in a later paragraph': ['A {access audience:reviewer}r\n\nr2 {access end} z.', 'mixed'],
    'open inline, every later marker on its own line in later paragraphs': ['A {access audience:reviewer}r\n\n{access otherwise}\no\n\n{access end}\n\nZ.', 'mixed']
  };
  for (const [name, [src, want]] of Object.entries(states)) {
    const found = findAccess(src, HOST);
    assert.equal(found.items.length, 1, `${name}: one passage`);
    const it = found.items[0];
    const form = it.mixed ? 'mixed' : it.kind;
    assert.equal(form, want, name);
    if (want !== 'mixed') {
      assert.deepEqual(found.problems, [], `${name}: no problem`);
      assert.doesNotMatch(accessText(src, P, HOST), /\{access|\br\b/, `${name}: the public copy has neither markers nor the reviewer's words`);
      continue;
    }
    // Mixed: one located problem at the opener, the passage left out of every copy, never read as text.
    assert.deepEqual(found.problems.map(p => p.code), ['mixed'], name);
    const p = found.problems[0];
    assert.equal(p.start, src.indexOf('{access'), `${name}: located at the opener`);
    assert.match(p.message, /is (on a line of its own|inside a line), but .* A passage is inline \(every marker inside one paragraph\) or a block/, name);
    assert.ok(it.bad, `${name}: bad`);
    for (const ctx of [P, R, { audience: ['editor'] }]) {
      const copy = resolveAccess(src, ctx, HOST);
      assert.doesNotMatch(copy.text, /\{access|\br2?\b|\bo\b|\be\b/, `${name}: nothing of the passage in the copy`);
      assert.throws(() => accessText(src, ctx, HOST), AccessError);
    }
    // The chips: the opener is a problem chip with the fix; every other marker is a chip too, marked bad.
    const chips = accessChips(src, found);
    const opener = chips.find(c => c.from <= p.start && c.to > p.start);
    assert.ok(opener?.problem && opener.fix, `${name}: the opener is a problem chip with its fix`);
    assert.equal(opener.fix.label, 'Put each marker on a line of its own');
    assert.equal(chips.filter(c => /^access/.test(c.kind)).length, (src.match(/\{access/g) || []).length, `${name}: a chip per marker`);
    assert.ok(chips.every(c => c.bad), `${name}: every chip is marked`);
    // Each fix reads back as one passage of its form, with no problem, keeps every wording, and a second pass changes
    // nothing (no fix is offered on what it wrote).
    for (const fx of p.fixes) {
      assert.equal(src.slice(fx.start, fx.end), fx.was);
      const fixed = src.slice(0, fx.start) + fx.replace + src.slice(fx.end);
      const back = findAccess(fixed, HOST);
      if (fx.form === 'close') {
        // The passage ends after its paragraph; what the later marker opens is a passage of its own.
        assert.equal(fx.label, 'End it after this paragraph');
        assert.ok(!back.items[0].mixed && back.items[0].raw.endsWith('r{access end}'), name);
        assert.equal(fixed.replace('r{access end}', 'r'), src, `${name}: nothing else changes`);
        continue;
      }
      assert.deepEqual(back.problems, [], `${name}: ${fx.label} reads back clean: ${JSON.stringify(fixed)}`);
      assert.equal(back.items.length, 1);
      assert.equal(back.items[0].kind, fx.form === 'block' ? 'block' : 'inline', `${name}: ${fx.label}`);
      const words = s => s.replace(/\{access[^}]*\}/g, ' ').split(/\s+/).filter(Boolean);
      assert.deepEqual(words(fixed), words(src), `${name}: ${fx.label} keeps every word, in order`);
      if (fx.form === 'block') for (const l of fixed.split('\n')) if (/\{access/.test(l)) assert.match(l, /^\{access [^}]*\}$/, `${name}: each marker on a line of its own`);
      if (fx.form !== 'block') assert.doesNotMatch(fixed.slice(back.items[0].start, back.items[0].end), /\n[ \t]*\n/, `${name}: one paragraph`);
    }
    assert.equal(p.fixes[0].form, 'block', `${name}: the block fix comes first`);
  }
  // The join is offered only where the paragraphs between can be joined (no heading, list, or fence between).
  const listed = findAccess('A {access audience:reviewer}r\n\n- item\n{access end}\n\nZ.', HOST).problems[0];
  assert.equal(listed.code, 'mixed');
  assert.deepEqual(listed.fixes.map(f => f.form), ['block']);
  // Offsets in a CRLF text are in its own bytes.
  const crlf = 'A {access audience:reviewer}r\r\n\r\nr2\r\n{access end}\r\n\r\nZ.';
  const cp = findAccess(crlf, HOST).problems[0];
  assert.equal(cp.code, 'mixed');
  assert.equal(crlf.slice(cp.start, cp.end), '{access audience:reviewer}');
});

// Randal, 31 Dec 2026: text copied from a terminal arrives wrapped, and "we should be allowed any whitespace we want".
test('a marker may be broken across lines: read as if it were on one, and never rewritten', () => {
  const one = '{access audience:reviewer}for reviewers{access audience:editor}for the editor{access otherwise}for everyone else{access end}';
  const broken = '{access\n      audience:reviewer}for reviewers{access\taudience:editor\n}for the editor{access\n  otherwise}for everyone else{access\nend}';
  for (const src of [`A ${broken} z.`, `${broken}\n`, `A ${broken} z.`.replace(/\n/g, '\r\n')]) {
    const found = findAccess(src, HOST);
    assert.deepEqual(found.problems, [], JSON.stringify(src));
    assert.equal(found.items.length, 1);
    assert.equal(found.items[0].kind, 'inline');
    for (const [who, words] of [['reviewer', 'for reviewers'], ['editor', 'for the editor'], ['public', 'for everyone else']]) {
      assert.equal(accessText(src, { audience: [who] }, HOST), src.startsWith('A') ? `A ${words} z.` : `${words}\n`);
    }
    assert.equal(accessChips(src, found).length, 4, 'a chip per marker, over all its lines');
    assert.ok(accessChips(src, found).every(c => !c.bad && !/\n/.test(c.text)));
  }
  assert.equal(accessText(`A ${one} z.`, P, HOST), 'A for everyone else z.');
  // Lines of its own: a block, though its opener takes two lines.
  const block = 'A.\n\n{access audience:reviewer\n  medium:web}\nr\n\nr2\n{access\notherwise}\no\n{access end}\n\nZ.\n';
  const b = findAccess(block, HOST);
  assert.deepEqual([b.problems, b.items.length, b.items[0].kind], [[], 1, 'block']);
  assert.equal(accessText(block, R, HOST), 'A.\n\nr\n\nr2\n\nZ.\n');
  assert.equal(accessText(block, P, HOST), 'A.\n\no\n\nZ.\n');
  // A blank line ends a paragraph, so it can't be inside a marker; and nothing of the passage is shown as chosen.
  const blank = findAccess('A {access\n\naudience:reviewer}r{access end} z.', HOST);
  assert.ok(blank.problems.length > 0);
  assert.throws(() => accessText('A {access\n\naudience:reviewer}r{access end} z.', P, HOST), AccessError);
});

test('a marker that can’t be read never shows the wording after it', () => {
  const src = 'A {access audience:reviewer | x}secret{access end} z.';
  for (const ctx of [P, R]) assert.doesNotMatch(resolveAccess(src, ctx, HOST).text, /secret|\{access/);
  assert.throws(() => accessText(src, P, HOST), AccessError);
});

test('a passage never closed: its marker says so and offers to end it, and later markers are never bare text', () => {
  const block = 'A.\n\n{access audience:reviewer}\nthem.\n\nThe study {access audience:reviewer}found{access otherwise}we found{access end} an effect.\n';
  const found = findAccess(block, HOST), chips = accessChips(block, found);
  const p = found.problems.find(x => x.code === 'unclosed');
  assert.match(p.message, /never closed, so everything after it is left out/);
  assert.equal(chips.length, 4, 'every marker is a chip');
  assert.ok(chips.every(c => c.problem));
  assert.equal(chips[0].fix.label, 'End it after this paragraph');
  const apply = (src, f) => { assert.equal(src.slice(f.start, f.end), f.was); return src.slice(0, f.start) + f.replace + src.slice(f.end); };
  const fixed = apply(block, chips[0].fix);
  assert.equal(fixed, block.replace('them.', 'them.\n{access end}'), 'only {access end} is added');
  assert.deepEqual(findAccess(fixed, HOST).problems, []);
  assert.equal(accessText(fixed, P, HOST), 'A.\n\nThe study we found an effect.\n');
  const inline = 'A {access audience:reviewer}r. \n\nB.\n';
  const q = findAccess(inline, HOST).problems[0];
  assert.equal(apply(inline, q.fix), 'A {access audience:reviewer}r.{access end} \n\nB.\n');
  // Nothing under the marker yet (or only the comments' store, which never goes in a passage): it can end right there,
  // with an empty line for its wording, where the cursor goes.
  for (const tail of ['', '\n', '\n\n', '\n\n{comment threads}\n{"a":{"notes":[]}}\n{comment end}\n']) {
    const last = `A.\n\n{access audience:reviewer}${tail}`, f = findAccess(last, HOST).problems[0].fix;
    assert.equal(f.label, 'End it here');
    assert.equal(apply(last, f), `A.\n\n{access audience:reviewer}\n\n{access end}${tail}`);
    assert.equal(f.replace.slice(0, f.caret), '{access audience:reviewer}\n');
    assert.deepEqual(findAccess(apply(last, f), HOST).problems, []);
  }
});

// Randal, 31 Dec 2026: a second {access otherwise} stayed bare text, with nothing on it saying what was wrong.
test('a marker after {access otherwise} is a problem chip with its fixes, in a block, inline, or mixed', () => {
  const A = '{access audience:reviewer}', O = '{access otherwise}', E = '{access end}', next = '\n\n## Method\n\n{access audience:editor}\nFor the editor.\n{access end}\n';
  const fix = (src, f) => { assert.equal(src.slice(f.start, f.end), f.was); return src.slice(0, f.start) + f.replace + src.slice(f.end); };
  const markers = s => (s.match(/\{access/g) || []).length;
  for (const [name, src, want] of [
    ['block', `X.\n\n${A}\nr\n${O}\no\n${O}${next}`, `X.\n\n${A}\nr\n${O}\no\n${E}${next}`],
    ['mixed', `X.\n\n${A}r${O} o\n${O}${next}`, `X.\n\n${A}r${O} o\n${E}${next}`],
    ['never closed', `X.\n\n${A}\nr\n${O}\no\n${O}\n`, `X.\n\n${A}\nr\n${O}\no\n${E}\n`],
    ['inline', `X ${A}r${O}o${O} z.\n`, `X ${A}r${O}o${E} z.\n`]]) {
    const found = findAccess(src, HOST), chips = accessChips(src, found), at = src.lastIndexOf(O);
    assert.equal(chips.length, markers(src), `${name}: a chip per marker, none bare text`);
    const second = chips.find(c => c.from === at);
    assert.match(second.problem, /A second \{access otherwise\}/, name);
    assert.deepEqual(second.fixes.map(f => f.label), ['Change it to {access end}', 'Take this marker out'], name);
    assert.equal(fix(src, second.fix), want, name);
    assert.deepEqual(findAccess(want, HOST).problems, [], `${name}: fixed`);
    for (const ctx of [P, R]) assert.throws(() => accessText(src, ctx, HOST), AccessError, `${name}: no copy until it is fixed`);
  }
  // Its passage is closed already: the second one is one too many.
  const closed = `X.\n\n${A}\nr\n${O}\no\n${O}\no2\n${E}\n`, extra = accessChips(closed, findAccess(closed, HOST)).find(c => c.problem);
  assert.deepEqual(extra.fixes.map(f => f.label), ['Take this marker out']);
  assert.equal(fix(closed, extra.fix), `X.\n\n${A}\nr\n${O}\no\no2\n${E}\n`);
  // An opener after otherwise: the passage before it was never ended.
  const ran = `X.\n\n${A}\nr\n${O}\no\n\n{access audience:editor}\ne\n${E}\n`, opener = accessChips(ran, findAccess(ran, HOST)).find(c => c.problem);
  assert.equal(opener.fix.label, 'End the passage before it');
  assert.deepEqual(findAccess(fix(ran, opener.fix), HOST).problems, []);
  assert.equal(accessText(fix(ran, opener.fix), P, HOST).includes('e\n'), false);
});

// Randal, 31 Dec 2026: a step printed in the terminal as "{access, then Enter" was typed as printed, comma and all.
test('a stray comma or semicolon after {access is a typo with its fix, over a line break too, and shows no wording', () => {
  for (const [typo, meant] of [['{access,\naudience:reviewer}', '{access audience:reviewer}'], ['{access; audience:reviewer}', '{access audience:reviewer}'], ['{access, audience:reviewer}', '{access audience:reviewer}']]) {
    const src = `A ${typo}one{access otherwise}two{access end} z.\n`, chips = accessChips(src, findAccess(src, HOST));
    assert.match(chips[0].problem, /Did you mean \{access audience:reviewer\}\?/, typo);
    assert.equal(chips.length, 3, `${typo}: a chip per marker`);
    for (const ctx of [P, R]) assert.doesNotMatch(resolveAccess(src, ctx, HOST).text, /one|two|\{access/, typo);
    const f = chips[0].fix, fixed = src.slice(0, f.start) + f.replace + src.slice(f.end);
    assert.equal(f.replace, meant);
    assert.deepEqual(findAccess(fixed, HOST).problems, []);
    assert.equal(accessText(fixed, P, HOST), 'A two z.\n');
  }
});

test('no chip over a marker still being typed, at any letter: it would take in the words after it', () => {
  for (const whole of ['{access,\naudience:reviewer}', '{access:otherwise}', '{Access audience:reviewer}', '{access\naudience:reviewer}']) {
    for (let k = 1; k < whole.length; k++) {
      const src = `Before ${whole.slice(0, k)} the rest of the line.\nMore.\n`;
      assert.deepEqual(accessChips(src, findAccess(src, HOST)), [], JSON.stringify(whole.slice(0, k)));
    }
  }
});

test('a block of several cases, described and written again, is the same bytes: each marker keeps its form', () => {
  for (const [a, b] of [['', ''], ['case: ', 'case: '], ['', 'case: '], ['case: ', '']]) {
    const src = `{access ${a}audience:reviewer}\nR.\n{access ${b}audience:editor}\nE.\n{access otherwise}\nP.\n{access end}`;
    const it = findAccess(src, HOST).items[0], d = describePassage(it, src);
    assert.equal(writeBlock({ cases: d.cases, otherwise: d.otherwise, form: d.form }), src);
  }
  // Without a form of its own, as before.
  assert.equal(writeBlock({ cases: [{ selector: 'audience:reviewer', text: 'R.' }, { selector: 'audience:editor', text: 'E.' }] }), '{access case: audience:reviewer}\nR.\n{access case: audience:editor}\nE.\n{access end}');
});
