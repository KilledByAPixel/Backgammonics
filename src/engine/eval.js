// 0-ply evaluation: GNU Backgammon's static evaluation of a position, ported
// from eval.c (GPL-3.0). gnubg holds a position as anBoard[2][25] with
// anBoard[1] the player on roll and evaluates for that player; here `me` is
// anBoard[1] and `them` anBoard[0]. The five outputs are the side to move's
// chances to win, win a gammon, win a backgammon, lose a gammon, lose a
// backgammon (gammons include backgammons, wins include gammons).
import { CLASS, classify } from './classify.js';
import { forward } from './net.js';
import { contactInputs, crashedInputs, raceInputs } from './inputs.js';
import { bearoffIndex, bearoffOutputs } from './bearoff.js';
import { getRaceBGprobs, RBG_NPROBS } from './bearoffgammon.js';

const WIN = 0, WINGAMMON = 1, WINBACKGAMMON = 2, LOSEGAMMON = 3, LOSEBACKGAMMON = 4;

// eval.c: Utility (money play, cube of 1)
export function equity(out) {
  return 2 * out[0] - 1 + out[1] - out[3] + out[2] - out[4];
}

// eval.c: InvertEvaluation
// The same evaluation from the other side's point of view. `into` may be `out`.
export function invert(out, into) {
  const wg = out[WINGAMMON], wbg = out[WINBACKGAMMON];
  into[WIN] = 1 - out[WIN];
  into[WINGAMMON] = out[LOSEGAMMON];
  into[WINBACKGAMMON] = out[LOSEBACKGAMMON];
  into[LOSEGAMMON] = wg;
  into[LOSEBACKGAMMON] = wbg;
  return into;
}

const empty = board => { for (let i = 0; i < 25; i++) if (board[i]) return false; return true; };
const count = board => { let c = 0; for (let i = 0; i < 25; i++) c += board[i]; return c; };
const farAway = board => { for (let i = 18; i < 25; i++) if (board[i]) return true; return false; };

// eval.c: EvalOver
// The game has ended: the result is known exactly.
function evalOver(me, them, out) {
  if (empty(them)) {
    // opponent has no pieces on board; player has lost
    out[WIN] = out[WINGAMMON] = out[WINBACKGAMMON] = 0;
    // a gammon if the player still has all pieces on board, a backgammon if
    // one of them is in the opponent's home board or on the bar
    const gammon = count(me) === 15;
    out[LOSEGAMMON] = gammon ? 1 : 0;
    out[LOSEBACKGAMMON] = gammon && farAway(me) ? 1 : 0;
    return;
  }
  if (empty(me)) {
    // player has no pieces on board; wins
    out[WIN] = 1;
    out[LOSEGAMMON] = out[LOSEBACKGAMMON] = 0;
    const gammon = count(them) === 15;
    out[WINGAMMON] = gammon ? 1 : 0;
    out[WINBACKGAMMON] = gammon && farAway(them) ? 1 : 0;
  }
}

// Scratch for raceBGprob: the loser's checkers in the winner's home board, as a
// home board of their own (gnubg's `dummy`), and an evaluation of it.
const dummy = new Uint8Array(25), dummyOut = new Float32Array(5);

// eval.c: raceBGprob
// The chance that `winner` wins a backgammon: that it is off before the last
// of `loser`'s checkers has left its home board. `onRoll` is set when the
// winner is the side to move. `table` is the bearoff table; without one only
// the opening test can be made, and -1 says the chance is not known.
function raceBGprob(table, winner, loser, onRoll) {
  const side = onRoll ? 1 : 0;
  let totMenHome = 0, totPipsOp = 0, i;

  for (i = 0; i < 6; ++i) totMenHome += winner[i];
  for (i = 22; i >= 18; --i) totPipsOp += loser[i] * (i - 17);

  // too many of the winner's checkers still to come off for the turns the loser needs
  if (!(((totMenHome + 3) >> 2) - side <= Math.trunc((totPipsOp + 2) / 3))) return 0;
  if (!table) return -1;

  dummy.fill(0);
  for (i = 0; i < 6; ++i) dummy[i] = loser[18 + i];

  let p = 0;
  const bgp = getRaceBGprobs(dummy);
  if (bgp) {
    // up to six checkers to bring out: the tables say on which roll the last
    // one leaves, the bearoff table how likely the winner is off by then
    const off = table.off, k = bearoffIndex(winner) * 32;
    let scale = side === 0 ? 36 : 1;
    for (let j = 1 - side; j < RBG_NPROBS; j++) {
      let sum = 0;
      scale *= 36;
      for (i = 1; i <= j + side; ++i) sum += off[k + i];
      p = Math.fround(p + Math.fround(Math.fround(bgp[j] / Math.fround(scale)) * sum));
    }
    p = Math.fround(p / 65535);
  } else {
    // more than six: a bearoff race between the winner and the loser's
    // checkers leaving the winner's home board (gnubg picks its one-sided
    // database here, as a side with more than six checkers is not in the other)
    if (onRoll) bearoffOutputs(table, winner, dummy, dummyOut);
    else bearoffOutputs(table, dummy, winner, dummyOut);
    p = onRoll ? dummyOut[WIN] : Math.fround(1 - dummyOut[WIN]);
  }
  return Math.min(p, 1);
}

