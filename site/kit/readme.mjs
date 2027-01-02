// The project's README on GitHub: the site's own masthead, a few big buttons, and a TL;DR at the top, and the footer's
// links at the bottom, all from the settings the site already has. GitHub takes styling out of a README, so the masthead
// is a row of pictures, each a link with words for people who can't see it. Each is drawn twice, for a wide window and
// for a phone. Pure: it returns files, and writes none.
import { esc, OUT } from './pages.mjs';
import { footerLinks } from './footer.mjs';

const FROM = 'written by the site kit from the site’s settings. Change it there.';
export const START = `<!-- masthead:top · ${FROM} -->`;
export const END = '<!-- masthead:end · everything from here to the next masthead line is yours. -->';
export const FOOT = `<!-- masthead:foot · ${FROM} -->`;
export const FOOT_END = '<!-- masthead:foot-end -->';
const MARKS = [/<!-- masthead:top\b[^]*?-->/g, /<!-- masthead:end\b[^]*?-->/g, /<!-- masthead:foot(?!-)\b[^]*?-->/g, /<!-- masthead:foot-end\b[^]*?-->/g];
const stop = s => { throw Object.assign(new Error(s), { wrong: [s] }); };
const SERIF = 'Georgia, \'Times New Roman\', serif', SANS = '-apple-system, \'Segoe UI\', Helvetica, Arial, sans-serif';
const WIDE = { w: 900, h: 78 }, SMALL = { w: 360, h: 56 };   // the whole masthead's size; 78 is its height on the site too

/** The site's own colors: the last stylesheet that sets one wins, as in a browser. */
export const colors = sheets => Object.fromEntries(['navy', 'cyan', 'gold'].map(k => [k, sheets.map(s => new RegExp(`--${k}:\\s*(#[0-9a-f]{3,8})\\b`, 'i').exec(s)?.[1]).filter(Boolean).at(-1)]));

// A picture drawn inside another. `art` is { type, text } for an SVG, or { type, base64 } for any other.
function inside(art, x, y, size) {
  const at = `x="${x}" y="${y}" width="${size}" height="${size}"`;
  if (art.type !== 'image/svg+xml') return `<image ${at} href="data:${art.type};base64,${art.base64}"/>`;
  const [, attrs, inner] = /<svg\b([^>]*)>([^]*)<\/svg>/i.exec(art.text) || stop('The logo is not an SVG picture the README can use.');
  const one = k => new RegExp(`\\s${k}="([^"]*)"`).exec(attrs)?.[1];
  const box = one('viewBox') || `0 0 ${parseFloat(one('width')) || 64} ${parseFloat(one('height')) || 64}`;
  const rest = attrs.replace(/\s(?:xmlns|viewBox|width|height|x|y|role|aria-[a-z]+|class|id)="[^"]*"/g, '');
  return `<svg ${at} viewBox="${box}"${rest}>${inner}</svg>`;
}
const size = s => [...String(s)].length;
const words = (s, x, y, px, fill, more = '') => `<text x="${x}" y="${y}" font-family="${SANS}" font-size="${px}" font-weight="700" fill="${fill}"${more}>${esc(s)}</text>`;
const fit = (s, most, each, room) => Math.min(most, Math.floor(room / (Math.max(1, size(s)) * each) * 10) / 10);

