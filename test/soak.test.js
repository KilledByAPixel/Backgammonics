// A short run of tools/selfplay.js: whole games with the cube through the game
// record, every node checked, each game saved and read back.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Engine } from '../src/engine/engine.js';
import { loadNets, loadBearoff } from '../tools/engine-io.js';
import { Game } from '../src/game.js';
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
