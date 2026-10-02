// The coach's background reading (src/coach-queue.js), with engines that
// answer when the test tells them to.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CoachQueue } from '../src/coach-queue.js';
import { Game } from '../src/game.js';
import { legalPlays } from '../src/board.js';
import { ROLLS } from '../src/dice.js';

// An engine that keeps its job until answer() or cancel().
class FakeEngine {
  constructor() { this.job = null; this.opts = null; this.done = null; this.searches = 0; }
  search(job, opts) {
    this.searches++;
    this.job = job; this.opts = opts;
    return new Promise(resolve => { this.done = resolve; });
  }
  finish(res) { const d = this.done; this.done = null; this.job = null; if (d) d(res); }
  cancel() { this.finish(null); }
  get busy() { return !!this.done; }
}

// What the real engine would send for a job: the roll's plays, best first
// (here: in the order legalPlays gives them, each 0.08 worse than the one
// before), or the position before the roll with every roll's worth.
function answerFor(job, game) {
  const node = find(game.root, n => n.pos.turn === job.turn && n.pos.pts[1].join() === job.pts1.join() && n.pos.pts[2].join() === job.pts2.join() && (n.phase === 'play') === !!job.dice && (!job.dice || n.dice.join() === job.dice.join()));
  if (job.dice) {
    const plays = legalPlays(node.pos, job.dice).map((p, i) => ({ steps: p.steps, text: `play${i}`, key: p.pos.key(), out: [0.6 - i * 0.03, 0, 0, 0, 0], equity: 0.2 - i * 0.08, cubeless: 0.2 - i * 0.08, plies: 2 }));
    return { kind: 'plays', turn: job.turn, dice: job.dice, plies: 2, plays };
  }
  // Doubles are worth 0.72, the rest nothing: the mean is 0.12.
  const rolls = ROLLS.map(r => ({ ...r, equity: r.d1 === r.d2 ? 0.72 : 0 }));
  return { kind: 'preroll', turn: job.turn, plies: 2, out: [0.55, 0, 0, 0, 0], cubeless: 0.1, equity: 0.1, rolls, spread: 0.2, cube: null };
}
function find(node, ok) {
  if (ok(node)) return node;
  for (const c of node.children) { const f = find(c, ok); if (f) return f; }
  return null;
}

// A game three decisions in: 3-1 played, then 4-4 rolled by the other side.
function started() {
  const game = new Game({ cube: false });
  const roll = game.roll([3, 1]);
  const plays = legalPlays(roll.pos, roll.dice);
  const play = game.play(plays[plays.length - 1].steps);   // the last of the list: the worst, as answerFor ranks them
  const roll2 = game.roll([4, 4]);
  return { game, roll, play, roll2 };
}

function rig(n = 1, game = null) {
  const s = { game, engines: Array.from({ length: n }, () => new FakeEngine()), read: [], graded: [], fallback: 0, settled: 0 };
  s.q = new CoachQueue(s.engines, {
    game: () => s.game, options: () => ({ plies: 2, cubeful: false }),
    onRead: node => s.read.push(node), onGrade: node => s.graded.push(node), onFallback: () => s.fallback++, onSettle: () => s.settled++,
  });
  // Answers whatever engine i is reading and lets the queue react.
  s.answer = async (i = 0, res) => { const e = s.engines[i]; e.finish(res === undefined ? answerFor(e.job, s.game) : res); await tick(); };
  // Answers until nothing is left to read.
  s.drain = async () => { for (let k = 0; k < 200 && s.engines.some(e => e.busy); k++) for (let i = 0; i < n; i++) if (s.engines[i].busy) await s.answer(i); };
  return s;
}
const tick = () => new Promise(r => setImmediate(r));

