# Inputs for the later paper.inator PRD

Recorded from Randal's December 3, 2026 discussion. This is input for a later PRD, not an implemented platform, a completed specification or authorization to build one now. Return after the contamination letter/explorer work is accepted, tentatively Sunday. The next deliverable is a bounded PRD with an initial workflow, acceptance criteria and explicit deferrals; neither a collaboration platform nor a general JavaScript execution service is an immediate prerequisite.

[Status](status.md) owns accepted local evidence. [The writing-desk guide](editor.md) describes the prototype; [Draft requests](draft-feature-request.md) separate reusable editor work from article-level requirements; [related work](paper-inator-related-work.md) records precedents and limitations. No upstream Draft pull request has been filed.

## User-stated direction

paper.inator builds on draft.inator, cite.inator and the portable writing-desk exercise. It supports scientific writing with equations, citations, figure/table management, version control, output and anonymization. Draft already demonstrates a writing experience Randal wants to retain rather than returning to conventional word processors.

Collaborative annotation is central. Simultaneous editing is optional; Git-backed branches, commits, merges and review are a candidate starting point. Manuscript comments, resolutions and changes need traceability and reversal. After journal review, the revised manuscript and response letter must let authorized readers inspect the original, changes, comments and passages responding to each reviewer point. This does not authorize publishing confidential review material.

LLM criticism is explicitly scoped to selected material. Candidate checks include APA conformance, citation relevance and whether the cited source supports the specific claim. Metadata resolution is distinct from claim verification. Confidential reviewer material and author notes must not automatically enter such processing.

## Disclosure ledger — central requirement

Log application-mediated external processing and sharing, including LLMs and other external processors. Each event should identify:

- recipient/processor and endpoint;
- purpose and operation;
- exact source revision, selected passages/sources and payload identity, using an approved private snapshot or digest with an explicit retention policy;
- author approval and timestamp;
- output linked back to the event;
- relevant processor/retention settings when known.

Permissions must be operation- and payload-specific. An approved excerpt does not authorize a whole manuscript or unrelated history. Distinguish actual executed shares, proposed shares, local operations, and manually declared out-of-platform shares. Keep the ledger itself appropriately private and state when payload content has not been retained; a digest cannot reconstruct it. Platform logs can account for operations it mediates, not prove every action taken elsewhere on the computer.

The application should be straightforward for LLM agents to navigate through scoped tools. An agent can select only granted passages and leave proposals as comments or tracked suggestions. Record its application-mediated reads, external payloads and writes; track imports and human/model contributions without inferring their origin from wording alone. Human acceptance, rejection and revision are distinct events linked to the exact proposal, document revision and named human author; several human authors may act on a manuscript. Acceptance records a decision about text, not proof that every factual claim has been independently verified.

A publication may include a curated interactive history. Export permissions and redaction must cover confidential passages, prior revisions, reviewer identities, processor payloads and comments. Publishing a manuscript never implicitly publishes its workspace or complete ledger. Evaluate useful transparency alongside the risk of treating keystroke surveillance as a condition of credible authorship.

The present development/writing split is a concrete acceptance scenario. One article workspace may have tabs for the original manuscript, ideas, reviewer comments, revisions and confidential communications from a journal editor. Access may be granted to only a few named humans for this article; neither general collaborator status nor LLM access to another tab grants access to that material. Support tab-level defaults and block-level confidentiality tags, with separate human-reader and external-processing permissions. Derived excerpts, quoted comment anchors, diffs, search indexes, previews, exports, caches and histories must preserve the relevant restrictions. The eventual PRD must resolve mixed-permission requests, inherited restrictions, revocation, and what an agent may discover about the existence of a restricted block.

These are future enforcement requirements. The local editor, `.gitignore` and separate folders do not isolate writing from an agent or OS user already permitted to read it. A later design must identify where grants are enforced and what access remains outside that boundary; a disclosure ledger alone is not an access-control system.

## Structured blocks and anonymity variants — requested next editor expansion

Keep ordinary writing uncluttered. A **Blocks** popup, patterned after the Equation dialog, should insert or edit structured titles, authors, affiliations, disclosures (including selected LLM-history records) and other boilerplate. Document templates assemble those blocks into letters or articles, including an APA-style layout. Standards conformance will need specific acceptance criteria; a template alone cannot certify compliance.

Authors and affiliations need semantic, editable relationships: several authors may share an institution number. Ordinary prose also needs superscript, subscript and strikethrough without opening Equation. Citation identifiers, including directly typed DOI tags, should generate readable author–year source cues while preserving intentional overrides; compiled reader citations still use bibliographic metadata. These are proposed Draft/editor improvements, not completed local capabilities.

Propose `{pagination break}` for an explicit source break, with a visible continuous-preview marker and a real print/PDF page break; the marker must not print. The spelling and contract remain to be decided. Letter-specific References/caption/figure print rules do not implement this general block.

Disclosure blocks should support funding, conflicts, data/code availability, author contributions and applicable AI-use statements. The author suggested the supplied LLM paper as an example, but private contents require a new explicit selection before model-assisted use. Generate or reconcile AI-use text with recorded activity and author declarations, and require the responsible authors' approval. Do not infer declarations or restore the removed generic working-draft footer. Blocks, templates and disclosures remain deferred.

