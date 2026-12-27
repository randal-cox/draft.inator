// Comments ({comment id:…} … {comment end | id:…}, and {comment threads} … {comment end} at the end; comments.js):
// the grammar, round-trip safety (unknown options and JSON keys kept, a second pass changes nothing), id-paired
// anchors in every overlap shape, the problems reported, stripComments and the leak checks (nothing reaches
// renderArticle's HTML or a standalone export), resolve and reopen, and merging concurrent replies.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { Marked } from '../demo/vendor/marked/marked.esm.js';
import { markdownExtras } from '../src/editor/markdown-extras.js';
import * as C from '../src/editor/comments.js';
import { merge3 } from '../src/editor/merge.js';
import { standaloneHTML } from '../src/editor/file-menu.js';
import { reportText } from '../src/editor/report.js';
import { main } from '../tools/cli.js';
import os from 'node:os';
import path from 'node:path';

const root = new URL('..', import.meta.url).pathname;
globalThis.window = globalThis.window || {};
Object.assign(globalThis.window, { DRAFT_WORKS: JSON.parse(fs.readFileSync(root + 'test/fixtures/works.json', 'utf8')) });
const ctx = vm.createContext({ window: globalThis.window });
for (const f of ['src/editor/forms.js', 'src/blocks/citation.js', 'src/blocks/figure.js']) vm.runInContext(fs.readFileSync(root + f, 'utf8'), Object.assign(ctx, { CMS: globalThis.window.CMS }));
const { renderArticle } = await import('../src/editor/editor.js');
const marked = () => { const m = new Marked({ gfm: true }); m.use(markdownExtras(m)); return s => m.parse(s); };

const SECRET = 'This line is a private note for the next person only';
const STORE = `{comment threads}
{
  "c1": {
    "messages": [
      { "by": "Mara Ellison", "at": "2026-12-24T10:00:00Z", "text": "${SECRET}", "mood": "curious" },
      { "by": "Jun Park", "at": "2026-12-24T11:00:00Z", "text": "Agreed, *fix* it." }
    ],
    "priority": "high"
  },
  "c2": {
    "messages": [
      { "by": "Ada Quinn", "at": "2026-12-24T12:00:00Z", "text": "A point comment." }
    ],
    "resolved": { "by": "Ada Quinn", "at": "2026-12-24T12:30:00Z" }
  }
}
{comment end}
`;
const PAGE = `# Title

The {comment id:c1 | color:blue | flag}bell tolls twice{comment end | id:c1} beneath the water.{comment point | id:c2}

\`{comment id:zz}\` in code is text, and so is this:

\`\`\`
{comment id:yy}
\`\`\`

{figure /uploads/a.jpg | alt:"A" | comment:"writer's own note on the figure"}

${STORE}`;

