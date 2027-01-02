// draft.inator: File → Export ▸ Word…, in the page. The file itself is docx-export.js's; here are the dialog that says
// what it loses, before anything is saved, and the pictures' bytes, which only a page can read (a web address, an upload
// this tab holds, a live figure's drawing).
import { pictureInfo } from './docx-export.js';

const MOST = 3000;   // pixels on a picture's longer side, when it is drawn again as a PNG

// A picture the browser can show, drawn again as a PNG: for SVG, WebP, and the other kinds Word may not show.
async function asPNG(doc, url, { scale = 1, back = '' } = {}) {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.src = url;
  await img.decode();
  const w = img.naturalWidth || 600, h = img.naturalHeight || 400, k = Math.min(scale, MOST / Math.max(w, h));
  const canvas = doc.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * k)); canvas.height = Math.max(1, Math.round(h * k));
  const ctx = canvas.getContext('2d');
  if (back) { ctx.fillStyle = back; ctx.fillRect(0, 0, canvas.width, canvas.height); }
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise((ok, no) => canvas.toBlob(b => (b ? ok(b) : no(new Error('not drawn'))), 'image/png'));
  return new Uint8Array(await blob.arrayBuffer());
}

/**
 * The `image` option of articleToDocx, in a page: a picture's bytes as they are when Word can show them, and drawn
 * again as a PNG when it can't. Null when it can't be read (a site that doesn't let other pages read it): the export
 * then puts its description there, and lists it.
 * @param {Document} doc
 * @param {{ back?: string }} [o]  `back`: a color behind a live figure's drawing (one drawn for a dark page).
 * @returns {(image: { src?: string, svg?: string }) => Promise<Uint8Array|null>}
 */
export function pagePictures(doc, { back = '' } = {}) {
  return async ({ src, svg }) => {
    try {
      if (svg) {
        const el = new DOMParser().parseFromString(svg, 'text/html').querySelector('svg'), box = (el.getAttribute('viewBox') || '').split(/[\s,]+/).map(Number);
        // An SVG with no size of its own is drawn at its view box's.
        if (!parseFloat(el.getAttribute('width')) || /%/.test(el.getAttribute('width'))) { el.setAttribute('width', box[2] || 600); el.setAttribute('height', box[3] || 400); }
        const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(el)], { type: 'image/svg+xml' }));
        try { return await asPNG(doc, url, { scale: 2, back }); } finally { URL.revokeObjectURL(url); }
      }
      const url = new URL(src, doc.baseURI).href;
      let bytes = null;
      // A strict policy may let a page show an upload (blob:) and not fetch it: then it is drawn, below.
      try { const r = await fetch(url); if (r.ok) bytes = new Uint8Array(await r.arrayBuffer()); } catch { /* drawn instead */ }
      return bytes && pictureInfo(bytes) ? bytes : await asPNG(doc, url, { scale: /\.svg\b/i.test(url) ? 2 : 1 });
    } catch { return null; }
  };
}

/** One line for each thing lost: its count, what becomes of it, and the first few by name. */
export const lostLine = ({ count, what, items = [] }) => `${count} ${what}${items.length ? ` (${items.slice(0, 3).map(x => `“${x}”`).join(', ')}${items.length > 3 ? `, and ${items.length - 3} more` : ''})` : ''}`;

let ids = 0;
/**
 * What the Word file loses, and whether to save it.
 * @param {{ el: Function, root: HTMLElement, name: string, lost: Array, copy?: string }} o  `copy`: whose copy this is,
 *   where the article has words for some readers only.
 * @returns {Promise<boolean>}
 */
export function askDocx({ el, root, name, lost, copy = '' }) {
  const n = ++ids, go = el('button', { type: 'submit', class: 'di-primary di-docx-go', text: 'Save' }), cancel = el('button', { type: 'button', class: 'di-quiet', text: 'Cancel' });
  const says = el('p', { id: `di-docx-${n}-says`, text: lost.length ? 'These won’t be the same in Word:' : 'Everything in this article has a place in Word.' });
  const dialog = el('dialog', { class: 'di-dialog di-ask di-docx', 'aria-labelledby': `di-docx-${n}-title`, 'aria-describedby': `di-docx-${n}-says` }, [
    el('form', { method: 'dialog' }, [el('h2', { id: `di-docx-${n}-title`, text: 'Export to Word' }),
      copy && el('p', { class: 'di-docx-copy', text: `This is the copy for ${copy}.` }), says,
      // A long list scrolls by itself, and can be reached with Tab to do it.
      lost.length ? el('ul', { class: 'di-docx-lost', tabindex: '0', 'aria-labelledby': `di-docx-${n}-says` }, lost.map(x => el('li', { text: lostLine(x) }))) : null,
      el('p', { class: 'hint', text: `Saves ${name}. Your article here doesn’t change.` }),
      el('div', { class: 'di-actions' }, [el('span', { class: 'di-spacer' }), cancel, go])].filter(Boolean))]);
  return new Promise(resolve => {
    const done = ok => { dialog.close(); dialog.remove(); resolve(ok); };
    cancel.addEventListener('click', () => done(false));
    dialog.addEventListener('cancel', e => { e.preventDefault(); done(false); });
    dialog.querySelector('form').addEventListener('submit', e => { e.preventDefault(); done(true); });
    root.append(dialog); dialog.showModal(); go.focus();
  });
}
