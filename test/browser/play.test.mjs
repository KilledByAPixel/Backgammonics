// Playing the page as a player does: the dice, a checker, a ring; rolls with
// one legal play or none; whole games with the cube off and on; and storage
// that never carries over from one test to the next.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openBrowser } from './page.mjs';

let browser;
before(async () => { browser = await openBrowser(); });
after(async () => { await browser.close(); });

// 25 counts in a side's own numbering (index 0 its 1-point, 24 the bar) from { index: count }.
const pts = o => { const a = Array(25).fill(0); for (const [i, n] of Object.entries(o)) a[+i] = n; return a; };
// Side 2 makes side 1's 18-point (its own 7-point) and side 1's 13-point (its own 12-point);
// the rest of it is on side 1's 21- to 23-points, out of the way of the 6-5 the tests roll.
const BLOCKS = pts({ 6: 2, 11: 2, 1: 4, 2: 4, 3: 3 });
const WHOLE_GAME_MS = 60000;

// The coach reads at Quick (0-ply), set through the page's own control, so it is saved as a player's choice is.
async function coachQuick(p) {
  await p.eval(`(() => { const e = document.querySelector('#optCoach'); e.value = 'quick'; e.dispatchEvent(new Event('change')); })()`);
  assert.equal(await p.eval('gammon.settings.coachDepth'), 'quick');
  assert.equal(JSON.parse((await p.storage())['backgammon.v1']).settings.coachDepth, 'quick', 'the setting is saved');
}

// The checkers in the position (board, bar, borne off) and the ones the board draws.
const CHECKERS = `(() => {
  const pos = gammon.game.current.pos, on = s => pos.pts[s].reduce((a, b) => a + b, 0);
  return { on1: on(1), on2: on(2), off1: pos.off(1), off2: pos.off(2),
    drawn: document.querySelectorAll('.l-checkers .checker, .l-checkers .borne').length };
})()`;
async function thirty(p, when) {
  const c = await p.eval(CHECKERS);
  assert.ok(c.on1 <= 15 && c.on2 <= 15, `${when}: no side has more than 15 checkers on the board: ${JSON.stringify(c)}`);
  assert.equal(c.on1 + c.off1 + c.on2 + c.off2, 30, `${when}: board, bar and borne off add up to 30`);
  assert.equal(c.drawn, 30, `${when}: the board draws 30 checkers: ${JSON.stringify(c)}`);
}

// What the board draws beside the checkers: the arrows of a play, the dice of a roll (a pair,
// or four for a double), and whether the dice to click are up (a pair of their own).
const LEFTOVERS = `(() => ({ arrows: document.querySelectorAll('.l-arrows .arrow').length,
  dice: document.querySelectorAll('.l-dice .die').length,
  rollable: document.querySelector('g.roll-dice').getAttribute('display') !== 'none' }))()`;

// Plays a seeded game to the end by clicks: the player takes every double and never offers one.
async function wholeGame(p) {
  const end = Date.now() + WHOLE_GAME_MS;
  let turns = 0, takes = 0;
  for (;;) {
    const s = await p.state();
    if (s.over) return { turns, takes };
    const left = end - Date.now();
    if (left <= 0) throw new Error(`the game did not finish in ${WHOLE_GAME_MS / 1000} s (${turns} turns); state: ${JSON.stringify(s)}`);
    if (s.mustAnswer) { takes++; assert.equal(await p.eval('gammon.take()'), true, 'the double is taken'); await p.settle({ ms: Math.min(20000, left) }); continue; }
    await p.playTurn({ ms: Math.min(20000, left) });
    await thirty(p, `after turn ${++turns}`);
  }
}

test('a turn by clicks only: the dice, a checker, a ring; the turn ends by itself and the AI replies', async () => {
  const p = await browser.open();
  try {
    await p.newGame({ human: 1, level: 3, cube: false, seed: 11 });
    if ((await p.state()).canRoll) { await p.clickDice(); await p.settle(); }
    // Whoever won the opening roll, get to the player's first choice (a few turns at most).
    for (let k = 0; (await p.state()).turn !== 1 || (await p.state()).phase !== 'play'; k++) {
      const s = await p.state();
      if (k >= 6) throw new Error(`no choice for the player after ${k} tries; state: ${JSON.stringify(s)}`);
      assert.ok(!s.over);
      if (s.canRoll) await p.clickDice();
      await p.settle();
    }
    const before = await p.eval('gammon.game.line().length');
    const s = await p.state();
    assert.ok(s.movable.length > 0, 'something is ringed as able to move');
    const play = (await p.legal())[0];
    for (const [from, to] of play.slots) { await p.click(from); await p.click(to); }
    await p.settle();
    const after = await p.state();
    assert.ok(await p.eval('gammon.game.line().length') > before + 1, 'the play and the AI\'s reply are on the record');
    assert.ok(after.over || after.turn === 1, 'it is the player\'s turn again');
    assert.equal(await p.eval(`gammon.game.line().find(n => n.kind === 'play' && n.side === 1 && n.parent.depth === ${before - 1}) ? 'played' : 'missing'`), 'played', 'the play made by the clicks is the player\'s');
  } finally { p.done(); }
});