test('the grammar: openers, ends (with | or a space), points, the store, and anything else kept as a problem', () => {
  assert.equal(C.readCommentTag('{comment id:3}').type, 'open');
  assert.equal(C.readCommentTag('{comment id:3}').id, '3');
  assert.equal(C.readCommentTag('{comment end | id:3}').type, 'end');
  assert.equal(C.readCommentTag('{comment end id:3}').id, '3');
  assert.equal(C.readCommentTag('{ comment\n  end |\n  id:k3x9 }').id, 'k3x9');
  assert.equal(C.readCommentTag('{comment point | id:3}').type, 'point');
  assert.equal(C.readCommentTag('{comment threads}').type, 'store');
  assert.equal(C.readCommentTag('{comment end}').type, 'end');
  assert.equal(C.readCommentTag('{comment wibble}').type, 'unknown');
  assert.match(C.readCommentTag('{comment}').problems[0], /needs its id/);
  assert.match(C.readCommentTag('{comment id:"a b"}').problems[0], /isn't a comment id/);
  // Unknown options are read and kept, in order.
  const t = C.readCommentTag('{comment id:3 | color:"blue" | flag | comment:"x"}');
  assert.deepEqual(t.options.map(o => o.raw), ['id:3', 'color:"blue"', 'flag', 'comment:"x"']);
  assert.equal(C.readCommentTag('{commentary id:3}'), null);
  assert.equal(C.readCommentTag('{comment:x}'), null, 'a namespace, not the comment tag');
});

test('finding: anchors and threads; code, HTML comments, and other tags never read; comment: on other tags is not a comment', () => {
  const f = C.findComments(PAGE);
  assert.deepEqual(f.anchors.map(a => [a.id, a.point]), [['c1', false], ['c2', true]]);
  assert.equal(PAGE.slice(f.anchors[0].inner.start, f.anchors[0].inner.end), 'bell tolls twice');
  assert.deepEqual(f.threads.map(t => [t.id, t.open, t.messages.length]), [['c1', true, 2], ['c2', false, 1]]);
  assert.deepEqual(f.problems, []);
  assert.equal(C.findComments('<!-- {comment id:a} -->').anchors.length, 0);
  assert.equal(C.findComments('{figure x | caption:"see {comment id:a}x"}').anchors.length, 0, 'inside another tag');
  assert.equal(C.findComments('$\\text{comment id:a}$').anchors.length, 0, 'inside math');
});

test('round trip: reading changes nothing; the store written again is byte for byte; a second pass changes nothing', () => {
  const f = C.findComments(PAGE);
  assert.equal(C.writeStore(PAGE, f.store.data), PAGE, 'the same data writes the same bytes');
  const once = C.replyTo(PAGE, 'c1', { by: 'Ada Quinn', text: 'Done.', at: '2026-12-24T15:00:00Z' }).text;
  const twice = C.writeStore(once, C.findComments(once).store.data);
  assert.equal(twice, once);
  // Everything but the store's c1 entry is as it was: the anchors' unknown options, the figure's comment:, code.
  assert.equal(once.slice(0, once.indexOf('{comment threads}')), PAGE.slice(0, PAGE.indexOf('{comment threads}')));
  const data = C.findComments(once).store.data;
  assert.equal(data.c1.priority, 'high', 'unknown thread keys kept');
  assert.equal(data.c1.messages[0].mood, 'curious', 'unknown message keys kept');
  assert.deepEqual(data.c2, C.findComments(PAGE).store.data.c2);
});

test('the store kept out of the editing views: splitStore is byte exact', () => {
  const s = C.splitStore(PAGE);
  assert.equal(s.body + s.store, PAGE);
  assert.ok(s.store.startsWith('\n\n{comment threads}'));
  assert.ok(!s.body.includes('{comment threads}'));
  const mid = 'A\n\n{comment threads}\n{}\n{comment end}\n\nB\n';
  assert.deepEqual(C.splitStore(mid), { body: mid, store: '' }, 'a store that is not last stays in the text');
});

test('id-paired anchors: crossing, nested, identical, across paragraphs and boxes, and points', () => {
  const shapes = {
    crossing: '{comment id:3} A {comment id:4} B {comment end id:3} C {comment end id:4}',
    nested: '{comment id:3} A {comment id:4} B {comment end | id:4} C {comment end | id:3}',
    identical: '{comment id:3}{comment id:4}same words{comment end | id:4}{comment end | id:3}',
    paragraphs: '{comment id:3}One.\n\nTwo {comment id:4}three.\n\n{box}\nIn a box{comment end | id:3}.\n{box end}\n\nOut{comment end | id:4}.',
    point: 'A{comment point | id:3} B{comment point | id:4}'
  };
  for (const [name, text] of Object.entries(shapes)) {
    const data = { 3: { messages: [] }, 4: { messages: [] } };
    const full = C.writeStore(text, data);
    const f = C.findComments(full);
    assert.deepEqual(f.anchors.map(a => a.id).sort(), ['3', '4'], name);
    assert.deepEqual(f.problems, [], name);
    if (name === 'crossing') {
      const [a, b] = f.anchors;
      assert.ok(a.start < b.start && b.start < a.end && a.end < b.end, 'they cross');
      assert.equal(full.slice(a.inner.start, a.inner.end), ' A {comment id:4} B ');
    }
    if (name === 'identical') assert.equal(C.stripComments(full.slice(f.anchors[0].inner.start, f.anchors[0].inner.end)), 'same words');
    if (name === 'point') assert.ok(f.anchors.every(a => a.point));
    assert.equal(C.stripComments(full), C.stripComments(text), name);
    assert.ok(!C.hasComments(C.stripComments(full)), name);
  }
  // commentsAt: innermost first.
  const t = '{comment id:a}x {comment id:b}y{comment end | id:b} z{comment end | id:a}';
  assert.deepEqual(C.commentsAt(t, t.indexOf('y')).map(a => a.id), ['b', 'a']);
});

test('problems: an opener with no end, an end with no opener, an id used twice, a missing thread, a thread with no anchor', () => {
  const text = C.writeStore('{comment id:a}open {comment end | id:z} {comment id:b}x{comment end | id:b} {comment point | id:b}', { a: { messages: [] }, b: { messages: [] }, gone: { messages: [] } })
    .replace('{comment threads}', 'and {comment point | id:nothread}\n\n{comment threads}');
  const f = C.findComments(text), says = f.problems.map(p => p.message).join('\n');
  assert.match(says, /\{comment id:a\} has no \{comment end \| id:a\}/);
  assert.match(says, /\{comment end \| id:z\} with no \{comment id:z\}/);
  assert.match(says, /A second comment with id:b/);
  assert.match(says, /The comment nothread has no thread/);
  assert.match(says, /The thread gone has no anchor/);
  assert.ok(f.problems.every(p => p.line >= 1 && p.column >= 1), 'located');
  assert.ok(f.anchors.find(a => a.id === 'a').unclosed, 'kept, as an unclosed anchor');
  assert.ok(f.threads.find(t => t.id === 'gone'), 'an orphan thread is kept');
  assert.equal(C.stripComments(text).includes('{comment'), false, 'all stripped all the same');
});

test('a store that is not JSON is reported, kept as written, and never rewritten', () => {
  const bad = 'Text {comment id:a}x{comment end | id:a}\n\n{comment threads}\n{ "a": { "messages": [ oops ] } }\n{comment end}\n';
  const f = C.findComments(bad);
  assert.match(f.store.error, /aren't valid JSON/);
  assert.ok(f.problems.some(p => /valid JSON/.test(p.message)));
  assert.match(C.replyTo(bad, 'a', { by: 'Mara Ellison', text: 'Hi' }).error, /valid JSON/);
  assert.throws(() => C.writeStore(bad, {}), /valid JSON/);
  assert.equal(C.stripComments(bad), 'Text x\n', 'still never published');
  assert.equal(C.separateStores(bad, bad, bad), null, 'merged as text');
});

test('stripComments: anchors and the store out, everything else byte for byte; an unclosed store fails closed', () => {
  const out = C.stripComments(PAGE);
  assert.equal(out, PAGE.slice(0, PAGE.indexOf('\n\n{comment threads}')).replace('{comment id:c1 | color:blue | flag}', '').replace('{comment end | id:c1}', '').replace('{comment point | id:c2}', '') + '\n');
  assert.ok(out.includes('`{comment id:zz}`') && out.includes('{comment id:yy}'), 'code is never read');
  assert.ok(out.includes('comment:"writer\'s own note on the figure"'), 'the comment: option belongs to its tag');
  assert.equal(C.stripComments('A\n{comment id:a}\nB\n{comment end | id:a}\nC\n'), 'A\nB\nC\n', 'a tag alone on its line goes with the line');
  assert.equal(C.stripComments('Words.\n\n{comment threads}\n{ "a": { "messages": [] } }\nmore that would leak\n'), 'Words.\n');
  assert.equal(C.stripComments('No comments here.'), 'No comments here.');
  // blankComments keeps offsets.
  const b = C.blankComments(PAGE);
  assert.equal(b.length, PAGE.length);
  assert.ok(!b.includes('{comment id:c1'));
});

test('never published: renderArticle and a standalone export hold nothing of the comments; the leak check fails closed', () => {
  const r = renderArticle(PAGE, { render: marked() });
  assert.equal(r.comments, 2);
  assert.deepEqual(C.commentLeaks(r.html, PAGE), []);
  assert.ok(!r.html.includes(SECRET) && !/di-comment|data-di-comment|comment threads/.test(r.html));
  assert.ok(r.html.includes('bell tolls twice'));
  const page = standaloneHTML({ title: 'x', article: r.html });
  assert.doesNotThrow(() => C.assertNoComments(page, PAGE));
  assert.ok(!page.includes(SECRET));
  // The check finds each kind of leak.
  assert.deepEqual(C.commentLeaks(`<p>${SECRET}</p>`, PAGE).map(l => l.kind), ['message']);
  assert.deepEqual(C.commentLeaks('<p>{comment id:c1}</p>').map(l => l.kind), ['tag']);
  assert.deepEqual(C.commentLeaks('<p>x</p>\n{comment threads}').map(l => l.kind), ['store', 'tag']);
  assert.deepEqual(C.commentLeaks('<mark class="di-comment-mark">x</mark>').map(l => l.kind), ['mark']);
  assert.deepEqual(C.commentLeaks('<code>{comment id:c1}</code>'), [], 'code that shows a tag is fine');
  assert.throws(() => C.assertNoComments(`<p>${SECRET}</p>`, PAGE), C.CommentLeakError);
});

test('the editor preview: anchors as empty marker spans, the store and messages still out', () => {
  const r = renderArticle(PAGE, { render: marked(), comments: 'mark' });
  assert.match(r.html, /<span class="di-comment-anchor" data-di-comment="c1" data-di-edge="start"><\/span>bell tolls twice<span class="di-comment-anchor" data-di-comment="c1" data-di-edge="end"><\/span>/);
  assert.match(r.html, /data-di-comment="c2" data-di-edge="point"/);
  assert.ok(!r.html.includes(SECRET) && !r.html.includes('comment threads') && !r.html.includes('DRAFTCM'));
  const p = C.commentPlaceholders('A\n\n{comment id:x}\nB\n\nC\n{comment end | id:x}\n');
  assert.deepEqual(p.marks, [{ kind: 'start', id: 'x' }, { kind: 'end', id: 'x' }]);
  assert.equal(C.commentMarkHTML('<p>DRAFTCMS0X</p>', p.marks), '<span class="di-comment-anchor" data-di-comment="x" data-di-edge="start"></span>');
});

test('adding, replying, resolving, reopening, and deleting', () => {
  let t = 'The bell tolls.\n';
  const a = C.addComment(t, { start: 4, end: 14, by: 'Mara Ellison', text: 'Twice?', at: '2026-12-24T10:00:00Z', id: 'k3x9' });
  assert.equal(a.text, 'The {comment id:k3x9}bell tolls{comment end | id:k3x9}.\n\n{comment threads}\n{\n  "k3x9": {\n    "messages": [\n      { "by": "Mara Ellison", "at": "2026-12-24T10:00:00Z", "text": "Twice?" }\n    ]\n  }\n}\n{comment end}\n');
  t = C.replyTo(a.text, 'k3x9', { by: { id: 'jun-park', name: 'Jun Park', kind: 'human' }, text: 'Three {times}.', at: '2026-12-24T11:00:00Z' }).text;
  const m = C.threadOf(t, 'k3x9').messages[1];
  assert.deepEqual([m.by, m.text, m.actor], ['Jun Park', 'Three {times}.', { id: 'jun-park', kind: 'human' }]);
  assert.ok(t.includes('Three \\u007btimes\\u007d.'), 'braces in a message are escaped, so they can never read as a tag');
  t = C.setResolved(t, 'k3x9', true, { by: 'Ada Quinn', at: '2026-12-24T12:00:00Z' }).text;
  assert.deepEqual(C.threadOf(t, 'k3x9').resolved, { by: 'Ada Quinn', at: '2026-12-24T12:00:00Z' });
  assert.equal(C.threadOf(t, 'k3x9').open, false);
  t = C.setResolved(t, 'k3x9', false, { by: 'Mara Ellison', at: '2026-12-24T13:00:00Z' }).text;
  const th = C.threadOf(t, 'k3x9');
  assert.deepEqual([th.open, th.resolved, th.reopened], [true, null, { by: 'Mara Ellison', at: '2026-12-24T13:00:00Z' }]);
  assert.equal(C.deleteThread(t, 'k3x9').text, 'The bell tolls.\n', 'the words stay; the store goes when empty');
  assert.match(C.addComment('x', { start: 0, end: 1, by: '', text: 'hi' }).error, /name/);
  assert.match(C.addComment('x', { start: 0, end: 1, by: 'Mara Ellison', text: ' ' }).error, /words/);
  // A point; a selection's ends kept outside tags and after a heading's #; inside code refused.
  assert.equal(C.addComment('One two', { start: 3, end: 3, by: 'Mara Ellison', text: 'x', id: 'p' }).text.split('\n')[0], 'One{comment point | id:p} two');
  const h = C.commentInsert('## A heading {cite bell-1992 | cue:"Bell"}', 0, 20, 'h');
  assert.equal(C.applyEdits('## A heading {cite bell-1992 | cue:"Bell"}', h.edits), '## {comment id:h}A heading {cite bell-1992 | cue:"Bell"}{comment end | id:h}');
  assert.match(C.commentInsert('```\ncode\n```', 5, 7, 'c').error, /inside code/);
  // A new id is unique.
  assert.notEqual(C.newCommentId(PAGE, () => 0), 'c1');
  assert.match(C.newCommentId(''), C.COMMENT_ID);
});

test('merging: concurrent replies to one thread are both kept, in time order; a deleted thread someone answered stays', () => {
  const base = 'The {comment id:a}bell{comment end | id:a} tolls.\n\nSecond paragraph here.\n\n' + C.STORE_OPEN + '\n' + C.formatStore({ a: { messages: [{ by: 'Mara Ellison', at: '2026-12-24T10:00:00Z', text: 'Twice?' }] } }) + '\n' + C.STORE_CLOSE + '\n';
  const mine = C.replyTo(base, 'a', { by: 'Jun Park', at: '2026-12-24T11:30:00Z', text: 'Three.' }).text;
  const theirs = C.replyTo(base, 'a', { by: 'Ada Quinn', at: '2026-12-24T11:00:00Z', text: 'Once.' }).text;
  const r = merge3(base, mine, theirs);
  assert.ok(r.clean, 'no conflict');
  assert.deepEqual(C.threadOf(r.text, 'a').messages.map(m => m.by), ['Mara Ellison', 'Ada Quinn', 'Jun Park']);
  // A comment anchored in a paragraph the other side changed keeps its anchor.
  const edited = base.replace('tolls.', 'tolls twice.');
  const commented = C.addComment(base, { start: base.indexOf('Second'), end: base.indexOf('Second') + 6, by: 'Ada Quinn', text: 'New?', id: 'b', at: '2026-12-24T12:00:00Z' }).text;
  const m2 = merge3(base, edited, commented);
  assert.ok(m2.clean);
  assert.ok(m2.text.includes('{comment id:a}bell{comment end | id:a} tolls twice.'));
  assert.ok(m2.text.includes('{comment id:b}Second{comment end | id:b}'));
  assert.deepEqual(C.findComments(m2.text).threads.map(t => t.id), ['a', 'b']);
  assert.deepEqual(C.findComments(m2.text).problems, []);
  // Words edited inside a commented stretch: the anchors stay.
  const inside = merge3(base, base.replace('bell', 'great bell'), mine);
  assert.ok(inside.clean && inside.text.includes('{comment id:a}great bell{comment end | id:a}'));
  // One side deletes the thread, the other answers it: kept, with the answer.
  const gone = C.deleteThread(base, 'a').text;
  const kept = merge3(base, gone, theirs);
  assert.deepEqual(C.threadOf(kept.text, 'a').messages.map(m => m.text), ['Twice?', 'Once.']);
  // Deleted by one side, untouched by the other: gone.
  assert.ok(!C.hasComments(merge3(base, gone, base).text));
  // Resolve and reopen at once: the later wins.
  const res = C.setResolved(base, 'a', true, { by: 'Ada Quinn', at: '2026-12-24T12:00:00Z' }).text;
  const reo = C.setResolved(res, 'a', false, { by: 'Mara Ellison', at: '2026-12-24T13:00:00Z' }).text;
  assert.equal(C.threadOf(merge3(base, res, C.setResolved(base, 'a', false, { by: 'Mara Ellison', at: '2026-12-24T13:00:00Z' }).text).text, 'a').open, true);
  assert.equal(C.threadOf(merge3(res, res, reo).text, 'a').open, true);
  // The same reply added on both sides is kept once.
  assert.equal(C.threadOf(merge3(base, mine, mine).text, 'a').messages.length, 2);
});

test('the report for Copy report', () => {
  const r = C.commentsReport(PAGE, { date: '25 Dec 2026' });
  const text = reportText(r);
  assert.match(text, /On “bell tolls twice” \(open\)/);
  assert.match(text, /Mara Ellison, 24 Dec 2026/);
  assert.match(text, /At a point \(resolved by Ada Quinn/);
  assert.equal(C.commentsReport(PAGE, { resolved: false }).sections.length, 1);
  assert.equal(C.countText(C.findComments(PAGE).threads), '1 comment, 1 resolved');
  assert.match(C.threadSummary(C.findComments(PAGE).threads[0], 20), /^Mara Ellison: This line is a priv…$/);
});

test('draft-inator comments: threads listed from Markdown; built HTML with a comment in it fails', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'di-comments-'));
  fs.writeFileSync(path.join(dir, 'page.md'), PAGE);
  const quiet = { out: () => {}, err: () => {} };
  assert.equal(main(['comments', dir], quiet), 0);
  fs.writeFileSync(path.join(dir, 'page.md'), PAGE.replace('{comment end | id:c1}', ''));
  assert.equal(main(['comments', dir], quiet), 0, 'problems only with --strict');
  assert.equal(main(['comments', '--strict', dir], quiet), 1);
  fs.writeFileSync(path.join(dir, 'page.md'), PAGE);
  fs.writeFileSync(path.join(dir, 'page.html'), renderArticle(PAGE, { render: marked() }).html);
  assert.equal(main(['comments', dir], quiet), 0, 'a clean build passes');
  fs.writeFileSync(path.join(dir, 'leak.html'), '<p>{comment threads}</p>');
  assert.equal(main(['comments', dir], quiet), 1);
  fs.rmSync(dir, { recursive: true });
});

