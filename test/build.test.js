// The published build (tools/build.js): every file the page loads carries a
// stamp of its contents, and the page checks it's the latest version.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, existsSync, rmSync, cpSync, mkdirSync, writeFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join, resolve, parse } from 'node:path';
import { outputRefusal, MARKER } from '../tools/build-guard.js';
import vm from 'node:vm';

// Every temporary directory made here is removed when the file's process
// exits, by one listener (one each would pass Node's limit of ten, with a warning).
const temporary = [];
process.on('exit', () => { for (const d of temporary) rmSync(d, { recursive: true, force: true }); });
const tempDir = prefix => { const d = mkdtempSync(join(tmpdir(), prefix)); temporary.push(d); return d; };

const out = tempDir('backgammon-build-');
execFileSync(process.execPath, ['tools/build.js', '--out', out, '--no-zip'], { stdio: 'pipe' });
const read = f => readFileSync(join(out, f));
const text = f => read(f).toString('utf8');
const stamp = f => createHash('sha256').update(read(f)).digest('hex').slice(0, 10);

test('build: the page and its code are stamped with their contents', () => {
  const html = text('index.html');
  assert.ok(html.includes(`app.js?v=${stamp('app.js')}`), 'app.js');
  assert.ok(html.includes(`style.css?v=${stamp('style.css')}`), 'style.css');
  const app = text('app.js');
  assert.ok(app.includes(`engine-worker.js?v=${stamp('engine-worker.js')}`), 'engine worker');
  assert.ok(app.includes(`weights/nets.bin.gz?v=${stamp('weights/nets.bin.gz')}`), 'the nets');
  assert.ok(app.includes(`weights/bearoff.bin.gz?v=${stamp('weights/bearoff.bin.gz')}`), 'the bearoff table');
  assert.ok(!app.includes('import.meta'), 'no module-only syntax left in the page script');
});

test('build: the page knows its version and checks for a newer one', () => {
  const html = text('index.html');
  const v = JSON.parse(text('version.json')).version;
  assert.match(v, /^[0-9a-f]{10}$/);
  assert.ok(html.includes(`<meta name="app-version" content="${v}">`));
  assert.ok(html.includes("fetch('version.json', { cache: 'no-store' })"));
  assert.ok(!html.includes('src/app.js'), 'no unbuilt module script');
});

