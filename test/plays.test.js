import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Position, BAR, OFF, legalPlays, sequences, applySteps } from '../src/board.js';
import { ROLLS } from '../src/dice.js';
import { setup } from './board.test.js';

const lists = (pos, dice) => legalPlays(pos, dice).map(p => p.steps.map(s => `${s.from === BAR ? 'bar' : s.from + 1}/${s.to === OFF ? 'off' : s.to + 1}${s.hit ? '*' : ''}`).join(' '));

test('every opening roll can be played in full, and passes the turn', () => {
  for (const { d1, d2 } of ROLLS) {
    const plays = legalPlays(Position.start(), [d1, d2]);
    assert.ok(plays.length > 1, `${d1}${d2}`);
    for (const p of plays) {
      assert.equal(p.steps.length, d1 === d2 ? 4 : 2, `${d1}${d2}`);
      assert.equal(p.pos.turn, 2);
      assert.equal(p.pos.pips(1), 167 - (d1 === d2 ? 4 * d1 : d1 + d2));
    }
    assert.equal(new Set(plays.map(p => p.pos.key())).size, plays.length, 'no position twice');
  }
});

test('a checker on the bar must enter first, and a closed point blocks it', () => {
  const p = setup({ bar: 1, 6: 14 }, { 4: 2, 6: 2 });       // their 4 and 6 are my 21 and 19
  const out = lists(p, [4, 3]);
  assert.ok(out.every(s => s.startsWith('bar/22')), out.join(' | '));   // the 4 (bar/21) is blocked
  assert.deepEqual(lists(setup({ bar: 1, 6: 14 }, { 4: 2, 3: 2 }), [4, 3]), [''], 'both entry points closed: no play');
});

test('both dice must be used when some play uses both', () => {
  // One checker left to run: 6 then 5 works only in one order.
  const p = setup({ 24: 1, 1: 14 }, { 7: 2 });               // their 7 is my 18: the 6 first is blocked
  assert.deepEqual(lists(p, [6, 5]), ['24/19 19/13']);
});

test('when only one die can be played, it must be the higher if either can', () => {
  const p = setup({ 24: 1, 1: 14 }, { 12: 2 });              // their 12 is my 13: 24/18/13 and 24/19/13 both blocked
  assert.deepEqual(lists(p, [6, 5]), ['24/18']);
});

test('a die that can be played alone is played when the other can\'t be', () => {
  const p = setup({ 24: 1, 1: 14 }, { 7: 2, 8: 2, 12: 2 });  // 6 blocked (18), 5 to 19 open, then 6 from 19 blocked (13)
  assert.deepEqual(lists(p, [6, 5]), ['24/19']);
});

test('doubles play four, or as many as can be played', () => {
  assert.ok(legalPlays(Position.start(), [3, 3]).every(p => p.steps.length === 4));
  const p = setup({ 24: 2, 1: 13 }, { 16: 2 });              // their 16 is my 9: 24/19/14 then blocked
  assert.deepEqual(lists(p, [5, 5]), ['24/19 24/19 19/14 19/14'], 'each goes 24/19/14, then the 9-point is closed');
});

test('hitting sends the blot to the bar', () => {
  const p = setup({ 8: 2, 6: 13 }, { 20: 1, 1: 14 });        // their 20 is my 5
  const hit = legalPlays(p, [3, 1]).find(x => x.steps.some(s => s.hit));
  assert.ok(hit);
  assert.equal(hit.pos.pts[2][BAR], 1);
  assert.equal(hit.pos.pts[2][19], 0);
});

test('bearing off: only with every checker home', () => {
  const p = setup({ 7: 1, 6: 2, 1: 12 }, { 1: 15 });
  assert.deepEqual(lists(p, [6, 2]).sort(), ['7/1 6/4', '7/5 6/off'], 'nothing bears off until the 7-point checker is home');
  assert.ok(lists(p, [1, 6]).includes('7/6 6/off'));
});

test('bearing off: a bigger die bears off from the highest point only', () => {
  const p = setup({ 4: 2, 2: 3 }, { 1: 15 });
  assert.deepEqual(lists(p, [6, 5]), ['4/off 4/off']);
  const q = setup({ 5: 1, 2: 3 }, { 1: 15 });
  // 6 then 3: 5/off, and the 3 bears off from the 2 (now the highest). 3 then 6: 5/2, and the 6 bears off from the 2.
  assert.deepEqual(lists(q, [6, 3]).sort(), ['5/2 2/off', '5/off 2/off']);
});

test('applySteps makes the steps without passing the turn', () => {
  const [first] = legalPlays(Position.start(), [6, 5]);
  const p = applySteps(Position.start(), first.steps);
  assert.equal(p.turn, 1);
  assert.deepEqual([...p.pts[1]], [...first.pos.pts[1]]);
});

test('sequences keeps every order for the board to follow', () => {
  const s = sequences(Position.start(), [6, 5], false);
  assert.ok(s.some(x => x.steps[0].die === 6) && s.some(x => x.steps[0].die === 5));
});
