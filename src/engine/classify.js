// Which kind of position this is, and so which evaluator reads it. Ported from
// GNU Backgammon (GPL-3.0). `me` is the side to move's 25 counts (gnubg's
// anBoard[1]), `them` the other side's (anBoard[0]), each in its own numbering.

export const CLASS = { OVER: 0, BEAROFF: 1, RACE: 2, CRASHED: 3, CONTACT: 4 };

const NAMES = ['over', 'bearoff', 'race', 'crashed', 'contact'];
export const className = c => NAMES[c];

// The back checker's index (24 = bar), or -1 for an empty board.
function back(board) {
  let i = 24;
  while (i >= 0 && !board[i]) i--;
  return i;
}

// eval.c: ClassifyPosition (the contact branch, for one side)
// A side is crashed when, leaving aside what is stacked deep on its 1- and
// 2-points, it has six checkers or fewer still in play.
function crashed(board) {
  const N = 6;
  let tot = 0;
  for (let i = 0; i < 25; i++) tot += board[i];
  if (tot <= N) return true;
  if (board[0] > 1) {
    if (tot <= N + board[0]) return true;
    return 1 + tot - (board[0] + board[1]) <= N && board[1] > 1;
  }
  return tot <= N + (board[1] - 1);
}

// eval.c: ClassifyPosition, with bearoff.c: isBearoff
// gnubg's bearoff classes are folded into one. With the databases it ships
// (gnubg_ts0.bd: two-sided, 6 checkers on 6 points; gnubg_os0.bd: one-sided, 15
// checkers on 6 points) every position with both sides wholly in their home
// boards is in one of them.
export function classify(me, them) {
  const nBack = back(me), nOppBack = back(them);
  if (nBack < 0 || nOppBack < 0) return CLASS.OVER;
  if (nBack + nOppBack > 22) return crashed(them) || crashed(me) ? CLASS.CRASHED : CLASS.CONTACT;
  if (nBack < 6 && nOppBack < 6) return CLASS.BEAROFF;
  return CLASS.RACE;
}
