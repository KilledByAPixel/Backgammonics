// Page controller: wires the game record, the turn in progress, the opponent
// engine and the board view together. The coach (grades, hints) and the
// doubling cube are added by later tasks.
import { APP_NAME } from './name.js';
import { legalPlays, applySteps, formatPlay, parsePlay } from './board.js';
import { Game } from './game.js';
import { Turn } from './turn.js';
import { loadScore, addResult, saveScore, resetScore } from './session.js';
import { Engine, EnginePool } from './engine-client.js';
import { LEVELS, levelSearch, pickLevelPlay, nextLevel } from './levels.js';
import { rng, rollDice, openingRoll } from './dice.js';
import { BoardView, slotOf, pointOf } from './view.js';
import { initAnnouncer, announce, speak, hush, setSpeech, repeatLast, speechAvailable } from './announce.js';
import { renderGraph } from './graph.js';
import { checkerSound, playSound, setSoundEnabled, SOUNDS, ZZFXSound } from './sound.js';

const $ = s => document.querySelector(s);
const STORE = 'backgammon.v1';

document.title = `${APP_NAME} · Learn backgammon`;

const TOGGLES = [
  ['pips', 'Pip counts', 'How far each side still has to travel, beside the tray.', 'P'],
  ['numbers', 'Point numbers', 'The points numbered from the side to move, as plays are written.', 'N'],
  ['targets', 'Destinations', 'Rings where the checker you picked up can land.', 'D'],
  ['last', 'Last play', 'Arrows along the play just made.', 'L'],
];

const DEFAULTS = {
  human: 1,                  // 1 or 2 against the AI; 0 = study mode (you play both sides)
  level: 2,
  cube: true,                // kept for Task 21; no game uses the cube yet (see newGame)
  autoRoll: true,            // "Roll for me": your dice roll by themselves when you can't double
  ladder: true,              // after each game against the AI, move its level up for a win, down for a loss
  speak: false,
  sound: true,
  show: { pips: true, numbers: true, targets: true, last: true },
};

// How long things take, in ms; all 0 with ?fast in the address (for tests).
const PACE = { roll: 400, pass: 1200, aiRoll: 450, aiStep: 420 };
let fast = new URLSearchParams(location.search).has('fast');

let settings = structuredClone(DEFAULTS);
let game = null;
let turn = null, turnNode = null;   // the play being made on the board, and the roll node it belongs to
let resumePaths = null;      // a saved, unfinished turn to put back on the board
let live = true;             // the game is being played on (not stepped through): rolls and the AI go ahead off the end of a line too
let diceRand, aiRand = Math.random; // seeded by newGame({ seed }) for repeatable tests
let score = { you: 0, ai: 0 };
let counted = false;         // this game's result is in the score
let flashMsg = null, flashTimer = 0;
let aiNode = null, aiToken = 0;     // the node the AI is acting on, from its roll to its last checker
let aiTimer = null;          // the pause the AI is in
let anim = null;             // { node, steps, animate }: the AI's play as far as it has been shown
let flowTimer = null;        // the roll or pass that happens by itself
let picked = [0, 0];         // study mode: the dice chosen by hand so far
let coachOff = false;        // the engine's data didn't load: it plays by pip count
let overShown = null;        // the finished position whose result was announced

const opponent = new Engine('opponent');
Engine.onError = (name, msg) => flash(`The ${name} engine stopped working (${msg}). Press "AI move" to try again, or reload the page.`, 'bad');
// Every worker reports the same failed download: say it once.
Engine.onWarning = () => { if (!coachOff) { coachOff = true; if (game) renderCoach(); } };
const view = new BoardView($('#board'), { onPoint, onCursor });

// ------------------------------------------------------------------ helpers

// The two sides by the colour of their checkers (view.js LOOK: side 1 light, side 2 dark).
const SIDE_NAME = { 1: 'Light', 2: 'Dark' };
const aiSide = () => settings.human ? 3 - settings.human : 0;
const humanActs = side => !settings.human || side === settings.human;
const level = () => LEVELS[settings.level];
const aiLabel = () => `AI (${level().name})`;
const who = c => !settings.human ? SIDE_NAME[c] : c === settings.human ? 'You' : 'AI';
const plural = (n, w) => `${n} ${n === 1 ? w : w + 's'}`;
const diceText = d => `${d[0]}-${d[1]}`;
const engineJob = node => ({ pts1: [...node.pos.pts[1]], pts2: [...node.pos.pts[2]], turn: node.pos.turn, cube: { ...node.pos.cube }, dice: node.dice });

