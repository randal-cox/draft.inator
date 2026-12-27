// draft.inator: the Markdown beyond CommonMark and GFM that articles may use (docs/data-contract.md, "The Markdown"),
// as an extension for marked, the renderer the demos use: footnotes ([^1] and "[^1]: …"), superscript (^st^),
// subscript (H~2~O), and underlining (++words++, as markdown-it-ins writes it, drawn as <u>; an addition to Markdown:
// CommonMark's _x_ is already emphasis). Tables and ~~strikethrough~~ are GFM, which marked already has.
//
// The HTML matches Python-Markdown's footnotes extension and pymdown-extensions' caret and tilde, which a Python site
// (KR) uses, so the preview and the site take the same styles:
//   <sup id="fnref:1"><a class="footnote-ref" href="#fn:1">1</a></sup>
//   <div class="footnote"><hr><ol><li id="fn:1"><p>… <a class="footnote-backref" href="#fnref:1">↩</a></p></li></ol></div>
// Plain browser JavaScript. It imports ./code.js (to skip code), so copy both files into the same folder:
// src/editor/markdown-extras.js and src/editor/code.js.
//
//   import { marked } from '…/marked.esm.js';
//   import { markdownExtras } from '…/src/editor/markdown-extras.js';   // and code.js beside it
//   marked.use(markdownExtras(marked));

import { fenceMarks, codeFinder } from './code.js';
import { explainFootnote } from './explain.js';

const slug = s => String(s).replace(/[^\w-]/g, '-');

/** A note's id in the page: its label made safe (slug), and, when another note in the same article already has that
 * id ("[^a.b]" and "[^a-b]" are both a-b; so are "café" and "cafè"), -2, -3, … after it, in order of first use. */
function uniqueId(label, taken) {
  const base = slug(label);
  let id = base;
  for (let k = 2; taken.has(id); k++) id = `${base}-${k}`;
  taken.add(id);
  return id;
}

/**
 * Lift footnote definitions out of Markdown: a line "[^label]: text", and the lines after it that are indented (by
 * four spaces or a tab, as Python-Markdown wants), blank lines between them kept. Code is left alone.
 * @returns {{ body: string, notes: Map<string, string> }}
 */
export function liftFootnotes(markdown) {
  const lines = markdown.split('\n'), out = [], notes = new Map();
  const fenced = fenceMarks(lines);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (fenced[i]) { out.push(line); continue; }
    const m = /^ {0,3}\[\^([^\]\s]+)\]:[ \t]?(.*)$/.exec(line);
    if (!m) { out.push(line); continue; }
    const text = [m[2]];
    while (i + 1 < lines.length) {
      const next = lines[i + 1];
      if (/^(?: {4}|\t)/.test(next)) { text.push(next.replace(/^(?: {4}|\t)/, '')); i++; continue; }
      if (!next.trim() && i + 2 < lines.length && /^(?: {4}|\t)/.test(lines[i + 2])) { text.push(''); i++; continue; }
      break;
    }
    if (!notes.has(m[1])) notes.set(m[1], text.join('\n'));
  }
  return { body: out.join('\n'), notes };
}

/**
 * Every footnote in Markdown, numbered as the preview (the extension below) numbers them, for Tidy view's chips. A
 * reference `[^label]` counts when its label has a definition, and isn't in code, escaped (`\[^1]`), in a link's
 * address (`[text](http://x/[^1])`), an autolink (`<http://x/[^1]>`), or a bare web address: where the preview draws it
 * as a footnote, and nowhere else. Notes are numbered in the order they are first used in the text, then in the notes
 * (a note can refer to another), as the preview draws them. Only the first definition of a label counts.
 * Pure: it reads the text and changes nothing.
 * @returns {{
 *   refs: Array<{start: number, end: number, label: string, n: number|null, note: string}>,
 *   defs: Array<{start: number, end: number, label: string, n: number|null, note: string, uses: number, first: boolean}>
 * }} `refs`: each reference, [start, end) its `[^label]`. `defs`: each definition, [start, end) its marker
 *   `[^label]:` (the note's text after it stays text); `uses` is how many references it has (0: the preview leaves it
 *   out), `first` false for a later definition of the same label (the preview ignores it). `n` is the number the
 *   reader sees (null when the note isn't drawn); `note` the note's text.
 */
