# Merging and comparing versions of prose (proposal, 24 Dec 2026)

Status: **the core and the merge view built** (`src/editor/merge.js` and `src/editor/merge-view.js`, tested in
`test/merge.test.js`, `test/merge-view.test.js`, and in a browser by `test/browser/merge-view.check.cjs`), and wired
into the editor: a Save refused with `conflict`, a newer version heard through `subscribe`, and the Versions panel's
Undo this version's changes and Compare two… (docs/editor.md, "Merging"). Randal's answers to the questions (24 Dec)
are in section 10. Nothing here changes what a block reads or writes in a page, and the data contract is untouched: the
merge works on the page's text as it is.

**Updated after cms.inator's review.** cms.inator (a host whose texts have parts for some readers only) found that a
clean merge could make private words public; audience zones (section 3a) fix that. Its other notes are folded into
sections 5, 8, and 10: a host that can't offer a merge, a second round, the host's own items in the merge view, its
view on question 6, and its timings.

**Updated after cms.inator's second review.** It ran 48,000 random merges with its own zones parser: no clean merge
leaks private words now. It found one gap and made two requests, all in section 3a: the check now runs on the text
as held (mine at each conflict) until nothing new is flagged, since a held choice can change who reads paragraphs
outside the conflict; `checkAudience` checks any final text, and is now a rule before Accept and before saving; and a
marker `problem` in any of the texts makes that merge's audience unclear, so nothing either side changed merges
cleanly.

