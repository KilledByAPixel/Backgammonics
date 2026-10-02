// The cube on the page without the page (src/cube-flow.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aiDoubles, aiTakes, doubledBefore, tookBefore, cubeDecision, offerText, isTried, keepLine, scoreGame } from '../src/cube-flow.js';
import { Game } from '../src/game.js';
import { LEVELS } from '../src/levels.js';
import { legalPlays } from '../src/board.js';

const read = (nd, dt, mayDouble = true) => ({ kind: 'preroll', cube: { nd, dt, dp: 1, mayDouble } });
const DRAGON = LEVELS[7], PEBBLE = LEVELS[0];
const never = () => { throw new Error('a level without noise asks for no random number'); };

// A game with the opening roll played and side 2 about to roll.
function opened(cube = true) {
  const game = new Game({ cube });
  const roll = game.roll([3, 1]);
  game.play(legalPlays(roll.pos, roll.dice)[0].steps);
  return game;
}

test('the AI doubles from its read, by its level', () => {
  assert.equal(aiDoubles(read(0.7, 0.92), DRAGON, never), true);
  assert.equal(aiDoubles(read(0.3, 0.1), DRAGON, never), false, 'too early');
  assert.equal(aiDoubles(read(1.25, 1.6), DRAGON, never), false, 'too good');
  assert.equal(aiDoubles(read(0.7, 0.92, false), DRAGON, never), false, 'the cube is not its to turn');
  assert.equal(aiDoubles(read(0.7, 0.92), PEBBLE, never), false, 'the lowest levels never double');
  assert.equal(aiDoubles(null, DRAGON, never), false);
  assert.equal(aiDoubles({ kind: 'preroll', cube: null }, DRAGON, never), false);
});

test('the AI answers a double from the doubler\'s read', () => {
  assert.equal(aiTakes(read(0.7, 0.92), DRAGON, never), true);
  assert.equal(aiTakes(read(0.9, 1.3), DRAGON, never), false);
  assert.equal(aiTakes(null, DRAGON, never), true, 'no read: it plays on');
  // Pebble takes too much (bias 0.3): with noise of nothing (the cosine of a quarter turn), 1.2 is still a take.
  assert.equal(aiTakes(read(0.9, 1.2), PEBBLE, () => 0.25), true);
  assert.equal(aiTakes(read(0.9, 1.4), PEBBLE, () => 0.25), false);
});

test('what was done here before is done again', () => {
  const game = opened(), before = game.current;
  assert.equal(doubledBefore(before), null);
  const dbl = game.double();
  assert.equal(doubledBefore(before), true);
  assert.equal(tookBefore(dbl), null);
  game.take();
  assert.equal(tookBefore(dbl), true);
  game.goTo(dbl);
  game.pass();
  assert.equal(tookBefore(dbl), false, 'the branch last gone down');
  game.goTo(before);
  game.roll([6, 5]);
  assert.equal(doubledBefore(before), false);
  game.goTo(before);
  game.resign(1);
  assert.equal(doubledBefore(before), null, 'a resignation here is neither: only a roll counts as having rolled');
});

test('the offer in words', () => {
  assert.equal(offerText('The AI', 1), 'The AI doubles. The stake goes from 1 to 2. Passing loses 1 point.');
  assert.equal(offerText('Light', 4), 'Light doubles. The stake goes from 4 to 8. Passing loses 4 points.');
});

test('a game is scored once', () => {
  const game = opened();
  assert.equal(scoreGame(game, game.current, { you: 0, ai: 0 }, 1), null, 'not finished');
  game.double();
  const over = game.pass();                        // side 1 passes side 2's double
  assert.equal(scoreGame(game, over, { you: 3, ai: 0 }, 0), null, 'a study game');
  assert.deepEqual(scoreGame(game, over, { you: 3, ai: 0 }, 1), { you: 3, ai: 1 });
  assert.equal(game.root.scored, true);
  assert.equal(scoreGame(game, over, { you: 3, ai: 1 }, 1), null, 'the same end again');
  game.goTo(over.parent);
  game.take();
  const resigned = game.resign(2);
  assert.equal(game.result(resigned).points, 2, 'resigning costs the cube');
  assert.equal(scoreGame(game, resigned, { you: 3, ai: 1 }, 1), null, 'taken back and finished another way');
});

test('a line only being tried does not count', () => {
  const game = opened(), dbl = game.double();
  const over = game.pass();
  over.backTo = { node: dbl };
  assert.equal(isTried(over), true);
  assert.equal(scoreGame(game, over, { you: 0, ai: 0 }, 1), null);
  assert.equal(game.root.scored, undefined);
  keepLine(over);
  assert.equal(isTried(over), false);
  assert.deepEqual(scoreGame(game, over, { you: 0, ai: 0 }, 1), { you: 0, ai: 1 });
});

test('which read grades which cube decision', () => {
  const game = opened(), before = game.current;
  assert.equal(cubeDecision(game.root, game), null);
  assert.equal(cubeDecision(before.parent, game), null, 'the opening roll: nobody may double before it');
  assert.equal(cubeDecision(before, game), null, 'a play');
  const dbl = game.double(), take = game.take(), roll = game.roll([6, 5]);
  assert.deepEqual(cubeDecision(dbl, game), { action: 'double', from: before });
  assert.deepEqual(cubeDecision(take, game), { action: 'take', from: before }, 'the answer is graded from the doubler\'s position');
  assert.equal(cubeDecision(roll, game), null, 'the doubler rolls with the cube on the other side');
  game.goTo(dbl);
  assert.deepEqual(cubeDecision(game.pass(), game), { action: 'pass', from: before });
  game.goTo(before);
  assert.deepEqual(cubeDecision(game.roll([4, 2]), game), { action: 'roll', from: before }, 'a roll with the cube in reach');
  const off = opened(false);
  assert.equal(cubeDecision(off.roll([4, 2]), off), null, 'no cube in the game');
});

test('a choice tried before and then made for real is scored', () => {
  // Side 2 doubles, side 1 takes; Try it instead makes the pass (game over on a tried line).
  const game = opened(), dbl = game.double(), took = game.take();
  game.goTo(dbl);
  const tried = game.pass();
  tried.backTo = { node: took };
  assert.equal(scoreGame(game, tried, { you: 0, ai: 0 }, 1), null, 'only tried');
  // Back to my move, take back to the double, and pass for real: the game record reuses the tried node.
  game.goTo(took);
  game.goTo(dbl);
  keepLine(dbl);                                   // clearing at the node the choice is made at is not enough
  const real = game.pass();
  assert.equal(real, tried);
  assert.equal(isTried(real), true, 'the reused node still has its mark');
  keepLine(real);                                  // what the page does: on the node reached
  assert.deepEqual(scoreGame(game, real, { you: 0, ai: 0 }, 1), { you: 0, ai: 1 });
});

test('a resignation on a tried line is real once the line is kept', () => {
  const game = opened(), dbl = game.double();
  dbl.backTo = { node: dbl.parent };
  game.take();
  const gone = game.resign(1);
  assert.equal(scoreGame(game, gone, { you: 0, ai: 0 }, 1), null);
  keepLine(gone);
  assert.deepEqual(scoreGame(game, gone, { you: 0, ai: 0 }, 1), { you: 0, ai: 2 });
});
