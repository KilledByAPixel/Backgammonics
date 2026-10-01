// The nets' inputs, ported line for line from GNU Backgammon (GPL-3.0): eval.c
// and lib/inputs.c. `me` is the side to move's 25 counts (gnubg's anBoard[1]),
// `them` the other side's (anBoard[0]); index 0 is a side's own 1-point, 24 the
// bar. Variable names follow the source so the two can be read side by side.

// eval.c: the contact inputs' order within one side's block
const I_OFF1 = 0, I_BREAK_CONTACT = 3, I_BACK_CHEQUER = 4, I_BACK_ANCHOR = 5, I_FORWARD_ANCHOR = 6;
const I_PIPLOSS = 7, I_P1 = 8, I_P2 = 9, I_BACKESCAPES = 10, I_ACONTAIN = 11, I_ACONTAIN2 = 12;
const I_CONTAIN = 13, I_CONTAIN2 = 14, I_MOBILITY = 15, I_MOMENT2 = 16, I_ENTER = 17, I_ENTER2 = 18;
const I_TIMING = 19, I_BACKBONE = 20, I_BACKG = 21, I_BACKG1 = 22, I_FREEPIP = 23, I_BACKRESCAPES = 24;
const MORE_INPUTS = 25;
const BASE_INPUTS = 200;              // MINPPERPOINT * 25 * 2

// eval.c: the race inputs' order within one side's block
const RI_OFF = 92, RI_NCROSS = 92 + 14, HALF_RACE_INPUTS = 107;

// eval.c: ComputeTable0
// anEscapes[mask]: how many of the 36 rolls get a checker past the points in
// the mask (bit i: the point i + 1 pips ahead is held against it).
const anEscapes = new Int32Array(0x1000);
for (let i = 0; i < 0x1000; i++) {
  let c = 0;
  for (let n0 = 0; n0 <= 5; n0++)
    for (let n1 = 0; n1 <= n0; n1++)
      if (!(i & (1 << (n0 + n1 + 1))) && !((i & (1 << n0)) && (i & (1 << n1)))) c += n0 === n1 ? 1 : 2;
  anEscapes[i] = c;
}

// eval.c: ComputeTable1
// The same, counting only rolls that carry the checker beyond the nearest held point.
const anEscapes1 = new Int32Array(0x1000);
for (let i = 1; i < 0x1000; i++) {
  let c = 0, low = 0;
  while (!(i & (1 << low))) low++;
  for (let n0 = 0; n0 <= 5; n0++)
    for (let n1 = 0; n1 <= n0; n1++)
      if (n0 + n1 + 1 > low && !(i & (1 << (n0 + n1 + 1))) && !((i & (1 << n0)) && (i & (1 << n1)))) c += n0 === n1 ? 1 : 2;
  anEscapes1[i] = c;
}

// eval.c: Escapes and Escapes1 (the mask of made points both look up)
function escapeMask(anBoard, n) {
  const m = n < 12 ? n : 12;
  let af = 0;
  for (let i = 0; i < m; i++) if (anBoard[24 + i - n] >= 2) af |= 1 << i;
  return af;
}
const Escapes = (anBoard, n) => anEscapes[escapeMask(anBoard, n)];
const Escapes1 = (anBoard, n) => anEscapes1[escapeMask(anBoard, n)];

// eval.c: CalculateHalfInputs, its tables.
// aanCombination[n]: the ways to hit from n + 1 pips away, as indices into the
// aIntermediate arrays below (-1 ends the list).
const aanCombination = [
  [0, -1, -1, -1, -1], [1, 2, -1, -1, -1], [3, 4, 5, -1, -1], [6, 7, 8, 9, -1],
  [10, 11, 12, -1, -1], [13, 14, 15, 16, 17], [18, 19, 20, -1, -1], [21, 22, 23, 24, -1],
  [25, 26, 27, -1, -1], [28, 29, -1, -1, -1], [30, -1, -1, -1, -1], [31, 32, 33, -1, -1],
  [-1, -1, -1, -1, -1], [-1, -1, -1, -1, -1], [34, -1, -1, -1, -1], [35, -1, -1, -1, -1],
  [-1, -1, -1, -1, -1], [36, -1, -1, -1, -1], [-1, -1, -1, -1, -1], [37, -1, -1, -1, -1],
  [-1, -1, -1, -1, -1], [-1, -1, -1, -1, -1], [-1, -1, -1, -1, -1], [38, -1, -1, -1, -1],
];