test('the position on the board is read first, then the one before it, then back along the line', async () => {
  const { game, roll, play, roll2 } = started();
  const s = rig(1, game);
  assert.deepEqual(s.q.queue(), [roll2, play, roll, game.root]);
  s.q.schedule();
  assert.deepEqual(s.engines[0].job.dice, [4, 4], 'a roll waiting to be played is read with its dice');
  assert.equal(s.engines[0].opts.plies, 2);
  assert.equal(s.engines[0].opts.cubeful, false);
  assert.equal(s.engines[0].searches, 1);
  s.q.schedule();
  assert.equal(s.engines[0].searches, 1, 'one job per engine at a time');
  await s.answer();
  assert.equal(roll2.analysisDone, true);
  assert.equal(roll2.analysis.kind, 'plays');
  assert.equal(s.engines[0].job.dice, null, 'the position after a play is read before the roll');
  assert.equal(s.engines[0].job.turn, play.pos.turn);
  await s.drain();
  assert.ok([game.root, roll, play, roll2].every(n => n.analysisDone));
  assert.equal(game.root.analysis.kind, 'preroll');
  assert.equal(s.q.busy, false);
  assert.equal(s.engines[0].searches, 4, 'every position once');
});

test('with engines to spare, each takes a position of its own', () => {
  const { game, roll2, play, roll } = started();
  const s = rig(3, game);
  s.q.schedule();
  assert.deepEqual(s.q.jobs, [roll2, play, roll]);
  assert.equal(s.q.busy, true);
});

test('a play is graded from the read of its roll, a roll\'s luck from the read before it', async () => {
  const { game, roll, play, roll2 } = started();
  const s = rig(1, game);
  s.q.schedule();
  await s.answer();                              // roll2: nothing to grade yet
  assert.equal(play.grade, undefined);
  await s.answer();                              // play (before the 4-4): the luck of the 4-4
  assert.ok(Math.abs(roll2.luck - 0.6) < 1e-9, 'a double, worth 0.72 against a mean of 0.12');
  await s.answer();                              // roll (the 3-1): grades the play
  assert.equal(play.grade.grade, 'blunder');
  assert.equal(play.grade.best.text, 'play0');
  assert.deepEqual(s.graded, [play]);
  await s.drain();
  assert.equal(roll.luck, null, 'the opening roll is nobody\'s luck');
  assert.deepEqual(s.graded, [play], 'graded once');
});

test('the only legal play is not graded, and is not asked about again', async () => {
  const game = new Game({ cube: false });
  const s = rig(1, game);
  const roll = game.roll([3, 1]);
  const play = game.play(legalPlays(roll.pos, roll.dice)[0].steps);
  s.q.schedule();
  await s.answer();
  await s.answer(0, { kind: 'plays', turn: roll.pos.turn, dice: [3, 1], plies: 2, plays: [{ steps: play.steps, text: 'only', key: play.pos.key(), out: [0.5, 0, 0, 0, 0], equity: 0, cubeless: 0, plies: 2 }] });
  assert.equal(play.grade, undefined);
  assert.equal(play.noGrade, true);
  assert.deepEqual(s.graded, []);
});

test('a first, shallower result is shown but grades nothing', async () => {
  const { game, roll, play, roll2 } = started();
  const s = rig(3, game);
  s.q.schedule();
  const e = s.engines[2];
  assert.equal(s.q.jobs[2], roll);
  e.opts.onProgress(answerFor(e.job, game), false);
  assert.equal(roll.analysis.kind, 'plays');
  assert.ok(!roll.analysisDone);
  assert.equal(play.grade, undefined);
  assert.deepEqual(s.read, [roll]);
  assert.ok(roll2);
});

test('a result that comes back after stop() is dropped', async () => {
  const { game, roll, play, roll2 } = started();
  const s = rig(1, game);
  s.q.schedule();
  const e = s.engines[0], job = e.job, late = e.done, progress = e.opts.onProgress;
  s.q.stop();
  await tick();
  assert.equal(s.q.jobs[0], null);
  // The engine could not be interrupted and answers anyway.
  progress(answerFor(job, game), false);
  late(answerFor(job, game));
  await tick();
  assert.equal(roll2.analysis, null);
  assert.ok(!roll2.analysisDone);
  assert.deepEqual(s.read, []);
  assert.equal(e.searches, 1, 'and nothing new was started by it');
  assert.ok(roll && play);
});

test('a new game: reads of the old one are never attached, and none of its plays is graded', async () => {
  const old = started();
  const s = rig(2, old.game);
  s.q.schedule();
  const stale = s.engines.map(e => ({ job: e.job, done: e.done }));
  // The page starts another game and stops the coach, as newGame() does.
  s.game = new Game({ cube: false });
  s.q.stop();
  s.q.schedule();
  for (const x of stale) x.done(answerFor(x.job, old.game));
  await tick();
  assert.ok([old.roll, old.play, old.roll2].every(n => !n.analysis && !n.analysisDone && !n.grade));
  assert.deepEqual(s.graded, []);
  await s.drain();
  assert.equal(s.game.root.analysisDone, true);
  assert.equal(s.q.busy, false);
});

