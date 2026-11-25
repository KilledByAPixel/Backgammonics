// What the browser tests use to play: a page of the game, with real clicks and
// keys (Input.dispatchMouseEvent / dispatchKeyEvent, not element.click()), and
// waits that always have a deadline whose error carries the page's state and
// what it logged.
import { launch, waitFor } from './chrome.mjs';

const URL = process.env.GAMMON_URL;
if (!URL) throw new Error('GAMMON_URL is not set: run the browser tests with `npm run test:browser`');

const WAIT_MS = 20000;
// The dice waiting to be rolled (view.js: the "Roll the dice" button, drawn while state.rollable).
export const DICE = 'g.roll-dice[role="button"] rect.roll-hit';
const ALIVE = '!!(window.gammon && window.gammon.game)';
const RECORD = `(() => {
  const kinds = {}; let nodes = 0;
  const walk = n => { nodes++; kinds[n.kind] = (kinds[n.kind] || 0) + 1; n.children.forEach(walk); };
  walk(gammon.game.root);
  return { nodes, kinds, at: gammon.game.current.id };
})()`;
const BLOCK_STORAGE = `Object.defineProperty(window, 'localStorage', { configurable: true,
  get() { throw new DOMException("Failed to read the 'localStorage' property from 'Window': Access is denied for this document.", 'SecurityError'); } });`;
// Workers refused, as by a strict content policy: making one throws.
const NO_WORKERS = `window.Worker = class { constructor() { throw new DOMException('Workers are not allowed here', 'SecurityError'); } };`;

