// The after-game parts of the page (src/page/review.js), with real games: the
// finished game's outcome for the player, the ladder's next level and its
// sentence, the note under the result, the totals line and the key moments,
// and gameOver(), which counts a game once and never a tried line.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeReview } from '../src/page/review.js';
import { Game } from '../src/game.js';
import { legalPlays, formatPlay } from '../src/board.js';
import { LEVELS } from '../src/levels.js';
import { annotate, gradePlay } from '../src/coach.js';
import { resolveLevel, levelGrade } from '../src/wording.js';
import { diceWords } from '../src/access.js';

const SIDE_NAME = { 1: 'Light', 2: 'Dark' };
const playOf = (node, text) => legalPlays(node.pos, node.dice).find(p => formatPlay(p.steps) === text);
const playFirst = game => game.play(legalPlays(game.current.pos, game.current.dice)[0].steps);

// A game that ends with a double passed by `loser`: side 1 opens with 3-1;
// for side 1 to pass, side 2 doubles at once; for side 2 to pass, side 2
// plays 5-2 and side 1 doubles. Every node is kept by name.
function passed(loser) {
  const game = new Game({ cube: true });
  const r1 = game.roll([3, 1]), p1 = playFirst(game);
  if (loser === 1) { const double = game.double(), pass = game.pass(); return { game, r1, p1, double, pass }; }
  const r2 = game.roll([5, 2]), p2 = playFirst(game);
  const double = game.double(), pass = game.pass();
  return { game, r1, p1, r2, p2, double, pass };
}

// The page's turnOf (app.js), which the module is given.
function turnOf(node) {
  let turns = node.kind === 'double' || node.kind === 'take' || node.kind === 'pass' ? 1 : 0;
  for (let n = node; n.parent; n = n.parent) if (n.kind === 'roll') turns++;
  return turns;
}

// A stand-in for an element: what the module sets on it.
const element = () => ({ hidden: false, html: '', scrolled: 0, scrollIntoView() { this.scrolled++; } });

// The module with a page of fakes: what it said and played, what it called, its elements, the storage.
function setup(game, { settings: over = {}, vars: more = {} } = {}) {
  const settings = { human: 1, level: 2, ladder: true, coachFor: 'strong', ...over };
  const page = {
    game, settings, coachOff: false, score: { you: 0, ai: 0 }, overShown: null, waiting: 0,
    stored: [], said: [], sounds: [], calls: [], els: new Map(), ...more,
  };
  page.storage = { setItem: (k, v) => { page.stored.push([k, v]); } };
  const $ = sel => { if (!page.els.has(sel)) page.els.set(sel, element()); return page.els.get(sel); };
  const whoIn = c => !page.settings.human ? SIDE_NAME[c] : c === page.settings.human ? 'you' : 'the AI';
  const review = makeReview({
    vars: {
      get game() { return page.game; }, get settings() { return page.settings; },
      get coachOff() { return page.coachOff; }, get storage() { return page.storage; },
      get score() { return page.score; }, set score(s) { page.score = s; },
      get overShown() { return page.overShown; }, set overShown(n) { page.overShown = n; },
    },
    $, coach: { queue: () => Array(page.waiting).fill({}) }, SIDE_NAME,
    name: c => { const w = whoIn(c); return w[0].toUpperCase() + w.slice(1); },
    diceText: diceWords,
    plural: (n, w) => `${n} ${n === 1 ? w : w + 's'}`,
    turnOf,
    coachLevel: () => resolveLevel(page.settings.coachFor, page.settings.level),
    reasonsFor: () => ['It leaves a shot on the 5-point.'],
    answerTexts: () => [],
    sideCtx: side => ({ level: 'strong', who: side === 1 ? 'You' : 'The AI', whose: side === 1 ? 'your' : 'its' }),
    CUBE_DID: { double: 'doubled', roll: 'rolled', take: 'took', pass: 'passed' },
    setHTML: (el, html) => { el.html = html; },
    announce: text => { page.said.push(text); },
    flash: text => { page.calls.push(['flash', text]); },
    playSound: s => { page.sounds.push(s); },
    save: () => { page.calls.push('save'); },
    kept: ok => { page.calls.push(['kept', ok]); },
    render: () => { page.calls.push('render'); },
    goTo: node => { page.calls.push(['goTo', node.id]); },
    openNewGame: () => { page.calls.push('openNewGame'); },
    exportGame: () => { page.calls.push('exportGame'); },
  });
  return { page, review };
}

