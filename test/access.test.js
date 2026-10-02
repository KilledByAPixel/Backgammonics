// The words for the keyboard and the screen reader (src/access.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickupPhrase, linkPoints, pointReadout, playPhrase, cubePhrase, cubeLabel, resultPhrase, positionPhrase, plainText, forEar, rollPhrase, stepWords, diceWords, boardLabel } from '../src/access.js';
import { Position, BAR, OFF, parsePlay } from '../src/board.js';
import { Turn } from '../src/turn.js';
import { Game } from '../src/game.js';
import { setup } from './helpers.js';

const names = { whose: c => c === 1 ? 'your' : 'their' };
const who = c => c === 1 ? 'You' : 'The AI';
const step = (from, to, hit = false) => ({ from, to, die: 0, hit });

// ------------------------------------------------------------------ pointReadout

test('pointReadout: your own point, with checkers that can move and that cannot', () => {
  const start = Position.start(1), turn = new Turn(start, [3, 1]);
  assert.equal(pointReadout(start, 1, 5, turn, names), 'Your 6-point: 5 of your checkers. Can move.');
  assert.equal(pointReadout(start, 1, 12, turn, names), 'Your 13-point: 5 of your checkers. Can move.');
  // A checker on the bar must come in first: nothing else moves.
  const barPos = setup({ bar: 1, 6: 3, 8: 2 }, { 24: 2, 21: 1 }, 1), bt = new Turn(barPos, [3, 1]);
  assert.equal(pointReadout(barPos, 1, 5, bt, names), 'Your 6-point: 3 of your checkers. Cannot move this turn.');
  assert.equal(pointReadout(barPos, 1, 7, bt, names), 'Your 8-point: 2 of your checkers. Cannot move this turn.');
});

test('pointReadout: without a turn in hand nothing is said about moving', () => {
  const start = Position.start(1);
  assert.equal(pointReadout(start, 1, 5, null, names), 'Your 6-point: 5 of your checkers.');
});

test('pointReadout: an empty point is named in your numbering', () => {
  const start = Position.start(1);
  assert.equal(pointReadout(start, 1, 1, null, names), 'Your 2-point: empty.');
  assert.equal(pointReadout(start, 1, 20, null, names), 'Your 21-point: empty.');
});

test('pointReadout: the other side\'s closed point and its blot', () => {
  const start = Position.start(1);
  assert.equal(pointReadout(start, 1, 18, null, names), 'Their 6-point: closed, 5 checkers.');
  assert.equal(pointReadout(start, 1, 0, null, names), 'Their 24-point: closed, 2 checkers.');
  const pos = setup({ 8: 2, 13: 2 }, { 20: 1 }, 1);
  assert.equal(pointReadout(pos, 1, 4, null, names), 'Their 20-point: 1 checker.', 'nothing to hit with, no turn');
  const turn = new Turn(pos, [3, 1]);
  assert.equal(pointReadout(pos, 1, 4, turn, names), 'Their 20-point: 1 checker. It can be hit.');
});

test('pointReadout: the bar and the trays', () => {
  const pos = setup({ bar: 1, 6: 3, 8: 2 }, { 24: 2, 21: 1 }, 1), turn = new Turn(pos, [3, 1]);
  assert.equal(pointReadout(pos, 1, 'bar1', turn, names), 'The bar: 1 of your checkers. Must enter first.');
  assert.equal(pointReadout(pos, 1, 'bar2', turn, names), 'The bar: none of their checkers.');
  const start = Position.start(1);
  assert.equal(pointReadout(start, 1, 'bar1', null, names), 'The bar: none of your checkers.');
  const hit = setup({ 6: 5 }, { bar: 2, 24: 1 }, 1);
  assert.equal(pointReadout(hit, 1, 'bar2', null, names), 'The bar: 2 of their checkers.');
  const home = setup({ 3: 11 }, { 1: 15 }, 1);
  assert.equal(pointReadout(home, 1, 'off1', null, names), 'Your tray: 4 checkers off.');
  assert.equal(pointReadout(home, 1, 'off2', null, names), 'Their tray: no checkers off.');
  assert.equal(pointReadout(setup({ 3: 14 }, { 1: 15 }, 1), 1, 'off1', null, names), 'Your tray: 1 checker off.');
});

