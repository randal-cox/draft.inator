// draft.inator: the comment dialogs (Randal: "dialogs, not panels; show less; every dialog movable"). Three:
//   openNewComment   Insert → Comment… (⌘⌥M, Ctrl+Alt+M): the selected words, a box for the first message, Comment.
//   openThread       a highlighted stretch, a comment chip, or a row of the list: the messages, a Reply box,
//                    Resolve or Reopen, and Delete thread.
//   openSuggest      Insert → Suggest a change…: the selected words in a box to edit, and why (suggest.js).
//   openCommentsList Tools → Comments…, or the status line's "3 comments": a button bar, a filter, Urgent only and
//                    Show resolved (toggle buttons), and the list; Copy report; Go through them.
//   openCommentWalk  the comments bar (not a dialog), above the text: one open comment at a time, its words selected,
//                    with Reply…, Resolve (then the next), Previous, Next, and how many are left.
// And drawCommentMarks, which highlights the commented words in the preview between the empty anchor spans
// renderArticle({ comments: 'mark' }) leaves. Every dialog is a <dialog> named by its <h2>, built whole before
// showModal(), which the editor's watchDialogs (floating.js) makes movable by that heading, as every dialog is: drag
// it, or focus it and use the arrow keys (Shift for bigger steps). Nothing here changes the text: the editor's
// bridge does, through comments.js. Plain browser JavaScript, no inline handlers, no style attributes (positions are
// set through the CSSOM, which a strict security policy allows).

import { threadSummary, whenText, countText, commentsReport, parseMessage, messagePlain, suggestSays, decidedAs, URGENT } from './comments.js';
import { suggestionParts } from './suggest.js';
import { personOf } from './people.js';

let uid = 0;
const cap = s => s[0].toUpperCase() + s.slice(1);

/**
 * A message's Markdown (the safe subset parseMessage reads) as DOM nodes: one <p> per paragraph, with <em>, <strong>,
 * <code>, <br>, and <a href rel="noopener noreferrer" target="_blank"> (http and https only) inside. Built node by node
 * with text nodes for every word; never innerHTML, so nothing in a message can become markup.
 * @param {string} text
 * @param {Document} [doc]
 * @returns {HTMLElement[]}
 */
export function messageNodes(text, doc = document) {
  const build = (nodes, into) => {
    for (const n of nodes) {
      if (n.type === 'text') into.append(doc.createTextNode(n.text));
      else if (n.type === 'br') into.append(doc.createElement('br'));
      else if (n.type === 'code') { const c = doc.createElement('code'); c.textContent = n.text; into.append(c); }
      else if (n.type === 'em' || n.type === 'strong') { const e = doc.createElement(n.type); build(n.children, e); into.append(e); }
      else if (n.type === 'link') {
        const a = doc.createElement('a');
        a.setAttribute('href', n.href); a.setAttribute('rel', 'noopener noreferrer'); a.setAttribute('target', '_blank');
        build(n.children, a); into.append(a);
      }
    }
    return into;
  };
  return parseMessage(text).map(p => build(p, doc.createElement('p')));
}

/**
 * A small round avatar for a person (people.js personOf): their picture, as an <img> with the host's address (the
 * host's security policy must allow it in img-src), or their initials on their color; a model's is square-cornered
 * with a mark. Decorative (aria-hidden): the name beside it says who. A picture that fails to load gives way to the
 * initials. A host's own color is set through the CSSOM (a custom property), never a style attribute.
 * @param {{ name, initials, color, avatar, model }} p
 * @param {Document} [doc]
 */
export function avatarNode(p, doc = document) {
  const span = doc.createElement('span');
  const color = typeof p.color === 'number' ? p.color : 0;
  span.className = `di-avatar di-avatar-c${color}` + (p.model ? ' di-avatar-model' : '');
  span.setAttribute('aria-hidden', 'true');
  if (typeof p.color === 'string' && globalThis.CSS?.supports?.('color', p.color)) { span.classList.add('di-avatar-own'); span.style.setProperty('--di-avatar-bg', p.color); }
  const initials = () => { const i = doc.createElement('span'); i.className = 'di-avatar-initials'; i.textContent = p.initials; return i; };
  if (p.avatar) {
    const img = doc.createElement('img');
    img.className = 'di-avatar-img';
    img.setAttribute('alt', '');
    img.setAttribute('decoding', 'async');
    img.setAttribute('referrerpolicy', 'no-referrer');
    img.addEventListener('error', () => { img.replaceWith(initials()); span.classList.remove('di-avatar-pic'); }, { once: true });
    img.setAttribute('src', p.avatar);
    span.classList.add('di-avatar-pic');
    span.append(img);
  } else span.append(initials());
  return span;
}

// The author of a message (or a thread's first): an avatar and the name, as the host knows them. A model says so in
// words too, for screen readers (the avatar's mark is decorative).
export function authorNode(bridge, by, actor, nameTag = 'strong') {
  const p = (bridge.person || (b => personOf(b, null, actor)))(by, actor);
  const name = bridge.el(nameTag, { class: 'di-comment-author', text: p.name });
  return bridge.el('span', { class: 'di-comment-who' }, [avatarNode(p), name, p.model && bridge.el('span', { class: 'di-sr', text: ' (model)' })].filter(Boolean));
}

