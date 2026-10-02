// The engine: every legal play of a roll, ranked as GNU Backgammon ranks them
// (eval.c, GPL-3.0). The opponent's levels and the coach ask it for every
// decision. A job is plain data, so it can cross a worker boundary.
import { Position, opp, legalPlays, formatPlay } from '../board.js';
import { Evaluator, equity, invert } from './eval.js';
import { Bearoff } from './bearoff.js';
import { evalPly, trimCache, FILTERS } from './search.js';

const NO_FILTER = { accept: -1, extra: 0, threshold: 0 };   // eval.c: NullFilter

function positionOf(job) {
  const pos = new Position();
  pos.pts[1].set(job.pts1); pos.pts[2].set(job.pts2);
  pos.turn = job.turn;
  if (job.cube) pos.cube = { ...job.cube };
  return pos;
}

// eval.c: CompareMoves
// The order while plays are being filtered: the higher equity first, compared
// as gnubg's floats. (Everything a filter sorts was read to the same depth;
// the depth is here so the plays left behind stay below.)
function byScore(a, b) {
  if (a.plies !== b.plies) return b.plies - a.plies;
  const ea = Math.fround(a.equity), eb = Math.fround(b.equity);
  return ea === eb ? 0 : eb > ea ? 1 : -1;
}

// eval.c: CompareMovesGeneral (with cmp_evalsetup), as RefreshMoveList sorts a finished list
// The order plays are listed in: what was read deeper first, then the higher
// equity, and between equal ones what would otherwise puzzle a human: the play
// that bears more checkers off, then the one that leaves the back checker on
// the lower point.
function byDepthThenEquity(a, b) {
  if (a.plies !== b.plies) return b.plies - a.plies;
  // winning now is always at least as good as winning later
  if (a.back < 0) return -1;
  if (b.back < 0) return 1;
  return byScore(a, b) || a.left - b.left || a.back - b.back;
}

// What a play is listed with, and what byDepthThenEquity needs of the position
// after it: how many of the mover's checkers are still on the board, and where
// the last of them is.
function describe(play, turn) {
  const mine = play.pos.pts[turn];
  play.text = formatPlay(play.steps);
  play.key = play.pos.key();
  play.left = 0; play.back = -1;
  for (let i = 0; i < 25; i++) if (mine[i]) { play.back = i; play.left += mine[i]; }
}

export class Engine {
  // nets: what unpackNets returns. bearoff: the bearoff table's bytes, or null.
  constructor({ nets, bearoff = null }) {
    this.ev = new Evaluator({ nets, bearoff: bearoff ? new Bearoff(bearoff) : null });
    this.scratch = new Float32Array(5);
  }

  // eval.c: ScoreMove
  // Reads the position after a play `plies` deep, from the other side, and
  // turns the result round for the mover.
  score(play, plies) {
    const next = play.pos, out = this.scratch;
    evalPly(this.ev, next.pts[next.turn], next.pts[opp(next.turn)], plies, out);
    invert(out, out);
    play.out = Array.from(out);
    play.equity = equity(out);
    play.plies = plies;
  }

  // A generator: yields the ranking as it stands (first at 0-ply, then after
  // each play read deeper) and returns the final one. With `job.dice` null it
  // returns the evaluation of the position before the roll.
  // opts: plies (0), maxTime in ms (15000), wide (false: gnubg's filters; true: twice as many plays read deeper).
  *analyze(job, opts = {}) {
    const { plies = 0, maxTime = 15000, wide = false } = opts;
    const started = Date.now();
    const pos = positionOf(job), turn = pos.turn, dice = job.dice;
    trimCache(this.ev);

    if (!dice) {
      const out = this.scratch;
      evalPly(this.ev, pos.pts[turn], pos.pts[opp(turn)], plies, out);
      const e = equity(out);
      return { kind: 'preroll', turn, plies, out: Array.from(out), equity: e, cubeless: e, done: true };
    }

    const plays = legalPlays(pos, dice);
    for (const p of plays) describe(p, turn);
    const result = (done, list = plays) => ({
      kind: 'plays', turn, dice, plies, done,
      plays: list.map(p => ({ steps: p.steps, text: p.text, key: p.key, out: p.out, equity: p.equity, cubeless: p.equity, plies: p.plies })),
    });
    const sorted = () => plays.slice().sort(byDepthThenEquity);
    if (plays.length === 1 && !plays[0].steps.length) {
      // No legal play (legalPlays gives the one play with no steps): the turn
      // passes, and that position is read to the full depth.
      this.score(plays[0], plies);
      return result(true);
    }

    // eval.c: FindnSaveBestMoves
    // Score the plays at each lower ply that has a filter, keep the ones the
    // filter lets through, and read only those at the next depth. The others
    // stay as they were scored.
    const filters = FILTERS[plies > 0 && plies <= FILTERS.length ? plies - 1 : FILTERS.length - 1];
    let count = plays.length;       // the plays still in the running: the first `count`
    for (let ply = 0; ply <= plies; ply++) {
      if (ply < plies) {
        const f = ply < filters.length ? filters[ply] : NO_FILTER;
        if (f.accept < 0) continue;
      }
      for (let i = 0; i < count; i++) {
        // out of time: what has been read so far is the answer
        if (ply > 0 && Date.now() - started >= maxTime) return result(true, sorted());
        this.score(plays[i], ply);
        if (ply > 0) yield result(false, sorted());
      }
      plays.sort(byScore);
      if (ply === plies) break;
      if (ply === 0) yield result(false, sorted());

      const f = filters[ply], mult = wide ? 2 : 1, all = count;
      const least = Math.fround(Math.fround(plays[0].equity) - Math.fround(f.threshold));
      count = Math.min(f.accept * mult, all);
      const limit = Math.min(all, count + f.extra * mult);
      while (count < limit && !(Math.fround(plays[count].equity) < least)) count++;
      // if there is only one move to evaluate there is no need to continue
      if (count === 1 && f.accept !== 1) break;
    }
    return result(true, sorted());
  }

  // Drives analyze to the end: for node tools and tests.
  run(job, opts) {
    const gen = this.analyze(job, opts);
    for (;;) {
      const step = gen.next();
      if (step.done) return step.value;
    }
  }
}
