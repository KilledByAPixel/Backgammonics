# Browser Tests, App Split and Sibling Notes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the backgammon app a browser test suite that drives the real page, write up what the two sibling apps should take over, then split `src/app.js` into modules with that suite proving nothing changed.

**Architecture:** A dependency-free Chrome driver (DevTools protocol over Node's built-in WebSocket, adapted from the trailer rig) launches headless Chrome against the built site; tests are plain `node --test` files that play through `window.gammon` hooks and real input events. `app.js` is then split into `src/page/*` modules around one shared `page` state object, one module per commit.

**Tech Stack:** Node 22 (`node:test`, built-in `WebSocket`, `fetch`), Google Chrome (headless), the existing dependency-free build. No npm dependencies.

**Spec:** `docs/superpowers/specs/2026-10-02-browser-tests-and-app-split-design.md`. Read it and `CLAUDE.md` before any task.

## Global Constraints

- Repo `C:\dev\claude\backgammon`, branch `tests-and-split` cut from `master`. Never push, merge or publish. Do not touch `.github/workflows/pages.yml`.
- **Nothing in GoYomi (`C:\dev\claude\go_dojo`) or Reversiology (`C:\dev\claude\yomi_trailers\apps\reversiology`) is edited, built or run.** Reading is allowed: files directly in `go_dojo`; `git show upstream/main:<path>` for Reversiology.
- No npm dependencies. The Chrome driver is copied into this repo, not imported from the trailer rig.
- `npm test` stays `node --test test/*.test.js` (node suite only, no Chrome). Browser tests live in `test/browser/` as `*.test.mjs` and are run only by `npm run test:browser`.
- In `src/`: only single-line `import { a, b } from './x.js';` and `export function|class|const|let` or `export { a, b };` (the build inlines by regular expression). Run `npm run build` after touching imports.
- Parts 1 and 3 change no behaviour of the page except to fix a fault a test found. Part 2 changes no behaviour at all and does not change `window.gammon`'s surface.
- Browser tests never sleep for a fixed time: they wait on `gammon.settle()` or a stated condition with a deadline. Pacing is off (`?fast`) unless the test is about pacing.
- Every wait has a deadline (default 20 s; 60 s for whole games) whose error names what was waited for and includes `gammon.state()` and the page's recent console errors.
- A browser test fails if the page logged a console error or threw, unless the test declared it expects one.
- Commit messages in the style of `git log --oneline`, ending with the Co-Authored-By line the harness instructs.
- For JavaScript longer than one line run from the shell, write a script file under `local/`; do not use `node -e`.
- Progress log: append to `docs/progress.md` after every task.

## Review Focus

What the spec implies but no task's tests would otherwise exercise, most likely first. Each is pinned in the task named.

1. **Chrome is missing, or dies mid-run.** `npm run test:browser` exits non-zero with a plain message; it never hangs and never reports success. Task 1.
2. **A page that never settles.** A wait times out with a message carrying the page's state; the run moves on and tears Chrome down. Task 1.
3. **A leftover Chrome or server after a failed or interrupted run.** Teardown runs on failure, on Ctrl+C and on normal exit; a second run starts cleanly. Task 1.
4. **A test that passes for the wrong reason because storage carried over** from an earlier test. Every `open()` starts from cleared storage unless it is given storage. Task 2.
5. **A split step that works in the dev page but not in the built page** (the inliner mishandles a new import form or a sub-folder). Every split step runs the browser suite against the built site. Tasks 9–16.

## File Structure

```
test/browser/
  cdp.mjs          DevTools protocol client (from the trailer rig)
  chrome.mjs       find Chrome, launch headless, connect, teardown; killTree, waitFor
  server.mjs       static server for a given root on a free port
  run.mjs          build to a temp dir, serve, run the test files, tear down
  page.mjs         helpers the tests use: open, state, settle, click, press, reload…
  driver.test.mjs  the driver itself (find, launch, deadline, teardown, console capture)
  play.test.mjs    scenarios 1–6
  mind.test.mjs    scenarios 7–12 (changing your mind, dice)
  cube.test.mjs    scenarios 13–16
  coach.test.mjs   scenarios 17–19
  saving.test.mjs  scenarios 20–24
  failure.test.mjs scenarios 25–26
  keys.test.mjs    scenarios 27–28
  layout.test.mjs  scenario 29
docs/for-the-sibling-apps.md
src/page/          timers.js, persist.js, ai-turn.js, dice-roll.js, coach-card.js,
                   review.js, cube-ui.js, keys.js   (Part 2)
```

---

# Part 1: the browser suite

## Task 1: The driver and the runner

**Files:**
- Create: `test/browser/cdp.mjs`, `test/browser/chrome.mjs`, `test/browser/server.mjs`, `test/browser/run.mjs`, `test/browser/driver.test.mjs`
- Modify: `package.json`, `CLAUDE.md`

**Interfaces:**
- Produces:
  - `connect(wsUrl)` → `{ send(method, params, { timeout }), evaluate(expression, opts), on(method, fn), fail(err), close() }`.
  - `findChrome({ env = process.env, exists = fs.existsSync, platform = process.platform })` → path or `null`.
  - `launch({ chrome, headless = true, width = 1280, height = 900 })` → `{ cdp, said(), close(), alive(), kill() }`; `said()` is the page's recent console errors and exceptions; `close()` is idempotent; `alive()` says whether the browser process is running; `kill()` kills it without the rest of the teardown (for the driver's own tests). `findChrome` skips the default locations when `env.GAMMON_NO_DEFAULT_CHROME` is set.
  - `waitFor(fn, what, { ms = 20000, context })`, `killTree(child)`.
  - `serve(root, port = 0)` → `Promise<{ url, close() }>`.
  - `npm run test:browser [-- --dev] [-- file…]`; exit code 0 pass, 1 test failure, 3 Chrome not found.
  - Environment for test files: `GAMMON_URL` (the page's address, ending in `/`), `CHROME` (the browser found).

- [ ] **Step 1: `test/browser/cdp.mjs`.** Copy `C:\dev\claude\yomi_trailers\trailer\cdp.mjs` (read-only source), changing only the header comment and the time-out message to `cdp: ${method} timed out after ${timeout}ms`. The file exports `connect` as listed.

- [ ] **Step 2: Write the failing driver tests** (`test/browser/driver.test.mjs`):

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findChrome, launch, waitFor } from './chrome.mjs';
import { serve } from './server.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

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
```

Run `node --test test/browser/driver.test.mjs` → fails (modules missing).

- [ ] **Step 3: `test/browser/server.mjs`:**

```js
// A static server for the browser tests: one root, a free port.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.png': 'image/png', '.gz': 'application/gzip', '.txt': 'text/plain; charset=utf-8',
};

