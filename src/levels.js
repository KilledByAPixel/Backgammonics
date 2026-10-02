// AI strength levels. Every level plays with the same engine; weaker ones read
// fewer plies, choose among their options more loosely (`temp`, in equity: a
// play that much worse is e times less likely), and now and then (`miss`) make
// a typical beginner's play instead: hitting whenever they can, or running the
// back checkers. The cube habits (`cubeNoise`, `cubeBias`, `doubles`) are
// starting values, to be tuned in self-play (tools/levels.js).
import { legalPlays } from './board.js';

// Pebble and Seedling never double, but they still answer a double; their
// cubeNoise and cubeBias (0.4 and 0.3) are used only for that, and the level
// table shows a dash for them.
export const LEVELS = [
  { name: 'Pebble', blurb: 'Just learned the rules. Hits when it can and runs when it cannot.', plies: 0, temp: 0.30, miss: 0.50, cubeNoise: 0.4, cubeBias: 0.3, doubles: false },
  { name: 'Seedling', blurb: 'Plays sensible-looking moves, but misses a lot.', plies: 0, temp: 0.18, miss: 0.27, cubeNoise: 0.4, cubeBias: 0.3, doubles: false },
  { name: 'Sprout', blurb: 'Knows the basics. Still slips, and fumbles the cube.', plies: 0, temp: 0.12, miss: 0.15, cubeNoise: 0.30, cubeBias: 0.25, doubles: true },
  { name: 'Reed', blurb: 'Plays mostly sound moves, but loosely.', plies: 0, temp: 0.08, miss: 0.08, cubeNoise: 0.20, cubeBias: 0.15, doubles: true },
  { name: 'Stream', blurb: 'Good instincts. Punishes obvious mistakes.', plies: 0, temp: 0.05, miss: 0.03, cubeNoise: 0.12, cubeBias: 0.08, doubles: true },
  { name: 'River', blurb: 'Always plays the move its judgement likes best.', plies: 0, temp: 0, miss: 0, cubeNoise: 0.06, cubeBias: 0.03, doubles: true },
  { name: 'Mountain', blurb: 'Strong. Looks one move ahead.', plies: 1, temp: 0, miss: 0, cubeNoise: 0.03, cubeBias: 0, doubles: true },
  { name: 'Dragon', blurb: 'Very strong. Looks two moves ahead.', plies: 2, temp: 0, miss: 0, cubeNoise: 0, cubeBias: 0, doubles: true },
  { name: 'Phoenix', blurb: 'Extra hard: two moves ahead, with a wider look at the candidates.', plies: 2, wide: true, maxTime: 10000, temp: 0, miss: 0, cubeNoise: 0, cubeBias: 0, doubles: true },
];

// The level ladder: after a game against the AI, one level up for a win
// (outcome 1), one down for a loss (-1), none for a draw (0). step says what
// happened: 'up', 'down', 'same', or 'top' / 'bottom' when the ladder has no
// further to go.
export function nextLevel(level, outcome) {
  if (outcome > 0) return level < LEVELS.length - 1 ? { level: level + 1, step: 'up' } : { level, step: 'top' };
  if (outcome < 0) return level > 0 ? { level: level - 1, step: 'down' } : { level, step: 'bottom' };
  return { level, step: 'same' };
}

// The engine options for a level's play.
export const levelSearch = level => ({ plies: level.plies, wide: !!level.wide, maxTime: level.maxTime || 15000 });

const pick = (list, rand) => list[(rand() * list.length) | 0];

// A beginner's play, by one of two habits at random. The hitter hits as much
// as it can, then leaves the fewest blots. The runner moves its rearmost
// checkers furthest. Ties at random.
export function beginnerPlay(pos, dice, rand = Math.random) {
  const plays = legalPlays(pos, dice);
  if (!plays.length) return [];
  const me = pos.turn;
  // The best of `plays` by a score to maximise.
  const best = score => {
    let top = -Infinity, pool = [];
    for (const p of plays) {
      const s = score(p);
      if (s > top) { top = s; pool = [p]; } else if (s === top) pool.push(p);
    }
    return pick(pool, rand).steps;
  };
  const high = pts => { for (let i = 24; i >= 0; i--) if (pts[i]) return i; return -1; };
  if (rand() < 0.5) {
    return best(p => {
      const mine = p.pos.pts[me];
      let blots = 0;
      for (let i = 0; i < 24; i++) if (mine[i] === 1) blots++;
      return p.steps.filter(s => s.hit).length * 100 - blots;
    });
  }
  const before = high(pos.pts[me]);
  return best(p => {
    // The fall in the highest point, then the two rearmost checkers' pip sum.
    const mine = p.pos.pts[me], rear = [];
    for (let i = 24; i >= 0 && rear.length < 2; i--) for (let n = mine[i]; n > 0 && rear.length < 2; n--) rear.push(i + 1);
    return (before - high(mine)) * 1000 - rear.reduce((a, b) => a + b, 0);
  });
}

// Picks a level's play from the engine's results (a search made with
// levelSearch(level)), or a beginner's play. A roll with no legal play gives [].
export function pickLevelPlay(results, level, pos, dice, rand = Math.random) {
  const plays = results.plays || [];
  if (!plays.length) return [];
  if (level.miss && rand() < level.miss) return beginnerPlay(pos, dice, rand);
  if (!level.temp) return plays[0].steps;
  const best = plays[0].equity;
  const pool = plays.filter(p => p.equity >= best - level.temp * 6);
  const w = pool.map(p => Math.exp((p.equity - best) / level.temp));
  let r = rand() * w.reduce((a, b) => a + b, 0);
  for (let i = 0; i < pool.length; i++) if ((r -= w[i]) <= 0) return pool[i].steps;
  return pool[0].steps;
}

// A zero-mean Gaussian from the supplied generator (Box-Muller), scaled by the level's cubeNoise.
function cubeNoise(level, rand) {
  if (!level.cubeNoise) return 0;
  const u = 1 - rand(), v = rand();
  return level.cubeNoise * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

// Whether a level doubles. `cube` is the pre-roll result's cube decision for the
// side deciding, all three in units of the cube as it stands before the double
// (engine/cube.js cubeVerdict): nd (no double), dt (double, taken: twice the
// doubler's equity on the turned cube), dp = 1 (double, passed).
// Doubling is right when min(dt, dp) >= nd and the position is not too good to
// double; the level sees those equities with noise, and a bias that makes it
// double late.
export function levelDoubles(cube, level, rand = Math.random) {
  if (!level.doubles || !cube || !cube.mayDouble) return false;
  const n = cubeNoise(level, rand);
  return Math.min(cube.dt, 1) - cube.nd + n - (level.cubeBias || 0) > 0 && cube.nd + n <= 1;
}

// Whether a level takes a double: right when dt < dp = 1; the level sees dt
// with noise and a bias that makes it take too much.
export function levelTakes(cube, level, rand = Math.random) {
  return cube.dt + cubeNoise(level, rand) - (level.cubeBias || 0) <= 1;
}
