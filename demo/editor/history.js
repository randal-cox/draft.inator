// draft.inator demo: a made-up history of the masks essay, for Tools → Compare versions… and Tools → Who wrote what
// (?sample=history). Everyone in it is fictional. It is built from scripted edits, so it is the same every time
// (test/authorship.test.js checks that), and readable: each step says who did what.
//
//   Mara Ellison (the essay's author) drafts it, and adds a section.
//   Jun Park adds a paragraph and a table row, then fixes two citations.
//   Ada Quinn deletes a passage and puts new wording in its place (some of it Jun's).
//   Jun and Ada change the same list item at the same time; Mara merges them, writing the item herself.
//   A version set aside in a browser that didn't say who was writing adds a sentence: its words stay unknown.
//   Jun and Ada change the same sentence at the same time again; Mara merges them, choosing Jun's.
//   Review bot (a model) suggests new wording for a line; Mara accepts it (the bot composed it, Mara accepted it).
//   Ada moves Jun's paragraph below the quotation (it stays Jun's).
//
// Plain JavaScript with no browser or Node APIs: buildHistory(sample) takes the essay's text (demo/editor/sample.md).
import { merge3, resolve } from '../../src/editor/merge.js';

export const PEOPLE = Object.freeze({
  mara: Object.freeze({ id: 'mara-ellison', name: 'Mara Ellison', kind: 'human', basis: 'declared' }),
  jun: Object.freeze({ id: 'jun-park', name: 'Jun Park', kind: 'human', basis: 'declared' }),
  ada: Object.freeze({ id: 'ada-quinn', name: 'Ada Quinn', kind: 'human', basis: 'declared' }),
  bot: Object.freeze({ id: 'review-bot', name: 'Review bot', kind: 'model', basis: 'declared' })
});

/** Replace `find` with `put`; `find` must be there exactly once, so the script can't drift from the sample unseen. */
export function edit(text, find, put) {
  const at = text.indexOf(find);
  if (at < 0 || text.indexOf(find, at + 1) >= 0) throw new Error(`history.js: expected exactly one “${find.slice(0, 60)}” in the text.`);
  return text.slice(0, at) + put + text.slice(at + find.length);
}
const edits = (text, list) => list.reduce((t, [f, p]) => edit(t, f, p), text);

// The essay as it ends up, less what the others add: Mara's first draft is worked out from the sample.
const SECTION_START = '## How many masks?';
const SECTION_END = '{figure /uploads/blue-mask.png';
const JUNS_PARAGRAPH = 'In the harvest rites we watched, the masked dancers spoke only in the third person, and nobody answered them by name.';
const QUOTE = '> The secure base comes first;';

/**
 * The history: versions oldest first, each { id, at, kind, reason, name?, base, restoredFrom?, actor, sources?, text,
 * note }, ids 'h01' and on, and the final text (what the demo opens with).
 * @param {string} sample  The masks essay (demo/editor/sample.md).
 */
