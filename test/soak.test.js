// A short run of tools/selfplay.js: whole games with the cube through the game
// record, every node checked, each game saved and read back.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Engine } from '../src/engine/engine.js';
import { loadNets, loadBearoff } from '../tools/engine-io.js';
import { Game } from '../src/game.js';
import { legalPlays } from '../src/board.js';
import { soak, checkNode } from '../tools/selfplay.js';

test('ten seeded games with the cube hold together and read back as saved', () => {
  const engine = new Engine({ nets: loadNets(), bearoff: loadBearoff() });
  const { games, failures } = soak(engine, { games: 10, seed: 1, mountainEvery: 0 });
  assert.deepEqual(failures.map(e => e.message), []);
  assert.equal(games.length, 10);
  const sum = k => games.reduce((a, s) => a + s[k], 0);
  // The run is only worth having if it went through what it is there to test.
  assert.ok(games.every(s => s.result && s.result.points === s.result.mult * s.result.cube));
  assert.ok(sum('nodes') > 1000, `${sum('nodes')} nodes`);
  assert.ok(sum('doubles') > 0 && sum('takes') > 0, 'the cube was turned');
  assert.ok(sum('branches') > 0 && sum('takeBacks') > 0 && sum('replays') > 0, 'the tree has branches');
});

test('the soak\'s checks notice a broken record', () => {
  const g = new Game({ cube: true });
  g.roll([3, 1]);
  const play = g.play([{ from: 7, to: 4, die: 3, hit: false }, { from: 5, to: 4, die: 1, hit: false }]);
  assert.doesNotThrow(() => checkNode(g, play));
  play.pos.pts[1][0]++;
  assert.throws(() => checkNode(g, play), /16 checkers/);
  play.pos.pts[1][0]--;
  play.pos.cube = { value: 2, owner: 1 };
  assert.throws(() => checkNode(g, play), /cube changed without a take/);
  play.pos.cube = { value: 3, owner: 0 };
  assert.throws(() => checkNode(g, play), /cube is at 3/);
});

test('the soak counts checkers borne off from the plays, not from the board it is checking', () => {
  const g = new Game({ cube: true });
  const roll = g.roll([3, 1]);
  assert.doesNotThrow(() => checkNode(g, roll));
  // A checker gone from the board with no play that bore it off.
  roll.pos.pts[1][5]--;
  assert.throws(() => checkNode(g, roll), /side 1 has 14 checkers on the board and 0 borne off/);
  roll.pos.pts[1][5]++;
  assert.doesNotThrow(() => checkNode(g, roll));
});

test('the soak notices a take that leaves the cube with the doubler', () => {
  const g = new Game({ cube: true });
  g.roll([3, 1]);
  g.play(legalPlays(g.current.pos, g.current.dice)[0].steps);
  const doubler = g.current.pos.turn;
  const dbl = g.double();
  assert.ok(dbl, 'the side to roll doubles');
  const take = g.take();
  assert.doesNotThrow(() => checkNode(g, dbl));
  assert.doesNotThrow(() => checkNode(g, take));
  assert.deepEqual(take.pos.cube, { value: 2, owner: 3 - doubler });
  take.pos.cube = { value: 2, owner: doubler };
  assert.throws(() => checkNode(g, take), new RegExp(`after the take the cube is 2, owner ${doubler}`));
  // Nor may a take leave the cube unturned, or in the middle.
  take.pos.cube = { value: 1, owner: 0 };
  assert.throws(() => checkNode(g, take), /after the take the cube is 1, owner 0/);
  take.pos.cube = { value: 2, owner: 0 };
  assert.throws(() => checkNode(g, take), /a cube at 2 is owned by 0/);
});
