import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fromPositionId, positionId, legalPlays, parsePlay } from '../src/board.js';

export const FIX = JSON.parse(fs.readFileSync(new URL('./fixtures/gnubg.json', import.meta.url), 'utf8'));

test('the fixture set covers every kind of position', () => {
  assert.ok(FIX.positions.length >= 280);
  const by = k => FIX.positions.filter(p => p.class === k).length;
  assert.ok(by('race') >= 40 && by('bearoff') >= 30 && by('contact') >= 100, JSON.stringify({ race: by('race'), bearoff: by('bearoff'), contact: by('contact'), crashed: by('crashed') }));
});

test('position ids read back the same', () => {
  for (const f of FIX.positions) assert.equal(positionId(fromPositionId(f.id)), f.id);
});

// Both ids came out of gnubg (gnubg.positionid on a board whose [0] is the side not on
// roll and [1] the player on roll), with the layouts below as gnubg.board() reports them.
// A position id lists the side NOT on roll first, then the side on roll.
test('position ids list the side not on roll first, as gnubg does', () => {
  const start = { 6: 5, 8: 3, 13: 5, 24: 2 };
  const check = (id, onRoll, notOnRoll) => {
    const pos = fromPositionId(id, 1);
    const layout = side => { const m = {}; pos.pts[side].forEach((n, i) => { if (n) m[i === 24 ? 'bar' : i + 1] = n; }); return m; };
    assert.deepEqual(layout(1), onRoll, `${id}: side on roll`);
    assert.deepEqual(layout(2), notOnRoll, `${id}: side not on roll`);
    assert.equal(positionId(pos), id);
  };
  // gnubg board ((0,0,0,0,1,5,0,2,0,0,0,0,5,...,2,0), start): the side not on roll has moved 8/5.
  check('0GfwATDgc/ABMA', start, { 5: 1, 6: 5, 8: 2, 13: 5, 24: 2 });
  // gnubg board (start, (0,0,0,0,1,5,0,2,0,0,0,0,5,...,2,0)): the side on roll has moved 8/5.
  check('4HPwATDQZ/ABMA', { 5: 1, 6: 5, 8: 2, 13: 5, 24: 2 }, start);
});

test('our legal plays are gnubg\'s legal plays', () => {
  for (const f of FIX.positions) {
    const pos = fromPositionId(f.id);
    const ours = legalPlays(pos, f.dice);
    assert.equal(ours.length, f.plays0.length, `${f.id} ${f.dice}: ${ours.length} plays, gnubg ${f.plays0.length}`);
    for (const g of f.plays0) assert.ok(parsePlay(g.play, pos, f.dice), `${f.id} ${f.dice}: ${g.play}`);
  }
});

test('the export confirmed that its evaluation settings take effect', () => {
  for (const name of ['evaluate', 'cfevaluate']) {
    const c = FIX.settings.selfcheck[name];
    assert.ok(c.cold_noise0_repeat_identical && c.prune_on_differs && c.noise_differs, name);
  }
});
