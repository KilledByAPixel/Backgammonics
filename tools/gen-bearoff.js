// Generates weights/bearoff.bin.gz, the one-sided bearoff table (layout in
// src/engine/bearoff.js). Usage: node tools/gen-bearoff.js
// Ported from gnubg makebearoff.c: generate_os and BearOff (GPL-3.0), so that
// the table is the one gnubg ships as gnubg_os0.bd (6 points, 15 checkers,
// with gammon distributions), down to its 16-bit rounding. gnubg's file itself
// is not read.
import fs from 'node:fs';
import zlib from 'node:zlib';
import { Position, legalPlays } from '../src/board.js';
import { bearoffIndex, BEAROFF_COUNT } from '../src/engine/bearoff.js';

const ROLLS = 32, FULL = 0xFFFF;
const started = Date.now();

// Every home board, at its index. A play always lowers the index, so filling
// the table in index order finds every position a play leads to already done.
const homes = new Array(BEAROFF_COUNT);
(function walk(home, i, left) {
  if (i === 6) { homes[bearoffIndex(home)] = home.slice(); return; }
  for (let n = 0; n <= left; n++) { home[i] = n; walk(home, i + 1, left - n); }
  home[i] = 0;
})([0, 0, 0, 0, 0, 0], 0, 15);

const off = new Uint16Array(BEAROFF_COUNT * ROLLS);     // all checkers off in exactly n rolls
const first = new Uint16Array(BEAROFF_COUNT * ROLLS);   // the first checker off in exactly n rolls
off[0] = first[0] = FULL;                               // nothing left: off in 0 rolls

// makebearoff.c: RollsOS
// The mean number of rolls of a stored distribution, times 65535.
const rolls = (table, at) => { let j = 0; for (let i = 1; i < ROLLS; i++) j += i * table[at + i]; return j; };

// makebearoff.c: BearOff (the rounding at its end)
// Sums over the 36 rolls become 16-bit chances; the largest takes up the
// rounding so that they add up to 65535 exactly.
function store(sum, table, at) {
  let total = 0, mode = 0;
  for (let i = 0; i < ROLLS; i++) {
    const us = Math.floor((sum[i] + 18) / 36);
    table[at + i] = us;
    total += us;
    if (us > table[at + mode]) mode = i;
  }
  table[at + mode] -= total - FULL;
}

// makebearoff.c: BearOff
// For each roll gnubg takes the play that leaves the fewest mean rolls to bear
// everything off and, separately, the play that leaves the fewest mean rolls
// to the first checker off; the first play found wins a tie, in the order its
// move generator lists them (legalPlays lists them in the same order).
const sumOff = new Float64Array(ROLLS), sumFirst = new Float64Array(ROLLS);
const pos = new Position();
for (let id = 1; id < BEAROFF_COUNT; id++) {
  const home = homes[id], all15 = home.reduce((a, n) => a + n, 0) === 15;
  sumOff.fill(0); sumFirst.fill(0);
  if (!all15) sumFirst[0] = FULL * 36;
  for (let d0 = 1; d0 <= 6; d0++) {
    for (let d1 = 1; d1 <= d0; d1++) {
      pos.pts[1].fill(0);
      pos.pts[1].set(home);
      let best = -1, bestRolls = Infinity, bestFirst = -1, bestFirstRolls = Infinity;
      for (const play of legalPlays(pos, [d0, d1])) {
        const j = bearoffIndex(play.pos.pts[1]);
        if (j >= id) throw new Error(`position ${id}: a play leads to ${j}`);
        const r = rolls(off, j * ROLLS), g = rolls(first, j * ROLLS);
        if (r < bestRolls) { bestRolls = r; best = j; }
        if (g < bestFirstRolls) { bestFirstRolls = g; bestFirst = j; }
      }
      const weight = d0 === d1 ? 1 : 2;
      for (let i = 0; i < ROLLS - 1; i++) {
        sumOff[i + 1] += weight * off[best * ROLLS + i];
        if (all15) sumFirst[i + 1] += weight * first[bestFirst * ROLLS + i];
      }
    }
  }
  store(sumOff, off, id * ROLLS);
  store(sumFirst, first, id * ROLLS);
}

const cells = BEAROFF_COUNT * ROLLS;
const buf = Buffer.alloc(8 + 4 * cells);
buf.writeUInt32LE(0x464f4742, 0);          // 'BGOF'
buf.writeUInt32LE(BEAROFF_COUNT, 4);
for (let i = 0; i < cells; i++) {
  buf.writeUInt16LE(off[i], 8 + 2 * i);
  buf.writeUInt16LE(first[i], 8 + 2 * (cells + i));
}
const gz = zlib.gzipSync(buf, { level: 9 });
const out = new URL('../weights/bearoff.bin.gz', import.meta.url);
fs.writeFileSync(out, gz);
console.log(`weights/bearoff.bin.gz: ${BEAROFF_COUNT} positions, ${buf.length} bytes, ${gz.length} gzipped, ${((Date.now() - started) / 1000).toFixed(1)} s`);