test('gameOutcome: the finished game for the player, from the end of the line; null for no game, study mode or a tried line', () => {
  const lost = passed(1), won = passed(2);
  assert.equal(setup(won.game).review.gameOutcome(), 1, 'side 2 passed: the player (side 1) won');
  assert.equal(setup(lost.game).review.gameOutcome(), -1, 'the player passed: lost');
  assert.equal(setup(won.game, { settings: { human: 2 } }).review.gameOutcome(), -1, 'the same game, the player on side 2');
  assert.equal(setup(won.game, { settings: { human: 0 } }).review.gameOutcome(), null, 'study mode: no outcome');

  won.game.goTo(won.r1);
  assert.equal(setup(won.game).review.gameOutcome(), 1, 'stepped back to the first roll: the line still ends in the win');

  const going = new Game({ cube: true });
  going.roll([3, 1]); playFirst(going);
  assert.equal(setup(going).review.gameOutcome(), null, 'not finished');

  won.double.backTo = { node: won.p2, text: 'rolled' };
  assert.equal(setup(won.game).review.gameOutcome(), null, 'a line being tried is not the game\'s result');
});

test('ladderLevel and ladderSentence: one step up for a win, down for a loss, the ends of the ladder, and nothing with it off', () => {
  const won = passed(2).game, lost = passed(1).game;
  const at = (game, level, ladder = true) => setup(game, { settings: { level, ladder } }).review;

  assert.equal(at(won, 2).ladderLevel(), 3);
  assert.equal(at(won, 2).ladderSentence(), `Next game: level 4 · ${LEVELS[3].name}, one step up.`);
  assert.equal(at(lost, 2).ladderLevel(), 1);
  assert.equal(at(lost, 2).ladderSentence(), `Next game: level 2 · ${LEVELS[1].name}, one step down.`);

  const top = LEVELS.length - 1;
  assert.equal(at(won, top).ladderLevel(), top, 'a win at the top level stays there');
  assert.equal(at(won, top).ladderSentence(), `You beat ${LEVELS[top].name}, the strongest level!`);
  assert.equal(at(lost, 0).ladderLevel(), 0, 'a loss at the bottom stays there');
  assert.equal(at(lost, 0).ladderSentence(), `Next game: level 1 · ${LEVELS[0].name} again.`);

  assert.equal(at(won, 2, false).ladderLevel(), 2, 'ladder off: the level stays');
  assert.equal(at(won, 2, false).ladderSentence(), '');
  const going = new Game({ cube: true });
  assert.equal(at(going, 2).ladderLevel(), 2, 'no finished game: the level stays');
  assert.equal(at(going, 2).ladderSentence(), '');
});

test('nextGameNote: the ladder\'s sentence, or with the ladder off a better-matched level to try', () => {
  const won = passed(2).game, lost = passed(1).game;
  const note = (game, settings) => setup(game, { settings }).review.nextGameNote();
  assert.equal(note(won, { level: 2 }), `<p class="advice">Next game: level 4 · ${LEVELS[3].name}, one step up.</p>`);
  assert.equal(note(won, { level: 2, ladder: false }),
    `<p class="advice">Well played! Try level 4 · ${LEVELS[3].name} next (Settings → AI strength).</p>`);
  assert.equal(note(lost, { level: 2, ladder: false }),
    `<p class="advice">A tough one. Level 2 · ${LEVELS[1].name} may be more fun for learning (Settings → AI strength).</p>`);
  assert.equal(note(won, { level: LEVELS.length - 1, ladder: false }), '', 'nothing stronger to suggest');
  assert.equal(note(won, { level: 2, human: 0 }), '', 'study mode: no note');
});

