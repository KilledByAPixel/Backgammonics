// The running score of the games played against the computer, kept in storage,
// and the storage itself, which a browser may refuse.
const KEY = 'backgammon.score.v1';

// The page's storage, for everything the page keeps. With site data blocked,
// or in a sandboxed frame, reading `localStorage` itself throws (and so would
// every use of the bare name): then a stand-in that keeps things in memory
// until the page is closed, so the page runs as usual and only forgets on a
// reload. get: where the storage comes from (a test's own).
export function safeStorage(get = () => globalThis.localStorage) {
  try {
    const s = get();
    s.getItem(KEY);          // some browsers hand the object over and refuse its calls
    return s;
  } catch (e) { /* blocked or missing */ }
  const kept = new Map();
  return {
    getItem: k => kept.has(String(k)) ? kept.get(String(k)) : null,
    setItem: (k, v) => { kept.set(String(k), String(v)); },
    removeItem: k => { kept.delete(String(k)); },
  };
}
const count = n => Number.isInteger(n) && n >= 0;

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

export function saveScore(storage, score) {
  try { storage.setItem(KEY, JSON.stringify({ you: score.you, ai: score.ai })); } catch (e) { /* storage full or blocked */ }
}

export function resetScore(storage) {
  try { storage.removeItem(KEY); } catch (e) { /* storage blocked */ }
}
