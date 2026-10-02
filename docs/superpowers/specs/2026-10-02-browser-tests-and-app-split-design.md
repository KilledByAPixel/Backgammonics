# Browser tests, splitting the page controller, and notes for the sibling apps: design

Date: 2026-10-02. For the next unattended run on the backgammon app
(`C:\dev\claude\backgammon`, branch cut from `master`).

## Goal

Three things, in this order:

1. A browser test suite that exercises the real page, so a change to
   `src/app.js` that breaks play is caught by a command, not by hand.
2. `src/app.js` (about 2,000 lines) split into modules, with that suite
   proving nothing changed.
3. A document for the two sibling apps (GoYomi and Reversiology) listing what
   this app does that they should take over, written so another agent can act
   on it without this session's context.

Nothing in GoYomi or Reversiology is changed by this run. The run does not
push, publish or merge.

## Why now

The whole-branch review and the external code review both found the same gap:
the node tests cover rules, engine, coach and game record, but nothing runs
the page. Take-back during the AI's turn, double clicks, the take-or-pass
dialog, autosave and reload were each checked by hand through `window.gammon`.
The split of `app.js` is not safe without a repeatable version of those
checks.

## What exists to build on

- **The page's test hooks.** `window.gammon`: `newGame({ seed })`,
  `setPosition`, `roll`, `play`, `step`, `takeBack`, `double`, `take`, `pass`,
  `state()`, `settle()` and `settle({ coach: true })`, `storage`. `?fast`
  removes pacing. `?noweights` removes the engine data. All pauses go through
  one tracked timer, so `settle()` is exact.
