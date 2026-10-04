// The page's handle to an engine worker (src/engine-client.js), with a network
// and a Worker of the test's own: what it does when the engine's data stalls,
// and when a worker breaks.
import { test } from 'node:test';
import assert from 'node:assert/strict';

const tick = () => new Promise(r => setImmediate(r));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const never = () => new Promise(() => {});

// A Worker that keeps what it was sent. answer(): it reports the search it was last given as done.
const workers = [];
class FakeWorker {
  constructor() { this.sent = []; this.terminated = false; this.onmessage = null; this.onerror = null; workers.push(this); }
  postMessage(msg) { this.sent.push(msg); }
  terminate() { this.terminated = true; }
  get searches() { return this.sent.filter(m => m.type === 'search'); }
  get data() { return this.sent.find(m => m.type === 'data'); }
  answer(results = { kind: 'plays', plays: [] }) { this.onmessage({ data: { type: 'done', id: this.searches.at(-1).id, results } }); }
  fail(message = 'broke') { this.onerror({ message }); }
}

// The client module, fresh (its downloaded data is kept for the life of the
// module), with `fetch` and `Worker` replaced. A stamp in the address makes
// node load it again.
let loads = 0;
async function client(fetchImpl) {
  workers.length = 0;
  globalThis.Worker = FakeWorker;
  globalThis.fetch = fetchImpl;
  const m = await import(`../src/engine-client.js?load=${++loads}`);
  const errors = [];
  m.Engine.onError = (name, msg) => errors.push(`${name}: ${msg}`);
  return { ...m, errors };
}
const realFetch = globalThis.fetch;
const quiet = async run => { const e = console.error; console.error = () => {}; try { return await run(); } finally { console.error = e; } };
test.afterEach(() => { delete globalThis.Worker; globalThis.fetch = realFetch; });

const bytes = n => ({ ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(n) });
const JOB = { pts1: new Array(25).fill(0), pts2: new Array(25).fill(0), turn: 1, cube: { value: 1, owner: 0 }, dice: [3, 1] };

test('client: the data goes to the worker as it arrives, and the deadline then changes nothing', async () => {
  const asked = [];
  const { Engine, DOWNLOAD_MS } = await client((url, opts) => { asked.push({ url: String(url), opts }); return Promise.resolve(bytes(String(url).includes('nets') ? 8 : 16)); });
  assert.equal(DOWNLOAD_MS, 30000, 'half a minute for the page');
  assert.equal(Engine.downloadMs, DOWNLOAD_MS);
  Engine.downloadMs = 20;
  new Engine('a');
  await tick(); await tick();
  const [w] = workers;
  assert.equal(asked.length, 2);
  assert.match(asked[0].url, /weights\/nets\.bin\.gz$/);
  assert.match(asked[1].url, /weights\/bearoff\.bin\.gz$/);
  assert.ok(asked.every(a => a.opts && a.opts.signal instanceof AbortSignal), 'both requests can be given up');
  assert.equal(w.sent.length, 1);
  assert.equal(w.data.error, undefined);
  assert.equal(w.data.nets.byteLength, 8);
  assert.equal(w.data.bearoff.byteLength, 16);
  await sleep(60);
  assert.equal(w.sent.length, 1, 'nothing more after the deadline');
  assert.ok(asked.every(a => !a.opts.signal.aborted), 'a finished download is not aborted');
  // A second engine gets its own copy of the same download.
  new Engine('b');
  await tick(); await tick();
  assert.equal(asked.length, 2, 'downloaded once');
  assert.equal(workers[1].data.nets.byteLength, 8);
});

