// draft.inator: Tools → Access summary…: who reads which words on this page, at a glance (access-summary.js). What
// can't be read comes first, in red boxes, with its fixes; then every passage in the order of the text. Clicking one
// goes to it, with a way back to the same place in the list. Opening it changes nothing; a fix writes only when
// pressed. A <dialog class="di-dialog"> like the editor's others, so it can be moved; no inline handlers.
import { summaryLine, summaryReport, readerSays, FIRST_NOTE, REPORT_NOTE } from './access-summary.js';
import { copyReport, reportDate } from './report.js';

let ids = 0;

/**
 * @param {object} editor  { el, root, getText, announce, focus }
 * @param {object} o
 * @param {() => object} o.read  accessSummary of the text as it is now.
 * @param {(fix) => string|void} o.apply  Write a fix, as one Undo step; returns what to say. Throws if the text changed.
 * @param {boolean} o.canFix  False where the writer may only comment.
 * @param {(place, back) => void} o.show  Go to a passage ({ line, start, end }) in the text, with a way back.
 * @param {string} [o.title]  The document's title, for Copy report.
 * @param {{ at: number, top: number }|null} [o.back]  Where the list was, when coming back to it.
 */
export function openAccessSummary(editor, o) {
  const { el } = editor, opener = document.activeElement, id = `di-asum-${++ids}`;
  const head = el('p', { id: `${id}-head`, class: 'di-asum-head' });
  const lists = el('div', { class: 'di-asum-lists' });
  const said = el('p', { class: 'di-asum-said', role: 'status' });
  const manual = el('textarea', { class: 'di-asum-manual', readonly: true, rows: '8', 'aria-label': 'The report, to copy', hidden: true });
  const copy = el('button', { type: 'button', class: 'di-quiet', text: 'Copy report', 'aria-describedby': `${id}-note` });
  const close = el('button', { type: 'button', class: 'di-primary', text: 'Close' });
  const dialog = el('dialog', { class: 'di-dialog di-asum', 'aria-labelledby': `${id}-title`, 'aria-describedby': `${id}-head` }, [
    el('h2', { id: `${id}-title`, text: 'Access summary' }), head, lists, manual, said,
    el('div', { class: 'di-actions' }, [el('p', { class: 'hint', id: `${id}-note`, text: REPORT_NOTE }), copy, close])]);
  editor.root.append(dialog);
  let shown = null, text = null;
  const say = t => { said.textContent = t; };
  const goes = () => [...lists.querySelectorAll('.di-asum-go')];

  // A passage, or a place that can't be read: a card whose button (its line) covers it, so a click anywhere goes there.
  function card(place, k, kids, cls) {
    const n = `${id}-${cls}-${k}`;
    const go = place.line ? el('button', { type: 'button', class: 'di-asum-go', text: `Line ${place.line}`, title: 'Go to it in the text', 'aria-describedby': n }) : null;
    go?.addEventListener('click', () => {
      if (editor.getText() !== text) { draw(); (goes()[0] || close).focus(); say('The text changed, so this was read again.'); return; }
      const back = { at: goes().indexOf(go), top: lists.scrollTop };
      shut(); o.show(place, back);
    });
    return el('li', { class: `di-asum-card ${cls}` }, [go, el('div', { id: n, class: 'di-asum-what' }, kids)].filter(Boolean));
  }
  // The first problem in a stretch most often causes the others (one passage never closed takes in all after it), so
  // the others fold under it.
  function brokenCard(b, k) {
    const said = p => [el('p', { class: 'di-asum-problem', text: p.message }), ...(o.canFix && p.fixes.length ? [fixRow(p)] : [])];
    const [first, ...rest] = b.problems;
    return card(b, k, [...said(first),
      rest.length && el('details', { class: 'di-asum-more' }, [el('summary', { text: `${rest.length} more here, which may go once this is fixed` }), ...rest.flatMap(said)]),
      b.raw && el('code', { class: 'di-asum-raw', text: b.raw })].filter(Boolean), 'di-asum-broken');
  }
  function fixRow(p) {
    const buttons = p.fixes.map((f, k) => {
      const b = el('button', { type: 'button', class: k ? 'di-quiet' : 'di-primary', text: f.label });
      b.addEventListener('click', () => {
        const at = [...lists.querySelectorAll('.di-asum-fixes button:first-child')].findIndex(x => x.parentNode === b.parentNode);
        let done;
        try { done = o.apply(f) || 'Fixed.'; } catch (e) { done = `Not changed: ${e?.message || e}.`; }
        draw();
        // On to the next one to fix, else the first passage.
        const next = [...lists.querySelectorAll('.di-asum-fixes button:first-child')];
        (next[Math.min(at, next.length - 1)] || goes()[0] || close).focus();
        say(done);
      });
      return b;
    });
    return el('div', { class: 'di-asum-fixes' }, [...buttons,
      p.fixes[0].addValues && el('p', { class: 'hint', text: 'It goes in this document’s details. It makes copies only: it gives nobody access to the site.' })].filter(Boolean));
  }
  const passageCard = (p, k) => card(p, k, [
    el('dl', {}, p.readers.map(r => el('div', { class: r.never || !r.words ? 'di-asum-none' : '' }, [el('dt', { text: r.who }), el('dd', { text: readerSays(r) })]))),
    p.first && el('p', { class: 'hint', text: FIRST_NOTE })].filter(Boolean), 'di-asum-passage');

  function draw() {
    text = editor.getText(); shown = o.read();
    manual.hidden = true;
    head.textContent = summaryLine(shown);
    const list = (name, title, cards) => (cards.length ? [el('h3', { id: `${id}-${name}`, text: title }), el('ul', { 'aria-labelledby': `${id}-${name}` }, cards)] : []);
    lists.replaceChildren(...list('bad', 'Can’t be read', shown.broken.map(brokenCard)), ...list('ok', 'Who reads what', shown.passages.map(passageCard)));
    copy.disabled = !shown.broken.length && !shown.passages.length;
  }
  function shut() { dialog.close(); dialog.remove(); }
  function leave() { shut(); if (opener?.isConnected && opener !== document.body && !opener.closest?.('[hidden]')) opener.focus(); else editor.focus(); }
  close.addEventListener('click', leave);
  dialog.addEventListener('cancel', e => { e.preventDefault(); leave(); });
  copy.addEventListener('click', () => copyReport(summaryReport(shown, { title: `Access summary${o.title ? `: ${o.title}` : ''}`, date: reportDate() }),
    { announce: say, fallback: t => { manual.value = t; manual.hidden = false; manual.focus(); manual.select(); } }));
  // Up, Down, Home, and End move from one passage to the next, for a long list.
  lists.addEventListener('keydown', e => {
    const all = goes(), k = all.indexOf(e.target), to = { ArrowDown: k + 1, ArrowUp: k - 1, Home: 0, End: all.length - 1 }[e.key];
    if (k < 0 || to === undefined || e.metaKey || e.ctrlKey || e.altKey) return;
    e.preventDefault(); all[Math.max(0, Math.min(to, all.length - 1))].focus();
  });
  draw();
  dialog.showModal();
  if (o.back) lists.scrollTop = o.back.top;
  const all = goes();
  (all[Math.min(o.back?.at || 0, all.length - 1)] || close).focus();
  return { dialog, close: leave };
}
