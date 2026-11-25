import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Position, parsePlay } from '../src/board.js';
import { playFacts, playDid, cubeFacts, holds } from '../src/explain.js';
import { levelGrade } from '../src/wording.js';
import { shots } from '../src/concepts.js';
import { setup } from './helpers.js';

// The facts for two plays of one roll, given as text. Both must be legal.
function facts(before, dice, playedText, bestText, reads) {
  const played = parsePlay(playedText, before, dice), best = parsePlay(bestText, before, dice);
  assert.ok(played, `${playedText} is a legal play`);
  assert.ok(best, `${bestText} is a legal play`);
  assert.notEqual(played.pos.key(), best.pos.key(), 'the two plays differ');
  return playFacts({ before, played, best, mover: before.turn, reads });
}

// Side 1 has three checkers on its 13-point and twelve on its 6-point. Side 2
// has a blot on its 18-point, which is side 1's 7-point, and the rest on its
// 1-point. Side 1 rolls 6-1.
//   best   13/7*/6: the 6 hits on the 7-point, the 1 goes on to the 6-point.
//   played 13/12/6: the 1 first, then the 6, landing on the 6-point with no hit.
// Side 1's checkers end on the same points either way (two on the 13-point,
// thirteen on the 6-point): no blots, so no shots; the same made points; no
// race, since side 2's 1-point is side 1's 24-point and contact stays.
// The hit checker had 18 pips to go and has 25 from the bar: 7 pips sent back.
const hitPos = () => setup({ 13: 3, 6: 12 }, { 18: 1, 1: 14 });

test('a hit the best play makes and the played one does not', () => {
  assert.deepEqual(facts(hitPos(), [6, 1], '13/6', '13/7*/6'), [{ kind: 'hit', which: 'missed', point: 6, pips: 7, count: 1, playedHits: 0 }]);
});

test('a hit the played play makes and the best one does not', () => {
  assert.deepEqual(facts(hitPos(), [6, 1], '13/7*/6', '13/6'), [{ kind: 'hit', which: 'made', point: 6, pips: 7, count: 1, playedHits: 1 }]);
});

test('no hit fact when both plays hit the same blot', () => {
  // 13/7* with the 6 in both; the 1 is 7/6 in one and 6/5 in the other.
  assert.equal(facts(hitPos(), [6, 1], '13/7* 6/5', '13/7*/6').some(f => f.kind === 'hit'), false);
});

test('shots: the rolls that hit what each play leaves', () => {
  // Side 1: one checker each on its 8- and 7-points, thirteen on its 6-point.
  // Side 2: two on its 24-point (side 1's 1-point), thirteen on its 1-point.
  // Side 1 rolls 2-1.
  //   best   8/6 7/6: all fifteen on the 6-point, no blot, no shot.
  //   played 8/7 6/4: two on the 7-point, twelve on the 6-point, a blot on the
  //          4-point, which is side 2's 21-point: 3 away from its 24-point.
  // Rolls that hit it: any 3 (11 rolls; the other die can always be played:
  // 6 and 5 from the 24-point are blocked by the 7- and 6-points, but the
  // checker that hit goes on), 2-1 (2 rolls: 24/22/21, side 2's 22-point
  // being empty) and 1-1 (24/23/22/21). 4-3 and the like have their 3. 14.
  // The played play also makes side 1's 7-point, the bar-point, which the
  // best play does not. Longest run of made points: 6-7 (2) against the
  // 6-point alone (1), longer in the played position, so no prime fact.
  const before = setup({ 8: 1, 7: 1, 6: 13 }, { 24: 2, 1: 13 });
  assert.deepEqual(facts(before, [2, 1], '8/7 6/4', '8/6 7/6'), [
    { kind: 'shots', played: 14, best: 0, blots: 1 },
    { kind: 'point', which: 'made', point: 6, name: 'bar' },
  ]);
});

test('no missed hit is claimed when the played play hit too', () => {
  // The two-blot position: side 2 has blots on side 1's 3- and 5-points.
  // Side 1 rolls 5-1.
  //   played 8/3* 8/7: hits on the 3-point.
  //   best   6/5* 6/1: hits on the 5-point (5 pips).
  // The best play hits a checker the played one does not, but the played
  // play did hit: "you could have hit" would read as "you did not".
  const before = setup({ 8: 2, 6: 13 }, { 22: 1, 20: 1, 1: 13 });
  const f = facts(before, [5, 1], '8/3* 8/7', '6/5* 6/1');
  const hit = f.find(x => x.kind === 'hit');
  assert.deepEqual(hit, { kind: 'hit', which: 'missed', point: 4, pips: 5, count: 1, playedHits: 1 });
  assert.equal(holds(f, 'blunder').some(x => x.kind === 'hit'), false);
  // The best play hits both, the played play one of them.
  const g = facts(before, [5, 1], '8/3* 8/7', '8/3* 6/5*');
  assert.deepEqual(g.find(x => x.kind === 'hit'), { kind: 'hit', which: 'missed', point: 4, pips: 5, count: 1, playedHits: 1 });
  assert.equal(holds(g, 'blunder').some(x => x.kind === 'hit'), false);
});

