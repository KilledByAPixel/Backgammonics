// The page's tracked timers (src/page/timers.js), with a clock of the test's
// own: later, drop, runTimers, and settle's two kinds of waiter.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeTimers } from '../src/page/timers.js';

// A clock that runs only when told to: run(ms) fires every timer due by then.
function fakeClock() {
  let now = 0, next = 1;
  const due = new Map();   // id -> { fn, at }
  return {
    setTimeout: (fn, ms) => { const id = next++; due.set(id, { fn, at: now + ms }); return id; },
    clearTimeout: id => { due.delete(id); },
    run(ms) {
      now += ms;
      for (const [id, t] of [...due].sort((a, b) => a[1].at - b[1].at)) if (t.at <= now && due.delete(id)) t.fn();
    },
    get waiting() { return due.size; },
  };
}

// Everything already queued as a microtask or a promise callback has run.
const flush = () => new Promise(r => setImmediate(r));

// A page as the timers see it: pacing on, nothing else busy, unless a test says otherwise.
function setup(over = {}) {
  const clock = fakeClock();
  const page = { fast: false, busy: false, coachBusy: false, checks: 0, coachIdle: 0 };
  const timers = makeTimers({
    isFast: () => page.fast, isBusy: () => page.busy, isCoachBusy: () => page.coachBusy,
    onCheck: () => { page.checks++; }, onCoachIdle: () => { page.coachIdle++; },
    setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout, ...over,
  });
  return { clock, page, timers };
}

// A promise's state without waiting for it.
function watch(p) {
  const w = { done: false };
  p.then(() => { w.done = true; });
  return w;
}

test('timers: later runs its function after the delay, on the clock', async () => {
  const { clock, timers } = setup();
  let ran = 0;
  timers.later(() => ran++, 100);
  await flush();
  assert.equal(ran, 0, 'not before the delay');
  clock.run(99);
  assert.equal(ran, 0, 'not a moment early');
  clock.run(1);
  assert.equal(ran, 1);
  clock.run(1000);
  assert.equal(ran, 1, 'once');
});

test('timers: under isFast, and for a delay of 0, later runs at once (a microtask), without the clock', async () => {
  const { clock, page, timers } = setup();
  page.fast = true;
  const order = [];
  timers.later(() => order.push('fast'), 5000);
  page.fast = false;
  timers.later(() => order.push('zero'), 0);
  assert.deepEqual(order, [], 'not inside the call');
  assert.equal(clock.waiting, 0, 'the clock is not asked');
  await flush();
  assert.deepEqual(order, ['fast', 'zero']);
});

test('timers: drop cancels a timer; dropping nothing, or a timer twice, is harmless', async () => {
  const { clock, page, timers } = setup();
  let ran = 0;
  const t = timers.later(() => ran++, 100);
  timers.drop(t);
  assert.equal(clock.waiting, 0, 'its clock timer is cleared');
  clock.run(200);
  timers.drop(t);
  timers.drop(null);
  timers.drop(undefined);
  page.fast = true;
  timers.drop(timers.later(() => ran++, 100));   // a fast one, dropped before its microtask
  await flush();
  assert.equal(ran, 0);
});

test('timers: runTimers runs everything pending now, in the order made, and only once', async () => {
  const { clock, timers } = setup();
  const order = [];
  timers.later(() => order.push('a'), 300);
  timers.later(() => order.push('b'), 100);
  const c = timers.later(() => order.push('c'), 200);
  timers.drop(c);
  timers.runTimers();
  assert.deepEqual(order, ['a', 'b']);
  assert.equal(clock.waiting, 0, 'their clock timers are cleared');
  clock.run(1000);
  await flush();
  assert.deepEqual(order, ['a', 'b']);
});

test('timers: a timer made while runTimers runs waits for its own turn', () => {
  const { clock, timers } = setup();
  const order = [];
  timers.later(() => { order.push('a'); timers.later(() => order.push('later'), 50); }, 100);
  timers.runTimers();
  assert.deepEqual(order, ['a']);
  clock.run(50);
  assert.deepEqual(order, ['a', 'later']);
});

test('timers: settle resolves once nothing is pending and the page is not busy', async () => {
  const { clock, page, timers } = setup();
  timers.later(() => {}, 100);
  const s = watch(timers.settle());
  await flush();
  assert.equal(s.done, false, 'a timer is pending');
  clock.run(100);   // the timer runs, then checks
  await flush();
  assert.equal(s.done, true);

  page.busy = true;   // the AI is reading, with no timer pending
  const b = watch(timers.settle());
  await flush();
  assert.equal(b.done, false, 'busy');
  page.busy = false;
  await flush();
  assert.equal(b.done, false, 'nothing has checked again yet');
  timers.idleCheck();
  await flush();
  assert.equal(b.done, true);
});

test('timers: settle with nothing to wait for resolves at once', async () => {
  const { timers } = setup();
  const s = watch(timers.settle());
  await flush();
  assert.equal(s.done, true);
});

test('timers: a dropped timer does not keep settle waiting', async () => {
  const { timers } = setup();
  const t = timers.later(() => {}, 100);
  const s = watch(timers.settle());
  timers.drop(t);
  timers.idleCheck();   // the page checks after whatever dropped it (afterChange, aiStalled …)
  await flush();
  assert.equal(s.done, true);
  // And one asked for after the drop resolves at once.
  timers.drop(timers.later(() => {}, 100));
  const after = watch(timers.settle());
  await flush();
  assert.equal(after.done, true);
});

test('timers: settle({ coach: true }) also waits for the coach, and the coach\'s render is flushed first', async () => {
  const order = [];
  const { clock, page, timers } = setup({ onCoachIdle: () => { page.coachIdle++; order.push('flush'); } });
  page.coachBusy = true;
  timers.settle().then(() => order.push('game'));
  timers.settle({ coach: true }).then(() => order.push('coach'));
  await flush();
  assert.deepEqual(order, ['game'], 'the game does not wait for the coach');
  assert.equal(page.coachIdle, 0);
  page.coachBusy = false;
  timers.later(() => {}, 10);   // a timer pending holds the coach's waiters too
  timers.idleCheck();
  await flush();
  assert.deepEqual(order, ['game']);
  clock.run(10);
  await flush();
  assert.deepEqual(order, ['game', 'flush', 'coach'], 'onCoachIdle ran before they were let go');
  timers.idleCheck();
  assert.equal(page.coachIdle, 1, 'not again with no one waiting');
});

test('timers: every check calls onCheck first, busy or not; a timer checks after its function', async () => {
  const { clock, page, timers } = setup();
  const seen = [];
  timers.later(() => seen.push(`run, checks ${page.checks}`), 10);
  page.busy = true;
  timers.idleCheck();
  assert.equal(page.checks, 1, 'busy still checks');
  clock.run(10);
  assert.deepEqual(seen, ['run, checks 1']);
  assert.equal(page.checks, 2, 'then checks');
  timers.settle();
  assert.equal(page.checks, 3, 'settle checks');
});
