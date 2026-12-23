# From a working scientific letter to reusable Draft features

An engineering handoff and design notebook for draft.inator, with implications for paper.inator. This is deliberately short of a PRD: it records the working model, reusable boundaries, failures, and decisions that an upstream design should preserve.

The implementation baseline is Contamination Explorer **0.1.0 — Initial Exploration**, commit `9585e875f0fd85fb4a010061f62a6802243f51b6`. Historical acceptance is recorded in [status](status.md), [review policy](review-policy.md), and the linked review reports. This document adds proposals; it does not claim that those proposals are implemented in this checkout or current upstream Draft.

## 1. What the exercise actually produced

We began with a standalone sensitivity simulator and a short scientific letter. Writing the letter exposed needs that belong to a reusable writing system: safe saved versions, readable rollback, figures whose parameters survive revisions, publication-quality output, audience variants, and a reliable relationship between source and preview.

The result is a small local Node backend and a two-document writing desk. Draft's pinned editor supplies formatting and authoring widgets; Cite supplies citation compilation and inspection; the project owns storage, version history, compilation, figure computation, preview integration, and exports. The simulator itself remains plain HTML/CSS/JavaScript without an Inator or Commons runtime.

Three features deserve first attention:

1. **Explicit saved versions with comparison and non-destructive restoration.** Browser recovery protects current typing; Save records a meaningful version. Restore creates a new version containing old content, preserving the intervening history.
2. **Parameterized computed Figures under the existing Figure grammar.** A Figure owns its saved recipe. Compilation generates static artwork and a receipt, retained in exported HTML. Source settings are durable; per-revision compiled-result storage is a proposed extension.
3. **PDF output from the same compiled document.** Static equations, citations, and vector figures feed a local browser print provider, with print layout and native-export failures tested separately.

An important qualification: the current Figure implementation supports **one registered JavaScript renderer**, `js:contamination`. It does not execute arbitrary JavaScript written in a manuscript. The generalization to arbitrary code is a design problem discussed below, not an existing capability.

### Capability map

| Area | Working local implementation | Generalization still needed |
| --- | --- | --- |
| Recovery and Save | Per-window browser recovery; explicit snapshots of both documents; whitespace counts | Storage-independent recovery/version contracts; configurable document collections |
| History | Immutable snapshots, parent revision, timestamps, restored-from metadata | Actor identity, contributions, branches/merges, retention policy |
| Comparison | Bounded line diff; optional horizontal scrolling; exact original-wording overlay | Paragraph/word presentation, structured-object diffs, persistent provenance |
| Computed Figures | Saved source recipe; registered model generates static SVG and recipe/data receipts for cached preview/export | Durable per-revision results; renderer registry API; broader parameter types; dependency and execution contracts |
| Figure management | Shared image/computed numbering, references, end figures, optional thumbnails, hover/focus previews | Reusable object registry, placement profiles, general Table management |
| PDF | Browser Print/PDF and optional local Chrome/Chromium download | Reusable provider interface, configurable publication profiles and broader platform acceptance |
| Audience variants | Public/reviewer wording selected before compilation | General audience/permission policy, metadata-aware review tools |
| Writing provenance | Exact overlap with a deliberately selected baseline | Who did what, where wording originated, who accepted it, and curated history export |

## 2. Start with the boundaries, not a wholesale port

Draft should expose reusable authoring and rendering contracts. A host chooses persistence, execution, publication, and article-specific policy. paper.inator can assemble those contracts into scientific workflows.

~~~mermaid
flowchart LR
  E[Draft editor and structured dialogs] --> D[Versioned document source]
  D --> H[History and comparison adapter]
  D --> C[Compiler and object registry]
  C --> P[Saved preview]
  C --> A[Derived artifacts and receipts]
  A --> X[HTML and PDF export]
  D --> G[Host permissions and contribution records]
~~~

These are logical responsibilities, not proposed package names. They can initially live in a few small modules. Do not make a storage server, collaboration platform, or arbitrary-code service a prerequisite for improving Draft's Figure dialog or version UI.

The current integration deliberately mounts Draft in write mode with its own draft storage disabled. The host owns recovery and saved state. This avoided two competing savers with different ideas of what “saved” means. See [the pinned integration record](editor-upstream-candidates.md); its API observations refer to the inspected commits, not a fresh claim about upstream HEAD.

The reusable core should accept a collection of documents rather than hard-code `letter` and `model`. Their joint snapshot is useful here, but a later article may include a manuscript, response letter, notes, tables, and restricted correspondence.

## 3. Versions: recovery, saving, history, and restoration

### Four states that should stay distinct

**Recovery draft:** a frequently overwritten local copy of unsaved typing. It helps recover from a crash. It is not a retained sequence of edits.

**Saved revision:** an immutable content snapshot created by explicit Save. It can include multiple documents as one logical editing state.

