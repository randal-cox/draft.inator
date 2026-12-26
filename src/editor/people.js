// draft.inator: people. Who wrote a comment, as the host knows them: a name, a small picture, initials, and a colour,
// for the avatars beside each author's name in a thread and in the Comments list. Pure: no window, no document.
//
// A host passes people through mountEditor's `people` option (or window.DRAFT_PEOPLE, which the option wins over):
//   people: { 'mara-ellison': { name: 'Mara Ellison', avatar: '/people/mara.png' }, 'Jun Park': { initials: 'JP' } }
//   people: actor => ({ avatar: `/people/${actor.id}.png` })          a function, given { id, name, kind }
// Keys are actor ids (the `actor` option's `id`, which a message keeps as `actor.id`) or names (a message's `by`).
// Nothing is guessed: with no picture, an avatar is the person's initials on a colour worked out from their name, the
// same every time; a model (`kind: 'model'`) gets a mark of its own.

/** How many avatar colours there are: `di-avatar-c0` … `di-avatar-c7` in editor.css. */
export const AVATAR_COLOURS = 8;

/** Initials from a name: the first letters of its first and last words ("Mara Ellison" → "ME"; "Ada" → "A"). */
export function initialsOf(name) {
  const words = String(name ?? '').trim().split(/[\s._-]+/).filter(w => /\p{L}|\p{N}/u.test(w));
  if (!words.length) return '?';
  const first = w => [...w.replace(/^[^\p{L}\p{N}]+/u, '')][0] || '';
  return (first(words[0]) + (words.length > 1 ? first(words[words.length - 1]) : '')).toUpperCase();
}

/** The colour a name gets, 0 … AVATAR_COLOURS - 1: the same name always gets the same one. */
export function colourIndex(name) {
  let h = 2166136261;
  for (const c of String(name ?? '').trim().toLowerCase()) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619) >>> 0; }
  return h % AVATAR_COLOURS;
}

/**
 * A picture's address, if it may go in an <img>: http(s), a data:image/ address, blob:, or a path on the site. Anything
 * else (javascript:, data:text/html, …) is refused: ''. The host's security policy must allow it in img-src.
 */
export function avatarURL(url) {
  const s = String(url ?? '').trim();
  if (!s) return '';
  if (/^data:/i.test(s)) return /^data:image\/(png|jpe?g|gif|webp|avif|svg\+xml)[;,]/i.test(s) ? s : '';
  if (/^(https?|blob):/i.test(s)) return s;
  // Any other scheme is refused; a path (or //host/…) is the site's own, or the same scheme as the page.
  return /^[a-z][a-z0-9+.-]*:/i.test(s) || /[\u0000-\u001f]/.test(s) ? '' : s;
}

/**
 * Who someone is, for an avatar: { name, initials, colour, avatar, kind, model }. `colour` is an index (colourIndex)
 * unless the host gave its own CSS colour (then a string). Looks the person up by actor id, then by name, in `people`
 * (an object, or a function given { id, name, kind }); what the host gives wins, and the rest is worked out.
 * @param {string | { id?, name?, kind? }} who  A name, or an actor.
 * @param {object | Function | null} [people]
 * @param {{ id?, kind? } | null} [actor]  A message's `actor`, when `who` is its name.
 */
export function personOf(who, people = null, actor = null) {
  const a = who && typeof who === 'object' ? who : { ...(actor || {}), name: who };
  const name = String(a.name ?? '').trim();
  const id = a.id != null ? String(a.id) : '';
  let given = null;
  try {
    if (typeof people === 'function') given = people({ id: id || null, name, kind: a.kind || null });
    else if (people && typeof people === 'object') {
      const own = k => k && Object.prototype.hasOwnProperty.call(people, k) ? people[k] : null;
      given = own(id) || own(name);
    }
  } catch { given = null; }
  if (!given || typeof given !== 'object') given = {};
  const shown = String(given.name ?? '').trim() || name || id || 'Someone';
  const kind = ['human', 'model', 'system'].includes(given.kind) ? given.kind : ['human', 'model', 'system'].includes(a.kind) ? a.kind : null;
  const initials = String(given.initials ?? '').trim().slice(0, 3) || initialsOf(shown);
  const colour = typeof given.colour === 'string' && given.colour.trim() ? given.colour.trim()
    : typeof given.color === 'string' && given.color.trim() ? given.color.trim() : colourIndex(shown);
  return { name: shown, initials, colour, avatar: avatarURL(given.avatar), kind, model: kind === 'model' };
}

/**
 * Who an imported comment is from, in the app's own people (Randal, round 3): Word and Google write each commenter's
 * display name, which may not be how the app knows them, and a team may sign comments left from a shared account
 * ("XY: …"). The host's rules say; nothing is guessed. `aliases` maps a name as the file writes it to a person id;
 * `prefixes` maps the start of a comment's words ("XY:") to a person id, and the prefix leaves the words. A prefix
 * wins over an alias (it says who wrote the words, not whose account it was). The person's name comes from `people`
 * (by id), else the id itself. Returns { by, text, actor } with actor { id, kind: 'human' } when a rule matched, or the
 * message as it was.
 * @param {{ by: string, text: string }} message
 * @param {{ aliases?: Record<string, string>, prefixes?: Record<string, string> } | null} rules  The `import` option's
 *   `commenters`.
 * @param {object | Function | null} [people]  The `people` option (for names).
 * @returns {{ by: string, text: string, actor?: { id: string, kind: 'human' } }}
 */
export function attributeComment(message, rules, people = null) {
  const by = String(message?.by ?? ''), text = String(message?.text ?? '');
  if (!rules || typeof rules !== 'object') return { by, text };
  let id = null, words = text;
  const prefixes = Object.keys(rules.prefixes && typeof rules.prefixes === 'object' ? rules.prefixes : {})
    .filter(p => p.trim()).sort((a, b) => b.length - a.length);   // the longest first: "XYZ:" before "XY:"
  const lead = text.replace(/^\s+/, '');
  const hit = prefixes.find(p => lead.startsWith(p.trim()));
  if (hit) { id = String(rules.prefixes[hit]); words = lead.slice(hit.trim().length).replace(/^\s+/, ''); }
  else {
    const aliases = rules.aliases && typeof rules.aliases === 'object' ? rules.aliases : {};
    const key = Object.keys(aliases).find(k => k.trim().toLowerCase() === by.trim().toLowerCase());
    if (key != null) id = String(aliases[key]);
  }
  if (!id) return { by, text };
  return { by: personOf({ id, name: '' }, people).name, text: words || text, actor: { id, kind: 'human' } };
}