test('pointReadout: with a checker picked up, the points it can go to say so', () => {
  const start = Position.start(1), turn = new Turn(start, [3, 1]);
  assert.equal(turn.click(7), 'selected');
  assert.equal(pointReadout(start, 1, 7, turn, names), 'Your 8-point: 3 of your checkers. Picked up.');
  assert.equal(pointReadout(start, 1, 4, turn, names), 'Your 5-point: empty. Enter to move here.');
  assert.equal(pointReadout(start, 1, 6, turn, names), 'Your 7-point: empty. Enter to move here.');
  assert.equal(pointReadout(start, 1, 3, turn, names), 'Your 4-point: empty. Enter to move here.', 'both dice on one checker');
  assert.equal(pointReadout(start, 1, 2, turn, names), 'Your 3-point: empty.');
  // Landing on the other side's blot.
  const pos = setup({ 8: 2, 13: 2 }, { 20: 1 }, 1), t2 = new Turn(pos, [3, 1]);
  t2.click(7);
  assert.equal(pointReadout(pos, 1, 4, t2, names), 'Their 20-point: 1 checker. Enter to move here and hit.');
  // The tray, when the checker can bear off.
  const home = setup({ 4: 2, 3: 9 }, {}, 1), t3 = new Turn(home, [3, 1]);
  assert.equal(t3.click(2), 'selected');
  assert.equal(pointReadout(home, 1, 'off1', t3, names), 'Your tray: 4 checkers off. Enter to bear off here.');
  assert.equal(pointReadout(home, 1, 'off2', t3, names), 'Their tray: 15 checkers off.');
});

test('pickupPhrase: where the picked-up checker can go, one place or several', () => {
  assert.equal(pickupPhrase([6]), 'Picked up. It can go to 7.');
  assert.equal(pickupPhrase([6, 4]), 'Picked up. It can go to 7 or 5.');
  assert.equal(pickupPhrase([6, 4, 3]), 'Picked up. It can go to 7, 5 or 4.');
  assert.equal(pickupPhrase([OFF]), 'Picked up. It can bear off.');
  assert.equal(pickupPhrase([2, OFF]), 'Picked up. It can go to 3 or bear off.');
});

test('pointReadout: a checker with one place to go is picked up and the place says so; "Can move" is said of the points the board rings', () => {
  const start = Position.start(1), turn = new Turn(start, [3, 1]);
  for (let i = 0; i < 24; i++) {
    if (!start.pts[1][i]) continue;
    assert.equal(pointReadout(start, 1, i, turn, names).endsWith(' Can move.'), turn.movablePoints().includes(i), `point ${i + 1}`);
  }
  turn.click(7); turn.click(4);
  assert.equal(turn.click(5), 'selected');
  assert.equal(pickupPhrase(turn.targets()), 'Picked up. It can go to 5.');
  assert.equal(pointReadout(start, 1, 5, turn, names), 'Your 6-point: 5 of your checkers. Picked up.');
  assert.equal(pointReadout(start, 1, 4, turn, names), 'Your 5-point: empty. Enter to move here.');
  assert.equal(turn.steps.length, 1, 'still on its point');
});

test('pointReadout: when the turn is complete nothing more can move; the sides may be named by colour', () => {
  const pos = setup({ 6: 5 }, {}, 1), turn = new Turn(pos, [6, 5]);
  assert.ok(turn.forced);
  assert.equal(pointReadout(pos, 1, 5, turn, names), 'Your 6-point: 5 of your checkers.');
  const colours = { whose: c => c === 1 ? "Light's" : "Dark's" };
  assert.equal(pointReadout(Position.start(1), 1, 18, null, colours), "Dark's 6-point: closed, 5 checkers.");
  assert.equal(pointReadout(Position.start(1), 1, 'off2', null, colours), "Dark's tray: no checkers off.");
});

