// A test file whose last test forgets done() on a page that threw, for the
// runner's own test (driver.test.mjs): the file's after hook, close(), makes
// the check and fails the run (exit 1). Not a *.test.mjs, and not in
// test/browser/ itself, so the runner never picks it up by default.
import { test, before, after } from 'node:test';
import { openBrowser } from '../page.mjs';
import { waitFor } from '../chrome.mjs';

let browser;
before(async () => { browser = await openBrowser(); });
after(async () => { await browser.close(); });

test('forgets done() on a page that threw', async () => {
  const p = await browser.open();
  await p.eval(`setTimeout(() => { throw new Error('thrown on purpose by the fixture'); }), true`);
  await waitFor(() => p.errors().length, 'the exception to be logged', { ms: 5000 });
});
