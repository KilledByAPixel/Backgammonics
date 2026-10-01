// Backgammon rules, no DOM. A position holds each side's checkers from that
// side's own point of view: index 0 is its 1-point (the last point before
// bearing off), 23 its 24-point, 24 the bar. This is GNU Backgammon's layout,
// so positions go to the engine as they are. A side's point i is the other
// side's point 23 - i.

export const BAR = 24, OFF = -1;
export const opp = side => 3 - side;

export class Position {
  constructor() {
    this.pts = [null, new Uint8Array(25), new Uint8Array(25)];
    this.turn = 1;
    this.cube = { value: 1, owner: 0 };   // owner: 0 centred, or the side that may double
  }
  static start(turn = 1) {
    const p = new Position();
    p.turn = turn;
    for (const s of [1, 2]) { p.pts[s][5] = 5; p.pts[s][7] = 3; p.pts[s][12] = 5; p.pts[s][23] = 2; }
    return p;
  }
  clone() {
    const p = new Position();
    p.pts[1].set(this.pts[1]); p.pts[2].set(this.pts[2]);
    p.turn = this.turn;
    p.cube = { ...this.cube };
    return p;
  }
  // Checkers borne off.
  off(side) { let n = 15; for (let i = 0; i < 25; i++) n -= this.pts[side][i]; return n; }
  // The pip count: how far the side still has to travel.
  pips(side) { let n = 0; for (let i = 0; i < 25; i++) n += this.pts[side][i] * (i + 1); return n; }
  key() { return `${this.turn}:${this.pts[1].join(',')}:${this.pts[2].join(',')}`; }
}

// null while the game goes on; otherwise the winner and 1 (single), 2 (gammon)
// or 3 (backgammon: the loser has borne none off and still has a checker on
// the bar or in the winner's home board).
export function outcome(pos) {
  for (const winner of [1, 2]) {
    if (pos.off(winner) < 15) continue;
    const loser = opp(winner), l = pos.pts[loser];
    if (pos.off(loser) > 0) return { winner, mult: 1 };
    let far = l[BAR];
    for (let i = 18; i < 24; i++) far += l[i];
    return { winner, mult: far ? 3 : 2 };
  }
  return null;
}

// ------------------------------------------------------------------ position ids

// GNU Backgammon's Position ID (PositionID in positionid.c): for the side to
// move and then the other side, each point from 1 to 24 and the bar as that
// many 1 bits and a 0; 80 bits, least significant first, as base64 without padding.
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function positionId(pos) {
  const bytes = new Uint8Array(10);
  let bit = 0;
  for (const side of [pos.turn, opp(pos.turn)]) {
    for (let i = 0; i < 25; i++) {
      for (let k = 0; k < pos.pts[side][i]; k++, bit++) bytes[bit >> 3] |= 1 << (bit & 7);
      bit++;
    }
  }
  let s = '';
  for (let i = 0; i < 9; i += 3) {
    const a = bytes[i], b = bytes[i + 1], c = bytes[i + 2];
    s += B64[a >> 2] + B64[((a & 3) << 4) | (b >> 4)] + B64[((b & 15) << 2) | (c >> 6)] + B64[c & 63];
  }
  const a = bytes[9];
  return s + B64[a >> 2] + B64[(a & 3) << 4];
}

export function fromPositionId(id, turn = 1) {
  if (!/^[A-Za-z0-9+/]{14}$/.test(id)) throw new Error(`"${id}" isn't a position id`);
  const v = [...id].map(ch => B64.indexOf(ch));
  const bytes = new Uint8Array(10);
  for (let i = 0, j = 0; i < 9; i += 3, j += 4) {
    bytes[i] = (v[j] << 2) | (v[j + 1] >> 4);
    bytes[i + 1] = ((v[j + 1] & 15) << 4) | (v[j + 2] >> 2);
    bytes[i + 2] = ((v[j + 2] & 3) << 6) | v[j + 3];
  }
  bytes[9] = (v[12] << 2) | (v[13] >> 4);
  const pos = new Position();
  pos.turn = turn;
  let side = turn, i = 0;
  for (let bit = 0; bit < 80 && i < 25; bit++) {
    if (bytes[bit >> 3] & (1 << (bit & 7))) pos.pts[side][i]++;
    else if (++i === 25 && side === turn) { side = opp(turn); i = 0; }
  }
  if (pos.off(1) < 0 || pos.off(2) < 0) throw new Error(`"${id}" has too many checkers`);
  return pos;
}

