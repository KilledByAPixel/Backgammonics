// The coach's card (src/page/coach-card.js), with real games and grades made
// by coach.js from reads of the test's own: which plays and cube decisions the
// card is about, the words of a verdict and the reasons chosen for it, and the
// card's markup and buttons through renderCoach() with stand-in elements.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeCoachCard } from '../src/page/coach-card.js';
import { Game } from '../src/game.js';
import { legalPlays, formatPlay } from '../src/board.js';
import { annotate, gradePlay, gradeCube, gradesNode } from '../src/coach.js';
import { holds } from '../src/explain.js';
import { resolveLevel, levelGrade, describe, cubeVerdict } from '../src/wording.js';
import { diceWords } from '../src/access.js';

const SIDE_NAME = { 1: 'Light', 2: 'Dark' };
const BEST = '8/5 6/5', POOR = '24/23 24/21';
const BEST_W = '8 to 5, 6 to 5', POOR_W = '24 to 23, 24 to 21';   // the same plays in words
const playOf = (node, text) => legalPlays(node.pos, node.dice).find(p => formatPlay(p.steps) === text);
const read = (key, steps, equity, win) => ({ key, steps, text: formatPlay(steps), equity, cubeless: equity, out: [win, 0, 0, 0, 0], plies: 2 });

// A game the player (side 1) opened with 3-1 and played `text`, the roll read
// with 8/5 6/5 best by 0.15 (poor: 24/23 24/21's equity and win chance) and
// the play graded from that read.
function opening(text = POOR, { cube = false, poor: [equity, win] = [-0.05, 0.50] } = {}) {
  const game = new Game({ cube });
  const roll = game.roll([3, 1]);
  const best = playOf(roll, BEST), poor = playOf(roll, POOR);
  roll.analysis = annotate({ kind: 'plays', turn: 1, dice: [3, 1], plies: 2, plays: [
    read(best.pos.key(), best.steps, 0.10, 0.55), read(poor.pos.key(), poor.steps, equity, win),
  ] });
  roll.analysisDone = true;
  const mine = game.play(playOf(roll, text).steps);
  mine.grade = gradePlay(roll.analysis, mine.pos.key());
  return { game, roll, mine };
}

// The other side's reply: its first legal play of the roll.
function reply(game, dice) {
  game.roll(dice);
  return game.play(legalPlays(game.current.pos, game.current.dice)[0].steps);
}

// A stand-in for an element: what renderCoach sets on it.
function element() {
  const classes = new Set(), attrs = {};
  return {
    hidden: false, textContent: '', html: '', offsetHeight: 0, classes, attrs,
    style: { setProperty(name, value) { this[name] = value; } },
    classList: { toggle(name, on) { if (on) classes.add(name); else classes.delete(name); } },
    setAttribute(name, value) { attrs[name] = value; },
  };
}

// The card with a page of fakes: what it said, what its buttons called, its elements.
function setup(game, { settings: over = {}, vars: more = {} } = {}) {
  const settings = { human: 1, level: 7, coachFor: 'strong', gradeAI: false, findYourself: false, show: { grades: true, hints: false }, ...over };
  const page = {
    game, settings, turn: null, turnNode: null, aiNode: null, coachOff: false, coachNote: '', lastPointer: '',
    threat: null, peek: null, armed: null, said: [], calls: [], els: new Map(), ...more,
  };
  const $ = sel => { if (!page.els.has(sel)) page.els.set(sel, element()); return page.els.get(sel); };
  const call = name => node => { page.calls.push([name, node && node.id]); };
  const card = makeCoachCard({
    vars: {
      get game() { return page.game; }, get settings() { return page.settings; },
      get turn() { return page.turn; }, get turnNode() { return page.turnNode; }, get aiNode() { return page.aiNode; },
      get coachOff() { return page.coachOff; }, get coachNote() { return page.coachNote; }, get lastPointer() { return page.lastPointer; },
      get threat() { return page.threat; }, get peek() { return page.peek; },
      get armed() { return page.armed; }, set armed(n) { page.armed = n; },
    },
    $, coach: { wants: () => false }, SIDE_NAME,
    who: c => !page.settings.human ? SIDE_NAME[c] : c === page.settings.human ? 'You' : 'AI',
    whoIn: c => !page.settings.human ? SIDE_NAME[c] : c === page.settings.human ? 'you' : 'the AI',
    diceText: diceWords,
    isGraded: node => gradesNode(node, page.settings.human, page.settings.gradeAI),
    coachLevel: () => resolveLevel(page.settings.coachFor, page.settings.level),
    heldBack: () => false,
    setHTML: (el, html) => { el.html = html; },
    announce: text => { page.said.push(text); },
    hintsWanted: () => false, hintsFor: () => null, cubeHint: () => null, threatHtml: () => '',
    peekAt: node => { page.calls.push(['peekAt', node.id]); page.peek = { text: BEST }; },
    tryInstead: call('tryInstead'), tryCube: call('tryCube'), backToMine: call('backToMine'), retry: call('retry'), reveal: call('reveal'),
  });
  return { page, card };
}

