// The dice in the air (src/page/dice-roll.js), over the real tracked timers
// (src/page/timers.js) with a clock of the test's own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeTimers } from '../src/page/timers.js';
import { makeDiceRoll, ROLL } from '../src/page/dice-roll.js';
import { rng } from '../src/dice.js';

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

// A page as the roll effect sees it: pacing on, unless a test says otherwise.
// shown: every pair of faces drawn (render, renderBoard), in order.
function setup() {
  const clock = fakeClock();
  const page = { fast: false, renders: 0, boards: 0, shown: [], settled: [] };
  const timers = makeTimers({
    isFast: () => page.fast, isBusy: () => false, isCoachBusy: () => false,
    onCheck: () => {}, onCoachIdle: () => {},
    setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout,
  });
  const draw = () => { if (dice.rolling) page.shown.push([...dice.rolling.faces]); };
  const dice = makeDiceRoll({
    vars: { get fast() { return page.fast; } },
    later: timers.later, drop: timers.drop,
    render: () => { page.renders++; draw(); },
    renderBoard: () => { page.boards++; draw(); },
  });
  // The settle callback: records whether the dice were still in the air when it ran.
  const settled = () => page.settled.push({ rolling: dice.rolling });
  return { clock, page, timers, dice, settled };
}

// The passing faces come from Math.random (never the dice's own generator): a seed of the test's for it.
function withRandom(seed, fn) {
  const real = Math.random;
  Math.random = rng(seed);
  try { return fn(); } finally { Math.random = real; }
}

// A whole roll, one millisecond at a time: the faces shown, and when it settled.
function wholeRoll(side = 1) {
  const t = setup();
  let at = null, elapsed = 0;
  assert.equal(t.dice.rollEffect(side, () => { at = elapsed; t.settled(); }), true, 'the effect started');
  while (elapsed < ROLL.ms * 2) { elapsed++; t.clock.run(1); }
  return { ...t, at };
}

test('dice roll: a roll shows ROLL.ms / ROLL.tick new faces, then settles once, on the clock', () => {
  const t = setup();
  assert.equal(t.dice.rolling, null, 'nothing in the air at first');
  assert.equal(t.dice.rollEffect(2, t.settled), true);
  assert.equal(t.dice.rolling.side, 2, 'on the roller\'s half');
  assert.equal(t.page.renders, 1, 'the first faces drawn at once, with the whole page');
  assert.equal(t.page.shown.length, 1);
  for (let ms = 1; ms < ROLL.ms; ms++) {
    t.clock.run(1);
    assert.equal(t.page.boards, Math.floor(ms / ROLL.tick), `${ms} ms: a new pair every ${ROLL.tick} ms`);
    assert.ok(t.dice.rolling, `${ms} ms: still in the air`);
  }
  assert.equal(t.page.settled.length, 0, 'not settled a moment early');
  t.clock.run(1);
  assert.equal(t.page.settled.length, 1, `settled at ${ROLL.ms} ms`);
  assert.equal(t.page.settled[0].rolling, null, 'the dice are down when the caller puts the roll on the record');
  assert.equal(t.page.boards, Math.floor(ROLL.ms / ROLL.tick), 'ROLL.ms / ROLL.tick new faces');
  assert.equal(t.page.renders, 1, 'the effect draws the whole page once only (the caller draws the roll)');
  assert.equal(t.clock.waiting, 0, 'nothing left on the clock');
  t.clock.run(ROLL.ms * 4);
  assert.equal(t.page.settled.length, 1, 'once');
  assert.equal(t.page.boards, Math.floor(ROLL.ms / ROLL.tick), 'nothing drawn after');
});

test('dice roll: each pair shown is two faces from 1 to 6, each die unlike its face before; the same seed, the same faces', () => {
  const a = withRandom(7, () => wholeRoll());
  const b = withRandom(7, () => wholeRoll());
  assert.equal(a.at, ROLL.ms);
  assert.equal(a.page.shown.length, 1 + Math.floor(ROLL.ms / ROLL.tick), 'the first pair and every new one');
  for (const [i, pair] of a.page.shown.entries()) {
    assert.ok(pair.length === 2 && pair.every(v => Number.isInteger(v) && v >= 1 && v <= 6), `pair ${i}: ${pair}`);
    if (i) assert.ok(pair[0] !== a.page.shown[i - 1][0] && pair[1] !== a.page.shown[i - 1][1], `pair ${i} changes both dice: ${a.page.shown[i - 1]} then ${pair}`);
  }
  assert.deepEqual(b.page.shown, a.page.shown, 'repeatable for a seed');
  const c = withRandom(8, () => wholeRoll());
  assert.notDeepEqual(c.page.shown, a.page.shown, 'another seed, other faces');
});

test('dice roll: cancelRoll mid-way shows nothing more and never settles', () => {
  const t = setup();
  t.dice.rollEffect(1, t.settled);
  t.clock.run(ROLL.ms / 2);
  const boards = t.page.boards;
  assert.ok(boards > 0, 'faces changed before the cancel');
  t.dice.cancelRoll();
  assert.equal(t.dice.rolling, null, 'nothing in the air');
  assert.equal(t.clock.waiting, 0, 'its timers are dropped');
  t.clock.run(ROLL.ms * 4);
  assert.equal(t.page.boards, boards, 'no face after the cancel');
  assert.equal(t.page.settled.length, 0, 'the settle callback never runs');
  t.dice.cancelRoll();   // nothing in the air: does nothing
  assert.equal(t.page.settled.length, 0);
});

test('dice roll: settle() waits for the dice, and step() (runTimers) brings them down at once', async () => {
  const t = setup();
  let done = false;
  t.dice.rollEffect(1, t.settled);
  t.timers.settle().then(() => { done = true; });
  await new Promise(r => setImmediate(r));
  assert.equal(done, false, 'settle() waits while the dice are in the air');
  t.timers.runTimers();
  await new Promise(r => setImmediate(r));
  assert.equal(t.page.settled.length, 1, 'settled once');
  assert.equal(t.dice.rolling, null);
  assert.equal(done, true, 'and settle() lets go');
  t.clock.run(ROLL.ms * 4);
  assert.equal(t.page.settled.length, 1, 'once');
});

test('dice roll: with pacing off (isFast) or reduced motion nothing starts, and the caller settles at once', () => {
  const t = setup();
  t.page.fast = true;
  assert.equal(t.dice.rollEffect(1, t.settled), false, '?fast: skipped');
  assert.equal(t.dice.rolling, null);
  assert.equal(t.page.renders + t.page.boards, 0, 'nothing drawn');
  assert.equal(t.page.settled.length, 0, 'the effect does not settle: the caller does');
  t.page.fast = false;
  const had = Object.getOwnPropertyDescriptor(globalThis, 'matchMedia');
  globalThis.matchMedia = q => ({ matches: q === '(prefers-reduced-motion: reduce)' });
  try {
    assert.equal(t.dice.rollEffect(1, t.settled), false, 'reduced motion: skipped');
    assert.equal(t.dice.rolling, null);
    assert.equal(t.clock.waiting, 0, 'nothing on the clock');
  } finally {
    if (had) Object.defineProperty(globalThis, 'matchMedia', had); else delete globalThis.matchMedia;
  }
  assert.equal(t.dice.rollEffect(1, t.settled), true, 'motion allowed again: it runs');
});
