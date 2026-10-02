# Backgammon with a coach: design

Date: 2026-09-30. Working name: `backgammon` (the public name is not chosen
yet; candidates are Gammonology, GammonYomi, Pipwise). Every user-facing
string that carries the name comes from one constant so it can change late.

## Goal

A third sibling to GoYomi and Reversiology: learn backgammon by playing a
levelled opponent while a coach grades and explains every decision. Same look,
same features, same accessibility as the other two, with the changes dice and
the doubling cube force.

Frank is not a strong backgammon player. The first version is built in one
unattended pass, then improved from his review and from player feedback. So
the design favours things that can be verified without a human (engine
agreement with GNU Backgammon, rules tests, self-play ladders, browser hooks)
and keeps taste decisions (wording, thresholds, sounds) in a few small tables
that are cheap to tune afterwards.

## Scope

In:

- Single games of standard backgammon against the AI, or both sides (study).
- Gammons (2×) and backgammons (3×).
- The doubling cube as **money play**: no match length, a game is worth the
  cube's value times 1, 2 or 3. The cube can be switched off in the New game
  dialog (on by default).
- A running session score, You vs AI, saved between visits, with a reset.
- Nine AI levels, Pebble to Phoenix, with the level ladder.
- A coach that grades checker plays and cube decisions, and reports luck
  separately from skill.

Non-goals for this version (recorded so they are not built by accident):

- Match play to a set score, the Crawford rule, match-equity tables.
- Jacoby rule, beavers, raccoons, automatic doubles.
- Puzzles, named openings or an opening book.
- Online or two-device play.
- Rollouts. The coach reads with the net and a shallow look-ahead only.
- Importing or exporting other programs' formats (.mat, .sgf, XGID). Own text
  format only; a later version can add them.
- A trailer hook.

## Starting point

