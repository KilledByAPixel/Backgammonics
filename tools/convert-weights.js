// Converts gnubg's text weights file into weights/nets.bin.gz.
// Usage: node tools/convert-weights.js local/gnubg-src/gnubg/gnubg.weights
// Ported from gnubg NeuralNetLoad (lib/neuralnet.c) and EvalInitialise (eval.c):
// the file is a "GNU Backgammon 1.01" line, then six nets in the order contact,
// race, crashed, pcontact, pcrashed, prace. Each net is a header line
// "nIn nHid nOut <unused> betaHidden betaOutput" followed by one float per line:
// hidden weights, output weights, hidden thresholds, output thresholds.
import fs from 'node:fs';
import zlib from 'node:zlib';

const NAMES = ['contact', 'race', 'crashed', 'pcontact', 'pcrashed', 'prace'];
const src = process.argv[2];
if (!src) { console.error('usage: node tools/convert-weights.js <gnubg.weights>'); process.exit(1); }

const lines = fs.readFileSync(src, 'latin1').split(/\r?\n/);
let at = 0;
if (lines[at++].trim() !== 'GNU Backgammon 1.01') throw new Error('unexpected weights version: ' + lines[0]);

const nets = NAMES.map(name => {
  const h = lines[at++].trim().split(/\s+/);
  const [nIn, nHid, nOut] = h.slice(0, 3).map(Number);
  const [betaHidden, betaOutput] = h.slice(4, 6).map(Number);
  if (!(nIn > 0 && nHid > 0 && nOut > 0 && betaHidden > 0 && betaOutput > 0)) throw new Error('bad net header for ' + name);
  const read = n => {
    const a = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const v = Number(lines[at++]);
      if (!Number.isFinite(v)) throw new Error(`bad number in ${name} at line ${at}`);
      a[i] = v;
    }
    return a;
  };
  return { name, nIn, nHid, nOut, betaHidden, betaOutput,
    wHidden: read(nIn * nHid), wOutput: read(nHid * nOut), tHidden: read(nHid), tOutput: read(nOut) };
});
if (lines.slice(at).some(l => l.trim() !== '')) throw new Error('trailing data after the sixth net');

const size = nets.reduce((s, n) => s + 20 + 4 * (n.wHidden.length + n.wOutput.length + n.tHidden.length + n.tOutput.length), 8);
const buf = Buffer.alloc(size);
let p = 0;
const u32 = v => { buf.writeUInt32LE(v, p); p += 4; };
const f32 = v => { buf.writeFloatLE(v, p); p += 4; };
u32(0x47424e47);
u32(nets.length);
for (const n of nets) {
  u32(n.nIn); u32(n.nHid); u32(n.nOut); f32(n.betaHidden); f32(n.betaOutput);
  for (const a of [n.wHidden, n.wOutput, n.tHidden, n.tOutput]) for (const v of a) f32(v);
}
const out = new URL('../weights/nets.bin.gz', import.meta.url);
fs.mkdirSync(new URL('../weights/', import.meta.url), { recursive: true });
const gz = zlib.gzipSync(buf, { level: 9 });
fs.writeFileSync(out, gz);
for (const n of nets) console.log(`${n.name}: ${n.nIn} in, ${n.nHid} hidden, ${n.nOut} out, beta ${n.betaHidden}/${n.betaOutput}`);
console.log(`weights/nets.bin.gz: ${gz.length} bytes (raw ${buf.length})`);