// ------------------------------------------------------------------ plays, rolls

test('playPhrase: a plain play, a hit, the bar, bearing off, one die, no play', () => {
  assert.equal(playPhrase('You', [step(23, 17), step(12, 9)], [6, 3]), 'You rolled 6 and 3 and played 24 to 18, 13 to 10.');
  assert.equal(playPhrase('The AI', [step(12, 9), step(23, 17)], [3, 6]), 'The AI rolled 3 and 6 and played 24 to 18, 13 to 10.', 'highest point first');
  assert.equal(playPhrase('You', [step(23, 18, true), step(12, 8)], [5, 4]), 'You rolled 5 and 4 and played 24 to 19, hitting, 13 to 9.');
  assert.equal(playPhrase('You', [step(BAR, 21, true), step(12, 8)], [3, 4]), 'You rolled 3 and 4 and played bar to 22, hitting, 13 to 9.');
  assert.equal(playPhrase('You', [step(BAR, 21), step(12, 11)], [3, 1]), 'You rolled 3 and 1 and played bar to 22, 13 to 12.');
  assert.equal(playPhrase('You', [step(5, OFF), step(3, OFF)], [6, 4]), 'You rolled 6 and 4 and played 6 off, 4 off.');
  assert.equal(playPhrase('You', [step(5, OFF), step(5, OFF), step(4, OFF), step(4, OFF)], [6, 6]), 'You rolled double 6 and played 6 off, twice, 5 off, twice.');
  assert.equal(playPhrase('You', [step(5, OFF), step(5, OFF)], [6, 6]), 'You rolled double 6 and played 6 off, twice. Only two of the four dice could be played.');
  assert.equal(playPhrase('You', [step(12, 6)], [6, 5]), 'You rolled 6 and 5 and played 13 to 7. Only one die could be played.');
  assert.equal(playPhrase('You', [step(23, 21), step(23, 21), step(12, 10), step(12, 10)], [2, 2]), 'You rolled double 2 and played 24 to 22, twice, 13 to 11, twice.');
  assert.equal(playPhrase('You', [], [4, 3]), 'You rolled 4 and 3 and could not move.');
  assert.equal(playPhrase('The AI', [], [4, 4]), 'The AI rolled double 4 and could not move.');
});

test('rolls, dice and steps for the ear', () => {
  assert.equal(rollPhrase('You', [6, 3]), 'You rolled 6 and 3.');
  assert.equal(rollPhrase('The AI', [2, 2]), 'The AI rolled double 2.');
  assert.equal(rollPhrase('You', [3, 1], true), 'Opening roll: 3 and 1. You start.');
  assert.equal(rollPhrase('The AI', [1, 3], true), 'Opening roll: 1 and 3. The AI starts.');
  assert.equal(diceWords([5, 5]), 'double 5');
  assert.equal(stepWords([step(23, 20, true)]), '24 to 21, hitting');
  assert.equal(stepWords([step(7, 4), step(7, 4), step(7, 4)]), '8 to 5, three times');
});

test('forEar: notation in a sentence is said in words', () => {
  assert.equal(forEar("Coach's play: 24/18 13/10."), "Coach's play: 24 to 18, 13 to 10.");
  assert.equal(forEar('Hit with bar/22*/18 or 6/off(2).'), 'Hit with bar to 22, hitting, 22 to 18 or 6 off, twice.');
  assert.equal(forEar('Back to 6-3.'), 'Back to 6 and 3.');
  assert.equal(forEar('Back to 4-4.'), 'Back to double 4.');
  assert.equal(forEar('13/10(3) 8/5*'), '13 to 10, three times, 8 to 5, hitting');
  assert.equal(forEar('Make your 5-point. 50% of 24/7 games'), 'Make your 5-point. 50% of 24 to 7 games');
});

// ------------------------------------------------------------------ the cube and the result

