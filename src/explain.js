// Why one play beats another, as facts the coach can put into words
// (wording.js): what the position after the played play has or lacks against
// the position after the best one. And facts about a cube decision. Pure
// functions, no DOM, testable in node. Points are indexes in the mover's own
// numbering (0 is its 1-point). The coach says less, and only what holds:
// playFacts lists the differences, holds() keeps the ones big enough to say.
import { BAR, opp, applySteps } from './board.js';
import { madePoints, shots, longestPrime, contact, pipLead } from './concepts.js';

const EPS = 1e-9;
const GAMMON_MIN = 0.04;   // the least difference in gammon chance worth a word
const SHOTS_MIN = 4;       // ... in rolls that hit
const PIPS_MIN = 4;        // ... in pips sent back by a hit, or ahead or behind in a race
const PRIME_MIN = 4;       // the shortest run of points called a prime
const GAMMONS_MANY = 0.25; // a cube position with this many gammons in it has "many"
const VOLATILE = 0.3;      // spread of equity over the next roll from which a position "swings"

// What kind of point a made point is, for the mover.
const pointName = i => i < 6 ? 'home' : i === 6 ? 'bar' : i >= 18 ? 'anchor' : 'outer';

// Of several points, the one named: the 5-point, the 4-point, the bar-point,
// the 6-point, the 20- and 21-point anchors, the 3-point, then the lowest.
const WORTH = [4, 3, 6, 5, 19, 20, 2];
const rank = i => WORTH.includes(i) ? WORTH.indexOf(i) : WORTH.length + i;
const first = list => list.slice().sort((a, b) => rank(a) - rank(b))[0];

// Whether the other side has a checker that still has to pass the mover's
// run of points starting at `from`: one on a lower point of the mover's, or on the bar.
function behind(pos, mover, from) {
  const them = pos.pts[opp(mover)];
  for (let j = 24 - from; j <= BAR; j++) if (them[j]) return true;
  return false;
}

// Facts about the played play against the best one, both from position
// `before` with `mover` to move. played, best: { steps, pos } as legalPlays
// gives them (pos may be left out). reads: { played, best }, the engine's
// entries for the two plays, whose `out` is for the mover after the play;
// without them there is no gammon fact. In this order, each at most once
// (gammon: once for wins, once for losses):
//   hit     { which: 'missed' | 'made', point, pips }  a blot one play hits and the other doesn't; pips it is sent back
//   shots   { played, best, blots }  rolls of 36 that hit a blot after each play; blots the played play leaves to be hit
//   point   { which: 'missed' | 'broken' | 'made', point, name }
//   prime   { played, best, before }  longest runs of made points, when the best play's is longer and holds a checker back
//   race    { lead }  the mover's lead in pips after its play, when contact is over after both plays
//   gammon  { played, best, side: 'win' | 'lose' }  gammon chances that differ by 0.04 or more against the played play
//   bearoff { which: 'off' | 'safe', played, best, wasted }  checkers each play bears off, when they differ
export function playFacts({ before, played, best, mover, reads }) {
  const after = p => p.pos || applySteps(before, p.steps);
  const a = after(played), b = after(best), facts = [];
  if ([1, 2].every(s => a.pts[s].every((n, i) => n === b.pts[s][i]))) return facts;

  // A hit: the best play's first, since that is the one that explains a grade.
  const hitsOf = p => p.steps.filter(s => s.hit).map(s => s.to);
  const ha = hitsOf(played), hb = hitsOf(best);
  const missed = hb.filter(i => !ha.includes(i)), made = ha.filter(i => !hb.includes(i));
  // A checker hit on the mover's point i + 1 had 24 - i pips to go and has 25 from the bar.
  if (missed.length) { const i = Math.max(...missed); facts.push({ kind: 'hit', which: 'missed', point: i, pips: i + 1 }); }
  else if (made.length) { const i = Math.max(...made); facts.push({ kind: 'hit', which: 'made', point: i, pips: i + 1 }); }

  // Blots left, and the rolls that hit them.
  const sa = shots(a, mover), sb = shots(b, mover);
  if (sa.rolls !== sb.rolls) facts.push({ kind: 'shots', played: sa.rolls, best: sb.rolls, blots: sa.blots.filter(x => x.rolls).length });

  // Points and primes block the other side, so they are a reason only while
  // some checker still has another to pass.
  if (contact(a) || contact(b)) {
    const was = new Set(madePoints(before, mover)), ma = new Set(madePoints(a, mover)), mb = new Set(madePoints(b, mover));
    const miss = [...mb].filter(i => !was.has(i) && !ma.has(i));
    const broke = [...was].filter(i => mb.has(i) && !ma.has(i));
    const make = [...ma].filter(i => !was.has(i) && !mb.has(i));
    const which = miss.length ? 'missed' : broke.length ? 'broken' : make.length ? 'made' : null;
    if (which) { const i = first(which === 'missed' ? miss : which === 'broken' ? broke : make); facts.push({ kind: 'point', which, point: i, name: pointName(i) }); }

    const la = longestPrime(a, mover), lb = longestPrime(b, mover);
    if (lb.length > la.length && behind(b, mover, lb.from)) facts.push({ kind: 'prime', played: la.length, best: lb.length, before: longestPrime(before, mover).length });
  }

  if (!contact(a) && !contact(b)) facts.push({ kind: 'race', lead: pipLead(a, mover) });

  // Gammons won less often, or lost more often, by the played play.
  if (reads && reads.played && reads.best) {
    const pa = reads.played.out, pb = reads.best.out;
    if (pb[1] - pa[1] >= GAMMON_MIN - EPS) facts.push({ kind: 'gammon', played: pa[1], best: pb[1], side: 'win' });
    if (pa[3] - pb[3] >= GAMMON_MIN - EPS) facts.push({ kind: 'gammon', played: pa[3], best: pb[3], side: 'lose' });
  }

  // Bearing off: 'off' when the best play takes more checkers off, 'safe'
  // when it takes fewer. wasted: the pips the played play leaves to go beyond
  // what the best play leaves.
  const offA = a.off(mover) - before.off(mover), offB = b.off(mover) - before.off(mover);
  if (offA !== offB) facts.push({ kind: 'bearoff', which: offB > offA ? 'off' : 'safe', played: offA, best: offB, wasted: a.pips(mover) - b.pips(mover) });
  return facts;
}