// ------------------------------------------------------------------ legal plays

const NONE = -2;

// Where a checker on `from` lands with `die`: a point, OFF, or NONE.
function target(me, them, from, die) {
  if (!me[from]) return NONE;
  if (me[BAR] && from !== BAR) return NONE;           // enter from the bar first
  const to = from - die;
  if (to >= 0) return them[23 - to] >= 2 ? NONE : to; // a point held by the other side is closed
  for (let i = 6; i < 25; i++) if (me[i]) return NONE; // bearing off needs every checker home
  if (to === -1) return OFF;                           // an exact roll
  for (let i = from + 1; i < 6; i++) if (me[i]) return NONE; // a bigger die: only from the highest point
  return OFF;
}

function walk(me, them, dice, k, steps, out, ordered, maxFrom) {
  let moved = false;
  if (k < dice.length) {
    const die = dice[k];
    for (let from = maxFrom; from >= 0; from--) {
      const to = target(me, them, from, die);
      if (to === NONE) continue;
      const hit = to >= 0 && them[23 - to] === 1;
      me[from]--;
      if (to >= 0) me[to]++;
      if (hit) { them[23 - to] = 0; them[BAR]++; }
      steps.push({ from, to, die, hit });
      walk(me, them, dice, k + 1, steps, out, ordered, ordered ? from : BAR);
      steps.pop();
      if (hit) { them[BAR]--; them[23 - to] = 1; }
      if (to >= 0) me[to]--;
      me[from]++;
      moved = true;
    }
  }
  if (!moved) out.push({ steps: steps.slice(), me: me.slice(), opp: them.slice() });
}

// Every maximal sequence of steps the side to move may make with the roll.
// With doubles and `ordered`, checkers move from the highest point down, which
// reaches every position once per distinct set of steps instead of once per order.
export function sequences(pos, dice, ordered = true) {
  const me = pos.pts[pos.turn].slice(), them = pos.pts[opp(pos.turn)].slice();
  const [a, b] = dice;
  let out = [];
  if (a === b) walk(me, them, [a, a, a, a], 0, [], out, ordered, BAR);
  else { walk(me, them, [a, b], 0, [], out, false, BAR); walk(me, them, [b, a], 0, [], out, false, BAR); }
  // As many dice as possible must be played...
  const most = out.reduce((m, s) => Math.max(m, s.steps.length), 0);
  out = out.filter(s => s.steps.length === most);
  // ...and when only one can be, the higher one if there's a choice.
  if (a !== b && most === 1) {
    const hi = Math.max(a, b);
    if (out.some(s => s.steps[0].die === hi)) out = out.filter(s => s.steps[0].die === hi);
  }
  return out;
}

// The distinct plays: one per resulting position, with the turn passed on.
export function legalPlays(pos, dice) {
  const seen = new Set(), plays = [];
  for (const s of sequences(pos, dice, true)) {
    const key = s.me.join(',') + ':' + s.opp.join(',');
    if (seen.has(key)) continue;
    seen.add(key);
    const next = new Position();
    next.pts[pos.turn].set(s.me); next.pts[opp(pos.turn)].set(s.opp);
    next.turn = opp(pos.turn);
    next.cube = { ...pos.cube };
    plays.push({ steps: s.steps, pos: next });
  }
  return plays;
}

// The position after some of a turn's steps; the turn stays with the mover.
export function applySteps(pos, steps) {
  const p = pos.clone(), me = p.pts[p.turn], them = p.pts[opp(p.turn)];
  for (const s of steps) {
    me[s.from]--;
    if (s.to >= 0) me[s.to]++;
    if (s.hit) { them[23 - s.to] = 0; them[BAR]++; }
  }
  return p;
}