/**
 * What a suggestion changes, to look at: the words taken out struck through, the new ones underlined, the rest plain.
 * A screen reader gets it in a sentence instead.
 */
export function changeNode(bridge, { was, text }, { said = true } = {}) {
  const { el } = bridge;
  const nodes = suggestionParts(was, text).map(p => (p.type === 'same' ? document.createTextNode(p.text) : el(p.type, { text: p.text })));
  return el('div', { class: 'di-suggest-change' }, [said && el('span', { class: 'di-sr', text: suggestSays({ was, text }, 400) }), el('span', { 'aria-hidden': 'true' }, nodes)].filter(Boolean));
}

// A small toggle button (aria-pressed), styled like the bar's Copy report: Mark urgent, Urgent only, Show resolved.
function toggle(bridge, { label, icon, pressed = false, cls = '', show = true }) {
  const b = bridge.el('button', { type: 'button', class: 'di-quiet di-toggle ' + cls, 'aria-pressed': String(!!pressed), title: label },
    [icon && bridge.icon?.(icon), bridge.el('span', { class: show ? 'di-toggle-label' : 'di-sr', text: label })].filter(Boolean));
  b.pressed = () => b.getAttribute('aria-pressed') === 'true';
  b.set = v => b.setAttribute('aria-pressed', String(!!v));
  return b;
}

// A dialog shell: <dialog> named by its <h2>, closed and removed on Escape or close().
function shell(bridge, cls, title) {
  const { el } = bridge, n = ++uid;
  const h2 = el('h2', { id: `di-cm-${n}-h`, text: title });
  const dialog = el('dialog', { class: 'di-dialog di-comment-dialog ' + cls, 'aria-labelledby': h2.id });
  // Where the keyboard was, a mark on a page included (Pages is a shadow root): closing goes back there.
  const active = r => { const a = r.activeElement; return a?.classList.contains('di-pages') && a.shadowRoot?.activeElement || a; };
  const opener = active(document);
  let closed = false;
  const close = ({ focus = true } = {}) => {
    if (closed) return; closed = true;
    if (dialog.open) dialog.close();
    dialog.remove();
    if (!focus) return;
    if (opener?.isConnected && opener !== document.body) opener.focus({ preventScroll: true });
    if (active(document) !== opener || opener === document.body) bridge.focus();   // gone, or hidden since (a menu's item)
  };
  dialog.addEventListener('cancel', e => { e.preventDefault(); close(); });
  return { dialog, h2, n, close, show: (focusOn) => { bridge.root.append(dialog); dialog.showModal(); (focusOn || h2).focus(); } };   // watchDialogs (floating.js) makes it movable as it opens
}

// Who is writing: the app's actor (the `actor` option) when it says; else the name given here before, remembered in
// this browser, said as "As Ada · Change" rather than asked again (Randal, round 3: resolving asked for a name each
// time); a name field only when neither is known, or after Change.
function nameField(bridge, n) {
  if (bridge.who()) return null;
  const { el } = bridge;
  const input = el('input', { type: 'text', id: `di-cm-${n}-name`, autocomplete: 'name', maxlength: '120', spellcheck: 'false', 'data-gramm': 'false', 'data-gramm_editor': 'false', 'data-enable-grammarly': 'false' });
  const kept = bridge.rememberedName() || '';
  input.value = kept;
  const field = el('div', { class: 'di-comment-name', hidden: !!kept }, [el('label', { for: input.id, text: 'Your name' }), input]);
  const change = el('button', { type: 'button', class: 'di-link-button', text: 'Change', 'aria-label': `Change the name (now ${kept})` });
  const as = kept ? el('p', { class: 'di-comment-as' }, [document.createTextNode(`As ${kept} · `), change]) : null;
  change.addEventListener('click', () => { as.hidden = true; field.hidden = false; input.focus(); input.select(); });
  return { input, row: el('div', {}, [as, field].filter(Boolean)), show: () => { if (as) as.hidden = true; field.hidden = false; } };
}
const nameNow = (bridge, f) => bridge.who() || (f && f.input.value.trim()) || '';

/**
 * Insert → Comment…: the first message for the words selected (or a point, with none).
 * @param {object} bridge  The editor's: { el, root, who(), rememberedName(), rememberName(name), add(words, name) →
 *   { id } | { error } (a third argument, tags: ['urgent'] when marked), open(id), announce, focus, quote (the
 *   selected words, or ''), and optionally person(by, actor) → people.js personOf, icon(name) → an <svg>, and
 *   writingBox(textarea) (the editor's Grammarly setting) }.
 */
