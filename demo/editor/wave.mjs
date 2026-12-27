// A synthetic live-figure renderer for the demo: js:wave, a sine wave drawn as a line or as bars, in SVG. It shows what
// a host registers (docs/editor.md, "Live figures"): a label, a typed parameter schema, render (for the preview), toSVG
// (for static output: print, export, a server), and a fingerprint. Deterministic: the same settings, the same drawing.
// Ink is currentColor, so dark mode and print follow the page; presentation attributes only (no style attributes or
// <style>), so it draws under a strict Content Security Policy.

const COLOURS = { blue: '#3b7dd8', orange: '#d9822b', green: '#3a9a5b', purple: '#8e5fd0' };
const W = 640, H = 280, PAD = 36;
const round = n => Math.round(n * 100) / 100;

function draw({ amplitude, frequency, colour, style, bars }) {
  const mid = H / 2, span = (H / 2 - PAD) * amplitude, x0 = PAD, x1 = W - PAD / 2, ink = COLOURS[colour] || COLOURS.blue;
  const y = t => mid - span * Math.sin(2 * Math.PI * frequency * t);
  let marks;
  if (style === 'bars') {
    const step = (x1 - x0) / bars;
    marks = Array.from({ length: bars }, (_, i) => {
      const t = (i + 0.5) / bars, top = y(t);
      return `<rect x="${round(x0 + i * step + step * 0.12)}" y="${round(Math.min(top, mid))}" width="${round(step * 0.76)}" height="${round(Math.abs(top - mid))}" fill="${ink}"/>`;
    }).join('');
  } else {
    const n = 240, d = Array.from({ length: n + 1 }, (_, i) => `${i ? 'L' : 'M'}${round(x0 + (x1 - x0) * i / n)} ${round(y(i / n))}`).join('');
    marks = `<path d="${d}" fill="none" stroke="${ink}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>`;
  }
  const label = (x, yy, t, anchor = 'end') => `<text x="${x}" y="${yy}" text-anchor="${anchor}" font-size="12" font-family="system-ui, sans-serif" fill="currentColor">${t}</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">`
    + `<g stroke="currentColor" stroke-opacity="0.45" stroke-width="1"><line x1="${x0}" y1="${PAD}" x2="${x0}" y2="${H - PAD}"/><line x1="${x0}" y1="${mid}" x2="${x1}" y2="${mid}"/></g>`
    + label(x0 - 6, PAD + 4, round(amplitude)) + label(x0 - 6, mid + 4, '0') + label(x0 - 6, H - PAD + 4, -round(amplitude))
    + label(x1, H - 10, `${frequency} wave${frequency === 1 ? '' : 's'}`) + marks + '</svg>';
}

export const wave = {
  label: 'Wave',
  fingerprint: 'demo-wave 1.0.0',
  params: {
    amplitude: { type: 'number', min: 0, max: 1, step: 0.05, default: 0.8, label: 'Amplitude', help: 'How high the wave rises, as a share of the chart\'s half height.' },
    frequency: { type: 'number', min: 0.5, max: 8, step: 0.5, default: 2, label: 'Frequency', help: 'How many waves fit across the chart.' },
    colour: { type: 'enum', choices: [{ value: 'blue', label: 'Blue' }, { value: 'orange', label: 'Orange' }, { value: 'green', label: 'Green' }, { value: 'purple', label: 'Purple' }], default: 'blue', label: 'Colour' },
    style: { type: 'enum', choices: [{ value: 'line', label: 'A line' }, { value: 'bars', label: 'Bars' }], default: 'line', label: 'Drawn as' },
    bars: { type: 'integer', min: 4, max: 60, default: 24, label: 'Bars', help: 'How many bars, when drawn as bars.' }
  },
  // Checks across settings, beyond each one's own range: drawn as bars, a wave needs at least two of them.
  validate(p) { return p.style === 'bars' && p.bars < 2 * p.frequency ? [{ key: 'bars', message: `bars is ${p.bars}; ${p.frequency} waves need at least ${Math.ceil(2 * p.frequency)}` }] : []; },
  async render(params) { return draw(params); },
  async toSVG(params) { return draw(params); }
};
