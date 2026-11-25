// Why one play beats another, as facts the coach can put into words
// (wording.js): what the position after the played play has or lacks against
// the position after the best one. And facts about a cube decision. Pure
// functions, no DOM, testable in node. Points are indexes in the mover's own
// numbering (0 is its 1-point). The coach says less, and only what holds:
// playFacts lists the differences, holds() keeps the ones big enough to say.
import { BAR, opp, applySteps } from './board.js';
import { madePoints, shots, longestPrime, contact, pipLead } from './concepts.js';

// The numbers the coach's reasons turn on, in one place so they can be tuned.
const EPS = 1e-9;
const GAMMON_MIN = 0.04;   // the least difference in gammon chance worth a word
const SHOTS_MIN = 4;       // ... in rolls that hit
const PIPS_MIN = 4;        // ... in pips ahead or behind in a race
export const PRIME_MIN = 4;       // the shortest run of points called a prime
const GAMMONS_MANY = 0.25; // a cube position with this many gammons in it has "many"
const VOLATILE = 0.3;      // spread of equity over the next roll from which a position "swings" (about one position in nine in self-play)

// What kind of point a made point is, for the mover.
const pointName = i => i < 6 ? 'home' : i === 6 ? 'bar' : i >= 18 ? 'anchor' : 'outer';

// Of several points, the one named (the one worth most): the 5-point, the 4-point, the bar-point,
// the 6-point, the 20- and 21-point anchors, the 3-point, then the lowest.
const WORTH = [4, 3, 6, 5, 19, 20, 2];
const rank = i => WORTH.includes(i) ? WORTH.indexOf(i) : WORTH.length + i;
const first = list => list.slice().sort((a, b) => rank(a) - rank(b))[0];

// Whether the other side has a checker that still has to pass the mover's
// point `from` (or a run of points starting there): one on a lower point of
// the mover's, or on the bar. A point with nothing behind it blocks nothing.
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
// (gammon and backgammon: once for wins, once for losses):
//   hit     { which: 'missed' | 'made', point, pips, count, playedHits }  blots one play hits and the other doesn't:
//           how many, the highest point, the pips they are sent back in all, and how many blots the played play hit
//   shots   { played, best, blots }  rolls of 36 that hit a blot after each play; blots the played play leaves to be hit
//   point   { which: 'missed' | 'broken' | 'made', point, name }  a point only one play ends with, when a checker of
//           the other side is still behind it
//   prime   { played, best, before }  longest runs of made points, when the best play's is longer and holds a checker back
//   race    { lead }  the mover's lead in pips after its play, when contact is over after both plays
//   gammon  { played, best, side: 'win' | 'lose' }  gammon chances that differ by 0.04 or more against the played play
//   backgammon  the same for backgammons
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
  const hit = (which, list) => ({ kind: 'hit', which, point: Math.max(...list), pips: list.reduce((n, i) => n + i + 1, 0), count: list.length, playedHits: ha.length });
  if (missed.length) facts.push(hit('missed', missed));
  else if (made.length) facts.push(hit('made', made));

  // Blots left, and the rolls that hit them.
  const sa = shots(a, mover), sb = shots(b, mover);
  if (sa.rolls !== sb.rolls) facts.push({ kind: 'shots', played: sa.rolls, best: sb.rolls, blots: sa.blots.filter(x => x.rolls).length });

  // Points and primes block the other side, so they are a reason only while
  // a checker of the other side is still behind them, in the position that
  // has the point.
  const was = new Set(madePoints(before, mover)), ma = new Set(madePoints(a, mover)), mb = new Set(madePoints(b, mover));
  const miss = [...mb].filter(i => !was.has(i) && !ma.has(i) && behind(b, mover, i));
  const broke = [...was].filter(i => mb.has(i) && !ma.has(i) && behind(b, mover, i));
  const make = [...ma].filter(i => !was.has(i) && !mb.has(i) && behind(a, mover, i));
  // One point is named: of those missed or broken the one worth most, and a
  // point only the played play made when there is none of those.
  const lost = [...miss, ...broke], i = lost.length ? first(lost) : make.length ? first(make) : -1;
  if (i >= 0) facts.push({ kind: 'point', which: miss.includes(i) ? 'missed' : broke.includes(i) ? 'broken' : 'made', point: i, name: pointName(i) });

  const la = longestPrime(a, mover), lb = longestPrime(b, mover);
  if (lb.length > la.length && behind(b, mover, lb.from)) facts.push({ kind: 'prime', played: la.length, best: lb.length, before: longestPrime(before, mover).length });

  if (!contact(a) && !contact(b)) facts.push({ kind: 'race', lead: pipLead(a, mover) });

  // Gammons, then backgammons, won less often or lost more often by the
  // played play. out: [win, win gammon, win backgammon, lose gammon, lose backgammon].
  if (reads && reads.played && reads.best) {
    const pa = reads.played.out, pb = reads.best.out;
    for (const [kind, won, lost] of [['gammon', 1, 3], ['backgammon', 2, 4]]) {
      if (pb[won] - pa[won] >= GAMMON_MIN - EPS) facts.push({ kind, played: pa[won], best: pb[won], side: 'win' });
      if (pa[lost] - pb[lost] >= GAMMON_MIN - EPS) facts.push({ kind, played: pa[lost], best: pb[lost], side: 'lose' });
    }
  }

  // Bearing off: 'off' when the best play takes more checkers off, 'safe'
  // when it takes fewer. wasted: the pips the played play leaves to go beyond
  // what the best play leaves.
  const offA = a.off(mover) - before.off(mover), offB = b.off(mover) - before.off(mover);
  if (offA !== offB) facts.push({ kind: 'bearoff', which: offB > offA ? 'off' : 'safe', played: offA, best: offB, wasted: a.pips(mover) - b.pips(mover) });
  return facts;
}

