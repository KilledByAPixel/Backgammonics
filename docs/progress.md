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

## Task 5: Weights (2026-10-01)

- `tools/convert-weights.js`, `src/engine/weights.js` (`unpackNets`, `gunzip`), `tools/engine-io.js` (`loadNets`), `weights/nets.bin.gz`, `THIRD_PARTY_NOTICES.txt`, `test/weights.test.js` (2 tests).
- Weights file header: `GNU Backgammon 1.01` (`WEIGHTS_VERSION` in eval.h). Per-net header line: `nIn nHid nOut <unused int> betaHidden betaOutput` (read by `NeuralNetLoad`), then one float per line: hidden weights (nHid x nIn), output weights (nOut x nHid), hidden thresholds, output thresholds.
- Net order (EvalInitialise): contact, race, crashed, pcontact, pcrashed, prace. Six nets, as briefed. Shapes (in/hidden/out): contact 250/128/5, race 214/128/5, crashed 250/128/5, pcontact 200/16/5, pcrashed 200/16/5, prace 200/8/5; all betaHidden 0.1, betaOutput 1.0. Input counts match the brief's test numbers; the pruning nets take NUM_PRUNING_INPUTS = 200.
- `weights/nets.bin.gz`: 381820 bytes (407992 raw).
- Tests: 40 pass in the full suite. AUTHORS file is absent from the source tree, so the notices take the author list from `credits.sh`.

## Task 6: Reference fixtures from gnubg (2026-10-01)