export function serve(root, port = 0) {
  const base = path.resolve(root);
  const server = http.createServer((req, res) => {
    let file;
    try { file = path.join(base, decodeURIComponent(req.url.split('?')[0])); }
    catch { res.writeHead(400); res.end('Bad request'); return; }
    if (file !== base && !file.startsWith(base + path.sep)) { res.writeHead(403); res.end('Forbidden'); return; }
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404); res.end('Not found'); return; }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      res.end(data);
    });
  });
  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(port, '127.0.0.1', () => resolve({
      url: `http://127.0.0.1:${server.address().port}/`,
      close: () => new Promise(r => { server.closeAllConnections?.(); server.close(() => r()); }),
    }));
  });
}
```

- [ ] **Step 4: `test/browser/chrome.mjs`.** Adapt `C:\dev\claude\yomi_trailers\trailer\browser.mjs` (read it; keep `onCleanup`, `killTree`, `waitFor` and the teardown discipline; drop everything about trailers, init scripts and emulation). Requirements:
  - `findChrome` checks `env.CHROME` first (used only if it exists), then per platform: Windows `C:/Program Files/Google/Chrome/Application/chrome.exe`, `C:/Program Files (x86)/Google/Chrome/Application/chrome.exe`, `${env.LOCALAPPDATA}/Google/Chrome/Application/chrome.exe`; macOS `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`; Linux `/usr/bin/google-chrome`, `/usr/bin/google-chrome-stable`, `/usr/bin/chromium`, `/usr/bin/chromium-browser`.
  - `launch` spawns Chrome with `--headless=new` (unless `headless: false`), `--remote-debugging-port=0`, `--user-data-dir=<a fresh mkdtemp>`, `--no-first-run`, `--no-default-browser-check`, `--disable-background-timer-throttling`, `--disable-renderer-backgrounding`, `--disable-backgrounding-occluded-windows`, `--window-size=<w>,<h>`, `about:blank`; reads the port from `<profile>/DevToolsActivePort`; connects to the first `page` target from `http://127.0.0.1:<port>/json/list`; enables `Page`, `Runtime`, `Inspector`; records `Runtime.exceptionThrown` and `console.error` calls (last 20) for `said()`; `Inspector.targetCrashed`, Chrome exiting or a spawn error fail every pending and later call with that reason.
  - `close()` closes the socket, kills the process tree, removes the profile (with retries) and is idempotent; `alive()` says whether the process is still running. The same teardown runs on `SIGINT`, `SIGTERM`, `SIGBREAK`, `SIGHUP` and on process exit.
  - `waitFor(fn, what, { ms = 20000, context = null })` polls every 100 ms and throws `timed out waiting for <what>` plus `context()` on a new line.

- [ ] **Step 5: Run** `node --test test/browser/driver.test.mjs` → pass.

- [ ] **Step 6: `test/browser/run.mjs`** (the command behind `npm run test:browser`):

```js
// Runs the browser tests: builds the site to a temporary folder, serves it, and
// hands the test files its address. --dev: the source page instead of the build.
// Other arguments: test files to run (default: every test/browser/*.test.mjs).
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
  if (out) { fs.rmSync(out, { recursive: true, force: true }); out = null; }
};
for (const sig of ['SIGINT', 'SIGTERM', 'SIGBREAK', 'SIGHUP']) process.on(sig, () => { cleanup().finally(() => process.exit(130)); });

let code = 1;
try {
  let serveRoot = root;
  if (!dev) {
    out = fs.mkdtempSync(path.join(os.tmpdir(), 'backgammon-browser-'));
    const b = spawnSync(process.execPath, ['tools/build.js', '--out', out, '--no-zip'], { cwd: root, stdio: ['ignore', 'pipe', 'inherit'] });
    if (b.status !== 0) throw new Error('the build failed');
    serveRoot = out;
  }
  server = await serve(serveRoot);
  const files = picked.length ? picked : fs.readdirSync(here).filter(f => f.endsWith('.test.mjs')).sort().map(f => path.join('test', 'browser', f));
  const run = spawn(process.execPath, ['--test', '--test-concurrency=1', ...files], {
    cwd: root, stdio: 'inherit', env: { ...process.env, GAMMON_URL: server.url, CHROME: chrome },
  });
  code = await new Promise(r => run.on('exit', c => r(c ?? 1)));
} catch (e) {
  console.error(String(e.message || e));
} finally {
  await cleanup();
}
process.exit(code);
```

`package.json` scripts become:

```json
"scripts": {
  "test": "node --test test/*.test.js",
  "test:browser": "node test/browser/run.mjs",
  "test:all": "npm test && npm run test:browser",
  "build": "node tools/build.js"
}
```

- [ ] **Step 7: Pin Review Focus 1–3** with three more tests in `driver.test.mjs`:
  - Run `node test/browser/run.mjs` in a child process with `CHROME` pointing at a file that does not exist and `PATH`-independent lookup disabled by passing `env` with `CHROME=Z:/nope.exe`, `LOCALAPPDATA=Z:/nope`, and (to make the usual places fail) a new env var `GAMMON_NO_DEFAULT_CHROME=1` that `findChrome` honours by skipping the default locations. Assert exit code 3 and the message on stderr, and that it finished in under 5 s.
  - `launch`, then kill the browser process from the test (`b.kill()` test helper, or `killTree` on the exposed pid); a later `b.cdp.evaluate('1')` rejects at once with a message naming Chrome's exit; `b.close()` still resolves.
  - After the two tests above, no `gammon-chrome-*` profile directory created by this test run remains in `os.tmpdir()` (the launcher names its profile directory with that prefix so this can be checked).

- [ ] **Step 8: Run** `npm run test:browser` → the driver tests pass against a real Chrome (the only test file so far). Run `npm test` → the node suite count is unchanged (the `.mjs` files under `test/browser/` are not picked up by `test/*.test.js`).

