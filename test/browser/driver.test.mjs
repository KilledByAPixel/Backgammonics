import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findChrome, launch, waitFor, ending, pidAlive, CONTEXT_MS, EXIT_GRACE_MS } from './chrome.mjs';
import { serve } from './server.mjs';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const profiles = () => fs.readdirSync(os.tmpdir()).filter(f => f.startsWith('gammon-chrome-'));
const profilesBefore = new Set(profiles());
const message = p => p.then(() => 'it resolved', e => e.message);

// The runner in a child process. NODE_TEST_CONTEXT (set by node --test for
// this file) is taken out so the runner's own node --test acts as a top-level one.
const runner = (args, env = {}) => {
  const e = { ...process.env, ...env };
  delete e.NODE_TEST_CONTEXT;
  return spawnSync(process.execPath, ['test/browser/run.mjs', ...args], { cwd: root, encoding: 'utf8', timeout: 60000, env: e });
};

test('findChrome: the CHROME variable wins, then the usual places, else null', () => {
  const none = () => false;
  assert.equal(findChrome({ env: { CHROME: 'X:/my/chrome.exe' }, exists: p => p === 'X:/my/chrome.exe', platform: 'win32' }), 'X:/my/chrome.exe');
  assert.equal(findChrome({ env: { CHROME: 'X:/gone.exe' }, exists: none, platform: 'win32' }), null, 'a CHROME that does not exist is not used');
  const win = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
  assert.equal(findChrome({ env: {}, exists: p => p === win, platform: 'win32' }), win);
  assert.equal(findChrome({ env: {}, exists: p => p === '/usr/bin/google-chrome', platform: 'linux' }), '/usr/bin/google-chrome');
  assert.equal(findChrome({ env: {}, exists: none, platform: 'darwin' }), null);
});

test('waitFor gives up with what it was waiting for and the context', async () => {
  await assert.rejects(waitFor(() => false, 'the moon', { ms: 150, context: () => 'state: x' }), /timed out waiting for the moon[\s\S]*state: x/);
  assert.equal(await waitFor(() => 7, 'seven', { ms: 150 }), 7);
});

test('waitFor: a try that never settles is cut off at the deadline', async () => {
  const t0 = Date.now();
  await assert.rejects(waitFor(() => new Promise(() => {}), 'a hung try', { ms: 200 }), /^Error: timed out waiting for a hung try$/);
  assert.ok(Date.now() - t0 < 1000, `gave up after ${Date.now() - t0} ms`);
});

test('waitFor: a try that always throws gives up with the last error', async () => {
  let n = 0;
  await assert.rejects(waitFor(() => { throw new Error('boom ' + ++n); }, 'a broken try', { ms: 250 }),
    e => { assert.match(e.message, new RegExp(`^timed out waiting for a broken try \\(the last try threw: boom ${n}\\)$`)); return true; });
  assert.ok(n >= 2, `tried ${n} times`);
});

test('waitFor: a context that throws or hangs is reported, and does not hold the wait', async () => {
  await assert.rejects(waitFor(() => false, 'x', { ms: 100, context: async () => { throw new Error('no state'); } }),
    /^Error: timed out waiting for x\ncontext: unavailable \(no state\)$/);
  const t0 = Date.now();
  await assert.rejects(waitFor(() => false, 'y', { ms: 100, context: () => new Promise(() => {}) }),
    new RegExp(`^Error: timed out waiting for y\\ncontext: unavailable \\(timed out after ${CONTEXT_MS}ms\\)$`));
  assert.ok(Date.now() - t0 < CONTEXT_MS + 1500, `gave up after ${Date.now() - t0} ms`);
});

test('waitFor: every wait has a deadline', async () => {
  for (const ms of [Infinity, NaN]) await assert.rejects(waitFor(() => false, 'forever', { ms }), /waitFor\(forever\): ms must be a finite number/);
});

// The death reason without a Chrome, in a fixed order. `fake` fails calls as
// cdp.mjs does: with the FIRST reason it is given, for good.
function fakeCdp() {
  let dead = null;
  const pending = new Set();
  return {
    fail(e) { if (!dead) dead = e; for (const rej of pending) rej(dead); pending.clear(); },
    call: () => new Promise((res, rej) => (dead ? rej(dead) : pending.add(rej))),
  };
}
const CRASH = 'the page renderer crashed (Inspector.targetCrashed)';

test('ending: the renderer crashes before Chrome exits; calls then and later name the exit', async () => {
  let exitSeen;
  const seen = new Promise(r => { exitSeen = r; });
  const end = ending({ settle: () => seen });
  const fake = fakeCdp();
  end.attach(fake);
  const inFlight = message(fake.call().catch(end.why));
  end.die(CRASH);   // the fake now fails every call with the crash, for good
  end.exit('Chrome exited (code 1)');
  exitSeen();
  assert.equal(await inFlight, `Chrome exited (code 1), after: ${CRASH}`, 'the call in flight');
  assert.equal(await message(fake.call().catch(end.why)), `Chrome exited (code 1), after: ${CRASH}`, 'a later call');
  assert.equal(end.reason(), `Chrome exited (code 1), after: ${CRASH}`);
});

