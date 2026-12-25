// draft.inator: the comment dialogs (Randal: "dialogs, not panels; show less; every dialog movable"). Three:
//   openNewComment   Insert → Comment… (⌘⌥M, Ctrl+Alt+M): the selected words, a box for the first message, Comment.
//   openThread       a highlighted stretch, a comment chip, or a row of the list: the messages, a Reply box,
//                    Resolve or Reopen, and Delete thread.
//   openCommentsList Tools → Comments…, or the status line's "3 comments": a button bar, a filter, Show resolved,
//                    and the list; Copy report.
// And drawCommentMarks, which highlights the commented words in the preview between the empty anchor spans
// renderArticle({ comments: 'mark' }) leaves. Every dialog is a <dialog> named by its <h2>, built whole before
// showModal() (the shape watchDialogs, PR #106, makes movable); until that lands, the heading moves it here too:
// drag it, or focus it and use the arrow keys (Shift for bigger steps). Nothing here changes the text: the editor's
// bridge does, through comments.js. Plain browser JavaScript, no inline handlers, no style attributes (positions are
// set through the CSSOM, which a strict security policy allows).

import { threadSummary, quoteOf, whenText, countText, commentsReport } from './comments.js';

let uid = 0;

/** Make a dialog movable by its heading: drag it, or arrow keys on the focused heading. */
export function movableDialog(dialog, heading, { announce = () => {} } = {}) {
  if (dialog.dataset.diMovable) return;
  dialog.dataset.diMovable = 'comments';
  heading.tabIndex = 0;
  heading.classList.add('di-move-handle');
  heading.title = 'Drag to move, or use the arrow keys';
  const place = (left, top) => {
    const w = dialog.offsetWidth, h = dialog.offsetHeight;
    const vw = document.documentElement.clientWidth || innerWidth, vh = document.documentElement.clientHeight || innerHeight;
    left = Math.round(Math.max(8, Math.min(left, vw - Math.min(w, vw - 16) - 8)));
    top = Math.round(Math.max(8, Math.min(top, h + 16 <= vh ? vh - h - 8 : vh - 48)));   // whole, where it fits
    dialog.classList.add('di-moved');
    dialog.style.setProperty('left', left + 'px');
    dialog.style.setProperty('top', top + 'px');
  };
  let drag = null;
  heading.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    const r = dialog.getBoundingClientRect();
    drag = { dx: e.clientX - r.left, dy: e.clientY - r.top };
    heading.setPointerCapture?.(e.pointerId);
    e.preventDefault();
  });
  heading.addEventListener('pointermove', e => { if (drag) place(e.clientX - drag.dx, e.clientY - drag.dy); });
  const stop = () => { drag = null; };
  heading.addEventListener('pointerup', stop);
  heading.addEventListener('pointercancel', stop);
  heading.addEventListener('keydown', e => {
    const d = e.shiftKey ? 50 : 10, m = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d] }[e.key];
    if (!m) return;
    e.preventDefault();
    const r = dialog.getBoundingClientRect();
    place(r.left + m[0], r.top + m[1]);
    announce('Moved.');
  });
}

// A dialog shell: <dialog> named by its <h2>, closed and removed on Escape or close().
function shell(bridge, cls, title) {
  const { el } = bridge, n = ++uid;
  const h2 = el('h2', { id: `di-cm-${n}-h`, text: title });
  const dialog = el('dialog', { class: 'di-dialog di-comment-dialog ' + cls, 'aria-labelledby': h2.id });
  const opener = document.activeElement;
  let closed = false;
  const close = ({ focus = true } = {}) => {
    if (closed) return; closed = true;
    if (dialog.open) dialog.close();
    dialog.remove();
    if (focus) (opener && opener.isConnected && opener !== document.body ? opener : null)?.focus?.() ?? bridge.focus();
  };
  dialog.addEventListener('cancel', e => { e.preventDefault(); close(); });
  return { dialog, h2, n, close, show: (focusOn) => { bridge.root.append(dialog); movableDialog(dialog, h2, bridge); dialog.showModal(); (focusOn || h2).focus(); } };
}

// The name field, when the host hasn't said who is writing (no actor): remembered in this browser.
function nameField(bridge, n) {
  if (bridge.who()) return null;
  const input = bridge.el('input', { type: 'text', id: `di-cm-${n}-name`, autocomplete: 'name', maxlength: '120' });
  input.value = bridge.rememberedName() || '';
  return { input, row: bridge.el('div', { class: 'di-comment-name' }, [bridge.el('label', { for: input.id, text: 'Your name' }), input]) };
}
const nameNow = (bridge, f) => bridge.who() || (f && f.input.value.trim()) || '';

/**
 * Insert → Comment…: the first message for the words selected (or a point, with none).
 * @param {object} bridge  The editor's: { el, root, who(), rememberedName(), rememberName(name), add(words, name) →
 *   { id } | { error }, open(id), announce, focus, quote (the selected words, or '') }.
 */
