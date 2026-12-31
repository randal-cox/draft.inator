# Versions, Undo, Save, and the File menu (proposal, 24 Dec 2026)

Status: **agreed with Randal; partly built.** Build steps 1 to 3 (the storage interface, the browser store, automatic
versions, Save, Save a named version, the Versions panel, and Set aside) are built: `docs/editor.md`, "Versions". So
are actors on versions (the `actor` option; `actor` and `sources` on VersionInfo) and, in the Tools menu, Compare
versions… and Who wrote what (24 Dec 2026, Randal: "highlighting who wrote what … mark by person or compare two
versions"): `docs/editor.md`, "The Tools menu". Since then (pull request `feature/versions-extras`): Find in versions
(the Find window's All versions), the list in the inator style (a checkbox on every row, select all that cycles all,
none, and as before; Undo, Redo, Delete, Export, Import, Compare, and Restore in a bar; a filter; who made each
version, where the store knows), the Edit menu with its movable Find window, the two-tabs warning with per-tab
recovery copies, the offline outbox kept in IndexedDB across a reload (for a host's store), every export naming its
version, and the demo's note about the shared GitHub Pages origin. The bar's Compare and Tools → Compare versions…
draw a comparison the same way (`src/editor/diff-view.js`), and undoing one version's changes opens the merge view.
Revert (File → Revert to last save, Revert to a named version ▸, and a Revert button beside Save) is built: section "Revert". Not built yet: "Forget everything in this browser", New and Open for the standalone page, the KR and github.js side,
and the rest of section 11's later steps. The direction was agreed with Randal on 24 Dec
2026; this writes it out, fills in the details, and names the pitfalls. Nothing in it changes what a block reads or
writes in a page, and the data contract is untouched: the storage interface below is editor API (`docs/editor.md`),
like the host hooks in PR #74.

Randal (24 Dec 2026): "we are moving sort of towards a no-save model if we can roll back fluidly and we capture stuff
frequently. Save in the File menu is a reasonably standard thing. We maybe should replicate standard File menu
conventions."

Sources: the contamination writing desk's notes and code (`docs/handoffs/contamination/` on `handoff/contamination`:
`draft-engineering-handoff.md` sections 3, 4, 5, and 12, `store.mjs`, `diff.mjs`, `word-comparison.mjs`; MIT, Randal's);
cms.inator's PRD, sections 6 and 6a; PR #74's host hooks (`src/editor/host.js` on `feature/host-hooks`); and
`src/editor/editor.js` and `github.js` on `main`.

## What happens today

| Thing | Today |
|---|---|
| **Undo and Redo** | The text pane's own: the browser's for the plain text box, CodeMirror's in Tidy view. Every insert (a block, Open a file, an import, Restore of a kept draft) is one undoable step. Lost on reload. Also in the Edit menu (since PR #106) |
| **Recovery copy** | Only when the host passes `storageKey`. 400 ms after typing stops, the whole text goes to `localStorage` as `{ text, base, at }`, and the status line says "Draft kept in this browser". On opening, the page's own text always loads; a kept copy that differs is offered (Restore them or Discard), with a warning if the page changed since. A successful Save forgets it. Uploads under 1.5 MB are kept beside it |
| **Versions** | None in the editor. KR has `admin/history.html` (a file's commits on `main`, a comparison of any two, and Restore that opens a pull request) |
| **Save** | A button, only when the host passes `save(text)`. Refuses when nothing changed or when citations typed by hand wait to be imported. No keyboard shortcut, and not in the File menu |
| **Sveltia-style saving** | `github.js`: each Save is a commit on `cms/<collection>/<slug>` in one draft pull request labeled `sveltia-cms/draft`; a stale `sha` throws `SaveConflict` and writes nothing |
| **File menu** (PR #72) | Open a file… (Word, Markdown, or text, replacing the article or put in at the cursor) and Import citations… |

## 1. The three layers

The desk found that people need three different things, and that mixing them confuses everyone (a disabled Save
button looked like autosaving every keystroke). Keep them apart, in the code and in the words on screen.

| Layer | What it's for | How long it lasts | Where it lives | What the writer sees |
|---|---|---|---|---|
| **1. Undo and Redo** | Taking back the last few changes | This sitting; gone on reload | The text pane, in memory | ⌘Z and ⇧⌘Z, and Edit → Undo and Redo |
| **2. Recovery copy** | A crash, a closed tab, a dead battery | Until the next version, Save, or Discard | This browser (`localStorage`), one copy, overwritten | "Kept in this browser"; Recover or set aside on return |
| **3. Versions** | Going back days later; seeing what changed; "what I sent Christopher" | Until pruned (automatic ones) or removed by the writer | The host (the site, a server, or this browser) | File → Versions…: a list, a comparison word by word, Restore, a name |

**Restoring makes a new version.** Nothing in the list is ever overwritten or rewound, so restoring the wrong one
costs nothing: restore again.

The recovery copy stays in `localStorage` because it is written synchronously, which is the only kind of write a
browser reliably finishes while a tab is closing. Versions go somewhere bigger and slower (below). On return, a
recovery copy newer than the latest version is still offered, but **Discard becomes "Set aside"**: the copy becomes a
version ("Set aside on 24 Dec, 14:02") instead of vanishing, so nothing is lost by a wrong click. Set aside always answers: "Setting aside…" at once; if an
earlier version is still being kept (versions are added one at a time), it says so after a few seconds, or that this
one will be kept when the earlier one is sent, and says the outcome when it comes. The recovery copy is forgotten only
once its version is kept (`setAsideKept`, `src/editor/versions.js`).

## 2. Towards no Save

Versions are captured often enough that nobody needs to press Save to be safe.

### When an automatic version is made

| Moment | Rule (defaults, to tune with use) |
|---|---|
| A pause | Typing stops for 30 seconds, and the text differs from the last version by at least 20 words or 2 minutes of work |
| Steady typing | At most one every 5 minutes while the text keeps changing |
| Leaving | The tab is hidden or closed (`visibilitychange`, `pagehide`). The recovery copy is written at once; the version is made from it on return if the write couldn't finish |
| Big changes | Just before and just after Open a file, Import citations, Save without importing, a paste or drop of 200 words or more, replacing the whole text, and Restore |
| Coming back | The first change of a new sitting |

Identical text never makes a second version. A change that only alters spacing still does: whitespace is part of the
source (the desk's rule), but the list says "only spacing changed".

### Sittings keep the list readable

A **sitting** is a stretch of work without a 30-minute gap, or until the page is reopened. The list shows one line per
sitting ("Today, 09:10 to 10:40 · 7 versions · +420 words, −35"), closed; open it to see every version in it.
Named and saved versions always show on their own line, even inside a closed sitting.

### Save (⌘S) stays

Hands expect ⌘S, and "Save" in a File menu is the convention, so both stay. They mean **"make a version now"**:

- **⌘S or File → Save** makes a version at once, with no dialog, marked *saved*. The status line says what happened
  ("Version saved, 14:02 · Name it"), and **Name it** opens a field in place.
- **File → Save a named version…** asks for a name first ("sent to Christopher", "before the reviewers' changes").
- Where the host also sends text somewhere (a pull request, a server), Save does that too; see "Hosts".
- Save still refuses as it does today (citations typed by hand, Details that fail their checks), and says why. A
  refused Save still leaves an automatic version, so refusing never risks the text.
- Save when nothing changed says so ("No changes since the version saved at 14:02") rather than looking broken.

### What the status line says

Words must never claim more than happened. "Saved" means a version exists *where the host keeps versions*; "sent" or
"on the site" means the host's own save (a pull request) succeeded.

| State | Wording |
|---|---|
| Typing, recovery copy written | "Kept in this browser" |
| Automatic version made | "Version kept, 14:02" |
| Saved, browser store | "Version saved in this browser, 14:02" |
| Saved, and the host's save succeeded | "Saved, 14:02 · pull request updated" (the host's message, as today) |
| Changes since the host's last save | "3 changes not yet on the site" (git hosts only) |
| Storage failing | "Versions aren't being kept: there's no room left in this browser" (the store's `where`: "on the site" for a server; never silent) |

## 3. Save and the File menu

Randal (24 Dec): the File menu also holds **Document settings…**, like Page Setup or Properties: the dialog proposed
in [document settings](document-settings.md) (numbering, placement, print, and cite.inator's own document options,
such as the endnotes heading, as a Citations group). It is placed here, not designed here.

| Item | Shortcut | Today | Notes |
|---|---|---|---|
| New | none | New | Only where the host has somewhere to put a new document (the standalone page; cms.inator's new entry). Hidden otherwise |
| Open… | ⌘O | New | The host's list of documents (cms.inator's entry list; the standalone page's documents in this browser). Hidden when the host has none |
| Open a file… | none | **Exists** (#72) | Word, Markdown, or text; see question 2 about its name |
| Import citations… | none | **Exists** (#72) | |
| — | | | |
| Save | ⌘S | Button exists; menu item and shortcut new | Makes a version; and the host's save, if any |
| Save a named version… | none | New | |
| Revert to last save | none | **Built** (26 Dec 2026) | Back to the newest saved version, asked first; also the head's Revert button. See "Revert" |
| Revert to a named version ▸ | none | **Built** (26 Dec 2026) | The five newest named versions, then More… (Versions…) |
| Versions… | none | New | Opens the Versions panel |
| — | | | |
| Document settings… | none | Proposed (#80) | See [document settings](document-settings.md) |
| — | | | |
| Export ▸ Markdown (.md) | none | New | The text exactly as saved, front matter included when the editor holds it |
| Export ▸ HTML (.html) | none | New | The preview as one standalone file, citations and math drawn, styles inlined |
| Export ▸ PDF | none | New | Print, with "Save as PDF" chosen by the writer; the print rules breaks already use |
| Print… | ⌘P | New | The article as the preview draws it, without the editor around it |

Later, from the roadmap: Check the article, and Word count. The Edit menu (Undo, Redo, Cut, Copy, Paste, Select all,
Find…, and Find in versions…) came with PR #106: `docs/editor.md`, "The Edit menu".

Every export names the version it came from (its time, and its name if it has one) in the file: in the HTML's
`<meta>` and a line at the end, so a copy sent out can be traced back (the desk's rule). **Built:** with versions on, both say
which version, or "unsaved changes" since the newest; the Markdown says it in an HTML comment added as its last line
(so the Markdown is no longer exactly the text when versions are on).

### Shortcuts the browser already uses

The editor listens only while focus is inside it, so the host page's own keys are untouched. ⌘ on a Mac, Ctrl
elsewhere, shown that way in the menus.

| Keys | Browser's own | Can a page take it? | Proposal |
|---|---|---|---|
| ⌘S | Save the web page | **Yes**, everywhere (`preventDefault`); Google Docs and Figma do | Take it: Save |
| ⌘P | Print | Yes, but no need | Let the browser print; a print stylesheet and a `beforeprint` listener draw the article (even in write-only view) and hide the editor |
| ⌘O | Open a local file | Yes in Chrome, Edge, and Firefox (Google Docs takes it); to check in Safari | Take it for Open… only where Open… exists; otherwise leave it alone |
| ⌘N | New window | **No**: Chrome and Edge never pass it to a page, and the others can't be relied on | No shortcut for New |
| ⌘Z, ⇧⌘Z | Undo, Redo | Already the text pane's | Unchanged |
| ⌘W, ⌘T, ⌘Q | Tab, window, quit | No | Never used. Leaving is covered by the recovery copy |

## 4. The storage interface

**The host stores versions; draft.inator draws the panel.** A host passes a small object, in the style of PR #74's
hooks. Everything is asynchronous; ids are opaque strings (a commit SHA, a database key, a UUID), never counted on as
numbers, because two copies can each make "revision 17" (the desk's warning).

```js
mountEditor(el, { …, versions: store });

const store = {
  where: 'this browser',                  // in words, for the panel: "this browser", "the site", "the server"
  async list({ before, limit = 50 } = {}),  // → { items: [VersionInfo], more: boolean }, newest first
  async read(id),                         // → { ...VersionInfo, text }
  async add({ text, kind, reason, name, base, restoredFrom, sitting, at, age, key }),
                                          // → { version: VersionInfo, newer: VersionInfo | null }
  async rename(id, name),                 // optional → VersionInfo
  async remove(id),                       // optional → nothing (deletes at once; from Recently deleted too)
  async trash(id),                        // optional, with untrash and deleted → VersionInfo with deletedAt
  async untrash(id),                      // optional → VersionInfo (back in the list, in its place by time)
  async deleted(),                        // optional → { items: [VersionInfo with deletedAt] }, most recently deleted first
  subscribe(fn)                           // optional: fn(VersionInfo) when another tab, person, or the host adds one; returns unsubscribe
};
```

Added after cms.inator's review of PR #87: `at` is when the editor captured the text, so a version sent late keeps its
place in time (order the list by it); `key` is an idempotency key, made once per version and reused on every retry,
so a store ignores a second copy whose first answer was lost; `base` is captured once and kept on retries. A version
heard through `subscribe` whose text is the editor's own (a body-only host's version for its title or audience)
becomes the newest the editor knows.

Added 24 Dec 2026 (Randal, after PR #106; additive): **Recently deleted.** A store with `trash`, `untrash`, and
`deleted` keeps a deleted version for a while (the browser store: `limits.keepDeletedDays`, 30) instead of removing it:
`list` leaves it out, `read` still reads it, `deleted()` lists it with `deletedAt` (ISO), `untrash` puts it back, and
`remove` deletes it for good. The panel's Delete then uses `trash`, and only Recently deleted's Delete permanently
uses `remove`. A store without them works as before: Delete removes at once, asked first, and Undo puts versions back
where the store has `import`.

Added after cms.inator's second review: `age` is the milliseconds from capture to this send, recomputed on every
retry, so a store shared between computers times a version by its own clock (its now minus `age`) rather than trusting
each computer's `at`; **the `at` the store returns is authoritative**, and the editor uses it, not its own clock, for
which version is its newest and for comparing versions it hears. A store with one clock (the browser store) may keep
`at`.

**VersionInfo:**

| Field | Meaning |
|---|---|
| `id` | Opaque string |
| `at` | ISO time it was made |
| `kind` | `auto`, `saved`, `restored`, or `set-aside` |
| `reason` | Why: `pause`, `timer`, `leave`, `import`, `open-file`, `paste`, `replace`, `restore`, `save`, `recovered`; since Revert, `before-revert` and `revert`; since the close flow, `before-discard` and `discard` |
| `name` | The writer's name for it, or none |
| `base` | The version the text was edited from (its parent) |
| `restoredFrom` | For `restored`: the version whose text this is |
| `actor` | `{ id, name, kind, basis }` when the host knows who: `kind` is `human`, `model`, or `system` (left out when the host didn't say); `basis` is `signed-in`, `declared`, or `this-browser`. Null when unknown, never guessed. Built (the `actor` option) |
| `sources` | Optional (built): `[{ start, end, version?, actor? }]`, where stretches of this version's text came from: a merge's other side (`version`), or a composer the version's actor accepted (`actor`, such as a model's suggestion) |
| `sitting` | Opaque id grouping versions of one sitting |
| `words`, `size` | For the list; optional |
| `removable` | Whether `remove` will truly remove it; `whyNot` says why not ("On the site's public history") |
| `sent` | Optional: the host's save that carried it (a pull request, a commit) |
| `deletedAt` | Only in Recently deleted (`deleted()`, `trash`): the ISO time it was deleted |

**Rules for `add`:**

- The editor calls `flush()` (PR #74) first, takes the text at that moment, and keeps typing open: words typed while
  `add` is in flight belong to the next version (a desk test worth porting).
- One `add` at a time per document; the editor queues the rest (the desk's `enqueue`).
- An automatic version **never conflicts**: it records what this window had. If someone else has added a newer
  version since `base`, `add` succeeds and returns it as `newer`, and the panel says "A newer version was saved
  elsewhere at 14:10 · Compare". Two windows make two branches of the list, both kept.
- A *saved* version may be refused with `conflict` when the host's own save can't go on (github.js's stale `sha`).
  Nothing is overwritten; the text is kept as an automatic version; the merge view opens (docs/merging.md).

**Errors** are thrown with a `code`, so a host needn't import classes:

| `code` | Meaning | What the editor does |
|---|---|---|
| `offline` | Can't reach the store now | Keeps the version in the outbox (in this tab, and in IndexedDB for a host's store, so it survives a reload) and sends it again, unchanged (`at`, `key`, `base`; `age` recomputed), on `online` and before the next version. A retried text older than the newest known doesn't become the newest. "Can't reach the site: versions are kept in this tab until you're back online" |
| `conflict` | Saved version refused: `error.newer` is what's there | As above |
| `full` | No room | Says so plainly; the recovery copy goes on |
| `forbidden` | Not allowed (signed out, no rights) | Says so once, and stops automatic versions for the rest of the sitting; Save still tries and reports it; a Save that gets through starts them again |
| `not-found` | `read` or `remove` of a version that's gone | Removes it from the list |
| anything else | A failure that may pass (a plain Error, a server's 500) | Shown verbatim, saying it will be tried again. The version stays in the outbox (later ones wait behind it) and is sent again after 5 s, 15 s, 1 min, 2 min, and 5 min, on `online`, and before the next version. After 6 failures it is given up, and the writer is told once |

`forbidden`, `full`, `not-found`, and `conflict` are final (sending the same version again gets the same answer): a
version waiting in the outbox that meets one is dropped, and the writer is told once.

A version going to a server as the tab closes can't count on `fetch` with `keepalive` (its body is limited to 64 KB)
or `sendBeacon`. So leaving only writes the recovery copy. **Built:** the outbox is also kept in IndexedDB (its own
database, `draft-inator-outbox`, keyed by the document), so a version still waiting when the tab closes is sent on the
next load, unchanged (`at`, `base`, `key`; `age` from its capture), and the store's idempotency key keeps a second copy
out. A host can keep it in memory only (`versions: { store, outbox: false }`); then a waiting version is lost with the
tab, and the recovery copy (where the host keeps one) brings the text back. The browser store needs no outbox.

**New on the editor** (beside PR #74's `on`, `flush`, and `insert`): a `'version'` event with the VersionInfo made,
and `editor.saveVersion({ name })`, so a host can make one (before publishing, say).

### The default: versions in this browser

`createBrowserVersions({ key, limits })` in `src/editor/versions.js`, for the standalone page and any host that wants
it. It uses IndexedDB (far more room than `localStorage`, and asynchronous), one record per version, the text
compressed with the browser's own `CompressionStream` (the editor already uses its partner to read Word files);
prose compresses three to four times. The pure parts (pruning, sittings, comparison) are tested in Node; the storage
is a thin layer over a key-value store, so tests use an in-memory one.

| Limit | Default |
|---|---|
| Automatic versions | All from the last 24 hours; then the last of each sitting for 30 days; then the last of each week |
| Room per document | 20 MB compressed (a 10,000-word article is about 20 KB compressed, so this is hundreds of versions) |
| Room in all | 200 MB, or half of what `navigator.storage.estimate()` says is free, whichever is less |
| When over | Remove the oldest automatic versions first |
| Never pruned | Named versions, saved versions, set-aside versions, what a Revert kept (`before-revert`), and the newest version |
| Still over | Stop making automatic versions and say so; Save still tries and reports `full` |

Pitfalls of browser storage, said in the panel ("Kept in this browser only"):

- **It isn't safe storage.** Clearing site data wipes it; a private window drops it on close; Safari may delete a
  site's storage after seven days without a visit; any browser may evict it under pressure unless the site asked for
  persistent storage (`navigator.storage.persist()`, requested the first time a writer names a version). So the
  panel offers **Download all versions** (one JSON file) and **Load versions from a file**. **Built** as the list's
  **Export** (the selected versions, or all) and **Import** (a file chosen or dropped on the button): Import skips
  versions already here (by id, idempotency key, or the same time and text), keeps fields it doesn't know, asks first
  only for a file from another document, never replaces a version, and Undo takes it back.
- **Same origin, same storage.** Every page on an origin can read it. The demo lives on `randal-cox.github.io`,
  which all of Randal's GitHub Pages projects share, so the demo says not to keep confidential writing there.
  **Built:** the demo says so once on `*.github.io`, until the writer chooses OK (`?pagesnote=1` shows it anywhere).
- **Two tabs, one document.** They'd overwrite each other's recovery copy. Each tab keys its recovery copy by a tab id,
  and a `BroadcastChannel` message lets the second tab say "This document is open in another tab". Both tabs' versions
  are kept. **Built:** both tabs say it once; on reopening, each kept copy is offered in turn, never one a tab open now
  is keeping.
- **Images aren't versioned.** A version holds text; figures name images by path. Uploads kept in the browser stay
  only as today (under 1.5 MB). A restored version whose image is gone shows the figure as missing, and says so.

## 5. The Versions panel

File → Versions… opens a panel beside the text (the preview's place), not a dialog, so the writer can read the text
while choosing.

- **The list:** sittings, newest first, closed; named and saved versions shown on their own; each with its time, kind,
  name, actor when known, and the words added and removed. "Current text" at the top. Keyboard: arrows move, Enter
  opens, and every action is a button with a label.
- **Comparing:** choosing a version shows **what changed between it and the current text**; "Compare two…" picks any
  two (as KR's history page does). Comparing never changes anything and never makes a version.
- **Restore:** "Restore this version" replaces the text (below). "Copy its text" puts it on the clipboard.
- **Name** and **Remove**, where the store allows; Remove asks first and says whether removal is real.

### The comparison, word by word

Line comparisons fail on long paragraphs: one changed word shows as a whole paragraph removed and put back. So:

1. **Align paragraphs first** (a paragraph moved whole is shown as moved, not as deleted and inserted), then
2. **words inside each changed paragraph**, deleted words struck through and inserted ones underlined, with
   `<del>` and `<ins>` so screen readers say "deleted" and "inserted", not only color.
3. **Unchanged paragraphs fold** ("12 unchanged paragraphs"); Next change and Previous change move between changes.
4. **Markers as markers:** a citation, figure, or break that changed shows as its chip with what changed ("page 94 →
   95"; "width half → full"), with **Show source** for the exact text. Front matter, when the editor holds it, shows
   field by field ("date: 3 Dec → 5 Dec"), never as raw YAML.
5. **The exact source** is always one switch away. A readable view may fold spacing, but it says "and spacing
   changes" rather than hiding that the source changed.
6. **Bounded work:** a comparison that would take too long shows the paragraph replaced whole and says it was
   simplified, instead of freezing the page.

**From the desk:** `word-comparison.mjs` supplies the parts worth reusing: its tokenizer (which keeps "12.5" one word,
so changing it to "13.5" isn't shown as keeping the "5"), NFC normalization, whole-paragraph moves, and its bounded
Myers alignment. It answers a different question ("which wording still matches?") and returns only kept ranges in the
newer text, so it needs extending to return deletions and insertions on both sides. `diff.mjs`'s bounded line
comparison, with its marked fallback, becomes the exact-source view. `store.mjs` is the reference for the semantics
and their tests (append against a base, restore appends with `restoredFrom`, typing during a save survives, identical
saves don't duplicate), not for its file storage, which is a local server's.

### Restore, and how Undo works with it

1. If the current text isn't already the latest version, it becomes one first (`reason: restore`), so the text being
   replaced is always in the list.
2. The old text replaces the current text as **one undoable step** (PR #74's `restore` change source).
3. A new version is added: `kind: restored`, `restoredFrom` the chosen one. The status line says "Restored the version
   of 3 Dec, 14:02 · Undo puts back what you had".
4. **Undo after Restore** puts the earlier text back in the pane, as any Undo does. The list keeps everything: the
   restored version stays, and the next automatic version records the undone text. Redo works the same way. Undo
   never removes a version, and a version never rewrites the Undo history.
5. Restore doesn't wait on the host: in a git host, the restored text reaches the site with the next Save, as any
   change does.

A restored version keeps its words' history: the person who restores becomes the version's actor, not the author of
the restored words (section 7).

## Revert

Randal (26 Dec 2026): "We have a big Save. There should be Revert, as a button and in the File menu. I think this
means revert to the last 'named' save." **Built** (pull request `feature/revert`; `src/editor/revert.js`, pure, with
`test/revert.test.js` and `test/browser/revert.check.cjs`).

**What "the last save" means.** A plain Save makes a *saved* version too, so "the last named save" and "the last save"
differ. Built as recommended, and open to Randal's choice:

- **File → Revert to last save**, and the head's **Revert** button: the newest version of kind `saved`, whether Save
  made it, Save a named version… did, or a host's `editor.saveVersion()`. A named save counts. Automatic, restored, and
  set-aside versions never do, so reverting twice goes back to the same save, not to what the first Revert made.
- **File → Revert to a named version ▸**: the five newest named versions, of any kind (`REVERT_NAMED_LIMIT`), newest
  first, each with its time; **More…**, when there are more, opens Versions…. Grayed when there are none.

If Randal means named saves only, the change is one line (`revertTargets`: `last` from the named list) and the button
would follow it.

**Dimmed, and the last save.** Revert to last save and the button follow Save (Randal, 30 Dec 2026): lit exactly when
the text changed since the last save (`unsaved()` in editor.js, the same test as Save's), dimmed otherwise. Its target
is the newest saved version when that holds the last save's text; otherwise (nothing saved yet in the store, or the
newest saved version is from an earlier visit while the host has other text) it is the last save's text itself, as the
host has it: until a save, the text as opened ("Revert to the text as you opened it?"), with no `restored` version
marked. Each named item is dimmed while its text is being read or when the text already matches it (`revertState`). The button uses `aria-disabled`, so it can still be reached with Tab and says why in its tooltip;
pressing it while dimmed changes nothing on the page (a screen reader hears why). It is quiet (`di-quiet`), beside Save, never primary.

**Safety.** Revert asks first, in a small dialog: "Revert to the version saved at 2:32 PM? Your changes since then
are kept as a version you can go back to." (for a named one, "Revert to “sent out”, saved at 2:32 PM?"; another day,
"saved yesterday at 9:05 AM" or "saved on Dec 24, 6:46 PM", in the reader's locale, as the Versions list writes it),
with Revert and Cancel (Cancel has the focus, with its ring only when the dialog was opened from the keyboard; Escape
cancels). Then, as Restore does (`planRevert`):

1. The current text becomes a version: `kind: auto`, `reason: before-revert` ("before revert" in the list). Pruning
   never removes it (`prunable`). Where the newest version already holds this exact text, the store keeps that one
   instead of a copy (identical text never makes a second version), so the text is in the list either way.
2. The whole text is replaced by the target's, as **one Undo step** (the `'change'` event's `source` is `restore`), so
   ⌘Z puts back what was there. With the Details panel (whole files), Undo covers the body only, so the status line
   says "Undo: File → Versions" instead.
3. A version `kind: restored`, `reason: revert`, `restoredFrom` the target.

If step 1 fails (the store refuses it), nothing is reverted, and the status line says why.

**Hosts.** On whenever versions are on, a host's own store included: with `file: { save: false }` and its own store,
Revert reads the store's versions, so it goes back to the versions the host saved with `editor.saveVersion()` after
its own save. A store with its own `restore(id)` (cms.inator's whole files) gets step 1, then its `restore`. Without
versions there is nothing to revert to, and the items and the button are absent. `file: { revert: false }` takes them
out; a function shows File → Revert… and the button, and is called instead. New VersionInfo reasons, additive:
`before-revert` and `revert`.

## Done, Save, and Discard

Randal (30 Dec 2026): "the big Save button usually means 'I'm done, take me back'. With continuous versions, 'save
and keep editing' is rarer, and sometimes I want to throw away what I did since opening." **Built, next version**
(pull request `feature/done-save-discard`; `src/editor/close.js`, pure, with `test/close.test.js` and
`test/browser/close.check.cjs`). It adds to the data contract ([Closing the editor](data-contract.md#closing-the-editor-next-version)),
so it is Randal's to merge.

**The host decides.** Only a host that can take the writer back knows where "back" is, so the flow is on only when
it passes `file.close`:

```js
mountEditor(el, { text, save,
  file: {
    close: async ({ reason, text, savedSinceOpen }) => { /* reason: 'done' or 'discard' */ showList(); },
    context: 'dialog',          // or 'page' (the default) or 'inline'
    doneLabel: 'Save & close',  // optional; default 'Done'
    discard: true               // optional; false hides Discard changes…
  }
});
```

Without `close`, nothing changes: Save alone, primary, as before. With it, Save, Discard changes…, and Revert are lit only when there is something to save, discard, or revert, and dimmed otherwise (grey, dashed outline, `aria-disabled`, and a tooltip saying why); Done is always on. Their states come from two facts only: **changed since the last save** (Save and Revert) and **changed since the editor opened** (Discard changes…). They are recomputed on every change of the text (typing, Undo, Redo, a restored version, Revert, Discard), after every save (Save, ⌘S, Done), and when a sitting starts.

A **failed save** (Save, ⌘S, or Done) is said by the buttons, on a line under them, as well as in the status line: "Not saved: (the host's reason). Your text is kept here, so you can try again." (`failedSaveWords`). It is `role=alert`, so it is spoken as it appears, and stays until the next save that works. Pressed with the mouse, Done keeps the focus.



| Command | Where | Does |
|---|---|---|
| **Done** (⌘Enter; the host's `doneLabel`) | The head's primary button, last; File | Saves through Save's own path (its checks, the host's `save`, a saved version), then calls `close({ reason: 'done', text })`. Nothing unsaved: no write and no version, it just closes (it is never dimmed). A refused or failed save never calls `close`: the editor stays open with Save's words and the edits; so does typing that arrives while the save is under way. Pressing it again, or ⌘S, meanwhile never writes or closes twice, and a double-click is one press (its second click would otherwise save again the moment a failed save gave the button back). While it runs it is `aria-disabled` and `aria-busy`, never `disabled`, so the focus stays on it and ⌘Enter still works after a failed save. A rejected `close` keeps the editor open with "Not closed: …". With `file: { save: false }`, Done calls `close` with the text and the host saves it |
| **Save** (⌘S) | The head, secondary (a quiet button, Revert's look); File | Saves and stays, exactly as before. Dimmed (`aria-disabled`, still focusable; pressing it changes nothing on the page) with nothing to save, its tooltip saying "No changes since you opened this" (or "…since your last save"); it lights up as soon as the text changes, and dims again after a save |
| **Discard changes…** | The head, a quiet button (Revert's look); File | Asks first, in a small dialog that says what will be lost since the editor opened ("Your changes since 3:12 PM: 214 words added and 3 new comments."), with Cancel (focused) and Discard changes. Then, where versions are on, keeps what is there as a version (`before-discard`, never pruned; if it can't, nothing is discarded), puts back the opening text (one Undo step), marks it (`discard`), and calls `close({ reason: 'discard', text: openingText })`. Nothing changed since opening: dimmed (the head's `aria-disabled` with the tooltip "No changes since you opened this", File's item disabled), and pressing it only says so: no question, no close. Hidden with `discard: false` |

`savedSinceOpen` is true when a Save reached the host's `save` during this sitting: after a Discard, the host's copy
is then the last save, not the opening text, and the host decides whether to write the opening text back. Once
`close` resolves, a new sitting starts: a host that keeps the editor and shows it again (a dialog reopened) discards
back to the text as it was closed.

**The context** adjusts small things:

| `context` | Escape | Close (×) in the head | Meant for |
|---|---|---|---|
| `'dialog'` | Closes when nothing is unsaved; with unsaved changes asks "Close the editor? Your changes aren't saved.", with Keep editing (focused), Discard changes (when offered), and Done. Never closes over unsaved changes without asking. Only when nothing of the editor's own is open to close first (a menu, a dialog, Find, Plain) | Yes, as Escape | The editor inside the host's own dialog. The host prevents its dialog's `cancel` event and calls `editor.requestClose()`, so Escape is the editor's |
| `'page'` (default) | Left to the page | No | The editor as a page of the host's; Done can read "Back" (`doneLabel: 'Back'`) |
| `'inline'` | Left to the page | No | The editor inside a larger form; for now the same as `'page'` |

**Commands.** Done, Save, and Discard changes… are defined once in the command registry (`FILE_COMMAND_DEFS`,
commands.js), so the head's buttons, File, and the command palette share one label and one key, and Customize toolbar
never offers them as row buttons. A guard test checks that editor.js draws them from there.

**Keys.** ⌘S saves, as before. ⌘Enter (Ctrl+Enter) is Done, following the common web convention for "submit" (it sends a
message or a comment in most web apps, and finishes a form), from anywhere in the editor, ahead of the text pane
(CodeMirror's own ⌘Enter would add a line), and not while one of the editor's dialogs is open. Escape as above.

**test.inator's "Save & close"** (#200) is this flow: the host passes `doneLabel: 'Save & close'`, and the two buttons
sit at the end of the same head, Save and then Save & close (primary). Its acceptance criteria are the Done row above:
the same validation and persistence as Save, no write or version when clean, a failed save or newer typing keeps the
editor open, and no duplicate write or close.

**Try it:** the demo's `?host=close` (the editor in a pretend host's dialog, which logs each close and can refuse
the next save), `&context=page` (Done reads "Back"), and `&context=inline`.

## 6. Hosts

| Host | Automatic versions | Save (⌘S) | The list shows | Remove |
|---|---|---|---|---|
| **Standalone demo** | This browser | A saved version in this browser | This browser's versions | Really removed from this browser |
| **KR and other github.js sites** (`/admin/edit.html`) | This browser | A saved version in this browser, **and** a commit to the entry's draft pull request (as today) | This browser's versions, then the commits on the draft branch, then `main`'s commits for the file (as `admin/history.js` reads them) | Browser versions: yes. Commits: no (below) |
| **Sveltia itself** | None | Sveltia's own | Nothing: the blocks live inside Sveltia's editor, which owns saving | Not draft.inator's |
| **cms.inator** (corrected by cms.inator, 24 Dec) | This browser for automatic versions, for now. It stores no texts in D1 or R2; server-side automatic versions would be new stored data and an amendment to its PRD, Randal's call | A commit to the entry's draft branch, in one draft pull request, which other editors can see (as KR does) | Its own History page, which compares and restores whole files (front matter and body); `file.versions` opens it | Browser versions: yes. Git: no |
| **docs.inator** | None: its revisions are the history (`versions: { store, readOnly: true }`, next version) | Its own revision-aware Save (`file: { save: false }`) | Its revisions, through the read-only store | Not through draft |

**Why automatic versions are never commits.** On KR every push to a pull request builds a Cloudflare preview and
updates the test site. A commit every five minutes would flood the pull request, the builds, and reviewers. So git
hosts keep automatic versions in the browser and commit only on Save, which is what
writers do today.

**Git pitfalls:**

- Sveltia's publish squash-merges and deletes the draft branch, so the draft's commits drop out of the branch
  history afterwards. The list then reads `main`'s commits; the pull request on GitHub still has the old ones.
- github.js's `SaveConflict` becomes the `conflict` error (it carries `code: 'conflict'`): nothing written, text kept,
  and with the host's `merge.fetch` the merge view opens.
- The composite list (browser plus commits) is one store built from two, `combineVersions(browser, gitHistory)`, the
  git side read-only and marked `removable: false`.

**cms.inator's notes (24 Dec), to build in:**

- **Whole files.** cms.inator mounts the editor body-only, but its versions are whole files: restoring only the body
  would leave the title, dates, and audience from another version. So for it `file.versions` stays a host function
  (opening its History page), and if it ever passes a store, the interface gains an optional host
  **`restore(id)`** that replaces the editor's own restore.
- **Shared computers and restricted texts.** `createBrowserVersions` takes a host **`key`** that can include the
  person (cms.inator's is person plus collection and slug), offers **`clear()`** for the host to call (on signing
  out, say), and can be **turned off** (`versions: false`), so no IndexedDB copy is made at all.
- **Server versions** for cms.inator would amend its PRD (section 6 says "'Saved' is never inferred from a timer"):
  that's for Randal. Until then, browser-only automatic versions fit it best. Question 3's answer (automatic versions
  visible only to the writer until Save) holds either way.

### Read-only history (next version)

For a host whose own revisions are the history (docs.inator: one revision authority; 0015 asked for it). Before this,
the safe seam was `versions: false` plus `file.versions`, `tools.compare`, and `tools.authorship` callbacks that mount
the exported panels (`createVersionsPanel`, `createComparePanel`, `createAuthorshipPanel`). That works, but those are
internal modules (docs/api.md, "Internal modules"), so it isn't a supported seam. The supported one is a switch:

```js
mountEditor(el, {
  file: { save: false },                           // the host's own Save, with its expected-revision check
  versions: { store: hostHistory, readOnly: true } // list(), read(id), and, optionally, restore(id, { text }), subscribe(fn)
});
```

- **Reads only.** File → Versions…, Tools → Compare versions…, and Who wrote what read `list` and `read`. The panels get
  a read-only view of the store (`readOnlyStore`): no Rename, Delete, Recently deleted, or Import, even if the host's
  store has those methods.
- **Writes nothing.** The editor never calls `add`: no automatic versions while typing or on leaving, no saved version
  on Save, no versions around a merge or a big paste. File → Save a named version… and Revert are absent (a host's
  own function for either still shows), and `editor.saveVersion()` throws. Kept recovery copies offer Discard, not Set
  aside. No `'version'` events.
- **Restore.** With a `restore(id, { text })` on the store, Restore in the panel calls it (the host decides what
  happens: docs.inator's confirmed Restore through its ordinary revision-aware Save). Without one, the editor replaces
  the text with that version's as one Undo step and writes nothing; the host's Save keeps it like any other change.
- **The host's revision id is authoritative** (Randal, 26 Dec 2026, #180): version ids in the store are the host's,
  opaque to draft, and draft never makes its own.

## 7. Authorship and provenance

Three questions, three records, kept apart (cms.inator 6a; the desk's section 5):

| Question | Record | Who keeps it |
|---|---|---|
| Who made this change? | The version's `actor`, when the host knows (the signed-in person); null otherwise | The store |
| Where did the wording come from? | PR #74's `provenance` events: paste, drop, open-file, import, block, insert, with safe details only | The host, as they happen |
| Who accepted it? | A decision tied to the exact text and version (a curator's approval, a merge) | The host's workflow |

- A version records **why** it was made (`reason`), never a claim about authorship. The browser store has no actor
  (`basis: this-browser` at most): a name typed into a browser isn't evidence of who wrote.
- Restoring, setting aside, and recovering keep the words' lineage; the person who restores is the actor of the
  restore only. Unknown origins stay unknown.
- Coloring who wrote what: **built as Tools → Who wrote what**, read out of the versions after all (Randal, 24 Dec),
  because they hold what it needs: each version's actor, what it was edited from, and a merge's or a suggestion's
  `sources`. Composed-by (the source's actor) and accepted-by (the version's actor) are kept apart. Words whose
  version names no actor, or that came in by a paste or Import a file, show as unknown. The provenance events stay
  the host's; joining them in (to say where a pasted passage came from) is for later. The decoration hook for
  coloring the text pane or the formatted preview is still to come: the view draws the source text in the preview's
  place.

## 8. Privacy and deletion

Versions keep text the writer later deletes: a name, a confidential passage, a draft accusation. That is their point,
and their risk.

- **Remove a version:** the panel's Remove, after a question that says what removal means here ("Removed from this
  browser" or "Removed from the server"). Named versions too; pruning never removes them, but the writer can.
- **Remove a passage everywhere:** "Find in versions…" lists every version containing some words, to remove those
  versions together. The recovery copy and the Undo history are cleared too, or the writer is told to reload.
  **Built** (Find in versions, at the top of the panel, then Select the N versions found and Delete): the writer is
  told that the text, Undo, and the recovery copy may still hold the words.
- **Remove everything:** "Remove all versions of this document" (and, on the standalone page, "Forget everything in
  this browser"). **Built:** select all, then Delete, whose question names the count ("Remove all 40 versions…"),
  with a second question when any is named or saved; Undo in the panel puts them back (Randal, 24 Dec 2026: Remove all
  "can simply become select-all + Delete").
- **Hosts must honor removal** of anything they mark `removable`: removed from the store, from caches and search
  indexes, and from backups within a period the host states. A host that can't remove something marks it
  `removable: false` with `whyNot`, and the panel says so before the writer relies on it.
- **Public git can't forget.** A Save committed to a public repository (KR's is public) is public, and can't be
  removed by the editor; rewriting history is an administrator's job, and copies may survive anyway. Before the first
  Save of a document in a public repository, the editor says so once ("Saving puts this text in the site's public
  history"). Automatic versions never leave the browser, so text typed and deleted between Saves never reaches git.
  This is already true today; the warning is new.
- **Shared computers:** browser versions stay for the next person. Hosts with sign-in clear a document's browser
  versions on sign-out, or offer to; a host can turn browser versions off (`versions: false`).
- Versions are never in a published page or export, unless the writer exports one deliberately.

## 9. Not now

- Live editing together, and merging two branches of versions (both are kept and comparable; merging is by hand).
- Restoring one paragraph, or accepting changes one by one, from a comparison.
- A retained edit log or replay (the desk: optional at most, and its own privacy question).
- Encrypting browser versions (the key would sit in the same browser), and syncing them between devices.
- Versioned images and media (cms.inator's media library).
- Several documents versioned together (the desk's letter plus model).
- Signed or tamper-evident history.

## 10. Questions for Randal

1. **Save on git hosts:** keep ⌘S as "a version and a commit to the draft pull request" (today's behavior, as
   recommended), or make ⌘S a version only and add a separate "Send to the site" for the commit?
2. **"Open a file…":** it actually imports into the current article. Rename it "Import a file…" and keep Open… for
   opening another document where a host has a list, or leave its name?
3. **cms.inator's automatic versions:** visible only to the writer who made them until they Save (recommended: a
   half-written sentence isn't for colleagues), or to everyone who may edit the entry?
4. **Browser limits:** are the defaults in section 4 (24 hours of everything, a sitting a day for 30 days, then weekly;
   20 MB a document) right? And are browser versions on wherever a host passes `storageKey` (KR gets them at once), or
   only when it passes `versions`?
5. **The public-history warning** (section 8): once per document, as proposed, or on every Save in a public
   repository?

### Randal's answers (24 Dec 2026)

1. **⌘S on git hosts:** as recommended: a version plus a commit to the draft pull request.
2. **Rename "Open a file…" to "Import a file…":** yes; Open… is kept for opening another document where a host has a
   list.
3. **cms.inator's automatic versions:** visible only to the writer until they Save.
4. **Browser limits:** likely too small for Randal's own use; make them adjustable, per site or configuration (KR can
   raise them). The defaults here are a starting point.
5. **Public-history warning:** on every Save into a public repository, for now; revisit later (the aim is no
   friction, but text in public git can't be taken back).

**Also (Randal):** a **Tools** menu comes back, for Word count (with the word count rules in document settings) and
more; later, optional AI assistance would live there too (behind the rules in CLAUDE.md: optional, and the editor
works the same without it).

## 11. Build order

1. **Pure parts, with Node tests:** pruning, sittings, and the word comparison (the desk's tokenizer and bounded
   alignment, extended to deletions), in `src/editor/versions.js`. Tests: restoring gives back the exact bytes; a
   second restore changes nothing; named versions survive any pruning; identical text makes no version; whitespace
   changes are reported.
2. **The browser store** (IndexedDB, compression, limits, Download and Load), behind a key-value layer tested in
   memory; the recovery copy's "Set aside".
3. **The Versions panel** on the standalone demo: list, compare, Restore, name, remove; automatic capture; ⌘S.
4. **The File menu:** Save, Save a named version, Versions, Export, Print, Document settings (once #80's dialog
   exists), and New and Open for the standalone page.
5. **KR and github.js:** the combined list (browser plus commits), Save as version plus commit, the public-history
   warning. A KR pull request, for its curators to review.
6. **cms.inator's store** (D1 and R2), in cms.inator, against the same interface and the same tests.