test('ending: the socket closes before Chrome exits; the call names the exit', async () => {
  let exitSeen;
  const seen = new Promise(r => { exitSeen = r; });
  const end = ending({ settle: () => seen });
  const fake = fakeCdp();
  end.attach(fake);
  const inFlight = message(fake.call().catch(end.why));
  fake.fail(new Error('cdp: connection closed'));   // as cdp.mjs's ws.onclose does
  end.exit('Chrome exited (code 1)');
  exitSeen();
  assert.equal(await inFlight, 'Chrome exited (code 1)');
  assert.equal(await message(fake.call().catch(end.why)), 'Chrome exited (code 1)');
});

test('ending: a crash with no exit keeps its reason; other errors pass through untouched', async () => {
  const end = ending();   // settle: the exit never comes
  const fake = fakeCdp();
  end.attach(fake);
  end.die(CRASH);
  end.die('DevTools detached from the page: target_closed');   // the first reason stands
  assert.equal(await message(fake.call().catch(end.why)), CRASH);
  for (const m of ['page: ReferenceError: x is not defined', 'cdp: Runtime.evaluate timed out after 300ms', 'Runtime.evaluate: Cannot find context']) {
    assert.equal(await message(end.why(new Error(m))), m);
  }
});

test('ending: once it is going, the exit is waited for up to EXIT_GRACE_MS (30 s); it may come long after the crash', async () => {
  assert.equal(EXIT_GRACE_MS, 30000);
  let exitSeen;
  const seen = new Promise(r => { exitSeen = r; });
  const asked = [];
  const end = ending({ settle: ms => { asked.push(ms); return seen; } });
  const fake = fakeCdp();
  end.attach(fake);
  const inFlight = message(fake.call().catch(end.why));
  end.die(CRASH);
  // The exit, many turns of the event loop later (a busy machine: tens of seconds).
  for (let k = 0; k < 20; k++) await new Promise(r => setImmediate(r));
  end.exit('Chrome exited (code 1)');
  exitSeen();
  assert.equal(await inFlight, `Chrome exited (code 1), after: ${CRASH}`, 'the call in flight names the exit');
  assert.deepEqual(asked, [EXIT_GRACE_MS], 'the exit was given the long grace');
});

test('ending: an exit that never comes is waited for only as long as the grace (injected)', async () => {
  const asked = [];
  const end = ending({ settle: ms => { asked.push(ms); return new Promise(r => setTimeout(r, ms)); }, graceMs: 20 });
  const fake = fakeCdp();
  end.attach(fake);
  const t0 = Date.now();
  const inFlight = message(fake.call().catch(end.why));
  end.die(CRASH);
  assert.equal(await inFlight, CRASH, 'the crash, once the grace is over');
  assert.deepEqual(asked, [20]);
  assert.ok(Date.now() - t0 < 5000, `reported after ${Date.now() - t0} ms`);
});

test('ending: a reason given before the session is attached fails it at once', async () => {
  const end = ending();
  end.exit('Chrome exited (code 0)');
  const fake = fakeCdp();
  end.attach(fake);
  assert.equal(await message(fake.call().catch(end.why)), 'Chrome exited (code 0)');
});

test('serve hands out files under its root and nothing outside it', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gammon-serve-'));
  fs.writeFileSync(path.join(root, 'index.html'), '<p>hello</p>');
  const s = await serve(root);
  try {
    assert.match(await (await fetch(s.url)).text(), /hello/);
    assert.equal((await fetch(s.url + 'nope.js')).status, 404);
    assert.equal((await fetch(s.url + 'favicon.ico')).status, 204, 'no icon, and no 404 for the one Chrome asks for by itself');
    assert.equal((await fetch(s.url + '..%2f..%2fpackage.json')).status, 403);
    assert.equal((await fetch(s.url + 'a%00b.js')).status, 400, 'a NUL in the path');
    assert.equal((await fetch(s.url + '%E0%A4%A')).status, 400, 'a broken escape');
    assert.match(await (await fetch(s.url + 'index.html')).text(), /hello/, 'still serving');
  } finally { await s.close(); fs.rmSync(root, { recursive: true, force: true }); }
});

test('pidAlive: a process is there until its pid is not; only ESRCH means gone', async () => {
  const err = code => () => { throw Object.assign(new Error(code), { code }); };
  assert.equal(pidAlive(1234, () => true), true, 'signal 0 delivered');
  assert.equal(pidAlive(1234, err('ESRCH')), false, 'no such process');
  assert.equal(pidAlive(1234, err('EPERM')), true, 'there, but not ours to signal');
  assert.equal(pidAlive(process.pid), true, 'this process');
  const child = spawn(process.execPath, ['-e', '0'], { stdio: 'ignore' });
  await new Promise(r => child.on('exit', r));
  await waitFor(() => !pidAlive(child.pid), 'the exited child\'s pid to be gone', { ms: 5000 });
});