test('a point missed: 3-1 from the start', () => {
  // best   8/5 6/5 makes the 5-point: made points 5, 6, 8, 13, 24, no blots.
  // played 24/21 6/5 leaves blots on the 24-, 21- and 5-points, which are
  // side 2's 1-, 4- and 20-points. Side 2 (the start position) hits:
  //   any 4: 24/20* (11 rolls); any 2: 6/4* (9 more without a 4);
  //   any 5: 6/1* (7 more); that leaves the rolls made of 1, 3 and 6:
  //   1-1 6/5/4*; 3-3 13/10/7/4*; 6-6 13/7/1*; 3-1 24/21/20*; 6-1 8/2/1*;
  //   6-3 13/7/4*. All 36 rolls hit.
  // Points: the 5-point is made by the best play only (missed). The played
  // play also breaks the 24-point, but one point fact is given and the
  // 5-point is worth more than the 24-point.
  // Longest run of made points: best 5-6 (2), played 6 alone (1), 1 before.
  // Side 2's two checkers on its 24-point (side 1's 1-point) are behind it.
  const f = facts(Position.start(), [3, 1], '24/21 6/5', '8/5 6/5');
  assert.deepEqual(f, [
    { kind: 'shots', played: 36, best: 0, blots: 3 },
    { kind: 'point', which: 'missed', point: 4, name: 'home' },
    { kind: 'prime', played: 1, best: 2, before: 1 },
  ]);
});

test('a point broken', () => {
  // Side 1: two on its 8-point, thirteen on its 6-point; rolls 1-1.
  // Side 2: two on its 24-point (side 1's 1-point), thirteen on its 1-point.
  //   best   6/5(4): 8-point 2, 6-point 9, 5-point 4.
  //   played 8/7(2) 6/5(2): 7-point 2, 6-point 11, 5-point 2.
  // Neither leaves a blot: no shots. The 8-point was made, is still made
  // after the best play and not after the played one: broken. It is an outer
  // point (neither home, bar nor anchor). The played play makes the 7-point,
  // but one point fact is given and a broken point comes before a made one.
  // Runs of made points: played 5-6-7 (3), best 5-6 (2): longer in the played
  // position, so no prime fact.
  const before = setup({ 8: 2, 6: 13 }, { 24: 2, 1: 13 });
  assert.deepEqual(facts(before, [1, 1], '8/7(2) 6/5(2)', '6/5(4)'), [{ kind: 'point', which: 'broken', point: 7, name: 'outer' }]);
});

test('of a point missed and a point broken, the one worth more is named', () => {
  // From a game the demo played. Side 1 (in its numbering): 15-point 3,
  // 5-point 3, 4-point 2, 3-point 2, 2-point 3, 1-point 2. Side 2 has a
  // checker on the bar; the rest are on side 1's 10-, 12-, 19-, 21- and
  // 23-points (its own 15-, 13-, 6-, 4- and 2-points). Side 1 rolls 1-1.
  //   best   15/14(3) 14/13: makes the 14-point (two checkers), 13-point 1.
  //   played 5/4(2) 4/3 3/2: leaves one checker on the 5-point.
  // The 14-point is made by the best play only, and side 2's checkers on
  // side 1's 10- and 12-points are behind it: missed. The 5-point was made,
  // is kept by the best play and not by the played one, with the checker on
  // the bar behind it: broken. The 5-point is the one to name.
  const before = setup({ 15: 3, 5: 3, 4: 2, 3: 2, 2: 3, 1: 2 }, { bar: 1, 15: 3, 13: 2, 6: 3, 4: 4, 2: 2 });
  const f = facts(before, [1, 1], '5/4(2) 4/3 3/2', '15/14(3) 14/13');
  assert.deepEqual(f.find(x => x.kind === 'point'), { kind: 'point', which: 'broken', point: 4, name: 'home' });
});

