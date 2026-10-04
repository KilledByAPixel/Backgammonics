// Teaching logic that sits on top of the engine's reads: grades in equity lost,
// luck, hints, the stake line and key moments. Pure functions, no DOM, testable
// in node. Equities are for the side to move at a cube of 1.
import { cubeFacts } from './explain.js';

// `ink`: the text colour on a grade's colour, whichever of dark or white
// reads at 4.5:1 or better (white on the yellow was about 2:1).
const DARK = '#1d1d1d';
export const GRADES = {
  best: { label: 'Best move', color: '#2f9e61', ink: DARK },
  good: { label: 'Good', color: '#4f9fd6', ink: DARK },
  inaccuracy: { label: 'Inaccuracy', color: '#d9b43a', ink: DARK },
  mistake: { label: 'Mistake', color: '#e07b2c', ink: DARK },
  blunder: { label: 'Blunder', color: '#d2413a', ink: '#ffffff' },
};

const EPS = 1e-9;
const other = side => 3 - side;

// Equity lost for each grade. Giving up 10 points of winning chance or more
// is never less than a mistake.
export function classify(loss, wrLoss) {
  let grade = loss <= EPS ? 'best' : loss <= 0.02 + EPS ? 'good' : loss <= 0.05 + EPS ? 'inaccuracy' : loss <= 0.10 + EPS ? 'mistake' : 'blunder';
  if (wrLoss >= 0.10 - EPS && (grade === 'good' || grade === 'inaccuracy')) grade = 'mistake';
  return grade;
}

// Adds whole-board views to an engine read: side 1's chance of winning and,
// per play, the mover's chance of winning after it. A play's `out` is the five
// outputs for the mover after the play, so its win chance is out[0].
export function annotate(an) {
  if (!an) return an;
  if (an.kind === 'plays') {
    for (const p of an.plays) p.win = p.out[0];
    if (an.plays.length) an.side1Win = an.turn === 1 ? an.plays[0].win : 1 - an.plays[0].win;
  } else if (an.out) an.side1Win = an.turn === 1 ? an.out[0] : 1 - an.out[0];
  return an;
}

// Whether the read `before` (the plays result for a roll) must be made again
// with `key` among its key plays before the play with that key can be graded:
// the engine's filters left the play at a lower ply than the read was asked
// for, and the read was not asked to carry it (engine.js opts.keys). A play
// set beside a best play that was read deeper is not measured by the same
// yardstick: the difference can be several grades either way. Never for the
// first play of the list (it is the best of its read, whatever its ply), for
// a read at 0-ply, or for a read that was asked for the play: that one is
// final, also when it ran out of time before reaching it.
export function needsKey(before, key) {
  if (!before || before.kind !== 'plays' || before.fallback || !before.plays || before.plays.length < 2) return false;
  const played = before.plays.find(p => p.key === key);
  if (!played || played === before.plays[0]) return false;
  return (played.plies ?? 0) < (before.plies ?? 0) && !(before.keys && before.keys.includes(key));
}

// Grades the play with position key `key` against the best play of `before`
// (the plays result for the roll). Null when the key isn't in the list, when
// the roll had one play or none, or when the numbers came from the fallback
// engine.
// The contract: a play is graded only from a read that has it as deep as the
// best play. Null too, then, while needsKey(before, key) holds: the caller
// reads the roll again with the play as a key play and grades from that read.
// From a read that was asked for the play and still has it at a lower ply than
// the best (the engine ran out of time), the grade is made from what there is
// and marked `shallow: true`.
// -> { grade, loss, wrLoss, mover, best, played, alternatives, plies, shallow, forced }:
// best and played with the ply each was read at; plies is the depth asked for.
export function gradePlay(before, key) {
  if (!before || before.kind !== 'plays' || before.fallback || !before.plays || before.plays.length < 2) return null;
  const best = before.plays[0], played = before.plays.find(p => p.key === key);
  if (!played || needsKey(before, key)) return null;
  const win = p => p.win ?? p.out[0];
  const loss = Math.max(0, best.equity - played.equity);
  const wrLoss = Math.max(0, win(best) - win(played));
  const brief = p => ({ steps: p.steps, text: p.text, equity: p.equity, plies: p.plies ?? 0 });
  return {
    grade: classify(loss, wrLoss), loss, wrLoss, mover: before.turn,
    best: brief(best), played: brief(played),
    alternatives: before.plays.filter(p => p !== played && (p.plies ?? 0) === (best.plies ?? 0) && p.equity >= best.equity - 0.12).slice(0, 3),
    plies: before.plies, shallow: (played.plies ?? 0) < (best.plies ?? 0), forced: false,
  };
}

