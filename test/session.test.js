import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadScore, addResult, saveScore, resetScore, safeStorage, migrateSettings, SETTINGS_VERSION } from '../src/session.js';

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

test('storage that cannot be had is replaced by one in memory, and never throws', () => {
  // Site data blocked, or a sandboxed frame: reading window.localStorage itself throws.
  const blocked = safeStorage(() => { throw new Error('SecurityError: blocked'); });
  assert.equal(blocked.getItem('backgammon.v1'), null);
  blocked.setItem('backgammon.v1', 'x');
  assert.equal(blocked.getItem('backgammon.v1'), 'x', 'it remembers for as long as the page lives');
  blocked.setItem('n', 7);
  assert.equal(blocked.getItem('n'), '7', 'values are kept as strings, as storage keeps them');
  blocked.removeItem('backgammon.v1');
  assert.equal(blocked.getItem('backgammon.v1'), null);
  // The score works on it as on the real thing.
  saveScore(blocked, { you: 3, ai: 1 });
  assert.deepEqual(loadScore(blocked), { you: 3, ai: 1 });
  resetScore(blocked);
  assert.deepEqual(loadScore(blocked), { you: 0, ai: 0 });
  // No storage at all (an old browser, node), or one whose every call throws.
  for (const get of [() => undefined, () => null, () => ({}), () => ({ getItem() { throw new Error('blocked'); }, setItem() {}, removeItem() {} })]) {
    const s = safeStorage(get);
    s.setItem('k', 'v');
    assert.equal(s.getItem('k'), 'v');
  }
  // Two stand-ins do not share what they hold.
  assert.equal(safeStorage(() => null).getItem('k'), null);
  // By default it asks for the page's localStorage; here there is none, or it is node's own.
  assert.equal(typeof safeStorage().getItem, 'function');
});

test('storage that works is used as it is', () => {
  const real = store();
  assert.equal(safeStorage(() => real), real);
  real.setItem('backgammon.score.v1', '{"you":2,"ai":5}');
  assert.deepEqual(loadScore(safeStorage(() => real)), { you: 2, ai: 5 });
});

test('settings saved before feel pass 1 start with "Roll for me" off, once', () => {
  assert.equal(SETTINGS_VERSION, 2);
  // An old save has no version: its autoRoll was only the old default, never a choice.
  const old = { human: 2, level: 6, autoRoll: true, sound: false, show: { pips: false } };
  const read = migrateSettings(old);
  assert.equal(read.autoRoll, false);
  assert.equal(read.v, 2);
  assert.deepEqual({ ...read, autoRoll: true, v: undefined }, { ...old, v: undefined }, 'nothing else changes');
  assert.equal(old.autoRoll, true, 'the saved object itself is left alone');
  assert.equal(migrateSettings({ level: 1 }).autoRoll, false, 'an old save without the key, too');
  // Saved with the version: a tick made since is the player's own and is kept.
  assert.equal(migrateSettings({ v: 2, autoRoll: true }).autoRoll, true);
  assert.equal(migrateSettings({ v: 2, autoRoll: false }).autoRoll, false);
  assert.equal(migrateSettings(migrateSettings(old)).autoRoll, false);
  assert.equal(migrateSettings({ ...migrateSettings(old), autoRoll: true }).autoRoll, true, 'ticked after the migration: kept');
  // A version from the future, or nonsense, is left for the reader to check.
  assert.equal(migrateSettings({ v: 3, autoRoll: true }).autoRoll, true);
  assert.equal(migrateSettings({ v: 'x', autoRoll: true }).autoRoll, false, 'not a version: an old save');
  assert.equal(migrateSettings(null), null);
  assert.equal(migrateSettings('no'), 'no');
});