- `tools/gen-positions.js` (300 positions, seed 1, deterministic), `tools/gnubg-fixtures.js`, `test/fixtures/positions.json`, `test/fixtures/gnubg.json`, `test/fixtures.test.js` (4 tests).
- Interface: gnubg 1.08.003 (`GNU Backgammon 1.08.003-mingw 32-Bit 20240428`) Python scripting works (`gnubg-cli.exe -t -q -p worker.py`, run from the install directory), so every number is gnubg's own, with no text parsing. The tool writes a worker script and a job file under `local/gnubg-export/`, appends one JSON line per position (resumable; the file name carries a hash of worker + positions), and assembles `gnubg.json`. About 3 minutes for 300 positions. Calls: `evaluate` (cubeless), `hint(9999)` (every legal play), `cfevaluate` (cube), `classifypos`, `positionfromid`/`positionid`.
- **Position ID side order (settled).** gnubg's ID lists the side NOT on roll first, then the player on roll (`PositionID`/`oldPositionKey` write `anBoard[0]` then `anBoard[1]`; `anBoard[1]` is the player on roll). Checked by moving a checker on each half of a gnubg board and reading the ID back. `positionId` and `fromPositionId` in `src/board.js` now write/read `[opp(turn), turn]` (one line each, comment updated); no expectation in `test/board.test.js` depended on it (start position and round-trip are symmetric). `test/fixtures.test.js` asserts two gnubg-made asymmetric IDs against the layouts gnubg reports. The fixture `id` is therefore the position from the point of view of the side to move: its pieces are the second half. The brief's "id lists the side to move first" is superseded.
- **Settings applied** (the exact command list is stored in `gnubg.json` under `settings.setup`): `set matchlength 0`, `set jacoby off`, `set beavers 0`, `set automatic doubles 0`, `set cube use on`; both players human; evaluation noise 0 and deterministic on, pruning off, for chequer play and cube decisions; chequer play cubeless for `ply0`/`ply2`/`plays0`/`plays2`; the cube exports use `cfevaluate` with `cubeful 1`, noise 0, deterministic, prune 0, cube 1, centre (`cubeowner -1`) or owned by the side to move.
- **Hint gotcha.** With `eval sameasanalysis` off (the default), `hint` in this build ranks at 0-ply whatever `set evaluation chequerplay evaluation plies N` says (the labels read "0-ply" and the equities equal the 0-ply values). So the tool sets `set eval sameasanalysis on` and applies the settings to `set analysis chequerplay/cubedecision evaluation ...` and `set analysis movefilter ...`. Also gnubg caches the hint in `pmr_hint` for the same dice, so the tool starts `new game` + `set board` + `set dice` before every hint call. Checked: top 2-ply equity of 8/5 6/5 for 31 from the start equals `-evaluate(position after the move, plies 2)` = 0.15922.
- **Plies.** gnubg numbering; `ply0` is `evaluate` at plies 0, `ply2` at plies 2, outputs for the side on roll: win, win gammon, win backgammon, lose gammon, lose backgammon; `plays*` equity is `-evaluate(position after the play, plies n)` for the opponent, i.e. a play ranked at n-ply is scored by an n-ply look at the position after it. Equities rounded to 6 decimals.
- **Move filters** for the 2-ply ranking: gnubg's defaults (`defaultFilters` / `MOVEFILTER_NORMAL`, eval.c), applied to the analysis settings (the analysis default is the larger `MOVEFILTER_LARGE`, 16 extra moves within 0.32, so it was overwritten). As `show analysis` prints them: 1-ply: level 0 keep the first 0 and up to 8 more within 0.16. 2-ply: level 0 keep the first 0 and up to 8 more within 0.16; level 1 skipped (accept -1). 3-ply: level 0 as above, level 1 skipped, level 2 keep 0 + up to 2 more within 0.04. 4-ply: levels 0 to 2 as 3-ply, level 3 skipped. For a 2-ply read: score every play at 0-ply, sort, keep the moves with `rScore >= best - 0.16` (at most 8, accept count 0), then score those at 2-ply; if only one move is kept it is not re-evaluated at all (`FindnSaveBestMoves`, eval.c). Plays that were not re-evaluated stay in `plays2` with their 0-ply equity and `"ply": 0`; a `plays2` list can be entirely 0-ply (83 of 300 have the top play at 0-ply: a clear best move, or a single legal play). The list order is gnubg's (2-ply-evaluated plays first, then the 0-ply ones), so it is not strictly descending by equity (26 adjacent pairs across the file).
- **Bearoff databases.** gnubg loads `gnubg_os0.bd`/`gnubg_ts0.bd`; for bearoff positions `evaluate` at any ply, and play scoring, read those databases (class `bearoff`), not the nets. Fixture values for the 45 bearoff positions are therefore database values; Task 7/9 must decide how to match them (or compare those only loosely). Running gnubg with `-b` would classify them as race and use the race net.
- **Classes** (`classifypos`, eval.c `ClassifyPosition`): 0 over (never accepted), 4/5/6/7 (BEAROFF2, BEAROFF_TS, BEAROFF1, BEAROFF_OS) -> `bearoff`, 8 -> `race`, 9 -> `crashed`, 10 -> `contact`; hypergammon classes would stop the export. The class field is gnubg's own. Result: 180 contact, 20 crashed, 55 race, 45 bearoff.
- **Cube fields.** `nd` no double, `dt` double/take (gnubg's figure, already doubled), `dp` double/pass (always 1), from `cfevaluate` for the side on roll, cube 1: `centre` (cube centred) and `owned` (cube owned by the side on roll). `cube0` is at 0-ply, `cube2` at 2-ply; `cube2` carries both `centre` and `owned` (the brief's schema showed only centre). Cube decisions are cubeful by nature.
- Rolls with no legal play (7 positions): gnubg's hint lists nothing; the tool writes `[{ "play": "no play", "equity": -evaluate(position handed to the opponent, same ply) }]`.
- Positions: first six plays 40, checker on the bar for the side on roll 40, race 55, bearoff 45, crashed 20, other contact 100; sampled from random-ish games (half the moves prefer a hit or a made point), deduplicated by ID, dice seeded. The legal-play count of every position matches ours for both ply lists (checked by the tool and the third test).
- Tests: 44 pass in the full suite.

## Task 7: Evaluation at 0-ply (2026-10-01)

