// bin/serve and scripts/serve.js when the port is busy: an older server for the same folder gives way, another
// program's port is left alone, and the branch is never left switched. Each test makes its own small repository.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const skip = process.platform === 'win32' ? 'needs bash' : false;
const env = { ...process.env, NO_OPEN: '1', PORT: '', DRAFT_VERBOSE: '', DRAFT_SERVE_COPY: '', DRAFT_ROOT: '', GIT_CONFIG_GLOBAL: '/dev/null' };

function repository(t) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'draft-serve-'))), repo = path.join(dir, 'work');
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const git = (...a) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.org', ...a], { cwd: repo, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  for (const f of ['bin/serve', 'bin/setup', 'scripts/serve.js']) { fs.mkdirSync(path.dirname(path.join(repo, f)), { recursive: true }); fs.copyFileSync(path.join(here, f), path.join(repo, f)); }
  fs.writeFileSync(path.join(repo, 'package.json'), '{ "type": "module" }\n');
  fs.mkdirSync(path.join(repo, 'demo')); fs.writeFileSync(path.join(repo, 'demo/index.html'), 'main');
  git('init', '-q', '-b', 'main'); git('add', '.'); git('commit', '-qm', 'main');
  git('switch', '-qc', 'other'); fs.writeFileSync(path.join(repo, 'demo/index.html'), 'other'); git('commit', '-qam', 'other'); git('switch', '-q', 'main');
  execFileSync('git', ['init', '-q', '--bare', path.join(dir, 'origin.git')], { env });
  git('remote', 'add', 'origin', path.join(dir, 'origin.git')); git('push', '-q', 'origin', 'main', 'other');
  return { repo, branch: () => git('branch', '--show-current') };
}
// Run a command until it says its address (or ends).
function run(t, cwd, cmd, args, extra = {}) {
  const p = spawn(cmd, args, { cwd, env: { ...env, ...extra } });
  let out = '';
  const ended = new Promise(done => p.on('close', code => done(code)));
  const url = new Promise(done => {
    const more = d => { out += d; const m = /http:\/\/localhost:(\d+)\S*/.exec(out); if (m) done(Number(m[1])); };
    p.stdout.on('data', more); p.stderr.on('data', more); ended.then(() => done(0));
  });
  t.after(async () => { p.kill('SIGTERM'); await ended; });
  return { p, ended, url, get out() { return out; } };
}
const body = port => fetch(`http://localhost:${port}/demo/`).then(r => r.text());
async function stranger(t) {   // another program on a port
  const s = http.createServer((q, r) => r.end('not yours'));
  await new Promise(done => s.listen(0, '127.0.0.1', done));
  t.after(() => s.close());
  return s.address().port;
}

test('bin/serve again in the same folder: the older one stops, goes back to its branch, and the new one takes its port', { skip }, async t => {
  const { repo, branch } = repository(t), old = run(t, repo, 'bash', ['bin/serve', 'other']);
  const port = await old.url;
  assert.ok(port, old.out);
  assert.equal(await body(port), 'other');
  const next = run(t, repo, 'bash', ['bin/serve', 'main']);
  assert.equal(await next.url, port, next.out);
  assert.equal(await old.ended, 0);
  assert.match(old.out, /Stopped: a newer one for this folder took its place\./);
  assert.equal(await body(port), 'main');
  assert.equal(branch(), 'main');
});

test('bin/serve with PORT held by another program: it says so, switches nothing, and leaves that program running', { skip }, async t => {
  const { repo, branch } = repository(t), port = await stranger(t);
  const s = run(t, repo, 'bash', ['bin/serve', 'other'], { PORT: String(port) });
  assert.equal(await s.ended, 1);
  assert.match(s.out, new RegExp(`Another program is using port ${port}\\.`));
  assert.equal(branch(), 'main');
  assert.equal(await body(port), 'not yours');
});

test('a server that ends by itself still leaves the starting branch checked out', { skip }, async t => {
  const { repo, branch } = repository(t);
  // Its own serve.js fails after the port was chosen, as when another program takes the port in between.
  const file = path.join(repo, 'scripts/serve.js');
  fs.writeFileSync(file, "if (process.argv.includes('--pick')) console.log(4321); else process.exit(1);\n");
  execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.org', 'commit', '-qam', 'fails'], { cwd: repo, env });
  const s = run(t, repo, 'bash', ['bin/serve', 'other']);
  assert.equal(await s.ended, 1);
  assert.equal(branch(), 'main');
});

test('no port named: another folder’s server and other programs are passed over', async t => {
  const a = repository(t), b = repository(t);
  const one = run(t, a.repo, process.execPath, ['scripts/serve.js']), first = await one.url;
  const two = run(t, b.repo, process.execPath, ['scripts/serve.js']), second = await two.url;
  assert.ok(first && second > first, one.out + two.out);
  assert.match(two.out, /Another program is using port 4321, so this is on \d+\./);
  assert.equal(await body(first), 'main');
});

