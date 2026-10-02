// Web Worker around the engine. One job at a time; a new job or 'stop'
// pre-empts the current one between steps (each step reads one play at one
// depth). Progress is streamed so the coach can show early results.
// The page sends the engine's data (the nets and the bearoff table, fetched
// once for all workers) first. If either is missing or damaged the worker
// says so once and answers by pip count instead (engine/fallback.js).
import { Engine } from './engine/engine.js';
import { PipEngine } from './engine/fallback.js';
import { unpackNets, gunzip } from './engine/weights.js';

let engine = null, job = null, loadError = null;
let resolveReady;
const ready = new Promise(r => { resolveReady = r; });

// A file's bytes, decompressed. A download cut short does not unzip.
async function unzipped(buffer, what) {
  try { return await gunzip(new Uint8Array(buffer || 0)); } catch (e) { throw new Error(`the ${what} file is damaged`); }
}

async function setData(nets, bearoff, error) {
  try {
    if (error) throw new Error(error);
    engine = new Engine({ nets: unpackNets(await unzipped(nets, 'weights')), bearoff: await unzipped(bearoff, 'bearoff') });
  } catch (e) {
    loadError = e.message || String(e);
    engine = new PipEngine();
  }
  resolveReady();
}

const channel = new MessageChannel();
channel.port1.onmessage = step;
let stepQueued = false;
const yieldThen = () => { if (!stepQueued) { stepQueued = true; channel.port2.postMessage(0); } };

self.onmessage = async e => {
  const msg = e.data;
  if (msg.type === 'data') { setData(msg.nets, msg.bearoff, msg.error); return; }
  if (msg.type === 'stop') { job = null; return; }
  if (msg.type === 'search') {
    job = { id: msg.id, msg, gen: null, lastReport: 0, started: performance.now() };
    const mine = job;
    await ready;
    if (job !== mine) return;
    if (loadError) { postMessage({ type: 'warning', message: loadError }); loadError = null; }
    // msg.job: { pts1, pts2, turn, cube, dice } (dice null: before the roll)
    mine.gen = engine.analyze(msg.job, msg.opts);
    yieldThen();
  }
};

function step() {
  stepQueued = false;
  const j = job;
  if (!j || !j.gen) return;
  const t0 = performance.now();
  let x;
  // A few steps per slice when they're quick. A search may also finish
  // without ever yielding (0-ply, the position before the roll, the fallback).
  do x = j.gen.next(); while (!x.done && performance.now() - t0 < 15);
  if (job !== j) return;
  const now = performance.now();
  if (x.done) {
    job = null;
    postMessage({ type: 'done', id: j.id, results: x.value });
    return;
  }
  const reportMs = j.msg.reportMs ?? 250;
  if (reportMs && x.value && now - j.lastReport > reportMs) {
    j.lastReport = now;
    postMessage({ type: 'progress', id: j.id, results: x.value });
  }
  yieldThen();
}
