// The keyboard: a whole turn by keys alone, read back from the live region a
// screen reader hears (#announcer), and keys that must do nothing: the
// player's keys during the AI's turn, letters typed into a select, and a held
// arrow that steps through the game once. Keys are real key events
// (Input.dispatchKeyEvent), sent to whatever has the focus.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openBrowser, keystroke } from './page.mjs';

let browser;
before(async () => { browser = await openBrowser(); });
after(async () => { await browser.close(); });

// 25 counts in a side's own numbering (index 0 its 1-point, 24 the bar) from { index: count }.
const pts = o => { const a = Array(25).fill(0); for (const [i, n] of Object.entries(o)) a[+i] = n; return a; };
const START = pts({ 5: 5, 7: 3, 12: 5, 23: 2 });
// A game from the starting position against level 5, `turn` to roll first (seeded: the same dice and AI choices each time).
const fromStart = (turn, seed) => `gammon.setPosition(${JSON.stringify({ pts1: START, pts2: START, turn, cube: true, human: 1, level: 5, seed })})`;

// Installed on each page. __said: every text the live region has held, in order (announce.js
// clears it and sets the texts of one moment together 30 ms later). __keys: each key as it
// arrived (capture phase, before the page's own handlers), with whether the AI was at work.
const PROBE = `(() => {
  window.__said = [];
  const region = document.querySelector('#announcer');
  new MutationObserver(() => { if (region.textContent) __said.push(region.textContent); })
    .observe(region, { childList: true, characterData: true, subtree: true });
  window.__keys = [];
  addEventListener('keydown', e => __keys.push({ key: e.key, repeat: e.repeat, aiThinking: gammon.state().aiThinking,
    target: e.target.id || e.target.getAttribute('class') || e.target.tagName }), true);
  return true;
})()`;
async function open(opts) {
  const p = await browser.open(opts);
  assert.equal(await p.eval(PROBE), true);
  return p;
}

// A key, then the next text the live region says (fails if the key says nothing). Waited
// for in the page, a few ms at a time (a walk of the cursor is dozens of keys); past 2 s
// the deadline's own wait takes over, so a failure says what the page was doing.
async function say(p, key) {
  const n = await p.eval('__said.length');
  await p.press(key);
  const next = `__said.length > ${n} && __said.at(-1)`;
  const text = await p.eval(`new Promise(ok => { const t0 = Date.now(), f = () => { const s = ${next}; if (s || Date.now() - t0 > 2000) ok(s); else setTimeout(f, 5); }; f(); })`);
  return text || p.until(next, `the live region to say something after ${key}`);
}

// The cursor walks every cell of the board's grid (14 columns by 2 rows: view.js moveCursor)
// until the readout matches `want`: to the lower row, along it to the right end (the
// player's home board and tray), back to the left end, up, and along the upper row. A key
// at an end leaves the cursor where it is and says the same again. Returns the readout;
// fails after 41 presses.
const WALK = ['ArrowDown', ...Array(13).fill('ArrowRight'), ...Array(13).fill('ArrowLeft'), 'ArrowUp', ...Array(13).fill('ArrowRight')];
async function seek(p, want, what) {
  const seen = [];
  for (const key of WALK) {
    const text = await say(p, key);
    seen.push(text);
    if (want.test(text)) return text;
  }
  throw new Error(`the cursor found no point that says ${what} (${want}); it read:\n  ${seen.join('\n  ')}`);
}

// The game record as a line of decisions: what was done at each node, and the position reached.
const LINE = `gammon.game.line().map(n => ({ kind: n.kind, side: n.side, dice: n.dice || null, steps: n.steps ? n.steps.length : null, pos: n.pos.key(), cube: { ...n.pos.cube } }))`;

test('27. A turn by keys only: Tab to the board, Space rolls, the arrows and Enter move each checker, and the play is said for the ear', async () => {
  const p = await open();
  try {
    await p.eval(fromStart(1, 5));
    await p.settle();
    assert.equal((await p.state()).canRoll, true, 'the player is to roll');

    // Tab from the start of the page until the board's svg has the focus (other controls may come first).
    await p.eval('document.activeElement && document.activeElement.blur && document.activeElement.blur()');
    let tabs = 0;
    while (!(await p.eval(`document.activeElement === document.querySelector('#board svg.board-svg')`))) {
      assert.ok(++tabs <= 30, `the board takes the focus within 30 presses of Tab (now on ${await p.eval('document.activeElement.outerHTML.slice(0, 80)')})`);
      await p.press('Tab');
    }

    const rolled = await say(p, 'Space');
    await p.settle();
    const { dice } = await p.state();
    assert.ok(dice, 'Space rolled');
    const words = dice[0] === dice[1] ? `double ${dice[0]}` : `${dice[0]} and ${dice[1]}`;
    assert.match(rolled, new RegExp(`You rolled ${words}\\.`), 'the live region names the roll');
    assert.equal(await p.eval(`document.activeElement === document.querySelector('#board svg.board-svg')`), true, 'the board keeps the focus');

    // A checker at a time: to one that can move, Enter, to a destination, Enter; two or four times.
    // (A remark of the coach's, "Lucky roll for you.", may be said in the same moment: the patterns are not anchored.)
    const at = await p.eval('gammon.game.current.id');
    const steps = dice[0] === dice[1] ? 4 : 2;
    for (let k = 0; k < steps; k++) {
      assert.match(await seek(p, /Can move\./, '"Can move"'), /\bYour \d+-point: \d+ of your checkers\. Can move\./, `checker ${k + 1}: a point readout`);
      assert.match(await say(p, 'Enter'), /\bPicked up\. It can go to \d+/, `checker ${k + 1}: picked up`);
      assert.match(await seek(p, /Enter to move here/, '"Enter to move here"'), /-point: [^.]*\. Enter to move here( and hit)?\./, `checker ${k + 1}: a destination`);
      const put = await say(p, 'Enter');
      if (k < steps - 1) assert.match(put, /\bMoved \d+ to \d+(, hitting)?\./, `checker ${k + 1}: moved, said for the ear`);
    }

    // The turn ends by itself: the play is made and said, the AI replies.
    await p.settle();
    const mine = await p.eval(`(() => { const n = gammon.game.line().find(n => n.parent && n.parent.id === ${at} && n.kind === 'play'); return n && { side: n.side, steps: n.steps.length }; })()`);
    assert.deepEqual(mine, { side: 1, steps }, 'the player\'s play is on the record, whole');
    const said = await p.eval('__said');
    const play = said.find(t => /You rolled .* and played /.test(t));
    assert.ok(play, `the play is said:\n  ${said.join('\n  ')}`);
    assert.match(play, new RegExp(`You rolled ${words} and played (\\d+|bar) to \\d+`), 'in words: "to"');
    assert.ok(!play.includes('/'), `not in notation: ${play}`);
    // Every key was a real key, sent to the board.
    const keys = await p.eval('__keys');
    assert.ok(keys.every(k => k.key === 'Tab' || k.target === 'board-svg'), `every key but Tab reached the board: ${JSON.stringify(keys.filter(k => k.target !== 'board-svg'))}`);
  } finally { p.done(); }
});

