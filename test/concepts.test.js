import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Position } from '../src/board.js';
import { blots, madePoints, shots, longestPrime, contact, pipLead, homeBoardPoints, anchors, makeable } from '../src/concepts.js';
import { setup } from './helpers.js';

test('the start position', () => {
  const p = Position.start();
  assert.deepEqual(blots(p, 1), []);
  assert.deepEqual(madePoints(p, 1), [5, 7, 12, 23]);
  assert.equal(shots(p, 1).rolls, 0);
  assert.deepEqual(shots(p, 1).blots, []);
  assert.equal(longestPrime(p, 1).length, 1);
  assert.equal(contact(p), true);
  assert.equal(pipLead(p, 1), 0);
  assert.deepEqual(homeBoardPoints(p, 1), [5]);
  assert.deepEqual(anchors(p, 1), [23]);
  assert.deepEqual(makeable(p, [3, 1]), [4], '8/5 6/5 makes the 5-point');
});

test('shots are counted roll by roll, blocks included', () => {
  // Side 2 is to roll with one checker on its 21-point, six pips from side 1's
  // blot (side 1's 10-point is side 2's 15-point). Side 1's stack on its
  // 6-point is side 2's 19-point, which blocks a 2.
  // Hits: any 6 (11 rolls), 5-1 and 4-2 (2 each, 4 then 2), 3-3 (1). 2-2 is blocked. 16 in all.
  const p = setup({ 21: 1, 1: 14 }, { 10: 1, 6: 14 }, 2);
  const s = shots(p, 1);
  assert.deepEqual(s.blots, [{ point: 9, rolls: 16 }]);
  assert.equal(s.rolls, 16);
});

test('shots put the other side on roll whatever the turn is', () => {
  // The same position with side 1 (the side with the blot) to move.
  const p = setup({ 10: 1, 6: 14 }, { 21: 1, 1: 14 }, 1);
  assert.equal(shots(p, 1).rolls, 16);
  assert.equal(p.turn, 1, 'the position is left as it was');
  // Side 2's own blot, on its 21-point, is side 1's 4-point: 2 from side 1's
  // 6-point and 6 from its 10-point, nothing in the way. Any 2 (11 rolls), a
  // 6 without a 2 (9), 1-1 (6/5/4), 5-1 (10/5/4, 2 rolls), 3-3 (10/7/4). 24.
  assert.deepEqual(shots(p, 2), { rolls: 24, blots: [{ point: 20, rolls: 24 }] });
  // With side 1's checkers all past it, nothing can hit it.
  assert.deepEqual(shots(setup({ 3: 15 }, { 21: 1, 1: 14 }), 2), { rolls: 0, blots: [{ point: 20, rolls: 0 }] });
});

test('two blots: a roll that hits either counts once', () => {
  // Side 2 has two checkers on its 24-point. Side 1 has blots on its 4-point
  // (side 2's 21-point, 3 away) and its 2-point (side 2's 23-point, 1 away).
  // The 2-point blot: any 1, 11 rolls. The 4-point blot: any 3 (11), 2-1 (2:
  // 24/22/21 over the empty 22-point, or 24/23*/21*), 1-1 (1). 14 rolls.
  // Either: a roll with a 1 or a 3 (36 - 16 with neither = 20). 2-1 and 1-1
  // have a 1 already. 20 in all.
  const p = setup({ 24: 2, 1: 13 }, { 6: 13, 4: 1, 2: 1 }, 2);
  assert.deepEqual(shots(p, 1), { rolls: 20, blots: [{ point: 1, rolls: 11 }, { point: 3, rolls: 14 }] });
});

test('a checker on the bar is not a blot', () => {
  const p = setup({ bar: 1, 6: 14 }, { 6: 15 });
  assert.deepEqual(blots(p, 1), []);
  assert.deepEqual(madePoints(p, 1), [5]);
});

test('primes and races', () => {
  // The 4- to 8-points are made; the stack on the 2-point is apart from them.
  // (The plan had the stack on the 3-point, which makes a run of six: 3 to 8.)
  const p = setup({ 8: 2, 7: 2, 6: 2, 5: 2, 4: 2, 2: 5 }, { 24: 2, 1: 13 });
  assert.deepEqual(longestPrime(p, 1), { length: 5, from: 3, to: 7 });
  const six = setup({ 8: 2, 7: 2, 6: 2, 5: 2, 4: 2, 3: 5 }, { 24: 2, 1: 13 });
  assert.deepEqual(longestPrime(six, 1), { length: 6, from: 2, to: 7 });
  assert.deepEqual(longestPrime(setup({ 6: 1 }, { 6: 15 }), 1), { length: 0, from: -1, to: -1 });
  const race = setup({ 6: 5, 5: 5, 4: 5 }, { 6: 5, 5: 5, 3: 5 });
  assert.equal(contact(race), false);
  assert.equal(pipLead(race, 1), -5, 'side 1 has 75 pips to go, side 2 has 70');
  assert.equal(pipLead(race, 2), 5);
});

test('contact', () => {
  // Side 1's rearmost checker is on its 12-point; side 2's on its 12-point is
  // side 1's 13-point: they have passed each other.
  assert.equal(contact(setup({ 12: 1, 6: 14 }, { 12: 1, 6: 14 })), false);
  // Both on their 13-points (side 2's is side 1's 12-point): each has the other still to pass.
  assert.equal(contact(setup({ 13: 1, 6: 14 }, { 13: 1, 6: 14 })), true);
  // A checker on the bar has every other checker still to pass.
  assert.equal(contact(setup({ bar: 1, 1: 14 }, { 1: 15 })), true);
});

test('home board points, anchors and points to make', () => {
  const p = setup({ 24: 1, 21: 2, 20: 1, 13: 3, 8: 1, 6: 3, 4: 2, 1: 2 }, { 23: 2, 13: 5, 8: 3, 6: 5 });
  assert.deepEqual(homeBoardPoints(p, 1), [0, 3, 5]);
  assert.deepEqual(anchors(p, 1), [20]);
  // 4-2: 24/20 makes the 20-point. 6/2 4/2 would make the 2-point, but side 2
  // holds it (its 23-point). 13/9 and 13/11 land alone; 8/4 and 6/4 add to a
  // point already made. Only the 20-point is new.
  assert.deepEqual(makeable(p, [4, 2]), [19]);
});
