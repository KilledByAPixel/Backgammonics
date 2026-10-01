import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadNets } from '../tools/engine-io.js';

test('the six nets load with gnubg\'s shapes', () => {
  const nets = loadNets();
  assert.deepEqual(Object.keys(nets).sort(), ['contact', 'crashed', 'pcontact', 'pcrashed', 'prace', 'race']);
  for (const [name, n] of Object.entries(nets)) {
    assert.equal(n.nOut, 5, name);
    assert.equal(n.wHidden.length, n.nHid * n.nIn, name);
    assert.equal(n.wOutput.length, n.nOut * n.nHid, name);
    assert.equal(n.tHidden.length, n.nHid, name);
    assert.equal(n.tOutput.length, n.nOut, name);
    assert.ok(n.wHidden.every(Number.isFinite), name);
  }
  assert.equal(nets.contact.nIn, 250);
  assert.equal(nets.crashed.nIn, 250);
  assert.equal(nets.race.nIn, 214);
});

test('a cut-short file is refused', async () => {
  const { unpackNets } = await import('../src/engine/weights.js');
  assert.throws(() => unpackNets(new Uint8Array(40)), /weights/);
});