test('the status line leads with whose turn, then what to do, and never shows notation', async () => {
  const p = await browser.open();
  try {
    await p.newGame({ human: 1, level: 3, cube: false, seed: 11 });
    assert.equal((await p.state()).phase, 'opening');
    assert.equal(await p.text('#message'), 'Click to roll and see who starts.', 'the opening roll');
    assert.equal(await p.eval(`document.querySelector('g.roll-dice .roll-label').textContent`), 'Click to roll', 'the button on the board');
    // Every text the status line takes, in the page: none may hold a slash (a play written 24/18).
    await p.eval(`(() => { const seen = window.__status = []; const el = document.querySelector('#message');
      new MutationObserver(() => seen.push(el.textContent)).observe(el, { childList: true, characterData: true, subtree: true });
      seen.push(el.textContent); })()`);
    let yours = 0;
    for (let k = 0; yours < 3; k++) {
      await p.settle();
      const s = await p.state();
      if (s.over) throw new Error('the game ended before three turns of the player');
      if (k >= 12) throw new Error(`three turns of the player took more than ${k} tries; state: ${JSON.stringify(s)}`);
      if (s.canRoll && s.turn === 1 && s.phase === 'roll') {
        assert.equal(await p.text('#message'), 'Your turn. Click to roll.', 'at the roll, the cube off');
        assert.equal(await p.text('#message .who'), 'Your turn.', 'the who is the bold part');
        // A redraw of the same text leaves the live region alone (it would be announced again if it were rebuilt).
        assert.equal(await p.eval(`(() => { const b = document.querySelector('#message .who'); gammon.render(); return b === document.querySelector('#message .who'); })()`), true, 'a redraw keeps the same text');
        await p.clickDice();
        await p.until(`(() => { const s = gammon.state(); return s.phase === 'play' && !s.rolling && s.turn === 1; })()`, 'the dice to land');
        if ((await p.legal()).length > 1) {
          assert.match(await p.text('#message'), /^Your turn\. Move \d and \d\.$|^Your turn\. Move double \d\.$/, 'after the roll: the dice, in words');
          assert.equal(await p.text('#message .who'), 'Your turn.');
        }
        yours++;
      }
      await p.playTurn();
    }
    await p.settle();
    const seen = await p.eval('window.__status');
    assert.ok(seen.length > 5, `the line was drawn many times: ${seen.length}`);
    assert.ok(seen.every(t => !t.includes('/')), `no notation in the status line: ${JSON.stringify(seen.filter(t => t.includes('/')))}`);
    assert.ok(seen.some(t => t.startsWith("AI's turn.")), `the AI's turn is led by its name: ${JSON.stringify(seen)}`);
    assert.ok(seen.every(t => !t.includes('Take back')), 'no standing Take back tail');
  } finally { p.done(); }
});

test('the status line at earlier positions says what stood there, nothing happening now', async () => {
  await browser.withPage({}, async p => {
    await p.newGame({ human: 1, level: 3, cube: false, seed: 11 });
    for (let k = 0; k < 2; k++) { await p.settle(); await p.playTurn(); }
    await p.settle();
    // Stepping back from the player's roll (seed 11: the AI opened, the player replied, the AI played again).
    const lines = [];
    for (let k = 0; k < 6; k++) {
      await p.eval(`gammon.nav('prev')`);
      await p.settle();
      lines.push([await p.text('#message'), await p.count('#message .who')]);
    }
    assert.deepEqual(lines, [
      ['Earlier position · AI to move 3 and 2.', 0],
      ['Earlier position · AI to roll.', 0],
      ['Earlier position · You to move 1 and 6.', 0],
      ['Earlier position · You to roll.', 0],
      ['Earlier position · AI to move 1 and 2.', 0],
      ['Earlier position · The start of the game.', 0],
    ], 'still forms, no bold lead');
    await p.eval(`gammon.nav('last')`);
    await p.settle();
    assert.equal(await p.text('#message'), 'Your turn. Click to roll.', 'back at the end: the live line');
    assert.equal(await p.text('#message .who'), 'Your turn.');
  });
});

