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
    get now() { return now; },
  };
}

// A page as the roll effect sees it: pacing on, unless a test says otherwise.
// shown: every frame drawn (render, renderBoard), in order: the dice, the spins, t.
function setup() {
  const clock = fakeClock();
  const page = { fast: false, renders: 0, boards: 0, shown: [], settled: [] };
  const timers = makeTimers({
    isFast: () => page.fast, isBusy: () => false, isCoachBusy: () => false,
    onCheck: () => {}, onCoachIdle: () => {},
    setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout,
  });
  const draw = () => { if (dice.rolling) { const r = dice.rolling; page.shown.push({ dice: [...r.dice], spins: r.spins, t: r.t }); } };
  const dice = makeDiceRoll({
    vars: { get fast() { return page.fast; } },
    later: timers.later, drop: timers.drop,
    render: () => { page.renders++; draw(); },
    renderBoard: () => { page.boards++; draw(); },
    now: () => clock.now,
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
  assert.equal(t.dice.rollEffect(side, [6, 3], () => { at = elapsed; t.settled(); }), true, 'the effect started');
  while (elapsed < ROLL.ms * 2) { elapsed++; t.clock.run(1); }
  return { ...t, at };
}

test('dice roll: a roll draws ROLL.ms / ROLL.tick frames, then settles once, on the clock', () => {
  const t = setup();
  assert.equal(t.dice.rolling, null, 'nothing in the air at first');
  assert.equal(t.dice.rollEffect(2, [6, 3], t.settled), true);
  assert.equal(t.dice.rolling.side, 2, 'on the roller\'s half');
  assert.equal(t.page.renders, 1, 'the first frame drawn at once, with the whole page');
  assert.equal(t.page.shown.length, 1);
  for (let ms = 1; ms < ROLL.ms; ms++) {
    t.clock.run(1);
    assert.equal(t.page.boards, Math.floor(ms / ROLL.tick), `${ms} ms: a frame every ${ROLL.tick} ms`);
    assert.ok(t.dice.rolling, `${ms} ms: still in the air`);
  }
  assert.equal(t.page.settled.length, 0, 'not settled a moment early');
  t.clock.run(1);
  assert.equal(t.page.settled.length, 1, `settled at ${ROLL.ms} ms`);
  assert.equal(t.page.settled[0].rolling, null, 'the dice are down when the caller puts the roll on the record');
  assert.equal(t.page.boards, Math.floor(ROLL.ms / ROLL.tick), 'ROLL.ms / ROLL.tick frames');
  assert.equal(t.page.renders, 1, 'the effect draws the whole page once only (the caller draws the roll)');
  assert.equal(t.clock.waiting, 0, 'nothing left on the clock');
  t.clock.run(ROLL.ms * 4);
  assert.equal(t.page.settled.length, 1, 'once');
  assert.equal(t.page.boards, Math.floor(ROLL.ms / ROLL.tick), 'nothing drawn after');
});

test('dice roll: every frame is the roll to land on with two spins, t rising from 0 toward 1; the same seed, the same spins', () => {
  const a = withRandom(7, () => wholeRoll());
  const b = withRandom(7, () => wholeRoll());
  assert.equal(a.at, ROLL.ms);
  assert.equal(a.page.shown.length, 1 + Math.floor(ROLL.ms / ROLL.tick), 'the first frame and every one after');
  assert.ok(ROLL.ms >= 600 && ROLL.ms <= 800, 'about 0.7 s');
  const [first] = a.page.shown;
  assert.equal(first.t, 0, 'the first frame is the start of the spin');
  assert.equal(first.spins.length, 2);
  for (const sp of first.spins) assert.ok(sp.turns >= 1.5 && sp.turns <= 3 && Math.abs(Math.hypot(...sp.axis) - 1) < 1e-9, JSON.stringify(sp));
  for (const [i, f] of a.page.shown.entries()) {
    assert.deepEqual(f.dice, [6, 3], `frame ${i}: the roll they land on`);
    assert.equal(f.spins, first.spins, `frame ${i}: the same spins all the way`);
    if (i) assert.ok(f.t > a.page.shown[i - 1].t && f.t < 1, `frame ${i}: t ${f.t} goes on`);
  }
  assert.deepEqual(b.page.shown, a.page.shown, 'repeatable for a seed');
  const c = withRandom(8, () => wholeRoll());
  assert.notDeepEqual(c.page.shown[0].spins, first.spins, 'another seed, other spins');
});

test('dice roll: cancelRoll mid-way shows nothing more and never settles', () => {
  const t = setup();
  t.dice.rollEffect(1, [6, 3], t.settled);
  t.clock.run(ROLL.ms / 2);
  const boards = t.page.boards;
  assert.ok(boards > 0, 'frames drawn before the cancel');
  t.dice.cancelRoll();
  assert.equal(t.dice.rolling, null, 'nothing in the air');
  assert.equal(t.clock.waiting, 0, 'its timers are dropped');
  t.clock.run(ROLL.ms * 4);
  assert.equal(t.page.boards, boards, 'no frame after the cancel');
  assert.equal(t.page.settled.length, 0, 'the settle callback never runs');
  t.dice.cancelRoll();   // nothing in the air: does nothing
  assert.equal(t.page.settled.length, 0);
});

test('dice roll: settle() waits for the dice, and step() (runTimers) brings them down at once', async () => {
  const t = setup();
  let done = false;
  t.dice.rollEffect(1, [6, 3], t.settled);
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
  assert.equal(t.dice.rollEffect(1, [6, 3], t.settled), false, '?fast: skipped');
  assert.equal(t.dice.rolling, null);
  assert.equal(t.page.renders + t.page.boards, 0, 'nothing drawn');
  assert.equal(t.page.settled.length, 0, 'the effect does not settle: the caller does');
  t.page.fast = false;
  const had = Object.getOwnPropertyDescriptor(globalThis, 'matchMedia');
  globalThis.matchMedia = q => ({ matches: q === '(prefers-reduced-motion: reduce)' });
  try {
    assert.equal(t.dice.rollEffect(1, [6, 3], t.settled), false, 'reduced motion: skipped');
    assert.equal(t.dice.rolling, null);
    assert.equal(t.clock.waiting, 0, 'nothing on the clock');
  } finally {
    if (had) Object.defineProperty(globalThis, 'matchMedia', had); else delete globalThis.matchMedia;
  }
  assert.equal(t.dice.rollEffect(1, [6, 3], t.settled), true, 'motion allowed again: it runs');
});
