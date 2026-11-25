// The coach: a poor play graded at one depth and the better play named; Try it
// instead, Back to my move and Find better moves yourself; and a take-back while
// the coach is still reading, whose abandoned play is never announced. The
// coach reads at Normal (2-ply): a read takes about 0.6 s, up to 3 or 4 s, so
// the games are short and every wait for the coach has a minute.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { openBrowser } from './page.mjs';

let browser;
before(async () => { browser = await openBrowser(); });
after(async () => { await browser.close(); });

const COACH_MS = 60000;
// Seed 1 at level 3 (cube off): the last legal play of the player's first roll is a
// blunder at 2-ply (seeds 1 to 6 tried; 1, 3, 4 and 5 give a poor play on the first turn).
const GAME = { human: 1, level: 3, cube: false, seed: 1 };
const POOR_TURNS = 5;

// Installed on each page: every text the live region (#announcer) has held, in order.
const PROBE = `(() => {
  window.__said = [];
  const region = document.querySelector('#announcer');
  new MutationObserver(() => { if (region.textContent) __said.push(region.textContent); })
    .observe(region, { childList: true, characterData: true, subtree: true });
  // Each key as it arrives (capture phase, before the page's own handlers): where the game
  // stood, the player's latest play there and whether it was graded yet, and whether the coach was reading.
  window.__keys = [];
  addEventListener('keydown', e => {
    let n = gammon.game.current;
    while (n && !(n.kind === 'play' && n.side === 1)) n = n.parent;
    __keys.push({ key: e.key, at: gammon.game.current.id, play: n && n.id, graded: !!(n && n.grade), coachBusy: gammon.state().coachBusy });
  }, true);
  return true;
})()`;

// A page with the coach at Normal, explaining for a strong player, set through the page's own controls.
async function open() {
  const p = await browser.open();
  assert.equal(await p.eval(PROBE), true);
  for (const [sel, value, key] of [['#optCoach', 'normal', 'coachDepth'], ['#optCoachFor', 'strong', 'coachFor']]) {
    await p.eval(`(() => { const e = document.querySelector('${sel}'); e.value = '${value}'; e.dispatchEvent(new Event('change')); })()`);
    assert.equal(await p.eval(`gammon.settings.${key}`), value, `${key} is ${value}`);
  }
  return p;
}

// The player's latest play on the line to the position on the board: its id, its roll's, and its grade.
const LAST_MINE = `(() => {
  const line = []; for (let n = gammon.game.current; n; n = n.parent) line.unshift(n);
  const n = line.filter(n => n.kind === 'play' && n.side === 1).at(-1);
  return n ? { id: n.id, roll: n.parent.id, dice: n.dice, steps: n.steps, key: n.pos.key(), grade: n.grade || null } : null;
})()`;
const lastMine = p => p.eval(LAST_MINE);
const poor = g => !!g && g.grade !== 'best' && g.grade !== 'good';

// From wherever the game stands to the player's roll with checkers to move: rolls by the dice (a few turns at most).
async function toMyChoice(p) {
  for (let k = 0; ; k++) {
    await p.settle();
    const s = await p.state();
    if (s.turn === 1 && s.phase === 'play' && s.movable.length) return s;
    if (k >= 6 || s.over) throw new Error(`no choice for the player after ${k} rolls; state: ${JSON.stringify(s)}`);
    if (s.canRoll) await p.clickDice();
  }
}

// Plays the last legal play of each roll (usually a poor one) by clicks, for up to five
// turns, until the coach grades one poor; returns that play. Fails with the grades seen.
async function poorPlay(p) {
  const seen = [];
  for (let turns = 0; turns < POOR_TURNS; turns++) {
    await toMyChoice(p);
    const plays = await p.legal();
    await p.playTurn({ pick: plays.length - 1 });
    await p.settle({ coach: true, ms: COACH_MS });
    const mine = await lastMine(p);
    seen.push(mine.grade ? `${mine.grade.grade} (${mine.grade.loss.toFixed(3)})` : 'no grade');
    if (poor(mine.grade)) return mine;
  }
  throw new Error(`no poor play in ${POOR_TURNS} turns (seed ${GAME.seed}, level ${GAME.level}); grades seen: ${seen.join(', ')}`);
}