test('a read of a game that was replaced without a stop is not attached either', async () => {
  const old = started();
  const s = rig(1, old.game);
  s.q.schedule();
  const e = s.engines[0], res = answerFor(e.job, old.game);
  s.game = new Game({ cube: false });
  e.opts.onProgress(res, false);
  e.finish(res);
  await tick();
  assert.equal(old.roll2.analysis, null);
  assert.deepEqual(s.read, []);
  assert.equal(e.job.dice, null, 'the engine goes on with the new game');
});

test('a play on a branch left behind is graded only when its line is looked at again', async () => {
  const { game, roll, play } = started();
  const s = rig(1, game);
  // Taken back to the roll, and another play made: the first is off the line.
  game.goTo(roll);
  const other = game.play(legalPlays(roll.pos, roll.dice)[1].steps);
  s.q.schedule();
  await s.drain();
  assert.equal(other.grade.grade, 'mistake');
  assert.equal(play.grade, undefined, 'not on the line: no grade');
  assert.deepEqual(s.graded, [other]);
  game.goTo(play);
  s.q.schedule();
  assert.equal(play.grade.grade, 'blunder', 'looked at again: graded from the read already made');
  await s.drain();
});

test('the pip-count fallback turns the coach off: no read, no grade, no luck', async () => {
  const { game, roll, play, roll2 } = started();
  const s = rig(2, game);
  s.q.schedule();
  const res = { ...answerFor(s.engines[0].job, game), fallback: true };
  await s.answer(0, res);
  assert.equal(s.fallback, 1);
  assert.equal(s.q.off, true);
  assert.equal(s.q.busy, false);
  assert.deepEqual(s.q.queue(), []);
  assert.ok(s.engines.every(e => !e.busy), 'the other engine was stopped');
  s.q.schedule();
  assert.ok(s.engines.every(e => !e.busy));
  assert.ok([game.root, roll, play, roll2].every(n => !n.analysis && !n.grade && n.luck == null));
  assert.deepEqual(s.graded, []);
});

test('an engine that fails is not asked the same thing for ever', async () => {
  const { game, roll2 } = started();
  const s = rig(1, game);
  s.q.schedule();
  await s.answer(0, null);
  assert.ok(!roll2.analysisDone);
  assert.ok(!s.q.queue().includes(roll2));
  await s.drain();
  assert.equal(s.q.busy, false);
  assert.equal(s.engines[0].searches, 4);
  assert.ok(s.settled >= 4, 'the page is told after every job');
});

test('a finished game needs no engine for its last position', async () => {
  const game = new Game({ cube: false });
  const s = rig(1, game);
  game.roll([3, 1]);
  const end = game.resign(1);
  s.q.schedule();
  assert.equal(end.analysisDone, true);
  assert.equal(end.analysis.side1Win, 0, 'side 2 won');
  assert.ok(!s.q.queue().includes(end));
});

test('forget() has the whole game read again', async () => {
  const { game, roll, play, roll2 } = started();
  const s = rig(1, game);
  s.q.schedule();
  await s.drain();
  assert.ok(play.grade && roll2.luck != null);
  s.q.forget();
  assert.ok([game.root, roll, play, roll2].every(n => !n.analysis && !n.analysisDone && !n.grade && n.luck == null));
  assert.equal(s.q.busy, true);
  s.q.schedule();
  await s.drain();
  assert.equal(play.grade.grade, 'blunder');
});

test('a read the page chokes on does not stop the queue: the next is started and the page is told', async () => {
  const { game, roll2, play } = started();
  const s = rig(1, game);
  let thrown = 0;
  s.q.onRead = () => { if (!thrown++) throw new Error('the page could not draw it'); };
  const logged = [], log = console.error;
  console.error = (...a) => logged.push(a);
  try {
    s.q.schedule();
    await s.answer();
  } finally { console.error = log; }
  assert.equal(logged.length, 1, 'the error is logged');
  assert.equal(s.settled, 1, 'the page is told the job ended');
  assert.equal(s.q.jobs[0], play, 'and the engine has its next position');
  assert.ok(!s.q.queue().includes(roll2), 'the position is not asked about again');
  await s.drain();
  assert.equal(s.q.busy, false);
});

