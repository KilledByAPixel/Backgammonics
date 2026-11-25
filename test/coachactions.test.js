// What the coach shows and does on request (src/page/coach-actions.js), with
// real games and grades made by coach.js from reads of the test's own: the
// hint, Their idea, the Try preview, Try it instead, Back to my move and Find
// better moves yourself. The page around it is fakes that record what was
// called.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeCoachActions } from '../src/page/coach-actions.js';
import { Game } from '../src/game.js';
import { Turn } from '../src/turn.js';
import { legalPlays, formatPlay } from '../src/board.js';
import { annotate, gradePlay, hintList, GRADES } from '../src/coach.js';
import { resolveLevel } from '../src/wording.js';
import { diceWords } from '../src/access.js';

const BEST = '8/5 6/5', POOR = '24/23 24/21';
const playOf = (node, text) => legalPlays(node.pos, node.dice).find(p => formatPlay(p.steps) === text);
const read = (p, equity, win) => ({ key: p.pos.key(), steps: p.steps, text: formatPlay(p.steps), equity, cubeless: equity, out: [win, 0, 0, 0, 0], plies: 2 });

// The player (side 1) opened with 3-1, read with 8/5 6/5 best by 0.15; with
// `text` the play is made and graded, else the turn is on the board.
function opening(text) {
  const game = new Game({ cube: false });
  const roll = game.roll([3, 1]);
  roll.analysis = annotate({ kind: 'plays', turn: 1, dice: [3, 1], plies: 2, plays: [read(playOf(roll, BEST), 0.10, 0.55), read(playOf(roll, POOR), -0.05, 0.50)] });
  roll.analysisDone = true;
  if (!text) return { game, roll };
  const mine = game.play(playOf(roll, text).steps);
  mine.grade = gradePlay(roll.analysis, mine.pos.key());
  return { game, roll, mine };
}

// The module with a page of fakes. calls: every hook called, in order.
function setup(game, over = {}) {
  const page = {
    game, settings: { human: 1, level: 7, coachFor: 'strong', show: { hints: false } },
    coachOff: false, turn: null, turnNode: null, aiNode: null, live: false, overShown: 'x',
    cubeHint: null, canRoll: false, inGame: true, said: [], flashed: [], calls: [], renders: [],
    ...over,
  };
  const call = name => (...a) => { page.calls.push([name, ...a]); };
  const actions = makeCoachActions({
    vars: {
      get game() { return page.game; }, get settings() { return page.settings; }, get coachOff() { return page.coachOff; },
      get turn() { return page.turn; }, get turnNode() { return page.turnNode; }, get aiNode() { return page.aiNode; },
      set live(on) { page.live = on; }, set overShown(n) { page.overShown = n; },
    },
    coach: { inGame: () => page.inGame },
    whoIn: c => c === page.settings.human ? 'you' : 'the AI',
    diceText: diceWords,
    coachLevel: () => resolveLevel(page.settings.coachFor, page.settings.level),
    canRoll: () => page.canRoll, cubeHint: () => page.cubeHint,
    feedbackNode: () => page.feedback || null,
    sideCtx: side => ({ level: 'strong', who: side === 1 ? 'You' : 'The AI', whose: side === 1 ? 'your' : 'its' }),
    cubeSpeech: node => `cube speech ${node.id}`,
    cancelAI: call('cancelAI'), afterChange: call('afterChange'), gameOver: call('gameOver'),
    startLinger: node => { page.calls.push(['startLinger', node.id]); },
    goTo: (node, opts) => { page.calls.push(['goTo', node.id, opts]); },
    render: () => { page.renders.push('render'); page.endingSeen = actions.ending; },
    renderBoard: () => { page.renders.push('board'); }, renderStatus: () => { page.renders.push('status'); },
    announce: text => { page.said.push(text); }, flash: text => { page.flashed.push(text); },
    playSound: name => { page.calls.push(['playSound', name]); },
  });
  return { page, actions };
}

// The player's turn on the board at the roll.
const onTurn = (page, roll) => { page.turn = new Turn(roll.pos, roll.dice); page.turnNode = roll; };