export function buildHistory(sample) {
  const versions = [];
  const add = (v) => { const id = 'h' + String(versions.length + 1).padStart(2, '0'); versions.push({ id, ...v }); return id; };
  const text = id => versions.find(v => v.id === id).text;

  // Mara's first draft: no "How many masks?" section, no Initiation row, and two citations without their pages.
  const s = sample.indexOf(SECTION_START), e = sample.indexOf(SECTION_END);
  if (s < 0 || e < s) throw new Error('history.js: the sample has no “How many masks?” section before the blue mask.');
  const section = sample.slice(s, e);
  let draft = sample.slice(0, s) + sample.slice(e);
  draft = edits(draft, [
    ['| Initiation  |     9 |        6 |\n', ''],
    [' | locator:94}', '}'],
    [' | form:narrative | locator:7}', ' | form:narrative}']
  ]);
  const h01 = add({ at: '2026-12-18T10:12:00Z', kind: 'auto', reason: 'pause', base: null, actor: PEOPLE.mara, text: draft, note: 'Mara drafts the essay.' });

  const h02 = add({ at: '2026-12-18T15:40:00Z', kind: 'saved', reason: 'save', name: 'first draft', base: h01, actor: PEOPLE.mara,
    text: edit(text(h01), SECTION_END, section + SECTION_END), note: 'Mara adds “How many masks?”.' });

  const h03 = add({ at: '2026-12-19T14:05:00Z', kind: 'auto', reason: 'pause', base: h02, actor: PEOPLE.jun,
    text: edits(text(h02), [
      ['someone else.\n\n' + QUOTE, 'someone else.\n\n' + JUNS_PARAGRAPH + '\n\n' + QUOTE],
      ['| Mourning    |     4 |        1 |\n', '| Mourning    |     4 |        1 |\n| Initiation  |     9 |        6 |\n']
    ]), note: 'Jun adds a paragraph and a table row.' });

  const h04 = add({ at: '2026-12-19T14:32:00Z', kind: 'saved', reason: 'save', base: h03, actor: PEOPLE.jun,
    text: edits(text(h03), [
      ['cue:"Bell 1992"}', 'cue:"Bell 1992" | locator:94}'],
      [' | form:narrative}', ' | form:narrative | locator:7}']
    ]), note: 'Jun fixes two citations (their pages).' });

  const h05 = add({ at: '2026-12-20T11:00:00Z', kind: 'saved', reason: 'save', name: 'Ada’s pass', base: h04, actor: PEOPLE.ada,
    text: edits(text(h04), [
      ['In the threshold between one state and the next, the wearer is neither who they were nor who they will be',
        'Between one state and the next, the wearer stands at a threshold: no longer who they were, and not yet who they will become'],
      ['and nobody answered them by name.', 'and the crowd answered the mask, never the dancer.']
    ]), note: 'Ada deletes a passage and writes new wording in its place, some of it over Jun’s.' });

  // Jun and Ada, at the same time, from Ada's pass: the same list item, differently.
  const h06 = add({ at: '2026-12-21T09:20:00Z', kind: 'auto', reason: 'pause', base: h05, actor: PEOPLE.jun,
    text: edit(text(h05), 'It marks a time as **set apart**.', 'It marks a time as **set apart** from ordinary days.'), note: 'Jun changes a list item.' });
  const h07 = add({ at: '2026-12-21T09:25:00Z', kind: 'auto', reason: 'pause', base: h05, actor: PEOPLE.ada,
    text: edits(text(h05), [
      ['It marks a time as **set apart**.', 'It marks a time, and a place, as **set apart**.'],
      ['## What a mask does', '## What a mask does, and for whom']
    ]), note: 'Ada changes the same item, and a heading.' });
  const h08 = mergeStep({ add, text, base: h05, mine: h06, theirs: h07, at: '2026-12-21T12:00:00Z', actor: PEOPLE.mara,
    // The conflict is the whole list item, its "- " and line end included: her wording goes in its place.
    choose: c => ({ text: edit(c.mine, 'It marks a time as **set apart** from ordinary days.', 'It marks a time, and a place, as **set apart** from ordinary days.') }),
    note: 'Mara merges them: Ada’s heading, and the item in her own words, from both.' });

  // A version set aside from a tab that closed, in a browser that didn't say who was writing.
  const h09 = add({ at: '2026-12-22T08:05:00Z', kind: 'set-aside', reason: 'recovered', base: h08, actor: null,
    text: edit(text(h08), '{ref tab:speakers} counts who spoke.', '{ref tab:speakers} counts who spoke. Two of the rites were seen only once.'),
    note: 'A kept draft is set aside; nobody is named.' });

  // Jun and Ada again, at the same time: the same sentence.
  const h10 = add({ at: '2026-12-22T10:10:00Z', kind: 'auto', reason: 'pause', base: h09, actor: PEOPLE.jun,
    text: edit(text(h09), '{ref eq:enough} asks for 14 rites', '{ref eq:enough} asks for at least 14 rites'), note: 'Jun changes a sentence.' });
  const h11 = add({ at: '2026-12-22T10:12:00Z', kind: 'auto', reason: 'pause', base: h09, actor: PEOPLE.ada,
    text: edits(text(h09), [
      ['{ref eq:enough} asks for 14 rites', '{ref eq:enough} calls for 14 rites'],
      ['and shows another.', 'and shows another in its place.']
    ]), note: 'Ada changes the same sentence, and a list item.' });
  const h12 = mergeStep({ add, text, base: h09, mine: h10, theirs: h11, at: '2026-12-22T11:30:00Z', actor: PEOPLE.mara,
    choose: () => 'mine', note: 'Mara merges them, choosing Jun’s sentence; Ada’s list item merges on its own.' });

  // Review bot suggests new wording for a line; Mara accepts it.
  const before = 'It hides a face, and shows another in its place.', after = 'It hides one face and offers another in its place.';
  const t13 = edit(text(h12), before, after);
  const at13 = t13.indexOf(after);
  const h13 = add({ at: '2026-12-23T09:30:00Z', kind: 'saved', reason: 'suggestion', base: h12, actor: PEOPLE.mara,
    sources: [{ start: at13, end: at13 + after.length, actor: PEOPLE.bot }], text: t13,
    note: 'Review bot (a model) suggests new wording; Mara accepts it.' });

  // Ada moves Jun's paragraph below the quotation.
  const para = text(h13).slice(text(h13).indexOf('In the harvest rites'), text(h13).indexOf('\n\n' + QUOTE));
  const quoteLine = text(h13).slice(text(h13).indexOf(QUOTE), text(h13).indexOf('\n', text(h13).indexOf(QUOTE)));
  const t14 = edit(text(h13), para + '\n\n' + quoteLine, quoteLine + '\n\n' + para);
  add({ at: '2026-12-23T15:20:00Z', kind: 'auto', reason: 'pause', base: h13, actor: PEOPLE.ada, text: t14, note: 'Ada moves Jun’s paragraph below the quotation.' });

  return { versions, text: t14, people: PEOPLE };
}

