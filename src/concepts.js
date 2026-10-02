// Backgammon ideas the coach and the board overlays talk about: blots and the
// rolls that hit them, made points, primes, contact and the race. Pure
// functions on a Position. Points are indexes in the side's own numbering
// (0 is its 1-point, 23 its 24-point), as in board.js.
import { BAR, opp, legalPlays } from './board.js';
import { ROLLS } from './dice.js';

// Points with a single checker: the ones that can be hit. The bar isn't one.
export function blots(pos, side) {
  const out = [];
  for (let i = 0; i < BAR; i++) if (pos.pts[side][i] === 1) out.push(i);
  return out;
}

// Points held by two checkers or more, which the other side can't land on.
export function madePoints(pos, side) {
  const out = [];
  for (let i = 0; i < BAR; i++) if (pos.pts[side][i] >= 2) out.push(i);
  return out;
}

// Of the 36 rolls, how many give the other side a legal play that hits one of
// `side`'s blots, in all and for each blot. Counted by playing every roll out
// (legalPlays), so blocked points, checkers on the bar and the rule that both
// dice must be played are all taken into account. The other side is put on
// roll whatever pos.turn says.
export function shots(pos, side) {
  const mine = blots(pos, side);
  const per = new Map(mine.map(i => [i, 0]));
  let rolls = 0;
  if (mine.length) {
    const p = pos.clone();
    p.turn = opp(side);
    for (const { d1, d2, weight } of ROLLS) {
      const hit = new Set();
      for (const play of legalPlays(p, [d1, d2])) for (const s of play.steps) if (s.hit) hit.add(23 - s.to);
      if (hit.size) rolls += weight;
      for (const i of hit) per.set(i, per.get(i) + weight);
    }
  }
  return { rolls, blots: mine.map(point => ({ point, rolls: per.get(point) })) };
}

// The longest run of made points next to each other, from its lowest point to
// its highest. Of two equal runs, the one nearer home. No made point: length 0.
export function longestPrime(pos, side) {
  let best = { length: 0, from: -1, to: -1 }, run = 0;
  for (let i = 0; i <= BAR; i++) {
    if (i < BAR && pos.pts[side][i] >= 2) { run++; continue; }
    if (run > best.length) best = { length: run, from: i - run, to: i - 1 };
    run = 0;
  }
  return best;
}

// The side's rearmost checker (the bar counts as 24), or -1 with none left.
function rear(pos, side) {
  for (let i = BAR; i >= 0; i--) if (pos.pts[side][i]) return i;
  return -1;
}

// Whether any checker of one side still has to pass a checker of the other.
// A checker on a side's point a faces one on the other side's point b when
// a > 23 - b; with no contact left the game is a race.
export function contact(pos) {
  const a = rear(pos, 1), b = rear(pos, 2);
  return a >= 0 && b >= 0 && a + b > 23;
}

// How many pips `side` is ahead in the race (negative: behind).
export function pipLead(pos, side) { return pos.pips(opp(side)) - pos.pips(side); }

// Made points in the side's home board (its 1- to 6-points).
export const homeBoardPoints = (pos, side) => madePoints(pos, side).filter(i => i < 6);

// Made points in the other side's home board (the side's 19- to 24-points).
export const anchors = (pos, side) => madePoints(pos, side).filter(i => i >= 18);

// The points the side to move can newly make with this roll: not made now,
// and made after some legal play.
export function makeable(pos, dice) {
  const me = pos.turn, out = new Set();
  for (const play of legalPlays(pos, dice)) {
    for (let i = 0; i < BAR; i++) if (pos.pts[me][i] < 2 && play.pos.pts[me][i] >= 2) out.add(i);
  }
  return [...out].sort((a, b) => a - b);
}
