// draft.inator: Google Docs' HTML to Markdown, for paste and for a host's Drive import. Two kinds of HTML come from
// Google Docs, and both are read here:
//
//   - The clipboard (copy in a Google Doc, paste in draft): one wrapper, <b style="font-weight:normal"
//     id="docs-internal-guid-…">, that is not bold; every run a <span> whose style says what it is (font-weight:700,
//     font-style:italic, text-decoration:line-through, vertical-align:super); lists as <ul>/<ol> with aria-level on
//     each <li> (a nested list is often a sibling of its parent item, not inside it); tables in a <div>; pictures at
//     Google's own addresses (lh*.googleusercontent.com), which stop working, with no alt text.
//   - Drive's export (files.export as text/html, a host's import): a <style> of classes (.c3{font-weight:700}), lists
//     as <ul class="lst-kix_…-1"> (the level after the dash), links through https://www.google.com/url?q=…, footnotes
//     as [1] links to #ftnt1 with their text at the end, comments as [a] links to #cmnt1.
//
// The result is plain Markdown: headings, paragraphs, emphasis (bold, italic, underline as ++…++, strikethrough, superscript, subscript),
// links, lists (nested, numbered), tables (merged cells written once, the cells they covered empty), horizontal rules,
// footnotes, and pictures as {figure …} lines that a person still has to give alt text and a copy kept by the site.
// Anything else is text. Pure: a small HTML reader of its own (no DOM, nothing run or fetched), so Node and the
// browser read it alike, and nothing pasted is ever put into a page as HTML.

const VOID = new Set(['br', 'hr', 'img', 'meta', 'col', 'input', 'link', 'wbr', 'area', 'base', 'source', 'param', 'embed']);
const SKIP = new Set(['script', 'title', 'noscript', 'template', 'svg', 'math', 'object', 'iframe']);
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', hellip: '…', bull: '•', middot: '·', copy: '©', reg: '®', trade: '™', deg: '°', times: '×', shy: '' };
const decode = s => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => (e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e.toLowerCase()] ?? m));

/**
 * Read HTML into a small tree: { tag, attrs, children } for elements, { text } for text. Forgiving as browsers are
 * where Google's HTML needs it (void elements, a stray end tag, unclosed elements at the end); <style> text is kept
 * (Drive's export puts its classes there), scripts and the like are dropped with their contents.
 * @param {string} html
 */
