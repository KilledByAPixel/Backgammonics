// Soak test of the game record: whole games with the cube between two random
// levels, played through Game as the page plays them (the AI's cube decisions
// by cube-flow.js, its plays by levels.js), with take-backs, branches and the
// odd resignation, every node checked and every game saved and read back.
//   node tools/selfplay.js [games=50] [seed=1]
// Game k has seed `seed + k`, so a failure in game seed 137 is seen again with
// `node tools/selfplay.js 1 137`. Most games are between 0-ply levels (Pebble
// to River); one in ten has Mountain (1-ply) on one side.
// test/soak.test.js runs a short version of the same thing.
import { pathToFileURL } from 'node:url';
import { BAR, OFF, opp, legalPlays, outcome } from '../src/board.js';
import { rng, rollDice, openingRoll } from '../src/dice.js';
import { Game } from '../src/game.js';
import { LEVELS, levelSearch, pickLevelPlay } from '../src/levels.js';
import { aiDoubles, aiTakes } from '../src/cube-flow.js';
import { jobOf } from '../src/coach-queue.js';

const fail = (msg, node) => { throw new Error(`${msg} (${node.kind} node at depth ${node.depth})`); };
const count = pts => { let n = 0; for (let i = 0; i <= BAR; i++) n += pts[i]; return n; };
// The checkers a side has borne off by a node, counted from the plays that led
// to it: not from the position (Position.off is 15 less what is on the board,
// so it could not disagree with the board).
const borneOff = (node, side) => {
  let n = 0;
  for (let x = node; x; x = x.parent) if (x.kind === 'play' && x.side === side) n += x.steps.filter(s => s.to === OFF).length;
  return n;
};

// What must hold at a node, given its parent: the checkers, the cube, the
// turn and the result.
export function checkNode(game, node) {
  const pos = node.pos, before = node.parent;
  // 30 checkers: each side's on the board and the bar, and the ones its plays bore off.
  for (const s of [1, 2]) {
    const on = count(pos.pts[s]), off = borneOff(node, s);
    if (on + off !== 15) fail(`side ${s} has ${on} checkers on the board and ${off} borne off`, node);
  }
  for (let i = 0; i < 24; i++) if (pos.pts[1][i] && pos.pts[2][23 - i]) fail(`both sides are on side 1's ${i + 1}-point`, node);
  const { value, owner } = pos.cube;
  if (![1, 2, 4, 8, 16, 32, 64].includes(value)) fail(`the cube is at ${value}`, node);
  if ((value === 1) !== (owner === 0) || ![0, 1, 2].includes(owner)) fail(`a cube at ${value} is owned by ${owner}`, node);
  if (!game.cubeOn && value !== 1) fail('the cube turned with the cube off', node);

  if (before) {
    const was = before.pos;
    if (node.kind === 'play') {
      const me = node.side, them = opp(me);
      const off = node.steps.filter(s => s.to === OFF).length, hits = node.steps.filter(s => s.hit).length;
      if (was.turn !== me || pos.turn !== them) fail('the turn did not pass with the play', node);
      if (pos.off(me) - was.off(me) !== off) fail(`${off} checkers borne off, but the count went from ${was.off(me)} to ${pos.off(me)}`, node);
      if (count(pos.pts[them]) !== count(was.pts[them])) fail('the other side lost or gained a checker', node);
      if (pos.pts[them][BAR] - was.pts[them][BAR] !== hits) fail(`${hits} hits, but the bar went from ${was.pts[them][BAR]} to ${pos.pts[them][BAR]}`, node);
      if (!legalPlays(was, node.dice).some(p => p.pos.key() === pos.key())) fail('the play is not one of the roll\'s legal plays', node);
    } else {
      for (const s of [1, 2]) for (let i = 0; i <= BAR; i++) if (pos.pts[s][i] !== was.pts[s][i]) fail('checkers moved without a play', node);
      if (before.kind !== 'root' && pos.turn !== was.turn) fail('the turn changed without a play', node);
    }
    // The cube turns only on a take, and goes to the taker.
    if (node.kind === 'take') {
      if (before.kind !== 'double' || node.side !== opp(before.side)) fail('a take does not answer a double', node);
      if (value !== was.cube.value * 2 || owner !== node.side) fail(`after the take the cube is ${value}, owner ${owner}`, node);
    } else if (value !== was.cube.value || owner !== was.cube.owner) fail('the cube changed without a take', node);
    if (node.kind === 'double' && was.cube.owner !== 0 && was.cube.owner !== node.side) fail('a side doubled with the other side\'s cube', node);
  }

  const r = game.result(node), over = node.phase === 'over';
  if (!!r !== over) fail(over ? 'a finished game has no result' : 'an unfinished game has a result', node);
  if (r) {
    if (r.points !== r.mult * r.cube || r.cube !== value) fail(`${r.points} points for ${r.mult} times a cube of ${value}`, node);
    if (node.kind === 'play') {
      const o = outcome(pos);
      if (!o || o.winner !== r.winner || o.mult !== r.mult || pos.off(r.winner) !== 15) fail('the result is not the position\'s', node);
    } else if (r.mult !== 1 || r.winner !== opp(node.side)) fail('a pass or resignation is not one cube to the other side', node);
  } else if (outcome(pos)) fail('a side has borne everything off and the game goes on', node);
}

