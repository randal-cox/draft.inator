// draft.inator: the Tools menu, decided by configuration (the `tools` option of mountEditor), as File is by `file`
// (file-menu.js). Kept apart from editor.js so Node can test it (test/wordcount.test.js). Plain browser JavaScript;
// also runs in Node.
//
// Randal (24 Dec 2026): a Tools menu again, "Word count first, and likely more". Optional AI assistance may live here
// one day, behind CLAUDE.md's rules (optional, and the editor works the same without it); nothing of the kind is here.
// Word count… became Count… after his second look (it counts figures, citations, and so on too); the option is
// `count`, and `wordCount`, its first name, still works.
//
//   tools: false                                    no Tools menu at all
//   tools: { count: false }                         no Count… (and no menu, unless the host adds items)
//   tools: { count: editor => … }                   the host's own Count…
//   tools: { compare: false, authorship: false }    no Compare versions… or Who wrote what (both need versions on;
//                                                   either can be the host's own, as a function)
//   tools: { cues: false }                          no Check cues… (shown only where the Cite block is loaded)
//   tools: { items: [{ id: 'readability', label: 'Readability…', run: editor => … }] }   the host's own tools, after
//                                                   the editor's, in the order given

const isFn = v => typeof v === 'function';
const ID = /^[a-z][a-z0-9-]{0,39}$/;
/** Ids the editor's own tools use (and may use later), which a host's items can't take. */
export const RESERVED_TOOLS = ['count', 'word-count', 'compare-versions', 'who-wrote-what', 'check-cues'];

/**
 * Which Tools items exist, from the editor's options. An item turned off is absent, never greyed; with no items, the
 * menu itself is absent.
 * @param {object} o  mountEditor's options.
 * Compare versions… and Who wrote what are on by default, but the editor shows them only when versions are on. Check
 * cues… is on by default, shown only where the Cite block is loaded.
 * @returns {{ count: boolean|Function, compare: boolean|Function, authorship: boolean|Function, cues: boolean|Function, items: Array<{ id: string, label: string, run: Function }>, problems: string[] }}
 *   `items` are the host's, checked: each needs an `id` (lowercase letters, numbers, and hyphens, starting with a
 *   letter; unique; not one of the editor's), a `label`, and a `run(editor)` function. Others are left out, and
 *   `problems` says why (the editor writes them to the console).
 */
export function resolveToolsMenu(o = {}) {
  if (o.tools === false) return { count: false, compare: false, authorship: false, cues: false, items: [], problems: [] };
  const t = o.tools && typeof o.tools === 'object' ? o.tools : {};
  // `count`, or `wordCount` (its first name), when `count` isn't given.
  const given = t.count !== undefined ? t.count : t.wordCount;
  const flag = v => (v === undefined ? true : isFn(v) ? v : !!v);
  const count = flag(given), compare = flag(t.compare), authorship = flag(t.authorship), cues = flag(t.cues);
  const items = [], problems = [], seen = new Set(RESERVED_TOOLS);
  if (t.items !== undefined && !Array.isArray(t.items)) problems.push('tools.items should be a list of { id, label, run }.');
  for (const [k, it] of (Array.isArray(t.items) ? t.items : []).entries()) {
    const id = it && typeof it.id === 'string' ? it.id : '';
    const label = it && typeof it.label === 'string' ? it.label.trim() : '';
    if (!ID.test(id)) { problems.push(`tools.items[${k}]: the id must be lowercase letters, numbers, and hyphens, starting with a letter.`); continue; }
    if (seen.has(id)) { problems.push(`tools.items[${k}]: the id "${id}" is ${RESERVED_TOOLS.includes(id) ? 'the editor’s own' : 'used twice'}.`); continue; }
    if (!label) { problems.push(`tools.items[${k}] ("${id}"): needs a label.`); continue; }
    if (!isFn(it.run)) { problems.push(`tools.items[${k}] ("${id}"): needs a run(editor) function.`); continue; }
    seen.add(id);
    items.push({ id, label, run: it.run });
  }
  return { count, compare, authorship, cues, items, problems };
}
