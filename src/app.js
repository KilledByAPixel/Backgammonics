// Page controller: wires the game record, the turn in progress, the opponent
// engine, the coach and the board view together.
import { APP_NAME } from './name.js';
import { Position, legalPlays, applySteps, formatPlay, parsePlay } from './board.js';
import { Game } from './game.js';
import { Turn } from './turn.js';
import { loadScore, saveScore, resetScore, safeStorage, migrateSettings, SETTINGS_VERSION } from './session.js';
import { aiDoubles, aiTakes, doubledBefore, tookBefore, offerText, isTried, keepLine, scoreGame } from './cube-flow.js';
import { Engine, EnginePool } from './engine-client.js';
import { LEVELS, levelSearch, pickLevelPlay, nextLevel } from './levels.js';
import { GRADES, gradesNode, gradeOf, luckLabel, hintList, stakeLine, keyMoments, totals } from './coach.js';
import { CoachQueue, jobOf } from './coach-queue.js';
import { shots, makeable } from './concepts.js';
import { playFacts, holds } from './explain.js';
import { COACH_FOR, resolveLevel, gradeLabel, levelGrade, lossText, verdict, describe, cubeVerdict, describeCube, luckText, hideAnswer, positionNotes } from './wording.js';
import { rng, rollDice, openingRoll } from './dice.js';
import { BoardView, slotOf, pointOf } from './view.js';
import { initAnnouncer, announce as say, hush, setSpeech, repeatLast, speechAvailable } from './announce.js';
import { pickupPhrase, linkPoints, pointReadout, playPhrase, cubePhrase, cubeLabel, resultPhrase, positionPhrase, rollPhrase, stepWords, boardLabel, forEar } from './access.js';
import { renderGraph } from './graph.js';
import { checkerSound, playSound, setSoundEnabled, SOUNDS, ZZFXSound } from './sound.js';
import { makeTimers } from './page/timers.js';

const $ = s => document.querySelector(s);
// Everything announced is said for the ear: plays and rolls in words, not notation (access.js forEar).
const announce = (text, opts) => say(forEar(text), opts);
const STORE = 'backgammon.v1';
// Everything the page keeps goes through this: the browser's storage, or a
// stand-in in memory when the browser refuses it (session.js safeStorage).
// The bare `localStorage` is named nowhere else: reading it can throw.
// storage.durable: what is written will still be there after a reload (see kept()).
const storage = safeStorage(() => localStorage);

document.title = `${APP_NAME} · Learn backgammon`;

const TOGGLES = [
  ['pips', 'Pip counts', 'How far each side still has to travel, beside the tray.', 'P'],
  ['shots', 'Shots', 'A badge on every checker that stands alone and can be hit, with how many of the 36 rolls hit it.', 'X'],
  ['make', 'Points to make', 'While you choose your play: the points this roll lets you make.', 'M'],
  ['targets', 'Destinations', 'Rings where the checker you picked up can land.', 'V'],
  ['last', 'Last play', 'Arrows along the play just made.', 'L'],
  ['hints', 'Best play', 'Always show the coach\'s best play for your roll. Press H for a one-off hint instead.', 'B'],
  ['grades', 'Grades', 'After every play the coach says how good it was and what it would have played.', 'G'],
  ['numbers', 'Point numbers', 'The points numbered from the side to move, as plays are written.', 'N'],
];

// Coach depth: plies read for every position of the game (engine options).
const COACH_DEPTHS = {
  quick: { plies: 0 },
  normal: { plies: 2 },
  deep: { plies: 2, wide: true },
};
const MARK = { shot: '#d2413a', make: '#2f9e61' };

const DEFAULTS = {
  v: SETTINGS_VERSION,       // saved with the settings: a save without it is an old one (session.js migrateSettings)
  human: 1,                  // 1 or 2 against the AI; 0 = study mode (you play both sides)
  level: 2,
  cube: true,                // the doubling cube, for the next new game (a game keeps the setting it started with)
  autoRoll: false,           // "Roll for me": your dice roll by themselves when you can't double (off: you click the dice)
  ladder: true,              // after each game against the AI, move its level up for a win, down for a loss
  coachDepth: 'normal',
  coachFor: 'auto',
  gradeAI: false,
  findYourself: false,       // after a flagged play, the coach keeps its play to itself until asked
  speak: false,
  sound: true,
  show: { pips: true, shots: false, make: false, targets: true, last: true, hints: false, grades: true, numbers: true },
};

// How long things take, in ms; all 0 with ?fast in the address (for tests).
// done: between the player's last checker and the play being made by itself; only: the same for a roll with one legal play.
const PACE = { roll: 400, pass: 1200, aiRoll: 450, aiStep: 420, done: 350, only: 900 };
// The dice in the air: how long, and how often the faces change (skipped with ?fast and with reduced motion).
const ROLL = { ms: 500, tick: 60 };
let fast = new URLSearchParams(location.search).has('fast');

let settings = structuredClone(DEFAULTS);
let game = null;
let turn = null, turnNode = null;   // the play being made on the board, and the roll node it belongs to
let resumePaths = null;      // a saved, unfinished turn to put back on the board
let live = true;             // the game is being played on (not stepped through): rolls and the AI go ahead off the end of a line too
let diceRand, aiRand = Math.random; // seeded by newGame({ seed }) for repeatable tests
let score = { you: 0, ai: 0 };   // a game is added once: game.root.scored (cube-flow.js scoreGame)
let flashMsg = null, flashTimer = 0;
let aiNode = null, aiToken = 0;     // the node the AI is acting on, from its roll to its last checker
let aiTimer = null;          // the pause the AI is in
let anim = null;             // { node, steps, animate }: the AI's play as far as it has been shown
let flowTimer = null;        // the roll, the pass or the finished play that happens by itself
let rolling = null;          // the dice in the air: { side, faces, tick, end } (rollEffect); the roll is not on the record yet
let picked = [0, 0];         // study mode: the dice chosen by hand so far
let coachOff = false;        // the engine's data didn't load: it plays by pip count, and the coach says nothing
let coachNote = '';          // why the coach is off
let overShown = null;        // the finished position whose result was announced
let hintOn = false;          // the one-off hint is showing
let threat = null;           // the node Their idea was asked at
let peek = null;             // { node, steps, text }: the coach's play previewed from a Try button (hover or focus)
let armed = null;            // the graded play whose Try was tapped once: its preview stays, the button says Play
let swallowClick = false;    // a board click that only ended an armed preview
let lastPointer = '';        // the last pointer used (mouse, touch, pen), or '' after a key
let ending = false;          // ending a preview: the redraw's focus restore mustn't start it again
let locatePt = null;         // a point the player is hovering in the coach's text (a slot): ringed on the board
let prompted = null;         // the node whose "what to do now" was said
let notSaved = false;        // the game and the score are not reaching the browser's storage (kept())

// ------------------------------------------------------------------ page
// The page as its modules (src/page/*.js) see it: one object, shared by all.
// - Live state, as getters over the variables above (and the engines and the
//   view below), so this file still reads and writes the variables themselves:
//   game, settings, turn and turnNode (the play on the board and its roll
//   node), live, fast, aiNode, rolling, coachOff, storage; opponent, coach, view.
// - Callbacks a module calls back into the page with: render, afterChange,
//   announce, flash.
// - One entry per module moved out of this file, made by its make<Name>():
//   page.timers (src/page/timers.js). Later steps of the split add theirs
//   (page.persist, …), and a getter gains a setter only when a module that
//   writes the variable moves out.
// A module reaches another module's functions only through here (page.timers.later), never by importing it.
const page = {
  get game() { return game; },
  get settings() { return settings; },
  get turn() { return turn; },
  get turnNode() { return turnNode; },
  get live() { return live; },
  get fast() { return fast; },
  get aiNode() { return aiNode; },
  get rolling() { return rolling; },
  get coachOff() { return coachOff; },
  get storage() { return storage; },
  get opponent() { return opponent; },
  get coach() { return coach; },
  get view() { return view; },
  render, afterChange, announce, flash,
  // Everything the page does by itself after a pause (src/page/timers.js):
  // settle() waits for it, as for the AI's turn; settle({ coach: true }) for the coach as well.
  timers: makeTimers({
    isFast: () => fast,
    isBusy: () => !!aiNode,
    isCoachBusy: () => coach.busy,
    onCheck: () => announceLuck(),
    onCoachIdle: () => flushCoachRender(),
  }),
};
const { later, drop, runTimers, idleCheck, settle } = page.timers;

const COACHES = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 4) - 2));
const opponent = new Engine('opponent');
const coach = new CoachQueue(new EnginePool('coach', COACHES).engines, {
  game: () => game,
  // With the cube in the game every read takes it into account.
  options: () => ({ ...(COACH_DEPTHS[settings.coachDepth] || COACH_DEPTHS.normal), cubeful: game.cubeOn }),
  onRead, onGrade: announceGrade, onFallback: coachFailed, onSettle: idleCheck,
});
// A worker that broke is replaced by its engine's next search (engine-client.js).
// The opponent: the search in hand came back empty (aiStalled), and "AI move"
// asks again, on a new worker. A coach engine: the coach goes off for good,
// rather than reading on with a worker that has broken once; that also ends
// everything it had in hand, so settle({ coach: true }) resolves.
Engine.onError = (name, msg) => {
  if (name.startsWith('coach')) coachFailed(`The coach is off: it stopped working (${msg}). Reload the page to get it back.`);
  else flash(`The ${name} engine stopped working (${msg}). Press "AI move" to try again, or reload the page.`, 'bad');
};
// Every worker reports the same failed download: say it once.
Engine.onWarning = () => coachFailed();
const view = new BoardView($('#board'), { onPoint, onCursor, onDice });

// ------------------------------------------------------------------ helpers

// The two sides by the colour of their checkers (view.js LOOK: side 1 light, side 2 dark).
const SIDE_NAME = { 1: 'Light', 2: 'Dark' };
const aiSide = () => settings.human ? 3 - settings.human : 0;
const humanActs = side => !settings.human || side === settings.human;
const level = () => LEVELS[settings.level];
const aiLabel = () => `AI (${level().name})`;
const who = c => !settings.human ? SIDE_NAME[c] : c === settings.human ? 'You' : 'AI';
// A side inside a sentence ("for you", "the AI wants").
const whoIn = c => !settings.human ? SIDE_NAME[c] : c === settings.human ? 'you' : 'the AI';
const capital = s => s[0].toUpperCase() + s.slice(1);
// The two sides as speech names them, from the one place that knows: "You", "The AI", "Light".
const name = c => capital(whoIn(c));
// A side's possessive, for the cursor's readouts: "your", "their", "Light's".
const owns = c => !settings.human ? `${SIDE_NAME[c]}'s` : c === settings.human ? 'your' : 'their';
const plural = (n, w) => `${n} ${n === 1 ? w : w + 's'}`;
const diceText = d => `${d[0]}-${d[1]}`;

// Whose decision a position is: the side to move, or after a double the other side, which answers it.
const actor = node => node.phase === 'answer' ? 3 - node.pos.turn : node.pos.turn;

// The AI acts here by itself: its roll (or its double), its play, or its
// answer to a double, at the end of a line or while the game is being played on.
function isAITurn(node = game.current) {
  const ai = aiSide();
  return !!ai && (node.phase === 'roll' || node.phase === 'play' || node.phase === 'answer') && actor(node) === ai && (live || !node.children.length);
}

function flash(text, kind = '', quiet = false) {
  flashMsg = { text, kind };
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => { flashMsg = null; renderStatus(); }, 5000);
  if (game) renderStatus();
  if (!quiet) announce(text);
}

// What a node did, for the move label and the variation chips.
function nodeText(n, short = false) {
  const name = short ? '' : `${who(n.side)} `;
  if (n.kind === 'roll') return short ? diceText(n.dice) : `${name}rolled ${diceText(n.dice)}`;
  if (n.kind === 'play') return `${name}${short ? '' : diceText(n.dice) + ': '}${formatPlay(n.steps)}`;
  return name + { double: 'doubled', take: 'took', pass: 'passed', resign: 'resigned' }[n.kind];
}

// ------------------------------------------------------------------ game flow

// g: a game made elsewhere (a position set up by a test), else a new one.
function newGame(g = new Game({ cube: settings.cube })) {
  resetCoachHeight();
  cancelAI();
  coach.stop();
  clearCoachViews();
  game = g;
  turn = null; turnNode = null; resumePaths = null; overShown = null; live = true; prompted = null;
  flashMsg = null;
  afterChange();
}

function afterChange() {
  locatePt = null;
  if (aiNode && game.current !== aiNode) cancelAI();
  syncTurn();
  save();
  coach.schedule();
  render();
  proceed();
  idleCheck();
}

// Keeps the turn in progress in step with the game: one for every roll the
// player (not the AI) is to play.
function syncTurn() {
  const node = game.current, paths = resumePaths;
  if (turn && turnNode === node) return;
  turn = null; turnNode = null; resumePaths = null;
  if (node.phase !== 'play' || aiNode || !humanActs(node.pos.turn)) return;
  turn = new Turn(node.pos, node.dice);
  turnNode = node;
  if (paths) try { turn.resume(paths); } catch { turn = new Turn(node.pos, node.dice); }
}

