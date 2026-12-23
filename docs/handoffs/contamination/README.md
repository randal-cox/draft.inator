# Handoff from the contamination writing desk (Dec 2026)

Randal and Theandra built a local writing desk around draft.inator 0.4.0 for a scientific letter about contamination
("Contamination Explorer 0.1.0", commit `9585e875f0fd85fb4a010061f62a6802243f51b6`, MIT, © Randal Cox). Its Codex
session wrote these notes and handed over the code on 23 Dec 2026. They are parked on this branch (`handoff/contamination`, never merged into main, per Randal: no cruft in the repository) as reference material for
draft.inator, cms.inator, and docs.inator. **None of this code runs in draft.inator**; it's here to read and to reuse
deliberately, with tests, where a design calls for it.

Start with [DRAFT-START-HERE.md](DRAFT-START-HERE.md), then [the engineering handoff](draft-engineering-handoff.md).
Links in those notes to `../editor/…`, `../src/…`, `../test/…`, and other docs point into the original project and don't
resolve here; the files below are the ones worth having at hand.

| File | What it is | Worth reusing for |
|---|---|---|
| `store.mjs` | Immutable snapshots with parent revision, compare-and-swap save (`baseRevision`, 409 on conflict), restore as a new revision (`restoredFrom`), atomic writes, stale-lock recovery, external-edit recovery | The history contract and its tests (cms.inator's Git adapter; docs.inator's local store) |
| `diff.mjs` | Bounded line diff (common ends trimmed, LCS within a cell budget, marked fallback) | A versions panel's comparison |
| `word-comparison.mjs` | Bounded Myers word alignment over visible prose; moved paragraphs; no input text returned | Word-level change views; the "original wording" overlay. Not authorship |
| `audience-text.mjs` | `{anonymous public:"…" \| review:"…"}` selected before rendering; code left literal; nesting rejected | Audience variants (reviewer copies; members-only passages) |
| `js-figure.mjs` | `{figure js:contamination \| …}`: one registered renderer's parameters, validated, serialized with full precision | The Figure renderer registry |
| `pdf.mjs` | Static HTML to PDF through a local Chrome/Chromium, with a fresh profile, limits, output checks, and cleanup | A PDF provider (docs.inator first) |
