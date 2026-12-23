# Merging and comparing versions of prose (proposal, 24 Dec 2026)

Status: **a proposal for Randal, with the pure core built** (`src/editor/merge.js`, tested in `test/merge.test.js`).
No merge view yet, and nothing in the editor calls it yet. Nothing here changes what a block reads or writes in a
page, and the data contract is untouched: the merge works on the page's text as it is.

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

**Spacing.** Where both sides changed only the spacing of the same stretch differently (each rewrapped a paragraph
their own way), mine is kept and the result counts it (`spacing`), for the merge view to mention. A paragraph one
side deleted and the other only rewrapped is deleted.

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

A conflict is **never resolved silently** (CLAUDE.md: nothing guessed silently). Until a person decides, the merged
text holds **mine** there (the writer's own words stay in front of them), and `conflicts` says exactly where.

## 4. The merge view

A panel in the preview's place, like Versions, titled "Merge: your text and the version saved at 14:10 by Ana".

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
- **Finishing:** Save stays off while a conflict is undecided ("2 conflicts to decide"). Leaving the merge with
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

## 6. Comparing any two versions

`compare(a, b)` is the same engine two ways: paragraphs aligned (moves found), then words, with atoms whole, and
every block and part carrying its ranges in both texts. The Versions panel's "Compare two…" uses it for **any two
versions**, not only a version against now; the merge view uses it for its highlights; and **searching versions**
("Find in versions…", `docs/versions-and-save.md` section 8) can show where in each version the words appear and
when they first came and went, from the same ranges. The panel's `compareVersions` stays as it is until the merge
view is built; then it can draw from `compare` (question 5).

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

- `merge3(base, mine, theirs, { within, maxWork })` → `{ text, clean, conflicts, sources, spacing, simplified }`.
  Each conflict: `{ id, kind, base, mine, theirs, regions: [{ start, end, text: { base, mine, theirs, both } }] }`.
  A region's `text` is what to put at `[start, end)` for each choice, separators included, so any choice leaves
  paragraphs apart. A move has two regions (one at each place).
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
nothing), the budget, and `compare`.

## 9. Not now

- The merge view, and calling the merge from Save, `subscribe`, and Restore (next, after Randal's answers).
- Merging inside a marker option by option, a table cell by cell, or front matter field by field (question 3).
- Live editing together; this is the "level 2" of the roadmap's Editing together, done the prose way.
- More than three versions at once (merge pairwise).

## 10. Questions for Randal

1. **How close is too close?** Two people change different words of the same sentence: merge them, or ask?
   Recommended: ask (sentence level, the default); a sentence is the smallest thing a writer reads as a whole.
2. **While undecided,** the text shows yours at each conflict and Save waits until all are decided. Right, or would
   you rather Save with conflicts left (yours kept) and come back to them?
3. **Markers, tables, and front matter:** a citation whose page one person changed and whose cue the other did is a
   conflict today. Merge such things option by option (and tables by cell, front matter by field), or keep them whole?
4. **Spacing:** when both rewrap the same paragraph differently, keep yours and say so (as now), or ask?
5. **The Versions panel:** move its comparison onto `compare` (markers shown whole, any two versions) when the merge
   view is built?
6. **A clean merge from someone else's newer version:** show it collapsed for one click (recommended), or apply it
   with a notice and Undo?