// eval.c: EvalRaceBG
// The race net is poor at backgammons, so gnubg works them out instead and
// overrides the net's figure. `me` is on roll.
function evalRaceBG(table, me, them, out) {
  let totMen0 = 0, totMen1 = 0;       // the side not on roll, the side on roll
  for (let i = 23; i >= 0; --i) {
    totMen0 += them[i];
    totMen1 += me[i];
  }
  // a backgammon needs the loser to have borne nothing off and to have a
  // checker in the winner's home board
  const bgPossible = totMen0 === 15 && farAway(them);       // by the side on roll
  const obgPossible = totMen1 === 15 && farAway(me);        // by the side not on roll
  if (!bgPossible && !obgPossible) return;

  const pr = bgPossible ? raceBGprob(table, me, them, true) : raceBGprob(table, them, me, false);
  if (pr < 0) return;                 // no bearoff table: the net's figure stands
  if (bgPossible) {
    out[WINBACKGAMMON] = pr;
    if (pr > 0 && out[WINGAMMON] < out[WINBACKGAMMON]) out[WINGAMMON] = out[WINBACKGAMMON];
  } else {
    out[LOSEBACKGAMMON] = pr;
    if (pr > 0 && out[LOSEGAMMON] < out[LOSEBACKGAMMON]) out[LOSEGAMMON] = out[LOSEBACKGAMMON];
  }
}

// Scratch for sanityCheck, indexed as gnubg's sides: 0 the other side, 1 the side to move.
const ac = new Int32Array(2), anBack = new Int32Array(2), anCross = new Int32Array(2);
const anGammonCross = new Int32Array(2), anMaxTurns = new Int32Array(2);