**Updated after cms.inator's third review.** Another 48,000 random merges found two bugs, both fixed and tested.
Conflicts side by side, with no text round them, could join paragraphs onto one line, in the held text and in any
answer (section 8: such a region now carries `join`, and `resolve` works out its separator from the answers before
it). And `checkAudience` checked only one copy of words that stand in the text twice: a paragraph one side moved into
a members' part, left both there and in its old public place, passed; now every copy is checked (section 3a). Section
3a also gains cms.inator's condition on counting an answer as confirming a change, and section 10 records two answers
from Randal: question 4 (re-broken lines keep the writer's breaks) and that condition.

Randal (24 Dec 2026), after versions (#87): merge management when there's a conflict, "like regular code
development", but prose-aware: "turn your attention to the slightly more complicated diffing that contamination did,
since writing isn't as line-based as computer code." Also on his list: comparing two versions, searching versions,
and showing who wrote what and when.

Sources: `docs/versions-and-save.md` (the storage interface, `base`, the `conflict` error, `subscribe`);
`src/editor/versions.js` (the panel's comparison: tokenizer, bounded alignment, paragraph moves); and, on branch
`handoff/contamination`, the desk's `word-comparison.mjs`, `diff.mjs`, `store.mjs`, and
`draft-engineering-handoff.md` sections 4 and 5 (comparison, baselines, "original wording", and provenance).

## 1. Why a line-based merge fails for prose

Git merges three versions (the common **base**, **mine**, and **theirs**) line by line: a line changed on one side
only is taken; a line changed on both is a conflict. Code is written a statement to a line, so that works. Prose isn't:

- **A paragraph is one line, or many, by accident.** Some editors write a paragraph as one 900-character line; others
  wrap at 80 columns. Rewrap a paragraph (or let a tool do it) and every line changes, so any edit by anyone else
  to that paragraph conflicts, and the conflict shows the whole paragraph twice.
- **Two people edit the same sentence.** On one long line, a comma added by one person and a word changed by the
  other, three sentences apart, are one conflict; on wrapped lines, the same two edits may silently merge into a
  sentence neither wrote.
- **Paragraphs move.** Git sees a moved paragraph as deleted in one place and added in another. If the other person
  edited it meanwhile, git either conflicts at both places or keeps the old text at the new place and loses the edit.
- **Markers are not words.** `{cite smith2020 | page:94}`, `$p \ge 0.10$`, `{ref fig:depth}`, `[^1]`, a figure's line,
  `{break page}`, and `{table …}` … `{/table}` must stay whole. A merge that takes `page:95` from one side and
  `cue:"see"` from the other in the middle of one marker writes a marker nobody wrote; one that cuts `$…$` breaks the
  page. Displayed maths, a table, fenced code, and front matter may contain blank lines that are not paragraph
  breaks.
- **Footnotes** have a label (`[^1]:`) and may run on in indented paragraphs; they must move and merge as one thing.

## 2. The approach

A **three-way merge** of base, mine, and theirs, in two levels, on the same words and alignment as the Versions panel
(the desk's tokenizer and bounded Myers alignment, now shared in `src/editor/words.js`).

**1. Paragraphs first.** Each text is split at blank lines, except inside fenced code, front matter, and a
`{table}` … `{/table}`; an indented paragraph (a list item's or a footnote's continuation) stays with the one before.
Paragraphs are compared with their spacing folded, so a rewrapped paragraph is still the same paragraph. Each side is
aligned with base: unchanged paragraphs in order; then changed ones in the same place (sharing a third of their
words, as the panel does); then paragraphs **moved** whole; then ones moved and changed (sharing most of their words).

The two alignments are then merged as sequences of paragraph identities (the diff3 algorithm on identities, not
text): a paragraph both sides kept in place is an anchor, and between anchors each side's insertions, deletions,
and moves are taken from whichever side made them. Because identity, not text, decides the order, a paragraph one
side moved and the other edited ends up **moved and edited**.

**2. Then sentences and words, inside a paragraph both changed.** Each paragraph is cut into tokens: words (numbers
kept whole: `12.5`), runs of space, punctuation, and **atoms**. Each side's edits are found against base, and each
edit is assigned to the base sentence(s) it touches. Edits in different sentences merge; edits touching the same
sentence are compared, and if they're not the same edit, that sentence (only that sentence) is a conflict.
An option, `within: 'word'`, narrows this to the same words, so edits to different words of one sentence merge too
(question 1).

**Atoms are never split.** The tokenizer uses the editor's own finders: `findMath` (crossref.js) for `$…$`, `$$…$$`,
and `{ref …}`; `findTables` (tables.js) for tables, wrapped or bare; breaks.js's line for `{break …}`; and the same
rules as the editor for figure lines, `{cite …}` and every other `{…}` marker (nested braces allowed), fenced and
inline code, footnote marks (`[^1]`) and labels (`[^1]:`), links' addresses, HTML tags, and bare URLs. An atom is one
token: a merge takes it whole from one side or the other, or asks. Blocks on lines of their own (a figure, a table, a
break, displayed maths, code, front matter) are also sentence boundaries.

**Sentences** end at `.`, `!`, `?`, or `…` (after any closing quotes or brackets) before a space and a capital, quote,
or bracket; not after a single letter ("J. Smith", "e.g.") or a common abbreviation ("Fig.", "p.", "et al."). A new
line starting a list item or a quotation starts one too. When unsure it does not split: a longer sentence only means a
person is asked more often, never that something is merged that shouldn't be.

**Spacing.** Where both sides changed only the spacing of a paragraph, differently (each re-broke its lines their own
way, with the same words), the writer's spacing is kept for the whole paragraph, never a mix of the two, without
asking ("this is not a REAL change", Randal, question 4); the result counts it (`spacing`), for the merge view to
mention. Word edits from the other side are still taken, with the writer's line breaks. A paragraph one side deleted
and the other only rewrapped is deleted.

**Bounded work.** The alignment has a work budget. Over it, a paragraph is treated whole (a conflict if both changed
it) and `simplified` says so. A merge never freezes the page and is never wrong to save time.

## 3. What merges on its own, and what a person decides

| Both sides … | Result |
|---|---|
| edited different paragraphs | Merged |
| edited different sentences of one paragraph | Merged |
| made the same edit | Merged once |
| one rewrapped a paragraph, the other edited it | Merged: the new wrapping, with the edit |
| one moved a paragraph, the other edited it | Merged: moved and edited |
| one added or deleted a paragraph the other didn't touch | Merged |
| both added the same paragraph in the same place | Merged once |
| edited the same sentence differently (including one marker's options) | **Conflict** (`edit`) |
| one deleted a paragraph the other edited, or moved | **Conflict** (`delete-edit`) |
| moved the same paragraph to different places, or added the same new paragraph in different places | **Conflict** (`move`) |
| added (or rearranged) different paragraphs at the same place | **Conflict** (`insert`) |
| (with the host's `zones`) wrote words that would land in a different audience, or changed a paragraph's audience while the other changed or moved it, or left marker structure broken; or changed anything at all when a marker problem makes the audience unclear | **Conflict** (`audience`) |

A conflict is **never resolved silently** (CLAUDE.md: nothing guessed silently). Until a person decides, the merged
text holds **mine** there (the writer's own words stay in front of them), and `conflicts` says exactly where.

## 3a. Audience zones: words never change who can read them without a person deciding

Some hosts give parts of a text to some readers only. cms.inator marks them with lines of their own, enforced on its
server:

```
Everyone reads this.

{only members}

Only members read this.

{otherwise}

Everyone else reads this instead.

{end only}
```

A merge that looks only at words can move words across those lines. cms.inator's review found five clean merges that
did. In each, A, G, and Z are paragraphs, G inside a part for members, and S is a new secret sentence or paragraph:

| | Mine | Theirs | Without zones |
|---|---|---|---|
| a | adds S to G | moves G out of the part | G, with S, in the public text |
| b | adds S to G | removes the two markers | the same |
| c | adds S as its own paragraph in the part | removes the two markers | S public |
| d | (no markers in base) puts markers round G | moves G to the top | G public at the top; the markers wrapped round nothing |
| e | deletes the part, markers and all | adds S inside it | S public, where the part was |

**The `zones` option.** `merge3(base, mine, theirs, { zones })`, where `zones(text)` returns
`[{ start, end, zone }]`, supplied by the host, so draft.inator needn't know any markers. Text in no entry is for
everyone. Two more kinds of entry, both optional: `{ start, end, marker: true }` marks a marker line (structure, not
words), and `{ start, end, problem }` reports marker structure the host can't make sense of (an `{end only}` with no
opener, markers wrapped round nothing). Without the option, the merge is exactly as before.

**The rule.** After the ordinary merge, every paragraph it placed on its own is checked: its zones in the merged text
against its zones in base, mine, and theirs. It becomes a conflict of kind **`audience`**, even when the words don't
clash, when:

- words a side wrote (a paragraph it changed or added) would land in a different zone from the one they had in that
  side's text;
- one side changed a paragraph's zone (added, removed, or moved markers round it, or moved it across a boundary) and
  the other changed or moved that paragraph;
- both changed its zone, differently (both wrapped the same paragraph, for different groups); or
- its zone in the merged text is not the one the two sides agree on.

**On the text as held, until nothing new is flagged.** The merged text holds mine at every conflict, and a held
choice can change who reads paragraphs outside the conflict. cms.inator's case: with no blank line between a marker
and its first paragraph, base is `{only editors}` + P · Q · `{otherwise}` + R · `{end only}`. Mine edits P; theirs
changes the line to `{only members, editors}`, moves Q into the `{otherwise}` part, and adds a sentence S to R there.
The first paragraph becomes a conflict holding mine, so the line reads `{only editors}` again, and S (written for
people who are neither members nor editors) would reach members, unmarked. So after each round of conflicts the
text is assembled as held, and both the paragraph rules above and the word-by-word check (`checkAudience`, below)
run on it again; any paragraph either flags becomes an `audience` conflict, and so on until a round flags nothing
new. Flags only grow, so this ends (at worst, one round per paragraph).

**Broken markers make the audience unclear.** A `problem` the host reports in any of the texts (base, mine, theirs,
or the merged text as held) means nobody can be sure who reads what in it. Then every paragraph either side wrote,
changed, or moved, and any whose zone differs between the texts, becomes an `audience` conflict, never a clean merge,
and the conflict's `unclear` names the texts with the problem. (cms.inator found that one side mending a marker while
the other added words merged cleanly, with the words public, when its parser gave only the `problem`.) Only the host
can settle it, by returning zones with no `problem` for that text. **For other hosts:** report broken marker
structure as a `problem`; giving the whole text a zone such as `"unclear"` as well (cms.inator now does both) is
also safe, and either alone is enough.

Last, the merged text is checked as a whole: a `problem` the host reports in it that none of the three versions had
(a marker orphaned, markers left round nothing) is an `audience` conflict too, over the marker lines. Nothing is
guessed: the merge never moves a marker to "fix" it. All five cases above now give an `audience` conflict.

Each `audience` conflict carries `zones: { base, mine, theirs, merged }` (each the list of zones the paragraph's words
are in, `null` for everyone), for the view to say "Your words were for members; here everyone would read them". Its
choices are as for other conflicts (Keep yours, Take theirs, Keep the original, Edit), and **Keep both** is the words
as a merge of both would have them; for a structure problem, Edit or Keep as it is. As everywhere, the merged text
holds yours until a person decides.

**Checking the final text: `checkAudience(base, mine, theirs, text, { zones })`.** The conflicts cover the text as
held; a person's answers, and their own edits, make a different text, and a choice in one conflict can move words
outside it (answering every conflict "mine", or every one "theirs", put words in front of new readers in about 3% of
cms.inator's random texts). `checkAudience` takes any final text and lists what in it changed audience compared
with what each side meant: `{ ok, changes, unclear, problems, simplified }`, each change
`{ start, end, text, why, zones: { base, mine, theirs, text } }` (each zone a name, `null` for everyone, `false` for a
marker line, and left out where that text doesn't have the words). It works word by word: a word a side wrote must
keep the zone it had in that side's text (`why: 'mine'` or `'theirs'`); a word from base must be in the zone the
sides agree on, or the one a side changed it to where only one did (`'moved'`); a word both sides moved to different
zones is always listed (`'both'`); words the same as words elsewhere, now with readers no side meant them for, are
listed (`'elsewhere'`); a `problem` in any of the four texts lists every word a side wrote or changed (`'unclear'`); and
marker structure broken in the final text that no version had is listed (`'problem'`). The person's own words, in no
version, stand where they put them. **Every copy is checked:** words that stand in the text more than once (an
answer of "both" to a move, or a paragraph pasted back) are each held to what the sides did with those words, so a
copy left in its old public place, while one side moved the words into a part for members, is listed (`'moved'`),
and so is a further copy matched to no version (`'elsewhere'`). `AUDIENCE_REASONS` says each `why` in words. Too long to check within the work
budget, the whole text is listed (`'unchecked'`): nothing is assumed.

**The rule: Accept stays off until `checkAudience` passes, or until the person has confirmed each change it lists.**
The merge view runs it on the text after every choice and edit, and lists what it finds with the conflicts ("These
words were for members; here everyone would read them · Keep · Change"). A change inside an `audience` conflict the
person has answered, as shown, counts as confirmed by that answer, **but only if the view told them who would be able
to read it before they answered**: the view must show each choice's audience (from the conflict's `zones`: "Keep
yours: members only · Take theirs: everyone"). An answer given without that shown confirms nothing, and anything
else needs its own confirmation (cms.inator's condition; Randal agreed, section 10). **A host
calls it before saving a merged text** (also one merged by other means, or edited after the view closed), and does
not save while it lists anything unconfirmed.

**Undo one version's changes** (`revert(before, after, current, options)`, which is
`merge3(after, current, before, options)`) uses the same zones: undoing the version that put G in the members part,
after someone added S to G, asks rather than publishing S.

**Audience settings elsewhere are never access control.** The zones only stop a merge from moving words between
audiences without a person deciding; who may read what is the host's server's job (cms.inator's enforces its parts).
An "Audience" setting in draft.inator's details, or a zone in a merge, protects nothing by itself.

## 4. The merge view

A panel in the preview's place, like Versions, titled "Merge: your text and the version saved at 14:10 by Ana".

**As built** (`merge-view.js`), one difference from the sketch below: the text pane keeps the writer's own text,
untouched, until Accept, and the view shows each conflict and what merged (Review what merged) instead of marking the
merged text in the text pane. Each choice is an Undo step in the view; Accept replaces the text as one Undo step. So a
merge left half-way never touches the page, and the writer can go on typing while it is open (the merge is made
again, keeping decisions). Not built yet: markers as chips with what changed ("page 94 → 95"; they show whole, as
deleted and inserted, with their source), and stepping through merged changes one by one (they are listed, collapsed).

- **The merged text** in the text pane, with each conflict marked, and a summary at the top: "14 changes merged,
  2 need you". Next conflict and Previous conflict (also from the keyboard); merged changes can be stepped through
  too, so nothing merged is hidden.
- **Each conflict** shows three columns, or stacked on a narrow screen: **Yours**, **Theirs**, and **What it was**
  (base), with the words that differ highlighted (`<del>` and `<ins>`, so screen readers say "deleted" and
  "inserted", not only colour). Markers show as chips with what changed ("page 94 → 95"), with Show source.
- **Choices:** Keep yours, Take theirs, Keep both (yours then theirs), Keep the original, or Edit (a text box holding
  yours, to write the sentence anew). For a move: Your place or Their place.
- **Keyboard and screen reader:** each conflict is a region with a heading ("Conflict 1 of 2: both changed the same
  sentence"); choices are buttons; `aria-live` announces "Conflict 1 settled: took theirs. 1 left." No inline event
  handlers.
- **Undo:** every choice is one undoable step; Undo after finishing the merge puts back the text as it was before the
  merge (which is also kept as a version, with a new `reason`, `merge`).
- **Finishing:** Save stays off while a conflict is undecided ("2 conflicts to decide"), and Accept stays off until
  `checkAudience` passes or the person has confirmed each change it lists (section 3a). Leaving the merge with
  conflicts left keeps the text with yours in place and the conflicts still marked, never half-written markers in the
  page.

## 5. When it starts, and what the host gives

| When | base | mine | theirs |
|---|---|---|---|
| **Save refused with `conflict`** (cms.inator's draft branch moved on; github.js's `SaveConflict`) | the version the text was edited from (`base`) | the current text | the newer version (`error.newer`) |
| **A newer version heard through `subscribe`** (another tab, person, or the host) | `base` | the current text | the newer version. Offered, not forced: "Ana saved a newer version · Compare · Bring in their changes" |
| **Restore of an older version onto newer text** ("Undo the changes of one version", like `git revert`): bring back what version V had before W changed it, keeping everything since | W | the current text | V |

The host gives the editor **three texts**: the store's `read(base)`, `read(newer)`, and the editor's own text. So a
store that refuses a save with `conflict` must keep (or be able to read) the version named by `base`; the browser
store keeps it unless pruning removed it, so pruning should spare a version while it is the editor's `base`. github.js today throws `SaveConflict` with no text: for KR, the editor keeps the text it
loaded (with its `sha`) as base, and reads the file again for theirs. cms.inator reads both from its draft branch.
None of this is the data contract: it is the storage interface in `docs/editor.md`, which already has what is
needed (`base` on every version, `error.newer` on a `conflict`, and `read`).

A merge that comes out clean still goes through the view, collapsed to its summary ("14 changes merged, none need
you · Review · Accept"), because it changes the writer's text (question 6).

**When the host says a merge isn't possible.** There may be no "theirs": the writer lost access, or the entry was
deleted or moved. Then the editor keeps the writer's text in front of them, with an automatic version of it
wherever one can still be kept (this browser's versions, or the host's recovery copy), so nothing is lost, and says so
plainly ("This entry can't be saved here any more: you no longer have access. Your text is kept."). No merge view
opens. The host says why with the codes the storage interface already has (`docs/editor.md`): `forbidden` (no longer
allowed) or `not-found` (the entry is gone), on the save or on reading the newer version.

**A second round.** Accepting a merge saves the merged text against the newer base (the "theirs" just merged). If
someone saved again meanwhile, that save may be refused too. The view copes:

- If the merge was **accepted** and the save refused, it is simply a new merge: base is the version just merged
  against, mine is the merged text (so every decision already made is in it), theirs the newest. Only what changed
  since comes back, usually nothing that needs the writer.
- If a newer version arrives **while the view is open** (through `subscribe`), the view re-merges the writer's own
  text with the new theirs and carries over each decision whose conflict is still there unchanged (the same base,
  mine, and theirs words at it); a decision whose conflict changed is asked again, with a note ("Ana changed this
  again"). Nothing decided is applied where it no longer fits.

**The host's own items in the merge view.** A host that gives draft.inator only the body (cms.inator) merges its own
fields itself (front matter, including "who can read it"), and those need a person too. Proposed shape: the host
passes `extraItems` when it opens the view, each
`{ id, title, summary, choices: [{ id, label }], chosen, resolved }`, and an `onExtraItem(id, choiceId)` callback.
The view lists them with the text's conflicts (same headings, buttons, and announcements), and **Accept stays off
until every item is resolved** and every conflict decided. The host updates an item with `view.updateExtraItem(id,
{ chosen, resolved, summary })` (it may show its own editor for a field, then mark it resolved). draft.inator never
reads or writes the host's fields.

## 6. Comparing any two versions

`compare(a, b)` is the same engine two ways: paragraphs aligned (moves found), then words, with atoms whole, and
every block and part carrying its ranges in both texts. The Versions panel's "Compare two…" uses it for **any two
versions**, not only a version against now; the merge view uses it for its highlights; and **searching versions**
("Find in versions…", `docs/versions-and-save.md` section 8) can show where in each version the words appear and
when they first came and went, from the same ranges. The panel's `compareVersions` stays as it is until the merge
view is built; then it can draw from `compare` (question 5).

## 6a. How fast

cms.inator measured the core: a text of 400 paragraphs with 40 edits on each side merges in 13 ms; with every
paragraph edited by both, 58 ms. The `zones` check adds the host's `zones` call on the texts, a walk over each
paragraph, and the word-by-word check of the held text, once per round (usually one or two): about 50 ms at that
size, with 40 edits on each side.

## 7. Who wrote what, later

`merge3` returns `sources`: each stretch of the merged text marked `base`, `mine`, `theirs`, `both`, or `conflict`
(and `chosen`, once a person settles one). That is the seed of "who wrote what and when", kept as the desk advises
(handoff section 5): a merge records which version each stretch came from, so its words keep their lineage; **the
person who resolves a merge is the actor of the merge, not the author of the words merged.** With versions' `actor`
and `at`, a stretch from `theirs` reads "Ana, 3 Dec, 14:10"; one from `base` keeps whatever lineage base had. Drawn
through the roadmap's decoration hook, over the host's records, never guessed from writing style; unknown stays
unknown.

## 8. What is built

`src/editor/merge.js`, no DOM:

- `merge3(base, mine, theirs, { within, maxWork, zones })` → `{ text, clean, conflicts, sources, spacing,
  simplified }`. Each conflict: `{ id, kind, base, mine, theirs, regions: [{ start, end, text: { base, mine, theirs,
  both } }] }`; an `audience` one also has `zones` (or `problem`, for broken marker structure, and `problems` when a
  structure problem falls inside another conflict), and `unclear` when a marker problem made it ask.
- `checkAudience(base, mine, theirs, text, { zones })`: what a final text changes in audience (section 3a), with
  `AUDIENCE_REASONS`.
- `revert(before, after, current, options)`: undo one version's changes (section 5), zones included.
  A region's `text` is what to put at `[start, end)` for each choice, separators included, so any choice leaves
  paragraphs apart. A move has two regions (one at each place). Where conflicts stand side by side with no text
  round them, a region also has `join` (the separator to put before it when anything stands before it), and
  `resolve` recomputes its texts from the answers before it, so no answer, in any order, joins two paragraphs.
- `resolve(result, { c1: 'theirs', c2: { text } })` settles some or all conflicts; the rest keep moved ranges.
- `compare(a, b)`; and, for tests and the view, `splitUnits`, `tokenize`, `sentencesOf`, and `alignUnits`.
- `src/editor/words.js`: the tokenizer, word counts, similarity, and bounded alignment, moved out of versions.js
  (which re-exports what it exported before) so both use one copy.

Tests: clean merges (different paragraphs, different sentences, identical edits, rewrap against an edit, additions
and deletions), conflicts (same sentence, edit against delete, a marker's options changed differently, additions in
one place), moves (moved by one and edited by the other, moved to the end, moved and edited by one side, moved by
both, moved against deleted, the same paragraph added in two places), atoms never cut (every marker in every choice's
result was written by some side), sentences, 900 random round trips (`merge3(b, b, x)`, `merge3(b, x, b)`, and
`merge3(b, x, x)` all give exactly `x`, cleanly), 300 random merges (ranges exact, and a second pass changes
nothing), the budget, and `compare`. Audience zones, with a small parser of cms.inator's three marker lines: its five
cases (each an `audience` conflict, never `clean`), both sides wrapping the same paragraph for different groups, an
orphaned marker reported by the host, undoing a version, round trips with zones on, and 200 random merges (ranges
exact; with no markers in sight, exactly the result without zones). After cms.inator's second review: its held-choice
case; a marker problem in base with one side mending it (with a host that gives only the `problem`, and one that
also gives the zone "unclear"), and a problem in mine alone; `checkAudience` on chosen texts; and, on random texts
with parts where every word is written once (so where each word came from is certain), 400 merges in which no word
of the held text reaches new readers outside a conflict, and 800 all-"mine" or all-"theirs" answers in which
`checkAudience` lists every word that does. After cms.inator's third review: its side-by-side case (held text, every
answer, answers one at a time, and an empty answer of one's own), and 1,200 random merges with zones off, on, and
from a host that gives a broken text one zone, in which neither the held text nor answering everything "mine",
"theirs", "both", or "base" joins two paragraphs that are separate in all three texts; both sides re-breaking a
paragraph's lines differently (question 4); its paragraph in the text twice, and a third copy; and random mixed
answers (mine, theirs, both, and base, about 1,700 texts) in which `checkAudience` lists every copy of any word
outside the zone the sides meant for it.

## 9. Not now

- Markers as chips in the merge view ("page 94 → 95"), and stepping through merged changes one at a time.
- "Who wrote what" drawn from `sources` (section 7).
- Merging inside a marker option by option, a table cell by cell, or front matter field by field: later, by Randal's
  answer to question 3 (two people correcting nearby cells of one table shouldn't have to choose one or the other).
- Live editing together; this is the "level 2" of the roadmap's Editing together, done the prose way.
- More than three versions at once (merge pairwise).

## 10. Questions for Randal, and his answers (24 Dec 2026)

1. **How close is too close?** Two people change different words of the same sentence: merge them, or ask?
   Recommended: ask (sentence level, the default); a sentence is the smallest thing a writer reads as a whole.
   **Randal:** the recommendation: a conflict means the same sentence.
2. **While undecided,** the text shows yours at each conflict and Save waits until all are decided. Right, or would
   you rather Save with conflicts left (yours kept) and come back to them?
   **Randal:** yes, keep the writer's text in place and hold Save until all are decided: "at least for now that seems
   safe."
3. **Markers, tables, and front matter:** a citation whose page one person changed and whose cue the other did is a
   conflict today. Merge such things option by option (and tables by cell, front matter by field), or keep them whole?
   **Randal:** whole pieces for now, though it will be annoying: "I correct one cell to 25, Brad corrects a nearby cell
   to something else, and the conflict resolution says it's either one or the other." So merging tables cell by cell,
   and markers option by option, is on the list for later (section 9).
4. **Spacing:** when both rewrap the same paragraph differently, keep yours and say so (as now), or ask?
   **Randal:** keep the writer's line breaks without asking: when both sides only re-break a paragraph's lines
   differently (the same words), "this is not a REAL change". Built (section 2): the writer's spacing is kept for the
   whole paragraph, never a mix of the two sides' breaks, and counted in `spacing`; no conflict.
5. **The Versions panel:** move its comparison onto `compare` (markers shown whole, any two versions) when the merge
   view is built?
   **Randal:** yes, the Versions panel switches to `compare`.
6. **A clean merge from someone else's newer version:** show it collapsed for one click (recommended), or apply it
   with a notice and Undo?
   *A host's view:* cms.inator always wants a clean merge shown before it's accepted, never applied with only a
   notice.
   **Randal:** the recommendation ("your pick is SLICK"): a clean merge is shown collapsed, for one click, before it's
   accepted, matching cms.inator's view.
7. **An answer as confirmation:** does a change `checkAudience` lists inside an `audience` conflict the person
   answered count as confirmed by that answer?
   *A host's view:* cms.inator: only if the view told them who would be able to read it before they answered (the
   view shows each choice's audience).
   **Randal:** yes, with cms.inator's condition (section 3a).
