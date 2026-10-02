import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Position } from '../src/board.js';
import { PipEngine } from '../src/engine/fallback.js';
import { Engine } from '../src/engine/engine.js';
import { loadNets, loadBearoff } from '../tools/engine-io.js';
import { job, setup } from './helpers.js';

const run = (j, o) => { const g = new PipEngine().analyze(j, o); let x; do x = g.next(); while (!x.done); return x.value; };

test('the fallback ranks every legal play and says it is a fallback', () => {
  const r = run(job(Position.start(), [6, 5]), { plies: 0 });
  assert.equal(r.kind, 'plays');
  assert.equal(r.fallback, true);
  assert.ok(r.plays.length > 1 && r.plays.every(p => Number.isFinite(p.equity)));
  assert.ok(r.plays[0].equity >= r.plays[r.plays.length - 1].equity);
});

test('the fallback gives a pre-roll read with rolls and a cube verdict', () => {
  const r = run(job(Position.start()), { cubeful: true });
  assert.equal(r.kind, 'preroll');
  assert.equal(r.rolls.length, 21);
  assert.ok(['no', 'take', 'pass', 'toogood'].includes(r.cube.double));
});

// The page reads the same fields whichever engine answered.
test('the fallback\'s results have the shape of the engine\'s', () => {
  const engine = new Engine({ nets: loadNets(), bearoff: loadBearoff() });
  const keys = o => Object.keys(o).filter(k => k !== 'fallback').sort();
  for (const opts of [{ plies: 0 }, { plies: 2, cubeful: true }]) {
    const real = engine.run(job(Position.start(), [3, 1]), { ...opts, plies: 0 }), mine = run(job(Position.start(), [3, 1]), opts);
    assert.deepEqual(keys(mine), keys(real));
    assert.equal(mine.plays.length, real.plays.length);
    assert.deepEqual(Object.keys(mine.plays[0]).sort(), Object.keys(real.plays[0]).sort());
    assert.deepEqual(mine.plays.map(p => p.key).sort(), real.plays.map(p => p.key).sort());
    assert.ok(mine.plays.every(p => p.out.length === 5 && p.plies === 0 && p.text && Array.isArray(p.steps)));
    assert.equal(mine.done, true);
    assert.deepEqual(mine.dice, [3, 1]);

    const realPre = engine.run(job(Position.start()), { ...opts, plies: 0 }), pre = run(job(Position.start()), opts);
    assert.deepEqual(keys(pre), keys(realPre));
    assert.deepEqual(Object.keys(pre.rolls[0]).sort(), Object.keys(realPre.rolls[0]).sort());
    assert.ok(pre.spread > 0 && pre.out.length === 5 && pre.fallback === true && pre.done === true);
    if (opts.cubeful) {
      assert.deepEqual(Object.keys(pre.cube).sort(), Object.keys(realPre.cube).sort());
      assert.equal(pre.equity, pre.cube.nd);
    } else {
      assert.equal(pre.cube, null);
      assert.equal(pre.equity, pre.cubeless);
    }
  }
});

test('the fallback counts pips, blots and hits', () => {
  // any 6-5 from the start is eleven pips; running one back checker leaves the other alone
  const r = run(job(Position.start(), [6, 5]));
  const score = text => r.plays.find(p => p.text === text).equity;
  assert.ok(Math.abs(score('24/18 18/13') - (0.11 - 0.1)) < 1e-9, 'eleven pips ahead, one blot');
  assert.ok(Math.abs(score('24/18 13/8') - (0.11 - 0.2)) < 1e-9, 'two blots');
  assert.ok(r.plays.every(p => p.equity === p.cubeless));
  // a hit: the other side's checker goes back to the bar (25 pips for it, and 0.15 on top)
  const p = setup({ 6: 2, 8: 2 }, { 20: 1, 6: 2 });
  const h = run(job(p, [3, 2]));
  assert.equal(h.plays[0].text, '8/6 8/5*');
  assert.ok(Math.abs(h.plays[0].equity - (0.14 - 0.1 + 0.15)) < 1e-9, `${h.plays[0].equity}`);
  // even, the win chance is a half; ahead, more
  assert.equal(run(job(Position.start())).out[0], 0.5);
  assert.deepEqual(run(job(Position.start())).out.slice(1), [0, 0, 0, 0]);
  assert.ok(run(job(setup({ 6: 5 }, { 13: 5 }))).out[0] > 0.9);
});

test('the fallback puts a winning play first, handles no play, and a cube that can\'t be turned', () => {
  // bearing the last two off beats hitting on the way (which the count alone would prefer)
  const p = setup({ 3: 1, 4: 1 }, { 24: 1, 6: 3 });
  const r = run(job(p, [4, 3]));
  assert.ok(r.plays.some(x => x.text.includes('*')));
  assert.equal(r.plays[0].text, '4/off 3/off');
  assert.equal(r.plays[0].out[0], 1);
  assert.ok(r.plays.length > 1);
  // no legal play: one empty play
  const shut = setup({ bar: 1, 6: 14 }, { 1: 2, 2: 2, 3: 2, 4: 2, 5: 2, 6: 2, 8: 3 });
  const none = run(job(shut, [6, 5]));
  assert.equal(none.plays.length, 1);
  assert.equal(none.plays[0].text, 'no play');
  assert.ok(Number.isFinite(none.plays[0].equity));
  // the other side owns the cube, or the cube is at 64: no double
  const q = Position.start(); q.cube = { value: 2, owner: 2 };
  const theirs = run(job(q), { cubeful: true });
  assert.equal(theirs.cube.mayDouble, false);
  assert.equal(theirs.cube.double, 'no');
  assert.equal(theirs.cube.best, theirs.cube.nd);
  q.cube = { value: 64, owner: 1 };
  const dead = run(job(q), { cubeful: true });
  assert.equal(dead.cube.mayDouble, false);
  assert.equal(dead.equity, dead.cubeless);
  // far ahead in a race: a double the other side should pass
  const ahead = run(job(setup({ 6: 5 }, { 13: 5 })), { cubeful: true });
  assert.equal(ahead.cube.double, 'pass');
  assert.equal(ahead.cube.take, false);
});