// eval.c: SanityCheck
// Overrides what the net says where the rules settle it: certain wins and
// gammons in a race, gammons that can no longer happen, and the order
// backgammons <= gammons <= wins. `maxTurns(board)`, when given, is an upper
// bound on the turns a side wholly in its home board needs to bear off
// (gnubg's MaxTurns, read from the one-sided bearoff database).
// maxTurns must be a pure table lookup that never calls back into sanityCheck or evaluate: their scratch buffers are shared.
export function sanityCheck(me, them, out, maxTurns = null) {
  let i, j, nciq;
  for (j = 0; j < 2; j++) {
    const board = j ? me : them;
    anBack[j] = 0;
    for (i = 0, nciq = 0; i < 6; i++)
      if (board[i]) {
        anBack[j] = i;
        nciq += board[i];
      }
    ac[j] = anCross[j] = nciq;
    anGammonCross[j] = 1;

    for (i = 6, nciq = 0; i < 12; i++)
      if (board[i]) {
        anBack[j] = i;
        nciq += board[i];
      }
    ac[j] += nciq;
    anCross[j] += 2 * nciq;
    anGammonCross[j] += nciq;

    for (i = 12, nciq = 0; i < 18; i++)
      if (board[i]) {
        anBack[j] = i;
        nciq += board[i];
      }
    ac[j] += nciq;
    anCross[j] += 3 * nciq;
    anGammonCross[j] += 2 * nciq;

    for (i = 18, nciq = 0; i < 24; i++)
      if (board[i]) {
        anBack[j] = i;
        nciq += board[i];
      }
    ac[j] += nciq;
    anCross[j] += 4 * nciq;
    anGammonCross[j] += 3 * nciq;

    if (board[24]) {
      anBack[j] = 24;
      ac[j] += board[24];
      anCross[j] += 5 * board[24];
      anGammonCross[j] += 4 * board[24];
    }
  }

  const fContact = anBack[0] + anBack[1] >= 24;

  if (!fContact) {
    for (i = 0; i < 2; i++) {
      if (anBack[i] < 6 && maxTurns) anMaxTurns[i] = maxTurns(i ? me : them);
      else anMaxTurns[i] = anCross[i] * 2;
    }
    if (!anMaxTurns[1]) anMaxTurns[1] = 1;
  }

  if (!fContact && anCross[0] > 4 * (anMaxTurns[1] - 1)) out[WIN] = 1;   // certain win

  if (ac[0] < 15) {
    // Opponent has borne off; no gammons or backgammons possible
    out[WINGAMMON] = out[WINBACKGAMMON] = 0;
  } else if (!fContact) {
    if (anCross[1] > 8 * anGammonCross[0]) out[WINGAMMON] = 0;                // gammon impossible
    else if (anGammonCross[0] > 4 * (anMaxTurns[1] - 1)) out[WINGAMMON] = 1;  // certain gammon
    if (anBack[0] < 18) out[WINBACKGAMMON] = 0;                               // backgammon impossible
  }

  if (!fContact && anCross[1] > 4 * anMaxTurns[0]) out[WIN] = 0;         // certain loss

  if (ac[1] < 15) {
    // Player has borne off; no gammon or backgammon losses possible
    out[LOSEGAMMON] = out[LOSEBACKGAMMON] = 0;
  } else if (!fContact) {
    if (anCross[0] > 8 * anGammonCross[1] - 4) out[LOSEGAMMON] = 0;           // gammon loss impossible
    else if (anGammonCross[1] > 4 * anMaxTurns[0]) out[LOSEGAMMON] = 1;       // certain gammon loss
    if (anBack[1] < 18) out[LOSEBACKGAMMON] = 0;                              // backgammon impossible
  }

  // gammons must be less than wins
  if (out[WINGAMMON] > out[WIN]) out[WINGAMMON] = out[WIN];
  const lose = Math.fround(1 - out[WIN]);
  if (out[LOSEGAMMON] > lose) out[LOSEGAMMON] = lose;

  // Backgammons cannot exceed gammons
  if (out[WINBACKGAMMON] > out[WINGAMMON]) out[WINBACKGAMMON] = out[WINGAMMON];
  if (out[LOSEBACKGAMMON] > out[LOSEGAMMON]) out[LOSEBACKGAMMON] = out[LOSEGAMMON];

  if (fContact) {
    const noise = Math.fround(1 / 10000);
    for (i = WINGAMMON; i < 5; ++i) if (out[i] < noise) out[i] = 0;
  }
}

export class Evaluator {
  // nets: what unpackNets returns. bearoff: a Bearoff table, or null. Without the
  // table bearoff positions go to the race net and race positions do without
  // what gnubg reads from its bearoff database.
  constructor({ nets, bearoff = null }) {
    this.nets = nets;
    this.bearoff = bearoff;
    // eval.c: MaxTurns, for sanityCheck (a lookup and nothing else)
    this.maxTurns = bearoff ? board => bearoff.longest[bearoffIndex(board)] : null;
    this.inputs = new Float32Array(250);    // scratch: NUM_INPUTS, the widest net
  }

  classOf(me, them) { return classify(me, them); }

  // eval.c: EvaluatePositionFull (the leaf branch) with EvalRace, EvalCrashed, EvalContact
  // Fills out[0..4] for the side to move at 0-ply.
  evaluate(me, them, out) {
    const pc = classify(me, them), inputs = this.inputs;
    if (pc === CLASS.OVER) { evalOver(me, them, out); return; }
    // eval.c: EvalBearoff1. Like a finished game, the table's answer is final:
    // gnubg applies neither EvalRaceBG nor SanityCheck to it.
    if (pc === CLASS.BEAROFF && this.bearoff) { bearoffOutputs(this.bearoff, me, them, out); return; }
    if (pc === CLASS.CONTACT) {
      contactInputs(me, them, inputs);
      forward(this.nets.contact, inputs, out);
    } else if (pc === CLASS.CRASHED) {
      crashedInputs(me, them, inputs);
      forward(this.nets.crashed, inputs, out);
    } else {
      // A race (and a bearoff, when there is no table).
      raceInputs(me, them, inputs);
      forward(this.nets.race, inputs, out);
      evalRaceBG(this.bearoff, me, them, out);
    }
    sanityCheck(me, them, out, this.maxTurns);
  }
}
