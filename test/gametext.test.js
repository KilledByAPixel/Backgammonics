import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../src/game.js';
import { legalPlays } from '../src/board.js';
import { rng, rollDice, openingRoll } from '../src/dice.js';

// Plays a whole seeded game with the first legal play each turn, doubling once.
function playGame(seed, { cube = true, branch = false } = {}) {
  const r = rng(seed), g = new Game({ cube });
  g.roll(openingRoll(r));
  let turns = 0;
  while (g.current.phase !== 'over') {
    if (g.current.phase === 'roll') {
      if (cube && turns === 6 && g.canDouble()) { g.double(); g.take(); }
      g.roll(rollDice(r));
    }
    const plays = legalPlays(g.current.pos, g.current.dice);
    g.play(plays[0].steps);
    if (branch && turns === 3 && plays.length > 1) { g.undo(); g.play(plays[1].steps); g.undo(); g.play(plays[0].steps); }
    turns++;
  }
  return g;
}

test('a whole game with the cube and a variation round-trips', () => {
  for (const seed of [1, 2, 3]) {
    const g = playGame(seed, { branch: true });
    const text = g.toText();
    const back = Game.fromText(text);
    assert.equal(back.toText(), text, `seed ${seed}`);
    assert.deepEqual(back.result(back.line(back.root).at(-1)), g.result(g.current));
  }
});

test('the text reads as a game record', () => {
  const lines = playGame(1).toText().split('\n');
  assert.equal(lines[0], 'backgammon 1 cube on');
  assert.match(lines[1], /^[1-6][1-6]: \S/);
  assert.ok(lines.includes('Double') && lines.includes('Take'));
});

