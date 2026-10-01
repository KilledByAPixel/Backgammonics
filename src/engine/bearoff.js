// The one-sided bearoff table: for each way a side's checkers can sit on its
// six home points, how many rolls it takes to bear them all off, and (for a
// side that has borne none off) how many to bear the first one off. It stands
// in for GNU Backgammon's gnubg_os0.bd and is read the way gnubg reads that
// database (bearoff.c, GPL-3.0). Runs in the browser and in node, so it
// imports nothing.
// Layout (little-endian): u32 magic 'BGOF', u32 count = 54264, then per
// position 32 u16 (chance x 65535 of being off in exactly n rolls), then a
// second block of the same shape: the chance that the first checker is off in
// exactly n rolls (gnubg's "gammon distribution"; n = 0 once one is off).
// tools/gen-bearoff.js writes it.

const MAGIC = 0x464f4742;
export const BEAROFF_COUNT = 54264;   // Combination(15 + 6, 6)
const ROLLS = 32;

// positionid.c: InitCombination, Combination
// COMB[n * 7 + r] is the number of ways to pick r of n, for n up to 21 and r up to 6.
const COMB = new Uint32Array(22 * 7);
for (let n = 0; n < 22; n++) {
  COMB[n * 7] = 1;
  for (let r = 1; r < 7; r++) COMB[n * 7 + r] = n ? COMB[(n - 1) * 7 + r - 1] + COMB[(n - 1) * 7 + r] : 0;
}

// positionid.c: PositionF
// The rank of a row of n bits with r set among all such rows.
export function positionF(bits, n, r) {
  let index = 0;
  for (; n > r; n--) {
    if (bits & (1 << (n - 1))) {
      index += COMB[(n - 1) * 7 + r];
      r--;
    }
  }
  return index;
}

// positionid.c: PositionBearoff (nPoints 6, nChequers 15)
// The index of a side's home board among the 54,264 positions. `board` is the
// side's counts from its 1-point up; only the first six are read. The counts
// become a row of 21 bits with six set, one closing each point, and the index
// is that row's rank.
export function bearoffIndex(board) {
  let j = 5 + board[0] + board[1] + board[2] + board[3] + board[4] + board[5];
  let bits = 1 << j;
  for (let i = 0; i < 5; i++) {
    j -= board[i] + 1;
    bits |= 1 << j;
  }
  return positionF(bits, 21, 6);
}

export class Bearoff {
  // bytes: the table file's bytes, decompressed.
  constructor(bytes) {
    const damaged = () => new Error('the bearoff file is damaged');
    const cells = BEAROFF_COUNT * ROLLS;
    if (bytes.length !== 8 + 4 * cells) throw damaged();
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (view.getUint32(0, true) !== MAGIC || view.getUint32(4, true) !== BEAROFF_COUNT) throw damaged();
    this.off = new Uint16Array(cells);      // all checkers off in exactly n rolls
    this.first = new Uint16Array(cells);    // the first checker off in exactly n rolls
    for (let i = 0; i < cells; i++) {
      this.off[i] = view.getUint16(8 + 2 * i, true);
      this.first[i] = view.getUint16(8 + 2 * (cells + i), true);
    }
    // eval.c: MaxTurns
    // The longest bearoff the table gives any chance to.
    this.longest = new Uint8Array(BEAROFF_COUNT);
    for (let p = 0; p < BEAROFF_COUNT; p++) {
      let n = ROLLS - 1;
      while (n > 0 && !this.off[p * ROLLS + n]) n--;
      this.longest[p] = n;
    }
  }

  // bearoff.c: AssignOneSided
  // The chance of bearing everything off in exactly n rolls, n = 0..31.
  dist(index) { return Float32Array.from(this.off.subarray(index * ROLLS, index * ROLLS + ROLLS), x => x / 65535); }

  // The chance of bearing the first checker off in exactly n rolls.
  gammonDist(index) { return Float32Array.from(this.first.subarray(index * ROLLS, index * ROLLS + ROLLS), x => x / 65535); }

  // eval.c: MaxTurns
  maxTurns(index) { return this.longest[index]; }
}

// bearoff.c: BearoffEvalOneSided (a database with gammon distributions)
// Both sides wholly in their home boards: each bears off as if alone, and the
// side to move (`me`) wins when it needs no more rolls than the other side.
export function bearoffOutputs(table, me, them, out) {
  const off = table.off, first = table.first;
  const a = bearoffIndex(me) * ROLLS, b = bearoffIndex(them) * ROLLS;
  let onMe = 0, onThem = 0;
  for (let i = 0; i < 25; i++) { onMe += me[i]; onThem += them[i]; }

  // themLater: the other side is not off before roll i. themHome: it has not
  // borne a checker off before roll i. meHome: I have not borne one off by roll i.
  let win = 0, winGammon = 0, loseGammon = 0;
  let themLater = 0, themHome = 0, meHome = 0;
  for (let i = ROLLS - 1; i >= 0; i--) {
    themLater += off[b + i];
    themHome += first[b + i];
    win += off[a + i] * themLater;
    winGammon += off[a + i] * themHome;
    loseGammon += off[b + i] * meHome;
    meHome += first[a + i];
  }
  const scale = 65535 * 65535;
  out[0] = win / scale;
  // a gammon needs the loser to have all fifteen still on the board
  const gammons = onMe === 15 || onThem === 15;
  out[1] = gammons ? winGammon / scale : 0;
  out[3] = gammons ? loseGammon / scale : 0;
  out[2] = out[4] = 0;      // no backgammons: both sides are home
}