// aIntermediate: every way to hit, as [fAll, three intermediate points, nFaces, nPips].
// fAll: all the intermediate points are needed (else either of the first two);
// nFaces: dice faces used (1 = a direct shot); nPips: the distance covered.
const aIntermediate = [
  [1, 0, 0, 0, 1, 1],     //  0: 1x hits 1
  [1, 0, 0, 0, 1, 2],     //  1: 2x hits 2
  [1, 1, 0, 0, 2, 2],     //  2: 11 hits 2
  [1, 0, 0, 0, 1, 3],     //  3: 3x hits 3
  [0, 1, 2, 0, 2, 3],     //  4: 21 hits 3
  [1, 1, 2, 0, 3, 3],     //  5: 11 hits 3
  [1, 0, 0, 0, 1, 4],     //  6: 4x hits 4
  [0, 1, 3, 0, 2, 4],     //  7: 31 hits 4
  [1, 2, 0, 0, 2, 4],     //  8: 22 hits 4
  [1, 1, 2, 3, 4, 4],     //  9: 11 hits 4
  [1, 0, 0, 0, 1, 5],     // 10: 5x hits 5
  [0, 1, 4, 0, 2, 5],     // 11: 41 hits 5
  [0, 2, 3, 0, 2, 5],     // 12: 32 hits 5
  [1, 0, 0, 0, 1, 6],     // 13: 6x hits 6
  [0, 1, 5, 0, 2, 6],     // 14: 51 hits 6
  [0, 2, 4, 0, 2, 6],     // 15: 42 hits 6
  [1, 3, 0, 0, 2, 6],     // 16: 33 hits 6
  [1, 2, 4, 0, 3, 6],     // 17: 22 hits 6
  [0, 1, 6, 0, 2, 7],     // 18: 61 hits 7
  [0, 2, 5, 0, 2, 7],     // 19: 52 hits 7
  [0, 3, 4, 0, 2, 7],     // 20: 43 hits 7
  [0, 2, 6, 0, 2, 8],     // 21: 62 hits 8
  [0, 3, 5, 0, 2, 8],     // 22: 53 hits 8
  [1, 4, 0, 0, 2, 8],     // 23: 44 hits 8
  [1, 2, 4, 6, 4, 8],     // 24: 22 hits 8
  [0, 3, 6, 0, 2, 9],     // 25: 63 hits 9
  [0, 4, 5, 0, 2, 9],     // 26: 54 hits 9
  [1, 3, 6, 0, 3, 9],     // 27: 33 hits 9
  [0, 4, 6, 0, 2, 10],    // 28: 64 hits 10
  [1, 5, 0, 0, 2, 10],    // 29: 55 hits 10
  [0, 5, 6, 0, 2, 11],    // 30: 65 hits 11
  [1, 6, 0, 0, 2, 12],    // 31: 66 hits 12
  [1, 4, 8, 0, 3, 12],    // 32: 44 hits 12
  [1, 3, 6, 9, 4, 12],    // 33: 33 hits 12
  [1, 5, 10, 0, 3, 15],   // 34: 55 hits 15
  [1, 4, 8, 12, 4, 16],   // 35: 44 hits 16
  [1, 6, 12, 0, 3, 18],   // 36: 66 hits 18
  [1, 5, 10, 15, 4, 20],  // 37: 55 hits 20
  [1, 6, 12, 18, 4, 24],  // 38: 66 hits 24
];
const fAll = Int32Array.from(aIntermediate, a => a[0]);
const anIntermediate = Int32Array.from(aIntermediate.flatMap(a => [a[1], a[2], a[3], 0]));   // 4 per way; the 0 ends a full list
const nFaces = Int32Array.from(aIntermediate, a => a[4]);
const nPips = Int32Array.from(aIntermediate, a => a[5]);

