# draft.inator and cite.inator

[cite.inator](https://github.com/evilgeniusofevil/cite.inator) (formerly citation.inator) is the citation library: it reads citation markers in
a page, looks works up, formats citations and endnotes, and shows readers a panel about each source. draft.inator is
the writing side: it gives writers a form for those markers, and keeps the markers tidy across a whole site.

draft.inator never formats a citation for readers. cite.inator does that, in the site's build.

## Who does what

| Job | draft.inator | cite.inator |
|---|---|---|
| The marker grammar (`{cite id \| locator:12}`) | Writes it | Defines it, reads it |
| A form for writers | **Cite block** | |
| Citations, endnotes, and reading lists readers see | | Compiler |
| A work's short description ("Bell 1992") | Shows it | `describeCitation` |
| Cues in markers kept current | `draft-inator cues` (runs it over a site) | `migrateCitationCues`, `annotateMarkers` |
| Tag totals per work | `draft-inator tags` (adds curation) | `collectMarkerTags` |
| The editor's list of works | `draft-inator works` | `describeCitation` over the cache |
| Looking works up (Crossref, Open Library) | | Its resolvers |
| Which markers are citations and which are directives | Follows it; tested against it | Defines it: `markerKind` |

## How data moves

```mermaid
flowchart LR
  cache[("citations.json<br>cite.inator cache")]
  works["works.js<br>DRAFT_WORKS, DRAFT_TOPICS"]
  block["Cite block<br>in Sveltia"]
  pages["Pages<br>Markdown with markers"]
  html["Pages for readers"]
  cache -- "draft-inator works" --> works
  works --> block
  block -- "writes markers" --> pages
  cache -- "draft-inator cues" --> pages
  pages -- "draft-inator tags" --> tags["record tags"]
  tags --> cache
  pages -- "cite.inator compiler" --> html
  cache --> html
```

1. The site's build keeps a cite.inator cache: one record per work.
2. `draft-inator works` turns the cache into `works.js`, which the Cite block reads in the editor.
3. Writers cite works; the block writes markers into the page files, each with a `cue:` (called `note:` before
   cite.inator 0.6; the block moves an old one to `cue:`).
4. In each pull request, `draft-inator cues` checks every cue against the cache, so a changed record never leaves
   a misleading cue behind.
5. `draft-inator tags` totals the topics writers gave each work; curators adjust them; they become the records' tags.
6. The site's build compiles the pages with cite.inator for readers.

## Versions

draft.inator vendors cite.inator's browser bundles (`vendor/citation-inator/`, currently 0.6.1), so its tools and
tests need nothing installed. The site's own build uses whatever cite.inator version it takes; keep the two on the
same version, and the same citation style, so cues agree with what readers see. cite.inator 0.6 renamed the marker's
`note:` to `cue:`; a site's build on 0.6 or later needs its markers moved (`draft-inator cues --write`).

## What draft.inator has asked of cite.inator

Requests are kept in [`docs/requests/`](requests/). Both from 21 Nov 2026 were delivered the same day, and released in
cite.inator 0.3.0 (#7, #8):

- `markerKind`, cite.inator's own test of "citation or directive". The Cite block still needs a regular
  expression (Sveltia finds blocks with one), so `markerKind` is what the tests hold that expression to.
- `annotateMarkers(…, { noteContext: "work" })`: notes without year letters, so the build and the editor agree.

## Larger plug-ins

Small blocks (Cite, Figure, Table, Embed, Callout, Links) stay in draft.inator. A larger piece, such as citation
import, may become its own project. If it does, it talks to draft.inator only through the
[data contract](data-contract.md), as a host site does.
