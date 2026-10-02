// The coach's reading in the background: which positions of the game the coach
// engines read, in what order, and what a finished read gives (grades, luck).
// No DOM. The page hands over the engines and is told when something arrived.
//
// Every node gets one read of the state after it, kept as node.analysis
// (node.analysisDone once it is final): a node whose roll is waiting to be
// played gets the roll's plays, any other the position before the roll. A
// play is graded from the read of its roll (its parent); a roll's luck comes
// from the read of the position before it (its parent). A cube decision (a
// double, a take, a pass, a roll that could have been a double) is graded
// from the read of the position the doubler decided in (cube-flow.js
// cubeDecision), and kept as node.cubeGrade.
//
// A play is graded only from a read that has it as deep as the best play
// (coach.js gradePlay). The engine's filters read only the likeliest plays of
// a roll to the full depth, so a roll is read with the plays made from it as
// key plays (engine.js opts.keys), and a roll that was read before its play
// was made, and left that play at a lower ply, is read again with it
// (node.reread) before the play is graded. The second read is final,
// whatever it brings: if the play is still not as deep as the best (the
// engine ran out of time, or failed), the grade says so (grade.shallow).
import { annotate, gradePlay, needsKey, gradeCube, luckOf } from './coach.js';
import { cubeDecision } from './cube-flow.js';

// A node's position as the engine takes it: with its dice when a roll is waiting to be played.
export const jobOf = node => ({ pts1: [...node.pos.pts[1]], pts2: [...node.pos.pts[2]], turn: node.pos.turn, cube: { ...node.pos.cube }, dice: node.phase === 'play' ? node.dice : null });

// The plays made from a roll, as the engine keys them: what the roll's read must have as deep as its best play.
const playKeys = node => node.phase === 'play' ? node.children.filter(c => c.kind === 'play').map(c => c.pos.key()) : [];

export class CoachQueue {
  // engines: [{ search(job, opts) -> promise of results (null when cancelled or failed), cancel() }], one job each at a time.
  // game(): the game on the page. options(): the engine options for a read.
  // onRead(node): a read of node arrived (a first, shallower one too).
  // onGrade(node): node's play, or its cube decision, was graded. onFallback(): the engines have no data and read by pip count.
  // onSettle(): a job ended, whatever came of it.
  constructor(engines, { game, options = () => ({}), onRead = () => {}, onGrade = () => {}, onFallback = () => {}, onSettle = () => {} }) {
    this.engines = engines;
    this.game = game; this.options = options;
    this.onRead = onRead; this.onGrade = onGrade; this.onFallback = onFallback; this.onSettle = onSettle;
    this.jobs = engines.map(() => null);   // per engine: the node it is reading
    this.token = 0;                        // changed by stop(): what was started before it is dropped
    this.failed = new WeakSet();           // nodes whose read the engine could not make
    this.off = false;                      // no data: nothing is read, graded or measured
  }

  // Still part of the game on the page (a new game or a loaded one replaces the tree).
  inGame(node) {
    let n = node;
    while (n.parent) n = n.parent;
    return n === this.game().root;
  }

  wants(node) { return !!node && !node.analysisDone && node.phase !== 'over' && !this.failed.has(node); }

  // The to-do list: the position on the board, the one before it (whose read
  // grades the play just made, or measures the roll's luck), then outwards
  // along the line, the earlier position first.
  queue(max = Infinity) {
    if (this.off) return [];
    const game = this.game(), line = game.line(), idx = line.indexOf(game.current), out = [];
    const want = n => { if (out.length < max && this.wants(n) && !out.includes(n)) out.push(n); };
    want(line[idx]);
    for (let d = 1; d < line.length && out.length < max; d++) {
      want(line[idx - d]);
      want(line[idx + d]);
    }
    return out;
  }

  // Gives every free engine the most urgent position nobody is reading yet.
  schedule() {
    if (this.off) return;
    this.settleLine();
    const free = this.jobs.map((j, i) => j ? -1 : i).filter(i => i >= 0);
    if (!free.length) return;
    const running = new Set(this.jobs.filter(Boolean));
    const todo = this.queue(this.engines.length + running.size).filter(n => !running.has(n));
    // A roll being read again goes to the engine that read it, if that one is
    // free: its cache holds the first read, so only the key play is new work.
    for (const node of todo) {
      const at = node.reread ? free.indexOf(node.readBy) : -1;
      if (at < 0) continue;
      this.start(free.splice(at, 1)[0], node);
      running.add(node);
    }
    for (const node of todo) {
      if (running.has(node)) continue;
      if (!free.length) break;
      this.start(free.shift(), node);
    }
  }

