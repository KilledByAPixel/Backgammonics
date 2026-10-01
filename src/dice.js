// Dice: the 21 distinct rolls with their weights, and where rolls come from.

export const ROLLS = [];
for (let d1 = 1; d1 <= 6; d1++) for (let d2 = 1; d2 <= d1; d2++) ROLLS.push({ d1, d2, weight: d1 === d2 ? 1 : 2 });

// A repeatable generator for tests and tools (xorshift32).
export function rng(seed = 1) {
  let s = seed | 0 || 1;
  return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; };
}

// The page's dice: the browser's own randomness, never a seeded generator.
const fair = () => {
  const b = new Uint32Array(1);
  globalThis.crypto.getRandomValues(b);
  return b[0] / 4294967296;
};

const die = rand => 1 + ((rand() * 6) | 0);
export function rollDice(rand = fair) { return [die(rand), die(rand)]; }

// Each side rolls one die; ties roll again. The first die is side 1's.
export function openingRoll(rand = fair) {
  for (;;) { const r = rollDice(rand); if (r[0] !== r[1]) return r; }
}
