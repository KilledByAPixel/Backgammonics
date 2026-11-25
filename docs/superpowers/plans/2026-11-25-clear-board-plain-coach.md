# Clear Board, Plain Coach Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The board carries nothing left over from the AI's turn, and the coach names every play as a chip in plain words that draws the play on the board, with reasons for good plays too.

**Architecture:** Pure pieces first (the view's fields, the wording, the new facts), each with node tests; then the page (`src/app.js`, `src/page/coach-card.js`, `src/page/coach-actions.js`), held by the browser suite. The existing `peek` preview is widened into "show any play", and chips are plain buttons in the card's markup resolved by delegated listeners in `app.js`.

**Tech Stack:** Browser JavaScript modules, no dependencies, Node 22 (`node --test`), headless Chrome for `npm run test:browser`.

**Spec:** `docs/superpowers/specs/2026-11-25-clear-board-plain-coach-design.md`. Read it, and `CLAUDE.md`, before any task.

## Global Constraints

- Work on branch `clear-board`, cut from `master`. Never push or merge.
- Page modules: a factory with hooks, no module-level state, no import of another page module or of `sound.js` (`CLAUDE.md`, "How the page's modules are made").
- Imports on one line; only the export forms the build knows. Run `npm run build` after touching imports.
- Nothing waits on a CSS transition or an animation frame. Timed things use the tracked timers (`later`), so `settle()` waits and `?fast` makes them immediate.
- After a change to `src/app.js` or `src/page/*`: `npm run test:browser`. JavaScript longer than a line goes in a script file under `local/`, never `node -e`.
- A test that pins an old string is updated to the new string, never loosened.
- "Strong" means the resolved coach level is `'strong'`, which after Task 2 only an explicit "Strong player" gives.
- The coach never claims what the engine did not measure: a praise sentence states what the play did.
- No sideways scroll at 360 px wide.
- Each task ends by appending a short entry to `docs/progress.md`.

## Review Focus

1. **Rolling during the linger.** The player clicks the dice while the AI's arrows are still up: the arrows go at once and no late timer redraws or clears anything on the new node. (Task 3)
2. **A chip shown while the game moves on.** The pointer rests on a chip when the AI plays or a new game starts: the board shows the current position, not the shown play. (Task 6)
3. **Touch.** A tap on a chip keeps the play shown; the next tap on the board puts the board back and does not pick up a checker. (Task 6)
4. **Awkward plays in a chip.** A double with four steps, a play from the bar with a hit, bearing off twice: the label is right ("6 off, twice") and the card does not scroll sideways at 360 px. (Tasks 2, 6)
5. **Find better moves yourself.** While the answer is kept back, no chip, hover or praise line shows or names the better play. (Task 6)

---

### Task 1: The view: a cube that reads 1, arrows and ghosts with a colour

**Files:**
- Modify: `src/view.js` (`drawCube`, `drawGhosts`, `drawArrows`, the comment above `render`)
- Test: `test/view.test.js`

**Interfaces:**
- Produces: `render(s)` accepts `s.last[i].color` and `s.ghost[i].color` (optional CSS colour strings). An arrow with `color` uses it for stroke and fill in place of its side's colour; a ghost with `color` gets a ring of that colour (`stroke`, width 6) round the translucent checker. Without `color` both draw exactly as today.

- [ ] **Step 1: Failing tests** in `test/view.test.js`, in the file's existing style (read how it builds a view without a browser):
  - `a centred cube worth 1 reads 1`: render with `cube: { value: 1, owner: 0 }`; the `.cube-v` text is `'1'`.
  - `an arrow takes a colour`: `last: [{ fromSlot: 12, toSlot: 7, side: 1, color: '#2f9e61' }]`; the arrow group's `stroke` and `fill` are `#2f9e61`.
  - `a ghost takes a colour`: `ghost: [{ slot: 7, side: 1, color: '#2f9e61' }]`; the ghost has an element whose `stroke` is `#2f9e61`.
  - `without a colour an arrow is drawn as before`: stroke equals what the same entry gave before the change (pin the current value).
- [ ] **Step 2:** `node --test test/view.test.js`: the three new behaviours fail.
- [ ] **Step 3:** Implement. In `drawCube` the printed value is `c.value` (delete the `64` case; font size rule unchanged). Update the `cube:`, `last` and `ghost` lines of the comment above `render`.
- [ ] **Step 4:** `node --test test/view.test.js` passes.
- [ ] **Step 5:** In `index.html` (Learn section) and wherever the cube's label is made (`access.js` `cubeLabel`, `cubeShownAt` in `src/app.js`), remove any statement that the middle cube shows 64; in `docs/morning-notes.md` add under ruling 31: "Changed 2026-11-25: a cube in the middle reads 1." Run `node --test test/access.test.js`.
- [ ] **Step 6:** Commit: `Board: the cube reads 1; arrows and ghosts take a colour`.

### Task 2: Wording: plays in plain words, who is Strong, numbers

**Files:**
- Modify: `src/wording.js`, `src/coach.js` (`hintList`), `src/app.js:189` (`diceText`)
- Test: `test/wording.test.js`, `test/coach.test.js`

**Interfaces:**
- Produces:
  - `playWords(steps, level) -> string` (exported from `wording.js`): `formatPlay(steps)` when `level === 'strong'`, else `stepWords(steps)` from `access.js`. Steps are in the mover's numbering, as everywhere.
  - `resolveLevel('auto', aiLevel)` returns `'beginner'` for `aiLevel <= 2`, else `'club'`. Never `'strong'`.
  - `lossText(g, 'club')` returns what `lossText(g, 'beginner')` returns; `'strong'` unchanged (`−0.319`).
  - `verdict(g, level, shown)` (plain text, used for speech): `'Best move.'` unchanged; flagged: `` `${label}. Played ${played}. Better was ${best}.` ``; not flagged: `` `${label}. Played ${played}. A little better was ${best}.` ``, with `played` and `best` from `playWords(steps, level)`.
  - `diceText(d)` in `app.js` becomes `diceWords(d)` from `access.js` ("4 and 3", "double 5") at every level; every module that gets the `diceText` hook follows.
  - `hintList(an)` entries keep `label`; the card decides what to show (Task 6).

- [ ] **Step 1: Failing tests** in `test/wording.test.js`:

```js
test('playWords: words below strong, notation at strong', () => {
  const steps = [{ from: 24, to: 21, hit: false }, { from: 21, to: 17, hit: true }];   // bar/22 22/18*
  assert.equal(playWords(steps, 'beginner'), stepWords(steps));
  assert.equal(playWords(steps, 'club'), stepWords(steps));
  assert.equal(playWords(steps, 'strong'), formatPlay(steps));
  assert.doesNotMatch(playWords(steps, 'beginner'), /\//);
});
test('auto never resolves to strong', () => {
  for (let i = 0; i < 9; i++) assert.notEqual(resolveLevel('auto', i), 'strong');
  assert.equal(resolveLevel('auto', 2), 'beginner');
  assert.equal(resolveLevel('auto', 8), 'club');
  assert.equal(resolveLevel('strong', 0), 'strong');
});
test('club is told the loss as the beginner is', () => {
  const g = { grade: 'blunder', loss: 0.319, wrLoss: 0.12 };
  assert.equal(lossText(g, 'club'), lossText(g, 'beginner'));
  assert.equal(lossText(g, 'strong'), '−0.319');
});
test('the verdict has no notation below strong', () => { /* a flagged grade with played and best steps: no "/" at beginner and club, "/" at strong; starts with the label and a full stop */ });
```

  Also the four awkward plays of Review Focus 4, as `playWords(…, 'beginner')` against exact strings: four equal steps of a double (`'13 to 9, four times'` form, as `stepWords` gives it), bar with a hit, `'6 off, twice'`, a play of one die only.
- [ ] **Step 2:** `node --test test/wording.test.js`: fail.
- [ ] **Step 3:** Implement the four changes above and the `diceText` change.
- [ ] **Step 4:** `node --test test/wording.test.js test/coach.test.js test/coachcard.test.js test/coachactions.test.js test/review.test.js test/access.test.js`: update every assertion that pinned the old strings ("4-3", "— better was", auto to strong); all pass.
- [ ] **Step 5:** `npm run build`, then commit: `Coach: plays and dice in plain words; Strong only when chosen`.

### Task 3: The board shows only "now"

**Files:**
- Modify: `src/app.js` (`PACE`, `renderBoard`, `shownDice`, the places a play is made on the live game, `roll`/`double`/`goTo`/`cancelAI` paths, `state()`), `src/page/ai-turn.js` only if the AI's play is made there
- Test: `test/browser/play.test.mjs`, `test/browser/mind.test.mjs`, `test/browser/saving.test.mjs`

**Interfaces:**
- Produces:
  - `PACE.linger = 1200`.
  - `const isNow = node => node === game.current && !node.children.length && node.phase === 'roll' && !game.isOver(node)` in `app.js`.
  - `let lingerNode = null` in `app.js`: the node whose previous play's arrows are still up. Set to the new current node when a play is made on the live game and `isNow` holds there; cleared by a tracked timer after `PACE.linger` (then `renderBoard()`), and at once by a roll starting, a double, `goTo`, a new game, a take-back and `cancelAI`. The timer checks `lingerNode` is still the node it was started for before clearing.
  - `gammon.state().lingering` (boolean): `lingerNode === game.current`.
- Rule in `renderBoard`: when `isNow(node)`: draw no dice from `shownDice()` (only `rolling` or `rollable`), and `s.last` only while `lingerNode === node` and `settings.show.last`. Everywhere else unchanged (earlier positions and a finished game keep arrows and dice).
- Reduced motion: the moment is zero, the way `ROLL` in `src/page/dice-roll.js` treats it.

- [ ] **Step 1: Failing browser tests.**
  - `play.test.mjs`, `after the AI's move the board holds only my dice`: default `?fast`, seeded game, play a turn, `settle()`; then `state().lingering === false`, `count('.arrow') === 0`, and the board shows only the rollable dice (use the selector the existing dice tests use; exactly one pair).
  - `mind.test.mjs` (pacing on), `the AI's arrows linger, then clear, and a roll ends them at once`: after the AI's play lands `until(lingering && arrows > 0)`; at no time while `lingering` is there a second pair of dice; `clickDice()` and then, in the page (`when`), arrows are 0 and `lingering` false before the dice settle; after `settle()` and 1.5 s as a `waitFor` condition the record and the arrows are unchanged (nothing arrives late). Use `twice()` as the file's other timing tests do.
  - `saving.test.mjs`, `a reload on my roll brings no arrows back`: reload at the player's roll node after an AI move; arrows 0, one pair of dice. And `nav('prev')` then `nav('last')`: the same.
  - `play.test.mjs`, `a finished game keeps its last play's arrows`: extend the seed 11 whole-game test: at the end `count('.arrow') > 0`.
- [ ] **Step 2:** `npm run test:browser -- --dev test/browser/play.test.mjs` (and the other two): the new tests fail.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `npm run test:browser` (whole suite) and `npm test` pass. Fix any existing test that counted on the old arrows.
- [ ] **Step 5:** Update `CLAUDE.md`: `state()` gains `lingering`; "What the board draws" gets the rule in two lines. Commit: `Board: the AI's arrows clear by themselves; never two pairs of dice`.

### Task 4: The status line says whose turn

**Files:**
- Modify: `src/app.js` (`renderStatus`, `takeBackHint` and its callers), `style.css` if the bold needs a rule
- Test: `test/browser/play.test.mjs`, `test/browser/keys.test.mjs` (strings they pin)

**Interfaces:**
- Produces: `#message` holds `<b class="who">…</b> rest`. The redraw guard compares the plain text (so the live region is not re-announced). Exact strings (`{AI}` is what `aiLabel()` gives today; study mode uses "Light's turn." / "Dark's turn."):

| Situation | Text |
|---|---|
| player to roll | **Your turn.** Click the dice to roll. |
| player to roll, may double | **Your turn.** Click the dice to roll, or double first. |
| player to play | **Your turn.** Move 4 and 3. |
| one legal play | **Your turn.** Only one move is possible; it is made for you. |
| no legal play | **Your turn.** 4 and 3: no move is possible. |
| AI rolling | **AI's turn.** Rolling… |
| AI choosing or moving | **AI's turn.** Moving… |
| double offered | unchanged sentence, with the doubler in bold |
| game over, peek, flash | unchanged |

  The standing "Take back (U) if you want to play your move differently" tail is removed everywhere.

- [ ] **Step 1: Failing browser test** in `play.test.mjs`, `the status line leads with whose turn`: at the player's roll `text('#message')` is `Your turn. Click the dice to roll.` (cube off) and `text('#message .who')` is `Your turn.`; after the roll it matches `/^Your turn\. Move \d and \d\.$|^Your turn\. Move double \d\.$/`; no `/` in `#message` at any point of the first three turns.
- [ ] **Step 2:** Run it with `--dev`: fails.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** `npm run test:browser`: update the pinned strings in `keys.test.mjs` and elsewhere; all pass. `npm test` passes.
- [ ] **Step 5:** Commit: `Status line: whose turn, then what to do`.

### Task 5: Reasons for good plays

**Files:**
- Modify: `src/explain.js`, `src/wording.js`
- Test: `test/explain.test.js`, `test/wording.test.js`

**Interfaces:**
- Produces:
  - `playDid({ before, played, mover, others }) -> fact[]` in `explain.js`. `played`: `{ steps, pos? }`; `others`: `[{ steps }]`, the roll's other legal plays (may be empty). Facts, in this order, each at most once:
    - `{ kind: 'hit', count, point, pips }`: blots the play hit (`point` the highest, `pips` as `playFacts` counts them);
    - `{ kind: 'point', point, name }`: a point made that was not made before, with a checker of the other side still behind it (`behind`); of several, `first()`; `name` from `pointName`;
    - `{ kind: 'prime', length, before }`: `longestPrime` after is `>= PRIME_MIN`, longer than before, and holds a checker back;
    - `{ kind: 'safe' }`: `contact(before)`, `shots(after, mover).rolls === 0`, and at least one of `others` leaves `rolls > 0`;
    - `{ kind: 'race', lead }`: `contact(before)` and not `contact(after)`; `lead` from `pipLead(after, mover)`;
    - `{ kind: 'off', count }`: checkers borne off by the play, when `> 0`.
  - `praise(facts, ctx) -> string[]` in `wording.js`: at most two sentences, in the facts' order. `ctx` as `describe` takes it. Exact sentences (beginner and club; `your`/`its` from `words(ctx)`, the point's place from the same clauses the fault sentence uses):
    - hit: `That hit a checker and sent it back 18 pips.` / under `HIT_PIPS`: `That hit a checker.` / several: `That hit 2 checkers and sent them back 30 pips in all.`
    - point: `That made your 5-point, a strong point in your home board.`
    - prime: `That builds a wall of 4 points in a row, which is hard to get past.`
    - safe: `That leaves no checker alone to be hit.`
    - race: `That gets past the last of their checkers: now it is a race, and you are 12 pips ahead.` (`behind`; level: `…and the pip counts are level.`)
    - off: `That took a checker off.` / `That took 2 checkers off.`
    - strong: `Hits (18 pips).`, `Makes the 5-point.`, `Makes a 4-prime.`, `Leaves no shot.`, `Race: 12 pips ahead.`, `Bears off 2.`

