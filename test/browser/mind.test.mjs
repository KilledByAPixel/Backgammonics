// Changing your mind, and the dice: Backspace in the pause before the turn
// ends, Take back after it and during the AI's turn, a new game in the middle
// of things, the dice in the air, and inputs that arrive twice. These are the
// page's asynchronous paths, so most tests run with its own pauses (no ?fast)
// and wait on conditions; "nothing arrives late" is real time passing, as a
// condition with a deadline, and then the same record and state.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openBrowser, mouseClick, keystroke, DICE } from './page.mjs';
import { waitFor } from './chrome.mjs';

let browser;
before(async () => { browser = await openBrowser(); });
after(async () => { await browser.close(); });

const PACED = { query: '' };   // the page's own pauses: the roll effect, the end of turn, the AI's steps
// Long enough for anything cancelled to have arrived, were it still on its way: the AI's
// whole turn by the page's pacing (src/app.js PACE.aiRoll 450 + src/page/dice-roll.js ROLL.ms 500 + 4 * PACE.aiStep
// 420 + 500 to spare, about 3.1 s), rounded up.
const LATE_MS = 3500;

// 25 counts in a side's own numbering (index 0 its 1-point, 24 the bar) from { index: count }.
const pts = o => { const a = Array(25).fill(0); for (const [i, n] of Object.entries(o)) a[+i] = n; return a; };
const START = pts({ 5: 5, 7: 3, 12: 5, 23: 2 });
// The player (side 1) to roll from the starting position: every roll there has a choice of plays.
const startPosition = seed => `gammon.setPosition(${JSON.stringify({ pts1: START, pts2: START, turn: 1, cube: false, human: 1, level: 5, seed })})`;
// The dice seed 5 gives there, rolled once by the hook: a roll made twice over would draw again and differ.
async function oneRoll(p) {
  await p.eval(startPosition(5));
  await p.settle();
  assert.equal(await p.eval('gammon.roll()'), true);
  await p.settle();
  const { dice } = await p.state();
  assert.ok(dice, 'the reference roll is made');
  return dice;
}

// Installed on each page. __snap(): what the tests compare (the record's size, where it
// stands, the turn, the checkers and arrows the board draws, whether the previous play's
// arrows are lingering, the sounds played so far); __keys and
// __clicks: __snap() at the moment each key and click arrived, taken on the window in the
// capture phase, before any handler of the page's own; __sounds: every sound effect played
// (gammon.sounds are the page's own), with the node current at the time. A late AI step
// is heard even when it is not drawn: the board draws the AI's checkers in flight only
// on the AI's own roll node.
const PROBE = `(() => {
  window.__byId = id => { let f = null; const walk = n => { if (n.id === id) f = n; n.children.forEach(walk); }; walk(gammon.game.root); return f; };
  window.__snap = () => {
    let nodes = 0; const walk = n => { nodes++; n.children.forEach(walk); }; walk(gammon.game.root);
    const s = gammon.state(), c = gammon.game.current;
    return { nodes, at: c.id, kind: c.kind, side: c.side, children: c.children.length, phase: s.phase, turn: s.turn, dice: s.dice,
      steps: s.steps, canRoll: s.canRoll, canDone: s.canDone, rolling: s.rolling, aiThinking: s.aiThinking, movable: s.movable, over: s.over, lingering: s.lingering,
      arrows: document.querySelectorAll('.l-arrows .arrow').length,
      board: [...document.querySelectorAll('.l-checkers .checker, .l-checkers .borne')].map(e => e.getAttribute('class') + '@' + e.getAttribute('data-at')).sort().join(' '),
      sounds: __sounds.length };
  };
  window.__sounds = [];
  for (const [name, sound] of Object.entries(gammon.sounds)) {
    const play = sound.play.bind(sound);
    sound.play = (...a) => { __sounds.push({ name, pitch: a[1], node: gammon.game.current.id }); return play(...a); };
  }
  window.__keys = []; window.__clicks = [];
  addEventListener('keydown', e => __keys.push({ key: e.key, repeat: e.repeat, ...__snap() }), true);
  addEventListener('click', () => __clicks.push(__snap()), true);
  return true;
})()`;
async function open(opts) {
  const p = await browser.open(opts);
  assert.equal(await p.eval(PROBE), true);
  return p;
}
const snap = p => p.eval('__snap()');
const children = (p, id) => p.eval(`__byId(${id}).children.map(c => ({ kind: c.kind, side: c.side }))`);

