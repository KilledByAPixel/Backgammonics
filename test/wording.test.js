import { test } from 'node:test';
import assert from 'node:assert/strict';
import { COACH_FOR, resolveLevel, playWords, gradeLabel, levelGrade, lossText, verdict, describe, praise, cubeVerdict, describeCube, luckText, hideAnswer, positionNotes } from '../src/wording.js';
import { formatPlay } from '../src/board.js';
import { stepWords } from '../src/access.js';
import { setup } from './helpers.js';

const B = { level: 'beginner' }, C = { level: 'club' }, S = { level: 'strong' };
const one = (fact, ctx) => { const out = describe([fact], ctx); assert.equal(out.length, 1); return out[0]; };
// The sentence for a fact at each level: [beginner, club, strong].
// The race is said only beside one other fact: here beside a checker taken off.
const OFF = { kind: 'bearoff', which: 'off', played: 0, best: 1, wasted: 0 };
const raceLine = (fact, ctx) => { const out = describe([fact, OFF], ctx); assert.equal(out.length, 2); return out[0]; };
const raceDeck = (fact, sentences) => assert.deepEqual([B, C, S].map(ctx => raceLine(fact, ctx)), sentences);
const deck = (fact, sentences) => assert.deepEqual([B, C, S].map(ctx => describe([fact], ctx)), sentences.map(s => s === null ? [] : [s]));

// ------------------------------------------------------------------ levels and grades

test('who the coach explains for', () => {
  assert.deepEqual(COACH_FOR, [{ key: 'auto', name: 'Match the AI level' }, { key: 'beginner', name: 'Beginner' }, { key: 'club', name: 'Improving player' }, { key: 'strong', name: 'Strong player' }]);
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7, 8].map(l => resolveLevel('auto', l)), ['beginner', 'beginner', 'beginner', 'club', 'club', 'club', 'club', 'club', 'club']);
  assert.equal(resolveLevel('strong', 0), 'strong');
  assert.equal(resolveLevel('beginner', 8), 'beginner');
});

test('auto never resolves to strong', () => {
  for (let i = 0; i < 9; i++) assert.notEqual(resolveLevel('auto', i), 'strong');
  assert.equal(resolveLevel('auto', 2), 'beginner');
  assert.equal(resolveLevel('auto', 8), 'club');
  assert.equal(resolveLevel('strong', 0), 'strong');
});

