# Shared access cases

`test/fixtures/access-cases.json` holds cases for `{access …}` passages (data contract, "Access conditions") that any
host can run against its own reader, so draft.inator, cms.inator, docs.inator, and contamination can't drift apart.
cms.inator asked for them, and docs.inator added to the list. Each case gives a source, a reader context, and a host
catalogue, then the copy that reader gets and the problems found.

## The file

```json
{
  "version": 1,
  "hosts": { "paper": { "conditions": [ … ], "defaultCondition": "…", "forms": [ … ] }, … },
  "cases": [
    {
      "name": "an unknown condition with otherwise present: omitted, never otherwise",
      "host": "paper",
      "source": "A.\n\n{access region:north}\nNorthern text.\n{access otherwise}\nEveryone else.\n{access end}\n\nB.\n",
      "context": { "audience": "public", "medium": "web" },
      "text": "A.\n\nB.\n",
      "problems": [{ "code": "unknown-condition", "line": 3, "column": 9 }]
    }
  ]
}
```

- **`hosts`** are catalogues in the shape of mountEditor's `access` option (`conditions`, `defaultCondition`,
  `forms`). A case names one.
- **`context`** is the reader: a value or a list of values per condition.
- **`text`** is the copy, byte for byte. Where a case has problems, it is what is left with every passage that has a
  problem left out (fail closed). A host must not publish it; it is there to show nothing leaked.
- **`problems`**: each `{ code, line, column }` (line and column from 1, at the start of what is wrong), or
  `{ code }` for a problem with the catalogue (`catalogue`) or the reader context (`context`). The codes are listed
  in the data contract. The wording of the messages is draft's own and isn't part of the cases.
- **`conceal`** (when present): what the copy must conceal, sorted.
- **`saved`** and **`export`** (when present): saving keeps the exact source, problems and all, and the export is
  `refused` while any problem remains.

## Running them

draft.inator runs every case in `test/access-cases.test.js` (part of `npm test`). Another host reads the same file
and, for each case, compares its own reader's copy and problems with `text` and `problems`. A host that renders
Markdown itself (cms.inator) should compare the selected source, before Markdown, as these cases do.

What the cases cover: AND across conditions and OR within one; first-match cases with set-valued contexts; the bare
form, bound only to an explicit default condition; a bare value that clashes with a condition id; forms a host
doesn't accept; unknown conditions and values with an otherwise part present; a missing context condition with and
without a declared default; context values a host doesn't declare; near-miss markers (a capital, a space, an
invisible character) and invisible characters in selectors; code spans and fences; footnotes defined outside a
passage, and a note left out while its marker stays; a hidden figure that a `{ref}` still points at; a hidden table;
a passage inside a figure's alt text; unclosed and nested passages; earlier spellings; restrictive concealment; an
unknown concealment kind; and a save with an access error followed by a refused export.

Changing a case changes the shared contract: add cases freely, but change an expected result only with the other
hosts, recorded in the data contract.