export function findFootnotes(markdown) {
  const text = String(markdown ?? ''), lines = text.split('\n'), fenced = fenceMarks(lines), inCode = codeFinder(text);
  const defs = [], notes = new Map();
  let at = 0;
  const starts = lines.map(l => { const s = at; at += l.length + 1; return s; });
  for (let i = 0; i < lines.length; i++) {
    if (fenced[i]) continue;
    const m = /^( {0,3})(\[\^([^\]\s]+)\]:)[ \t]?(.*)$/.exec(lines[i]);
    if (!m) continue;
    const start = starts[i] + m[1].length, body = [m[4]];
    let last = i;
    while (last + 1 < lines.length) {
      const next = lines[last + 1];
      if (/^(?: {4}|\t)/.test(next)) { body.push(next.replace(/^(?: {4}|\t)/, '')); last++; continue; }
      if (!next.trim() && last + 2 < lines.length && /^(?: {4}|\t)/.test(lines[last + 2])) { body.push(''); last++; continue; }
      break;
    }
    const d = { start, end: start + m[2].length, label: m[3], n: null, note: body.join('\n'), uses: 0, first: !notes.has(m[3]),
      block: [starts[i], starts[last] + lines[last].length] };
    if (d.first) notes.set(d.label, d);
    defs.push(d);
    i = last;
  }
  // Where a [^x] is only text: link addresses, autolinks, and bare web addresses.
  const skip = [];
  for (const re of [/\]\((?:[^()\s]|\([^()\s]*\))*(?:\s+(?:"[^"]*"|'[^']*'))?\s*\)/g, /<[A-Za-z][A-Za-z0-9+.-]{1,31}:[^\s<>]*>/g, /\b(?:https?:\/\/|www\.)[^\s<]*/g]) {
    for (const m of text.matchAll(re)) skip.push([m.index, m.index + m[0].length]);
  }
  const markers = new Set(defs.map(d => d.start));
  const refs = [];
  for (const m of text.matchAll(/\[\^([^\]\s]+)\]/g)) {
    const s = m.index, e = s + m[0].length;
    if (markers.has(s) || !notes.has(m[1]) || inCode(s)) continue;
    let bs = 0; while (s - bs - 1 >= 0 && text[s - bs - 1] === '\\') bs++;
    if (bs % 2 || skip.some(([a, z]) => s >= a && e <= z)) continue;
    refs.push({ start: s, end: e, label: m[1], n: null, note: notes.get(m[1]).note, in: defs.find(d => s >= d.block[0] && s < d.block[1]) || null });
  }
  // The order the preview draws them in: the text's references first, then each drawn note's own, as it is drawn.
  const order = [];
  for (const r of refs) if (!r.in && !order.includes(r.label)) order.push(r.label);
  for (let k = 0; k < order.length; k++) {
    for (const r of refs) if (r.in === notes.get(order[k]) && !order.includes(r.label)) order.push(r.label);
  }
  const number = label => { const k = order.indexOf(label); return k < 0 ? null : k + 1; };
  for (const r of refs) { r.n = number(r.label); notes.get(r.label).uses++; }
  return {
    refs: refs.map(({ in: _, ...r }) => r),
    defs: defs.map(({ block: _, ...d }) => ({ ...d, n: d.first ? number(d.label) : null, uses: d.first ? d.uses : 0 }))
  };
}

/**
 * Tidy view's footnote chips (tidy.js): each reference `[^label]` as the number the reader sees, its title the note's
 * first words; each definition's marker `[^label]:` as its number (the note after it stays text, to edit in place). A
 * definition's chip is `fixed`: it can't be dragged (its note would be left behind). Nothing in the text changes.
 * @returns {Array<{from: number, to: number, kind: 'footnote'|'footnote-def', text: string, title: string, label: string, fixed?: boolean}>}
 */