test('while the AI weighs the player\'s double, the line says the double, not the AI moving', async () => {
  await browser.withPage({}, async p => {
    // A race with every checker home, the player far ahead and to roll (cube.test.mjs test 13's position).
    const pts = o => { const a = Array(25).fill(0); for (const [i, n] of Object.entries(o)) a[+i] = n; return a; };
    const position = { pts1: pts({ 0: 2, 1: 2, 2: 3, 3: 3, 4: 3, 5: 2 }), pts2: pts({ 1: 1, 2: 2, 3: 3, 4: 3, 5: 6 }), turn: 1, cube: { value: 1, owner: 0 }, human: 1, level: 7, seed: 13 };
    await p.eval(`gammon.setPosition(${JSON.stringify(position)})`);
    await p.settle();
    // Every text of the line from the double until the AI has answered, with its bold part, read in the page.
    await p.eval(`(() => { const seen = window.__answer = []; const el = document.querySelector('#message');
      new MutationObserver(() => seen.push({ text: el.textContent, who: (el.querySelector('.who') || {}).textContent || null, thinking: gammon.state().aiThinking }))
        .observe(el, { childList: true, characterData: true, subtree: true });
      return gammon.double(); })()`);
    await p.settle();
    const seen = await p.eval('window.__answer');
    const weighing = seen.filter(x => x.thinking);
    assert.ok(weighing.length > 0, `the line was drawn while the AI weighed the double: ${JSON.stringify(seen)}`);
    assert.ok(weighing.every(x => x.text === 'You doubled. AI to take or pass.' && x.who === 'You doubled.'), `the double, while the AI weighs it: ${JSON.stringify(weighing)}`);
    assert.ok(seen.every(x => !x.text.startsWith("AI's turn.")), `never the AI moving: ${JSON.stringify(seen)}`);
  });
});

test('the turn line under the controls: who rolled what below Strong, with the play in notation only at Strong', async () => {
  const p = await browser.open();
  try {
    await p.newGame({ human: 1, level: 3, cube: false, seed: 11 });
    for (let k = 0; k < 2; k++) { await p.settle(); await p.playTurn(); }
    await p.settle();
    const line = await p.text('#moveLabel');
    assert.match(line, /^Turn \d+ · (You|AI) rolled /, 'after the first turns: who rolled what');
    assert.ok(!line.includes('/'), `no notation in the turn line: ${line}`);
    // Every play on the record with a checker moved, read at each level.
    const read = level => p.eval(`(() => {
      gammon.settings.coachFor = '${level}';
      const out = gammon.game.line().filter(n => n.kind === 'play' && n.steps.length).map(n => { gammon.goTo(n); return document.querySelector('#moveLabel').textContent; });
      return out;
    })()`);
    const club = await read('club');
    assert.ok(club.length >= 2, 'plays to read');
    assert.ok(club.every(t => /^Turn \d+ · (You|AI) rolled (\d and \d|double \d)$/.test(t)), `words below Strong: ${JSON.stringify(club)}`);
    const strong = await read('strong');
    assert.ok(strong.every(t => /^Turn \d+ · (You|AI) (\d and \d|double \d): .*\d\/(\d+|off)/.test(t)), `notation at Strong, the dice still in words: ${JSON.stringify(strong)}`);
  } finally { p.done(); }
});

test('study mode: while "AI move" plays a side, the line names that side, never undefined', async () => {
  const p = await browser.open();
  try {
    await p.newGame({ human: 0, level: 3, cube: false, seed: 11 });
    await p.clickDice();   // the opening roll
    await p.settle();
    const s = await p.state();
    assert.ok(s.canRoll || s.phase === 'play', `a side has something to do: ${JSON.stringify(s)}`);
    const side = s.turn === 1 ? 'Light' : 'Dark';
    // Read in the page: every text of the line from the press until the AI has finished.
    await p.eval(`(() => { const seen = window.__study = []; const el = document.querySelector('#message');
      new MutationObserver(() => seen.push({ text: el.textContent, who: (el.querySelector('.who') || {}).textContent })).observe(el, { childList: true, characterData: true, subtree: true });
      window.__pressed = gammon.aiMove(true); })()`);
    await p.settle();
    const seen = await p.eval('window.__study');
    const led = seen.filter(x => /^(Rolling|Moving)…/.test((x.text || '').replace(/^.*?turn. /, '')) || /turn. (Rolling|Moving)…$/.test(x.text));
    assert.ok(led.length > 0, `the line showed the AI at work: ${JSON.stringify(seen)}`);
    assert.ok(led.every(x => x.who === `${side}'s turn.`), `the bold part names ${side}: ${JSON.stringify(led)}`);
    assert.ok(seen.every(x => !/undefined/.test(x.text)), 'nothing reads undefined');
  } finally { p.done(); }
});