test('a prime lengthened by the best play only', () => {
  // Side 1: 9-point 1, 8-point 1, two each on the 6-, 5- and 4-points, seven
  // on the 2-point. Made: 2, 4, 5, 6; the longest run is 4-6 (3).
  // Side 2: two on its 24-point (side 1's 1-point), thirteen on its 1-point.
  // Side 1 rolls 2-1.
  //   best   9/7 8/7: makes the 7-point: 4-7 in a row (4). No blots.
  //   played 9/6: still 3 in a row; a blot on the 8-point, which is side 2's
  //          17-point, 7 away from its 24-point. Side 2's 23-, 21-, 20- and
  //          19-points are side 1's 2-, 4-, 5- and 6-points, all blocked; its
  //          22- and 18-points are open. 6-1: 24/18/17* (2 rolls). 5-2:
  //          24/22/17* (2 rolls). 4-3: both ways blocked. 4 rolls.
  // The bar-point is made by the best play only: missed.
  const before = setup({ 9: 1, 8: 1, 6: 2, 5: 2, 4: 2, 2: 7 }, { 24: 2, 1: 13 });
  assert.deepEqual(facts(before, [2, 1], '9/6', '9/7 8/7'), [
    { kind: 'shots', played: 4, best: 0, blots: 1 },
    { kind: 'point', which: 'missed', point: 6, name: 'bar' },
    { kind: 'prime', played: 3, best: 4, before: 3 },
  ]);
});

test('no point or prime fact when nothing is behind them', () => {
  // As above, but side 1 has a checker back on its 24-point (and six on its
  // 2-point), and side 2 has all fifteen on its 13-point, which is side 1's
  // 12-point: past the 4- to 7-points, so neither the bar-point nor the
  // longer run holds anything back. There is still contact (side 1's
  // 24-point checker has them to pass).
  // Shots: side 1's blot on its 24-point is side 2's 1-point, 12 away from
  // its 13-point: 6-6, 4-4 and 3-3 hit it, the same 3 rolls after both
  // plays. The blot on the 8-point is behind side 2. No shots fact.
  const before = setup({ 24: 1, 9: 1, 8: 1, 6: 2, 5: 2, 4: 2, 2: 6 }, { 13: 15 });
  assert.deepEqual(facts(before, [2, 1], '9/6', '9/7 8/7'), []);
});

test('two hits missed are one fact', () => {
  // Side 1: two on its 8-point, thirteen on its 6-point. Side 2: blots on its
  // 22- and 20-points (side 1's 3- and 5-points), thirteen on its 1-point.
  // Side 1 rolls 5-1.
  //   best   8/3* 6/5*: both hit. 3 + 5 = 8 pips sent back.
  //   played 8/7/2: neither (8-point 1, 6-point 13, 2-point 1).
  // Shots after the played play: the blot on the 2-point is behind side 2's
  // checkers. The one on the 8-point is 3 from the checker on side 1's
  // 5-point and 5 from the one on its 3-point: any 3 or 5 (20 rolls), 2-1
  // from the 5-point by way of the empty 7-point (2), 4-1 from the 3-point by
  // way of the 7-point (2); side 1's 6-point blocks the other ways. 24.
  // After the best play (8-point 1, 6-point 12, 5-point 1, 3-point 1) side 2
  // has two checkers on the bar, which enter on side 1's point of the die's
  // number: a 5 or a 3 hits (20 rolls), a 6 is blocked. 1-1: both enter on
  // the 1-point and one goes on to the 3-point. 4-4: both enter on the
  // 4-point and one goes on to the 8-point. 2-2 reaches the 2-, 4- and
  // 6-points only; the other rolls only enter. 22.
  // The 8-point is given up by both plays, so it is no difference.
  const before = setup({ 8: 2, 6: 13 }, { 22: 1, 20: 1, 1: 13 });
  assert.deepEqual(facts(before, [5, 1], '8/2', '8/3* 6/5*'), [
    { kind: 'hit', which: 'missed', point: 4, pips: 8, count: 2, playedHits: 0 },
    { kind: 'shots', played: 24, best: 22, blots: 1 },
  ]);
});

test('with contact over, points and primes are no reason', () => {
  // The prime position again, but side 2 has all fifteen on its 1-point
  // (side 1's 24-point), past every checker of side 1. All that is left is
  // the race: side 1 has 9+8+12+10+8+14 = 61 pips, less 3 = 58 after the
  // roll; side 2 has 15: side 1 is 43 behind.
  const before = setup({ 9: 1, 8: 1, 6: 2, 5: 2, 4: 2, 2: 7 }, { 1: 15 });
  assert.deepEqual(facts(before, [2, 1], '9/6', '9/7 8/7'), [{ kind: 'race', lead: -43 }]);
});

test('race: only when contact is over', () => {
  // Side 1: 8-point 2, 6-point 5, 5-point 4, 4-point 4 = 16+30+20+16 = 82
  // pips; after 2-1, 79 whatever is played. Side 2: five each on its 6-, 5-
  // and 3-points = 70 pips, all past side 1. Side 1 is 9 behind.
  const before = setup({ 8: 2, 6: 5, 5: 4, 4: 4 }, { 6: 5, 5: 5, 3: 5 });
  assert.deepEqual(facts(before, [2, 1], '6/4 6/5', '8/6 8/7'), [{ kind: 'race', lead: -9 }]);
  // With contact (the hit position above) there is no race fact, though the
  // pip count is the same after both plays.
  assert.equal(facts(hitPos(), [6, 1], '13/7* 6/5', '13/7*/6').some(f => f.kind === 'race'), false);
});

