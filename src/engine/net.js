// The neural net's forward pass, ported from GNU Backgammon (GPL-3.0):
// lib/neuralnet.c and lib/sigmoid.h. One hidden layer; the weights are in
// gnubg's file order (see weights.js).

const fround = Math.fround;

// lib/sigmoid.h: e[k] = exp(k/10) / 10, held as floats, with gnubg's one extra entry.
const E = new Float32Array(101);
for (let k = 0; k < 100; k++) E[k] = Math.exp(k / 10) / 10;
E[100] = E[99];

// lib/sigmoid.h: sigmoid
// gnubg's approximation to 1 / (1 + e^x): linear between tenths, flat beyond 10.
// The nets were trained with it, so it is part of the evaluation.
function sigmoid(xin) {
  if (xin >= 0) {
    if (xin < 10) {
      const x1 = fround(10 * xin), i = x1 | 0;
      return fround(1 / fround(1 + fround(E[i] * fround(10 - i + x1))));
    }
    return fround(1 / 19931.370438230298);
  }
  if (xin > -10) {
    const x1 = fround(-10 * xin), i = x1 | 0;
    return fround(1 - fround(1 / fround(1 + fround(E[i] * fround(10 - i + x1)))));
  }
  return fround(19930.370438230298 / 19931.370438230298);
}

let hidden = new Float32Array(128);   // scratch: activity at the hidden nodes

// lib/neuralnet.c: Evaluate
// The hidden weights are stored input by input: nHid weights for input 0, then
// nHid for input 1, and so on. Most inputs are 0 or 1.
export function forward(net, inputs, out) {
  const { nIn, nHid, nOut, wHidden, wOutput, tHidden, tOutput } = net;
  if (hidden.length < nHid) hidden = new Float32Array(nHid);
  const ar = hidden;
  for (let j = 0; j < nHid; j++) ar[j] = tHidden[j];
  for (let i = 0, w = 0; i < nIn; i++, w += nHid) {
    const ari = inputs[i];
    if (ari === 0) continue;
    if (ari === 1) for (let j = 0; j < nHid; j++) ar[j] += wHidden[w + j];
    else for (let j = 0; j < nHid; j++) ar[j] += fround(wHidden[w + j] * ari);
  }
  const betaHidden = -net.betaHidden, betaOutput = -net.betaOutput;
  for (let j = 0; j < nHid; j++) ar[j] = sigmoid(fround(betaHidden * ar[j]));
  for (let i = 0, w = 0; i < nOut; i++, w += nHid) {
    let r = tOutput[i];
    for (let j = 0; j < nHid; j++) r = fround(r + fround(ar[j] * wOutput[w + j]));
    out[i] = sigmoid(fround(betaOutput * r));
  }
}