test('only a request with the header, to this computer by name, can stop a server', async t => {
  const { repo } = repository(t), s = run(t, repo, process.execPath, ['scripts/serve.js']), port = await s.url;
  const send = headers => new Promise((done, fail) => http.request({ host: '127.0.0.1', port, path: '/__draft-serve', method: 'POST', headers }, r => { r.resume(); r.on('end', () => done(r.statusCode)); }).on('error', fail).end());
  await send({}); await send({ host: 'example.org', 'x-draft-serve': 'stop' });
  assert.equal(await body(port), 'main');
  await send({ 'x-draft-serve': 'stop' });
  assert.equal(await s.ended, 0);
});

test('an address with a slash too many goes to the right page, on this server, with its query as it was', async t => {
  const { repo } = repository(t), s = run(t, repo, process.execPath, ['scripts/serve.js'], { DRAFT_PAGE: '//demo//' }), port = await s.url;
  assert.match(s.out, new RegExp(`:${port}/demo/ `));
  const to = p => new Promise(done => http.get({ host: '127.0.0.1', port, path: p }, r => { r.resume(); done([r.statusCode, r.headers.location]); }));
  assert.deepEqual(await to('//demo/?sample=a//b'), [302, '/demo/?sample=a//b']);
  assert.deepEqual(await to('/demo///index.html/'), [302, '/demo/index.html']);
  assert.deepEqual(await to('/\\example.org//demo'), [302, '/example.org/demo'], 'never to another site');
  assert.deepEqual(await to('/demo/?next=//x'), [200, undefined]);
});

test('text to paste, in what to look for, is on a line of its own and never wrapped; short code is never broken', { skip }, () => {
  const sh = fs.readFileSync(path.join(here, 'bin/serve'), 'utf8'), fn = /^pr_notes\(\) \{[\s\S]*?^\}$/m.exec(sh)[0];
  const paste = '{access audience:reviewer}this is reviewer text{access audience:bob}some *stuff* for bob_x_y{access end}';
  const body = `## Try it\n\n1. In the text, type Randal's example: \`${paste}\`. Then look for **four** chips, and press \`{access end}\` (or \`{access audience:reviewer}\`), as many times as it takes to see \`a b\`.\n2. \`${paste}\`\n\n## Next\n`;
  const r = spawnSync('bash', ['-c', `${fn}\ncols=60; pr_notes 7`], { input: JSON.stringify({ body }), encoding: 'utf8' });
  const lines = r.stdout.split('\n');
  assert.deepEqual(lines.filter(l => l.includes('reviewer text')), [paste, paste], r.stdout + r.stderr);
  assert.match(lines[1], /^ {2}1\. In the text, type Randal's example:$/);
  assert.match(lines[3], /^ {5}Then look for four chips/);
  assert.ok(lines.some(l => l.includes('{access end}') && !l.includes('reviewer text')));
  assert.ok(lines.some(l => l.includes('{access audience:reviewer}),')), r.stdout);
  assert.ok(lines.filter(l => l !== paste).every(l => l.length <= 60), r.stdout);
  assert.doesNotMatch(r.stdout.replace(/\x1b\[\d*m/g, ''), /[\x00-\x09\x0b-\x1f]/, 'nothing hidden is left in');
});

test('a branch with a website: its front page at /, and its documents as pages; a branch without one opens the demos', { skip }, async t => {
  const { repo } = repository(t), get = (port, u) => fetch(`http://localhost:${port}${u}`, { redirect: 'manual' });
  const before = await run(t, repo, process.execPath, ['scripts/serve.js', '0']).url;
  assert.equal((await get(before, '/')).headers.get('location'), '/demo/');
  fs.mkdirSync(path.join(repo, 'docs')); fs.writeFileSync(path.join(repo, 'docs/README.md'), '# Docs\n'); fs.writeFileSync(path.join(repo, 'docs/a.md'), '# A\n');
  assert.equal((await get(before, '/docs/a.html')).status, 404);
  fs.writeFileSync(path.join(repo, 'index.html'), 'front');
  fs.writeFileSync(path.join(repo, 'scripts/site-page.js'), "import fs from 'node:fs';\nexport const docPage = (root, file) => 'page of ' + fs.readFileSync(file, 'utf8');\n");
  assert.equal(await (await get(before, '/')).text(), 'front');
  assert.equal(await (await get(before, '/docs/')).text(), 'page of # Docs\n');
  assert.equal(await (await get(before, '/docs/a.html')).text(), 'page of # A\n');
  assert.equal((await get(before, '/docs/missing.html')).status, 404);
});