test('gammon chances from the engine reads', () => {
  const read = (winG, loseG) => ({ equity: 0, cubeless: 0, out: [0.6, winG, 0, loseG, 0] });
  const gam = reads => facts(hitPos(), [6, 1], '13/7* 6/5', '13/7*/6', reads).filter(f => f.kind === 'gammon');
  assert.deepEqual(gam({ played: read(0.20, 0.1), best: read(0.30, 0.1) }), [{ kind: 'gammon', played: 0.20, best: 0.30, side: 'win' }]);
  assert.deepEqual(gam({ played: read(0.20, 0.1), best: read(0.21, 0.1) }), [], 'a point of gammon chance is no reason');
  assert.deepEqual(gam({ played: read(0.2, 0.25), best: read(0.2, 0.15) }), [{ kind: 'gammon', played: 0.25, best: 0.15, side: 'lose' }]);
  assert.deepEqual(gam({ played: read(0.30, 0.1), best: read(0.20, 0.2) }), [], 'more gammons won, or fewer lost, by the played play is no reason against it');
  assert.deepEqual(gam({ played: read(0.20, 0.1), best: read(0.24, 0.1) }), [{ kind: 'gammon', played: 0.20, best: 0.24, side: 'win' }], 'four points is the least');
  assert.deepEqual(gam(undefined), [], 'no reads, no gammon fact');
  // Backgammons likewise: out[2] won, out[4] lost.
  const bg = (winB, loseB) => ({ out: [0.2, 0.05, winB, 0.9, loseB] });
  const back = reads => facts(hitPos(), [6, 1], '13/7* 6/5', '13/7*/6', reads).filter(f => f.kind === 'backgammon');
  assert.deepEqual(back({ played: bg(0, 0.4), best: bg(0, 0.15) }), [{ kind: 'backgammon', played: 0.4, best: 0.15, side: 'lose' }]);
  assert.deepEqual(back({ played: bg(0.01, 0.2), best: bg(0.06, 0.2) }), [{ kind: 'backgammon', played: 0.01, best: 0.06, side: 'win' }]);
  assert.deepEqual(back({ played: bg(0, 0.16), best: bg(0, 0.15) }), []);
});

test('bearing off: a checker off against a move inside the board', () => {
  // Side 1: 5-point 1, 4-point 1, thirteen on its 2-point = 5+4+26 = 35
  // pips. Side 2: fifteen on its 3-point = 45 pips, no contact. Side 1 rolls 4-1.
  //   best   4/off 5/4: one checker off; 4+26 = 30 pips left.
  //   played 5/1 4/3: none off; 3+26+1 = 30 pips left.
  // Both use all 5 pips of the roll, so neither wastes more than the other.
  // Side 1 leads by 45 - 30 = 15.
  const before = setup({ 5: 1, 4: 1, 2: 13 }, { 3: 15 });
  assert.deepEqual(facts(before, [4, 1], '5/1 4/3', '4/off 5/4'), [
    { kind: 'race', lead: 15 },
    { kind: 'bearoff', which: 'off', played: 0, best: 1, wasted: 0 },
  ]);
});

test('bearing off with contact: the same checkers off, different blots', () => {
  // Side 1: two each on its 6- and 5-points, eleven borne off. Side 2: one
  // checker on the bar, fourteen on its 1-point. Side 1 rolls 6-1: the 6
  // takes a checker off the 6-point in every play.
  //   best   6/off 6/5: three on the 5-point, no blot.
  //   played 6/off 5/4: blots on the 6-, 5- and 4-points.
  // Both take one checker off: no bearoff fact. Side 2's checker on the bar
  // enters on side 1's point of the same number as the die, so a 6, 5 or 4
  // hits (27 rolls). Of the 9 rolls made of 1, 2 and 3, the entering checker
  // moves on with the other die: 3-1 reaches the 4-point, 3-2 the 5-point,
  // 1-1 the 4-point (four 1s), 2-2 the 4-point, 3-3 the 6-point. Only 2-1
  // (2 rolls) reaches no blot. 34 hit.
  // Made points: 6 and 5 before; the best play keeps the 5-point, the played
  // one keeps neither: the 5-point is broken (the 6-point goes in both).
  // Runs: 2 before, 1 after the best play, 0 after the played one, and the
  // checker on the bar is behind it.
  const before = setup({ 6: 2, 5: 2 }, { bar: 1, 1: 14 });
  assert.deepEqual(facts(before, [6, 1], '6/off 5/4', '6/off 6/5'), [
    { kind: 'shots', played: 34, best: 0, blots: 3 },
    { kind: 'point', which: 'broken', point: 4, name: 'home' },
    { kind: 'prime', played: 0, best: 1, before: 2 },
  ]);
});

