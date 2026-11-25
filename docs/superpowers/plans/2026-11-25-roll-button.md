# Roll Button and Unusual-Turn Lines Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the faded dice on the board with a "Click to roll" button, and make the status line say when a checker must come in from the bar or when bearing off has become possible.

**Architecture:** The SVG roll button in `src/view.js` (`this.rollBtn`, built once) loses its two dice and draws a pill with the label inside; nothing about how it is clicked changes. `renderStatus` in `src/app.js` gains two lines for the player's live turn, worked out from the position after the steps made so far (`applySteps` from `board.js`).

**Tech Stack:** Plain ES modules, SVG, Node 22 `node --test`, the headless-Chrome browser suite.

**Spec:** `docs/superpowers/specs/2026-11-25-roll-button-design.md`

## Global Constraints

- Label on the board: exactly `Click to roll`. The button's `aria-label` stays `Roll the dice`; `role="button"`, `tabindex="0"`, `data-roll`, class `roll-dice` and the `rect.roll-hit` click area stay (browser tests click `g.roll-dice[role="button"] rect.roll-hit`).
- Status at the player's live roll: `Your turn. Click to roll.` (cube in reach: `Click to roll, or double first.`); at the opening: `Click to roll and see who starts.`
- Bar line: `One of your checkers was hit. Bring it back in first: move 4 and 3.` Bear-off line: `All your checkers are home. You can bear them off now: move 4 and 3.` (`4 and 3` is `diceText(node.dice)`.)
- Nothing waits on a CSS transition or an animation frame. No new imports between page modules; build import rules (`CLAUDE.md`).
- Fits the half board at 360 px wide with no sideways scroll (`layout.test.mjs`).
- After a change to `src/app.js`, run `npm run test:browser`. Append to `docs/progress.md`; update `CLAUDE.md` where it describes `rollable` and the status strings.

## Review Focus

1. A checker on the bar entered by the first step of a two-step play: the line must switch to the plain "Move …" (or bear-off) line, not keep saying "Bring it back in first". Test in Task 2.
2. Bar line and a roll with no legal entry: the "no move is possible" line wins. Test in Task 2.
3. The bear-off line once one checker is off: gone. Test in Task 2.
4. Keyboard focus on the button survives a redraw (same element). Existing view test keeps asserting it.
5. The AI on the bar, or study mode at the AI's side: no "your checkers" line for a side the player does not play. Test in Task 2.

---

### Task 1: The roll button

**Files:**
- Modify: `src/view.js:162-169` (button), `:282-284` (comment), `ROLL_FACES` if then unused
- Modify: `style.css:350-356` (roll button rules)
- Modify: `src/app.js:1029,1037` (status strings)
- Modify: `src/page/coach-card.js:231` (opening tip: "Click to roll.")
- Modify: `index.html:159` ("Click or tap Click to roll" → "Click or tap the roll button")
- Test: `test/view.test.js:455-483`, `test/browser/play.test.mjs:101,146`, `test/browser/coach.test.mjs:377`, `test/coachcard.test.js` if it pins the tip
- Docs: `CLAUDE.md` (`rollable` under "What the board draws"; play.test description if it names the string), `docs/progress.md`

**Interfaces:** Produces nothing other tasks call; `state.rollable` / `rollSide` unchanged.

- [ ] **Step 1: Update the view test** (`rollable: a "Click to roll" button on the roller's half…`): replace the two-dice assertion with `assert.equal(btn.all(e => e.cls.includes('roll-die')).length, 0, 'no dice in it')`; assert a `rect` with class `roll-pill` exists; label text `'Click to roll'`. Keep every other assertion (transform, role, aria-label, same element, above the click areas).
- [ ] **Step 2:** `node --test test/view.test.js` → FAIL on the label/dice assertions.
- [ ] **Step 3: Implement.** The button group: a `rect.roll-pill` (rounded, centred on 0,0, sized for the label in large text, about 300 × 96 at `rx` 48), the `text.roll-label` centred inside it, then the transparent `rect.roll-hit` covering the pill. CSS: pill filled in the board's light ivory (`#fffaf0`-ish) with the die's drop shadow, label dark (`#1c1a17`), 40 px-ish bold; hover lightens, `:focus-visible` keeps the blue stroke on the pill. Remove `.roll-die` rules and `ROLL_FACES` if unused. Status strings and tip per Global Constraints.
- [ ] **Step 4:** `node --test test/view.test.js test/coachcard.test.js` → PASS. Update the two browser strings, then `npm test` and `npm run test:browser` → all pass.
- [ ] **Step 5:** Check by eye in the preview at 1280 and 360 wide (button reads as a button, inside the half board). Update `CLAUDE.md`, `docs/progress.md`. Commit: `Board: a "Click to roll" button instead of faded dice`.

### Task 2: The status line says what is unusual

**Files:**
- Modify: `src/app.js` `renderStatus` (around 1034-1044)
- Test: `test/browser/play.test.mjs` (new test)
- Docs: `CLAUDE.md` (play.test description), `docs/progress.md`

**Interfaces:** Consumes `applySteps(pos, steps)` and `BAR` from `board.js` (import if not already in `app.js`); `turn.steps`, `turn.forced`, `turn.complete`, `diceText`.

- [ ] **Step 1: Write the browser test** `the status line says a checker must come in, then that bearing off is open`, using `withPage` and `gammon.setPosition({ pts1, pts2, turn: 1, cube: false, human: 1, level: 2, seed })` (`pts` are 25 counts, index 24 the bar):
  - Player (side 1) with one checker on the bar and an open entry: after `gammon.roll(4, 3)` and `settle()`, `#message` is `Your turn. One of your checkers was hit. Bring it back in first: move 4 and 3.`; after `gammon.step(<bar slot>)` and the entry slot from `gammon.legal()[0].slots[0]`, the line no longer contains `Bring it back in`.
  - Same bar position with entry fully blocked (side 2 holding its points 18-23, i.e. side 1's entry): the line is the "no move is possible" line.
  - Player with all 15 checkers in points 0-5, none off, AI with contact elsewhere: after `roll(4, 3)`, `#message` is `Your turn. All your checkers are home. You can bear them off now: move 4 and 3.`; the same with 14 on the board (one off): plain `Your turn. Move 4 and 3.`
  - AI (side 2) on the bar on its turn: the line says nothing of hit checkers (`AI's turn.` lead).
- [ ] **Step 2:** `npm run test:browser -- --dev test/browser/play.test.mjs` → the new test FAILS on the first string.
- [ ] **Step 3: Implement** in the branch that today ends `else text = \`Move ${diceText(node.dice)}.\`` and in the `!mine` branch: compute `now = mine ? applySteps(node.pos, turn.steps) : node.pos` for side `c`; `onBar = now.pts[c][BAR] > 0`; `home = sum(now.pts[c][6..24]) === 0 && sum(now.pts[c]) === 15` (none off). Bar line if `onBar`, else bear-off line if `home`, else `Move …`. Forced, no-move and `Done.` lines keep priority. Only where `acts` (the player's side).
- [ ] **Step 4:** play.test passes; then `npm test` and `npm run test:browser` → all pass.
- [ ] **Step 5:** Update `CLAUDE.md` and `docs/progress.md`. Commit: `Status line: a hit checker comes in first; bearing off is open`.
