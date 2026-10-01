import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Position, BAR, OFF, legalPlays, stepsFrom, destinations, formatPlay, parsePlay } from '../src/board.js';
import { setup } from './board.test.js';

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
