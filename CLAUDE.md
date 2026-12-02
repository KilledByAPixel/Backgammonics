# Backgammonics: backgammon with a coach

A browser backgammon game with a teaching coach, sibling to GoYomi and
Reversiology. GNU Backgammon's neural nets, evaluated by our own JavaScript
port. No npm dependencies, Node 22, GPL-3.0-only. Read `docs/morning-notes.md`
first for the state of the project, then `docs/progress.md` for each task's
detail; the design is `docs/superpowers/specs/2026-09-30-backgammon-coach-design.md`.

## Commands

    node serve.js 8135                 dev server (launch name "gammon"): http://localhost:8135/
    npm test                           = node --test test/*.test.js  (447 tests, about 2 minutes, longer on a busy machine; a bare directory is rejected by Node 22)
    node --test test/game.test.js      one file while iterating
    SEARCH_FULL=1 node --test test/search.test.js    every fixture at 2-ply (about 5 minutes)
    npm run test:browser               the browser tests in a headless Chrome, against a fresh build (83 tests, about 4 to 5 minutes; see Browser tests)
    npm run test:browser -- --dev test/browser/driver.test.mjs    the source page instead of the build; one file
    npm run test:all                   npm test, then npm run test:browser
    npm run build                      dist/: classic scripts, stamped files, backgammonics.zip
    node tools/build.js --out <dir>    builds elsewhere: `<dir>` must be new, empty, or made by an earlier build (see below)

    node tools/selfplay.js [games=50] [seed=1]     soak: whole cube games through the game record
    node tools/levels.js <a> <b> [games=200] [seed=1]   level a against level b, cubeless (a, b: index or JSON settings)
    node tools/bench.js                engine speed in node (bench.html is the browser version)
    node tools/explain-demo.js [seed] [level1] [level2]   the coach's sentences against their positions
    node tools/gnubg-fixtures.js <gnubg-cli.exe>   re-export the reference fixtures (see below)

For JavaScript longer than one line, write a script file (in `local/`, which is
git-ignored) and run it; do not use `node -e`.

Never push, merge or publish without being asked. **A push to `master` is a
release**: GitHub Pages serves the `master` branch as it is (the source, not
the build) at https://killedbyapixel.github.io/Backgammonics/ (repository
`KilledByAPixel/Backgammonics`). `.github/workflows/pages.yml` publishes on a
push to `main`, which this repo does not have, so it never runs.

## Module map

`src/` (browser; pure modules are tested in node):

| File | What it is |
|---|---|
| `name.js` | `APP_NAME`, the one place the name lives in code |
| `dice.js` | the 21 rolls with weights, seeded `rng`, `rollDice`, `openingRoll` |
| `cube3d.js` | a die as a cube, no DOM: each value's face frame (`FACE`), the tilted rest (`restPose`, `TILT`), a spin played backwards from the rest (`spinPose`, `randomSpin`, `easeOut`), the faces seen with their SVG matrix and light (`cubeFaces`), `frontValue`, `outline` |
| `board.js` | rules, no DOM: `Position`, `legalPlays`, `applySteps`, `stepsFrom`, `destinations`, `outcome`, position ids, `formatPlay` / `parsePlay` |
| `game.js` | the game record: a tree of decisions (roll, play, double, take, pass, resign), `result`, `decisionBefore`, `toText` / `Game.fromText` |
| `turn.js` | the turn in progress, one click at a time (`Turn`): a click picks a checker up, a click on a destination moves it; `movablePoints()` |
| `session.js` | the running score in storage (`backgammon.score.v1`); `safeStorage` (the page's storage, with `durable`); `migrateSettings` |
| `levels.js` | the nine levels (`LEVELS`), `pickLevelPlay`, `beginnerPlay`, `levelDoubles` / `levelTakes`, `nextLevel` |
| `cube-flow.js` | the cube on the page without DOM: `aiDoubles` / `aiTakes`, what was done at a node before, which read grades which cube decision, score-once |
| `coach.js` | grades in equity lost (`classify`, `gradePlay`, `gradeCube`), luck, hints, stake line, key moments, totals |
| `coach-queue.js` | which positions the coach engines read and in what order; `jobOf(node)` |
| `concepts.js` | blots, shots, made points, primes, contact, race |
| `explain.js` | facts about why one play beats another (`playFacts`), the gate `holds`, and what a good play did (`playDid`); thresholds as constants at the top |
| `wording.js` | the coach's sentences for beginner, club and strong players: faults (`describe`), praise for good plays (`praise`), cube |
| `access.js` | words for keyboard and screen-reader play |
| `announce.js` | live region and speech |
| `slots.js` | board slots (side 1's numbering), `slotOf` / `pointOf` |
| `view.js` | `BoardView`: the SVG board, redrawn from a plain description |
| `graph.js` | the win-chance graph |
| `sound.js`, `zzfx.js` | sound effects, synthesised |
| `engine-client.js` | main-thread handle to a worker (`Engine`, `EnginePool`); the data download has a deadline (`DOWNLOAD_MS`, 30 s), a worker that broke is replaced by the next `search()`; a browser that won't start workers at all gets the pip-count stand-in on the page (`searchHere`), said once by `Engine.onWarning(name, msg, { noWorker: true })`; a progress callback that throws still lets its search resolve; `?noweights` simulates missing data |
| `engine-worker.js` | the worker: one job at a time, progress streamed, pip-count fallback when the data fails |
| `app.js` | the page controller (about 1,300 lines; its areas are in `src/page/`): the state, the game flow, navigation, the top-level render and the board's, the controls, the boot and the `window.gammon` hooks; `page`, the object its modules are made on (see below the table) |
| `page/timers.js` | `makeTimers(hooks)`: the tracked timers (`later`, `drop`, `runTimers`), `settle` and `idleCheck` |
| `page/persist.js` | `makePersist(hooks)`: the page's `storage`, `save` / `load` (`STORE`, `pathOf`, `readSettings`), the "not being saved" line (`kept`, `notSaved`), `exportGame` / `importGame` |
| `page/ai-turn.js` | `makeAITurn(hooks)`: the AI's turn (`aiMove`) and `cancelAI`; its state behind getters (`node`, read as `page.aiNode`; `thinking`; `anim`); every `await` followed by its token check |
| `page/dice-roll.js` | `makeDiceRoll(hooks)`: the dice in the air (`rollEffect(side, dice, settled)`, `cancelRoll`, `ROLL`); `rolling` (`{ side, dice, spins, t, … }`) behind a getter, read as `page.rolling` |
| `page/coach-card.js` | `makeCoachCard(hooks)`: the coach's card (`renderCoach`, its height and the resize listener that resets it, `setupCoachCard`), which decisions it is about (`cardEntries`, `feedbackNode`, `cubeFeedbackNode`), the coach badge beside the logo for the one-column layout (`badge`, its tap from `setupCoachCard`), the coach's words (`reasonsFor`, `praiseFor`: what a Best or Good play did, kept on the grade as `g.did`; `gradeSpeech`, `cubeSpeech`, `CUBE_DID`), and its chips: every play the card names is `<button type="button" class="chip" data-chip="<node id>:<played|best|hintN>">` in `playWords`, and `chipSpec(key)` gives what it shows on the board (`{ node, steps, text, color, best }`, null when the node is gone or Find better moves yourself keeps the play back) |
| `page/coach-actions.js` | `makeCoachActions(hooks)`: the coach on request: Hint, Their idea (its play a chip, its rolls in words below Strong), a play shown on the board (`showPlay(spec)`: a chip's, from `chipSpec`, or the Try preview's, `peekAt`; null puts the board back), Try it instead, Back to my move, Try again / Show answer; its state (`hintOn`, `threat`, `peek`: the play shown, `pinned`: the key of a chip a tap keeps shown, `armed`, `ending`) read as `page.hintOn` and so on; `clearCoachViews()` ends them all |
| `page/review.js` | `makeReview(hooks)`: `gameOver` (the score counted once, never on a tried line), the result, the ladder and the score panel; no state of its own |
| `page/cube-ui.js` | `makeCubeUI(hooks)`: `double`, `answer`, `offer`, `answered`, the take-or-pass dialog (`syncDoubleDlg`), the Double button, `cubeHint`, `tryCube`; the cube's rules stay in `cube-flow.js` |
| `page/keys.js` | `makeKeys(hooks)`: the keys as data (`keyAction`, `keyKept`: pure, `test/keys.test.js`; Home, End, PgUp and PgDn only `atGame`, the focus on the board, its buttons, the graph or the variations, else they scroll the page; letters only with `settings.shortcuts`, the Settings switch "Single-key shortcuts", WCAG 2.1.4) and their listener (`setupKeys`), `TOGGLES`, the cursor readout (`onCursor`), `labelBoard`, `sayPrompt`, `sayRoll` |

**How the page's modules are made.** Each `src/page/<name>.js` exports a
factory, `make<Name>(hooks)`, and keeps no state at module level (beside
the factories only constants and pure functions are exported: `ROLL`, `reducedMotion`,
`STORE`, `pathOf`, `TOGGLES`, `keyAction`, `keyKept`). `app.js` calls each factory once, in the section the
code came from, and keeps the result on `page` (`page.timers`,
`page.persist`, `page.ai`, `page.diceRoll`, `page.coachActions`,
`page.coachCard`, `page.review`, `page.cubeUI`, `page.keys`); then a
`const { … } = page.<name>;` takes out the functions `app.js` calls, so its
call sites did not change. The rules:

- A module gets only what it needs, as one hooks object built in `app.js`,
  never the whole `page` (so a node test passes a small fake). The `app.js`
  variables it reads or writes come as getters and setters in an object of
  its own, `vars` (`vars: { get game() { return game; }, set live(on) { live = on; } }`).
- A function made later in `app.js` (another module's) is passed as an arrow,
  `save: () => save()`, reached when called; passing the bare name would read
  a `const` before it is made. A value (an object such as `CUBE_DID`) is
  passed only once it exists.
- A module's own state is shown through getters (`page.ai.node`,
  `page.diceRoll.rolling`, `page.coachActions.peek`). `page` holds only the
  modules and getters of the old names over the module state that is read
  across modules (`aiNode`, `rolling`, `hintOn`, `threat`, `peek`, `pinned`,
  `armed`, `ending`), which throw if read before that module is made; everything else
  a module needs comes in its own hooks. Two hooks reach the same thing by
  another road and are equivalent: the timers' `isFast()` and the dice's
  `vars.fast` both read `fast`, and persist's `stopCoach()` is the
  `coach.stop()` of the queue the other modules get whole.
- Making a module has no side effect: a module that listens to the page
  registers its listeners in a `setup*()` function that `setupControls`
  calls (`setupKeys`, `setupCubeControls`, `setupCoachCard`).
- A module never imports another page module; they reach each other only
  through the hooks `app.js` gives them. Imports of plain modules
  (`board.js`, `coach.js`, …) are fine, but not `sound.js`: `playSound` and
  `checkerSound` are hooks, so a test can record them. (`sound.js` itself
  loads in node since 2026-10-04: with no `AudioContext` its context is null
  and every effect is silent, `test/sound.test.js`.) So every page module loads in node
  (`test/aiturn.test.js` loads the AI's turn and makes it with fake hooks).
- **After a change to `src/app.js` or `src/page/*`, run `npm run test:browser`.**
  The node tests of the modules (`test/timers.test.js`, `persist`,
  `diceroll`, `coachcard`, `coachactions`, `review`, `keys`; `aiturn` only
  loads its module) hold what they can without a page; the browser suite
  holds the rest.

`src/engine/` (ported from gnubg; every ported block names its source function):

| File | What it is |
|---|---|
| `weights.js` | unpacks `weights/nets.bin.gz` |
| `inputs.js`, `net.js`, `classify.js`, `eval.js` | 0-ply evaluation: inputs, forward pass, position class, the five outputs and sanity check |
| `bearoff.js`, `bearoffgammon.js` | the one-sided bearoff table and gnubg's race-backgammon tables |
| `bearoff2.js` | exact two-sided bearoff (six checkers a side or fewer), solved on demand |
| `search.js` | n-ply look-ahead, cubeless and cubeful, move filters, cache |
| `cube.js` | Janowski's formula, cube efficiency, the cube verdict |
| `engine.js` | `Engine.analyze(job, opts)` (a generator) and `run`; ranked plays for a roll, or the read before a roll with the cube decision; `opts.keys` (gnubg's keyMove) names plays that must be read as deep as the best |
| `fallback.js` | `PipEngine`, the stand-in when the data cannot be loaded |

`tools/`:

| File | What it is |
|---|---|
| `build.js` | builds `dist/` by inlining the modules with regular expressions; reads and bundles everything before it clears the output |
| `build-guard.js` | `outputRefusal(root, out)`: which directory the build may clear; `MARKER` |
| `engine-io.js` | `loadNets`, `loadBearoff` for node |
| `convert-weights.js` | gnubg's text weights to `weights/nets.bin.gz` |
| `gen-bearoff.js` | generates `weights/bearoff.bin.gz` (about 45 s) |
| `gen-positions.js` | writes `test/fixtures/positions.json` (300 positions, seed 1) |
| `gnubg-fixtures.js` | exports gnubg's answers to `test/fixtures/gnubg.json` |
| `levels.js` | the ladder measurement |
| `selfplay.js` | the soak test; also exports `soak`, `playGame`, `checkNode` for `test/soak.test.js` |
| `bench.js` | speed in node |
| `explain-demo.js` | prints the coach's verdicts for a seeded game |

`test/helpers.js` holds what tests share (`setup`, `FIX`, `job`, `slowly`). A test file
must not import another test file: node would run its tests twice.

A test that asserts on what a read returned (which plays were read, how deep,
the numbers) asks for it with `maxTime: Infinity`: the engine's 15 s limit is
for the page, and a busy machine must not turn a full read into a partial one.
`test/search.test.js` and `test/cube.test.js` make every read under `slowly`
(a clock that jumps a minute at each look), so a read that forgets it fails at
once. The time limit itself is tested with `maxTime: 0`. The seeded tools
(`selfplay.js`, `levels.js`, `explain-demo.js`) read without a limit too.

`test/client.test.js` loads `src/engine-client.js` in node with a `fetch` and a
`Worker` of its own (a fresh copy of the module per test, by a stamp in the
import address).

## Browser tests

`test/browser/` holds tests of the page in a real Chrome, with no dependencies:
`cdp.mjs` (a DevTools-protocol client over Node's own WebSocket, copied from
the trailer rig), `chrome.mjs` (`findChrome`, `launch`, `waitFor`, `killTree`),
`server.mjs` (a static server on a free port) and `run.mjs` (the runner).
The files are `*.test.mjs`, so `npm test` (`test/*.test.js`) never runs them.

**After a change to `src/app.js` or `src/page/*`, run `npm run test:browser`.**
The node suite does not load the page; these tests are what hold it. The
whole suite is 83 tests in about four to five minutes (one Chrome per
file; 285 s on 2026-11-25, 165 s on 2026-10-03 after the final fixes, 189 s and 187 s in a row
before them; 151 to 272 s over the runs before that). The spread is the machine's load, not any one
test: the same whole game took 6 s on one run and 29 s on another. Nothing in it sleeps. A few tests were
hardened against machine load (2026-10-03, "Hardening" in
`docs/progress.md`): before that, `mind.test.mjs` 10 and 11, `keys.test.mjs`
27 and the driver's "Chrome dying" test could fail on a busy machine. Under
very heavy load (a dozen CPU burners) the game tests still pass, but the
driver may wait up to 30 s for a dying Chrome to be seen exiting
(`EXIT_GRACE_MS`, below). An input that must land inside one of the page's
own short moments (the dice in the air, the AI's checkers on their way)
waits for that moment in the page (`when`), not by polling from node, and is sent at once; should
a busy machine still make it late, the probe says so ("missed the window")
and the test tries once more with a fresh game before failing. Proven under
three CPU burners (2026-10-03, `docs/progress.md`).

- `npm run test:browser` builds the site into a new temporary folder
  (`node tools/build.js --out <tmp> --no-zip`), serves it on a free port of
  127.0.0.1 and runs every `test/browser/*.test.mjs`, one file at a time.
  Test files get the page's address as `GAMMON_URL` (ending in `/`) and the
  browser as `CHROME`. The folder and the server go away afterwards.
- `--dev` serves the repository instead of a build (the page's modules as
  they are); any other argument is a test file to run instead of all of them.
- Chrome is `CHROME` from the environment if that file exists, otherwise the
  usual places for the platform (`findChrome` in `chrome.mjs`).
  `GAMMON_NO_DEFAULT_CHROME=1` skips the usual places (the driver's own test).
- Exit code: 0 passed, 1 a test failed (or the build did, or an option is
  unknown: `--dev` is the only one), 3 Chrome was not found and no test was
  run, 130 stopped by a signal (the test child is given 5 s to close its
  Chrome, then its process tree is killed).
- `test/browser/fixtures/` holds files for the driver's own tests (a test
  file that fails on purpose; one whose last test forgets `done()` on a page
  that threw); the runner never picks them up by itself.
- `server.mjs` answers 400 to a path it cannot decode or that holds a NUL,
  403 outside its root, and 500 rather than throw for anything else. A
  missing `/favicon.ico` is 204, not 404: Chrome asks for it by itself on the
  text page `open()` visits, and a 404 would count as the page's error.
- `launch()` starts a headless Chrome with a fresh profile
  (`<tmp>/gammon-chrome-*`) and returns `{ cdp, said, close, alive, kill }`.
  `close()` kills the process tree and removes the profile, and is safe to
  call twice; the same teardown runs on Ctrl+C, SIGTERM and process exit.
  Chrome exiting or the page's renderer crashing fails every call in flight
  and every later one at once, with that reason. `said()` is the page's last
  20 console errors and exceptions. Chrome counts as gone on its `exit`
  event or once `pidAlive(pid)` (signal 0; only `ESRCH` means gone) says so,
  polled every 100 ms; `close()` waits up to 15 s, then runs `killTree`
  again and `SIGKILL`s, and a Chrome that still stays is an error that
  carries what `killTree` said (taskkill's status and output). `kill()` (the
  driver's own tests) waits up to 15 s for the exit and returns what
  `killTree` said; the test then waits for `alive()` to turn false (30 s):
  under heavy load taskkill succeeds but the exit is seen 24 to 36 s later.
- The reason is kept by `ending()` in `chrome.mjs`: `cdp.mjs` fails calls
  with the first reason it is given, but killing Chrome's tree can crash the
  renderer or close the socket a moment before the exit is seen. Every
  reason given is remembered; a failure carrying any of them waits up to
  `EXIT_GRACE_MS` (30 s) for the exit and then reports "Chrome exited (…),
  after: <earlier reason>". The wait is long because it is spent only once
  something has gone wrong (under heavy load the exit is seen 20 s and more
  after the crash); a healthy run never waits on it. Tested without Chrome,
  in a fixed order, through a fake session (the grace injected: `graceMs`).
  `close()` retries removing the profile for up to 30 s (only when the first
  try fails: Chrome's processes may still hold its files).
- `waitFor(fn, what, { ms, context })` polls every 100 ms; at the deadline
  (20 s by default) it throws `timed out waiting for <what>`, with the last
  error a try threw, then `context()` (which may be async) on a new line.
  A try that never settles is cut off at the deadline; `context()` gets
  `CONTEXT_MS` (2 s), else the line says "context: unavailable (…)". `ms`
  must be finite (a non-finite one is refused: every wait has a deadline).
  Browser tests never sleep for a fixed time.
- `page.mjs`: `openBrowser()` launches one Chrome for a test file (`before` /
  `after`); its `open({ query = '?fast', storage, expectErrors, viewport, blockStorage, noWorkers })`
  clears the origin's storage (on `THIRD_PARTY_NOTICES.txt`: the server sends
  `LICENSE` as a download), writes `storage` if given, and opens the page.
  `blockStorage: true` skips the clearing and installs, before any page
  script (`Page.addScriptToEvaluateOnNewDocument`), a `localStorage` getter
  that throws `SecurityError`, as with site data blocked; it holds for that
  page's reloads and the next `open()` removes it. `noWorkers: true` the
  same way makes `new Worker` throw `SecurityError`, as a strict content
  policy does.
  The page object: `eval`, `state`, `settle({ coach, ms })`, `until(expr,
  what)`, `when(expr, what)` (the same wait checked in the page between every
  two of its tasks: for a state that lasts a moment; an expression that acts
  acts in the task that saw the state; armed before a click when not awaited
  at once), `context()` (what a time-out carries), real clicks (`click(slot)`, `clickDice()`, `clickSel(selector)`:
  mouse events at the element's centre, refused when something covers it;
  each returns the point, and `clickAt(point, clickCount)` clicks there again
  whatever is there now: the dice button hides once the dice are in the air;
  `tap(selector)`: a finger's tap there, `Input.dispatchTouchEvent`, so the page's
  pointer events are `pointerType: 'touch'` and Chrome makes the click; `touchTap` is exported),
  `press(key, { hold })`, `burst(...inputs)` (several inputs sent without
  waiting for each answer, e.g. `burst(mouseClick(point), keystroke('Backspace'))`
  for a key that must land in a 350 ms pause; `mouseClick` and `keystroke`
  are exported), `text`, `visible`, `count`, `storage`, `record` (the
  record's node count by kind, and the id it stands at), `reload`,
  `newGame`, `legal`, `playTurn({ pick })` (rolls by the dice, then clicks
  each step's checker and ring, checking each click did its part), `errors`,
  and `done()`, which every test calls in a `finally`: it fails on any
  console error, exception or browser error (the `Log` domain: a resource
  that failed to load) since `open()` unless `expectErrors`.
  The safety net: `openBrowser` remembers the last page opened, and if its
  `done()` was never called, the next `open()` makes the check (and fails,
  "a page opened earlier was never checked with done() (found at the next
  open())") or `close()` does (the file's `after` hook fails, so the run
  does). `done(earlier)`: with an error the test already failed with, a
  failing check throws one error carrying both, the earlier first.
  `browser.withPage(opts, async p => …)` opens a page, runs the body, then
  the check, and so keeps a failing body's message (with the page's errors
  added); in the `try { … } finally { p.done(); }` style a failing check
  still replaces the body's message, so a new test is better written with
  `withPage`.
  `page.test.mjs` pins it: a fresh page logs nothing, an image the game
  page cannot load makes `done()` throw, a forgotten `done()` fails the
  next `open()`, and `withPage` keeps a failing body's message;
  `driver.test.mjs` runs the fixture whose last test forgets `done()`
  (exit 1, "found at close()").
- `play.test.mjs`: turns by clicks, one destination, one legal play (real
  pauses), no legal play, whole games with the cube off (seed 11: at the end the
  last play's arrows and dice stay) and on (seed 48: the AI doubles once), the
  turn line under the controls (`#moveLabel`: who rolled what, the dice in
  words at every level; the play, in notation, only at Strong), the status
  line at earlier positions (still forms, "Earlier position · AI to move 3
  and 2.", no bold lead) and while the AI weighs the player's double ("You
  doubled. AI to take or pass."), after the AI's move its arrows and the
  button to roll but no dice (the roll clears the arrows; after "Roll for
  me", with the cube in play, the first checker moved does), the button
  ringed blue under the mouse and "Tap to roll" after a touch,
  the player's unusual turns (a checker on the bar: "One of your checkers was
  hit. Bring it back in first: move 4 and 3.", gone once it is in; all home and
  none off: "All your checkers are home. You can bear them off now: …"; never
  for the AI's checkers; `moveLine` in `src/app.js`), and storage that does not
  carry over.
- `mind.test.mjs` (pacing on, no `?fast`, except Take back after the turn):
  Backspace in the pause before the turn ends, Take back (also while the
  AI's dice are in the air and while it plays), a new game in the middle of
  things, the dice in the air (the face in front from each die's `data-value`: it changes as they spin),
  inputs that arrive twice, and 35: the AI's arrows stay while the player
  is to roll (still up 1.5 s later), end at once on a click on the button to
  roll (before the dice settle), and never two pairs of dice (sampled in the page). A probe on the window (capture phase) records the
  state at the moment each key and click arrived, so a test knows its key
  came while the dice were in the air. It also records every sound effect
  played (`gammon.sounds` wrapped): a cancelled AI step still on its way is
  heard, not drawn (the board draws the AI's checkers in flight only on its
  own roll node). "Nothing arrives late" is 3.5 s of real time (the AI's
  whole turn by `PACE` and `ROLL`, rounded up) as a `waitFor` condition,
  then the same record, state, checkers and arrows drawn and count of sounds. Held
  Backspace and held `u` act once (the repeat rule in `src/page/keys.js` `keyAction`).
  The moments are waited for in the page: 10 makes its new game inside the
  page task that sees the dice in the air or the AI at work (armed before
  the click); 11 reads the faces in the page, between tasks and on every
  change to the board, and sends its two clicks in one burst; 9 presses `u`
  as soon as the page sees the moment. A key or click that still came late
  is a missed window: `twice()` tries the test once more with a fresh game.
- `cube.test.mjs`: the player's double, the AI's double and the take-or-pass
  dialog (Escape, the board and Roll do nothing; a reload asks again), a
  game counted once, and a tried line (`tryCube`) that does not score.
  Positions are a race at level 7 (double/pass), set with `setPosition`; the
  reload and counting tests use seed 48 at level 2. Escape on the dialog:
  Chrome lets the page refuse it only after a user activation, so without one
  the dialog closes and the page's `close` listener opens it again a task
  later; a test waits for that, it does not read at once.
- `coach.test.mjs` (Coach depth Normal, "Coach explains for" Strong, set by
  the selects): a poor play graded with both plays at 2-ply (seed 1, level 3,
  cube off: the last legal play of the first roll is a blunder), Try it
  instead / Back to my move / Find better moves yourself, and a take-back
  while the coach reads, whose play is graded but never announced. A probe
  records every text of the live region (`#announcer`: verdicts are said in
  words for the ear, "Coach: Blunder. Played 6 to 5, 6 to 2. Better was …").
  After Show answer the Try button lies under the pointer; a mouse that has
  not moved since does not preview by itself (see 40), and the test moves the
  pointer off the card anyway.
  The chips (36 to 40 at the default "Coach explains for", Auto: Club at
  level 3): the mouse on the better play's chip shows it (green ghosts and
  arrows, that roll's dice) and off the card puts the board back as it was,
  and the same for the AI's last play (no colour, its dice); a chip focused
  then `newGame`: nothing shown, the start drawn; a tap keeps a play shown
  (`preview.pinned`) after the pointer leaves, focusing another chip then
  shows and says nothing, and a tap on a movable checker only puts the board
  back (nothing picked up); Strong: chips in notation and `#stake` shown,
  else words and no stake. 40: a mouse resting on a chip while the play is
  made (`gammon.play`) and the AI replies shows nothing by itself (Chrome
  sends `pointerover`, with no `pointermove`, to whatever the redrawn card
  puts under a resting mouse; the page ignores a mouse `pointerover` at the
  point of the last `pointermove`), and a real move onto a chip still does.
- `saving.test.mjs`: a reload with one checker of a two-checker play moved
  (seed 11: the same dice, step and board; the turn then finishes), saves
  that can't be read (not JSON, the wrong shape, a real save's game cut in
  half: a fresh game and "could not be read", still shown 1.5 s after
  `settle()`), a real save whose `path` goes astray (the game is read and
  stands at the deepest node the path reaches, nothing said: `[99, 0, "at"]`
  fails at its first step, so the start; `[0, 0, 99]` (seed 11) at depth 2,
  the node its two good steps reach), a study game not yet rolled, writes
  refused (`gammon.storage.setItem` replaced, then put back), storage
  blocked (`open({ blockStorage: true })`), and 34 (pacing on): a reload, or
  a step back and to the end, at the player's roll keeps the AI's arrows and
  brings no dice back.
- `failure.test.mjs`: the page without its data (`?fast&noweights`): the
  coach card says it is off, a seeded game against level 2 plays to the end
  by pip count, nothing is ever graded, and the only errors are the two 404s
  of the `.missing` data files. A worker that fails (`new gammon.Engine('probe')`,
  its `worker.onerror` called as the client sees it) is replaced by the next
  `search()`, which reads the roll on the board with the data (plays, no
  `fallback`); the only error is the simulated one, and the coach stays on.
  33: workers refused (`open({ noWorkers: true })`): the page starts, the
  coach says "this browser could not start it", and a seeded game against
  level 2 plays to the end by pip count, with no error at all.
- `keys.test.mjs`: a turn by keys only (from the start position, seed 5):
  Tab to the board (at most 30 presses), Space rolls, the arrows walk the
  cursor until a readout says "Can move" (the walk covers the 14 × 2 grid,
  at most 41 keys), Enter ("Picked up"), arrows to "Enter to move here",
  Enter, for each checker; the play is said for the ear ("to", no "/"), by
  the last checker's Enter. Each key's announcements are read from a probe
  of the live region: every text said from the key until the region has been
  quiet for 300 ms, and the expected one is looked for among them (the
  coach's remarks, "Lucky roll for you.", may share the moment or come as
  one of their own; the patterns are not anchored). Keys that
  must do nothing, with pacing on: Enter, Space, `d`, Backspace on the board
  during the AI's turn (the record, its node ids and where it stands counted
  from the game's root, the settings and `gammon.state()` but `coachBusy`
  equal the same seeded turn made with no keys); `d`, `s`, `x` typed into `#optLevel` (no double, speech or shots;
  `x` on the page does toggle the shots); a held ArrowRight with nothing
  focused steps forward one position.
- `layout.test.mjs`: at 390 × 844 (mobile) and 1280 × 900: no sideways
  scroll (`scrollWidth <= innerWidth`, and `innerWidth` the width asked: on
  a phone, content too wide widens the window with it), and the board (at least 300 px
  wide), the dice or Roll, Take back and the coach's card have a size. The
  coach badge: at 390 wide it holds the latest grade beside the logo, at the
  top bar's right, and a tap scrolls the coach's card to the top; at 1280
  it holds a grade but the layout does not show it. The player pills: at
  360 wide "You 167", "AI 167" (no checkers off, no level), each on one line;
  at 1280 "AI (Sprout) 167 0 off". At 360 wide, the seed 1 blunder on the
  card (Normal): its chips inside the card, no sideways scroll.

## What the build may clear

The build empties its output directory, so `tools/build-guard.js` refuses a
directory that is not the build's: the repository, anything above it, a drive
root, anything in `src/`, `tools/`, `test/`, `weights/`, `docs/`, `.git/` or
`local/`, and any other directory that holds files without the marker
`.backgammon-build` (every build writes it). `dist/` under the repository is
always allowed. The build exits 1 with "Not building into …" and touches
nothing. Everything is read and bundled before the output is cleared, so a
build that fails leaves the last one in place. The tests for this run on a
copy of the repository in a temporary directory, never on the repository.
The site and the ZIP carry `LICENSE` and `THIRD_PARTY_NOTICES.txt`.

## The build's import and export rule

`tools/build.js` inlines modules by regular expression. In `src/` use only:

- `import { a, b } from './x.js';` on a single line;
- `export function`, `export class`, `export const`, `export let`, or
  `export { a, b };`.

No default exports, no `import *`, no multi-line import lists, no dynamic
`import()`. The build throws on a form it does not know. Run `npm run build`
after touching imports.

## `window.gammon` hooks

- `game`, `settings`, `fast` (get and set); `storage` (the page's storage, `session.js`
  `safeStorage`: a test makes a write fail by replacing `gammon.storage.setItem`,
  and puts the original back afterwards)
- `state()`: `phase, turn, dice, shownDice, lingering, steps, canRoll, canDouble, canDone,
  rolling, movable, cube, mustAnswer, aiThinking, coachBusy, coachOff, hint,
  threat, preview, over, result, score, notSaved`. `rolling`: dice are in the air (the
  player's or the AI's); the roll is not on the record, and `dice` is null,
  until they settle. `movable`: the slots ringed as able to move. `notSaved`: the "not being saved"
  line is showing. `preview`: the play shown on the board (a chip's or Try's),
  `{ text, color, armed, pinned }`, or null. `lingering`: the previous play's arrows are up at the end
  of the line (`keepsArrows`, below).
- `newGame({ human, level, cube, seed })`: a seed fixes the dice and the AI's choices
- `setPosition({ pts1, pts2, turn, cube, human, level, seed })`: a game from a
  set position (not saved)
- `roll(d1, d2)` (true: the roll is on its way; without `?fast` the dice are in
  the air for 0.7 s, so `await gammon.settle()` before reading the roll or
  playing it), `play('24/18 13/10')`, `step(slot)` (a board click) or
  `step()` (run pending timers), `undoStep()`, `done()` (the complete turn on
  the board is made now; the page itself makes it after a pause, there is no
  Done button), `takeBack()`
- `double()`, `take()`, `pass()`, `resign()`, `aiMove(force)`
- `legal()` (read only, for tests): the legal plays of the roll on the board,
  for the side to move, `[{ text, slots: [[fromSlot, toSlot], …], after }]`
  (`after[i]`: what `state().steps` reads once step `i` is made); `[]` with
  no roll to play
- `settle()` (the game has nothing more to do by itself) and
  `settle({ coach: true })` (and the coach has read everything); both promises
- `grade()`, `cubeGrade()`, `hint()` (returns the plays shown), `theirIdea()`,
  `tryInstead()`, `tryCube()`, `backToMine()`
- `goTo(node)`, `nav('first' | 'prev' | 'next' | 'last')`, `importGame(text)`,
  `render()`, `sounds`, `playSound`, `Engine`, `EnginePool`

Actions return true or false; a second call of the same action returns false.

## Testing in the preview pane

The preview pane pauses animation and times out screenshots while hidden. So:

- Check through the hooks, `javascript_tool` and `read_page`, never by
  screenshot alone.
- Load `http://localhost:8135/?fast` (every pause becomes a microtask), or set
  `gammon.fast = true`.
- `await gammon.settle()` after anything that starts the AI;
  `await gammon.settle({ coach: true })` before reading grades or hints.
- Nothing in the page waits on a transition or an animation frame; keep it so.
  The roll effect (`rollEffect` in `src/page/dice-roll.js`: 0.7 s, two 3D dice spinning in
  place onto the roll, drawn every 16 ms, for the player's roll and the AI's) runs on the tracked timers
  (`later`): `settle()` waits for it, `step()` ends it, `?fast` and reduced
  motion skip it. The real dice are decided before it and recorded when it
  ends; anything that calls `cancelAI()` cancels it.
- The turn ends by itself (feel pass 2): when `Turn.complete` turns true the
  play is made after `PACE.done` (350 ms; `PACE.only`, 900 ms, for a roll with
  one legal play) on the tracked flow timer, so `settle()` waits for it. A
  script that clicks the last checker with `step(slot)` awaits `settle()`;
  `play(text)` and `done()` make the play at once. Take back (or Backspace)
  in the pause calls it off. A forced play at an earlier position being stepped through is
  not made by itself.
- "Roll for me" (`settings.autoRoll`) is **off** by default since feel pass 1:
  the player clicks the dice on the board (or Roll, or Space), and a script
  calls `gammon.roll()`. Saved settings carry a version (`v: 2`); a save
  without it is from before and is read with "Roll for me" off, once
  (`migrateSettings` in `session.js`). A tick made since is kept. On, the
  dice roll by themselves whether or not the player may double (since
  2026-11-25), after a countdown: the button reads "Rolling in 3", 2, 1 and
  the status line "Rolling for you in 3, or double first." (`PACE.count`
  seconds, one tracked timer a second, `counting`; with `?fast` each is a
  microtask). In it the player may double, or click the button to roll now
  (a click on a checker does not interrupt it). It never runs at a position
  gone back to (a take-back, Try again: `autoRolls` wants no children), and
  New game holds it while its dialog is open (a cancel starts it again).
- The button to roll says "Tap to roll" where the screen is worked by a
  finger (`(pointer: coarse)` at load, or the last `pointerdown` a touch;
  a mouse's turns it back), else "Click to roll": `rollWords()` in `app.js`,
  in the button (`rollLabel`), the status line and "… first.".
- `?noweights` gives the page without its data (coach off, pip-count AI).
- Finish with `read_console_messages`: it should be empty.
- Storage keys: `backgammon.v1` (game, path, settings), `backgammon.score.v1`.
  The page reaches storage only through `storage` (made in `src/page/persist.js`)
  (`session.js` `safeStorage`): the bare `localStorage` throws where site
  data is blocked. `storage.durable` says whether writes will last: false for
  the stand-in in memory and for a storage that refused the last write. The
  page then shows one line under Save game / Load game (`#saveNote`: "Your
  game is not being saved in this browser. Use Save game to keep it.") and
  says it once in the status line (`kept()` in `src/page/persist.js`); a later write that
  works takes it away.
- An engine worker that breaks: the search in hand resolves null and
  `Engine.onError` is called once; the next `search()` starts a new worker
  (so "AI move" does try again). A coach engine that breaks turns the coach
  off for good, as before. A data download that stalls is given up after
  30 s and the page goes on by pip count, as with `?noweights`.

## What the board draws

`BoardView.render(state)` redraws from a plain description; every field is
listed in the comment above `render` in `src/view.js`. Added in feel pass 1:

- `rollable` (with optional `rollSide`): an ivory pill reading "Click to
  roll", with no dice in it (2026-11-25: faded dice read as the last turn's), a real button (`role="button"`, "Roll the dice", focusable after
  the board, Enter and Space) that calls the `onDice` callback. The page sets
  it whenever `canRoll()` holds.
- Dice are cubes (`die()`, `src/cube3d.js`), at rest slightly tilted (a sliver of the top and the right side shows); each face is the flat face mapped on by an SVG `matrix()`, shaded, over the cube's outline. `data-value` is the face in front.
- `rolling`: `dice` are the roll they land on, drawn as two dice whatever they show; `{ t, spins }` draws each die `t` of the way through its spin (a random axis, 1.5 to 3 turns, eased out, played backwards from the rest so it lands exactly), `true` at rest.
- `movable: [slot]`: a plain yellow ring (one circle, class `movable`; no dark
  edge, no pulse) on the top checker of each point (or the
  bar) that can move with the dice left (`Turn.movablePoints()`). Always on;
  left out while a checker is picked up, on the AI's turn, while the dice are
  in the air, and at earlier positions.
- Only "now" (`isNow` in `app.js`: a side to roll, not over, at the end of the line or at a position gone back to in play, `live`: a take-back, Try again; not one being stepped through): no previous dice, but the previous play's arrows stay (`keepsArrows`), so the player sees where the other side moved, until the next roll starts (the dice in the air end them) or the game moves on (a double); a reload or a step back to the end shows them again. After a roll "Roll for me" made (`autoRolled`) they stay until the first checker moves. (Until 2026-11-25 they lingered only 1.2 s; the owner asked for them to stay.)
  Earlier positions and a finished game keep their play's arrows and dice; at the end of the line the arrows do not come back once the next roll is made.

## Fixtures from GNU Backgammon

`test/fixtures/gnubg.json` is committed, so tests run without gnubg. To export
it again:

    node tools/gen-positions.js                 only if the position list should change
    node tools/gnubg-fixtures.js "C:\Users\frank\AppData\Local\gnubg\gnubg-cli.exe"

gnubg 1.08.003; the source used for porting is under `local/gnubg-src/gnubg/`
(`eval.c`, `bearoff.c`, `positionid.c`; `lib/neuralnet.c`, `lib/inputs.c`).
The tool drives gnubg's Python interface, appends to
`local/gnubg-export/<hash>.jsonl` (resumable) and takes about 3 minutes.
Settings that must hold, all applied and self-checked by the tool:

- money game, Jacoby off, beavers 0, automatic doubles 0, cube use on;
- evaluation noise 0, deterministic, pruning off, for chequer play and cube;
- `set eval sameasanalysis on`, with plies and move filters set on the
  *analysis* settings: otherwise `hint` ranks at 0-ply whatever is asked;
- gnubg's default move filters (`MOVEFILTER_NORMAL`), not the analysis default;
- the evaluation cache flushed before every call, and `new game` + `set board`
  + `set dice` before every hint (gnubg caches the hint for the same dice).

Tolerances in the tests follow the differences measured against the installed
gnubg (about 1e-4 at 0-ply); `docs/progress.md` Tasks 7 to 10 say why each is
what it is. Do not loosen one without reading that.

## Conventions

- **Sides** are `1` and `2`. Cube owner is `0` (centred), `1` or `2`; the cube
  stops at 64.
- **Points** are in each side's own numbering: index 0 is its 1-point, 23 its
  24-point, 24 (`BAR`) the bar, `OFF` is -1. A side's point `i` is the other
  side's point `23 - i`. This is gnubg's layout.
- **Slots** (what the board draws and clicks) are in side 1's numbering: 0-23,
  `'bar1'`, `'bar2'`, `'off1'`, `'off2'`. Convert with `slotOf` / `pointOf`.
- **Position ids** list the side not on roll first, as gnubg does.
- **Plies** are numbered as gnubg does: 0-ply is the net alone. Coach depths:
  Quick 0-ply, Normal 2-ply, Deep 2-ply with a wider filter.
- **Equities** are for the side to move, at a cube of 1. A play's `out` is the
  mover's view after the play (`out[0]` is the mover's win chance). After-game
  totals are the exception: they are in points (weighted by the cube).
- **A play is graded only from a read that has it at the top ply.** The
  engine's filters read only the likeliest plays of a roll to the full depth
  (each play carries `plies`); a 0-ply equity beside a 2-ply best can be
  several grades out either way. So `Engine.analyze(job, { keys })` takes the
  position keys of the plays made and reads them as deep as the best play
  whatever the filters say (without `keys` nothing changes; the result echoes
  them). `coach-queue.js` passes a roll's plays as keys, and reads the roll
  again (`node.reread`) when a play was made after the first read and left at
  a lower ply; `gradePlay` returns null while `needsKey(read, key)` holds.
  A read that was asked for a play and still has it shallow (out of time, or
  the second read failed) is final: the grade carries `shallow: true`.
  `grade.played.plies` and `grade.best.plies` say what each was read at.
  Anything new that compares plays of one roll (hints do) must compare plays
  of the same `plies`.
- **Luck** is always measured at 0-ply, whatever the coach depth.
- **Grades**, by equity lost: 0 best, up to 0.02 good, up to 0.05 inaccuracy,
  up to 0.10 mistake, above that blunder; a loss of 0.10 or more in win chance
  is never less than a mistake. Colours: best `#2f9e61`, good `#4f9fd6`,
  inaccuracy `#d9b43a`, mistake `#e07b2c`, blunder `#d2413a`. A pill's text
  is the grade's `ink` (`--pill-ink`): `#1d1d1d` on all but blunder, white
  on blunder, each 4.5:1 or better (`test/coach.test.js`).
- **The name** is `APP_NAME` in `src/name.js`; `index.html`, `README.md` and
  `package.json` are the only other places it appears.
- **Ported code** names its gnubg source function in a comment above the block.
- **Progress log**: append to `docs/progress.md` after each piece of work.