test('cubePhrase: double, take, pass, resign', () => {
  assert.equal(cubePhrase('The AI', 'double', 2), 'The AI doubles to 2.');
  assert.equal(cubePhrase('You', 'double', 4), 'You double to 4.');
  assert.equal(cubePhrase('You', 'take', 2), 'You take. The cube is yours at 2.');
  assert.equal(cubePhrase('The AI', 'take', 4), "The AI takes. The cube is the AI's at 4.");
  assert.equal(cubePhrase('Dark', 'take', 2), "Dark takes. The cube is Dark's at 2.");
  assert.equal(cubePhrase('You', 'pass', 1), 'You pass and lose 1 point.');
  assert.equal(cubePhrase('You', 'pass', 2), 'You pass and lose 2 points.');
  assert.equal(cubePhrase('The AI', 'pass', 1), 'The AI passes and loses 1 point.');
  assert.equal(cubePhrase('You', 'resign', 2), 'You resign and lose 2 points.');
  assert.equal(cubePhrase('The AI', 'resign', 1), 'The AI resigns and loses 1 point.');
});

test('resultPhrase: single, gammon, backgammon, a pass and a resignation', () => {
  const r = (winner, mult, cube, how = 'off') => ({ winner, mult, cube, points: mult * cube, how });
  assert.equal(resultPhrase(r(1, 1, 1), who), 'You win: 1 point.');
  assert.equal(resultPhrase(r(1, 2, 2), who), 'You win a gammon: 4 points.');
  assert.equal(resultPhrase(r(2, 3, 2), who), 'The AI wins a backgammon: 6 points.');
  assert.equal(resultPhrase(r(2, 1, 4), who), 'The AI wins: 4 points.');
  assert.equal(resultPhrase(r(1, 1, 1, 'pass'), who), 'You win: the AI passed the double. 1 point.');
  assert.equal(resultPhrase(r(2, 1, 2, 'pass'), who), 'The AI wins: you passed the double. 2 points.');
  assert.equal(resultPhrase(r(2, 1, 2, 'resign'), who), 'The AI wins: you resigned. 2 points.');
  assert.equal(resultPhrase(r(1, 1, 1, 'resign'), who), 'You win: the AI resigned. 1 point.');
  assert.equal(resultPhrase(r(1, 2, 1), c => c === 1 ? 'Light' : 'Dark'), 'Light wins a gammon: 2 points.');
});

// ------------------------------------------------------------------ the game, node by node

test('positionPhrase: stepping through the game', () => {
  const g = new Game({ cube: true });
  assert.equal(positionPhrase(g.root, who), 'The start of the game.');
  const open = g.roll([3, 1]);
  assert.equal(positionPhrase(open, who), 'Turn 1. Opening roll: 3 and 1. You start.');
  const p = parsePlay('8/5 6/5', open.pos, open.dice);
  const play = g.play(p.steps);
  assert.equal(positionPhrase(play, who), 'Turn 1. You rolled 3 and 1 and played 8 to 5, 6 to 5.');
  const dbl = g.double();
  assert.equal(positionPhrase(dbl, who), 'Turn 2. The AI doubles to 2.');
  const take = g.take();
  assert.equal(positionPhrase(take, who), 'Turn 2. You take. The cube is yours at 2.');
  const roll = g.roll([6, 5]);
  assert.equal(positionPhrase(roll, who), 'Turn 2. The AI rolled 6 and 5.');
  const g2 = new Game({ cube: true });
  g2.roll([3, 1]); g2.play(parsePlay('8/5 6/5', g2.current.pos, [3, 1]).steps);
  g2.double();
  assert.equal(positionPhrase(g2.pass(), who), 'Turn 2. You pass and lose 1 point.', 'the side that gave up is the one named');
  const g3 = new Game({ cube: true });
  g3.roll([3, 1]);
  assert.equal(positionPhrase(g3.resign(1), who), 'Turn 1. You resign and lose 1 point.');
});

test('positionPhrase: a play with no move, and one that could be played only in part', () => {
  const g = new Game({ cube: false });
  const pos = setup({ bar: 1, 6: 3 }, { 2: 2, 3: 2 }, 1);
  g.root.pos = pos; g.root.phase = 'roll';
  const roll = g.roll([3, 2]);
  const play = g.play([]);
  assert.equal(positionPhrase(roll, who), 'Turn 1. You rolled 3 and 2.');
  assert.equal(positionPhrase(play, who), 'Turn 1. You rolled 3 and 2 and could not move.');
});

