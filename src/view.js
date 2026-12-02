// SVG board renderer. Stateless apart from animation bookkeeping: render(s)
// redraws every layer from a plain description of what to show.
//
// Slots are what can be clicked or focused, all in side 1's numbering:
// 0-23 the points, 'bar1' 'bar2', 'off1' 'off2'. Side 2's own point i is
// slot 23 - i. slotOf / pointOf convert between a side's own index (0-23,
// 24 = bar, -1 = off, as in board.js) and a slot.
//
// layout, slotOf and pointOf are pure and touch no document, so they work
// without a browser; everything that draws lives in BoardView.
import { BAR, OFF } from './board.js';
import { slotOf, pointOf } from './slots.js';
import { restPose, spinPose, cubeFaces, frontValue, outline } from './cube3d.js';
export { slotOf, pointOf };

const W = 1300, H = 1000;
const PW = 90, R = 42, STEP = 84;             // point width, checker radius, stack spacing
const LEFT = 10, BARX = 600, MID = 500;       // left edge of the points, bar centre, board middle line
const TOP = 40, BOT = 960;                    // where the points start and end
const TRAYX = 1240;                           // centre of the bear-off tray
const HALF_X = [280, 920];                    // centre of the left and right half (dice, offered cube)
const NS = 'http://www.w3.org/2000/svg';

// The two checker colours live here and only here; swap the entries to swap the sides.
// stops: the face; ring: the groove turned into it; stroke: the edge.
const LOOK = {
  1: { light: true, stops: [['0', '#ffffff'], ['0.55', '#f6f1e4'], ['1', '#c9bfa6']], ink: '#1c1a17', stroke: '#8a7f66', ring: 'rgba(120, 104, 70, .38)' },
  2: { light: false, stops: [['0', '#6a6f78'], ['0.3', '#2b2e35'], ['1', '#07080a']], ink: '#f5f3ee', stroke: '#000000', ring: 'rgba(255, 255, 255, .2)' },
};
// The board's own colours: the felt (middle to edge), the two kinds of point (base to tip), the wood.
const FELT = ['#2a9a63', '#17704a', '#0d4a31'];
const POINT = { a: ['#fbeec6', '#e0c283'], b: ['#e2553a', '#9a1f1a'] };
const WOOD = ['#6b4526', '#3d2413', '#2a180c'];
const BRASS = '#d9b56a';
const ARROW = { 1: '#2f7fbf', 2: '#d9822b' };

// ------------------------------------------------------------------ geometry (pure)

const isPoint = slot => typeof slot === 'number';
const sideOfSlot = slot => +String(slot).slice(-1);

// The centre of the index-th checker on a slot (index 0 is nearest the edge or
// the bar's middle). Past the fifth, checkers pile on the fifth's spot and the
// view prints a count there. A point's x is its screen column; with side 2 at
// the bottom the points are mirrored top to bottom, so its home is bottom right.
export function layout(slot, index, bottom = 1) {
  const k = Math.min(index, 4);
  if (isPoint(slot)) {
    const x = slot < 6 ? 1145 - slot * PW : slot < 12 ? 505 - (slot - 6) * PW : slot < 18 ? 55 + (slot - 12) * PW : 695 + (slot - 18) * PW;
    const low = slot < 12, y = low ? BOT - 44 - STEP * k : TOP + 44 + STEP * k;
    return bottom === 1 ? { x, y } : { x, y: H - y };
  }
  const low = sideOfSlot(slot) === bottom;
  if (slot.startsWith('bar')) return { x: BARX, y: low ? 580 + 80 * k : 420 - 80 * k };
  const j = Math.min(index, 14);                // the tray stacks flat checkers, fifteen fit
  return { x: TRAYX, y: low ? BOT - 14 - 24 * j : TOP + 14 + 24 * j };
}

// The clickable area of a slot: { x, y, w, h }.
function box(slot, bottom) {
  if (isPoint(slot)) {
    const c = layout(slot, 0, bottom), up = c.y < MID;
    return { x: c.x - PW / 2, y: up ? TOP : MID, w: PW, h: MID - TOP };
  }
  const low = sideOfSlot(slot) === bottom, x = slot.startsWith('bar') ? BARX - 50 : TRAYX - 50;
  return { x, y: low ? MID : TOP, w: 100, h: MID - TOP };
}

// Where a mark's badge sits: on the tip of a point, in the middle of the bar or tray.
function markAt(slot, bottom) {
  const b = box(slot, bottom);
  if (!isPoint(slot)) return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  return { x: b.x + b.w / 2, y: b.y === TOP ? 470 : 530 };
}