const FLAGGED = ['inaccuracy', 'mistake', 'blunder'];

// The facts that may be said about a graded play: none unless the grade (a
// key, or what gradePlay returns) is an inaccuracy or worse, and each only
// when its numbers differ enough, in the direction that counts against the
// played play. A hit or a point the played play made and the best one didn't
// is never a reason: the played play was the worse one in spite of it.
export function holds(facts, grade) {
  const key = typeof grade === 'string' ? grade : grade && grade.grade;
  if (!FLAGGED.includes(key)) return [];
  return facts.filter(f => {
    switch (f.kind) {
      case 'hit': return f.which === 'missed' && f.pips >= PIPS_MIN;
      case 'shots': return f.played - f.best >= SHOTS_MIN;
      case 'point': return f.which !== 'made';
      case 'prime': return f.best - f.played >= 1 && f.best >= PRIME_MIN;
      case 'race': return Math.abs(f.lead) >= PIPS_MIN;
      case 'gammon': return Math.abs(f.best - f.played) >= GAMMON_MIN - EPS;
      case 'bearoff': return true;
      default: return false;
    }
  });
}

// Facts about a cube decision. cube: the engine's decision { nd, dt, dp,
// double, ... } for the side on roll; out: that side's five outputs; spread:
// how far the next roll's equities are spread; action: 'roll' | 'double' by
// the side on roll, 'take' | 'pass' by the other. The win chance is that of
// the side deciding, and the gammons are the ones it wins ('win') or would
// lose ('lose'): always the gammons of the side on roll.
export function cubeFacts(cube, out, spread, action) {
  const answering = action === 'take' || action === 'pass';
  const facts = [{ kind: 'winchance', value: answering ? 1 - out[0] : out[0] }];
  if (out[1] >= GAMMONS_MANY - EPS) facts.push({ kind: 'gammons', value: out[1], side: answering ? 'lose' : 'win' });
  if (spread >= VOLATILE - EPS) facts.push({ kind: 'volatile', value: spread });
  if (cube && cube.double === 'toogood') facts.push({ kind: 'toogood' });
  return facts;
}
