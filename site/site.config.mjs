// draft.inator's website, for the site kit (site/kit/README.md). Who to cite, and which version, is in CITATION.cff.
import { GROUPS, MORE } from './examples/examples.mjs';

const REPO = 'https://github.com/randal-cox/draft.inator';
const EDITOR = ['src/editor/forms.js', 'site/examples/works.js', 'src/blocks/citation.js', 'src/blocks/figure.js'];
const show = e => `@demo/example.html?show=${e.id}`;
const card = e => `        <li><a href="${show(e)}"><img loading="lazy" src="@site/shots/${e.id}.jpg" width="1280" height="800" alt=""><strong>${e.title}</strong><span>${e.say}</span></a></li>`;
const gallery = () => `    <section class="wrap top">
      <h1>Gallery</h1>
      <p class="lede">Every picture opens the real editor on that example. Change anything you like: nothing is sent
        anywhere.</p>
${GROUPS.map(g => `      <h2>${g.title}</h2>
      <ul class="cards">
${g.examples.map(card).join('\n')}
      </ul>`).join('\n')}
    </section>
    <section class="wrap more" aria-labelledby="more">
      <h2 id="more">Smaller things</h2>
      <ul>
${MORE.map(e => `        <li><a href="${show(e)}">${e.title}</a>. ${e.say}</li>`).join('\n')}
      </ul>
    </section>`;

export default {
  name: 'Draft.inator', tagline: 'Write it, cite it, publish it.', mark: 'site/mark.svg', icon: 'site/icon.svg',
  nav: [
    { label: 'Gallery', href: 'demo/' },
    { label: 'Try it', href: 'try/' },
    { label: 'Docs', items: [
      { href: 'docs/writers.html', label: 'For writers', note: 'Every menu, block, and shortcut' },
      { href: 'docs/integration.html', label: 'Embed the editor', note: 'Put it in your own app, step by step' },
      { href: 'docs/getting-started.html', label: 'Add it to Sveltia', note: 'The blocks, on a Sveltia site' },
      { href: 'docs/api.html', label: 'Reference', note: 'Every option, export, and event' },
      { href: 'docs/', label: 'All the docs', note: 'Each document, and what it’s for' }] }
  ],
  cite: { page: 'site/cite.html', more: `      <h2 id="works">Cite works as you write</h2>
      <p>In the editor, choose Insert, then Citation, and pick the work. The citation, its endnote, and the list of works
        are written for you, and they change with the citation style. <a href="@docs/writers.html">The writer’s guide</a>
        goes through it.</p>
      <p>The formatting comes from <a href="https://randal-cox.github.io/cite.inator/">cite.inator</a>. If your readers use its
        source panels, please cite it too.</p>` },
  about: [
    { href: 'CHANGELOG.html', label: 'What’s new' }, { href: 'docs/roadmap.html', label: 'Roadmap' },
    { href: 'site/built-with.html', label: 'Built with' }, { href: 'site/license.html', label: 'License' }, { href: REPO, label: 'GitHub' }
  ],
  license: { page: 'site/license.html', text: 'LICENSE', summary: 'rights.html', say: 'You can use draft.inator in a commercial product, for free, and keep your own code private. What you owe in return is mostly to keep the notices.' },
  // Everything of other people's that is in the repository or that a demo loads. The versions are in each one's README.
  uses: { page: 'site/built-with.html', notices: 'site/notices.txt', say: 'Draft.inator stands on other people’s work. Here is each project, what it does here, and its license.', projects: [
    { name: 'CodeMirror', logo: 'site/logos/codemirror.svg', href: 'https://codemirror.net/', by: 'Marijn Haverbeke and others', version: 'State 6.7.6, view 6.44.4, and commands 6.11.2', license: 'MIT', text: 'vendor/codemirror/LICENSE',
      more: [['The packages CodeMirror needs, and their licenses', 'vendor/codemirror/THIRD_PARTY_LICENSES.txt']],
      what: 'The text side of the editor: typing, selecting, and showing citations and figures as things you can click.' },
    { name: 'KaTeX', logo: 'site/logos/katex.svg', href: 'https://katex.org/', by: 'Khan Academy and others', version: 'Version 0.16.11', license: 'MIT', text: 'vendor/katex/LICENSE',
      more: [['The arrow shapes in KaTeX, and their license', 'vendor/katex/THIRD_PARTY_LICENSES.txt']],
      what: 'Equations, from the LaTeX you write to the math on the page.' },
    { name: 'cite.inator', logo: 'site/kit/cite-mark.svg', href: 'https://randal-cox.github.io/cite.inator/', by: 'Randal Cox and others', version: 'Version 0.6.2', license: 'MIT', text: 'vendor/citation-inator/LICENSE',
      more: [['The projects cite.inator is built with, and their licenses', 'vendor/citation-inator/THIRD_PARTY_LICENSES.txt']],
      what: 'Citations: finding typed ones, formatting them in each style, and the panel a reader opens.' },
    { name: 'marked', logo: 'site/logos/marked.svg', href: 'https://marked.js.org/', by: 'Christopher Jeffrey, MarkedJS, and others', version: 'Version 16.4.2', license: 'MIT', text: 'demo/vendor/marked/LICENSE.md',
      what: 'Markdown to HTML, in this site’s previews. A site that uses draft.inator can bring its own.' },
    { name: 'Sveltia CMS', logo: 'site/logos/sveltia.svg', href: 'https://github.com/sveltia/sveltia-cms', by: 'Kohei Yoshino and others', version: 'Version 0.262.4', license: 'MIT',
      what: 'The content manager in one of the examples, loaded from the web when you open it. Draft.inator’s blocks work inside it.' }
  ] },
  docs: true,
  pages: [
    { path: 'index.html', home: true, kind: 'home', title: 'Draft.inator: write the article, see the page', body: 'home.html',
      description: 'An article editor for the web, with citations, figures, equations, comments, versions, and printed pages.' },
    { path: 'demo/index.html', kind: 'gallery', title: 'Gallery', body: gallery, description: 'Examples of draft.inator, each opening the real editor.' },
    { path: 'demo/example.html', kind: 'example', title: 'Example', body: 'example.html', description: 'An example from draft.inator’s gallery, in the real editor.',
      styles: ['src/editor/editor.css', 'vendor/citation-inator/citation-inspector.css', 'site/examples/example.css'], scripts: [...EDITOR, 'site/examples/open.mjs'] },
    { path: 'try/index.html', kind: 'try', title: 'Try it', body: 'try.html', description: 'Change the HTML, CSS, and JavaScript of a page that uses draft.inator, and see it run.',
      styles: ['try/try.css'], scripts: ['try/try.mjs'] }
  ]
};
