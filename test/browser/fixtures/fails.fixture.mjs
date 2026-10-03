// A test file that fails, for the runner's own test (driver.test.mjs): the
// runner must exit 1 for it. Not a *.test.mjs, and not in test/browser/
// itself, so the runner never picks it up by default.
import { test } from 'node:test';

test('fails on purpose', () => { throw new Error('this fixture fails on purpose'); });
