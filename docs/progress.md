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

## Task 8: Bearoff table (2026-10-01)

- `tools/gen-bearoff.js` (generator), `src/engine/bearoff.js` (`bearoffIndex`, `positionF`, `Bearoff`, `bearoffOutputs`), `src/engine/bearoffgammon.js` (gnubg's race-backgammon tables and `getRaceBGprobs`), `weights/bearoff.bin.gz`, `loadBearoff` in `tools/engine-io.js`, `test/bearoff.test.js`.
- **What gnubg computes** (`makebearoff.c: BearOff`, `generate_os`). Its `gnubg_os0.bd` (header `gnubg-OS-06-15-1-1-0`: 6 points, 15 checkers, with gammon distributions, compressed) holds per position two 32-entry u16 distributions: rolls to bear everything off, and rolls to bear the first checker off (the "gammon distribution"; all in entry 0 once a checker is off). For each of the 21 rolls it takes the play with the lowest mean rolls of the *stored 16-bit* distribution (first play in move-generator order on a tie), and separately the play with the lowest mean rolls to the first checker; sums are rounded `(sum + 18) / 36` and the largest entry absorbs the rounding so each distribution adds to 65535. The generator does the same, and `legalPlays` lists plays in gnubg's order.
- **The table is gnubg's, bit for bit.** A throwaway script decoded the installed `gnubg_os0.bd` and compared all 54,264 positions x 64 entries with ours: 0 differences. (gnubg's file is not read by the tool or shipped.)
- **File format, extended from the brief:** `u32 'BGOF'`, `u32 54264`, 54,264 x 32 u16 (all off in n rolls), then a second block of the same shape (first checker off in n rolls). 6,945,800 bytes raw; **`weights/bearoff.bin.gz` is 845,957 bytes**. Generation takes about 45 s.
- **Evaluation.** Bearoff-class positions return from `Evaluator.evaluate` straight after `bearoffOutputs` (port of `BearoffEvalOneSided` for a database with gammon distributions), before `evalRaceBG` and `sanityCheck`, as in gnubg. `sanityCheck` gets `MaxTurns` as a lookup into a per-position byte array built when the table loads. `EvalRaceBG`/`raceBGprob` are ported in full: up to six checkers left in the winner's home board use the `bearoffgammon.c` tables (`ya1..ya31`, 31 groups, ported as data; the 7,000 lines of `getBearoffGammonProbs` tables are not needed, gnubg only reads them when its database has no gammon distributions), more than six use the bearoff table on gnubg's `dummy` board. Without a table the evaluator behaves as before Task 8.
- **Which database gnubg used** is decided from the position with `ClassifyPosition`'s rule: both sides with at most 6 checkers left (all home) is `CLASS_BEAROFF2`, read from the exact two-sided `gnubg_ts0.bd`, which sets the win only and zeroes the other four outputs; everything else is `CLASS_BEAROFF1`, the one-sided database.
- **Worst differences on the fixtures:** bearoff from the one-sided database 3.93e-7 (42 positions, limit 1e-3; the fixtures are rounded to 6 decimals); bearoff where gnubg used the two-sided database 1.32e-5 on the win (3 positions, limit 0.02), other outputs exactly 0 on both sides. Race: 1.80e-4 worst, **0 exceptions** (was 6), every race fixture within 2.5e-4; DwAA4HsKCyAAAA's lose-backgammon went from 2.11e-4 to 0.
- **Wider check** (throwaway `local/t8-extra.mjs`, 1,600 generated positions through gnubg 0-ply, unrounded): one-sided bearoff worst 6.0e-8 (340 positions); two-sided bearoff worst 7.6e-3 on the win (360 positions), all other outputs 0 on both sides; races with a backgammon possible worst 1.2e-7 (600 positions: 364 through the tables, 236 with more than six checkers back; 458 with a non-zero backgammon chance); in 899 races, the 3,713 outputs gnubg sets to exactly 0 or 1 agree to 6e-8 (without the table: off by up to 1.0). One of the 899 has a plain net output 4.5e-4 from gnubg's (win 0.09972 vs 0.10017, nothing the bearoff table touches). Most likely gnubg's approximate-reciprocal arithmetic (Task 7), not checked for this position; if so that noise can exceed the 2.5e-4 bound the fixtures fit under.
- Tests: 64 of 64 pass in the full suite.

## Task 9: Look-ahead and ranked plays (2026-10-01)

