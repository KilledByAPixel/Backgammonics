// Calibrates the AI levels: plays level a against level b in cubeless games.
// Each seed's dice sequence is played twice, the sides swapped, so luck cancels.
//   node tools/levels.js <a> <b> [games=200] [seed=1]
// a and b are level indexes, or JSON level settings to try out. Prints each
// level's wins, the second level's (b's) share of the games and points per game
// for b (single 1, gammon 2, backgammon 3).
import { Position, opp, applySteps, outcome } from '../src/board.js';
import { rng, rollDice } from '../src/dice.js';
import { Engine } from '../src/engine/engine.js';
import { loadNets, loadBearoff } from './engine-io.js';
import { LEVELS, levelSearch, pickLevelPlay } from '../src/levels.js';

const level = x => /^\d+$/.test(x) ? { ...LEVELS[+x], index: +x } : { name: 'custom', ...JSON.parse(x) };
const [A, B] = process.argv.slice(2, 4).map(level);
const [games = 200, seed0 = 1] = process.argv.slice(4).map(Number);
if (!A || !B || !A.name || !B.name) { console.error('usage: node tools/levels.js <a> <b> [games] [seed]'); process.exit(1); }
const engine = new Engine({ nets: loadNets(), bearoff: loadBearoff() });

// Plays one game; `side1` is the level playing side 1. Returns { winner (1 or 2), mult }.
function play(side1, side2, diceSeed, randSeed) {
  const dice = rng(diceSeed), rand = rng(randSeed), levels = [null, side1, side2];
  let pos = Position.start(1);
  for (let turns = 0; turns < 1000; turns++) {
    const roll = rollDice(dice), lv = levels[pos.turn];
    const job = { pts1: [...pos.pts[1]], pts2: [...pos.pts[2]], turn: pos.turn, cube: { ...pos.cube }, dice: roll };
    // No time limit (the page has one): a seeded measurement must not depend on the machine's speed.
    const steps = pickLevelPlay(engine.run(job, { ...levelSearch(lv), maxTime: Infinity }), lv, pos, roll, rand);
    const next = applySteps(pos, steps);
    next.turn = opp(pos.turn);
    pos = next;
    const o = outcome(pos);
    if (o) return o;
  }
  throw new Error('game did not finish');
}

let winsA = 0, winsB = 0, pointsB = 0;
for (let g = 0; g < games; g++) {
  const seed = seed0 * 1000 + (g >> 1), swapped = g % 2 === 1;
  const o = swapped ? play(B, A, seed, seed + 77) : play(A, B, seed, seed + 77);
  const bSide = swapped ? 1 : 2;
  if (o.winner === bSide) { winsB++; pointsB += o.mult; } else { winsA++; pointsB -= o.mult; }
  if ((g + 1) % 10 === 0) console.error(`${g + 1}/${games} games: ${winsA}-${winsB}`);
}
const name = l => l.index != null ? `${l.index}·${l.name}` : JSON.stringify(l).replace('"name":"custom",', '');
console.log(`${name(A)} vs ${name(B)}: ${winsA}-${winsB} (${name(B)} wins ${(100 * winsB / games).toFixed(0)}% of ${games} games), avg points per game for ${name(B)} ${(pointsB / games).toFixed(2)}`);
