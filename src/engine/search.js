// Look-ahead: GNU Backgammon's n-ply evaluation, ported from eval.c (GPL-3.0).
// A position read n plies deep is the average, over the 21 rolls, of the
// position the side to move reaches with its best play (chosen at 0-ply),
// read n - 1 plies deep from the other side. Boards are the evaluator's:
// `me` the side to move's 25 counts, `them` the other side's, each in its own
// numbering. No pruning nets: every play of every roll is scored by the full net.
import { CLASS, classify } from './classify.js';
import { equity, invert } from './eval.js';
import { ROLLS } from '../dice.js';

// movefilters.inc: MOVEFILTER_NORMAL (eval.c: defaultFilters)
// FILTERS[n - 1] are the filters for an n-ply read, one per lower ply: after
// the plays are scored at that ply, keep the first `accept` and up to `extra`
// more that are within `threshold` of the best. accept -1: no scoring at that ply.
const filter = (accept, extra, threshold) => ({ accept, extra, threshold });
export const FILTERS = [
  [filter(0, 8, 0.16), filter(0, 0, 0), filter(0, 0, 0), filter(0, 0, 0)],
  [filter(0, 8, 0.16), filter(-1, 0, 0), filter(0, 0, 0), filter(0, 0, 0)],
  [filter(0, 8, 0.16), filter(-1, 0, 0), filter(0, 2, 0.04), filter(0, 0, 0)],
  [filter(0, 8, 0.16), filter(-1, 0, 0), filter(0, 2, 0.04), filter(-1, 0, 0)],
];

// ------------------------------------------------------------------ move generation

const MAX_MOVES = 3875;       // eval.h: MAX_INCOMPLETE_MOVES

// The positions a roll can lead to, held as bytes: no objects are made per
// play. It lists what legalPlays lists (the same positions in the same order)
// without the steps.
export class MoveList {
  constructor() {
    this.count = 0;
    this.boards = new Uint8Array(MAX_MOVES * 50);   // per play: the mover's 25 counts, then the other side's
    this.hashes = new Int32Array(MAX_MOVES);
    this.me = new Uint8Array(25);
    this.them = new Uint8Array(25);
    this.roll = new Uint8Array(4);
    this.maxMoves = 0;
    this.maxPips = 0;
  }

  // eval.c: GenerateMoves
  // Fills the list with the positions the side to move can reach with the roll
  // and returns how many there are (0: no legal play).
  generate(me, them, d1, d2) {
    const roll = this.roll;
    this.me.set(me); this.them.set(them);
    this.count = this.maxMoves = this.maxPips = 0;
    roll[0] = d1; roll[1] = d2;
    roll[2] = roll[3] = d1 === d2 ? d1 : 0;
    this.sub(0, 23, 0);
    if (d1 !== d2) {
      roll[0] = d2; roll[1] = d1;
      this.sub(0, 23, 0);
    }
    return this.count;
  }

  // The position of play i, copied out.
  copy(i, me, them) {
    const b = this.boards, at = i * 50;
    for (let k = 0; k < 25; k++) { me[k] = b[at + k]; them[k] = b[at + 25 + k]; }
  }

  // eval.c: LegalMove
  legal(src, pips) {
    const dest = src - pips;
    if (dest >= 0) return this.them[23 - dest] < 2;
    // otherwise, attempting to bear off
    const me = this.me;
    let back = 24;
    while (back > 0 && !me[back]) back--;
    return back <= 5 && (src === back || dest === -1);
  }

  // eval.c: GenerateMovesSub, with ApplySubMove done in place and undone
  // True when no checker could be moved with die number `depth`, so the play ends here.
  sub(depth, from, pips) {
    const die = depth > 3 ? 0 : this.roll[depth];
    if (!die) return true;
    const me = this.me, them = this.them;
    if (me[24]) {       // on the bar
      if (them[die - 1] >= 2) return true;
      this.step(depth, 24, die, 23, pips);
      return false;
    }
    let used = false;
    for (let i = from; i >= 0; i--) {
      if (!me[i] || !this.legal(i, die)) continue;
      this.step(depth, i, die, this.roll[0] === this.roll[1] ? i : 23, pips);
      used = true;
    }
    return !used;
  }

