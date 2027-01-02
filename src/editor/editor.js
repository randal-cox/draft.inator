/* draft.inator: the article editor. Markdown with draft.inator's blocks (Cite, Figure) and a live preview, mounted
   into any element: a whole window, or a box inside the site's own page so its menus stay in view.

     import { mountEditor } from '/admin/draft-inator/editor/editor.js';
     mountEditor(document.querySelector('#edit-here'), {
       text: markdown,                       // the page's Markdown
       render: md => html,                   // the site's Markdown renderer (escape raw HTML in it)
       save: async text => 'Pull request opened',   // optional: where Save sends the text
     });

   With `fields` (or `collection`), the editor takes the whole file: front matter in a Details panel drawn from the
   collection's fields, the body in the text box; `save` and `text` then carry the whole file. Without them (or with
   `bodyOnly: true`), body-only mode: the text box holds the whole text given, and nothing is split off.

   For hosts: `header` (an element shown above the text), and on the returned editor on('change' | 'provenance', fn),
   off(), insert(text, { at }), and flush(). See docs/editor.md, "API for hosts".

   Load src/editor/forms.js, the works list, and the blocks (src/blocks/*.js) first, as classic scripts. Plain
   browser JavaScript, no dependencies, no inline handlers, so it runs under a strict Content Security Policy. */
import { findMath, refText, mathHTML } from './crossref.js';
import { splitFrontMatter } from './frontmatter.js';
import { drawDetails, checkDetails, applyDetail } from './details.js';
import { isGoogleDocsHTML, googleDocsToMarkdown } from './gdocs-html.js';
import { tidySource } from './tidy.js';
import { inlineWrap } from './inline-wrap.js';
import { findSpaces, spaceHTML, findBreakLines, lineBreakHTML, LINE_BREAK_CSS, findLineBreaks, findTypoChars, typographicChips, typographicMarks, SPECIAL_INSERTS, SPACE_KINDS, HYPHEN_KINDS } from './spaces.js';
import { findFootnotes, footnoteChips } from './markdown-extras.js';
import { findLinks, linkAt, linkChips } from './links.js';
import { figureWidth, applyFigureWidths, figureWidthCSS } from './figure-width.js';
import { applyColumnGaps, columnStyleCSS } from './column-style.js';
import { createEmitter, changeFeed, inputSource, insertedRange, provenance, detailsFields, selectionInfo, HOST_EVENTS } from './host.js';
import { resolveInsert, hiddenCommands, resolveLayouts, pickLayout, layoutShortcut, layoutKeyNames, toggleLayout, toggleLabel, shownBlocks } from './offered.js';
import { findTables, tableAt, TABLE_LABEL, pastedTable, tableSummary } from './tables.js';
import { explainCitation, explainSlot, explainTable, explainFigure, explainRef, explainEquation, explainComment } from './explain.js';
import { paletteEntries, createRecentStore, paletteShortcut } from './palette.js';
import { createCommandRegistry, layoutFor, rowLayout, rowChoices, buttonText, defaultToolbarLayout, createToolbarStore, layoutList, toolbarDefaults, rowOrder, MENUBAR_ORDER, ROWS, ROW_LABELS } from './commands.js';
import { ZOOM_MIN, ZOOM_MAX, ZOOM_STEP, clampZoom, readZoom, zoomStep, zoomScale, zoomLabel, zoomKey, focusKey, paragraphAt, typewriterTop, resolveStatus, hostOwnsSaving, statusCounts, textareaFocusLayer } from './view-modes.js';
import { findBoxes, boxPresets, boxOpenHTML, BOX_CLOSE, BOX_CSS, applyBoxStyles, boxChips, boxAt } from './box.js';
import { findAligns, alignOpenHTML, ALIGN_CLOSE, ALIGN_CSS, alignChips, alignInsert, alignRemove, writeAlignOpen, SIDES as ALIGN_SIDES } from './align.js';
import { paginate, sheetCSS, partAt } from './paginate.js';
import { askTiles, tileSheets, tilePlan, tilesCSS, largerThanUsual } from './tiles.js';
import { setPrintColumns, PRINT_COLUMNS_CSS } from './print-columns.js';
import { readFrontMatter, writeFrontMatter } from './yaml.js';
import { findBreaks, breakChip, breakInsert, breakHTML, columnsOpen, COLUMNS_CLOSE, openBreak, KINDS as BREAK_KINDS, headingClears, CLEAR_HTML, afterFloat } from './breaks.js';
import { resolveFileMenu, exportName, standaloneHTML } from './file-menu.js';
import { resolveClose, escapeAction, isDoneKey, discardSummary, discardQuestion, planDiscard, unsavedQuestion, NO_CHANGES, failedSaveWords } from './close.js';
import { revertTargets, revertState, planRevert, revertWhen, revertAt, revertQuestion, REVERT_NAMED_LIMIT } from './revert.js';
import { resolveEditMenu, findShortcut } from './edit-menu.js';
import { createFindDialog } from './find-dialog.js';
import { watchDialogs, releaseFloating } from './floating.js';
import { watchReturn } from './dialog-return.js';
import { resolveVersions, readOnlyStore, createBrowserVersions, normalizeActor, autoVersions, versionSender, setAsideKept, troubleText, inWhere, planRestore, whenLabel, timeLabel, countWords } from './versions.js';
import { createVersionsPanel } from './versions-panel.js';
import { createComparePanel, createAuthorshipPanel } from './history-panels.js';
import { versionNote, markdownWithVersion, persistentOutbox, tabId, tabDraftName, keptDraftNames, draftsToOffer, tabPresence, otherTabText } from './versions-extras.js';
import { createMergeModel, createMergeView, MERGE_WORDS } from './merge-view.js';
import { SETTINGS, withSetting, asSettings, describeDocument, siteLayers, readDocumentSettings, writeDocumentSettings, documentChanges, documentNames, captionSeparator, citationOptions, getPath } from './document.js';
import { newPageHTML, placeholderHTML, thumbnailHTML, placeFootnotesHTML } from './placement.js';
import { openDocumentSettings } from './document-dialog.js';
import { wordCount, wordCountLine, formatCount } from './wordcount.js';
import { openCount, choicesForDocument } from './wordcount-dialog.js';
import { limitStatus, meterText, meterLines, limitCrossing } from './limits.js';
import { resolveToolsMenu } from './tools-menu.js';
import { resolveContextMenu, createContextItems, contextOf, contextMenuItems, removeChip, lineContext, lineFormat } from './context-menu.js';
import { codeFinder, codeRanges, numberDocument } from './numbering.js';
import { findAccess, resolveAccess, hasAccess, accessChips, accessCatalog, accessCopy, accessCopyText, AccessError, concealFor, readerContext, withDocumentValues, addDocumentValue } from './access.js';
import { accessSummary, hasSummary, readableWording } from './access-summary.js';
import { revealsToCheck, hostFindings, accessRevision } from './reveals.js';
import { readSensitive, sensitiveFindings, holdsSensitive } from './sensitive.js';
import { anonymityCopies, anonymityStatus, checkCopy, findingId, readOks, setOks, putOks } from './anonymity.js';
import { hasComments, stripComments, blankComments, commentPlaceholders, commentMarkHTML, assertNoComments, splitStore, findComments,
  addComment, replyTo, setResolved, deleteThread, setTag, countText, quoteOf, threadSummary, writeStore, decidedAs, messagePlain } from './comments.js';
import { stackNotes, shownIds, noteNode, notePages, notePrintCSS, notedCSS, frameSheets, unframeSheets, linesNode, drawLines, linePath, NOTES_SHARE } from './comment-notes.js';
import { addSuggestion, acceptSuggestion, rejectSuggestion, narrowSuggestion, suggestRange } from './suggest.js';
import { openNewComment, openSuggest, openThread, openCommentsList, openCommentWalk, drawCommentMarks, unmarkComments, PAGE_COMMENT_CSS } from './comments-dialog.js';
import { personOf } from './people.js';
import { copyReport, reportDate } from './report.js';
import { parseFigure, readParams, resolveRenderers, drawingKey, renderFigure, stampSVG, renderStatic, findJsFigures, DEFAULT_TIMEOUT, SHARED_OPTIONS } from './js-figures.js';
import { askSaved, savedWords } from './saved-figures.js';
import { printHTML, printCSS, paperArticle as paperHTMLOf, paperClass, pageSetup, turnedPrintCSS, turnedSheetsCSS, paperToChoose, runningTitle, PRINT_BOX_CSS, PRINT_CSS, boxValueCSS } from './print.js';
import { findSlotBlocks, slotHTML, frontMatterValues, joinNames, customPages, htmlSections, SLOTS } from './pages.js';
import { resolveImages, hostImageURL, importedImage, imageProblems as imageProblemsIn, imageProblemsText } from './images.js';
import { keptCues, cueSuggestions, refreshCues, undescribedDois, resolveDoi, openCueReview, newsworthy } from './cues.js';
import { normalizeToolbarItem, findMenu, menuIndex, placeItem, isPathData } from './toolbar.js';

const LAYOUTS = [
  { id: 'split', label: 'Side by side' },
  { id: 'stacked', label: 'Stacked' },
  { id: 'write', label: 'Write only' },
  { id: 'preview', label: 'Preview only' }
];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function el(tag, attrs = {}, kids = []) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'text') n.textContent = v;
    else if (k === 'class') n.className = v;
    else if (v === true) n.setAttribute(k, '');
    else if (v !== false && v != null) n.setAttribute(k, v);
  }
  for (const kid of [].concat(kids)) if (kid) n.append(kid);
  return n;
}

// A figure source with a scheme of its own that isn't an image address (js:chart, a host's computed figure): never
// loaded as an image. Paths and http(s):, data:, and blob: addresses are.
export function notImageFile(src) {
  const s = String(src || '').trim();
  return /^[a-z][a-z0-9+.-]*:/i.test(s) && !/^(https?|data|blob):/i.test(s);
}

// Blocks found in Markdown: figures (lines of their own) and citations, outside code. A block that isn't loaded (or
// isn't enabled) is skipped, and its tags stay as text.
function findBlocks(text, cite, figure) {
  const inCode = codeFinder(text);
  const found = [];
  if (figure) for (const m of text.matchAll(new RegExp(figure.pattern.source, 'gm'))) if (!inCode(m.index)) found.push({ kind: 'figure', start: m.index, end: m.index + m[0].length, match: m });
  if (cite) for (const m of text.matchAll(new RegExp(cite.pattern.source, 'g'))) if (!inCode(m.index)) found.push({ kind: 'citation', start: m.index, end: m.index + m[0].length, match: m });
  found.inCode = inCode;
  return found.sort((x, y) => x.start - y.start);
}

// The blocks the page loaded, limited to `allowed` (ids such as ['citation']) when given.
// `given` (renderArticle's `components`) is for a server with no window: { citation, figure }, as the blocks register.
function enabledBlocks(allowed, given) {
  const W = globalThis.window || {};
  const all = given || (W.DraftForms && W.DraftForms.components) || {};
  const on = id => all[id] && (!allowed || allowed.includes(id)) ? all[id] : null;
  return { cite: on('citation'), figure: on('figure') };
}

/** The text pane's accessible name: the host's `textLabel` when it is a string with words in it, else the default. */
export const DEFAULT_TEXT_LABEL = 'The article, in Markdown';
export function textLabel(given) {
  return typeof given === 'string' && given.trim() ? given.trim() : DEFAULT_TEXT_LABEL;
}

/**
 * Whether a page body is written in HTML rather than Markdown (most of its text is inside HTML elements). The editor
 * edits Markdown; an HTML body would show its tags as text in the preview, so a site may prefer not to offer it.
 * @param {string} body
 * @returns {'markdown' | 'html'}
 */
export function bodyKind(body) {
  let text = '', at = 0;
  for (const [a, z] of codeRanges(body)) { text += body.slice(at, a); at = z; }
  text = (text + body.slice(at)).trim();
  if (!text) return 'markdown';
  const inTags = (text.match(/<(p|div|ul|ol|li|section|table|h[1-6]|blockquote|figure)\b[^>]*>[\s\S]*?<\/\1>/gi) || []).join('').length;
  return inTags / text.length > 0.5 ? 'html' : 'markdown';
}

/**
 * The article as readers see it: Markdown through the site's renderer, with figures laid out as their tags say and
 * citations shown by their notes, plus a list of the works cited (at {cite endnote}, or at the end).
 * @param {string} text  Markdown with draft.inator blocks.
 * @param {object} [options]
 * @param {(markdown: string) => string} [options.render]  The site's Markdown renderer (it must escape raw HTML).
 * @param {string[]} [options.blocks]  Only these blocks (ids, such as ['citation']); default: every block loaded.
 * @param {(path: string) => string | null} [options.imageURL]  Where to load an image from; null if it isn't
 *   available (shown as a note, not a broken image). Default: the path itself.
 * @param {{ renderers?: object|Map, cache?: Map, staticSVG?: Function, savedSVG?: Function, live?: Function, notes?: boolean, mode?: string }} [options.figures]  Live figures:
 *   the renderers (default window.DraftFigures's), drawings already made (by drawingKey), the host's saved SVG for a
 *   figure whose renderer isn't here, and the theme's mode. A figure not drawn yet is a placeholder, listed in the
 *   result's `jsFigures` for the caller to draw (renderFigure). `savedSVG`: the app's kept drawings, shown in place of
 *   live ones (saved-figures.js), except where `live(figure)` is true; `notes` adds the editor's words beside them.
 * @param {object} [options.components]  The blocks, for a page or server with no window.DraftForms: { citation, figure }
 *   as the blocks register them (see printDocument). Default: the ones the page loaded.
 * @param {object[]} [options.works]  The works list (default window.DRAFT_WORKS), for the plain notes list.
 * @param {object} [options.document]  The document's settings (resolveDocument's result, document.js): how equations
 *   are numbered and what figures, tables, and equations are called. Default: the built-in settings. `refNames`, when
 *   given, wins over its words.
 * @param {object} [options.boxes]  The site's box presets ({ name: { title?, border?, fill?, … } }), over
 *   window.DRAFT_BOXES and the built-in ones (box.js).
 * @param {'strip' | 'mark'} [options.comments]  Comments ({comment …} and the threads at the end, comments.js) are
 *   never published: by default they are taken out first, and the result is checked (a CommentLeakError is thrown if
 *   anything would leak). 'mark' is the editor's preview only: empty marker spans where each comment's anchors are.
 * @param {object} [options.access]  The reader: a value or values per condition ({ audience: ['reviewer'] }).
 *   `{access …}` passages are chosen for it first (access.js, one evaluator), after comments, and its `conceal`
 *   applies. A passage with a problem is left out and listed in the result's `access` (and `crossref`).
 * @param {object} [options.conditions]  The app's conditions: mountEditor's `access` option, or its `conditions` list.
 * @returns {{ html: string, title: string, words: number, citations: number, figures: number, boxes: number, comments: number,
 *   access: Array, conceal: string[] }}
 */
export function renderArticle(text, options = {}) {
  const original = text = String(text ?? '');
  // A document's own access values, when the app allows them (`documentValues`): read from its front matter.
  if (options.conditions?.documentValues === true) options = { ...options, conditions: withDocumentValues(options.conditions, splitFrontMatter(text).frontMatter) };
  // What the reader's copy conceals (access.js, concealFor): every `conceal` of every value the reader has.
  const accessOn = options.access != null || options.conditions != null || hasAccess(text);
  const conceal = accessOn ? concealFor(options.access || {}, options.conditions) : new Set();
  // Comments first, so nothing of them reaches anything below: stripped (the default), or, for the editor's
  // preview, anchors as placeholders that become empty marker spans (never in a copy that conceals comments).
  let commentMarks = null, commentCount = 0, hadComments = false;
  if (hasComments(text)) {
    hadComments = true;
    commentCount = findComments(text).threads.length;
    if (options.comments === 'mark' && !conceal.has('comments')) { const p = commentPlaceholders(text); text = p.text; commentMarks = p.marks; }
    else text = stripComments(text);
  }
  // The front matter the copy conceals, then the passages ({access …}), chosen before anything is rendered.
  if (conceal.size) text = concealFrontMatter(text, conceal);
  let accessProblems = [];
  if (accessOn) ({ text, problems: accessProblems } = resolveAccess(text, options.access || {}, options.conditions));
  const W = globalThis.window || {};   // none on a server: printDocument and renderArticle run in Node too
  const { cite, figure } = enabledBlocks(options.blocks, options.components);
  const WORKS = Object.fromEntries((options.works || W.DRAFT_WORKS || []).map(w => [w.id, w]));
  // A source that isn't an image address (a host's {figure js:…}) is never put in an <img> (the page's security
  // policy would refuse it): it is shown as a note.
  // A source with a scheme of its own that the host retains (`asset:abc`, through `images`) is drawn from the address
  // the host gives; one the host claims but can't give is missing (fail closed), never redrawn from a recipe.
  const hostImages = options.images ? resolveImages(options.images) : null;
  const missingImages = [];
  const imageURL = p => {
    const known = hostImages ? hostImageURL(p, hostImages) : undefined;
    if (known !== undefined) { if (known === null) missingImages.push(p); return known; }
    return notImageFile(p) ? null : (options.imageURL || (q => q))(p);
  };
  const compiler = options.citations?.compileHTML && options.citations.cache ? options.citations : null;
  // Citations inside a figure's caption belong to the figure: they're drawn with its caption, not again after it.
  const all = findBlocks(text, cite, figure), cited = [], parts = [];
  const figures = all.filter(b => b.kind === 'figure');
  // Wrapped tables ({table …} … {/table}): their opening and closing lines frame the table; anything found inside
  // those two lines (a citation in a caption) belongs to them.
  const wrappedTables = findTables(text).filter(t => t.options && !all.inCode(t.start));
  // Every number (equations, figures, and tables) comes from numberDocument (numbering.js), as a server's or a
  // build's does, so the preview and they can't drift apart.
  const settings = asSettings(options.document);
  const names = { ...documentNames(settings), ...(options.refNames || {}) }, after = captionSeparator(settings);
  const numbered = numberDocument(text, settings, { figure: figure ? figure.pattern : null, cite: cite ? cite.pattern : null, names, boxes: options.boxes });
  const tableFrames = wrappedTables.flatMap(t => {
    const openEnd = text.indexOf('\n', t.start), closeStart = text.lastIndexOf('\n', t.end - 1) + 1;
    return [{ kind: 'table-open', start: t.start, end: openEnd, options: t.options, number: numbered.byStart.get(t.start) }, { kind: 'table-close', start: closeStart, end: t.end, options: t.options }];
  });
  // Boxes ({box …} … {box end}): their opening and end lines frame Markdown that is drawn as the rest of the article
  // is, so citations, footnotes, and math inside are numbered in their places. A citation in a box's title belongs to
  // its opening line. Boxes with a problem (never closed, inside another box) stay text, and the problem is listed.
  const presets = boxPresets(W.DRAFT_BOXES, options.boxes).presets;
  const boxed = findBoxes(text, { presets });
  const boxFrames = boxed.boxes.flatMap((b, i) => [{ kind: 'box-open', start: b.open.start, end: b.open.end, box: b.box, n: i + 1 },
    { kind: 'box-close', start: b.close.start, end: b.close.end }]);
  tableFrames.push(...boxFrames);
  // Aligned text ({align center} … {align end}, align.js): its two lines frame Markdown drawn as the rest is, in a
  // <div class="di-align di-align-center">. A block that crosses a box's edge stays text, with the problem listed.
  const aligned = findAligns(text, { boxes: boxed.boxes });
  tableFrames.push(...aligned.aligns.flatMap(a => [{ kind: 'align-open', start: a.open.start, end: a.open.end, align: a }, { kind: 'align-close', start: a.close.start, end: a.close.end }]));
  const inFrame = (a, z) => tableFrames.some(f => a >= f.start && z <= f.end);
  const blocks = all.filter(b => (b.kind === 'figure' || !figures.some(f => b.start >= f.start && b.end <= f.end)) && !inFrame(b.start, b.end));
  blocks.inCode = all.inCode;
  // Math and cross-references ({ref eq:n}), outside code and outside other blocks; then numbers for every label.
  const inBlock = (a, z) => blocks.some(b => a < b.end && z > b.start);
  const math = findMath(text, blocks.inCode).filter(m => !inBlock(m.start, m.end) && !inFrame(m.start, m.end));
  // Breaks ({break page}, a line of its own) outside code and outside other blocks.
  const breaks = findBreaks(text, blocks.inCode).filter(p => !inBlock(p.start, p.end) && !inFrame(p.start, p.end));
  // Spaces ({space}, {space 3}, {space 2em nobreak}; spaces.js), outside code and other blocks: each a span holding its
  // characters. A width this doesn't know is drawn as one space and reported.
  const spaces = findSpaces(text, blocks.inCode).filter(p => !inBlock(p.start, p.end) && !inFrame(p.start, p.end)).map(p => ({ ...p, kind: 'space' }));
  // {break line …}: a <br> where it stands, and the space after it as an empty span of a gap class (LINE_BREAK_CSS);
  // alone between paragraphs, the gap as a block of its own. An amount this doesn't know is drawn as a single break.
  const lineBreaks = findBreakLines(text, blocks.inCode).filter(p => !inBlock(p.start, p.end) && !inFrame(p.start, p.end)).map(p => ({ ...p, kind: p.alone ? 'break-gap' : 'break-line' }));
  spaces.push(...lineBreaks);
  // Header and footer blocks ({header right} … {header end}, pages.js): never drawn in the text; each leaves a
  // <template> for the page margins (Pages layout and print). Nothing inside one is drawn in the text either.
  const slotted = findSlotBlocks(text);
  const inSlot = (a, z) => slotted.blocks.some(b => a >= b.start && z <= b.end);
  const slots = slotted.blocks.map(b => ({ ...b, kind: 'slot' }));
  // Where floats stop by themselves: headings of layout.clear_at's level and above (# and ## by default), outside
  // boxes (a heading in a floated box mustn't end its own float). A clear goes in only where a float came before.
  const clearAt = Number.isInteger(settings.layout?.clear_at) ? settings.layout.clear_at : 2;
  const clears = headingClears(text, clearAt, blocks.inCode).filter(at => !inBlock(at, at + 1) && !inFrame(at, at + 1)
    && !boxed.boxes.some(x => at > x.open.start && at < x.close.end)).map(at => ({ kind: 'clear', start: at, end: at }));
  const found = [...blocks, ...math, ...tableFrames, ...breaks, ...spaces, ...clears].filter(b => !inSlot(b.start, b.end)).concat(slots).sort((x, y) => x.start - y.start);
  found.inCode = blocks.inCode;
  for (const b of blocks) if (b.kind === 'figure') b.data = figure.fromBlock(b.match);
  const { numbers, byStart: eqNumbers } = numbered;
  const crossref = [...numbered.diagnostics, ...boxed.problems, ...aligned.problems, ...spaces.filter(p => p.problem).map(p => ({ code: 'space', at: p.start, message: `${p.problem}; drawn as ${p.kind === 'space' ? 'one space' : 'a single line break'}.` })), ...slotted.problems.map(p => ({ code: 'slot', at: p.start, message: p.message })),
    ...accessProblems.map(p => ({ code: 'access', at: p.start, message: p.line ? `Line ${p.line}, column ${p.column}: ${p.message}` : p.message }))];
  const hold = html => `DRAFTPH${parts.push(html) - 1}X`;
  // Placement (numbering.js, placeDocument): where each figure, table, and footnote is drawn, and what collects at the
  // end. With the built-in settings nothing moves and the HTML is exactly as before.
  // Footnotes at the foot of each page: browsers can't do that, on screen or in print, so they're drawn at the end of
  // their section, marked as such (placement.js, pageFoot).
  const plan = numbered.placement, pageFoot = settings.placement.footnotes === 'page_foot', fnMode = pageFoot ? 'section' : settings.placement.footnotes;
  const figPlace = new Map(plan.figures.map(f => [f.start, f])), tabPlace = new Map(plan.tables.map(t => [t.start, t]));
  const endOf = part => plan.end.find(e => e.part === part);
  const pageBefore = part => (endOf(part)?.newPage ? hold(newPageHTML()) + '\n\n' : '');
  const bySection = [...plan.figures, ...plan.tables].some(x => x.place === 'section') || (fnMode === 'section' && plan.footnotes.length > 0);
  const moveAppendices = plan.appendices !== null && endOf('appendices').moves;
  const steps = [...found];
  if (bySection) plan.sections.slice(1).forEach((sec, i) => steps.push({ kind: 'section-end', start: sec.start, end: sec.start, index: i }));
  if (plan.appendices !== null && (moveAppendices || endOf('appendices').newPage)) steps.push({ kind: 'appendix', start: plan.appendices, end: plan.appendices });
  const rank = b => (b.kind === 'section-end' ? 0 : b.kind === 'appendix' ? 1 : 2);
  steps.sort((x, y) => x.start - y.start || rank(x) - rank(y));
  const main = { s: '' }, appendixText = { s: '' }, sectionEnds = new Map(), endFigures = [], endTables = [];
  let cur = main, tableText = null, tableBack = null, tableAt = null;
  const emit = t => { cur.s += t; };
  const toSection = (i, t) => sectionEnds.set(i, (sectionEnds.get(i) || '') + '\n\n' + t);
  const flushSection = i => {
    const t = sectionEnds.get(i);
    if (t) emit('\n\n' + hold('<div class="di-section-end">') + t + '\n\n' + hold('</div>') + '\n\n');
    if (fnMode === 'section' && plan.footnotes.some(f => f.section === i)) emit(`\n\nDRAFTFNSEC${i}X\n\n`);
  };
  let last = 0, columns = false, floating = false;
  // A caption's own citations, math, and references, drawn the same way as the article's.
  const inline = s => {
    const marks = [];
    if (cite) for (const m of s.matchAll(new RegExp(cite.pattern.source, 'g'))) marks.push({ kind: 'citation', start: m.index, end: m.index + m[0].length, match: m });
    for (const m of findMath(s, () => false)) if (m.kind !== 'math' || !m.display) if (!marks.some(x => m.start < x.end && m.end > x.start)) marks.push(m);
    for (const m of findSpaces(s, () => false)) if (!marks.some(x => m.start < x.end && m.end > x.start)) marks.push({ ...m, kind: 'space' });
    for (const m of findBreakLines(s, () => false)) if (!marks.some(x => m.start < x.end && m.end > x.start)) marks.push({ ...m, alone: false, kind: 'break-line' });
    marks.sort((x, y) => x.start - y.start);
    // A figure's value holds \{ and \} for braces that are text, not a marker (figure.js): they show as braces.
    const text = t => esc(t.replace(/\\([{}])/g, '$1'));
    let o = '', at = 0;
    for (const m of marks) { o += text(s.slice(at, m.start)) + draw(m); at = m.end; }
    return o + text(s.slice(at));
  };
  // A live figure ({figure js:wave | …}): drawn by the host's registered renderer. The drawing comes from the cache
  // when it has been drawn before; otherwise a placeholder the editor fills when the renderer is done (jsFigures). With
  // no such renderer on this page: the host's saved static SVG, if it gives one, else the alt text and what it needs.
  const FIG = options.figures || {};
  const renderers = FIG.renderers instanceof Map ? FIG.renderers : resolveRenderers(FIG.renderers, W.DraftFigures?.renderers);
  const jsFigures = [];
  function liveFigure(js, d, b) {
    const alt = esc(String(d.alt || '').replace(/\\([{}])/g, '$1')), r = renderers.get(js.name), need = esc('js:' + js.name);
    if (!r) {
      let saved = null;
      try { saved = FIG.staticSVG ? FIG.staticSVG({ name: js.name, label: d.label || null, tag: b.match[0] }) : null; } catch { saved = null; }
      if (typeof saved === 'string' && /<svg\b/i.test(saved)) return `<div class="di-jsfig di-jsfig-static" data-di-jsfig="${need}">${saved}</div>`;
      return `<div class="di-jsfig di-jsfig-missing" role="img" aria-label="${alt}"><p>${alt}</p><p class="di-jsfig-note">Needs ${need}, which isn't on this page.</p></div>`;
    }
    const p = readParams(js, r);
    // The app's own saved drawing comes first (saved-figures.js): shown as it is, with what differs said beside it in the
    // editor; one that is broken is said, never replaced by a live drawing unless the writer asked for one (FIG.live).
    const live = FIG.live?.({ name: js.name, label: d.label || null, tag: b.match[0] });
    const kept = live ? null : askSaved(FIG.savedSVG, { name: js.name, label: d.label || null, tag: b.match[0], renderer: r });
    const beside = (words, act) => (FIG.notes && words ? `<div class="di-jsfig-saved-note" role="note"><span>${esc(words)}</span> <button type="button" class="di-quiet" data-di-figure-tag="${esc(b.match[0])}">${act}</button></div>` : '');
    if (kept?.state === 'broken') {
      crossref.push({ code: 'figure-saved-broken', at: b.start, label: d.label || null, message: `${d.label || need}: ${savedWords(kept)}` });
      return `<div class="di-jsfig di-jsfig-error di-jsfig-broken" role="group" aria-label="${alt}"><p>${alt}</p><p class="di-jsfig-note"><strong>${esc(savedWords(kept))}</strong></p></div>` + beside('It isn’t drawn again unless you choose to.', 'Draw it again…');
    }
    if (p.errors.length) for (const e of p.errors) crossref.push({ code: 'figure-' + e.code, at: b.start, label: d.label || null, message: `${d.label || need}: ${e.message}.` });
    if (kept?.svg) return `<div class="di-jsfig di-jsfig-saved" data-di-jsfig="${need}">${kept.svg}</div>` + beside(p.errors.length ? 'Saved figure. Its settings now have a problem.' : savedWords(kept), 'Compare…');
    const session = live ? beside('Drawn now, not the saved figure.', 'Compare…') : '';
    if (p.errors.length) {
      return `<div class="di-jsfig di-jsfig-error" role="group" aria-label="${esc((d.label || need) + ' can\'t be drawn')}"><p>${alt}</p>`
        + `<p class="di-jsfig-note"><strong>${need} can't draw this figure.</strong></p><ul class="di-jsfig-errors">${p.errors.map(e => `<li>${esc(e.message)}.</li>`).join('')}</ul></div>`;
    }
    const key = drawingKey(js.name, r, p.values, FIG.mode || 'light', d.label || null), hit = FIG.cache?.get(key);
    if (hit?.markup) return `<div class="di-jsfig" data-di-jsfig-key="${esc(key)}">${hit.markup}</div>${session}`;
    if (hit?.error) return `<div class="di-jsfig di-jsfig-error" role="group" aria-label="${esc((d.label || need) + ' can\'t be drawn')}"><p>${alt}</p><p class="di-jsfig-note">${need} couldn't draw this figure: ${esc(hit.error)}.</p></div>`;
    jsFigures.push({ key, name: js.name, renderer: r, values: p.values, label: d.label || null, alt: d.alt || '', tag: b.match[0] });
    return `<div class="di-jsfig di-jsfig-pending" data-di-jsfig-key="${esc(key)}" role="img" aria-label="${alt}" aria-busy="true"><p class="di-jsfig-note">Drawing ${need}…</p></div>${session}`;
  }
  function draw(b) {
    if (b.kind === 'space') return spaceHTML(b);
    if (b.kind === 'break-line') return lineBreakHTML(b);
    if (b.kind === 'math') {
      const r = mathHTML(b, options.math || null, { number: b.label ? numbers.get(b.label) : b.display ? eqNumbers.get(b.start) : undefined, macros: options.mathMacros });
      if (r.error) crossref.push({ code: 'math-error', at: b.start, message: `Math that doesn't parse: ${r.error}` });
      return r.html;
    }
    if (b.kind === 'ref') {
      const said = refText(b.label, numbers, names);
      if (!said) crossref.push({ code: 'ref-missing', label: b.label, at: b.start, message: `{ref ${b.label}} points to a label that doesn't exist.` });
      return said ? `<a class="di-ref" href="#${esc(b.label)}">${esc(said)}</a>`
        : `<span class="di-ref-missing" title="No ${esc(b.label)} in this article">${esc(`{ref ${b.label}}`)}</span>`;
    }
    const data = cite.fromBlock(b.match);
    data.items.forEach(it => { if (it.work && !cited.includes(it.work)) cited.push(it.work); });
    // With citation.inator's compiler, the marker itself is kept (safe from Markdown) for the compiler to format.
    return compiler ? esc(b.match[0]) : `<a class="cite" href="#di-ref-${esc(data.items[0]?.work)}">${esc(cite.toPreview(data))}</a>`;
  }
  for (const b of steps) {
    emit(text.slice(last, b.start));
    if (b.kind === 'section-end') flushSection(b.index);
    else if (b.kind === 'appendix') {
      if (moveAppendices) { if (!tableText) cur = appendixText; }
      else emit('\n\n' + hold(newPageHTML()) + '\n\n');
    } else if (b.kind === 'figure') {
      const d = b.data, n = d.label && numbers.get(d.label), pl = figPlace.get(b.start);
      const moved = pl && pl.place !== 'inline';
      // Drawn on a page of their own, a figure's align, width, and wrap mean nothing.
      // A percentage width (an import writes the picture's size in the file so: figure-width.js) is drawn through a
      // checked data attribute, never a style attribute.
      const pct = moved ? '' : figureWidth(d);
      const cls = moved ? ['fig'] : ['fig', d.align && 'align-' + d.align, pct ? 'width-custom' : d.width && 'width-' + d.width, d.wrap && 'wrap'].filter(Boolean);
      const credit = [d.credit, d.licence].filter(Boolean).join(', ');
      const name = n ? `<span class="di-fig-number">${esc(refText(d.label, numbers, names) + after)}</span> ` : '';
      const cap = d.caption || credit || name ? `<figcaption>${name}${d.caption ? inline(d.caption) : ''}${credit ? ` <small>${esc(credit)}</small>` : ''}</figcaption>` : '';
      const js = parseFigure(b.match[0]);
      const url = d.src && !js.name ? imageURL(d.src) : null;
      const img = js.name ? liveFigure(js, d, b) : !d.src ? '' : url ? `<img src="${esc(url)}" alt="${esc(d.alt)}">`
        : missingImages.includes(d.src) ? `<div class="di-missing" role="img" aria-label="${esc(d.alt)}">${esc(d.src)} isn't available from the app.</div>`
        : notImageFile(d.src) ? `<div class="di-missing" role="img" aria-label="${esc(d.alt)}">${esc(d.src)} isn't an image file: the site draws it.</div>`
        : `<div class="di-missing" role="img" aria-label="${esc(d.alt)}">${esc(d.src)} isn't in this browser. Uploads stay in the browser they were made in.</div>`;
      if (js.name) cls.push('js-figure');
      const drawn = hold(`<figure class="${cls.join(' ')}"${n ? ` id="${esc(d.label)}"` : ''}${pct ? ` data-di-fig-width="${esc(pct)}"` : ''}>${img}${cap}</figure>`);
      if (!moved) emit(drawn);
      else {
        if (pl.place === 'section') toSection(pl.section, drawn); else endFigures.push(drawn);
        const said = n ? refText(d.label, numbers, names) : names.fig('').trim();
        if (pl.marker === 'thumbnail' && n && url) emit(hold(thumbnailHTML(said, d.label, url)));
        else if (pl.marker !== 'none') emit(hold(placeholderHTML(said, n ? d.label : null)));
      }
      if (d.wrap && (d.align === 'left' || d.align === 'right')) floating = true;
    } else if (b.kind === 'table-open') {
      // A table's number and title go above it, as papers set them ("Table 1. Themes"); its caption, the explanation,
      // under it. Numbered on its own (Table 1, apart from figures).
      const d = b.options, n = b.number, id = n && TABLE_LABEL.test(d.label) && numbers.get(d.label) === n ? d.label : '';
      const name = n ? `<span class="di-fig-number">${esc(names.tab(n) + after)}</span>` : '';
      const cls = ['di-table', d.style && 'style-' + d.style.replace(/[^a-z-]/g, '')].filter(Boolean).join(' ');
      const head = d.title || name ? `<figcaption class="di-table-title">${name}${name && d.title ? ' ' : ''}${d.title ? inline(d.title) : ''}</figcaption>` : '';
      const pl = tabPlace.get(b.start);
      if (pl && pl.place !== 'inline' && !tableText) { tableBack = cur; cur = tableText = { s: '' }; tableAt = { pl, n, id }; }
      emit('\n\n' + hold(`<figure class="${cls}"${id ? ` id="${esc(id)}"` : ''}>${head}`) + '\n\n');
    } else if (b.kind === 'table-close') {
      emit('\n\n' + hold(`${b.options.caption ? `<p class="di-table-caption">${inline(b.options.caption)}</p>` : ''}</figure>`) + '\n\n');
      if (tableText && tableAt) {
        const { pl, n, id } = tableAt, drawn = tableText.s;
        cur = tableBack; tableText = tableBack = tableAt = null;
        if (pl.place === 'section') toSection(pl.section, drawn); else endTables.push(drawn);
        if (pl.marker !== 'none') emit('\n\n' + hold(placeholderHTML(n ? names.tab(n) : names.tab('').trim(), id || null)) + '\n\n');
      }
    } else if (b.kind === 'box-open') {
      emit('\n\n' + hold(boxOpenHTML(b.box, { id: `di-box-${b.n}`, titleHTML: b.box.title ? inline(b.box.title) : undefined })) + '\n\n');
      if (b.box.float === 'left' || b.box.float === 'right') floating = true;
    } else if (b.kind === 'box-close') {
      emit('\n\n' + hold(BOX_CLOSE) + '\n\n');
    } else if (b.kind === 'align-open') {
      emit('\n\n' + hold(alignOpenHTML(b.align)) + '\n\n');
    } else if (b.kind === 'align-close') {
      emit('\n\n' + hold(ALIGN_CLOSE) + '\n\n');
    } else if (b.kind === 'slot') {
      emit('\n\n' + hold(slotHTML(b, options.imageURL ? { imageURL } : {})) + '\n\n');
    } else if (b.kind === 'break') {
      // Each piece its own paragraph. A section break ends the columns of the section before it; one with columns:N
      // puts what follows, up to the next section break or the end, in a wrapper with N columns.
      const section = b.type === 'section', ends = section && columns, starts = section && b.columns > 1;
      emit('\n\n' + (ends ? hold(COLUMNS_CLOSE) + '\n\n' : '') + hold(breakHTML(b)) + '\n\n' + (starts ? hold(columnsOpen(b.columns, b)) + '\n\n' : ''));
      if (section) columns = starts;
      if (b.type === 'wrap') floating = false;
    } else if (b.kind === 'break-gap') {
      const gap = lineBreakHTML(b);
      emit('\n\n' + (gap ? hold(gap) + '\n\n' : ''));
    } else if (b.kind === 'clear') {
      // A heading that stops the wrapping: an empty block with clear: both just before it.
      if (floating) emit('\n\n' + hold(CLEAR_HTML) + '\n\n');
      floating = false;
    }
    else emit(hold(draw(b)));
    last = b.end;
  }
  emit(text.slice(last));
  if (columns) emit('\n\n' + hold(COLUMNS_CLOSE));
  if (bySection) flushSection(plan.sections.length - 1);
  // What collects at the end, in the settings' order; each part only when it has something.
  let out = main.s;
  const endSection = (cls, label, list) => hold(`<section class="${cls}" aria-label="${label}">`) + list.join('') + '\n\n' + hold('</section>');
  const filled = { appendices: moveAppendices && appendixText.s.trim() !== '', references: cited.length > 0, tables: endTables.length > 0, figures: endFigures.length > 0 };
  const order = plan.end.map(e => e.part);
  const fnSlot = fnMode === 'end' && plan.footnotes.length > 0 && (endOf('footnotes').newPage || order.slice(order.indexOf('footnotes') + 1).some(p => filled[p]));
  for (const part of order) {
    if (part === 'appendices' && filled.appendices) out += '\n\n' + pageBefore(part) + appendixText.s;
    else if (part === 'references' && filled.references) out += '\n\nDRAFTREFSLOTX';
    else if (part === 'footnotes' && fnSlot) out += '\n\nDRAFTFNSLOTX';
    else if (part === 'tables' && filled.tables) out += '\n\n' + pageBefore(part) + endSection('di-end-tables', 'Tables', endTables);
    else if (part === 'figures' && filled.figures) out += '\n\n' + pageBefore(part) + endSection('di-end-figures', 'Figures', endFigures);
  }
  let placed = false;
  const kw = W.DRAFT_CITATION?.keyword || W.DRAFT_CITATION_KEYWORD || 'cite';
  out = out.replace(new RegExp(`\\{${kw} endnote(?:[\\s|][^}\\n]*)?\\}`, 'g'), (m, at) => (found.inCode(at) ? m : (placed = true, compiler ? hold(esc(m)) : 'DRAFTENDNOTES')));
  out = out.replace('\n\nDRAFTREFSLOTX', () => (placed ? '' : '\n\n' + pageBefore('references') + (compiler ? hold(`{${kw} endnote}`) : 'DRAFTENDNOTES')));
  const listHeading = settings.citations.heading || 'Works cited';
  const endnotes = cited.length ? `<section class="endnotes"><h2>${esc(listHeading)}</h2><ol>${cited.map(id => { const w = WORKS[id];
    return `<li id="di-ref-${esc(id)}">${esc(w?.note || id)}${w?.title ? `. <cite>${esc(w.title)}</cite>.` : ' <span class="unresolved">(not yet found)</span>'}</li>`; }).join('')}</ol></section>` : '';
  const md = options.render || (m => m.split(/\n{2,}/).map(p => `<p>${esc(p)}</p>`).join(''));
  let html = md(out)
    .replace(/<p>DRAFTENDNOTES<\/p>|DRAFTENDNOTES/g, endnotes)
    .replace(/<p>DRAFTPH(\d+)X<\/p>/g, (m, n) => parts[n]).replace(/DRAFTPH(\d+)X/g, (m, n) => parts[n]);
  if (fnMode !== 'end' || fnSlot) html = placeFootnotesHTML(html, plan.footnotes, { mode: fnMode, pageFoot, newPage: endOf('footnotes').newPage ? newPageHTML() : '' });
  let formatted = false, diagnostics = [];
  if (compiler) {
    try {
      const r = compiler.compileHTML(html, compiler.cache, { ...citationOptions(settings, compiler), citationKeyword: kw, namespace: 'di-preview' });
      // Each citation's reference on hover, as on the site (whose inspector panel isn't loaded in the preview).
      html = options.hoverTitles === false ? r.html
        : r.html.replace(/(<a class="citation-cite"[^>]*?) data-ci-bibliography="([^"]*)"/g, (m, a, bib) => (/ title="/.test(a) ? m : `${a} title="${bib}" data-ci-bibliography="${bib}"`));
      formatted = true; diagnostics = r.diagnostics || [];
    } catch (e) {
      // The compiler stopped: show the notes instead, and say why, rather than a blank preview.
      return { ...renderArticle(original, { ...options, citations: null }), compileError: e.message };
    }
  }
  if (commentMarks) html = commentMarkHTML(html, commentMarks);
  else if (hadComments) assertNoComments(html, original);
  const h1 = text.match(/^#\s+(.+)$/m);
  // Words and things by wordcount.js, as the editor's status line and Tools → Count… count them (without the works
  // cited list, which only the drawn page has). Citations include those in a figure's or a table's caption.
  const wc = wordCount(text, settings, { figure: figure ? figure.pattern : null, cite: cite ? cite.pattern : null, names });
  return { html, title: h1 ? h1[1] : '', words: wc.words,
    citations: wc.things.citations.count, figures: wc.things.figures.count,
    equations: wc.things.equations.count, boxes: boxed.boxes.length, comments: commentCount, crossref, formatted, diagnostics, jsFigures, access: accessProblems, conceal: [...conceal],
    missingImages: [...new Set(missingImages)] };
}

/** Citation styles whose references are a numbered list (the rest get hanging indents and no numbers in print). */
const NUMERIC_STYLES = /^(?:vancouver|ieee|ama|nature|science|nlm|numeric)/i;

/**
 * The article as one HTML document for paper, from its Markdown: renderArticle, then printHTML (print.js), with the
 * paper stylesheet inlined. No editor, no window needed: a host's page, or a server with headless Chrome, makes a PDF
 * from it (docs/editor.md, "Printing and PDF", has the recipe).
 * @param {string} text  The article's Markdown (the body, without front matter).
 * @param {object} [settings]  The document's settings (resolveDocument's result, or a partial object).
 * @param {object} [options]  renderArticle's options (render, components, works, citations, math, mathMacros,
 *   imageURL, blocks, refNames, access, conditions) and printHTML's (title, lang, page, locale, urls, runningHead,
 *   pageNumbers, notesHeading, referencesNumbered, css, articleClass). `title` defaults to the article's first #
 *   heading. Throws an AccessError when an access passage can't be read: no copy is made.
 * @returns {string}
 */
export function printDocument(text, settings, options = {}) {
  const r = renderArticle(String(text ?? ''), { hoverTitles: false, ...options, document: settings });
  // A copy is made only when every access passage can be read (fails closed, as accessText does), and a copy that
  // conceals authors (or its running heads) prints no {author} in its headers and footers.
  if (r.access?.length) throw new AccessError(r.access);
  const noAuthor = r.conceal.includes('authors') || r.conceal.includes('running');
  const style = options.citations?.citationStyle || '';
  return printHTML({ referencesNumbered: NUMERIC_STYLES.test(style), ...options, ...(noAuthor ? { author: '' } : {}), settings, title: options.title || r.title, article: r.html });
}

/**
 * A page's front matter as a copy that conceals some of it gets it (`conceal`, access.js): `front-matter` takes it all
 * out; `authors` its author, authors, and byline fields; `field:<name>` that field. A front matter it can't change
 * key by key goes whole (fails closed).
 * @param {string} text  A page (front matter and body).
 * @param {Set<string>|string[]} conceal
 * @returns {string}
 */
export function concealFrontMatter(text, conceal) {
  const c = conceal instanceof Set ? conceal : new Set(conceal || []);
  const { frontMatter, body } = splitFrontMatter(String(text ?? ''));
  if (!frontMatter) return String(text ?? '');
  if (c.has('front-matter')) return body;
  const keys = [...(c.has('authors') ? ['author', 'authors', 'byline'] : []), ...[...c].filter(k => k.startsWith('field:')).map(k => k.slice(6))];
  if (!keys.length) return String(text ?? '');
  try { return writeFrontMatter(frontMatter, Object.fromEntries(keys.map(k => [k, undefined]))) + body; } catch { return body; }
}

/**
 * What to do with a draft kept in this browser when the editor opens. The page's own text always loads; a kept draft
 * that differs is offered, never applied unasked.
 * @param {string} given  The page's text as the site gave it now.
 * @param {{ text: string, base?: string, at?: number } | null} kept  The kept draft: its text, the text it started
 *   from, and when it was kept.
 * @returns {'none' | 'same' | 'offer' | 'offer-changed'}  Nothing kept; kept but identical (forget it); offer it;
 *   offer it, warning that the page has changed since the draft began.
 */
export function recoveryChoice(given, kept) {
  if (!kept || typeof kept.text !== 'string') return 'none';
  if (kept.text === given) return 'same';
  return kept.base === undefined || kept.base === given ? 'offer' : 'offer-changed';
}

/**
 * @param {HTMLElement} root  Where the editor goes. It fills the element; give it a height (or `fullWindow`).
 * @param {object} options
 * @param {string | (() => Promise<string>)} options.text  The Markdown to edit.
 * @param {(markdown: string) => string} [options.render]  Markdown to HTML for the preview. Without it the preview
 *   shows paragraphs of plain text.
 * @param {(text: string) => Promise<string | void>} [options.save]  Adds a Save button; the returned text is shown.
 * @param {() => void} [options.done]  Adds a Done button (to leave the editor).
 * @param {() => Promise<string>} [options.reset]  Adds a Reset button that loads this text.
 * @param {string} [options.label]  What the box says it is ("Editing").
 * @param {'bar'|'menus'} [options.head]  Where Save (and Done, Discard, Revert, Close) are: in a strip over everything,
 *   with `label` and the title ('bar', as before), or at the right of the menus with no strip ('menus'), for a host
 *   that already shows the title.
 * @param {boolean} [options.detailsTitle]  false: the closed Details line leaves out the title.
 * @param {string} [options.textLabel]  The text pane's accessible name, in the text box and Tidy view alike ("Notes");
 *   default "The article, in Markdown". Apart from `label`, the badge.
 * @param {string | null} [options.storageKey]  Keep the draft and settings in this browser under this name.
 * @param {Array<{label, path, url?}>} [options.images]  Images a figure can use; `url` if the path isn't servable.
 * @param {string} [options.publicFolder]  Where uploads are written (default `/uploads`).
 * @param {string} [options.previewClass]  The site's own class for article text, so the preview looks like the site.
 * @param {boolean} [options.fullWindow]  Fill the window instead of a box.
 * @param {string[]} [options.blocks]  Only these blocks (such as ['citation']); default: every block the page loaded.
 * @param {Array<object>} [options.fields]  The page's collection fields (Sveltia's format). With them, `text` is the
 *   whole file, and its front matter is edited in a Details panel; without, `text` is the body alone, as before.
 * @param {string} [options.collection]  Or: a collection name to find in `window.DRAFT_COLLECTIONS`.
 * @param {string} [options.slug]  The page's slug, so it isn't listed among its collection's other entries.
 * @param {boolean} [options.bodyOnly]  Body-only mode, whatever `fields` or `collection` say: the text box holds the
 *   whole text given, front matter and all, and nothing is split off or rewritten (for a host that owns front matter).
 * @param {HTMLElement} [options.header]  The host's own element, shown above the toolbar and text (above Details).
 * @param {Record<string, Array<object>>} [options.entries]  Entries for relation fields, by collection
 *   (default `window.DRAFT_ENTRIES`).
 * @param {{ katex: object, macros?: object, refNames?: object }} [options.math]  LaTeX math ($…$, $$…$$ {#eq:…}) drawn by
 *   KaTeX (vendor/katex/katex.mjs) as MathML, with the site's macros; numbered equations and figures, and {ref …}
 *   worded by refNames (default "Eq. 3", "Figure 2"). Without it, math shows as its source.
 * @param {{ compileHTML: Function, cache: object, citationStyle?: string }} [options.citations]  Formatted citations
 *   and endnotes in the preview: citation.inator's browser compiler (citation-compiler.mjs) and the site's citation
 *   cache. Without it the preview shows each work's note.
 * @param {object} [options.boxes]  Box presets for this editor, over window.DRAFT_BOXES and the built-in ones:
 *   { presets: { name: { label?, title?, border?, style?, color?, fill?, radius?, padding?, width?, align?, float? } } }.
 * @param {boolean} [options.showImport]  Show the Import citations button even without an importer (disabled).
 * @param {object | (() => object)} [options.actor]  Who is writing, when the host knows: { id, name, kind: 'human' |
 *   'model' | 'system', basis }. Kept on every version made in this window (docs/editor.md, "Versions"); unknown
 *   without it, never guessed.
 * @param {(text: string) => Array<object>} [options.zones]  The host's audience zones (docs/merging.md, section 3a):
 *   merges and their audience check use them, so words never change who can read them without a person deciding.
 * @param {(name: string) => string} [options.zoneLabel]  A zone's readers in words, for the merge view ("members only").
 * @param {{ fetch?: Function, accepted?: Function, extraItems?: Function, onExtraItem?: Function }} [options.merge]
 *   Merging when a Save is refused with `conflict`, or a newer version arrives (docs/editor.md, "Merging").
 * @param {{ renderers?: Record<string, object>, staticSVG?: Function, savedSVG?: Function, keepSVG?: Function, timeout?: number, width?: number, licenses?: Array<string|{ value: string, label?: string }> }} [options.figures]
 *   Figures. Live figures ({figure js:<name> | …}): the host's renderers by name (with window.DraftFigures's, which
 *   these win over), `staticSVG({ name, label, tag })` → a saved SVG string to show when a figure's renderer isn't
 *   here, the time a renderer may take (default 10 s), and the width static drawings are made at (default 640).
 *   `savedSVG({ name, label, tag, params })` → the drawing the app kept (null, an SVG, or { svg, valid, why }), shown in
 *   place of a live one, and `keepSVG({ name, label, tag, svg, params, fingerprint })` to keep a new one a writer chose.
 *   docs/editor.md, "Live figures". Only registered code runs; the text never carries code. `licenses`: more choices
 *   for the Figure dialog's license menu, after the standard ones (LICENSES, js-figure-dialog.js).
 * @param {object} [options.importer]  Turns on Import citations: { process, describe?, siteCache?, recordId?,
 *   onRecords? } (see src/editor/importer.js). `process` is citation.inator's processImportRequest.
 * @param {{ lookup?: Function, cache?: object, describe?: Function, kept?: object }} [options.cues]  Suggested cues
 *   (src/editor/cues.js): `lookup` turns on network lookups for DOIs typed in the text (off without it); `cache` is
 *   where DOIs are found offline (default: the citations or importer cache); `describe` words a cue (default: the
 *   importer's); `kept` remembers Keep mine (default: this browser's storage).
 */
export function mountEditor(root, options = {}) {
  const F = window.DraftForms;
  if (!F) throw new Error('Load src/editor/forms.js (and the blocks) before mounting the editor.');
  const o = { label: 'Editing', publicFolder: '/uploads', storageKey: null, ...options };
  // Comments (comments.js): on unless the host passes comments: false (then {comment …} tags are kept as text, and
  // still never published). mode: 'comment' is comment-only: the text can't be typed in, only commented on.
  const COMMENTS_ON = o.comments !== false;
  const COMMENT_ONLY = COMMENTS_ON && o.mode === 'comment';
  // Only the blocks the page loaded (and, if `blocks` is given, allowed) appear: no button, no form, tags left as text.
  const { cite, figure } = enabledBlocks(o.blocks);
  F.publicFolder = o.publicFolder;
  // How a citation reads, in cite.inator's own words, for the Cite block's examples ("Bell (1992)").
  const citeExample = F.citeExample = o.citations?.compileHTML && o.citations.cache ? marker => {
    try {
      const r = o.citations.compileHTML(`<p>${marker}</p>`, o.citations.cache, { citationStyle: citationOptions(docSettings(), o.citations).citationStyle,
        citationKeyword: window.DRAFT_CITATION?.keyword || window.DRAFT_CITATION_KEYWORD || 'cite', namespace: 'di-example' });
      const t = document.createElement('template'); t.innerHTML = r.html;
      const p = t.content.querySelector('p'); if (!p) return null;
      p.querySelectorAll('sup, .citation-note').forEach(n => n.remove());
      return p.textContent.trim() || null;
    } catch { return null; }
  } : null;
  // The host's images (images.js): the list a figure chooses from, and, where the host keeps uploads, its import (an
  // upload is the host's before it is written) and its resolver for images it retains (asset:abc).
  const IMAGES = resolveImages(o.images);
  for (const p of IMAGES.problems) console.warn('draft.inator: ' + p);
  for (const img of IMAGES.items) {
    if (!F.imageSources.some(s => s.path === img.path)) F.imageSources.push({ label: img.label, path: img.path });
    if (img.url) F.assets[img.path] = img.url;
  }
  // What the editor knows of each upload this page made: { state: 'pending' | 'failed' | 'ready', message? } by path.
  const uploads = new Map();
  // With an import or a resolver, the host keeps the images, so Save refuses a figure whose image isn't the host's.
  const IMAGES_GUARDED = !!(IMAGES.import || IMAGES.resolve);
  async function importImage(file) {
    const img = importedImage(await IMAGES.import(file), file);
    if (img.url) F.assets[img.path] = img.url;
    if (!IMAGES.items.some(i => i.path === img.path)) IMAGES.items.push(img);
    SAMPLES.add(img.path);
    uploads.set(img.path, { state: 'ready' });
    if (!F.imageSources.some(s => s.path === img.path)) F.imageSources.push({ label: img.label, path: img.path });
    return img;
  }
  if (IMAGES.import) F.importImage = importImage;
  const fields = detailsFields(o, window.DRAFT_COLLECTIONS || []);   // null: body-only mode
  const collection = fields && o.collection && (window.DRAFT_COLLECTIONS || []).find(c => c.name === o.collection);
  const entries = o.entries || window.DRAFT_ENTRIES || {};
  const SAMPLES = new Set(IMAGES.items.map(i => i.path));
  // Box presets: the built-in ones, the site's (window.DRAFT_BOXES), then the host's (the boxes option).
  const BOX_PRESETS = boxPresets(window.DRAFT_BOXES, o.boxes).presets;

  const store = {
    get(k) { if (!o.storageKey) return null; try { return localStorage.getItem(o.storageKey + ':' + k); } catch { return null; } },
    set(k, v) { if (!o.storageKey) return false; try { localStorage.setItem(o.storageKey + ':' + k, v); return true; } catch { return false; } },
    remove(k) { if (!o.storageKey) return; try { localStorage.removeItem(o.storageKey + ':' + k); } catch { /* storage is off */ } },
    keys() { try { return Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)); } catch { return []; } }
  };
  // Everything the editor adds outside its own element (listeners on the document and window, observers, the
  // versions channel) is added through `listen` or noted in `cleanups`, so destroy() can take it all away again.
  let destroyed = false;
  const cleanups = [];
  const listen = (target, type, fn, opts) => { target.addEventListener(type, fn, opts); cleanups.push(() => target.removeEventListener(type, fn, opts)); };
  // A listener for a while (an open Align or context menu, a held key): `hold` adds it and `release` takes it away; any
  // still held when the editor is destroyed go then.
  const held = new Set();
  const hold = (target, type, fn, opts) => { target.addEventListener(type, fn, opts); held.add([target, type, fn, opts]); };
  const release = (target, type, fn, opts) => { target.removeEventListener(type, fn, opts); for (const x of held) if (x[0] === target && x[1] === type && x[2] === fn) held.delete(x); };
  cleanups.push(() => { for (const [t, type, fn, opts] of held) t.removeEventListener(type, fn, opts); held.clear(); });

  // ---------- Build the editor ----------
  root.classList.add('di-editor');
  if (o.fullWindow) root.classList.add('di-full');
  root.textContent = '';
  const title = el('span', { class: 'di-title', text: '' });
  // The menu bar: File, Edit, View, Format, Insert, and Tools hold everything; the two rows of buttons under it are shortcuts to the
  // ones used most. It sits just above those buttons, not in the head, so it stays with them.
  const MAC = /Mac|iPhone|iPad/.test(globalThis.navigator?.platform || '');
  // + and − (the zoom keys) are said as Plus and Minus after Ctrl, where "Ctrl++" would be unreadable.
  const keyName = k => k && (MAC ? (k.startsWith('Shift+') ? '⇧⌘' + k.slice(6) : k.startsWith('Alt+') ? '⌘⌥' + k.slice(4) : '⌘' + k)
    : 'Ctrl+' + ({ '+': 'Plus', '−': 'Minus' }[k] || k));
  // Small line icons (no fonts, no images; drawn with currentColor so they follow the theme).
  const SVG = 'http://www.w3.org/2000/svg';
  const ICONS = {
    link: 'M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1',
    ul: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01',
    ol: 'M10 6h10M10 12h10M10 18h10M4 5l1.5-1V9M3.5 14.5c.5-1 2.5-1 2.5.3 0 1-2.5 2-2.5 3.2H6',
    quote: 'M5 10c0-3 2-5 4-5M5 10v4h4v-4H5zM14 10c0-3 2-5 4-5M14 10v4h4v-4h-4z',
    code: 'M9 8l-4 4 4 4M15 8l4 4-4 4',
    citation: 'M6 6h5v5c0 3-2 5-5 6M14 6h5v5c0 3-2 5-5 6',
    figure: 'M4 5h16v14H4zM4 15l4-4 4 4 3-3 5 5M15.5 9.5h.01',
    equation: 'M17 5H7l6 7-6 7h10',
    reference: 'M7 4v16M17 4v16M4 9h16M4 15h16',
    table: 'M4 5h16v14H4zM4 10h16M4 15h16M10 5v14',
    footnote: 'M5 18h9M5 13h14M16 4v5M14.5 5l1.5-1',
    edit: 'M4 20h4l10-10-4-4L4 16v4zM13 7l4 4',
    import: 'M12 4v11M7.5 10.5 12 15l4.5-4.5M5 20h14',
    rule: 'M4 12h16',
    codeblock: 'M4 5h16v14H4zM9 10l-2 2 2 2M15 10l2 2-2 2',
    open: 'M4 6h6l2 2h8v11H4z',
    save: 'M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6',
    export: 'M12 15V4M7.5 8.5 12 4l4.5 4.5M5 14v6h14v-6',
    print: 'M7 9V4h10v5M7 17H5v-7h14v7h-2M7 14h10v6H7z',
    break: 'M5 4v5h14V4M5 20v-5h14v5M3 12h2M8 12h2M14 12h2M19 12h2',
    'break-page': 'M5 4v5h14V4M5 20v-5h14v5M3 12h2M8 12h2M14 12h2M19 12h2',
    'break-column': 'M5 4h5v16H5zM14 4h5v16h-5zM12 3v2M12 8v2M12 14v2M12 19v2',
    'break-section': 'M4 4h16v5H4zM4 15h7v5H4zM13 15h7v5h-7zM3 12h2M8 12h2M14 12h2M19 12h2',
    // Stop wrapping: a float on the left, lines beside it, and a full-width line below it.
    'break-wrap': 'M4 4h6v7H4zM13 5h7M13 8h7M13 11h7M4 15h16M4 19h16',
    // Insert → Space… (spaces.js): an open box (a space); Line break…: a return arrow; Special character ▸: Ω; a broken
    // hyphen (soft), and a hyphen held between bars (no-break hyphen).
    space: 'M5 11v4h14v-4', 'line-break': 'M19 5v7H6M9 9l-3 3 3 3', special: 'M7 19h3.5v-2.5A6 6 0 1 1 13.5 16.5V19H17',
    'soft-hyphen': 'M6 12h3M15 12h3', 'nb-hyphen': 'M8 12h8M6 8v8M18 8v8',
    // Tools → Count… (a tally, four and a stroke), and its dialog's words, characters, and paragraphs.
    count: 'M6 5v14M10 5v14M14 5v14M18 5v14M3.5 15.5l17-7',
    // The Edit menu (and its keys): undo and redo arrows, scissors, two sheets, a clipboard, a dashed frame, a lens.
    undo: 'M9 14L4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3',
    redo: 'M15 14l5-5-5-5M20 9H9a5 5 0 0 0 0 10h3',
    cut: 'M8.5 6a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM8.5 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM8 7.5L20 18M8 16.5L20 6',
    copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
    paste: 'M9 3h6v3H9zM8 5H5v16h14V5h-3',
    'select-all': 'M4 7V4h3M10 4h4M17 4h3v3M20 10v4M20 17v3h-3M14 20h-4M7 20H4v-3M4 14v-4',
    find: 'M15.5 15.5L20 20M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0z',
    'find-versions': 'M15.5 15.5L20 20M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0zM10.5 7.5v3l2 1.5',
    words: 'M4 7h6M13 7h7M4 12h9M16 12h4M4 17h4M11 17h6',
    characters: 'M6 19l6-14 6 14M8.3 14h7.4',
    paragraphs: 'M13 20V4M17 20V4M19.5 4H10a4 4 0 0 0 0 8h3',
    box: 'M4 4h16v16H4zM7.5 8h9M7.5 12h9M7.5 16h5',
    // Align: lines of text set left, centered, and right; the button with no block, every line full.
    align: 'M4 6h16M4 10h16M4 14h16M4 18h16',
    'align-left': 'M4 6h16M4 10h10M4 14h16M4 18h10',
    'align-center': 'M4 6h16M7 10h10M4 14h16M7 18h10',
    'align-right': 'M4 6h16M10 10h10M4 14h16M10 18h10',
    'align-none': 'M4 6h16M4 10h16M4 14h16M4 18h16',
    // Tools → Compare versions… (a page split in two, a minus on the older side and a plus on the newer) and Who wrote
    // what (a person with a pen). Their panels' headings carry them too.
    'compare-versions': 'M4 4h16v16H4zM12 4v16M6.5 12h3M14.5 12h3M16 10.5v3',
    'who-wrote-what': 'M12 8a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM3 20c0-3.3 2.7-6 6-6 1.3 0 2.5.4 3.4 1.1M14 21v-2.5l5-5 2.5 2.5-5 5H14z',
    // Insert → Comment… (a speech bubble), Tools → Comments… (two), and a thread's Mark urgent (a flag).
    comment: 'M4 5h16v11H10l-4 3.5V16H4zM8 9.5h8M8 12.5h5',
    comments: 'M3 4h12v8H8l-3 2.5V12H3zM18 8h3v9h-2v2.5L16 17H9v-2',
    suggest: 'M4 5h16v11H10l-4 3.5V16H4zM8 10.5h8M13.5 8l2.5 2.5-2.5 2.5',
    flag: 'M6 21V4M6 4h11l-2.5 4L17 12H6',
    // The context menu's own (it shares the Edit menu's for Cut, Copy, Paste, and Find): a cross, and four arrows.
    remove: 'M6 6l12 12M18 6 6 18',
    // Its submenus: Insert ▸ a plus, Format ▸ a letter T.
    insert: 'M12 5v14M5 12h14',
    format: 'M5 7V4h14v3M12 4v16M9 20h6',
    move: 'M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3',
    // The view row and the View menu: two panes (Arrangement), a page with its header and footer lines
    // and dotted margins (Pages; never two sheets, which read as Copy), a lens with a plus (Zoom), a
    // viewfinder round a line (Focus mode), a chip (Tidy), a bubble with a tick (resolved comments), an eye (comments
    // in the preview), a page of lines (Plain), lines and a tick (Proofread), a box with a slash (the palette, ⌘/), and
    // three sliders (Customize toolbar…).
    arrangement: 'M3 5h18v14H3zM12 5v14',
    pages: 'M4 2.5h16v19H4zM8 6.3h8M8 17.7h8M8 10v.01M8 14v.01M16 10v.01M16 14v.01',
    // A page with two sliders on it (Page…: its settings); a window with an address line (Web); and a page with lines running
    // to the notes at its right (Annotated).
    'page-settings': 'M5 2.5h14v19H5zM8 8.5h1.5M12.5 8.5H16M8 15.5h3.5M14.5 15.5H16M12.5 8.5a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0zM14.5 15.5a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0z',
    web: 'M3 4.5h18v15H3zM3 9h18M6 6.8v.01M9 6.8v.01',
    annotated: 'M2.5 4h10.5v16H2.5zM5.5 8h4.5M5.5 15h4.5M10 8h6.5M10 15h6.5M17 5.5h4.5v5H17zM17 12.5h4.5v5H17z',
    zoom: 'M15.5 15.5L20 20M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0zM10.5 8v5M8 10.5h5',
    'focus-mode': 'M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M8 12h8',
    tidy: 'M7 8h10a4 4 0 0 1 0 8H7a4 4 0 0 1 0-8zM8.5 12h5',
    'show-resolved': 'M4 5h16v11H10l-4 3.5V16H4zM8.5 10.5l2.5 2.5 4.5-4.5',
    'preview-comments': 'M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12zM14.5 12a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z',
    plain: 'M6 3h12v18H6zM9 8h6M9 12h6M9 16h4',
    proofread: 'M4 7h9M4 12h6M4 17h5M13 15l3 3 5-6',
    palette: 'M4 5h16v14H4zM13.5 8.5l-3 7',
    // Customize toolbar…: three sliders.
    'toolbar-customize': 'M4 6h16M4 12h16M4 18h16M9 4v4M15 10v4M7 16v4'
  };
  const icon = name => { const svg = document.createElementNS(SVG, 'svg'); svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('class', 'di-icon');
    const path = document.createElementNS(SVG, 'path'); path.setAttribute('d', ICONS[name]); svg.append(path); return svg; };
  // A menu item, with the same icon (or letter) as its button, where it has one: the menus and the buttons look alike.
  const GLYPHS = { h1: 'H1', heading: 'H2', h3: 'H3', normal: '¶', bold: 'B', italic: 'I', underline: 'U', strike: 'S', sup: 'x²', sub: 'x₂' };
  const mark = cmd => GLYPHS[cmd] ? el('span', { class: 'di-mi-icon di-glyph ' + ({ bold: 'di-b', italic: 'di-i', underline: 'di-u', strike: 'di-s' }[cmd] || ''), text: GLYPHS[cmd], 'aria-hidden': 'true' })
    : ICONS[cmd] ? (i => (i.setAttribute('class', 'di-icon di-mi-icon'), i))(icon(cmd)) : null;
  // `key` is a letter with ⌘ (Ctrl), shown by keyName; `keyText` a key shown as given (View → Arrangement's ⌥⌘1).
  const mi = (cmd, label, { key, keyText, kind = 'menuitem', extra = {} } = {}) => el('button', { type: 'button', role: kind, 'data-cmd': cmd, ...(kind !== 'menuitem' && { 'aria-checked': 'false' }), ...extra },
    [kind === 'menuitem' && mark(cmd), el('span', { text: label }), (key || keyText) && el('kbd', { class: 'di-key', text: keyText || keyName(key), 'aria-hidden': 'true' })].filter(Boolean));
  const sep = () => el('div', { role: 'separator' });
  // No separator at either end of a menu, or two together, whichever items a host turned off.
  const tidySeparators = list => list.filter((x, i) => x.getAttribute('role') !== 'separator' ||
    (i > 0 && list.slice(0, i).some(y => y.getAttribute('role') !== 'separator') && list[i - 1].getAttribute('role') !== 'separator' &&
      list.slice(i + 1).some(y => y.getAttribute('role') !== 'separator')));
  // What the host offers (offered.js): Insert items turned off are gone from the menus, the insert row, and the keys;
  // View → Arrangement lists only the `layouts` given, and is left out when there is only one.
  const INSERT = resolveInsert(o), INSERT_OFF = hiddenCommands(INSERT), OFFERED_LAYOUTS = resolveLayouts(o);
  // Each arrangement's key (⌥⌘1 to ⌥⌘4), and the toggle (⌘\) after them, shown unless the host turned the keys off
  // (`layoutKeys: false`). The toggle is a menu item too, so it can be found and chosen without its key.
  const LAYOUT_KEYS = o.layoutKeys !== false, LAYOUT_KEY_NAMES = layoutKeyNames(MAC);
  const layoutItems = LAYOUTS.filter(l => OFFERED_LAYOUTS.includes(l.id)).map(l => mi('layout', l.label, { kind: 'menuitemradio', keyText: LAYOUT_KEYS && LAYOUT_KEY_NAMES[l.id], extra: { 'data-layout': l.id } }));
  const toggleName = toggleLabel(OFFERED_LAYOUTS);
  const layoutToggleItem = toggleName && mi('layout-toggle', toggleName, { keyText: LAYOUT_KEYS && LAYOUT_KEY_NAMES.toggle });
  // View → Layout: the preview as a web page, or as pages (paginate.js). The app decides which it starts with and which
  // it offers (the `pageView` option); the writer can switch. A view setting: never saved in the page. Annotated, the
  // pages with their comments beside them, comes with pages where comments are on (`annotated: false` leaves it out).
  const PAGE_VIEW = (() => {
    const given = o.pageView && typeof o.pageView === 'object' ? o.pageView : {};
    const offer = (Array.isArray(given.offer) ? given.offer : ['web', 'pages']).filter(v => v === 'web' || v === 'pages');
    const list = offer.length ? [...new Set(offer)] : ['web'];
    if (list.includes('pages') && COMMENTS_ON && given.annotated !== false) list.push('annotated');
    return { offer: list, start: list.includes(given.default) ? given.default : list[0] };
  })();
  let pageView = 'web', annotated = false;   // set to PAGE_VIEW.start once the pages are built (below); Annotated is pages too
  const VIEW_LABELS = { web: 'Web: flowing, as a site shows it', pages: 'Print: as it prints', annotated: 'Annotated: as it prints, smaller, with its comments beside it' };
  const viewItems = PAGE_VIEW.offer.map(v => mi('view-' + v, VIEW_LABELS[v], { kind: 'menuitemradio', extra: { 'data-view': v } }));
  // A submenu: a menu item that opens a menu beside it (View → Arrangement, Insert → Break).
  // makeSub draws one (the text's context menu uses it too: Format ▸, Insert ▸); submenu adds it to the menubar's.
  const subs = [];
  const makeSub = (label, items, iconName, extra = {}) => {
    const item = el('button', { type: 'button', role: 'menuitem', 'aria-haspopup': 'menu', 'aria-expanded': 'false', class: 'di-has-sub', ...extra },
      [iconName && mark(iconName), el('span', { text: label }), el('span', { class: 'di-key', 'aria-hidden': 'true', text: '▸' })].filter(Boolean));
    const menu = el('div', { class: 'di-menu di-submenu', role: 'menu', 'aria-label': label, hidden: true }, items);
    return { item, menu, items, wrap: el('div', { class: 'di-subwrap' }, [item, menu]) };
  };
  const submenu = (label, items, iconName) => { const sub = makeSub(label, items, iconName); subs.push(sub); return sub.wrap; };
  // Arrangement: the ways to lay out the panes, one chosen.
  const arrangeSub = layoutItems.length > 1 && submenu('Arrangement', [...layoutItems, sep(), layoutToggleItem].filter(Boolean));
  // Access (access.js; data contract, "Access conditions"): the app declares its conditions and their values
  // (`access`), read once, here. The preview control ("Previewing: Public · Web page ▾") chooses one value per
  // condition, the copy the preview shows: a view, never saved. Print, Pages, export, counts, Find's "This copy", and
  // Tools → Check anonymity… follow it; the writer's own tools (the text, Versions, Who wrote what,
  // comments, Export → Markdown) keep the exact source. Insert → Access… offers only the app's `forms`.
  // With `documentValues: true`, a document may add values to the app's conditions in its front matter
  // (`access: { audience: [bob] }`): ACCESS and CAT are then the app's declaration with them (syncAccess).
  const ACCESS_APP = o.access && typeof o.access === 'object' ? o.access : null;
  const DOC_VALUES = ACCESS_APP?.documentValues === true;
  let ACCESS = ACCESS_APP, CAT = accessCatalog(ACCESS), accessFm = null;
  const ACCESS_ON = CAT.declared;
  // The bar's values: each condition's declared default, or its first value.
  const view = {};
  for (const c of CAT.conditions.values()) view[c.id] = c.default?.[0] || [...c.values.keys()][0];
  const viewContext = () => Object.fromEntries(Object.entries(view).map(([k, v]) => [k, [v]]));
  const viewConceal = () => (ACCESS_ON ? concealFor(viewContext(), CAT) : new Set());
  const viewKey = () => JSON.stringify(view);
  const viewLabel = () => [...CAT.conditions.values()].map(c => `${c.label}: ${c.values.get(view[c.id])?.label || view[c.id]}`).join(' · ');
  // The values alone, as the control's button shows them: "Reviewer · Web page".
  const viewValues = () => [...CAT.conditions.values()].map(c => { const v = c.values.get(view[c.id]); return `${v?.label || view[c.id]}${v?.document ? ' (this document)' : ''}`; }).join(' · ');
  // The document's own values, read again when its front matter changes: true when they did.
  function syncAccess() {
    if (!DOC_VALUES) return false;
    let fm;
    try { fm = fields ? frontMatter : splitFrontMatter(source.value).frontMatter; } catch { return false; }   // still being built
    if (fm === accessFm) return false;
    accessFm = fm;
    ACCESS = withDocumentValues(ACCESS_APP, fm);
    CAT = accessCatalog(ACCESS);
    // A value the document no longer adds: back to the condition's default.
    for (const c of CAT.conditions.values()) if (!c.values.has(view[c.id])) view[c.id] = c.default?.[0] || [...c.values.keys()][0];
    drawAccessPicks();
    return true;
  }
  // The commands (commands.js): each Format and Insert command is defined once, and the Format and Insert menus, the
  // two rows of buttons, and the context menu's Format ▸ and Insert ▸ are all drawn from its one layout, so their order
  // and groups can't drift apart. What this editor offers: the blocks the page loaded, math, and the host's `insert`.
  const REG = createCommandRegistry({ fallback: id => COMMANDS[id]?.() });
  const NEEDS = { math: !!o.math?.katex, figure: !!figure, cite: !!cite, comments: COMMENTS_ON, pages: PAGE_VIEW.offer.includes('pages'),
    tidy: !!o.tidy?.codemirror, arrangement: layoutItems.length > 1, pageViews: PAGE_VIEW.offer.length > 1, annotated: PAGE_VIEW.offer.length > 1 && PAGE_VIEW.offer.includes('annotated'), pageSettings: PAGE_VIEW.offer.includes('pages') && resolveFileMenu(o).settings === true, palette: !COMMENT_ONLY,
    access: ACCESS_ON && !(CAT.forms && !CAT.forms.has('block') && !CAT.forms.has('inline')) };
  const offers = id => { const d = REG.get(id); return !!d && !INSERT_OFF.has(id) && (!d.needs || NEEDS[d.needs]); };
  const menuItems = {};
  // A family's menu (View, Format, Insert): its groups, a separator between them; a submenu where the layout has one
  // (Insert → Break: page, column, section, and stop-wrapping breaks, each its own line). `drawn`: entries the editor
  // draws itself, by id (View → Arrangement ▸ and Layout ▸, which list what the host offers).
  const kindOf = d => (d.radio ? 'menuitemradio' : d.check ? 'menuitemcheckbox' : 'menuitem');
  const menuFrom = (name, drawn = {}) => layoutFor(name, 'menu', { has: offers, extra: REG.extra() }).flatMap((g, k) => [k && sep(),
    ...g.items.map(it => (drawn[it.id] ? drawn[it.id]
      : it.submenu ? submenu(it.label, it.submenu.map(id => (menuItems[id] = mi(id, REG.get(id).label, { key: REG.get(id).key, kind: kindOf(REG.get(id)) }))), it.icon)
        : (menuItems[it.id] = mi(it.id, REG.get(it.id).label, { key: REG.get(it.id).key, kind: kindOf(REG.get(it.id)) }))))]).filter(Boolean);
  const formatMenu = menuFrom('format'), insertMenu = menuFrom('insert');
  // View, from the view family (commands.js) as Format and Insert are, so the View menu and the view row can't drift
  // apart: Arrangement ▸ and Layout ▸ (drawn here, from what the host offers), Zoom ▸, Focus mode, Tidy, Grammarly,
  // the comments' two settings, Plain, Proofread, the command palette, Show toolbar, and Customize toolbar….
  const viewSub = viewItems.length > 1 && submenu('Layout', viewItems);
  const viewMenu = menuFrom('view', { arrangement: arrangeSub, 'page-layout': viewSub });
  const tidyItem = menuItems.tidy || null, toolbarItem = menuItems.toolbar;
  // Only shown once the Grammarly extension is seen in this browser (it marks the page): no setting for what isn't there.
  const grammarlyItem = menuItems.grammarly;
  grammarlyItem.hidden = true;
  // Comments in view (Randal, 26 Dec 2026): resolved threads hidden unless asked for, and a way to read the preview
  // without any highlights. Both remembered for the session.
  const showResolvedItem = menuItems['show-resolved'] || null, previewCommentsItem = menuItems['preview-comments'] || null;
  // Edit the block at the cursor: for the text as written; with Tidy on, a chip is clicked instead, so it hides.
  const editItem = menuItems.edit || null;
  // File, decided by the host (the `file` option; file-menu.js): an item turned off is absent, not grayed.
  const FILE = resolveFileMenu(o);
  // The close flow (close.js; the `file` option's `close`, `context`, `doneLabel`, and `discard`): with `close`, the
  // head's primary button is Done (save, then the host's close), Save is secondary, and Discard changes… goes back to
  // the opening text. Without it, nothing here changes: Save alone, as before.
  const CLOSE = resolveClose(o);
  for (const p of CLOSE.problems) console.warn('draft.inator: ' + p);
  // A host's own places to import from (the `import` option: Google Docs…, with its own sign-in), after Import a file.
  const IMPORT_SOURCES = FILE.importSources;
  // Versions (versions.js): off unless the host passes `versions` (its own store, or options for this browser's).
  const VERS = resolveVersions(o);
  const vstore = !VERS.on ? null : VERS.store || createBrowserVersions(VERS.browser);
  // Whether the editor writes versions: not with read-only history (versions: { store, readOnly: true }), where the
  // panels read the host's history and every version is the host's own.
  const WRITES = VERS.on && !VERS.readOnly;
  const panelStore = VERS.readOnly ? readOnlyStore(vstore) : vstore;   // what the Versions, Compare, and Who panels see
  const versionsKey = !VERS.on ? null : VERS.browser?.key || VERS.key || null;
  // Two tabs of one document (the storageKey, else the versions key): each tab keeps its own recovery copy, under its
  // own id, and the first time another tab of the document is heard, the writer is told once (versions-extras.js).
  const docName = o.storageKey || versionsKey;
  let thisTab = docName ? tabId() : null;
  // With access conditions, Markdown is the exact source (every passage); HTML and PDF are the preview control's copy.
  const EXPORT_LABELS = { markdown: ACCESS_ON ? 'Markdown, the exact source (.md)' : 'Markdown (.md)', html: 'HTML (.html)', pdf: 'PDF (by printing)…' };
  // Revert (revert.js): File → Revert to last save, and Revert to a named version ▸, whose items are drawn from the
  // store's named versions (refreshRevert, below); a host function is one item, Revert…, called instead.
  const revertItem = FILE.revert && mi('revert', FILE.revert === true ? 'Revert to last save' : 'Revert…', { extra: FILE.revert === true ? { disabled: true } : {} });
  const revertNamedItems = [];
  const revertNamed = FILE.revert === true ? makeSub('Revert to a named version', revertNamedItems, null, { disabled: true }) : null;
  if (revertNamed) subs.push(revertNamed);
  const exportSub = FILE.export.length && submenu('Export', FILE.export.map(x => mi('export-' + x, EXPORT_LABELS[x])), 'export');
  // Tools, decided by the host (the `tools` option; tools-menu.js): Count…, then the host's own items.
  const TOOLS = resolveToolsMenu(o);
  for (const p of TOOLS.problems) console.warn('draft.inator: ' + p);
  // Edit, decided by the host like File (the `edit` option; edit-menu.js). Paste only where the browser lets a menu
  // read the clipboard (⌘V works everywhere). The keys shown are the text pane's own, except ⌘F, which opens Find.
  const EDIT = resolveEditMenu(o, FILE);
  const canPaste = typeof EDIT.paste === 'function' || (EDIT.paste && typeof globalThis.navigator?.clipboard?.readText === 'function');
  // Check cues…, where the Cite block is loaded; its label carries the count of suggestions (checkCues).
  const cuesItem = TOOLS.cues && cite ? mi('check-cues', 'Check cues…') : null;
  // Access summary… and Check anonymity…, grayed out while the page has nothing for them (refreshReveals).
  const summaryItem = ACCESS_ON && mi('access-summary', 'Access summary…');
  // Check anonymity… works with no access conditions too, when the app gives names and topics to keep private (`sensitive`).
  const SENSITIVE_ON = Array.isArray(o.sensitive) || typeof o.sensitive === 'function';
  const revealsItem = (ACCESS_ON || SENSITIVE_ON) && mi('reveals', 'Check anonymity…');
  // File → Discard changes…: dimmed, like the head's, until something differs from the text as it was opened.
  const discardItem = CLOSE.discard ? mi('discard', REG.get('discard').label, { extra: { disabled: true } }) : null;
  // File → Print with comments…: the drawn pages with their notes, so only where the editor prints those itself.
  const printNotesItem = COMMENTS_ON && FILE.print === true && FILE.printOptions?.pages !== false && typeof FILE.printOptions?.render !== 'function' ? mi('print-comments', 'Print with comments…', { extra: { hidden: true } }) : null;
  // File → Print across sheets…: shown where a page is larger than the locale's everyday paper (tiles.js).
  const printTilesItem = FILE.print === true && FILE.printOptions?.pages !== false && typeof FILE.printOptions?.render !== 'function' ? mi('print-tiles', 'Print across sheets…', { extra: { hidden: true } }) : null;
  const MENUS = [
    ['File', [FILE.new && mi('file-new', 'New'), FILE.open && mi('file-open', 'Open…'),
      FILE.importFile && mi('open', 'Import a file…'), ...IMPORT_SOURCES.map((x, i) => mi('import-source-' + i, x.label)),
      FILE.importCitations && mi('import', 'Import citations…', { extra: { disabled: FILE.importCitations === 'disabled' } }), sep(),
      FILE.save && mi('save', REG.get('save').label, { key: REG.get('save').key }), FILE.saveVersion && mi('save-version', 'Save a named version…'),
      revertItem, revertNamed?.wrap, FILE.versions && mi('versions', 'Versions…'), o.reset && mi('reset', 'Start again from the sample'), sep(),
      // Done and Discard changes… (close.js), with the host's `file.close`: their labels and key from the registry.
      CLOSE.on && mi('done', CLOSE.doneLabel, { key: REG.get('done').key }), discardItem, sep(),
      ...FILE.more.map((x, i) => (x.items ? submenu(x.label, x.items.map((y, j) => mi(`more-${i}-${j}`, y.label))) : mi('more-' + i, x.label))), sep(),
      FILE.settings && mi('settings', 'Document settings…'), sep(),
      exportSub, ACCESS_ON && mi('access-copy', 'Download this copy (.md)'), FILE.print && mi('print', 'Print…', { key: 'P' }), printTilesItem, printNotesItem]],
    ['Edit', [EDIT.undo && mi('undo', 'Undo', { key: 'Z' }), EDIT.redo && mi('redo', 'Redo', { key: 'Shift+Z' }), sep(),
      EDIT.cut && mi('cut', 'Cut', { key: 'X' }), EDIT.copy && mi('copy', 'Copy', { key: 'C' }), canPaste && mi('paste', 'Paste', { key: 'V' }),
      EDIT.selectAll && mi('select-all', 'Select all', { key: 'A' }), sep(),
      EDIT.find && mi('find', 'Find…', { key: typeof EDIT.find === 'function' ? null : 'F' }), EDIT.findInVersions && mi('find-versions', 'Find in versions…')]],
    ['View', viewMenu],
    ['Format', formatMenu],
    ['Insert', insertMenu],
    ['Tools', [TOOLS.count && mi('count', 'Count…'), COMMENTS_ON && mi('comments', 'Comments…'), sep(),
      (VERS.on || typeof TOOLS.compare === 'function') && TOOLS.compare && mi('compare-versions', 'Compare versions…'),
      (VERS.on || typeof TOOLS.authorship === 'function') && TOOLS.authorship && mi('who-wrote-what', 'Who wrote what'), sep(),
      cuesItem, summaryItem, revealsItem, sep(),
      ...TOOLS.items.map(t => mi('tool-' + t.id, t.label))]]
  ].map(([name, list]) => [name, COMMENT_ONLY && name === 'Insert' ? list.filter(x => x && ['comment', 'suggest'].includes(x.dataset?.cmd)) : list])
    .filter(([name]) => !(COMMENT_ONLY && name === 'Format'))
    .map(([name, list]) => [name, tidySeparators(list.filter(Boolean).filter(x => !INSERT_OFF.has(x.dataset?.cmd)))]).filter(([, list]) => list.length)
    .sort(([a], [b]) => MENUBAR_ORDER.indexOf(a) - MENUBAR_ORDER.indexOf(b));
  const menubar = el('div', { class: 'di-menubar', role: 'menubar', 'aria-label': 'Editor' });
  const makeMenu = (name, list, first) => {
    const button = el('button', { type: 'button', class: 'di-menu-button', role: 'menuitem', 'aria-haspopup': 'menu', 'aria-expanded': 'false', tabindex: first ? '0' : '-1', text: name });
    const panel = el('div', { class: 'di-menu', role: 'menu', 'aria-label': name, hidden: true }, list);
    return { name, button, panel, wrap: el('div', { class: 'di-view' }, [button, panel]) };
  };
  const menus = MENUS.map(([name, list], k) => makeMenu(name, list, !k));
  menubar.append(...menus.map(m => m.wrap));
  // `head: 'menus'`: a host that already shows the title has no strip of its own here; the head's buttons go at the right
  // of the menus, the same ones with the same states. `title` is still kept up to date, for what reads it.
  const HEAD_IN_MENUS = o.head === 'menus';
  if (o.head != null && !['bar', 'menus'].includes(o.head)) console.warn(`draft.inator: \`head\` is 'bar' or 'menus', not ${JSON.stringify(o.head)}; 'bar' is used.`);
  const head = el('div', { class: 'di-head' + (HEAD_IN_MENUS ? ' di-head-in-menus' : '') }, HEAD_IN_MENUS ? [] : [
    el('span', { class: 'di-label', text: o.label }), title, el('span', { class: 'di-spacer' })
  ]);
  // Reset (a host's "start again", such as the demo's sample) is in the File menu, not the head: the head keeps Save.
  const resetButton = null;
  // The older `done` option: a quiet Done that hands the text over without saving. `file.close` replaces it.
  const doneButton = o.done && !CLOSE.on && el('button', { type: 'button', class: 'di-quiet', text: 'Done' });
  if (o.done && CLOSE.on) console.warn('draft.inator: both `done` and `file.close` were given; `file.close` is used.');
  // The head's Save follows File → Save: a host with its own Save (covering its fields too) passes file: { save: false },
  // and gets neither the button nor the menu item nor ⌘S; it can call editor.saveVersion() after its own save.
  // With `file.close`, Save is secondary (the plain button look) and Done is the primary one, last in the head.
  const headTitle = id => `${REG.get(id).title}${REG.get(id).key ? ` (${keyName(REG.get(id).key)})` : ''}`;
  const headButton = (id, cls, text = REG.get(id).label) => el('button', { type: 'button', class: cls, 'data-cmd': id, text, title: headTitle(id) });
  const saveTitle = headTitle('save'), discardTitle = headTitle('discard');
  const saveButton = FILE.save && (CLOSE.on ? headButton('save', 'di-quiet di-save') : el('button', { type: 'button', class: 'di-primary', text: 'Save' }));
  const closeDone = CLOSE.on && headButton('done', 'di-primary di-close-done', CLOSE.doneLabel);
  if (closeDone && CLOSE.doneLabel !== REG.get('done').label) closeDone.title = `${CLOSE.doneLabel}: ${REG.get('done').title.toLowerCase()} (${keyName('Enter')})`;
  // Discard changes…: a quiet button (Revert's look), dimmed until there is something to discard (updateCloseStates).
  const discardButton2 = (CLOSE.discard && headButton('discard', 'di-quiet di-discard')) || null;
  // In a dialog, a Close (×) at the end of the head, as Escape: it asks first when there are unsaved changes.
  const closeX = (CLOSE.on && CLOSE.context === 'dialog' && el('button', { type: 'button', class: 'di-subtle di-close-x', 'aria-label': 'Close', title: 'Close (Esc)', text: '×' })) || null;
  // Revert, beside Save and quieter than it: back to the last saved version, asked first (File → Revert to last save).
  // Dimmed (aria-disabled, so it can still be reached and says why) when there is nothing to go back to.
  const revertButton = FILE.revert && el('button', { type: 'button', class: 'di-quiet di-revert', text: 'Revert',
    ...(FILE.revert === true ? { 'aria-disabled': 'true', title: 'Nothing saved yet to go back to' } : { title: 'Go back to a saved version' }) });
  // A failed save, said by the buttons where the person is looking (and in the status line): why, that the text is
  // kept, and that they can try again. role=alert, so it is spoken as it appears; empty (and not shown) otherwise, and
  // emptied by the next save that works.
  const saveError = (saveButton || closeDone) ? el('p', { class: 'di-save-error', role: 'alert' }) : null;
  head.append(...[resetButton, doneButton, revertButton, discardButton2, saveButton, closeDone, closeX, !HEAD_IN_MENUS && saveError].filter(Boolean));
  if (HEAD_IN_MENUS) head.hidden = !head.childElementCount;
  // A press in the head never takes the focus out of the text: after Save, or a click on the head's empty part, the
  // writer goes on typing. (It went to the button, to nobody, or to the host's dialog, which drew a ring round the whole
  // editor while typing went nowhere: Randal, 30 Dec 2026, Safari.) Tab still reaches every button.
  head.addEventListener('mousedown', e => { if (e.button === 0 && !e.target.closest('.di-save-error')) e.preventDefault(); });
  // What Revert can go back to (refreshRevert), and the texts of those versions, read once (a version's text never changes).
  const revertCache = { targets: { last: null, named: [], more: false }, texts: new Map() };
  let revertSeq = 0, revertTimer = null, reverting = false;

  // The rows of buttons, drawn from the same layout as the menus (commands.js): the view, format, and insert rows, in
  // the menubar's order, each in groups with a divider between them. The tooltip (title) may say more; the spoken name is the visible text,
  // starting with what a glyph button shows (WCAG 2.5.3, Label in Name: "x², Superscript"; glyphName). A hint goes in
  // the tooltip only, never in the name. A writer may choose which buttons each row shows, and the rows' order (View →
  // Customize toolbar…), kept per person (createToolbarStore: the host's `toolbarStore`, or this browser's storage).
  const tb = (cmd, text, label, extra = {}) => el('button', { type: 'button', 'data-cmd': cmd, title: label, ...extra }, typeof text === 'string' ? [document.createTextNode(text)] : text);
  // A button's face: its letters (B, x²) or its icon; a host's command with neither shows its name.
  const face = id => { const d = REG.get(id); if (d.host) return hostIcon(d.host, false); return d.glyph ? el('span', { class: 'di-glyph', text: d.glyph }) : ICONS[id] ? icon(id) : null; };
  const editButton = tb('edit', [icon('edit'), el('span', { class: 'di-tb-label', text: 'Edit' })], buttonText(REG.get('edit'), keyName).tooltip, { disabled: true });
  // Align: one menu button (commands.js `menuButton`), showing the side of the paragraph at the cursor; it opens the
  // choice of Left, Center, Right, and No alignment (openAlignMenu). Drawn once, and kept when the rows are redrawn.
  const alignButton = el('button', { type: 'button', class: 'di-align-button', 'data-cmd': 'align', 'aria-haspopup': 'menu', 'aria-expanded': 'false',
    'aria-label': 'Align', title: REG.get('align').title }, [icon('align'), el('span', { class: 'di-tb-caret', 'aria-hidden': 'true', text: '▾' })]);
  alignButton.addEventListener('keydown', e => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault(); openAlignMenu({ button: alignButton, last: e.key === 'ArrowUp' });
  });
  // The view row's two menu buttons (commands.js `menuButton`), drawn once like Align and kept when the rows are
  // redrawn: Zoom, showing the size of the pane it acts on (openZoomMenu), and Arrangement (openArrangeMenu).
  const menuButton = (id, faceEls) => {
    const b = el('button', { type: 'button', class: 'di-menu-tb di-' + id + '-button', 'data-cmd': id, 'aria-haspopup': 'menu', 'aria-expanded': 'false',
      'aria-label': REG.get(id).label, title: REG.get(id).title }, [...faceEls, el('span', { class: 'di-tb-caret', 'aria-hidden': 'true', text: '▾' })]);
    b.addEventListener('keydown', e => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      e.preventDefault(); COMMANDS[id]({ last: e.key === 'ArrowUp', button: b });
    });
    return b;
  };
  // Zoom, once for each pane, over the pane it changes: the text's in the view row, the preview's in the preview's bar.
  const zoomButtons = Object.fromEntries(['text', 'preview'].map(pane => [pane, menuButton('zoom', [icon('zoom'), el('span', { class: 'di-tb-label di-zoom-pct', text: '100%' })])]));
  const arrangeButton = menuButton('arrangement', [icon('arrangement')]);
  // A toggle (commands.js `toggle`: Focus mode, Tidy, Pages, the comments' settings) shows its state as pressed
  // (aria-pressed), kept here so a redrawn row shows it too; its menu item is checked the same (showPressed).
  const pressedNow = {};
  function showPressed(id, on) {
    pressedNow[id] = !!on;
    menuItems[id]?.setAttribute('aria-checked', String(!!on));
    for (const bar of [editBar, previewTools]) for (const b of bar.querySelectorAll(`[data-cmd="${id}"]`)) b.setAttribute('aria-pressed', String(!!on));
  }
  const rowButton = (id, pane = 'text') => {
    if (id === 'edit') return editButton;
    if (id === 'align') return alignButton;
    if (id === 'zoom') return zoomButtons[pane];
    if (id === 'arrangement') return arrangeButton;
    const d = REG.get(id), f = face(id);
    // A host's button (toolbar.js): its own tooltip, and its key shown only (the host binds it).
    if (d.host) return tb(id, [f, (d.show || !f) && el('span', { class: 'di-tb-label', text: d.label })].filter(Boolean),
      d.host.title || d.label + (d.hostKey ? ` (${d.hostKey})` : ''), { 'aria-label': d.label, 'data-host': d.host.id, disabled: !REG.isEnabled(id) });
    const t = buttonText(d, keyName);
    return tb(id, [f, (d.show || !f) && el('span', { class: 'di-tb-label', text: t.label })].filter(Boolean), t.tooltip,
      { 'aria-label': t.name, ...(d.className && { class: d.className }), ...(d.toggle && { 'aria-pressed': String(!!pressedNow[id]) }) });
  };
  const formatRow = el('div', { class: 'di-toolbar di-row-format', role: 'toolbar', 'aria-label': 'Formatting' });
  const insertRow = el('div', { class: 'di-toolbar di-row-insert di-blocks', role: 'toolbar', 'aria-label': 'Insert' });
  const viewRow = el('div', { class: 'di-toolbar di-row-view', role: 'toolbar', 'aria-label': 'View' });
  const ROW_ELS = { format: formatRow, insert: insertRow, view: viewRow };
  // The host may leave a row out altogether (`toolbarRows: { view: false }`): not drawn, and not in Customize….
  const ROW_ON = row => !(o.toolbarRows && typeof o.toolbarRows === 'object' && o.toolbarRows[row] === false);
  const SHOWN_ROWS = ROWS.filter(ROW_ON);
  let userToolbar = null;   // the writer's own layout (normalizeToolbarLayout), or null: the default
  const toolbarStore = createToolbarStore(o.toolbarStore);
  // Opening a file and importing citations are in File only: things done now and then, not shortcuts. Each row sits
  // in a frame (di-row) that clips the divider of a group starting a line, so a row wraps at its dividers when narrow.
  const ROW_FRAMES = Object.fromEntries(SHOWN_ROWS.map(row => [row, el('div', { class: 'di-row', 'data-row': row }, [ROW_ELS[row]])]));
  // The menus go over both panes, as they concern both; the rows of buttons over the text alone; and the preview has a
  // bar of its own (Randal, 31 Dec 2026: one toolbar across both "implies it applies to both. It doesn't"). A bar
  // shows only with its pane.
  const toolbar = el('div', { class: 'di-toolbars' }, [HEAD_IN_MENUS ? el('div', { class: 'di-menu-row' }, [menubar, head, saveError].filter(Boolean)) : menubar]);
  const editBar = el('div', { class: 'di-toolbars di-edit-bar', hidden: !SHOWN_ROWS.length || COMMENT_ONLY });
  // The view row's buttons that act on the preview alone (commands.js, `preview`) are drawn in the preview's bar, with
  // a Zoom of its own. They are the same layout: Customize toolbar…, `toolbarRows`, and Show toolbar rule them there too.
  const previewRow = el('div', { class: 'di-toolbar di-row-preview', role: 'toolbar', 'aria-label': 'Preview' });
  const previewTools = el('div', { class: 'di-row di-preview-tools' }, [previewRow]);
  // The rows in the menubar's order (view, format, insert: commands.js ROWS), or the writer's own (rowOrder).
  function drawRows() {
    // With the preview alone, the way back (Arrangement) is in the preview's bar.
    const overPreview = id => !!REG.get(id).preview || (id === 'arrangement' && root.dataset.layout === 'preview');
    const group = (g, items, pane) => el('div', { class: 'di-group', 'data-group': g.group }, items.map(it => rowButton(it.id, pane)));
    previewRow.replaceChildren();
    for (const row of SHOWN_ROWS) {
      const groups = rowLayout(row, userToolbar, { has: offers, extra: REG.extra() });
      ROW_ELS[row].replaceChildren(...groups.map(g => [g, g.items.filter(it => !overPreview(it.id))]).filter(([, items]) => items.length).map(([g, items]) => group(g, items, 'text')));
      if (row === 'view') previewRow.append(...groups.map(g => [g, g.items.filter(it => it.id === 'zoom' || overPreview(it.id))]).filter(([, items]) => items.length).map(([g, items]) => group(g, items, 'preview')));
    }
    const order = rowOrder(userToolbar).filter(row => ROW_FRAMES[row]);
    if (order.some((row, i) => editBar.children[i] !== ROW_FRAMES[row])) editBar.append(...order.map(row => ROW_FRAMES[row]));
  }
  drawRows();
  // Comment-only (mode: 'comment'): the formatting and insert buttons go; the text is read only (set once the text
  // pane exists, below); Insert keeps Comment… alone.
  if (COMMENT_ONLY) { formatRow.hidden = true; insertRow.hidden = true; viewRow.hidden = true; root.classList.add('di-comment-only'); }
  // The limit meter (limits.js): a thin bar between the menus and the text, shown only when the document has a limit
  // (words, characters, paragraphs, or pages, from any layer of its settings), and not at all with `meter: false`.
  // It shows the limit closest to full, as a bar and a small percent; hovering or focusing it shows every limit, in
  // words (its tooltip, also its aria-valuetext); clicking it, or Enter, opens Tools → Count…. Updated with the status
  // line's count, when the preview is drawn (renderSoon), so it costs typing nothing more.
  const meterId = 'di-meter-' + Math.random().toString(36).slice(2, 8);
  const meterFill = el('span', { class: 'di-meter-fill' });
  const meterLabel = el('span', { class: 'di-meter-label', 'aria-hidden': 'true' });
  const meterTip = el('span', { class: 'di-meter-tip', role: 'tooltip', id: meterId + '-tip' });
  const meter = o.meter !== false && el('div', { class: 'di-meter', role: 'meter', tabindex: '0', 'aria-label': 'Limit', 'aria-valuemin': '0',
    'aria-valuemax': '100', 'aria-describedby': meterTip.id, hidden: true },
  [el('span', { class: 'di-meter-track', 'aria-hidden': 'true' }, [meterFill]), meterLabel, meterTip]);
  // The text pane: a plain text box, or, when the site gives CodeMirror (o.tidy.codemirror), Tidy view: the same text
  // with citations, figures, and math shown as chips you click to edit (tidy.js). Either way the text is the article.
  const tidyChips = text => (COMMENT_ONLY ? [] : chipsIn(text)).concat(commentChips(text)).sort((a, b) => a.from - b.from).filter((c, i, all) => i === 0 || c.from >= all[i - 1].to);
  // Its accessible name: the host's `textLabel` ("Notes"), else what it is in an article editor (issue #202). The same
  // name in the text box and in Tidy view, which keeps it when Tidy is turned off and on; apart from the badge (`label`).
  const TEXT_LABEL = textLabel(o.textLabel);
  const source = o.tidy?.codemirror
    ? tidySource(o.tidy.codemirror, { label: TEXT_LABEL, chips: tidyChips, open: at => openChip(at),
      announce: msg => announce(msg), tidy: store.get('tidy') !== '0', marks: (text, tidyOn) => tidyOn ? commentMarksIn(text) : [...(commentMarksIn(text) || []), ...typographicMarks(text)], spellcheck: o.spellcheck !== false,
      // Typed inside an inline access passage's wording (shown as text, #203): a quote mark or backslash is escaped, so
      // the wording reads back as typed and never ends early.
      typed: (text, from, to, t) => (hasAccess(text) && findAccess(text, ACCESS).items.some(it => it.kind === 'inline' && !it.bad
        && it.options.some(op => op.quoted && from >= op.valueStart && to <= op.valueEnd)) ? t.replace(/["\\]/g, '\\$&') : null) })
    : el('textarea', { class: 'di-source', spellcheck: o.spellcheck === false ? 'false' : 'true', 'aria-label': TEXT_LABEL });
  // Spelling (the spellcheck option, editor.setSpellcheck): the browser's spelling marks, and on phones autocorrect and
  // autocapitalize, on or off together, in the text box and in Tidy view alike.
  let spelling = o.spellcheck !== false;
  function setSpellcheck(on) {
    spelling = !!on;
    if (source.tidy) { source.setSpellcheck(spelling); return; }
    source.setAttribute('spellcheck', String(spelling));
    for (const a of ['autocorrect', 'autocapitalize']) { if (spelling) source.removeAttribute(a); else source.setAttribute(a, 'off'); }
  }
  if (!spelling) setSpellcheck(false);
  const sourceBox = source.element || source;
  if (COMMENT_ONLY) { if (source.tidy) source.setReadOnly?.(true); else source.readOnly = true; sourceBox.setAttribute('aria-description', 'Read only: select words, then Insert → Comment… (' + (MAC ? '⌘⌥M' : 'Ctrl+Alt+M') + ').'); }
  const sourceFocused = () => (source.tidy ? source.focused : document.activeElement === source);
  // The text pane's focus ring (di-ring) only when the keyboard brought focus there: Tab, Enter on a menu item, Escape
  // from a dialog. After a click, or a menu item chosen with the mouse (Start again, a dialog's Close), focus still goes
  // to the text, but without the ring: a text box matches :focus-visible on every focus, so it flashed on and then off
  // again when the next menu took focus (Randal, 24 Dec 2026: "briefly highlights the editor window").
  let keyed = false;
  listen(document, 'keydown', () => { keyed = true; }, true);
  listen(document, 'pointerdown', () => { keyed = false; }, true);
  listen(document, 'mousedown', () => { keyed = false; }, true);
  // Two ways it stayed on, or came back, without the keyboard (Randal, 26 Dec 2026, Safari, Tidy view: a thick blue
  // border round the whole pane). A click in the text while the ring was on left it on, since focus was already there
  // and no focusin came: a pointer pressed in the text now takes it off. And a key pressed to leave the window (⌘Tab,
  // ⌘⇧4 for a screenshot) counted when the browser gave focus back to the text on return: leaving the window forgets it.
  listen(window, 'blur', () => { keyed = false; });
  sourceBox.addEventListener('pointerdown', () => sourceBox.classList.remove('di-ring'));
  sourceBox.addEventListener('focusin', () => sourceBox.classList.toggle('di-ring', keyed));
  sourceBox.addEventListener('focusout', e => { if (!e.relatedTarget || !sourceBox.contains(e.relatedTarget)) sourceBox.classList.remove('di-ring'); });
  // A dialog's select gets the same treatment (editor.css: its ring only with di-ring). Safari and Chromium both match
  // :focus-visible when a select is clicked, so a click drew a thick ring outside its border while the browser's own
  // menu opened over it: the select looked doubled (Randal, 25 Dec 2026). The ring now comes only from the keyboard:
  // Tab to it, or a key pressed in it (not Escape, which only closes its menu).
  // A dialog's buttons too: a dialog opened with the mouse puts focus on one by script (Revert's Cancel), and Safari
  // matches :focus-visible on any focus by script when nothing had focus (it never focuses a clicked button), so a thick
  // ring stood a gap outside the button's border, doubled, where no ring should be (Randal, 26 Dec 2026).
  // And a dialog's radios and checkboxes (Randal, 26 Dec 2026: a square ring round a round radio after a click): the
  // ring, round for a radio, only from the keyboard (editor.css).
  // The preview control's selects are the dialogs' selects (#203), so they take the same ring.
  const dialogControl = t => t instanceof Element && t.matches('.di-editor dialog.di-dialog :is(select, button, input[type=radio], input[type=checkbox]), .di-editor .di-access-panel select');
  listen(document, 'focusin', e => { if (dialogControl(e.target)) e.target.classList.toggle('di-ring', keyed); }, true);
  listen(document, 'pointerdown', e => { if (dialogControl(e.target)) e.target.classList.remove('di-ring'); }, true);
  listen(document, 'keydown', e => {
    if (dialogControl(e.target) && !['Escape', 'Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) e.target.classList.add('di-ring');
  }, true);
  const preview = el('article', { class: ['di-article', o.previewClass].filter(Boolean).join(' '), 'aria-label': 'Preview' });
  // The preview control (with the app's access conditions; Randal, 30 Dec 2026): one compact button in the preview's
  // bar, "Previewing: Public · Web page ▾", which opens a small panel with one labelled select per condition, in
  // the app's order and with its labels (a document's own values in a group of their own), then "Wording in this
  // copy" and the passages that can't be read. A view, never printed, never saved.
  const accessSelects = new Map();
  const accessRand = Math.random().toString(36).slice(2, 8);
  const accessToggleText = el('span', { class: 'di-access-toggle-text' });
  const accessToggle = el('button', { type: 'button', class: 'di-access-toggle', 'aria-expanded': 'false', 'aria-controls': `di-access-panel-${accessRand}` },
    [accessToggleText, el('span', { class: 'di-access-caret', 'aria-hidden': 'true', text: '▾' })]);
  // A status line only while a passage can't be read (said once, politely), under the button, panel open or not.
  const accessTrouble = el('p', { class: 'di-access-status', role: 'status', 'aria-live': 'polite', hidden: true });
  // Two disclosures in the panel (#197): the wording this copy reads, one terse line per passage (a click goes to it),
  // and the passages that can't be read, without the rewritings (which could quote the other wording). Each scrolls
  // on its own, and keyboard users can scroll it.
  const accessWordingList = el('ol', { class: 'di-access-list', tabindex: '0', 'aria-label': 'Wording in this copy' });
  const accessWordingSum = el('summary', { text: 'Wording in this copy' });
  const accessWording = el('details', { class: 'di-access-more di-access-wording', hidden: true }, [accessWordingSum, accessWordingList]);
  const accessProblemList = el('ol', { class: 'di-access-list', tabindex: '0', 'aria-label': 'Passages that can’t be read' });
  const accessProblemSum = el('summary', { text: 'Passages that can’t be read' });
  const accessProblemBox = el('details', { class: 'di-access-more di-access-problems', hidden: true }, [accessProblemSum, accessProblemList]);
  const accessPicks = el('div', { class: 'di-access-picks' });
  const accessPanel = el('div', { class: 'di-access-panel', id: `di-access-panel-${accessRand}`, role: 'group', 'aria-label': 'Which copy the preview shows', hidden: true },
    [accessPicks, accessWording, accessProblemBox]);
  // How many of the app's private names and topics are left in the page (`sensitive`).
  const privateMark = SENSITIVE_ON ? el('button', { type: 'button', class: 'di-private-mark', hidden: true }) : null;
  privateMark?.addEventListener('click', () => { openAccessPanel(false); openReveals(undefined, true); });
  // The marks beside it, seen without opening the panel: one for each condition with a copy that hides the writers
  // ("⚠ 12 to check"), and the private names and topics. Any other mark about the copies goes here too, as a button of
  // its own. Where the app has no access conditions, the private mark is in the preview's bar by itself.
  const accessMarks = el('div', { class: 'di-access-marks' }, ACCESS_ON && privateMark ? [privateMark] : []);
  const accessBar = ACCESS_ON ? el('div', { class: 'di-access-bar' }, [accessToggle, accessMarks, accessTrouble, accessPanel]) : null;
  const privateBar = privateMark && !accessBar ? el('div', { class: 'di-access-marks', hidden: true }, [privateMark]) : null;
  function drawAccessPicks() {
    if (!accessBar) return;
    accessSelects.clear();
    accessPicks.replaceChildren(...[...CAT.conditions.values()].map(c => {
      const id = `di-access-${c.id}-${accessRand}`;
      const opt = v => el('option', { value: v.id, text: v.label });
      const app = [...c.values.values()].filter(v => !v.document), mine = [...c.values.values()].filter(v => v.document);
      const sel = el('select', { id, 'data-condition': c.id }, [...app.map(opt), mine.length ? el('optgroup', { label: 'Added by this document' }, mine.map(opt)) : null].filter(Boolean));
      sel.value = view[c.id];
      sel.addEventListener('change', () => setView({ [c.id]: sel.value }));
      accessSelects.set(c.id, sel);
      return el('div', { class: 'di-access-pick' }, [el('label', { for: id, text: c.label }), sel]);
    }));
    // A condition's mark is kept when the choices are drawn again, so it neither blinks nor loses focus.
    const marks = [...accessMarks.querySelectorAll('.di-anon-mark')];
    for (const m of marks) if (!CAT.conditions.has(m.dataset.condition)) m.remove();
    for (const c of CAT.conditions.values()) {
      if (marks.some(m => m.dataset.condition === c.id)) continue;
      const mark = el('button', { type: 'button', class: 'di-anon-mark', 'data-condition': c.id, hidden: true });
      mark.addEventListener('click', () => { openAccessPanel(false); openReveals(mark.dataset.copy); });
      accessMarks.append(mark);
    }
  }
  function accessToggleLabel() {
    accessToggleText.textContent = `Previewing: ${viewValues()}`;
    accessToggle.setAttribute('aria-label', `Previewing the copy for ${viewLabel()}. Choose another copy`);
  }
  function openAccessPanel(open) {
    if (!accessBar || open === !accessPanel.hidden) return;
    if (open) markAnonymity();
    accessPanel.hidden = !open;
    if (open) placeAccessPanel();
    accessToggle.setAttribute('aria-expanded', String(open));
    accessBar.classList.toggle('di-access-open', open);
  }
  // The panel hangs below the bar, over the preview while it's open, and never past the editor's edge (which would cut
  // it off): above the bar where there is more room there, as with the preview under the text in a short window.
  function placeAccessPanel() {
    if (!accessBar || accessPanel.hidden) return;
    const bar = previewBar.getBoundingClientRect(), box = root.getBoundingClientRect();
    // Side by side the bar is as tall as the rows beside it, so the panel hangs from its button, not from the bar's foot.
    const from = root.dataset.layout === 'split' ? accessToggle.getBoundingClientRect().bottom : bar.bottom;
    const below = Math.min(box.bottom, window.innerHeight) - from - 10, above = bar.top - Math.max(box.top, 0) - 10;
    const up = below < 220 && above > below;
    accessPanel.classList.toggle('di-access-up', up);
    accessPanel.style.setProperty('--di-access-top', Math.round(from - bar.top) + 'px');
    accessPanel.style.setProperty('--di-access-room', Math.max(120, Math.floor(up ? above : below)) + 'px');
  }
  if (accessBar) {
    drawAccessPicks();
    listen(window, 'resize', placeAccessPanel);
    accessToggle.addEventListener('click', () => openAccessPanel(accessPanel.hidden));
    // Escape closes it, back on the button; a click elsewhere closes it too, the empty strip beside the button included.
    accessBar.addEventListener('keydown', e => { if (e.key === 'Escape' && !accessPanel.hidden) { e.preventDefault(); e.stopPropagation(); openAccessPanel(false); accessToggle.focus(); } });
    listen(document, 'pointerdown', e => { if (!accessPanel.hidden && !accessPanel.contains(e.target) && !accessToggle.contains(e.target)) openAccessPanel(false); }, true);
  }
  // Focusable by a click (not in the Tab order), so the zoom keys know the preview is the pane meant.
  const readPane = el('div', { class: 'di-pane di-read', tabindex: '-1' }, [preview]);
  // Setup guidance for the host, shown only where citations are on (shownBlocks) and not yet formatted (render).
  const note = el('p', { class: 'di-note', hidden: true, text: 'Citations here show each work\'s note. Give the editor the site\'s citation records (the citations option) to see them formatted, with endnotes.' });
  readPane.append(note);
  // Pages layout (paginate.js): the pages in a shadow root, so the print stylesheet styles them and nothing of the
  // editor's or the site's reaches them (adopted stylesheets: allowed under a strict CSP). A bar above says how many.
  const pagesCount = el('span', { class: 'di-pages-count', role: 'status', 'aria-live': 'polite' });
  const pagesBar = el('div', { class: 'di-pages-bar', hidden: true }, [pagesCount]);
  const pagesHost = el('div', { class: 'di-pages', hidden: true, role: 'region', 'aria-label': 'Pages' });
  const pagesRoot = pagesHost.attachShadow({ mode: 'open' });
  const sheetsEl = el('div', { class: 'di-sheets' + (FILE.settings === true ? ' di-editable' : ''), 'data-di-theme': 'light' });   // white paper, in a dark theme too: a box's fill is paper's
  const stageEl = el('div', { class: 'di-stage', 'data-di-theme': 'light', 'aria-hidden': 'true' });
  pagesRoot.append(sheetsEl, stageEl);
  readPane.append(pagesBar, pagesHost);
  // The preview's own bar, over its pane and outside it, so it never covers the page: the preview control and its marks,
  // then the preview's buttons. Gone with the preview, or with nothing in it.
  const previewBar = el('div', { class: 'di-preview-bar', role: 'group', 'aria-label': 'Preview controls' }, [accessBar, privateBar, previewTools].filter(Boolean));
  function showPreviewBar() {
    previewTools.hidden = COMMENT_ONLY || !previewRow.childElementCount || root.classList.contains('di-no-toolbar');
    previewBar.hidden = [...previewBar.children].every(x => x.hidden);
  }
  showPreviewBar();
  // Edit → Find… (⌘F): find and replace in the text, in a window you can move (find-dialog.js). Markers and
  // math are found but never broken by a replace; in Tidy view a match inside a chip says so.
  const findRanges = text => {
    const found = blocks(text), out = [];
    for (const b of found) out.push({ from: b.start, to: b.end, kind: b.kind, protect: true });
    for (const m of findMath(text, found.inCode)) out.push({ from: m.start, to: m.end, kind: m.kind === 'ref' ? 'ref' : 'math', protect: true });
    for (const p of findBreaks(text, found.inCode)) out.push({ from: p.start, to: p.end, kind: 'break', protect: true });
    for (const t of findTables(text)) {
      if (found.inCode(t.start)) continue;
      if (t.options) {   // a wrapped table's {table …} and {/table} lines are markers too
        const openEnd = text.indexOf('\n', t.start), closeStart = text.lastIndexOf('\n', t.end - 1) + 1;
        out.push({ from: t.start, to: openEnd < 0 ? t.end : openEnd, kind: 'table-marker', protect: true }, { from: closeStart, to: t.end, kind: 'table-marker', protect: true });
      }
      if (source.tidyOn) out.push({ from: t.start, to: t.end, kind: 'table' });
    }
    return out;
  };
  // With the editor's own Versions panel, the window also searches all versions ("All versions"; Edit → Find in versions…).
  const writePane = el('div', { class: 'di-pane di-write' }, [sourceBox]);
  const findBar = EDIT.find === true ? createFindDialog({ el, source, replace: (a, b, t) => replace(a, b, t), ranges: findRanges, tidyOn: () => !!source.tidyOn, announce: msg => announce(msg),
    preview, anchor: () => writePane.getBoundingClientRect(),
    // Search in: This copy, the preview control's (access.js), found in the text where it holds the same words.
    copy: ACCESS_ON ? () => resolveAccess(source.value, viewContext(), ACCESS) : null,
    versions: EDIT.findInVersions === true ? async (query, compiled) => { await openVersions({ focus: false }); versionsPanel?.findIn(query, compiled); } : null }) : null;
  // Each pane with its bar over it.
  const writeSide = el('div', { class: 'di-side di-side-write' }, [editBar, writePane]);
  const readSide = el('div', { class: 'di-side di-side-read' }, [previewBar, readPane]);
  const panes = el('div', { class: 'di-panes' }, [writeSide, readSide]);
  // Save a named version…, and Rename in the Versions panel: a small dialog for a name.
  const nTitle = el('h2', { text: 'Save a named version' }), nInput = el('input', { type: 'text', id: 'di-version-name-' + Math.random().toString(36).slice(2, 8), maxlength: '200', autocomplete: 'off' });
  const nHint = el('p', { class: 'di-hint', text: 'Such as “sent to Christopher” or “before the reviewers’ changes”. Pruning never removes a named version.' });
  const nError = el('p', { class: 'di-error', role: 'alert' });
  const nCancel = el('button', { type: 'button', class: 'di-quiet', text: 'Cancel' }), nSave = el('button', { type: 'submit', class: 'di-primary', text: 'Save' });
  const nForm = el('form', { method: 'dialog' }, [nTitle, el('label', { for: nInput.id, text: 'Name' }), nInput, nHint, nError, el('div', { class: 'di-actions' }, [nCancel, nSave])]);
  const nameDialog = VERS.on && el('dialog', { class: 'di-dialog di-name-dialog', 'aria-labelledby': '' }, [nForm]);
  if (nameDialog) { nTitle.id = nInput.id + '-t'; nameDialog.setAttribute('aria-labelledby', nTitle.id); }
  // Revert's confirm: the question, the note that nothing is lost, and Revert or Cancel (Cancel has the focus).
  const rQuestion = el('h2', { id: nInput.id + '-rq' }), rNote = el('p', { class: 'di-hint', id: nInput.id + '-rn' });
  const rCancel = el('button', { type: 'button', class: 'di-quiet', text: 'Cancel' }), rGo = el('button', { type: 'submit', class: 'di-primary', text: 'Revert' });
  const rForm = el('form', { method: 'dialog' }, [rQuestion, rNote, el('div', { class: 'di-actions' }, [rCancel, rGo])]);
  const revertDialog = FILE.revert === true && el('dialog', { class: 'di-dialog di-revert-dialog', 'aria-labelledby': rQuestion.id, 'aria-describedby': rNote.id }, [rForm]);
  // The close flow's confirm (close.js): Discard changes… ("Discard your changes?"), and Escape or Close with unsaved
  // changes in a dialog ("Close the editor? Your changes aren’t saved."). Its choices are drawn per question; the
  // safe one (Cancel, Keep editing) is first and has the focus.
  const cQuestion = el('h2', { id: nInput.id + '-cq' }), cNote = el('p', { id: nInput.id + '-cn' }), cRecover = el('p', { class: 'di-hint', id: nInput.id + '-cr' });
  const cActions = el('div', { class: 'di-actions' });
  const cForm = el('form', { method: 'dialog' }, [cQuestion, cNote, cRecover, cActions]);
  const closeDialog = CLOSE.on && el('dialog', { class: 'di-dialog di-close-dialog', 'aria-labelledby': cQuestion.id, 'aria-describedby': cNote.id + ' ' + cRecover.id }, [cForm]);
  const counts = el('span', { class: 'di-counts' }), saved = el('span', { class: 'di-saved' }), live = el('span', { class: 'di-sr', role: 'status', 'aria-live': 'polite' });
  // The status line's items (the host's `status` option; view-modes.js, resolveStatus): false hides it all but its
  // announcements; "Draft kept in this browser" is off by default where the host owns saving.
  const STATUS = resolveStatus(o.status, { hostSaves: hostOwnsSaving(o, resolveVersions(o)) });
  for (const p of STATUS.problems) console.warn('draft.inator: ' + p);
  // The zoom just chosen ("Text 120%"), for a moment.
  const zoomNote = el('span', { class: 'di-zoom-note', hidden: true });
  // On a narrow screen the line shows the word count; the rest on hover, or with this button (a tap, or the keyboard).
  const statusMore = el('button', { type: 'button', class: 'di-link-button di-status-more', 'aria-expanded': 'false', 'aria-label': 'More of the status line', text: '…' });
  // A small working sign: the preview catching up with a long article, or a file being brought in.
  const updating = el('span', { class: 'di-busy-note', hidden: true }, [el('span', { class: 'di-spinner', 'aria-hidden': 'true' }), document.createTextNode('Updating the preview…')]);
  // A setting that changes what you see is never silent: Grammarly on shows here (it's off by default).
  const grammarlyNote = el('span', { class: 'di-note-on', text: 'Grammarly on', hidden: true });
  // After a Save makes a version: Name it, in place (the proposal's "Version saved, 14:02 · Name it").
  const nameIt = el('button', { type: 'button', class: 'di-link-button', text: 'Name it', hidden: true });
  // "3 comments": opens the Comments list; hidden while there are none.
  const commentCount = el('button', { type: 'button', class: 'di-link-button di-comment-count-button', hidden: true });
  const status = el('div', { class: 'di-status' + (STATUS.on ? '' : ' di-status-off') }, [counts, statusMore, commentCount, updating, grammarlyNote, zoomNote, saved, nameIt, live]);
  for (const k of ['comments', 'grammarly']) if (!STATUS.items[k]) status.classList.add('di-status-no-' + k);
  statusMore.addEventListener('click', () => { const open = !status.classList.contains('di-status-open'); status.classList.toggle('di-status-open', open); statusMore.setAttribute('aria-expanded', String(open)); });
  if (typeof ResizeObserver === 'function') {
    const narrowWatch = new ResizeObserver(() => { const narrow = root.clientWidth > 0 && root.clientWidth < 500; status.classList.toggle('di-status-narrow', narrow); if (!narrow) { status.classList.remove('di-status-open'); statusMore.setAttribute('aria-expanded', 'false'); } });
    narrowWatch.observe(root); cleanups.push(() => narrowWatch.disconnect());
  }
  const exitPlain = el('button', { type: 'button', class: 'di-exit-plain', text: 'Leave plain (Esc)', hidden: true });
  const recoverText = el('span'), recoverButton = el('button', { type: 'button', class: 'di-primary', text: 'Restore them' });
  const discardButton = el('button', { type: 'button', class: 'di-quiet', text: 'Discard' });
  const recover = el('div', { class: 'di-recover', role: 'region', 'aria-label': 'Unsaved changes', hidden: true },
    [recoverText, el('span', { class: 'di-recover-actions' }, [recoverButton, discardButton])]);

  // Citations typed by hand (not yet markers): a banner that can't be missed, and Save waits (importer.handTyped).
  // 'block' (Save waits; Save without importing is the way out), 'require' (Save waits, no way out: the site forbids
  // saving citations typed by hand), 'warn' (the banner only), or 'off'.
  const typedPolicy = o.importer ? (o.importer.handTyped || 'block') : 'off';
  const typedHolds = typedPolicy === 'block' || typedPolicy === 'require';
  const typedText = el('span', { class: 'di-typed-text' });
  const typedReview = el('button', { type: 'button', class: 'di-primary', text: 'Import citations' });
  const typedAnyway = el('button', { type: 'button', class: 'di-quiet', text: 'Save without importing', hidden: true });
  const typedBar = el('div', { class: 'di-typed', role: 'region', 'aria-label': 'Citations typed by hand', hidden: true },
    [el('span', { class: 'di-typed-icon', 'aria-hidden': 'true', text: '!' }), typedText, el('span', { class: 'di-typed-actions' }, [typedReview, typedAnyway])]);

  // Suggested cues (cues.js): citations whose work the site describes differently from the cue in the text. Never
  // changed without the writer. Randal (25 Dec 2026, on #133: "when does that happen? just because I inserted a
  // citation?"): a cue that merely differs is no news (older pages are full of them), so the bar shows only when
  // something this session produced a better cue: the site's descriptions changed (updateWorks), or a DOI typed in
  // the text was resolved. The whole-article review is always in Tools → Check cues…, and each citation's form offers
  // its own suggestion.
  const cueText = el('span');
  const cueReview = el('button', { type: 'button', class: 'di-primary', text: 'Review cues' });
  const cueClose = el('button', { type: 'button', class: 'di-quiet di-done-close', 'aria-label': 'Dismiss', text: '×' });
  const cueBar = el('div', { class: 'di-done di-cues', role: 'region', 'aria-label': 'Suggested cues', hidden: true },
    [cueText, el('span', { class: 'di-typed-actions' }, [cueReview, cueClose])]);

  // What an import did, where a sighted writer sees it, with Undo (a phone has no Ctrl+Z).
  const doneText = el('span');
  const doneUndo = el('button', { type: 'button', class: 'di-quiet', text: 'Undo' });
  const doneClose = el('button', { type: 'button', class: 'di-quiet di-done-close', 'aria-label': 'Dismiss', text: '×' });
  // After a Word file whose captions were only probable: the To check dialog, reopened from here while any are left.
  const doneReview = el('button', { type: 'button', class: 'di-primary di-done-review', hidden: true });
  // After cells were pasted as a table, Text (in the box by the cursor) puts back what was copied instead.
  const doneBar = el('div', { class: 'di-done', role: 'region', 'aria-label': 'Import result', hidden: true }, [doneText, el('span', { class: 'di-typed-actions' }, [doneReview, doneUndo, doneClose])]);
  // A newer version saved elsewhere while the writer has changes of their own: offered, never forced (docs/merging.md).
  const offerText = el('span');
  const offerCompare = el('button', { type: 'button', class: 'di-quiet', text: 'Compare' });
  const offerBring = el('button', { type: 'button', class: 'di-primary', text: 'Bring in their changes' });
  const offerLater = el('button', { type: 'button', class: 'di-quiet', text: 'Not now' });
  const offerBar = el('div', { class: 'di-done di-offer', role: 'region', 'aria-label': 'A newer version', hidden: true }, [offerText, el('span', { class: 'di-typed-actions' }, [offerCompare, offerBring, offerLater])]);
  let pastedAs = null;   // { at, inserted, original }: the table just pasted, for Text in the paste box
  const doneMode = () => {};   // the bar is for imports and files only (a paste asks in a box by the cursor)

  const dTitle = el('h2', { text: 'Citation' }), dFields = el('div'), dOut = el('output', { class: 'di-code' });
  const dError = el('p', { class: 'di-error', role: 'alert' });
  const dRepair = el('p', { class: 'di-repair', hidden: true });
  const dCancel = el('button', { type: 'button', class: 'di-quiet', text: 'Cancel' }), dSave = el('button', { type: 'submit', class: 'di-primary', text: 'Insert' });
  const dForm = el('form', { method: 'dialog' }, [dTitle, dRepair, dFields, el('h3', { text: 'What it writes' }), dOut, dError, el('div', { class: 'di-actions' }, [dCancel, dSave])]);
  const dialog = el('dialog', { class: 'di-dialog' }, [dForm]);
  dialog.setAttribute('aria-label', 'Block');
  const detailsHost = el('div', { class: 'di-details-body' });
  // Open, except on a narrow screen, where the text comes first and Details is a tap away.
  // The page's details (title, authors, dates, …): closed until wanted, with the title and a few facts on its one line.
  const detailsPeek = el('span', { class: 'di-details-peek' });
  const details = fields && el('details', { class: 'di-details' }, [el('summary', {}, [el('span', { text: 'Details' }), detailsPeek]), detailsHost]);
  // The host's own fields (options.header), where the Details panel goes, above it if both are given.
  const header = o.header && el('div', { class: 'di-host-header' }, [o.header]);
  root.append(...[!HEAD_IN_MENUS && head, recover, typedBar, cueBar, doneBar, offerBar, header, details, toolbar, meter, panes, status, exitPlain, dialog, nameDialog, revertDialog, closeDialog, findBar?.element].filter(Boolean));
  // Every dialog that opens in the editor can be moved (floating.js): its title bar dragged, or arrowed from the keyboard.
  cleanups.push(watchDialogs(root, { announce: msg => announce(msg) }));
  cleanups.push(watchReturn(root));   // Return presses a dialog's main button from anywhere in it

  const announce = msg => { live.textContent = ''; setTimeout(() => { live.textContent = msg; }, 30); };

  // ---------- The whole file: front matter (the Details panel) and body (the text box) ----------
  // Without `fields` there is no front matter here: the text box holds everything given, as before 0.5.
  let frontMatter = '', panel = null;
  // Comment threads ({comment threads} … {comment end} at the end of the text, comments.js) are kept out of the text
  // box and Tidy view, so they are never edited by hand there (Randal, 25 Dec 2026): the comment dialogs change them.
  // They go back on, byte for byte, wherever the whole text is read (Save, editor.text, versions, merges).
  let commentStore = '';
  let accepted = [];   // suggestions accepted since the page opened, for Undo (followUndo)
  const full = () => source.value + commentStore;
  const whole = () => frontMatter + full();

  // ---------- Events for hosts (src/editor/host.js) ----------
  const EVENTS = HOST_EVENTS;
  const events = createEmitter();
  // 'change' after a pause in typing (changeDelay, default 300 ms; 0: at once); 'input' at every change, at once.
  const feed = changeFeed(payload => events.emit('change', payload), { read: whole, wait: o.changeDelay ?? 300,
    input: payload => events.emit('input', payload), wantsInput: () => events.has('input') });
  let cause = null;      // why the text is changing, while the editor changes it (null: the writer, typing)
  let arriving = null;   // a paste or drop on its way in: { kind, before, hint, detail }
  // New words from elsewhere: a 'provenance' event, with `range` (in the text box) moved to count in the whole text.
  function arrived(kind, range, detail) {
    if (!events.has('provenance')) return;
    const off = frontMatter.length;
    events.emit('provenance', provenance(kind, whole(), { start: off + range.start, end: off + range.end }, detail));
  }
  // Take a whole file: draw its front matter into the panel; return the body for the text box.
  // The comment threads at the end are lifted off into commentStore (whole() puts them back, byte for byte).
  function liftStore(body) {
    const kept = COMMENTS_ON ? splitStore(body) : { body, store: '' };
    commentStore = kept.store;
    return kept.body;
  }
  function load(text) {
    if (!fields) return liftStore(text);
    const parts = splitFrontMatter(text);
    frontMatter = parts.frontMatter;
    drawPanel();
    return liftStore(parts.body);
  }
  // The Details panel keeps its own copy of the front matter: drawn again whenever something else changes it.
  function drawPanel() {
    panel = drawDetails(detailsHost, { fields, frontMatter, entries, images: o.images || [], collection: collection?.name || o.collection || null, slug: o.slug || null,
      change: fm => { frontMatter = fm; changed('details'); peekDetails(); } });
    peekDetails();
  }

  // ---------- Document settings (document.js): built-in, then the site and collection, then the article ----------
  // The article's own settings are the front matter's `document:` key when the editor holds the whole file, or, for a
  // body-only host, its `document` option; given both, the front matter wins, key by key. While the dialog is open, its
  // draft stands in for the article's layer, so the preview follows each change.
  const docLayers = siteLayers({ global: window.DRAFT_DOCUMENT, defaults: o.documentDefaults, collection: o.collection || null });
  let hostDoc = o.document && typeof o.document === 'object' ? structuredClone(o.document) : undefined;
  let docDraft = null, warnedBoth = false;
  const docTarget = fields ? 'article' : 'host';
  const NO_ARTICLE = { value: undefined, readable: true, kept: [] };
  function docState() {
    const article = fields ? readDocumentSettings(frontMatter) : NO_ARTICLE;
    const layers = { ...docLayers, host: hostDoc, article: article.value };
    if (docDraft) layers[docTarget] = docDraft.value;
    if (!warnedBoth && hostDoc && article.value) { warnedBoth = true; console.info('draft.inator: the page has document settings in its front matter and from the document option; the front matter wins, key by key.'); }
    return { ...describeDocument(layers), layers, article };
  }
  const docSettings = () => docState().settings;
  // The settings changed, not the text: the preview, and Tidy view's chips ("Eq. 2.1"), are drawn again.
  function settingsShown(now) { if (source.tidy && typeof source.refresh === 'function') source.refresh(); if (now) render(); else renderSoon(); }
  const docNames = settings => ({ ...documentNames(settings), ...(o.math?.refNames || {}) });
  // Save in the dialog: only what changed, in the front matter (one 'change', source 'document') or kept for the host;
  // either way a 'document' event with the changed keys (null: back to the inherited value).
  function saveDocument(next) {
    docDraft = null;
    const before = fields ? readDocumentSettings(frontMatter).value : hostDoc;
    const { changes, paths } = documentChanges(before, next);
    if (!paths.length) { settingsShown(true); return; }
    if (fields) {
      let fm;
      try { fm = writeDocumentSettings(frontMatter, before, next); }   // throws, changing nothing, if it can't
      catch (e) { docDraft = { value: next }; throw e; }               // the dialog stays open, its draft still shown
      frontMatter = fm;
      drawPanel();
      changed('document');
      settingsShown(true);
    } else {
      hostDoc = next === undefined ? undefined : structuredClone(next);
      settingsShown(true);
    }
    const nulls = v => (v === undefined ? null : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, nulls(x)])) : v);
    const kept = fields ? readDocumentSettings(frontMatter).value : hostDoc;
    events.emit('document', { changes: nulls(changes), paths, document: kept === undefined ? {} : structuredClone(kept), settings: docSettings() });
  }
  // The Citations tab's example: one work this page cites (else the site's first), as citation.inator formats it in
  // these settings' style, in the text and in the list. Null without the compiler, or when it can't.
  function citeSample(settings) {
    const c = o.citations;
    if (!c?.compileHTML || !c.cache) return null;
    const records = (c.cache.records || []).filter(r => r && r.state !== 'unresolved' && r.id);
    if (!records.length) return null;
    const kw = window.DRAFT_CITATION?.keyword || window.DRAFT_CITATION_KEYWORD || 'cite';
    const ids = new Set(records.map(r => r.id));
    const cited = [...source.value.matchAll(new RegExp(`\\{${kw}\\s+(?:local:)?([^\\s|}]+)`, 'g'))].map(m => m[1]).find(id => ids.has(id));
    try {
      const r = c.compileHTML(`<p>{${kw} ${cited || records[0].id}}</p>\n{${kw} endnote}`, c.cache, { ...citationOptions(settings, c), citationKeyword: kw, namespace: 'di-sample' });
      const t = document.createElement('template'); t.innerHTML = r.html;
      const inText = t.content.querySelector('.citation-cluster')?.textContent.trim();
      const entry = t.content.querySelector('.citation-endnotes li > span')?.textContent.trim();
      const heading = t.content.querySelector('.citation-endnotes h2')?.textContent.trim();
      return inText && entry ? { inText, entry, heading: heading || '' } : null;
    } catch { return null; }
  }
  // The section a place in the text is in: how many section breaks come before it (0 before the first).
  const sectionAt = at => findBreaks(source.value).filter(b => b.type === 'section' && b.end <= at).length;
  // "Edit for this section in the text" (Document settings, Page): the section's block for that place, its text
  // selected; or, when it has none, a new one at the section's start, holding the setting's text to start from.
  function editSlotBlock(path, section) {
    const text = source.value, slot = path.replace(/^page\./, ''), [row, col] = slot.split('.');
    const label = `${SLOTS.find(x => x.path === slot)?.label || slot} ${row}`;
    const b = findSlotBlocks(text).blocks.find(x => x.section === section && x.path === slot && x.used);
    if (b) {
      source.focus();
      source.setSelectionRange(b.inner.start, Math.max(b.inner.start, b.inner.end - 1));
      announce(`${label}: this section’s block, its text selected.`);
      return;
    }
    const breaks = findBreaks(text).filter(x => x.type === 'section');
    const at = section > 0 ? (breaks[section - 1] ? breaks[section - 1].end : text.length) : 0;
    const seed = String(getPath(docSettings(), path) ?? ''), open = `{${row} ${col}}`;
    const p = breakInsert(text, at, at, `${open}\n${seed}\n{${row} end}`);
    const from = p.text.indexOf(open) + open.length + 1;
    source.focus();
    replaceAs('block', at, at, p.text, [from, from + seed.length], { block: 'slot' });
    announce(`${label} block written for this section, from the setting’s text, which is selected: change it here, with an image, formatting, or more lines. It shows in Pages layout and print, never in the text.`);
  }
  function openDocDialog({ focus, section } = {}) {
    if (docDraft) return;
    const current = Number.isInteger(section) ? section : sectionAt(source.selectionStart ?? 0);
    const listening = events.has('document');
    // The button says what it does: Save when the editor writes the front matter itself; in body-only mode it only
    // hands the settings to the host, which stores them with its own Save, so Apply (or the host's own words).
    const applyLabel = String(o.documentDialog?.applyLabel || '').trim() || (fields ? 'Save' : 'Apply');
    // Only what the buttons can't show: a body-only host keeps them when the page is saved, or not at all.
    openDocumentSettings({ el, root, target: docTarget, refNames: o.math?.refNames, applyLabel, citeSample, wordCount: countSentence, focusSetting: focus,
      pageSample: () => ({ ...pageContext(), pages: pagesDrawn?.pages.length || null, second: pagesDrawn?.pages[1] && { section: pagesDrawn.pages[1].section, heading: pagesDrawn.pages[1].heading }, sections: pagesDrawn?.sections || htmlSections(pagesArticle(), docSettings().numbering.section_level), section: current }),
      editSlot: path => editSlotBlock(path, current),
      pageSetup: (settings, { ownMargins = false } = {}) => pageSetup({ page: PRINT.page, locale: navigator.language,
        settings: ownMargins ? { ...settings, page: { ...(settings?.page || {}), margin: {} } } : settings }),
      where: fields ? '' : listening ? 'Kept when the page is saved.' : 'This site doesn’t keep document settings yet: they last until the page is closed.',
      state: () => { const d = docDraft; docDraft = null; const st = docState(); docDraft = d; return st; },
      preview: value => { docDraft = { value }; settingsShown(false); },
      save: value => saveDocument(value),
      cancel: () => { docDraft = null; settingsShown(true); },
      announce, focus: () => source.focus() });
  }

  // ---------- Counting (wordcount.js): Tools → Count… and the status line count by the same rules ----------
  // The works cited list as readers see it, from the preview: cite.inator's endnotes, or the editor's own list.
  function referencesShown() {
    const out = [];
    for (const li of preview.querySelectorAll('[data-citation-part="endnotes"] li, section.endnotes > ol > li')) out.push((li.querySelector(':scope > span[dir="auto"]') || li).textContent);
    return out;
  }
  function countWords(settings = docSettings(), selection = null) {
    let counted = !hasComments(source.value) ? source.value : selection ? blankComments(source.value) : stripComments(source.value);
    // The whole text is counted as the preview's copy reads it ({access …} passages chosen for the preview control), so the
    // status line, Tools → Count…, and the limit meter count the words that copy has. A selection counts as written.
    if (!selection && hasAccess(counted)) counted = resolveAccess(counted, viewContext(), ACCESS).text;
    return wordCount(counted, settings, { selection, references: referencesShown(), figure: figure ? figure.pattern : null, cite: cite ? cite.pattern : null, names: docNames(settings) });
  }
  const selectionNow = () => { const a = source.selectionStart, z = source.selectionEnd; return Number.isInteger(a) && Number.isInteger(z) && z > a ? { start: a, end: z } : null; };
  // The What counts tab's example: "4,212 / 4,000 words, 212 over".
  const countSentence = settings => { const r = countWords(settings), l = wordCountLine(r); return `${l.text}${r.over ? `, ${formatCount(r.over)} over` : ''}`; };
  // What counts for this viewing (Count's switches): kept in memory while the page is open, never saved; null when
  // it matches the document's settings.
  let countViewing = null;
  // Count's Save to document: the switches into the article's settings, through saveDocument (only the changed
  // word_count keys are written; one 'change', source 'document'). Returns what puts them back, for its Undo.
  function useCountChoices(choices) {
    const st = docState();
    if (fields && !st.article.readable) throw new Error('the document’s settings are written in a form the editor keeps as it is');
    const before = fields ? st.article.value : hostDoc;
    const next = choicesForDocument(before, st.settings, choices);
    if (next === before) return null;
    saveDocument(next);
    return () => saveDocument(before);
  }
  // Offered only where the editor keeps the settings itself (its own Document settings), and they last: in the front
  // matter, or with a host that listens for 'document'.
  const canUseForDocument = () => FILE.settings === true && (!!fields || events.has('document'));
  function openCountDialog() {
    if (preview.classList.contains('di-updating')) render();
    const selection = selectionNow();
    openCount({ el, root, icon, count: (settings = docSettings()) => countWords(settings, selection), settings: () => docSettings(),
      viewing: { get: () => countViewing, set: v => { countViewing = v; } }, title: () => title.textContent.trim(), announce,
      useForDocument: canUseForDocument() ? useCountChoices : null,
      frontMatter: () => !!(fields ? frontMatter : splitFrontMatter(source.value).frontMatter),
      limitFrom: () => docState().from['word_count.limit'],
      limits: result => { const st = docState(); return limitStatus(result, st.settings, st.from); },
      focus: () => source.focus() });
  }

  function peekDetails() { if (panel) detailsPeek.textContent = panel.peek({ title: o.detailsTitle !== false }); }

  // ---------- Blocks in the text, and the preview ----------
  const blocks = text => findBlocks(text, cite, figure);
  // Every number in the text, as the preview (and a server, or a site's build) numbers it.
  const numberText = (text, settings, names) => numberDocument(text, settings, { figure: figure ? figure.pattern : null, cite: cite ? cite.pattern : null, names });

  // ---------- Tidy view: what each chip shows ----------
  // A citation in cite.inator's own words when the editor has the site's records ((Bell 1992, 94)), else as the Cite
  // block outlines it; a figure by its caption; math drawn. Math with a mistake stays as written, so it can be seen.
  const chipWords = new Map();
  const TABLE_CHIP_ICON = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS.table}"/></svg>`;
  const plain = t => String(t || '').replace(/\{(?:[^{}]|\{[^{}]*\})*\}/g, '').replace(/\$[^$]*\$/g, '…').replace(/\s+/g, ' ').trim();
  function chipsIn(text) {
    if (!text) return [];
    const out = [], found = blocks(text);
    for (const b of found) {
      if (b.kind === 'citation') {
        const raw = b.match[0];
        // cite.inator's words when it knows the work (kept, since compiling is the slow part); otherwise the
        // marker's own, from its note, never "Unresolved".
        let words = chipWords.get(raw);
        if (!words) {
          words = F.citeExample && F.citeExample(raw.replace(/\s+/g, ' '));
          if (!words || /unresolved/i.test(words) || /[{}]/.test(words)) words = null;
          if (words) { if (chipWords.size > 2000) chipWords.clear(); chipWords.set(raw, words); }
          else { try { words = cite.toPreview(cite.fromBlock(b.match)); } catch { words = 'Citation'; } }
        }
        let explain = '';
        try { explain = explainCitation(cite.fromBlock(b.match).items, { shown: words }); } catch { explain = ''; }
        out.push({ from: b.start, to: b.end, kind: 'citation', text: words, explain, title: `Citation ${words}. Click, or press Enter just before it, to edit.` });
      }
    }
    // Every table is one chip (wrapped or bare): its icon, "Table 1", its title, and its headings or size. The table
    // editor opens it.
    const tables = findTables(text).filter(t => !found.inCode(t.start));
    const inBlock = (a, z) => found.some(b => a < b.end && z > b.start) || tables.some(t => a >= t.start && z <= t.end);
    const math = findMath(text, found.inCode).filter(m => !inBlock(m.start, m.end));
    for (const p of findBreaks(text, found.inCode)) if (!inBlock(p.start, p.end)) out.push(breakChip(p));
    // A box's opening and end lines are chips (its text in between stays text): click either to change the box.
    const chipBoxes = findBoxes(text, { presets: BOX_PRESETS }).boxes;
    for (const b of chipBoxes) out.push(...boxChips(b, plain));
    // Aligned text: its two lines are chips, the text between stays text (align.js).
    for (const a of findAligns(text, { boxes: chipBoxes }).aligns) out.push(...alignChips(a));
    // A header or footer block: its two lines are chips; the text between stays plain, to edit (and spell-check).
    for (const b of findSlotBlocks(text).blocks) {
      const where = `${b.row === 'header' ? 'Header' : 'Footer'}, ${b.col}`;
      const trim = (a, z) => ({ from: a + /^ */.exec(text.slice(a, z))[0].length, to: z - /[ \t]*$/.exec(text.slice(a, z))[0].length });
      out.push({ ...trim(b.open.start, b.open.end), kind: 'slot', text: where, explain: explainSlot({ row: b.row, col: b.col, used: b.used }), title: `${where}: this section’s ${b.row} on every page${b.used ? '' : ' (a second one for this place in the section: ignored)'}. The text below, to the end line, is what it says; it is never part of the text.` },
        { ...trim(b.close.start, b.close.end), kind: 'slot-end', text: `End of ${b.row}`, explain: explainSlot({ row: b.row, col: b.col, end: true }), title: `The end of this section’s ${where.toLowerCase()} text.` });
    }
    // References ({ref eq:depth}) read as the preview numbers them: "Eq. 1". One that points nowhere stays as written.
    // Numbered exactly as the preview numbers them (numberDocument, numbering.js).
    const settings = docSettings(), names = docNames(settings);
    const { numbers, byStart } = numberText(text, settings, names);
    // A table is a card: its number and title, the first few rows drawn small, and the first line of its caption.
    for (const t of tables) {
      const n = byStart.get(t.start), d = tableSummary(t.table, t.options, n, plain, settings.words.tab);
      out.push({ from: t.start, to: t.end, kind: 'table', block: true, html: tableCard(t, d),
        explain: explainTable({ name: d.name, title: d.title, columns: t.table.header.length, rows: t.table.rows.length, headings: t.table.header.map(c => plain(c)) }),
        title: `${d.description}${t.options?.caption ? '; caption: ' + plain(t.options.caption).replace(/[.\s]+$/, '') : ''}. Click, or press Enter just before it, to edit.` });
    }
    // A figure is a card too: a thumbnail of its image (as the preview finds it), "Figure 1" when it's numbered, and
    // its caption.
    for (const b of found) {
      if (b.kind !== 'figure') continue;
      let d = {}; try { d = figure.fromBlock(b.match); } catch { /* shown by its path */ }
      const n = d.label && numbers.get(d.label), name = n ? refText(d.label, numbers, names) : '';
      const what = plain(d.caption) || plain(d.alt) || d.src || 'image';
      const js = /^js:([a-z][a-z0-9_-]*)$/.exec(d.src || '');
      let settings = [];
      if (js) { try { settings = parseFigure(b.match[0]).options.filter(x => x.key && !SHARED_OPTIONS.includes(x.key)).map(x => [x.key, x.raw]); } catch { settings = []; } }
      const explain = explainFigure({ name, src: d.src || '', caption: plain(d.caption), settings,
        live: js ? (figureRenderers().get(js[1])?.label || true) : null, saved: !!js && figureRenderers().get(js[1])?.saved === true });
      out.push({ from: b.start, to: b.end, kind: 'figure', block: true, html: figureCard(d, name, what, b.match[0]), explain,
        title: `${name || 'Figure'}: ${what}${d.alt && plain(d.alt) !== what ? `; image: ${plain(d.alt)}` : ''}. Click, or press Enter just before it, to edit.` });
    }
    for (const m of math) {
      if (m.kind !== 'ref') continue;
      const words = refText(m.label, numbers, names);
      if (words) out.push({ from: m.start, to: m.end, kind: 'ref', text: words, explain: explainRef({ label: m.label, words }), title: `${words}, a reference to ${m.label}. Click, or press Enter just before it, to go to it or change it.` });
    }
    // Footnotes: a reference reads as the number the reader sees ("1", raised), a hint of its note on hover; a
    // definition's "[^1]:" reads as its number too, its note left as text to edit in place (markdown-extras.js).
    for (const f of footnoteChips(text)) if (!inBlock(f.from, f.to) && !found.inCode(f.from)) out.push(f);
    // Links (links.js): the words are text; "[" is a thin mark, and "](address)" a small chip after the words.
    out.push(...linkChips(text, linksIn(text, found, math, tables)));
    // Typographic chips (spaces.js): a no-break space, {space}, a line break, a thin space, soft and no-break hyphens.
    // One inside another chip (a citation's locator) is that chip's: the overlap filter below drops it.
    for (const c of typographicChips(text, found.inCode)) if (!inBlock(c.from, c.to)) out.push(c);
    if (o.math?.katex) {
      for (const m of math) {
        if (m.kind !== 'math') continue;
        const r = mathHTML(m, o.math.katex, { macros: o.math.macros });
        if (r.error) continue;
        out.push({ from: m.start, to: m.end, kind: m.display ? 'display' : 'math', html: r.html.replace(/<\/?(?:div|p)\b[^>]*>/g, ''),
          explain: explainEquation({ tex: m.tex, display: m.display, label: m.label, number: m.label ? refText(m.label, numbers, names) || '' : '' }),
          title: `Equation ${m.tex}. Click, or press Enter just before it, to edit.` });
      }
    }
    // Access passages: an inline one is one chip (a citation inside it is part of its wording); a block's marker
    // lines are chips, and what's between them stays text with its own chips.
    syncAccess();
    out.push(...accessChips(text, findAccess(text, ACCESS)));
    // In order, none overlapping: a chip that starts inside one already kept is left out.
    let reach = -1;
    return out.sort((a, b) => a.from - b.from || b.to - a.to).filter(c => (c.from >= reach ? (reach = c.to, true) : false));
  }
  // Every inline link outside other blocks, math, and tables (each a chip or card of its own).
  function linksIn(text, found = blocks(text), math = findMath(text, found.inCode), tables = findTables(text)) {
    return findLinks(text, { skip: [...found, ...math, ...tables] });
  }
  // The link the cursor or selection is in, if any.
  const linkHere = () => (source.value.includes('](') ? linkAt(linksIn(source.value), source.selectionStart, source.selectionEnd) : null);
  // The Link dialog (link-dialog.js): a link's address and title changed in place, or the link taken away.
  async function openLink(link) {
    const { openLinkDialog } = await import('./link-dialog.js');
    openLinkDialog({ el, root, getText: () => source.value, announce, focus: () => source.focus(),
      replace: (a, b, t, sel) => replaceAs('block', a, b, t, sel, { block: 'link' }) }, link);
  }
  // A table card's insides: what tidy.js draws in the card (it is hidden from screen readers, who hear the title).
  const CARD_ROWS = 3, CARD_COLS = 6;
  const cut = (x, n) => (x.length > n ? x.slice(0, n - 1).trimEnd() + '…' : x);
  const cellText = c => cut(plain(String(c).replace(/\\\|/g, '|')).replace(/(\*\*|__|[*_`])/g, ''), 24);
  function tableCard(t, d) {
    const cols = Math.min(t.table.header.length, CARD_COLS), shown = t.table.rows.slice(0, CARD_ROWS);
    const align = c => (t.table.align[c] ? ` class="di-al-${t.table.align[c]}"` : '');
    const tr = (cells, tag) => `<tr>${cells.slice(0, cols).map((c, i) => `<${tag}${align(i)}>${esc(cellText(c))}</${tag}>`).join('')}`
      + `${t.table.header.length > cols ? `<${tag} class="di-card-more">…</${tag}>` : ''}</tr>`;
    const more = t.table.rows.length - shown.length;
    const caption = t.options?.caption ? plain(t.options.caption) : '';
    return `<div class="di-card-head">${TABLE_CHIP_ICON}<b>${esc(d.name)}${d.title ? '.' : ''}</b>${d.title ? ` <span>${esc(d.title)}</span>` : ''}<small>${esc(d.size)}</small></div>`
      + `<table class="di-card-grid"><thead>${tr(t.table.header, 'th')}</thead><tbody>${shown.map(r => tr(r, 'td')).join('')}</tbody></table>`
      + (more > 0 ? `<div class="di-card-rows">+ ${more} more row${more === 1 ? '' : 's'}</div>` : '')
      + (caption ? `<div class="di-card-caption">${esc(caption)}</div>` : '');
  }
  // A drawn figure's small picture on its chip: the same drawing as the preview's, once it is made (fillFigure draws the
  // chips again then), or the host's saved SVG where the renderer isn't here. Words only where there is no picture.
  function figureThumb(name, r, tag, label) {
    const words = text => `<span class="di-card-thumb di-card-nothumb">${esc(text)}</span>`;
    let markup = null, kept = null;
    if (!r) { try { markup = FIGS.staticSVG?.({ name, label: label || null, tag }); } catch { markup = null; } if (!markup) return words('Not on this page'); }
    else if ((kept = savedFor({ name, label: label || null, tag, renderer: r })).state === 'broken') return words('Saved figure not available');
    else if (kept.svg) markup = kept.svg;
    else {
      let p; try { p = readParams(parseFigure(tag), r); } catch { return words('Not drawn'); }
      if (p.errors.length) return words('Needs a fix');
      const hit = drawings.get(drawingKey(name, r, p.values, figureTheme().mode, label || null));
      if (!hit) return words('Drawing…');
      if (hit.error) return words('Not drawn');
      markup = hit.markup;
    }
    const svg = typeof markup === 'string' && /<svg\b[\s\S]*<\/svg>/i.exec(markup);
    // One with a size but no viewBox would be cropped, not made small: its size becomes its viewBox.
    const small = svg && svg[0].replace(/^<svg\b[^>]*>/i, open => {
      const size = k => +(new RegExp(`\\s${k}=["']?([\\d.]+)(?:px)?["'\\s>]`, 'i').exec(open)?.[1] || 0);
      return /\sviewBox=/i.test(open) || !size('width') || !size('height') ? open : open.replace(/>$/, ` viewBox="0 0 ${size('width')} ${size('height')}">`);
    });
    return svg ? `<span class="di-card-thumb di-card-drawing">${small}</span>` : words('In the preview');
  }
  function figureCard(d, name, what, tag = '') {
    const live = /^js:([a-z][a-z0-9_-]*)$/.exec(d.src || ''), r = live && figureRenderers().get(live[1]);
    // The picture is always the figure itself; whether it is Live or Saved is said beside its number.
    if (live) return `${figureThumb(live[1], r, tag, d.label)}<div class="di-card-text"><div class="di-card-head">${name ? `<b>${esc(name)}.</b> ` : '<b>Figure</b> '}<small class="di-card-kind">${r?.saved === true || (r && savedFor({ name: live[1], label: d.label || null, tag, renderer: r }).state !== 'none') ? 'Saved' : 'Live'}</small></div>`
      + `<div class="di-card-figcap">${esc(what)}</div><div class="di-card-path">${esc(r?.saved === true && r.label || d.src)}</div></div>`;
    const url = d.src ? imageURL(d.src) : null;
    const thumb = url ? `<img class="di-card-thumb" src="${esc(url)}" alt="">`
      : `<span class="di-card-thumb di-card-nothumb">${esc(!d.src ? 'No image' : hostImageURL(d.src, IMAGES) === null ? 'Not available' : notImageFile(d.src) ? 'Drawn by the site' : 'Not in this browser')}</span>`;
    return `${thumb}<div class="di-card-text"><div class="di-card-head">${name ? `<b>${esc(name)}.</b> ` : '<b>Figure</b> '}</div>`
      + `<div class="di-card-figcap">${esc(what)}</div>${d.src ? `<div class="di-card-path">${esc(d.src)}</div>` : ''}</div>`;
  }
  // A chip was chosen: put the cursor in it and open its form.
  function openChip(at) {
    const ca = COMMENTS_ON && findComments(full()).anchors.find(a => a.open.start === at || a.close?.start === at);
    if (ca) { source.setSelectionRange(at, at); openComment(ca.id); return; }
    // A link's chip, before the passage it may be in: only the link's own chips start where its parts do.
    const ln = !COMMENT_ONLY && linksIn(source.value).find(l => l.close.start === at || l.start === at);
    if (ln) { source.setSelectionRange(at, at); openLink(ln); return; }
    if (COMMENT_ONLY) return;
    // An access marker with a problem of its own (a typo, a value the app doesn't declare): its problem and its fix.
    const ach = ACCESS_ON && hasAccess(source.value) ? accessChips(source.value, findAccess(source.value, ACCESS)).find(c => c.problem && at >= c.from && at < c.to) : null;
    if (ach) { source.setSelectionRange(at, at); openAccessFixDlg(ach, passageAt(at)); return; }
    const pass = passageAt(at);
    if (pass) { source.setSelectionRange(at, at); openAccessDlg(pass); return; }
    const bx = findBoxes(source.value, { presets: BOX_PRESETS }).boxes.find(b => at >= b.open.start && at <= b.open.end || at >= b.close.start && at <= b.close.end);
    if (bx) { source.setSelectionRange(at, at); editBox(bx); return; }
    const brk = breakAt(at);
    if (brk && brk.start === at) { source.setSelectionRange(at, at); editBreak(brk); return; }
    // An align block's line: the choice of its side (the row's Align button's), and Select the text inside.
    const al = findAligns(source.value, { boxes: findBoxes(source.value, { presets: BOX_PRESETS }).boxes }).aligns.find(a => at >= a.open.start && at <= a.open.end || at >= a.close.start && at <= a.close.end);
    if (al) { source.setSelectionRange(at, at); openAlignMenu({ chip: al }); return; }
    // A header or footer block's line: the cursor goes to its text, to change in place.
    const sb = findSlotBlocks(source.value).blocks.find(b => at >= b.open.start && at <= b.open.end || at >= b.close.start && at <= b.close.end);
    if (sb) { const to = sb.inner.start; source.setSelectionRange(to, Math.max(to, sb.inner.end - 1)); source.focus();
      announce(`${sb.row === 'header' ? 'Header' : 'Footer'} text for this section, selected: type to change it.`); return; }
    const ref = findMath(source.value).find(m => m.kind === 'ref' && m.start === at);
    if (ref) { openReference(ref); return; }
    // A typographic chip: its dialog changes it in place (a space's amount, a line break's spacing, the kind of hyphen).
    const typo = typographicChips(source.value).find(c => c.from === at);
    if (typo) {
      const found = typoFound(source.value, typo);
      if (found) { source.setSelectionRange(at, at); openSpace({ kind: typo.kind, found }); return; }
    }
    if (findTables(source.value).some(t => t.start === at)) { source.setSelectionRange(at, at); COMMANDS.table(); return; }
    if (openFootnote(at)) return;
    source.setSelectionRange(at + 1, at + 1);
    COMMANDS.edit();
  }
  // A footnote chip was chosen. A reference goes to its note: the cursor just after the note's "[^1]:" chip, where its
  // text can be changed in place. A note's chip goes back to where the note is first used, the cursor just after it.
  // Nothing in the text changes.
  function openFootnote(at) {
    const { refs, defs } = findFootnotes(source.value);
    const ref = refs.find(r => r.start === at), def = !ref && defs.find(d => d.start === at);
    if (!ref && !def) return false;
    const v = source.value, label = (ref || def).label;
    const note = defs.find(d => d.first && d.label === label);
    if (ref || !def.first) {
      const to = note.end + (v[note.end] === ' ' || v[note.end] === '\t' ? 1 : 0);
      source.setSelectionRange(to, to); source.focus();
      announce(`${note.n ? 'Footnote ' + note.n : 'The note ' + label}: ${note.note.trim() ? 'its text is at the cursor, to change in place.' : 'empty; type the note.'}`);
      return true;
    }
    const first = refs.find(r => r.label === label);
    if (!first) { source.setSelectionRange(def.end, def.end); source.focus(); announce(`The note [^${label}] isn’t used in the text, so readers won’t see it.`); return true; }
    source.setSelectionRange(first.end, first.end); source.focus();
    announce(`Footnote ${first.n}, where it’s first used.`);
    return true;
  }

  // ---------- References: go to what one points at, or point it elsewhere ----------
  // Everything a reference can point at, in order, with the number the preview gives it: labeled equations and
  // figures. Labels, never numbers, are what's written (Eq. 3 is worked out each time).
  function referenceTargets(text) {
    const found = blocks(text), inBlock = (a, z) => found.some(b => a < b.end && z > b.start);
    const eqs = findMath(text, found.inCode).filter(m => m.kind === 'math' && m.label && !inBlock(m.start, m.end));
    const settings = docSettings(), names = docNames(settings);
    // With the Figure block off (a host's own {figure js:…} tags), figures are still numbered, as a host's build
    // numbers them (numberDocument's own figure pattern), so they can still be referred to; the tag stays text.
    const numbered = figure ? numberText(text, settings, names) : numberDocument(text, settings, { cite: cite ? cite.pattern : null, names });
    const { numbers } = numbered;
    const figs = figure
      ? found.filter(b => b.kind === 'figure').map(b => { try { const d = figure.fromBlock(b.match); return { start: b.start, end: b.end, label: d.label, what: plain(d.caption) || plain(d.alt) || d.src }; } catch { return {}; } }).filter(f => f.label)
      : numbered.figures.map(f => ({ start: f.start, end: f.end, label: f.label, what: (/^\{figure\s+("(?:[^"\\]|\\.)*"|[^\s|}]+)/.exec(text.slice(f.start, f.end)) || [])[1] || '' }));
    return [...eqs.map(m => ({ start: m.start, end: m.end, label: m.label, tex: m.tex, display: m.display })), ...figs]
      .sort((x, y) => x.start - y.start).map(t => ({ ...t, words: refText(t.label, numbers, names) || t.label }));
  }
  // The chooser: pick a target, then Go to it, or Change the reference to it. With no reference (ref = null) it
  // inserts one at the cursor instead.
  function openReference(ref) {
    const targets = referenceTargets(source.value);
    if (!targets.length) { announce('There are no labeled equations or figures to refer to yet. Give one a label first.'); return; }
    let chosen = targets.find(t => ref && t.label === ref.label) || targets[0];
    const list = el('div', { class: 'di-ref-list', role: 'radiogroup', 'aria-label': 'Equations and figures' });
    for (const t of targets) {
      const id = 'di-ref-' + Math.random().toString(36).slice(2);
      const radio = el('input', { type: 'radio', name: 'di-ref', id, value: t.label });
      radio.checked = t === chosen;
      radio.addEventListener('change', () => { chosen = t; sync(); });
      const shown = el('span', { class: 'di-ref-what' });
      if (t.tex != null && o.math?.katex) { const r = mathHTML({ tex: t.tex, display: false }, o.math.katex, { macros: o.math.macros }); shown.innerHTML = r.html; }
      else shown.textContent = t.what || '';
      list.append(el('label', { for: id, class: 'di-ref-option' }, [radio, el('strong', { text: t.words }), shown, el('code', { text: t.label })]));
    }
    const goB = el('button', { type: 'button', class: 'di-quiet', text: 'Go to it' });
    const changeB = el('button', { type: 'button', class: 'di-primary', text: ref ? 'Change to this' : 'Insert' });
    const cancelB = el('button', { type: 'button', class: 'di-quiet', text: 'Cancel' });
    const title = ref ? `A reference to ${targets.find(t => t.label === ref.label)?.words || ref.label}` : 'Insert a cross-reference';
    const ask = el('dialog', { class: 'di-dialog di-ask di-ref-dialog', 'aria-labelledby': 'di-ref-title' }, [
      el('h2', { id: 'di-ref-title', text: title }),
      el('p', { text: ref ? 'Go to what it refers to, or choose another equation or figure for it to refer to.' : 'Choose the equation or figure to refer to. It reads as its number, and renumbers itself.' }),
      list, el('div', { class: 'di-actions' }, [cancelB, ...(ref ? [goB] : []), changeB])]);
    function sync() {
      const same = ref && chosen.label === ref.label;
      if (!ref) return;
      // Nothing to change while the chosen one is the one it refers to: looks unavailable, still says why.
      if (same) { changeB.setAttribute('aria-disabled', 'true'); changeB.title = 'It already refers to this'; }
      else { changeB.removeAttribute('aria-disabled'); changeB.removeAttribute('title'); }
    }
    sync();
    const close = () => { ask.close(); ask.remove(); };
    cancelB.addEventListener('click', () => { close(); source.focus(); });
    ask.addEventListener('cancel', e => { e.preventDefault(); close(); source.focus(); });
    goB.addEventListener('click', () => {
      close(); source.focus(); source.setSelectionRange(chosen.start, chosen.start);
      announce(`At ${chosen.words}.`);
    });
    changeB.addEventListener('click', () => {
      if (changeB.getAttribute('aria-disabled') === 'true') { announce('It already refers to this. Choose another, or Go to it.'); return; }
      close();
      const text = `{ref ${chosen.label}}`;
      if (ref) replaceAs('block', ref.start, ref.end, text, null, { block: 'reference' });
      else replaceAs('block', source.selectionStart, source.selectionEnd, text, null, { block: 'reference' });
      announce(ref ? `Now refers to ${chosen.words}.` : `Reference to ${chosen.words} inserted.`);
    });
    root.append(ask); ask.showModal();
    (list.querySelector('input:checked') || list.querySelector('input')).focus();
  }
  const blockAt = (text, at) => blocks(text).find(b => at >= b.start && at <= b.end);
  // An upload lives only in the browser it was made in; elsewhere renderArticle says so instead of a broken image.
  // An image the host knows (images: its list, what it imported, or its resolver for asset:abc) is drawn from its address.
  const imageURL = p => {
    const known = hostImageURL(p, IMAGES);
    if (known !== undefined) return known;
    return notImageFile(p) ? null : F.assets[p] || (SAMPLES.has(p) || !p.startsWith(o.publicFolder + '/') || !o.storageKey ? p : null);
  };
  // What a Save shouldn't carry (images.js, imageProblems): an import under way or failed, an upload only in this
  // browser (when the host keeps images), or a reference the host doesn't know.
  function imageState(src) {
    const u = uploads.get(src);
    if (u) return u.state === 'ready' ? null : u;
    const known = hostImageURL(src, IMAGES);
    if (known === null) return { state: 'missing' };
    if (known !== undefined) return null;
    return IMAGES_GUARDED && /^(blob|data):/i.test(F.assets[src] || '') ? { state: 'local' } : null;
  }
  const imageProblems = () => imageProblemsIn(whole(), imageState);
  // ---------- Live figures ({figure js:<name> | …}) ----------
  // Only renderers the host registered draw (o.figures.renderers, then window.DraftFigures); the text never carries
  // code. Drawings are kept by what made them (drawingKey), so the preview, redrawn at every pause in typing, shows a
  // drawing at once once it has been made; a renderer still working when its figure leaves the text is canceled.
  const FIGS = { timeout: DEFAULT_TIMEOUT, width: 640, ...(o.figures || {}) };
  const drawings = new Map(), drawing = new Map(), warnedRenderers = new Set();
  let thumbTimer = null;   // the chips' small pictures, drawn again once for the figures finished together
  function figureRenderers() {
    const all = resolveRenderers(FIGS.renderers, window.DraftFigures?.renderers);
    for (const p of all.problems) if (!warnedRenderers.has(p.name)) { warnedRenderers.add(p.name); console.warn(`draft.inator: the renderer js:${p.name} is left out: ${p.problems.join('; ')}.`); }
    return all;
  }
  // The preview's colors, for a renderer that wants them; renderers should draw ink with currentColor, so dark mode
  // and print follow by themselves.
  function figureTheme() {
    const cs = getComputedStyle(preview), v = k => cs.getPropertyValue(k).trim();
    return { mode: /dark/.test(cs.colorScheme || '') ? 'dark' : 'light', ink: v('--di-ink') || cs.color, background: v('--di-bg'), accent: v('--di-accent'), muted: v('--di-muted') };
  }
  const figureOptions = () => ({ renderers: figureRenderers(), cache: drawings, staticSVG: FIGS.staticSVG, mode: figureTheme().mode,
    savedSVG: FIGS.savedSVG, live: f => drawnNow.has(figureId(f)) });
  // The figures whose writer asked for a live drawing in place of the saved one, until the app has kept the new one (or
  // the page is closed). An unlabeled figure is known by its tag, so changing it goes back to the saved drawing.
  const drawnNow = new Set(), figureId = f => `${f.name} ${f.label || f.tag}`;
  const savedFor = f => (drawnNow.has(figureId(f)) ? askSaved(null, f) : askSaved(FIGS.savedSVG, f));
  let holding = 0;   // drawing the preview again with the writer looking at one figure: it doesn't go to the cursor
  /**
   * Keep a figure where it is in the preview while it is drawn again. Its place is empty for a moment, and a browser
   * with no scroll anchoring (Safari) would slide the pane up and leave it there. Returns `settle(done)`, called after
   * each drawing. A writer who scrolls meanwhile is left alone. Focus that was in the preview stays at the figure.
   */
  function holdFigure(tag) {
    const all = () => [...preview.querySelectorAll('figure')], at = all().findIndex(f => [...f.querySelectorAll('[data-di-figure-tag]')].some(b => b.dataset.diFigureTag === tag));
    const top = () => (all()[at]?.getBoundingClientRect().top ?? 0) - readPane.getBoundingClientRect().top;
    const was = top(), focused = preview.contains(document.activeElement);
    // Only a press, a wheel, or a touch is the writer's own scrolling: WebKit moves the pane by itself as it is redrawn.
    let theirs = false;
    const own = () => { theirs = true; }, ways = ['wheel', 'touchmove', 'pointerdown', 'keydown'], opts = { capture: true, passive: true };
    for (const w of ways) root.addEventListener(w, own, opts);
    // The text is refreshed too, and its own small scroll would bring the preview to the paragraph at its top.
    const quiet = () => { clearTimeout(followTimer); followQuietUntil = Date.now() + 600; previewQuietUntil = Date.now() + 250; };
    quiet(); holding++; preview.style.setProperty('min-height', `${preview.offsetHeight}px`);
    return done => {
      if (done) { for (const w of ways) root.removeEventListener(w, own, opts); holding--; if (!holding) preview.style.removeProperty('min-height'); }
      if (destroyed) return;
      if (at >= 0 && !theirs) { quiet(); readPane.scrollTop += top() - was; }
      const f = all()[at];
      if (focused && f && document.activeElement === document.body) {
        const b = f.querySelector('[data-di-figure-tag]');
        if (!b) f.tabIndex = -1;
        (b || f).focus({ preventScroll: true });
      }
    };
  }
  /**
   * The writer chose a new drawing for a figure: it shows at once, and goes to the app to keep (`keepSVG`), if it takes
   * them. Resolves to what to tell them. A refusal leaves the app's saved figure as it was, and the new drawing in view.
   */
  async function redrawSaved(f) {
    const settle = holdFigure(f.tag);
    try { return await redrawHeld(f, settle); } finally { await figuresDrawn(); settle(true); }
  }
  async function redrawHeld({ name, label = null, tag }, settle) {
    const id = figureId({ name, label, tag });
    drawnNow.add(id); render(); settle(); if (source.tidy) source.refresh?.();
    if (typeof FIGS.keepSVG !== 'function') return 'Drawn again. The app’s saved figure isn’t changed, and shows again when this page is next opened.';
    try {
      const [d] = await renderStatic(tag, figureRenderers(), { timeout: FIGS.timeout, width: FIGS.width });
      if (d?.status !== 'ok') throw new Error(d?.errors.map(e => e.message).join('; ') || 'it couldn’t be drawn');
      await FIGS.keepSVG({ name, label, tag, svg: d.svg, params: d.params, fingerprint: d.fingerprint });
    } catch (e) { return `The app couldn’t save the new drawing: ${String(e?.message || e).replace(/[.!?]+$/, '')}. Its saved figure isn’t changed.`; }
    if (destroyed) return '';
    drawnNow.delete(id); render(); settle(); if (source.tidy) source.refresh?.();
    return 'Drawn again, and saved by the app.';
  }
  const keep = (key, value) => { drawings.set(key, value); if (drawings.size > 60) drawings.delete(drawings.keys().next().value); };
  function fillFigure(key) {
    const hit = drawings.get(key);
    if (source.tidy) { clearTimeout(thumbTimer); thumbTimer = setTimeout(() => { if (source.tidy) source.refresh?.(); }, 0); }
    for (const slot of preview.querySelectorAll('.di-jsfig-pending')) {
      if (slot.dataset.diJsfigKey !== key) continue;
      slot.classList.remove('di-jsfig-pending'); slot.removeAttribute('aria-busy');
      if (hit.markup) { slot.removeAttribute('role'); slot.removeAttribute('aria-label'); slot.innerHTML = hit.markup; }
      else { slot.classList.add('di-jsfig-error'); slot.setAttribute('role', 'group'); slot.innerHTML = ''; slot.append(el('p', { text: slot.getAttribute('aria-label') || '' }), el('p', { class: 'di-jsfig-note', text: `This figure couldn't be drawn: ${hit.error}.` })); }
    }
  }
  // An SVG drawing is marked with what made it (stampSVG); a renderer that draws HTML (a canvas, say) is shown as it is.
  const stampFigure = (markup, j) => (/<svg\b/i.test(markup) ? stampSVG(markup, { name: j.name, label: j.label, fingerprint: j.renderer.fingerprint, tag: j.tag, params: j.values, alt: j.alt }) : markup);
  function drawFigures(jobs = []) {
    const wanted = new Set(jobs.map(j => j.key));
    for (const [key, job] of drawing) if (!wanted.has(key)) { job.controller.abort(); drawing.delete(key); }
    const theme = figureTheme();
    for (const j of jobs) {
      if (drawing.has(j.key)) continue;
      const controller = new AbortController();
      const slot = [...preview.querySelectorAll('.di-jsfig-pending')].find(x => x.dataset.diJsfigKey === j.key);
      const width = Math.round(slot?.getBoundingClientRect().width || FIGS.width);
      const promise = renderFigure(j.renderer, j.values, { el: el('div'), theme, signal: controller.signal, width, timeout: FIGS.timeout, label: j.label, tag: j.tag })
        .then(markup => keep(j.key, { markup: stampFigure(markup, j) }))
        .catch(e => { if (e.name !== 'AbortError') keep(j.key, { error: e.message }); })
        .finally(() => { if (drawing.get(j.key)?.controller === controller) { drawing.delete(j.key); if (drawings.has(j.key)) fillFigure(j.key); } });
      drawing.set(j.key, { controller, promise });
    }
  }
  // Waits for the figures being drawn (before printing or exporting), up to the time limit.
  const figuresDrawn = () => Promise.race([Promise.all([...drawing.values()].map(j => j.promise)), new Promise(r => setTimeout(r, FIGS.timeout))]);

  // A long paper takes a while to draw (a 30,000-character article with citations and equations, about a second or
  // two), so the preview catches up just after typing pauses, with a quiet cue; a short one is drawn at once.
  let renderTimer = null, renderCost = 0;
  const rendered = [];   // waiting for the preview to catch up (opening a file)
  const caughtUp = (limit = 8000) => (preview.classList.contains('di-updating') ? new Promise(r => { rendered.push(r); setTimeout(r, limit); }) : Promise.resolve());
  function renderSoon() {
    clearTimeout(renderTimer);
    if (renderCost < 60 && source.value.length < 12000) { render(); return; }
    preview.classList.add('di-updating'); preview.setAttribute('aria-busy', 'true'); updating.hidden = false;
    renderTimer = setTimeout(render, Math.min(900, 150 + renderCost / 2));
  }
  let overLimit = null;   // over the word limit at the last drawing (null: not drawn yet, so nothing is said)
  let meterSaid = null;   // limitCrossing's state: what the meter has said (null: not drawn yet, so nothing is said)
  // The meter, from the status line's count: returns whether it is showing (then it, not the status line, speaks).
  function drawMeter(wc) {
    if (!meter) return false;
    const st = docState(), status = limitStatus(wc, st.settings, st.from);
    meter.hidden = !status.closest;
    if (!status.closest) { meterSaid = null; return false; }
    const text = meterText(status);
    meterFill.style.width = Math.min(100, status.percent) + '%';
    meterLabel.textContent = status.percent + '%';
    meterTip.replaceChildren(...meterLines(status).map(t => el('span', { class: 'di-meter-line', text: t })),
      ...(COMMANDS.count ? [el('span', { class: 'di-meter-line di-meter-hint', text: 'Click for Count.' })] : []));
    meter.dataset.level = status.level;
    meter.setAttribute('aria-valuenow', String(Math.min(100, status.percent)));
    meter.setAttribute('aria-valuetext', text);
    const c = limitCrossing(meterSaid, status);
    meterSaid = c.state;
    if (c.say) announce(text);
    return true;
  }
  function render() {
    clearTimeout(renderTimer);
    // The document's own access values changed (its front matter): Tidy view's chips follow.
    if (syncAccess() && source.tidy) source.refresh?.();
    const started = performance.now();
    // cite.inator's citation panel, as on the site, when the host has loaded it (citation-inspector.mjs and .css);
    // otherwise each citation's reference shows as a plain tooltip.
    const inspector = !!(o.citations && window.customElements?.get('citation-inspector'));
    const r = renderArticle(full(), { comments: COMMENTS_ON ? 'mark' : 'strip', render: o.render, imageURL, images: IMAGES, blocks: o.blocks, citations: o.citations, hoverTitles: !inspector,
      math: o.math?.katex || null, mathMacros: o.math?.macros, refNames: o.math?.refNames, document: docSettings(), boxes: o.boxes, figures: { ...figureOptions(), notes: true },
      access: viewContext(), conditions: ACCESS });
    showAccess(r);
    if (inspector && r.formatted) {
      const panel = document.createElement('citation-inspector');
      for (const [k, v] of Object.entries({ 'panel-title': 'Citation details', 'panel-icon': 'none', 'access-settings': 'off', 'access-layout': 'flat', activation: 'hover', ...(o.citations.inspectorAttributes || {}) })) panel.setAttribute(k, v);
      panel.innerHTML = r.html;
      preview.replaceChildren(panel);
      try { panel.cache = o.citations.cache; } catch { /* the panel is a nicety: the formatted citations stand without it */ }
    } else preview.innerHTML = r.html;
    drawFigures(r.jsFigures);
    // Boxes' own colors and sizes (checked values, set through the CSSOM: allowed under a strict security policy).
    applyBoxStyles(preview);
    applyFigureWidths(preview);
    applyColumnGaps(preview);
    // Comments: the commented words highlighted (in the editor only), and their count in the status line.
    drawComments();
    // Citations, figures, and equations as Tools → Count… counts them (a citation in a caption counts too); citations
    // and figures only where the editor has them on (shownBlocks: a notes editor without them says neither).
    const wc = countWords(), line = wordCountLine(wc), th = wc.things;
    const shown = shownBlocks({ cite, figure, insert: INSERT, citations: th.citations.count, figures: th.figures.count });
    note.hidden = r.formatted || !shown.citations;
    // A compiler that stopped is said wherever the citation block is on, whatever Insert offers.
    if (r.compileError && cite) { note.hidden = false; note.textContent = 'Citations show each work\'s note: the citation compiler stopped (' + r.compileError + ').'; }
    title.textContent = (panel && typeof panel.values().title === 'string' && panel.values().title) || r.title;
    // Unresolved placeholders stay visible until someone finishes them (opens each and chooses its work).
    const kw = window.DRAFT_CITATION?.keyword || 'cite';
    // cite.inator 0.6 placeholders are {cite pending-… | cue:"…" | comment:"…"}; 0.5.1's carried unresolved:.
    const unresolved = (source.value.match(new RegExp(`\\{\\s*${kw}\\s+(?:local:)?pending-[^}]*\\}|\\{\\s*${kw}\\s[^}]*\\bunresolved:`, 'g')) || []).length;
    // Math that doesn't parse, references to missing labels, and labels used twice: counted, and listed on hover.
    const fix = r.crossref || [];
    const n = (k, w) => `${k} ${w}${k === 1 ? '' : 's'}`;
    // Words (counted above by the document's word count settings, wordcount.js); over a limit, "4,212 / 4,000 words",
    // marked, and said once when it goes over.
    const metered = drawMeter(wc);
    if (line.over && overLimit === false && !metered) announce(`Over the word limit: ${line.said}.`);
    overLimit = line.over;
    // Each item its own span (the `status` option turns them on or off), joined by " · ".
    const parts = statusCounts({ words: line.text, citations: shown.citations ? n(th.citations.count, 'citation') : '',
      figures: [shown.figures && n(th.figures.count, 'figure'), th.equations.count && n(th.equations.count, 'equation')].filter(Boolean).join(' · '),
      problems: [unresolved && `${unresolved} unresolved`, fix.length && `${fix.length} to fix`].filter(Boolean).join(' · ') }, STATUS.items);
    counts.replaceChildren(...parts.map((x, i) => el('span', { class: 'di-c-' + x.item, text: (i ? ' · ' : '') + x.text })));
    counts.title = [line.over && `${line.said}.`, ...fix.map(d => d.message)].filter(Boolean).join('\n');
    counts.classList.toggle('di-counts-warn', unresolved > 0 || fix.length > 0 || line.over);
    preview.classList.remove('di-updating'); preview.removeAttribute('aria-busy'); updating.hidden = true;
    renderCost = performance.now() - started;
    for (const done of rendered.splice(0)) done();
    if (sourceFocused() && !holding) followCaret();
    if (pageView === 'pages') pagesSoon();
    if (printTilesItem) printTilesItem.hidden = !largerThanUsual(pageSetup(printSettings()), navigator.language);
  }

  // ---------- Editing text ----------
  // execCommand keeps the browser's undo history; setRangeText is the fallback.
  function replace(start, end, text, select) {
    source.focus();
    source.setSelectionRange(start, end);
    if (source.tidy || !document.execCommand || !document.execCommand('insertText', false, text)) {
      source.setRangeText(text, start, end, 'end');
      source.dispatchEvent(new Event('input'));
    }
    if (select) source.setSelectionRange(start + select[0], start + select[1]);
  }
  // A change the editor makes for a reason (a block form, a file, Import, insert(), Restore): the 'change' event names
  // `why`, and with `detail` the new words get a 'provenance' event of that kind. Returns where they are in the text box.
  function replaceAs(why, start, end, text, select, detail) {
    // Comment-only: the writer's own edits (a block's form, Proofread, a paste, an import) don't reach the text; the
    // editor's comments, and the host's changes (insert(), merges, restores, a reset, a file), do.
    if (COMMENT_ONLY && ['block', 'paste', 'proofread', 'import', 'open-file'].includes(why)) { announce('The text is read only here: only comments can be added.'); return { start, end: start }; }
    feed.flush();   // typing still waiting is reported as typing, first
    // A big change (Import a file, Import citations, Reset, a large paste) gets a version just before and just after.
    const big = auto && (BIG_CHANGES[why] || (why === 'paste' && auto?.isBig(text))) ? whole() : null;
    const tail = source.value.length - end, was = cause;
    cause = why;
    try { replace(start, end, text, select); } finally { cause = was; }
    const range = { start, end: source.value.length - tail };
    if (detail) arrived(why, range, detail);
    if (big != null) aroundBig(BIG_CHANGES[why] || 'paste', big);
    return range;
  }
  // The whole text put back to `text` (a restore, Revert, Discard, the kept changes) as one Undo step, the writer's place
  // kept: only the stretch that differs is replaced, the caret stays by the same words, and the pane stays where it was
  // scrolled. Replacing all of it left the caret at the very end and scrolled there (Randal, 30 Dec 2026).
  function putBack(text) {
    const was = source.value, top = source.scrollTop, caret = source.selectionStart;
    const max = Math.min(was.length, text.length);
    let a = 0, z = 0;
    while (a < max && was[a] === text[a]) a++;
    while (z < max - a && was[was.length - 1 - z] === text[text.length - 1 - z]) z++;
    const low = (t, i) => /[\uDC00-\uDFFF]/.test(t[i] || '');   // never between the two halves of one character
    if (low(was, a) || low(text, a)) a--;
    if (z && (low(was, was.length - z) || low(text, text.length - z))) z--;
    const end = was.length - z, middle = text.slice(a, text.length - z);
    const at = caret <= a ? caret : caret >= end ? caret + text.length - was.length : Math.min(caret, a + middle.length);
    const range = replaceAs('restore', a, end, middle, [at - a, at - a]);
    const keep = () => { source.scrollTop = top; };
    keep();
    // CodeMirror scrolls to the caret when it next measures, so once more after that.
    if (source.tidy) requestAnimationFrame(() => { keep(); requestAnimationFrame(keep); });
    return range;
  }
  // Inline emphasis: the markers go around the words chosen, not the spaces at its ends or a heading's `# ` (#198).
  function wrap(before, after, placeholder) {
    const { selectionStart: a, selectionEnd: b, value } = source;
    const w = inlineWrap(value, a, b, before, after, placeholder);
    replace(w.start, w.end, w.text, w.select);
  }
  // A code span keeps its selection whole: its spaces are its own.
  function wrapCode(before, after, placeholder) {
    const { selectionStart: a, selectionEnd: b, value } = source;
    const inner = value.slice(a, b) || placeholder;
    replace(a, b, before + inner + after, [before.length, before.length + inner.length]);
  }
  function prefixLines(prefix) {
    const v = source.value, a = v.lastIndexOf('\n', source.selectionStart - 1) + 1;
    let b = v.indexOf('\n', source.selectionEnd); if (b < 0) b = v.length;
    const p = i => (typeof prefix === 'function' ? prefix(i) : prefix), lines = v.slice(a, b).split('\n');
    const all = lines.every((l, i) => l.startsWith(p(i)));
    const next = lines.map((l, i) => (all ? l.slice(p(i).length) : p(i) + l)).join('\n');
    replace(a, b, next, [0, next.length]);
  }
  function addImportedWorks(works, records) {
    window.DRAFT_CITATION?.addWorks(works);
    // New works join the records the preview compiles with, so their citations are formatted at once.
    if (o.citations?.cache && records?.length) {
      const have = new Set(o.citations.cache.records.map(r => r.id));
      o.citations.cache = { ...o.citations.cache, records: [...o.citations.cache.records, ...records.filter(r => !have.has(r.id))] };
      chipWords.clear();
    }
    if (source.tidy) source.refresh();   // their chips now read as citations
    render();
  }
  // Replace the article with an opened file, or put it in at the cursor? Resolves 'replace', 'insert', or null.
  function askHow(name, equations) {
    return new Promise(resolve => {
      const replaceB = el('button', { type: 'button', class: 'di-primary', text: 'Replace the article' });
      const insertB = el('button', { type: 'button', class: 'di-quiet', text: 'Insert at the cursor' });
      const cancelB = el('button', { type: 'button', class: 'di-quiet', text: 'Cancel' });
      const ask = el('dialog', { class: 'di-dialog di-ask', 'aria-labelledby': 'di-ask-title' }, [
        el('h2', { id: 'di-ask-title', text: `Bring in ${name}` }),
        el('p', { text: `It's ready${equations ? `, with ${equations} equation${equations === 1 ? '' : 's'}` : ''}. Replace this article with it, or put it in where the cursor is? Either way, Undo takes it out again.` }),
        el('div', { class: 'di-actions' }, [cancelB, insertB, replaceB])]);
      const done = v => { ask.close(); ask.remove(); resolve(v); };
      replaceB.addEventListener('click', () => done('replace'));
      insertB.addEventListener('click', () => done('insert'));
      cancelB.addEventListener('click', () => done(null));
      ask.addEventListener('cancel', e => { e.preventDefault(); done(null); });
      root.append(ask); ask.showModal(); replaceB.focus();
    });
  }
  // A file's suggested changes (Word's tracked changes, Google Docs' suggestions): asked about before the text goes in,
  // all together, since putting the text in either way first would be applying them, or rejecting them, unasked.
  function askSuggestions(name, list, canComment) {
    return new Promise(resolve => {
      const people = [...new Set(list.map(x => x.by))];
      const q = t => `“${String(t).trim()}”`;
      const said = x => (x.kind === 'insert' ? `inserts ${q(x.text)}${x.context.trim() ? ` after “…${x.context.trim().slice(-30)}”` : ''}`
        : x.kind === 'delete' ? `deletes ${q(x.was)}` : `replaces ${q(x.was)} with ${q(x.text)}`);
      const acceptB = el('button', { type: 'button', class: 'di-quiet', text: 'Accept all' });
      const rejectB = el('button', { type: 'button', class: 'di-quiet', text: 'Reject all' });
      const commentB = canComment ? el('button', { type: 'button', class: 'di-quiet', text: 'Keep as suggestions' }) : null;
      const cancelB = el('button', { type: 'button', class: 'di-quiet', text: 'Cancel' });
      const n = list.length;
      const ask = el('dialog', { class: 'di-dialog di-ask di-suggest', 'aria-labelledby': 'di-suggest-title', 'aria-describedby': 'di-suggest-intro' }, [
        el('h2', { id: 'di-suggest-title', text: `Suggested changes in ${name}` }),
        el('p', { id: 'di-suggest-intro', text: `It has ${n} suggested change${n === 1 ? '' : 's'}, by ${people.join(', ')}, not yet accepted in the file. Accept all puts ${n === 1 ? 'it' : 'them'} in the text; Reject all brings in the text as it was before ${n === 1 ? 'it' : 'them'}${canComment ? `; Keep as suggestions brings in the text as it was, with each suggestion marked in its place, to accept or reject here` : ''}.` }),
        el('ul', { class: 'di-suggest-list' }, list.slice(0, 40).map(x => el('li', {}, [el('strong', { text: x.by }), document.createTextNode(' ' + said(x))]))),
        n > 40 ? el('p', { class: 'hint', text: `… and ${n - 40} more.` }) : null,
        canComment ? null : el('p', { class: 'hint', text: 'This editor doesn\'t keep comments in the text, so they can\'t be kept as suggestions here.' }),
        el('div', { class: 'di-actions' }, [cancelB, commentB, rejectB, acceptB].filter(Boolean))]);
      const done = v => { ask.close(); ask.remove(); resolve(v); };
      acceptB.addEventListener('click', () => done('accept'));
      rejectB.addEventListener('click', () => done('reject'));
      commentB?.addEventListener('click', () => done('keep'));
      cancelB.addEventListener('click', () => done(null));
      ask.addEventListener('cancel', e => { e.preventDefault(); done(null); });
      root.append(ask); ask.showModal(); (commentB || rejectB).focus();
    });
  }
  // Comment threads ({comment …}, #143): written into the text where the editor has them (comments aren't turned off);
  // otherwise the file's comments are listed in the import review.
  const commentsHere = () => typeof COMMANDS.comment === 'function';
  // Everything that brings a document in: Import a file, and a host's sources. `load` gives { docx } (a .docx's bytes),
  // { html } (Google Docs' HTML), { markdown }, null (a file this can't read), or { canceled }.
  async function bringIn(name, load) {
    doneMode(false); doneText.textContent = `Bringing in ${name}…`; doneBar.hidden = false; doneBar.classList.add('di-busy'); announce(doneText.textContent);
    const shownAt = performance.now();
    await new Promise(r => setTimeout(r, 30));   // let the message show before the work starts
    let result, got = null;
    const comments = commentsHere() ? 'threads' : 'notes';
    try {
      got = await load();
      if (got?.canceled) { doneBar.classList.remove('di-busy'); doneBar.hidden = true; announce('Nothing brought in.'); return; }
      if (got?.name) name = got.name;
      if (got?.docx) {
        const { docxToMarkdown } = await import('./docx.js');
        // Its pictures are kept like uploads, named after the file so two papers' image1.png can't meet.
        const stem = name.replace(/\.docx$/i, '').toLowerCase().replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '') || 'word';
        const mediaPath = n => `${o.publicFolder}/${stem}-${n.replace(/[^\w.-]+/g, '-')}`;
        const commenters = o.import?.commenters || null, people = peopleOption();
        result = await docxToMarkdown(got.docx, { mediaPath, comments, commenters, people });
        if (result.suggestions.length) {
          doneBar.classList.remove('di-busy');
          const how = await askSuggestions(name, result.suggestions, comments === 'threads');
          if (!how) { doneText.textContent = `${name} wasn't brought in.`; announce(doneText.textContent); return; }
          doneBar.classList.add('di-busy');
          if (how !== 'reject') result = await docxToMarkdown(got.docx, { mediaPath, comments, suggestions: how, commenters, people });
        }
      } else if (got?.html != null) {
        const { googleDocsToMarkdown } = await import('./gdocs-html.js');
        const r = googleDocsToMarkdown(got.html);
        result = { ...r, comments: r.comments.map(t => ({ by: 'A comment', text: t, quote: '', replies: [] })) };
      } else if (got?.markdown != null) result = { markdown: String(got.markdown) };
      else throw new Error('The editor opens Word (.docx), Markdown, and text files.');
    } catch (e) { doneBar.classList.remove('di-busy'); doneMode(false); doneText.textContent = `${name} couldn't be opened: ${e.message}`; doneBar.hidden = false; announce(doneText.textContent); return; }
    let { markdown, notes = [], equations = 0, carried = {}, review = [], media = [], probable = [] } = result;
    doneBar.classList.remove('di-busy');   // waiting on the writer's choice, not on work
    const empty = !source.value.trim();
    // An article with text in it: ask whether the file replaces it or goes in at the cursor.
    const how = empty ? 'replace' : await askHow(name, equations);
    if (!how) { doneText.textContent = `${name} wasn't brought in.`; announce(doneText.textContent); return; }
    doneBar.classList.add('di-busy');
    const all = how === 'replace';
    const at = all ? 0 : source.selectionStart, end = all ? source.value.length : source.selectionEnd;
    // Its own paragraphs: a blank line before and after, unless the article already has one there.
    doneText.textContent = `Bringing in ${name}…`;
    const before = source.value.slice(0, at), after = source.value.slice(end);
    markdown = markdown.replace(/\n+$/, '');
    // The file's Title (and Subtitle) go to the page's title field, when it has one that's empty and the file replaces
    // the article; otherwise they stay at the top of the text.
    const titleSaid = all ? takeTitle(result) : '';
    if (titleSaid) markdown = markdown.slice(titleSaid.length).replace(/^\n+/, '');
    // Its footnotes are numbered from 1: past the article's own, so two [^1]s can't meet; comment ids likewise.
    const taken = Math.max(0, ...[...(before + after).matchAll(/\[\^(\d+)\]/g)].map(m => +m[1]));
    if (taken) markdown = markdown.replace(/\[\^(\d+)\]/g, (m, n) => `[^${+n + taken}]`);
    let store = '';
    const storeAt = markdown.search(/(^|\n\n)\{comment threads\}\n/);
    if (storeAt >= 0) {
      const ids = [...(before + after).matchAll(/\bg([cs])(\d+)\b/g)];
      const shift = Math.max(0, ...ids.map(m => +m[2]));
      if (shift) markdown = markdown.replace(/\b(id:|")g([cs])(\d+)\b/g, (m, lead, k, n) => `${lead}g${k}${+n + shift}`);
      const cut = markdown.search(/(^|\n\n)\{comment threads\}\n/);
      store = markdown.slice(cut).replace(/^\n+/, ''); markdown = markdown.slice(0, cut);
    }
    if (before && !/\n\n$/.test(before)) markdown = (/\n$/.test(before) ? '\n' : '\n\n') + markdown;
    markdown += after ? (/^\n\n/.test(after) ? '' : /^\n/.test(after) ? '\n' : '\n\n') : '\n';
    // With the host's import, each picture is the host's before the text is put in (its path written in the
    // figures); one it couldn't take stays shown from this browser, marked failed, so Save refuses it.
    const pictures = media.map(m => ({ m, picture: new File([m.bytes], m.path.split('/').pop(), { type: m.type }) }));
    const failedPictures = [];
    if (IMAGES.import && pictures.length) {
      doneText.textContent = `Importing ${pictures.length === 1 ? 'its picture' : `its ${pictures.length} pictures`}…`; announce(doneText.textContent);
      const settled = await Promise.allSettled(pictures.map(({ picture }) => importImage(picture)));
      settled.forEach((r, i) => {
        const { m } = pictures[i];
        if (r.status === 'fulfilled') {
          if (r.value.path !== m.path) { markdown = markdown.split(m.path).join(r.value.path); store = store.split(m.path).join(r.value.path); }
          m.imported = true;
        } else { const why = String(r.reason?.message || r.reason || 'no reason given').replace(/[.!?]$/, ''); uploads.set(m.path, { state: 'failed', message: why }); failedPictures.push(`${m.name} (${why})`); }
      });
    }
    for (const { m, picture } of pictures) {
      if (m.imported) continue;
      F.assets[m.path] = URL.createObjectURL(picture);
      if (!F.imageSources.some(s => s.path === m.path)) F.imageSources.push({ label: `${m.name} (from ${name})`, path: m.path });
      if (!IMAGES.import) F.onUpload?.(m.path, picture);
    }
    // Comment threads belong at the very end of the text: with the file put in mid-article, they go after the rest,
    // in the same step (and join the article's own threads, if it has some).
    if (store) {
      const tail = after.replace(/\s+$/, '');
      const own = /\n?\{comment threads\}\n([\s\S]*)\n\{comment end\}$/.exec(tail);
      let joinedStore = store;
      if (own) {
        try {
          const { formatThreads } = await import('./docx.js');
          const mine = JSON.parse(own[1]), theirs = JSON.parse(/\{comment threads\}\n([\s\S]*)\n\{comment end\}/.exec(store)[1]);
          joinedStore = `{comment threads}\n${formatThreads({ ...mine, ...theirs })}\n{comment end}`;
        } catch { own.failed = true; }
      }
      const rest = own && !own.failed ? tail.slice(0, own.index).replace(/\s+$/, '') : tail;
      replaceAs('open-file', at, source.value.length, markdown.replace(/\n+$/, '') + (rest ? '\n\n' + rest.replace(/^\n+/, '') : '') + '\n\n' + joinedStore + '\n', [0, 0], { name, how });
    } else replaceAs('open-file', at, end, markdown, [0, 0], { name, how });
    // The work isn't done until the preview shows it; and long enough to be seen either way (a sign that flashes for
    // a few milliseconds reads as a glitch, not as work).
    await caughtUp();
    await new Promise(r => setTimeout(r, Math.max(0, 350 - (performance.now() - shownAt))));
    doneBar.classList.remove('di-busy');
    const count = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
    const came = [equations && count(equations, 'equation'), carried.footnotes && count(carried.footnotes, 'footnote'),
      carried.tables && count(carried.tables, 'table') + (carried.titles ? ` (${carried.titles} with ${carried.titles === 1 ? 'its title' : 'titles'})` : ''),
      carried.figures && count(carried.figures, 'figure') + (carried.captions ? ` (${carried.captions} with ${carried.captions === 1 ? 'its caption' : 'captions'})` : ''),
      carried.references && count(carried.references, 'cross-reference'), carried.links && count(carried.links, 'link'),
      carried.breaks && count(carried.breaks, 'break'), carried.aligns && count(carried.aligns, 'align block'), carried.comments && count(carried.comments, 'comment')].filter(Boolean);
    doneText.textContent = `${name} brought in${came.length ? `, with ${came.join(', ')}` : ''}.` + (titleSaid ? ' Its title went to the page\'s title.' : '') +
      (notes.length ? ` Not carried over: ${notes.join('; ')}.` : '') + (review.length ? ` To check: ${review.join('; ')}.` : '') +
      (failedPictures.length ? ` Not imported, so Save will refuse ${failedPictures.length === 1 ? 'it' : 'them'} until each is uploaded again or removed: ${failedPictures.join('; ')}.` : '') + ' Undo takes it out again.';
    doneBar.hidden = false; announce(doneText.textContent); checkTyped();
    // What it could only guess at (captions, boxes) a person confirms; what it couldn't carry is listed beside them.
    const { seedFrom } = await import('./caption-review.js');
    const { importNotes } = await import('./import-review.js');
    const listed = importNotes(result, { commentsInText: comments === 'threads' });
    // A page whose title is already filled keeps it: the file's Title stays at the top of the text, and the review
    // offers it ("Use … as the title?") for a person to take or leave.
    const offer = !titleSaid && titleField() && result.title && result.titleBlock ? { title: result.title, subtitle: result.subtitle || '', block: result.titleBlock } : null;
    if (offer) { listed.title = offer; listed.empty = false; }
    captions = probable.length || result.boxes?.length || !listed.empty
      ? { seed: probable.length ? seedFrom(probable) : null, left: new Set(), boxes: result.boxes?.length ? { seed: result.boxes, left: new Set() } : null, notes: listed, message: doneText.textContent }
      : null;
    if (await reviewCount() || listed.comments.length || listed.styles.length || listed.title || listed.page) openReview();
  }
  // The title field the Details panel shows, filled from the file's Title and Subtitle when it's empty: the Markdown
  // they were written as, so it can leave the text, or '' when they stay there.
  const titleField = () => fields?.find(f => f.name === 'title' && (!f.widget || f.widget === 'string')) || null;
  function takeTitle(r, { overwrite = false } = {}) {
    if (!fields || !r.titleBlock || !r.title) return '';
    const field = titleField();
    const subField = fields.find(f => /^(subtitle|sub_title|dek|standfirst)$/.test(f.name) && (!f.widget || f.widget === 'string'));
    const values = panel?.values?.() || {};
    if (!field || (!overwrite && String(values.title ?? '').trim())) return '';
    const v = { title: r.title };
    const lines = r.titleBlock.split('\n\n');
    let said = lines[0];
    if (r.subtitle && subField && lines.length > 1 && (overwrite || !String(values[subField.name] ?? '').trim())) { v[subField.name] = r.subtitle; said = r.titleBlock; }
    let fm = frontMatter || '---\n---\n';
    for (const [k, val] of Object.entries(v)) fm = applyDetail(fm, k, val, Object.prototype.hasOwnProperty.call(values, k));
    frontMatter = fm; drawPanel(); changed('details');
    return said;
  }
  const COMMANDS = {
    bold: () => wrap('**', '**', 'bold text'),
    italic: () => wrap('*', '*', 'italic text'),
    code: () => wrapCode('`', '`', 'code'),
    // In a link already: its dialog, rather than a link inside a link.
    link: () => { const ln = linkHere(); if (ln) { openLink(ln); return; }
      const { selectionStart: a, selectionEnd: b, value } = source; const t = value.slice(a, b) || 'link text';
      replace(a, b, `[${t}](https://)`, [t.length + 3, t.length + 11]); },
    heading: () => prefixLines('## '),
    h1: () => prefixLines('# '),
    h3: () => prefixLines('### '),
    strike: () => wrap('~~', '~~', 'struck text'),
    // Underlining, ++words++: an addition to Markdown (docs/data-contract.md, "The Markdown"); a site renders it as <u>.
    underline: () => wrap('++', '++', 'underlined text'),
    sup: () => wrap('^', '^', 'sup'),
    sub: () => wrap('~', '~', 'sub'),
    codeblock: () => { const { selectionStart: a, selectionEnd: b, value } = source; const t = value.slice(a, b) || 'code';
      const pre = a && value[a - 1] !== '\n' ? '\n\n' : '', md = pre + '```\n' + t + '\n```\n';
      replace(a, b, md, [pre.length + 4, pre.length + 4 + t.length]); },
    rule: () => { const a = source.selectionStart, v = source.value; const md = (a && v[a - 1] !== '\n' ? '\n\n' : '') + '---\n\n'; replace(a, source.selectionEnd, md, [md.length, md.length]); },
    // Breaks for print and PDF, each its own paragraph at the cursor (Insert → Break; not shortcut buttons).
    ...Object.fromEntries(BREAK_KINDS.map(k => ['break-' + k.id, () => {
      const a = source.selectionStart, b = source.selectionEnd, p = breakInsert(source.value, a, b, `{break ${k.id}}`);
      replaceAs('block', a, b, p.text, [p.caret, p.caret], { block: 'break' }); announce(`${k.label} inserted. ${k.hint}${source.tidyOn ? ' Click its chip to change it.' : ''}`);
    }])),
    // Insert → Space… and Line break…: their dialogs, the usual choice ready (Enter puts it in at the cursor).
    space: () => openSpace({ kind: 'space' }),
    'line-break': () => openSpace({ kind: 'line-break' }),
    // Insert → Special character ▸: the hyphen's character at the cursor, in place of a selection.
    ...Object.fromEntries(SPECIAL_INSERTS.map(sp => [sp.id, () => insertSpace(sp.text, sp.label)])),
    // A header or footer block for this section, its own paragraph at the cursor, the cursor on its empty middle line.
    ...Object.fromEntries(SLOTS.map(s => ['slot-' + s.path.replace('.', '-'), () => {
      const open = `{${s.row} ${s.col}}`, a = source.selectionStart, b = source.selectionEnd;
      const p = breakInsert(source.value, a, b, `${open}\n\n{${s.row} end}`), caret = p.text.indexOf(open) + open.length + 1;
      replaceAs('block', a, b, p.text, [caret, caret], { block: 'slot' });
      announce(`${s.label} ${s.row} block inserted for this section: type what it says on the empty line. It shows in Pages layout and print, never in the text.`);
    }])),
    // The table editor: a grid, opened on the table the cursor is in, or for a new one.
    table: async () => {
      const { openTable } = await import('./table-dialog.js');
      openTable({ el, root, getText: () => source.value, getSelection: () => [source.selectionStart, source.selectionEnd], replace: (a, b, t, s) => replaceAs('block', a, b, t, s, { block: 'table' }), announce, focus: () => source.focus() });
    },
    // A footnote: [^n] at the cursor and its line at the end of the article, as one undoable step; the cursor goes to the note.
    footnote: () => {
      // After the selection, never in place of it (a footnote marks words; it doesn't replace them).
      const v = source.value, a = source.selectionEnd, b = a;
      const n = Math.max(0, ...[...v.matchAll(/\[\^(\d+)\]/g)].map(m => +m[1])) + 1;
      const rest = v.slice(b).replace(/\s*$/, ''), md = `[^${n}]` + rest + `\n\n[^${n}]: `;
      replace(a, v.length, md, [md.length, md.length]);
      announce(`Footnote ${n}: type the note.`);
    },
    ul: () => prefixLines('- '),
    ol: () => prefixLines(i => `${i + 1}. `),
    quote: () => prefixLines('> '),
    citation: () => openBlock('citation'),
    figure: () => openBlock('figure'),
    'live-figure': () => openLive(null, { kind: 'live' }),   // the Figure dialog, starting as a live figure
    equation: async () => {
      const { openEquation } = await import('./equation.js');
      openEquation({ el, root, getText: () => source.value, getSelection: () => [source.selectionStart, source.selectionEnd],
        replace: (a, b, t, s) => replaceAs('block', a, b, t, s, { block: 'equation' }), announce, focus: () => source.focus() }, o.math);
    },
    // A Word file (or Markdown, or text) comes in at the cursor, as one undoable step; an empty article is replaced.
    // Its typed citations then show in the banner, ready for Import citations. A host's own sources (Google Docs…,
    // the `import` option) come in the same way (bringIn).
    open: () => {
      const pick = el('input', { type: 'file', accept: '.docx,.md,.markdown,.txt,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/markdown,text/plain', hidden: true });
      pick.addEventListener('change', async () => {
        const file = pick.files[0]; pick.remove();
        if (!file) return;
        bringIn(file.name, async () => (/\.docx$/i.test(file.name) ? { docx: await file.arrayBuffer() }
          : /\.(md|markdown|txt)$/i.test(file.name) || /^text\//.test(file.type) ? { markdown: await file.text() } : null));
      });
      root.append(pick); pick.click();
    },
    ...Object.fromEntries(IMPORT_SOURCES.map((src, i) => ['import-source-' + i, () => bringIn(src.label.replace(/…$/, ''), async () => {
      const got = await src.pick(api);
      if (got == null) return { canceled: true };   // the host's picker was closed: nothing to bring in
      return { ...got, name: got.name || src.label.replace(/…$/, '') };
    })])),
    edit: () => {
      const at = source.selectionStart, b = blockAt(source.value, at);
      if (b) { openBlock(b.kind, b); return; }
      if (mathAt()) { COMMANDS.equation(); return; }
      if (tableAt(source.value, at)) { COMMANDS.table(); return; }
      const brk = breakAt(at);
      if (brk) { editBreak(brk); return; }
      const pass = passageAt(at);
      if (pass) { openAccessDlg(pass); return; }
      const ref = findMath(source.value).find(m => m.kind === 'ref' && at >= m.start && at <= m.end);
      if (ref) { openReference(ref); return; }
      const ln = linkHere();
      if (ln) { openLink(ln); return; }
      const bx = boxHere(at);
      if (bx) editBox(bx);
    },
    // A box around the selected lines, or an empty one at the cursor (box-dialog.js).
    box: () => editBox(null),
    // Align ▸ Left, Center, Right: the block the cursor is in changes its side; otherwise the selected paragraphs (or
    // the cursor's) are wrapped in one. Left is the usual side, except on paper, where text is justified. No alignment
    // takes the block away, keeping its text. Align (the row's button) opens the choice.
    ...Object.fromEntries(ALIGN_SIDES.map(sd => ['align-' + sd.id, () => alignCommand(sd.id)])),
    'align-none': () => alignCommand('none'),
    align: () => (alignPop ? closeAlignMenu(true) : openAlignMenu(alignButton.isConnected && alignButton.getClientRects().length ? { button: alignButton } : {})),
    reference: () => openReference(null),
    access: () => openAccessDlg(null),
    reveals: () => openReveals(),
    'access-summary': () => openSummary(),
    'access-copy': () => downloadCopy(),
    tidy: () => setTidy(!source.tidyOn),
    toolbar: () => setToolbar(root.classList.contains('di-no-toolbar')),
    'toolbar-customize': () => openCustomize(),
    plain: () => setPlain(true),
    'zoom-in': () => zoomBy(1),
    'zoom-out': () => zoomBy(-1),
    'zoom-reset': () => zoomBy(0),
    // The view row's menu buttons: a click (or Down, Up) opens the choice; a second click closes it.
    zoom: ({ last = false, button = null } = {}) => {
      const pane = button === zoomButtons.preview ? 'preview' : button ? 'text' : rowZoomPane();
      if (rowPop?.button === zoomButtons[pane]) closeRowMenu(true); else openZoomMenu(last, pane);
    },
    arrangement: ({ last = false } = {}) => (rowPop?.button === arrangeButton ? closeRowMenu(true) : openArrangeMenu(last)),
    web: () => setPageView('web'),
    pages: () => setPageView(pageView === 'pages' && !annotated ? 'web' : 'pages'),
    annotated: () => setPageView(annotated ? 'web' : 'annotated'),
    'focus-mode': () => setFocusMode(!focusMode),
    // Prose only, for Grammarly: markers, math, and links kept safe (proofread.js). Done writes back as one Undo step.
    proofread: async () => {
      const { openProofread, accessForProofread } = await import('./proofread.js');
      // With access passages, the copy the preview control shows (#195): its wording is prose to change in its sentence.
      const access = ACCESS_ON && hasAccess(source.value) ? accessForProofread(resolveAccess(source.value, viewContext(), ACCESS)) : null;
      openProofread({ el, root, text: source.value, at: source.selectionStart, chips: chipsIn(source.value), getText: () => source.value, access, copyLabel: access ? viewLabel() : null,
        replace: (a, b, t, sel) => replaceAs('proofread', a, b, t, sel, {}), announce, focus: () => source.focus() });
    },
    grammarly: () => setGrammarly(grammarlyItem.getAttribute('aria-checked') !== 'true'),
    'show-resolved': () => setShowResolved(!showResolved),
    'preview-comments': () => setPreviewComments(!previewComments),
    'page-settings': () => openDocDialog({ focus: 'page.size' }),
    import: async () => {
      typed.reviewed = true;
      const { openImport } = await import('./importer.js');
      openImport({ el, root, getText: () => source.value, replace: (a, b, t, s) => replaceAs('import', a, b, t, s, { citations: 'converted' }), announce, focus: () => source.focus(), memory: importMemory,
        recheck: () => checkTyped(),
        // Citations the writer chose to leave as typed count as permission to save with them.
        leftAsTyped: n => { typed.acceptedLeft = n; },
        report: msg => { doneMode(false); doneText.textContent = msg; doneBar.hidden = false; },
        addWorks: addImportedWorks }, o.importer);
    }
  };
  for (const bar of [editBar, previewTools]) bar.addEventListener('click', e => {
    const b = e.target.closest('button[data-cmd]'), id = b?.dataset.cmd;
    if (b && !b.disabled && COMMANDS[id]) { if (id === 'zoom') COMMANDS.zoom({ button: b }); else COMMANDS[id](); }
  });
  // The break on the cursor's line (outside code and other blocks): the Edit button and Ctrl+E open the Break dialog.
  function breakAt(at) {
    const v = source.value, found = blocks(v), inBlock = (a, z) => found.some(b => a < b.end && z > b.start);
    return findBreaks(v, found.inCode).find(p => at >= p.start && at <= p.end && !inBlock(p.start, p.end)) || null;
  }
  // ---------- Access passages, the preview control, copies, and Check anonymity… (access.js, reveals.js) ----------
  // The passage at the cursor: an inline one it's in, or a block whose marker line it's on.
  function passageAt(at) {
    const v = source.value;
    if (!hasAccess(v)) return null;
    return findAccess(v, ACCESS).items.find(it => (it.kind === 'inline' ? at >= it.start && at <= it.end
      : [...it.cases.map(c => c.line), it.otherwise?.line, it.close].some(l => l && at >= l.start && at <= l.end))) || null;
  }
  const accessBridge = () => ({ el, root, getText: () => source.value, getSelection: () => [source.selectionStart, source.selectionEnd],
    replace: (a, b, t, s) => replaceAs('block', a, b, t, s, { block: 'access' }), select: (a, b) => { source.focus(); source.setSelectionRange(a, b); },
    announce, focus: () => source.focus() });
  async function openAccessDlg(passage) {
    const { openAccessDialog } = await import('./access-dialog.js');
    openAccessDialog(accessBridge(), passage, ACCESS, ACCESS_ON ? viewContext() : null);
  }
  async function openAccessFixDlg(chip, passage) {
    const { openAccessFix } = await import('./access-dialog.js');
    openAccessFix(accessBridge(), chip, {
      edit: passage ? () => openAccessDlg(passage) : null,
      apply: fix => {
        if (fix.addValues) return addDocumentValues(fix.addValues);
        if (fix.was != null) return applyPassageFix(fix);
        // Only while the marker is still as it was when the chip was drawn.
        if (`⚠ ${source.value.slice(fix.start, fix.end).replace(/\s*\n\s*/g, ' ').trim()}` !== chip.text) throw new Error('the text there changed');
        replace(fix.start, fix.end, fix.replace, [fix.replace.length, fix.replace.length]);
        return `Changed to ${fix.replace}.`;
      }
    });
  }
  // A passage's fix of form (`mixed`: each marker on a line of its own, or its paragraphs joined), only while the
  // passage is still as it was read. The cursor goes to its first marker. One Undo step.
  function applyPassageFix(fix) {
    if (source.value.slice(fix.start, fix.end) !== fix.was) throw new Error('the text there changed');
    const lead = fix.caret ?? fix.replace.length - fix.replace.trimStart().length;
    replaceAs('block', fix.start, fix.end, fix.replace, [lead, lead], { block: 'access' });
    if (fix.said) return fix.said;
    if (fix.form === 'close') return 'Added {access end}: the passage ends after this paragraph.';
    return fix.form === 'block' ? 'Each marker is now on a line of its own: the passage is a block.' : 'The passage is now one paragraph: it is inline.';
  }
  // The one-click fix "Add bob as an audience in this document" (with `documentValues`): the values go in the
  // document's front matter (`access:`), never silently; they make copies only, never grant access on a server.
  function addDocumentValues(list) {
    if (!DOC_VALUES) throw new Error('this app doesn’t let a document add its own values');
    const add = fm => list.reduce((x, v) => addDocumentValue(x, v.condition, v.value), fm);
    if (fields) {
      frontMatter = add(frontMatter);
      drawPanel(); changed('details');
    } else {
      const old = splitFrontMatter(source.value).frontMatter, next = add(old);
      const at = source.selectionStart + next.length - old.length;
      replace(0, old.length, next);
      source.setSelectionRange(at, at);
    }
    render();
    const said = list.map(v => v.value).join(' and ');
    return `Added ${said} to this document’s access values (its front matter).`;
  }
  // Tools → Access summary…: who reads which words, passage by passage (access-summary.js). Going to a passage leaves a
  // bar over the text that goes back to the same place in the list.
  let summaryBack = null;
  async function openSummary(back = null) {
    if (!ACCESS_ON) return;
    const { openAccessSummary } = await import('./access-summary-dialog.js');
    summaryBack?.remove(); summaryBack = null;
    openAccessSummary(accessBridge(), {
      back, canFix: !COMMENT_ONLY, title: docTitle(),
      read: () => { syncAccess(); return accessSummary(source.value, ACCESS, chipsIn(source.value)); },
      apply: fix => (fix.addValues ? addDocumentValues(fix.addValues) : applyPassageFix(fix)),
      show: (place, from) => {
        source.focus(); source.setSelectionRange(place.start, place.end); source.showFrom?.(place.start);
        const again = el('button', { type: 'button', class: 'di-primary', text: 'Back to the summary' });
        const done = el('button', { type: 'button', class: 'di-quiet', text: 'Done' });
        summaryBack = el('div', { class: 'di-anon-back', role: 'region', 'aria-label': 'Access summary' }, [el('span', { text: `The passage at line ${place.line} is selected.` }), again, done]);
        again.addEventListener('click', () => openSummary(from));
        done.addEventListener('click', () => { summaryBack?.remove(); summaryBack = null; source.focus(); });
        panes.before(summaryBack);
        announce(`Line ${place.line}. Back to the summary is above the text.`);
      }
    });
  }
  // The app's identity terms (`access.identity()`: { names, sites, terms }), and the page's front matter values.
  const identityNow = () => { try { return (typeof ACCESS?.identity === 'function' ? ACCESS.identity() : null) || {}; } catch { return {}; } };
  const frontMatterNow = () => { try { const fm = fields ? frontMatter : splitFrontMatter(source.value).frontMatter; return fm ? readFrontMatter(fm).values : {}; } catch { return {}; } };
  const revealOptions = () => ({ host: ACCESS, identity: identityNow(), frontMatter: frontMatterNow(), works: window.DRAFT_WORKS || [],
    keyword: window.DRAFT_CITATION?.keyword || window.DRAFT_CITATION_KEYWORD || 'cite' });
  // Tools → Check anonymity… is grayed out, saying why, while no copy has anything for it to check (revealsToCheck).
  // Asked when Tools or the command palette opens, never while typing.
  function refreshReveals() {
    if (!revealsItem) return;
    if (summaryItem) {
      syncAccess();
      summaryItem.disabled = !hasSummary(source.value, ACCESS);
      summaryItem.title = summaryItem.disabled ? 'No passages for some readers on this page' : '';
    }
    revealsItem.disabled = !(ACCESS_ON && revealsToCheck(source.value, revealOptions())) && !(SENSITIVE_ON && (privateNow().length || sensitiveNow().failed));
    revealsItem.title = revealsItem.disabled ? 'Nothing on this page to check' : '';
  }
  // The app's names and topics to keep private (`sensitive`), read each time and kept nowhere: not in the page, the
  // store, a version, or the console. `failed`: the app's function threw, or gave something else; the check says so.
  function sensitiveNow() {
    if (!SENSITIVE_ON) return { entries: [], failed: false };
    try {
      const list = typeof o.sensitive === 'function' ? o.sensitive() : o.sensitive;
      return { entries: readSensitive(list), failed: list != null && !Array.isArray(list) };
    } catch { return { entries: [], failed: true }; }
  }
  const privateNow = () => sensitiveFindings(source.value, sensitiveNow().entries, { frontMatter: fields ? frontMatter : '' });
  // The copies that hide the writers (anonymity.js), read again as a document's own values change the declaration.
  const hidingCopies = () => (ACCESS_ON ? anonymityCopies(ACCESS) : []);
  // Where the comment threads aren't kept apart from the text (comments off), an OK lasts only while the page is open.
  let okHere = {};
  const oksNow = () => (COMMENTS_ON ? readOks(full()) : okHere);
  let anonRun = null, anonBack = null;
  async function openReveals(wanted, first = false) {
    if (!ACCESS_ON && !SENSITIVE_ON) return;
    const { openAnonymity, newRun } = await import('./anonymity-dialog.js');
    anonBack?.remove(); anonBack = null;
    const copies = hidingCopies();
    anonRun ||= newRun();
    // The copy asked for (its mark in the preview control), else the one previewed, else where the last run was.
    const previewed = copies.find(c => view[c.condition] === c.value);
    const at = copies.find(c => c.id === wanted) || (anonRun.copy ? null : previewed);
    if (at && at.id !== anonRun.copy) Object.assign(anonRun, { copy: at.id, at: null });
    // Opened afresh, not by Back to the check: a new run, and Cancel goes back only to here.
    if (!anonBackTo || first) { anonRun.skipped.clear(); anonRun.at = null; anonRun.start = null; }
    anonBackTo = false;
    // The app's own findings (`access.findings(copy)`): asked for the copy checked, bound to the text they were made for.
    const host = typeof ACCESS?.findings === 'function' ? async copy => {
      const ctx = { ...viewContext(), ...(copy && { [copy.condition]: copy.value }) }, text = source.value, r = resolveAccess(text, ctx, ACCESS), rev = accessRevision(text, ctx);
      const got = await ACCESS.findings({ text: r.text, context: ctx, revision: rev, conceal: [...r.conceal] });
      const list = hostFindings(got, { segments: r.segments, source: text }, rev).map(f => ({ ...f, id: findingId(text, f, copy?.id) }));
      anonHost.set(copy?.id, { text, list });
      markAnonymitySoon();
      return list;
    } : null;
    openAnonymity(accessBridge(), {
      copies, host, state: anonRun, viewLabel: viewValues, canFix: !COMMENT_ONLY,
      check: copy => {
        const r = ACCESS_ON ? checkCopy(source.value, copy, viewContext(), revealOptions()) : { findings: [], unnamed: false, hides: false };
        return { ...r, findings: [...privateNow(), ...r.findings] };
      },
      conditions: ACCESS_ON, sensitive: SENSITIVE_ON, listFailed: () => sensitiveNow().failed,
      oks: oksNow,
      setOk: (list, on, copy) => {
        let r;
        const { entries, failed } = sensitiveNow();
        if (COMMENTS_ON) r = commentEdit(t => setOks(t, list, on, { copy: copy?.id, by: normalizeActor(o.actor)?.name || '', hide: words => failed || holdsSensitive(words, entries) }));
        else { okHere = { ...okHere }; for (const f of list) if (on) okHere[f.id] = {}; else delete okHere[f.id]; }
        markAnonymitySoon();
        return r || {};
      },
      putOks: oks => {
        if (COMMENTS_ON) commentEdit(t => putOks(t, oks)); else okHere = oks;
        markAnonymitySoon();
      },
      // Out of the dialog to a place in the text, with a bar over it that goes back to where the run was.
      show: f => {
        source.focus(); source.setSelectionRange(f.start, f.end);
        const back = el('button', { type: 'button', class: 'di-primary', text: 'Back to the check' });
        const done = el('button', { type: 'button', class: 'di-quiet', text: 'Stop checking' });
        anonBack = el('div', { class: 'di-anon-back', role: 'region', 'aria-label': 'Checking anonymity' }, [el('span', { text: 'Checking anonymity. Change what you like here.' }), back, done]);
        back.addEventListener('click', () => { anonBackTo = true; openReveals(); });
        done.addEventListener('click', () => { anonRun.start = null; anonBack?.remove(); anonBack = null; source.focus(); });
        panes.before(anonBack);
        announce('The words are selected in the text. Back to the check is above the text.');
      }
    });
  }
  let anonBackTo = false;
  // What the app's own check last found for each copy: counted by the mark while the text is still the one it was for.
  const anonHost = new Map();
  // A condition's mark, beside the preview control: whether its copy that hides the writers has anything left to
  // look at, whichever copy is previewed. Worked out after a pause in typing, and as the panel opens.
  let accessWanted = false, anonAny = false, anonTimer = 0;
  // The control shows for a page with passages or problems, and one whose writers show.
  function showAccessBar() {
    if (!accessBar) return;
    const on = accessWanted || anonAny || (privateMark && !privateMark.hidden);
    accessBar.hidden = !on;
    if (!on) openAccessPanel(false);
    showPreviewBar();
  }
  function markAnonymitySoon() { clearTimeout(anonTimer); anonTimer = setTimeout(markAnonymity, 400); }
  function markPrivate() {
    if (!privateMark) return;
    const { failed } = sensitiveNow(), oks = oksNow(), list = failed ? [] : privateNow(), left = list.filter(f => !Object.hasOwn(oks, f.id)).length;
    privateMark.hidden = !failed && !list.length;
    privateMark.dataset.state = failed || left ? 'left' : 'clear';
    privateMark.textContent = failed ? '⚠ Private words not checked' : left ? `⚠ ${left} private word${left === 1 ? '' : 's'}` : '✓ Private words checked';
    privateMark.title = `${failed ? 'The app’s list of names and topics couldn’t be read' : left ? `${left} place${left === 1 ? ' has a name or topic' : 's have names or topics'} the app asks to keep private, whichever copy is previewed` : 'Every name or topic the app asks to keep private is marked OK'}. Click to open Check anonymity.`;
    privateMark.setAttribute('aria-label', privateMark.title);
    if (privateBar) { privateBar.hidden = privateMark.hidden; showPreviewBar(); }
  }
  function markAnonymity() {
    clearTimeout(anonTimer);
    if (root.isConnected) markPrivate();
    if (!accessBar || !root.isConnected) return;
    const oks = oksNow(), opts = revealOptions(), copies = hidingCopies().map(c => {
      const st = anonymityStatus(source.value, c, viewContext(), opts, oks), app = anonHost.get(c.id), more = app?.text === source.value ? app.list : [];
      return { ...c, total: st.total + more.length, left: st.left + more.filter(f => !Object.hasOwn(oks, f.id)).length, unnamed: st.unnamed, asked: app?.text === source.value };
    });
    anonAny = copies.some(c => c.total > 0);
    for (const m of accessMarks.querySelectorAll('.di-anon-mark')) {
      const mine = copies.filter(c => c.condition === m.dataset.condition);
      m.hidden = !mine.length || !source.value.trim();
      if (m.hidden) continue;
      const left = mine.reduce((s, c) => s + c.left, 0), worst = mine.find(c => c.left) || mine.find(c => c.unnamed) || mine[0], who = mine.map(c => c.label).join(' and ');
      const state = left ? 'left' : worst.unnamed ? 'unnamed' : 'clear';
      m.dataset.state = state; m.dataset.copy = worst.id;
      m.textContent = left ? `⚠ ${left} to check` : state === 'unnamed' ? '⚠ No author name' : '✓ Nothing left to check';
      const why = left ? `${left} place${left === 1 ? '' : 's'} could show ${who} readers who wrote this` : state === 'unnamed' ? `No writer’s name is known, so the ${who} copy wasn’t checked for names` : `Nothing left that could show ${who} readers who wrote this${typeof ACCESS.findings === 'function' && !mine.every(c => c.asked) ? ' (the app’s own check runs when you open it)' : ''}`;
      m.title = `${why}. Click to open Check anonymity.`; m.setAttribute('aria-label', m.title);
    }
    showAccessBar();
  }
  // File → Download this copy (.md): the preview control's copy, the body only (front matter and comments left out).
  function downloadCopy() {
    feed.flush();
    const r = accessCopy(full(), viewContext(), ACCESS);
    if (r.problems.length) {
      saved.textContent = `This copy wasn’t made: ${r.problems.length === 1 ? 'an access passage can’t' : `${r.problems.length} access passages can’t`} be read (the preview control and Tools → Check anonymity… list ${r.problems.length === 1 ? 'it' : 'them'}). Saving still keeps the exact text.`;
      announce(saved.textContent); return;
    }
    const tag = Object.values(view).join('-');
    download(exportName({ slug: o.slug, title: docTitle() }, 'md').replace(/\.md$/, `-${tag || 'copy'}.md`), r.text, 'text/markdown;charset=utf-8');
  }
  // Print and export are refused while any access passage can't be read (fails closed): true, and says why.
  function accessBlocked(what) {
    if (!hasAccess(source.value) && !CAT.problems.length) return false;
    const n = resolveAccess(source.value, viewContext(), ACCESS).problems.length;
    if (!n) return false;
    saved.textContent = `${what} not made: ${n === 1 ? 'an access passage can’t' : `${n} access passages can’t`} be read, so this copy could hold the wrong words. Fix ${n === 1 ? 'it' : 'them'} first ("Previewing: …" over the preview says where). Saving still keeps the exact text.`;
    announce(saved.textContent);
    return true;
  }
  // Change the preview control's values (one or more conditions); the preview, counts, and Pages follow.
  function setView(next, quiet) {
    for (const [k, v] of Object.entries(next)) {
      const c = CAT.conditions.get(k);
      if (!c || !c.values.has(v)) throw new RangeError(`No value '${v}' for '${k}'.`);
      view[k] = v;
      const sel = accessSelects.get(k);
      if (sel && sel.value !== v) sel.value = v;
    }
    if (accessBar) accessToggleLabel();
    root.dataset.access = Object.entries(view).map(([k, v]) => `${k}:${v}`).join(' ');
    render();
    if (!quiet) announce(`Preview: ${viewLabel()}.`);
  }
  function showAccess(r) {
    if (!accessBar) { if (privateMark) markAnonymitySoon(); return; }
    syncAccess();
    accessToggleLabel();
    const problems = r.access || [];
    const n = problems.length;
    accessTrouble.textContent = n ? `${n === 1 ? 'One passage' : `${n} passages`} can’t be read and ${n === 1 ? 'is' : 'are'} left out; print and export wait until ${n === 1 ? 'it is' : 'they are'} fixed.` : '';
    accessTrouble.hidden = !n;
    accessBar.classList.toggle('di-access-trouble', n > 0);
    // The control shows only for a page with passages or problems (#197); the copy it chose stays chosen meanwhile.
    const any = hasAccess(source.value) || n > 0 || CAT.problems.length > 0;
    accessWanted = any; showAccessBar(); markAnonymitySoon();
    const res = any && hasAccess(source.value) ? resolveAccess(source.value, viewContext(), ACCESS) : { matches: [] };
    const lineAt = at => source.value.slice(0, Math.max(0, at)).split('\n').length;
    // One line per passage, a button that goes to it in the text:
    //   Line 3: “An earlier study” because audience is Reviewer
    //   Line 14: nothing shown, because no case matched and there is no otherwise
    // `words` is the line's text, or its parts (strings and nodes: the quoted wording in its highlight).
    const goLine = (at, words) => {
      const b = el('button', { type: 'button', class: 'di-access-go' }, words);
      b.addEventListener('click', () => { openAccessPanel(false); source.focus(); source.setSelectionRange(at, at); announce(`Line ${lineAt(at)}.`); });
      return el('li', {}, [b]);
    };
    accessWordingList.replaceChildren(...res.matches.map(({ item, choice }) => {
      const raw = choice.option ? choice.option.value : choice.part ? source.value.slice(choice.part.start, choice.part.end) : '', words = readableWording(raw, chipsIn(raw));
      const because = choice.because || String(choice.why || '').replace(/\.$/, '');
      const at = `Line ${lineAt(item.start)}: `;
      if (choice.kind === 'omitted') return goLine(item.start, `${at}left out, because ${because}`);
      if (choice.kind === 'none' || !words) return goLine(item.start, `${at}nothing shown, because ${because}`);
      // What this copy fills in, in a highlight (Randal, 30 Dec 2026: the color goes here, never in the preview).
      return goLine(item.start, [at, '“', el('span', { class: 'di-access-words', text: words }), `” because ${because}`]);
    }));
    accessWordingSum.textContent = `Wording in this copy (${res.matches.length} ${res.matches.length === 1 ? 'passage' : 'passages'})`;
    accessWording.hidden = !res.matches.length;
    // Fixes of form are found in the text as it is (the preview's problems are read from the copy's own text).
    const fixable = p => ['mixed', 'unclosed', 'order'].includes(p.code);
    const fixesHere = problems.some(fixable) ? findAccess(source.value, ACCESS).problems.filter(fixable) : [];
    accessProblemList.replaceChildren(...problems.map(p => {
      const msg = String(p.message).replace(/\s*Rewrite it as [\s\S]*$/, '').replace(/\.$/, '');
      if (!Number.isInteger(p.start)) return el('li', { text: msg });
      const li = goLine(p.start, `${p.line ? `Line ${p.line}: ` : ''}${msg}`);
      // A passage of mixed form, or never closed: its fix, here as on its chip and in the Access dialog.
      const fix = fixable(p) && (fixesHere.find(q => q.message === p.message && q.line === p.line) || fixesHere.find(q => q.message === p.message))?.fix;
      if (fix?.was != null) {
        const b = el('button', { type: 'button', class: 'di-access-fix-go', text: fix.label });
        b.addEventListener('click', () => { openAccessPanel(false); try { announce(applyPassageFix(fix)); } catch (e) { announce(`Not changed: ${e?.message || e}`); } source.focus(); });
        li.append(' ', b);
      }
      return li;
    }));
    accessProblemSum.textContent = `${n === 1 ? 'One passage' : `${n} passages`} can’t be read`;
    accessProblemBox.hidden = !n;
  }
  // The box the cursor is in (its opening or end line, or its text): the last thing Edit opens, so a citation or a
  // figure inside a box opens first.
  const boxHere = at => boxAt(source.value, at, { presets: BOX_PRESETS });
  async function editBox(found) {
    const { openBox } = await import('./box-dialog.js');
    openBox({ el, root, getText: () => source.value, getSelection: () => [source.selectionStart, source.selectionEnd],
      replace: (a, b, t, s) => replaceAs('block', a, b, t, s, { block: 'box' }), announce, focus: () => source.focus() }, found, { presets: BOX_PRESETS });
  }
  // Put in a typographic character or tag at the cursor, in place of a selection.
  function insertSpace(text, label) {
    const a = source.selectionStart, b = source.selectionEnd;
    replace(a, b, text, [text.length, text.length]);
    announce(`${label.replace(/…$/, '')} inserted.${source.tidyOn ? ' Click its chip to change it.' : ''}`);
  }
  // A typographic chip's stretch as its dialog needs it (spaces.js's finders), with its text as it is now.
  function typoFound(v, chip) {
    const inCode = codeFinder(v);
    const f = chip.kind === 'space' ? findSpaces(v, inCode).find(x => x.start === chip.from)
      : chip.kind === 'line-break' ? findLineBreaks(v, inCode).find(x => x.start === chip.from)
      : findTypoChars(v, inCode).find(x => x.start === chip.from);
    return f ? { ...f, kind: chip.kind, raw: v.slice(f.start, f.end) } : null;
  }
  // The Space, Line break, or Hyphen dialog (space-dialog.js): a chip changed in place (`found`), or a new one.
  async function openSpace({ kind, found = null }) {
    const d = await import('./space-dialog.js');
    const bridge = { el, root, getText: () => source.value, announce, focus: () => source.focus(),
      replace: (a, b, t, sel) => replaceAs('block', a, b, t, sel, { block: 'space' }), insert: (text, label) => insertSpace(text, label) };
    if (kind === 'line-break') d.openLineBreakDialog(bridge, { found });
    else if (HYPHEN_KINDS.includes(kind)) d.openHyphenDialog(bridge, { found });
    else if (SPACE_KINDS.includes(kind)) d.openSpaceDialog(bridge, { found });
  }
  // Format → Align ▸ (align.js): change the side of the block the cursor is in, or wrap the selected paragraphs.
  const alignHere = (at, z = at) => findAligns(source.value, { boxes: findBoxes(source.value, { presets: BOX_PRESETS }).boxes }).aligns.find(x => at >= x.start && z <= x.end) || null;
  function alignCommand(side) {
    const [a, b] = [source.selectionStart, source.selectionEnd], here = alignHere(a, b);
    if (side === 'none') {
      if (!here) { announce('No aligned text here: nothing to take away.'); return; }
      const r = alignRemove(source.value, here);
      replaceAs('block', r.start, r.end, r.text, [r.map(a) - r.start, r.map(b) - r.start], { block: 'align' });
      announce('No alignment: the block is gone, its text kept. Undo puts it back.');
      return;
    }
    const said = ALIGN_SIDES.find(x => x.id === side).said;
    if (here) {
      const line = writeAlignOpen(here.open.line, side);
      if (line === here.open.line.raw) { announce(`Already ${said}.`); return; }
      const was = here.open.line.raw, at = p => (p > here.open.end ? p - here.open.start + line.length - was.length : Math.min(Math.max(0, p - here.open.start), line.length));
      replaceAs('block', here.open.start, here.open.end, line, [at(a), at(b)], { block: 'align' });
      announce(`Now ${said}.`);
      return;
    }
    const ins = alignInsert(source.value, a, b, side);
    replaceAs('block', ins.start, ins.end, ins.text, ins.caret, { block: 'align' });
    announce(ins.around ? `The whole ${ins.around === 'quote' ? 'block quote' : 'list'} is ${said} (aligned text can’t go inside one).`
      : `${said.replace(/^./, c => c.toUpperCase())}: the text between {align ${side}} and {align end}.`);
  }
  // ---------- Align: one control ----------
  // The row's Align button, an align block's chip (click, or Enter just before it), and the menus (Format → Align ▸,
  // the context menu's) all offer the same choice: Left, Center, Right, and No alignment, the current one checked. The
  // button and the chip open it as a menu (the WAI-ARIA menu button pattern): Up, Down, Home, End, and a letter move;
  // Enter, Space, or a click chooses; Escape goes back to the button; Tab leaves.
  const ALIGN_CHOICES = [...ALIGN_SIDES.map(s => ({ id: s.id, label: s.label })), { id: 'none', label: 'No alignment' }];
  /** The side of the block the selection is in: left, center, right, unknown (a side align.js doesn't know), or none. */
  const alignSideNow = () => { const b = alignHere(source.selectionStart, source.selectionEnd); return b ? b.side || 'unknown' : 'none'; };
  function updateAlign() {
    const side = alignSideNow(), choice = ALIGN_CHOICES.find(c => c.id === side);
    const path = ICONS[side === 'none' || side === 'unknown' ? 'align' : 'align-' + side];
    alignButton.querySelector('path')?.setAttribute('d', path);
    const now = choice ? choice.label.toLowerCase() : 'a side this editor doesn’t know';
    alignButton.setAttribute('aria-label', `Align: ${side === 'none' ? 'none' : now}`);
    alignButton.title = `${REG.get('align').title} (now: ${side === 'none' ? 'no alignment' : now})`;
    for (const c of ALIGN_CHOICES) menuItems['align-' + c.id]?.setAttribute('aria-checked', String(c.id === side));
  }
  let alignPop = null;
  const outsideAlign = e => { if (alignPop && !alignPop.menu.contains(e.target) && !alignPop.button?.contains(e.target)) closeAlignMenu(false); };
  const dropAlign = () => closeAlignMenu(false);
  function closeAlignMenu(refocus) {
    if (!alignPop) return;
    const { menu, button } = alignPop; alignPop = null;
    menu.remove();
    release(document, 'pointerdown', outsideAlign, true);
    release(window, 'resize', dropAlign); release(window, 'blur', dropAlign);
    alignButton.setAttribute('aria-expanded', 'false');
    if (refocus) (button || source).focus();
  }
  /**
   * Open the choice: below the row's button (`button`), or at the caret, for a chip (`chip`: findAligns' entry, the
   * caret already on its line), which adds Select the text inside. `last`: focus the last item (Up on the button).
   */
  function openAlignMenu({ button = null, chip = null, last = false } = {}) {
    closeAlignMenu(false); closeMenu(false); closeContextMenu(false);
    const side = alignSideNow();
    const items = ALIGN_CHOICES.map(c => el('button', { type: 'button', role: 'menuitemradio', tabindex: '-1', 'data-align': c.id, 'aria-checked': String(c.id === side) },
      [el('span', { text: c.label })]));
    const select = chip && el('button', { type: 'button', role: 'menuitem', tabindex: '-1', 'data-align': 'select' }, [el('span', { text: 'Select the text inside' })]);
    const menu = el('div', { class: 'di-menu di-context-menu di-align-menu', role: 'menu', tabindex: '-1', 'aria-label': chip ? 'Aligned text' : 'Align' },
      [...items, ...(select ? [sep(), select] : [])]);
    root.append(menu);
    alignPop = { menu, button };
    if (button) button.setAttribute('aria-expanded', 'true');
    const r = button ? button.getBoundingClientRect() : null, point = r ? { x: r.left, y: r.bottom + 2 } : caretPoint();
    const w = menu.offsetWidth, h = menu.offsetHeight, W = document.documentElement.clientWidth, H = document.documentElement.clientHeight;
    menu.style.left = Math.max(4, Math.min(point.x, W - w - 4)) + 'px';
    menu.style.top = Math.max(4, point.y + h > H - 4 ? Math.max(4, (r ? r.top - 2 : point.y) - h) : point.y) + 'px';
    const list = () => [...menu.querySelectorAll('[role^=menuitem]')];
    (last ? list().at(-1) : list().find(x => x.getAttribute('aria-checked') === 'true') || list()[0]).focus();
    menu.addEventListener('keydown', e => {
      const l = list(), i = l.indexOf(document.activeElement);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); l[i < 0 ? 0 : (i + (e.key === 'ArrowDown' ? 1 : l.length - 1)) % l.length].focus(); }
      else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); l[e.key === 'Home' ? 0 : l.length - 1].focus(); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeAlignMenu(true); }
      else if (e.key === 'Tab') closeAlignMenu(false);
      else if (e.key.length === 1 && /\S/.test(e.key)) {
        const k = e.key.toLowerCase(), next = [...l.slice(i + 1), ...l.slice(0, i + 1)].find(b => b.textContent.trim().toLowerCase().startsWith(k));
        if (next) { e.preventDefault(); next.focus(); }
      }
    });
    menu.addEventListener('contextmenu', e => e.preventDefault());
    menu.addEventListener('click', e => {
      const b = e.target.closest('[data-align]'); if (!b) return;
      const what = b.dataset.align;
      closeAlignMenu(false);
      if (what === 'select') {
        const al = alignHere(source.selectionStart);
        if (al) { const to = al.inner.start; source.setSelectionRange(to, Math.max(to, al.inner.end - 1)); }
        source.focus();
        announce('The aligned text, selected.');
        return;
      }
      alignCommand(what);
      updateAlign();
      (button || source).focus();
    });
    hold(document, 'pointerdown', outsideAlign, true);
    hold(window, 'resize', dropAlign); hold(window, 'blur', dropAlign);
  }
  const editBreak = brk => openBreak({ el, root, getText: () => source.value, replace: (a, b, t, s) => replaceAs('block', a, b, t, s, { block: 'break' }), announce, focus: () => source.focus() }, brk);
  // ---------- Comments (comments.js, comments-dialog.js) ----------
  // Every change goes through commentEdit: comments.js works on the whole text (the text box and the threads kept
  // beside it); the text box gets only the change to its own words (one undoable step), and the threads are kept
  // again. Undo in the text undoes anchors only: a thread whose anchors are undone shows in the list as having lost
  // its words, to delete or keep.
  // View → Show resolved comments (off) and Show comments in preview (on), kept for the session (sessionStorage).
  const SESSION_VIEW = 'draft.inator:comments-view';
  const viewKept = () => { try { return JSON.parse(sessionStorage.getItem(SESSION_VIEW) || '{}') || {}; } catch { return {}; } };
  const keepView = () => { try { sessionStorage.setItem(SESSION_VIEW, JSON.stringify({ resolved: showResolved, preview: previewComments })); } catch { /* not kept */ } };
  let showResolved = viewKept().resolved === true, previewComments = viewKept().preview !== false;
  function setShowResolved(on, quiet) {
    showResolved = !!on;
    showPressed('show-resolved', showResolved);
    keepView();
    if (source.tidy) source.refresh?.();
    if (!quiet) { render(); announce(showResolved ? 'Resolved comments shown.' : 'Resolved comments hidden.'); }
  }
  function setPreviewComments(on, quiet) {
    previewComments = !!on;
    showPressed('preview-comments', previewComments);
    keepView();
    if (!quiet) { render(); hideHover(); announce(previewComments ? 'Comments shown in the preview.' : 'No comments in the preview: the text reads clean.'); }
  }
  // Whose comments the preview highlights: Web's as the writer asks (Show comments in preview), Annotated's always, and
  // Print's never, since it is the page as it prints.
  const marksShown = () => printingNotes || (pageView === 'web' ? previewComments : annotated);
  let printingNotes = false;
  // ---------- Annotated: comments beside the page (comment-notes.js) ----------
  // Each page is drawn smaller inside its own paper, and its notes stand in the margin that leaves, each with a line to
  // its words (Randal, 1 Jan 2027). The notes and lines are over the preview's pane, so nothing of them is in an export.
  // Only threads whose words are highlighted in this copy.
  const notesEl = el('aside', { class: 'di-margin-notes', 'aria-label': 'Comments beside the page', hidden: true }), linesEl = linesNode(document);
  const hoverEl = el('div', { class: 'di-margin-note di-hover-note', 'aria-hidden': 'true', hidden: true });
  readPane.append(linesEl, notesEl, hoverEl);
  let notesFrame = 0, notesDrawn = '';
  const NOTE_WIDTH = 190;   // the least a note is wide: a smaller page gives its notes more of the paper
  function drawNotes() {
    if (!COMMENTS_ON) return;
    const byId = new Map((annotated && hasComments(full()) ? threadsNow() : []).map(t => [t.id, t]));
    const list = byId.size ? shownIds(sheetsEl).filter(x => byId.has(x.id)).map(x => byId.get(x.id)) : [];
    const key = JSON.stringify(list.map(t => [t.id, t.messages, t.open, t.urgent, t.resolved]));
    if (key !== notesDrawn) {
      notesDrawn = key;
      const at = notesEl.contains(document.activeElement) ? document.activeElement.closest('.di-margin-note')?.dataset.diComment : null, bridge = commentBridge();
      notesEl.replaceChildren(...list.map(t => noteNode(bridge, t)));
      if (at) (notesEl.querySelector(`[data-di-comment="${CSS.escape(at)}"] button`) || readPane).focus({ preventScroll: true });
    }
    notesEl.hidden = !list.length;
    linesEl.classList.toggle('di-lines-off', !list.length);
    if (annotated && sheetsEl.firstElementChild) { frameSheets(sheetsEl, notesShare()); fitPages(); }
    placeNotes();
    return list.length;
  }
  // How much of the paper's width the notes have now: enough to read, however small the page is drawn.
  function notesShare() {
    // The narrowest page decides, as drawn (fitPages fits the widest: a section can lie on its side).
    const widths = [...sheetsEl.querySelectorAll('.di-sheet')].map(s => s.offsetWidth);
    const wide = widths.length ? Math.min(...widths) * Math.min(1, pagesHost.clientWidth / Math.max(1, ...widths)) : pagesHost.clientWidth;
    return Math.min(0.45, Math.max(NOTES_SHARE, (NOTE_WIDTH + 24) / Math.max(1, wide)));
  }
  function placeNotes() {
    cancelAnimationFrame(notesFrame);
    if (notesEl.hidden) return;
    notesFrame = requestAnimationFrame(() => {
      if (notesEl.hidden || !readPane.clientWidth) return;
      const marks = new Map(shownIds(sheetsEl).map(x => [x.id, x.mark])), papers = [...sheetsEl.querySelectorAll('.di-noted')];
      if (!papers.length) return;
      const on = new Map(papers.map(p => [p, []]));
      for (const n of notesEl.children) { const m = marks.get(n.dataset.diComment); on.get(m?.closest('.di-noted'))?.push({ n, m }); }
      // Everything below is measured from the top left of what the pane scrolls.
      const box = readPane.getBoundingClientRect(), X = x => x - box.left - readPane.clientLeft + readPane.scrollLeft, Y = y => y - box.top - readPane.clientTop + readPane.scrollTop;
      const first = papers[0].getBoundingClientRect(), edge = X(papers[0].querySelector('.di-sheet').getBoundingClientRect().right), left = Math.round(edge + 16);
      notesEl.style.setProperty('left', `${left}px`);
      notesEl.style.setProperty('width', `${Math.floor(X(first.right) - left - 8)}px`);
      // A page that lies the other way from the first has its notes at its own edge.
      const spot = new Map(papers.map(p => {
        const r = p.getBoundingClientRect(), e = X(p.querySelector('.di-sheet').getBoundingClientRect().right), l = Math.round(e + 16);
        return [p, Math.abs(e - edge) < 1 ? { edge, left } : { edge: e, left: l, width: Math.floor(X(r.right) - l - 8) }];
      }));
      for (const [paper, list] of on) for (const { n } of list) {
        const at = spot.get(paper);
        n.style.setProperty('left', at.width ? `${at.left - left}px` : ''); n.style.setProperty('width', at.width ? `${at.width}px` : ''); n.style.setProperty('right', at.width ? 'auto' : '');
      }
      for (const list of on.values()) for (const x of list) x.height = x.n.offsetHeight;
      // More notes than a page's paper holds: the paper goes on below the page, so every one is beside its own page.
      const GAP = 10, z = first.width / papers[0].offsetWidth || 1;
      let grew = false;
      for (const [paper, list] of on) {
        const need = list.reduce((s, x) => s + x.height + GAP, GAP) / z, want = need > paper.querySelector('.di-sheet').offsetHeight ? `${Math.ceil(need)}px` : '';
        if (paper.style.height !== want) { paper.style.setProperty('height', want); grew = true; }
      }
      if (grew) fitPages();
      const lines = [];
      for (const [paper, list] of on) {
        const own = spot.get(paper), p = paper.getBoundingClientRect(), at = list.map(({ m }) => m.getClientRects()[0] || m.getBoundingClientRect());
        const tops = stackNotes(list.map((x, i) => ({ at: Y(at[i].top), height: x.height })), { gap: GAP, top: Y(p.top) + GAP, bottom: Y(p.bottom) - GAP });
        list.forEach(({ n }, i) => {
          n.style.setProperty('top', `${Math.round(tops[i])}px`);
          lines.push({ id: n.dataset.diComment, urgent: n.classList.contains('di-note-urgent'), d: linePath({ x: X(at[i].right), y: Y(at[i].bottom) }, own.edge, { x: own.left, y: Math.round(tops[i]) + 16 }) });
        });
      }
      drawLines(linesEl, lines);
    });
  }
  // A note, its line, and its words light up together.
  function lightNote(id) {
    for (const m of [...sheetsEl.querySelectorAll('.di-comment-mark'), ...notesEl.children, ...linesEl.children]) m.classList.toggle('di-comment-on', !!id && m.dataset.diComment === id);
  }
  notesEl.addEventListener('click', e => {
    const id = e.target.closest('.di-margin-note')?.dataset.diComment;
    if (!id || e.target.closest('a') || window.getSelection()?.toString()) return;
    e.target.closest('.di-margin-note').querySelector('button')?.focus({ preventScroll: true });   // Safari doesn't focus a clicked button: closing the thread comes back here
    openComment(id);
  });
  const markOf = e => e.target.closest?.('.di-comment-mark:not(.di-comment-quiet), .di-comment-point:not(.di-comment-quiet)');
  for (const [on, off] of [['pointerover', 'pointerleave'], ['focusin', 'focusout']]) {
    const over = e => lightNote((e.target.closest?.('.di-margin-note') || markOf(e))?.dataset.diComment);
    for (const r of [notesEl, sheetsEl]) { r.addEventListener(on, over); r.addEventListener(off, () => lightNote(null)); }
  }
  // ---------- Web: a comment shows while its words are pointed at, or focused ----------
  // The pointer can move onto it (to read or select); Escape puts it away (WCAG 1.4.13). Not announced: the words' own
  // name says whose comment it is and what it says, and Enter or a click opens the thread.
  let hoverTimer = 0;
  function hideHover() { clearTimeout(hoverTimer); hoverEl.hidden = true; }
  function showHover(mark) {
    const id = mark.dataset.diComment, t = pageView === 'web' && previewComments && mark.isConnected && threadsNow().find(x => x.id === id);
    if (!t) { hideHover(); return; }
    clearTimeout(hoverTimer);
    hoverEl.dataset.diComment = id;
    hoverEl.classList.toggle('di-note-urgent', !!t.urgent && t.open);
    hoverEl.replaceChildren(...noteNode(commentBridge(), t, { full: true }).childNodes);
    hoverEl.hidden = false;
    const box = readPane.getBoundingClientRect(), r = mark.getClientRects()[0] || mark.getBoundingClientRect(), h = hoverEl.offsetHeight;
    const up = r.bottom + 6 + h > box.bottom && r.top - 6 - h > box.top;   // above the words where there is no room below them
    hoverEl.style.setProperty('left', `${Math.round(Math.max(8, Math.min(r.left - box.left, readPane.clientWidth - hoverEl.offsetWidth - 8)))}px`);
    hoverEl.style.setProperty('top', `${Math.round((up ? r.top - 6 - h : r.bottom + 6) - box.top - readPane.clientTop + readPane.scrollTop)}px`);
  }
  const later = (fn, ms) => { clearTimeout(hoverTimer); hoverTimer = setTimeout(fn, ms); };
  preview.addEventListener('pointerover', e => { if (e.pointerType === 'touch') return; const m = markOf(e); if (m) later(() => showHover(m), 120); else if (!hoverEl.hidden) later(hideHover, 200); else clearTimeout(hoverTimer); });
  preview.addEventListener('pointerleave', () => later(hideHover, 200));
  hoverEl.addEventListener('pointerenter', () => clearTimeout(hoverTimer));
  hoverEl.addEventListener('pointerleave', () => later(hideHover, 200));
  hoverEl.addEventListener('click', e => { const id = hoverEl.dataset.diComment; if (!e.target.closest('a') && !window.getSelection()?.toString()) { hideHover(); openComment(id); } });
  preview.addEventListener('focusin', e => { const m = markOf(e); if (m?.matches(':focus-visible')) showHover(m); });
  preview.addEventListener('focusout', hideHover);
  hold(document, 'keydown', e => { if (e.key === 'Escape' && !hoverEl.hidden) { e.preventDefault(); e.stopPropagation(); hideHover(); } }, true);
  cleanups.push(() => cancelAnimationFrame(notesFrame));
  if (window.ResizeObserver && COMMENTS_ON) {   // pictures arriving, a wider pane: the words move, and their notes with them
    let wide = 0;
    const watch = new ResizeObserver(() => { const w = readPane.clientWidth; if (w !== wide) { wide = w; hideHover(); drawNotes(); } else placeNotes(); });
    for (const n of [readPane, sheetsEl]) watch.observe(n);
    cleanups.push(() => watch.disconnect());
  }
  const COMMENTER = 'draft.inator:commenter';
  function writable(fn) {
    if (!COMMENT_ONLY) return fn();
    if (source.tidy) source.setReadOnly?.(false); else source.readOnly = false;
    try { return fn(); } finally { if (source.tidy) source.setReadOnly?.(true); else source.readOnly = true; }
  }
  function commentEdit(fn) {
    let r;
    try { r = fn(full()); } catch (e) { return { error: e.message }; }
    if (!r || r.error) return r || { error: 'Nothing changed.' };
    const next = splitStore(r.text), was = source.value, body = next.body;
    const storeChanged = next.store !== commentStore;
    commentStore = next.store;
    if (body !== was) {
      let a = 0; while (a < was.length && a < body.length && was[a] === body[a]) a++;
      let z = 0; while (z < was.length - a && z < body.length - a && was[was.length - 1 - z] === body[body.length - 1 - z]) z++;
      writable(() => replaceAs('comments', a, was.length - z, body.slice(a, body.length - z)));
    } else if (storeChanged) changed('comments');
    if (source.tidy) source.refresh?.();
    render();
    return r;
  }
  const commenter = name => { const a = normalizeActor(o.actor); return a?.name ? a : name; };
  // People (people.js): the host's `people` (an object keyed by actor id or name, or a function given an actor), or
  // window.DRAFT_PEOPLE; the writer's own actor may carry avatar, initials, and color too.
  const peopleOption = () => o.people ?? window.DRAFT_PEOPLE ?? null;
  function personFor(by, actor) {
    const people = peopleOption(), me = o.actor && typeof o.actor === 'object' ? o.actor : null, mine = normalizeActor(o.actor);
    const own = (x, k) => x && typeof x === 'object' && Object.prototype.hasOwnProperty.call(x, k) ? x[k] : null;
    const isMe = who => !!(me && mine && (who.id ? who.id === mine.id : who.name === mine.name));
    // What the host's people say wins; for the writer, their actor's avatar, initials, and color fill in the rest.
    const lookup = who => {
      let g = null;
      try { g = typeof people === 'function' ? people(who) : own(people, who.id) || own(people, who.name); } catch { g = null; }
      if (isMe(who)) g = { avatar: me.avatar, initials: me.initials, color: me.color, kind: me.kind, ...(g && typeof g === 'object' ? g : {}) };
      return g;
    };
    return personOf(by, lookup, actor || null);
  }
  // Comment boxes follow View → Grammarly, as the text does: off unless it's on.
  const commentBoxes = new Set();
  const grammarlyOn = () => grammarlyItem.getAttribute('aria-checked') === 'true';
  function writingBox(box) {
    for (const a of ['data-gramm', 'data-gramm_editor', 'data-enable-grammarly']) { if (grammarlyOn()) box.removeAttribute(a); else box.setAttribute(a, 'false'); }
    commentBoxes.add(box);
  }
  const threadsNow = () => findComments(full()).threads;
  const commentBridge = () => ({
    el, root, announce, focus: () => source.focus(), date: reportDate(), canDelete: true,
    who: () => normalizeActor(o.actor)?.name || null,
    rememberedName: () => { try { return localStorage.getItem(COMMENTER) || ''; } catch { return ''; } },
    rememberName: n => { try { localStorage.setItem(COMMENTER, n); } catch { /* not remembered */ } },
    thread: id => threadsNow().find(t => t.id === id) || null,
    threads: threadsNow,
    text: full,
    quote: t => quoteOf(full(), t.anchor),
    reply: (id, words, name) => commentEdit(t => replyTo(t, id, { by: commenter(name), text: words })),
    resolve: (id, on, name) => commentEdit(t => setResolved(t, id, on, { by: commenter(name) })),
    remove: id => commentEdit(t => deleteThread(t, id)),
    tag: (id, tag, on) => commentEdit(t => setTag(t, id, tag, on)),
    ...(COMMENT_ONLY ? {} : { accept: acceptChange, reject: (id, name) => commentEdit(t => rejectSuggestion(t, id, { by: commenter(name) })) }),
    person: personFor, icon, writingBox,
    goTo: id => {
      const a = findComments(full()).anchors.find(x => x.id === id);
      if (!a) return;
      source.focus(); source.setSelectionRange(a.inner.start, a.inner.end);
      announce(a.point ? 'At the comment.' : 'The commented words are selected.');
    },
    showResolved: { get: () => showResolved, set: v => { setShowResolved(v, true); render(); } },
    copyReport: r => copyReport(r, { announce }),
    walk: (id, opts) => startWalk(id, opts)
  });
  // The comments bar (openCommentWalk), above the text: one at a time, with Reply and Resolve, then the next.
  let walkBar = null;
  function startWalk(id, opts = {}) {
    walkBar?.close();
    walkBar = openCommentWalk({ ...commentBridge(), close: () => { walkBar?.element.remove(); walkBar = null; } }, id, opts);
    panes.before(walkBar.element);
    walkBar.focusFirst();
  }
  function newComment() {
    if (!COMMENTS_ON) return;
    const a = source.selectionStart, z = source.selectionEnd;
    const quote = stripComments(source.value.slice(Math.min(a, z), Math.max(a, z))).replace(/\s+/g, ' ').trim();
    openNewComment({ ...commentBridge(), quote: quote.length > 160 ? quote.slice(0, 159) + '…' : quote,
      add: (words, name, tags) => commentEdit(t => addComment(t, { start: a, end: z, by: commenter(name), text: words, tags })) });
  }
  // Insert → Suggest a change…: other words for the selected ones, kept with the comments until someone accepts them.
  function newSuggestion() {
    if (!COMMENTS_ON) return;
    const r = suggestRange(source.value, source.selectionStart, source.selectionEnd);
    if (r.error) { announce(r.error); return; }
    openSuggest({ ...commentBridge(), was: r.was,
      add: (to, why, name) => commentEdit(t => addSuggestion(t, { ...narrowSuggestion(t, { start: r.start, end: r.end, to }), by: commenter(name), why })) });
  }
  // Accepting puts words in the text, which Undo takes back; the thread is kept apart from the text, so it follows:
  // with the article exactly as it was before, the suggestion is open again, and exactly as it was after, accepted.
  function acceptChange(id, name, force) {
    const before = { body: source.value, thread: threadsNow().find(t => t.id === id)?.data };
    const by = commenter(name), tried = acceptSuggestion(full(), id, { by, force });
    if (tried.error) return tried;
    // The browser keeps the change for Undo only where the text box can have the keyboard, and an open dialog takes it:
    // those are put aside for the moment. (Tidy view has an Undo of its own.)
    const shown = source.tidy ? [] : [...root.querySelectorAll('dialog[open]')];
    for (const d of [...shown].reverse()) d.close();
    const r = commentEdit(t => acceptSuggestion(t, id, { by, force }));
    for (const d of shown) d.showModal();
    if (!r.error) accepted = [...accepted.slice(-49), { id, before, after: { body: source.value, thread: threadsNow().find(t => t.id === id)?.data } }];
    return r;
  }
  function followUndo() {
    for (const a of accepted) for (const [to, from] of [[a.before, a.after], [a.after, a.before]]) {
      if (source.value !== to.body) continue;
      const data = findComments(full()).store?.data;
      if (!data?.[a.id] || JSON.stringify(data[a.id]) !== JSON.stringify(from.thread)) continue;
      commentStore = splitStore(writeStore(full(), { ...data, [a.id]: to.thread })).store;
    }
  }
  const openComment = id => openThread(commentBridge(), id);
  const openComments = () => openCommentsList(commentBridge());
  // Tidy view: each anchor a chip; the commented words underlined and tinted (overlaps go deeper).
  const cap = s => s[0].toUpperCase() + s.slice(1), short = s => { const w = messagePlain(s) || s.trim(); return `“${w.length > 28 ? w.slice(0, 27).trimEnd() + '…' : w}”`; };
  function commentChips(text) {
    if (!COMMENTS_ON || !hasComments(text)) return [];
    const { anchors, threads } = findComments(text + commentStore), out = [];
    for (const a of anchors) {
      if (a.end > text.length) continue;
      const t = threads.find(x => x.id === a.id), n = t ? t.messages.length : 0;
      // A resolved thread's chips, with Show resolved comments off: very muted (still chips, so the tag stays whole).
      const hidden = t && !t.open && !showResolved;
      const sg = t?.suggest, name = sg ? 'Suggestion' : 'Comment';
      const words = (t ? (t.open ? `${name}${n > 1 ? ' · ' + n : ''}` : cap(decidedAs(t))) : 'Comment ?') + (sg && t.open && a.point ? `: + ${short(sg.text)}` : '') + (t?.urgent && t.open ? ' ⚑' : '');
      const about = t && t.messages.length ? threadSummary(t, 80) : 'no thread found';
      out.push({ from: a.open.start, to: a.open.end, kind: hidden ? 'comment-hidden' : t && !t.open ? 'comment-resolved' : 'comment', text: hidden ? '✓' : words,
        explain: explainComment({ thread: t || null, point: a.point && !a.unclosed, unclosed: !!a.unclosed, id: a.id }),
        title: `${sg ? 'A suggested change' : a.point ? 'A comment at a point' : a.unclosed ? 'A comment with no end' : 'The start of a comment'} (${a.id}${t?.urgent ? ', urgent' : ''}): ${about}. Click, or press Enter just before it, to open it.` });
      if (a.close) out.push({ from: a.close.start, to: a.close.end, kind: hidden ? 'comment-hidden' : 'comment-end', text: hidden ? '·' : sg && t.open ? (sg.text ? `→ ${short(sg.text)}` : '→ nothing') : 'end',
        explain: explainComment({ thread: t || null, end: true, id: a.id }),
        title: `The end of the ${sg ? 'suggestion' : 'comment'} ${a.id}. Click, or press Enter just before it, to open it.` });
    }
    return out;
  }
  function commentMarksIn(text) {
    if (!COMMENTS_ON || !hasComments(text)) return [];
    const { anchors, threads } = findComments(text + commentStore);
    return anchors.filter(a => !a.point && a.inner.end <= text.length && a.inner.end > a.inner.start).map(a => {
      const t = threads.find(x => x.id === a.id);
      if (t && !t.open && !showResolved) return null;
      return { from: a.inner.start, to: a.inner.end, class: 'di-tidy-cm' + (t?.open && t.suggest ? ' di-tidy-sg' : '') + (t && !t.open ? ' di-tidy-cm-resolved' : ''), title: t ? threadSummary(t, 100) : 'A comment' };
    }).filter(Boolean);
  }
  function drawComments() {
    if (!COMMENTS_ON) { commentCount.hidden = true; return; }
    const threads = hasComments(full()) ? threadsNow() : [];
    // View → Show comments in preview off: no highlights at all, so the text reads clean.
    if (marksShown()) drawCommentMarks(preview, threads, { showResolved, words: pageView === 'web' }); else unmarkComments(preview);
    if (printNotesItem) printNotesItem.hidden = !threads.length;
    hideHover();
    commentCount.hidden = !threads.length;
    commentCount.textContent = countText(threads);
    commentCount.title = 'Open the comments list';
  }
  commentCount.addEventListener('click', () => openComments());
  // The preview: a highlighted stretch (or a point) opens its thread, by click or Enter or Space.
  const commentHit = e => { const m = e.target.closest && e.target.closest('.di-comment-mark:not(.di-comment-quiet), .di-comment-point:not(.di-comment-quiet)'); return m && preview.contains(m) ? m.dataset.diComment : null; };
  // Beside a saved figure: what differs, and the way to the Figure dialog, where both drawings are.
  preview.addEventListener('click', e => {
    const press = e.target.closest?.('[data-di-figure-tag]'), tag = press?.getAttribute('data-di-figure-tag');
    press?.focus({ preventScroll: true });   // Safari doesn't on a click, and the dialog gives focus back to what had it
    if (!tag || !figure) return;
    const at = source.value.indexOf(tag), match = at < 0 ? null : findBlocks(source.value, null, figure).find(b => b.start === at);
    if (match) openLive({ start: match.start, end: match.end, match: match.match }, { look: true });
  });
  preview.addEventListener('click', e => { const id = commentHit(e); if (id && !window.getSelection()?.toString()) { e.preventDefault(); openComment(id); } });
  preview.addEventListener('keydown', e => { if (e.key !== 'Enter' && e.key !== ' ') return; const id = commentHit(e); if (id) { e.preventDefault(); openComment(id); } });
  if (COMMENTS_ON) Object.assign(COMMANDS, { comment: newComment, suggest: newSuggestion, comments: openComments });
  // ⌘⌥M (Ctrl+Alt+M): a comment on the selection, from anywhere in the editor. ⌘M is Equation…; AltGr (which some
  // keyboards report as Ctrl+Alt) is left alone, so it still types its character.
  if (COMMENTS_ON) root.addEventListener('keydown', e => {
    if (e.code !== 'KeyM' || !e.altKey || e.shiftKey || (MAC ? !e.metaKey || e.ctrlKey : !e.ctrlKey || e.metaKey)) return;
    if (e.getModifierState?.('AltGraph')) return;
    if (e.target.closest?.('dialog')) return;
    e.preventDefault(); newComment();
  });
  // Math the cursor is in (with the math option): the Edit button and Ctrl+E open it in the Equation dialog.
  const mathAt = () => o.math?.katex && findMath(source.value).find(m => m.kind === 'math' && source.selectionStart >= m.start && source.selectionStart <= m.end);
  function updateEditButton() {
    updateAlign();
    const at = source.selectionStart, b = blockAt(source.value, at), m = !b && mathAt();
    const r = !b && !m && findMath(source.value).find(x => x.kind === 'ref' && at >= x.start && at <= x.end);
    const t = !b && !m && !r && tableAt(source.value, at);
    const k = !b && !m && !r && !t && breakAt(at);
    const w = !b && !m && !r && !t && !k && passageAt(at);
    const l = !b && !m && !r && !t && !k && !w && linkHere();
    const x = !b && !m && !r && !t && !k && !w && !l && boxHere(at);
    editButton.disabled = !b && !m && !r && !t && !k && !w && !l && !x;
    editButton.querySelector('.di-tb-label').textContent = b ? `Edit ${b.kind}` : m ? 'Edit equation' : r ? 'Edit reference' : t ? 'Edit table' : k ? 'Edit break' : w ? 'Edit wording' : l ? 'Edit link' : x ? 'Edit box' : 'Edit';
    // With Tidy on, every block is a chip or card you click (tables and breaks included), so Edit stays hidden there;
    // Ctrl+E still opens what the cursor is beside.
    const hide = !!source.tidyOn;
    editButton.hidden = hide;
    if (editItem) { editItem.hidden = hide; if (editItem.previousElementSibling) editItem.previousElementSibling.hidden = hide; }
    refreshHostItems();
  }

  // ---------- The block dialog ----------
  let editing = null;
  function openBlock(kind, range = null) {
    // Every figure opens the one Figure dialog (js-figure-dialog.js): an image, or, once the host has registered a
    // renderer, a live figure, with its disclosures, its license menu, and what it writes beside the form.
    if (kind === 'figure') { openLive(range); return; }
    const component = kind === 'citation' ? cite : figure;
    const data = range ? component.fromBlock(range.match) : kind === 'citation' ? { items: [{}] } : {};
    editing = { kind, range: range && { start: range.start, end: range.end, raw: range.match[0] }, data };
    dTitle.textContent = (range ? 'Edit ' : 'Insert a ') + kind;
    dSave.textContent = range ? 'Save' : 'Insert';
    dError.textContent = '';
    // What reading the marker repaired (a second cue:, say): said in the form, and Save is available at once, so the
    // repair can be saved even though nothing in the form changed.
    const repairs = range && component.repairs ? component.repairs(data) : [];
    dRepair.textContent = repairs.join(' ');
    dRepair.hidden = !repairs.length;
    // Save stays unavailable until the form would write something different (Insert is always available).
    const show = () => {
      const out = component.toBlock(editing.data);
      dOut.textContent = out;
      const same = !!range && out === editing.opened && !(repairs.length && out !== range.match[0]);
      if (same) { dSave.setAttribute('aria-disabled', 'true'); dSave.title = 'Nothing changed yet'; }
      else { dSave.removeAttribute('aria-disabled'); dSave.removeAttribute('title'); }
    };
    editing.opened = component.toBlock(data);
    F.drawForm(component, dFields, editing.data, show);
    show();
    dialog.showModal();
    const first = dFields.querySelector('select, input:not([type=hidden]):not(.visually-hidden)');
    if (first) first.focus();
  }
  async function openLive(range, opts = {}) {
    if (!range && opts.kind === 'live' && !figureRenderers().size) { announce('There are no live figures on this page: the site hasn\'t registered a renderer.'); return; }
    const { openJsFigure } = await import('./js-figure-dialog.js');
    openJsFigure({ el, root, figure, forms: F, getText: () => source.value, getSelection: () => [source.selectionStart, source.selectionEnd],
      replace: (a, b, t, sel) => replaceAs('block', a, b, t, sel, { block: 'figure' }), announce, focus: () => source.focus(),
      renderers: figureRenderers, theme: figureTheme, timeout: FIGS.timeout, imageURL,
      saved: f => askSaved(FIGS.savedSVG, f), drawnNow: f => drawnNow.has(figureId(f)), keeps: typeof FIGS.keepSVG === 'function',
      redraw: async f => { const said = await redrawSaved(f); if (said) { announce(said); if (/couldn’t/.test(said)) { doneMode(false); doneText.textContent = said; doneBar.hidden = false; } } },
      useSaved: f => { const settle = holdFigure(f.tag); drawnNow.delete(figureId(f)); render(); settle(true); if (source.tidy) source.refresh?.(); }, licenses: FIGS.licenses,
      labelsTaken: except => new Set(numberText(source.value, docSettings(), docNames(docSettings())).figures.filter(f => f.start !== except).map(f => f.label)) }, range, opts);
  }
  function problem(kind, d) {
    if (kind === 'citation' && d.items?.some(it => F.pendingChecks(it, cite.bound).length)) return 'Some things are marked to check: choose Keep or Clear for each.';
    if (kind === 'citation') return d.items?.some(it => it.work) ? '' : 'Choose a work to cite.';
    if (!d.src) return 'Choose or upload an image.';
    if (!d.alt) return 'Add alt text: what the image shows, for people who can\'t see it.';
    return '';
  }
  dForm.addEventListener('submit', e => {
    e.preventDefault();
    const { kind, range, data } = editing, component = kind === 'citation' ? cite : figure;
    if (dSave.getAttribute('aria-disabled') === 'true') { dError.textContent = 'Nothing changed yet.'; return; }
    const p = problem(kind, data);
    if (p) { dError.textContent = p; return; }
    let text = component.toBlock(data);
    dialog.close();
    if (range) {
      if (source.value.slice(range.start, range.end) !== range.raw) { announce('The text changed while the form was open; nothing was saved.'); return; }
      replaceAs('block', range.start, range.end, text, null, { block: kind });
    } else {
      const at = source.selectionStart, v = source.value;
      if (kind === 'figure') {   // a figure is a line of its own
        const lineStart = v.lastIndexOf('\n', at - 1) + 1;
        text = (at > lineStart ? '\n\n' : (lineStart > 0 && v[lineStart - 2] !== '\n' ? '\n' : '')) + text + '\n\n';
      }
      replaceAs('block', at, source.selectionEnd, text, null, { block: kind });
    }
    announce(`${kind[0].toUpperCase() + kind.slice(1)} ${range ? 'saved' : 'inserted'}.`);
  });
  dCancel.addEventListener('click', () => { dialog.close(); source.focus(); });

  // ---------- The menus' settings ----------
  // The last two-pane arrangement (Side by side or Stacked): where the toggle (⌘\) goes back to from Write only.
  let layoutBack = 'split';
  function setLayout(id, quiet) {
    id = pickLayout(OFFERED_LAYOUTS, [id, root.dataset.layout]);   // only an arrangement the host offers
    const at = document.activeElement, back = at === arrangeButton, moved = (root.dataset.layout === 'preview') !== (id === 'preview');
    root.dataset.layout = id;
    // Arrangement is over the text, or over the preview when it's alone: moved, it keeps focus. Focus in the bar of a
    // pane that goes (the preview's) goes to the text.
    if (moved) { drawRows(); updateEditButton(); if (back) arrangeButton.focus(); }
    if (id === 'write' && !back && readSide.contains(at)) source.focus();
    if (id !== 'split' && id !== 'stacked' && id !== 'preview') openAccessPanel(false);
    showPreviewBar();
    if (id === 'split' || id === 'stacked') layoutBack = id;
    for (const item of layoutItems) item.setAttribute('aria-checked', String(item.dataset.layout === id));
    updateArrangeButton();
    store.set('layout', id);
    if (!quiet) announce(`${LAYOUTS.find(l => l.id === id).label}.`);
  }
  // View → Arrangement's toggle, and ⌘\: Write only, and back to the two panes (offered.js, toggleLayout).
  COMMANDS['layout-toggle'] = () => { const to = toggleLayout(root.dataset.layout, OFFERED_LAYOUTS, layoutBack); if (to) setLayout(to); };
  function setToolbar(on, quiet) {
    root.classList.toggle('di-no-toolbar', !on);
    toolbarItem.setAttribute('aria-checked', String(on));
    showPreviewBar();
    store.set('toolbar', on ? '1' : '0');
    if (!quiet) announce(on ? 'Toolbar buttons shown.' : 'Toolbar buttons hidden; the menus stay.');
  }
  // View → Customize toolbar…: the rows' order, which buttons each shows, in what order, and its dividers (toolbar-dialog.js). Saved per person
  // (toolbarStore); a layout the same as the default is forgotten, so later changes to the defaults reach the writer.
  async function openCustomize() {
    const { openToolbarDialog } = await import('./toolbar-dialog.js');
    const has = { has: offers, extra: REG.extra() };
    const defaults = defaultToolbarLayout(has);
    const current = Object.fromEntries(ROWS.map(row => [row, layoutList(rowLayout(row, userToolbar, has))]));
    // The rows in the order drawn now; the writer can reorder them (by a row's grip, or its Move up and Move down).
    openToolbarDialog({ el, root, announce, focus: () => source.focus(), defaults, current, defaultOrder: SHOWN_ROWS,
      rows: rowOrder(userToolbar).filter(row => SHOWN_ROWS.includes(row)).map(row => ({ id: row, label: ROW_LABELS[row],
        choices: rowChoices(row, has).map(c => ({ id: c.id, label: REG.get(c.id).label.replace(/…$/, ''), face })) })),
      save: layout => setToolbarLayout(layout) });
  }
  // The writer's toolbar layout: drawn at once, and kept (null: the default, and the stored one forgotten).
  function setToolbarLayout(layout) {
    // Kept with what the default rows hold now, so a button added to a default row later still reaches this writer.
    // A row the host left out (toolbarRows) keeps its default place in the order (rowOrder).
    userToolbar = layout ? { ...layout, defaults: toolbarDefaults({ extra: REG.extra() }) } : null;
    drawRows(); updateEditButton();
    toolbarStore.set(userToolbar);
  }
  function setTidy(on, quiet) {
    if (!source.tidy) return;
    source.setTidy(on);
    showPressed('tidy', on);
    updateEditButton();
    store.set('tidy', on ? '1' : '0');
    if (!quiet) announce(on ? 'Tidy: citations, figures, and math shown as chips. Click one, or press Enter just before it, to edit.' : 'Markers shown as written.');
  }
  function setGrammarly(on, quiet) {
    const box = source.tidy ? source.view.contentDOM : source;
    for (const a of ['data-gramm', 'data-gramm_editor', 'data-enable-grammarly']) {
      if (on) box.removeAttribute(a); else box.setAttribute(a, 'false');
    }
    grammarlyItem.setAttribute('aria-checked', String(on));
    for (const b of commentBoxes) {
      if (!b.isConnected) { commentBoxes.delete(b); continue; }
      for (const a of ['data-gramm', 'data-gramm_editor', 'data-enable-grammarly']) { if (on) b.removeAttribute(a); else b.setAttribute(a, 'false'); }
    }
    grammarlyNote.hidden = !on || !grammarlyNote.dataset.here;
    store.set('grammarly', on ? '1' : '0');
    if (!quiet) announce(on ? 'Grammarly may check the text. It reads markers and math as mistakes; ignore those.' : 'Grammarly is off in the text.');
  }
  function setPlain(on) {
    root.classList.toggle('di-plain', on);
    exitPlain.hidden = !on;
    source.focus();
    announce(on ? 'Plain: just the text. Press Escape to leave.' : 'Left plain.');
  }

  // ---------- Zoom and focus mode (view-modes.js): how the text is shown, never what it says ----------
  // Zoom: the text pane and the preview each their own size (80–200%), as CSS custom properties on the editor, never
  // the browser's zoom; kept for the session. The pane meant is the one with focus, else the one under the pointer.
  const ZOOM_KEPT = 'draft.inator:zoom' + (docName ? ':' + docName : '');
  let zoom = (() => { try { return readZoom(sessionStorage.getItem(ZOOM_KEPT)); } catch { return readZoom(null); } })();
  let pointerPane = null, zoomNoteTimer = null;
  // The pane last focused, its bar counted with it, for the menus (focus is in the menu by then).
  let lastPane = null;
  writeSide.addEventListener('pointerenter', () => { pointerPane = 'text'; });
  readSide.addEventListener('pointerenter', () => { pointerPane = 'preview'; });
  for (const p of [writeSide, readSide]) p.addEventListener('pointerleave', () => { pointerPane = null; });
  writeSide.addEventListener('focusin', () => { lastPane = 'text'; });
  readSide.addEventListener('focusin', () => { lastPane = 'preview'; });
  function applyZoom() {
    root.style.setProperty('--di-text-zoom', String(zoomScale(zoom.text)));
    root.style.setProperty('--di-preview-zoom', String(zoomScale(zoom.preview)));
    root.dataset.textZoom = String(zoom.text);
    root.dataset.previewZoom = String(zoom.preview);
    updateZoomButtons();
  }
  // Each Zoom button says its pane and size ("Zoom the text, 120%"), its face the percent.
  function updateZoomButtons() {
    for (const [pane, b] of Object.entries(zoomButtons)) {
      const pct = zoom[pane], where = pane === 'preview' ? 'the preview' : 'the text';
      b.querySelector('.di-zoom-pct').textContent = pct + '%';
      b.setAttribute('aria-label', `Zoom ${where}, ${pct}%`);
      // Pages always fit the preview's width, so there is nothing for its Zoom to do there.
      b.disabled = pane === 'preview' && root.dataset.pageView === 'pages';
      b.title = b.disabled ? 'Pages fit the width of the preview' : `Zoom ${where}, now ${pct}%`;
    }
  }
  applyZoom();
  function zoomPane() {
    const layout = root.dataset.layout;
    if (layout === 'write') return 'text';
    if (layout === 'preview') return 'preview';
    const a = document.activeElement;
    if (sourceFocused() || writeSide.contains(a)) return 'text';
    if (readSide.contains(a)) return 'preview';
    return pointerPane || lastPane || 'text';
  }
  // Zoom asked for without its button (the command palette): the pane that last had focus; a layout with one pane, that one.
  function rowZoomPane() {
    const layout = root.dataset.layout;
    return layout === 'write' ? 'text' : layout === 'preview' ? 'preview' : lastPane || 'text';
  }
  function zoomBy(dir, pane = zoomPane()) { return zoomTo(zoomStep(zoom[pane], dir), pane, dir); }
  // `dir`: the step asked for (1, -1, or 0 for Actual size), to say so at either end; null for a size chosen outright.
  function zoomTo(pct, pane = zoomPane(), dir = null) {
    const was = zoom[pane], now = clampZoom(pct);
    zoom = { ...zoom, [pane]: now };
    applyZoom();
    try { sessionStorage.setItem(ZOOM_KEPT, JSON.stringify(zoom)); } catch { /* kept for this page only */ }
    source.view?.requestMeasure?.();
    if (focusMode) drawFocusSoon();
    const said = zoomLabel(pane, now) + (now === was && dir ? (dir > 0 ? ' (the largest)' : ' (the smallest)') : '');
    zoomNote.textContent = said; zoomNote.hidden = !STATUS.on;
    clearTimeout(zoomNoteTimer); zoomNoteTimer = setTimeout(() => { zoomNote.hidden = true; }, 1600);
    announce(said);
    return now;
  }
  // ---------- The view row's menu buttons: Zoom and Arrangement ----------
  // Each opens a menu below it, as Align's does (the WAI-ARIA menu button pattern): Up, Down, Home, End, and a letter
  // move; Enter, Space, or a click chooses; Escape goes back to the button; Tab leaves. `entries`: `{ label, run,
  // checked?, about? }` (checked: a radio, drawn checked or not; about: its tooltip) or `'separator'`.
  let rowPop = null;
  const outsideRowMenu = e => { if (rowPop && !rowPop.menu.contains(e.target) && !rowPop.button.contains(e.target)) closeRowMenu(false); };
  const dropRowMenu = () => closeRowMenu(false);
  function closeRowMenu(refocus) {
    if (!rowPop) return;
    const { menu, button } = rowPop; rowPop = null;
    menu.remove();
    release(document, 'pointerdown', outsideRowMenu, true);
    release(window, 'resize', dropRowMenu); release(window, 'blur', dropRowMenu);
    button.setAttribute('aria-expanded', 'false');
    if (refocus) button.focus();
  }
  function openRowMenu(button, label, entries, last) {
    closeRowMenu(false); closeAlignMenu(false); closeMenu(false); closeContextMenu(false);
    const runs = [];
    const menu = el('div', { class: 'di-menu di-context-menu di-row-menu', role: 'menu', tabindex: '-1', 'aria-label': label },
      entries.map(x => (x === 'separator' ? sep() : el('button', { type: 'button', tabindex: '-1', 'data-i': String(runs.push(x.run) - 1),
        role: x.checked == null ? 'menuitem' : 'menuitemradio', ...(x.checked != null && { 'aria-checked': String(!!x.checked) }), ...(x.about && { title: x.about }) },
      [el('span', { text: x.label }), x.key && el('kbd', { class: 'di-key', text: x.key, 'aria-hidden': 'true' })].filter(Boolean)))));
    root.append(menu);
    rowPop = { menu, button };
    button.setAttribute('aria-expanded', 'true');
    const r = button.getBoundingClientRect(), w = menu.offsetWidth, h = menu.offsetHeight;
    const W = document.documentElement.clientWidth, H = document.documentElement.clientHeight;
    menu.style.left = Math.max(4, Math.min(r.left, W - w - 4)) + 'px';
    // Below the button; above it where there is room only there; else below, scrolling, never over the button.
    const below = H - r.bottom - 6, above = r.top - 6;
    const down = h <= below || (h > above && below >= above), room = down ? below : above;
    if (h > room) { menu.style.maxHeight = room + 'px'; menu.style.overflowY = 'auto'; }
    menu.style.top = (down ? r.bottom + 2 : r.top - 2 - Math.min(h, room)) + 'px';
    const list = () => [...menu.querySelectorAll('[role^=menuitem]')];
    (last ? list().at(-1) : list().find(x => x.getAttribute('aria-checked') === 'true') || list()[0]).focus();
    menu.addEventListener('keydown', e => {
      const l = list(), i = l.indexOf(document.activeElement);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); l[i < 0 ? 0 : (i + (e.key === 'ArrowDown' ? 1 : l.length - 1)) % l.length].focus(); }
      else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); l[e.key === 'Home' ? 0 : l.length - 1].focus(); }
      else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeRowMenu(true); }
      else if (e.key === 'Tab') closeRowMenu(false);
      else if (e.key.length === 1 && /\S/.test(e.key)) {
        const k = e.key.toLowerCase(), next = [...l.slice(i + 1), ...l.slice(0, i + 1)].find(b => b.textContent.trim().toLowerCase().startsWith(k));
        if (next) { e.preventDefault(); next.focus(); }
      }
    });
    menu.addEventListener('contextmenu', e => e.preventDefault());
    menu.addEventListener('click', e => {
      const b = e.target.closest('[data-i]'); if (!b) return;
      closeRowMenu(true);
      runs[Number(b.dataset.i)]();
    });
    hold(document, 'pointerdown', outsideRowMenu, true);
    hold(window, 'resize', dropRowMenu); hold(window, 'blur', dropRowMenu);
  }
  // Zoom: in and out a step, each size from 80% to 200% (the pane's own checked), and back to 100%. The pane is
  // the button's own.
  function openZoomMenu(last, pane = rowZoomPane()) {
    const now = zoom[pane];
    const sizes = [];
    for (let p = ZOOM_MIN; p <= ZOOM_MAX; p += ZOOM_STEP) sizes.push({ label: p + '%', checked: p === now, run: () => zoomTo(p, pane) });
    openRowMenu(zoomButtons[pane], pane === 'preview' ? 'Zoom the preview' : 'Zoom the text', [
      { label: 'Zoom in', key: keyName('+'), run: () => zoomBy(1, pane) }, { label: 'Zoom out', key: keyName('−'), run: () => zoomBy(-1, pane) }, 'separator',
      ...sizes, 'separator', { label: 'Reset to 100%', key: keyName('0'), run: () => zoomBy(0, pane) }], last);
  }
  // Arrangement: the host's arrangements (the current one checked), then the toggle (⌘\), as View → Arrangement ▸.
  function openArrangeMenu(last) {
    const now = root.dataset.layout;
    openRowMenu(arrangeButton, 'Arrangement', [
      ...LAYOUTS.filter(l => OFFERED_LAYOUTS.includes(l.id)).map(l => ({ label: l.label, checked: l.id === now, key: LAYOUT_KEYS ? LAYOUT_KEY_NAMES[l.id] : '', run: () => setLayout(l.id) })),
      ...(toggleName ? ['separator', { label: toggleName, key: LAYOUT_KEYS ? LAYOUT_KEY_NAMES.toggle : '', run: () => COMMANDS['layout-toggle']() }] : [])], last);
  }
  function updateArrangeButton() {
    const l = LAYOUTS.find(x => x.id === root.dataset.layout);
    arrangeButton.setAttribute('aria-label', l ? `Arrangement: ${l.label}` : 'Arrangement');
    arrangeButton.title = `${REG.get('arrangement').title}${l ? ` (now: ${l.label})` : ''}`;
  }
  const modalOpen = () => { try { return !!root.querySelector('dialog:modal'); } catch { return !!root.querySelector('dialog[open]:not(.di-v-dialog)'); } };
  // ⌘+ (or ⌘=), ⌘−, and ⌘0 only while focus is inside the editor: anywhere else on the page they stay the browser's
  // page zoom, and `zoomKeys: false` leaves them to the browser everywhere (View → Zoom ▸ still works).
  if (o.zoomKeys !== false) listen(window, 'keydown', e => {
    if (e.defaultPrevented || !root.isConnected) return;
    const act = zoomKey({ key: e.key, code: e.code, metaKey: e.metaKey, ctrlKey: e.ctrlKey, altKey: e.altKey, shiftKey: e.shiftKey, altGraph: !!e.getModifierState?.('AltGraph') }, MAC);
    if (!act) return;
    const path = e.composedPath ? e.composedPath() : [];
    if (!path.includes(root) || modalOpen()) return;
    e.preventDefault();
    zoomBy(act === 'in' ? 1 : act === 'out' ? -1 : 0);
  }, true);

  // Focus mode: the caret's paragraph bright and the rest dimmed, the caret's line kept near the middle, and the
  // toolbar faded until the pointer moves (or focus goes into it). Escape leaves. Plain text box: a layer over it
  // (textareaFocusLayer); Tidy view: CodeMirror's own line decorations (tidy.js, setFocus).
  let focusMode = false, focusFrame = 0, pointerDown = false, lastPointer = null;
  const focusLayer = source.tidy ? null : textareaFocusLayer(source);
  function drawFocus(scroll) {
    focusFrame = 0;
    if (!focusMode || source.tidy) return;   // Tidy view dims and scrolls itself (tidy.js)
    const text = source.value, at = source.selectionEnd;
    focusLayer.draw(text, paragraphAt(text, at), at);
    const line = scroll && !pointerDown && focusLayer.caretLine();
    if (line) source.scrollTop = typewriterTop(line.top, line.height, source.clientHeight);
  }
  let focusScroll = false;
  function drawFocusSoon(scroll = false) {
    focusScroll = focusScroll || scroll;
    if (focusFrame) return;
    focusFrame = requestAnimationFrame(() => { const sc = focusScroll; focusScroll = false; drawFocus(sc); });
  }
  function setFocusMode(on, quiet) {
    focusMode = !!on;
    root.classList.toggle('di-focus-mode', focusMode);
    root.classList.remove('di-focus-reveal');
    showPressed('focus-mode', focusMode);
    if (source.tidy) source.setFocus?.(focusMode);
    else if (focusMode) drawFocus(true); else focusLayer.clear();
    if (focusMode) { source.focus(); drawFocusSoon(true); }
    if (!quiet) announce(focusMode ? 'Focus mode: the paragraph you are in stays bright and the rest dims. Move the pointer to see the toolbar; Escape leaves.' : 'Left focus mode.');
  }
  source.addEventListener('input', () => { if (focusMode) drawFocusSoon(true); });
  source.addEventListener('keyup', e => { if (focusMode && !['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) drawFocusSoon(true); });
  source.addEventListener('keydown', e => { if (focusMode && !e.metaKey && !e.ctrlKey && e.key !== 'Escape') root.classList.remove('di-focus-reveal'); });
  source.addEventListener('mousedown', () => { pointerDown = true; });
  listen(document, 'mouseup', () => { if (!pointerDown) return; pointerDown = false; if (focusMode) drawFocusSoon(false); });
  listen(document, 'selectionchange', () => { if (focusMode && !source.tidy && document.activeElement === source) drawFocusSoon(false); });
  root.addEventListener('pointermove', e => {
    if (!focusMode) return;
    const moved = lastPointer && Math.hypot(e.clientX - lastPointer.x, e.clientY - lastPointer.y) > 3;
    lastPointer = { x: e.clientX, y: e.clientY };
    if (moved) root.classList.add('di-focus-reveal');
  });
  // ⇧⌘F (Ctrl+Shift+F) anywhere in the editor, not while one of its modal dialogs is open; Escape leaves, unless
  // something nearer took it (a menu, the Find window, a dialog, or Plain, which Escape leaves first).
  listen(window, 'keydown', e => {
    if (e.defaultPrevented || !root.isConnected) return;
    const path = e.composedPath ? e.composedPath() : [];
    if (!path.includes(root) || modalOpen()) return;
    if (focusKey({ key: e.key, code: e.code, metaKey: e.metaKey, ctrlKey: e.ctrlKey, altKey: e.altKey, shiftKey: e.shiftKey, altGraph: !!e.getModifierState?.('AltGraph') }, MAC)) {
      e.preventDefault(); setFocusMode(!focusMode);
    }
  }, true);
  listen(document, 'keydown', e => {
    if (!focusMode || e.key !== 'Escape' || e.defaultPrevented || modalOpen() || openIndex >= 0 || root.classList.contains('di-plain')) return;
    const path = e.composedPath ? e.composedPath() : [];
    if (findBar && path.includes(findBar.element)) return;
    if (!path.includes(root) && e.target !== document.body) return;
    e.preventDefault();
    setFocusMode(false);
  });
  // A menu bar as WAI-ARIA describes it: Left and Right move between menus (and keep one open), Down or Enter opens,
  // Up and Down move inside, Escape closes and returns to its name, Tab leaves.
  let openIndex = -1;
  const itemsOf = m => [...m.panel.querySelectorAll(':scope > [role^=menuitem], :scope > .di-subwrap > [role^=menuitem]')].filter(x => !x.disabled && !x.hidden);
  // Kept inside the window (or the frame the editor is in): moved left where it would run off the right edge.
  function placeMenu(m) {
    m.panel.style.left = '';
    const r = m.panel.getBoundingClientRect(), over = r.right - (document.documentElement.clientWidth - 4);
    if (over > 0) m.panel.style.left = -Math.ceil(Math.min(over, Math.max(0, r.left - 4))) + 'px';
  }
  function openMenu(k, focusLast) {
    closeMenu(false);
    refreshHostItems();
    const m = menus[k]; openIndex = k;
    if (revertItem && m.panel.contains(revertItem)) { updateRevert(); refreshRevert(); }
    if (revealsItem && m.panel.contains(revealsItem)) refreshReveals();
    if (menuItems['align-left'] && m.panel.contains(menuItems['align-left'])) updateAlign();
    m.panel.hidden = false; m.button.setAttribute('aria-expanded', 'true');
    placeMenu(m);
    const list = itemsOf(m), checked = list.find(x => x.getAttribute('aria-checked') === 'true' && x.dataset.layout);
    (focusLast ? list[list.length - 1] : checked || list[0])?.focus();
  }
  function closeMenu(refocus) {
    closeSub(null);
    if (openIndex < 0) return;
    const m = menus[openIndex]; openIndex = -1;
    m.panel.hidden = true; m.button.setAttribute('aria-expanded', 'false');
    if (refocus) m.button.focus();
  }
  const moveTo = (k, open) => { const n = menus.length, t = (k + n) % n;
    menus.forEach((m, x) => m.button.setAttribute('tabindex', x === t ? '0' : '-1'));
    if (open) openMenu(t); else { closeMenu(false); menus[t].button.focus(); } };
  // A host's menu (toolbar.js) can arrive later, so a menu's place is looked up when a key is pressed.
  function wireMenu(m) {
    const k = () => menus.indexOf(m);
    m.button.addEventListener('click', () => (openIndex === k() ? closeMenu(false) : openMenu(k())));
    m.button.addEventListener('mouseenter', () => { if (openIndex >= 0 && openIndex !== k()) openMenu(k()); });
    m.button.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openMenu(k()); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); openMenu(k(), true); }
      else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); moveTo(k() + (e.key === 'ArrowRight' ? 1 : -1), false); }
    });
    m.panel.addEventListener('keydown', e => {
      const sub = subs.find(x => x.item === e.target);
      if (sub && (e.key === 'ArrowRight' || e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openSub(sub, true); return; }
      const list = itemsOf(m), i = list.indexOf(document.activeElement);
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeMenu(true); }
      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); list[(i + (e.key === 'ArrowDown' ? 1 : list.length - 1)) % list.length].focus(); }
      else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); moveTo(k() + (e.key === 'ArrowRight' ? 1 : -1), true); }
      else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); list[e.key === 'Home' ? 0 : list.length - 1].focus(); }
      else if (e.key === 'Tab') closeMenu(false);
    });
    m.panel.addEventListener('click', e => {
      const item = e.target.closest('[role^=menuitem]');
      if (!item || item.disabled) return;
      const sub = subs.find(x => x.item === item);
      if (sub) { sub.menu.hidden ? openSub(sub, true) : closeSub(sub, true); return; }
      closeMenu(true);
      if (item.dataset.layout) setLayout(item.dataset.layout);
      else if (COMMANDS[item.dataset.cmd]) COMMANDS[item.dataset.cmd]();
    });
  }
  menus.forEach(wireMenu);
  listen(window, 'resize', () => { if (openIndex >= 0) placeMenu(menus[openIndex]); });
  // A submenu (Arrangement, Break): Right, Enter, or a click opens it; Up and Down move; Left or Escape goes back.
  // `group`: the submenus it's among (the menubar's, or a context menu's), so opening one closes the others, but not
  // the one it's inside (Insert ▸ Break ▸), and closing one closes those inside it.
  const subItemsOf = menu => [...menu.querySelectorAll(':scope > [role^=menuitem], :scope > .di-subwrap > [role^=menuitem]')].filter(x => !x.disabled && !x.hidden);
  // A menubar submenu opens to the left where the window ends on its right and there is room on its left.
  function flipSub(sub) {
    sub.menu.classList.remove('di-sub-left');
    const r = sub.menu.getBoundingClientRect(), item = sub.item.getBoundingClientRect();
    if (r.right > document.documentElement.clientWidth - 4 && item.left - r.width >= 0) sub.menu.classList.add('di-sub-left');
  }
  function openSub(sub, focus, group = subs) {
    if (sub.item.disabled) return;   // Revert to a named version ▸ with none yet
    for (const x of group) if (x !== sub && !x.menu.contains(sub.item)) closeSub(x, false, group);
    sub.menu.hidden = false; sub.item.setAttribute('aria-expanded', 'true');
    if (group === subs) flipSub(sub);
    const list = subItemsOf(sub.menu);
    if (focus) (list.find(x => x.getAttribute('aria-checked') === 'true') || list[0])?.focus();
  }
  function closeSub(sub, refocus, group = subs) {
    if (!sub) { for (const x of group) closeSub(x, false, group); return; }
    if (sub.menu.hidden) return;
    for (const x of group) if (x !== sub && sub.menu.contains(x.item)) closeSub(x, false, group);
    sub.menu.hidden = true; sub.item.setAttribute('aria-expanded', 'false');
    if (refocus) sub.item.focus();
  }
  for (const sub of subs) {
    sub.menu.addEventListener('keydown', e => {
      const list = sub.items, i = list.indexOf(document.activeElement), n = list.length;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); list[(i + (e.key === 'ArrowDown' ? 1 : n - 1)) % n].focus(); }
      else if (e.key === 'ArrowLeft' || e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeSub(sub, true); }
      else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); e.stopPropagation(); list[e.key === 'Home' ? 0 : n - 1].focus(); }
    });
    sub.item.parentElement.addEventListener('mouseenter', () => openSub(sub, false));
    sub.item.parentElement.addEventListener('mouseleave', () => closeSub(sub, false));
  }
  // Grammarly marks the page when its extension is installed (an attribute on <body>, or its own elements). Until it
  // does, there is no Grammarly setting to show.
  const grammarlyHere = () => document.body && (document.body.hasAttribute('data-gr-ext-installed') || document.body.hasAttribute('data-new-gr-c-s-check-loaded') ||
    document.querySelector('grammarly-desktop-integration, grammarly-extension, grammarly-popups'));
  const showGrammarly = () => { grammarlyItem.hidden = false; grammarlyNote.dataset.here = '1'; grammarlyNote.hidden = grammarlyItem.getAttribute('aria-checked') !== 'true'; };
  if (grammarlyHere()) showGrammarly();
  else if (typeof MutationObserver === 'function' && document.body) {
    const watch = new MutationObserver(() => { if (grammarlyHere()) { showGrammarly(); watch.disconnect(); } });
    watch.observe(document.body, { attributes: true, childList: true });
    watch.observe(document.documentElement, { childList: true });
    cleanups.push(() => watch.disconnect());
  }
  listen(document, 'click', e => { if (openIndex >= 0 && !e.target.closest('.di-menubar')) closeMenu(false); });
  exitPlain.addEventListener('click', () => setPlain(false));

  // ---------- A host's own buttons and menu items (the toolbar option, addToolbarItem; toolbar.js) ----------
  // Each is a command in the registry (commands.js), `host:<id>`, as the editor's own Format and Insert commands are:
  // its button is drawn by drawRows from the layout (in the group it names, or the `host` group), so Customize… and
  // the palette list it too, and a click, a menu item, and the palette all run it through REG.run, which asks its
  // isEnabled first. A menu item in Format or Insert goes where its group is in that menu (the `host` group: last in
  // Format, before Edit in Insert); in another menu, at its end, after a line. A menu the editor doesn't have (one of
  // the host's own) is made for it, in MENU_ORDER, and goes with its last item.
  const hostItems = new Map();   // id → { item, cmd, place, menuItem, menu }
  let hostReady = false;         // isEnabled is asked once the editor object exists
  function hostIcon(item, inMenu) {
    if (item.glyph) return el('span', { class: 'di-glyph' + (inMenu ? ' di-mi-icon' : ''), text: item.glyph, 'aria-hidden': 'true' });
    const d = item.icon && (ICONS[item.icon] || (isPathData(item.icon) ? item.icon : null));
    if (!d) return null;
    const svg = document.createElementNS(SVG, 'svg'); svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', 'di-icon' + (inMenu ? ' di-mi-icon' : ''));
    const path = document.createElementNS(SVG, 'path'); path.setAttribute('d', d); svg.append(path);
    return svg;
  }
  const hostEnabled = item => {
    if (!item.isEnabled || !hostReady) return true;
    try { return item.isEnabled(api) !== false; } catch (e) { console.error(`draft.inator: toolbar item '${item.id}': isEnabled failed`, e); return false; }
  };
  function refreshHostItems() {
    for (const { cmd } of hostItems.values()) {
      const on = REG.isEnabled(cmd);
      for (const b of root.querySelectorAll(`[data-cmd="${cmd}"]`)) b.disabled = !on;
    }
  }
  function hostMenu(name) {
    const have = findMenu(menus.map(m => m.name), name);
    if (have) return menus.find(m => m.name === have);
    closeMenu(false);   // menus are about to move along
    const at = menuIndex(menus.map(m => m.name), name), m = makeMenu(name, [], !menus.length);
    m.host = true;
    menubar.insertBefore(m.wrap, menus[at]?.wrap || null);
    menus.splice(at, 0, m);
    wireMenu(m);
    return m;
  }
  // Where a menu item of a Format or Insert command goes: before the first item drawn of a group after its own in the
  // layout (Insert's Edit), else at the end; a line between it and the group before, as the menu has between groups.
  function placeInFamilyMenu(m, family, group, node) {
    const mine = [...m.panel.querySelectorAll(`:scope > [data-host][data-host-group="${group}"]`)];
    if (mine.length) { mine[mine.length - 1].after(node); return; }
    const groups = layoutFor(family, 'menu', { has: offers, extra: REG.extra() });
    const later = groups.slice(groups.findIndex(g => g.group === group) + 1).flatMap(g => g.items.flatMap(i => [i.id, ...(i.submenu || [])]));
    const top = n => { while (n && n.parentElement !== m.panel) n = n.parentElement; return n; };
    const next = later.map(id => top(menuItems[id])).find(Boolean);
    // One of the editor's groups: at its end, before the line that ends it.
    if (group !== 'host') { const end = next?.previousElementSibling?.getAttribute('role') === 'separator' ? next.previousElementSibling : next; if (end) end.before(node); else m.panel.append(node); return; }
    const line = el('div', { role: 'separator', 'data-host-sep': '', 'data-host-group': group });
    if (next) next.before(node, line);
    else m.panel.append(line, node);
  }
  function addHostItem(given) {
    const item = normalizeToolbarItem(given);
    if (hostItems.has(item.id)) removeHostItem(item.id);
    const cmd = 'host:' + item.id, place = placeItem(item);
    // `hostKey`, not `key`: the registry's keys are the editor's own shortcuts (⌘ and a letter); a host binds its own.
    REG.define({ id: cmd, label: item.label, host: item, glyph: item.glyph || undefined, show: item.showLabel, hostKey: item.key,
      run: () => { feed.flush(); try { item.onClick(api); } catch (e) { console.error(`draft.inator: toolbar item '${item.id}' failed`, e); } },
      isEnabled: () => hostEnabled(item) }, place.family ? { family: place.family, group: place.group, on: place.on } : { family: null });
    COMMANDS[cmd] = () => REG.run(cmd);
    if (item.icon && !hostIcon(item, false)) console.warn(`draft.inator: toolbar item '${item.id}': no icon called '${item.icon}'; its label is shown instead.`);
    const entry = { item, cmd, place };
    if (item.row) { drawRows(); updateEditButton(); }
    if (item.menu) {
      const m = hostMenu(item.menu);
      entry.menu = m;
      entry.menuItem = el('button', { type: 'button', role: 'menuitem', 'data-cmd': cmd, 'data-host': item.id, ...(item.title && { title: item.title }) },
        [hostIcon(item, true), el('span', { text: item.label }), item.key && el('kbd', { class: 'di-key', text: item.key, 'aria-hidden': 'true' })].filter(Boolean));
      if (place.on.includes('menu')) {
        entry.menuItem.dataset.hostGroup = place.group;
        placeInFamilyMenu(m, place.family, place.group, entry.menuItem);
      } else {
        if (!m.host && !m.panel.querySelector(':scope > [data-host-sep]:not([data-host-group])')) m.panel.append(el('div', { role: 'separator', 'data-host-sep': '' }));
        m.panel.append(entry.menuItem);
      }
    }
    hostItems.set(item.id, entry);
    refreshHostItems();
    return item.id;
  }
  function removeHostItem(id) {
    const entry = hostItems.get(id);
    if (!entry) return false;
    hostItems.delete(id);
    REG.remove(entry.cmd);
    delete COMMANDS[entry.cmd];
    if (entry.item.row) { drawRows(); updateEditButton(); }
    if (entry.menuItem) {
      const m = entry.menu, open = openIndex >= 0 && menus[openIndex] === m;
      if (open && entry.menuItem.contains(document.activeElement)) closeMenu(true);
      entry.menuItem.remove();
      const group = entry.menuItem.dataset.hostGroup;
      if (group && !m.panel.querySelector(`:scope > [data-host][data-host-group="${group}"]`)) m.panel.querySelector(`:scope > [data-host-sep][data-host-group="${group}"]`)?.remove();
      if (!m.panel.querySelector(':scope > [data-host]')) {
        m.panel.querySelector(':scope > [data-host-sep]')?.remove();
        if (m.host) {
          closeMenu(false);
          const first = m.button.getAttribute('tabindex') === '0';
          m.wrap.remove(); menus.splice(menus.indexOf(m), 1);
          if (first && menus[0]) menus[0].button.setAttribute('tabindex', '0');
        }
      }
    }
    return true;
  }
  for (const item of o.toolbar?.items || []) addHostItem(item);
  // ---------- The command palette (View → Command palette…, ⌘/ or Ctrl+/; palette.js, palette-dialog.js) ----------
  // Every command the menus hold now, read from the menus as drawn: what a host turned off was never drawn, so it is
  // never listed. Format and Insert come from the registry (commands.js) and run through it; the rest run as their
  // menu items do. A command that can't run now (Edit away from a block, Revert with nothing to go back to) is listed,
  // dimmed, with the reason.
  const paletteRecent = createRecentStore();
  const paletteItems = new Map();
  const whyDisabled = (cmd, item) => {
    if (cmd === 'edit') return 'put the cursor in a citation, figure, equation, reference, table, break, box, or access passage';
    if (cmd === 'import') return 'turned off on this site for now';
    if (cmd === 'revert') return revertButton?.title && !/^Go back/.test(revertButton.title) ? revertButton.title.replace(/^./, c => c.toLowerCase()) : 'nothing to go back to';
    if (/^revert-named-/.test(cmd)) return 'the text already matches this version';
    if (cmd === 'discard') return NO_CHANGES.toLowerCase();
    if (cmd === 'reveals' || cmd === 'access-summary') return item.title.toLowerCase();
    return item.title || 'not available now';
  };
  function paletteMenus() {
    paletteItems.clear();
    refreshReveals();
    const read = nodes => [...nodes].flatMap(node => {
      if (node.classList?.contains('di-subwrap')) {
        const head = node.querySelector(':scope > [role=menuitem]'), menu = node.querySelector(':scope > [role=menu]');
        if (!head || head.hidden) return [];
        return [{ submenu: { label: head.querySelector('span:not(.di-key):not(.di-mi-icon)')?.textContent || '', items: read(menu.children) } }];
      }
      if (!node.matches?.('[role^=menuitem][data-cmd]')) return [];
      const cmd = node.dataset.cmd;
      if (cmd === 'palette' || (node.hidden && node !== editItem)) return [];
      // Radio items share a command: each arrangement is an entry of its own.
      const pid = node.dataset.layout ? 'layout-' + node.dataset.layout : cmd;
      const disabled = node.disabled || (cmd === 'edit' && editButton.disabled) || (REG.get(cmd) && !REG.isEnabled(cmd));
      paletteItems.set(pid, node);
      return [{ id: pid, label: node.querySelector('span:not(.di-mi-icon)')?.textContent || cmd, key: node.querySelector('kbd')?.textContent || '',
        disabled, reason: disabled ? whyDisabled(cmd, node) : '' }];
    });
    return menus.map(m => ({ name: m.name, items: read(m.panel.children) }));
  }
  function runFromPalette(pid) {
    const item = paletteItems.get(pid);
    if (!item) return;
    const cmd = item.dataset.cmd;
    if (item.dataset.layout) setLayout(item.dataset.layout);
    else if (REG.get(cmd)) REG.run(cmd);
    else COMMANDS[cmd]?.();
  }
  async function openCommandPalette() {
    if (COMMENT_ONLY || root.querySelector('.di-palette-dialog')) return;
    closeMenu(false);
    const { openPalette } = await import('./palette-dialog.js');
    openPalette({ el, root, entries: () => paletteEntries(paletteMenus()), run: runFromPalette, recent: paletteRecent, announce,
      face: e => { const f = paletteItems.get(e.id)?.querySelector('.di-mi-icon'); return f ? f.cloneNode(true) : null; },
      keyName: e => e.key, focus: () => source.focus() });
  }
  COMMANDS.palette = openCommandPalette;
  // ⌘/ (Ctrl+/) from anywhere in the editor, heard before the text pane (CodeMirror's own ⌘/ comments a line out,
  // which Markdown has no use for); left alone while one of the editor's modal dialogs is open, or in another field.
  if (!COMMENT_ONLY) listen(window, 'keydown', e => {
    if (e.defaultPrevented || !root.isConnected || !paletteShortcut(e, MAC)) return;
    const path = e.composedPath ? e.composedPath() : [];
    if (!path.includes(root)) return;
    let modal = false;
    try { modal = !!root.querySelector('dialog:modal'); } catch { modal = !!root.querySelector('dialog[open]:not(.di-v-dialog)'); }
    if (modal) return;
    e.preventDefault(); e.stopPropagation();
    openCommandPalette();
  }, true);

  // ---------- Keys ----------
  listen(document, 'keydown', e => {
    if (e.key === 'Escape' && root.classList.contains('di-plain') && !dialog.open) { e.preventDefault(); setPlain(false); }
  });
  // ⌘F opens Find, and ⌘G and ⇧⌘G go to the next and previous match, from anywhere in the editor, or with nothing
  // focused (after a click on blank space) when it is the page's only editor. Heard on the window in the capture
  // phase, before the page and the browser: Safari otherwise opens its own find (Randal, 24 Dec 2026). A press in
  // another field on the page, or while one of the editor's modal dialogs is open, is left alone; the Find window and
  // the Versions panel answer these keys themselves. Unless the host turned Find off: then they stay the browser's.
  if (findBar || typeof EDIT.find === 'function') listen(window, 'keydown', e => {
    if (e.defaultPrevented || !root.isConnected) return;
    const path = e.composedPath ? e.composedPath() : [];
    const own = (findBar && path.includes(findBar.element)) || (versionsPanel && path.includes(versionsPanel.element));
    const inside = path.includes(root);
    const nobody = !inside && (e.target === document.body || e.target === document.documentElement || e.target === document || e.target === window) &&
      document.querySelectorAll('.di-editor').length === 1;
    let modal = false;
    try { modal = !!root.querySelector('dialog:modal'); } catch { modal = !!root.querySelector('dialog[open]:not(.di-v-dialog)'); }
    const where = modal ? 'modal' : own ? 'own' : inside ? 'ours' : nobody ? 'nobody' : 'elsewhere';
    const act = findShortcut(e, where);
    if (!act) return;
    e.preventDefault();
    if (!findBar) { if (act === 'find') COMMANDS.find(); return; }
    if (act === 'find') findBar.show(); else findBar.next(act === 'previous');
  }, true);
  source.addEventListener('keydown', e => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || COMMENT_ONLY) return;
    const k = e.key.toLowerCase();
    // The keys are the commands' own (commands.js: Bold ⌘B, Italic ⌘I, Link ⌘K, Equation ⌘M, Edit ⌘E), where offered.
    // View's keys (zoom, focus mode) are heard on the page instead, so they work from the preview too (view-modes.js).
    // File's (⌘S, ⌘Enter) are bound on their own, below, only where the host offers them.
    const cmd = REG.list().find(d => d.key && !d.file && !d.view && d.key.toLowerCase() === k && d.key.length === 1 && offers(d.id))?.id;
    if (cmd) { e.preventDefault(); COMMANDS[cmd](); }
  });

  // ---------- Save, Done, Reset ----------
  let saving = false;
  // Save: the host's save (o.save), if any, and, with versions on, a saved version (after the host's save succeeds).
  // Without o.save, Save makes a saved version only. A refused or failed Save still leaves an automatic version.
  // Resolves to { ok, text, clean? } (ok: the text is saved, or there was nothing to save, `clean`), so Done knows
  // whether to close. A Save pressed while one is under way waits for it and answers as it does (one write, not two).
  let saveRun = null;
  function doSave() {
    if (saveRun) return saveRun;
    saveRun = saveNow().finally(() => { saveRun = null; });
    return saveRun;
  }
  async function saveNow() {
    if ((!o.save && !WRITES) || saving) return { ok: false };
    let refused = null;   // a conflict: the newer version is merged once Save has finished
    feed.flush();   // a host hears the last typing before the save
    const text = whole();
    if (o.save && text === base) {
      saved.textContent = 'Nothing to save: no changes since it was opened or saved.';
      announce(saved.textContent); return { ok: true, clean: true, text };
    }
    if (!o.save && text === base) {
      saved.textContent = 'Nothing to save: no changes since it was opened.'; nameIt.hidden = true; announce(saved.textContent); return { ok: true, clean: true, text };
    }
    if (!o.save && latest.text === text && latest.info && latest.info.kind !== 'auto') {
      saved.textContent = `No changes since the version ${latest.info.kind === 'saved' ? 'saved' : 'kept'} at ${hhmm(latest.info.at)}.`; nameIt.hidden = true; announce(saved.textContent); return { ok: true, clean: true, text };
    }
    let ok = false;
    // Busy, never `disabled`, which would push the focus out of the editor (a second press waits for this one: saveRun).
    saving = true; saveButton?.setAttribute('aria-busy', 'true'); saved.textContent = 'Saving…'; nameIt.hidden = true;
    try {
      await checkTyped();
      if (typedHolds && typed.count && !typed.override) {
        typedBar.hidden = false; typedReview.focus();
        throw new Error(`${typed.count} citation${typed.count === 1 ? ' is' : 's are'} typed by hand. Import ${typed.count === 1 ? 'it' : 'them'}` + (typedPolicy === 'require' ? ' first: this site doesn\'t save citations typed by hand.' : ', or choose Save without importing.'));
      }
      if (panel) {
        const problems = checkDetails(fields, panel.values());
        if (problems.length) {
          details.open = true; panel.show(problems);
          throw new Error(problems.length === 1 ? problems[0].message : `${problems.length} details need attention: ${problems.map(p => p.label).join(', ')}.`);
        }
      }
      // An image the host doesn't have (an import under way or failed, an upload only in this browser, an asset the
      // app doesn't know) is never saved as a reference: said, and the Save refused.
      if (IMAGES_GUARDED) { const bad = imageProblemsIn(text, imageState); if (bad.length) throw new Error(imageProblemsText(bad)); }
      const msg = o.save ? await o.save(text) : null;
      if (o.save) { base = text; forgetDraft(); savedSinceOpen = true; }   // saved: the kept copy has done its job
      ok = true;
      if (saveError) saveError.textContent = '';
      showSaveBlocked();
      let words = msg || 'Saved';
      if (WRITES) {
        try {
          const r = await makeVersion({ text, kind: 'saved', reason: 'save' });
          const here = vstore.where === 'this browser' ? ' in this browser' : '';
          words = o.save ? `${msg || 'Saved'} · version saved${here}` : `Version saved${here}, ${hhmm(r.version.at)}`;
          nameIt.dataset.id = r.version.id; nameIt.hidden = typeof vstore.rename !== 'function';
        } catch (e) {
          if (!o.save && isConflict(e)) throw e;   // with versions alone, the version is the Save
          if (!o.save) ok = false;   // …so without it, nothing was saved
          words = (o.save ? (msg || 'Saved') + ' · ' : '') + versionTrouble(e);
        }
      }
      saved.textContent = words; announce(saved.textContent); showSaveBlocked();
      lastMerge = null;
    }
    catch (error) {
      ok = false;
      saved.textContent = 'Not saved: ' + (error?.message || error);
      if (VERS.on) autoVersion('save', text);   // refusing never risks the text
      if (isConflict(error)) refused = error;
      else if (error?.code === 'forbidden' || error?.code === 'not-found') saved.textContent = noMergeWords(error.code);
      // Said by the buttons too, and spoken from there (role=alert), so not announced twice. A conflict is merged next.
      if (saveError && !refused) showSaveError(failedSaveWords(saved.textContent));
      else announce(saved.textContent);
    }
    finally { saving = false; saveButton?.removeAttribute('aria-busy'); }
    // A save that didn't keep the text without throwing (a version the store refused, with versions alone): said too.
    if (!ok && !refused && saveError && !saveError.textContent) showSaveError(failedSaveWords(saved.textContent));
    if (refused) { await mergeAfterRefusal(refused, text); return { ok: false, text }; }
    return { ok, text };
  }
  // Emptied first and filled a moment later, so the same failure twice is spoken twice (role=alert speaks a change).
  function showSaveError(words) {
    saveError.textContent = '';
    setTimeout(() => { if (!destroyed) saveError.textContent = words; }, 30);
  }
  // Pressed while dimmed, a head button does nothing you can see (Randal, 30 Dec 2026: "The button is dimmed"); a
  // screen reader hears why. Save held back by citations typed by hand still says so (doSave).
  if (saveButton) saveButton.addEventListener('click', () => {
    if (!saveRun && saveButton.getAttribute('aria-disabled') === 'true' && !unsaved()) { announce(saveButton.title + '.'); return; }
    doSave();
  });

  // ---------- File: Save, Export, Print, and the host's own items ----------
  // A host's function is called with the editor (what mountEditor returns), after any typing still waiting is sent.
  const hostItem = fn => () => { feed.flush(); fn(api); };
  // A file to download: a Blob and a temporary link (no data: address, no new window; fine under a strict CSP).
  function download(name, content, type, { quiet = false } = {}) {
    const url = URL.createObjectURL(new Blob([content], { type }));
    const a = el('a', { href: url, download: name, hidden: true });
    root.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    if (!quiet) { saved.textContent = `Exported ${name}`; announce(saved.textContent); }
  }
  const docTitle = () => title.textContent.trim();
  // The preview's article for a file of its own: cite.inator's panel unwrapped, the editor's marks and busy states
  // dropped, and images that only this page can see (uploads not yet saved, the site's sample images) put in the file.
  async function articleForExport() {
    if (preview.classList.contains('di-updating')) render();   // a long article's preview may be waiting for typing to pause
    await figuresDrawn();
    const copy = preview.cloneNode(true);
    const inspector = copy.querySelector(':scope > citation-inspector');
    if (inspector) inspector.replaceWith(...inspector.childNodes);
    copy.querySelectorAll('.di-here').forEach(n => n.classList.remove('di-here'));
    // Comments are never published: highlights out, then checked (a leak stops the export).
    unmarkComments(copy);
    assertNoComments(copy.innerHTML, whole());
    copy.querySelectorAll('[aria-busy]').forEach(n => n.removeAttribute('aria-busy'));
    copy.querySelectorAll('.di-jsfig-saved-note').forEach(n => n.remove());   // for the writer, not the reader
    await Promise.all([...copy.querySelectorAll('img[src]')].map(async img => {
      let url;
      try { url = new URL(img.getAttribute('src'), document.baseURI); } catch { return; }
      if (url.protocol !== 'blob:' && url.origin !== location.origin) { img.setAttribute('src', url.href); return; }   // left at its address
      try {
        const blob = await (await fetch(url.href)).blob();
        if (!/^image\//.test(blob.type) || blob.size > 8e6) { img.setAttribute('src', url.href); return; }
        img.setAttribute('src', await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(blob); }));
      } catch { img.setAttribute('src', url.href); }
    }));
    return copy.innerHTML;
  }
  // With versions on, an export names the version it comes from, or "unsaved changes" (versions-extras.js, versionNote).
  async function exportVersion() {
    if (!VERS.on) return null;
    try { await sender.settled(); } catch { /* the newest known stays as it is */ }
    return versionNote({ text: whole(), latest });
  }
  const exportAs = {
    markdown: async () => {
      feed.flush();
      const note = await exportVersion();
      download(exportName({ slug: o.slug, title: docTitle() }, 'md'), markdownWithVersion(whole(), note), 'text/markdown;charset=utf-8');
    },
    html: async () => {
      feed.flush();
      if (accessBlocked('HTML export')) return;
      // A copy that conceals versions or authors names no version (a named version may carry a person's name).
      const version = viewConceal().has('versions') || viewConceal().has('authors') ? null : await exportVersion();
      const html = standaloneHTML({ title: docTitle(), article: await articleForExport(), lang: document.documentElement.lang || 'en', articleClass: o.previewClass, version });
      download(exportName({ slug: o.slug, title: docTitle() }, 'html'), html, 'text/html;charset=utf-8');
    },
    pdf: () => printArticle()
  };
  // ---------- Print: the article on paper (print.js), in a frame of its own ----------
  // File → Print… and ⌘P in the editor print a paper document made from the preview (or, with the print option's
  // `render`, from the text through that renderer): its own serif type, page size, margins, page numbers, and breaks,
  // in an iframe, so neither the editor's chrome nor the host's page and styles print, and dark mode never reaches it.
  // The stylesheet is adopted (CSSOM), not inlined, so a strict style-src CSP doesn't block it.
  const PRINT = FILE.printOptions || {};
  const printSettings = () => {
    const settings = docSettings(), style = o.citations?.citationStyle || '';
    return { title: docTitle(), lang: document.documentElement.lang || 'en', settings, page: PRINT.page,
      locale: navigator.language, urls: !!PRINT.urls, justify: PRINT.justify, runningHead: PRINT.runningHead, pageNumbers: PRINT.pageNumbers,
      notesHeading: PRINT.notesHeading, referencesNumbered: PRINT.referencesNumbered ?? NUMERIC_STYLES.test(style), articleClass: o.previewClass,
      ...frontMatterDate(), ...(viewConceal().has('authors') || viewConceal().has('running') ? { author: '' } : {}) };
  };
  // The host's context (the `context` option): who {author} names when the front matter names no one. Read each time
  // (a function may follow the host's roster); never written into the front matter, and nothing to do with `actor`.
  function contextAuthor() {
    let c = o.context;
    try { if (typeof c === 'function') c = c(); } catch { return null; }
    let a = c && typeof c === 'object' ? c.author : null;
    try { if (typeof a === 'function') a = a(); } catch { return null; }
    return typeof a === 'string' || Array.isArray(a) ? a : null;
  }
  // {date} and {author} for the CSS print: the front matter's, when the editor has it (the host's context.author when
  // it names no one).
  function frontMatterDate() {
    const fm = fields ? frontMatter : splitFrontMatter(source.value).frontMatter;
    try { const v = fm ? readFrontMatter(fm).values : {}; const c = frontMatterValues(v, { author: contextAuthor() }); return { date: typeof v.date === 'string' ? v.date : undefined, author: c.author }; } catch { return { author: joinNames(contextAuthor() ?? []) }; }
  }
  async function paperArticle() {
    if (typeof PRINT.render !== 'function') return articleForExport();
    feed.flush();
    const r = renderArticle(full(), { render: PRINT.render, imageURL, images: IMAGES, blocks: o.blocks, citations: o.citations, hoverTitles: false,
      math: o.math?.katex || null, mathMacros: o.math?.macros, refNames: o.math?.refNames, document: docSettings(), figures: figureOptions(), access: viewContext(), conditions: ACCESS });
    return r.html;
  }
  /** The paper document, as printHTML makes it: `css: false` leaves the stylesheet out (printCSS gives it). */
  async function paperHTML({ css = true, article } = {}) {
    feed.flush();
    return printHTML({ ...printSettings(), css, article: article ?? await paperArticle() });
  }
  let printFrame = null;
  // Whether Print prints the drawn pages: in Pages layout (what you see), and whenever the document's headers, footers,
  // or numbering are its own, or a section sets its own (pages.js, customPages), since CSS can't restart page numbers
  // or count a section's pages, and Firefox and Safari draw no CSS headers at all. And whenever a section has columns,
  // which Safari doesn't print from CSS (print-columns.js), or pages that lie their own way. And in WebKit, a landscape page: only drawn pages can be turned
  // to fill its upright paper (print.js, turnedPrintCSS).
  const printsPages = () => {
    if (pageView === 'pages' || (WEBKIT && turnedPrintCSS(pageSetup(printSettings())))) return true;
    const article = pagesArticle();
    return /<div class="di-columns\b/.test(article) || / data-di-orientation="/.test(article) || customPages(docSettings(), htmlSections(article));
  };
  // WebKit's print window isn't told the page's paper, so a page on any but the everyday one says which to choose there,
  // once for each size. Drawn pages turn to fill upright paper by themselves; text that flows onto the paper can't (a host's
  // print.render, or print.pages: false), so there a landscape page says to choose Landscape. Resolves to whether to go on.
  const WEBKIT = /^Apple/.test(navigator.vendor || ''), paperSaid = new Set();
  function askPaper(drawn) {
    if (!WEBKIT) return Promise.resolve(true);
    const setup = pageSetup(printSettings()), paper = paperToChoose(setup, navigator.language), lying = !drawn && !!turnedPrintCSS(setup);
    const key = `${paper}${lying ? ', landscape' : ''}`;
    if (!key || paperSaid.has(key)) return Promise.resolve(true);
    const choose = [paper && `${paper} paper`, lying && 'Landscape'].filter(Boolean).join(' and ');
    const why = ['Safari can’t choose this for you.', lying && 'In the print window, choose Landscape.',
      paper && `In the print window, set Paper Size to ${paper}; if it isn’t listed, add it with Manage Custom Sizes…. On other paper, pages may be cut or print small.`].filter(Boolean).join(' ');
    return new Promise(resolve => {
      const go = el('button', { type: 'button', class: 'di-primary di-print-go', text: 'Print…' }), cancel = el('button', { type: 'button', class: 'di-quiet', text: 'Cancel' });
      const ask = el('dialog', { class: 'di-dialog di-ask di-print-paper', 'aria-labelledby': 'di-print-paper-title', 'aria-describedby': 'di-print-paper-why' }, [
        el('h2', { id: 'di-print-paper-title', text: `Choose ${choose} in the print window` }),
        el('p', { id: 'di-print-paper-why', text: why }),
        el('div', { class: 'di-actions' }, [cancel, go])]);
      const done = ok => { ask.close(); ask.remove(); if (ok) paperSaid.add(key); resolve(ok); };
      go.addEventListener('click', () => done(true)); cancel.addEventListener('click', () => done(false));
      ask.addEventListener('cancel', e => { e.preventDefault(); done(false); });
      root.append(ask); ask.showModal(); go.focus();
    });
  }
  async function printDrawnPages(opener, { notes = false, tiles = null } = {}) {
    let r = notes ? null : pagesDrawn && pageView === 'pages' && pagesDrawn.text === source.value && pagesDrawn.access === viewKey() && pagesDrawn.settings === JSON.stringify(printSettings().settings) ? pagesDrawn : null;
    if (!r) {
      // Measured in a place of its own: outside Pages layout the pages' own pane is hidden, where nothing has a size,
      // so nothing seemed too long and a section went on one page, cut off at its foot.
      const into = el('div', { class: 'di-sheets' }), host = el('div', { class: 'di-print-stage', 'aria-hidden': 'true', 'data-di-theme': 'light' });
      const shadow = host.attachShadow({ mode: 'open' });
      if (pagesSheet) shadow.adoptedStyleSheets = [pagesSheet];
      shadow.append(into);
      root.append(host);
      try { r = await layPages(into); } finally { host.remove(); }
      if (!r) { announce('Not printed: the pages were being laid out again. Try again.'); return; }
      if (pageView === 'pages') drawPages();
    }
    // Comments print only through Print with comments…: otherwise not their marks, nor the words in a mark's label.
    const pages = r.pages.map(p => (notes ? p.sheet.cloneNode(true) : unmarkComments(p.sheet.cloneNode(true))));
    if (printFrame) printFrame.remove();
    const frame = printFrame = el('iframe', { class: 'di-print-frame', title: 'Print view', 'aria-hidden': 'true', tabindex: '-1' });
    root.append(frame);
    const win = frame.contentWindow, doc = frame.contentDocument;
    doc.open(); doc.write(`<!DOCTYPE html><html lang="${esc(document.documentElement.lang || 'en')}" data-di-theme="light"><head><meta charset="utf-8"><title>${esc(docTitle() || 'Article')}</title></head><body><div class="di-sheets"></div></body></html>`); doc.close();
    doc.querySelector('.di-sheets').append(...pages.map(n => doc.importNode(n, true)));
    try {
      const sheet = new win.CSSStyleSheet();
      sheet.replaceSync(pagesCSS(r.setup, r.article) +
        `\nhtml, body { margin: 0; background: #fff; }\n@page { size: ${r.setup.width} ${r.setup.height}; margin: 0; }\n@media print { .di-sheet { height: calc(${r.setup.height} - 1px); } }` + PRINT_COLUMNS_CSS + (notes ? notePrintCSS(r.setup) : '') + (tiles ? tiled(r.setup, tiles) : (r.mixed ? turnedSheetsCSS(r.setup) : '') + turnedPrintCSS(r.setup, { mixed: r.mixed })));
      doc.adoptedStyleSheets = [sheet];
    } catch { /* a browser without constructable stylesheets prints the pages unstyled rather than not at all */ }
    await Promise.all([...doc.images].map(img => img.complete ? null : new Promise(ok => {
      img.addEventListener('load', ok, { once: true }); img.addEventListener('error', ok, { once: true }); setTimeout(ok, 4000); })));
    await doc.fonts?.ready;
    setPrintColumns(doc.querySelector('.di-sheets'));
    const noted = notes ? notePages(doc.querySelector('.di-sheets'), commentBridge(), id => threadsNow().find(t => t.id === id && (t.open || showResolved)) || null) : 0;
    const sheets = tiles ? tileSheets(doc.querySelector('.di-sheets'), r.setup, tiles) : 0;
    const done = () => {
      if (opener?.isConnected && opener !== document.body) opener.focus(); else source.focus();
      setTimeout(() => { if (printFrame === frame) { frame.remove(); printFrame = null; } }, 500);
    };
    win.addEventListener('afterprint', done, { once: true });
    win.focus();
    win.print();
    announce(tiles ? `Printing the article across ${sheets} sheets.` : `Printing the article: ${r.pages.length} page${r.pages.length === 1 ? '' : 's'}, ${notes ? `with ${noted} comment${noted === 1 ? '' : 's'} beside them` : 'as Pages shows them'}.`);
  }
  // Sheets that lie on their side are turned in WebKit, as landscape pages are.
  const tiled = (setup, tiles) => { const plan = tilePlan(setup, tiles.paper, tiles); return tilesCSS(plan) + turnedPrintCSS({ width: `${plan.width}mm`, height: `${plan.height}mm` }); };
  // File → Print across sheets…: each page in pieces on everyday paper, to be joined (tiles.js). Comments stay out.
  async function printAcross() {
    const opener = document.activeElement;
    feed.flush();
    if (accessBlocked('Print')) return;
    const pages = pageView === 'pages' && pagesDrawn?.text === source.value ? pagesDrawn.pages.length : null;
    const tiles = await askTiles({ el, root, setup: pageSetup(printSettings()), pages, locale: navigator.language, webkit: WEBKIT });
    if (tiles) await printDrawnPages(opener, { tiles }); else opener?.focus?.();
  }
  // File → Print with comments…: the pages with their notes at the right. The choice is the command itself, never a
  // setting, so Print… can't take comments along by mistake. The comments shown now: open ones, and resolved ones where
  // View shows them; a copy that hides comments, or a passage, prints none of what it hides.
  async function printWithComments() {
    const opener = document.activeElement;
    feed.flush();
    if (accessBlocked('Print')) return;
    if (!await askPaper(true)) { opener?.focus?.(); return; }
    const hid = !marksShown();
    if (hid) { printingNotes = true; render(); }
    try {
      if (preview.classList.contains('di-updating')) render();
      if (!shownIds(preview).length) { announce('Not printed: this copy shows no comments. Print… prints it without them.'); return; }
      await printDrawnPages(opener, { notes: true });
    } finally { if (hid) { printingNotes = false; render(); } }
  }
  async function printArticle() {
    if (typeof FILE.print === 'function') { hostItem(FILE.print)(); return; }
    if (!FILE.print) return;
    const opener = document.activeElement;
    feed.flush();
    if (accessBlocked('Print')) return;
    const drawn = PRINT.pages !== false && typeof PRINT.render !== 'function' && printsPages();
    if (!await askPaper(drawn)) { opener?.focus?.(); return; }
    if (drawn) {
      // Annotated prints as it looks, comments and all; every other view prints without them.
      await printDrawnPages(opener, { notes: annotated && !!printNotesItem && shownIds(preview).length > 0 });
      return;
    }
    const article = await paperArticle();
    const html = await paperHTML({ css: false, article });
    if (printFrame) printFrame.remove();
    const frame = printFrame = el('iframe', { class: 'di-print-frame', title: 'Print view', 'aria-hidden': 'true', tabindex: '-1' });
    root.append(frame);
    const win = frame.contentWindow, doc = frame.contentDocument;
    doc.open(); doc.write(html); doc.close();
    try {
      const sheet = new win.CSSStyleSheet();
      sheet.replaceSync(printCSS({ ...printSettings(), article }));   // with the boxes' custom values as rules
      doc.adoptedStyleSheets = [sheet];
    } catch { /* a browser without constructable stylesheets prints the article unstyled rather than not at all */ }
    // Pictures drawn before printing (each waits at most a few seconds).
    await Promise.all([...doc.images].map(img => img.complete ? null : new Promise(ok => {
      img.addEventListener('load', ok, { once: true }); img.addEventListener('error', ok, { once: true }); setTimeout(ok, 4000); })));
    await doc.fonts?.ready;
    // Afterwards, focus goes back where it was (the text, or the menu's button), and the frame goes.
    const done = () => {
      if (opener?.isConnected && opener !== document.body) opener.focus(); else source.focus();
      setTimeout(() => { if (printFrame === frame) { frame.remove(); printFrame = null; } }, 500);
    };
    win.addEventListener('afterprint', done, { once: true });
    win.focus();
    win.print();
    announce('Printing the article.');
  }
  Object.assign(COMMANDS, {
    save: doSave,
    print: () => { printArticle(); },
    'print-comments': () => { printWithComments(); },
    'print-tiles': () => { printAcross(); },
    ...Object.fromEntries(FILE.export.map(x => ['export-' + x, exportAs[x]])),
    ...Object.fromEntries([['file-new', FILE.new], ['file-open', FILE.open], ['save-version', FILE.saveVersion], ['versions', FILE.versions],
      ['settings', FILE.settings]].filter(([, fn]) => typeof fn === 'function').map(([k, fn]) => [k, hostItem(fn)]))
  });
  // Edit (edit-menu.js). Undo, Redo, Cut, and Copy act on the text pane as its own keys do (one Undo history); Paste
  // reads the clipboard where the browser allows it, and says to use ⌘V where it doesn't.
  const selection = () => ({ a: source.selectionStart, b: source.selectionEnd });
  async function clip(cut) {
    source.focus();
    const { a, b } = selection();
    if (a === b) { announce('Select some text first.'); return; }
    if (document.execCommand?.(cut ? 'cut' : 'copy')) return;
    try {
      await navigator.clipboard.writeText(source.value.slice(a, b));
      if (cut) replace(a, b, '');
    } catch { announce(`This browser didn’t let the menu ${cut ? 'cut' : 'copy'}: press ${keyName(cut ? 'X' : 'C')} instead.`); }
  }
  const editItems = {
    undo: () => undoStep(),
    redo: () => { source.focus(); if (source.tidy) source.redo(); else document.execCommand?.('redo'); },
    cut: () => clip(true),
    copy: () => clip(false),
    paste: async () => {
      const { a, b } = selection();
      let text;
      try { text = await navigator.clipboard.readText(); }
      catch { source.focus(); announce(`This browser didn’t let the menu paste: press ${keyName('V')} in the text instead.`); return; }
      if (text) replaceAs('paste', a, b, text, null, { types: ['text/plain'] }); else source.focus();
    },
    'select-all': () => { source.focus(); source.setSelectionRange(0, source.value.length); },
    find: () => findBar?.show(),
    'find-versions': async () => { if (findBar) findBar.show({ scope: 'versions' }); else { await openVersions(); versionsPanel?.showFind(); } }
  };
  for (const [cmd, key] of [['undo', 'undo'], ['redo', 'redo'], ['cut', 'cut'], ['copy', 'copy'], ['paste', 'paste'], ['select-all', 'selectAll'], ['find', 'find'], ['find-versions', 'findInVersions']]) {
    if (EDIT[key] === true) COMMANDS[cmd] = editItems[cmd];
    else if (typeof EDIT[key] === 'function') COMMANDS[cmd] = hostItem(EDIT[key]);
  }
  if (FILE.saveVersion === true) COMMANDS['save-version'] = () => askName({ title: 'Save a named version', action: 'Save' });
  if (FILE.versions === true) COMMANDS.versions = () => openVersions();
  if (FILE.revert === true) { COMMANDS.revert = () => askRevert(lastSaveTarget()); COMMANDS['revert-more'] = () => openVersions(); }
  else if (typeof FILE.revert === 'function') COMMANDS.revert = hostItem(FILE.revert);
  if (revertButton) revertButton.addEventListener('click', () => COMMANDS.revert());
  FILE.more.forEach((x, i) => { if (x.items) x.items.forEach((y, j) => { COMMANDS[`more-${i}-${j}`] = hostItem(y.run); }); else COMMANDS['more-' + i] = hostItem(x.run); });
  if (FILE.settings === true) COMMANDS.settings = () => openDocDialog();
  if (TOOLS.count === true) COMMANDS.count = () => openCountDialog();
  else if (typeof TOOLS.count === 'function') COMMANDS.count = hostItem(TOOLS.count);
  for (const t of TOOLS.items) COMMANDS['tool-' + t.id] = hostItem(t.run);
  if (typeof TOOLS.compare === 'function') COMMANDS['compare-versions'] = hostItem(TOOLS.compare);
  else if (TOOLS.compare && VERS.on) COMMANDS['compare-versions'] = () => openHistoryPanel('compare');
  if (typeof TOOLS.authorship === 'function') COMMANDS['who-wrote-what'] = hostItem(TOOLS.authorship);
  else if (TOOLS.authorship && VERS.on) COMMANDS['who-wrote-what'] = () => openHistoryPanel('authorship');
  if (cuesItem) COMMANDS['check-cues'] = typeof TOOLS.cues === 'function' ? hostItem(TOOLS.cues) : () => openCues();
  // The meter opens Count (by click, or Enter or Space when it has focus); Escape hides its tooltip until it is left.
  if (meter) {
    meter.classList.toggle('di-meter-opens', !!COMMANDS.count);
    meter.addEventListener('click', () => { if (COMMANDS.count) COMMANDS.count(); });
    meter.addEventListener('keydown', e => {
      if ((e.key === 'Enter' || e.key === ' ') && COMMANDS.count) { e.preventDefault(); COMMANDS.count(); }
      else if (e.key === 'Escape' && !meter.classList.contains('di-meter-quiet')) { e.preventDefault(); e.stopPropagation(); meter.classList.add('di-meter-quiet'); }
    });
    const awake = () => meter.classList.remove('di-meter-quiet');
    meter.addEventListener('blur', awake);
    meter.addEventListener('mouseleave', awake);
  }
  if (typeof FILE.importFile === 'function') COMMANDS.open = hostItem(FILE.importFile);
  if (typeof FILE.importCitations === 'function') COMMANDS.import = hostItem(FILE.importCitations);

  // ---------- The text's context menu (context-menu.js) ----------
  // Right-click in the text, or Shift+F10 or the menu key, opens a small menu at the pointer or the caret, drawn as the
  // menubar's menus are. What it holds depends on where: a selection, a chip, or empty text. Alt (Option) with the
  // right-click gives the browser's own menu, for its spelling suggestions; `contextMenu: false` turns ours off.
  // Other features add items to `contextItems` (comments: Comment…); hosts through the option's `items`.
  const CTX = resolveContextMenu(o);
  for (const p of CTX.problems) console.warn('draft.inator: ' + p);
  const contextItems = createContextItems();
  // Comments: Comment… on a selection; Open comment thread inside a highlighted stretch (the innermost, where comments
  // overlap; a resolved one only while resolved comments are shown).
  const commentIn = (start, end) => {
    if (!COMMENTS_ON || !hasComments(full())) return null;
    const { anchors, threads } = findComments(full());
    const a = Math.min(start, end) - frontMatter.length, z = Math.max(start, end) - frontMatter.length;
    const hits = anchors.filter(x => !x.point && x.inner.start <= a && z <= x.inner.end && x.inner.end > x.inner.start)
      .filter(x => { const t = threads.find(y => y.id === x.id); return t && (t.open || showResolved); })
      .sort((p, q) => (p.inner.end - p.inner.start) - (q.inner.end - q.inner.start));
    return hits[0]?.id || null;
  };
  if (COMMENTS_ON) {
    contextItems.add({ id: 'comment', label: 'Comment…', icon: 'comment', key: MAC ? '⌘⌥M' : 'Ctrl+Alt+M', when: ctx => ctx.kind === 'selection', run: () => newComment() });
    contextItems.add({ id: 'suggest', label: 'Suggest a change…', icon: 'suggest', when: ctx => ctx.kind === 'selection', run: () => newSuggestion() });
    contextItems.add({ id: 'comment-thread', label: 'Open comment thread', icon: 'comments', when: ctx => ctx.kind !== 'chip' && !!commentIn(ctx.selection.start, ctx.selection.end),
      run: ctx => { const id = commentIn(ctx.selection.start, ctx.selection.end); if (id) openComment(id); } });
  }
  const canWrite = !!(globalThis.navigator?.clipboard?.writeText && window.isSecureContext);
  let ctxMenu = null, ctxKeyHeld = false;
  const keyText = k => (k && k.length === 1 ? keyName(k) : k);
  // Where the caret is on the screen: Tidy view asks CodeMirror; a text box is measured with a hidden copy of it.
  function caretPoint() {
    if (source.tidy) { const c = source.caretRect(); if (c) return { x: c.left, y: c.bottom + 2 }; }
    const ta = source.tidy ? sourceBox : source, r = ta.getBoundingClientRect();
    if (source.tidy) return { x: r.left + 24, y: r.top + 24 };
    const cs = getComputedStyle(ta), m = document.createElement('div'), probe = document.createElement('span');
    for (const k of ['boxSizing', 'width', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'borderTopWidth', 'borderRightWidth',
      'borderBottomWidth', 'borderLeftWidth', 'borderStyle', 'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'letterSpacing', 'lineHeight',
      'textTransform', 'wordSpacing', 'textIndent', 'tabSize']) m.style[k] = cs[k];
    Object.assign(m.style, { position: 'fixed', left: '0', top: '0', visibility: 'hidden', whiteSpace: 'pre-wrap', overflowWrap: 'break-word', overflow: 'hidden' });
    m.textContent = ta.value.slice(0, ta.selectionEnd); probe.textContent = '\u200b'; m.append(probe);
    document.body.append(m);
    const mr = probe.getBoundingClientRect(); m.remove();
    const x = r.left + mr.left - ta.scrollLeft, y = r.top + mr.bottom - ta.scrollTop + 2;
    return { x: Math.min(Math.max(x, r.left), r.right), y: Math.min(Math.max(y, r.top), r.bottom) };
  }
  function closeContextMenu(refocus) {
    if (!ctxMenu) return;
    ctxMenu.remove(); ctxMenu = null;
    release(document, 'pointerdown', outsideContext, true);
    release(window, 'resize', dropContext); release(window, 'blur', dropContext);
    if (refocus) source.focus();
  }
  const dropContext = () => closeContextMenu(false);
  let ctxKeyAt = 0;   // when Shift+F10 or the menu key last opened the context menu
  const outsideContext = e => { if (ctxMenu && !ctxMenu.contains(e.target)) closeContextMenu(false); };
  // What the menu is opened on, and what it can offer there.
  function contextNow(hit) {
    const a = source.selectionStart, z = source.selectionEnd, off = frontMatter.length, v = source.value;
    const chips = chipsIn(v);
    const { kind, chip } = contextOf({ start: a, end: z, chips: chips.filter(c => !c.quiet), hit });
    const tidyOn = !!source.tidyOn;
    // The line it was opened on (where the selection starts): a heading, a list item, a quote, a table, a box, code.
    const boxes = findBoxes(v, { presets: BOX_PRESETS }).boxes;
    const line = lineContext(v, a, { tables: findTables(v), boxes, aligns: findAligns(v, { boxes }).aligns, inCode: codeFinder(v) });
    // Just after a floated figure or box (its line, or its box's {box end}, then only blank lines): Stop wrapping here.
    const floatEnds = kind !== 'empty' ? [] : [
      ...(figure ? blocks(v).filter(b => b.kind === 'figure').filter(b => { try { const d = figure.fromBlock(b.match); return d.wrap && (d.align === 'left' || d.align === 'right'); } catch { return false; } }).map(b => b.end) : []),
      ...boxes.filter(b => b.box.float === 'left' || b.box.float === 'right').map(b => b.close.end)];
    return {
      kind, line, at: off + z, text: whole(), afterFloat: floatEnds.length > 0 && afterFloat(v, a, floatEnds),
      selection: { start: off + a, end: off + z, text: v.slice(a, z) },
      chip: chip && { kind: chip.kind, fixed: !!chip.fixed, start: off + chip.from, end: off + chip.to, text: v.slice(chip.from, chip.to) },
      body: { chip, chips },
      has: { cut: !!COMMANDS.cut, copy: !!COMMANDS.copy, paste: canPaste && !!COMMANDS.paste, copyTag: canWrite, citation: !!cite && !INSERT_OFF.has('citation'), reference: !!o.math?.katex && !INSERT_OFF.has('reference'),
        footnote: !INSERT_OFF.has('footnote'), box: !INSERT_OFF.has('box'), align: !INSERT_OFF.has('align-center'), break: !!INSERT.break, space: !!INSERT.space, lineBreak: !!INSERT.lineBreak, special: !!INSERT.special, equation: !!o.math?.katex && !INSERT_OFF.has('equation'), figure: !!figure && !INSERT_OFF.has('figure'),
        table: !INSERT_OFF.has('table'), move: tidyOn && !!chip && !chip.fixed, find: typeof COMMANDS.find === 'function', count: typeof COMMANDS.count === 'function' }
    };
  }
  // The editor's own items, run: Cut, Copy, Paste, and Find are the Edit menu's (as configured there). A citation or
  // cross-reference on a selection goes after it, never in its place.
  const after = () => source.setSelectionRange(source.selectionEnd, source.selectionEnd);
  // Format ▸'s heading levels, Normal text, Quote, and lists change the line's marks only (lineFormat): Heading 3 on a
  // ## line makes it ###, not ### ##.
  const NAMES = { 0: 'Normal text', 1: 'Heading 1', 2: 'Heading 2', 3: 'Heading 3', quote: 'Quote', ul: 'Bulleted list', ol: 'Numbered list' };
  const formatLines = (what, ctx) => {
    const r = lineFormat(source.value, source.selectionStart, source.selectionEnd, what);
    if (r.text === source.value.slice(r.start, r.end)) return;
    replace(r.start, r.end, r.text, r.select);
    const was = ctx.line || {};
    announce(typeof what === 'number' ? `${NAMES[what]}.` : `${NAMES[what]} ${(what === 'quote' ? was.quote : was.list === what) ? 'off' : 'on'}.`);
  };
  const CONTEXT_RUN = {
    citation: () => { after(); COMMANDS.citation(); },
    reference: () => { after(); COMMANDS.reference(); },
    figure: () => { after(); COMMANDS.figure(); },
    'wrap-here': () => COMMANDS['break-wrap'](),
    h1: ctx => formatLines(1, ctx), h2: ctx => formatLines(2, ctx), h3: ctx => formatLines(3, ctx), normal: ctx => formatLines(0, ctx),
    quote: ctx => formatLines('quote', ctx), ul: ctx => formatLines('ul', ctx), ol: ctx => formatLines('ol', ctx),
    'chip-edit': ctx => openChip(ctx.body.chip.from),
    'chip-remove': ctx => {
      const c = ctx.body.chip, v = source.value;
      // An align block's line takes the other with it, keeping the text between (No alignment).
      if (c.kind === 'align' || c.kind === 'align-end') { source.setSelectionRange(c.from, c.from); alignCommand('none'); return; }
      if (c.kind === 'link') {   // its words stay
        const l = linksIn(v).find(x => x.close.start === c.from);
        if (!l) return;
        const words = v.slice(l.words.start, l.words.end);
        replaceAs('block', l.start, l.end, words, [words.length, words.length], null);
        announce('Link removed; its words stay. Undo puts it back.');
        return;
      }
      const pair = c.kind === 'box' || c.kind === 'box-end' ? ctx.body.chips.find(x => x.from !== c.from && (x.kind === 'box' || x.kind === 'box-end') &&
        findBoxes(v, { presets: BOX_PRESETS }).boxes.some(b => [c.from, x.from].every(p => (p >= b.open.start && p <= b.open.end) || (p >= b.close.start && p <= b.close.end)))) : null;
      const r = removeChip(v, c, { pair });
      replaceAs('block', r.start, r.end, r.text, [r.text.length, r.text.length], null);
      announce(`${String(c.title || c.kind).split(/[.:] /)[0]} removed. Undo puts it back.`);
    },
    'chip-copy': async ctx => {
      const link = ctx.chip.kind === 'link' && linksIn(source.value).find(x => x.close.start === ctx.body.chip.from);
      try { await navigator.clipboard.writeText(link ? link.address : ctx.chip.text); announce(link ? 'Address copied.' : 'Tag copied.'); } catch { announce('The browser didn’t allow copying here.'); }
    },
    'chip-move': ctx => source.moveHint(ctx.body.chip.from)
  };
  function runContext(it, ctx) {
    if (it.section === 'more') { feed.flush(); return it.run(); }
    if (CONTEXT_RUN[it.id]) return CONTEXT_RUN[it.id](ctx);
    if (COMMANDS[it.id]) return COMMANDS[it.id]();
  }
  function openContextMenu(point, hit, byKeys) {
    closeContextMenu(false);
    const ctx = contextNow(hit);
    const publicCtx = { kind: ctx.kind, at: ctx.at, text: ctx.text, selection: ctx.selection, chip: ctx.chip };
    const list = contextMenuItems(ctx, [...contextItems.list().map(i => ({ ...i, when: () => i.when(publicCtx), run: () => i.run(publicCtx) })),
      ...CTX.items.map(i => ({ ...i, host: true, when: () => i.when(publicCtx), run: () => i.run(api, publicCtx) }))]);
    if (!list.length) return false;
    const what = ctx.kind === 'chip' ? `the ${({ 'box-end': 'box', display: 'equation', math: 'equation', ref: 'cross-reference', 'footnote-def': 'footnote’s note', nbsp: 'non-breaking space', space: 'space', 'line-break': 'line break', 'thin-space': 'thin space', 'thin-nbsp': 'thin non-breaking space', 'soft-hyphen': 'soft hyphen', 'nb-hyphen': 'non-breaking hyphen', 'access-syntax': 'access', 'access-escape': 'access' })[ctx.chip.kind] || ctx.chip.kind}` : ctx.kind === 'selection' ? 'the selection' : 'the text';
    // Items and submenus (Format ▸, Insert ▸, Break ▸), drawn as the menubar's are: a submenu with makeSub, an item
    // with a check (Heading 2 ✓) as a menuitemradio or menuitemcheckbox, its check where the icon would be.
    const ctxSubs = [], byId = new Map();
    const draw = l => l.map(it => {
      if (it === 'separator') return sep();
      byId.set(it.id, it);
      if (it.submenu) { const sub = makeSub(it.label, draw(it.submenu), it.icon && (GLYPHS[it.icon] || ICONS[it.icon]) ? it.icon : null, { 'data-ctx-sub': it.id, tabindex: '-1' }); ctxSubs.push(sub); return sub.wrap; }
      const checkable = it.role === 'menuitemradio' || it.role === 'menuitemcheckbox';
      return el('button', { type: 'button', role: it.role || 'menuitem', 'data-ctx': it.id, tabindex: '-1', ...(checkable && { 'aria-checked': String(!!it.checked) }) },
        [!(checkable && it.checked) && it.icon && (GLYPHS[it.icon] || ICONS[it.icon]) && mark(it.icon), el('span', { text: it.label }),
          it.key && !(it.id === 'find' && typeof EDIT.find === 'function') && el('kbd', { class: 'di-key', text: keyText(it.key), 'aria-hidden': 'true' })].filter(Boolean));
    });
    const menu = el('div', { class: 'di-menu di-context-menu', role: 'menu', tabindex: '-1', 'aria-label': `Actions for ${what}` }, draw(list));
    root.append(menu); ctxMenu = menu;
    // Kept inside the window: shifted left, or opened upwards, where it would run off.
    const w = menu.offsetWidth, h = menu.offsetHeight, W = document.documentElement.clientWidth, H = document.documentElement.clientHeight;
    menu.style.left = Math.max(4, Math.min(point.x, W - w - 4)) + 'px';
    menu.style.top = Math.max(4, point.y + h > H - 4 ? Math.max(4, point.y - h) : point.y) + 'px';
    // A submenu opens to the right, or to the left where the window ends, and moves up where it would run off below.
    const openCtxSub = (sub, focus) => {
      sub.menu.classList.remove('di-sub-left'); sub.menu.style.top = '';
      openSub(sub, focus, ctxSubs);
      const r = sub.menu.getBoundingClientRect();
      if (r.right > W - 4) sub.menu.classList.add('di-sub-left');
      if (r.bottom > H - 4) sub.menu.style.top = `calc(-.4rem - ${Math.ceil(r.bottom - H + 8)}px)`;
    };
    for (const sub of ctxSubs) {
      sub.wrap.addEventListener('mouseenter', () => openCtxSub(sub, false));
      sub.wrap.addEventListener('mouseleave', () => closeSub(sub, false, ctxSubs));
    }
    const subOf = item => ctxSubs.find(x => x.item === item);
    const items = (m = menu) => subItemsOf(m);
    // From the keyboard the first item has focus; from the pointer the menu itself does (nothing highlighted, as in the
    // system's own menus), and Down or Up then goes to the first or last item.
    (byKeys ? items()[0] : menu).focus();
    // The keys work in whichever menu has focus (the top, or a submenu): Up, Down, Home, End, and a letter move in it;
    // Right (or Enter) opens a submenu, Left or Escape goes back out of one, as in the menubar; Escape at the top, or
    // Tab, closes the menu.
    menu.addEventListener('keydown', e => {
      const here = document.activeElement?.closest?.('[role=menu]') || menu;
      const inSub = ctxSubs.find(x => x.menu === here);
      const l = items(here), i = l.indexOf(document.activeElement), sub = subOf(document.activeElement);
      if (sub && (e.key === 'ArrowRight' || e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); e.stopPropagation(); openCtxSub(sub, true); }
      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); l[i < 0 ? (e.key === 'ArrowDown' ? 0 : l.length - 1) : (i + (e.key === 'ArrowDown' ? 1 : l.length - 1)) % l.length]?.focus(); }
      else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); l[e.key === 'Home' ? 0 : l.length - 1]?.focus(); }
      else if (inSub && (e.key === 'ArrowLeft' || e.key === 'Escape')) { e.preventDefault(); e.stopPropagation(); closeSub(inSub, true, ctxSubs); }
      else if (e.key === 'Escape' || e.key === 'Tab' || (e.key === 'F10' && e.shiftKey) || e.key === 'ContextMenu') { e.preventDefault(); e.stopPropagation(); closeContextMenu(true); }
      else if (e.key.length === 1 && /\S/.test(e.key)) {   // a letter: the next item starting with it
        const k = e.key.toLowerCase(), next = [...l.slice(i + 1), ...l.slice(0, i + 1)].find(b => b.textContent.trim().toLowerCase().startsWith(k));
        if (next) { e.preventDefault(); next.focus(); }
      }
    });
    menu.addEventListener('contextmenu', e => e.preventDefault());
    menu.addEventListener('click', e => {
      const sb = e.target.closest('[data-ctx-sub]');
      // A click opens it (the pointer on its way has usually opened it already: a click doesn't close it again).
      if (sb) { openCtxSub(subOf(sb), true); return; }
      const b = e.target.closest('[data-ctx]'); if (!b) return;
      const it = byId.get(b.dataset.ctx);
      closeContextMenu(true);
      try { const r = runContext(it, ctx); if (r && r.catch) r.catch(err => console.error(err)); } catch (err) { console.error(err); }
    });
    // The right-click's own pointerdown has been and gone: the next one outside closes it.
    hold(document, 'pointerdown', outsideContext, true);
    hold(window, 'resize', dropContext); hold(window, 'blur', dropContext);
    return true;
  }
  if (CTX.on) {
    source.addEventListener('contextmenu', e => {
      if (e.altKey || dialog.open) return;   // Alt (Option): the browser's own menu, with spelling suggestions
      if (ctxKeyHeld) { e.preventDefault(); return; }   // already opened from the keyboard (some systems send this on the key's release)
      let hit = null;
      if (source.tidy) {
        hit = source.chipFor(e.target);
        // A right-click outside the selection puts the caret there first (CodeMirror leaves it where it was). Without
        // scrolling: it's where the pointer is, and a scroll closes the menu (dropContext), so a right-click near the
        // pane's bottom edge (the access sample's passage chips) opened the menu and closed it again at once.
        const pos = !hit && source.posAtPoint(e.clientX, e.clientY);
        if (pos != null && (pos < source.selectionStart || pos > source.selectionEnd)) source.selectQuietly(pos, pos);
        if (hit) source.selectQuietly(hit.from, hit.from);
      }
      const fromKeys = !e.clientX && !e.clientY;
      if (openContextMenu(fromKeys ? caretPoint() : { x: e.clientX, y: e.clientY }, hit, fromKeys)) e.preventDefault();
    });
    source.addEventListener('keydown', e => {
      if (!((e.key === 'F10' && e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) || e.key === 'ContextMenu')) return;
      e.preventDefault();
      ctxKeyHeld = true;
      // Until the key is let go, or the pointer is pressed (a right-click is the pointer's), or a second has passed.
      const done = () => { ctxKeyHeld = false; release(document, 'keyup', up, true); release(document, 'pointerdown', done, true); };
      const up = () => setTimeout(done, 50);
      hold(document, 'keyup', up, true); hold(document, 'pointerdown', done, true);
      setTimeout(done, 1000);
      ctxKeyAt = Date.now();
      openContextMenu(caretPoint(), null, true);
    });
    // A scroll closes the menu, except the text box's own scroll to the caret just after the key opened it (it can
    // land a frame or two later, more so while the preview is busy): then the menu moves to the caret instead.
    source.addEventListener('scroll', () => {
      if (ctxMenu && Date.now() - ctxKeyAt < 400) { closeContextMenu(false); openContextMenu(caretPoint(), null, true); return; }
      dropContext();
    });
  }
  // Printing the page prints the article alone, as the preview draws it (even in Write only), with breaks honored:
  // everything on the way from <html> to the preview is marked, and in print everything beside that path is hidden
  // (editor.css, "Print"). ⌘P stays the browser's; this works for it too, and for print previews that fire no event.
  function markPrintPath() {
    if (FILE.print !== true) return;
    document.querySelectorAll('.di-print-path').forEach(n => { if (!n.contains(preview)) n.classList.remove('di-print-path'); });
    // A site that has hidden the editor (or the part of its page holding it) prints its own page.
    const shown = root.isConnected && !root.closest('[hidden]') && root.getClientRects().length > 0;
    for (let n = preview.parentElement; n; n = n.parentElement) n.classList.toggle('di-print-path', shown);
    preview.classList.add('di-print-target');
  }
  markPrintPath();
  if (FILE.print === true) listen(window, 'beforeprint', () => { if (preview.classList.contains('di-updating')) render(); markPrintPath(); });
  // ⌘P (Ctrl+P) in the editor, in one of its dialogs, or with nothing focused when it is the page's only editor (Safari
  // doesn't focus a button that is clicked, so that is where the key goes after Annotated is pressed): the editor's Print
  // (the article on paper). Elsewhere on the page the key stays the browser's, whose print the stylesheet above limits
  // to the preview.
  if (FILE.print) listen(document, 'keydown', e => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || (e.key || '').toLowerCase() !== 'p') return;
    const path = e.composedPath ? e.composedPath() : [];
    const nobody = (e.target === document.body || e.target === document.documentElement) && document.querySelectorAll('.di-editor').length === 1 && root.getClientRects().length > 0;
    if (!nobody && !path.includes(root) && !path.some(n => n instanceof Element && n.matches?.('dialog.di-dialog, .di-versions, .di-tab-pop'))) return;
    e.preventDefault();
    printArticle();
  });
  // ⌘\ (Ctrl+\) toggles Write only and the two panes; ⌥⌘1 to ⌥⌘4 (Ctrl+Alt+1 to 4) choose an arrangement
  // (offered.js, layoutShortcut). Heard as ⌘S is: anywhere in the editor, or with nothing focused when it is the page's
  // only editor; not while one of its modal dialogs is open. A key for an arrangement the host doesn't offer (`layouts`)
  // is left to the page and browser, and `layoutKeys: false` leaves them all. AltGr is left alone.
  if (LAYOUT_KEYS && OFFERED_LAYOUTS.length > 1) listen(document, 'keydown', e => {
    if (e.defaultPrevented || !root.isConnected) return;
    const act = layoutShortcut({ key: e.key, code: e.code, metaKey: e.metaKey, ctrlKey: e.ctrlKey, altKey: e.altKey, shiftKey: e.shiftKey,
      altGraph: !!e.getModifierState?.('AltGraph') }, MAC);
    if (!act) return;
    const path = e.composedPath ? e.composedPath() : [];
    const ours = path.includes(root) || path.some(n => n instanceof Element && n.matches?.('.di-versions, .di-tab-pop'));
    const nobody = e.target === document.body || e.target === document.documentElement;
    if (!ours && !(nobody && document.querySelectorAll('.di-editor').length === 1)) return;
    let modal = false;
    try { modal = !!root.querySelector('dialog:modal'); } catch { modal = !!root.querySelector('dialog[open]:not(.di-v-dialog)'); }
    if (modal) return;
    const to = act.toggle ? toggleLayout(root.dataset.layout, OFFERED_LAYOUTS, layoutBack) : OFFERED_LAYOUTS.includes(act.layout) ? act.layout : null;
    if (!to) return;
    e.preventDefault();
    if (to !== root.dataset.layout) setLayout(to); else announce(`Already ${LAYOUTS.find(l => l.id === to).label.toLowerCase()}.`);
  });
  // ⌘S (Ctrl+S) anywhere in the editor: Save, when File has Save; otherwise the key is left to the page and browser.
  // Heard on the document, so it also works from the editor's dialogs and panels, and with nothing focused (after a
  // click on blank space); a press in another editor or field on the page is left to it.
  if (FILE.save) listen(document, 'keydown', e => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || (e.key || '').toLowerCase() !== 's') return;
    const path = e.composedPath ? e.composedPath() : [];
    const ours = path.includes(root) || path.some(n => n instanceof Element && n.matches?.('dialog.di-dialog, .di-versions, .di-tab-pop'));
    const nobody = e.target === document.body || e.target === document.documentElement;
    if (!ours && !(nobody && document.querySelectorAll('.di-editor').length === 1)) return;
    e.preventDefault();
    doSave();
  });
  if (doneButton) doneButton.addEventListener('click', () => { feed.flush(); o.done(whole()); });

  // ---------- Done, Discard changes…, and Escape (close.js; docs/versions-and-save.md, "Done, Save, and Discard") ----------
  // The text as the editor opened it, and when: what Discard changes… goes back to. Whether a Save reached the host
  // since then (the host may want to write the opening text back after a Discard).
  let openingText = '', openedAt = new Date().toISOString(), savedSinceOpen = false, closing = false;
  // The two facts the head's states come from, and nothing else (Randal, 30 Dec 2026: the states didn't follow edits):
  //   unsaved()       changed since the last save: Save, Revert, and Done (Save's "Nothing to save" is the same test).
  //   sinceOpening()  changed since the editor opened: Discard changes….
  // The last save is the host's (base: the text as it was opened, or as last saved); with versions alone, the newest
  // saved version as well. showSaveBlocked() recomputes all three buttons from these.
  const lastSavedText = () => {
    try { if (!o.save && WRITES && latest.text != null && latest.info && latest.info.kind !== 'auto') return latest.text; } catch { /* not set up yet */ }
    return base;
  };
  const unsaved = () => { const t = whole(); return t !== base && t !== lastSavedText(); };
  const sinceOpening = () => whole() !== openingText;
  // Discard changes… (the head's and File's) is on only when the text differs from the text as it was opened; dimmed
  // otherwise (aria-disabled, so the head's can still be reached and says why). Called with Save's (showSaveBlocked),
  // on every change and after a save, and when a sitting starts (callClose).
  function updateCloseStates() {
    if (!CLOSE.discard) return;
    let changed = false;
    try { changed = sinceOpening(); } catch { changed = false; }   // (before the text is set up: nothing yet)
    if (discardButton2) {
      if (changed) { discardButton2.removeAttribute('aria-disabled'); discardButton2.title = discardTitle; }
      else { discardButton2.setAttribute('aria-disabled', 'true'); discardButton2.title = NO_CHANGES; }
    }
    if (discardItem) { discardItem.disabled = !changed; discardItem.title = changed ? '' : NO_CHANGES; }
  }
  // Busy while Done or Discard runs: aria-disabled and aria-busy, never `disabled`, which would push the focus out of the
  // editor (to the host's dialog) when the pressed button had it, so ⌘Enter after a failed save would reach nobody.
  // Presses meanwhile are refused by `closing`. Discard's own dimming comes back from updateCloseStates.
  const busyClose = on => {
    for (const b of [closeDone, discardButton2, closeX]) if (b) {
      if (on) { b.setAttribute('aria-busy', 'true'); b.setAttribute('aria-disabled', 'true'); }
      else { b.removeAttribute('aria-busy'); b.removeAttribute('aria-disabled'); }
    }
    if (!on) updateCloseStates();
  };
  // The host's close, awaited once: a rejection keeps the editor open and says why. Nothing else may close meanwhile.
  async function callClose(reason, text) {
    try {
      await CLOSE.close({ reason, text, savedSinceOpen });
      // A host that keeps the editor and shows it again (a dialog reopened) starts a new sitting: Discard goes back to
      // the text as it was closed.
      openingText = text; openedAt = new Date().toISOString(); savedSinceOpen = false; showSaveBlocked();
      announce(reason === 'done' ? 'Closed.' : 'Changes discarded; closed.');
      return true;
    } catch (e) {
      saved.textContent = 'Not closed: ' + (e?.message || e);
      announce(saved.textContent);
      return false;
    }
  }
  // Done: save through Save's own path (its checks, the host's save, a saved version), then the host's close. With
  // nothing unsaved, no write and no version: it closes. A refused or failed Save keeps the editor open with Save's
  // words; so does typing that arrived while the save was under way (that text isn't saved yet). Pressing Done again,
  // or ⌘S, meanwhile, never writes or closes twice.
  async function doDone({ fromButton = false } = {}) {
    if (!CLOSE.on || closing) return;
    closing = true; busyClose(true);
    try {
      feed.flush();
      if (saveRun) await saveRun;   // a Save already under way: wait for it, then look again
      let text = whole();
      if (FILE.save && unsaved()) {
        const r = await doSave();
        // Save has said why (refused, failed, a conflict and its merge), by the buttons too; the editor stays open, and
        // Done, when it was pressed, keeps the focus (Safari doesn't focus a clicked button: given it here).
        if (!r?.ok) { if (fromButton && !root.querySelector('dialog[open]')) closeDone.focus({ preventScroll: true }); return; }
        text = r.text;
        if (whole() !== text) {
          saved.textContent = 'Not closed: you typed while it was saving, and that isn’t saved yet. Press ' + CLOSE.doneLabel + ' again to save it and close.';
          announce(saved.textContent); return;
        }
      }
      await callClose('done', text);
    } finally { closing = false; busyClose(false); }
  }
  // Discard changes…: asked first, saying what would be lost; then what is there is kept as a version (where versions
  // are on, so nothing is lost for good), the opening text put back (one Undo step), and the host's close called with it.
  let closeJob = null;
  function askClose(kind) {
    if (!closeDialog || closing) return;
    feed.flush();
    const sum = discardSummary({ opening: openingText, current: whole(), openedAt });
    // Nothing would be lost: Discard is dimmed, and pressing it does nothing (a screen reader hears why).
    if (kind === 'discard' && !sum.changed) { announce(NO_CHANGES + '.'); return; }
    const q = kind === 'discard' ? discardQuestion(sum, { versions: WRITES }) : unsavedQuestion(sum, { doneLabel: CLOSE.doneLabel, discard: CLOSE.discard });
    cQuestion.textContent = q.question; cNote.textContent = q.note;
    cRecover.textContent = kind === 'discard' ? q.recover : CLOSE.discard && WRITES ? 'Discarding keeps your changes as a version you can go back to.' : '';
    cRecover.hidden = !cRecover.textContent;
    const choice = (id, text, cls) => { const b = el('button', { type: id === 'cancel' || id === 'keep' ? 'button' : 'submit', class: cls, 'data-choice': id, text }); return b; };
    const buttons = kind === 'discard'
      ? [choice('cancel', 'Cancel', 'di-quiet'), choice('discard', 'Discard changes', 'di-primary di-danger')]
      : q.choices.map(c => choice(c, q.labels[c], c === 'keep' ? 'di-quiet' : c === 'done' ? 'di-primary' : 'di-danger'));
    cActions.replaceChildren(...buttons);
    closeJob = kind;
    if (!closeDialog.open) closeDialog.showModal();
    buttons[0].focus();
  }
  if (closeDialog) {
    cActions.addEventListener('click', e => {
      const b = e.target.closest?.('button[data-choice]');
      if (!b) return;
      e.preventDefault();
      const what = b.dataset.choice;
      if (what !== 'discard' && what !== 'done') { closeDialog.close(); return; }   // its close event gives the text the focus
      closeJob = null; closeDialog.close();
      if (what === 'discard') runDiscard(); else doDone();
    });
    cForm.addEventListener('submit', e => e.preventDefault());   // Enter in the form: only a button decides
    closeDialog.addEventListener('close', () => { if (closeJob !== null) { closeJob = null; source.focus(); } });
  }
  async function runDiscard() {
    if (closing) return;
    closing = true; busyClose(true);
    try {
      feed.flush();
      if (saveRun) await saveRun;
      if (sender) await sender.settled();
      const current = whole();
      if (current !== openingText) {
        const steps = planDiscard({ current, opening: openingText, versions: WRITES });
        const keep = steps.find(st => st.add?.reason === 'before-discard'), mark = steps.find(st => st.add?.reason === 'discard');
        if (keep) {
          try { const r = await makeVersion(keep.add); if (r?.skipped && r.skipped !== 'read-only') throw Object.assign(new Error('versions are stopped'), { code: 'forbidden' }); }
          catch (e) { saved.textContent = 'Not discarded: your changes couldn’t be kept as a version first. ' + versionTrouble(e); announce(saved.textContent); return; }
        }
        restoreUploads(openingText);
        putBack(load(openingText));
        if (mark) makeVersion(mark.add).catch(() => {});   // the text is back; the mark is only for the list
        if (whole() === base) forgetDraft();
        saved.textContent = 'Changes discarded' + (keep ? ' · what you had is the version “before discard”' : '');
        versionsPanel?.isOpen && versionsPanel.refresh();
        if (FILE.revert === true) refreshRevert();
      }
      await callClose('discard', openingText);
    } finally { closing = false; busyClose(false); }
  }
  // Escape and the head's Close (×), in a dialog: closes when nothing is unsaved, asks when something is.
  function requestClose() {
    if (!CLOSE.on || closing) return;
    const act = escapeAction({ on: CLOSE.on, context: 'dialog', dirty: unsaved() });
    if (act === 'ask') askClose('unsaved'); else doDone();
  }
  if (CLOSE.on) {
    COMMANDS.done = () => doDone();
    if (CLOSE.discard) COMMANDS.discard = () => askClose('discard');
    // A double-click is one press: its second click (detail 2) would press Done again the moment a failed save gave
    // the button back, and save again (Randal, 30 Dec 2026: with the demo's failing save, Done closed anyway).
    closeDone.addEventListener('click', e => { if (e.detail > 1) return; doDone({ fromButton: true }); });
    discardButton2?.addEventListener('click', () => COMMANDS.discard());
    closeX?.addEventListener('click', requestClose);
    // ⌘Enter (Ctrl+Enter): Done, from anywhere in the editor, ahead of the text pane (CodeMirror's own ⌘Enter adds a
    // line). Not while one of the editor's dialogs is open: there Enter belongs to the dialog.
    listen(window, 'keydown', e => {
      if (e.defaultPrevented || !root.isConnected || !isDoneKey(e, MAC)) return;
      const path = e.composedPath ? e.composedPath() : [];
      const nobody = e.target === document.body || e.target === document.documentElement;
      if (!path.includes(root) && !(nobody && document.querySelectorAll('.di-editor').length === 1)) return;
      if (root.querySelector('dialog[open]')) return;
      e.preventDefault(); e.stopPropagation();
      doDone();
    }, true);
    // Escape, in a dialog only, when nothing of the editor's own is open to close first (a menu, a dialog, Find,
    // Plain): those take Escape themselves. Heard on the document, after them; it never closes over unsaved changes.
    if (CLOSE.context === 'dialog') listen(document, 'keydown', e => {
      if (e.key !== 'Escape' || e.defaultPrevented || !root.isConnected || closing) return;
      const path = e.composedPath ? e.composedPath() : [];
      if (!path.includes(root)) return;
      if (root.querySelector('dialog[open]') || root.classList.contains('di-plain') || root.querySelector('.di-menu:not([hidden])')) return;
      e.preventDefault();
      requestClose();
    });
  }
  COMMANDS.reset = async () => {
    const text = await o.reset();
    base = text;
    replaceAs('reset', 0, source.value.length, load(text));
    source.setSelectionRange(0, 0); source.scrollTop = 0;
    announce('Back to the sample article.');
  };

  // ---------- Pages layout (paginate.js) ----------
  // The preview drawn as pages of the paper's size, with headers and footers, from the paper article (print.js), so
  // it matches File → Print. Laid out again when the text or settings change: once typing pauses and the browser is
  // idle, in steps that give way to typing, and stopped when a newer run starts. Built off screen, then swapped in.
  const shown = () => (pageView === 'pages' ? sheetsEl : preview);
  const pagesSheet = (() => { try { const c = new CSSStyleSheet(); pagesRoot.adoptedStyleSheets = [c]; return c; } catch { return null; } })();
  let pagesTimer = null, pagesRun = 0, pagesDone = null, pagesDrawn = null;
  // The context for {title}, {date}, and {author}: the front matter, when the editor has it, and the title shown.
  function pageContext() {
    const fm = fields ? frontMatter : splitFrontMatter(source.value).frontMatter;
    let values = {};
    try { values = fm ? readFrontMatter(fm).values : {}; } catch { /* front matter it can't read: none */ }
    const ctx = frontMatterValues(values, { title: runningTitle({ ...printSettings(), title: docTitle() }) || docTitle(), locale: navigator.language, author: contextAuthor() });
    return viewConceal().has('authors') || viewConceal().has('running') ? { ...ctx, author: '' } : ctx;
  }
  // The preview's article, made ready for paper (no images inlined: they're on this page already).
  function pagesArticle() {
    if (preview.classList.contains('di-updating')) render();
    const copy = preview.cloneNode(true);
    copy.querySelectorAll('ins.di-suggest-ins').forEach(n => n.remove());   // words only suggested are never on a page
    const inspector = copy.querySelector(':scope > citation-inspector');
    if (inspector) inspector.replaceWith(...inspector.childNodes);
    copy.querySelectorAll('.di-here').forEach(n => n.classList.remove('di-here'));
    copy.querySelectorAll('[aria-busy]').forEach(n => n.removeAttribute('aria-busy'));
    copy.querySelectorAll('.di-jsfig-saved-note').forEach(n => n.remove());
    return paperHTMLOf(copy.innerHTML, { notesHeading: PRINT.notesHeading });
  }
  // The stylesheet for pages: the print stylesheet's text rules (no @page: the sheets are the pages) and sheetCSS, with
  // the article's own values as rules, as print has them: boxes' and figures' (a figure's width:17% would otherwise be
  // lost in the copy, and the picture drawn at its own size: Randal, round 3, "resized the images").
  const pagesCSS = (setup, article) => [PRINT_CSS, BOX_CSS.trim(), PRINT_BOX_CSS, LINE_BREAK_CSS, boxValueCSS(article), figureWidthCSS(article), columnStyleCSS(article), sheetCSS(setup), ALIGN_CSS.trim()].filter(Boolean).join('\n');
  /** Lay the article out as pages into `into`; resolves to paginate's result, or null when a newer run started. */
  async function layPages(into) {
    const run = ++pagesRun;
    const ps = printSettings(), setup = pageSetup(ps), article = pagesArticle();
    if (pagesSheet) pagesSheet.replaceSync(pagesCSS(setup, article) + '\n' + PAGE_COMMENT_CSS + notedCSS(setup));
    into.replaceChildren();
    try {
      const r = await paginate({ html: article, into, settings: ps.settings, setup, ctx: pageContext(), articleClass: paperClass(ps), canceled: () => run !== pagesRun });
      return { ...r, setup, mixed: r.pages.some(p => p.sheet.matches('.di-sheet-turned')), article, text: source.value, access: viewKey(), settings: JSON.stringify(ps.settings) };
    } catch (e) { if (e === paginate.CANCELED) return null; throw e; }
  }
  function pagesSoon(delay = 450) {
    clearTimeout(pagesTimer);
    pagesRun++;   // a run in progress is out of date: it stops at its next step
    const go = () => { pagesDone = drawPages(); };
    pagesTimer = setTimeout(() => (window.requestIdleCallback ? requestIdleCallback(go, { timeout: 1200 }) : go()), delay);
  }
  async function drawPages() {
    const r = await layPages(stageEl).catch(e => { console.warn('draft.inator: the pages could not be laid out:', e); return null; });
    if (!r || pageView !== 'pages') return pagesDrawn;
    const keep = readPane.scrollTop;
    sheetsEl.replaceChildren(...stageEl.children);
    // Comments open from the pages too (paperArticle took the marks' button role out).
    for (const m of sheetsEl.querySelectorAll('.di-comment-mark[aria-label], .di-comment-point[aria-label]')) { m.tabIndex = 0; m.setAttribute('role', 'button'); }
    pagesDrawn = r;
    fitPages();
    const beside = annotated ? drawNotes() : 0;
    readPane.scrollTop = keep;
    const n = r.pages.length;
    pagesCount.textContent = `${n} page${n === 1 ? '' : 's'} · ${r.setup.size}${r.sections.length > 1 ? ` · ${r.sections.length} sections` : ''}${annotated ? ` · ${beside || 'no'} comment${beside === 1 ? '' : 's'}` : ''}`;
    return r;
  }
  // The pages fit the pane's width (never larger than life): scaled as a picture is, so the lines stay as they print.
  function fitPages() {
    const all = [...sheetsEl.querySelectorAll('.di-sheet')];
    if (!all.length) { pagesHost.style.height = ''; return; }
    const room = pagesHost.clientWidth, w = Math.max(...all.map(s => s.offsetWidth));   // the widest: a section can lie on its side
    const z = Math.min(1, room / Math.max(1, w));
    sheetsEl.style.transform = z < 1 ? `scale(${z})` : '';
    pagesHost.style.height = Math.ceil(sheetsEl.offsetHeight * z) + 'px';
  }
  if (window.ResizeObserver) { const fit = new ResizeObserver(() => { if (pageView === 'pages') fitPages(); }); fit.observe(readPane); cleanups.push(() => fit.disconnect()); }
  function setPageView(v, quiet) {
    v = PAGE_VIEW.offer.includes(v) ? v : PAGE_VIEW.offer[0];
    const was = pageView, now = v, marked = marksShown();
    annotated = v === 'annotated';
    if (annotated) v = 'pages';
    pageView = v;
    root.dataset.pageView = v;
    hideHover();
    for (const item of viewItems) item.setAttribute('aria-checked', String(item.dataset.view === now));
    for (const id of PAGE_VIEW.offer) showPressed(id, id === now);
    for (const b of [menuItems['preview-comments'], ...root.querySelectorAll('button[data-cmd="preview-comments"]')]) if (b) b.disabled = v !== 'web';   // Web's alone
    updateZoomButtons();
    const pages = v === 'pages';
    preview.hidden = pages; pagesHost.hidden = !pages; pagesBar.hidden = !pages;
    if (was !== 'web' && v !== 'web') unframeSheets(sheetsEl);
    if (pages) { note.hidden = true; if (marked !== marksShown()) render(); pagesSoon(0); }   // render, not drawComments: a preview without its marks has lost their places too
    else { pagesRun++; clearTimeout(pagesTimer); sheetsEl.replaceChildren(); pagesDrawn = null; if (was === 'pages') render(); }
    notesEl.hidden = true; linesEl.classList.add('di-lines-off');   // drawn with the pages
    if (!quiet) announce({ web: 'Web: flowing, as a site shows it.', pages: 'Print: the pages as they print.', annotated: 'Annotated: the pages with their comments beside them.' }[now]);
  }
  for (const v of PAGE_VIEW.offer) COMMANDS['view-' + v] = () => setPageView(v);
  // A header or footer clicked opens Document settings at that slot; a link inside the pages goes to its place there.
  const pageComment = e => e.target.closest?.('.di-comment-mark:not(.di-comment-quiet), .di-comment-point:not(.di-comment-quiet)')?.dataset.diComment;
  pagesRoot.addEventListener('keydown', e => { const id = (e.key === 'Enter' || e.key === ' ') && pageComment(e); if (id) { e.preventDefault(); openComment(id); } });
  pagesRoot.addEventListener('click', e => {
    const comment = pageComment(e);
    if (comment) { e.preventDefault(); openComment(comment); return; }
    const slot = e.target.closest?.('.di-slot');
    if (slot && FILE.settings === true) {
      const n = parseInt(slot.closest('.di-sheet')?.dataset.page, 10), sheet = pagesDrawn?.pages?.[n - 1];
      openDocDialog({ focus: 'page.' + slot.dataset.slot, section: sheet ? sheet.section : undefined });
      return;
    }
    const a = e.target.closest?.('a[href^="#"]');
    if (a) { const t = pagesRoot.getElementById(decodeURIComponent(a.getAttribute('href').slice(1))); if (t) { e.preventDefault(); t.scrollIntoView({ block: 'center' }); } }
  });
  setPageView(PAGE_VIEW.start, true);

  // ---------- Keep the preview with the writing ----------
  // The preview shows the paragraph being written: where the cursor is (clicked, typed, or moved), centered, or, when
  // the text is scrolled, the paragraph at the top of the text. Paragraphs are matched by their words, and equations
  // and figures by their order, so a long article with tall equations, figures, and endnotes stays in step.
  const words = t => (t.replace(/\{[^}]*\}|\$\$[\s\S]*?\$\$|\$[^$\n]*\$|<[^>]+>|\[([^\]]*)\]\([^)]*\)/g, ' $1 ')
    .toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) || []);
  function previewTarget(at) {
    const text = source.value;
    const start = Math.max(0, text.lastIndexOf('\n\n', at - 1) + 2), stop = text.indexOf('\n\n', at);
    const block = text.slice(start, stop < 0 ? text.length : stop);
    const nth = (re, sel) => { const n = (text.slice(0, start).match(re) || []).length; return shown().querySelectorAll(sel)[n] || null; };
    if (/^\s*\$\$/.test(block)) return nth(/(^|\n)\s*\$\$[\s\S]*?\$\$/g, '.di-equation');
    if (/^\s*\{figure\b/.test(block)) return nth(/(^|\n)\s*\{figure\b/g, 'figure');
    const want = words(block).slice(0, 8);
    if (!want.length) return null;
    // The element whose words start the same way; among several, the one nearest where it would be by position.
    const els = [...shown().querySelectorAll('h1, h2, h3, h4, h5, h6, p, li, blockquote, figcaption, td, dt, dd')];
    const fits = els.filter(e => { const w = words(e.textContent); return want.slice(0, 4).every((x, i) => w[i] === x); });
    if (!fits.length) return null;
    const guess = (at / Math.max(1, text.length)) * readPane.scrollHeight;
    const top = e => e.getBoundingClientRect().top - readPane.getBoundingClientRect().top + readPane.scrollTop;
    return fits.sort((x, y) => Math.abs(top(x) - guess) - Math.abs(top(y) - guess))[0];
  }
  // In Pages layout a paragraph can be split between columns and pages (paginate.js marks the parts di-split and
  // di-cont), and a column can hold the end of one paragraph beside the start of another. The parts of the block that
  // starts with `t`, in order; the part that starts a block that `t` goes on from; and where a block's k-th word is.
  const WORD = /[\p{L}\p{N}]{3,}/gu;
  const following = (a, b) => !!(a.compareDocumentPosition(b) & 4 /* DOCUMENT_POSITION_FOLLOWING */);
  function splitParts(t) {
    const parts = [t];
    for (let cur = t; cur.classList.contains('di-split');) {
      cur = [...shown().querySelectorAll(`${cur.localName}.di-cont`)].find(x => following(cur, x));
      if (!cur) break;
      parts.push(cur);
    }
    return parts;
  }
  function splitHead(t) {
    for (let cur = t; cur.classList.contains('di-cont');) {
      const before = [...shown().querySelectorAll(`${cur.localName}.di-split`)].filter(x => following(x, cur)).pop();
      if (!before) return cur;
      cur = before;
    }
    return t;
  }
  function wordRect(node, k) {
    const walk = document.createTreeWalker(node, NodeFilter.SHOW_TEXT), range = document.createRange();
    for (let x = walk.nextNode(); x; x = walk.nextNode()) {
      for (const m of x.data.matchAll(WORD)) {
        if (k-- > 0) continue;
        range.setStart(x, m.index); range.setEnd(x, m.index + m[0].length);
        const r = range.getClientRects()[0];
        return r && r.height ? r : null;
      }
    }
    return null;
  }
  // Pages: the part of the block holding the cursor's word, and that word's line (so the column it is in).
  function pagesSpot(t, at) {
    const text = source.value, start = Math.max(0, text.lastIndexOf('\n\n', at - 1) + 2);
    const parts = splitParts(t), k = words(text.slice(start, at)).length;
    const { part, word } = partAt(parts.map(p => (p.textContent.match(WORD) || []).length), Math.max(0, k - 1));
    return { el: parts[part], line: wordRect(parts[part], word) };
  }
  // A brief mark on what the preview followed to (one at a time: Pages' mark is an outline, which would otherwise stay).
  function markHere(t) {
    for (const x of shown().querySelectorAll('.di-here')) x.classList.remove('di-here');
    void t.offsetWidth;
    t.classList.add('di-here');
  }
  let followTimer, followQuietUntil = 0, caretMovedAt = 0, previewQuietUntil = 0;
  function follow(at, where) {
    const l = root.dataset.layout;
    if (l === 'write' || l === 'preview') return;
    let t = previewTarget(at);
    if (!t) return;
    let r = t.getBoundingClientRect();
    if (pageView === 'pages') { const spot = pagesSpot(t, at); t = spot.el; r = spot.line || t.getBoundingClientRect(); }
    const pane = readPane.getBoundingClientRect();
    if (where === 'center' && r.top >= pane.top + 24 && r.bottom <= pane.bottom - 24) {   // already in view: leave it there
      if (pageView === 'pages') markHere(t);   // but say which column: a whole page can be in view
      return;
    }
    const offset = where === 'center' ? (pane.height - Math.min(r.height, pane.height)) / 2 : 16;
    followQuietUntil = Date.now() + 400; previewQuietUntil = Date.now() + 250;
    readPane.scrollTop += r.top - pane.top - offset;
    if (where === 'center') markHere(t);
  }
  const followCaret = () => { caretMovedAt = Date.now(); clearTimeout(followTimer); followTimer = setTimeout(() => follow(source.selectionStart, 'center'), 120); };
  // The cursor moved by clicking or by moving keys: follow it. Typing is followed once the preview has caught up
  // (render), so a keystroke doesn't search the preview.
  const MOVES = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'Home', 'End']);
  source.addEventListener('mousedown', followCaret);
  source.addEventListener('click', followCaret);
  source.addEventListener('keyup', e => { if (MOVES.has(e.key) || e.ctrlKey || e.metaKey) followCaret(); });
  source.addEventListener('input', () => { caretMovedAt = Date.now(); });

  // Where each paragraph of the text sits, measured in a hidden copy of the text pane laid out the same way (same
  // width, font, and wrapping), so scrolling maps to the right paragraph even when long lines wrap.
  let layoutCache = null;
  const mirror = el('div', { class: 'di-mirror', 'aria-hidden': 'true' });
  function paragraphs() {
    const text = source.value, width = source.clientWidth;
    if (layoutCache && layoutCache.text === text && layoutCache.width === width) return layoutCache.list;
    if (source.tidy) {   // CodeMirror knows where each line sits
      const starts = [0]; for (const m of text.matchAll(/\n[ \t]*\n+/g)) starts.push(m.index + m[0].length);
      return starts.map(at => ({ at, y: source.topOf(at) }));
    }
    const cs = getComputedStyle(source);
    for (const k of ['fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'letterSpacing', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'borderTopWidth', 'borderLeftWidth', 'borderRightWidth', 'tabSize', 'boxSizing']) mirror.style[k] = cs[k];
    mirror.style.width = source.offsetWidth + 'px';
    if (!mirror.isConnected) root.append(mirror);
    const starts = [0]; for (const m of text.matchAll(/\n[ \t]*\n+/g)) starts.push(m.index + m[0].length);
    const frag = document.createDocumentFragment(), marks = [];
    starts.forEach((at, i) => { const mark = el('span'); marks.push(mark); frag.append(mark, document.createTextNode(text.slice(at, starts[i + 1] ?? text.length))); });
    mirror.replaceChildren(frag);
    const top0 = marks[0].offsetTop;
    const list = starts.map((at, i) => ({ at, y: marks[i].offsetTop - top0 }));
    mirror.replaceChildren();
    layoutCache = { text, width, list };
    return list;
  }
  source.addEventListener('scroll', () => {
    // Scrolling the cursor into view (after a click, typing, or a jump) is the cursor's doing: it's followed already.
    if (Date.now() < followQuietUntil || Date.now() - caretMovedAt < 500 || sourceFocused() && source.selectionStart !== source.selectionEnd) return;
    clearTimeout(followTimer);
    followTimer = setTimeout(() => {
      if (source.scrollTop <= 0) { previewQuietUntil = Date.now() + 250; readPane.scrollTop = 0; return; }
      // The paragraph at the top of the text.
      const list = paragraphs();
      let top = list[0];
      for (const p of list) { if (p.y <= source.scrollTop + 4) top = p; else break; }
      follow(top.at + 1, 'top');
    }, 60);
  });
  // And the other way: scrolling the preview brings the same paragraph to the top of the text.
  let previewTimer;
  readPane.addEventListener('scroll', () => {
    if (Date.now() < previewQuietUntil) return;
    const l = root.dataset.layout;
    if (l === 'write' || l === 'preview') return;
    clearTimeout(previewTimer);
    previewTimer = setTimeout(() => {
      if (readPane.scrollTop <= 0) { followQuietUntil = Date.now() + 400; source.scrollTop = 0; return; }
      const paneTop = readPane.getBoundingClientRect().top;
      const blocks = [...shown().querySelectorAll('h1, h2, h3, h4, h5, h6, p, li, blockquote, figure, .di-equation')];
      let first = blocks.find(b => b.getBoundingClientRect().bottom > paneTop + 8);
      if (!first) return;
      if (pageView === 'pages') first = splitHead(first);   // a paragraph's part on a later page or column: its start
      const list = paragraphs(), text = source.value;
      let at = null;
      const nth = (sel, re) => { const i = [...shown().querySelectorAll(sel)].indexOf(first); const m = [...text.matchAll(re)][i]; return m ? m.index : null; };
      if (first.matches('.di-equation')) at = nth('.di-equation', /(^|\n)[ \t]*\$\$[\s\S]*?\$\$/g);
      else if (first.matches('figure')) at = nth('figure', /(^|\n)[ \t]*\{figure\b/g);
      else {
        const want = words(first.textContent).slice(0, 4);
        if (want.length) {
          const guess = (readPane.scrollTop / Math.max(1, readPane.scrollHeight)) * text.length;
          const hits = list.filter((p, i) => { const w = words(text.slice(p.at, list[i + 1]?.at ?? text.length)); return want.every((x, k) => w[k] === x); });
          if (hits.length) at = hits.sort((x, y) => Math.abs(x.at - guess) - Math.abs(y.at - guess))[0].at;
        }
      }
      if (at == null) return;
      let target = list[0];
      for (const p of list) { if (p.at <= at + 1) target = p; else break; }
      followQuietUntil = Date.now() + 400;
      source.scrollTop = Math.max(0, target.y - 8);
    }, 60);
  });

  // ---------- Uploads kept in this browser ----------
  // A host's own DraftForms.onUpload, set before the editor mounted, is kept and called first (never replaced).
  const hostOnUpload = typeof F.onUpload === 'function' && !F.onUpload.draftOwn ? F.onUpload : null;
  const onUpload = F.onUpload = (path, file) => {
    try { hostOnUpload?.(path, file); } catch (e) { console.warn('draft.inator: the host’s onUpload failed:', e); }
    if (!o.storageKey) return;
    if (file.size > 1_500_000) { announce('Uploaded. This image is too big to keep after you reload.'); return; }
    const reader = new FileReader();
    reader.onload = () => { if (!store.set('asset:' + path, reader.result)) announce('Uploaded, but it won\'t be kept after you reload.'); };
    reader.readAsDataURL(file);
  };
  F.onUpload.draftOwn = true;
  function restoreUploads(text) {
    for (const m of text.matchAll(/\{figure "?([^"|}\s]+)/g)) {
      const kept = store.get('asset:' + m[1]);
      if (kept && kept.startsWith('data:image/')) {
        F.assets[m[1]] = kept;
        if (!F.imageSources.some(s => s.path === m[1])) F.imageSources.push({ label: m[1].split('/').pop() + ' (uploaded)', path: m[1] });
      }
    }
  }

  // ---------- Drafts kept in this browser ----------
  // Kept as { text, base, at }: the writer's text, the page text it started from, and when. Each tab keeps its own
  // copy (`<storageKey>:draft:<tab>`), so two tabs of one page never overwrite each other's. On opening, the page's own
  // text always loads and each kept copy that differs is offered in turn (draftsToOffer: this tab's own first, never
  // one a tab open now is keeping), never applied unasked, so a newer save by someone else is never hidden. Saving
  // forgets this tab's copy.
  let base = '';
  const parse = raw => { try { const d = JSON.parse(raw); return d && typeof d === 'object' ? d : null; } catch { return null; } };
  function readDrafts() {
    const out = keptDraftNames(store.keys(), o.storageKey).map(d => ({ ...d, draft: parse(store.get(d.name)) })).filter(d => d.draft);
    const old = store.get('text');   // drafts kept by 0.3.0, as plain text
    if (old != null) out.push({ name: 'text', tab: null, draft: { text: old } });
    return out;
  }
  const keepDraft = text => store.set(tabDraftName(thisTab), JSON.stringify({ text, base, at: Date.now() }));
  // This tab's copy, and the single copy earlier versions of the editor kept.
  const forgetDraft = () => { if (o.storageKey) for (const k of [tabDraftName(thisTab), 'draft', 'text']) store.remove(k); };
  const settingAside = new Set();   // Set aside, once asked (setAsideKept), per kept copy: told when its version is sent or given up
  // Each kept copy in turn: Restore them, or Discard (Set aside, with versions on).
  function offerDrafts(list) {
    const item = list[0];
    if (!item) return;
    const kept = item.draft, changed = item.changed;
    const when = kept.at ? new Date(kept.at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : 'an earlier visit';
    const elsewhere = item.tab && item.tab !== thisTab ? ', in another tab' : '';
    const more = list.length - 1;
    recoverText.textContent = `You have changes kept in this browser from ${when}${elsewhere}.` +
      (changed ? ' The page has changed since you made them, so restoring them would replace the newer version.' : '') +
      (more ? ` Then ${more} more kept cop${more === 1 ? 'y' : 'ies'}.` : '');
    recover.hidden = false;
    recover.classList.toggle('di-recover-changed', changed);
    const done = msg => {
      recover.hidden = true; announce(msg); source.focus();
      if (more) setTimeout(() => offerDrafts(list.slice(1)), 0);
    };
    const forgetCopy = () => { if (item.name !== tabDraftName(thisTab)) store.remove(item.name); };
    recoverButton.onclick = () => { restoreUploads(kept.text); const before = whole(); putBack(load(kept.text)); forgetCopy(); if (VERS.on) aroundBig('restore', before); done(fields ? 'Your kept changes are back. Reload the page to see it as it was.' : 'Your kept changes are back. Undo returns to the page as it was.'); };
    // With versions on, Discard becomes Set aside: the kept copy becomes a version instead of vanishing.
    discardButton.textContent = WRITES ? 'Set aside' : 'Discard';
    let asked = false;
    discardButton.onclick = () => {
      if (!WRITES) { store.remove(item.name); done('Kept changes discarded.'); return; }
      if (asked) return;   // already asked: the banner says so
      asked = true;
      // It answers at once and never waits silently behind an earlier version (setAsideKept, versions.js).
      const label = recoverText.textContent;
      const one = setAsideKept({
        add: () => makeVersion({ text: kept.text, kind: 'set-aside', reason: 'recovered' }),
        // Only the kept copy itself: a newer recovery copy (written as the writer goes on) stays.
        forget: () => { const now = item.name === 'text' ? { text: store.get('text') } : parse(store.get(item.name)); if (now?.text === kept.text) store.remove(item.name); },
        busy: msg => { recoverText.textContent = msg; for (const b of [recoverButton, discardButton]) b.disabled = true; announce(msg); },
        done: (msg, r) => {
          for (const b of [recoverButton, discardButton]) b.disabled = false;
          recoverText.textContent = label;
          if (r.ok !== true) saved.textContent = msg;
          done(msg);
        },
        say: msg => { saved.textContent = msg; announce(msg); },
        trouble: versionTrouble,
        kept: `Set aside as a version${FILE.versions === true ? ': File, then Versions…, has it' : ''}.`
      });
      settingAside.add(one);
      one.done.then(() => {}, () => {});
    };
    announce(recoverText.textContent);
  }

  // Another tab of this document: a small bar (and a word to screen readers) while one is open. It goes when the
  // other tabs close (their bye, or their silence: tabPresence), and comes back when another opens. OK hides it for
  // the tabs open now; a tab opened after that shows it again.
  const tabNoteText = el('span', { text: otherTabText({ versions: WRITES }) });
  const tabNoteOk = el('button', { type: 'button', class: 'di-quiet', text: 'OK' });
  const tabNote = el('div', { class: 'di-recover di-tab-note', role: 'region', 'aria-label': 'Open in another tab', hidden: true }, [tabNoteText, el('span', { class: 'di-recover-actions' }, [tabNoteOk])]);
  recover.after(tabNote);
  let otherTabs = new Set(), tabNoteSeen = new Set();   // the other tabs open now; those open when OK was pressed
  tabNoteOk.addEventListener('click', () => { tabNoteSeen = new Set(otherTabs); tabNote.hidden = true; source.focus(); });
  const showTabNote = tabs => {
    const wasShown = !tabNote.hidden, fresh = [...tabs].some(t => !otherTabs.has(t) && !tabNoteSeen.has(t));
    otherTabs = new Set(tabs);
    if (!tabs.size) {
      tabNoteSeen = new Set();
      tabNote.hidden = true;
      if (wasShown) announce('This page is no longer open in another tab.');
    } else if (fresh && !wasShown) { tabNote.hidden = false; announce(tabNoteText.textContent); }
  };
  const presence = docName ? tabPresence({
    name: docName, tab: thisTab,
    onChange: showTabNote,
    onClash() {   // a duplicated tab shares sessionStorage: this one takes a new id, keeping its copy under it
      const mine = store.get(tabDraftName(thisTab));
      thisTab = tabId(undefined, { renew: true });
      if (mine != null && whole() !== base) keepDraft(whole());
      return thisTab;
    }
  }) : null;
  if (presence) {
    listen(window, 'pagehide', () => presence.bye());
    listen(window, 'pageshow', e => { if (e.persisted) presence.hello(); });
    listen(document, 'visibilitychange', () => presence.beat());
    cleanups.push(() => { presence.bye(); presence.close(); });
  }

  // ---------- Citations typed by hand ----------
  const typed = { count: 0, examples: [], reviewed: false, override: false, acceptedLeft: 0 };
  const importMemory = new Map();   // the writer's choices in the import review, kept while the page is open
  doneUndo.addEventListener('click', () => {
    const wasCaption = captionStep;
    undoStep();
    if (wasCaption) { changed(); reviewCount(); announce('Caption undone: it is text again.'); return; }
    doneBar.hidden = true; changed(); checkTyped(); announce('Import undone.');
  });
  doneReview.addEventListener('click', () => openReview());
  source.addEventListener('input', () => { captionStep = false; clearTimeout(reviewTimer); if (captions) reviewTimer = setTimeout(reviewCount, 400); });
  doneClose.addEventListener('click', () => { doneBar.hidden = true; source.focus(); });
  let typedTimer;
  // ---------- Probable captions (src/editor/caption-review.js) ----------
  let captions = null, captionStep = false, reviewTimer = null;   // captions: { seed, left } from the last Word import
  const undoStep = () => { source.focus(); if (source.tidy) source.undo(); else document.execCommand && document.execCommand('undo'); };
  // How many are still in the text; the bar's button says so, and goes once none are left.
  // With boxes proposed, or notes from the import, the same dialog is the import review (Review the import).
  async function reviewCount() {
    const figure = window.DRAFT_FIGURE;
    const cap = captions;
    if (!cap) { doneReview.hidden = true; return 0; }
    const { proposeCaptions } = await import('./caption-review.js');
    const { proposeBoxes } = await import('./import-review.js');
    const nc = cap.seed && figure ? proposeCaptions(source.value, { seed: cap.seed, figure, left: cap.left }).length : 0;
    const boxes = cap.boxes ? proposeBoxes(source.value, cap.boxes) : [], nb = boxes.length, n = nc + nb;
    const listed = cap.notes && !cap.notes.empty;
    // Decisions, not items: a group of boxes alike is one (unless opened out one by one).
    const { groupBoxes } = await import('./import-review.js');
    const open = cap.expanded || new Set();
    const decisions = nc + groupBoxes(boxes).reduce((k, g) => k + (g.items.length > 1 && !open.has(g.key) ? 1 : g.items.length), 0);
    doneReview.textContent = !n ? 'Import notes' : nb || listed ? `Review the import (${decisions < n ? `${decisions} decision${decisions === 1 ? '' : 's'}, ${n} items` : `${n} to confirm`})` : `Review ${n} caption${n === 1 ? '' : 's'}`;
    // Notes read once are dealt with: with nothing left to decide, the button goes, and so does the bar it's on
    // (Randal, round 3: the bars kept coming back with nothing to import). The notes stay a click away until then.
    doneReview.hidden = !n && (!listed || cap.notesSeen);
    if (!n && cap.notesSeen && captions === cap) {
      if (doneText.textContent === cap.message) doneBar.hidden = true;
      captions = null;
    }
    return n;
  }
  async function openReview() {
    if (!captions) return;
    const figure = window.DRAFT_FIGURE;
    if (!figure && !captions.boxes && (!captions.notes || captions.notes.empty)) return;
    const { openCaptionReview } = await import('./caption-review.js');
    captions.notesSeen = true;
    openCaptionReview({ el, root, figure, seed: figure ? captions.seed : null, left: captions.left, boxes: captions.boxes, notes: captions.notes, imageURL, announce,
      presets: BOX_PRESETS, expanded: captions.expanded || (captions.expanded = new Set()), madePresets: captions.madePresets || (captions.madePresets = new Set()),
      // A box style named in the review becomes a preset: this editor's at once, and the host's to keep (boxes.save).
      savesPresets: typeof o.boxes?.save === 'function',
      savePreset: (name, preset) => {
        const checked = boxPresets({ [name]: preset }).presets[name];
        if (!checked) return;
        BOX_PRESETS[name] = checked;
        try { o.boxes?.save?.(name, { ...checked }); } catch { /* the host's to report */ }
      },
      // The file's page setup, offered in the review: merged over the page's own settings, as Document settings would.
      usePage: page => {
        const before = fields ? readDocumentSettings(frontMatter).value : hostDoc;
        const next = structuredClone(before || {});
        const into = (a, b) => { for (const [k, v] of Object.entries(b)) { if (v && typeof v === 'object' && !Array.isArray(v)) into(a[k] && typeof a[k] === 'object' ? a[k] : (a[k] = {}), v); else a[k] = v; } return a; };
        // The file's paper is upright unless it says otherwise, also over a page that was landscape.
        const upright = page.size && !page.orientation && docSettings().page.orientation === 'landscape' ? { orientation: 'portrait' } : {};
        into(next, { page: { ...page, ...upright } });
        try { saveDocument(next); } catch { return ''; }
        captions.notes.page = null;
        return 'The file\'s page setup is now the page\'s: see Document settings, Page. Undo doesn\'t take settings back; change them there.';
      },
      // The file's Title offered for a page whose title was already filled: it replaces the title (and subtitle) in
      // Details, and its lines leave the top of the text, as one step each. Returns what it said, or ''.
      useTitle: offer => {
        const said = takeTitle({ title: offer.title, subtitle: offer.subtitle, titleBlock: offer.block }, { overwrite: true });
        if (!said) return '';
        const v = source.value, at = v.indexOf(said);
        if (at >= 0 && (at === 0 || /\n\n$/.test(v.slice(0, at)))) replaceAs('block', at, at + said.length + (/^\n\n/.test(v.slice(at + said.length)) ? 2 : 0), '', null, { block: 'title' });
        captions.notes.title = null;
        return said;
      },
      getText: () => source.value,
      replace: (a, b, t, detail) => { replaceAs('block', a, b, t, null, detail); captionStep = true; },
      undo: () => { undoStep(); captionStep = false; },
      focus: () => source.focus(),
      changed: () => { reviewCount(); } });
  }

  async function checkTyped() {
    if (typedPolicy === 'off' || destroyed) return;
    const { findHandTyped } = await import('./importer.js');
    const found = findHandTyped(source.value, o.importer.process);
    if (found.count > typed.count && found.count > typed.acceptedLeft) typed.override = false;   // new ones aren't covered
    Object.assign(typed, found);
    if (typed.acceptedLeft && typed.count <= typed.acceptedLeft) typed.override = true;
    if (typedPolicy === 'require') typed.override = false;   // leaving some as typed in an import doesn't count either
    const n = typed.count;
    typedBar.hidden = !n;
    if (!n) { showSaveBlocked(); return; }
    const one = n === 1, ex = typed.examples;
    const list = ex.length > 2 ? ex.slice(0, -1).join(', ') + ', and ' + ex[ex.length - 1] : ex.join(' and ');
    typedText.textContent = (one ? `1 citation is typed by hand: ${list}. It isn't linked to a work, so readers won't get a real citation or endnote.`
      : `${n} citations are typed by hand, such as ${list}. They aren't linked to works, so readers won't get real citations or endnotes.`) +
      (!typedHolds ? ` Import ${one ? 'it' : 'them'} to fix this.` : typed.override ? ` You chose to save without importing ${one ? 'it' : 'them'}.` : ` Import ${one ? 'it' : 'them'} before saving.`);
    typedAnyway.hidden = typedPolicy !== 'block' || typed.override;   // never offered under 'require'
    showSaveBlocked();
  }
  // ---------- Suggested cues (src/editor/cues.js) ----------
  // Keep mine is remembered outside the page: in this browser, or in the host's own store (cues.kept).
  F.kept = o.cues?.kept || keptCues();
  const cueBlock = () => (cite && window.DRAFT_CITATION?.suggestion ? window.DRAFT_CITATION : null);
  const doiTried = new Map();   // id → 'pending' | 'found' | 'none' | an error message: each DOI is looked up once
  const lookedUp = new Map();   // id → a record fetched by the host's lookup, given to the host once a cue for it is used
  const cueNews = new Set();    // works with a better cue from this session: a changed description, a resolved DOI
  let cueTimer, cueBarDismissed = false;
  function checkCues() {
    const block = cueBlock();
    if (!block) return 0;
    const text = source.value;
    // DOIs typed by hand that the site doesn't describe: found in the site's cache, or looked up (only when the host
    // turned lookups on). A work found joins the works list; its cue is then a suggestion, like any other.
    for (const id of undescribedDois(text, { cite, block })) {
      if (doiTried.has(id)) continue;
      doiTried.set(id, 'pending');
      resolveDoi(id, { cache: o.cues?.cache || o.citations?.cache || o.importer?.siteCache, describe: o.cues?.describe || o.importer?.describe, lookup: o.cues?.lookup })
        .then(r => {
          doiTried.set(id, r ? 'found' : 'none');
          if (!r) return;
          block.addWorks([{ id: r.id, note: r.note, title: r.title }]);
          cueNews.add(r.id); cueNews.add(id);
          if (r.from === 'lookup') lookedUp.set(id, r);
          if (source.tidy) source.refresh();
          checkCues();
        }, e => { doiTried.set(id, String(e?.message || e)); checkCues(); });
    }
    // A looked-up work whose cue the writer has used: the host keeps its record (as with an import's new works), and
    // the preview formats it.
    for (const [id, r] of lookedUp) {
      const inText = cueSuggestions(text, { cite, block }).some(s => s.work === id);
      const cited = findBlocks(text, cite, null).some(b => cite.fromBlock(b.match).items.some(it => it.work === id));
      if (!cited || inText) continue;
      lookedUp.delete(id); addImportedWorks([], [r.record]);
      // The writer's own words already cite it, so there is no text to hold back: if the host can't keep it, say so
      // once, and offer it again at the next change.
      import('./importer.js').then(m => m.stageRecords(o.importer?.onRecords, [r.record], o.citations?.cache || null)).then(problem => {
        if (!problem || destroyed) return;
        lookedUp.set(id, r);
        if (r.told) return;
        r.told = true; doneMode(false); doneText.textContent = problem.replace('the new works', `“${r.title || id}”`).replace('Nothing was changed. Try again.', 'It will be tried again when you next change the text.');
        doneBar.hidden = false; announce(doneText.textContent);
      });
    }
    const all = cueSuggestions(text, { cite, block, kept: F.kept });
    // Tools → Check cues… counts every suggestion; the bar only this session's news (cueNews), until dismissed.
    if (cuesItem) cuesItem.lastChild.textContent = all.length ? `Check cues… (${all.length})` : 'Check cues…';
    const list = newsworthy(all, cueNews);
    const failed = cueBarDismissed ? 0 : [...doiTried.values()].filter(v => !['pending', 'found', 'none'].includes(v)).length;
    const n = list.length;
    cueBar.hidden = !n && !failed;
    if (n) {
      const ex = list[0];
      cueText.textContent = `${n === 1 ? '1 citation has' : `${n} citations have`} a suggested cue, such as “${ex.suggested}”${ex.own ? ` for “${ex.own}”` : ''}. Nothing changes until you choose.` +
        (failed ? ` ${failed} DOI${failed === 1 ? '' : 's'} couldn’t be looked up.` : '');
    } else if (failed) cueText.textContent = `${failed} DOI${failed === 1 ? '' : 's'} typed in the text couldn’t be looked up, so ${failed === 1 ? 'it has' : 'they have'} no readable cue yet.`;
    cueReview.hidden = !n;
    return n;
  }
  const checkCuesSoon = () => { clearTimeout(cueTimer); cueTimer = setTimeout(checkCues, source.value.length > 12000 ? 1200 : 400); };
  function openCues({ always = true } = {}) {
    const block = cueBlock();
    if (!block) return null;
    return openCueReview({ el, root, cite, block, kept: F.kept, announce, always, getText: () => source.value,
      replace: (a, b, t) => replaceAs('block', a, b, t, null, { block: 'citation', cues: 'used' }),
      focus: () => source.focus(), changed: () => checkCues() });
  }
  cueReview.addEventListener('click', () => openCues({ always: false }));
  // Dismissed: the news so far is put aside (Tools → Check cues… still lists it); new news shows the bar again.
  cueClose.addEventListener('click', () => { cueNews.clear(); cueBarDismissed = true; cueBar.hidden = true; source.focus(); });

  // While Save would refuse (nothing changed, or citations to import first), it looks unavailable, but stays
  // focusable so pressing it still says why.
  // Recomputes Save, Revert, and Discard changes… from unsaved() and sinceOpening(): called on every change of the text
  // (typing, Undo, Redo, a restore, a revert, a discard, the host's text), and after every save (Save, ⌘S, Done).
  function showSaveBlocked() {
    updateCloseStates();
    if (FILE.revert === true) { try { updateRevert(); } catch { /* before the versions are set up */ } }
    if (!saveButton) return;
    const blocked = typedHolds && typed.count > 0 && !typed.override;
    let dirty = true, opened = true;
    try { dirty = unsaved(); opened = sinceOpening(); } catch { dirty = false; opened = false; }   // (before the text is set up)
    // Nothing to save: unchanged since the last save (or since it was opened, when nothing has been saved).
    if ((o.save || WRITES) && !dirty) {
      saveButton.setAttribute('aria-disabled', 'true');
      saveButton.title = opened || savedSinceOpen ? 'No changes since your last save' : NO_CHANGES;
    }
    else if (blocked) { saveButton.setAttribute('aria-disabled', 'true'); saveButton.title = 'Import the citations typed by hand first'; }
    else {
      saveButton.removeAttribute('aria-disabled');
      if (CLOSE.on) saveButton.title = saveTitle; else saveButton.removeAttribute('title');
      if (/^Not saved: .*typed by hand/.test(saved.textContent)) saved.textContent = '';   // no stale refusal beside a working Save
    }
  }
  // Looking for typed citations reads the whole article; in a long one, wait for a real pause, then use idle time.
  const checkTypedSoon = () => {
    clearTimeout(typedTimer);
    const long = source.value.length > 12000;
    typedTimer = setTimeout(() => (long && window.requestIdleCallback ? requestIdleCallback(() => checkTyped(), { timeout: 2000 }) : checkTyped()), long ? 1500 : 600);
  };
  typedReview.addEventListener('click', () => COMMANDS.import());
  // Save without importing: each typed citation cite.inator can hold becomes an unresolved placeholder, a flagged
  // citation that keeps the words typed and is finished later (cite.inator 0.5.1). One undoable step, reported with
  // Undo. Any it can't hold (those with an entry in the typed reference list) stay as plain text.
  typedAnyway.addEventListener('click', async () => {
    if (typedAnyway.getAttribute('aria-disabled') === 'true') return;   // the site is still keeping the works
    const { planUnresolved, stageRecords } = await import('./importer.js');
    let r = null;
    const before = source.value;
    try { r = planUnresolved(source.value, o.importer.process, { siteCache: o.importer.siteCache, ...(o.importer.recordId && { recordId: o.importer.recordId }) }); } catch { r = null; }
    if (r?.plan) {
      // The site keeps the works first; if it can't, or the text changed meanwhile, nothing changes here.
      typedAnyway.setAttribute('aria-disabled', 'true');
      const problem = await stageRecords(o.importer.onRecords, r.records, r.cache) || (source.value === before ? '' : 'The article changed meanwhile, so nothing was converted. Try again.');
      typedAnyway.removeAttribute('aria-disabled');
      if (destroyed) return;
      if (problem) { doneMode(false); doneText.textContent = problem; doneBar.hidden = false; announce(problem); return; }
      source.focus();
      replaceAs('import', r.plan.start, r.plan.end, r.plan.text, [0, 0], { citations: 'unresolved' });
      addImportedWorks(r.records.map(rec => ({ id: rec.id, note: rec.unresolvedText || rec.original || rec.id, title: '' })), r.records);
    }
    const kept = r?.kept || 0, left = r ? r.left : typed.count;
    if (left) { typed.override = true; typed.acceptedLeft = left; }
    await checkTyped();
    const msg = [kept && `${kept} kept as unresolved citation${kept === 1 ? '' : 's'}, flagged to finish later`,
      left && `${left} left as plain text, because ${left === 1 ? 'its work is' : 'their works are'} in your reference list (Import citations links ${left === 1 ? 'it' : 'them'})`].filter(Boolean).join('; ') + '.';
    doneMode(false); doneText.textContent = msg[0].toUpperCase() + msg.slice(1); doneBar.hidden = false;
    announce(doneText.textContent);
    (saveButton || source).focus();
  });
  // Pasting is when hand-typed citations usually arrive: say so at once.
  // Cells pasted from a spreadsheet (Excel, Google Sheets, Numbers) become a Markdown table, as its own paragraph.
  // Not inside a code block. A small box by the cursor then asks: Table (the default) or Text, the cells as copied.
  // Rich text copied from Google Docs (its HTML carries id="docs-internal-guid-…") becomes clean Markdown
  // (gdocs-html.js): headings, lists, links, emphasis, tables, and pictures as figures still needing alt text. The same
  // box asks Formatted (the default) or Text, the words as copied. Any other paste, and a plain one (Paste as text,
  // ⌘⇧V, which carries no HTML), is the browser's own, as before.
  sourceBox.addEventListener('paste', e => {
    const original = e.clipboardData?.getData('text/plain');
    const html = e.clipboardData?.getData?.('text/html');
    const inFence = () => ((source.value.slice(0, source.selectionStart).match(/^(```|~~~)/gm) || []).length % 2) === 1;
    if (html && isGoogleDocsHTML(html) && !inFence()) {
      const r = googleDocsToMarkdown(html), md = r.markdown.replace(/\n+$/, '');
      if (md && md !== (original || '').trim()) {
        e.preventDefault(); e.stopPropagation();
        const start = source.selectionStart, end = source.selectionEnd, v = source.value;
        const before = v.slice(0, start), after = v.slice(end);
        // One paragraph of words goes in where the cursor is; anything with blocks, as paragraphs of its own.
        const blocky = /\n/.test(md) || /^(#|[-*] |\d+\. |\||\{figure|---$|> )/.test(md);
        const pre = !blocky || !before || /\n\n$/.test(before) ? '' : /\n$/.test(before) ? '\n' : '\n\n';
        const post = !blocky ? '' : !after ? '\n' : /^\n\n/.test(after) ? '' : /^\n/.test(after) ? '\n' : '\n\n';
        replaceAs('paste', start, end, pre + md + post, null, { types: [...(e.clipboardData?.types || [])], as: 'google-docs' });
        pastedAs = { at: start, inserted: pre + md + post, original: (original || '').replace(/\r\n?/g, '\n') };
        askPaste(start, ['From Google Docs', ...r.review, ...r.notes].join('. ') + '.', 'formatted');
        return;
      }
    }
    const md = INSERT.table && pastedTable(original);
    if (!md) return;
    const start = source.selectionStart, end = source.selectionEnd, v = source.value;
    if (inFence()) return;
    e.preventDefault(); e.stopPropagation();
    const before = v.slice(0, start), after = v.slice(end);
    const pre = !before || /\n\n$/.test(before) ? '' : /\n$/.test(before) ? '\n' : '\n\n';
    const post = !after ? '\n' : /^\n\n/.test(after) ? '' : /^\n/.test(after) ? '\n' : '\n\n';
    replaceAs('paste', start, end, pre + md + post, null, { types: [...(e.clipboardData?.types || [])], as: 'table' });
    const n = md.split('\n').length - 2, cols = (md.split('\n')[0].match(/ \| /g) || []).length + 1;
    pastedAs = { at: start, inserted: pre + md + post, original: original.replace(/\r\n?/g, '\n') };
    askPaste(start, `${n} row${n === 1 ? '' : 's'}, ${cols} columns`);
  }, true);
  // A small box by the cursor, right after a spreadsheet paste: keep it as a table (the default: Enter, Escape, or a
  // click anywhere else), or have the text as copied. It takes the focus, as a dialog does, and gives it back.
  const pasteTable = el('button', { type: 'button', class: 'di-primary', text: 'Table' });
  const pasteText = el('button', { type: 'button', class: 'di-quiet', text: 'Text' });
  const pasteWhat = el('span', { class: 'di-paste-what' });
  const pasteAsk = el('div', { class: 'di-paste-ask', role: 'dialog', 'aria-label': 'Paste as', hidden: true },
    [el('span', { text: 'Paste as' }), pasteTable, pasteText, pasteWhat]);
  root.append(pasteAsk);
  function askPaste(at, size, kind = 'table') {
    pasteKind = kind;
    pasteTable.textContent = kind === 'formatted' ? 'Formatted' : 'Table';
    pasteWhat.textContent = size;
    pasteAsk.hidden = false;
    // Just under the cursor in Tidy view; in the plain text box (no position for the cursor), at its top left.
    const box = root.getBoundingClientRect();
    let c = null;
    try { c = source.tidy ? source.view.coordsAtPos(Math.min(at + 1, source.value.length)) : null; } catch { c = null; }
    const pane = sourceBox.getBoundingClientRect();
    const x = c ? c.left : pane.left + 16, y = c ? c.bottom + 6 : pane.top + 16;
    pasteAsk.style.left = Math.max(8, Math.min(x - box.left, box.width - pasteAsk.offsetWidth - 8)) + 'px';
    pasteAsk.style.top = Math.max(8, y - box.top) + 'px';
    pasteTable.focus();
    announce(kind === 'formatted' ? `Pasted with its formatting as Markdown. ${size} Press Enter to keep it, or choose Text for the words as copied.`
      : `Pasted as a table, ${size}. Press Enter to keep the table, or choose Text for the cells as copied.`);
  }
  let pasteKind = 'table';
  function closePaste(focus = true) { if (pasteAsk.hidden) return; pasteAsk.hidden = true; if (focus) source.focus(); }
  pasteTable.addEventListener('click', () => { closePaste(); if (pasteKind === 'formatted') { announce('Kept with its formatting.'); return; } announce(`Kept as a table. ${source.tidyOn ? 'Click it' : 'Edit (' + keyName('E') + ')'} adds a title, number, and caption.`); });
  pasteText.addEventListener('click', () => { closePaste(); keepAsText(); });
  pasteAsk.addEventListener('keydown', e => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closePaste(); }
    else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); (document.activeElement === pasteTable ? pasteText : pasteTable).focus(); }
    else if (e.key === 'Tab') { e.preventDefault(); (document.activeElement === pasteTable ? pasteText : pasteTable).focus(); }
  });
  listen(document, 'mousedown', e => { if (!pasteAsk.hidden && !pasteAsk.contains(e.target)) closePaste(false); });
  // Text: the table just pasted becomes what was copied, as one step (Undo brings the table back). Only while
  // the table is as it was pasted; once it has been changed, the bar says so.
  function keepAsText() {
    const p = pastedAs, v = source.value;
    if (!p) return;
    let at = v.slice(p.at, p.at + p.inserted.length) === p.inserted ? p.at : v.indexOf(p.inserted);
    if (at >= 0 && v.indexOf(p.inserted, at + 1) >= 0 && at !== p.at) at = -1;   // two the same, and moved: unsure which
    const what = pasteKind === 'formatted' ? 'paste' : 'table';
    if (at < 0) { announce(`The ${what} has changed since it was pasted, so it stays as it is.`); return; }
    replaceAs('paste', at, at + p.inserted.length, p.original, null, { types: ['text/plain'], as: 'text' });
    pastedAs = null;
    announce(pasteKind === 'formatted' ? 'Kept as text: the words as copied, without formatting.' : 'Kept as text: the cells as copied, separated by tabs.');
  }
  source.addEventListener('paste', () => setTimeout(async () => { const before = typed.count; await checkTyped();
    if (typed.count > before) announce(`${typed.count - before} citation${typed.count - before === 1 ? '' : 's'} typed by hand pasted in. Review and import them.`); }, 0));

  // ---------- Versions (versions.js, versions-panel.js; docs/versions-and-save.md) ----------
  // Automatic versions after a pause, every few minutes while typing, on leaving, and around big changes; Save makes a
  // saved one; Restore keeps the current text first and is one Undo step. One add at a time, in order.
  const BIG_CHANGES = { 'open-file': 'open-file', import: 'import', reset: 'replace', merge: 'merge' };
  const hhmm = iso => timeLabel(iso);
  let lastWhole = '', firstChange = true, auto = null, versionsPanel = null, panelTimer = null, revived = 0;
  const historyPanels = { compare: null, authorship: null };   // Tools → Compare versions… and Who wrote what
  const where = () => vstore?.where || 'the store';
  // A host's store (a server) gets its outbox kept in IndexedDB, so versions waiting offline survive a reload and are
  // sent on the next load (versions-extras.js, persistentOutbox); `outbox: false` keeps it in this tab only.
  let outboxStore = null;
  if (VERS.on && VERS.store && VERS.outbox && globalThis.indexedDB) { try { outboxStore = persistentOutbox({ key: VERS.key }); } catch { outboxStore = null; } }
  const versionTrouble = e => troubleText(e, where(), { outbox: outboxStore ? 'browser' : 'tab' });
  // Who is writing, when the host knows (the `actor` option: an object or a function); null otherwise, never guessed.
  const actorNow = () => normalizeActor(o.actor);
  // One add at a time, the newest version this window knows (sender.latest), the outbox, and the pause after
  // `forbidden` (versions.js, versionSender).
  const sender = !VERS.on ? null : versionSender({
    store: vstore, actor: actorNow, getText: () => whole(), sitting: () => auto?.sitting() ?? null, persist: outboxStore,
    onRevived(n) {
      revived = n;
      saved.textContent = `${n === 1 ? 'A version' : n + ' versions'} from your last visit ${n === 1 ? 'was' : 'were'} waiting to be sent to ${where()}: sending ${n === 1 ? 'it' : 'them'} now.`;
      announce(saved.textContent);
    },
    onAdded(r, entry) {
      if (entry.fields.kind === 'set-aside') settingAside.forEach(a => a.sent());
      if (r.moved) auto?.made(entry.fields.text);
      if (!r.unchanged) events.emit('version', r.version);
      if (FILE.revert === true && r.version?.id != null) { revertCache.texts.set(r.version.id, entry.fields.text); refreshRevert(); }
      if (r.newer && r.moved) { const m = `A newer version was saved elsewhere at ${hhmm(r.newer.at)}: File, then Versions…, compares them.`; saved.textContent = m; versionsPanel?.say(m); }
      if (r.full) saved.textContent = `Versions are near the room allowed ${inWhere(where())}: older automatic ones are being removed.`;
      if (versionsPanel?.isOpen) versionsPanel.refresh();
      for (const p of Object.values(historyPanels)) if (p?.isOpen) p.refresh();
    },
    onPause(e) {
      saved.textContent = versionTrouble(e) + ' Automatic versions have stopped for now, so the text isn’t sent again every few minutes. Save still tries; they start again once a Save gets through, or when you come back to the page.';
      announce(saved.textContent);
    },
    onElsewhere(info) {
      const m = `A newer version was saved elsewhere at ${hhmm(info.at)}: File, then Versions…, compares them.`;
      saved.textContent = m; versionsPanel?.say(m);
      newerArrived(info);
    },
    // A version waiting in this tab was given up (refused for good, or still failing after several tries): said once.
    onGiveUp(e, entry) {
      if (entry.fields.kind === 'set-aside') { settingAside.forEach(a => a.gaveUp(e)); return; }
      const why = e?.code === 'full' ? `there’s no room left ${inWhere(where())}.` : String(e?.message || e).replace(/[.!?]$/, '') + '.';
      saved.textContent = `The version from ${hhmm(entry.at)} couldn’t be kept ${inWhere(where())}, and won’t be tried again: ${why}`;
      if (o.storageKey) saved.textContent += ' The text is still in the page, and in this browser’s recovery copy.';
      announce(saved.textContent); versionsPanel?.say(saved.textContent);
    }
  });
  const latest = sender ? sender.latest : { id: null, text: null, info: null };   // the newest version this window knows
  /** Add a version (fields as the store's add takes them). Resolves to the store's answer. */
  // With read-only history nothing is sent: every caller treats it as skipped (as after `forbidden`).
  const makeVersion = fields => (WRITES ? sender.add(fields) : Promise.resolve({ skipped: 'read-only' }));
  /** An automatic version, quietly: the status line says so; trouble is said, never thrown. */
  function autoVersion(reason, text = whole()) {
    return makeVersion({ text, kind: 'auto', reason }).then(r => {
      if (r.skipped) return null;   // stopped after `forbidden`: said once already
      // Never over a failed save's words (they stay until the next save works): the version is kept either way.
      if (!r.unchanged && !saving && r.moved && !saveError?.textContent && !/^Not saved/.test(saved.textContent)) saved.textContent = `Version kept, ${hhmm(r.version.at)}`;
      return r;
    }, e => {
      if (e?.code !== 'forbidden') saved.textContent = versionTrouble(e);   // forbidden: onPause said it
      return null;
    });
  }
  if (VERS.on && typeof globalThis.addEventListener === 'function') listen(globalThis, 'online', () => { sender.retry(); });
  /** Versions just before (the text given) and just after a big change. */
  function aroundBig(reason, before) {
    if (!VERS.on) return;
    autoVersion(reason, before);
    autoVersion(reason, whole());
  }
  function versionsChanged(before) {
    // Coming back: the first change of a sitting keeps the text as it was, if that isn't the newest version.
    if (firstChange) { firstChange = false; if (before !== latest.text) autoVersion('sitting', before); }
    auto.changed(before);
    if (versionsPanel?.isOpen || Object.values(historyPanels).some(p => p?.isOpen)) {
      clearTimeout(panelTimer);
      panelTimer = setTimeout(() => { versionsPanel?.textChanged(); for (const p of Object.values(historyPanels)) p?.textChanged(); }, 600);
    }
    if (!nameIt.hidden && !saving) nameIt.hidden = true;
    if (FILE.revert === true) { clearTimeout(revertTimer); revertTimer = setTimeout(updateRevert, 150); }
  }
  // Leaving: the recovery copy is written at once (localStorage finishes while a tab closes); a version is tried too.
  function leaving() {
    feed.flush();
    if (o.storageKey && whole() !== base) { clearTimeout(timer); keepDraft(whole()); }
    auto?.leave();
  }
  if (VERS.on) {
    listen(document, 'visibilitychange', () => { if (document.visibilityState === 'hidden') leaving(); });
    listen(window, 'pagehide', leaving);
  }
  // Restore: keep the current text as a version first, replace the text as one Undo step, then a restored version.
  // A host's own restore(id) (cms.inator: whole files) replaces all of that.
  async function restoreVersion(info) {
    feed.flush();
    if (typeof vstore.restore === 'function') {
      await vstore.restore(info.id, { text: whole() });
      saved.textContent = `Restored the version of ${whenLabel(info.at)}`; announce(saved.textContent);
      return;
    }
    // Read-only history with no restore of the host's: the text is replaced as one Undo step, and nothing is written
    // (the host's Save keeps it, as any other change).
    if (!WRITES) {
      const chosen = await vstore.read(info.id);
      restoreUploads(chosen.text);
      putBack(load(chosen.text));
      saved.textContent = `Restored the version of ${whenLabel(info.at)} · Undo puts back what you had · not saved yet`;
      announce(saved.textContent);
      return;
    }
    const chosen = await vstore.read(info.id);
    await sender.settled();   // the newest version as this window knows it
    const steps = planRestore({ current: whole(), latest: latest.text != null ? { id: latest.id, text: latest.text } : null, chosen });
    for (const st of steps) {
      if (st.add) { await makeVersion(st.add); continue; }
      restoreUploads(chosen.text);
      putBack(load(st.replace.text));
    }
    saved.textContent = `Restored the version of ${whenLabel(info.at)} · ` + (fields ? 'the version made just before has what you had' : 'Undo puts back what you had');
    announce(saved.textContent);
  }
  // ---------- Revert (revert.js; docs/versions-and-save.md, "Revert") ----------
  // What Revert can go back to: the newest saved version, and the newest named ones, read from the store (a host's
  // too), a page at a time until both are found; then their texts, once each, so the dimmed state is a string compare.
  async function refreshRevert() {
    if (FILE.revert !== true || !vstore) return;
    const seq = ++revertSeq;
    try {
      const all = [];
      let before;
      for (let page = 0; page < 20; page++) {
        const r = await vstore.list({ ...(before ? { before } : {}), limit: 50 });
        const items = r?.items || [];
        all.push(...items);
        const t = revertTargets(all);
        if (!r?.more || !items.length || (t.last && t.more)) break;
        before = items[items.length - 1].id;
      }
      if (seq !== revertSeq) return;
      const targets = revertTargets(all);
      for (const v of [targets.last, ...targets.named]) {
        if (!v || revertCache.texts.has(v.id)) continue;
        try { revertCache.texts.set(v.id, (await vstore.read(v.id)).text); } catch { /* unread: that one stays dimmed */ }
      }
      if (seq !== revertSeq) return;
      revertCache.targets = targets;
      drawRevertNamed();
      updateRevert();
    } catch { /* the store couldn't be listed now: Revert stays as it was */ }
  }
  const revertLabel = v => v.kind === 'last-save' ? (v.opening ? 'the text as you opened it' : 'the text as you last saved it') : (v.name ? `“${v.name}”, ` : 'the version ') + `${v.kind === 'saved' ? 'saved' : 'kept'} ${revertAt(v.at)}`;
  function drawRevertNamed() {
    if (!revertNamed) return;
    const { named, more } = revertCache.targets;
    const items = named.map((v, i) => {
      const b = mi('revert-named-' + i, `${v.name} · ${revertWhen(v.at)}`);
      COMMANDS['revert-named-' + i] = () => askRevert(v);
      return b;
    });
    if (more) items.push(mi('revert-more', 'More…'));
    revertNamedItems.splice(0, revertNamedItems.length, ...items);
    revertNamed.menu.replaceChildren(...items);
  }
  // Dimmed when there is nothing to go back to, or the text already matches it.
  // Revert to last save follows Save (Randal, 30 Dec 2026): on whenever the text changed since the last save
  // (unsaved()), and back to that save. The newest saved version is the target when it holds the last save's text;
  // otherwise (nothing saved yet in this store, or the newest is from an earlier visit while the host has other text)
  // the target is the last save's text itself, as the host has it: the text as opened, until a save.
  function lastSaveTarget() {
    const last = revertCache.targets.last, text = lastSavedText();
    if (last && revertCache.texts.get(last.id) === text) return last;
    return { id: null, kind: 'last-save', text, opening: text === openingText };
  }
  const targetText = v => (v && v.id == null && typeof v.text === 'string' ? v.text : v ? revertCache.texts.get(v.id) : null);
  function revertStateOf(v, current) {
    const st = revertState({ target: v, targetText: targetText(v), current });
    if (v && v.kind === 'last-save' && st.why === 'same') return { enabled: false, why: 'clean' };
    return st;
  }
  function updateRevert() {
    if (FILE.revert !== true) return;
    const current = whole(), { named } = revertCache.targets, last = lastSaveTarget();
    const st = revertStateOf(last, current);
    revertItem.disabled = !st.enabled;
    if (revertButton) {
      revertButton.setAttribute('aria-disabled', String(!st.enabled));
      revertButton.title = st.why === 'same' || st.why === 'clean' ? (current !== openingText || savedSinceOpen ? 'No changes since your last save' : NO_CHANGES)
        : st.why === 'reading' ? 'Still reading the saved version' : `Go back to ${revertLabel(last)}`;
    }
    named.forEach((v, i) => { const b = revertNamedItems[i]; if (b) b.disabled = !revertStateOf(v, current).enabled; });
    if (revertNamed) {
      revertNamed.item.disabled = !named.length;
      if (!named.length) { revertNamed.menu.hidden = true; revertNamed.item.setAttribute('aria-expanded', 'false'); }
    }
  }
  // Asked first: "Revert to the version saved at 14:32? Your changes since then are kept as a version you can go back to."
  let revertJob = null;
  function askRevert(v) {
    if (reverting) return;
    const st = revertStateOf(v, whole());
    if (!st.enabled) {
      const why = st.why === 'none' ? 'Nothing to revert to: no version has been saved yet.'
        : st.why === 'same' ? `Nothing to revert: the text is already ${revertLabel(v)}.`
          : st.why === 'clean' ? 'Nothing to revert: no changes since your last save.' : 'Still reading the saved version: try again in a moment.';
      if (st.why === 'reading') saved.textContent = why;   // not dimmed for good: worth saying
      announce(why); return;
    }
    const q = v.kind === 'last-save' ? { question: `Revert to ${revertLabel(v)}?`, note: 'Your changes since then are kept as a version you can go back to.' } : revertQuestion(v);
    rQuestion.textContent = q.question; rNote.textContent = q.note;
    revertJob = v;
    if (!revertDialog.open) revertDialog.showModal();
    rCancel.focus();
  }
  if (revertDialog) {
    rCancel.addEventListener('click', () => revertDialog.close());
    revertDialog.addEventListener('close', () => { if (!reverting) source.focus(); });
    rForm.addEventListener('submit', e => {
      e.preventDefault();
      const v = revertJob; revertJob = null;
      revertDialog.close();
      if (v) doRevert(v);
    });
  }
  // Keep what is there as a version (reason before-revert), then restore the target as Restore does: the whole text
  // replaced as one Undo step, and a restored version (reason revert). A host's own restore(id) replaces the last two.
  async function doRevert(v) {
    if (reverting) return;
    reverting = true;
    try {
      feed.flush();
      await sender.settled();
      const text = v.kind === 'last-save' ? v.text : revertCache.texts.has(v.id) ? revertCache.texts.get(v.id) : (await vstore.read(v.id)).text;
      const current = whole();
      if (text === current) { saved.textContent = `Nothing to revert: the text is already ${revertLabel(v)}.`; announce(saved.textContent); return; }
      const [keep, put, mark] = planRevert({ current, target: { id: v.id, text } });
      try { await makeVersion(keep.add); }
      catch (e) { saved.textContent = 'Not reverted: your changes couldn’t be kept as a version first. ' + versionTrouble(e); announce(saved.textContent); return; }
      if (typeof vstore.restore === 'function' && v.id != null) {
        await vstore.restore(v.id, { text: whole() });
        saved.textContent = `Reverted to ${revertLabel(v)} · what you had is the version “before revert”`;
      } else {
        restoreUploads(text);
        putBack(load(put.replace.text));
        // (Back to the last save's text with no version of it: nothing to mark as restored from.)
        if (v.id != null) try { await makeVersion(mark.add); } catch (e) { /* the text is back; the restored version will follow with the next */ }
        saved.textContent = `Reverted to ${revertLabel(v)} · ` + (fields ? 'Undo: File → Versions (the version “before revert” has what you had)' : 'Undo puts back what you had');
      }
      announce(saved.textContent);
      versionsPanel?.isOpen && versionsPanel.refresh();
    } catch (e) {
      saved.textContent = 'Not reverted: ' + (e?.code ? versionTrouble(e) : e?.message || e);
      announce(saved.textContent);
    } finally {
      reverting = false;
      source.focus();
      refreshRevert();
    }
  }
  // The name dialog: Save a named version…, Rename (in the panel), and Name it (after Save).
  let nameJob = null;
  function askName({ title: heading, action, value = '', job = null }) {
    nTitle.textContent = heading; nSave.textContent = action; nInput.value = value; nError.textContent = '';
    nameJob = job;
    if (!nameDialog.open) nameDialog.showModal();
    nInput.focus(); nInput.select();
  }
  if (nameDialog) {
    nCancel.addEventListener('click', () => nameDialog.close());
    nameDialog.addEventListener('close', () => { if (versionsPanel?.isOpen && nameJob) versionsPanel.element.querySelector('.di-v-detail h3')?.focus(); else source.focus(); nameJob = null; });
    nForm.addEventListener('submit', async e => {
      e.preventDefault();
      const name = nInput.value.trim();
      if (!name && !nameJob) { nError.textContent = 'Give it a name, or choose Cancel.'; nInput.focus(); return; }
      nSave.disabled = true;
      try {
        if (nameJob) {
          const v = await vstore.rename(nameJob.id, name);
          if (nameJob.fromPanel) versionsPanel?.renamed(nameJob.id, nameJob.old || '', name);
          versionsPanel?.refresh(); refreshRevert();
          saved.textContent = name ? `Named “${v.name}”.` : 'Name removed.'; nameIt.hidden = true;
        } else {
          feed.flush();
          const r = await makeVersion({ text: whole(), kind: 'saved', reason: 'save', name });
          saved.textContent = `Version “${name}” saved${vstore.where === 'this browser' ? ' in this browser' : ''}, ${hhmm(r.version.at)}`;
          if (vstore.where === 'this browser') globalThis.navigator?.storage?.persist?.().catch?.(() => {});   // ask to keep this site's storage
        }
        announce(saved.textContent);
        nameDialog.close();
      } catch (err) { nError.textContent = err?.code ? versionTrouble(err) : 'Not saved: ' + (err?.message || err); }
      finally { nSave.disabled = false; }
    });
    nameIt.addEventListener('click', () => askName({ title: 'Name this version', action: 'Name it', job: { id: nameIt.dataset.id } }));
  }
  // Tools → Compare versions… and Who wrote what (history-panels.js): in the preview's place, one panel at a time.
  function closeSidePanels(except) {
    if (except !== 'versions' && versionsPanel?.isOpen) versionsPanel.close();
    for (const [k, p] of Object.entries(historyPanels)) if (k !== except && p?.isOpen) p.close();
  }
  async function openHistoryPanel(which) {
    closeSidePanels(which);
    if (!historyPanels[which]) {
      const common = { store: panelStore, getText: whole, announce, icon: () => icon(which === 'compare' ? 'compare-versions' : 'who-wrote-what'), onClose: () => { if (!versionsPanel?.isOpen && !Object.values(historyPanels).some(p => p?.isOpen)) root.classList.remove('di-versions-open'); source.focus(); } };
      historyPanels[which] = which === 'compare' ? createComparePanel(common) : createAuthorshipPanel({ ...common, actor: actorNow });
      panes.append(historyPanels[which].element);
    }
    root.classList.add('di-versions-open');
    if (root.classList.contains('di-plain')) setPlain(false);
    await sender.settled();
    await historyPanels[which].open();
  }
  async function openVersions({ focus = true } = {}) {
    closeSidePanels('versions');
    if (!versionsPanel) {
      versionsPanel = createVersionsPanel({
        store: panelStore, getText: whole, restore: restoreVersion, announce, undoChanges: undoVersionChanges,
        tools: {
          fileName: () => exportName({ slug: o.slug, title: docTitle() }, 'versions.json'), title: docTitle, docKey: versionsKey,
          download: (name, content, type) => download(name, content, type, { quiet: true }),
          onRemoved: () => { sender.resync().then(showSaveBlocked, () => {}); refreshRevert(); }
        },
        rename: v => askName({ title: 'Rename this version', action: 'Rename', value: v.name || '', job: { id: v.id, old: v.name || '', fromPanel: true } }),
        onClose: () => { if (!Object.values(historyPanels).some(p => p?.isOpen)) root.classList.remove('di-versions-open'); source.focus(); }
      });
      panes.append(versionsPanel.element);
      // "Deleted 1 version. Undo": held by the editor, so it stays when the panel closes (versions-tools.js).
      root.append(versionsPanel.notice);
      if (EDIT.findInVersions === true) versionsPanel.element.addEventListener('keydown', e => {
        if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && (e.key || '').toLowerCase() === 'f') { e.preventDefault(); COMMANDS['find-versions'](); }
      });
    }
    if (mergeView?.isOpen) { mergeView.say('Finish or leave the merge first.'); return; }
    root.classList.add('di-versions-open');
    if (root.classList.contains('di-plain')) setPlain(false);
    if (versionsPanel.isOpen && !focus) return;
    await versionsPanel.open({ focus });
  }
  // At opening: what the newest version is (a kept copy from a tab that closed becomes a version: see Start).
  async function startVersions(given, kept) {
    auto = autoVersions({ read: whole, make: (reason, text) => { autoVersion(reason, text); }, timing: VERS.timing });
    auto.baseline(given);
    lastWhole = whole();
    sender.start().then(() => {
      refreshRevert();
      if (revived && !sender.outbox.length) { saved.textContent = `Sent the version${revived === 1 ? '' : 's'} from your last visit to ${where()}.`; announce(saved.textContent); }
    }, e => { saved.textContent = versionTrouble(e); });
    // A version added elsewhere (another tab; a body-only host's own, for its details): the newest this window knows
    // moves to it when it holds this window's text, and the panel shows it.
    // (The browser store also tells of this window's own adds, marked `local` with their key: the editor's own, sent by
    // its sender, aren't from elsewhere; a host's add through editor.versions is.)
    const unsubscribe = vstore.subscribe?.((info, meta) => { if (!(meta?.local && sender.own(meta.key))) sender.heard(info); if (versionsPanel?.isOpen) versionsPanel.refresh(); refreshRevert(); });
    if (typeof unsubscribe === 'function') cleanups.push(unsubscribe);
    if (kept && kept.text !== given) autoVersion('recovered', kept.text);
  }

  // ---------- Merging (merge.js, merge-view.js; docs/merging.md) ----------
  // Three ways in: a Save refused with `conflict`; a newer version heard through `subscribe` while the writer has
  // changes of their own (offered); and Undo this version's changes in the Versions panel. Each opens the merge view
  // in the preview's place. The writer's text stays as it is until Accept, which replaces it as one Undo step (with a
  // version just before and just after, reason `merge`). A clean merge is shown too, collapsed, for one click.
  let mergeView = null, mergeCtx = null, lastMerge = null, remergeTimer = null, offered = null;
  const isConflict = e => e?.code === 'conflict' || e?.name === 'SaveConflict';
  const keptWhere = () => (WRITES ? ` A version of it is kept ${inWhere(where())}.` : o.storageKey ? ' The recovery copy in this browser has it.' : '');
  function noMergeWords(code, message) {
    if (code === 'forbidden') return 'This entry can’t be saved here any more: you no longer have access. Your text is kept.' + keptWhere();
    if (code === 'not-found') return 'This entry can’t be saved here any more: it was deleted or moved. Your text is kept.' + keptWhere();
    return `This can’t be merged here${message ? ': ' + String(message).replace(/[.!?]$/, '') : ''}. Your text is kept.` + keptWhere();
  }
  function noMerge(code, message) {
    if (o.storageKey) keepDraft(whole());
    saved.textContent = noMergeWords(code, message); announce(saved.textContent);
  }
  const versionLabel = v => (v ? `the version saved ${v.at ? 'at ' + hhmm(v.at) : 'since'}${v.actor?.name ? ' by ' + v.actor.name : ''}` : 'the newer version');
  const hostExtras = (trigger, extra) => {
    if (Array.isArray(extra)) return extra;
    try { const x = o.merge?.extraItems?.({ trigger, editor: api }); return Array.isArray(x) ? x : []; } catch { return []; }
  };
  const REVERT_WORDS = { mine: 'Now', theirs: 'Before that version', base: 'That version', keepMine: 'Keep it as it is now', takeTheirs: 'Put back what was before',
    keepBoth: 'Keep both', keepBase: 'Keep that version’s words', minePlace: 'Where it is now', theirPlace: 'Where it was before', bothPlaces: 'Both places' };

  /** Open the merge view. ctx: { trigger: 'save' | 'newer' | 'revert' | 'host', base, theirs, title, intro, version, extraItems, done }. */
  function openMergeView(ctx, previous = null) {
    feed.flush();
    if (versionsPanel?.isOpen) versionsPanel.close();
    if (root.classList.contains('di-plain')) setPlain(false);
    offerBar.hidden = true;
    mergeView?.element.remove();
    mergeCtx = ctx;
    const model = createMergeModel({ base: ctx.base, mine: whole(), theirs: ctx.theirs, zones: o.zones, extraItems: ctx.extraItems, previous });
    mergeView = createMergeView({
      model, title: ctx.title, intro: ctx.intro, words: ctx.trigger === 'revert' ? REVERT_WORDS : MERGE_WORDS, zoneLabel: o.zoneLabel,
      acceptLabel: ctx.trigger === 'revert' ? 'Undo its changes' : 'Accept the merge',
      onExtraItem: (id, choice) => o.merge?.onExtraItem?.(id, choice, mergeApi),
      onAccept: text => acceptMerge(text),
      onLeave: () => leaveMerge()
    });
    panes.append(mergeView.element);
    root.classList.add('di-merge-open');
    mergeView.open();
  }
  function closeMergeView() {
    clearTimeout(remergeTimer);
    mergeView?.close();
    root.classList.remove('di-merge-open');
  }
  function leaveMerge() {
    const ctx = mergeCtx;
    closeMergeView(); mergeCtx = null;
    saved.textContent = ctx?.trigger === 'save' ? 'Not saved: the merge was left. Your text is as it was; Save again to merge.' : 'The merge was left: your text is as it was.';
    announce(saved.textContent); source.focus();
    ctx?.done?.({ accepted: false, text: whole() });
  }
  async function acceptMerge(text) {
    const ctx = mergeCtx, model = mergeView.model, before = whole();
    // Words typed since the last merge (merging again waits for a pause) aren't in the merged text, so accepting it
    // would lose them: merged again now, and the writer looks before accepting.
    if (before !== model.mine) {
      clearTimeout(remergeTimer);
      remerge('Not accepted yet: your text changed just now, so it was merged again, keeping your decisions where nothing changed. Look it over, then accept.');
      return;
    }
    // A host checks the final text too (docs/merging.md, section 3a); the view's gate already did, with confirmations.
    if (text !== before) replaceAs('merge', 0, source.value.length, load(text));
    closeMergeView(); mergeCtx = null;
    source.focus();
    const changedText = text !== before;
    saved.textContent = (ctx.trigger === 'revert' ? 'That version’s changes are undone' : 'Merged') + (changedText ? ' · Undo puts back your text as it was' : ' · your text didn’t change');
    announce(saved.textContent);
    if (ctx.version && VERS.on && ctx.trigger !== 'revert') sender.adopt(ctx.version, ctx.theirs);
    if (ctx.trigger === 'save' || ctx.trigger === 'newer') {
      if (ctx.trigger === 'save') base = ctx.theirs;   // the next Save is against the version just merged
      try { o.merge?.accepted?.({ trigger: ctx.trigger, text, base: ctx.base, theirs: ctx.theirs, version: ctx.version || null }); } catch (e) { console.error('draft.inator: merge.accepted failed', e); }
    }
    ctx.done?.({ accepted: true, text });
    if (ctx.trigger === 'save') { lastMerge = model; await doSave(); }
  }
  // The writer's text, or theirs, changed while the view is open: merged again, decisions carried over where the
  // conflict is unchanged; one whose conflict changed is asked again, with a note.
  function remerge(message) {
    if (!mergeView?.isOpen || !mergeCtx) return;
    const next = createMergeModel({ base: mergeCtx.base, mine: whole(), theirs: mergeCtx.theirs, zones: o.zones, extraItems: mergeView.model.extras(), previous: mergeView.model });
    mergeView.setModel(next, message);
  }
  async function mergeAfterRefusal(error, text) {
    let got = null;
    try {
      if (typeof o.merge?.fetch === 'function') got = await o.merge.fetch({ reason: 'save', error, base, text, editor: api });
      else if (error?.newer?.id && vstore) {
        got = { base: latest.text ?? base, theirs: (await vstore.read(error.newer.id)).text, version: error.newer };
      } else return;   // nothing to merge with: the message stands
    } catch (e) {
      if (e?.code === 'forbidden' || e?.code === 'not-found') noMerge(e.code);
      else { saved.textContent = `Not saved, and the newer version couldn’t be read: ${e?.message || e}. Your text is kept.` + keptWhere(); announce(saved.textContent); }
      return;
    }
    if (!got || typeof got.theirs !== 'string') { noMerge(got?.code, got?.message); return; }
    const version = got.version || error?.newer || null;
    openMergeView({
      trigger: 'save', base: typeof got.base === 'string' ? got.base : base, theirs: got.theirs, version, extraItems: hostExtras('save', got.extraItems),
      title: `Merge: your text and ${got.label || versionLabel(version)}`,
      intro: (lastMerge ? 'Someone saved again while you merged, so your Save was refused once more. Only what changed since comes back. ' : 'Your Save was refused: a newer version was saved since you opened this. ') +
        'Bring in its changes, then Accept the merge: Save runs again.'
    }, lastMerge);
  }
  // A newer version heard through `subscribe` (another tab, person, or the host), not this window's text.
  async function newerArrived(info) {
    if (!info?.id) return;
    let theirs;
    try { theirs = (await vstore.read(info.id)).text; } catch { return; }
    if (mergeView?.isOpen && mergeCtx && (mergeCtx.trigger === 'newer' || (mergeCtx.trigger === 'save' && !o.merge?.fetch))) {
      mergeCtx.theirs = theirs; mergeCtx.version = info;
      remerge(`${info.actor?.name || 'Someone'} saved again: merged again, keeping your decisions where nothing changed.`);
      return;
    }
    if (mergeView?.isOpen) return;
    let got = { base, theirs, version: info };
    if (typeof o.merge?.fetch === 'function') {
      try { got = await o.merge.fetch({ reason: 'newer', version: info, base, text: whole(), editor: api }); } catch { return; }
      if (!got || typeof got.theirs !== 'string') return;
    }
    const mergeBase = typeof got.base === 'string' ? got.base : base;
    if (whole() === mergeBase || whole() === got.theirs) return;   // no changes of the writer's own to merge with
    offered = { info, base: mergeBase, theirs: got.theirs, label: got.label, extraItems: got.extraItems };
    offerText.textContent = `${info.actor?.name || 'Someone'} saved a newer version${info.at ? ' at ' + hhmm(info.at) : ''}, and you have changes of your own.`;
    offerCompare.hidden = FILE.versions !== true;
    offerBar.hidden = false;
    announce(offerText.textContent + ' Bring in their changes, or not now.');
  }
  offerBring.addEventListener('click', () => {
    const x = offered;
    if (!x) return;
    offered = null;
    openMergeView({
      trigger: 'newer', base: x.base, theirs: x.theirs, version: x.info, extraItems: hostExtras('newer', x.extraItems),
      title: `Merge: your text and ${x.label || versionLabel(x.info)}`,
      intro: 'A newer version was saved while you were writing. Bring in its changes, or leave the merge to keep your text as it is.'
    });
  });
  offerLater.addEventListener('click', () => { offerBar.hidden = true; offered = null; source.focus(); });
  offerCompare.addEventListener('click', async () => { const x = offered; if (!x) return; await openVersions(); versionsPanel?.show(x.info.id); });
  // Undo one version's changes (the Versions panel): revert(before, after, current) is merge3(after, current, before).
  function undoVersionChanges({ info, before, after }) {
    openMergeView({
      trigger: 'revert', base: after, theirs: before, version: info, extraItems: hostExtras('revert'),
      title: `Undo the changes of the version of ${whenLabel(info.at)}`,
      intro: 'This takes out what that version changed and keeps everything written since. Where something written since touches the same words, you decide.'
    });
  }
  // For a host: view.updateExtraItem, while the view is open.
  const mergeApi = {
    get isOpen() { return !!mergeView?.isOpen; },
    updateExtraItem(id, patch) { return mergeView?.isOpen ? mergeView.updateExtraItem(id, patch) : false; },
    leave() { if (mergeView?.isOpen) leaveMerge(); }
  };

  // ---------- Start ----------
  let timer;
  let editTimer;
  // `e`: the text pane's 'input' event, or why it changed ('details').
  function changed(e) {
    const input = e && typeof e === 'object' && e.type === 'input';
    if (accepted.length) followUndo();
    feed.changed(typeof e === 'string' ? e : cause || (input ? inputSource(e.inputType) : 'typing'));
    const before = lastWhole; lastWhole = whole();
    if (arriving && input) {   // a paste or drop has landed: where did its words go?
      const a = arriving; arriving = null;
      if (inputSource(e.inputType) === a.kind) {
        const r = insertedRange(a.before, source.value, a.hint);
        arrived(a.kind, r, a.detail);
        if (auto && auto.isBig(source.value.slice(r.start, r.end))) aroundBig('paste', before);
      }
    }
    if (auto) versionsChanged(before);
    if (mergeView?.isOpen) { clearTimeout(remergeTimer); remergeTimer = setTimeout(() => remerge('Your text changed: merged again, keeping your decisions where nothing changed.'), 600); }
    renderSoon(); clearTimeout(editTimer); editTimer = setTimeout(updateEditButton, 120); checkTypedSoon(); checkCuesSoon(); showSaveBlocked();
    if (!o.storageKey) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (whole() === base) { forgetDraft(); saved.textContent = ''; return; }
      const kept = keepDraft(whole());
      // Said only where the status line has `kept` (off by default where the host saves): the draft is kept either way.
      // A failed save's words stay until the next save works (the draft is kept either way).
      if (saveError?.textContent || /^Not saved/.test(saved.textContent)) return;
      saved.textContent = !STATUS.items.kept ? '' : kept ? 'Draft kept in this browser' : 'Draft not kept: browser storage is off';
    }, 400);
  }
  source.addEventListener('input', changed);
  // Words from elsewhere, by paste or drop: note the text before they land (these run first, even in Tidy view), and
  // the clipboard's types, never its contents beyond what is put in. A drag within the text is a move, not new words.
  let dragFromHere = false;
  source.addEventListener('dragstart', () => { dragFromHere = true; });
  source.addEventListener('dragend', () => { dragFromHere = false; });
  for (const kind of ['paste', 'drop']) source.addEventListener(kind, e => {
    feed.flush();
    if (kind === 'drop' && dragFromHere) { arriving = null; return; }
    const data = kind === 'paste' ? e.clipboardData : e.dataTransfer;
    arriving = { kind, before: source.value, hint: kind === 'paste' ? source.selectionStart : undefined, detail: { types: data ? [...data.types] : [] } };
  });
  for (const ev of ['click', 'keyup', 'select']) source.addEventListener(ev, () => { clearTimeout(editTimer); editTimer = setTimeout(updateEditButton, 120); });
  // 'selection': the caret or selection moved (keys, clicks, typing, a selection made, Tidy view's own moves), as
  // offsets in `text`, sent once per place and only while someone listens (selectionInfo, host.js).
  let lastSel = '';
  const selectionMoved = () => {
    if (!events.has('selection')) return;
    const off = frontMatter.length, info = selectionInfo(whole(), off + source.selectionStart, off + source.selectionEnd);
    const key = info.start + ':' + info.end;
    if (key === lastSel) return;
    lastSel = key;
    events.emit('selection', info);
  };
  for (const ev of ['click', 'keyup', 'select', 'input', 'focus', 'mouseup']) source.addEventListener(ev, selectionMoved);

  const ready = (async () => {
    const given = typeof o.text === 'function' ? await o.text() : o.text || '';
    if (destroyed) return;   // taken down while its text was loading
    base = given;
    source.value = load(given);
    feed.baseline(whole());   // loading isn't a change
    openingText = whole(); openedAt = new Date().toISOString(); updateCloseStates();   // what Discard changes… goes back to
    restoreUploads(given);
    setLayout(pickLayout(OFFERED_LAYOUTS, [store.get('layout'), o.layout, 'split']), true);
    setToolbar(store.get('toolbar') !== '0', true);
    toolbarStore.get().then(layout => { if (layout) { userToolbar = layout; drawRows(); showPreviewBar(); updateEditButton(); } });
    if (source.tidy) setTidy(store.get('tidy') !== '0', true);
    setGrammarly(store.get('grammarly') === '1', true);
    if (COMMENTS_ON) { setShowResolved(showResolved, true); setPreviewComments(previewComments, true); }
    // A body kept before the panel was turned on would replace the front matter with nothing: never offered.
    const drafts = !o.storageKey ? [] : readDrafts().filter(d => !(fields && splitFrontMatter(given).frontMatter && !splitFrontMatter(d.draft.text).frontMatter));
    if (VERS.on) startVersions(given, null);
    render(); updateEditButton(); showSaveBlocked(); checkCues();
    if (drafts.length) {
      // Another tab's copy is that tab's while it's open: wait a moment to hear which tabs are.
      const live = presence && drafts.some(d => d.tab && d.tab !== thisTab) ? await presence.settle() : presence?.tabs || [];
      const { offer, forget } = draftsToOffer({ drafts, given, tab: thisTab, liveTabs: live });
      for (const name of forget) store.remove(name);
      // A kept copy from a tab that closed becomes a version if it isn't one.
      if (VERS.on) for (const d of offer) autoVersion('recovered', d.draft.text);
      offerDrafts(offer);
    }
    await checkTyped();
  })();

  // ---------- Taking the editor down ----------
  // As if the page were left (typing still waiting is reported, the recovery copy written, a last automatic version
  // asked for), then everything mountEditor added is taken away: its listeners on the document and window, the Grammarly
  // observer, its timers, CodeMirror, the store's subscription; open menus, dialogs, panels, and the merge view (a
  // host's openMerge() resolves { accepted: false }); and the host element is emptied and given back its classes. The
  // promise resolves once versions still being sent are in the store (then this browser's store is closed).
  function destroy() {
    if (destroyed) return destroying;
    try { leaving(); } catch (e) { console.error('draft.inator: keeping the text on destroy failed', e); }
    destroyed = true;
    closeMenu(false); closePaste(false); closeAlignMenu(false); closeRowMenu(false); closeContextMenu(false);
    for (const d of root.querySelectorAll('dialog')) if (d.open) d.close();
    if (mergeView?.isOpen) { const ctx = mergeCtx; mergeCtx = null; closeMergeView(); ctx?.done?.({ accepted: false, text: whole() }); }
    for (const t of [thumbTimer, renderTimer, followTimer, previewTimer, typedTimer, editTimer, timer, reviewTimer, panelTimer, remergeTimer, revertTimer, pagesTimer, cueTimer, zoomNoteTimer, anonTimer, hoverTimer]) clearTimeout(t);
    if (focusFrame) cancelAnimationFrame(focusFrame);
    for (const done of rendered.splice(0)) done();
    auto?.stop(); sender?.stop();
    for (const undo of cleanups.splice(0)) { try { undo(); } catch { /* already gone */ } }
    if (source.tidy) source.destroy();
    if (F.onUpload === onUpload) F.onUpload = hostOnUpload;   // the host's own, if it had one, is put back
    if (F.citeExample === citeExample) F.citeExample = null;
    // The print path (the ancestors marked for printing the preview), unless another editor's preview is on it too.
    for (let n = preview.parentElement; n; n = n.parentElement) if (![...n.querySelectorAll('.di-print-target')].some(t => t !== preview)) n.classList.remove('di-print-path');
    hostItems.clear();
    findBar?.destroy();
    releaseFloating(root);   // the movable, resizable dialogs' and Find window's resize listeners
    root.textContent = '';
    root.classList.remove('di-editor', 'di-full', 'di-plain', 'di-no-toolbar', 'di-versions-open', 'di-merge-open', 'di-print-path');
    delete root.dataset.layout;
    destroying = (sender ? sender.settled() : Promise.resolve()).then(() => { if (vstore && !VERS.store) vstore.close?.(); }, () => {});
    return destroying;
  }
  let destroying = null;

  const api = {
    ready,
    get text() { return whole(); },
    /** The comment threads in the text (comments.js): { id, messages, resolved, reopened, open, tags, urgent, anchored, point }. */
    comments() { return findComments(whole()).threads.map(t => ({ id: t.id, messages: t.messages, resolved: t.resolved, reopened: t.reopened, open: t.open, tags: t.tags, urgent: t.urgent, anchored: !!t.anchor, point: !!t.anchor?.point })); },
    /** Open the Comments list (Tools → Comments…). */
    openComments() { if (COMMENTS_ON) openComments(); },
    /** Citations still typed by hand: { count, examples }. */
    get handTyped() { return { count: typed.count, examples: typed.examples.slice() }; },
    set text(v) { feed.flush(); const before = whole(); base = v; source.value = load(v); lastWhole = whole(); render(); updateEditButton(); showSaveBlocked(); checkCuesSoon(); feed.changed('api'); if (VERS.on && before !== lastWhole) aroundBig('replace', before); },
    focus() { source.focus(); },
    /**
     * With `file.close`: close as Escape and the head's Close do in a dialog, whatever the context: straight away when
     * nothing is unsaved (the host's close, reason 'done'), else the question (Keep editing, Discard changes, Done).
     * For a host's own close button, or its dialog's cancel event. Without `file.close`, nothing.
     */
    requestClose() { requestClose(); },
    setLayout,
    /**
     * The article's body as a copy for a reader: `context`, a value or values per condition ({ audience: 'reviewer' });
     * default, the preview control's. Front matter and comments are not included. Throws an AccessError (with `problems`,
     * each located by line and column) when an access passage can't be read, rather than give a copy that may hold the
     * wrong words.
     */
    accessText(context) { feed.flush(); return accessCopyText(full(), context || viewContext(), ACCESS); },
    /** The preview control's values ({ audience: 'reviewer', medium: 'web' }), or null without access conditions. Setting
     * some or all of them changes the preview; a condition or value the app doesn't declare throws a RangeError. */
    get access() { return ACCESS_ON ? { ...view } : null; },
    set access(v) { if (!ACCESS_ON) throw new RangeError('This editor has no access conditions (the access option).'); setView(v || {}, true); },
    /** Open Tools → Check anonymity… (with access conditions, or names and topics to keep private). */
    checkReveals() { return openReveals(); },
    /**
     * The article on paper, as one HTML document with its print stylesheet inlined (what File → Print… prints): for
     * a host that makes PDFs, or headless Chrome. Resolves to a string. See docs/editor.md, "Printing and PDF".
     */
    printHTML: () => paperHTML(),
    /** File → Print… (the editor's own, or the host's function). */
    print: () => printArticle(),
    /**
     * Listen for 'change' ({ text, source }) or 'provenance' ({ kind, range, text, detail }). Returns a function that
     * stops listening. See docs/editor.md, "API for hosts".
     */
    on(type, fn) {
      if (!EVENTS.includes(type)) throw new TypeError(`No '${type}' event: the editor has ${EVENTS.slice(0, -1).map(t => `'${t}'`).join(', ')}, and '${EVENTS[EVENTS.length - 1]}'.`);
      return events.on(type, fn);
    },
    off(type, fn) { events.off(type, fn); },
    /**
     * Put text in at the cursor (replacing the selection), or at `at` (an offset in `text`), as one undoable step.
     * Returns where it is in `text`: { start, end }.
     */
    insert(value, { at } = {}) {
      const off = frontMatter.length, length = source.value.length;
      let a = source.selectionStart, b = source.selectionEnd;
      if (at != null) {
        if (!Number.isInteger(at) || at < off || at > off + length) throw new RangeError(`insert(): \`at\` must be a whole number from ${off} to ${off + length} (the body).`);
        a = b = at - off;
      }
      const r = replaceAs('insert', a, b, String(value ?? ''), null, {});
      return { start: off + r.start, end: off + r.end };
    },
    /**
     * A live figure's static drawing, for print, export, or to save beside the text: the SVG its renderer makes (toSVG,
     * else render), stamped with the renderer, its fingerprint, and the figure's tag and settings (js-figures.js,
     * stampSVG). Resolves to null when no live figure has that label; rejects when it can't be drawn.
     */
    async figureSVG(label) {
      const f = findJsFigures(source.value).find(x => x.label === label);
      if (!f) return null;
      const [r] = await renderStatic(f.tag, figureRenderers(), { timeout: FIGS.timeout, width: FIGS.width, saved: savedFor });
      if (r.status !== 'ok') throw new Error(r.errors.map(e => e.message).join('; '));
      return r.svg;
    },
    /** Every live figure's static drawing: renderStatic's result for the article (each with its label, status, and svg). */
    figureSVGs() { return renderStatic(source.value, figureRenderers(), { timeout: FIGS.timeout, width: FIGS.width, saved: savedFor }); },
    /** The live-figure renderers this editor can use, by name. */
    get figureRenderers() { return [...figureRenderers().keys()]; },
    /**
     * The site's description of works changed while the page is open (its build ran again): `works` in
     * DRAFT_WORKS's shape. Cues that were the generated ones are refreshed in the text, as one undoable step; cues
     * the writer set are kept, and the new description is suggested instead. Resolves to { refreshed, suggested }.
     */
    async updateWorks(works) {
      await ready;
      const block = cueBlock();
      if (!block) return { refreshed: 0, suggested: 0 };
      const had = new Set((window.DRAFT_WORKS || []).map(w => w && w.id));
      const changes = block.updateWorks(works);
      // News for the bar: works whose description changed, and works the site describes for the first time.
      for (const c of changes) cueNews.add(c.id);
      for (const w of works || []) if (w && w.id && !had.has(w.id)) cueNews.add(w.id);
      if (changes.length || cueNews.size) cueBarDismissed = false;
      const r = refreshCues(source.value, changes, { cite });
      if (r) {
        replaceAs('block', r.start, r.end, r.insert, null, { block: 'citation', cues: 'refreshed' });
        announce(`${r.count} cue${r.count === 1 ? '' : 's'} refreshed: ${r.count === 1 ? 'its work’s' : 'their works’'} details changed.`);
      }
      if (source.tidy) source.refresh();
      render();
      return { refreshed: r ? r.count : 0, suggested: checkCues() };
    },
    /** Open Check cues (as Tools → Check cues… does), even when there is nothing to check. */
    openCues() { return openCues(); },
    /** Send typing still waiting for its pause as a 'change' now (before a host's own save). */
    flush() { feed.flush(); },
    /**
     * The figures whose image a Save shouldn't carry (images.js): `[{ src, state, message, start, end }]`, `state`
     * 'pending' (an import still under way), 'failed' (an import that failed), 'local' (an upload only in this browser,
     * when the host keeps images), or 'missing' (a reference the host's images.resolve doesn't know). Empty: fine.
     * A host with its own Save calls it after flush() and refuses while it isn't empty.
     */
    imageProblems() { feed.flush(); return imageProblems(); },
    /**
     * Make a saved version now (before publishing, say), with a name if given: saveVersion('sent out') or
     * saveVersion({ name, actor, sources, reason }): `actor` for this version only (else the `actor` option); `sources`
     * where stretches came from (a merge's sides, a suggestion's composer; docs/editor.md); `reason` 'merge' or
     * 'suggestion' (else 'save'). Resolves to its VersionInfo. Doesn't call the host's save. Throws when versions are off.
     */
    async saveVersion(arg) {
      if (!VERS.on) throw new Error('Versions are off: pass the versions option to mountEditor.');
      if (!WRITES) throw new Error('Versions are read only here (versions: { readOnly: true }): the app keeps them.');
      await ready;
      feed.flush();
      const name = typeof arg === 'string' ? arg : arg?.name;
      const extra = arg && typeof arg === 'object' ? arg : {};
      return (await makeVersion({ text: whole(), kind: 'saved', reason: extra.reason === 'merge' || extra.reason === 'suggestion' ? extra.reason : 'save', ...(name ? { name: String(name) } : {}),
        ...(extra.actor !== undefined ? { actor: extra.actor } : {}), ...(extra.sources ? { sources: extra.sources } : {}) })).version;
    },
    /**
     * The article's own document settings: the front matter's `document:` key with the Details panel, else what the
     * host passed as `document` (and the writer changed since). Setting it (a body-only host loading another entry)
     * redraws the preview; it isn't a 'document' event.
     */
    get document() { const v = fields ? readDocumentSettings(frontMatter).value : hostDoc; return v === undefined ? {} : structuredClone(v); },
    set document(v) { hostDoc = v && typeof v === 'object' ? structuredClone(v) : undefined; settingsShown(true); },
    /** The settings the page ends up with (built-in, site, collection, and article, resolved): document.js. */
    /** View → Layout: 'web' (flowing), 'pages' (as it prints), or 'annotated' (pages with their comments beside them); setting it switches, among the ones `pageView` offers. */
    get pageView() { return annotated ? 'annotated' : pageView; },
    set pageView(v) { setPageView(v, true); },
    get documentSettings() { return docSettings(); },
    /** Open File → Document settings… (when the editor's own dialog is on). */
    openDocumentSettings() { if (FILE.settings === true) openDocDialog(); else if (typeof FILE.settings === 'function') hostItem(FILE.settings)(); },
    /**
     * The word count now, by the document's settings (wordcount.js's result: words, characters, paragraphs, each part,
     * citations, math, the limit), for the text in the box. `{ selection: true }` counts the selection too.
     */
    wordCount({ selection = false } = {}) { return countWords(docSettings(), selection ? selectionNow() : null); },
    /** Open Tools → Count… (the editor's own, or the host's). `openWordCount()`, its first name, does the same. */
    openCount() { if (COMMANDS.count) COMMANDS.count(); },
    openWordCount() { if (COMMANDS.count) COMMANDS.count(); },
    /**
     * Open the merge view on a newer text of your own (cms.inator: its draft branch moved on): `base` (default: the
     * text as loaded or last saved), `theirs`, and optionally `label`, `extraItems`. Resolves when the writer accepts
     * ({ accepted: true, text }) or leaves ({ accepted: false }). Nothing is saved: call your own save after.
     */
    openMerge({ base: from, theirs, label, extraItems } = {}) {
      if (typeof theirs !== 'string') throw new TypeError('openMerge({ theirs }): theirs must be a string.');
      return new Promise(done => openMergeView({ trigger: 'host', base: typeof from === 'string' ? from : base, theirs, extraItems: hostExtras('host', extraItems), done,
        title: `Merge: your text and ${label || 'the newer version'}`, intro: 'Bring in the newer version’s changes, or leave the merge to keep your text as it is.' }));
    },
    /** The merge view, while open: { isOpen, updateExtraItem(id, { chosen, resolved, summary }), leave() }. */
    get mergeView() { return mergeApi; },
    /** The versions store (the host's, or this browser's, with clear()), or null when versions are off. */
    get versions() { return vstore; },
    /** Open Tools → Compare versions… (`pick`: { older, newer }, version ids or 'now'), when versions are on. */
    openCompare(pick) { if (COMMANDS['compare-versions'] && typeof TOOLS.compare !== 'function') return openHistoryPanel('compare').then(() => pick && historyPanels.compare.choose(pick.older, pick.newer)); COMMANDS['compare-versions']?.(); },
    /** Open Tools → Who wrote what, when versions are on. */
    openWhoWroteWhat() { return COMMANDS['who-wrote-what']?.(); },
    /** Open the Versions panel (when versions are on and the host hasn't its own Versions page). */
    openVersions() { if (FILE.versions === true) return openVersions(); if (typeof FILE.versions === 'function') return hostItem(FILE.versions)(); },
    /** Spelling on or off in the text box and Tidy view alike (the spellcheck option, later). */
    setSpellcheck(on) { setSpellcheck(on); },
    /** Whether spelling is on. */
    get spellcheck() { return spelling; },
    /** Add a button and/or menu item of the host's own (toolbar.js); one with the same id is replaced. Returns a function that removes it. */
    addToolbarItem(item) { const id = addHostItem(item); return () => removeHostItem(id); },
    /** Remove a host item by its id; false if there was none. */
    removeToolbarItem(id) { return removeHostItem(id); },
    /** Ask each host item's isEnabled again (the host's own state changed). */
    refreshToolbar() { refreshHostItems(); },
    /** Take the editor down (see destroy above). Resolves when versions still being sent are kept. */
    destroy
  };
  hostReady = true;
  refreshHostItems();
  return api;
}