export function readHTML(html) {
  const root = { tag: '#root', attrs: {}, children: [] }, stack = [root];
  const re = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<![^>]*>|<\?[^>]*>|<(\/?)([a-zA-Z][\w:-]*)((?:\s+[^\s=/>]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>|([^<]+|<)/g;
  let skip = null;
  for (const m of String(html ?? '').matchAll(re)) {
    const top = stack[stack.length - 1];
    if (skip) { if (m[1] && m[2] && m[2].toLowerCase() === skip) skip = null; continue; }
    if (m[5] !== undefined) { top.children.push({ text: decode(m[5]) }); continue; }
    if (!m[2]) continue;
    const tag = m[2].toLowerCase();
    if (m[1]) {
      const at = stack.map(n => n.tag).lastIndexOf(tag);
      if (at > 0) stack.length = at;
      continue;
    }
    if (SKIP.has(tag)) { if (!m[4]) skip = tag; continue; }
    const attrs = {};
    for (const a of (m[3] || '').matchAll(/([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) attrs[a[1].toLowerCase()] = decode(a[2] ?? a[3] ?? a[4] ?? '');
    // A new <p>, <li>, row, or cell closes an open one of its kind, as browsers do (never past its container).
    const closes = { p: ['p'], li: ['li'], tr: ['tr'], td: ['td', 'th'], th: ['td', 'th'] }[tag];
    const stops = { p: ['div', 'li', 'td', 'th', 'blockquote', 'body', 'ul', 'ol', 'table'], li: ['ul', 'ol'], tr: ['table', 'tbody', 'thead', 'tfoot'], td: ['tr', 'table'], th: ['tr', 'table'] }[tag];
    if (closes) for (let i = stack.length - 1; i > 0; i--) { if (closes.includes(stack[i].tag)) { stack.length = i; break; } if (stops.includes(stack[i].tag)) break; }
    const el = { tag, attrs, children: [] };
    stack[stack.length - 1].children.push(el);
    if (!VOID.has(tag) && !m[4]) stack.push(el);
  }
  return root;
}

const textOf = n => (n.text != null ? n.text : (n.children || []).map(textOf).join(''));
const all = (n, pred, out = []) => { for (const c of n.children || []) { if (c.tag && pred(c)) out.push(c); all(c, pred, out); } return out; };

/** Whether HTML came from Google Docs (its clipboard's docs-internal-guid, or Drive's export), not Sheets or a page. */
export function isGoogleDocsHTML(html) {
  const s = String(html ?? '');
  if (/google-sheets-html-origin/.test(s)) return false;
  return /id=["']?docs-internal-guid-/.test(s) || (/class=["'][^"']*\bdoc-content\b/.test(s) && /\.c\d+\s*\{/.test(s));
}

// Drive's export: .c3{font-weight:700;…} → { c3: 'font-weight:700;…' }.
function classStyles(tree) {
  const css = all(tree, n => n.tag === 'style').map(textOf).join('\n'), out = {};
  for (const m of css.matchAll(/((?:\.[\w-]+\s*,?\s*)+)\{([^}]*)\}/g)) for (const c of m[1].split(',')) { const k = c.trim().replace(/^\./, ''); if (/^[\w-]+$/.test(k)) out[k] = (out[k] || '') + ';' + m[2]; }
  return out;
}
const decl = (style, prop) => { let v = null; for (const m of String(style || '').matchAll(/(?:^|;)\s*([\w-]+)\s*:\s*([^;]*)/g)) if (m[1].toLowerCase() === prop) v = m[2].trim().toLowerCase(); return v; };
const escapeMd = s => s.replace(/([\\*_`$[\]^~])/g, '\\$1').replace(/(^|[^\w+\\])\+\+(?=[^\s+])/g, '$1\\+\\+');   // "++" that could open underlining
const script = (mark, core) => mark + core.replace(/ /g, '\\ ') + mark;
const quote = v => '"' + String(v).replace(/["\\{}]/g, '\\$&') + '"';
const plural = (n, one, many) => (n === 1 ? one : many);
// Drive wraps every link: https://www.google.com/url?q=https://example.org/&sa=D&… → https://example.org/
function unwrapLink(href) {
  try {
    const u = new URL(href);
    if (/(^|\.)google\.com$/.test(u.hostname) && u.pathname === '/url' && u.searchParams.get('q')) return u.searchParams.get('q');
  } catch { /* not a full address: as it is */ }
  return href;
}
const href = u => String(u).trim().replace(/ /g, '%20').replace(/\(/g, '%28').replace(/\)/g, '%29');
const safeHref = u => /^(https?:|mailto:|#)/i.test(String(u).trim());

/**
 * Markdown from Google Docs' HTML (the clipboard's or Drive's export).
 * @param {string} html
 * @returns {{ markdown: string, images: Array<{ src: string, alt: string }>, comments: string[], notes: string[],
 *   review: string[] }}  `images`: the pictures, written as figures that still need alt text (and a copy, since
 *   Google's addresses stop working); `comments`: Drive's exported comment texts, listed rather than put in the text;
 *   `notes`: what couldn't be carried; `review`: what a person should check.
 */
export function googleDocsToMarkdown(html) {
  const tree = readHTML(html);
  const classes = classStyles(tree);
  const images = [], comments = [], notes = [], review = [];
  const footnotes = new Map();   // Drive's #ftnt3 → its number here
  let unsafeLinks = 0, merged = 0;
  const styleOf = n => [n.attrs.class ? n.attrs.class.split(/\s+/).map(c => classes[c] || '').join(';') : '', n.attrs.style || ''].join(';');

  // ---------- Inline: runs with their emphasis ----------
  function inline(nodes, state = { b: false, i: false, s: false, sc: '' }) {
    const pieces = [];
    const walk = (n, st) => {
      if (n.text != null) { const t = n.text.replace(/[\r\n]+/g, ' ').replace(/\u00a0/g, ' '); if (t) pieces.push({ t, ...st, u: !!st.u && !st.a }); return; }
      const tag = n.tag;
      if (tag === 'br') { pieces.push({ raw: '\n' }); return; }
      if (tag === 'img') return;   // pictures are blocks of their own (below)
      if (tag === 'style') return;
      const css = styleOf(n), s2 = { ...st };
      if (tag === 'b' || tag === 'strong') s2.b = true;
      if (tag === 'i' || tag === 'em') s2.i = true;
      if (tag === 's' || tag === 'strike' || tag === 'del') s2.s = true;
      if (tag === 'u' || tag === 'ins') s2.u = true;
      if (tag === 'sup') s2.sc = '^';
      if (tag === 'sub') s2.sc = '~';
      const fw = decl(css, 'font-weight');
      if (fw) s2.b = fw === 'bold' || fw === 'bolder' || (+fw >= 600);
      const fs = decl(css, 'font-style');
      if (fs) s2.i = fs === 'italic' || fs === 'oblique';
      const td = decl(css, 'text-decoration') || decl(css, 'text-decoration-line');
      if (td) { s2.s = /line-through/.test(td); s2.u = /underline/.test(td); }
      const va = decl(css, 'vertical-align');
      if (va) s2.sc = va === 'super' ? '^' : va === 'sub' ? '~' : '';
      if (tag === 'a') {
        const h = n.attrs.href || '', id = n.attrs.id || '';
        // Drive's footnote and comment references: [1] → #ftnt1, [a] → #cmnt1.
        if (/^#ftnt\d+$/.test(h)) { const k = h.slice(1); if (!footnotes.has(k)) footnotes.set(k, footnotes.size + 1); pieces.push({ raw: `[^${footnotes.get(k)}]` }); return; }
        if (/^#cmnt\d+$/.test(h) || /^(cmnt|ftnt)\d+$/.test(id)) return;   // a comment's mark; a note's own number
        if (h && !/^#/.test(h)) {
          const url = unwrapLink(h);
          if (!safeHref(url)) { unsafeLinks++; for (const c of n.children) walk(c, s2); return; }
          const at = pieces.push({ raw: '[' }) - 1;
          for (const c of n.children) walk(c, { ...s2, a: true });   // Google underlines links by hand: not underlining
          if (pieces.slice(at + 1).some(x => x.t && x.t.trim())) pieces.push({ raw: `](${href(url)})` }); else pieces.splice(at, 1);
          return;
        }
      }
      for (const c of n.children) walk(c, s2);
    };
    for (const n of nodes) walk(n, state);
    const merged = [];
    for (const x of pieces) {
      const last = merged[merged.length - 1];
      if (last && !x.raw && !last.raw && last.b === x.b && last.i === x.i && last.s === x.s && last.sc === x.sc && last.u === x.u) last.t += x.t; else merged.push({ ...x });
    }
    return merged.map(x => {
      if (x.raw) return x.raw;
      const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(x.t), core = escapeMd(m[2]);
      if (!core) return x.t;
      const mark = x.b && x.i ? '***' : x.b ? '**' : x.i ? '*' : '', strike = x.s ? '~~' : '';
      const u = x.u ? '++' : '';
      return m[1] + u + strike + mark + (x.sc ? script(x.sc, core) : core) + mark + strike + u + m[3];
    }).join('').replace(/[ \t]+\n/g, '\n').replace(/\n[ \t]+/g, '\n').replace(/^\s+|\s+$/g, '');
  }

  // ---------- Blocks ----------
  const blocks = [];   // { md, list? }
  const BLOCK = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'li', 'table', 'hr', 'div', 'blockquote', 'img', 'body', 'html', 'b', 'span', 'section', 'article', 'pre']);
  const hasBlock = n => (n.children || []).some(c => c.tag && (BLOCK.has(c.tag) && c.tag !== 'span' && c.tag !== 'b' ? true : (c.tag === 'b' || c.tag === 'span') && hasBlock(c)));
  const figuresIn = n => all(n, c => c.tag === 'img');
  function figure(img) {
    const src = img.attrs.src || '', alt = (img.attrs.alt || img.attrs.title || '').replace(/\s+/g, ' ').trim();
    if (!src || /^javascript:/i.test(src)) return;
    images.push({ src, alt });
    const path = /[\s"|{}\\;:]/.test(src) ? quote(src) : src;
    blocks.push({ md: `{figure ${path}${alt ? ` | alt:${quote(alt)}` : ''}}` });
  }
  // A list: every <li> in it, with its level (Google's aria-level, Drive's lst-kix_…-N class, or how deep it sits).
  function list(n) {
    const out = [];
    const walk = (node, depth, ordered, start) => {
      for (const c of node.children || []) {
        if (!c.tag) continue;
        if (c.tag === 'ul' || c.tag === 'ol') {
          const lv = /lst-kix_[\w]+-(\d+)/.exec(c.attrs.class || '');
          walk(c, lv ? +lv[1] : depth + 1, c.tag === 'ol' || /decimal|alpha|roman/.test(decl(styleOf(c), 'list-style-type') || ''), c.attrs.start ? +c.attrs.start : null);
          continue;
        }
        if (c.tag === 'li') {
          const lt = decl(styleOf(c), 'list-style-type');
          const level = c.attrs['aria-level'] ? +c.attrs['aria-level'] - 1 : Math.max(0, depth);
          const isOrdered = lt ? /decimal|alpha|roman|numeric/.test(lt) : ordered;
          const nested = (c.children || []).filter(x => x.tag === 'ul' || x.tag === 'ol');
          const own = (c.children || []).filter(x => !nested.includes(x));
          out.push({ level, ordered: isOrdered, start, text: inline(own), images: figuresIn({ children: own }) });
          start = null;
          for (const x of nested) walk({ children: [x] }, level, isOrdered, null);
        }
      }
    };
    walk({ children: [n] }, -1, n.tag === 'ol', n.attrs.start ? +n.attrs.start : null);
    return out;
  }
  let counters = [], indents = [0];
  function listItems(items) {
    counters = []; indents = [0];
    let first = true;
    for (const it of items) {
      const level = Math.min(8, it.level);
      let marker = '-';
      if (it.ordered) {
        if (it.start != null) counters[level] = it.start - 1;
        counters[level] = (counters[level] || 0) + 1;
        marker = counters[level] + '.';
      } else counters[level] = 0;
      counters.length = level + 1;
      for (let l = 1; l <= level; l++) if (indents[l] == null) indents[l] = indents[l - 1] + 2;
      const pad = indents[level];
      indents[level + 1] = pad + marker.length + 1; indents.length = level + 2;
      blocks.push({ md: ' '.repeat(pad) + marker + ' ' + it.text.replace(/\n/g, '\n' + ' '.repeat(indents[level + 1])), list: true, listStart: first });
      first = false;
      for (const img of it.images) figure(img);
    }
  }
  function table(t) {
    const rows = all(t, n => n.tag === 'tr');
    const grid = [], spans = [];   // spans[col] = rows still covered by a rowspan
    rows.forEach((tr, ri) => {
      const row = [];
      let col = 0;
      const cells = (tr.children || []).filter(c => c.tag === 'td' || c.tag === 'th');
      const fill = () => { while (spans[col] > 0) { row.push(''); spans[col]--; col++; } };
      for (const c of cells) {
        fill();
        const cs = Math.max(1, +c.attrs.colspan || 1), rs = Math.max(1, +c.attrs.rowspan || 1);
        if (cs > 1 || rs > 1) merged++;
        const text = (c.children || []).some(x => x.tag === 'p' || x.tag === 'ul' || x.tag === 'ol')
          ? all(c, x => x.tag === 'p' || x.tag === 'li').filter(x => !all(x, y => y.tag === 'p').length).map(x => inline(x.children)).filter(Boolean).join(' ')
          : inline(c.children);
        row.push(text.replace(/\n/g, ' ').replace(/\|/g, '\\|'));
        for (let k = 0; k < cs; k++) { if (rs > 1) spans[col + k] = rs - 1; if (k) row.push(''); }
        col += cs;
      }
      fill();
      if (row.length) grid.push(row);
    });
    if (!grid.length) return;
    const width = Math.max(...grid.map(r => r.length));
    const line = r => '| ' + [...r, ...Array(width - r.length).fill('')].map(c => c || ' ').join(' | ') + ' |';
    blocks.push({ md: [line(grid[0]), '|' + Array(width).fill(' --- ').join('|') + '|', ...grid.slice(1).map(line)].join('\n') });
    for (const img of figuresIn(t)) figure(img);
  }
  function block(n) {
    if (n.text != null) { const t = n.text.trim(); if (t) blocks.push({ md: escapeMd(t) }); return; }
    const tag = n.tag;
    if (tag === 'style' || tag === 'head' || tag === 'meta') return;
    if (tag !== 'ul' && tag !== 'ol') { counters = []; indents = [0]; }
    const h = /^h([1-6])$/.exec(tag);
    if (h) { const t = inline(n.children).replace(/^\*+|\*+$/g, '').replace(/\n/g, ' '); if (t) blocks.push({ md: '#'.repeat(+h[1]) + ' ' + t }); for (const img of figuresIn(n)) figure(img); return; }
    if (tag === 'p') {
      const cls = n.attrs.class || '';
      // Drive's footnote text: <p><a id="ftnt1" href="#ftnt_ref1">[1]</a> The note.</p>; a comment's: #cmnt_ref1.
      const first = all(n, c => c.tag === 'a')[0];
      if (first && /^ftnt\d+$/.test(first.attrs.id || '')) {
        const k = first.attrs.id, num = footnotes.get(k) || (footnotes.set(k, footnotes.size + 1), footnotes.get(k));
        const t = inline(n.children);
        blocks.push({ md: `[^${num}]: ${t}`, note: true });
        return;
      }
      if (first && /^cmnt\d+$/.test(first.attrs.id || '')) { comments.push(textOf(n).replace(/^\[[a-z]+\]\s*/i, '').trim()); return; }
      const t = inline(n.children);
      if (/\btitle\b/.test(cls) && t) blocks.push({ md: '# ' + t.replace(/^\*+|\*+$/g, '') });
      else if (/\bsubtitle\b/.test(cls) && t) blocks.push({ md: '*' + t.replace(/^\*+|\*+$/g, '') + '*' });
      else if (t) blocks.push({ md: t });
      for (const img of figuresIn(n)) figure(img);
      return;
    }
    if (tag === 'ul' || tag === 'ol') { listItems(list(n)); return; }
    if (tag === 'table') { counters = []; table(n); return; }
    if (tag === 'hr') { blocks.push({ md: '---' }); return; }
    if (tag === 'img') { figure(n); return; }
    if (tag === 'blockquote') { const t = inline(n.children); if (t) blocks.push({ md: '> ' + t.replace(/\n/g, '\n> ') }); return; }
    if (tag === 'pre') { blocks.push({ md: '```\n' + textOf(n).replace(/\n$/, '') + '\n```' }); return; }
    if (tag === 'br') return;   // Google's empty lines between blocks
    // Containers (Google's <b> wrapper, <div>s, <span>s holding blocks): their blocks in order; loose inline text
    // between blocks, a paragraph.
    if (hasBlock(n) || ['div', 'body', 'html', 'section', 'article', '#root'].includes(tag)) {
      let run = [];
      const flushRun = () => { const t = inline(run); if (t) blocks.push({ md: t }); run = []; };
      for (const c of n.children || []) {
        const isBlock = c.tag && (BLOCK.has(c.tag) && !['b', 'span'].includes(c.tag) || ((c.tag === 'b' || c.tag === 'span') && hasBlock(c)));
        if (isBlock) { flushRun(); block(c); } else if (c.tag === 'br') flushRun(); else run.push(c);
      }
      flushRun();
      return;
    }
    const t = inline([n]);
    if (t) blocks.push({ md: t });
  }
  block(tree);

  // Footnote texts go last, in their numbers' order.
  const body = blocks.filter(b => !b.note), notesAtEnd = blocks.filter(b => b.note).sort((a, b) => parseInt(a.md.slice(2)) - parseInt(b.md.slice(2)));
  const out = [...body, ...notesAtEnd];
  const markdown = out.reduce((s, b, i) => s + (i ? (b.list && !b.listStart && out[i - 1].list ? '\n' : '\n\n') : '') + b.md, '');
  const noAlt = images.filter(x => !x.alt).length, google = images.filter(x => /googleusercontent\.com|docs\.google\.com/.test(x.src)).length;
  if (images.length) review.push(`${images.length} picture${plural(images.length, '', 's')} came in as figure${plural(images.length, '', 's')}${noAlt ? `, ${noAlt} without alt text: describe ${plural(noAlt, 'it', 'them')} with Figure` : ''}`);
  if (google) review.push(`${google} picture${plural(google, ' is', 's are')} at Google's address, which stops working: keep a copy with Figure (upload it)`);
  if (merged) review.push(`${merged} merged table cell${plural(merged, '', 's')}: each written once, the cells it covered left empty`);
  if (comments.length) review.push(`${comments.length} comment${plural(comments.length, '', 's')} from the document, not put in the text`);
  if (unsafeLinks) notes.push(`${unsafeLinks} link${plural(unsafeLinks, '', 's')} that weren't web or mail addresses (kept as text)`);
  return { markdown: markdown ? markdown + '\n' : '', images, comments, notes, review };
}