// Real time passing, as a condition with a deadline (never a bare sleep).
function pass(ms) {
  const t0 = Date.now();
  return waitFor(() => Date.now() >= t0 + ms, `${ms / 1000} s to pass`, { ms: ms + 2500 });
}

// From a new game to the player's first choice: rolls by the dice until it is the player's
// turn with checkers to move (a few turns at most).
async function toMyChoice(p) {
  for (let k = 0; ; k++) {
    await p.settle();
    const s = await snap(p);
    if (s.turn === 1 && s.phase === 'play' && s.movable.length) return s;
    if (k >= 6 || s.over) throw new Error(`no choice for the player after ${k} rolls; state: ${JSON.stringify(s)}`);
    if (s.canRoll) await p.clickDice();
  }
}
// A play made by clicks, a checker and then its ring for each step, without waiting after.
async function clickPlay(p, play) {
  for (const [from, to] of play.slots) { await p.click(from); await p.click(to); }
}
// The player's roll of the noted node is on the board again, nothing moved, and the record holds `nodes` nodes.
async function backAtMyRoll(p, mine, nodes, when) {
  const s = await snap(p);
  assert.equal(s.at, mine.at, `${when}: back at the player's roll`);
  assert.equal(s.phase, 'play', when);
  assert.equal(s.turn, 1, when);
  assert.deepEqual(s.dice, mine.dice, `${when}: the same dice`);
  assert.equal(s.steps, '', `${when}: nothing moved`);
  assert.ok(!s.rolling && !s.aiThinking, `${when}: no dice in the air, no AI at work`);
  assert.ok(s.movable.length > 0, `${when}: the checkers that can move are ringed`);
  assert.equal(s.nodes, nodes, `${when}: the record gained no node`);
  return s;
}
// Nothing arrives late: LATE_MS of real time, then the same record and state.
async function nothingLate(p, then, when) {
  await pass(LATE_MS);
  assert.deepEqual(await snap(p), then, `${when}: ${LATE_MS / 1000} s later the record and state are as they were`);
}

// An input sent from here must land in a moment of the page's own that a test cannot make
// longer without changing the game (the dice in the air, 0.5 s; the AI's checkers on their
// way): the moment is waited for in the page (p.when), the input sent at once, and the probe
// says what the page was doing when it arrived. A busy machine can still make it arrive
// late: that is a missed window, not a fault, and the test tries once more with a fresh
// game (twice()); a second miss fails it, saying so.
class MissedWindow extends Error {}
function inWindow(ok, what, seen) {
  if (!ok) throw new MissedWindow(`missed the window: ${what} (the page when it arrived: ${JSON.stringify(seen)})`);
}
async function twice(t, attempt) {
  try {
    return await attempt();
  } catch (e) {
    if (!(e instanceof MissedWindow)) throw e;
    t.diagnostic(`${e.message}; once more, with a fresh game`);
  }
  try {
    return await attempt();
  } catch (e) {
    if (e instanceof MissedWindow) e.message += ' (the second try, with a fresh game, missed it too)';
    throw e;
  }
}
// A wait armed before the input that starts what it waits for; awaited afterwards (a
// rejection in between is not left unhandled: the await still throws it).
const armed = promise => { promise.catch(() => {}); return promise; };

