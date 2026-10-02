// The engine worker as the page runs it: the built, single-file worker
// (tools/build.js), in a context that fakes a worker's globals.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import vm from 'node:vm';
import { Position } from '../src/board.js';
import { job, setup } from './helpers.js';

const out = mkdtempSync(join(tmpdir(), 'backgammon-worker-'));
execFileSync(process.execPath, ['tools/build.js', '--out', out, '--no-zip'], { stdio: 'pipe' });
const code = readFileSync(join(out, 'engine-worker.js'), 'utf8');
process.on('exit', () => rmSync(out, { recursive: true, force: true }));

// The data files as the page hands them over: an ArrayBuffer of the gzipped file each.
const file = name => { const b = readFileSync(new URL(`../weights/${name}`, import.meta.url)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
const data = (change = {}) => ({ type: 'data', nets: file('nets.bin.gz'), bearoff: file('bearoff.bin.gz'), ...change });

const tick = () => new Promise(r => setImmediate(r));

// A worker: send(message) is the page's postMessage, `posted` what the worker
// sent back, until(test) waits for a message that passes.
function boot() {
  const posted = [], self = {};
  vm.runInNewContext(code, {
    self, performance, console, Blob, Response, DecompressionStream,
    postMessage: m => posted.push(m),
    MessageChannel: class {
      constructor() {
        const port1 = { onmessage: null };
        this.port1 = port1;
        this.port2 = { postMessage: d => setImmediate(() => port1.onmessage({ data: d })) };
      }
    },
  });
  const until = async passes => {
    for (let i = 0; i < 200000; i++) {
      const m = posted.find(passes);
      if (m) return m;
      await tick();
    }
    throw new Error('the worker never answered: ' + JSON.stringify(posted.map(m => m.type)));
  };
  return { send: msg => self.onmessage({ data: msg }), posted, until, done: id => until(m => m.type === 'done' && m.id === id) };
}
const search = (id, j, opts = {}, reportMs = 250) => ({ type: 'search', id, job: j, opts, reportMs });
const types = w => w.posted.map(m => m.type);

test('worker: the data and then a search give the ranked plays', async () => {
  const w = boot();
  w.send(data());
  w.send(search(7, job(Position.start(), [2, 1]), { plies: 1, maxTime: Infinity }, 1));
  const m = await w.done(7);
  assert.equal(m.results.kind, 'plays');
  assert.equal(m.results.done, true);
  assert.equal(m.results.fallback, undefined);
  assert.equal(m.results.plays.length, 15);
  assert.equal(m.results.plays.filter(p => p.plies === 1).length, 8, 'the plays the filter let through were read at 1-ply');
  assert.equal(m.results.plays[0].plies, 1);
  assert.ok(Array.isArray(m.results.plays[0].out) && Array.isArray(m.results.plays[0].steps));
  // progress on the way, nothing else, and `done` last
  assert.ok(types(w).includes('progress'));
  assert.ok(w.posted.every(p => p.id === 7 && (p.type === 'progress' || p.type === 'done')), types(w).join());
  assert.equal(w.posted[w.posted.length - 1], m);
  assert.ok(w.posted.filter(p => p.type === 'progress').every(p => p.results.kind === 'plays' && p.results.done === false));
});

// At 0-ply, and before the roll, the engine's generator returns without ever yielding.
test('worker: key plays are passed on to the engine', async () => {
  const w = boot();
  w.send(data());
  w.send(search(1, job(Position.start(), [2, 1]), { plies: 1, maxTime: Infinity }, 0));
  const plain = (await w.done(1)).results;
  const left = plain.plays.at(-1);
  assert.equal(left.plies, 0);
  w.send(search(2, job(Position.start(), [2, 1]), { plies: 1, maxTime: Infinity, keys: [left.key] }, 0));
  const keyed = (await w.done(2)).results;
  assert.deepEqual([...keyed.keys], [left.key]);   // (an array of the worker's own realm)
  assert.equal(keyed.plays.find(p => p.key === left.key).plies, 1, 'the key play is read as deep as the best');
  assert.equal(keyed.plays.filter(p => p.plies === 1).length, 9);
});

test('worker: a search that has no progress to report still finishes, also when it came before the data', async () => {
  const w = boot();
  w.send(search(1, job(Position.start(), [6, 5]), { plies: 0 }));
  await tick();
  assert.deepEqual(types(w), [], 'nothing until the data is there');
  w.send(data());
  const m = await w.done(1);
  assert.deepEqual(types(w), ['done']);
  assert.equal(m.results.kind, 'plays');
  assert.ok(m.results.plays.length > 1 && m.results.plays.every(p => p.plies === 0));
  assert.equal(m.results.fallback, undefined);

  w.send(search(2, job(Position.start()), { plies: 0, cubeful: true }));
  const pre = await w.done(2);
  assert.deepEqual(types(w), ['done', 'done']);
  assert.equal(pre.results.kind, 'preroll');
  assert.equal(pre.results.rolls.length, 21);
  assert.equal(pre.results.cube.double, 'no');
  assert.equal(pre.results.fallback, undefined);

  // a six-checker bearoff: the exact cube equities, worked out on demand
  w.send(search(3, job(setup({ 1: 2, 2: 2 }, { 1: 2, 3: 1 })), { plies: 0, cubeful: true }));
  const off = await w.done(3);
  assert.equal(off.results.kind, 'preroll');
  assert.ok(off.results.cube.nd > 0.5);
});

test('worker: when the data could not be loaded it warns once and plays by pip count', async () => {
  const w = boot();
  w.send({ type: 'data', error: 'x' });
  w.send(search(1, job(Position.start(), [3, 1]), { plies: 2 }));
  const m = await w.done(1);
  assert.deepEqual(types(w), ['warning', 'done']);
  assert.equal(w.posted[0].message, 'x');
  assert.equal(m.results.fallback, true);
  assert.equal(m.results.kind, 'plays');
  assert.equal(m.results.plays.length, 16);
  // the game stays playable: later searches answer, without a second warning
  w.send(search(2, job(Position.start()), { plies: 2, cubeful: true }));
  const pre = await w.done(2);
  assert.deepEqual(types(w), ['warning', 'done', 'done']);
  assert.equal(pre.results.fallback, true);
  assert.equal(pre.results.kind, 'preroll');
  assert.ok(['no', 'take', 'pass', 'toogood'].includes(pre.results.cube.double));
});

test('worker: a data file cut short gives the same: one warning, then pip-count results', async () => {
  const cut = {
    'nets cut to 100 bytes': data({ nets: file('nets.bin.gz').slice(0, 100) }),
    'bearoff cut to 100 bytes': data({ bearoff: file('bearoff.bin.gz').slice(0, 100) }),
    'nets cut in half': data({ nets: file('nets.bin.gz').slice(0, 190000) }),
    'nets empty': data({ nets: new ArrayBuffer(0) }),
    'nets missing': { type: 'data', bearoff: file('bearoff.bin.gz') },
    'not the weights file': data({ nets: file('bearoff.bin.gz') }),
  };
  for (const [what, msg] of Object.entries(cut)) {
    const w = boot();
    w.send(msg);
    w.send(search(1, job(Position.start(), [3, 1]), { plies: 0 }));
    const m = await w.done(1);
    assert.deepEqual(types(w), ['warning', 'done'], what);
    assert.match(w.posted[0].message, /damaged/, what);
    assert.equal(m.results.fallback, true, what);
    assert.equal(m.results.kind, 'plays', what);
    assert.equal(m.results.plays.length, 16, what);
    w.send(search(2, job(Position.start(), [6, 6]), { plies: 0 }));
    assert.equal((await w.done(2)).results.fallback, true, what);
    assert.deepEqual(types(w), ['warning', 'done', 'done'], what);
  }
});

test('worker: a search that was stopped never reports done', async () => {
  const w = boot();
  w.send(data());
  // 2-1, not 3-1: the opening 3-1 has one candidate (8/5 6/5 leads by more than 0.16), so its
  // 2-ply read is over after the 0-ply ranking, sometimes before any progress is reported.
  w.send(search(1, job(Position.start(), [2, 1]), { plies: 2 }, 1));
  await w.until(m => m.type === 'progress' && m.id === 1);      // it is under way
  w.send({ type: 'stop' });
  const before = w.posted.length;
  w.send(search(2, job(Position.start(), [4, 2]), { plies: 0 }));
  const m = await w.done(2);
  for (let i = 0; i < 20; i++) await tick();
  assert.equal(m.results.plays[0].text, '8/4 6/4');
  assert.ok(!w.posted.some(p => p.type === 'done' && p.id === 1), 'the stopped search reported done');
  assert.deepEqual(w.posted.slice(before).map(p => `${p.type} ${p.id}`), ['done 2'], 'nothing more from the stopped search');

  // a new search pre-empts the running one without a stop
  w.send(search(3, job(Position.start(), [6, 4]), { plies: 2 }, 1));
  await w.until(p => p.type === 'progress' && p.id === 3);
  w.send(search(4, job(Position.start(), [4, 2]), { plies: 0 }));
  await w.done(4);
  for (let i = 0; i < 20; i++) await tick();
  assert.ok(!w.posted.some(p => p.type === 'done' && p.id === 3));
  // stopped with nothing running, and stopped before the search began
  w.send({ type: 'stop' });
  w.send(search(5, job(Position.start(), [3, 1]), { plies: 2 }));
  w.send({ type: 'stop' });
  w.send(search(6, job(Position.start(), [4, 2]), { plies: 0 }));
  await w.done(6);
  for (let i = 0; i < 20; i++) await tick();
  assert.ok(!w.posted.some(p => p.id === 5));
});