**Rendered preview:** a compiled representation of a particular saved revision and audience. A valid older preview can remain visible when newer saved source is invalid, provided it is clearly identified as old.

**Export:** a derivative of a specified saved revision, audience, and build configuration. Its origin must remain identifiable after the author edits again.

The initial confusion was instructive: a disabled Save button looked like autosaving on every keystroke. The final model makes Save deliberate, gives recovery a separate status, and treats whitespace edits as real source changes. Recovery is valuable without flooding meaningful version history.

### What the store does

[`editor/store.mjs`](../editor/store.mjs) implements `openStore`, `append`, `save`, `restore`, and `recoverExternal`. Snapshot schema v1 contains:

~~~json
{
  "schema": "contamination.editor.snapshot.v1",
  "workspaceId": "workspace identifier",
  "revision": 17,
  "parentRevision": 16,
  "savedAt": "timestamp",
  "documents": {"letter": "source text", "model": "source text"},
  "hashes": {"letter": "content digest", "model": "content digest"},
  "restoredFrom": 4
}
~~~

`restoredFrom` and `reason` are optional. There is no actor or authorship field in this schema.

A Save checks the caller's `baseRevision`. If another window has saved first, it returns a conflict rather than replacing either draft. It serializes accepted mutations and preserves input typed while a save request is in flight. An unchanged ordinary Save is deduplicated; a restore records its operation even when content matches.

Restoring revision 4 while revision 16 is current creates revision 17, whose parent is 16 and whose `restoredFrom` is 4. Revision 16 and the rest of the history survive. The UI requires the author to resolve/save dirty work before restoring; it does not silently discard that work.

### Persistence is a recoverable protocol

The durable history is authoritative. The store writes a complete snapshot, advances the current pointer, materializes the Markdown files, and updates a materialization receipt. Individual file writes use temporary files, file syncing, and exclusive creation or rename.

This is **not one atomic transaction across every file**. A mirror-write failure can occur after a new authoritative snapshot has been recorded. Startup recovery compares mirror bytes with current and prior-receipt hashes: old known bytes indicate interrupted materialization; unknown external edits are preserved as another revision.

Do not upgrade this evidence into a promise of complete power-loss durability or a database transaction. Directory syncing and every filesystem failure mode have not been established. A generalized store needs an explicit commit point, recovery rules, and a truthful response when the snapshot was committed but mirror refresh failed.

Workspace locking also needed real work. A PID alone was insufficient for safe stale-lock recovery. The repair uses an instance identifier and an exclusive recovery claim, rechecks ownership, and prevents a late recovery attempt from deleting a new owner's lock. Interrupted recovery fails closed. Shutdown drains already accepted requests before releasing ownership.

### What Draft should extract

Define a host-facing history interface with operations equivalent to:

- read current revision and document content;
- append source against an expected base revision;
- list/read saved revisions without changing current state;
- restore a selected revision by appending a new revision;
- report conflict, persistence failure, and compilation failure separately;
- subscribe to state changes without inferring “saved” from a timer.

These are proposed responsibilities, not APIs exported by Draft today. Keep revision identifiers opaque to the editor. Local integer filenames work for this store; distributed branches need identities that do not collide when two copies independently create “revision 17.”

A Git adapter is plausible, but Git should not determine every product interaction. Users need Save, Versions, Compare, and Restore. A branch/merge backend can come later without changing the fact that restoration preserves history.

## 4. Diffs and an intelligible history

[`editor/diff.mjs`](../editor/diff.mjs) supplies a pure `lineDiff`. It removes common ends, compares the changed region with bounded LCS work, and returns a marked simplified replacement when the cell budget would be exceeded. It does not promise a minimal diff for every document.

Scientific paragraphs can be very long. A line-only comparison may show a whole paragraph removed and reinserted after a minor edit. The useful next presentation is:

1. align paragraphs or stable blocks;
2. show word-level changes inside changed prose blocks;
3. offer wrapping by default and a horizontal source view;
4. compare structured objects as fields as well as raw source.

A Figure recipe changing only `de:.80` to `de:.90` should say which parameter changed. Readers should not have to inspect a 500-character replacement line to discover it. Preserve the raw-source comparison too; structured presentation must not conceal source edits.

Comparison is read-only. Selecting another revision, changing wrap, or inspecting a diff must not create a new revision. Restoring is the explicit mutation.

Treat normalization as a view choice. Exact source comparison preserves whitespace and punctuation; a prose view may normalize some formatting for readability, while reporting what it omitted. Do not let a normalized view silently redefine whether source changed.

Large media complicate history. This prototype embeds PNG/JPEG bytes in Markdown so saved figures are portable. Repeating those bytes in every full snapshot is simple but grows storage quickly. A later asset store can address immutable media by identity, provided old revisions, exports, permissions, backups, and garbage collection all retain the assets they reference.

