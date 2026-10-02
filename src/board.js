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

// GNU Backgammon's Position ID (PositionID in positionid.c): for the other
// side (the one not on roll) and then the side to move, each point from 1 to 24 and the bar as that
// many 1 bits and a 0; 80 bits, least significant first, as base64 without padding.
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function positionId(pos) {
  const bytes = new Uint8Array(10);
  let bit = 0;
  for (const side of [opp(pos.turn), pos.turn]) {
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
  let side = opp(turn), i = 0;
  for (let bit = 0; bit < 80 && i < 25; bit++) {
    if (bytes[bit >> 3] & (1 << (bit & 7))) pos.pts[side][i]++;
    else if (++i === 25 && side === opp(turn)) { side = turn; i = 0; }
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

// ------------------------------------------------------------------ partial plays

const sameStep = (a, b) => a.from === b.from && a.to === b.to && a.die === b.die;
const startsWith = (seq, done) => done.every((s, i) => seq.steps[i] && sameStep(seq.steps[i], s));

// What can follow the steps already made this turn. Only steps that are part
// of some full legal play are offered, so a die is never stranded.
export function stepsFrom(pos, dice, done) {
  const seqs = sequences(pos, dice, false).filter(s => startsWith(s, done));
  const next = [];
  let complete = false;
  for (const s of seqs) {
    if (s.steps.length === done.length) { complete = true; continue; }
    const step = s.steps[done.length];
    if (!next.some(n => sameStep(n, step))) next.push(step);
  }
  return { next, complete, undoable: done.length > 0 };
}

// Everywhere the checker on `from` can get to now, moving it alone with one
// die or more. Shorter paths first; among equals the lower die first.
export function destinations(pos, dice, done, from) {
  const seqs = sequences(pos, dice, false).filter(s => startsWith(s, done));
  const found = [];
  for (const s of seqs) {
    const path = [];
    let at = from;
    for (let i = done.length; i < s.steps.length && s.steps[i].from === at && at !== OFF; i++) {
      path.push(s.steps[i]);
      at = s.steps[i].to;
      const have = found.find(f => f.to === at);
      const better = !have || path.length < have.path.length || (path.length === have.path.length && path[0].die < have.path[0].die);
      if (better) { if (have) found.splice(found.indexOf(have), 1); found.push({ to: at, path: path.slice() }); }
    }
  }
  return found.sort((a, b) => a.path.length - b.path.length || b.to - a.to);
}

// ------------------------------------------------------------------ notation

const ptName = i => i === BAR ? 'bar' : i === OFF ? 'off' : String(i + 1);
const stepText = s => `${ptName(s.from)}/${ptName(s.to)}${s.hit ? '*' : ''}`;

// "24/18 13/10", from the highest point down, equal steps as "(2)".
export function formatPlay(steps) {
  if (!steps.length) return 'no play';
  const sorted = steps.slice().sort((a, b) => b.from - a.from || b.to - a.to);
  const out = [];
  for (const s of sorted) {
    const t = stepText(s), last = out[out.length - 1];
    if (last && last.t === t) last.n++; else out.push({ t, n: 1 });
  }
  return out.map(o => o.n > 1 ? `${o.t}(${o.n})` : o.t).join(' ');
}

// Reads a play as text and finds it among the legal plays of the roll.
// A play is matched by where its checkers end up, so "24/13" and
// "24/18 18/13" are the same, and by the points where it hits: the points
// marked "*" ("13/12*/9", "bar/22*/18"). Plays with the same net movement can
// differ only in what they hit. With no "*" in the text, the quiet play wins
// if there is one; if every play of that movement hits, the text is ambiguous
// (null) unless exactly one play has it. Anything unreadable is null.
export function parsePlay(text, pos, dice) {
  const tokens = text.toLowerCase().replace(/,/g, ' ').trim().split(/\s+/).filter(Boolean);
  const noPlay = tokens.length === 1 ? /^(no|none|pass|-)$/.test(tokens[0]) : tokens.length === 2 && tokens[0] === 'no' && tokens[1] === 'play';
  if (noPlay) tokens.length = 0;
  else if (!tokens.length) return null;
  const moves = [], marked = new Set();
  for (const t of tokens) {
    const m = /^((?:bar|\d{1,2})(?:\/(?:bar|off|\d{1,2})\*?)+)(?:\(([1-9])\))?$/.exec(t);
    if (!m) return null;
    const names = m[1].split('/');
    const pts = names.map(x => { x = x.replace('*', ''); return x === 'bar' ? BAR : x === 'off' ? OFF : +x - 1; });
    if (pts.some((x, k) => x !== OFF && (x < 0 || x > BAR || (x === BAR && k > 0)))) return null;
    names.forEach((x, k) => { if (x.endsWith('*')) marked.add(pts[k]); });
    for (let n = +(m[2] || 1); n > 0; n--) moves.push([pts[0], pts[pts.length - 1]]);
  }
  // The checkers' net movement: +1 where one arrives, -1 where one leaves.
  const net = list => {
    const d = new Map();
    for (const [from, to] of list) { d.set(from, (d.get(from) || 0) - 1); d.set(to, (d.get(to) || 0) + 1); }
    return [...d].filter(([, v]) => v).sort((a, b) => a[0] - b[0]).join(';');
  };
  const want = net(moves);
  const same = legalPlays(pos, dice).filter(p => net(p.steps.map(s => [s.from, s.to])) === want);
  const hits = p => p.steps.filter(s => s.hit).map(s => s.to);
  if (marked.size) return same.find(p => { const h = hits(p); return h.length === marked.size && h.every(x => marked.has(x)); }) || null;
  return same.find(p => !hits(p).length) || (same.length === 1 ? same[0] : null);
}