test('the card is about the last two plays; feedbackNode is the latest graded one on show', () => {
  const { game, mine } = opening();
  const { card } = setup(game);
  assert.deepEqual(card.cardEntries(), [mine]);
  assert.equal(card.feedbackNode(), mine);
  const theirs = reply(game, [5, 2]);
  assert.deepEqual(card.recentPlays(), [mine, theirs]);
  assert.deepEqual(card.cardEntries(), [mine, theirs]);
  assert.equal(card.feedbackNode(), mine, 'the AI\'s play is not graded: the player\'s stays the one on show');
  assert.equal(card.cubeFeedbackNode(), null);
  // A third play pushes the first out of the card.
  game.roll([6, 4]);
  const next = game.play(legalPlays(game.current.pos, game.current.dice)[0].steps);
  assert.deepEqual(card.recentPlays(), [theirs, next]);
  assert.deepEqual(card.cardEntries(), [theirs, next]);
  assert.equal(card.feedbackNode(), null, 'nothing graded in the card');
  assert.deepEqual(card.recentPlays(mine), [mine], 'from a node of the test\'s choosing');
});

test('the words for a side: the player, the AI, and both sides in study mode', () => {
  const { game } = opening();
  const { card, page } = setup(game);
  assert.deepEqual(card.sideCtx(1), { level: 'strong', who: 'You', whose: 'your' });
  assert.deepEqual(card.sideCtx(2), { level: 'strong', who: 'The AI', whose: 'its' });
  page.settings.human = 0;
  page.settings.coachFor = 'beginner';
  assert.deepEqual(card.sideCtx(2), { level: 'beginner', who: 'Dark', whose: 'Dark\'s' });
});

test('reasonsFor: the facts that hold for the grade as shown, worked out once and kept with the grade', () => {
  const { game, mine } = opening();
  const { card, page } = setup(game);
  const g = mine.grade;
  assert.equal(g.grade, 'blunder');
  assert.equal(g.facts, undefined);
  const lines = card.reasonsFor(mine);
  assert.ok(Array.isArray(g.facts), 'the facts are kept with the grade');
  const facts = g.facts;
  assert.deepEqual(lines, describe(holds(facts, levelGrade(g, 'strong')), { level: 'strong', who: 'You', whose: 'your' }));
  assert.deepEqual(card.reasonsFor(mine, { race: false }),
    describe(holds(facts, levelGrade(g, 'strong')).filter(f => f.kind !== 'race'), { level: 'strong', who: 'You', whose: 'your' }));
  page.settings.coachFor = 'beginner';
  card.reasonsFor(mine);
  assert.equal(g.facts, facts, 'not worked out again for another level');
  // Where the race stands is said beside one other reason (wording.js describe), and left out with race: false.
  page.settings.coachFor = 'strong';
  g.facts = [facts[0], { kind: 'race', lead: 10 }];
  assert.ok(card.reasonsFor(mine).some(l => /race/i.test(l)), card.reasonsFor(mine).join(' | '));
  assert.ok(!card.reasonsFor(mine, { race: false }).some(l => /race/i.test(l)));
  assert.ok(card.reasonsFor(mine, { race: false }).length > 0);
  const best = opening(BEST);
  assert.equal(best.mine.grade.grade, 'best');
  assert.deepEqual(card.reasonsFor(best.mine), [], 'nothing to explain about the best play');
});