// Two game trees are the same: kinds, sides, dice, positions, cube, phases, results, in the same order.
export function sameTree(a, b, game, other) {
  const sig = (g, n) => JSON.stringify([n.kind, n.side, n.dice, n.pos.key(), n.pos.cube, n.phase, g.result(n), n.children.length]);
  const todo = [[a, b]];
  while (todo.length) {
    const [x, y] = todo.pop();
    if (sig(game, x) !== sig(other, y)) fail(`read back as ${sig(other, y)}, was ${sig(game, x)}`, x);
    x.children.forEach((c, i) => todo.push([c, y.children[i]]));
  }
}

// One whole game. opts.levels: the level indexes to draw the two sides from.
// Returns what happened; throws (with the saved text so far on err.text) when
// something does not hold.
export function playGame(engine, seed, opts = {}) {
  const pool = opts.levels || [0, 1, 2, 3, 4, 5];
  const dice = rng(seed), rand = rng(seed ^ 0x5bd1e995), odd = rng(seed + 7919);
  const pickLv = () => pool[(odd() * pool.length) | 0];
  const idx = [null, opts.level1 ?? pickLv(), opts.level2 ?? pickLv()], lv = idx.map(i => i == null ? null : LEVELS[i]);
  const game = new Game({ cube: opts.cube !== false });
  const stats = { seed, levels: idx.slice(1), nodes: 0, doubles: 0, takes: 0, passes: 0, resigns: 0, branches: 0, takeBacks: 0, replays: 0, cube: 1, result: null };
  const seen = new Set();
  const check = node => {
    if (seen.has(node)) return node;
    seen.add(node); stats.nodes++;
    checkNode(game, node);
    return node;
  };
  const must = (node, what) => { if (!node) fail(`${what} was refused`, game.current); return check(node); };
  const search = (node, level, extra) => {
    // No time limit (the page has one): a seeded game must be the same game on a slow or busy machine.
    const r = engine.run(jobOf(node), { ...levelSearch(level), maxTime: Infinity, cubeful: game.cubeOn, ...extra });
    if (r.plays ? r.plays.some(p => !Number.isFinite(p.equity)) : !Number.isFinite(r.equity)) fail('the engine gave an equity that is not a number', node);
    return r;
  };

  // One decision from the current node, as the page's AI makes it.
  const advance = () => {
    const node = game.current, side = node.pos.turn;
    if (node.phase === 'opening') return must(game.roll(openingRoll(dice)), 'the opening roll');
    if (node.phase === 'roll') {
      if (odd() < 0.0005) { stats.resigns++; return must(game.resign(side), 'a resignation before the roll'); }
      // The page reads for the cube only when the level doubles at all.
      if (game.canDouble(node) && lv[side].doubles && aiDoubles(search(node, lv[side]), lv[side], rand)) {
        stats.doubles++;
        return must(game.double(), 'a double');
      }
      return must(game.roll(rollDice(dice)), 'a roll');
    }
    if (node.phase === 'answer') {
      // Read as the doubler saw it, before doubling; the taker's level decides.
      const taker = opp(side), takes = aiTakes(search(node.parent, lv[taker]), lv[taker], rand);
      stats[takes ? 'takes' : 'passes']++;
      return must(takes ? game.take() : game.pass(), 'the answer to a double');
    }
    if (odd() < 0.0005) { stats.resigns++; return must(game.resign(side), 'a resignation after the roll'); }
    const steps = pickLevelPlay(search(node, lv[side]), lv[side], node.pos, node.dice, rand);
    return must(game.play(steps), `the play ${JSON.stringify(steps)}`);
  };

  // A different legal play of the roll just played: the first becomes a variation.
  const branch = () => {
    const played = game.current, roll = played.parent;
    const others = legalPlays(roll.pos, roll.dice).filter(p => p.pos.key() !== played.pos.key());
    if (!others.length) return;
    game.undo();
    const next = must(game.play(others[(odd() * others.length) | 0].steps), 'a different play of the same roll');
    if (next === played || next.parent !== roll || roll.children.length < 2) fail('a different play did not make a new branch', next);
    stats.branches++;
  };

  // Take back to the mover's last real decision and make the same decisions
  // again: the record must reuse its nodes and add none.
  const takeBack = () => {
    const end = game.current, target = game.decisionBefore(end, end.side);
    if (!target) return;
    const path = [];
    for (let n = end; n !== target; n = n.parent) path.unshift(n);
    const before = seen.size;
    game.goTo(target);
    for (const n of path) {
      const again = n.kind === 'roll' ? game.roll(n.dice) : n.kind === 'play' ? game.play(n.steps) : n.kind === 'double' ? game.double()
        : n.kind === 'take' ? game.take() : n.kind === 'pass' ? game.pass() : game.resign(n.side);
      if (again !== n) fail('the same decision after a take-back did not reuse its node', n);
    }
    if (game.current !== end || seen.size !== before) fail('a take-back and the same again changed the record', end);
    stats.takeBacks++;
  };

  try {
    let replayed = false;
    for (let guard = 0; ; guard++) {
      if (guard > 5000) fail('the game did not finish', game.current);
      if (!game.isOver()) {
        const node = advance();
        stats.cube = Math.max(stats.cube, node.pos.cube.value);
        if (node.kind === 'play' && !game.isOver()) {
          const r = odd();
          if (r < 0.03) branch(); else if (r < 0.06) takeBack();
        }
        continue;
      }
      if (!stats.result) stats.result = game.result();
      // Once in a while, go back into the finished game and play on from there with new dice.
      if (replayed || odd() > 0.25) break;
      replayed = true;
      const rolls = game.line(game.root).filter(n => n.phase === 'roll');
      if (!rolls.length) break;
      game.goTo(rolls[(odd() * rolls.length) | 0]);
      stats.replays++;
    }

    // Saved and read back: the same text, the same tree, the same results.
    const text = game.toText(), back = Game.fromText(text);
    if (back.toText() !== text) fail('the game read back does not save as the same text', game.root);
    if (back.cubeOn !== game.cubeOn) fail('the cube setting was not read back', game.root);
    sameTree(game.root, back.root, game, back);
    const end = g => { let n = g.root; while (n.children[0]) n = n.children[0]; return g.result(n); };
    if (JSON.stringify(end(back)) !== JSON.stringify(end(game))) fail('the game read back has another result', game.root);
    stats.bytes = text.length;
  } catch (err) {
    err.message = `game seed ${seed} (${LEVELS[idx[1]].name} v ${LEVELS[idx[2]].name}): ${err.message}`;
    try { err.text = game.toText(); } catch { /* the save itself is what broke */ }
    throw err;
  }
  return stats;
}

