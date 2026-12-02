// The die as a cube (src/cube3d.js): its faces, its rest, its spin.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FACE, TILT, restPose, spinPose, cubeFaces, frontValue, outline, randomSpin, easeOut, apply } from '../src/cube3d.js';
import { rng } from '../src/dice.js';

const close = (a, b, eps = 1e-9) => a.every((row, i) => row.every((x, j) => Math.abs(x - b[i][j]) < eps));
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

test('cube: each face frame is right-handed, and opposite faces add up to seven', () => {
  for (let v = 1; v <= 6; v++) {
    const [u, w, n] = FACE[v];
    assert.deepEqual(cross(u, w).map(c => c + 0), n.map(c => c + 0), `face ${v}: u × w = n`);
    assert.deepEqual(FACE[7 - v][2].map(c => c + 0), n.map(c => -c + 0), `${v} is opposite ${7 - v}`);
  }
});

test('cube: at rest each value faces the viewer, upright but for the tilt, and a sliver of the top and the right side shows', () => {
  for (let v = 1; v <= 6; v++) {
    const pose = restPose(v), faces = cubeFaces(pose, 30);
    assert.equal(frontValue(pose), v);
    assert.equal(faces.length, 3, `${v}: three faces seen`);
    const front = faces[faces.length - 1];
    assert.equal(front.value, v, `${v}: drawn last, in front`);
    assert.ok(front.matrix[0] > 0.75 && front.matrix[3] > 0.75, `${v}: its pips the right way up: ${front.matrix}`);
    for (const f of faces.slice(0, 2)) assert.ok(f.z < 0.35, `${v}: the others only a sliver: ${f.z}`);
    const others = faces.slice(0, 2).map(f => apply(pose, FACE[f.value][2]));
    assert.ok(others.some(n => n[1] < -0.2), `${v}: the top shows`);
    assert.ok(others.some(n => n[0] > 0.2), `${v}: the right side shows`);
  }
  assert.ok(Math.abs(TILT.x) < 25 && Math.abs(TILT.y) < 25, 'a slight tilt');
});

test('cube: a spin ends exactly at rest, starts away from it, and turns the front face as it goes', () => {
  const random = rng(3);
  for (let v = 1; v <= 6; v++) {
    const spin = randomSpin(random);
    assert.ok(spin.turns >= 1.5 && spin.turns <= 3, `turns ${spin.turns}`);
    assert.ok(Math.abs(Math.hypot(...spin.axis) - 1) < 1e-9, 'a unit axis');
    assert.ok(close(spinPose(v, spin, 1), restPose(v)), `${v}: lands at rest`);
    assert.ok(close(spinPose(v, spin, 5), restPose(v)), `${v}: and stays there`);
    const fronts = new Set();
    for (let i = 0; i <= 40; i++) fronts.add(frontValue(spinPose(v, spin, i / 40)));
    assert.ok(fronts.size >= 2, `${v}: other faces pass the front: ${[...fronts]}`);
  }
  assert.equal(easeOut(0), 0); assert.equal(easeOut(1), 1);
  assert.ok(easeOut(0.5) > 0.5, 'quick first, slow at the end');
});

test('cube: the outline holds every face corner and is no wider than the cube\'s diagonal', () => {
  const random = rng(9);
  for (let i = 0; i < 20; i++) {
    const pose = spinPose(1 + i % 6, randomSpin(random), random());
    const hull = outline(pose, 30);
    assert.ok(hull.length >= 4 && hull.length <= 6, `a hull of ${hull.length} corners`);
    for (const [x, y] of hull) assert.ok(Math.hypot(x, y) <= 30 * Math.sqrt(3) + 1e-9);
    const faces = cubeFaces(pose, 30);
    assert.ok(faces.length >= 1 && faces.length <= 3, `${faces.length} faces seen`);
    for (const f of faces) assert.ok(f.light >= 0 && f.light <= 1);
  }
});
