# For the sibling apps: what to take over from this one

Written 2026-10-02 for GoYomi (9×9 Go) and Reversiology (Reversi), by
reading their code. Nothing in either was edited, built or run.

## 1. How to use this document

This is for an agent that has not seen the session that wrote it. Read this
section, then the summary table, then only the section of the item you are
working on: each item stands alone.

**The three repositories.**

| App | Where | What was read |
|---|---|---|
| Backgammon (this app) | `C:\dev\claude\backgammon` | branch `tests-and-split` at `076c9e6` (to be merged into `master` by the owner) |
| GoYomi | `C:\dev\claude\go_dojo` (GitHub `KilledByAPixel/GoYomi`) | branch `master` at `f80bb4b`, 2026-09-30 |
| Reversiology | GitHub `KilledByAPixel/Reversiology` | `upstream/main` at `50e294c`, 2026-09-30, read in `C:\dev\claude\yomi_trailers\apps\reversiology` |

The Reversiology folder above is a trailer rig's fork: its checked-out
branch (`trailer`) is not the app. Read the app there with
`git -C C:/dev/claude/yomi_trailers/apps/reversiology show upstream/main:<path>`,
and do the work in a real clone of `KilledByAPixel/Reversiology` (ask the
owner where his is), never in the trailer fork. If `upstream/main` has moved
on since `50e294c`, re-check each citation before relying on it.

**Shared ancestry.** GoYomi came first (its first commit is from
2026-09-15); Reversiology (from 2026-09-28) was built on GoYomi's layout;
this app was copied from Reversiology. Fixes have moved between them since
(Reversiology's log has nine commits marked "from GoYomi"). All three have the same layout: `index.html`
and `style.css` at the root; `src/app.js` as the page controller with a
`window.<hooks>` object at its end; `src/engine-client.js` (an `Engine` per
Web Worker, an `EnginePool`); `src/engine-worker.js`; `src/game.js` (the game
record as a tree); `coach.js`, `explain.js`, `wording.js`, `access.js`,
`announce.js`, `view.js`, `graph.js`, `sound.js`, `zzfx.js`; `tools/build.js`
(the same regular-expression inliner, line for line in most places, writing
`dist/` and a ZIP); tests as `node --test test/*.test.js`; a GitHub Pages
workflow that runs the tests and the build. Code written for one usually
ports to the others with names changed.

What differs, in short:

- **GoYomi** has two engines: its own Monte-Carlo search (`src/mcts.js`, in
  `src/engine-worker.js`, no data to download) and KataGo's network run with
  TensorFlow.js in a separate worker (`src/katago-worker.js`, `src/katago/`,
  the network in `nets/`, tf.js in `vendor/`), handled on the page by
  `KataWorker`, `KataEngine` and `KataPool` in `src/engine-client.js`. Every
  AI level plays with KataGo when it runs; the built-in engine is the
  fallback. Its build is the same inliner as here; `esbuild` (a
  devDependency) is used only by `tools/vendor-tf.js` to bundle tf.js into
  `vendor/`, not by the build. GoYomi has npm devDependencies; this app and
  Reversiology have none.
- **Reversiology** has one engine, an alpha-beta search with a WebAssembly
  core (`src/engine/`), whose evaluation weights (`weights/eval.bin.gz`) and
  core (`src/engine/core.wasm`) are downloaded by the page and sent to each
  worker, as this app does with its nets. It also has puzzles and named
  openings.
- **This app** has dice, a turn made of several checker moves
  (`src/turn.js`), and a doubling cube; none of that exists in the siblings.

**Citations.** Each piece of evidence is written as the app, the file and
line in backquotes, then the line (or an exact part of a long line) in
backquotes, for example GoYomi `src/engine-client.js:12` `this.worker.onerror = e => {`.
GoYomi paths are under `C:\dev\claude\go_dojo`; Reversiology paths are in
`upstream/main`; Backgammon paths are in this repository; Trailer paths are
under `C:\dev\claude\yomi_trailers`. Every citation was re-opened and
checked against the file before this was committed (see section 5).

**Words used in the table.** *Same problem*: the sibling has the fault, or
lacks the guard or test, that the item adds here. *Already handled*: the
sibling does it, in its own way. *Does not apply*: the item has nothing to
act on in that app. *Not checked*: could not be confirmed by reading.

**Order.** Do the items in this order; each is independent, so stopping
after any of them leaves the app better and nothing half done:

1. The build's delete guard (item 1): the only fault that can destroy work.
2. Replacing a failed worker (item 3), then the download deadline (item 2):
   both leave the AI "thinking" for ever.
3. The autosave notice (item 4).
4. Third-party notices (item 14) and the page id test (item 12): small.
5. Automation hooks (item 7), then the browser suite (item 6), which needs them.
6. The soak test (item 13).
7. Moving page logic out of `app.js` (item 8): only after this app's own
   split has been finished and proven (see item 8), and after the browser
   suite exists in the sibling to hold it.

For every item: run the sibling's `npm test` before and after, and its build
(`node tools/build.js`) if the item touches the build or `src/` imports.
`src/` files must keep to the inliner's forms (single-line
`import { a, b } from './x.js';`, `export function|class|const|let`,
`export { a, b };`); GoYomi's `katago-worker.js` also has one dynamic
`import()` that its build patches by exact text, so leave that line as it is.

## 2. Summary

| # | Item | GoYomi | Reversiology |
|---|---|---|---|
| 1 | Build: refuse an output directory that is not the build's; clear only after bundling | same problem, small | same problem, small |
| 2 | Engine data download with a deadline | does not apply to the built-in engine (no download); already handled for KataGo (60 s start-up limit) | same problem, small |
| 3 | A worker that broke is replaced by the next search | same problem for the built-in engine, small; KataGo already handled (fails for good, falls back by design) | same problem, small |
| 4 | Autosave that is not happening is said; one storage accessor that reports `durable` | same problem, medium | same problem, medium |
| 5 | Tests that assert on a read must not depend on a wall-clock limit | already handled (reads by count) | already handled (no limit by default) |
| 6 | Browser test suite with a dependency-free Chrome driver | same problem (no suite), large; KataGo needs a visible GPU Chrome | same problem (no suite), large |
| 7 | Automation hooks: tracked timers, `settle()`, `?fast`, seeded games, a storage handle, `state()` | same problem, medium | same problem, medium |
| 8 | Page logic in modules outside `app.js`, tested in node (the coach queue; then the split) | same problem, large | same problem, large |
| 9 | Grade a move only from a read that has it at full depth | already handled | already handled |
| 10 | Reasons gated on the grade the player is shown | already handled | already handled |
| 11 | Shared test helpers; no test file imports another | does not apply | does not apply |
| 12 | A page test: every id the code looks up exists | same problem (no test; no missing id today), small | same problem (no test; no missing id today), small |
| 13 | A soak test: seeded whole games through the game record, every node checked | same problem, medium | same problem, partly covered, small |
| 14 | Third-party notices in the build output | already handled | same problem, small (the owner decides whether a notices file is wanted) |

## 3. The items

### Item 1. The build's delete guard

**What it is.** `node tools/build.js --out <dir>` empties `<dir>` before
writing. Here, `tools/build-guard.js` (`outputRefusal(root, out)`) refuses,
with exit code 1 and before anything is touched: the repository, anything
above it, a drive root, anything inside the input directories, a path that is
a file, and any existing directory that holds files but not the marker file
every build writes (`.backgammon-build`). `dist/` under the repository is
always allowed. The build also reads, bundles and zips everything in memory
first and clears the output only then, so a build that throws leaves the last
output as it was.

**Why it matters.** `--out .` deletes the whole repository, `.git`
included, and `--out ..` more (the external review, `docs/code-review.md`,
finding 1, rated it High).

