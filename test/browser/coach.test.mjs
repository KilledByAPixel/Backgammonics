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

// Sets a select of the page's controls, as a player would: its value, then its change event.
async function choose(p, sel, value, key) {
  await p.eval(`(() => { const e = document.querySelector('${sel}'); e.value = '${value}'; e.dispatchEvent(new Event('change')); })()`);
  assert.equal(await p.eval(`gammon.settings.${key}`), value, `${key} is ${value}`);
}
// The probe and the coach at Normal; coachFor: "Coach explains for", left at its default (Auto: Club at level 3) when null.
async function coached(p, coachFor) {
  assert.equal(await p.eval(PROBE), true);
  await choose(p, '#optCoach', 'normal', 'coachDepth');
  if (coachFor) await choose(p, '#optCoachFor', coachFor, 'coachFor');
  return p;
}
// A page with the coach at Normal, explaining for a strong player, set through the page's own controls.
const open = async () => coached(await browser.open(), 'strong');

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
    assert.ok(card.includes('Try the better move'), `and offers to try it:\n${card}`);
    // Said once in the live region: the grade and the better play, in words for the ear
    // ("Coach: Blunder. Played 6 to 5, 6 to 2. Better was 24 to 23, 13 to 9.").
    const said = await p.until(`(a => a.length && a)(__said.filter(t => t.includes('Coach:')))`, 'the verdict in the live region');
    const label = g.grade[0].toUpperCase() + g.grade.slice(1);
    assert.equal(said.length, 1, `the verdict is announced once: ${JSON.stringify(said)}`);
    assert.ok(said[0].includes(`Coach: ${label}. Played `) && said[0].includes(". Better was "), `the verdict names the grade and the better play: ${said[0]}`);
    assert.ok(!said[0].includes('/'), `the plays in words, not notation: ${said[0]}`);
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
    assert.equal((await p.state()).preview, null, 'no preview once the pointer has left the card');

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