// One Chrome for a test file; open() (or withPage) gives each test a fresh page.
export async function openBrowser() {
  const b = await launch({ chrome: process.env.CHROME });
  const { cdp } = b;
  // Every call into the page has a deadline (a test may pass a longer one).
  const ev = (expr, opts) => cdp.evaluate(expr, { timeout: WAIT_MS, ...opts });
  const send = (method, params) => cdp.send(method, params, { timeout: WAIT_MS });

  // The page's console errors and exceptions since the last open(). Kept here,
  // not read from b.said(): that holds only the last 20, so counting from an
  // index into it stops working once a file has heard 20.
  let log = [];
  cdp.on('Runtime.exceptionThrown', e => {
    const d = e.exceptionDetails || {};
    log.push('exception: ' + ((d.exception && d.exception.description) || d.text || 'unknown').split('\n')[0]);
  });
  cdp.on('Runtime.consoleAPICalled', e => {
    if (e.type === 'error') log.push('console.error: ' + e.args.map(a => a.value ?? a.description ?? '').join(' ').split('\n')[0]);
  });
  // The browser's own errors: a resource that failed to load (a 404), for one.
  cdp.on('Log.entryAdded', ({ entry }) => {
    if (entry.level === 'error') log.push(`${entry.source} error: ${entry.text.split('\n')[0]}${entry.url ? ' (' + entry.url + ')' : ''}`);
  });
  await send('Log.enable');
  const said = () => log.length ? `the page said:\n  ${log.join('\n  ')}` : 'the page logged no errors';

  // Navigates and waits for the new document to have loaded. The old one is
  // marked first, so a reload of the same address is not mistaken for done.
  const goto = async url => {
    await ev('window.__gammonLeaving = true');
    const r = await send('Page.navigate', { url });
    if (r.errorText) throw new Error(`navigate ${url}: ${r.errorText}`);
    await waitFor(() => ev('!window.__gammonLeaving && document.readyState === "complete"'), `${url} to load`, { context: () => `loading ${url}\n${said()}` });
  };

  // The script that blocks storage in every document of the last open({ blockStorage }),
  // reloads included; the next open() takes it away.
  let blockers = [];

  // The safety net: the last page opened, whose check (done()) has not run yet.
  // A test that forgets done() still fails: the check runs on the next open()
  // (which then fails, naming the page it is about) or on close() (the file's
  // after hook, which then fails the file).
  let unchecked = null;
  const checkForgotten = when => {
    const p = unchecked;
    unchecked = null;
    if (!p) return;
    try { p.done(); } catch (e) {
      throw new Error(`a page opened earlier was never checked with done() (found ${when}): ${e.message}`, { cause: e });
    }
  };

  async function open({ query = '?fast', storage = null, expectErrors = false, viewport = null, blockStorage = false, noWorkers = false } = {}) {
    checkForgotten('at the next open()');
    for (const identifier of blockers) await send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
    blockers = [];
    const block = async source => { blockers.push((await send('Page.addScriptToEvaluateOnNewDocument', { source })).identifier); };
    if (viewport) await send('Emulation.setDeviceMetricsOverride', { width: viewport.width, height: viewport.height, deviceScaleFactor: 1, mobile: !!viewport.mobile });
    else await send('Emulation.clearDeviceMetricsOverride');
    if (blockStorage) {
      if (storage) throw new Error('open: storage and blockStorage do not go together (the page could not read it)');
      // Site data blocked: reading `localStorage` throws, as Chrome's does, before any of the page's scripts run.
      await block(BLOCK_STORAGE);
    } else {
      // The same origin without the game's code: clear its storage, and set what the test brings.
      // (A file served as text: the server sends LICENSE, having no extension, as a download, which aborts the navigation.)
      await goto(URL + 'THIRD_PARTY_NOTICES.txt');
      await ev(`localStorage.clear(); for (const [k, v] of Object.entries(${JSON.stringify(storage || {})})) localStorage.setItem(k, v);`);
    }
    if (noWorkers) await block(NO_WORKERS);
    log = [];
    await goto(URL + query);

    // What a time-out message carries: the game's state and what the page logged.
    const context = async () => `state: ${JSON.stringify(await ev('window.gammon ? gammon.state() : null', { timeout: 5000 }).catch(e => 'unreadable (' + e.message + ')'))}\n${said()}`;
    const started = what => waitFor(() => ev(ALIVE), what, { context });
    await started('the game to start');

    const p = {
      eval: (expr, opts) => ev(expr, opts),
      state: () => ev('gammon.state()'),
      errors: () => log.slice(),
      // Polls a page expression until it is truthy (and returns it), with a deadline.
      until: (expr, what, { ms = 20000 } = {}) => waitFor(() => ev(expr), what, { ms, context }),
      // The same, but checked in the page itself between every two of its tasks, not every
      // 100 ms from here: for a state that lasts a moment only (the dice in the air), which a
      // busy machine's round trips could miss. An expression with an action in it acts in the
      // same task that saw the state. Not awaited at once, it can be armed before a click.
      async when(expr, what, { ms = 20000 } = {}) {
        const v = await ev(`new Promise((ok, no) => { const end = Date.now() + ${ms};
          const f = () => { try { const v = (${expr}); if (v || Date.now() > end) ok(v || null); else setTimeout(f, 0); } catch (e) { no(e); } };
          f(); })`, { timeout: ms + 5000 })
          .catch(async e => { throw new Error(`waiting in the page for ${what}: ${e.message}\n${await context()}`); });
        if (!v) throw new Error(`timed out waiting in the page for ${what}\n${await context()}`);
        return v;
      },
      // What a time-out message carries (the game's state and what the page logged), for a test's own errors.
      context,

      async settle({ coach = false, ms = 20000 } = {}) {
        await ev(`gammon.settle(${coach ? '{ coach: true }' : ''})`, { timeout: ms })
          .catch(async e => { throw new Error(`settle${coach ? ' (with the coach)' : ''}: ${e.message}\n${await context()}`); });
      },

      // The centre of an element on screen, and whether a click there reaches it (nothing on top).
      async point(selector) {
        const r = await ev(`(() => {
          const e = document.querySelector(${JSON.stringify(selector)});
          if (!e) return null;
          const b = e.getBoundingClientRect(), x = b.x + b.width / 2, y = b.y + b.height / 2;
          const top = document.elementFromPoint(x, y);
          return { x, y, w: b.width, h: b.height, reaches: !!top && (top === e || e.contains(top)),
            over: top ? top.tagName + (top.getAttribute('class') ? '.' + top.getAttribute('class').split(' ').join('.') : '') : 'nothing' };
        })()`);
        if (!r || !r.w || !r.h) throw new Error(`nothing to click at ${selector}${r ? ' (it has no size: hidden?)' : ''}\n${await context()}`);
        if (!r.reaches) throw new Error(`a click at ${selector} would land on ${r.over} instead\n${await context()}`);
        return r;
      },
      // A click at a point on screen, whatever is there now (clickCount 2: the second click of a double click).
      async clickAt(at, clickCount = 1) { for (const [m, q] of mouseClick(at, clickCount)) await send(m, q); },
      // Inputs sent in one burst, none waiting for the one before to be answered (the
      // browser still handles them in order): for a key that must land inside a short
      // pause after a click. burst(mouseClick(at), keystroke('Backspace')).
      async burst(...inputs) { await Promise.all(inputs.flat().map(([m, q]) => send(m, q))); },
      // Returns the point clicked, for a second click at the same place.
      async clickSel(selector) {
        await ev(`(e => e && e.scrollIntoView({ block: 'center' }))(document.querySelector(${JSON.stringify(selector)}))`);
        const at = await p.point(selector);
        await p.clickAt(at);
        return at;
      },
      // A finger's tap at an element's centre (scrolled into view, refused when something
      // covers it): the page's pointer events have pointerType 'touch', and Chrome makes the click.
      async tap(selector) {
        await ev(`(e => e && e.scrollIntoView({ block: 'center' }))(document.querySelector(${JSON.stringify(selector)}))`);
        const at = await p.point(selector);
        for (const [m, q] of touchTap(at)) await send(m, q);
        return at;
      },
      click: slot => p.clickSel(`rect.hit[data-slot="${slot}"]`),
      clickDice: () => p.clickSel(DICE),

      async press(key, opts) { for (const [m, q] of keystroke(key, opts)) await send(m, q); },

      text: selector => ev(`(document.querySelector(${JSON.stringify(selector)}) || { innerText: '' }).innerText`),
      visible: selector => ev(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return false; const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && getComputedStyle(e).visibility !== 'hidden'; })()`),
      count: selector => ev(`document.querySelectorAll(${JSON.stringify(selector)}).length`),
      storage: () => ev('Object.fromEntries(Object.keys(localStorage).map(k => [k, localStorage.getItem(k)]))'),
      // The game record: how many nodes of each kind, and the id of the node it stands at.
      record: () => ev(RECORD),
      async reload() { await goto(URL + query); await started('the game to start after a reload'); },

      async newGame(opts = {}) {
        await ev(`gammon.newGame(${JSON.stringify(opts)})`);
        await p.settle();
      },
      // The legal plays of the roll on the board, for the side to move (gammon.legal() in app.js):
      // [{ text, slots: [[fromSlot, toSlot], …], after: [state().steps once each step is made] }].
      legal: () => ev('gammon.legal()'),

      // The player's turn by clicks: the dice if they may roll, then play number `pick` of
      // the roll, a click on each step's checker and then on its ring. A roll with one legal
      // play or none needs no click (the page makes it). Settles before and after.
      async playTurn({ pick = 0, ms = 20000 } = {}) {
        await p.settle({ ms });
        let s = await p.state();
        if (s.over || s.mustAnswer) throw new Error(`playTurn: nothing to play (${s.over ? 'the game is over' : 'a double waits for an answer'})\n${await context()}`);
        if (s.canRoll) { await p.clickDice(); await p.settle({ ms }); s = await p.state(); }
        if (!s.movable.length) return;   // the AI's turn, or the roll played itself
        const play = (await p.legal())[pick];
        if (!play) throw new Error(`playTurn: there is no play number ${pick}\n${await context()}`);
        const at = await p.eval('gammon.game.current.id');
        for (let k = 0; k < play.slots.length; k++) {
          const [from, to] = play.slots[k], last = k === play.slots.length - 1, had = (await p.state()).steps;
          await p.click(from);
          if ((await p.state()).steps !== had || !(await p.count('.l-targets .selected'))) {
            throw new Error(`playTurn: the click on ${from} (step ${k + 1} of ${play.text}) did not pick a checker up\n${await context()}`);
          }
          await p.click(to);
          // The step is on the board; the last one may already have been made into the play (?fast).
          const made = await p.eval(`gammon.state().steps === ${JSON.stringify(play.after[k])}${last ? ` || gammon.game.current.id !== ${at}` : ''}`);
          if (!made) throw new Error(`playTurn: the click on ${to} (step ${k + 1} of ${play.text}) did not make ${play.after[k]}\n${await context()}`);
        }
        await p.settle({ ms });
      },

      // The check every test makes, in a `finally` (or through withPage): the page must not
      // have logged an error it did not expect. Forgotten, the next open() or close() makes it.
      // earlier: an error the test has already failed with; a failing check then throws one
      // error that carries both, the earlier one first, instead of replacing it.
      done(earlier) {
        if (unchecked === p) unchecked = null;
        if (expectErrors || !log.length) return;
        const reported = `the page reported errors:\n  ${log.join('\n  ')}`;
        if (earlier === undefined) throw new Error(reported);
        throw new Error(`${earlier instanceof Error ? earlier.message : earlier}\n\nand besides, ${reported}`, { cause: earlier });
      },
    };
    unchecked = p;
    return p;
  }

  // A test's page: opens it, runs body(p), then makes the check. When the body
  // fails and the check does too, the error carries both messages, the body's first.
  async function withPage(opts, body) {
    const p = await open(opts);
    try { await body(p); } catch (e) { p.done(e); throw e; }
    p.done();
  }

  // Closes Chrome, after the check of a page whose done() was forgotten.
  async function close() {
    try { checkForgotten('at close()'); } finally { await b.close(); }
  }
  return { open, withPage, close };
}

// The protocol messages of one input, as [method, params]: a left click at a point, and a
// key pressed (held: a second keydown that is an auto-repeat, as a held key gives).
export const mouseClick = ({ x, y }, clickCount = 1) => [
  ['Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }],
  ...['mousePressed', 'mouseReleased'].map(type => ['Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount }]),
];
// A tap of one finger at a point: a touch put down and lifted.
export const touchTap = ({ x, y }) => [
  ['Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }],
  ['Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }],
];
export function keystroke(key, { hold = false } = {}) {
  const k = KEYS[key] || { key, code: 'Key' + key.toUpperCase(), windowsVirtualKeyCode: key.toUpperCase().charCodeAt(0), text: key };
  return [
    ['Input.dispatchKeyEvent', { type: 'keyDown', ...k }],
    ...(hold ? [['Input.dispatchKeyEvent', { type: 'keyDown', ...k, autoRepeat: true }]] : []),
    ['Input.dispatchKeyEvent', { type: 'keyUp', ...k }],
  ];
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