test('build: everything the page needs is there, and no zip when asked not to', () => {
  for (const f of ['social.png', 'icon-32.png', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png', 'LICENSE', 'THIRD_PARTY_NOTICES.txt', 'weights/nets.bin.gz', 'weights/bearoff.bin.gz']) assert.ok(existsSync(join(out, f)), f);
  // The notices for GNU Backgammon's weights and ported code go wherever they go: as they are, and linked from the page.
  assert.deepEqual(read('THIRD_PARTY_NOTICES.txt'), readFileSync('THIRD_PARTY_NOTICES.txt'));
  assert.ok(text('index.html').includes('href="THIRD_PARTY_NOTICES.txt"'), 'the footer links the notices');
  assert.ok(!existsSync(join(out, 'backgammonics.zip')));
  // the speed bench is a development page
  assert.ok(!existsSync(join(out, 'bench.html')), 'bench.html is not published');
  assert.ok(existsSync('bench.html'), 'bench.html is at the repo root, where the dev server serves it');
  assert.ok(!existsSync(join(out, 'board-demo.html')), 'board-demo.html is not published');
  assert.ok(existsSync('board-demo.html'), 'board-demo.html is at the repo root');
});

// The built page's start-up script, run with a fake network, clock and page.
const loader = (() => {
  const html = text('index.html');
  const at = html.indexOf('<script>\n(function () {');
  return html.slice(at + '<script>'.length, html.indexOf('</script>', at));
})();
const VERSION = JSON.parse(text('version.json')).version;
const flush = () => new Promise(r => setImmediate(r));
function boot(fetchImpl, stored = null) {
  const started = [], timers = [];
  let reloads = 0, saved = stored;
  vm.runInNewContext(loader, {
    fetch: fetchImpl,
    document: { readyState: 'complete', createElement: () => ({}), head: { appendChild: s => started.push(s.src) }, addEventListener: (e, f) => f() },
    sessionStorage: { getItem: () => saved, setItem: (k, v) => { saved = v; } },
    location: { reload: () => { reloads++; } },
    setTimeout: f => { timers.push(f); return timers.length; },
    clearTimeout: id => { timers[id - 1] = null; },
  });
  return { started, reloads: () => reloads, expire: () => timers.forEach(f => f && f()) };
}
const answer = version => () => Promise.resolve({ json: () => Promise.resolve({ version }) });
const never = () => new Promise(() => {});

test('build: the page starts once when the version check answers, fails, or never finishes', async () => {
  const ok = boot(answer(VERSION)); await flush();
  assert.equal(ok.started.length, 1, 'latest version');
  assert.match(ok.started[0], /^app\.js\?v=/);
  const failed = boot(() => Promise.reject(new Error('offline'))); await flush();
  assert.equal(failed.started.length, 1, 'request failed');
  const stalled = boot(never); await flush();
  assert.equal(stalled.started.length, 0, 'waits a little first');
  stalled.expire(); await flush();
  assert.equal(stalled.started.length, 1, 'no answer: starts after the deadline');
  const body = boot(() => Promise.resolve({ json: never })); await flush();
  body.expire(); await flush();
  assert.equal(body.started.length, 1, 'answer without a body: starts after the deadline');
});

test('build: an older page reloads once; a late answer after starting changes nothing', async () => {
  const stale = boot(answer('0123456789')); await flush();
  assert.equal(stale.reloads(), 1);
  assert.equal(stale.started.length, 0);
  const again = boot(answer('0123456789'), '0123456789'); await flush();
  assert.equal(again.reloads(), 0, 'already reloaded for that version: start instead');
  assert.equal(again.started.length, 1);
  let arrive;
  const late = boot(() => new Promise(r => { arrive = r; })); await flush();
  late.expire(); await flush();
  arrive({ json: () => Promise.resolve({ version: '0123456789' }) }); await flush();
  assert.equal(late.started.length, 1, 'started once');
  assert.equal(late.reloads(), 0, 'no reload once the game is running');
});

// ------------------------------------------------------------------ the output directory
//
// The build clears its output directory, so it must never be pointed at
// anything else. The refusals are tried on a copy of the repository in a
// temporary directory (the build takes its root from where its script is):
// a guard that failed would delete the copy, not the work.
const ROOT_FILES = ['package.json', 'index.html', 'style.css', 'social.png', 'icon-32.png', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png', 'LICENSE', 'THIRD_PARTY_NOTICES.txt'];
function copyOfRepo() {
  const base = tempDir('backgammon-copy-');
  const repo = join(base, 'parent', 'repo');
  mkdirSync(repo, { recursive: true });
  writeFileSync(join(base, 'parent', 'keep.txt'), 'not the build\'s');
  for (const f of [...ROOT_FILES, 'src', 'weights']) cpSync(f, join(repo, f), { recursive: true });
  mkdirSync(join(repo, 'tools'));
  for (const f of ['build.js', 'build-guard.js']) if (existsSync(join('tools', f))) cpSync(join('tools', f), join(repo, 'tools', f));
  for (const d of ['test', 'docs', '.git', 'local']) { mkdirSync(join(repo, d)); writeFileSync(join(repo, d, 'keep.txt'), 'not the build\'s'); }
  const build = (...args) => spawnSync(process.execPath, ['tools/build.js', ...args, '--no-zip'], { cwd: repo, encoding: 'utf8' });
  return { base, repo, build };
}
const scratch = () => tempDir('backgammon-out-');

test('build: refuses to clear the repository, anything above it, or a directory it reads from', () => {
  const { base, repo, build } = copyOfRepo();
  const intact = what => {
    assert.ok(existsSync(join(base, 'parent', 'keep.txt')), `${what}: the parent directory`);
    for (const f of ROOT_FILES) assert.ok(existsSync(join(repo, f)), `${what}: ${f}`);
    for (const f of ['src/app.js', 'src/engine/engine.js', 'tools/build.js', 'weights/nets.bin.gz', 'test/keep.txt', 'docs/keep.txt', '.git/keep.txt', 'local/keep.txt']) assert.ok(existsSync(join(repo, f)), `${what}: ${f}`);
  };
  for (const out of ['.', '..', join('..', '..'), 'src', join('src', 'engine'), join('src', 'new'), 'tools', 'test', 'weights', 'docs', '.git', join('.git', 'out'), 'local', parse(repo).root]) {
    const r = build('--out', out);
    assert.notEqual(r.status, 0, `--out ${out} was not refused`);
    assert.match(r.stderr, /^Not building into /m, `--out ${out}: a plain message`);
    assert.ok(!/\n\s+at /.test(r.stderr), `--out ${out}: no stack trace`);
    intact(`--out ${out}`);
    assert.ok(!existsSync(join(repo, out, 'version.json')), `--out ${out}: nothing was written`);
  }
});

test('build: a directory that holds something else is refused; an empty one, or one this build made, is used', () => {
  const { repo, build } = copyOfRepo();
  const other = scratch();
  writeFileSync(join(other, 'thesis.txt'), 'years of work');
  const r = build('--out', other);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /^Not building into /m);
  assert.deepEqual(readdirSync(other), ['thesis.txt']);
  // a file is not a directory
  assert.notEqual(build('--out', join(other, 'thesis.txt')).status, 0);
  assert.equal(readFileSync(join(other, 'thesis.txt'), 'utf8'), 'years of work');

  const empty = scratch();
  assert.equal(build('--out', empty).status, 0, 'an empty directory');
  assert.ok(existsSync(join(empty, 'index.html')));
  assert.ok(existsSync(join(empty, MARKER)), 'the build marks its output');
  // marked: built into again, and what an earlier build left is cleared
  writeFileSync(join(empty, 'old-file.js'), 'from an earlier build');
  assert.equal(build('--out', empty).status, 0, 'a directory with the marker');
  assert.ok(!existsSync(join(empty, 'old-file.js')));
  assert.ok(existsSync(join(empty, 'index.html')) && existsSync(join(empty, MARKER)));
  // one that isn't there yet is made
  const fresh = join(scratch(), 'site', 'v1');
  assert.equal(build('--out', fresh).status, 0, 'a new directory');
  assert.ok(existsSync(join(fresh, 'index.html')));
  // dist/ under the repository is the build's own, marker or not
  mkdirSync(join(repo, 'dist'));
  writeFileSync(join(repo, 'dist', 'app.js'), 'an old build, from before the marker');
  const d = build();
  assert.equal(d.status, 0, d.stderr);
  assert.notEqual(readFileSync(join(repo, 'dist', 'app.js'), 'utf8'), 'an old build, from before the marker');
  assert.ok(existsSync(join(repo, 'dist', MARKER)));
});

// The names in a ZIP file, from its central directory.
function zipNames(buf) {
  const names = [];
  for (let at = buf.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02])); at >= 0 && buf.readUInt32LE(at) === 0x02014b50;) {
    const n = buf.readUInt16LE(at + 28), extra = buf.readUInt16LE(at + 30), comment = buf.readUInt16LE(at + 32);
    names.push(buf.toString('utf8', at + 46, at + 46 + n));
    at += 46 + n + extra + comment;
  }
  return names;
}

