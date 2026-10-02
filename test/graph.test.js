// The game graph (src/graph.js): the win-chance line, mistake dots and luck marks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderGraph } from '../src/graph.js';

// A line of six nodes, each read: side 1's win chance climbs from 50% to 75%.
const line = () => [0, 1, 2, 3, 4, 5].map(i => ({ id: i, kind: i % 2 ? 'roll' : 'play', luck: null, analysis: { side1Win: 0.5 + i * 0.05 } }));
const count = (html, re) => (html.match(re) || []).length;
const draw = (nodes, mark, opts) => { const el = {}; renderGraph(el, nodes, nodes[2], () => {}, mark, opts); return el; };

test('one win-chance polyline with a point for every node of the line', () => {
  const html = draw(line()).innerHTML;
  assert.equal(count(html, /<polyline/g), 1);
  const pts = /<polyline[^>]*points="([^"]+)"/.exec(html)[1].trim().split(/\s+/);
  assert.equal(pts.length, 6);
  const ys = pts.map(p => +p.split(',')[1]);
  assert.ok(ys.every((y, i) => !i || y < ys[i - 1]), 'a better chance for side 1 is higher up');
  // Seen from side 2 the same line falls.
  const flipped = /<polyline[^>]*points="([^"]+)"/.exec(draw(line(), undefined, { side: 2 }).innerHTML)[1].trim().split(/\s+/).map(p => +p.split(',')[1]);
  assert.ok(flipped.every((y, i) => !i || y > flipped[i - 1]));
});

test('a node that has not been read is left out of the line until it is', () => {
  const nodes = line();
  nodes[3].analysis = null;
  const pts = /<polyline[^>]*points="([^"]+)"/.exec(draw(nodes).innerHTML)[1].trim().split(/\s+/);
  assert.equal(pts.length, 5);
});

test('a filled dot for every node the mark gives a colour', () => {
  const mark = n => n.id === 2 ? { color: '#e07b2c' } : n.id === 4 ? { color: '#d9b43a', small: true } : null;
  const html = draw(line(), mark).innerHTML;
  assert.equal(count(html, /<circle/g), 2);
  assert.ok(/<circle[^>]*fill="#e07b2c"/.test(html) && /<circle[^>]*fill="#d9b43a"/.test(html));
  assert.equal(count(draw(line()).innerHTML, /<circle/g), 0, 'no mark, no dot');
});

test('a hollow diamond for every roll whose luck is 0.35 or more either way', () => {
  const nodes = line();
  nodes[1].luck = 0.35; nodes[3].luck = -0.5; nodes[5].luck = 0.34;
  const html = draw(nodes).innerHTML;
  assert.equal(count(html, /class="g-luck"/g), 2);
  assert.ok(/<polygon class="g-luck"[^>]*fill="none"/.test(html), 'hollow');
  // The page can say where a node's luck is.
  const other = draw(line(), undefined, { luck: n => n.id === 5 ? -0.4 : 0 }).innerHTML;
  assert.equal(count(other, /class="g-luck"/g), 1);
});

test('a click picks the nearest node of the line', () => {
  const nodes = line(), picked = [];
  const el = { getBoundingClientRect: () => ({ left: 0, width: 600 }) };
  renderGraph(el, nodes, nodes[0], n => picked.push(n.id));
  el.onclick({ clientX: 6 });
  el.onclick({ clientX: 6 + 588 * 2 / 20 });
  assert.deepEqual(picked, [0, 2]);
});
