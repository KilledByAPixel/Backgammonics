// Runs the browser tests: builds the site to a temporary folder, serves it, and
// hands the test files its address. --dev: the source page instead of the build.
// Other arguments: test files to run (default: every test/browser/*.test.mjs).
// Exit code: 0 passed, 1 a test failed (or the build did), 3 Chrome not found.
import { spawnSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findChrome } from './chrome.mjs';
import { serve } from './server.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const args = process.argv.slice(2);
const dev = args.includes('--dev');
const picked = args.filter(a => !a.startsWith('--'));

const chrome = findChrome();
if (!chrome) {
  console.error('Chrome was not found. Install Google Chrome, or set CHROME to the browser\'s path. No browser test was run.');
  process.exit(3);
}

let out = null, server = null;
const cleanup = async () => {
  if (server) { await server.close().catch(() => {}); server = null; }
  if (out) { fs.rmSync(out, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); out = null; }
};
for (const sig of ['SIGINT', 'SIGTERM', 'SIGBREAK', 'SIGHUP']) process.on(sig, () => { cleanup().finally(() => process.exit(130)); });

let code = 1;
try {
  let serveRoot = root;
  if (!dev) {
    out = fs.mkdtempSync(path.join(os.tmpdir(), 'backgammon-browser-'));
    const b = spawnSync(process.execPath, ['tools/build.js', '--out', out, '--no-zip'], { cwd: root, stdio: ['ignore', 'pipe', 'inherit'], timeout: 120000 });
    if (b.status !== 0) throw new Error('the build failed' + (b.error ? ': ' + b.error.message : ''));
    serveRoot = out;
  }
  server = await serve(serveRoot);
  const files = picked.length ? picked : fs.readdirSync(here).filter(f => f.endsWith('.test.mjs')).sort().map(f => path.join('test', 'browser', f));
  // With no files, node --test would look for tests everywhere (the node suite too).
  if (!files.length) throw new Error('no browser test files found in test/browser/');
  const run = spawn(process.execPath, ['--test', '--test-concurrency=1', ...files], {
    cwd: root, stdio: 'inherit', env: { ...process.env, GAMMON_URL: server.url, CHROME: chrome },
  });
  code = await new Promise(r => {
    run.on('error', e => { console.error('could not start the tests: ' + e.message); r(1); });
    run.on('exit', c => r(c ?? 1));
  });
} catch (e) {
  console.error(String(e.message || e));
} finally {
  await cleanup();
}
process.exit(code);
