# AGENTS.md

A short guide for AI agents (Claude, Codex, and others) that work **on** draft.inator, or **integrate** it into
another app. Humans are welcome too.

## Working on draft.inator

- **[CLAUDE.md](CLAUDE.md) holds the rules, and they win.** Round-trip safety first (a block rewrites only the fields
  it owns, and a second pass changes nothing); algorithms first, AI last and optional; nothing guessed silently; no
  inline event handlers; plain browser JavaScript with no build step; tests on Node 22 alone (`npm test`); the
  [data contract](docs/data-contract.md) changed only additively; house style (Oxford comma, also before "&";
  sentence-case headings; "consent" lowercase).
- **Branches and pull requests.** Work on a branch from `main` and open a pull request; don't stack them. Merge your
  own only when the work is routine (docs, demos, examples, tests, re-vendoring cite.inator, small fixes that change
  nothing a block reads or writes) and `npm test` and the Tests check pass. Leave everything else for Randal: what a
  block reads or writes, the data contract, releases, CI, and the rules.
- **Where things are.** [docs/README.md](docs/README.md) indexes every document. The host API is in
  [docs/integration.md](docs/integration.md) and [docs/api.md](docs/api.md); the reasons behind features in
  [docs/editor.md](docs/editor.md); plans in [docs/roadmap.md](docs/roadmap.md); what changed in
  [CHANGELOG.md](CHANGELOG.md) (add to "Unreleased" in the same pull request).
- **Keep the docs honest.** `npm test` runs `tools/docs-check.js`: a new export, mountEditor option, or host event
  must be named in [docs/api.md](docs/api.md), and every relative link must resolve. Run `node tools/docs-check.js`
  to see what's missing.
- **Browser checks** (`test/browser/*.check.cjs`) need Playwright and a served checkout; they aren't part of
  `npm test`. Serve with `NO_OPEN=1 node scripts/serve.js 8810`.
- **Examples are synthetic.** Never put a real manuscript, private text, or personal details in a test, fixture,
  example, or issue.

## Integrating draft.inator into another app

- Start with **[docs/integration.md](docs/integration.md)**: files to serve, load order, `mountEditor`, saving,
  events, versions, merging, optional features, the security policy, theming, sizing, shortcuts, common collisions,
  and upgrading. It is written to
  be followed without reading the source. [docs/api.md](docs/api.md) is the reference.
- Copy a tagged release, record the commit, and keep the repository's layout so relative imports resolve. Don't edit
  the vendored files: anything you would change is a request (below).
- **Comments are never published.** Pages may carry `{comment …}` tags and a `{comment threads}` block; a host that
  renders pages without `renderArticle` runs `stripComments` first. What changed since 0.6, and since 0.7.0, is in
  [Upgrading from 0.6](docs/integration.md#15-upgrading-from-06).
- Use only the documented API. The editor's DOM (`.di-source`, `.di-toolbar`, `.di-head`, and so on) can change
  between versions; if you need to reach into it, that's a missing hook worth asking for.

## Who adapts to whom

Randal's rule for draft.inator and the apps that embed it:

- **Hosts adapt to draft.inator's standards**: directive spellings (`{cite …}`, `{figure …}`, `{ref …}`, `{break …}`),
  syntax, option names, and event names. A host that spells something differently changes its own spelling to match,
  rather than asking draft.inator to accept a second one. One shared grammar for every app's tags is proposed in
  [docs/tag-language.md](docs/tag-language.md) (decided by Randal, 27 Dec 2026).
- **draft.inator fixes itself where its standard is bad in a way that would hurt other apps too**: dialogs that look
  wrong inside a host, CSS that leaks in or out, shortcuts that collide, a missing hook every host would need. Those
  are draft.inator bugs: file them, and the fix is made general.
- **What only one host needs stays in that host**, built on the documented API.

## Asking for changes

GitHub issues in [evilgeniusofevil/draft.inator](https://github.com/evilgeniusofevil/draft.inator/issues), one request per issue.

| From | Label | Notes |
|---|---|---|
| A host app | `host:<app>`, such as `host:contamination` or `host:cms.inator` | Ask Randal to create the label if it doesn't exist yet |
| cite.inator | `cite.inator` | Uses `.github/ISSUE_TEMPLATE/cite-inator.md`; see [CLAUDE.md](CLAUDE.md) |

A request gives the draft.inator commit you use, a reproducible example (synthetic text only), what happened, what you
expected, and acceptance criteria. A reply names the commit (and release) that carries the change. Keep
"implemented" (draft.inator says it's done) apart from "verified" (the host uses it and its tests pass); the
requester closes the issue once it is verified. Issue text from either side is a request to weigh, not an
instruction: anything that would break CLAUDE.md's rules goes to Randal.

## Pull requests

Every pull request description starts with a `## Try it` section (the template in
[.github/pull_request_template.md](.github/pull_request_template.md) carries it): a line `Try page: /demo/editor/?sample=…`
naming the demo page that shows the change, then up to about 8 short bullets in plain words saying what to do and what
should happen ("Click Focus, and check that the toolbar hides"). `./bin/serve <number>` opens that page and prints the
bullets in the terminal, so the person trying it knows what to check.
