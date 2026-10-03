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
// renderer/GPU children behind, so take the tree by pid. Returns what came of
// it (taskkill's exit status and what it said), for an error that needs it.
export function killTree(child) {
  if (!child || child.pid === undefined || child.exitCode !== null || child.signalCode !== null) return 'already exited';
  if (process.platform === 'win32') {
    try {
      const r = spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, timeout: 10000 });
      const said = String(r.stderr || '').trim() || String(r.stdout || '').trim();
      return `taskkill: ${r.error ? r.error.message : 'status ' + r.status}${said ? ', "' + said.replace(/\s+/g, ' ') + '"' : ''}`;
    } catch (e) { return 'taskkill: ' + e.message; }
  }
  try { child.kill('SIGKILL'); return 'SIGKILL sent'; } catch (e) { return 'SIGKILL: ' + e.message; }
}

// Whether a process is still there, by its pid: signal 0 tests and sends nothing.
// ESRCH is "no such process"; anything else (EPERM, say) means it exists.
export function pidAlive(pid, kill = process.kill.bind(process)) {
  try { kill(pid, 0); return true; } catch (e) { return e.code !== 'ESRCH'; }
}

// fn() (may be async), or LATE once ms have passed; the timer is cleared either way.
const LATE = Symbol('late');
const MAX_TIMER = 2 ** 31 - 1;   // setTimeout fires at once for anything longer
const settleWithin = (fn, ms) => {
  let timer;
  return Promise.race([
    Promise.resolve().then(fn),
    new Promise((r) => { timer = setTimeout(r, Math.min(MAX_TIMER, Math.max(0, ms)), LATE); }),
  ]).finally(() => clearTimeout(timer));
};

export const CONTEXT_MS = 2000;   // context() is most needed when the page hangs: it gets this long

// Polls fn every 100 ms until it returns something truthy, and returns that.
// A try that throws counts as "not yet" (the last error is in the time-out
// message); a try that never settles is cut off at the deadline. `ms` must be
// finite: every wait has a deadline (a negative one allows a single try).
// `context` (may be async) adds a line to the time-out message, e.g. the
// page's state; it gets CONTEXT_MS, and a context that throws or hangs says
// so instead. `fatal` returns a reason to stop at once, e.g. Chrome having exited.
export async function waitFor(fn, what, { ms = 20000, context = null, fatal = null } = {}) {
  if (!Number.isFinite(ms)) throw new TypeError(`waitFor(${what}): ms must be a finite number of milliseconds, not ${ms}`);
  const end = Date.now() + ms;
  let last = null;
  for (;;) {
    const dead = fatal && fatal();
    if (dead) throw new Error(`${dead} (while waiting for ${what})`);
    try {
      const v = await settleWithin(fn, end - Date.now());
      if (v && v !== LATE) return v;
      if (v !== LATE) last = null;
    } catch (e) { last = e; }
    if (Date.now() >= end) {
      let extra = '';
      if (context) {
        try {
          const c = await settleWithin(context, CONTEXT_MS);
          extra = c === LATE ? `context: unavailable (timed out after ${CONTEXT_MS}ms)` : String(c ?? '');
        } catch (e) { extra = 'context: unavailable (' + e.message + ')'; }
      }
      throw new Error('timed out waiting for ' + what
        + (last ? ` (the last try threw: ${last.message})` : '')
        + (extra ? '\n' + extra : ''));
    }
    await sleep(Math.min(100, Math.max(0, end - Date.now())));
  }
}

// Why a session ended, for the calls that fail because it did. cdp.mjs fails
// every call with the FIRST reason it is given, but the first is not always
// the real one: killing Chrome's tree can crash the page's renderer, or close
// the socket, a moment before Node sees the browser exit. So every reason
// given is remembered, a failure carrying any of them (or the socket closing)
// is the session ending, and it is reported as the reason stands once the
// exit has had `settle(graceMs)` to arrive. An exit outranks an earlier reason and keeps it.
// The grace is long (EXIT_GRACE_MS) because it is spent only once something has gone
// wrong: under heavy load Chrome's exit is seen 20 s and more after its renderer crashed,
// and a healthy run never waits on it. Tests inject a short one.
const CLOSED = /^cdp: (connection closed|.* on a socket that is not open)/;
export const EXIT_GRACE_MS = 30000;
export function ending({ settle = async () => {}, graceMs = EXIT_GRACE_MS } = {}) {
  const given = new Set();
  let reason = null, cdp = null;
  const tell = () => { given.add(reason); if (cdp) cdp.fail(new Error(reason)); };
  return {
    reason: () => reason,
    attach(c) { cdp = c; if (reason) tell(); },
    // A crash, a detach, close(): the first reason stands.
    die(msg) { given.add(msg); reason = reason || msg; tell(); },
    // Chrome's exit.
    exit(msg) { reason = reason ? `${msg}, after: ${reason}` : msg; tell(); },
    async why(e) {
      if (!given.has(e.message) && !CLOSED.test(e.message)) throw e;
      await settle(graceMs);
      throw reason && reason !== e.message ? new Error(reason) : e;
    },
  };
}