test('the totals line: each side\'s mistakes and luck in points, the player first, with the signs of luck', () => {
  const g = passed(2);
  g.r1.luck = 0.25; g.r2.luck = -0.1;
  g.p1.grade = { loss: 0.04, grade: 'inaccuracy' };
  g.p2.grade = { loss: 0.012, grade: 'good' };
  const html = (settings, more) => setup(g.game, { settings, vars: more }).review.afterGameHtml();
  const totalsOf = h => h.match(/<ul class="totals">(.*?)<\/ul>/)[1];

  assert.equal(totalsOf(html({ human: 1 })),
    '<li>Your mistakes cost 0.04; the dice gave you +0.25.</li><li>The AI\'s mistakes cost 0.01; the dice gave it −0.10.</li>');
  assert.equal(totalsOf(html({ human: 2 })),
    '<li>Your mistakes cost 0.01; the dice gave you −0.10.</li><li>The AI\'s mistakes cost 0.04; the dice gave it +0.25.</li>');
  assert.equal(totalsOf(html({ human: 0 })),
    '<li>Light\'s mistakes cost 0.04; the dice gave Light +0.25.</li><li>Dark\'s mistakes cost 0.01; the dice gave Dark −0.10.</li>');

  // Below strong, in whole sentences with one decimal; luck against a side says the dice cost it.
  const words = (settings, more) => totalsOf(html({ coachFor: 'club', ...settings }, more));
  g.r1.luck = 0.31; g.r2.luck = 0; g.p1.grade = { loss: 0.42, grade: 'mistake' }; g.p2.grade = { loss: 0.12, grade: 'inaccuracy' };
  assert.equal(words({ human: 1 }),
    '<li>Your mistakes cost you about 0.4 points; the dice gave you about 0.3.</li><li>The AI\'s mistakes cost it about 0.1 points; the dice gave it almost nothing.</li>');
  g.r1.luck = -0.31;
  assert.equal(words({ human: 1 }),
    '<li>Your mistakes cost you about 0.4 points; the dice cost you about 0.3.</li><li>The AI\'s mistakes cost it about 0.1 points; the dice gave it almost nothing.</li>');
  assert.match(words({ human: 0 }), /^<li>Light's mistakes cost Light about 0\.4 points; the dice cost Light about 0\.3\.<\/li>/);
  assert.equal(totalsOf(html({ human: 1, coachFor: 'beginner' })), totalsOf(html({ human: 1, coachFor: 'club' })));
  // What rounds to 0.0 is "almost nothing", never "about 0.0 points"; luck a little against a side is not "cost" either.
  g.r1.luck = -0.03; g.r2.luck = 0.04; g.p1.grade = { loss: 0.03, grade: 'inaccuracy' }; g.p2.grade = { loss: 0.012, grade: 'good' };
  assert.equal(words({ human: 1 }),
    '<li>Your mistakes cost you almost nothing; the dice gave you almost nothing.</li><li>The AI\'s mistakes cost it almost nothing; the dice gave it almost nothing.</li>');
  g.r2.luck = 0;
  g.r1.luck = 0.25; g.p1.grade = { loss: 0.04, grade: 'inaccuracy' }; g.p2.grade = { loss: 0.012, grade: 'good' };

  const done = html({ human: 1 });
  assert.match(done, /<p>No big mistakes this game\. Nicely played\.<\/p>/, 'no mistake or blunder: said so');
  assert.doesNotMatch(done, /still reading/);
  const reading = html({ human: 1 }, { waiting: 2 });
  assert.doesNotMatch(reading, /Nicely played/, 'not while the coach is still reading');
  assert.match(reading, /The coach is still reading 2 positions…/);
  assert.equal(html({ human: 1 }, { coachOff: true }), '', 'the coach off: nothing');
});

test('key moments: a blunder as a link to its play, with its size and why, and the words for a beginner', () => {
  const game = new Game({ cube: false });
  const roll = game.roll([3, 1]);
  const best = playOf(roll, '8/5 6/5'), poor = playOf(roll, '24/23 24/21');
  const read = (p, equity, win) => ({ key: p.pos.key(), steps: p.steps, text: formatPlay(p.steps), equity, cubeless: equity, out: [win, 0, 0, 0, 0], plies: 2 });
  roll.analysis = annotate({ kind: 'plays', turn: 1, dice: [3, 1], plies: 2, plays: [read(best, 0.10, 0.55), read(poor, -0.05, 0.50)] });
  roll.analysisDone = true;
  const mine = game.play(poor.steps);
  mine.grade = gradePlay(roll.analysis, mine.pos.key());
  assert.equal(mine.grade.grade, 'blunder');

  const strong = setup(game).review.afterGameHtml();
  const label = levelGrade(mine.grade, 'strong').label;
  assert.ok(strong.includes(
    `<li><button class="chip" data-id="${mine.id}" title="Jump to this play">Turn 1 · 3 and 1: 24/23 24/21</button> ${label} −0.150. ` +
    '<span class="muted">It leaves a shot on the <span class="pt" data-side="1" data-pt="4">5-point</span>.</span></li>'), strong);
  assert.doesNotMatch(strong, /Nicely played/);

  const club = setup(game, { settings: { coachFor: 'club' } }).review.afterGameHtml();
  assert.ok(club.includes(`3 and 1: 24 to 23, 24 to 21</button> ${levelGrade(mine.grade, 'club').label}: gave up about 5 games in 100. <span`), club);

  const beginner = setup(game, { settings: { coachFor: 'beginner' } }).review.afterGameHtml();
  assert.match(beginner, new RegExp(`3 and 1: 24 to 23, 24 to 21</button> ${levelGrade(mine.grade, 'beginner').label}\\. <span`), 'a beginner is not given the equity');

  const theirs = setup(game, { settings: { human: 2 } }).review.afterGameHtml();
  assert.doesNotMatch(theirs, /data-id/, 'only the player\'s own decisions are key moments');
});

test('gameOver: a finished game is announced and counted once; taken back and finished again, it is not counted again', () => {
  const g = passed(2);
  const { page, review } = setup(g.game);
  review.gameOver();
  assert.deepEqual(page.score, { you: 1, ai: 0 }, 'the player won one point');
  assert.equal(g.game.root.scored, true, 'the game is marked as counted');
  assert.equal(page.stored.length, 1, 'the score is written');
  assert.deepEqual(JSON.parse(page.stored[0][1]), { you: 1, ai: 0 });
  assert.deepEqual(page.said, [`Game over. You win: the AI passed the double. 1 point. Next game: level 4 · ${LEVELS[3].name}, one step up.`]);
  assert.deepEqual(page.sounds, ['win']);
  assert.deepEqual(page.calls, [['kept', true], 'save', 'render']);
  assert.equal(page.els.get('#scorePanel').scrolled, 1, 'the score panel is brought into view');
  assert.equal(page.overShown, g.pass);

  review.gameOver();
  assert.equal(page.said.length, 1, 'the same finished position: nothing again');

  page.overShown = null;   // taken back and finished again
  review.gameOver();
  assert.deepEqual(page.score, { you: 1, ai: 0 }, 'not counted again');
  assert.equal(page.stored.length, 1, 'nothing written');
  assert.equal(page.said.length, 2, 'but announced again');
  assert.deepEqual(page.sounds, ['win', 'win']);
});

test('gameOver: a loss, a tried line, study mode and a game still going', () => {
  const lost = passed(1), lose = setup(lost.game);
  lose.review.gameOver();
  assert.deepEqual(lose.page.score, { you: 0, ai: 1 });
  assert.deepEqual(lose.page.sounds, ['lose']);
  assert.match(lose.page.said[0], /^Game over\. The AI wins: you passed the double\. 1 point\. Next game: level 2 · /);

  const tried = passed(2);
  tried.pass.backTo = { node: tried.double, text: 'took' };
  const t = setup(tried.game);
  t.review.gameOver();
  assert.deepEqual(t.page.score, { you: 0, ai: 0 }, 'a tried line does not score');
  assert.equal(tried.game.root.scored, undefined, 'nor is it marked');
  assert.equal(t.page.stored.length, 0);
  assert.deepEqual(t.page.said, ['The line you tried ends here. You win: the AI passed the double. 1 point. It doesn\'t count.']);
  assert.deepEqual(t.page.sounds, [], 'no fanfare');
  assert.deepEqual(t.page.calls, ['save', 'render']);

  const study = setup(passed(1).game, { settings: { human: 0 } });
  study.review.gameOver();
  assert.deepEqual(study.page.score, { you: 0, ai: 0 }, 'study mode does not score');
  assert.deepEqual(study.page.said, ['Game over. Dark wins: Light passed the double. 1 point.'], 'no ladder sentence');
  assert.deepEqual(study.page.sounds, ['win']);

  const going = new Game({ cube: true });
  going.roll([3, 1]); playFirst(going);
  const g = setup(going);
  g.review.gameOver();
  assert.deepEqual([g.page.said, g.page.sounds, g.page.calls, g.page.overShown], [[], [], [], null], 'not over: nothing');
});

test('the score panel: Review the game, Save game and New game, each doing its part', () => {
  const g = passed(2);
  const { page, review } = setup(g.game);
  review.renderScorePanel();
  const el = page.els.get('#scorePanel');
  assert.equal(el.hidden, false);
  assert.ok(el.html.includes('<button data-act="review">Review the game</button><button data-act="save">Save game</button><button data-act="new" class="primary">New game</button>'), el.html);
  const click = act => el.onclick({ target: { dataset: { act }, closest: () => null } });
  page.calls.length = 0;
  click('save');
  assert.deepEqual(page.calls, ['exportGame']);
  click('new');
  assert.deepEqual(page.calls, ['exportGame', 'openNewGame']);
});
