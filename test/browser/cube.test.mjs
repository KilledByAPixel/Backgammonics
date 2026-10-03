// The cube and the score: the player's double, the AI's double and the
// take-or-pass dialog (which can't be put away, and comes back after a
// reload), a finished game counted once however it is reloaded and finished
// again, and a line tried with "Try it instead" that never reaches the score.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openBrowser } from './page.mjs';

let browser;
before(async () => { browser = await openBrowser(); });
after(async () => { await browser.close(); });

// 25 counts in a side's own numbering (index 0 its 1-point, 24 the bar) from { index: count }.
const pts = o => { const a = Array(25).fill(0); for (const [i, n] of Object.entries(o)) a[+i] = n; return a; };
// A race with every checker home: the leader has 54 pips, the trailer 71. The engine at 2-ply
// (level 7), cubeful, the cube centred and the leader on roll: wins 0.902, no double 0.974,
// double/take 1.547: a double, and a clear pass. Level 7 doubles there and passes (13 sees the pass).
const LEADER = pts({ 0: 2, 1: 2, 2: 3, 3: 3, 4: 3, 5: 2 });
const TRAILER = pts({ 1: 1, 2: 2, 3: 3, 4: 3, 5: 6 });
const CENTRED = { value: 1, owner: 0 };
// The player (side 1) far ahead and to roll; the AI (side 2) far ahead and to roll, the player having just moved.
const playerAhead = `gammon.setPosition(${JSON.stringify({ pts1: LEADER, pts2: TRAILER, turn: 1, cube: CENTRED, human: 1, level: 7, seed: 13 })})`;
const aiAhead = `gammon.setPosition(${JSON.stringify({ pts1: TRAILER, pts2: LEADER, turn: 2, cube: CENTRED, human: 1, level: 7, seed: 14 })})`;
// Seeded cube games from the usual start, as play.test.mjs test 6 plays them: in seed 48 at
// level 2 the AI doubles once (seeds 44 to 55 tried there; 47, 48, 50 and 52 double).
const CUBE_GAME = { human: 1, level: 2, cube: true, seed: 48 };
const WHOLE_GAME_MS = 60000;

// The record: how many nodes of each kind, where it stands.
const RECORD = `(() => {
  const kinds = {}; let nodes = 0;
  const walk = n => { nodes++; kinds[n.kind] = (kinds[n.kind] || 0) + 1; n.children.forEach(walk); };
  walk(gammon.game.root);
  return { nodes, kinds, at: gammon.game.current.id };
})()`;
const record = p => p.eval(RECORD);
const dialogOpen = p => p.eval(`document.querySelector('#doubleDlg').open`);
// The centre of an element on screen, whatever covers it (the dialog's backdrop does).
const centre = (p, selector) => p.eval(`(b => ({ x: b.x + b.width / 2, y: b.y + b.height / 2 }))(document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect())`);

// The coach reads at Quick (0-ply), set through the page's own control, as play.test.mjs does.
async function coachQuick(p) {
  await p.eval(`(() => { const e = document.querySelector('#optCoach'); e.value = 'quick'; e.dispatchEvent(new Event('change')); })()`);
  assert.equal(await p.eval('gammon.settings.coachDepth'), 'quick');
}

// Plays on by clicks to the end of the game: the player takes every double and never offers one.
async function finish(p) {
  const end = Date.now() + WHOLE_GAME_MS;
  for (let turns = 0; ; turns++) {
    const s = await p.state();
    if (s.over) return turns;
    const left = end - Date.now();
    if (left <= 0) throw new Error(`the game did not finish in ${WHOLE_GAME_MS / 1000} s (${turns} turns); state: ${JSON.stringify(s)}`);
    if (s.mustAnswer) { assert.equal(await p.eval('gammon.take()'), true, 'the double is taken'); await p.settle({ ms: Math.min(20000, left) }); continue; }
    await p.playTurn({ ms: Math.min(20000, left) });
  }
}

// From a new seeded cube game to the AI's first double, by clicks.
async function toAIDouble(p) {
  await p.newGame(CUBE_GAME);
  for (let turns = 0; !(await p.state()).mustAnswer; turns++) {
    const s = await p.state();
    if (turns >= 80 || s.over) throw new Error(`seed ${CUBE_GAME.seed}: no double from the AI in ${turns} turns; state: ${JSON.stringify(s)}`);
    await p.playTurn();
  }
}

