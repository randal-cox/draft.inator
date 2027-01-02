# draft.inator documentation

Start with whichever describes you; every document is listed below with what it's for.

| You are… | Read |
|---|---|
| **A writer** | [The writer's guide](writers.md) |
| **Embedding the editor in a web app** | [Embed the editor](integration.md), then [the API reference](api.md) |
| **Adding the blocks to a Sveltia site** | [Getting started](getting-started.md), then [the build tools](tools.md) |
| **An AI agent** | [AGENTS.md](../AGENTS.md) and [CLAUDE.md](../CLAUDE.md) |
| **Reviewing a pull request** | [Try it on your own computer](try-a-pull-request.md) |
| **Trying it out** | The [website](https://evilgeniusofevil.github.io/draft.inator/) and its [gallery](https://evilgeniusofevil.github.io/draft.inator/demo/) |

## Current

| Document | What it is |
|---|---|
| [writers.md](writers.md) | For writers: what's new in 0.7.5, every menu item, dialog, block, and shortcut in the editor, and the blocks in Sveltia |
| [integration.md](integration.md) | For host developers: embedding the editor step by step, with collisions to avoid, and upgrading from 0.7.0, 0.6, 0.5, and 0.4.0 |
| [api.md](api.md) | Reference: every export, `mountEditor` option, event, global, and CSS property (checked by `npm test`) |
| [editor.md](editor.md) | The editor in depth: the design rules, and how each feature behaves and why (menus, printing, Pages layout, versions, merging, live figures, boxes, comments, import, Tidy, Proofread, document settings) |
| [data-contract.md](data-contract.md) | What a host provides (`DRAFT_WORKS` and the other globals) and exactly what the blocks write; the only coupling to a host |
| [getting-started.md](getting-started.md) | Adding the Cite and Figure blocks to a Sveltia CMS site, with a pull-request check |
| [tools.md](tools.md) | The `draft-inator` build tools: cues, tags, works, migrate, and check |
| [citation-inator.md](citation-inator.md) | How draft.inator and cite.inator divide the work |
| [try-a-pull-request.md](try-a-pull-request.md) | Trying a pull request on your own computer: `./bin/serve <number>` |
| [serve-recipe.md](serve-recipe.md) | How `bin/setup` and `bin/serve` work, and how another project can adopt them |
| [roadmap.md](roadmap.md) | Milestones and what's next |
| [prd.md](prd.md) | Product requirements (21 Nov 2026): who it's for, what it does, what it won't do |
| [origin.md](origin.md) | What came from korazonresearch.org, and what is still site-specific |
| [../CHANGELOG.md](../CHANGELOG.md) | Every change, by release |

## Coming (open pull requests, not on main)

Their docs arrive with them; until they merge, nothing here describes them as built.

| Pull request | What |
|---|---|
| #129 | Easier embedding: `destroy()`, the editor as its own size container, a `spellcheck` option, and toolbar items for hosts |
| #132 | Proposal: one tag language for the inator apps (for Randal's decisions) |
| #134 | Access conditions: `{access …}` passages for app-defined conditions, with an Access preview bar |
| #162 | Google Docs import: Google's `.docx`, paste, host sources, and the import review |

## Designs (built, kept for their reasoning)

These were proposals; most of what they describe is now built. Where they and the code differ, the code on `main`,
[editor.md](editor.md), and [api.md](api.md) win.

| Document | Status |
|---|---|
| [tag-language.md](tag-language.md) | The shared tag language for cite, draft, cms, docs, and the hosts, with an audit of every tag in use. Decided by Randal, 27 Dec 2026 |
| [versions-and-save.md](versions-and-save.md) | Proposal, 24 Dec 2026. Built: versions, Save, the Versions list, Recently deleted, Find in versions, and two tabs (0.5 and 0.6) |
| [merging.md](merging.md) | Proposal, 24 Dec 2026. The merge engine and merge view built (0.6) |
| [document-settings.md](document-settings.md) | Proposal, 24 Dec 2026. Built in 0.6: numbering, words, placement, citations, bundles, What counts and limits, layout, and page (headers, footers, margins); captions and the other settings it proposes not yet |
| [import-fixture.md](import-fixture.md) | Specification of the synthetic Word file that tests combined import (with cite.inator, #35) |
| [decisions/](decisions/) | Decisions and the tests behind them (0.3: Sveltia can carry the Figure block) |

## Historical and exploratory (not current)

Kept as a record. Don't build from them without checking the roadmap.

| Document | Status |
|---|---|
| [plan-full-editor.md](plan-full-editor.md) | Plan, 21 Nov 2026, for a WordPress-like editor. Partly built; the CMS parts moved to cms.inator |
| [cms-inator-prd.md](cms-inator-prd.md) | Another product's requirements (22 Dec 2026): cms.inator, which uses draft.inator |
| [explore-scholarly-writing.md](explore-scholarly-writing.md) | Exploration only (#35): a scholarly writing environment |
| [import-sketch.md](import-sketch.md) | Feasibility sketch, 20 Nov 2026: importing typed citations (built since, with cite.inator) |
| [requests/](requests/) | Requests to cite.inator before 21 Nov 2026; since then they are GitHub issues labeled `cite.inator` |