Copy Reversiology at upstream `main` (commit `50e294c`,
https://github.com/KilledByAPixel/Reversiology) into the new repo, without
its history, as the first commit. It is the smaller of the two apps and
already carries the features GoYomi added later. Then replace the
game-specific modules and keep the shared ones.

| Module | Fate |
| --- | --- |
| `zzfx.js`, `sound.js`, `announce.js`, `access.js`, `graph.js` | Kept, small edits |
| `engine-client.js`, `engine-worker.js` | Kept in shape; new message payloads |
| `tools/build.js`, `test/build.test.js`, `.github/workflows/pages.yml` | Kept, file list updated |
| `board.js`, `game.js`, `coach.js`, `levels.js`, `explain.js`, `wording.js`, `view.js`, `concepts.js` | Rewritten for backgammon, same roles and export style |
| `app.js`, `index.html`, `style.css` | Adapted: same layout and controls, new board and dialogs |
| `src/engine/*`, `weights/`, `openings.js`, `puzzle.js`, `puzzles.js`, the Edax and puzzle tools | Removed |

Licence: GPL-3.0-only, like the other two. Required anyway because the nets
come from GNU Backgammon.

## Rules model (`board.js`)

Pure, no DOM.

- **Position:** two arrays of 25 counts, one per side, each from that side's
  point of view (index 0–23 = the side's 1-point to 24-point, 24 = bar), the
  side to move, and the cube state (`value`, `owner` = 0 centred, 1 or 2).
  Checkers borne off are 15 minus the sum. This is gnubg's layout, so
  positions go to the engine without conversion.
- **Sides:** 1 and 2, shown as two disc colours. Side 1 moves first only by
  the opening roll.
- **Opening roll:** each side rolls one die; ties re-roll; the higher side
  plays that roll. No doubling before the first roll.
- **Legal plays:** `legalPlays(position, dice)` returns every distinct
  complete play as a list of `[from, to]` checker steps plus the resulting
  position. It enforces: enter from the bar first; use both dice if any play
  does; if only one die can be played, the higher one when either can; doubles
  play four; bearing off only with all checkers home, exact or from the
  highest point. Plays that reach the same position are merged (the coach
  grades positions, not step orders), keeping one canonical step list.
- **Partial plays:** `stepsFrom(position, dice, stepsSoFar)` returns the
  checker steps that can still lead to a legal complete play. The board uses
  it to light up destinations and to refuse steps that would strand a die.
- **Result:** `outcome(position)` returns the winner and 1, 2 or 3.
- **Ids:** `positionId(position)` gives gnubg's 14-character Position ID, used
  for fixtures, saving and bug reports.

## Game record (`game.js`)

A tree, as in the other two apps, so take-backs and tried lines are never
lost. One node per **decision**, not per checker:

| Node kind | Holds |
| --- | --- |
| `roll` | the dice (the mover has no choice; a node so luck has a place to live) |
| `play` | the complete play, possibly empty when the roll can't be played |
| `double` | the cube offer |
| `take` / `pass` | the answer |
| `resign` | who resigned, for 1 × the cube |

Each node stores the position after it, `analysis`, and `luck` (roll nodes).

- **Take-back** returns to the player's most recent play decision, undoing
  the AI's reply with it, and keeps the dice: the same roll is there to be
  played differently. Pressing it again goes back one more of the player's
  turns, to that turn's roll. A cube decision is a decision point in the
  same way. Take-back never re-rolls. In study mode it steps back one
  decision of either side.
- **New dice for a new line.** A branch created from an earlier node rolls
  fresh dice from there on. Dice already rolled on an existing branch are
  replayed when stepping forward.
- **Dice source:** `crypto.getRandomValues`, behind one `rollDice(rand)`
  function that tests and tools seed. A study-mode option lets the user set
  the dice by hand.
- **Save format:** plain text, one decision per line, variations in
  parentheses as in Reversiology:
  `63: 24/18 13/10`, `Double`, `Take`, `Pass`, `Resign`. Header lines carry
  the cube setting and the session score at the start. `Game.fromText`
  rejects junk with the same style of message as Reversiology.
- **Autosave** of the current game and the session score in `localStorage`.

## Engine (`src/engine/`)

GNU Backgammon's neural nets, evaluated by our own code.

### Data

- `gnubg.weights` from the GNU Backgammon source (GPL-3). A tool,
  `tools/convert-weights.js`, parses the text file and writes one
  little-endian float32 file, gzipped: `weights/nets.bin.gz`. Nets used:
  contact, crashed, race, and the three pruning nets.
- **One-sided bearoff table**, 15 checkers on 6 points, generated by our own
  `tools/gen-bearoff.js` (it is a small dynamic program) and checked against
  gnubg's values in the fixtures. Shipped as `weights/bearoff.bin.gz`.
  No two-sided table.
- `THIRD_PARTY_NOTICES.txt` and the page footer credit GNU Backgammon.

### Code

Plain JavaScript first. A WebAssembly core is an optional speed-up taken only
if the measured speed needs it (see the gate below).

- `inputs.js`: gnubg's input encoding (`CalculateContactInputs`,
  `CalculateRaceInputs`, the crashed variant and the pruning inputs), ported
  line for line from `eval.c`, with the source function named above each
  block.
- `net.js`: the forward pass (hidden layer, sigmoid, output layer) on
  `Float32Array`s.
- `classify.js`: gnubg's position classes (over, bearoff, race, crashed,
  contact) and the sanity pass on outputs.
- `eval.js`: `evaluate(position)` → `[win, winGammon, winBackgammon,
  loseGammon, loseBackgammon]` for the side to move at 0-ply, and cubeless
  equity from it.
- `search.js`: n-ply look-ahead over the 21 distinct rolls with their
  weights, and move ordering by 0-ply with gnubg's move filters (keep the
  best few candidates within an equity window, read only those deeper).
  A generator that yields between candidates so the worker can be pre-empted,
  as in Reversiology.
- `cube.js`: cubeful money equity from the cubeless outputs by Janowski's
  formula with gnubg's cube-efficiency values (0.68 for contact and crashed,
  the pip-count-based value for races, 1 for bearoff where exact), and the
  cube decision: the three equities **No double**, **Double/take**,
  **Double/pass** (= +1), and from them the verdict (no double, double/take,
  double/pass, too good to double) for the doubler and take/pass for the
  other side.