test('7. Backspace in the pause after the last checker calls off the end of the turn; held, it puts back one checker', async () => {
  const p = await open(PACED);
  try {
    await p.newGame({ human: 1, level: 5, cube: false, seed: 5 });
    const mine = await toMyChoice(p);
    const play = (await p.legal()).find(x => x.slots.length >= 2);
    assert.ok(play, 'seed 5: the player\'s roll has a play of two steps or more');
    await clickPlay(p, { slots: play.slots.slice(0, -1) });
    // The last checker's two clicks, then Backspace held, in one burst: the key must land in the 350 ms pause.
    const [lastFrom, lastTo] = play.slots.at(-1);
    await p.click(lastFrom);
    const ring = await p.point(`rect.hit[data-slot="${lastTo}"]`);
    await p.burst(mouseClick(ring), keystroke('Backspace', { hold: true }));
    const keys = await p.eval(`__keys.filter(k => k.key === 'Backspace')`);
    assert.deepEqual(keys.map(k => k.repeat), [false, true], 'Backspace held: a press and its repeat');
    assert.ok(keys[0].canDone && keys[0].children === 0, `the key came in the pause: the turn complete, not yet made (${JSON.stringify(keys[0])})`);

    await p.settle();
    const s = await snap(p);
    assert.equal(s.at, mine.at, 'still at the player\'s roll');
    assert.equal(s.children, 0, 'no play node was added');
    assert.equal(s.steps, play.after[play.after.length - 2], 'the play less its last checker is on the board: the held key put back one');
    assert.ok(s.movable.length > 0 && await p.count('circle.movable') > 0, 'the movable rings are back');

    // The last checker again, and this time the turn ends by itself.
    const [from, to] = play.slots.at(-1);
    await p.click(from); await p.click(to);
    await p.settle();
    const made = await children(p, mine.at);
    assert.deepEqual(made, [{ kind: 'play', side: 1 }], 'one play node, the player\'s');
  } finally { p.done(); }
});

test('8. Take back after the turn ended returns to the same dice; another play there is a second branch; a held u goes back once', async () => {
  const p = await open();
  try {
    await p.newGame({ human: 1, level: 5, cube: false, seed: 5 });
    const mine = await toMyChoice(p);
    const plays = await p.legal();
    assert.ok(plays.length >= 2, 'seed 5: the player\'s roll has a choice of plays');
    await p.playTurn({ pick: 0 });
    const replied = await snap(p);
    assert.ok(replied.turn === 1 && replied.phase === 'roll' && replied.nodes > mine.nodes + 2, 'the play is made and the AI has replied');

    await p.clickSel('#btnUndo');
    await backAtMyRoll(p, mine, replied.nodes, 'after Take back');

    await p.playTurn({ pick: 1 });
    assert.notEqual(plays[1].text, plays[0].text);
    assert.deepEqual(await children(p, mine.at), [{ kind: 'play', side: 1 }, { kind: 'play', side: 1 }], 'two plays under the same roll node');

    // The next choice, played; then u held: back one decision (to that roll), not two (to the first).
    const next = await toMyChoice(p);
    assert.ok((await p.legal()).length >= 2, 'seed 5: the player\'s second roll has a choice too');
    await p.playTurn();
    const nodes = (await snap(p)).nodes;
    await p.press('u', { hold: true });
    assert.deepEqual(await p.eval(`__keys.filter(k => k.key === 'u').map(k => k.repeat)`), [false, true], 'u held: a press and its repeat');
    await backAtMyRoll(p, next, nodes, 'after u held');
  } finally { p.done(); }
});

test('9. Take back while the AI\'s dice are in the air, and while it moves its checkers: back at the player\'s roll, nothing late', async t => {
  const p = await open(PACED);
  try {
    await twice(t, async () => {
      // Level 5 reads at 0-ply: its turn is mostly the page's own pauses (0.45 s, the 0.5 s roll effect, 0.42 s a checker).
      await p.newGame({ human: 1, level: 5, cube: false, seed: 5 });
      const mine = await toMyChoice(p);
      const play = (await p.legal())[0];

      // The AI's dice in the air (0.5 s): seen in the page, then u at once.
      await clickPlay(p, play);
      await p.when(`(s => s.rolling && s.turn === 2)(gammon.state())`, 'the AI\'s dice in the air');
      await p.press('u');
      let key = await p.eval('__keys.at(-1)');
      assert.equal(key.key, 'u');
      inWindow(key.rolling && key.aiThinking && key.turn === 2, 'u came after the AI\'s dice had landed', key);
      let then = await backAtMyRoll(p, mine, key.nodes, 'taken back during the AI\'s roll');
      await nothingLate(p, then, 'taken back during the AI\'s roll');

      // The AI's roll on the record, and its first checker put down (heard): more are on their way (0.42 s each).
      await clickPlay(p, play);
      await p.when(`(s => s.aiThinking && !s.rolling && s.kind === 'roll' && s.side === 2
        && __sounds.some(x => x.node === s.at && (x.name === 'checker' || x.name === 'hit')))(__snap())`, 'the AI moving its checkers');
      await p.press('u');
      key = await p.eval('__keys.at(-1)');
      assert.equal(key.key, 'u');
      inWindow(key.aiThinking && !key.rolling && key.kind === 'roll' && key.side === 2, 'u came after the AI had made its play', key);
      then = await backAtMyRoll(p, mine, key.nodes, 'taken back during the AI\'s play');
      assert.deepEqual(await children(p, mine.at), [{ kind: 'play', side: 1 }], 'the player\'s play is one node, made twice');
      await nothingLate(p, then, 'taken back during the AI\'s play');
    });
  } finally { p.done(); }
});