**Here.** `tools/build-guard.js`, `tools/build.js`, tests in
`test/build.test.js` ("refuses to clear the repository…", "a directory that
holds something else is refused…", "a build that fails leaves the last one as
it was", "build guard: what it says about a directory"). Commit `09d73c3`:
`git -C C:\dev\claude\backgammon show 09d73c3` shows the whole change (the
guard, the build reordered, the tests) in one diff, the best thing to port
from.
Backgammon `tools/build.js:27` `const refusal = outputRefusal(root, dist);`
and the clearing moved to the end, Backgammon `tools/build.js:231` `fs.rmSync(dist, { recursive: true, force: true });`.

**Evidence.**

- GoYomi `tools/build.js:20` `const dist = path.resolve(arg('--out') || path.join(root, 'dist'));`
  then, with no check between, GoYomi `tools/build.js:155` `fs.rmSync(dist, { recursive: true, force: true });`,
  before any input is read: GoYomi `tools/build.js:159` `for (const f of fs.readdirSync(path.join(root, 'vendor')))`.
- Reversiology `tools/build.js:20` `const dist = path.resolve(arg('--out') || path.join(root, 'dist'));`
  then Reversiology `tools/build.js:156` `fs.rmSync(dist, { recursive: true, force: true });`,
  before Reversiology `tools/build.js:161` `files.set('weights/eval.bin.gz', fs.readFileSync(path.join(root, 'weights', 'eval.bin.gz')));`.

**Porting, step by step.**

1. Copy `tools/build-guard.js`. Change `MARKER` to the app's name
   (`.goyomi-build`, `.reversiology-build`). Set `INPUT_DIRS` to what the
   build reads and what must never be lost: GoYomi `src`, `tools`, `test`,
   `vendor`, `nets`, `docs`, `.git`, `local`, `node_modules`;
   Reversiology `src`, `tools`, `test`, `weights`, `.git`, `local`. A
   candidate to add to Reversiology's list: `.github` (its Pages workflow);
   `weights` (the evaluation weights the build reads) must stay in it. Look
   at what its root holds before settling the list (GoYomi's too: `.github`
   is a candidate there as well).
2. In `tools/build.js`, call `outputRefusal(root, dist)` right after `dist`
   is resolved; on a refusal print `Not building into <dist>: <reason>.` and
   `process.exit(1)`.
3. Move `fs.rmSync` / `fs.mkdirSync` to after every `files.set(...)` and the
   `index.html` swaps, and build the ZIP in memory before clearing (here:
   `const archive = noZip ? null : zip([...files]);`, written after the
   files). Write the marker file into the new output.
4. The siblings' build tests already build into a fresh `mkdtempSync`
   directory, which the guard allows (an empty directory). The new tests
   need a copy of the repository to build in, so that a guard that fails
   deletes the copy and not the work: this app's `copyOfRepo()` in
   `test/build.test.js` makes one in a temporary directory, as
   `<tmp>/parent/repo` with a `keep.txt` in `parent` (to see that `--out ..`
   touched nothing above), copies the root files the page needs and the
   directories the build reads (here `src` and `weights`; in a sibling,
   whatever its build reads, e.g. GoYomi's `vendor`, cited above), copies only `tools/build.js` and `tools/build-guard.js` into
   `tools/`, and gives every other directory in `INPUT_DIRS` a `keep.txt`;
   the build is then run with `cwd` set to the copy (the build takes its root
   from where its script is). Register each temporary directory in one list
   removed by a single `process.on('exit')` listener: one listener per
   directory passes Node's limit of ten and prints a
   `MaxListenersExceededWarning`.
5. Tell the owner: an `--out` directory left by an older build is refused
   once (it has files and no marker); empty it and build again. `dist/` is
   not affected.

**How to prove it.** Port the four tests named above from
`test/build.test.js`. They run the build in a copy of the repository in a
temporary directory (never on the repository itself): `--out` set to `.`,
`..`, a drive root and each input directory is refused with a plain message
and no stack trace, and the copy's files (and a file in its parent) are all
still there; a directory holding someone else's file is refused and the file
is untouched; an empty directory, a new one, one with the marker, and
`dist/` are built into; and a build made to fail (an import form the
inliner does not know, written into the copy's source) leaves the previous
output exactly as it was.

### Item 2. The engine data download has a deadline

**What it is.** The page downloads the engine's data once and sends it to
every worker. Here the whole download (headers and bodies) is bounded by
`DOWNLOAD_MS` (30 s) in `src/engine-client.js`, with an `AbortController`
and a timer that answers by itself (it does not rely on the request noticing
the abort). At the deadline the workers get the same `{ error }` message as
for a failed download, so they play on without the data (here by pip count)
and the page says so as usual.

**Why it matters.** A request that stalls before its headers or in the
middle of its body never settles; every worker waits for its data, every
search waits for its worker, and the AI shows "thinking" for ever. The
existing fallback for a missing or damaged file cannot run while the request
is pending (review finding 2).

**Here.** `src/engine-client.js` (`DOWNLOAD_MS`, `loadData`, `Engine.downloadMs`
for tests), `test/client.test.js` (a fake `fetch` and `Worker`; a fresh copy
of the module per test by a stamp in the import address, since the download
is cached for the life of the module). Commit `b643827`.
Backgammon `src/engine-client.js:19` `export const DOWNLOAD_MS = 30000;`.

**Evidence.**

- Reversiology: two downloads with no deadline,
  Reversiology `src/engine-client.js:7` `const loadWeights = () => weights ||= fetch(new URL('../weights/eval.bin.gz', import.meta.url))`
  and Reversiology `src/engine-client.js:10` `const loadCore = () => core ||= fetch(new URL('./engine/core.wasm', import.meta.url))`;
  both are awaited before anything is sent to the worker,
  Reversiology `src/engine-client.js:19` `Promise.all([loadWeights(), loadCore()]).then(([w, c]) => {`;
  and every search in the worker waits for that message,
  Reversiology `src/engine-worker.js:40` `await ready;`.
  Same problem.
- GoYomi, built-in engine: its worker imports only modules and fetches
  nothing (GoYomi `src/engine-worker.js:4` `import { Search, seed } from './mcts.js';`),
  so there is no download to bound. Does not apply.
- GoYomi, KataGo: the worker downloads the network and imports tf.js itself
  (GoYomi `src/katago-worker.js:24` `const netBytes = fetch(NET).then(res => {`),
  and the page gives the whole start-up a limit,
  GoYomi `src/engine-client.js:151` `constructor({ startupMs = 60000, stallMs = 30000 } = {}) {`
  and GoYomi `src/engine-client.js:183` `if (!this.timer && !this.info) this.timer = setTimeout(() => this.fail('KataGo took too long to start'), this.startupMs);`;
  `fail()` terminates the worker, which ends the download. It is tested:
  GoYomi `test/engine-client.test.js:105` `test('KataWorker: a start that never finishes times out, and a late answer changes nothing', { timeout: 2000 }, async () => {`.
  Already handled.

**Porting (Reversiology), step by step.**

1. In `src/engine-client.js`, replace `loadWeights` and `loadCore` with one
   `loadData()` that starts both fetches with one `AbortController`'s
   `signal`, and races them against a timer of `Engine.downloadMs`
   (`DOWNLOAD_MS = 30000`, exported) that rejects by itself and then aborts.
   Clear the timer when the race settles; attach an empty `.catch` to the
   fetches so an abandoned one does not report an unhandled rejection.
2. Keep Reversiology's two different failure meanings: no weights is an
   error sent to the worker (`{ error }`, which makes it search with no
   evaluation and warn, `Engine.onWarning`); no core is `null` (the worker
   searches in JavaScript instead of WebAssembly). At the deadline send the
   weights' error ("the evaluation took too long to arrive") and no core.
3. Nothing changes in `engine-worker.js`: it already treats `error` as a
   failed load.

**How to prove it.** Port `test/client.test.js`'s first four tests: data
that arrives is sent and the deadline then changes nothing; a fetch that
never answers is given up at the deadline and the worker is told; headers
that arrive with a body that never does are given up the same way; a failed
download says why. Set `Engine.downloadMs` short in the test. Reversiology
has no test of `engine-client.js` today, so the fake `Worker`, the fake
`fetch` and the fresh-module import come over too.

### Item 3. A worker that broke is replaced by the next search

**What it is.** Here, after a worker's `error` event the `Engine` marks
itself failed, terminates the worker, resolves the search in hand with
`null`, and calls `Engine.onError` once. The next `search()` starts a new
worker, sends it the engine data again and runs there: one new worker per
search asked for, so a worker that can never start is not rebuilt in a loop.
Messages and errors from a replaced worker are ignored. The page's "press
AI move to try again" is then true. A coach engine that breaks still turns
the coach off, as before.

**Why it matters.** Without it, a search sent after the error goes to the
dead worker, which never answers; there may be no further error event to
settle it. On the page the AI shows "thinking" for ever and the "AI move"
button does nothing (review finding 3; the review reproduced the hang with a
mocked worker).

**Here.** `src/engine-client.js` (`Engine.start()`, `failed`),
`test/client.test.js` (the last four tests), the browser test "a worker that
fails is replaced" in `test/browser/failure.test.mjs`. Commit `02d38ad`.
Backgammon `src/engine-client.js:83` `if (this.failed) this.start();`.

**Evidence.**

- Reversiology `src/engine-client.js:27` `this.worker.onerror = e => {`:
  the handler resolves the search in hand and reports, but neither marks the
  engine failed nor replaces the worker; the next search posts to the same
  worker, Reversiology `src/engine-client.js:45` `this.worker.postMessage({ type: 'search', id, color: Array.from(board.color), toPlay: board.toPlay, opts, reportMs });`.
  The page awaits that search with the AI marked as thinking,
  Reversiology `src/app.js:300` `const results = await opponent.search(node.board,`,
  and the "AI move" button asks again,
  Reversiology `src/app.js:1351` `$('#btnAI').onclick = () => aiMove(true, true);`.
  The page's message tells the player to reload rather than retry
  (Reversiology `src/app.js:92` `Engine.onError = (name, msg) => flash(`),
  but nothing stops the retry from hanging. Same problem.
- GoYomi, built-in engine: the same handler,
  GoYomi `src/engine-client.js:12` `this.worker.onerror = e => {`,
  and the same reuse of the worker,
  GoYomi `src/engine-client.js:27` `this.worker.postMessage({ type: 'search', id, position, playouts, maxTime, reportMs });`.
  The built-in engine is what the AI uses whenever KataGo is not running,
  GoYomi `src/app.js:388` `return kata.state === 'ready' ? kata.opponent : builtin.opponent;`.
  Same problem.
- GoYomi, KataGo: a failure is final by design. `KataWorker.fail()` ends
  every search and marks KataGo dead (GoYomi `src/engine-client.js:190` `fail(message) {`),
  later searches end at once (GoYomi `src/engine-client.js:233` `if (this.host.dead) return Promise.resolve(null);`),
  and the page switches the AI and the coach to the built-in engine and
  replays the AI's move there (GoYomi `src/app.js:138` `kata.host.onFail = message => {`).
  Already handled; leave it as it is.

**Porting, step by step.**

1. In `Engine`, move the worker's creation, its handlers and the data
   message into `start()`; keep `this.worker` as the current worker and check
   `this.worker === worker && !this.failed` in every handler, so a replaced
   worker's late messages and errors are nobody's.
2. In `onerror`: `this.failed = true`, `worker.terminate()` in a try,
   resolve the pending search with `null`, call `Engine.onError` once.
3. In `search()`: after `this.cancel()`, `if (this.failed) this.start();`.
   In `cancel()`, do not post `stop` to a failed worker.
4. Reversiology: `start()` must resend `{ type: 'weights', bytes, wasm, ttBits, error }`
   from the cached download (a fresh `.slice(0)` of each buffer, since they
   are transferred), so keep `ttBits` on the instance. GoYomi's built-in
   engine has no data to resend.
5. GoYomi's `EnginePool.search` runs one search per engine and already
   settles when every engine has finished or failed; it needs no change, as
   each `Engine.search` now restarts its own worker.
6. If the page's message promises a retry ("press AI move"), it is now true;
   otherwise leave the wording to the owner.

**How to prove it.** Port the four worker tests of `test/client.test.js`: a
worker that broke before any search is replaced by the next search, which is
answered; one that breaks during a search answers it with `null` and the
next search is answered; two failures in a row give `null` and one report
each, with nothing left waiting; the engines of a pool recover each by
itself. GoYomi already stubs `Worker` in `test/engine-client.test.js`; add
the tests there. Once a browser suite exists (item 6), port the browser test
too: `new <hooks>.Engine('probe')`, call its `worker.onerror({ message: 'test' })`,
then `search()` and expect an answer within a deadline.

### Item 4. The autosave notice and the storage accessor

**What it is.** Here the page reaches storage only through one accessor,
`safeStorage()` in `src/session.js`: the browser's `localStorage` when it can
be read, else a stand-in in memory (so blocked site data never stops the
page). The accessor reports `durable`: false for the stand-in, false when a
probe write of a throwaway key fails at start, and afterwards whatever the
last write did. `save()` no longer swallows a failed write: `kept(written)`
in `src/app.js` shows one line under Save game / Load game ("Your game is not
being saved in this browser. Use Save game to keep it."), says the same once
in the status line when it starts, and takes the line away when a later
write works. Play is unchanged. `gammon.storage` and `state().notSaved` are
there for tests.

**Why it matters.** The page saves by itself and the player relies on it. A
full quota, a growing game tree, storage that reads but refuses writes, or
blocked storage all leave the player believing the game is kept when a
reload will lose it (review finding 4).

**Here.** `src/session.js` (`safeStorage`; the accessor came in `5d9c5d2`,
`durable` in `380a9e5`), `src/app.js` (`storage`, `save`, `kept`, `load`),
`index.html` (`#saveNote`), `test/session.test.js`, `test/page.test.js`
("the browser's storage is reached in one place", "a game that is not being
saved says so"), and the browser tests in `test/browser/saving.test.mjs`
(writes refused, storage blocked). Commit `380a9e5`.
Backgammon `src/session.js:21` `export function safeStorage(get = () => globalThis.localStorage) {`,
Backgammon `src/app.js:31` `const storage = safeStorage(() => localStorage);`,
Backgammon `src/app.js:1678` `function kept(written) {`.

**Evidence.**

- GoYomi `src/app.js:1337` `localStorage.setItem(STORE, JSON.stringify({ settings, sgf: game.toSGF({ black: '', white: '' })`
  inside a try whose catch is silent, GoYomi `src/app.js:1339` `} catch { /* storage unavailable */ }`.
  Reading is wrapped too (GoYomi `src/app.js:1344` `const d = JSON.parse(localStorage.getItem(STORE) || localStorage.getItem(OLD_STORE));`),
  so blocked storage does not stop the page, but nothing is kept and nothing
  is said. Same problem.
- Reversiology `src/app.js:1167` `localStorage.setItem(STORE, JSON.stringify({ settings: st, text: g.toText()`,
  and the puzzle progress beside it, in one try with a silent catch,
  Reversiology `src/app.js:1169` `} catch { /* storage unavailable */ }`.
  Same problem, with two keys (the game and the puzzles).

**Porting, step by step.**

1. Add `safeStorage(get)` (copy it from `src/session.js` with its comment;
   change the probe key to the app's prefix, `goYomi.probe` or
   `reversiology.probe`). Put it in a small pure module (here it lives in
   `session.js` with the score; a sibling can make `src/storage.js`).
2. In `app.js`: `const storage = safeStorage(() => localStorage);` once, and
   replace every other `localStorage` with `storage`. GoYomi keeps reading
   its old key (`OLD_STORE`) through the same accessor.
3. `save()`: catch a failed `storage.setItem` as `written = false` instead
   of swallowing it, then `kept(written)`. Reversiology: count the write as
   failed if either key failed.
4. Add `#saveNote` (a `<small hidden>`) beside the save and load buttons in
   `index.html` (GoYomi: `#btnExport` "Save SGF" and `#btnImport` "Load SGF";
   Reversiology: "Save game" and "Load game", the same ids), and `kept()` as
   here, with the sentence naming the app's button ("Use Save SGF to keep it."
   in GoYomi). Call `kept(true)` once at boot after the
   first `afterChange()`, so storage that keeps nothing is said from the start.
5. Expose `get storage() { return storage; }` and a `notSaved` flag on the
   hooks object for tests (item 7).

**How to prove it.** Port `test/session.test.js`'s storage tests (cannot be
had: memory, never throws; works: durable; reads but refuses writes: not
durable, still read; memory: never durable; durable follows the last write)
and the two `test/page.test.js` tests that pin one `localStorage` use and the
one sentence. With a browser suite, port `saving.test.mjs`'s "writes
refused" (replace `<hooks>.storage.setItem` with one that throws, play a
move, expect the line, put it back, play, expect it gone) and "storage
blocked" (a `localStorage` getter that throws, installed before any page
script).

### Item 5. Tests that depend on a wall-clock limit

**What it is.** Here the engine's default time limit (15 s) is for the page.
A test that asserts on what a read returned (which plays were read, how
deep, the numbers) now asks for `maxTime: Infinity`, and the fixture tests
run every read under `slowly()` (`test/helpers.js`: `Date.now` jumps a minute
at each look), so a read that forgets the option fails at once on any
machine. The time limit itself is tested with `maxTime: 0`. The seeded
tools read without a limit too.

**Why it matters.** On a busy machine a read with a limit returns a
shallower answer, and a fixture test reports a disagreement that is not
there (review finding 5: the full suite failed once on a 2-ply fixture for
this reason).

**Here.** `test/helpers.js` (`slowly`), `test/search.test.js`,
`test/cube.test.js`, `test/worker.test.js`, `tools/selfplay.js`,
`tools/levels.js`, `tools/explain-demo.js`. Commit `51c3d08`.

**Evidence.**

- Reversiology's engine has no limit unless asked,
  Reversiology `src/engine/engine.js:46` `*analyze(pos, { depth = 8, exact = 14, maxTime = Infinity, all = true, minDepth = 1, probcut = 0 } = {}) {`,
  and its tests that assert on reads pass none, for example
  Reversiology `test/engine.test.js:79` `const r = e.run(positionFromColors(b.color, b.toPlay), { exact: 20, all: true });`.
  The one test that sets a limit tests the limit,
  Reversiology `test/wasm.test.js:44` `const r = e.run(positionFromString(POS[0][0], POS[0][1]), { depth: 40, exact: 0, all: true, maxTime: 150 });`.
  Already handled. One small thing to know: that test also asserts
  Reversiology `test/wasm.test.js:46` `assert.ok(r.depth >= 2 && r.moves.length);`,
  which needs depth 2 finished within 150 ms; on a badly overloaded machine
  it could fail. Not seen failing; not run.
- GoYomi's searches in tests are bounded by a count, not a clock:
  GoYomi `test/mcts.test.js:8` `s.run(playouts);` and
  GoYomi `test/katago.test.js:75` `await s.run(visits);`
  (a search for `Date.now` and `performance.now` finds none in `src/mcts.js`
  or `src/katago/search.js`). The KataGo scheduler, which does use time, is
  tested with a clock the test owns,
  GoYomi `test/katago-worker.test.js:95` `const s = new Scheduler({ post: m => posted.push(m), yieldFn: () => Promise.resolve(), now: () => clock.t });`.
  Already handled. To know: the `KataWorker` watchdog tests use real timers
  with margins (for example GoYomi `test/engine-client.test.js:172` `for (let i = 0; i < 8; i++) { await wait(50);`
  against a 500 ms silence limit); they test timers, as this app's
  `maxTime: 0` tests do, and could only fail on a machine stalled for
  hundreds of milliseconds.

**Porting.** Nothing to port. If either app later adds a fixture or
agreement test with a time-limited read, give it `maxTime: Infinity` (or the
app's equivalent) and consider a `slowly()`-style clock in the test.

### Item 6. The browser test suite

**What it is.** Tests of the page in a real Chrome with no npm
dependencies: `npm run test:browser` builds the site into a new temporary
folder, serves it on a free port of 127.0.0.1 and runs every
`test/browser/*.test.mjs` with `node --test`, one file at a time, one Chrome
per file (headless, muted, a fresh profile). `npm test` (`test/*.test.js`)
never starts Chrome. 53 tests here, three to four and a half minutes. The
files:

- `cdp.mjs` (54 lines): a DevTools-protocol client over Node's own
  `WebSocket`, copied from the trailer rig (Trailer `trailer/cdp.mjs`).
- `chrome.mjs`: `findChrome` (`CHROME` from the environment, else the usual
  places), `launch({ headless = true })` returning `{ cdp, said, close, alive, kill }`,
  `waitFor(fn, what, { ms, context })` (every wait has a deadline whose error
  says what was waited for and carries the page's state), teardown on exit
  and signals, and `killTree`. Adapted from Trailer `trailer/browser.mjs`.
- `server.mjs`: a static server that cannot be crashed (400, 403, 500
  rather than throw; a missing `/favicon.ico` is 204).
- `run.mjs`: the runner (exit 0 passed, 1 failed, 3 no Chrome, 130 signal).
- `page.mjs`: the app-specific layer: `openBrowser()`, `open({ query, storage, expectErrors, viewport, blockStorage })`,
  real mouse and key events through `Input.dispatch*`, `settle()`, `until()`,
  `state()`, and `done()`, which fails a test on any console error, uncaught
  exception or failed resource load unless the test said it expects one.
- The test files: `driver`, `page`, `play`, `mind`, `cube`, `coach`,
  `saving`, `failure`, `keys`, `layout` (`CLAUDE.md` here, "Browser tests",
  says what each proves).

**Why it matters.** The node suites in all three apps test the pure modules
and the page's text, not the page: event wiring, workers, focus, storage and
timing were checked by hand or by one-off scripts. The browser suite is what
lets `app.js` be changed (or split, item 8) without fear. The external review
recommended it (`docs/code-review.md`, "Add browser integration coverage").

**Here.** `test/browser/`, `package.json` (`test:browser`, `test:all`).
Commits `f872d9d` (driver and runner) and `a4948c5` (page helpers) through
`076c9e6`.

**Evidence.**

- GoYomi has no browser tests in the repository (its `test/` holds only
  `*.test.js` for node; GoYomi `package.json:9` `"test": "node --test test/*.test.js",`).
  Its `local/` folder (git-ignored: GoYomi `.gitignore:5` `local/`) holds 61
  one-off `.mjs` scripts; 42 of them drive a browser with Playwright imported
  from an npx cache path
  (`file:///C:/Users/frank/AppData/Local/npm-cache/_npx/e41f203b7505f1fb/node_modules/playwright/index.mjs`),
  which will not exist on another machine. They were listed, not read or run.
  Same problem.
- Reversiology has no browser tests (`git ls-tree` of `upstream/main` lists
  only `test/*.test.js` and fixtures;
  Reversiology `package.json:9` `"test": "node --test test/*.test.js"`).
  Same problem.
- GoYomi's KataGo needs a visible, GPU-backed Chrome. The trailer rig that
  drives both apps says so: Trailer `trailer/browser.mjs:2` `// renderer, the probe and the sound capture. VISIBLE, not headless: headless`
  and Trailer `trailer/browser.mjs:3` `// Chrome falls back to software WebGL/WebGPU, which KataGo needs.`
  In headless Chrome KataGo would try WebGPU, WebGL, WASM and CPU and then
  be judged too slow below GoYomi `src/engine-client.js:140` `export const MIN_RATE = 25;`
  (GoYomi `src/app.js:156` `kata.state = info.ok && info.rate >= MIN_RATE ? 'ready' : 'failed';`),
  so the page would run on the built-in engine. What headless Chrome
  actually picks on this machine was not checked.

**Porting, step by step.**

1. Do item 7 first: the suite is built on `settle()`, a fast mode, seeded
   games and `state()`; without them every test sleeps or polls blindly.
2. Copy `cdp.mjs`, `chrome.mjs`, `server.mjs` and `run.mjs` unchanged except
   for names: the environment variables (`GAMMON_URL`,
   `GAMMON_NO_DEFAULT_CHROME`), the profile prefix (`gammon-chrome-`) and the
   build command in `run.mjs`. GoYomi's build copies `vendor/` and `nets/`
   (about 4 MB), which is fine for a temporary folder.
3. Copy `driver.test.mjs` and `fixtures/` (the driver's own tests) and get
   them green before anything else.
4. Write `page.mjs` for the app: `ALIVE` checks `window.dojo` or
   `window.reversi`; `state`, `settle`, the record walk and the clicks change
   with the hooks. Keep `done()` and the error capture as they are.
5. Add `test:browser` and `test:all` to `package.json`.
6. Reversiology: its WebAssembly core and weights run in headless Chrome as
   this app's do; start with play by clicks, a whole seeded game, take-back,
   saving and the keyboard, as here.
7. GoYomi: run the default suite headless with the coach and the AI on the
   built-in engine. Today that depends on the machine (KataGo is used if
   headless Chrome happens to run it fast enough), so add a way to keep
   KataGo off for a test run, for example an address flag read once at
   start-up that makes `startKata()` fail at once, and set the coach engine
   to built-in (`settings.coachEngine`, the Settings choice). KataGo's
   failure in play (the existing `failKata` hook) needs KataGo to have
   started, so it belongs with the visible-Chrome tests below. For tests of the KataGo paths, a separate file (or an environment flag)
   that calls `launch({ headless: false })` on a machine with a GPU, as the
   trailer rig does (Trailer `trailer/cmd.js` has the flags it uses, among
   them `--use-angle=gl`). Keep those out of the default run so the suite
   passes on a machine without a GPU.
8. Each wait has a deadline (20 s; 60 s for whole games) and no test sleeps
   for a fixed time; see `CLAUDE.md` here for the rules the suite follows.

**How to prove it.** The driver's own tests pass (Chrome found, launched,
closed with nothing left behind; deadlines; a page error fails a test). Then
break the page on purpose (remove a guard, add a 404) and see the matching
test fail, as was done here for every scenario (`docs/progress.md`,
"Mutations").

### Item 7. Automation hooks

**What it is.** Here everything the page does by itself after a pause goes
through one tracked timer, `later(fn, ms)` in `src/app.js`. `settle()`
resolves when nothing is pending (no timer, no AI search);
`settle({ coach: true })` also waits for the coach to have read everything.
`?fast` in the address (or `gammon.fast = true`) turns every pause into a
microtask, so a hidden tab's throttled timers do not slow tests.
`newGame({ seed })` fixes the dice and the AI's choices (one seeded
generator for the dice, another passed to the level's choosers). `state()` returns a plain object of what the page
shows; `legal()`, `setPosition()`, `step()` (run pending timers now) and
`storage` complete the set. Actions return true or false.

**Why it matters.** Without them a script cannot know when the page has
finished, so it sleeps for a guessed time (slow and flaky), and an AI that
chooses at random cannot be tested against a fixed outcome.

**Here.** `src/app.js` (the "timers" section and `window.gammon`); the
hooks are listed in `CLAUDE.md` here ("`window.gammon` hooks"). The tracked
timer, `settle()`, `?fast`, `state()` and seeded games date from `0912dc3`;
`setPosition` from `bdccbcc`; `storage` from `380a9e5`; `legal()` from
`a4948c5`. Backgammon `src/app.js:179` `function later(fn, ms) {`,
Backgammon `src/app.js:205` `function settle({ coach: withCoach = false } = {}) {`,
Backgammon `src/app.js:75` `let fast = new URLSearchParams(location.search).has('fast');`.

**Evidence.**

- GoYomi: the hooks object, GoYomi `src/app.js:1608` `window.dojo = {`,
  has `game`, `settings`, `aiThinking`, `play`, `pass`, `takeBack`,
  `newGame`, `failKata` and others, but no `settle()`, no fast mode and no
  seed. The AI's pause is an untracked timer,
  GoYomi `src/app.js:424` `if (wait > 0) await sleep(wait);`.
  A search for `URLSearchParams` and `location.search` in `src/` finds none.
  Randomness is passed in to the choosers (GoYomi `src/coach.js:136` `export function chooseKataMove(results, kata, rand = Math.random) {`),
  but the reads themselves vary from run to run: the built-in worker seeds
  itself at random (GoYomi `src/engine-worker.js:8` `seed((Math.random() * 0xffffffff) >>> 0);`)
  and KataGo's evaluator picks a random symmetry
  (GoYomi `src/katago/evaluator.js:23` `constructor(net, { maxBatch = 8, cacheSize = 50000, symmetry = -1, rand = Math.random } = {}) {`).
  Same problem.
- Reversiology: GoYomi's set minus the KataGo hooks, plus `coachBusy`,
  Reversiology `src/app.js:1408` `window.reversi = {`. The AI's pause is
  untracked, Reversiology `src/app.js:307` `if (wait > 0) await sleep(wait);`,
  and so is the forced pass, Reversiology `src/app.js:158` `setTimeout(() => {` (350 ms).
  No fast mode (no `URLSearchParams` in `src/`). The level's choice takes a
  random source (Reversiology `src/levels.js:53` `export function pickLevelMove(results, level, board, rand = Math.random) {`)
  that the page never passes, Reversiology `src/app.js:303` `move = best ? results.moves[0].move : pickLevelMove(results, lv, node.board);`.
  Same problem.

**Porting, step by step.**

1. Add the timer section from this app's `src/app.js` (`pending`,
   `later`, `drop`, `runTimers`, `idleCheck`, `settle`) and a `fast` flag read
   from `?fast`. `busy()` here is `pending.size > 0 || !!aiNode`; add
   whatever else the sibling waits on (GoYomi: KataGo loading,
   `kata.state === 'loading'`).
2. Route every pause the page makes by itself through `later()`: the AI's
   450 ms pause (replace `await sleep(wait)` with a `later` and a promise),
   Reversiology's forced pass, the coach's 30 ms render batching, the flash
   timeout only if a test needs to wait on it. A `later` timer is cancelled
   with `drop(t)` where the current code checks a token.
3. Call `idleCheck()` where the page settles (end of `afterChange()`, after
   the AI's move, when a coach job ends) so waiting callers are let go.
4. `settle({ coach: true })` needs a coach `busy` that is true while
   anything is being read or waiting to be (GoYomi: its `coachQueue` not
   empty or any job running).
5. Seeds. Reversiology: keep an `aiRand` (`Math.random` by default, a seeded
   generator after `newGame({ seed })`) and pass it to `pickLevelMove` and
   `beginnerMove`; its engine is deterministic, so a seed fixes the game.
   GoYomi: pass the seed's generator to `chooseMove` / `chooseKataMove`, and
   send a seed to the built-in worker (its `seed()` export); KataGo's random
   symmetry and its batch timing still vary, so with KataGo a seed fixes the
   draw, not the read. Tests should assert on properties (a legal move was
   played, the record is consistent), not on exact moves, unless the built-in
   engine with a seed is used.
6. Add `state()` (what the page shows: whose turn, `aiThinking`,
   `coachBusy`, the preview, `over`, `notSaved`, …), `storage` (item 4), and
   a `step()` that runs pending timers.

**How to prove it.** A node test cannot load the page; prove it in the
browser suite (item 6): with `?fast`, a whole seeded game played by clicks
reaches its end with `settle()` between turns and no sleeps; the same seed
gives the same record twice (Reversiology; GoYomi on the built-in engine).

### Item 8. Page logic outside `app.js`, tested in node

**What it is.** Here, the parts of the page that need no DOM live in their
own modules with node tests: `src/coach-queue.js` (which positions the coach
reads, in what order, and what a finished read gives; `CoachQueue`, tested in
`test/coachqueue.test.js`), `src/turn.js` (the turn in progress, one click at
a time; `test/flow.test.js`), `src/cube-flow.js` (the cube without DOM;
`test/cubeflow.test.js`), and `src/session.js` (storage and score;
`test/session.test.js`). The coach queue drops late results twice over: a
`token` changed by `stop()`, and `inGame(node)`, which checks the node is
still in the game on the page,
Backgammon `src/coach-queue.js:96` `const mine = () => token === this.token && this.jobs[i] === node;`
and Backgammon `src/coach-queue.js:118` `if (!this.inGame(node)) { if (!res) this.failed.add(node); return; }`.

**The split of `app.js`, done here** (2026-10-03, branch `tests-and-split`,
Tasks 9 to 16 of `docs/superpowers/plans/2026-10-02-browser-tests-and-app-split.md`).
One area at a time moved into `src/page/<name>.js`, each its own commit;
none was reverted or skipped. `src/app.js` went from 2,053 lines to 1,265
(1,282 with the header comment written afterwards, which lists what stays).

| Module (in the order made) | Lines | What moved | Node test (tests) |
|---|---|---|---|
| `page/timers.js` | 59 | the tracked timers, `settle`, `idleCheck` | `test/timers.test.js` (10) |
| `page/persist.js` | 158 | storage, save and load, settings read back, the not-saved line, Save / Load game | `test/persist.test.js` (24) |
| `page/ai-turn.js` | 147 | the AI's turn and its cancel token | none (nothing pure); browser suite |
| `page/dice-roll.js` | 64 | the dice in the air | `test/diceroll.test.js` (5) |
| `page/coach-card.js` | 296 | the coach's card and its words | `test/coachcard.test.js` (9) |
| `page/coach-actions.js` | 203 | Hint, Their idea, Try it instead and its preview, Find better moves yourself | `test/coachactions.test.js` (7) |
| `page/review.js` | 154 | game over, the ladder, the score panel | `test/review.test.js` (7) |
| `page/cube-ui.js` | 179 | Double, Take / Pass, the take-or-pass dialog, the cube's hint and Try | none (the rules are `cube-flow.js`'s); browser suite |
| `page/keys.js` | 184 | the key handler (then made a pure table, `keyAction` / `keyKept`), the cursor readout, the prompts | `test/keys.test.js` (7) |

The coach's step was planned as one module and made as two (card, then
actions), as the plan allowed. The spec aimed at `app.js` under about 500
lines; it is about 1,280. What stays is what the plan left there: the game
flow (`newGame`, `afterChange`, `proceed`, `roll`, `commitPlay`, `onPoint`,
`takeBack`, …), the board's rendering and the status line, the controls'
set-up, `window.gammon`, and about 120 lines of wiring (the hooks each
module is made with, and the lines that take its functions out). Moving the game flow or the board's rendering would be
the next steps if the size matters.

**The pattern.** Each module exports a factory, `make<Name>(hooks)`, and
keeps no state at module level. `app.js` calls it once, in the section the
code came from, and keeps the result on one `page` object (`page.timers`,
`page.ai`, …), then takes out the functions it calls by name
(`const { cancelAI, aiMove } = page.ai;`), so no call site changed. Rulings
made on the way, worth keeping in a sibling:

- A factory gets the narrowest hooks object it needs, built in `app.js`, not
  the whole `page`: a node test then passes a small fake.
- The `app.js` variables a module reads or writes come as getters and setters
  in an object of its own, `vars` (`vars: { get game() { return game; }, set live(on) { live = on; } }`).
- A function made further down `app.js` (another module's) is passed as an
  arrow, `save: () => save()`: passing the name reads a `const` in its
  temporal dead zone.
- A module's own state is shown through getters (`page.ai.node`), and `page`
  has getters of the old names over them (`page.aiNode`), so the rest of
  `app.js` changed only from `aiNode` to `page.aiNode`.
- A module never imports another page module. `sound.js` is passed in as a
  hook (`playSound`), because importing it makes an `AudioContext`, which
  node has not.
- The build's inliner needed no change for the sub-folder (module ids come
  from the path, `__page_timers`, as `src/engine/` already did); this was
  checked with a one-function module first. The page id test (item 12) was
  extended to read `src/page/*.js`.

**How each step was proven.** (1) The moved lines were compared with the old
section by a script (unindented, `vars.` taken off, the few rewritten access
paths read back): 0 lines differ in every step, and each step's reviewer
repeated the comparison. (2) Node tests written first for what can run
without a page, and mutations of the module each caught by one. (3) The
browser suite (item 6): the step's own test files against the build and with
`--dev` (the modules as real ES imports), then the whole suite, clean after
every step (53 tests, 55 from the fourth step); in two early steps a run on a
busy machine first failed tests that were then hardened against load (none
was a fault in the page), and from the fourth step on the first run was
clean every time. (4) `npm test` and the build. The key
handler's rewrite as a table was also run side by side with the old chain in
node over 51,850 combinations of key, focus, modifiers and page state (the
review: 564,928): no difference for any key a browser sends.

**What it cost.** About 650 lines more in all (1,265 + 1,444 in the modules,
against 2,053): each module's header (what it owns and what it needs, 20 to
40 lines; `keys.js` more) and the hooks objects. A review per step (eight)
and one fix round (Task 13's, tests only). The browser suite had to be hardened
against machine load first (a separate task), since every step ran it.

**For a sibling.** Do it after its browser suite exists (item 6) and in the
same order (timers first; the keys last, since they touch everything); copy
the factory / `vars` / arrow pattern from any one module here (`src/page/dice-roll.js`
is the smallest), and expect `app.js` to stay large unless the game flow and
the board's rendering move too.

**Why it matters.** Logic in the page controller can only be checked in a
browser or by hand; the same logic in a module is tested in milliseconds and
can be changed with confidence.

**Here.** `src/coach-queue.js` and `test/coachqueue.test.js` (commit
`7a5a831`), `src/turn.js` and `test/flow.test.js` (`0912dc3`),
`src/cube-flow.js` (`bdccbcc`). The split: spec
`docs/superpowers/specs/2026-10-02-browser-tests-and-app-split-design.md`
(Part 2), plan `e63ef67`; the steps are commits `63af67a` (timers and the
`page` object) to `b3991b4` (the key table), one per module, listed in
`docs/progress.md` (Tasks 9 to 16).

**Evidence.**

- GoYomi keeps its coach scheduling in `src/app.js` (1,630 lines):
  GoYomi `src/app.js:496` `function coachQueue(max) {`,
  GoYomi `src/app.js:516` `function scheduleCoach() {`,
  GoYomi `src/app.js:545` `function startCoachJob(i, w) {`,
  GoYomi `src/app.js:580` `function tryGrade(node) {`.
  Late results are guarded by the job check when a search ends,
  GoYomi `src/app.js:568` `if (coachJobs[i] === job) coachJobs[i] = null;`,
  and by the engine dropping messages of a cancelled search,
  GoYomi `src/engine-client.js:42` `if (!job || msg.id !== job.id) return;`;
  there is no token and no in-tree check, and none of it has a node test
  (no test imports `app.js` except the build test, which builds it). No case
  of a late result landing was found by reading. Same problem (untested
  logic in the controller), not a known fault.
- Reversiology the same, in `src/app.js` (1,422 lines):
  Reversiology `src/app.js:321` `function coachQueue(max) {`,
  Reversiology `src/app.js:345` `function scheduleCoach() {`,
  Reversiology `src/app.js:359` `function startCoachJob(i, node) {`,
  guarded by Reversiology `src/app.js:366` `if (coachJobs[i] !== node || !res) return;`
  and Reversiology `src/app.js:373` `if (coachJobs[i] === node) coachJobs[i] = null;`,
  and by the engine's id check, Reversiology `src/engine-client.js:61` `if (!job || msg.id !== job.id) return;`.
  Same problem, not a known fault.
- `src/turn.js` and `src/cube-flow.js` do not apply: a move in Go or Reversi
  is one click, and neither app has a cube.

**Porting, step by step (the coach queue; the split of the rest follows the
pattern above, once the sibling has its browser suite).**

1. Move `coachQueue`, `scheduleCoach`, `startCoachJob`, `stopCoach` and the
   grading trigger into `src/coach-queue.js` as a class taking the engines
   and callbacks (`game()`, `options()`, `onRead(node)`, `onGrade(node)`,
   `onSettle()`), as `CoachQueue` here does. GoYomi's work items are richer
   (`{ kind: 'root' | 'after' | 'threat' | 'baseline' }`, `workKey`,
   `readRecipe` in `coach.js`), and it switches engines (built-in or
   KataGo): pass the engine set in and let `stop()` plus a new set handle the
   switch.
2. Add the `token` (changed by `stop()`) and `inGame(node)` guards on both
   the progress callback and the final result.
3. Move without behaviour changes first; commit; then add the guards in a
   commit of their own with the tests that need them.

**How to prove it.** Port the shape of `test/coachqueue.test.js`: fake
engines whose `search` returns a promise the test resolves by hand; a new
game while a read is in flight (the late result is dropped); a node taken
off the game (dropped); a failed read (not asked again); the queue's order.
The browser suite (item 6) holds the page around it.

### Item 9. Grade a move only from a read that has it at full depth

**What it is.** Here the engine's move filters read only the likeliest plays
of a roll to the full depth; a play outside that shortlist kept a 0-ply
number and was graded against a 2-ply best, which mislabelled about one play
in sixteen, some by two grades. Fixed by reading the played play as deep as
the best (`Engine.analyze(job, { keys })`), reading the roll again when the
play was made after the first read, and refusing to grade across depths
(`needsKey`, `grade.shallow`). Commit `2e334f9`; `docs/morning-notes.md`,
"Final review".

**Why it matters.** A grade compared across depths can call the best play a
Blunder.

**Evidence.**

- GoYomi grades from a full read of the position after the played move, not
  from the parent's shortlist: the work item for every graded move is that
  position (GoYomi `src/app.js:463` `else out.push(node.parent ? { kind: 'after', base: node.parent, move: node.move } : { kind: 'root', node });`),
  the grade uses it (GoYomi `src/coach.js:268` `const wrAfter = 1 - after.winrate;`),
  the parent's entry for the move counts only when it was read enough
  (GoYomi `src/coach.js:272` `const seen = entry && entry.visits >= 30 ? entry : null;`),
  and a move graded worse than good is checked side by side against an
  equally deep read after the coach's move
  (GoYomi `src/coach.js:315` `export function reviewNeeded(g, before) {`).
  Already handled. To know: when it does count, the parent's entry is
  blended in the played move's favour, never against it: lines 272 to 274
  take the better of the read after the move and the parent's entry (capped
  at 0.1 in win rate and 3 points above the read after), so a parent's
  shallow entry (30 visits or more) can only make the move look better, up to
  those caps; this app has no such blend (a shallow read is refused, not
  mixed in). Also to know: coach reads have a time limit on slow devices
  (GoYomi `src/app.js:553` `maxTime: playouts / 2.5,`), so the read after
  the played move and the check read can end at different visit counts, and
  the grade does not record that (this app's equivalent is `grade.shallow`).
  Whether that matters in practice was not measured; GoYomi's
  `tools/coach-audit.js` is the tool to measure it with.
- Reversiology's coach reads with `all: true`,
  Reversiology `src/app.js:111` `const coachOpts = () => ({ ...COACH_DEPTHS[settings.coachDepth] || COACH_DEPTHS.normal, all: true, minDepth: 4 });`,
  which searches every root move with a full window at each depth
  (Reversiology `src/engine/engine.js:105` `if (all || i === 0) {`), and a
  depth's scores are taken only when every move finished it
  (Reversiology `src/engine/engine.js:132` `if (!complete) break;`). A bound
  is never graded (Reversiology `src/coach.js:65` `if (!entry || entry.bound) return null;`).
  Already handled.

**Porting.** Nothing to port.

### Item 10. Reasons gated on the grade the player is shown

**What it is.** Here `holds(facts, shown)` in `src/explain.js` takes the
grade as the player's level shows it (`levelGrade` from `wording.js`): a
beginner told "Good move" for an inaccuracy is given no fault reasons.
Commit `b9fa4ef` (and `46ad6d9` on the page).

**Evidence.** Both siblings already gate their reasons on the shown grade;
this app's `holds` came to the same rule in `b9fa4ef`. GoYomi `src/wording.js:167` `const flagged = !!(ctx.shown && ctx.shown.flagged);`
with the page passing the shown grade, GoYomi `src/app.js:605` `const level = coachLevel(), facts = factsFor(node), shown = levelGrade(node.grade, level, facts);`;
Reversiology `src/wording.js:92` `const flagged = !!(ctx.shown && ctx.shown.flagged);`
and Reversiology `src/app.js:420` `shown = levelGrade(node.grade, level, facts);`.
Already handled in both.

**Porting.** Nothing to port.

### Item 11. Shared test helpers; no test file imports another

**What it is.** Here what tests share lives in `test/helpers.js` (created in
`81dbcc9`; the rule written into `CLAUDE.md` in `e377719`): a test file that
imports another runs that file's tests a second time under `node --test`.

**Evidence.** In neither sibling does a test file import another: a search
of their `test/*.js` for imports other than `../src/` and `../tools/` (and
for `.test.js'` and `helpers`) finds none. Does not apply.

**Porting.** Nothing now. If shared setup grows, start a `test/helpers.js`
rather than importing from a test file.

### Item 12. A page test: every id the code looks up exists

**What it is.** `test/page.test.js` here reads `index.html` and `src/app.js`
as text and checks that every literal id `app.js` looks up
(`$('#id')`, `querySelector('#id')`, `getElementById('id')`) is in the page,
and that no id is used twice. Commit `e19c1c4`. It runs in node in
milliseconds and catches a renamed or deleted element before the page throws
on a `null`. (Task 9 of this app's split extends it to `src/page/*.js`.)

**Evidence.** Neither sibling has such a test (no `page.test.js`; GoYomi's
`test/` and Reversiology's `test/` were listed). A script run for this
document over their text (the same pattern as the test; it reads the two
files and nothing else) found every id present today: GoYomi 42 ids looked
up, none missing, none duplicated; Reversiology 40, none missing, none
duplicated. Same problem in the sense of a missing guard; no fault today.

**Porting.** Copy the two tests ("every id the code looks up is in the
page", "no id is used twice") into a new `test/page.test.js`. Keep the
`ids.size > 30` sanity check so a pattern that stops matching fails loudly.
Size: small.

**How to prove it.** Rename an id in `index.html`; the test fails naming it.

### Item 13. A soak test through the game record

**What it is.** `tools/selfplay.js` here plays seeded whole games with the
engine through the game record (`Game`), with the cube, branches,
take-backs and replays, checks every node (checker counts, legal plays, the
cube, the result) and saves and reads back each game as text.
`test/soak.test.js` runs ten such games in the node suite and also checks
that the soak's checks notice a broken record. Commit `7cc5e85`.

**Why it matters.** It finds faults in the record (a variation lost on save,
a result scored twice, an illegal state after a take-back) that unit tests
of single moves miss.

**Evidence.**

- GoYomi `tools/selfplay.js:1` `// Equal-time self-play between two MCTS parameter sets.`
  plays through `Game` but is a tuning tool: no checks per node, no save and
  read back, reads by time unless given `--playouts`, and no test runs it. Its
  `test/game.test.js` round-trips fixed SGF records only. Same problem.
- Reversiology plays random games through the record and reads them back,
  Reversiology `test/game.test.js:86` `test('random games play to the end with passes', () => {`
  and Reversiology `test/game.test.js:95` `const back = Game.fromText(g.transcript());`,
  but without branches, take-backs or a check of each node, and comparing
  only the final board. Same problem, partly covered.

**Porting, step by step.**

1. Write `tools/selfplay.js` exporting `soak(engine, { games, seed })`,
   `playGame` and `checkNode(game, node)`, with a command line for longer
   runs. Use the engine in-process as the app's tools already do (GoYomi:
   `Search` from `src/mcts.js` with a fixed playout count, not KataGo;
   Reversiology: `Engine` from `src/engine/engine.js` with `tools/weights-io.js`).
2. In each game, now and then take a move back and play another (a
   variation), step back and replay, resign or pass where the rules allow.
3. `checkNode`: the board is legal (stone or disc counts, no captured stone
   left, the side to move), the node's move was legal in its parent, the
   result of an ended game is what the count gives.
4. Save each game (`toSGF` / `toText`), read it back, and compare the whole
   tree, not just the final position.

**How to prove it.** `test/soak.test.js`: ten seeded games pass with no
failures and went through what they are there to test (variations, passes,
take-backs counted above zero); and a record broken by hand makes
`checkNode` throw.

### Item 14. Third-party notices in the build output

**What it is.** Here `THIRD_PARTY_NOTICES.txt` (what came from GNU
Backgammon: the weights and the ported code) is copied into the site and the
ZIP beside `LICENSE`, linked from the page footer, and the build test checks
it is there. Commit `54d97cb`.

**Evidence.**

- GoYomi already ships its notices file:
  GoYomi `tools/build.js:183` `for (const f of ['social.png', 'icon.png', 'icon-32.png', 'icon-180.png', 'LICENSE', 'THIRD_PARTY_NOTICES.txt'])`,
  checked by GoYomi `test/build.test.js:42` `for (const f of ['social.png', 'icon.png', 'icon-32.png', 'icon-180.png', 'LICENSE', 'THIRD_PARTY_NOTICES.txt', 'nets/LICENSE.txt', 'vendor/tfjs-backend-wasm.wasm'])`.
  Already handled. Its footer credits KataGo but does not link the notices
  file (GoYomi `index.html:182` `The AI and coach use a <a href="https://github.com/lightvector/KataGo" target="_blank" rel="noopener">KataGo</a> network.`);
  linking it is the owner's choice.
- Reversiology has no notices file, and its build copies only `LICENSE`,
  Reversiology `tools/build.js:173` `for (const f of ['social.jpg', 'icon-32.png', 'icon-192.png', 'apple-touch-icon.png', 'LICENSE']) files.set(f, fs.readFileSync(path.join(root, f)));`.
  It ships material from others: the evaluation is converted from Edax's
  weights (Reversiology `tools/convert-edax.js:1` `// Converts Edax's evaluation weights (eval.dat, GPL-3.0, from`)
  and the opening names from Egaroucid's list
  (Reversiology `src/openings.js:3` `// Egaroucid's opening list (GPL-3.0), whose English names come from the`);
  the footer credits both (Reversiology `index.html:177` `The evaluation comes from <a href="https://github.com/abulmo/edax-reversi"`).
  Same gap as this app had. Whether a notices file is wanted is the owner's
  decision; this is an observation about the artifact, not a legal opinion.

**Porting (Reversiology), step by step.**

1. With the owner's agreement, write `THIRD_PARTY_NOTICES.txt` naming Edax
   (the weights, GPL-3.0, its copyright line and address) and Egaroucid (the
   opening list and names, GPL-3.0), in the shape of GoYomi's file.
2. Add it to the list in `tools/build.js` beside `LICENSE` (the ZIP takes
   every file in `files`), and link it from the footer if wanted.

**How to prove it.** Extend `test/build.test.js`'s "everything the page needs
is there" list with `THIRD_PARTY_NOTICES.txt`, and check the ZIP's entries
as this app's "the ZIP holds the whole site, the licence and the notices
included" does.

## 4. The other direction

What the siblings have that this app lacks and might want. A list for the
owner; no work is proposed here.

- **Puzzles** (Reversiology `src/puzzle.js`, `src/puzzles.js`,
  `tools/gen-puzzles.js`): positions from real games with one clearly best
  move, by difficulty, with progress kept. Backgammon equivalent: "find the
  best play for this roll" or "double, take or pass" positions from the
  fixtures or the soak games.
- **Named openings** (Reversiology `src/openings.js`, from Egaroucid's
  list): the coach names the opening being played. Backgammon has standard
  replies to the opening rolls that could be named the same way.
- **Handicap games** (both: stones in GoYomi, corners in Reversiology, with
  mistake dots on the score line). Backgammon has no direct equivalent;
  a starting score in a match or a fixed lead in pips would be the nearest.
- **GoYomi's coach audit** (`tools/coach-audit.js`): plays test games,
  reads every position with a much deeper "oracle", and scores how often each
  coach configuration grades wrongly. This app measured grading once by hand
  in the final review; a tool like this would make that repeatable.
- **An outside yardstick for strength** (GoYomi `tools/gnugo-match.js`,
  Reversiology `tools/edax-match.js`): matches against another engine. This
  app compares single positions with GNU Backgammon (fixtures) but has never
  played whole games against it.
- **A watchdog for a worker that goes silent** (GoYomi `KataWorker`,
  `stallMs`): a search that gets no message for 30 s fails and the page falls
  back. This app recovers from a worker's error event and from a stalled
  download, but a worker that hangs without an error would leave its search
  waiting.
- **Reading ahead while the player thinks** (GoYomi `preWork` in
  `src/app.js`): the positions after the coach's top moves are read before
  the player moves, so a grade is ready at once. Here the roll's read already
  covers the plays; the nearest use would be the read before the next roll.
- **A share card** (both: `social.png` / `social.jpg` and the `og:image`
  tags). This app deliberately has none until it is published.

## 5. What was not checked

- Nothing in GoYomi or Reversiology was run: not their tests, builds,
  servers, tools or pages. Every "same problem" is from reading the code.
  The hang after a worker error (item 3) and after a stalled download
  (item 2) follow the same code paths the external review reproduced in this
  app with a mocked worker and fetch; they were not reproduced in the
  siblings.
- What headless Chrome does with GoYomi's KataGo on this machine (which
  backend it picks, whether it passes `MIN_RATE`).
- Whether GoYomi's coach reads cut short by `maxTime` (item 9) give wrong
  grades in practice.
- Whether Reversiology's `test/wasm.test.js` time-limit test or GoYomi's
  watchdog tests can fail under load (item 5); neither was run.
- GoYomi's `local/` folder: listed, and only the import lines of its `.mjs`
  files were read, to count the Playwright scripts; their contents were not
  read. `node_modules`, `vendor`, `dist` and `nets` were not read.
- Reversiology: only `upstream/main` at `50e294c` was read. The `trailer`
  branch and any newer commits on GitHub, or in the owner's own clone, were
  not looked at.
- Whether a notices file is legally required for Reversiology (item 14).
- This app's split of `src/app.js` (item 8) was done after the rest of this
  document was written; item 8's account of it was added then, from this
  repository alone (nothing in the siblings was read again for it).
- The sizes in the summary are estimates from reading, not measured.
