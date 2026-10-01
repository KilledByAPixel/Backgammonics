// Unpacks the neural-net weights file (see tools/convert-weights.js). Runs in the
// browser and in node, so it imports nothing.
// Layout (little-endian): u32 magic 'GNBG', u32 count, then per net
// u32 nIn, nHid, nOut; f32 betaHidden, betaOutput; f32 arrays in gnubg's file
// order: hidden weights (nHid x nIn), output weights (nOut x nHid),
// hidden thresholds (nHid), output thresholds (nOut).

const MAGIC = 0x47424e47;
// The order EvalInitialise loads them in (gnubg eval.c).
const NAMES = ['contact', 'race', 'crashed', 'pcontact', 'pcrashed', 'prace'];

export function unpackNets(bytes) {
  const damaged = () => new Error('the weights file is damaged');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let pos = 0;
  const u32 = () => { if (pos + 4 > bytes.length) throw damaged(); pos += 4; return view.getUint32(pos - 4, true); };
  const f32 = () => { if (pos + 4 > bytes.length) throw damaged(); pos += 4; return view.getFloat32(pos - 4, true); };
  const floats = n => {
    if (pos + 4 * n > bytes.length) throw damaged();
    const a = new Float32Array(n);
    for (let i = 0; i < n; i++) a[i] = view.getFloat32(pos + 4 * i, true);
    pos += 4 * n;
    return a;
  };
  if (u32() !== MAGIC) throw damaged();
  if (u32() !== NAMES.length) throw damaged();
  const nets = {};
  for (const name of NAMES) {
    const nIn = u32(), nHid = u32(), nOut = u32();
    const betaHidden = f32(), betaOutput = f32();
    nets[name] = {
      nIn, nHid, nOut, betaHidden, betaOutput,
      wHidden: floats(nHid * nIn), wOutput: floats(nOut * nHid),
      tHidden: floats(nHid), tOutput: floats(nOut),
    };
  }
  return nets;
}

// Browser: the weights file's bytes, decompressed. Some hosts serve .gz files
// already decompressed, so it checks for the gzip header first.
export async function gunzip(bytes) {
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return bytes;
  const out = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(out).arrayBuffer());
}
