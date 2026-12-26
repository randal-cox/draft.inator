# draft.inator

An article editor for the web, built for scholarly writing: Markdown with citations, figures (images, or live figures
drawn by the host), equations, cross-references, tables, footnotes, boxes, and breaks; a live preview, flowing or as
printed pages with headers and footers; comments with replies, never published; versions you can compare, restore,
and trace by who wrote what; prose-aware merging; Word import, Export, and Print. It runs in the browser as plain files (no build step, no dependencies, a
strict Content Security Policy is fine), embeds in any web app, and also adds Cite and Figure blocks to
[Sveltia CMS](https://github.com/sveltia/sveltia-cms). Citations come from
[cite.inator](https://github.com/randal-cox/cite.inator).

> "Behold, my draft.inator! Now the entire Tri-State Area will have to address my reviewer comments!" (Theandra)

**Status: 0.5.0, "Getting Professional"** (24 Dec 2026), with more on `main` since; see [the changelog](CHANGELOG.md).
MIT licence.

## Start here

| You are… | Read |
|---|---|
| **A writer** using the editor | [The writer's guide](docs/writers.md): every menu, block, and shortcut |
| **A developer embedding the editor** in a web app | [Embed the editor](docs/integration.md), step by step, then [the API reference](docs/api.md). A working page: [`examples/embed/`](examples/embed/) |
| **Adding the blocks to a Sveltia site** | [Getting started](docs/getting-started.md), then [the build tools](docs/tools.md) |
| **An AI agent** working on or with draft.inator | [AGENTS.md](AGENTS.md), then [CLAUDE.md](CLAUDE.md) |
| **A contributor** | [CLAUDE.md](CLAUDE.md) (the rules), [the roadmap](docs/roadmap.md), and [every document](docs/README.md) |

## Try it

- **[Live demos](https://randal-cox.github.io/draft.inator/demo/)**: the editor filling a window, the editor inside a
  made-up site's page, the blocks in real Sveltia CMS, and the build tools. Nothing is sent anywhere.
- **On your computer:** `npm run demo` (Node 22) opens the same demos at `http://localhost:4321/demo/`, and the
  embedding example at `/examples/embed/`. To try a pull request before it's merged, see
  [try a pull request](docs/try-a-pull-request.md).
- **Tests:** `npm test` (Node 22 alone, nothing to install).

![The editor in the demo: the menus and two rows of buttons, the text in Tidy view with citations as chips and a figure and a table as cards on the left, and the formatted preview on the right](docs/images/editor.png)

## What's here

| Path | What |
|---|---|
| `src/editor/` | The editor (`editor.js`, `mountEditor`), its stylesheet, and pure helpers that also run in Node and Workers |
| `src/blocks/` | The Cite and Figure blocks (for the editor and for Sveltia) |
| `vendor/` | cite.inator, KaTeX, and CodeMirror, vendored so nothing needs installing |
| `tools/` | The `draft-inator` command: cues, tags, works, migrate, check ([build tools](docs/tools.md)) |
| `demo/`, `examples/` | The live demos, the embedding example, and a small sample site the tests and docs use |
| `docs/` | [Every document](docs/README.md) |
| `test/` | `npm test`, and browser checks under `test/browser/` |

## Coming

Open pull requests, not yet on `main`: easier embedding with `destroy()` (#129); audience passages and anonymous
reviewer copies (#134); Google Docs import (#162); and the toolbar and menus from one command registry, with
Customize toolbar (#163).

## Related

- [cite.inator](https://github.com/randal-cox/cite.inator) (Theandra): the citation compiler, importer, and reader
  panel the editor uses.
- korazonresearch.org: the first host site, where the Cite block began ([origin](docs/origin.md)).
- cms.inator: a content manager that uses draft.inator for every rich-text field ([its PRD](docs/cms-inator-prd.md)).