// What happens next by itself: the AI's turn, the player's roll when there is
// nothing to decide before it, the pass when a roll can't be played, or the
// play when the turn on the board is complete (a roll with one legal play, or
// a finished turn found on the board after a reload).
function proceed() {
  drop(flowTimer); flowTimer = null;
  const node = game.current;
  if (aiNode || game.isOver(node)) return;
  if (isAITurn(node)) { aiMove(); return; }
  if (!live && node.children.length) return;   // looking at an earlier position
  // Study mode never rolls by itself: the dice may be set by hand.
  if (canRoll(node) && settings.human && settings.autoRoll && !game.canDouble(node)) {
    flowTimer = later(() => { flowTimer = null; if (game.current === node) roll(undefined, undefined, true); }, PACE.roll);
  } else if (turn && turnNode === node && turn.forced && !turn.steps.length) {
    flowTimer = later(() => { flowTimer = null; if (game.current === node && turnNode === node) commitPlay([]); }, PACE.pass);
  } else if (turn && turnNode === node && turn.complete) endTurnSoon(node);
  sayPrompt(node);
}

// The turn on the board is complete: after a pause, so the last checker is
// seen landing (longer for a play nobody chose), it is made by itself. There
// is no Done: Undo move during the pause calls it off, Take back afterwards
// returns to the roll. On the tracked timer: settle() waits for it.
function endTurnSoon(node) {
  drop(flowTimer);
  flowTimer = later(() => { flowTimer = null; if (game.current === node && turnNode === node) done(true); }, turn.forced ? PACE.only : PACE.done);
}
// The turn is no longer complete (a checker put back): the play is not made.
function holdTurn() { drop(flowTimer); flowTimer = null; }

// What to do now, said once when it is the player's turn: a roll to make.
function sayPrompt(node) {
  if (prompted === node || flowTimer || aiNode || game.isOver(node) || !humanActs(node.pos.turn)) return;
  let text = '';
  if (canRoll(node)) text = `${name(node.pos.turn)}${node.phase === 'opening' ? ': roll the opening dice' : ' to roll'}. Press Space to roll${canDouble(node) ? ', or D to double' : ''}.`;
  if (!text) return;
  prompted = node;
  announce(text);
}

function canRoll(node = game.current) {
  if (aiNode || rolling) return false;   // dice in the air: the roll is already made
  return node.phase === 'opening' || (node.phase === 'roll' && humanActs(node.pos.turn));
}
const canDouble = (node = game.current) => !aiNode && !rolling && game.canDouble(node) && humanActs(node.pos.turn);
// A double is waiting for the player's answer (in study mode, either side's):
// the take-or-pass dialog is up. Not while stepping through an earlier position.
const mustAnswer = (node = game.current) => !aiNode && node.phase === 'answer' && humanActs(actor(node)) && (live || !node.children.length);
const canDone = () => !aiNode && !!turn && turnNode === game.current && turn.complete;

// Dice already rolled here are rolled again: taking back never gives new dice.
function replayDice(node) {
  const c = node.lastChild && node.lastChild.kind === 'roll' ? node.lastChild : node.children.find(n => n.kind === 'roll');
  return c ? c.dice : null;
}
const freshDice = node => replayDice(node) || (node.phase === 'opening' ? openingRoll(diceRand) : rollDice(diceRand));

function sayRoll(node) {
  announce(rollPhrase(name(node.side), node.dice, node.parent.phase === 'opening'));
}

// ------------------------------------------------------------------ the dice in the air

const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
// Two faces to show in passing, each unlike the one before it. Never the dice's own generator: a seeded game stays as it is.
const passingFaces = (prev = [0, 0]) => prev.map(p => { let v; do v = 1 + ((Math.random() * 6) | 0); while (v === p); return v; });

// A roll shown being thrown: for ROLL.ms two dice on `side`'s half change
// face every ROLL.tick, then `settled` runs. Display only: the caller has
// decided the real dice before, and puts them on the record in `settled`.
// Until then nothing knows the roll: no announcement, no turn, no highlights.
// On tracked timers (later), so settle() waits for it and step() ends it.
// Returns false, having started nothing, with ?fast or reduced motion: the
// caller then settles at once. cancelRoll() (in cancelAI: a take-back, a new
// game, a step through the game, a load) ends it without `settled`.
function rollEffect(side, settled) {
  if (fast || reducedMotion()) return false;
  const r = rolling = { side, faces: passingFaces(), tick: null, end: null };
  const tick = () => {
    if (rolling !== r) return;
    r.faces = passingFaces(r.faces);
    renderBoard();
    r.tick = later(tick, ROLL.tick);
  };
  r.end = later(() => {
    if (rolling !== r) return;
    drop(r.tick);
    rolling = null;
    settled();
  }, ROLL.ms);
  r.tick = later(tick, ROLL.tick);
  render();
  return true;
}
function cancelRoll() {
  if (!rolling) return;
  drop(rolling.tick); drop(rolling.end);
  rolling = null;
}

// The half the dice to roll are on: the roller's; at the opening the player's.
const rollSide = node => node.phase === 'opening' ? settings.human || 1 : node.pos.turn;
const diceOk = (node, d) => d.every(v => Number.isInteger(v) && v >= 1 && v <= 6) && !(node.phase === 'opening' && d[0] === d[1]);

// The player's roll: the dice clicked, the Roll button, Space, or "Roll for
// me". With two numbers the dice are set (study mode, tests).
// auto: the page rolled for the player ("Roll for me"), who has done nothing:
// what is being said or shown (a discarded save, say) stays.
// The dice are decided here, shown in the air (rollEffect), and then made:
// true means the roll is on its way, and a second call returns false.
function roll(d1, d2, auto = false) {
  const node = game.current;
  if (!canRoll(node)) return false;
  const set = d1 != null && d2 != null;
  const dice = set ? [d1, d2] : freshDice(node);
  if (!diceOk(node, dice)) {
    flash(node.phase === 'opening' && d1 === d2 ? 'The opening roll can\'t be a double: each side rolls one die and the higher one starts.' : 'Each die is a number from 1 to 6.', 'bad');
    return false;
  }
  if (!auto) { hush(); flashMsg = null; }   // the player has moved on: the line says what the roll means
  picked = [0, 0];
  playSound('dice');
  if (!rollEffect(rollSide(node), () => rolled(node, dice))) return rolled(node, dice);
  return true;
}

// The dice on the board were clicked, or Enter or Space pressed on them.
function onDice() {
  if (swallowClick) { swallowClick = false; return; }   // the tap only ended a kept preview
  if (roll()) focusBoard();
}

// The dice have settled: the roll goes on the record and the turn begins.
function rolled(node, dice) {
  if (game.current !== node) return false;
  const next = game.roll(dice);
  if (!next) { render(); return false; }
  live = true;
  clearCoachViews();
  sayRoll(next);
  if (next.cubeGrade) next.announced = false;   // the same roll again: a missed double is said again
  afterChange();
  announceGrade(next);
  return true;
}

// Ends a turn with the play made: the player's finished turn, the AI's last checker, or a pass.
// mine: the player chose it. Playing on from a tried line keeps that line: no
// more "Back to my move" (on the node reached: a play tried before is the same node).
// only: the roll had one legal play, made for the player: said as that.
function commitPlay(steps, mine = false, only = false) {
  const node = game.current;
  const next = game.play(steps);
  if (!next) return false;
  if (mine) keepLine(next);
  live = true;
  clearCoachViews();
  // The same play again after Try again: its grade is said again.
  if (next.grade) next.announced = false;
  announce(only ? `Only one play: ${stepWords(steps)}.` : playPhrase(name(node.pos.turn), steps, node.dice));
  afterChange();
  announceGrade(next);
  if (game.isOver()) gameOver();
  return true;
}

// The complete turn on the board is made. The page calls it by itself
// (auto: what is being said goes on), and it is a hook for tests.
function done(auto = false) {
  if (!canDone()) return false;
  if (!auto) hush();
  flashMsg = null;
  return commitPlay(turn.steps, true, turn.forced);
}

// A click on the board: picks a checker up, puts it down, or moves it.
function onPoint(slot) {
  if (swallowClick) { swallowClick = false; return; }
  if (armed) { disarm(); return; } // (keyboard) the board only ends the preview
  if (aiNode || rolling) return;   // the AI's turn, from its roll to its last checker, or dice in the air: clicks do nothing
  const node = game.current;
  if (!turn || turnNode !== node) {
    if (canRoll(node)) flash('Roll first: click the dice.');
    else if (node.phase === 'play') flash('It\'s the AI\'s turn in this position. Press "AI move" to let it play, or step forward.');
    return;
  }
  const side = node.pos.turn, before = turn.steps.length;
  const r = turn.click(pointOf(side, slot));
  if (r === 'moved') {
    hush();
    checkerSound(turn.steps.slice(before).some(s => s.hit));
    save();
    // The last checker ends the turn: the play is said whole when it is made, a moment later.
    if (turn.complete) endTurnSoon(node); else announce(`Moved ${stepWords(turn.steps.slice(before))}.`);
  } else if (r === 'selected') {
    announce(pickupPhrase(turn.targets()));
  } else if (r === 'cleared') announce('Put down.');
  else if (r === 'none' && !turn.complete && typeof slot === 'number' && node.pos.pts[side][pointOf(side, slot)]) {
    playSound('illegal');
    announce('That checker cannot move.');
  } else if (r === 'none' && !turn.complete) announce('Nothing to move here.');
  render();
}

// The keyboard cursor moved: say what's there.
function onCursor(slot) {
  const { pos } = shown();
  const mine = !aiNode && turn && turnNode === game.current ? turn : null;
  announce(pointReadout(pos, settings.human || pos.turn, slot, mine, { whose: owns }), { cursor: true });
}

// Keyboard users keep their place: the board takes focus back when a button they pressed is done with.
const focusBoard = () => { if (lastPointer === '') view.focusBoard(); };

function undoStep() {
  if (aiNode || !turn || turnNode !== game.current || turn.forced || !turn.steps.length) return false;
  turn.undo();
  holdTurn();
  playSound('undo');
  save(); render();
  announce('Checker put back.');
  return true;
}

// Where Take back goes: the player's last decision; in study mode either side's.
function takeBackTarget() {
  const cur = game.current;
  if (settings.human) return game.decisionBefore(cur, settings.human);
  const a = game.decisionBefore(cur, 1), b = game.decisionBefore(cur, 2);
  return !a ? b : !b ? a : a.depth > b.depth ? a : b;
}

function takeBack() {
  // In the middle of your own turn: first the checkers moved so far go back (same dice).
  if (!aiNode && turn && turnNode === game.current && !turn.forced && turn.steps.length) {
    while (turn.steps.length) turn.undo();
    holdTurn();
    playSound('undo');
    save(); render();
    announce('All checkers put back.');
    return true;
  }
  const target = takeBackTarget();
  if (!target) return false;
  cancelAI();
  clearCoachViews();
  playSound('undo');
  game.goTo(target);
  overShown = null; live = true; prompted = null;   // the prompt for what to do now is said again
  announce(`Taken back. ${positionPhrase(target, name)}`);
  afterChange();
  return true;
}

function resign() {
  if (game.isOver()) return false;
  if (!settings.human) { flash('In study mode there is no opponent to resign to.'); return false; }
  cancelAI();
  const next = game.resign(settings.human);
  if (!next) { afterChange(); return false; }
  keepLine(next);   // a resignation is always real, whatever line it is made on
  live = true;
  afterChange();
  gameOver();
  return true;
}

// The cube's three moves. Each acts once: a second press finds the game moved on.
// The player's double: the other side answers (the AI by itself, see aiMove).
function double() {
  if (!canDouble()) return false;
  hush();
  flashMsg = null;
  return offer(true);
}
// The side to move doubles: the player's Double (mine), or the AI's.
function offer(mine = false) {
  const node = game.current, next = game.double();
  if (!next) return false;
  if (mine) keepLine(next);
  live = true;
  clearCoachViews();
  playSound('dice');
  const v = node.pos.cube.value;
  if (next.cubeGrade) next.announced = false;
  announce(`${cubePhrase(name(node.pos.turn), 'double', v * 2)}${humanActs(3 - node.pos.turn) ? ' Press T to take or P to pass.' : ''}`);
  afterChange();
  announceGrade(next);
  return true;
}
// The player's answer to a double.
function answer(take) {
  if (!mustAnswer()) return false;
  hush();
  flashMsg = null;
  return answered(take, true);
}
// A double is taken or passed: by the player (mine), or by the AI.
function answered(take, mine = false) {
  const next = take ? game.take() : game.pass();
  if (!next) return false;
  if (mine) keepLine(next);
  live = true;
  clearCoachViews();
  if (next.cubeGrade) next.announced = false;
  announce(cubePhrase(name(next.side), take ? 'take' : 'pass', next.pos.cube.value));
  afterChange();
  // The coach on the double (kept back while the answer was the player's to find), then on the answer.
  announceGrade(next.parent);
  announceGrade(next);
  if (game.isOver()) gameOver();
  return true;
}

