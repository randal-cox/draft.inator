// draft.inator: an equation as Word's own math. KaTeX gives the preview MathML (crossref.js, mathHTML); this turns that
// tree into Office Math Markup (OMML: <m:oMath>), for the Word export (docx-export.js). omml.js is the way back.
// Pure: a tree of { tag, attrs, children } and { text } nodes in, a string out. What it doesn't know it refuses, with a
// reason (MathError), so an equation goes out whole or as its source: never with a piece missing.

/** Why an equation can't be written as Word math. */
export class MathError extends Error {}

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const NARY = '∑∏∐∫∬∭∮⋃⋂';
// KaTeX's accent characters, and the combining ones Word wants.
const ACCENT = { '^': '\u0302', '\u02c6': '\u0302', '~': '\u0303', '\u02dc': '\u0303', '\u02c9': '\u0304', '\u00af': '\u0304', '\u02d9': '\u0307', '\u00a8': '\u0308', '\u20d7': '\u20d7', '\u2192': '\u20d7', '\u00b4': '\u0301', '\u02ca': '\u0301', '`': '\u0300', '\u02cb': '\u0300', '\u02d8': '\u0306', '\u02c7': '\u030c' };
const SCRIPT = { 'double-struck': 'double-struck', script: 'script', fraktur: 'fraktur', 'sans-serif': 'sans-serif', monospace: 'monospace' };
const STOP = /^[=<>≤≥≠≈≡∼≅+\-−±∓,;→⇒⇔∈∣|]$/;   // where a sum's or an integral's own term ends

const textOf = n => (n.text != null ? n.text : (n.children || []).map(textOf).join(''));
const words = n => textOf(n).replace(/[\u2061-\u2064\u200b]/g, '');   // KaTeX's invisible "apply function" and the like
const kids = n => (n.children || []).filter(c => c.tag);
// A row with one thing in it is that thing.
const core = n => { while (n && ['mrow', 'mstyle', 'mpadded'].includes(n.tag)) { const k = kids(n).filter(c => !(c.tag === 'mo' && !words(c)) && !(c.tag === 'mrow' && !kids(c).length)); if (k.length !== 1) break; n = k[0]; } return n; };

/**
 * A <math> element (as a tree) as `<m:oMath>…</m:oMath>`. Throws a MathError for anything it can't write whole.
 * @param {{ tag: string, attrs: Record<string, string>, children: Array }} math
 * @returns {string}
 */
export function mathmlToOmml(math) {
  const inner = row(kids(math));
  if (!inner) throw new MathError('it is empty');
  return `<m:oMath>${inner}</m:oMath>`;
}

const el = (name, body) => `<m:${name}>${body}</m:${name}>`;
const val = (name, v) => `<m:${name} m:val="${esc(v)}"/>`;
const run = (t, pr = '') => (t ? `<m:r>${pr ? `<m:rPr>${pr}</m:rPr>` : ''}<w:rPr><w:rFonts w:ascii="Cambria Math" w:hAnsi="Cambria Math"/></w:rPr><m:t xml:space="preserve">${esc(t)}</m:t></m:r>` : '');

function token(n) {
  const t = words(n).replace(/[ \t\n\r\u00a0]+/g, ' '), v = n.attrs.mathvariant || '';
  if (n.tag === 'mtext') return t.trim() ? run(t, '<m:nor/>') : run(t ? ' ' : '');
  const pr = [];
  if (SCRIPT[v]) pr.push(val('scr', SCRIPT[v]), val('sty', 'p'));
  else if (v === 'bold') pr.push(val('sty', 'b'));
  else if (v === 'bold-italic') pr.push(val('sty', 'bi'));
  else if (v && v !== 'normal' && v !== 'italic') throw new MathError(`its letters are “${v}”`);
  else if (n.tag === 'mi' && v !== 'italic' && (v === 'normal' || [...t].length > 1)) pr.push(val('sty', 'p'));
  return run(t, pr.join(''));
}

// A list of siblings: fences that stretch become one bracketed group, and a sum or an integral takes the term after it.
function row(list) {
  let out = '';
  for (let i = 0; i < list.length; i++) {
    const n = list[i];
    if (n.tag === 'mo' && n.attrs.fence === 'true') {
      // \left … \right is a row of its own: this fence opens it, and the last one (which may be empty) closes it.
      const last = list.at(-1), closed = i < list.length - 1 && last.tag === 'mo' && last.attrs.fence === 'true';
      const inside = list.slice(i + 1, closed ? -1 : undefined);
      if (inside.some(x => x.tag === 'mo' && x.attrs.fence === 'true')) throw new MathError('it has a bracket in the middle (\\middle)');
      return out + el('d', el('dPr', val('begChr', words(n)) + val('endChr', closed ? words(last) : '')) + el('e', row(inside)));
    }
    const big = bigOperator(n);
    if (big) {
      let end = i + 1;
      while (end < list.length && !(list[end].tag === 'mo' && STOP.test(words(list[end])) && end > i + 1) && !(list[end].tag === 'mo' && list[end].attrs.fence === 'true')) end++;
      out += nary(big, row(list.slice(i + 1, end)));
      i = end - 1;
      continue;
    }
    out += node(n);
  }
  return out;
}

