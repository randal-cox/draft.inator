// ?host=items: the demo page acting as a host app that adds its own toolbar items (the `toolbar` option, docs/api.md,
// "Toolbar items") and a spellcheck switch of its own (the `spellcheck` option and editor.setSpellcheck). Without it a
// host item could only be seen by typing editor.addToolbarItem(…) in the console.
//   - Word of the day: a button in the insert row (the host group, before Edit) and an item in Insert. It inserts the
//     day's word at the cursor through editor.insert.
//   - Tools → About this host's items…: a menu item only, saying what the host added.
//   - Browser spellcheck: a checkbox above the toolbar (the host's own header), on unless ?spellcheck=off. This is the
//     browser's own spellcheck (the red underlines the browser and operating system draw), not Grammarly.
// A writer who has customized the insert row keeps their layout: a host button added later stays off until they turn
// it on in Customize… (its Insert menu item is there either way).

const WORDS = ['susurrus', 'petrichor', 'apricity', 'sonder', 'vellichor', 'hiraeth', 'eunoia'];
/** The word for today (the same all day, a different one tomorrow). */
export const wordOfTheDay = (d = new Date()) => WORDS[Math.floor(d.getTime() / 86400000) % WORDS.length];

/** Whether the page asked for host items (?host=items). */
export const hostItemsOn = (search = location.search) => new URLSearchParams(search).get('host') === 'items';

/** The spellcheck the page starts with: on unless ?spellcheck=off. */
export const spellcheckAtStart = (search = location.search) => new URLSearchParams(search).get('spellcheck') !== 'off';

/**
 * The host's toolbar items, for mountEditor's `toolbar: { items }`.
 * @param {(title: string, text: string) => void} notice  The demo's message dialog.
 */
export function hostToolbarItems(notice) {
  return [
    { id: 'word-of-the-day', label: 'Word of the day', glyph: 'W', showLabel: true, row: 'insert', menu: 'Insert',
      title: 'Word of the day (a host’s own button): inserts today’s word at the cursor',
      onClick: editor => { editor.insert(wordOfTheDay()); editor.focus(); } },
    { id: 'about-host-items', label: 'About this host’s items…', menu: 'Tools',
      onClick: () => notice('This host’s own items',
        'This page is acting as a host app. It added “Word of the day” (a button in the insert row and an item in Insert) and this item in Tools, with the toolbar option, and the Browser spellcheck switch above the toolbar, with the spellcheck option and setSpellcheck. Customize… and the command list (⌘/ or Ctrl+/) list them with the editor’s own.') }
  ];
}

/**
 * The host's header: what this page shows, and the Browser spellcheck switch. `editor()` gives the mounted editor
 * (the switch is drawn before mountEditor returns).
 */
export function hostHeader(editor, on) {
  const box = document.createElement('div');
  box.className = 'demo-host-items';
  box.setAttribute('role', 'region');
  box.setAttribute('aria-label', 'This host’s own controls');
  const text = document.createElement('p');
  text.textContent = 'Host toolbar items: this page adds “Word of the day” (insert row and Insert) and an item in Tools. If you customized the insert row, turn the button on in View → Toolbar → Customize… (the Insert menu always has it).';
  const label = document.createElement('label');
  const spell = document.createElement('input');
  spell.type = 'checkbox'; spell.checked = on; spell.className = 'demo-spellcheck';
  spell.addEventListener('change', () => editor().setSpellcheck(spell.checked));
  label.append(spell, ' Browser spellcheck');
  label.title = 'The browser’s own spellcheck: the red underlines from the browser and operating system (not Grammarly)';
  box.append(text, label);
  return box;
}