/** The masthead, as rows of { file, label, href, percent, wide, small }: each a picture that is a link. */
export function mastheadPictures(site, { mark, cite }, c) {
  // The background goes past the edges, so that no line shows between two of them.
  const draw = (percent, { w, h }, what) => { const at = Math.round(w * percent) / 100; return `<svg xmlns="http://www.w3.org/2000/svg" width="${at}" height="${h}" viewBox="0 0 ${at} ${h}"><rect x="-9" y="-9" width="${at + 18}" height="${h + 18}" fill="${c.navy}"/>${what(at)}</svg>\n`; };
  const piece = (file, label, href, percent, wide, small) => ({ file, label, href, percent, wide: draw(percent, WIDE, wide), small: draw(percent, SMALL, small) });
  const menus = (site.nav || []).map(m => ({ label: m.label, href: m.href || m.items[0].href }));   // a menu that opens can't here: it goes to its first page
  const room = l => Math.max(Math.ceil((size(l) * 9.4 + 24) / WIDE.w * 100), Math.ceil((size(l) * 6.1 + 7) / SMALL.w * 100));
  const medal = site.cite ? 19 : 0, wanted = menus.reduce((t, m) => t + room(m.label), 0), own = 100 - medal - wanted < 40;
  if (wanted > 100) stop('The README’s masthead has no room for so many menus. Put some of them together in one, with items.');
  const nav = menus.map((m, i) => piece(`menu-${i + 1}`, m.label, m.href, room(m.label),
    w => words(m.label, w / 2, 45, 16, '#cfdef4', ' text-anchor="middle"'), w => words(m.label, w / 2, 33, 10.5, '#cfdef4', ' text-anchor="middle"')));
  const brand = (x, logo, top, name, line) => w => `${inside(mark, x, top, logo)}<text x="${x + logo + 9}" y="${site.tagline ? name[1] : name[1] + name[0] / 4}" font-family="${SERIF}" font-size="${fit(site.name, name[0], .56, w - x - logo - 14)}" fill="#ffffff">${esc(site.name)}</text>${site.tagline ? `<text x="${x + logo + 10}" y="${line[1]}" font-family="${SANS}" font-size="${fit(site.tagline, line[0], .55, w - x - logo - 14)}" font-weight="600" fill="#a5c2e4">${esc(site.tagline)}</text>` : ''}`;
  const first = [piece('name', site.name + (site.tagline ? ': ' + site.tagline : ''), '@', 100 - medal - (own ? 0 : wanted), brand(20, 50, 14, [24, 36], [14.7, 57]), brand(8, 30, 13, [17, 27], [9.5, 41])),
    ...(own ? [] : nav),
    ...(medal ? [piece('cite', 'How to cite', site.cite.page, medal,
      () => `<rect width="1" height="78" fill="#ffffff" fill-opacity=".2"/>${inside(cite, 18, 21, 36)}${words('How to cite', 63, 45, 16, '#cfdef4')}`,
      w => `<rect width="1" height="56" fill="#ffffff" fill-opacity=".2"/>${inside(cite, w / 2 - 13, 7, 26)}${words('How to cite', w / 2, 46, 9.5, '#cfdef4', ' text-anchor="middle"')}`)] : [])];
  if (!own) return [first];
  return [first, [...nav, ...(wanted < 100 ? [piece('rest', '', '', 100 - wanted, () => '', () => '')] : [])]];
}
/** A button as a picture. The first is filled with the site's gold, and the others with its navy. */
export function buttonPicture(label, first, c) {
  const w = Math.round(64 + size(label) * 13.8);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="64" viewBox="0 0 ${w} 64"><rect x="2" y="2" width="${w - 4}" height="60" rx="12" fill="${first ? c.gold : c.navy}" stroke="${c.gold}" stroke-width="3"/><text x="${w / 2}" y="41" text-anchor="middle" font-family="${SANS}" font-size="25" font-weight="700" fill="${first ? c.navy : '#ffffff'}">${esc(label)}</text></svg>\n`;
}

/** What is left, in your part of the README, of an older top or bottom: the project's name as a title, and blocks of only
 *  pictures and links that go where the new ones go. Each is { from, to, text }, by line. */
export function oldParts(site, text, home = '') {
  const [, end, foot] = MARKS.map(m => [...text.matchAll(m)][0]);
  if (!end || !foot || foot.index < end.index) return [];
  const url = site.readme?.url || home, first = end.index + end[0].length, mine = text.slice(first, foot.index), out = [], plain = s => s.replace(/<[^>]*>/g, '').replace(/[^\p{L}\p{N}]+/gu, '').toLowerCase();
  const at = h => (/^(?:https?:)?\/\//.test(h) ? h : url + h.replace(/^@/, '')).replace(/index\.html$/, '').replace(/\/$/, ''), feet = new Set(footerLinks(site).map(l => at(l.href)));
  let under = false, n = text.slice(0, first).split('\n').length, block = [], fenced = false;
  const close = () => {
    const b = block.join('\n'), from = n - block.length, heading = /^#\s+(.+)|^<h1\b[^>]*>([^]*?)<\/h1>\s*$/.exec(b.trim()); block = [];
    if (!b.trim()) return;
    if (/^##\s|^<h2\b/.test(b.trim())) { under = true; return; }
    const links = [...b.matchAll(/\shref="([^"]*)"|\]\(([^)\s]+)\)/g)].map(m => at(m[1] ?? m[2])), only = !b.replace(/<!--[^]*?-->/g, '').replace(/\[!\[[^\]]*\]\([^)]*\)\]\([^)]*\)|!?\[[^\]]*\]\([^)]*\)/g, '').replace(/<a\b[^]*?<\/a>/g, '').replace(/<[^>]*>/g, '').replace(/[\s·|•,*_-]+/g, '');
    const title = !under && heading && plain(heading[1] || heading[2]) === plain(site.name), top = !under && only && url && links.some(l => l.startsWith(at(url))), bottom = only && links.filter(l => feet.has(l)).length > 1;
    if (title || top || bottom) out.push({ from, to: from + b.split('\n').length - 1, text: b });
  };
  for (const line of mine.split('\n')) {
    if (/^\s*(?:```|~~~)/.test(line)) fenced = !fenced;
    if (!line.trim() && !fenced) { close(); n++; } else { block.push(line); n++; }
  }
  close();
  return out;
}
/** The README without them. */
export const withoutOld = (text, parts) => { const l = text.split('\n'); for (const p of [...parts].reverse()) l.splice(p.from - 1, p.to - p.from + 1 + (l[p.to]?.trim() === '' ? 1 : 0)); return l.join('\n'); };