- [ ] **Step 1: Failing tests.** In `test/explain.test.js`, one position per fact built the way that file builds positions, each asserting the exact fact object, plus: a play that hits and makes a point gives both, hit first; a made point with nothing behind it gives no `point`; `safe` is absent when every other play is safe too, and absent when `others` is empty; a quiet play gives `[]`. In `test/wording.test.js`, each sentence above against its fact, for `beginner`, `strong`, and `{ who: 'The AI', whose: 'its' }`; three facts give two sentences.
- [ ] **Step 2:** `node --test test/explain.test.js test/wording.test.js`: fail.
- [ ] **Step 3:** Implement both functions; reuse `behind`, `first`, `pointName`, `pointText`, `pips`, `words`.
- [ ] **Step 4:** Tests pass. `npm run build`.
- [ ] **Step 5:** Commit: `Coach: what a good play did (facts and sentences)`.

### Task 6: Play chips and the reworded card

**Files:**
- Modify: `src/page/coach-actions.js`, `src/page/coach-card.js`, `src/app.js` (hooks, the `#feedback` listeners near line 1095, `renderBoard`'s peek branch, `renderStatus`'s peek line), `style.css`
- Test: `test/coachactions.test.js`, `test/coachcard.test.js`, `test/browser/coach.test.mjs`, `test/browser/layout.test.mjs`

