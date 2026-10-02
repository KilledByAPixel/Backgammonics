// Board slots, no DOM. Slots are what can be clicked or focused, all in side
// 1's numbering: 0-23 the points, 'bar1' 'bar2', 'off1' 'off2'. Side 2's own
// point i is slot 23 - i. slotOf / pointOf convert between a side's own index
// (0-23, 24 = bar, -1 = off, as in board.js) and a slot.
import { BAR, OFF } from './board.js';

export function slotOf(side, i) {
  if (i === BAR) return 'bar' + side;
  if (i === OFF) return 'off' + side;
  return side === 1 ? i : 23 - i;
}

export function pointOf(side, slot) {
  if (slot === 'bar' + side) return BAR;
  if (slot === 'off' + side) return OFF;
  return typeof slot === 'number' ? (side === 1 ? slot : 23 - slot) : null;
}
