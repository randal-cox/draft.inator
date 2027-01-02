// draft.inator: where Bold, Italic, Strikethrough, Underline, Superscript, and Subscript put their markers (#198).
// The markers go around the words chosen, not the spaces at either end of the selection (Markdown reads `** words**`
// as literal stars), and never around a heading's `# ` marker, so a heading keeps its separating space. Spaces inside
// the selection stay inside. With nothing chosen, or only spaces (or only the heading marker), the placeholder goes in
// at the end of what was chosen, wrapped, and nothing is taken out. Code spans don't use this: their spaces are
// theirs. Pure (text and offsets in, one replacement out); tested in Node (test/inline-wrap.test.js). Plain browser
// JavaScript; also runs in Node.

const HEADING = /^ {0,3}#{1,6}(?=[ \t]|$)[ \t]*/;
const SPACE = /\s/;

/**
 * The one replacement an inline wrap makes: { start, end, text, select }, where `text` replaces value[start, end) and
 * `select` is the part of `text` to leave selected (offsets into `text`), as the editor's replace() takes them.
 */
export function inlineWrap(value, selStart, selEnd, before, after, placeholder) {
  let a = Math.min(selStart, selEnd), b = Math.max(selStart, selEnd);
  // A heading's marker (and the spaces after it) on the selection's first line is never wrapped.
  const line = value.lastIndexOf('\n', a - 1) + 1, m = HEADING.exec(value.slice(line, (value.indexOf('\n', line) + 1 || value.length + 1) - 1));
  if (m && a < line + m[0].length) { a = Math.min(line + m[0].length, b); }
  if (b < a) b = a;
  while (a < b && SPACE.test(value[a])) a++;
  while (b > a && SPACE.test(value[b - 1])) b--;
  if (a === b) {
    // Nothing to wrap: the placeholder, at the end of what was chosen (after any spaces in it; never in the marker).
    const at = Math.max(Math.max(selStart, selEnd), m ? line + m[0].length : 0);
    return { start: at, end: at, text: before + placeholder + after, select: [before.length, before.length + placeholder.length] };
  }
  const inner = value.slice(a, b);
  return { start: a, end: b, text: before + inner + after, select: [before.length, before.length + inner.length] };
}