// aaRoll[n]: the ways the n'th roll hits, as indices into aIntermediate.
const aaRoll = [
  [0, 2, 5, 9], [1, 8, 17, 24], [3, 16, 27, 33], [6, 23, 32, 35], [10, 29, 34, 37], [13, 31, 36, 38],   // 11 to 66
  [0, 1, 4, -1], [0, 3, 7, -1], [1, 3, 12, -1], [0, 6, 11, -1], [1, 6, 15, -1],       // 21 31 32 41 42
  [3, 6, 20, -1], [0, 10, 14, -1], [1, 10, 19, -1], [3, 10, 22, -1], [6, 10, 26, -1], // 43 51 52 53 54
  [0, 13, 18, -1], [1, 13, 21, -1], [3, 13, 25, -1], [6, 13, 28, -1], [10, 13, 30, -1], // 61 62 63 64 65
];

// Wall-to-wall distance weights for the backbone input.
const ac = [11, 11, 11, 11, 11, 11, 11, 6, 5, 4, 3, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];

const msb32 = n => 31 - Math.clz32(n);

// Scratch for CalculateHalfInputs: per way to hit, the points we can hit from
// (a bit each); per roll, the checkers hit and the pips the opponent loses.
const aHit = new Int32Array(39);
const rollChequers = new Int32Array(21), rollPips = new Int32Array(21);