// The AI acts here by itself: its roll or its play, at the end of a line or
// while the game is being played on.
function isAITurn(node = game.current) {
  const ai = aiSide();
  return !!ai && (node.phase === 'roll' || node.phase === 'play') && node.pos.turn === ai && (live || !node.children.length);
}

function flash(text, kind = '') {
  flashMsg = { text, kind };
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => { flashMsg = null; renderStatus(); }, 5000);
  if (game) renderStatus();
  speak(text);
}

// What a node did, for the move label and the variation chips.
function nodeText(n, short = false) {
  const name = short ? '' : `${who(n.side)} `;
  if (n.kind === 'roll') return short ? diceText(n.dice) : `${name}rolled ${diceText(n.dice)}`;
  if (n.kind === 'play') return `${name}${short ? '' : diceText(n.dice) + ': '}${formatPlay(n.steps)}`;
  return name + { double: 'doubled', take: 'took', pass: 'passed', resign: 'resigned' }[n.kind];
}

// ------------------------------------------------------------------ timers

// Everything the page does by itself after a pause goes through later(), so
// tests can wait for it (gammon.settle) or run it now (gammon.step). With ?fast
// nothing waits on the clock: a hidden pane throttles its timers.
const pending = new Set();
let waiters = [];

function later(fn, ms) {
  const t = { id: 0 };
  t.run = () => { if (pending.delete(t)) { clearTimeout(t.id); fn(); idleCheck(); } };
  pending.add(t);
  if (fast || ms <= 0) Promise.resolve().then(t.run); else t.id = setTimeout(t.run, ms);
  return t;
}
function drop(t) { if (t && pending.delete(t)) clearTimeout(t.id); }
function runTimers() { for (const t of [...pending]) t.run(); }

const busy = () => pending.size > 0 || !!aiNode;
// Lets go of settle() once no AI search, AI animation, roll or pass is on its way.
function idleCheck() {
  if (busy() || !waiters.length) return;
  const w = waiters;
  waiters = [];
  for (const done of w) done();
}
function settle() { return new Promise(done => { waiters.push(done); idleCheck(); }); }

// ------------------------------------------------------------------ game flow

function newGame() {
  cancelAI();
  // The cube setting is kept, but until the cube task (Task 21) switches it on
  // every game is played without it: there is no way yet to double or to answer.
  game = new Game({ cube: false });
  turn = null; turnNode = null; resumePaths = null; overShown = null; counted = false; live = true;
  flashMsg = null;
  afterChange();
}

function afterChange() {
  if (aiNode && game.current !== aiNode) cancelAI();
  syncTurn();
  save();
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
// nothing to decide before it, or the pass when a roll can't be played.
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
    announce(`${who(node.pos.turn)} rolled ${diceText(node.dice)}. No legal move.`);
    flowTimer = later(() => { flowTimer = null; if (game.current === node && turnNode === node) commitPlay([]); }, PACE.pass);
  }
}

function canRoll(node = game.current) {
  if (aiNode) return false;
  return node.phase === 'opening' || (node.phase === 'roll' && humanActs(node.pos.turn));
}
const canDouble = (node = game.current) => !aiNode && game.canDouble(node) && humanActs(node.pos.turn);
const canDone = () => !aiNode && !!turn && turnNode === game.current && turn.complete;

// Dice already rolled here are rolled again: taking back never gives new dice.
function replayDice(node) {
  const c = node.lastChild && node.lastChild.kind === 'roll' ? node.lastChild : node.children.find(n => n.kind === 'roll');
  return c ? c.dice : null;
}
const freshDice = node => replayDice(node) || (node.phase === 'opening' ? openingRoll(diceRand) : rollDice(diceRand));

function sayRoll(node) {
  const d = node.dice, c = node.side;
  if (node.parent.phase === 'opening') announce(`Opening roll ${diceText(d)}. ${who(c)} ${c === settings.human ? 'start' : 'starts'}.`);
  else announce(`${who(c)} rolled ${diceText(d)}.`);
}