// What a play did that is worth saying when it was a good one, from the
// position before and the position after it alone (nothing about the best
// play: this is for plays graded Best or Good). before: the position with
// `mover` to move; played: { steps, pos? }; others: [{ steps, pos? }], the
// roll's other legal plays (may be empty). In this order, each at most once:
//   hit   { count, point, pips }  blots it hit: how many, the highest point, the pips they are sent back in all
//   point { point, name }  a point made that was not made before, with a checker of the other side still behind it
//   prime { length, before }  a run of made points, PRIME_MIN or longer, longer than before and with a checker behind it
//   safe  {}  no checker left to be hit, where contact stays on and some other play would have left one (when the
//         contact ends it is the race that is said, not this)
//   race  { lead }  the last contact is over after the play; the mover's lead in pips
//   off   { count }  checkers borne off
export function playDid({ before, played, mover, others = [] }) {
  const after = p => p.pos || applySteps(before, p.steps), a = after(played), facts = [];

  const hits = played.steps.filter(s => s.hit).map(s => s.to);
  if (hits.length) facts.push({ kind: 'hit', count: hits.length, point: Math.max(...hits), pips: hits.reduce((n, i) => n + i + 1, 0) });

  const was = new Set(madePoints(before, mover));
  const made = madePoints(a, mover).filter(i => !was.has(i) && behind(a, mover, i));
  if (made.length) { const i = first(made); facts.push({ kind: 'point', point: i, name: pointName(i) }); }

  const la = longestPrime(a, mover), lw = longestPrime(before, mover);
  if (la.length >= PRIME_MIN && la.length > lw.length && behind(a, mover, la.from)) facts.push({ kind: 'prime', length: la.length, before: lw.length });

  // Once the contact is over no checker can be hit, so "safe" would only repeat the race.
  if (contact(before)) {
    if (!contact(a)) facts.push({ kind: 'race', lead: pipLead(a, mover) });
    else if (shots(a, mover).rolls === 0 && others.some(o => shots(after(o), mover).rolls > 0)) facts.push({ kind: 'safe' });
  }

  const off = a.off(mover) - before.off(mover);
  if (off > 0) facts.push({ kind: 'off', count: off });
  return facts;
}

const FLAGGED = ['inaccuracy', 'mistake', 'blunder'];

// holds(facts, shown) -> the facts that may be said about a graded play.
// shown is the grade as the player is shown it, levelGrade(grade, level) from
// wording.js ({ key, flagged }): no fault reasons unless the headline is
// flagged as a fault, so a beginner told "Good move" for an inaccuracy is
// given none. (A grade key or a gradePlay result is taken as shown unchanged:
// an inaccuracy or worse is a fault.) Each fact is kept only when its numbers
// differ enough, in the direction that counts against the played play. A hit or a point the played play made and the best one didn't
// is never a reason: the played play was the worse one in spite of it. A
// missed hit is a reason whatever the pips, but only when the played play hit
// nothing: "you could have hit" is not said to someone who did hit. The race is where things stand,
// not a reason: it is kept only beside exactly one other fact that holds.
export function holds(facts, shown) {
  const fault = shown && typeof shown.flagged === 'boolean' ? shown.flagged : FLAGGED.includes(typeof shown === 'string' ? shown : shown && shown.grade);
  if (!fault) return [];
  const kept = facts.filter(f => {
    switch (f.kind) {
      case 'hit': return f.which === 'missed' && !f.playedHits;
      case 'shots': return f.played - f.best >= SHOTS_MIN;
      case 'point': return f.which !== 'made';
      case 'prime': return f.best - f.played >= 1 && f.best >= PRIME_MIN;
      case 'race': return Math.abs(f.lead) >= PIPS_MIN;
      case 'gammon': case 'backgammon': return (f.side === 'win' ? f.best - f.played : f.played - f.best) >= GAMMON_MIN - EPS;
      case 'bearoff': return true;
      default: return false;
    }
  });
  const reasons = kept.filter(f => f.kind !== 'race');
  return reasons.length === 1 ? kept : reasons;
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