test('reasonsFor follows the grade as the level shows it: an inaccuracy has reasons for a strong player, none for a beginner', () => {
  // 0.04 worse than the best, 1 point of winning chance: an inaccuracy, which a beginner is shown as Good.
  const { game, mine } = opening(POOR, { poor: [0.06, 0.54] });
  const { card, page } = setup(game);
  const g = mine.grade;
  assert.equal(g.grade, 'inaccuracy');
  assert.equal(levelGrade(g, 'strong').flagged, true);
  assert.equal(levelGrade(g, 'beginner').key, 'good');
  const strong = card.reasonsFor(mine);
  assert.ok(strong.length > 0, 'the fault explained to a strong player');
  assert.deepEqual(strong, describe(holds(g.facts, levelGrade(g, 'strong')), { level: 'strong', who: 'You', whose: 'your' }));
  page.settings.coachFor = 'beginner';
  assert.deepEqual(card.reasonsFor(mine), [], 'a beginner told "Good move" is given no fault');
  assert.equal(card.gradeSpeech(mine), `Coach: Good move. Played ${POOR_W}. A little better was ${BEST_W}.`);
  page.settings.coachFor = 'club';
  assert.deepEqual(card.reasonsFor(mine), describe(holds(g.facts, levelGrade(g, 'club')), { level: 'club', who: 'You', whose: 'your' }));
  assert.ok(card.reasonsFor(mine).length > 0);
});

test('gradeSpeech: the verdict and reasons; Find better moves yourself keeps the answer back', () => {
  const { game, mine } = opening();
  const { card, page } = setup(game);
  const reasons = card.reasonsFor(mine);
  assert.equal(card.gradeSpeech(mine), ['Coach:', `Blunder. Played ${POOR}. Better was ${BEST}.`, ...reasons].join(' '));
  page.settings.coachFor = 'beginner';
  assert.match(card.gradeSpeech(mine), new RegExp(`^Coach: Big mistake\\. Played ${POOR_W}\\. Better was ${BEST_W}\\.`));
  page.settings.coachFor = 'strong';
  page.settings.findYourself = true;
  const kept = card.gradeSpeech(mine);
  assert.match(kept, /^Coach: Blunder\. There was a better play here\. Can you find it\?/);
  assert.ok(!kept.includes(BEST), `the coach's play is not named: ${kept}`);
  mine.revealed = true;
  assert.match(card.gradeSpeech(mine), new RegExp(`^Coach: Blunder\\. Played ${POOR}\\. Better was ${BEST}\\.`), 'Show answer');
  assert.deepEqual(card.answerTexts(mine), [BEST]);
  // The best play found again on a roll gone back to with Try again, without help.
  const found = opening(BEST);
  found.roll.retry = true;
  assert.equal(setup(found.game).card.gradeSpeech(found.mine), 'Coach: You found it! Best move.');
  found.roll.helped = true;
  assert.equal(setup(found.game).card.gradeSpeech(found.mine), 'Coach: Best move.');
});

test('a missed double: in the card, said with its grade, and Try doubling instead', () => {
  const { game } = opening(POOR, { cube: true });
  reply(game, [5, 2]);
  const roll = game.roll([6, 6]);
  const cube = { mayDouble: true, nd: 0.5, dt: 0.9, dp: 1, double: 'take', take: true };
  roll.couldDouble = true;
  roll.cubeGrade = gradeCube({ out: [0.8, 0.2, 0, 0.05, 0], cube, spread: 0 }, 'roll');
  const { card, page } = setup(game);
  assert.equal(roll.cubeGrade.grade, 'blunder');
  assert.equal(card.cubeFeedbackNode(), roll);
  assert.ok(card.cardEntries().includes(roll));
  const sentence = cubeVerdict(roll.cubeGrade, 'strong', { level: 'strong', who: 'You', whose: 'your' });
  assert.ok(card.cubeSpeech(roll).startsWith(`Coach: Blunder. ${sentence}`), card.cubeSpeech(roll));
  assert.equal(card.CUBE_DID.double, 'doubled');
  card.renderCoach();
  const html = page.els.get('#feedback').html;
  assert.ok(html.includes('<b>You</b> rolled double 6 without doubling'), html);
  assert.ok(html.includes(`data-act="trycube" data-id="${roll.id}">Try doubling instead</button>`), html);
});

