# Backgammon with a Coach Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A browser backgammon game with nine AI levels, a money-play doubling cube, a running session score and a coach that grades and explains every checker play and cube decision.

**Architecture:** A copy of Reversiology with the game-specific modules replaced. Pure rules and game-record modules sit under a DOM app; the engine evaluates positions with GNU Backgammon's neural nets in plain JavaScript inside Web Workers, checked against fixtures exported from desktop gnubg. The coach is pure functions over engine results.

**Tech Stack:** Plain HTML, CSS and ES modules; Web Workers; `node --test`; the dependency-free `tools/build.js` inliner from Reversiology; GitHub Pages. No runtime or dev dependencies.

**Spec:** `docs/superpowers/specs/2026-09-30-backgammon-coach-design.md`. Read it before any task. Where this plan and the spec differ, the plan's "Clarifications" section below wins; anything else is a bug in the plan.

## Global Constraints

- Repo: `C:\dev\claude\backgammon`, branch `build` cut from `master`. One commit per task at least. Commit messages end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Licence GPL-3.0-only. Every file ported from gnubg names its source function in a comment above the block.
- No npm dependencies. Node 22. Tests: `node --test test/*.test.js` (a bare directory is rejected by Node 22).
- `tools/build.js` inlines modules by regex. In `src/`, use only single-line `import { a, b } from './x.js';` and `export function|class|const|let` or `export { a, b };`. No default exports, no `import *`, no multi-line import lists, no dynamic `import()`.
- The app's name appears in code once: `export const APP_NAME = 'Backgammon';` in `src/name.js`. `index.html`, README and `package.json` use the same working name and are the only other places.
- Sides are `1` and `2`. Cube owner is `0` (centred), `1` or `2`. Plies are numbered as gnubg does (0-ply = the net alone).
- All engine equities are from the point of view of the side to move, normalised to a cube of 1.
- For JavaScript longer than one line run from the shell, write a script file and run it; do not use `node -e`.
- Dev server: `node serve.js 8135` (launch name `gammon`). Browser checks go through `window.gammon` hooks and `read_page`/`javascript_tool`, never through screenshots alone: a hidden preview pane pauses animation and times out screenshots.
- Grade labels and colours: Best move `#2f9e61`, Good `#4f9fd6`, Inaccuracy `#d9b43a`, Mistake `#e07b2c`, Blunder `#d2413a`.
- Grade thresholds in equity lost: ≤ 0 best, ≤ 0.02 good, ≤ 0.05 inaccuracy, ≤ 0.10 mistake, above blunder; a win-chance loss ≥ 0.10 is never less than mistake.
- Progress log: append to `docs/progress.md` after every task: what was done, test count, anything that deviated. The gate numbers of Task 11 go there.

## Clarifications to the spec

1. **Pruning nets** are converted and shipped in the weights file but used only if the Task 11 speed gate needs them. Fixtures are exported from gnubg with pruning off, so results compare like with like.
2. **Cube fixtures.** Our cube decision applies gnubg's money formula (`Cl2CfMoney`) to cubeless outputs read at n-ply. gnubg's own n-ply cubeful read recurses over cube states and differs slightly. So: at 0-ply the three cube equities must match gnubg to 1e-3 in every fixture; at 2-ply the verdict must match wherever gnubg's nearest two equities are more than 0.03 apart, and the agreement rate over all fixtures is recorded.
3. **Luck** is measured with 0-ply look-ahead for every roll (`equity of the best play for this roll − average over all 36 rolls`), whatever the coach depth, so a game's luck and skill add up.
4. **Cube cap:** the cube stops at 64; no double is offered beyond it.

## Review Focus

Inputs the spec implies but does not spell out, most likely first. Each has a test in the task named.

