// The turn in progress: the checkers moved so far with a roll, one click at a
// time. No DOM. Points are the mover's own indexes, as in board.js (0-23,
// BAR, OFF for bearing off).
import { BAR, legalPlays, stepsFrom, destinations } from './board.js';

export class Turn {
  constructor(pos, dice) {
    this.pos = pos;
    this.dice = dice;
    this.steps = [];           // the steps made so far, in order
    this.paths = [];           // the same steps, grouped by click: one checker's move each
    this.selected = null;      // the point whose checker is picked up
    this.complete = false;     // the steps make a legal play
    // One legal play or none: nothing to choose, so it is filled in.
    const plays = legalPlays(pos, dice);
    this.forced = plays.length <= 1;
    if (this.forced) {
      this.steps = plays.length ? plays[0].steps.slice() : [];
      this.complete = true;
    }
  }

  // Where the picked-up checker can go.
  targets() {
    return this.selected === null ? [] : destinations(this.pos, this.dice, this.steps, this.selected).map(d => d.to);
  }

  // A click on a point, the bar or (as a destination) the tray. A checker that
  // can move is picked up and its destinations shown, one or many: nothing
  // moves until a destination is clicked.
  click(point) {
    if (this.forced) return 'none';
    // Not one of the mover's places (the other side's bar or tray): it only puts a picked-up checker down.
    if (!Number.isInteger(point)) {
      const had = this.selected !== null;
      this.selected = null;
      return had ? 'cleared' : 'none';
    }
    if (this.selected !== null) {
      const d = destinations(this.pos, this.dice, this.steps, this.selected).find(x => x.to === point);
      if (d) return this.move(d.path);
      const same = this.selected === point;
      this.selected = null;
      // Another of your checkers: pick that one up instead (below). Its own point again, or anywhere else, puts this one down.
      if (same || !this.movable(point)) return 'cleared';
    }
    if (!this.movable(point)) return 'none';
    this.selected = point;
    return 'selected';
  }

  movable(point) { return point >= 0 && destinations(this.pos, this.dice, this.steps, point).length > 0; }

  // The points (and the bar) with a checker that can start a move with the dice
  // still to play, lowest first. None when the play is filled in or finished.
  movablePoints() {
    if (this.forced || this.complete) return [];
    const from = new Set(stepsFrom(this.pos, this.dice, this.steps).next.map(n => n.from));
    return [...from].filter(i => i >= 0 && i <= BAR).sort((a, b) => a - b);
  }

  move(path) {
    this.steps.push(...path);
    this.paths.push(path.slice());
    this.selected = null;
    this.complete = stepsFrom(this.pos, this.dice, this.steps).complete;
    return 'moved';
  }

  // Takes back the last checker's move as a whole.
  undo() {
    this.selected = null;
    if (this.forced || !this.paths.length) return;
    this.steps.length -= this.paths.pop().length;
    this.complete = false;
  }

  // Makes the given checker moves from the start of the turn (a saved turn, or
  // a play given as text). Stops at the first step the roll doesn't allow;
  // true when every one was made.
  resume(paths) {
    if (this.forced) return true;
    while (this.paths.length) this.undo();
    for (const path of paths) {
      const made = [];
      for (const s of path) {
        const ok = stepsFrom(this.pos, this.dice, [...this.steps, ...made]).next.find(n => n.from === s.from && n.to === s.to && n.die === s.die);
        if (!ok) return false;
        made.push(ok);
      }
      if (made.length) this.move(made);
    }
    return true;
  }
}
