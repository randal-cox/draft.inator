// The footer's standard links: which there are, what they are called, and what is wrong with a project's settings for
// them. Pure, as pages.mjs is. Each address is the project's own: none is ever guessed. The guide says how to set them.
export const STANDARD = Object.freeze({
  whatsNew: 'What’s new', milestones: 'Milestones', pedigree: 'Pedigree', license: 'License', github: 'GitHub', cite: 'How to cite'
});
// What was standard once, and what to do about it.
const WAS = { builtWith: 'footer.builtWith is now footer.pedigree: rename it.', reportProblem: 'footer.reportProblem is no longer a standard link: take it out. GitHub is where to report a problem.' };
const GUIDE = 'See “The footer” in the kit’s reference.md.';

/** An error that carries every problem found, each a sentence, in `wrong`. */
export const footerError = wrong => Object.assign(new Error(wrong.join('\n')), { wrong });

const isText = s => typeof s === 'string' && !!s.trim();
const isAddress = s => {
  if (!isText(s) || /[\s<>"\\]/.test(s) || /^(?:\/|#)/.test(s)) return false;
  try { decodeURIComponent(s); } catch { return false; }
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) return true;
  try { return ['https:', 'http:', 'mailto:'].includes(new URL(s).protocol); } catch { return false; }
};
// One address for each place, however it is written: "a/", "@a/", and "a/index.html" are the same page.
const place = s => {
  const u = new URL(s.replace(/^@/, ''), 'https://site.invalid/');
  u.pathname = u.pathname.replace(/\/index\.html$/, '/').replace(/(.)\/$/, '$1');
  return u.href;
};

/** What the footer links to, in order ({ role, label, href }), and what is wrong with the settings, as sentences. */
export function readFooter(site) {
  const links = [], wrong = [], seen = new Map(), set = site.footer;
  if (!set || typeof set !== 'object' || Array.isArray(set)) return { links, wrong: [`The footer has no settings: name its links in footer${site.about ? ', in place of about' : ''}. ${GUIDE}`] };
  if (site.about) wrong.push(`about is no longer used: name its links in footer, and put any others in footer.more. ${GUIDE}`);
  for (const k of Object.keys(set)) if (!Object.hasOwn(STANDARD, k) && k !== 'more') wrong.push(Object.hasOwn(WAS, k) ? WAS[k] : `footer.${k} is not one of the footer's settings: ${Object.keys(STANDARD).join(', ')}, and more.`);
  const add = (name, link, show = true) => {
    const at = place(link.href);
    if (seen.has(at)) wrong.push(`${name} goes to the same place as ${seen.get(at)}: ${link.href}`); else seen.set(at, name);
    if (show) links.push(link);
  };
  // The pages the kit writes itself. Their addresses are already in the settings, so they are not asked for twice.
  const own = { pedigree: ['site/pedigree/pedigree.json', site.uses?.page], license: ['license.page', site.license?.page], cite: ['cite.page', site.cite?.page] };
  for (const [role, label] of Object.entries(STANDARD)) {
    const name = `footer.${role}`, given = set[role], [from, page] = own[role] || [];
    if (page && given !== undefined) { wrong.push(`${name} is not needed: ${label} goes to ${from}. Take it out.`); continue; }
    const href = page || given;
    if (href && typeof href === 'object') {
      if (role === 'milestones') wrong.push('footer.milestones can’t be left out: every project has a Milestones page.');
      else if (!isText(href.omit)) wrong.push(`${name} is left out with no reason: write { "omit": "why" }.`);
    } else if (!isAddress(href)) {
      wrong.push(isText(href) ? `${name} is not an address a link can use: ${href}` : `${name} is missing: ${from && site[role === 'pedigree' ? 'uses' : role] === undefined ? `fill in ${role === 'pedigree' ? from : role}, or ` : ''}give ${label} an address${role === 'milestones' ? '' : ', or { "omit": "why" }'}.`);
    } else add(page ? from : name, { role, label, href }, role !== 'cite' || !site.cite);   // the masthead has How to cite
  }
  const more = set.more ?? [];
  if (!Array.isArray(more)) wrong.push('footer.more is a list: [{ href, label }].');
  else more.forEach((l, i) => {
    const name = `The footer’s own link ${isText(l?.label) ? l.label : `number ${i + 1}, in footer.more,`}`;
    if (!isText(l?.label) || !isAddress(l?.href)) wrong.push(`${name} needs a name, in "label", and an address, in "href".`);
    else if (Object.values(STANDARD).some(s => s.toLowerCase() === l.label.trim().replace(/'/g, '’').toLowerCase())) wrong.push(`${name} is one of the standard links. Set it by its own name, and take it out of footer.more.`);
    else add(name, { label: l.label, href: l.href });
  });
  return { links, wrong };
}

/** The footer's links, or an error that says everything wrong with them. */
export function footerLinks(site) {
  const { links, wrong } = readFooter(site);
  if (wrong.length) throw footerError(wrong);
  return links;
}
