// The AI's turn (src/page/ai-turn.js) loads in node and is made with fake
// hooks: it imports no module that needs a browser (sound.js makes an
// AudioContext at load; its effects come as hooks). Its behaviour is held by
// the browser tests (test/browser/mind.test.mjs, play.test.mjs, cube.test.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeAITurn } from '../src/page/ai-turn.js';

test('makeAITurn is made with fake hooks, and nothing is under way', () => {
  const none = () => {};
  const ai = makeAITurn({
    vars: {}, opponent: { cancel: none }, coach: {}, PACE: {}, later: none, drop: none, idleCheck: none,
    cancelRoll: none, rollEffect: none, isAITurn: none, level: none, actor: none, aiSide: none, who: none,
    diceText: none, freshDice: none, sayRoll: none, syncTurn: none, save: none, coachFailed: none,
    answered: none, offer: none, commitPlay: none, render: none, renderBoard: none, renderPlayers: none, flash: none,
    playSound: none, checkerSound: none,
  });
  assert.equal(typeof ai.aiMove, 'function');
  assert.equal(typeof ai.cancelAI, 'function');
  assert.equal(ai.node, null);
  assert.equal(ai.thinking, false);
  assert.equal(ai.anim, null);
});