**Interfaces:**
- Consumes: `playWords`, `praise`, `playDid`, `lossText`, `verdict` (Tasks 2, 5); `last`/`ghost` colours (Task 1).
- Produces:
  - `coach-actions.js`: `showPlay(spec)`, where `spec` is `{ node, steps, text, color, best }` (`node`: the roll node the play is from; `best: true` marks the roll `helped`, as `peekAt` does) or `null` to put the board back. `peek` becomes that spec. `peekAt(node)` stays and calls `showPlay` with the grade's best play in `GRADES.best.color`. New state `pinned` (a chip's key string or null; getter and setter, like `armed`): a chip kept on by a tap. `clearCoachViews()` clears it too.
  - `coach-card.js`: every chip is `<button type="button" class="chip" data-chip="KEY">label</button>`, `KEY` = `` `${nodeId}:${which}` `` with `which` one of `played`, `best`, `hint0`…`hintN`. `chipSpec(key) -> spec | null`, returned from `makeCoachCard`, resolves a key against `vars.game` (null when the node is gone or the answer is kept back). Colours: `played` in its shown grade's colour when graded, else no colour; `best` and hints in `GRADES.best.color`.
  - `app.js`: delegated on `#feedback`, `#hintBox`, `#threatBox`: `pointerover`/`focusin` on a `.chip` calls `showPlay(chipSpec(key))`; `pointerout`/`focusout` to a non-chip calls `showPlay(null)` unless `pinned`. A click with `lastPointer === 'touch'` toggles `pinned` to that key (and shows it); any `pointerdown` outside a chip while `pinned` clears it, puts the board back, and swallows the click if it was on the board (the `swallowClick` the armed Try button uses). `focusin` announces `` `Showing: ${spec.text}.` ``.
  - `renderBoard`'s peek branch: `dice: n.dice`, `ghost` and `last` carrying `page.peek.color`.
