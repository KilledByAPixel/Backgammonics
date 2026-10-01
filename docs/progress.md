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
