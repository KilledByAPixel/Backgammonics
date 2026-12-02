// The board (src/view.js): its geometry, and its DOM through a stub document.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { layout, slotOf, pointOf, BoardView } from '../src/view.js';
import { Position, BAR } from '../src/board.js';
import { setup } from './helpers.js';

test('slots and each side\'s points map both ways', () => {
  for (const side of [1, 2]) for (let i = -1; i <= 24; i++) assert.equal(pointOf(side, slotOf(side, i)), i);
  assert.equal(slotOf(1, 5), 5);
  assert.equal(slotOf(2, 5), 18, 'side 2\'s 6-point is side 1\'s 19-point');
  assert.equal(slotOf(2, 24), 'bar2');
  assert.equal(slotOf(1, -1), 'off1');
});

test('the home board of the bottom side is bottom right', () => {
  const ace = layout(0, 0, 1), six = layout(5, 0, 1), far = layout(23, 0, 1), mid = layout(12, 0, 1);
  assert.ok(ace.y > 500 && six.y > 500 && ace.x > six.x && six.x > 650, 'points 1-6 bottom right, 1 outermost');
  assert.ok(far.y < 500 && far.x > 650, 'point 24 top right');
  assert.ok(mid.y < 500 && mid.x < 650, 'point 13 top left');
  const flipped = layout(0, 0, 2);
  assert.ok(flipped.y < 500, 'with side 2 at the bottom, side 1\'s home is at the top');
});

test('checkers stack away from the edge and never overlap within five', () => {
  const ys = [0, 1, 2, 3, 4].map(i => layout(5, i, 1).y);
  for (let i = 1; i < 5; i++) assert.ok(ys[i - 1] - ys[i] >= 80, 'bottom points stack upward');
  const top = [0, 1].map(i => layout(18, i, 1).y);
  assert.ok(top[1] - top[0] >= 80, 'top points stack downward');
});

test('with side 2 at the bottom its home board is bottom right, and the bar and tray follow the sides', () => {
  const six = layout(slotOf(2, 5), 0, 2), ace = layout(slotOf(2, 0), 0, 2);
  assert.ok(six.y > 500 && ace.y > 500 && ace.x > six.x && six.x > 650);
  assert.ok(layout('bar1', 0, 1).y > 500 && layout('bar2', 0, 1).y < 500);
  assert.ok(layout('bar1', 0, 2).y < 500 && layout('bar2', 0, 2).y > 500);
  assert.ok(layout('off2', 0, 2).y > 500 && layout('off1', 0, 2).y < 500);
  assert.ok(layout('off1', 0, 1).x > 1190, 'the tray is on the right whichever side is at the bottom');
  assert.equal(layout(7, 9, 1).y, layout(7, 4, 1).y, 'a tall stack piles on the fifth spot');
});

// ------------------------------------------------------------------ a stub document

class El {
  constructor(tag) { this.tag = tag; this.attrs = {}; this.kids = []; this.style = {}; this.on = {}; this.text = ''; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return k in this.attrs ? this.attrs[k] : null; }
  appendChild(c) { this.kids.push(c); return c; }
  replaceChildren(...c) { this.kids = c; }
  addEventListener(t, f) { this.on[t] = f; }
  set textContent(v) { this.kids = []; this.text = v; }
  get textContent() { return this.text; }
  get cls() { return (this.attrs.class || '').split(' '); }
  all(pred, out = []) { if (pred(this)) out.push(this); for (const k of this.kids) k.all(pred, out); return out; }
}
globalThis.document = { createElementNS: (ns, tag) => new El(tag) };

const mount = (opts = {}) => {
  const clicks = [], hovers = [], cursors = [], rolls = [];
  const root = new El('div');
  const view = new BoardView(root, { onPoint: s => clicks.push(s), onHover: s => hovers.push(s), onCursor: s => cursors.push(s), onDice: () => rolls.push(1), ...opts });
  return { root, view, clicks, hovers, cursors, rolls };
};
const base = pos => ({ pos, bottom: 1, dice: null, used: [], cube: { value: 1, owner: 0, offered: false }, selected: null, targets: [], marks: [], ghost: [], last: [], numbers: true, pips: true, animate: null, cursor: null });
const find = (root, cls) => root.all(e => e.cls.includes(cls));
const layer = (root, n) => root.all(e => e.cls.includes('l-' + n))[0];
const slotsOf = (root) => find(root, 'hit').map(e => e.attrs['data-slot']);

