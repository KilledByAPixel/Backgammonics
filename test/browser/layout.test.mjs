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

// The coach badge (src/page/coach-card.js renderBadge): where the coach's card is
// below the board, the grade of the player's latest play beside the logo, and a
// tap brings the card into view; where the card is beside the board, none.
const BADGE = `(() => {
  const box = sel => document.querySelector(sel).getBoundingClientRect().toJSON(), e = document.querySelector('#coachBadge'), b = e.getBoundingClientRect();
  return { hidden: e.hidden, text: e.textContent, pending: e.classList.contains('pending'), w: b.width, top: b.top, bottom: b.bottom, right: b.right,
    brand: box('.brand'), bar: box('.topbar'), board: box('#board') };
})()`;
// Plays the first legal play of each of the player's rolls until the badge holds a grade (a roll
// with one legal play has none); returns the badge as BADGE reads it.
async function graded(p) {
  for (let turns = 0; turns < 6; turns++) {
    await p.playTurn({ pick: 0 });
    await p.settle({ coach: true, ms: 60000 });
    const b = await p.eval(BADGE);
    if (b.text && !b.pending) return b;
  }
  throw new Error(`the badge never held a grade: ${JSON.stringify(await p.eval(BADGE))}\n${await p.context()}`);
}

test('30. The coach badge on a phone, 390 × 844: the latest grade beside the logo; a tap shows the card', async () => {
  await browser.withPage({ viewport: { width: 390, height: 844, mobile: true } }, async p => {
    await p.newGame({ human: 1, level: 2, cube: false, seed: 11 });
    assert.equal((await p.eval(BADGE)).hidden, true, 'no badge before a play');
    const b = await graded(p);
    assert.match(b.text, /^[A-Za-z ]+ · \d-\d ↓$/);
    assert.ok(b.w > 0, `the badge is shown: ${JSON.stringify(b)}`);
    assert.ok(b.top < b.brand.bottom && b.bottom > b.brand.top, `beside the logo: ${JSON.stringify(b)}`);
    assert.ok(Math.abs(b.right - b.bar.right) <= 1, `at the right of the top bar: ${JSON.stringify(b)}`);
    assert.ok(b.bottom <= b.board.top, `above the board: ${JSON.stringify(b)}`);
    await p.clickSel('#coachBadge');
    await p.until(`Math.abs(document.querySelector('section.card.coach').getBoundingClientRect().top) < 2`, 'the coach\'s card scrolled to the top');
  });
});

test('31. The coach badge on a desktop, 1280 × 900: the card is beside the board, so no badge', async () => {
  await browser.withPage({ viewport: { width: 1280, height: 900 } }, async p => {
    await p.newGame({ human: 1, level: 2, cube: false, seed: 11 });
    const b = await graded(p);
    assert.equal(b.hidden, false, 'it holds a grade');
    assert.equal(b.w, 0, `but the layout does not show it: ${JSON.stringify(b)}`);
  });
});

// A flagged play on the card at 360 wide (the seed 1 blunder of coach.test.mjs: the last legal
// play of a roll, at Normal): its chips wrap inside the card, and nothing scrolls sideways.
test('40. A flagged play\'s chips on a phone, 360 × 740: they wrap inside the card, no sideways scroll', async () => {
  await browser.withPage({ viewport: { width: 360, height: 740, mobile: true } }, async p => {
    await p.eval(`(() => { const e = document.querySelector('#optCoach'); e.value = 'normal'; e.dispatchEvent(new Event('change')); })()`);
    await p.newGame({ human: 1, level: 3, cube: false, seed: 1 });
    let flagged = false;
    for (let turns = 0; turns < 5 && !flagged; turns++) {
      await p.settle();
      if ((await p.state()).canRoll) { await p.clickDice(); await p.settle(); }
      const plays = await p.legal();
      if (plays.length > 1) await p.playTurn({ pick: plays.length - 1 });
      await p.settle({ coach: true, ms: 60000 });
      flagged = (await p.count('#feedback [data-chip$=":best"]')) > 0;
    }
    assert.ok(flagged, `a better play named on the card: ${await p.text('#feedback')}`);
    const r = await p.eval(`(() => {
      const card = document.querySelector('section.card.coach').getBoundingClientRect();
      return { scrollWidth: document.documentElement.scrollWidth, innerWidth,
        out: [...document.querySelectorAll('#feedback [data-chip]')].map(e => e.getBoundingClientRect()).filter(b => b.left < card.left || b.right > card.right).length };
    })()`);
    assert.ok(r.scrollWidth <= r.innerWidth && r.innerWidth === 360, `no sideways scroll: ${r.scrollWidth} in ${r.innerWidth}`);
    assert.equal(r.out, 0, 'every chip inside the card');
  });
});

// The player pills: on a phone only who and the pip count, each on one line; on a desktop also
// the checkers borne off and the AI's level (the "·" before "0 off" is drawn by CSS, so not in innerText).
const PILLS = `[...document.querySelectorAll('.player:not([hidden])')].map(p => ({ text: p.innerText.replace(/\\s+/g, ' ').trim(), h: Math.round(p.getBoundingClientRect().height) }))`;
for (const [name, viewport, want] of [
  ['a phone, 360 × 740', { width: 360, height: 740, mobile: true }, ['You 167', 'AI 167', 'You 0 · AI 0']],
  ['a desktop, 1280 × 900', { width: 1280, height: 900 }, ['You 167 0 off', 'AI (Sprout) 167 0 off', 'You 0 · AI 0']],
]) {
  test(`32. The player pills on ${name}: ${want.join(' | ')}, each on one line`, async () => {
    await browser.withPage({ viewport }, async p => {
      await p.newGame({ human: 1, level: 2, cube: false, seed: 11 });
      const pills = await p.eval(PILLS);
      assert.deepEqual(pills.map(x => x.text), want);
      assert.ok(pills.every(x => x.h === pills[0].h), `one line each: ${JSON.stringify(pills)}`);
      const { scrollWidth, innerWidth } = await p.eval('({ scrollWidth: document.documentElement.scrollWidth, innerWidth })');
      assert.ok(scrollWidth <= innerWidth, `no sideways scroll: ${scrollWidth} in ${innerWidth}`);
    });
  });
}
