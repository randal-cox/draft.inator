// What is wrong with the HTML and CSS a project writes itself, as sentences with the file and the line. Pure: text goes
// in, and it runs in a browser too. It can't see a page as a person does: what it doesn't look for is in the guide.
const lineAt = (text, i) => text.slice(0, i).split('\n').length;
const words = s => s.split(' ');
const VOID = words('area base br col embed hr img input link meta source track wbr');
const MAY_STAY_OPEN = words('li p dt dd option optgroup tr td th thead tbody tfoot colgroup');   // the browser closes these itself
const ENDS_P = words('address article aside blockquote details div dl fieldset figure footer form h1 h2 h3 h4 h5 h6 header hr main menu nav ol p pre section table ul');
const TAGS = new Set([...VOID, ...MAY_STAY_OPEN, ...ENDS_P, ...words('a abbr audio b bdi bdo button canvas caption cite code data datalist del dfn dialog em figcaption hgroup i iframe ins kbd label legend map mark math meter noscript object output picture progress q rp rt ruby s samp script search select slot small span strong style sub summary sup svg template textarea time title u var video')]);
const TAG = /<!--[^]*?-->|<(\/?)([a-z][\w:-]*)((?:\s+[^\s"'<>\/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*(\/?)>/gi;
const attrs = s => [...s.matchAll(/([^\s"'<>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g)].map(m => [m[1].toLowerCase(), m[2] ?? m[3] ?? m[4] ?? '']);

/** One page's own words, a file in site/pages/. `lines: false` for words that a script makes, which have no lines to name. */
export function checkHtml(file, text, { lines = true } = {}) {
  const wrong = [], stack = [], ended = [], labels = new Set(), fields = [], heads = [];
  const say = (i, what) => wrong.push(`${file}${lines ? `, line ${lineAt(text, i)}` : ''}: ${what}`);
  const on = i => (lines ? ` on line ${lineAt(text, i)}` : '');
  let at = 0;
  const between = (from, to) => { const m = /<[a-z\/][^\n]{0,30}/i.exec(text.slice(from, to)); if (m) say(from + m.index, `a tag that isn’t finished, or a < that should be &lt;: ${m[0].trim()}`); };
  TAG.lastIndex = 0;
  for (let m; (m = TAG.exec(text));) {
    between(at, m.index);
    at = TAG.lastIndex;
    if (!m[2]) continue;
    const name = m[2].toLowerCase(), i = m.index, drawing = stack.some(o => o.name === 'svg' || o.name === 'math');
    if (m[1]) {
      let k = stack.findLastIndex(o => o.name === name);
      if (k < 0) {
        const by = ended.findLast(e => e.name === name);
        say(i, by ? `</${name}> closes nothing: the <${by.by}>${on(by.i)} had already ended the <${name}>` : `</${name}> closes nothing`);
        if (by) ended.splice(ended.indexOf(by), 1);
        continue;
      }
      for (const o of stack.splice(k).slice(1)) if (!MAY_STAY_OPEN.includes(o.name)) say(o.i, `<${o.name}> is never closed`);
      continue;
    }
    if (!drawing && !TAGS.has(name) && !name.includes('-')) say(i, `<${name}> is not an HTML tag`);
    const list = attrs(m[3]), has = Object.fromEntries(list);
    for (const [k, [a]] of list.entries()) if (list.findIndex(([b]) => b === a) < k) say(i, `<${name}> has ${a} twice, and a browser drops the second`);
    if (/^h[1-6]$/.test(name)) heads.push([+name[1], i]);
    if (name === 'label' && has.for) labels.add(has.for);
    if (['input', 'select', 'textarea'].includes(name) && !['hidden', 'submit', 'button', 'reset'].includes(has.type) && !has['aria-label'] && !has['aria-labelledby'] && !has.title && !stack.some(o => o.name === 'label')) fields.push([has.id, name, i]);
    if (!drawing && ENDS_P.includes(name) && stack.at(-1)?.name === 'p') ended.push({ ...stack.pop(), by: name, i });
    if (VOID.includes(name) || m[4] && drawing || m[4] && name === 'svg') continue;
    if (m[4]) say(i, `<${name}/> is not closed by its slash: write <${name}></${name}>`);
    stack.push({ name, i });
    if (['script', 'style', 'textarea', 'title'].includes(name)) { const end = text.toLowerCase().indexOf(`</${name}`, at); if (end >= 0) at = TAG.lastIndex = end; }   // what is inside is not tags
  }
  between(at);
  for (const o of stack) if (!MAY_STAY_OPEN.includes(o.name)) say(o.i, `<${o.name}> is never closed`);
  for (const [id, name, i] of fields) if (!labels.has(id)) say(i, `this <${name}> has no <label>, so a screen reader can’t say what it is for`);
  const tops = heads.filter(([n]) => n === 1);
  if (!tops.length) say(0, 'the page has no <h1>, its main heading'); else if (tops.length > 1) say(tops[1][1], 'a second <h1>: a page has one main heading');
  heads.forEach(([n, i], k) => { if (k && n > heads[k - 1][0] + 1) say(i, `<h${n}> comes right after <h${heads[k - 1][0]}>: don’t skip a level of heading`); });
  for (const m of text.matchAll(/<(a|button)\b([^>]*)>([^]*?)<\/\1>/gi)) {
    const inside = m[3].replace(/<!--[^]*?-->/g, '').replace(/<img\b[^>]*\salt="[^"]+[^>]*>|<title>[^<]+<\/title>/gi, 'x').replace(/<[^>]*>/g, '').trim();
    if (!inside && !/\saria-label(ledby)?="[^"]|\stitle="[^"]|\saria-hidden="true"|\sid="/.test(m[2])) say(m.index, `this ${m[1] === 'a' ? 'link' : 'button'} has no words`);
  }
  return wrong;
}

// A stylesheet as its rules, { selector, inside (the @rules round it), set: [[name, value, index]] }, and its mistakes.
function readCss(text) {
  const rules = [], wrong = [], open = [];
  // Comments, strings, and addresses hold anything, so they are blanked, and every place stays where it was.
  const blank = s => s.replace(/[^\n]/g, ' ');
  let css = text.replace(/\/\*[^]*?(?:\*\/|$)/g, (m, i) => { if (!/\*\/$/.test(m) || m.length < 4) wrong.push([i, 'a comment that is never closed: it needs */']); return blank(m); });
  css = css.replace(/"(?:\\[^]|[^"\\\n])*"|'(?:\\[^]|[^'\\\n])*'/g, m => `"${m.slice(1, -1).replace(/[^\n]/g, '_')}"`).replace(/url\([^)"]*\)/gi, m => 'url(' + '_'.repeat(Math.max(0, m.length - 5)) + ')');
  const odd = /["']/.exec(css.replace(/"_*"/g, blank));
  if (odd) wrong.push([odd.index, 'a quotation mark that is never closed']);
  let from = 0;
  const declare = to => {
    const raw = css.slice(from, to), i = from + raw.search(/\S/), s = raw.trim();
    if (!s || s.startsWith('@')) return;
    const rule = open.at(-1), m = /^([\w-]+)\s*:\s*([^]*)$/.exec(s);
    if (!rule) return void wrong.push([i, `this is outside every { }: ${s.slice(0, 40)}`]);
    if (!m) return void wrong.push([i, `this needs a name, a colon, and a value: ${s.split('\n')[0].slice(0, 40)}`]);
    let flat = m[2];   // without what is in ( ), where a : is fine
    for (let was; was !== flat;) { was = flat; flat = flat.replace(/\([^()]*\)/g, ''); }
    const next = /\s([\w-]+)\s*:/.exec(flat);
    if (next) wrong.push([i, `a ; is missing before ${next[1]}`]);
    else if (!m[2].trim() && !m[1].startsWith('--')) wrong.push([i, `${m[1]} has no value`]);
    rule.set.push([m[1].startsWith('--') ? m[1] : m[1].toLowerCase(), m[2].trim(), i]);
  };
  for (let i = 0; i < css.length; i++) {
    if (css[i] === '{') { const selector = css.slice(from, i).trim(); open.push({ selector, inside: open.map(r => r.selector).filter(s => s.startsWith('@')), set: [], i: from + Math.max(0, css.slice(from, i).search(/\S/)) }); rules.push(open.at(-1)); from = i + 1; }
    else if (css[i] === ';') { declare(i); from = i + 1; }
    else if (css[i] === '}') { declare(i); from = i + 1; if (!open.pop()) wrong.push([i, 'a } with nothing to close']); }
  }
  if (open.length) wrong.push([open[0].i, `${open[0].selector.slice(0, 40)} { is never closed: it needs a }`]); else declare(css.length);
  return { rules, wrong };
}

/** One stylesheet of the project's own. `known` has the names, such as --navy, that other files set. `has(address)` says
 *  whether a file is there, from the stylesheet's own folder. */
export function checkCss(file, text, { known = new Set(), has = () => true } = {}) {
  const { rules, wrong } = readCss(text), out = wrong.map(([i, what]) => [i, what]), mine = new Set([...known, ...namesIn(text)]);
  for (const m of text.replace(/\/\*[^]*?\*\//g, s => s.replace(/[^\n]/g, ' ')).matchAll(/var\(\s*(--[\w-]+)\s*\)|url\(\s*["']?([^"')]+)["']?\s*\)|@import\s+["']([^"']+)["']/gi)) {
    const u = m[2] || m[3];
    if (m[1]) { if (!mine.has(m[1])) out.push([m.index, `nothing sets ${m[1]}`]); }
    else if (/^(?:https?:)?\/\//i.test(u)) out.push([m.index, `this loads from another site, which the page’s own rules refuse: ${u}`]);
    else if (!/^(?:data|blob):|^#/i.test(u) && !has(u.split(/[?#]/)[0])) out.push([m.index, `nothing at ${u}`]);
  }
  return out.sort((a, b) => a[0] - b[0]).map(([i, what]) => `${file}, line ${lineAt(text, i)}: ${what}`);
}
/** The names, such as --navy, that a stylesheet or a script sets or speaks of. */
export const namesIn = text => [...text.matchAll(/(--[\w-]+)\s*(?:["'`]|:)/g)].map(m => m[1]);

const light = c => { const [r, g, b] = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255).map(v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
/** How far apart two colors are, 1 to 21 (WCAG): words need 4.5. */
export function contrast(a, b) {
  const [x, y] = [light(a), light(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

// The words the kit draws, and what is behind them.
const DRAWN = [['#cfdef4', '--navy', 'the menus'], ['#a5c2e4', '--navy', 'the line under the name'], ['#b9cde8', '--navy-2', 'the small words at the top of the front page'], ['--navy', '--gold', 'a button’s words'],
  ['--ink', '--bg', 'the page’s words'], ['--ink', '--wash', 'words on a tinted band'], ['--ink', '--card', 'words on a card'], ['--muted', '--bg', 'the page’s small words'], ['--muted', '--card', 'small words on a card'],
  ['--link', '--bg', 'links'], ['--link', '--wash', 'links on a tinted band'], ['--link', '--card', 'links on a card']];
/** Whether the words can be read: the kit's own, with the project's colors, and each rule that sets both a color and what is
 *  behind it. `sheets` is [file, text] in the order the page links them, and the first `kit` of them are the kit's. A color
 *  that isn't plain, such as one you can see through, is not judged. */
export function checkColors(sheets, kit = 0) {
  const all = sheets.map(([file, text]) => [file, text, readCss(text).rules]), out = new Set();
  for (const dark of [false, true]) {
    const set = {}, when = r => r.inside.every(s => /prefers-color-scheme/.test(s) && /dark/.test(s) === dark);
    for (const [, , rules] of all) for (const r of rules) if (r.selector === ':root' && when(r)) for (const [k, v] of r.set) if (k.startsWith('--')) set[k] = v;
    const plain = (v, deep = 0) => {
      const name = /^var\(\s*(--[\w-]+)/.exec(v)?.[1] || (v?.startsWith('--') ? v : '');
      if (name) return deep < 9 && set[name] ? plain(set[name], deep + 1) : '';
      const s = { white: '#ffffff', black: '#000000' }[v?.toLowerCase()] || v || '';
      return /^#[0-9a-f]{6}$/i.test(s) ? s : /^#[0-9a-f]{3}$/i.test(s) ? '#' + [...s.slice(1)].map(x => x + x).join('') : '';
    };
    const look = (a, b, at, what, need = 4.5) => {
      const [x, y] = [plain(a), plain(b)], far = x && y ? contrast(x, y) : 21;
      if (far < need) out.add(`${at}hard to read${dark ? ' in the dark theme' : ''}: ${what}. ${x} on ${y} is ${(Math.floor(far * 10) / 10).toFixed(1)} to 1, and words need ${need}.`);
    };
    for (const [a, b, what] of DRAWN) look(a, b, 'Your colors: ', what);
    for (const [file, text, rules] of all.slice(kit)) for (const r of rules) if (when(r)) {
      const last = k => r.set.findLast(([n]) => n === k)?.[1], a = last('color'), b = last('background-color') || last('background'), size = /([\d.]+)(rem|px)/.exec(last('font-size') || last('font') || '');
      if (a && b) look(a, b, `${file}, line ${lineAt(text, r.i)}: `, `words in ${r.selector.replace(/\s+/g, ' ').slice(0, 50)}`, size && size[1] * (size[2] === 'rem' ? 16 : 1) >= 24 ? 3 : 4.5);
    }
  }
  // What is hard to read in both themes is said once.
  return [...out].filter(w => !w.includes(' in the dark theme') || !out.has(w.replace(' in the dark theme', '')));
}
