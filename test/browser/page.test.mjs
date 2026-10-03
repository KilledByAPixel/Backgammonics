// The page helpers' own checks: what makes done() fail, the check made for a test
// that forgets it, and withPage keeping a failing body's message.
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

// An exception thrown by the page a moment later, once it has been logged.
const pageThrows = async (p, text) => {
  await p.eval(`setTimeout(() => { throw new Error(${JSON.stringify(text)}); }), true`);
  await waitFor(() => p.errors().length, 'the exception to be logged', { ms: 5000 });
};

test('a test that forgets done(): the next open() makes the check, and fails on the page\'s exception', async () => {
  const p = await browser.open();
  await pageThrows(p, 'thrown on purpose: done() forgotten');
  // No p.done(). (The last test of a file that forgets it fails at close(): driver.test.mjs.)
  await assert.rejects(browser.open(),
    /^Error: a page opened earlier was never checked with done\(\) \(found at the next open\(\)\): the page reported errors:[\s\S]*thrown on purpose: done\(\) forgotten/);
  // Checked once only: the next page is a fresh one.
  const q = await browser.open();
  q.done();
});

test('withPage: a body that fails keeps its message, and the page\'s errors are added to it', async () => {
  await assert.rejects(browser.withPage({}, async p => {
    await pageThrows(p, 'thrown on purpose: the page fails too');
    throw new Error('the body fails first');
  }), e => {
    assert.match(e.message, /^the body fails first\n\nand besides, the page reported errors:[\s\S]*thrown on purpose: the page fails too/);
    assert.equal(e.cause.message, 'the body fails first');
    return true;
  });
  // A body that fails on a clean page: its own error, as it was.
  const own = new Error('only the body fails');
  await assert.rejects(browser.withPage({}, async () => { throw own; }), e => e === own);
  // A clean page and a body that passes: nothing to report.
  let ran = false;
  await browser.withPage({}, async p => { ran = (await p.state()).phase === 'opening'; });
  assert.equal(ran, true);
});
