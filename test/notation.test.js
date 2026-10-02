import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Position, BAR, OFF, outcome, legalPlays, stepsFrom, destinations, formatPlay, parsePlay } from '../src/board.js';
import { setup } from './board.test.js';
import { rng, rollDice } from '../src/dice.js';

test('formats plays in standard notation', () => {
  assert.equal(formatPlay([{ from: 23, to: 17, die: 6 }, { from: 12, to: 9, die: 3 }]), '24/18 13/10');
  assert.equal(formatPlay([{ from: BAR, to: 21, die: 3, hit: true }]), 'bar/22*');
  assert.equal(formatPlay([{ from: 5, to: OFF, die: 6 }, { from: 5, to: OFF, die: 6 }]), '6/off(2)');
  assert.equal(formatPlay([]), 'no play');
});

test('every legal play parses back to itself', () => {
  for (const dice of [[3, 1], [6, 5], [2, 2], [6, 6]]) {
    for (const p of legalPlays(Position.start(), dice)) {
      const back = parsePlay(formatPlay(p.steps), Position.start(), dice);
      assert.ok(back, formatPlay(p.steps));
      assert.equal(back.pos.key(), p.pos.key());
    }
  }
});

test('parses chained, spaced and upper-case forms', () => {
  const start = Position.start();
  assert.equal(parsePlay('24/13', start, [6, 5]).pos.key(), parsePlay('24/18 18/13', start, [6, 5]).pos.key());
  assert.equal(parsePlay('8/5, 6/5', start, [3, 1]).pos.key(), parsePlay('8/5 6/5', start, [3, 1]).pos.key());
  assert.equal(parsePlay('13/7(2)', start, [6, 6]), null, 'not a full play of 6-6');
  assert.ok(parsePlay('24/18(2) 13/7(2)', start, [6, 6]));
  assert.equal(parsePlay('nonsense', start, [3, 1]), null);
  assert.equal(parsePlay('24/19', start, [3, 1]), null, 'five pips with a 3 and a 1');
});

test('stepsFrom offers only steps that lead to a full play', () => {
  const p = setup({ 24: 1, 1: 14 }, { 7: 2 });   // 6-5: only 24/19 then 19/13
  const first = stepsFrom(p, [6, 5], []);
  assert.deepEqual(first.next.map(s => [s.from, s.to, s.die]), [[23, 18, 5]]);
  assert.equal(first.complete, false);
  const second = stepsFrom(p, [6, 5], first.next);
  assert.deepEqual(second.next.map(s => [s.from, s.to, s.die]), [[18, 12, 6]]);
  const done = stepsFrom(p, [6, 5], [...first.next, ...second.next]);
  assert.equal(done.complete, true);
  assert.equal(done.next.length, 0);
});

test('a roll with no play is complete at once', () => {
  const p = setup({ bar: 1, 6: 14 }, { 4: 2, 3: 2 });
  assert.deepEqual(stepsFrom(p, [4, 3], []), { next: [], complete: true, undoable: false });
});

test('destinations include the two-dice landing', () => {
  const d = destinations(Position.start(), [6, 5], [], 23);
  assert.deepEqual(d.map(x => x.to).sort((a, b) => a - b), [12, 17]);   // 24/13 and 24/18; 24/19 lands on their 6-point
  assert.equal(d.find(x => x.to === 12).path.length, 2);
  assert.equal(destinations(Position.start(), [6, 5], [], 0).length, 0);
});

// Side 1 (the mover) has one checker on its 13-point and fourteen on its 1-point,
// which cannot move (they are not all home, so no bearing off, and nothing lies
// beyond them). Side 2's blot stands on side 2's 13-point, which is the mover's
// 12-point. Rolling 3-1 the lone checker goes 13/9 two ways: via the 12-point
// (1 first), hitting the blot, or via the 10-point (3 first), hitting nothing.
// Same net movement, different positions.
const hitOrNot = () => setup({ 13: 1, 1: 14 }, { 13: 1, 1: 14 });

