// The page's tracked timers: everything the page does by itself after a
// pause goes through later(), so tests can wait for it (gammon.settle) or run
// it now (gammon.step). With ?fast nothing waits on the clock: a hidden pane
// throttles its timers. Moved from the "timers" section of src/app.js; only
// how it reaches the page changed (the hooks below).
//
// Owns: the pending set; later(fn, ms), drop(t), runTimers(); busy() (a timer
// pending, or the page busy with something else); settle()'s two lists of
// waiters, and idleCheck(), which lets them go.
//
// Needs from the page (makeTimers' argument):
//   isFast()       pacing is off (?fast, gammon.fast): later() runs on a
//                  microtask, not on the clock
//   isBusy()       something other than a timer is on its way (the AI's turn)
//   isCoachBusy()  the coach has positions left to read
//   onCheck()      at the start of every idleCheck (the page says the luck)
//   onCoachIdle()  just before settle({ coach: true })'s waiters are let go
//                  (the page draws the coach's last read, if its redraw is waiting)
//   setTimeout, clearTimeout   the clock: the browser's by default; tests pass their own
export function makeTimers({
  isFast, isBusy, isCoachBusy, onCheck, onCoachIdle,
  setTimeout = (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout = id => globalThis.clearTimeout(id),
}) {
  const pending = new Set();
  let waiters = [], coachWaiters = [];

  function later(fn, ms) {
    const t = { id: 0 };
    t.run = () => { if (pending.delete(t)) { clearTimeout(t.id); fn(); idleCheck(); } };
    pending.add(t);
    if (isFast() || ms <= 0) Promise.resolve().then(t.run); else t.id = setTimeout(t.run, ms);
    return t;
  }
  function drop(t) { if (t && pending.delete(t)) clearTimeout(t.id); }
  function runTimers() { for (const t of [...pending]) t.run(); }

  const busy = () => pending.size > 0 || isBusy();
  // Lets go of settle() once no AI search, AI animation, roll or pass is on its
  // way; of settle({ coach: true }) once the coach has nothing left to read either.
  function idleCheck() {
    onCheck();
    if (busy()) return;
    const w = waiters;
    waiters = [];
    for (const done of w) done();
    if (!coachWaiters.length || isCoachBusy()) return;
    onCoachIdle();
    const c = coachWaiters;
    coachWaiters = [];
    for (const done of c) done();
  }
  // The game never waits for the coach: only a caller who asks for it does.
  function settle({ coach: withCoach = false } = {}) {
    return new Promise(done => { (withCoach ? coachWaiters : waiters).push(done); idleCheck(); });
  }

  return { later, drop, runTimers, idleCheck, settle };
}
