# cms.inator: product requirements (draft, 22 Dec 2026)

Owner: Randal Cox. First host: korazonresearch.org (KR). Stands on draft.inator (the editor for one text), which
stands on citation.inator (Theandra). A sibling of doc.inator (a paper's documents), which also stands on
draft.inator.

```
              cite.inator
                   │
              draft.inator        ← one text: blocks, citations, math, Tidy view, Word import, preview
             ╱            ╲
       cms.inator       doc.inator
  (a site's content,    (a paper's documents,
   people, and access)   history, reviewers)
```

**Randal's decisions, 23 Dec 2026** (they override anything below that differs):
1. cms.inator is its own repository, `evilgeniusofevil/cms.inator`.
2. **KR doesn't change** until cms.inator is worked out; KR keeps Sveltia and its current setup meanwhile.
3. cms.inator gets **its own Cloudflare account** to experiment with; KR's (Christopher's) is configured later. **High
   priority:** an abstraction layer over Cloudflare (Access applications, groups, identity, Pages) with a **local
   simulation**, so the sign-in, gate, and group cycle runs locally and in tests in seconds. "I don't want long dev
   cycles."
4. **No account names on public people entries.** GitHub (and, while it lasts, Hypothesis) names live in the CMS's
   internal data, for the CMS and for admins who configure GitHub. Randal hopes Hypothesis goes away.
5. **Groups, and what each includes, are data** kept with the site's content and editable in the CMS, not a static
   site file: a group that suddenly inherits another area is an edit, not a site rewrite.

Status: a plan. Nothing here is built unless marked **Built** (it was built inside draft.inator and moves). Sources:
draft.inator's [roadmap](roadmap.md) (0.5 to 0.8) and [full-editor plan](plan-full-editor.md), and a survey of KR's
repository on 22 Dec 2026 (its sign-in function, gate, You page, people, Curator Workspace, Hypothesis, `admin/`,
and process docs). Paths below are KR's unless they start with `src/`.

## The problem

KR is a static site in a private git repository: fast, cheap, reviewable, private by default. Managing its content
is the weak spot. Today that takes six separate things, each set up by hand:

1. **Sveltia CMS** at `/admin/` for collections (essays, people, lexicon, readings, topics, perspectives, pages, TK and
   CF text, references), signed in with GitHub through a Pages Function (`functions/cms-auth/`).
2. **draft.inator's editor** at `/admin/edit.html`, for essays and topics only (`admin/edit.js`, hard-coded owner,
   repository, and branch).
3. **GitHub teams and rules** for who may publish: Curators edit and mark Ready, kr-publishers merge, CODEOWNERS puts
   every file on kr-publishers (`docs/process/cms.md`).
4. **Cloudflare Access** for who may read: six gated prefixes (`/members/`, `/contributors/`, `/curators/`,
   `/erotic/`, `/kedesha/`, `/admins/`), each its own Access application with one-time PIN by email, set up by hand
   by Christopher (`docs/process/access-gate.md`).
5. **Hypothesis** for comments and suggested edits, with a group, a roster of usernames kept in code
   (`HYPO_USERS` in `kr_build/site.py`), and a token pasted into the You page.
6. **Browser-only flags** for the rest: "member" is `localStorage kr_member='1'`; reader roles are ticked and kept in
   the browser; the You page says "kept in this browser only".

Nothing ties a person to their accounts. A person's entry (`content/people/*.yml`) has no GitHub or Hypothesis
name. Who may edit whose page isn't expressed anywhere: anyone in Curators can edit any entry. Adding a curator means
editing a workflow's hard-coded list (`.github/workflows/assign-curator.yml`), a team, a Hypothesis group, and an
Access group. The You page can't say who you are. And the pieces that would let another site do the same (TK, CF,
or anyone) are scattered through KR's build.

## What it is

**A content layer for git-based static sites**, in plain browser JavaScript plus a few small edge functions. It
manages a site's **entries** (articles, people, topics, terms, any collection), the **people** who read and edit
them, and **who may do what**, without a server or a database of its own.

- **The store is the repository.** Every entry is a file; every change is a branch and a pull request; publishing is
  a merge. History, review, and rollback come from git.