- **A Chrome driver with no dependencies.** The trailer rig
  (`C:\dev\claude\yomi_trailers\trailer\`) has `cdp.mjs` (53 lines, the
  DevTools protocol over Node's built-in WebSocket) and `browser.mjs` (launch,
  deadlines on every wait, teardown on every signal). GoYomi's own browser
  checks are 61 one-off scripts in a git-ignored folder that load Playwright
  from an npx cache path; they are not repeatable and are not the model.
- **The built site.** `npm run build` writes `dist/` with classic scripts and
  stamped files; `serve.js` can serve it.

## Part 1: the browser suite

### Runner

- **No new dependency.** The driver is copied into this repo (not imported
  from the trailer rig) as `test/browser/cdp.mjs` and `test/browser/chrome.mjs`,
  trimmed to what tests need: find Chrome, launch it headless on a free
  debugging port with a throwaway profile, open a page, `evaluate`, collect
  console errors and page exceptions, close, and clean up on every exit path.
  Backgammon needs no WebGL, so headless is right here (the trailer rig runs
  visible because KataGo needs the GPU).
- **Chrome is found**, not assumed: the `CHROME` environment variable, then the
  usual install paths for Windows, macOS and Linux. Not found → the browser
  suite exits with a clear message and a distinct exit code; it is never
  silently skipped.
- **Its own command.** `npm run test:browser` builds the site into a
  temporary directory, serves it on a free port, runs every
  `test/browser/*.test.mjs` with `node --test`, and tears everything down.
  `npm test` stays the fast node suite and does not start Chrome. A third
  script, `npm run test:all`, runs both.
- **Against the built site by default**, because that is what ships (classic
  scripts, stamped files). `--dev` runs the same tests against the source
  page served by `serve.js`, for quick iteration.
- **Each test file gets a fresh page and fresh storage** (a new browser
  context or a cleared origin), and fails if the page logged a console error
  or threw, unless the test says it expects one.
- **Deadlines everywhere.** Every wait has a time limit whose error says what
  was being waited for and includes the page's last `gammon.state()` and
  console output. A hung page fails one test; it does not hang the run.
- **No sleeps.** Tests wait on `gammon.settle()` or on a stated condition.
  Pacing is off (`?fast`) except in the tests that are about pacing.

### Helpers (`test/browser/page.mjs`)

A thin layer so tests read as play: `open({ query, storage })`, `state()`,
`settle({ coach })`, `click(slot)` (a real mouse event on the board's hit
area), `clickDice()`, `press(key)` (real key events through the protocol),
`reload()`, `text(selector)`, `visible(selector)`, `setStorage` / `getStorage`,
and `playTurn()` (roll if needed, then make the first legal play by clicks).
Real input events, not hook calls, wherever the test is about input.

### Scenarios

Each is one test; names are what they prove.

Play:
1. A turn by clicks only: click the dice, click a checker, click a ring; the
   turn ends by itself; the AI replies.
2. A checker with one destination is picked up and waits for the click.
3. A roll with one legal play is played by itself, with its status text.
4. A roll with no legal play passes by itself; several running.
5. A whole seeded game to the end, cube off; checkers always add up to 30;
   the after-game panel shows a result.
6. A whole seeded game with the cube on, to the end; the score changes by the
   result's points exactly once.

Changing your mind:
7. Backspace in the pause after the last checker cancels the automatic end of
   turn.
8. Take back after the turn ended returns to the same dice with nothing moved.
9. Take back while the AI's dice are in the air, and while it is moving, lands
   on the player's roll and nothing arrives late.
10. New game during the AI's turn and during the roll effect: a clean start,
    nothing late.

Dice:
11. Without `?fast`, the dice show changing faces, then settle on the roll;
    a second click during the effect does nothing.
12. Double activation: two clicks on the dice, two presses of Space, a held
    key: one roll.

Cube:
13. The player doubles; the AI takes or passes; the cube and score are right.
14. The AI doubles; the dialog cannot be dismissed; Take and Pass each act
    once; T and P work; reload with the dialog open reopens it.
15. A finished game is counted once across reload and take-back.
16. A line made with Try it instead does not change the score; making that
    choice for real does.

Coach:
17. A deliberately poor play is graded and names a better play; the grade's
    play and best play were read at the same depth.
18. Try it instead and Back to my move; Find better moves yourself hides the
    answer until asked.
19. Take back while the coach is reading: no grade lands on a node off the line.

Saving:
20. Reload mid-turn restores position, dice and moved checkers.
21. A broken save, a save of the wrong shape, and a stale path are each
    discarded with the message; the message stays visible.
22. A game with no roll yet reloads without any message.
23. Storage that refuses writes shows the not-saved line and play continues;
    it clears when writes work again.
24. Storage blocked entirely: the page still starts and plays.

Failure:
25. `?noweights`: the coach-off line, and a game still plays to the end.
26. A worker that fails is replaced on the next search.

Keyboard:
27. One whole turn by keys only, with the announcer's text checked at each step.
28. Keys do nothing extra during the AI's turn; letters typed in a focused
    select do not trigger shortcuts.

Layout:
29. At a phone-sized viewport nothing scrolls sideways and the board, controls
    and coach card are present.

The suite's budget is about two minutes on this machine. Tests that need the
real engine at 2-ply use seeded short positions; whole games use a 0-ply
level and coach depth Quick.

### What the suite does not do

Screenshots or pixel comparison, sound, real phones, real screen readers,
other browsers. Those stay on the list for a person.

## Part 2: splitting `src/app.js`

### Rules

- **Behaviour does not change.** No feature work, no renames visible to the
  user, no change to `window.gammon`'s surface. The browser suite and the
  node suite pass after every step, and each step is its own commit, so any
  step can be reverted alone.
- **The build's import rule holds**: single-line named imports, plain exports.
  `tools/build.js` inlines modules by regular expression; `npm run build` and
  the build test run after every step.
- **Modules get what they need passed in**, not by reaching into `app.js`:
  one shared `page` object holds the live state (`game`, `settings`, the
  current turn, the engines) and the few callbacks modules call back through
  (`render`, `afterChange`, `announce`). A module imports no other page
  module's internals.
- **Pure parts are tested in node** when they move; parts that need the DOM
  are covered by the browser suite.
- **Stop rule.** If a step cannot be made without changing behaviour, or the
  suites cannot be made green within a bounded effort, that step is reverted,
  recorded with the reason, and the run moves to the next step.

### Order and target modules

`app.js` today, by section: helpers, timers, game flow, the dice in the air,
AI opponent, coach (about 350 lines), game over, navigation, rendering (about
540 lines), persistence, dialogs and controls, boot.

| Step | New module | What moves | Why this order |
| --- | --- | --- | --- |
| 1 | `src/page/timers.js` | the tracked timer, `settle`, pacing | everything else depends on it; smallest |
| 2 | `src/page/persist.js` | save, load, settings read and migrate, the not-saved notice, import and export | named first by the code review; few callers |
| 3 | `src/page/ai-turn.js` | the AI's roll, cube decisions, search, animation, cancel tokens | named by the code review; one clear entry and exit |
| 4 | `src/page/dice-roll.js` | the roll effect | small, self-contained |
| 5 | `src/page/coach-card.js` | the coach card, reasons, hint, Their idea, Try it instead, Find it yourself | the largest block of rendering |
| 6 | `src/page/review.js` | game over, after-game panel, key moments, ladder | read-only over the game record |
| 7 | `src/page/cube-ui.js` | Double button, take-or-pass dialog, cube hint and cube Try | uses `cube-flow.js` already |
| 8 | `src/page/keys.js` | the key handler and announcements wiring | touches everything, so last |
| — | `src/app.js` | boot, wiring, `window.gammon`, top-level render | what remains |

Target: `app.js` under about 500 lines, no module over about 450. These are
aims, not gates; a module that reads well at 500 is fine.

The `src/page/` folder is new; the build tool's module-id scheme already
handles sub-folders (it does for `src/engine/`), and the run confirms that
in step 1 before going further.

## Part 3: notes for the sibling apps

One file, `docs/for-the-sibling-apps.md`, written for an agent that has never
seen this session. Read-only inspection of the two repos is allowed to make
it accurate (GoYomi at `C:\dev\claude\go_dojo`; Reversiology via
`git show upstream/main:<path>` in `C:\dev\claude\yomi_trailers\apps\reversiology`);
nothing there is edited, built or run.

For each item: what it is; why it matters (the fault it prevents or the cost
it removes, in one or two sentences); where it lives in this repo (files and
the commit that introduced it); whether each sibling has the same problem
today, with the file and line that shows it, or "not checked" if it could not
be confirmed by reading; what porting it involves and what in that app is
different; and a rough size (small, medium, large).

Items to cover, most valuable first:

1. The four code review fixes that come with the shared build tool and engine
   client: the build's delete guard, the download deadline, replacing a
   failed worker, and the autosave notice with the storage accessor.
2. Fixture and agreement tests that depend on a wall-clock time limit.
3. The browser suite and its dependency-free driver, and what each sibling
   would need differently (GoYomi's engine needs a visible, GPU-backed Chrome).
4. Test hooks built for automation: one tracked timer, `settle()`, `?fast`,
   seeded games, a storage handle.
5. Page logic pulled out of `app.js` and tested in node (the coach queue with
   its late-result guards; the turn in progress), and the split itself once
   it has been proven here.
6. Grading only from a read that has the played move at full depth, if either
   sibling's engine reads only a shortlist deeply.
7. Reasons gated on the grade the player is shown.
8. Smaller things: shared test helpers instead of test files importing each
   other; a page test that every id the code uses exists; a soak test through
   the game record; third-party notices in the build.

And the other direction, briefly: what the siblings have that this app lacks
and might want (puzzles, named openings, GoYomi's coach audit tool), as a
list for the owner, not as work for this run.

## How the run is organised

Subagent-driven, as the first build was: one implementer per task, a review
per task, a whole-branch review at the end, a ledger of rulings, and notes
for the owner at the end. Work happens on a branch (`tests-and-split`); the
owner decides on the merge.

Order: Part 1 completely; then Part 3's document (it does not depend on the
split, and is the cheapest to deliver); then Part 2 step by step. If the run
ends early, whatever steps of Part 2 are done are each complete and green.

Part 1 will find faults in the page; that is its purpose. A fault found is
fixed in the same run with the test that found it, unless the fix needs a
design decision, in which case the test is committed marked as a known
failure with a note, and the decision goes to the owner.

## Success criteria

- `npm run test:browser` passes from a clean checkout on this machine, twice
  in a row, in about two minutes, and fails clearly when Chrome is missing.
- Each scenario above has a test, or a recorded reason why not.
- `npm test` still passes; `npm run build` still passes.
- `app.js` is split along the table, or each undone step has a recorded reason.
- `docs/for-the-sibling-apps.md` exists and every "has the same problem"
  claim cites a file and line in the sibling.
- The owner's notes say what was done, what was found and fixed, every
  decision made on his behalf, and what is left.

## Not in this run

Any change to GoYomi or Reversiology. New game features. Dragging checkers.
Match play, puzzles, openings. A public name, icons, publishing. CI
configuration (the Pages workflow stays untouched; wiring the browser suite
into CI is a later decision, since it needs Chrome on the runner).