// ---------- Messages' Markdown, a safe subset (parseMessage, messageNodes) ----------
// A tiny stand-in for document, enough for messageNodes and avatarNode: elements with attributes, children, and text.
function fakeDocument() {
  const node = tag => ({
    tagName: tag.toUpperCase(), attrs: {}, children: [], className: '', listeners: {},
    classList: { add() {}, remove() {} }, style: { setProperty() {} },
    setAttribute(k, v) { this.attrs[k] = String(v); }, append(...k) { this.children.push(...k); },
    addEventListener(k, f) { this.listeners[k] = f; },
    set textContent(v) { this.children = [{ text: String(v) }]; },
    get innerHTML() { throw new Error('innerHTML is never used'); }, set innerHTML(v) { throw new Error('innerHTML is never used'); }
  });
  return { createElement: node, createTextNode: t => ({ text: t }) };
}
const html = n => (n.text !== undefined ? n.text.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
  : `<${n.tagName.toLowerCase()}${Object.entries(n.attrs).map(([k, v]) => ` ${k}="${v.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}"`).join('')}>${n.children.map(html).join('')}</${n.tagName.toLowerCase()}>`);
const { messageNodes, avatarNode } = await import('../src/editor/comments-dialog.js');
const shown = text => messageNodes(text, fakeDocument()).map(html).join('');