// The checkers the board draws, and the ones it should draw for the position on the board, as "class@slot" sorted.
const BOARD = `(() => {
  const drawn = [...document.querySelectorAll('.l-checkers .checker, .l-checkers .borne')].map(e => e.getAttribute('class') + '@' + e.getAttribute('data-at')).sort();
  const pos = gammon.game.current.pos, want = [];
  for (const side of [1, 2]) {
    pos.pts[side].forEach((n, i) => { for (let k = 0; k < n; k++) want.push('checker s' + side + '@' + (i === 24 ? 'bar' + side : side === 1 ? i : 23 - i)); });
    for (let k = 0; k < pos.off(side); k++) want.push('borne s' + side + '@off' + side);
  }
  return { drawn: drawn.join(' '), want: want.sort().join(' ') };
})()`;

test('17. A poor play is graded at one depth, and the coach names the better play', async () => {
  const p = await open();
  try {
    await p.newGame(GAME);
    const mine = await poorPlay(p);
    const g = await p.eval('gammon.grade()');
    assert.deepEqual(g, mine.grade, 'gammon.grade() is the grade of the player\'s play');
    assert.ok(poor(g), `a poor play: ${g.grade}`);
    assert.ok(g.loss > 0.02, `it loses equity (${g.loss})`);
    assert.equal(g.played.plies, g.best.plies, 'the play and the best play were read at the same depth');
    assert.equal(g.best.plies, 2, 'Normal reads at 2-ply');
    assert.ok(!g.shallow, 'the grade is not from a shallow read');

    const best = g.best.text;
    assert.ok(best && best !== g.played.text, `the better play has its own text (${best})`);
    const card = await p.text('#feedback');
    assert.ok(card.includes(`Better was ${best}`), `the coach's card names the better play ${best}:\n${card}`);
    assert.ok(card.includes(`Try ${best} instead`), `and offers to try it:\n${card}`);
    // Said once in the live region: the grade and the better play, in words for the ear
    // ("Coach: Blunder. Played 6 to 5, 6 to 2. Better was 24 to 23, 13 to 9.").
    const said = await p.until(`(a => a.length && a)(__said.filter(t => t.includes('Coach:')))`, 'the verdict in the live region');
    const label = g.grade[0].toUpperCase() + g.grade.slice(1);
    assert.equal(said.length, 1, `the verdict is announced once: ${JSON.stringify(said)}`);
    assert.ok(said[0].includes(`Coach: ${label}. Played `) && said[0].includes(". Better was "), `the verdict names the grade and the better play: ${said[0]}`);
  } finally { p.done(); }
});