// The take-or-pass dialog: up for as long as a double waits for the player's
// answer, whatever else is drawn (a reload opens it again from the saved game).
let dlgFrom = null;       // what had focus when the take-or-pass dialog came up
function syncDoubleDlg() {
  const dlg = $('#doubleDlg'), node = game.current;
  if (!mustAnswer(node)) {
    if (dlg.open) {
      dlg.close();
      // Back where the player was: the control that had focus, or the board.
      if (dlgFrom && dlgFrom.isConnected && !dlgFrom.disabled) dlgFrom.focus(); else focusBoard();
    }
    return;
  }
  const c = node.pos.turn;
  $('#doubleText').textContent = offerText(!settings.human ? SIDE_NAME[c] : 'The AI', node.pos.cube.value);
  if (dlg.open) return;
  dlgFrom = document.activeElement;
  dlg.showModal();
  dlg.focus();   // not on Take: a Space meant for the dice must not answer
}

// ------------------------------------------------------------------ AI opponent

function cancelAI() {
  cancelRoll();              // dice in the air, the player's or the AI's, never settle on another position
  aiToken++;
  drop(aiTimer); aiTimer = null;
  anim = null;
  if (aiNode) { opponent.cancel(); aiNode = null; }
}

// A pause in the AI's turn. Cancelling drops it, and the turn never resumes.
const aiWait = ms => new Promise(go => { aiTimer = later(() => { aiTimer = null; go(); }, ms); });

// The engine failed (Engine.onError has said so). Not afterChange: it would only try again.
function aiStalled() { aiNode = null; syncTurn(); render(); idleCheck(); }

// The AI's whole turn: its answer to a double; or its double, or its roll,
// its read of the position, and its checkers
// moved one at a time. Every pause and the search can be overtaken by a
// take-back, a new game, a step through the game or a load: each one changes
// aiToken, and whatever comes back for an older token is dropped.
// force: play even when it isn't the AI's turn (the "AI move" button).
async function aiMove(force = false) {
  let node = game.current;
  if (aiNode || rolling || (node.phase !== 'roll' && node.phase !== 'play' && node.phase !== 'answer')) return;
  // Forced, it plays the side to move; a double is only ever answered by the AI's own side.
  if (!isAITurn(node) && (!force || node.phase === 'answer')) return;
  const token = ++aiToken, lv = level(), side = actor(node);
  // The cube is the AI's to turn on its own turn only: not when it plays for the player, or in study mode.
  const own = side === aiSide();
  // Its cube decisions: the position before the roll, read at its level's plies.
  const cubeRead = () => opponent.search(jobOf(node), { ...levelSearch(lv), cubeful: true, reportMs: 0 });
  aiNode = node;
  turn = null; turnNode = null;
  render();
  if (node.phase === 'answer') {
    await aiWait(PACE.aiRoll);
    if (token !== aiToken) return;
    // The double is read as its doubler saw it, before doubling (cube-flow.js aiTakes).
    let takes = tookBefore(node);
    if (takes === null) {
      const read = await cubeRead();
      if (token !== aiToken) return;
      if (!read) { aiStalled(); return; }
      if (read.fallback) coachFailed();
      takes = aiTakes(read, lv, aiRand);
    }
    aiNode = null;
    answered(takes);
    return;
  }
  if (node.phase === 'roll') {
    await aiWait(PACE.aiRoll);
    if (token !== aiToken) return;
    if (own && game.canDouble(node)) {
      // Here before (a take-back, and the same play again): it does what it did. A level that never doubles isn't asked.
      let doubles = doubledBefore(node);
      if (doubles === null && lv.doubles) {
        const read = await cubeRead();
        if (token !== aiToken) return;
        if (!read) { aiStalled(); return; }
        if (read.fallback) coachFailed();
        doubles = aiDoubles(read, lv, aiRand);
      }
      if (doubles) { aiNode = null; offer(); return; }
    }
    // Its dice are decided, shown in the air, and only then made: nothing of its turn starts before they settle.
    const dice = freshDice(node);
    playSound('dice');
    await new Promise(go => { if (!rollEffect(side, go)) go(); });
    if (token !== aiToken) return;
    node = aiNode = game.roll(dice);
    live = true;
    // The AI's play, said when it is made, gives its dice: only an opening roll (who starts) is said by itself.
    if (node.parent.phase === 'opening') sayRoll(node);
    save(); coach.schedule(); render();
  }
  const results = await opponent.search(jobOf(node), { ...levelSearch(lv), cubeful: game.cubeOn, reportMs: 0 });
  if (token !== aiToken) return;
  if (!results) { aiStalled(); return; }
  if (results.fallback) coachFailed();
  let steps = pickLevelPlay(results, lv, node.pos, node.dice, aiRand);
  const legal = legalPlays(node.pos, node.dice);
  const after = applySteps(node.pos, steps);
  if (!legal.some(p => p.pos.pts[1].join() === after.pts[1].join() && p.pos.pts[2].join() === after.pts[2].join())) steps = legal[0].steps;
  // Checker by checker, on a timer and not on the end of a transition: a hidden pane never finishes one.
  for (let k = 1; k <= steps.length; k++) {
    anim = { node, steps: steps.slice(0, k), animate: { steps: [steps[k - 1]], side } };
    checkerSound(steps[k - 1].hit, side !== settings.human);
    renderBoard(); renderPlayers();
    await aiWait(PACE.aiStep);
    if (token !== aiToken) return;
  }
  if (!steps.length) {
    flash(`${who(side)} rolled ${diceText(node.dice)}: no legal move.`, '', true);
    await aiWait(PACE.pass);
    if (token !== aiToken) return;
  }
  anim = null; aiNode = null;
  commitPlay(steps);
}

// ------------------------------------------------------------------ coach

// The reading in the background, the grades and the luck are in coach-queue.js.
// Every play is graded (the totals after a game are for both sides); isGraded
// says whose grades are shown and said.
const isGraded = node => gradesNode(node, settings.human, settings.gradeAI);
const coachLevel = () => resolveLevel(settings.coachFor, settings.level);

// The engine's data could not be had (the AI plays by pip count), or a coach
// engine broke: the coach says nothing from here on.
function coachFailed(why = 'The coach is off: its data could not be loaded.') {
  if (coachOff) return;
  coachOff = true;
  coachNote = why;
  announce(why);
  coach.turnOff();
  clearCoachViews();
  if (game) render();
  idleCheck();
}

// What the coach shows on request (a hint, their idea, a previewed play) goes with the position it was for.
function clearCoachViews() { hintOn = false; threat = null; peek = null; armed = null; }

// A read arrived: redraw, but not once for every engine's tick.
let coachRender = 0;
function onRead() {
  announceLuck();
  if (fast) { render(); return; }
  // setTimeout rather than requestAnimationFrame: rAF stalls in hidden tabs and panes.
  if (!coachRender) coachRender = setTimeout(() => { coachRender = 0; render(); }, 30);
}
function flushCoachRender() {
  if (!coachRender) return;
  clearTimeout(coachRender);
  coachRender = 0;
  render();
}

// The last two plays at or before a node: the ones the coach's card is about.
function recentPlays(node = game.current) {
  const out = [];
  for (let n = node; n.parent && out.length < 2; n = n.parent) if (n.kind === 'play') out.unshift(n);
  return out;
}
// The latest of them with a grade on show.
const feedbackNode = () => recentPlays().reverse().find(n => n.grade && isGraded(n)) || null;

// A cube decision's grade the page shows.
const cubeShown = node => !!node.cubeGrade && isGraded(node) && settings.show.grades && !coachOff;
// The coach's card: those two plays, and the cube's part in their two turns:
// every double, take and pass, and a roll that missed a double (or that was
// tried in place of a double).
function cardEntries(node = game.current) {
  const out = [];
  let plays = 0;
  for (let n = node; n.parent; n = n.parent) {
    if (n.kind === 'play') { if (plays === 2) break; plays++; out.unshift(n); }
    else if (n.kind === 'double' || n.kind === 'take' || n.kind === 'pass' || (n.kind === 'roll' && (cubeShown(n) || n.backTo))) out.unshift(n);
  }
  return out;
}
// The latest cube decision in the card with a grade on show.
const cubeFeedbackNode = () => cardEntries().reverse().find(n => n.kind !== 'play' && cubeShown(n)) || null;
// The AI's double while the player has still to answer it: the coach says nothing that would give the answer away.
const heldBack = node => node.kind === 'double' && node === game.current && mustAnswer(node);

// The words for a side's own decision (wording.js).
function sideCtx(side) {
  const level = coachLevel();
  if (!settings.human) return { level, who: SIDE_NAME[side], whose: `${SIDE_NAME[side]}'s` };
  return side === settings.human ? { level, who: 'You', whose: 'your' } : { level, who: 'The AI', whose: 'its' };
}

// Why the better play was better: only what holds for the grade as it is shown
// (explain.js: a beginner told "Good move" is given no fault), in at most two
// sentences. The facts are kept with the grade; what holds is worked out each
// time, since it changes with the coach's level. race false: without where the race stands, which is no reason by
// itself (for a place with room for one sentence).
function reasonsFor(node, { race = true } = {}) {
  const g = node.grade, roll = node.parent, an = roll.analysis;
  if (!g || g.grade === 'best' || !an || !an.plays) return [];
  if (!g.facts) {
    const played = an.plays.find(p => p.key === node.pos.key()), best = an.plays[0];
    g.facts = playFacts({ before: roll.pos, played: { steps: node.steps, pos: node.pos }, best: { steps: g.best.steps }, mover: node.side, reads: { played, best } });
  }
  const kept = holds(g.facts, levelGrade(g, coachLevel()));
  return describe(race ? kept : kept.filter(f => f.kind !== 'race'), sideCtx(node.side));
}

// Find better moves yourself: the player's flagged play against the AI, with
// the coach's play kept back until they ask (Show answer).
const findIt = (node, shown) => settings.findYourself && !!settings.human && node.side === settings.human && !node.revealed && shown.flagged;
// The coach's play, and any play just as good, as they are written: what the coach mustn't name.
function answerTexts(node) {
  const g = node.grade, an = node.parent.analysis;
  const equal = an && an.plays ? an.plays.filter(p => p.equity >= g.best.equity - 1e-9) : [];
  return [...new Set([g.best, ...equal].flatMap(p => [p.text, formatPlay(p.steps)]))].filter(Boolean);
}
// A Good or Best play made from a roll the player went back to with Try again,
// without being shown the answer (Show answer, Try instead and a hint all mark
// the roll as helped).
const found = (node, shown) => !!(node.parent.retry && !node.parent.helped) && (shown.key === 'best' || shown.key === 'good');

// What the coach says about a graded play, as plain text ("Coach: Mistake: … ").
function gradeSpeech(node) {
  const level = coachLevel(), g = node.grade, shown = levelGrade(g, level), lines = reasonsFor(node);
  if (findIt(node, shown)) return ['Coach:', `${shown.label}.`, 'There was a better play here. Can you find it?', ...hideAnswer(lines, answerTexts(node))].join(' ');
  return ['Coach:', `${found(node, shown) ? 'You found it! ' : ''}${verdict(g, level, shown)}`, ...lines].join(' ');
}

// A cube decision as the card puts it: what was done, and what to press to try the other choice.
const CUBE_DID = { roll: 'rolled without doubling', double: 'doubled', take: 'took the double', pass: 'passed the double' };
const CUBE_TRY = { roll: 'Try rolling instead', double: 'Try doubling instead', take: 'Try taking instead', pass: 'Try passing instead' };
const CUBE_BETTER = { roll: 'not doubling', double: 'doubling', take: 'taking', pass: 'passing' };

// What the coach says about a graded cube decision (wording.js cubeVerdict,
// describeCube): the grade as the level shows it, the sentence, and the
// reasons. As for plays the reasons follow the shown grade: a fault is
// explained only when it is flagged as one, and one that isn't is not called
// "too soon" but "a little better". hidden: Find better moves yourself keeps
// the right choice back.
function cubeWords(node) {
  const g = node.cubeGrade, level = coachLevel(), shown = levelGrade(g, level), ctx = { ...sideCtx(node.side), level };
  const wrong = g.action !== g.right;
  if (wrong && findIt(node, shown)) return { shown, wrong, hidden: true, sentence: 'There was a better choice here. Can you find it?', lines: [] };
  const sentence = !wrong || shown.flagged ? cubeVerdict(g, level, ctx) : `A little better was ${CUBE_BETTER[g.right]}.`;
  return { shown, wrong, hidden: false, sentence, lines: wrong && shown.flagged ? describeCube(g.facts, ctx) : [] };
}
function cubeSpeech(node) {
  const w = cubeWords(node);
  return ['Coach:', ...(w.wrong ? [`${w.shown.label}.`] : []), w.sentence, ...w.lines].join(' ');
}

// How lucky or unlucky the roll just made was, said once when the coach has
// measured it (not while stepping through an old game, where it is on show).
function announceLuck() {
  const n = game.current, r = n.kind === 'roll' ? n : n.kind === 'play' ? n.parent : null;
  if (!live || coachOff || !r || r.luckSaid) return;
  const text = luckText(luckLabel(r.luck), name(r.side));
  if (!text) return;
  r.luckSaid = true;
  announce(`${diceText(r.dice)}: ${text}`);
}