test('build: the ZIP holds the whole site, the licence and the notices included', () => {
  const { repo } = copyOfRepo();
  const r = spawnSync(process.execPath, ['tools/build.js'], { cwd: repo, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const names = zipNames(readFileSync(join(repo, 'dist', 'backgammonics.zip')));
  for (const f of ['index.html', 'app.js', 'engine-worker.js', 'style.css', 'version.json', 'LICENSE', 'THIRD_PARTY_NOTICES.txt', 'weights/nets.bin.gz', 'weights/bearoff.bin.gz']) assert.ok(names.includes(f), `${f} is in the ZIP`);
  assert.ok(!names.includes(MARKER), 'the build\'s marker is not part of the game');
  assert.ok(existsSync(join(repo, 'dist', 'THIRD_PARTY_NOTICES.txt')));
});

test('build: a build that fails leaves the last one as it was', () => {
  const { repo, build } = copyOfRepo();
  const out = scratch();
  assert.equal(build('--out', out).status, 0);
  const before = readdirSync(out, { recursive: true }).sort();
  const page = readFileSync(join(out, 'index.html'), 'utf8');
  // a form of import the build does not know (in the copy's source, not the repository's)
  writeFileSync(join(repo, 'src', 'name.js'), "import * as x from './dice.js';\n" + readFileSync(join(repo, 'src', 'name.js'), 'utf8'));
  const r = build('--out', out);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /unsupported import form/);
  assert.deepEqual(readdirSync(out, { recursive: true }).sort(), before);
  assert.equal(readFileSync(join(out, 'index.html'), 'utf8'), page);
});

test('build guard: what it says about a directory', () => {
  const root = resolve('.');
  const refused = out => assert.equal(typeof outputRefusal(root, resolve(out)), 'string', out);
  for (const out of ['.', '..', '../..', parse(root).root, 'src', 'src/engine', 'tools', 'test', 'test/fixtures', 'weights', 'docs', '.git', '.git/objects', 'local', 'local/out']) refused(out);
  assert.equal(outputRefusal(root, resolve('dist')), null, 'dist/ is the build\'s own');
  assert.equal(outputRefusal(root, join(scratch(), 'not-there-yet')), null);
  assert.equal(outputRefusal(root, scratch()), null, 'empty');
  const held = scratch();
  writeFileSync(join(held, 'x'), '');
  refused(held);
  writeFileSync(join(held, MARKER), '');
  assert.equal(outputRefusal(root, held), null, 'marked');
});