// The player's roll. With two numbers the dice are set (study mode, tests).
// auto: the page rolled for the player ("Roll for me"), who has done nothing:
// what is being said or shown (a discarded save, say) stays.
function roll(d1, d2, auto = false) {
  const node = game.current;
  if (!canRoll(node)) return false;
  const set = d1 != null && d2 != null;
  const next = game.roll(set ? [d1, d2] : freshDice(node));
  if (!next) {
    flash(node.phase === 'opening' && d1 === d2 ? 'The opening roll can\'t be a double: each side rolls one die and the higher one starts.' : 'Each die is a number from 1 to 6.', 'bad');
    return false;
  }
  if (!auto) { hush(); flashMsg = null; }   // the player has moved on: the line says what the roll means
  live = true;
  picked = [0, 0];
  playSound('dice');
  sayRoll(next);
  afterChange();
  return true;
}

// Ends a turn with the play made: the player's Done, the AI's last checker, or a pass.
function commitPlay(steps) {
  const node = game.current;
  const next = game.play(steps);
  if (!next) return false;
  live = true;
  announce(steps.length ? `${who(node.pos.turn)} played ${formatPlay(steps)}.` : `${who(node.pos.turn)} could not move.`);
  afterChange();
  if (game.isOver()) gameOver();
  return true;
}

function done() {
  if (!canDone()) return false;
  hush();
  flashMsg = null;
  return commitPlay(turn.steps);
}

// A click on the board: picks a checker up, puts it down, or moves it.
function onPoint(slot) {
  if (aiNode) return;        // the AI's turn, from its roll to its last checker: clicks do nothing
  const node = game.current;
  if (!turn || turnNode !== node) {
    if (canRoll(node)) flash('Roll the dice first.');
    else if (node.phase === 'play') flash('It\'s the AI\'s turn in this position. Press "AI move" to let it play, or step forward.');
    return;
  }
  const side = node.pos.turn, before = turn.steps.length;
  const r = turn.click(pointOf(side, slot));
  if (r === 'moved') {
    hush();
    checkerSound(turn.steps.slice(before).some(s => s.hit));
    save();
  } else if (r === 'none' && !turn.complete && typeof slot === 'number' && node.pos.pts[side][pointOf(side, slot)]) playSound('illegal');
  render();
}

// The keyboard cursor moved: say what's there.
function onCursor(slot) {
  const pos = shown().pos, point = typeof slot === 'number';
  const side = !point ? +slot.slice(-1) : BoardView.on(pos, slot, 1) ? 1 : BoardView.on(pos, slot, 2) ? 2 : 0;
  const n = side ? BoardView.on(pos, slot, side) : 0;
  const owner = !side ? '' : !settings.human ? SIDE_NAME[side].toLowerCase() : side === settings.human ? 'yours' : 'the AI\'s';
  const where = point ? `Point ${pos.turn === 1 ? slot + 1 : 24 - slot}` : slot.startsWith('bar') ? 'The bar' : 'Borne off';
  announce(`${where}: ${n ? `${plural(n, 'checker')}, ${owner}` : point ? 'empty' : `none, ${owner}`}.`, { cursor: true });
}

function undoStep() {
  if (aiNode || !turn || turnNode !== game.current || turn.forced || !turn.steps.length) return false;
  turn.undo();
  playSound('undo');
  save(); render();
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
    playSound('undo');
    save(); render();
    return true;
  }
  const target = takeBackTarget();
  if (!target) return false;
  cancelAI();
  playSound('undo');
  game.goTo(target);
  overShown = null; live = true;
  announce(`Back to ${nodeText(target)}.`);
  afterChange();
  return true;
}

function resign() {
  if (game.isOver()) return false;
  if (!settings.human) { flash('In study mode there is no opponent to resign to.'); return false; }
  cancelAI();
  if (!game.resign(settings.human)) { afterChange(); return false; }
  live = true;
  afterChange();
  gameOver();
  return true;
}

// The cube's three moves. Task 21 gives them buttons and teaches the AI to
// use them; until then no game is made with the cube, so these act only in a
// loaded game that has it.
function double() {
  if (!canDouble() || !game.double()) return false;
  live = true;
  afterChange();
  return true;
}
function answer(take) {
  const node = game.current;
  if (aiNode || node.phase !== 'answer' || !humanActs(3 - node.pos.turn)) return false;
  if (take) game.take(); else game.pass();
  live = true;
  afterChange();
  if (game.isOver()) gameOver();
  return true;
}

// ------------------------------------------------------------------ AI opponent