  start(i, node) {
    const token = this.token;
    const mine = () => token === this.token && this.jobs[i] === node;
    // again: the roll has a finished read, which stays on show until this one replaces it.
    const keys = playKeys(node), again = !!node.reread;
    this.jobs[i] = node;
    node.readBy = i;
    this.engines[i].search(jobOf(node), {
      ...this.options(),
      ...(keys.length ? { keys } : null),
      reportMs: 300,
      // A first look, to show until the read is done; nothing is graded from it.
      onProgress: (res, done) => {
        if (done || again || !res || res.fallback || !mine() || !this.inGame(node)) return;
        node.analysis = annotate(res);
        this.onRead(node);
      },
    }).then(res => {
      // Stopped since (a new game, a loaded game, another depth): the result is nobody's.
      if (!mine()) return;
      this.jobs[i] = null;
      // Whatever goes wrong with one read, the engine goes on to the next and the page is told.
      try {
        if (res && res.fallback) { this.turnOff(); this.onFallback(); return; }
        if (!this.inGame(node)) { if (!res) this.failed.add(node); return; }
        if (res) node.analysis = annotate(res);
        else if (!again || !node.analysis) { this.failed.add(node); return; }   // the engine failed: don't ask again
        // (A second read that failed: the first one stands, and is all there will be.)
        // The read is final for the plays it was asked to carry, whether or not the engine reached them.
        if (keys.length) node.analysis.keys = [...new Set([...(node.analysis.keys || []), ...keys])];
        node.analysisDone = true;
        node.reread = false;
        // Its plays are graded again from the read that replaced the first: the best play may be another now.
        if (again && res) for (const c of node.children) if (c.kind === 'play') { c.grade = null; c.noGrade = false; }
        this.settleLine();
        this.onRead(node);
      } catch (e) {
        console.error('The coach could not use a read', e);
        this.failed.add(node);
      } finally {
        this.schedule();
        this.onSettle();
      }
    });
  }

  // What the reads so far give to the nodes of the line being looked at: a
  // finished position its result, a play its grade, a roll its luck. Only the
  // line: a branch left behind gets its grades when it is looked at again.
  settleLine() {
    if (this.off) return;
    const game = this.game();
    for (const node of game.line()) {
      if (node.phase === 'over' && !node.analysisDone) {
        const r = game.result(node);
        node.analysis = { kind: 'over', turn: node.pos.turn, side1Win: r && r.winner === 1 ? 1 : 0 };
        node.analysisDone = true;
      }
      // A cube decision, graded once the doubler's position has been read.
      // couldDouble marks a roll made with the cube in reach (coach.js gradesNode).
      if (!node.cubeDone) {
        const d = cubeDecision(node, game);
        if (d && d.action === 'roll') node.couldDouble = true;
        // No decision here, or its read could not be made: there will be no grade.
        if (!d || this.failed.has(d.from)) node.cubeDone = true;
        else if (d.from.analysisDone && d.from.analysis) {
          node.cubeDone = true;
          node.cubeGrade = gradeCube(d.from.analysis, d.action);
          if (node.cubeGrade) this.onGrade(node);
        }
      }
      const before = node.parent;
      if (!before || !before.analysisDone || !before.analysis) continue;
      if (node.kind === 'play' && !node.grade && !node.noGrade) {
        const key = node.pos.key();
        // The read left this play at a lower ply than its best: the roll is read again with the play as a key play.
        if (needsKey(before.analysis, key)) { before.analysisDone = false; before.reread = true; continue; }
        const g = gradePlay(before.analysis, key);
        if (g) { node.grade = g; this.onGrade(node); } else node.noGrade = true;  // the only legal play, or none
      }
      // The opening roll is nobody's luck: each side rolled one die of it.
      if (node.kind === 'roll' && node.luck == null && before.phase !== 'opening' && before.analysis.kind === 'preroll') node.luck = luckOf(before.analysis, node.dice);
    }
  }

  // Drops everything being read. A search can't be interrupted mid-step, so an
  // engine may go on for a moment; what it sends back is ignored.
  stop() {
    this.token++;
    this.jobs = this.engines.map(() => null);
    for (const e of this.engines) e.cancel();
  }

  // The engines have no data, or one of them broke (the page turns the coach
  // off then, app.js Engine.onError): the coach says nothing from here on, and
  // nothing is left being read.
  turnOff() {
    this.off = true;
    this.stop();
  }

  // Forgets every read, grade and luck, so the whole game is read again.
  forget() {
    this.stop();
    this.failed = new WeakSet();
    for (const stack = [this.game().root]; stack.length;) {
      const n = stack.pop();
      n.analysis = null; n.analysisDone = false; n.reread = false; n.grade = null; n.noGrade = false; n.announced = false; n.luck = null;
      n.cubeGrade = null; n.cubeDone = false;
      stack.push(...n.children);
    }
  }

  // Something is being read or waiting to be.
  get busy() { return !this.off && (this.jobs.some(Boolean) || this.queue(1).length > 0); }
}
