// The stand-in engine, for when the nets or the bearoff table could not be
// loaded: it knows the rules and counts pips, nothing more. It answers the
// same jobs as the Engine (engine.js) with results of the same shape, marked
// `fallback: true`, so the game stays playable and the page need not care
// which engine answered.
import { Position, opp, legalPlays, formatPlay } from '../board.js';
import { classify } from './classify.js';
import { efficiency, cubeDecision, cubeVerdict } from './cube.js';
import { ROLLS } from '../dice.js';

const CUBE_MAX = 64;            // as in engine.js: no double beyond it

function positionOf(job) {
  const pos = new Position();
  pos.pts[1].set(job.pts1); pos.pts[2].set(job.pts2);
  pos.turn = job.turn;
  if (job.cube) pos.cube = { ...job.cube };
  return pos;
}

// The five outputs, guessed from how far `side` is ahead in the race: the
// chance to win, and no gammons.
function outputs(pos, side) {
  const mine = pos.pips(side), lead = pos.pips(opp(side)) - mine;
  return [mine ? 1 / (1 + Math.exp(-lead / 12)) : 1, 0, 0, 0, 0];
}

// What a play is worth to the side that made it: the lead in pips after it,
// less something for each checker left alone on a point, plus something for
// each checker hit.
function score(play, turn) {
  const pos = play.pos, mine = pos.pts[turn];
  let blots = 0;
  for (let i = 0; i < 24; i++) if (mine[i] === 1) blots++;
  const hits = play.steps.filter(s => s.hit).length;
  play.won = pos.off(turn) === 15;
  play.equity = (pos.pips(opp(turn)) - pos.pips(turn)) / 100 - 0.1 * blots + 0.15 * hits;
  // nothing is worth more than winning now
  if (play.won) play.equity = Math.max(play.equity, 1);
}

const byScore = (a, b) => b.won - a.won || b.equity - a.equity;

export class PipEngine {
  // The roll's plays, best first by the count above.
  ranked(pos, dice) {
    const plays = legalPlays(pos, dice);
    for (const p of plays) score(p, pos.turn);
    return plays.sort(byScore);
  }

  // The position before the roll, as Engine.preroll gives it.
  preroll(pos, cubeful) {
    const turn = pos.turn, me = pos.pts[turn], them = pos.pts[opp(turn)];
    const out = outputs(pos, turn), cubeless = 2 * out[0] - 1;
    let cube = null;
    if (cubeful) {
      const owner = !pos.cube.owner ? 'centre' : pos.cube.owner === turn ? 'mine' : 'theirs';
      // a cube that cannot be turned again is dead
      cube = pos.cube.value < CUBE_MAX ? cubeDecision(out, efficiency(me, them, classify(me, them), 0), owner) : cubeVerdict(cubeless, 2 * cubeless, out);
      cube.mayDouble = pos.cube.value < CUBE_MAX && owner !== 'theirs';
      if (!cube.mayDouble) { cube.double = 'no'; cube.best = cube.nd; }
    }
    const rolls = ROLLS.map(({ d1, d2, weight }) => ({ d1, d2, weight, equity: this.ranked(pos, [d1, d2])[0].equity }));
    const mean = rolls.reduce((a, r) => a + r.weight * r.equity, 0) / 36;
    const spread = Math.sqrt(rolls.reduce((a, r) => a + r.weight * (r.equity - mean) ** 2, 0) / 36);
    return { kind: 'preroll', turn, plies: 0, out, cubeless, equity: cube ? cube.nd : cubeless, rolls, spread, cube, done: true, fallback: true };
  }

  // A generator, as Engine.analyze is, though it has its answer at once and
  // never yields. opts.plies is ignored: there is nothing to look ahead with.
  *analyze(job, opts = {}) {
    const pos = positionOf(job), turn = pos.turn, dice = job.dice;
    if (!dice) return this.preroll(pos, !!opts.cubeful);
    const plays = this.ranked(pos, dice).map(p => ({
      steps: p.steps, text: formatPlay(p.steps), key: p.pos.key(), out: outputs(p.pos, turn), equity: p.equity, cubeless: p.equity, plies: 0,
    }));
    return { kind: 'plays', turn, dice, plies: 0, done: true, fallback: true, plays };
  }
}