// eval.c: CalculateHalfInputs
// The 22 hand-made contact inputs for one player (anBoard) against the other
// (anBoardOpp), written at afInput[o + I_...].
function CalculateHalfInputs(anBoard, anBoardOpp, afInput, o) {
  let i, j, k, l, n, nOppBack, nBoard;

  {
    let np = 0;
    for (nOppBack = 24; nOppBack >= 0; --nOppBack) if (anBoardOpp[nOppBack]) break;
    nOppBack = 23 - nOppBack;
    for (i = nOppBack + 1; i < 25; i++) if (anBoard[i]) np += (i + 1 - nOppBack) * anBoard[i];
    afInput[o + I_BREAK_CONTACT] = np / (15 + 152.0);
  }
  {
    let p = 0;
    for (i = 0; i < nOppBack; i++) if (anBoard[i]) p += (i + 1) * anBoard[i];
    afInput[o + I_FREEPIP] = p / 100.0;
  }
  {
    let t = 0, no = 0;
    const m = nOppBack >= 11 ? nOppBack : 11;
    t += 24 * anBoard[24];
    no += anBoard[24];
    for (i = 23; i > m; --i) {
      if (anBoard[i] && anBoard[i] !== 2) {
        const ns = anBoard[i] > 2 ? anBoard[i] - 2 : 1;
        no += ns;
        t += i * ns;
      }
    }
    for (; i >= 6; --i) {
      if (anBoard[i]) {
        const nc = anBoard[i];
        no += nc;
        t += i * nc;
      }
    }
    for (i = 5; i >= 0; --i) {
      if (anBoard[i] > 2) {
        t += i * (anBoard[i] - 2);
        no += anBoard[i] - 2;
      } else if (anBoard[i] < 2) {
        const nm = 2 - anBoard[i];
        if (no >= nm) {
          t -= i * nm;
          no -= nm;
        }
      }
    }
    afInput[o + I_TIMING] = t / 100.0;
  }

  // Back chequer
  {
    let nBack;
    for (nBack = 24; nBack >= 0; --nBack) if (anBoard[nBack]) break;
    afInput[o + I_BACK_CHEQUER] = nBack / 24.0;

    // Back anchor
    for (i = nBack === 24 ? 23 : nBack; i >= 0; --i) if (anBoard[i] >= 2) break;
    afInput[o + I_BACK_ANCHOR] = i / 24.0;

    // Forward anchor
    n = 0;
    for (j = 18; j <= i; ++j) {
      if (anBoard[j] >= 2) {
        n = 24 - j;
        break;
      }
    }
    if (n === 0) {
      for (j = 17; j >= 12; --j) {
        if (anBoard[j] >= 2) {
          n = 24 - j;
          break;
        }
      }
    }
    afInput[o + I_FORWARD_ANCHOR] = n === 0 ? 2.0 : n / 6.0;
  }

  // Piploss
  nBoard = 0;
  for (i = 0; i < 6; i++) if (anBoard[i] >= 2) nBoard++;

  aHit.fill(0);

  // for every point we'd consider hitting a blot on,
  for (i = nBoard > 2 ? 23 : 21; i >= 0; i--) {
    // if there's a blot there, then
    if (anBoardOpp[i] !== 1) continue;
    // for every point beyond
    for (j = 24 - i; j < 25; j++) {
      // if we have a hitter and are willing to hit
      if (!anBoard[j] || (j < 6 && anBoard[j] === 2)) continue;
      // for every roll that can hit from that point
      const comb = aanCombination[j - 24 + i];
      for (n = 0; n < 5; n++) {
        const r = comb[n];
        if (r === -1) break;
        // find the intermediate points required to play
        if (fAll[r]) {
          // if nFaces is 1, there are no intermediate points
          if (nFaces[r] > 1) {
            // all the intermediate points are required
            let blocked = false;
            for (k = 0; k < 3 && anIntermediate[4 * r + k] > 0; k++)
              if (anBoardOpp[i - anIntermediate[4 * r + k]] > 1) { blocked = true; break; }
            if (blocked) continue;         // point is blocked; look for other hits
          }
        } else if (anBoardOpp[i - anIntermediate[4 * r]] > 1 && anBoardOpp[i - anIntermediate[4 * r + 1]] > 1) {
          continue;                        // either of two points is required and both are blocked
        }
        // enter this shot as available
        aHit[r] |= 1 << j;
      }
    }
  }

  rollChequers.fill(0);
  rollPips.fill(0);

  if (!anBoard[24]) {
    // we're not on the bar; for each roll,
    for (i = 0; i < 21; i++) {
      n = -1;                              // (hitter used)
      // for each way that roll hits,
      for (j = 0; j < 4; j++) {
        const r = aaRoll[i][j];
        if (r < 0) break;
        if (!aHit[r]) continue;
        if (nFaces[r] === 1) {
          // direct shot: select the most advanced blot, if we still have a
          // chequer that can hit there
          k = msb32(aHit[r]);
          if (n !== k || anBoard[k] > 1) rollChequers[i]++;
          n = k;
          if (k - nPips[r] + 1 > rollPips[i]) rollPips[i] = k - nPips[r] + 1;
          // if rolling doubles, check for multiple direct shots
          if (aaRoll[i][3] >= 0 && aHit[r] & ~(1 << k)) rollChequers[i]++;
        } else {
          // indirect shot
          if (!rollChequers[i]) rollChequers[i] = 1;
          // find the most advanced hitter
          k = msb32(aHit[r]);
          if (k - nPips[r] + 1 > rollPips[i]) rollPips[i] = k - nPips[r] + 1;
          // check for blots hit on intermediate points
          for (l = 0; l < 3 && anIntermediate[4 * r + l] > 0; l++) {
            if (anBoardOpp[23 - k + anIntermediate[4 * r + l]] === 1) {
              rollChequers[i]++;
              break;
            }
          }
        }
      }
    }
  } else if (anBoard[24] === 1) {
    // we have one on the bar; for each roll,
    for (i = 0; i < 21; i++) {
      n = 0;                               // (free to use either die to enter)
      for (j = 0; j < 4; j++) {
        const r = aaRoll[i][j];
        if (r < 0) break;
        if (!aHit[r]) continue;
        if (nFaces[r] === 1) {
          // direct shot
          for (k = msb32(aHit[r]); k > 0; k--) {
            if (aHit[r] & (1 << k)) {
              // if we need this die to enter, we can't hit elsewhere
              if (n && k !== 24) break;
              // if this isn't a shot from the bar, the other die must be used to enter
              if (k !== 24) {
                const npip = nPips[aaRoll[i][1 - j]];
                if (anBoardOpp[npip - 1] > 1) break;
                n = 1;
              }
              rollChequers[i]++;
              if (k - nPips[r] + 1 > rollPips[i]) rollPips[i] = k - nPips[r] + 1;
            }
          }
        } else {
          // indirect shot -- consider from the bar only
          if (!(aHit[r] & (1 << 24))) continue;
          if (!rollChequers[i]) rollChequers[i] = 1;
          if (25 - nPips[r] > rollPips[i]) rollPips[i] = 25 - nPips[r];
          // check for blots hit on intermediate points
          for (k = 0; k < 3 && anIntermediate[4 * r + k] > 0; k++) {
            if (anBoardOpp[anIntermediate[4 * r + k] + 1] === 1) {
              rollChequers[i]++;
              break;
            }
          }
        }
      }
    }
  } else {
    // we have more than one on the bar -- count only direct shots from point 24
    for (i = 0; i < 21; i++) {
      // for the first two ways that hit from the bar
      for (j = 0; j < 2; j++) {
        const r = aaRoll[i][j];
        if (!(aHit[r] & (1 << 24))) continue;
        // only consider direct shots
        if (nFaces[r] !== 1) continue;
        rollChequers[i]++;
        if (25 - nPips[r] > rollPips[i]) rollPips[i] = 25 - nPips[r];
      }
    }
  }

  {
    let np = 0, n1 = 0, n2 = 0;
    for (i = 0; i < 6; i++) {
      const nc = rollChequers[i];
      np += rollPips[i];
      if (nc > 0) {
        n1 += 1;
        if (nc > 1) n2 += 1;
      }
    }
    for (; i < 21; i++) {
      const nc = rollChequers[i];
      np += rollPips[i] * 2;
      if (nc > 0) {
        n1 += 2;
        if (nc > 1) n2 += 2;
      }
    }
    afInput[o + I_PIPLOSS] = np / (12.0 * 36.0);
    afInput[o + I_P1] = n1 / 36.0;
    afInput[o + I_P2] = n2 / 36.0;
  }

  afInput[o + I_BACKESCAPES] = Escapes(anBoard, 23 - nOppBack) / 36.0;
  afInput[o + I_BACKRESCAPES] = Escapes1(anBoard, 23 - nOppBack) / 36.0;

  for (n = 36, i = 15; i < 24 - nOppBack; i++) if ((j = Escapes(anBoard, i)) < n) n = j;
  afInput[o + I_ACONTAIN] = (36 - n) / 36.0;
  afInput[o + I_ACONTAIN2] = afInput[o + I_ACONTAIN] * afInput[o + I_ACONTAIN];

  if (nOppBack < 0) {
    // restart loop, point 24 should not be included
    i = 15;
    n = 36;
  }
  for (; i < 24; i++) if ((j = Escapes(anBoard, i)) < n) n = j;
  afInput[o + I_CONTAIN] = (36 - n) / 36.0;
  afInput[o + I_CONTAIN2] = afInput[o + I_CONTAIN] * afInput[o + I_CONTAIN];

  for (n = 0, i = 6; i < 25; i++) if (anBoard[i]) n += (i - 5) * anBoard[i] * Escapes(anBoardOpp, i);
  afInput[o + I_MOBILITY] = n / 3600.0;

  j = 0;
  n = 0;
  for (i = 0; i < 25; i++) {
    const ni = anBoard[i];
    if (ni) {
      j += ni;
      n += i * ni;
    }
  }
  n = Math.trunc((n + j - 1) / j);

  j = 0;
  for (k = 0, i = n + 1; i < 25; i++) {
    const ni = anBoard[i];
    if (ni) {
      j += ni;
      k += ni * (i - n) * (i - n);
    }
  }
  if (j) k = Math.trunc((k + j - 1) / j);
  afInput[o + I_MOMENT2] = k / 400.0;

  if (anBoard[24] > 0) {
    let loss = 0;
    const two = anBoard[24] > 1;
    for (i = 0; i < 6; ++i) {
      if (anBoardOpp[i] > 1) {
        // any double loses
        loss += 4 * (i + 1);
        for (j = i + 1; j < 6; ++j) {
          if (anBoardOpp[j] > 1) loss += 2 * (i + j + 2);
          else if (two) loss += 2 * (i + 1);
        }
      } else if (two) {
        for (j = i + 1; j < 6; ++j) if (anBoardOpp[j] > 1) loss += 2 * (j + 1);
      }
    }
    afInput[o + I_ENTER] = loss / (36.0 * (49.0 / 6.0));
  } else {
    afInput[o + I_ENTER] = 0.0;
  }

  n = 0;
  for (i = 0; i < 6; i++) n += anBoardOpp[i] > 1 ? 1 : 0;
  afInput[o + I_ENTER2] = (36 - (n - 6) * (n - 6)) / 36.0;

  {
    let pa = -1, w = 0, tot = 0;
    for (let np = 23; np > 0; --np) {
      if (anBoard[np] >= 2) {
        if (pa === -1) {
          pa = np;
          continue;
        }
        const d = pa - np;
        w += ac[d] * anBoard[pa];
        tot += anBoard[pa];
      }
    }
    afInput[o + I_BACKBONE] = tot ? 1.0 - w / (tot * 11.0) : 0.0;
  }

  {
    let nAc = 0;
    for (i = 18; i < 24; ++i) if (anBoard[i] > 1) ++nAc;
    afInput[o + I_BACKG] = 0.0;
    afInput[o + I_BACKG1] = 0.0;
    if (nAc >= 1) {
      let tot = 0;
      for (i = 18; i < 25; ++i) tot += anBoard[i];
      if (nAc > 1) afInput[o + I_BACKG] = (tot - 3) / 4.0;
      else afInput[o + I_BACKG1] = tot / 8.0;
    }
  }
}

