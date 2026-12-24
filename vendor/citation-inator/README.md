# cite.inator tools (vendored)

Three of citation.inator's self-contained browser bundles, copied unchanged so draft.inator's editor, build tools, and
tests need nothing installed:

- `citation-tools.mjs`: describing works, refreshing cues, moving an old `note:` to `cue:`, collecting tags,
  classifying markers, writing ids.
- `citation-import.mjs`: finding author–date citations and reference lists, and reviewed conversion (the importer).
- `citation-compiler.mjs`: compiling an article's citations and endnotes in the browser (the editor's preview).

| | |
|---|---|
| Version | **0.6.1 plus fixes, unreleased**: commit `04ad6f6` (`04ad6f6…` on `codex/cite-0.6-zotero`), whose `dist/` is unchanged from `a8f411561b6f8e67d18a5aab9cd48037fc5e76ef`; it carries `e8e22285` (#70 quoted tag lists, #76 no lone "·" before back-links) and `a8f4115` (#99 the importer's backslash scan). Theandra closed #70, #76, and #99, 24 Dec 2026. To be replaced by the release tarball (0.6.2?) with its `SHA256SUMS` when it's out |
| Source | `dist/` at commit `04ad6f6`, fetched from the public repository with git (bundle file names unchanged; the bundles import nothing) |
| Bundle SHA-256 | `citation-tools.mjs` `5344a8fe0a3171b6299d37d30084e3eec73970eb30a683b3dafea33955c736b7`; `citation-import.mjs` `d878f3a72d614a6a6d59b39d4c1a93f115a04aacc6e69c706767ff6b9db3a665`; `citation-compiler.mjs` `29337caf95096f72e6a79a87a19f8ff12cbb898d7d6e2083304f4f8820a8f4f8` |
| Citation panel | `citation-inspector.mjs` (`3628b0a28e38de8d33f433105e413cad60203f72b1ff8f82c8b6d1ab245b3b89`) and `citation-inspector.css` (`72da689d0f3ade1e1ffec5ff4e671ff5e58c4abec50a8be405b2e00882081120`, unchanged from 0.6.1) from the same commit (the panel readers get on the site, for the editor's preview) |
| Licence | MIT (`LICENSE`, `cfb2bfb5745657bdf7ef859260ae5b61b74fd93de99924c0fd4bf0ee4feba2e7`); bundled parse5, marked, and entities notices in `THIRD_PARTY_LICENSES.txt` (`ff72e2ae56aeff2afa9fdd903a856c8340e159e45403a7675cbb761c3551a1c3`) and the file headers |
| Tools exports | `describeCitation`, `annotateMarkers` (with `noteContext`; writes `cue:`), `collectMarkerTags`, `createSiteOccurrenceIndex`, `markerKind`, `formatRecordId`, `migrateCitationCues` (0.6), and `CITATION_OPTION_POLICIES`, `citationOptionPolicy`, `exportBibliography`, `citationLocales`, `createCitationMessages` |

To update: download the release tarball, check it against the release's `SHA256SUMS`, and copy
the three bundles from `package/dist/`, `LICENSE`, and `THIRD_PARTY_LICENSES.txt` from it;
update this table, run `npm test`, and note it in `CHANGELOG.md`. Never edit the bundle here; changes go to
citation.inator.
