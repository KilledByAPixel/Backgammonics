// The AI opponent's turn: its answer to a double, its double, its roll, its
// read of the position and its checkers moved one at a time; and cancelAI(),
// which a take-back, a new game, a step through the game or a load calls to
// overtake all of it. Moved from the "AI opponent" section of src/app.js; only
// how it reaches the page changed (the hooks below).
//
// Owns: aiNode (the node the AI is acting on, from its roll to its last
// checker; read by the page as page.ai.node, and page.ai.thinking), aiToken
// (changed by every cancel: whatever comes back for an older one is dropped),
// aiTimer (the pause the AI is in) and anim (its play as far as it has been
// shown, read by the board as page.ai.anim); cancelAI(), aiMove(force).
//
// Needs from the page (makeAITurn's argument):
//   vars           the page's variables, as accessors: game, settings, rolling,
//                  aiRand (read); turn, turnNode, live (written)
//   opponent       the opponent's engine (engine-client.js Engine)
//   coach          the coach's queue: coach.schedule() once the AI's roll is on the record
//                  (the whole queue, though only schedule() is used: the moved line calls it unchanged)
//   PACE           how long the AI's pauses are (aiRoll, aiStep, pass)
//   later(fn, ms), drop(t), idleCheck()   the tracked timers (page.timers)
//   cancelRoll(), rollEffect(side, dice, settled)   the dice in the air
//   isAITurn(node), level(), actor(node), aiSide(), who(side), diceText(dice)
//   freshDice(node), sayRoll(node), syncTurn(), save(), coachFailed()
//   answered(take, mine), offer(mine), commitPlay(steps)   the decision made, on the
//                  record (the AI's own: it passes no `mine`)
//   render(), renderBoard(), renderPlayers(), flash(text, kind, quiet)
//   playSound(name), checkerSound(hit, opponent)   the sound effects (sound.js's, as
//                  hooks: sound.js makes an AudioContext at load, which node has not)
import { legalPlays, applySteps } from '../board.js';
import { aiDoubles, aiTakes, doubledBefore, tookBefore } from '../cube-flow.js';
import { levelSearch, pickLevelPlay } from '../levels.js';
import { jobOf } from '../coach-queue.js';

export function makeAITurn({
  vars, opponent, coach, PACE, later, drop, idleCheck, cancelRoll, rollEffect,
  isAITurn, level, actor, aiSide, who, diceText, freshDice, sayRoll, syncTurn, save, coachFailed,
  answered, offer, commitPlay, render, renderBoard, renderPlayers, flash, playSound, checkerSound,
}) {
  let aiNode = null, aiToken = 0;     // the node the AI is acting on, from its roll to its last checker
  let aiTimer = null;          // the pause the AI is in
  let anim = null;             // { node, steps, animate }: the AI's play as far as it has been shown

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
    let node = vars.game.current;
    if (aiNode || vars.rolling || (node.phase !== 'roll' && node.phase !== 'play' && node.phase !== 'answer')) return;
    // Forced, it plays the side to move; a double is only ever answered by the AI's own side.
    if (!isAITurn(node) && (!force || node.phase === 'answer')) return;
    const token = ++aiToken, lv = level(), side = actor(node);
    // The cube is the AI's to turn on its own turn only: not when it plays for the player, or in study mode.
    const own = side === aiSide();
    // Its cube decisions: the position before the roll, read at its level's plies.
    const cubeRead = () => opponent.search(jobOf(node), { ...levelSearch(lv), cubeful: true, reportMs: 0 });
    aiNode = node;
    vars.turn = null; vars.turnNode = null;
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
        takes = aiTakes(read, lv, vars.aiRand);
      }
      aiNode = null;
      answered(takes);
      return;
    }
    if (node.phase === 'roll') {
      await aiWait(PACE.aiRoll);
      if (token !== aiToken) return;
      if (own && vars.game.canDouble(node)) {
        // Here before (a take-back, and the same play again): it does what it did. A level that never doubles isn't asked.
        let doubles = doubledBefore(node);
        if (doubles === null && lv.doubles) {
          const read = await cubeRead();
          if (token !== aiToken) return;
          if (!read) { aiStalled(); return; }
          if (read.fallback) coachFailed();
          doubles = aiDoubles(read, lv, vars.aiRand);
        }
        if (doubles) { aiNode = null; offer(); return; }
      }
      // Its dice are decided, shown in the air, and only then made: nothing of its turn starts before they settle.
      const dice = freshDice(node);
      playSound('dice');
      await new Promise(go => { if (!rollEffect(side, dice, go)) go(); });
      if (token !== aiToken) return;
      node = aiNode = vars.game.roll(dice);
      vars.live = true;
      // The AI's play, said when it is made, gives its dice: only an opening roll (who starts) is said by itself.
      if (node.parent.phase === 'opening') sayRoll(node);
      save(); coach.schedule(); render();
    }
    const results = await opponent.search(jobOf(node), { ...levelSearch(lv), cubeful: vars.game.cubeOn, reportMs: 0 });
    if (token !== aiToken) return;
    if (!results) { aiStalled(); return; }
    if (results.fallback) coachFailed();
    let steps = pickLevelPlay(results, lv, node.pos, node.dice, vars.aiRand);
    const legal = legalPlays(node.pos, node.dice);
    const after = applySteps(node.pos, steps);
    if (!legal.some(p => p.pos.pts[1].join() === after.pts[1].join() && p.pos.pts[2].join() === after.pts[2].join())) steps = legal[0].steps;
    // Checker by checker, on a timer and not on the end of a transition: a hidden pane never finishes one.
    for (let k = 1; k <= steps.length; k++) {
      anim = { node, steps: steps.slice(0, k), animate: { steps: [steps[k - 1]], side } };
      checkerSound(steps[k - 1].hit, side !== vars.settings.human);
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

  return {
    cancelAI, aiMove,
    get node() { return aiNode; },
    get thinking() { return !!aiNode; },
    get anim() { return anim; },
  };
}