test('messages: emphasis, strong, code, links, line breaks, and paragraphs; everything else is text', () => {
  assert.equal(shown('Is the bell *visible* from **the** nave?'), '<p>Is the bell <em>visible</em> from <strong>the</strong> nave?</p>');
  assert.equal(shown('_one_ and __two__, snake_case_name'), '<p><em>one</em> and <strong>two</strong>, snake_case_name</p>');
  assert.equal(shown('*a **b** c*'), '<p><em>a <strong>b</strong> c</em></p>');
  assert.equal(shown('***both***'), '<p><strong><em>both</em></strong></p>');
  assert.equal(shown('Use `*not em*` and `` a ` b ``'), '<p>Use <code>*not em*</code> and <code>a ` b</code></p>');
  assert.equal(shown('See [the notes](https://example.com/a_(b)?x=1&y=2).'),
    '<p>See <a href="https://example.com/a_(b)?x=1&amp;y=2" rel="noopener noreferrer" target="_blank">the notes</a>.</p>');
  assert.equal(shown('one\ntwo\n\nthree'), '<p>one<br></br>two</p><p>three</p>');
  assert.equal(shown('\\*kept\\* and 2 * 3 * 4 and **unclosed'), '<p>*kept* and 2 * 3 * 4 and **unclosed</p>');
  assert.equal(shown('# not a heading\n- not a list'), '<p># not a heading<br></br>- not a list</p>');
  assert.equal(C.messagePlain('Is the bell *visible*? See [x](https://a.example) and `y`.\n\nNext.'), 'Is the bell visible? See x and y. Next.');
  assert.match(C.threadSummary({ messages: [{ by: 'Mara Ellison', text: 'Is the bell *visible*?' }] }), /^Mara Ellison: Is the bell visible\?$/);
});

