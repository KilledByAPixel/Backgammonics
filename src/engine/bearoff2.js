// The two-sided bearoff: exact equities, with and without the cube, when both
// sides are in their home boards with six checkers or fewer. It stands in for
// GNU Backgammon's gnubg_ts0.bd and works the numbers out as makebearoff.c
// does (GPL-3.0), in the same 16-bit steps, but only for the positions that
// are asked for and the ones they lead to; what has been worked out is kept.
import { positionF } from './bearoff.js';
import { ROLLS } from '../dice.js';

const N = 924;                       // Combination(6 + 6, 6): a side's home boards with up to six checkers
const EQUITY_P1 = 0x7fff, EQUITY_M1 = -0x8000;

// True when a position whose sides are both home has six checkers or fewer a side.
export function twoSided(me, them) {
  let a = 0, b = 0;
  for (let i = 0; i < 6; i++) { a += me[i]; b += them[i]; }
  return a <= 6 && b <= 6;
}

// positionid.c: PositionBearoff (nPoints 6, nChequers 6)
function index6(board) {
  let j = 5 + board[0] + board[1] + board[2] + board[3] + board[4] + board[5];
  let bits = 1 << j;
  for (let i = 0; i < 5; i++) {
    j -= board[i] + 1;
    bits |= 1 << j;
  }
  return positionF(bits, 12, 6);
}

// makebearoff.c: CubeEquity
// What a side that may double gets: nd if it does not, dt (in units of the
// doubled cube) if it does and is taken, dp if it is passed.
function cubeEquity(nd, dt, dp) {
  if (dt >= Math.trunc(nd / 2) && dp >= nd) return dt >= Math.trunc(dp / 2) ? dp : 2 * dt;
  return nd;
}

export class TwoSidedBearoff {
  // list: a move generator of its own (search.js: MoveList).
  constructor(list) {
    this.list = list;
    this.table = null;
  }

  // Nothing is set up until the first two-sided bearoff comes along.
  open() {
    // Per position (the side to move's index times 924 plus the other side's)
    // four equities as makebearoff stores them, -0x8000 for -1 to 0x7fff for
    // +1: cubeless, the side to move owns the cube, the cube is centred, the
    // other side owns it. With a cube they are for a cube of 1, before the
    // side to move has decided whether to double.
    this.table = new Int16Array(N * N * 4);
    this.known = new Uint8Array(N * N);
    // every home board by its index, six counts each
    const boards = this.boards = new Uint8Array(N * 6), b = new Uint8Array(6);
    const fill = (point, left) => {
      if (point === 6) { boards.set(b, index6(b) * 6); return; }
      for (let c = 0; c <= left; c++) { b[point] = c; fill(point + 1, left - c); }
      b[point] = 0;
    };
    fill(0, 6);
    this.replies = new Array(N).fill(null);
    this.me = new Uint8Array(25); this.them = new Uint8Array(25);
    this.after = new Uint8Array(25); this.spare = new Uint8Array(25);
  }

  // For a home board, the home boards each of the 21 rolls can lead to. A side
  // bearing off is not in the other's way, so they depend on its own board alone.
  repliesOf(index) {
    let r = this.replies[index];
    if (r) return r;
    const list = this.list, me = this.me;
    me.fill(0);
    me.set(this.boards.subarray(index * 6, index * 6 + 6));
    r = this.replies[index] = [];
    for (const { d1, d2 } of ROLLS) {
      const n = list.generate(me, this.them, d1, d2), to = new Uint16Array(n);
      for (let i = 0; i < n; i++) { list.copy(i, this.after, this.spare); to[i] = index6(this.after); }
      r.push(to);
    }
    return r;
  }

  // makebearoff.c: BearOff2
  // Works out the four equities of a position and returns where they are in the table.
  solve(us, them) {
    const table = this.table, slot = us * N + them, at = slot * 4;
    if (this.known[slot]) return at;
    if (!us || !them) {
      // the side to move has nothing left to bear off: it has won. Or it has lost.
      table[at] = table[at + 1] = table[at + 2] = table[at + 3] = us ? EQUITY_M1 : EQUITY_P1;
      this.known[slot] = 1;
      return at;
    }
    const mine = this.repliesOf(us);
    let t0 = 0, t1 = 0, t2 = 0, t3 = 0;
    for (let r = 0; r < ROLLS.length; r++) {
      const to = mine[r], w = ROLLS[r].weight;
      let b0 = -0xffff, b1 = -0xffff, b2 = -0xffff, b3 = -0xffff;
      for (let i = 0; i < to.length; i++) {
        // the position after the play, from the other side
        const c = this.solve(them, to[i]);
        const c0 = table[c], c1 = table[c + 1], c2 = table[c + 2], c3 = table[c + 3];
        // cubeless
        if (~c0 > b0) b0 = ~c0;
        // I own the cube: the other side has no access to it
        if (~c3 > b1) b1 = ~c3;
        // centred cube (so centred for the other side too): it may double
        let k = ~cubeEquity(c2, c3, EQUITY_P1);
        if (k > b2) b2 = k;
        // the other side owns the cube, and may redouble
        k = ~cubeEquity(c1, c3, EQUITY_P1);
        if (k > b3) b3 = k;
      }
      t0 += w * b0; t1 += w * b1; t2 += w * b2; t3 += w * b3;
    }
    table[at] = Math.trunc(t0 / 36);
    table[at + 1] = Math.trunc(t1 / 36);
    table[at + 2] = Math.trunc(t2 / 36);
    table[at + 3] = Math.trunc(t3 / 36);
    this.known[slot] = 1;
    return at;
  }

  // eval.c: PerfectCubeful, with bearoff.c: ReadTwoSidedBearoff
  // The exact money equities of the side to move (`me`): into[0] cubeless,
  // [1] it owns the cube, [2] the cube is centred, [3] the other side owns it.
  equities(me, them, into) {
    if (!this.table) this.open();
    const at = this.solve(index6(me), index6(them));
    for (let i = 0; i < 4; i++) into[i] = Math.fround(Math.fround((this.table[at + i] + 0x8000) / 32767.5) - 1);
    return into;
  }
}