  // Moves one checker, goes on to the next die, saves the position if the play
  // ends there, and takes the checker back.
  step(depth, src, die, from, pips) {
    const me = this.me, them = this.them, dest = src - die;
    const hit = dest >= 0 && them[23 - dest] === 1;
    me[src]--;
    if (dest >= 0) me[dest]++;
    if (hit) { them[23 - dest] = 0; them[24]++; }
    if (this.sub(depth + 1, from, pips + die)) this.save(depth + 1, pips + die);
    if (hit) { them[24]--; them[23 - dest] = 1; }
    if (dest >= 0) me[dest]--;
    me[src]++;
  }

  // eval.c: SaveMoves (complete plays only)
  // A play that uses fewer dice or fewer pips than one already found is not
  // legal; one that uses more makes the earlier ones illegal.
  save(moves, pips) {
    if (moves < this.maxMoves || pips < this.maxPips) return;
    if (moves > this.maxMoves || pips > this.maxPips) this.count = 0;
    this.maxMoves = moves;
    this.maxPips = pips;

    const me = this.me, them = this.them, boards = this.boards, hashes = this.hashes, count = this.count;
    let h = 0;
    for (let k = 0; k < 25; k++) h = (Math.imul(h, 31) + me[k] + 7 * them[k]) | 0;
    next: for (let i = 0; i < count; i++) {
      if (hashes[i] !== h) continue;
      const at = i * 50;
      for (let k = 0; k < 25; k++) if (boards[at + k] !== me[k] || boards[at + 25 + k] !== them[k]) continue next;
      return;                 // reached before by another order of steps
    }
    const at = count * 50;
    for (let k = 0; k < 25; k++) { boards[at + k] = me[k]; boards[at + 25 + k] = them[k]; }
    hashes[count] = h;
    this.count = count + 1;
  }
}

// ------------------------------------------------------------------ look-ahead

const CACHE_LIMIT = 200000;    // more results than this are forgotten when the next piece of work starts
const CACHE_ROOM = 300000;     // and there is never room for more than this

// What a look-ahead needs besides the evaluator: the move list, the results
// read so far, and scratch for each depth. One per Evaluator.
class Search {
  constructor(ev) {
    this.ev = ev;
    this.list = new MoveList();
    this.cache = new Map();   // position and plies -> where its five outputs are in the pool
    this.pool = new Float32Array(CACHE_ROOM * 5);
    this.levels = [];
  }

  level(plies) {
    let l = this.levels[plies];
    if (!l) {
      const board = () => new Uint8Array(25), outs = () => new Float32Array(5);
      l = this.levels[plies] = { me: board(), them: board(), bestMe: board(), bestThem: board(), tmp: outs(), best: outs(), val: outs(), acc: outs() };
    }
    return l;
  }

  // The position and the depth as a short string: four counts to a character.
  key(me, them, plies) {
    return String.fromCharCode(
      me[0] | me[1] << 4 | me[2] << 8 | me[3] << 12, me[4] | me[5] << 4 | me[6] << 8 | me[7] << 12,
      me[8] | me[9] << 4 | me[10] << 8 | me[11] << 12, me[12] | me[13] << 4 | me[14] << 8 | me[15] << 12,
      me[16] | me[17] << 4 | me[18] << 8 | me[19] << 12, me[20] | me[21] << 4 | me[22] << 8 | me[23] << 12,
      them[0] | them[1] << 4 | them[2] << 8 | them[3] << 12, them[4] | them[5] << 4 | them[6] << 8 | them[7] << 12,
      them[8] | them[9] << 4 | them[10] << 8 | them[11] << 12, them[12] | them[13] << 4 | them[14] << 8 | them[15] << 12,
      them[16] | them[17] << 4 | them[18] << 8 | them[19] << 12, them[20] | them[21] << 4 | them[22] << 8 | them[23] << 12,
      me[24] | them[24] << 4 | plies << 8);
  }