// lib/inputs.c: baseInputs (one side)
// Four inputs a point: one checker, two, three or more, and half of each
// checker beyond three. On the bar the first three count up instead.
function baseHalf(board, afInput, o) {
  for (let i = 0; i < 24; i++, o += 4) {
    const nc = board[i];
    afInput[o] = nc === 1 ? 1 : 0;
    afInput[o + 1] = nc === 2 ? 1 : 0;
    afInput[o + 2] = nc >= 3 ? 1 : 0;
    afInput[o + 3] = nc > 3 ? (nc - 3) / 2 : 0;
  }
  const nc = board[24];
  afInput[o] = nc >= 1 ? 1 : 0;
  afInput[o + 1] = nc >= 2 ? 1 : 0;
  afInput[o + 2] = nc >= 3 ? 1 : 0;
  afInput[o + 3] = nc > 3 ? (nc - 3) / 2 : 0;
}

// eval.c: menOffAll
// Checkers borne off, spread over three inputs of five checkers each.
function menOffAll(anBoard, afInput, o) {
  let menOff = 15;
  for (let i = 0; i < 25; i++) menOff -= anBoard[i];
  if (menOff <= 5) {
    afInput[o] = menOff ? menOff / 5.0 : 0.0;
    afInput[o + 1] = 0.0;
    afInput[o + 2] = 0.0;
  } else if (menOff <= 10) {
    afInput[o] = 1.0;
    afInput[o + 1] = (menOff - 5) / 5.0;
    afInput[o + 2] = 0.0;
  } else {
    afInput[o] = 1.0;
    afInput[o + 1] = 1.0;
    afInput[o + 2] = (menOff - 10) / 5.0;
  }
}