## 5. “Who wrote this?” needs more than revision identities

### What the existing overlay answers

The **Original wording** overlay compares current saved prose with a separately selected baseline. [`editor/word-comparison.mjs`](../editor/word-comparison.mjs) matches exact, case-sensitive, NFC-normalized word sequences, ignores whitespace, uses a minimum run of three words, can match moved paragraphs, and reports bounded-work exhaustion.

[`editor/preview-prose.mjs`](../editor/preview-prose.mjs) defines shared UTF-16 prose offsets. Generated references, equations, figures, captions, and controls are excluded. The server opens the baseline only on request, verifies its selected manifest, and returns current prose plus match ranges. It does not send baseline prose into the preview or ordinary exports.

That answers **“which wording still matches this baseline?”** It does not establish authorship, semantic dependence, the origin of ideas, or whether any outside tool was used. The current store has no actor identities and no retained keystroke log. Neither an editor session token nor a process-lock identifier is an author identity.

### Three questions to record separately

| Question | Useful record | What it does not establish |
| --- | --- | --- |
| Who performed this operation? | Actor/principal, operation, revision, timestamp and authentication context | Who originally composed every word in the submitted text |
| Where did this wording come from? | Contribution/import/generation event, source artifact, available origin evidence | That a claimed origin is true merely because someone selected a label |
| Who accepted or revised it? | Named decision event tied to exact proposed content and destination revision | Independent verification of every scientific claim |

Adding `actorId` to future snapshots is a useful first step. A view could then say “this revision was saved by this account.” Calling that a current-text authorship map would overstate what was recorded.

A richer system should keep contribution events and segment lineage in addition to snapshots. A conceptual record might identify:

~~~json
{
  "eventId": "event-unique-id",
  "operation": "accept-proposal",
  "actor": {
    "id": "human:author-a",
    "identityBasis": "authenticated-session"
  },
  "baseRevision": "revision-before",
  "resultRevision": "revision-after",
  "proposalId": "proposal-42",
  "affectedBlocks": ["block-7"],
  "originEvent": "model-generation-12",
  "decision": "accepted-with-edits"
}
~~~

This is a design sketch, not an implemented schema. Identity assurance matters: a local self-selected name, an authenticated collaborator, and an external import declaration are different kinds of evidence.

Snapshots and events should have different jobs. A content-identical Save is deduplicated in the present store. A meaningful approval or external-processing event may still need recording when content does not change. Do not make the event ledger disappear just because no new content snapshot was necessary.

### Preserve the origin through operations

- **Move a paragraph:** retain its wording lineage; record who moved it.
- **Restore old content:** inherit the restored content's existing lineage; record who restored it and from which revision.
- **Accept model text:** retain the model contribution and the human acceptance as separate events.
- **Revise model text:** record the human wording change and its relationship to the proposal; do not erase the earlier contribution merely because exact overlap becomes small.
- **Paste or import:** record the operation and any declared source; leave the original composer unknown when evidence is absent.
- **Recover an externally edited file:** preserve the bytes, but do not guess which person or application made the edit.
- **Merge:** retain relevant parent and contribution identities; the person resolving a merge does not thereby become author of all merged words.

A current-version attribution view could select a passage and show its introduction event, subsequent edits, source/proposal links, and decisions. It should distinguish observed editor operations, declared external origins, approximate reconstruction, and unknown provenance.

Exact repeated text is ambiguous. Identical boilerplate in two paragraphs does not uniquely identify which historical paragraph supplied it. Diff-based reconstruction should show uncertainty rather than fabricate certainty. Stable block/run identities and captured editing operations can improve continuity, with bounded content-based recovery when source is edited outside the app.

Offsets alone are fragile across Unicode normalization, paragraph moves, audience selection, citation expansion, and formatting. Anchor events to the source revision and stable structural identities, retaining enough context to resolve or explicitly invalidate an anchor. Do not turn the baseline overlap matcher into the provenance engine.

### History as evidence, with proportionate privacy

Saved history and recorded contributions can answer more concrete questions than a score inferred from writing style. They still describe the system's observed/declared activity. A save timestamp, digest, signing mechanism, or typing replay does not prove the originality of a scientific idea or reveal every action performed outside the platform.

An optional retained edit-event log could support replay. It is separate from overwritten recovery and explicit versions, and should disclose its granularity and retention. Imports and bulk replacements should remain identifiable as such. Requiring keystroke surveillance as a condition of credible authorship would create its own problem; useful provenance should also work for authors who choose deliberate versions and contribution records.

The present hashes detect content disagreement with the recorded hashes. They do not supply authenticated actor identity or an independently witnessed, tamper-proof chronology. If stronger integrity evidence is required, use established authenticated audit/signing facilities and state their trust assumptions; do not invent a new guarantee from local JSON files.