function cancelAI() {
  aiToken++;
  drop(aiTimer); aiTimer = null;
  anim = null;
  if (aiNode) { opponent.cancel(); aiNode = null; }
}

// A pause in the AI's turn. Cancelling drops it, and the turn never resumes.
const aiWait = ms => new Promise(go => { aiTimer = later(() => { aiTimer = null; go(); }, ms); });

// The AI's whole turn: its roll, its read of the position, and its checkers
// moved one at a time. Every pause and the search can be overtaken by a
// take-back, a new game, a step through the game or a load: each one changes
// aiToken, and whatever comes back for an older token is dropped.
// force: play even when it isn't the AI's turn (the "AI move" button).
async function aiMove(force = false) {
  let node = game.current;
  if (aiNode || (node.phase !== 'roll' && node.phase !== 'play')) return;
  if (!force && !isAITurn(node)) return;
  const token = ++aiToken, lv = level(), side = node.pos.turn;
  aiNode = node;
  turn = null; turnNode = null;
  render();
  if (node.phase === 'roll') {
    await aiWait(PACE.aiRoll);
    if (token !== aiToken) return;
    node = aiNode = game.roll(freshDice(node));
    live = true;
    playSound('dice');
    sayRoll(node);
    save(); render();
  }
  const results = await opponent.search(engineJob(node), { ...levelSearch(lv), reportMs: 0 });
  if (token !== aiToken) return;
  // The engine failed (Engine.onError has said so). Not afterChange: it would only try again.
  if (!results) { aiNode = null; syncTurn(); render(); idleCheck(); return; }
  if (results.fallback && !coachOff) { coachOff = true; renderCoach(); }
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
    flash(`${who(side)} rolled ${diceText(node.dice)}: no legal move.`);
    await aiWait(PACE.pass);
    if (token !== aiToken) return;
  }
  anim = null; aiNode = null;
  commitPlay(steps);
}

// ------------------------------------------------------------------ game over

function gameOver() {
  const node = game.current, r = game.result(node);
  if (!r || overShown === node) return;
  overShown = node;
  // A game counts once, however it is taken back and finished again.
  if (settings.human && !counted) {
    counted = true;
    score = addResult(score, r, settings.human);
    saveScore(localStorage, score);
  }
  announce(`Game over. ${resultText(r)} ${ladderSentence()}`.trim());
  playSound(settings.human && r.winner !== settings.human ? 'lose' : 'win');
  save(); render();
  $('#scorePanel').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); // stacked below the board on phones
}

function resultText(r) {
  const name = !settings.human ? `${SIDE_NAME[r.winner]} wins` : r.winner === settings.human ? 'You win' : 'The AI wins';
  const how = r.how === 'resign' ? ' by resignation' : r.how === 'pass' ? ': the double was passed' : r.mult === 3 ? ' a backgammon' : r.mult === 2 ? ' a gammon' : '';
  return `${name}${how}, ${plural(r.points, 'point')}.`;
}

