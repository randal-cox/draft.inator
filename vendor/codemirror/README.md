# CodeMirror 6 (vendored)

CodeMirror draws the text pane when a site turns on **Tidy view**: the same Markdown text, with citations, figures,
and maths shown as compact chips you click to edit. Without it, the text pane is a plain text box and everything
works the same.

| | |
|---|---|
| Version | `@codemirror/state` 6.7.6, `@codemirror/view` 6.44.4, `@codemirror/commands` 6.11.2 (and their dependencies) |
| File | `codemirror.mjs`: those packages bundled into one ES module with esbuild 0.28.2, minified, licence comments kept |
| SHA-256 | `e6e96badbcc5270e06082e4f0e79566c515ccb54a5118b0ffe82881b0be4d3d1` |
| Licence | MIT (`LICENSE`), and the same for the packages it needs (`THIRD_PARTY_LICENSES.txt`) |

It writes its own styles with constructable stylesheets (`adoptedStyleSheets`), which a strict Content Security
Policy allows: no inline `<style>`, no `'unsafe-inline'`.

To update: in an empty folder, `npm i @codemirror/state @codemirror/view @codemirror/commands esbuild`, save the
entry below as `entry.js`, run
`npx esbuild entry.js --bundle --format=esm --minify --legal-comments=inline --outfile=codemirror.mjs`, copy
`codemirror.mjs` here, update this table, and run `npm test`.

```js
export { EditorState, StateField, StateEffect, RangeSetBuilder, Compartment, EditorSelection, Prec } from '@codemirror/state';
export { EditorView, Decoration, WidgetType, ViewPlugin, keymap, placeholder, drawSelection } from '@codemirror/view';
export { history, historyKeymap, defaultKeymap, undo, redo, indentWithTab } from '@codemirror/commands';
```