## 6. Parameterized Figures: preserve one document object

The user's decisive design choice was to make computation a subtype of Draft's existing Figure block, rather than invent an unrelated `{js_figure}` system.

~~~text
{figure js:contamination | label:fig:contrast | alt:"Group contrast across infiltration." | caption:"Settings as described in the text." | chart:difference | b0:.60 | b1:.17 | e0:.50 | e1:.50 | de:.80 | db:.95 | N:202 | share:.50 | f:.50 | alpha:.05 | reps:500 | seed:1992}

See {ref fig:contrast}.
~~~

This is valid prototype syntax. The registered source adds scientific parameters while retaining ordinary Figure semantics: label, alt text, caption, credit, licence, source, alignment, width, and wrapping. Images and computed figures share numbering and references.

[`src/js-figure.mjs`](../src/js-figure.mjs) validates, parses, serializes, and computes the registered type. [`editor/figures.mjs`](../editor/figures.mjs) assembles the artwork, captions, recipe/data records, and shared reference previews. The model, chart types, default values, and 51-point infiltration sweep remain project-owned.

### A Figure owns its settings

Opening a simulator and moving its controls must not silently change figures already saved in a paper. Each Figure carries a complete settings snapshot. Apply changes source; Save records the revision and compiles the picture.

All numeric settings are serialized explicitly, including default values, zero, and the random seed. Empty optional text fields can be omitted. These are different decisions: an empty credit field has no content, whereas a missing numeric setting can make an old result depend on a future default.

Preserve full numeric precision. Slider step size is a UI convenience, not the stored parameter precision. Reject unknown names, wrong types, non-finite values, and invalid domains rather than silently rounding or dropping them.

The Figure dialog can show differences from defaults or a previous saved recipe. A future reusable editor should identify that comparison target explicitly: changing application defaults must not rewrite historical recipes or make old figure comparisons misleading.

### Three related artifacts

1. **Recipe:** registered renderer identity, parameter schema/version, resolved parameters, seed, and declared inputs.
2. **Result:** computed values and static representations, with accessible alternatives and relevant computation metadata.
3. **Receipt:** which recipe, code/dependencies, data, environment, and export policy produced that result.

The prototype persists settings and seed in source. Its compiler generates the grid/fingerprint receipt, static SVG, and raw chart values into HTML. The server's compilation cache is process-local; exported HTML retains those generated records, but saved workspace snapshots contain no compiled-artifact references or historical engine identity.

This distinction is consequential: after a cache eviction, server restart, or software change, an old source revision can be rendered with the then-running implementation. Restoring old source is not yet a guarantee of recovering the old picture. The Figure settings remain explicit, but the program interpreting them can change.

The generated/exported receipt is useful provenance, not a complete dependency lock or proof of scientific correctness. Broader computation will need explicit identities for datasets, libraries, fonts/themes where relevant, runtime behavior, and any nondeterministic inputs.

For Draft, **durable result retention is proposed**: store compiled representations, values and build receipts as immutable assets referenced by the relevant document revision. Keep old artwork available when its renderer cannot be loaded. A portable paper should remain readable without executing its source. Recompute should be an explicit operation that creates a new result tied to its new build inputs; it should not silently replace the picture in an old revision. This fallback and result-history guarantee are not implemented by the current source-only store.

### Reuse calculation, not project assumptions

Draft can own validation dispatch, recipe editing, execution lifecycle, object identity, receipts, and representations. The renderer owns parameter meaning, units, computation, and scientific interpretation.

For this renderer, a p-value ribbon represents sampling percentiles; an interval on rejection frequencies represents Monte Carlo uncertainty. Confusing them is a scientific error even when the plot looks good. Draft should carry structured descriptive metadata without deciding those domain facts.

The cache needs equally clear boundaries. A numerical result can be reused when only its caption changes, but the generated Figure still needs the new caption, identity, and accessible description. Never share mutable cached results with a caller that can change them. Include every computational input in cache identity, and version the implementation context; a process-local cache is not a durable reproducibility archive.

## 7. From a registered renderer to arbitrary JavaScript

The immediate upstream step should be a **renderer registration contract**. An author can use code supplied by a host or plugin while the manuscript stores data rather than executable strings. This captures most of the demonstrated value without pretending the current compiler is a general code runner.

A future conceptual renderer contract could accept a validated recipe and immutable inputs, and return:

~~~text
result:
  representations: SVG, PNG, static HTML/table, or other declared formats
  accessibleDescription: text and/or structured alternative
  data: optional typed result
  diagnostics: bounded, structured messages
  receipt: recipe/input/implementation identities and relevant environment
~~~

Those names illustrate responsibilities; they are not existing Draft APIs.

### Decisions required before author-written code

**Code identity and dependencies.** Decide whether code is a document asset, a named plugin, or an external immutable module. Record exact versions and input assets. A source fingerprint without retrievable source and dependencies is insufficient to rerun a computation.