test('10. New game while the dice are in the air and while the AI is at work: a clean start, nothing late', async () => {
  const p = await open(PACED);
  try {
    await p.newGame({ human: 1, level: 5, cube: false, seed: 5 });
    // Run in the page at the moment the condition holds: a new game, and the state right after it.
    // Checked in the page between every two of its tasks (p.when), armed before the click that
    // starts what it waits for, so the moment cannot pass unseen however slow the round trips.
    const newGameWhen = cond => `(() => { const was = __snap(); if (!(${cond})(was)) return null; gammon.newGame({ seed: 5 }); return { was, now: __snap() }; })()`;
    const fresh = (now, when) => {
      assert.deepEqual({ nodes: now.nodes, phase: now.phase, canRoll: now.canRoll, rolling: now.rolling, aiThinking: now.aiThinking, dice: now.dice },
        { nodes: 1, phase: 'opening', canRoll: true, rolling: false, aiThinking: false, dice: null }, `${when}: the new game is at its opening at once`);
    };

    // The player's own (opening) roll in the air.
    let made = armed(p.when(newGameWhen('s => s.rolling'), 'the player\'s dice in the air'));
    await p.clickDice();
    let r = await made;
    assert.ok(r.was.rolling && r.was.turn === 1, `the new game came while the player's dice were in the air: ${JSON.stringify(r.was)}`);
    fresh(r.now, 'during the player\'s roll');
    await nothingLate(p, r.now, 'during the player\'s roll');

    // The AI at work: it won the opening roll, or it replies to the player's first play.
    made = armed(p.when(newGameWhen('s => s.aiThinking'), 'the AI at work'));
    await p.clickDice();
    // The opening roll lands: the player's turn (to play), or the AI's (and the new game is made at once).
    const s = await p.until(`(s => !s.rolling && (s.phase === 'opening' || s.turn === 1 && s.phase === 'play') && s)(gammon.state())`,
      'the opening roll to land on the player\'s turn, or the new game made in the AI\'s');
    if (s.phase === 'play') await clickPlay(p, (await p.legal())[0]);
    r = await made;
    assert.ok(r.was.aiThinking, `the new game came while the AI was at work: ${JSON.stringify(r.was)}`);
    fresh(r.now, 'during the AI\'s turn');
    await nothingLate(p, r.now, 'during the AI\'s turn');
  } finally { p.done(); }
});