// The coach's verdict on a play or a cube decision in its card, said once.
// One the player has left behind (taken back, or stepped away from) is not
// in the card and is not said.
function announceGrade(node) {
  if (node.announced || !gradeOf(node) || !settings.show.grades || !isGraded(node) || heldBack(node) || !cardEntries().includes(node)) return;
  node.announced = true;
  announce(node.grade ? gradeSpeech(node) : cubeSpeech(node));
}

// The coach's best plays for the roll the player is playing here (coach.js
// hintList), or null: not the player's roll to play, nothing to choose, or not read yet.
function hintsFor(node = game.current) {
  if (coachOff || aiNode || !turn || turnNode !== node || turn.forced) return null;
  const an = node.analysis;
  return an && an.kind === 'plays' ? hintList(an) : null;
}
const hintsWanted = () => hintOn || settings.show.hints;

// Before a roll the player may double instead of: what the coach would do
// with the cube, from the read it has of the position. '' while that is not
// read yet; null when the cube is not the player's to turn here.
function cubeHint(node = game.current) {
  if (coachOff || !canDouble(node)) return null;
  const an = node.analysisDone ? node.analysis : null;
  if (!an) return '';
  const c = !an.fallback && an.cube && an.cube.mayDouble ? an.cube.double : null;
  return c === 'take' ? 'The coach would double here.'
    : c === 'pass' ? 'The coach would double here: the other side does best to pass.'
    : c === 'toogood' ? 'The coach would roll without doubling: playing on can win a double game.'
    : c !== 'no' ? null
    // Too soon only for a side that is ahead; one that isn't has nothing to double with.
    : an.cube.nd > 0 ? 'The coach would roll without doubling: it is too soon.'
    : `The coach would roll without doubling: ${settings.human ? 'you are' : `${SIDE_NAME[node.pos.turn]} is`} behind.`;
}

// The Hint button: the best plays for this roll, until the play is made; before
// a roll with the cube in reach, whether to double. Returns what it shows.
function toggleHint() {
  const node = game.current;
  if (coachOff) return [];
  if (hintOn) { hintOn = false; render(); return []; }
  const tip = cubeHint(node);
  if (tip !== null) {
    hintOn = true;
    render();
    if (tip) announce(`Hint: ${tip}`);
    return tip ? [tip] : [];
  }
  if (!turn || turnNode !== node) { flash(canRoll(node) ? 'Roll first: a hint shows the best plays for your roll.' : 'A hint shows the best plays for a roll of yours.'); return []; }
  if (turn.forced) { flash('There is nothing to choose with this roll.'); return []; }
  hintOn = true;
  const list = hintsFor(node);
  if (!list) flash('The coach is still reading this roll…');
  render();
  return (list || []).map(h => h.text);
}

// The play Their idea looks from: the player's latest (in study mode, the
// latest), with the other side about to roll.
function threatPlay(node = game.current) {
  for (let n = node; n.parent; n = n.parent) if (n.kind === 'play' && (!settings.human || n.side === settings.human)) return n.phase === 'roll' ? n : null;
  return null;
}

// Their idea: what the other side hopes to roll after that play and what it
// can hit, from the read the coach has already made of the position.
function toggleThreat() {
  if (coachOff) return false;
  if (threat === game.current) { threat = null; render(); return false; }
  if (!threatPlay()) { flash('Their idea shows what the other side hopes to roll after a play. Make a play first.'); return false; }
  threat = game.current;
  render();
  return true;
}

const orList = list => list.length > 1 ? `${list.slice(0, -1).join(', ')} or ${list.at(-1)}` : list.join('');

function threatHtml() {
  const n = threatPlay(), an = n && n.analysisDone ? n.analysis : null;
  if (!n) return '';
  if (!an || !an.rolls) return '<p class="muted">The coach is still reading that position…</p>';
  const them = n.pos.turn, me = n.side;
  // The rolls by what they are worth to the side about to roll, best first.
  const by = an.rolls.slice().sort((a, b) => b.equity - a.equity);
  const names = list => orList(list.map(r => `${r.d1}-${r.d2}`));
  const notes = positionNotes(n.pos, me, sideCtx(me));
  return linkPoints(`<p><b>Their idea:</b> after ${n.steps.length ? `<b>${formatPlay(n.steps)}</b>` : 'the roll that could not be played'}, ` +
    `${whoIn(them)} would most like to roll <b>${names(by.slice(0, 3))}</b>, and least <b>${names(by.slice(-3).reverse())}</b>.</p>` +
    (notes.length ? `<ul class="explain">${notes.map(t => `<li>${t}</li>`).join('')}</ul>` : '') +
    '<p class="muted small">Press <kbd>O</kbd> again to hide.</p>', me);
}

// Ends a Try preview kept on by a first tap.
function disarm() {
  armed = null;
  peek = null;
  ending = true;
  try { render(); } finally { ending = false; }
}

// Try's preview: the roll before the graded play, with the coach's play as
// translucent checkers. Board and status line only: the game stays put.
function peekAt(node) {
  const g = node && node.grade;
  if (!g || node.kind !== 'play') {
    if (peek) { peek = null; renderBoard(); renderStatus(); }
    return;
  }
  node.parent.helped = true; // seeing the coach's play: a good play here isn't "found" alone
  peek = { node: node.parent, steps: g.best.steps, text: g.best.text || formatPlay(g.best.steps) };
  renderBoard(); renderStatus();
}

const nodeById = id => {
  for (const stack = [game.root]; stack.length;) {
    const n = stack.pop();
    if (n.id === id) return n;
    stack.push(...n.children);
  }
  return null;
};

// Plays the coach's play in place of a graded one, as a new branch from the
// same roll, and remembers where the player was. Without a node: the graded
// play in the coach's card.
function tryInstead(node = feedbackNode()) {
  const g = node && node.grade;
  if (!g || node.kind !== 'play' || !coach.inGame(node)) return false;
  // Already the coach's play (or as good): there is nothing to try, and
  // playing it again would only send the game on from it with new dice.
  if (g.grade === 'best' || !(g.loss > 0)) return false;
  const back = game.current, roll = node.parent;
  roll.helped = true;
  cancelAI();
  clearCoachViews();
  game.goTo(roll);
  const tried = game.play(g.best.steps);
  // The coach's play can't be made: back to where the player was.
  if (!tried) { game.goTo(back); live = false; afterChange(); return false; }
  if (tried !== node) tried.backTo = { node: back, text: formatPlay(node.steps) };
  live = true; overShown = null;
  playSound('undo');
  announce(`Back to ${diceText(roll.dice)}. The coach's play: ${formatPlay(tried.steps)}.`);
  afterChange();
  if (game.isOver()) gameOver();
  return true;
}

// The other choice in place of a graded cube decision, as a new branch from
// the position it was made in: the double that was missed, a roll in place
// of a double (the dice rolled there before, else new ones), the other answer
// to a double. Remembers where the player was. Without a node: the latest
// graded cube decision in the coach's card.
function tryCube(node = cubeFeedbackNode()) {
  const g = node && node.cubeGrade;
  if (!g || !coach.inGame(node)) return false;
  // Right as it was: there is nothing to try.
  if (g.action === g.right || !(g.loss > 0)) return false;
  const back = game.current, at = node.parent;
  node.revealed = true;
  cancelAI();
  clearCoachViews();
  game.goTo(at);
  const tried = g.right === 'double' ? game.double() : g.right === 'roll' ? game.roll(freshDice(at)) : g.right === 'take' ? game.take() : game.pass();
  if (!tried) { game.goTo(back); live = false; afterChange(); return false; }
  tried.backTo = { node: back, text: CUBE_DID[g.action] };
  live = true; overShown = null;
  playSound('undo');
  announce(`The other choice: ${who(tried.side)} ${tried.kind === 'roll' ? `rolled ${diceText(tried.dice)} without doubling` : CUBE_DID[tried.kind]}.`);
  afterChange();   // a double made here is the AI's to answer
  if (game.isOver()) gameOver();
  return true;
}

// From a tried coach play back to exactly where the player was. Without a
// node: the nearest tried play at or before the position on the board.
function backToMine(node) {
  let n = node || game.current;
  if (!node) while (n && !n.backTo) n = n.parent;
  if (!n || !n.backTo || !coach.inGame(n.backTo.node)) return false;
  goTo(n.backTo.node, { verdict: false });
  return true;
}

// Find better moves yourself: back to the roll, with the same dice; for a
// cube decision, back to where it was made, to make it again.
function retry(node) {
  if (node.kind !== 'play') {
    cancelAI();
    clearCoachViews();
    game.goTo(node.parent);
    overShown = null; live = true;   // live: a double to answer asks again
    flash('Make the choice again.');
    afterChange();
    return;
  }
  node.parent.retry = true;
  goTo(node.parent, { verdict: false });
  flash('Find a better play with the same roll.');
}

function reveal(node) {
  node.revealed = true;
  if (node.kind !== 'play') { render(); announce(cubeSpeech(node)); return; }
  node.parent.helped = true;
  render();
  const level = coachLevel();
  announce(`Coach: ${verdict(node.grade, level, levelGrade(node.grade, level))}`);
}

// ------------------------------------------------------------------ game over

function gameOver() {
  const node = game.current, r = game.result(node);
  if (!r || overShown === node) return;
  overShown = node;
  // A game counts once, however it is taken back and finished again.
  const added = scoreGame(game, node, score, settings.human);
  if (added) { score = added; kept(saveScore(storage, score)); }
  // A line only being tried is not the game's result: no score, no ladder, no fanfare.
  if (isTried(node)) announce(`The line you tried ends here. ${resultText(r)} It doesn't count.`);
  else {
    announce(`Game over. ${resultText(r)} ${ladderSentence()}`.trim());
    playSound(settings.human && r.winner !== settings.human ? 'lose' : 'win');
  }
  save(); render();
  $('#scorePanel').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); // stacked below the board on phones
}

const resultText = r => resultPhrase(r, name);

// The finished game's result for the player: 1 won, -1 lost, null when
// there's no finished game against the AI (still playing, study mode).
function gameOutcome() {
  if (!settings.human) return null;
  const end = game.line().at(-1), r = game.result(end);
  return !r || isTried(end) ? null : r.winner === settings.human ? 1 : -1;   // a tried line is not the game's result
}

// The level the next game starts at: one step along the ladder from a finished game.
function ladderLevel() {
  const o = settings.ladder ? gameOutcome() : null;
  return o === null ? settings.level : nextLevel(settings.level, o).level;
}

// What the ladder does after this game, as a sentence ('' with it off or no finished game).
function ladderSentence() {
  const o = settings.ladder ? gameOutcome() : null;
  if (o === null) return '';
  const { level: n, step } = nextLevel(settings.level, o);
  const name = `level ${n + 1} · ${LEVELS[n].name}`;
  return {
    up: `Next game: ${name}, one step up.`,
    down: `Next game: ${name}, one step down.`,
    same: `Next game: ${name} again.`,
    top: `You beat ${LEVELS[n].name}, the strongest level!`,
    bottom: `Next game: ${name} again.`,
  }[step];
}

// ------------------------------------------------------------------ navigation

function goTo(node, { verdict: sayVerdict = true } = {}) {
  cancelAI();
  clearCoachViews();
  game.goTo(node);
  live = false;
  // Stepping through a game: the play, and the coach's verdict on it when there is one.
  const graded = sayVerdict && !!gradeOf(node) && isGraded(node) && settings.show.grades && !heldBack(node);
  if (graded) node.announced = true;
  const over = game.result(node);
  announce(`${positionPhrase(node, name)}${over ? ` ${resultPhrase(over, name)}` : ''}${graded ? ` ${node.grade ? gradeSpeech(node) : cubeSpeech(node)}` : ''}`);
  afterChange(); // back at the newest position with the AI to move, it moves
}

function nav(where) {
  const cur = game.current;
  if (where === 'first') goTo(game.root);
  else if (where === 'prev' && cur.parent) goTo(cur.parent);
  else if (where === 'next') { const n = cur.lastChild || cur.children[0]; if (n) goTo(n); }
  else if (where === 'last') { const line = game.line(); goTo(line[line.length - 1]); }
}

// ------------------------------------------------------------------ rendering

// Replaces an element's HTML only when it changed, so a coach tick doesn't
// rebuild buttons under the pointer (and take their focus). A focused button
// that is rebuilt (same id, or same data-act and data-id) keeps the focus.
function setHTML(el, html) {
  if (el._html === html) return;
  el._html = html;
  const f = document.activeElement;
  const sel = f && f !== el && el.contains(f) && (f.id ? `#${CSS.escape(f.id)}`
    : ['act', 'id'].filter(k => f.dataset && f.dataset[k]).map(k => `[data-${k}="${CSS.escape(f.dataset[k])}"]`).join(''));
  el.innerHTML = html;
  const again = sel && el.querySelector(sel);
  if (again) again.focus({ preventScroll: true });
}

// Graph dot for a play or a cube decision flagged at the coach's level.
function graphMark(node) {
  const g = gradeOf(node);
  if (!g || !isGraded(node) || heldBack(node)) return null;
  const shown = levelGrade(g, coachLevel());
  return shown.flagged ? { color: shown.color, small: shown.key === 'inaccuracy' } : null;
}

function render() {
  renderBoard();
  renderPlayers();
  renderCoach();
  renderScorePanel();
  renderNav();
  renderStatus();
  // The player's chance of winning goes up; in study mode, Light's.
  renderGraph($('#graph'), game.line(), game.current, goTo, graphMark, { side: settings.human || 1 });
  labelGraph();
  renderReview();
  syncDoubleDlg();
}