test('bearing off: the best play keeps its checkers on', () => {
  // Side 1: two each on its 6- and 2-points, eleven off; rolls 2-1. Side 2 as above.
  //   played 2/off 2/1: one off; 6-point 2, 1-point 1: 13 pips left.
  //   best   6/4 6/5: none off; 5+4+4 = 13 pips left.
  // The played play takes a checker off and the best one does not: 'safe'.
  const before = setup({ 6: 2, 2: 2 }, { bar: 1, 1: 14 });
  const f = facts(before, [2, 1], '2/off 2/1', '6/5 6/4');
  assert.deepEqual(f.find(x => x.kind === 'bearoff'), { kind: 'bearoff', which: 'safe', played: 1, best: 0, wasted: 0 });
});

test('the same position gives no facts', () => {
  const before = Position.start(), p = parsePlay('8/5 6/5', before, [3, 1]);
  assert.deepEqual(playFacts({ before, played: p, best: p, mover: 1 }), []);
});

test('plays may come as steps alone', () => {
  const before = hitPos();
  const played = parsePlay('13/6', before, [6, 1]), best = parsePlay('13/7*/6', before, [6, 1]);
  assert.deepEqual(playFacts({ before, played: { steps: played.steps }, best: { steps: best.steps }, mover: 1 }), [{ kind: 'hit', which: 'missed', point: 6, pips: 7, count: 1, playedHits: 0 }]);
});

test('holds: only what the numbers bear out', () => {
  const small = { kind: 'shots', played: 13, best: 11, blots: 1 }, big = { kind: 'shots', played: 14, best: 4, blots: 1 };
  assert.deepEqual(holds([big], 'good'), []);
  assert.deepEqual(holds([big], 'best'), []);
  assert.deepEqual(holds([small, big], 'mistake'), [big]);
  assert.deepEqual(holds([big], 'inaccuracy'), [big]);
  assert.deepEqual(holds([big], { grade: 'blunder', loss: 0.2 }), [big], 'a grade from gradePlay will do');
  assert.deepEqual(holds([big], { grade: 'good', loss: 0.01 }), []);
  assert.deepEqual(holds([big], null), []);
  // What counts is the grade as the player is shown it: a beginner told
  // "Good move" for an inaccuracy is given no fault reasons.
  const g = { grade: 'inaccuracy', loss: 0.03, wrLoss: 0.01 };
  assert.deepEqual(holds([big], levelGrade(g, 'beginner')), []);
  assert.deepEqual(holds([big], levelGrade(g, 'club')), [big]);
  assert.deepEqual(holds([big], levelGrade(g, 'strong')), [big]);
  assert.deepEqual(holds([big], levelGrade({ grade: 'mistake' }, 'beginner')), [big]);
  assert.deepEqual(holds([big], { key: 'good', flagged: false }), []);
  assert.deepEqual(holds([big], { key: 'mistake', flagged: true }), [big]);
  assert.deepEqual(holds([{ kind: 'shots', played: 4, best: 14, blots: 1 }], 'mistake'), [], 'fewer shots left is no reason against a play');
  assert.deepEqual(holds([{ kind: 'shots', played: 4, best: 0, blots: 1 }], 'mistake').length, 1, 'four rolls is the least');

  const missed = { kind: 'hit', which: 'missed', point: 6, pips: 7, count: 1, playedHits: 0 };
  assert.deepEqual(holds([missed], 'mistake'), [missed]);
  assert.deepEqual(holds([{ kind: 'hit', which: 'made', point: 6, pips: 7, count: 1, playedHits: 1 }], 'mistake'), [], 'hitting was the worse play: the reason is elsewhere');
  const low = { kind: 'hit', which: 'missed', point: 2, pips: 3, count: 1, playedHits: 0 };
  assert.deepEqual(holds([low], 'mistake'), [low], 'a missed hit is a reason whatever the pips');
  assert.deepEqual(holds([{ kind: 'hit', which: 'missed', point: 0, pips: 1, count: 1, playedHits: 0 }], 'inaccuracy').length, 1);

  const point = { kind: 'point', which: 'missed', point: 4, name: 'home' }, broken = { kind: 'point', which: 'broken', point: 7, name: 'outer' };
  assert.deepEqual(holds([point, broken], 'mistake'), [point, broken]);
  assert.deepEqual(holds([{ kind: 'point', which: 'made', point: 6, name: 'bar' }], 'mistake'), []);

  const prime = { kind: 'prime', played: 3, best: 4, before: 3 };
  assert.deepEqual(holds([prime], 'mistake'), [prime]);
  assert.deepEqual(holds([{ kind: 'prime', played: 1, best: 2, before: 1 }], 'mistake'), [], 'two or three points in a row are not a prime worth the word');
  assert.deepEqual(holds([{ kind: 'prime', played: 2, best: 3, before: 2 }], 'mistake'), []);

  // The race is where things stand, not a reason: it is kept only beside
  // exactly one other fact that holds, and only from four pips.
  const behind = { kind: 'race', lead: -9 }, lose = { kind: 'gammon', played: 0.25, best: 0.15, side: 'lose' }, taken = { kind: 'bearoff', which: 'off', played: 0, best: 1, wasted: 0 };
  assert.deepEqual(holds([behind], 'mistake'), [], 'never the only thing said');
  assert.deepEqual(holds([behind, taken], 'mistake'), [behind, taken]);
  assert.deepEqual(holds([{ kind: 'race', lead: 15 }, taken], 'mistake'), [{ kind: 'race', lead: 15 }, taken]);
  assert.deepEqual(holds([behind, lose, taken], 'mistake'), [lose, taken], 'two reasons leave no room for it');
  assert.deepEqual(holds([{ kind: 'race', lead: 3 }, taken], 'mistake'), [taken], 'under four pips');
  assert.deepEqual(holds([behind, { kind: 'gammon', played: 0.2, best: 0.22, side: 'win' }], 'mistake'), [], 'a fact that does not hold is no company');

  const gammon = { kind: 'gammon', played: 0.2, best: 0.3, side: 'win' };
  assert.deepEqual(holds([gammon], 'mistake'), [gammon]);
  assert.deepEqual(holds([{ kind: 'gammon', played: 0.2, best: 0.22, side: 'win' }], 'mistake'), []);
  // The difference must count against the played play: fewer won, or more lost.
  assert.deepEqual(holds([{ kind: 'gammon', played: 0.3, best: 0.2, side: 'win' }], 'mistake'), []);
  assert.deepEqual(holds([{ kind: 'gammon', played: 0.15, best: 0.25, side: 'lose' }], 'mistake'), []);
  assert.deepEqual(holds([{ kind: 'backgammon', played: 0.15, best: 0.4, side: 'lose' }], 'mistake'), []);
  assert.deepEqual(holds([{ kind: 'gammon', played: 0.25, best: 0.15, side: 'lose' }], 'mistake').length, 1);

  const back = { kind: 'backgammon', played: 0.4, best: 0.15, side: 'lose' };
  assert.deepEqual(holds([back], 'mistake'), [back]);
  assert.deepEqual(holds([{ kind: 'backgammon', played: 0.17, best: 0.15, side: 'lose' }], 'mistake'), []);

  const off = { kind: 'bearoff', which: 'off', played: 0, best: 1, wasted: 0 };
  assert.deepEqual(holds([off], 'mistake'), [off]);
  assert.deepEqual(holds([missed, small, point, prime, off], 'blunder'), [missed, point, prime, off], 'order is kept');
});