test('an engine that broke and never answers: turning the coach off frees its slot', async () => {
  const { game, roll2 } = started();
  const s = rig(2, game);
  // The worker failed to load: its searches never come back, cancelled or not.
  s.engines[0].search = () => new Promise(() => {});
  s.engines[0].cancel = () => {};
  s.q.schedule();
  assert.equal(s.q.jobs[0], roll2);
  await s.answer(1);
  assert.equal(s.q.busy, true, 'the broken engine holds its position');
  s.q.turnOff();                                 // what the page does on an engine error
  assert.equal(s.q.busy, false);
  assert.deepEqual(s.q.jobs, [null, null]);
  s.q.schedule();
  assert.ok(!s.engines[1].busy, 'and nothing more is read');
});

// The same answers, with the cube decision of the side on roll in every read before a roll.
const withCube = (s, cube) => async () => {
  for (let k = 0; k < 200 && s.engines[0].busy; k++) {
    const a = answerFor(s.engines[0].job, s.game);
    if (a.kind === 'preroll') a.cube = { dp: 1, mayDouble: !s.engines[0].job.cube.owner || s.engines[0].job.cube.owner === s.engines[0].job.turn, ...cube };
    await s.answer(0, a);
  }
};

test('a double and its answer are graded from the read of the doubler\'s position', async () => {
  const game = new Game({ cube: true });
  const roll = game.roll([3, 1]);
  game.play(legalPlays(roll.pos, roll.dice)[0].steps);
  const dbl = game.double(), take = game.take(), roll2 = game.roll([6, 5]);
  const s = rig(1, game);
  s.q.schedule();
  await withCube(s, { nd: 0.3, dt: 0.1, double: 'no', take: true })();
  assert.equal(dbl.cubeGrade.grade, 'blunder');
  assert.equal(dbl.cubeGrade.right, 'roll');
  assert.equal(take.cubeGrade.grade, 'best');
  assert.equal(take.cubeGrade.right, 'take');
  assert.equal(roll2.cubeGrade, undefined, 'after the take the cube is not the roller\'s');
  assert.equal(roll2.couldDouble, undefined);
  assert.ok(Math.abs(roll2.luck - -0.12) < 1e-9, 'the roll still has its luck');
  assert.equal(roll.cubeGrade, undefined, 'nor is there a double before the opening roll');
  assert.ok(s.graded.includes(dbl) && s.graded.includes(take));
  s.q.forget();
  assert.equal(dbl.cubeGrade, null);
  assert.equal(dbl.cubeDone, false);
});

test('a roll that missed a double is graded, and keeps its luck', async () => {
  const game = new Game({ cube: true });
  const roll = game.roll([3, 1]);
  const play = game.play(legalPlays(roll.pos, roll.dice)[0].steps);
  const roll2 = game.roll([4, 4]);
  const s = rig(1, game);
  s.q.schedule();
  await s.answer();                              // the 4-4's plays: its own position is not the doubler's
  assert.equal(roll2.cubeGrade, undefined);
  assert.equal(roll2.couldDouble, true, 'known at once: the cube was in reach');
  await withCube(s, { nd: 0.7, dt: 0.92, double: 'take', take: true })();
  assert.equal(roll2.cubeGrade.grade, 'blunder');
  assert.equal(roll2.cubeGrade.action, 'roll');
  assert.equal(roll2.cubeGrade.right, 'double');
  assert.ok(Math.abs(roll2.luck - 0.6) < 1e-9);
  assert.deepEqual(s.graded, [roll2, play], 'the missed double from the read before the roll, then the play from the read of its roll');
});

test('a roll made rightly without doubling has no grade, and without the cube nothing is graded', async () => {
  const game = new Game({ cube: true });
  const roll = game.roll([3, 1]);
  game.play(legalPlays(roll.pos, roll.dice)[0].steps);
  const roll2 = game.roll([4, 4]);
  const s = rig(1, game);
  s.q.schedule();
  await withCube(s, { nd: 0.3, dt: 0.1, double: 'no', take: true })();
  assert.equal(roll2.cubeGrade, null);
  assert.equal(roll2.cubeDone, true);
  const { game: off, roll2: r2 } = started();
  const t = rig(1, off);
  t.q.schedule();
  await withCube(t, { nd: 0.7, dt: 0.92, double: 'take', take: true })();
  assert.equal(r2.cubeGrade, undefined);
  assert.equal(r2.couldDouble, undefined);
});