// eval.c: menOffNonCrashed
// The same over three checkers each: a side that isn't crashed has borne off at most 8.
function menOffNonCrashed(anBoard, afInput, o) {
  let menOff = 15;
  for (let i = 0; i < 25; ++i) menOff -= anBoard[i];
  if (menOff <= 2) {
    afInput[o] = menOff ? menOff / 3.0 : 0.0;
    afInput[o + 1] = 0.0;
    afInput[o + 2] = 0.0;
  } else if (menOff <= 5) {
    afInput[o] = 1.0;
    afInput[o + 1] = (menOff - 3) / 3.0;
    afInput[o + 2] = 0.0;
  } else {
    afInput[o] = 1.0;
    afInput[o + 1] = 1.0;
    afInput[o + 2] = (menOff - 6) / 3.0;
  }
}

// eval.c: CalculateContactInputs
// 250 inputs: the base inputs for the other side and for the side to move, then
// each side's 25 hand-made ones, the side to move's first. The men-off inputs of
// the first block are the OTHER side's ("I accidentally switched sides (0 and 1)
// when I trained the net", says the source); the nets expect it so.
export function contactInputs(me, them, out) {
  baseHalf(them, out, 0);
  baseHalf(me, out, 100);
  menOffNonCrashed(them, out, BASE_INPUTS + I_OFF1);
  CalculateHalfInputs(me, them, out, BASE_INPUTS);
  menOffNonCrashed(me, out, BASE_INPUTS + MORE_INPUTS + I_OFF1);
  CalculateHalfInputs(them, me, out, BASE_INPUTS + MORE_INPUTS);
}

