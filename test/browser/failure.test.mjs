// When things fail: the page without the engine's data (the coach off, the AI
// by pip count, a whole game still playable), and an engine worker that
// breaks and is replaced by the next search. Both expect errors, and assert
// they are exactly the ones expected.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openBrowser } from './page.mjs';

let browser;
before(async () => { browser = await openBrowser(); });
after(async () => { await browser.close(); });

const WHOLE_GAME_MS = 60000;

// ?noweights asks for each data file with ".missing" on the end (engine-client.js): two 404s, one for each.
const MISSING = [/weights\/nets\.bin\.gz\.missing/, /weights\/bearoff\.bin\.gz\.missing/];

test('25. No engine data: the coach says it is off, a whole game against level 2 is played by pip count, and nothing is graded', async () => {
  const p = await browser.open({ query: '?fast&noweights', expectErrors: true });
  try {
    await p.newGame({ human: 1, level: 2, cube: false, seed: 11 });
    await p.until('gammon.state().coachOff', 'the coach to turn itself off');
    assert.equal(await p.visible('#coachNote'), true, 'the coach card shows why');
    assert.match(await p.text('#coachNote'), /The coach is off: its data could not be loaded/);
    assert.equal(await p.text('#coachStatus'), 'off', 'the coach card\'s heading says off');
    assert.equal(await p.eval('gammon.grade()'), null, 'nothing graded at the start');

    const end = Date.now() + WHOLE_GAME_MS;
    let turns = 0;
    for (;;) {
      const s = await p.state();
      if (s.over) break;
      const left = end - Date.now();
      if (left <= 0) throw new Error(`the game did not finish in ${WHOLE_GAME_MS / 1000} s (${turns} turns); state: ${JSON.stringify(s)}`);
      await p.playTurn({ ms: Math.min(20000, left) });
      turns++;
      assert.equal(await p.eval('gammon.grade()'), null, `after turn ${turns}: nothing graded`);
      assert.equal((await p.state()).coachOff, true, `after turn ${turns}: the coach is still off`);
    }
    const s = await p.state();
    assert.ok(s.over && s.result, `the game is over after ${turns} turns`);
    // Every decision of both sides, the whole game: no grade of a play or of the cube.
    assert.equal(await p.eval(`gammon.game.line().filter(n => n.grade || n.cubeGrade).length`), 0, 'no node of the game was graded');

    // The errors are the two missing files, one each, and nothing else.
    const errors = p.errors();
    assert.equal(errors.length, 2, `two errors, the two missing files:\n  ${errors.join('\n  ')}`);
    for (const re of MISSING) assert.equal(errors.filter(e => re.test(e) && /404/.test(e)).length, 1, `one 404 for ${re}:\n  ${errors.join('\n  ')}`);
  } finally { p.done(); }
});

test('26. A worker that fails is replaced: the next search runs on a new worker and reads with the data', async () => {
  const p = await browser.open({ expectErrors: true });
  try {
    await p.newGame({ human: 1, level: 2, cube: false, seed: 11 });
    // To the player's roll on the board (a few turns at most), so the job has dice and the read has plays.
    for (let k = 0; ; k++) {
      const s = await p.state();
      if (s.turn === 1 && s.phase === 'play') break;
      assert.ok(k < 6 && !s.over && s.canRoll, `the player has a roll to play within six turns: ${JSON.stringify(s)}`);
      await p.clickDice();
      await p.settle();
    }
    // The job from the position on the board, as coach-queue.js jobOf() builds it.
    const r = await p.eval(`(async () => {
      const e = new gammon.Engine('probe'), first = e.worker;
      // A worker that fails, as the client sees it: its error event.
      e.worker.onerror({ message: 'test' });
      const failed = e.failed;
      const node = gammon.game.current, pos = node.pos;
      const job = { pts1: [...pos.pts[1]], pts2: [...pos.pts[2]], turn: pos.turn, cube: { ...pos.cube }, dice: node.dice.slice() };
      // The read has a deadline of its own (a search sent to the dead worker would never answer).
      const res = await Promise.race([e.search(job, { plies: 0 }), new Promise(ok => setTimeout(() => ok('timed out'), 15000))]);
      const out = { failed, replaced: e.worker !== first, timedOut: res === 'timed out', kind: res && res.kind,
        plays: res && res.plays && res.plays.length, legal: gammon.legal().length, fallback: !!(res && res.fallback) };
      e.worker.terminate();
      return out;
    })()`, { timeout: 20000 });
    assert.equal(r.timedOut, false, `the search answered within 15 s: ${JSON.stringify(r)}\nstate: ${JSON.stringify(await p.state())}\nerrors: ${p.errors().join('; ')}`);
    assert.equal(r.failed, true, 'the engine counts its worker as broken');
    assert.equal(r.replaced, true, 'the next search started a new worker');
    assert.equal(r.kind, 'plays', `a read of the roll: ${JSON.stringify(r)}`);
    assert.ok(r.plays > 0 && r.plays <= r.legal, `with plays, of the roll's legal ones: ${JSON.stringify(r)}`);
    assert.equal(r.fallback, false, 'read with the data, not by pip count');
    assert.equal((await p.state()).coachOff, false, 'the coach is not touched by another engine\'s failure');
    // The message the page shows for an engine other than the coach's.
    assert.match(await p.text('#message'), /The probe engine stopped working \(test\)/);

    const errors = p.errors();
    assert.deepEqual(errors, ['console.error: probe worker error test'], 'the only error is the simulated one');
  } finally { p.done(); }
});

test('33. A browser that refuses workers: the page starts, the coach says it is off, and a whole game is played by pip count, with no error', async () => {
  await browser.withPage({ noWorkers: true }, async p => {
    assert.equal(await p.eval(`(() => { try { new Worker('x'); return 'made'; } catch (e) { return e.name; } })()`), 'SecurityError', 'workers are refused here');
    await p.newGame({ human: 1, level: 2, cube: false, seed: 11 });
    await p.until('gammon.state().coachOff', 'the coach to turn itself off');
    assert.match(await p.text('#coachNote'), /The coach is off: this browser could not start it\. The AI plays by pip count\./);
    const end = Date.now() + WHOLE_GAME_MS;
    let turns = 0;
    while (!(await p.state()).over) {
      const left = end - Date.now();
      if (left <= 0) throw new Error(`the game did not finish in ${WHOLE_GAME_MS / 1000} s (${turns} turns); state: ${JSON.stringify(await p.state())}`);
      await p.playTurn({ ms: Math.min(20000, left) });
      turns++;
    }
    assert.ok((await p.state()).result, `the game is over after ${turns} turns`);
    assert.equal(await p.eval(`gammon.game.line().filter(n => n.grade || n.cubeGrade).length`), 0, 'nothing was graded');
  });
});