test('hintsFor: the coach\'s plays for the player\'s roll, or null', () => {
  const { game, roll } = opening();
  const { page, actions } = setup(game);
  assert.equal(actions.hintsFor(), null, 'no turn on the board');
  onTurn(page, roll);
  assert.deepEqual(actions.hintsFor(), hintList(roll.analysis));
  assert.equal(actions.hintsFor().length, 1, 'only plays within 0.12 of the best');
  page.aiNode = roll;
  assert.equal(actions.hintsFor(), null, 'the AI at work');
  page.aiNode = null;
  page.coachOff = true;
  assert.equal(actions.hintsFor(), null, 'the coach off');
  page.coachOff = false;
  roll.analysis = { kind: 'preroll' };
  assert.equal(actions.hintsFor(), null, 'not read for plays');
  page.turn.forced = true;
  assert.equal(actions.hintsFor(), null, 'nothing to choose');
});

test('toggleHint: on and off, the cube\'s hint, and why there is none', () => {
  const { game, roll } = opening();
  const { page, actions } = setup(game, { canRoll: true });
  assert.deepEqual(actions.toggleHint(), []);
  assert.deepEqual(page.flashed, ['Roll first: a hint shows the best plays for your roll.']);
  assert.equal(actions.hintOn, false);
  onTurn(page, roll);
  assert.deepEqual(actions.toggleHint(), [BEST]);
  assert.equal(actions.hintOn, true);
  assert.equal(actions.hintsWanted(), true);
  assert.deepEqual(actions.toggleHint(), [], 'pressed again: hidden');
  assert.equal(actions.hintOn, false);
  assert.equal(actions.hintsWanted(), false);
  page.settings.show.hints = true;
  assert.equal(actions.hintsWanted(), true, 'Best play always on');
  page.cubeHint = 'The coach would double here.';
  assert.deepEqual(actions.toggleHint(), ['The coach would double here.']);
  assert.equal(page.said.at(-1), 'Hint: The coach would double here.');
  actions.toggleHint();
  page.cubeHint = '';
  assert.deepEqual(actions.toggleHint(), [], 'the cube not read yet');
  assert.equal(actions.hintOn, true);
  actions.clearCoachViews();
  assert.equal(actions.hintOn, false);
  page.cubeHint = null;
  page.turn.forced = true;
  assert.deepEqual(actions.toggleHint(), []);
  assert.equal(page.flashed.at(-1), 'There is nothing to choose with this roll.');
  page.coachOff = true;
  assert.deepEqual(actions.toggleHint(), []);
});

test('Their idea: from the player\'s play, the rolls the other side wants most and least', () => {
  const { game, roll } = opening();
  const { page, actions } = setup(game);
  assert.equal(actions.toggleThreat(), false);
  assert.match(page.flashed[0], /^Their idea shows what the other side hopes to roll after a play/);
  const mine = game.play(playOf(roll, BEST).steps);
  assert.equal(actions.threatPlay(), mine);
  assert.equal(actions.toggleThreat(), true);
  assert.equal(actions.threat, mine);
  assert.equal(actions.threatHtml(), '<p class="muted">The coach is still reading that position…</p>');
  const rolls = [[6, 6, 0.9], [5, 5, 0.8], [6, 5, 0.7], [4, 1, 0.1], [2, 1, 0.0], [1, 1, -0.2], [3, 2, 0.3]].map(([d1, d2, equity]) => ({ d1, d2, equity }));
  mine.analysis = { kind: 'preroll', rolls };
  mine.analysisDone = true;
  const html = actions.threatHtml();
  assert.ok(html.includes('the AI would most like to roll <b>double 6, double 5 or 6 and 5</b>, and least <b>double 1, 2 and 1 or 4 and 1</b>.'), html);
  assert.ok(html.includes(`after <button type="button" class="chip" data-chip="${mine.id}:played">${BEST}</button>,`), html);
  // Below Strong: the play in words too (the rolls are in words at every level).
  page.settings.coachFor = 'club';
  const words = actions.threatHtml();
  assert.ok(words.includes('the AI would most like to roll <b>double 6, double 5 or 6 and 5</b>, and least <b>double 1, 2 and 1 or 4 and 1</b>.'), words);
  assert.ok(words.includes(`after <button type="button" class="chip" data-chip="${mine.id}:played">8 to 5, 6 to 5</button>,`), words);
  assert.ok(!words.replace(/<[^>]*>/g, '').includes('/'), words);
  page.settings.coachFor = 'strong';
  assert.equal(actions.toggleThreat(), false, 'pressed again: hidden');
  assert.equal(actions.threat, null);
  // The other side's roll and play: Their idea still looks from the player's latest play.
  game.roll([5, 2]);
  const theirs = game.play(legalPlays(game.current.pos, game.current.dice)[0].steps);
  assert.equal(actions.threatPlay(), mine);
  assert.equal(actions.threatPlay(theirs), mine, 'from the AI\'s play too');
  page.coachOff = true;
  assert.equal(actions.toggleThreat(), false);
});

