import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadScore, addResult, saveScore, resetScore } from '../src/session.js';

const store = () => { const m = new Map(); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };

test('the score adds points to the winner and survives a reload', () => {
  const s = store();
  let score = loadScore(s);
  assert.deepEqual(score, { you: 0, ai: 0 });
  score = addResult(score, { winner: 1, points: 4 }, 1);
  score = addResult(score, { winner: 2, points: 1 }, 1);
  saveScore(s, score);
  assert.deepEqual(loadScore(s), { you: 4, ai: 1 });
  resetScore(s);
  assert.deepEqual(loadScore(s), { you: 0, ai: 0 });
});

test('study games and broken storage don\'t count', () => {
  assert.deepEqual(addResult({ you: 2, ai: 3 }, { winner: 1, points: 2 }, 0), { you: 2, ai: 3 });
  const s = store();
  s.setItem('backgammon.score.v1', '{"you":"lots"');
  assert.deepEqual(loadScore(s), { you: 0, ai: 0 });
  s.setItem('backgammon.score.v1', '{"you":-4,"ai":2.5}');
  assert.deepEqual(loadScore(s), { you: 0, ai: 0 });
});

test('other garbage reads as 0 to 0, and a missing or throwing storage is survived', () => {
  const s = store();
  for (const junk of ['null', '[]', '7', '"x"', '{}', '{"you":1}']) {
    s.setItem('backgammon.score.v1', junk);
    assert.deepEqual(loadScore(s), { you: 0, ai: 0 }, junk);
  }
  const broken = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); }, removeItem() { throw new Error('blocked'); } };
  assert.deepEqual(loadScore(broken), { you: 0, ai: 0 });
  saveScore(broken, { you: 1, ai: 1 });
  resetScore(broken);
  assert.deepEqual(loadScore(null), { you: 0, ai: 0 });
});
