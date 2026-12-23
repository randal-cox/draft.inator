// The editorial-workflow saver against a fake GitHub that keeps branches, files, and pull requests in memory.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWorkflowSaver, workflowBranch, SaveConflict } from '../src/editor/github.js';

function fakeGitHub(files) {
  const b64 = s => Buffer.from(s, 'utf8').toString('base64');
  const state = { branches: { main: { sha: 'c0', files: { ...files } } }, pulls: [], labels: {}, calls: [], n: 0 };
  const sha = s => 'f' + Buffer.from(s).toString('hex').slice(0, 12);
  const json = (status, body) => ({ ok: status < 300, status, json: async () => body });
  const fetch = async (url, init = {}) => {
    const u = new URL(url), p = decodeURIComponent(u.pathname.replace('/repos/o/r', '')), method = init.method || 'GET';
    const body = init.body && JSON.parse(init.body);
    state.calls.push(`${method} ${p}`);
    assert.equal(init.headers.Authorization, 'Bearer T');
    let m;
    if (method === 'GET' && (m = /^\/git\/ref\/heads\/(.+)$/.exec(p))) return state.branches[m[1]] ? json(200, { object: { sha: state.branches[m[1]].sha } }) : json(404, {});
    if (method === 'POST' && p === '/git/refs') { const name = body.ref.slice(11); state.branches[name] = { sha: body.sha, files: { ...state.branches.main.files } }; return json(201, {}); }
    if (method === 'GET' && (m = /^\/contents\/(.+)$/.exec(p))) {
      const t = state.branches[u.searchParams.get('ref')]?.files[m[1]];
      return t == null ? json(404, {}) : json(200, { content: b64(t), sha: sha(t) });
    }
    if (method === 'PUT' && (m = /^\/contents\/(.+)$/.exec(p))) {
      const br = state.branches[body.branch], old = br.files[m[1]];
      if ((old == null ? undefined : sha(old)) !== body.sha) return json(409, { message: 'sha mismatch' });
      br.files[m[1]] = Buffer.from(body.content, 'base64').toString('utf8');
      br.sha = 'c' + (++state.n); br.ahead = (br.ahead || 0) + 1;
      return json(200, { commit: { sha: br.sha }, content: { sha: sha(br.files[m[1]]) } });
    }
    if (method === 'GET' && (m = /^\/compare\/([^.]+)\.\.\.(.+)$/.exec(p))) return json(200, { ahead_by: state.branches[m[2]].ahead || 0 });
    if (method === 'PATCH' && (m = /^\/git\/refs\/heads\/(.+)$/.exec(p))) { state.branches[m[1]] = { sha: body.sha, files: { ...state.branches.main.files } }; return json(200, {}); }
    if (method === 'GET' && p === '/pulls') return json(200, state.pulls.filter(pr => `o:${pr.head}` === u.searchParams.get('head') && pr.state === (u.searchParams.get('state') || 'open'))
      .map(pr => ({ ...pr, head: { ref: pr.head, sha: pr.headSha } })).reverse());
    if (method === 'POST' && p === '/pulls') { const pr = { number: 100 + state.pulls.length, html_url: 'https://github.com/o/r/pull/' + (100 + state.pulls.length), ...body, state: 'open' }; state.pulls.push(pr); return json(201, pr); }
    if (method === 'POST' && (m = /^\/issues\/(\d+)\/labels$/.exec(p))) { state.labels[m[1]] = body.labels; return json(200, []); }
    return json(500, { message: 'unexpected ' + method + ' ' + p });
  };
  return { state, fetch };
}

const PATH = 'content/essays/masks.md';
const ENTRY = { collection: 'essays', slug: 'masks', path: PATH };

test('branch names follow Sveltia', () => {
  assert.equal(workflowBranch('essays', 'masks'), 'cms/essays/masks');
  assert.equal(workflowBranch('pages', 'about/us'), 'cms/pages/about%2Fus');
});

