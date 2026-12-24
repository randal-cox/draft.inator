# API reference

Every export of `src/editor/`, every option of `mountEditor`, every host event, the classic-script globals, and the
CSS custom properties, as of `main`. For a step-by-step guide read [integration](integration.md) first; for the
reasons behind each feature, [the editor in depth](editor.md). `npm test` fails if an export, an option, or an event
is missing from this page (`tools/docs-check.js`).

**Stability.** Three tiers:

- **Host API**: `mountEditor`, its options, the editor object, the events, the version store interface, and the
  globals of the [data contract](data-contract.md). Changed only additively, recorded in [the changelog](../CHANGELOG.md).
- **Pure helpers**: modules with no DOM (`document.js`, `numbering.js`, `crossref.js`, `code.js`, `merge.js`,
  `words.js`, `tables.js`, `breaks.js`, `audience.js`, `anonymity.js`, `frontmatter.js`, `yaml.js`, `markdown-extras.js`, `docx.js`, `omml.js`).
  Safe in Node 22, a Cloudflare Worker, or a build. Used by hosts and servers; changes are recorded in the changelog.
- **Internal**: everything else is exported so the tests can reach it (dialogs, panels, timers). Use it if you must,
  but expect it to change; ask for a host API instead (see [AGENTS.md](../AGENTS.md)).

