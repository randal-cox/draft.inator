// The examples' pictures, drawn here so they are the project's own (CC0): the gallery's (site/examples/) and the two
// sample masks. The same drawing every time. With Playwright installed: node scripts/example-pictures.cjs [name …]
const path = require('node:path'), fs = require('node:fs');
const ROOT = path.join(__dirname, '..');
let seed = 7;
const rnd = (a = 1, b) => { seed = (seed * 16807) % 2147483647; const r = seed / 2147483647; return b === undefined ? r * a : a + r * (b - a); };
const f = n => Math.round(n * 10) / 10;
const many = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join('');
const lin = (id, stops, v = 'x1="0" y1="0" x2="0" y2="1"') => `<linearGradient id="${id}" ${v}>${stops.map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}"${a === undefined ? '' : ` stop-opacity="${a}"`}/>`).join('')}</linearGradient>`;
const rad = (id, stops, v = 'cx=".5" cy=".5" r=".5"') => `<radialGradient id="${id}" ${v}>${stops.map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}"${a === undefined ? '' : ` stop-opacity="${a}"`}/>`).join('')}</radialGradient>`;
const svg = (w, h, defs, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><defs>${defs}</defs>${body}</svg>`;
const GRAIN = '<filter id="grain" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency=".012 .22" numOctaves="4" seed="4"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 .9 -.32"/><feComposite in2="SourceGraphic" operator="in"/></filter>'
  + '<filter id="soft"><feGaussianBlur stdDeviation="14"/></filter><filter id="softer"><feGaussianBlur stdDeviation="5"/></filter>';

// A carved, painted mask, lit from the upper left.
function mask({ hi, mid, low, back, back2, trim }) {
  const face = 'M480 62C610 62 690 140 700 270C708 400 620 560 480 586C340 560 252 400 260 270C270 140 350 62 480 62Z';
  const eye = s => `<g transform="translate(${480 + s * 98} 288) scale(${s} 1)">
    <path d="M-66 4C-40-38 26-44 66-8C34 26-34 34-66 4Z" fill="${low}" opacity=".8" transform="translate(0 7) scale(1.12 1.25)"/>
    <path d="M-60 4C-36-28 24-34 58-8C30 18-30 24-60 4Z" fill="#0b0808"/>
    <path d="M-60 4C-36-28 24-34 58-8" fill="none" stroke="${hi}" stroke-width="4" opacity=".75" transform="translate(0 -9)"/>
    <path d="M-82-58C-40-104 40-104 96-52C44-76-36-78-82-58Z" fill="${trim}"/>
    ${[0, 1, 2].map(i => `<path d="M${-40 + i * 8} ${70 + i * 20}Q${26 + i * 4} ${96 + i * 20} ${88 - i * 10} ${52 + i * 20}" fill="none" stroke="${trim}" stroke-width="7" stroke-linecap="round" opacity="${0.95 - i * 0.18}"/>`).join('')}</g>`;
  return svg(960, 640, lin('b', [[0, back2], [1, back]]) + rad('glow', [[0, hi, .38], [1, hi, 0]]) + GRAIN
    + rad('m', [[0, hi], [.5, mid], [1, low]], 'cx=".36" cy=".26" r=".85"') + lin('nose', [[0, hi], [1, mid]], 'x1="0" y1="0" x2="1" y2="0"'),
  `<rect width="960" height="640" fill="url(#b)"/><ellipse cx="400" cy="270" rx="460" ry="360" fill="url(#glow)"/>
  <g transform="translate(480 338) scale(.9) translate(-480 -300)"><path d="${face}" fill="#000" opacity=".55" filter="url(#soft)" transform="translate(26 30)"/>
  ${many(23, i => { const a = Math.PI * (1.04 + i * 0.92 / 22), r = i % 2 ? 312 : 284; return `<path d="M${f(480 + 214 * Math.cos(a - .05))} ${f(300 + 226 * Math.sin(a - .05))}L${f(480 + r * Math.cos(a) * 1.02)} ${f(306 + r * Math.sin(a))}L${f(480 + 214 * Math.cos(a + .05))} ${f(300 + 226 * Math.sin(a + .05))}Z" fill="${i % 2 ? trim : mid}" stroke="${low}" stroke-width="2"/>`; })}
  <path d="${face}" fill="url(#m)"/><path d="${face}" fill="#000" filter="url(#grain)" opacity=".32"/>
  <path d="${face}" fill="none" stroke="${trim}" stroke-width="7" transform="translate(480 324) scale(.93) translate(-480 -324)" opacity=".9"/>
  <path d="M480 92L510 150L480 208L450 150Z" fill="${trim}"/><circle cx="480" cy="150" r="13" fill="${low}"/>
  ${[-1, 1].map(s => many(4, i => `<circle cx="${480 + s * (60 + i * 32)}" cy="${f(152 + i * i * 6)}" r="${8 - i}" fill="${trim}"/>`)).join('')}
  ${eye(-1)}${eye(1)}
  <path d="M462 236C456 320 438 372 428 402C446 428 514 428 532 402C522 372 504 320 498 236Z" fill="url(#nose)"/>
  <path d="M498 236C504 320 522 372 532 402C514 420 496 420 482 418C492 360 490 300 480 236Z" fill="${low}" opacity=".55"/>
  <ellipse cx="456" cy="407" rx="10" ry="6" fill="#0b0808"/><ellipse cx="504" cy="407" rx="10" ry="6" fill="#0b0808"/>
  <path d="M392 468C430 446 460 452 480 460C500 452 530 446 568 468C540 520 420 520 392 468Z" fill="${trim}"/>
  <path d="M410 470C440 460 520 460 550 470C526 500 434 500 410 470Z" fill="#0b0808"/>
  <path d="M480 530v34M456 526v26M504 526v26" stroke="${trim}" stroke-width="6" stroke-linecap="round"/>
  <path d="M318 180C345 120 400 88 456 80" fill="none" stroke="#fff" stroke-width="12" stroke-linecap="round" opacity=".28" filter="url(#softer)"/></g>`);
}

// Broad Street, 1854: a street plan with a mark for each death, thickest by the pump. Placed for the drawing.
function street() {
  const W = 1600, H = 1000, pump = [820, 500];
  const streets = [[-50, 700, 1650, 300, 46], [250, -50, 420, 1050, 34], [560, -50, 700, 1050, 26], [930, -50, 1040, 1050, 34], [1260, -50, 1330, 1050, 28], [-50, 330, 1650, 20, 26], [-50, 1010, 1650, 640, 30], [560, 330, 1330, 820, 0]];
  const at = (s, t) => [s[0] + (s[2] - s[0]) * t, s[1] + (s[3] - s[1]) * t];
  const marks = [];
  for (const s of streets) { if (!s[4]) continue;
    const dx = s[2] - s[0], dy = s[3] - s[1], L = Math.hypot(dx, dy), nx = -dy / L, ny = dx / L;
    for (let d = 20; d < L; d += 17) for (const side of [-1, 1]) {
      const [x, y] = at(s, d / L), far = Math.hypot(x - pump[0], y - pump[1]);
      if (far < 34) continue;
      const n = Math.floor(Math.exp(-far / 210) * 7.5 * rnd(.35, 1) + rnd(.42));
      for (let k = 0; k < n; k++) { const o = side * (s[4] / 2 + 9 + k * 8); marks.push([x + nx * o, y + ny * o, Math.atan2(dy, dx) * 180 / Math.PI]); }
    } }
  const name = (s, t, words) => { const [x, y] = at(s, t); return `<text x="${f(x)}" y="${f(y + 8)}" transform="rotate(${f(Math.atan2(s[3] - s[1], s[2] - s[0]) * 180 / Math.PI)} ${f(x)} ${f(y)})" text-anchor="middle" font-family="Georgia, serif" font-size="25" letter-spacing="7" fill="#6d5a3c">${words}</text>`; };
  const well = (x, y, big) => `<g transform="translate(${x} ${y})"><circle r="${big ? 27 : 13}" fill="${big ? '#1c5f8c' : '#6d93a8'}" stroke="#fffaf0" stroke-width="${big ? 6 : 3}"/>${big ? '<path d="M0-13C8-2 11 3 11 7A11 11 0 0 1-11 7C-11 3-8-2 0-13Z" fill="#fffaf0"/>' : ''}</g>`;
  return svg(W, H, rad('p', [[0, '#f8f0dc'], [1, '#e2d1ac']], 'cx=".5" cy=".5" r=".75"') + rad('h', [[0, '#b3341f', .3], [1, '#b3341f', 0]]) + GRAIN,
    `<rect width="${W}" height="${H}" fill="#cdb98f"/>
    <rect width="${W}" height="${H}" fill="url(#p)" opacity=".55"/>
    ${streets.map(s => s[4] ? `<path d="M${s[0]} ${s[1]}L${s[2]} ${s[3]}" stroke="#a48c5e" stroke-width="${s[4] + 6}"/>` : '').join('')}
    ${streets.map(s => s[4] ? `<path d="M${s[0]} ${s[1]}L${s[2]} ${s[3]}" stroke="#f9f2e1" stroke-width="${s[4]}"/>` : '').join('')}
    <circle cx="${pump[0]}" cy="${pump[1]}" r="360" fill="url(#h)"/>
    ${marks.map(([x, y, a]) => `<rect x="-6" y="-2.600" width="12" height="5.200" fill="#7d1d12" transform="translate(${f(x)} ${f(y)}) rotate(${f(a)})"/>`).join('')}
    ${name(streets[0], .2, 'BROAD STREET')}${name(streets[0], .84, 'BROAD STREET')}
    ${well(...pump, true)}${well(318, 330)}${well(1290, 370)}${well(1010, 780)}${well(660, 868)}
    <g transform="translate(868 452)"><rect x="0" y="-31" width="122" height="44" rx="5" fill="#fffaf0" stroke="#1c5f8c" stroke-width="2.500"/><text x="61" y="-1" text-anchor="middle" font-family="Georgia, serif" font-size="25" fill="#123f5e">The pump</text></g>
    <rect x="14" y="14" width="${W - 28}" height="${H - 28}" fill="none" stroke="#7a6438" stroke-width="3"/><rect x="24" y="24" width="${W - 48}" height="${H - 48}" fill="none" stroke="#7a6438" stroke-width="1"/>`);
}

// Kepler's second law: equal areas in equal times, on an ellipse much longer than any planet's.
function orbit() {
  const W = 1600, H = 900, a = 500, e = .58, b = a * Math.sqrt(1 - e * e), cx = 800, cy = 450, sun = [cx + a * e, cy], N = 12;
  const pos = M => { let E = M; for (let i = 0; i < 40; i++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E)); return [cx + a * Math.cos(E), cy - b * Math.sin(E)]; };
  const wedge = i => `M${f(sun[0])} ${sun[1]}` + many(41, k => { const [x, y] = pos(2 * Math.PI * (i + k / 40) / N); return `L${f(x)} ${f(y)}`; }) + 'Z';
  const on = { 0: '#ffbe53', 3: '#5cc3d6', 6: '#e78a6b' };
  return svg(W, H, rad('sky', [[0, '#16356b'], [1, '#060f26']], 'cx=".72" cy=".5" r=".85"') + rad('sun', [[0, '#fff8dc'], [.35, '#ffd36b'], [1, '#f08a24']]) + rad('halo', [[0, '#ffcf6b', .75], [1, '#ffcf6b', 0]]) + rad('pl', [[0, '#d9f2ff'], [1, '#2a78b8']], 'cx=".35" cy=".3" r=".8"'),
    `<rect width="${W}" height="${H}" fill="url(#sky)"/>${many(170, () => `<circle cx="${f(rnd(W))}" cy="${f(rnd(H))}" r="${f(rnd(.6, 2.2))}" fill="#fff" opacity="${f(rnd(.2, .85))}"/>`)}
    ${many(N, i => `<path d="${wedge(i)}" fill="${on[i] || '#ffffff'}" fill-opacity="${on[i] ? .62 : .035}" stroke="#bcd4f5" stroke-opacity=".28" stroke-width="1.500"/>`)}
    <ellipse cx="${cx}" cy="${cy}" rx="${a}" ry="${f(b)}" fill="none" stroke="#e8f1ff" stroke-width="4"/>
    <path d="M${cx - a} ${cy}H${cx + a}" stroke="#e8f1ff" stroke-opacity=".4" stroke-width="2" stroke-dasharray="4 10"/>
    ${many(N, i => { const [x, y] = pos(2 * Math.PI * i / N); return `<circle cx="${f(x)}" cy="${f(y)}" r="13" fill="url(#pl)" stroke="#081530" stroke-width="3"/>`; })}
    <circle cx="${f(sun[0])}" cy="${cy}" r="130" fill="url(#halo)"/><circle cx="${f(sun[0])}" cy="${cy}" r="42" fill="url(#sun)"/>`);
}

// The drowned chapel: a flooded nave by night, and a bell under the water.
function chapel() {
  const W = 1600, H = 1000, water = 610;
  const arch = (x, w, top, base, fill, op = 1) => `<path d="M${x - w} ${base}V${top + w * 1.15}Q${x - w} ${top + w * .3} ${x} ${top}Q${x + w} ${top + w * .3} ${x + w} ${top + w * 1.15}V${base}Z" fill="${fill}" opacity="${op}"/>`;
  const nave = `${arch(800, 640, -260, water, '#0d2438')}${arch(800, 500, -130, water, '#123048')}${arch(800, 372, 0, water, '#18405c')}
    ${[-1, 1].map(s => [560, 432, 318].map((d, i) => `<rect x="${f(800 + s * d - 24 + i * 4)}" y="${150 + i * 40}" width="${48 - i * 8}" height="${water - 150 - i * 40}" fill="${['#091a2a', '#0d2438', '#123048'][i]}"/><rect x="${f(800 + s * d - 34 + i * 4)}" y="${140 + i * 40}" width="${68 - i * 8}" height="18" fill="${['#0b2033', '#113048', '#184058'][i]}"/>`).join('')).join('')}
    ${arch(800, 150, 120, water - 40, '#cfeaf0', .92)}<g stroke="#18405c" stroke-width="9" fill="none"><path d="M800 120V570M650 330H950M650 450H950"/><circle cx="800" cy="250" r="56"/><path d="M725 570V300Q725 260 762 236M875 570V300Q875 260 838 236"/></g>
    <rect x="690" y="${water - 62}" width="220" height="62" fill="#091a2a"/><path d="M800 ${water - 120}v58M780 ${water - 100}h40" stroke="#091a2a" stroke-width="9"/>`;
  return svg(W, H, rad('n', [[0, '#3d7f95'], [.5, '#14374f'], [1, '#06121f']], 'cx=".5" cy=".36" r=".75"') + lin('w', [[0, '#1d5a70', .55], [.4, '#0b2b40', .9], [1, '#04101b']]) + lin('beam', [[0, '#dff6f7', .4], [1, '#dff6f7', 0]]) + rad('bg', [[0, '#e7c27a'], [.6, '#9a7035'], [1, '#3e2d18']], 'cx=".36" cy=".25" r=".85"') + rad('bh', [[0, '#ffd98a', .38], [1, '#ffd98a', 0]]) + GRAIN,
    `<rect width="${W}" height="${H}" fill="url(#n)"/>${nave}
    <g filter="url(#softer)"><path d="M680 170L380 ${water}H620L760 170Z" fill="url(#beam)"/><path d="M900 170L1220 ${water}H980L840 170Z" fill="url(#beam)"/></g>
    <g transform="translate(0 ${water * 2}) scale(1 -1)" opacity=".5" filter="url(#softer)">${nave}</g>
    <rect y="${water}" width="${W}" height="${H - water}" fill="url(#w)"/>
    ${[0, 1, 2, 3].map(i => [-1, 1].map(s => { const y = water + 12 + i * i * 12 + i * 22, a = 190 + i * 95, w = 250 + i * 95, h = 26 + i * 13; return `<rect x="${s > 0 ? 800 + a : 800 - a - w}" y="${y - h}" width="${w}" height="${h}" rx="5" fill="#0a1c2b"/><rect x="${s > 0 ? 800 + a : 800 - a - w}" y="${y - h}" width="${w}" height="${5 + i * 2}" rx="3" fill="#2c6377"/><rect x="${s > 0 ? 800 + a : 800 - a - w}" y="${y}" width="${w}" height="${h * .8}" fill="#0a1c2b" opacity=".35"/>`; }).join('')).join('')}
    ${many(46, () => { const y = rnd(water + 6, H - 30), k = (y - water) / (H - water), x = rnd(W); return `<path d="M${f(x)} ${f(y)}h${f(rnd(30, 60 + 190 * k))}" stroke="#bfe9ee" stroke-width="${f(1.2 + 2 * k)}" opacity="${f(rnd(.1, .42))}" stroke-linecap="round"/>`; })}
    <circle cx="800" cy="835" r="250" fill="url(#bh)"/>
    <g transform="translate(800 842) rotate(-9)"><path d="M0-118V-300" stroke="#c9b27c" stroke-width="7" stroke-dasharray="15 7" opacity=".65"/><path d="M-18-104a18 18 0 1 1 36 0" fill="none" stroke="#a37a3c" stroke-width="10"/><path d="M-40-96C-8-110 8-110 40-96C66-60 58 6 104 62H-104C-58 6-66-60-40-96Z" fill="url(#bg)"/><path d="M-112 60H112V80Q0 96-112 80Z" fill="#7d5b2b"/><path d="M-62 0Q0 14 62 0M-72 20Q0 34 72 20" fill="none" stroke="#4e3a1e" stroke-width="4"/><circle cy="98" r="17" fill="#5b431f"/><path d="M-34-84C-52-50-50-6-78 42" fill="none" stroke="#ffe9b5" stroke-width="8" opacity=".5" stroke-linecap="round"/></g>`);
}

// A tide pool from above: a sea star among mussels, anemones, and barnacles.
function tidepool() {
  const W = 1600, H = 1000;
  const star = (x, y, r, turn, c, c2, dots) => { const pts = many(10, i => { const a = turn + i * Math.PI / 5, q = i % 2 ? r * .36 : r; const a0 = a - Math.PI / 5; const mid = i % 2 ? r * .62 : r * .62; return `${i ? '' : `M${f(x + q * Math.cos(a))} ${f(y + q * Math.sin(a))}`}${i ? `Q${f(x + mid * Math.cos((a + a0) / 2))} ${f(y + mid * Math.sin((a + a0) / 2))} ${f(x + q * Math.cos(a))} ${f(y + q * Math.sin(a))}` : ''}`; }) + 'Z';
    return `<path d="${pts}" fill="#02161c" opacity=".5" stroke="#02161c" stroke-width="46" stroke-linejoin="round" transform="translate(16 20)" filter="url(#soft)"/><path d="${pts}" fill="${c}" stroke="${c}" stroke-width="46" stroke-linejoin="round"/>
    ${many(5, i => { const a = turn + i * 2 * Math.PI / 5; return `<path d="M${x} ${y}L${f(x + r * .95 * Math.cos(a))} ${f(y + r * .95 * Math.sin(a))}" stroke="${c2}" stroke-width="16" stroke-linecap="round" opacity=".55"/>` + many(dots, k => many(3, j => { const d = r * (.12 + .86 * k / dots), o = (j - 1) * (30 - 20 * k / dots); return `<circle cx="${f(x + d * Math.cos(a) - o * Math.sin(a))}" cy="${f(y + d * Math.sin(a) + o * Math.cos(a))}" r="${f(6.5 - 3 * k / dots)}" fill="#ffe7c4" opacity=".9"/>`; })); })}<circle cx="${x + 14}" cy="${y - 10}" r="11" fill="#fff3dc"/>`; };
  const mussel = (x, y, s, a) => `<g transform="translate(${f(x)} ${f(y)}) rotate(${f(a)}) scale(${f(s * 10) / 10})"><path d="M-44 6C-40-26 20-34 50-8C58 4 40 24 6 24C-20 24-44 22-44 6Z" fill="#02161c" opacity=".5" transform="translate(5 8)"/><path d="M-44 6C-40-26 20-34 50-8C58 4 40 24 6 24C-20 24-44 22-44 6Z" fill="url(#mu)"/><path d="M-38 4C-20-16 16-22 40-8M-34 10C-14-2 18-8 42 0" fill="none" stroke="#9db4de" stroke-width="2.500" opacity=".5"/></g>`;
  const anemone = (x, y, r, c, c2) => `<circle cx="${x + 8}" cy="${y + 12}" r="${r * 1.05}" fill="#02161c" opacity=".45" filter="url(#softer)"/>` + [1, .78, .56].map((q, l) => many(26 - l * 5, i => { const a = i * 2 * Math.PI / (26 - l * 5) + l * .2, w = r * q * rnd(.88, 1.06); return `<path d="M${x} ${y}Q${f(x + w * .6 * Math.cos(a + .14))} ${f(y + w * .6 * Math.sin(a + .14))} ${f(x + w * Math.cos(a))} ${f(y + w * Math.sin(a))}" stroke="${l % 2 ? c2 : c}" stroke-width="${f(r * .1)}" stroke-linecap="round" fill="none"/><circle cx="${f(x + w * Math.cos(a))}" cy="${f(y + w * Math.sin(a))}" r="${f(r * .065)}" fill="#ffd9ef"/>`; })).join('') + `<circle cx="${x}" cy="${y}" r="${r * .3}" fill="${c2}"/><path d="M${x - r * .13} ${y}h${r * .26}" stroke="#22384a" stroke-width="5" stroke-linecap="round"/>`;
  const barn = (x, y, r) => `<g transform="translate(${f(x)} ${f(y)})"><circle r="${f(r)}" fill="#cfc8b8"/>${many(6, i => `<path d="M0 0L${f(r * Math.cos(i * 1.047))} ${f(r * Math.sin(i * 1.047))}" stroke="#8c8574" stroke-width="2"/>`)}<ellipse rx="${f(r * .42)}" ry="${f(r * .3)}" fill="#2a2f33"/></g>`;
  return svg(W, H, rad('wa', [[0, '#3fa7a6'], [.55, '#17646f'], [1, '#07303d']], 'cx=".46" cy=".45" r=".7"') + lin('mu', [[0, '#4a64a8'], [.5, '#22315f'], [1, '#0d1530']]) + GRAIN.replace('.012 .22', '.02 .03')
    + '<filter id="caus" x="0" y="0" width="1" height="1"><feTurbulence type="turbulence" baseFrequency=".007 .011" numOctaves="2" seed="11"/><feColorMatrix values="0 0 0 0 .85  0 0 0 0 1  0 0 0 0 .95  -9 0 0 0 1.250"/></filter>',
  `<rect width="${W}" height="${H}" fill="url(#wa)"/><rect width="${W}" height="${H}" fill="#000" filter="url(#grain)" opacity=".4"/>
  ${many(70, () => `<ellipse cx="${f(rnd(W))}" cy="${f(rnd(H))}" rx="${f(rnd(14, 60))}" ry="${f(rnd(10, 36))}" fill="${['#0d4450', '#1d7278', '#d3b98a', '#0a3440'][Math.floor(rnd(4))]}" opacity="${f(rnd(.12, .4))}"/>`)}
  ${many(64, i => { const top = i % 2; return mussel(rnd(-20, 700) + (top ? 900 : 0), top ? rnd(-20, 250) : rnd(790, 1010), rnd(.8, 1.4), rnd(-70, 70)); })}
  ${many(48, () => { const s = rnd() > .5; return barn(rnd(0, 480) + (s ? 1120 : 0), s ? rnd(700, 980) : rnd(20, 260), rnd(9, 22)); })}
  ${anemone(330, 420, 128, '#3f9c74', '#8fd3a0')}${anemone(1330, 560, 150, '#b1487d', '#ef8fb7')}${anemone(1120, 850, 84, '#3f9c74', '#8fd3a0')}
  ${star(800, 510, 265, -1.35, '#e2662c', '#f59a5b', 13)}${star(520, 800, 110, .4, '#7a4aa0', '#b48ad0', 8)}
  <rect width="${W}" height="${H}" filter="url(#caus)" opacity=".2"/>
  <path d="M0 0H1600V1000H0Z" fill="none" stroke="#02161c" stroke-width="60" opacity=".35" filter="url(#soft)"/>`);
}

const UP = 'demo/sveltia/seed/static/uploads/', EX = 'site/examples/';
const PICTURES = {
  'red-mask': [UP + 'red-mask.png', 960, () => mask({ hi: '#ec6a4c', mid: '#b32a1e', low: '#560d0d', back: '#0f0c12', back2: '#2b2029', trim: '#efc777' })],
  'blue-mask': [UP + 'blue-mask.png', 960, () => mask({ hi: '#6fb6e6', mid: '#1f5f9f', low: '#0a2547', back: '#0b0e16', back2: '#1f2a3a', trim: '#f1e6cf' })],
  'broad-street': [EX + 'broad-street.jpg', 1600, street], orbit: [EX + 'orbit.jpg', 1600, orbit],
  chapel: [EX + 'chapel.jpg', 1600, chapel], tidepool: [EX + 'tidepool.jpg', 1600, tidepool]
};
(async () => {
  const { chromium } = require('playwright'), browser = await chromium.launch(), only = process.argv.slice(2);
  for (const [name, [file, width, draw]] of Object.entries(PICTURES)) {
    if (only.length && !only.includes(name)) continue;
    seed = 7;
    const page = await browser.newPage({ viewport: { width, height: 1000 } });
    await page.setContent(`<body style="margin:0">${draw()}`);
    const jpg = file.endsWith('.jpg');
    await page.locator('svg').screenshot({ path: path.join(ROOT, file), type: jpg ? 'jpeg' : 'png', ...(jpg && { quality: 84 }) });
    await page.close();
    console.log(file, Math.round(fs.statSync(path.join(ROOT, file)).size / 1024) + ' KB');
  }
  await browser.close();
})().catch(e => { console.error(e.message); process.exit(1); });
