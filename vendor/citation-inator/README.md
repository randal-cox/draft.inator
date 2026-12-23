# cite.inator tools (vendored)

Three of citation.inator's self-contained browser bundles, copied unchanged so draft.inator's editor, build tools, and
tests need nothing installed:

- `citation-tools.mjs`: describing works, refreshing cues, moving an old `note:` to `cue:`, collecting tags,
  classifying markers, writing ids.
- `citation-import.mjs`: finding author–date citations and reference lists, and reviewed conversion (the importer).
- `citation-compiler.mjs`: compiling an article's citations and endnotes in the browser (the editor's preview).

| | |
|---|---|
| Version | **0.6.1** (tag `v0.6.1`, commit `4e6aa4fb502ce01f06b5a906ad238eb38d3dc93e`; released 23 Dec 2026) |
| Source | The release tarball `cite-inator-0.6.1.tgz`, `package/dist/` (bundle file names unchanged from 0.4.0; the bundles import nothing, so no new files are needed) |
| Tarball SHA-256 | `4df7d31de214e5206efa86762af18b9d84e72c68e138c157b33329d792b8bec2` (matches the release's `SHA256SUMS`) |
| Bundle SHA-256 | `citation-tools.mjs` `52fa6eee8b0b0155d4a306f984666f1ef2455e5d7c2ef1bbd0440ab94491f3db`; `citation-import.mjs` `2414c8b1d37a370e293df7a90a24c5ca5a23389b5b93788c15b43b0ed9acfc07`; `citation-compiler.mjs` `e1c91032117add88605370f6c9253af7ed97165b796d823a4f6aabfe964291e2` |
| Citation panel | `citation-inspector.mjs` (`89f50223f85f3029850d8712c47dafb9099e89db556f36ec3924870d6724912f`) and `citation-inspector.css` (`72da689d0f3ade1e1ffec5ff4e671ff5e58c4abec50a8be405b2e00882081120`, with 0.6.1's dark-scheme defaults) from the same 0.6.1 tarball, unchanged (the panel readers get on the site, for the editor's preview) |
| Licence | MIT (`LICENSE`, `cfb2bfb5745657bdf7ef859260ae5b61b74fd93de99924c0fd4bf0ee4feba2e7`); bundled parse5, marked, and entities notices in `THIRD_PARTY_LICENSES.txt` (`ff72e2ae56aeff2afa9fdd903a856c8340e159e45403a7675cbb761c3551a1c3`) and the file headers |
| Tools exports | `describeCitation`, `annotateMarkers` (with `noteContext`; writes `cue:`), `collectMarkerTags`, `createSiteOccurrenceIndex`, `markerKind`, `formatRecordId`, `migrateCitationCues` (0.6), and `CITATION_OPTION_POLICIES`, `citationOptionPolicy`, `exportBibliography`, `citationLocales`, `createCitationMessages` |

To update: download the release tarball, check it against the release's `SHA256SUMS`, and copy
the three bundles from `package/dist/`, `LICENSE`, and `THIRD_PARTY_LICENSES.txt` from it;
update this table, run `npm test`, and note it in `CHANGELOG.md`. Never edit the bundle here; changes go to
citation.inator.
