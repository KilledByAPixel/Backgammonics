// Game record: a tree of decisions (so take-backs and "what if" lines are never
// lost): rolls, plays, doubles, takes, passes and resignations, with the position
// after each, the final result and the cube. Saving and loading as text is at
// the bottom.
import { Position, legalPlays, applySteps, outcome, opp, formatPlay, parsePlay } from './board.js';

let nextId = 1;

export class GameNode {
  constructor(parent, kind, side, pos, phase) {
    this.id = nextId++;
    this.parent = parent;
    this.kind = kind;          // 'root' | 'roll' | 'play' | 'double' | 'take' | 'pass' | 'resign'
    this.side = side;          // who acted (0 at the root); for a pass or resign, who gave up
    this.dice = null;          // roll nodes, and the play nodes that play them
    this.steps = null;         // play nodes: the complete play (empty if none was possible)
    this.pos = pos;            // position after this node
    this.phase = phase;        // what happens next: 'opening' | 'roll' | 'play' | 'answer' | 'over'
    this.children = [];
    this.lastChild = null;     // branch to follow on redo
    this.analysis = null;      // the coach's read of this position
    this.luck = null;          // roll nodes: how lucky the roll was
    this.depth = parent ? parent.depth + 1 : 0;
  }
}

const validDice = d => Array.isArray(d) && d.length === 2 && d.every(x => Number.isInteger(x) && x >= 1 && x <= 6);
const samePts = (a, b) => [1, 2].every(s => a.pts[s].every((n, i) => n === b.pts[s][i]));
const clip = s => s.length > 24 ? s.slice(0, 24).trim() + '…' : s;

export class Game {
  constructor({ cube = true } = {}) {
    this.cubeOn = cube;
    this.root = new GameNode(null, 'root', 0, Position.start(1), 'opening');
    this.current = this.root;
  }

  // Makes `child` the current node: a new branch of the current node, or one it has.
  add(child) {
    this.current.children.push(child);
    return this.reuse(child);
  }
  reuse(child) { this.current.lastChild = child; this.current = child; return child; }

  // At the opening each side rolls one die (side 1's first) and the higher
  // starts, playing both; the dice can't tie. Afterwards any roll.
  roll(dice) {
    const node = this.current;
    if (!validDice(dice)) return null;
    if (node.phase === 'opening' ? dice[0] === dice[1] : node.phase !== 'roll') return null;
    const existing = node.children.find(c => c.kind === 'roll' && c.dice[0] === dice[0] && c.dice[1] === dice[1]);
    if (existing) return this.reuse(existing);
    const pos = node.pos.clone();
    if (node.phase === 'opening') pos.turn = dice[0] > dice[1] ? 1 : 2;
    const child = new GameNode(node, 'roll', pos.turn, pos, 'play');
    child.dice = dice.slice();
    return this.add(child);
  }

  // The steps must make one of the roll's legal plays (matched by resulting
  // position). An empty play is legal only when the roll can't be played.
  play(steps) {
    const node = this.current;
    if (node.phase !== 'play' || !Array.isArray(steps)) return null;
    const after = applySteps(node.pos, steps);
    const entry = legalPlays(node.pos, node.dice).find(p => samePts(p.pos, after));
    if (!entry) return null;
    const existing = node.children.find(c => c.kind === 'play' && samePts(c.pos, entry.pos));
    if (existing) return this.reuse(existing);
    const child = new GameNode(node, 'play', node.side, entry.pos, outcome(entry.pos) ? 'over' : 'roll');
    child.dice = node.dice;
    child.steps = entry.steps;
    return this.add(child);
  }

  canDouble(node = this.current) {
    const c = node.pos.cube;
    return this.cubeOn && node.phase === 'roll' && c.value < 64 && (c.owner === 0 || c.owner === node.pos.turn);
  }

  // The side to move offers the cube; the other side answers. The turn stays with the doubler.
  double() {
    const node = this.current;
    if (!this.canDouble(node)) return null;
    const existing = node.children.find(c => c.kind === 'double');
    if (existing) return this.reuse(existing);
    return this.add(new GameNode(node, 'double', node.pos.turn, node.pos.clone(), 'answer'));
  }