- [ ] **Step 9:** `CLAUDE.md`: add the three commands and a "Browser tests" section (how to run one file, `--dev`, `CHROME`, exit codes). Append to `docs/progress.md`. Commit `Browser tests: a Chrome driver with no dependencies, a runner, and its own tests`.

## Task 2: Page helpers and the play scenarios

**Files:**
- Create: `test/browser/page.mjs`, `test/browser/play.test.mjs`

**Interfaces:**
- Consumes: `launch`, `waitFor` (Task 1); `GAMMON_URL`, `CHROME`.
- Produces `openBrowser()` → `{ open(opts), close() }` where `open({ query = '?fast', storage = null, expectErrors = false, viewport = null })` returns a page object `p`:
  - `p.eval(expr)` (awaits promises, returns by value); `p.state()`; `p.settle({ coach = false, ms = 20000 })`;
  - `p.click(slot)` (a real mouse press and release at the centre of `rect.hit[data-slot="<slot>"]`), `p.clickDice()`, `p.clickSel(selector)`;
  - `p.press(key, { hold = false })` (real key events through `Input.dispatchKeyEvent`; `hold` sends a second key-down with `autoRepeat: true` before the key-up);
  - `p.text(selector)`, `p.visible(selector)`, `p.count(selector)`;
  - `p.reload()`, `p.storage()` (the origin's `localStorage` as an object), `p.errors()` (console errors and exceptions since `open`);
  - `p.newGame(opts)` (calls `gammon.newGame(opts)` then settles); `p.legal()` (the legal plays of the current roll as `[{ text, slots: [[fromSlot, toSlot], …] }]`, computed in the page from the hooks' game object); `p.playTurn({ pick = 0 })` (roll if the player may, then make play number `pick` by clicking checkers and rings, then settle);
  - `p.done()` (asserts no unexpected console errors; called by every test in a `finally`).
- Each `open()` navigates to `GAMMON_URL + 'LICENSE'` (same origin, no app code), clears `localStorage` and writes `storage` if given, then navigates to `GAMMON_URL + query` and waits for `window.gammon`.

- [ ] **Step 1: Write `test/browser/page.mjs`** with the interface above. Key parts:

```js
// What the browser tests use to play: a page of the game, with real clicks and keys.
import { launch, waitFor } from './chrome.mjs';

const URL = process.env.GAMMON_URL;
if (!URL) throw new Error('GAMMON_URL is not set: run the browser tests with `npm run test:browser`');

export async function openBrowser() {
  const b = await launch({ chrome: process.env.CHROME });
  const { cdp } = b;
  const goto = async url => {
    const r = await cdp.send('Page.navigate', { url });
    if (r.errorText) throw new Error(`navigate ${url}: ${r.errorText}`);
    await waitFor(() => cdp.evaluate('document.readyState === "complete"'), `${url} to load`);
  };
  async function open({ query = '?fast', storage = null, expectErrors = false, viewport = null } = {}) {
    if (viewport) await cdp.send('Emulation.setDeviceMetricsOverride', { width: viewport.width, height: viewport.height, deviceScaleFactor: 1, mobile: !!viewport.mobile });
    else await cdp.send('Emulation.clearDeviceMetricsOverride');
    await goto(URL + 'LICENSE');
    await cdp.evaluate(`localStorage.clear(); for (const [k, v] of Object.entries(${JSON.stringify(storage || {})})) localStorage.setItem(k, v);`);
    const before = b.said().length;
    await goto(URL + query);
    const context = () => `the page said:\n  ${b.said().slice(before).join('\n  ')}`;
    await waitFor(() => cdp.evaluate('!!(window.gammon && window.gammon.game)'), 'the game to start', { context });
    const p = {
      eval: (expr, opts) => cdp.evaluate(expr, opts),
      state: () => cdp.evaluate('gammon.state()'),
      errors: () => b.said().slice(before),
      async settle({ coach = false, ms = 20000 } = {}) {
        await cdp.evaluate(`gammon.settle(${coach ? '{ coach: true }' : ''})`, { timeout: ms })
          .catch(async e => { throw new Error(`${e.message}\nstate: ${JSON.stringify(await p.state().catch(() => null))}\n${context()}`); });
      },
      async point(selector) {
        const r = await cdp.evaluate(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return null; const b = e.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, w: b.width, h: b.height }; })()`);
        if (!r || !r.w || !r.h) throw new Error(`nothing to click at ${selector}`);
        return r;
      },
      async clickSel(selector) {
        await cdp.evaluate(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({ block: 'center' })`);
        const { x, y } = await p.point(selector);
        for (const type of ['mousePressed', 'mouseReleased']) await cdp.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
      },
      click: slot => p.clickSel(`rect.hit[data-slot="${slot}"]`),
      async press(key, { hold = false } = {}) {
        const k = KEYS[key] || { key, code: 'Key' + key.toUpperCase(), windowsVirtualKeyCode: key.toUpperCase().charCodeAt(0), text: key };
        await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', ...k });
        if (hold) await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', ...k, autoRepeat: true });
        await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...k });
      },
      text: selector => cdp.evaluate(`(document.querySelector(${JSON.stringify(selector)}) || { innerText: '' }).innerText`),
      visible: selector => cdp.evaluate(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return false; const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && getComputedStyle(e).visibility !== 'hidden'; })()`),
      count: selector => cdp.evaluate(`document.querySelectorAll(${JSON.stringify(selector)}).length`),
      storage: () => cdp.evaluate('Object.fromEntries(Object.keys(localStorage).map(k => [k, localStorage.getItem(k)]))'),
      async reload() { await goto(URL + query); await waitFor(() => cdp.evaluate('!!(window.gammon && window.gammon.game)'), 'the game to start after a reload', { context }); },
      done() { if (!expectErrors && p.errors().length) throw new Error(`the page reported errors:\n  ${p.errors().join('\n  ')}`); },
    };
    return p;
  }
  return { open, close: () => b.close() };
}