test('one destination waits for the click: the checker moves only when its ring is clicked', async () => {
  const p = await browser.open();
  try {
    // Side 1: one checker on its 24-point, one on its 10-point, the rest home. With 6-5 the
    // back checker's 6 lands on the blocked 18-point and its 5 then 6 on the blocked 13-point:
    // its one destination is the 19-point.
    await p.eval(`gammon.setPosition(${JSON.stringify({ pts1: pts({ 23: 1, 9: 1, 5: 5, 4: 4, 3: 4 }), pts2: BLOCKS, turn: 1, cube: false, human: 1, level: 0, seed: 5 })})`);
    await p.settle();
    assert.equal(await p.eval('gammon.roll(6, 5)'), true);
    await p.settle();
    const plays = await p.legal();
    assert.ok(plays.length > 1, 'the roll is the player\'s to choose: ' + plays.map(x => x.text).join(', '));
    assert.ok(plays.some(x => x.slots.some(([f, t]) => f === 23 && t === 18)), 'the back checker can go to the 19-point');
    assert.ok(plays.every(x => x.slots.every(([f, t]) => f !== 23 || t === 18)), 'and nowhere else');

    await p.click(23);
    assert.equal((await p.state()).steps, '', 'nothing has moved');
    assert.equal(await p.count('.l-targets .target'), 1, 'one ring');
    assert.equal(await p.count('.l-targets .selected'), 1, 'the checker is picked up');
    assert.equal(await p.count('.l-checkers .checker[data-at="23"]'), 1, 'the checker is still on the 24-point');
    assert.equal(await p.count('.l-checkers .checker[data-at="18"]'), 0);

    await p.click(18);
    assert.equal((await p.state()).steps, '24/19', 'the step is made');
    assert.equal(await p.count('.l-checkers .checker[data-at="23"]'), 0, 'the checker has left the 24-point');
    assert.equal(await p.count('.l-checkers .checker[data-at="18"]'), 1, 'for the 19-point');
    assert.equal(await p.eval('gammon.game.current.phase'), 'play', 'the turn goes on: the 6 is still to play');
  } finally { p.done(); }
});

test('one legal play plays itself, after the page says so', async () => {
  const p = await browser.open({ query: '' });   // the page's own pauses: "Only one play" is shown for a while
  try {
    // Side 1: one checker back, the rest on its 1- to 3-points, which can't bear off while it is out.
    // With 6-5 only the back checker moves, by the 5: 24/19.
    await p.eval(`gammon.setPosition(${JSON.stringify({ pts1: pts({ 23: 1, 0: 5, 1: 5, 2: 4 }), pts2: BLOCKS, turn: 1, cube: false, human: 1, level: 0, seed: 5 })})`);
    await p.settle();
    const rollNode = await p.eval('gammon.game.current.id');
    assert.equal(await p.eval('gammon.roll(6, 5)'), true);
    const pending = await p.until(`(() => { const s = gammon.state(); return s.phase === 'play' && !s.rolling
      && { text: document.querySelector('#message').textContent, steps: s.steps, playing: gammon.game.current.parent.id === ${rollNode} }; })()`, 'the dice to land');
    assert.equal(pending.playing, true, 'the roll is on the record and nothing played yet');
    assert.equal(pending.text, 'Your turn. Only one move is possible; it is made for you.');
    assert.equal(pending.steps, '24/19', 'the play is on the board, not yet made');
    const legal = await p.legal();
    assert.equal(legal.length, 1, 'the roll has one legal play');

    await p.settle();
    const made = await p.eval(`(() => { const n = gammon.game.line().find(n => n.kind === 'play' && n.side === 1);
      return n && n.steps.map(s => s.from + '/' + s.to).join(' '); })()`);
    assert.equal(made, '23/18', 'the play node is on the record');
  } finally { p.done(); }
});

