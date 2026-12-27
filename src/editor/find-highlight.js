// draft.inator: what Find found, shown where you can see it (Randal, 24 Dec 2026: "it said it found hits, and I
// couldn't tell what was highlighted"). Every match gets a strong background, and the current one a stronger, outlined
// style, scrolled into view:
//   - the plain text box: a layer drawn behind the text (the box's own background moves to the layer, so the words
//     stay crisp on top), the same size, font, and wrapping as the box, scrolled with it;
//   - Tidy view: CodeMirror marks (tidy.js, findMarks);
//   - the preview: the CSS Custom Highlight API, where the browser has it (nothing is added to the page's HTML).
// Colours are the --di-hit-* variables (editor.css), light and dark. Plain browser JavaScript; no inline handlers.

/**
 * The layer behind a plain <textarea>.
 * @param {HTMLTextAreaElement} box
 */
export function textareaHighlighter(box) {
  const layer = document.createElement('div');
  layer.className = 'di-find-layer';
  layer.setAttribute('aria-hidden', 'true');
  const inner = document.createElement('div');
  inner.className = 'di-find-layer-text';
  layer.append(inner);
  let on = false, last = null;
  const COPY = ['fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'lineHeight', 'letterSpacing', 'wordSpacing', 'tabSize', 'textIndent', 'textTransform',
    'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'whiteSpace', 'overflowWrap', 'wordBreak', 'direction'];
  function fit() {
    if (!on) return;
    const cs = getComputedStyle(box);
    for (const k of COPY) layer.style[k] = cs[k];
    layer.style.whiteSpace = 'pre-wrap';
    layer.style.overflowWrap = cs.overflowWrap === 'normal' ? 'break-word' : cs.overflowWrap;
    const bl = parseFloat(cs.borderLeftWidth) || 0, bt = parseFloat(cs.borderTopWidth) || 0;
    layer.style.left = box.offsetLeft + bl + 'px';
    layer.style.top = box.offsetTop + bt + 'px';
    layer.style.width = box.clientWidth + 'px';
    layer.style.height = box.clientHeight + 'px';
    if (!box.classList.contains('di-find-see-through')) layer.style.backgroundColor = cs.backgroundColor;
    layer.scrollTop = box.scrollTop;
    layer.scrollLeft = box.scrollLeft;
  }
  const sync = () => { if (on) { layer.scrollTop = box.scrollTop; layer.scrollLeft = box.scrollLeft; } };
  box.addEventListener('scroll', sync);
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => fit()) : null;
  function draw({ text, matches, current = -1, all = true }) {
    const frag = document.createDocumentFragment();
    let at = 0;
    matches.forEach((m, i) => {
      if (!all && i !== current) return;
      if (m.start < at) return;
      if (m.start > at) frag.append(text.slice(at, m.start));
      const mark = document.createElement('mark');
      mark.className = i === current ? 'di-find-hit di-find-current' : 'di-find-hit';
      mark.textContent = text.slice(m.start, m.end);
      frag.append(mark);
      at = m.end;
    });
    frag.append(text.slice(at) + '\n');   // a last empty line still takes its height, as in the box
    inner.replaceChildren(frag);
  }
  return {
    element: layer,
    /** Show the matches (all, or only the current one), behind the box's text. */
    set(p) {
      if (!layer.isConnected) box.before(layer);
      if (!on) { on = true; fit(); box.classList.add('di-find-see-through'); ro?.observe(box); }
      last = p;
      draw(p);
      sync();
    },
    /** Scroll the box so the current match is in the middle of it (without moving focus). */
    reveal() {
      const cur = inner.querySelector('.di-find-current');
      if (!cur) return;
      const top = cur.offsetTop, h = box.clientHeight;
      if (top < box.scrollTop + 8 || top + cur.offsetHeight > box.scrollTop + h - 8) box.scrollTop = Math.max(0, top - h / 2);
      sync();
    },
    refit() { fit(); if (last) draw(last); },
    clear() {
      if (!on) return;
      on = false; last = null;
      ro?.disconnect();
      box.classList.remove('di-find-see-through');
      inner.replaceChildren();
      layer.remove();
    }
  };
}

/**
 * Matches in the preview, by the CSS Custom Highlight API (Chrome, Edge, Safari 17.2+, Firefox 140+); where the
 * browser hasn't it, nothing. The same pattern is run on the preview's words, a text node at a time (so a match across
 * a link or an emphasis isn't marked, nor one in a citation's or a figure's markers, which the preview draws as their
 * output).
 * @param {HTMLElement} root  The preview.
 */
export function previewHighlighter(root) {
  const ok = typeof CSS !== 'undefined' && CSS.highlights && typeof Highlight === 'function';
  return {
    supported: !!ok,
    /** Mark every match of `re` (a RegExp with g) in the preview; returns how many. */
    set(re) {
      if (!ok) return 0;
      const ranges = [];
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
        acceptNode: n => (n.parentElement?.closest('script, style, .di-sr, [aria-hidden="true"] svg, .katex-mathml') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT)
      });
      const r = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
      for (let n; (n = walker.nextNode()) && ranges.length < 5000;) {
        const s = n.nodeValue;
        r.lastIndex = 0;
        for (let m; (m = r.exec(s));) {
          if (!m[0]) { r.lastIndex++; continue; }
          const range = new Range();
          range.setStart(n, m.index); range.setEnd(n, m.index + m[0].length);
          ranges.push(range);
        }
      }
      CSS.highlights.set('di-find', new Highlight(...ranges));
      return ranges.length;
    },
    clear() { if (ok) CSS.highlights.delete('di-find'); }
  };
}