test('showPlay: a play shown on the board and put back; best marks the roll helped; clearCoachViews ends a pinned one', () => {
  const { game, roll, mine } = opening(POOR);
  const { page, actions } = setup(game);
  const spec = { node: roll, steps: mine.steps, text: '24 to 23, 24 to 21', color: GRADES.blunder.color };
  actions.showPlay(spec);
  assert.equal(actions.peek, spec, 'peek is the spec');
  assert.deepEqual(page.renders, ['board', 'status']);
  assert.equal(roll.helped, undefined, 'the play made, shown again: the roll is not helped');
  actions.showPlay(null);
  assert.equal(actions.peek, null);
  assert.deepEqual(page.renders, ['board', 'status', 'board', 'status']);
  actions.showPlay(null);
  assert.equal(page.renders.length, 4, 'nothing shown: nothing drawn');
  actions.showPlay({ node: roll, steps: mine.grade.best.steps, text: '8 to 5, 6 to 5', color: GRADES.best.color, best: true });
  assert.equal(roll.helped, true, 'the coach\'s play seen: a good play here is no longer found alone');
  assert.equal(actions.pinned, null);
  actions.pinned = `${mine.id}:best`;
  assert.equal(actions.pinned, `${mine.id}:best`);
  actions.clearCoachViews();
  assert.deepEqual([actions.peek, actions.pinned], [null, null]);
});

test('the Try preview: peekAt shows the coach\'s play, disarm ends one kept on, clearCoachViews ends all', () => {
  const { game, roll, mine } = opening(POOR);
  const { page, actions } = setup(game);
  actions.peekAt(mine);
  assert.deepEqual(actions.peek, { node: roll, steps: mine.grade.best.steps, text: BEST, color: GRADES.best.color, best: true });
  page.settings.coachFor = 'beginner';
  actions.peekAt(mine);
  assert.equal(actions.peek.text, '8 to 5, 6 to 5', 'in words below Strong');
  page.settings.coachFor = 'strong';
  page.renders.length = 2;
  assert.equal(roll.helped, true, 'a good play here is no longer found alone');
  assert.deepEqual(page.renders, ['board', 'status']);
  actions.peekAt(null);
  assert.equal(actions.peek, null);
  actions.peekAt(null);
  assert.deepEqual(page.renders, ['board', 'status', 'board', 'status'], 'nothing to end: nothing drawn');
  actions.armed = mine;
  actions.peekAt(mine);
  actions.disarm();
  assert.equal(actions.armed, null);
  assert.equal(actions.peek, null);
  assert.equal(page.endingSeen, true, 'ending while the redraw runs');
  assert.equal(actions.ending, false);
  actions.armed = mine;
  actions.peekAt(mine);
  actions.pinned = `${mine.id}:played`;
  actions.clearCoachViews();
  assert.deepEqual([actions.hintOn, actions.threat, actions.peek, actions.armed, actions.pinned], [false, null, null, null, null]);
});

test('Try it instead says the coach\'s play in words below Strong', () => {
  const { game, mine } = opening(POOR);
  const { page, actions } = setup(game);
  page.settings.coachFor = 'beginner';
  assert.equal(actions.tryInstead(mine), true);
  assert.equal(page.said.at(-1), 'Back to 3 and 1. The coach\'s play: 8 to 5, 6 to 5.');
});

