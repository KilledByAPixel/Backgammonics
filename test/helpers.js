// What the test files share. It lives here and not in a test file: importing
// one test file from another runs that file's tests a second time.
import fs from 'node:fs';
import { Position, BAR } from '../src/board.js';

// gnubg's answers for the fixture positions (tools/gnubg-fixtures.js).
export const FIX = JSON.parse(fs.readFileSync(new URL('./fixtures/gnubg.json', import.meta.url), 'utf8'));

// Builds a position from { point: count } maps in each side's own numbering (1-24, 'bar').
export function setup(mine, theirs, turn = 1) {
  const p = new Position();
  p.turn = turn;
  const fill = (side, map) => { for (const [k, n] of Object.entries(map)) p.pts[side][k === 'bar' ? BAR : +k - 1] = n; };
  fill(turn, mine); fill(3 - turn, theirs);
  return p;
}

// A position as the engine takes it: plain data, with the roll or (before the roll) without.
export const job = (pos, dice = null) => ({ pts1: [...pos.pts[1]], pts2: [...pos.pts[2]], turn: pos.turn, cube: { ...pos.cube }, dice });
