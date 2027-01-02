// draft.inator: Tidy view. The text pane drawn by CodeMirror 6 (vendor/codemirror), with citations, figures, and
// math shown as compact chips: (Bell 1992), "Figure: A red mask", the equation drawn, a footnote's number. The text itself never
// changes: a chip is only how a stretch of text is shown, so the round-trip rule is untouched. Clicking a chip (or
// Enter on it) opens its form; "Show markers" in the View menu shows the text as written.
//
// tidySource() returns an object that behaves like the <textarea> it replaces (value, selectionStart,
// setSelectionRange, setRangeText, focus, scrollTop, addEventListener, …), so editor.js uses either the same way.
//
// A chip can be dragged (mouse, pen, or a long press on a touch screen) or moved with Alt+Shift+Arrow: its text moves
// byte for byte (chip-move.js), with a drop marker showing where it will land, as one Undo step.
// Plain browser JavaScript; CodeMirror is passed in by the host (its module), never imported here.

import { moveChip, inlineTarget, lineTarget, stepChip, isLineChip } from './chip-move.js';

/**
 * @param {object} cm  The vendored CodeMirror module (vendor/codemirror/codemirror.mjs).
 * @param {object} options
 * @param {string} options.label  The text pane's accessible name.
 * @param {(text: string) => Array<{from: number, to: number, kind: string, text?: string, html?: string, title: string, block?: boolean, fixed?: boolean}>} options.chips
 *   The stretches to show as chips, found in the whole text (non-overlapping, sorted). With `block`, a stretch of whole
 *   lines is shown as a card on lines of its own (a table, a figure) instead of a chip in the line; its `html` is the
 *   card's insides, hidden from screen readers, who hear its `title`. A `fixed` chip opens but can't be moved (a
 *   footnote's "[^1]:", whose note would be left behind). A link's two chips each name the other's stretch as `pair`:
 *   the words between are underlined, neither is deleted without the other, and neither shows while the cursor is
 *   inside one being typed. A `quiet` chip (a link's "[") isn't opened, and Enter, Backspace, and Delete pass over it.
 * @param {(from: number) => void} options.open  A chip was chosen (clicked, or Enter just before it): open its form.
 * @param {boolean} [options.tidy=true]  Start tidy (chips), or showing the markers.
 * @param {(text: string, tidy: boolean) => Array<{from: number, to: number, class: string, title?: string}>} [options.marks]
 *   Stretches to underline or tint (commented words; with chips off, no-break spaces and the like), shown whether or
 *   not chips are (`tidy` says which); they may overlap, and stay editable text.
 * @param {(message: string) => void} [options.announce]  Say something to a screen reader (a chip moved, or couldn't).
 * @param {boolean} [options.spellcheck=true]  Ask the browser to check spelling (and, on phones, to correct and
 *   capitalize); setSpellcheck() changes it later.
 * @param {(text: string, from: number, to: number, typed: string) => string|null} [options.typed]  With chips on, what
 *   typing a quote mark or a backslash writes (an inline access passage's wording escapes it); null: as typed.
 */
/** How long the pointer rests on a chip (or the cursor before it) before its tooltip shows, in milliseconds. */
export const TIP_DELAY = 450;

