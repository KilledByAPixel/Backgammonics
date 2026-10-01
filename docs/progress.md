# Progress log

## Task 1: Scaffold from Reversiology (2026-10-01)

- Copied Reversiology `upstream/main` (50e294c, unchanged) into the repo; kept `docs/` and the four-line `.gitignore`.
- Removed engine, weights, puzzles, openings, wasm/Edax tools and the Reversi-specific tests. Reversi originals (board, game, coach, levels, explain, wording, concepts, view, access, app, engine-worker, engine-client, index.html, style.css) are in `local/reversi-ref/`.
- Kept in `src/`: `announce.js`, `graph.js`, `sound.js`, `zzfx.js`; new `src/name.js` (`APP_NAME`), stub `src/app.js`, one-line stub `src/engine-worker.js`.
- `tools/build.js` and `test/build.test.js` adapted: no weights/wasm/social.jpg, `app-version` meta, `backgammon.zip`, `backgammon-build-` temp prefix.
- `index.html` reduced to the Backgammon shell (no Puzzles button, opening div, handicap, Learn contents, share image, canonical URL).
- Tests: 5 pass (`npm test`).
- Deviations: `/c/dev/claude/go_dojo/serve.js` does not exist, so `serve.js` is a new dependency-free ESM server (port from argv, default 8135). `src/engine-client.js` moved to `local/reversi-ref/` (it references weights/wasm; Task 11 restores it), so the "engine worker" stamp assertion in `test/build.test.js` was removed too; Task 11 re-adds it. Launch entry `gammon` added to `C:\dev\claude\.claude\launch.json`. README rewritten for the working name.

## Task 2: Dice and the position (2026-10-01)

- `src/dice.js` (ROLLS, seeded `rng`, `rollDice`, `openingRoll`) and the first part of `src/board.js` (`Position`, `outcome`, `positionId`/`fromPositionId`) as briefed.
- Tests: 13 pass in the full suite (dice 4, board 4, build 5). Start-position ID `4HPwATDgc/ABMA` matches.
- Which side an ID lists first is still unsettled until Task 6's gnubg check.

## Task 3: Legal plays (2026-10-01)

- `sequences`, `legalPlays`, `applySteps` added to `src/board.js`, code and tests as briefed (`test/plays.test.js`, 11 tests).
- Tests: 28 pass in the full suite (the plays file re-runs the board tests it imports `setup` from). No expectation needed changing; no ordering sorts were needed.

## Task 4: Partial plays and notation (2026-10-01)

- `stepsFrom`, `destinations`, `formatPlay`, `parsePlay` added to `src/board.js`, code and tests as briefed (`test/notation.test.js`, 6 tests).
- Tests: 38 pass in the full suite (board tests re-run under the plays and notation files via the `setup` import). No expectation needed changing.
