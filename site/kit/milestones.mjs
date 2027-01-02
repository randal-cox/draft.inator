// A Milestones page from a list, and what is wrong with the list, as sentences. The list is the inator projects' own
// format, inator.product-history.v1, so one file serves a project's app and its website. Pure, as pages.mjs is.
import { esc } from './pages.mjs';

export const SCHEMA = 'inator.product-history.v1';
/** The four kinds, in the order the page has them: [status, heading, what it means]. */
export const STATUSES = [['active', 'Now', 'being worked on'], ['next', 'Next', 'after that'], ['later', 'Later', 'some day'], ['released', 'Released', 'people can use it']];
const STATES = { complete: 'Done', active: 'Under way', planned: 'Planned' };
// What the format has room for. Anything else is kept in the file, and said, since another reader of the list would refuse it.
const FIELDS = { list: ['schema', 'product', 'updatedAt', 'milestones'], milestone: ['id', 'title', 'summary', 'status', 'targetVersion', 'release', 'deliverables'], release: ['version', 'date', 'title'], part: ['id', 'label', 'state'] };
const extra = (o, kind) => Object.keys(o && typeof o === 'object' ? o : {}).filter(k => !FIELDS[kind].includes(k)).map(k => `"${k}"`).join(', ');
const isText = s => typeof s === 'string' && !!s.trim();
const isDate = s => /^\d{4}-\d\d-\d\d$/.test(s || '') && !Number.isNaN(Date.parse(s)) && new Date(s + 'T00:00:00Z').toISOString().slice(0, 10) === s;
const version = m => m.release?.version || m.targetVersion || '';

export const emptyMilestones = (product, updatedAt) => ({ schema: SCHEMA, product, updatedAt, milestones: [] });

/** What is wrong with a list, as sentences (none: nothing). */
export function checkMilestones(list) {
  if (!Array.isArray(list?.milestones)) return ['The milestones can’t be read: the file has no list named "milestones".'];
  if (!list.milestones.length) return ['The milestones: there are none yet. Add what you are working on now.'];
  const wrong = [], ids = new Set(), odd = (name, o, kind) => { const x = extra(o, kind); if (x) wrong.push(`${name} has ${x}, which the format has no place for. Take it out, or check its spelling.`); };
  if (list.schema !== SCHEMA) wrong.push(`The milestones need "schema": "${SCHEMA}" at the top of the file${isText(list.schema) ? `. It says ${list.schema}, which this kit can’t read` : ''}.`);
  if (!isText(list.product)) wrong.push('The milestones need the project’s name, in "product".');
  if (!isDate(list.updatedAt)) wrong.push('The milestones need the day they last changed, in "updatedAt", as 2027-01-31.');
  odd('The list of milestones', list, 'list');
  for (const [i, m] of list.milestones.entries()) {
    const name = `The milestone ${isText(m?.title) ? m.title : `number ${i + 1}`}`, needs = (ok, what) => { if (!ok) wrong.push(`${name} needs ${what}.`); };
    needs(isText(m?.title), 'a name, in "title"');
    needs(isText(m?.summary), 'a sentence that says what it gives people, in "summary"');
    needs(isText(m?.id), 'an "id" of its own');
    if (ids.has(m?.id)) wrong.push(`${name} has the same "id" as another.`);
    ids.add(m?.id);
    if (!STATUSES.some(([s]) => s === m?.status)) needs(false, 'a "status": active, next, later, or released');
    if (m?.status === 'released') { needs(isText(m.release?.version), 'the version it came out in, in "release"'); needs(isDate(m.release?.date), 'the date it came out, in "release"'); }
    else if (m?.release) wrong.push(`${name} has a release, and isn’t marked released.`);
    odd(name, m, 'milestone');
    odd(name, m?.release, 'release');
    if (!Array.isArray(m?.deliverables)) { needs(false, 'a list of what is in it, in "deliverables". It can be empty: []'); continue; }
    for (const d of m.deliverables) {
      if (typeof d !== 'string') odd(name, d, 'part');
      if (!isText(typeof d === 'string' ? d : d?.label)) { needs(false, 'words for each thing in its list'); break; }
      if (d.state && !Object.hasOwn(STATES, d.state)) wrong.push(`${name} has something marked ${d.state}. The marks are complete, active, and planned.`);
    }
  }
  return wrong;
}

const parts = m => version(m).split('.').map(n => Number.parseInt(n, 10) || 0);
/** One kind's milestones: the nearest version first, and for what is out, the newest. */
export function inOrder(list, status) {
  const way = status === 'released' ? -1 : 1;
  return list.milestones.map((m, i) => [m, i]).filter(([m]) => m.status === status).sort(([a, i], [b, j]) => { const x = parts(a), y = parts(b); for (let k = 0; k < Math.max(x.length, y.length); k++) if ((x[k] || 0) !== (y[k] || 0)) return way * ((x[k] || 0) - (y[k] || 0)); return way * (i - j); }).map(([m]) => m);
}
const day = s => new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(s + 'T00:00:00Z'));

/** The page's words. */
export function milestonesBody(list, title = 'Milestones') {
  const thing = (d, kind) => { const it = typeof d === 'string' ? { label: d } : d, usual = kind === 'released' ? 'complete' : 'planned', state = it.state || usual; return `          <li class="${esc(state)}">${esc(it.label)}${STATES[state] && (kind === 'active' || state !== usual) ? ` <small>${STATES[state]}</small>` : ''}</li>`; };
  const one = m => `      <li>
        <h3>${version(m) ? `<span>${esc(version(m))}</span> ` : ''}${esc(m.title)}</h3>
${m.release && isDate(m.release.date) ? `        <p class="small"><time datetime="${m.release.date}">${day(m.release.date)}</time></p>\n` : ''}        <p>${esc(m.summary)}</p>${m.deliverables?.length ? `
        <ul>
${m.deliverables.map(d => thing(d, m.status)).join('\n')}
        </ul>` : ''}
      </li>`;
  return `<article class="wrap top narrow">
    <h1>${esc(title)}</h1>
${STATUSES.map(([s, heading]) => [s, heading, inOrder(list, s)]).filter(([, , ms]) => ms.length).map(([s, heading, ms]) => `    <h2 id="${s}">${heading}</h2>
    <ol class="miles ${s}">
${ms.map(one).join('\n')}
    </ol>`).join('\n') || '    <p>There is nothing here yet.</p>'}
    </article>`;
}
