// The dice in the air: a roll shown being thrown, two dice on the roller's
// half spinning in place for 0.7 s and coming to rest on the roll, before the
// real dice are put on the record; and cancelRoll(), which cancelAI calls to
// end it without settling.
// Moved from "the dice in the air" section of src/app.js; only how it reaches
// the page changed (the hooks below).
//
// Owns: ROLL (how long the dice are in the air, how often they are drawn);
// rolling (the dice in the air; read by the page as page.diceRoll.rolling,
// which app.js reads as page.rolling); the reduced-motion check (exported,
// reducedMotion); rollEffect(side, dice, settled), cancelRoll().
//
// Needs from the page (makeDiceRoll's argument):
//   vars           the page's variables, as accessors: fast (read)
//   later(fn, ms), drop(t)   the tracked timers (page.timers)
//   render(), renderBoard()   the page drawn as the dice go up; the board at every frame of the spin
//   now()          optional: the time in ms (performance.now by default; a test's clock)
import { randomSpin } from '../cube3d.js';

// The dice in the air: how long, and how often they are drawn (skipped with ?fast and with reduced motion).
export const ROLL = { ms: 700, tick: 16 };

// The player asked for less motion: the dice in the air are skipped.
export const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export function makeDiceRoll({ vars, later, drop, render, renderBoard, now = () => performance.now() }) {
  let rolling = null;          // the dice in the air: { side, dice, spins, t, tick, end } (rollEffect); the roll is not on the record yet

  // A roll shown being thrown: for ROLL.ms two dice on `side`'s half spin in
  // place and come to rest showing `dice` (each a random spin, cube3d.js,
  // played backwards from its rest, so it lands exactly; drawn every ROLL.tick,
  // t the part of ROLL.ms gone), then `settled` runs. Display only: the caller
  // has decided the real dice before, and puts them on the record in `settled`.
  // Until then the game does not know the roll: no announcement, no turn, no highlights.
  // The spins come from Math.random, never the dice's own generator: a seeded game stays as it is.
  // On tracked timers (later), so settle() waits for it and step() ends it.
  // Returns false, having started nothing, with ?fast or reduced motion: the
  // caller then settles at once. cancelRoll() (in cancelAI: a take-back, a new
  // game, a step through the game, a load) ends it without `settled`.
  function rollEffect(side, dice, settled) {
    if (vars.fast || reducedMotion()) return false;
    const start = now();
    const r = rolling = { side, dice: [...dice], spins: [randomSpin(), randomSpin()], t: 0, tick: null, end: null };
    const tick = () => {
      if (rolling !== r) return;
      r.t = Math.min(1, (now() - start) / ROLL.ms);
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

  return {
    rollEffect, cancelRoll,
    get rolling() { return rolling; },
  };
}