// The graph in words: how far the game has gone, where it stands, and how many plays were flagged.
function labelGraph() {
  const line = game.line(), at = line.indexOf(game.current), flagged = line.filter(n => graphMark(n)).length;
  let read = null;
  const opening = game.current.phase === 'opening';   // nobody is on roll yet: no chance to give
  if (!opening) for (let n = game.current, k = 0; n && k < 4 && !read; n = n.parent, k++) if (n.analysis && n.analysis.side1Win != null) read = n;
  const left = settings.human || 1, p = !read ? null : Math.round((left === 1 ? read.analysis.side1Win : 1 - read.analysis.side1Win) * 100);
  $('#graph').setAttribute('aria-label', `Win chance graph: ${plural(line.length - 1, 'position')} so far, now at position ${Math.max(at, 0)}. ` +
    `${opening ? '' : p === null ? 'Not read yet. ' : `Chance for ${whoIn(left)}: ${p} percent. `}${flagged ? `${plural(flagged, 'flagged decision')}.` : 'No flagged decisions.'}`);
}

// The cube as the board draws it at a node (null without the cube), with what
// it means in words (access.js cubeLabel). offered: a double waits for its
// answer, and the cube shows what it would be turned to.
function cubeShownAt(node, offered) {
  if (!game.cubeOn) return null;
  const c = node.pos.cube;
  const cube = offered ? { value: c.value * 2, owner: c.owner, offered: true } : { ...c, offered: false };
  return { ...cube, label: cubeLabel(cube, whoIn) };
}

// Which of the dice shown (two, or four for a double) the steps have used.
function usedDice(dice, steps) {
  if (dice[0] === dice[1]) return [0, 1, 2, 3].map(i => i < steps.length);
  const left = steps.map(s => s.die);
  return dice.map(d => { const i = left.indexOf(d); if (i >= 0) left.splice(i, 1); return i >= 0; });
}

// What is on the board: the position with the checkers moved so far this
// turn (by the player, or by the AI as far as its play has been shown).
function shown() {
  const node = game.current;
  const steps = anim && anim.node === node ? anim.steps : turn && turnNode === node ? turn.steps : null;
  return { node, steps, pos: steps ? applySteps(node.pos, steps) : node.pos };
}

// The dice on the board: the roll being played, or the roll just played,
// which stays up on its own side's half until the next side rolls. roll: its node.
function shownDice() {
  const { node, steps } = shown();
  if (node.phase === 'play') return { side: node.pos.turn, dice: node.dice, used: usedDice(node.dice, steps || []), roll: node };
  if (node.kind === 'play') return { side: node.side, dice: node.dice, used: usedDice(node.dice, node.steps), roll: node.parent };
  return null;
}

// The player's points (as slots) with a checker that can move now: the dice
// settled, the turn the player's own, nothing picked up (then the destinations
// show instead). Not for a roll with nothing to choose, and not while stepping
// through earlier positions (a roll gone back to for another try is the player's again).
function movableSlots(node = game.current) {
  if (aiNode || rolling || peek || !turn || turnNode !== node || turn.selected !== null) return [];
  if (!live && node.children.length && !node.retry) return [];
  return turn.movablePoints().map(i => slotOf(node.pos.turn, i));
}

// A play as the board previews it: a translucent checker where each one ends
// up, and arrows along the way.
function ghostsOf(side, steps) {
  const out = [];
  for (const st of steps) {
    const i = out.findIndex(g => g.slot === slotOf(side, st.from));
    if (i >= 0) out.splice(i, 1);          // the same checker moving on
    out.push({ slot: slotOf(side, st.to), side });
  }
  return out;
}
const arrowsOf = (side, steps) => steps.map(st => ({ fromSlot: slotOf(side, st.from), toSlot: slotOf(side, st.to), side }));

// The rolls that hit each of a side's blots (concepts.js), kept for the
// positions on show: every redraw asks, and each answer plays out 21 rolls.
const shotCache = new Map();
function shotsOn(pos, side) {
  const key = `${side}|${pos.pts[1].join()}|${pos.pts[2].join()}`;
  if (!shotCache.has(key)) {
    if (shotCache.size > 200) shotCache.clear();
    shotCache.set(key, shots(pos, side));
  }
  return shotCache.get(key);
}

// The badges on the board, one to a slot: the points this roll can make,
// the blots and how many rolls hit them, and a flagged play.
function boardMarks(node, pos) {
  const sh = settings.show, side = node.pos.turn, marks = new Map();
  if (sh.make && !aiNode && turn && turnNode === node && !turn.forced) {
    node.makeable ||= makeable(node.pos, node.dice);
    for (const i of node.makeable) if (pos.pts[side][i] < 2) marks.set(slotOf(side, i), { color: MARK.make, label: '+' });
  }
  // The blots in danger: the mover's as its play stands, or before a roll
  // those of the side that waits.
  const risk = node.phase === 'play' ? side : node.phase === 'roll' ? 3 - side : 0;
  if (risk && (sh.shots || (threat === node && threatPlay(node) === node))) {
    for (const b of shotsOn(pos, risk).blots) if (b.rolls) marks.set(slotOf(risk, b.point), { color: MARK.shot, label: b.rolls });
  }
  if (sh.grades && node.kind === 'play' && node.steps.length && node.grade && isGraded(node)) {
    const g = levelGrade(node.grade, coachLevel());
    if (g.key === 'mistake' || g.key === 'blunder') marks.set(slotOf(node.side, node.steps.at(-1).to), { color: g.color, label: g.key === 'blunder' ? '??' : '?' });
  }
  return [...marks].map(([slot, m]) => ({ slot, ...m }));
}

// The board's name says whose turn it is and the dice.
function labelBoard() {
  const node = game.current, c = node.pos.turn, d = shownDice();
  view.setLabel(boardLabel({
    intro: `${APP_NAME} board.`,
    over: game.isOver(node), phase: node.phase, name: name(node.phase === 'answer' ? 3 - c : c), other: name(c),
    dice: node.dice, left: d ? d.used.filter(u => !u).length : 0,
  }));
}

function renderBoard() {
  const sh = settings.show;
  labelBoard();
  if (peek) {
    const n = peek.node, by = n.pos.turn;
    view.render({ pos: n.pos, bottom: settings.human || 1, numbers: sh.numbers, pips: sh.pips, dice: n.dice, used: [], diceSide: by,
      cube: cubeShownAt(n, false),
      ghost: ghostsOf(by, peek.steps), last: arrowsOf(by, peek.steps), locate: locatePt });
    return;
  }
  const { node, steps, pos } = shown(), side = node.pos.turn;
  const s = { pos, bottom: settings.human || 1, numbers: sh.numbers, pips: sh.pips, dice: null, locate: locatePt };
  const d = shownDice();
  if (d) {
    s.dice = d.dice; s.used = d.used; s.diceSide = d.side;
    const lucky = luckLabel(d.roll.luck);
    if (lucky) s.diceNote = lucky;
  }
  // A cube being offered shows what it would be turned to.
  if (game.cubeOn) s.cube = cubeShownAt(node, node.phase === 'answer');
  // Dice in the air: passing faces on the roller's half, in place of the last roll. Else, dice waiting to be clicked.
  if (rolling) { s.dice = rolling.faces; s.used = []; s.diceSide = rolling.side; s.rolling = true; delete s.diceNote; }
  else if (canRoll(node)) { s.rollable = true; s.rollSide = rollSide(node); }
  if (anim && anim.node === node) s.animate = anim.animate;
  else if (turn && turnNode === node && !aiNode) {
    if (turn.selected !== null) s.selected = slotOf(side, turn.selected);
    if (sh.targets) s.targets = turn.targets().map(t => slotOf(side, t));
    s.movable = movableSlots(node);
  }
  // The play that led here, until a checker moves.
  if (sh.last && !(steps && steps.length)) {
    const p = node.kind === 'play' ? node : node.kind === 'roll' && node.parent.kind === 'play' ? node.parent : null;
    if (p) s.last = arrowsOf(p.side, p.steps);
  } else if (sh.last && turn && turnNode === node && turn.forced) s.last = arrowsOf(side, steps);
  // The coach's best play for this roll, until a checker moves.
  const hints = hintsWanted() ? hintsFor(node) : null;
  if (hints) node.helped = true; // the best plays were on show here: a good play isn't "found" alone
  if (hints && hints.length && !(steps && steps.length)) { s.ghost = ghostsOf(side, hints[0].steps); s.last = arrowsOf(side, hints[0].steps); }
  const marks = boardMarks(node, pos);
  if (marks.length) s.marks = marks;
  view.render(s);
}

function renderPlayers() {
  const { node, pos } = shown(), over = game.isOver(node);
  for (const c of [1, 2]) {
    const el = $('#p' + c);
    el.querySelector('.pname').textContent = !settings.human ? SIDE_NAME[c] : c === settings.human ? 'You' : aiLabel();
    el.querySelector('.count').textContent = pos.pips(c);
    el.querySelector('.off').textContent = `${pos.off(c)} off`;
    el.classList.toggle('turn', !over && node.phase !== 'opening' && actor(node) === c);
    el.classList.toggle('thinking', !!aiNode && aiNode.pos.turn === c);
  }
  const sc = $('#score');
  sc.hidden = !settings.human;
  sc.textContent = `You ${score.you} · AI ${score.ai}`;
}

function openingTip() {
  if (!settings.human) return 'Study mode: you play both sides, and you can set the dice by hand. Step through the game with ◀ ▶.';
  return `You play the ${SIDE_NAME[settings.human].toLowerCase()} checkers, towards the bottom right. Click the dice to roll. The checkers that can move are ringed: click one to pick it up, then a ringed point to put it down. Your turn ends by itself when the dice are played. <kbd>Backspace</kbd> puts a checker back, and <b>Take back</b> (<kbd>U</kbd>) returns to your roll if you want to play it differently.`;
}

// "Expected result: You +0.42 of 1": the average result from here, in points.
function stakeHtml(read) {
  const an = read && read.analysis;
  const equity = !an ? null : an.kind === 'plays' ? (an.plays[0] ? an.plays[0].equity : null) : an.kind === 'preroll' ? an.equity ?? an.cubeless : null;
  if (equity == null) return '&nbsp;';
  return `Expected result: <b>${stakeLine({ turn: an.turn, equity }, read.pos.cube, who)}</b>`;
}

function hintHtml(hints, node) {
  const beginner = coachLevel() === 'beginner';
  const item = h => `<li><i class="lg-dot" style="background:${h.color}"></i><b>${h.text || formatPlay(h.steps)}</b> ` +
    `<span class="muted">${beginner ? `wins ${h.sub}` : `${h.label} · ${h.sub}`}</span></li>`;
  return `<p><b>The coach's plays</b> for ${diceText(node.dice)}, the best first${hints.length ? ' (shown on the board)' : ''}:</p><ol class="hints">${hints.map(item).join('')}</ol>`;
}

function renderCoach() {
  const node = game.current;
  // coach.wants: not read yet, and not a position the engine failed on.
  $('#coachStatus').textContent = coachOff ? 'off' : coach.wants(node) ? 'reading…' : '';
  const note = $('#coachNote');
  note.hidden = !coachOff;
  note.textContent = coachOff ? coachNote : '';

  // The win bar and the stake line, from the latest read at or just before
  // this position: the player's chance on the left (in study mode, Light's).
  // Before the opening roll no side is on roll (the read of that position takes
  // side 1 to be): the bar stands in the middle and there is no stake line.
  let read = null;
  if (node.phase !== 'opening') for (let n = node, k = 0; n && k < 4 && !read; n = n.parent, k++) if (n.analysis && n.analysis.side1Win != null) read = n;
  const left = settings.human || 1, bar = $('#winbar');
  bar.hidden = coachOff;
  bar.classList.toggle('dark-left', left === 2);
  const p = !read ? 0.5 : left === 1 ? read.analysis.side1Win : 1 - read.analysis.side1Win;
  $('#winFill').style.width = `${(p * 100).toFixed(1)}%`;
  $('#winLabelL').textContent = read ? `${who(left)} ${Math.round(p * 100)}%` : who(left);
  $('#winLabelR').textContent = read ? `${100 - Math.round(p * 100)}% ${who(3 - left)}` : who(3 - left);
  bar.setAttribute('aria-label', read ? `Chance of winning: ${whoIn(left)} ${Math.round(p * 100)} percent, ${whoIn(3 - left)} ${100 - Math.round(p * 100)} percent.` : node.phase === 'opening' ? 'Chance of winning: even, before the opening roll.' : 'Chance of winning: not read yet.');
  const stake = $('#stake');
  stake.hidden = coachOff;
  setHTML(stake, stakeHtml(read));

  // How lucky the roll on the board was, when it was out of the ordinary.
  const r = node.kind === 'roll' ? node : node.kind === 'play' ? node.parent : null;
  const lucky = r ? luckText(luckLabel(r.luck), !settings.human ? SIDE_NAME[r.side] : r.side === settings.human ? 'You' : 'The AI') : '';
  const lk = $('#luck');
  lk.hidden = !lucky;
  lk.textContent = lucky ? `🎲 ${diceText(r.dice)}: ${lucky}` : '';

  // Feedback on the last two plays, so against the AI you see your own
  // play's grade as well as the reply.
  const fb = $('#feedback'), entries = cardEntries(node);
  setHTML(fb, entries.length ? entries.map((n, i) => (n.kind === 'play' ? moveEntry : cubeEntry)(n, i === entries.length - 1)).join('') : `<p class="tip">${openingTip()}</p>`);
  fb.onclick = e => {
    const btn = e.target.closest && e.target.closest('[data-act]');
    if (!btn) return;
    const target = entries.find(n => n.id === +btn.dataset.id);
    if (!target) return;
    if (btn.dataset.act === 'back') backToMine(target);
    if (btn.dataset.act === 'trycube') tryCube(target);
    if (btn.dataset.act === 'try') {
      // A mouse has already previewed it by pointing, and a keyboard by focusing: one
      // click plays. A tap (touch has no hover) first keeps the preview on and asks for a second.
      const touch = (e.pointerType || lastPointer) === 'touch';
      if (!touch || armed === target) { tryInstead(target); return; }
      armed = target;
      peekAt(target);
      renderCoach();
      announce(`Coach's choice: ${peek.text}. Press Play to play it.`);
    }
    if (btn.dataset.act === 'retry') retry(target);
    if (btn.dataset.act === 'reveal') reveal(target);
  };

  const hb = $('#hintBox'), hints = hintsWanted() ? hintsFor(node) : null, tip = hintsWanted() ? cubeHint(node) : null;
  hb.hidden = tip === null && !(hintsWanted() && !coachOff && !aiNode && turn && turnNode === node && !turn.forced);
  if (tip !== null) setHTML(hb, tip ? `<p><b>Hint:</b> ${tip}</p>` : '<p class="muted">The coach is still reading this position…</p>');
  else if (!hb.hidden) setHTML(hb, hints ? hintHtml(hints, node) : '<p class="muted">The coach is still reading this roll…</p>');

  const tb = $('#threatBox');
  tb.hidden = coachOff || threat !== node;
  if (!tb.hidden) setHTML(tb, threatHtml());
  holdCoachHeight();
}