/** The README and its pictures, as { path: text }. `old` is the README there is now ('' for none), `art` the logo and the
 *  How to cite mark, `c` the colors, and `home` the site's address, which CITATION.cff has. */
export function readme(site, old, art, c, home = '') {
  const r = site.readme, url = r.url || home, folder = r.folder || 'site/readme/', out = {};
  if (!/^https:\/\/\S+\/$/.test(url)) stop('The README needs the site’s own address, which starts with https:// and ends with /. Put it in CITATION.cff, as url, or in readme.url.');
  if (!String(r.tldr || '').trim()) stop('readme.tldr is missing: a few sentences that say what the project is for.');
  const pages = (site.nav || []).flatMap(m => m.items || [m]), buttons = r.buttons || [...pages.slice(0, 3), { href: '@', label: 'See the website' }];
  if (!buttons.length || buttons.length > 4) stop('readme.buttons has one to four buttons. Leave it out to have them made from your menus.');
  for (const l of buttons) if (!l.label?.trim() || !l.href?.trim()) stop('Each of readme.buttons needs a label and an href.');
  if (r.banner && (!r.banner.src || !r.banner.alt?.trim())) stop('readme.banner needs src, and alt: what it shows, in words.');
  const to = href => esc(OUT.test(href) ? href : url + href.replace(/^@/, ''));
  const picture = p => {
    const wide = `${folder}masthead-${p.file}.svg`, small = `${folder}masthead-${p.file}-small.svg`;
    out[wide] = p.wide; out[small] = p.small;
    const img = `<picture><source media="(max-width: 640px)" srcset="${esc(small)}"><img src="${esc(wide)}" width="${p.percent}%" align="top" alt="${esc(p.label)}"></picture>`;
    return p.href ? `<a href="${to(p.href)}">${img}</a>` : img;
  };
  const button = (b, i) => {
    const file = `${folder}button-${i + 1}.svg`;
    out[file] = buttonPicture(b.label, !i, c);
    return `  <a href="${to(b.href)}"><img src="${esc(file)}" height="56" alt="${esc(b.label)}"></a>`;
  };
  // No space between the pictures of a row, or they come apart.
  const top = `${START}
<p>${mastheadPictures(site, art, c).map(row => row.map(picture).join('')).join('<br>')}</p>
${r.banner ? `\n<p><a href="${esc(url)}"><img src="${esc(r.banner.src)}" width="100%" alt="${esc(r.banner.alt)}"></a></p>\n` : ''}
<p align="center">
${buttons.map(button).join('\n')}
</p>

## TL;DR

${r.tldr.trim()}

${END}`;
  const foot = `${FOOT}
<hr>
<p align="center">${footerLinks(site).map(l => `<a href="${to(l.href)}"><b>${esc(l.label)}</b></a>`).join(' · ')}</p>
${FOOT_END}`;
  const found = MARKS.map(m => [...old.matchAll(m)]), count = found.map(f => f.length).join('');
  if (count === '0000') out['README.md'] = `${top}\n${old.trim() ? '\n' + old.trimEnd() + '\n' : ''}\n${foot}\n`;   // the first time: all there was is kept, between them
  else if (count === '1111' && found.every((f, i) => !i || found[i - 1][0].index < f[0].index)) {
    const [[a], [b], [d], [e]] = found;
    out['README.md'] = old.slice(0, a.index) + top + old.slice(b.index + b[0].length, d.index) + foot + old.slice(e.index + e[0].length);
  } else stop('README.md should have four masthead lines, one of each and in order: top, end, foot, and foot-end. Put back the one that is gone, or take them all out to start again.');
  return out;
}
