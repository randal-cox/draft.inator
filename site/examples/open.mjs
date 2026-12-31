// One example from the gallery, inside the site's page: demo/example.html?show=<id> (examples.mjs). Nothing is kept:
// a reload puts the example back as it was.
import { EXAMPLES } from './examples.mjs';

const ROOT = new URL('../../', import.meta.url), here = f => new URL(f, import.meta.url);
const get = id => document.getElementById(id);
const asked = new URLSearchParams(location.search).get('show');
const at = Math.max(0, EXAMPLES.findIndex(e => e.id === asked)), example = EXAMPLES[at];
document.title = document.title.replace(/^[^·]*/, example.title + ' ');
get('example-title').textContent = example.title;
get('example-say').textContent = example.say;
for (const [id, step] of [['example-back', -1], ['example-next', 1]]) {
  const to = EXAMPLES[(at + step + EXAMPLES.length) % EXAMPLES.length], a = get(id);
  a.href = '?show=' + to.id; a.setAttribute('aria-label', (step < 0 ? 'Previous' : 'Next') + ' example: ' + to.title); a.title = to.title;
}
const stage = get('stage');

if (example.frame) {
  const frame = document.createElement('iframe');
  frame.title = example.title; frame.src = new URL(example.frame, ROOT).href;
  stage.replaceWith(frame); frame.id = 'stage';
} else await mount();

async function mount() {
  const [{ mountEditor }, { marked }, { markdownExtras }, { processImportRequest }, { describeCitation }, { compileHTML }, { default: katex }, codemirror, { wave }] = await Promise.all([
    import('../../src/editor/editor.js'), import('../../demo/vendor/marked/marked.esm.js'), import('../../src/editor/markdown-extras.js'),
    import('../../vendor/citation-inator/citation-import.mjs'), import('../../vendor/citation-inator/citation-tools.mjs'), import('../../vendor/citation-inator/citation-compiler.mjs'),
    import('../../vendor/katex/katex.mjs'), import('../../vendor/codemirror/codemirror.mjs'), import('../../demo/editor/wave.mjs'), import('../../vendor/citation-inator/citation-inspector.mjs')]);
  const [text, works] = await Promise.all([fetch(here(example.text)).then(r => r.text()), fetch(here('citations.json')).then(r => r.json())]);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // Raw HTML shows as text, and an address may only be the web, mail, or the site.
  marked.use({ gfm: true, renderer: { html: ({ text: t }) => esc(t),
    link({ href, tokens }) { const inner = this.parser.parseInline(tokens); return /^(https?:|mailto:|#|\/|\.{0,2}\/)/i.test(href || '') ? `<a href="${esc(href)}">${inner}</a>` : inner; } } });
  marked.use(markdownExtras(marked));
  const picture = (file, label) => ({ label, path: '/pictures/' + file, url: here(file).href });
  const PAGES = {
    paper: { size: 'a4', first_page: 'same', header: { left: 'The pump on Broad Street', right: 'Page {page} of {pages}' } },
    book: { size: 'a5', header: { left: 'H. G. Wells', right: 'The Time Machine' }, footer: { center: '{page}' } }
  };
  window.draftEditor = mountEditor(stage, {
    label: 'draft.inator', bodyOnly: true, storageKey: null, versions: false,
    // On paper, the article goes into two columns after its opening: the same words, and one section break.
    text: example.pages === 'paper' ? text.replace('\n## An idea out of season', '\n{break section | start:continuous | columns:2}\n\n## An idea out of season') : text,
    render: md => marked.parse(md),
    save: async () => 'Saved, in a manner of speaking (the gallery keeps nothing)',
    images: [picture('broad-street.jpg', 'Broad Street'), picture('orbit.jpg', 'An orbit'), picture('tidepool.jpg', 'A tide pool'), picture('chapel.jpg', 'The drowned chapel')],
    figures: { renderers: { wave } }, math: { katex }, tidy: { codemirror },
    citations: { compileHTML, cache: structuredClone(works), citationStyle: 'chicago-author-date' },
    importer: { process: processImportRequest, siteCache: works, siteWorks: 'prefer', describe: (id, cache) => describeCitation(id, cache, { citationStyle: 'chicago-author-date' }).text },
    ...(example.me && { actor: { id: example.me.toLowerCase(), name: example.me, kind: 'human', basis: 'declared' } }),
    ...(example.pages && { pageView: { default: 'pages', offer: ['web', 'pages'] }, documentDefaults: { page: PAGES[example.pages] } }),
    ...(example.access && { access: { defaultCondition: 'audience', conditions: [
      { id: 'audience', label: 'Audience', default: 'public', values: [{ id: 'public', label: 'Public' }, { id: 'reviewer', label: 'Reviewer', conceal: ['authors', 'comments', 'versions', 'running'] }, { id: 'editor', label: 'Editor' }] },
      { id: 'medium', label: 'Medium', default: 'web', values: [{ id: 'web', label: 'Web page' }, { id: 'print', label: 'Print' }] }],
      identity: () => (example.id === 'review' ? { names: ['Sherlock Holmes', 'John Watson'], sites: ['example.org/baker-street'] } : { names: ['Mara Ellison', 'Jun Park'], sites: ['example.org/tide-pool'] }) } }),
    file: { export: ['markdown', 'html', 'pdf'], print: true }
  });
}
