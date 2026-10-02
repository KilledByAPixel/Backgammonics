import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fromPositionId, Position } from '../src/board.js';
import { cubefulMoney, cubeDecision, efficiency } from '../src/engine/cube.js';
import { CLASS } from '../src/engine/classify.js';
import { Engine } from '../src/engine/engine.js';
import { loadNets, loadBearoff } from '../tools/engine-io.js';
import { FIX, job, slowly } from './helpers.js';

const engine = new Engine({ nets: loadNets(), bearoff: loadBearoff() });
// Every read here is made on a clock that jumps a minute at each look (helpers.js
// slowly): what these tests assert (which plays were read, how deep, the
// numbers) must not depend on how fast or busy the machine is. So a read deeper
// than 0-ply is asked for with `maxTime: Infinity`, or it ends at once with what
// it has; the engine's own 15 s limit is for the page, and is tested by itself
// with `maxTime: 0`.
const run = (j, opts) => slowly(() => engine.run(j, opts));

test('a dead cube gives cubeless equity, a certain win gives 1', () => {
  assert.ok(Math.abs(cubefulMoney([0.5, 0, 0, 0, 0], 0, 'centre')) < 1e-9);
  assert.ok(cubefulMoney([1, 0, 0, 0, 0], 0.68, 'centre') >= 1 - 1e-6);
  assert.ok(cubefulMoney([0.5, 0, 0, 0, 0], 0.68, 'mine') > cubefulMoney([0.5, 0, 0, 0, 0], 0.68, 'theirs'), 'owning the cube is worth something');
});

test('verdicts at the edges', () => {
  assert.equal(cubeDecision([0.5, 0.1, 0, 0.1, 0], 0.68, 'centre').double, 'no');
  const strong = cubeDecision([0.85, 0.05, 0, 0.01, 0], 0.68, 'centre');
  assert.equal(strong.double, 'pass');
  assert.equal(strong.take, false);
  assert.equal(cubeDecision([0.9, 0.7, 0.1, 0, 0], 0.68, 'centre').double, 'toogood');
});

