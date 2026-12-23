# Draft: start here

This source handoff comes from Contamination Explorer 0.1.0. Read [the detailed engineering notebook](docs/draft-engineering-handoff.md) for the design, failures, proposed contracts and source map.

The three best extraction targets are:

1. **Versions and rollback:** browser crash recovery is separate from explicit Save; immutable snapshots carry ancestry; Restore appends a new revision rather than deleting history. Start with `editor/store.mjs`, `editor/diff.mjs` and `test/editor-server.test.mjs`.
2. **Parameterized Figures:** one `{figure …}` grammar covers images and registered computed content. Each Figure owns its saved recipe and seed; compilation generates SVG, values and a receipt retained in exported HTML. Workspace history does not yet persist those generated results per revision. Start with `src/js-figure.mjs`, `editor/figures.mjs` and their tests. Arbitrary author-written JavaScript still needs a separate execution/dependency/resource design.
3. **PDF:** compile the selected saved revision/audience into static HTML with equations, citations and SVGs, then hand it to an optional local browser provider. Start with `editor/pdf.mjs` and `test/editor-pdf.test.mjs`. Keep print layout separate from provider/process handling.

For a fresh scratch desk after extracting this archive, use Node.js 22 or newer:

~~~sh
node editor/server.mjs --workspace editor-workspace --port 47832
~~~

Open the printed loopback URL. This creates generic starter writing in the scratch workspace. It needs no npm install for editing or compilation. If that port is occupied, choose another unused port.

Try this sequence: edit → save → edit/save again → Versions/diff → restore the first version. Then insert a Figure, change a parameter, save, compare, and export HTML/PDF. The direct PDF download needs an installed Chrome/Chromium; browser Print/PDF is the fallback.

For development, `npm ci` installs test tools. `npm run check:core` runs the non-matrix gates; `npm run browsers:install` and `npm run check` add the browser/touch workflows. Use synthetic fixtures for experiments.

For authorship, separate **who performed the update**, **where wording originated**, and **who accepted it**. Current revisions record no actors. The Original wording overlay measures exact baseline overlap, not authorship. Actor records, contribution lineage and an optional retained edit log are proposed extensions.

Extract contracts before moving application code. Keep the scientific model outside Draft and preserve existing numbering/caption/reference semantics. Add durable result retention so historical pictures remain readable when code cannot run; that is a proposed extension. Add a second simple renderer to test generality before building an arbitrary-code platform.

The archive intentionally excludes private manuscripts, baseline/history, selected authored-letter artifacts, supplied PDFs, diagnostic output, caches and Git metadata. `HANDOFF-MANIFEST.json` records included file hashes and exact exclusions. It is an inventory, not an authenticated authorship record.
