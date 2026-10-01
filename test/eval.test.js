import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fromPositionId, Position, opp } from '../src/board.js';
import { Evaluator, equity, invert } from '../src/engine/eval.js';
import { classify, className } from '../src/engine/classify.js';
import { loadNets } from '../tools/engine-io.js';
import { FIX } from './fixtures.test.js';

const ev = new Evaluator({ nets: loadNets() });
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

test('0-ply outputs match gnubg to 1e-4 outside the bearoff table', () => {
  let worst = 0;
  for (const f of FIX.positions) {
    if (f.class === 'bearoff') continue;
    const out = read(f.id);
    for (let i = 0; i < 5; i++) {
      const d = Math.abs(out[i] - f.ply0[i]);
      worst = Math.max(worst, d);
      assert.ok(d <= 1e-4, `${f.id} (${f.class}) output ${i}: ${out[i]} vs gnubg ${f.ply0[i]}`);
    }
  }
  console.log(`worst 0-ply difference: ${worst.toExponential(2)}`);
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