// A merge of two versions from one base, settled as `choose(conflict)` says ('mine', 'theirs', or { text }), recorded
// as a version whose `sources` say which stretches came from which side ('mine' is the version's base).
function mergeStep({ add, text, base, mine, theirs, at, actor, choose, note }) {
  const m = merge3(text(base), text(mine), text(theirs));
  const choices = Object.fromEntries(m.conflicts.map(c => [c.id, choose(c)]));
  const r = resolve(m, choices);
  const side = Object.values(choices).find(c => typeof c === 'string');
  const sources = [];
  for (const s of r.sources) {
    // A stretch the person wrote: words that match the other side keep their author there (the base side's carry over anyway).
    const from = s.from === 'chosen' ? side || 'theirs' : s.from;
    if (from === 'theirs') sources.push({ start: s.start, end: s.end, version: theirs });
    else if (from === 'mine' || from === 'both') sources.push({ start: s.start, end: s.end, version: mine });
  }
  return add({ at, kind: 'saved', reason: 'merge', name: 'merged', base: mine, actor, sources, text: r.text, note,
    merged: [mine, theirs], conflicts: m.conflicts.length });
}

/**
 * Put the history in a versions store (the store's add), oldest first, mapping the script's ids to the store's.
 * Returns the store's ids, in order.
 */
export async function seedHistory(store, history) {
  const ids = new Map();
  const map = id => (id == null ? id : ids.get(id) ?? null);
  for (const v of history.versions) {
    const r = await store.add({
      text: v.text, kind: v.kind, reason: v.reason, ...(v.name ? { name: v.name } : {}), base: map(v.base), at: v.at, actor: v.actor,
      ...(v.restoredFrom ? { restoredFrom: map(v.restoredFrom) } : {}), sitting: 'history-' + v.id, key: 'history-' + v.id,
      ...(v.sources ? { sources: v.sources.map(s => (s.version ? { ...s, version: map(s.version) } : s)) } : {})
    });
    ids.set(v.id, r.version.id);
  }
  return [...ids.values()];
}