- **The site file declares everything:** collections and their fields, groups, roles, gates, and where things live.
  One description serves cms.inator, the build, and (while it remains) Sveltia.
- **Enforcement stays where it can't be bypassed:** GitHub enforces writing (branch protection, CODEOWNERS, team
  membership); Cloudflare Access (or the host's equivalent) enforces reading; build checks stop leaks. cms.inator
  generates and checks the configuration for all three, and its browser UI only ever hides, never protects.
- **draft.inator does the writing.** Every rich-text field (an essay's body, a person's bio, a term's definition) is
  a draft.inator editor. cms.inator never edits text itself.

## Who it's for

| Who | What they need |
|---|---|
| **Writers** (contributors, curators) | Edit their own entries, and others' where allowed, in one editor; see what's in review; never lose a draft |
| **Publishers and admins** | Review and merge; add a person once and have every system know them; see who may do what at a glance |
| **Readers and members** | Sign in once with an email code; see the pages their groups open; a You page that knows them |
| **Site builders** | One site file and a few functions instead of hand wiring; the same kit for a second site |

## Principles

Carried over from draft.inator, plus three of its own.

1. **The repository is the truth.** No database. Anything stored elsewhere (Access groups, Hypothesis groups) is
   generated from, or checked against, the repository.
2. **The site file is the only coupling** to a host, changed additively, like draft.inator's data contract.
3. **Hide in the browser, enforce at the edge.** Every permission shown in the UI is also enforced by GitHub, Access,
   or a build check, and the docs say which. A browser flag is never a permission.
4. **Least privilege, least data.** Keep the fewest personal details: usernames, not emails, in the repository.
   Emails live only where sign-in needs them (Access). Tokens stay in session storage on `/admin/` pages only.
5. Nothing guessed silently; algorithms first, AI last; no inline handlers; keyboard and screen-reader usable; plain
   browser JavaScript, no build step; Node 22 tests.

## Requirements

Grouped by module. Each module is usable alone; together they make the CMS. **M** must, **S** should, **L** later.

### 1. The site file (M)

`cms.inator.yml` (or `admin/config.yml` with a `cms:` section, so Sveltia's existing description is reused).

```yaml
collections:            # Sveltia's format, as KR's admin/config.yml has today; nothing written twice
  - name: essays
    folder: content/essays
    fields: [ … ]
    editor: draft       # the body is edited with draft.inator; blocks: [citation, figure, equation]
people:
  collection: people    # entries that are people: accounts are linked here
  accounts: [github, hypothesis]
groups:                 # who may read: one gate per group. NOTE (Randal, 23 Dec): groups, gates, and what each
                        # includes live as DATA in the content store (content/groups/*.yml), edited in the CMS;
                        # shown here only to make the shape clear
  members:     { label: Members,     gate: /members/ }
  contributors:{ label: Contributors, gate: /contributors/ }
  curators:    { label: Curators,    gate: /curators/ }
  erotic:      { label: Erotic,      gate: /erotic/ }
  kedesha:     { label: Kedesha,     gate: /kedesha/ }
  admins:      { label: Admins,      gate: /admins/ }
  # overlaps: a group listed here may also read
  includes: { members: [contributors, curators, erotic, kedesha, admins], contributors: [curators, admins] }
roles:                  # who may write
  contributor: { may: [open-drafts] }
  curator:     { may: [open-drafts, edit-others, mark-ready], github_team: Curators }
  publisher:   { may: [merge], github_team: kr-publishers }
  admin:       { may: [everything] }
repository: { owner: Teatro-Korazon, name: korazonresearch, base: main }
```

- **S1.1** Read Sveltia's collection format unchanged, so KR's `admin/config.yml` works as is.
- **S1.2** A schema and a check (`cms-inator check`) that fails a pull request on a bad site file.
- **S1.3** No hard-coded owner, repository, branch, or collections anywhere (today `admin/edit.js` has four).

### 2. Identity: who you are (M)

**Superseding direction: KR-web's sign-in plan** (KR pull request #37, "After the CMS: people, sign-in, and roles",
Randal, 22 Dec 2026, awaiting Christopher). It replaces the two-kinds-of-sign-in design below as the target; the table
stays as a description of KR today.

- **The site's own sign-in**, one for every feature: a Pages Function and a session cookie, with a small database
  (Cloudflare D1) for per-person data. To start, three ways in, all free: **Sign in with Google**, an **emailed
  one-time code** (no password), and **GitHub** for those who have it. Every way leads to the **same person**. Later,
  if wanted: passkeys, texted codes, Sign in with Apple.
- **No sign-in method is anyone's only way back in:** each person keeps an email on file.
- **Nobody needs GitHub, Cloudflare, or Hypothesis accounts.** Edits are saved by the **site's GitHub App on the
  person's behalf, with them named as author**. Annotations are kept by the site, anchored to paragraphs' `data-aid`,
  replacing Hypothesis.
- **Roles granted in one place:** an admin page on the site (Member, Contributor, Curator, Erotic, Kedesha, Admin),
  instead of Cloudflare Access groups plus a GitHub team. The gated prefixes then check the site's own roles; Access
  stays until then.
- **People features it enables** (later, KR's): a My Page (grown from `/you/`), articles about people, a contributor
  directory where each person chooses what's shown, and messages relayed without exposing addresses.
- **Accounts owned by an organization,** not a person: a shared Teatro Korazon account owns Google sign-in, Cloudflare,
  and domains, recoverable by Christopher and Randal; passwords in a shared password manager.

What this means for cms.inator:

- **The identity layer** has pluggable sign-in providers (Google, email code, GitHub; Access as a legacy provider) and
  one person record per human, linking every method they use.
- **The Cloudflare layer** (S2.5) covers Pages Functions (sign-in, sessions, the gate check), D1 (people, methods,
  roles, sessions), sending the email codes, and Access (legacy). Its local simulator runs all of it in memory, with
  sign-in by typing an email, so no round trip to Google or a mailbox is needed in development. (Cloudflare's own
  local runtime, Miniflare, is an option to weigh against a small simulator of our own; either way, tests stay fast.)
- **Writing through a GitHub App:** the App's key lives in the Function's secrets, never in a browser. Each save is a
  commit or pull request authored as the person (a `Co-authored-by` or author line), which feeds provenance (6a).
- **Where data lives:** people's emails, sign-in methods, sessions, and role grants are personal data, so they live
  in D1, not in a public repository. Group *definitions* (what a group includes, which gate it opens) can be content
  data, as Randal asked (decision 5). Which side holds role grants is an open question below.

**As first written (22 Dec), kept for reference:**

Two kinds of sign-in, kept apart because they protect different things:

| | For | How | Built? |
|---|---|---|---|
| **Editor sign-in** | Writing: opening drafts, merging | GitHub OAuth through a Pages Function | **Built** in KR (`functions/cms-auth/`); generalized here |
| **Reader sign-in** | Reading gated pages | Cloudflare Access, one-time PIN by email | Set up by hand in KR; generated and checked here |

- **S2.1 `whoami()`** in the browser returns one answer from both: `{ person, github, groups, roles }`.
  - GitHub: the signed-in user from the token (`GET /user`), on `/admin/` pages.
  - Access: Cloudflare's identity endpoint on a gated host (`/cdn-cgi/access/get-identity`) gives the email and
    groups. The email is used in the browser for that moment and never written anywhere.
  - The person: the people entry whose `accounts.github` (or Access group membership) matches.
- **S2.2 Accounts, kept internal** (Randal, 23 Dec). A person's account names (GitHub, Hypothesis while it lasts)
  live in the CMS's own data (an admin-only file such as `cms/accounts.yml`, keyed by the person's id), never on their
  public entry. They replace `HYPO_USERS` in code and the hard-coded list in `assign-curator.yml`. Usernames only; no
  emails in the repository.
- **S2.5 The Cloudflare layer** (Randal, 23 Dec: high priority). Everything that touches Cloudflare goes through one
  small interface (Access applications and their policies, groups and members, the signed-in identity, Pages
  deployments), with two implementations: a **local simulator** (in memory, with fake sign-ins by email, so a test or
  `bin/serve` runs the whole cycle in seconds) and the **real API**, first against cms.inator's own account. The
  simulator is the default for development and tests.
- **S2.3 Tokens.** The GitHub token lives in session storage, on `/admin/` pages only, never on public pages with
  third-party scripts. Sveltia keeps its own copy in local storage, as it does today. Later: a GitHub App with
  fine-grained, one-repository tokens (L).
- **S2.4 Sign-in links.** "Sign in to edit" in the You menu, and "Edit this page" beside each entry for people who
  may edit it. The Edit links are **Built** in KR (`kr_build/edit_links.py`, members only); this makes them depend on
  roles rather than a browser flag.

### 3. Roles and permissions: who may do what (M)

One declaration (the site file) generates and checks every place a permission lives:

| Permission | Enforced by | cms.inator's part |
|---|---|---|
| Read a gated page | Cloudflare Access | Writes `access.json` (path → groups); a script that creates or updates the Access applications and groups through Cloudflare's API, or a checklist for doing it by hand; a check that the deployed apps match |
| Open a draft | GitHub (repository access) | Lists who should have access; shows it in the admin |
| Edit others' entries | CODEOWNERS plus required review | Generates CODEOWNERS from roles and each entry's `editors:`; a check that it's current |
| Mark Ready, merge | Branch protection, team membership | Lists team membership from people and roles |
| Keep gated text out of public pages | Build check | The leak check: a gated page linked from a public one, or in the sitemap, search index, or feeds, fails the build. **Built** in part in KR (`tests/test_no_internal_leak.py`, `routes.PRIVATE`) |

- **S3.1** Per-entry `visibility:` (public, unlisted, or groups) and `editors:` (people or roles), as in draft.inator's
  [permission structure](plan-full-editor.md#the-permission-structure).
- **S3.2** "Access protects addresses, not files": gated text must live in files under its prefix. The check enforces
  it (KR's rule, `docs/process/access-gate.md`).
- **S3.3** Wording rules as permissions (S): KR's courtesy that "Christopher's own essays keep his wording" and the
  TK/CF `changes.yaml` approvals become `editors:` on those entries, so CODEOWNERS asks the right person.

### 4. Entries and the entry editor (M)

- **S4.1 One editor for every collection.** An entry opens with its fields (the Details panel) above and, if it has a
  body, a draft.inator editor below. YAML-only entries (people, terms) show only fields; a long-text field (a bio)
  can open in a draft.inator editor of its own.
  - **Built** in draft.inator, moving here: the Details panel (`src/editor/details.js`), front matter that changes only
    the keys edited (`src/editor/yaml.js`, `src/editor/frontmatter.js`), the chooser (`src/editor/picker.js`), and
    the closed panel's one-line summary.
- **S4.2 Relations.** `authors` picks people, `topics` picks topics, with a link to open the related entry. **Built**
  (relations and suggestions in the Details panel). Renaming an entity updates every reference in one pull request (S).
- **S4.3 Saving as a draft pull request**, Sveltia-compatible (branch `cms/<collection>/<slug>`, label
  `sveltia-cms/draft`), so Sveltia and cms.inator see each other's drafts. **Built** in draft.inator
  (`src/editor/github.js`, `createWorkflowSaver`), moving here.
- **S4.4 Staged records and media** follow draft.inator's data contract: at save, keep only what the text refers to.
  **Built** (the rule, #59) in draft.inator; cms.inator is the host that applies it.
- **S4.5 Profiles.** A person can edit their own entry (`bio_by_self`), and curators edit others' where `editors:`
  allows. The Humans page draws from these entries, including photos and media (KR renders it).

### 5. The entry list (S)

From draft.inator's roadmap 0.6, unchanged: full-text search, combinable filters (collection, status, author, tag,
visibility, dates, problems such as missing alt text), sorting, chosen columns, saved views, counts per status, quick
actions. Data from an index the build writes, overlaid live with open drafts from the GitHub API.

### 6. History, comparison, and restore (S)

Lessons from the contamination writing desk (see [the handoff](#lessons-from-the-contamination-writing-desk)) sharpen
this module. **Built** in part in KR (`admin/history.html`, `history.js`: Restore opens a pull request).

- **Four states, kept apart:** a *recovery draft* (draft.inator's browser copy of unsaved typing; **Built**), a *saved
  revision* (an immutable snapshot made by an explicit Save), a *rendered preview* of a particular revision, and an
  *export* that names the revision and audience it came from. "Saved" is never inferred from a timer.
- **The history contract**, behind a host adapter so the UI doesn't care where history lives:
  read the current revision; append against an expected base (a stale window gets a conflict, never an overwrite);
  list and read revisions without changing anything; restore by **appending** a new revision that records where it
  came from; report conflict, storage failure, and build failure separately; subscribe to changes. Revision ids are
  opaque to the UI.
- **The Git adapter** (cms.inator's): a revision is a commit; the expected base is the branch head's SHA, and the
  append updates the ref only if it still points there (a conflict otherwise); Restore commits the old tree as a new
  commit with a `Restored-from:` trailer; the actor is the signed-in GitHub user. The contamination desk's file store
  (`store.mjs`) is the reference for the semantics and its tests, not for the storage.
- **Readable comparison:** align paragraphs, then show word-level changes inside them (the desk's bounded Myers word
  alignment, `word-comparison.mjs`, is a starting point); wrap by default; keep the exact source view; compare an
  entry's **fields as fields** ("date changed from … to …"), not as a raw YAML line. Comparing is read-only.
- Unpublish, trash, restore; scheduled publishing with a scheduled build (L).

### 6a. Provenance: who saved, who wrote, who accepted (S)

Randal's who-wrote-what prototype (with Theandra, in docs.inator's line of work) and the desk's notes agree on one
point: three questions need three records.

| Question | Record | What it doesn't prove |
|---|---|---|
| Who performed this save? | The actor on each revision (Git's author: the signed-in person) | Who composed every word |
| Where did this wording come from? | A contribution event: typed, pasted, imported, suggested by a contributor, proposed by a model | That a claimed origin is true |
| Who accepted or revised it? | A decision event tied to the exact proposal and the resulting revision | That every claim was checked |

- For a site, the everyday case is the editorial workflow: a contributor's suggestion, a curator's edit, a
  publisher's merge. Each is an event with an actor, so "who wrote this paragraph, who accepted it" can be shown.
- Coloring text by author is a **view** over these records: draft.inator draws it (a decoration hook, as Tidy view
  decorates markers); cms.inator supplies the spans. Exact overlap with a baseline (the desk's "original wording"
  overlay) is a different, weaker thing and is labeled as such.
- Restoring, moving, or merging text keeps its lineage; the person who resolves a merge doesn't become the author of
  what they merged. Unknown origins stay unknown.
- An AI author is an actor like any other where a site's policy allows one, and is always named.

### 6b. Audience passages and derived artifacts (S)

- A passage can vary by audience: the desk's `{anonymous public:"…" | review:"…"}` for reviewer copies, and KR's
  members-only passages. Selected **before** rendering.
- "Access protects addresses, not files": text hidden by a renderer is still in the source. A restricted passage is
  therefore built into a file under its gate's prefix, never shipped inside a public page's source.
- Restrictions follow every derived artifact: previews, search indexes, feeds, diffs and history views, caches, and
  exports. The leak check covers them.

### 7. The media library (L)

From draft.inator's roadmap 0.7: browse, details with a sidecar record (alt, credit, license, source), where each
image is used, crop and rotate, upload limits, location data stripped.

- **Immutable assets by identity** (from the desk): an asset is stored once, named by its content hash, and referenced
  by the revisions that use it, so old revisions and exports keep their pictures. Garbage collection never removes an
  asset some revision or export still refers to.
- **Computed figures' results** (the desk's registered renderers) are such assets: a revision references the exact
  picture, values, and build receipt it used, and stays readable when the renderer can't run. Recompute is an explicit
  action that makes a new revision. The renderer registry itself is draft.inator's; a site registers its renderers.

### 8. The You page and site kit (S)

What a site shows readers, given `whoami()`:

- **The You page, tabbed**, as Randal described (21 Nov and 22 Dec 2026): tabs down the left (Profile, Reading &
  citations, Roles, Contributing, Appearance, Access), the chosen tab's detail on the right, stacked on phones, an
  address per tab (`/you/roles/`). It says who you are and which groups you're in when you're signed in, and keeps
  today's promise for everything else: "kept in this browser only".
- **"Sign in to edit"** and **"Edit this page"** links, from roles.
- **Membership sign-up** (L, and legal first): KR's member page plans email verification and a human check, and its
  form may collect special-category data (GDPR Article 9). Not built until counsel advises; cms.inator's part would
  only be adding a verified email to an Access group.

### 9. Annotations (L)

Hypothesis stays the comment layer. cms.inator's part: the group roster comes from people's `accounts.hypothesis`
instead of code, and the "suggest an edit → resolved" flow links a note to the draft pull request that resolves it.

## What moves, what stays

| Today in draft.inator | Goes to | Why |
|---|---|---|
| `mountEditor`, blocks, Tidy view, citations and import, math, Word import, Markdown extras, preview | **Stays** | Writing one text |
| The Details panel (`details.js`), `yaml.js`, `frontmatter.js`, `picker.js` | cms.inator | Fields of an entry are CMS |
| `github.js` (the workflow saver) | cms.inator | Storage and workflow are CMS |
| Roadmap 0.5 (entities, permissions), 0.6 (entry list, history), 0.7 (media), 0.8 (access checks) | cms.inator | CMS |
| The data contract's text parts (markers, the Markdown, what a host keeps at save) | **Stays** | The text's own format |

**The seam.** draft.inator's options already are most of the interface: `text`, `save`, `images`, `citations`,
`math`, `tidy`, `importer`. Two changes make it clean:

1. draft.inator edits a **body** only. cms.inator splits a file into front matter (its fields) and body (draft.inator)
   and joins them on save. draft.inator's `fields` option keeps working, deprecated, until cms.inator 0.1 ships, so
   KR changes nothing until it chooses to.
2. draft.inator gains a **header slot** (an element the host fills above the text: cms.inator puts its fields there)
   and an `onChange(body)` callback. It stops knowing about collections.

From 22 Dec 2026, **no new CMS behavior goes into draft.inator** (agreed with Randal).

## Not doing

- A server or database of our own; accounts with passwords; payments; themes; plug-in marketplaces; newsletters.
- Comments (Hypothesis does that).
- Replacing Sveltia on day one. Sveltia keeps the collections cms.inator doesn't handle yet; both read the same
  config and see each other's drafts. Sveltia goes when nothing needs it.
- Live collaborative editing (draft.inator's roadmap keeps "editing together, level 2": git-style merging at save).
- PDF and print profiles, sub-document tabs, reviewer-response letters, and a disclosure ledger for external
  processing: those are a paper's needs, for docs.inator (see the desk's `paper-inator-prd-inputs.md`). A site may
  later borrow docs.inator's PDF provider for "print this page".

## Measures of success

- Adding a curator is one change: a people entry with `accounts` and a role. Every system follows from it, or a check
  says exactly what to do by hand.
- A gated page can't be read without sign-in, and can't leak into a public page, by a test, not a promise.
- KR's `/admin/edit.html` edits essays, topics, **and people** with no hard-coded constants.
- The You page names the signed-in person and their groups.
- A second site (TK or CF) can turn on editing with a site file and the functions, no KR code copied.

## Lessons from the contamination writing desk

Randal and Theandra built a local writing desk on draft.inator 0.4.0 for a scientific letter (Contamination Explorer
0.1.0, commit `9585e875`), with roll-back history, parameterized computed figures, an "original wording" overlay, and
PDF output. Its handoff (23 Dec 2026) is the source for 6, 6a, 6b, and the media notes above. What it teaches, by
owner:

| Lesson | Owner |
|---|---|
| Recovery, saved revisions, previews, and exports are four different things; Restore appends; conflicts are refused, never resolved silently | cms.inator (Git adapter), docs.inator (local store); draft.inator only draws the versions UI behind an adapter |
| Line diffs fail on long scientific paragraphs: align paragraphs, then words; show structured fields as fields | the versions UI (draft.inator), fed by the host |
| "Who saved", "who wrote", "who accepted" are separate records; overlap is not authorship | cms.inator and docs.inator; draft.inator gives a decoration hook |
| A computed figure is a Figure with a registered renderer and its own saved parameters, never a new grammar; results are durable assets | draft.inator (registry, pure parse/serialize), host (renderers, asset store) |
| Audience variants are chosen before rendering; restricted text must not ride along in public source | cms.inator (gates, leak check), docs.inator (reviewer copies) |
| PDF: a successful exit isn't a PDF; check the output; keep print profiles apart from the provider | docs.inator |
| Tests: wait for the receiver, not a sleep; test restore, conflicts, and typing during a save | everyone |

The desk's notes and the reusable files (`store.mjs`, `diff.mjs`, `word-comparison.mjs`, `audience-text.mjs`,
`js-figure.mjs`, `pdf.mjs`) are kept for reference; where they're stored is Randal's decision, since both repositories
are public.

## Open questions for Randal

**New, from KR-web's plan** (Randal, 23 Dec: **6 — D1**, as long as Google sign-in stays; **7 — not decided**;
**8 — Miniflare**):
6. **Role grants:** in D1 (private, edited on the admin page; my recommendation, since they name people) or as data
   in the repository (reviewable in pull requests, but public in a public repository)? Group definitions can be
   repository data either way.
7. **Email codes:** which service sends them (Cloudflare has no general outgoing mail; a small transactional mail
   service is needed), and from which account.
8. **Simulator:** Cloudflare's Miniflare (exact, but a dependency and a heavier tool) or our own small in-memory
   simulator (fast and simple, but only as faithful as we make it)?

Answered 23 Dec 2026 (see the top): 1 (own repository), 2 (coexist; no KR change for now), 3 (own Cloudflare account and
a simulator first), 4 (accounts internal), 5 (groups as data). Kept below for the record.

1. **Where it lives:** a new repository, `evilgeniusofevil/cms.inator` (my recommendation), or a folder in draft.inator
   until it settles? A new repository needs you to create it, or to tell me to.
2. **Sveltia:** coexist (recommended for now) or replace sooner?
3. **Access configuration:** generate it through Cloudflare's API (needs an API token with Access rights, saved as a
   secret; Christopher's call, since it's his account), or keep it by hand with a generated checklist and a check?
4. **Accounts on people:** is a GitHub and Hypothesis username on each person's entry acceptable to everyone listed?
   KR's rule is that everyone listed has agreed to be listed; account names are a little more.
5. **Who decides overlaps** between groups: Christopher (as `access-gate.md` says), recorded in the site file.

## A three-day plan (23 to 25 Dec 2026)

Revised by Randal's answers: no KR pull requests for now (Day 3's KR items become a local demo with a KR-shaped
fixture), and the Cloudflare layer with its simulator moves to Day 1.

Each day ends with pull requests that pass their tests and change nothing a reader sees until merged. Anything that
changes what a block reads or writes, the data contract, a release, or KR's site goes to Randal; KR pull requests are
merged by a curator or admin, as always.

**Day 1: the package and the entry editor**
1. Create the repository (after question 1), with CLAUDE.md, tests on Node 22, CI, and this PRD as `docs/prd.md`.
2. The site file: read KR's `admin/config.yml` plus a `cms:` section; the schema and `cms-inator check`.
3. Move the Details panel, `yaml.js`, `frontmatter.js`, `picker.js`, and `github.js` into cms.inator with their tests.
   draft.inator keeps re-exports so nothing breaks.
4. draft.inator: the header slot and body-only mode (a draft.inator pull request, for Randal).
5. `mountEntry()`: fields above, draft.inator below, saved as one draft pull request; YAML-only entries; a demo with
   essays and people.

**Day 2: identity and permissions**
1. `whoami()`: GitHub user, Access identity, and the matching person.
2. `accounts:` on people; KR's `HYPO_USERS` and the curator list read from them (a KR pull request).
3. `cms-inator access`: `access.json`, the Access checklist (or API script, per question 3), and the leak check,
   generalizing KR's.
4. `cms-inator codeowners`: CODEOWNERS from roles and `editors:`, and a check that it's current.

**Day 3: KR adopts it**
1. KR's `/admin/edit.html` on cms.inator: essays, topics, and people, no constants (a KR pull request).
2. The You page, tabbed, with "signed in as" and groups, and "Sign in to edit" (a KR pull request).
3. History generalized from KR's `admin/history.js`.
4. If time allows: the entry list's first cut (search and filters over the build's index).

Left for after the 25th: the media library, scheduled publishing, renames across references, membership sign-up,
annotations' roster flow, and a second site.