const KEYS = {
  Enter: { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' },
  Space: { key: ' ', code: 'Space', windowsVirtualKeyCode: 32, text: ' ' },
  Backspace: { key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8 },
  Escape: { key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 },
  Tab: { key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 },
  ArrowLeft: { key: 'ArrowLeft', code: 'ArrowLeft', windowsVirtualKeyCode: 37 },
  ArrowUp: { key: 'ArrowUp', code: 'ArrowUp', windowsVirtualKeyCode: 38 },
  ArrowRight: { key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 },
  ArrowDown: { key: 'ArrowDown', code: 'ArrowDown', windowsVirtualKeyCode: 40 },
};
```

Add `clickDice` (find the dice button the view draws when `state.rollable`: read `src/view.js` for its selector, which carries the accessible name "Roll the dice"), `newGame`, `legal` and `playTurn`. `legal()` runs in the page: the built page has no importable modules, so it must use what `window.gammon` exposes; if the game object does not give the legal plays of the current roll with their steps in slot terms, add a read-only test hook `gammon.legal()` to `src/app.js` returning `[{ text, steps: [{ from, to }] in slots }]` (note it in `CLAUDE.md`). `playTurn` clicks, for each step of the chosen play in order, the `from` slot and then the `to` slot, checking after each click that `state().steps` grew as expected; it throws with the state when a click does nothing.

- [ ] **Step 2: Write `test/browser/play.test.mjs`.** Shape of every browser test file:

```js
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openBrowser } from './page.mjs';

let browser;
before(async () => { browser = await openBrowser(); });
after(async () => { await browser.close(); });

test('a turn by clicks only: the dice, a checker, a ring; the turn ends by itself and the AI replies', async () => {
  const p = await browser.open();
  try {
    await p.newGame({ human: 1, level: 3, cube: false, seed: 11 });
    if ((await p.state()).canRoll) { await p.clickDice(); await p.settle(); }
    // Whoever won the opening roll, get to the player's first choice.
    while ((await p.state()).turn !== 1 || (await p.state()).phase !== 'play') {
      const s = await p.state();
      assert.ok(!s.over);
      if (s.canRoll) await p.clickDice();
      await p.settle();
    }
    const before = await p.eval('gammon.game.line().length');
    const s = await p.state();
    assert.ok(s.movable.length > 0, 'something is ringed as able to move');
    const play = (await p.legal())[0];
    for (const [from, to] of play.slots) { await p.click(from); await p.click(to); }
    await p.settle();
    const after = await p.state();
    assert.ok(await p.eval('gammon.game.line().length') > before + 1, 'the play and the AI\'s reply are on the record');
    assert.ok(after.over || after.turn === 1, 'it is the player\'s turn again');
  } finally { p.done(); }
});
```

Then the other five, each with explicit assertions:
  2. **One destination waits for the click.** `gammon.setPosition` with a position and seed in which a movable checker has exactly one destination (build it: side 1 with one checker on its 24-point and the rest home, the 18-point blocked for one die; pick the dice with `gammon.roll(d1, d2)`); click the checker → `state().steps === ''`, exactly one `.target` ring is shown, the checker has not moved; click the ring → `steps` shows the step.
  3. **One legal play plays itself.** A position where the roll has exactly one legal play; without `?fast` (open with `query: ''`), roll with `gammon.roll(d1, d2)`; the status line contains `Only one play:` while pending; after `settle()` a play node exists. Use `gammon.step()`-free waiting: `p.settle()`.
  4. **No legal play passes by itself, twice running.** The player on the bar against a closed board (six points made by side 2), AI level 0; roll twice across two turns; each time the status line says there is no legal move, the turn passes without any click, and `gammon.game.line()` gains a play node with no steps.
  5. **A whole seeded game, cube off.** Level 2, coach depth Quick (`gammon.settings.coachDepth` or the select `#optCoach`: read `src/app.js` for the setting's name and set it through the page's control so it is saved), seed 11; loop `playTurn()` until `over`, with a 60 s deadline for the whole game; after every turn the checkers on the board, bar and borne off add up to 30 (compute in the page from `gammon.game.current.pos`); at the end `#scorePanel` is visible and names a winner.
  6. **A whole seeded game, cube on.** Seed 44, level 2; the player never doubles and takes when doubled (`gammon.take()` when `mustAnswer`); at the end `state().score.you + state().score.ai` equals `state().result.points` and the header text shows the same numbers; `gammon.game.root.scored` is true.

- [ ] **Step 3: Run** `npm run test:browser -- test/browser/play.test.mjs` → the six pass. If a test exposes a fault in the page, stop and record it: fix it in this task if the fix is plain and local (with the test as its proof), otherwise mark the test with `{ todo: 'reason' }`, note it in `docs/progress.md` for the owner, and go on.
- [ ] **Step 4: Pin Review Focus 4:** one test that plays a turn and scores nothing, then `open()` again without storage and asserts `p.storage()` is empty before the game starts and the header reads 0–0; and one that `open({ storage: { 'backgammon.score.v1': '{"you":3,"ai":1}' } })` shows `You 3 · AI 1`.
- [ ] **Step 5: Commit** `Browser tests: page helpers and six play scenarios`.

## Task 3: Changing your mind, and the dice

**Files:** Create `test/browser/mind.test.mjs`.

**Interfaces:** Consumes `openBrowser` and the page object from Task 2.

Scenarios 7–12 of the spec, each one test with explicit assertions. Pacing matters here: open with `query: ''` (no `?fast`) where the scenario is about a pause, and wait on conditions, never on time.

- [ ] **Step 1: Write the tests.**
  - **7. Backspace cancels the automatic end of turn.** No `?fast`. Make a complete play by clicks; within the pause (do not settle) press `Backspace`; then `settle()`: no play node was added, `state().steps` holds the play minus its last checker, and the movable rings are back. Then finish the turn by clicking and settle: one play node.
  - **8. Take back returns to the same dice.** `?fast`. Play a turn (the AI replies), note the dice of the player's roll; press `u` (or click `#btnUndo`); `state().phase === 'play'`, `state().turn === 1`, `state().dice` equal to the noted dice, `state().steps === ''`; the record gained no node; playing a different legal play from there creates a second child under the same roll node.
  - **9. Take back while the AI's dice are in the air, and while it moves.** No `?fast`, AI level 5. After the player's play, wait until `state().rolling` is true and `state().turn === 2` → press `u`; assert as in 8; then wait 2.5 s of real time **as a condition** (`waitFor(() => Date.now() > t0 + 2500)`) and assert the record and state are unchanged (nothing arrived late). Repeat with the take-back made when `state().aiThinking` is true and the AI's roll node exists.
  - **10. New game during the AI's turn and during the roll effect.** No `?fast`. Trigger `gammon.newGame({ seed: 5 })` while `rolling` (the player's own roll) and again while `aiThinking`; each time the new game is at its opening state at once and 2.5 s later: no roll node that was not asked for, no console error.
  - **11. The roll effect.** No `?fast`. Click the dice; sample the faces shown on the board (the view's dice elements: read `src/view.js` for how a die's value is exposed; if only by pips, add `data-face` attributes to the dice in the view with a view test) at least five times while `state().rolling`: at least two different pairs are seen and `state().dice` is null; after `settle()` the faces equal `state().dice` and exactly one roll node was added. A second click on the dice during the effect returns without adding anything.
  - **12. Double activation.** `?fast` off. Two rapid clicks on the dice; `Space` twice; `Space` held (`hold: true`): each case ends with exactly one roll node. Two clicks on the same destination ring in quick succession move one checker.