// The keyboard grid: 14 columns (six points, the bar, six points, the tray) by two rows.
function cellOf(slot, bottom) {
  if (!isPoint(slot)) return { col: slot.startsWith('bar') ? 6 : 13, row: sideOfSlot(slot) === bottom ? 1 : 0 };
  const p = layout(slot, 0, bottom);
  return { col: p.x < 550 ? Math.floor((p.x - LEFT) / PW) : Math.floor((p.x - 650) / PW) + 7, row: p.y < MID ? 0 : 1 };
}

const ALL_SLOTS = [...Array(24).keys(), 'bar1', 'bar2', 'off1', 'off2'];
const DIE_GAP = 86;
const DIE_HALF = 36;   // half a die's side: facing straight up, a die is 72 across, as the flat ones were
const PIPS = [[], [[0, 0]], [[-1, -1], [1, 1]], [[-1, -1], [0, 0], [1, 1]], [[-1, -1], [1, -1], [-1, 1], [1, 1]],
  [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]]];

// ------------------------------------------------------------------ element helpers

// Builds an SVG element: attrs are set as attributes (null/undefined skipped),
// children appended, a string child becomes the text.
function mk(tag, attrs = {}, ...kids) {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) if (attrs[k] != null) e.setAttribute(k, attrs[k]);
  for (const kid of kids) {
    if (kid == null) continue;
    if (typeof kid === 'string' || typeof kid === 'number') e.textContent = String(kid); else e.appendChild(kid);
  }
  return e;
}
const place = (e, p) => { e.style.transform = `translate(${p.x}px, ${p.y}px)`; return e; };
const fill = side => `url(#gS${side})`;
const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export class BoardView {
  // onDice: the dice waiting to be rolled were clicked, or Enter or Space pressed on them (state.rollable).
  constructor(el, { onPoint = () => {}, onHover = () => {}, onCursor = () => {}, onActivate = null, onDice = () => {} } = {}) {
    this.onPoint = onPoint; this.onHover = onHover; this.onCursor = onCursor; this.onDice = onDice;
    this.onActivate = onActivate || (slot => this.onPoint(slot));   // Enter on the cursor: a click, unless the page says more
    this.quiet = false;               // the cursor is being set up by the page, not moved by the player: no readout
    this.bottom = 0;                  // set by the first render
    this.cursor = null; this.focused = false; this.hoverSlot = null; this.locate = null;
    this.state = null; this.checkerKey = null;

    const defs = mk('defs');
    for (const side of [1, 2]) {
      defs.appendChild(mk('radialGradient', { id: 'gS' + side, cx: '38%', cy: '32%', r: '78%' },
        ...LOOK[side].stops.map(([o, c]) => mk('stop', { offset: o, 'stop-color': c }))));
    }
    // The felt is lit from the middle of each half and darkens to its edges.
    defs.appendChild(mk('radialGradient', { id: 'gFelt', cx: '50%', cy: '50%', r: '75%' },
      mk('stop', { offset: 0, 'stop-color': FELT[0] }), mk('stop', { offset: 0.6, 'stop-color': FELT[1] }), mk('stop', { offset: 1, 'stop-color': FELT[2] })));
    defs.appendChild(mk('linearGradient', { id: 'gFrame', x1: 0, y1: 0, x2: 1, y2: 1 },
      mk('stop', { offset: 0, 'stop-color': WOOD[0] }), mk('stop', { offset: 0.5, 'stop-color': WOOD[1] }), mk('stop', { offset: 1, 'stop-color': WOOD[2] })));
    defs.appendChild(mk('linearGradient', { id: 'gBar', x1: 0, y1: 0, x2: 1, y2: 0 },
      mk('stop', { offset: 0, 'stop-color': WOOD[2] }), mk('stop', { offset: 0.5, 'stop-color': WOOD[0] }), mk('stop', { offset: 1, 'stop-color': WOOD[2] })));
    // A point runs from its base (full colour) to its tip (deeper): one gradient for each row.
    for (const k of ['a', 'b']) {
      for (const row of [0, 1]) {
        defs.appendChild(mk('linearGradient', { id: 'gPt' + k + row, x1: 0, y1: row, x2: 0, y2: 1 - row },
          mk('stop', { offset: 0, 'stop-color': POINT[k][0] }), mk('stop', { offset: 1, 'stop-color': POINT[k][1] })));
      }
    }
    defs.appendChild(mk('filter', { id: 'fShadow', x: '-20%', y: '-20%', width: '140%', height: '140%' },
      mk('feDropShadow', { dx: 2, dy: 4, stdDeviation: 3, 'flood-color': '#04150b', 'flood-opacity': 0.45 })));

    const stat = mk('g', { class: 'static' },
      mk('rect', { width: W, height: H, rx: 18, fill: 'url(#gFrame)' }),
      mk('rect', { class: 'inlay', x: 5, y: TOP - 5, width: 1290, height: BOT - TOP + 10, rx: 8, fill: 'none', stroke: BRASS }),
      mk('rect', { class: 'felt', x: LEFT, y: TOP, width: 540, height: BOT - TOP, fill: 'url(#gFelt)' }),
      mk('rect', { class: 'felt', x: BARX + 50, y: TOP, width: 540, height: BOT - TOP, fill: 'url(#gFelt)' }),
      mk('rect', { class: 'bar', x: BARX - 50, y: TOP, width: 100, height: BOT - TOP, fill: 'url(#gBar)' }),
      mk('line', { class: 'hinge', x1: BARX, y1: TOP, x2: BARX, y2: BOT }),
      mk('rect', { class: 'tray', x: TRAYX - 44, y: TOP, width: 88, height: 440, rx: 6 }),
      mk('rect', { class: 'tray', x: TRAYX - 44, y: 520, width: 88, height: 440, rx: 6 }));
    for (const row of [0, 1]) {
      for (let c = 0; c < 12; c++) {
        const x = c < 6 ? 55 + c * PW : 695 + (c - 6) * PW, base = row ? BOT : TOP, tip = row ? 520 : 480;
        const k = (c + row) % 2 ? 'a' : 'b';
        stat.appendChild(mk('polygon', { class: 'pt-' + k, fill: `url(#gPt${k}${row})`, points: `${x - 45},${base} ${x + 45},${base} ${x},${tip}` }));
      }
    }
    for (const x of [LEFT, BARX + 50]) stat.appendChild(mk('rect', { class: 'felt-edge', x: x + 3, y: TOP + 3, width: 534, height: BOT - TOP - 6 }));

    const names = ['numbers', 'pips', 'checkers', 'ghosts', 'arrows', 'targets', 'marks', 'dice', 'cube', 'locate', 'cursor', 'hits', 'roll', 'tips'];
    this.layers = {};
    for (const n of names) this.layers[n] = mk('g', { class: 'l-' + n });
    this.layers.checkers.setAttribute('filter', 'url(#fShadow)');
    for (const n of ['numbers', 'pips', 'locate', 'cursor']) this.layers[n].setAttribute('pointer-events', 'none');
    for (const n of ['ghosts', 'arrows', 'targets', 'marks', 'dice', 'cube']) this.layers[n].setAttribute('pointer-events', 'none');
    this.layers.hits.setAttribute('class', 'l-hits');
    // The button to click for a roll: a pill reading "Click to roll", with no
    // dice in it (faded dice read as the last turn's). Above the click areas,
    // built once and shown or hidden, so a focus on it survives a redraw.
    const pw = 340, ph = 104;
    this.rollText = mk('text', { class: 'roll-label', x: 0, y: 0 }, 'Click to roll');
    this.rollBtn = mk('g', { class: 'roll-dice', role: 'button', tabindex: 0, 'aria-label': 'Roll the dice', 'data-roll': 1, display: 'none' },
      mk('rect', { class: 'roll-pill', x: -pw / 2, y: -ph / 2, width: pw, height: ph, rx: ph / 2 }),
      this.rollText,
      mk('rect', { class: 'roll-hit', 'data-roll': 1, x: -pw / 2, y: -ph / 2, width: pw, height: ph, rx: ph / 2 }));
    this.layers.roll.appendChild(this.rollBtn);

    this.svg = mk('svg', {
      class: 'board-svg', viewBox: `0 0 ${W} ${H}`, role: 'application', tabindex: 0,
      'aria-label': 'Game board. Arrow keys move the cursor, Enter selects.',
    }, defs, stat, ...names.map(n => this.layers[n]));
    el.textContent = '';
    el.appendChild(this.svg);

    const slotAt = e => (e.target && e.target.getAttribute && e.target.getAttribute('data-slot')) || null;
    const parse = s => s === null ? null : (/^\d+$/.test(s) ? +s : s);
    this.svg.addEventListener('pointermove', e => {
      if (e.pointerType === 'touch') return; // no hover on touch: a tap selects
      const s = parse(slotAt(e));
      if (s !== this.hoverSlot) { this.hoverSlot = s; this.onHover(s); }
    });
    this.svg.addEventListener('pointerleave', () => { if (this.hoverSlot !== null) { this.hoverSlot = null; this.onHover(null); } });
    const atDice = e => !!(e.target && e.target.getAttribute && e.target.getAttribute('data-roll') !== null);
    this.svg.addEventListener('click', e => {
      if (atDice(e)) { if (this.rollable) this.onDice(); return; }
      const s = parse(slotAt(e));
      if (s !== null) this.onPoint(s);
    });
    // Mouse clicks shouldn't take keyboard focus: the arrows keep stepping through the game.
    this.svg.addEventListener('mousedown', e => e.preventDefault());
    this.svg.addEventListener('focus', () => {
      this.focused = true;
      if (this.cursor === null) this.cursor = slotOf(this.bottom || 1, 5);
      if (this.quiet) this.drawCursor(); else this.moveCursor({ dx: 0, dy: 0 });
    });
    this.svg.addEventListener('blur', () => { this.focused = false; this.hoverSlot = null; this.drawCursor(); this.onHover(null); });
    this.svg.addEventListener('keydown', e => {
      // The focus is on the dice: Enter and Space roll, once however long they are held; every other key is the page's.
      if (atDice(e)) {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        if (!e.repeat && this.rollable) this.onDice();
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      if (e.repeat && e.key.startsWith('Arrow')) { e.preventDefault(); e.stopPropagation(); return; }   // a held arrow moves once
      const d = { ArrowLeft: { dx: -1, dy: 0 }, ArrowRight: { dx: 1, dy: 0 }, ArrowUp: { dx: 0, dy: -1 }, ArrowDown: { dx: 0, dy: 1 } }[e.key];
      if (d) this.moveCursor(d);
      // Enter acts once however long it is held. Space is not the board's: it rolls (src/page/keys.js).
      else if (e.key === 'Enter' && this.cursor !== null) { if (!e.repeat) this.onActivate(this.cursor); }
      else return;
      e.preventDefault();
      e.stopPropagation();
    });
  }

  setLabel(text) { if (this.svg.getAttribute('aria-label') !== text) this.svg.setAttribute('aria-label', text); }

  // Puts keyboard focus on the board without saying what the cursor is on: the
  // page has just said something else (a roll), and the player did not move.
  focusBoard() {
    if (!this.svg.focus) return;
    this.quiet = true;
    try { this.svg.focus({ preventScroll: true }); } finally { this.quiet = false; }
  }

  // The cursor moves over a grid of 14 columns by 2 rows, in screen order, the
  // board turned so the bottom side's home board is bottom right: along the
  // bottom row from the left, the outer board (6 points), the bar, the bottom
  // side's home board (6 points), the tray; the top row the same from the left.
  // Left and Right step along the row, Up and Down switch rows in the same
  // column, and the ends stop. The bar and the tray of each side are in that
  // side's row (bar1 and off1 in the bottom row when side 1 is at the bottom).
  // delta: a number (steps along the row) or { dx, dy }; dy -1 is the upper row, +1 the lower.
  moveCursor(delta) {
    const { dx, dy } = typeof delta === 'number' ? { dx: delta, dy: 0 } : delta;
    const b = this.bottom || 1;
    if (this.cursor === null) this.cursor = slotOf(b, 5);
    const at = cellOf(this.cursor, b);
    const col = Math.max(0, Math.min(13, at.col + dx)), row = Math.max(0, Math.min(1, at.row + dy));
    const slot = ALL_SLOTS.find(s => { const c = cellOf(s, b); return c.col === col && c.row === row; });
    this.setCursor(slot === undefined ? this.cursor : slot);
  }

  focusSlot(slot) {
    this.setCursor(slot);
    if (this.svg.focus) this.svg.focus();
  }

  setCursor(slot) {
    this.cursor = slot;
    this.drawCursor();
    this.onHover(slot);                  // the same preview a mouse gets
    this.onCursor(slot);
  }

  drawCursor() {
    const l = this.layers.cursor;
    if (!this.focused || this.cursor === null || !this.bottom) { l.replaceChildren(); return; }
    const b = box(this.cursor, this.bottom);
    l.replaceChildren(mk('rect', { class: 'cursor', x: b.x + 4, y: b.y + 4, width: b.w - 8, height: b.h - 8, rx: 12 }));
  }

  // The click areas follow the orientation, so they are rebuilt when it changes.
  buildHits(bottom) {
    this.bottom = bottom;
    this.layers.hits.replaceChildren(...ALL_SLOTS.map(s => {
      const b = box(s, bottom);
      return mk('rect', { class: 'hit', 'data-slot': s, x: b.x, y: b.y, width: b.w, height: b.h });
    }));
  }

  // s: {
  //   pos,                       a Position (board.js); pos.turn is the side to move
  //   bottom,                    the side whose home board is bottom right (1 or 2)
  //   dice,                      [a, b] or null; doubles show four dice; shown on the mover's half
  //   rolling,                   while the dice are in the air: `dice` are the roll they will land on, drawn as two dice
  //                              (a double too), none dimmed, without the note; { t, spins: [spin, spin] } draws each die
  //                              t (0 to 1) of the way through its spin (cube3d.js spinPose), true draws them at rest
  //   rollable,                  true when the dice wait to be rolled: a pill reading "Click to roll" (no dice in it),
  //                              a button (focusable, named "Roll the dice") that calls onDice; not while rolling
  //   rollSide,                  optional 1 or 2: the half those dice are on instead of pos.turn's (the opening roll)
  //   rollLabel,                 optional: the words on that button ("Tap to roll" on a touch screen); "Click to roll" without
  //   movable,                   [slot], optional: a soft yellow ring on the top checker of each of the mover's points (or the
  //                              bar) that can move with the dice left; the page leaves it out while a checker is picked up
  //   used,                      array of booleans, one per die shown (2, or 4 for doubles); true = played, dimmed
  //   cube: { value, owner, offered, label },  value is printed as given (a centred cube reads 1); owner 0 centred, else
  //                              near that side's edge; offered: pos.turn has doubled, drawn mid-way in the other side's half;
  //                              label: what the cube means, its accessible name and its tooltip
  //   selected,                  a slot, ringed on its top checker
  //   targets,                   [slot], rings where the next checker lands (round the blot when it hits one)
  //   marks,                     [{ slot, color, label }] badges
  //   ghost,                     [{ slot, side, color? }] translucent checkers, a previewed play; color: a ring of it round the checker
  //   last,                      [{ fromSlot, toSlot, side, color? }] arrows; color: stroke and fill, in place of the side's colour
  //   numbers, pips,             booleans: point numbers (the mover's numbering) and pip counts
  //   animate,                   { steps, side } | null: steps as board.js makes them (from, to, hit) in the mover's own numbering
  //   cursor,                    a slot to put the keyboard cursor on; null clears it, undefined leaves it
  //   locate,                    a slot the coach's text is pointing at, ringed; null clears it, undefined leaves it
  //   diceSide,                  optional 1 or 2: draw the dice on that side's half instead of pos.turn's (the AI's dice stay up)
  //   diceNote }                optional words printed under the dice (how lucky the roll was)
  // render is idempotent: the checkers are rebuilt, and a move animated, only when the position, the
  // orientation or the animate value (compared by content, not identity) changes. So the page may build
  // a fresh equal animate object on every render; the same steps on a different position do play again.
  // With animate null the final position is drawn at once; with it, each moved
  // checker is placed at its start and a CSS transition carries it to where
  // the DOM already says it ends.
  render(s) {
    this.state = s;
    const bottom = s.bottom || 1;
    if (bottom !== this.bottom) this.buildHits(bottom);
    if (s.cursor !== undefined) this.cursor = s.cursor;
    const pos = s.pos;
    this.drawNumbers(s, bottom);
    this.drawPips(s, bottom);

    // Checkers are rebuilt only when the position, the orientation or the
    // animation changes, so a hover redraw doesn't restart a move in progress.
    const key = `${bottom}|${pos.pts[1].join()}|${pos.pts[2].join()}|${s.animate ? JSON.stringify(s.animate) : ''}`;
    if (key !== this.checkerKey) {
      this.checkerKey = key;
      this.drawCheckers(s, bottom);
    }
    this.drawGhosts(s, bottom);
    this.drawArrows(s, bottom);
    this.drawTargets(s, bottom);
    this.drawMarks(s, bottom);
    this.drawDice(s, bottom);
    this.drawRoll(s, bottom);
    this.drawCube(s, bottom);
    this.drawLocate(s);
    this.drawCursor();
  }

  // A point the coach's text points at (hovered or focused there): ringed like the cursor, in another colour.
  drawLocate(s) {
    if (s.locate !== undefined) this.locate = s.locate;
    const l = this.layers.locate;
    if (this.locate === null || !this.bottom) { l.replaceChildren(); return; }
    const b = box(this.locate, this.bottom);
    l.replaceChildren(mk('rect', { class: 'locate', x: b.x + 4, y: b.y + 4, width: b.w - 8, height: b.h - 8, rx: 12 }));
  }

  drawNumbers(s, bottom) {
    const l = this.layers.numbers;
    if (!s.numbers) { l.replaceChildren(); return; }
    const t = s.pos.turn;
    l.replaceChildren(...[...Array(24).keys()].map(slot => {
      const p = layout(slot, 0, bottom);
      return mk('text', { class: 'pt-num', x: p.x, y: p.y < MID ? 22 : 980 }, t === 1 ? slot + 1 : 24 - slot);
    }));
  }

  drawPips(s, bottom) {
    const l = this.layers.pips;
    if (!s.pips) { l.replaceChildren(); return; }
    l.replaceChildren(...[1, 2].map(side =>
      mk('text', { class: 'pipct s' + side, x: TRAYX, y: side === bottom ? 984 : 20 }, `Pips ${s.pos.pips(side)}`)));
  }

  // One group per checker on the board, positioned by a CSS transform; the
  // checkers borne off are flat pieces in the tray. Returns the elements per
  // slot in stack order.
  drawCheckers(s, bottom) {
    const pos = s.pos, stacks = new Map(), els = [];
    const add = (slot, e) => { (stacks.get(slot) || stacks.set(slot, []).get(slot)).push(e); els.push(e); };
    for (const side of [1, 2]) {
      for (let i = 0; i <= BAR; i++) {
        const n = pos.pts[side][i], slot = slotOf(side, i);
        for (let k = 0; k < n; k++) {
          const g = place(mk('g', { class: 'checker s' + side, 'data-side': side, 'data-at': slot },
            mk('circle', { r: R, fill: fill(side), stroke: LOOK[side].stroke, 'stroke-width': 2 }),
            mk('circle', { class: 'groove', r: R - 13, fill: 'none', stroke: LOOK[side].ring, 'stroke-width': 3 })), layout(slot, k, bottom));
          if (k === n - 1 && n > 5) g.appendChild(mk('text', { class: 'count', fill: LOOK[side].ink }, n));
          add(slot, g);
        }
      }
      const off = pos.off(side), slot = 'off' + side;
      for (let k = 0; k < off; k++) {
        add(slot, place(mk('g', { class: 'borne s' + side, 'data-side': side, 'data-at': slot },
          mk('rect', { x: -40, y: -11, width: 80, height: 22, rx: 6, fill: fill(side), stroke: LOOK[side].stroke, 'stroke-width': 2 })), layout(slot, k, bottom)));
      }
    }
    this.layers.checkers.replaceChildren(...els);
    if (s.animate && s.animate.steps && s.animate.steps.length && !reducedMotion()) this.animate(s, bottom, stacks);
  }

  // Sends the checkers a turn moved from where they were to where they are. The
  // DOM already holds the end state; this only offsets the moved checkers and
  // lets a transition carry them back, a leg after another. A checker that
  // took several steps (24/18, then 18/13) glides straight over the total.
  animate(s, bottom, stacks) {
    const { steps, side } = s.animate, pos = s.pos;
    const legs = [];                      // one per checker that ended somewhere: { from, to, first, n }
    steps.forEach((st, i) => {
      const from = slotOf(side, st.from), to = slotOf(side, st.to);
      const chain = legs.find(g => g.to === from && g.open);
      if (chain) { chain.to = to; chain.n++; if (st.to === OFF) chain.open = false; } else legs.push({ from, to, first: i, n: 1, open: st.to !== OFF });
      if (st.hit) legs.push({ from: to, to: 'bar' + (3 - side), first: i, n: 1, open: false, hit: true });
    });
    const free = new Map([...stacks].map(([k, v]) => [k, v.slice()]));
    const count = slot => (stacks.get(slot) || []).length;
    const moves = [];
    for (const g of legs) {
      const mine = free.get(g.to);
      if (!mine || !mine.length) continue;
      const e = mine.pop();
      const start = layout(g.from, count(g.from), bottom);
      moves.push({ e, start, end: layout(g.to, mine.length, bottom), delay: g.first * 240, dur: 180 * g.n });
    }
    for (const m of moves) { m.e.style.transition = 'none'; place(m.e, m.start); }
    if (this.svg.getBoundingClientRect) this.svg.getBoundingClientRect();   // commit the start before the end is set
    for (const m of moves) { m.e.style.transition = `transform ${m.dur}ms ease-in-out ${m.delay}ms`; place(m.e, m.end); }
  }

  drawGhosts(s, bottom) {
    const used = new Map();
    this.layers.ghosts.replaceChildren(...(s.ghost || []).map(({ slot, side, color }) => {
      const have = isPoint(slot) ? s.pos.pts[side][pointOf(side, slot)] : 0;
      const n = used.get(slot + ':' + side) || 0;
      used.set(slot + ':' + side, n + 1);
      const p = layout(slot, have + n, bottom);
      return place(mk('g', { class: (slot === 'off' + side ? 'borne ghost s' : 'checker ghost s') + side },
        slot === 'off' + side
          ? mk('rect', { x: -40, y: -11, width: 80, height: 22, rx: 6, fill: fill(side), ...(color && { stroke: color, 'stroke-width': 6 }) })
          : mk('circle', { r: R, fill: fill(side), ...(color && { stroke: color, 'stroke-width': 6 }) })), p);
    }));
  }

  drawArrows(s, bottom) {
    this.layers.arrows.replaceChildren(...(s.last || []).map(({ fromSlot, toSlot, side, color }) => {
      const a = layout(fromSlot, 1, bottom), b = layout(toSlot, 1, bottom);
      const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len;
      // End short of the target's middle and finish with a head.
      const ex = b.x - ux * 30, ey = b.y - uy * 30, sx = a.x + ux * 30, sy = a.y + uy * 30;
      const col = color || ARROW[side] || ARROW[1];
      const head = `${ex + ux * 22},${ey + uy * 22} ${ex - uy * 14},${ey + ux * 14} ${ex + uy * 14},${ey - ux * 14}`;
      return mk('g', { class: 'arrow s' + side, stroke: col, fill: col },
        mk('line', { x1: sx, y1: sy, x2: ex, y2: ey, 'stroke-width': 9, 'stroke-linecap': 'round', opacity: 0.8 }),
        mk('polygon', { points: head, stroke: 'none', opacity: 0.8 }));
    }));
  }

  // Count of a side's checkers on a slot.
  static on(pos, slot, side) {
    return isPoint(slot) ? pos.pts[side][pointOf(side, slot)] : slot === 'bar' + side ? pos.pts[side][BAR] : slot === 'off' + side ? pos.off(side) : 0;
  }

  drawTargets(s, bottom) {
    const out = [], pos = s.pos, me = pos.turn, you = 3 - me;
    // The checkers that can move: a soft yellow ring, under the selection and the destinations.
    for (const slot of s.movable || []) {
      const n = String(slot).startsWith('off') ? 0 : BoardView.on(pos, slot, me);
      if (!n) continue;
      const p = layout(slot, n - 1, bottom);
      out.push(mk('circle', { class: 'movable', cx: p.x, cy: p.y, r: R + 1 }));
    }
    if (s.selected != null && s.selected !== '') {
      const n = BoardView.on(pos, s.selected, 1) + BoardView.on(pos, s.selected, 2);
      if (n > 0 && !String(s.selected).startsWith('off')) {
        const p = layout(s.selected, n - 1, bottom);
        out.push(mk('circle', { class: 'selected', cx: p.x, cy: p.y, r: R + 5 }));
      }
    }
    for (const slot of s.targets || []) {
      if (String(slot).startsWith('off')) {
        const b = box(slot, bottom);
        out.push(mk('rect', { class: 'target tray', x: b.x + 4, y: b.y + 4, width: b.w - 8, height: b.h - 8, rx: 10 }));
        continue;
      }
      const blot = BoardView.on(pos, slot, you) > 0;
      const p = layout(slot, blot ? 0 : BoardView.on(pos, slot, me), bottom);
      out.push(mk('circle', { class: blot ? 'target hit' : 'target', cx: p.x, cy: p.y, r: R + 4 }));
    }
    this.layers.targets.replaceChildren(...out);
  }

  drawMarks(s, bottom) {
    this.layers.marks.replaceChildren(...(s.marks || []).map(m => {
      const p = markAt(m.slot, bottom);
      return mk('g', { class: 'mark', transform: `translate(${p.x} ${p.y})` },
        mk('circle', { r: 27, fill: m.color }), m.label != null ? mk('text', { class: 'mark-label' }, m.label) : null);
    }));
  }

  // One die, a cube in `pose` (cube3d.js; at rest by default: v to the front, straight on), at (x, y):
  // its outline, then each face it shows, mapped from a flat face, shaded by the light. data-value is the
  // face most turned to the viewer.
  die(v, x, y, cls, pose = restPose(v)) {
    const g = mk('g', { class: cls, 'data-value': frontValue(pose), transform: `translate(${x} ${y})` },
      mk('polygon', { class: 'die-body', points: outline(pose, DIE_HALF).map(p => p.map(c => c.toFixed(1)).join(',')).join(' ') }));
    for (const f of cubeFaces(pose, DIE_HALF)) {
      const face = mk('g', { class: 'die-face', transform: `matrix(${f.matrix.map(c => +c.toFixed(4)).join(' ')})` },
        mk('rect', { class: 'face', x: -36, y: -36, width: 72, height: 72, rx: 9 }));
      for (const [px, py] of PIPS[f.value]) face.appendChild(mk('circle', { class: 'pip', cx: px * 20, cy: py * 20, r: 7 }));
      const dark = Math.max(0, 0.85 - f.light) * 0.5;   // the front at rest barely, its side the most
      if (dark > 0.01) face.appendChild(mk('rect', { class: 'shade', x: -36, y: -36, width: 72, height: 72, rx: 9, 'fill-opacity': +dark.toFixed(3) }));
      g.appendChild(face);
    }
    return g;
  }

  drawDice(s, bottom) {
    const l = this.layers.dice;
    if (!s.dice) { l.replaceChildren(); return; }
    const [a, b] = s.dice, shown = a === b && !s.rolling ? [a, a, a, a] : [a, b];
    const cx = HALF_X[(s.diceSide || s.pos.turn) === bottom ? 1 : 0];
    const spin = s.rolling && s.rolling.spins;
    const kids = shown.map((v, i) => this.die(v, cx + (i - (shown.length - 1) / 2) * DIE_GAP, MID,
      s.rolling ? 'die rolling' : s.used && s.used[i] ? 'die used' : 'die', spin ? spinPose(v, spin[i], s.rolling.t) : undefined));
    if (s.diceNote && !s.rolling) kids.push(mk('text', { class: 'dice-note', x: cx, y: MID + 66 }, s.diceNote));
    l.replaceChildren(...kids);
  }

  // The dice waiting to be rolled, on the roller's half.
  drawRoll(s, bottom) {
    this.rollable = !!s.rollable && !s.rolling;
    const g = this.rollBtn;
    if (!this.rollable) { if (g.getAttribute('display') !== 'none') g.setAttribute('display', 'none'); return; }
    const words = s.rollLabel || 'Click to roll';
    if (this.rollText.textContent !== words) this.rollText.textContent = words;
    const at = `translate(${HALF_X[(s.rollSide || s.pos.turn) === bottom ? 1 : 0]} ${MID})`;
    if (g.getAttribute('transform') !== at) g.setAttribute('transform', at);
    if (g.getAttribute('display') !== 'inline') g.setAttribute('display', 'inline');
  }

  drawCube(s, bottom) {
    const l = this.layers.cube, tips = this.layers.tips, c = s.cube;
    if (!c) { l.replaceChildren(); tips.replaceChildren(); return; }
    let x = BARX, y = MID;
    if (c.offered) { x = HALF_X[s.pos.turn === bottom ? 0 : 1]; }
    else if (c.owner) y = c.owner === bottom ? 952 : 48;
    const v = c.value;
    const named = c.label ? { role: 'img', 'aria-label': c.label } : {};
    l.replaceChildren(mk('g', { class: c.offered ? 'cube offered' : 'cube', 'data-owner': c.owner, transform: `translate(${x} ${y})`, ...named },
      mk('rect', { x: -32, y: -32, width: 64, height: 64, rx: 9 }),
      mk('text', { class: 'cube-v', 'font-size': v >= 64 ? 30 : 38 }, v)));
    // The tooltip. The click areas lie over the cube, so it gets areas of its
    // own on top of them: for each slot the cube covers, the part of the cube
    // over it, which clicks and hovers as that slot does and carries the title.
    const over = [];
    if (c.label) {
      for (const slot of ALL_SLOTS) {
        const b = box(slot, bottom);
        const x0 = Math.max(x - 32, b.x), x1 = Math.min(x + 32, b.x + b.w), y0 = Math.max(y - 32, b.y), y1 = Math.min(y + 32, b.y + b.h);
        if (x1 > x0 && y1 > y0) over.push(mk('rect', { class: 'cube-tip', 'data-slot': slot, x: x0, y: y0, width: x1 - x0, height: y1 - y0 }, mk('title', {}, c.label)));
      }
    }
    tips.replaceChildren(...over);
  }
}