**Execution authority.** Define access to networking, filesystem-like assets, document blocks, credentials, clocks, randomness, and other host capabilities. A separate thread is not itself an authorization policy. Do not execute arbitrary manuscript strings in the editor's privileged context.

**Resource control.** Bound run time, memory/output size, and concurrency; support cancellation and obsolete-job disposal. The prototype's four-Figure limit and 100-million-record work cap are application limits, not sensible universal Draft defaults.

**Determinism and explicit variation.** Make seed, external inputs, and environment inspectable. Permit declared nondeterminism where useful, while retaining the result actually used in a revision. “Rerun” and “update the publication artifact” should be distinct decisions.

**Output trust.** Generated SVG/HTML from arbitrary code needs its own validation and resource policy. The current trusted renderer's escaped output does not establish sanitation for every possible plugin or author program. Preserve unique IDs when several SVGs share a document.

**Unavailable or failed execution.** Keep a known saved result visible with meaningful author-facing state, while making clear which recipe it represents. Avoid presenting a failed new build as a current successful result.

**Publication behavior.** Provide frozen output for PDF and journal delivery. Optional interactive HTML can expose controls if the host wants it; controls are not an intrinsic property of every computed Figure.

**Permission propagation.** A chart derived from restricted data is still a derived artifact that needs an export decision. Source permissions, result sharing, payload logs, and confidential data labels cannot disappear at the renderer boundary.

The current implementation's small source-concatenation helper is tailored to identified local modules. It is not a reusable JavaScript bundler, dependency resolver, or isolation system. Extract the contract, then choose an execution design deliberately.

## 8. What generalizes beyond JS Figures?

The deeper proposed abstraction is a **versioned derived object**: declared inputs and transformation, a durably saved result, representations, and provenance. The prototype supplies the recipe and generated export side of that design; its workspace does not yet retain the full result history. “JavaScript” is one way to implement the transformation.

| Candidate | Shared machinery | Distinct semantics |
| --- | --- | --- |
| Computed tables | Typed parameters, result receipt, saved representations | Table numbering, headers, cells, footnotes, accessible reading order |
| Data plots and analysis summaries | Dataset identity, renderer/version, settings, result/data pairing | Domain validation, uncertainty and methods |
| Diagrams | Source and renderer identity, SVG/PNG output | Diagram-specific editing and meaningful text alternative |
| Equation-derived results | Source expression, parameters, execution receipt | Symbolic/numeric validity and expression semantics |
| Reproducible examples | Code/input/output versions, explicit run/update | Code presentation, execution status, result expectations |
| Result-backed prose values | Named immutable result values, formatting and build identity | Numeric insertions should remain linked to the result used by the surrounding text |
| Maps or other asset-backed visuals | Immutable assets, transformations, alternate representations | Attribution, external data licences and domain-specific accessibility |
| Citation-backed claim annotations | Stable passage/source anchors and review decisions | Metadata lookup is distinct from verifying what a paper supports |
| Imported images, audio, or video | Source/credit/licence, versioned assets, publication derivatives | Transcripts, captions, poster frames, and medium-specific alternatives |

A computed table should become a Table object, sharing computation infrastructure with a Figure rather than borrowing Figure numbering and alt-text semantics. The same distinction applies to examples and equations. Reuse the artifact pipeline without flattening every document object into an image.

Result-backed prose is especially relevant to papers: a percentage or effect size can refer to a named result rather than be copied manually from a chart. Updating the result should make the affected text inspectable and produce a new revision, not silently change an old paper. Record the author's prose/template separately from the program-produced value in contribution provenance. This is another proposal, not a current source directive.

This also suggests structured change views: “input dataset changed,” “parameter changed,” “renderer upgraded,” “caption revised,” and “output recomputed” are different operations. An author may accept a wording edit without authorizing a numerical rerun.

## 9. References, placement, and previews form one system

The local desk collects canonical figures at the end. Figure references can show optional small thumbnails; hover or keyboard focus opens the same picture and caption; activation reaches the canonical figure. Print removes transient previews and thumbnails.

The canonical Figure should own identity, numbering, recipe, data, caption, and provenance. A thumbnail is a derivative view, not another independent figure or worker. This prevents duplicate IDs, unnecessary computation, and drift between pictures.

Long legends exposed an accessibility defect: a focus preview could be taller than the viewport, while PageDown scrolled the paper rather than the preview. The repair makes overflowing focus previews keyboard-scrollable, Escape dismissible, and reference activation reliable. Test long content, not just attractive one-line captions.

The first export reserved fixed space for a legend inside the SVG. It left conspicuous empty space and failed to grow with its contents. The better result is compact vector artwork and ordinary-flow legend/caption text beneath it. Print can move the same caption to a sheet when the publication profile requires it.