- The card's markup, per the spec's 2b sketch:
  - head: pill, then `<b>You</b> rolled 4 and 3.` (`could not move` unchanged for no steps);
  - flagged: `<p>You played CHIP(played)</p><p>Better was CHIP(best) <span class="muted">(LOSS)</span></p>`, the button `Try the better move` (armed: `Play it`), then the fault reasons;
  - Good: `CHIP(played)` on the head line, `<p>A little better was CHIP(best)</p>`, then praise;
  - Best: `CHIP(played)` on the head line, then praise; `found` keeps `You found it!`;
  - ungraded, grading or the AI's ungraded play: `CHIP(played)` on the head line (this is "seeing the AI's move again");
  - Find better moves yourself, answer kept back: `CHIP(played)` only; no `best` chip, no praise, and `chipSpec` of that node's `best` key is null;
  - `Back to my move` without the bracket;
  - praise: `praise(playDid({ before: roll.pos, played: { steps, pos }, mover, others: the roll's analysis plays but this one }), sideCtx(side))`, only when the shown grade is `best` or `good`, the roll had a choice (`!node.noGrade`) and the analysis is there; kept on the grade as `g.did`, as `g.facts` is;
  - `#stake` ("Expected result") hidden unless the level is `'strong'`;
  - hint list: each item `CHIP(hintN)`, then `wins N%` below strong and `label · sub` at strong; Their idea names the play with `CHIP(played)` and the rolls in words below strong.
  - `gradeSpeech` adds the praise lines after the verdict for Best and Good.