1. **A roll with no legal play, several turns running** (on the bar against a closed board). The turn passes by itself, the coach grades nothing, luck is still recorded, take-back skips over it. Task 12 (record), Task 16 (flow).
2. **Take-back or New game while the AI or coach is thinking.** The pending search is cancelled and its late answer is ignored; no move appears on the new position. Task 16.
3. **A stale or broken saved game** in `localStorage` (old version, truncated text, cube value that is not a power of two). It is discarded with a message and the app starts a new game. Task 13, Task 16.
4. **Double-activation of Done, Roll or Double** (double click, Enter held down, click during the AI's animation). Each acts once; clicks on the board during the AI's animation do nothing. Task 16, Task 21.
5. **Weights or bearoff file missing or cut short.** The game stays playable with the pip-count fallback and the coach card says the coach is off. Task 11.

## File Structure

```
index.html, style.css, serve.js, package.json, LICENSE, README.md, THIRD_PARTY_NOTICES.txt
src/
  name.js            APP_NAME
  dice.js            the 21 rolls, seeded rng, rollDice, openingRoll
  board.js           Position, legal plays, partial plays, outcome, position id, notation
  game.js            GameNode, Game (decision tree), result, text save/load
  session.js         running score: load, save, add, reset
  engine/weights.js  unpack nets file, gunzip
  engine/inputs.js   gnubg input encoding (ported)
  engine/net.js      forward pass
  engine/classify.js position class, sanity pass
  engine/bearoff.js  one-sided bearoff table lookup
  engine/eval.js     Evaluator: 0-ply outputs, equity, invert
  engine/search.js   n-ply look-ahead, move filter
  engine/cube.js     cube efficiency, money cubeful equity, cube decision
  engine/engine.js   Engine.analyze (generator) and Engine.run
  engine-worker.js   worker around Engine (from Reversiology)
  engine-client.js   Engine and EnginePool handles (from Reversiology)
  levels.js          LEVELS, level picks for plays and the cube
  coach.js           grades, luck, hints, key moments, stake line
  concepts.js        shots, made points, primes, pip lead, contact
  explain.js         facts comparing a play with the best play; cube facts
  wording.js         facts to sentences, by coach level
  view.js            SVG board
  access.js          point readouts and phrases for screen readers
  announce.js, graph.js, sound.js, zzfx.js   kept from Reversiology
  app.js             page logic
weights/nets.bin.gz, weights/bearoff.bin.gz
tools/  convert-weights.js, gen-bearoff.js, gen-positions.js, gnubg-fixtures.js,
        engine-io.js, bench.js, levels.js, selfplay.js, build.js
test/   one *.test.js per src module, fixtures/
docs/progress.md, docs/morning-notes.md
```

`app.js` will be large, as it is in both sibling apps; that is the established pattern and is kept. Everything testable without a DOM lives outside it.

---

## Task 0: Prerequisites (needs Frank)

Nothing is built until these are answered. They are the only human gates in the plan.

- [ ] **Step 1:** Confirm with Frank that GNU Backgammon for Windows may be installed (the installer from https://www.gnu.org/software/gnubg/ includes `gnubg-cli.exe`), or that he has installed it. Record the path to `gnubg-cli.exe` in `docs/progress.md`.
- [ ] **Step 2:** Confirm that the gnubg source may be cloned to `C:\dev\claude\backgammon\local\gnubg-src` (`git clone --depth 1 https://git.savannah.gnu.org/git/gnubg.git`). `local/` is git-ignored. The source supplies `gnubg.weights` and the functions to port.
- [ ] **Step 3:** Ask whether LLVM (clang and lld) may be installed if, and only if, the Task 11 gate calls for the WASM fallback. Record the answer; do not install now.

## Task 1: Scaffold from Reversiology

**Files:**
- Create: everything listed below, in `C:\dev\claude\backgammon`
- Test: `test/build.test.js`

**Interfaces:**
- Produces: a repo where `npm test` passes and `node serve.js 8135` serves a page; `src/name.js` exporting `APP_NAME`.

- [ ] **Step 1: Branch and copy.**

```bash
cd /c/dev/claude/backgammon && git checkout -b build
git -C /c/dev/claude/yomi_trailers/apps/reversiology archive upstream/main | tar -x -C /c/dev/claude/backgammon
cp /c/dev/claude/go_dojo/serve.js /c/dev/claude/backgammon/serve.js
```

Confirm `git -C /c/dev/claude/yomi_trailers/apps/reversiology rev-parse upstream/main` starts with `50e294c`; if upstream has moved on, use the newer commit and note it in `docs/progress.md`.

- [ ] **Step 2: Remove what does not carry over.**

```bash
cd /c/dev/claude/backgammon
git rm -q -r --cached . 2>/dev/null; rm -rf src/engine weights src/openings.js src/puzzle.js src/puzzles.js \
  test/fixtures test/engine.test.js test/wasm.test.js test/puzzle.test.js test/coach.test.js test/game.test.js test/graph.test.js \
  tools/build-wasm.sh tools/convert-edax.js tools/edax-match.js tools/ffo.js tools/gen-openings.js tools/gen-positions.js \
  tools/gen-puzzles.js tools/weights-io.js tools/winrate.js tools/explain-demo.js tools/bench.js tools/levels.js \
  screenshot.png social.jpg
```

Keep `src/board.js`, `game.js`, `coach.js`, `levels.js`, `explain.js`, `wording.js`, `concepts.js`, `view.js`, `access.js`, `app.js` for now as reference; each is replaced by the task that owns it. Move them to `local/reversi-ref/` so they are out of the build and out of git:

```bash
mkdir -p local/reversi-ref && mv src/board.js src/game.js src/coach.js src/levels.js src/explain.js src/wording.js src/concepts.js src/view.js src/access.js src/app.js local/reversi-ref/
cp index.html style.css local/reversi-ref/
printf 'node_modules\ndist\nlocal\n' > .gitignore
```

- [ ] **Step 3: Name, package and a stub page.**

`src/name.js`:

```js
// The app's name, in one place: the public name isn't chosen yet.
export const APP_NAME = 'Backgammon';
```

`package.json`:

```json
{
  "name": "backgammon",
  "license": "GPL-3.0-only",
  "version": "0.1.0",
  "description": "Learn backgammon by playing: an opponent at your level and a coach that grades and explains every move.",
  "type": "module",
  "private": true,
  "scripts": {
    "test": "node --test test/*.test.js",
    "build": "node tools/build.js"
  }
}
```

`src/app.js` (stub until Task 16):

```js
// Page logic. Filled in by later tasks.
import { APP_NAME } from './name.js';

document.title = `${APP_NAME} · Learn backgammon`;
```

In `index.html`: replace every "Reversiology" and "Reversi" with the working name "Backgammon", drop the trailer script tag, the Puzzles button, the opening div, the handicap fieldset and the Learn section's contents (leave an empty `<section class="card learn"><h2>Learn</h2></section>`), and point the icon links at the existing PNGs. Remove the `og:image`/`twitter:image` tags (there is no share image yet). Leave the layout, cards and ids otherwise as they are.

- [ ] **Step 4: Build tool and test.** In `tools/build.js` change the weights list from `weights/eval.bin.gz` and `engine/core.wasm` to nothing for now (Task 11 adds `weights/nets.bin.gz` and `weights/bearoff.bin.gz`), the zip name to `backgammon.zip`, and the version meta name to `app-version`. In `test/build.test.js` remove the three assertions about `weights/eval.bin.gz`, `engine/core.wasm` and `social.jpg`, change the temp-dir prefix to `backgammon-build-`, the meta name to `app-version` and the zip name to `backgammon.zip`. Until Task 11 the worker has no engine to import: make `src/engine-worker.js` a one-line stub `self.onmessage = () => {};` and keep the original in `local/reversi-ref/`.

- [ ] **Step 5: Run.** `npm test` → build tests pass. Add to `C:\dev\claude\.claude\launch.json` a configuration `{ "name": "gammon", "runtimeExecutable": "node", "runtimeArgs": ["backgammon/serve.js", "8135"], "port": 8135 }`, start it with `preview_start`, and confirm with `read_console_messages` that the page loads with no errors.

- [ ] **Step 6: Commit.** `git add -A && git commit -m "Scaffold from Reversiology 50e294c: shared modules, build and page shell"`.

---

# Milestone 1: Engine

## Task 2: Dice and the position

**Files:**
- Create: `src/dice.js`, `src/board.js`
- Test: `test/dice.test.js`, `test/board.test.js`

**Interfaces:**
- Produces:
  - `ROLLS`: 21 `{ d1, d2, weight }`, `d1 >= d2`, weight 1 for doubles else 2.
  - `rng(seed)` → `() => number` in [0, 1); `rollDice(rand?)` → `[d1, d2]`; `openingRoll(rand?)` → `[a, b]` with `a !== b` (a is side 1's die).
  - `BAR = 24`, `OFF = -1`, `opp(side)`.
  - `class Position { pts, turn, cube; clone(); off(side); pips(side); key(); static start(turn = 1) }` where `pts[1]`, `pts[2]` are `Uint8Array(25)` from each side's own view (index 0 = its 1-point, 24 = bar) and `cube = { value, owner }`.
  - `outcome(pos)` → `null | { winner, mult }`.
  - `positionId(pos)` → 14-character gnubg Position ID; `fromPositionId(id, turn = 1)` → `Position`.

- [ ] **Step 1: Write the failing tests.**

`test/dice.test.js`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ROLLS, rng, rollDice, openingRoll } from '../src/dice.js';

test('21 rolls weighing 36', () => {
  assert.equal(ROLLS.length, 21);
  assert.equal(ROLLS.reduce((a, r) => a + r.weight, 0), 36);
  assert.ok(ROLLS.every(r => r.d1 >= r.d2 && r.weight === (r.d1 === r.d2 ? 1 : 2)));
});

test('a seeded generator repeats, and dice are 1 to 6', () => {
  const a = rng(7), b = rng(7);
  for (let i = 0; i < 200; i++) {
    const [x, y] = rollDice(a);
    assert.deepEqual([x, y], rollDice(b));
    assert.ok(x >= 1 && x <= 6 && y >= 1 && y <= 6);
  }
});

test('the opening roll is never a double', () => {
  const r = rng(3);
  for (let i = 0; i < 200; i++) { const [a, b] = openingRoll(r); assert.notEqual(a, b); }
});

test('unseeded dice are fair enough', () => {
  const n = Array(7).fill(0);
  for (let i = 0; i < 6000; i++) { const [a, b] = rollDice(); n[a]++; n[b]++; }
  for (let d = 1; d <= 6; d++) assert.ok(n[d] > 1700 && n[d] < 2300, `die ${d}: ${n[d]}`);
});
```

`test/board.test.js`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Position, BAR, outcome, positionId, fromPositionId } from '../src/board.js';

// Builds a position from { point: count } maps in each side's own numbering (1-24, 'bar').
export function setup(mine, theirs, turn = 1) {
  const p = new Position();
  p.turn = turn;
  const fill = (side, map) => { for (const [k, n] of Object.entries(map)) p.pts[side][k === 'bar' ? BAR : +k - 1] = n; };
  fill(turn, mine); fill(3 - turn, theirs);
  return p;
}

test('the start position', () => {
  const p = Position.start();
  for (const s of [1, 2]) {
    assert.deepEqual([p.pts[s][5], p.pts[s][7], p.pts[s][12], p.pts[s][23]], [5, 3, 5, 2]);
    assert.equal(p.pips(s), 167);
    assert.equal(p.off(s), 0);
  }
  assert.deepEqual(p.cube, { value: 1, owner: 0 });
  assert.equal(positionId(p), '4HPwATDgc/ABMA');
});

test('position ids round-trip', () => {
  const p = setup({ 6: 4, 5: 3, 3: 2, bar: 1 }, { 24: 2, 13: 5, 6: 5, 1: 3 });
  const q = fromPositionId(positionId(p), 1);
  assert.deepEqual([...q.pts[1]], [...p.pts[1]]);
  assert.deepEqual([...q.pts[2]], [...p.pts[2]]);
});

test('clone is independent', () => {
  const p = Position.start(), q = p.clone();
  q.pts[1][5] = 0; q.cube.value = 2;
  assert.equal(p.pts[1][5], 5);
  assert.equal(p.cube.value, 1);
});

test('outcomes: single, gammon, backgammon', () => {
  assert.equal(outcome(Position.start()), null);
  assert.deepEqual(outcome(setup({}, { 4: 3 })), { winner: 1, mult: 1 }, 'loser has borne off');
  assert.deepEqual(outcome(setup({}, { 4: 15 })), { winner: 1, mult: 2 }, 'loser has none off');
  assert.deepEqual(outcome(setup({}, { 4: 14, 20: 1 })), { winner: 1, mult: 3 }, 'loser in the winner\'s home board');
  assert.deepEqual(outcome(setup({}, { 4: 14, bar: 1 })), { winner: 1, mult: 3 }, 'loser on the bar');
  assert.deepEqual(outcome(setup({ 4: 15 }, {}, 1)), { winner: 2, mult: 2 });
});
```

- [ ] **Step 2: Run** `node --test test/dice.test.js test/board.test.js` → fails, modules missing.

- [ ] **Step 3: Implement.**

`src/dice.js`:

```js
// Dice: the 21 distinct rolls with their weights, and where rolls come from.

export const ROLLS = [];
for (let d1 = 1; d1 <= 6; d1++) for (let d2 = 1; d2 <= d1; d2++) ROLLS.push({ d1, d2, weight: d1 === d2 ? 1 : 2 });

// A repeatable generator for tests and tools (xorshift32).
export function rng(seed = 1) {
  let s = seed | 0 || 1;
  return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; };
}

// The page's dice: the browser's own randomness, never a seeded generator.
const fair = () => {
  const b = new Uint32Array(1);
  globalThis.crypto.getRandomValues(b);
  return b[0] / 4294967296;
};

const die = rand => 1 + ((rand() * 6) | 0);
export function rollDice(rand = fair) { return [die(rand), die(rand)]; }

// Each side rolls one die; ties roll again. The first die is side 1's.
export function openingRoll(rand = fair) {
  for (;;) { const r = rollDice(rand); if (r[0] !== r[1]) return r; }
}
```

`src/board.js` (first part; Tasks 3 and 4 add to it):

```js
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
```

Which side the ID lists first is settled by Task 6: its test checks an asymmetric ID exported from gnubg. If that test fails, swap the order in both functions here (one line each) and say so in `docs/progress.md`.

- [ ] **Step 4: Run** the two test files → pass.
- [ ] **Step 5: Commit** `Dice and the position: start, pips, outcome, position ids`.

## Task 3: Legal plays

**Files:**
- Modify: `src/board.js`
- Test: `test/plays.test.js`

**Interfaces:**
- Consumes: `Position`, `BAR`, `OFF`, `opp`.
- Produces:
  - A step is `{ from, to, die, hit }` in the mover's numbering (`from` 0–24, `to` 0–23 or `OFF`).
  - `sequences(pos, dice, ordered)` → `[{ steps, me, opp }]`: every maximal legal sequence of steps for the side to move, after the "use both dice / the higher die" rules. `ordered` true skips re-orderings of doubles.
  - `legalPlays(pos, dice)` → `[{ steps, pos }]`: one entry per distinct resulting position, never empty (a roll that can't be played gives one entry with no steps). Each `pos` has the turn passed to the other side.
  - `applySteps(pos, steps)` → a new `Position` with the steps made and the turn unchanged.

- [ ] **Step 1: Write the failing tests** (`test/plays.test.js`):

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Position, BAR, OFF, legalPlays, sequences, applySteps } from '../src/board.js';
import { ROLLS } from '../src/dice.js';
import { setup } from './board.test.js';

const lists = (pos, dice) => legalPlays(pos, dice).map(p => p.steps.map(s => `${s.from === BAR ? 'bar' : s.from + 1}/${s.to === OFF ? 'off' : s.to + 1}${s.hit ? '*' : ''}`).join(' '));

test('every opening roll can be played in full, and passes the turn', () => {
  for (const { d1, d2 } of ROLLS) {
    const plays = legalPlays(Position.start(), [d1, d2]);
    assert.ok(plays.length > 1, `${d1}${d2}`);
    for (const p of plays) {
      assert.equal(p.steps.length, d1 === d2 ? 4 : 2, `${d1}${d2}`);
      assert.equal(p.pos.turn, 2);
      assert.equal(p.pos.pips(1), 167 - (d1 === d2 ? 4 * d1 : d1 + d2));
    }
    assert.equal(new Set(plays.map(p => p.pos.key())).size, plays.length, 'no position twice');
  }
});

test('a checker on the bar must enter first, and a closed point blocks it', () => {
  const p = setup({ bar: 1, 6: 14 }, { 4: 2, 6: 2 });       // their 4 and 6 are my 21 and 19
  const out = lists(p, [4, 3]);
  assert.ok(out.every(s => s.startsWith('bar/22')), out.join(' | '));   // the 4 (bar/21) is blocked
  assert.deepEqual(lists(setup({ bar: 1, 6: 14 }, { 4: 2, 3: 2 }), [4, 3]), [''], 'both entry points closed: no play');
});

test('both dice must be used when some play uses both', () => {
  // One checker left to run: 6 then 5 works only in one order.
  const p = setup({ 24: 1, 1: 14 }, { 7: 2 });               // their 7 is my 18: the 6 first is blocked
  assert.deepEqual(lists(p, [6, 5]), ['24/19 19/13']);
});

test('when only one die can be played, it must be the higher if either can', () => {
  const p = setup({ 24: 1, 1: 14 }, { 12: 2 });              // their 12 is my 13: 24/18/13 and 24/19/13 both blocked
  assert.deepEqual(lists(p, [6, 5]), ['24/18']);
});

test('a die that can be played alone is played when the other can\'t be', () => {
  const p = setup({ 24: 1, 1: 14 }, { 7: 2, 8: 2, 12: 2 });  // 6 blocked (18), 5 to 19 open, then 6 from 19 blocked (13)
  assert.deepEqual(lists(p, [6, 5]), ['24/19']);
});

test('doubles play four, or as many as can be played', () => {
  assert.ok(legalPlays(Position.start(), [3, 3]).every(p => p.steps.length === 4));
  const p = setup({ 24: 2, 1: 13 }, { 16: 2 });              // their 16 is my 9: 24/19/14 then blocked
  assert.deepEqual(lists(p, [5, 5]), ['24/19 24/19 19/14 19/14'], 'each goes 24/19/14, then the 9-point is closed');
});

test('hitting sends the blot to the bar', () => {
  const p = setup({ 8: 2, 6: 13 }, { 20: 1, 1: 14 });        // their 20 is my 5
  const hit = legalPlays(p, [3, 1]).find(x => x.steps.some(s => s.hit));
  assert.ok(hit);
  assert.equal(hit.pos.pts[2][BAR], 1);
  assert.equal(hit.pos.pts[2][19], 0);
});

test('bearing off: only with every checker home', () => {
  const p = setup({ 7: 1, 6: 2, 1: 12 }, { 1: 15 });
  assert.deepEqual(lists(p, [6, 2]).sort(), ['7/1 6/4', '7/5 6/off'], 'nothing bears off until the 7-point checker is home');
  assert.ok(lists(p, [1, 6]).includes('7/6 6/off'));
});

test('bearing off: a bigger die bears off from the highest point only', () => {
  const p = setup({ 4: 2, 2: 3 }, { 1: 15 });
  assert.deepEqual(lists(p, [6, 5]), ['4/off 4/off']);
  const q = setup({ 5: 1, 2: 3 }, { 1: 15 });
  // 6 then 3: 5/off, and the 3 bears off from the 2 (now the highest). 3 then 6: 5/2, and the 6 bears off from the 2.
  assert.deepEqual(lists(q, [6, 3]).sort(), ['5/2 2/off', '5/off 2/off']);
});

test('applySteps makes the steps without passing the turn', () => {
  const [first] = legalPlays(Position.start(), [6, 5]);
  const p = applySteps(Position.start(), first.steps);
  assert.equal(p.turn, 1);
  assert.deepEqual([...p.pts[1]], [...first.pos.pts[1]]);
});

test('sequences keeps every order for the board to follow', () => {
  const s = sequences(Position.start(), [6, 5], false);
  assert.ok(s.some(x => x.steps[0].die === 6) && s.some(x => x.steps[0].die === 5));
});
```

Every expected value above was worked out by hand from the rules; if one fails, re-derive it on paper before changing either side.

- [ ] **Step 2: Run** `node --test test/plays.test.js` → fails, `legalPlays` not exported.

- [ ] **Step 3: Implement.** Append to `src/board.js`:

```js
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
```

- [ ] **Step 4: Run** `node --test test/plays.test.js` → pass. If a hand-worked expectation fails, re-derive it on paper from the rules before touching either side; the rules in the spec are the authority.
- [ ] **Step 5: Commit** `Legal plays: bar, both dice, higher die, doubles, bearing off`.

## Task 4: Partial plays and notation

**Files:**
- Modify: `src/board.js`
- Test: `test/notation.test.js`

**Interfaces:**
- Consumes: `sequences`, `legalPlays`.
- Produces:
  - `stepsFrom(pos, dice, done)` → `{ next: [step], complete: boolean, undoable: boolean }`: the single steps that can follow the steps already made (`done`), restricted to those that lead to a legal full play; `complete` when `done` is itself a full legal play.
  - `destinations(pos, dice, done, from)` → `[{ to, path: [step] }]`: every point (or `OFF`) the checker on `from` can reach now, with one die or several, each with the steps that take it there. Shortest path first; for two dice, the lower die first unless only the other order is legal.
  - `formatPlay(steps)` → `"24/18 13/10"`, `"bar/22*"`, `"6/off(2)"`, or `"no play"` for none. Steps sorted from the highest point; equal steps merged with `(n)`.
  - `parsePlay(text, pos, dice)` → the matching entry of `legalPlays(pos, dice)` or `null`. Accepts chained moves (`24/13`), `(n)`, `*`, `bar`, `off`, upper or lower case, and commas.

- [ ] **Step 1: Write the failing tests** (`test/notation.test.js`):

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Position, BAR, OFF, legalPlays, stepsFrom, destinations, formatPlay, parsePlay } from '../src/board.js';
import { setup } from './board.test.js';

test('formats plays in standard notation', () => {
  assert.equal(formatPlay([{ from: 23, to: 17, die: 6 }, { from: 12, to: 9, die: 3 }]), '24/18 13/10');
  assert.equal(formatPlay([{ from: BAR, to: 21, die: 3, hit: true }]), 'bar/22*');
  assert.equal(formatPlay([{ from: 5, to: OFF, die: 6 }, { from: 5, to: OFF, die: 6 }]), '6/off(2)');
  assert.equal(formatPlay([]), 'no play');
});

test('every legal play parses back to itself', () => {
  for (const dice of [[3, 1], [6, 5], [2, 2], [6, 6]]) {
    for (const p of legalPlays(Position.start(), dice)) {
      const back = parsePlay(formatPlay(p.steps), Position.start(), dice);
      assert.ok(back, formatPlay(p.steps));
      assert.equal(back.pos.key(), p.pos.key());
    }
  }
});

test('parses chained, spaced and upper-case forms', () => {
  const start = Position.start();
  assert.equal(parsePlay('24/13', start, [6, 5]).pos.key(), parsePlay('24/18 18/13', start, [6, 5]).pos.key());
  assert.equal(parsePlay('8/5, 6/5', start, [3, 1]).pos.key(), parsePlay('8/5 6/5', start, [3, 1]).pos.key());
  assert.equal(parsePlay('13/7(2)', start, [6, 6]), null, 'not a full play of 6-6');
  assert.ok(parsePlay('24/18(2) 13/7(2)', start, [6, 6]));
  assert.equal(parsePlay('nonsense', start, [3, 1]), null);
  assert.equal(parsePlay('24/19', start, [3, 1]), null, 'five pips with a 3 and a 1');
});

test('stepsFrom offers only steps that lead to a full play', () => {
  const p = setup({ 24: 1, 1: 14 }, { 7: 2 });   // 6-5: only 24/19 then 19/13
  const first = stepsFrom(p, [6, 5], []);
  assert.deepEqual(first.next.map(s => [s.from, s.to, s.die]), [[23, 18, 5]]);
  assert.equal(first.complete, false);
  const second = stepsFrom(p, [6, 5], first.next);
  assert.deepEqual(second.next.map(s => [s.from, s.to, s.die]), [[18, 12, 6]]);
  const done = stepsFrom(p, [6, 5], [...first.next, ...second.next]);
  assert.equal(done.complete, true);
  assert.equal(done.next.length, 0);
});

test('a roll with no play is complete at once', () => {
  const p = setup({ bar: 1, 6: 14 }, { 4: 2, 3: 2 });
  assert.deepEqual(stepsFrom(p, [4, 3], []), { next: [], complete: true, undoable: false });
});

test('destinations include the two-dice landing', () => {
  const d = destinations(Position.start(), [6, 5], [], 23);
  assert.deepEqual(d.map(x => x.to).sort((a, b) => a - b), [12, 17]);   // 24/13 and 24/18; 24/19 lands on their 6-point
  assert.equal(d.find(x => x.to === 12).path.length, 2);
  assert.equal(destinations(Position.start(), [6, 5], [], 0).length, 0);
});
```

- [ ] **Step 2: Run** → fails.

- [ ] **Step 3: Implement.** Append to `src/board.js`:

```js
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
// "24/18 18/13" are the same.
export function parsePlay(text, pos, dice) {
  const tokens = text.toLowerCase().replace(/,/g, ' ').trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 1 && /^(no|none|pass|-)/.test(tokens[0])) tokens.length = 0;
  if (text.trim().toLowerCase() === 'no play') tokens.length = 0;
  const moves = [];
  for (const t of tokens) {
    const m = /^((?:bar|\d{1,2})(?:\/(?:bar|off|\d{1,2})\*?)+)(?:\((\d)\))?$/.exec(t);
    if (!m) return null;
    const pts = m[1].replace(/\*/g, '').split('/').map(x => x === 'bar' ? BAR : x === 'off' ? OFF : +x - 1);
    if (pts.some(x => x !== OFF && (x < 0 || x > BAR))) return null;
    for (let n = +(m[2] || 1); n > 0; n--) moves.push([pts[0], pts[pts.length - 1]]);
  }
  // The checkers' net movement: +1 where one arrives, -1 where one leaves.
  const net = list => {
    const d = new Map();
    for (const [from, to] of list) { d.set(from, (d.get(from) || 0) - 1); d.set(to, (d.get(to) || 0) + 1); }
    return [...d].filter(([, v]) => v).sort((a, b) => a[0] - b[0]).join(';');
  };
  const want = net(moves);
  return legalPlays(pos, dice).find(p => net(p.steps.map(s => [s.from, s.to])) === want) || null;
}
```

- [ ] **Step 4: Run** `node --test test/*.test.js` → all pass.
- [ ] **Step 5: Commit** `Partial plays for the board, and play notation`.

## Task 5: Weights

**Files:**
- Create: `tools/convert-weights.js`, `src/engine/weights.js`, `tools/engine-io.js`, `weights/nets.bin.gz`, `THIRD_PARTY_NOTICES.txt`
- Test: `test/weights.test.js`

**Interfaces:**
- Produces:
  - `weights/nets.bin.gz`: gzip of: `u32 0x47424E47` ('GNBG'), `u32 count`, then per net `u32 nIn, nHid, nOut`, `f32 betaHidden, betaOutput`, then `f32` arrays in gnubg's file order: hidden weights (`nHid × nIn`), output weights (`nOut × nHid`), hidden thresholds (`nHid`), output thresholds (`nOut`). Little-endian.
  - `unpackNets(bytes: Uint8Array)` → `{ contact, race, crashed, pcontact, pcrashed, prace }`, each `{ nIn, nHid, nOut, betaHidden, betaOutput, wHidden, wOutput, tHidden, tOutput }` with `Float32Array`s. The names are bound to file order by reading `EvalInitialise` in gnubg's `eval.c`; record the order found in `docs/progress.md`.
  - `gunzip(bytes)` → `Promise<Uint8Array>` (kept from Reversiology's `weights.js`: `DecompressionStream`).
  - `tools/engine-io.js`: `loadNets()` and, after Task 8, `loadBearoff()` for node tools and tests (`zlib.gunzipSync`).

- [ ] **Step 1: Read the source.** In `local/gnubg-src`: read `neuralnet.c` (`NeuralNetLoad`, `NeuralNetEvaluate`) and `eval.c` (`EvalInitialise`, the weights version check) to confirm the text layout of `gnubg.weights` and the order of the six nets. Note the header line and per-net header fields in `docs/progress.md`.

- [ ] **Step 2: Write the failing test** (`test/weights.test.js`):

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadNets } from '../tools/engine-io.js';

test('the six nets load with gnubg\'s shapes', () => {
  const nets = loadNets();
  assert.deepEqual(Object.keys(nets).sort(), ['contact', 'crashed', 'pcontact', 'pcrashed', 'prace', 'race']);
  for (const [name, n] of Object.entries(nets)) {
    assert.equal(n.nOut, 5, name);
    assert.equal(n.wHidden.length, n.nHid * n.nIn, name);
    assert.equal(n.wOutput.length, n.nOut * n.nHid, name);
    assert.equal(n.tHidden.length, n.nHid, name);
    assert.equal(n.tOutput.length, n.nOut, name);
    assert.ok(n.wHidden.every(Number.isFinite), name);
  }
  assert.equal(nets.contact.nIn, 250);
  assert.equal(nets.crashed.nIn, 250);
  assert.equal(nets.race.nIn, 214);
});

test('a cut-short file is refused', async () => {
  const { unpackNets } = await import('../src/engine/weights.js');
  assert.throws(() => unpackNets(new Uint8Array(40)), /weights/);
});
```

If the source shows different input counts, the source wins: fix the three numbers and note it.

- [ ] **Step 3: Implement** `tools/convert-weights.js` (`node tools/convert-weights.js local/gnubg-src/gnubg.weights` → writes `weights/nets.bin.gz` and prints each net's shape and the file size), `src/engine/weights.js` (`unpackNets` throws `Error('the weights file is damaged')` on a bad magic number or a length that runs past the end; `gunzip` copied from `local/reversi-ref`'s engine `weights.js` in the Reversiology clone at `C:\dev\claude\yomi_trailers\apps\reversiology\src\engine\weights.js`), and `tools/engine-io.js`:

```js
// Loads the engine's data files in node, for tools and tests.
import fs from 'node:fs';
import zlib from 'node:zlib';
import { unpackNets } from '../src/engine/weights.js';

const file = name => new URL(`../weights/${name}`, import.meta.url);
export const loadNets = () => unpackNets(new Uint8Array(zlib.gunzipSync(fs.readFileSync(file('nets.bin.gz')))));
```

- [ ] **Step 4: Run** the converter, then the test → pass. Write `THIRD_PARTY_NOTICES.txt` naming GNU Backgammon, its authors line from the source's `AUTHORS`, GPL-3, and that `weights/nets.bin.gz` is a converted copy of `gnubg.weights`.
- [ ] **Step 5: Commit** `gnubg's nets converted to one binary file`.

## Task 6: Reference fixtures from gnubg

**Files:**
- Create: `tools/gen-positions.js`, `tools/gnubg-fixtures.js`, `test/fixtures/positions.json`, `test/fixtures/gnubg.json`
- Test: `test/fixtures.test.js`

**Interfaces:**
- Consumes: `Position`, `legalPlays`, `positionId`, `fromPositionId`, `rng`, `rollDice`, `outcome`.
- Produces `test/fixtures/gnubg.json`:

```json
{
  "gnubg": "version string",
  "positions": [{
    "id": "4HPwATDgc/ABMA",
    "class": "contact",
    "dice": [3, 1],
    "ply0": [0.52, 0.14, 0.01, 0.13, 0.01],
    "ply2": [0.52, 0.14, 0.01, 0.13, 0.01],
    "plays0": [{ "play": "8/5 6/5", "equity": 0.218 }],
    "plays2": [{ "play": "8/5 6/5", "equity": 0.159 }],
    "cube0": { "centre": { "nd": 0.01, "dt": -0.2, "dp": 1 }, "owned": { "nd": 0.01, "dt": -0.2, "dp": 1 } },
    "cube2": { "centre": { "nd": 0.01, "dt": -0.2, "dp": 1 } }
  }]
}
```

`id` lists the side to move first; outputs are for the side to move, in gnubg's order (win, win gammon, win backgammon, lose gammon, lose backgammon); `plays*` hold every legal play for `dice` with cubeless equity, best first; `cube*` are money cubeful equities with no Jacoby rule, for a centred cube and for a cube owned by the side to move.

- [ ] **Step 1: Positions.** `tools/gen-positions.js [count=300] [seed=1]` plays random-ish games (each move chosen uniformly from the legal plays, with a 50% preference for plays that hit or make a point so games are not all races) and samples positions so that the set holds at least: 40 from the first six plays, 120 with contact, 40 with a checker on the bar, 50 races, 40 where both sides have every checker home (bearoff). Each sample is `{ id, dice }` with `dice` a seeded roll. Write `test/fixtures/positions.json`. Deterministic for a seed.

- [ ] **Step 2: Drive gnubg.** `tools/gnubg-fixtures.js <path-to-gnubg-cli>` reads `positions.json` and writes `gnubg.json`. First find which interface the installed build offers, in this order, and use the first that works:
  1. Python scripting (`gnubg-cli -t -q -p script.py`): `gnubg.evaluate`, `gnubg.findbestmove`/`gnubg.hint`, `gnubg.cfevaluate`, `gnubg.positionfromid`. Exact numbers, no text parsing.
  2. Text commands on stdin (`gnubg-cli -t -q`): `set matchlength 0`, `set jacoby off`, `set beavers 0`, `set automatic doubles 0`, `set output digits 6`, `set evaluation chequerplay evaluation plies N`, `set evaluation chequerplay evaluation prune off`, `set evaluation chequerplay evaluation cubeful off`, the same for `cubedecision`, noise 0 and deterministic; then per position `set board <id>`, `eval`, `set dice a b`, `hint 999`. Parse the output with strict regular expressions and fail loudly on a line that doesn't match.

  Settings that must hold for every export: money game, no Jacoby, no beavers, noise 0, pruning off, move filters at gnubg's default for 2-ply (record them in `docs/progress.md`, Task 9 copies them). Classify each position with gnubg's own class name where the interface gives it; otherwise leave `class` to our classifier in Task 7 and mark the field `"ours"`.

- [ ] **Step 3: Write the test** (`test/fixtures.test.js`):

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fromPositionId, positionId, legalPlays, parsePlay } from '../src/board.js';

export const FIX = JSON.parse(fs.readFileSync(new URL('./fixtures/gnubg.json', import.meta.url), 'utf8'));

test('the fixture set covers every kind of position', () => {
  assert.ok(FIX.positions.length >= 280);
  const by = k => FIX.positions.filter(p => p.class === k).length;
  assert.ok(by('race') >= 40 && by('bearoff') >= 30 && by('contact') >= 100, JSON.stringify({ race: by('race'), bearoff: by('bearoff'), contact: by('contact'), crashed: by('crashed') }));
});

test('position ids read back the same', () => {
  for (const f of FIX.positions) assert.equal(positionId(fromPositionId(f.id)), f.id);
});

test('our legal plays are gnubg\'s legal plays', () => {
  for (const f of FIX.positions) {
    const pos = fromPositionId(f.id);
    const ours = legalPlays(pos, f.dice);
    assert.equal(ours.length, f.plays0.length, `${f.id} ${f.dice}: ${ours.length} plays, gnubg ${f.plays0.length}`);
    for (const g of f.plays0) assert.ok(parsePlay(g.play, pos, f.dice), `${f.id} ${f.dice}: ${g.play}`);
  }
});
```

gnubg writes a roll with no legal play as an empty list; our `legalPlays` gives one empty play. Normalise in the tool (write `[{ "play": "no play", "equity": e }]`).

- [ ] **Step 4: Run** → pass. A failure in the third test is a rules bug in Task 3 or a notation gap in Task 4: fix it there, with a new hand-built test in that task's test file. If the ID test fails only for asymmetric positions, apply the side-order swap noted in Task 2.
- [ ] **Step 5: Commit** `Reference fixtures exported from GNU Backgammon` (commit both JSON files and both tools).

## Task 7: Evaluation at 0-ply

**Files:**
- Create: `src/engine/inputs.js`, `src/engine/net.js`, `src/engine/classify.js`, `src/engine/eval.js`
- Test: `test/eval.test.js`

**Interfaces:**
- Consumes: `unpackNets` nets, fixtures.
- Produces:
  - `CLASS = { OVER: 0, BEAROFF: 1, RACE: 2, CRASHED: 3, CONTACT: 4 }`, `classify(me, them)`, `className(c)`.
  - `forward(net, inputs, out)`: fills `out[0..4]`.
  - `contactInputs(me, them, out)`, `raceInputs(me, them, out)`, `crashedInputs(me, them, out)`: fill a `Float32Array`.
  - `class Evaluator { constructor({ nets, bearoff = null }); evaluate(me, them, out); classOf(me, them) }`: `me` is the side to move's 25 counts, `them` the other's; `out` gets the five outputs for the side to move.
  - `equity(out)` = `2*out[0] - 1 + out[1] - out[3] + out[2] - out[4]`; `invert(out, into)` swaps to the other side's view (`win → 1 − win`, gammons and backgammons exchanged).

- [ ] **Step 1: Read the source** in `local/gnubg-src/eval.c`: `ClassifyPosition`, `CalculateHalfInputs`/`CalculateContactInputs`, `CalculateRaceInputs`, `CalculateCrashedInputs` (if present; otherwise note which inputs the crashed net takes), `SanityCheck`, `EvalOver`, `EvalRace`, `EvalContact`, `EvalCrashed`, and in `neuralnet.c` `Evaluate`. Note two things in `docs/progress.md`: which array is the side to move in gnubg's `anBoard[2]` (index 0 or 1), and whether evaluation is done from the mover's or the opponent's view (gnubg evaluates the position for the player on roll and callers invert).

- [ ] **Step 2: Write the failing test** (`test/eval.test.js`):

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fromPositionId, Position, opp } from '../src/board.js';
import { Evaluator, equity, invert } from '../src/engine/eval.js';
import { classify, className } from '../src/engine/classify.js';
import { loadNets } from '../tools/engine-io.js';
import { FIX } from './fixtures.test.js';

const ev = new Evaluator({ nets: loadNets() });
const read = id => { const p = fromPositionId(id), out = new Float32Array(5); ev.evaluate(p.pts[p.turn], p.pts[opp(p.turn)], out); return out; };

test('equity and invert', () => {
  assert.equal(equity([0.5, 0, 0, 0, 0]), 0);
  assert.ok(Math.abs(equity([0.6, 0.2, 0.01, 0.1, 0.02]) - (0.2 + 0.2 - 0.1 + 0.01 - 0.02)) < 1e-9);
  const into = new Float32Array(5);
  invert([0.6, 0.2, 0.01, 0.1, 0.02], into);
  assert.deepEqual([...into].map(x => +x.toFixed(4)), [0.4, 0.1, 0.02, 0.2, 0.01]);
});

test('positions are classed as gnubg classes them', () => {
  for (const f of FIX.positions) {
    if (f.class === 'ours') continue;
    const p = fromPositionId(f.id);
    assert.equal(className(classify(p.pts[p.turn], p.pts[opp(p.turn)])), f.class, f.id);
  }
});

test('0-ply outputs match gnubg to 1e-4 outside the bearoff table', () => {
  let worst = 0;
  for (const f of FIX.positions) {
    if (f.class === 'bearoff') continue;
    const out = read(f.id);
    for (let i = 0; i < 5; i++) {
      const d = Math.abs(out[i] - f.ply0[i]);
      worst = Math.max(worst, d);
      assert.ok(d <= 1e-4, `${f.id} (${f.class}) output ${i}: ${out[i]} vs gnubg ${f.ply0[i]}`);
    }
  }
  console.log(`worst 0-ply difference: ${worst.toExponential(2)}`);
});

test('the start position is close to even', () => {
  const out = read('4HPwATDgc/ABMA');
  assert.ok(out[0] > 0.5 && out[0] < 0.56, `win ${out[0]}`);   // the side on roll is a small favourite
});

test('a finished game evaluates exactly', () => {
  const p = new Position();
  p.pts[2][3] = 15;                          // side 1 has borne everything off; side 2 to move has lost a gammon
  p.turn = 2;
  const out = new Float32Array(5);
  ev.evaluate(p.pts[2], p.pts[1], out);
  assert.deepEqual([...out], [0, 0, 0, 1, 0]);
});
```

- [ ] **Step 3: Implement** the four modules as line-for-line ports, each block headed by `// eval.c: <FunctionName>`. `Evaluator.evaluate` dispatches on class: over → exact outputs; race → race net; crashed → crashed net; contact → contact net; bearoff → the race net until Task 8 adds the table. Apply `SanityCheck` after the net as gnubg does. Use `Float32Array` scratch buffers owned by the evaluator; allocate nothing per call.

  Debugging order when the fixture test fails: (1) one race position, compare inputs by eye against a hand count of the encoding; (2) check the sigmoid and `betaHidden`/`betaOutput`; (3) check which side is "on roll" and whether the outputs need inverting; (4) contact inputs one feature group at a time. A difference of exactly "1 − x" in output 0 means the side is flipped.

- [ ] **Step 4: Run** `node --test test/eval.test.js` → pass, worst difference printed and copied to `docs/progress.md`.
- [ ] **Step 5: Commit** `0-ply evaluation with gnubg's nets, matching gnubg on the fixtures`.

## Task 8: Bearoff table

**Files:**
- Create: `tools/gen-bearoff.js`, `src/engine/bearoff.js`, `weights/bearoff.bin.gz`
- Modify: `src/engine/eval.js`, `tools/engine-io.js`
- Test: `test/bearoff.test.js`

**Interfaces:**
- Produces:
  - `bearoffIndex(home)` → index of a one-sided position (the six home points' counts, up to 15 checkers) among the 54,264 positions, in gnubg's `PositionBearoff` order.
  - `class Bearoff { constructor(bytes); dist(index) → Float32Array(32) }`: the chance of bearing everything off in exactly n rolls, with best play for the fewest expected rolls.
  - `bearoffOutputs(table, me, them, out)`: win chance for the side to move = Σ over n of `P(me = n) × P(them ≥ n)`; gammon chances from gnubg's `EvalBearoff*`/`EvalRace` treatment (port it; if gnubg uses the race net for gammons when a side has borne nothing off, do the same).
  - `loadBearoff()` in `tools/engine-io.js`; `Evaluator` uses the table when given and the class is bearoff.
  - File format: `u32 0x464F4742` ('BGOF'), `u32 count = 54264`, then per position 32 `u16` (probability × 65535).

- [ ] **Step 1: Write the failing test** (`test/bearoff.test.js`):

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fromPositionId, opp } from '../src/board.js';
import { Bearoff, bearoffIndex } from '../src/engine/bearoff.js';
import { Evaluator } from '../src/engine/eval.js';
import { loadNets, loadBearoff } from '../tools/engine-io.js';
import { FIX } from './fixtures.test.js';

const table = new Bearoff(loadBearoff());
const sum = d => d.reduce((a, b) => a + b, 0);

test('indices cover every position once', () => {
  assert.equal(bearoffIndex([0, 0, 0, 0, 0, 0]), 0);
  const seen = new Set();
  const walk = (home, i, left) => {
    if (i === 6) { seen.add(bearoffIndex(home)); return; }
    for (let n = 0; n <= left; n++) { home[i] = n; walk(home, i + 1, left - n); }
    home[i] = 0;
  };
  walk([0, 0, 0, 0, 0, 0], 0, 15);
  assert.equal(seen.size, 54264);
});

test('distributions are probabilities', () => {
  for (const i of [1, 2, 100, 5000, 54263]) assert.ok(Math.abs(sum(table.dist(i)) - 1) < 1e-3, `index ${i}: ${sum(table.dist(i))}`);
});

test('known cases', () => {
  const one = table.dist(bearoffIndex([1, 0, 0, 0, 0, 0]));
  assert.ok(Math.abs(one[1] - 1) < 1e-4, 'a checker on the 1-point is off in one roll');
  const two6 = table.dist(bearoffIndex([0, 0, 0, 0, 0, 2]));
  assert.ok(Math.abs(two6[1] - 4 / 36) < 1e-3, 'two on the 6-point: off in one only with 6-6, 5-5, 4-4, 3-3');
});

test('bearoff positions match gnubg to 1e-3', () => {
  const ev = new Evaluator({ nets: loadNets(), bearoff: table });
  for (const f of FIX.positions.filter(p => p.class === 'bearoff')) {
    const p = fromPositionId(f.id), out = new Float32Array(5);
    ev.evaluate(p.pts[p.turn], p.pts[opp(p.turn)], out);
    for (let i = 0; i < 5; i++) assert.ok(Math.abs(out[i] - f.ply0[i]) <= 1e-3, `${f.id} output ${i}: ${out[i]} vs ${f.ply0[i]}`);
  }
});
```

Check the second known case by hand before trusting it: two checkers on the 6-point need two sixes or any double of 3 or more (3-3 moves each checker 6 pips). 6-6, 5-5, 4-4 and 3-3 are 4 rolls of 36. Keep 4/36.

- [ ] **Step 2: Run** → fails.
- [ ] **Step 3: Implement.** `tools/gen-bearoff.js`: dynamic programming over positions in order of pip count. For each position and each of the 21 rolls, enumerate the plays with `legalPlays` on a position holding only that side's home checkers, pick the play whose resulting position has the lowest expected number of rolls, and combine the distributions shifted by one roll. Position 0 (nothing left) is "off in 0 rolls". Write the file and print its size. Port `PositionBearoff` (in `positionid.c`) for the index. Then wire `Evaluator` and `loadBearoff`.
- [ ] **Step 4: Run** → pass. If the fixture comparison fails by more than 1e-3 only on gammon outputs, re-read how gnubg fills gammons for bearoff positions and port that exactly.
- [ ] **Step 5: Commit** `One-sided bearoff table, generated and checked against gnubg`.

## Task 9: Look-ahead and ranked plays

**Files:**
- Create: `src/engine/search.js`, `src/engine/engine.js`
- Test: `test/search.test.js`

**Interfaces:**
- Consumes: `Evaluator`, `equity`, `invert`, `legalPlays`, `ROLLS`.
- Produces:
  - `evalPly(ev, me, them, plies, out)`: the five outputs for the side to move, read `plies` deep (0 = the net). At n > 0: for each of the 21 rolls, the mover's best play by 0-ply equity, then the resulting position read at n − 1 from the other side and inverted; weighted mean.
  - `FILTERS`: gnubg's default move filters for 1-ply and 2-ply, copied from `eval.c` (`defaultFilters`), as `{ accept, extra, threshold }` per ply.
  - `class Engine { constructor({ nets, bearoff }); *analyze(job, opts); run(job, opts) }`:
    - `job = { pts1: number[25], pts2: number[25], turn, cube: { value, owner }, dice: [a, b] | null }`.
    - `opts = { plies = 0, cubeful = false, maxTime = 15000, wide = false }`.
    - With dice, the generator yields progress and returns
      `{ kind: 'plays', turn, dice, plies, plays: [{ steps, text, key, out: number[5], equity, cubeless, plies }], done: true }`, best first. `key` is the resulting `Position.key()`; `plies` per play is how deep that play was read (filtered-out plays stay at a lower ply and sort below read ones as gnubg does); `equity` equals `cubeless` until Task 10 adds `cubeful`.
    - Without dice it returns the pre-roll result defined in Task 10.
  - `run` drives the generator to the end (for node tools and tests).

- [ ] **Step 1: Write the failing test** (`test/search.test.js`):

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fromPositionId, parsePlay, Position, opp } from '../src/board.js';
import { Engine } from '../src/engine/engine.js';
import { loadNets, loadBearoff } from '../tools/engine-io.js';
import { FIX } from './fixtures.test.js';

const engine = new Engine({ nets: loadNets(), bearoff: loadBearoff() });
export const job = (pos, dice = null) => ({ pts1: [...pos.pts[1]], pts2: [...pos.pts[2]], turn: pos.turn, cube: { ...pos.cube }, dice });

test('0-ply ranks every play as gnubg does', () => {
  for (const f of FIX.positions) {
    const pos = fromPositionId(f.id);
    const r = engine.run(job(pos, f.dice), { plies: 0 });
    assert.equal(r.plays.length, f.plays0.length, f.id);
    const best = parsePlay(f.plays0[0].play, pos, f.dice);
    const mine = r.plays[0];
    const theirs = r.plays.find(p => p.key === best.pos.key());
    assert.ok(mine.equity - theirs.equity <= 2e-4, `${f.id} ${f.dice}: ours ${mine.text} ${mine.equity}, gnubg ${f.plays0[0].play}`);
    assert.ok(Math.abs(theirs.equity - f.plays0[0].equity) <= 2e-4, `${f.id}: equity ${theirs.equity} vs ${f.plays0[0].equity}`);
  }
});

test('2-ply outputs match gnubg to 2e-3', () => {
  for (const f of FIX.positions.filter((_, i) => i % 5 === 0)) {
    const pos = fromPositionId(f.id);
    const r = engine.run(job(pos), { plies: 2 });
    for (let i = 0; i < 5; i++) assert.ok(Math.abs(r.out[i] - f.ply2[i]) <= 2e-3, `${f.id} output ${i}: ${r.out[i]} vs ${f.ply2[i]}`);
  }
});

test('2-ply best play is gnubg\'s, or within 0.005 of it', () => {
  let agree = 0, n = 0;
  for (const f of FIX.positions.filter((_, i) => i % 3 === 0)) {
    const pos = fromPositionId(f.id);
    const r = engine.run(job(pos, f.dice), { plies: 2 });
    const theirs = r.plays.find(p => p.key === parsePlay(f.plays2[0].play, pos, f.dice).pos.key());
    n++;
    if (r.plays[0].key === theirs.key) agree++;
    assert.ok(r.plays[0].equity - theirs.equity <= 0.005, `${f.id} ${f.dice}: ours ${r.plays[0].text}, gnubg ${f.plays2[0].play}`);
  }
  console.log(`2-ply best play agrees in ${agree}/${n}`);
});

test('analysis yields progress and can be abandoned', () => {
  const gen = engine.analyze(job(Position.start(), [3, 1]), { plies: 2 });
  const first = gen.next();
  assert.equal(first.done, false);
  assert.ok(first.value.plays.length > 0, 'the 0-ply ranking comes first');
  gen.return();
});

test('a roll with no play gives one empty play', () => {
  const p = new Position();
  p.pts[1][24] = 1; p.pts[1][5] = 14;
  for (let i = 0; i < 6; i++) p.pts[2][i] = 2;       // their home board is closed
  p.pts[2][7] = 3;
  const r = engine.run(job(p, [6, 5]), { plies: 0 });
  assert.equal(r.plays.length, 1);
  assert.equal(r.plays[0].text, 'no play');
});
```

The 2-ply tests sample the fixtures to keep the suite quick; run the full set once by hand with the sampling filters removed and record the agreement count in `docs/progress.md`.

- [ ] **Step 2: Run** → fails.
- [ ] **Step 3: Implement.** `search.js`: `evalPly` as described, with a `Map` cache keyed by position bytes and ply, cleared per `analyze` call when it passes 200,000 entries. `engine.js`: with dice, rank all plays at 0-ply and yield; then for each higher ply up to `opts.plies` apply that ply's filter (`wide` doubles `accept` and `extra`), read the survivors one at a time with `evalPly` on the resulting position (inverted to the mover), yielding after each and stopping at `maxTime` with what it has. A play's equity is always for the mover. Without dice, for now return `{ kind: 'preroll', turn, plies, out, equity, cubeless, done: true }` from `evalPly`.
- [ ] **Step 4: Run** → pass.
- [ ] **Step 5: Commit** `n-ply look-ahead and ranked plays, matching gnubg at 0 and 2 ply`.

## Task 10: The cube

**Files:**
- Create: `src/engine/cube.js`
- Modify: `src/engine/engine.js`
- Test: `test/cube.test.js`

**Interfaces:**
- Produces:
  - `efficiency(me, them, cls)` → cube efficiency x (port `EvalEfficiency`: 0.68 for contact and crashed, the pip-count line for races, bearoff as gnubg does).
  - `cubefulMoney(out, x, owner)` → money cubeful equity for the side to move, cube 1, where `owner` is `'centre' | 'mine' | 'theirs'` (port `Cl2CfMoney` and the live-cube helpers it calls; Jacoby and beavers off).
  - `cubeDecision(out, x, owner)` → `{ nd, dt, dp: 1, best, double: 'no' | 'take' | 'pass' | 'toogood', take: boolean }` for the side to move: `nd` = `cubefulMoney(out, x, owner)`; `dt` = `2 × cubefulMoney(out, x, 'theirs')`; `double` is `'no'` when `nd ≥ min(dt, dp)` and `dt < dp`... use gnubg's `FindCubeDecision` ordering exactly: double/take when `dt ≥ nd` and `dt ≤ 1`; double/pass when `dt > 1` and `nd ≤ 1`; too good when `nd > 1` and `dt > 1`; otherwise no double. `take` is `dt ≤ 1`. `best` is the equity the mover gets with correct play by both.
  - `Engine.analyze` without dice returns
    `{ kind: 'preroll', turn, plies, out, cubeless, equity, rolls: [{ d1, d2, weight, equity }], spread, cube: null | { nd, dt, dp, best, double, take, mayDouble }, done: true }`.
    `rolls` are the best-play equities per roll at 0-ply (for luck); `spread` is their weighted standard deviation; `cube` is filled when `opts.cubeful`; `mayDouble` is whether the side to move has access (owner 0 or the mover, value < 64).
  - With dice and `opts.cubeful`, each play's `equity` is cubeful: `−cubefulMoney(out of the resulting position for the other side, x, owner seen from the other side)`; `cubeless` stays alongside.

- [ ] **Step 1: Write the failing test** (`test/cube.test.js`):

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fromPositionId, Position } from '../src/board.js';
import { cubefulMoney, cubeDecision } from '../src/engine/cube.js';
import { Engine } from '../src/engine/engine.js';
import { loadNets, loadBearoff } from '../tools/engine-io.js';
import { FIX } from './fixtures.test.js';
import { job } from './search.test.js';

