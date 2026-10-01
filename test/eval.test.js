import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fromPositionId, Position, opp } from '../src/board.js';
import { Evaluator, equity, invert } from '../src/engine/eval.js';
import { classify, className } from '../src/engine/classify.js';
import { Bearoff } from '../src/engine/bearoff.js';
import { loadNets, loadBearoff } from '../tools/engine-io.js';
import { FIX } from './fixtures.test.js';

const ev = new Evaluator({ nets: loadNets(), bearoff: new Bearoff(loadBearoff()) });
const read = id => { const p = fromPositionId(id), out = new Float32Array(5); ev.evaluate(p.pts[p.turn], p.pts[opp(p.turn)], out); return out; };

test('equity and invert', () => {
  assert.equal(equity([0.5, 0, 0, 0, 0]), 0);
  assert.ok(Math.abs(equity([0.6, 0.2, 0.01, 0.1, 0.02]) - (0.2 + 0.2 - 0.1 + 0.01 - 0.02)) < 1e-9);
  const into = new Float32Array(5);
  invert([0.6, 0.2, 0.01, 0.1, 0.02], into);
  assert.deepEqual([...into].map(x => +x.toFixed(4)), [0.4, 0.1, 0.02, 0.2, 0.01]);
});

test('positions are classed as gnubg classes them', () => {
  for (const f of FIX.positions) {
    if (f.class === 'ours') continue;
    const p = fromPositionId(f.id);
    assert.equal(className(classify(p.pts[p.turn], p.pts[opp(p.turn)])), f.class, f.id);
  }
});

// Race positions whose result gnubg takes from its one-sided bearoff database:
// SanityCheck declared a win, a loss or a gammon certain (it asks MaxTurns; the net
// alone never says exactly 0 or 1 for a win, nor 1 for a gammon), or a backgammon is
// still possible (EvalRaceBG works its chance out with raceBGprob): a side with all
// 15 on the board and a checker in the other's home.
const back = b => { let i = 24; while (i >= 0 && !b[i]) i--; return i; };
const total = b => b.reduce((a, n) => a + n, 0);
const usesBearoffDatabase = f => {
  const p = fromPositionId(f.id), [win, wg, , lg] = f.ply0;
  return win === 0 || win === 1 || wg === 1 || lg === 1 || [1, 2].some(s => total(p.pts[s]) === 15 && back(p.pts[s]) >= 18);
};

// Contact and crashed: 1e-4. Race: 2.5e-4, because the gnubg the fixtures came from is
// an AVX build compiled with -ffast-math, whose hidden-layer sigmoid ends in the CPU's
// approximate reciprocal (12 bits) and not a division, so its own outputs carry about
// 1e-4 of CPU-specific noise (race worst 1.8e-4). With that reciprocal imitated from a
// table measured on the machine, the port matches gnubg to about 1e-6 (contact median
// 4.4e-7, worst 1.6e-5; crashed worst 4.9e-7). The engine divides exactly.
// Every race position is held to 2.5e-4, those that need the bearoff database too (see
// usesBearoffDatabase): MaxTurns and raceBGprob read our bearoff table, so none is excepted.
test('0-ply outputs match gnubg outside the bearoff table', () => {
  const worst = {}, exceptions = [];
  for (const f of FIX.positions) {
    if (f.class === 'bearoff') continue;
    const out = read(f.id), limit = f.class === 'race' ? 2.5e-4 : 1e-4;
    let d = 0, at = 0;
    for (let i = 0; i < 5; i++) { const x = Math.abs(out[i] - f.ply0[i]); if (x > d) { d = x; at = i; } }
    const excepted = f.class === 'race' && d > limit && usesBearoffDatabase(f);
    const kind = excepted ? 'race (needs the bearoff database)' : f.class;
    worst[kind] = Math.max(worst[kind] || 0, d);
    if (excepted) exceptions.push(f.id);
    assert.ok(d <= (excepted ? 5e-3 : limit), `${f.id} (${kind}) output ${at}: ${out[at]} vs gnubg ${f.ply0[at]}`);
  }
  assert.equal(exceptions.length, 0, `race positions over 2.5e-4: ${exceptions.join(' ')}`);
  console.log(`worst 0-ply difference: ${Object.entries(worst).map(([k, d]) => `${k} ${d.toExponential(2)}`).join(', ')}; race exceptions: ${exceptions.length}`);
});

test('the start position is close to even', () => {
  const out = read('4HPwATDgc/ABMA');
  assert.ok(out[0] > 0.5 && out[0] < 0.56, `win ${out[0]}`);   // the side on roll is a small favourite
});

test('a finished game evaluates exactly', () => {
  const p = new Position();
  p.pts[2][3] = 15;                          // side 1 has borne everything off; side 2 to move has lost a gammon
  p.turn = 2;
  const out = new Float32Array(5);
  ev.evaluate(p.pts[2], p.pts[1], out);
  assert.deepEqual([...out], [0, 0, 0, 1, 0]);
});