export function footnoteChips(markdown) {
  const { refs, defs } = findFootnotes(markdown), out = [];
  const hint = note => {
    const words = String(note).replace(/\[\^[^\]\s]+\]/g, '').replace(/[*_`~]+/g, '').replace(/\s+/g, ' ').trim().split(' ');
    return words.length > 8 ? words.slice(0, 8).join(' ') + '…' : words.join(' ');
  };
  const quoted = note => (hint(note) ? `: “${hint(note)}”` : ' (empty)');
  for (const r of refs) {
    const name = r.n ? `Footnote ${r.n}` : `Footnote [^${r.label}]`;
    out.push({ from: r.start, to: r.end, kind: 'footnote', label: r.label, text: r.n ? String(r.n) : r.label,
      explain: explainFootnote({ n: r.n, label: r.label, note: r.note }),
      title: `${name}${quoted(r.note)}. Click, or press Enter just before it, to go to the note.` });
  }
  for (const d of defs) {
    const title = !d.first ? `A second note labelled [^${d.label}]: readers see only the first. Click, or press Enter just before it, to go to the first.`
      : !d.uses ? `The note [^${d.label}], not used in the text, so readers won’t see it. Its text follows.`
        : `The note for footnote ${d.n}, used ${d.uses === 1 ? 'once' : d.uses + ' times'}; its text follows. Click, or press Enter just before it, to go to where it’s used.`;
    out.push({ from: d.start, to: d.end, kind: 'footnote-def', label: d.label, fixed: true,
      explain: explainFootnote({ definition: true, n: d.n, label: d.label, first: d.first, uses: d.uses }),
      text: d.first && d.n ? String(d.n) : d.first ? 'not used' : 'repeat', title });
  }
  return out.sort((a, b) => a.from - b.from);
}

/** Underlined words: "++" with no space just inside, to the next "++" not followed by "+". */
export const UNDERLINE = /^\+\+(?=[^\s+])((?:\\.|[^\\])+?)(?<![\s\\])\+\+(?!\+)/;

/** The marked extension. `marked` is the instance it's used with (notes are drawn with it). */
export function markdownExtras(marked) {
  let notes = new Map(), order = [], uses = new Map(), ids = new Map(), taken = new Set(), depth = 0;
  // Superscript and subscript: no unescaped space inside, as Pandoc has it; "\ " is a space.
  const script = (name, mark, tag) => ({
    name, level: 'inline',
    start: src => { const i = src.indexOf(mark); return i < 0 ? undefined : i; },
    tokenizer(src) {
      const re = mark === '^' ? /^\^((?:\\.|[^\s^\\])+)\^/ : /^~((?:\\.|[^\s~\\])+)~(?!~)/;
      const m = re.exec(src);
      if (!m || (mark === '~' && src[1] === '~')) return undefined;
      const text = m[1].replace(/\\ /g, ' ');
      return { type: name, raw: m[0], text, tokens: this.lexer.inlineTokens(text) };
    },
    renderer(t) { return `<${tag}>${this.parser.parseInline(t.tokens)}</${tag}>`; }
  });
  // Underlining: ++words++. Not after a letter or digit (C++), not "+++", nothing but a space or "+" just inside.
  const underline = {
    name: 'underline', level: 'inline',
    start: src => { const m = /(^|[^\w+\\])\+\+(?=[^\s+])/.exec(src); return m ? m.index + m[1].length : undefined; },
    tokenizer(src, tokens) {
      const prev = tokens?.length ? String(tokens[tokens.length - 1].raw || '').slice(-1) : '';
      if (/[\w+\\]/.test(prev)) return undefined;
      const m = UNDERLINE.exec(src);
      if (!m) return undefined;
      return { type: 'underline', raw: m[0], text: m[1], tokens: this.lexer.inlineTokens(m[1]) };
    },
    renderer(t) { return `<u>${this.parser.parseInline(t.tokens)}</u>`; }
  };
  return {
    extensions: [
      {
        name: 'footnoteRef', level: 'inline',
        start: src => { const i = src.indexOf('[^'); return i < 0 ? undefined : i; },
        tokenizer(src) {
          const m = /^\[\^([^\]\s]+)\]/.exec(src);
          if (!m || !notes.has(m[1])) return undefined;   // no such note: left as written
          return { type: 'footnoteRef', raw: m[0], label: m[1] };
        },
        renderer(t) {
          if (!order.includes(t.label)) { order.push(t.label); ids.set(t.label, uniqueId(t.label, taken)); }
          const n = order.indexOf(t.label) + 1, k = (uses.get(t.label) || 0) + 1, note = ids.get(t.label);
          uses.set(t.label, k);
          return `<sup id="fnref${k > 1 ? k : ''}:${note}"><a class="footnote-ref" href="#fn:${note}">${n}</a></sup>`;
        }
      },
      script('superscript', '^', 'sup'),
      script('subscript', '~', 'sub'),
      underline
    ],
    hooks: {
      preprocess(markdown) {
        if (depth) return markdown;
        const lifted = liftFootnotes(markdown);
        notes = lifted.notes; order = []; uses = new Map(); ids = new Map(); taken = new Set();
        return lifted.body;
      },
      postprocess(html) {
        if (depth || !order.length) return html;
        depth++;
        try {
          const items = [];
          for (let i = 0; i < order.length; i++) {   // a note can refer to another: the list may grow as it's drawn
            const label = order[i], id = ids.get(label), n = uses.get(label) || 1;
            let body = marked.parse(notes.get(label) || '').trim();
            const back = Array.from({ length: n }, (_, k) =>
              `<a class="footnote-backref" href="#fnref${k ? k + 1 : ''}:${id}" title="Back to the text">&#8617;</a>`).join(' ');
            body = /<\/p>$/.test(body) ? body.replace(/<\/p>$/, `&#160;${back}</p>`) : `${body}<p>${back}</p>`;
            items.push(`<li id="fn:${id}">${body}</li>`);
          }
          return html + `\n<div class="footnote">\n<hr>\n<ol>\n${items.join('\n')}\n</ol>\n</div>\n`;
        } finally { depth--; }
      }
    }
  };
}