- `src/engine/search.js` (`evalPly`, `FILTERS`, `MoveList`, `trimCache`), `src/engine/engine.js` (`Engine`: `analyze`, `run`), `test/search.test.js` (10 tests).
- **What gnubg does, as ported** (all `eval.c`):
  - `EvaluatePositionFull`: at n > 0 plies, for each of the 21 rolls (weight 1 for doubles, 2 otherwise) the side to move makes its best play, the position is read at n − 1 plies from the other side, the sum is divided by 36 in floats and flopped back. With pruning off the play comes from `FindBestMovePlied(..., 0, ...)` = `FindnSaveBestMoves` at 0-ply = `ScoreMoves`/`ScoreMove`: **the highest 0-ply cubeless money equity** (`UtilityME`) of the position after the play; it does not depend on the depth being read. No legal play: the same position, the other side to roll.
  - A position is a leaf whatever the depth when `pc <= CLASS_PERFECT`: the game is over, or it is in the two-sided bearoff database (both sides home, six checkers each at most). **The one-sided bearoff database is not a shortcut**: those positions are looked ahead from like any other (the Task 6 note "evaluate at any ply reads the databases" holds only for the two-sided one). We have no two-sided table, so at any depth those positions return our 0-ply one-sided approximation, as at 0-ply.
  - `FindnSaveBestMoves`: for an n-ply ranking take filter row n − 1 (`MOVEFILTER_NORMAL`); for each lower ply with `Accept >= 0`, score the plays still in the running at that ply, sort (`CompareMoves`), keep `Accept` and up to `Extra` more that are not below `best − Threshold` (float arithmetic); stop if one is left; then score the survivors at n. For 2-ply that is: all at 0-ply, up to 8 within 0.16, those at 2-ply. `wide` doubles Accept and Extra.
  - The finished list is sorted as `RefreshMoveList` does (`hint` and the computer's own move both call it): `CompareMovesGeneral`: read deeper first (`cmp_evalsetup`), a play that wins at once first, then equity as floats, and between equal equities the play that bears more off, then the lower back checker. Before this was ported 11 of 300 best plays differed from gnubg's, all between plays of equal equity (e.g. `4/1 4/off` for `4/off 3/off` in a lost bearoff).
- **Roll with no play.** `legalPlays` returns one play with no steps; the engine reads the position handed over at the full depth (the fixtures do the same). A single forced play stays at 0-ply, as gnubg leaves it.
- **Results, whole fixture set (300 positions; `SEARCH_FULL=1 node --test test/search.test.js`, about 5 minutes):**
  - 0-ply: every play of every position (5,683 plays); our best play is gnubg's in 299 (the other: two race plays equal to six decimals). Worst equity difference: contact 2.46e-3, crashed 5.34e-4, race 3.33e-4, bearoff 1.98e-5.
  - 2-ply outputs: worst 3.9e-4 contact, 1.9e-5 race, 1.3e-5 bearoff; crashed 3.43e-3 on one position (below), otherwise under 2e-3.
  - 2-ply plays: **the plays our filter reads at 2-ply are exactly gnubg's in 300/300**; 1,054 play equities compared, worst 1.75e-3; **best play agrees in 299/300**, the other within 4e-6 (0.005 allowed).
- **Why 0-ply play equities are not within the brief's 2e-4.** Checked by sending the 40 worst positions through gnubg again (`local/t9-gnu0.mjs`): the fixture numbers are right and so is the play matching. Two causes, both gnubg's arithmetic (Task 7), neither the search:
  1. About 1e-4 of noise per output; an equity adds five outputs, the win twice. 103 of 5,683 plays are over 2e-4; all but 10 are under 5.4e-4.
  2. **gnubg's sigmoid table is discontinuous at every tenth** (`lib/sigmoid.h`: the line on one side of k/10 ends at 11·e^(k/10), the next starts at 10·e^((k+1)/10), 0.47 % apart), so an output whose argument is within the noise of a tenth can land on the other side in gnubg: up to 1.2e-3 in that one output, the other four agreeing to 1e-5. Ten contact plays (worst 2.46e-3: the win, counted twice); in every one, our value and gnubg's straddle a break of the table.
  The test holds contact to 5e-4, crashed to 6e-4, race to 5e-4, bearoff to 2e-4, lets contact plays over that go to 3e-3 and asserts there are at most 10 of them.
- **The one 2-ply miss (`vwcQoAr7ATQcAQ`, crashed, 3.43e-3 in the gammon output; equity 0.4311 against 0.4401).** For the roll 4-3 the two best replies are 2.1e-5 apart at 0-ply (`16/12 11/8` 0.152531, `12/8 11/8` 0.152510) and lead to different gammon chances; gnubg took the second. Forcing that reply (`local/t9-tie.mjs`) gives gnubg's five outputs to 5e-6. A second position (`cg54FDBuDPIgCQ`, 3.9e-4) is the same story (replies 9e-5 apart; forced: 3.5e-6). So where two replies are within gnubg's own noise the choice between them cannot be reproduced; the test names that fixture and holds it to 5e-3 (it is outside the suite's sample).
- **`parsePlay` takes no notice of hits** (found here, not changed: `src/board.js` is outside this task): it matches a play by the checkers' net movement, so gnubg's `13/12*/9` can come back as the 13/10/9 that hits nothing, a different position. `test/search.test.js` therefore matches gnubg's plays by net movement and the points hit, and asserts exactly one of ours fits.
- **Lean move generator** (`MoveList`, a port of `GenerateMoves`/`GenerateMovesSub`/`SaveMoves`/`LegalMove` over two byte boards, apply and undo in place, no objects): the same set of positions as `legalPlays` for every fixture position and all 21 rolls (tested).
- **Cache**: one per evaluator, position and plies (0 included) as a 13-character string to a slot in a float pool; forgotten at the start of an `analyze` once over 200,000 entries, and never more than 300,000. About one in ten 0-ply evaluations of a 2-ply ranking is a repeat; in a single ranking the saving and the bookkeeping roughly cancel, across calls it is a gain.
- **Speed** (node 22, this machine): a 2-ply ranking of the opening 4-3 (17 plays, 8 read at 2-ply) takes about 2.2 s; fixture 0 (contact, 25 plays, 5 read at 2-ply, about 75,000 evaluations) about 2.8 s. About 35 µs per evaluation; the profile is 68 % `forward`, 23 % the net's inputs, 3 % the search itself. gnubg's own speed-ups not ported: the pruning nets (off in the fixtures) and incremental evaluation of the hidden layer between plays of one roll (`NNSTATE_INCREMENTAL`), which belongs in `net.js`.
- Deviations from the brief: the 0-ply tolerances above; the "2-ply best play" test replaced as the controller ruled (play equities to 2e-3 for plays both read at 2-ply, the same set read at 2-ply, first play gnubg's or within 0.005); `FILTERS` is gnubg's whole 4 x 4 table (rows for 1- to 4-ply), not only the first two rows; the suite takes about 90 s, 75 of them the brief's one-in-three sample of 2-ply rankings.
- Tests: 79 of 79 pass in the full suite.

## Task 4b: parsePlay matches hits, and is strict about junk
- `parsePlay` now matches a legal play by net movement and by the set of points marked `*` (intermediate ones included: `13/12*/9`). With no `*`: the hit-free play of that movement if any, else the only candidate, else null (ambiguous). `formatPlay` unchanged; every legal play round-trips (property test over 200 seeded positions, plus a hand-built hit/no-hit position).
- Stricter reading: only a lone `no`/`none`/`pass`/`-` or `no play` mean no play (so `nonsense`, `passed`, empty text are null); point 0 and a `(0)` multiplicity are rejected; `bar` only as a start.
- Tests: 84 of 84 pass in the full suite (notation.test.js gains 5). `test/search.test.js` left alone; its own matcher could now be `parsePlay`.

## Task 10: The cube (2026-10-01)

- `src/engine/cube.js` (`efficiency`, `cubefulMoney`, `cubeDecision`, `cubeVerdict`, `withDouble`), `src/engine/bearoff2.js` (`TwoSidedBearoff`, `twoSided`), cubeful look-ahead in `src/engine/search.js` (`evalCubeful`, `rollEquity`), `Engine.analyze` with `opts.cubeful` and the full pre-roll result, `test/cube.test.js` (10 tests).
- **What gnubg does, as ported** (all `eval.c`, money play, Jacoby and beavers off):
  - `Cl2CfMoney`/`MoneyLive`/`Utility`: Janowski's formula in float arithmetic. `EvalEfficiency` takes the depth of the read: contact and crashed 0.76 at 0- and 1-ply, **0.68 only from 2-ply up**; race `pips x 0.0025 + 0.6` clamped to [0.6, 0.8] (2-ply up: `x 0.00125 + 0.55`, [0.6, 0.7]), pips of the side to move; one-sided bearoff 0.6. The brief's "0.68 for contact" is the 2-ply figure; with it the 0-ply fixtures are out by up to 0.07.
  - `FindBestCubeDecision`: double when `dt >= nd` and `dp >= nd`: take if `dp > dt`, else pass (a tie is a pass, so `take` is `dt < dp`). Otherwise no double, "too good" when `nd > dp` or `dt > dp`, **and only if a gammon can be won** (`out[1] > 0`); without one gnubg says double/pass (or no double when `dp > dt`). No double either when the win chance is 0.
  - `GeneralCubeDecisionE`: no double = cubeful equity with the cube where it is, double/take = twice the equity with the cube the other side's.
  - **Two-sided bearoff.** With six checkers a side or fewer, both home, gnubg does not use the formula: it reads exact cubeful equities from `gnubg_ts0.bd` (`EvaluatePerfectCubeful`). Two fixtures are such (PwAAgB8AAAAAAA, DwAA4AcAAAAAAA); the formula misses them by 0.04 to 0.13. `bearoff2.js` ports `makebearoff.c: BearOff2`/`CubeEquity` (the same 16-bit steps) and works the equities out on demand, keeping them (6.8 MB table per engine, allocated on first use). Those two fixtures now match to 5e-7. Cost: the slowest case from cold (six checkers on each six point) is 2.8 s once; positions reached later in the same game are already there.
  - **n-ply is gnubg's own recursion, not the formula at the root** (deviation from clarification 2, see below). `EvaluatePositionCubeful3/4`: each side's play is the one 0-ply likes best *cubefully* with the cube where it really is (`FindBestMovePlied` at 0-ply, efficiency for 0-ply), the leaves get the formula (efficiency for the depth of the whole read), and on the way up each side takes the best of no double / double-take / double-pass where it has access (`GetECF3`). gnubg carries a doubling list of cube positions down the tree; in money play a normalised equity depends only on who has the cube, so three numbers per node (centre, mine, theirs) say the same.
  - `ScoreMove` with a cubeful context: a play's equity is minus the other side's cubeful equity after it has done the right thing with the cube, if it has access (so not plain `-cubefulMoney`), read by the same recursion; the efficiency goes by the depth the ranking is read to, also for the 0-ply pass of the filter.
- **Why the recursion.** The formula applied to 2-ply cubeless outputs (measured on the fixtures' own `ply2` outputs) gets 257 of 259 clear centred verdicts with the 0.68 set and 254 with the 0.76 set; two of the misses (HRQ8QirgbcqBQA, DucJIiHW5OAgJA: gaps 0.034 and 0.045) are in the brief's one-in-four sample, so the brief's test fails with it. Mean |dt| difference 0.0095 to 0.025. The recursion gives gnubg's figures.
- **Results, whole fixture set (300 positions, centred and owned):**
  - 0-ply: nd and dt within 1e-3 everywhere; worst contact 4.8e-4, race 5.0e-4, crashed 5.4e-4, bearoff 5.5e-7 (with the fixtures' own outputs fed to the formula: 5e-6, so the rest is the Task 7 arithmetic noise, counted twice in dt). Verdicts 600/600.
  - 2-ply: **verdicts 600/600** (521 of them clear by the 0.03 rule); nd and dt worst 3.6e-3 (crashed fwcBIRjPOwBACw), 5 of 600 over 1e-3. The suite's one-in-four sample: 75/75, worst 3.3e-4.
  - Cubeful plays against gnubg's `hint` (throwaway `local/t10-gnu.mjs`, 24 positions, centred cube, 901 plays): 0-ply worst 8.6e-4, 2-ply worst 8.7e-4, best play the same in 24/24, the same plays read at 2-ply.
- **Pre-roll result**: `{ kind, turn, plies, out, cubeless, equity, rolls, spread, cube, done }`. `rolls`: 21 entries, the best play's equity at 0-ply (cubeful with `opts.cubeful`), `spread` their weighted standard deviation. With `opts.cubeful`, `out` is the cubeful read's (plays chosen with the cube in mind, as gnubg reports them; in a two-sided bearoff the exact win chance and no gammons) and `equity` is `cube.nd`. `cube.mayDouble` false: `double` is `'no'` and `best` is `nd`.
- **Cube at 64** is dead (clarification 4): every cubeful equity is then the cubeless one, for the pre-roll and for plays. Below 64 the look-ahead does not know about the cap (gnubg has none).
- Test changes against the brief: the five tests are verbatim; the 2-ply test also holds nd and dt to 5e-3; five tests added (efficiency, no access / dead cube, no cube without `opts.cubeful`, cubeful plays, 1-ply equity = average of the rolls). The three "verdicts at the edges" expectations were re-derived by hand from `FindBestCubeDecision` and stand.
- `cube.test.js` imports `job` from `search.test.js` as the brief has it, which runs the search tests a second time: the suite went from about 90 s to about 230 s and counts them twice (109 reported, 94 distinct). Defining `job` in a shared helper would undo that.
- Not done: the cubeless evaluator still reads two-sided bearoffs from the one-sided table (Task 8's 7.6e-3 on the win); `TwoSidedBearoff` has the exact cubeless equity too.
- Tests: 109 of 109 pass in the full suite.

## Task 11: Workers, fallback, bench (2026-10-01)

- `src/engine-worker.js` and `src/engine-client.js` (restored from Reversiology and adapted), `src/engine/fallback.js` (`PipEngine`), `tools/bench.js`, `bench.html` (repo root, served by the dev server, not published), `test/helpers.js`, `test/fallback.test.js` (5 tests), `test/worker.test.js` (5 tests). Steps 1 to 6 of the brief; the browser gate (Step 7) is the controller's and its numbers are not here yet.
- **Protocol.** Page to worker: `{ type: 'data', nets, bearoff, error }` once (the two gzipped files as ArrayBuffers, a copy transferred to each worker), `{ type: 'search', id, job: { pts1, pts2, turn, cube, dice }, opts, reportMs }`, `{ type: 'stop' }`. Worker to page: `progress` and `done` with `{ id, results }` as the engine returns them, and `warning` with `{ message }`. A search that arrives before the data waits for it.
- **A search that never yields** (0-ply, the position before the roll, every fallback answer) goes straight to `done`; progress is only sent for a yielded value.
- **Fallback.** Either file missing, cut short or not what it should be: the worker posts one `warning` and answers every job with `PipEngine`, results marked `fallback: true` with the engine's shapes (plays: `steps, text, key, out, equity, cubeless, plies: 0`; before the roll: `out, cubeless, equity, rolls, spread, cube, done`). Plays are ranked by the brief's count; a play that bears the last checker off is put first whatever the count says (a hit could otherwise outrank winning). The cube verdict is gnubg's formula (`cubeDecision`, 0-ply efficiency) on the pip-count win chance. It is all or nothing: a damaged bearoff table alone also means pip count, though the nets could play without it.
- **Download size:** `nets.bin.gz` 381,820 + `bearoff.bin.gz` 845,957 = **1,227,777 bytes** (limit 5 MB).
- **Build:** the two data files are copied and stamped; `app.js` now imports `engine-client.js` (and sets `window.gammon = { Engine, EnginePool }`) so the worker and the data are addressed from the page script. `bench.html` is not copied (tested).
- **Node bench** (`node tools/bench.js`, node 22.13.1, this machine, 30 fixture positions: the first 16 contact, 6 crashed, 8 race with more than one legal play; one engine per row, so the cache carries from job to job as in a game). Times in ms:

```
decision                             median     worst     total
rank plays, 0-ply                    0.99      4.32      39.9
rank plays, 0-ply, cubeful           1.16      8.93      50.4
rank plays, 1-ply                    13.2       225      1116
rank plays, 1-ply, cubeful           14.2       164      1006
rank plays, 2-ply                     619      2925     25778
rank plays, 2-ply, cubeful            584      2900     22714
before the roll, 2-ply, cubeful       132       525      4810
before the roll, 2-ply, cubeless      127       561      4919

0-ply evaluation: 33,466 per second (29.9 us each, over 50,216 positions of the 2-ply rankings; 0.0% of them need no net)
a 2-ply ranking: 26,781 evaluations on average, 859 ms
where the time of the 2-ply rankings goes (evaluations counted; the parts of one timed apart, the forward pass by subtraction):
  the net's inputs       17%   5.6 us an evaluation (with classing the position)
  the forward pass       75%   24.1 us
  the sanity check        1%   0.2 us
  the search              7%   (move generation, the cache, sorting)
```

  The machine was shared while this ran and the figures move a lot between runs: three runs gave a 2-ply median of 1226, 736 and 619 ms (worst 4502, 3551, 2925), cubeful 2020, 591 and 584 (worst 18271, 2976, 2900), and 21,900 to 36,200 evaluations a second. The "search" share is what is left after the evaluations, so it takes the noise (7 % to 24 %). The forward pass is the bulk in every run.
- **`bench.html`** exposes `window.bench.run({ plies = 2, jobs = 30, workers = 3, cubeful = false })` and writes the result into `<pre id="out">`: `medianMs, worstMs, perJobMs, wallMs` (one worker), `pool: { workers, wallMs, medianMs, worstMs, perJobMs }`, `preroll: { ... }` (cubeful, at `plies`), `coldMs` (creating a worker to its first answer, the download included on the page's first run), `bearoff2ColdMs` and `bearoff2WarmMs` (six checkers on each six point, with the cube), `zeroPly` (the same rolls at 0-ply: the cost of the round trip), `fallback`, `warnings`. No `evalsPerSec`: through a worker the 0-ply figure measures messages, not evaluations; the node bench has it. Run in node with `worker_threads` standing in for Web Workers (a throwaway harness, with the real client and worker modules): it completes, and `bearoff2ColdMs` was 2.6 s.
- **Not interruptible within a step:** `stop` takes effect between the generator's steps. One step is one play read at one depth (a few hundred ms at 2-ply), but a position before the roll is a single step however deep (up to about 0.5 s cubeful at 2-ply here) and so is the first two-sided bearoff solve (2.6 s). The page's promise resolves `null` at once on cancel; the worker is busy until the step ends.
- **Test helpers.** `setup`, `FIX` and `job` moved to `test/helpers.js`; no test file imports another. Distinct tests before 71 (the runner reported 109, because imported files ran again; the "94 distinct" in the Task 10 note was a miscount), after 81 (the same 71 by name plus 10 new). Suite: 160 s before on this machine today (233 s when the controller measured), 78 s after. `test/search.test.js` finds gnubg's plays with `parsePlay` and still asserts exactly one of ours matches; its figures are unchanged.
- Tests: 81 of 81 pass in the full suite.

## Task 11 gate (measured by the controller in the preview browser)
- Download: weights/nets.bin.gz + weights/bearoff.bin.gz = 1,227,777 bytes (limit 5 MB): pass.
- 2-ply ranking of a roll, 30 fixture jobs, one worker: median 627 ms, worst 3282 ms (limit: median 1.5 s): pass. Pool of three: median 847 ms per job, 12.6 s wall for 30 jobs against 28.5 s on one worker.
- Pre-roll cubeful read at 2-ply: median 154 ms, worst 626 ms. Worker cold start 188 ms. First two-sided bearoff solve 2.0 s, then 2 ms. 0-ply ranking median 1.8 ms.
- No speed fallback applied; plain JavaScript stays. Coach depths: Quick 0-ply, Normal 2-ply, Deep 2-ply wide.

## Tasks 12 and 13: game record, session score, saving and loading
- `src/game.js`: `GameNode`/`Game` tree of decisions (roll, play, double, take, pass, resign) with take-back helper `decisionBefore`, `result()` (gammon/backgammon, cube, pass, resign), and `toText()`/`Game.fromText()` (format version 1: header, one decision per line, variations as `(` ... `)` blocks, closing bracket on its own line). `src/session.js`: running score under `backgammon.score.v1`.
- Tests: 103 of 103 pass in the full suite (22 new: 12 game, 3 session, 7 game text).
- Deviations from the brief's tests: (1) "take-back keeps the dice" needed a `g.undo()` before replaying the same play (play() is only valid at the roll); (2) in "a roll that can't be played" `decisionBefore(…, 2)` is the earlier cube decision (cube on and centred, side 2 to roll), not null; the null case is asserted with the cube off. Both derived from the rules, see the task report.
- Both tasks' code landed in game.js before the split into two commits, so the first commit already contains the text code.

## Task 14: levels
- `src/levels.js`: nine levels (same nets, held back by plies, softmax `temp`, beginner `miss`), `levelSearch`, `beginnerPlay` (hitter or runner by coin flip, legalPlays only), `pickLevelPlay`, `levelDoubles`/`levelTakes` (Gaussian noise via Box-Muller, `cubeBias` makes a level double late and take too much), `nextLevel(level, outcome)` kept in Reversiology's shape (`{ level, step }`). Pebble and Seedling have `doubles: false`; their cubeNoise 0.4 / cubeBias 0.3 are for answering doubles only.
- `tools/levels.js`: `node tools/levels.js <a> <b> [games] [seed]`, cubeless, dice sequence replayed with sides swapped; prints wins, b's share, points per game for b. Progress to stderr every 10 games.
- Tests: 109 of 109 pass in the full suite (6 new levels tests: the brief's 5 plus the empty-play and ladder test).
- Note: with no legal move `legalPlays` returns one play with empty steps (not an empty list); `pickLevelPlay` returns `[]` either way.

## Task 15: the board
- `src/view.js`: `BoardView` (SVG, built once; layers for numbers, pips, checkers, ghosts, arrows, targets, marks, dice, cube, cursor, hit areas) plus pure `layout`, `slotOf`, `pointOf`. Slots in side 1's numbering (`0-23`, `bar1/2`, `off1/2`). Colours of the two sides sit in one table (`LOOK`; side 1 light, side 2 dark). Dice `used` is an array of booleans, one per die shown (four for doubles). `moveCursor` takes a number or `{ dx, dy }` over a 14 x 2 grid; `setLabel(text)` sets the aria-label.
- Animation: the DOM always holds the end position; moved checkers are offset to their start and a CSS transition (180 ms per step, 240 ms stagger) carries them. Checkers are rebuilt only when the position, orientation or `animate` object changes.
- With side 2 at the bottom the points are mirrored top to bottom (not turned round), so its home is bottom right and the tray stays on the right.
- `test/view.test.js`: the brief's three geometry tests plus 12 more on a stub document (start, mid-turn, bar and tray, stacks, cube, animation, events and keyboard). `board-demo.html` is a dev page (not published; `test/build.test.js` checks that). Board CSS is in `style.css` under `/* board */`; `.board-wrap` is still the Reversi square, the page task should make it 13:10.
- Checked in the preview browser: demo states render, 30 board checkers in every state, transforms resolve to the expected pixels (screenshots time out in the hidden pane).

## Task 16: playing a game
- `src/turn.js`: `Turn` (the turn in progress: `click`, `undo`, `targets`, `steps`, `selected`, `complete`, `forced`), plus `paths` (the steps grouped by click) and `resume(paths)`, which puts a saved or typed play back on the board step by step and stops at the first step the roll doesn't allow. Clicking another movable checker while one is picked up picks that one up instead; anywhere else clears.
- `src/app.js` rebuilt from Reversiology's page (same sections and helper names; puzzles, openings, handicap, coach removed): Roll / Done / Undo move / Take back / AI move / Resign / New game, the AI's turn (roll, `levelSearch`, `pickLevelPlay`, checkers moved one at a time on timers), take-back to `decisionBefore`, navigation and variations, autosave (`backgammon.v1`: text, path, settings, the unfinished turn, whether the game is in the score), save and load as text, session score in the header, level ladder. Study mode has two rows of six buttons to set the dice and never rolls by itself. Every game is created with `cube: false`; the checkbox value is only stored (Task 21). Hint, Their idea (Task 20) and Double (Task 21) are in the page, disabled or hidden.
- Everything the page does after a pause goes through one tracked `later()`; `gammon.settle()` resolves when no such timer and no AI turn is pending, `gammon.step()` runs the pending timers now, `gammon.step(slot)` is a board click. `?fast` (or `gammon.fast = true`) makes every pause a microtask. Nothing waits on a transition or animation frame.
- `window.gammon`: `game, settings, state(), newGame({human, level, cube, seed}), roll(d1, d2), play(text), step(slot), undoStep(), done(), takeBack(), double(), take(), pass(), resign(), settle(), render, sounds, playSound`, and also `goTo, nav, importGame, aiMove, fast, ZZFXSound, Engine, EnginePool`. A seed drives the dice and (a second stream) the AI's choices.
- **Defect fixed in `src/game.js`** (it blocked autosave): `toText()` threw when a side resigned after its roll (a resign node under a roll node), which is the usual case since the dice roll by themselves. Such a pair is now written `63: Resign 1` and read back; test added in `test/gametext.test.js`.
- `src/sound.js`: `dice` rattle added; `discSound` became `checkerSound(hit, opponent)` (the same two sounds), so the page's strings need no Reversi words.
- `style.css`: `.board-wrap` is 13:10 and, with the header and message line, takes its width from one `--board-w`; dice pickers; checker icons renamed `.chk-icon.light/.dark`.
- Tests: 135 of 135 pass in the full suite (11 new: 10 in `test/flow.test.js`, 1 in `test/gametext.test.js`). The brief's six `Turn` tests passed with the expected values as written. `npm run build` succeeds.
- Browser checks (preview pane hidden throughout; values through `window.gammon` and the DOM; no console messages in any of them):
  1. **pass** — `newGame({human:1, level:5, cube:false, seed:11})`, `settle()` → phase `play`, turn 1, dice 1-6.
  2. **pass** — full game (`?fast`, first legal play each turn): ended `winner 2, mult 2, points 2` after 26 player turns; 30 checkers after every step; no play refused. Also human 2 v level 1, human 1 v level 7 and a study game, each to the end.
  3. **pass** — level 9, take-back 300 ms after the AI rolled (search in flight): `aiThinking` false at once, back on the player's roll node (2-2), and 4 s later the AI's roll node still had no child. Same with `newGame` in place of take-back: the old game's AI roll node had no child.
  4. **pass** — `done(); done()` → `[true, false]`, one play node added. Eleven `step(slot)` calls during the AI's animation: `state().steps` stayed `''`, same node, no child added. `roll(); roll()` → `[true, false]`, one roll node.
  5. **pass** — the brief's cut-off JSON, `not json`, and valid JSON holding an illegal game: each reload showed "Your saved game could not be read, so a new one was started.", started a new game and replaced the stored value.
  6. **pass** — imported game with side 1 on the bar against a closed board: roll → "Light rolled 1-2: no legal move.", passed by itself after 1.2 s; with side 1 then set as the player against the AI, two more such turns passed by themselves (five running in the record) and take-back went to side 1's roll 2-5, its last roll with a choice. "Nothing is graded" has nothing to check yet: there is no coach.
  7. **pass** — reload with one checker moved (24/23 of 1-6): same position id, dice and step list; Undo move still took the checker back.
  Not checked by eye: screenshots time out in the hidden pane. Layout was measured instead at 1280 x 900 (board 827 x 636, controls and navigation above the fold) and 390 x 800 (board 358 x 276, no sideways scroll).
- Left for later tasks or the view: the AI's dice are not kept on the board after its play (the view draws dice on the half of the side to move, which by then is the player's); the last play's arrows and the move label show it instead. No dragging of checkers (the view has clicks only).

## Task 17: grades, luck, hints and key moments
- `src/coach.js` (pure): `GRADES`, `classify`, `annotate`, `gradePlay`, `gradesNode`, `luckOf`, `luckLabel`, `hintList`, `stakeLine`, `keyMoments`, `totals`. Grades are in equity lost on `equity`; a play left at a lower ply is graded by the equity it has; forced plays (fewer than two plays), unknown keys and `fallback` results give null.
- Deviation: the engine's play `out` is the MOVER's view after the play (`invert` in `Engine.score`), so a play's `win` is `out[0]`, not `1 - out[0]`. The brief's test helper built `out: [1 - win, ...]`; changed to `[win, ...]`. Also added tests for annotate, fallback, gradesNode and a negative stake.
- Stake line says "Even" when |equity| < 0.005 (cube 1), judged before the cube multiplies it.
- Tests: full suite passes (see commit); 9 in `test/coach.test.js`.

## Task 16, fix round 1
- **The discard message stays.** `roll()` takes an `auto` flag; the automatic roll (the timer in `proceed`) no longer clears the flash or cuts off speech. Only a roll the player makes does.
- **Save errors are reported.** `save()` builds its payload outside the storage `try`: a failure in `game.toText()` or the path is a `console.warn`, and only `localStorage.setItem` is allowed to fail quietly.
- **The last roll stays on the board**, on the half of the side that rolled it (`state.diceSide`), with the dice it played dimmed, until the next side rolls. `gammon.state().shownDice` is `{ side, dice }` or null.
- `load()`: a saved path element must be a whole number with a child there; valid settings are kept when the game beside them is broken. `Turn.click`: a click on none of the mover's places puts a picked-up checker down (`'cleared'`), or is `'none'` with nothing picked up. The unused `flip` and `pass` sounds are gone.
- Tests: 147 of 147 in the full suite (1 new in `test/flow.test.js`; the rest of the growth is other tasks'). Build succeeds.
- Browser (pane hidden, console empty):
  - Check 5 again, cut-off JSON and `not json`: the message "Your saved game could not be read, so a new one was started." was on the line at boot, after `settle()` (the dice had rolled by then, phase `play`) and 1.5 s later; gone after 6 s. Broken game with settings `{ level: 6, human: 2, autoRoll: false, sound: 'yes' }`: message shown, level 6, human 2, autoRoll false kept, `sound` back to its default. Path `[0, 1.5, 0]`: stopped at depth 1.
  - Dice, "Roll for me" off, seed 11: after the AI's play, phase `roll`, turn 1, `shownDice { side: 2, dice: [1, 2] }`, both dice dimmed on the left half; the same 1.5 s later; after the player's roll `{ side: 1, dice: [1, 6] }` on the right half; after the player's play they stay there, dimmed, while the AI thinks; after the AI's next play `{ side: 2, dice: [3, 2] }`.

## Task 18: what a position holds, and why one play beats another
- `src/concepts.js` (pure): `blots`, `madePoints`, `shots` (the 36 rolls played out with `legalPlays`, the other side put on roll whatever `pos.turn` says; a count in all and per blot), `longestPrime`, `contact`, `pipLead`, `homeBoardPoints`, `anchors`, `makeable`. Points are indexes, as in `board.js`.
- `src/explain.js` (pure): `playFacts` (differences between the position after the played play and after the best one: hit, shots, point, prime, race, gammon, bearoff, in that order), `holds` (the gate: nothing below an inaccuracy; each fact only when its numbers differ enough and count against the played play), `cubeFacts`.
- Rules added to keep the coach to what is true: a point or a prime is a fact only while there is contact; a prime only when the best play's run is longer and a checker of the other side is still behind it, and it is said only from four points in a row; a race fact only when contact is over after both plays; a hit or a point the played play made and the best did not is never said; fewer than 4 rolls, 4 pips or 4 points of gammon chance is not said.
- Deviations from the brief: the tests import `setup` from `test/helpers.js`, not `test/board.test.js` (importing a test file runs its tests twice). The brief's prime test had six points in a row (3 to 8) and expected five; the stack was moved to the 2-point and a six-point case added. `shots` facts carry `blots` (how many blots the played play leaves to be hit), `prime` facts `before`, `bearoff` facts the checkers each play takes off: the wording needs them to stay true.
- Three of my own hand derivations were wrong and the code right (a blot I thought was out of reach, a 2-point I forgot could be made, entering checkers that move on to hit); each test comment now has the corrected count.
- Tests: 173 of 173 in the full suite (8 in `test/concepts.test.js`, 18 in `test/explain.test.js`).

## Task 19: the coach's words
- `src/wording.js` (pure): `COACH_FOR`, `resolveLevel` (levels 0–2 beginner, 3–5 club, 6–8 strong), `gradeLabel`, `levelGrade` (a beginner is not shown an inaccuracy as a fault), `lossText`, `verdict`, `describe` (at most two sentences, in fact order), `cubeVerdict`, `describeCube`, `luckText`, `hideAnswer`, `positionNotes`. Sentences are written through `words(ctx)`, so `{ who: 'The AI', whose: 'its' }` gives "The AI could have made its 5-point…".
- Club level: the beginner's sentence, with the strong form's percentages in brackets before the full stop wherever the strong form has percentages ("…wins a double game more often (30% against 20%).", "…from here (78%).").
- The plan's sentences are in `test/wording.test.js` as written. Where a number would make a cube sentence false it is left out: a wrong take at 25 in 100 or more says "Passing was better." (with "too many of the losses from here are double games" only when the gammons fact is there), a wrong pass at 25 or less says "You could have taken."
- `tools/explain-demo.js [seed] [level1] [level2]`: a seeded game in node, the two sides choosing at 0-ply (Sprout against River by default, not Dragon, to keep it to under a minute), the coach reading at 2-ply cubeless. Every flagged play is printed with the position, the sentences for a beginner and a strong player, and the facts kept (+) and dropped (-).
- Read for seeds 1, 2, 3 (and five more games between weaker levels), each sentence against its position. Changed after reading, each with a test:
  1. **A point is a reason only while a checker of the other side is still behind it** (or on the bar). Before, the coach said "That gives up your 8-point" and "You could have made your 2-point" in positions where the other side had already gone past: true, and not why the play was worse.
  2. **Backgammons**: a blunder that left three checkers in the other side's home board in a lost race (26% backgammons against 1%) was explained only by "It is now a race, and you are 96 pips behind." A `backgammon` fact, as `gammon`, now says "That loses a triple game more often than the better play."
  3. **Two hits missed** are one fact with a count ("You could have hit 2 checkers and sent them back 8 pips in all.").
  4. **Of a point missed and a point broken** the one worth more is named (a broken 5-point with a checker on the bar, not a missed 14-point).
  5. **The race gives way** when two facts about the plays themselves are there: it says where things stand, not what the play did worse.
  6. "36 rolls in 36" reads "every roll".
- Seeds 1 to 3, after the rulings and the fix round below: 126 graded plays, 35 of them an inaccuracy or worse for a strong player; 22 with a reason and 13 without.
- Ten lines from those games (beginner, then strong), as they read after fix round 1:
  - `Big mistake: 6/5(2) 5/4(2) — better was 8/7(2) 6/5(2). (gave up about 4 games in 100) You could have made your 5-point, a strong point in your home board.` / `Blunder: … (−0.116) Misses the 5-point.`
  - `Big mistake: 22/21 21/16 — better was 8/3* 6/5*. (gave up about 6 games in 100) You could have hit 2 checkers and sent them back 8 pips in all. That leaves checkers alone where 33 rolls in 36 hit one of them; after the better play only 21 rolls hit.` / `Blunder: … (−0.219) Missed hits on 2 checkers (8 pips). Leaves 33 shots; the better play leaves 21.`
  - `Mistake: bar/23* 23/18 — better was bar/23* 8/3*. (gave up about 6 points in 100 games) That leaves checkers alone where 25 rolls in 36 hit one of them; after the better play only 13 rolls hit. The better play wins a double game more often.` / `Mistake: … (−0.058) Leaves 25 shots; the better play leaves 13. Gives up gammon chances (17% against 12%).` (the better play hits a second checker; the played play hit one, so no missed hit is claimed)
  - `Big mistake: 13/9 8/3 — better was 8/3 5/1*. (gave up about 3 games in 100) You could have hit the checker on your 1-point. That leaves checkers alone where 21 rolls in 36 hit one of them; after the better play only 11 rolls hit.` / `Blunder: … (−0.176) Missed hit on the 1-point. Leaves 21 shots; the better play leaves 11.`
  - `Big mistake: bar/24 6/2 — better was bar/21 8/7*. (gave up about 6 games in 100) You could have hit the checker on your bar-point and sent it back 7 pips. That leaves checkers alone where every roll hits one of them; after the better play only 13 rolls hit.` / `Blunder: … (−0.182) Missed hit on the bar-point (7 pips). Leaves 36 shots; the better play leaves 13.`
  - `Big mistake: bar/22 13/8 — better was bar/22 7/2. (gave up about 5 games in 100) That gives up your 13-point; the better play keeps it.` / `Blunder: … (−0.142) Breaks the 13-point.`
  - `Mistake: 22/16 13/10 — better was 22/16 16/13. (gave up about 1 game in 100) That leaves checkers alone where 17 rolls in 36 hit one of them; the better play leaves none. That loses a double game more often than the better play.` / `Mistake: … (−0.070) Leaves 17 shots; the better play leaves none. Risks more gammons (16% against 10%).`
  - `Big mistake: 18/16 16/12 — better was 21/19 21/17. (gave up about 25 points in 100 games) It is a race, and you are 96 pips behind. That loses a triple game more often than the better play.` / `Blunder: … (−0.246) Race: 96 pips behind. Risks more backgammons (26% against 1%).`
  - `Good move: bar/19 4/3 — a little better was bar/19 7/6. (gave up about 4 points in 100 games)` / `Inaccuracy: bar/19 4/3 — better was bar/19 7/6. (−0.037)` (a race with nothing else to say: no reason given)
  - `Big mistake: 24/18 6/1 — better was 24/19 24/18. (gave up about 7 games in 100)` / `Blunder: … (−0.192)` (no reason found)
- The cube sentences have tests but no demo: the demo games are cubeless and `gradeCube` is Task 22.
- Tests: 198 of 198 in the full suite (23 in `test/wording.test.js`, 20 in `test/explain.test.js`, 8 in `test/concepts.test.js`).

## Tasks 18 and 19: the controller's rulings
- **Missed hits** are a reason whatever the pips (the 4-pip minimum is for the race only). Under 4 pips the number is left out: "You could have hit the checker on your 2-point." / "Missed hit on the 2-point."
- **Bearing off**: the beginner's sentence is "Taking a checker off was better." The plan's ending ("every checker off is one roll closer") claimed more than the fact and is gone.
- **The race** is where things stand, not a reason: `holds` keeps it only beside exactly one other fact that holds, and `describe` never gives it as the only sentence. With nothing else, the coach gives the grade and the better play and no reason.
- **Club level**: the strong form's percentages are added in brackets only where the beginner's sentence has no number (gammons and backgammons won or lost by a play). The cube sentences, which state the number, read as the beginner's.
- The numbers the reasons turn on are named constants at the top of `src/explain.js` (`GAMMON_MIN`, `SHOTS_MIN`, `PIPS_MIN`, `PRIME_MIN`, `GAMMONS_MANY` 0.25, `VOLATILE` 0.3); `HIT_PIPS` (4) is in `src/wording.js`.
- Demo re-run for seeds 1 to 3 and re-read: 35 flagged plays, 22 with a reason and 13 without (the sample lines above are the new ones). Two missed hits on the 3- and 1-points are now said; the one play explained by the race alone now has no reason.
- Tests: 198 of 198 in the full suite.

## Task 20: the coach on the page
- `src/coach-queue.js` (new, no DOM, tested in node with engines that answer on command): which positions the coach engines read and in what order (the position on the board, the one before it, then outwards along the line), one job an engine, no pre-empting (a read is short); a finished read grades the plays of the line and gives its rolls their luck. `stop()` (new game, loaded game, another depth) changes a token, and a result that comes back for an older token, or for a node whose root is no longer the game on the page, is dropped. A `fallback` result turns the coach off for good; an engine that fails on a position is not asked again. Every play is graded, both sides' (the totals after a game need them); `gradesNode` only decides whose grades are shown and said.
- `src/coach.js`: `luckOf` is 0 without a read, without `rolls`, or with a `fallback` read; `totals` uses `n.grade.loss || 0`.
- `src/graph.js`: one win-chance polyline (the player's chance upwards; Light's in study mode), a filled dot for each flagged play, a hollow diamond for each roll with `|luck| >= 0.35`. `renderGraph(el, line, current, onPick, mark, { luck, side })`.
- `src/app.js`: win bar and stake line from the latest read; the coach's card for the last two plays (grade, verdict, what it cost, at most two reasons, Try … instead / Back to my move, with the two-step tap on touch and a ghost preview on hover or focus); Find better moves yourself (Try again with the same dice, Show answer, "You found it!"); Hint (H: the best play as ghost checkers and arrows, the rest as a list); Their idea (O: the three rolls the other side most and least wants after the player's last play, and the shots, from the read already made); the luck of the roll in the card and under the dice; the review rows under the graph; after a game the totals for both sides, Key moments (at most three, each a jump link, the coach's play not named) and the ladder sentence or level advice. Settings: Coach depth (Quick 0-ply, Normal 2-ply, Deep 2-ply wide), Coach explains for, Grade the AI's plays too, Find better moves yourself. Reads are cubeless (`cubeful: false`) until the cube task.
- Overlays and keys: Pip counts P, Shots S, Points to make M, Destinations V, Last play N, Best play B, Grades G, and Point numbers T. **S was Speak announcements and N was Point numbers: speech is now A, point numbers T.** A keyboard line under the toggles lists all keys.
- `src/view.js`: `diceNote`, a few words under the dice ("very lucky"); additive, with a test.
- `src/engine-client.js`: `?noweights` asks for `…bin.gz.missing` (a 404), for the check of the page without its data.
- `window.gammon`: `coachBusy`, `grade()` (the play on the board, else the latest graded play in the coach's card: after `settle()` the board is already at the player's next roll), `hint()`, `theirIdea()`, `tryInstead()`, `backToMine()`, `settle({ coach: true })`; `state()` has `coachBusy`, `coachOff`, `hint`, `threat`, `preview`.
- Browser checks at `http://localhost:8135/?fast` (3 coach engines, Normal depth), all through the hooks and the DOM:
  1. **Pass.** Seed 7, 6-5, the last of `legalPlays` (8/3 8/2): after `settle({ coach: true })` (5.3 s) `grade().grade` = `blunder`, loss 0.340; the card reads "Big mistake: 8/3 8/2 — better was 24/18 18/13. (gave up about 12 games in 100)" with two reasons.
  2. **Pass.** `tryInstead()`: 24/18 18/13 is a second child of the same 6-5 roll node, graded `best`, with "Back to my move (8/3 8/2)"; the AI replies on the new branch; `backToMine()` puts `game.current` back on the node it left.
  3. **Pass.** Find better moves yourself on: the card says "There was a better play here. Can you find it?" with Try again and Show answer, and does not contain "24/18 18/13"; Show answer brings the verdict with it. Try again goes back to the 6-5; the best play made there reads "You found it! Best move."
  4. **Pass.** Poor play, then `takeBack()` at once (`coachBusy` true, no grade yet), then 24/18 13/8: after `settle({ coach: true })` the taken-back node is off the line with no grade and was never announced; the card and the announcements are about 24/18 13/8 only; no console errors.
  5. **Pass.** Seed 11 played to the end (95 nodes; the coach finished about 23 s later): totals "Your mistakes cost 2.10; the dice gave you −1.49. The AI's mistakes cost 2.29; the dice gave it +0.44.", three Key moments, each chip puts `game.current` on its node; the graph has 95 points, 12 dots and 2 diamonds.
  6. **Pass.** `?fast&noweights`: both downloads 404 (`read_network_requests`), the card says "The coach is off: its data could not be loaded.", status "off", win bar and stake line hidden, Hint and Their idea disabled, a seeded game played to its end in 51 turns, no node with a read, a grade or luck. The only console errors are the two 404s asked for.
- Also checked: hover and focus preview of Try, first tap arms ("Play 24/18 18/13"), a tap on the board ends it and moves nothing, second tap plays; the luck tag ("6-6: Very lucky roll for Dark.", "very lucky" under the dice) in study mode; Grade the AI's plays; a change of depth reads the whole game again (Quick: 40 ms for 20 positions); a new game and a reload while the coach was reading a 200-node game.
- Deviations: the scheduling is in its own module, not in `app.js` (the dispatch asked for it); `view.js` gained `diceNote` so the luck tag can sit by the dice; the keys for speech and point numbers moved (above); Key moments give one reason and leave the race out, since the race is never a reason by itself. `src/app.js` is now about 1,500 lines.
- Tests: 219 of 219 in the full suite (13 in `test/coachqueue.test.js`, 5 in `test/graph.test.js`, 11 in `test/coach.test.js`, 18 in `test/view.test.js`); `npm run build` passes.

## Tasks 18 and 19, fix round 1
- **No missed-hit claim when the play hit.** The hit fact carries `playedHits`; `holds` keeps a missed hit, and `describe` words it, only when the played play hit nothing. Tests: the reviewer's position (8/3* 8/7 against 6/5* 6/1) and the best play hitting two against one.
- **Reasons follow the shown grade.** `holds(facts, shown)` takes `levelGrade(grade, level)`: no fault reasons unless the headline shown at that level is flagged, so a beginner told "Good move" for an inaccuracy is given none. The page's call becomes `holds(playFacts({ … }), levelGrade(g, coachLevel()))`.
- **Loss for a beginner when it is mostly gammons**: under 1 game in 100 beside an inaccuracy or worse reads "gave up about N points in 100 games" (N = equity lost times 100).
- `describe` gives no prime sentence for a run under 4 (`PRIME_MIN`, exported from `src/explain.js`), nor when the played play's run is as long. The gammon gate in `holds` checks direction by `side`. "has a wall of N points" where the best play does not lengthen the run. "It is a race, and …". "1 roll in 36 hits", "Leaves 1 shot".
- Demo re-run and re-read for seeds 1 to 3: 22 with a reason, 13 without (strong player's view); at beginner level the 11 inaccuracies shown as "Good move" now carry no fault sentence. No false or overclaiming sentence found.
- Tests: 222 of 222 in the full suite.

## Task 20, fix round 1
- **`tryInstead` guard:** returns false for a play graded `best` or with no loss (it used to replay the same node and send the game on with new dice). If the coach's play cannot be made, the game goes back to the node it came from.
- **Keys follow the sibling apps:** S speak announcements, N point numbers, Shots X, Last play L (Destinations V, Points to make M, Best play B, Grades G, Pip counts P unchanged). Toggle labels and the keyboard line updated.
- **Reasons follow the shown grade:** `holds(facts, levelGrade(g, coachLevel()))`. The unfiltered facts are kept with the grade and filtered at every render, so a change of "Coach explains for" or of the AI level changes the reasons at once.
- `gammon.grade()` returns only a grade the page shows (`isGraded`): the play on the board, else the latest graded play in the coach's card, else null.
- `src/coach-queue.js`: the handling of a result is wrapped, so `schedule()` and `onSettle()` always run; an error is logged with `console.error` and the position is not asked about again. `jobOf` is exported and used for the opponent's search too (`engineJob` is gone).
- A coach engine that errors turns the coach off through `coachFailed` (the card says "The coach is off: it stopped working (…). Reload the page to get it back."), so its slot cannot stay busy and `settle({ coach: true })` resolves.
- The coach's status no longer says "reading…" on a position the engine failed on (`coach.wants(node)`).
- The after-game panel is shown whenever the line on the board ends in a finished game, so a Key moments jump keeps the list in reach.
- Browser checks re-run at `?fast`, coach level "strong" unless said:
  1. **Pass.** Seed 7, 8/3 8/2: `grade().grade` = `blunder`; "Blunder: 8/3 8/2 — better was 24/18 18/13. (−0.340)", "Breaks the 8-point.", "Risks more gammons (20% against 13%)." As a beginner: "Big mistake … (gave up about 12 games in 100)" with the two beginner sentences.
  2. **Pass.** `tryInstead()` true: 24/18 18/13 a second child of the same 6-5 roll; `backToMine()` back on the node left.
  3. **Pass.** Find better moves yourself: the card lacks "24/18 18/13" until Show answer.
  5. **Pass.** Seed 11 to the end: totals as before; three Key moments ("Blunder −0.387. Missed hit on the 1-point." …); after each jump the panel is still shown with its three chips, and `game.current` is the chip's node.
  - **New, pass.** On the tried branch the card's graded play is `best`: `tryInstead()` returns false, `game.current`, the dice and the number of nodes in the tree are unchanged.
  - **New, pass.** `keydown` S, N, X, L each change only speech, point numbers, shots and last play.
  - Shown grade: the inaccuracy 24/18 13/8 reads "Good move … a little better was 24/18 18/13." with no reason for a beginner, and "Inaccuracy … Leaves 36 shots; the better play leaves 22." for a strong player.
- Not run in the browser: a coach worker that fails to load (covered in node by a fake engine that never answers).
- Tests: 224 of 224 in the full suite (15 in `test/coachqueue.test.js`); `npm run build` passes.

## Task 21: the doubling cube in play, and a running score
- New games use the cube setting (`new Game({ cube: settings.cube })`); every engine read (the AI's plays and the coach's) is cubeful when the game has the cube. A loaded game keeps its own setting.
- **Player:** a Double button beside Roll (hidden without the cube); "Roll for me" waits when the player may double. `double()`, `take()`, `pass()` each act once.
- **Take-or-pass dialog** (`<dialog id="doubleDlg">`): "The AI doubles. The stake goes from 1 to 2. Passing loses 1 point." Esc does nothing, a dialog closed any other way comes back, and a reload opens it again from the saved game. Focus is on the dialog, not on Take, so a Space meant for the dice answers nothing. In study mode both sides' cube actions are the user's.
- **AI:** before its roll one cubeful read at its level's plies and `levelDoubles`; its answer to the player's double from a read of the position before the double seen from the doubler, and `levelTakes`. Levels 1 and 2 never double and are not read for it. A position it has been through before (a take-back, and the same play again) gets the cube action it made then, as it gets the same dice. "AI move" pressed for the player's side, or in study mode, never turns the cube.
- **Score:** counted once per game by a mark on the game's root (`scored`, saved with the autosave; `counted` in older saves is read too). A finish on a line that is only being tried (Try it instead, until the player plays on) does not count. Resigning costs the cube's value.
- `src/cube-flow.js` holds the parts with no DOM (the AI's cube decision from a read, what was done at a node before, the offer's words, score-once), with `test/cubeflow.test.js`.
- The offered cube is drawn with the value it would be turned to.
- Test hook `gammon.setPosition({ pts1, pts2, turn, cube, human, level, seed })`: a game whose root is that position with `turn` about to roll. The game record cannot write a start other than the usual one, so such a game is not saved (no autosave, and Save game says so); the save format is unchanged. `gammon.state()` gains `cube` and `mustAnswer`.
- Browser checks at `?fast`:
  1. **Pass.** `newGame({ human: 1, level: 7, cube: true, seed: 5 })`: the AI opens 6-5, the player is in `'roll'` with `canDouble` (no automatic roll); `double()` → the AI took, cube 2 owner 2, play goes on (2-2 rolled for the player, who may no longer double). A position with the player far ahead (set by `setPosition`): `double()` → `result.how === 'pass'`, the score went up by 1 for You.
  2. **Pass.** `double(); double();` → true, false; one double node in the tree.
  3. **Pass.** By `setPosition` (the AI far ahead in a race, to roll, level 8): the dialog opens with the line above; a `cancel` event leaves it open and `dlg.close()` brings it back; `roll()`, `done()` and a board click do nothing; `take(); take(); pass()` → true, false, false, cube 2 owner 1. Take back → the dialog again; `pass()` → `You 0 · AI 1`.
  4. **Pass.** Take back from the passed game and pass again: still `AI 1`; take instead and resign (2 points): still `AI 1`. A game from the start resigned at cube 2 → `AI +2`; reload → same score, `root.scored` true; take back, resign again → same score.
  5. **Pass.** Reset score → `You 0 · AI 0`, still so after a reload.
  6. **Pass.** `cube: false`, a whole game (seed 21, level 1): the Double button hidden and no cube drawn at every stop, `canDouble` never true, no cube nodes; the game scored 2 (a gammon).
  7. **Pass.** Levels 1 and 2 (`level: 0`, `1`), whole seeded games with the cube: 113 and 76 positions in which the AI could have doubled, no double node.
  - Also: the dialog reopens after a reload (a save ending in the AI's `Double`), focus on the dialog; study mode: Double enabled for Dark, the dialog reads "Dark doubles. …", Take pressed twice takes once. No console errors.
- Tests: 230 of 230 in the full suite (6 new in `test/cubeflow.test.js`); `npm run build` passes.

## Task 22: coaching the cube
- `gradeCube(preroll, action)` in `src/coach.js` (tests in `test/cubecoach.test.js`: the brief's three verbatim, and three more). Losses are in equity at the cube as it stands: a wrong double `nd − min(dt, dp)`, a missed double `min(dt, dp) − nd` (reported only above 0.05), a wrong take `dt − dp`, a wrong pass `dp − dt`. Which action is right is the engine's word (`cube.double`, `cube.take`), since "too good" needs a gammon to play for. `wrLoss` is 0: a cube action changes the stake, not the chance of winning (so a beginner's loss line reads in points per 100 games). When nothing was lost, `right` is the action made. Null without a usable read (none, the fallback, no cube, `mayDouble` false).
- A cube grade is kept as `node.cubeGrade`, apart from a play's `node.grade` (no node has both; a roll can have a cube grade and luck). `gradeOf(node)` gives either; `keyMoments` and `totals` count both. `src/coach-queue.js` grades a roll made with the cube in reach (and marks it `couldDouble`), a double, a take and a pass from the read of the doubler's position (`cubeDecision` in `src/cube-flow.js`).
- **The coach's card** shows the last two plays and the cube's part in those turns: every double, take and pass, and a roll that missed a double. Verdict from `cubeVerdict`, reasons from `describeCube`, and as for plays the reasons follow the shown grade: only a flagged fault is explained; a fault too small to flag reads "A little better was not doubling." The AI's double is not graded on the page (card, graph, review, speech) while the player still has to answer it.
- **Try it instead** on a cube grade: the missed double is made (the AI answers), a wrong double becomes a roll (the dice rolled there before, else new ones), a wrong answer becomes the other answer; **Back to my move** returns. Nothing to try when the decision was right. A game that ends on a tried line is not scored.
- **Find better moves yourself:** after a flagged cube decision the card says "There was a better choice here. Can you find it?" with Try again (back to the decision; a double to answer asks again) and Show answer.
- **Hint** before a roll with the cube in reach says what the coach would do with the cube, from the read already made.
- Graph dots, the review counts under the graph, Key moments ("Turn 1 · passed the double Blunder −0.266.") and the totals include cube decisions. A double and its answer are numbered with the turn whose roll they come before.
- Hooks: `gammon.cubeGrade()` (the latest cube grade in the card), `gammon.tryCube()`.
- Browser checks at `?fast`, coach depth Normal, coach level "strong" unless said:
  1. **Pass.** Player on roll in a race 48 pips against 57 (`setPosition`), cube centred: the read is `nd 0.879, dt 1.030, double 'pass'`; Hint: "The coach would double here: the other side does best to pass." `roll()` (1-1) → `cubeGrade()` = `{ grade: 'blunder', loss: 0.121, action: 'roll', right: 'double' }`; the card: "Blunder · You rolled 1-1 without doubling · Missed double (79%). (−0.121) · Try doubling instead"; one dot on the graph; the review "You 1 blunder". `tryCube()` → line `root double pass`, game over on the tried line, score unchanged (`You 4 · AI 0`, `root.scored` false, "A line you tried doesn't count"); a second `tryCube()` false; `backToMine()` → back on the 1-1 roll.
  2. **Pass.** Seed 5, `double()` on the first turn: `{ grade: 'blunder', loss: 0.388, action: 'double', right: 'roll' }` (`nd −0.079, dt −0.467`); strong: "Not a double yet (47%). (−0.388)"; beginner: "Big mistake … Too soon to double: at about 47 in 100 you give away the cube for little. (gave up about 39 points in 100 games)". The AI's take graded `best`. `tryCube()` → a 6-3 rolled without doubling on a new branch, cube 1 centred; `backToMine()` → back.
  3. **Pass.** The AI on roll 78 pips against 84 (`setPosition`, level 8): it doubles, the dialog opens, the card says only "AI doubled". `pass()` → `{ grade: 'blunder', loss: 0.266, action: 'pass', right: 'take' }`, "Take: 27% is enough. (−0.266)", Key moments "Turn 1 · passed the double Blunder −0.266.", totals "Your mistakes cost 0.27".
  4. **Pass.** Seed 44, level 6, the cube on, Grade the AI's plays too, to the end (109 nodes; the player's side doubled when the hint said to): the player's double `best`, the AI's take a mistake (0.078, right: pass), a double the AI missed later a mistake (0.068); 29 rolls made with the cube in reach; every play graded; three dots on the graph for "AI 2 mistakes, 1 inaccuracy"; result 2 points at cube 2; no console errors.
  - Find better moves yourself with Grade the AI's plays on: while the dialog is open the card says "AI doubled" and nothing else, no dot, no review line; after the pass "Blunder · You passed the double · There was a better choice here. Can you find it?" with Try again and Show answer; Show answer → "Take: 27% is enough."; Try again → the dialog asks again, the score is not added twice; take → "Right to take."
- Tests: 241 of 241 in the full suite (6 in `test/cubecoach.test.js`, 7 in `test/cubeflow.test.js`, 18 in `test/coachqueue.test.js`, 12 in `test/coach.test.js`); `npm run build` passes.
- `src/app.js` is now about 1,790 lines.

## Task 23: keyboard and screen reader
- `src/access.js` (pure; tests in `test/access.test.js`, 17): `pointReadout`, `playPhrase`, `cubePhrase`, `resultPhrase`, `positionPhrase`, `rollPhrase`, `stepWords`, `forEar`, `boardLabel`, `plainText`, `linkPoints`. Plays are said as "24 to 18, 13 to 10", "bar to 22, hitting", "6 off, twice"; every announcement also goes through `forEar`, which turns any leftover notation ("24/18*") and rolls ("6-3") into words. The side names come from `app.js` (`name(side)` = "You" / "The AI" / "Light", `owns(side)` = "your" / "their" / "Light's"), passed in.
- Keys: Tab reaches the board; arrows move the cursor over a 14 x 2 grid in screen order (order documented at `BoardView.moveCursor`, all 28 slots tested reachable for either side at the bottom); Enter picks up / puts down, or is Done when the turn is complete and nothing is picked up; Space rolls; D doubles; T / P take / pass in the dialog; Backspace undoes a checker; S speech; R repeat. Held keys: only the arrows repeat. During the AI's turn Enter, Space, D, Backspace do nothing and say nothing.
- Focus: after Roll, Done, Double, Undo, Take back (button or key) and New game, a keyboard user's focus goes to the board without a readout; the take-or-pass dialog opens on the dialog itself and returns focus on close.
- The status line is no longer a live region (it duplicated the announcer); `flash` text goes to the announcer once. Added: a spoken prompt once per turn ("You to roll. Press Space to roll, or D to double." / "Only one legal play: ... Press Enter to make it."), "Picked up. It can go to 7 or 6.", "Moved 13 to 7.", luck said once with the live roll.
- Coach text: point names are wrapped with the side and index (`data-side`, `data-pt`); hovering or focusing one rings that point on the board (`locate` in `BoardView.render`).
- aria: board label (whose turn, dice, dice left), names on every button, win bar and graph as `role="img"` with sentences kept up to date, toggles named without their help text.
- Browser check at `?fast` (keydown events dispatched to the focused board; announcer text read after each):
  - Space: "You rolled 1 and 6." (board label: "You to play 1 and 6.")
  - Arrow keys: "Your 5-point: empty." ... "Their 7-point: 1 checker. It can be hit." ... "Your 13-point: 5 of your checkers. Can move."
  - Enter on the 13-point: "Picked up. It can go to 7 or 6."; Right x3 to the 7-point: "Your 7-point: empty. Enter to move here."; Enter: "Moved 13 to 7." Backspace: "Checker put back."
  - Second checker: "Moved 8 to 7. " then "Moved 13 to 7. All dice played. Press Enter to finish your turn."; Enter: "You rolled 1 and 6 and played 13 to 7, 8 to 7. Coach: Blunder: 13 to 7, 8 to 7, better was 24 to 23, 24 to 18, hitting. You could have hit the checker on your 18-point and sent it back 18 pips." then "The AI rolled 3 and 2 and played 7 to 4, 6 to 4. You to roll. Press Space to roll, or D to double."
  - Take or pass: "The AI doubles to 2. Press T to take or P to pass." Space and Enter do nothing there; a held T does nothing; T: "You take. The cube is yours at 2. Coach: Right to take." Focus returns to the board.
  - `read_page`: every interactive element has a name (the hidden file input got one too).
- Tests: 261 of 261 in the full suite (17 new in `test/access.test.js`, 3 in `test/view.test.js`); `npm run build` passes.

## Tasks 21 and 22, fix round 1
- **A real finish always scores.** The tried mark is now cleared on the node the player's own decision reaches (`keepLine(next)` in `commitPlay`, `offer`, `answered` when the player made the move), not on the node it was made at: the game record reuses a node that Try it instead made, and that node kept its mark. Node test: a pass tried, then made for real, is the same node and is scored once the line is kept.
- **Resigning is always real:** the line resigned on is kept (mark cleared) and scored.
- **A finish on a tried line** changes nothing else: no ladder step (New game offers the same level, no "Next game" note), no "Game over" announcement or fanfare; the panel is headed "The line you tried" and says it doesn't count.
- **Totals in points.** `totals` weights every loss and every roll's luck by the cube when it happened, and `keyMoments` orders by that; grades and their thresholds stay at a cube of 1. `stakeOf(node)` in `src/coach.js`: the value in the node's own position (a roll, a play, a double and a pass leave the cube as it was), and for a take the value in its parent's position (before the double). Caption: "In points: what each side's decisions gave away against the coach's best, and what the dice added."
- "AI move" is disabled on a double the AI has already answered. `goTo` does not speak a cube grade held back while the player must answer. The hint for "no double" says "it is too soon" only with `nd > 0`, else "you are behind". A double, take or pass whose doubler's read failed is marked done without a grade (no "grading…" for ever). `doubledBefore` counts only a roll child as having rolled.
- Browser checks at `?fast`:
  - **Task 21 check 1, pass:** seed 5, `'roll'` with `canDouble`; `double(); double()` → true, false; cube 2 owner 2, play goes on.
  - **Task 21 check 3, pass:** dialog open with the stake line, `cancel` leaves it open, `roll()`/`done()` false, `take(); take(); pass()` → true, false, false, cube 2 owner 1; take back → dialog; pass → `AI 1`; take back and pass again → still `AI 1`.
  - **Task 21 check 4, pass:** resigned at cube 2 → `AI +2` (`You 0 · AI 6`); reload → the same, `scored` true; take back and resign again → the same.
  - **Task 22 check 3, pass:** `{ grade: 'blunder', loss: 0.266, action: 'pass', right: 'take' }`, "Take: 27% is enough. (−0.266)".
  - **The reviewer's path, pass:** AI doubles (48 pips against 57), take (inaccuracy 0.030, right: pass), Try passing instead → panel "The line you tried … doesn't count", score `You 0 · AI 1` unchanged, `scored` false, New game still offers level 8 and no "Next game" line; Back to my move, take back to the dialog, pass → `You 0 · AI 2`, `scored` true, panel "Game over" with the ladder line, no Back to my move button.
  - **Resign on a tried line, pass:** a wrong double, Try rolling instead, resign → 1 point to the AI, `scored` true, "Game over".
  - **Totals in points, pass:** seed 44, level 6, doubled at node 15 of 109, the AI wins 2 points at cube 2. At a cube of 1 the sums were You 0.03 lost and +0.47 luck, AI 0.19 and +1.12; the panel now reads "Your mistakes cost 0.05; the dice gave you +0.21. The AI's mistakes cost 0.27; the dice gave it +2.52." For the player: +0.21 − 2.52 + 0.27 − 0.05 = −2.09 against a result of −2.
  - Also: "AI move" disabled on the answered double; the held AI double is not marked announced by `goTo`; hints "The coach would double here." (ahead), "…: you are behind." (`nd −0.13` and `−0.08`). No console errors.
- Tests: 265 of 265 in the full suite; `npm run build` passes.

### Task 23, fix round 1
- Take back mid-turn says "All checkers put back."; any take-back clears the prompt memory so "Press Space to roll..." is said again; U during the AI's turn stays (commented as deliberate) and announces where it went back to.
- The board's name comes from the page (`${APP_NAME} board.` passed to `boardLabel`); view.js's default label no longer names the app. `slotOf`/`pointOf` moved to the DOM-free `src/slots.js`; `view.js` re-exports them; `access.js` imports from slots.js.
- Keys: a focused `select` keeps all its keys (typeahead); `event.repeat` ignored for every key, board arrows included; Esc with a pick-up says "Selection cleared."; spoken position uses "Turn N" like the move label.
- Browser check (`?fast`): U mid-turn "All checkers put back."; Esc "Selection cleared."; held Right (repeat) nothing, then one step; D with the level select focused: no double, silent; U after a play: "Taken back. Turn 1. The AI rolled 1 and 2 and played 24 to 22, 8 to 7. You to roll. Press Space to roll, or D to double."
- Tests: full suite and build pass.

## Task 24: Learn, README and page text

- `index.html`: the Learn section (eight `<details>`: rules, hitting and the bar, points and walls, race and pip count, bearing off, gammons, the cube, keyboard), the credits footer (GNU Backgammon and GPL-3.0 links), share tags back (title and description only; no image, no canonical address), `<title>` case matches `src/app.js` (`Backgammon · Learn backgammon`).
- README rewritten in Reversiology's shape; the measured ladder steps are in, the top two rows are marked `<!-- LADDER-TOP: filled in by Task 25 -->`. THIRD_PARTY_NOTICES: the fixtures and ZzFX added.
- Clean-ups: dead Reversi CSS removed (`.disc*`, flip keyframes, `.warnings`, `.coords`, puzzle rules, `.region-num`, `.hint-*`); the `.mob` class is `.off` (CSS, HTML, `src/app.js`); sounds `disc`/`corner` are `checker`/`hit` (`src/sound.js`, the only user is `checkerSound`).
- `test/page.test.js`: 9 tests. Full suite 275 pass; `npm run build` passes. Page checked in the preview: 8 details, 1 open, no console errors.
- Pages workflow left as is (triggers on `main`; nothing is published); the README says so.

## Task 25: soak test, calibration, build check, hand-over

- **Soak** (`tools/selfplay.js [games=50] [seed=1]`, short version in `test/soak.test.js`): whole games with the cube through `Game`, the two sides at random levels (Pebble to River; one game in ten has Mountain on one side), the AI's cube decisions by `aiDoubles`/`aiTakes` (`src/cube-flow.js`) from a cubeful read at the level's plies, as the page makes them. In about 6% of turns the play just made is replaced by a different legal play of the same roll (a branch) or taken back to the mover's last decision and made again (the record must reuse its nodes); one finished game in four is played on from an earlier roll with new dice; a side resigns now and then, before or after its roll. After every node: each side has at most 15 checkers on the board and bar and the rest counted off; no point holds both sides; a play is one of its roll's legal plays, bears off and hits as many as its steps say, and passes the turn; nothing else moves a checker; the cube is a power of two up to 64, centred only at 1, changes only on a take (doubles, goes to the taker), and is doubled only by a side with access; `result()` is there exactly when the game is over, with points = mult x cube. At the end `Game.fromText(g.toText())` saves as the same text, is the same tree node for node (kind, side, dice, position, cube, phase, result), and has the same result.
- **200 games, seeds 1 to 200 (143 s): no failure, nothing to fix.** 31,374 nodes checked; 145 doubles (129 taken, 16 passed); 358 branches, 466 take-backs replayed, 39 finished games played on; first finishes: 70 singles, 85 gammons, 19 backgammons, 13 passed doubles, 13 resignations; highest cube 4 (7 games), so the cap at 64 is covered only by the unit tests in `test/game.test.js` and `test/cube.test.js`. A second test checks that the soak's checks do fail on a record with a sixteenth checker, a cube that moved without a take and a cube at 3.
- **Ladder.** Only Seedling changed: `temp` 0.20 -> 0.18, `miss` 0.30 -> 0.27. Tried on the way (400 games, seeds 1 and 2): 0.16/0.24 gave 72% and 74% over Pebble, Sprout 68% and 63% over it; 0.17/0.25 gave 76% and 69%, Sprout 71% and 69%; 0.18/0.27 gave 68% and 69%, Sprout 71% and 72%. A step of 400 games carries about 2.5 points of noise either way. Final table (cubeless, each dice sequence played twice with the sides swapped, `node tools/levels.js a b games seed`):

| Pair | Upper level wins | Games | Seed |
|---|---|---|---|
| Pebble -> Seedling | 68% (270 of 400) | 400 | 1 |
| Seedling -> Sprout | 71% (283 of 400) | 400 | 1 |
| Sprout -> Reed | 69% | 400 | 1 |
| Reed -> Stream | 70% | 400 | 1 |
| Stream -> River | 72% | 400 | 1 |
| River -> Mountain | 58% | 100 | 1 |
| Mountain -> Dragon | 56% (20 of 36: 6, 7 and 7 of 12) | 36 | 1, 2, 3 |
| Dragon -> Phoenix | not measured | | |

  River -> Mountain is under the 60% target but over the 55% floor, on 100 games (about 5 points of noise). Mountain -> Dragon on 36 games cannot be told from an even match. The rows from Sprout up were measured by the controller before this task and are not affected by the Seedling change.
- **Built page** (`npm run build`, version a83a53ee10; `dist` served on port 8137 by a throwaway script and stopped afterwards; `?fast`): one classic `app.js?v=…`, stamped `style.css`, `engine-worker.js`, `weights/nets.bin.gz` and `weights/bearoff.bin.gz`, all 200. `window.gammon` present. Check 16.2: seed 11, level 5, no cube, played to the end from the hooks (26 player turns: 24 from the hint list, alternately its first and its last play, 2 forced), 30 checkers at every stop, no play refused, result 1 point to the AI, 115 nodes, no fallback read, coach on. Check 21.1: seed 5, level 7, cube on: `'roll'` with `canDouble`; `double(); double()` -> true, false; line `root roll play double take roll`, cube 2 owner 2, the double graded a blunder (0.388, as on the dev page). Console empty.
- **Dev page** (`http://localhost:8135/?fast`): seed 44, level 4, cube on, to the end (29 player turns, three doubles, one of them the AI's and taken, cube 8, 8 points to the player, 123 nodes), console empty. Mobile preset (375 x 812): `scrollWidth` 375 = `innerWidth`, nothing wider than the window, board 343 x 264, Roll, Double and Done on one row, the controls and the Coach card present by `read_page`.
- Tests: 277 of 277 in the full suite (2 new in `test/soak.test.js`, about 5 s).
- Hand-over: `docs/morning-notes.md` and `CLAUDE.md`.

## Final fix wave

One pass after the whole-branch review (verdict: ready with fixes). Brief: `.superpowers/sdd/2026-10-01-backgammon-coach/final-fix-brief.md`.

**1. The played move is read as deep as the best move.**
- `src/engine/engine.js`: `Engine.analyze(job, opts)` takes `opts.keys`, the position keys of plays that must be read as deep as the best whatever the filters say: a port of the `keyMove` part of gnubg's `FindnSaveBestMoves` (`eval.c`). A key play left behind by the filters is scored at the ply the candidates reached; where the filters stopped early (one candidate, nothing read deeper) and the key play is more than 0.03 from the best (`arSkillLevel[SKILL_DOUBTFUL]`, the threshold `analysis.c` passes), the best and the key play are both read to the full depth. The list is then sorted by the existing final ordering. The result echoes `keys`; without them nothing about a result changes (the fixture tests pass unchanged). The worker already forwarded `opts`; a worker test now proves `keys` arrive.
- `src/coach.js`: `needsKey(read, key)` says a read left the play at a lower ply than it was asked for and was not asked to carry it; `gradePlay` returns null while that holds. A read asked for the play is final: if the play is still below the best (out of time), the grade is made from what there is and carries `shallow: true`. The grade now holds `played.plies` and `best.plies`. `hintList` and a grade's `alternatives` list only plays read as deep as the best (the same defect in the Hint list; not in the brief).
- `src/coach-queue.js`: a roll is read with the plays made from it as key plays. A roll read before its play was made, which left that play at a lower ply, is read again with it (`node.reread`; the first read stays on show; the same engine is preferred, whose cache holds the first read). The second read is final whatever it brings (still shallow, or failed: the grade is marked shallow). When a second read replaces the first, the roll's plays are graded again from it, since the best play may now be another.
- `tools/explain-demo.js` passes the play made as a key play and throws if a grade ever sets plays of different depths side by side.
- **The review's three examples.** `3wPBEgSJBzyjBA` 5-6 `13/7 6/1`: was Blunder (0.161), is Best move. `PK5BwDC6zwkCAg` 3-1 `13/10 3/2`: was Blunder (0.116), is Inaccuracy (0.036). `ZN/AAShMr4MBMA` 3-2 `24/22* 8/5`: the review said "shown Best move, truly Inaccuracy (0.036)", but that is the play's 0-ply equity set against its own 2-ply equity: it is the roll's best play at 0-ply by 0.26, so the filter leaves one candidate and (as in gnubg) nothing is read deeper. With every play of the roll read at 2-ply it is still the best, by 0.20 (0.445 against 0.242). Pinned as Best move, with that measurement in the test.
- **Measured** (`local/ff-probe2.mjs`, the review's selection: the first 50 fixture positions, cubeful 2-ply, shallow plays within 0.25 of the best): 86 plays, 6 of them a roll's own best. Of the other 80, every one is refused a grade without a key; graded the old way 5 had the wrong grade (3 by two steps or more); graded from a keyed read 0 differ from an independent 2-ply measurement, all 80 are at the best play's ply, and 3 turn out to be the best play. (The review's count of 9 included 3 best plays set against themselves and 1 play measured against a best that was itself at 0-ply.)
- `node tools/explain-demo.js` seeds 1 to 3, flagged plays with a reason / without: before 7/3, 7/5, 8/5; after 7/3, 7/5, 9/4. Graded plays 47, 41, 38 as before.
- `test/worker.test.js`: "a search that was stopped never reports done" waited for progress from a 2-ply read of the opening 3-1, which has one candidate and so no 2-ply work; whether a progress message came depended on timing (a test added before it made it fail every time). It now uses 2-1.

**2. README**: the agreement with gnubg as measured numbers (0.00008 contact and crashed, 0.00018 race), the ladder paragraph says what the table shows, and Mountain reads one ply, Dragon and Phoenix two, Phoenix more candidates.

**3. A game with no roll yet** (`Game.fromText`): the header alone reads as a fresh game with its cube setting. No header and no moves still throws.

**4. Blocked storage**: `safeStorage` in `src/session.js` returns the browser's storage, or a store in memory when reading it throws or it is missing. `src/app.js` names `localStorage` once, inside that accessor (a page test holds this).

**5. Small items**: the cube's accessible name and tooltip (`access.js` `cubeLabel`; the tooltip is on areas of its own above the click areas, each acting as the slot under it); the rule of thumb in the take-or-pass window; win bar and stake line neutral before the opening roll; Learn text on the race, the cube in the middle and the keys; `dt` described the same way in `levels.js` and `coach.js` (in units of the cube before the double: twice the doubler's equity on the turned cube); `tools/selfplay.js` counts borne-off checkers from the plays' steps (`Position.off` is derived from the board it was checked against); soak tests for that and for a take that leaves the cube with the doubler; the after-game panel is emptied when hidden; the totals fixture in `test/coach.test.js` builds its pass with the cube before the double.

**6. Hand-over**: `docs/morning-notes.md` (rulings 29 to 34, gaps 13 to 17, Final review, numbers), `CLAUDE.md` (`opts.keys`, the grading rule, storage).

**Tests:** 301 of 301 (was 277), about 85 s. `npm run build` passes; build test passes.

**Browser** (`http://localhost:8135/?fast`, through the hooks; console empty after every check):
- (a) `setPosition` with `PK5BwDC6zwkCAg`, study mode, Normal depth: rolled 3-1; the first read had `13/10 3/2` at 0-ply (two plays at 2-ply above it) and no keys. Played it: `gammon.grade()` = Inaccuracy, loss 0.0364, `played.plies` 2, `best.plies` 2 (`13/12* 6/3`), `shallow` false; the roll's read has 1 key. `tryInstead()` true, the tried play graded Best at 2-ply. Same with `3wPBEgSJBzyjBA` 5-6 `13/7 6/1`: Best move, loss 0, the card says "Best move." and offers nothing better.
- A whole seeded game (seed 11, level 2, no cube, the player's side played by `aiMove(true)`): 49 plays, 38 graded, 11 forced, 0 waiting, 0 graded across depths, 0 shallow, the coach idle.
- (b) Study mode, new game, saved text `"backgammon 1 cube on\n"`, reload: message "Roll to see who starts.", no "could not be read"; win bar 50% with the names only, label "Chance of winning: even, before the opening roll.", no stake line.
- (c) Seed 3, level 5, cube on, the player doubled before a roll: taken, cube 2 owner 2, the double graded (Blunder 0.212). A set race position with the AI on roll: it doubled, the window opened with "The AI doubles. The stake goes from 1 to 2. Passing loses 1 point." and "As a rule of thumb, take if you still win about one game in four." (described by `doubleText doubleRule doubleKeys`); taken, cube 2 owner 1.
- (d) Cube labels: "The cube is in the middle: this game is worth 1 point." (shows 64; tooltip areas over `bar1` and `bar2`); offered: "The cube is offered at 2: taking plays on for 2 points, passing loses 1 point."; owned: "The cube is on 2: this game is worth 2 points. Only the AI may double." / "Only you may double."
- After-game panel: after a resignation 771 characters; after `newGame` hidden and empty.
- Blocked storage: with `window.localStorage` redefined to throw `SecurityError`, a fresh copy of the app module (`import('/src/app.js?blocked=…')`) booted without an error, score 0 to 0, and played and graded 3-1 `8/5 6/5` (Best). After a reload the real storage worked as before (score and game restored).
- The pane's stored state was reset at the end: `backgammon.v1` and `backgammon.score.v1` removed (the only keys the app writes), page reloaded without `?fast`: "You 0 · AI 0", a fresh game (the opening roll made by "Roll for me").

**Not done / to know**: nothing in the brief was left out. The second read of a roll costs a full read when it lands on another worker (gap 16 in the morning notes); it was not measured over a session. The graph's first dot is still the read of the opening position with Light on roll (gap 17). The blocked-storage check in the browser re-ran the app module in a page that had already booted; a first load with storage blocked by the browser's own setting was not tried.

## Feel pass 1

Four changes after the owner's first play session, on branch `feel-1` (cut from `master`). Not merged, pushed or published.

**1. Select, then place, always.**
- `src/turn.js`: `click()` on a checker that can move always returns `'selected'` and `targets()` lists where it can go, one place or several; the move is made by the click on a destination. A click on the picked-up checker's own point returns `'cleared'` (it used to pick the checker up again). A click on another checker that can move still picks that one up, unless that point is a destination of the checker in hand (then it moves there, as before). `forced` turns (one legal play, or none) are unchanged.
- New `Turn.movablePoints()`: the points (and `BAR`) that can start a move with the dice still to play, lowest first; empty when the play is filled in or finished. From `stepsFrom(...).next`, the same source `movable(point)` reads through `destinations`.
- `src/access.js`: `pickupPhrase(targets)` is what a pick-up says: "Picked up. It can go to 7.", "…to 7, 5 or 4.", "Picked up. It can bear off.", "…to 3 or bear off." (it was built in `app.js` and said "to off"). Keyboard: Enter on a checker picks up, Enter on a ringed point puts down, Enter on the checker again says "Put down."
- Text: the Coach card's opening tip (`openingTip` in `app.js`) and the last paragraph of "The rules in one minute" no longer say a checker with one place to go moves at once; they say click the dice, then a ringed checker, then where it goes.

**2. Dice you click to roll.**
- `src/view.js`: a `roll` layer above the click areas holds one persistent `<g class="roll-dice" role="button" tabindex="0" aria-label="Roll the dice">`: two faded dice (faces 5 and 3), the line "Click the dice to roll", and a transparent area over both. `state.rollable` shows it on the half of `state.rollSide || pos.turn`; `state.rolling` hides it. A click on it, or Enter or Space with the focus on it, calls the new `onDice` callback (a held key once; the keys are stopped there, so the page's Space handler does not roll a second time). It is built once and shown or hidden with the `display` attribute, so a focus on it survives a redraw. The faded dice have class `roll-die`, not `die`: `.l-dice .die` is still exactly the rolled dice.
- `src/app.js`: `rollable` is `canRoll()`, the same condition as the Roll button, so the guards are the same (one roll, nothing on the AI's turn, nothing while a double waits for an answer; in study mode the pickers stay and the dice roll at random). `onDice` is `roll()` then focus back to the board for a keyboard user. Status line: "Your roll: click the dice." / "Your roll: click the dice, or double first." / "Click the dice to see who starts." / in study mode "Dark to roll: click the dice, or double first."; a board click before the roll says "Roll first: click the dice."
- `style.css`: the dice at 45% until pointed at or focused (95%), a light panel under the pointer, a blue outline for keyboard focus.
- **"Roll for me" is off by default** (`DEFAULTS.autoRoll`). `readSettings` keeps a saved value, so a browser that played before still has it on until it is unticked. No test stated the old default; `CLAUDE.md`, the morning notes, the design and the plan were updated where they did.

**3. Roll effect.**
- `rollEffect(side, settled)` in `app.js`: sets `rolling = { side, faces }`, redraws the board with a new pair of faces every 60 ms (`ROLL.tick`; each die differs from its last face; `Math.random`, never the dice's own generator), and after 500 ms (`ROLL.ms`) clears `rolling` and calls `settled`. Two tracked timers (`later`): the tick chain and the end. So `settle()` waits, one `step()` ends it, and a throttled pane still ends on the end timer.
- The dice are decided first (`freshDice`, or the numbers given), the rattle plays once, and `game.roll(dice)` is made when the effect ends (`rolled()` for the player, inline in `aiMove` for the AI). Until then nothing knows the roll: no roll node, no announcement, no `Turn`, no highlights, and the AI's search has not started. `canRoll()` and `canDouble()` are false while `rolling`, so a second click, Roll, Space, Double and "AI move" do nothing; board clicks do nothing.
- `cancelRoll()` is called from `cancelAI()`, which every take-back, new game, step through the game, load, try-instead and resignation already calls: the timers are dropped and no roll is made. Such a roll was never on the record, so the next roll there is a new one.
- Skipped (the roll is made at once, as before) with `?fast`, `gammon.fast = true` and `prefers-reduced-motion: reduce`. Stepping through a game calls no `roll()`, so nothing animates.
- The view draws `rolling` dice as two (`die rolling`), none dimmed, without the luck note; a double settles as four, as before. Nothing is announced until `sayRoll` at the end; the status line (not a live region) says "Rolling…".
- The AI: its 450 ms pause and cube decision as before, then its dice in the air for 500 ms, then the roll, the search and the checkers.

**4. What can move is ringed.**
- `movableSlots()` in `app.js`: `turn.movablePoints()` as slots when the turn on the board is the player's own, the dice have settled, no checker is picked up, no preview is on, and the position is not an earlier one being stepped through (a roll gone back to with Try again counts as the player's). `renderBoard` passes it as `state.movable`.
- `src/view.js` draws a `circle.movable` on the top checker of each such slot in the targets layer, under the selection and destination rings; `style.css`: a 5-unit amber ring with a soft glow (destinations stay blue and filled, the selection thick yellow). Not a toggle.
- The cursor readout's "Can move." comes from `Turn.movable`, and a test holds the two to the same points.

**Hooks:** `gammon.state()` gains `rolling` and `movable`. `gammon.roll()` returns true when the roll is on its way; without `?fast`, `await gammon.settle()` before reading it.

**Tests:** 310 of 310 (was 301), 126 s on this run. `npm run build` and the build test pass.
- Changed for the new behaviour, `test/flow.test.js`: "a checker with one destination moves on the first click" (which in fact tested a forced play) is now "a roll with one legal play is filled in and waits for Done"; "undo takes back one checker move at a time" and "Done pressed twice makes one play" click the destination of the 6-point checker instead of expecting it to move by itself.
- New, `test/flow.test.js` (3): one destination is picked up and waits; the picked-up checker's own point puts it down and another movable checker is picked up; `movablePoints()`. `test/access.test.js` (2): `pickupPhrase`; the one-destination readouts and "Can move" on exactly `movablePoints()`. `test/view.test.js` (4): `rollable` (place, name, role, label, persistence), the dice button's click and keys, `rolling`, `movable`. All were written first and seen to fail.

**Browser** (`http://localhost:8135/`, through the hooks and DOM events; the pane was hidden, `document.hidden` true, timers not throttled; console empty after every run):
- (a) No `?fast`, seed 11, a real `click` event on `.roll-hit` at the opening: faces read at 20, 93, 170, 246, 324, 402, 480 ms were 5-2, 2-5, 5-2, 1-5, 5-3, 1-5, 5-4 (class `rolling`), `rolling` true, 0 roll nodes, `dice` null, "Rolling…", Roll disabled; after `settle()` 1 roll node (1-2, the AI started and played). The player's roll next: faces 4-5, 2-6, 6-5, 4-2, 3-1, 1-6 over 480 ms, then at 517 ms faces 1-6 = `state().dice` [1, 6], 1 roll node added.
- (b) A second click and `gammon.roll()` during the effect: `false`, still 0 roll nodes then, 1 after.
- (c) `newGame` 150 ms into the effect: at once `rolling` false, no dice, phase `opening`, 0 roll nodes, the faded dice back; the same 900 ms later. Also: `nav('prev')` 120 ms in, and `takeBack()` and `newGame` while the AI's dice were in the air: no late roll in any (roll count unchanged 900 ms later). One `gammon.step()` during the effect settles it at once (2-2, four dice, `movable` [5, 7, 12, 23]).
- (d) `?fast`: two whole seeded games through the hooks with "Roll for me" off, rolling with `gammon.roll()`: seed 11, level 5, no cube (99 nodes, 3 points to the AI) and seed 44, level 4, cube on (133 nodes, 6 points to the AI). Every roll was made synchronously, `rolling` never true, no play refused, the rings on the board equal in number to `state().movable` at every turn, console empty.
- (e) After 1-6 from the start: `state().movable` [5, 7, 12, 23] = a fresh `Turn`'s `movablePoints()` as slots, 4 rings. Click on slot 5 (one place to go): 0 rings, 1 selection ring, 1 destination ring at slot 4, `steps` '' (nothing moved), "Picked up. It can go to 5."; click on slot 5 again: "Put down.", 4 rings back; pick up and click slot 4: `steps` '6/5', `movable` [7, 12, 23] (= `Turn` after that step), 3 rings.
- (f) A real Tab key press could not be sent (the pane would not take input while hidden). By script: the dice button is the next element in tab order after the board (no positive tabindex on the page); with the focus on it, a `keydown` Enter was `defaultPrevented`, `rolling` true, a `keydown` Space during the effect added nothing; after `settle()` 1 roll node (2-4), focus on the board.
- (g) The AI's roll after the player's Done: 541 to 961 ms seven different pairs of faces with `rolling` true, 0 roll nodes, the last node still the player's play, its checkers where they were; 1038 ms the roll node (3-2) and settled dice; 1064 ms its first checker moved.
- Also: the take-or-pass window open: dice hidden, `roll()` false, Roll disabled. Study mode: pickers shown beside the faded dice, a click on the dice rolls at random, a picked 6-6 goes through the air and settles as four dice; the roller's half follows the side (`translate(280 500)` for Dark). Reduced motion (matchMedia stubbed): `roll()` true, `rolling` false, the dice at once. "Roll for me" on: the page rolls at 422 ms, in the air until 928 ms.
- Two screenshots did come through: the faded dice with the label on the player's half beside the AI's last roll, and the four rings after the roll.
- The pane's state at the end: score reset to 0 to 0, a fresh game, "Roll for me" off in its saved settings. The runs replaced whatever game was saved in the pane before.

**To know / not done:**
- A browser with saved settings keeps "Roll for me" as it was, which for anyone who played before is on (the brief asked for this). The owner's own browser needs it unticked once.
- The AI's dice settle about 1 s after the player's Done (450 ms pause + 500 ms in the air), where they used to show after 450 ms.
- At the opening the dice are thrown on the player's half and land on the half of whoever starts.
- A roll cancelled in the air is not on the record: the next roll there gives new dice (in a seeded game, the next of the sequence).
- Not tried: a real Tab press, a screen reader on the dice button, a phone (the label is 30 units in a 1300-wide board: small at 375 px, where the status line under the board says the same).

**Follow-up: old saves start with "Roll for me" off, once.** The owner never chose "Roll for me"; his save only held the old default. Saved settings now carry a version (`v: 2`, `SETTINGS_VERSION` in `src/session.js`, part of `DEFAULTS` so every save writes it). `migrateSettings(d)` (pure, in `session.js`; `readSettings` in `app.js` calls it first) reads a save without the version with `autoRoll` false and the version set; a save that has the version is left as it is, so a tick made afterwards is kept. This replaces the "to know" line above about unticking it by hand. One new test in `test/session.test.js` (written first, seen to fail). Full suite: 311 of 311, run after the last edit; `npm run build` passes. Browser: an old-shape save written into `localStorage` (no `v`, `autoRoll: true`, level 4), reload: `settings.autoRoll` false, the box unticked, level 4 kept, no roll made (phase `opening` after 1.2 s), and the save rewritten with `v: 2, autoRoll: false`. Then the box ticked and a reload: `autoRoll` true, kept. Console empty. The pane was left with "Roll for me" off, a fresh game and 0 to 0.

## October 2, 2026: codebase review

Added docs/code-review.md with five prioritized findings, verification evidence, recommendations, and review limits. Full suite: 311 passed, 1 failed (312 total); the failed two-ply fixture check returned seven expected deep plays in isolation, suggesting sensitivity to its default 15-second deadline. Focused mocked worker checks reproduced stalled-download and failed-worker retry behavior. No application fixes were made; other working-tree edits were left untouched.


## Feel pass 2

Two changes after the owner tried feel pass 1, on branch `feel-1`. Not merged, pushed or published.

**1. The turn ends by itself.**
- `src/app.js`: `endTurnSoon(node)` puts the commit on the tracked flow timer (`later`): `PACE.done` 350 ms after the last checker, `PACE.only` 900 ms for a roll with one legal play; both 0 under `?fast`. It is called from `onPoint` when a move makes `Turn.complete` true, and from `proceed()` for a turn that is complete when it appears (a forced play; a finished turn found after a reload). The timer makes the play only if the game is still on that roll and the turn is still that one. `holdTurn()` drops it: `undoStep()` (Backspace) and the first stage of Take back (checkers put back) call it; everything else that leaves the position goes through `afterChange()` → `proceed()`, which drops the flow timer first.
- `done(auto)` stays as the one place a player's play is made: the page calls it from the timer (what is being said is not cut off), `gammon.done()` and `gammon.play(text)` call it at once. A forced play is announced as "Only one play: 24 to 19, 19 to 13." in place of the play phrase (the roll was said just before); any other play as before ("You rolled 1 and 6 and played 13 to 7, 8 to 7."), once. The last checker no longer says "Moved … All dice played. Press Enter to finish your turn."; earlier checkers still say "Moved 13 to 7."
- Removed: the Done button (`index.html`), its wiring and its line in `renderNav`, Enter-as-Done in the page's key handler, `activate()` (Enter on the board is a click again, the view's default), the "Press Enter to make it" prompt, "Press Done" in the status lines, "Enter done" in both key lists, Done in the Coach card's opening tip. `access.js` had no phrase naming Done.
- Status line: during the pause the play as written ("13/7 8/7."), for a forced play "Only one play: 24/19 19/13."; afterwards, for the first three turns of each side (`turnOf(play) <= 6`) while there is a decision to go back to, "Take back (U) if you want to play your move differently." is added to the AI's "rolling…/thinking…" line and to the next "Your roll: click the dice." line. Take back's tooltip says what it does. No pop-up.
- A forced play at an earlier position (stepping through a game, not live) is not made by itself: stepping through with the arrows must not play. A play the player makes there by clicking is made, as a variation, as before.
- Study mode: the same for both sides. Find better moves yourself, Try instead, hints and grading were not touched; the grade follows the commit as it followed Done.
- Tests: `test/flow.test.js` "a roll with one legal play is filled in and waits for Done" → "…and complete: the page makes it by itself"; "Done pressed twice makes one play" → "a finished play is made once"; new "a turn is complete exactly when its steps make a legal play, and a put-back checker makes it unfinished again" (the contract the page's timer rests on; it passed as written, the `Turn` needed no change). The page test's id check passes with `btnDone` gone from both files.

**2. Stronger rings.** `src/view.js` draws two circles per movable checker at radius 45: `movable-edge` (dark, drawn first) and `movable` over it. `style.css`: edge `#2b1700`, 15 wide, 85%; ring `#ff9f1a`, 10 wide (was `#ffc93c`, 5), glow `drop-shadow(0 0 7px rgba(255,170,40,.95))`, `movable-pulse` 1.6 s ease-in-out infinite (opacity to 55% and back), no animation under `prefers-reduced-motion`. Destinations stay blue and filled; the selection stays yellow and is never on show with the rings. The view test now checks the edge under each ring (written first, seen to fail).

**Tests:** 312 of 312 in the full suite, run after the last code edit (was 311; 159 s on a busy machine). An earlier full run that day failed one test, the 2-ply fixture test in `test/search.test.js` (a read ran out of its time while another session was also running the suite); alone it passed, and the next full run was clean. Nothing in the engine was touched. `npm run build` passes.

**Browser** (`http://localhost:8135/`, hooks and DOM events, pane hidden; another session was running the suite at the same time, so the machine was slow and some scripts had to be split):
- (a) No `?fast`, seed 11, level 2: dice clicked, 1-6, then clicks on slots 12, 6, 7, 6 only. 11 ms after the last: 1 play node, "13/7 8/7."; 381 ms: 2 play nodes, the AI's turn begun ("AI (Sprout) is rolling… Take back (U) if you want to play it differently.", since reworded to "your move"); 854 ms its dice in the air; 1370 ms its roll node. Said: "You rolled 1 and 6 and played 13 to 7, 8 to 7." once.
- (b) Backspace 150 ms into the pause: `steps` '13/7', `canDone` false; 900 ms later still 1 play node, phase `play`, rings on [5, 6, 7, 23], "Your move: 1-6."
- (c) Take back (the U key) while the AI's dice were in the air (180 ms after the auto-commit): at once phase `play`, dice [1, 6], no steps, rings on [5, 7, 12, 23], no roll node added; the same 2.5 s later (5 nodes throughout). Take back while the AI was moving its checkers (after its roll node): the same roll, nothing more 2.5 s later. Take back after the AI had finished: the same roll, 7 nodes before and after.
- (d) A set position with one legal play, rolled 6-5: 524 ms the roll with "24/19 19/13" filled in and "Only one play: 24/19 19/13."; 1440 ms the play node made (916 ms later). Said: "You rolled 6 and 5.", then "Only one play: 24 to 19, 19 to 13."
- (e) `?fast`: seed 44, level 2, cube on, to the end (21 player turns: 11 by `gammon.play`, 10 by board clicks alone and the turn ending itself; 147 nodes, 3 points to the AI), and seed 11 in study mode to the end (38 turns, half by clicks; 97 nodes); no play refused, console empty. A level 5 game was too slow to finish inside one script on the loaded machine and was not completed.
- (f) `document.getElementById('btnDone')` null; no "Done" in the page's visible text, in any `aria-label` or `title`; no "Enter done".
- (g) Ring: stroke `rgb(255, 159, 26)`, width 10px, radius 45, animation `movable-pulse 1.6s ease-in-out infinite`, filter `drop-shadow(rgba(255, 170, 40, 0.95) 0px 0px 7px)`; edge `rgb(43, 23, 0)` 15px at 0.85. Two screenshots came through (study mode, light to play 3-1 and dark to play 6-4): the rings are plain on both colours and on both point colours.
- The pane was left with a fresh game at the opening roll, 0 to 0, "Roll for me" off.

**To know:**
- A finished turn restored by a reload is made by itself 350 ms after the page starts.
- The hint about Take back is on the status line only; it is not spoken.
- `docs/code-review.md` and the "codebase review" entry in this file appeared in the working tree while this pass was under way, from another session; they are not part of these commits.

## Code review fixes

The five findings of `docs/code-review.md` and its notices recommendation, on branch `feel-1`, one commit each. Not merged, pushed or published.

1. **Build output (High).** `node tools/build.js --out <dir>` cleared whatever `<dir>` named (`--out .` would have deleted the repository). Now `tools/build-guard.js` refuses, before anything is touched and with exit code 1: the repository, anything above it, a drive root, anything inside `src/`, `tools/`, `test/`, `weights/`, `docs/`, `.git/` or `local/`, a path that is a file, and any other existing directory that holds files without the marker `.backgammon-build`. Every build writes the marker; `dist/` under the repository is always allowed. The build now reads, bundles and zips in memory first and only then clears and writes, so a failing build leaves the last output as it was.
2. **Engine data download.** The download of the nets and the bearoff table (headers and bodies together) has a deadline: `DOWNLOAD_MS`, 30 s, in `src/engine-client.js`, by `AbortController` and a timer that answers by itself. At the deadline the workers are sent the same `{ error }` message as for a failed download ("the engine's data took too long to arrive"), so they play by pip count and the coach goes off with its usual line.
3. **Worker failure and retry.** After a worker error the engine handle is marked failed, the broken worker is terminated, the search in hand resolves null and `Engine.onError` is called once. The next `search()` starts a new worker, sends it the engine data again and runs there: one new worker per search asked for, so a worker that can never start is not rebuilt in a loop. Messages and errors from a worker that has been replaced are ignored. "Press AI move to try again" is now what happens. A coach engine that breaks still turns the coach off (the simpler of the two choices: `coachFailed` → `CoachQueue.turnOff()` drops everything being read, so `settle({ coach: true })` resolves; an existing test in `test/coachqueue.test.js` covers it).
4. **Autosave failures.** `safeStorage` (`src/session.js`) now returns an accessor with `durable`: it probes a write and a removal of a throwaway key (`backgammon.probe`) as well as a read; the stand-in in memory is never durable; a storage that reads but refuses writes is still used (an earlier save is read) and is not durable; afterwards `durable` follows the last write. `saveScore` and `resetScore` return whether they got through. The page (`kept()` in `src/app.js`) shows one line under Save game / Load game, "Your game is not being saved in this browser. Use Save game to keep it.", for as long as it lasts, says it once in the status line when it starts, and takes it away when a later write works. The score uses the same storage and the same line. Play is unchanged. `gammon.storage` and `state().notSaved` are there for tests.
5. **Fixture tests and the wall clock.** Every read in `test/search.test.js` and `test/cube.test.js` now runs under `slowly` (`test/helpers.js`: `Date.now` jumps a minute at each look), and every read deeper than 0-ply whose result is asserted asks for `maxTime: Infinity`. With the slow clock and without the option, five tests failed (the 2-ply fixture test among them), which is the failure the review saw under load; with it they pass. The two time-out tests keep `maxTime: 0`. No tolerance was changed. Also without a limit now: the three 1-ply reads in `test/worker.test.js` that count deep plays, and the seeded tools `tools/selfplay.js` (so `test/soak.test.js`), `tools/levels.js` and `tools/explain-demo.js`. Found on the way: the read before a roll (`preroll`) has no time limit at all, so the cube fixture tests never depended on the clock; they carry the option anyway.

Also done, from the review's recommendations: **the notices go with the game.** `THIRD_PARTY_NOTICES.txt` is copied into the site and the ZIP beside `LICENSE`, and the page footer links it ("notices"). The dev server now serves `.txt` as text (after its next restart).

Not done here, to decide with the owner:

- **A browser integration suite.** It needs a browser automation runner, and the project has no dependencies. The page was checked by hand through the hooks instead (below).
- **Splitting `src/app.js`.** A refactor for its own session, after page-level tests exist to hold it.

**Tests** (each written first and seen to fail): `test/build.test.js` (the refusals, on a copy of the repository in a temporary directory so that a broken guard deletes the copy; an empty, a marked and a new directory accepted; a build broken on purpose in the copy leaves the last output intact; the guard function by itself; the notices in the site and in the ZIP), new `test/client.test.js` (a download that never answers, headers without a body, a normal download; a worker that breaks before a search, during one, twice in a row, and in a pool), `test/session.test.js` (`durable`), `test/page.test.js` (the line by Save game, the notices link). Full suite: 329 of 329, 114 s, run once after the last code change. `npm run build` passes.

**Browser** (`http://localhost:8135/`, hooks, pane hidden):
- `?fast`, seed 11, six turns: plays graded from 2-ply reads, coach on, no fallback, the save line hidden, console empty.
- `gammon.storage.setItem` made to throw, then three turns: the line under Save game shown, the sentence in the status line and announced once (not again on the later turns), play went on (11 nodes); `setItem` put back and one more turn: the line gone, `durable` true, the game in storage.
- A spare `Engine` given a worker error, then a search: answered by a new worker ("8/5 6/5" for 3-1, no fallback).
- `?noweights`: "The coach is off: its data could not be loaded.", five turns played by pip count.
- The built page (`/dist/?fast`): six turns graded at 2-ply, the save line shown and cleared the same way, the notices file served and linked from the footer.
- The pane was left on `http://localhost:8135/` with a fresh game at the opening roll, 0 to 0, storage as it was.

**To know:**
- A custom `--out` directory made by a build from before this change has no marker and holds files: the build refuses it once. Empty it, or delete it, and build again.
- The marker file `.backgammon-build` is in `dist/` (so it is published with the site; it is one line of text) and not in the ZIP.
- The refusal tests copy `src/` and `weights/` to a temporary directory four times, and build there.
- The opponent's worker is rebuilt on the next search whatever broke it, also after an exception inside a search; the page says so each time through `Engine.onError`.
- When the storage is not durable from the start (site data blocked), the line and the status sentence appear when the page opens.
- CLAUDE.md said the movable ring had a dark edge and a pulse; it is a plain yellow ring again (commit 2507a70). Corrected, with the Feel pass 2 notes.

## Browser tests, Task 1: the driver and the runner

Branch `tests-and-split`. A Chrome driver with no dependencies, a runner, and the driver's own tests; nothing in the page changed.

- `test/browser/cdp.mjs`: the trailer rig's DevTools client, copied (header comment and time-out message only changed).
- `test/browser/chrome.mjs`: `findChrome` (`CHROME` if the file exists, then the platform's usual places; `GAMMON_NO_DEFAULT_CHROME` skips those), `launch` (headless Chrome, `--remote-debugging-port=0`, a fresh `gammon-chrome-*` profile, the first page target, `Inspector`/`Page`/`Runtime` enabled, `said()`), `waitFor`, `killTree`, `onCleanup`. Adapted from the rig's `browser.mjs`, without the trailer parts.
- `test/browser/server.mjs`: a static server on 127.0.0.1 and a free port, 403 for anything outside its root.
- `test/browser/run.mjs`: `npm run test:browser` builds into a new temporary folder (`--no-zip`), serves it, runs `test/browser/*.test.mjs` one file at a time with `GAMMON_URL` and `CHROME`, and removes the folder. `--dev` serves the repository; other arguments are test files. Exit 0 / 1 / 3 (Chrome not found). With no test files it stops rather than letting `node --test` search the whole repository. `npm run test:all` runs both suites.

Beyond the brief, each found while testing the driver:
- A call that fails because the session ended carries the reason as it stands once Chrome's exit is known. Killing the tree on Windows can crash the renderer (`Inspector.targetCrashed`) or close the socket a moment before Node sees the browser exit, so such a failure waits up to 1 s for the exit, and an exit outranks an earlier reason ("Chrome exited (code 1), after: the page renderer crashed …").
- `close()` waits for Chrome to be gone (5 s, then a plain kill and 2 s more); should it still be there, it lets go of the child handle (which would otherwise hold the test process open for good) and throws "did not exit when closed". A profile that cannot be removed also throws. The waits clear their timers, so a finished test file ends at once (a stray 5 s timer held it open at first).
- `waitFor` cuts off a try that never settles at the deadline, names the last error a try threw, and awaits `context()` (it will be `gammon.state()` through the page).
- `connect` is given the startup deadline (30 s), as are DevToolsActivePort and the page target.

**Tests** (`test/browser/driver.test.mjs`, 7): `findChrome` order; `waitFor`'s message; the server's 404 and 403; a launch that evaluates, hears a `console.error`, times a call out, and closes twice leaving the process gone; the runner with no Chrome exits 3 with its message in under 5 s (given `--dev` and a missing file, so a broken guard fails at once instead of running this file again); Chrome killed under a call in flight: that call and a later one fail with "Chrome exited", the later one at once, and `close()` still resolves; no `gammon-chrome-*` profile from the run is left. Seen failing first for missing modules; the Review Focus tests were checked by mutation (no default-place skip, no exit reason, no profile removal, an unkillable Chrome): each makes a test fail, none hangs.

`npm run test:browser`: 7 of 7 against the build, about 8 s, exit 0; with `--dev` likewise. `npm test`: unchanged count (the `.mjs` files are not picked up).

**To know:**
- Killing Chrome's tree by `taskkill /T /F` often crashes the page's renderer before the browser exits, so a test that kills Chrome may see either reason first; the driver reports the exit.
- A test that starts a call and then kills Chrome must settle the call's promise at once (`.then(ok, e => e.message)`): a rejection left unhandled while awaiting `kill()` makes `node --test` end the test early, before its `finally` has closed Chrome.

## Browser tests, Task 2: page helpers and the play scenarios

Branch `tests-and-split`. What every later browser test plays with, and the first eight tests of the page.

- `test/browser/page.mjs`: `openBrowser()` (one Chrome per test file) and `open({ query = '?fast', storage, expectErrors, viewport })`, which clears the origin's storage, writes `storage` if given and opens the page. The page object: `eval`, `state`, `settle`, `until` (a page expression polled to truthy, with a deadline), `click(slot)` / `clickDice()` / `clickSel(selector)` (mouse events through `Input.dispatchMouseEvent` at the element's centre; refused, with the state, when something else is on top there), `press(key, { hold })`, `text`, `visible`, `count`, `storage`, `reload`, `newGame`, `legal`, `playTurn({ pick })`, `errors`, `done()`. Every call into the page has a 20 s deadline; a wait that runs out says what it waited for, the game's state and what the page logged.
- `src/app.js`: one read-only hook, `gammon.legal()`: the legal plays of the roll on the board in slots, with what `state().steps` reads after each step (`playTurn` checks each click against it). Nothing else in the page changed.
- `test/browser/play.test.mjs`: a turn by clicks only (dice, checker, ring; the turn ends by itself and the AI replies); one destination waits for the click (one ring, nothing moved, then `24/19`); one legal play plays itself with the page's real pauses ("Only one play: 24/19." while pending, then the play node); no legal play passes by itself twice running (both sides on the bar against closed boards); a whole game by clicks with the cube off (seed 11: 30 checkers in the position and drawn after every turn, the score panel names the winner); a whole game with the cube on (the AI doubles once, the player takes; the score is the game's points, in the header too, `root.scored`); storage that does not carry over (Review Focus 4), and storage given to `open()`.

**Tests:** written first; RED: every scenario but the no-legal-play and storage-given ones failed on `gammon.legal is not a function`; GREEN after the hook. Checked by mutation: without the storage clearing in `open()` the carry-over and cube tests fail; a `console.error` in a test fails it through `done()`. `npm run test:browser`: 15 of 15 (7 driver, 8 play), about 35 s; the play file also passes with `--dev`. `npm test`: 329 of 329.

**To know:**
- The plan's blank page for clearing storage, `LICENSE`, has no extension, so the test server sends it as `application/octet-stream` and Chrome treats it as a download (`net::ERR_ABORTED`). `open()` uses `THIRD_PARTY_NOTICES.txt` (same origin, served as text) instead.
- Console errors are collected by `page.mjs` itself, not from `said()`, which keeps only the last 20 and so cannot be counted from an index.
- In seed 44's cube game the AI never doubles; the cube test uses seed 48 (seeds 44-55 tried; 47, 48, 50 and 52 double once) and asserts that a double was taken.
- The page saves a fresh game as soon as it opens, so "storage empty before the game starts" is checked as: no key but `backgammon.v1`, and that one a game not yet started (empty path), the board at the opening, the header 0 to 0.
- "Board, bar and borne off add up to 30" holds by construction in the position (`off()` is 15 minus the rest), so the test also checks no side has more than 15 on the board and that the board draws 30 checkers.
- No fault in the page was found by these tests.

## Browser tests, Task 1, fix round 1

The review's findings on the driver, all fixed. Task 2's files (`page.mjs`, `play.test.mjs`, `src/app.js`) are untouched.

- **The reason when Chrome dies** (could flake). `cdp.mjs` keeps the first reason it is given. If the renderer crash came before the exit, later calls still carried the crash message, and `why()` let it through because it matched only the current reason. The reason now lives in `ending()` (`chrome.mjs`, exported). It remembers every reason given. A failure carrying any of them, or the socket closing, counts as the session ending: it waits up to 1 s for the exit, then reports the reason as it stands ("Chrome exited (code 1), after: the page renderer crashed …"). Four tests drive it in a fixed order through a fake session that fails like `cdp.mjs`, with no Chrome:
  - crash, then exit;
  - socket closed, then exit;
  - a crash with no exit, and errors of other kinds passed through untouched;
  - a reason given before the session is attached.
- **`waitFor`'s context has a deadline.** `context()` gets `CONTEXT_MS` (2 s). After that, or if it throws, the line reads "context: unavailable (…)".
- **`waitFor` and non-finite `ms`.** `Infinity` and `NaN` are refused with a `TypeError`. The rule is that every wait has a deadline, and `Infinity` used to make the per-try timer fire at once. A negative `ms` still allows a single try. Timers are capped at 2^31-1 ms.
- **`waitFor` is pinned** for a try that never settles, a try that throws every time (the message names the last error), a context that throws, a context that hangs, and a non-finite `ms`.
- **`server.mjs`.** A NUL in the decoded path answers 400; before, `fs.readFile` threw out of the handler and ended the process. The whole handler sits in a try, so anything else answers 500 rather than throw. Also tested: a broken escape answers 400, and the server keeps serving afterwards.
- **`launch`.** If `spawn` throws synchronously (a NUL in the path, for instance), the profile is removed before the error goes on.
- **`run.mjs`.**
  - An unknown option exits 1 with "Unknown option … The options are: --dev; …", before Chrome is looked for.
  - A signal stops the test child too. On POSIX the signal is passed on; on Windows, Ctrl+C and Ctrl+Break already reach the child through the console. The child gets 5 s to close its Chrome, then its tree is killed, and the runner exits 130.
  - Cleanup runs once.
  - A failing test file gives exit 1, now pinned with `test/browser/fixtures/fails.fixture.mjs` (outside the runner's default list).
- The runner tests start the runner without `NODE_TEST_CONTEXT`, so its `node --test` acts as a top-level run.

**Tests.** `driver.test.mjs` has 18 tests, all passing. Each fix was undone on its own, and the test for it failed:
- `why` matching only the current reason;
- no deadline on `context`;
- non-finite `ms` accepted (the file hangs and is cancelled);
- no NUL check (500 instead of 400);
- no cleanup when `spawn` throws (a profile is left);
- unknown options ignored;
- the runner always exiting 0.

`npm run test:browser` (driver and play): 26 of 26, exit 0, 38 s. `npm test`: 329 of 329.

**To know:**
- The signal handling in `run.mjs` is not covered by a test. On Windows a signal cannot be sent to a node process so that its handlers run (`process.kill` terminates it).
- The server's outer try is shown to work (the no-NUL-check mutation answered 500 instead of crashing), but no request reaches it while the NUL check is in place.

## Browser tests, Task 3: changing your mind, and the dice

`test/browser/mind.test.mjs`: scenarios 7 to 12 of the spec, one test each. All run with the page's own pauses (no `?fast`) except 8 (Take back after the turn), which is not about a pause. All use seed 5 and AI level 5 (it reads at 0-ply, so its turn is mostly the page's own pauses).

- **7.** A play of two steps is made by clicks, and Backspace comes in the 350 ms pause. Afterwards there is no play node, the play less its last checker is on the board, and the rings are back. The last checker again: one play node.
- **8.** Take back (the `#btnUndo` button) after the AI has replied. The test checks: the same roll node, the same dice, nothing moved, no node gained. A second legal play there is a second child of that roll node.
- **9.** `u` while the AI's dice are in the air, and again (after the same play, which is the same node) while the AI plays the roll it has on the record. Each time the player is back at the roll with no node gained, and 2.5 s later the record and state are unchanged.
- **10.** `gammon.newGame({ seed: 5 })` while the player's opening dice are in the air, and again while the AI is at work. It is called inside the same page script that checks the condition. Each time the game is at its opening at once and 2.5 s later: one node, nothing rolled, no console error.
- **11.** Click the dice, then click again at the same place while the dice are in the air. The faces are read from each die's `data-value` as fast as the page answers. The test checks:
  - two passing faces and no `dice` at every read;
  - at least two different pairs seen;
  - after `settle()`, the faces show the roll, and that roll is the one seed 5 gives for a single roll;
  - one roll node.
- **12.** A double click on the dice, Space twice, and Space held each end with one roll node, holding the dice of a single roll. A double click on a destination ring moves one checker.

How the tests know when an input arrived: a probe on the window, in the capture phase (before the page's own handlers), records `__snap()` (the record's size, where it stands, the turn) at each key and click. So 7 checks that Backspace came while the turn was complete and not yet made, 9 that `u` came while the dice were in the air or the AI was playing, and 11 that the second click came during the roll effect. "Nothing arrives late" is `waitFor(() => Date.now() >= t0 + 2500, …)`, not a sleep.

Review notes from Task 2, carried out here:
- `play.test.mjs` test 1's loop has a cap. It throws with the state after six tries.
- `page.mjs` enables the `Log` domain and collects entries of level `error` (a resource that failed to load), so a 404 fails `done()`. One exemption: `/favicon.ico`, which Chrome asks for on the plain-text page `open()` visits to clear storage (the game page names its icons). Without it, the first test of every file failed. A 404 on the game page was checked to fail `done()` (a one-off test in `local/`).
- `play.test.mjs` test 4's status regex holds each round's dice (`You rolled 6-5: no legal move.`).
- `goto`'s wait carries a context: the address being loaded, and the errors logged so far.

`page.mjs` also gains `clickAt(point, clickCount)`. `clickSel`, `click` and `clickDice` now return the point they clicked, and the dice selector is exported as `DICE`. Once the dice are in the air the dice button is hidden, so a second click "on the dice" has to go to the same point without the cover check.

No view change was needed: each die already carries `data-value` (`BoardView.die`), and the view tests already read it.

**Checks that the tests can fail.** Each mutation below was made to `src/app.js` alone, run with `--dev`, then undone.

Caught:
- Backspace not handled: 7 fails.
- `cancelAI` without `cancelRoll`: 9 and 10 fail.
- Take back aimed at the AI's decision: 8 and 9 fail.
- `canRoll` true while the dice are in the air: 12 fails. A second Space draws new dice. There is still one roll node, so the test also compares the roll with a single roll from the same seed.
- The faces not changing in the air: 11 fails.

Not caught, because the outcome is still right (a second guard holds):
- `undoStep` without `holdTurn`: the end-of-turn timer still fires, but `done()` refuses an incomplete turn.
- A held key acting again: the second `roll()` finds the dice in the air.
- The AI's checker steps going on after a take-back (its timer kept and the token check removed): the late `commitPlay` hands `game.play` the AI's steps at the player's roll, and it refuses them. So nothing reaches the record. Only the late checker sounds and the board's animation would show it.

**Tests.** `mind.test.mjs` 6 of 6, four runs running, about 32 s a run. `npm run test:browser`: 32 of 32, exit 0, 70 s. `npm test`: 329 of 329.

No fault in the page was found by these tests.

**To know:** in one early run of `play.test.mjs`, the file's `after` hook failed with "Chrome (pid …) did not exit when closed". Every test had passed. It did not happen again in any of the 16 later runs (each closes its Chrome).

## Browser tests, Task 4: the cube and the score

`test/browser/cube.test.mjs`: scenarios 13 to 16 of the spec, with `?fast`.

The positions: a race with every checker home, the leader on 54 pips (`{0:2, 1:2, 2:3, 3:3, 4:3, 5:2}`) and the trailer on 71 (`{1:1, 2:2, 3:3, 4:3, 5:6}`). Read by the engine at 2-ply (level 7), cubeful, centred cube, the leader on roll: wins 0.902, no double 0.974, double/take 1.547. That is a double and a clear pass. Level 7 doubles there and passes. It doubles only while no-double is under 1. Other race leads were read on the way (a script in `local/`): with the trailer on 64 to 84 pips the engine says double/pass, but from 79 pips no-double reads 1.000 and level 7 would not double; from 93 pips it is too good.

- **13.** The player on the leader's side, AI level 7, seed 13. Double is enabled; a click on it, a second click at the same place at once, and a third after `settle()`. The AI passes: `how: 'pass'`, one point, header `You 1 · AI 0`. The test accepts a take too (cube `{ value: 2, owner: 2 }`). One double node, one answer.
- **14.** The AI on the leader's side, to roll (`turn: 2`), seed 14. The dialog is up and `mustAnswer` holds. Escape, a click on the board and a click on Roll (both at the element's centre, under the dialog's backdrop) change nothing. `t` takes: cube `{ value: 2, owner: 1 }`, the dialog closed. Again: `p` passes, header `You 0 · AI 1`. Again: two quick clicks on Take make one take node. Then a fresh page: seed 48 at level 2 (as play test 6) played by `playTurn` to the AI's first double (bound 80 turns), a reload, the dialog up again at the same record (same node count and kinds; node ids are given afresh by the reload), and `t` takes.
- **15.** Seed 48 at level 2, coach Quick, finished by clicks, every double taken. The score after a reload is the same. `u` from the final position, then the game finished again: the score is unchanged and `game.root.scored` stays true.
- **16.** The AI doubles in the clear-pass position, the player takes. After `settle({ coach: true })` the cube grade is `take`, right `pass`, with a loss. `tryCube()` ends the game on a tried line: header still `You 0 · AI 0`, the panel says "The line you tried", the root is not marked as counted. `backToMine()`, `u` to the dialog, `p`: the score is `You 0 · AI 1`, the panel says "Game over", and no "Back to my move" button is on the page.

**Escape on the take-or-pass dialog.** The first runs of 14 failed 4 times in 5 at "Escape leaves it up". Chrome makes the dialog's `cancel` event cancelable only after a user activation since the dialog opened. The AI's double comes with none, so `preventDefault()` does nothing and the dialog closes. The page's `close` listener then opens it again, a task later. That is how the page is meant to work (the comment above the listener says so), so it is not a fault. The test now waits, with a deadline, for the `cancel` event to have come and the dialog to be up. A probe confirmed both cases: no activation, cancel not cancelable, closed then back; after a click, cancelable and never closed.

**Checks that the tests can fail.** Each mutation was made to `src/` alone, run with `--dev`, then undone.

Caught:
- `scoreGame` without the `isTried` check: 16 fails.
- `scoreGame` without the `root.scored` check: 15 fails.
- `answered` without `keepLine` for the player's answer: 16 fails (the pass made again is still a tried line).

Not caught, because the outcome is still right (a second guard holds):
- The dialog's `cancel` listener removed: the browser closes the dialog and the `close` listener opens it again.
- The `close` listener removed: `render()` also calls `syncDoubleDlg()`, and the coach's reading renders, so the dialog usually comes back within the deadline.

**Tests.** `cube.test.mjs` 4 of 4, five runs running, 20 to 28 s a run. `npm run test:browser`: 36 of 36, exit 0, 80 s. `npm test`: 329 of 329.

No fault in the page was found by these tests.

## Browser tests, Task 3, fix round 1

The review's findings, all fixed.

- **Held keys.** Scenario 12's held Space could not see the `e.repeat` guard (`app.js`, the document keydown handler), because the repeat's `roll()` finds the dice in the air anyway. The guard matters for `u` and Backspace, so:
  - Test 7 now holds Backspace after the play. It must put back one checker, not two.
  - Test 8 plays a second choice and then holds `u`. It must go back one decision (to that roll), not two (to the first).
  - The probe checks that each hold arrives as a press and an auto-repeat.
- **Late moves.** The "nothing late" snapshot now has the checkers the board draws and the number of sounds played. The probe wraps `gammon.sounds` (the page's own `SOUNDS`) and records each effect with the node current at the time.
  - A stale AI step is *not* drawn: `app.js` draws `anim` only when `anim.node` is the node shown, and after a take-back that is the player's roll. Its checker sound is still played, and that is what the test now sees.
  - Test 9's second take-back now waits until the AI has put down its first checker (heard on its roll node), so more steps are still on their way.
- **The wait** is 3.5 s: the AI's whole turn by `PACE.aiRoll + ROLL.ms + 4 * PACE.aiStep + 500` (about 3.1 s), rounded up. The comment names the constants.
- **Backspace in the pause.** Test 7 sends the last ring click and the held Backspace in one burst (`page.mjs` `burst`, with `mouseClick` and `keystroke` exported; `cdp.mjs` writes each message to the socket at once, in call order). It still asserts the key landed with the turn complete and not yet made.
- **Scenario 12's** first case is renamed: a click on the dice and a second where they were (the button hides once the dice are in the air, as in 11).
- **Favicon.** `server.mjs` answers 204 for a missing `/favicon.ico`, and `page.mjs` no longer exempts it. New `page.test.mjs`:
  - a fresh page logs nothing over a second of real time; with the server's 404 put back, this test fails on the favicon;
  - an image the game page cannot load makes `done()` throw, naming the file.
  - `driver.test.mjs`'s serve test checks the 204.
- **Chrome's exit** (`chrome.mjs`):
  - `close()` waits up to 15 s (was 5 s). Chrome counts as gone on its `exit` event, or when `pidAlive(pid)` says so (signal 0; only `ESRCH` means gone), polled every 100 ms.
  - In the fallback, `killTree` runs again before `SIGKILL`.
  - `killTree` returns taskkill's status and output (`stdio: 'pipe'`), and the "did not exit" error carries it.
  - `pidAlive` is tested without Chrome: a fake `kill` (delivered, `ESRCH`, `EPERM`), this process, and a child that has exited.

**Mutations, run again on `src/app.js` (then undone):**
- Caught now:
  - removing the `e.repeat` guard: 7 and 8 fail;
  - the late AI (its timer not dropped, and no token check between steps): 9 fails (18 sounds against 17 expected, board unchanged), and so does 10.
- Still caught: Backspace not handled (7), `cancelAI` without `cancelRoll` (9, 10), Take back aimed at the AI (8, 9), `canRoll` ignoring `rolling` (12), faces that never change (11).

**Tests.** `npm run test:browser`: 39 of 39, exit 0, 100 s. `npm test`: 329 of 329. The Chrome teardown flake was not seen again, so the new exit check has not yet met the case it is for.

## Browser tests, Task 5: the coach

`test/browser/coach.test.mjs`, scenarios 17 to 19. Each page sets Coach depth Normal and "Coach explains for" Strong player through the page's own selects. A probe records every text the live region (`#announcer`) holds, and the state at each key as it arrives.

- **17. A poor play graded at one depth.** Seed 1 at level 3, cube off: the last legal play of the player's first roll (the opening 4-1, 6/5 6/2) is a blunder at 2-ply (seeds 1 to 6 tried: 1, 3, 4 and 5 give a poor play on the first turn, 2 and 6 on the second). Up to five turns, else it fails with the grades seen. Asserts `grade().played.plies === grade().best.plies` (both 2, not shallow), the card names the better play ("better was …", "Try … instead"), and the verdict is said once in the live region, in words for the ear ("Coach: Blunder: 6 to 5, 6 to 2 — better was 24 to 23, 13 to 9.").
- **18. Try it instead, Back to my move, Find better moves yourself.** `tryInstead()` makes a second play node under the same roll, with the same dice and the coach's steps; read in the same script, before the AI replies, the board draws that position checker for checker. `backToMine()` returns to the node the player was at, with the tried line kept. Then `#optFindYourself` is clicked on, and the next poor play's card does not hold the better play's text until the Show answer button (`button[data-act="reveal"]`) is clicked. Last, the coach's first hint is played by clicks, graded best, and `tryInstead()` returns false with the record unchanged.
- **19. Take back while the coach is reading.** The play is made by clicks as soon as the dice land and `u` is pressed at once. The probe shows the key came after the play, with the coach reading and the play not yet graded. After `settle({ coach: true })`: the coach has graded the abandoned play, no grade off the line to the board's position is announced (`node.announced`), the live region said "Taken back." and never "Coach:", `coachBusy` is false, and the console is clean.

`page.mjs` gains `record()` (the record's size by kind and where it stands), which `cube.test.mjs` had for itself; that file now uses it.

**Seen, not a fault.** After Show answer, the Try button that takes its place lies under the pointer, and Chrome's pointerover on it previews the coach's play on the board: the dice are hidden until the pointer leaves the card. Test 18 moves the pointer off the card, as a player would.

**Mutations on `src/app.js` (then undone):** `announceGrade` without its `cardEntries().includes(node)` guard: 19 fails (the abandoned play announced). `findIt` always false: 18 fails.

**Tests.** `coach.test.mjs` 3 of 3 in 22 s. `npm run test:browser`: 42 of 42, exit 0, 170 s. `npm test`: 329 of 329.

No fault in the page was found by these tests.

## Browser tests, Task 6: saving and loading

`test/browser/saving.test.mjs`, scenarios 20 to 24, 15 s on its own.

- **20. Reload mid-turn.** Seed 11, level 0, cube off: the player's first roll (not a double) is played one checker of a two-checker play by clicks. After `reload()` the phase, dice, `steps` and turn are the same, so are `gammon.game.current.pos.key()`, the checkers the board draws (by `data-at` and side) and the record's shape. The second checker is then clicked and the play is made; the AI replies.
- **21. Broken saves.** A real save is made in the test (three of the player's turns of seed 11). Three pages open with `backgammon.v1` set to `not json`, `{"text":42}`, and the real save with its `text` cut in half (a precondition checks the page's own `Game.fromText` refuses the half). Each: a fresh game at the opening, `#message` says "could not be read", the broken save is replaced by the new game's (path `[]`); after `settle()`, and after 1.5 s more (a `until` on the page's `Date.now()`, which also stops early if the message goes), the message is still there; the console is clean. A fourth page has the real save with `path: [99, 0, "at"]`: the game read back is the saved one (`toText()` equal), at its start (no child 99 at the root, so the deepest node that exists is the root), with no message.
- **22. No roll yet.** A study game (`human: 0`) with nothing rolled reloads as a fresh game, in study mode, with nothing said about the save.
- **23. Writes refused.** `gammon.storage.setItem` replaced by one throwing `QuotaExceededError`; a turn played: `#saveNote` shows "not being saved", `state().notSaved`, and play goes on to the player's next roll. The original put back and a turn played: the note is gone and storage holds `gammon.game.toText()`.
- **24. Storage blocked.** `page.mjs` `open({ blockStorage: true })` installs a throwing `localStorage` getter on `window` with `Page.addScriptToEvaluateOnNewDocument` and skips the clearing visit (it would throw there too; `storage` with it is refused). The script stays for that page's reloads; the next `open()` removes it first (`Page.removeScriptToEvaluateOnNewDocument`). The test checks reading `localStorage` throws `SecurityError`, the page starts, `storage.durable` is false, a turn is played and `#saveNote` shows; then a following `open()` reads storage, `durable` is true, no note, and a new game is saved.

**Mutations (then undone):** the flash's 5 s cut to 1 s: 21 fails ("still said 1.5 s later"); save() writing no `steps`: 20 fails; `#saveNote` never shown: 23 and 24 fail; the blocking script made empty: 24 fails ("storage is blocked").

**Tests.** `saving.test.mjs` 5 of 5. `npm run test:browser`: 47 of 47, exit 0, 134 s. `npm test`: 329 of 329.

No fault in the page was found by these tests.

## Browser tests, Task 7: failure, keyboard, layout; the suite as a whole

Three files, scenarios 25 to 29.

- **`failure.test.mjs`.**
  - **25. No engine data** (`?fast&noweights`, `expectErrors`): the coach turns itself off (`#coachStatus` "off", `#coachNote` "The coach is off: its data could not be loaded."); seed 11 at level 2, cube off, played to the end by `playTurn` within 60 s; `gammon.grade()` null at the start and after every turn, and no node of the game has a grade or cube grade. The errors are exactly two, a 404 each for `nets.bin.gz.missing` and `bearoff.bin.gz.missing` (Log domain).
  - **26. A worker that fails is replaced** (`expectErrors`): at the player's first roll of seed 11, `new gammon.Engine('probe')`, its `worker.onerror({ message: 'test' })` called (as the client's own handler sees a failure), then `search(job, { plies: 0 })` with the job built as `jobOf()` does from the node on the board. The engine was marked failed, the search ran on a new worker, answered `kind: 'plays'` with plays (no more than the roll's legal plays) and no `fallback`. The search races a 15 s timer in the page, so a search sent to the dead worker fails with the state and errors, not a bare CDP timeout. The coach stays on; `#message` says the probe engine stopped working; the only error is `console.error: probe worker error test`.
- **`keys.test.mjs`.** A probe records every text of `#announcer` (MutationObserver) and each key on arrival (capture phase: key, repeat, `aiThinking`, target).
  - **27. A turn by keys only**, from the start position (seed 5, level 5; the roll is double 1, so four checkers): Tab until the board's svg has the focus (bounded to 30); Space rolls ("You rolled double 1."); for each checker the cursor walks the 14 × 2 grid (down, right to the end, left to the end, up, right: at most 41 keys) until a readout says "Can move", Enter ("Picked up. It can go to …"), the walk again until "Enter to move here", Enter ("Moved … to …." for all but the last). The turn ends by itself; the record has the player's play with all its steps; the announcement "You rolled double 1 and played … to …" has no "/". Every key but Tab reached the board. Each key's announcement is awaited in the page (5 ms polls, 2 s, then a `until` with the usual context): the first version polled from node at 100 ms and took 9 to 14 s. The patterns are not anchored: on one run the coach's "double 1: Lucky roll for you." was said in the same 30 ms batch as a readout.
  - **28. Keys that must do nothing** (no `?fast`, level 5): the AI's turn from the start (seed 7) is first made with `gammon.fast = true` for the record it gives alone; then again with pacing, the board focused and Enter, Space, `d`, Backspace sent in one burst; the probe shows all four reached the board while `aiThinking`; after `settle()` the record (each node's kind, side, dice, step count, position key, cube) equals the record alone. At the player's roll with a double in reach, `#optLevel` focused and `d`, `s`, `x` typed: the select keeps the focus and got the keys, speech, shots and level are unchanged, no double is offered, the record is the same; then `x` with nothing focused does toggle the shots (and back). At the start of the game with nothing focused, a held ArrowRight (press and auto-repeat, seen by the probe) moves to the next position only.
- **`layout.test.mjs`.** **29.** At 390 × 844 (mobile emulation) and 1280 × 900: `scrollWidth <= innerWidth` and `innerWidth` the width asked (on a phone, content too wide widens the layout viewport, so `innerWidth` alone would hide it); the board has a size, is at least 300 px wide and fits; the dice button or `#btnRoll`, `#btnUndo` and the coach's card have a size.

**Mutations (then undone):** the `select` guard in the document key handler removed: 28 fails (the `d` doubles and the board takes the focus); the `e.repeat` guard removed: 28 fails (the held arrow steps two positions); `Engine.search` no longer starting a new worker after a failure: 26 fails ("the search answered within 15 s", with state and errors); a 600 px wide element in `index.html`: 29 fails on the phone ("the page is 495 px in a window of 495, on a screen 390 px wide"), passes on the desktop.

**The suite as a whole.** `npm run test:browser`, 53 tests, all pass every time, exit 0:

| Run | Time | Note |
|---|---|---|
| 1 | 194 s | two in a row |
| 2 | 175 s | |
| 3 | 239 s | two in a row, after the last small edits to the new tests; the machine busy |
| 4 | 272 s | |
| 5 | 204 s | |

Not trimmed. The target was about two minutes and the plan's line for trimming four; run 4 crossed it. The spread is load, not a test: the same whole game by clicks (play, cube off) took 6 s in run 1 and 29 s in run 4, and the slowest test differs from run to run. Trimming any one would not take the variance away. Noted for the owner in `docs/morning-notes.md`, with the levers (shorter games, lower levels).

`npm test`: 329 of 329 (166 s), unchanged; no node tests added.

**Documents.** `CLAUDE.md`: the rule (after a change to `src/app.js` or `src/page/*`, run `npm run test:browser`), the suite's size and time, and what `failure`, `keys` and `layout` prove. `docs/morning-notes.md`: a "Browser tests" section for the owner (what is covered, faults found: none in the page, test-strength issues fixed in reviews; nothing `todo`; the time; the two things noticed: the take-or-pass dialog's Escape flicker and the Try button under the pointer after Show answer).

No fault in the page was found by these tests.

### Task 6, review fix round 1

- **Stale path.** Scenario 21 now has two path cases. `[99, 0, "at"]` is the "first step invalid" case: the game is read, at its start. The new case is the real save's first two path entries plus 99 (`[0, 0, 99]` for seed 11; the real path is longer than 4). The game is read and stands at depth 2, on the node reached by the two good steps from the root of the game read back (ids are given afresh on load), not at the root. A `load()` that ignores the path now fails 21 ("path [0,0,99]: not at the start").
- **No roll yet.** Scenario 22 sets study mode, level 5, cube off and "Coach explains for" Beginner (by the select) before the reload. It checks the stored save (path `[]`, those settings), then after the reload checks the same game text, the same settings, a game with the cube off, and a stored save equal to the one before. A `load()` that throws the save away silently now fails 22 (and 20, 21).
- **Writes refused.** Scenario 23 puts `setItem` back in a `finally`.
- **Flash timing.** Scenario 21 has a comment: the flash lasts 5 s from `load()`, so the 1.5 s window after `settle()` has room.

**Tests.** `saving.test.mjs` 5 of 5, 16 s. `page.mjs` was not touched.

## Task 8: notes for the sibling apps

`docs/for-the-sibling-apps.md`: the 14 items of the spec's Part 3, each with its status in GoYomi (`go_dojo` at `f80bb4b`) and Reversiology (`upstream/main` at `50e294c`), evidence as file, line and quoted line (104 citations, every one checked against the file by a script in `local/sibling-notes/verify.mjs` before committing; GoYomi read from disk, Reversiology through `git show upstream/main:`), porting steps and the test that proves each. Same problem in both: the build's delete guard, the autosave notice, no browser suite, no `settle()`/`?fast`/seeds, coach scheduling untested inside `app.js`, no page id test, no soak test; Reversiology also the download deadline, the failed-worker hang and the notices file; GoYomi also the failed-worker hang in its built-in engine. Already handled in both: grading at full depth, reasons gated on the shown grade, tests free of wall-clock limits. Nothing in either sibling was edited, built or run. The split section is written from the plan and is to be updated once Tasks 9 to 16 are done.

## Task 9: page split, `src/page/timers.js` and the `page` object

**Moved.** The "timers" section of `src/app.js` is `src/page/timers.js`: `makeTimers(hooks)` returns `{ later, drop, runTimers, idleCheck, settle }`, the same functions with the same names and bodies (`later(fn, ms)`, argument order as before), plus the private `pending` set, `busy()` and the two waiter lists. Only how it reaches the page changed: `fast` → `isFast()`, `!!aiNode` → `isBusy()`, `coach.busy` → `isCoachBusy()`, `announceLuck()` → `onCheck()` (first thing in every check), `flushCoachRender()` → `onCoachIdle()` (just before the coach's waiters are let go); `setTimeout` / `clearTimeout` are optional hooks, the browser's by default. `fast` stays in `app.js` (`gammon.fast` sets it; `rollEffect` and `onRead` read it too).

**The `page` object** (`app.js`, after the state variables, with a comment block): getters over `game, settings, turn, turnNode, live, fast, aiNode, rolling, coachOff, storage, opponent, coach, view`; the callbacks `render, afterChange, announce, flash`; and `page.timers`. Nothing else in `app.js` changed: `later, drop, runTimers, idleCheck, settle` are taken from `page.timers` by name. It is made before the coach queue, which is given `idleCheck` when it is built (a `const` after it would be in its temporal dead zone). Getters only for now; a setter comes with the first module that writes a variable.

**Build.** No change: the inliner names modules by their path under `src/` (`__page_timers`, as `__engine_engine`). Checked first with a one-function `src/page/timers.js` imported by `app.js` and found in `dist/app.js`.

**Tests.** `test/timers.test.js` (10, written first and failing with `TypeError` against the one-function module): `later` on an injected clock and at once (a microtask) under `isFast()` or a delay of 0; `drop` (also of nothing, twice, and of a fast timer before its microtask); `runTimers` (order, once, a timer made while it runs waits); `settle` held by a pending timer and by `isBusy()`, a dropped timer not holding it, `settle({ coach: true })` held by `isCoachBusy()` with `onCoachIdle` before the waiters go; `onCheck` on every check. Five mutations of the module each fail at least one test. `test/page.test.js`: the id check now reads `src/page/*.js` as well as `app.js` and names the file of a missing id (checked with an id planted in `timers.js`, then removed).

**Runs.** `npm test` 339 of 339 (329 + 10), 120 s. `npm run test:browser` against the build: before the change 53 of 53 (193 s, HEAD in a separate worktree, machine idle); after it 53 of 53 (175 s). One earlier run after the change failed `driver.test.mjs` "Chrome dying …" (`b.alive()` still true after `kill()`, 290 s run) and passed alone and in the next full run; it loads no game page. A first baseline taken while I was running node tests and builds beside it took 420 s and failed that driver test and `mind.test.mjs` 10 and 11 (the 0.5 s windows of the dice in the air): those are sensitive to load, not flaky on an idle machine. `--dev` (the modules unbundled): `page`, `mind`, `play` 16 of 16.

`CLAUDE.md`: the module map lists `page/timers.js` and the `page` object.

**`src/app.js`:** 2,053 lines before, 2,056 after (the timers section's 38 lines out; the `page` object and the import, 41 in).

## Task 10: page split, `src/page/persist.js`

**Moved.** The "persistence" section of `src/app.js` is `src/page/persist.js`: `makePersist(hooks)` returns `{ storage, save, kept, readSettings, load, exportGame, importGame, notSaved }` (`notSaved` a getter, read by `gammon.state()`); `STORE` and `pathOf` are exported beside it. The bodies are as they were; only how they reach the page changed: the variables they read or write go through `vars` accessors (`game`, `settings`, `turn`, `turnNode` read and written; `resumePaths`, `overShown`, `live` written), `coach.stop()` is the `stopCoach()` hook, and `$('#saveNote')` is the `saveNote()` hook. The storage handle (`safeStorage(() => localStorage)`) is made by the module, as `makePersist`'s default for its `storage` hook; tests pass their own. `app.js` takes `storage, save, kept, load, exportGame, importGame` from `page.persist` by name, so no call site changed except `gammon.state().notSaved` (now `page.persist.notSaved`: a value destructured once would go stale). `safeStorage` and `migrateSettings` are no longer imported by `app.js`.

**Seam.** The factory gets a hooks object built in `app.js`'s persistence section (not the page object): its hooks name `SIDE_NAME`, `level` and `plural`, which are made after the page object, so `page.persist` is assigned there rather than inside the page literal. The not-saved line's element comes through `saveNote()` rather than the module calling `document` itself: the state, the sentence and what the line shows all stay in the module, and a node test can hand it a plain object and check `hidden` and `textContent`. `exportGame` still uses `document`, `Blob` and `URL` directly (it is not node-tested beyond its refusal of a hand-set position).

**Tests.** `test/persist.test.js` (24, written first; RED: the module did not exist): `readSettings` (defaults for nothing, every right value kept, odd values and levels out of range, the "Roll for me" migration and the read object left alone); `pathOf` with a variation; the path walk on load with real `Game`s (scenario 21's `[99, 0, "at"]` → the start and `[0, 0, 99]` → depth 2, plus strings, fractions, null, -1, a path that is not a list) and `goTo` following the variation; what load hands the page (settings, steps, `scored` and the old `counted`, `live` off, a finished game marked shown); broken saves (not JSON, `null`, `{"text":42}`, half a game, not a game) thrown away, removed and said, with their settings kept; save's payload (exact JSON string, key order), the turn's steps only for an unforced turn on the current node, a hand-set position not saved, a game that can't be written down warned; a save/load round trip; the not-saved line (said once, taken away by a write that works, said again when it starts again; the stand-in from the start); `importGame` both ways; `exportGame` of a hand-set position. Eight mutations of the module (path accepts a non-integer step, path skips a missing child, forced steps saved, notice said every time, no migration, `live` left on, not study mode on import, broken save left in storage) each fail a test. `test/page.test.js`: the storage test and the not-saved test now read `src/page/*.js` with `app.js` (localStorage named once, in `persist.js`; the sentence once in all of them).

**Runs.** `npm test` 363 of 363 (339 + 24), 127 s. `npm run test:browser` 53 of 53 on the first run after the change, 158 s, exit 0. `node test/browser/run.mjs --dev test/browser/saving.test.mjs` (the real ES import of `./page/persist.js`) 5 of 5.

**`src/app.js`:** 2,056 lines before, 1,955 after.

## Task 11: page split, `src/page/ai-turn.js`

**Moved.** The "AI opponent" section of `src/app.js` is `src/page/ai-turn.js`: `makeAITurn(hooks)` returns `{ cancelAI, aiMove }` and three getters, `node` (the old `aiNode`), `thinking` (`!!aiNode`) and `anim` (the AI's play as far as shown, read by `shown()` and `renderBoard()`). `aiNode`, `aiToken`, `aiTimer`, `anim`, `aiWait` and `aiStalled` are private to it. The bodies and comments are as they were (checked by a script: the moved lines, unindented and with `vars.` taken off, equal the old section line for line). Only how they reach the page changed: `game`, `settings`, `rolling` and `aiRand` are read, and `turn`, `turnNode` and `live` written, through `vars` accessors; everything else is a hook of the same name (`opponent`, `coach`, `PACE`, `later`, `drop`, `idleCheck`, `cancelRoll`, `rollEffect`, `isAITurn`, `level`, `actor`, `aiSide`, `who`, `diceText`, `freshDice`, `sayRoll`, `syncTurn`, `save`, `coachFailed`, `answered`, `offer`, `commitPlay`, `render`, `renderBoard`, `renderPlayers`, `flash`). `legalPlays`, `applySteps`, the cube-flow functions, `levelSearch`, `pickLevelPlay`, `jobOf`, `checkerSound` and `playSound` are imported from their own modules; `app.js` no longer imports `aiDoubles`, `aiTakes`, `doubledBefore`, `levelSearch`, `pickLevelPlay` or `jobOf`.

**Seam.** `page.ai` is made in the AI opponent section (its hooks name `level`, `actor`, `who` and others made after the page object), and `const { cancelAI, aiMove } = page.ai;` follows, so those call sites did not change. `save` is page.persist's, made further down, so the hook is `save: () => save()`. The rest of `app.js` reads the AI's node as `page.aiNode` (the page's getter of that name, now over `page.ai.node`; 26 reads), its play as `page.ai.anim` (6 reads) and "AI thinking" as `page.ai.thinking` (`gammon.state().aiThinking` and the timers' `isBusy`).

**The guards.** Each of the eight `await`s in `aiMove` is still followed at once by `if (token !== aiToken) return;`: the answer's pause and cube read, the roll's pause and cube read, the dice in the air, the search, each checker's pause, and the pause of a roll with no move.

**Runs.** `npm run test:browser -- test/browser/mind.test.mjs test/browser/cube.test.mjs test/browser/keys.test.mjs` 12 of 12 first (122 s); the same three with `--dev` (the real ES import) 12 of 12. The whole browser suite: a first run on a loaded machine took 428 s and failed 2 (the output was not kept); the re-run (283 s) failed only `keys.test.mjs` 27, at "checker 2: picked up", reading "double 1: Lucky roll for you." (see below); a third run 53 of 53, 216 s. `npm test` 363 of 363, 128 s. No node test: nothing in the AI's turn is pure.

**A race in `keys.test.mjs` 27 (not fixed here).** `say()` returns the first text the live region holds after a key. The coach's luck remark is said by the next `idleCheck` after the coach has read the roll; on a loaded machine that read can end during the cursor walk, and when the remark lands just after Enter and before "Picked up" (each its own moment of `announce.js`), the test reads the remark. Nothing of the AI is involved (the player's turn, no `aiNode`). The comment at line 93 expects the remark only in the same moment as the key's own text. A fix would be for `say()` to skip the luck remark, or to wait for the coach before the walk.

**`src/app.js`:** 1,955 lines before, 1,872 after.

## Hardening: no timing windows that a busy machine can miss

Before Task 12, the browser tests that failed under load (keys 27, mind 10 and 11, the driver's "Chrome dying") were made to wait for the state they need instead of hoping to land inside a real-time window. Tests and test helpers only; `src/` untouched, no fault in the page found.

- **`page.mjs`: `when(expr, what)`.** The same wait as `until`, but checked in the page itself between every two of its tasks (a `setTimeout(0)` loop inside one `Runtime.evaluate`), not every 100 ms from node, with the same deadline and the same error (state and what the page logged). A state that lasts one moment of the page's own cannot pass unseen; an expression with an action in it acts in the task that saw the state; not awaited at once, it is armed before the click that starts what it waits for. `context()` is now on the page object too.
- **keys 27: `say()`** waited for the first new text and returned only the newest, so a coach remark ("Lucky roll for you.") landing just after Enter was taken as Enter's answer (Task 11's run 2). It now collects every text the live region says from the key until it has been quiet for 300 ms (in the page, within the deadline), and the test looks for its text among them (`heard()`, whose failure lists everything said). The last checker's put-down is now asserted too: it says the play whole ("You rolled … and played … to …"), not "Moved". The test is about 3.5 s longer (the quiet periods).
- **keys 28** compares more of what the AI's turn leaves behind with and without the player's keys: the line, each node's id and the current node's id counted from the game's root (ids are counted across games, so the bare `gammon.game.current.id` cannot match between two games; a node made and dropped shifts them), `gammon.settings`, and `gammon.state()` without `coachBusy` (the coach reads on in its workers after `settle()`). The check after letters typed into the select compares the same.
- **mind 10** makes its new game inside the page task that sees the player's dice in the air, then the AI at work (`when`, armed before the click that starts each), so there is no window left; it also asserts the snapshot taken then had the dice in the air / the AI at work. Before, node polled every 100 ms and then ran the check, which a loaded machine could miss entirely ("timed out waiting for the AI at work").
- **mind 11** reads the faces in the page, between tasks and on every change to the board (a `MutationObserver`), armed before the click, and sends the click and the second click in one burst (`burst`), not one round trip after the other. It also asserts the first click came with the dice still to roll. The second click still has to arrive within the 0.5 s, and five reads still have to be taken in the air: those cannot be widened without changing the game, so a miss throws `MissedWindow` ("missed the window: the second click came after the dice had landed (0.5 s) (the page when it arrived: …)") and `twice()` runs the test once more with a fresh game; a second miss fails it, saying so.
- **mind 9** (not reported failing, same pattern): `u` is pressed as soon as the page sees the AI's dice in the air / its first checker heard (`when`), and a key that came late is a missed window, retried once in the same way.
- **driver "Chrome dying"**: `kill()` returns what `killTree` said, and the test waits (30 s) for `alive()` to turn false before asserting it. Measured under twelve CPU burners (`local/kill-probe.mjs`): taskkill succeeds at once, but Chrome's exit is seen 24 to 36 s after the kill, so `kill()`'s own 15 s was not enough.

**Checks of the retry.** A copy of `mind.test.mjs` with `inWindow` forced to miss once: test 9 logged the miss and passed on its second try. Forced to miss always: 9 and 11 failed with "missed the window: … (the second try, with a fresh game, missed it too)".

**Runs.** Under load (three CPU burners, `local/burn.mjs`, one process each, killed afterwards): `npm run test:browser -- test/browser/keys.test.mjs test/browser/mind.test.mjs test/browser/driver.test.mjs` three times, 27 of 27 each (74, 78, 71 s), no window missed. The old tests also passed under three burners (84 s): that load did not reproduce the failures on this machine. Under twelve burners the old tests failed mind 11 ("the second click came during the effect") and the driver's alive check; the new ones passed every game test in two runs, but the driver still failed in its Chrome teardown (see below). Without load: the whole browser suite 53 of 53 (207 s); `npm test` 363 of 363 (149 s).

**Left as it is (under twelve burners only).** The driver's "Chrome dying" test then fails at "the call in flight": the call fails with the renderer's crash and `ending()` waits only 1 s for the exit, which comes some 20 s later, so the reason does not name it. And `close()` can fail to remove Chrome's profile in time ("could not remove Chrome's profile"), which also fails "no Chrome profile … left behind". Both are the driver's teardown under extreme load, not the game; neither happened under three burners. (Fixed next, by the ruling below.)

**Also left as they are (ruling: noted, not changed).** Two short real-time spots remain, neither seen failing under twelve burners: keys 28 sends its four keys in one burst while the AI is at work, which gives them about 2 s; mind 12's "a click on the dice, a second where they were" still passes if the second click comes after the dice landed, but then proves less.

## Browser driver: wait for Chrome's exit as long as it takes, once it is going

Ruling: the driver waits longer only once something has already gone wrong, so a healthy run costs nothing; the driver test keeps asserting that the exit is the reason.

- `ending({ settle, graceMs = EXIT_GRACE_MS })` in `test/browser/chrome.mjs`: a failure carrying a known reason (a crash, a detach, the socket closed) now waits `settle(graceMs)` for Chrome's exit, 30 s (`EXIT_GRACE_MS`, exported), not 1 s. `launch()` passes `settle: ms => gone || torn ? null : within(exited, ms)`, so after close() or once the exit is seen nothing waits. Only a call that already failed pays it.
- `close()` retries removing the profile for up to 30 s (`PROFILE_MS`), every 500 ms after `fs.rmSync`'s own retries; a profile that goes at the first try costs nothing more.
- Two unit tests through the fake session, with no real long wait: the grace asked of `settle` is `EXIT_GRACE_MS` and an exit that comes many event-loop turns after the crash is still named by the call in flight; with `graceMs: 20` injected, an exit that never comes leaves the crash as the reason once the grace is over. Both failed before the change (the grace was not passed) and pass after.

**Runs.** `npm run test:browser -- test/browser/driver.test.mjs`: 21 of 21, 18 s. The same under twelve CPU burners (killed afterwards, none left): 21 of 21, 82 s, including "Chrome dying" naming the exit and no profile left behind.

## Task 12: the dice in the air into src/page/dice-roll.js (2026-10-03)

`src/page/dice-roll.js` exports `makeDiceRoll(hooks)` and `ROLL`. It returns `{ rollEffect, cancelRoll }` and a getter `rolling`. The roll effect, its ticks, `rolling`, the cancel, the reduced-motion check, the passing faces and `ROLL` (used by nothing else) moved across unchanged. The only change is how it reaches the page: `fast` → `vars.fast` (its own `vars` accessor object). The hooks are `later`, `drop`, `render` and `renderBoard`.

**Seam.** `page.diceRoll` is made where the section was, and is followed by `const { rollEffect, cancelRoll } = page.diceRoll;`, so the call sites (`roll()`, the AI's hooks) did not change. The page's existing getter `rolling` now returns `page.diceRoll.rolling`, and the 11 bare reads in `app.js` became `page.rolling` (the AI's `vars.rolling` included). `s.rolling`, the `rolling:` key of `gammon.state()` and the strings are untouched.

**Mechanical check.** `local/t12-verify.mjs`: 38 lines against 38 lines, 0 differ. It compares the old `ROLL`, `rolling` declaration and section from HEAD with the module body, unindented, with `vars.` taken off and `export` dropped from `ROLL`.

**Node test.** `test/diceroll.test.js` has 5 tests, run over the real `makeTimers` with a fake clock. It was written first: RED was "Cannot find module dice-roll.js".
- A roll draws Math.floor(ROLL.ms / ROLL.tick) new faces (8), one every tick, then settles once at ROLL.ms with `rolling` already null, and nothing is left on the clock.
- Each die changes face every tick, and a seed for `Math.random` gives the same faces.
- A cancel mid-way draws nothing more and never settles.
- `settle()` waits for the dice, and `runTimers()` brings them down at once.
- `fast`, or reduced motion (a stubbed `matchMedia`), starts nothing.

**Also.**
- The `page` comment block now says that a getter over a module's state throws if it is read before the module is made, and names `vars` as each module's own accessor object (persist, ai, diceRoll).
- The `ai-turn.js` header says why the whole coach queue is passed.
- `mind.test.mjs`'s LATE_MS comment names where `ROLL` now lives.

**Runs.** `npm run test:browser -- test/browser/mind.test.mjs` 6 of 6 (35 s); the same with `--dev` 6 of 6; the whole browser suite 55 of 55 (151 s; 55 is the count at HEAD, two driver tests came with the hardening follow-up); `npm test` 368 of 368 (103 s).

**`src/app.js`:** 1,872 lines before, 1,849 after.

## Task 13 (1 of 2): the coach's card into src/page/coach-card.js (2026-10-03)

The move is about 450 lines, so it is made in two steps, as the plan allows: the card first (`src/page/coach-card.js`), then the hint, Their idea and Try it instead / Back to my move / Find better moves yourself (`src/page/coach-actions.js`).

`src/page/coach-card.js` exports `makeCoachCard(hooks)`. What moved, unchanged: from the coach section `recentPlays`, `feedbackNode`, `cubeShown`, `cardEntries`, `cubeFeedbackNode`, `sideCtx`, `reasonsFor`, `findIt`, `answerTexts`, `found`, `gradeSpeech`, `CUBE_DID` / `CUBE_TRY` / `CUBE_BETTER`, `cubeWords` and `cubeSpeech`; from the rendering section `openingTip`, `stakeHtml`, `hintHtml`, `renderCoach` (the win bar, the stake line, the luck tag, the coach-off note, the card's entries and its buttons, the hint and Their idea boxes), the card's height (`coachHeight`, `holdCoachHeight`, the resize listener, `resetCoachHeight`), `moveEntry` and `cubeEntry`. The cube line (`cubeEntry` and its helpers) came here: its only caller is `renderCoach`. `cubeHint` and `tryCube` stay in `app.js` for Task 15 (the cube UI), where the plan puts them; the card reaches them as hooks.

**Seam.** `page.coachCard` is made at the end of the coach section, followed by one `const { … } = page.coachCard;` of what `app.js` still calls (`recentPlays`, `feedbackNode`, `cardEntries`, `cubeFeedbackNode`, `sideCtx`, `reasonsFor`, `answerTexts`, `gradeSpeech`, `CUBE_DID`, `cubeSpeech`, `renderCoach`, `resetCoachHeight`), so no call site changed. Its own `vars`: `game`, `settings`, `turn`, `turnNode`, `aiNode`, `coachOff`, `coachNote`, `lastPointer`, `threat`, `peek` (read) and `armed` (read and written: a first tap on Try). `heldBack` stays in `app.js` (it is used by the graph, the review, `announceGrade` and `goTo` too). `$` is a hook. Imports `app.js` no longer used were removed: `stakeLine`, `playFacts`, `holds`, `describe`, `cubeVerdict`.

**Mechanical check.** `local/t13-verify.mjs`: 230 lines against 230 lines, 0 differ, comparing the three blocks cut from HEAD's `app.js` with the module body (unindented, `vars.` taken off, and `page.aiNode` read as `aiNode`). The substitution itself (`local/t13-subst.mjs`) touches code only, never strings, template text or comments.

**Node test.** `test/coachcard.test.js`, 7 tests, real games with reads of the test's own graded by `coach.js`: the card's entries (the last two plays), `feedbackNode`, `cubeFeedbackNode`; `sideCtx`; `reasonsFor` (the facts that hold at the shown grade, kept with the grade, the race only with `race: true`); `gradeSpeech` (strong and beginner wording, Find better moves yourself keeps the answer back, "You found it!"); a missed double (`cubeSpeech`, Try doubling instead); `renderCoach` with stand-in elements (the verdict, Try it instead, a first tap that keeps the preview and says Play, each button's call, Find better moves yourself, a grade to come, the coach off, the opening tip). Five mutations of the module were each caught.

**Runs.** `npm run test:browser -- test/browser/coach.test.mjs` 3 of 3; the same with `--dev` 3 of 3; the whole browser suite 55 of 55 (150 s); `npm test` 375 of 375 (103 s).

**`src/app.js`:** 1,849 lines before, 1,627 after. `src/page/coach-card.js`: 294 lines.

## Task 13 (2 of 2): the coach on request into src/page/coach-actions.js (2026-10-03)

`src/page/coach-actions.js` exports `makeCoachActions(hooks)`. What moved, unchanged, from the coach section: the state `hintOn`, `threat`, `peek`, `armed`, `ending`; `clearCoachViews`; `hintsFor`, `hintsWanted`, `toggleHint`; `threatPlay`, `toggleThreat`, `orList`, `threatHtml`; `disarm`, `peekAt`; `tryInstead`, `backToMine`, `retry`, `reveal`. `cubeHint`, `tryCube` and `nodeById` (used only by the Try preview's pointer handlers in `setupControls`) stay in `app.js`.

**Seam.** `page.coachActions` is made at the end of the coach section, just before the card (the card calls into it, so it gets its functions as plain values); what the actions need from the card (`feedbackNode`, `sideCtx`, `cubeSpeech`) is passed as small arrow functions, reached when called. One `const { … } = page.coachActions;` keeps every call site in `app.js` as it was. The moved state is read through new page getters with the names `app.js` already used: the bare reads became `page.hintOn`, `page.threat`, `page.peek`, `page.armed` and `page.ending` (in `onPoint`, `movableSlots`, `boardMarks`, `renderBoard`, `renderNav`, `renderStatus`, `setupControls` and `gammon.state()`); nothing in `app.js` writes them any more. The card's `vars` read them through the page and write `armed` (its first tap on Try) through the actions' setter. Its own `vars`: `game`, `settings`, `coachOff`, `turn`, `turnNode`, `aiNode` (read), `live`, `overShown` (written). `playSound` is a hook, not an import: importing `sound.js` makes an `AudioContext` at load, which node has not. Imports `app.js` no longer used were removed: `hintList`, `positionNotes`.

**Mechanical check.** `local/t13-verify.mjs`: 144 lines against 144 lines, 0 differ (the five state lines and the five blocks from the step-1 commit's `app.js`, against the module body unindented with `vars.` taken off and `page.aiNode` read as `aiNode`). The card's comparison still gives 230 against 230, 0 differ.

**Node test.** `test/coachactions.test.js`, 6 tests, real games and grades: `hintsFor` (null with no turn, the AI at work, the coach off, no read, nothing to choose); `toggleHint` (on and off, the cube's hint, roll first, nothing to choose, coach off); Their idea (make a play first, the rolls most and least wanted, still reading, off again); the Try preview (`peekAt`, `disarm` with `ending` set during its redraw, `clearCoachViews`); Try it instead and Back to my move; Try again and Show answer, for a play and a cube decision. Seven mutations of the module were each caught.

**Runs.** `npm run test:browser -- test/browser/coach.test.mjs` 3 of 3; the whole browser suite 55 of 55 (200 s); `npm test` 381 of 381 (147 s); coach, play and cube with `--dev` 15 of 15.

**`src/app.js`:** 1,627 lines before, 1,508 after (1,849 before Task 13). `src/page/coach-actions.js`: 203 lines; `src/page/coach-card.js`: 296.

## Task 14: game over and the score panel into src/page/review.js (2026-10-03)

`src/page/review.js` exports `makeReview(hooks)`. What moved, unchanged: from the game over section `gameOver`, `resultText`, `gameOutcome`, `ladderLevel`, `ladderSentence`; from the rendering section `afterGameHtml` (the totals line and the key moments), `nextGameNote` and `renderScorePanel`. The brief's `levelAdvice` and `keyMomentsHtml` are not names in `app.js`: the advice is `nextGameNote`, and the key moments and the totals line are both `afterGameHtml`; no function was renamed. `turnOf` stays in `app.js` (the move label and the take-back hint use it too) and is a hook; `renderReview` and `countLabel` (the flagged counts under the graph, shown during the game) stay as well.

**Seam.** `page.review` is made in the game over section, after the coach's card (it uses the card's `reasonsFor`, `answerTexts`, `sideCtx`, `CUBE_DID`), followed by `const { gameOver, resultText, ladderLevel, renderScorePanel } = page.review;`, so no call site changed. The module has no state of its own: the score and `overShown` stay in `app.js` (the header, `gammon.state()`, the boot, Reset score, a new game, Take back, loading and the coach's actions use them), and its `vars` read and write them; it reads `game`, `settings`, `coachOff` and `storage`. `save` and `kept` are page.persist's, made further down, passed as arrows. The coach's actions are made before the review, so their `gameOver` hook became `gameOver: () => gameOver()` (reached when called; passing the value would read the `const` before it is made). `playSound` is a hook, as in the actions. Imports `app.js` no longer uses were removed: `saveScore`, `isTried`, `scoreGame`, `nextLevel`, `keyMoments`, `totals`, `lossText`, `describeCube`, `hideAnswer`, `linkPoints`.

**Score once.** `scoreGame` is still called only from `gameOver`, which is still called from the same five places (`commitPlay`, `answered`, `resign`, `tryCube` in `app.js`; `tryInstead` in the actions), and `game.root.scored` is still set only by `scoreGame`. Loading still sets `overShown` to a finished position without scoring.

**Mechanical check.** `local/t13-verify.mjs local/t14-orig.js src/page/review.js`: 104 lines against 104 lines, 0 differ (blank lines 8 / 8), the four blocks from HEAD's `app.js` against the module body unindented with `vars.` taken off. The substitution (`local/t13-subst.mjs`, code only) changed 28 of the 104 lines, every one printed and read.

**Node test.** `test/review.test.js`, 7 tests, real games (a double passed by either side): `gameOutcome` (win, loss, the player on side 2, study mode, read from the end of the line, a game still going, a tried line); `ladderLevel` / `ladderSentence` (up, down, the top, the bottom, ladder off, no finished game); `nextGameNote` (the ladder's sentence; ladder off: a level up or down to try, nothing past the top, nothing in study mode); the totals line (each side's mistakes and luck, the player first, study mode's names, the minus sign; "Nicely played" only when the coach has read everything; "still reading"; the coach off); a key moment (a real blunder as a link with its size and reason, a beginner's words, only the player's own decisions); `gameOver` (counted once, said once per position, not counted again when finished again, the loss sound, a tried line: no score, no mark, no fanfare; study mode; a game still going). Written first: RED as the module did not exist (`local/t14-red.txt`), then 15 mutations of the module, each caught by a named test (`local/t14-mutate.txt`).

**Runs.** `npm run test:browser -- test/browser/play.test.mjs test/browser/cube.test.mjs` 12 of 12 (52 s), the same with `--dev` 12 of 12; the whole browser suite 55 of 55 (179 s), first run; `npm test` 388 of 388 (138 s).

**`src/app.js`:** 1,508 lines before, 1,417 after. `src/page/review.js`: 154 lines.

## Task 13 fix round 1: the coach's tests (2026-10-03, tests only)

From the review. `src/` is untouched.

- **`reasonsFor` follows the shown grade.** Before this round, every content assertion was made at the strong level, so a `reasonsFor` that always used `levelGrade(g, 'strong')` passed all 7 tests. A new test in `test/coachcard.test.js` uses an inaccuracy (0.04 worse than the best, 1 point of winning chance), which a beginner is shown as Good. With it:
  - at strong and at club, the reasons are not empty and equal `describe(holds(facts, levelGrade(g, level)), …)`;
  - at beginner they are `[]`, and the spoken verdict is "Good move: … — a little better was …".

  The reviewer's mutation is now caught by this test.
- **The card's height.** The resize listener collected in the card test is now asserted (new test):
  - a resize before anything is held draws nothing;
  - the height only grows (120 px kept after the card shrinks to 80);
  - a resize starts it afresh (80 px) and draws the card again;
  - after `resetCoachHeight()`, a resize draws nothing.

  The stub `addEventListener` is now installed unconditionally, not with `??=`. Three mutations are each caught by this test: the resize guard taken away, `Math.max` taken away, and the reset taken out of the listener.
- **The best-play guard in `tryInstead`, one condition at a time.** A new test in `test/coachactions.test.js` covers a play graded best whose numbers still differ, and a play graded other than best with nothing lost. In both, `tryInstead` returns false and:
  - nothing is called (no `cancelAI`, no sound, no `afterChange`);
  - `roll.helped` is unset;
  - `game.current` is unchanged;
  - no branch is played;
  - nothing is said.

  Dropping either half of the guard is caught.

**Runs.** `node --test test/coachcard.test.js` 9 of 9; `node --test test/coachactions.test.js` 7 of 7; `npm test` 391 of 391 (137 s). No browser run: the round changes tests only.

## Task 15: the cube's controls into src/page/cube-ui.js (2026-10-03)

`src/page/cube-ui.js` exports `makeCubeUI(hooks)`. What moved, unchanged: `double`, `offer`, `answer`, `answered`, the take-or-pass dialog (`dlgFrom`, `syncDoubleDlg`) from the game flow section; `cubeHint` and `tryCube` from the coach section; the Double button's two lines from `renderNav`; and from `setupControls` the Double button's click, Take, Pass and the dialog's `cancel` (Escape refused), `keydown` (T and P) and `close` (opened again) listeners. The lines from inside `renderNav` and `setupControls` are wrapped in `syncDoubleBtn(node)` and `setupCubeControls(keep)`, called where the lines were, so the order of what runs is the same (`keep`, setupControls' focus wrapper, is passed in: Roll, Undo and Take back use it too). `cubeEntry` was already in `coach-card.js` (Task 13, its caller `renderCoach` is there). `canDouble` and `mustAnswer` stay in `app.js` (the prompt, the status line, `heldBack` and `gammon.state()` use them) and are hooks; so does the `d` key in the document key handler (Task 16's).

**Seam.** `page.cubeUI` is made in a new section after the game over section: it takes the card's `cubeFeedbackNode` and `CUBE_DID` and the review's `gameOver` as values (`CUBE_DID` is an object, read as `CUBE_DID[…]`: an arrow would have changed the moved lines). The modules made before it reach its functions through arrows: the AI's `answered: (take, mine) => answered(take, mine)` and `offer: mine => offer(mine)`, the actions' and the card's `cubeHint: node => cubeHint(node)`, the card's `tryCube: node => tryCube(node)` (an `undefined` argument still takes each function's default). A `const { … } = page.cubeUI;` keeps every call site in `app.js` as it was. Its `vars`: `game`, `settings`, `coachOff` read; `live`, `overShown`, `flashMsg` written. Its own state, `dlgFrom`, nothing else reads. `playSound` is a hook, as in the coach's modules. Imports `app.js` no longer uses were removed: `offerText`, `cubePhrase`.

**Mechanical check.** `local/t15-verify.mjs`: the five blocks cut from HEAD's `app.js` against the module body, both trimmed, blank lines dropped, `vars.` taken off, after taking out the 7 added lines (the two wrappers' comments and openings) and their 2 closing braces: 123 lines against 123, 0 differ (blank lines 6 / 6); every moved line indented by exactly two more spaces. The substitution (`local/t13-subst.mjs`, code only) changed 19 lines, every one printed and read.

**Runs.** `npm run test:browser -- test/browser/cube.test.mjs test/browser/keys.test.mjs` 6 of 6 (40 s), the same with `--dev` 6 of 6; the whole browser suite 55 of 55 (160 s), first run; `npm test` 391 of 391 (127 s). No node test: nothing that moved is pure (the cube's logic is `cube-flow.js`'s).

**`src/app.js`:** 1,417 lines before, 1,319 after. `src/page/cube-ui.js`: 179 lines.

## Task 16: the keyboard into src/page/keys.js (2026-10-03)

**The plain move.** `src/page/keys.js` exports `makeKeys(hooks)` and `TOGGLES`. What moved, unchanged: the toggle-key table `TOGGLES` (from the top of `app.js`; at the module's top level, `export const`, and imported by `app.js`, whose `setupControls` builds the toggles' markup from it); `owns` (the cursor readouts' possessive, used only by `onCursor`) from the helpers; `sayPrompt` and `sayRoll` from the game flow section; `onCursor`; `labelBoard` from the rendering section; and from `setupControls` the `toggleKey` table and the document's keydown listener, wrapped in `setupKeys()` and called where those lines were (last in `setupControls`, so the listener is added at the same moment, after the same ones). There is no `onActivate` in `app.js`: the board is given `onPoint`, `onCursor` and `onDice`, and Enter on the cursor is a click (view.js's default), so `onPoint` stays with the game flow. The capture-phase keydown listener that clears `lastPointer` stays with the pointer listeners it pairs with in `setupControls`.

**Seam.** `page.keys` is made in a new section after persistence (whose `save` it takes). The board's view (`onCursor: slot => onCursor(slot)`) and the AI's turn (`sayRoll: node => sayRoll(node)`), made before it, reach it through arrows. Its `vars`: `game`, `settings`, `turn`, `turnNode`, `aiNode` (page.ai's) and `flowTimer` read; `prompted` read and written; `picked` written. No state of its own. Imports `app.js` no longer uses were removed: `repeatLast`, `pointReadout`, `rollPhrase`, `boardLabel`.

**Mechanical check.** `local/t16-verify.mjs`: the seven blocks cut from HEAD's `app.js` against the module, both trimmed, blank lines dropped, `export ` taken off `TOGGLES`, `vars.` taken off the body (`vars.aiNode` read as `page.aiNode`), after taking out the wrapper's 3 added lines and its closing brace: 75 lines against 75, 0 differ; `TOGGLES` at the same indent, every other line two spaces in. The substitution (`local/t13-subst.mjs`, code only) changed 8 lines, every one printed and read.

**Runs.** `npm run test:browser -- test/browser/keys.test.mjs test/browser/mind.test.mjs` 8 of 8, the same with `--dev` 8 of 8; the whole browser suite 55 of 55 (170 s), first run; `npm test` 391 of 391 (137 s).

**`src/app.js`:** 1,319 lines before, 1,265 after. `src/page/keys.js`: 128 lines.

**The key handler as a table (second commit).** The handler was one chain of sixteen `if`s, so it became data and a dispatch. In `src/page/keys.js`, at the top level and pure:
- `keyAction(e, context)`: the name of the action a key takes (`prev`, `next`, `first`, `last`, `roll`, `undoStep`, `double`, `takeBack`, `hint`, `threat`, `clear`, `speech`, `repeat`, `show:<setting>`) or null. `context` is `{ inDialog, target, aiTurn, repeat }`, as the plan has it. Null with Ctrl, Meta or Alt; in a dialog, a select, a text field or a textarea; for Space on a button; for any repeat; and for Space, Backspace and D during the AI's turn (Take back still acts: a deliberate cancel).
- `keyKept(e, context)`: whether the page keeps the key from the browser (`preventDefault`). A second function because the old chain kept a key it knew even when its action did nothing: Space during the AI's turn called `roll()`, which refused, and the key was still kept, so the page did not scroll. Held, only Space and Enter are kept, as before.

In the factory, `keyContext(e)` reads the context from the focus and `page.aiNode`, and `ACTIONS` holds the old branches' bodies. The listener runs the action, then `preventDefault()` if `keyKept`, in the old order. Skipping `roll()`, `double()` and `undoStep()` during the AI's turn changes nothing: each one's first line refuses while `page.aiNode` is set. The keys that keep acting during the AI's turn (the arrows and the other navigation keys, H, O, R, S, Esc, the toggles) act as they did, since mapping them to null would have changed behaviour.

**Proof.**
- `test/keys.test.js` has 7 tests, written first. RED: the module did not export `keyAction`. They check:
  - every `<kbd>` in the Learn section's Keyboard list maps to its action on the page, in both cases, or is named as not the page's (Tab, the board's up and down arrows and Enter, T in the dialog);
  - the toggles' letters follow `TOGGLES`;
  - nothing fires with `repeat: true`;
  - letters in a select, a field or a dialog give null and are not kept;
  - the action keys during the AI's turn give null except Take back, and are still kept;
  - Space on a button;
  - the modifiers.
- `local/t16-equiv.mjs` runs the old chain (the plain move's module) and the new dispatch side by side in node, with a fake document. It covers 61 keys, 17 focus targets (including a non-element, a checkbox in a dialog and the dice), 5 modifier states, held or not, and 5 page states: 51,850 cases. The old handler acted in 3,532 of them and kept the key in 3,840. In 0 cases do the calls, their order, `preventDefault`, the toggles or the selection differ.
- 15 mutations of the new module (`local/t16-mutate.mjs`): the comparison sees 13. The two it does not see make no difference given the guards: the AI-turn rule dropped, and `aiTurn` always false. The node test sees 11, including the dropped AI-turn rule.

The only inputs where the two differ are not keys the browser sends: an `e.key` of `constructor` or `__proto__`. Old: a property every plain object has (the old table was one). New: a `Map`, so nothing happens. (This note first named only `constructor`; the review named `__proto__` too.)

**Runs after the restructure.**
- `keys.test.mjs` with `mind.test.mjs`: 8 of 8, built and with `--dev`.
- The whole browser suite: 55 of 55 (189 s), first run.
- `npm test`: 398 of 398 (391 + 7; 140 s).

`src/page/keys.js` is 184 lines; `src/app.js` is unchanged at 1,265.

## Task 17: what remains in app.js, and the hand-over (2026-10-03)

**`src/app.js`.** Read top to bottom: imports; defaults and constants (`COACH_DEPTHS`, `MARK`, `DEFAULTS`, `PACE`) and the state variables; the `page` object (with `page.timers`); the engines, the coach queue and the board's view; helpers; the game flow (`newGame`, `afterChange`, `syncTurn`, `proceed`, `roll`, `rolled`, `commitPlay`, `done`, `onPoint`, `undoStep`, `takeBack`, `resign`), with `page.diceRoll` made inside it; `page.ai`; the coach's callbacks (`coachFailed`, `onRead`, `announceLuck`, `announceGrade`), then `page.coachActions`, `page.coachCard`, `page.review`, `page.cubeUI`; navigation (`goTo`, `nav`); the top-level `render` and the board's rendering, the players, the flagged counts, `renderNav`, `renderStatus`; `page.persist`, `page.keys`; the dialogs' and controls' set-up; boot; `window.gammon`. The header comment now says so (comment only). 1,265 lines before, 1,282 after (the header). Modules: `timers.js` 59, `persist.js` 158, `ai-turn.js` 147, `dice-roll.js` 64, `coach-card.js` 296, `coach-actions.js` 203, `review.js` 154, `cube-ui.js` 179, `keys.js` 184.

**Carried items.**
- `src/view.js` comment: Space rolls in `src/page/keys.js`, not `app.js` (comment only).
- Task 16's equivalence note above names `__proto__` beside `constructor`.
- **`MaxListenersExceededWarning: 11 exit listeners added to [process]`** (every `npm test` since the build guard's tests): `test/build.test.js` added one `process.on('exit')` per temporary folder (the build output, four copies of the repository, seven scratch folders: twelve). Found with `node --trace-warnings --test test/build.test.js` (the stack named `scratch`). Now one listener removes every folder in a list (`tempDir(prefix)`). The file: 10 of 10, no warning, no folder of its own left in the temp directory. Committed on its own.
- `docs/for-the-sibling-apps.md`: item 8's split section rewritten as done (the modules with lines and node tests, the pattern, how each step was proven, what it cost, advice for a sibling); item 1 points at `git -C C:\dev\claude\backgammon show 09d73c3` and says how the tests make the copy of the repository they build in (and the one exit listener); `.github` named as a candidate for the siblings' `INPUT_DIRS`; item 9's GoYomi bullet says that `coach.js:272-274` blends the parent's entry in the played move's favour (capped at 0.1 win rate, 3 points); section 5's last bullet updated. Nothing else in the document was re-checked; nothing in the siblings was run.
- `CLAUDE.md`: counts (55 browser, 398 node), the browser suite's time and its load sensitivity (the hardened tests, the driver's 30 s wait for a dying Chrome), the saving test's stale path (both cases), the module map's `src/page/*` rows one short line each, and "How the page's modules are made" (factory, narrow hooks, `vars`, arrows for later functions, getters, no imports between page modules, the browser-suite rule).
- `docs/morning-notes.md`: the section "Browser tests and the page split" for the owner; the "Run it" numbers; gaps 6, 10 and 13 pointed at it.

**Runs.** `npm test` 398 of 398 (134 s), no warning. `npm run build` passes. `npm run test:browser` twice in a row: 55 of 55 (189 s, exit 0), then 55 of 55 (187 s, exit 0); no window missed in either.

## Final fixes: the whole-branch review's eight points (2026-10-03)

One pass, no change to the game's behaviour (items 1 to 3 and 5 are structure and comments; both suites hold them).

1. **`src/page/ai-turn.js` no longer imports `sound.js`**: `playSound` and `checkerSound` are hooks, passed from `app.js` (the same functions it imported). Its header lists them, and `answered(take, mine)`, `offer(mine)` as the hooks take them. New `test/aiturn.test.js` imports the module and makes `makeAITurn` with fake hooks (RED before the change: `ReferenceError: AudioContext is not defined`; GREEN after). Every page module now loads in node.
2. **`page` cut to the module registry and the views read across modules** (`aiNode`, `rolling`, `hintOn`, `threat`, `peek`, `armed`, `ending`). Removed: the getters `game`, `settings`, `turn`, `turnNode`, `live`, `fast`, `coachOff`, `storage`, `opponent`, `coach`, `view` and the callbacks `render`, `afterChange`, `announce`, `flash`. Grepped first: no read of any of them in `src/` (`app.js`, `window.gammon`, `src/page/*`) or `tools/`; the `page.game`, `page.settings`, … in `test/coachactions.test.js`, `coachcard`, `diceroll`, `review`, `timers` are each test's own fake object. The comment says, in one sentence, that the timers' `isFast()` and the dice's `vars.fast` both read `fast`, and that persist's `stopCoach()` is `coach.stop()` of the queue the others get whole.
3. **The coach card's resize listener** moved from `makeCoachCard` into `setupCoachCard()`, the first line of `setupControls`. Startup is synchronous from the factory call to `setupControls()` at boot (no top-level `await` in `app.js`; the build's classic script runs the same order), and a resize is only ever dispatched by the event loop, so no resize could reach the page before the listener either way; it is the page's only resize listener. `test/coachcard.test.js` no longer stubs `globalThis.addEventListener` for the whole file: the resize test stubs it for itself, checks that making the card registers nothing, and that `setupCoachCard()` registers one `resize` listener.
4. **The browser tests' safety net** (`test/browser/page.mjs`): `openBrowser` remembers the last page opened; if its `done()` was never called, the next `open()` makes the check (and rejects: "a page opened earlier was never checked with done() (found at the next open()): the page reported errors: …") or `close()` does (the check first, then Chrome is closed in a `finally`; the file's `after` hook then fails the run, checked: node 22 reports a failing `after` hook as `not ok` and exit 1). `done(earlier)` throws one error carrying both messages, the earlier first, with `cause`; `browser.withPage(opts, async p => …)` uses it, so a failing body keeps its message. The existing `try { … } finally { p.done(); }` tests are unchanged and work as before (their `done()` marks the page checked); in that style a failing check still replaces the body's message, which is why `withPage` exists for new tests. New tests: `page.test.mjs` "a test that forgets done()…" (the next `open()` fails on the page's exception, and the open after it is fresh) and "withPage: a body that fails keeps its message…" (also: a failing body on a clean page is its own error, unchanged; a clean page and a passing body resolve); `driver.test.mjs` runs the new fixture `test/browser/fixtures/forgets-done.fixture.mjs` (its one test forgets `done()` on a page that threw): exit 1, "found at close()" and the page's exception in the output. RED against the old `page.mjs`: the two page tests fail, the fixture exits 0. GREEN after.
5. **`src/page/keys.js` `NOT_IN_AI_TURN`**: a comment that `roll()`, `undoStep()` and `double()` refuse during the AI's turn as well (checked: `canRoll`, `undoStep`'s own guard and `canDouble` all test `page.aiNode`).
6. **`docs/morning-notes.md`**: ruling 32 and "Suggested next steps" 6 marked done, as gaps 10 and 13 were (and the Final review's "Deliberately left: page-level tests (gap 13)" gets "done since").
7. **"Decisions made for you" 8** says it is from the hardening note in this file, not a ruling of the controller's.
8. **The `npm test` time** in the notes: 399 tests, about 2 minutes; 329 tests took 114 s on the last run before the branch, and the time varies with machine load (the same 329 tests took 166 s on a busy machine inside the branch). Corrected by the controller after the re-review: an earlier wording claimed "about 90 seconds" before the branch, which no record supports.

Also: `CLAUDE.md` (the counts, the module rule on `sound.js` and node loading, `page`'s contents and the equivalent hooks, listeners only in `setup*()`, the safety net, `done(earlier)` and `withPage`, the new fixture and tests), the morning notes' numbers table and a line for this pass.

**Runs.** `node --test test/aiturn.test.js test/coachcard.test.js test/keys.test.js test/page.test.js` 31 of 31. `npm test` 399 of 399 (134 s), no warning. `npm run build` passes. `npm run test:browser` 58 of 58 (165 s, exit 0), first run, no missed window. `src/app.js` 1,282 lines before, 1,267 after.

## The name: Backgammonics (2026-10-03)

The owner chose the name. `APP_NAME` in `src/name.js` is `'Backgammonics'`, so the page title, the saved game's header and AI name, and the export's file name (`backgammonics-<date>.txt`) follow it. Changed by hand: `index.html` (title, `og:site_name`, the noscript line, the brand), `README.md` (heading; the "working name" line removed), `package.json` (`backgammonics`), the ZIP (`dist/backgammonics.zip`, `tools/build.js` and `test/build.test.js`), the headings of `CLAUDE.md` and `docs/morning-notes.md` (gap 2 now names only the icon and share image).

**Runs.** `npm test` 399 of 399 (147 s). `npm run test:browser` 58 of 58 (170 s, exit 0). `npm run build` passes and writes `dist/backgammonics.zip`.

Kept: the storage keys `backgammon.v1` and `backgammon.score.v1` (renaming them would lose every saved game and score). The board's accessible name keeps its plain words, "Backgammon board." (`src/page/keys.js` no longer builds it from `APP_NAME`): it names the thing, not the app. Old exports still import (`Game.fromText` drops `#` lines).

## Look pass 1: the board's colours and the page palette (2026-10-03)

The owner asked for a pass over the look, the board first ("muted, not popping"). Styling only: no behaviour, no layout sizes, no hooks changed.

**The board** (`src/view.js`; the colours are constants at the top: `FELT`, `POINT`, `WOOD`, `BRASS`, `LOOK`). The felt is two halves, each lit from its middle (a radial gradient, emerald to deep green) with a soft dark edge (`.felt-edge`). The points are ivory and red, each a gradient from base to tip (four gradients, `gPt<a|b><row>`, set as the polygon's `fill` attribute; `style.css` no longer sets a fill on `.pt-a` / `.pt-b` or `.bar`, which would override it) with a thin dark outline. The frame and the bar are walnut gradients, a brass line (`.inlay`) round the playing area and a hinge line down the bar. Each checker has a second circle (`.groove`), a ring turned into its face; the dark checkers are blue-black with a highlight, the light ones warm ivory. Dice a warmer ivory, the cube a stronger yellow, the numbers brass.

**The page** (`style.css`). Same green identity: a deeper accent with a second shade (`--accent-2`) for the primary button's gradient, a soft glow behind the top of the page (`--glow`), a hairline border on cards, a ring round the player whose turn it is, visible focus outlines on buttons and selects, the win bar and the checker icons in the checkers' new colours. Dark mode: darker ground, `--accent-ink` dark on the brighter green.

**Fixed on the way.** The graph's lower band was a grey block in dark mode: the dark rule for `.g-bottom` stood before the light one, which then won. The dark bands now come after it.

**Runs.** `node --test test/view.test.js test/graph.test.js test/build.test.js` 42 of 42. `npm run test:browser` 58 of 58 (280 s on a busy machine, exit 0). Looked at in a headless Chrome, light and dark, 1400 wide (`local/shot.sh`).

## No Undo move button (2026-10-03)

The owner's call: the turn ends by itself and the AI replies at once, so there is no moment between turns where Undo move and Take back differ in a way that matters, and the sibling apps have only Take back. The `#btnUndoStep` button is gone (`index.html`, its `disabled` and `onclick` lines in `src/app.js`). Take back covers it: in the middle of a turn it puts back every checker moved and calls off the end-of-turn pause; afterwards it returns to the roll. Backspace still puts back the last checker (`undoStep`, the key and the `gammon.undoStep()` hook unchanged), for keyboard play.

## The coach badge, from GoYomi (2026-10-03)

GoYomi's `95c0ca8` and `d7d4d03`, brought over. In the one-column layout (900 px and narrower) the coach's card is below the board, out of sight while playing; a badge beside the logo, at the top bar's right, now shows the grade of the player's latest decision on the card ("Big mistake · 1-6 ↓"), and a tap scrolls the card to the top (at once with reduced motion). Where the card is beside the board the badge is never shown: `.coach-badge` is `display: none` and only the single-column rule shows it, one rule so the two cannot disagree (GoYomi's fix in `d7d4d03`).

- `src/page/coach-card.js`: `badge(node)` picks the player's latest entry of `cardEntries` (study mode: the latest of either side) and returns `{ text, color, aria }`, or null. A play shows its dice ("Mistake · 3-1"), a cube decision its action ("Blunder · no double", "· double", "· take", "· pass"): a play's text ("24/18 13/11") would not fit beside the name on a phone. The label and colour are the card's own (`levelGrade`; a cube decision as `cubeEntry` shows it). null wherever the card would show no grade for that decision (the coach off, grades not shown, a decision not graded or held back, the only legal play): not an older grade in its place. Not graded yet: "grading…", grey. `renderBadge()` is the first line of `renderCoach()`; `setupCoachCard()` gives the badge its click. The aria-label says it in words ("Coach: Big mistake. You played 1-6. Show the coach's comments.").
- `index.html`: `<button id="coachBadge" class="coach-badge" hidden>` after the brand, named before it is drawn. `style.css`: GoYomi's rules (the `--pill` colour, white text, grey while pending).
- Tests: `test/coachcard.test.js` "the badge…" and "the badge for a cube decision…" (RED first: `card.badge is not a function`), the setup test checks the click (smooth, block start); its element stand-in gained `style.setProperty`, `classList` and `setAttribute` that record. `test/browser/layout.test.mjs` 30 (390 × 844: the grade beside the logo, at the bar's right, above the board; a tap brings the card to the top) and 31 (1280 × 900: it holds a grade, but has no size).
- Looked at in light and dark at 390 wide (`local/badge-shot.mjs`). Not changed, seen there: the player pills' second row is cramped on a phone ("0 off" wraps under the pip count, "AI (Sprout)" over two lines). GoYomi's same commit also fitted its game buttons into two rows on a phone and kept Hint's dark text readable when hovered in dark mode; not brought over here.

**Runs.** `npm test` 401 of 401 (189 s). `npm run test:browser` 60 of 60 (493 s, run beside `npm test`; alone the layout file passed twice, the first with Chrome's profile not removable at the end, a one-off). `npm run build` passes.

## The icon, and the README for players (2026-10-03)

**Icon.** The owner's `icon-512.png` (a black and a white checker on red and black points) replaces Reversiology's. `icon-32.png`, `icon-192.png` and `apple-touch-icon.png` (180) are made from it by Lanczos resizing (Pillow: `Image.open("icon-512.png").resize((n, n), Image.LANCZOS)`; do it again after a new 512). `index.html` links the 512 as well (`sizes="512x512"`), and the build ships it (`tools/build.js`, the lists in `test/build.test.js`). The brand in the top bar still shows `icon-192.png` at 28 px.

**README.** Rewritten for players: what the game gives you in plain words, and "How strong is it?" as comparisons a player can use instead of the ladder's percentages. Dragon is GNU Backgammon's "World Class" setting (2-ply, no noise, the normal move filter), which gnubg's manual describes as close to the best human players; Phoenix its "Supremo" (the larger filter); River its "Expert" (0-ply, no noise). eXtreme Gammon is named as the program generally rated stronger (it came out on top in Depreli's bot comparison). A table says which kind of player each level plays like, marked as a rough guide: the levels were measured against each other, not against people. The ladder's numbers are said as "about seven games in ten". The developer section is three commands; the publishing to-do (the workflow, the share image, the canonical address) is in the morning notes (gaps 2 and 3), not the README.

**Screenshot.** `docs/screenshot.png` (1280 × 860, light mode), under the README's opening paragraph: seed 1 against River with the cube on and the coach at Normal, turn 6, the coach's card on a blunder (bar/22 22/18, better bar/22 6/2) with its two reasons, the game graph beside it. Made by driving the page in headless Chrome through `window.gammon` and saved with Pillow's PNG optimiser (470 KB).

## Going public: the README like GoYomi's, the share image and the address (2026-10-03)

The owner renamed the repository to `KilledByAPixel/Backgammonics` and set GitHub Pages to serve `master` as it is: https://killedbyapixel.github.io/Backgammonics/ (checked: 200, the page and `src/app.js` and the weights served). The local `origin` now points at the new name. The workflow is left as it is (on `main`, so it never runs): switched to `master` while Pages deploys from the branch, its deploy step would fail on every push.

- **README** in GoYomi's shape: the intro, "▶ Play Backgammonics in your browser" with the address, the screenshot, "What you get" (the page's own names in bold: Coach explains for, Try it instead, Back to my move, Find better moves yourself, Speak announcements, Their idea, Key moments), "How strong is it?" in prose, and the credit line. No developer section and no "not in this version".
- **`social.png`** (1800 × 900, 2:1 as GoYomi's): the same game as before (seed 1 against River, turn 6, the coach's card on a blunder) at 1440 × 720 and 1.25×, the scrollbar hidden. It replaces `docs/screenshot.png` (removed) as the README's picture, and is the share image; the build ships it.
- **`index.html`**: `rel="canonical"`, `og:url`, `og:image` with its width, height and alt, `twitter:card` `summary_large_image` with `twitter:image` and alt; the share title "Backgammonics · Learn backgammon with a coach that explains every move" and a new description. `test/page.test.js` now checks the address in canonical and `og:url`, both image tags, and that the size the tags give is `social.png`'s own.
- Checked before going public: no secrets, keys or private addresses in the tracked files; the only personal detail is the Windows user name in two local paths (`CLAUDE.md`, `docs/for-the-sibling-apps.md`).
- `CLAUDE.md` and the morning notes (gaps 2 and 3): a push to `master` is now a release.

## Phones: compact player pills (2026-10-03)

The owner, on a small phone: the pills under the logo were cramped ("0 off" wrapped under the pip count, "AI (Sprout)" over two lines, the score over two). At 480 px and narrower (the page's phone rule) a pill now says only who and the pip count: the checkers borne off (`.off`) and the AI's level are left out; the level is still under Settings, AI strength. `renderPlayers` (`src/app.js`) puts the level in a span of its own (`.plevel`, inside `.pname`, so the "…" while the AI thinks still comes last). `.player` is `white-space: nowrap` everywhere; on phones the pills are a little tighter and the row may wrap: at 320 px the score goes to a row of its own rather than past the edge. Looked at from 320 to 700 px (`local/pills-shot.mjs`): one row of pills from 360 up, the full pills from 481 up.

Test: `test/browser/layout.test.mjs` 32, at 360 × 740 and 1280 × 900 (the texts, one line each, no sideways scroll). **Runs.** `npm test` 401 of 401. `npm run test:browser` 62 of 62.

The owner's calls on the rest of the list: no dragging (click and tap are enough), and the top of the ladder stays unmeasured until someone asks.

## Dark mode: Hint and Their idea readable when hovered (2026-10-03)

A button that is on (`button.on`: Hint, Their idea) kept its dark text, but the general hover rule (more specific) gave it dark mode's dark hover colour (`--btn-hover`, `#323c34`): dark on dark while hovered, and on a touch screen after the last tap. `button.on:hover:not(:disabled)` now stays light (`#ffeca6`), as GoYomi's same fix (`95c0ca8`). Checked in headless Chrome, dark mode, Hint on and the pointer on it: background light, text `#3b2f00` (`local/hint-hover.mjs`). `npm run test:browser` 62 of 62.

## From GoYomi's code review: readable grades, a page that always starts, keys, motion (2026-10-04)

GoYomi's seven commits since the coach badge were read (`1a12d5f` to `8ad1a0a`). Brought over, the owner's choice (items 1 to 8); not brought over: moving for the AI at earlier positions and a chip back to the main line (the owner: backgammon is not that kind of game), the trailer link (no trailer yet), SGF and KataGo work, the Go coach's wording, the CI split (Pages serves `master` here), the search heartbeat (no watchdog here), settings validation (already strict here).

1. **Grade pills readable.** White on the grade colours was 2.0:1 on Inaccuracy's yellow, 2.9 on Good, 3.0 on Mistake, 3.4 on Best. `GRADES` (`src/coach.js`) gives each an `ink`: `#1d1d1d` (4.96 to 8.46:1), white only on Blunder's red (4.61:1); `levelGrade` returns it; every pill sets `--pill-ink` beside `--pill` (the card's play and cube pills, the badge, the counts under the graph); the CSS falls back to the dark ink. `test/coach.test.js` holds every grade to 4.5:1.
2. **The page starts without audio or workers.** `src/zzfx.js` made its `AudioContext` at load: where there is none (older Safari has only `webkitAudioContext`) the module threw and the page never started. Now it tries both and is null otherwise; `sound.js` `ready()` plays nothing then (`test/sound.test.js`: the module loads in node and every effect is silent). `Engine.start()` (`src/engine-client.js`) caught nothing: `new Worker` refused (a strict content policy) stopped `app.js` at its first line that makes an engine. Now the engine keeps the pip-count stand-in (`engine/fallback.js` `PipEngine`) and answers on the page a task later (`searchHere`), saying so once by `Engine.onWarning(name, msg, { noWorker: true })`; the page turns the coach off, "The coach is off: this browser could not start it. The AI plays by pip count." Tests: `test/client.test.js` (a refused worker: fallback plays, said once, no error, cancel resolves null); browser `failure.test.mjs` 33 (`open({ noWorkers: true })`, new in `page.mjs`: a whole seeded game by clicks, nothing graded, no error).
3. **Reduced motion.** A global rule under `prefers-reduced-motion: reduce`: no animation (the AI's blinking "…"), no transition (the win bar, the switches, the buttons), no smooth scrolling; the score panel's scroll (`src/page/review.js`) is instant too, as the badge's already was. The board's checkers already jumped (`view.js`).
4. **svh.** The board's and the side's widths came from `100vh`, which on a phone counts the address bar. `--vh` is `100svh` where supported (not `dvh`: the board must not resize as the bar slides away).
5. **Keys.** Home, End, Page Up and Page Down step through the game only with the focus on the board, its buttons (`.controls`, `.nav`), the graph or the variations (`atGame` in `keyContext`); elsewhere the browser scrolls the page with them. A Settings switch, "Single-key shortcuts" (`settings.shortcuts`, on by default, read as a boolean by `readSettings`), turns every letter key off (WCAG 2.1.4, for speech input); Space, Backspace, Esc and the arrows stay. The Learn text says both. Tests: `test/keys.test.js` (two new), `test/persist.test.js`, `test/page.test.js`.
6. **The logo is the page's `h1`** (it was a `div`; the page had no `h1`). `test/page.test.js` checks one `h1` naming the app.
7. **Save game on the game-over panel**, between Review the game and New game (`exportGame` is a new hook of `makeReview`). `test/review.test.js`.
8. **A progress callback that throws** on the final report no longer leaves its search pending: the search resolves in a `finally`, and the caller's error still surfaces (`test/client.test.js`).

Looked at: the coach card, the counts under the graph and the top bar in light mode at 1280 (dark text on the yellow, white on the red; the `h1` logo unchanged). **Runs.** `npm test` 408 of 408. `npm run test:browser` 63 of 63. `npm run build` passes.

## Clear board, task 1: the view (2026-11-25)

`src/view.js`: a cube in the middle reads 1 (`drawCube` prints `c.value`; the 64 case is gone, the font rule is as it was). `render` takes an optional `color` on a `last` entry (the arrow's stroke and fill, in place of its side's colour) and on a `ghost` entry (a ring of that colour, `stroke-width` 6, round the translucent checker, a borne-off one too); without `color` both draw as before. Nothing passes `color` yet: the coach's green and grade colours come in later tasks. The Learn text (`index.html`), the comment above `cubeLabel` and morning-notes ruling 31 say the middle cube reads 1. Tests: `test/view.test.js` (four new, two cube texts now '1'), `test/page.test.js` (the Learn sentence). **Runs.** `node --test test/view.test.js test/access.test.js test/page.test.js` passes.

## Clear board, task 2: wording (2026-11-25)

The coach says plays in words below "Strong player". `src/wording.js`: `playWords(steps, level)` is `formatPlay` at `strong`, else `stepWords` (`access.js`: "24 to 18, 13 to 10", "bar to 22, hitting", "6 off, twice"); `verdict` is now "Mistake. Played X. Better was Y." (or "A little better was" for a grade not flagged), the plays from `steps`, not the engine's `text`; `lossText` tells club the beginner's "gave up about N games in 100" (only strong gets `−0.319`); `resolveLevel('auto', ai)` is beginner for Pebble to Sprout and club for the rest, never strong (Strong is only chosen). The dice read in words at every level, Strong included: `diceText` in `src/app.js` is `diceWords` (`access.js`: "4 and 3", "double 5"), so every module that gets the hook ("Back to 3 and 1", the status line, the card, the badge's aria label) follows. The badge beside the logo keeps its compact "Blunder · 3-1" (in words it overflowed the top bar at 390 wide, `layout.test.mjs` 30). `hintList` is unchanged: its entries keep `label`, and the card decides what to show (task 6). Tests: `test/wording.test.js` (playWords, the four awkward plays, auto never strong, club's loss, the verdict without notation below strong), and the strings pinned in `coachcard`, `coachactions`, `review` and browser `coach.test.mjs` follow the new ones. **Runs.** `npm test` 417 of 417. `npm run build` passes (`wording.js` importing `access.js` makes no cycle). `npm run test:browser` 63 of 63.

## Clear board, task 3: the board shows only "now" (2026-11-25)

The owner: the AI's arrows "stay on the board afterwards, even when it's your turn, and the dice stay on the board". `src/app.js`: `isNow(node)` (the end of the line, a side to roll, not over). There `shownDice()` gives nothing (only the dice to click, or the dice in the air, are drawn: never two pairs), and the previous play's arrows are drawn only while `lingerNode` is that node: set by `startLinger` when a play is made on the live game (`commitPlay`, and Try it instead through a new `startLinger` hook of `makeCoachActions`), cleared after `PACE.linger` (1200 ms) by a tracked timer (`settle()` waits for it), and at once by any roll starting (`rollEffect` in `app.js` now wraps the dice module's, so the AI's roll too), by `afterChange` when the game has moved to another node (a double, a take), and by `cancelAI` (a wrapper over `page.ai.cancelAI`: new game, take-back, `goTo`, a load). Never with `?fast` or reduced motion (`reducedMotion` is now exported by `src/page/dice-roll.js`). A reload or a step back to the end never starts it. At the end of the line the arrows also do not come back once the next roll is made (the roll node's parent play); earlier positions and a finished game are as before. `gammon.state().lingering`. The "Last play" toggle still turns arrows off. Tests: browser `play.test.mjs` (only the dice to click after the AI's move; the cube-off whole game keeps its last play's arrows and dice), `mind.test.mjs` 35 (pacing on: the arrows linger, clear by themselves, end at once on a click on the dice, never two pairs of dice sampled in the page; `__snap` now carries `lingering` and the arrows drawn), `saving.test.mjs` 34 (pacing on: a reload, and `nav('prev')` / `nav('last')`, bring no arrows or AI dice back), `test/coachactions.test.js` (Try it instead calls `startLinger`).
 **Runs.** `npm test` 417 of 417. `npm run test:browser` 66 of 66 (280 s, with `npm test` running beside it). `npm run build` passes.

## Clear board, task 4: the status line says whose turn (2026-11-25)

`renderStatus` (`src/app.js`) leads with who, in bold (`<b class="who">`, built with DOM nodes; `style.css` `.message .who`), then what to do, with no notation: "**Your turn.** Click the dice to roll[, or double first]." / "Move 4 and 3." (or "Move double 5.") / "Only one move is possible; it is made for you." / "4 and 3: no move is possible."; "**AI's turn.** Rolling…" / "Moving…"; a double offered keeps its sentence with the doubler in bold ("**You doubled.** AI to take or pass."); study mode "**Light's turn.**" / "**Dark's turn.**". Game over, the coach's peek, a flash message and the opening roll are as before. A finished play waiting for its pause reads "**Your turn.** Done." (it was the play in notation). The standing "Take back (U) if you want to play your move differently." tail is gone everywhere (`takeBackHint` and `aiLabel` removed; the opening tip in the coach's card says it). The live region is not re-announced on a redraw: the guard compares the plain text and the bold part, and a redraw of the same line leaves the nodes alone. Browser tests: `play.test.mjs` "the status line leads with whose turn" (exact strings at the roll and after it, no `/` in any text the line takes over three turns, the redraw keeps the same node), and the two tests that pinned "Only one play: 24/19." and "You rolled 6 and 5: no legal move." now pin the new strings exactly.

## Clear board, task 5: reasons for good plays (2026-11-25)

The owner: the coach "doesn't say why things are a good move either". The pure pieces, nothing on the page yet (task 6). `src/explain.js` `playDid({ before, played, mover, others })` gives what a play did from the position before and after it alone, in this order, each at most once: `hit` (`count`, highest `point`, `pips` as `playFacts` counts them), `point` (a point not made before, with a checker of the other side still behind it by `behind`; of several `first()`; `name` from `pointName`), `prime` (`longestPrime` after is `PRIME_MIN` or more, longer than before, and holds a checker back), `safe` (contact before and still after, no shot after, and at least one of `others` leaves a shot: said only when it was a choice, so never with `others` empty; when the play ends the contact only `race` is said, since "no checker alone" would repeat it), `race` (contact before and none after; `lead`) and `off` (checkers borne off). `src/wording.js` `praise(facts, ctx)`: at most two sentences in the facts' order; club has the beginner's sentences; strong is terse ("Hits (18 pips).", "Makes the 5-point.", "Makes a 4-prime.", "Leaves no shot.", "Race: 12 pips ahead.", "Bears off 2."). A point is placed with the fault sentence's own clauses (`pointWhere`, now shared with the missed and broken point sentences, which read as before). For the AI the race says "the AI is 12 pips ahead" and "the last of the other side's checkers" (`words(ctx)`), as the fault race sentence does. Tests: `test/explain.test.js` (one position per fact, hit then point, a point or wall with nothing behind it, `safe` absent when every other play is safe or none is given, a race with no contact before, a quiet play, steps alone, the position before unchanged) and `test/wording.test.js` (every sentence at beginner, club and strong; the AI's forms of the hit, point and race; three facts give two sentences). **Runs.** `npm test` 435 of 435. `npm run build` passes.

## Clear board, task 6: play chips and the reworded card (2026-11-25)

The coach's card names no play in notation below Strong, and every play it names is a chip that shows that play on the board. `src/page/coach-card.js`: a chip is `<button type="button" class="chip" data-chip="<node id>:<played|best|hintN>">`, its label `playWords` at the coach's level; `chipSpec(key)` resolves it against the game to `{ node: the roll it was played from, steps, text, color, best }` (the played play in its shown grade's colour, none when ungraded or for the AI's; the coach's plays in the best green), or null when the node is gone, there is no such play, or Find better moves yourself keeps the better play back. The entry: the pill, "**You** rolled 4 and 3."; a fault: "You played (chip)", "Better was (chip) (gave up about N games in 100)" (Strong: "−0.150"), "Try the better move" (a first tap: "Play it"), the fault reasons; Good: the chip on the head line, "A little better was (chip)", Try, and praise; Best: the chip on the head line and praise ("You found it!" kept); ungraded, grading and the AI's ungraded plays: the chip on the head line. Praise (`praiseFor`) is `praise(playDid(…))` for a play shown as Best or Good, from a roll with a choice and its read, kept on the grade as `g.did`; `gradeSpeech` says it after the verdict. "Back to my move" without the play in brackets. "Expected result" only at Strong. Hint list: each hint a chip, "wins N%" below Strong, "label · sub" at Strong. `answerTexts` also hides the words form. `src/page/coach-actions.js`: `showPlay(spec)` (peek is the spec; `best` marks the roll helped; null puts the board back), `peekAt` calls it with the coach's play in green; `pinned` (getter and setter), cleared by `clearCoachViews`; Their idea names the play with a chip and the rolls in words below Strong; Try it instead says the coach's play in words. `src/app.js`: `pointerover`/`focusin` on a chip in `#feedback`, `#hintBox` or `#threatBox` show its play, leaving puts the board back (not while a tap keeps one: `pinned`, or Try's `armed`); a touch click toggles `pinned`; any `pointerdown` outside a chip ends it, and on the board the click is swallowed; focusing a chip says "Showing: …". `setHTML` puts the focus back on a chip after a redraw (`restoring`: that focus shows nothing again). The board draws a shown play with that roll's dice and its colour; the status line reads "Coach's choice: …" for the coach's play, else "Showing: …". `state().preview` is `{ text, color, armed, pinned }` or null. `style.css`: `.chip[data-chip]` (accent edge, dotted underline, wraps). `test/browser/page.mjs`: `tap(selector)` (`Input.dispatchTouchEvent`). Tests: `test/coachcard.test.js` (seven new: chips and words at beginner, notation and equity at Strong, praise for Best and Good, Find better moves yourself names nothing, `chipSpec`, a four-step double, the stake), `test/coachactions.test.js` (`showPlay`, `pinned`, Their idea in words, Try it instead in words); browser `coach.test.mjs` 36 to 39 and `layout.test.mjs` 40, and 17 and 18 pin the new strings.
 **Runs.** `npm test` 443 of 443. `npm run test:browser` 73 of 73 (379 s). `npm run build` passes.

## Clear board, task 7: the rest of the page, and the notes (2026-11-25)

The whole piece (tasks 1 to 7): the board shows only "now" (the AI's arrows linger 1.2 s, no leftover dice), the cube in the middle reads 1, the status line leads with whose turn, the coach names no play in notation below "Strong player" (every play is a chip that shows it on the board), good plays get reasons, and Auto never gives Strong. This task sweeps the rest. `src/app.js` `nodeText`: the turn line under the controls reads "Turn 6 · AI rolled 5 and 1" below Strong; at Strong "Turn 6 · AI 5 and 1: 13/8 6/5" (the dice in words at every level, the controller's ruling, not "5-1"); the variation chips name a play with `playWords`. `src/page/review.js` `afterGameHtml`: below Strong the totals are sentences with one decimal ("Your mistakes cost you about 0.4 points; the dice gave you about 0.3."; "the dice cost you about 0.3" for bad luck; "The AI's mistakes cost it about …"; study mode names the side), Strong keeps "Your mistakes cost 0.42; the dice gave you +0.31"; a Key moment's play is `playWords`. `index.html`: the Learn section has no instruction that depends on notation ("4-4" is "a double 4") and a ninth part, "Reading notation" (`test/page.test.js` counts nine). Carried from the reviews: `startLinger` skips a play with no steps (a pass has no arrows to leave up); `test/wording.test.js` title, `play.test.mjs`'s `?fast` message, `CLAUDE.md` (the play.test paragraph, the coach-card row, the app.js size) and morning-notes ruling 31 (it says what the cube reads now) corrected.

Left as they are, each for a reason: `formatPlay` in `src/engine/engine.js`, `src/engine/fallback.js` (a read's `text`, an engine's own label), `src/game.js` (the saved-game text), `src/page/coach-actions.js` `backTo.text` (kept, never drawn), `src/page/coach-card.js` `answerTexts` (compares texts to hide the answer, not shown), `src/app.js` `state().steps`, `legal()` (hooks for tests), `nodeText` at Strong; `toFixed(` in `src/coach.js` (`label` and the stake line, shown only at Strong: `stakeHtml` and `lossText` gate them), `src/graph.js` and `coach-card.js` (SVG coordinates and the win bar's width), `src/wording.js` (`lossText` at strong), `review.js` (the Strong totals and the one-decimal sentences); the phone badge keeps "Blunder · 3-1" (dice, not a play; in words it overflows the top bar, `layout.test.mjs` 30). Tests: `test/review.test.js` (the totals at club and beginner, both signs of luck, the AI's row, study mode; the key moment in words), browser `play.test.mjs` (the turn line at club and at Strong). Checked by hand with a script (`local/t7-check.test.mjs`, a seeded whole game with the coach settled, hints and Their idea asked): the card, the status line, the turn line, the hints and the score panel hold no `13/8`, no `3-1` and no `−0.150`; the console is empty.
 **Runs.** `npm test` 443 of 443 (105 s; the first run, 164 s, failed the Learn-parts count in `test/page.test.js`, which the ninth part changed). `npm run build` passes (2.4 s). `npm run test:browser` 74 of 74 (285 s).

## Clear board: the whole-branch review's findings (2026-11-25)

A mouse resting on a chip no longer shows a play by itself once the game moves on: Chrome sends `pointerover` (and no `pointermove`) to whatever the redrawn card puts under a resting mouse, and a real move sends its `pointerover` before its `pointermove`; so `src/app.js` keeps where the mouse last moved (`movedTo`, a capture `pointermove` listener) and ignores a mouse `pointerover` at that very point (`resting`). The Try button's preview is held the same way; touch and the pinned and armed paths are unchanged. Focusing a chip says "Showing: …" only when its play is now the one shown (with a chip pinned, focusing another says nothing). The status line: at an earlier position, still forms with no bold part ("Earlier position · AI to move 3 and 2.", "… · You to roll.", "… · The start of the game.", Light/Dark in study mode); while the AI weighs the player's double, "**You doubled.** AI to take or pass." (it read "AI's turn. Moving…"). `src/page/review.js`: a Key moment at Club reads "Blunder: gave up about 5 games in 100." (Strong keeps "Blunder −0.150."); totals that round to 0.0 read "almost nothing" (and luck that rounds to nothing is never "cost"). `src/page/coach-actions.js`: Their idea names the rolls in words at every level. Notes: `CLAUDE.md` (`pinned` among the page getters, the play and coach test paragraphs), `docs/morning-notes.md` (the status line is under the board; the beginner's praise example; dice in words at every level). Tests: browser `coach.test.mjs` 40 (a resting mouse, `gammon.play`, the AI's reply: no preview and "Your turn. Click the dice to roll." in each of three rounds, a chip lay under the mouse in at least one; then a real move shows) and 38 (focusing another chip while one is pinned says nothing); `play.test.mjs` "the status line at earlier positions" (six exact lines, seed 11) and "while the AI weighs the player's double" (every line drawn while the AI thinks is the double); `test/review.test.js` (Club key moment, "almost nothing"), `test/coachactions.test.js` (rolls in words at Strong).
 **Runs.** `npm test` 443 of 443 (114 s). `npm run build` passes (2 s). `npm run test:browser` 77 of 77 (247 s).

## Roll button, task 1: "Click to roll" instead of faded dice (2026-11-25)

The owner read the faded dice where the player clicks to roll as the last turn's dice (they were a fixed decoration, `ROLL_FACES` 5 and 3). `src/view.js` `rollBtn` now draws an ivory pill (`rect.roll-pill`, 340 x 104, fully rounded) with "Click to roll" in 44 px dark bold inside it, and the transparent `rect.roll-hit` over it; the button keeps its role, name ("Roll the dice"), focus, keys and place. `ROLL_FACES` and the `.roll-die` styles are gone. The status line reads "Your turn. Click to roll." (", or double first.") and, at the opening, "Click to roll and see who starts."; the coach's opening tip and the Learn text match. Tests: `test/view.test.js` (no dice in the button, a pill, the label), browser `play.test.mjs` (the opening line and the button's label; the roll line) and `coach.test.mjs` 40 (the roll line). Looked at by eye at 1280 and 360 wide (`local/shot-roll.mjs`).
 **Runs.** `npm test` 443 of 443 (108 s). `npm run test:browser` 77 of 77.

## Roll button, task 2: the status line says what is unusual (2026-11-25)

On the player's live turn the line under the board says the rule that changes the turn, before the dice: with a checker of theirs on the bar, "Your turn. One of your checkers was hit. Bring it back in first: move 4 and 3."; with every checker home and none off yet, "Your turn. All your checkers are home. You can bear them off now: move 4 and 3." `moveLine(pos, c, dice)` in `src/app.js` reads the position as it stands (`applySteps` over the steps made so far), so the bar line goes as soon as the checker is in; the no-move, one-move and "Done." lines keep priority, and the AI's turn never gets either line. Test: browser `play.test.mjs` "the status line says a checker must come in, then that bearing off is open" (the bar line, then after the entering step the plain line; a closed board's no-move line; all home; one off; the AI on the bar).
 **Runs.** `npm test` 443 of 443. `npm run test:browser` 78 of 78. `npm run build` passes.

## Roll button: the whole-branch review's finding (2026-11-25)

A checker clicked before the roll said "Roll first: click the dice.", pointing at dice the board no longer draws; it says "Click to roll first." The "Roll for me" help (`index.html`) and its comment in `src/app.js` say "Click to roll" too. Test: browser `play.test.mjs` (the unusual-turns test clicks a checker before the roll). Deferred minors: the pill's comment in `style.css` says focus lights it (only the blue ring shows); the longest new status lines (about 80 characters) are not measured at 320 px wide; study mode reads "Dark's turn. One of your checkers was hit."
 **Runs.** `npm test` 443 of 443. `npm run test:browser` 78 of 78.

## Roll button: the owner's second look (2026-11-25)

**The AI's arrows stay until the roll.** The timed linger (`PACE.linger`, `lingerNode`, `startLinger`, `endLinger`, the coach-actions `startLinger` hook) is gone; `keepsArrows(node)` in `src/app.js` says when the play before keeps its arrows at the end of the line: at a side's roll (not while the dice are in the air: that roll has begun), and at a roll "Roll for me" made (`autoRolled`) until the first checker moves. A reload or a step back to the end shows them again; the AI's dice stay hidden there as before (`isNow`). `state().lingering` reads `keepsArrows`. **The button lights under the mouse**: `.roll-dice:hover` whitens the pill and rings it blue, as focus does. **"Tap to roll"**: `rollWords()` (`(pointer: coarse)` at load, then the last `pointerdown`'s type) words the button (`rollLabel`, a new `render` field), the status line and "… first.". **"Roll for me"** rolls whether or not the player may double (it waited whenever the cube was in reach, so with the cube centred it almost never rolled). Tests: browser `play.test.mjs` (the AI's arrows and no dice at my roll, cleared by the roll; "Roll for me" with the cube in play, the arrows until the first checker moves; the blue ring under the mouse and "Tap to roll" after a tap), `saving.test.mjs` 34 (a reload and a step back keep the AI's arrows, no dice), `mind.test.mjs` 35 (the arrows still up 1.5 s later, gone once the dice are in the air, never two pairs of dice), `test/view.test.js` (`rollLabel`), `test/coachactions.test.js` (no `startLinger`).
 **Runs.** `npm test` 443 of 443. `npm run test:browser` 80 of 80. `npm run build` passes.

## Roll button: "Roll for me" counts down (2026-11-25)

The owner: with "Roll for me" on, say so and count down, so there is a moment to double, or to click and roll at once. `proceed` in `src/app.js` starts a countdown of `PACE.count` (3) seconds, one tracked timer a second (`counting`), then rolls; `PACE.roll` (0.4 s) is gone. The button reads "Rolling in 3", 2, 1 ("Rolling for you…" was 348 units in the 340 pill; the pill stays 340); the status line "Rolling for you in 3, or double first." ("Rolling for you in 3…" where the cube is out of reach, and at the opening). `autoRolls(node)` is the one test of whether it will roll, for `proceed` and the words. Test: browser `play.test.mjs` (pacing on: "Rolling in 3" and its line, room in the pill, "Rolling in 2" a second later, not yet rolled, a click rolls at once).
 **Runs.** `npm test` 443 of 443. `npm run test:browser` 80 of 81 on the whole run: `coach.test.mjs` 37 timed out once waiting for "Showing: …" in the live region (a chip focused, autoRoll off: none of this change's paths); the file alone then passed three times running. `npm run build` passes.

## Wrap-up: coach test 37, notes (2026-11-25)

`coach.test.mjs` 37 timed out once in a whole run waiting for "Showing: …" in the live region, though the play was shown. The cause is the test's match, not the page: `announce.js` joins whatever is said within 30 ms into one text, so a remark said just before reads "… Showing: 6 to 5, 6 to 2." and `startsWith('Showing: ')` never matched; it now looks for "Showing: " anywhere (no other test matches the live region with `startsWith`). Not reproduced on demand: the batching is read from the code; the file passed three runs after. Notes: `docs/morning-notes.md` gains "Roll button" and "Next: 3D dice (decided, not built)" (the owner's choices); `CLAUDE.md` counts 81 browser tests and `app.js` about 1,300 lines.

## Wrap-up: the second review's findings (2026-11-25)

An outside review (another model, `local/review-round2.md`) of the round after the first review (`30ed1df..7703f73`). Fixed in `src/app.js`: a click on a checker during "Roll for me"'s countdown flashed "Rolling for you in 3…" for 5 s, freezing the line past the roll; it now does nothing (the line already counts). A take-back (or Try again on a cube decision) to a roll point drew "Earlier position · You to roll.", the AI's dice beside the button, and "Roll for me" rolled it again at once: the present (`present`, read by `isNow` and the arrows) is now the end of the line or a position gone back to in play (`live`), the status line says "Earlier position" only when stepping through, and `autoRolls` wants a position not rolled from before. New game holds the countdown (and any other flow timer) while its dialog is open; a cancel starts it again. A roll by click, and AI move, end a countdown they overtake (`holdTurn`, `counting = 0`); `newGame` forgets `autoRolled`. Tests: browser `play.test.mjs` "during the countdown" (pacing on: a click on a checker, then the line counts on to 2; New game open 3.6 s, nothing rolled; cancelled, "Rolling in 3" again, then the roll) and "a roll taken back is the present" (the countdown's line with the cube in reach; rolled; taken back to the same node, no roll, "Your turn. Click to roll, or double first.", the AI's arrows and no dice; a double from there).
Not taken, each a ruling: a reload after "Roll for me" rolled loses the AI's arrows (keeping them would need the roll's origin saved; minor); the coach's opening tip and the help text say "Click to roll" on touch screens; screen readers hear no prompt during the countdown (as with the 0.4 s pause before); no dedicated test for a countdown timer left by a click (now dropped at once; no symptom before).
 **Runs.** `npm test` 443 of 443. `npm run test:browser` 83 of 83. `npm run build` passes.

## 3D dice (2026-12-02, branch `dice-3d`)

The owner's simplified design (`docs/superpowers/specs/2026-12-02-3d-dice-design.md`): the dice stay where they were but are cubes, slightly tilted at rest, and on a roll they spin in place onto the roll in 0.7 s.

- `src/cube3d.js` (new, pure): each value's face frame in the die (u right, w down, n out; opposite faces add to seven), the rest pose (the value's face to the front, then tilted −18° about x and −14° about y), `spinPose(v, spin, t)` = a turn about the spin's axis by `turns × (1 − easeOut(t))` applied to the rest (so t = 1 is exactly the rest), `cubeFaces` (the faces seen, each with the SVG matrix that maps the flat −36..36 face onto the cube, and its light), `frontValue`, `outline` (convex hull of the corners), `randomSpin` (a random unit axis, 1.5 to 3 turns). `test/cube3d.test.js`.
- `src/view.js` `die(v, x, y, cls, pose)`: the outline, then each face (rect, pips, a shade rect whose opacity follows the light), under the same `translate(x y)` group with `data-value` = the face in front. `drawDice` gives each die its spin pose when `s.rolling` is `{ t, spins }`. `DIE_HALF` 30. CSS: `.die-body`, `.face` (non-scaling stroke), `.shade`; the drop shadow moved to the die's group.
- `src/page/dice-roll.js`: `ROLL = { ms: 700, tick: 16 }`; `rollEffect(side, dice, settled)` keeps `{ side, dice, spins, t }` (t from a `now()` hook, performance.now by default) and redraws the board each tick; the passing faces are gone. Both callers (`roll()` in `app.js`, the AI's turn in `ai-turn.js`) pass the dice they decided. `app.js` hands the view `rolling: { t, spins }`.
- Tests: `test/diceroll.test.js` (frames, the spins, t rising, the same seed the same spins), `test/view.test.js` (three faces at rest, the front drawn last with the roll's pips; a spin part way is turned, at t = 1 exactly the rest). Browser test 11 of `mind.test.mjs` unchanged: the face in front changes while the dice spin.
- Checked by eye: `local/shot-spin.mjs` takes frames of the AI's spin with the page's clock paused (CDP virtual time), `local/shot-dice.mjs` the dice at rest.
- **Runs.** `npm test` 447 of 447. `npm run test:browser` 83 of 83. `npm run build` passes.
- **Straight on (same day).** The owner tried the tilt and chose the dice facing straight up: `TILT` is 0 and `DIE_HALF` 36, so at rest a die is the flat face, 72 across, as before; only the spin is 3D. Mid-spin the two dice can overlap for a moment (a spinning die is up to 125 across, 86 apart); left as it is.
