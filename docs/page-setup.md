# Page setup in another app

The Page tab of draft.inator's Document settings, as a panel any app can use: paper (Letter, A4, Legal, A5, or a width and
a height), portrait or landscape, margins, and the six places in the headers and footers, on a small page drawn to scale.
It needs no editor on the page. Try it: [demo/page-setup](../demo/page-setup/index.html).

It is a panel, not a dialog. The app puts it where it likes, keeps the settings, and prints.

```html
<link rel="stylesheet" href="/draft-inator/editor/editor.css">
```

```js
import { createPageSetup } from '/draft-inator/editor/page-panel.js';

const panel = createPageSetup({
  page: settings.page,                       // draft's page.* shape; copied
  onChange: (page, { problems }) => preview(page),
  sample: () => ({ title: 'Knots and splices', pages: 4 })
});
dialogBody.replaceChildren(panel.element);

saveButton.onclick = () => { if (!panel.problems.length) settings.page = panel.value; };
```

| Option | What it is |
|---|---|
| `page` | The settings to start from, as in `document.page` ([document-settings.md](document-settings.md)): `{ size, width, height, orientation, margin, header, footer, … }`. Keys it doesn't know are kept as they were |
| `defaults` | The app's own page, for what `page` leaves out: `{ size, margin }` |
| `locale` | For the everyday paper, Letter or A4 (default: the browser's) |
| `tokens` | The tokens offered for a header or footer: `[{ id, label, hint }]` (default: draft's; `[]` for none) |
| `reads(settings)` | How the six places read on an ordinary page: `{ header: { left, center, right }, footer: { … } }`. Needed with tokens of the app's own; otherwise draft's are filled from `sample` |
| `sample()` | `{ title, date, author, pages, sections }`, for the small page |
| `more` | `true` also offers what first pages carry, and page numbering (default no) |
| `onChange(page, { path, problems })` | After each change, for the app's own preview. Nothing is saved |
| `readOnly`, `theme` (`'light'` or `'dark'`), `intro`, `announce(message)` | As they say; by default it follows the system's theme and has its own live region |

`createPageSetup` returns `{ element, value, problems, set(page), focus(path) }`. `value` is a copy of the settings as they
are now, with only what was there and what was changed. `problems` is a list of `{ path, message }`: wait for it to be empty
before saving. `focus('header.right')` opens that place.

To print, `pageSetup({ settings: { page }, locale })` in `print.js` gives the paper's width, height, and margins, and
`slotTexts` in `pages.js` fills draft's own tokens. An app with its own tokens fills them itself.

Colors are the `--di-` tokens; set them on `.di-page-setup`. It works under a strict Content Security Policy.