// Grades a cube decision. preroll: the cubeful read of the position in which
// the side on roll decides whether to double (for 'take' and 'pass': the read
// before the double, seen from the doubler). action: 'roll' (not doubling)
// or 'double' by the side on roll, 'take' or 'pass' by the other side.
// The engine's three equities are the doubler's, in units of the cube as it
// stands before the double (engine/cube.js cubeVerdict): nd without a double,
// dt doubled and taken (twice the doubler's equity on the turned cube), dp (1)
// doubled and passed. A
// double answered rightly is worth min(dt, dp) to the doubler, so doubling
// when it is wrong (too early, or too good) loses nd - min(dt, dp) and a
// missed double min(dt, dp) - nd; the other side loses dt by taking and dp by
// passing, so a wrong take costs dt - dp and a wrong pass dp - dt. Which
// action is right is the engine's word (cube.double, cube.take): "too good"
// needs a gammon to play for, which the equities alone don't say.
// Null without a usable read (none, the pip-count fallback, no cube, or a
// cube the side on roll may not turn), and for a roll unless a double was
// missed at mistake size or above (loss > 0.05): the coach does not nag.
// wrLoss is 0: a cube action changes the stake, not the chance of winning.
// -> { grade, loss, wrLoss, action, right, cube, facts }: right is the right
// action (the one made, when nothing was lost by it), facts from cubeFacts.
export function gradeCube(preroll, action) {
  const cube = preroll && !preroll.fallback && preroll.out ? preroll.cube : null;
  if (!cube || !cube.mayDouble) return null;
  const { nd, dt, dp } = cube, cash = Math.min(dt, dp);
  let right, loss;
  if (action === 'take' || action === 'pass') {
    right = (cube.take ?? dt < dp) ? 'take' : 'pass';
    loss = action === 'take' ? dt - dp : dp - dt;
  } else {
    right = cube.double === 'take' || cube.double === 'pass' ? 'double' : 'roll';
    loss = action === 'double' ? nd - cash : cash - nd;
  }
  loss = action === right ? 0 : Math.max(0, loss);
  if (action === 'roll' && !(loss > 0.05 + EPS)) return null;
  if (loss <= EPS) right = action;
  return { grade: classify(loss, 0), loss, wrLoss: 0, action, right, cube, facts: cubeFacts(cube, preroll.out, preroll.spread || 0, action) };
}

// Which nodes the coach grades: the player's own, the AI's only when asked,
// both sides in study mode (human === 0). A roll is graded only when the side
// could have doubled (the missed-double case; the page sets couldDouble).
export function gradesNode(node, human, gradeAI) {
  const kind = node.kind;
  if (!(kind === 'play' || kind === 'double' || kind === 'take' || kind === 'pass' || (kind === 'roll' && node.couldDouble))) return false;
  return !human || node.side === human || !!gradeAI;
}

