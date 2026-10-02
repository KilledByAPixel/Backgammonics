// The engine: every legal play of a roll, ranked as GNU Backgammon ranks them
// (eval.c, GPL-3.0). The opponent's levels and the coach ask it for every
// decision. A job is plain data, so it can cross a worker boundary.
import { Position, opp, legalPlays, formatPlay } from '../board.js';
import { Evaluator, equity, invert } from './eval.js';
import { Bearoff } from './bearoff.js';
import { evalPly, evalCubeful, rollEquity, trimCache, FILTERS, CENTRE, MINE, THEIRS } from './search.js';
import { cubeVerdict, withDouble } from './cube.js';
import { ROLLS } from '../dice.js';

const NO_FILTER = { accept: -1, extra: 0, threshold: 0 };   // eval.c: NullFilter
const CUBE_MAX = 64;            // the cube stops here: no double is offered beyond it
// gnubg.c: arSkillLevel[SKILL_DOUBTFUL], the rThr analysis.c hands FindnSaveBestMoves:
// a key play further than this from the best is an error worth reading to the full depth.
const KEY_THRESHOLD = 0.03;

// Where the cube is, as `side` sees it.
const viewOf = (cube, side) => !cube.owner ? CENTRE : cube.owner === side ? MINE : THEIRS;
// Whether `side` may double.
const access = (cube, side) => cube.value < CUBE_MAX && (!cube.owner || cube.owner === side);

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
    this.scratch = new Float32Array(8);
  }

  // eval.c: ScoreMove
  // Reads the position after a play `plies` deep, from the other side, and
  // turns the result round for the mover. `cube` (null: cubeless) makes the
  // play's equity cubeful: the other side is on roll and does the right thing
  // with the cube if it has access to it. `top` is the depth the ranking is
  // being read to, which gnubg's cube efficiency goes by.
  score(play, plies, cube, top) {
    const next = play.pos, out = this.scratch, other = next.turn;
    const me = next.pts[other], them = next.pts[opp(other)];
    let cubeful = null;
    if (cube) {
      const view = viewOf(cube, other);
      evalCubeful(this.ev, me, them, plies, view, top, out);
      cubeful = -(access(cube, other) ? withDouble(out[5 + view], Math.fround(2 * out[5 + THEIRS])) : out[5 + view]);
    } else evalPly(this.ev, me, them, plies, out);
    invert(out, out);
    play.out = Array.from(out.subarray(0, 5));
    play.cubeless = equity(out);
    play.equity = cube ? cubeful : play.cubeless;
    play.plies = plies;
  }

  // The position before the roll. See analyze for what comes back.
  preroll(pos, plies, cubeful) {
    const turn = pos.turn, me = pos.pts[turn], them = pos.pts[opp(turn)], out = this.scratch;
    // A cube that cannot be turned again is dead: the equities are the cubeless ones.
    const cube = cubeful && pos.cube.value < CUBE_MAX ? pos.cube : null;
    const view = cube ? viewOf(cube, turn) : -1;
    let decision = null;
    if (cube) {
      // eval.c: GeneralCubeDecisionE, FindCubeDecision
      // No double: the cube stays where it is. Double, take: it is turned and
      // theirs, and the equity counts twice.
      evalCubeful(this.ev, me, them, plies, view, plies, out);
      decision = cubeVerdict(out[5 + view], Math.fround(2 * out[5 + THEIRS]), out);
    } else {
      evalPly(this.ev, me, them, plies, out);
      if (cubeful) decision = cubeVerdict(equity(out), 2 * equity(out), out);
    }
    if (decision) {
      decision.mayDouble = access(pos.cube, turn);
      if (!decision.mayDouble) { decision.double = 'no'; decision.best = decision.nd; }
    }
    const result = { kind: 'preroll', turn, plies, out: Array.from(out.subarray(0, 5)), cubeless: equity(out) };
    result.equity = decision ? decision.nd : result.cubeless;

    // What each roll is worth with its best play, at 0-ply whatever the depth
    // (the measure of luck), and how far the rolls are spread.
    result.rolls = ROLLS.map(({ d1, d2, weight }) => ({ d1, d2, weight, equity: rollEquity(this.ev, me, them, d1, d2, view) }));
    const mean = result.rolls.reduce((a, r) => a + r.weight * r.equity, 0) / 36;
    result.spread = Math.sqrt(result.rolls.reduce((a, r) => a + r.weight * (r.equity - mean) ** 2, 0) / 36);
    result.cube = decision;
    result.done = true;
    return result;
  }

  // A generator: yields the ranking as it stands (first at 0-ply, then after
  // each play read deeper) and returns the final one. With `job.dice` null it
  // returns the evaluation of the position before the roll:
  // { kind: 'preroll', turn, plies, out, cubeless, equity, rolls: [{ d1, d2, weight, equity }], spread, cube, done },
  // `rolls` being the best-play equity of each roll at 0-ply and `cube` the cube
  // decision { nd, dt, dp, best, double, take, mayDouble } when opts.cubeful (else null).
  // opts: plies (0), maxTime in ms (15000), wide (false: gnubg's filters; true: twice as many plays read deeper),
  // cubeful (false; true: equities take the cube, job.cube, into account),
  // keys (none): the position keys of plays that must be read as deep as the
  // best play whatever the filters say (gnubg's keyMove: the play that was
  // made, so that it can be graded). The result then names them (`keys`);
  // without them nothing about the result changes.
  *analyze(job, opts = {}) {
    const { plies = 0, maxTime = 15000, wide = false, cubeful = false, keys = null } = opts;
    const started = Date.now();
    const pos = positionOf(job), turn = pos.turn, dice = job.dice;
    trimCache(this.ev);

    if (!dice) return this.preroll(pos, plies, cubeful);
    // a cube that cannot be turned again is dead
    const cube = cubeful && pos.cube.value < CUBE_MAX ? pos.cube : null;

    const plays = legalPlays(pos, dice);
    for (const p of plays) describe(p, turn);
    const result = (done, list = plays) => ({
      kind: 'plays', turn, dice, plies, done,
      plays: list.map(p => ({ steps: p.steps, text: p.text, key: p.key, out: p.out, equity: p.equity, cubeless: p.cubeless, plies: p.plies })),
      ...(keys && keys.length ? { keys: [...keys] } : null),
    });
    const sorted = () => plays.slice().sort(byDepthThenEquity);
    if (plays.length === 1 && !plays[0].steps.length) {
      // No legal play (legalPlays gives the one play with no steps): the turn
      // passes, and that position is read to the full depth.
      this.score(plays[0], plies, cube, plies);
      return result(true);
    }

    // eval.c: FindnSaveBestMoves
    // Score the plays at each lower ply that has a filter, keep the ones the
    // filter lets through, and read only those at the next depth. The others
    // stay as they were scored.
    const filters = FILTERS[plies > 0 && plies <= FILTERS.length ? plies - 1 : FILTERS.length - 1];
    let count = plays.length;       // the plays still in the running: the first `count`
    let reached = 0;                // the deepest ply the plays in the running were read at (gnubg's nMaxPly)
    for (let ply = 0; ply <= plies; ply++) {
      if (ply < plies) {
        const f = ply < filters.length ? filters[ply] : NO_FILTER;
        if (f.accept < 0) continue;
      }
      for (let i = 0; i < count; i++) {
        // out of time: what has been read so far is the answer
        if (ply > 0 && Date.now() - started >= maxTime) return result(true, sorted());
        this.score(plays[i], ply, cube, plies);
        if (ply > 0) yield result(false, sorted());
      }
      plays.sort(byScore);
      reached = ply;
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

    // eval.c: FindnSaveBestMoves, "Make sure that keyMove and top move are both evaluated at the deepest ply"
    // A key play the filters left behind is read as deep as the plays that
    // went through. Where the filters stopped early (one candidate, so nothing
    // was read past `reached`) and the key play is further than gnubg's
    // threshold from the best, it is an error to be measured: the best play
    // and the key play are both read to the full depth. The final ordering
    // then puts them where they belong. Not cut short by maxTime: it is one
    // play, and the reason for the read.
    if (keys && keys.length) {
      const best = plays[0], bestWas = best.equity;
      for (const key of keys) {
        const p = plays.find(q => q.key === key);
        if (!p) continue;
        if (p.plies < reached) this.score(p, reached, cube, plies);
        if (reached < plies && p !== best && Math.abs(p.equity - bestWas) > KEY_THRESHOLD) {
          if (best.plies < plies) this.score(best, plies, cube, plies);
          this.score(p, plies, cube, plies);
        }
      }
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