export function openNewComment(bridge) {
  const { el } = bridge;
  const s = shell(bridge, 'di-comment-new', 'Comment');
  const box = el('textarea', { id: `di-cm-${s.n}-text`, rows: '4', 'aria-describedby': `di-cm-${s.n}-hint` });
  const hint = el('p', { class: 'di-hint', id: `di-cm-${s.n}-hint`, text: 'A note for the next person. It stays with the page and is never published. Markdown is kept as written.' });
  const error = el('p', { class: 'di-error', role: 'alert' });
  const name = nameField(bridge, s.n);
  const cancel = el('button', { type: 'button', class: 'di-quiet', text: 'Cancel' });
  const ok = el('button', { type: 'submit', class: 'di-primary', text: 'Comment' });
  const form = el('form', { method: 'dialog' }, [s.h2,
    bridge.quote ? el('blockquote', { class: 'di-comment-quote', text: bridge.quote }) : el('p', { class: 'di-hint', text: 'Nothing is selected: the comment goes at the cursor.' }),
    el('label', { for: box.id, text: 'Your comment' }), box, hint, name && name.row, error, el('div', { class: 'di-actions' }, [cancel, ok])].filter(Boolean));
  s.dialog.append(form);
  cancel.addEventListener('click', () => s.close());
  form.addEventListener('submit', e => {
    e.preventDefault();
    const who = nameNow(bridge, name);
    if (!who) { error.textContent = 'Give your name, so the next person knows who wrote it.'; name?.input.focus(); return; }
    if (!box.value.trim()) { error.textContent = 'Write something first.'; box.focus(); return; }
    const r = bridge.add(box.value, who);
    if (r.error) { error.textContent = r.error; return; }
    if (name) bridge.rememberName(who);
    s.close({ focus: false });
    bridge.announce('Comment added.');
    bridge.focus();
  });
  s.show(box);
  return s.dialog;
}

/**
 * A thread: its words, messages, Reply, Resolve or Reopen, and Delete thread.
 * @param {object} bridge  { el, root, who(), rememberedName(), rememberName(name), thread(id) → thread | null,
 *   quote(thread), reply(id, words, name), resolve(id, resolved, name), remove(id), goTo(id), announce, focus,
 *   canDelete? }. Each action returns { error } or {}.
 * @param {string} id
 */
