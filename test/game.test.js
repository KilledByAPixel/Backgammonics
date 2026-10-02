import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../src/game.js';
import { legalPlays, Position, BAR } from '../src/board.js';

const first = (g) => legalPlays(g.current.pos, g.current.dice)[0].steps;

test('the opening roll decides who starts and can\'t be a double', () => {
  const g = new Game();
  assert.equal(g.current.phase, 'opening');
  assert.equal(g.roll([3, 3]), null);
  assert.equal(g.canDouble(), false);
  const r = g.roll([2, 5]);
  assert.equal(r.kind, 'roll');
  assert.equal(r.pos.turn, 2);
  assert.equal(r.phase, 'play');
});

test('a turn is a roll and a play, and the turn passes', () => {
  const g = new Game();
  g.roll([6, 5]);
  assert.equal(g.play([{ from: 0, to: 5, die: 5 }]), null, 'not a legal play');
  const n = g.play(first(g));
  assert.equal(n.kind, 'play');
  assert.equal(n.side, 1);
  assert.equal(n.pos.turn, 2);
  assert.equal(n.phase, 'roll');
});

test('take-back keeps the dice; a new line rolls again', () => {
  const g = new Game();
  g.roll([6, 5]);
  const a = g.play(first(g));
  g.undo();
  assert.equal(g.current.kind, 'roll');
  assert.deepEqual(g.current.dice, [6, 5]);
  const other = legalPlays(g.current.pos, [6, 5])[1].steps;
  const b = g.play(other);
  assert.notEqual(a, b);
  assert.equal(g.current.parent.children.length, 2);
  g.undo();                              // (the brief's test omitted this: play() is only valid at the roll)
  assert.equal(g.play(other), b, 'the same play re-uses its branch');
});

test('doubling: centre, ownership, take and pass', () => {
  const g = new Game();
  g.roll([6, 5]); g.play(first(g));
  assert.equal(g.canDouble(), true);
  const d = g.double();
  assert.equal(d.phase, 'answer');
  assert.equal(g.roll([1, 2]), null, 'a double must be answered first');
  const t = g.take();
  assert.deepEqual(t.pos.cube, { value: 2, owner: 1 }, 'side 2 doubled, side 1 owns the cube');
  assert.equal(t.pos.turn, 2);
  assert.equal(t.phase, 'roll');
  assert.equal(g.canDouble(), false, 'the doubler no longer has the cube');
  g.undo();
  const p = g.pass();
  assert.deepEqual(g.result(), { winner: 2, mult: 1, cube: 1, points: 1, how: 'pass' });
  assert.equal(p.phase, 'over');
});

test('no doubling with the cube off or at 64', () => {
  const off = new Game({ cube: false });
  off.roll([6, 5]); off.play(first(off));
  assert.equal(off.canDouble(), false);
  assert.equal(off.double(), null);
  const g = new Game();
  g.roll([6, 5]); g.play(first(g));
  g.current.pos.cube = { value: 64, owner: 2 };
  assert.equal(g.canDouble(), false);
});

test('results count gammons and the cube', () => {
  const g = new Game();
  g.roll([6, 5]);
  const n = g.play(first(g));
  n.pos.pts[1].fill(0);                       // side 1 has borne everything off
  n.pos.cube = { value: 4, owner: 2 };
  n.phase = 'over';
  // Side 2 still has its two checkers on its 24-point, in side 1's home board: a backgammon.
  assert.deepEqual(g.result(n), { winner: 1, mult: 3, cube: 4, points: 12, how: 'off' });
});

test('resigning loses the cube\'s value', () => {
  const g = new Game();
  g.roll([6, 5]); g.play(first(g));
  g.resign(2);
  assert.deepEqual(g.result(), { winner: 1, mult: 1, cube: 1, points: 1, how: 'resign' });
});

// Side 2 on the bar against side 1's closed board: nothing it rolls can be played.
function blockSide2(n) {
  n.pos.pts[2].fill(0); n.pos.pts[2][BAR] = 1; n.pos.pts[2][5] = 14;
  n.pos.pts[1].fill(0); for (let i = 0; i < 6; i++) n.pos.pts[1][i] = 2; n.pos.pts[1][7] = 3;
}

test('a roll that can\'t be played: the play node is empty and the turn passes', () => {
  const g = new Game();
  g.roll([6, 5]);
  const n = g.play(first(g));
  blockSide2(n);
  g.roll([4, 3]);
  const none = g.play([]);
  assert.ok(none);
  assert.equal(none.steps.length, 0);
  assert.equal(none.pos.turn, 1);
  // The brief expected null here, but with the cube on and centred, side 2 could have
  // doubled at n: a real decision, so take-back finds it. The blocked roll itself had
  // no choice and is skipped.
  assert.equal(g.decisionBefore(g.current, 2), n);
  // With no cube there is no decision in that turn to return to.
  const h = new Game({ cube: false });
  h.roll([6, 5]);
  blockSide2(h.play(first(h)));
  h.roll([4, 3]); h.play([]);
  assert.equal(h.decisionBefore(h.current, 2), null);
});

test('several blocked turns in a row are skipped by take-back', () => {
  const g = new Game({ cube: false });
  g.roll([6, 5]);
  blockSide2(g.play(first(g)));
  g.roll([4, 3]); assert.ok(g.play([]));       // side 2 blocked
  g.roll([6, 5]); assert.ok(g.play(first(g))); // side 1 plays, the board stays closed
  assert.equal(g.current.pos.turn, 2);
  g.roll([5, 2]);
  const second = g.play([]);                   // side 2 blocked again
  assert.ok(second);
  assert.equal(second.pos.turn, 1);
  assert.equal(g.decisionBefore(g.current, 2), null, 'both of side 2\'s turns had no choice');
  assert.notEqual(g.decisionBefore(g.current, 1), null, 'side 1 chose in between');
});

test('decisionBefore finds the player\'s last real choice', () => {
  const g = new Game({ cube: false });
  g.roll([6, 5]);                     // side 1 to play
  const myRoll = g.current;
  g.play(first(g));
  g.roll([3, 1]); g.play(first(g));   // side 2
  g.roll([4, 2]);                     // side 1 again, dice rolled
  assert.equal(g.decisionBefore(g.current, 1), myRoll);
});

test('decisionBefore finds a double to answer, and a roll that could have doubled', () => {
  const g = new Game();
  g.roll([6, 5]); g.play(first(g));
  const beforeDouble = g.current;     // side 2 to roll or double
  const d = g.double();
  const t = g.take();
  assert.equal(g.decisionBefore(t, 1), d, 'side 1 answered the double');
  assert.equal(g.decisionBefore(t, 2), beforeDouble, 'side 2 chose to double');
  assert.equal(g.decisionBefore(beforeDouble, 2), null);
});

test('nothing can be done out of turn, and a pass ends the game', () => {
  const g = new Game();
  assert.equal(g.play([]), null);
  assert.equal(g.take(), null);
  assert.equal(g.pass(), null);
  assert.equal(g.resign(1), null, 'nothing to resign before the opening roll');
  g.roll([6, 5]);
  assert.equal(g.roll([1, 2]), null, 'the roll has to be played first');
  g.play(first(g));
  g.double(); g.pass();
  assert.equal(g.current.phase, 'over');
  assert.equal(g.roll([1, 2]), null);
  assert.equal(g.resign(1), null);
});
