import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findChrome, launch, waitFor } from './chrome.mjs';
import { serve } from './server.mjs';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const profiles = () => fs.readdirSync(os.tmpdir()).filter(f => f.startsWith('gammon-chrome-'));
const profilesBefore = new Set(profiles());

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

test('serve hands out files under its root and nothing outside it', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'gammon-serve-'));
  fs.writeFileSync(path.join(root, 'index.html'), '<p>hello</p>');
  const s = await serve(root);
  try {
    assert.match(await (await fetch(s.url)).text(), /hello/);
    assert.equal((await fetch(s.url + 'nope.js')).status, 404);
    assert.equal((await fetch(s.url + '..%2f..%2fpackage.json')).status, 403);
  } finally { await s.close(); fs.rmSync(root, { recursive: true, force: true }); }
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

test('the runner without Chrome: exit code 3 and why, at once', () => {
  const t0 = Date.now();
  // --dev and a file that is not there: should Chrome be found after all, the
  // runner fails at once instead of building and running this file again.
  const r = spawnSync(process.execPath, ['test/browser/run.mjs', '--dev', 'test/browser/no-such.test.mjs'], {
    cwd: root, encoding: 'utf8', timeout: 20000,
    env: { ...process.env, CHROME: 'Z:/nope.exe', LOCALAPPDATA: 'Z:/nope', GAMMON_NO_DEFAULT_CHROME: '1' },
  });
  assert.equal(r.status, 3, 'exit code; stderr: ' + r.stderr);
  assert.match(r.stderr, /Chrome was not found[\s\S]*No browser test was run/);
  assert.ok(Date.now() - t0 < 5000, `finished in ${Date.now() - t0} ms`);
});

test('Chrome dying fails pending and later calls at once, naming its exit; close still resolves', async t => {
  const chrome = findChrome();
  if (!chrome) return t.skip('Chrome not found');
  const b = await launch({ chrome });
  try {
    assert.equal(await b.cdp.evaluate('1'), 1);
    // Settled into a value at once: a rejection left unhandled during kill() would end the test early.
    const inFlight = b.cdp.evaluate('new Promise(() => {})').then(() => 'it resolved', e => e.message);
    await b.kill();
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