test('cube facts', () => {
  const cube = (double, nd = 0.6, dt = 0.8) => ({ nd, dt, dp: 1, best: Math.min(dt, 1), double, take: dt < 1, mayDouble: true });
  // The side on roll wins 80 games in 100, 10 of them gammons; a quiet position.
  assert.deepEqual(cubeFacts(cube('pass', 0.9, 1.3), [0.8, 0.1, 0, 0.02, 0], 0.1, 'roll'), [{ kind: 'winchance', value: 0.8 }]);
  // Many gammons.
  assert.deepEqual(cubeFacts(cube('take'), [0.7, 0.4, 0, 0.02, 0], 0.1, 'double'), [{ kind: 'winchance', value: 0.7 }, { kind: 'gammons', value: 0.4, side: 'win' }]);
  // Too good to double.
  assert.deepEqual(cubeFacts(cube('toogood', 1.3, 1.6), [0.9, 0.5, 0, 0, 0], 0.1, 'double'), [{ kind: 'winchance', value: 0.9 }, { kind: 'gammons', value: 0.5, side: 'win' }, { kind: 'toogood' }]);
  // A position that swings.
  assert.deepEqual(cubeFacts(cube('take'), [0.7, 0.1, 0, 0.02, 0], 0.45, 'roll'), [{ kind: 'winchance', value: 0.7 }, { kind: 'volatile', value: 0.45 }]);
  // The side answering a double: the numbers are the doubler's, so its own
  // chance is the rest, and the doubler's gammons are the ones it would lose.
  const take = cubeFacts(cube('take'), [0.75, 0.4, 0, 0.02, 0], 0.1, 'take');
  assert.equal(take[0].kind, 'winchance');
  assert.ok(Math.abs(take[0].value - 0.25) < 1e-12);
  assert.deepEqual(take[1], { kind: 'gammons', value: 0.4, side: 'lose' });
  assert.equal(cubeFacts(cube('pass', 0.9, 1.3), [0.82, 0.1, 0, 0, 0], 0.1, 'pass').length, 1);
});

