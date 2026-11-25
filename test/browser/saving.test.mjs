// Saving and loading: a reload in the middle of a turn, saves that can't be
// read (thrown away, and the page says so for as long as it should), a game
// not yet rolled, storage that refuses writes, and storage blocked outright.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openBrowser } from './page.mjs';

let browser;
before(async () => { browser = await openBrowser(); });
after(async () => { await browser.close(); });

const GAME = { human: 1, level: 0, cube: false, seed: 11 };
const UNREADABLE = /could not be read/;
const sidePlays = p => p.eval(`gammon.game.line().filter(n => n.kind === 'play' && n.side === 1).length`);

// Rolls by the dice until the player has a choice to make (whoever won the opening roll).
async function toChoice(p) {
  for (let k = 0; ; k++) {
    await p.settle();
    const s = await p.state();
    if (s.turn === 1 && s.phase === 'play' && s.movable.length) return s;
    if (k >= 6 || s.over) throw new Error(`no choice for the player after ${k} tries; state: ${JSON.stringify(s)}`);
    if (s.canRoll) await p.clickDice();
  }
}

// One turn of the player's played by clicks, and the AI's reply.
async function playersTurn(p) {
  const had = await sidePlays(p);
  for (let k = 0; (await sidePlays(p)) === had; k++) {
    assert.ok(k < 4, 'the player has played within four turns');
    await p.playTurn();
  }
}

// The checkers the board draws, as "slot:side" → count.
const DRAWN = `(() => { const o = {}; for (const c of document.querySelectorAll('.l-checkers .checker, .l-checkers .borne')) {
  const k = c.dataset.at + ':' + c.dataset.side; o[k] = (o[k] || 0) + 1; } return o; })()`;
// The page's message line shows the "could not be read" sentence.
const UNREADABLE_SHOWN = `/could not be read/.test(document.querySelector('#message').textContent)`;

test('20. A reload in the middle of a turn: the same roll, the checker moved so far, and the turn can be finished', async () => {
  const p = await browser.open();
  try {
    await p.newGame(GAME);
    const s = await toChoice(p);
    assert.notEqual(s.dice[0], s.dice[1], `seed ${GAME.seed}: the player's first roll is not a double: ${s.dice}`);
    const play = (await p.legal()).find(x => x.slots.length === 2);
    assert.ok(play, 'a play of two checkers');
    const [from, to] = play.slots[0];
    await p.click(from);
    await p.click(to);
    const was = await p.state();
    assert.equal(was.steps, play.after[0], 'one checker moved');
    assert.equal(was.phase, 'play', 'the turn is not over');
    const key = await p.eval('gammon.game.current.pos.key()');
    const drawn = await p.eval(DRAWN);
    const record = await p.record();

    await p.reload();
    await p.settle();
    const now = await p.state();
    assert.deepEqual({ phase: now.phase, dice: now.dice, steps: now.steps, turn: now.turn },
      { phase: was.phase, dice: was.dice, steps: was.steps, turn: was.turn }, 'the same roll and the step made');
    assert.equal(await p.eval('gammon.game.current.pos.key()'), key, 'the same position');
    assert.deepEqual(await p.eval(DRAWN), drawn, 'the board draws the checker where it was moved');
    const again = await p.record();
    assert.deepEqual({ nodes: again.nodes, kinds: again.kinds }, { nodes: record.nodes, kinds: record.kinds }, 'the same game record');

    const [from2, to2] = play.slots[1];
    await p.click(from2);
    await p.click(to2);
    await p.settle();
    const made = await p.eval(`(() => { const n = gammon.game.line().filter(n => n.kind === 'play' && n.side === 1).at(-1); return n && n.steps.map(s => s.from + '/' + s.to).join(' '); })()`);
    assert.ok(made && made.split(' ').length === 2, `the turn is finished and on the record: ${made}`);
    const end = await p.state();
    assert.ok(end.over || (end.turn === 1 && end.canRoll), 'the AI replied and it is the player\'s roll');
  } finally { p.done(); }
});

// What the board draws beside the checkers: the arrows of a play, the dice of a roll, and whether the dice to click are up.
const LEFTOVERS = `(() => ({ arrows: document.querySelectorAll('.l-arrows .arrow').length,
  dice: document.querySelectorAll('.l-dice .die').length,
  rollable: document.querySelector('g.roll-dice').getAttribute('display') !== 'none' }))()`;
const ONLY_MY_DICE = { arrows: 0, dice: 0, rollable: true };