  lookup(key, out) {
    const at = this.cache.get(key);
    if (at === undefined) return false;
    const pool = this.pool;
    for (let i = 0; i < 5; i++) out[i] = pool[at + i];
    return true;
  }

  store(key, out) {
    // Full: start again. Nothing holds on to a result, so this is safe mid-search.
    if (this.cache.size >= CACHE_ROOM) this.cache.clear();
    const at = this.cache.size * 5, pool = this.pool;
    for (let i = 0; i < 5; i++) pool[at + i] = out[i];
    this.cache.set(key, at);
  }

  // The evaluation at 0-ply. The same positions come up under different plays
  // and rolls (about one in ten of a 2-ply ranking's evaluations is a repeat).
  leaf(me, them, out) {
    const key = this.key(me, them, 0);
    if (this.lookup(key, out)) return;
    this.ev.evaluate(me, them, out);
    this.store(key, out);
  }

  // eval.c: EvaluatePositionCache, EvaluatePositionFull
  read(me, them, plies, out) {
    const ev = this.ev, pc = classify(me, them);
    // A leaf: no plies left, or the answer is exact already (gnubg's
    // pc <= CLASS_PERFECT: the game is over, or the position is in its
    // two-sided bearoff database, six checkers a side at most). The one-sided
    // bearoff database is looked ahead from like any other evaluation.
    if (plies <= 0 || pc === CLASS.OVER || (pc === CLASS.BEAROFF && ev.bearoff && twoSided(me, them))) {
      this.leaf(me, them, out);
      return;
    }
    const key = this.key(me, them, plies);
    if (this.lookup(key, out)) return;

    const l = this.level(plies), list = this.list, acc = l.acc, val = l.val, tmp = l.tmp;
    acc.fill(0);
    // loop over rolls
    for (let r = 0; r < ROLLS.length; r++) {
      const roll = ROLLS[r], w = roll.weight;
      const n = list.generate(me, them, roll.d1, roll.d2);
      if (n === 0) {
        // no legal play: the same position, the other side to roll
        this.read(them, me, plies - 1, val);
      } else {
        // eval.c: FindBestMovePlied at 0-ply (FindnSaveBestMoves, ScoreMoves, ScoreMove)
        // The play whose position is worst for the other side at 0-ply, cubeless;
        // the first found among equals.
        let bestScore = -Infinity;
        for (let i = 0; i < n; i++) {
          list.copy(i, l.me, l.them);
          this.leaf(l.them, l.me, tmp);
          const score = -equity(tmp);
          if (score > bestScore) {
            bestScore = score;
            l.bestMe.set(l.me); l.bestThem.set(l.them); l.best.set(tmp);
          }
        }
        // The position after it, from the other side, one ply less deep. At
        // 0-ply that is the evaluation that chose it.
        if (plies === 1) val.set(l.best);
        else this.read(l.bestThem, l.bestMe, plies - 1, val);
      }
      for (let i = 0; i < 5; i++) acc[i] += w * val[i];
    }
    // normalize, and flop the evaluation back to the side to move
    for (let i = 0; i < 5; i++) acc[i] /= 36;
    invert(acc, out);
    this.store(key, out);
  }
}

function twoSided(me, them) {
  let a = 0, b = 0;
  for (let i = 0; i < 6; i++) { a += me[i]; b += them[i]; }
  return a <= 6 && b <= 6;
}

const searches = new WeakMap();
function searchOf(ev) {
  let s = searches.get(ev);
  if (!s) searches.set(ev, s = new Search(ev));
  return s;
}

// The five outputs for the side to move, read `plies` deep (0: the net alone).
// `out` must be the caller's own.
export function evalPly(ev, me, them, plies, out) {
  searchOf(ev).read(me, them, plies, out);
}

// Results are kept between calls, as the same positions come up again while a
// game is analysed. Call this at the start of a piece of work: it forgets them
// once there are too many.
export function trimCache(ev) {
  const s = searchOf(ev);
  if (s.cache.size > CACHE_LIMIT) s.cache.clear();
}
