// The layout at a phone's width and at a desktop's: nothing wider than the
// window (no sideways scroll), and the board, the dice or Roll, Take back and
// the coach's card all there and of some size.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openBrowser } from './page.mjs';

let browser;
before(async () => { browser = await openBrowser(); });
after(async () => { await browser.close(); });

// What each layout must show: its size on screen ({ w, h }), or null if it is missing.
const PARTS = { board: '#board', dice: 'g.roll-dice[role="button"]', roll: '#btnRoll', undo: '#btnUndo', coach: 'section.card.coach' };
const SIZES = `(() => {
  const size = sel => { const e = document.querySelector(sel); if (!e) return null; const b = e.getBoundingClientRect(); return { w: Math.round(b.width), h: Math.round(b.height) }; };
  return { scrollWidth: document.documentElement.scrollWidth, innerWidth, parts: Object.fromEntries(Object.entries(${JSON.stringify(PARTS)}).map(([k, s]) => [k, size(s)])) };
})()`;
const sized = r => !!r && r.w > 0 && r.h > 0;

for (const [name, viewport] of [['a phone, 390 × 844', { width: 390, height: 844, mobile: true }], ['a desktop, 1280 × 900', { width: 1280, height: 900 }]]) {
  test(`29. The layout on ${name}: no sideways scroll; the board, the dice or Roll, Take back and the coach's card are there`, async () => {
    const p = await browser.open({ viewport });
    try {
      await p.newGame({ human: 1, level: 2, cube: false, seed: 11 });
      const { scrollWidth, innerWidth, parts } = await p.eval(SIZES);
      // (On a phone, content wider than the screen also widens the window: innerWidth grows with it.)
      assert.ok(scrollWidth <= innerWidth && innerWidth === viewport.width,
        `nothing is wider than the window: the page is ${scrollWidth} px in a window of ${innerWidth}, on a screen ${viewport.width} px wide`);
      assert.ok(sized(parts.board), `the board has a size: ${JSON.stringify(parts)}`);
      assert.ok(parts.board.w >= 300, `the board is at least 300 px wide: ${parts.board.w}`);
      assert.ok(parts.board.w <= innerWidth, `and fits the window: ${parts.board.w}`);
      assert.ok(sized(parts.dice) || sized(parts.roll), `the dice to roll or Roll are there: ${JSON.stringify(parts)}`);
      assert.ok(sized(parts.undo), `Take back is there: ${JSON.stringify(parts)}`);
      assert.ok(sized(parts.coach), `the coach's card is there: ${JSON.stringify(parts)}`);
    } finally { p.done(); }
  });
}
