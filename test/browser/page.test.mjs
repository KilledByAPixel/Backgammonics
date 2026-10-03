// The page helpers' own checks: what makes done() fail.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openBrowser } from './page.mjs';
import { waitFor } from './chrome.mjs';

let browser;
before(async () => { browser = await openBrowser(); });
after(async () => { await browser.close(); });

test('a fresh page logs nothing: the favicon Chrome asks for by itself is not a 404', async () => {
  // The first open() of the file: the text page it clears storage on has no icon of its own.
  const p = await browser.open();
  const t0 = Date.now();   // a second of real time, as a condition: the icon's answer has come by then
  await waitFor(() => Date.now() >= t0 + 1000, '1 s to pass', { ms: 3000 });
  assert.deepEqual(p.errors(), []);
  p.done();
});

test('a resource the game page cannot load is an error done() reports', async () => {
  const p = await browser.open();
  await p.eval(`document.body.appendChild(Object.assign(document.createElement('img'), { src: 'no-such-file.png' })), true`);
  await waitFor(() => p.errors().length, 'the failed load to be logged', { ms: 5000 });
  assert.throws(() => p.done(), /the page reported errors:[\s\S]*404[\s\S]*no-such-file\.png/);
});