- `.chip` in `style.css`: reads as something to point at (pill shape, border, pointer cursor, visible focus ring), wraps inside the card.

- [ ] **Step 1: Failing node tests.**
  - `test/coachactions.test.js`: `showPlay` sets `peek` to the spec and redraws board and status; `showPlay(null)` clears it; `best: true` marks `helped`, without it not; `clearCoachViews` clears `pinned`.
  - `test/coachcard.test.js` (with the file's fake hooks): a flagged entry at beginner has chips `ID:played` and `ID:best`, the text `Try the better move`, no `/` anywhere in the entry, and `(gave up about`; the same entry at strong has `/` in both chips and `−0.`; a Best entry has a praise `<li>` for a play that made a point; a Good entry has both `A little better was` and praise; with Find better moves yourself on and the answer kept back there is no `:best` chip, `chipSpec('ID:best')` is null, and no line names the better play (Review Focus 5); `chipSpec('ID:played').steps` deep-equals the node's steps; a four-step double's chip label is the `stepWords` text.
- [ ] **Step 2:** `node --test test/coachactions.test.js test/coachcard.test.js`: fail.
- [ ] **Step 3:** Implement the two modules and the `app.js` wiring.
- [ ] **Step 4:** Node tests pass; `npm run build`.
- [ ] **Step 5: Browser tests** (`coach.test.mjs`; write new ones with `withPage`):
  - update the poor-play test: the live region now says the new verdict form; assert it has no `/`;
  - `a chip shows its play and the board goes back`: seed 1 level 3 blunder; hover `[data-chip$=":best"]` (move the pointer with the CDP mouse-move the Try-preview test uses): `state().preview` is set, ghosts are drawn with the best colour, the dice drawn are that roll's; move the pointer off the card: preview null and the board equals the one before. The same with the `played` chip of the AI's last play;
  - `a shown play goes when the game moves on` (Review Focus 2): with a chip focused by keyboard, call `gammon.newGame({ seed: 1 })`: `state().preview` is null and the start position is drawn;
  - `a tap keeps a play shown; the next tap on the board only puts it back` (Review Focus 3): dispatch a touch-type pointer sequence on a chip (`Input.dispatchMouseEvent` with `pointerType: 'touch'`, or `Input.dispatchTouchEvent`; add a small `tap(selector)` helper to `page.mjs` and document it in `CLAUDE.md`): preview stays after the pointer leaves; a tap on a movable checker's slot: preview null and `state().steps` unchanged, nothing picked up;
  - `Strong keeps notation and numbers`: set "Coach explains for" to Strong: the chips hold `/`, `#stake` is visible; at the default it is hidden.
  - `layout.test.mjs`: at 360 wide with a flagged entry on the card (the seed 1 blunder), `scrollWidth <= innerWidth` (Review Focus 4).
- [ ] **Step 6:** `npm run test:browser` and `npm test` pass.
- [ ] **Step 7:** Commit: `Coach: every play is a chip that shows on the board; good plays get reasons`.

### Task 7: The rest of the page, and the notes

**Files:**
- Modify: `src/app.js:208-214` (the turn line under the controls), `src/page/review.js` (`afterGameHtml`: totals and Key moments), `src/page/coach-actions.js` (`tryInstead`'s announcement, `threatHtml`), `src/page/ai-turn.js:135`, `index.html` (Learn section), `CLAUDE.md`, `docs/progress.md`, `docs/morning-notes.md`
- Test: `test/review.test.js`, `test/browser/play.test.mjs`

**Interfaces:**
- Consumes: `playWords`, `diceText` in words (Task 2).
- Produces:
  - turn line: below strong `Turn 6 · AI rolled 5 and 1`; at strong as today (`Turn 6 · AI 5-1: 13/8 6/5`);
  - after-game totals below strong: `Your mistakes cost you about 0.4 points; the dice gave you about 0.3.` (one decimal; a negative luck reads `the dice cost you about 0.3.`; the AI's row: `The AI's mistakes cost it about …; the dice gave it about ….`); strong unchanged;
  - Key moments: plain text, no chip (the panel is another module's): the dice in words, then the play as `playWords(steps, level)`;
  - every remaining `formatPlay` whose result reaches the screen or the live region goes through `playWords` with `coachLevel()` (not the ones that feed `gammon.legal()`, `state()`, `backTo.text` or the saved-game text);
  - Learn section: no instruction depends on notation; one short paragraph, "Reading notation", says what `13/8 6/5` means and that choosing "Strong player" shows it.

- [ ] **Step 1: Failing tests.** `test/review.test.js`: the totals line at club equals the string above for `errors: 0.42, luck: 0.31` and for `luck: -0.31`; at strong it is today's string. `play.test.mjs`: after the first turn `text` of the turn line matches `/^Turn \d+ · (You|AI) rolled /` and holds no `/`.
- [ ] **Step 2:** Run them: fail.
- [ ] **Step 3:** Implement. Then search `src/` and `index.html` for what is left: `formatPlay(` call sites, `toFixed(` in page modules, and `\d-\d` or `\d+/\d+` in strings and markup; each remaining one is either in the exempt list above or fixed.
- [ ] **Step 4:** `npm test`, `npm run build`, `npm run test:browser`: all pass. Record the three results (counts and seconds).
- [ ] **Step 5:** Check the page by hand through the hooks (`CLAUDE.md`, "Testing in the preview pane"): `http://localhost:8135/?fast`, a seeded game of ten turns with the coach settled; the card, the status line and the turn line hold no notation; the console is empty.
- [ ] **Step 6:** Notes. `CLAUDE.md`: the module map lines for `coach-card.js`, `coach-actions.js`, `explain.js`, `wording.js`; the browser tests' paragraphs whose wording changed (`coach.test.mjs`'s "Coach: Blunder: 6 to 5, 6 to 2 — better was …", the test counts); `page.mjs`'s `tap`. `docs/progress.md`: one entry for the whole piece with the numbers from Step 4. `docs/morning-notes.md`: a short section "Clear board, plain coach" saying what changed for the player, the three calls made in the spec (who is Strong, what "now" means, the totals), and that orientation is the next round.
- [ ] **Step 7:** Commit: `No notation left on the page below Strong; notes`.