  // The cube doubles and goes to the taker; the doubler rolls.
  take() {
    const node = this.current;
    if (node.phase !== 'answer') return null;
    const existing = node.children.find(c => c.kind === 'take');
    if (existing) return this.reuse(existing);
    const pos = node.pos.clone(), taker = opp(pos.turn);
    pos.cube = { value: pos.cube.value * 2, owner: taker };
    return this.add(new GameNode(node, 'take', taker, pos, 'roll'));
  }

  // Passing a double loses the cube's value from before it.
  pass() {
    const node = this.current;
    if (node.phase !== 'answer') return null;
    const existing = node.children.find(c => c.kind === 'pass');
    if (existing) return this.reuse(existing);
    return this.add(new GameNode(node, 'pass', opp(node.pos.turn), node.pos.clone(), 'over'));
  }

  // `side` gives up: the other side wins the cube's current value.
  resign(side) {
    const node = this.current;
    if ((side !== 1 && side !== 2) || (node.phase !== 'roll' && node.phase !== 'play' && node.phase !== 'answer')) return null;
    const existing = node.children.find(c => c.kind === 'resign' && c.side === side);
    if (existing) return this.reuse(existing);
    return this.add(new GameNode(node, 'resign', side, node.pos.clone(), 'over'));
  }

  undo() { if (this.current.parent) this.current = this.current.parent; return this.current; }
  redo() {
    const n = this.current.lastChild || this.current.children[0];
    if (n) this.current = n;
    return this.current;
  }
  goTo(node) {
    this.current = node;
    for (let n = node; n.parent; n = n.parent) n.parent.lastChild = n;
  }

  // Root → current, then onward along remembered branches.
  line(node = this.current) {
    const path = [];
    for (let n = node; n; n = n.parent) path.unshift(n);
    let n = node;
    while (n.lastChild || n.children[0]) { n = n.lastChild || n.children[0]; path.push(n); }
    return path;
  }

  isOver(node = this.current) { return node.phase === 'over'; }

  deleteBranch(node) {
    const parent = node.parent;
    if (!parent) return;
    parent.children = parent.children.filter(c => c !== node);
    if (parent.lastChild === node) parent.lastChild = parent.children[0] || null;
    let inside = false;
    for (let n = this.current; n; n = n.parent) if (n === node) inside = true;
    if (inside) this.current = parent;
  }

  // null while the game goes on. `mult` is 1, 2 (gammon) or 3 (backgammon);
  // `points` is mult times the cube (the value before the double, for a pass).
  result(node = this.current) {
    const cube = node.pos.cube.value;
    if (node.kind === 'pass' || node.kind === 'resign') {
      return { winner: opp(node.side), mult: 1, cube, points: cube, how: node.kind };
    }
    const o = node.kind === 'play' ? outcome(node.pos) : null;
    return o ? { winner: o.winner, mult: o.mult, cube, points: cube * o.mult, how: 'off' } : null;
  }

  // The nearest strictly earlier node at which `side` really chose: a play with
  // more than one legal play, a roll it could double instead of, or a double to
  // answer. For take-back. Rolls with no choice (including those that can't be
  // played) are skipped.
  decisionBefore(node, side) {
    for (let n = node.parent; n; n = n.parent) {
      if (n.phase === 'play' && n.pos.turn === side && legalPlays(n.pos, n.dice).length > 1) return n;
      if (n.phase === 'roll' && n.pos.turn === side && this.canDouble(n)) return n;
      if (n.phase === 'answer' && opp(n.pos.turn) === side) return n;
    }
    return null;
  }

  // ------------------------------------------------------------------ text

