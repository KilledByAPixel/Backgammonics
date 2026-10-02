# Codebase review

Reviewed: October 2, 2026.

## Scope and assessment

Reviewed the browser entry point, game record and rules interfaces, AI/coach worker lifecycle, persistence, build/deployment scripts, project documentation, and test coverage. This is a code review, not a complete audit of the GNU Backgammon numerical port. No application fixes were made.

The architecture has useful boundaries: rules and game records are independent of the DOM, analysis runs in workers, and coaching explanations are derived from position facts. The reference fixtures, seeded games, cancellation checks, and fallback tests provide substantial coverage. The highest-priority findings concern destructive build behavior and failure recovery.

## Findings

### 1. High: custom build output can delete the repository or another existing directory

**References:** `tools/build.js:20`, `tools/build.js:156`.

`--out` is resolved directly and passed to `fs.rmSync(dist, { recursive: true, force: true })`, without checking its relationship to the repository or whether it contains unrelated files. For example, running the build with `--out .` would target the entire working repository, including its Git metadata. A parent directory or an existing source directory can also be selected.

**Recommendation:** Reject the repository root, its ancestors, source/input directories, and filesystem roots before deletion. For arbitrary custom output locations, require an empty directory or a marker proving that the directory belongs to this build. Validate and bundle inputs before clearing an existing output so a build error does not destroy the previous usable artifact.

**Verification:** Confirmed by tracing argument resolution and the unconditional recursive removal. The destructive example was deliberately not executed. Add regression tests that verify rejection while preserving sentinel files.

### 2. Medium: stalled engine-data downloads prevent fallback and leave searches pending

**References:** `src/engine-client.js:12-17`, `src/engine-client.js:23-27`, `src/engine-worker.js:44-46`, `src/app.js:652`.

Downloads have no application timeout. Both `fetch()` and `res.arrayBuffer()` must complete before the shared data promise settles. A connection that stalls before headers or during the body leaves every worker waiting on `ready`. The pip-count fallback handles rejected requests and damaged data, but cannot run while a request remains pending. An AI search can therefore leave the UI thinking indefinitely, and coach searches remain outstanding too.

**Recommendation:** Bound the entire download, including body consumption, with an abort deadline; feed a timeout error through the existing fallback path. Test stalled headers and stalled bodies, alongside the existing missing/damaged-data cases.

**Verification:** A focused Node check replaced `fetch` with a never-settling promise. The engine accepted a search, remained busy, and sent no data message to its worker. The effect on the page follows from its awaited search and the worker's readiness gate; this was not reproduced in a real browser.

### 3. Medium: the offered AI retry cannot recover from a worker startup failure

**References:** `src/engine-client.js:21`, `src/engine-client.js:31-38`, `src/engine-client.js:44-51`, `src/app.js:112-114`, `src/app.js:588-589`.

The error handler resolves the currently pending search but does not mark the engine unusable or create a replacement worker. The page tells the user to press **AI move** to try again. If worker loading failed, a subsequent search posts to the same failed worker, which cannot answer; there may be no further error event to resolve that new promise. If the error arrived before a search, the same problem affects the first later search.

**Recommendation:** Track worker failure and settle later searches immediately, or recreate the worker and resend engine data before allowing a retry. Make the displayed recovery action reflect the implemented recovery behavior.

**Verification:** A mocked worker emitted a startup error. The first search returned `null`; the retry used the same worker and remained pending until explicitly cancelled. This check verifies client lifecycle behavior, not browser-specific worker termination.

### 4. Medium: autosave failures are invisible to the player

**References:** `src/app.js:1647-1659`, `src/session.js:10-24`, `src/session.js:64-65`.

The game advertises automatic persistence, but `save()` silently swallows write failures. `safeStorage()` probes reading only, so storage that permits reads but refuses writes is returned as usable. With exhausted quota, a growing variation tree, or unavailable persistent storage, play continues while the stored game remains older or absent. A reload can silently lose recent progress. The in-memory fallback also gives the player no indication that their game will disappear when the page closes.

**Recommendation:** Preserve playability, but show a persistent, unobtrusive saving-status notice when persistence fails and offer the existing text export. Distinguish temporary in-memory storage from durable storage, and avoid repeating an alert on every move.

**Verification:** Confirmed from the storage probe and write exception handlers. Add a storage mock that succeeds on `getItem` and throws on `setItem`; verify both continued play and visible feedback.

### 5. Medium: fixture agreement tests depend on a production wall-clock deadline

**References:** `test/search.test.js:101-119`, `src/engine/engine.js:140`, `src/engine/engine.js:178`.

The fixture test requests two-ply analysis without overriding the engine's default 15,000 ms limit, then requires the full set of deeply evaluated plays. On a slow or contended runner the engine can legitimately return partial-depth results, which the test reports as a fixture mismatch.

**Observed:** The full suite failed for position `xGfwESDgM/EAWA`, dice 5-5: five plays reached two plies instead of the expected seven. An isolated check of that position completed in 4.567 seconds and returned seven deep plays with the default deadline; an unlimited check also returned seven. This strongly suggests deadline sensitivity under load, rather than a persistent fixture disagreement, but the original run did not log when its deadline was reached.

**Recommendation:** Use `maxTime: Infinity` for numerical/filter agreement tests and keep bounded-time behavior in the dedicated timeout tests. Check other depth-dependent tests for the same assumption. Do not loosen fixture tolerances to address this failure.

## Additional recommendations

- **Include third-party notices in distribution artifacts.** `tools/build.js:174` copies `LICENSE` but does not copy `THIRD_PARTY_NOTICES.txt`, which records attribution and provenance for the shipped engine and weights. Include that file in the site and ZIP, and assert its presence in the build tests. This is an artifact completeness observation, not a legal compliance determination.
- **Add browser integration coverage.** `test/flow.test.js` primarily exercises the pure turn/game interfaces, and `test/page.test.js` checks HTML/source text. These are useful but do not verify actual DOM event wiring, browser workers, focus restoration, or rendering together. Automate a short opening-to-AI-turn flow, reload during a partial turn, cube response, and worker-failure recovery against the built site. Existing manual browser notes are useful evidence but are not repeatable CI coverage.
- **Split the page controller gradually.** `src/app.js` combines timers, AI flow, persistence, rendering, coaching interactions, and accessibility in roughly 2,000 lines. Extract persistence and AI lifecycle first, with explicit state inputs and callbacks, to make the failure cases above easier to verify. This is a maintainability recommendation, not a functional defect.

## Validation and limits

- Runtime: Node.js v22.13.1 on Windows.
- Full test command: `node --test test/*.test.js`; **311 passed, 1 failed, 312 total**, in 405.997 seconds. The failing reference test is described in finding 5. Build and worker tests passed as part of this run.
- Isolated failing-position check: seven plays reached two plies with both the default deadline and an unlimited deadline. The whole suite was not rerun.
- Focused worker checks: passed using mocked download/worker behavior in an ignored local script.
- No destructive build command was run. Existing tests build into temporary directories.
- No live browser session, screen-reader/phone testing, extended `SEARCH_FULL=1` run, or new GNU Backgammon fixture export was performed.

## Suggested order

1. Guard build output deletion.
2. Bound engine downloads and implement worker retry/failure state.
3. Surface persistence failures.
4. Remove wall-clock dependence from reference agreement tests.
5. Preserve distribution notices and add a small browser smoke suite.