// `games` games from `seed`. Returns { games: [stats], failures: [Error] }.
export function soak(engine, { games = 50, seed = 1, mountainEvery = 10, cube = true, onGame = null } = {}) {
  const out = { games: [], failures: [] };
  for (let k = 0; k < games; k++) {
    // One game in `mountainEvery` has Mountain (1-ply) on a side picked by the seed.
    const top = mountainEvery && k % mountainEvery === mountainEvery - 1 ? { [(seed + k) % 2 ? 'level1' : 'level2']: 6 } : {};
    try { out.games.push(playGame(engine, seed + k, { cube, ...top })); } catch (err) { out.failures.push(err); }
    if (onGame) onGame(k + 1, out);
  }
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { Engine } = await import('../src/engine/engine.js');
  const { loadNets, loadBearoff } = await import('./engine-io.js');
  const [games = 50, seed = 1] = process.argv.slice(2).map(Number);
  const engine = new Engine({ nets: loadNets(), bearoff: loadBearoff() });
  const started = Date.now();
  const { games: done, failures } = soak(engine, {
    games, seed,
    onGame: (n, o) => { if (n % 10 === 0) console.error(`${n}/${games} games, ${o.failures.length} failed`); },
  });
  const sum = k => done.reduce((a, s) => a + s[k], 0);
  const how = h => done.filter(s => s.result.how === h).length, mult = m => done.filter(s => s.result.how === 'off' && s.result.mult === m).length;
  const cubes = [1, 2, 4, 8, 16, 32, 64].map(v => `${v}: ${done.filter(s => s.cube === v).length}`).join(', ');
  console.log(`${done.length} of ${games} games held (seeds ${seed} to ${seed + games - 1}), ${((Date.now() - started) / 1000).toFixed(0)} s`);
  console.log(`nodes checked ${sum('nodes')}; doubles ${sum('doubles')}, taken ${sum('takes')}, passed ${sum('passes')}; resignations ${sum('resigns')}`);
  console.log(`branches ${sum('branches')}, take-backs replayed ${sum('takeBacks')}, finished games played on from an earlier roll ${sum('replays')}`);
  console.log(`first finish: singles ${mult(1)}, gammons ${mult(2)}, backgammons ${mult(3)}, passed doubles ${how('pass')}, resigned ${how('resign')}`);
  console.log(`highest cube by game: ${cubes}; saved text ${sum('bytes')} bytes in all`);
  for (const err of failures) console.log(`FAILED ${err.message}`);
  if (failures.length) process.exit(1);
}