test('34. A reload on my roll brings no arrows back, nor the AI\'s dice; nor does a step back and forward to the end', async () => {
  // With the page's own pauses: the moment is real here, and must not be started again by the reload.
  await browser.withPage({ query: '' }, async p => {
    await p.newGame(GAME);
    // Turns until the AI has just moved checkers, and the player is to roll.
    for (let k = 0; !(await p.eval(`(n => n.kind === 'play' && n.side === 2 && n.steps.length > 0)(gammon.game.current)`)); k++) {
      assert.ok(k < 6, 'the AI has moved within six turns');
      await playersTurn(p);
    }
    // Where the game stands (node ids are made afresh by a reload): the position, how deep, what led there.
    const WHERE = `(n => ({ key: n.pos.key(), depth: n.depth, kind: n.kind, side: n.side }))(gammon.game.current)`;
    const at = await p.eval(WHERE);
    assert.deepEqual(await p.eval(LEFTOVERS), ONLY_MY_DICE, 'before the reload: only the dice to click');

    await p.reload();
    await p.settle();
    assert.deepEqual(await p.eval(WHERE), at, 'the same position after the reload');
    assert.equal((await p.state()).lingering, false, 'the moment is not started again');
    assert.deepEqual(await p.eval(LEFTOVERS), ONLY_MY_DICE, 'after the reload: only the dice to click');

    await p.eval(`gammon.nav('prev')`);
    await p.settle();
    assert.notDeepEqual(await p.eval(WHERE), at, 'a step back');
    await p.eval(`gammon.nav('last')`);
    await p.settle();
    assert.deepEqual(await p.eval(WHERE), at, 'and forward to the end');
    assert.equal((await p.state()).lingering, false, 'the moment is not started again');
    assert.deepEqual(await p.eval(LEFTOVERS), ONLY_MY_DICE, 'back at the end: only the dice to click');
  });
});

test('21. Broken saves are thrown away with a message that stays; a path that leads nowhere is not broken', async () => {
  // A real save, of a few turns played here.
  let real;
  const p = await browser.open();
  try {
    await p.newGame(GAME);
    for (let k = 0; k < 3; k++) await playersTurn(p);
    real = (await p.storage())['backgammon.v1'];
    assert.ok(real && JSON.parse(real).path.length > 4, 'the game played is saved');
  } finally { p.done(); }
  const d = JSON.parse(real);
  const cut = d.text.slice(0, Math.floor(d.text.length / 2));

  for (const [what, bad] of [
    ['not JSON', 'not json'],
    ['JSON that is not a save', '{"text":42}'],
    ['a save whose game is cut in half', JSON.stringify({ ...d, text: cut })],
  ]) {
    const q = await browser.open({ storage: { 'backgammon.v1': bad } });
    try {
      if (what.includes('cut')) {
        assert.equal(await q.eval(`(() => { try { gammon.game.constructor.fromText(${JSON.stringify(cut)}); return 'read'; } catch { return 'refused'; } })()`),
          'refused', `${what}: the half game is not a game record by itself`);
      }
      assert.match(await q.text('#message'), UNREADABLE, `${what}: the page says so`);
      assert.equal(await q.eval('gammon.game.line().length'), 1, `${what}: a fresh game`);
      assert.equal((await q.state()).phase, 'opening');
      assert.deepEqual(JSON.parse((await q.storage())['backgammon.v1']).path, [], `${what}: the broken save is replaced by the new game`);
      await q.settle();
      assert.match(await q.text('#message'), UNREADABLE, `${what}: still said once the page has settled`);
      // The page's flash lasts 5 s from load() (flash() in app.js), so 1.5 s after settle() has room to spare.
      const t = await q.eval('Date.now() + 1500');
      await q.until(`Date.now() >= ${t} || !(${UNREADABLE_SHOWN})`, `${what}: 1.5 s to pass, or the message to go`);
      assert.match(await q.text('#message'), UNREADABLE, `${what}: still said 1.5 s later`);
    } finally { q.done(); }
  }

  // The game is fine, the path's first step leads nowhere: the game is read, at its start.
  const r = await browser.open({ storage: { 'backgammon.v1': JSON.stringify({ ...d, path: [99, 0, 'at'] }) } });
  try {
    await r.settle();
    assert.doesNotMatch(await r.text('#message'), UNREADABLE, 'first step invalid: no message');
    assert.equal(await r.eval('gammon.game.toText()'), d.text, 'first step invalid: the saved game');
    assert.equal(await r.eval('gammon.game.current === gammon.game.root'), true, 'first step invalid: at its start (the root has no child 99)');
  } finally { r.done(); }

  // Two good steps, then one that leads nowhere: the game at the deepest node that exists, two steps in.
  const good = d.path.slice(0, 2), stale = [...good, 99];
  const s = await browser.open({ storage: { 'backgammon.v1': JSON.stringify({ ...d, path: stale }) } });
  try {
    await s.settle();
    assert.doesNotMatch(await s.text('#message'), UNREADABLE, `path ${JSON.stringify(stale)}: no message`);
    assert.equal(await s.eval('gammon.game.toText()'), d.text, `path ${JSON.stringify(stale)}: the saved game`);
    // Node ids are given afresh when the save is read: the node is found by the same steps in the game read back.
    const at = await s.eval(`(() => { let n = gammon.game.root; for (const i of ${JSON.stringify(good)}) n = n.children[i];
      return { want: n.id, depth: n.depth, root: gammon.game.root.id, now: gammon.game.current.id }; })()`);
    assert.equal(at.depth, 2, 'the two good steps lead to an interior node');
    assert.notEqual(at.now, at.root, `path ${JSON.stringify(stale)}: not at the start`);
    assert.equal(at.now, at.want, `path ${JSON.stringify(stale)}: at the node the two good steps reach`);
  } finally { s.done(); }
});

