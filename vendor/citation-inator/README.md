# cite.inator tools (vendored)

Three of citation.inator's self-contained browser bundles, copied unchanged so draft.inator's editor, build tools, and
tests need nothing installed:

- `citation-tools.mjs`: describing works, refreshing cues, moving an old `note:` to `cue:`, collecting tags,
  classifying markers, writing ids.
- `citation-import.mjs`: finding author–date citations and reference lists, and reviewed conversion (the importer).
- `citation-compiler.mjs`: compiling an article's citations and endnotes in the browser (the editor's preview).

| | |
|---|---|
| Version | **0.6.3** (tag `v0.6.3`, commit `6edbb7eeb70c96e75d2c227ee43cfbce0e638cc8`; released 1 Jan 2027): 0.6.2 plus one fix, in the citation panel: opening it by hovering keeps the keyboard in text inside an open shadow root (#214) |
| Source | The release tarball `cite-inator-0.6.3.tgz`, `package/dist/` (bundle file names unchanged; the bundles import nothing) |
| Tarball SHA-256 | `0e90ec984ea5435e5e9f9ef73c6727aa23b7b5082a3e80d38926de7b69cc8f78` (matches the release's `SHA256SUMS`) |
| Bundle SHA-256 | `citation-tools.mjs` `d4a5a426afe1ddac1d1bfffa72bc96ede97ead8211d245d56ba3a17d07b658ef`; `citation-import.mjs` `0c4a74ea00014ab7cbe9a27e1b07baf905a0daa59db1ea5569c0d49f1b958f51`; `citation-compiler.mjs` `1e419f098411e4568b7f32287246204ccd3542c0ea27fe3e7ba5d5e8d0679de3` |
| Citation panel | `citation-inspector.mjs` (`46c41591d2461837c14a7869e92096dea92ff16f6f5e8f3ba18afac931b4fad0`) and `citation-inspector.css` (`72da689d0f3ade1e1ffec5ff4e671ff5e58c4abec50a8be405b2e00882081120`, unchanged since 0.6.1) from the same tarball (the panel readers get on the site, for the editor's preview) |
| Licence | MIT (`LICENSE`, `cfb2bfb5745657bdf7ef859260ae5b61b74fd93de99924c0fd4bf0ee4feba2e7`); bundled parse5, marked, and entities notices in `THIRD_PARTY_LICENSES.txt` (`ff72e2ae56aeff2afa9fdd903a856c8340e159e45403a7675cbb761c3551a1c3`) and the file headers |
| Tools exports | `describeCitation`, `annotateMarkers` (with `noteContext`; writes `cue:`), `collectMarkerTags`, `createSiteOccurrenceIndex`, `markerKind`, `formatRecordId`, `migrateCitationCues` (0.6), and `CITATION_OPTION_POLICIES`, `citationOptionPolicy`, `exportBibliography`, `citationLocales`, `createCitationMessages` |

To update: download the release tarball, check it against the release's `SHA256SUMS`, and copy
the three bundles from `package/dist/`, `LICENSE`, and `THIRD_PARTY_LICENSES.txt` from it;
update this table, run `npm test`, and note it in `CHANGELOG.md`. Never edit the bundle here; changes go to
citation.inator.
