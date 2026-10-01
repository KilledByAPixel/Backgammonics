// Writes test/fixtures/positions.json: positions for the gnubg reference export.
//   node tools/gen-positions.js [count=300] [seed=1]
// Random-ish games (half the moves prefer a hit or a made point) are sampled into
// buckets so the set holds contact, crashed, bar, race and bearoff positions in useful numbers.
// Deterministic for a seed. Each sample is { id, dice }: the position id (the side to
// move is the one gnubg calls the player on roll) and a seeded roll for it.
import fs from 'node:fs';
import { Position, BAR, legalPlays, outcome, positionId } from '../src/board.js';
import { rng, rollDice, openingRoll } from '../src/dice.js';

const count = +(process.argv[2] || 300), seed = +(process.argv[3] || 1);
const rand = rng(seed);

// The back-most checker of a side (bar counts as the highest point), -1 when none are left.
const back = a => { for (let i = BAR; i >= 0; i--) if (a[i]) return i; return -1; };

// Mirrors ClassifyPosition in eval.c (the crashed test is copied from it) closely enough
// to fill the buckets; gnubg's own class is what the fixtures record.
function crashed(b) {
  let tot = 0;
  for (let i = 0; i < 25; i++) tot += b[i];
  if (tot <= 6) return true;
  if (b[0] > 1) return tot <= 6 + b[0] || (1 + tot - (b[0] + b[1]) <= 6 && b[1] > 1);
  return tot <= 6 + (b[1] - 1);
}
function kind(pos) {
  const a = back(pos.pts[1]), b = back(pos.pts[2]);
  if (a + b > 22) return crashed(pos.pts[1]) || crashed(pos.pts[2]) ? 'crashed' : 'contact';
  return a <= 5 && b <= 5 ? 'bearoff' : 'race';
}

// Does the play hit or make a point?
function sharp(pos, play) {
  if (play.steps.some(s => s.hit)) return true;
  const before = pos.pts[pos.turn], after = play.pos.pts[pos.turn];
  for (let i = 0; i < BAR; i++) if (after[i] >= 2 && before[i] < 2) return true;
  return false;
}

function chooseMove(pos, dice) {
  const plays = legalPlays(pos, dice);
  let pool = plays;
  if (rand() < 0.5) {
    const sh = plays.filter(p => sharp(pos, p));
    if (sh.length) pool = sh;
  }
  return pool[(rand() * pool.length) | 0];
}

// Bucket quotas; they sum to the count (scaled when count differs from 300).
const share = { first6: 40, bar: 40, race: 55, bearoff: 45, crashed: 20 };
const quota = {};
let given = 0;
for (const k of Object.keys(share)) { quota[k] = Math.round(share[k] * count / 300); given += quota[k]; }
quota.other = Math.max(0, count - given);

const picked = [], seen = new Set();
const have = { first6: 0, bar: 0, race: 0, bearoff: 0, crashed: 0, other: 0 };

function consider(pos, bucket) {
  if (have[bucket] >= quota[bucket]) return false;
  const id = positionId(pos);
  if (seen.has(id)) return false;
  seen.add(id);
  have[bucket]++;
  picked.push({ id, dice: rollDice(rand) });
  return true;
}

for (let game = 0; game < 100000 && picked.length < count; game++) {
  let pos = Position.start(1);
  const first = openingRoll(rand);
  let dice = first;
  if (first[0] < first[1]) pos.turn = 2;
  const inGame = {};   // at most two samples per bucket from one game
  for (let ply = 0; ply < 400; ply++) {
    // The position at the start of a turn, before the roll.
    if (ply > 0 && !outcome(pos)) {
      const k = kind(pos);
      const use = ply <= 6 ? 'first6'
        : pos.pts[pos.turn][BAR] ? 'bar'
        : k === 'race' || k === 'bearoff' || k === 'crashed' ? k : 'other';
      if ((inGame[use] || 0) < 2 && rand() < 0.35 && consider(pos, use)) inGame[use] = (inGame[use] || 0) + 1;
    }
    pos = chooseMove(pos, dice).pos;
    if (outcome(pos)) break;
    dice = rollDice(rand);
  }
}

const short = Object.keys(quota).filter(k => have[k] < quota[k]);
if (short.length) throw new Error('not enough positions for ' + short.join(', ') + ' ' + JSON.stringify(have));

// The sample order follows the games; shuffle it with the seed so no bucket is clumped.
for (let i = picked.length - 1; i > 0; i--) { const j = (rand() * (i + 1)) | 0; [picked[i], picked[j]] = [picked[j], picked[i]]; }

const out = new URL('../test/fixtures/positions.json', import.meta.url);
fs.mkdirSync(new URL('.', out), { recursive: true });
fs.writeFileSync(out, JSON.stringify({ seed, positions: picked }, null, 1) + '\n');
console.log(`wrote ${picked.length} positions (${JSON.stringify(have)})`);