// ------------------------------------------------------------------ text

test('plainText: tags go, entities and spacing are tidied', () => {
  assert.equal(plainText('<p>Make the <b>5-point</b>.</p>\n<ul><li>One</li>  <li>Two&nbsp;&amp; three</li></ul>'), 'Make the 5-point. One Two & three');
  assert.equal(plainText('<span class="pt">it&#39;s</span> &lt;ok&gt;'), "it's <ok>");
});

test('linkPoints: point names in the coach text carry the side and the point', () => {
  assert.equal(linkPoints('<p>Make your 5-point.</p>', 1), '<p>Make your <span class="pt" data-side="1" data-pt="4">5-point</span>.</p>');
  assert.equal(linkPoints('Hit on the bar-point', 2), 'Hit on the <span class="pt" data-side="2" data-pt="6">bar-point</span>');
  assert.equal(linkPoints('the 24-point and the 1-point', 2),
    'the <span class="pt" data-side="2" data-pt="23">24-point</span> and the <span class="pt" data-side="2" data-pt="0">1-point</span>');
  assert.equal(linkPoints('<span title="the 5-point">the 5-point</span>', 1), '<span title="the 5-point">the <span class="pt" data-side="1" data-pt="4">5-point</span></span>', 'not inside a tag');
  assert.equal(linkPoints('a 30-point lead, 0-point, 5 points', 1), 'a 30-point lead, 0-point, 5 points', 'only real points');
});

test('boardLabel: whose turn it is and the dice', () => {
  assert.equal(boardLabel({ intro: 'Backgammon board.', phase: 'play', name: 'You', dice: [6, 3], left: 2 }), 'Backgammon board. You to play 6 and 3. Arrow keys move the cursor, Enter picks up or puts down.');
  assert.match(boardLabel({ phase: 'play', name: 'The AI', dice: [4, 4], left: 2 }), /The AI to play double 4, 2 dice left\./);
  assert.match(boardLabel({ phase: 'play', name: 'You', dice: [6, 3], left: 1 }), /You to play 6 and 3, 1 die left\./);
  assert.match(boardLabel({ phase: 'roll', name: 'You' }), /You to roll\./);
  assert.match(boardLabel({ phase: 'answer', name: 'You', other: 'The AI' }), /The AI doubled\. You to take or pass\./);
  assert.match(boardLabel({ phase: 'opening' }), /Waiting for the opening roll\./);
  assert.match(boardLabel({ over: true, phase: 'over' }), /The game is over\./);
});

test('cubeLabel: what the cube on the board means', () => {
  const who = side => side === 1 ? 'you' : 'the AI';
  assert.equal(cubeLabel({ value: 1, owner: 0 }, who), 'The cube is in the middle: this game is worth 1 point.');
  assert.equal(cubeLabel({ value: 2, owner: 1 }, who), 'The cube is on 2: this game is worth 2 points. Only you may double.');
  assert.equal(cubeLabel({ value: 4, owner: 2 }, who), 'The cube is on 4: this game is worth 4 points. Only the AI may double.');
  assert.equal(cubeLabel({ value: 8, owner: 1 }, side => side === 1 ? 'Light' : 'Dark'), 'The cube is on 8: this game is worth 8 points. Only Light may double.');
  assert.equal(cubeLabel({ value: 64, owner: 2 }, who), 'The cube is on 64: this game is worth 64 points. It cannot be turned again.');
  // A double waiting for its answer: the value is what the cube would be turned to.
  assert.equal(cubeLabel({ value: 2, owner: 0, offered: true }, who), 'The cube is offered at 2: taking plays on for 2 points, passing loses 1 point.');
  assert.equal(cubeLabel({ value: 8, owner: 1, offered: true }, who), 'The cube is offered at 8: taking plays on for 8 points, passing loses 4 points.');
});
