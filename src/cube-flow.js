// The doubling cube on the page, the parts with no DOM: what the AI does with
// the cube from a read of the position, what it did the last time it was
// here, the words of the offer, the score counting each game once, and
// which cube decision of the game the coach grades from which read.
import { levelDoubles, levelTakes } from './levels.js';
import { addResult } from './session.js';

// Whether the AI doubles. read: the cubeful read of the position before its
// roll, at its level's plies (engine.js analyze, opts.cubeful). Without a read
// or a cube decision in it, it rolls.
export function aiDoubles(read, level, rand = Math.random) {
  return !!(read && read.cube) && levelDoubles(read.cube, level, rand);
}

// Whether the AI takes a double. read: the cubeful read of the position
// before the double, seen from the doubler (what levelTakes expects: the
// doubler's dt). Without one it takes: a game is not given up on no evidence.
export function aiTakes(read, level, rand = Math.random) {
  return !(read && read.cube) || levelTakes(read.cube, level, rand);
}

// What was done at a node the game has been through before: the branch it
// remembers. A take-back and the same play again gets the same dice
// (app.js replayDice), and the same cube action from the AI.
const went = node => node.lastChild || node.children[0] || null;
// Before a roll: true (it doubled), false (it rolled), or null (neither yet: nothing, or a resignation).
export function doubledBefore(node) {
  const c = went(node);
  return !c ? null : c.kind === 'double' ? true : c.kind === 'roll' ? false : null;
}
// After a double: true (taken), false (passed), or null.
export function tookBefore(node) {
  const c = went(node);
  return c && (c.kind === 'take' || c.kind === 'pass') ? c.kind === 'take' : null;
}

// The cube decision a node made, for the coach: { action, from }, the action
// as gradeCube takes it and the node whose read (the position before the
// roll, in which the side on roll could double) grades it. A roll is a
// decision not to double when the roller could have. Null for any other node.
export function cubeDecision(node, game) {
  const before = node.parent;
  if (!before) return null;
  if (node.kind === 'roll') return before.phase === 'roll' && game.canDouble(before) ? { action: 'roll', from: before } : null;
  if (node.kind === 'double') return { action: 'double', from: before };
  if (node.kind === 'take' || node.kind === 'pass') return before.parent ? { action: node.kind, from: before.parent } : null;
  return null;
}

const points = n => `${n} ${n === 1 ? 'point' : 'points'}`;
// The take-or-pass dialog's line. who: the doubler, as a sentence starts
// ('The AI', 'Light'). value: the cube before the double.
export function offerText(who, value) {
  return `${who} doubles. The stake goes from ${value} to ${value * 2}. Passing loses ${points(value)}.`;
}

// A line being tried (Try it instead) and not played on from: the tried node
// keeps where the player came from in backTo until the player plays on.
export function isTried(node) {
  for (let n = node; n; n = n.parent) if (n.backTo) return true;
  return false;
}
// The player has made a decision of their own that leads here: the line is
// the game now. Called with the node the decision reached, not the one it
// was made at: the game record reuses a node that was tried before, and that
// node still has its mark.
export function keepLine(node) {
  for (let n = node; n; n = n.parent) delete n.backTo;
}

// The score with the finished game at `node` added, or null when it adds
// nothing: not finished, a study game (human 0), a line only being tried, or
// a game already counted. A game counts once, however it is reloaded, taken
// back and finished again: the mark is on its root (and saved with it).
export function scoreGame(game, node, score, human) {
  const r = game.result(node);
  if (!r || (human !== 1 && human !== 2) || game.root.scored || isTried(node)) return null;
  game.root.scored = true;
  return addResult(score, r, human);
}