// The Coach card only grows during a game: its text changes with every play,
// and a card that shrank and grew back would make everything below it jump.
// A new game, or a change of window width, starts it afresh.
let coachHeight = 0;
function holdCoachHeight() {
  const card = $('.coach');
  coachHeight = Math.max(coachHeight, card.offsetHeight);
  card.style.minHeight = `${coachHeight}px`;
}
addEventListener('resize', () => { if (coachHeight) { resetCoachHeight(); renderCoach(); } });
function resetCoachHeight() {
  coachHeight = 0;
  $('.coach').style.minHeight = '';
}

// One play in the coach's card: who played what, its grade, the coach's
// reasons, and the buttons to try the coach's play or to find it yourself.
function moveEntry(node, latest) {
  const what = node.steps.length ? `played <b>${formatPlay(node.steps)}</b>` : 'could not move';
  const head = pill => `<div class="fb-head">${pill}<span><b>${who(node.side)}</b> rolled ${diceText(node.dice)} and ${what}</span></div>`;
  const wrap = html => `<div class="fb-entry${latest ? ' latest' : ''}">${linkPoints(html, node.side)}</div>`;
  const list = lines => lines.length ? `<ul class="explain">${lines.map(t => `<li>${t}</li>`).join('')}</ul>` : '';
  if (coachOff || !settings.show.grades || !isGraded(node)) return wrap(head(''));
  const g = node.grade;
  if (!g) {
    // Nothing to grade when there was nothing to choose.
    if (node.noGrade) return wrap(head('') + (node.steps.length ? '<p class="muted">The only legal play.</p>' : ''));
    return wrap(head('<span class="pill pending">grading…</span>'));
  }
  const level = coachLevel(), shown = levelGrade(g, level), lines = reasonsFor(node);
  const pill = `<span class="pill" style="--pill:${shown.color}">${shown.label}</span>`;
  if (findIt(node, shown)) {
    return wrap(head(pill) + '<p>There was a better play here. Can you find it?</p>' +
      `<div class="fb-actions"><button data-act="retry" data-id="${node.id}">Try again</button><button data-act="reveal" data-id="${node.id}">Show answer</button></div>` +
      list(hideAnswer(lines, answerTexts(node))));
  }
  let html = head(pill) + `<p>${found(node, shown) ? '<b>You found it!</b> ' : ''}${verdict(g, level, shown)}` +
    (g.grade === 'best' ? '' : ` <span class="muted">(${lossText(g, level)})</span>`) + '</p>';
  if (g.grade !== 'best' && g.loss > 0) {
    const best = g.best.text || formatPlay(g.best.steps);
    html += `<div class="fb-actions"><button data-act="try" data-id="${node.id}">${armed === node ? `Play ${best}` : `Try ${best} instead`}</button></div>`;
  }
  if (node.backTo) html += `<div class="fb-actions"><button data-act="back" data-id="${node.id}">Back to my move (${node.backTo.text})</button></div>`;
  return wrap(html + list(lines));
}

// One cube decision in the coach's card: who did what with the cube, its
// grade, the coach's sentence and reasons, and the buttons to try the other
// choice or to make the choice again.
function cubeEntry(node, latest) {
  const did = node.kind === 'roll' ? `rolled ${diceText(node.dice)} without doubling` : CUBE_DID[node.kind];
  const head = pill => `<div class="fb-head">${pill}<span><b>${who(node.side)}</b> ${did}</span></div>`;
  const back = node.backTo ? `<div class="fb-actions"><button data-act="back" data-id="${node.id}">Back to my move (${node.backTo.text})</button></div>` : '';
  const wrap = html => `<div class="fb-entry${latest ? ' latest' : ''}">${linkPoints(html, node.side)}${back}</div>`;
  if (coachOff || !settings.show.grades || !isGraded(node) || heldBack(node)) return wrap(head(''));
  const g = node.cubeGrade;
  if (!g) return wrap(head(node.cubeDone || node.kind === 'roll' ? '' : '<span class="pill pending">grading…</span>'));
  const w = cubeWords(node), level = coachLevel();
  const pill = `<span class="pill" style="--pill:${w.shown.color}">${w.wrong ? w.shown.label : gradeLabel('best', level)}</span>`;
  if (w.hidden) {
    return wrap(head(pill) + `<p>${w.sentence}</p>` +
      `<div class="fb-actions"><button data-act="retry" data-id="${node.id}">Try again</button><button data-act="reveal" data-id="${node.id}">Show answer</button></div>`);
  }
  let html = head(pill) + `<p>${w.sentence}${w.wrong ? ` <span class="muted">(${lossText(g, level)})</span>` : ''}</p>`;
  if (w.wrong && g.loss > 0) html += `<div class="fb-actions"><button data-act="trycube" data-id="${node.id}">${CUBE_TRY[g.right]}</button></div>`;
  return wrap(html + (w.lines.length ? `<ul class="explain">${w.lines.map(t => `<li>${t}</li>`).join('')}</ul>` : ''));
}

// "2 mistakes", "1 inaccuracy", "3 big mistakes".
const countLabel = (n, label) => `${n} ${n === 1 ? label : label.endsWith('y') ? label.slice(0, -1) + 'ies' : label + 's'}`;

// Under the graph: how many of each side's graded plays and cube decisions were flagged.
function renderReview() {
  const el = $('#review'), level = coachLevel(), line = game.line();
  const row = c => {
    const counts = {};
    let n = 0;
    for (const node of line) {
      if (node.side !== c || !gradeOf(node) || !isGraded(node) || heldBack(node)) continue;
      n++;
      const g = levelGrade(gradeOf(node), level);
      if (g.flagged) counts[g.key] = (counts[g.key] || 0) + 1;
    }
    if (!n) return '';
    const pills = ['blunder', 'mistake', 'inaccuracy'].filter(k => counts[k])
      .map(k => `<span class="pill" style="--pill:${GRADES[k].color}">${countLabel(counts[k], gradeLabel(k, level).toLowerCase())}</span>`).join(' ');
    return `<div class="rv-row"><span class="chk-icon ${c === 1 ? 'light' : 'dark'}"></span><b>${who(c)}</b>${pills || '<span class="muted">no mistakes yet</span>'}</div>`;
  };
  setHTML(el, coachOff ? '' : row(1) + row(2));
}

// The turn a node belongs to: the rolls up to it, and for a double and its
// answer the roll still to come.
function turnOf(node) {
  let turns = node.kind === 'double' || node.kind === 'take' || node.kind === 'pass' ? 1 : 0;
  for (let n = node; n.parent; n = n.parent) if (n.kind === 'roll') turns++;
  return turns;
}

// After a game: what each side's decisions cost and what the dice gave it, in
// points (coach.js totals: at the cube's value when each happened), so the
// result reads as skill plus luck, and the few plays most worth another look
// (coach.js keyMoments) as links, cube decisions among them. A key moment says how big it was and why,
// without naming the coach's play: that is on the play's own card.
function afterGameHtml() {
  if (coachOff) return '';
  const line = game.line(), level = coachLevel(), waiting = coach.queue().length;
  const signed = x => `${x < 0 ? '−' : '+'}${Math.abs(x).toFixed(2)}`;
  const total = c => {
    const t = totals(line, c), mine = !!settings.human && c === settings.human;
    const whose = !settings.human ? `${SIDE_NAME[c]}'s` : mine ? 'Your' : 'The AI\'s';
    return `<li>${whose} mistakes cost ${t.errors.toFixed(2)}; the dice gave ${!settings.human ? SIDE_NAME[c] : mine ? 'you' : 'it'} ${signed(t.luck)}.</li>`;
  };
  const sides = settings.human ? [settings.human, 3 - settings.human] : [1, 2];
  const item = n => {
    const play = n.kind === 'play', g = gradeOf(n), shown = levelGrade(g, level);
    const why = play ? hideAnswer(reasonsFor(n, { race: false }), answerTexts(n))[0] : describeCube(g.facts, { ...sideCtx(n.side), level })[0];
    const what = play ? `${diceText(n.dice)}: ${formatPlay(n.steps)}` : CUBE_DID[n.kind];
    return `<li><button class="chip" data-id="${n.id}" title="Jump to this ${play ? 'play' : 'decision'}">Turn ${turnOf(n)} · ${settings.human ? '' : `${SIDE_NAME[n.side]} `}${what}</button> ` +
      `${level === 'beginner' ? shown.label : `${shown.label} ${lossText(g, level)}`}.${why ? ` <span class="muted">${linkPoints(why, n.side)}</span>` : ''}</li>`;
  };
  const picks = keyMoments(line, settings.human);
  const moments = picks.length ? `<ul>${picks.map(item).join('')}</ul>` : !waiting ? '<p>No big mistakes this game. Nicely played.</p>' : '';
  return `<ul class="totals">${sides.map(total).join('')}</ul>` +
    '<p class="muted">In points: what each side\'s decisions gave away against the coach\'s best, and what the dice added.</p>' +
    `<div class="key-moments"><h3>Key moments</h3>${moments}` +
    (waiting ? `<p class="muted">The coach is still reading ${plural(waiting, 'position')}…</p>` : '') + '</div>';
}

// Below the result: where the ladder goes next, or with the ladder off, a
// better-matched opponent to try.
function nextGameNote() {
  const o = gameOutcome();
  if (o === null) return '';
  if (settings.ladder) return `<p class="advice">${ladderSentence()}</p>`;
  const { level: n, step } = nextLevel(settings.level, o);
  if (step === 'up') return `<p class="advice">Well played! Try level ${n + 1} · ${LEVELS[n].name} next (Settings → AI strength).</p>`;
  if (step === 'down') return `<p class="advice">A tough one. Level ${n + 1} · ${LEVELS[n].name} may be more fun for learning (Settings → AI strength).</p>`;
  return '';
}

// Shown whenever the line on the board ends in a finished game, not only at
// its last position: a jump to a key moment keeps the list in reach.
function renderScorePanel() {
  const el = $('#scorePanel');
  const r = game.result(game.line().at(-1));
  // Hidden, it keeps nothing of the game before (its "still reading" line, its key moments).
  if (!r) { el.hidden = true; setHTML(el, ''); return; }
  el.hidden = false;
  setHTML(el, `<h2>${isTried(game.line().at(-1)) ? 'The line you tried' : 'Game over'}</h2><p class="big">${resultText(r)}${settings.human && r.winner === settings.human ? ' 🎉' : ''}</p>` +
    (settings.human ? `<p class="muted">The score so far: You ${score.you} · AI ${score.ai}${isTried(game.line().at(-1)) ? '. A line you tried doesn\'t count' : ''}</p>` : '') +
    nextGameNote() + afterGameHtml() +
    '<div class="fb-actions"><button data-act="review">Review the game</button><button data-act="new" class="primary">New game</button></div>');
  el.onclick = e => {
    const act = e.target.dataset && e.target.dataset.act;
    const moment = !act && e.target.closest && e.target.closest('[data-id]');
    const node = moment && game.line().find(n => n.id === +moment.dataset.id);
    if (node) { goTo(node); return; }
    if (act === 'review') { goTo(game.root); flash('Review: step through the game with ◀ ▶, or click the graph. Dots mark mistakes.'); }
    if (act === 'new') openNewGame();
  };
}

