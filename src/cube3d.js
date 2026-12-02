// A die as a cube in 3D, for the board to draw: its pose (a rotation), the
// faces that pose turns to the viewer, and the spin of a roll. Pure, no DOM.
//
// Screen coordinates: x right, y down, z toward the viewer; seen orthographically
// (a point (x, y, z) is drawn at (x, y)). Each face of the die has, in the die's
// own frame, a normal n and two axes u (its right) and w (its down), so that
// u × w = n; opposite faces add up to seven, as on a real die. A face drawn as the
// flat dice were (a square of -36 to 36, pips at 20 apart) is mapped onto the cube
// by an affine matrix, so its pips land where they would on the cube.

const X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1];
const neg = v => v.map(c => -c);
// Each value's frame in the die: [u, w, n].
export const FACE = {
  1: [X, Y, Z], 6: [neg(X), Y, neg(Z)],
  2: [X, Z, neg(Y)], 5: [X, neg(Z), Y],
  3: [neg(Z), Y, X], 4: [Z, Y, neg(X)],
};

// The tilt at rest, in degrees, about x then y. None: the owner tried 18° and 14° (a sliver of the top and
// the right side) and chose the dice straight on (2026-12-02); the spin is still 3D.
export const TILT = { x: 0, y: 0 };
// Where the light comes from (shading: a face turned away is darker).
const LIGHT = norm([-0.2, -0.45, 1]);

function norm(v) { const l = Math.hypot(...v); return v.map(c => c / l); }
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
// 3 × 3 matrices, row by row.
export const apply = (m, v) => m.map(row => dot(row, v));
export const mul = (a, b) => a.map(row => [0, 1, 2].map(j => row[0] * b[0][j] + row[1] * b[1][j] + row[2] * b[2][j]));
// A turn of `rad` about the unit axis `k` (Rodrigues).
export function rotation(k, rad) {
  const [x, y, z] = norm(k), c = Math.cos(rad), s = Math.sin(rad), t = 1 - c;
  return [
    [t * x * x + c, t * x * y - s * z, t * x * z + s * y],
    [t * x * y + s * z, t * y * y + c, t * y * z - s * x],
    [t * x * z - s * y, t * y * z + s * x, t * z * z + c],
  ];
}
const deg = d => d * Math.PI / 180;
const TILTED = mul(rotation(Y, deg(TILT.y)), rotation(X, deg(TILT.x)));

// The die at rest showing `v`: v's face turned to the viewer (its pips upright), then tilted (TILT).
export function restPose(v) {
  const [u, w, n] = FACE[v];
  return mul(TILTED, [u, w, n]);   // rows u, w, n: takes v's face to the front, upright
}

// The roll's ease: fast at first, slowing to a stop.
export const easeOut = t => 1 - (1 - t) ** 3;

// The die `t` of the way (0 to 1) through a spin that ends at rest on `v`: the
// spin played backwards from the end, so it lands exactly. `spin` is
// { axis: [x, y, z], turns }: at t = 0 it is `turns` whole turns about `axis` away.
export function spinPose(v, spin, t) {
  const left = 1 - easeOut(Math.min(1, Math.max(0, t)));
  return mul(rotation(spin.axis, left * spin.turns * 2 * Math.PI), restPose(v));
}

// The faces of a die in `pose` that the viewer sees, half its side `h`: each
// { value, matrix: [a, b, c, d, e, f] (SVG's, from the flat face's -36..36 square),
// light: 0 to 1 }, from the most turned away to the front. Edge-on faces are left out.
export function cubeFaces(pose, h) {
  const k = h / 36, out = [];
  for (let v = 1; v <= 6; v++) {
    const [u, w, n] = FACE[v].map(a => apply(pose, a));
    if (n[2] <= 0.02) continue;
    out.push({ value: v, z: n[2], matrix: [u[0] * k, u[1] * k, w[0] * k, w[1] * k, n[0] * h, n[1] * h], light: Math.max(0, dot(n, LIGHT)) });
  }
  return out.sort((a, b) => a.z - b.z);
}

// The value facing the viewer most.
export function frontValue(pose) {
  let best = 1, bz = -2;
  for (let v = 1; v <= 6; v++) { const z = apply(pose, FACE[v][2])[2]; if (z > bz) { bz = z; best = v; } }
  return best;
}

// The cube's outline on the screen: the convex hull of its eight corners, half its side `h`.
export function outline(pose, h) {
  const pts = [];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
    const p = apply(pose, [sx * h, sy * h, sz * h]);
    pts.push([p[0], p[1]]);
  }
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = list => {
    const h2 = [];
    for (const p of list) { while (h2.length >= 2 && cross(h2[h2.length - 2], h2[h2.length - 1], p) <= 0) h2.pop(); h2.push(p); }
    h2.pop();
    return h2;
  };
  return [...half(pts), ...half([...pts].reverse())];
}

// A random spin for a roll (display only: Math.random, never the dice's own generator).
export function randomSpin(random = Math.random) {
  let axis;
  do axis = [random() * 2 - 1, random() * 2 - 1, random() * 2 - 1]; while (Math.hypot(...axis) < 0.3);
  return { axis: norm(axis), turns: 1.5 + random() * 1.5 };
}