test('18. Try it instead and Back to my move; Find better moves yourself keeps the play back until Show; Try on a best play does nothing', async () => {
  const p = await open();
  try {
    await p.newGame(GAME);
    const mine = await poorPlay(p);
    const g = mine.grade, back = await p.record();

    // Try it instead: the coach's play from the same roll, on the board at once (before the AI replies).
    const tried = await p.eval(`(() => {
      const ok = gammon.tryInstead(), c = gammon.game.current;
      return { ok, id: c.id, kind: c.kind, side: c.side, roll: c.parent.id, dice: c.dice, steps: c.steps, key: c.pos.key(),
        plays: c.parent.children.filter(x => x.kind === 'play').length, board: ${BOARD} };
    })()`);
    assert.equal(tried.ok, true, 'tryInstead() tries the coach\'s play');
    assert.deepEqual({ kind: tried.kind, side: tried.side, roll: tried.roll, dice: tried.dice }, { kind: 'play', side: 1, roll: mine.roll, dice: mine.dice },
      'a play of the player\'s, under the same roll node, with the same dice');
    assert.equal(tried.dice.length, 2, `the dice: ${JSON.stringify(tried.dice)}`);
    assert.notEqual(tried.id, mine.id, 'a new node');
    assert.equal(tried.plays, 2, 'a second branch under the roll');
    assert.deepEqual(tried.steps, g.best.steps, 'the coach\'s play');
    assert.notEqual(tried.key, mine.key, 'a position other than the player\'s');
    assert.equal(tried.board.drawn, tried.board.want, 'the board shows the position after the coach\'s play');
    await p.settle({ coach: true, ms: COACH_MS });
    assert.match(await p.text('#feedback'), /Back to my move/, 'the card offers the way back');

    // Back to my move: where the player was, the record keeping the tried line.
    assert.equal(await p.eval('gammon.backToMine()'), true);
    await p.settle();
    const now = await p.record();
    assert.equal(now.at, back.at, 'back on the original node');
    assert.ok(now.nodes > back.nodes, 'the tried line stays in the record');
    assert.equal((await lastMine(p)).id, mine.id, 'the player\'s own play is on the line again');

    // Find better moves yourself, switched on by a click: the next poor play's better play is kept back.
    await p.clickSel('#optFindYourself');
    assert.equal(await p.eval('gammon.settings.findYourself'), true, 'Find better moves yourself is on');
    const next = await poorPlay(p);
    const hidden = next.grade.best.text;
    let card = await p.text('#feedback');
    assert.match(card, /There was a better play here\. Can you find it\?/);
    assert.ok(!card.includes(hidden), `the card does not name the better play ${hidden}:\n${card}`);
    await p.clickSel(`button[data-act="reveal"][data-id="${next.id}"]`);
    card = await p.text('#feedback');
    assert.ok(card.includes(`Better was ${hidden}`), `Show answer names it:\n${card}`);
    // The Try button that took Show answer's place, under the pointer, previews the coach's
    // play on the board (hiding the dice): the pointer leaves the card, as a player's would.
    await p.burst([['Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1 }]]);
    assert.equal((await p.state()).preview.on, false, 'no preview once the pointer has left the card');

    // A play graded best: the coach's first hint, played by clicks. Try it instead has nothing to try.
    await toMyChoice(p);
    await p.settle({ coach: true, ms: COACH_MS });
    const hints = await p.eval('gammon.hint()');
    const pick = (await p.legal()).findIndex(x => x.text === hints[0]);
    assert.ok(pick >= 0, `the coach's play ${hints[0]} is one of the legal plays`);
    await p.playTurn({ pick });
    await p.settle({ coach: true, ms: COACH_MS });
    const best = await p.eval('gammon.grade()');
    assert.equal(best.grade, 'best', `the coach's own play is graded best (${JSON.stringify(best)})`);
    const was = await p.record();
    assert.equal(await p.eval('gammon.tryInstead()'), false, 'tryInstead() on a play graded best');
    await p.settle();
    assert.deepEqual(await p.record(), was, 'and nothing changes');
  } finally { p.done(); }
});

test('19. Take back while the coach is reading: the abandoned play\'s grade is never announced', async () => {
  const p = await open();
  try {
    await p.newGame(GAME);
    // The play is made as soon as the dice land, with no wait for the coach, and taken back at once.
    const roll = await toMyChoice(p), rollId = await p.eval('gammon.game.current.id');
    const play = (await p.legal()).at(-1);
    for (const [from, to] of play.slots) { await p.click(from); await p.click(to); }
    await p.press('u');
    const key = await p.eval('__keys.at(-1)');
    assert.equal(key.key, 'u');
    assert.ok(key.at !== rollId && key.play !== null && key.coachBusy && !key.graded,
      `u came after the play was made, while the coach was reading, before the play was graded: ${JSON.stringify(key)}`);

    await p.settle({ coach: true, ms: COACH_MS });
    const s = await p.state();
    assert.equal(s.coachBusy, false, 'the coach has finished');
    assert.deepEqual({ phase: s.phase, turn: s.turn, dice: s.dice, steps: s.steps }, { phase: 'play', turn: 1, dice: roll.dice, steps: '' }, 'back at the player\'s roll, nothing moved');
    // The nodes off the line to the board's position that the coach graded: none of them announced.
    const off = await p.eval(`(() => {
      const path = new Set(); for (let n = gammon.game.current; n; n = n.parent) path.add(n);
      const out = []; const walk = n => { if (!path.has(n) && (n.grade || n.cubeGrade)) out.push({ id: n.id, kind: n.kind, side: n.side, grade: (n.grade || n.cubeGrade).grade, announced: !!n.announced }); n.children.forEach(walk); };
      walk(gammon.game.root);
      return out;
    })()`);
    const abandoned = off.find(n => n.kind === 'play' && n.side === 1);
    assert.ok(abandoned && abandoned.id === key.play, `the coach graded the abandoned play: ${JSON.stringify(off)}`);
    assert.deepEqual(off.filter(n => n.announced), [], 'no grade off the line is announced');
    // The live region: the take-back is said, and no verdict on the abandoned play (${play.text}).
    await p.until(`document.querySelector('#announcer').textContent !== ''`, 'the last announcement to reach the live region');
    const said = await p.eval('__said');
    assert.ok(said.some(t => t.includes('Taken back.')), `the take-back is announced: ${JSON.stringify(said)}`);
    assert.deepEqual(said.filter(t => t.includes('Coach:')), [], `no verdict is announced (the abandoned play: ${play.text})`);
  } finally { p.done(); }
});
