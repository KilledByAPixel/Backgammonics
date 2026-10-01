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