test('a cube decision whose read could not be made is left ungraded, not waited for', async () => {
  const game = new Game({ cube: true });
  const roll = game.roll([3, 1]);
  const play = game.play(legalPlays(roll.pos, roll.dice)[0].steps);
  const dbl = game.double(), take = game.take();
  const s = rig(1, game);
  s.q.schedule();
  for (let k = 0; k < 50 && s.engines[0].busy; k++) {
    // The engine fails on the doubler's position (the play before the double).
    const job = s.q.jobs[0];
    await s.answer(0, job === play ? null : undefined);
  }
  assert.equal(play.analysisDone, undefined);
  assert.equal(dbl.cubeDone, true);
  assert.equal(take.cubeDone, true);
  assert.equal(dbl.cubeGrade, undefined);
  assert.equal(take.cubeGrade, undefined);
});

// ---------------------------------------------------------------- the played play is read as deep as the best

// A roll's read as the engine's filters leave it: the first three plays at
// 2-ply, the others at 0-ply, where each looks 0.3 worse than it is. A key
// play (opts.keys) is read at 2-ply too, and takes its place by its equity:
// `deep` gives a key play's 2-ply equity (by default 0.01 under the best).
function filtered(job, game, keys = [], deep = () => 0.19) {
  const res = answerFor(job, game);
  res.plays.forEach((p, i) => {
    if (i < 3) return;
    if (keys.includes(p.key)) { p.equity = p.cubeless = deep(p); p.out = [0.59, 0, 0, 0, 0]; }
    else { p.plies = 0; p.equity = p.cubeless = p.equity - 0.3; }
  });
  res.plays.sort((a, b) => b.plies - a.plies || b.equity - a.equity);
  if (keys.length) res.keys = [...keys];
  return res;
}

// 3-1 rolled and waiting to be played.
function rolled() {
  const game = new Game({ cube: false });
  const roll = game.roll([3, 1]);
  const plays = legalPlays(roll.pos, roll.dice);
  return { game, roll, worst: plays[plays.length - 1] };
}

test('a roll read after its play was made carries the play as a key play', async () => {
  const { game, roll, play } = started();
  const s = rig(1, game);
  s.q.schedule();
  await s.answer();   // 4-4
  await s.answer();   // the position before it
  const e = s.engines[0];
  assert.deepEqual(e.job.dice, [3, 1]);
  assert.deepEqual(e.opts.keys, [play.pos.key()]);
  await s.answer(0, filtered(e.job, game, e.opts.keys));
  assert.equal(roll.analysisDone, true);
  assert.equal(play.grade.grade, 'good');
  assert.deepEqual([play.grade.played.plies, play.grade.best.plies, play.grade.shallow], [2, 2, false]);
  await s.drain();
  assert.equal(e.searches, 4, 'one read of each position: the roll was not read twice');
});

test('a play the filters left at a lower ply is read again as a key play before it is graded', async () => {
  const { game, roll, worst } = rolled();
  const s = rig(3, game);
  s.q.schedule();
  const e = s.engines[0];
  assert.deepEqual(e.job.dice, [3, 1]);
  assert.equal(e.opts.keys, undefined, 'no play has been made yet');
  assert.equal(s.engines[2].busy, false, 'two positions so far, and an engine to spare');
  const play = game.play(worst.steps);
  await s.answer(0, filtered(e.job, game));
  // The first read has the play at 0-ply, looking like a blunder: nothing is graded from it.
  const first = roll.analysis;
  assert.equal(first.plays.find(p => p.key === play.pos.key()).plies, 0);
  assert.equal(play.grade, undefined);
  assert.ok(!play.noGrade, 'it is not mistaken for a forced play');
  assert.deepEqual(s.graded, []);
  assert.equal(roll.analysisDone, false, 'the roll is to be read again');
  assert.equal(s.q.busy, true);
  // The same engine reads it again (its cache holds the first read), with the play as a key play;
  // the position on the board goes to the engine that was free.
  assert.deepEqual(e.job.dice, [3, 1]);
  assert.deepEqual(e.opts.keys, [play.pos.key()]);
  assert.equal(s.engines[2].job.dice, null);
  assert.equal(s.engines[2].job.turn, 2);
  // What the second read shows on its way is not put in place of the first.
  e.opts.onProgress(answerFor(e.job, game), false);
  assert.equal(roll.analysis, first);
  await s.answer(0, filtered(e.job, game, e.opts.keys));
  assert.equal(roll.analysisDone, true);
  assert.deepEqual(roll.analysis.keys, [play.pos.key()]);
  assert.deepEqual(s.graded, [play]);
  assert.equal(play.grade.grade, 'good', 'graded from the deep entry: 0.01 behind the best, not the 0.3 and more it looked');
  assert.ok(Math.abs(play.grade.loss - 0.01) < 1e-9);
  assert.deepEqual([play.grade.played.plies, play.grade.best.plies, play.grade.shallow], [2, 2, false]);
  await s.drain();
  assert.equal(s.engines.reduce((a, x) => a + x.searches, 0), 4, 'the root, the roll twice, the position after the play');
  assert.equal(s.q.busy, false);
});