  // One decision per line: "63: 24/18 13/10" (a roll and its play; "63:" if not
  // played yet; "63: no play"; "63: Resign 1" when the mover gave up with the
  // roll unplayed), "Double", "Take", "Pass", "Resign 1". A variation is a block
  // "(" ... ")" after the line it replaces, starting with the decision that
  // differs; its closing bracket is on a line of its own.
  toText() {
    // The ways to go on from a node, as units: a roll with each of its plays
    // (or alone, if not played), or a single node.
    const units = node => {
      const out = [];
      for (const c of node.children) {
        if (c.kind === 'roll' && c.children.length) for (const p of c.children) out.push([c, p]);
        else out.push([c]);
      }
      return out;
    };
    const lineOf = u => {
      const n = u[0];
      if (n.kind === 'roll') return `${n.dice[0]}${n.dice[1]}:${!u[1] ? '' : u[1].kind === 'resign' ? ` Resign ${u[1].side}` : ' ' + formatPlay(u[1].steps)}`;
      return { double: 'Double', take: 'Take', pass: 'Pass', resign: `Resign ${n.side}` }[n.kind];
    };
    const walk = (node, lines) => {
      let n = node;
      for (;;) {
        const [main, ...rest] = units(n);
        if (!main) return;
        lines.push(lineOf(main));
        for (const v of rest) {
          lines.push('(' + lineOf(v));
          walk(v[v.length - 1], lines);
          lines.push(')');
        }
        n = main[main.length - 1];
      }
    };
    const lines = [`backgammon 1 cube ${this.cubeOn ? 'on' : 'off'}`];
    walk(this.root, lines);
    return lines.join('\n') + '\n';
  }

  // Reads toText() output. Blank lines and "#" comments are ignored. Throws an
  // Error saying what is wrong. The header alone is a game in which nothing has
  // been rolled yet (what toText() writes for one); no header and no moves is
  // not a game.
  static fromText(text) {
    const lines = String(text).replace(/\r/g, '').split('\n').map(l => l.replace(/#.*/, '').trim()).filter(Boolean);
    if (!lines.length) throw new Error('there are no moves in it');
    const head = /^backgammon\s+(\S+)\s+cube\s+(on|off)$/i.exec(lines[0]);
    if (!head) throw new Error(`it isn't a game record (it should start "backgammon 1 cube on", not "${clip(lines[0])}")`);
    if (head[1] !== '1') throw new Error(`it is version ${head[1]} of the game record, and only version 1 can be read`);
    const game = new Game({ cube: head[2].toLowerCase() === 'on' });
    // A context is one line of play: where it has got to, and the node its last decision started from.
    let ctx = { node: game.root, from: null };
    const stack = [];
    const fail = (msg, line) => { throw new Error(`${msg} (at "${clip(line)}")`); };
    for (const line of lines.slice(1)) {
      if (line === ')') {
        if (!stack.length) throw new Error('a closing bracket has no opening one');
        ctx = stack.pop();
        continue;
      }
      let raw = line;
      if (line.startsWith('(')) {
        if (!ctx.from) fail('a variation has nothing to replace', line);
        stack.push(ctx);
        ctx = { node: ctx.from, from: null };
        raw = line.slice(1).trim();
      }
      const start = ctx.node;
      game.current = start;
      let m;
      if ((m = /^([1-6])([1-6]):\s*(.*)$/.exec(raw))) {
        const dice = [+m[1], +m[2]];
        if (start.phase === 'opening' && dice[0] === dice[1]) fail('the opening roll can\'t be a double', line);
        if (!game.roll(dice)) fail('that roll doesn\'t belong here', line);
        const gaveUp = /^resign\s+([12])$/i.exec(m[3]);
        if (gaveUp) game.resign(+gaveUp[1]);
        else if (m[3]) {
          const p = parsePlay(m[3], game.current.pos, dice);
          if (!p || !game.play(p.steps)) fail(`"${clip(m[3])}" isn't a legal play with ${m[1]}${m[2]}`, line);
        }
      } else if (/^double$/i.test(raw)) {
        if (!game.cubeOn) fail('the cube is off, so nobody can double', line);
        if (!game.double()) fail('the cube can\'t be doubled here', line);
      } else if (/^take$/i.test(raw)) {
        if (!game.take()) fail('a Take has no double before it', line);
      } else if (/^pass$/i.test(raw)) {
        if (!game.pass()) fail('a Pass has no double before it', line);
      } else if ((m = /^resign\s+([12])$/i.exec(raw))) {
        if (!game.resign(+m[1])) fail('nobody can resign here', line);
      } else throw new Error(`it isn't a game record ("${clip(raw)}" isn't a decision)`);
      ctx.from = start;
      ctx.node = game.current;
    }
    if (stack.length) throw new Error('a variation is missing its closing bracket');
    const all = [game.root];
    while (all.length) {
      const n = all.pop();
      n.lastChild = n.children[0] || null;
      all.push(...n.children);
    }
    game.current = game.root;
    return game;
  }
}
