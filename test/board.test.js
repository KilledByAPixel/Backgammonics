import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Position, BAR, outcome, positionId, fromPositionId } from '../src/board.js';

// Builds a position from { point: count } maps in each side's own numbering (1-24, 'bar').
export function setup(mine, theirs, turn = 1) {
  const p = new Position();
  p.turn = turn;
  const fill = (side, map) => { for (const [k, n] of Object.entries(map)) p.pts[side][k === 'bar' ? BAR : +k - 1] = n; };
  fill(turn, mine); fill(3 - turn, theirs);
  return p;
}

test('the start position', () => {
  const p = Position.start();
  for (const s of [1, 2]) {
    assert.deepEqual([p.pts[s][5], p.pts[s][7], p.pts[s][12], p.pts[s][23]], [5, 3, 5, 2]);
    assert.equal(p.pips(s), 167);
    assert.equal(p.off(s), 0);
  }
  assert.deepEqual(p.cube, { value: 1, owner: 0 });
  assert.equal(positionId(p), '4HPwATDgc/ABMA');
});

test('position ids round-trip', () => {
  const p = setup({ 6: 4, 5: 3, 3: 2, bar: 1 }, { 24: 2, 13: 5, 6: 5, 1: 3 });
  const q = fromPositionId(positionId(p), 1);
  assert.deepEqual([...q.pts[1]], [...p.pts[1]]);
  assert.deepEqual([...q.pts[2]], [...p.pts[2]]);
});

test('clone is independent', () => {
  const p = Position.start(), q = p.clone();
  q.pts[1][5] = 0; q.cube.value = 2;
  assert.equal(p.pts[1][5], 5);
  assert.equal(p.cube.value, 1);
});

test('outcomes: single, gammon, backgammon', () => {
  assert.equal(outcome(Position.start()), null);
  assert.deepEqual(outcome(setup({}, { 4: 3 })), { winner: 1, mult: 1 }, 'loser has borne off');
  assert.deepEqual(outcome(setup({}, { 4: 15 })), { winner: 1, mult: 2 }, 'loser has none off');
  assert.deepEqual(outcome(setup({}, { 4: 14, 20: 1 })), { winner: 1, mult: 3 }, 'loser in the winner\'s home board');
  assert.deepEqual(outcome(setup({}, { 4: 14, bar: 1 })), { winner: 1, mult: 3 }, 'loser on the bar');
  assert.deepEqual(outcome(setup({ 4: 15 }, {}, 1)), { winner: 2, mult: 2 });
});