test('22. A game in study mode with nothing rolled is read back after a reload, with nothing said about it', async () => {
  const p = await browser.open();
  try {
    // Settings away from the defaults (study mode, level 5, cube off, "Coach explains for" Beginner),
    // so a page that started afresh instead of reading the save would show it.
    await p.newGame({ human: 0, level: 5, cube: false });
    await p.eval(`(() => { const e = document.querySelector('#optCoachFor'); e.value = 'beginner'; e.dispatchEvent(new Event('change')); })()`);
    assert.equal(await p.eval('gammon.game.line().length'), 1, 'nothing rolled');
    const was = JSON.parse((await p.storage())['backgammon.v1']);
    assert.deepEqual({ path: was.path, human: was.settings.human, level: was.settings.level, cube: was.settings.cube, coachFor: was.settings.coachFor },
      { path: [], human: 0, level: 5, cube: false, coachFor: 'beginner' }, 'the save holds the game not yet rolled and the settings');

    await p.reload();
    await p.settle();
    assert.doesNotMatch(await p.text('#message'), UNREADABLE);
    assert.equal(await p.eval('gammon.game.toText()'), was.text, 'the saved game, nothing rolled');
    assert.equal((await p.state()).phase, 'opening');
    assert.deepEqual(await p.eval('(s => ({ human: s.human, level: s.level, cube: s.cube, coachFor: s.coachFor }))(gammon.settings)'),
      { human: 0, level: 5, cube: false, coachFor: 'beginner' }, 'the settings read back');
    assert.equal(await p.eval('gammon.game.cubeOn'), false, 'the game keeps its cube off');
    const now = JSON.parse((await p.storage())['backgammon.v1']);
    assert.deepEqual({ text: now.text, path: now.path, settings: now.settings }, { text: was.text, path: was.path, settings: was.settings },
      'the page saves back what it read');
  } finally { p.done(); }
});

test('23. Storage that refuses writes: the page says it is not saving and plays on; a write that works takes that back', async () => {
  const p = await browser.open();
  try {
    await p.newGame(GAME);
    assert.equal(await p.visible('#saveNote'), false, 'saving works to begin with');
    await p.eval(`(() => { const s = gammon.storage; window.__setItem = s.setItem;
      s.setItem = () => { throw new DOMException('The quota has been exceeded.', 'QuotaExceededError'); }; })()`);
    try {
      await playersTurn(p);
      assert.equal(await p.visible('#saveNote'), true, 'the note shows');
      assert.match(await p.text('#saveNote'), /not being saved/);
      const s = await p.state();
      assert.equal(s.notSaved, true);
      assert.ok(s.over || (s.turn === 1 && s.canRoll), 'play goes on: the AI replied and it is the player\'s roll');
    } finally {
      await p.eval('gammon.storage.setItem = window.__setItem');
    }

    await playersTurn(p);
    assert.equal(await p.visible('#saveNote'), false, 'the note is gone');
    assert.equal((await p.state()).notSaved, false);
    const saved = JSON.parse((await p.storage())['backgammon.v1']);
    assert.equal(saved.text, await p.eval('gammon.game.toText()'), 'storage holds the game as it is now');
  } finally { p.done(); }
});

test('24. Storage blocked outright: the page starts, plays and says it is not saving; the next page has storage again', async () => {
  const p = await browser.open({ blockStorage: true });
  try {
    assert.equal(await p.eval(`(() => { try { localStorage; return 'open'; } catch (e) { return e.name; } })()`), 'SecurityError', 'storage is blocked');
    assert.equal(await p.eval('typeof window.gammon'), 'object', 'the page started');
    assert.equal(await p.eval('gammon.storage.durable'), false);
    await p.newGame(GAME);
    await playersTurn(p);
    assert.equal(await p.visible('#saveNote'), true, 'the note shows');
    assert.match(await p.text('#saveNote'), /not being saved/);
    assert.equal((await p.state()).notSaved, true);
  } finally { p.done(); }

  const q = await browser.open();
  try {
    assert.equal(await q.eval(`(() => { try { localStorage; return 'open'; } catch (e) { return e.name; } })()`), 'open', 'storage is back');
    assert.equal(await q.eval('gammon.storage.durable'), true);
    assert.equal(await q.visible('#saveNote'), false);
    await q.newGame(GAME);
    assert.ok((await q.storage())['backgammon.v1'], 'the game is saved');
  } finally { q.done(); }
});