test('13. The player doubles in a race far ahead: the AI takes or passes once, and a second Double does nothing', async () => {
  const p = await browser.open();
  try {
    await p.eval(playerAhead);
    await p.settle();
    const s = await p.state();
    assert.ok(s.canRoll && s.canDouble && s.turn === 1, 'the player is to roll, and may double');
    assert.deepEqual(s.cube, CENTRED);
    assert.equal(await p.eval(`document.querySelector('#btnDouble').disabled`), false, 'Double is enabled');

    const at = await p.clickSel('#btnDouble');
    await p.clickAt(at);   // the same place again at once
    await p.settle();
    const after = await p.state();
    if (after.over) {
      assert.equal(after.result.how, 'pass', 'the AI passed');
      assert.equal(after.result.winner, 1);
      assert.equal(after.result.points, 1, 'and gives up the cube\'s value before the double');
      assert.equal(await p.text('#score'), 'You 1 · AI 0');
    } else {
      assert.deepEqual(after.cube, { value: 2, owner: 2 }, 'the AI took: the cube is 2 and its');
      assert.equal(await p.eval(`gammon.game.line().some(n => n.kind === 'take' && n.side === 2)`), true, 'and play goes on');
    }
    // Pressed again once the answer is in: still nothing.
    await p.clickAt(at);
    await p.settle();
    const r = await record(p);
    assert.equal(r.kinds.double, 1, 'one double node');
    assert.equal((r.kinds.take || 0) + (r.kinds.pass || 0), 1, 'answered once');
  } finally { p.done(); }
});

test('14. The AI doubles: the dialog can\'t be put away, T takes, P passes, two clicks on Take take once, and a reload asks again', async () => {
  const p = await browser.open();
  try {
    // First run: Escape, the board and Roll do nothing; T takes.
    await p.eval(aiAhead);
    await p.settle();
    let s = await p.state();
    assert.ok(s.mustAnswer, 'the player has a double to answer');
    assert.equal(s.phase, 'answer');
    assert.equal(await dialogOpen(p), true, 'the take-or-pass dialog is up');
    assert.match(await p.text('#doubleText'), /The AI doubles\. The stake goes from 1 to 2\./);
    const was = await record(p);

    // Chrome lets a page keep a dialog up against Escape only after a user activation since it
    // opened (the AI's double comes with none): otherwise the dialog closes, and the page opens
    // it again on its close event, a task later. So: wait for Escape to have been handled.
    await p.eval(`document.querySelector('#doubleDlg').addEventListener('cancel', () => { window.__escaped = true; }, true)`);
    await p.press('Escape');
    await p.until(`window.__escaped && document.querySelector('#doubleDlg').open`, 'the dialog up after Escape');
    await p.clickAt(await centre(p, 'rect.hit[data-slot="5"]'));
    await p.clickAt(await centre(p, '#btnRoll'));
    await p.settle();
    assert.deepEqual(await record(p), was, 'Escape, a click on the board and a click on Roll change nothing');
    s = await p.state();
    assert.ok(s.mustAnswer && s.phase === 'answer' && !s.rolling && s.dice === null, 'the double still waits, no dice rolled');
    assert.equal(await dialogOpen(p), true, 'and the dialog is still up');

    await p.press('t');
    s = await p.state();
    assert.deepEqual(s.cube, { value: 2, owner: 1 }, 'T takes: the cube is 2 and the player\'s');
    assert.equal(await dialogOpen(p), false, 'the dialog is closed');
    await p.settle();
    assert.equal((await record(p)).kinds.take, 1, 'one take node');

    // Second run of the same position: P passes.
    await p.eval(aiAhead);
    await p.settle();
    assert.ok((await p.state()).mustAnswer && await dialogOpen(p));
    await p.press('p');
    await p.settle();
    s = await p.state();
    assert.ok(s.over, 'the game is over');
    assert.equal(s.result.how, 'pass');
    assert.equal(s.result.winner, 2);
    assert.equal(await dialogOpen(p), false);
    assert.equal(await p.text('#score'), 'You 0 · AI 1');

    // Third run: two quick clicks on Take take once.
    await p.eval(aiAhead);
    await p.settle();
    assert.ok((await p.state()).mustAnswer && await dialogOpen(p));
    const take = await p.clickSel('#btnTake');
    await p.clickAt(take);   // whatever is there once the dialog has gone
    await p.settle();
    const r = await record(p);
    assert.equal(r.kinds.double, 1, 'one double');
    assert.equal(r.kinds.take, 1, 'one take node');
    assert.equal(r.kinds.pass, undefined, 'and no pass');
    assert.deepEqual((await p.state()).cube, { value: 2, owner: 1 });
    assert.equal(await p.text('#score'), 'You 0 · AI 1', 'a take scores nothing');
  } finally { p.done(); }

  // A reload with the dialog up: the saved game asks again, and the answer works.
  const q = await browser.open();
  try {
    await toAIDouble(q);
    assert.equal(await dialogOpen(q), true, `seed ${CUBE_GAME.seed}: the AI doubles, the dialog is up`);
    const was = await record(q);
    await q.reload();
    await q.settle();
    // Node ids are given afresh when the saved game is read back: compare the record's shape.
    const now = await record(q);
    assert.deepEqual({ nodes: now.nodes, kinds: now.kinds }, { nodes: was.nodes, kinds: was.kinds }, 'the reload brings back the same game');
    assert.equal(await q.eval('gammon.game.current.kind'), 'double', 'at the double');
    assert.equal((await q.state()).mustAnswer, true, 'the double still waits for the player');
    assert.equal(await dialogOpen(q), true, 'the dialog is up again');
    await q.press('t');
    assert.deepEqual((await q.state()).cube, { value: 2, owner: 1 }, 'T takes after the reload');
    assert.equal(await dialogOpen(q), false);
    await q.settle();
    assert.ok((await record(q)).nodes > was.nodes + 1, 'and the AI plays on');
  } finally { q.done(); }
});