test('11. The dice in the air show changing faces, then settle on the roll; a second click does nothing', async t => {
  const p = await open(PACED);
  try {
    const once = await oneRoll(p);
    const FACES = `(() => [...document.querySelectorAll('.l-dice .die')].map(d => ({ v: +d.getAttribute('data-value'), rolling: d.classList.contains('rolling') })))()`;
    // Every read of the faces while the dice are in the air, taken in the page: between every
    // two of its tasks and at every change to the board, so no pair shown is missed however
    // slow the round trips from here. Armed before the click; __sampled once they land.
    const SAMPLE = `(() => {
      window.__sampled = null;
      const me = window.__sampler = {};   // a sampler armed again (a second try) stops this one
      const samples = [], board = document.querySelector('#board');
      let seen = false;
      const take = () => { const s = gammon.state(); if (s.rolling) { seen = true; samples.push({ s: { rolling: s.rolling, dice: s.dice }, faces: ${FACES} }); } return s.rolling; };
      const watch = new MutationObserver(take);
      watch.observe(board, { subtree: true, childList: true, attributes: true });
      const end = Date.now() + 20000;
      const f = () => {
        if (window.__sampler !== me) watch.disconnect();
        else if ((!take() && seen) || Date.now() > end) { watch.disconnect(); window.__sampled = { samples, seen }; }
        else setTimeout(f, 0);
      };
      f();
      return true;
    })()`;
    await twice(t, async () => {
      await p.eval(startPosition(5));
      await p.settle();
      const first = await snap(p);
      assert.equal(await p.eval(SAMPLE), true);
      await p.eval(`document.querySelector(${JSON.stringify(DICE)}).scrollIntoView({ block: 'center' })`);
      const at = await p.point(DICE);
      // A click on the dice and one more at the same place (the dice in the air), in one burst.
      await p.eval('__clicks.length = 0');
      await p.burst(mouseClick(at), mouseClick(at));
      const clicks = await p.eval('__clicks');
      assert.equal(clicks.length, 2);
      assert.equal(clicks[0].rolling, false, 'the first click came with the dice still to roll');
      inWindow(clicks[1].rolling, 'the second click came after the dice had landed (0.5 s)', clicks[1]);

      const { samples, seen } = await p.until('window.__sampled', 'the dice to land');
      assert.ok(seen, 'the dice were seen in the air');
      inWindow(samples.length >= 5, `the faces were read ${samples.length} times in the air, not at least five`, samples.map(x => x.faces));
      for (const { s, faces } of samples) {
        assert.equal(s.dice, null, 'no roll while the dice are in the air');
        assert.ok(faces.length === 2 && faces.every(f => f.rolling && f.v >= 1 && f.v <= 6), `two passing faces: ${JSON.stringify(faces)}`);
      }
      const pairs = new Set(samples.map(({ faces }) => faces.map(f => f.v).join('-')));
      assert.ok(pairs.size >= 2, `the faces change: ${[...pairs].join(', ')}`);

      await p.settle();
      const s = await snap(p), d = s.dice;
      assert.ok(d, 'the roll is on the record');
      assert.deepEqual(d, once, 'the roll decided at the first click');
      const faces = await p.eval(FACES);
      assert.deepEqual(faces.map(f => f.v), d[0] === d[1] ? [d[0], d[0], d[0], d[0]] : d, 'the dice show the roll');
      assert.ok(faces.every(f => !f.rolling));
      assert.equal(s.nodes, first.nodes + 1, 'one node added');
      assert.deepEqual(await children(p, first.at), [{ kind: 'roll', side: 1 }], 'a roll node, under the position rolled from');
    });
  } finally { p.done(); }
});

