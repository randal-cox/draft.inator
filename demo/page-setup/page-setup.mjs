// An app with a page setup dialog of its own and draft.inator's panel in it (docs/page-setup.md). The tokens are the
// app's: a test has a name and a version, which draft knows nothing of. ?tokens=draft uses draft's own.
import { createPageSetup } from '../../src/editor/page-panel.js';
import { pageSetup } from '../../src/editor/print.js';

const $ = id => document.getElementById(id);
const own = new URLSearchParams(location.search).get('tokens') !== 'draft';
const tokens = [{ id: 'page', label: 'Page number', hint: 'This page’s number.' }, { id: 'test', label: 'Test name', hint: 'The test’s name.' }, { id: 'version', label: 'Version', hint: 'Which version of the test this is.' }];
const values = { page: '2', test: 'Knots and splices', version: 'B' };
const reads = ({ page }) => Object.fromEntries(['header', 'footer'].map(r => [r, Object.fromEntries(['left', 'center', 'right'].map(c => [c, page[r][c].replace(/\{([\w-]+)\}/g, (as, id) => values[id] ?? as)]))]));

let kept = { size: 'letter', header: { right: own ? 'Version {version}' : '{title}' }, footer: { center: '{page}' }, app_note: 'kept as it was' };
let panel = null;
const show = () => { $('kept').textContent = JSON.stringify(kept, null, 2); };
const preview = page => {
  const s = pageSetup({ settings: { page }, locale: navigator.language }), wait = panel.problems;
  $('preview').textContent = wait.length ? wait[0].message : `The app’s own preview: ${s.size}, ${s.width} × ${s.height}.`;
  $('save').setAttribute('aria-disabled', String(!!wait.length));
};
$('open').addEventListener('click', () => {
  panel = createPageSetup({ page: kept, onChange: preview, sample: () => ({ title: 'Knots and splices', pages: 4 }), ...(own && { tokens, reads }) });
  $('panel').replaceChildren(panel.element);
  preview(kept);
  $('dialog').showModal();
  panel.focus();
});
$('cancel').addEventListener('click', () => $('dialog').close());
$('save').addEventListener('click', () => { if (panel.problems.length) return; kept = panel.value; show(); $('dialog').close(); });
show();