// ------------------------------------------------------------------ playDid: what a good play did

// The facts for one play of a roll, given as text; `others` are the roll's
// other legal plays, as text too.
function did(before, dice, playedText, otherTexts = []) {
  const play = t => { const p = parsePlay(t, before, dice); assert.ok(p, `${t} is a legal play`); return p; };
  return playDid({ before, played: play(playedText), mover: before.turn, others: otherTexts.map(play) });
}
const shotsAfter = (before, dice, text) => shots(parsePlay(text, before, dice).pos, before.turn).rolls;
const START = () => setup({ 24: 2, 13: 5, 8: 3, 6: 5 }, { 24: 2, 13: 5, 8: 3, 6: 5 });

test('did: a hit, how many checkers and how far they go back', () => {
  // hitPos: side 2's blot is on side 1's 7-point, sent back 7 pips (the 6-point's index is 6).
  assert.deepEqual(did(hitPos(), [6, 1], '13/7*/6'), [{ kind: 'hit', count: 1, point: 6, pips: 7 }]);
  // Two blots, on side 1's 3- and 5-points: both hit, the highest named, the pips added up (3 + 5).
  const two = setup({ 8: 2, 6: 13 }, { 22: 1, 20: 1, 1: 13 });
  assert.deepEqual(did(two, [5, 3], '8/3* 8/5*'), [
    { kind: 'hit', count: 2, point: 4, pips: 8 },
  ]);
});

test('did: a point made with a checker still behind it', () => {
  // 3-1 from the start: the 5-point (index 4), a home point.
  assert.deepEqual(did(START(), [3, 1], '8/5 6/5'), [{ kind: 'point', point: 4, name: 'home' }]);
  // The bar-point, an outer point and an anchor are named as such.
  const bar = setup({ 8: 2, 7: 1, 13: 2 }, { 20: 1, 1: 14 });
  assert.deepEqual(did(bar, [1, 5], '8/7 13/8'), [{ kind: 'point', point: 6, name: 'bar' }]);
  const outer = setup({ 13: 2, 10: 1, 11: 1 }, { 18: 2, 1: 13 });
  assert.deepEqual(did(outer, [1, 2], '11/10 13/11').filter(f => f.kind === 'point'), [{ kind: 'point', point: 9, name: 'outer' }]);
  const anchor = setup({ 24: 1, 21: 1, 6: 13 }, { 24: 1, 1: 14 });
  assert.deepEqual(did(anchor, [3, 1], '24/21 6/5').filter(f => f.kind === 'point'), [{ kind: 'point', point: 20, name: 'anchor' }]);
});

test('did: of several new points, the one worth most is named', () => {
  // 4-4 made twice over: side 1 makes its 4-point from the 8-point (two checkers, 8/4(2)) and
  // its 9-point from the 13-point (13/9(2)). The 4-point is worth more than the 9-point.
  const before = setup({ 13: 4, 8: 3, 6: 5 }, { 24: 2, 13: 5, 8: 3, 6: 5 });
  assert.deepEqual(did(before, [4, 4], '8/4(2) 13/9(2)').filter(f => f.kind === 'point'), [{ kind: 'point', point: 3, name: 'home' }]);
});

test('did: a point with nothing behind it is not said', () => {
  // Side 2's checkers are all on its 1-point, past the points side 1 makes.
  const before = setup({ 8: 2, 6: 13 }, { 1: 15 });
  assert.deepEqual(did(before, [3, 1], '8/5 6/5'), []);
});

test('did: a hit that also makes a point gives both, the hit first', () => {
  const before = setup({ 13: 5, 8: 3, 6: 5 }, { 20: 1, 1: 14 });
  assert.deepEqual(did(before, [3, 1], '8/5* 6/5'), [
    { kind: 'hit', count: 1, point: 4, pips: 5 },
    { kind: 'point', point: 4, name: 'home' },
  ]);
});

test('did: a wall of four points in a row, built or lengthened', () => {
  // Made points 4, 5 and 6 (indexes 3 to 5), then the bar-point is made: 4 in a row (before: 3).
  const before = setup({ 13: 4, 8: 2, 7: 1, 6: 2, 5: 2, 4: 2 }, { 23: 2, 1: 13 });
  assert.deepEqual(did(before, [1, 4], '8/7 13/9'), [
    { kind: 'point', point: 6, name: 'bar' },
    { kind: 'prime', length: 4, before: 3 },
  ]);
  // The same wall with nothing of side 2 behind it is not a reason.
  const past = setup({ 13: 4, 8: 2, 7: 1, 6: 2, 5: 2, 4: 2 }, { 1: 15 });
  assert.deepEqual(did(past, [1, 4], '8/7 13/9'), []);
  // A wall of three is no prime: the 3-point made beside 4, 5 (two points) gives 3.
  const three = setup({ 13: 4, 8: 2, 3: 1, 6: 1, 5: 2, 4: 2 }, { 23: 2, 1: 13 });
  assert.equal(did(three, [3, 1], '6/3 4/3').some(f => f.kind === 'prime'), false);
});

