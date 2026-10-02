// Main-thread handle to an engine worker. search() returns a promise for the
// final results and streams progress; starting a new search cancels the old one.

// The engine's data (the neural nets and the bearoff table), downloaded once
// and handed to every worker. If either can't be had, the workers are told
// why and play by pip count.
let data = null;
// ?noweights in the page's address asks for files that aren't there: a test of
// the page without its data. Nothing else reads it.
const noWeights = typeof location !== 'undefined' && new URLSearchParams(location.search).has('noweights');
const missing = url => { const u = new URL(url); u.pathname += '.missing'; return u; };
// How long the whole download may take, headers and bodies, in ms. A request
// that stalls would otherwise leave every worker waiting for its data, and a
// search waiting for its worker, for ever: at the deadline the requests are
// given up and the workers are told, as for any other failed download.
// (Engine.downloadMs is what is used; a test sets it shorter.)
export const DOWNLOAD_MS = 30000;
const download = (url, what, signal) => fetch(noWeights ? missing(url) : url, { signal })
  .then(res => { if (!res.ok) throw new Error(`couldn't load ${what} (${res.status})`); return res.arrayBuffer(); });
function loadData() {
  if (data) return data;
  const giveUp = new AbortController();
  let timer;
  // The deadline answers by itself: nothing here relies on the request noticing that it was aborted.
  const late = new Promise((_, fail) => {
    timer = setTimeout(() => { fail(new Error('the engine\'s data took too long to arrive')); giveUp.abort(); }, Engine.downloadMs);
  });
  const files = Promise.all([
    download(new URL('../weights/nets.bin.gz', import.meta.url), 'the evaluation', giveUp.signal),
    download(new URL('../weights/bearoff.bin.gz', import.meta.url), 'the bearoff table', giveUp.signal),
  ]);
  files.catch(() => {});   // given up, it rejects with nobody listening
  data = Promise.race([files, late])
    .then(([nets, bearoff]) => ({ nets, bearoff }), e => ({ error: e.message || String(e) }))
    .finally(() => clearTimeout(timer));
  return data;
}

export class Engine {
  constructor(name) {
    this.name = name;
    this.worker = new Worker(new URL('./engine-worker.js', import.meta.url), { type: 'module' });
    loadData().then(d => {
      // Each worker gets its own copy (transferred, so it isn't copied twice).
      const nets = d.nets && d.nets.slice(0), bearoff = d.bearoff && d.bearoff.slice(0);
      this.worker.postMessage({ type: 'data', nets, bearoff, error: d.error }, [nets, bearoff].filter(Boolean));
    });
    this.nextId = 1;
    this.pending = null;
    this.worker.onmessage = e => this.onMessage(e.data);
    this.worker.onerror = e => {
      console.error(`${name} worker error`, e.message);
      // Fail the running search instead of leaving the caller waiting forever.
      const job = this.pending;
      this.pending = null;
      if (job) job.resolve(null);
      if (Engine.onError) Engine.onError(name, e.message || 'failed to load');
    };
  }

  // job: { pts1, pts2, turn, cube, dice }, the position as plain data (dice
  // null: before the roll). opts: engine options (plies, maxTime, wide,
  // cubeful), plus onProgress(results, done) and reportMs.
  search(job, { onProgress = null, reportMs = 250, ...opts } = {}) {
    this.cancel();
    const id = this.nextId++;
    return new Promise(resolve => {
      this.pending = { id, resolve, onProgress };
      const { pts1, pts2, turn, cube, dice = null } = job;
      this.worker.postMessage({ type: 'search', id, job: { pts1: Array.from(pts1), pts2: Array.from(pts2), turn, cube: cube && { ...cube }, dice }, opts, reportMs });
    });
  }

  cancel() {
    if (!this.pending) return;
    this.worker.postMessage({ type: 'stop' });
    this.pending.resolve(null);
    this.pending = null;
  }

  get busy() { return !!this.pending; }

  onMessage(msg) {
    if (msg.type === 'warning') { if (Engine.onWarning) Engine.onWarning(this.name, msg.message); return; }
    const job = this.pending;
    if (!job || msg.id !== job.id) return;
    if (msg.type === 'progress') { if (job.onProgress) job.onProgress(msg.results, false); return; }
    if (msg.type === 'done') {
      this.pending = null;
      if (job.onProgress) job.onProgress(msg.results, true);
      job.resolve(msg.results);
    }
  }
}
Engine.downloadMs = DOWNLOAD_MS;

// Several engines, each given its own job (pool.engines[i]); search() uses the first.
export class EnginePool {
  constructor(name, size) {
    this.engines = Array.from({ length: size }, (_, i) => new Engine(`${name}${i}`));
  }
  search(job, opts) { this.cancel(); return this.engines[0].search(job, opts); }
  cancel() { for (const e of this.engines) e.cancel(); }
  get busy() { return this.engines.some(e => e.busy); }
}
