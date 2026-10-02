import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS, pickLevelPlay, beginnerPlay, levelDoubles, levelTakes, levelSearch, nextLevel } from '../src/levels.js';
import { Position, legalPlays, BAR } from '../src/board.js';
import { rng } from '../src/dice.js';

const start = Position.start();
const results = dice => ({ plays: legalPlays(start, dice).map((p, i) => ({ steps: p.steps, key: p.pos.key(), equity: -i * 0.03 })) });

test('nine levels, steadily stricter', () => {
  assert.equal(LEVELS.length, 9);
  assert.deepEqual(LEVELS.map(l => l.name), ['Pebble', 'Seedling', 'Sprout', 'Reed', 'Stream', 'River', 'Mountain', 'Dragon', 'Phoenix']);
  for (let i = 1; i < 9; i++) {
    assert.ok(LEVELS[i].temp <= LEVELS[i - 1].temp && LEVELS[i].miss <= LEVELS[i - 1].miss && LEVELS[i].plies >= LEVELS[i - 1].plies, LEVELS[i].name);
  }
  assert.deepEqual(levelSearch(LEVELS[8]), { plies: 2, wide: true, maxTime: 10000 });
});

test('the top levels always play the best move', () => {
  const r = results([3, 1]);
  for (const i of [5, 6, 7, 8]) for (let s = 1; s < 20; s++) assert.equal(pickLevelPlay(r, LEVELS[i], start, [3, 1], rng(s)), r.plays[0].steps);
});

test('loose levels pick worse plays sometimes, and always a legal one', () => {
  const r = results([3, 1]), rand = rng(5);
  const legal = new Set(legalPlays(start, [3, 1]).map(p => p.pos.key()));
  let notBest = 0;
  for (let i = 0; i < 300; i++) {
    const steps = pickLevelPlay(r, LEVELS[0], start, [3, 1], rand);
    const hit = legalPlays(start, [3, 1]).find(p => p.steps === steps || JSON.stringify(p.steps) === JSON.stringify(steps));
    assert.ok(hit && legal.has(hit.pos.key()));
    if (steps !== r.plays[0].steps) notBest++;
  }
  assert.ok(notBest > 100, `Pebble strayed ${notBest}/300`);
});

test('a beginner\'s move is legal, and with no choice it is the only play', () => {
  const rand = rng(2);
  for (let i = 0; i < 50; i++) {
    const steps = beginnerPlay(start, [6, 5], rand);
    assert.ok(legalPlays(start, [6, 5]).some(p => JSON.stringify(p.steps) === JSON.stringify(steps)));
  }
});

test('cube habits by level', () => {
  const clear = { nd: 0.6, dt: 0.9, dp: 1, double: 'take', take: true, mayDouble: true };
  const none = { nd: 0.1, dt: -0.2, dp: 1, double: 'no', take: true, mayDouble: true };
  const rand = rng(9);
  assert.equal(levelDoubles(clear, LEVELS[0], rand), false, 'Pebble never doubles');
  assert.equal(levelDoubles(clear, LEVELS[7], rand), true);
  assert.equal(levelDoubles(none, LEVELS[7], rand), false);
  assert.equal(levelDoubles({ ...clear, mayDouble: false }, LEVELS[7], rand), false);
  assert.equal(levelTakes({ ...clear, dt: 1.4, take: false }, LEVELS[7], rand), false);
  assert.equal(levelTakes(clear, LEVELS[7], rand), true);
  let takes = 0;
  for (let i = 0; i < 200; i++) if (levelTakes({ ...clear, dt: 1.15, take: false }, LEVELS[2], rand)) takes++;
  assert.ok(takes > 60, `Sprout takes a small pass ${takes}/200 times`);
});

test('no legal play gives the empty play, and the ladder is clamped', () => {
  const stuck = Position.start();
  stuck.pts[1].fill(0); stuck.pts[2].fill(0); stuck.pts[1][BAR] = 1;
  for (const p of [0, 1, 2, 3, 4, 5]) stuck.pts[2][p] = 2;   // side 1's entry points all held
  assert.deepEqual(legalPlays(stuck, [1, 2]).map(p => p.steps), [[]]);   // the one play is the empty one
  assert.deepEqual(pickLevelPlay({ plays: [] }, LEVELS[0], stuck, [1, 2], rng(1)), []);
  assert.deepEqual(beginnerPlay(stuck, [1, 2], rng(1)), []);
  assert.deepEqual(nextLevel(8, 1), { level: 8, step: 'top' });
  assert.deepEqual(nextLevel(0, -1), { level: 0, step: 'bottom' });
  assert.deepEqual(nextLevel(3, 1), { level: 4, step: 'up' });
});