- [ ] **Step 2: Run** the file → pass (or record faults as in Task 2 Step 3).
- [ ] **Step 3: Commit** `Browser tests: take-back, new game and the dice under pressure`.

## Task 4: The cube and the score

**Files:** Create `test/browser/cube.test.mjs`.

Scenarios 13–16. Positions are set with `gammon.setPosition({ pts1, pts2, turn, cube, human, level, seed })`; build them as arrays of 25 counts per side in each side's own numbering (index 0 its 1-point, 24 the bar). Positions made this way are not autosaved (by design); the reload scenarios therefore use seeded games from the usual start.

- [ ] **Step 1: Write the tests.**
  - **13. The player doubles.** A position where the player (side 1) is far ahead in a race with the cube centred, AI level 7: `#btnDouble` is enabled; click it; after `settle()` either the cube is `{ value: 2, owner: 2 }` and play goes on, or the game is over with `result.how === 'pass'`, `result.points === 1` and the header shows `You 1 · AI 0`. A second click on Double in the same turn does nothing (one double node).
  - **14. The AI doubles.** A position where side 2 (AI, level 7) is far ahead, cube centred, player just moved (use `turn: 2`): after `settle()` the dialog `#doubleDlg` is open and `state().mustAnswer`; pressing `Escape` leaves it open; clicking the board changes nothing; `#btnRoll` does nothing. Press `t`: the cube is `{ value: 2, owner: 1 }`, the dialog is closed. In a second run of the same position press `p`: game over, `AI 1`. In a third, click `#btnTake` twice quickly: one take node. Reload-with-the-dialog-open: from a seeded cube game, drive to the AI's first double (loop `playTurn` until `mustAnswer`, with a bound of 80 turns; choose a seed and level for which this happens and record them in the test), `p.reload()`: the dialog is open again and the answer still works.
  - **15. Counted once.** Finish a seeded cube game (as scenario 6); note the score; `p.reload()`: same score; press `u` to take back from the final position and finish the game again by `playTurn`: the score is unchanged; `gammon.game.root.scored` stays true.
  - **16. A tried line does not score; the real choice does.** The AI doubles, the player takes (a clear pass position, so the coach grades the take as wrong; `settle({ coach: true })`); `gammon.tryCube()` → the game is over on a tried line and the header score is unchanged; `gammon.backToMine()`; press `u` back to the dialog; press `p`: now the score adds the point and the after-game panel says "Game over", with no "Back to my move" button.
- [ ] **Step 2: Run** → pass or record. **Step 3: Commit** `Browser tests: the cube, the take-or-pass dialog and the score`.

## Task 5: The coach

**Files:** Create `test/browser/coach.test.mjs`.

Scenarios 17–19. Coach depth Normal (2-ply) is needed for 17: use short, set positions so each read is quick, and `settle({ coach: true, ms: 60000 })`.

- [ ] **Step 1: Write the tests.**
  - **17. A poor play is graded, at one depth.** Seeded game, level 3, "Coach explains for" set to Strong player. Make the last play of `p.legal()` (usually poor) for up to five turns until `gammon.grade()` reports a grade other than `best`/`good`; assert the feedback card (`#feedback`) names a better play, and `gammon.grade().played.plies === gammon.grade().best.plies`. If five turns produce none, fail with the grades seen (choose a seed for which it happens and record it).
  - **18. Try it instead, Back to my move, Find better moves yourself.** After the graded play of 17: `gammon.tryInstead()` → a new branch under the same roll node with the same dice, the board shows the coach's play; `gammon.backToMine()` → back on the original node. Then switch on `#optFindYourself`, make another poor play: the feedback text does not contain the better play's text; clicking the Show control reveals it. `gammon.tryInstead()` on a play graded `best` returns false and changes nothing.
  - **19. Take back while the coach is reading.** Coach depth Normal, no settle: make a play, press `u` at once, then `settle({ coach: true })`: no node off the current line has a `grade` that is announced (`#announcer` text does not contain a verdict for the abandoned play), `state().coachBusy` is false, console clean.
- [ ] **Step 2: Run** → pass or record. **Step 3: Commit** `Browser tests: grades, try instead and the coach under take-back`.

## Task 6: Saving and loading

**Files:** Create `test/browser/saving.test.mjs`.

Scenarios 20–24.