const engine = new Engine({ nets: loadNets(), bearoff: loadBearoff() });

test('a dead cube gives cubeless equity, a certain win gives 1', () => {
  assert.ok(Math.abs(cubefulMoney([0.5, 0, 0, 0, 0], 0, 'centre')) < 1e-9);
  assert.ok(cubefulMoney([1, 0, 0, 0, 0], 0.68, 'centre') >= 1 - 1e-6);
  assert.ok(cubefulMoney([0.5, 0, 0, 0, 0], 0.68, 'mine') > cubefulMoney([0.5, 0, 0, 0, 0], 0.68, 'theirs'), 'owning the cube is worth something');
});

test('verdicts at the edges', () => {
  assert.equal(cubeDecision([0.5, 0.1, 0, 0.1, 0], 0.68, 'centre').double, 'no');
  const strong = cubeDecision([0.85, 0.05, 0, 0.01, 0], 0.68, 'centre');
  assert.equal(strong.double, 'pass');
  assert.equal(strong.take, false);
  assert.equal(cubeDecision([0.9, 0.7, 0.1, 0, 0], 0.68, 'centre').double, 'toogood');
});

test('0-ply cube equities match gnubg to 1e-3', () => {
  for (const f of FIX.positions) {
    const pos = fromPositionId(f.id);
    for (const [name, owner] of [['centre', 0], ['owned', pos.turn]]) {
      pos.cube.owner = owner;
      const r = engine.run(job(pos), { plies: 0, cubeful: true });
      const g = f.cube0[name];
      assert.ok(Math.abs(r.cube.nd - g.nd) <= 1e-3, `${f.id} ${name} no double: ${r.cube.nd} vs ${g.nd}`);
      assert.ok(Math.abs(r.cube.dt - g.dt) <= 1e-3, `${f.id} ${name} double/take: ${r.cube.dt} vs ${g.dt}`);
    }
  }
});

