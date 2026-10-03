// A headless Chrome for the browser tests, driven over the DevTools protocol
// (cdp.mjs). Adapted from the trailer rig (yomi_trailers/trailer/browser.mjs).
//
// A test run must never hang or strand Chrome: the child carries an 'error'
// listener, Chrome dying fails every call at once with the reason, every wait
// has a deadline whose error says what was waited for, and Ctrl+C / Ctrl+Break
// / SIGTERM / process exit run the same teardown as close().
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { connect } from './cdp.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// p, or nothing after ms; the timer does not outlive p (it would hold the process open).
const within = (p, ms) => {
  let timer;
  return Promise.race([p, new Promise((r) => { timer = setTimeout(r, ms); })]).finally(() => clearTimeout(timer));
};

// Where Chrome usually is. CHROME (the environment) comes first, used only if
// the file exists; GAMMON_NO_DEFAULT_CHROME skips the usual places (tests).
export function findChrome({ env = process.env, exists = fs.existsSync, platform = process.platform } = {}) {
  if (env.CHROME && exists(env.CHROME)) return env.CHROME;
  if (env.GAMMON_NO_DEFAULT_CHROME) return null;
  const places = {
    win32: [
      'C:/Program Files/Google/Chrome/Application/chrome.exe',
      'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
      ...(env.LOCALAPPDATA ? [`${env.LOCALAPPDATA}/Google/Chrome/Application/chrome.exe`] : []),
    ],
    darwin: ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'],
    linux: ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'],
  }[platform] || [];
  return places.find((p) => exists(p)) || null;
}

// ---- teardown on signals -------------------------------------------------
// Cleanups are SYNCHRONOUS so a signal handler can run them all and exit.
const cleanups = new Set();
let signalsHooked = false;
const runCleanups = () => {
  for (const f of [...cleanups].reverse()) { try { f(); } catch { /* best effort */ } }
  cleanups.clear();
};
export function onCleanup(fn) {
  if (!signalsHooked) {
    signalsHooked = true;
    for (const sig of ['SIGINT', 'SIGTERM', 'SIGBREAK', 'SIGHUP']) {
      process.on(sig, () => {
        try { console.error(`[browser tests] ${sig}: closing Chrome`); } catch { /* stderr may be gone */ }
        runCleanups();
        process.exit(130);
      });
    }
    process.on('exit', runCleanups);
    for (const s of [process.stdout, process.stderr]) s.on('error', () => {});
  }
  cleanups.add(fn);
  return () => cleanups.delete(fn);
}

// kill() only signals the top process; on Windows that leaves Chrome's
// renderer/GPU children behind, so take the tree by pid.
export function killTree(child) {
  if (!child || child.pid === undefined || child.exitCode !== null || child.signalCode !== null) return;
  if (process.platform === 'win32') {
    try { spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true, timeout: 10000 }); } catch { /* best effort */ }
  } else {
    try { child.kill('SIGKILL'); } catch { /* already gone */ }
  }
}

// Polls fn every 100 ms until it returns something truthy, and returns that.
// A try that throws counts as "not yet" (the last error is in the time-out
// message); a try that never settles is cut off at the deadline. `context`
// (may be async) adds a line to the time-out message, e.g. the page's state;
// `fatal` returns a reason to stop at once, e.g. Chrome having exited.
const LATE = Symbol('late');
export async function waitFor(fn, what, { ms = 20000, context = null, fatal = null } = {}) {
  const end = Date.now() + ms;
  let last = null;
  for (;;) {
    const dead = fatal && fatal();
    if (dead) throw new Error(`${dead} (while waiting for ${what})`);
    let timer;
    try {
      const v = await Promise.race([
        Promise.resolve().then(fn),
        new Promise((r) => { timer = setTimeout(r, Math.max(0, end - Date.now()), LATE); }),
      ]);
      if (v && v !== LATE) return v;
      if (v !== LATE) last = null;
    } catch (e) { last = e; } finally { clearTimeout(timer); }
    if (Date.now() >= end) {
      let extra = '';
      if (context) { try { extra = String((await context()) ?? ''); } catch (e) { extra = 'context: ' + e.message; } }
      throw new Error('timed out waiting for ' + what
        + (last ? ` (the last try threw: ${last.message})` : '')
        + (extra ? '\n' + extra : ''));
    }
    await sleep(Math.min(100, Math.max(0, end - Date.now())));
  }
}

const STARTUP_MS = 30000;   // Chrome writing DevToolsActivePort, and its page target
const EXIT_MS = 5000;       // Chrome going away after taskkill / SIGKILL
const SAID = 20;            // console errors and exceptions kept for said()