// What the board draws besides the checkers: the dice (their faces), the ghosts (where each is,
// and its ring's colour) and the arrows (their colour), for a shown play.
const DRAWN = `(() => ({
  dice: [...document.querySelectorAll('#board .die')].map(e => +e.getAttribute('data-value')),
  ghosts: [...document.querySelectorAll('#board .ghost')].map(g => (g.querySelector('circle, rect').getAttribute('stroke') || '')),
  arrows: document.querySelectorAll('#board .l-arrows > *').length,
  board: ${BOARD}.drawn,
}))()`;
// The AI's play just after the player's on the line to the board's position.
const LAST_AI = `(() => { let n = gammon.game.current; while (n && !(n.kind === 'play' && n.side === 2)) n = n.parent; return n ? { id: n.id, dice: n.dice, steps: n.steps.length } : null; })()`;
// Moves the mouse to the centre of an element (scrolled into view), or to a corner of the window, away from the card.
async function pointAt(p, selector) {
  await p.eval(`document.querySelector(${JSON.stringify(selector)}).scrollIntoView({ block: 'center' })`);
  const at = await p.point(selector);
  await p.burst([['Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y }]]);
}
const pointAway = p => p.burst([['Input.dispatchMouseEvent', { type: 'mouseMoved', x: 1, y: 1 }]]);
const BEST_GREEN = '#2f9e61';

test('36. A chip shows its play on the board, in its colour with its dice, and the board goes back', async () => {
  await browser.withPage({}, async p => {
    await coached(p, null);
    await p.newGame(GAME);
    const mine = await poorPlay(p);
    const before = await p.eval(DRAWN);
    assert.equal(before.ghosts.length, 0, 'nothing shown yet');
    // The better play's chip: the roll it was from, with its dice, and the coach's play in green.
    await pointAt(p, `[data-chip="${mine.id}:best"]`);
    const s = await p.state();
    assert.ok(s.preview && s.preview.color === BEST_GREEN, `the better play is shown, in green: ${JSON.stringify(s.preview)}`);
    assert.ok(!s.preview.text.includes('/'), `its words: ${s.preview.text}`);
    let shown = await p.eval(DRAWN);
    assert.ok(shown.ghosts.length > 0 && shown.ghosts.every(c => c === BEST_GREEN), `ghosts ringed in green: ${JSON.stringify(shown.ghosts)}`);
    assert.ok(shown.arrows > 0, 'and arrows along the way');
    assert.deepEqual(shown.dice, mine.dice, 'the dice drawn are that roll\'s');
    assert.match(await p.text('#message'), /^Coach's choice: /);
    await pointAway(p);
    assert.equal((await p.state()).preview, null, 'the pointer gone: nothing shown');
    assert.deepEqual(await p.eval(DRAWN), before, 'the board as it was');

    // The AI's last play, seen again: its own dice, no grade's colour.
    const ai = await p.eval(LAST_AI);
    assert.ok(ai && ai.steps, `the AI has replied: ${JSON.stringify(ai)}`);
    await pointAt(p, `[data-chip="${ai.id}:played"]`);
    const t = await p.state();
    assert.ok(t.preview && t.preview.color === null, `the AI's play is shown, without a colour: ${JSON.stringify(t.preview)}`);
    shown = await p.eval(DRAWN);
    assert.deepEqual(shown.dice, ai.dice[0] === ai.dice[1] ? [ai.dice[0], ai.dice[0], ai.dice[0], ai.dice[0]] : ai.dice, 'the AI\'s dice');
    assert.ok(shown.ghosts.length > 0 && shown.ghosts.every(c => c === ''), `plain ghosts: ${JSON.stringify(shown.ghosts)}`);
    assert.match(await p.text('#message'), /^Showing: /);
    await pointAway(p);
    assert.equal((await p.state()).preview, null);
    assert.deepEqual(await p.eval(DRAWN), before, 'the board as it was');
  });
});

test('37. A play shown from a focused chip goes when the game moves on', async () => {
  await browser.withPage({}, async p => {
    await coached(p, null);
    await p.newGame(GAME);
    const mine = await poorPlay(p);
    await p.eval(`document.querySelector('[data-chip="${mine.id}:played"]').focus()`);
    const s = await p.state();
    assert.ok(s.preview, 'the focused chip shows its play');
    // Anywhere in what was said: words said within 30 ms of each other are read as one (announce.js batch).
    await p.until(`__said.some(t => t.includes('Showing: '))`, 'the play shown said in the live region');
    await p.eval('gammon.newGame({ seed: 1 })');
    await p.settle();
    assert.equal((await p.state()).preview, null, 'a new game: nothing shown');
    const b = await p.eval(BOARD);
    assert.equal(b.drawn, b.want, 'the start position is drawn');
  });
});

test('38. A tap keeps a play shown; the next tap on the board only puts it back', async () => {
  await browser.withPage({}, async p => {
    await coached(p, null);
    await p.newGame(GAME);
    const mine = await poorPlay(p);
    const s = await toMyChoice(p);
    const slot = s.movable[0];
    await p.tap(`[data-chip="${mine.id}:best"]`);
    let t = await p.state();
    assert.ok(t.preview && t.preview.pinned === `${mine.id}:best`, `the tap keeps the play shown: ${JSON.stringify(t.preview)}`);
    await pointAway(p);
    assert.ok((await p.state()).preview, 'it stays when the pointer leaves');
    // Focusing another chip meanwhile neither shows its play nor says anything
    // (announce() empties the live region at once, so an unchanged region is nothing said).
    await p.until(`document.querySelector('#announcer').textContent !== ''`, 'the live region holding a text');
    assert.equal(await p.eval(`(() => { const r = document.querySelector('#announcer'), t = r.textContent;
      document.querySelector('[data-chip="${mine.id}:played"]').focus(); return r.textContent === t; })()`), true, 'nothing said on focusing another chip');
    assert.equal((await p.state()).preview.pinned, `${mine.id}:best`, 'the kept play is still the one shown');
    await p.tap(`rect.hit[data-slot="${slot}"]`);
    t = await p.state();
    assert.equal(t.preview, null, 'the tap on the board put it back');
    assert.equal(t.steps, s.steps, 'nothing moved');
    assert.equal(await p.count('.l-targets .selected'), 0, 'nothing picked up');
    assert.deepEqual(t.movable, s.movable, 'the checkers that can move are ringed again');
  });
});

test('39. Strong keeps notation and numbers: chips in notation and the expected result; below it, words and no stake', async () => {
  await browser.withPage({}, async p => {
    await coached(p, null);
    await p.newGame(GAME);
    const mine = await poorPlay(p);
    const chips = () => p.eval(`[...document.querySelectorAll('#feedback [data-chip^="${mine.id}:"]')].map(e => e.textContent)`);
    let words = await chips();
    assert.equal(words.length, 2, `the played and the better play: ${JSON.stringify(words)}`);
    assert.ok(words.every(w => !w.includes('/')), `in words: ${JSON.stringify(words)}`);
    assert.equal(await p.visible('#stake'), false, 'no expected result below Strong');
    await choose(p, '#optCoachFor', 'strong', 'coachFor');
    words = await chips();
    assert.ok(words.length === 2 && words.every(w => w.includes('/')), `in notation: ${JSON.stringify(words)}`);
    assert.equal(await p.visible('#stake'), true, 'the expected result at Strong');
    assert.match(await p.text('#stake'), /^Expected result: /);
  });
});

// What lies under a point, as the hover listeners see it: a chip or a Try button, or nothing of the kind.
const UNDER = at => `(() => { const e = document.elementFromPoint(${at.x}, ${at.y}); const c = e && e.closest('[data-chip], [data-act=try]'); return c ? c.outerHTML.slice(0, 80) : null; })()`;

test('40. A mouse resting on a chip shows nothing by itself once the game moves on; a real move does', async () => {
  await browser.withPage({}, async p => {
    await coached(p, null);
    await p.newGame(GAME);
    await poorPlay(p);
    // Counts the pointerover events (Chrome sends one to whatever lies under a resting mouse when the card is drawn again).
    await p.eval(`(() => { window.__overs = 0; addEventListener('pointerover', () => { __overs++; }, true); return 1; })()`);
    const under = [];
    for (let round = 0; round < 3; round++) {
      const s = await toMyChoice(p);
      await p.settle({ coach: true, ms: COACH_MS });
      const sel = '#feedback [data-chip]';
      await p.eval(`document.querySelector('${sel}').scrollIntoView({ block: 'center' })`);
      const at = await p.point(sel);
      await p.burst([['Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y }]]);
      assert.ok((await p.state()).preview, `round ${round}: the chip pointed at shows its play`);
      // The game moves on without the mouse: the play made through the hook, then the AI's whole turn.
      const text = (await p.legal()).at(-1).text;
      await p.eval(`(() => { window.__overs0 = __overs; window.__t0 = performance.now(); return gammon.play(${JSON.stringify(text)}); })()`);
      await p.settle({ coach: true, ms: COACH_MS });
      // Chrome's pointerover for the resting mouse comes a moment after the redraw: wait for one, or 1.5 s.
      await p.until(`__overs > __overs0 || performance.now() - __t0 > 1500`, 'a pointerover for the resting mouse, or 1.5 s');
      await p.settle();
      const t = await p.state();
      if (t.over) break;
      under.push(await p.eval(UNDER(at)));
      assert.equal(t.preview, null, `round ${round} (turn ${s.turn}): nothing shown by itself; under the mouse: ${under.at(-1)}`);
      assert.equal(await p.text('#message'), 'Your turn. Click to roll.', `round ${round}: the player's own line`);
      await pointAway(p);
    }
    assert.ok(under.some(Boolean), `a chip or Try lay under the resting mouse in some round (else this proved nothing): ${JSON.stringify(under)}`);
    // A real move onto a chip still shows its play.
    await pointAt(p, '#feedback [data-chip]');
    const r = await p.state();
    assert.ok(r.preview, 'a real move onto a chip shows its play');
    assert.match(await p.text('#message'), /^(Showing|Coach's choice): /);
  });
});