test('no legal play passes by itself, twice running', async () => {
  const p = await browser.open();
  try {
    // Both sides have a checker on the bar against a closed board: no roll can be played.
    const closed = pts({ 24: 1, 0: 4, 1: 2, 2: 2, 3: 2, 4: 2, 5: 2 });
    await p.eval(`gammon.setPosition(${JSON.stringify({ pts1: closed, pts2: closed, turn: 1, cube: false, human: 1, level: 0, seed: 3 })})`);
    await p.settle();
    const passes = () => p.eval(`gammon.game.line().filter(n => n.kind === 'play' && n.side === 1 && n.steps.length === 0).length`);
    for (const [round, dice] of [[1, [6, 5]], [2, [4, 2]]]) {
      const s = await p.state();
      assert.ok(s.canRoll && s.turn === 1, `round ${round}: the player is to roll`);
      // Read in the same script as the roll: with ?fast the pass follows a moment later.
      const said = await p.eval(`(() => { const ok = gammon.roll(${dice}); return { ok, text: document.querySelector('#message').textContent }; })()`);
      assert.equal(said.ok, true);
      assert.equal(said.text, `Your turn. ${dice[0]} and ${dice[1]}: no move is possible.`, `round ${round}: the status line says so, with this round's dice`);
      await p.settle();
      assert.equal(await passes(), round, `round ${round}: a play node with no steps, made without a click`);
      assert.equal(await p.eval(`gammon.game.line().filter(n => n.kind === 'play' && n.side === 2 && n.steps.length === 0).length`), round, `round ${round}: the AI passed too`);
    }
    const s = await p.state();
    assert.ok(s.canRoll && s.turn === 1 && !s.over, 'the player is to roll again');
  } finally { p.done(); }
});

test('the status line says a checker must come in, then that bearing off is open', async () => {
  // Side 1 has a checker on the bar; side 2 leaves side 1's 21- and 20-points (its own 2- and 3-points) open.
  const hit = pts({ 24: 1, 23: 1, 12: 5, 7: 3, 5: 5 });
  const open = pts({ 5: 5, 7: 3, 12: 5, 23: 2 });
  const closed = pts({ 0: 2, 1: 2, 2: 2, 3: 2, 4: 2, 5: 2, 12: 3 });     // side 1's 18- to 23-points held
  const home = pts({ 0: 3, 1: 3, 2: 3, 3: 2, 4: 2, 5: 2 });             // all 15 home, none off
  const away = pts({ 17: 2, 12: 5, 7: 3, 5: 5 });                         // none on side 1's home points
  const at = (pts1, pts2, turn = 1) => `gammon.setPosition(${JSON.stringify({ pts1, pts2, turn, cube: false, human: 1, level: 2, seed: 7 })})`;
  await browser.withPage({}, async p => {
    // On the bar: the line says so; once the checker is in, it no longer does.
    await p.eval(at(hit, open));
    await p.settle();
    // A checker clicked before the roll: the line points at the button on the board, not at dice.
    await p.eval('gammon.step(12)');
    assert.equal(await p.text('#message'), 'Click to roll first.', 'a click before the roll');
    assert.equal(await p.eval('gammon.roll(4, 3)'), true);
    await p.settle();
    assert.equal(await p.text('#message'), 'Your turn. One of your checkers was hit. Bring it back in first: move 4 and 3.');
    const first = (await p.legal())[0], [from, to] = first.slots[0];
    assert.equal(from, 'bar1', 'the first step comes in from the bar');
    await p.eval(`gammon.step(${JSON.stringify(from)})`);
    await p.eval(`gammon.step(${JSON.stringify(to)})`);
    assert.deepEqual((await p.state()).steps, first.after[0], 'one step made, one to go');
    assert.equal(await p.text('#message'), 'Your turn. Move 4 and 3.', 'the checker is in');

    // On the bar against a closed board: the no-move line wins (read in the same script: with ?fast the pass follows).
    await p.eval(at(hit, closed));
    await p.settle();
    const said = await p.eval(`(() => { const ok = gammon.roll(4, 3); return { ok, text: document.querySelector('#message').textContent }; })()`);
    assert.equal(said.ok, true);
    assert.equal(said.text, 'Your turn. 4 and 3: no move is possible.');

    // All home, none off: bearing off is open. One off already: the plain line.
    await p.eval(at(home, away));
    await p.settle();
    assert.equal(await p.eval('gammon.roll(4, 3)'), true);
    await p.settle();
    assert.equal(await p.text('#message'), 'Your turn. All your checkers are home. You can bear them off now: move 4 and 3.');
    await p.eval(at(pts({ 0: 2, 1: 3, 2: 3, 3: 2, 4: 2, 5: 2 }), away));
    await p.settle();
    assert.equal(await p.eval('gammon.roll(4, 3)'), true);
    await p.settle();
    assert.equal(await p.text('#message'), 'Your turn. Move 4 and 3.', 'one checker already off');

    // The AI on the bar on its turn: no line about hit checkers, whatever it shows while it plays.
    await p.eval(`(() => { const seen = window.__lines = []; const el = document.querySelector('#message');
      new MutationObserver(() => seen.push(el.textContent)).observe(el, { childList: true, characterData: true, subtree: true });
      ${at(open, hit, 2)}; seen.push(el.textContent); })()`);
    await p.settle();
    const lines = await p.eval('window.__lines');
    assert.ok(lines.length > 0 && lines.every(t => !/hit|bear them off/.test(t)), `nothing about the AI's checkers: ${JSON.stringify(lines)}`);
  });
});