test('renderCoach: the verdict, Try it instead, a first tap that keeps the preview, and the buttons', () => {
  const { game, mine } = opening();
  const { card, page } = setup(game);
  card.renderCoach();
  const fb = page.els.get('#feedback');
  assert.match(fb.html, /class="pill" style="--pill:#d2413a;--pill-ink:#ffffff">Blunder</);
  assert.ok(fb.html.includes(`Blunder. Played ${POOR}. Better was ${BEST}.`), fb.html);
  assert.ok(fb.html.includes(`data-act="try" data-id="${mine.id}">Try ${BEST} instead</button>`), fb.html);
  assert.equal(page.els.get('#coachNote').hidden, true);
  // The buttons, as a click on each finds them.
  const click = (act, pointerType = 'mouse') => fb.onclick({ pointerType, target: { closest: () => ({ dataset: { act, id: String(mine.id) } }) } });
  for (const act of ['back', 'trycube', 'retry', 'reveal']) click(act);
  assert.deepEqual(page.calls, [['backToMine', mine.id], ['tryCube', mine.id], ['retry', mine.id], ['reveal', mine.id]]);
  page.calls.length = 0;
  click('try');
  assert.deepEqual(page.calls, [['tryInstead', mine.id]], 'a mouse has previewed it by pointing: one click plays');
  page.calls.length = 0;
  // A tap: the first keeps the preview on and asks for a second, which plays.
  click('try', 'touch');
  assert.equal(page.armed, mine);
  assert.deepEqual(page.calls, [['peekAt', mine.id]]);
  assert.equal(page.said.at(-1), `Coach's choice: ${BEST}. Press Play to play it.`);
  assert.ok(fb.html.includes(`>Play ${BEST}</button>`), 'the button says Play');
  click('try', 'touch');
  assert.deepEqual(page.calls, [['peekAt', mine.id], ['tryInstead', mine.id]]);
});

test('renderCoach: Find better moves yourself, a grade still to come, and the coach off', () => {
  const { game, mine } = opening();
  const { card, page } = setup(game, { settings: { findYourself: true } });
  card.renderCoach();
  const fb = () => page.els.get('#feedback').html;
  assert.ok(fb().includes(`data-act="retry" data-id="${mine.id}">Try again</button>`), fb());
  assert.ok(fb().includes(`data-act="reveal" data-id="${mine.id}">Show answer</button>`));
  assert.ok(!fb().includes(BEST), 'the coach\'s play is not shown');
  const g = mine.grade;
  mine.grade = null;
  card.renderCoach();
  assert.ok(fb().includes('<span class="pill pending">grading…</span>'), fb());
  mine.grade = g;
  page.coachOff = true;
  page.coachNote = 'The coach is off: its data could not be loaded.';
  card.renderCoach();
  assert.equal(page.els.get('#coachStatus').textContent, 'off');
  assert.equal(page.els.get('#coachNote').hidden, false);
  assert.equal(page.els.get('#coachNote').textContent, page.coachNote);
  assert.equal(page.els.get('#winbar').hidden, true);
  assert.ok(!fb().includes('pill'), 'no grade with the coach off');
  // Before any play: the opening tip.
  const fresh = setup(new Game());
  fresh.card.renderCoach();
  assert.match(fresh.page.els.get('#feedback').html, /^<p class="tip">You play the light checkers/);
});