function renderNav() {
  const node = game.current;
  $('#moveLabel').textContent = node.parent ? `Turn ${turnOf(node)} · ${nodeText(node)}` : 'Start';
  $('[data-nav=first]').disabled = $('[data-nav=prev]').disabled = !node.parent;
  $('[data-nav=next]').disabled = $('[data-nav=last]').disabled = !node.children.length;
  const mine = !aiNode && !!turn && turnNode === node;
  $('#btnRoll').disabled = !canRoll(node);
  $('#btnDouble').hidden = !game.cubeOn;
  $('#btnDouble').disabled = !canDouble(node);
  $('#btnUndoStep').disabled = !mine || turn.forced || !turn.steps.length;
  $('#btnUndo').disabled = !(mine && !turn.forced && turn.steps.length) && !takeBackTarget();
  // A double is the AI's to answer once: not again when it has (stepping back onto it).
  $('#btnAI').disabled = !!aiNode || !!rolling || (node.phase !== 'roll' && node.phase !== 'play' && !(node.phase === 'answer' && actor(node) === aiSide() && tookBefore(node) === null));
  $('#btnResign').disabled = game.isOver(node) || !settings.human || node.phase === 'opening';
  $('#btnHint').disabled = coachOff;
  $('#btnHint').classList.toggle('on', hintOn);
  $('#btnThreat').disabled = coachOff || !threatPlay(node);
  $('#btnThreat').classList.toggle('on', threat === node);
  // Study mode: the dice can be set by hand, one button for each face of each die.
  const pick = $('#dicePick');
  pick.hidden = !!settings.human || !canRoll(node);
  pick.querySelectorAll('button').forEach(b => b.classList.toggle('on', picked[+b.dataset.die] === +b.dataset.v));

  let html = '';
  const sibs = node.parent ? node.parent.children : [];
  if (sibs.length > 1) {
    html += '<span class="muted">Variations:</span>' + sibs.map((s, i) =>
      `<button class="chip${s === node ? ' on' : ''}" data-id="${s.id}">${i === 0 ? '★ ' : ''}${nodeText(s, true)}</button>`).join('');
  }
  if (node.children.length > 1) {
    html += '<span class="muted">Continue with:</span>' + node.children.map(s =>
      `<button class="chip" data-id="${s.id}">${nodeText(s, true)}</button>`).join('');
  }
  const v = $('#variations');
  setHTML(v, html);
  v.onclick = e => {
    const id = +(e.target.dataset && e.target.dataset.id);
    const target = [...sibs, ...node.children].find(n => n.id === id);
    if (target) goTo(target);
  };
}

// For the first few turns of a game: the player's play was just made by itself, and Take back is how to change it.
function takeBackHint() {
  if (!live || game.isOver()) return '';
  const p = recentPlays().filter(n => humanActs(n.side) && n.steps.length).at(-1);
  return p && turnOf(p) <= 6 && takeBackTarget() ? ' Take back (U) if you want to play your move differently.' : '';
}

function renderStatus() {
  const el = $('#message');
  let text = '', kind = '';
  const node = game.current, c = node.pos.turn, mine = !!turn && turnNode === node;
  const name = !settings.human ? SIDE_NAME[c] : c === settings.human ? 'You' : 'AI';
  const yours = !!settings.human && c === settings.human;
  if (peek) text = `Coach's choice: ${peek.text}.`;
  else if (flashMsg) { text = flashMsg.text; kind = flashMsg.kind; }
  else if (aiNode) text = aiNode.pos.turn === settings.human || !settings.human ? 'The AI is choosing a play…' : `${aiLabel()} is ${aiNode.phase === 'roll' ? 'rolling' : 'thinking'}…${takeBackHint()}`;
  else if (game.isOver(node)) text = `Game over. ${resultText(game.result(node))}`;
  else if (rolling) text = 'Rolling…';
  else {
    // Short, so the line never wraps further and moves the controls below it.
    const earlier = node.children.length ? 'Earlier position · ' : '';
    const first = canDouble(node) ? ', or double first' : '';
    if (node.phase === 'opening') text = 'Click the dice to see who starts.';
    else if (node.phase === 'roll') text = (yours ? `Your roll: click the dice${first}.` : humanActs(c) ? `${name} to roll: click the dice${first}.` : `${name} to roll.`) + (earlier ? '' : takeBackHint());
    else if (node.phase === 'answer') text = `${who(c)} doubled. ${who(3 - c)} to take or pass.`;
    else if (!mine) text = `${name} to play ${diceText(node.dice)}.`;
    else if (turn.forced && !turn.steps.length) text = `${name} rolled ${diceText(node.dice)}: no legal move.`;
    else if (turn.forced) text = `Only one play: ${formatPlay(turn.steps)}.`;
    else if (turn.complete) text = `${formatPlay(turn.steps)}.`;
    else text = `${yours ? 'Your move' : `${name} to play`}: ${diceText(node.dice)}.`;
    text = earlier + text;
  }
  if (el.textContent !== text) el.textContent = text; // aria-live: don't re-announce on every redraw
  el.className = `message ${kind}`;
}

// ------------------------------------------------------------------ persistence

// Child-index path from the root to node.
const pathOf = node => { const p = []; for (let n = node; n.parent; n = n.parent) p.unshift(n.parent.children.indexOf(n)); return p; };

function save() {
  // A position set up by a test has no start the game record could be read back from: it is not kept.
  if (game.unsaved) return;
  let data;
  // A game that can't be written down is a defect, not a full disk: say so.
  try {
    const steps = turn && turnNode === game.current && !turn.forced ? turn.paths : [];
    data = JSON.stringify({ settings, text: game.toText(), path: pathOf(game.current), steps, scored: !!game.root.scored });
  } catch (e) {
    console.warn('The game could not be saved', e);
    return;
  }
  let written = true;
  try { storage.setItem(STORE, data); } catch { written = false; /* storage full, or writing refused */ }
  kept(written);
}

// The page saves by itself, and says so when that is not happening: the
// storage is full or refuses writes, or it is the stand-in in memory
// (session.js safeStorage, `durable`). One line by the Save game button for as
// long as it lasts, and the same sentence in the status line once, when it
// starts; not again with every move. Play goes on as usual. A later write
// that works takes the line away.
// written: the write just made went through.
const NOT_SAVED = 'Your game is not being saved in this browser. Use Save game to keep it.';
function kept(written) {
  const failing = !(written && storage.durable);
  if (failing === notSaved) return;
  notSaved = failing;
  const note = $('#saveNote');
  note.hidden = !notSaved;
  note.textContent = notSaved ? NOT_SAVED : '';
  if (notSaved) flash(NOT_SAVED);
}

// Saved settings, each one checked: anything odd falls back to its default.
function readSettings(d) {
  const s = structuredClone(DEFAULTS);
  if (!d || typeof d !== 'object') return s;
  d = migrateSettings(d);   // an old save: "Roll for me" off, once
  if ([0, 1, 2].includes(d.human)) s.human = d.human;
  if (Number.isInteger(d.level)) s.level = Math.min(LEVELS.length - 1, Math.max(0, d.level));
  for (const k of ['cube', 'autoRoll', 'ladder', 'gradeAI', 'findYourself', 'speak', 'sound']) if (typeof d[k] === 'boolean') s[k] = d[k];
  if (Object.hasOwn(COACH_DEPTHS, d.coachDepth)) s.coachDepth = d.coachDepth;
  if (COACH_FOR.some(o => o.key === d.coachFor)) s.coachFor = d.coachFor;
  for (const k in s.show) if (d.show && typeof d.show[k] === 'boolean') s.show[k] = d.show[k];
  return s;
}

// The saved game, if there is one. A save that can't be read (cut short,
// from another version, edited by hand) is thrown away and said so: it never
// stops the page from starting.
function load() {
  let raw = null;
  try { raw = storage.getItem(STORE); } catch { /* storage unavailable */ }
  if (raw === null) return false;
  try {
    const d = JSON.parse(raw);
    // The settings first: they are kept even when the game beside them is broken.
    if (d && typeof d === 'object') settings = readSettings(d.settings);
    if (!d || typeof d.text !== 'string') throw new Error('not a saved game');
    const g = Game.fromText(d.text);
    let n = g.root;
    for (const i of Array.isArray(d.path) ? d.path : []) { if (!Number.isInteger(i) || !n.children[i]) break; n = n.children[i]; }
    g.goTo(n);
    g.root.scored = !!(d.scored ?? d.counted);   // counted: the name in saves from before the cube
    game = g;
    resumePaths = Array.isArray(d.steps) ? d.steps : null;
    overShown = game.isOver() ? game.current : null; // don't cheer again on reload
    live = false;
    return true;
  } catch {
    try { storage.removeItem(STORE); } catch { /* storage unavailable */ }
    flash('Your saved game could not be read, so a new one was started.');
    return false;
  }
}

function exportGame() {
  if (game.unsaved) { flash('This position was set up by hand and can\'t be saved as a game.'); return; }
  const name = c => !settings.human ? SIDE_NAME[c] : c === settings.human ? 'Human' : `${APP_NAME} ${level().name}`;
  const r = game.result(game.line().at(-1));
  const date = new Date().toISOString().slice(0, 10);
  const head = [`# ${APP_NAME} game, ${date}`, `# Side 1 (${SIDE_NAME[1].toLowerCase()}): ${name(1)}`, `# Side 2 (${SIDE_NAME[2].toLowerCase()}): ${name(2)}`];
  if (r) head.push(`# Result: side ${r.winner} wins ${plural(r.points, 'point')}`);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([`${head.join('\n')}\n${game.toText()}`], { type: 'text/plain' }));
  a.download = `${APP_NAME.toLowerCase()}-${date}.txt`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

function importGame(text) {
  try {
    const g = Game.fromText(text);
    cancelAI();
    coach.stop();
    clearCoachViews();
    resetCoachHeight();
    game = g;
    settings.human = 0;
    turn = null; turnNode = null; resumePaths = null; overShown = null; live = false;
    syncOptions();
    flash('Game loaded in study mode (you play both sides). Step through it with ◀ ▶ and watch the coach.');
    afterChange();
    return true;
  } catch (e) {
    flash(`Could not load that game: ${e.message}`, 'bad');
    return false;
  }
}

// ------------------------------------------------------------------ dialogs & controls

function openNewGame() {
  const dlg = $('#newGameDlg'), f = dlg.querySelector('form');
  f.elements.color.value = String(settings.human);
  f.elements.level.value = String(ladderLevel()); // a finished game moves the ladder
  f.elements.cube.checked = settings.cube;
  dlg.returnValue = ''; // Esc keeps the previous returnValue, which would re-run newGame()
  dlg.showModal();
}

function setupDialog() {
  $('#levelList').innerHTML = LEVELS.map((l, i) =>
    `<label class="level"><input type="radio" name="level" value="${i}"><span><b>${i + 1} · ${l.name}</b><small>${l.blurb}</small></span></label>`).join('');
  const dlg = $('#newGameDlg'), f = dlg.querySelector('form');
  dlg.addEventListener('close', () => {
    if (dlg.returnValue !== 'ok') return;
    settings.human = +f.elements.color.value;
    settings.level = +f.elements.level.value;
    settings.cube = f.elements.cube.checked;
    diceRand = undefined; aiRand = Math.random;
    syncOptions();
    newGame();
    focusBoard();
  });
}

function syncOptions() {
  $('#optLevel').value = String(settings.level);
  $('#optAutoRoll').checked = settings.autoRoll;
  $('#optLadder').checked = settings.ladder;
  $('#optCoach').value = settings.coachDepth;
  $('#optCoachFor').value = settings.coachFor;
  $('#optGradeAI').checked = settings.gradeAI;
  $('#optFindYourself').checked = settings.findYourself;
  $('#optSpeak').checked = settings.speak;
  $('#optSound').checked = settings.sound;
  $('#toggles').querySelectorAll('input').forEach(i => { i.checked = !!settings.show[i.dataset.key]; });
}