Descriptions must name the central statistic and distinguish visual encodings. The p-value renderer now distinguishes median curves, sampling ribbons, and fixed significance-cutoff background bands. A censored drawing floor is marked on the axis when needed, while recorded values retain their numerical precision.

Draft should offer placement and export profiles, not a universal “APA” switch that silently makes journal-specific choices. Our References/figure/caption page rules are a local profile. The proposed `{pagination break}` block remains unimplemented; its useful contract is a visible editing-preview marker and a real print/PDF break without printing the marker.

## 10. PDF output is a first-class feature

There are two working paths:

- browser Print/PDF from the compiled letter;
- direct download through the optional local `pdfProvider`, implemented with an installed Chrome/Chromium executable.

The editor does not need a remote typesetting service or a bundled browser to offer the first path. The second path is a host capability that can be absent without making the document unreadable or preventing Markdown/HTML export.

### The pipeline worth keeping

1. Select the saved revision and intended audience.
2. Compile source, resolve citations/equations, and freeze computed Figures.
3. Produce static HTML with the required styles, fonts/assets, and vector artwork.
4. Apply the publication's print profile.
5. Render through a provider and verify the output.
6. Return the file and retain an appropriate build receipt.

The last receipt-retention step is a desired generalization. The current PDF endpoint gates the request to a valid saved revision but does not persist the PDF bytes or a per-PDF build receipt in workspace history. The submission ZIP has a source/artifact-hash receipt for its HTML files; that is not a durable PDF build record. A reusable exporter should record the PDF hash, source/audience identity, provider and print-profile identity when that retention is authorized.

[`editor/pdf.mjs`](../editor/pdf.mjs) strips scripts from compiler-produced static HTML, inserts restrictive resource policy and Letter print rules, uses a fresh temporary profile, applies bounded process limits, checks output bytes, and removes temporary files with bounded retries. The server chooses public/reviewer letter content before calling it.

This is a controlled pipeline for our compiler's output. Its script-removal expression and exact `<head>` insertion are not a general arbitrary-HTML sanitizer or a robust universal HTML transformation API.

### Failure lessons from real use and CI

**A successful process exit is not a successful PDF.** The browser sometimes exited zero without creating the file. Read and validate actual output, retaining internal subprocess causes and output for diagnosis.

**Browser discovery is part of the product.** The Linux image offered both a raw Chromium snapshot and stable Chrome. Preferring installed stable Chrome, while retaining explicit override and fallback, fixed the exercised export path. Executable presence alone is only capability detection, not proof that rendering will succeed.

**Cleanup can fail too.** A late browser-profile write caused `ENOTEMPTY` and initially masked the original export error. Bounded retries and preserving the first failure made the behavior diagnosable. Temporary HTML contains document content; access, retention, logging, and cleanup belong in the design.

**Native export and UI engine are different evidence.** A WebKit editor test can download a PDF generated by local Chrome. That does not make it a WebKit PDF renderer. An injected provider proves API selection, transport, naming, and redaction; it does not prove native typography.

**A file signature is only a first check.** Real specimens were rasterized and inspected for page breaks, equation numbering, clipped text, captions, references, and vector figures. Those observations are bounded evidence, not a certification of every publication profile, accessible PDF reading, or OS/browser combination.

**Static output needs explicit readiness.** Finish figure builds and font/layout work before printing. A fixed sleep or ever-larger timeout is not a reliable readiness contract for general asynchronous code.

**Keep print rules separate from process machinery.** Letter size, margins, caption sheets, and end-figure pages belong to a document/publication profile. Executable selection, resource policy, timeouts, cleanup, and result validation belong to the provider.

**Anonymity applies to the whole output.** Select reviewer wording before rendering; inspect metadata, source/provenance fields, filenames and embedded artifacts as well as visible names. The current software removes specified direct identifiers, while contextual anonymity still requires author review.

A reusable PDF adapter should take a prepared publication artifact plus explicit print options. Host code can supply a local browser provider now and another proven provider later. Do not infer equation fidelity from a library advertising HTML or SVG support; compare actual output before accepting it.

## 11. Source/preview alignment and compilation pitfalls

The author wanted alignment to happen automatically. A Sync button added a task instead of removing one. The local desk matches passages near the caret, falls back to prose position for deliberate scrolling, and maps preview scrolling back without moving the source caret.

Two interactions initially competed: caret movement can scroll a textarea programmatically, and deliberate source scrolling should move the preview. Treating every scroll event as user intent overwrote the precise caret target with a coarse ratio. Trusted-input intent, bounded suppression, and clear direction ownership were necessary to avoid feedback loops and jumps.

The iframe bridge is tied to document, saved revision/audience, and a nonce, with source-window checks. A same-document Figure anchor must preserve its navigation rather than trigger a reset. A new revision, audience change, or explicit reload gets a new capability. These are reusable integration concerns.

