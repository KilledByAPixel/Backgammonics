import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Turn } from '../src/turn.js';
import { Position, BAR, formatPlay, legalPlays } from '../src/board.js';
import { Game } from '../src/game.js';
import { setup } from './helpers.js';

test('click a checker, then a destination', () => {
  const t = new Turn(Position.start(), [6, 5]);
  assert.equal(t.click(23), 'selected');
  assert.deepEqual(t.targets().sort((a, b) => a - b), [12, 17]);
  assert.equal(t.click(12), 'moved');
  assert.equal(formatPlay(t.steps), '24/18 18/13');
  assert.equal(t.complete, true);
});

test('a checker with one destination is picked up like any other, and moves when the destination is clicked', () => {
  const t = new Turn(Position.start(), [3, 1]);
  t.click(7); t.click(4);
  assert.equal(formatPlay(t.steps), '8/5');
  assert.equal(t.click(5), 'selected', 'the 6-point checker has one place to go with the 1: it is shown, not made');
  assert.deepEqual(t.targets(), [4]);
  assert.equal(formatPlay(t.steps), '8/5', 'nothing has moved');
  assert.equal(t.complete, false);
  assert.equal(t.click(4), 'moved');
  assert.equal(formatPlay(t.steps), '8/5 6/5');
  assert.equal(t.complete, true);
});

test('a click on the picked-up checker puts it down; a click on another that can move picks that one up', () => {
  const t = new Turn(Position.start(), [3, 1]);
  assert.equal(t.click(7), 'selected');
  assert.equal(t.click(7), 'cleared', 'its own point again');
  assert.equal(t.selected, null);
  assert.equal(t.click(7), 'selected');
  assert.equal(t.click(12), 'selected', 'another checker that can move');
  assert.equal(t.selected, 12);
  assert.equal(t.steps.length, 0);
});

test('the points whose checkers can move now, with the dice still to play', () => {
  const t = new Turn(Position.start(), [3, 1]);
  assert.deepEqual(t.movablePoints(), [5, 7, 12, 23], 'the 6, 8, 13 and 24-points');
  for (const i of t.movablePoints()) assert.ok(t.movable(i));
  t.click(7); t.click(4);
  assert.deepEqual(t.movablePoints(), [4, 5, 7, 23], 'the 3 is played: the 13-point is blocked on the 1, the checker on the 5-point can go on');
  t.click(5);
  assert.deepEqual(t.movablePoints(), [4, 5, 7, 23], 'picking a checker up changes nothing');
  t.click(4);
  assert.deepEqual(t.movablePoints(), [], 'all dice played');
  // On the bar: only the bar.
  const bar = new Turn(setup({ bar: 1, 6: 3, 8: 2 }, { 24: 2, 21: 1 }, 1), [3, 1]);
  assert.deepEqual(bar.movablePoints(), [BAR]);
  // A roll with one legal play or none is filled in: nothing to pick.
  assert.deepEqual(new Turn(setup({ 24: 1, 1: 14 }, { 7: 2 }), [6, 5]).movablePoints(), []);
  assert.deepEqual(new Turn(setup({ bar: 1, 6: 14 }, { 4: 2, 3: 2 }), [4, 3]).movablePoints(), []);
});

test('a roll with one legal play is filled in and complete: the page makes it by itself', () => {
  const p = setup({ 24: 1, 1: 14 }, { 7: 2 });
  const t = new Turn(p, [6, 5]);
  assert.equal(t.forced, true, 'the only legal play is filled in');
  assert.equal(formatPlay(t.steps), '24/19 19/13');
  assert.equal(t.complete, true);
});

test('undo takes back one checker move at a time', () => {
  const t = new Turn(Position.start(), [3, 1]);
  t.click(7); t.click(4);
  assert.equal(formatPlay(t.steps), '8/5');
  assert.equal(t.complete, false);
  assert.equal(t.click(5), 'selected');
  assert.equal(t.click(4), 'moved');
  assert.equal(t.complete, true);
  t.undo();
  assert.equal(formatPlay(t.steps), '8/5');
  t.undo();
  assert.equal(t.steps.length, 0);
});

test('clicks that mean nothing do nothing', () => {
  const t = new Turn(Position.start(), [3, 1]);
  assert.equal(t.click(0), 'none', 'an empty point');
  assert.equal(t.click(BAR), 'none');
  t.click(7);
  assert.equal(t.click(20), 'cleared');
  assert.equal(t.selected, null);
});

test('no legal play: forced, empty and complete', () => {
  const p = setup({ bar: 1, 6: 14 }, { 4: 2, 3: 2 });
  const t = new Turn(p, [4, 3]);
  assert.deepEqual([t.forced, t.complete, t.steps.length], [true, true, 0]);
});

test('whatever is clicked, a finished turn is a legal play', () => {
  const t = new Turn(Position.start(), [4, 4]);
  for (const pt of [23, 19, 23, 19, 12, 8, 12, 8, 5, 1, 7, 3]) { if (t.complete) break; t.click(pt); }
  assert.ok(t.complete);
  assert.ok(legalPlays(Position.start(), [4, 4]).some(p => formatPlay(p.steps) === formatPlay(t.steps)));
});

// ------------------------------------------------------------------ the flow the page relies on

// A legal game that leaves side 1 on the bar against side 2's closed board
// (side 1 has already failed to enter three times running).
const CLOSED = ['backgammon 1 cube off', '24: 8/4 6/4', '66: 24/18(2) 13/7(2)', '55: 8/3(2) 6/1(2)', '25: 8/6 7/2', '65: 24/18* 18/13',
  '11: no play', '44: 13/9(2) 9/5(2)', '16: no play', '56: 13/8 8/2', '54: no play', '65: 13/8 8/2', ''].join('\n');

