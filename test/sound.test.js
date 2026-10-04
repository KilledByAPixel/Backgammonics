// Sound where the browser has no audio (older Safari has only webkitAudioContext;
// node has neither): src/sound.js still loads, and playing an effect does nothing.
import { test } from 'node:test';
import assert from 'node:assert/strict';

test('sound: with no AudioContext the module loads and every effect is silent', async () => {
  assert.equal(typeof globalThis.AudioContext, 'undefined', 'node has no AudioContext');
  globalThis.navigator ??= {};
  const { playSound, checkerSound, setSoundEnabled } = await import('../src/sound.js');
  const { ZZFX } = await import('../src/zzfx.js');
  assert.equal(ZZFX.audioContext, null, 'no context: null, not an error at load');
  setSoundEnabled(true);
  assert.doesNotThrow(() => { playSound('checker'); checkerSound(true, true); playSound('no such sound'); });
});