const STARTUP_MS = 30000;   // Chrome writing DevToolsActivePort, and its page target
const EXIT_MS = 15000;      // Chrome going away after taskkill (a busy machine can take seconds)
const PROFILE_MS = 30000;   // removing the profile after close(): Chrome's processes may hold its files a while (only spent when the first try fails)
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
    // Silent: the game plays sound effects, and a test run should not.
    '--mute-audio',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows',
    `--window-size=${width},${height}`, 'about:blank',
  ];
  const removeProfile = () => {
    try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* tried */ }
  };
  let child;
  try { child = spawn(chrome, args, { stdio: 'ignore' }); } catch (e) { removeProfile(); throw e; }

  let cdp = null, torn = false, gone = false;
  let markGone;
  const exited = new Promise((r) => { markGone = () => { gone = true; r(); }; });
  const end = ending({ settle: (ms) => (gone || torn ? null : within(exited, ms)) });
  const fatal = end.reason;
  const die = end.die;
  child.on('error', (e) => { markGone(); if (!torn) die('Chrome failed to start: ' + e.message); });
  child.on('exit', (code, sig) => { markGone(); if (!torn) end.exit(`Chrome exited (${sig ? 'signal ' + sig : 'code ' + code})`); });

  // Chrome gone: its exit event, or its pid no longer there (checked every
  // 100 ms, in case the event is slow to come); up to ms.
  const untilGone = async (ms) => {
    for (const end = Date.now() + ms; !gone && Date.now() < end;) {
      if (child.pid !== undefined && !pidAlive(child.pid)) { markGone(); break; }
      await within(exited, Math.min(100, Math.max(0, end - Date.now())));
    }
  };
  let killed = 'not killed';   // what the last killTree said, for the error should Chrome stay

  // The part of the teardown that needs no waiting: later calls fail with
  // the reason, the socket closes, the process tree is killed.
  const stop = () => {
    if (torn) return;
    torn = true;
    die('the browser was closed');
    try { if (cdp) cdp.close(); } catch { /* already closed */ }
    killed = killTree(child);
  };
  const unhook = onCleanup(() => { stop(); removeProfile(); });
  let closing = null;
  // Resolves once Chrome is gone and its profile removed. Should Chrome not
  // die, close lets go of it (its handle would hold this process open for
  // good) and throws, rather than hang or say nothing.
  const close = () => closing || (closing = (async () => {
    stop();
    await untilGone(EXIT_MS);
    if (!gone) {
      killed = killTree(child);
      try { child.kill('SIGKILL'); } catch { /* tried */ }
      await untilGone(2000);
    }
    if (!gone) child.unref();
    for (const until = Date.now() + PROFILE_MS; fs.existsSync(profile);) {
      removeProfile();
      if (!fs.existsSync(profile) || Date.now() >= until) break;
      await sleep(500);
    }
    unhook();
    if (!gone) throw new Error(`Chrome (pid ${child.pid}) did not exit when closed; it may still be running (${killed})`);
    if (fs.existsSync(profile)) throw new Error(`could not remove Chrome's profile ${profile}`);
  })());

  // What the page has said lately (exceptions, console.error), for diagnostics.
  const said = [];
  const heard = (s) => { said.push(s); if (said.length > SAID) said.shift(); };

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
    if (!raw) throw new Error(fatal() || `timed out connecting to Chrome's page after ${STARTUP_MS}ms`);
    cdp = {
      ...raw,
      send: (method, params, opts) => raw.send(method, params, opts).catch(end.why),
      evaluate: (expression, opts) => raw.evaluate(expression, opts).catch(end.why),
    };
    end.attach(raw);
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
    // Kills Chrome and nothing else (for the driver's own tests); resolves when it has gone, or
    // after EXIT_MS, with what killTree said (for the error of a test that finds it still there).
    kill: async () => { const said = killTree(child); await within(exited, EXIT_MS); return said; },
  };
}
