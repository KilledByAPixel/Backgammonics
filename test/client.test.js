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