The pure prose collector also mattered. A display equation inserted as a block inside an HTML paragraph caused browser repair of invalid markup, changing DOM text relative to server expectations. Separating block placeholders and sharing canonical prose extraction repaired highlighting and alignment. A future compiler should expose source maps and stable block identities instead of asking hosts to rediscover these relationships from generated HTML.

Parser boundaries need shared ownership. Figure strings include pipes, quotes, braces, backslashes, and numeric precision; audience alternatives contain whole Markdown fragments; equations use their own delimiters. Draft should publish pure parse/serialize helpers alongside its widgets. Several hosts independently recreating the grammar will drift.

## 12. Privacy, audience variants, and contributions

The exercise involved a future confidential writing phase. The tool had to be portable before confidential material arrived, keep local source/history out of normal publication, and let the author explicitly select later exports.

Useful local practices include an explicit package allowlist, generic starters by default, selected-document inclusion only by explicit action, no history in ordinary packages, source/artifact receipts, and public builds that never read the ignored manuscript. See [`tools/package-editor.mjs`](../tools/package-editor.mjs).

These practices do not make a folder unreadable to an agent or program that already has filesystem access. The local server's session/origin protections address its HTTP boundary; they are not OS isolation or encryption.

Public/reviewer variants use `{anonymous public:"…" | review:"…"}` and are selected before compilation. Both alternatives must validate; nested or misplaced active constructs fail closed. Treat this as an authoring feature. A private alternative still present in raw source is not protected merely because a public renderer hides it.

For paper.inator, access should cover tabs, blocks, history, diffs, comments, indexes, previews, derived artifacts and exports. A grant to read one selected passage must not implicitly grant the whole workspace. An LLM should be easy to operate through scoped tools whose reads, payloads, proposals, and writes are recorded.

An external-processing ledger should distinguish proposed and executed sharing, exact selected revision/payload, recipient, result, and human decision. It also needs its own privacy and retention policy: the ledger or a diff can reveal the very material being protected. A digest can identify retained bytes but cannot reconstruct an omitted payload.

The publication of a paper or selected public reading copy must not automatically publish the workspace history. Curated transparency is an export decision, including reviewer identities and confidential correspondence.

Draft should expose document identity, selection, history, and contribution hooks. Article-specific grants, review responses, and ledger policy belong primarily to paper.inator or another host. Do not make the small editor responsible for enforcing permissions outside its actual boundary.

## 13. Other useful upstream candidates

**Structured Blocks dialog.** Titles, author/affiliation relationships, disclosures, and letter/article templates deserve a dialog patterned after Equation. Avoid filling the main editor with dozens of controls.

**Text formatting outside equations.** Superscript, subscript, and strikethrough are ordinary prose needs. Affiliation numbers should have semantic author/institution relationships rather than be forced into math.

**Citation cues.** Let a DOI tag carry a readable author-year cue for the writer, generated from resolved metadata even when a DOI is typed manually. Preserve intentional overrides. A cue is a writing aid; compiled citations still use bibliographic metadata.

**Protected proofreading view.** Grammarly struggled with equations and structural source. A prose-only selection/export adapter could preserve source mapping and protect tags, accepting suggestions individually. Sending text to an external checker is still external processing and needs the appropriate selection and record.

**Baseline-to-current report.** Original wording is a useful overlay, but a full report could combine changed prose, retained passages and author-entered reasons. Do not invent the author's reasons or turn a percent edited into an authorship verdict.

**Publication profiles and pagination blocks.** Separate screen reading, continuous editing, letter PDF, end-figure submission, and other output profiles. A named profile should state its tested rules rather than claim complete journal compliance.

These are recorded in [Draft requests](draft-feature-request.md) and [paper.inator inputs](paper-inator-prd-inputs.md). They are not all implemented. The main opportunity is to extract small stable contracts from a real workflow rather than build the entire future platform at once.

## 14. Verification lessons worth transferring with the code

The release's accepted evidence includes unit/renderer/backend/package tests, three-engine browser workflows, numerical reference checks, trusted touch profiles, native PDF specimens, and independent discovery/repair reviews. See [testing coverage](testing-coverage.md), [testing matrix](testing-matrix.md), and [release repair verification](reviews/release-repair-verification.md).

Keep the evidence's scope intact. The high measured coverage percentage concerns the numerical/range core, not the whole editor. WebKit automation is not a full shipping-Safari certification. Actual screen-reader reading and physical touch hardware remained unverified.

Several transferable tests are particularly valuable:

- compare-and-swap conflicts and input typed during an in-flight Save;
- restore as a new revision with exact content and preserved old history;
- interrupted materialization and stale-lock recovery contention;
- exact Figure parameter round trips, unknown inputs, and unchanged raw values under display clipping;
- no private source/history reads in public builds and default packages;
- audience isolation through compilation and export;
- real pointer/keyboard behavior with long captions and offscreen prose;
- native PDF failure causes, missing output, and cleanup races.

