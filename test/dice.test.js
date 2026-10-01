import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ROLLS, rng, rollDice, openingRoll } from '../src/dice.js';

test('21 rolls weighing 36', () => {
  assert.equal(ROLLS.length, 21);
  assert.equal(ROLLS.reduce((a, r) => a + r.weight, 0), 36);
  assert.ok(ROLLS.every(r => r.d1 >= r.d2 && r.weight === (r.d1 === r.d2 ? 1 : 2)));
});

test('a seeded generator repeats, and dice are 1 to 6', () => {
  const a = rng(7), b = rng(7);
  for (let i = 0; i < 200; i++) {
    const [x, y] = rollDice(a);
    assert.deepEqual([x, y], rollDice(b));
    assert.ok(x >= 1 && x <= 6 && y >= 1 && y <= 6);
  }
});

test('the opening roll is never a double', () => {
  const r = rng(3);
  for (let i = 0; i < 200; i++) { const [a, b] = openingRoll(r); assert.notEqual(a, b); }
});

test('unseeded dice are fair enough', () => {
  const n = Array(7).fill(0);
  for (let i = 0; i < 6000; i++) { const [a, b] = rollDice(); n[a]++; n[b]++; }
  for (let d = 1; d <= 6; d++) assert.ok(n[d] > 1700 && n[d] < 2300, `die ${d}: ${n[d]}`);
});
