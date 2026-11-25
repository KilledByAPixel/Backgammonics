// The dice in the air: a roll shown being thrown, two dice on the roller's
// half changing face for half a second before the real dice are put on the
// record; and cancelRoll(), which cancelAI calls to end it without settling.
// Moved from "the dice in the air" section of src/app.js; only how it reaches
// the page changed (the hooks below).
//
// Owns: ROLL (how long the dice are in the air, how often the faces change);
// rolling (the dice in the air; read by the page as page.diceRoll.rolling,
// which app.js reads as page.rolling); the reduced-motion check (exported,
// reducedMotion: app.js skips the lingering arrows by it too); the passing
// faces; rollEffect(side, settled), cancelRoll().
//
// Needs from the page (makeDiceRoll's argument):
//   vars           the page's variables, as accessors: fast (read)
//   later(fn, ms), drop(t)   the tracked timers (page.timers)
//   render(), renderBoard()   the page drawn as the dice go up; the board at every new pair of faces

// The dice in the air: how long, and how often the faces change (skipped with ?fast and with reduced motion).
export const ROLL = { ms: 500, tick: 60 };

// The player asked for less motion: the page's moments are skipped (here the dice in the air;
// in app.js the previous play's arrows lingering, PACE.linger).
export const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
// Two faces to show in passing, each unlike the one before it. Never the dice's own generator: a seeded game stays as it is.
const passingFaces = (prev = [0, 0]) => prev.map(p => { let v; do v = 1 + ((Math.random() * 6) | 0); while (v === p); return v; });

export function makeDiceRoll({ vars, later, drop, render, renderBoard }) {
  let rolling = null;          // the dice in the air: { side, faces, tick, end } (rollEffect); the roll is not on the record yet

  // A roll shown being thrown: for ROLL.ms two dice on `side`'s half change
  // face every ROLL.tick, then `settled` runs. Display only: the caller has
  // decided the real dice before, and puts them on the record in `settled`.
  // Until then nothing knows the roll: no announcement, no turn, no highlights.
  // On tracked timers (later), so settle() waits for it and step() ends it.
  // Returns false, having started nothing, with ?fast or reduced motion: the
  // caller then settles at once. cancelRoll() (in cancelAI: a take-back, a new
  // game, a step through the game, a load) ends it without `settled`.
  function rollEffect(side, settled) {
    if (vars.fast || reducedMotion()) return false;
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

  return {
    rollEffect, cancelRoll,
    get rolling() { return rolling; },
  };
}