Contents: [editor.js](#editorjs) · [mountEditor options](#mounteditor-options) · [The editor object](#the-editor-object) ·
[Events](#events) · [Version store](#version-store-interface) · [Classic scripts](#classic-scripts-and-globals) ·
[Pure helpers](#pure-helpers) · [Host helpers](#host-helpers) · [Internal modules](#internal-modules) ·
[CSS custom properties](#css-custom-properties)

## editor.js

| Export | |
|---|---|
| `mountEditor(root, options)` | Build the editor in `root` (an element); returns [the editor object](#the-editor-object). Throws if `forms.js` isn't loaded, or `collection` names no collection in `window.DRAFT_COLLECTIONS` |
| `renderArticle(text, options)` | The article as the preview draws it, without an editor: `{ html, title, words, citations, figures, equations, crossref, formatted, diagnostics }`, plus `compileError` if the citation compiler stopped. Options: `render`, `blocks`, `imageURL(path)` (null: shown as a note), `document` (settings, partial allowed), `refNames`, `math` (the KaTeX object itself, not `{ katex }`), `mathMacros`, `citations` (`{ compileHTML, cache, citationStyle }`), `hoverTitles` (`false`: no reference tooltips), `audience` (an audience or audiences: `{access …}` passages are chosen for it first; the result's `audience` lists passages that can't be read, also in `crossref`; left out, the text is drawn as written), `access` (the host's grammar, as mountEditor's `access`) |
| `bodyKind(body)` | `'html'` when most of a body is inside HTML elements, else `'markdown'` (the editor edits Markdown) |
| `recoveryChoice(given, kept)` | What to do with a kept draft: `'none'`, `'same'`, `'offer'`, or `'offer-changed'` |

## mountEditor options

| Option | Type | Meaning |
|---|---|---|
| `text` | `string` or `() => string \| Promise<string>` | The text to edit (the body, or the whole file with the Details panel) |
| `render` | `(markdown) => html` | The preview's Markdown renderer. Must escape raw HTML |
| `save` | `(text) => Promise<string \| void>` | Adds Save. The returned string is shown; a throw is shown (`code: 'conflict'` merges; `'forbidden'`, `'not-found'` say it can't be saved here) |
| `done` | `(text) => void` | Adds Done |
| `reset` | `() => Promise<string>` | Adds File → Start again from the sample |
| `label` | `string` | The badge. Default `'Editing'` |
| `previewClass` | `string` | Extra class on the preview (`di-article` is always there) |
| `fullWindow` | `boolean` | No frame, `height: 100%` |
| `layout` | `'split' \| 'stacked' \| 'write' \| 'preview'` | First arrangement; a choice remembered under `storageKey` wins |
| `bodyOnly` | `boolean` | The text box holds the whole text, whatever `collection` or `fields` say |
| `header` | `HTMLElement` | Shown above the toolbar and text (above Details) |
| `storageKey` | `string` | `localStorage` prefix for the recovery copy, uploads, and View choices. Off by default |
| `versions` | `true \| { key?, limits?, timing? } \| store \| { store, timing? }` | Versions ([store interface](#version-store-interface)). `limits`: `keepAllHours` (24), `keepSittingsDays` (30), `keepWeekly` (true), `perDocumentBytes` (20 MB), `totalBytes` (200 MB), `maxVersions`. `timing`: `pause` (30 000 ms), `minWords` (20), `minWork` (120 000), `every` (300 000), `sittingGap` (1 800 000), `bigPaste` (200 words) |
| `merge` | `{ fetch?, accepted?, extraItems?, onExtraItem? }` | `fetch({ reason, error, version, base, text, editor })` → `{ base?, theirs, label?, extraItems? }` or `null`; `accepted({ trigger, text, base, theirs, version })`; `extraItems({ trigger, editor })` → items `{ id, title, summary?, choices: [{ id, label }], chosen?, resolved? }`; `onExtraItem(id, choiceId, view)` → `{ chosen, resolved, summary }` |
| `zones` | `(text) => Array<{ start, end, zone? , marker?, problem? }>` | Audience zones for merges |
| `zoneLabel` | `(name \| null) => string` | A zone's readers in words; `null` is text outside every zone |
| `file` | object | File items: `new`, `open`, `importFile`, `importCitations`, `save`, `saveVersion`, `versions`, `settings`, `print` (each `true`, `false`, or `(editor) => void`), `export` (`string[]` of `'markdown'`, `'html'`, `'pdf'`, or `true`/`false`), `more` (`[{ label, run(editor) }]` or `{ label, items }`) |
| `openFiles` | `boolean` | `false`: no Import a file (older name) |
| `blocks` | `string[]` | Only these block ids (`'citation'`, `'figure'`) |
| `images` | `Array<{ label, path, url? }>` | Images a figure can choose |
| `publicFolder` | `string` | Upload path written in tags. Default `'/uploads'` |
| `math` | `{ katex, macros?, refNames? }` | Maths; `refNames: { eq, fig, tab }`, each `n => words` |
| `tidy` | `{ codemirror }` | Tidy view (the vendored CodeMirror module namespace) |
| `citations` | `{ compileHTML, cache, citationStyle?, inspectorAttributes? }` | Formatted citations; style default `'chicago-author-date'` |
| `importer` | `{ process, describe?, siteCache?, onRecords?, recordId?, handTyped?, siteWorks? }` | Import citations. `process` is cite.inator's `processImportRequest`; `handTyped`: `'require'`, `'block'` (default), `'warn'`, `'off'`; `siteWorks`: `'offer'` (default), `'prefer'`, `'require'` |
| `showImport` | `boolean` | Import citations shown greyed when there's no importer |
| `document` | object | The article's own document settings (body-only hosts) |
| `documentDefaults` | object | Site settings over `window.DRAFT_DOCUMENT` |
| `documentDialog` | `{ applyLabel? }` | The Document settings button's words |
| `collection` | `string` | A collection in `window.DRAFT_COLLECTIONS`: adds the Details panel; `text` is the whole file |
| `fields` | `Array<object>` | Or the collection's fields directly (Sveltia's format) |
| `entries` | `Record<string, Array<object>>` | Entries by collection, for relation, list, and order fields. Default `window.DRAFT_ENTRIES` |
| `slug` | `string` | The page's slug (left out of its collection's other entries; names exports) |
| `audiences` | `false \| Array<{ id, label?, audiences? }>` | View → Audience: the copies the preview can show (`audiences`: the audience names that copy reads as; default `[id]`). Default Public (`public`) and Reviewer copy (`reviewers`); with `reviewers` in the list come View → Audience → Reviewer copy, File → Download reviewer copy, Insert → Anonymous wording…, and Tools → Check anonymity…. Leave `reviewers` out for none of the reviewer items (`audienceOffers`). `false`: none of these, and the preview draws `{access …}` as written. A preview setting, never access control |
| `insert` | `{ anonymous?: false }`, or `false` | `anonymous: false` (or `insert: false`) leaves out Insert → Anonymous wording… and Tools → Check anonymity… (its fixes write anonymous wording, inline), for a host whose grammar refuses the inline form; the reviewer copy stays while `reviewers` is in `audiences`. A passage already in the text still opens with Edit (⌘E) or its chip, and keeps its form. Default: on. Other keys are other Insert items (PR #135) |
| `access` | `{ groups?: string[], acceptEarlier?: boolean }` | The host's `{access …}` grammar, used everywhere the editor reads passages (the preview, chips, copies, the check). `groups`: the audiences the site has (`['members', 'reviewers']`); any other name in a passage is a located problem, and no copy is made. `acceptEarlier: true`: cms.inator's earlier block spelling (`{only X}`, `{otherwise}`, `{end only}`, each a line of its own) is read as `{access X}`, `{access otherwise}`, `{access end}`, with a note (`notes`), not a problem; a text that mixes it with `{access …}` gets no leniency (every earlier marker is a problem, fails closed); `{anonymous …}` is never accepted. Default: no `groups` (any name), earlier spellings are problems |
| `anonymity` | `{ authors?, sites? }` | For Tools → Check anonymity…: the authors (`["Ada Lovelace"]`, `"Lovelace, Ada"`, `{ given, family }`, or a function returning a list; added to the front matter's `author`/`authors`) and their own sites (`["example.org", "github.com/ada"]`, or a function) |

## The editor object

| Member | |
|---|---|
| `ready` | `Promise<void>`: the text has loaded and the editor is drawn |
| `text` | Get: the whole text now. Set: replace it (a `'change'` with `source: 'api'`; with versions, a version before and after) |
| `handTyped` | `{ count, examples }`: author–date citations typed by hand |
| `focus()` | Focus the text pane |
| `setLayout(id)` | Change the arrangement |
| `on(type, fn)` | Listen; returns an unsubscribe function. Unknown `type` throws a `TypeError` |
| `off(type, fn)` | Stop listening |
| `insert(value, { at })` | Insert at the cursor (replacing the selection) or at offset `at`, one undo step; returns `{ start, end }` in `text`. With Details, `at` inside the front matter throws a `RangeError` |
| `flush()` | Report typing still waiting, now |
| `saveVersion(nameOrOptions)` | A saved version (`'name'` or `{ name }`); resolves to its VersionInfo. Throws when versions are off |
| `versions` | The store, or `null`. The browser store adds `clear({ prefix }?)` |
| `openVersions()` | Open the Versions panel (or your `file.versions` function) |
| `openMerge({ theirs, base?, label?, extraItems? })` | Resolves `{ accepted: true, text }` or `{ accepted: false }`. Saves nothing |
| `mergeView` | `{ isOpen, updateExtraItem(id, { chosen, resolved, summary }), leave() }` |
| `document` | Get or set the article's own settings (setting isn't an event) |
| `documentSettings` | The resolved settings |
| `openDocumentSettings()` | Open the dialog (or your `file.settings` function) |
| `audienceText(id)` | The body (no front matter) for a copy in the Audience list (`'public'`, `'reviewers'`, …) or any audience name or names. Throws an `AudienceError` (`problems`, each with `line`, `column`, `message`) when a passage can't be read |
| `audience` | Get or set the copy the preview shows (an Audience list id; `null` without the list). An unknown id throws a `RangeError` |
| `checkAnonymity()` | Open Tools → Check anonymity… (with a reviewers copy in the list, and `insert.anonymous` not `false`) |

## Events

`'change'`, `'provenance'`, `'version'`, and `'document'` (`HOST_EVENTS`).

**`'change'`** `{ text, source }`. Typing and the Details panel are reported after a 300 ms pause (`DEBOUNCED`);
everything else at once, with typing still waiting reported first.

| `source` | |
|---|---|
| `typing` | Typing, deleting, cutting, a formatting button |
| `paste`, `drop` | Pasted, or dropped from outside |
| `undo`, `redo` | Undo or Redo |
| `api` | `editor.text = …` |
| `insert` | `editor.insert()` |
| `block` | A block form saved (citation, figure, equation, cross-reference, table, break), a break inserted, captions attached |
| `proofread` | Proofread view's Done |
| `open-file` | File → Import a file… |
| `import` | Import citations, or Save without importing |
| `details` | The Details panel |
| `document` | Document settings written into the front matter (Details panel only) |
| `restore`, `reset` | Kept changes restored or a version restored; Start again |
| `merge` | A merge accepted |

**`'provenance'`** `{ kind, range: { start, end }, text, detail }`, just after its `'change'`;
`editor.text.slice(range.start, range.end) === text`.

| `kind` | `detail` |
|---|---|
| `paste` | `{ types }` (clipboard MIME types); spreadsheet cells add `as: 'table'` or `as: 'text'` |
| `drop` | `{ types }` |
| `open-file` | `{ name, how: 'insert' \| 'replace' }` |
| `import` | `{ citations: 'converted' \| 'unresolved' }` |
| `block` | `{ block: 'citation' \| 'figure' \| 'equation' \| 'reference' \| 'table' \| 'break' }` |
| `proofread`, `insert` | `{}` |

**`'version'`** VersionInfo: `id`, `at`, `kind` (`VERSION_KINDS`: `auto`, `saved`, `restored`, `set-aside`), `reason`
(`VERSION_REASONS`, and `merge`), `name`, `base`, `restoredFrom`, `actor`, `sitting`, `words`, `size`, `added`,
`removed`, `spacing`, `removable`, `whyNot`, `sent`. Not sent when nothing new was made.

**`'document'`** `{ changes, paths, document, settings }`: only the changed keys (`null`: removed), their dotted
paths, the article's whole settings now, and the resolved settings.

## Version store interface

Any object with `list`, `read`, and `add` functions (`isVersionStore`):

| Method | |
|---|---|
| `list({ before, limit })` | `{ items: VersionInfo[], more }`, newest first, ordered by version time |
| `read(id)` | `{ ...VersionInfo, text }` |
| `add({ text, kind, reason, name, base, restoredFrom, sitting, at, age, key })` | `{ version, newer }`. `key` is an idempotency key (same on retries); `at` is capture time (writer's clock); `age` ms since capture (time it by your clock: now − `age`); the `at` you return is authoritative |
| `rename(id, name)`, `remove(id)` | Optional; shown where present |
| `subscribe(fn)` | Optional; call `fn(info)` for versions added elsewhere; returns an unsubscribe function |
| `restore(id, { text })` | Optional; replaces the editor's own Restore |
| `where` | Optional words for messages ("the server") |

Errors carry a `code` (`VERSION_ERRORS`: `offline`, `conflict` with `newer`, `full`, `forbidden`, `not-found`); four
are final (`FINAL_ERRORS`); others are retried on the `RETRY` schedule. Make them with `versionError(code, message,
extra)`. Details: [the editor in depth](editor.md#versions).

## Classic scripts and globals

| Script | Sets | |
|---|---|---|
| `src/editor/forms.js` | `window.DraftForms` (`components`, `drawForm`, `pendingChecks`, `el`, `assets`, `imageSources`, `publicFolder`, `citeExample`), and `window.CMS` when absent | Draws the blocks' forms outside Sveltia. Load first |
| `src/blocks/citation.js` | `window.DRAFT_CITATION` (`parse`, `build`, `addWorks`, `writeId`, `keyword`) | The Cite block; reads `DRAFT_WORKS`, `DRAFT_TOPICS`, `DRAFT_CITATION_KEYWORD` |
| `src/blocks/figure.js` | `window.DRAFT_FIGURE` (`parse`, `build`) | The Figure block |

The host's globals (`DRAFT_WORKS`, `DRAFT_TOPICS`, `DRAFT_COLLECTIONS`, `DRAFT_ENTRIES`, `DRAFT_CITATION_KEYWORD`,
`DRAFT_DOCUMENT`) are in [the data contract](data-contract.md).

## Pure helpers

### document.js

Document settings: numbering and words, in layers (built-in, site, collection, host, article).

| Export | |
|---|---|
| `SETTINGS` | Every setting: `{ path, group, label, default, … }`, in dialog order |
| `GROUPS` | `[{ id: 'numbering' }, { id: 'words' }]` with labels |
| `LAYERS`, `LAYER_NAMES` | Layer ids, lowest first, and their names |
| `DEFAULTS` | The built-in settings (frozen) |
| `getPath(obj, path)` | Read a dotted path |
| `validValue(setting, v)` | Whether `v` is allowed for a setting |
| `resolveDocument(layers)` | The settings a page ends up with |
| `describeDocument(layers)` | `{ settings, from, ignored }`: where each value came from |
| `asSettings(given)` | Full settings from a resolved or partial object |
| `mergeLayers(a, b)` | Deep merge, `b` winning |
| `siteLayers({ global, defaults, collection })` | `{ site, collection }` from `DRAFT_DOCUMENT` and `documentDefaults` |
| `documentChanges(before, after)` | `{ changes, paths }` between two article layers |
| `withSetting(article, path, value)` | An article layer with one setting set or removed |
| `readDocumentSettings(frontMatter)` | `{ value, readable, kept }`: the `document:` key |
| `writeDocumentSettings(frontMatter, before, after)` | Front matter with only the changed settings written |
| `sectionStarts(text, level, inCode)` | Where each section heading starts |
| `documentNames(settings)` | `{ eq, fig, tab }`: number → words |
| `captionSeparator(settings)` | What follows a number in a caption |

### numbering.js

| Export | |
|---|---|
| `numberDocument(body, settings, { figure, cite, names })` | Every number, as the preview draws them: `{ labels, numbers, byStart, equations, figures, tables, unlabelled, refs }` |
| `citePattern(keyword)` | The Cite block's pattern for a keyword (linear time) |
| `FIGURE_PATTERN` | The Figure block's tag pattern |
| `figureLabel(body)` | A figure's label from its tag body |
| `codeFinder`, `codeRanges` | Re-exported from `code.js` |
| `CODE` | The old code pattern, kept for hosts that imported it (use `codeFinder`) |

### crossref.js

| Export | |
|---|---|
| `LABEL` | The label pattern source (`kind:name`) |
| `REF_NAMES` | Default words: `Eq. n`, `Figure n`, `Table n` |
| `findMath(text, inCode)` | Maths, labels, and `{ref …}` in order, outside code |
| `numberLabels(items, settings, { sections })` | `{ numbers, byStart }` |
| `refText(label, numbers, names)` | How a reference reads, or null |
| `mathHTML(m, katex, { number, macros })` | MathML for one piece of maths, or its source marked as an error |
| `checkCrossrefs(text, options)` | Problems: bad maths, missing labels, duplicates |
| `documentNames`, `sectionStarts`, `resolveDocument` | Re-exported from `document.js` |

### code.js

CommonMark's rules for code. `fenceOpen(line)`, `fenceLine(line, fence)` (whether a line closes a fence),
`fenceMarks(lines)` (`'open' | 'code' | 'close' | null` per line), `fenceRanges(text)`, `codeRanges(text)` (fenced and
inline code, `[start, end)` pairs), and `codeFinder(text)` (`offset => boolean`, the editor's test for "in code").

### merge.js

Prose-aware three-way merge and comparison. Design: [merging](merging.md).

| Export | |
|---|---|
| `merge3(base, mine, theirs, { within, maxWork, zones })` | `{ text, clean, conflicts, sources, spacing, simplified }`; `text` holds mine at each conflict |
| `resolve(result, choices)` | Settle conflicts (`'mine'`, `'theirs'`, `'base'`, `'both'`, or `{ text }`); adds `settled` |
| `revert(before, after, current, options)` | Undo one version's changes, keeping everything since |
| `compare(a, b, { maxWork })` | Blocks (`same`, `changed`, `del`, `ins`, `moved`, `moved-from`) with word parts |
| `checkAudience(base, mine, theirs, text, { zones })` | `{ ok, changes, unclear, problems, simplified }`: words whose readers would change |
| `CONFLICT_KINDS` | `edit`, `delete-edit`, `move`, `insert`, `audience`, with their headings |
| `AUDIENCE_REASONS` | Words for each `checkAudience` reason |
| `MERGE_LIMITS` | `{ maxWork, maxCharacters }` |
| `splitUnits(text)`, `tokenize(content)`, `sentencesOf(tokens)`, `alignUnits(A, B, budget)` | The steps: paragraphs, tokens (markers and maths whole), sentences, alignment |

### words.js

`WORD` (the word pattern), `wordsOf(text)`, `countWords(text)`, `spaceless(text)`, `isWord(t)`,
`wordDelta(before, after)` (`{ added, removed }`), `similarity(x, y)`, `similar(x, y)`, `budgetOf(max)`, and
`myers(a, b, budget)` (a bounded alignment).

### tables.js

| Export | |
|---|---|
| `parseTable(md)`, `writeTable({ header, align, rows })` | A Markdown table, read and written |
| `splitRow(line)`, `DELIM` | One row's cells; the delimiter-row pattern |
| `parsePastedGrid(text)`, `pastedTable(text)` | Cells pasted from a spreadsheet, as rows or as a Markdown table |
| `TABLE_OPEN`, `parseTableOptions(line)`, `writeTableOptions(options)`, `writeTableBlock(options, table)` | The `{table …}` … `{/table}` wrapper |
| `findTables(text)`, `tableAt(text, pos)` | Every table, or the one at an offset |
| `tableSummary(table, options, number, plain, word)` | What a table's chip says |
| `TABLE_LABEL`, `TABLE_STYLES`, `isNumbered(t)`, `numberTables(tables)`, `suggestLabel(title, taken)` | Labels, styles, and numbering |

### breaks.js

| Export | |
|---|---|
| `BREAK`, `KINDS`, `STARTS`, `MAX_COLUMNS`, `knownKind(type)` | The `{break …}` grammar |
| `parseBreak(kind, text)`, `findBreaks(text, inCode)`, `writeBreak(b, was)` | Read and write breaks (unknown options kept) |
| `breakLabel(b)`, `breakHTML(b)`, `breakChip(b)`, `columnsOpen(n)`, `COLUMNS_CLOSE` | How a break is named and drawn |
| `breakInsert(value, start, end, line)`, `breakDeletion(value, b)` | The edits Insert → Break and Delete make |
| `openBreak(editor, found)` | The Break dialog (internal) |

### audience.js

The `{access …}` grammar (data contract, "Audience passages"), read and written in this one module. Pure.

| Export | |
|---|---|
| `TAG`, `RESERVED`, `PUBLIC`, `REVIEWERS` | `'access'`; `case`, `otherwise`, `end`; the editor's two copies |
| `findAudience(text, access)` | `{ items, problems, notes }`: every inline passage and block outside code, and every problem (located; an earlier spelling carries `rewrite`; an audience not in `access.groups` carries `audience`). `notes`: earlier spellings read under `access.acceptEarlier` |
| `accessOptions(access)` | The `access` option made safe to read: `{ groups: Set \| null, acceptEarlier }` |
| `audienceOffers(options)` | What the editor offers, from mountEditor's options: `{ copies, reviewer, anonymous }` (View → Audience's list; the reviewer copy or `null`; whether Anonymous wording… and Check anonymity… are offered) |
| `resolveAudience(text, audience, access)`, `audienceText(text, audience, access)` | The text for an audience or audiences: `{ text, problems, notes }`, or the text (throws `AudienceError` on any problem) |
| `AudienceError` | Its `problems`: `{ start, end, line, column, message }` |
| `hasAudience(text)` | Cheap test: any passage, or an earlier spelling |
| `inlineChoice(item, audience)`, `blockChoice(item, audience)`, `visibleRanges(text, audience)` | What a reader reads of a passage, and which stretches of the text they see |
| `audienceZones(text, access)` | The `zones` option for merges, from this grammar |
| `readInline(text, at)`, `writeInline(values, was)`, `writeBlock({ cases, otherwise, form })`, `quoteValue(v)` | Read and write passages; unchanged options kept as written |
| `writeAnonymous(publicText, reviewText)`, `needsBlock(s)`, `describePassage(item, text)` | The Anonymous wording dialog's writing and reading |
| `audienceChips(text)` | Tidy view's chips |

### anonymity.js

| Export | |
|---|---|
| `checkAnonymity(text, { authors, sites, works, keyword, audience, access })` | Places where the reviewer copy may still identify the authors: `[{ rule, start, end, text, message, fix }]`. Rules, no AI |
| `ANONYMITY_RULES` | The rules and their headings, in order |
| `applyFix(text, finding)` | A finding's one-click fix: `{ text, start, end }`, or `null` when the text there changed |
| `authorNames(list)`, `authorsFromFrontMatter(values)` | Authors as `{ full, family }` |

### frontmatter.js and yaml.js

`splitFrontMatter(text)` → `{ frontMatter, body }`; `joinFrontMatter({ frontMatter, body })` is its exact inverse.
`readYaml(text, { maps })`, `writeYaml(text, changes)` (only changed keys' lines touched), `readFrontMatter(fm)`, and
`writeFrontMatter(fm, changes)`.

### markdown-extras.js

`markdownExtras(marked)`: a marked extension for footnotes, `^superscript^`, and `~subscript~`. `liftFootnotes(markdown)`
takes footnote definitions out of the text (used by it). Imports `code.js`: copy both.

### docx.js and omml.js

`docxToMarkdown(bytes, { parseXML, mediaPath })` → `{ markdown, review, probable, media, … }` from a `.docx`;
`unzip(bytes)`; `quoteValue(v)`. `ommlToLatex(node, unknown)` (Word equations), `tidyLatex(s)`, and `text(s)`.

## Host helpers

### versions.js

| Export | |
|---|---|
| `createBrowserVersions({ key, limits, kv, now, compress, broadcast })` | The browser store (IndexedDB), with `clear({ prefix })` |
| `memoryStore()`, `indexedDBStore({ name, idb })` | Its key-value back ends |
| `resolveVersions(options)`, `isVersionStore(v)` | What the `versions` option means |
| `versionError(code, message, extra)`, `VERSION_ERRORS`, `FINAL_ERRORS`, `RETRY` | Errors a store throws, and retrying |
| `VERSION_REASONS`, `VERSION_KINDS`, `kindLabel(info)`, `prunable(info)` | VersionInfo values |
| `DEFAULT_LIMITS`, `prunePlan(infos, { now, limits })`, `pruneTotal(all, totalBytes)` | Pruning |
| `SITTING_GAP`, `groupSittings(infos, { gap })` | Sittings |
| `AUTO_TIMING`, `autoVersions(options)` | When automatic versions are made |
| `versionSender(options)`, `SET_ASIDE_SLOW`, `setAsideKept(options)` | Sending versions, in order, with retries |
| `planRestore({ current, latest, chosen })`, `applyReplace(text, r)` | Restore's steps |
| `COMPARE_LIMITS`, `compareVersions(before, after)`, `lineDiff(before, after)` | Comparisons for the panel |
| `textHash(str)`, `pack(text)`, `unpack(stored)` | Storage |
| `whenLabel(iso)`, `changeLabel({ added, removed, spacing })`, `inWhere(where)`, `troubleText(e, where)` | Words |
| `countWords`, `wordDelta` | Re-exported from `words.js` |

### github.js

Saving where Sveltia's editorial workflow would:
`createWorkflowSaver({ token, owner, repo, base, labelPrefix, api, fetch })` → `{ load(entry), save({ …entry, text, sha, message }) }`; `SaveConflict` (an `Error` with
`code: 'conflict'`); `workflowBranch(collection, slug)`. See [the editor in depth](editor.md#saving-as-a-pull-request-the-way-sveltia-does).

### file-menu.js

`resolveFileMenu(options)` (what File holds), `EXPORT_FORMATS`, `exportName({ slug, title }, ext)`,
`standaloneHTML({ title, article, lang, at, articleClass })` (Export ▸ HTML's file), and `EXPORT_CSS`.

### host.js

`createEmitter()`, `HOST_EVENTS`, `DEBOUNCED`, `changeFeed(emit, options)`, `inputSource(inputType)`,
`insertedRange(before, after, hint)`, `provenance(kind, text, range, detail)`, and
`detailsFields(options, collections)`: the event plumbing behind `on()`.

## Internal modules

Exported for tests; open them through the editor, not directly.

| Module | Exports |
|---|---|
| `merge-view.js` | `createMergeModel(options)`, `createMergeView(options)`, `MERGE_WORDS`, `choicesFor(c)`, `choiceDone(choice)`, `withSpacing(c, text)`, `changeKey(ch)`, `zoneNamesIn(entries, text, start, end)`, `readersText(names, label)`, `markedDiff(from, to)` |
| `versions-panel.js` | `createVersionsPanel(options)` |
| `document-dialog.js` | `openDocumentSettings(bridge)` |
| `equation.js` | `openEquation(editor, math)`, `PALETTE`, `insertSnippet(tex, start, end, snippet)`, `keyName(face, snippet, name)`, `writeEquation({ tex, display, name })` |
| `table-dialog.js` | `openTable(editor)` |
| `audience-dialog.js` | `openAnonymous(editor, passage)`, `openAnonymityCheck(editor, check, known)` |
| `caption-review.js` | `openCaptionReview(editor)`, `proposeCaptions(text, options)`, `captionFor(item, choice)`, `attachCaption(text, item, choice, figure)`, `numberNote(item, choice)`, `suggestFigureLabel(text, n, figure)`, `seedFrom(probable)`, `paragraphs(text)`, `unwrap(s)`, `stripNumber(s)` |
| `importer.js` | `openImport(editor, options)`, `findHandTyped(text, process)`, `planUnresolved(text, process, options)`, `planReplacement(…)`, `siteStyleId(record, { taken })`, `siteEvidence(…)`, `isProbablyRight(match)`, `worksToKeep(preview, decisions)`, `decisionFor(i, choices)`, `citationContext(text, start, end)`, `citationKeyword()`, `PLACEHOLDER` |
| `proofread.js` | `openProofread(o)`, `proseBlocks(text, { chips })`, `blockEdits(block, got)`, `applyEdits(text, edits)`, `oneReplacement(text, edits)`, `shownAs(block)` |
| `tidy.js` | `tidySource(codemirror, { label, chips, open, tidy })` |
| `details.js` | `drawDetails(host, options)`, `panelFields(fields)`, `checkDetails(fields, values)`, `applyDetail(fm, name, value, hadKey)`, `relationOptions(field, entries)`, `orderOptions(name, siblings)`, `listSuggestions(field, siblings)` |
| `picker.js` | `picker(o)` |

## CSS custom properties

Set on `.di-editor` (or `.di-article` for the equation layout). Light defaults shown; dark values apply under
`prefers-color-scheme: dark` unless `data-di-theme="light"`, and always with `data-di-theme="dark"`.

| Property | Default | |
|---|---|---|
| `--di-bg` | `#fbfaf7` | Editor background |
| `--di-surface` | `#ffffff` | Bars, menus, cards |
| `--di-ink` | `#1d1b18` | Text |
| `--di-muted` | `#5d5850` | Secondary text |
| `--di-line` | `#d9d4ca` | Rules and borders |
| `--di-accent`, `--di-accent-ink` | `#7a2e1f`, `#ffffff` | Frame, badge, primary buttons, and text on them |
| `--di-focus` | `#1f5fbf` | Focus rings |
| `--di-mark` | `#fff1b8` | Highlights (the passage found in the preview) |
| `--di-error` | `#b3261e` | Errors |
| `--di-warn-bg`, `--di-warn-ink`, `--di-warn-line` | `#fff4d6`, `#6b3d00`, `#c27a00` | Banners and warnings |
| `--di-del-bg`, `--di-del-ink`, `--di-ins-bg`, `--di-ins-ink` | `#fbe3df`, `#8a1c12`, `#dff1e3`, `#1d5a2c` | Deleted and inserted words in comparisons and merges |
| `--di-sans`, `--di-serif`, `--di-mono` | System stacks | Fonts (none are loaded) |
| `--di-radius` | `12px` | The frame's corner radius |
| `--di-eq-indent`, `--di-eq-align` | `2.5em`, `left` | Displayed equations (on `.di-article`) |
| `--di-tidy-measure`, `--di-tidy-top`, `--di-tidy-font`, `--di-tidy-leading` | Set by Plain | Tidy view's column in Plain |
| `--di-tab-w`, `--di-tab-h` | Set by the table dialog | Internal |

Attribute: `data-di-theme="light" | "dark"` on the editor's element fixes the theme.