- `engine.js`: `analyze(position, dice | null, opts)`:
  - with dice: every legal play with its equity, outputs and depth read;
  - without dice: the pre-roll evaluation (average over rolls) and, when the
    cube is in use and available to the mover, the cube decision.

Ply numbering follows gnubg (0-ply = the net alone), because that is what the
fixtures and published strength figures use.

### Verification against GNU Backgammon

`tools/gnubg-fixtures.js` drives the desktop gnubg command-line program to
export, for a fixed list of positions: the 0-ply and 2-ply outputs, the
ranked plays for a given roll, and the money cube decision. The results are
committed under `test/fixtures/`, so tests run without gnubg installed.

- Positions: about 300, drawn from self-play games so every class appears
  (opening, contact, crashed, race, bearoff, bar, prime, back game).
- 0-ply outputs must match gnubg to 1e-4 in every position. This proves the
  input encoding and weight conversion.
- 2-ply best play must be gnubg's best, or within 0.005 equity of it, in
  every position; cube verdicts must match in every position where gnubg's
  three equities are more than 0.01 apart.

**Prerequisite:** gnubg's command-line build installed on the build machine.
It is not installed today. The implementation plan starts by asking Frank to
install it or to approve the install.

### Gate at the end of the engine milestone

Measured in the browser on Frank's machine and written into the plan's
progress notes:

1. Download: `nets.bin.gz` + `bearoff.bin.gz` ≤ 5 MB. If larger, quantise the weights to float16 and re-run the
   fixtures (the 0-ply tolerance then loosens to 1e-3).
2. Speed: grading one decision at the coach's Normal depth (2-ply on the
   filtered candidates) ≤ 1.5 s on one worker. If slower in plain JS, the
   plan's fallback order is: tighten the move filter; cache evaluations in
   the worker; then port `inputs.js` and `net.js` to C and WASM (needs clang
   and lld, which are also not installed today). If still slower, the
   coach's Normal becomes 1-ply and 2-ply moves to Deep.

Neither outcome changes the rest of the design.

## Levels (`levels.js`)

Same names and ladder behaviour as the other apps. Every level is the same
net, held back:

| Level | Reads | Choice | Miss |
| --- | --- | --- | --- |
| Pebble | 0-ply | very loose | often plays a beginner's move |
| Seedling … Stream | 0-ply | loosening steps | falling |
| River | 0-ply | best | none |
| Mountain | 1-ply | best | none |
| Dragon | 2-ply | best | none |
| Phoenix | 2-ply, wider filter, capped at 10 s | best | none |

- **Choice:** softmax over equity with a per-level temperature, as
  `pickLevelMove` does in Reversiology (unit: equity instead of discs).
- **Beginner's move:** one of two habits, chosen at random: hit whenever
  possible, or run the back checkers and never leave the home board early.
  Coherent mistakes, not random plays.
- **Cube by level:** each level has a `cubeNoise` (added to its equity
  estimates before deciding) and a `cubeBias` (low levels double late and
  take too much, as learners do). Pebble and Seedling never double.
- **Calibration:** `tools/levels.js` plays each level against the next
  (cubeless, a few hundred games, both sides) and prints the win rate. The
  target is the next level up winning 60–70% of games. Backgammon's luck
  makes the 7–9 out of 10 of the other apps impossible; the README will say
  so. Temperatures are tuned until the ladder is monotonic.

The engine pool is as in Reversiology: one worker for the AI, a small pool
for the coach.

## Coach (`coach.js`, `explain.js`, `wording.js`)

Pure functions, tested in node.

### Numbers shown

- **Win bar:** the chance of winning the game for each side, from the
  pre-roll evaluation.
- **Stake line** under it, replacing "Black +6": the expected result in
  points, for example "You +0.4 of 2", so gammons and the cube are visible.
- **Grades** use the labels and colours of the other apps (Best move, Good,
  Inaccuracy, Mistake, Blunder). The unit is **equity lost** relative to the
  best option, normalised to a cube of 1, cubeful when the cube is in use.
  Starting thresholds, in one table: ≤ 0.02 Good, ≤ 0.05 Inaccuracy, ≤ 0.10
  Mistake, above that Blunder; a decision that also gives up 10 points of
  winning chance or more is never less than a Mistake.
