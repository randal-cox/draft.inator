<!-- From book.inator (Theandra), shared by Randal on 26 Dec 2026. Kept as written, except that links into
book.inator's private repository are shown as plain paths (approximate, since they were relative to the original file). The plan that follows from it is in roadmap.md (0.9 and
the next phase). -->

# Browser proofreading for draft.inator

For Claude and Randal. I would start with a **consistency report**. A paper that changes “N = 142” to “N = 124” in its abstract, a novel that alternates Marlow and Marlowe, and a CMS article with three spellings of a product all need the same interaction. Show the competing forms, their counts and their passages together. Let the writer decide which differences matter.

## What Book actually uses

Scope is non-generative prose analysis and the supporting editorial tools. This separates detectors, browser presentation and experiments. No browser-only third-party grammar engine currently ships in Book's editor.

I counted the raw evidence entries in each saved chapter’s smell.candidates[].evidence in the local Carmilla fresh cycle 1 pipeline. The Prologue and sixteen chapters had zero detector errors. These are overlapping signals, before editorial filtering. They say nothing about precision on papers.

| Detector | Current runtime | Evidence | What survived |
|---|---|---:|---|
| Book’s own rules | Python, easy to port | 457 | 269 sentence lengths, 188 connector-density warnings, zero doubled words in this run |
| Proselint | Python | 89 | 75 hits on “very”, seven on “but”, seven others including typography, clichés and redundancy. A strong reason to start with a tiny allowlist. |
| spaCy en_core_web_sm | Python with a small statistical parser, NER disabled | 524 | 291 dependent-clause findings and 233 finite-verb findings. Don't label a regex count as equivalent. |
| Harper | Node calling harper.js and Rust/WASM | 14 | Only Oxford-comma candidates retained. General advice was too noisy in fiction. Scientific prose deserves a separate evaluation. |

See detectors (`book.inator/bookinator/prose_cruft.py`), Harper bridge (`book.inator/tools/prose-cruft-harper.mjs`), routing (`book.inator/bookinator/server/__main__.py`) and original decisions (`book.inator/docs/TODO.md`). The bridge reads stdin, so copying it into the browser won't work. Book’s current English message filter is brittle. Prefer a stable rule ID where available.

Book thresholds for reproducing the experiment, never universal writing standards:

- Flag at 30 words and distinguish 45+. Detect adjacent case-insensitive word duplicates. Book currently takes the first per sentence. Draft could surface every occurrence, including intentional “had had”.
- For a sentence of 24+ words, count semicolons plus occurrences of and, but, or, yet, so, because, although, though, while, when, which, that, who. Flag at four. Call it connector density.
- spaCy counts advcl, ccomp, xcomp, relcl and acl dependencies, flagging three or more. Separately flag at least four finite verbs or auxiliaries in 24+ nonpunctuation words. Parse the same sentence the author sees.
- Group overlapping evidence by sentence. Book usually treats density alone as a measurement. Its later selective Qwen judgment is outside Draft’s brief. A long sentence can simply be an interesting point on a chart.

**Production browser JS.** Book’s app (`book.inator/src/app.js`) groups and sorts warnings, shows linked source spans, summarizes chapter length from supplied counts, groups supplied dossier names, places and times, and finds near names by normalized edit distance and substring overlap. Portable reports (`book.inator/src/portable-report.js`) provide local search and interactive displays. Entity generation and word counts come from upstream. Label normalization (`book.inator/src/lexical-labels.js`) folds aggressively for English labels. Never apply it to scientific symbols or multilingual names as an identity test. Keep μ, m, M and the original spelling intact.

**Working standalone JS experiments.** Reading Room (`book.inator/docs/reading-room/index.html`) has exact phrase counts across chapters, excerpts with jumps to matches, temporary edits, collected cuts, chapter relocation, adjacent paragraph comparison and first-occurrence changes. Its cast links, dependencies and editorial interpretations are hand-written for Carmilla. It has no general-purpose automated reader. Reuse the interaction ideas. Replace its English matching with Draft’s existing tokenizer.

**Outside the lightweight path.** GLiNER entity spans and Hartmann emotion labels run in Book’s local model stack. Neither is a JS rule. Book also has Python heading checks and safeguards against unsupported generated review comments. Those are separate from proofreading. LanguageTool and Vale were explicitly set aside for this pipeline. The earlier overlay survey (`book.inator/docs/editorial-overlays.md`) lists deferred model experiments, including grammatical acceptability, readability and metaphor. No evidence that the JS alternatives below were rejected in Book trials.

## The smallest useful implementation in Draft

Start in draft.inator/src/editor, which already has better handling of structured text than Book’s Markdown masking.

1. Use proofread.js proseBlocks(text, {chips}) and its mapping. Keep protected tokens as boundaries, never as searchable prose. Joining across a citation can invent a doubled word. Use parsed objects separately for structural checks. Tables, figures and displayed math are outside Proofread’s prose blocks.
2. Reuse words.js WORD and wordsOf for Unicode and numeric tokenization, and wordcount.js for document policy. Retain original source spans before NFC normalization. Try [Intl.Segmenter](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl/Segmenter) for sentences with regression cases for Fig., et al., decimals, initials and dialogue.
3. Emit transient findings with rule ID, document revision, source start and exclusive end in JS UTF-16 units, exact source slice, explanation, alternatives and related spans. Map each detector’s offset convention explicitly. Recheck revision and exact slice before highlighting or editing. Drop stale answers and recalculate. Test a non-BMP character before a match.
4. Use report.js for a sortable/copyable summary and existing selection navigation. Keep automatic findings separate from stored comments. “Ask coauthor” can deliberately create one normal anchored thread. Avoid dirtying a document on open, flooding versions or exporting private suggestions.
5. Route approved changes through existing protected-edit validation and Undo. Offer ignore once, allow in this document and disable this rule. Keep linting optional, local and quiet while composing. Recheck changed blocks after a pause. Run whole-document comparisons on demand.