- [ ] **Step 1: Write the tests.**
  - **20. Reload mid-turn.** Seeded game; roll; move one checker of a two-checker play (not complete); note `state()` and the position key (`gammon.game.current.pos.key()` plus the board's moved checker); `p.reload()`: same phase, dice and `steps`; finishing the turn works.
  - **21. Broken saves are discarded with a message that stays.** Three `open({ storage })` runs with `backgammon.v1` set to: `'not json'`; valid JSON of the wrong shape (`'{"text":42}'`); a real save (captured from a played game in this test) whose `text` is cut in half. Each: a fresh game, `#message` contains "could not be read"; after `settle()` and after 1.5 s more (as a condition), the message is still shown; console clean. A fourth: a real save whose `path` is `[99, 0, "at"]`: loads the game at the deepest node that exists, no message, no error.
  - **22. No roll yet.** New game in study mode (`human: 0`), no roll; `p.reload()`: a fresh game, `#message` does not contain "could not be read".
  - **23. Writes refused.** Stub `gammon.storage.setItem` to throw (in the page); play a turn: `#saveNote` is visible with "not being saved", `state().notSaved` is true, play continues; restore `setItem`, play a turn: the note is gone and `localStorage` holds the game.
  - **24. Storage blocked entirely.** Before the app loads, install (with `Page.addScriptToEvaluateOnNewDocument` through a helper `p`-less `open({ blockStorage: true })` option added to `page.mjs`) a `localStorage` getter on `window` that throws `SecurityError`; the page starts, `window.gammon` exists, a turn can be played, `#saveNote` is visible. Remove the script afterwards (`Page.removeScriptToEvaluateOnNewDocument`) so later tests are not affected, and assert that in a following `open()` storage works.
- [ ] **Step 2: Run** → pass or record. **Step 3: Commit** `Browser tests: reload, broken saves and storage that refuses`.

## Task 7: Failure, keyboard, layout; the suite as a whole

**Files:** Create `test/browser/failure.test.mjs`, `test/browser/keys.test.mjs`, `test/browser/layout.test.mjs`. Modify `CLAUDE.md`, `docs/morning-notes.md`.

- [ ] **Step 1: `failure.test.mjs`.**
  - **25. No engine data.** `open({ query: '?fast&noweights', expectErrors: true })` (the two 404s are expected: assert the errors are only those): the coach card says the coach is off; a seeded game against level 2 plays to the end with `playTurn`; `gammon.grade()` is null throughout.
  - **26. A worker that fails is replaced.** In the page: `const e = new gammon.Engine('probe')`, make it fail (`e.worker.onerror({ message: 'test' })`), then `await e.search(job, { plies: 0 })` with a job built from the current game (see `CLAUDE.md` for the job shape): a result with plays and no `fallback`. `expectErrors: true`, asserting the only error is the simulated one.
- [ ] **Step 2: `keys.test.mjs`.**
  - **27. A turn by keys only.** Seeded game at the player's roll: focus the board (`Tab` until `document.activeElement` is the board's svg, bounded to 30 presses); `Space` rolls (announcer text names the roll); arrows move the cursor (announcer text is a point readout; move until it says "Can move", bounded); `Enter` picks up (announcer says "Picked up"); arrows to a destination (readout says "Enter to move here"); `Enter` puts down; repeat for the second checker; the turn ends by itself and the announcer text contains the play spoken for the ear ("to", not "/").
  - **28. Keys that must do nothing.** During the AI's turn (no `?fast`, level 5): `Enter`, `Space`, `d`, `Backspace` change nothing in the record. With `#optLevel` focused, typing `d`, `s`, `x` does not double, toggle speech or toggle the shots overlay. A held `ArrowRight` (hold) with the board unfocused steps one position.
- [ ] **Step 3: `layout.test.mjs`.** **29.** `open({ viewport: { width: 390, height: 844, mobile: true } })`: `document.documentElement.scrollWidth <= innerWidth`; `#board`, the dice or `#btnRoll`, `#btnUndo` and the coach card are present and have size; the board's width is at least 300 px. Repeat at 1280×900: the same checks.
- [ ] **Step 4: The suite as a whole.** Run `npm run test:browser` twice in a row. Record both times and results in `docs/progress.md`. Target: all pass (or are recorded `todo` with reasons) in about two minutes each. If the suite is well over (more than four minutes), find the slowest tests (`node --test` prints durations) and shorten their games or lower their levels; do not remove assertions. Run `npm test` (node suite) once: unchanged count plus any node tests added.
- [ ] **Step 5: Documents.** `CLAUDE.md`: the browser suite section listing the files and what each proves; the rule "after a change to `src/app.js` or `src/page/*`, run `npm run test:browser`". `docs/morning-notes.md`: a "Browser tests" section: what is covered, what was found and fixed while writing them, what is marked `todo` and why, how long it takes.
- [ ] **Step 6: Commit** `Browser tests: failure, keyboard and layout; the suite runs clean twice`.

---

# Part 3: notes for the sibling apps

## Task 8: `docs/for-the-sibling-apps.md`

**Files:** Create `docs/for-the-sibling-apps.md`.

Read-only work in the sibling repos. GoYomi: read files under `C:\dev\claude\go_dojo` directly (do not run its tests, build or server; do not read `node_modules`, `vendor`, `dist`, `nets`). Reversiology: `git -C C:/dev/claude/yomi_trailers/apps/reversiology show upstream/main:<path>` (the checked-out branch there is a trailer fork; `upstream/main` is the real app).