export function openNewComment(bridge) {
  const { el } = bridge;
  const s = shell(bridge, 'di-comment-new', 'Comment');
  const box = el('textarea', { id: `di-cm-${s.n}-text`, rows: '4' });
  bridge.writingBox?.(box);
  const error = el('p', { class: 'di-error', role: 'alert' });
  const name = nameField(bridge, s.n);
  const urgent = toggle(bridge, { label: 'Mark urgent', icon: 'flag', cls: 'di-comment-urgent-toggle', show: false });
  const cancel = el('button', { type: 'button', class: 'di-quiet', text: 'Cancel' });
  const ok = el('button', { type: 'submit', class: 'di-primary', text: 'Comment' });
  const form = el('form', { method: 'dialog' }, [s.h2,
    bridge.quote ? el('blockquote', { class: 'di-comment-quote', text: bridge.quote }) : el('p', { class: 'di-hint', text: 'At the cursor.' }),
    el('label', { for: box.id, text: 'Your comment' }), box, name && name.row, error,
    el('div', { class: 'di-actions' }, [urgent, el('span', { class: 'di-spacer' }), cancel, ok])].filter(Boolean));
  s.dialog.append(form);
  cancel.addEventListener('click', () => s.close());
  urgent.addEventListener('click', () => urgent.set(!urgent.pressed()));
  form.addEventListener('submit', e => {
    e.preventDefault();
    const who = nameNow(bridge, name);
    if (!who) { error.textContent = 'Give your name.'; name?.show(); name?.input.focus(); return; }
    if (!box.value.trim()) { error.textContent = 'Write something first.'; box.focus(); return; }
    const r = bridge.add(box.value, who, urgent.pressed() ? [URGENT] : []);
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
 * Insert → Suggest a change…: the selected words (as Markdown) in a box to edit, and a reason if there is one. Nothing
 * changes in the article until someone accepts it.
 * @param {object} bridge  As openNewComment's, with `was` (the words selected, '' at a point) and add(to, why, name) →
 *   { id } | { error }.
 */
export function openSuggest(bridge) {
  const { el } = bridge, was = bridge.was;
  const s = shell(bridge, 'di-suggest-new', was ? 'Suggest a change' : 'Suggest words to add');
  const box = el('textarea', { id: `di-cm-${s.n}-to`, rows: String(Math.min(10, Math.max(3, Math.ceil(was.length / 60) + 1))) });
  box.value = was;
  const why = el('input', { type: 'text', id: `di-cm-${s.n}-why`, autocomplete: 'off' });
  for (const b of [box, why]) bridge.writingBox?.(b);
  const shows = el('div', { class: 'di-suggest-shows', 'aria-hidden': 'true' });
  const name = nameField(bridge, s.n), error = el('p', { class: 'di-error', role: 'alert' });
  const cancel = el('button', { type: 'button', class: 'di-quiet', text: 'Cancel' });
  const ok = el('button', { type: 'submit', class: 'di-primary', text: 'Suggest' });
  const hint = el('p', { class: 'di-hint', id: `di-cm-${s.n}-hint`, text: was ? 'Edit the words, or clear the box to suggest taking them out. The article stays as it is until someone accepts.' : 'They go in at the cursor if someone accepts. Until then the article stays as it is.' });
  box.setAttribute('aria-describedby', hint.id);
  const form = el('form', { method: 'dialog' }, [s.h2, el('label', { for: box.id, text: was ? 'The words, as you would have them' : 'The words to add' }), box, hint, shows,
    el('label', { for: why.id, text: 'Why (optional)' }), why, name && name.row, error, el('div', { class: 'di-actions' }, [el('span', { class: 'di-spacer' }), cancel, ok])].filter(Boolean));
  s.dialog.append(form);
  const draw = () => { const on = box.value !== was; shows.hidden = !on; ok.disabled = !on; shows.replaceChildren(...(on ? [changeNode(bridge, { was, text: box.value }, { said: false })] : [])); };
  box.addEventListener('input', () => { error.textContent = ''; draw(); });
  cancel.addEventListener('click', () => s.close());
  form.addEventListener('submit', e => {
    e.preventDefault();
    const who = nameNow(bridge, name);
    if (!who) { error.textContent = 'Give your name.'; name?.show(); name?.input.focus(); return; }
    const r = bridge.add(box.value, why.value, who);
    if (r.error) { error.textContent = r.error; box.focus(); return; }
    if (name) bridge.rememberName(who);
    s.close({ focus: false });
    bridge.announce('Suggestion added. The article is unchanged until it is accepted.');
    bridge.focus();
  });
  draw();
  s.show(box);
  return s.dialog;
}

/**
 * A thread: its words, messages, Reply, Resolve or Reopen, and Delete thread.
 * @param {object} bridge  { el, root, who(), rememberedName(), rememberName(name), thread(id) → thread | null,
 *   quote(thread), reply(id, words, name), resolve(id, resolved, name), remove(id), tag(id, tag, on), goTo(id),
 *   announce, focus, canDelete?, person?, icon?, writingBox?; and for suggestions, accept(id, name, force) and
 *   reject(id, name), left out where the reader may not decide them }. Each action returns { error } or {}.
 * @param {string} id
 */
export function openThread(bridge, id) {
  const { el } = bridge;
  const s = shell(bridge, 'di-comment-thread', 'Comment');
  const quote = el('blockquote', { class: 'di-comment-quote' });
  const state = el('p', { class: 'di-comment-state' });
  const list = el('ol', { class: 'di-comment-messages', 'aria-label': 'Messages, oldest first' });
  const box = el('textarea', { id: `di-cm-${s.n}-reply`, rows: '3' });
  bridge.writingBox?.(box);
  const name = nameField(bridge, s.n);
  const urgent = toggle(bridge, { label: 'Mark urgent', icon: 'flag', cls: 'di-comment-urgent-toggle', show: false });
  const error = el('p', { class: 'di-error', role: 'alert' });
  const live = el('p', { class: 'di-sr', role: 'status', 'aria-live': 'polite' });
  const replyB = el('button', { type: 'submit', class: 'di-primary', text: 'Reply' });
  const resolveB = el('button', { type: 'button', class: 'di-quiet' });
  // A suggestion is decided, not resolved: Accept puts its words in, Reject leaves the article's.
  const acceptB = el('button', { type: 'button', class: 'di-primary', text: 'Accept' }), rejectB = el('button', { type: 'button', class: 'di-quiet', text: 'Reject' });
  const change = el('div', { class: 'di-suggest-of', hidden: true });
  let force = false;
  const goB = el('button', { type: 'button', class: 'di-quiet', text: 'Show in the text' });
  const deleteB = el('button', { type: 'button', class: 'di-quiet di-comment-delete', text: 'Delete thread…' });
  const closeB = el('button', { type: 'button', class: 'di-quiet', text: 'Close' });
  const sure = el('div', { class: 'di-comment-confirm', role: 'group', 'aria-label': 'Delete this thread?', hidden: true }, [
    el('span', { text: 'Delete the whole thread? The commented words stay.' }),
    el('button', { type: 'button', class: 'di-danger', text: 'Delete' }), el('button', { type: 'button', class: 'di-quiet', text: 'Keep it' })]);
  const [sureYes, sureNo] = sure.querySelectorAll('button');
  const form = el('form', { method: 'dialog', class: 'di-comment-reply' }, [el('label', { for: box.id, text: 'Reply' }), box, name && name.row, error,
    el('div', { class: 'di-actions' }, [deleteB, goB, resolveB, el('span', { class: 'di-spacer' }), closeB, replyB, rejectB, acceptB])].filter(Boolean));
  s.dialog.append(s.h2, quote, change, el('div', { class: 'di-comment-head' }, [state, urgent]), list, form, sure, live);

  function draw() {
    const t = bridge.thread(id);
    if (!t) { s.close(); bridge.announce('That comment is gone.'); return null; }
    const q = bridge.quote(t);
    const sg = t.suggest, deciding = !!sg && t.open;
    quote.hidden = !q || !!sg; quote.textContent = q;
    change.hidden = !sg; change.replaceChildren(...(sg ? [changeNode(bridge, sg)] : []));
    acceptB.hidden = !deciding || !bridge.accept; rejectB.hidden = !deciding || !bridge.reject;
    resolveB.hidden = deciding || !!sg?.accepted;
    replyB.className = acceptB.hidden ? 'di-primary' : 'di-quiet';
    s.h2.textContent = sg ? (t.anchor ? 'Suggested change' : 'Suggested change (its words were deleted)') : t.anchor ? (t.anchor.point ? 'Comment at a point' : 'Comment') : 'Comment (its words were deleted)';
    state.textContent = t.open ? `Open · ${t.messages.length} message${t.messages.length === 1 ? '' : 's'}`
      : `${cap(decidedAs(t))} by ${t.resolved.by || 'someone'}${t.resolved.at ? `, ${whenText(t.resolved.at)}` : ' (when isn\'t known)'}`;
    state.classList.toggle('di-comment-resolved', !t.open);
    if (deciding) state.textContent = bridge.accept ? 'Open · the article keeps its own words until you accept' : 'Open · waiting for someone to accept or reject it';
    list.replaceChildren(...t.messages.map(m => el('li', { class: 'di-comment-message' }, [
      el('p', { class: 'di-comment-meta' }, [authorNode(bridge, m.by || 'Someone', m.actor), document.createTextNode(' · '), el('time', { datetime: m.at, text: whenText(m.at) })]),
      el('div', { class: 'di-comment-text' }, messageNodes(m.text))])));
    urgent.set(t.urgent);
    if (!t.messages.length) list.append(el('li', { class: 'di-hint', text: 'No messages yet.' }));
    resolveB.textContent = t.open ? 'Resolve' : 'Reopen';
    goB.hidden = !t.anchor;
    return t;
  }
  const act = (fn, said) => {
    error.textContent = '';
    const who = nameNow(bridge, name);
    if (!who) { error.textContent = 'Give your name first.'; name?.show(); name?.input.focus(); return false; }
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
  urgent.addEventListener('click', () => {
    error.textContent = '';
    const on = !urgent.pressed(), r = bridge.tag(id, URGENT, on);
    if (r && r.error) { error.textContent = r.error; return; }
    draw(); const said = on ? 'Marked urgent.' : 'No longer urgent.'; live.textContent = said; bridge.announce(said);
  });
  if (!bridge.tag) urgent.hidden = true;
  const decide = (fn, said) => {
    error.textContent = '';
    const who = nameNow(bridge, name);
    if (!who) { error.textContent = 'Give your name first.'; name?.show(); name?.input.focus(); return; }
    const r = fn(who);
    if (r && r.error) {
      error.textContent = r.error;
      // The words changed since: say so, and let the reader say again that it should go in.
      if (r.stale && bridge.thread(id)?.anchor) { force = true; acceptB.textContent = 'Replace them anyway'; error.textContent += ` Now: “${bridge.quote(bridge.thread(id))}”.`; }
      return;
    }
    if (name) bridge.rememberName(who);
    s.close(); bridge.announce(said);
  };
  acceptB.addEventListener('click', () => decide(who => bridge.accept(id, who, force), 'Accepted. The words are in the article.'));
  rejectB.addEventListener('click', () => decide(who => bridge.reject(id, who), 'Rejected. The article is unchanged.'));
  // Resolving is the end of a thread: the dialog closes with it (Randal, round 3). Reopening keeps it open, to reply.
  resolveB.addEventListener('click', () => {
    const t = bridge.thread(id), resolving = !!t?.open;
    if (!act(who => bridge.resolve(id, resolving, who), resolving ? 'Resolved.' : 'Reopened.')) return;
    if (resolving) s.close(); else resolveB.focus();
  });
  // Show in the text: the words selected, with this comment's Reply and Resolve kept at hand (the comments bar,
  // openCommentWalk) where the editor has it.
  goB.addEventListener('click', () => { s.close({ focus: false }); (bridge.walk || bridge.goTo)(id); });
  closeB.addEventListener('click', () => s.close());
  deleteB.addEventListener('click', () => { sure.hidden = false; sureNo.focus(); });
  sureNo.addEventListener('click', () => { sure.hidden = true; deleteB.focus(); });
  sureYes.addEventListener('click', () => {
    const r = bridge.remove(id);
    if (r && r.error) { error.textContent = r.error; sure.hidden = true; return; }
    s.close(); bridge.announce('Thread deleted.');
  });
  if (!bridge.canDelete) deleteB.hidden = true;
  const t0 = draw();
  if (!t0) return null;
  s.show(t0.suggest && t0.open ? s.h2 : box);
  return s.dialog;
}

/**
 * Tools → Comments…: every thread, filtered, with Urgent only and Show resolved; Enter or a click opens one.
 * @param {object} bridge  As openThread's, plus { threads() → threads, text() → the whole text, copyReport(report),
 *   showResolved: { get, set } }.
 */
export function openCommentsList(bridge) {
  const { el } = bridge;
  const s = shell(bridge, 'di-comment-list', 'Comments');
  const filter = el('input', { type: 'search', id: `di-cm-${s.n}-filter`, placeholder: 'Filter', 'aria-label': 'Filter comments by their words or who wrote them' });
  // Urgent only and Show resolved: toggle buttons (aria-pressed), like the bar's Copy report.
  const urgentOnly = toggle(bridge, { label: 'Urgent only', icon: 'flag', cls: 'di-comment-urgent-only' });
  const resolved = toggle(bridge, { label: 'Show resolved', pressed: !!bridge.showResolved.get(), cls: 'di-comment-show-resolved' });
  const copyB = el('button', { type: 'button', class: 'di-quiet', text: 'Copy report' });
  const closeB = el('button', { type: 'button', class: 'di-quiet', text: 'Close' });
  // Going through many (Randal, round 3): one at a time in the text, Resolve or Reply, then the next, with a count left.
  const walkB = el('button', { type: 'button', class: 'di-primary di-comment-walk-start', text: 'Go through them' });
  const count = el('p', { class: 'di-comment-count', role: 'status', 'aria-live': 'polite' });
  const list = el('ul', { class: 'di-comment-rows', 'aria-label': 'Comments, in the order of the text' });
  const bar = el('div', { class: 'di-comment-bar' }, [filter, urgentOnly, resolved, copyB]);
  s.dialog.append(s.h2, bar, count, list, el('div', { class: 'di-actions' }, [closeB, bridge.walk ? walkB : null].filter(Boolean)));
  // A thread opened from here: Show in the text leaves the list for the comments bar, on that thread.
  const fromList = { ...bridge, walk: bridge.walk ? id => { s.close({ focus: false }); bridge.walk(id, { only: shownNow().map(t => t.id) }); } : null };
  let shownNow = () => [];

  function draw() {
    const all = bridge.threads(), want = filter.value.trim().toLowerCase();
    const shown = all.filter(t => (resolved.pressed() || t.open) && (!urgentOnly.pressed() || t.urgent) &&
      (!want || [bridge.quote(t), t.suggest?.text || '', ...t.tags, ...t.messages.map(m => m.by + ' ' + m.text + ' ' + messagePlain(m.text))].join(' ').toLowerCase().includes(want)));
    shownNow = () => shown;
    walkB.hidden = !shown.some(t => t.open && t.anchor);
    walkB.textContent = `Go through ${shown.filter(t => t.open && t.anchor).length} open`;
    count.textContent = all.length ? `${countText(all)}${shown.length !== all.length ? ` · ${shown.length} shown` : ''}` : 'No comments yet. Select some words, then Insert → Comment….';
    list.replaceChildren(...shown.map(t => {
      const q = bridge.quote(t), replies = t.messages.length - 1, m0 = t.messages[0];
      const first = m0 ? messagePlain(m0.text) : '';
      const b = el('button', { type: 'button', class: 'di-comment-row' + (t.open ? '' : ' di-comment-resolved') + (t.urgent ? ' di-comment-urgent' : ''), 'data-id': t.id }, [
        el('span', { class: 'di-comment-row-quote' }, [t.urgent && el('span', { class: 'di-comment-flag', title: 'Urgent' }, [bridge.icon?.('flag'), el('span', { class: 'di-sr', text: 'Urgent: ' })].filter(Boolean)),
          t.suggest ? changeNode(bridge, t.suggest) : document.createTextNode(t.anchor ? (t.anchor.point ? 'At a point' : `“${q}”`) : 'Its words were deleted')].filter(Boolean)),
        m0 ? el('span', { class: 'di-comment-row-first' }, [authorNode(bridge, m0.by || 'Someone', m0.actor, 'span'),
          el('span', { class: 'di-comment-row-words', text: first.length > 90 ? first.slice(0, 89).trimEnd() + '…' : first })])
          : el('span', { class: 'di-comment-row-first', text: threadSummary(t, 90) }),
        el('span', { class: 'di-comment-row-meta', text: [replies > 0 && `${replies} repl${replies === 1 ? 'y' : 'ies'}`, !t.open && `${decidedAs(t)} by ${t.resolved.by}`, t.messages.length && whenText(t.messages[t.messages.length - 1].at)].filter(Boolean).join(' · ') })]);
      b.addEventListener('click', () => {
        const at = shown.indexOf(t), d = openThread(fromList, t.id);
        // Back in the list: on this row, or, when it's gone (resolved, with resolved hidden), the one that took its place.
        if (d) d.addEventListener('close', () => { if (s.dialog.isConnected) { draw(); const rows = [...list.querySelectorAll('.di-comment-row')]; (list.querySelector(`[data-id="${CSS.escape(t.id)}"]`) || rows[Math.min(at, rows.length - 1)] || filter).focus(); } });
      });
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
  resolved.addEventListener('click', () => { resolved.set(!resolved.pressed()); bridge.showResolved.set(resolved.pressed()); draw(); });
  urgentOnly.addEventListener('click', () => { urgentOnly.set(!urgentOnly.pressed()); draw(); });
  copyB.addEventListener('click', () => bridge.copyReport(commentsReport(bridge.text(), { resolved: resolved.pressed(), date: bridge.date })));
  closeB.addEventListener('click', () => s.close());
  walkB.addEventListener('click', () => {
    const ids = shownNow().filter(t => t.open && t.anchor).map(t => t.id);
    if (!ids.length) return;
    s.close({ focus: false });
    bridge.walk(ids[0], { only: ids });
  });
  draw();
  s.show(list.querySelector('.di-comment-row') || filter);
  return s.dialog;
}

/**
 * The comments bar: open comments one at a time, in the order of the text, each one's words selected in the text, with
 * Reply…, Resolve, Previous, and Next, and how many are left (Randal, round 3: Show in the text lost Resolve and
 * Reply; going through many should be a clean-up flow). Not a dialog: it sits above the text, which stays usable.
 * Resolve moves on to the next open one; the last resolved, it says so and closes.
 * @param {object} bridge  As openThread's (threads, thread, quote, resolve, who, goTo, announce, el), plus { close() }
 *   (the editor takes the bar away).
 * @param {string} id  The comment to start at.
 * @param {{ only?: string[] }} [o]  Only these threads (the list's filter), in the text's order.
 * @returns {{ element: HTMLElement, show(id), refresh(), close() }}
 */
export function openCommentWalk(bridge, id, { only = null } = {}) {
  const { el } = bridge;
  const n = ++uid;
  const pos = el('p', { class: 'di-comment-walk-pos', id: `di-cmw-${n}-pos` });
  const words = el('p', { class: 'di-comment-walk-words' });
  const live = el('p', { class: 'di-sr', role: 'status', 'aria-live': 'polite' });
  const prevB = el('button', { type: 'button', class: 'di-quiet', text: 'Previous' });
  const nextB = el('button', { type: 'button', class: 'di-quiet', text: 'Next' });
  const replyB = el('button', { type: 'button', class: 'di-quiet', text: 'Reply…' });
  const resolveB = el('button', { type: 'button', class: 'di-primary', text: 'Resolve', 'aria-describedby': pos.id });
  const rejectB = el('button', { type: 'button', class: 'di-quiet', text: 'Reject', 'aria-describedby': pos.id, hidden: true });
  const doneB = el('button', { type: 'button', class: 'di-quiet', text: 'Done' });
  const element = el('div', { class: 'di-comment-walk', role: 'region', 'aria-label': 'Going through comments' },
    [el('div', { class: 'di-comment-walk-text' }, [pos, words]), el('div', { class: 'di-actions' }, [prevB, nextB, replyB, rejectB, resolveB, doneB]), live]);
  let current = id;
  const keep = only ? new Set(only) : null;
  const open = () => bridge.threads().filter(t => t.open && t.anchor && (!keep || keep.has(t.id)));
  const say = m => { live.textContent = ''; setTimeout(() => { live.textContent = m; }, 30); bridge.announce?.(m); };
  function show(to, { focus = true } = {}) {
    const all = open();
    if (!all.length) { finish('No open comments left.'); return; }
    let i = all.findIndex(t => t.id === to);
    if (i < 0) i = 0;
    const t = all[i];
    current = t.id;
    const q = bridge.quote(t), m0 = t.messages[0];
    const sg = t.suggest;
    resolveB.textContent = sg ? 'Accept' : 'Resolve'; resolveB.hidden = !!sg && !bridge.accept; rejectB.hidden = !sg || !bridge.reject;
    pos.textContent = `${sg ? 'Suggestion' : 'Comment'} ${i + 1} of ${all.length} open${t.urgent ? ' (urgent)' : ''}${q ? ` · on “${q.length > 60 ? q.slice(0, 59) + '…' : q}”` : ''}`;
    const first = m0 ? messagePlain(m0.text) : '';
    words.replaceChildren(...(m0 ? [authorNode(bridge, m0.by || 'Someone', m0.actor), document.createTextNode(`: ${first.length > 160 ? first.slice(0, 159).trimEnd() + '…' : first}`),
      t.messages.length > 1 ? document.createTextNode(` (${t.messages.length - 1} repl${t.messages.length === 2 ? 'y' : 'ies'})`) : null].filter(Boolean) : []));
    if (sg) words.prepend(changeNode(bridge, sg));
    prevB.disabled = i === 0; nextB.disabled = i === all.length - 1;
    bridge.goTo(t.id);
    if (focus) (resolveB.hidden ? replyB : resolveB).focus();
  }
  function step(d) {
    const all = open(), i = all.findIndex(t => t.id === current);
    const t = all[Math.max(0, Math.min(all.length - 1, i + d))];
    if (t) { show(t.id); say(pos.textContent); }
  }
  function finish(said) { bridge.close?.(); say(said); bridge.focus?.(); }
  prevB.addEventListener('click', () => step(-1));
  nextB.addEventListener('click', () => step(1));
  doneB.addEventListener('click', () => finish('Done going through comments.'));
  element.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); finish('Done going through comments.'); } });
  replyB.addEventListener('click', () => {
    const d = openThread({ ...bridge, walk: to => show(to) }, current);
    if (d) d.addEventListener('close', () => { if (element.isConnected) show(open().some(t => t.id === current) ? current : nextAfter(current)); });
  });
  // The one after a thread, in the text's order, among those still open (or the last one, at the end).
  const order = () => bridge.threads().filter(t => t.anchor && (!keep || keep.has(t.id))).map(t => t.id);
  const nextAfter = was => { const ids = order(), at = ids.indexOf(was), all = open().map(t => t.id); return ids.slice(at + 1).find(x => all.includes(x)) || all[all.length - 1]; };
  resolveB.addEventListener('click', () => {
    const who = bridge.who() || bridge.rememberedName?.() || '';
    if (!who) { replyB.click(); return; }   // no name known yet: the thread asks, once
    settle(who, bridge.thread(current)?.suggest ? 'Accepted' : 'Resolved');
  });
  rejectB.addEventListener('click', () => {
    const who = bridge.who() || bridge.rememberedName?.() || '';
    if (who) settle(who, 'Rejected'); else replyB.click();
  });
  function settle(who, how) {
    const was = current, r = how === 'Accepted' ? bridge.accept(was, who) : how === 'Rejected' ? bridge.reject(was, who) : bridge.resolve(was, true, who);
    if (r && r.error) { say(r.error); if (r.stale) replyB.click(); return; }   // its words changed since: the thread asks
    const left = open().length;
    if (!left) { finish(`${how}. No open comments left.`); return; }
    show(nextAfter(was));
    say(`${how}. ${left} open left. ${pos.textContent}`);
  }
  show(id, { focus: false });
  return { element, show, refresh: () => show(current, { focus: false }), close: () => element.remove(), focusFirst: () => resolveB.focus() };
}

/**
 * Highlight the commented words in the preview: every text node between a comment's two anchor spans is wrapped in
 * <mark class="di-comment-mark" data-di-comment="id">, nested where comments overlap (so overlapping stretches show
 * deeper); a point comment's span becomes a small marker. The first mark of each thread is the one a keyboard
 * reaches (tabindex 0, role button, named by its first message). Resolved threads aren't highlighted unless
 * `showResolved`. Text in math (MathML, SVG) isn't wrapped.
 * @param {ParentNode} root  The preview.
 * @param {Array<object>} threads  findComments' threads.
 * @param {{ showResolved?: boolean, words?: boolean }} [o]  `words`: an open suggestion's own words shown after the ones
 *   they would replace (Web only: on a page they would move the lines).
 */
export function drawCommentMarks(root, threads, { showResolved = false, words = false } = {}) {
  if (!root || !root.querySelector('.di-comment-anchor')) return 0;
  const byId = new Map(threads.map(t => [t.id, t]));
  const label = t => (t ? `${t.suggest ? 'Suggestion' : 'Comment'}, ${t.open ? 'open' : decidedAs(t)}${t.urgent ? ', urgent' : ''}: ${threadSummary(t, 100)}${t.messages.length > 1 ? `, ${t.messages.length - 1} repl${t.messages.length === 2 ? 'y' : 'ies'}` : ''}. Press Enter to open it.` : 'Comment');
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
      if (on && t.open && t.suggest) mark.classList.add('di-suggest-del');
      mark.dataset.diComment = id;
      if (on && !first.has(id)) { first.add(id); mark.tabIndex = 0; mark.setAttribute('role', 'button'); mark.setAttribute('aria-label', label(t)); if (t.urgent) mark.classList.add('di-comment-urgent'); }
      inner.replaceWith(mark); mark.append(inner); inner = mark;
      count++;
    }
  }
  for (const span of root.querySelectorAll('.di-comment-anchor[data-di-edge="point"]')) {
    const t = byId.get(span.dataset.diComment), on = t && (t.open || showResolved);
    span.className = 'di-comment-point' + (on ? '' : ' di-comment-quiet') + (on && t.urgent ? ' di-comment-urgent' : '');
    if (on) { span.tabIndex = 0; span.setAttribute('role', 'button'); span.setAttribute('aria-label', label(t)); }
    count++;
  }
  if (words) for (const t of threads) {
    if (!t.open || !t.suggest?.text) continue;
    const at = [...root.querySelectorAll(`[data-di-comment="${CSS.escape(t.id)}"]`)].filter(n => ['end', 'point'].includes(n.dataset.diEdge)).pop();
    if (!at) continue;
    const ins = document.createElement('ins'), said = messagePlain(t.suggest.text);
    ins.className = 'di-suggest-ins'; ins.setAttribute('aria-hidden', 'true');   // the mark's name says it
    ins.textContent = said.length > 300 ? said.slice(0, 299).trimEnd() + '…' : said;
    at.after(ins);
  }
  return count;
}

/**
 * The highlights in Pages layout, on the screen only (print takes the marks out). Nothing here takes any room, so the
 * lines and pages break just where they print. The paper is white in a dark theme too, so the colors are fixed.
 */
export const PAGE_COMMENT_CSS = `
.di-sheet mark.di-comment-mark:not(.di-comment-quiet) { background: rgb(234 179 8 / .22); box-shadow: inset 0 -1.5px #b7791f; cursor: pointer; position: relative; }
.di-sheet mark.di-suggest-del { text-decoration: line-through; }
.di-sheet mark.di-comment-mark.di-comment-resolved:not(.di-comment-quiet) { background: none; }
.di-sheet .di-comment-point { position: relative; }
.di-sheet .di-comment-point:not(.di-comment-quiet)::before { content: ""; position: absolute; left: -.35em; top: -.5em; width: .7em; height: .7em; border-radius: 50% 50% 50% 0; background: #b7791f; cursor: pointer; }
.di-sheet .di-comment-urgent::after { content: "⚑"; position: absolute; left: -.3em; top: -.9em; color: #b3261e; font-size: .75em; line-height: 1; text-indent: 0; }
.di-sheet mark.di-comment-mark.di-comment-on:not(.di-comment-quiet) { background: rgb(234 179 8 / .5); }
.di-sheet .di-comment-mark:focus-visible, .di-sheet .di-comment-point:focus-visible { outline: 2px solid #1a56c4; outline-offset: 1px; }
@media print { .di-sheet .di-comment-mark { text-decoration: none !important; background: none !important; box-shadow: none !important; } .di-sheet .di-comment-point::before, .di-sheet .di-comment-urgent::after { content: none !important; } }
`;

/** The preview without the editor's comment highlights: marks unwrapped, anchor and point spans removed. */
export function unmarkComments(root) {
  for (const n of root.querySelectorAll('ins.di-suggest-ins')) n.remove();
  for (const m of root.querySelectorAll('mark.di-comment-mark')) m.replaceWith(...m.childNodes);
  for (const s of root.querySelectorAll('.di-comment-anchor, .di-comment-point')) s.remove();
  root.normalize?.();
  return root;
}