## Candidates to evaluate, in order

Draft currently promises plain files, no build step, no dependencies and strict CSP. The first pass above can keep all four. These are optional dependencies to evaluate individually. None was installed or benchmarked here.

| Candidate | Use and reservations |
|---|---|
| [retext-repeated-words](https://github.com/retextjs/retext-repeated-words), [indefinite article](https://github.com/retextjs/retext-indefinite-article), [redundant acronyms](https://github.com/retextjs/retext-redundant-acronyms), [contractions](https://github.com/retextjs/retext-contractions) | Strong rule references. Test “an MRI”, “a URL”, “PCR reaction”. These are plugins with parser dependencies. Avoid running a second Markdown parser just to catch a repeated token. |
| [syllable](https://github.com/words/syllable), [Flesch–Kincaid](https://github.com/words/flesch-kincaid), [retext-readability](https://github.com/retextjs/retext-readability) | Optional English readability trends by section or draft. Report denominators and excluded material. Technical vocabulary and abbreviations distort scores. |
| [hedges](https://github.com/words/hedges), [retext-passive](https://github.com/retextjs/retext-passive), [simplify](https://github.com/retextjs/retext-simplify), [write-good](https://github.com/btford/write-good) | On-demand inventories. Reuse Versions to find disappearing qualifiers. Never auto-delete “may” or mark every passive as poor science. |
| [nspell](https://github.com/wooorm/nspell) | Consider Hunspell dictionaries only if native spelling plus a project lexicon fall short. Check dictionary redistribution terms and size separately. |
| [Compromise](https://github.com/spencermountain/compromise), [winkNLP](https://github.com/winkjs/wink-nlp) | Later trials for English parts of speech and morphology. Check model payloads and offset alignment. Neither gets credit for spaCy dependency parity without a matched test. |
| [Harper.js](https://writewithharper.com/docs/harperjs/introduction) | Best optional broader grammar experiment if WASM is acceptable. Test local assets, worker startup, license, browser policy and memory. Keep the plain-JS path functional with WASM blocked. |
| [remark-lint](https://github.com/remarkjs/remark-lint) | Useful source of Markdown conventions. Defer wholesale adoption until Draft-specific structures survive parsing and round trips. |

## Scientific writing priorities

1. **Abbreviation ledger.** Record first expansion, first short form, multiple expansions, inconsistent casing and definitions never reused. Scope abstract, body and independently read captions separately. Exempt author-approved symbols, units and conventional abbreviations.
2. **Numerical concordance.** Group candidate quantities by nearby phrase, sample, outcome, time point and section. Show abstract, results, table and caption side by side. “142 enrolled” and “124 analyzed” can both be right. Preserve sign, comparator, exponent, units and precision. For live figures, use values explicitly exposed by the host, never execute arbitrary figure code as a lint step.
3. **Version-sensitive claims.** Find edits like “may reduce” → “reduces”, “associated with” → “caused”, dropped negation, changed confidence bounds or a moved citation. Did a hedge vanish while the surrounding wording stayed intact? Ask for review. The computer has established only that the words changed.
4. **Statistical sanity checks.** Start with impossible probabilities, reversed interval bounds and malformed inequalities. Use separate conventions for decimal commas and decimal points. Later consider narrowly supported test tuples with known tails, rounding intervals and adjustment flags. [statcheck](https://cran.r-project.org/web/packages/statcheck/refman/statcheck.html) is an R reference for comparison. [stdlib’s Student t CDF](https://github.com/stdlib-js/stats-base-dists-t-cdf) is one JS numerical building block. Skip ambiguous or adjusted results. Do not infer a statistical mistake from a rounded boundary or silently rewrite results.
5. **Notation and units.** Highlight inconsistent units for the same named variable, unexpected scale changes, decimal conventions, minus/hyphen confusion and mixed symbols. [JS-quantities](https://github.com/gentooboontoo/js-quantities) is a browser-capable conversion candidate for explicit units. Respect case, discipline and journal style. Never silently convert.
6. **Submission checks.** Extend existing reference and math diagnostics with unused labels, figures never discussed, citation placeholders, inconsistent naming, section-specific limits and anonymization checks across captions, acknowledgments, filenames and metadata. Keep a journal profile explicit. A clean result cannot certify anonymity or reference support.

## First acceptance examples

- A repeated word in ordinary prose is selectable. Identical words separated by protected math are left alone. A repeated word in a quotation can be ignored.
- “A 3.5 mg dose (Fig. 2)” remains one sentence. A preceding emoji or decomposed accent never shifts the highlight.
- “PCR” defined twice in different ways in the body is reviewable. A fresh definition in the abstract is allowed.
- A revised abstract drops “may” and changes 0.05 to 0.5. Both edits surface with the original context. Code and bibliographic metadata remain unchanged.
- Run on a paper, a dialogue-heavy story and a CMS post. Count false alarms, time to a useful decision and unintended source changes. Require zero source changes on inspection, one Undo per accepted edit and no manuscript network requests.