test('cube efficiency is gnubg\'s: by class, by race length, by depth', () => {
  const start = Position.start(), me = start.pts[1], them = start.pts[2];
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} vs ${b}`);
  near(efficiency(me, them, CLASS.CONTACT, 0), 0.76);
  near(efficiency(me, them, CLASS.CONTACT, 2), 0.68);
  near(efficiency(me, them, CLASS.CRASHED, 2), 0.68);
  near(efficiency(me, them, CLASS.BEAROFF, 0), 0.6);
  assert.equal(efficiency(me, them, CLASS.OVER, 0), 0);
  // a race goes by the pips of the side to move: 167 at the start, past the top of the line
  near(efficiency(me, them, CLASS.RACE, 0), 0.8);
  near(efficiency(me, them, CLASS.RACE, 2), 0.7);
  const short = new Uint8Array(25); short[11] = 5;       // 60 pips
  near(efficiency(short, them, CLASS.RACE, 0), 0.75);
  near(efficiency(short, them, CLASS.RACE, 2), 0.625);
});

// The 0-ply figures are gnubg's formula on the 0-ply outputs, except in a bearoff with six
// checkers a side or fewer, which gnubg reads from its exact two-sided database (two of the
// fixtures: PwAAgB8AAAAAAA, DwAA4AcAAAAAAA; the formula is 0.13 out there).
test('0-ply cube equities match gnubg to 1e-3', () => {
  for (const f of FIX.positions) {
    const pos = fromPositionId(f.id);
    for (const [name, owner] of [['centre', 0], ['owned', pos.turn]]) {
      pos.cube.owner = owner;
      const r = run(job(pos), { plies: 0, cubeful: true });
      const g = f.cube0[name];
      assert.ok(Math.abs(r.cube.nd - g.nd) <= 1e-3, `${f.id} ${name} no double: ${r.cube.nd} vs ${g.nd}`);
      assert.ok(Math.abs(r.cube.dt - g.dt) <= 1e-3, `${f.id} ${name} double/take: ${r.cube.dt} vs ${g.dt}`);
    }
  }
});

// At 2-ply the engine reads the cube as gnubg does (the cube states carried down the tree),
// so the equities are compared too: 5e-3 leaves room for a reply chosen between two plays
// that 0-ply holds equal (see NEAR_TIE in search.test.js); the worst over all 300 is 3.6e-3.
test('2-ply verdicts agree with gnubg where the choice is clear', () => {
  let n = 0, agree = 0, worst = 0;
  for (const f of FIX.positions.filter((_, i) => i % 4 === 0)) {
    const g = f.cube2.centre;
    const gDouble = g.dt >= g.nd && g.dt <= 1 ? 'take' : g.dt > 1 && g.nd <= 1 ? 'pass' : g.nd > 1 ? 'toogood' : 'no';
    const gaps = [Math.abs(g.nd - Math.min(g.dt, 1)), Math.abs(g.dt - 1), Math.abs(g.nd - 1)];
    const r = run(job(fromPositionId(f.id)), { plies: 2, maxTime: Infinity, cubeful: true });
    n++;
    if (r.cube.double === gDouble) agree++;
    else assert.ok(Math.min(...gaps) <= 0.03, `${f.id}: ours ${r.cube.double}, gnubg ${gDouble}`);
    const d = Math.max(Math.abs(r.cube.nd - g.nd), Math.abs(r.cube.dt - g.dt));
    worst = Math.max(worst, d);
    assert.ok(d <= 5e-3, `${f.id}: no double ${r.cube.nd} vs ${g.nd}, double/take ${r.cube.dt} vs ${g.dt}`);
  }
  console.log(`2-ply cube verdicts agree in ${agree}/${n}; worst difference in an equity ${worst.toExponential(2)}`);
});

test('luck averages to nothing, and a blocked cube can\'t double', () => {
  const r = run(job(Position.start()), { plies: 0, cubeful: true });
  const mean = r.rolls.reduce((a, x) => a + x.equity * x.weight, 0) / 36;
  assert.equal(r.rolls.length, 21);
  assert.ok(r.spread > 0);
  assert.ok(Math.abs(r.rolls.reduce((a, x) => a + x.weight * (x.equity - mean), 0)) < 1e-9);
  const p = Position.start(); p.cube = { value: 2, owner: 2 };
  assert.equal(run(job(p), { plies: 0, cubeful: true }).cube.mayDouble, false);
  p.cube = { value: 64, owner: 1 };
  assert.equal(run(job(p), { plies: 0, cubeful: true }).cube.mayDouble, false);
});

test('a side without the cube still has its equity, and a cube at 64 is dead', () => {
  const p = Position.start(); p.cube = { value: 2, owner: 2 };
  const theirs = run(job(p), { plies: 0, cubeful: true });
  assert.equal(theirs.cube.double, 'no');
  assert.equal(theirs.cube.best, theirs.cube.nd);
  assert.equal(theirs.equity, theirs.cube.nd);
  p.cube = { value: 2, owner: 1 };
  const mine = run(job(p), { plies: 0, cubeful: true });
  assert.ok(mine.cube.mayDouble && mine.cube.nd > theirs.cube.nd, 'holding the cube is worth something');
  assert.ok(Math.abs(mine.cubeless - theirs.cubeless) < 1e-9);
  p.cube = { value: 64, owner: 1 };
  const dead = run(job(p), { plies: 0, cubeful: true });
  assert.ok(Math.abs(dead.equity - dead.cubeless) < 1e-9);
  assert.equal(dead.cube.double, 'no');
  const plays = run(job(p, [3, 1]), { plies: 0, cubeful: true }).plays;
  assert.ok(plays.every(x => x.equity === x.cubeless));
});

test('without opts.cubeful there is no cube in the result', () => {
  const r = run(job(Position.start()), { plies: 0 });
  assert.equal(r.cube, null);
  assert.equal(r.equity, r.cubeless);
  assert.equal(r.rolls.length, 21);
  // each roll is worth what its best play is worth
  for (const roll of r.rolls.filter(x => x.d1 === 3 && x.d2 === 1))
    assert.ok(Math.abs(roll.equity - run(job(Position.start(), [3, 1]), { plies: 0 }).plays[0].equity) < 1e-9);
});

test('cubeful plays: ranked by cubeful equity, the cubeless one alongside', () => {
  const pos = fromPositionId(FIX.positions[0].id), dice = FIX.positions[0].dice;
  const flat = run(job(pos, dice), { plies: 0 });
  const r = run(job(pos, dice), { plies: 0, cubeful: true });
  assert.equal(r.plays.length, flat.plays.length);
  for (let i = 1; i < r.plays.length; i++) assert.ok(Math.fround(r.plays[i - 1].equity) >= Math.fround(r.plays[i].equity));
  for (const p of r.plays) {
    const q = flat.plays.find(x => x.key === p.key);
    assert.ok(Math.abs(p.cubeless - q.equity) < 1e-9, 'the cubeless equity is the one a cubeless ranking gives');
    assert.deepEqual(p.out, q.out);
  }
  assert.ok(r.plays.some(p => Math.abs(p.equity - p.cubeless) > 1e-3), 'the cube changes the equities');
  // the roll is worth its best play, and who has the cube matters to the plays
  const pre = run(job(pos), { plies: 0, cubeful: true });
  const roll = pre.rolls.find(x => x.d1 === Math.max(...dice) && x.d2 === Math.min(...dice));
  assert.ok(Math.abs(roll.equity - r.plays[0].equity) < 1e-9);
  pos.cube = { value: 2, owner: pos.turn };
  const owned = run(job(pos, dice), { plies: 0, cubeful: true });
  assert.ok(owned.plays[0].equity > r.plays[0].equity);
});

test('a 1-ply cubeful equity is the average of the rolls', () => {
  for (const f of FIX.positions.filter((_, i) => i % 30 === 0)) {
    const r = run(job(fromPositionId(f.id)), { plies: 1, maxTime: Infinity, cubeful: true });
    const mean = r.rolls.reduce((a, x) => a + x.equity * x.weight, 0) / 36;
    assert.ok(Math.abs(r.cube.nd - mean) < 1e-5, `${f.id}: ${r.cube.nd} vs ${mean}`);
  }
});