test('a whole seeded game by clicks, cube off: 30 checkers after every turn, and a winner at the end', async () => {
  const p = await browser.open();
  try {
    await coachQuick(p);
    await p.newGame({ human: 1, level: 2, cube: false, seed: 11 });
    const { turns } = await wholeGame(p);
    const s = await p.state();
    assert.ok(s.over && s.result, `the game is over after ${turns} turns`);
    assert.equal(s.cube, null, 'no cube in the game');
    assert.equal(await p.visible('#scorePanel'), true, 'the score panel shows');
    assert.match(await p.text('#scorePanel'), s.result.winner === 1 ? /You win/ : /The AI wins/, 'and names the winner');
    // A finished game is not "now": nobody waits to roll, and the last play keeps its arrows and dice.
    const left = await p.eval(LEFTOVERS);
    assert.ok(left.arrows > 0 && left.dice > 0, `the last play's arrows and dice stay on the finished board: ${JSON.stringify(left)}`);
  } finally { p.done(); }
});

// Turns until the AI has just moved checkers (a pass leaves no arrows), the player to roll.
const AI_MOVED = `(n => n.kind === 'play' && n.side === 2 && n.steps.length > 0)(gammon.game.current)`;
async function untilAIMoved(p) {
  for (let k = 0; !(await p.eval(AI_MOVED)); k++) {
    assert.ok(k < 6, 'the AI has moved within six turns');
    await p.playTurn();
  }
}

test('after the AI\'s move its arrows stay until I roll; its dice do not, and the button is up', async () => {
  await browser.withPage({}, async p => {
    await p.newGame({ human: 1, level: 3, cube: false, seed: 11 });
    await untilAIMoved(p);
    const s = await p.state();
    assert.ok(s.canRoll && s.turn === 1 && !s.over, 'the player is to roll');
    assert.equal(s.lingering, true, 'the AI\'s arrows are up');
    assert.equal(s.shownDice, null, 'no roll is shown as played');
    const left = await p.eval(LEFTOVERS);
    assert.ok(left.arrows > 0 && left.dice === 0 && left.rollable, `the AI's arrows, no dice of its, the button: ${JSON.stringify(left)}`);
    // The roll clears them.
    await p.clickDice();
    await p.settle();
    assert.equal((await p.state()).lingering, false);
    assert.equal((await p.eval(LEFTOVERS)).arrows, 0, 'my roll cleared the AI\'s arrows');
  });
});

test('"Roll for me" rolls with the cube in play; the AI\'s arrows then stay until my first checker moves', async () => {
  await browser.withPage({}, async p => {
    await p.newGame({ human: 1, level: 3, cube: true, seed: 11 });
    await untilAIMoved(p);
    assert.equal((await p.state()).canDouble, true, 'the player may double here');
    await p.eval(`(() => { const e = document.querySelector('#optAutoRoll'); e.checked = true; e.dispatchEvent(new Event('change')); })()`);
    await p.settle();
    const s = await p.state();
    assert.ok(s.phase === 'play' && s.turn === 1 && s.dice, `the dice rolled by themselves: ${JSON.stringify(s)}`);
    assert.equal(s.lingering, true, 'the AI\'s arrows stay through the roll');
    assert.ok((await p.eval(LEFTOVERS)).arrows > 0);
    const [from, to] = (await p.legal())[0].slots[0];
    await p.click(from);
    await p.click(to);
    assert.equal((await p.state()).lingering, false, 'my first checker moved: the AI\'s arrows are gone');
  });
});