// Luck of a roll: what its best play is worth against the average roll. 0
// without a read of the position before the roll, or with one made by the
// pip-count fallback.
export function luckOf(preroll, dice) {
  if (!preroll || !preroll.rolls || preroll.fallback) return 0;
  const hi = Math.max(dice[0], dice[1]), lo = Math.min(dice[0], dice[1]);
  const roll = preroll.rolls.find(r => r.d1 === hi && r.d2 === lo);
  if (!roll) return 0;
  const mean = preroll.rolls.reduce((a, r) => a + r.weight * r.equity, 0) / 36;
  return roll.equity - mean;
}

export function luckLabel(luck) {
  return luck >= 0.35 ? 'very lucky' : luck >= 0.15 ? 'lucky' : luck <= -0.35 ? 'very unlucky' : luck <= -0.15 ? 'unlucky' : '';
}

// Hints for the board: the plays within 0.12 of the best, coloured by loss.
// Only plays read as deep as the best: one the engine's filters left at a
// lower ply has no loss that can be set beside the others'.
export function hintList(an, max = 5) {
  const plays = (an && an.plays) || [];
  if (!plays.length) return [];
  const top = plays[0];
  return plays.slice(0, max).filter(p => (p.plies ?? 0) === (top.plies ?? 0) && p.equity >= top.equity - 0.12 - EPS).map((p, rank) => {
    const loss = Math.max(0, top.equity - p.equity);
    const win = p.win ?? p.out[0];
    return {
      steps: p.steps, text: p.text, rank,
      color: GRADES[rank === 0 || loss <= EPS ? 'best' : classify(loss, Math.max(0, (top.win ?? top.out[0]) - win))].color,
      label: rank === 0 || loss <= EPS ? 'best' : `−${loss.toFixed(3)}`,
      sub: `${Math.round(win * 100)}%`,
    };
  });
}

// "You +0.42 of 2", "Even": the expected result for the side that is ahead,
// at the cube's value. `who(side)` names a side.
export function stakeLine(an, cube, who) {
  if (Math.abs(an.equity) < 0.005) return 'Even';
  const side = an.equity > 0 ? an.turn : other(an.turn);
  return `${who(side)} +${(Math.abs(an.equity) * cube.value).toFixed(2)} of ${cube.value}`;
}

// A node's grade: a play's (grade), or a cube decision's (cubeGrade: a
// double, a take, a pass, or a roll that missed a double). No node has both.
export const gradeOf = node => node.grade || node.cubeGrade || null;

// The cube's value when a node's decision was made, which turns its loss or
// its luck (both at a cube of 1) into points: the value in the node's own
// position, since a roll, a play, a double and a pass leave the cube as it
// was; for a take the value in the position before it (its parent's), the
// take itself being what turns the cube. 1 for a node without a position.
export function stakeOf(node) {
  const pos = node.kind === 'take' && node.parent ? node.parent.pos : node.pos;
  return pos && pos.cube ? pos.cube.value : 1;
}

// Up to three graded nodes at mistake size or above (the grade's own
// thresholds, at a cube of 1) that cost the most points (the loss times the
// cube when it was made), in game order: plays and cube decisions alike.
// Only the player's own unless human is 0.
export function keyMoments(line, human) {
  const big = line.filter(n => { const g = gradeOf(n); return g && (g.grade === 'mistake' || g.grade === 'blunder') && (!human || n.side === human); });
  const cost = n => gradeOf(n).loss * stakeOf(n);
  const top = new Set(big.slice().sort((a, b) => cost(b) - cost(a)).slice(0, 3));
  return big.filter(n => top.has(n));
}

// Error and luck sums for one side in points (each loss and each roll's luck
// times the cube when it happened, stakeOf), so that skill and luck add up to
// the result, and how many of its decisions were graded.
export function totals(line, side) {
  const t = { errors: 0, luck: 0, decisions: 0 };
  for (const n of line) {
    if (n.side !== side) continue;
    const g = gradeOf(n), stake = stakeOf(n);
    if (g) { t.errors += (g.loss || 0) * stake; t.decisions++; }
    if (n.kind === 'roll') t.luck += (n.luck || 0) * stake;
  }
  return t;
}
