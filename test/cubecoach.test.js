import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gradeCube } from '../src/coach.js';

const pre = (nd, dt, double, win = 0.7) => ({ kind: 'preroll', turn: 1, out: [win, 0.1, 0, 0.05, 0], spread: 0.2, cube: { nd, dt, dp: 1, double, take: dt <= 1, mayDouble: true } });

test('a missed double is reported only when it matters', () => {
  assert.equal(gradeCube(pre(0.60, 0.62, 'take'), 'roll'), null, 'two hundredths is not worth a word');
  const g = gradeCube(pre(0.70, 0.92, 'take'), 'roll');
  assert.equal(g.grade, 'blunder');
  assert.ok(Math.abs(g.loss - 0.22) < 1e-9);
  assert.equal(g.right, 'double');
  assert.equal(gradeCube(pre(0.3, 0.1, 'no'), 'roll'), null);
  assert.equal(gradeCube({ ...pre(0.7, 0.92, 'take'), cube: { ...pre(0.7, 0.92, 'take').cube, mayDouble: false } }, 'roll'), null);
});

test('doubling: too early, right, and too good', () => {
  assert.equal(gradeCube(pre(0.30, 0.10, 'no'), 'double').grade, 'blunder');
  assert.equal(gradeCube(pre(0.70, 0.92, 'take'), 'double').grade, 'best');
  assert.equal(gradeCube(pre(0.85, 1.30, 'pass'), 'double').grade, 'best', 'a double the other side must pass');
  const tg = gradeCube(pre(1.25, 1.60, 'toogood'), 'double');
  assert.ok(Math.abs(tg.loss - 0.25) < 1e-9);
  assert.equal(tg.right, 'roll');
});

test('answering a double', () => {
  assert.equal(gradeCube(pre(0.7, 0.92, 'take'), 'take').grade, 'best');
  const badPass = gradeCube(pre(0.7, 0.92, 'take'), 'pass');
  assert.ok(Math.abs(badPass.loss - 0.08) < 1e-9);
  assert.equal(badPass.grade, 'mistake');
  assert.equal(badPass.right, 'take');
  const badTake = gradeCube(pre(0.9, 1.30, 'pass'), 'take');
  assert.ok(Math.abs(badTake.loss - 0.30) < 1e-9);
  assert.equal(badTake.right, 'pass');
  assert.equal(gradeCube(pre(0.9, 1.30, 'pass'), 'pass').grade, 'best');
});

// Beyond the brief's three tests.
test('no grade without a usable read', () => {
  assert.equal(gradeCube(null, 'double'), null);
  assert.equal(gradeCube({ kind: 'preroll', turn: 1, out: [0.7, 0, 0, 0, 0], cube: null }, 'double'), null, 'a read made without the cube');
  assert.equal(gradeCube({ ...pre(0.3, 0.1, 'no'), fallback: true }, 'double'), null, 'the pip-count fallback is never graded');
  const dead = pre(0.7, 0.92, 'take');
  dead.cube.mayDouble = false;
  for (const action of ['roll', 'double', 'take', 'pass']) assert.equal(gradeCube(dead, action), null);
});

test('the engine says which action is right; the equities say what the other one cost', () => {
  // Too good, and the other side would pass: doubling cashes 1 where playing on is worth 1.25.
  const tg = pre(1.25, 1.60, 'toogood');
  assert.equal(gradeCube(tg, 'roll'), null, 'playing on is right');
  assert.equal(gradeCube(tg, 'pass').grade, 'best');
  assert.ok(Math.abs(gradeCube(tg, 'take').loss - 0.60) < 1e-9);
  // Too good, though a double would be taken (nd above dp, dt below it): doubling gives up nd - dt.
  const tgTake = gradeCube(pre(1.10, 0.90, 'toogood'), 'double');
  assert.ok(Math.abs(tgTake.loss - 0.20) < 1e-9);
  assert.equal(tgTake.right, 'roll');
  // No gammon to play on for: the engine calls a position that looks too good a double to pass.
  assert.equal(gradeCube(pre(1.25, 1.60, 'pass'), 'double').grade, 'best');
  // A missed double the other side would have passed: the cash (1) against playing on.
  const cash = gradeCube(pre(0.85, 1.30, 'pass'), 'roll');
  assert.ok(Math.abs(cash.loss - 0.15) < 1e-9);
  assert.equal(cash.grade, 'blunder');
  // A tie costs nothing either way, and then the action made is the right one.
  const tie = pre(0.5, 1, 'pass');
  assert.equal(gradeCube(tie, 'take').loss, 0);
  assert.equal(gradeCube(tie, 'take').right, 'take');
  assert.equal(gradeCube(tie, 'pass').right, 'pass');
});

test('what a graded cube decision carries', () => {
  const g = gradeCube(pre(0.9, 1.30, 'pass', 0.8), 'take');
  assert.equal(g.action, 'take');
  assert.equal(g.wrLoss, 0, 'the cube changes the stake, not the chance of winning');
  assert.equal(g.cube.double, 'pass');
  assert.ok(Math.abs(g.facts.find(f => f.kind === 'winchance').value - 0.2) < 1e-9, 'the taker\'s chance');
  assert.ok(Math.abs(gradeCube(pre(0.3, 0.1, 'no', 0.6), 'double').facts[0].value - 0.6) < 1e-9, 'the doubler\'s chance');
  // A small loss is a small grade: the thresholds are the plays'.
  assert.equal(gradeCube(pre(0.50, 0.49, 'no'), 'double').grade, 'good');
  assert.equal(gradeCube(pre(0.50, 0.46, 'no'), 'double').grade, 'inaccuracy');
  assert.equal(gradeCube(pre(0.50, 0.42, 'no'), 'double').grade, 'mistake');
});