test('a play that the second read shows to be the best is graded best, with no better play to offer', async () => {
  const { game, roll, worst } = rolled();
  const s = rig(1, game);
  s.q.schedule();
  const e = s.engines[0], play = game.play(worst.steps);
  await s.answer(0, filtered(e.job, game));
  await s.answer();   // the position on the board comes first
  await s.answer(0, filtered(e.job, game, e.opts.keys, () => 0.25));
  assert.equal(roll.analysis.plays[0].key, play.pos.key());
  assert.equal(play.grade.grade, 'best');
  assert.equal(play.grade.loss, 0);
  assert.deepEqual(play.grade.best.steps, play.steps);
});

test('a second read that still has the play shallow, or fails, is final: the grade is marked shallow', async () => {
  for (const second of ['shallow', 'failed']) {
    const { game, roll, worst } = rolled();
    const s = rig(1, game);
    s.q.schedule();
    const e = s.engines[0], play = game.play(worst.steps);
    await s.answer(0, filtered(e.job, game));
    await s.answer();
    assert.deepEqual(e.opts.keys, [play.pos.key()]);
    // Out of time before the key play was reached: the keys asked for, the play still at 0-ply. Or no answer at all.
    await s.answer(0, second === 'failed' ? null : { ...filtered(e.job, game), keys: e.opts.keys });
    assert.equal(roll.analysisDone, true, second);
    assert.equal(play.grade.grade, 'blunder', second);
    assert.equal(play.grade.shallow, true, second);
    assert.equal(play.grade.played.plies, 0, second);
    await s.drain();
    assert.equal(e.searches, 4, `${second}: the root, the roll twice and no more, the position after the play`);
    assert.equal(s.q.busy, false);
  }
});

test('another play from the same roll: both are key plays, and the first is graded again from the new read', async () => {
  const { game, roll, worst } = rolled();
  const s = rig(1, game);
  s.q.schedule();
  const e = s.engines[0], mine = game.play(worst.steps);
  await s.answer(0, filtered(e.job, game));
  await s.answer();
  await s.answer(0, filtered(e.job, game, e.opts.keys));
  assert.equal(mine.grade.grade, 'good');
  await s.drain();
  // Back to the roll, and another play the filters left out: at 2-ply it is the best of all.
  const plays = legalPlays(roll.pos, roll.dice);
  game.goTo(roll);
  const other = game.play(plays[plays.length - 2].steps);
  s.q.schedule();
  await s.answer();
  assert.deepEqual(e.job.dice, [3, 1]);
  assert.deepEqual(e.opts.keys.slice().sort(), [mine.pos.key(), other.pos.key()].sort());
  await s.answer(0, filtered(e.job, game, e.opts.keys, p => p.key === other.pos.key() ? 0.3 : 0.19));
  assert.equal(other.grade.grade, 'best');
  await s.drain();
  // The first play, looked at again, is measured against the new best.
  game.goTo(mine);
  s.q.schedule();
  assert.equal(mine.grade.grade, 'blunder');
  assert.ok(Math.abs(mine.grade.loss - 0.11) < 1e-9);
  assert.deepEqual(mine.grade.best.steps, other.steps);
});