test('no legal play, several turns running: each turn is an empty forced play, and take-back skips them all', () => {
  const g = Game.fromText(CLOSED);
  g.goTo(g.line(g.root).at(-1));
  const closed = pos => [0, 1, 2, 3, 4, 5].every(i => pos.pts[2][i] >= 2);
  for (let round = 0; round < 3; round++) {
    assert.deepEqual([g.current.phase, g.current.pos.turn], ['roll', 1]);
    assert.ok(closed(g.current.pos) && g.current.pos.pts[1][BAR] > 0, 'on the bar against a closed board');
    for (let a = 1; a <= 6; a++) for (let b = 1; b <= a; b++) {
      const t = new Turn(g.current.pos, [a, b]);
      assert.deepEqual([t.forced, t.complete, t.steps.length], [true, true, 0], `${a}${b}`);
      assert.equal(t.click(BAR), 'none');
      t.undo();
      assert.equal(t.complete, true, 'nothing to undo');
    }
    g.roll([6, 5]);
    assert.equal(g.play(new Turn(g.current.pos, g.current.dice).steps).kind, 'play', 'the pass is recorded as an empty play');
    // Side 2 plays on, keeping its board closed.
    let kept = null;
    for (let a = 1; a <= 6 && !kept; a++) for (let b = 1; b <= 6 && !kept; b++) {
      const p = legalPlays(g.current.pos, [a, b]).find(x => x.steps.length && closed(x.pos));
      if (p) kept = { dice: [a, b], steps: p.steps };
    }
    assert.ok(kept, 'side 2 has a spare checker to move');
    g.roll(kept.dice); g.play(kept.steps);
  }
  const back = g.decisionBefore(g.current, 1);
  assert.deepEqual([back.kind, back.dice, back.pos.turn], ['roll', [2, 5], 1], 'side 1\'s last roll with a choice');
});

test('a turn is complete exactly when its steps make a legal play, and a put-back checker makes it unfinished again', () => {
  // The page ends the turn by itself when `complete` turns true, and calls that off when it turns false.
  const g = new Game({ cube: false });
  g.roll([3, 1]);
  const t = new Turn(g.current.pos, g.current.dice);
  assert.equal(t.complete, false);
  t.click(7); t.click(4);
  assert.equal(t.complete, false, 'one die left');
  t.click(5); t.click(4);
  assert.equal(t.complete, true);
  assert.deepEqual(t.movablePoints(), []);
  t.undo();
  assert.equal(t.complete, false, 'the last checker put back');
  assert.equal(g.play(t.steps), null, 'an unfinished turn is not a play');
  assert.equal(g.current.kind, 'roll');
  t.click(23); t.click(22);
  assert.equal(t.complete, true);
  assert.equal(formatPlay(g.play(t.steps).steps), '24/23 8/5');
  // Only part of a roll can be played: complete after that part.
  const part = new Turn(setup({ 13: 1, 6: 2, 1: 12 }, { 12: 2, 7: 2, 2: 2, 1: 2 }, 1), [6, 5]);
  if (!part.forced) { for (const i of part.movablePoints()) { part.click(i); const to = part.targets()[0]; if (to !== undefined) part.click(to); if (part.complete) break; } }
  assert.equal(part.complete, true);
});

test('a finished play is made once', () => {
  const g = new Game({ cube: false });
  g.roll([3, 1]);
  const t = new Turn(g.current.pos, g.current.dice);
  t.click(7); t.click(4); t.click(5); t.click(4);
  assert.equal(t.click(12), 'none', 'a finished turn takes no more checkers');
  const roll = g.current;
  assert.ok(g.play(t.steps));
  assert.equal(g.play(t.steps), null, 'the turn has passed on');
  assert.equal(g.roll([3, 1]).parent.kind, 'play');
  assert.equal(g.roll([4, 2]), null, 'and so has the roll');
  assert.equal(roll.children.length, 1);
});

test('a saved game that was cut short does not load', () => {
  assert.throws(() => Game.fromText('backgammon 1 cube on\n63: 24/18 13/1'), /isn't a legal play/);
  assert.throws(() => Game.fromText('not json'), /isn't a game record/);
});

test('a saved turn is put back, and a stale one is dropped at the first step that does not fit', () => {
  const t = new Turn(Position.start(), [3, 1]);
  t.click(7); t.click(4);
  const saved = JSON.parse(JSON.stringify(t.paths));
  const again = new Turn(Position.start(), [3, 1]);
  assert.equal(again.resume(saved), true);
  assert.equal(formatPlay(again.steps), '8/5');
  again.undo();
  assert.equal(again.steps.length, 0, 'one checker move, as it was made');
  const other = new Turn(Position.start(), [6, 5]);
  assert.equal(other.resume(saved), false);
  assert.equal(other.steps.length, 0);
});

test('a click that is on none of the mover\'s places puts a picked-up checker down', () => {
  const t = new Turn(Position.start(), [3, 1]);
  assert.equal(t.click(null), 'none', 'nothing picked up');
  assert.equal(t.click(7), 'selected');
  assert.equal(t.click(null), 'cleared', 'the other side\'s bar or tray');
  assert.equal(t.selected, null);
  assert.equal(t.click(7), 'selected');
  assert.equal(t.click(2.5), 'cleared');
  assert.equal(t.steps.length, 0);
});