export function openThread(bridge, id) {
  const { el } = bridge;
  const s = shell(bridge, 'di-comment-thread', 'Comment');
  const quote = el('blockquote', { class: 'di-comment-quote' });
  const state = el('p', { class: 'di-comment-state' });
  const list = el('ol', { class: 'di-comment-messages', 'aria-label': 'Messages, oldest first' });
  const box = el('textarea', { id: `di-cm-${s.n}-reply`, rows: '3' });
  const name = nameField(bridge, s.n);
  const error = el('p', { class: 'di-error', role: 'alert' });
  const live = el('p', { class: 'di-sr', role: 'status', 'aria-live': 'polite' });
  const replyB = el('button', { type: 'submit', class: 'di-primary', text: 'Reply' });
  const resolveB = el('button', { type: 'button', class: 'di-quiet' });
  const goB = el('button', { type: 'button', class: 'di-quiet', text: 'Show in the text' });
  const deleteB = el('button', { type: 'button', class: 'di-quiet di-comment-delete', text: 'Delete thread…' });
  const closeB = el('button', { type: 'button', class: 'di-quiet', text: 'Close' });
  const sure = el('div', { class: 'di-comment-confirm', role: 'group', 'aria-label': 'Delete this thread?', hidden: true }, [
    el('span', { text: 'Delete the whole thread? The commented words stay; the messages go.' }),
    el('button', { type: 'button', class: 'di-danger', text: 'Delete' }), el('button', { type: 'button', class: 'di-quiet', text: 'Keep it' })]);
  const [sureYes, sureNo] = sure.querySelectorAll('button');
  const form = el('form', { method: 'dialog', class: 'di-comment-reply' }, [el('label', { for: box.id, text: 'Reply' }), box, name && name.row, error,
    el('div', { class: 'di-actions' }, [deleteB, goB, resolveB, el('span', { class: 'di-spacer' }), closeB, replyB])].filter(Boolean));
  s.dialog.append(s.h2, quote, state, list, form, sure, live);

  function draw() {
    const t = bridge.thread(id);
    if (!t) { s.close(); bridge.announce('That comment is gone.'); return null; }
    const q = bridge.quote(t);
    quote.hidden = !q; quote.textContent = q;
    s.h2.textContent = t.anchor ? (t.anchor.point ? 'Comment at a point' : 'Comment') : 'Comment (its words were deleted)';
    state.textContent = t.open ? `Open · ${t.messages.length} message${t.messages.length === 1 ? '' : 's'}`
      : `Resolved by ${t.resolved.by || 'someone'}, ${whenText(t.resolved.at)}`;
    state.classList.toggle('di-comment-resolved', !t.open);
    list.replaceChildren(...t.messages.map(m => el('li', { class: 'di-comment-message' }, [
      el('p', { class: 'di-comment-meta' }, [el('strong', { text: m.by || 'Someone' }), document.createTextNode(' · '), el('time', { datetime: m.at, text: whenText(m.at) })]),
      el('p', { class: 'di-comment-text', text: m.text })])));
    if (!t.messages.length) list.append(el('li', { class: 'di-hint', text: 'No messages yet.' }));
    resolveB.textContent = t.open ? 'Resolve' : 'Reopen';
    goB.hidden = !t.anchor;
    return t;
  }
  const act = (fn, said) => {
    error.textContent = '';
    const who = nameNow(bridge, name);
    if (!who) { error.textContent = 'Give your name first.'; name?.input.focus(); return false; }
    const r = fn(who);
    if (r && r.error) { error.textContent = r.error; return false; }
    if (name) bridge.rememberName(who);
    draw(); live.textContent = said; bridge.announce(said);
    return true;
  };
  form.addEventListener('submit', e => {
    e.preventDefault();
    if (!box.value.trim()) { error.textContent = 'Write a reply first.'; box.focus(); return; }
    if (act(who => bridge.reply(id, box.value, who), 'Reply added.')) { box.value = ''; box.focus(); }
  });
  resolveB.addEventListener('click', () => { const t = bridge.thread(id); act(who => bridge.resolve(id, !!t?.open, who), t?.open ? 'Resolved.' : 'Reopened.'); resolveB.focus(); });
  goB.addEventListener('click', () => { s.close({ focus: false }); bridge.goTo(id); });
  closeB.addEventListener('click', () => s.close());
  deleteB.addEventListener('click', () => { sure.hidden = false; sureNo.focus(); });
  sureNo.addEventListener('click', () => { sure.hidden = true; deleteB.focus(); });
  sureYes.addEventListener('click', () => {
    const r = bridge.remove(id);
    if (r && r.error) { error.textContent = r.error; sure.hidden = true; return; }
    s.close(); bridge.announce('Thread deleted.');
  });
  if (!bridge.canDelete) deleteB.hidden = true;
  if (!draw()) return null;
  s.show(box);
  return s.dialog;
}

/**
 * Tools → Comments…: every thread, filtered, with Show resolved; Enter or a click opens one.
 * @param {object} bridge  As openThread's, plus { threads() → threads, text() → the whole text, copyReport(report),
 *   showResolved: { get, set } }.
 */
export function openCommentsList(bridge) {
  const { el } = bridge;
  const s = shell(bridge, 'di-comment-list', 'Comments');
  const filter = el('input', { type: 'search', id: `di-cm-${s.n}-filter`, placeholder: 'Filter', 'aria-label': 'Filter comments by their words or who wrote them' });
  const resolved = el('input', { type: 'checkbox', id: `di-cm-${s.n}-resolved` });
  resolved.checked = !!bridge.showResolved.get();
  const copyB = el('button', { type: 'button', class: 'di-quiet', text: 'Copy report' });
  const closeB = el('button', { type: 'button', class: 'di-quiet', text: 'Close' });
  const count = el('p', { class: 'di-comment-count', role: 'status', 'aria-live': 'polite' });
  const list = el('ul', { class: 'di-comment-rows', 'aria-label': 'Comments, in the order of the text' });
  const bar = el('div', { class: 'di-comment-bar' }, [filter, el('label', { for: resolved.id, class: 'di-check' }, [resolved, document.createTextNode(' Show resolved')]), copyB]);
  s.dialog.append(s.h2, bar, count, list, el('div', { class: 'di-actions' }, [closeB]));

  function draw() {
    const all = bridge.threads(), want = filter.value.trim().toLowerCase();
    const shown = all.filter(t => (resolved.checked || t.open) && (!want || [bridge.quote(t), ...t.messages.map(m => m.by + ' ' + m.text)].join(' ').toLowerCase().includes(want)));
    count.textContent = all.length ? `${countText(all)}${shown.length !== all.length ? ` · ${shown.length} shown` : ''}` : 'No comments yet. Select some words, then Insert → Comment….';
    list.replaceChildren(...shown.map(t => {
      const q = bridge.quote(t), replies = t.messages.length - 1;
      const b = el('button', { type: 'button', class: 'di-comment-row' + (t.open ? '' : ' di-comment-resolved'), 'data-id': t.id }, [
        el('span', { class: 'di-comment-row-quote', text: t.anchor ? (t.anchor.point ? 'At a point' : `“${q}”`) : 'Its words were deleted' }),
        el('span', { class: 'di-comment-row-first', text: threadSummary(t, 90) }),
        el('span', { class: 'di-comment-row-meta', text: [replies > 0 && `${replies} repl${replies === 1 ? 'y' : 'ies'}`, !t.open && `resolved by ${t.resolved.by}`, t.messages.length && whenText(t.messages[t.messages.length - 1].at)].filter(Boolean).join(' · ') })]);
      b.addEventListener('click', () => { const d = openThread(bridge, t.id); if (d) d.addEventListener('close', () => { if (s.dialog.isConnected) { draw(); (list.querySelector(`[data-id="${CSS.escape(t.id)}"]`) || filter).focus(); } }); });
      return el('li', {}, [b]);
    }));
  }
  // Up and Down move between rows.
  list.addEventListener('keydown', e => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const rows = [...list.querySelectorAll('.di-comment-row')], i = rows.indexOf(document.activeElement);
    if (i < 0) return;
    e.preventDefault();
    rows[Math.max(0, Math.min(rows.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))].focus();
  });
  filter.addEventListener('input', draw);
  resolved.addEventListener('change', () => { bridge.showResolved.set(resolved.checked); draw(); });
  copyB.addEventListener('click', () => bridge.copyReport(commentsReport(bridge.text(), { resolved: resolved.checked, date: bridge.date })));
  closeB.addEventListener('click', () => s.close());
  draw();
  s.show(list.querySelector('.di-comment-row') || filter);
  return s.dialog;
}