test('the badge: the grade of the player\'s latest decision on the card, drawn by renderCoach', () => {
  const { game, mine } = opening();
  const { card, page } = setup(game);
  const blunder = { text: 'Blunder · 3-1', color: '#d2413a', ink: '#ffffff', aria: 'Coach: Blunder. You played 3 and 1. Show the coach\'s comments.' };
  assert.deepEqual(card.badge(), blunder);
  // The AI's reply, after it on the card: the badge is still about the player's play.
  reply(game, [5, 2]);
  assert.deepEqual(card.badge(), blunder);
  card.renderCoach();
  const el = page.els.get('#coachBadge');
  assert.equal(el.hidden, false);
  assert.equal(el.textContent, 'Blunder · 3-1 ↓');
  assert.equal(el.style['--pill'], '#d2413a');
  assert.equal(el.style['--pill-ink'], '#ffffff', 'white on the red');
  assert.equal(el.attrs['aria-label'], blunder.aria);
  assert.ok(!el.classes.has('pending'));
  // Still to be graded.
  const g = mine.grade;
  mine.grade = null;
  card.renderCoach();
  assert.equal(el.textContent, 'grading… ↓');
  assert.ok(el.classes.has('pending'));
  assert.equal(el.style['--pill'], '');
  assert.equal(el.attrs['aria-label'], 'Coach: still grading. Show the coach\'s comments.');
  // Nothing to grade (the only legal play): no badge, not an older grade.
  mine.noGrade = true;
  card.renderCoach();
  assert.equal(el.hidden, true);
  mine.noGrade = false;
  mine.grade = g;
  // Grades not shown, or the coach off: no badge.
  page.settings.show.grades = false;
  assert.equal(card.badge(), null);
  page.settings.show.grades = true;
  page.coachOff = true;
  card.renderCoach();
  assert.equal(el.hidden, true);
  page.coachOff = false;
  // Study mode: the latest decision, whichever side made it (here the reply, not graded yet).
  page.settings.human = 0;
  assert.equal(card.badge().text, 'grading…');
  // Before any play: no badge.
  assert.equal(setup(new Game()).card.badge(), null);
});

test('the badge for a cube decision: a missed double', () => {
  const { game } = opening(POOR, { cube: true });
  reply(game, [5, 2]);
  const roll = game.roll([6, 6]);
  roll.couldDouble = true;
  roll.cubeGrade = gradeCube({ out: [0.8, 0.2, 0, 0.05, 0], cube: { mayDouble: true, nd: 0.5, dt: 0.9, dp: 1, double: 'take', take: true }, spread: 0 }, 'roll');
  const { card } = setup(game);
  assert.deepEqual(card.badge(), { text: 'Blunder · no double', color: '#d2413a', ink: '#ffffff', aria: 'Coach: Blunder. You rolled without doubling. Show the coach\'s comments.' });
});

test('the card\'s height only grows during a game; a resize starts it afresh, and only once it has been held', () => {
  // Node has no window: a stand-in addEventListener, for this test only. The card
  // listens from setupCoachCard() (setupControls calls it), not when it is made.
  const listened = [];
  globalThis.addEventListener = (type, fn) => { listened.push([type, fn]); };
  let card, page;
  try {
    ({ card, page } = setup(opening().game));
    assert.equal(listened.length, 0, 'making the card listens to nothing');
    card.setupCoachCard();
  } finally { delete globalThis.addEventListener; }
  assert.deepEqual(listened.map(([type]) => type), ['resize']);
  // setupCoachCard also gives the badge its click: to the card.
  let scrolled = null;
  page.els.set('.coach', { scrollIntoView: o => { scrolled = o; } });
  globalThis.matchMedia = () => ({ matches: false });
  try { page.els.get('#coachBadge').onclick(); } finally { delete globalThis.matchMedia; }
  assert.deepEqual(scrolled, { behavior: 'smooth', block: 'start' });
  page.els.clear();
  const resize = listened[0][1];
  resize();
  assert.equal(page.els.size, 0, 'nothing held yet: a resize draws nothing');
  const box = () => page.els.get('.coach');
  card.renderCoach();
  box().offsetHeight = 120;
  card.renderCoach();
  assert.equal(box().style.minHeight, '120px');
  box().offsetHeight = 80;
  card.renderCoach();
  assert.equal(box().style.minHeight, '120px', 'a shorter card keeps its height');
  page.els.get('#coachStatus').textContent = 'stale';
  resize();
  assert.equal(page.els.get('#coachStatus').textContent, '', 'the card drawn again');
  assert.equal(box().style.minHeight, '80px', 'held afresh at its height now');
  card.resetCoachHeight();
  assert.equal(box().style.minHeight, '');
  page.els.get('#coachStatus').textContent = 'stale';
  resize();
  assert.equal(page.els.get('#coachStatus').textContent, 'stale', 'reset (a new game): a resize draws nothing');
});