test('2-ply verdicts agree with gnubg where the choice is clear', () => {
  let n = 0, agree = 0;
  for (const f of FIX.positions.filter((_, i) => i % 4 === 0)) {
    const g = f.cube2.centre;
    const gDouble = g.dt >= g.nd && g.dt <= 1 ? 'take' : g.dt > 1 && g.nd <= 1 ? 'pass' : g.nd > 1 ? 'toogood' : 'no';
    const gaps = [Math.abs(g.nd - Math.min(g.dt, 1)), Math.abs(g.dt - 1), Math.abs(g.nd - 1)];
    const r = engine.run(job(fromPositionId(f.id)), { plies: 2, cubeful: true });
    n++;
    if (r.cube.double === gDouble) agree++;
    else assert.ok(Math.min(...gaps) <= 0.03, `${f.id}: ours ${r.cube.double}, gnubg ${gDouble}`);
  }
  console.log(`2-ply cube verdicts agree in ${agree}/${n}`);
});

test('luck averages to nothing, and a blocked cube can\'t double', () => {
  const r = engine.run(job(Position.start()), { plies: 0, cubeful: true });
  const mean = r.rolls.reduce((a, x) => a + x.equity * x.weight, 0) / 36;
  assert.equal(r.rolls.length, 21);
  assert.ok(r.spread > 0);
  assert.ok(Math.abs(r.rolls.reduce((a, x) => a + x.weight * (x.equity - mean), 0)) < 1e-9);
  const p = Position.start(); p.cube = { value: 2, owner: 2 };
  assert.equal(engine.run(job(p), { plies: 0, cubeful: true }).cube.mayDouble, false);
  p.cube = { value: 64, owner: 1 };
  assert.equal(engine.run(job(p), { plies: 0, cubeful: true }).cube.mayDouble, false);
});
```

- [ ] **Step 2: Run** → fails.
- [ ] **Step 3: Implement** by porting from `eval.c`: `Cl2CfMoney`, `MoneyLive`, `EvalEfficiency`, and the decision ordering of `FindCubeDecision`/`FindBestCubeDecision`. Head each with its source name.
- [ ] **Step 4: Run** `node --test test/*.test.js` → pass; record the 2-ply agreement.
- [ ] **Step 5: Commit** `Money cube: cubeful equity and cube decisions, matching gnubg at 0-ply`.

## Task 11: Workers, fallback, and the size and speed gate

**Files:**
- Modify: `src/engine-worker.js`, `src/engine-client.js`, `tools/build.js`, `test/build.test.js`
- Create: `tools/bench.js`, `src/engine/fallback.js`, `local/bench.html`
- Test: `test/worker.test.js`, `test/fallback.test.js`

**Interfaces:**
- Produces:
  - `engine-client.js`: `new Engine(name)` and `new EnginePool(name, size)` as in Reversiology, with `search(job, { onProgress, reportMs, ...opts })` → `Promise<results | null>`; `cancel()`; `busy`; static `Engine.onError`, `Engine.onWarning`. The client fetches `weights/nets.bin.gz` and `weights/bearoff.bin.gz` once and transfers a copy to each worker in a `{ type: 'data', nets, bearoff, error }` message.
  - `engine-worker.js`: the Reversiology worker (restore it from `local/reversi-ref`'s sibling in the Reversiology clone) with `weights` → `data`, `positionFromColors` removed, and `engine.analyze(job, opts)` driven in 15 ms slices.
  - `fallback.js`: `class PipEngine { *analyze(job, opts) }` with the same result shapes, used by the worker when data fails to load: plays ranked by `(their pips − my pips) / 100 − 0.1 × my blots + 0.15 × hits`, `out` estimated from the pip lead as `win = 1 / (1 + exp(−lead / 12))` and no gammons, `cube` verdicts from that `out`. Results carry `fallback: true`.

- [ ] **Step 1: Failing tests.**

`test/fallback.test.js`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Position } from '../src/board.js';
import { PipEngine } from '../src/engine/fallback.js';
import { job } from './search.test.js';

const run = (j, o) => { const g = new PipEngine().analyze(j, o); let x; do x = g.next(); while (!x.done); return x.value; };

test('the fallback ranks every legal play and says it is a fallback', () => {
  const r = run(job(Position.start(), [6, 5]), { plies: 0 });
  assert.equal(r.kind, 'plays');
  assert.equal(r.fallback, true);
  assert.ok(r.plays.length > 1 && r.plays.every(p => Number.isFinite(p.equity)));
  assert.ok(r.plays[0].equity >= r.plays[r.plays.length - 1].equity);
});

test('the fallback gives a pre-roll read with rolls and a cube verdict', () => {
  const r = run(job(Position.start()), { cubeful: true });
  assert.equal(r.kind, 'preroll');
  assert.equal(r.rolls.length, 21);
  assert.ok(['no', 'take', 'pass', 'toogood'].includes(r.cube.double));
});
```

`test/worker.test.js` loads `src/engine-worker.js` in a `node:vm` context that fakes `self`, `postMessage`, `MessageChannel` and `performance`, as Reversiology's tests do for its build, and checks: a `data` message with real bytes followed by a `search` gives a `done` with `kind: 'plays'`; a `data` message with `error: 'x'` gives one `warning` and then fallback results; a `data` message whose `nets` is cut to 100 bytes gives the same (Review Focus 5); a `stop` between two searches means the first never reports `done`. Write these four tests with explicit assertions on message types and on `results.fallback`.

- [ ] **Step 2: Run** → fail. **Step 3: Implement.** **Step 4: Run** → pass.

- [ ] **Step 5: Build.** Add `weights/nets.bin.gz` and `weights/bearoff.bin.gz` to the files `tools/build.js` copies and stamps, and the matching two assertions to `test/build.test.js` (`app.includes(\`weights/nets.bin.gz?v=${stamp('weights/nets.bin.gz')}\`)` and the same for bearoff, plus both in the "everything the page needs" list).

- [ ] **Step 6: Bench in node.** `tools/bench.js` times, over 30 fixture positions: 0-ply evaluations per second, and the time to rank the plays of a roll at 1-ply and 2-ply. Print medians and maxima.

- [ ] **Step 7: The gate, in the browser.** `local/bench.html` (not shipped) creates an `EnginePool('coach', 3)` and times the same 30 jobs at 2-ply through one worker, then split across three. Run it through the `gammon` preview and read the numbers with `javascript_tool`. Record in `docs/progress.md`:
  - download: bytes of `nets.bin.gz` + `bearoff.bin.gz` (limit 5 MB);
  - median and worst time to grade one decision at 2-ply on one worker (limit: median 1.5 s).

  If over the size limit: quantise to float16 in `convert-weights.js`, loosen the 0-ply tolerance to 1e-3, re-run. If over the time limit, apply in order and re-measure after each, stopping at the first that passes: (a) tighten the 2-ply filter to gnubg's "tiny" filter; (b) use the pruning nets to choose the reply at inner nodes, as gnubg does; (c) split the candidates across the coach pool's workers; (d) with Frank's Task 0 answer permitting it, port `inputs.js` and `net.js` to C compiled to WASM with the JS kept as fallback, following `tools/build-wasm.sh` in the Reversiology clone; (e) make the coach's Normal depth 1-ply and Deep 2-ply. Write which step was taken and the final numbers.

- [ ] **Step 8: Commit** `Engine workers, pip-count fallback, bench; gate measured`.

---

# Milestone 2: Playable game

## Task 12: The game record

**Files:**
- Create: `src/game.js`, `src/session.js`
- Test: `test/game.test.js`, `test/session.test.js`

**Interfaces:**
- Consumes: `Position`, `legalPlays`, `outcome`, `opp`.
- Produces:
  - `class GameNode { id, parent, kind, side, dice, steps, pos, phase, children, lastChild, analysis, luck, depth }`. `kind` is `'root' | 'roll' | 'play' | 'double' | 'take' | 'pass' | 'resign'`; `pos` is the position after the node; `phase` is what happens next: `'opening'` (root: the opening roll), `'roll'` (the side to move rolls or doubles), `'play'` (dice rolled), `'answer'` (a double is offered to `pos.turn`), `'over'`.
  - `class Game { constructor({ cube = true }); root; current; cubeOn }` with
    - `roll(dice)`: at `'opening'` needs two different dice and gives the turn to side 1 if `dice[0] > dice[1]`, else side 2; at `'roll'` any dice. Returns the node, or `null` when not allowed. An existing child with the same dice is re-used.
    - `play(steps)`: at `'play'`; the steps must be one of `legalPlays`. Matching is by resulting position. Re-uses an existing child. Returns the node or `null`.
    - `canDouble(node = current)`: cube on, phase `'roll'`, owner 0 or the side to move, value < 64.
    - `double()`, `take()`, `pass()`, `resign(side)`.
    - `undo()`, `redo()`, `goTo(node)`, `line(node)`, `deleteBranch(node)` as in Reversiology.
    - `result(node = current)` → `null | { winner, mult, cube, points, how: 'off' | 'pass' | 'resign' }`.
    - `decisionBefore(node, side)` → the nearest earlier node at which `side` chose (phase `'play'` with more than one legal play, phase `'roll'` when it could double, or phase `'answer'`), for take-back.
  - `session.js`: `loadScore(storage)` → `{ you, ai }`; `addResult(score, result, humanSide)`; `saveScore(storage, score)`; `resetScore(storage)`. Key `backgammon.score.v1`. Garbage in storage reads as `{ you: 0, ai: 0 }`.

- [ ] **Step 1: Write the failing tests.**

`test/game.test.js`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../src/game.js';
import { legalPlays, Position, BAR } from '../src/board.js';

const first = (g) => legalPlays(g.current.pos, g.current.dice)[0].steps;

test('the opening roll decides who starts and can\'t be a double', () => {
  const g = new Game();
  assert.equal(g.current.phase, 'opening');
  assert.equal(g.roll([3, 3]), null);
  assert.equal(g.canDouble(), false);
  const r = g.roll([2, 5]);
  assert.equal(r.kind, 'roll');
  assert.equal(r.pos.turn, 2);
  assert.equal(r.phase, 'play');
});

test('a turn is a roll and a play, and the turn passes', () => {
  const g = new Game();
  g.roll([6, 5]);
  assert.equal(g.play([{ from: 0, to: 5, die: 5 }]), null, 'not a legal play');
  const n = g.play(first(g));
  assert.equal(n.kind, 'play');
  assert.equal(n.side, 1);
  assert.equal(n.pos.turn, 2);
  assert.equal(n.phase, 'roll');
});

test('take-back keeps the dice; a new line rolls again', () => {
  const g = new Game();
  g.roll([6, 5]);
  const a = g.play(first(g));
  g.undo();
  assert.equal(g.current.kind, 'roll');
  assert.deepEqual(g.current.dice, [6, 5]);
  const other = legalPlays(g.current.pos, [6, 5])[1].steps;
  const b = g.play(other);
  assert.notEqual(a, b);
  assert.equal(g.current.parent.children.length, 2);
  assert.equal(g.play(other), b, 'the same play re-uses its branch');
});

test('doubling: centre, ownership, take and pass', () => {
  const g = new Game();
  g.roll([6, 5]); g.play(first(g));
  assert.equal(g.canDouble(), true);
  const d = g.double();
  assert.equal(d.phase, 'answer');
  assert.equal(g.roll([1, 2]), null, 'a double must be answered first');
  const t = g.take();
  assert.deepEqual(t.pos.cube, { value: 2, owner: 1 }, 'side 2 doubled, side 1 owns the cube');
  assert.equal(t.pos.turn, 2);
  assert.equal(t.phase, 'roll');
  assert.equal(g.canDouble(), false, 'the doubler no longer has the cube');
  g.undo();
  const p = g.pass();
  assert.deepEqual(g.result(), { winner: 2, mult: 1, cube: 1, points: 1, how: 'pass' });
  assert.equal(p.phase, 'over');
});

test('no doubling with the cube off or at 64', () => {
  const off = new Game({ cube: false });
  off.roll([6, 5]); off.play(first(off));
  assert.equal(off.canDouble(), false);
  assert.equal(off.double(), null);
  const g = new Game();
  g.roll([6, 5]); g.play(first(g));
  g.current.pos.cube = { value: 64, owner: 2 };
  assert.equal(g.canDouble(), false);
});

test('results count gammons and the cube', () => {
  const g = new Game();
  g.roll([6, 5]);
  const n = g.play(first(g));
  n.pos.pts[1].fill(0);                       // side 1 has borne everything off
  n.pos.cube = { value: 4, owner: 2 };
  n.phase = 'over';
  // Side 2 still has its two checkers on its 24-point, in side 1's home board: a backgammon.
  assert.deepEqual(g.result(n), { winner: 1, mult: 3, cube: 4, points: 12, how: 'off' });
});

test('resigning loses the cube\'s value', () => {
  const g = new Game();
  g.roll([6, 5]); g.play(first(g));
  g.resign(2);
  assert.deepEqual(g.result(), { winner: 1, mult: 1, cube: 1, points: 1, how: 'resign' });
});

test('a roll that can\'t be played: the play node is empty and the turn passes', () => {
  const g = new Game();
  g.roll([6, 5]);
  const n = g.play(first(g));
  // Put side 2 on the bar against a closed board.
  n.pos.pts[2].fill(0); n.pos.pts[2][BAR] = 1; n.pos.pts[2][5] = 14;
  n.pos.pts[1].fill(0); for (let i = 0; i < 6; i++) n.pos.pts[1][i] = 2; n.pos.pts[1][7] = 3;
  g.roll([4, 3]);
  const none = g.play([]);
  assert.ok(none);
  assert.equal(none.steps.length, 0);
  assert.equal(none.pos.turn, 1);
  // Take-back for side 2 has no decision in that turn to return to.
  assert.equal(g.decisionBefore(g.current, 2), null);
});

test('decisionBefore finds the player\'s last real choice', () => {
  const g = new Game({ cube: false });
  g.roll([6, 5]);                     // side 1 to play
  const myRoll = g.current;
  g.play(first(g));
  g.roll([3, 1]); g.play(first(g));   // side 2
  g.roll([4, 2]);                     // side 1 again, dice rolled
  assert.equal(g.decisionBefore(g.current, 1), myRoll);
});
```

`test/session.test.js`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadScore, addResult, saveScore, resetScore } from '../src/session.js';

const store = () => { const m = new Map(); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };

test('the score adds points to the winner and survives a reload', () => {
  const s = store();
  let score = loadScore(s);
  assert.deepEqual(score, { you: 0, ai: 0 });
  score = addResult(score, { winner: 1, points: 4 }, 1);
  score = addResult(score, { winner: 2, points: 1 }, 1);
  saveScore(s, score);
  assert.deepEqual(loadScore(s), { you: 4, ai: 1 });
  resetScore(s);
  assert.deepEqual(loadScore(s), { you: 0, ai: 0 });
});

test('study games and broken storage don\'t count', () => {
  assert.deepEqual(addResult({ you: 2, ai: 3 }, { winner: 1, points: 2 }, 0), { you: 2, ai: 3 });
  const s = store();
  s.setItem('backgammon.score.v1', '{"you":"lots"');
  assert.deepEqual(loadScore(s), { you: 0, ai: 0 });
  s.setItem('backgammon.score.v1', '{"you":-4,"ai":2.5}');
  assert.deepEqual(loadScore(s), { you: 0, ai: 0 });
});
```

- [ ] **Step 2: Run** → fail. **Step 3: Implement** `game.js` in the style of `local/reversi-ref/game.js` (same `GameNode` fields where they apply, same branch re-use and `lastChild` handling). Rules to encode: a roll node's `pos` is the position unchanged with the turn set; a play node's `pos` comes from `legalPlays`; `double` leaves the turn with the doubler and sets phase `'answer'`; `take` doubles the value, gives the cube to the taker and returns to the doubler's `'roll'` phase with `canDouble` now false for them; `pass` and `resign` end the game for the current cube value; a play that bears off the last checker sets phase `'over'`. `decisionBefore` walks parents and skips play nodes whose roll had exactly one legal play.
- [ ] **Step 4: Run** → pass. **Step 5: Commit** `Game record: decisions as a tree, the cube, results, session score`.

## Task 13: Saving and loading

**Files:**
- Modify: `src/game.js`
- Test: `test/gametext.test.js`

**Interfaces:**
- Produces: `game.toText()` and `Game.fromText(text)`.

Format: a header line `backgammon 1 cube on` (or `cube off`), then one decision per line. `63: 24/18 13/10` is a roll and its play (the opening roll's first die is side 1's); `63:` alone is a roll not yet played; `Double`, `Take`, `Pass`, `Resign 1`. A variation is a block in parentheses on its own lines, placed after the line it replaces, and starts with the decision that differs. Blank lines and `#` comments are ignored.

- [ ] **Step 1: Write the failing test** (`test/gametext.test.js`):

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../src/game.js';
import { legalPlays } from '../src/board.js';
import { rng, rollDice, openingRoll } from '../src/dice.js';

// Plays a whole seeded game with the first legal play each turn, doubling once.
function playGame(seed, { cube = true, branch = false } = {}) {
  const r = rng(seed), g = new Game({ cube });
  g.roll(openingRoll(r));
  let turns = 0;
  while (g.current.phase !== 'over') {
    if (g.current.phase === 'roll') {
      if (cube && turns === 6 && g.canDouble()) { g.double(); g.take(); }
      g.roll(rollDice(r));
    }
    const plays = legalPlays(g.current.pos, g.current.dice);
    g.play(plays[0].steps);
    if (branch && turns === 3 && plays.length > 1) { g.undo(); g.play(plays[1].steps); g.undo(); g.play(plays[0].steps); }
    turns++;
  }
  return g;
}

test('a whole game with the cube and a variation round-trips', () => {
  for (const seed of [1, 2, 3]) {
    const g = playGame(seed, { branch: true });
    const text = g.toText();
    const back = Game.fromText(text);
    assert.equal(back.toText(), text, `seed ${seed}`);
    assert.deepEqual(back.result(back.line(back.root).at(-1)), g.result(g.current));
  }
});

test('the text reads as a game record', () => {
  const lines = playGame(1).toText().split('\n');
  assert.equal(lines[0], 'backgammon 1 cube on');
  assert.match(lines[1], /^[1-6][1-6]: \S/);
  assert.ok(lines.includes('Double') && lines.includes('Take'));
});

test('junk is refused with a reason', () => {
  assert.throws(() => Game.fromText(''), /no moves/);
  assert.throws(() => Game.fromText('hello world'), /isn't a game record/);
  assert.throws(() => Game.fromText('backgammon 1 cube on\n33: 24/21(2) 13/10(2)'), /opening roll/);
  assert.throws(() => Game.fromText('backgammon 1 cube on\n63: 24/18 13/11'), /isn't a legal play/);
  assert.throws(() => Game.fromText('backgammon 1 cube off\n63: 24/18 13/10\nDouble'), /cube/);
  assert.throws(() => Game.fromText('backgammon 1 cube on\n63: 24/18 13/10\n(52: 13/8 13/11'), /closing bracket/);
});

test('a game stopped mid-turn keeps its dice', () => {
  const g = new Game();
  g.roll([6, 3]);
  const back = Game.fromText(g.toText());
  const end = back.line(back.root).at(-1);
  assert.equal(end.phase, 'play');
  assert.deepEqual(end.dice, [6, 3]);
});
```

- [ ] **Step 2: Run** → fail. **Step 3: Implement**, writing plays with `formatPlay` and reading them with `parsePlay`. Error messages follow Reversiology's wording style ("it isn't a game record (…)", "there are no moves in it").
- [ ] **Step 4: Run** → pass. **Step 5: Commit** `Save and load games as text`.

## Task 14: Levels

**Files:**
- Create: `src/levels.js`, `tools/levels.js`
- Test: `test/levels.test.js`

**Interfaces:**
- Consumes: plays results (`{ plays: [{ steps, key, equity }] }`), cube results, `legalPlays`.
- Produces:
  - `LEVELS`: nine `{ name, blurb, plies, temp, miss, cubeNoise, cubeBias, doubles, maxTime? , wide? }`:

    | # | name | plies | temp | miss | cubeNoise | cubeBias | doubles |
    |---|---|---|---|---|---|---|---|
    | 0 | Pebble | 0 | 0.30 | 0.50 | — | — | false |
    | 1 | Seedling | 0 | 0.20 | 0.30 | — | — | false |
    | 2 | Sprout | 0 | 0.12 | 0.15 | 0.30 | 0.25 | true |
    | 3 | Reed | 0 | 0.08 | 0.08 | 0.20 | 0.15 | true |
    | 4 | Stream | 0 | 0.05 | 0.03 | 0.12 | 0.08 | true |
    | 5 | River | 0 | 0 | 0 | 0.06 | 0.03 | true |
    | 6 | Mountain | 1 | 0 | 0 | 0.03 | 0 | true |
    | 7 | Dragon | 2 | 0 | 0 | 0 | 0 | true |
    | 8 | Phoenix | 2 (wide, maxTime 10000) | 0 | 0 | 0 | 0 | true |

    `temp` is in equity: a play that much worse is e times less likely. `cubeBias` is subtracted from the level's view of its doubling equity (it doubles late) and added to its view of taking (it takes too much). These are starting values; Task 25 tunes them.
  - `levelSearch(level)` → `{ plies, wide, maxTime }`.
  - `beginnerPlay(pos, dice, rand)` → steps: one of two habits by coin flip. "Hitter": among the legal plays, the one with the most hits, ties by fewest own blots, then at random. "Runner": the play that moves the rearmost checkers furthest (maximise the fall in the highest occupied point, then the pip sum of the two rearmost), ties at random.
  - `pickLevelPlay(results, level, pos, dice, rand)` → steps.
  - `levelDoubles(cube, level, rand)` → boolean; `levelTakes(cube, level, rand)` → boolean, where `cube` is the pre-roll result's `cube` for the side deciding.
  - `nextLevel(index, won)` kept from Reversiology's ladder.

- [ ] **Step 1: Write the failing test** (`test/levels.test.js`):

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LEVELS, pickLevelPlay, beginnerPlay, levelDoubles, levelTakes, levelSearch } from '../src/levels.js';
import { Position, legalPlays } from '../src/board.js';
import { rng } from '../src/dice.js';

const start = Position.start();
const results = dice => ({ plays: legalPlays(start, dice).map((p, i) => ({ steps: p.steps, key: p.pos.key(), equity: -i * 0.03 })) });

test('nine levels, steadily stricter', () => {
  assert.equal(LEVELS.length, 9);
  assert.deepEqual(LEVELS.map(l => l.name), ['Pebble', 'Seedling', 'Sprout', 'Reed', 'Stream', 'River', 'Mountain', 'Dragon', 'Phoenix']);
  for (let i = 1; i < 9; i++) {
    assert.ok(LEVELS[i].temp <= LEVELS[i - 1].temp && LEVELS[i].miss <= LEVELS[i - 1].miss && LEVELS[i].plies >= LEVELS[i - 1].plies, LEVELS[i].name);
  }
  assert.deepEqual(levelSearch(LEVELS[8]), { plies: 2, wide: true, maxTime: 10000 });
});

test('the top levels always play the best move', () => {
  const r = results([3, 1]);
  for (const i of [5, 6, 7, 8]) for (let s = 1; s < 20; s++) assert.equal(pickLevelPlay(r, LEVELS[i], start, [3, 1], rng(s)), r.plays[0].steps);
});

test('loose levels pick worse plays sometimes, and always a legal one', () => {
  const r = results([3, 1]), rand = rng(5);
  const legal = new Set(legalPlays(start, [3, 1]).map(p => p.pos.key()));
  let notBest = 0;
  for (let i = 0; i < 300; i++) {
    const steps = pickLevelPlay(r, LEVELS[0], start, [3, 1], rand);
    const hit = legalPlays(start, [3, 1]).find(p => p.steps === steps || JSON.stringify(p.steps) === JSON.stringify(steps));
    assert.ok(hit && legal.has(hit.pos.key()));
    if (steps !== r.plays[0].steps) notBest++;
  }
  assert.ok(notBest > 100, `Pebble strayed ${notBest}/300`);
});

test('a beginner\'s move is legal, and with no choice it is the only play', () => {
  const rand = rng(2);
  for (let i = 0; i < 50; i++) {
    const steps = beginnerPlay(start, [6, 5], rand);
    assert.ok(legalPlays(start, [6, 5]).some(p => JSON.stringify(p.steps) === JSON.stringify(steps)));
  }
});

test('cube habits by level', () => {
  const clear = { nd: 0.6, dt: 0.9, dp: 1, double: 'take', take: true, mayDouble: true };
  const none = { nd: 0.1, dt: -0.2, dp: 1, double: 'no', take: true, mayDouble: true };
  const rand = rng(9);
  assert.equal(levelDoubles(clear, LEVELS[0], rand), false, 'Pebble never doubles');
  assert.equal(levelDoubles(clear, LEVELS[7], rand), true);
  assert.equal(levelDoubles(none, LEVELS[7], rand), false);
  assert.equal(levelDoubles({ ...clear, mayDouble: false }, LEVELS[7], rand), false);
  assert.equal(levelTakes({ ...clear, dt: 1.4, take: false }, LEVELS[7], rand), false);
  assert.equal(levelTakes(clear, LEVELS[7], rand), true);
  let takes = 0;
  for (let i = 0; i < 200; i++) if (levelTakes({ ...clear, dt: 1.15, take: false }, LEVELS[2], rand)) takes++;
  assert.ok(takes > 60, `Sprout takes a small pass ${takes}/200 times`);
});
```

- [ ] **Step 2: Run** → fail. **Step 3: Implement**, following `local/reversi-ref/levels.js` for the softmax pick. `levelDoubles`: false unless `level.doubles && cube.mayDouble`; otherwise with `n = gaussian(rand) × cubeNoise`, double when `min(cube.dt, 1) − cube.nd + n − cubeBias > 0` and `cube.nd + n ≤ 1` (not too good). `levelTakes`: take when `cube.dt + n − cubeBias ≤ 1`.
- [ ] **Step 4: `tools/levels.js`.** `node tools/levels.js <a> <b> [games=200] [seed=1]`: cubeless games between two levels through `Engine.run` and `pickLevelPlay`, each seed's dice played twice with sides swapped, printing wins, the upper level's score and points per game. Run `node tools/levels.js 0 1 20` to see it work; the full calibration is Task 25.
- [ ] **Step 5: Run** all tests → pass. **Commit** `Nine levels: the same nets, held back; cube habits by level`.

## Task 15: The board

**Files:**
- Create: `src/view.js`
- Modify: `style.css`
- Test: `test/view.test.js`

**Interfaces:**
- Produces `class BoardView { constructor(el, { onPoint, onHover, onCursor }); render(state); moveCursor(delta); focusSlot(slot) }`.
  - Slots are what can be clicked or focused: `0–23` points in **side 1's** numbering, `'bar1'`, `'bar2'`, `'off1'`, `'off2'`. `onPoint(slot)` fires on click, tap or Enter.
  - `state = { pos, bottom, dice, used, cube: { value, owner, offered }, selected, targets: [slot], marks: [{ slot, color, label }], ghost: [{ slot, side }], last: [{ fromSlot, toSlot, side }], numbers: boolean, pips: boolean, animate: { steps, side } | null, cursor: slot | null }`. `bottom` is the side whose home board is at the bottom right.
  - `layout(slot, index, bottom)` → `{ x, y }`, exported for tests: the centre of the `index`-th checker on a slot.
  - `slotOf(side, i)` → the slot for a side's own point index (`i` 0–23, 24 = bar, −1 = off); `pointOf(side, slot)` the inverse. Exported from `view.js`.

Geometry: SVG `viewBox="0 0 1300 1000"`. Twelve points across each half with a 100-wide bar in the middle and a 100-wide tray on the right; point width 90, checker radius 42, five checkers stack then a count label. With `bottom = 1`, side 1's points 1–6 are bottom right running right to left, 7–12 bottom left, 13–18 top left running left to right, 19–24 top right. Point numbers along the edge show the numbering of the side to move. Dice sit in the right half's middle for the bottom side and the left half's for the top side; used dice are dimmed. The cube sits on the bar: centred, or near its owner's edge; when offered, in the middle of the receiving side's half.

- [ ] **Step 1: Write the failing test** (`test/view.test.js`), geometry only:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { layout, slotOf, pointOf } from '../src/view.js';

test('slots and each side\'s points map both ways', () => {
  for (const side of [1, 2]) for (let i = -1; i <= 24; i++) assert.equal(pointOf(side, slotOf(side, i)), i);
  assert.equal(slotOf(1, 5), 5);
  assert.equal(slotOf(2, 5), 18, 'side 2\'s 6-point is side 1\'s 19-point');
  assert.equal(slotOf(2, 24), 'bar2');
  assert.equal(slotOf(1, -1), 'off1');
});

test('the home board of the bottom side is bottom right', () => {
  const ace = layout(0, 0, 1), six = layout(5, 0, 1), far = layout(23, 0, 1), mid = layout(12, 0, 1);
  assert.ok(ace.y > 500 && six.y > 500 && ace.x > six.x && six.x > 650, 'points 1-6 bottom right, 1 outermost');
  assert.ok(far.y < 500 && far.x > 650, 'point 24 top right');
  assert.ok(mid.y < 500 && mid.x < 650, 'point 13 top left');
  const flipped = layout(0, 0, 2);
  assert.ok(flipped.y < 500, 'with side 2 at the bottom, side 1\'s home is at the top');
});

test('checkers stack away from the edge and never overlap within five', () => {
  const ys = [0, 1, 2, 3, 4].map(i => layout(5, i, 1).y);
  for (let i = 1; i < 5; i++) assert.ok(ys[i - 1] - ys[i] >= 80, 'bottom points stack upward');
  const top = [0, 1].map(i => layout(18, i, 1).y);
  assert.ok(top[1] - top[0] >= 80, 'top points stack downward');
});
```

- [ ] **Step 2: Run** → fail. **Step 3: Implement**, modelled on `local/reversi-ref/view.js`: build the static SVG once (board, points, bar, tray, gradients for the two checker colours using Reversiology's `gB`/`gW`), redraw the dynamic layers in `render`. Layers: checkers, dice, cube, targets (rings on destination slots), marks, ghosts (translucent checkers for a previewed play), last-move arrows, cursor. Each slot gets a transparent hit area with `data-slot`. Checker moves animate with a CSS transition on `transform` (180 ms per step, staggered); `animate` plays the given steps in order. Keyboard: the SVG is focusable; arrow keys call `moveCursor`, Enter fires `onPoint` on the cursor slot. Add the board's CSS to `style.css` under a `/* board */` block, re-using the existing colour variables.
- [ ] **Step 4: Run** → pass. **Step 5: Commit** `SVG board: points, bar, tray, dice, cube`.

## Task 16: Playing a game

**Files:**
- Modify: `src/app.js`, `index.html`, `style.css`
- Test: `test/flow.test.js`, browser checks

**Interfaces:**
- Consumes: everything so far.
- Produces: a page on which a full cubeless game can be played against any level, and `window.gammon`:
  - `game`, `settings`, `state()` → `{ phase, turn, dice, steps: string, canRoll, canDouble, canDone, aiThinking, coachBusy, over, result, score }`;
  - `newGame({ human, level, cube, seed })` (`seed` makes the dice repeatable; `human` 1, 2 or 0 for study);
  - `roll(d1, d2)` (with arguments sets the dice, for tests; without rolls), `play('24/18 13/10')` (makes the steps and presses Done), `step(slot)` (one board click), `undoStep()`, `done()`, `takeBack()`, `double()`, `take()`, `pass()`, `resign()`;
  - `settle()` → a promise that resolves when no AI move, animation or timer is pending;
  - `render`, `sounds`, `playSound`.
- A small pure module for the turn in progress so it can be tested in node: `src/turn.js` exporting `class Turn { constructor(pos, dice); click(point) → 'moved' | 'selected' | 'cleared' | 'none'; undo(); steps; selected; targets(); complete; forced }` where `point` is the mover's own index (0–24, −1 for off).

`Turn` rules: clicking one of your checkers that can move selects it and `targets()` lists its destinations (`destinations` from `board.js`); if it has exactly one destination it moves at once (no longer: since feel pass 1 it is picked up like any other); clicking a target moves the selected checker along that destination's path; clicking elsewhere clears the selection. `undo()` takes back the last path as a whole. `forced` is true when the roll has exactly one legal play or none; then `steps` is pre-filled and `complete` is true.

- [ ] **Step 1: Write the failing test** (`test/flow.test.js`):

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Turn } from '../src/turn.js';
import { Position, BAR, formatPlay, legalPlays } from '../src/board.js';
import { setup } from './board.test.js';

test('click a checker, then a destination', () => {
  const t = new Turn(Position.start(), [6, 5]);
  assert.equal(t.click(23), 'selected');
  assert.deepEqual(t.targets().sort((a, b) => a - b), [12, 17]);
  assert.equal(t.click(12), 'moved');
  assert.equal(formatPlay(t.steps), '24/18 18/13');
  assert.equal(t.complete, true);
});

test('a checker with one destination moves on the first click', () => {
  const p = setup({ 24: 1, 1: 14 }, { 7: 2 });
  const t = new Turn(p, [6, 5]);
  assert.equal(t.forced, true, 'the only legal play is filled in');
  assert.equal(formatPlay(t.steps), '24/19 19/13');
  assert.equal(t.complete, true);
});

test('undo takes back one checker move at a time', () => {
  const t = new Turn(Position.start(), [3, 1]);
  t.click(7); t.click(4);
  assert.equal(formatPlay(t.steps), '8/5');
  assert.equal(t.complete, false);
  assert.equal(t.click(5), 'moved', 'the 6-point checker has one place to go with the 1');
  assert.equal(t.complete, true);
  t.undo();
  assert.equal(formatPlay(t.steps), '8/5');
  t.undo();
  assert.equal(t.steps.length, 0);
});

test('clicks that mean nothing do nothing', () => {
  const t = new Turn(Position.start(), [3, 1]);
  assert.equal(t.click(0), 'none', 'an empty point');
  assert.equal(t.click(BAR), 'none');
  t.click(7);
  assert.equal(t.click(20), 'cleared');
  assert.equal(t.selected, null);
});

test('no legal play: forced, empty and complete', () => {
  const p = setup({ bar: 1, 6: 14 }, { 4: 2, 3: 2 });
  const t = new Turn(p, [4, 3]);
  assert.deepEqual([t.forced, t.complete, t.steps.length], [true, true, 0]);
});

test('whatever is clicked, a finished turn is a legal play', () => {
  const t = new Turn(Position.start(), [4, 4]);
  for (const pt of [23, 19, 23, 19, 12, 8, 12, 8, 5, 1, 7, 3]) { if (t.complete) break; t.click(pt); }
  assert.ok(t.complete);
  assert.ok(legalPlays(Position.start(), [4, 4]).some(p => formatPlay(p.steps) === formatPlay(t.steps)));
});
```