test('client: a download that never answers is given up at the deadline, and the workers are told to play without the data', async () => {
  const signals = [];
  const { Engine } = await client((url, opts) => { signals.push(opts.signal); return never(); });
  Engine.downloadMs = 30;
  const a = new Engine('a'), b = new Engine('b');
  const waiting = a.search(JOB, { plies: 0 });
  await sleep(10);
  assert.ok(workers.every(w => !w.data), 'still waiting before the deadline');
  await sleep(80);
  for (const w of workers) {
    assert.ok(w.data, 'the data message came');
    assert.match(w.data.error, /too long/);
    assert.equal(w.data.nets, undefined);
    assert.equal(w.data.bearoff, undefined);
  }
  assert.ok(signals.length === 2 && signals.every(s => s.aborted), 'the requests are aborted');
  // The search was posted and can be answered: the worker falls back (test/worker.test.js: a data message with an error).
  assert.equal(workers[0].searches.length, 1);
  workers[0].answer({ kind: 'plays', plays: [], fallback: true });
  assert.equal((await waiting).fallback, true);
  assert.equal(b.busy, false);
});

test('client: headers that arrive with a body that never does are given up the same way', async () => {
  const { Engine } = await client(url => Promise.resolve(String(url).includes('nets') ? { ok: true, status: 200, arrayBuffer: never } : bytes(16)));
  Engine.downloadMs = 30;
  new Engine('a');
  await sleep(10);
  assert.equal(workers[0].data, undefined);
  await sleep(80);
  assert.match(workers[0].data.error, /too long/);
  assert.equal(workers[0].data.bearoff, undefined, 'half the data is no data');
});