- [ ] **Step 1: Inspect.** For each item in the spec's Part 3 list, find the matching code in each sibling and decide: **same problem** (cite `file:line` and quote the line), **already handled** (cite), **does not apply** (say why), or **not checked** (say what would be needed). Items, in the spec's order: the build's delete guard (`tools/build.js`); the engine-data download deadline and replacing a failed worker (`src/engine-client.js`; GoYomi also has `katago-worker.js` and its loader — check both); the autosave notice and storage accessor (`src/app.js` `save`/`load`); fixture and agreement tests that depend on a time limit (`test/*.test.js`: look for searches with a default `maxTime`/`visits`-by-time whose results are asserted); the browser suite (and that GoYomi needs a visible, GPU-backed Chrome: see `C:\dev\claude\yomi_trailers\trailer\browser.mjs` header); automation hooks (`window.dojo`, `window.reversi`: is there a `settle()`? a tracked timer? a `?fast`? seeded games?); page logic outside `app.js` with node tests (where each sibling keeps its coach scheduling and whether late results are guarded by a token and an in-tree check); grading only from a read that has the played move at full depth (does either engine read only a shortlist deeply? GoYomi's coach reads with KataGo visits — check how a played move outside the top candidates is graded; Reversiology's `analyze` with `all: true` reads every move — check); reasons gated on the shown grade; test helpers importing other test files; a page test that every id used exists; a soak test through the game record; third-party notices in the build output.
- [ ] **Step 2: Write the document.** Structure:
  1. **How to use this document** (for an agent with no other context): the three repos and where they are, that the apps share an ancestry and a file layout, that each item stands alone, and the order to do them in.
  2. **Summary table:** item × app (GoYomi, Reversiology) with one of: same problem / already handled / does not apply / not checked, and a size (small, medium, large).
  3. **One section per item:** what it is; why it matters (the fault or the cost, one or two sentences); where it lives here (files, and the commit hash from `git log` that introduced it); the evidence in each sibling (`file:line` and the quoted line); what porting involves, step by step, including what in that app differs (e.g. GoYomi's two engines, its esbuild-based build if it differs from this app's inliner — check `go_dojo/tools/build.js`); how to prove it worked (the test to add).
  4. **The other direction:** what the siblings have that this app lacks and might want (puzzles, named openings, handicap, GoYomi's coach audit tool, anything else noticed), each in two lines, as a list for the owner. No work is proposed here.
  5. **What was not checked**, plainly.
- [ ] **Step 3: Verify every claim.** Re-open each cited `file:line` and confirm the quoted line is there. A claim that cannot be cited becomes "not checked".
- [ ] **Step 4: Commit** `Notes for the sibling apps: what to take over from this one, with evidence`.

---

# Part 2: splitting `src/app.js`

## Rules for every split task (9–16)

Each task moves one area out of `src/app.js` into `src/page/<name>.js`. The steps are the same every time:

- [ ] **Step A: Read** the area in `src/app.js` and everything that calls into it or is called by it. Write, at the top of the new module, a comment stating what it owns and what it needs from the page.
- [ ] **Step B: Decide the seam.** State stays in one place: the shared `page` object created in `src/app.js` (Task 9 introduces it) holds the live state other modules read (`game`, `settings`, the current `turn`, engines, flags) and the callbacks they call (`render`, `afterChange`, `announce`, `flash`). A module exports a factory `make<Name>(page)` returning its functions, or plain functions taking `page`; choose the one that needs fewer changes at call sites and use the same style in every module. A module never imports another `src/page/*` module's internals; what it needs from another module comes through `page` (e.g. `page.timers.later`).
- [ ] **Step C: Move, do not rewrite.** Cut the functions and their private state across unchanged except for how they reach shared state (`game` → `page.game`). No renames of functions, no behaviour changes, no "while I'm here" fixes; a fault noticed goes in `docs/progress.md`, not in this commit.
- [ ] **Step D: Node tests for what became pure.** If a moved function no longer touches the DOM (or never did), add a node test for it in `test/<name>.test.js` using a fake `page` object. Do not chase coverage of DOM code; the browser suite covers that.
- [ ] **Step E: Verify.** `npm run build` (the inliner must handle the new file and import lines: single-line named imports only); `npm test`; `npm run test:browser` (against the built site, which is Review Focus 5). All green, same counts as before the step plus any tests added.
- [ ] **Step F: Commit** `Page split: <what moved> into src/page/<name>.js`, and append to `docs/progress.md` the line counts of `src/app.js` before and after.

**Stop rule.** If a step cannot be made green within three attempts, or cannot be done without changing behaviour, revert it (`git checkout -- .` back to the last commit), record in `docs/progress.md` what blocked it, and go to the next task. A later task that depended on the reverted one is skipped with the same note.

**The page test.** `test/page.test.js` checks that every id used in `src/app.js` exists in `index.html`; extend it in Task 9 to scan `src/page/*.js` too, so ids that move stay checked.

## Task 9: `src/page/timers.js` and the `page` object

**Files:** Create `src/page/timers.js`, `test/timers.test.js`. Modify `src/app.js`, `test/page.test.js`, `tools/build.js` only if the inliner needs it for the sub-folder.

**Interfaces:**
- Produces `makeTimers({ isFast, onIdle })` → `{ later(ms, fn) → handle, drop(handle), runTimers(), pending() → number, busyWith(promiseOrFlag)?… }`: exactly the functions `src/app.js` has today under its "timers" section (`later`, `drop`, `runTimers`, the `pending` set, `settle`'s waiter list and `idleCheck`), with the same names. Read the section first and list the real names in the module's header comment; this plan does not rename them.
- Produces the `page` object in `src/app.js`: `const page = { get game() {…}, get settings() {…}, … }` with getters over the existing module-level variables, so nothing else in `app.js` has to change yet. Later tasks add to it.

- [ ] **Step 1:** Confirm the build handles `src/page/`: the inliner builds module ids from the path relative to `src/` (as it does for `src/engine/`). Add a trivial `src/page/timers.js` exporting one function, import it from `src/app.js`, `npm run build`, and check `dist/app.js` contains it. If the build fails on the sub-folder, fix the inliner with a test in `test/build.test.js` before going on.
- [ ] **Step 2:** Write `test/timers.test.js` first (failing): with a fake clock injected (`makeTimers({ setTimeout: fake, clearTimeout: fake, … })` if the section uses the globals directly, add those two as optional parameters defaulting to the globals), assert: `later` runs its function after the delay and at once under `isFast()`; `drop` cancels; `runTimers()` runs everything pending now; `settle()`'s promise resolves only when nothing is pending and the `busy` predicate passed in is false; a dropped timer does not keep `settle()` waiting.
- [ ] **Step 3:** Move the section (Steps A–C), make the test pass, extend `test/page.test.js` to scan `src/page/*.js`.
- [ ] **Step 4:** Steps E and F.

## Task 10: `src/page/persist.js`

**Files:** Create `src/page/persist.js`, `test/persist.test.js`. Modify `src/app.js`.

**What moves:** the "persistence" section: `save`, `load`, `readSettings` (and its use of `migrateSettings`), `pathOf`, the not-saved notice state, `exportGame`, `importGame`, the storage handle.

**Node-testable parts:** `readSettings` (given a parsed object and defaults → validated settings), `pathOf`/path restore (given a game tree and a saved path → the node reached, stopping at the deepest that exists and rejecting non-integer elements), and the save payload builder (given a game, the turn's paths and settings → the JSON string). Write tests for these first with small real `Game` objects; include the cases the browser suite's scenario 21 covers (wrong shape, stale path) so they are pinned in node too.

- [ ] Steps A–F.

## Task 11: `src/page/ai-turn.js`

**Files:** Create `src/page/ai-turn.js`. Modify `src/app.js`.

**What moves:** the "AI opponent" section: `cancelAI`, `aiMove`, the AI's cube read and answer, the step animation, `aiToken`/`aiNode` state (exposed to the rest of the page through `page.ai.thinking`/`page.ai.node` getters with the names the rest of `app.js` already uses).

**Risk:** this is where every asynchronous guard lives. Move it byte for byte; after the move, re-read each `await` in the new file and confirm the token check that followed it is still the next statement. The browser scenarios 9, 10, 13, 14 and 28 are the proof; run them first after the move (`npm run test:browser -- test/browser/mind.test.mjs test/browser/cube.test.mjs test/browser/keys.test.mjs`), then the whole suite.

- [ ] Steps A–F (Step D: nothing here is pure; no node test).

## Task 12: `src/page/dice-roll.js`

**Files:** Create `src/page/dice-roll.js`. Modify `src/app.js`.

**What moves:** "the dice in the air": the roll effect, its ticks, `rolling` state, cancel on take-back/new game, reduced-motion check.

**Node-testable part:** the sequence of faces shown for a seed and the timing of ticks, if the effect is written over the timers from Task 9 (it is driven by `later()`): with fake timers, a roll shows `ROLL.ms / ROLL.tick` faces then the real dice, a cancel mid-way shows nothing more and never calls the settle callback, and `isFast()` skips to the result. Write that test first.

- [ ] Steps A–F. Proof scenarios: 11 and 12, then the whole suite.

## Task 13: `src/page/coach-card.js`

**Files:** Create `src/page/coach-card.js`. Modify `src/app.js`.

**What moves:** from the "coach" and "rendering" sections: `renderCoach`, `reasonsFor`, `feedbackNode`/`cubeFeedbackNode`, the verdict and reasons markup, the luck tag, hint (`toggleHint`, `hintsFor`), Their idea (`toggleThreat`, `threatHtml`), Try it instead / Back to my move / Find it yourself (`tryInstead`, `backToMine`, `retry`, `reveal`, `peekAt`, `disarm`), and the coach-off note. The coach queue's wiring (callbacks `onRead`, `onGrade`) stays in `app.js` and calls into this module.

This is the largest move (about 450 lines). If the new file would exceed about 500 lines, split it in this task into `coach-card.js` (rendering the card) and `coach-actions.js` (hint, Their idea, try/back/find), each with its own commit.

- [ ] Steps A–F. Proof scenarios: 17, 18, 19, then the whole suite.

## Task 14: `src/page/review.js`

**Files:** Create `src/page/review.js`, `test/review.test.js`. Modify `src/app.js`.

**What moves:** "game over" and the after-game parts of rendering: `gameOver`, `gameOutcome`, `ladderLevel`, `ladderSentence`, `nextGameNote`, `levelAdvice`, `renderScorePanel`, `keyMomentsHtml`, the totals line.

**Node-testable parts:** `gameOutcome` (given a game and the human side → outcome or null on a tried line), `ladderLevel`/`ladderSentence` (given level, outcome and settings → text), the totals sentence (given `totals()` results → text). Tests first.

- [ ] Steps A–F. Proof scenarios: 5, 6, 15, 16.

## Task 15: `src/page/cube-ui.js`

**Files:** Create `src/page/cube-ui.js`. Modify `src/app.js`.

**What moves:** the Double button's enablement and click, `double`, `answer`, `offer`, `answered`, the take-or-pass dialog (`syncDoubleDlg`, its keys T and P), `cubeHint`, `tryCube`, `cubeEntry` (the cube line in the coach card may instead belong to Task 13's module: put it where its callers are and say so).

- [ ] Steps A–F (no node test: the pure cube logic already lives in `src/cube-flow.js`). Proof scenarios: 13–16.

## Task 16: `src/page/keys.js`

**Files:** Create `src/page/keys.js`, `test/keys.test.js`. Modify `src/app.js`.

**What moves:** the document key handler, the board's `onActivate`/`onCursor` wiring, cursor readouts and prompts (`sayPrompt`, `sayRoll`, `labelBoard`), and the toggle-key table.

**Node-testable part:** the key table as data: a pure function `keyAction(event, context)` → the name of the action to take or null, where `context` is `{ inDialog, target: 'select' | 'input' | 'textarea' | 'button' | 'board' | 'other', aiTurn, repeat }`; if today's handler is one long `if` chain, this task may restructure it into that table plus a dispatch **only if** the browser scenarios 27 and 28 stay green; otherwise move it unchanged and add no node test. Tests first if restructured: every key in the Learn section's keyboard list maps to its action; nothing fires with `repeat: true`; letters with `target: 'select'` map to null; action keys with `aiTurn: true` map to null except Take back.

- [ ] Steps A–F. Proof scenarios: 27, 28, then the whole suite.

## Task 17: What remains, and the hand-over

**Files:** Modify `src/app.js` (comments only), `CLAUDE.md`, `docs/morning-notes.md`, `docs/progress.md`.

- [ ] **Step 1:** Read what is left of `src/app.js` top to bottom. It should be: imports, defaults and constants, the `page` object, engines and coach queue wiring, game flow (`newGame`, `afterChange`, `proceed`, `roll`, `commitPlay`, `takeBack`, `resign`), navigation, the top-level `render` and board rendering, dialogs and controls set-up, boot, and `window.gammon`. Fix its header comment to say so. Record its line count and each `src/page/*.js` module's.
- [ ] **Step 2:** Run everything once more: `npm test`, `npm run build`, `npm run test:browser` twice. Record counts and times.
- [ ] **Step 3:** `CLAUDE.md`: update the module map with `src/page/*` (one line each), the `page` object's role and the rule that page modules get what they need through it. `docs/morning-notes.md`: a section "Browser tests and the page split" for the owner: what was done; the numbers (tests, times, line counts before and after); faults the browser tests found and what was done about each; split steps that were reverted or skipped, with the reason; decisions made on his behalf (every ruling from the run's ledger, with what it costs if wrong); what is left (CI wiring for the browser suite, anything marked `todo`); and a pointer to `docs/for-the-sibling-apps.md`.
- [ ] **Step 4: Commit** `Page split complete: what remains in app.js, and notes for the owner`. Leave the work on branch `tests-and-split`; do not merge.

---

## Self-review notes

- **Spec coverage:** Part 1 runner → Task 1; helpers → Task 2; scenarios 1–6 → Task 2, 7–12 → Task 3, 13–16 → Task 4, 17–19 → Task 5, 20–24 → Task 6, 25–29 and the two-runs criterion → Task 7. Part 3 → Task 8. Part 2 steps 1–8 → Tasks 9–16 in the spec's order; what remains → Task 17. Success criteria → Tasks 7, 8, 17.
- **Order:** the spec puts the sibling notes between the suite and the split; Task 8 sits there.
- **Known soft spots for the executor:** the exact selector of the dice button and of a die's face, the setting name for coach depth, and the real names of the functions in each `app.js` section are read from the code at execution time; each task says where to look and what to add if the page does not expose what a test needs (`gammon.legal()`, `data-face`). Set positions for scenarios 2–4, 13, 14, 16 are built by the executor from the rules and checked with `p.legal()` before use.