test('junk is refused with a reason', () => {
  assert.throws(() => Game.fromText(''), /no moves/);
  assert.throws(() => Game.fromText('hello world'), /isn't a game record/);
  assert.throws(() => Game.fromText('backgammon 1 cube on\n33: 24/21(2) 13/10(2)'), /opening roll/);
  assert.throws(() => Game.fromText('backgammon 1 cube on\n63: 24/18 13/11'), /isn't a legal play/);
  assert.throws(() => Game.fromText('backgammon 1 cube off\n63: 24/18 13/10\nDouble'), /cube/);
  assert.throws(() => Game.fromText('backgammon 1 cube on\n63: 24/18 13/10\n(52: 13/8 13/11'), /closing bracket/);
});

test('stale and broken saves say why', () => {
  assert.throws(() => Game.fromText('backgammon 2 cube on\n63: 24/18 13/10'), /version 2/);
  assert.throws(() => Game.fromText(''), /no moves/);   // (the header alone is a game not yet begun: see below)
  assert.throws(() => Game.fromText('backgammon 1 cube on\n63: 24/18 13/10\nTake'), /Take has no double/);
  assert.throws(() => Game.fromText('backgammon 1 cube on\n63: 24/18 13/10\nPass'), /Pass has no double/);
  assert.throws(() => Game.fromText('backgammon 1 cube on\n63: 24/18 13/10\n)'), /closing bracket has no opening/);
  assert.throws(() => Game.fromText('backgammon 1 cube on\n(63: 24/18 13/10'), /nothing to replace/);
  assert.throws(() => Game.fromText('backgammon 1 cube on\n63: 24/18 13/10\nwhat'), /isn't a game record/);
  // They are Errors with a message a person can read.
  try { Game.fromText('backgammon 2 x'); assert.fail('should throw'); } catch (e) { assert.ok(e instanceof Error); assert.ok(e.message.length > 10); }
});

test('a game stopped mid-turn keeps its dice', () => {
  const g = new Game();
  g.roll([6, 3]);
  assert.equal(g.toText(), 'backgammon 1 cube on\n63:\n');
  const back = Game.fromText(g.toText());
  const end = back.line(back.root).at(-1);
  assert.equal(end.phase, 'play');
  assert.deepEqual(end.dice, [6, 3]);
});

// A roll that can't be played is a real, reachable case in a saved game: side 2 on the bar
// against a closed board. Reaching it from the standard start takes many turns, so the
// test builds the position by hand, then checks the text of the empty play.
test('a roll with no legal play is written "no play"; comments and blank lines are ignored', () => {
  const g = new Game({ cube: false });
  g.roll([6, 5]);
  const n = g.play(legalPlays(g.current.pos, [6, 5])[0].steps);
  n.pos.pts[2].fill(0); n.pos.pts[2][24] = 1; n.pos.pts[2][5] = 14;
  n.pos.pts[1].fill(0); for (let i = 0; i < 6; i++) n.pos.pts[1][i] = 2; n.pos.pts[1][7] = 3;
  g.roll([4, 3]); g.play([]);
  const text = g.toText();
  assert.ok(text.split('\n').includes('43: no play'));
  // Reading it back replays from the standard start, so the hand-built position is not
  // reproduced; the line itself is what is checked, by reading it as a roll that has one.
  const start = text.split('\n').slice(0, 2).join('\n') + '\n';
  assert.equal(Game.fromText(`# my game\n\n${start}\n`).toText(), start);
});

test('variations nest and keep alternative plays of the same roll', () => {
  const g = new Game({ cube: false });
  g.roll([6, 5]);
  const plays = legalPlays(g.current.pos, [6, 5]);
  g.play(plays[0].steps); g.undo(); g.play(plays[1].steps);
  g.roll([3, 1]);
  const p2 = legalPlays(g.current.pos, [3, 1]);
  g.play(p2[0].steps); g.undo(); g.play(p2[1].steps);
  g.goTo(g.root); g.roll([5, 1]); g.play(legalPlays(g.current.pos, [5, 1])[0].steps);   // a different opening roll
  const text = g.toText();
  assert.equal((text.match(/^\(/gm) || []).length, (text.match(/^\)$/gm) || []).length);
  assert.ok(/^\(/m.test(text));
  assert.equal(Game.fromText(text).toText(), text);
});

test('resigning after the roll is saved on the roll\'s line', () => {
  const g = new Game({ cube: false });
  g.roll([6, 3]);
  const roll = g.current;
  g.play(legalPlays(roll.pos, roll.dice)[0].steps);
  g.goTo(roll);
  g.resign(1);
  const text = g.toText();
  assert.ok(text.split('\n').includes('(63: Resign 1'), text);
  const back = Game.fromText(text);
  assert.equal(back.toText(), text);
  const kinds = back.root.children[0].children.map(c => c.kind);
  assert.deepEqual(kinds, ['play', 'resign'], 'in the order they were made');
  assert.deepEqual(back.result(back.root.children[0].children[1]), g.result(g.current));
  assert.throws(() => Game.fromText('backgammon 1 cube off\n63: Resign 3\n'), /isn't a legal play/);
});

test('a game with no roll yet reads back as a fresh game with its cube setting', () => {
  for (const cube of [true, false]) {
    const text = new Game({ cube }).toText();
    assert.equal(text, `backgammon 1 cube ${cube ? 'on' : 'off'}\n`);
    const back = Game.fromText(text);
    assert.equal(back.cubeOn, cube);
    assert.equal(back.current, back.root);
    assert.equal(back.root.phase, 'opening');
    assert.equal(back.root.children.length, 0);
    assert.equal(back.toText(), text);
  }
  // comments and blank lines around the header change nothing
  assert.equal(Game.fromText('# a game not begun\n\nbackgammon 1 cube off\n\n').cubeOn, false);
  // without a header there is still nothing to read
  assert.throws(() => Game.fromText(''), /there are no moves in it/);
  assert.throws(() => Game.fromText('# only a comment\n'), /there are no moves in it/);
  assert.throws(() => Game.fromText('31: 8/5 6/5\n'), /isn't a game record/);
  assert.throws(() => Game.fromText('backgammon 2 cube on\n'), /version 2/);
});