test('playWords: words below strong, notation at strong', () => {
  const steps = [{ from: 24, to: 21, hit: false }, { from: 21, to: 17, hit: true }];   // bar/22 22/18*
  assert.equal(playWords(steps, 'beginner'), stepWords(steps));
  assert.equal(playWords(steps, 'club'), stepWords(steps));
  assert.equal(playWords(steps, 'strong'), formatPlay(steps));
  assert.doesNotMatch(playWords(steps, 'beginner'), /\//);
  assert.equal(playWords(steps, 'beginner'), 'bar to 22, 22 to 18, hitting');
});

test('playWords: the awkward plays', () => {
  const four = [12, 12, 12, 12].map(from => ({ from, to: from - 4, hit: false }));              // a double 4: 13/9(4)
  assert.equal(playWords(four, 'beginner'), '13 to 9, four times');
  const hitFromBar = [{ from: 24, to: 20, hit: true }, { from: 12, to: 10, hit: false }];       // bar/21* 13/11
  assert.equal(playWords(hitFromBar, 'club'), 'bar to 21, hitting, 13 to 11');
  const off = [{ from: 5, to: -1, hit: false }, { from: 5, to: -1, hit: false }];                // 6/off(2)
  assert.equal(playWords(off, 'beginner'), '6 off, twice');
  const oneDie = [{ from: 7, to: 2, hit: false }];                                               // a roll only one die of which plays
  assert.equal(playWords(oneDie, 'beginner'), '8 to 3');
  assert.equal(playWords(oneDie, 'strong'), formatPlay(oneDie));
});

test('club is told the loss as the beginner is', () => {
  const g = { grade: 'blunder', loss: 0.319, wrLoss: 0.12 };
  assert.equal(lossText(g, 'club'), lossText(g, 'beginner'));
  assert.equal(lossText(g, 'club'), 'gave up about 12 games in 100');
  assert.equal(lossText(g, 'strong'), '−0.319');
});

test('grades as each level sees them', () => {
  const g = grade => ({ grade });
  assert.equal(gradeLabel('blunder', 'beginner'), 'Big mistake');
  assert.equal(gradeLabel('good', 'beginner'), 'Good move');
  assert.equal(gradeLabel('blunder', 'strong'), 'Blunder');
  assert.equal(gradeLabel('inaccuracy', 'club'), 'Inaccuracy');
  // Beginners are not shown inaccuracies as faults.
  assert.deepEqual(levelGrade(g('inaccuracy'), 'beginner'), { key: 'good', label: 'Good move', color: '#4f9fd6', ink: '#1d1d1d', flagged: false });
  assert.deepEqual(levelGrade(g('inaccuracy'), 'club'), { key: 'inaccuracy', label: 'Inaccuracy', color: '#d9b43a', ink: '#1d1d1d', flagged: true });
  assert.deepEqual(levelGrade(g('inaccuracy'), 'strong'), { key: 'inaccuracy', label: 'Inaccuracy', color: '#d9b43a', ink: '#1d1d1d', flagged: true });
  for (const level of ['beginner', 'club', 'strong']) {
    assert.deepEqual(levelGrade(g('best'), level), { key: 'best', label: 'Best move', color: '#2f9e61', ink: '#1d1d1d', flagged: false });
    assert.equal(levelGrade(g('good'), level).flagged, false);
    assert.equal(levelGrade(g('mistake'), level).flagged, true);
    assert.equal(levelGrade(g('blunder'), level).key, 'blunder');
  }
});

test('the loss, in games for beginners and improving players and in equity for strong ones', () => {
  assert.equal(lossText({ grade: 'mistake', loss: 0.081, wrLoss: 0.057 }, 'beginner'), 'gave up about 6 games in 100');
  assert.equal(lossText({ grade: 'mistake', loss: 0.081, wrLoss: 0.057 }, 'club'), 'gave up about 6 games in 100');
  assert.equal(lossText({ loss: 0.081, wrLoss: 0.057 }, 'strong'), '−0.081');
  assert.equal(lossText({ loss: 0.03, wrLoss: 0.012 }, 'beginner'), 'gave up about 1 game in 100');
  assert.equal(lossText({ grade: 'good', loss: 0.015, wrLoss: 0.002 }, 'beginner'), 'gave up less than 1 game in 100');
  // A loss that is mostly gammons: hardly any games, but points. Beside a
  // fault it is given in points, never as "less than 1 game".
  assert.equal(lossText({ grade: 'mistake', loss: 0.058, wrLoss: 0.002 }, 'beginner'), 'gave up about 6 points in 100 games');
  assert.equal(lossText({ grade: 'blunder', loss: 0.246, wrLoss: 0 }, 'beginner'), 'gave up about 25 points in 100 games');
  assert.equal(lossText({ grade: 'inaccuracy', loss: 0.03, wrLoss: 0.004 }, 'beginner'), 'gave up about 3 points in 100 games');
  assert.equal(lossText({ grade: 'mistake', loss: 0.058, wrLoss: 0.03 }, 'beginner'), 'gave up about 3 games in 100');
  assert.equal(lossText({ grade: 'mistake', loss: 0.058, wrLoss: 0.002 }, 'strong'), '−0.058');
});

test('the headline', () => {
  const steps = (a, b) => [{ from: a, to: b, die: a - b, hit: false }];
  const PLAYED = [{ from: 12, to: 8 }, { from: 5, to: 4 }], BEST = [{ from: 7, to: 4 }, { from: 5, to: 4 }];   // 13/9 6/5, 8/5 6/5
  const g = grade => ({ grade, loss: 0.081, wrLoss: 0.057, played: { steps: PLAYED }, best: { steps: BEST } });
  for (const level of ['beginner', 'club', 'strong']) assert.equal(verdict(g('best'), level, levelGrade(g('best'), level)), 'Best move.');
  assert.equal(verdict(g('mistake'), 'strong', levelGrade(g('mistake'), 'strong')), 'Mistake. Played 13/9 6/5. Better was 8/5 6/5.');
  assert.equal(verdict(g('mistake'), 'club'), 'Mistake. Played 13 to 9, 6 to 5. Better was 8 to 5, 6 to 5.', 'the shown grade is worked out when not given');
  assert.equal(verdict(g('blunder'), 'beginner'), 'Big mistake. Played 13 to 9, 6 to 5. Better was 8 to 5, 6 to 5.');
  assert.equal(verdict(g('inaccuracy'), 'strong'), 'Inaccuracy. Played 13/9 6/5. Better was 8/5 6/5.');
  // Not a fault at this level: the better play is named without blame.
  assert.equal(verdict(g('inaccuracy'), 'beginner'), 'Good move. Played 13 to 9, 6 to 5. A little better was 8 to 5, 6 to 5.');
  assert.equal(verdict(g('good'), 'strong'), 'Good. Played 13/9 6/5. A little better was 8/5 6/5.');
  const one = { grade: 'mistake', played: { steps: steps(12, 8) }, best: { steps: steps(7, 3) } };
  assert.equal(verdict(one, 'strong'), 'Mistake. Played 13/9. Better was 8/4.');
});

test('the verdict has no notation below strong', () => {
  const played = [{ from: 24, to: 20, hit: true }, { from: 12, to: 10 }], best = [{ from: 12, to: 8 }, { from: 12, to: 10 }];
  for (const grade of ['mistake', 'blunder', 'inaccuracy', 'good']) {
    const g = { grade, loss: 0.2, wrLoss: 0.1, played: { steps: played }, best: { steps: best } };
    for (const level of ['beginner', 'club']) {
      const v = verdict(g, level);
      assert.doesNotMatch(v, /\//, v);
      assert.match(v, /^[A-Za-z ]+\. Played .+\. (A little b|B)etter was .+\.$/);
    }
    assert.match(verdict(g, 'strong'), /bar\/21\*/);
  }
});

// ------------------------------------------------------------------ the copy deck: checker plays
// Points in facts are indexes (4 is the 5-point). Club is the beginner's
// sentence; where that sentence has no number and the strong form has
// percentages, they are added in brackets before the full stop (gammons and
// backgammons). Where the beginner's sentence states the number already (the
// cube sentences), nothing is added.

test('a missed hit', () => {
  // The plan's sentence. (In play a hit on the 5-point sends a checker back 5
  // pips, not 20; the words are tested here, the numbers in explain.test.js.)
  deck({ kind: 'hit', which: 'missed', point: 4, pips: 20, count: 1, playedHits: 0 }, [
    'You could have hit the checker on your 5-point and sent it back 20 pips.',
    'You could have hit the checker on your 5-point and sent it back 20 pips.',
    'Missed hit on the 5-point (20 pips).',
  ]);
  deck({ kind: 'hit', which: 'missed', point: 6, pips: 7, count: 1, playedHits: 0 }, [
    'You could have hit the checker on your bar-point and sent it back 7 pips.',
    'You could have hit the checker on your bar-point and sent it back 7 pips.',
    'Missed hit on the bar-point (7 pips).',
  ]);
  // Under 4 pips the number is left out: the hit matters, the pips do not.
  deck({ kind: 'hit', which: 'missed', point: 1, pips: 2, count: 1, playedHits: 0 }, [
    'You could have hit the checker on your 2-point.',
    'You could have hit the checker on your 2-point.',
    'Missed hit on the 2-point.',
  ]);
  deck({ kind: 'hit', which: 'missed', point: 3, pips: 4, count: 1, playedHits: 0 }, [
    'You could have hit the checker on your 4-point and sent it back 4 pips.',
    'You could have hit the checker on your 4-point and sent it back 4 pips.',
    'Missed hit on the 4-point (4 pips).',
  ]);
  deck({ kind: 'hit', which: 'missed', point: 1, pips: 3, count: 2, playedHits: 0 }, ['You could have hit 2 checkers.', 'You could have hit 2 checkers.', 'Missed hits on 2 checkers.']);
  // The best play hits two checkers and the played one neither.
  deck({ kind: 'hit', which: 'missed', point: 4, pips: 8, count: 2, playedHits: 0 }, [
    'You could have hit 2 checkers and sent them back 8 pips in all.',
    'You could have hit 2 checkers and sent them back 8 pips in all.',
    'Missed hits on 2 checkers (8 pips).',
  ]);
  // A hit the played play made is no reason for its grade: nothing is said.
  deck({ kind: 'hit', which: 'made', point: 6, pips: 7, count: 1, playedHits: 1 }, [null, null, null]);
});

test('shots', () => {
  deck({ kind: 'shots', played: 11, best: 0, blots: 1 }, [
    'That leaves a checker alone where 11 rolls in 36 hit it; the better play leaves none.',
    'That leaves a checker alone where 11 rolls in 36 hit it; the better play leaves none.',
    'Leaves 11 shots; the better play leaves none.',
  ]);
  deck({ kind: 'shots', played: 20, best: 11, blots: 2 }, [
    'That leaves checkers alone where 20 rolls in 36 hit one of them; after the better play only 11 rolls hit.',
    'That leaves checkers alone where 20 rolls in 36 hit one of them; after the better play only 11 rolls hit.',
    'Leaves 20 shots; the better play leaves 11.',
  ]);
  assert.equal(one({ kind: 'shots', played: 12, best: 1, blots: 1 }, B), 'That leaves a checker alone where 12 rolls in 36 hit it; after the better play only 1 roll hits.');
  deck({ kind: 'shots', played: 36, best: 13, blots: 2 }, [
    'That leaves checkers alone where every roll hits one of them; after the better play only 13 rolls hit.',
    'That leaves checkers alone where every roll hits one of them; after the better play only 13 rolls hit.',
    'Leaves 36 shots; the better play leaves 13.',
  ]);
  assert.equal(one({ kind: 'shots', played: 36, best: 0, blots: 1 }, B), 'That leaves a checker alone where every roll hits it; the better play leaves none.');
  // One roll is one roll.
  deck({ kind: 'shots', played: 1, best: 0, blots: 1 }, [
    'That leaves a checker alone where 1 roll in 36 hits it; the better play leaves none.',
    'That leaves a checker alone where 1 roll in 36 hits it; the better play leaves none.',
    'Leaves 1 shot; the better play leaves none.',
  ]);
  assert.equal(one({ kind: 'shots', played: 1, best: 0, blots: 2 }, B), 'That leaves checkers alone where 1 roll in 36 hits one of them; the better play leaves none.');
  // Fewer shots after the played play: not a reason against it.
  deck({ kind: 'shots', played: 4, best: 12, blots: 1 }, [null, null, null]);
});

test('points missed and broken', () => {
  deck({ kind: 'point', which: 'missed', point: 4, name: 'home' }, [
    'You could have made your 5-point, a strong point in your home board.',
    'You could have made your 5-point, a strong point in your home board.',
    'Misses the 5-point.',
  ]);
  // Only the 4-, 5- and 6-points are called strong.
  assert.equal(one({ kind: 'point', which: 'missed', point: 3, name: 'home' }, B), 'You could have made your 4-point, a strong point in your home board.');
  assert.equal(one({ kind: 'point', which: 'missed', point: 1, name: 'home' }, B), 'You could have made your 2-point, in your home board.');
  deck({ kind: 'point', which: 'missed', point: 6, name: 'bar' }, [
    'You could have made your bar-point, next to your home board.',
    'You could have made your bar-point, next to your home board.',
    'Misses the bar-point.',
  ]);
  deck({ kind: 'point', which: 'missed', point: 19, name: 'anchor' }, [
    'You could have made your 20-point, a safe point in their home board.',
    'You could have made your 20-point, a safe point in their home board.',
    'Misses the 20-point anchor.',
  ]);
  deck({ kind: 'point', which: 'missed', point: 8, name: 'outer' }, ['You could have made your 9-point.', 'You could have made your 9-point.', 'Misses the 9-point.']);
  deck({ kind: 'point', which: 'broken', point: 7, name: 'outer' }, [
    'That gives up your 8-point; the better play keeps it.',
    'That gives up your 8-point; the better play keeps it.',
    'Breaks the 8-point.',
  ]);
  deck({ kind: 'point', which: 'broken', point: 19, name: 'anchor' }, [
    'That gives up your 20-point, a safe point in their home board; the better play keeps it.',
    'That gives up your 20-point, a safe point in their home board; the better play keeps it.',
    'Breaks the 20-point anchor.',
  ]);
  deck({ kind: 'point', which: 'made', point: 6, name: 'bar' }, [null, null, null]);
});

test('primes', () => {
  deck({ kind: 'prime', played: 3, best: 4, before: 3 }, [
    'The better play builds a wall of 4 points in a row, which is hard to get past.',
    'The better play builds a wall of 4 points in a row, which is hard to get past.',
    'The better play makes a 4-prime.',
  ]);
  // The best play only keeps what was there, and the played one breaks it.
  deck({ kind: 'prime', played: 3, best: 5, before: 5 }, [
    'The better play has a wall of 5 points in a row, which is hard to get past.',
    'The better play has a wall of 5 points in a row, which is hard to get past.',
    'The better play keeps the 5-prime.',
  ]);
});

test('no prime sentence for a run under four points', () => {
  deck({ kind: 'prime', played: 2, best: 3, before: 2 }, [null, null, null]);
  deck({ kind: 'prime', played: 1, best: 2, before: 1 }, [null, null, null]);
  // Nor when the played play's run is as long.
  deck({ kind: 'prime', played: 4, best: 4, before: 4 }, [null, null, null]);
});

test('no missed-hit sentence when the played play hit too', () => {
  deck({ kind: 'hit', which: 'missed', point: 4, pips: 5, count: 1, playedHits: 1 }, [null, null, null]);
});

test('the race', () => {
  raceDeck({ kind: 'race', lead: -12 }, ['It is a race, and you are 12 pips behind.', 'It is a race, and you are 12 pips behind.', 'Race: 12 pips behind.']);
  raceDeck({ kind: 'race', lead: 15 }, ['It is a race, and you are 15 pips ahead.', 'It is a race, and you are 15 pips ahead.', 'Race: 15 pips ahead.']);
  raceDeck({ kind: 'race', lead: 1 }, ['It is a race, and you are 1 pip ahead.', 'It is a race, and you are 1 pip ahead.', 'Race: 1 pip ahead.']);
  raceDeck({ kind: 'race', lead: 0 }, ['It is a race, and the pip counts are level.', 'It is a race, and the pip counts are level.', 'Race: level.']);
});

test('gammons', () => {
  deck({ kind: 'gammon', played: 0.2, best: 0.3, side: 'win' }, [
    'The better play wins a double game more often.',
    'The better play wins a double game more often (30% against 20%).',
    'Gives up gammon chances (30% against 20%).',
  ]);
  deck({ kind: 'gammon', played: 0.25, best: 0.15, side: 'lose' }, [
    'That loses a double game more often than the better play.',
    'That loses a double game more often than the better play (25% against 15%).',
    'Risks more gammons (25% against 15%).',
  ]);
});

test('backgammons', () => {
  deck({ kind: 'backgammon', played: 0.4, best: 0.15, side: 'lose' }, [
    'That loses a triple game more often than the better play.',
    'That loses a triple game more often than the better play (40% against 15%).',
    'Risks more backgammons (40% against 15%).',
  ]);
  deck({ kind: 'backgammon', played: 0.01, best: 0.06, side: 'win' }, [
    'The better play wins a triple game more often.',
    'The better play wins a triple game more often (6% against 1%).',
    'Gives up backgammon chances (6% against 1%).',
  ]);
});

test('bearing off', () => {
  deck({ kind: 'bearoff', which: 'off', played: 0, best: 1, wasted: 0 }, [
    'Taking a checker off was better.',
    'Taking a checker off was better.',
    'Bearing off was better.',
  ]);
  deck({ kind: 'bearoff', which: 'off', played: 1, best: 2, wasted: 0 }, [
    'Taking 2 checkers off was better.',
    'Taking 2 checkers off was better.',
    'Bearing off 2 checkers was better.',
  ]);
  deck({ kind: 'bearoff', which: 'safe', played: 1, best: 0, wasted: 0 }, [
    'It was better not to take a checker off here.',
    'It was better not to take a checker off here.',
    'Not bearing off was better.',
  ]);
  deck({ kind: 'bearoff', which: 'safe', played: 2, best: 1, wasted: 0 }, [
    'It was better to take fewer checkers off here.',
    'It was better to take fewer checkers off here.',
    'Bearing off fewer was better.',
  ]);
});

const ALL = [
  { kind: 'hit', which: 'missed', point: 19, pips: 20, count: 1, playedHits: 0 },
  { kind: 'shots', played: 11, best: 0, blots: 1 },
  { kind: 'shots', played: 20, best: 11, blots: 2 },
  { kind: 'point', which: 'missed', point: 4, name: 'home' },
  { kind: 'point', which: 'missed', point: 6, name: 'bar' },
  { kind: 'point', which: 'missed', point: 19, name: 'anchor' },
  { kind: 'point', which: 'broken', point: 20, name: 'anchor' },
  { kind: 'point', which: 'broken', point: 7, name: 'outer' },
  { kind: 'prime', played: 3, best: 4, before: 3 },
  { kind: 'prime', played: 3, best: 5, before: 5 },
  { kind: 'race', lead: -12 },
  { kind: 'gammon', played: 0.2, best: 0.3, side: 'win' },
  { kind: 'gammon', played: 0.25, best: 0.15, side: 'lose' },
  { kind: 'backgammon', played: 0.4, best: 0.15, side: 'lose' },
  { kind: 'backgammon', played: 0.01, best: 0.06, side: 'win' },
  { kind: 'hit', which: 'missed', point: 4, pips: 8, count: 2, playedHits: 0 },
  { kind: 'bearoff', which: 'off', played: 0, best: 1, wasted: 0 },
  { kind: 'bearoff', which: 'safe', played: 1, best: 0, wasted: 0 },
];
const CUBE_FACTS = [{ kind: 'winchance', value: 0.7 }, { kind: 'gammons', value: 0.4, side: 'win' }, { kind: 'gammons', value: 0.4, side: 'lose' }, { kind: 'volatile', value: 0.45 }, { kind: 'toogood' }];

test('at most two sentences, in the order of the facts', () => {
  assert.deepEqual(describe(ALL, S), ['Missed hit on the 20-point (20 pips).', 'Leaves 11 shots; the better play leaves none.']);
  // A fact with nothing to say doesn't use up a place.
  assert.deepEqual(describe([{ kind: 'hit', which: 'made', point: 6, pips: 7, count: 1, playedHits: 1 }, ALL[3], ALL[8], ALL[10]], S), ['Misses the 5-point.', 'The better play makes a 4-prime.']);
  // The race is where things stand, not what the played play did worse: it
  // is said beside exactly one fact about the plays, never alone, and gives
  // way when two such facts are there to be said.
  const race = { kind: 'race', lead: 72 }, gammon = { kind: 'gammon', played: 0.2, best: 0.3, side: 'win' }, off = { kind: 'bearoff', which: 'off', played: 0, best: 1, wasted: 0 };
  assert.deepEqual(describe([race, gammon, off], S), ['Gives up gammon chances (30% against 20%).', 'Bearing off was better.']);
  assert.deepEqual(describe([race, off], S), ['Race: 72 pips ahead.', 'Bearing off was better.']);
  assert.deepEqual(describe([race], S), [], 'never the only sentence');
  assert.deepEqual(describe([race], B), []);
  assert.deepEqual(describe([race, { kind: 'point', which: 'made', point: 6, name: 'bar' }], S), [], 'a fact with nothing to say is no company');
  assert.deepEqual(describe([], B), []);
  assert.deepEqual(describe([{ kind: 'unknown' }], B), []);
  assert.deepEqual(describe([ALL[10], OFF], {}), ['It is a race, and you are 12 pips behind.', 'Taking a checker off was better.'], 'beginner when no level is given');
});

test('someone else\'s play', () => {
  const ai = { level: 'beginner', who: 'The AI', whose: 'its' }, light = { level: 'beginner', who: 'Light', whose: 'Light\'s' };
  assert.equal(one(ALL[0], ai), 'The AI could have hit the checker on its 20-point and sent it back 20 pips.');
  assert.equal(one(ALL[3], ai), 'The AI could have made its 5-point, a strong point in its home board.');
  assert.equal(one(ALL[3], light), 'Light could have made Light\'s 5-point, a strong point in Light\'s home board.');
  assert.equal(one(ALL[3], { level: 'beginner', who: 'Dark' }), 'Dark could have made its 5-point, a strong point in its home board.', '"its" when no possessive is given');
  assert.equal(one(ALL[5], ai), 'The AI could have made its 20-point, a safe point in the other side\'s home board.');
  assert.equal(one(ALL[7], ai), 'That gives up its 8-point; the better play keeps it.');
  assert.equal(raceLine(ALL[10], ai), 'It is a race, and the AI is 12 pips behind.');
  assert.equal(raceLine(ALL[10], light), 'It is a race, and Light is 12 pips behind.');
  assert.equal(raceLine(ALL[10], { level: 'beginner', who: 'You', whose: 'your' }), 'It is a race, and you are 12 pips behind.');
  assert.equal(one({ kind: 'hit', which: 'missed', point: 1, pips: 2, count: 1, playedHits: 0 }, ai), 'The AI could have hit the checker on its 2-point.');
  // The terse form names no one.
  assert.equal(one(ALL[0], { level: 'strong', who: 'The AI', whose: 'its' }), 'Missed hit on the 20-point (20 pips).');
});

// ------------------------------------------------------------------ the copy deck: the cube

// A cube grade as gradeCube gives it: what was done, what was right, the
// engine's cube decision and the facts (the win chance is the decider's).
const cg = (action, right, win, double = 'take', more = []) => ({ grade: action === right ? 'best' : 'mistake', loss: action === right ? 0 : 0.1, action, right, cube: { double }, facts: [{ kind: 'winchance', value: win }, ...more] });
const cubeDeck = (g, sentences) => assert.deepEqual(['beginner', 'club', 'strong'].map(level => cubeVerdict(g, level)), sentences);

test('cube verdicts', () => {
  cubeDeck(cg('roll', 'double', 0.78), [
    'You could have doubled: you win about 78 games in 100 from here.',
    'You could have doubled: you win about 78 games in 100 from here.',
    'Missed double (78%).',
  ]);
  cubeDeck(cg('double', 'roll', 0.6, 'no'), [
    'Too soon to double: at about 60 in 100 you give away the cube for little.',
    'Too soon to double: at about 60 in 100 you give away the cube for little.',
    'Not a double yet (60%).',
  ]);
  cubeDeck(cg('take', 'pass', 0.18, 'pass'), [
    'Passing was better: you win only about 18 games in 100, and you need about 25 to take.',
    'Passing was better: you win only about 18 games in 100, and you need about 25 to take.',
    'Pass: 18% is below the take point.',
  ]);
  cubeDeck(cg('pass', 'take', 0.32), [
    'You could have taken: you still win about 32 games in 100, more than the 25 you need.',
    'You could have taken: you still win about 32 games in 100, more than the 25 you need.',
    'Take: 32% is enough.',
  ]);
  cubeDeck(cg('double', 'roll', 0.9, 'toogood'), [
    'Better not to double: you can play on and win a double game.',
    'Better not to double: you can play on and win a double game.',
    'Too good to double: play on for the gammon.',
  ]);
  cubeDeck(cg('double', 'double', 0.72), ['Right to double.', 'Right to double.', 'Right to double.']);
  cubeDeck(cg('take', 'take', 0.3), ['Right to take.', 'Right to take.', 'Right to take.']);
  cubeDeck(cg('pass', 'pass', 0.15, 'pass'), ['Right to pass.', 'Right to pass.', 'Right to pass.']);
  cubeDeck(cg('roll', 'roll', 0.55, 'no'), ['Right not to double.', 'Right not to double.', 'Right not to double.']);
  const eight = [cg('roll', 'double', 0.78), cg('double', 'roll', 0.6, 'no'), cg('double', 'double', 0.72), cg('double', 'roll', 0.9, 'toogood'),
    cg('take', 'take', 0.3), cg('take', 'pass', 0.18, 'pass'), cg('pass', 'pass', 0.15, 'pass'), cg('pass', 'take', 0.32)];
  for (const level of ['beginner', 'club', 'strong']) assert.equal(new Set(eight.map(g => cubeVerdict(g, level))).size, 8, `eight different sentences for ${level}`);
});

test('cube verdicts say no number that does not fit the sentence', () => {
  // A take that is wrong at 30 in 100 is wrong for its gammons, not for
  // falling short of 25: the sentence about 25 would be false.
  cubeDeck(cg('take', 'pass', 0.3, 'pass'), ['Passing was better.', 'Passing was better.', 'Pass.']);
  cubeDeck(cg('take', 'pass', 0.3, 'pass', [{ kind: 'gammons', value: 0.4, side: 'lose' }]), [
    'Passing was better: too many of the losses from here are double games.',
    'Passing was better: too many of the losses from here are double games.',
    'Pass: too many gammons.',
  ]);
  // A pass that is wrong at 23 in 100 (owning the cube makes up the rest).
  cubeDeck(cg('pass', 'take', 0.23), ['You could have taken.', 'You could have taken.', 'Take.']);
  cubeDeck(cg('pass', 'take', 0.25), ['You could have taken.', 'You could have taken.', 'Take.']);
  // No win chance among the facts: the plain sentence.
  assert.equal(cubeVerdict({ action: 'roll', right: 'double', cube: { double: 'take' }, facts: [] }, 'beginner'), 'You could have doubled.');
  assert.equal(cubeVerdict({ action: 'roll', right: 'double', cube: { double: 'take' }, facts: [] }, 'strong'), 'Missed double.');
  assert.equal(cubeVerdict({ action: 'double', right: 'roll', cube: { double: 'no' }, facts: [] }, 'beginner'), 'Too soon to double.');
});

test('someone else\'s cube', () => {
  const ai = { who: 'The AI', whose: 'its' };
  assert.equal(cubeVerdict(cg('roll', 'double', 0.78), 'beginner', ai), 'The AI could have doubled: it wins about 78 games in 100 from here.');
  assert.equal(cubeVerdict(cg('double', 'roll', 0.6, 'no'), 'beginner', ai), 'Too soon to double: at about 60 in 100 it gives away the cube for little.');
  assert.equal(cubeVerdict(cg('take', 'pass', 0.18, 'pass'), 'beginner', ai), 'Passing was better: it wins only about 18 games in 100, and it needs about 25 to take.');
  assert.equal(cubeVerdict(cg('pass', 'take', 0.32), 'beginner', ai), 'The AI could have taken: it still wins about 32 games in 100, more than the 25 it needs.');
  assert.equal(cubeVerdict(cg('double', 'roll', 0.9, 'toogood'), 'beginner', ai), 'Better not to double: it can play on and win a double game.');
});

test('what else there is to say about a cube position', () => {
  const lines = level => describeCube(CUBE_FACTS.slice(0, 2).concat(CUBE_FACTS[3], CUBE_FACTS[4]), { level });
  assert.deepEqual(lines('beginner'), ['You win a double game about 40 times in 100 from here.', 'The next roll can change a lot.']);
  assert.deepEqual(lines('club'), ['You win a double game about 40 times in 100 from here.', 'The next roll can change a lot.']);
  assert.deepEqual(lines('strong'), ['Gammons: 40%.', 'Volatile position.']);
  assert.deepEqual(describeCube([CUBE_FACTS[2]], B), ['You lose a double game about 40 times in 100 from here.']);
  assert.deepEqual(describeCube([CUBE_FACTS[2]], S), ['Gammon risk: 40%.']);
  assert.deepEqual(describeCube([CUBE_FACTS[1]], { level: 'beginner', who: 'The AI', whose: 'its' }), ['The AI wins a double game about 40 times in 100 from here.']);
  // The win chance and "too good" are in the verdict already.
  assert.deepEqual(describeCube([CUBE_FACTS[0], CUBE_FACTS[4]], B), []);
});

// ------------------------------------------------------------------ the rules of the voice

test('beginners and improving players are spared the jargon', () => {
  const grades = [cg('roll', 'double', 0.78), cg('double', 'roll', 0.6, 'no'), cg('double', 'double', 0.72), cg('double', 'roll', 0.9, 'toogood'),
    cg('take', 'take', 0.3), cg('take', 'pass', 0.18, 'pass'), cg('take', 'pass', 0.3, 'pass', [CUBE_FACTS[2]]), cg('pass', 'pass', 0.15, 'pass'), cg('pass', 'take', 0.32)];
  for (const level of ['beginner', 'club']) {
    const lines = [];
    for (const f of ALL) lines.push(...describe([f], { level }), ...describe([f], { level, who: 'The AI', whose: 'its' }));
    lines.push(raceLine(ALL[10], { level }), raceLine(ALL[10], { level, who: 'The AI', whose: 'its' }));
    for (const f of CUBE_FACTS) lines.push(...describeCube([f], { level }));
    for (const g of grades) lines.push(cubeVerdict(g, level));
    assert.ok(lines.length > 40);
    for (const line of lines) assert.doesNotMatch(line, /equity|prime|anchor|volatile|cubeful|gammon/i, line);
  }
});

test('plain sentences: a capital, a full stop, no exclamation mark', () => {
  const lines = [];
  for (const level of ['beginner', 'club', 'strong']) {
    for (const f of ALL) lines.push(...describe([f], { level }));
    lines.push(raceLine(ALL[10], { level }));
    for (const f of CUBE_FACTS) lines.push(...describeCube([f], { level }));
  }
  lines.push(luckText('very lucky', 'You'), ...positionNotes(setup({ bar: 2, 6: 13 }, { 6: 15 }), 1));
  for (const line of lines) assert.match(line, /^[A-Z][^!]*\.$/, line);
});

// ------------------------------------------------------------------ luck, hiding, notes

test('luck', () => {
  assert.equal(luckText('lucky', 'You'), 'Lucky roll for you.');
  assert.equal(luckText('very lucky', 'You'), 'Very lucky roll for you.');
  assert.equal(luckText('unlucky', 'The AI'), 'Unlucky roll for the AI.');
  assert.equal(luckText('very unlucky', 'Light'), 'Very unlucky roll for Light.');
  assert.equal(luckText('', 'You'), '');
});

test('find it yourself: the better play is blanked wherever it is named', () => {
  const lines = ['Mistake: 13/9 6/5 — better was 8/5 6/5.', 'The coach liked 8/5 6/5, and 8/5 6/5 again.', 'Misses the 5-point.'];
  assert.deepEqual(hideAnswer(lines, ['8/5 6/5']), ['Mistake: 13/9 6/5 — better was ….', 'The coach liked …, and … again.', 'Misses the 5-point.']);
  // A play that is part of another's text: the longer one goes first, whole.
  assert.deepEqual(hideAnswer(['Better was 24/18 13/11; 24/18 was close.'], ['24/18', '24/18 13/11']), ['Better was …; … was close.']);
  // Characters that mean something in a pattern are plain text here.
  assert.deepEqual(hideAnswer(['Better was 13/7*/6 or 6/5(2).'], ['13/7*/6', '6/5(2)']), ['Better was … or ….']);
  assert.deepEqual(hideAnswer(lines, []), lines);
});

test('notes on a position', () => {
  // Side 1 has three checkers on the bar; side 2 holds its own home board.
  const barred = setup({ bar: 3, 6: 12 }, { 6: 5, 5: 5, 4: 5 });
  assert.deepEqual(positionNotes(barred, 1), ['You have 3 checkers on the bar.']);
  assert.deepEqual(positionNotes(setup({ bar: 1, 6: 14 }, { 6: 5, 5: 5, 4: 5 }), 1), ['You have a checker on the bar.']);
  assert.deepEqual(positionNotes(barred, 1, { who: 'The AI', whose: 'its' }), ['The AI has 3 checkers on the bar.']);
  // A race: side 1 has 61 pips, side 2 has 75.
  const race = setup({ 6: 5, 4: 5, 3: 2, 2: 2, 1: 1 }, { 6: 5, 5: 5, 4: 5 });
  assert.deepEqual(positionNotes(race, 1), ['You lead the race by 14 pips.']);
  assert.deepEqual(positionNotes(race, 2), ['You trail in the race by 14 pips.']);
  assert.deepEqual(positionNotes(race, 2, { who: 'The AI', whose: 'its' }), ['The AI trails in the race by 14 pips.']);
  assert.deepEqual(positionNotes(race, 1, { who: 'Light', whose: 'Light\'s' }), ['Light leads the race by 14 pips.']);
  assert.deepEqual(positionNotes(setup({ 6: 15 }, { 6: 15 }), 1), ['The race is level.']);
  // With contact nothing is said about the pips. The shots against a side are
  // given when the other side is about to roll (concepts.test.js: 16 rolls
  // hit side 1's blot on its 10-point).
  const shot = setup({ 21: 1, 1: 14 }, { 10: 1, 6: 14 }, 2);
  assert.deepEqual(positionNotes(shot, 1), ['16 rolls in 36 hit the checker on your 10-point.']);
  assert.deepEqual(positionNotes(shot, 1, { who: 'The AI', whose: 'its' }), ['16 rolls in 36 hit the checker on its 10-point.']);
  // Side 2's own blot: side 2 is the one to roll, so it is not about to be hit.
  assert.deepEqual(positionNotes(shot, 2), []);
  // Two blots (concepts.test.js: 20 rolls hit one or the other).
  assert.deepEqual(positionNotes(setup({ 24: 2, 1: 13 }, { 6: 13, 4: 1, 2: 1 }, 2), 1), ['20 rolls in 36 hit one of your checkers.']);
  // The start: nothing to say. A game that is over: nothing.
  assert.deepEqual(positionNotes(setup({ 24: 2, 13: 5, 8: 3, 6: 5 }, { 24: 2, 13: 5, 8: 3, 6: 5 }), 1), []);
  assert.deepEqual(positionNotes(setup({}, { 6: 15 }), 1), []);
});

// ------------------------------------------------------------------ praise: what a good play did

const AI = { level: 'beginner', who: 'The AI', whose: 'its' };
const AIS = { level: 'strong', who: 'The AI', whose: 'its' };
const say = (fact, ctx) => { const out = praise([fact], ctx); assert.equal(out.length, 1, JSON.stringify(fact)); return out[0]; };
// [beginner, club, strong] for one fact
const praised = (fact, sentences) => assert.deepEqual([B, C, S].map(ctx => say(fact, ctx)), sentences);

test('praise: a hit', () => {
  praised({ kind: 'hit', count: 1, point: 6, pips: 18 }, ['That hit a checker and sent it back 18 pips.', 'That hit a checker and sent it back 18 pips.', 'Hits (18 pips).']);
  praised({ kind: 'hit', count: 1, point: 1, pips: 3 }, ['That hit a checker.', 'That hit a checker.', 'Hits.']);
  praised({ kind: 'hit', count: 1, point: 3, pips: 4 }, ['That hit a checker and sent it back 4 pips.', 'That hit a checker and sent it back 4 pips.', 'Hits (4 pips).']);
  praised({ kind: 'hit', count: 2, point: 14, pips: 30 }, ['That hit 2 checkers and sent them back 30 pips in all.', 'That hit 2 checkers and sent them back 30 pips in all.', 'Hits 2 checkers (30 pips).']);
  praised({ kind: 'hit', count: 2, point: 1, pips: 3 }, ['That hit 2 checkers.', 'That hit 2 checkers.', 'Hits 2 checkers.']);
  // The same words for the AI's play: nothing in them is about "you".
  assert.equal(say({ kind: 'hit', count: 1, point: 6, pips: 18 }, AI), 'That hit a checker and sent it back 18 pips.');
});

test('praise: a point made, placed as the fault sentences place it', () => {
  praised({ kind: 'point', point: 4, name: 'home' }, ['That made your 5-point, a strong point in your home board.', 'That made your 5-point, a strong point in your home board.', 'Makes the 5-point.']);
  assert.equal(say({ kind: 'point', point: 2, name: 'home' }, B), 'That made your 3-point, in your home board.');
  assert.equal(say({ kind: 'point', point: 6, name: 'bar' }, B), 'That made your bar-point, next to your home board.');
  assert.equal(say({ kind: 'point', point: 9, name: 'outer' }, B), 'That made your 10-point.');
  assert.equal(say({ kind: 'point', point: 20, name: 'anchor' }, B), 'That made your 21-point, a safe point in their home board.');
  assert.equal(say({ kind: 'point', point: 20, name: 'anchor' }, S), 'Makes the 21-point anchor.');
  assert.equal(say({ kind: 'point', point: 6, name: 'bar' }, S), 'Makes the bar-point.');
  // The AI's play: its own board, the other side's home board.
  assert.equal(say({ kind: 'point', point: 4, name: 'home' }, AI), 'That made its 5-point, a strong point in its home board.');
  assert.equal(say({ kind: 'point', point: 20, name: 'anchor' }, AI), 'That made its 21-point, a safe point in the other side\'s home board.');
  assert.equal(say({ kind: 'point', point: 4, name: 'home' }, AIS), 'Makes the 5-point.');
  assert.equal(say({ kind: 'point', point: 4, name: 'home' }, { level: 'beginner', who: 'Light', whose: 'Light\'s' }), 'That made Light\'s 5-point, a strong point in Light\'s home board.');
});

test('praise: a wall, no checker alone, checkers off', () => {
  praised({ kind: 'prime', length: 4, before: 3 }, ['That builds a wall of 4 points in a row, which is hard to get past.', 'That builds a wall of 4 points in a row, which is hard to get past.', 'Makes a 4-prime.']);
  assert.equal(say({ kind: 'prime', length: 6, before: 5 }, B), 'That builds a wall of 6 points in a row, which is hard to get past.');
  praised({ kind: 'safe' }, ['That leaves no checker alone to be hit.', 'That leaves no checker alone to be hit.', 'Leaves no shot.']);
  praised({ kind: 'off', count: 1 }, ['That took a checker off.', 'That took a checker off.', 'Bears off 1.']);
  praised({ kind: 'off', count: 2 }, ['That took 2 checkers off.', 'That took 2 checkers off.', 'Bears off 2.']);
});

test('praise: the race, said for you and for the AI', () => {
  praised({ kind: 'race', lead: 12 }, ['That gets past the last of their checkers: now it is a race, and you are 12 pips ahead.', 'That gets past the last of their checkers: now it is a race, and you are 12 pips ahead.', 'Race: 12 pips ahead.']);
  praised({ kind: 'race', lead: -7 }, ['That gets past the last of their checkers: now it is a race, and you are 7 pips behind.', 'That gets past the last of their checkers: now it is a race, and you are 7 pips behind.', 'Race: 7 pips behind.']);
  praised({ kind: 'race', lead: 0 }, ['That gets past the last of their checkers: now it is a race, and the pip counts are level.', 'That gets past the last of their checkers: now it is a race, and the pip counts are level.', 'Race: level.']);
  assert.equal(say({ kind: 'race', lead: 1 }, B), 'That gets past the last of their checkers: now it is a race, and you are 1 pip ahead.');
  assert.equal(say({ kind: 'race', lead: 12 }, AI), 'That gets past the last of the other side\'s checkers: now it is a race, and the AI is 12 pips ahead.');
  assert.equal(say({ kind: 'race', lead: -7 }, AI), 'That gets past the last of the other side\'s checkers: now it is a race, and the AI is 7 pips behind.');
  assert.equal(say({ kind: 'race', lead: 0 }, AI), 'That gets past the last of the other side\'s checkers: now it is a race, and the pip counts are level.');
  assert.equal(say({ kind: 'race', lead: 12 }, AIS), 'Race: 12 pips ahead.');
});

test('praise: at most two sentences, in the facts\' order', () => {
  const facts = [{ kind: 'hit', count: 1, point: 6, pips: 18 }, { kind: 'point', point: 4, name: 'home' }, { kind: 'prime', length: 4, before: 3 }];
  assert.deepEqual(praise(facts, B), ['That hit a checker and sent it back 18 pips.', 'That made your 5-point, a strong point in your home board.']);
  assert.deepEqual(praise(facts, S), ['Hits (18 pips).', 'Makes the 5-point.']);
  assert.deepEqual(praise(facts.slice(1), B), ['That made your 5-point, a strong point in your home board.', 'That builds a wall of 4 points in a row, which is hard to get past.']);
  assert.deepEqual(praise([], B), []);
  assert.deepEqual(praise([{ kind: 'safe' }]), ['That leaves no checker alone to be hit.'], 'the default is the beginner\'s');
  assert.deepEqual(praise([{ kind: 'gammon', played: 0.1, best: 0.3, side: 'win' }], B), [], 'a fact it has no praise for is skipped');
});