test('first save: a branch from main, a commit, and one draft pull request labelled for Sveltia', async () => {
  const gh = fakeGitHub({ [PATH]: '---\ntitle: Masks\n---\nOld — text\n' });
  const saver = createWorkflowSaver({ token: 'T', owner: 'o', repo: 'r', fetch: gh.fetch });
  const loaded = await saver.load(ENTRY);
  assert.equal(loaded.text, '---\ntitle: Masks\n---\nOld — text\n');
  assert.equal(loaded.draft, false);
  const r = await saver.save({ ...ENTRY, text: '---\ntitle: Masks\n---\nNew — text ✓\n', sha: loaded.sha, message: 'CMS: edit essays "masks"' });
  assert.equal(r.created, true);
  assert.equal(gh.state.branches['cms/essays/masks'].files[PATH], '---\ntitle: Masks\n---\nNew — text ✓\n');
  assert.equal(gh.state.branches.main.files[PATH], '---\ntitle: Masks\n---\nOld — text\n', 'main is untouched');
  const pr = gh.state.pulls[0];
  assert.deepEqual([pr.head, pr.base, pr.draft, pr.title], ['cms/essays/masks', 'main', true, 'CMS: edit essays "masks"']);
  assert.deepEqual(gh.state.labels[pr.number], ['sveltia-cms/draft']);
  assert.ok(!gh.state.calls.some(c => /merge/.test(c)), 'it never merges');
});

test('later saves continue the open draft: same branch, same pull request', async () => {
  const gh = fakeGitHub({ [PATH]: 'v1\n' });
  const saver = createWorkflowSaver({ token: 'T', owner: 'o', repo: 'r', fetch: gh.fetch });
  let s = await saver.load(ENTRY);
  const first = await saver.save({ ...ENTRY, text: 'v2\n', sha: s.sha });
  s = await saver.load(ENTRY);
  assert.equal(s.text, 'v2\n', 'load reads the open draft, not main');
  assert.equal(s.draft, true);
  const second = await saver.save({ ...ENTRY, text: 'v3\n', sha: s.sha });
  assert.equal(second.created, false);
  assert.equal(second.pr.number, first.pr.number);
  assert.equal(gh.state.pulls.length, 1);
});

test('a conflicting save writes nothing', async () => {
  const gh = fakeGitHub({ [PATH]: 'v1\n' });
  const saver = createWorkflowSaver({ token: 'T', owner: 'o', repo: 'r', fetch: gh.fetch });
  const stale = await saver.load(ENTRY);
  const other = await saver.load(ENTRY);
  await saver.save({ ...ENTRY, text: 'theirs\n', sha: other.sha });
  await assert.rejects(saver.save({ ...ENTRY, text: 'mine\n', sha: stale.sha }), SaveConflict);
  assert.equal(gh.state.branches['cms/essays/masks'].files[PATH], 'theirs\n');
});

test('a new file can be created, and a custom label prefix is used', async () => {
  const gh = fakeGitHub({});
  const saver = createWorkflowSaver({ token: 'T', owner: 'o', repo: 'r', labelPrefix: 'decap-cms/', fetch: gh.fetch });
  const s = await saver.load(ENTRY);
  assert.equal(s.text, null);
  await saver.save({ ...ENTRY, text: 'new\n', sha: s.sha });
  assert.deepEqual(Object.values(gh.state.labels)[0], ['decap-cms/draft']);
});