test('client: a download that fails says why, as before', async () => {
  const { Engine } = await client(() => Promise.resolve({ ok: false, status: 404 }));
  new Engine('a');
  await tick(); await tick();
  assert.match(workers[0].data.error, /couldn't load the evaluation \(404\)/);
});

// ------------------------------------------------------------------ a worker that breaks

const ready = async fetchImpl => { const c = await client(fetchImpl || (url => Promise.resolve(bytes(8)))); return c; };

test('client: a worker that broke before any search is replaced by the next search, which is answered', async () => {
  await quiet(async () => {
    const { Engine, errors } = await ready();
    const e = new Engine('opponent');
    await tick(); await tick();
    const [first] = workers;
    first.fail('failed to load');
    assert.deepEqual(errors, ['opponent: failed to load']);
    assert.equal(e.busy, false);
    assert.equal(first.terminated, true, 'the broken worker is put away');
    const p = e.search(JOB, { plies: 0 });
    assert.equal(workers.length, 2, 'a new worker');
    const second = workers[1];
    assert.equal(first.searches.length, 0, 'nothing is posted to the broken one');
    await tick(); await tick();
    assert.ok(second.data && second.data.nets.byteLength === 8, 'the engine data is sent again');
    assert.equal(second.searches.length, 1);
    second.answer({ kind: 'plays', plays: [{ text: '8/5 6/5' }] });
    assert.equal((await p).plays[0].text, '8/5 6/5');
    assert.equal(e.busy, false);
    assert.deepEqual(errors, ['opponent: failed to load'], 'no second report');
    // and it goes on with that worker
    const q = e.search(JOB, { plies: 0 });
    assert.equal(workers.length, 2);
    second.answer();
    assert.ok(await q);
  });
});

test('client: a worker that breaks during a search answers it with null; the next search is answered', async () => {
  await quiet(async () => {
    const { Engine, errors } = await ready();
    const e = new Engine('opponent');
    const p = e.search(JOB, { plies: 2 });
    assert.equal(e.busy, true);
    workers[0].fail('out of memory');
    assert.equal(await p, null);
    assert.equal(e.busy, false);
    assert.deepEqual(errors, ['opponent: out of memory']);
    const q = e.search(JOB, { plies: 2 });
    assert.equal(workers.length, 2);
    // what the broken worker still says is nobody's
    workers[0].onmessage && workers[0].onmessage({ data: { type: 'done', id: workers[1].searches[0].id, results: { kind: 'plays', plays: [{ text: 'stale' }] } } });
    assert.equal(e.busy, true);
    workers[1].answer({ kind: 'plays', plays: [{ text: 'new' }] });
    assert.equal((await q).plays[0].text, 'new');
    assert.equal(errors.length, 1);
  });
});

test('client: two failures in a row give null and one report each, and nothing is left waiting', async () => {
  await quiet(async () => {
    const { Engine, errors } = await ready();
    const e = new Engine('opponent');
    const p = e.search(JOB, { plies: 2 });
    workers[0].fail('first');
    assert.equal(await p, null);
    const q = e.search(JOB, { plies: 2 });
    workers[1].fail('second');
    assert.equal(await q, null);
    assert.deepEqual(errors, ['opponent: first', 'opponent: second']);
    assert.equal(e.busy, false);
    assert.equal(workers.length, 2, 'one new worker for the one search: no loop of rebuilding');
    // a late second error from a worker already given up is not reported again
    workers[0].fail('again');
    workers[1].fail('again');
    assert.equal(errors.length, 2);
    // cancelling with a broken worker posts nothing and does not throw
    e.cancel();
    assert.equal(workers[1].sent.filter(m => m.type === 'stop').length, 0);
    // the search after that tries once more
    const r = e.search(JOB, { plies: 0 });
    assert.equal(workers.length, 3);
    workers[2].answer();
    assert.ok(await r);
  });
});

test('client: the engines of a pool recover the same way, each by itself', async () => {
  await quiet(async () => {
    const { EnginePool, errors } = await ready();
    const pool = new EnginePool('coach', 2);
    assert.equal(workers.length, 2);
    const p = pool.engines[1].search(JOB, { plies: 0 });
    workers[1].fail('broke');
    assert.equal(await p, null);
    assert.deepEqual(errors, ['coach1: broke']);
    assert.equal(pool.busy, false);
    const q = pool.engines[1].search(JOB, { plies: 0 });
    assert.equal(workers.length, 3);
    workers[2].answer({ kind: 'preroll' });
    assert.equal((await q).kind, 'preroll');
    const first = pool.search(JOB, { plies: 0 });
    assert.equal(workers.length, 3, 'the engine that never broke keeps its worker');
    workers[0].answer({ kind: 'plays', plays: [] });
    assert.equal((await first).kind, 'plays');
  });
});

// The start position, as a job: the pip-count stand-in has plays to rank.
const START = (() => {
  const pts = new Array(25).fill(0);
  pts[23] = 2; pts[12] = 5; pts[7] = 3; pts[5] = 5;
  return { pts1: pts.slice(), pts2: pts.slice(), turn: 1, cube: { value: 1, owner: 0 }, dice: [3, 1] };
})();

test('client: a browser that refuses workers: the engine answers by pip count on the page itself, and says so once', async () => {
  const { Engine, errors } = await client(() => Promise.resolve(bytes(8)));
  globalThis.Worker = class { constructor() { throw new Error('refused by the content policy'); } };
  const warned = [];
  Engine.onWarning = (name, msg, how) => warned.push(`${name}: ${msg}${how && how.noWorker ? ' (no worker)' : ''}`);
  const e = new Engine('opponent');   // making it does not throw
  const r = await e.search(START);
  assert.equal(r.fallback, true, 'the pip-count stand-in answered');
  assert.ok(r.plays.length > 1, 'with the plays of the roll');
  assert.equal(e.busy, false);
  assert.equal((await e.search(START)).fallback, true, 'and again');
  assert.equal(warned.length, 1, `said once: ${warned}`);
  assert.equal(warned[0], 'opponent: this browser could not start the engine (refused by the content policy) (no worker)');
  assert.deepEqual(errors, [], 'not an error: the page goes on');
  // A search cancelled before its answer resolves null, as with a worker.
  const p = e.search(START);
  e.cancel();
  assert.equal(await p, null);
});

test('client: a progress callback that throws on the final report still resolves the search', async () => {
  const { Engine } = await client(() => Promise.resolve(bytes(8)));
  const e = new Engine('a');
  await tick(); await tick();
  const p = e.search(JOB, { onProgress: (res, done) => { if (done) throw new Error('a bug in the caller'); } });
  assert.throws(() => workers[0].answer({ kind: 'plays', plays: [1] }), /a bug in the caller/, 'the caller\'s error is not hidden');
  assert.deepEqual(await p, { kind: 'plays', plays: [1] });
  assert.equal(e.busy, false);
});
