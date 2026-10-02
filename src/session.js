// The running score of the games played against the computer, kept in storage,
// and the storage itself, which a browser may refuse.
const KEY = 'backgammon.score.v1';

// The page's storage, for everything the page keeps: getItem, setItem and
// removeItem as the browser's, and `durable`: whether what is written will
// still be there after the page is closed.
//
// With site data blocked, or in a sandboxed frame, reading `localStorage`
// itself throws (and so would every use of the bare name): then a stand-in
// that keeps things in memory until the page is closed, so the page runs as
// usual and only forgets on a reload (durable: false, always).
//
// A storage that can be read may still refuse to be written (it is full, or
// the browser allows no writes): it is used, so an earlier save is still
// read, and a throwaway key written and removed at the start says whether
// writes work. After that `durable` follows the last write: false when
// setItem threw (which the caller still sees), true again when one worked.
// get: where the storage comes from (a test's own).
const PROBE = 'backgammon.probe';
export function safeStorage(get = () => globalThis.localStorage) {
  let real = null;
  try {
    real = get();
    real.getItem(KEY);       // some browsers hand the object over and refuse its calls
  } catch (e) { real = null; /* blocked or missing */ }
  if (real) {
    const s = {
      durable: false,
      getItem: k => real.getItem(k),
      setItem: (k, v) => {
        try { real.setItem(k, v); } catch (e) { s.durable = false; throw e; }
        s.durable = true;
      },
      removeItem: k => real.removeItem(k),
    };
    try { s.setItem(PROBE, '1'); s.removeItem(PROBE); } catch (e) { s.durable = false; }
    return s;
  }
  const kept = new Map();
  return {
    durable: false,
    getItem: k => kept.has(String(k)) ? kept.get(String(k)) : null,
    setItem: (k, v) => { kept.set(String(k), String(v)); },
    removeItem: k => { kept.delete(String(k)); },
  };
}
const count = n => Number.isInteger(n) && n >= 0;

// The version saved settings carry. 2 (feel pass 1): "Roll for me" is off
// unless the player ticked it.
export const SETTINGS_VERSION = 2;

// Saved settings as they should be read now. Settings saved without a version
// are from before feel pass 1, when "Roll for me" was on by default and saved
// as on without anyone choosing it: they are read with it off, this once.
// The page saves the version from then on, so a later tick is kept.
// Anything that is not an object is handed back for the reader to refuse.
export function migrateSettings(d) {
  if (!d || typeof d !== 'object') return d;
  if (Number.isInteger(d.v) && d.v >= SETTINGS_VERSION) return d;
  return { ...d, autoRoll: false, v: SETTINGS_VERSION };
}

// Anything that isn't a pair of whole non-negative numbers reads as 0 to 0.
export function loadScore(storage) {
  try {
    const s = JSON.parse(storage.getItem(KEY));
    if (s && count(s.you) && count(s.ai)) return { you: s.you, ai: s.ai };
  } catch (e) { /* no storage, or nothing sensible in it */ }
  return { you: 0, ai: 0 };
}

// The points go to whoever won; a game with no human side (study) doesn't count.
export function addResult(score, result, humanSide) {
  if (humanSide !== 1 && humanSide !== 2) return { ...score };
  return result.winner === humanSide
    ? { you: score.you + result.points, ai: score.ai }
    : { you: score.you, ai: score.ai + result.points };
}

// true: written (whether it will last is the storage's `durable`).
export function saveScore(storage, score) {
  try { storage.setItem(KEY, JSON.stringify({ you: score.you, ai: score.ai })); return true; } catch (e) { return false; /* storage full or blocked */ }
}

export function resetScore(storage) {
  try { storage.removeItem(KEY); return true; } catch (e) { return false; /* storage blocked */ }
}