- **For beginners** the loss is worded as winning chances ("gave up about 6
  in 100 games"), for stronger players as equity. Same split as the
  "Coach explains for" setting in the other apps.

### Checker plays

`gradePlay(before, play)` compares the chosen play with the best one, as
`gradeMove` does. The explanation picks the first reason that holds, from
differences between the two resulting positions:

1. a hit made or missed, and what it sends back in pips;
2. blots left and how many of the 36 rolls hit them (shots);
3. a point made, missed or broken, with the home-board, bar-point and
   anchor cases named;
4. a prime lengthened or broken (longest run of made points);
5. race: pips ahead or behind after the play, when contact is over or
   nearly so;
6. gammon chances gained or risked, when they moved by more than a few
   points;
7. bearing off: a checker off versus a safe play, and wasted pips.

Each reason is stated only when the engine's numbers bear it out (the rule
from GoYomi's "say less, and only what holds"): the feature must differ
between the two plays **and** the equity gap must be at least an Inaccuracy.
When nothing qualifies the coach gives the grade and the better play without
a reason.

### Cube decisions

Graded at three moments:

- **You rolled without doubling** when doubling was right: a missed double.
  Only reported at Mistake size or above, so the coach does not nag every
  turn. Shown after the roll, with the reason.
- **You doubled:** too early (no double was right), correct, or too good
  (playing on for a gammon was worth more).
- **You took or passed** the AI's double.

Reasons come from the three equities and the outputs: your winning chance
against the rough 25% needed to take, how many gammons are in the position,
and whether the position is volatile (how much the next roll can swing it,
measured as the spread of equity over the 21 rolls).

### Luck

For each roll node: `luck = equity after the roll with best play − equity
before the roll`. Shown as a small tag beside the dice on notable rolls only
("lucky roll", "very unlucky"), never as a grade. After the game the review
adds one line of totals: your luck and the AI's, next to your error total,
so the result reads as skill plus luck.

### Carried over as they are

Hint (the best few plays for the roll, colour-coded by loss), Their idea
(what the opponent wants to roll, and the shots against you), Try it instead
and Back to my move, Find better moves yourself, Grade AI moves, Key moments
after a game, level advice after lopsided results.

## Interface

Same page layout, card stack, controls row and navigation as Reversiology.

### Board (`view.js`)

- SVG or DOM board in the Reversiology style: 24 points, bar, bear-off tray,
  two dice, the cube on the bar edge at its owner's side. The player's home
  board is bottom right. Points are numbered from the mover's side, and the
  numbers flip with the side to move, as in gnubg.
- Stacks over five checkers show a count.
- **Moving:** click a checker and its destinations light up; click one to
  move. A checker with one destination is picked up like any other and moves
  when that destination is clicked (changed in feel pass 1; it used to move on
  the first click). Clicking a
  lit destination that needs both dice plays both steps (hitting on the way
  if a blot is there, lower die first unless only the other order is legal).
  Drag works as well as click.
- **Undo within the turn** is free until **Done** is pressed (Enter). Done is
  disabled until the play is complete and legal. When the roll has exactly
  one legal play the app shows it and waits for Done; when it has none, a
  short message and an automatic pass after a pause. (Changed in feel pass 2:
  there is no Done; a complete play is made by itself after a short pause, a
  single legal play too, and Take back returns to the roll.)
- **Rolling:** a Roll button (Space). When the cube is on and the player may
  double, a Double button sits beside it. If the player may not double, the
  dice roll at once after the AI's turn; a setting turns that off.
- **The AI's turn** is animated checker by checker at a readable pace; the
  dice stay visible until the player acts.
- **Double offered:** a dialog with Take and Pass, the stake at risk, and
  (unless Find better moves yourself is on) nothing from the coach until the
  choice is made.

### Overlays ("Show on board")

Pip counts; shots (blots in danger, with the number of rolls that hit);
points this roll can make; legal destinations; move numbers of the last
play; the coach's best play; grades.

### Header and score

Both sides' pip counts and checkers off replace the disc counts. The session
score ("You 7 · AI 4") sits in the header with a reset in Settings. The cube
value shows on the cube itself.

### New game dialog

You play (first roll decides who starts, so the choice is side and colour,
or Both for study), opponent level, and **Doubling cube** on or off. No
handicap in this version.

### Graph and review

Win chance over the game's decisions, mistake dots as in the other apps, and
big luck swings marked with a different, lighter mark. Click to jump. Key
moments lists the two or three decisions most worth a look, cube decisions
included.

### Learn section

The rules in one minute; hitting and entering; making points and primes; the
race and the pip count; bearing off; gammons and backgammons; the doubling
cube and when to take; keyboard. Written in the same plain voice as the
other apps.

### Accessibility

Keyboard: Tab to the board, arrows move between points, bar and tray, Enter
picks up and puts down, Backspace undoes a checker (Enter on Done until feel pass 2; the turn now ends by itself). Every
point is described when focused ("your 6-point: three of your checkers").
Rolls, plays, cube actions and coach comments go to the live region and to
Speak announcements. Plays are announced in standard notation ("24/18,
13/10", "bar/22*").

### Test hooks

`window.gammon`, in the spirit of `window.dojo`: `newGame({human, level,
cube, seed})`, `roll(d1, d2)`, `play('24/18 13/10')`, `double()`, `take()`,
`pass()`, `takeBack()`, `state()`, and `step()` to run pending timers. The
browser checks in the plan use these, not screenshots, because the preview
panel pauses animation when hidden.

## Errors

- Weights or bearoff fail to load: the app says so in the coach card and
  falls back to a simple pip-count evaluation for the AI, with the coach
  switched off. The game stays playable.
- A worker error fails the pending search and shows a retry, as in
  Reversiology.
- A saved game or session score that does not parse is discarded with a
  message; it never blocks start-up.

## Testing

Node tests (`node --test test/*.test.js`), written before the code they
cover:

- **Rules:** legal plays for hand-picked positions covering every rule
  above, plus the count of distinct plays for all 21 opening rolls and a
  set of known positions cross-checked against gnubg's move generator in the
  fixtures.
- **Game:** tree, take-back keeps dice, branches re-roll, save and load
  round-trip, cube ownership and limits, scoring with gammons and the cube.
- **Engine:** the gnubg fixtures above.
- **Coach:** grading thresholds, each explanation reason on a position built
  to trigger it and on one built not to, cube verdict wording, luck sums to
  the change in equity over a game.
- **Levels:** deterministic picks under a seeded generator.
- **Build:** the existing build test, with the new file list.

Tools, run by hand and recorded in the progress notes: the level ladder,
a speed bench, and a full self-play game through the app's own game record
to catch illegal states.

Browser checks through `window.gammon`: a full game to the end with the cube,
a take-back mid-turn, Try it instead and back, load of a saved game, keyboard
play of one turn, and no console errors.

## Milestones

Each ends with tests passing and a commit; the gate after the first is the
only point where the design may bend.

1. **Engine.** Rules model, weights conversion, bearoff table, evaluation,
   look-ahead, cube equities, fixtures passing, size and speed gate measured.
2. **Playable game.** Game record, board, moving checkers, dice, AI levels
   without the cube, save and load, autosave.
3. **Coach.** Win bar, grades, explanations, luck, hint, Their idea, Try it
   instead, Find better moves yourself, graph, Key moments.
4. **Cube and session score.** Doubling for both sides, cube coaching, AI
   cube behaviour by level, stake line, score in the header.
5. **Finish.** Accessibility pass, Learn text, level calibration, README,
   icons from Reversiology's set recoloured as placeholders, build and
   Pages workflow, a review pass by a separate agent with fixes.

## What the first pass cannot settle

Recorded so the review after the build starts in the right places:

- Whether the coach's reasons read well to a real learner, and whether the
  grade thresholds feel fair. Both live in small tables.
- Pace and feel of checker movement, dice and sounds.
- Touch-screen play on a real phone.
- The public name, icon and share image.