test('did: no checker left alone, said only when it was a choice', () => {
  // 1-1: 6/5(4) and 8/7(2) 6/5(2) leave every checker in a pair; 8/7 6/5(3) leaves blots on the 8- and 7-points
  // for side 2's checkers on its 24-point (side 1's 1-point).
  const before = setup({ 8: 2, 6: 11, 5: 2 }, { 24: 2, 1: 13 });
  const safeWay = '6/5(4)', otherSafe = '8/7(2) 6/5(2)', risky = '8/7 6/5(3)';
  assert.deepEqual(did(before, [1, 1], safeWay, [otherSafe, risky]), [{ kind: 'safe' }]);
  // Every other play is as safe: nothing was chosen.
  assert.deepEqual(did(before, [1, 1], safeWay, [otherSafe]), []);
  // No other plays given: nothing to compare with.
  assert.deepEqual(did(before, [1, 1], safeWay, []), []);
  // A play that leaves a shot is not safe whatever the others are.
  assert.deepEqual(did(before, [1, 1], risky, [safeWay]), []);
});

test('did: no safe fact in a race', () => {
  // Contact is already over before the play: "safe" is not a choice there.
  const before = setup({ 8: 2, 6: 13 }, { 1: 15 });
  assert.equal(did(before, [1, 1], '6/5(4)', ['8/7 6/5(3)']).some(f => f.kind === 'safe'), false);
});

test('did: the last contact ends, and who leads the race', () => {
  // Side 2's rearmost checker is on its 20-point (side 1's 5-point); side 1's last
  // checker on its 8-point gets past it with 5-1. Pips: side 1 14 x 3 + 2 = 44, side 2 20 + 14 = 34.
  const before = setup({ 8: 1, 3: 14 }, { 20: 1, 1: 14 });
  assert.deepEqual(did(before, [5, 1], '8/3 3/2'), [{ kind: 'race', lead: -10 }]);
  // The same, with side 2 with another checker back (pips 48 against 44): side 1 leads.
  const ahead = setup({ 8: 1, 3: 14 }, { 20: 1, 15: 1, 1: 13 });
  assert.deepEqual(did(ahead, [5, 1], '8/3 3/2'), [{ kind: 'race', lead: 4 }]);
  // Contact left: no race fact.
  assert.equal(did(START(), [3, 1], '8/5 6/5').some(f => f.kind === 'race'), false);
});

test('did: a play that ends the contact says the race, not "safe"', () => {
  // Side 2's rearmost checker is on its 20-point (side 1's 5-point). 3-2: 7/4 6/4 leaves no blot and
  // side 1 is past it (no contact). 7/4 3/1 leaves the checker on the 6-point alone, in front of it: a shot.
  const before = setup({ 7: 1, 6: 1, 3: 13 }, { 20: 1, 1: 14 });
  assert.equal(shotsAfter(before, [3, 2], '7/4 3/1') > 0, true, 'the other play leaves a shot');
  assert.deepEqual(did(before, [3, 2], '7/4 6/4', ['7/4 3/1']), [{ kind: 'race', lead: -13 }]);
});

test('did: checkers borne off', () => {
  const before = setup({ 6: 3, 4: 2 }, { 1: 15 });
  assert.deepEqual(did(before, [6, 4], '6/off 4/off'), [{ kind: 'off', count: 2 }]);
  assert.deepEqual(did(before, [6, 1], '6/off 4/3'), [{ kind: 'off', count: 1 }]);
  // Nothing off: no fact.
  assert.deepEqual(did(before, [2, 1], '6/4 4/3'), []);
});

test('did: a quiet play says nothing, and plays may come as steps alone', () => {
  assert.deepEqual(did(START(), [2, 1], '13/11 6/5'), []);
  const before = START(), p = parsePlay('8/5 6/5', before, [3, 1]);
  assert.deepEqual(playDid({ before, played: { steps: p.steps }, mover: 1, others: [{ steps: p.steps }] }), [{ kind: 'point', point: 4, name: 'home' }]);
});

test('did: the position before is not changed', () => {
  const before = START(), key = before.key();
  did(before, [3, 1], '8/5 6/5', ['24/21 6/5']);
  assert.equal(before.key(), key);
});