test('Try it instead: the coach\'s play as a branch from the same roll; Back to my move returns', () => {
  const { game, roll, mine } = opening(POOR);
  const { page, actions } = setup(game);
  page.feedback = mine;
  assert.equal(actions.tryInstead(), true, 'without a node: the play in the card');
  const tried = game.current;
  assert.equal(formatPlay(tried.steps), BEST);
  assert.equal(tried.parent, roll);
  assert.deepEqual(tried.backTo, { node: mine, text: POOR });
  assert.equal(roll.helped, true);
  assert.equal(page.live, true);
  assert.equal(page.overShown, null);
  assert.deepEqual(page.calls.map(c => c[0]), ['cancelAI', 'startLinger', 'playSound', 'afterChange']);
  assert.deepEqual(page.calls[1], ['startLinger', tried.id], 'the coach\'s play tried lingers as any play made does');
  assert.deepEqual(page.calls[2], ['playSound', 'undo']);
  assert.equal(page.said.at(-1), `Back to 3 and 1. The coach's play: ${BEST}.`);
  assert.equal(actions.backToMine(), true);
  assert.deepEqual(page.calls.at(-1), ['goTo', mine.id, { verdict: false }]);
  // Nothing to try: the best play, a node no longer in the game, a node with no backTo.
  const best = opening(BEST);
  assert.equal(setup(best.game).actions.tryInstead(best.mine), false);
  page.inGame = false;
  assert.equal(actions.tryInstead(mine), false);
  page.inGame = true;
  game.goTo(mine);
  assert.equal(actions.backToMine(), false);
});

test('Try it instead does nothing for a play as good as the coach\'s: graded best, or nothing lost', () => {
  // Each condition of the guard alone: graded best though the numbers differ, and graded
  // other than best with nothing lost. Nothing is cancelled, marked or played.
  for (const [what, change] of [['graded best', { grade: 'best' }], ['nothing lost', { grade: 'good', loss: 0 }]]) {
    const { game, roll, mine } = opening(POOR);
    mine.grade = { ...mine.grade, ...change };
    assert.ok(what === 'graded best' ? mine.grade.loss > 0 : mine.grade.grade !== 'best', what);
    const { page, actions } = setup(game);
    assert.equal(actions.tryInstead(mine), false, what);
    assert.deepEqual(page.calls, [], `${what}: no cancelAI, no sound, no afterChange`);
    assert.equal(roll.helped, undefined, `${what}: the roll is not marked as helped`);
    assert.equal(game.current, mine, `${what}: the game stays where it was`);
    assert.equal(roll.children.length, 1, `${what}: no branch played`);
    assert.deepEqual(page.said, []);
  }
});

test('Find better moves yourself: Try again goes back to the roll, Show answer says the verdict', () => {
  const { game, roll, mine } = opening(POOR);
  const { page, actions } = setup(game);
  actions.retry(mine);
  assert.equal(roll.retry, true);
  assert.deepEqual(page.calls, [['goTo', roll.id, { verdict: false }]]);
  assert.deepEqual(page.flashed, ['Find a better play with the same roll.']);
  actions.reveal(mine);
  assert.equal(mine.revealed, true);
  assert.equal(roll.helped, true);
  assert.equal(page.said.at(-1), `Coach: Blunder. Played ${POOR}. Better was ${BEST}.`);
  // A cube decision: made again from where it was made; Show answer says the cube's verdict.
  const cube = { kind: 'double', id: 99, parent: roll };
  page.calls.length = 0;
  actions.retry(cube);
  assert.equal(game.current, roll);
  assert.deepEqual(page.calls.map(c => c[0]), ['cancelAI', 'afterChange']);
  assert.equal(page.live, true);
  assert.equal(page.overShown, null);
  assert.equal(page.flashed.at(-1), 'Make the choice again.');
  actions.reveal(cube);
  assert.equal(cube.revealed, true);
  assert.equal(page.said.at(-1), 'cube speech 99');
});
