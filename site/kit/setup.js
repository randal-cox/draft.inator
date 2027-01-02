// The setup page: one step at a time. Each change is saved as you make it, your site is drawn again beside it, and what is
// left is said in the step it belongs to. setup.mjs does the reading and writing.
const meta = document.querySelector('meta[name=setup]'), SITE = meta.dataset.site, $ = id => document.getElementById(id);
const main = $('main');
let s, step = '', trouble1 = '', saving = Promise.resolve(), timers = new Map(), busy = 0;

/** An element: h('p', { class: 'hint' }, 'words', another). Words are always words, never HTML. */
function h(tag, set = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(set)) { if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else if (['value', 'checked', 'open', 'disabled', 'multiple'].includes(k)) el[k] = v; else if (v === true) el.setAttribute(k, ''); else if (v !== false && v != null) el.setAttribute(k, v); }
  el.append(...kids.flat(Infinity).filter(k => k != null && k !== false));
  return el;
}
const hint = (...w) => h('p', { class: 'hint' }, ...w), code = w => h('code', {}, w), out = (href, w) => h('a', { href, target: '_blank', rel: 'noopener' }, w);

async function ask(at, body) {
  const r = await fetch(at, { method: body ? 'POST' : 'GET', headers: { 'x-setup': meta.content, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body && JSON.stringify(body) }).catch(() => null);
  if (!r) throw new Error('The setup has stopped. Start it again in your terminal, and use the page it opens.');
  const got = await r.json();
  if (!r.ok) throw Object.assign(new Error(got.wrong.join('\n')), { status: r.status });
  return got;
}
const tell = w => { $('saved').textContent = w; };
function trouble(e) {
  trouble1 = e.message;
  tell('Not saved');
  main.querySelector('.wrong')?.remove();
  const box = h('p', { class: 'wrong', role: 'alert' }, e.message);
  main.querySelector('h1').after(box);
}
/** Asks for one change, after any before it. `again` draws the step anew, for a change that adds or takes away a box. */
function send(at, body = {}, again = false) {
  busy++;
  return (saving = saving.then(async () => {
    tell('Saving…');
    try {
      const got = await ask('/' + at, typeof body === 'function' ? body() : body);
      main.querySelector('.wrong')?.remove();
      if (got.state) { s = got.state; tell('Saved'); fresh(again); }
      return got.said;
    } catch (e) { const now = await ask('/state').catch(() => null); if (now?.site) { s = now; fresh(true); } trouble(e); return null; } finally { busy--; }
  }));
}
// What is typed is saved when the typing stops, and before going on to another step.
const later = (key, at, body) => { clearTimeout(timers.get(key)?.id); tell('…'); const run = () => { timers.delete(key); return send(at, body); }; timers.set(key, { id: setTimeout(run, 500), run }); };
const flush = () => Promise.all([...timers.values()].map(t => { clearTimeout(t.id); return t.run(); }));
const keepSite = () => later('site', 'site', () => ({ rev: s.rev, site }));
const nowSite = () => send('site', () => ({ rev: s.rev, site }), true);
let site, tree, miles;   // what the boxes change: copies, sent whole

/** A box with a name, a hint, and what to do when it changes. */
let count = 0;
function box(label, value, change, { about, rows, type = 'text', cls, ph, id = `b${++count}` } = {}) {
  const notes = about ? [h('p', { class: 'hint', id: id + '-h' }, ...[about].flat())] : [];
  const set = { id, class: cls, placeholder: ph, 'aria-describedby': about ? id + '-h' : null, value: value ?? '', spellcheck: cls === 'code' ? 'false' : null, autocomplete: 'off', oninput: e => change(e.target.value) };
  return h('div', { class: 'box' }, h('label', { for: id }, label), rows ? h('textarea', { ...set, rows }) : h('input', { ...set, type }), notes);
}
const check = (label, on, change, about) => h('div', { class: 'box' }, h('div', { class: 'line' }, h('label', {}, h('input', { type: 'checkbox', checked: on, onchange: e => change(e.target.checked) }), label)), about ? hint(...[about].flat()) : null);
const act = (w, does, first) => h('button', { type: 'button', class: first ? 'act main' : 'act', onclick: does }, w);
const base64Of = f => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.onerror = no; r.readAsDataURL(f); });
/** The same picture without the empty space around it, or null when there is little of that. A drawing often comes as a whole sheet of paper. */
async function trimmed(f) {
  const img = new Image(), at = URL.createObjectURL(f);
  try {
    img.src = at; await img.decode();
    const w = img.naturalWidth, h0 = img.naturalHeight, svg = f.type === 'image/svg+xml', k = svg ? 800 / Math.max(w, h0) : Math.min(1, 800 / Math.max(w, h0)), c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h0 * k));
    const g = c.getContext('2d'); g.drawImage(img, 0, 0, c.width, c.height);
    const { data } = g.getImageData(0, 0, c.width, c.height); let l = c.width, t = c.height, rt = -1, b = -1;
    for (let y = 0, i = 3; y < c.height; y++) for (let x = 0; x < c.width; x++, i += 4) if (data[i] > 8) { if (x < l) l = x; if (x > rt) rt = x; if (y < t) t = y; if (y > b) b = y; }
    if (rt < 0 || Math.max(rt - l, b - t) > .85 * Math.max(c.width, c.height)) return null;
    const pad = 2 + .04 * Math.max(rt - l, b - t), box = [l - pad, t - pad, rt - l + 1 + 2 * pad, b - t + 1 + 2 * pad];
    if (!svg) { const o = document.createElement('canvas'), [x, y, bw, bh] = box.map(n => n / k); o.width = Math.round(bw); o.height = Math.round(bh); o.getContext('2d').drawImage(img, -x, -y); return await new Promise(ok => o.toBlob(ok, 'image/png')); }
    const words = await f.text(), tag = /<svg\b[^>]*>/.exec(words)?.[0], own = (/\sviewBox=(?:"([^"]*)"|'([^']*)')/.exec(tag || '')?.slice(1).find(Boolean) || '').trim().split(/[\s,]+/).map(Number), [vx, vy, vw, vh] = own.length === 4 && own.every(Number.isFinite) ? own : [0, 0, w, h0];
    if (!tag || Math.abs(vw / vh - w / h0) > .02 * (w / h0)) return null;
    const u = vw / c.width;
    const now = [vx + box[0] * u, vy + box[1] * u, box[2] * u, box[3] * u].map(n => +n.toFixed(3)).join(' ');
    // Only the size of the sheet changes. The drawing is as it was.
    return new Blob([words.replace(tag, () => tag.replace(/\s(?:viewBox|width|height)=(?:"[^"]*"|'[^']*')/g, '').replace(/^<svg/, () => `<svg viewBox="${now}"`))], { type: f.type });
  } catch { return null; } finally { URL.revokeObjectURL(at); }
}
const whole = {};   // the pictures that were trimmed, as they came
const putPicture = async (what, name, f) => { const base64 = await base64Of(f); await flush(); return send('picture', { what, name, type: f.type, base64 }, true); };
/** A place to drop a picture, or choose one: it shows the one that is there. */
function well(label, what, name, now) {
  const key = what + name, put = async f => { if (!f) return; const small = await trimmed(f); if (small) whole[key] = f; else delete whole[key]; putPicture(what, name, small || f); };
  const off = () => el.classList.remove('over'), el = h('label', { class: 'well', ondragenter: e => { e.preventDefault(); el.classList.add('over'); }, ondragover: e => { e.preventDefault(); el.classList.add('over'); }, ondragleave: off, ondrop: e => { e.preventDefault(); off(); put(e.dataTransfer.files[0]); } },
    now ? picture(now) : h('span', { class: 'plus', 'aria-hidden': 'true' }, '+'), h('span', {}, h('strong', {}, label), h('span', { class: 'hint' }, now ? 'Drop another here, or click to choose' : 'Drop a picture here, or click to choose. SVG, PNG, JPEG, or WebP.')),
    h('input', { type: 'file', accept: '.svg,.png,.jpg,.jpeg,.webp', 'aria-label': `${label}: choose a picture`, onchange: e => put(e.target.files[0]) }));
  const trim = h('div', { class: 'line' }, whole[key] && now ? [hint('The empty space around it was trimmed.'), act('Use the whole picture', () => { const f = whole[key]; delete whole[key]; asIs.add(key); putPicture(what, name, f); })] : null);
  // One that was there before gets the same offer.
  if (now && !whole[key] && !asIs.has(key)) ask(`/mine?what=${what}&name=${encodeURIComponent(name)}`).then(async m => { if (!m.base64) return; const f = await (new Response(Uint8Array.from(atob(m.base64), c => c.charCodeAt(0)))).blob(), small = await trimmed(new Blob([f], { type: m.type })); if (small && trim.isConnected && !trim.childNodes.length) trim.append(hint('It has a lot of empty space around it, so it looks small.'), act('Trim it', () => { whole[key] = new Blob([f], { type: m.type }); putPicture(what, name, small); })); }).catch(() => {});
  return [el, trim];
}
const asIs = new Set();
/** A file that goes in the project: where, whether it is there, and a way to put it there from here. */
const file = (where, there, about, ...acts) => h('div', { class: 'file' }, h('span', { class: 'mark-there', role: 'img', 'aria-label': there ? 'It is there' : 'Not there yet' }, there ? '✓' : '○'), h('div', {}, code(where), hint(there ? about.yes || 'It is there.' : about.no || about)), h('div', { class: 'line' }, ...acts));
const picture = f => h('img', { src: `${SITE}${f}?${s.rev}`, alt: '' });

// A link in the footer: an address, or why there is none.
function link(k, label, about, ph) {
  const now = site.footer?.[k], set = () => keepSite();
  // The reason is asked for only while there is no address.
  const why = k === 'milestones' ? null : box(`Or, why there is no ${label}`, now?.omit || '', v => { if ($('link-' + k).value.trim()) return; if (v.trim()) (site.footer ||= {})[k] = { omit: v }; else delete site.footer?.[k]; set(); }, { id: 'why-' + k, about: 'Only if there is none. Nobody sees this but people who read your settings.' });
  if (why) why.hidden = typeof now === 'string' && !!now.trim();
  return [box(label, typeof now === 'string' ? now : '', v => { (site.footer ||= {})[k] = v.trim(); if (why) why.hidden = !!v.trim(); if (!v.trim()) { const says = $('why-' + k)?.value.trim(); if (says) site.footer[k] = { omit: says }; else delete site.footer[k]; } set(); }, { about, ph, id: 'link-' + k }), why];
}

// What's new: a page drawn from the project's own list of changes, or an address.
function news() {
  const page = s.pages.find(p => p.kind === 'news'), f = s.changes || 'CHANGELOG.md';
  if (page) return h('div', { class: 'box' }, h('strong', {}, 'What’s new'), h('div', { class: 'file' }, h('span', { 'aria-hidden': 'true' }, '✓'), h('div', {}, 'A page of your site, drawn from ', code(s.changes || page.file), hint('Write each release there, and the page follows.')), h('div', { class: 'line' }, showIt(page.path), act('Use an address instead', () => send('news', { on: false }, true)))));
  return [link('whatsNew', 'What’s new', 'Each release, and what changed.', 'https://github.com/you/your-project/releases'), act(s.changes ? `Make it a page of my site, from ${f}` : 'Make it a page of my site', () => send('news', { on: true }, true), true), s.changes ? null : hint('This starts a ', code('CHANGELOG.md'), ', where projects usually keep this, and draws the page from it.')];
}

// ---- An entry that folds open, in Pedigree or Milestones. It is changed like a dialog: nothing is kept until Save, which
// wakes up when there is something to save. What is typed stays, unsaved, if you go to another step and come back.
const drafts = new Map();
const sameAs = x => JSON.stringify(Object.entries(x).filter(([k, v]) => k !== 'icon' && v !== '' && v != null && !(Array.isArray(v) && !v.filter(y => y !== '').length)).map(([k, v]) => [k, Array.isArray(v) ? v.filter(y => y !== '') : v]).sort(([a], [b]) => (a < b ? -1 : 1)));
const unsaved = key => { const e = drafts.get(key); return !!e && sameAs(e.d) !== sameAs(e.u); };
const unsavedIn = list => [...drafts].filter(([key]) => unsaved(key) && list.some(k => key.startsWith(k))).map(([, e]) => e.d.name || e.d.title || 'A new milestone');
/** The entry as it is being changed, and what to call after each change: again() also draws the boxes anew. */
function entry(key, u) {
  const had = drafts.get(key), d = had ? had.d : structuredClone(u);
  if (had) had.u = u;
  const touch = () => { drafts.set(key, { d, u }); wake(key); };
  return { d, touch, again: () => { touch(); fresh(true); } };
}
const wake = key => { const el = main.querySelector(`.kin[data-key="${CSS.escape(key)}"]`), on = unsaved(key); if (!el) return; for (const b of el.querySelectorAll('.entry-end [data-wake]')) b.disabled = !on && !b.dataset.always; el.querySelector('.kin-left').textContent = on ? 'Not saved' : el.dataset.says || ''; };
const shut = key => { drafts.delete(key); openKin.delete(key); fresh(true); main.querySelector(`.kin[data-key="${CSS.escape(key)}"] > summary`)?.focus({ preventScroll: true }); };
/** Its bottom row: taking it away at the left, then Cancel and Save. `save` gives what send() gave: null when it wasn't saved. */
const entryEnd = (key, remove, save, cancel) => h('div', { class: 'dialog-end entry-end' }, remove, h('span', { class: 'push' }),
  h('button', { type: 'button', class: 'act', 'data-wake': true, 'data-always': cancel ? '1' : null, disabled: !cancel && !unsaved(key), onclick: () => (cancel ? cancel() : shut(key)) }, 'Cancel'),
  h('button', { type: 'button', class: 'act main', 'data-wake': true, disabled: !unsaved(key), onclick: async () => { await flush(); if (await save() !== null) { drafts.delete(key); if (!s.wrong.some(w => about(w.says, main.querySelector(`.kin[data-key="${CSS.escape(key)}"]`)?.dataset.called))) openKin.delete(key); fresh(true); } } }, 'Save'));
const about = (says, name) => !!name && (says.startsWith(name + ' ') || says.startsWith(name + '’') || says.startsWith(`Does ${name} go`) || says.startsWith(`The milestone ${name} `));

function kin(u, list, kind) {
  const up = kind === 'ancestor', key = kind + u.name, icon = s.icons[u.name], { d, touch, again } = entry(key, u), says = s.wrong.some(w => w.step === 'family' && about(w.says, u.name)) ? 'Needs a little more' : '';
  const put = k => v => { if (v.trim() || !['note', 'text'].includes(k)) d[k] = v; else delete d[k]; touch(); }, all = () => tree[kind + 's'];
  const ships = up && h('fieldset', { class: 'box' }, h('legend', {}, 'When people get your project, do they get a copy of this too?'), hint('No, for a tool you only use to make yours, or something a page loads from the web.'), h('div', { class: 'line' }, ...[[true, 'Yes'], [false, 'No']].map(([v, w]) => h('label', {}, h('input', { type: 'radio', name: `ships-${list.indexOf(u)}`, checked: d.ships === v, id: `ships-${list.indexOf(u)}-${v}`, onchange: () => { d.ships = v; again(); } }), w))));
  return h('details', { class: 'kin', 'data-name': u.name, 'data-called': u.name, 'data-key': key, 'data-says': says, open: openKin.has(key), ontoggle: e => { if (e.target.open) openKin.add(key); else openKin.delete(key); } },
    h('summary', {}, icon ? picture(icon.startsWith('@') ? icon.slice(1) : 'site/pedigree/' + icon) : h('span', { class: 'no-icon' }), h('span', {}, u.name), h('span', { class: 'kin-left' }, unsaved(key) ? 'Not saved' : says)),
    h('div', {},
      box(up ? 'What does it do for your project? (optional)' : 'What is it? (optional)', d.what, put('what'), { about: 'One sentence.' }), ships,
      h('div', { class: 'two' }, box('Its address', d.href, put('href'), { ph: 'https://' }), up && box('Who made it', d.by, put('by')), up && box('Version', d.version, put('version'), { ph: 'Version 2' }), up && box('License', d.license, put('license'), { ph: 'MIT' })),
      up && d.ships !== false && box('The file with its license', d.text, v => put('text')(v.trim()), { ph: 'site/licenses/its-name.txt', about: ['Put a copy of its license in ', code('site/licenses/'), ', and write the file’s name here.'] }),
      box('Anything to add', d.note, put('note'), { about: 'A credit or trademark notice that its logo asks for, for example. Leave it blank if there is none.' }),
      well('Its icon', 'tree', u.name, icon && (icon.startsWith('@') ? icon.slice(1) : 'site/pedigree/' + icon)), h('div', { class: 'line' }, icon ? sure('Remove this icon', 'Yes, remove it', async () => { await flush(); delete whole['tree' + u.name]; send('noPicture', { name: u.name }, true); }) : hint('Use its official one, if its rules let you. Don’t draw one for it.')),
      entryEnd(key, sure('Take it out of the list', 'Yes, take it out', async () => { await flush(); if (icon) await send('noPicture', { name: u.name }); drafts.delete(key); openKin.delete(key); tree[kind + 's'] = all().filter(x => x.name !== u.name); send('tree', () => ({ rev: s.rev, tree }), true); }),
        () => { const now = structuredClone(tree), i = now[kind + 's'].findIndex(x => x.name === u.name), { icon: old, ...rest } = d, { icon: has } = now[kind + 's'][i]; now[kind + 's'][i] = { ...rest, ...(has ? { icon: has } : {}) }; return send('tree', () => ({ rev: s.rev, tree: now })); })));
}
const openKin = new Set();
function addKin(kind) {
  const id = `add-${kind}`;
  return h('div', { class: 'line' }, box(kind === 'ancestor' ? 'Add one yourself' : 'Add one that isn’t beside yours', '', () => {}, { id, ph: 'Its name' }), act('Add it', async () => {
    const name = $(id).value.trim();
    if (!name) { $(id).focus(); return; }
    await flush();
    const t = tree || { page: 'site/pedigree.html', say: 'Each project it is built with, and its license.' };
    (t[kind + 's'] ||= []).push({ name, href: '', ...(kind === 'ancestor' ? { by: '', version: '', license: '', ships: null } : {}), what: '' });
    openKin.add(kind + name);
    tree = t;
    await send('tree', () => ({ rev: s.rev, tree: t }), true);
    main.querySelector(`[data-name="${CSS.escape(name)}"] input`)?.focus();
  }));
}

// ---- Pages and menus: one bar for each, in the order the menus have them, and under them the pages that are in no menu.
const addr = h => String(h || '').replace(/^@|[?#].*$/g, '').replace(/^\.\//, '').replace(/(?:^|\/)index\.html$/, '').replace(/\/$/, '');
const pageOf = i => (i.href && !/[?#]|^[a-z]+:/i.test(i.href) ? s.pages.find(p => addr(p.path) === addr(i.href)) : null), nameOf = p => (p.kind === 'home' ? 'Home' : p.title || 'A page with no title');
const nav = () => (site.nav ||= []), inMenus = p => nav().some(m => [m, ...(m.items || [])].some(i => pageOf(i)?.path === p.path));
let held = null;   // what is being dragged: { item, from } from a menu, or { page }
function put(list, at) {
  const { item, from, page } = held, it = item || { href: addr(page.path) ? addr(page.path) + (/\/?index\.html$/.test(page.path) ? '/' : '') : './', label: nameOf(page) };
  held = null;
  if (it.items && list !== site.nav) return;
  if (from) { const i = from.indexOf(it); if (i < 0) return; from.splice(i, 1); if (from === list && i < at) at--; }
  list.splice(at, 0, it);
  nowSite();
}
const unplace = ({ item, from }) => { from.splice(from.indexOf(item), 1); nowSite(); };
const lower = (el, e) => { const r = el.getBoundingClientRect(); return e.clientY > r.top + r.height / 2; };
const dropAt = (el, place) => { el.addEventListener('dragover', e => { if (!held) return; e.preventDefault(); e.stopPropagation(); mark(el, place === 'in' ? 'in' : lower(el, e) ? 'after' : 'before'); }); el.addEventListener('dragleave', () => mark()); return el; };
function mark(el, where) { for (const x of main.querySelectorAll('[data-drop]')) delete x.dataset.drop; if (el) el.dataset.drop = where; }
// One bar. `list` is the menu it is in, or none.
function bar({ item, list, page }) {
  const p = page || pageOf(item), name = item?.label || (p ? nameOf(p) : 'No name yet'), isMenu = !!item?.items, i = list ? list.indexOf(item) : -1, where = p?.kind === 'news' && !list ? 'The footer always links it.' : p?.kind === 'home' ? 'The logo always goes here.' : p?.kind === 'milestones' && !list ? 'The footer always links it.' : '';
  const go = d => { if (!list) return; const j = i + d; if (j < 0 || j >= list.length) return; list.splice(j, 0, list.splice(i, 1)[0]); nowSite().then(() => main.querySelector(`[data-bar="${CSS.escape(name)}"] .grip`)?.focus()); };
  // Right puts it in the menu just above it, and left takes it out of the menu it is in.
  const side = right => {
    const into = right && list === nav() && !isMenu && nav()[i - 1]?.items, from = !right && list && list !== nav() && nav().findIndex(m => m.items === list);
    if (!into && !(from >= 0 && from !== false)) return;
    list.splice(i, 1);
    if (into) into.push(item); else nav().splice(from + 1, 0, item);
    nowSite().then(() => main.querySelector(`[data-bar="${CSS.escape(name)}"] .grip`)?.focus());
  };
  const el = h('div', { class: 'file page', draggable: 'true', 'data-bar': name, ondragstart: e => { held = item ? { item, from: list } : { page: p }; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', name); e.stopPropagation(); }, ondragend: () => { held = null; mark(); } },
    h('button', { type: 'button', class: 'grip', 'aria-label': list ? `Move ${name}: press the up or down arrow${isMenu ? '' : list === nav() ? ', or right to put it in the menu above' : ', or left to take it out of this menu'}` : `${name}: drag it into the menus`, onkeydown: e => { const d = { ArrowUp: -1, ArrowDown: 1 }[e.key]; if (d) { e.preventDefault(); go(d); } else if (/^Arrow(?:Left|Right)$/.test(e.key)) { e.preventDefault(); side(e.key === 'ArrowRight'); } } }, '⠿'),
    h('div', {}, h('strong', {}, name), isMenu ? hint('A menu that opens, with the pages under it.') : hint(p ? [p.file && code(p.file), p.there ? '' : ' isn’t there yet.'] : item?.href || 'It goes nowhere yet.', where && ` ${where}`)),
    h('div', { class: 'line' },
      p && !p.there && p.file.endsWith('.html') ? act('Start one for me', () => send('start', { file: p.file }, true)) : null,
      act('Edit', () => (isMenu || !p ? editLink(item, list) : p.kind === 'milestones' && s.miles.file ? enter('milestones') : editPage(p.path))),
      p && showIt(p.path),
      list && p ? act('Take out of menu', () => unplace({ item, from: list })) : null, !list && p && p.kind !== 'home' ? act('Put in menu', () => { held = { page: p }; put(nav(), nav().length); }) : null));
  if (list) { dropAt(el); el.addEventListener('drop', e => { if (!held) return; e.preventDefault(); e.stopPropagation(); const after = lower(el, e); mark(); put(list, i + (after ? 1 : 0)); }); }
  if (!isMenu) return el;
  const inside = dropAt(h('div', { class: 'inside' }, item.items.map(x => bar({ item: x, list: item.items })), item.items.length ? null : hint(`Drag a page here to put it in the ${item.label || 'new'} menu.`)), 'in');
  inside.addEventListener('drop', e => { if (!held) return; e.preventDefault(); e.stopPropagation(); mark(); put(item.items, item.items.length); });
  return h('div', {}, el, inside);
}
/** Shows a page in the picture of your site, or, pressed again, goes back to Home. */
const showSays = path => (shown !== path ? 'Show it' : path === home() ? 'Showing now' : 'Stop showing'), showIt = path => h('button', { type: 'button', class: 'act', 'data-show': path, 'aria-pressed': String(shown === path), onclick: () => show(shown === path ? home() : path) }, showSays(path));
/** A dialog. With `save`, what is typed in it is kept only when Save is pressed: save() says what is wrong, or nothing; now() is what
 *  is in the boxes, to see whether it changed; can() is whether it can be saved. */
function dialog(title, kids, { save, now = () => '', can = () => true, word = 'Save', remove } = {}) {
  const shut = () => { if (!d.isConnected) return; if (d.open) d.close(); d.remove(); }, first = JSON.stringify(now()), dirty = () => JSON.stringify(now()) !== first, look = () => { if (save) yes.disabled = !dirty() || !can(); };
  const wrong = h('p', { class: 'wrong', role: 'alert', hidden: true }), no = sure('Cancel', 'Throw away your changes?', shut, () => !dirty());
  const yes = h('button', { type: 'button', class: 'act main', disabled: true, onclick: async () => { yes.disabled = true; const bad = await save(); if (!bad) return shut(); wrong.textContent = bad; wrong.hidden = false; look(); } }, word);
  const d = h('dialog', { 'aria-label': title, onclose: shut, oncancel: e => { if (save && dirty()) { e.preventDefault(); no.click(); } }, oninput: look, onchange: look, onkeydown: e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT' && save && !yes.disabled) { e.preventDefault(); yes.click(); } } },
    h('div', { class: 'dialog-bar' }, h('h2', {}, title), save ? null : act('Close', shut)), kids, save && h('div', { class: 'dialog-end' }, wrong, remove && sure(remove.word, remove.really, async () => { shut(); const bad = await remove.does(); if (bad) trouble({ message: bad }); }), h('span', { class: 'push' }), no, yes));
  document.body.append(d); d.showModal(); d.querySelector('input, textarea, select')?.focus();
  return d;
}
// Asks once more, in the same place, before something goes for good. `skip` says when there is nothing to lose.
const sure = (w, really, does, skip = () => false) => { const b = h('button', { type: 'button', class: 'act', onclick: () => { if (b.dataset.sure || skip()) does(); else { b.dataset.sure = '1'; b.textContent = really; b.classList.add('danger'); } }, onblur: () => { delete b.dataset.sure; b.textContent = w; b.classList.remove('danger'); } }, w); return b; };
const sent = async (at, body) => ((await send(at, body, true)) === null ? trouble1 : '');
const REMIND = '<!-- starter -->';
function editPage(path) {
  const p = s.pages.find(x => x.path === path), item = nav().flatMap(m => [m, ...(m.items || [])]).find(i => pageOf(i)?.path === path), its = { title: p.title || '', description: p.description || '', ...(item ? { label: item.label || '' } : {}) };
  let words = p.words === null ? null : p.words.replace(/<!-- starter -->\n?/, ''), remind = !!p.words?.includes(REMIND), tries = 0, wait;
  const all = () => ({ page: path, ...its, ...(words === null ? {} : { words: (remind ? REMIND + '\n' : '') + words }) });
  const view = h('iframe', { title: `${nameOf(p)}, with what you have typed`, src: `${SITE}${path}?${s.rev}` }), typed = () => { clearTimeout(wait); wait = setTimeout(async () => { try { await ask('/typed', all()); view.src = `${SITE}${path}?typed=${++tries}`; } catch { /* Save says what is wrong */ } }, 400); };
  const set = k => v => { its[k] = v; typed(); };
  dialog(`Edit ${nameOf(p)}`, h('div', { class: 'edit' }, h('div', {},
    item ? box('Its name in the menus', its.label, set('label')) : null, box(p.kind === 'home' ? 'The title in the browser’s tab' : 'Its title', its.title, set('title')), box('What it is, in a sentence', its.description, set('description'), { about: 'Search engines show this.' }),
    words === null ? h('p', {}, /\.md$/i.test(p.file) ? 'Its words are in ' : 'A script makes its words: ', code(p.file), /\.md$/i.test(p.file) ? '. Change them there, and the page follows.' : '') : [box('Its words, as HTML', words, v => { words = v; typed(); }, { rows: 16, cls: 'code', about: ['An address that starts with ', code('@'), ' starts at the top of your site.'] }),
      remind && check('Remind me that this page isn’t finished', true, on => { remind = on; }, 'Turn it off when the words are yours.')]), view),
  { now: all, can: () => its.title.trim() && (!item || its.label.trim()), save: () => sent('edit', () => ({ rev: s.rev, ...all() })), remove: p.kind ? null : { word: 'Delete this page', really: `Delete it, and ${p.file}, for good?`, does: async () => { await send('remove', { page: path }, true); } } });
}
/** A link or a menu: one that is there, in `list`, or a new one. Nothing is in the menus until Save is pressed. */
function editLink(item, list, fresh1) {
  const isMenu = !!item.items, its = structuredClone(item), home1 = list === nav() ? null : nav().findIndex(m => m.items === list), i = list.indexOf(item), was = JSON.stringify(item), there = () => (home1 === null ? nav() : nav()[home1]?.items || []);
  const goes = [...s.pages.map(p => [addr(p.path) ? addr(p.path) + (/index\.html$/.test(p.path) ? '/' : '') : './', nameOf(p)]), [site.license?.page, 'License'], [tree?.page, 'Pedigree'], [site.footer?.github, 'GitHub']].filter(([v]) => typeof v === 'string' && v), other = box('The address', goes.some(([v]) => v === its.href) ? '' : its.href, v => { its.href = v.trim(); }, { ph: 'https://' });
  const to = h('select', { id: 'goes', onchange: e => { other.hidden = !!e.target.value; its.href = e.target.value || other.querySelector('input').value.trim(); } }, goes.map(([value, w]) => h('option', { value }, w)), h('option', { value: '' }, 'Somewhere else'));
  to.value = goes.some(([v]) => v === its.href) ? its.href : ''; other.hidden = !!to.value;
  const change = does => async () => { const l = there(); if (!fresh1 && JSON.stringify(l[i]) !== was) return 'The menus changed since you opened this. Press Cancel, and open it again.'; does(l); return (await nowSite()) === null ? trouble1 : ''; };
  dialog(fresh1 ? (isMenu ? 'Add a menu that opens' : 'Add a link') : isMenu ? 'Edit the menu' : 'Edit the link', [box('Its name', its.label, v => { its.label = v; }),
    isMenu ? fresh1 && hint('Once it is there, drag pages into it.') : [h('div', { class: 'box' }, h('label', { for: 'goes' }, 'Where it goes'), to), other, home1 !== null && box('A few words under it', its.note, v => { if (v.trim()) its.note = v; else delete its.note; }, { about: 'You can leave it blank.' })]],
  { now: () => its, can: () => its.label?.trim() && (isMenu || its.href), word: fresh1 ? 'Add it' : 'Save', save: change(l => { if (fresh1) l.push(its); else l[i] = its; }), remove: fresh1 ? null : { word: isMenu ? 'Delete this menu' : 'Delete this link', really: isMenu && item.items.length ? 'Delete it? Its pages stay.' : 'Delete it?', does: change(l => l.splice(i, 1)) } });
}
function addPage() {
  const its = { title: '', description: '' };
  dialog('Add a page', [box('Its title', '', v => { its.title = v; }), box('What it is, in a sentence', '', v => { its.description = v; }, { about: 'Search engines show this.' })],
    { now: () => its, can: () => its.title.trim(), word: 'Add it', save: async () => { const had = s.pages.length, bad = await sent('page', its); if (!bad && s.pages.length > had) setTimeout(() => editPage(s.pages.at(-1).path)); return bad; } });
}
const needs = () => {
  const row = (good, ...w) => h('li', { class: good ? 'good' : '' }, h('span', { 'aria-hidden': 'true' }, good ? '✓ ' : '○ '), ...w), bad = nav().flatMap(m => [m, ...(m.items || [])]).flatMap(m => { const name = m.label || m.html; return [!name && 'One of them has no name. Press Edit, and give it one.', m.items ? !m.items.length && `The ${name || 'new'} menu is empty. Drag a page into it, or delete it.` : !m.href && `${name || 'One of them'} doesn’t go anywhere yet. Press Edit, and say where.`]; }).filter(Boolean);
  return [h('ul', { class: 'needs' }, bad.length ? bad.map(w => row(false, w)) : row(true, nav().length ? 'Everything in your menus goes somewhere.' : 'Your menus are empty. That is allowed. Most sites have one to five things, with what people should open first at the left.')),
    hint('You don’t have to add Home, How to cite, Milestones, Pedigree, License, What’s new, or GitHub. They are on every page already, in the masthead and the footer.')];
};

// ---- Milestones: a card for each, in the order the page has them.
const KINDS = [['active', 'Now'], ['next', 'Next'], ['later', 'Later'], ['released', 'Released']];
const mileSays = m => (!m.title || s.wrong.some(w => w.step === 'milestones' && w.says.startsWith(`The milestone ${m.title} `)) ? 'Needs a little more' : KINDS.find(([k]) => k === m.status)?.[1] || '');
function mile(u) {
  const key = 'mile' + u.id, { d: m, touch, again } = entry(key, u), set = k => v => { if (v.trim()) m[k] = v; else delete m[k]; touch(); }, out = m.status === 'released';
  const things = m.deliverables ||= [], usual = out ? 'complete' : 'planned', thing = (d, i) => {
    const change = (k, v) => { const o = typeof things[i] === 'string' ? { label: things[i] } : things[i]; o[k] = v; things[i] = o.state && o.state !== usual || o.id || Object.keys(o).length > 2 ? o : o.label; touch(); };
    return h('div', { class: 'thing' }, h('input', { 'aria-label': `Part ${i + 1}`, id: `thing-${m.id}-${i}`, value: d.label ?? d, autocomplete: 'off', oninput: e => change('label', e.target.value), onkeydown: e => { if (e.key === 'Enter') add(); } }),
      h('select', { 'aria-label': `Part ${i + 1} is`, onchange: e => change('state', e.target.value) }, [['planned', 'Planned'], ['active', 'Under way'], ['complete', 'Done']].map(([value, w]) => h('option', { value, selected: (d.state || usual) === value }, w))), h('button', { type: 'button', class: 'act', 'aria-label': `Take out part ${i + 1}`, onclick: () => { things.splice(i, 1); again(); } }, '✕'));
  }, add = () => { things.push(''); again(); $(`thing-${m.id}-${things.length - 1}`)?.focus(); };
  const keep = list => send('miles', () => ({ rev: s.rev, list: { ...miles, milestones: list } })), gone = async () => { await flush(); drafts.delete(key); openKin.delete(key); await keep(miles.milestones.filter(x => x.id !== u.id)); fresh(true); };
  return h('details', { class: 'kin', 'data-mile': m.id, 'data-called': u.title, 'data-key': key, 'data-says': mileSays(u), open: openKin.has(key) || !u.title, ontoggle: e => { if (e.target.open) openKin.add(key); else openKin.delete(key); } },
    h('summary', {}, h('span', { class: 'badge' }, u.release?.version || u.targetVersion || '—'), h('span', {}, u.title || 'A new milestone'), h('span', { class: 'kin-left' }, unsaved(key) ? 'Not saved' : mileSays(u))),
    h('div', {}, box('Its name', m.title, set('title'), { id: `mile-${m.id}` }), box('What it gives people', m.summary, set('summary'), { about: 'One sentence.' }),
      h('fieldset', { class: 'box' }, h('legend', {}, 'Where it is'), h('div', { class: 'line' }, KINDS.map(([k, w]) => h('label', {}, h('input', { type: 'radio', id: `is-${m.id}-${k}`, name: `is-${m.id}`, checked: m.status === k, onchange: () => { m.status = k; if (k === 'released') { m.release ||= { version: m.targetVersion || '', date: (s.facts.version?.[0] === m.targetVersion && s.facts.date?.[0]) || day() }; delete m.targetVersion; } else if (m.release) { if (m.release.version) m.targetVersion = m.release.version; delete m.release; } again(); } }), w)))),
      h('div', { class: 'two' }, box('Version', out ? m.release?.version : m.targetVersion, v => { if (out) { (m.release ||= {}).version = v; touch(); } else set('targetVersion')(v); }, { ph: '0.1.0' }), out && box('The day it came out', m.release?.date, v => { (m.release ||= {}).date = v; touch(); }, { type: 'date' })),
      h('h3', {}, 'What is in it'), things.map(thing), h('div', { class: 'line' }, act('Add a part', add)),
      entryEnd(key, sure('Delete this milestone', 'Yes, delete it', gone), () => keep(miles.milestones.map(x => (x.id === u.id ? { title: '', summary: '', ...m, deliverables: things.filter(t => (t.label ?? t) !== '') } : x))), u.title ? null : gone)));
}
/** Two lists, one for the project's app and one for the website: which one the page is drawn from is for a person to say. */
const pickList = () => h('fieldset', { class: 'box' }, h('legend', {}, 'This project has two lists. Which one is right?'), h('div', { class: 'line' }, s.miles.lists.map((f, i) => h('label', {}, h('input', { type: 'radio', name: 'list', id: `list-${i}`, checked: s.miles.file === f, onchange: async () => { await flush(); for (const k of [...drafts.keys()]) if (k.startsWith('mile')) drafts.delete(k); send('useMiles', { from: f }, true); } }), code(f)))), hint('The page is drawn from the one you choose. Delete the other, so that the two can’t disagree.'));
/** What the file looks like, for someone who would sooner type it. */
const listFormat = () => h('details', { class: 'more-info' }, h('summary', {}, 'I’d like to write the file myself'),
  h('pre', { class: 'old' }, JSON.stringify({ schema: 'inator.product-history.v1', product: site.name, updatedAt: day(), milestones: [{ id: 'first', title: 'The first version', summary: 'What it gives people, in one sentence.', status: 'active', targetVersion: '0.1.0', deliverables: ['One thing in it', { label: 'Another, already done', state: 'complete' }] }] }, null, 2)),
  h('p', {}, 'The ', code('status'), ' is ', code('active'), ', ', code('next'), ', ', code('later'), ', or ', code('released'), '. A released one has its version and date in ', code('release'), ' instead. Every part is explained in ', code('site/kit/milestones.md'), ', in your project.'));
async function addMile() { await flush(); const ids = new Set(miles.milestones.map(m => m.id)); let n = miles.milestones.length + 1; while (ids.has(`milestone-${n}`)) n++; miles.milestones.push({ id: `milestone-${n}`, title: '', summary: '', status: miles.milestones.some(m => m.status === 'active') ? 'next' : 'active', deliverables: [] }); openKin.add(`milemilestone-${n}`); await send('miles', () => ({ rev: s.rev, list: miles }), true); $(`mile-milestone-${n}`)?.focus(); }
const day = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

// ---- License: the usual ones, what each means, and your own.
const LICENSES = [['MIT', 'MIT', 'Anyone can use it for anything. They keep your notice. The most common choice.'], ['Apache-2.0', 'Apache 2.0', 'Like MIT, and it also gives people the right to use any patents of yours that are in it.'], ['BSD-3-Clause', 'BSD, 3 clauses', 'Like MIT, and no one can use your name to promote theirs.'], ['MPL-2.0', 'Mozilla 2.0', 'Anyone can use it. If they change your files and give them out, they share those changes.'], ['GPL-3.0', 'GPL 3', 'Anyone can use it. If they give out something built from it, they share all of it the same way.'], ['Unlicense', 'Unlicense', 'You give up your rights to it. Anyone can do anything, and owes you nothing.']];
function licenseStep() {
  const L = s.license, there = s.has.license, known = LICENSES.find(([id]) => id === L.is), mine = there && !known, pick = chosen || L.is || (mine ? 'own' : ''), notice = /^(?:MIT|BSD)/.test(pick), people = s.cite.authors.map(a => `${a.given} ${a.family}`), names = people.length ? people : [[s.cite.guess.given, s.cite.guess.family].join(' ').trim()].filter(Boolean);
  const holders = () => { const had = L.holder, rest = names.reduce((x, n) => x.replace(n, ''), had).replace(/^(?:[\s,]|\band\b)+|(?:[\s,]|\band\b)+$/g, ''); return h('fieldset', { class: 'box', id: 'holders' }, h('legend', {}, 'Who holds the copyright'), names.map((n, i) => h('label', { class: 'tick' }, h('input', { type: 'checkbox', id: `holder-${i}`, value: n, checked: !had || had.includes(n) }), n)), hint(people.length ? 'These are the people in your citation.' : names.length ? 'From package.json. The people in your citation will be here, too, once you fill it in.' : ['The people in your citation will be here, once you fill it in. ', act('Go to Citation', () => enter('cite'))]), box(names.length ? 'Anyone else, such as an organization' : 'Their name', rest, () => {}, { id: 'holder' })); };
  const held1 = () => { const all = [...document.querySelectorAll('#holders input:checked')].map(x => x.value).concat($('holder').value.trim() || []); return all.length > 2 ? `${all.slice(0, -1).join(', ')}, and ${all.at(-1)}` : all.join(' and '); };
  const back = () => { chosen = ''; drawStep(); drawSteps(); }, ownEnd = () => { const use = act('Use these words', () => send('ownLicense', { words: $('own-words').value }, true), true); use.id = 'use-own'; use.disabled = true; return h('div', { class: 'dialog-end entry-end' }, h('span', { class: 'push' }), act('Cancel', back), use); };
  const radio = (id, name, about) => h('label', { class: 'choice' }, h('input', { type: 'radio', name: 'license', id: `license-${id}`, checked: pick === id, disabled: mine && id !== 'own', onchange: () => { chosen = id; drawStep(); drawSteps(); $(`license-${id}`).focus(); } }), h('span', {}, h('strong', {}, name), h('span', { class: 'hint' }, about)));
  return [h('p', {}, 'The license says what other people may do with your project. Choose one of the usual ones, or bring your own.'),
    h('fieldset', { class: 'choices' }, h('legend', {}, 'Which license?'), LICENSES.map(l => radio(...l)), radio('own', 'My own', mine ? `${L.file} has ${L.found.length ? `${L.found.join(' and ')}, with more words` : 'words that aren’t one of these'}. It is used as it is.` : 'You have the words already.')),
    pick === 'own' ? (there ? null : [box(`Paste it here, and it goes in ${L.file}`, '', v => { $('use-own').disabled = !v.trim(); }, { id: 'own-words', rows: 8 }), ownEnd()]) : pick && pick !== L.is ? [notice && holders(), hint(there ? `This writes over the ${L.is} license in ${L.file}.` : `This writes the whole license in ${L.file}. Nothing is downloaded.`), h('div', { class: 'dialog-end entry-end' }, h('span', { class: 'push' }), act('Cancel', back), act(`Use ${LICENSES.find(([id]) => id === pick)[1]}`, async () => { await flush(); const id = pick, holder = $('holder') ? held1() : ''; chosen = ''; send('license', { id, holder }, true); }, true))] : null,
    there && pick !== 'own' && pick === L.is ? file(L.file, true, { yes: `${known?.[1] || L.is}, word for word${L.holder ? `. Copyright ${L.holder}` : ''}.` }) : null,
    hint('Not sure? ', out('https://choosealicense.com/', 'Choose a License'), ' compares them in plain words. This is a summary, not legal advice.'),
    site.license && [h('h2', {}, 'The License page'), box('The sentence at the top', site.license.say, v => { if (v.trim()) site.license.say = v; else delete site.license.say; keepSite(); }, { about: 'It says the license in a few plain words, above the full one. The license itself is what counts.' }), L.usual && L.usual !== site.license.say ? act(`Use the usual sentence for ${known?.[1] || L.is}`, async () => { await flush(); site.license.say = L.usual; nowSite(); }) : null,
      check('Add up all the licenses for me', !!site.license.sums, on => { if (on) site.license.sums = true; else delete site.license.sums; keepSite(); }, 'A table of what people can do and what they owe, worked out from the license of everything in your Pedigree. It asks you about anything it can’t tell.')]];
}
let chosen = '';

// ---- Pedigree: a button for each file that says what it is built with, and the projects nearby that say they use it.
let around = null, aroundAt = '';
const redraw = () => { drawStep(); drawSteps(); };
async function lookAround(folder = '') { aroundAt = folder; try { around = await ask(`/kin?folder=${encodeURIComponent(folder)}`); } catch (e) { around = { error: e.message }; } if (step === 'family') redraw(); }
const adopt = async (names, kind) => { await flush(); await send('adopt', { folder: aroundAt, names }, true); if (names.length === 1) openKin.add(kind + names[0]); await lookAround(aroundAt); if (tree?.page) show(tree.page); };
const list = a => (a.length > 2 ? `${a.slice(0, -1).join(', ')}, and ${a.at(-1)}` : a.join(' and '));
function builtWith() {
  if (!around) return hint('Looking…');
  if (around.error) return null;
  const files = around.files;
  return [files.map(({ file, names }) => h('div', { class: 'file' }, h('span', { 'aria-hidden': 'true' }, names.length ? '＋' : '✓'), h('div', {}, code(file), hint(names.length ? `It names ${list(names)}.` : 'Everything it names is in the list.')), names.length ? act(`Use ${file}`, () => adopt(names, 'ancestor'), true) : null)),
    files.length ? null : hint('There is no ', code('package.json'), ' or ', code('vendor'), ' folder here to fill this in from, so add each one yourself.'),
    around.notes.length ? h('details', {}, h('summary', {}, 'What it couldn’t read'), around.notes.map(n => h('p', {}, n))) : null];
}
function usedBy() {
  if (!around) return null;
  const mine = s.site.name;
  return [around.error ? h('p', { class: 'wrong' }, around.error) : around.descendants.length ? [around.descendants.map(n => h('div', { class: 'file' }, h('span', { 'aria-hidden': 'true' }, '＋'), h('div', {}, h('strong', {}, n), hint(`Its own Pedigree lists ${mine} as something it is built with.`)), act(`List ${n} here`, () => adopt([n], 'descendant')))), hint('Your Pedigree is a public page, so list only projects that are public.')]
    : (tree?.descendants || []).length ? hint(`Every project beside yours that says it uses ${mine} is listed.`) : hint('None of the projects beside yours, in the folder ', code(around.folder), `, says it uses ${mine}.`),
    h('details', { open: !!around.error }, h('summary', {}, 'My other projects are in another folder'), h('div', { class: 'line' }, box('Which folder?', aroundAt, () => {}, { id: 'others', ph: '../../work' }), act('Look there', () => { const f = $('others').value; around = null; redraw(); lookAround(f); })))];
}

const STEPS = [
  { id: 'name', title: 'Name and logo', page: () => home(), draw: () => [
    h('p', {}, 'These are at the top of every page, and people see them first.'),
    box('Name', site.name, v => { const was = site.name; site.name = v; for (const p of site.pages || []) if (p.home && p.title === was) p.title = v || was; keepSite(); }, { id: 'name' }),
    box('The line under it', site.tagline, v => { site.tagline = v; keepSite(); }, { about: 'A few words that say what it is for, short enough for one line on a phone. You can leave it blank.' }),
    h('div', { class: 'two wells' }, h('div', {}, well('Your logo', 'mark', '', s.has.mark && site.mark), hint('One simple shape that is clear when it is small, on your masthead’s color. An SVG stays sharp at any size; a PNG is fine, too. ', ...(s.has.mark ? ['It is in ', code(site.mark), '.'] : ['It goes in ', code('site/'), '.']))),
      h('div', {}, well('The tab’s picture', 'icon', '', s.has.icon && site.icon), hint('For the browser’s tab. The same shape is best. ', ...(s.has.icon ? ['It is in ', code(site.icon), '.'] : ['It goes in ', code('site/'), '.'])), s.has.mark && act('Use the logo here, too', () => { delete whole.icon; if (asIs.has('mark')) asIs.add('icon'); else asIs.delete('icon'); send('sameIcon', {}, true); }, !s.has.icon)))
  ] },
  { id: 'colors', title: 'Colors', page: () => home(), draw: () => [
    h('p', {}, 'Keep these, or choose your own. Every page changes at once.'),
    h('div', { class: 'line' }, ...[['navy', 'Masthead'], ['cyan', 'Highlight'], ['gold', 'Button']].map(([k, w]) => h('label', {}, h('input', { type: 'color', value: s.colors[k], oninput: e => { const v = e.target.value; later('color' + k, 'colors', () => ({ set: { [k]: v } })); } }), w))),
    hint('They are kept in ', code(s.sheet), '. Other styles of your own can go in that file too. If words get too hard to read on a color, it says so below.')
  ] },
  { id: 'pages', title: 'Pages and menus', page: () => home(), draw: () => {
    const out = s.pages.filter(p => !inMenus(p)), zone = dropAt(h('div', { class: 'zone' }, nav().map(m => bar({ item: m, list: nav() })), nav().length ? null : hint('Drag a page here, or press “Put in menu”.')), 'in'), rest = dropAt(h('div', { class: 'zone' }, out.map(p => bar({ page: p }))), 'in');
    zone.addEventListener('drop', e => { if (!held) return; e.preventDefault(); mark(); put(nav(), nav().length); });
    rest.addEventListener('drop', e => { if (!held) return; e.preventDefault(); mark(); const x = held; held = null; if (x.from && pageOf(x.item)) unplace(x); });
    return [h('div', { class: 'line' }, act('Add a page', addPage, true), act('Add a menu that opens', () => editLink({ label: '', items: [] }, nav(), true)), act('Add a link', () => editLink({ label: '', href: '' }, nav(), true))),
      h('h2', {}, 'In the menus, in this order'), hint('Drag them into the order you want. The first is at the left.'), zone, h('h2', {}, 'Not in the menus'), rest, h('h2', {}, 'What the menus need'), needs()];
  } },
  { id: 'milestones', title: 'Milestones', page: () => s.pages.find(p => p.kind === 'milestones')?.path || home(), draw: () => s.miles.broken ? [h('p', {}, code(s.miles.file), ' can’t be read. Look in it for a comma or a quotation mark too many, or missing.')] : !s.miles.file ? [
      h('p', {}, s.miles.by ? ['You write your Milestones page by hand now, in ', code(s.miles.by), '.'] : ['Your Milestones are at ', code(String(site.footer?.milestones || 'no address yet')), '.']),
      h('h2', {}, 'A page that looks better, with less work'),
      h('p', {}, 'Keep your milestones as a list, and the page is drawn for you, as a timeline: what you are working on now, what comes next, and each version that is out, with its date. You fill in boxes here.'),
      s.miles.lists.length > 1 ? pickList() : [h('p', {}, s.miles.lists.length ? ['This project already has its list, in ', code(s.miles.lists[0]), '.'] : ['The list goes in ', code('site/milestones.json'), ', in the format every inator project uses, so other tools can read it too.']),
        act(s.miles.lists.length ? 'Draw the page from that list' : 'Start a list', () => send('useMiles', {}, true), true)],
      listFormat(),
      hint(s.miles.by ? 'You can also keep the page you have. If you start a list, that page stays in its file, and you copy what you want from it.' : 'You can also keep them where they are.')
    ] : [s.miles.lists.length > 1 && pickList(), h('p', {}, 'What you are working on now, what comes next, and what people can already use. The page is drawn for you.'), act('Add a milestone', addMile, !miles.milestones.length),
      KINDS.map(([k, w]) => { const ms = miles.milestones.filter(m => m.status === k); return ms.length ? [h('h2', {}, w), ms.map(mile)] : null; }), miles.milestones.filter(m => !KINDS.some(([k]) => k === m.status)).map(mile), hint('They are kept in ', code(s.miles.file), ', in the format every inator project uses.'), listFormat()] },
  { id: 'cite', title: 'Citation', page: () => (site.cite && site.cite.page) || home(), draw: () => [
    h('p', {}, 'How to cite tells people how to credit you in something they publish. It is written for you, in four styles, from ', code('CITATION.cff'), ' at the top of your project.'),
    site.cite === false ? h('p', {}, 'This project doesn’t ask to be cited.') : s.has.cite && !s.cite.boxes ? file('CITATION.cff', true, { yes: s.cite.lacks.length ? `It is there, and needs ${s.cite.lacks.join('; ')}. Add that in your editor.` : `${s.cite.authors.map(a => `${a.given} ${a.family}`).join(', ')}. Version ${s.cite.version}, ${s.cite.date}. It has more in it than boxes can show, so change it in your editor.` }) : citeForm()
  ] },
  { id: 'license', title: 'License', page: () => (site.license && site.license.page) || home(), draw: () => (site.license === false ? [h('p', {}, 'This project has no License page.')] : licenseStep()) },
  { id: 'family', title: 'Pedigree', page: () => tree?.page || home(), draw: () => { if (!around) lookAround(aroundAt); const up = tree?.ancestors || [], down = tree?.descendants || []; return [
    h('p', {}, 'Your project’s family tree. It thanks the projects yours is built with, and shows the ones that use it.'),
    h('h2', {}, `What ${s.site.name} is built with`), hint('What people get along with yours, and the tools someone needs to change it. Say what each one does, if you like.'), builtWith(), up.map(u => kin(u, up, 'ancestor')), addKin('ancestor'),
    h('h2', {}, `Projects that use ${s.site.name}`), usedBy(), down.map(u => kin(u, down, 'descendant')), addKin('descendant'),
    s.strays.map(f => h('div', { class: 'file' }, picture('site/pedigree/' + f), h('div', {}, code(f), hint('No project in your list uses this picture.')), sure('Remove it', 'Yes, remove it', () => send('strayPicture', { file: f }, true)))),
    !tree && box('Or, why there is no Pedigree', site.footer?.pedigree?.omit || '', v => { if (v.trim()) (site.footer ||= {}).pedigree = { omit: v }; else delete site.footer?.pedigree; keepSite(); }, { about: 'Only if it isn’t built with anything, and nothing uses it.' })
  ]; } },
  { id: 'links', title: 'Footer links', page: () => home(), draw: () => [
    h('p', {}, 'The same links are at the foot of every site, in the same order. Pedigree and License are there already.'),
    link('github', 'GitHub', s.github.from ? [s.github.from === 'Git' ? 'This project’s own Git settings say so.' : s.github.says ? ['From this line in ', code(s.github.from), ': ', code(s.github.says)] : `From ${s.github.from}.`, ' Change it if it isn’t right.'] : ['Where the code is.', s.github.found && ` Your files say ${s.github.found}.`], 'https://github.com/you/your-project'),
    news(),
    link('milestones', 'Milestones', 'What is done, and what comes next. Every project has one.', 'milestones/'),
    h('h2', {}, 'Documents'),
    check('Put my masthead on my Markdown documents, too', !!site.docs, on => { if (on) site.docs = true; else delete site.docs; keepSite(); }, [s.documents ? `This project has ${s.documents} Markdown ${s.documents === 1 ? 'document' : 'documents'}, such as a changelog or a guide that ends in .md. ` : 'This project has no Markdown documents (files that end in .md) besides its README, so you can leave this off. ', 'GitHub can show each one as a page of your website. With this on, those pages get your masthead, menus, and footer. It works when your site is published straight from a branch, in your project’s Pages settings on GitHub.'])
  ] },
  { id: 'readme', title: 'README', page: () => home(), draw: () => [
    h('p', {}, 'Most people meet your project on GitHub first. Its README gets your masthead, menus, a few buttons, and the footer’s links. Everything you wrote there is kept between them.'),
    box('TL;DR', site.readme?.tldr, v => { site.readme = { ...site.readme, tldr: v }; delete site.readme.omit; keepSite(); }, { id: 'tldr', rows: 4, about: 'Who it is for, and what it does for them, in two or three sentences.' }),
    s.cite.home ? hint('Its links go to ', s.cite.home, ', the address you gave in Citation.') : site.cite ? h('p', { class: 'hint' }, 'Its links need your website’s address, which you give once, in Citation. ', act('Go to Citation', () => enter('cite'))) : box('Your website’s address', site.readme?.url, v => { site.readme ||= {}; if (v.trim()) site.readme.url = v.trim(); else delete site.readme.url; keepSite(); }, { ph: 'https://you.github.io/your-project/' }),
    hint('Its buttons go to the first three pages in your menus, and to your website. To choose your own, or to put a banner under the masthead, add ', code('buttons'), ' or ', code('banner'), ' to ', code('readme'), ' in ', code('site/site.json'), '. ', code('site/kit/reference.md'), ' shows how.'),
    s.oldReadme.length ? [h('h2', {}, 'Your old top and bottom'), h('p', {}, 'These lines of ', code('README.md'), ' do what the new top and bottom do now, so people would see both.'), h('pre', { class: 'old', tabindex: '0', 'aria-label': 'The old lines' }, s.oldReadme.map(p => p.text).join('\n\n')), act('Take these out', () => send('tidyReadme', { parts: s.oldReadme }, true), true), hint('Keep one by changing it in the file, so that it says something the new ones don’t.')] : hint('If the README has an old title, banner, or row of links, this finds it after the new ones are written, and offers to take it out.')
  ] },
  { id: 'finish', title: 'Check and finish', page: () => home(), draw: () => [
    h('p', {}, s.wrong.length ? 'Here is everything that is left. Click one to go to its step.' : 'Everything is filled in, and the check finds nothing to fix.'),
    s.drawn ? s.wrong.length ? null : h('p', {}, '✓ Your files are written, and nothing has changed since.') : act('Write the files', async () => { await flush(); const said = await send('draw', {}, true); if (said) main.querySelector('.found').textContent = said; }, true),
    h('div', { class: 'found', role: 'status' }),
    s.drawn ? null : hint('This writes your pages and the README’s top and bottom into your project. Until then, your site here is only a picture of it.'),
    h('h2', {}, 'After that'),
    h('ol', {}, h('li', {}, 'Open each page once, wide and as a phone. A check can’t tell whether a page looks right.'), h('li', {}, 'Commit everything in ', code('site/'), ', with your pages and ', code('README.md'), '.'), h('li', {}, 'When something changes, run ', code('node site/kit/setup.mjs'), ' again, or change the files yourself and run ', code('node site/kit/build.mjs'), '.'))
  ] }
];
// Who made it, one row for each person, and then what they made.
let citing = null;
function citeForm() {
  const F = s.facts, now = s.cite.boxes, v = citing ||= structuredClone(now || { title: site.name, version: F.version?.[0] || '0.1.0', date: F.date?.[0] || day(), url: site.readme?.url || guess(), people: [{ ...s.cite.guess, orcid: '' }] }), set = k => x => { v[k] = x; };
  // Where a value is from, or a button to take the one the project's own files have now.
  const from = (k, none) => (!F[k] ? none : F[k][0] === v[k] ? `From ${F[k][1]}.` : [`${F[k][1].replace(/^./, c => (F[k][1].includes('.') ? c : c.toUpperCase()))} says ${F[k][0]}. `, act(`Use ${F[k][0]}`, () => { v[k] = F[k][0]; redraw(); })]);
  const write = act('Save', async () => { await flush(); const sent = structuredClone(v); if (await send('cite', sent, false) !== null) { citing = null; fresh(true); } }, true), undo = act('Cancel', () => { citing = null; redraw(); }), look = () => { write.disabled = !citeChanged(); undo.disabled = !now || !citeChanged(); };
  look();
  return h('div', { oninput: look, onchange: look }, h('h2', {}, 'Who made it'), hint('Their names will be public. An ORCID is a researcher’s own number, for someone who has one.'),
    v.people.map((p, i) => h('div', { class: 'person' }, box('Given name', p.given, x => { p.given = x; }, { id: `given-${i}` }), box('Family name', p.family, x => { p.family = x; }, { id: `family-${i}` }), box('ORCID (optional)', p.orcid, x => { p.orcid = x; }, { id: `orcid-${i}`, ph: '0000-0002-1825-0097' }), v.people.length > 1 ? h('button', { type: 'button', class: 'act', 'aria-label': `Take out person ${i + 1}`, onclick: () => { v.people.splice(i, 1); redraw(); } }, '✕') : null)),
    act('Add another person', () => { v.people.push({ given: '', family: '', orcid: '' }); redraw(); $(`given-${v.people.length - 1}`).focus(); }),
    h('h2', {}, 'What they made'), now ? null : hint('This goes in ', code('CITATION.cff'), ', a standard file that GitHub and Zenodo read, too.'), h('div', { class: 'person top' }, box('What to call it', v.title, set('title'), { about: v.title === s.site.name ? 'Your project’s name, from the first step.' : null }), box('Version', v.version, set('version'), { about: from('version', now ? null : 'None of your files say one yet.') }), box('The day it came out', v.date, set('date'), { type: 'date', about: from('date', now ? null : 'Today. Nothing here says when a version came out.') })),
    F.bare && check('Put the version in package.json, too', !!v.alsoPackage, on => { if (on) v.alsoPackage = true; else delete v.alsoPackage; }, 'Your package.json has none. Then the next time, this page reads it from there.'),
    box('The website’s address', v.url, set('url'), { ph: 'https://you.github.io/your-project/', about: now ? 'Change the version and date with each release.' : guess() ? 'This is a guess, from your project’s address on GitHub. Is it right?' : 'Where your site will be.' }),
    h('div', { class: 'dialog-end entry-end' }, h('span', { class: 'push' }), undo, write));
}
// Whether anything in those boxes is different from the file. What is typed there is kept until it is saved.
const citeChanged = () => !!citing && (!s.cite.boxes || JSON.stringify(citing) !== JSON.stringify(s.cite.boxes));
const guess = () => { const [, who, what] = /github\.com\/([\w.-]+)\/([\w.-]+)/.exec(site.footer?.github || '') || []; return who ? `https://${who.toLowerCase()}.github.io/${what}/` : ''; };
const home = () => s.pages.find(p => p.path === 'index.html')?.path || s.pages[0]?.path || 'index.html';

// ---- The site: beside the steps where there is room, and a small one in the corner, which opens, where there isn't.
let shown = '', phone = false;
const pageList = () => [...s.pages.map(p => [p.path, nameOf(p)]), ...(site.cite ? [[site.cite.page, 'How to cite']] : []), ...(site.license ? [[site.license.page, 'License']] : []), ...(tree ? [[tree.page || 'site/pedigree.html', 'Pedigree']] : [])].filter(([p]) => p);
function controls() {
  const el = h('div', { class: 'controls' }, h('label', {}, 'Page ', h('select', { 'data-page': true, onchange: e => show(e.target.value) })), h('label', {}, 'On ', h('select', { 'data-width': true, onchange: e => { phone = e.target.value === 'phone'; views(); } }, h('option', { value: '' }, 'a computer'), h('option', { value: 'phone' }, 'a phone'))), act('Reload', () => { for (const f of document.querySelectorAll('iframe[data-view]')) f.dataset.at = ''; if (!pageList().some(([p]) => p === shown)) shown = home(); views(); }), h('a', { 'data-alone': true, target: '_blank', rel: 'noopener' }, 'Open it alone'));
  return el;
}
/** Draws the site in every place it is shown. */
function views() {
  for (const f of document.querySelectorAll('iframe[data-view]')) { const p = f.dataset.view || shown, at = `${SITE}${p}?${s.rev}`; if (at !== f.dataset.at) { f.src = at; f.dataset.at = at; } f.classList.toggle('phone', phone && !f.closest('#small')); }
  for (const b of document.querySelectorAll('[data-show]')) { const on = b.dataset.show === shown; b.setAttribute('aria-pressed', on); b.textContent = showSays(b.dataset.show); b.disabled = on && b.dataset.show === home(); }
  const list = pageList();
  for (const x of document.querySelectorAll('[data-page]')) { if (x.options.length !== list.length || [...x.options].some((o, i) => o.value !== list[i][0] || o.text !== list[i][1])) x.replaceChildren(...list.map(([value, w]) => h('option', { value }, w))); x.value = shown; }
  for (const x of document.querySelectorAll('[data-width]')) x.value = phone ? 'phone' : '';
  for (const x of document.querySelectorAll('[data-alone]')) x.href = `${SITE}${shown}`;
}
// A link pressed in there goes to another page, which says so: the menu above, and the other places it is shown, follow.
window.addEventListener('message', e => {
  const f = e.origin === new URL(SITE).origin && [...document.querySelectorAll('iframe[data-view=""]')].find(x => x.contentWindow === e.source), { page, search } = e.data || {};
  if (!f || typeof page !== 'string' || search === `?${s.rev}` || search === new URL(f.dataset.at || SITE).search && search) return;
  const p = !page || page.endsWith('/') ? page + 'index.html' : page;
  f.dataset.at = pageList().some(([x]) => x === p) ? `${SITE}${p}?${s.rev}` : '';
  if (f.dataset.at) { shown = p; views(); } else for (const x of document.querySelectorAll('[data-page]')) x.value = '';
});
function show(page) { shown = page || home(); views(); }
function large() { const d = dialog('Your site now', [controls(), h('div', { class: 'frame' }, h('iframe', { title: 'Your site as it is now', 'data-view': '' }))]); d.classList.add('large'); views(); }
function drawShow() { show(pageList().some(([p]) => p === shown) ? shown : home()); }
const leftIn = id => (id === 'finish' ? s.wrong : s.wrong.filter(w => w.step === id));
// ---- The next thing to do: each in turn, in the order of the steps, and the place where it is done.
const inOrder = () => STEPS.flatMap(t => s.wrong.filter(w => w.step === t.id));
let last = -1;
function nextLeft() {
  const all = inOrder();
  if (!all.length) return enter('finish');
  // From the step you are on, and on from the last one it showed you, unless that one is done.
  const here = STEPS.findIndex(t => t.id === step), same1 = all[last]?.says === lastSaid, from = last >= 0 && same1 ? last + 1 : all.findIndex(w => STEPS.findIndex(t => t.id === w.step) >= here);
  return visit(all[from < 0 || from >= all.length ? 0 : from]);
}
let lastSaid = '';
async function visit(w) {
  last = inOrder().findIndex(x => x.says === w.says); lastSaid = w.says;
  if (w.step !== step) await enter(w.step);
  const named = [...main.querySelectorAll('.kin')].find(d => { const n = d.dataset.name || (d.dataset.mile && miles?.milestones.find(m => m.id === d.dataset.mile)?.title); return n && (w.says.startsWith(n + ' ') || w.says.startsWith(n + '’') || w.says.startsWith(`Does ${n} go`) || w.says.startsWith(`The milestone ${n} `)); }) || [...main.querySelectorAll('.page')].find(d => [...d.querySelectorAll('code')].some(c => w.says.includes(c.textContent.split('/').pop())) || w.says.startsWith(`The menus: ${d.dataset.bar} `));
  if (named?.tagName === 'DETAILS') named.open = true;
  const wells = main.querySelectorAll('.well'), at = named || (w.step === 'name' && wells.length ? (/logo/.test(w.says) ? wells[0] : /tab/.test(w.says) ? wells[1] : null) : null) || main, box1 = [...at.querySelectorAll('input:not([type=color]), textarea')].find(x => !x.disabled && (/^Does /.test(w.says) ? x.type === 'radio' : !/radio|checkbox/.test(x.type) && !x.value && !x.id.startsWith('add-') && !x.id.startsWith('others'))) || at.querySelector('.line .act, .act.main') || main.querySelector('.todo');
  const spot = (named && /^Does /.test(w.says) && box1.closest('.box')) || named || box1.closest('.box, .well') || box1;
  for (const x of main.querySelectorAll('.do-this')) x.remove();
  if (!spot.matches('.todo')) spot.before(h('p', { class: 'do-this', role: 'status' }, w.says));
  box1.focus({ preventScroll: true }); spot.scrollIntoView({ block: 'center' });
  spot.classList.add('spot'); setTimeout(() => spot.classList.remove('spot'), 1600);
}
function drawSteps() {
  const done = STEPS.filter(t => !leftIn(t.id).length && (t.id !== 'finish' || s.drawn)).length, percent = Math.round(100 * done / STEPS.length);
  $('bar').value = percent; $('percent').textContent = `${percent}% done`; $('done').hidden = false;
  $('steps').querySelector('ol').replaceChildren(...STEPS.map(t => { const n = leftIn(t.id).length; return h('li', {}, h('button', { type: 'button', class: n ? '' : 'done', 'aria-current': t.id === step ? 'step' : null, onclick: () => enter(t.id) }, h('span', { class: 'dot', 'aria-hidden': 'true' }), h('span', {}, t.title, h('small', {}, n ? `${n} left` : t.id === 'finish' && !s.drawn ? 'Ready to write' : 'Done')))); }));
  const here = $('steps').querySelector('[aria-current]'), row = $('steps').querySelector('ol');
  if (here && row.scrollWidth > row.clientWidth) {
    // It starts at the beginning of a step, so that no name is cut off at the left. At the very end there may be no such place.
    const x = el => el.offsetLeft - row.offsetLeft, at = x(here.parentElement), most = row.scrollWidth - row.clientWidth, want = Math.min(most, at - (row.clientWidth - here.offsetWidth) / 2), starts = [...row.children].map(x);
    row.scrollLeft = want <= 0 ? 0 : Math.max(0, (starts.find(p => p >= want && p <= at && p <= most) ?? starts.findLast(p => p <= most && at + here.offsetWidth - p <= row.clientWidth) ?? most + 12) - 12);
  }
  const all = inOrder(), n = all.length, go = $('next-left');
  go.hidden = !n && s.drawn; go.textContent = n ? 'Next thing to do' : 'Finish';
  const todo = main.querySelector('.todo'), left = leftIn(step), next = main.querySelector('.next');
  if (todo) { todo.className = left.length ? 'todo' : 'todo clear'; todo.replaceChildren(h('h2', {}, left.length ? `Left ${step === 'finish' ? 'to do' : 'in this step'}: ${left.length}` : step === 'finish' ? 'Nothing is left.' : 'This step is done.'), left.length ? h('ul', {}, left.map(w => h('li', {}, h('button', { type: 'button', onclick: () => visit(w) }, w.says)))) : ''); }
  const more = ['family', 'finish'].includes(step) && around?.files ? around.files.filter(f => f.names.length) : [];
  if (todo && !left.length && more.length) todo.append(...more.map(f => h('p', {}, code(f.file), ` names ${list(f.names)}, which Pedigree doesn’t list. `, step === 'family' ? `Press “Use ${f.file}”, above, if your project is built with ${f.names.length > 1 ? 'them' : 'it'}.` : act('Go to Pedigree', () => enter('family')))));
  if (next) next.textContent = left.length ? 'Come back to this later' : 'Next';
  const open = step === 'finish' ? [['family', ['ancestor', 'descendant']], ['milestones', ['mile']]].map(([id, k]) => [id, unsavedIn(k)]).filter(([, names]) => names.length) : [];
  if (todo && open.length) todo.append(...open.map(([id, names]) => h('p', {}, `You changed ${list(names)}, and haven’t saved that. `, act('Go there', () => enter(id)))));
  for (const d of main.querySelectorAll('.kin')) { const m = d.dataset.mile && miles?.milestones.find(x => x.id === d.dataset.mile); d.dataset.says = m ? mileSays(m) : s.wrong.some(w => w.step === 'family' && about(w.says, d.dataset.name)) ? 'Needs a little more' : ''; wake(d.dataset.key); }
}
function drawStep() {
  const i = STEPS.findIndex(t => t.id === step), t = STEPS[i];
  count = 0;
  main.replaceChildren(h('h1', {}, t.title), ...t.draw().flat(Infinity).filter(Boolean), h('section', { class: 'todo', 'aria-live': 'polite' }), h('div', { class: 'onward' }, i ? act('Back', () => enter(STEPS[i - 1].id)) : h('span'), i < STEPS.length - 1 ? h('button', { type: 'button', class: 'act main next', onclick: () => enter(STEPS[i + 1].id) }, 'Next') : null));
}
/** After a change: the steps, the site, and, with `again`, the step's own boxes, with the cursor where it was. */
function fresh(again) {
  $('project').textContent = `Setting up ${s.site.name || 'your project'}`;
  // A box of the family tree holds on to its project, so the tree is only a new copy when the boxes are new.
  if (again ? !timers.has('site') : !timers.has('site') && JSON.stringify(site) !== JSON.stringify(s.site)) site = structuredClone(s.site);
  if (again) {
    const at = document.activeElement, inside = main.contains(at) && at !== main, id = inside ? at.id : '', typed = id && /^(?:INPUT|TEXTAREA)$/.test(at.tagName) ? [at.selectionStart, at.selectionEnd] : null, y = scrollY;
    const half = Object.fromEntries(['others', 'holder', 'own-words'].map(k => [k, $(k)?.value]));
    tree = s.tree && structuredClone(s.tree);
    if (!timers.has('miles')) miles = s.miles.list && structuredClone(s.miles.list);
    drawStep();
    for (const [k, v] of Object.entries(half)) if (v && $(k)) $(k).value = v;
    if ($('use-own')) $('use-own').disabled = !$('own-words').value.trim();
    if (inside) (id && $(id) || main).focus({ preventScroll: true });
    if (typed?.[0] != null && $(id)) $(id).setSelectionRange(...typed);
    scrollTo(0, y);
  }
  drawSteps(); drawShow();
}

async function enter(id) {
  await flush();
  if (id === 'family' || id === 'finish') { around = null; await lookAround(aroundAt); }
  step = id;
  $('project').textContent = `Setting up ${s.site.name || 'your project'}`;
  site = structuredClone(s.site); tree = s.tree && structuredClone(s.tree); miles = s.miles.list && structuredClone(s.miles.list);
  chosen = ''; if (!s.cite.boxes || !citeChanged()) citing = null;
  history.replaceState(null, '', '#' + id);
  shown = STEPS.find(t => t.id === id).page();
  drawStep(); drawSteps(); drawShow();
  main.focus({ preventScroll: true }); scrollTo(0, 0);
}
function begin(look, folder) {
  const done = look.kind === 'ready' && !look.does.length && !look.first.length;
  if (done) return false;
  const title = { new: `Let’s set up ${folder}`, older: `Let’s move ${folder} to the new kit`, ready: `There is a newer kit for ${folder}`, nowhere: 'Not here' }[look.kind];
  main.replaceChildren(...[h('h1', {}, title), look.kind === 'new' ? h('p', { class: 'lede' }, 'You fill in a few boxes, one step at a time. It tells you what file goes where, checks as you go, and shows you your site the whole way.') : null,
    look.first.length ? [h('h2', {}, 'First'), h('ul', {}, look.first.map(w => h('li', {}, w)))] : null,
    look.does.length ? [h('h2', {}, 'What it will do'), h('ul', {}, look.does.map(w => h('li', {}, w))), h('p', {}, 'Nothing has changed yet.')] : null, look.kept ? h('p', { class: 'wrong' }, look.kept) : null,
    h('div', { class: 'line' }, look.first.length ? act('I did that: look again', start, true) : act(look.kind === 'new' ? 'Start' : 'Go ahead', async e => { e.target.disabled = true; tell('Working…'); try { const got = await ask('/begin', {}); s = got.state; open(true); } catch (x) { e.target.disabled = false; trouble(x); } }, true), look.kind === 'ready' && !look.first.length ? act('Not now', async () => { s = await ask('/state'); open(); }) : null)].flat().filter(Boolean));
  return true;
}
function open(anew) { for (const k of ['steps', 'show', 'corner']) $(k).hidden = false; $('show').querySelector('.controls')?.remove(); $('show').querySelector('h2').after(controls()); tell(''); const at = STEPS.find(t => '#' + t.id === location.hash)?.id; enter(at && !anew && !(at === 'finish' && s.wrong.length) ? at : (STEPS.find(t => leftIn(t.id).length) || STEPS.at(-1)).id); }
async function start() {
  try {
    const { look, folder } = await ask('/state?look');
    $('project').textContent = `Setting up ${folder}`;
    if (!begin(look, folder)) { s = await ask('/state'); open(); }
  } catch (e) { main.replaceChildren(h('h1', {}, 'That didn’t start'), h('p', { class: 'wrong', role: 'alert' }, e.message)); }
}
$('small').addEventListener('click', large);
$('next-left').addEventListener('click', nextLeft);
$('corner').querySelector('select').addEventListener('change', e => show(e.target.value));
// What stays in view as you scroll stays under the bar, however tall the bar is.
const topBar = document.querySelector('.top-bar');
new ResizeObserver(() => document.documentElement.style.setProperty('--bar', `${topBar.offsetHeight}px`)).observe(topBar);
// A picture dropped beside its place would open in the page's stead.
for (const k of ['dragover', 'drop']) window.addEventListener(k, e => e.preventDefault());
// A file put in its folder, or changed in an editor, shows up here by itself.
setInterval(async () => {
  if (!s || busy || timers.size || document.hidden || document.querySelector('dialog[open]:not(.large)')) return;
  try { const now = await ask(`/state?rev=${s.rev}`); if (!now.same && !busy && !timers.size && now.site) { s = now; fresh(true); } } catch (e) { tell(e.message); }
}, 1500);
start();