test('the start position: fifteen checkers a side, a hit area for every slot', () => {
  const { root, view } = mount();
  view.render(base(Position.start()));
  assert.equal(find(root, 's1').filter(e => e.cls.includes('checker')).length, 15);
  assert.equal(find(root, 's2').filter(e => e.cls.includes('checker')).length, 15);
  assert.equal(find(root, 'borne').length, 0);
  const slots = slotsOf(root);
  assert.equal(slots.length, 28);
  assert.deepEqual(new Set(slots), new Set([...Array(24).keys()].map(String).concat(['bar1', 'bar2', 'off1', 'off2'])));
  assert.equal(find(root, 'pt-num').length, 24, 'point numbers');
  assert.equal(find(root, 'pt-num')[0].text, '1', 'side 1 to move: its own numbering');
  assert.equal(find(root, 'pipct').map(e => e.text).join('|'), 'Pips 167|Pips 167');
  assert.equal(find(root, 'die').length, 0);
  const cube = find(root, 'cube')[0];
  assert.equal(cube.kids[1].text, '1', 'a centred cube reads 1');
  assert.equal(cube.attrs.transform, 'translate(600 500)');
  assert.equal(root.kids[0].attrs.tabindex, '0');
  assert.equal(root.kids[0].attrs.role, 'application');
  // each checker sits where layout puts it
  const c = find(root, 'checker').find(e => e.cls.includes('s1') && e.attrs['data-at'] === '5');
  assert.ok(c.style.transform.startsWith('translate(') && !c.style.transform.includes('NaN'));
});

test('a centred cube worth 1 reads 1', () => {
  const { root, view } = mount();
  view.render({ ...base(Position.start()), cube: { value: 1, owner: 0 } });
  assert.equal(find(root, 'cube-v')[0].text, '1');
});

test('an arrow takes a colour', () => {
  const { root, view } = mount();
  view.render({ ...base(Position.start()), last: [{ fromSlot: 12, toSlot: 7, side: 1, color: '#2f9e61' }] });
  const arrow = layer(root, 'arrows').kids[0];
  assert.equal(arrow.attrs.stroke, '#2f9e61');
  assert.equal(arrow.attrs.fill, '#2f9e61');
});

test('without a colour an arrow is drawn as before: its side\'s colour', () => {
  const { root, view } = mount();
  view.render({ ...base(Position.start()), last: [{ fromSlot: 12, toSlot: 7, side: 1 }, { fromSlot: 'bar2', toSlot: 20, side: 2 }] });
  const [a, b] = layer(root, 'arrows').kids;
  assert.equal(a.attrs.stroke, '#2f7fbf');
  assert.equal(a.attrs.fill, '#2f7fbf');
  assert.equal(b.attrs.stroke, '#d9822b');
  assert.equal(b.attrs.fill, '#d9822b');
});

test('a ghost takes a colour: a ring round the translucent checker; without one it has no ring', () => {
  const { root, view } = mount();
  view.render({ ...base(Position.start()), ghost: [{ slot: 7, side: 1, color: '#2f9e61' }, { slot: 9, side: 1 }, { slot: 'off1', side: 1, color: '#d2413a' }] });
  const [coloured, plain, borne] = find(root, 'ghost');
  const ring = g => g.all(e => e.attrs.stroke).map(e => [e.attrs.stroke, e.attrs['stroke-width']]);
  assert.deepEqual(ring(coloured), [['#2f9e61', '6']]);
  assert.deepEqual(ring(plain), []);
  assert.deepEqual(ring(borne), [['#d2413a', '6']], 'a checker borne off gets its ring too');
});

test('the numbers follow the side to move, and the board turns round with `bottom`', () => {
  const { root, view } = mount();
  const p = Position.start(2);
  view.render({ ...base(p), bottom: 2 });
  assert.equal(find(root, 'pt-num').find(e => +e.attrs.x === layout(0, 0, 2).x && +e.attrs.y < 500).text, '24', 'side 2 to move: slot 0 is its 24-point');
  const hits = find(root, 'hit');
  const h0 = hits.find(e => e.attrs['data-slot'] === '0');
  assert.equal(+h0.attrs.x, layout(0, 0, 2).x - 45);
  assert.ok(+h0.attrs.y < 500, 'side 1\'s home is at the top');
  assert.equal(find(root, 'pipct')[1].attrs.y, '984', 'the bottom side\'s count is below');
});