- [ ] **Step 2: Run** → fail. **Step 3: Implement `src/turn.js`.** **Step 4: Run** → pass.

- [ ] **Step 5: The page.** Rebuild `app.js` from `local/reversi-ref/app.js`, keeping its sections and helper names (`settings`, `DEFAULTS`, `STORE = 'backgammon.v1'`, `flash`, `afterChange`, `render`, `renderNav`, `renderStatus`, `save`, `load`, `exportGame`, `importGame`, `openNewGame`, `setupDialog`, `setupControls`, `syncOptions`, `cancelAI`, `aiMove`, `goTo`, `nav`, `takeBack`, `resign`) and removing puzzles, openings and handicap. New for this task:
  - **Controls row:** Roll (`#btnRoll`, Space), Done (`#btnDone`, Enter), Undo move (`#btnUndoStep`, Backspace), Take back, Hint, Their idea, AI move, Resign, New game. Hint and Their idea are disabled until Milestone 3.
  - **Flow:** `phase` comes from `game.current.phase`. On the human's `'roll'` phase show Roll; with "Roll for me" on (the default when this was written; off by default since feel pass 1) and no right to double, roll after 400 ms. On `'play'` create a `Turn`; the board shows `applySteps(pos, turn.steps)`, the selection and targets. Done calls `game.play(turn.steps)`. A forced turn shows its play and waits for Done; a turn with no play shows "No legal move" and passes after 1200 ms.
  - **AI turn:** roll with `rollDice` (or the seeded generator), search with `levelSearch(level)`, pick with `pickLevelPlay`, animate the steps, then `game.play`. Board clicks during the AI's turn or its animation are ignored. Every asynchronous continuation checks a token (`aiToken`, as in Reversiology) so that take-back, New game, navigation or load cancels it.
  - **Take-back:** `game.goTo(game.decisionBefore(current, human))`, cancelling the AI and coach. In study mode, one decision of either side. Disabled when there is no earlier decision.
  - **New game dialog:** You play (First to roll decides; choose side 1, side 2 or Both), opponent level list, "Doubling cube" checkbox (stored now, acted on in Task 21).
  - **Header:** pip counts and checkers off for both sides.
  - **Persistence:** autosave `{ text: game.toText(), path, settings }`; `load()` wraps `Game.fromText` in try/catch, discards a broken save with `flash('Your saved game could not be read, so a new one was started.')` and returns false.
  - **Guards:** `done()`, `roll()` and `double()` return at once unless the phase and `state().can*` allow them, so a second activation is a no-op.
  - **Sounds:** re-use Reversiology's `disc` sound for a checker landing, `corner` for a hit, add a short dice rattle to `SOUNDS`.

