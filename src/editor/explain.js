// draft.inator: "explain this chip". Hovering or focusing a chip in Tidy view shows one plain sentence saying what
// it does ("Cites Bell 1992, page 94, shown as “Bell 1992, 94”."), and screen readers get the same sentence as the
// chip's description. Each function here builds the sentence for one kind of chip from the parsed tag. They are pure
// (no window, no document), so Node tests each one (test/explain.test.js).
//
// The rule is no narration: one sentence, saying what the tag does, factual. No "Click to…" (the chip's name says how
// to open it), no "This chip…", and nothing guessed: a value this doesn't know is named as written.

const NUMBER_WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
/** A small count in words ("two"), a larger one in digits. */
export const countWord = n => (Number.isInteger(n) && n >= 0 && n < NUMBER_WORDS.length ? NUMBER_WORDS[n] : String(n));
const plural = (n, one, many = one + 's') => `${countWord(n)} ${n === 1 ? one : many}`;
const flat = s => String(s ?? '').replace(/\s+/g, ' ').trim();
const quoted = s => `“${flat(s)}”`;
/** A list in words, with the Oxford comma: "a", "a and b", "a, b, and c". */
export function listWords(list) {
  const xs = list.filter(Boolean);
  if (xs.length < 3) return xs.join(' and ');
  return `${xs.slice(0, -1).join(', ')}, and ${xs[xs.length - 1]}`;
}
const sentence = s => { const t = flat(s); return !t ? '' : t[0].toUpperCase() + t.slice(1) + (/[.!?][”’"]?$/.test(t) ? '' : '.'); };
const cut = (s, n) => { const t = flat(s); return t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t; };

/** A page or section as it reads: "page 94", "pages 4–6", or the locator as written ("chapter 3", "pp. 4–6"). */
export function locatorWords(locator) {
  const l = flat(locator);
  if (!l) return '';
  if (/^\d+$/.test(l)) return `page ${l}`;
  if (/^\d+\s*[-–]\s*\d+$/.test(l)) return `pages ${l.replace(/\s*[-–]\s*/, '–')}`;
  return l;
}

/**
 * A citation: `items` as the Cite block reads them (`{ work, cue, locator, prefix, form }`), `shown` the words the
 * chip shows ("(Bell 1992, 94)"; its outer brackets are dropped).
 * "Cites Bell 1992, page 94, shown as “Bell 1992, 94”."
 */
export function explainCitation(items = [], { shown = '' } = {}) {
  const works = (items || []).filter(Boolean).map(it => {
    const name = flat(it.cue || it.note || it.work) || 'a work';
    const bits = [it.prefix && `after ${quoted(it.prefix)}`, locatorWords(it.locator), it.form === 'narrative' && 'read as part of the sentence',
      it.form === 'author' && 'by its author alone', it.form === 'year' && 'by its year alone'].filter(Boolean);
    return [name, ...bits].join(', ');
  });
  if (!works.length) return 'Cites no work yet.';
  const words = flat(shown).replace(/^\((.*)\)$/, '$1');
  // Works are parted by semicolons, since a work's own words may hold commas ("Bell 1992, page 94; and Cox 1995").
  const all = works.length === 1 ? works[0] : `${works.slice(0, -1).join('; ')}; and ${works[works.length - 1]}`;
  return sentence(`Cites ${all}${words ? `, shown as ${quoted(words)}` : ''}`);
}

const STARTS = { 'new-page': 'on a new page', continuous: 'on the same page', odd: 'on the next odd page', even: 'on the next even page' };
const FIRST = { same: 'with the same header and footer on its first page', no_header: 'with no header on its first page', blank: 'with no header or footer on its first page' };
/**
 * A break (breaks.js, findBreaks): `{ type, begins, columns, gap, divider, lineWidth, lineStyle, lineColor, balance, orientation, firstPage }`.
 * "Starts a new section on the same page, in two columns."
 */
export function explainBreak(b = {}) {
  switch (b.type) {
    case 'page': return 'Starts a new page here in print and PDF.';
    case 'column': return 'Starts the next column here, in a section with columns.';
    case 'wrap': return 'Stops text wrapping beside the floated figure or box above.';
    case 'section': {
      const cols = b.columns > 1 ? `in ${countWord(b.columns)} columns${b.gap ? ` ${b.gap} apart` : ''}${b.divider ? ` with a ${[b.lineWidth, b.lineStyle !== 'solid' && b.lineStyle, b.lineColor].filter(Boolean).map(x => x + ' ').join('')}line between them` : ''}${b.balance === false ? ', each filled before the next' : ''}` : '';
      return sentence(['Starts a new section ' + (STARTS[b.begins || 'new-page'] || `starting ${quoted(b.begins)}`), cols,
        b.orientation && b.begins !== 'continuous' ? `on ${b.orientation} pages` : '', FIRST[b.firstPage]].filter(Boolean).join(', '));
    }
    default: return sentence(`A ${quoted(b.type || '?')} break, a kind this editor doesn’t know, kept as written`);
  }
}

/**
 * A box's opening line (box.js, findBoxes: `{ title, preset, presetLabel, float, width, fill }`, the title in plain words).
 * "Draws a border around the text down to its end line, titled “Read aloud”, floated right."
 */
export function explainBox(box = {}) {
  const bits = [box.title ? `titled ${quoted(box.title)}` : box.preset ? `in the ${box.presetLabel || box.preset} style` : '',
    box.float && box.float !== 'none' && `floated ${box.float}, with text wrapping beside it`,
    box.width && box.width !== 'full' && box.width !== 'fit' && `${box.width} wide`];
  return sentence(['Draws a border around the text down to its end line', ...bits.filter(Boolean)].join(', '));
}
/** A box's end line: "Ends the box “Read aloud”." */
export function explainBoxEnd(box = {}) { return box.title ? `Ends the box ${quoted(box.title)}.` : 'Ends the box opened above.'; }

/**
 * An align block's line (align.js, findAligns): `{ side, head, end }`, `side` left, center, right, or '' for a head
 * this doesn't know (`head`, as written).
 * "Centers the text down to its end line." / "Ends the centered text."
 */
export function explainAlign({ side = '', head = '', end = false } = {}) {
  const said = { left: 'left-aligned', center: 'centered', right: 'right-aligned' }[side];
  if (end) return said ? `Ends the ${said} text.` : 'Ends the aligned text opened above.';
  if (side === 'center') return 'Centers the text down to its end line.';
  if (side === 'right') return 'Sets the text flush right, down to its end line.';
  if (side === 'left') return 'Sets the text flush left, down to its end line, as the page usually is.';
  return sentence(`${head ? `Aligns the text ${quoted(head)}, a side this editor doesn’t know` : 'Aligns the text, but names no side'}, kept as written; the text is drawn as usual`);
}

/**
 * An access passage (`{access …}`, access.js). A block's case line: `{ terms, next }`, its selector's terms
 * ({ condition, values, conditionLabel?, labels? }), `next` for a later case ("Only readers whose audience is Reviewer
 * or Editor and whose medium is Print see this passage."). Its `{access otherwise}` line: `{ otherwise: true }`; its
 * end line: `{ end: true }`. An inline passage: `{ options: [{ terms, otherwise, value }] }`, its options as written
 * ("Readers whose audience is Reviewer read “An earlier study”; everyone else reads “Our earlier study”.").
 */
const orWords = list => { const xs = list.filter(Boolean); return xs.length < 3 ? xs.join(' or ') : `${xs.slice(0, -1).join(', ')}, or ${xs[xs.length - 1]}`; };
function accessWho(terms) {
  const parts = (terms || []).map(t => {
    const vals = orWords((t.labels || t.values || []).map(flat));
    return t.condition ? `whose ${flat(t.conditionLabel || t.condition).toLowerCase()} is ${vals}` : `with ${vals} (no condition named)`;
  });
  return parts.length ? `readers ${listWords(parts)}` : 'readers it doesn’t name';
}
export function explainAccess({ terms = null, next = false, otherwise = false, end = false, options = null } = {}) {
  if (end) return 'Ends the access passage.';
  if (otherwise) return 'Readers no case above matches see this passage.';
  if (Array.isArray(options) && options.length) {
    const reads = options.map(o => (o.otherwise ? `everyone else reads ${flat(o.value) ? quoted(cut(o.value, 60)) : 'nothing here'}`
      : `${accessWho(o.terms)} read ${flat(o.value) ? quoted(cut(o.value, 60)) : 'nothing here'}`));
    return sentence(reads.join('; '));
  }
  if (!terms || !terms.length) return 'Marks a passage for readers it doesn’t name, kept as written.';
  return sentence(`${next ? 'Otherwise, ' : 'Only '}${accessWho(terms)} see this passage`);
}

/**
 * A comment's anchor (comments.js): `thread` (`{ messages: [{ by }], open, urgent }`, or null), `point`, `unclosed`,
 * `end` (the end line of a stretch).
 * "Comment by Mara Ellison, 2 replies, urgent."
 */
export function explainComment({ thread = null, point = false, unclosed = false, end = false, id = '' } = {}) {
  if (!thread) return sentence(`A comment${id ? ` (${id})` : ''} whose thread isn’t in this document`);
  const by = flat(thread.messages?.[0]?.by) || 'someone';
  if (end) return thread.suggest ? `Ends the words ${by} suggested changing.` : `Ends the words ${by} commented on.`;
  const replies = Math.max(0, (thread.messages?.length || 0) - 1);
  const sg = thread.suggest, was = sg && (sg.accepted ? 'Accepted' : sg.rejected ? 'Rejected' : thread.open === false ? 'Closed' : '');
  const head = sg ? `${was ? was + ' suggestion' : 'Suggestion'} by ${by}` : `${thread.open === false ? 'Resolved comment' : 'Comment'}${point ? ' at a point' : ''} by ${by}`;
  return sentence([head, replies && plural(replies, 'reply', 'replies'), thread.urgent && thread.open !== false && 'urgent', unclosed && 'with no end line'].filter(Boolean).join(', '));
}

/**
 * A footnote: a reference (`{ n, label, note }`) or, with `definition`, the note's own label (`{ n, label, first, uses }`).
 * "Footnote 1, which reads “The keeper’s notes say three.”" / "Holds the text of footnote 1, used twice."
 */
export function explainFootnote({ n = null, label = '', note = '', definition = false, first = true, uses = 1 } = {}) {
  const name = n ? `footnote ${n}` : `the note [^${label}]`;
  if (definition) {
    if (!first) return `A second note labeled [^${label}]; readers see only the first.`;
    if (!uses) return `Holds the text of the note [^${label}], which the text never uses, so readers don’t see it.`;
    return sentence(`Holds the text of ${name}, used ${uses === 1 ? 'once' : uses === 2 ? 'twice' : countWord(uses) + ' times'}`);
  }
  const words = cut(String(note).replace(/\[\^[^\]\s]+\]/g, '').replace(/[*_`~]+/g, ''), 60);
  return sentence(`${name[0].toUpperCase() + name.slice(1)}${words ? `, which reads ${quoted(words)}` : ', with no text yet'}`);
}

/**
 * A header or footer block's line (pages.js, findSlotBlocks): `{ row, col, used, end }`.
 * "Sets this section’s header, on the left, on every page."
 */
export function explainSlot({ row = 'header', col = 'left', used = true, end = false } = {}) {
  const where = col === 'center' ? 'in the center' : `on the ${col}`;
  if (end) return `Ends the text of this section’s ${row}, ${where}.`;
  if (!used) return `A second ${row} for the ${col} in this section, which is ignored.`;
  return `Sets this section’s ${row}, ${where}, on every page.`;
}

/**
 * Math (crossref.js, findMath): `{ tex, display, label }`, with `number` (its "Eq. 3", where it is numbered).
 * "Equation 3 (eq:depth), on a line of its own: E = mc^2."
 */
export function explainEquation({ tex = '', display = false, label = null, number = '' } = {}) {
  const head = number ? `${number}${label ? ` (${label})` : ''}` : display ? 'An equation' : 'Math in the line';
  return sentence(`${head}${display ? ', on a line of its own' : ''}: ${cut(tex, 80)}`);
}

/**
 * A cross-reference (`{ref eq:depth}`): `{ label, words }`, `words` as the preview numbers it ("Eq. 1").
 * "Shows “Eq. 1”, the number of eq:depth, kept up to date."
 */
export function explainRef({ label = '', words = '' } = {}) {
  return words ? `Shows ${quoted(words)}, the number of ${label}, kept up to date.` : `Points to ${label}, which nothing in the text is labeled.`;
}

/**
 * A link (links.js, findLinks): its `words`, its whole `address`, and its `title`. The address comes first and is
 * never cut, so no full stop can be taken for part of it.
 * "https://example.org/masks is where “the lab site” goes, titled “Masks”."
 */
export function explainLink({ words = '', address = '', title = '' } = {}) {
  const said = cut(String(words).replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\{[^{}]*\}/g, '…').replace(/[*_`~]+/g, ''), 60);
  return `${flat(address)} is where ${said ? quoted(said) : 'this link, which has no words yet,'} goes${flat(title) ? `, titled ${quoted(title)}` : ''}.`;
}

/**
 * A table (tables.js, tableSummary): `{ name, title, size }` and its `headings`.
 * "Table 2, “Themes by sample”, 3 columns by 5 rows, headed Theme, Count, and Share."
 */
export function explainTable({ name = 'Table', title = '', columns = 0, rows = 0, headings = [] } = {}) {
  const hs = headings.map(flat).filter(Boolean);
  return sentence([name, title && quoted(title), `${plural(columns, 'column')} by ${plural(rows, 'row')}`,
    hs.length && `headed ${listWords(hs.length > 4 ? [...hs.slice(0, 4), 'more'] : hs)}`].filter(Boolean).join(', '));
}

/**
 * A figure: `{ name, src, caption, live, settings }`; `live` the renderer's label for a `js:` figure ("Wave"), or
 * true when this page hasn't registered it; `settings` its written options, `[[key, value]]`, in the tag's order.
 * `saved`: the renderer draws a kept result, and never works it out again.
 * "Figure 2 (live: Wave), frequency 2, amplitude .60." "Figure 3 (saved: Contrast at 20%)."
 */
export function explainFigure({ name = '', src = '', caption = '', live = null, saved = false, settings = [] } = {}) {
  const head = name || 'A figure';
  if (live) {
    const what = typeof live === 'string' ? live : `${src.replace(/^js:/, '')}, not drawn on this page`;
    const shown = settings.slice(0, 3).map(([k, v]) => `${k} ${flat(v)}`);
    if (settings.length > 3) shown.push(`${plural(settings.length - 3, 'more setting')}`);
    return sentence([`${head} (${saved ? 'saved' : 'live'}: ${what})`, ...shown].join(', '));
  }
  const file = String(src || '').split('/').pop();
  return sentence([`${head}${file ? ` (image: ${file})` : ', with no image yet'}`, caption && `captioned ${quoted(cut(caption, 70))}`].filter(Boolean).join(', '));
}

/**
 * A typographic chip (spaces.js): `kind` one of nbsp, space, thin-space, thin-nbsp, line-break, soft-hyphen,
 * nb-hyphen; `count` (a run of the same character, or `{space 3}`), `em` (`{space 2em}`, `{break line 1em}`), `keep`
 * (`{space … nobreak}`), `lines` and `pt` (a line break's spacing), `alone` (a `{break line …}` between paragraphs),
 * `width` the amount as written and `problem` (an amount this doesn't know), `form` (a line break: 'backslash',
 * 'spaces', or 'tag').
 * "A non-breaking space: the words either side stay on one line."
 */
export function explainTypographic({ kind = '', count = 1, em = null, keep = false, width = null, problem = false, form = 'backslash', lines = 1, pt = null, alone = false } = {}) {
  const n = Number.isInteger(count) && count > 1 ? count : 1;
  const Count = k => countWord(k)[0].toUpperCase() + countWord(k).slice(1);
  const some = (one, many) => (n === 1 ? `A ${one}` : `${Count(n)} ${many}`);
  const together = keep ? '; the words either side stay on one line' : '';
  switch (kind) {
    case 'nbsp': return `${some('non-breaking space', 'non-breaking spaces')}: the words either side stay on one line.`;
    case 'thin-space': return `${some('thin space', 'thin spaces')}, narrower than a word space.`;
    case 'thin-nbsp': return `${some('thin non-breaking space', 'thin non-breaking spaces')}, narrower than a word space: the words either side stay on one line.`;
    case 'soft-hyphen': return 'A soft hyphen: a long word may break here, with a hyphen, at the end of a line; otherwise it doesn’t show.';
    case 'nb-hyphen': return `${some('non-breaking hyphen', 'non-breaking hyphens')}: the words either side stay on one line.`;
    case 'line-break': {
      if (form === 'spaces') return 'Starts a new line without starting a new paragraph, written as spaces at the end of the line (which are otherwise invisible).';
      if (problem) return sentence(`A line break with space after it of ${quoted(width)}, which this editor doesn’t know, kept as written and drawn as a single line break`);
      const after = pt ? `${pt}pt of space` : em ? `${em}em of space` : lines === 2 ? 'a blank line' : lines === 1.5 ? 'half a line of space' : lines > 1 ? `${lines - 1} lines of space` : '';
      if (alone) return after ? `Adds ${after} between the paragraphs.` : 'A single line break between paragraphs, which adds nothing.';
      if (!after) return 'Starts a new line without starting a new paragraph.';
      return `Starts a new line without starting a new paragraph, with ${after} before it${lines === 2 && !pt && !em ? ' (double spacing)' : lines > 1 && !pt && !em ? ` (${lines} line spacing)` : ''}.`;
    }
    case 'space':
      if (problem) return sentence(`A space of ${quoted(width)}, which this editor doesn’t know, kept as written and drawn as one space`);
      if (em) return `A space ${em}em wide that Markdown won’t collapse${together}.`;
      return n === 1 ? `A space that Markdown won’t collapse${together}.` : `${Count(n)} spaces that Markdown won’t collapse${together}.`;
    default: return sentence(`A ${quoted(kind || '?')} character, kept as written`);
  }
}