test('launch: a page evaluates, console errors are heard, close leaves nothing behind', async t => {
  const chrome = findChrome();
  if (!chrome) return t.skip('Chrome not found');
  const b = await launch({ chrome });
  try {
    assert.equal(await b.cdp.evaluate('1 + 1'), 2);
    await b.cdp.evaluate('console.error("boom from the page")');
    await waitFor(() => b.said().some(s => s.includes('boom from the page')), 'the console error', { ms: 3000 });
    await assert.rejects(b.cdp.evaluate('new Promise(() => {})', { timeout: 300 }), /timed out/);
  } finally { await b.close(); }
  await b.close();   // twice is fine
  assert.equal(b.alive(), false, 'the browser process is gone');
});

test('launch: a Chrome that cannot even be spawned leaves no profile', async () => {
  await assert.rejects(launch({ chrome: 'chrome\0.exe' }), /null bytes|ERR_INVALID_ARG_VALUE|must be a string without null bytes/);
});

test('the runner without Chrome: exit code 3 and why, at once', () => {
  const t0 = Date.now();
  // --dev and a file that is not there: should Chrome be found after all, the
  // runner fails at once instead of building and running this file again.
  const r = runner(['--dev', 'test/browser/no-such.test.mjs'], { CHROME: 'Z:/nope.exe', LOCALAPPDATA: 'Z:/nope', GAMMON_NO_DEFAULT_CHROME: '1' });
  assert.equal(r.status, 3, 'exit code; stderr: ' + r.stderr);
  assert.match(r.stderr, /Chrome was not found[\s\S]*No browser test was run/);
  assert.ok(Date.now() - t0 < 5000, `finished in ${Date.now() - t0} ms`);
});

test('the runner: an unknown option is refused, with the options it knows', () => {
  const r = runner(['--deev', 'test/browser/no-such.test.mjs']);
  assert.equal(r.status, 1, 'exit code; stderr: ' + r.stderr);
  assert.match(r.stderr, /Unknown option --deev\. The options are: --dev;[\s\S]*No browser test was run/);
});

test('the runner: a failing test file gives exit 1', t => {
  if (!findChrome()) return t.skip('Chrome not found');
  const r = runner(['--dev', 'test/browser/fixtures/fails.fixture.mjs']);
  assert.equal(r.status, 1, 'exit code; stderr: ' + r.stderr);
  assert.match(r.stdout, /not ok \d+ - fails on purpose/);
});

test('the runner: a file whose last test forgets done() on a page that threw fails, at close()', t => {
  if (!findChrome()) return t.skip('Chrome not found');
  const r = runner(['--dev', 'test/browser/fixtures/forgets-done.fixture.mjs']);
  assert.equal(r.status, 1, 'exit code; stdout: ' + r.stdout + '\nstderr: ' + r.stderr);
  assert.match(r.stdout, /ok \d+ - forgets done\(\) on a page that threw/, 'the test itself passed');
  assert.match(r.stdout, /never checked with done\(\) \(found at close\(\)\)[\s\S]*thrown on purpose by the fixture/);
});

test('Chrome dying fails pending and later calls at once, naming its exit; close still resolves', async t => {
  const chrome = findChrome();
  if (!chrome) return t.skip('Chrome not found');
  const b = await launch({ chrome });
  try {
    assert.equal(await b.cdp.evaluate('1'), 1);
    // Settled into a value at once: a rejection left unhandled during kill() would end the test early.
    const inFlight = message(b.cdp.evaluate('new Promise(() => {})'));
    // Gone: its exit seen (alive(), the driver's own check). On a busy machine the exit can
    // come after kill() has stopped waiting (taskkill done, the exit 24 to 36 s later under
    // twelve CPU burners), so it is waited for, with a deadline.
    const killed = await b.kill();
    await waitFor(() => !b.alive(), 'the browser process to be gone after kill()', { ms: 30000, context: () => `kill(): ${killed}` });
    assert.equal(b.alive(), false, 'the browser process is gone');
    assert.match(await inFlight, /Chrome exited/, 'the call in flight');
    const t0 = Date.now();
    await assert.rejects(b.cdp.evaluate('1'), /Chrome exited/, 'a later call');
    assert.ok(Date.now() - t0 < 1000, `the later call failed in ${Date.now() - t0} ms`);
  } finally { await b.close(); }
});

test('no Chrome profile made by this run is left behind', () => {
  assert.deepEqual(profiles().filter(f => !profilesBefore.has(f)), []);
});
