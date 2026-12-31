// The gallery's examples: what each shows, and how the editor is set up for it. `text` is a file here, opened in the
// site's own editor (open.mjs); `frame` is one of the demos, shown whole inside the page.
const demo = q => 'demo/editor/' + (q ? '?sample=' + q : '');

export const GROUPS = [
  { title: 'Publish an article', examples: [
    { id: 'article', title: 'A scientific article', say: 'John Snow’s cholera map, with real numbers, a table, an equation, footnotes, and endnotes.', text: 'cholera.md', alt: 'An article titled The pump on Broad Street: its text on the left, and on the right the finished page with a street map.' },
    { id: 'paper', title: 'The same article, on paper', say: 'Numbered pages, two columns, and a heading on every sheet. The words haven’t changed.', text: 'cholera.md', pages: 'paper' },
    { id: 'review', title: 'Send it out for anonymous review', say: 'Sherlock Holmes has written a paper on cigar ash. He can’t stop mentioning himself. Choose Tools, then Check anonymity.', text: 'ash.md', access: true, alt: 'Check anonymity: Sherlock Holmes’s name highlighted in his own paper, what reviewers will read instead, and the places left in red boxes.' },
    { id: 'readers', title: 'Different words for different readers', say: 'One study, with a note for reviewers and another for the editor. Choose who you are in Previewing.', text: 'readers.md', access: true },
    { id: 'typed', title: 'Import typed citations', say: 'An essay from a word processor, its citations written out by hand. Choose Import citations.', text: 'typed.md', alt: 'An essay with a yellow notice saying its citations are typed by hand, and a button, Import citations.' },
    { id: 'equations', title: 'Equations that keep count', say: 'How Kepler’s law weighs the Sun. Move an equation, and every number follows.', text: 'kepler.md' },
    { id: 'figures', title: 'Live figures', say: 'Why an octave sounds like the same note, in charts the page draws. Click one to change it.', text: 'octave.md' }
  ] },
  { title: 'Write together, and other kinds of pages', examples: [
    { id: 'comments', title: 'Comments', say: 'The Mad Tea-Party, with notes from the Hatter, the March Hare, and a sleepy Dormouse.', text: 'teaparty.md', me: 'Alice' },
    { id: 'history', title: 'Who wrote what', say: 'An essay with a past: see each person’s words, and compare versions. Look in Tools.', frame: demo('history') },
    { id: 'book', title: 'A book chapter', say: 'The Time Machine, set in real pages with the title at the top.', text: 'timemachine.md', pages: 'book' },
    { id: 'game', title: 'A game module', say: 'A drowned chapel, with a box to read aloud and a note for the referee.', text: 'chapel.md' },
    { id: 'site', title: 'Inside a site', say: 'The editor on a site’s own page, with the site’s menus still there. Choose “Edit this page”.', frame: 'demo/site/' }
  ] }
];
export const MORE = [
  { id: 'essay', title: 'The test essay', say: 'A citation, a figure, a table, and an equation of every kind.', frame: demo('') },
  { id: 'details', title: 'Page details', say: 'Title, authors, topics, and card image above the text.', frame: demo('details') },
  { id: 'columns', title: 'Two columns', say: 'With a box that goes on in the next one.', frame: demo('columns') },
  { id: 'title-page', title: 'A title page', say: 'Centered and right-aligned.', frame: demo('align') },
  { id: 'links', title: 'Links', say: 'With their addresses tucked away.', frame: demo('links') },
  { id: 'spaces', title: 'Spaces and line breaks', say: 'Ones you can see.', frame: demo('spaces') },
  { id: 'limit', title: 'Word limits', say: 'And the meter that watches them.', frame: demo('limit') },
  { id: 'members', title: 'A part for members only', say: 'Workshop notes, with a passage for some.', frame: demo('members') },
  { id: 'notes', title: 'A notes editor', say: 'The same editor, kept small.', frame: 'demo/notes/' },
  { id: 'sveltia', title: 'In Sveltia CMS', say: 'The Cite and Figure blocks in Sveltia’s own editor.', frame: 'demo/sveltia/' },
  { id: 'cite-block', title: 'The Cite block', say: 'By itself.', frame: 'demo/cite.html' },
  { id: 'tools', title: 'The build tools', say: 'On a sample site.', frame: 'demo/tools.html' }
];
export const EXAMPLES = [...GROUPS.flatMap(g => g.examples), ...MORE];
