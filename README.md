<!-- masthead:top · written by the site kit from the site’s settings. Change it there. -->
<p><a href="https://evilgeniusofevil.github.io/draft.inator/"><picture><source media="(max-width: 640px)" srcset="site/readme/masthead-name-small.svg"><img src="site/readme/masthead-name.svg" width="45%" align="top" alt="draft.inator: Write it, cite it, publish it."></picture></a><a href="https://evilgeniusofevil.github.io/draft.inator/demo/"><picture><source media="(max-width: 640px)" srcset="site/readme/masthead-menu-1-small.svg"><img src="site/readme/masthead-menu-1.svg" width="14%" align="top" alt="Gallery"></picture></a><a href="https://evilgeniusofevil.github.io/draft.inator/try/"><picture><source media="(max-width: 640px)" srcset="site/readme/masthead-menu-2-small.svg"><img src="site/readme/masthead-menu-2.svg" width="13%" align="top" alt="Try it"></picture></a><a href="https://evilgeniusofevil.github.io/draft.inator/docs/writers.html"><picture><source media="(max-width: 640px)" srcset="site/readme/masthead-menu-3-small.svg"><img src="site/readme/masthead-menu-3.svg" width="9%" align="top" alt="Docs"></picture></a><a href="https://evilgeniusofevil.github.io/draft.inator/site/cite.html"><picture><source media="(max-width: 640px)" srcset="site/readme/masthead-cite-small.svg"><img src="site/readme/masthead-cite.svg" width="19%" align="top" alt="How to cite"></picture></a></p>

<p><a href="https://evilgeniusofevil.github.io/draft.inator/"><img src="site/shots/banner.jpg" width="100%" alt="Draft.inator: a fountain pen’s nib between curly braces. Write the article. See the page. Beside it, the editor, with an article as text on the left and the finished page on the right."></a></p>

<p align="center">
  <a href="https://evilgeniusofevil.github.io/draft.inator/demo/example.html?show=article"><img src="site/readme/button-1.svg" height="56" alt="Try the editor"></a>
  <a href="https://evilgeniusofevil.github.io/draft.inator/"><img src="site/readme/button-2.svg" height="56" alt="See the website"></a>
  <a href="https://evilgeniusofevil.github.io/draft.inator/docs/writers.html"><img src="site/readme/button-3.svg" height="56" alt="Writer’s guide"></a>
  <a href="https://evilgeniusofevil.github.io/draft.inator/docs/integration.html"><img src="site/readme/button-4.svg" height="56" alt="Embed it"></a>
</p>

## TL;DR

Draft.inator is an editor for people who write articles with citations, figures, and footnotes. You write on one side, and the finished page appears on the other, ready for the web or for paper.

<!-- masthead:end · everything from here to the next masthead line is yours. -->

## Why use it

Scholarly writing usually passes through three programs: one to write in, one to manage the citations, and one to
publish. Something breaks at every step. Here it is one text, from first draft to published page.

- **Citations take care of themselves.** Pick a work once. Its citation and its endnote are written for you, and change
  together when you change the style.
- **Numbers keep up.** Move a figure, a table, or an equation, and every "see Figure 2" follows.
- **One text, several copies.** Reviewers read it without your name. The editor sees a note no one else does. The public
  reads the rest.
- **The web page and the printed page.** Flowing on a screen, or numbered pages with headers, footers, and columns.
- **Nothing gets lost.** Keep versions, compare them, see who wrote which words, and bring two people's changes together.
- **Your words stay yours.** Underneath is Markdown, plain text that opens in any program.

**It may not be for you yet** if two people need to type in one article at the same moment, as in Google Docs:
draft.inator brings their changes together afterward. It is also young, and still changing with each release.

For developers: it is plain files, with no build step and nothing to install. It works under a strict Content Security
Policy, embeds in any web app, and adds Cite and Figure blocks to
[Sveltia CMS](https://github.com/sveltia/sveltia-cms).

> "Behold, my draft.inator! Now the entire Tri-State Area will have to address my reviewer comments!" (Theandra)

**Status: 0.7.5, "On paper"** (2 Jan 2027); see [the changelog](CHANGELOG.md).
MIT license: [what you can do with it](https://evilgeniusofevil.github.io/draft.inator/site/license.html), in a commercial
product too, and [what it is built with](https://evilgeniusofevil.github.io/draft.inator/site/built-with.html).

## Start here

| You are… | Read |
|---|---|
| **A writer** using the editor | [The writer's guide](docs/writers.md): every menu, block, and shortcut |
| **A developer embedding the editor** in a web app | [Embed the editor](docs/integration.md), step by step, then [the API reference](docs/api.md). A working page: [`examples/embed/`](examples/embed/) |
| **Adding the blocks to a Sveltia site** | [Getting started](docs/getting-started.md), then [the build tools](docs/tools.md) |
| **An AI agent** working on or with draft.inator | [AGENTS.md](AGENTS.md), then [CLAUDE.md](CLAUDE.md) |
| **A contributor** | [CLAUDE.md](CLAUDE.md) (the rules), [the roadmap](docs/roadmap.md), and [every document](docs/README.md) |

## Try it

- **[The website](https://evilgeniusofevil.github.io/draft.inator/)**: [a gallery](https://evilgeniusofevil.github.io/draft.inator/demo/)
  of examples in the real editor, and [a page of your own](https://evilgeniusofevil.github.io/draft.inator/try/) to change and
  run. Nothing is sent anywhere.
- **On your computer:** `npm run demo` (Node 22) opens the same site at `http://localhost:4321/demo/`, and the
  embedding example at `/examples/embed/`. To try a pull request before it's merged, see
  [try a pull request](docs/try-a-pull-request.md).
- **Tests:** `npm test` (Node 22 alone, nothing to install).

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

## Related

- [cite.inator](https://github.com/evilgeniusofevil/cite.inator) (Theandra): the citation compiler, importer, and reader
  panel the editor uses.
- korazonresearch.org: the first host site, where the Cite block began ([origin](docs/origin.md)).
- cms.inator: a content manager that uses draft.inator for every rich-text field ([its PRD](docs/cms-inator-prd.md)).

<!-- masthead:foot · written by the site kit from the site’s settings. Change it there. -->
<hr>
<p align="center"><a href="https://evilgeniusofevil.github.io/draft.inator/CHANGELOG.html"><b>What’s new</b></a> · <a href="https://evilgeniusofevil.github.io/draft.inator/docs/roadmap.html"><b>Milestones</b></a> · <a href="https://evilgeniusofevil.github.io/draft.inator/site/built-with.html"><b>Pedigree</b></a> · <a href="https://evilgeniusofevil.github.io/draft.inator/site/license.html"><b>License</b></a> · <a href="https://github.com/evilgeniusofevil/draft.inator"><b>GitHub</b></a></p>
<!-- masthead:foot-end -->