test('28. Keys that must do nothing: the player\'s keys during the AI\'s turn, letters typed in a select, a held arrow', async () => {
  const p = await open({ query: '' });   // the page's own pacing: the AI's turn takes a few seconds
  try {
    // What the AI's turn makes by itself: the same seeded game with every pause made at once.
    await p.eval('gammon.fast = true');
    await p.eval(fromStart(2, 7));
    await p.settle();
    const alone = await p.eval(LINE);
    assert.ok(alone.some(n => n.kind === 'play' && n.side === 2), 'the AI played its turn');
    await p.eval('gammon.fast = false');

    // Again with pacing, and the player's keys while the AI is at work, sent to the board.
    await p.eval(fromStart(2, 7));
    assert.equal((await p.state()).aiThinking, true, 'the AI is at work');
    await p.eval(`document.querySelector('#board svg.board-svg').focus()`);
    await p.burst(...['Enter', 'Space', 'd', 'Backspace'].map(k => keystroke(k)));
    const keys = await p.eval(`__keys.map(k => ({ key: k.key, aiThinking: k.aiThinking, target: k.target }))`);
    assert.deepEqual(keys, ['Enter', ' ', 'd', 'Backspace'].map(key => ({ key, aiThinking: true, target: 'board-svg' })),
      'each key reached the board while the AI was at work');
    await p.settle();
    assert.deepEqual(await p.eval(LINE), alone, 'the record is what the AI\'s turn alone makes: no roll, play, double or put-back of the player\'s');

    // The player's roll, a double in reach: letters typed into the AI strength select stay there.
    const s = await p.state();
    assert.ok(s.canRoll && s.canDouble && s.turn === 1, `the player may double: ${JSON.stringify(s)}`);
    const settings = () => p.eval('({ speak: gammon.settings.speak, shots: gammon.settings.show.shots, level: gammon.settings.level })');
    const was = await settings();
    await p.eval(`document.querySelector('#optLevel').focus()`);
    for (const k of ['d', 's', 'x']) await p.press(k);
    assert.equal(await p.eval('document.activeElement.id'), 'optLevel', 'the select kept the focus');
    assert.deepEqual(await p.eval('__keys.slice(-3).map(k => k.target)'), ['optLevel', 'optLevel', 'optLevel'], 'the letters went to the select');
    await p.settle();
    assert.deepEqual(await settings(), was, 'no speech toggled, no shots overlay toggled, the level the same');
    const after = await p.state();
    assert.equal(after.mustAnswer, false, 'no double offered');
    assert.deepEqual(after.cube, s.cube, 'the cube as it was');
    assert.deepEqual(await p.eval(LINE), alone, 'the record as it was');
    // The same letter on the page itself does act: x shows the shots (and again hides them).
    await p.eval('document.activeElement.blur()');
    await p.press('x');
    assert.equal(await p.eval('gammon.settings.show.shots'), !was.shots, 'x on the page toggles the shots overlay');
    await p.press('x');
    assert.equal(await p.eval('gammon.settings.show.shots'), was.shots);

    // At the start of the game, the board not focused: a held ArrowRight steps forward one position.
    await p.eval(`gammon.nav('first')`);
    await p.settle();
    const from = await p.eval(`(() => { const c = gammon.game.current, n = c.lastChild || c.children[0]; return { at: c.id, next: n && n.id, after: n && (n.lastChild || n.children[0] || {}).id }; })()`);
    assert.ok(from.next != null && from.after != null, `two positions ahead to step to: ${JSON.stringify(from)}`);
    assert.equal(await p.eval(`document.activeElement === document.body`), true, 'nothing has the focus');
    await p.press('ArrowRight', { hold: true });
    assert.deepEqual(await p.eval(`__keys.slice(-2).map(k => k.key + (k.repeat ? ' (repeat)' : ''))`), ['ArrowRight', 'ArrowRight (repeat)'], 'a press and its auto-repeat');
    await p.settle();
    assert.equal(await p.eval('gammon.game.current.id'), from.next, 'one position forward, not two');
  } finally { p.done(); }
});
