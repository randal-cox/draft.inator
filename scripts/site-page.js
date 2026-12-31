// The documents as pages, for scripts/serve.js: the site kit's page, with this project's Markdown and heading anchors.
import { marked } from '../demo/vendor/marked/marked.esm.js';
import { slug } from '../tools/docs-check.js';
import { docPage as page } from '../site/kit/doc-page.mjs';

export const docPage = (root, file) => page(root, file, { render: t => marked.parse(t, { gfm: true }), slug });