/**
 * Highlight the commented words in the preview: every text node between a comment's two anchor spans is wrapped in
 * <mark class="di-comment-mark" data-di-comment="id">, nested where comments overlap (so overlapping stretches show
 * deeper); a point comment's span becomes a small marker. The first mark of each thread is the one a keyboard
 * reaches (tabindex 0, role button, named by its first message). Resolved threads aren't highlighted unless
 * `showResolved`. Text in maths (MathML, SVG) isn't wrapped.
 * @param {ParentNode} root  The preview.
 * @param {Array<object>} threads  findComments' threads.
 * @param {{ showResolved?: boolean }} [o]
 */
export function drawCommentMarks(root, threads, { showResolved = false } = {}) {
  if (!root || !root.querySelector('.di-comment-anchor')) return 0;
  const byId = new Map(threads.map(t => [t.id, t]));
  const label = t => (t ? `Comment, ${t.open ? 'open' : 'resolved'}: ${threadSummary(t, 100)}${t.messages.length > 1 ? `, ${t.messages.length - 1} repl${t.messages.length === 2 ? 'y' : 'ies'}` : ''}. Press Enter to open it.` : 'Comment');
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  const active = [], jobs = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (n.nodeType === 1) {
      if (!n.classList.contains('di-comment-anchor')) continue;
      const id = n.dataset.diComment, edge = n.dataset.diEdge;
      if (edge === 'start') active.push(id);
      else if (edge === 'end') { const i = active.lastIndexOf(id); if (i >= 0) active.splice(i, 1); }
      continue;
    }
    if (!active.length || !n.nodeValue.trim() || n.parentElement?.closest('math, svg, .katex-mathml')) continue;
    jobs.push([n, [...active]]);
  }
  const first = new Set();
  let count = 0;
  for (const [node, ids] of jobs) {
    let inner = node;
    for (const id of ids.slice().reverse()) {
      const t = byId.get(id), on = t && (t.open || showResolved);
      const mark = document.createElement('mark');
      mark.className = 'di-comment-mark' + (on ? '' : ' di-comment-quiet') + (t && !t.open ? ' di-comment-resolved' : '');
      mark.dataset.diComment = id;
      if (on && !first.has(id)) { first.add(id); mark.tabIndex = 0; mark.setAttribute('role', 'button'); mark.setAttribute('aria-label', label(t)); }
      inner.replaceWith(mark); mark.append(inner); inner = mark;
      count++;
    }
  }
  for (const span of root.querySelectorAll('.di-comment-anchor[data-di-edge="point"]')) {
    const t = byId.get(span.dataset.diComment), on = t && (t.open || showResolved);
    span.className = 'di-comment-point' + (on ? '' : ' di-comment-quiet');
    if (on) { span.tabIndex = 0; span.setAttribute('role', 'button'); span.setAttribute('aria-label', label(t)); }
    count++;
  }
  return count;
}

/** The preview without the editor's comment highlights: marks unwrapped, anchor and point spans removed. */
export function unmarkComments(root) {
  for (const m of root.querySelectorAll('mark.di-comment-mark')) m.replaceWith(...m.childNodes);
  for (const s of root.querySelectorAll('.di-comment-anchor, .di-comment-point')) s.remove();
  root.normalize?.();
  return root;
}