Test sensitivity matters. A bookmark test initially saw the right scroll position before a delayed wrong alignment ran. It passed a real defect until it observed stability after the asynchronous work. A thumbnail test asserted immediately after a parent click, before the iframe received the command. A Restore test saw an old Saved status before the restore request completed. The repairs wait for the relevant receiver/response and retain the substantive assertions; they do not simply increase sleeps or loosen tolerances.

Independent critics should receive identified public/synthetic source, preserve raw findings, and distinguish inspected, executed, reused, blocked, and unverified work. Relevant deliberate faults should fail the intended assertion, not merely fail to start a browser.

The lessons package does not require rerunning the whole numerical campaign for documentation changes. Reuse accepted evidence until a relevant change, failure, or unresolved concern justifies more work.

## 15. A proportionate route into Draft

### First extraction: history and readable restoration

Agree on revision, conflict, restore, and rendered-state contracts. Put the history UI behind a host adapter; keep browser recovery separate. Use a tiny synthetic multi-document workspace to exercise dirty edits, invalid compilation, conflicts, and rollback without involving a real article.

Useful completion evidence: old revisions survive; restoration appends; a stale window cannot overwrite a newer save; text entered during saving survives; invalid source remains saved; the preview/export identifies its actual revision; long diff paragraphs are readable.

### Second extraction: registered derived Figures

Publish the shared Figure parser/serializer and a renderer registration seam. Keep the contamination model outside Draft. Add immutable artifact storage behind a host adapter so the source revision can reference the exact result used, rather than relying on the prototype's in-memory compilation cache. Add a second deliberately small renderer to prove that the seam is not a disguised interface for this one model.

Useful completion evidence: images and both renderers share numbering/references; each Figure retains its parameters; defaults can change without rewriting old recipes; failed/unavailable code leaves readable saved output; static export works without running scientific code in the reader.

### Third extraction: PDF and publication profiles

Reuse the prepared-document/provider boundary. Define the first limited print profile and compare real equation/citation/SVG specimens. Keep browser Print available and capability detection truthful.

Useful completion evidence: selected saved revision/audience produces the expected PDF, resources are resolved deliberately, real output is inspected, provider failure is actionable, and stale output is not called current.

### Then decide: provenance and broader execution

Add actor/operation identity early enough that future history can carry it, while labeling older records unknown. Design contribution lineage and explicit human decisions before offering “who wrote this” coloring. An optional replay log is a separate retention decision.

In parallel, decide whether registered renderer plugins meet the first users' needs. Author-written arbitrary code, collaboration/merge policy, externally enforceable grants, and public interactive history each deserve a bounded design discussion. They are not prerequisites for extracting the already useful version, Figure, and PDF contracts.

## 16. Reading map

| Read | Why |
| --- | --- |
| [`editor/store.mjs`](../editor/store.mjs) and [server tests](../test/editor-server.test.mjs) | Snapshot, conflict, restore, lock and recovery semantics |
| [`editor/diff.mjs`](../editor/diff.mjs) and Versions code in [`editor/app.js`](../editor/app.js) | Bounded comparison and practical UI behavior |
| [`src/js-figure.mjs`](../src/js-figure.mjs) and [Figure tests](../test/js-figure.test.mjs) | One Figure grammar, validation, settings, precision and computation boundaries |
| [`editor/figures.mjs`](../editor/figures.mjs), [exporter](../src/figure-export.js), [renderer tests](../test/figure-renderer.test.mjs) | Static artifact/receipt, captions, numbering, placement and accessible previews |
| [`editor/pdf.mjs`](../editor/pdf.mjs), [PDF tests](../test/editor-pdf.test.mjs), provider seam in [server](../editor/server.mjs) | Native PDF behavior and failure handling |
| [`editor/renderer.mjs`](../editor/renderer.mjs) and [audience selector](../src/audience-text.mjs) | Compilation order, validated variants and structured source |
| [word comparison](../editor/word-comparison.mjs), [canonical prose](../editor/preview-prose.mjs), [bridge](../editor/preview-bridge.mjs) | Exact overlap, UTF-16 mapping, stale identity and synchronization |
| [portable package tool](../tools/package-editor.mjs) and [package tests](../test/editor-package.test.mjs) | Explicit file selection and a runnable detached tool |
| [pinned Draft integration](editor-upstream-candidates.md) | What was reused, at which versions, and which additions are local |
| [current status](status.md) and [review records](review-policy.md) | Accepted implementation evidence and its limits |

The accompanying project archive contains source, synthetic fixtures, tests, vendored dependencies and these notes. Its manifest names exclusions and hashes included files. It is a teaching/development source copy, not a backup of the author's private writing workspace.