test('with "Roll for me" on, a countdown: "Rolling in 3", 2, 1, and a click on it rolls at once', async () => {
  // With the page's own pauses: the countdown is a second a number.
  await browser.withPage({ query: '' }, async p => {
    await p.eval(`(() => { const e = document.querySelector('#optAutoRoll'); e.checked = true; e.dispatchEvent(new Event('change')); })()`);
    const READ = `(() => { const t = document.querySelector('g.roll-dice .roll-label');
      return { label: t.textContent, line: document.querySelector('#message').textContent, phase: gammon.state().phase,
        room: +document.querySelector('g.roll-dice .roll-pill').getAttribute('width') - t.getComputedTextLength() }; })()`;
    await p.eval(`gammon.newGame({ human: 1, level: 3, cube: true, seed: 11 })`);
    const three = await p.eval(READ);
    assert.deepEqual({ label: three.label, line: three.line }, { label: 'Rolling in 3', line: 'Rolling for you in 3…' });
    assert.ok(three.room >= 40, `the words fit inside the pill with room to spare: ${three.room}`);
    const two = await p.until(`(s => s.label === 'Rolling in 2' && s)(${READ})`, 'the count to reach 2');
    assert.equal(two.line, 'Rolling for you in 2…');
    assert.equal(two.phase, 'opening', 'not rolled yet');
    // A click on the button rolls now, without waiting for the count.
    await p.clickDice();
    const s = await p.state();
    assert.ok(s.rolling || s.phase !== 'opening', `the click rolled at once: ${JSON.stringify(s)}`);
    await p.settle();
  });
});

const autoRollOn = on => `(() => { const e = document.querySelector('#optAutoRoll'); e.checked = ${on}; e.dispatchEvent(new Event('change')); })()`;
const sleep = ms => `new Promise(r => setTimeout(r, ${ms}))`;

test('during the countdown: a click on a checker leaves the count going; New game pauses it, and a cancel starts it again', async () => {
  await browser.withPage({ query: '' }, async p => {
    await p.eval(autoRollOn(true));
    await p.eval(`gammon.newGame({ human: 1, level: 3, cube: true, seed: 11 })`);
    // A checker clicked at "Rolling in 3": the line keeps counting.
    await p.click(12);
    await p.until(`document.querySelector('#message').textContent === 'Rolling for you in 2…'`, 'the line to count on to 2');
    // New game: the count stops while the dialog is open.
    await p.eval(`gammon.newGame({ human: 1, level: 3, cube: true, seed: 11 })`);
    await p.eval(`document.querySelector('#btnNew').click()`);
    await p.eval(sleep(3600), { awaitPromise: true });
    assert.equal((await p.state()).phase, 'opening', 'nothing rolled behind the dialog');
    await p.eval(`(d => { d.returnValue = ''; d.close(); })(document.querySelector('#newGameDlg'))`);
    assert.equal(await p.eval(`document.querySelector('g.roll-dice .roll-label').textContent`), 'Rolling in 3', 'cancelled: the count starts again');
    await p.until(`gammon.state().phase !== 'opening'`, 'the roll after the count');
    await p.settle();
  });
});

test('a roll taken back is the present: no "Earlier position", no AI dice; "Roll for me" does not roll it again; a double in the count', async () => {
  await browser.withPage({}, async p => {
    await p.newGame({ human: 1, level: 3, cube: true, seed: 11 });
    await untilAIMoved(p);
    const at = await p.eval('gammon.game.current.id');
    // In the count, with the cube in reach: the line says so, and a double is made there.
    const counted = await p.eval(`(() => { ${autoRollOn(true)}; return { line: document.querySelector('#message').textContent,
      label: document.querySelector('g.roll-dice .roll-label').textContent }; })()`);
    assert.deepEqual(counted, { line: 'Your turn. Rolling for you in 3, or double first.', label: 'Rolling in 3' });
    await p.settle();
    assert.equal((await p.state()).phase, 'play', 'it rolled');
    // Take back: the same roll point, as the present.
    assert.equal(await p.eval('gammon.takeBack()'), true);
    await p.settle();
    assert.equal(await p.eval('gammon.game.current.id'), at, 'back at the roll');
    const s = await p.state();
    assert.equal(s.phase, 'roll', '"Roll for me" does not roll a position gone back to');
    assert.equal(await p.text('#message'), 'Your turn. Click to roll, or double first.');
    const left = await p.eval(LEFTOVERS);
    assert.ok(left.arrows > 0 && left.dice === 0 && left.rollable, `the AI's arrows, no dice: ${JSON.stringify(left)}`);
    await p.eval(autoRollOn(false));
    assert.equal(await p.eval('gammon.double()'), true, 'a double from here');
    await p.settle();
  });
});

