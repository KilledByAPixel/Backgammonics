// The doubling cube in money play: GNU Backgammon's cube maths, ported from
// eval.c (GPL-3.0). Jacoby rule off, no beavers. A cubeless evaluation (the
// five outputs) becomes a cubeful equity by Rick Janowski's formula: a mix of
// the equity with a dead cube and with a fully live one, weighted by the cube
// efficiency x. Equities are for the side to move, normalised to a cube of 1.
// gnubg works in floats, and so does this: f() rounds as its arithmetic does.
import { CLASS } from './classify.js';

const f = Math.fround;
const WIN = 0, WINGAMMON = 1, WINBACKGAMMON = 2, LOSEGAMMON = 3, LOSEBACKGAMMON = 4;

// eval.c: rOSCubeX, rRaceFactorX, rRaceCoefficientX, rRaceMax, rRaceMin, rCrashedX, rContactX
// Each pair is [for a read of two plies or more, for a shallower one].
const OS_X = f(0.6);
const RACE_FACTOR = [f(0.00125), f(0.0025)], RACE_COEFFICIENT = [f(0.55), f(0.6)];
const RACE_MAX = [f(0.7), f(0.8)], RACE_MIN = [f(0.6), f(0.6)];
const CRASHED_X = [f(0.68), f(0.76)], CONTACT_X = [f(0.68), f(0.76)];

// eval.c: EvalEfficiency
// The cube efficiency of a position: how much of a live cube's value there
// is in it. `plies` is the depth of the read the result is for: gnubg has one
// set of figures for 2-ply and deeper, another for 0- and 1-ply.
export function efficiency(me, them, cls, plies = 0) {
  const i = plies >= 2 ? 0 : 1;
  switch (cls) {
    case CLASS.OVER: return 0;              // dead cube
    case CLASS.BEAROFF: return OS_X;
    case CLASS.RACE: {
      // the longer the race of the side to move, the more the cube is worth
      let pips = 0;
      for (let k = 0; k < 25; k++) pips += me[k] * (k + 1);
      const x = f(f(pips * RACE_FACTOR[i]) + RACE_COEFFICIENT[i]);
      return x > RACE_MAX[i] ? RACE_MAX[i] : x < RACE_MIN[i] ? RACE_MIN[i] : x;
    }
    case CLASS.CRASHED: return CRASHED_X[i];
    default: return CONTACT_X[i];
  }
}

// eval.c: Utility (money play: every gammon price is 1 without the Jacoby rule)
function utility(out) {
  return f(f(f(f(out[WIN] * 2) - 1) + f(out[WINGAMMON] - out[LOSEGAMMON])) + f(out[WINBACKGAMMON] - out[LOSEBACKGAMMON]));
}

// eval.c: MoneyLive
// The equity with a fully live cube: straight lines between the points where
// the cube is turned or given up. W and L are the average size of a win and of
// a loss, p the chance to win.
function moneyLive(W, L, p, owner) {
  const span = f(f(W + L) + 0.5);
  if (owner === 'centre') {
    const TP = f(f(L - 0.5) / span);        // their take point
    const CP = f(f(L + 1) / span);          // my cash point
    // between (0, -L) and (TP, -1)
    if (p < TP) return f(-L + f(f(f(-1 + L) * p) / TP));
    // between (TP, -1) and (CP, +1)
    if (p < CP) return f(-1 + f(f(2 * f(p - TP)) / f(CP - TP)));
    // between (CP, +1) and (1, +W)
    return f(1 + f(f(f(W - 1) * f(p - CP)) / f(1 - CP)));
  }
  if (owner === 'mine') {
    const CP = f(f(L + 1) / span);
    // between (0, -L) and (CP, +1)
    if (p < CP) return f(-L + f(f(f(1 + L) * p) / CP));
    // between (CP, +1) and (1, +W)
    return f(1 + f(f(f(W - 1) * f(p - CP)) / f(1 - CP)));
  }
  // the cube is theirs
  const TP = f(f(L - 0.5) / span);
  // between (0, -L) and (TP, -1)
  if (p < TP) return f(-L + f(f(f(-1 + L) * p) / TP));
  // between (TP, -1) and (1, +W)
  return f(-1 + f(f(f(W + 1) * f(p - TP)) / f(1 - TP)));
}

// eval.c: Cl2CfMoney
// The money cubeful equity of the side to move, cube of 1. `out` is its five
// cubeless outputs, `x` the cube efficiency, `owner` who has the cube:
// 'centre', 'mine' or 'theirs'.
export function cubefulMoney(out, x, owner) {
  const epsilon = f(0.0000001), omepsilon = f(0.9999999);
  const p = f(out[WIN]);
  // a certain win or loss: basically a dead cube
  if (!(p > epsilon) || !(p < omepsilon)) return utility(out);
  // the average win and loss
  const W = f(1 + f(f(out[WINGAMMON] + out[WINBACKGAMMON]) / p));
  const L = f(1 + f(f(out[LOSEGAMMON] + out[LOSEBACKGAMMON]) / f(1 - p)));
  const dead = utility(out), live = moneyLive(W, L, p, owner);
  x = f(x);
  return f(f(dead * f(1 - x)) + f(live * x));
}

// eval.c: GetECF3 (money play)
// The equity of a side to move that may double, with both sides doing the
// right thing: nd if it does not double, dt (in units of the cube as it
// stands) if it does and is taken, 1 if it does and is passed.
export function withDouble(nd, dt) {
  if (dt >= nd && 1 >= nd) return dt >= 1 ? 1 : dt;
  return nd;
}

// eval.c: FindBestCubeDecision (with GetDPEq for the pass: 1 in money play)
// The decision of a side to move that may double. nd: its equity if it does
// not; dt: if it doubles and the double is taken (in units of the cube as it
// stands); dp: if the double is passed. `out` is its five cubeless outputs.
// `double` is what it should do: 'take' and 'pass' are doubles, named for the
// right answer; 'toogood' is to play on for a gammon rather than cash; 'no' is
// not to double. `take` is the other side's right answer to a double, `best`
// the equity with both playing right.
export function cubeVerdict(nd, dt, out) {
  const dp = 1;
  const winGammon = out[WINGAMMON] > 0, winAny = out[WIN] > 0;
  let best = nd, double;
  if (dt >= nd && dp >= nd) {
    // we have a double
    if (dp > dt) {
      // DP > DT >= ND: double, take; no double if we are sure to lose
      best = dt;
      double = winAny ? 'take' : 'no';
    } else {
      // DT >= DP >= ND: double, pass
      best = dp;
      double = 'pass';
    }
  } else if (nd > dt) {
    // ND > DT > DP: too good, pass. ND > DP > DT: too good, take. DP > ND > DT: no double.
    // Don't play on for a gammon if none is possible.
    if (dt > dp) double = winGammon ? 'toogood' : 'pass';
    else double = nd > dp && winGammon ? 'toogood' : 'no';
  } else {
    // DT >= ND > DP: too good, pass
    double = winGammon ? 'toogood' : 'pass';
  }
  return { nd, dt, dp, best, double, take: dp > dt };
}

// eval.c: FindCubeDecision over GeneralCubeDecisionE at 0-ply
// The decision from an evaluation alone: no double is the cubeful equity with
// the cube where it is, double/take twice the equity with the cube turned and
// in the other side's hands.
export function cubeDecision(out, x, owner) {
  return cubeVerdict(cubefulMoney(out, x, owner), f(2 * cubefulMoney(out, x, 'theirs')), out);
}