test('save without a sha is refused plainly, before anything is written', async () => {
  const gh = fakeGitHub({ [PATH]: 'v1\n' });
  const saver = createWorkflowSaver({ token: 'T', owner: 'o', repo: 'r', fetch: gh.fetch });
  await assert.rejects(saver.save({ ...ENTRY, text: 'v2\n' }), /needs the file's sha/);
  assert.equal(gh.state.calls.length, 0);
});

test('each save returns the sha for the next one', async () => {
  const gh = fakeGitHub({ [PATH]: 'v1\n' });
  const saver = createWorkflowSaver({ token: 'T', owner: 'o', repo: 'r', fetch: gh.fetch });
  let { sha } = await saver.load(ENTRY);
  ({ sha } = await saver.save({ ...ENTRY, text: 'v2\n', sha }));
  ({ sha } = await saver.save({ ...ENTRY, text: 'v3\n', sha }));
  assert.equal(gh.state.branches['cms/essays/masks'].files[PATH], 'v3\n');
});

test('an entry whose last draft was merged (its branch left behind) saves again: the branch moves up to main', async () => {
  const gh = fakeGitHub({ [PATH]: 'v1' });
  const saver = createWorkflowSaver({ token: 'T', owner: 'o', repo: 'r', fetch: gh.fetch });
  let got = await saver.load(ENTRY);
  await saver.save({ ...ENTRY, text: 'v2', sha: got.sha });
  // The pull request is merged; its branch is left behind; main then changes again.
  const br = gh.state.branches['cms/essays/masks'];
  gh.state.pulls[0].state = 'closed'; br.ahead = 0;
  gh.state.branches.main.files[PATH] = 'v3';
  got = await saver.load(ENTRY);
  assert.equal(got.text, 'v3', 'no open draft: read from main');
  const r = await saver.save({ ...ENTRY, text: 'v4', sha: got.sha });
  assert.equal(gh.state.branches['cms/essays/masks'].files[PATH], 'v4');
  assert.ok(gh.state.calls.includes('PATCH /git/refs/heads/cms/essays/masks'), 'the old branch was moved up to main');
  assert.ok(r.created, 'and a new draft pull request opened');
});

test('a left-behind branch with unmerged work is never moved: the save says why and writes nothing', async () => {
  const gh = fakeGitHub({ [PATH]: 'v1' });
  const saver = createWorkflowSaver({ token: 'T', owner: 'o', repo: 'r', fetch: gh.fetch });
  const got = await saver.load(ENTRY);
  await saver.save({ ...ENTRY, text: 'v2', sha: got.sha });
  gh.state.pulls[0].state = 'closed';   // closed without merging: the branch's v2 isn't on main
  const again = await saver.load(ENTRY);
  await assert.rejects(saver.save({ ...ENTRY, text: 'v9', sha: again.sha }), /never merged/);
  assert.equal(gh.state.branches['cms/essays/masks'].files[PATH], 'v2', 'untouched');
  assert.ok(!gh.state.calls.some(c => c.startsWith('PATCH')));
});

test('after a squash merge (the branch\'s commits never reach main) the left-behind branch is reused too', async () => {
  const gh = fakeGitHub({ [PATH]: 'v1' });
  const saver = createWorkflowSaver({ token: 'T', owner: 'o', repo: 'r', fetch: gh.fetch });
  let got = await saver.load(ENTRY);
  await saver.save({ ...ENTRY, text: 'v2', sha: got.sha });
  const br = gh.state.branches['cms/essays/masks'];
  // Squash-merged: main gets one new commit with v2; the branch still has its own commit, so it's 'ahead'.
  Object.assign(gh.state.pulls[0], { state: 'closed', merged_at: '2026-12-23T10:00:00Z', headSha: br.sha });
  gh.state.branches.main.files[PATH] = 'v2';
  got = await saver.load(ENTRY);
  await saver.save({ ...ENTRY, text: 'v3', sha: got.sha });
  assert.equal(gh.state.branches['cms/essays/masks'].files[PATH], 'v3');
  assert.ok(gh.state.calls.includes('PATCH /git/refs/heads/cms/essays/masks'));
});

test('a squash-merged branch that gained commits afterwards is unmerged work: left alone', async () => {
  const gh = fakeGitHub({ [PATH]: 'v1' });
  const saver = createWorkflowSaver({ token: 'T', owner: 'o', repo: 'r', fetch: gh.fetch });
  const got = await saver.load(ENTRY);
  await saver.save({ ...ENTRY, text: 'v2', sha: got.sha });
  const br = gh.state.branches['cms/essays/masks'];
  Object.assign(gh.state.pulls[0], { state: 'closed', merged_at: '2026-12-23T10:00:00Z', headSha: 'an-older-commit' });
  gh.state.branches.main.files[PATH] = 'v2';
  const again = await saver.load(ENTRY);
  await assert.rejects(saver.save({ ...ENTRY, text: 'v9', sha: again.sha }), /never merged/);
  assert.equal(br.files[PATH], 'v2');
});