test('15. A finished game counts once: after a reload, and after a take-back and the game finished again', async () => {
  const p = await browser.open();
  try {
    await coachQuick(p);
    await p.newGame(CUBE_GAME);
    await finish(p);
    const s = await p.state();
    assert.ok(s.over && s.result, 'the game is over');
    assert.equal(s.score.you + s.score.ai, s.result.points, 'the score is the game\'s points');
    const header = `You ${s.score.you} · AI ${s.score.ai}`;
    assert.equal(await p.text('#score'), header);
    assert.equal(await p.eval('gammon.game.root.scored'), true);

    await p.reload();
    await p.settle();
    assert.deepEqual((await p.state()).score, s.score, 'the same score after a reload');
    assert.equal(await p.text('#score'), header);
    assert.equal(await p.eval('gammon.game.root.scored'), true, 'still marked as counted');

    const end = await record(p);
    await p.press('u');
    await p.settle();
    const back = await p.state();
    assert.ok(!back.over, 'taken back from the final position');
    assert.notEqual((await record(p)).at, end.at);
    await finish(p);
    const again = await p.state();
    assert.ok(again.over && again.result, 'the game is finished again');
    assert.deepEqual(again.score, s.score, 'the score is unchanged');
    assert.equal(await p.text('#score'), header);
    assert.equal(await p.eval('gammon.game.root.scored'), true, 'the game stays counted');
  } finally { p.done(); }
});

test('16. A tried line does not score; the real choice does', async () => {
  const p = await browser.open();
  try {
    await p.eval(aiAhead);
    await p.settle();
    assert.ok((await p.state()).mustAnswer, 'the AI doubles');
    await p.press('t');
    await p.settle({ coach: true, ms: 60000 });
    const g = await p.eval('gammon.cubeGrade()');
    assert.ok(g, 'the coach graded the take');
    assert.equal(g.action, 'take');
    assert.equal(g.right, 'pass', 'a clear pass: the coach would have passed');
    assert.ok(g.loss > 0, `the take loses equity (${g.loss})`);
    const before = await p.state();
    assert.deepEqual(before.score, { you: 0, ai: 0 });

    // Try it instead: the pass, on a line that is only being tried.
    assert.equal(await p.eval('gammon.tryCube()'), true);
    await p.settle();
    let s = await p.state();
    assert.ok(s.over && s.result.how === 'pass', 'the tried line ends the game with the pass');
    assert.deepEqual(s.score, before.score, 'and the score is unchanged');
    assert.equal(await p.text('#score'), 'You 0 · AI 0');
    assert.match(await p.text('#scorePanel'), /The line you tried/);
    assert.equal(await p.eval('!!gammon.game.root.scored'), false, 'the game is not counted');

    // Back to the take, then back to the dialog, and the pass for real.
    assert.equal(await p.eval('gammon.backToMine()'), true);
    await p.settle();
    assert.ok(!(await p.state()).over, 'back at the player\'s line');
    await p.press('u');
    await p.settle();
    s = await p.state();
    assert.ok(s.mustAnswer && await dialogOpen(p), 'Take back returns to the dialog');
    await p.press('p');
    await p.settle();
    s = await p.state();
    assert.ok(s.over && s.result.how === 'pass' && s.result.winner === 2, 'the player passes');
    assert.deepEqual(s.score, { you: 0, ai: 1 }, 'now the score adds the point');
    assert.equal(await p.text('#score'), 'You 0 · AI 1');
    assert.match(await p.text('#scorePanel'), /Game over/);
    assert.equal(await p.count('button[data-act="back"]'), 0, 'no "Back to my move" button');
    assert.equal(await p.eval('gammon.game.root.scored'), true);
  } finally { p.done(); }
});