- [ ] **Step 6: Browser checks** through the `gammon` preview with `javascript_tool`; each is a script whose last expression is the value to check. Record pass or fail for each in `docs/progress.md`.
  1. `await gammon.newGame({ human: 1, level: 5, cube: false, seed: 11 }); await gammon.settle(); gammon.state().phase` → `'play'` or `'roll'`, no console errors.
  2. A full game: loop `while (!gammon.state().over) { if (gammon.state().canRoll) gammon.roll(); await gammon.settle(); if (gammon.state().phase === 'play' && gammon.state().turn === 1) { <click the first legal play via gammon.play(formatted)>; } await gammon.settle(); }` → ends with `result.winner` 1 or 2 and the sum of both sides' checkers plus off equal to 30 throughout.
  3. Review Focus 2: start an AI turn with level 8, call `gammon.takeBack()` (or `newGame`) before `settle()`, then `await gammon.settle()` → `state().aiThinking === false` and the position is the one take-back went to; no play node was added after it.
  4. Review Focus 4: call `gammon.done(); gammon.done();` on a complete turn → exactly one play node added. Call `gammon.step(slot)` during the AI's animation → `state().steps` unchanged.
  5. Review Focus 3: `localStorage.setItem('backgammon.v1', '{"text":"backgammon 1 cube on\\n63: 24/18 13/1')`, reload → a new game, the flash message shown, no console errors. Repeat with `'not json'`.
  6. Review Focus 1: `gammon.newGame({ human: 1, level: 5, cube: false, seed: 11 })`, then load a text game (via `importGame`) that puts the human on the bar against a closed board → rolling shows "No legal move", the turn passes by itself, and take-back from the next turn returns to the human's last real decision.
  7. Reload mid-game → the same position, dice and step list.

- [ ] **Step 7: Commit** `Playable game: dice, moving checkers, AI levels, take-back, save and load`.

---

# Milestone 3: Coach

## Task 17: Grades, luck, hints and key moments

**Files:**
- Create: `src/coach.js`
- Test: `test/coach.test.js`

**Interfaces:**
- Consumes: engine results (`kind: 'plays'` and `kind: 'preroll'`).
- Produces:
  - `GRADES` (labels and colours from Global Constraints); `classify(loss, wrLoss)` → grade key.
  - `annotate(an)` → the same result with `side1Win` (side 1's chance of winning the game: `out[0]` for the mover, flipped for side 2) and, per play, `win` (`1 − ` the opponent's win after it).
  - `gradePlay(before, key)` → `null | { grade, loss, wrLoss, mover, best: { steps, text, equity }, played: { steps, text, equity }, alternatives: [play], plies, forced }` where `before` is the plays result for the roll and `key` the played position's key. `null` until the result has the play read at the top ply reached, or when the roll had one legal play or none (`forced` plays are not graded).
  - `gradesNode(node, human, gradeAI)` → whether the coach grades this node (play, double, take, pass; the player's own, the AI's only when asked, both in study).
  - `luckOf(preroll, dice)` → `equity of this roll − weighted mean of preroll.rolls`; `luckLabel(luck)` → `'' | 'lucky' | 'very lucky' | 'unlucky' | 'very unlucky'` at ±0.15 and ±0.35.
  - `hintList(an, max = 5)` → `[{ steps, text, rank, color, label, sub }]`: plays within 0.12 of the best, coloured by loss with the grade colours, `label` the loss as `−0.031` (best: `best`), `sub` the win chance in percent.
  - `stakeLine(an, cube, who)` → e.g. `'You +0.42 of 2'`, `'Even'`.
  - `keyMoments(line, human)` → up to three graded nodes with the largest losses at mistake size or above, in game order.
  - `totals(line, side)` → `{ errors, luck, decisions }` (sums of loss and luck for a side).

- [ ] **Step 1: Write the failing test** (`test/coach.test.js`):

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GRADES, classify, annotate, gradePlay, luckOf, luckLabel, hintList, stakeLine, keyMoments, totals } from '../src/coach.js';

const play = (key, equity, win, plies = 2) => ({ key, steps: [{ from: 7, to: 4, die: 3 }], text: key, equity, cubeless: equity, out: [1 - win, 0, 0, 0, 0], plies });
const before = () => annotate({ kind: 'plays', turn: 1, dice: [3, 1], plies: 2, plays: [
  play('a', 0.20, 0.60), play('b', 0.19, 0.598), play('c', 0.16, 0.58), play('d', 0.12, 0.56), play('e', 0.02, 0.50), play('f', -0.30, 0.34),
] });