test('the roll button lights blue under the mouse, and says "Tap to roll" once the screen is touched', async () => {
  await browser.withPage({}, async p => {
    const label = () => p.eval(`document.querySelector('g.roll-dice .roll-label').textContent`);
    const ring = () => p.eval(`getComputedStyle(document.querySelector('g.roll-dice .roll-hit')).stroke`);
    assert.equal(await label(), 'Click to roll');
    const before = await ring();
    assert.notEqual(before, 'rgb(116, 192, 252)', 'no blue ring before the mouse comes');
    const at = await p.point('g.roll-dice .roll-hit');
    await p.burst([['Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y }]]);
    assert.equal(await ring(), 'rgb(116, 192, 252)', `the blue ring under the mouse (was ${before})`);
    // A finger on the page (on the status line, which does nothing): from now on, "Tap".
    await p.tap('#message');
    assert.equal(await label(), 'Tap to roll');
    assert.equal(await p.text('#message'), 'Tap to roll and see who starts.');
  });
});

test('a whole seeded game by clicks, cube on: every double taken, the score adds the game\'s points once', async () => {
  const p = await browser.open();
  try {
    await coachQuick(p);
    // Seed 48, not the plan's 44: in seed 44's game the AI never doubles (seeds 44 to 55 tried; 47, 48, 50 and 52 double once).
    await p.newGame({ human: 1, level: 2, cube: true, seed: 48 });
    const { takes } = await wholeGame(p);
    const s = await p.state();
    assert.ok(s.over && s.result, 'the game is over');
    assert.ok(takes >= 1, 'the AI doubled and the player took');
    assert.equal(s.result.cube, 2 ** takes, 'the cube went up once for each take');
    assert.equal(s.score.you + s.score.ai, s.result.points, 'the score is the game\'s points');
    assert.equal(s.result.winner === 1 ? s.score.you : s.score.ai, s.result.points, 'to the winner');
    assert.equal(await p.text('#score'), `You ${s.score.you} · AI ${s.score.ai}`, 'the header shows the same');
    assert.equal(await p.eval('gammon.game.root.scored'), true, 'the game is marked as counted');
  } finally { p.done(); }
});

test('storage does not carry over: a turn played, then a fresh page holds no trace of it', async () => {
  const p = await browser.open();
  try {
    await p.newGame({ human: 1, level: 0, cube: false, seed: 11 });
    for (let k = 0; !(await p.eval(`gammon.game.line().some(n => n.kind === 'play' && n.side === 1)`)); k++) {
      assert.ok(k < 4, 'the player has played within four turns');
      await p.playTurn();
    }
    const kept = await p.storage();
    assert.ok(JSON.parse(kept['backgammon.v1']).path.length > 0, 'this page saved the game it played');
    assert.equal(kept['backgammon.score.v1'], undefined, 'and scored nothing');
  } finally { p.done(); }

  const q = await browser.open();
  try {
    const st = await q.storage();
    assert.deepEqual(Object.keys(st).filter(k => k !== 'backgammon.v1'), [], 'nothing but the page\'s own new save: ' + Object.keys(st).join(', '));
    if (st['backgammon.v1']) assert.deepEqual(JSON.parse(st['backgammon.v1']).path, [], 'which is a game not yet started');
    assert.equal(await q.eval('gammon.game.line().length'), 1, 'the game on the page has not started');
    assert.equal((await q.state()).phase, 'opening');
    assert.equal(await q.text('#score'), 'You 0 · AI 0');
  } finally { q.done(); }
});

test('storage given to open() is what the page starts with: the score in the header', async () => {
  const p = await browser.open({ storage: { 'backgammon.score.v1': '{"you":3,"ai":1}' } });
  try {
    assert.equal(await p.text('#score'), 'You 3 · AI 1');
    assert.deepEqual((await p.state()).score, { you: 3, ai: 1 });
  } finally { p.done(); }
});