- `src/engine/net.js` (`forward`, gnubg's table sigmoid), `src/engine/inputs.js` (`contactInputs`, `crashedInputs`, `raceInputs`), `src/engine/classify.js` (`CLASS`, `classify`, `className`), `src/engine/eval.js` (`Evaluator`, `equity`, `invert`, `sanityCheck`), `test/eval.test.js` (5 tests, verbatim from the brief).
- **Where the source is.** `CalculateHalfInputs`, `CalculateRaceInputs`, `CalculateContactInputs`, `CalculateCrashedInputs`, `menOffAll`, `menOffNonCrashed`, `SanityCheck`, `ClassifyPosition`, `EvalOver`, `EvalRace`, `EvalRaceBG` are in `eval.c`; `baseInputs` in `lib/inputs.c`; the net in `lib/neuralnet.c` (scalar) and `lib/neuralnetsse.c` (SIMD); the sigmoid in `lib/sigmoid.h`; `isBearoff` in `bearoff.c`.
- **Which array is on roll.** In gnubg's `anBoard[2][25]`, `anBoard[1]` is the player on roll and `anBoard[0]` the other side (`EvalRaceBG` says so, `EvalOver` reads it so). **Evaluation is from the view of the player on roll**; callers that have just made a move swap sides and invert (`InvertEvaluation`). Here `me` = `anBoard[1]`, `them` = `anBoard[0]`.
- **Hidden weights** are stored input by input (nHid weights per input), as `Evaluate` walks them. betaHidden 0.1, betaOutput 1.
- **Odd things kept as the source has them:** the contact net's first men-off inputs are the other side's (the source's own comment: sides switched in training), the crashed net's are not; the backbone input never advances its reference point; the race inputs list the side not on roll first.
- **Classes.** With the databases gnubg 1.08 ships (`gnubg_ts0.bd` 6 checkers on 6 points, `gnubg_os0.bd` 15 on 6 points) "bearoff" is: no contact and both sides wholly in their home boards. All 300 fixtures class as gnubg classes them. gnubg applies `SanityCheck` to race, crashed and contact only; bearoff and over are not checked.
- **The finished-game test** was re-derived from `EvalOver` and the rules: the mover has all 15 on its 4-point, none in the winner's home or on the bar, so `[0, 0, 0, 1, 0]`; the brief's expectation stands.
- **Worst 0-ply difference from gnubg per class** (exact division in the sigmoid, as shipped): contact 6.07e-5 (180 positions, median 2.2e-5), crashed 7.96e-5 (20, median 3.5e-5), race 4.24e-3 (55; 12 over 1e-4), bearoff 2.99e-2 (45, race net against database values; Task 8).
- **The 1e-4 test is RED on 12 race positions**, for two reasons, neither a porting error:
  1. *gnubg's own arithmetic.* The installed gnubg is an AVX build compiled with `-ffast-math` (`show version`: "AVX supported"; `configure.ac` adds `-ffast-math`), so its hidden-layer sigmoid ends in `_mm256_rcp_ps`, the CPU's 12-bit approximate reciprocal (relative error up to 3.7e-4), not a division. Measured this CPU's (i7-3770) `rcpss` over every mantissa (`local/t7-rcp.py`: 2048 distinct values, set by the top 11 mantissa bits) and re-ran the net as `neuralnetsse.c` does (`local/t7-avx.mjs`): contact median 4.4e-7, worst 1.6e-5; crashed worst 4.9e-7. So the port reproduces gnubg to about 1e-6 once the reciprocal is imitated, and the 2e-5 to 8e-5 seen with exact division is gnubg's approximation, which differs between Intel and AMD. Four race positions land just over 1e-4 from this alone (1.06e-4, 1.06e-4, 1.23e-4, 1.80e-4). The shipped net divides exactly.
  2. *The one-sided bearoff database.* Eight race positions differ because gnubg reads `gnubg_os0.bd` inside race evaluation: `SanityCheck` uses `MaxTurns` (the longest bearoff with non-zero probability in the database) for certain wins and gammons when a side is wholly home (3 positions; two checked by hand), and `EvalRaceBG`/`raceBGprob` work out backgammon chances from the database and the tables in `bearoffgammon.c` (6 positions, up to 4.2e-3). `sanityCheck` takes a `maxTurns` function for the first (falls back to gnubg's no-database bound); `evalRaceBG` ports only the part that needs no table. Task 8's plan does not mention either.
  A further 24 race positions, under the tolerance, differ by 5.02e-5 (the saturated sigmoid, 1/19931) in an output gnubg sets to exactly 0 or 1, most likely for the same reason.
- Speed: about 37 µs per contact evaluation in node on this machine.
- Tests: 52 of 53 pass in the full suite; the failing one is the 1e-4 test above, left at the brief's tolerance.

### Task 7, fix round 1: controller rulings (2026-10-01)

- **Ruling (a), gnubg's arithmetic.** The engine keeps exact division; the reciprocal imitation is not shipped. In `test/eval.test.js` contact and crashed stay at 1e-4; race positions that do not depend on the bearoff database are held to 2.5e-4 (gnubg's AVX fast-math build carries about 1e-4 of CPU-specific noise in its own outputs).
- **Ruling (b), bearoff database inside race evaluation.** `MaxTurns` in `SanityCheck` and the `EvalRaceBG`/`raceBGprob` tables move to Task 8; the `maxTurns` seam in `sanityCheck` stays. The test picks the affected race positions by a predicate (gnubg reports a win of exactly 0 or 1 or a gammon of exactly 1, which only `SanityCheck` produces, or a backgammon is still possible: a side with all 15 on the board and a checker in the other's home board) and holds them to 5e-3 for now. **Task 8 tightens this to 2.5e-4.** 42 of the 55 race fixtures fall in that group, 13 in the 2.5e-4 group; none is skipped.
- Worst difference as the test prints it: contact 6.07e-5, crashed 7.96e-5, race 1.06e-4, race (bearoff database) 4.24e-3.
- Tests: 53 of 53 pass in the full suite.

### Task 6 fix round 1: evaluation settings confirmed (2026-10-01)

- The worker now runs a self-check before the export and stops loudly if it fails: on position `PK5BwDC6zwkCAg` at 2-ply, for `evaluate` and for `cfevaluate`, `prune` on must differ from `prune` off (differences 5.1e-4 and 1.6e-3), noise 0.3 must differ from noise 0 (and two noisy calls from each other), and two noise-0 calls must agree exactly. All hold: the Python interface honours `prune`, `noise` and `deterministic` in the evaluation-context dict on both calls, so no global setting needs to stand in for them. The result is stored in `gnubg.json` under `settings.selfcheck` and asserted in `test/fixtures.test.js`.
- Finding: gnubg's evaluation cache makes 2-ply cubeful results depend on what was evaluated earlier (a repeated `cfevaluate` was seen to differ by about 5e-5, and the earlier export differed from a cold one). The worker now flushes the cache (`set cache 0`, `set cache 1048576`) before every `evaluate`, `cfevaluate` and `hint` call, so each number is a cold-cache value.
- Re-export result against the previous file: ids, classes, play lists, plays order and `ply` marks identical; `ply0`, `ply2`, `cube0`, `plays0`, `plays2` unchanged (max difference 0). Only `cube2` changed: `nd` in 178 cases by at most 0.00386, `dt` in 151 cases by at most 0.00415 (`dp` unchanged).

### Task 7, fix round 2: race tolerance tightened (2026-10-01)

- Review finding: the 5e-3 group covered 42 race fixtures though only 6 exceed 2.5e-4. Now every race position is held to 2.5e-4; a position may go up to 5e-3 only if it is over 2.5e-4 AND matches the bearoff-database predicate, and the test asserts there are at most 6 of them (70ZBQwAfAAAAAA, dwAAgK81DAIEAA, BQAAePuIABIAAA, AwAA+NqGIAQAAA, bx8RQAIdAAAAAA, fwAAAO9hAYQDAA). **Task 8 drops the count to 0.**
- The test prints: contact 6.07e-5, crashed 7.96e-5, race 2.11e-4, race (needs the bearoff database) 4.24e-3; race exceptions: 6.
- `sanityCheck`'s `maxTurns` seam now says it must be a pure table lookup that never calls back into `sanityCheck` or `evaluate` (shared scratch buffers).
- Tests: 55 of 55 pass in the full suite.