test('grade thresholds', () => {
  assert.deepEqual([0, 0.02, 0.021, 0.05, 0.051, 0.10, 0.101].map(l => classify(l, 0)), ['best', 'good', 'inaccuracy', 'inaccuracy', 'mistake', 'mistake', 'blunder']);
  assert.equal(classify(0.03, 0.12), 'mistake', 'giving up 12 points of winning chance is never small');
  assert.equal(Object.keys(GRADES).join(), 'best,good,inaccuracy,mistake,blunder');
});

test('a play is graded against the best', () => {
  const b = before();
  assert.equal(gradePlay(b, 'a').grade, 'best');
  assert.equal(gradePlay(b, 'b').grade, 'good');
  assert.equal(gradePlay(b, 'c').grade, 'inaccuracy');
  const d = gradePlay(b, 'd');
  assert.equal(d.grade, 'mistake');
  assert.ok(Math.abs(d.loss - 0.08) < 1e-9 && Math.abs(d.wrLoss - 0.04) < 1e-9);
  assert.equal(d.best.text, 'a');
  assert.equal(gradePlay(b, 'f').grade, 'blunder');
  assert.equal(gradePlay(b, 'zzz'), null);
});

test('forced plays and unread plays are not graded', () => {
  const one = annotate({ kind: 'plays', turn: 1, dice: [6, 6], plies: 2, plays: [play('only', -0.4, 0.3)] });
  assert.equal(gradePlay(one, 'only'), null);
  const b = before();
  b.plays[4].plies = 0;                       // filtered out before the deep read
  assert.equal(gradePlay(b, 'e').grade, 'blunder', 'a play too poor to read deeply is still graded, by its shallow equity');
});

test('luck is the roll against the average roll', () => {
  const rolls = [];
  for (let d1 = 1; d1 <= 6; d1++) for (let d2 = 1; d2 <= d1; d2++) rolls.push({ d1, d2, weight: d1 === d2 ? 1 : 2, equity: d1 === d2 ? 0.5 : 0 });
  const pre = { kind: 'preroll', rolls };
  const mean = 6 * 0.5 / 36;
  assert.ok(Math.abs(luckOf(pre, [4, 4]) - (0.5 - mean)) < 1e-9);
  assert.ok(Math.abs(luckOf(pre, [2, 5]) - (0 - mean)) < 1e-9, 'dice in either order');
  assert.deepEqual([0.4, 0.2, 0.05, -0.2, -0.5].map(luckLabel), ['very lucky', 'lucky', '', 'unlucky', 'very unlucky']);
});

test('hints list the plays worth considering', () => {
  const h = hintList(before());
  assert.deepEqual(h.map(x => x.text), ['a', 'b', 'c', 'd']);
  assert.equal(h[0].label, 'best');
  assert.equal(h[2].label, '−0.040');
  assert.equal(h[0].sub, '60%');
});

test('the stake line', () => {
  assert.equal(stakeLine({ turn: 1, equity: 0.21 }, { value: 2 }, s => s === 1 ? 'You' : 'AI'), 'You +0.42 of 2');
  assert.equal(stakeLine({ turn: 2, equity: 0.5 }, { value: 1 }, s => s === 1 ? 'You' : 'AI'), 'AI +0.50 of 1');
  assert.equal(stakeLine({ turn: 1, equity: 0.004 }, { value: 4 }, () => 'You'), 'Even');
});

test('key moments and totals', () => {
  const node = (side, loss, grade, luck = 0, kind = 'play') => ({ kind, side, luck, grade: loss == null ? null : { loss, grade } });
  const line = [node(1, 0.02, 'good'), node(2, 0.3, 'blunder'), node(1, 0.12, 'blunder'), node(1, 0.06, 'mistake'), node(1, 0.2, 'blunder'), node(1, 0.09, 'mistake'), node(1, null, null, 0.3, 'roll')];
  assert.deepEqual(keyMoments(line, 1).map(n => n.grade.loss), [0.12, 0.2, 0.09]);
  const t = totals(line, 1);
  assert.ok(Math.abs(t.errors - 0.49) < 1e-9 && Math.abs(t.luck - 0.3) < 1e-9 && t.decisions === 5);
});
```

- [ ] **Step 2: Run** → fail. **Step 3: Implement**, following `local/reversi-ref/coach.js` for shape. **Step 4: Run** → pass.
- [ ] **Step 5: Commit** `Coach numbers: grades in equity lost, luck, hints, key moments`.

## Task 18: What a position holds, and why one play beats another

**Files:**
- Create: `src/concepts.js`, `src/explain.js`
- Test: `test/concepts.test.js`, `test/explain.test.js`

**Interfaces:**
- Produces in `concepts.js` (all take a `Position` and a side, in that side's own numbering):
  - `blots(pos, side)` → `[point]`; `madePoints(pos, side)` → `[point]` (two or more checkers, excluding the bar).
  - `shots(pos, side)` → `{ rolls, blots: [{ point, rolls }] }`: of the 36 rolls, how many let the other side hit at least one of `side`'s blots (by `legalPlays` over the 21 rolls, counting a roll when any legal play hits), and per blot.
  - `longestPrime(pos, side)` → `{ length, from, to }`: the longest run of consecutive made points.
  - `contact(pos)` → whether any checker of one side still has to pass a checker of the other.
  - `pipLead(pos, side)`; `homeBoardPoints(pos, side)` → made points among 1–6; `anchors(pos, side)` → made points among 19–24; `makeable(pos, dice)` → points the mover can newly make with this roll.
- Produces in `explain.js`:
  - `playFacts({ before, played, best, mover, reads })` → `[{ kind, ... }]`, the differences between the played position and the best one, in the order of the spec's list: `hit` (`{ kind: 'hit', which: 'missed' | 'made', point, pips }`), `shots` (`{ played, best }`), `point` (`{ which: 'missed' | 'broken' | 'made', point, name: 'home' | 'bar' | 'anchor' | 'outer' }`), `prime` (`{ played, best }` lengths), `race` (`{ lead }`, only when `!contact` or the lead changed sides), `gammon` (`{ played, best, side: 'win' | 'lose' }`, when the gammon chance differs by ≥ 0.04), `bearoff` (`{ which: 'off' | 'safe', wasted }`).
  - `cubeFacts(cube, out, spread, action)` → `[{ kind: 'winchance', value }, { kind: 'gammons', value }, { kind: 'volatile', value: spread }, { kind: 'toogood' }, …]` for wording.
  - `holds(facts, grade)` → the facts allowed to be said: none unless the grade is inaccuracy or worse; each fact only if its numbers differ enough (shots by ≥ 4 rolls, prime by ≥ 1, pips by ≥ 4).

- [ ] **Step 1: Write the failing tests.** `test/concepts.test.js`:

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Position } from '../src/board.js';
import { blots, madePoints, shots, longestPrime, contact, pipLead, homeBoardPoints, anchors, makeable } from '../src/concepts.js';
import { setup } from './board.test.js';

test('the start position', () => {
  const p = Position.start();
  assert.deepEqual(blots(p, 1), []);
  assert.deepEqual(madePoints(p, 1), [5, 7, 12, 23]);
  assert.equal(shots(p, 1).rolls, 0);
  assert.equal(longestPrime(p, 1).length, 1);
  assert.equal(contact(p), true);
  assert.equal(pipLead(p, 1), 0);
  assert.deepEqual(homeBoardPoints(p, 1), [5]);
  assert.deepEqual(anchors(p, 1), [23]);
  assert.deepEqual(makeable(p, [3, 1]), [4], '8/5 6/5 makes the 5-point');
});

test('shots are counted roll by roll, blocks included', () => {
  // Side 2 is to roll with one checker on its 21-point, six pips from side 1's
  // blot (side 1's 10-point is side 2's 15-point). Side 1's stack on its
  // 6-point is side 2's 19-point, which blocks a 2.
  // Hits: any 6 (11 rolls), 5-1 and 4-2 (2 each, 4 then 2), 3-3 (1). 2-2 is blocked. 16 in all.
  const p = setup({ 21: 1, 1: 14 }, { 10: 1, 6: 14 }, 2);
  const s = shots(p, 1);
  assert.deepEqual(s.blots, [{ point: 9, rolls: 16 }]);
  assert.equal(s.rolls, 16);
});

test('primes and races', () => {
  const p = setup({ 8: 2, 7: 2, 6: 2, 5: 2, 4: 2, 3: 5 }, { 24: 2, 1: 13 });
  assert.deepEqual(longestPrime(p, 1), { length: 5, from: 3, to: 7 });
  const race = setup({ 6: 5, 5: 5, 4: 5 }, { 6: 5, 5: 5, 3: 5 });
  assert.equal(contact(race), false);
  assert.equal(pipLead(race, 1), -5, 'side 1 has 75 pips to go, side 2 has 70');
});
```

`test/explain.test.js`: build pairs of positions with `setup`, play two different legal plays of the same roll with `parsePlay`, and assert on `playFacts` — one test per fact kind where it should appear, and one where it should not:
  1. `hit`: a roll that can hit a blot; played = a play that doesn't, best = one that does → a `hit` fact with `which: 'missed'` and the pips it would send back (the blot's distance travelled).
  2. `shots`: played leaves a blot open to 11+ rolls, best leaves none → `shots` with `played > best`.
  3. `point`: 3-1 from the start, played `24/21 6/5`, best `8/5 6/5` → `point` `{ which: 'missed', point: 4, name: 'home' }`.
  4. `prime`: best extends a 3-prime to 4, played doesn't.
  5. `race`: a no-contact position → a `race` fact; a contact position with an unchanged lead → none.
  6. `gammon`: `reads` giving gammon chances 0.30 vs 0.20 → a `gammon` fact; 0.21 vs 0.20 → none.
  7. `bearoff`: played moves within the home board, best bears a checker off.
  8. `holds`: with grade `good` returns `[]`; with grade `mistake` drops a `shots` fact whose difference is 2 rolls and keeps one whose difference is 10.
  9. `cubeFacts`: `out[0] = 0.8` → a `winchance` fact with value 0.8; `out[1] = 0.4` → a `gammons` fact; `double: 'toogood'` → a `toogood` fact.

  Write each as a full test with literal positions and expected fact objects; derive every expected number by hand.

- [ ] **Step 2: Run** → fail. **Step 3: Implement.** **Step 4: Run** → pass.
- [ ] **Step 5: Commit** `Concepts (shots, points, primes, race) and the facts behind a grade`.

## Task 19: The coach's words

**Files:**
- Create: `src/wording.js`, `tools/explain-demo.js`
- Test: `test/wording.test.js`