// A ∑, ∫, … alone or with limits: { chr, sub, sup, over }, or null.
function bigOperator(n) {
  const is = x => { const c = core(x); return c?.tag === 'mo' && [...words(c)].length === 1 && NARY.includes(words(c)) ? words(c) : ''; };
  if (n.tag === 'mo') { const chr = is(n); return chr ? { chr, over: false } : null; }
  const k = kids(n), chr = k.length && /^m(sub|sup|subsup|under|over|underover)$/.test(n.tag) ? is(k[0]) : '';
  if (!chr) return null;
  const [, a, b] = k, lone = { msub: [a], munder: [a], msup: [null, a], mover: [null, a] }[n.tag] || [a, b];
  return { chr, sub: lone[0], sup: lone[1], over: /under|over/.test(n.tag) };
}
function nary({ chr, sub, sup, over }, e) {
  return el('nary', el('naryPr', val('chr', chr) + val('limLoc', over ? 'undOvr' : 'subSup') + (sub ? '' : val('subHide', '1')) + (sup ? '' : val('supHide', '1')))
    + el('sub', sub ? node(sub) : '') + el('sup', sup ? node(sup) : '') + el('e', e));
}

function node(n) {
  const k = kids(n), e = x => el('e', x ? node(x) : ''), need = c => { if (k.length !== c) throw new MathError(`its <${n.tag}> isn't complete`); };
  switch (n.tag) {
    case 'mi': case 'mn': case 'mo': case 'mtext': {
      const big = n.tag === 'mo' && bigOperator(n);
      return big ? nary(big, '') : token(n);
    }
    case 'mrow': case 'mstyle': case 'mpadded': return row(k);
    case 'semantics': return k.length ? node(k[0]) : '';
    case 'mspace': {
      if (n.attrs.linebreak === 'newline') throw new MathError('it has more than one line');
      const w = parseFloat(n.attrs.width) || 0;
      return w >= 0.15 ? run(' '.repeat(Math.max(1, Math.round(w * 2)))) : '';
    }
    case 'mfrac': {
      need(2);
      const bare = /^0/.test(n.attrs.linethickness || '');
      return el('f', (bare ? el('fPr', val('type', 'noBar')) : '') + el('num', node(k[0])) + el('den', node(k[1])));
    }
    case 'msqrt': return el('rad', el('radPr', val('degHide', '1')) + el('deg', '') + el('e', row(k)));
    case 'mroot': need(2); return el('rad', el('deg', node(k[1])) + e(k[0]));
    case 'msub': case 'msup': case 'msubsup': {
      need(n.tag === 'msubsup' ? 3 : 2);
      const big = bigOperator(n);
      if (big) return nary(big, '');
      if (n.tag === 'msub') return el('sSub', e(k[0]) + el('sub', node(k[1])));
      if (n.tag === 'msup') return el('sSup', e(k[0]) + el('sup', node(k[1])));
      return el('sSubSup', e(k[0]) + el('sub', node(k[1])) + el('sup', node(k[2])));
    }
    case 'munder': case 'mover': {
      need(2);
      const big = bigOperator(n);
      if (big) return nary(big, '');
      const mark = core(k[1]), c = mark?.tag === 'mo' ? words(mark) : '', over = n.tag === 'mover';
      if (c === '‾' || c === '_' || c === '‗') return el('bar', el('barPr', val('pos', over ? 'top' : 'bot')) + e(k[0]));
      if (c === '⏞' || c === '⏟') return el('groupChr', el('groupChrPr', val('chr', c) + val('pos', over ? 'top' : 'bot') + val('vertJc', over ? 'bot' : 'top')) + e(k[0]));
      if (n.attrs.accent === 'true') {
        if (!over || !ACCENT[c]) throw new MathError(`it has an accent (${c || 'one'}) Word doesn't`);
        return el('acc', el('accPr', val('chr', ACCENT[c])) + e(k[0]));
      }
      return el(over ? 'limUpp' : 'limLow', e(k[0]) + el('lim', node(k[1])));
    }
    case 'munderover': {
      need(3);
      const big = bigOperator(n);
      if (big) return nary(big, '');
      return el('limUpp', el('e', el('limLow', e(k[0]) + el('lim', node(k[1])))) + el('lim', node(k[2])));
    }
    case 'mtable': {
      const rows = k.map(r => { if (r.tag !== 'mtr') throw new MathError('it has a numbered row'); return kids(r); });
      const width = Math.max(0, ...rows.map(r => r.length)), align = String(n.attrs.columnalign || '').split(/\s+/);
      if (!width) throw new MathError('it has an empty table');
      if (/solid|dashed/.test(`${n.attrs.columnlines || ''} ${n.attrs.rowlines || ''}`)) throw new MathError('it has lines between its columns or rows');
      const cols = Array.from({ length: width }, (_, i) => el('mc', el('mcPr', val('count', 1) + val('mcJc', ['left', 'right'].includes(align[i]) ? align[i] : 'center')))).join('');
      return el('m', el('mPr', el('mcs', cols)) + rows.map(r => el('mr', Array.from({ length: width }, (_, i) => el('e', r[i] ? row(kids(r[i])) : '')).join(''))).join(''));
    }
    case 'menclose':
      if (n.attrs.notation !== 'box') throw new MathError('it has something struck through');
      return el('borderBox', el('e', row(k)));
    case 'mphantom': return el('phant', el('phantPr', val('show', '0')) + el('e', row(k)));
    default: throw new MathError(`Word math here doesn't know <${n.tag}>`);
  }
}