test('35. The AI\'s arrows linger, then clear by themselves; a roll ends them at once; never two pairs of dice', async t => {
  const p = await open(PACED);
  try {
    // Armed before the AI's play lands: at every change to the board and between every two of
    // the page's tasks, whether the previous roll's dice and the dice to click are up together.
    const PAIRS = `(() => {
      const me = window.__pairs = { lingered: 0, both: [] }, board = document.querySelector('#board');
      const look = () => {
        if (window.__pairs !== me) { watch.disconnect(); return; }
        const s = gammon.state(), old = document.querySelectorAll('.l-dice .die').length,
          click = document.querySelector('g.roll-dice').getAttribute('display') !== 'none';
        if (s.lingering) me.lingered++;
        if (old && click) me.both.push({ old, lingering: s.lingering, at: gammon.game.current.id });
      };
      const watch = new MutationObserver(look);
      watch.observe(board, { subtree: true, childList: true, attributes: true });
      const f = () => { if (window.__pairs === me) { look(); setTimeout(f, 0); } };
      f();
      return true;
    })()`;
    const AI_MOVED = `(n => n.kind === 'play' && n.side === 2 && n.steps.length > 0)(gammon.game.current)`;
    // The player's play by clicks, then the AI's reply arriving: its arrows are up, lingering.
    const toLinger = async () => {
      const play = (await p.legal())[0];
      await clickPlay(p, play);
      return p.when(`${AI_MOVED} && (s => s.lingering && s.arrows > 0 && s)(__snap())`, 'the AI\'s play to land, its arrows lingering');
    };
    await twice(t, async () => {
      await p.newGame({ human: 1, level: 5, cube: false, seed: 5 });
      await toMyChoice(p);
      assert.equal(await p.eval(PAIRS), true);

      // The first reply: left alone, its arrows clear by themselves and nothing else changes.
      const landed = await toLinger();
      assert.ok(landed.canRoll && !landed.rolling, 'the dice to click are up at once, during the moment');
      const cleared = await p.until(`(s => !s.lingering && s.arrows === 0 && s)(__snap())`, 'the arrows to clear by themselves');
      assert.deepEqual({ nodes: cleared.nodes, at: cleared.at, canRoll: cleared.canRoll }, { nodes: landed.nodes, at: landed.at, canRoll: true },
        'the arrows cleared on the same position, the player still to roll');

      // The player's roll and play; the second reply: a click on the dice ends the moment at once.
      await p.clickDice();
      await toMyChoice(p);
      await toLinger();
      // Seen in the page in the first of its tasks after the click (the dice are in the air 0.5 s).
      const inAir = armed(p.when(`(s => s.rolling ? s : null)(__snap())`, 'the dice in the air'));
      await p.clickDice();
      const click = await p.eval('__clicks.at(-1)');
      inWindow(click.lingering, 'the click on the dice came after the arrows had cleared by themselves', click);
      const rolling = await inAir;
      assert.deepEqual({ lingering: rolling.lingering, arrows: rolling.arrows }, { lingering: false, arrows: 0 }, 'the roll ended the moment at once, before the dice settled');

      // Nothing arrives late: the record and the arrows as they were once the roll is made.
      await p.settle();
      const then = await snap(p);
      assert.equal(then.arrows, 0, 'no arrows come back with the roll');
      await pass(1500);
      assert.deepEqual(await snap(p), then, '1.5 s later the record, the state and the arrows are as they were');

      const pairs = await p.eval('(() => { const r = window.__pairs; window.__pairs = null; return r; })()');
      assert.ok(pairs.lingered > 0, 'the moment was seen');
      assert.deepEqual(pairs.both, [], 'never two pairs of dice on the board');
    });
  } finally { p.done(); }
});

test('12. Twice is once: a click on the dice and another where they were, Space twice, Space held, a double click on a ring', async () => {
  const p = await open(PACED);
  try {
    const once = await oneRoll(p);
    const cases = [
      // The dice button hides once the dice are in the air: the second click lands where it was (as in 11).
      ['a click on the dice, a second where they were', async () => { const at = await p.clickDice(); await p.clickAt(at, 2); }],
      ['Space twice', async () => { await p.press('Space'); await p.press('Space'); }],
      ['Space held', async () => { await p.press('Space', { hold: true }); }],
    ];
    for (const [what, act] of cases) {
      await p.eval(startPosition(5));
      await p.settle();
      const first = await snap(p);
      assert.ok(first.canRoll, `${what}: the player is to roll`);
      await p.eval('__keys.length = 0');
      await act();
      await p.settle();
      const s = await snap(p);
      assert.equal(s.nodes, first.nodes + 1, `${what}: one node added`);
      assert.deepEqual(await children(p, first.at), [{ kind: 'roll', side: 1 }], `${what}: one roll`);
      assert.deepEqual(s.dice, once, `${what}: the roll decided at the first press`);
      if (what === 'Space held') {
        const keys = await p.eval(`__keys.filter(k => k.key === ' ').map(k => k.repeat)`);
        assert.deepEqual(keys, [false, true], 'Space held: a press and its repeat');
      }
    }

    // Two clicks on a destination ring: one checker moves.
    await p.eval(startPosition(5));
    await p.settle();
    assert.equal(await p.eval('gammon.roll(6, 5)'), true);
    await p.settle();
    const play = (await p.legal()).find(x => x.slots.length >= 2);
    const [from, to] = play.slots[0];
    await p.click(from);
    const ring = await p.clickSel(`rect.hit[data-slot="${to}"]`);
    await p.clickAt(ring, 2);
    await p.settle();
    const s = await snap(p);
    assert.equal(s.steps, play.after[0], `one checker moved (${play.text}: ${play.after[0]})`);
    assert.equal(s.children, 0, 'and the turn goes on');
  } finally { p.done(); }
});