test('a hit marked with * picks the hitting play, its absence the other', () => {
  const p = hitOrNot(), dice = [3, 1];
  const plays = legalPlays(p, dice);
  assert.equal(plays.length, 2);
  const hitting = plays.find(x => x.steps.some(s => s.hit)), quiet = plays.find(x => !x.steps.some(s => s.hit));
  for (const t of ['13/12*/9', '13/12* 12/9']) assert.equal(parsePlay(t, p, dice).pos.key(), hitting.pos.key(), t);
  assert.equal(parsePlay('13/9*', p, dice), null, 'a hit on the final point, where there is no blot');
  for (const t of ['13/10/9', '13/10 10/9', '13/9']) assert.equal(parsePlay(t, p, dice).pos.key(), quiet.pos.key(), t);
  for (const x of plays) assert.equal(parsePlay(formatPlay(x.steps), p, dice).pos.key(), x.pos.key());
});

test('a hit on the final point is told from one on the way', () => {
  // The blot is on the mover's 9-point (side 2's 16-point) and the 12-point is open:
  // 13/9* (via 12 or 10) hits at the end, and only that play is legal.
  const p = setup({ 13: 1, 1: 14 }, { 16: 1, 1: 14 }), dice = [3, 1];
  assert.equal(parsePlay('13/12/9*', p, dice).pos.key(), parsePlay('13/10/9*', p, dice).pos.key());
  assert.equal(parsePlay('13/9', p, dice).pos.key(), parsePlay('13/9*', p, dice).pos.key(), 'only one candidate: an unmarked hit is accepted');
  assert.equal(parsePlay('13/12*/9', p, dice), null, 'no blot on the 12-point');
});

test('text with no hit marked: the quiet play if there is one, else ambiguous unless unique', () => {
  const dice = [3, 1];
  // Blots on both the 12- and the 10-point: 13/12*/9 and 13/10*/9 both hit, differently.
  const both = setup({ 13: 1, 1: 14 }, { 13: 1, 15: 1, 1: 13 });
  assert.equal(legalPlays(both, dice).length, 2);
  assert.equal(parsePlay('13/9', both, dice), null, 'ambiguous: every candidate hits');
  assert.notEqual(parsePlay('13/12*/9', both, dice).pos.key(), parsePlay('13/10*/9', both, dice).pos.key());
  // The 10-point closed: only the hit via the 12-point is legal, so unmarked 13/9 means it.
  const one = setup({ 13: 1, 1: 14 }, { 13: 1, 15: 2, 1: 12 });
  assert.equal(parsePlay('13/9', one, dice).pos.key(), parsePlay('13/12*/9', one, dice).pos.key());
  // Quiet and hitting plays share the net movement: the quiet one wins.
  const mixed = hitOrNot();
  assert.ok(!parsePlay('13/9', mixed, dice).steps.some(s => s.hit));
});

test('every legal play of 200 seeded random positions round-trips', () => {
  const rand = rng(12345);
  let pos = Position.start(), checked = 0, hitShared = 0;
  for (let n = 0; n < 200; n++) {
    const dice = rollDice(rand), plays = legalPlays(pos, dice);
    for (const p of plays) {
      const back = parsePlay(formatPlay(p.steps), pos, dice);
      assert.ok(back, `${pos.key()} ${dice} ${formatPlay(p.steps)}`);
      assert.equal(back.pos.key(), p.pos.key(), `${pos.key()} ${dice} ${formatPlay(p.steps)}`);
      checked++;
    }
    pos = plays[Math.floor(rand() * plays.length)].pos;
    if (outcome(pos)) pos = Position.start();
  }
  assert.ok(checked > 1000);
});

test('junk is not a play', () => {
  const start = Position.start(), dice = [3, 1];
  const stuck = setup({ bar: 1, 6: 14 }, { 4: 2, 3: 2 });   // 4-3 cannot enter: no play
  for (const t of ['no', 'none', 'pass', '-', 'No Play', ' pass ']) assert.equal(parsePlay(t, stuck, [4, 3]).steps.length, 0, t);
  for (const t of ['nonsense', 'passed', 'nothing', '-x', 'no play 8/5 6/5', 'no 8/5', 'pass pass', '']) assert.equal(parsePlay(t, stuck, [4, 3]), null, t);
  assert.equal(parsePlay('0/off', start, dice), null);
  assert.equal(parsePlay('8/0', start, dice), null);
  assert.equal(parsePlay('25/22', start, dice), null);
  assert.equal(parsePlay('8/5 6/5(0)', start, dice), null);
  assert.equal(parsePlay('8/5(0) 6/5', start, dice), null);
  assert.ok(parsePlay('8/5 6/5', start, dice));
});
