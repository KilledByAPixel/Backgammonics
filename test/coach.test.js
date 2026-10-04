import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GRADES, classify, annotate, gradePlay, needsKey, luckOf, luckLabel, hintList, stakeLine, keyMoments, totals, gradesNode, gradeOf, stakeOf } from '../src/coach.js';

// A play's `out` is the five outputs for the mover after the play, so its first number is the mover's win chance.
const play = (key, equity, win, plies = 2) => ({ key, steps: [{ from: 7, to: 4, die: 3 }], text: key, equity, cubeless: equity, out: [win, 0, 0, 0, 0], plies });
const before = () => annotate({ kind: 'plays', turn: 1, dice: [3, 1], plies: 2, plays: [
  play('a', 0.20, 0.60), play('b', 0.19, 0.598), play('c', 0.16, 0.58), play('d', 0.12, 0.56), play('e', 0.02, 0.50), play('f', -0.30, 0.34),
] });

// WCAG's contrast ratio of two colours (#rrggbb).
const luminance = hex => {
  const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const contrast = (a, b) => { const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (hi + 0.05) / (lo + 0.05); };

test('grade colours: each grade\'s text colour (ink) reads on it at 4.5:1 or better', () => {
  assert.deepEqual(Object.keys(GRADES), ['best', 'good', 'inaccuracy', 'mistake', 'blunder']);
  for (const [k, g] of Object.entries(GRADES)) {
    assert.ok(contrast(g.color, g.ink) >= 4.5, `${k}: ${g.ink} on ${g.color} is ${contrast(g.color, g.ink).toFixed(2)}:1`);
  }
  assert.ok(contrast(GRADES.inaccuracy.color, '#ffffff') < 2.5, 'white on the yellow is what this replaced');
});

test('grade thresholds', () => {
  assert.deepEqual([0, 0.02, 0.021, 0.05, 0.051, 0.10, 0.101].map(l => classify(l, 0)), ['best', 'good', 'inaccuracy', 'inaccuracy', 'mistake', 'mistake', 'blunder']);
  assert.equal(classify(0.03, 0.12), 'mistake', 'giving up 12 points of winning chance is never small');
  assert.equal(Object.keys(GRADES).join(), 'best,good,inaccuracy,mistake,blunder');
});

test('a play is graded against the best', () => {
  const b = before();
  assert.equal(gradePlay(b, 'a').grade, 'best');
  assert.equal(gradePlay(b, 'b').grade, 'good');
  assert.equal(gradePlay(b, 'c').grade, 'inaccuracy');
  const d = gradePlay(b, 'd');
  assert.equal(d.grade, 'mistake');
  assert.ok(Math.abs(d.loss - 0.08) < 1e-9 && Math.abs(d.wrLoss - 0.04) < 1e-9);
  assert.equal(d.best.text, 'a');
  assert.equal(gradePlay(b, 'f').grade, 'blunder');
  assert.equal(gradePlay(b, 'zzz'), null);
});

test('annotate gives the mover\'s win chance and side 1\'s', () => {
  const b = before();
  assert.equal(b.plays[0].win, 0.60);
  assert.equal(b.side1Win, 0.60);
  const two = annotate({ kind: 'plays', turn: 2, dice: [3, 1], plies: 0, plays: [play('a', 0.2, 0.6), play('b', 0.1, 0.55)] });
  assert.ok(Math.abs(two.side1Win - 0.4) < 1e-9);
  assert.ok(Math.abs(annotate({ kind: 'preroll', turn: 2, out: [0.7, 0, 0, 0, 0] }).side1Win - 0.3) < 1e-9);
});

test('forced plays and unread plays are not graded', () => {
  const one = annotate({ kind: 'plays', turn: 1, dice: [6, 6], plies: 2, plays: [play('only', -0.4, 0.3)] });
  assert.equal(gradePlay(one, 'only'), null);
  const fb = before();
  fb.fallback = true;
  assert.equal(gradePlay(fb, 'a'), null, 'the pip-count fallback is never graded');
});

test('a play is graded only from a read that has it as deep as the best play', () => {
  // 'e' was filtered out before the deep read: its 0-ply equity says nothing beside a 2-ply best.
  const b = before();
  b.plays[4].plies = 0;
  assert.equal(needsKey(b, 'e'), true);
  assert.equal(gradePlay(b, 'e'), null, 'no grade from a shallow equity against a deep one');
  assert.equal(needsKey(b, 'a'), false);
  assert.equal(needsKey(b, 'd'), false);
  assert.equal(needsKey(b, 'zzz'), false);
  assert.equal(gradePlay(b, 'd').shallow, false);
  assert.deepEqual([gradePlay(b, 'd').played.plies, gradePlay(b, 'd').best.plies, gradePlay(b, 'd').plies], [2, 2, 2]);

  // The read made again with the play as a key play: read at 2-ply it was the best.
  const again = annotate({ kind: 'plays', turn: 1, dice: [3, 1], plies: 2, keys: ['e'], plays: [play('e', 0.21, 0.61), ...before().plays.filter(p => p.key !== 'e')] });
  assert.equal(needsKey(again, 'e'), false);
  const g = gradePlay(again, 'e');
  assert.equal(g.grade, 'best');
  assert.equal(g.loss, 0);
  assert.equal(g.best.text, 'e', 'no better play is offered');
  assert.equal(g.shallow, false);

  // A read asked for the play that still has it shallow (it ran out of time) is final: graded, and marked.
  const late = before();
  late.plays[4].plies = 0;
  late.keys = ['e'];
  assert.equal(needsKey(late, 'e'), false);
  assert.equal(gradePlay(late, 'e').grade, 'blunder');
  assert.equal(gradePlay(late, 'e').shallow, true);
  assert.equal(gradePlay(late, 'e').played.plies, 0);
  assert.equal(gradePlay(late, 'a').shallow, false);

  // The first play of a list is the best of its read whatever its ply (one candidate: nothing is read deeper).
  const one = annotate({ kind: 'plays', turn: 1, dice: [3, 1], plies: 2, plays: [play('a', 0.4, 0.7, 0), play('b', 0.1, 0.5, 0)] });
  assert.equal(needsKey(one, 'a'), false);
  assert.equal(gradePlay(one, 'a').grade, 'best');
  assert.equal(needsKey(one, 'b'), true, 'the other play is read again, with the best, to the full depth');
  // At 0-ply (Quick) every play is at the top ply.
  const quick = annotate({ kind: 'plays', turn: 1, dice: [3, 1], plies: 0, plays: [play('a', 0.4, 0.7, 0), play('b', 0.1, 0.5, 0)] });
  assert.equal(needsKey(quick, 'b'), false);
  assert.equal(gradePlay(quick, 'b').grade, 'blunder');
  const fb = before();
  fb.plays[4].plies = 0;
  fb.fallback = true;
  assert.equal(needsKey(fb, 'e'), false, 'nothing is read again for the pip-count fallback');
});

test('hints and alternatives leave out plays that were not read as deep as the best', () => {
  const b = before();
  b.plays[2].plies = 0;                       // 'c', within 0.12 of the best but left at 0-ply
  assert.deepEqual(hintList(b).map(h => h.text), ['a', 'b', 'd']);
  assert.deepEqual(gradePlay(b, 'b').alternatives.map(p => p.key), ['a', 'd']);
  assert.deepEqual(hintList(before()).map(h => h.text), ['a', 'b', 'c', 'd']);
});

test('luck is the roll against the average roll', () => {
  const rolls = [];
  for (let d1 = 1; d1 <= 6; d1++) for (let d2 = 1; d2 <= d1; d2++) rolls.push({ d1, d2, weight: d1 === d2 ? 1 : 2, equity: d1 === d2 ? 0.5 : 0 });
  const pre = { kind: 'preroll', rolls };
  const mean = 6 * 0.5 / 36;
  assert.ok(Math.abs(luckOf(pre, [4, 4]) - (0.5 - mean)) < 1e-9);
  assert.ok(Math.abs(luckOf(pre, [2, 5]) - (0 - mean)) < 1e-9, 'dice in either order');
  assert.deepEqual([0.4, 0.2, 0.05, -0.2, -0.5].map(luckLabel), ['very lucky', 'lucky', '', 'unlucky', 'very unlucky']);
});

test('hints list the plays worth considering', () => {
  // losses from the best (0.20): a 0, b 0.01, c 0.04, d 0.08, e 0.18 (out of range)
  const h = hintList(before());
  assert.deepEqual(h.map(x => x.text), ['a', 'b', 'c', 'd']);
  assert.equal(h[0].label, 'best');
  assert.equal(h[2].label, '−0.040');
  assert.equal(h[0].sub, '60%');
  assert.equal(h[0].color, GRADES.best.color);
  assert.equal(h[2].color, GRADES.inaccuracy.color);
});

test('the stake line', () => {
  assert.equal(stakeLine({ turn: 1, equity: 0.21 }, { value: 2 }, s => s === 1 ? 'You' : 'AI'), 'You +0.42 of 2');
  assert.equal(stakeLine({ turn: 2, equity: 0.5 }, { value: 1 }, s => s === 1 ? 'You' : 'AI'), 'AI +0.50 of 1');
  assert.equal(stakeLine({ turn: 1, equity: -0.5 }, { value: 1 }, s => s === 1 ? 'You' : 'AI'), 'AI +0.50 of 1');
  assert.equal(stakeLine({ turn: 1, equity: 0.004 }, { value: 4 }, () => 'You'), 'Even');
});

test('which nodes are graded', () => {
  const n = (kind, side, extra) => ({ kind, side, ...extra });
  assert.equal(gradesNode(n('play', 1), 1, false), true);
  assert.equal(gradesNode(n('play', 2), 1, false), false);
  assert.equal(gradesNode(n('play', 2), 1, true), true);
  assert.equal(gradesNode(n('take', 2), 0, false), true, 'study grades both');
  assert.equal(gradesNode(n('roll', 1), 1, false), false);
  assert.equal(gradesNode(n('roll', 1, { couldDouble: true }), 1, false), true);
  assert.equal(gradesNode(n('resign', 1), 1, true), false);
  assert.equal(gradesNode(n('root', 0), 0, true), false);
});

test('key moments and totals', () => {
  const node = (side, loss, grade, luck = 0, kind = 'play') => ({ kind, side, luck, grade: loss == null ? null : { loss, grade } });
  const line = [node(1, 0.02, 'good'), node(2, 0.3, 'blunder'), node(1, 0.12, 'blunder'), node(1, 0.06, 'mistake'), node(1, 0.2, 'blunder'), node(1, 0.09, 'mistake'), node(1, null, null, 0.3, 'roll')];
  assert.deepEqual(keyMoments(line, 1).map(n => n.grade.loss), [0.12, 0.2, 0.09]);
  const t = totals(line, 1);
  assert.ok(Math.abs(t.errors - 0.49) < 1e-9 && Math.abs(t.luck - 0.3) < 1e-9 && t.decisions === 5);
});

test('cube decisions count in key moments and totals', () => {
  const cube = (kind, side, loss, grade) => ({ kind, side, luck: 0.1, cubeGrade: { loss, grade } });
  const play = (side, loss, grade) => ({ kind: 'play', side, grade: { loss, grade } });
  const line = [play(1, 0.06, 'mistake'), cube('roll', 1, 0.22, 'blunder'), play(1, 0.07, 'mistake'), cube('double', 2, 0.3, 'blunder'), cube('pass', 1, 0.08, 'mistake'), cube('take', 1, 0, 'best'), play(1, 0.5, 'blunder')];
  assert.deepEqual(keyMoments(line, 1).map(n => gradeOf(n).loss), [0.22, 0.08, 0.5], 'the three biggest of side 1, plays or not');
  assert.equal(keyMoments(line, 0).length, 3);
  assert.ok(keyMoments(line, 0).includes(line[3]), 'in study mode the other side\'s double too');
  const t = totals(line, 1);
  assert.ok(Math.abs(t.errors - 0.93) < 1e-9, 'a missed double, a pass and three plays');
  assert.equal(t.decisions, 6);
  assert.ok(Math.abs(t.luck - 0.1) < 1e-9, 'only a roll has luck');
  assert.equal(gradeOf({ kind: 'roll' }), null);
});

test('totals and key moments are in points: each loss and each roll\'s luck at the cube when it happened', () => {
  const at = (value, owner = 0) => ({ cube: { value, owner } });
  // Side 1: a play at cube 1; side 2 doubles, side 1 takes wrongly (cube 1 before, 2 after); then at cube 2
  // a lucky roll, a mistake of a play, and a missed redouble by side 1, who owns the cube.
  const play1 = { kind: 'play', side: 1, pos: at(1), grade: { loss: 0.12, grade: 'blunder' } };
  const dbl = { kind: 'double', side: 2, pos: at(1), parent: play1, cubeGrade: { loss: 0, grade: 'best' } };
  const take = { kind: 'take', side: 1, pos: at(2, 1), parent: dbl, cubeGrade: { loss: 0.10, grade: 'mistake' } };
  const roll2 = { kind: 'roll', side: 2, pos: at(2, 1), parent: take, luck: 0.3 };
  const play2 = { kind: 'play', side: 2, pos: at(2, 1), parent: roll2, grade: { loss: 0.2, grade: 'blunder' } };
  const roll1 = { kind: 'roll', side: 1, pos: at(2, 1), parent: play2, luck: -0.25, cubeGrade: { loss: 0.07, grade: 'mistake' } };
  const play3 = { kind: 'play', side: 1, pos: at(2, 1), parent: roll1, grade: { loss: 0.08, grade: 'mistake' } };
  // Side 1 redoubles to 4 and side 2 passes: a double and a pass leave the cube as it was (2, side 1's), as the game record does.
  const pass = { kind: 'pass', side: 2, pos: at(2, 1), parent: { kind: 'double', side: 1, pos: at(2, 1) }, cubeGrade: { loss: 0.06, grade: 'mistake' } };
  const line = [play1, dbl, take, roll2, play2, roll1, play3, pass];
  assert.deepEqual([play1, dbl, take, roll2, play2, roll1, pass].map(stakeOf), [1, 1, 1, 2, 2, 2, 2], 'a take is made at the cube before it; a pass at the cube the double was made from');
  const one = totals(line, 1), two = totals(line, 2);
  assert.ok(Math.abs(one.errors - (0.12 + 0.10 + 2 * 0.07 + 2 * 0.08)) < 1e-9);
  assert.ok(Math.abs(one.luck - 2 * -0.25) < 1e-9);
  assert.equal(one.decisions, 4);
  assert.ok(Math.abs(two.errors - (2 * 0.2 + 2 * 0.06)) < 1e-9);
  assert.ok(Math.abs(two.luck - 2 * 0.3) < 1e-9);
  // Side 1's four, by points: 0.12, 0.10, 0.14, 0.16. The three that cost most, in game order.
  assert.deepEqual(keyMoments(line, 1), [play1, roll1, play3], 'the missed redouble at cube 2 outweighs the take at cube 1');
  assert.equal(stakeOf({ kind: 'play' }), 1, 'no position: a cube of 1');
});

test('luck is 0 without a usable read before the roll', () => {
  assert.equal(luckOf(null, [3, 1]), 0);
  assert.equal(luckOf(undefined, [3, 1]), 0);
  assert.equal(luckOf({ kind: 'preroll' }, [3, 1]), 0, 'no rolls in the read');
  assert.equal(luckOf({ kind: 'plays', plays: [] }, [3, 1]), 0, 'a read of a roll, not of the position before it');
  const rolls = [{ d1: 3, d2: 1, weight: 2, equity: 0.9 }, { d1: 6, d2: 6, weight: 1, equity: -0.9 }];
  assert.equal(luckOf({ kind: 'preroll', rolls, fallback: true }, [3, 1]), 0, 'the pip-count fallback measures no luck');
  assert.ok(luckOf({ kind: 'preroll', rolls }, [3, 1]) > 0);
});

test('totals survive a grade without a loss', () => {
  const t = totals([{ kind: 'play', side: 1, grade: { grade: 'best' } }, { kind: 'play', side: 1, grade: { grade: 'mistake', loss: 0.07 } }], 1);
  assert.ok(Math.abs(t.errors - 0.07) < 1e-9);
  assert.equal(t.decisions, 2);
});