// eval.c: CalculateCrashedInputs
// As the contact inputs, with the wider men-off inputs, each in its own side's block.
export function crashedInputs(me, them, out) {
  baseHalf(them, out, 0);
  baseHalf(me, out, 100);
  menOffAll(me, out, BASE_INPUTS + I_OFF1);
  CalculateHalfInputs(me, them, out, BASE_INPUTS);
  menOffAll(them, out, BASE_INPUTS + MORE_INPUTS + I_OFF1);
  CalculateHalfInputs(them, me, out, BASE_INPUTS + MORE_INPUTS);
}

// eval.c: CalculateRaceInputs
// 214 inputs, 107 a side, the other side first: four for each of the points 1
// to 23, one for each count of checkers borne off from 1 to 14, and the number
// of quarter-board crossings left to reach home.
export function raceInputs(me, them, out) {
  for (let side = 0; side < 2; ++side) {
    const board = side ? me : them, o = side * HALF_RACE_INPUTS;
    let menOff = 15;

    // Points
    for (let i = 0; i < 23; ++i) {
      const nc = board[i];
      let k = o + i * 4;
      menOff -= nc;
      out[k++] = nc === 1 ? 1.0 : 0.0;
      out[k++] = nc === 2 ? 1.0 : 0.0;
      out[k++] = nc >= 3 ? 1.0 : 0.0;
      out[k] = nc > 3 ? (nc - 3) / 2.0 : 0.0;
    }

    // Men off
    for (let k = 0; k < 14; ++k) out[o + RI_OFF + k] = menOff === k + 1 ? 1.0 : 0.0;

    let nCross = 0;
    for (let k = 1; k < 4; ++k)
      for (let i = 6 * k; i < 6 * k + 6; ++i) nCross += board[i] * k;
    out[o + RI_NCROSS] = nCross / 10.0;
  }
}