// The DevTools port is always 0: Chrome picks a free one and writes it to
// <profile>/DevToolsActivePort, so the driver only ever talks to the Chrome it launched.
export async function launch({ chrome, headless = true, width = 1280, height = 900 } = {}) {
  if (!chrome) throw new Error('launch: no Chrome given (findChrome() found none)');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'gammon-chrome-'));
  const args = [
    ...(headless ? ['--headless=new'] : []),
    '--remote-debugging-port=0', `--user-data-dir=${profile}`,
    '--no-first-run', '--no-default-browser-check',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows',
    `--window-size=${width},${height}`, 'about:blank',
  ];
  const child = spawn(chrome, args, { stdio: 'ignore' });

  let fatalMsg = null, cdp = null, torn = false, gone = false;
  const fatal = () => fatalMsg;
  const die = (msg) => { fatalMsg = fatalMsg || msg; if (cdp) cdp.fail(new Error(fatalMsg)); };
  let markGone;
  const exited = new Promise((r) => { markGone = () => { gone = true; r(); }; });
  child.on('error', (e) => { markGone(); if (!torn) die('Chrome failed to start: ' + e.message); });
  // Chrome exiting outranks a reason seen on the way: killing the tree can
  // crash the page's renderer a moment before the browser itself goes.
  child.on('exit', (code, sig) => {
    markGone();
    if (torn) return;
    const msg = `Chrome exited (${sig ? 'signal ' + sig : 'code ' + code})`;
    fatalMsg = fatalMsg ? `${msg}, after: ${fatalMsg}` : msg;
    if (cdp) cdp.fail(new Error(fatalMsg));
  });

  const removeProfile = () => {
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* tried */ }
  };
  // The part of the teardown that needs no waiting: later calls fail with
  // the reason, the socket closes, the process tree is killed.
  const stop = () => {
    if (torn) return;
    torn = true;
    die('the browser was closed');
    try { if (cdp) cdp.close(); } catch { /* already closed */ }
    killTree(child);
  };
  const unhook = onCleanup(() => { stop(); removeProfile(); });
  let closing = null;
  // Resolves once Chrome is gone and its profile removed. Should Chrome not
  // die, close lets go of it (its handle would hold this process open for
  // good) and throws, rather than hang or say nothing.
  const close = () => closing || (closing = (async () => {
    stop();
    await within(exited, EXIT_MS);
    if (!gone) { try { child.kill('SIGKILL'); } catch { /* tried */ } await within(exited, 2000); }
    if (!gone) child.unref();
    for (let k = 0; k < 5 && fs.existsSync(profile); k++) { removeProfile(); if (fs.existsSync(profile)) await sleep(500); }
    unhook();
    if (!gone) throw new Error(`Chrome (pid ${child.pid}) did not exit when closed; it may still be running`);
    if (fs.existsSync(profile)) throw new Error(`could not remove Chrome's profile ${profile}`);
  })());

  // What the page has said lately (exceptions, console.error), for diagnostics.
  const said = [];
  const heard = (s) => { said.push(s); if (said.length > SAID) said.shift(); };

  // A call that failed because the session ended reports why it ended, as
  // it stands once Chrome's exit is known: the socket closing or the renderer
  // crashing can come a moment before Node sees the exit, so give that a moment.
  const why = async (e) => {
    const ended = e.message === fatalMsg || /^cdp: (connection closed|.* on a socket that is not open)/.test(e.message);
    if (!ended) throw e;
    if (!gone && !torn) await within(exited, 1000);
    throw fatalMsg && fatalMsg !== e.message ? new Error(fatalMsg) : e;
  };

  try {
    const devPort = await waitFor(() => {
      const f = path.join(profile, 'DevToolsActivePort');
      if (!fs.existsSync(f)) return null;
      const n = +fs.readFileSync(f, 'utf8').split(/\r?\n/)[0];
      return n > 0 ? n : null;
    }, 'Chrome to write DevToolsActivePort', { ms: STARTUP_MS, fatal });
    const target = await waitFor(async () => {
      const list = await (await fetch(`http://127.0.0.1:${devPort}/json/list`, { signal: AbortSignal.timeout(2000) })).json();
      return list.find((t) => t.type === 'page');
    }, 'a page target', { ms: STARTUP_MS, fatal });
    const raw = await within(connect(target.webSocketDebuggerUrl), STARTUP_MS);
    if (!raw) throw new Error(fatalMsg || `timed out connecting to Chrome's page after ${STARTUP_MS}ms`);
    cdp = {
      ...raw,
      send: (method, params, opts) => raw.send(method, params, opts).catch(why),
      evaluate: (expression, opts) => raw.evaluate(expression, opts).catch(why),
    };
    if (fatalMsg) raw.fail(new Error(fatalMsg));
    raw.on('Inspector.targetCrashed', () => die('the page renderer crashed (Inspector.targetCrashed)'));
    raw.on('Inspector.detached', (p) => die(`DevTools detached from the page: ${p.reason}`));
    raw.on('Runtime.exceptionThrown', (p) => {
      const d = p.exceptionDetails || {};
      heard('exception: ' + ((d.exception && d.exception.description) || d.text || 'unknown').split('\n')[0]);
    });
    raw.on('Runtime.consoleAPICalled', (p) => {
      if (p.type !== 'error') return;
      heard('console.error: ' + p.args.map((a) => a.value ?? a.description ?? '').join(' ').split('\n')[0]);
    });
    await cdp.send('Inspector.enable', {}, { timeout: STARTUP_MS });
    await cdp.send('Page.enable', {}, { timeout: STARTUP_MS });
    await cdp.send('Runtime.enable', {}, { timeout: STARTUP_MS });
  } catch (e) {
    try { await close(); } catch (c) { e.message += '; and ' + c.message; }
    throw e;
  }

  return {
    cdp,
    said: () => said.slice(),
    close,
    alive: () => !gone,
    // Kills Chrome and nothing else (for the driver's own tests); resolves when it has gone.
    kill: async () => { killTree(child); await within(exited, EXIT_MS); },
  };
}