**Interfaces:**
- Consumes: `GRADES`, facts from `explain.js`, `formatPlay`.
- Produces (same names as Reversiology's `wording.js` where the role is the same):
  - `COACH_FOR` = `[{ key: 'auto', name: 'Match the AI level' }, { key: 'beginner', name: 'Beginner' }, { key: 'club', name: 'Improving player' }, { key: 'strong', name: 'Strong player' }]`; `resolveLevel(coachFor, aiLevel)` → `'beginner'` (levels 0–2), `'club'` (3–5) or `'strong'` (6–8) under `auto`.
  - `gradeLabel(key, level)`; `levelGrade(g, level, facts)` → `{ key, flagged }` (beginners are not shown inaccuracies as faults).
  - `lossText(g, level)`: beginner → `'gave up about 6 games in 100'` from `wrLoss`; others → `'−0.081'`.
  - `verdict(g, level, shown)` → the headline, e.g. `'Mistake: 13/9 6/5 — better was 8/5 6/5.'`.
  - `describe(facts, ctx)` → `[sentence]`, at most two, in fact order; `ctx = { level, who, whose }`.
  - `cubeVerdict(grade, level)` and `describeCube(facts, ctx)`.
  - `luckText(label, who)` → `'Lucky roll for you.'` etc.; `hideAnswer(lines, texts)` (blank the play text when "Find better moves yourself" is on).
  - `positionNotes(pos, side)` → short notes for "Their idea" and the status line (`'You have 3 checkers on the bar.'`, `'You lead the race by 14 pips.'`).

Wording rules: plain words; no joke lines; never claim more than the fact (say "leaves a blot that 11 rolls in 36 hit", not "gets hit"); points are named by number, with "bar-point" for the 7 and "5-point" style for the rest; beginner sentences avoid "equity", "prime", "anchor" and "volatile" and say "a wall of points", "a safe point in their home board", "the next roll can change a lot".

- [ ] **Step 1: Write the failing test** (`test/wording.test.js`): one test per fact kind and level giving the exact sentence, and tests that (a) `describe` returns at most two sentences, (b) beginner output contains none of the words `equity`, `prime`, `anchor`, `volatile`, `cubeful`, (c) `verdict` for `best` is `'Best move.'` at every level, (d) `lossText` rounds 0.057 to "about 6 games in 100", (e) `hideAnswer` removes every occurrence of the best play's text, (f) `cubeVerdict` gives distinct sentences for: missed double, doubled too early, right to double, too good to double, right take, wrong take, right pass, wrong pass. Write the expected sentences first, as the copy deck, in the test file; then the implementation makes them true. Target sentences (use these exact strings):

  | fact | beginner | strong |
  |---|---|---|
  | hit missed | `You could have hit the checker on your 5-point and sent it back 20 pips.` | `Missed hit on the 5-point (20 pips).` |
  | shots | `That leaves a checker alone where 11 rolls in 36 hit it; the better play leaves none.` | `Leaves 11 shots; the better play leaves none.` |
  | point missed (home) | `You could have made your 5-point, a strong point in your home board.` | `Misses the 5-point.` |
  | prime | `The better play builds a wall of 4 points in a row, which is hard to get past.` | `The better play makes a 4-prime.` |
  | race | `It is now a race, and you are 12 pips behind.` | `Race: 12 pips behind.` |
  | gammon (win) | `The better play wins a double game more often.` | `Gives up gammon chances (30% against 20%).` |
  | bearoff off | `Taking a checker off was better: every checker off is one roll closer.` | `Bearing off was better.` |
  | missed double | `You could have doubled: you win about 78 games in 100 from here.` | `Missed double (78%).` |
  | too early | `Too soon to double: at about 60 in 100 you give away the cube for little.` | `Not a double yet (60%).` |
  | wrong take | `Passing was better: you win only about 18 games in 100, and you need about 25 to take.` | `Pass: 18% is below the take point.` |
  | wrong pass | `You could have taken: you still win about 32 games in 100, more than the 25 you need.` | `Take: 32% is enough.` |
  | too good | `Better not to double: you can play on and win a double game.` | `Too good to double: play on for the gammon.` |

  `club` uses the beginner sentence with the percentage appended where the strong form has one.

- [ ] **Step 2: Run** → fail. **Step 3: Implement.** **Step 4: Run** → pass.
- [ ] **Step 5:** `tools/explain-demo.js [seed]` plays a seeded Sprout-vs-Dragon game in node with the coach at 2-ply and prints every graded decision with its verdict and reasons at beginner and strong level. Run it for three seeds, read the output, and fix any sentence that is false for its position (add a test for each fix). Paste ten sample lines into `docs/progress.md`.
- [ ] **Step 6: Commit** `Coach wording for three levels of player`.

## Task 20: The coach on the page

**Files:**
- Modify: `src/app.js`, `index.html`, `style.css`, `src/graph.js`
- Test: `test/graph.test.js`, browser checks

**Interfaces:**
- Consumes: `coach.js`, `explain.js`, `wording.js`, `concepts.js`, `EnginePool`.
- Produces on the page: win bar, stake line, grade and reasons for the last graded decision, luck tag by the dice, Hint, Their idea, Try it instead / Back to my move, Find better moves yourself, Grade AI moves, the graph, Key moments and totals after a game, the overlays. `window.gammon` gains `coachBusy`, `grade()` (the current node's grade), `hint()`, `tryInstead()`, `backToMine()`.
- `graph.js`: `renderGraph(el, line, current, onPick, mark, { luck })` gains hollow diamond marks for rolls whose `|luck| ≥ 0.35`.

- [ ] **Step 1: Graph test** (`test/graph.test.js`, with the same fake-element approach as Reversiology's `test/graph.test.js` in the clone): the SVG has one win-chance polyline with a point per node of the line, a filled dot per node for which `mark` returns a colour, and a diamond per node with `luck ≥ 0.35` or `≤ −0.35`. Write the three assertions against the produced markup.

- [ ] **Step 2: Coach scheduling in `app.js`**, following Reversiology's `coachQueue` / `scheduleCoach` / `startCoachJob` / `tryGrade` / `onAnalysis`:
  - Every node gets one read of the state after it: a node in phase `'play'` gets a plays read for its dice; nodes in phase `'roll'`, `'answer'` or `'opening'` get a pre-roll read. Reads are `{ plies: depth, cubeful: game.cubeOn }` with `depth` from the Coach depth setting (Quick 0, Normal per the Task 11 gate, Deep 2-wide).
  - Queue order: the current node, its parent, then back along the line. The parent of a play node is its roll node, whose read grades the play (`gradePlay(roll.analysis, play.pos.key())`). A roll node's luck is `luckOf(parent.analysis, dice)`.
  - A grade is stored on the node as `node.grade` and announced once (`announceGrade`).
- [ ] **Step 3: Rendering.** `renderCoach` shows, for the current node: the win bar from the latest pre-roll read (`side1Win`), the stake line, the verdict and up to two reasons (`holds` → `describe`), the luck tag for the roll that led here, and the buttons Try it instead / Back to my move (kept as in Reversiology, including the two-step tap on touch). "Their idea" shows, from the pre-roll read of the position after the player's play, the opponent's three best rolls and the shots against the player (`shots`), using `positionNotes`. Hint shows `hintList` as ghost checkers for the top play and a list for the rest. Find better moves yourself: after a flagged play, the coach withholds the play text (`hideAnswer`) and offers Try again (take-back to the same dice) and Show.
- [ ] **Step 4: Overlays** in the Show on board card: Pip counts (P), Shots (S: rings on blots with the roll count), Points to make (M), Destinations (V), Last play (N), Best play (B), Grades (G). Update the keyboard help line.
- [ ] **Step 5: After a game:** the score panel shows the result, `totals` for both sides ("Your mistakes cost 0.42; the dice gave you +0.31"), Key moments with jump links, the ladder sentence and level advice (`nextLevel`).
- [ ] **Step 6: Browser checks**, recorded as before:
  1. Seeded game, human plays a deliberately poor legal play (the last of `legalPlays`) → after `settle()`, `gammon.grade().grade` is not `'best'` and the feedback text names a better play.
  2. `gammon.tryInstead()` → the board shows the coach's play on a new branch with the same dice; `gammon.backToMine()` returns to the original node.
  3. Find better moves yourself on → after the same poor play the feedback text does not contain the best play's text; Show reveals it.
  4. Take-back while `coachBusy` → no grade appears on a node that is no longer on the line; no console errors.
  5. Finish a seeded game → Key moments lists at most three entries, each jumps to its node; totals are shown.
  6. With the coach data blocked (rename `weights/nets.bin.gz` in a scratch copy served on another port, or use `read_network_requests` after forcing a 404 with a wrong URL via a `?noweights` test switch in `engine-client.js`) → the coach card says "The coach is off: its data could not be loaded." and the game still plays to the end (Review Focus 5).
- [ ] **Step 7: Commit** `Coach on the page: grades, reasons, luck, hints, try instead, graph, review`.

---

# Milestone 4: Cube and session score

## Task 21: Doubling in play, and the score

**Files:**
- Modify: `src/app.js`, `index.html`, `style.css`
- Test: browser checks (the rules are tested in Tasks 12 and 14)

**Interfaces:**
- Consumes: `game.canDouble/double/take/pass`, `levelDoubles`, `levelTakes`, `session.js`.
- Produces: Double button, take-or-pass dialog (`<dialog id="doubleDlg">` with Take and Pass and the line "The stake goes from 1 to 2. Passing loses 1."), the cube drawn by `view.js`, the session score in the header (`You 7 · AI 4`) with Reset score in Settings, and the cube option in the New game dialog taking effect.

- [ ] **Step 1: Flow.**
  - Human's `'roll'` phase with `canDouble()`: Roll and Double are both shown and automatic rolling is off for that turn.
  - Human doubles → the AI's answer needs a pre-roll read of the position with `cubeful: true` at the level's plies; `levelTakes` decides; a pass ends the game.
  - AI's `'roll'` phase with `canDouble()`: one pre-roll read at the level's plies, `levelDoubles` decides before it rolls. If it doubles, the dialog opens; Esc does nothing (an answer is required); Take and Pass each act once.
  - Game over: `addResult` and `saveScore`, once per finished game: mark the game's root with `scored = true` and save that flag with the game so a reload or take-back and replay does not count it twice. A game continued after take-back from a finished position does not change the score again.
  - Resign costs the current cube value.
- [ ] **Step 2: Browser checks.**
  1. `newGame({ human: 1, level: 7, cube: true, seed: 5 })`, play to a `'roll'` phase with `canDouble`, `gammon.double()`; after `settle()` either the cube shows 2 owned by the AI and play goes on, or the game is over with `result.how === 'pass'` and the header score reads `You 1 · AI 0`.
  2. Review Focus 4: `gammon.double(); gammon.double();` → one double node.
  3. Force an AI double: import a game text in which the AI (side 2) is far ahead with the cube centred, human to have just played → the dialog opens; `gammon.take()` → cube 2 on the human's side; replay and `gammon.pass()` → score `AI 1`.
  4. Finish a game, reload → the score is unchanged and not added twice; take back from the final position and finish again → still not added twice.
  5. Reset score → `You 0 · AI 0`, kept after reload.
  6. `cube: false` → no Double button ever, no cube drawn, games score 1, 2 or 3.
  7. Levels 0 and 1 never double over a whole seeded game.
- [ ] **Step 3: Commit** `The doubling cube in play, and a running score`.

## Task 22: Coaching the cube

**Files:**
- Modify: `src/coach.js`, `src/app.js`
- Test: `test/cubecoach.test.js`, browser checks

**Interfaces:**
- Produces `gradeCube(preroll, action)` → `null | { grade, loss, wrLoss, action, right, cube, facts }` where `action` is `'roll' | 'double' | 'take' | 'pass'` and `preroll` is the read of the position in which the decision was made (for take and pass: the read before the double, seen from the doubler). Losses, in equity at cube 1:
  - `'roll'` when the side could double: `max(0, min(dt, 1) − nd)` if doubling was right (`double` is `'take'` or `'pass'`), else 0. Reported only at mistake size or above (`loss > 0.05`); below that it returns `null`.
  - `'double'`: `max(0, nd − min(dt, 1))`.
  - `'take'`: `max(0, dt − 1)` (the taker loses `dt` instead of 1). `'pass'`: `max(0, 1 − dt)`.
  - `right` is the correct action as a word (`'double'`, `'roll'`, `'take'`, `'pass'`).

- [ ] **Step 1: Write the failing test** (`test/cubecoach.test.js`):

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gradeCube } from '../src/coach.js';

const pre = (nd, dt, double, win = 0.7) => ({ kind: 'preroll', turn: 1, out: [win, 0.1, 0, 0.05, 0], spread: 0.2, cube: { nd, dt, dp: 1, double, take: dt <= 1, mayDouble: true } });

test('a missed double is reported only when it matters', () => {
  assert.equal(gradeCube(pre(0.60, 0.62, 'take'), 'roll'), null, 'two hundredths is not worth a word');
  const g = gradeCube(pre(0.70, 0.92, 'take'), 'roll');
  assert.equal(g.grade, 'blunder');
  assert.ok(Math.abs(g.loss - 0.22) < 1e-9);
  assert.equal(g.right, 'double');
  assert.equal(gradeCube(pre(0.3, 0.1, 'no'), 'roll'), null);
  assert.equal(gradeCube({ ...pre(0.7, 0.92, 'take'), cube: { ...pre(0.7, 0.92, 'take').cube, mayDouble: false } }, 'roll'), null);
});

test('doubling: too early, right, and too good', () => {
  assert.equal(gradeCube(pre(0.30, 0.10, 'no'), 'double').grade, 'blunder');
  assert.equal(gradeCube(pre(0.70, 0.92, 'take'), 'double').grade, 'best');
  assert.equal(gradeCube(pre(0.85, 1.30, 'pass'), 'double').grade, 'best', 'a double the other side must pass');
  const tg = gradeCube(pre(1.25, 1.60, 'toogood'), 'double');
  assert.ok(Math.abs(tg.loss - 0.25) < 1e-9);
  assert.equal(tg.right, 'roll');
});

test('answering a double', () => {
  assert.equal(gradeCube(pre(0.7, 0.92, 'take'), 'take').grade, 'best');
  const badPass = gradeCube(pre(0.7, 0.92, 'take'), 'pass');
  assert.ok(Math.abs(badPass.loss - 0.08) < 1e-9);
  assert.equal(badPass.grade, 'mistake');
  assert.equal(badPass.right, 'take');
  const badTake = gradeCube(pre(0.9, 1.30, 'pass'), 'take');
  assert.ok(Math.abs(badTake.loss - 0.30) < 1e-9);
  assert.equal(badTake.right, 'pass');
  assert.equal(gradeCube(pre(0.9, 1.30, 'pass'), 'pass').grade, 'best');
});
```

- [ ] **Step 2: Run** → fail. **Step 3: Implement** `gradeCube`, with `facts` from `cubeFacts`.
- [ ] **Step 4: Wire into `app.js`:** the pre-roll read of every `'roll'`-phase node is cubeful when the cube is on. A roll node whose parent allowed a double gets `gradeCube(parent.analysis, 'roll')`; a double node `gradeCube(parent.analysis, 'double')`; a take or pass node `gradeCube(doubleNode.parent.analysis, action)`. Grades show in the coach card with `cubeVerdict` and `describeCube`, on the graph, in Key moments and in totals. Try it instead on a cube grade makes the other choice on a new branch. With Find better moves yourself on, the take-or-pass dialog shows no coach text before the choice (it never does) and the verdict afterwards hides the right answer until asked. Hint during the human's `'roll'` phase with access to the cube says whether to double.
- [ ] **Step 5: Browser checks.**
  1. Import a position where the human is far ahead with the cube available, `gammon.roll()` → after `settle()` the coach reports a missed double.
  2. From the start of a game, `gammon.double()` on the first legal turn → graded as too early, with the reason.
  3. AI doubles in a position it should; human passes a clear take (import a text for it) → graded, `right === 'take'`.
  4. A whole seeded game with the cube on, both sides' cube decisions graded, no console errors, graph shows the marks.
- [ ] **Step 6: Commit** `Coach grades cube decisions: missed doubles, early doubles, takes and passes`.

---

# Milestone 5: Finish

## Task 23: Keyboard and screen reader

**Files:**
- Create: `src/access.js`
- Modify: `src/app.js`, `src/view.js`
- Test: `test/access.test.js`, browser check

**Interfaces:**
- Produces: `linkPoints(html)` (wraps point names in the coach's text so hovering locates them, as in Reversiology), `pointReadout(pos, side, slot, turn)` → e.g. `'Your 6-point: 3 of your checkers. Can move.'`, `'The bar: 1 of your checkers. Must enter first.'`, `'Their 5-point: closed, 2 checkers.'`; `playPhrase(who, steps, dice)` → `'You rolled 6 and 3 and played 24 to 18, 13 to 10.'` (hits as `', hitting'`, bear-offs as `'6 off'`); `cubePhrase(who, action, value)`; `plainText(html)`; `positionPhrase(node)`; `resultPhrase(result, who)` → `'You win a gammon: 4 points.'`.

- [ ] **Step 1: Write the failing test** (`test/access.test.js`) with exact expected strings for: three `pointReadout` cases above plus an empty point and the tray (`'Your tray: 4 checkers off.'`); `playPhrase` for a plain play, a hit from the bar, a double bear-off (`'6 off, twice'`) and no play (`'You rolled 4 and 3 and could not move.'`); `cubePhrase` for double, take and pass (`'The AI doubles to 2.'`, `'You take. The cube is yours at 2.'`, `'You pass and lose 1 point.'`); `resultPhrase` for single, gammon, backgammon and resign.
- [ ] **Step 2: Run** → fail. **Step 3: Implement**, and in `app.js`: Tab reaches the board; arrow keys move the cursor in board order (left and right along a row, up and down between rows, bar and tray reachable); Enter clicks; Backspace undoes a checker; Enter on a complete turn is Done; Space rolls; D doubles; each cursor move announces `pointReadout`; rolls, plays, cube actions, grades and results go to `announce`. S toggles speech, R repeats.
- [ ] **Step 4: Run** → pass. **Browser check:** play one full human turn with `computer` key presses only (Space, arrows, Enter) and read the `#announcer` text after each: roll, selection, move, Done.
- [ ] **Step 5: Commit** `Keyboard play and spoken announcements`.

## Task 24: Learn, README and page text

**Files:**
- Modify: `index.html`, `README.md`, `THIRD_PARTY_NOTICES.txt`, `style.css`
- Test: `test/page.test.js`

- [ ] **Step 1: Write the failing test** (`test/page.test.js`): reads `index.html` and asserts: no occurrence of `Reversi`, `Reversiology`, `disc`, `Edax` or `Egaroucid`; the Learn section has seven `<details>`; every `id` that `src/app.js` looks up with `$('#…')` exists in the page (extract them with a regular expression); the footer credits GNU Backgammon with a link; the working name appears in `<title>`.
- [ ] **Step 2: Write the Learn section**, seven `<details>` in the plain voice of the sibling apps, each three to five short paragraphs: The rules in one minute (open); Hitting and coming in from the bar; Making points and walls; The race and the pip count; Bearing off; Gammons and backgammons; The doubling cube (what it is, the 25% rule for taking, why you double before it is too late); and Keyboard. Facts to keep right: 15 checkers each; you move towards your home board; a point with two or more is closed to the other side; a single checker can be hit and must re-enter in the other side's home board; all 15 must be home before bearing off; a gammon is a win before the loser bears off any checker and counts double; a backgammon counts triple; a take is right when you win about one game in four or more.
- [ ] **Step 3: README** in the shape of Reversiology's: one-line pitch, play link placeholder (`[Play it in your browser](#)` until it is published), What you get, How strong is it (filled in by Task 25), credits and licence. No screenshot yet.
- [ ] **Step 4: Run** `npm test` → pass. **Commit** `Learn section, README and page text`.

## Task 25: Calibration, build, review and hand-over

**Files:**
- Create: `tools/selfplay.js`, `docs/morning-notes.md`, `CLAUDE.md`
- Modify: `src/levels.js`, `README.md`, `.github/workflows/pages.yml`, `docs/progress.md`

- [ ] **Step 1: Self-play soak.** `tools/selfplay.js [games=50] [seed=1]` plays whole games through `Game` (not the engine's own loop) between two random levels with the cube on, using `levelDoubles`/`levelTakes`, then round-trips each through `toText`/`fromText` and asserts: 30 checkers accounted for after every node, every result's points equal `mult × cube`, the reloaded text equals the saved text. Run 200 games; fix whatever it finds, with a test for each fix.
- [ ] **Step 2: Ladder.** Run `node tools/levels.js i i+1 400` for i = 0…7 (Dragon vs Phoenix with 100 games; it is slow). Target: the upper level wins 60–70% of games; Dragon vs Phoenix may be closer. Adjust `temp` and `miss` and re-run until the ladder is monotonic and no neighbouring pair is below 55%. Put the final table in `docs/progress.md` and a short honest summary in the README's "How strong is it?", saying that dice keep the steps smaller than in Go or Reversi and that every level is GNU Backgammon's network.
- [ ] **Step 3: Build.** `npm run build`, serve `dist` on a spare port, and repeat browser checks 16.2 and 21.1 against the built page (classic scripts, stamped files). Update `.github/workflows/pages.yml` only if file names changed. Do not push or publish anything.
- [ ] **Step 4: Full suite and a last look.** `npm test` → all pass; `read_console_messages` clean after a full game; resize to the mobile preset and confirm with `read_page` that the board, controls and coach card are all present and that `document.documentElement.scrollWidth <= innerWidth`.
- [ ] **Step 5: Review.** Request a code review of the whole branch from a fresh agent given the spec, this plan and the diff (superpowers:requesting-code-review), with the Review Focus list as its brief. Fix what it finds that is real, each with a test; record what was declined and why.
- [ ] **Step 6: Hand-over.** `docs/morning-notes.md`: how to run it, what was built, the gate numbers, the ladder table, every deviation from spec or plan, what could not be verified without a person (wording, pace, touch, name), and the five things most worth Frank's attention first. `CLAUDE.md` for the repo: commands, the module map, the `window.gammon` hooks, the fixture workflow. Update the memory index entry for this project.
- [ ] **Step 7: Commit** `Calibrated levels, soak-tested, reviewed; notes for the morning`. Leave the work on branch `build` for Frank to review; do not merge.

---

## Self-review notes

- **Spec coverage:** scope items → Tasks 12 (cube rules, score), 14 (levels), 16 (play), 17–20 (coach, luck), 21–22 (cube play and coaching), 23 (accessibility), 24 (Learn). Engine sections → Tasks 5–11. Errors section → Tasks 11 (data failure), 13 and 16 (bad saves), 11 (worker error, kept from Reversiology). Testing section → every task; tools → Tasks 11, 14, 19, 25. The study-mode "set the dice by hand" option is covered by `gammon.roll(d1, d2)` and must also be a visible control: in Task 16 add, in study mode only, six-button dice pickers beside Roll.
- **Deliberately not built:** everything under the spec's non-goals.
- **Known soft spots, flagged for the executor:** the gnubg command interface (Task 6) and the exact text layout of `gnubg.weights` (Task 5) are confirmed from the installed program and the source at execution time; the tests in those tasks define what "done" means regardless of which interface is used.