function setupControls() {
  $('#toggles').innerHTML = TOGGLES.map(([key, label, help, k]) =>
    `<label class="toggle"><input type="checkbox" data-key="${key}" aria-label="${label}" aria-keyshortcuts="${k}" aria-describedby="help-${key}"><span class="sw" aria-hidden="true"></span>` +
    `<span class="tl">${label} <kbd>${k}</kbd></span><small id="help-${key}">${help}</small></label>`).join('');
  $('#toggles').addEventListener('change', e => {
    const key = e.target.dataset.key;
    if (!key) return;
    settings.show[key] = e.target.checked;
    save(); render();
  });
  $('#optLevel').innerHTML = LEVELS.map((l, i) => `<option value="${i}">${i + 1} · ${l.name}</option>`).join('');
  $('#optLevel').onchange = e => { settings.level = +e.target.value; save(); render(); };
  $('#optAutoRoll').onchange = e => { settings.autoRoll = e.target.checked; afterChange(); };
  $('#optLadder').onchange = e => { settings.ladder = e.target.checked; save(); render(); };
  // Another depth: every position is read again.
  $('#optCoach').onchange = e => { settings.coachDepth = e.target.value; coach.forget(); save(); coach.schedule(); render(); };
  $('#optCoachFor').innerHTML = COACH_FOR.map(o => `<option value="${o.key}">${o.name}</option>`).join('');
  $('#optCoachFor').onchange = e => { settings.coachFor = e.target.value; save(); render(); };
  $('#optGradeAI').onchange = e => { settings.gradeAI = e.target.checked; save(); render(); };
  $('#optFindYourself').onchange = e => { settings.findYourself = e.target.checked; save(); render(); };

  // Pointing at (or tabbing to) a Try button previews the coach's play on the board.
  const tryOf = el => el && el.closest ? el.closest('[data-act=try]') : null;
  const peekFrom = btn => {
    const node = btn ? nodeById(+btn.dataset.id) : null;
    // A preview kept on by a first tap stays until it's ended (a tap elsewhere, a play, Esc):
    // pointing at or focusing anything else in the card doesn't change it.
    if (ending || (armed && node !== armed)) return;
    peekAt(node);
  };
  const fbox = $('#feedback');
  fbox.addEventListener('pointerover', e => peekFrom(tryOf(e.target)));
  fbox.addEventListener('pointerout', e => { if (!armed && !tryOf(e.relatedTarget)) peekFrom(null); });
  fbox.addEventListener('focusin', e => {
    peekFrom(tryOf(e.target));
    if (peek) announce(`Coach's choice: ${peek.text}.`);
  });
  fbox.addEventListener('focusout', e => { if (!armed && !tryOf(e.relatedTarget)) peekFrom(null); });
  // A tap outside the armed Try button ends its preview; one on the board plays nothing.
  document.addEventListener('keydown', () => { lastPointer = ''; }, true);
  document.addEventListener('pointerdown', e => {
    lastPointer = e.pointerType;
    swallowClick = false;
    if (!armed || (e.target.closest && e.target.closest('[data-act=try]'))) return;
    disarm();
    if (e.target.closest && e.target.closest('.board-svg')) swallowClick = true;
  }, true);
  // Hovering (or focusing) a point the coach names rings it on the board.
  const locate = slot => { if (slot !== locatePt) { locatePt = slot; renderBoard(); } };
  const ptOf = el => { const t = el && el.closest ? el.closest('[data-pt]') : null; return t ? slotOf(+t.dataset.side, +t.dataset.pt) : null; };
  for (const id of ['#feedback', '#hintBox', '#threatBox', '#review', '#scorePanel']) {
    const box = $(id);
    box.addEventListener('pointerover', e => locate(ptOf(e.target)));
    box.addEventListener('pointerout', e => { if (ptOf(e.relatedTarget) === null) locate(null); });
    box.addEventListener('focusin', e => locate(ptOf(e.target)));
    box.addEventListener('focusout', () => locate(null));
  }
  $('#optSound').onchange = e => { settings.sound = e.target.checked; setSoundEnabled(settings.sound); save(); if (settings.sound) checkerSound(); };
  $('#optSpeak').onchange = e => { settings.speak = e.target.checked; setSpeech(settings.speak); save(); announce(settings.speak ? 'Speech on.' : 'Speech off.'); };
  if (!speechAvailable()) { $('#optSpeak').disabled = true; $('#speakNote').hidden = false; }

  $('#dicePick').innerHTML = [0, 1].map(die => [1, 2, 3, 4, 5, 6].map(v =>
    `<button data-die="${die}" data-v="${v}" aria-label="${die ? 'Second' : 'First'} die ${v}">${v}</button>`).join('')).join('');
  $('#dicePick').onclick = e => {
    const b = e.target.closest && e.target.closest('[data-die]');
    if (!b) return;
    picked[+b.dataset.die] = +b.dataset.v;
    if (picked[0] && picked[1]) { const [a, c] = picked; picked = [0, 0]; if (roll(a, c)) { focusBoard(); return; } }
    renderNav();
  };

  // A keyboard user who pressed one of these keeps their place: the button may be disabled by it.
  const keep = fn => (...a) => { const r = fn(...a); if (r) focusBoard(); return r; };
  $('#btnRoll').onclick = keep(() => roll());
  $('#btnDouble').onclick = keep(double);
  $('#btnTake').onclick = () => answer(true);
  $('#btnPass').onclick = () => answer(false);
  // The offer can't be put away without an answer: Esc does nothing, and a
  // dialog the browser closes all the same comes back.
  $('#doubleDlg').addEventListener('cancel', e => e.preventDefault());
  $('#doubleDlg').addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k !== 't' && k !== 'p') return;
    e.preventDefault();
    if (!e.repeat) answer(k === 't');
  });
  $('#doubleDlg').addEventListener('close', () => syncDoubleDlg());
  $('#btnUndoStep').onclick = keep(undoStep);
  $('#btnUndo').onclick = keep(takeBack);
  $('#btnHint').onclick = toggleHint;
  $('#btnThreat').onclick = toggleThreat;
  $('#btnAI').onclick = () => aiMove(true);
  $('#btnResign').onclick = resign;
  $('#btnNew').onclick = openNewGame;
  $('#btnExport').onclick = exportGame;
  $('#btnImport').onclick = () => $('#fileInput').click();
  $('#btnResetScore').onclick = () => { resetScore(storage); score = { you: 0, ai: 0 }; render(); };
  $('#fileInput').onchange = async e => {
    const file = e.target.files[0];
    if (file) importGame(await file.text());
    e.target.value = '';
  };
  document.querySelectorAll('[data-nav]').forEach(btn => { btn.onclick = () => nav(btn.dataset.nav); });

  const toggleKey = Object.fromEntries(TOGGLES.map(([key, , , k]) => [k.toLowerCase(), key]));
  document.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    let onButton = false;
    if (e.target instanceof Element) {
      // Leave typing alone, but a focused toggle or select must not swallow the game shortcuts.
      if (e.target.closest('textarea, dialog, input:not([type=checkbox]):not([type=radio])')) return;
      if (e.target.closest('select')) return;   // its own keys, and typeahead
      onButton = !!e.target.closest('button, summary, a, input');
    }
    const k = e.key.toLowerCase();
    // A held key does not act again, the navigation keys included.
    if (e.repeat) { if (e.key === ' ' || e.key === 'Enter') e.preventDefault(); return; }
    if (e.key === 'ArrowLeft') nav('prev');
    else if (e.key === 'ArrowRight') nav('next');
    else if (e.key === 'Home') nav('first');
    else if (e.key === 'End') nav('last');
    else if (e.key === 'PageUp') nav('prev');
    else if (e.key === 'PageDown') nav('next');
    // Space on a focused button presses that button, not Roll as well.
    else if (e.key === ' ' && !onButton) { if (roll()) focusBoard(); }
    else if (e.key === 'Backspace') undoStep();
    else if (k === 's') { if (!$('#optSpeak').disabled) $('#optSpeak').click(); }
    else if (k === 'r') repeatLast();
    else if (k === 'd') { if (double()) focusBoard(); }
    else if (k === 'u') takeBack();   // deliberate, also while the AI is thinking: it cancels the AI and says where it went back to
    else if (k === 'h') toggleHint();
    else if (k === 'o') toggleThreat();
    else if (e.key === 'Escape') { if (turn && turn.selected !== null) announce('Selection cleared.'); if (turn) turn.selected = null; picked = [0, 0]; clearCoachViews(); render(); }
    else if (toggleKey[k]) {
      const key = toggleKey[k];
      settings.show[key] = !settings.show[key];
      syncOptions(); save(); render();
    } else return;
    e.preventDefault();
  });
}

// ------------------------------------------------------------------ boot

initAnnouncer($('#announcer'));
setupControls();
setupDialog();
score = loadScore(storage);
if (!load()) game = new Game({ cube: settings.cube });
setSoundEnabled(settings.sound);
setSpeech(settings.speak);
syncOptions();
afterChange();
kept(true);   // storage that keeps nothing (the stand-in in memory, or one that refuses writes) is said from the start

// Hooks for checks from the browser's console and from tests of the page.
window.gammon = {
  Engine, EnginePool,
  // The page's storage (session.js safeStorage). A test makes a write fail by replacing its setItem.
  get storage() { return storage; },
  get game() { return game; },
  get settings() { return settings; },
  get fast() { return fast; },
  set fast(on) { fast = !!on; },
  state() {
    const node = game.current;
    return {
      phase: node.phase, turn: node.pos.turn,
      dice: node.phase === 'play' ? node.dice.slice() : null,
      // The dice drawn on the board and whose half they are on: the last roll stays up until the next.
      shownDice: (d => d && { side: d.side, dice: d.dice.slice() })(shownDice()),
      // The player's own turn in progress; the AI's checkers on their way are not in it.
      steps: turn && turnNode === node && turn.steps.length ? formatPlay(turn.steps) : '',
      canRoll: canRoll(node), canDouble: canDouble(node), canDone: canDone(),
      // The dice are in the air (the roll is not on the record until they settle), and the slots ringed as able to move.
      rolling: !!rolling, movable: movableSlots(node),
      // The cube (null without it), and whether the player has a double to take or pass.
      cube: game.cubeOn ? { ...node.pos.cube } : null, mustAnswer: mustAnswer(node),
      aiThinking: !!aiNode,
      coachBusy: coach.busy, coachOff, notSaved,
      // What the coach is showing on request: the hint, their idea, and the Try preview (kept on by a first tap: armed).
      hint: hintOn, threat: threat === node, preview: { on: !!peek, armed: !!armed },
      over: game.isOver(node), result: game.result(node), score: { ...score },
    };
  },
  // seed: the same dice and the same AI choices every time.
  newGame({ seed, ...opts } = {}) {
    for (const k of ['human', 'level', 'cube']) if (opts[k] != null) settings[k] = opts[k];
    diceRand = seed == null ? undefined : rng(seed);
    aiRand = seed == null ? Math.random : rng(seed ^ 0x5bd1e995);
    syncOptions();
    newGame();
  },
  // For tests: a game that starts from a position, the side `turn` about to roll. pts1, pts2: each side's
  // 25 counts in its own numbering (index 0 its 1-point, 24 the bar). cube: false (none), or { value, owner }.
  // Such a game is not saved (the game record can only be read back from the usual start).
  setPosition({ pts1, pts2, turn: side = 1, cube = true, human, level: lv, seed } = {}) {
    if (human != null) settings.human = human;
    if (lv != null) settings.level = lv;
    diceRand = seed == null ? undefined : rng(seed);
    aiRand = seed == null ? Math.random : rng(seed ^ 0x5bd1e995);
    const g = new Game({ cube: cube !== false }), pos = new Position();
    pos.pts[1].set(pts1); pos.pts[2].set(pts2);
    pos.turn = side;
    if (cube && typeof cube === 'object') pos.cube = { value: cube.value || 1, owner: cube.owner || 0 };
    g.root.pos = pos; g.root.phase = 'roll';
    g.unsaved = true;
    syncOptions();
    newGame(g);
  },
  roll,
  // "24/18 13/10": makes the play on the board and ends the turn at once.
  play(text) {
    const node = game.current;
    if (aiNode || !turn || turnNode !== node) return false;
    const p = parsePlay(text, node.pos, node.dice);
    if (!p || !turn.resume([p.steps]) || !turn.complete) { render(); return false; }
    return done();
  },
  // For tests, read only: the legal plays of the roll on the board, for the side to move ([] without one).
  // slots: each step as [from, to] in slots, a click on each; after: what state().steps reads once each step is made.
  legal() {
    const node = game.current;
    if (node.phase !== 'play') return [];
    const side = node.pos.turn;
    return legalPlays(node.pos, node.dice).map(p => ({
      text: formatPlay(p.steps),
      slots: p.steps.map(s => [slotOf(side, s.from), slotOf(side, s.to)]),
      after: p.steps.map((s, i) => formatPlay(p.steps.slice(0, i + 1))),
    }));
  },
  // With a slot (0-23, 'bar1', 'off2'…): one click on the board. Without: whatever is waiting on a timer happens now.
  step(slot) { if (slot === undefined) runTimers(); else onPoint(slot); },
  // done(): the complete turn on the board is made now, without the page's pause (false when it is not complete).
  undoStep, done: () => done(), takeBack, double, take: () => answer(true), pass: () => answer(false), resign,
  // settle(): the game has nothing more to do by itself. settle({ coach: true }): and the coach has read everything.
  settle, goTo, nav, importGame, aiMove,
  get coachBusy() { return coach.busy; },
  // A grade the page shows: of the play on the board, else of the latest graded play in the coach's card (the player's last decision), else null.
  grade() { const cur = game.current, n = cur.grade && isGraded(cur) ? cur : feedbackNode(); return n ? n.grade : null; },
  // The same for a cube decision (a double, a take, a pass, a roll that missed a double): the latest in the coach's card.
  cubeGrade() { const n = cubeFeedbackNode(); return n ? n.cubeGrade : null; },
  // The Hint button; returns the plays it shows (before a roll with the cube in reach: what to do with the cube). Their idea.
  // Try it instead (tryCube: for a cube decision) and Back to my move, for the play or the cube decision in the coach's card.
  hint: toggleHint, theirIdea: toggleThreat,
  tryInstead: () => tryInstead(), tryCube: () => tryCube(), backToMine: () => backToMine(),
  render, sounds: SOUNDS, playSound, ZZFXSound,
};
