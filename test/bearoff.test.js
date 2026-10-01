import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fromPositionId, opp } from '../src/board.js';
import { Bearoff, bearoffIndex } from '../src/engine/bearoff.js';
import { Evaluator } from '../src/engine/eval.js';
import { loadNets, loadBearoff } from '../tools/engine-io.js';
import { FIX } from './fixtures.test.js';

const table = new Bearoff(loadBearoff());
const sum = d => d.reduce((a, b) => a + b, 0);

test('indices cover every position once', () => {
  assert.equal(bearoffIndex([0, 0, 0, 0, 0, 0]), 0);
  const seen = new Set();
  const walk = (home, i, left) => {
    if (i === 6) { seen.add(bearoffIndex(home)); return; }
    for (let n = 0; n <= left; n++) { home[i] = n; walk(home, i + 1, left - n); }
    home[i] = 0;
  };
  walk([0, 0, 0, 0, 0, 0], 0, 15);
  assert.equal(seen.size, 54264);
});

test('distributions are probabilities', () => {
  for (const i of [1, 2, 100, 5000, 54263]) assert.ok(Math.abs(sum(table.dist(i)) - 1) < 1e-3, `index ${i}: ${sum(table.dist(i))}`);
  for (const i of [1, 2, 100, 5000, 54263]) assert.ok(Math.abs(sum(table.gammonDist(i)) - 1) < 1e-3, `index ${i}, first checker off: ${sum(table.gammonDist(i))}`);
});

test('known cases', () => {
  const one = table.dist(bearoffIndex([1, 0, 0, 0, 0, 0]));
  assert.ok(Math.abs(one[1] - 1) < 1e-4, 'a checker on the 1-point is off in one roll');
  const two6 = table.dist(bearoffIndex([0, 0, 0, 0, 0, 2]));
  assert.ok(Math.abs(two6[1] - 4 / 36) < 1e-3, 'two on the 6-point: off in one only with 6-6, 5-5, 4-4, 3-3');
  // the first of fifteen checkers: 15 on the 1-point always bears one off at once
  const stack = bearoffIndex([15, 0, 0, 0, 0, 0]);
  assert.ok(Math.abs(table.gammonDist(stack)[1] - 1) < 1e-4, 'fifteen on the 1-point: a checker is off in one roll');
  assert.equal(table.maxTurns(stack), 8, 'fifteen on the 1-point: at most 8 rolls (two a roll, no doubles)');
  assert.equal(table.gammonDist(bearoffIndex([14, 0, 0, 0, 0, 0]))[0], 1, 'with a checker already off there is nothing to wait for');
});

// gnubg 1.08 ships two bearoff databases and ClassifyPosition (eval.c) tries the exact
// two-sided one first: gnubg_ts0.bd covers positions where each side has at most 6
// checkers left, all on its 6 home points (isBearoff with nPoints 6, nChequers 6). Every
// other bearoff position is read from the one-sided gnubg_os0.bd, which is what our
// table reproduces. We ship no two-sided table, so those positions are an approximation.
const left = b => b.reduce((a, n) => a + n, 0);
const gnubgUsedTwoSided = p => left(p.pts[1]) <= 6 && left(p.pts[2]) <= 6;

test('bearoff positions match gnubg: 1e-3 from the one-sided database, a win within 0.02 where gnubg has the exact two-sided answer', () => {
  const ev = new Evaluator({ nets: loadNets(), bearoff: table });
  const worst = { one: 0, two: 0 }, n = { one: 0, two: 0 };
  for (const f of FIX.positions.filter(p => p.class === 'bearoff')) {
    const p = fromPositionId(f.id), out = new Float32Array(5);
    ev.evaluate(p.pts[p.turn], p.pts[opp(p.turn)], out);
    if (gnubgUsedTwoSided(p)) {
      n.two++;
      worst.two = Math.max(worst.two, Math.abs(out[0] - f.ply0[0]));
      assert.ok(Math.abs(out[0] - f.ply0[0]) <= 0.02, `${f.id} (two-sided) win: ${out[0]} vs ${f.ply0[0]}`);
      // with at most 6 checkers left a side, neither can be gammoned: both say exactly 0
      for (let i = 1; i < 5; i++) assert.equal(out[i], f.ply0[i], `${f.id} (two-sided) output ${i}: ${out[i]} vs ${f.ply0[i]}`);
    } else {
      n.one++;
      for (let i = 0; i < 5; i++) {
        worst.one = Math.max(worst.one, Math.abs(out[i] - f.ply0[i]));
        assert.ok(Math.abs(out[i] - f.ply0[i]) <= 1e-3, `${f.id} output ${i}: ${out[i]} vs ${f.ply0[i]}`);
      }
    }
  }
  assert.ok(n.one >= 10 && n.two >= 1,`too few fixtures in a group: one-sided ${n.one}, two-sided ${n.two}`);
  console.log(`worst bearoff difference: one-sided database ${worst.one.toExponential(2)} (${n.one} positions), two-sided database, win only ${worst.two.toExponential(2)} (${n.two} positions)`);
});