// The finished game's result for the player: 1 won, -1 lost, null when
// there's no finished game against the AI (still playing, study mode).
function gameOutcome() {
  if (!settings.human) return null;
  const r = game.result(game.line().at(-1));
  return !r ? null : r.winner === settings.human ? 1 : -1;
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

function goTo(node) {
  cancelAI();
  game.goTo(node);
  live = false;
  announce(node.parent ? nodeText(node) + '.' : 'The start of the game.');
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

// Replaces an element's HTML only when it changed, so a redraw doesn't
// rebuild buttons under the pointer (and take their focus).
function setHTML(el, html) {
  if (el._html === html) return;
  el._html = html;
  el.innerHTML = html;
}

function render() {
  renderBoard();
  renderPlayers();
  renderCoach();
  renderScorePanel();
  renderNav();
  renderStatus();
  renderGraph($('#graph'), game.line(), game.current, goTo);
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
// which stays up on its own side's half until the next side rolls.
function shownDice() {
  const { node, steps } = shown();
  if (node.phase === 'play') return { side: node.pos.turn, dice: node.dice, used: usedDice(node.dice, steps || []) };
  if (node.kind === 'play') return { side: node.side, dice: node.dice, used: usedDice(node.dice, node.steps) };
  return null;
}

function renderBoard() {
  const { node, steps, pos } = shown(), sh = settings.show, side = node.pos.turn;
  const s = { pos, bottom: settings.human || 1, numbers: sh.numbers, pips: sh.pips, dice: null };
  const d = shownDice();
  if (d) { s.dice = d.dice; s.used = d.used; s.diceSide = d.side; }
  if (game.cubeOn) s.cube = { ...node.pos.cube, offered: node.phase === 'answer' };
  if (anim && anim.node === node) s.animate = anim.animate;
  else if (turn && turnNode === node && !aiNode) {
    if (turn.selected !== null) s.selected = slotOf(side, turn.selected);
    if (sh.targets) s.targets = turn.targets().map(t => slotOf(side, t));
  }
  // The play that led here, until a checker moves.
  const arrows = n => n.steps.map(st => ({ fromSlot: slotOf(n.side, st.from), toSlot: slotOf(n.side, st.to), side: n.side }));
  if (sh.last && !(steps && steps.length)) {
    const p = node.kind === 'play' ? node : node.kind === 'roll' && node.parent.kind === 'play' ? node.parent : null;
    if (p) s.last = arrows(p);
  } else if (sh.last && turn && turnNode === node && turn.forced) s.last = arrows({ steps, side });
  view.render(s);
}

function renderPlayers() {
  const { node, pos } = shown(), over = game.isOver(node);
  for (const c of [1, 2]) {
    const el = $('#p' + c);
    el.querySelector('.pname').textContent = !settings.human ? SIDE_NAME[c] : c === settings.human ? 'You' : aiLabel();
    el.querySelector('.count').textContent = pos.pips(c);
    el.querySelector('.mob').textContent = `${pos.off(c)} off`;
    el.classList.toggle('turn', !over && node.phase !== 'opening' && node.pos.turn === c);
    el.classList.toggle('thinking', !!aiNode && aiNode.pos.turn === c);
  }
  const sc = $('#score');
  sc.hidden = !settings.human;
  sc.textContent = `You ${score.you} · AI ${score.ai}`;
}

function openingTip() {
  if (!settings.human) return 'Study mode: you play both sides, and you can set the dice by hand. Step through the game with ◀ ▶.';
  return `You play the ${SIDE_NAME[settings.human].toLowerCase()} checkers, towards the bottom right. Click a checker to pick it up and a ringed point to put it down; a checker with only one place to go moves at once. Press <b>Done</b> (<kbd>Enter</kbd>) to finish your turn, <kbd>Backspace</kbd> to put a checker back, and <kbd>U</kbd> to take a whole turn back.`;
}

// The coach's card. Until the coach tasks fill it, a tip, and one line when
// the engine's data could not be loaded.
function renderCoach() {
  $('#coachStatus').textContent = coachOff ? 'off' : '';
  const note = $('#coachNote');
  note.hidden = !coachOff;
  note.textContent = coachOff ? 'The coach is off: its data could not be loaded.' : '';
  setHTML($('#feedback'), `<p class="tip">${openingTip()}</p>`);
}

function renderScorePanel() {
  const el = $('#scorePanel');
  const r = game.result(game.current);
  if (!r) { el.hidden = true; return; }
  el.hidden = false;
  const next = ladderSentence();
  setHTML(el, `<h2>Game over</h2><p class="big">${resultText(r)}${settings.human && r.winner === settings.human ? ' 🎉' : ''}</p>` +
    (settings.human ? `<p class="muted">The score so far: You ${score.you} · AI ${score.ai}</p>` : '') +
    (next ? `<p class="advice">${next}</p>` : '') +
    '<div class="fb-actions"><button data-act="review">Review the game</button><button data-act="new" class="primary">New game</button></div>');
  el.onclick = e => {
    const act = e.target.dataset && e.target.dataset.act;
    if (act === 'review') { goTo(game.root); flash('Review: step through the game with ◀ ▶, or click the graph.'); }
    if (act === 'new') openNewGame();
  };
}

function renderNav() {
  const node = game.current;
  let turns = 0;
  for (let n = node; n.parent; n = n.parent) if (n.kind === 'roll') turns++;
  $('#moveLabel').textContent = node.parent ? `Turn ${turns} · ${nodeText(node)}` : 'Start';
  $('[data-nav=first]').disabled = $('[data-nav=prev]').disabled = !node.parent;
  $('[data-nav=next]').disabled = $('[data-nav=last]').disabled = !node.children.length;
  const mine = !aiNode && !!turn && turnNode === node;
  $('#btnRoll').disabled = !canRoll(node);
  $('#btnDone').disabled = !canDone();
  $('#btnUndoStep').disabled = !mine || turn.forced || !turn.steps.length;
  $('#btnUndo').disabled = !(mine && !turn.forced && turn.steps.length) && !takeBackTarget();
  $('#btnAI').disabled = !!aiNode || (node.phase !== 'roll' && node.phase !== 'play');
  $('#btnResign').disabled = game.isOver(node) || !settings.human || node.phase === 'opening';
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

function renderStatus() {
  const el = $('#message');
  let text = '', kind = '';
  const node = game.current, c = node.pos.turn, mine = !!turn && turnNode === node;
  const name = !settings.human ? SIDE_NAME[c] : c === settings.human ? 'You' : 'AI';
  const yours = !!settings.human && c === settings.human;
  if (flashMsg) { text = flashMsg.text; kind = flashMsg.kind; }
  else if (aiNode) text = aiNode.pos.turn === settings.human || !settings.human ? 'The AI is choosing a play…' : `${aiLabel()} is ${aiNode.phase === 'roll' ? 'rolling' : 'thinking'}…`;
  else if (game.isOver(node)) text = `Game over. ${resultText(game.result(node))}`;
  else {
    // Short, so the line never wraps further and moves the controls below it.
    const earlier = node.children.length ? 'Earlier position · ' : '';
    if (node.phase === 'opening') text = 'Roll to see who starts.';
    else if (node.phase === 'roll') text = yours ? 'Your roll.' : `${name} to roll.`;
    else if (node.phase === 'answer') text = `${who(c)} doubled. ${who(3 - c)} to take or pass.`;
    else if (!mine) text = `${name} to play ${diceText(node.dice)}.`;
    else if (turn.forced && !turn.steps.length) text = `${name} rolled ${diceText(node.dice)}: no legal move.`;
    else if (turn.forced) text = `${name} rolled ${diceText(node.dice)}: only one legal play. Press Done.`;
    else if (turn.complete) text = `${formatPlay(turn.steps)}. Press Done, or Undo move to change it.`;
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
  let data;
  // A game that can't be written down is a defect, not a full disk: say so.
  try {
    const steps = turn && turnNode === game.current && !turn.forced ? turn.paths : [];
    data = JSON.stringify({ settings, text: game.toText(), path: pathOf(game.current), steps, counted });
  } catch (e) {
    console.warn('The game could not be saved', e);
    return;
  }
  try { localStorage.setItem(STORE, data); } catch { /* storage unavailable or full */ }
}

// Saved settings, each one checked: anything odd falls back to its default.
function readSettings(d) {
  const s = structuredClone(DEFAULTS);
  if (!d || typeof d !== 'object') return s;
  if ([0, 1, 2].includes(d.human)) s.human = d.human;
  if (Number.isInteger(d.level)) s.level = Math.min(LEVELS.length - 1, Math.max(0, d.level));
  for (const k of ['cube', 'autoRoll', 'ladder', 'speak', 'sound']) if (typeof d[k] === 'boolean') s[k] = d[k];
  for (const k in s.show) if (d.show && typeof d.show[k] === 'boolean') s.show[k] = d.show[k];
  return s;
}

// The saved game, if there is one. A save that can't be read (cut short,
// from another version, edited by hand) is thrown away and said so: it never
// stops the page from starting.
function load() {
  let raw = null;
  try { raw = localStorage.getItem(STORE); } catch { /* storage unavailable */ }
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
    game = g;
    resumePaths = Array.isArray(d.steps) ? d.steps : null;
    counted = !!d.counted;
    overShown = game.isOver() ? game.current : null; // don't cheer again on reload
    live = false;
    return true;
  } catch {
    try { localStorage.removeItem(STORE); } catch { /* storage unavailable */ }
    flash('Your saved game could not be read, so a new one was started.');
    return false;
  }
}

function exportGame() {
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
    game = g;
    settings.human = 0;
    turn = null; turnNode = null; resumePaths = null; overShown = null; counted = true; live = false;
    syncOptions();
    flash('Game loaded in study mode (you play both sides). Step through it with ◀ ▶.');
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
  });
}

function syncOptions() {
  $('#optLevel').value = String(settings.level);
  $('#optAutoRoll').checked = settings.autoRoll;
  $('#optLadder').checked = settings.ladder;
  $('#optSpeak').checked = settings.speak;
  $('#optSound').checked = settings.sound;
  $('#toggles').querySelectorAll('input').forEach(i => { i.checked = !!settings.show[i.dataset.key]; });
}

function setupControls() {
  $('#toggles').innerHTML = TOGGLES.map(([key, label, help, k]) =>
    `<label class="toggle"><input type="checkbox" data-key="${key}"><span class="sw" aria-hidden="true"></span>` +
    `<span class="tl">${label} <kbd>${k}</kbd></span><small>${help}</small></label>`).join('');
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
  $('#optSound').onchange = e => { settings.sound = e.target.checked; setSoundEnabled(settings.sound); save(); if (settings.sound) checkerSound(); };
  $('#optSpeak').onchange = e => { settings.speak = e.target.checked; setSpeech(settings.speak); save(); announce(settings.speak ? 'Speech on.' : 'Speech off.'); };
  if (!speechAvailable()) { $('#optSpeak').disabled = true; $('#speakNote').hidden = false; }

  $('#dicePick').innerHTML = [0, 1].map(die => [1, 2, 3, 4, 5, 6].map(v =>
    `<button data-die="${die}" data-v="${v}" aria-label="${die ? 'Second' : 'First'} die ${v}">${v}</button>`).join('')).join('');
  $('#dicePick').onclick = e => {
    const b = e.target.closest && e.target.closest('[data-die]');
    if (!b) return;
    picked[+b.dataset.die] = +b.dataset.v;
    if (picked[0] && picked[1]) { const [a, c] = picked; picked = [0, 0]; if (roll(a, c)) return; }
    renderNav();
  };

  $('#btnRoll').onclick = () => roll();
  $('#btnDone').onclick = done;
  $('#btnUndoStep').onclick = undoStep;
  $('#btnUndo').onclick = takeBack;
  $('#btnAI').onclick = () => aiMove(true);
  $('#btnResign').onclick = resign;
  $('#btnNew').onclick = openNewGame;
  $('#btnExport').onclick = exportGame;
  $('#btnImport').onclick = () => $('#fileInput').click();
  $('#btnResetScore').onclick = () => { resetScore(localStorage); score = { you: 0, ai: 0 }; render(); };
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
      if (e.target.closest('select') && /^(Arrow|Home|End|Enter| )/.test(e.key)) return;
      onButton = !!e.target.closest('button, summary, a, input');
    }
    const k = e.key.toLowerCase();
    if (e.key === 'ArrowLeft') nav('prev');
    else if (e.key === 'ArrowRight') nav('next');
    else if (e.key === 'Home') nav('first');
    else if (e.key === 'End') nav('last');
    else if (e.key === 'PageUp') nav('prev');
    else if (e.key === 'PageDown') nav('next');
    // Space and Enter on a focused button press that button, not Roll or Done as well.
    else if (e.key === ' ' && !onButton) roll();
    else if (e.key === 'Enter' && !onButton) done();
    else if (e.key === 'Backspace') undoStep();
    else if (k === 's') { if (!$('#optSpeak').disabled) $('#optSpeak').click(); }
    else if (k === 'r') repeatLast();
    else if (k === 'u') takeBack();
    else if (e.key === 'Escape') { if (turn) turn.selected = null; picked = [0, 0]; render(); }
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
score = loadScore(localStorage);
if (!load()) game = new Game({ cube: false }); // no cube yet: see newGame
setSoundEnabled(settings.sound);
setSpeech(settings.speak);
syncOptions();
afterChange();

// Hooks for checks from the browser's console and from tests of the page.
window.gammon = {
  Engine, EnginePool,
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
      aiThinking: !!aiNode,
      coachBusy: false,      // no coach engines yet (Milestone 3)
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
  roll,
  // "24/18 13/10": makes the play on the board and presses Done.
  play(text) {
    const node = game.current;
    if (aiNode || !turn || turnNode !== node) return false;
    const p = parsePlay(text, node.pos, node.dice);
    if (!p || !turn.resume([p.steps]) || !turn.complete) { render(); return false; }
    return done();
  },
  // With a slot (0-23, 'bar1', 'off2'…): one click on the board. Without: whatever is waiting on a timer happens now.
  step(slot) { if (slot === undefined) runTimers(); else onPoint(slot); },
  undoStep, done, takeBack, double, take: () => answer(true), pass: () => answer(false), resign,
  settle, goTo, nav, importGame, aiMove,
  render, sounds: SOUNDS, playSound, ZZFXSound,
};