export function tidySource(cm, { label, chips, open, tidy = true, announce = () => {}, marks = null, spellcheck = true, typed = null }) {
  const { EditorState, EditorView, StateField, StateEffect, Decoration, WidgetType, Compartment, keymap, history,
    historyKeymap, defaultKeymap, Prec, drawSelection } = cm;
  const listeners = {};
  const fire = (type, e = new Event(type)) => (listeners[type] || []).forEach(fn => fn(e));
  let quiet = false;   // setting .value (loading a file) isn't the writer typing: no 'input'
  // Spelling, autocorrect, and autocapitalize on the editable part: a compartment, so they change without a new view
  // (and so they stay as set when Tidy is turned off and on, which only redraws the chips).
  const spelling = new Compartment();
  const spellAttrs = on => EditorView.contentAttributes.of(on ? { spellcheck: 'true', autocorrect: 'on', autocapitalize: 'sentences' }
    : { spellcheck: 'false', autocorrect: 'off', autocapitalize: 'off' });

  class Chip extends WidgetType {
    constructor(c) { super(); this.c = c; }
    eq(o) { return o.c.kind === this.c.kind && o.c.block === this.c.block && !!o.c.fixed === !!this.c.fixed && o.c.text === this.c.text && o.c.html === this.c.html && o.c.title === this.c.title && o.c.explain === this.c.explain && !!o.c.bad === !!this.c.bad && o.c.problem === this.c.problem; }
    toDOM() {
      const card = !!this.c.block;
      const span = document.createElement(card ? 'div' : 'span');
      span.className = 'di-tidy-chip di-tidy-' + this.c.kind + (card ? ' di-tidy-card' : '');
      // A chip with a problem (an access marker the app can't read): drawn as one, and named so (its aria-label).
      if (this.c.bad) span.classList.add('di-tidy-bad');
      if (this.c.problem) span.classList.add('di-tidy-problem');
      if (card) {
        // A card is one thing to a screen reader: a picture of the block, named by its title.
        const inside = document.createElement('div');
        inside.className = 'di-tidy-card-body';
        inside.setAttribute('aria-hidden', 'true');
        inside.innerHTML = this.c.html || '';
        span.append(inside);
        span.setAttribute('role', 'img');
      } else if (this.c.html) span.innerHTML = this.c.html;
      // A chip's words are drawn by the stylesheet (::after, from data-words), not put in the page as text: writing
      // tools such as Grammarly read and change the page's text, and a chip is a picture of a marker, not prose. Its
      // spoken name is the aria-label below. Math stays drawn by KaTeX.
      else { span.dataset.words = this.c.text; span.classList.add('di-tidy-words'); }
      // What it does, in one sentence (explain.js): shown in the chip's tooltip after a short delay, on hover and when
      // the cursor is just before it, and given to screen readers as its description. A chip without one keeps the
      // browser's own tooltip.
      if (this.c.explain) { span.dataset.explain = this.c.explain; span.setAttribute('aria-description', this.c.explain); }
      else span.title = this.c.title;
      span.setAttribute('aria-label', this.c.title);
      span.dataset.from = String(this.c.from);
      // Writing tools (Grammarly and the like) leave a chip alone: its words are a picture of a marker, not prose.
      span.setAttribute('spellcheck', 'false');
      for (const a of ['data-gramm', 'data-gramm_editor', 'data-enable-grammarly']) span.setAttribute(a, 'false');
      // A card's space above and below is padding on a wrapper, not margin: CodeMirror measures a block widget without
      // its margins, and the lines after it would then be placed (for clicks) where they aren't drawn.
      if (card) { const wrap = document.createElement('div'); wrap.className = 'di-tidy-cardwrap'; wrap.append(span); return wrap; }
      return span;
    }
    ignoreEvent() { return false; }
    get estimatedHeight() { return this.c.block ? 120 : -1; }
  }

  // What an edit was, named as a <textarea>'s 'input' event names it, so the editor reads both the same way.
  const inputType = trs => {
    const is = ev => trs.some(tr => tr.isUserEvent(ev));
    return is('undo') ? 'historyUndo' : is('redo') ? 'historyRedo' : is('input.paste') ? 'insertFromPaste'
      : is('input.drop') || is('move.drop') ? 'insertFromDrop' : 'insertText';
  };

  const setTidy = StateEffect.define();
  const tidyOn = StateField.define({ create: () => tidy, update: (v, tr) => tr.effects.reduce((x, e) => (e.is(setTidy) ? e.value : x), v) });
  // The chips of the text as it is now, found once for each version of it (and again on refresh()).
  let memo = null;
  const chipsNow = doc => (memo?.doc === doc ? memo : (memo = { doc, list: chips(doc.toString()) })).list;
  // A link whose address is being typed: `[words](https://ex|)` is already a whole link, but a chip over it now would
  // take the cursor in with it. So it stays as written while the cursor is inside, and becomes chips once it leaves.
  const inside = (c, sel) => !!c.pair && [sel.anchor, sel.head].some(p => p > c.from && p < c.to);
  const typing = StateField.define({
    create: () => null,
    update: (was, tr) => {
      if (tr.effects.some(e => e.is(setTidy))) memo = null;
      if (!tr.state.field(tidyOn)) return null;
      const sel = tr.state.selection.main;
      if (tr.docChanged) return chipsNow(tr.state.doc).find(c => inside(c, sel)) || null;
      return was && inside(was, sel) ? was : null;
    }
  });
  const decorate = state => {
    if (!state.field(tidyOn)) return Decoration.none;
    const ranges = [], open = state.field(typing);
    for (const c of chipsNow(state.doc)) {
      if (!(c.to > c.from)) continue;
      if (open && (c.from === open.from || c.from === open.pair.from)) continue;
      // A card needs whole lines (CodeMirror draws a block widget in place of them); otherwise it's a chip.
      const whole = c.block && state.doc.lineAt(c.from).from === c.from && state.doc.lineAt(c.to).to === c.to;
      const chip = whole ? c : { ...c, block: false, html: c.block ? null : c.html, text: c.block ? (c.text || c.title.split('. Click')[0]) : c.text };
      ranges.push(Decoration.replace({ widget: new Chip(chip), block: whole }).range(c.from, c.to));
    }
    return Decoration.set(ranges, true);
  };
  const chipField = StateField.define({
    create: decorate,
    update: (deco, tr) => (tr.docChanged || tr.effects.some(e => e.is(setTidy)) || tr.state.field(typing) !== tr.startState.field(typing) ? decorate(tr.state) : deco),
    provide: f => [EditorView.decorations.from(f), EditorView.atomicRanges.of(view => view.state.field(f))]
  });
  // Marks: stretches drawn with a class (commented words), recomputed when the text changes or on refresh().
  const markDeco = state => {
    const ranges = [];
    // A link's words, between its two chips.
    state.field(chipField).between(0, state.doc.length, (from, to, d) => {
      const { pair, quiet } = d.spec.widget.c;
      if (pair && !quiet && from > pair.to) ranges.push(Decoration.mark({ class: 'di-tidy-link-words' }).range(pair.to, from));
    });
    if (typeof marks === 'function') for (const m of marks(state.doc.toString(), state.field(tidyOn)) || []) {
      if (!(m.to > m.from) || m.to > state.doc.length) continue;
      ranges.push(Decoration.mark({ class: m.class, attributes: m.title ? { title: m.title } : {} }).range(m.from, m.to));
    }
    return Decoration.set(ranges, true);
  };
  const markField = StateField.define({
    create: markDeco,
    update: (deco, tr) => (tr.docChanged || tr.effects.some(e => e.is(setTidy)) || tr.state.field(chipField) !== tr.startState.field(chipField) ? markDeco(tr.state) : deco),
    provide: f => EditorView.decorations.from(f)
  });
  // Read only (a host's comment-only mode): the writer can select and move about, not type; the editor's own
  // changes (dispatched) still go through.
  const readOnly = new Compartment();
  // The chip that starts exactly at the cursor (the cursor is in front of it), for Enter.
  const chipBefore = (state, pos) => {
    let hit = null;
    state.field(chipField).between(pos, pos, (from, to, d) => { if (from === pos && !d.spec.widget.c.quiet) hit = { from, to }; });
    return hit;
  };
  // Taking away one of a link's two chips (Backspace after it, a cut or a selection typed over that ends inside the
  // link) takes the other too, in the same step, so half a link is never left in the text: its words stay.
  const unlinked = StateEffect.define();
  const wholeLinks = EditorState.transactionFilter.of(tr => {
    if (!tr.docChanged || !['delete', 'input.type', 'input.paste', 'input.drop'].some(e => tr.isUserEvent(e))) return tr;
    const gone = [];
    let link = false;
    tr.changes.iterChanges((from, to, a, b, put) => { if (to > from) gone.push([from, to]); if (put.toString().includes('](')) link = true; });
    if (!gone.length || link) return tr;
    const hit = c => gone.some(([a, z]) => a < c.to && z > c.from), more = [];
    for (const [a, z] of gone) tr.startState.field(chipField).between(a, z, (from, to, d) => {
      const { pair } = d.spec.widget.c;
      if (pair && hit({ from, to }) && !hit(pair) && !more.some(m => m.from === pair.from)) more.push({ from: pair.from, to: pair.to });
    });
    return more.length ? [tr, { changes: more, effects: unlinked.of(true) }] : tr;
  });
  // Backspace at the start of a link's words deletes what is before the link, and Delete just before a link its first
  // letter: the cursor passes over the "[" first, and the key then does what it does.
  const passQuiet = (e, v) => {
    const back = e.key === 'Backspace', sel = v.state.selection.main;
    if ((!back && e.key !== 'Delete') || !sel.empty || v.state.readOnly) return false;
    let to = null;
    v.state.field(chipField).between(sel.head, sel.head, (a, z, d) => {
      const { quiet, pair } = d.spec.widget.c;
      if (quiet && pair.from > z && sel.head === (back ? z : a)) to = back ? a : z;
    });
    if (to != null) v.dispatch({ selection: { anchor: to } });
    return false;
  };

  // The card (a block chip) that starts at `pos`, or ends at `pos`, if any.
  const cardAt = (state, pos, edge) => {
    let hit = null;
    state.field(chipField).between(pos, pos, (from, to, d) => { if (d.spec.block && (edge === 'from' ? from : to) === pos) hit = { from, to }; });
    return hit;
  };
  // Up and Down stop just before a card (where Enter opens it), rather than jumping over it.
  const arrow = down => v => {
    const sel = v.state.selection.main;
    if (!sel.empty || !v.state.field(tidyOn)) return false;
    const line = v.state.doc.lineAt(sel.head);
    const card = down ? line.to < v.state.doc.length && cardAt(v.state, line.to + 1, 'from')
      : line.from > 0 && cardAt(v.state, line.from - 1, 'to');
    if (!card || sel.head === card.from) return false;
    v.dispatch({ selection: { anchor: card.from }, scrollIntoView: true });
    return true;
  };

  // The pane lives in a shadow root: there CodeMirror adds its styles as a constructed stylesheet, which a strict
  // Content Security Policy allows (on the page itself it would add a <style>, which the policy refuses). Its own
  // look comes from tidy.css; the page's colors reach it through the --di-* variables, which cross the boundary.
  const host = document.createElement('div');
  host.className = 'di-source di-tidy-host';
  const shadow = host.attachShadow({ mode: 'open' });
  // From outside, the focused element is this host, which can't hold the focus itself. Whoever puts the focus back where
  // it was (cite.inator's panel, opened by resting the pointer on a citation in the preview) calls focus() on it, and
  // typing then went nowhere (Randal, 30 Dec 2026): it goes to the text.
  // cite.inator 0.6.3 finds the text itself; this stays for a site whose panel is older.
  host.focus = () => view.focus();
  // CodeMirror adds its own stylesheet to the root it's in; tidy.css already carries everything this pane needs, and
  // Safari refuses the added one under a strict policy (with a console error). So this root accepts none.
  Object.defineProperty(shadow, 'adoptedStyleSheets', { configurable: true, get: () => [], set: () => {} });
  const sheet = document.createElement('link');
  sheet.rel = 'stylesheet'; sheet.href = new URL('./tidy.css', import.meta.url).href;
  shadow.append(sheet);
  // What Find found (find-dialog.js): every match marked, the current one more strongly. A match inside a chip marks
  // the whole chip (CodeMirror draws no marks inside a stretch a widget replaces).
  const setFind = StateEffect.define();
  const findField = StateField.define({
    create: () => Decoration.none,
    update: (deco, tr) => {
      for (const e of tr.effects) if (e.is(setFind)) return findDecorations(tr.state, e.value);
      return tr.docChanged ? deco.map(tr.changes) : deco;
    },
    // Lowest precedence, and inclusive at both ends: only then does CodeMirror wrap a chip's widget in the mark (a
    // mark that ends exactly where a replaced stretch ends is otherwise left off it).
    provide: f => Prec.lowest(EditorView.decorations.from(f))
  });
  function findDecorations(state, { matches = [], current = -1, all = true } = {}) {
    const n = state.doc.length, ranges = [];
    const chipsOn = state.field(tidyOn) ? state.field(chipField) : null;
    matches.forEach((m, i) => {
      if (!all && i !== current) return;
      let from = Math.max(0, Math.min(m.start, n)), to = Math.max(0, Math.min(m.end, n));
      chipsOn?.between(from, to, (a, b, d) => { if (!d.spec.block && a < to && b > from) { from = Math.min(from, a); to = Math.max(to, b); } });
      if (to > from) ranges.push(Decoration.mark({ class: i === current ? 'di-find-hit di-find-current' : 'di-find-hit', inclusive: true }).range(from, to));
    });
    return Decoration.set(ranges, true);
  }
  // Focus mode (editor.js, View → Focus mode): every line outside the caret's paragraph dimmed (tidy.css), and the
  // caret's line kept near the middle as the writer types or moves (typewriter scrolling).
  const setFocusMode = StateEffect.define();
  const focusOn = StateField.define({ create: () => false, update: (v, tr) => tr.effects.reduce((x, e) => (e.is(setFocusMode) ? e.value : x), v) });
  const DIM = Decoration.line({ class: 'di-focus-dim' });
  const focusDecorations = EditorView.decorations.compute([focusOn, 'doc', 'selection'], state => {
    if (!state.field(focusOn)) return Decoration.none;
    const doc = state.doc, here = doc.lineAt(state.selection.main.head), blank = l => !/\S/.test(l.text);
    let first = here.number, last = here.number;
    if (blank(here)) { first = here.number + 1; last = here.number - 1; }
    else {
      while (first > 1 && !blank(doc.line(first - 1))) first--;
      while (last < doc.lines && !blank(doc.line(last + 1))) last++;
    }
    const ranges = [];
    for (let n = 1; n <= doc.lines; n++) if (n < first || n > last) ranges.push(DIM.range(doc.line(n).from));
    return Decoration.set(ranges);
  });
  let typewriterFrame = 0;
  const typewriter = v => {
    if (typewriterFrame) return;
    typewriterFrame = requestAnimationFrame(() => {
      typewriterFrame = 0;
      if (v.state.field(focusOn)) v.dispatch({ effects: EditorView.scrollIntoView(v.state.selection.main.head, { y: 'center' }) });
    });
  };
  let tidyPointerDown = false;
  // A card (a table or figure drawn on lines of its own) can't hold a mark: a match inside one marks the card itself.
  let findState = null;
  function markCards(v) {
    const cards = v.contentDOM.querySelectorAll('.di-tidy-card');
    if (!cards.length) return;
    const { matches = [], current = -1, all = true } = findState || {};
    for (const card of cards) {
      let from = -1, to = -1;
      try { from = v.posAtDOM(card.parentElement || card); } catch { /* not placed */ }
      v.state.field(chipField).between(from, from, (a, b, d) => { if (d.spec.block && a === from) to = b; });
      let hit = false, cur = false;
      if (to > from) matches.forEach((m, i) => { if ((all || i === current) && m.start < to && m.end > from) { hit = true; if (i === current) cur = true; } });
      card.classList.toggle('di-find-hit-card', hit);
      card.classList.toggle('di-find-current-card', cur);
    }
  }
  const view = new EditorView({
    parent: shadow,
    state: EditorState.create({
      doc: '',
      extensions: [
        // CodeMirror draws the cursor and selection itself: Safari doesn't paint its own cursor in editable text inside
        // a shadow root. tidy.css styles them (and the layout), since Safari also refuses the styles CodeMirror adds.
        history(), drawSelection(), EditorView.lineWrapping, tidyOn, typing, chipField, markField, wholeLinks, findField, focusOn, focusDecorations, readOnly.of([]),
        // Set this way, not with classList: CodeMirror rewrites the editor's classes when it gains focus.
        EditorView.editorAttributes.of({ class: 'di-tidy' }),
        EditorView.contentAttributes.of({ 'aria-label': label, 'aria-multiline': 'true' }),
        spelling.of(spellAttrs(spellcheck)),
        // Enter opens a chip only when the cursor is right in front of it. After a chip (or after "(Cox 1995)." at the
        // end of a paragraph) Enter is a new line, as anywhere else.
        Prec.high(keymap.of([{ key: 'Enter', run: v => {
          const sel = v.state.selection.main;
          const c = sel.empty && v.state.field(tidyOn) && chipBefore(v.state, sel.head);
          if (!c) return false;
          open(c.from); return true;
        } }, { key: 'ArrowDown', run: arrow(true) }, { key: 'ArrowUp', run: arrow(false) },
        ...['Left', 'Right', 'Up', 'Down'].map(d => ({ key: 'Shift-Alt-Arrow' + d, run: v => keyMove(v, d.toLowerCase()) }))])),
        // Redo is ⌘⇧Z (Ctrl+Shift+Z) whatever case the key reports. With Caps Lock on (or a key sent as "z" with
        // Shift held), CodeMirror's keymap reads Shift+z as plain "z" and runs Undo: Redo after Undoing a Revert then
        // undid the typing before it as well.
        Prec.highest(EditorView.domEventHandlers({ keydown: (e, v) => {
          if (!(e.ctrlKey || e.metaKey) || !e.shiftKey || e.altKey || e.key.toLowerCase() !== 'z') return false;
          e.preventDefault();
          cm.redo(v);
          return true;
        } })),
        Prec.highest(EditorView.domEventHandlers({ keydown: passQuiet })),
        keymap.of([...historyKeymap, ...defaultKeymap]),
        // A quote mark or backslash typed where `typed` writes it otherwise (inside an inline access wording: \").
        EditorView.inputHandler.of((v, from, to, text) => {
          if (typeof typed !== 'function' || !/["\\]/.test(text) || !v.state.field(tidyOn)) return false;
          const t = typed(v.state.doc.toString(), from, to, text);
          if (t == null || t === text) return false;
          v.dispatch({ changes: { from, to, insert: t }, selection: { anchor: from + t.length }, scrollIntoView: true, userEvent: 'input.type' });
          return true;
        }),
        EditorView.updateListener.of(u => {
          if (u.docChanged && !quiet) fire('input', new InputEvent('input', { inputType: inputType(u.transactions) }));
          if (u.selectionSet) fire('select');
          if (u.transactions.some(tr => tr.effects.some(e => e.is(unlinked)))) announce('Link removed; its words stay. Undo puts it back.');
          if ((u.selectionSet || u.docChanged) && u.state.field(focusOn) && u.view.hasFocus && !tidyPointerDown) typewriter(u.view);
          if (findState && (u.docChanged || u.viewportChanged || u.geometryChanged)) markCards(u.view);
          if (u.selectionSet || u.docChanged || u.focusChanged) tipFromCursor(u.view);
        }),
        EditorView.domEventHandlers({
          // A press on a chip is the start of a click (its form opens on release) or of a drag: never a text selection,
          // and never the browser's own drag of the chip's picture.
          mousedown: e => {
            if (!(e.target.closest && e.target.closest('.di-tidy-chip'))) return false;
            e.preventDefault();
            return true;
          },
          dragstart: e => {
            if (!(e.target.closest && e.target.closest('.di-tidy-chip'))) return false;
            e.preventDefault();
            return true;
          }
        })
      ]
    })
  });

  // ---------- Moving a chip: dragging it, or Alt+Shift+Arrow ----------
  // Every chip now, from the decorations: { from, to, kind, title }.
  const allChips = state => {
    const out = [];
    state.field(chipField).between(0, state.doc.length, (from, to, d) => { const c = d.spec.widget.c; out.push({ from, to, kind: c.kind, title: c.title, fixed: !!c.fixed }); });
    return out;
  };
  const nameOf = c => String(c.title || c.kind).split(/\. (?:Click|Enter)/)[0].replace(/[.:]\s*$/, '');
  // Where the chip landed, in words: after which word, or above which paragraph.
  const whereNow = (text, r) => {
    if (r.line) {
      const next = text.slice(r.to).split('\n').map(l => l.trim()).find(Boolean);
      return next ? `above “${next.split(/\s+/).slice(0, 5).join(' ')}”` : 'at the end';
    }
    const before = text.slice(0, r.from).match(/([\p{L}\p{N}'’-]+)[^\p{L}\p{N}]*$/u);
    return before ? `after “${before[1]}”` : 'at the start';
  };
  // A short note beside the text, for a move refused (a screen reader hears it too).
  const note = document.createElement('div');
  note.className = 'di-tidy-note';
  note.setAttribute('aria-hidden', 'true');
  note.hidden = true;
  let noteTimer;
  const tell = (msg, x, y) => {
    announce(msg);
    note.textContent = msg; note.hidden = false;
    const r = view.dom.getBoundingClientRect();
    note.style.left = Math.max(8, Math.min((x ?? r.left + 40) - r.left, r.width - 320)) + 'px';
    note.style.top = Math.max(8, (y ?? r.top + 40) - r.top + 18) + 'px';
    clearTimeout(noteTimer); noteTimer = setTimeout(() => { note.hidden = true; }, 5000);
  };
  // Make the move: one transaction (one Undo step), the cursor just before the chip in its new place.
  const apply = (r, how) => {
    if (view.state.readOnly) { announce('The text is read only here: only comments can be added.'); return; }
    view.dispatch({ changes: r.changes, selection: { anchor: r.from }, scrollIntoView: true, userEvent: 'move.' + how });
  };

  // The keyboard: the chip the cursor is just before (or just after, or that is selected) moves.
  function keyMove(v, dir) {
    if (!v.state.field(tidyOn)) return false;
    const sel = v.state.selection.main, list = allChips(v.state);
    const c = list.find(x => x.from === sel.from && (sel.empty || x.to === sel.to)) || (sel.empty && list.find(x => x.to === sel.head));
    if (!c) return false;
    if (c.fixed) { announce(`${nameOf(c)} stays where it is.`); return true; }
    const text = v.state.doc.toString(), line = isLineChip(text, c);
    if (line !== (dir === 'up' || dir === 'down')) {
      announce(line ? `${nameOf(c)} is on a line of its own: Alt+Shift+Up or Down moves it.` : `${nameOf(c)}: Alt+Shift+Left or Right moves it a word at a time.`);
      return true;
    }
    const r = stepChip(text, c, dir, { chips: list });
    if (!r) { announce(`${nameOf(c)} can’t move further ${dir}.`); return true; }
    if (r.refused) { tell(r.refused); return true; }
    apply(r, 'key');
    announce(`Moved ${nameOf(c)} ${whereNow(r.text, r)}.`);
    return true;
  }

  // The drop marker: a caret between words, or a bar between lines.
  const marker = document.createElement('div');
  marker.className = 'di-tidy-drop';
  marker.setAttribute('aria-hidden', 'true');
  marker.hidden = true;
  view.dom.append(marker, note);
  const THRESHOLD = 5, LONG_PRESS = 350;
  let drag = null;   // { chip, x0, y0, id, touch, armed, started, el, target, timer }
  const chipAtEl = el => {
    let from = Number(el.dataset.from);
    try { from = view.posAtDOM(el); } catch { /* keep data-from */ }
    return allChips(view.state).find(c => c.from === from) || null;
  };
  const targetFor = (e) => {
    const pos = view.posAtCoords({ x: e.clientX, y: e.clientY }, false);
    if (pos == null) return null;
    const text = view.state.doc.toString(), list = allChips(view.state), c = drag.chip;
    const whole = !!(e.altKey && c.kind === 'box');
    const line = isLineChip(text, c);
    return { at: line ? lineTarget(text, pos, { chip: c, chips: list, whole }) : inlineTarget(text, pos, { chip: c, chips: list }), line, whole };
  };
  const showMarker = t => {
    if (!t || t.at == null) { marker.hidden = true; return; }
    const r = view.dom.getBoundingClientRect(), content = view.contentDOM.getBoundingClientRect();
    marker.classList.toggle('di-tidy-drop-line', t.line);
    if (t.line) {
      const n = view.state.doc.length;
      const top = t.at >= n && n > 0 && view.state.doc.sliceString(n - 1) !== '\n'
        ? view.lineBlockAt(n).bottom : view.lineBlockAt(Math.min(t.at, n)).top;
      const pad = parseFloat(getComputedStyle(view.contentDOM).paddingLeft) || 0;
      marker.style.left = (content.left - r.left + pad) + 'px';
      marker.style.width = Math.max(40, content.width - 2 * pad) + 'px';
      marker.style.top = (view.documentTop + top - r.top - 1) + 'px';
      marker.style.height = '';
    } else {
      const c = view.coordsAtPos(t.at, -1) || view.coordsAtPos(t.at, 1);
      if (!c) { marker.hidden = true; return; }
      marker.style.left = (c.left - r.left - 1) + 'px';
      marker.style.top = (c.top - r.top) + 'px';
      marker.style.height = Math.max(12, c.bottom - c.top) + 'px';
      marker.style.width = '';
    }
    marker.hidden = false;
  };
  const endDrag = () => {
    if (!drag) return;
    clearTimeout(drag.timer);
    drag.el?.classList.remove('di-tidy-dragging');
    view.dom.classList.remove('di-tidy-moving');
    marker.hidden = true;
    window.removeEventListener('keydown', escape, true);
    try { view.contentDOM.releasePointerCapture(drag.id); } catch { /* not captured */ }
    drag = null;
  };
  const escape = e => {
    if (e.key !== 'Escape' || !drag?.started) return;
    e.preventDefault(); e.stopPropagation();
    endDrag();
    announce('Move canceled.');
  };
  const start = () => {
    drag.started = true;
    drag.el.classList.add('di-tidy-dragging');
    view.dom.classList.add('di-tidy-moving');
    try { view.contentDOM.setPointerCapture(drag.id); } catch { /* fine without */ }
    window.addEventListener('keydown', escape, true);
    announce(`Moving ${nameOf(drag.chip)}. Let go where it should go; Escape cancels.`);
  };
  // A press on a chip that was let go somewhere else (over the toolbar, outside the window), or lost to a scroll or a
  // switch of window, must not linger: the next ordinary click would be taken as its release and open the chip's form
  // (#196, an Access opener under the line above it). A fresh press, a release outside the text, a canceled pointer,
  // and the window losing focus each end a press that hasn't become a drag.
  const stale = () => { if (drag && !drag.started) endDrag(); };
  view.contentDOM.addEventListener('pointerdown', e => {
    if (drag && !drag.started) endDrag();
    if (drag || (e.button !== 0 && e.pointerType === 'mouse')) return;
    const el = e.target.closest && e.target.closest('.di-tidy-chip');
    if (!el || !view.state.field(tidyOn)) return;
    const chip = chipAtEl(el);
    if (!chip) return;
    drag = { chip, el, x0: e.clientX, y0: e.clientY, id: e.pointerId, touch: e.pointerType === 'touch', started: false, armed: e.pointerType !== 'touch' };
    // On a touch screen a quick swipe scrolls and a tap opens: a drag starts after a long press.
    if (drag.touch && !chip.fixed) drag.timer = setTimeout(() => { if (drag && !drag.started) { drag.armed = true; start(); } }, LONG_PRESS);
  });
  view.contentDOM.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.started) {
      const far = Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) > THRESHOLD;
      if (!far) return;
      if (!drag.armed || drag.chip.fixed) { endDrag(); return; }   // a touch that moved before the long press (a scroll), or a chip that stays put
      start();
    }
    e.preventDefault();
    // Near the top or bottom of the pane, scroll it.
    const s = view.scrollDOM.getBoundingClientRect();
    if (e.clientY < s.top + 28) view.scrollDOM.scrollTop -= 14;
    else if (e.clientY > s.bottom - 28) view.scrollDOM.scrollTop += 14;
    drag.target = targetFor(e);
    showMarker(drag.target);
  });
  // While a touch drag is on, the page doesn't scroll under the finger.
  view.contentDOM.addEventListener('touchmove', e => { if (drag?.started) e.preventDefault(); }, { passive: false });
  view.contentDOM.addEventListener('pointerup', e => {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag;
    if (!d.started) {
      endDrag();
      // A click is a press and a release on the same chip: let go anywhere else, it is the text's, not the chip's.
      const on = e.target.closest && e.target.closest('.di-tidy-chip');
      if (on !== d.el && !(on && d.el && !d.el.isConnected && Number(on.dataset.from) === d.chip.from)) return;
      // A click (or a tap): its form opens, as before.
      view.dispatch({ selection: { anchor: d.chip.from } });
      open(d.chip.from);
      return;
    }
    const t = targetFor(e);
    endDrag();
    if (!t || t.at == null) { tell(`${nameOf(d.chip)} can’t go there.`, e.clientX, e.clientY); return; }
    const text = view.state.doc.toString();
    const r = moveChip(text, d.chip, t.at, { chips: allChips(view.state), whole: t.whole });
    if (!r) { announce('Left where it was.'); return; }
    if (r.refused) { tell(r.refused, e.clientX, e.clientY); return; }
    apply(r, 'drop');
    view.focus();
    announce(`Moved ${t.whole ? 'the whole box' : nameOf(d.chip)} ${whereNow(r.text, r)}.`);
  });
  view.contentDOM.addEventListener('pointercancel', e => { if (drag && e.pointerId === drag.id) endDrag(); });
  // The text is in a shadow root: a window listener sees its host as the target, so ask the event's path.
  const outside = e => { if (drag && e.pointerId === drag.id && !(e.composedPath?.() || [e.target]).includes(view.contentDOM)) stale(); };
  window.addEventListener('pointerup', outside, true);
  window.addEventListener('pointercancel', outside, true);
  window.addEventListener('blur', stale);
  view.contentDOM.addEventListener('blur', stale);

  // No typewriter jump while a selection is being dragged out; once the button is let go, the caret's line is centered.
  view.contentDOM.addEventListener('mousedown', () => { tidyPointerDown = true; }, true);
  const tidyMouseUp = () => { if (tidyPointerDown) { tidyPointerDown = false; if (view.state.field(focusOn)) typewriter(view); } };
  document.addEventListener('mouseup', tidyMouseUp);
  host.tidyView = view;   // for tests and the browser console
  // Events the editor listens for on the text pane, from the editable part (scroll from the scroller).
  for (const type of ['keydown', 'keyup', 'mousedown', 'click', 'dragstart', 'dragend', 'contextmenu']) view.contentDOM.addEventListener(type, e => fire(type, e));
  // Paste and drop reach the editor before CodeMirror puts the words in (capture runs first), as with a <textarea>.
  for (const type of ['paste', 'drop']) view.contentDOM.addEventListener(type, e => fire(type, e), true);
  view.scrollDOM.addEventListener('scroll', e => fire('scroll', e));

  // ---------- Explain this chip: its tooltip ----------
  // One tooltip for the pane, above the chip (below it where there's no room), after TIP_DELAY: on hover, and from
  // the keyboard when the cursor is just before a chip (where Enter opens it). While shown, the chip is described by
  // it (aria-describedby); Escape, typing, a click, or scrolling hides it, and the pointer may move onto it to read it.
  const tip = document.createElement('div');
  tip.className = 'di-tidy-tip';
  tip.id = 'di-tidy-tip-' + Math.random().toString(36).slice(2, 8);
  tip.setAttribute('role', 'tooltip');
  tip.hidden = true;
  shadow.append(tip);
  let tipTimer = 0, tipChip = null, tipWhy = null, tipPending = null;
  function placeTip(chip) {
    const r = chip.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
    const left = Math.max(8, Math.min(r.left + r.width / 2 - w / 2, innerWidth - w - 8));
    const top = r.top - h - 6 >= 8 ? r.top - h - 6 : r.bottom + 6;
    tip.style.left = Math.round(left) + 'px'; tip.style.top = Math.round(top) + 'px';
  }
  function showTip(chip, why, delay = TIP_DELAY) {
    if (!chip?.dataset.explain || !chip.isConnected) return;
    if (tipChip === chip && !tip.hidden) return;
    clearTimeout(tipTimer);
    tipPending = why;
    tipTimer = setTimeout(() => {
      tipPending = null;
      if (!chip.isConnected) return;
      hideTip();
      tip.textContent = chip.dataset.explain;
      tip.hidden = false;
      tipChip = chip; tipWhy = why;
      chip.setAttribute('aria-describedby', tip.id);
      placeTip(chip);
    }, delay);
  }
  function hideTip() {
    clearTimeout(tipTimer);
    if (tipChip) tipChip.removeAttribute('aria-describedby');
    tipChip = null; tipWhy = null;
    tip.hidden = true;
  }
  // The chip element for an offset: the one CodeMirror drew for the stretch starting there.
  const chipElAt = from => {
    for (const el of view.contentDOM.querySelectorAll('[data-explain]')) {
      try { if (view.posAtDOM(el.closest('.di-tidy-cardwrap') || el) === from) return el; } catch { /* not placed */ }
    }
    return null;
  };
  function tipFromCursor(v) {
    const sel = v.state.selection.main;
    const c = v.hasFocus && sel.empty && v.state.field(tidyOn) ? chipBefore(v.state, sel.head) : null;
    if (!c) { if (tipWhy === 'key') hideTip(); else if (tipPending === 'key') clearTimeout(tipTimer); return; }
    // After the view has drawn this update.
    requestAnimationFrame(() => { const el = chipElAt(c.from); if (el) showTip(el, 'key'); else if (tipWhy === 'key') hideTip(); });
  }
  let tipLeave = 0;
  view.contentDOM.addEventListener('mouseover', e => {
    const chip = e.target.closest?.('[data-explain]');
    if (!chip) return;
    clearTimeout(tipLeave);
    showTip(chip, 'hover');
  });
  view.contentDOM.addEventListener('mouseout', e => {
    const chip = e.target.closest?.('[data-explain]');
    if (!chip || chip.contains(e.relatedTarget)) return;
    if (tipChip !== chip) { clearTimeout(tipTimer); return; }
    if (tipWhy === 'hover') tipLeave = setTimeout(hideTip, 200);
  });
  tip.addEventListener('mouseenter', () => clearTimeout(tipLeave));
  tip.addEventListener('mouseleave', () => { if (tipWhy === 'hover') hideTip(); });
  view.contentDOM.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !tip.hidden) { e.preventDefault(); e.stopPropagation(); hideTip(); }
  });
  view.contentDOM.addEventListener('mousedown', hideTip);
  view.scrollDOM.addEventListener('scroll', () => { if (!tip.hidden) hideTip(); }, { passive: true });
  view.contentDOM.addEventListener('blur', () => { if (tipWhy === 'key') hideTip(); });

  // A click in the text always ends with the focus there, so typing works: Safari can leave it on the dialog around the
  // editor. Not for a chip, whose click opens its form.
  view.contentDOM.addEventListener('mouseup', e => {
    if (e.button === 0 && !view.hasFocus && !e.target.closest?.('.di-tidy-chip')) view.focus();
  });

  const src = {
    tidy: true,
    element: host,
    view,
    get value() { return view.state.doc.toString(); },
    set value(v) {
      quiet = true;
      view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: v }, selection: { anchor: 0 } });
      quiet = false;
    },
    get selectionStart() { return view.state.selection.main.from; },
    get selectionEnd() { return view.state.selection.main.to; },
    setSelectionRange(a, b = a) {
      const n = view.state.doc.length;
      view.dispatch({ selection: { anchor: Math.min(a, n), head: Math.min(b, n) }, scrollIntoView: true });
    },
    // Replace a stretch as one undoable step (the editor's replace(); setRangeText's 'end' puts the cursor after it).
    setRangeText(text, a, b) {
      view.dispatch({ changes: { from: a, to: b, insert: text }, selection: { anchor: a + text.length }, scrollIntoView: true, userEvent: 'input' });
    },
    focus() { view.focus(); },
    get focused() { return view.hasFocus; },
    /** Scroll so that an offset is near the top of the pane, with what follows it in view. */
    showFrom(at) { view.dispatch({ effects: EditorView.scrollIntoView(Math.min(at, view.state.doc.length), { y: 'start', yMargin: 48 }) }); },
    get scrollTop() { return view.scrollDOM.scrollTop; },
    set scrollTop(v) { view.scrollDOM.scrollTop = v; },
    get clientWidth() { return view.scrollDOM.clientWidth; },
    get offsetWidth() { return view.scrollDOM.offsetWidth; },
    addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
    removeEventListener(type, fn) { listeners[type] = (listeners[type] || []).filter(f => f !== fn); },
    dispatchEvent(e) { if (e.type !== 'input') view.contentDOM.dispatchEvent(e); return true; },   // edits fire 'input' already
    undo() { return cm.undo(view); },
    redo() { return cm.redo(view); },
    /** Where each offset's line starts, from the top of the text (scroll sync). */
    topOf(at) { return view.lineBlockAt(Math.min(at, view.state.doc.length)).top; },
    get tidyOn() { return view.state.field(tidyOn); },
    setTidy(on) { view.dispatch({ effects: setTidy.of(!!on) }); },
    // For the context menu (editor.js): the chip an element of the page is part of, the offset at a point on the
    // screen, the caret's place on the screen, and the hint for moving a chip (the cursor put just before it).
    chipFor(el) { const c = el?.closest?.('.di-tidy-chip'); return c && view.state.field(tidyOn) ? chipAtEl(c) : null; },
    posAtPoint(x, y) { return view.posAtCoords({ x, y }, false); },
    caretRect() { const c = view.coordsAtPos(view.state.selection.main.head); return c && { left: c.left, top: c.top, bottom: c.bottom }; },
    moveHint(from) {
      const c = allChips(view.state).find(x => x.from === from);
      if (!c) return;
      view.dispatch({ selection: { anchor: c.from }, scrollIntoView: true });
      view.focus();
      const at = view.coordsAtPos(c.from);
      tell(isLineChip(view.state.doc.toString(), c) ? `${nameOf(c)}: Alt+Shift+Up or Down moves it a paragraph at a time, or drag it.`
        : `${nameOf(c)}: Alt+Shift+Left or Right moves it a word at a time, or drag it.`, at?.left, at?.bottom);
    },
    /**
     * Mark what Find found: `matches` ([{ start, end }]), `current` (its index, or -1), `all` (every match, or only the
     * current one). With `reveal`, the current match is scrolled to the middle of the pane (the focus stays put).
     */
    findMarks({ matches = [], current = -1, all = true, reveal = false } = {}) {
      const m = matches[current];
      const effects = [setFind.of({ matches, current, all })];
      if (reveal && m) effects.push(EditorView.scrollIntoView(Math.min(m.start, view.state.doc.length), { y: 'center' }));
      findState = matches.length ? { matches, current, all } : null;
      view.dispatch({ effects });
      markCards(view);
      requestAnimationFrame(() => markCards(view));
    },
    clearFind() { findState = null; view.dispatch({ effects: setFind.of({ matches: [] }) }); markCards(view); },
    /** Select a stretch without scrolling (Find scrolls the match to the middle itself). */
    selectQuietly(a, b = a) {
      const n = view.state.doc.length;
      view.dispatch({ selection: { anchor: Math.min(a, n), head: Math.min(b, n) } });
    },
    /** Redraw the chips (their words changed: a record came in, a label was renumbered). */
    refresh() { view.dispatch({ effects: setTidy.of(view.state.field(tidyOn)) }); },
    /** Focus mode on or off: the caret's paragraph bright, the rest dimmed, its line kept near the middle. */
    setFocus(on) {
      host.classList.toggle('di-focus-on', !!on);
      view.dispatch({ effects: setFocusMode.of(!!on) });
      if (on) typewriter(view);
    },
    get focusMode() { return view.state.field(focusOn); },
    /** Read only, or not (comment-only mode). */
    setReadOnly(on) { view.dispatch({ effects: readOnly.reconfigure(on ? [EditorState.readOnly.of(true), EditorView.editable.of(true)] : []) }); },
    /** Spelling (and autocorrect, autocapitalize) on or off. */
    setSpellcheck(on) { view.dispatch({ effects: spelling.reconfigure(spellAttrs(!!on)) }); },
    /** Take CodeMirror down: its own listeners on the document and window, and its observers (editor.destroy()). */
    destroy() {
      if (drag) endDrag();   // its Escape listener is on the window
      window.removeEventListener('pointerup', outside, true);
      window.removeEventListener('pointercancel', outside, true);
      window.removeEventListener('blur', stale);
      clearTimeout(noteTimer); clearTimeout(tipTimer);
      document.removeEventListener('mouseup', tidyMouseUp);
      for (const k of Object.keys(listeners)) delete listeners[k];
      view.destroy();
    }
  };
  return src;
}
