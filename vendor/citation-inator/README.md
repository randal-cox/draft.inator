# cite.inator tools (vendored)

Three of citation.inator's self-contained browser bundles, copied unchanged so draft.inator's editor, build tools, and
tests need nothing installed:

- `citation-tools.mjs`: describing works, refreshing cues, moving an old `note:` to `cue:`, collecting tags,
  classifying markers, writing ids.
- `citation-import.mjs`: finding author–date citations and reference lists, and reviewed conversion (the importer).
- `citation-compiler.mjs`: compiling an article's citations and endnotes in the browser (the editor's preview).

| | |
|---|---|
| Version | **0.6.2** (tag `v0.6.2`, commit `2b214dc8c35d6f86af0cdb5117b5c1e503875827`; released 24 Dec 2026): 0.6.1 plus quoted tag lists (#70), no lone "·" before back-links (#76), and the importer's backslash scan (#99) |
| Source | The release tarball `cite-inator-0.6.2.tgz`, `package/dist/` (bundle file names unchanged; the bundles import nothing) |
| Tarball SHA-256 | `a468e3bbdff89d3c0adad89645e20bad6b405c42965b1fb471630468b06aba95` (matches the release's `SHA256SUMS`) |
| Bundle SHA-256 | `citation-tools.mjs` `ac08372702374f725f0dc10626c5d1813838356c7ffd0b4e4173c3ddb0602df9`; `citation-import.mjs` `6fb47bb762d86295fece2a209a0e494102dd7bfec24cf60c971450cb46f340ac`; `citation-compiler.mjs` `6e49d3f79c6ea406ca7eca25233d61a61c2a403d8d42110616fa79de9cb17ba2` |
| Citation panel | `citation-inspector.mjs` (`81290a84fd1c9b1feb26f92996e0e1942ba96302629b167270b1bf1ef349b4b7`) and `citation-inspector.css` (`72da689d0f3ade1e1ffec5ff4e671ff5e58c4abec50a8be405b2e00882081120`, unchanged since 0.6.1) from the same tarball (the panel readers get on the site, for the editor's preview) |
| Licence | MIT (`LICENSE`, `cfb2bfb5745657bdf7ef859260ae5b61b74fd93de99924c0fd4bf0ee4feba2e7`); bundled parse5, marked, and entities notices in `THIRD_PARTY_LICENSES.txt` (`ff72e2ae56aeff2afa9fdd903a856c8340e159e45403a7675cbb761c3551a1c3`) and the file headers |
| Tools exports | `describeCitation`, `annotateMarkers` (with `noteContext`; writes `cue:`), `collectMarkerTags`, `createSiteOccurrenceIndex`, `markerKind`, `formatRecordId`, `migrateCitationCues` (0.6), and `CITATION_OPTION_POLICIES`, `citationOptionPolicy`, `exportBibliography`, `citationLocales`, `createCitationMessages` |

To update: download the release tarball, check it against the release's `SHA256SUMS`, and copy
the three bundles from `package/dist/`, `LICENSE`, and `THIRD_PARTY_LICENSES.txt` from it;
update this table, run `npm test`, and note it in `CHANGELOG.md`. Never edit the bundle here; changes go to
citation.inator.