test('messages: injection attempts stay text; only absolute http(s) links become links', () => {
  const attempts = [
    '<script>alert(1)</script>', '<img src=x onerror=alert(1)>', '"><svg onload=alert(1)>', '&lt;b&gt; &amp;',
    '[x](javascript:alert(1))', '[x](JaVaScRiPt:alert(1))', '[x]( javascript:alert(1) )', '[x](data:text/html,<script>alert(1)</script>)',
    '[x](vbscript:msgbox)', '[x](//evil.example/a)', '[x](/relative)', '[x](https://ok.example/"onmouseover="alert(1))',
    '[<img src=x onerror=alert(1)>](https://ok.example)', '*<b>bold</b>*', '`<script>`', '{comment threads}'
  ];
  const kinds = new Set(['text', 'br', 'code', 'em', 'strong', 'link']);
  const walk = (nodes, f) => nodes.forEach(n => { f(n); if (n.children) walk(n.children, f); });
  for (const a of attempts) {
    const tree = C.parseMessage(a);
    walk(tree.flat(), n => {
      assert.ok(kinds.has(n.type), `${a}: only known nodes`);
      if (n.type === 'link') assert.match(n.href, /^https:\/\/ok\.example\//, `${a}: only http(s)`);
    });
    const out = shown(a);
    assert.ok(!/<(script|img|svg|b)\b/i.test(out), `${a}: no markup but ours: ${out}`);
    assert.ok(!/href="(?!https:\/\/ok\.example\/)/.test(out), `${a}: no other link: ${out}`);
  }
  assert.equal(shown('<script>alert(1)</script>'), '<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>');
  assert.equal(shown('[x](javascript:alert(1))'), '<p>[x](javascript:alert(1))</p>');
  assert.equal(C.safeLink('https://a.example/x'), 'https://a.example/x');
  for (const bad of ['javascript:alert(1)', 'data:text/html,x', '//a.example', 'ftp://a.example', 'mailto:a@b.c', 'http:/x']) assert.equal(C.safeLink(bad), '', bad);
});

// ---------- People (people.js) and avatars ----------
test('people: looked up by actor id, then name; initials and color worked out; models marked; unsafe pictures refused', async () => {
  const P = await import('../src/editor/people.js');
  assert.equal(P.initialsOf('Mara Ellison'), 'ME');
  assert.equal(P.initialsOf('Ada'), 'A');
  assert.equal(P.initialsOf('jun park-lee'), 'JL');
  assert.equal(P.initialsOf('  '), '?');
  assert.equal(P.colorIndex('Mara Ellison'), P.colorIndex(' mara ellison '));
  assert.ok(P.colorIndex('Jun Park') >= 0 && P.colorIndex('Jun Park') < P.AVATAR_COLORS);
  const people = { 'mara-ellison': { name: 'Mara Ellison', avatar: '/people/mara.svg' }, 'Jun Park': { initials: 'JP', color: '#0f766e' }, bot: { kind: 'model' } };
  assert.deepEqual(P.personOf('Mara E.', people, { id: 'mara-ellison' }), { name: 'Mara Ellison', initials: 'ME', color: P.colorIndex('Mara Ellison'), avatar: '/people/mara.svg', kind: null, model: false });
  assert.equal(P.personOf('Jun Park', people).color, '#0f766e');
  // US spelling only (Randal, 26 Dec 2026): a person's colour isn't read; the color comes from the name, as with none.
  assert.equal(P.personOf('Jun Park', { 'Jun Park': { colour: '#0f766e' } }).color, P.colorIndex('Jun Park'));
  assert.equal(P.personOf('Jun Park', people).avatar, '');
  assert.equal(P.personOf('Review bot', people, { id: 'bot' }).model, true);
  assert.equal(P.personOf('Someone new', people).initials, 'SN');
  assert.equal(P.personOf({ id: 'x', name: 'Ada Quinn', kind: 'model' }).model, true);
  assert.equal(P.personOf('Ada Quinn', who => (who.name === 'Ada Quinn' ? { avatar: 'https://cdn.example/ada.png' } : null)).avatar, 'https://cdn.example/ada.png');
  assert.equal(P.personOf('Ada Quinn', () => { throw new Error('host failed'); }).initials, 'AQ');
  assert.equal(P.personOf('Ada', { Ada: { avatar: 'javascript:alert(1)' } }).avatar, '');
  for (const bad of ['javascript:alert(1)', 'data:text/html,<b>', 'vbscript:x', 'file:///etc/passwd']) assert.equal(P.avatarURL(bad), '', bad);
  for (const ok of ['/a.png', 'a.svg', 'https://cdn.example/a.jpg', 'blob:https://x/1', 'data:image/png;base64,AAAA', 'data:image/svg+xml,%3Csvg%3E']) assert.equal(P.avatarURL(ok), ok, ok);
  // The avatar: an <img> for a picture, initials otherwise; decorative.
  const pic = avatarNode(P.personOf('Mara', people, { id: 'mara-ellison' }), fakeDocument());
  assert.equal(pic.attrs['aria-hidden'], 'true');
  assert.equal(pic.children[0].tagName, 'IMG');
  assert.equal(pic.children[0].attrs.src, '/people/mara.svg');
  assert.equal(pic.children[0].attrs.alt, '');
  const ini = avatarNode(P.personOf('Jun Park', people), fakeDocument());
  assert.equal(html(ini.children[0]), '<span>JP</span>');
  assert.ok(!('style' in ini.attrs), 'never a style attribute');
});

// ---------- Tags (urgent) ----------
test('tags: urgent on and off, other tags kept in order, round trip, a second pass changes nothing, and merging as a set', () => {
  const text = `A {comment id:c1}word{comment end | id:c1} here.

{comment threads}
{
  "c1": {
    "messages": [
      { "by": "Mara Ellison", "at": "2026-12-24T10:00:00Z", "text": "Check." }
    ],
    "tags": ["later", "x-house"],
    "extra": 1
  }
}
{comment end}
`;
  assert.deepEqual(C.findComments(text).threads[0].tags, ['later', 'x-house']);
  assert.equal(C.findComments(text).threads[0].urgent, false);
  const on = C.setTag(text, 'c1', C.URGENT, true).text;
  assert.deepEqual(C.findComments(on).threads[0].tags, ['later', 'x-house', 'urgent']);
  assert.equal(C.findComments(on).threads[0].urgent, true);
  assert.equal(C.setTag(on, 'c1', C.URGENT, true).text, on, 'a second pass changes nothing');
  assert.ok(on.includes('"extra": 1'), 'unknown keys kept');
  const off = C.setTag(on, 'c1', C.URGENT, false).text;
  assert.equal(off, text, 'off again: byte for byte as it was');
  assert.equal(C.setTag(off, 'c1', C.URGENT, false).text, off);
  // Only urgent: tags goes when it's empty.
  const plain = C.addComment('Words here.', { start: 0, end: 5, by: 'Ada Quinn', text: 'Now!', at: '2026-12-24T10:00:00Z', id: 'u1', tags: ['urgent'] }).text;
  assert.match(plain, /"tags": \["urgent"\]/);
  assert.ok(!C.setTag(plain, 'u1', C.URGENT, false).text.includes('"tags"'));
  // A tags that isn't a list is kept and refused.
  const odd = text.replace('["later", "x-house"]', '"later"');
  assert.match(C.setTag(odd, 'c1', C.URGENT, true).error, /aren't a list/);
  assert.equal(C.findComments(odd).threads[0].tags.length, 0);
  // Merging: one side marks urgent, the other takes "later" off: both happen.
  const theirs = C.setTag(text, 'c1', 'later', false).text;
  const merged = C.mergeStores(C.findComments(text).store.data, C.findComments(on).store.data, C.findComments(theirs).store.data);
  assert.deepEqual(merged.c1.tags, ['x-house', 'urgent']);
  assert.equal(C.commentsReport(on).sections[0].heading, 'On “word” (open, urgent)');
});

test('comparing versions: the threads block out of the text, and its changes said thread by thread and message by message', async () => {
  const { compare } = await import('../src/editor/merge.js');
  const { createContextItems } = await import('../src/editor/context-menu.js');
  const v1 = C.addComment('The masks were carved from driftwood. The bell tolls.\n', { start: 4, end: 21, by: 'Mara Ellison', text: 'Which *wood*?', at: '2026-12-24T10:00:00Z', id: 'k3x9' }).text;
  // storeless: the text without the block (byte for byte otherwise), the block's data beside it; no block, unchanged.
  const s1 = C.storeless(v1);
  assert.equal(s1.text, 'The {comment id:k3x9}masks were carved{comment end | id:k3x9} from driftwood. The bell tolls.\n');
  assert.deepEqual(Object.keys(s1.data), ['k3x9']);
  assert.deepEqual(C.storeless('Plain.\n'), { text: 'Plain.\n', data: {}, error: null });
  // New, reply, resolve, a second new comment, urgent; then reopen, a deleted thread, words lost.
  assert.deepEqual(C.threadChanges('The masks were carved from driftwood. The bell tolls.\n', v1).map(c => c.text), ['New comment by Mara Ellison on “masks were carved”']);
  assert.equal(C.threadChanges('x', v1)[0].detail, 'Which wood?', 'the new words, plain');
  let v2 = C.replyTo(v1, 'k3x9', { by: 'Jun Park', text: 'Oak.', at: '2026-12-24T11:00:00Z' }).text;
  v2 = C.addComment(v2, { start: v2.indexOf('bell'), end: v2.indexOf('bell') + 4, by: 'Ada Quinn', text: 'Which bell?', at: '2026-12-24T11:30:00Z', id: 'r2d5' }).text;
  v2 = C.setResolved(v2, 'r2d5', true, { by: 'Ada Quinn', at: '2026-12-24T12:00:00Z' }).text;
  v2 = C.setTag(v2, 'k3x9', C.URGENT, true).text;
  const ch = C.threadChanges(v1, v2);
  assert.deepEqual(ch.map(c => c.text), ['Comment k3x9: Jun Park replied', 'Comment k3x9 marked urgent', 'New comment by Ada Quinn on “bell”', 'Comment r2d5 resolved by Ada Quinn']);
  assert.deepEqual(ch.map(c => c.kind), ['reply', 'tag', 'new', 'resolved']);
  assert.equal(C.threadChangesText(ch), '4 comment changes');
  assert.equal(C.threadChangesText([]), '');
  let v3 = C.setResolved(v2, 'r2d5', false, { by: 'Jun Park', at: '2026-12-24T13:00:00Z' }).text;
  v3 = C.deleteThread(v3, 'k3x9').text;
  assert.deepEqual(C.threadChanges(v2, v3).map(c => c.text), ['Comment r2d5 reopened by Jun Park', 'Comment k3x9 deleted']);
  const lost = v2.replace(/\{comment id:k3x9\}masks were carved\{comment end \| id:k3x9\}/, 'masks');
  assert.deepEqual(C.threadChanges(v2, lost).map(c => c.text), ['Comment k3x9: its words were deleted']);
  assert.deepEqual(C.threadChanges(v2, v2), [], 'the same text: nothing');
  // A block that can't be read is said once and left in the text (nothing hidden).
  const broken = v1.replace('"messages"', 'messages');
  assert.equal(C.threadChanges(v1, broken)[0].kind, 'unreadable');
  assert.equal(C.storeless(broken).text, broken);
  // Compared without the block: no JSON in any block of the comparison, and a reply alone changes no text.
  const r = compare(C.storeless(v1).text, C.storeless(v2).text);
  assert.ok(!JSON.stringify(r.blocks).includes('"messages"') && !JSON.stringify(r.blocks).includes('comment threads'));
  const onlyReply = C.replyTo(v1, 'k3x9', { by: 'Jun Park', text: 'Oak.', at: '2026-12-24T11:00:00Z' }).text;
  assert.equal(compare(C.storeless(v1).text, C.storeless(onlyReply).text).identical, true);
  // Anchors as chips: what each says; anything else is not one.
  assert.deepEqual(C.anchorChip('{comment id:k3x9}'), { kind: 'start', id: 'k3x9' });
  assert.deepEqual(C.anchorChip('{comment end | id:k3x9}'), { kind: 'end', id: 'k3x9' });
  assert.deepEqual(C.anchorChip('{comment point | id:p}'), { kind: 'point', id: 'p' });
  assert.equal(C.anchorChip('{comment threads}'), null);
  assert.equal(C.anchorChip('{cite bell-1992}'), null);
  // The context menu's comment items are valid registry items (not the editor's own ids).
  const reg = createContextItems();
  reg.add({ id: 'comment', label: 'Comment…', when: () => true, run: () => {} });
  reg.add({ id: 'comment-thread', label: 'Open comment thread', when: () => true, run: () => {} });
  assert.deepEqual(reg.list().map(i => i.id), ['comment', 'comment-thread']);
});