Anonymization needs paired prose variants in addition to metadata removal. The writing desk now prototypes `{anonymous public:"Our" | review:"One"}` and permits an empty reviewer string for omissions. Randal prefers author-facing curly-brace tags rather than HTML-styled omission comments; equations retain `$` delimiters. Older omission markers remain readable for historical versions. Use structured editor assistance so authors do not have to hand-maintain delimiter-heavy source. A future LLM scan can suggest missing anonymity blocks only within explicitly shared text; author review controls the replacements. Keep work-recognition citation cues in editable source, while compiling reader citations from bibliographic metadata.

## Candidate design principles to assess in the PRD

Anchor annotations to a document revision and passage, retaining quoted context and change history. When edits make an anchor ambiguous, expose that state rather than silently moving a comment. Reviewer-response entries should connect reviewer point, original passage, revision/diff and author explanation.

Keep storage/version adapters separate from editing UI and diff calculation. The present file-backed editor is a bounded local prototype; Git is the proposed long-term backend, not a capability claimed by that prototype. Treat restoration as a new revision, preserving the version being restored over.

Keep human interpretation, model criticism, identifier validation and source-backed claim verification distinct in both records and UI. The eventual PRD should define user roles/access, private/public branches, annotation export rules, disclosure controls, and evidence required for publication claims.

## Observations to carry forward from the current exercise

Use actual runtime findings and tests, including recovery, stale preview/export states, conflicts, equation readability, citation panels, anonymized outputs, print/PDF fidelity and version diffs. The local prototype already separates typing recovery from explicit versions, keeps preview/export tied to saved text, and aligns source/preview automatically without a Sync button. It matches prose around the caret with proportional fallback; long edits and repeated prose can make alignment approximate. A reusable source-anchor/audience/saved-preview contract is a Draft request.

Separate reusable Draft improvements from project-owned scientific/model judgments. Record implemented, verified, integrated and released work separately. Tests and code reviewers use synthetic/public fixtures, never the private manuscript, baseline, editorial history or the selected public working-letter artifact. Software acceptance does not supply coauthor consent, author declarations, publication approval or journal submission authority.

## Figures and executable model examples

Executable examples are a subtype of Draft's existing Figure block, such as `{figure js:contamination | ...}`, rather than an independent `{js_figure}` grammar. Image and computed figures share alt text, caption, provenance, alignment/width/wrap, stable labels, numbering and references. The computed subtype adds its registered renderer and named saved parameters so the author can see what changed. Randal selected saved settings per figure, updated explicitly, rather than inheriting another page's current controls. The contamination example is the first registered renderer and reuses the explorer's model. A general JavaScript-authoring interface remains a separate design discussion. Static publication/PDF output must preserve the exact resolved settings, seed and a reproducible picture.

Draft needs a placement policy that can collect full figures at the end while optionally showing inline thumbnails. Hovering or focusing a Figure reference or its thumbnail previews the figure and complete legend; activating it navigates to the canonical full figure. Reference, thumbnail, preview and export must resolve the same stable figure ID and version. Provide a touch/keyboard equivalent to hover, and avoid independent thumbnail copies that drift after parameter changes. The local desk now prototypes end figures, optional linked thumbnails and shared hover/focus previews, with a print caption sheet and separate full-figure pages. This has not been adopted upstream. General Table management remains proposed.

## Revision and retention report

The live writing exercise also identified a prose-only proofreading adapter: selected passages should be available to tools such as Grammarly without exposing structural Markdown, equations or citation blocks. Protect those objects from replacements and retain source anchors for individually accepted suggestions. A hosted custom agent is an external processor and needs an explicit grant and a payload/result/acceptance record. An optional retained edit-event replay is distinct from current browser recovery and explicit saved versions; curated sharing should support an authorship challenge without disclosing confidential notes or treating keystroke capture as a prerequisite for credible authorship.

Randal wants a later report comparing the initial assistant draft (colloquially “version 0”) with a selected current revision. Preserve a named baseline with source hashes and origin revision, independently of software version numbers. The first writing-desk snapshot is the bounded baseline available in this exercise; do not retrospectively claim it records every earlier drafting step.

The existing **Original wording** overlay marks exact saved-prose overlap for a selected audience and baseline; moved prose can match, structural/generated content is excluded and work limits can produce a partial result. [The editor guide](editor.md) owns its precise matching rules. It is not a word-level revision report, a semantic-retention measure or proof of authorship. Baseline selection and unavailable/partial state must remain visible; ordinary exports do not acquire the original source merely because the overlay was used.

Show paragraph and word-level additions, removals and revisions, plus retained passages with author-supplied reasons where useful. Keep reported counts descriptive. A retained-passage rationale is an explicit human statement, not an explanation invented by the model; a percentage edited cannot by itself prove authorship or scientific checking. Carry the deliberately selected original baseline into an isolated writing copy without copying the whole private history. Exporting that eventual report is a separate disclosure decision, since unchanged passages, quoted diffs and rationales can reveal confidential material.

## Decisions for the bounded PRD

Select the first author/reviewer workflow and its required roles, then define the grant boundary, revision/annotation anchors, payload records and selected-history export needed to make that workflow testable. Assess Stencila and the other recorded precedents before inventing formats. Keep live coediting, general code execution, public replay and journal-specific templates optional until their value and acceptance criteria are clear. Draft readiness, paper.inator integration, live activation, upstream contribution and scholarly release each need their own acceptance; this notebook starts none of them.