test('a mid-turn state: dice with the used one dimmed, a selection, targets, marks, ghosts and arrows', () => {
  const { root, view } = mount();
  const p = Position.start();
  view.render({
    ...base(p), dice: [3, 1], used: [true, false], selected: 12, targets: [9, 11, 'off1'],
    marks: [{ slot: 8, color: '#d2413a', label: 'x' }], ghost: [{ slot: 9, side: 1 }, { slot: 9, side: 1 }],
    last: [{ fromSlot: 'bar2', toSlot: 20, side: 2 }], cursor: 7,
  });
  const dice = find(root, 'die');
  assert.deepEqual(dice.map(d => d.attrs['data-value']), ['3', '1']);
  assert.deepEqual(dice.map(d => d.cls.includes('used')), [true, false]);
  const faces = dice[0].all(e => e.cls.includes('die-face'));
  assert.equal(faces.length, 3, 'a cube, slightly tilted: its front, a sliver of its top and of its side');
  assert.equal(faces.at(-1).all(e => e.cls.includes('pip')).length, 3, 'the front face, drawn last, shows the roll');
  assert.match(faces.at(-1).attrs.transform, /^matrix\(/);
  assert.equal(find(root, 'selected').length, 1);
  assert.equal(find(root, 'target').length, 3);
  assert.equal(find(root, 'target').filter(e => e.cls.includes('tray')).length, 1, 'bearing off lights the tray');
  assert.equal(find(root, 'mark').length, 1);
  assert.equal(find(root, 'ghost').length, 2);
  assert.equal(layer(root, 'arrows').kids.length, 1);
  assert.equal(find(root, 'checker').filter(e => !e.cls.includes('ghost')).length, 30, 'the position itself is unchanged');
  const ghosts = find(root, 'ghost');
  assert.ok(ghosts[0].style.transform !== ghosts[1].style.transform, 'ghosts stack');
  // the dice of side 1 (the bottom side) are in the right half
  assert.ok(+/translate\((\d+)/.exec(dice[0].attrs.transform)[1] > 650);
  view.render({ ...base(p), dice: [4, 4], used: [true, false, false, false] });
  assert.equal(find(root, 'die').length, 4, 'doubles show four dice');
  assert.equal(find(root, 'die').filter(d => d.cls.includes('used')).length, 1);
  view.render({ ...base(p), dice: [4, 4], bottom: 2 });
  assert.ok(+/translate\((\d+)/.exec(find(root, 'die')[0].attrs.transform)[1] < 650, 'side 1 on roll with side 2 at the bottom: dice on the left');
});

test('a target with a blot on it rings the blot', () => {
  const { root, view } = mount();
  const p = setup({ 6: 2 }, { 23: 1, 24: 14 }, 1);       // side 1's 6-point; side 2 has a blot on side 1's 1... (its 24 = slot 0 is side 2's 24)
  p.pts[2].fill(0); p.pts[2][23 - 3] = 1; p.pts[2][3] = 14; // side 2 blot on its point 20 = slot 3
  view.render({ ...base(p), targets: [3, 4] });
  const t = find(root, 'target');
  assert.equal(t.filter(e => e.cls.includes('hit')).length, 1);
});

test('checkers on the bar and in the tray', () => {
  const { root, view } = mount();
  const p = setup({ bar: 2, 6: 3, 8: 2 }, { bar: 1, 12: 4 }, 1);
  // side 1: 7 on board and the bar -> 8 off; side 2: 5 on board -> 10 off
  view.render(base(p));
  const on = side => find(root, 'checker').filter(e => e.cls.includes('s' + side)).length;
  assert.equal(on(1), 15 - p.off(1));
  assert.equal(on(2), 15 - p.off(2));
  assert.equal(find(root, 'borne').filter(e => e.cls.includes('s1')).length, p.off(1));
  assert.equal(find(root, 'borne').filter(e => e.cls.includes('s2')).length, p.off(2));
  const bar1 = find(root, 'checker').filter(e => e.cls.includes('s1') && e.attrs['data-at'] === 'bar1');
  assert.equal(bar1.length, 2);
  assert.equal(bar1[0].style.transform, `translate(600px, ${layout('bar1', 0, 1).y}px)`);
  assert.equal(slotsOf(root).length, 28);
});

test('a stack of more than five carries a count', () => {
  const { root, view } = mount();
  const p = setup({ 6: 8, 13: 7 }, { 24: 2 }, 1);
  p.pts[2].fill(0); p.pts[2][23] = 2;
  view.render(base(p));
  const counts = find(root, 'count');
  assert.deepEqual(counts.map(e => e.text), ['8', '7']);
  assert.equal(find(root, 'checker').filter(e => e.cls.includes('s1')).length, 15);
  const small = setup({ 6: 5, 8: 10 }, {}, 1);
  view.render(base(small));
  assert.deepEqual(find(root, 'count').map(e => e.text), ['10'], 'exactly five has no count');
});

test('an offered cube sits mid-way in the receiver\'s half; an owned one by its owner\'s edge', () => {
  const { root, view } = mount();
  const p = Position.start(1);
  view.render({ ...base(p), cube: { value: 2, owner: 0, offered: true } });
  const cube = find(root, 'cube')[0];
  assert.ok(cube.cls.includes('offered'));
  assert.equal(cube.attrs.transform, 'translate(280 500)', 'side 1 doubled; side 2 (top) receives, in the left half');
  assert.equal(cube.kids[1].text, '2');
  view.render({ ...base(p), cube: { value: 4, owner: 1, offered: false } });
  assert.equal(find(root, 'cube')[0].attrs.transform, 'translate(600 952)', 'owned by the bottom side: bottom of the bar');
  view.render({ ...base(p), cube: { value: 4, owner: 2, offered: false } });
  assert.equal(find(root, 'cube')[0].attrs.transform, 'translate(600 48)');
  view.render({ ...base(p), cube: null });
  assert.equal(find(root, 'cube').length, 0);
});

test('an animated play ends in the final position, with the moved checkers offset to start from', () => {
  const { root, view } = mount();
  const before = Position.start(1);
  const steps = [{ from: 12, to: 7, die: 5, hit: false }, { from: 7, to: 5, die: 2, hit: false }];
  // side 1's 13-point checker to the 8-point, on to the 6-point
  const after = before.clone(); after.pts[1][12]--; after.pts[1][5]++;
  const anim = { steps, side: 1 };
  view.render({ ...base(after), animate: anim });
  const moved = find(root, 'checker').filter(e => /transition/.test(JSON.stringify(e.style)) && e.style.transition !== 'none');
  assert.equal(moved.length, 1, 'one checker travels');
  assert.ok(/ms ease-in-out 0ms$/.test(moved[0].style.transition) && /360ms/.test(moved[0].style.transition), 'two legs of 180 ms');
  const end = layout(5, 5, 1);
  assert.equal(moved[0].style.transform, `translate(${end.x}px, ${end.y}px)`, 'the DOM already holds the end position');
  // rendering the same state again doesn't rebuild (and so restart) the checkers
  const kept = layer(root, 'checkers').kids[0];
  view.render({ ...base(after), animate: anim, targets: [1] });
  assert.equal(layer(root, 'checkers').kids[0], kept);
  // a hit sends the other side's checker from the point to the bar
  const hitFrom = Position.start(1);
  const w = hitFrom.clone(); w.pts[1][12]--; w.pts[1][17]++; w.pts[2][23 - 17] = 0; w.pts[2][BAR] = 1; w.pts[2][0] += 0;
  const hv = mount();
  hv.view.render({ ...base(w), animate: { steps: [{ from: 12, to: 17, die: 1, hit: true }], side: 1 } });
  const bar = find(hv.root, 'checker').filter(e => e.attrs['data-at'] === 'bar2');
  assert.equal(bar.length, 1);
  assert.ok(bar[0].style.transition && bar[0].style.transition !== 'none');
});

test('no animation: nothing is offset and no transitions are set', () => {
  const { root, view } = mount();
  view.render(base(Position.start()));
  assert.ok(find(root, 'checker').every(e => e.style.transition === undefined));
});

test('clicks, hover and the keyboard cursor', () => {
  const { root, view, clicks, hovers, cursors } = mount();
  view.render(base(Position.start()));
  const svg = root.kids[0];
  const hit = slot => find(root, 'hit').find(e => e.attrs['data-slot'] === String(slot));
  svg.on.click({ target: hit(5) }); svg.on.click({ target: hit('bar2') });
  assert.deepEqual(clicks, [5, 'bar2']);
  svg.on.pointermove({ target: hit(7) }); svg.on.pointermove({ target: hit(7) }); svg.on.pointermove({ target: hit('off1') });
  svg.on.pointerleave();
  assert.deepEqual(hovers, [7, 'off1', null]);
  svg.on.pointermove({ pointerType: 'touch', target: hit(3) });
  assert.equal(hovers.length, 3, 'touch has no hover');

  const key = (k) => { let stopped = false; svg.on.keydown({ key: k, preventDefault() { stopped = true; }, stopPropagation() {} }); return stopped; };
  svg.on.focus();
  assert.equal(cursors.at(-1), 5, 'starts on the bottom side\'s 6-point');
  assert.equal(layer(root, 'cursor').kids.length, 1);
  key('ArrowLeft'); assert.equal(cursors.at(-1), 'bar1', 'the bar sits left of the home board, in the bottom side\'s row');
  key('ArrowLeft'); assert.equal(cursors.at(-1), 6);
  key('ArrowUp'); assert.equal(cursors.at(-1), 17, 'the point straight above');
  key('ArrowRight'); assert.equal(cursors.at(-1), 'bar2', 'the top side\'s bar is in the top row');
  key('ArrowRight'); assert.equal(cursors.at(-1), 18);
  assert.ok(key('Enter')); assert.equal(clicks.at(-1), 18);
  view.moveCursor(-1); assert.equal(cursors.at(-1), 'bar2');
  view.focusSlot('off1'); assert.equal(cursors.at(-1), 'off1');
  for (let i = 0; i < 20; i++) key('ArrowDown');
  assert.equal(cursors.at(-1), 'off1', 'the bottom row is the bottom side\'s tray... off1');
  assert.ok(!key('x'));
  svg.on.blur();
  assert.equal(layer(root, 'cursor').kids.length, 0);
});

test('an aria label can be set', () => {
  const { root, view } = mount();
  view.setLabel('Your move');
  assert.equal(root.kids[0].attrs['aria-label'], 'Your move');
});

test('animation is keyed by value: an equal new animate object does not restart, a different position does', () => {
  const { root, view } = mount();
  const before = Position.start(1);
  const after = before.clone(); after.pts[1][12]--; after.pts[1][5]++;
  const steps = [{ from: 12, to: 7, die: 5, hit: false }, { from: 7, to: 5, die: 2, hit: false }];
  view.render({ ...base(after), animate: { steps: steps.map(s => ({ ...s })), side: 1 } });
  const kept = layer(root, 'checkers').kids[0];
  view.render({ ...base(after), animate: { steps: steps.map(s => ({ ...s })), side: 1 }, targets: [3] });
  assert.equal(layer(root, 'checkers').kids[0], kept, 'equal animate, fresh object: not rebuilt');
  const other = after.clone(); other.pts[1][7]--; other.pts[1][4]++;
  view.render({ ...base(other), animate: { steps, side: 1 } });
  assert.notEqual(layer(root, 'checkers').kids[0], kept, 'same steps, different position: rebuilt');
  view.render({ ...base(other), animate: null });
  assert.ok(find(root, 'checker').every(e => e.style.transition === undefined), 'animate null redraws the final position plainly');
});

test('dice can stay on the side that rolled; the cursor can be cleared; blur forgets the hover', () => {
  const { root, view, hovers } = mount();
  const p = Position.start(2);                       // side 2 to move, side 1 at the bottom
  const x = () => +/translate\((\d+)/.exec(find(root, 'die')[0].attrs.transform)[1];
  view.render({ ...base(p), dice: [5, 2] });
  assert.ok(x() < 650, 'default: the mover is the top side, left half');
  view.render({ ...base(p), dice: [5, 2], diceSide: 1 });
  assert.ok(x() > 650, 'diceSide 1: the bottom side\'s half');
  view.render({ ...base(p), dice: [5, 2], diceSide: 2 });
  assert.ok(x() < 650);
  view.render({ ...base(p), cursor: 7 });
  assert.equal(view.cursor, 7);
  view.render({ ...base(p), cursor: null });
  assert.equal(view.cursor, null);
  const svg = root.kids[0];
  svg.on.pointermove({ target: find(root, 'hit')[0] });
  svg.on.blur();
  svg.on.pointermove({ target: find(root, 'hit')[0] });
  assert.equal(hovers.filter(h => h === 0).length, 2, 'the same slot reports again after a blur');
});

test('a note under the dice (a lucky roll), on the half the dice are on', () => {
  const { root, view } = mount();
  const p = Position.start(2);
  view.render({ ...base(p), dice: [6, 6], diceSide: 1, diceNote: 'very lucky' });
  const note = find(root, 'dice-note');
  assert.equal(note.length, 1);
  assert.equal(note[0].textContent, 'very lucky');
  assert.ok(+note[0].attrs.x > 650 && +note[0].attrs.y > 540, 'under the dice, in the bottom side\'s half');
  view.render({ ...base(p), dice: [6, 6], diceSide: 1 });
  assert.equal(find(root, 'dice-note').length, 0);
  view.render({ ...base(p), diceNote: 'very lucky' });
  assert.equal(find(root, 'dice-note').length, 0, 'no dice, no note');
});

// ------------------------------------------------------------------ keyboard play

test('Enter acts on the cursor once however long it is held; Space is left for the page', () => {
  const acts = [];
  const { root, view, clicks } = mount({ onActivate: s => acts.push(s) });
  view.render(base(Position.start()));
  const svg = root.kids[0];
  const press = (key, repeat = false) => { let stopped = false; svg.on.keydown({ key, repeat, preventDefault() { stopped = true; }, stopPropagation() {} }); return stopped; };
  svg.on.focus();
  assert.ok(press('Enter')); assert.deepEqual(acts, [5]);
  assert.ok(press('Enter', true)); assert.deepEqual(acts, [5], 'a held Enter does not act again');
  assert.ok(!press(' '), 'Space bubbles up to roll');
  assert.ok(!press('Backspace'), 'Backspace bubbles up to undo');
  assert.deepEqual(clicks, [], 'with onActivate given, Enter is not also a click');
});

test('the page can put focus on the board without a readout, and ring a point the coach mentions', () => {
  const { root, view, cursors } = mount();
  view.render({ ...base(Position.start()), locate: 7 });
  const svg = root.kids[0];
  svg.focus = () => svg.on.focus();
  view.focusBoard();
  assert.equal(cursors.length, 0, 'no readout');
  assert.equal(layer(root, 'cursor').kids.length, 1, 'but the cursor is drawn');
  svg.on.keydown({ key: 'ArrowLeft', preventDefault() {}, stopPropagation() {} });
  assert.equal(cursors.length, 1, 'moving it reads out again');
  const ring = layer(root, 'locate').kids;
  assert.equal(ring.length, 1);
  assert.equal(ring[0].attrs.class, 'locate');
  view.render(base(Position.start()));
  assert.equal(layer(root, 'locate').kids.length, 1, 'an unset locate leaves the ring');
  view.render({ ...base(Position.start()), locate: null });
  assert.equal(layer(root, 'locate').kids.length, 0);
});

test('the arrows reach all 28 slots, with either side at the bottom', () => {
  for (const bottom of [1, 2]) {
    const { root, view, cursors } = mount();
    view.render({ ...base(Position.start()), bottom });
    const svg = root.kids[0], seen = new Set();
    svg.on.focus();
    const key = k => svg.on.keydown({ key: k, preventDefault() {}, stopPropagation() {} });
    for (const row of ['ArrowUp', 'ArrowDown']) {
      for (let i = 0; i < 14; i++) key('ArrowLeft');
      for (let i = 0; i < 14; i++) { key(row); seen.add(cursors.at(-1)); key('ArrowRight'); seen.add(cursors.at(-1)); }
    }
    assert.equal(seen.size, 28, `bottom ${bottom}: every point, bar and tray is reachable`);
    // Left to right along the bottom row: the outer board, the bar, the home board, the tray.
    for (let i = 0; i < 14; i++) key('ArrowLeft');
    key('ArrowDown');
    const row = [cursors.at(-1)];
    for (let i = 0; i < 13; i++) { key('ArrowRight'); row.push(cursors.at(-1)); }
    assert.equal(row[6], 'bar' + bottom, 'the bar is the seventh stop');
    assert.equal(row[13], 'off' + bottom, 'the tray is last');
    assert.equal(new Set(row).size, 14);
  }
});

test('a held arrow moves the cursor once; the slots live in a DOM-free module and view.js still exports them', async () => {
  const { root, view, cursors } = mount();
  view.render(base(Position.start()));
  const svg = root.kids[0];
  svg.on.focus();
  const n = cursors.length;
  svg.on.keydown({ key: 'ArrowRight', repeat: true, preventDefault() {}, stopPropagation() {} });
  assert.equal(cursors.length, n, 'a repeat does nothing');
  const slots = await import('../src/slots.js');
  assert.equal(slots.slotOf, slotOf);
  assert.equal(slots.pointOf, pointOf);
});

test('the cube says what it means: a name for screen readers, and a tooltip where the pointer finds it', () => {
  const { root, view, clicks } = mount();
  const label = 'The cube is in the middle: this game is worth 1 point.';
  view.render({ ...base(Position.start()), cube: { value: 1, owner: 0, offered: false, label } });
  const cube = find(root, 'cube')[0];
  assert.equal(cube.attrs.role, 'img');
  assert.equal(cube.attrs['aria-label'], label);
  assert.equal(cube.kids.find(k => k.tag === 'text').text, '1', 'a centred cube reads 1');
  // The click areas lie over the cube, so its tooltip is on areas of its own, on top of them:
  // one for each slot the cube covers, which clicks and hovers as that slot does.
  const tips = find(root, 'cube-tip');
  assert.deepEqual(tips.map(t => t.attrs['data-slot']).sort(), ['bar1', 'bar2'], 'in the middle the cube lies across both halves of the bar');
  for (const t of tips) {
    assert.equal(t.kids.find(k => k.tag === 'title').text, label);
    assert.ok(+t.attrs.width > 0 && +t.attrs.height > 0);
  }
  assert.equal(layer(root, 'tips'), root.kids[0].kids.at(-1), 'above the click areas');
  root.kids[0].on.click({ target: tips[0] });
  assert.deepEqual(clicks, [tips[0].attrs['data-slot']], 'a click on the cube is a click on the slot under it');
  assert.equal(slotsOf(root).length, 28, 'the slots keep their own areas');

  // Owned: by its owner's edge of the bar, over that side's half only.
  const owned = 'The cube is on 2: this game is worth 2 points. Only you may double.';
  view.render({ ...base(Position.start()), cube: { value: 2, owner: 1, offered: false, label: owned } });
  assert.equal(find(root, 'cube')[0].attrs['aria-label'], owned);
  assert.deepEqual(find(root, 'cube-tip').map(t => t.attrs['data-slot']), ['bar1']);
  assert.equal(find(root, 'cube-tip')[0].kids[0].text, owned);
  // Without a label, or without a cube, there is nothing to say.
  view.render({ ...base(Position.start()), cube: { value: 2, owner: 1, offered: false } });
  assert.equal(find(root, 'cube')[0].attrs['aria-label'], undefined);
  assert.equal(find(root, 'cube-tip').length, 0);
  view.render({ ...base(Position.start()), cube: null });
  assert.equal(find(root, 'cube-tip').length, 0);
});

// ------------------------------------------------------------------ dice to click, a roll in the air, checkers that can move

const rollBtn = root => find(root, 'roll-dice')[0];
const shownBtn = root => rollBtn(root).attrs.display !== 'none';

test('rollable: a "Click to roll" button on the roller\'s half, with no dice in it', () => {
  const { root, view } = mount();
  view.render(base(Position.start()));
  assert.equal(shownBtn(root), false, 'not without the flag');
  view.render({ ...base(Position.start()), rollable: true });
  const btn = rollBtn(root);
  assert.equal(shownBtn(root), true);
  assert.equal(btn.attrs.role, 'button');
  assert.equal(btn.attrs['aria-label'], 'Roll the dice');
  assert.equal(btn.attrs.tabindex, '0');
  assert.equal(btn.all(e => e.cls.includes('roll-die') || e.cls.includes('pip')).length, 0, 'no dice in it');
  assert.equal(btn.all(e => e.tag === 'rect' && e.cls.includes('roll-pill')).length, 1, 'a pill to read as a button');
  assert.equal(btn.all(e => e.cls.includes('roll-label'))[0].text, 'Click to roll');
  assert.equal(btn.attrs.transform, 'translate(920 500)', 'side 1 to roll, at the bottom: the right half');
  assert.equal(layer(root, 'dice').kids.length, 0, 'no rolled dice');
  assert.ok(root.kids[0].kids.indexOf(layer(root, 'roll')) > root.kids[0].kids.indexOf(layer(root, 'hits')), 'above the click areas');
  // The other side's last roll stays up on its own half beside them.
  view.render({ ...base(Position.start()), rollable: true, dice: [6, 2], used: [true, true], diceSide: 2 });
  assert.deepEqual(layer(root, 'dice').kids.filter(e => e.cls.includes('die')).map(d => d.attrs['data-value']), ['6', '2']);
  assert.equal(shownBtn(root), true);
  // rollSide puts them on another half than the side to move's (the opening roll, the player dark).
  view.render({ ...base(Position.start()), bottom: 2, rollable: true, rollSide: 2 });
  assert.equal(rollBtn(root).attrs.transform, 'translate(920 500)');
  view.render({ ...base(Position.start()), bottom: 2, rollable: true });
  assert.equal(rollBtn(root).attrs.transform, 'translate(280 500)', 'side 1 is the top side here');
  // rollLabel: the words on it ("Tap to roll" on a touch screen); without it, "Click to roll".
  view.render({ ...base(Position.start()), rollable: true, rollLabel: 'Tap to roll' });
  assert.equal(btn.all(e => e.cls.includes('roll-label'))[0].text, 'Tap to roll');
  view.render({ ...base(Position.start()), rollable: true });
  assert.equal(btn.all(e => e.cls.includes('roll-label'))[0].text, 'Click to roll');
  // The same element throughout, so a focus on it survives a redraw; gone when the roll is made.
  assert.equal(rollBtn(root), btn);
  view.render({ ...base(Position.start()), dice: [3, 1] });
  assert.equal(shownBtn(root), false);
});

test('the dice to click: a click or a tap rolls, Enter and Space on them roll, and nothing else does', () => {
  const { root, view, clicks, rolls, cursors } = mount();
  view.render({ ...base(Position.start()), rollable: true });
  const svg = root.kids[0], btn = rollBtn(root);
  const area = btn.all(e => e.attrs['data-roll'] != null && e.tag === 'rect')[0];
  assert.ok(area, 'an area of its own over the dice');
  svg.on.click({ target: area });
  assert.equal(rolls.length, 1);
  assert.deepEqual(clicks, [], 'not also a click on the point under it');
  const press = (key, repeat = false) => { let stopped = false, kept = false; svg.on.keydown({ key, repeat, target: btn, preventDefault() { stopped = true; }, stopPropagation() { kept = true; } }); return stopped && kept; };
  assert.ok(press('Enter')); assert.equal(rolls.length, 2);
  assert.ok(press(' ')); assert.equal(rolls.length, 3, 'Space on the dice is theirs: the page does not roll a second time');
  assert.ok(press('Enter', true)); assert.equal(rolls.length, 3, 'a held key rolls once');
  assert.ok(!press('ArrowLeft')); assert.equal(cursors.length, 0, 'the arrows are not the dice\'s, and the cursor stays');
  // Not rollable: the area is not drawn, and a stray event on it does nothing.
  view.render(base(Position.start()));
  svg.on.click({ target: area });
  svg.on.keydown({ key: 'Enter', target: btn, preventDefault() {}, stopPropagation() {} });
  assert.equal(rolls.length, 3);
  // Without the callback the view still works.
  const plain = new El('div'), v2 = new BoardView(plain);
  v2.render({ ...base(Position.start()), rollable: true });
  plain.kids[0].on.click({ target: find(plain, 'roll-dice')[0].all(e => e.attrs['data-roll'] != null)[0] });
});

test('rolling: two dice in the air whatever their faces, on the roller\'s half, with no note', () => {
  const { root, view } = mount();
  const p = Position.start(2);
  view.render({ ...base(p), dice: [4, 4], rolling: true, diceSide: 1, diceNote: 'very lucky' });
  const dice = find(root, 'die').filter(d => d.cls.includes('rolling'));
  assert.equal(dice.length, 2, 'a double in the air is two dice');
  assert.deepEqual(dice.map(d => d.attrs['data-value']), ['4', '4']);
  assert.ok(dice.every(d => !d.cls.includes('used')));
  assert.ok(+/translate\((\d+)/.exec(dice[0].attrs.transform)[1] > 650);
  assert.equal(find(root, 'dice-note').length, 0);
  assert.equal(shownBtn(root), false);
  view.render({ ...base(p), dice: [4, 4], rolling: true, rollable: true });
  assert.equal(shownBtn(root), false, 'nothing to click while they roll');
  // A spin: part of the way through, the dice are turned; at its end they are exactly the dice at rest.
  const spins = [{ axis: [0.6, 0.8, 0], turns: 2.3 }, { axis: [0, 0.6, -0.8], turns: 1.7 }];
  const faces = () => find(root, 'die-face').map(f => f.attrs.transform);
  view.render({ ...base(p), dice: [5, 2], rolling: true });
  const atRest = faces();
  view.render({ ...base(p), dice: [5, 2], rolling: { t: 0.3, spins } });
  assert.notDeepEqual(faces(), atRest, 'turned, part of the way through');
  view.render({ ...base(p), dice: [5, 2], rolling: { t: 1, spins } });
  assert.deepEqual(faces(), atRest, 'landed exactly at rest');
  assert.deepEqual(find(root, 'die').map(d => d.attrs['data-value']), ['5', '2']);
  view.render({ ...base(p), dice: [4, 4] });
  assert.equal(layer(root, 'dice').kids.filter(d => d.cls.includes('die')).length, 4, 'settled, a double is four dice as before');
  assert.equal(find(root, 'rolling').length, 0);
});

test('movable: a ring on the top checker of every point that can move, apart from the selection and the destinations', () => {
  const { root, view } = mount();
  const p = Position.start(1);
  view.render({ ...base(p), movable: [5, 7, 12, 23] });
  const rings = find(root, 'movable');
  assert.equal(rings.length, 4);
  assert.ok(rings.every(r => r.tag === 'circle' && !r.cls.includes('target') && !r.cls.includes('selected')));
  // A plain ring, with no second ring under it.
  assert.equal(find(root, 'movable-edge').length, 0);
  assert.ok(+rings[0].attrs.r > 42, 'outside the checker\'s own edge');
  const top = layout(5, 4, 1);
  assert.deepEqual([+rings[0].attrs.cx, +rings[0].attrs.cy], [top.x, top.y], 'the top checker of the 6-point (five checkers)');
  const two = layout(23, 1, 1);
  assert.deepEqual([+rings[3].attrs.cx, +rings[3].attrs.cy], [two.x, two.y]);
  assert.equal(find(root, 'target').length, 0);
  assert.equal(find(root, 'selected').length, 0);
  // The bar, and a stack of more than five (ringed where the count is printed).
  const q = setup({ bar: 2, 6: 7, 8: 2 }, { 12: 4 }, 1);
  view.render({ ...base(q), movable: ['bar1', 5] });
  const r2 = find(root, 'movable');
  assert.deepEqual([+r2[0].attrs.cx, +r2[0].attrs.cy], [600, layout('bar1', 1, 1).y]);
  assert.equal(+r2[1].attrs.cy, layout(5, 4, 1).y);
  // A slot with none of the mover's checkers, or a tray, gets no ring.
  view.render({ ...base(p), movable: [3, 18, 'off1'] });
  assert.equal(find(root, 'movable').length, 0);
  view.render(base(p));
  assert.equal(find(root, 'movable').length, 0, 'not given, not drawn');
  assert.equal(find(root, 'movable-edge').length, 0);
});
