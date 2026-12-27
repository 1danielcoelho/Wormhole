import assert from 'node:assert/strict';
import { test } from 'node:test';
import { A, B, Doorways, Wormhole } from '../src/space.js';
import { ACROSS, BEHIND, FARTHEST, WIDEST, buildSunlight } from '../src/sunlight.js';
import { add, cross, dot, length, normalize, scale } from '../src/vector.js';

const near = (a, b, limit, what) => assert.ok(Math.abs(a - b) < limit, `${what ?? ''}: ${a} instead of ${b}`);
const SHAPES = [
  { radius: 2.2, length: 3, width: 2.4 }, { radius: 1.6, length: 0, width: 4 }, { radius: 2.6, length: 20, width: 0.4 },
];

/** Follows a straight line until it leaves the ball. */
function shoot(hole, x, v, vectors = [], step = 0.02) {
  let state = hole.convert({ x }, [v, ...vectors]);
  assert.ok(state.place.n, 'starts at the edge');
  for (let i = 0; i < 1e5; i++) {
    const moved = hole.move(state.place, scale(state.vectors[0], step), state.vectors);
    state = hole.convert(moved.place, moved.vectors);
    if (state.place.x) return state;
  }
  throw new Error('never came out');
}

/** The angle around the middle that light covers, straight from the metric: dphi/dl = b / (r sqrt(r² - b²)). */
function sweep(hole, b) {
  let from = 0; // l - half of the closest point
  if (b > hole.radius) from = hole.lAt(b) - hole.half;
  let sum = 0;
  const count = 20000;
  for (let i = 0; i < count; i++) {
    const q = (i + 0.5) / count; // closer together at the closest point
    const r = hole.r(hole.half + from + (hole.width - from) * q * q);
    sum += (b / (r * Math.sqrt(Math.max(r * r - b * b, 1e-30)))) * 2 * q * (hole.width - from);
  }
  const straight = b < hole.radius ? (hole.length * b) / (hole.radius * Math.sqrt(hole.radius ** 2 - b * b)) : 0;
  return (2 * sum) / count + straight;
}

test('the slope is that of the radius, and space is flat outside', () => {
  for (const shape of SHAPES) {
    const hole = new Wormhole(shape);
    for (let l = -hole.edge - 2; l < hole.edge + 2; l += 0.137) {
      near((hole.r(l + 1e-5) - hole.r(l - 1e-5)) / 2e-5, hole.slope(l), 1e-4, `slope at ${l}`);
      if (Math.abs(l) > hole.edge) near(hole.r(l), Math.abs(l) - hole.offset, 1e-12, 'flat');
      if (l > hole.half + 0.1) near(hole.lAt(hole.r(l)), l, 1e-6, 'inverse');
    }
  }
});

test('straight lines come out where the metric says', () => {
  for (const shape of SHAPES) {
    const hole = new Wormhole(shape);
    for (const share of [0.1, 0.4, 0.8, 0.95, 1.05, 1.2]) {
      const b = share * hole.radius;
      if (b >= hole.ball) continue;
      const x = add(A, [Math.sqrt(hole.ball ** 2 - b * b), 0, b]);
      const { place, vectors } = shoot(hole, x, [-1, 0, 0], [], 0.004);
      const through = b < hole.radius;
      const from = add(place.x, through ? B : A, -1);
      near(length(from), hole.ball, 0.06, 'comes out of the right mouth');
      // Undo the mirroring at B, and compare the direction in which it leaves
      const [dx, , dz] = vectors[0];
      const angle = Math.atan2(dz, through ? -dx : dx);
      const expected = Math.atan2(b, Math.sqrt(hole.ball ** 2 - b * b)) + sweep(hole, b) + Math.asin(b / hole.ball);
      near(Math.cos(angle - expected), 1, 2e-6, `direction at ${share} of ${JSON.stringify(shape)}`);
    }
  }
});

test('directions that are carried along keep their lengths and angles, and nothing is mirrored', () => {
  const hole = new Wormhole(SHAPES[0]);
  const v = normalize([-1, 0.15, 0.1]);
  const x = add(A, [hole.ball - 1e-3, 0, 0.3]);
  const [p, q] = [[0, 1, 0], [0, 0, 1]];
  const { vectors } = shoot(hole, x, v, [p, q, cross(p, q)]);
  const [w, a, b, c] = vectors;
  near(length(w), 1, 1e-3);
  near(dot(w, a), dot(v, p), 1e-3);
  near(dot(w, b), dot(v, q), 1e-3);
  assert.ok(length(add(cross(a, b), c, -1)) < 1e-3);
});

test('going straight along the bridge changes nothing but the place', () => {
  const hole = new Wormhole(SHAPES[0]);
  const { place, vectors } = shoot(hole, add(A, [hole.ball, 0, 0]), [-1, 0, 0], [[0, 1, 0]]);
  assert.ok(place.x[0] < B[0] - hole.ball && Math.abs(place.x[2]) < 1e-9);
  assert.ok(length(add(vectors[0], [1, 0, 0])) < 1e-9 && length(add(vectors[1], [0, -1, 0])) < 1e-9);
});

test('the coordinates of the bridge fit those outside, and their gradients are right', () => {
  for (const shape of SHAPES) {
    const hole = new Wormhole(shape);
    for (const [mouth, x] of [[A, [1, 0.2, -0.1]], [A, [-1, -0.2, 0.2]], [B, [1, 0, 0.3]], [B, [-1, 0.3, 0]]]) {
      const at = add(mouth, normalize(x), hole.ball);
      const chart = hole.chart(hole.convert({ x: at }).place);
      for (const [i, axis] of ['x', 'y', 'z'].entries()) near(chart[axis], at[i], 1e-6, axis);
    }
    for (const place of [{ l: 0.3, n: normalize([1, 0.3, 0.2]) }, { l: -hole.half - 0.2, n: normalize([-1, 0.4, -0.2]) },
      { l: hole.half + 0.3, n: normalize([0.9, -0.3, 0.1]) }]) {
      const chart = hole.chart(place);
      for (const step of [[1e-4, 0, 0], [0, 1e-4, 0], [0, 0, 1e-4]]) {
        const [there, back] = [1, -1].map((by) => hole.chart(hole.move(place, scale(step, by)).place));
        for (const axis of ['x', 'y', 'z']) {
          near((there[axis] - back[axis]) / 2, dot(chart[`d${axis}`], step), 1e-7, `d${axis}`);
        }
      }
    }
  }
});

test('light is bent into the shadow of a mouth, but none of it is made up', () => {
  for (const shape of SHAPES) {
    const hole = new Wormhole(shape);
    const data = buildSunlight(hole);
    const cell = (WIDEST * hole.ball) / ACROSS;
    for (const row of [Math.ceil((hole.ball / FARTHEST) * BEHIND), BEHIND >> 1, BEHIND - 1]) {
      let [sum, all] = [0, 0];
      for (let i = 0; i < ACROSS; i++) {
        assert.ok(data[row * ACROSS + i] >= 0);
        sum += data[row * ACROSS + i] * (i + 0.5) * cell * cell;
        all += (i + 0.5) * cell * cell;
      }
      // At least what hits the throat is missing
      assert.ok(sum < all - 0.48 * hole.radius ** 2, `${sum} of ${all}`);
      assert.ok(sum > 0.5 * (all - 0.5 * hole.radius ** 2), `${sum} of ${all}`);
    }
  }
});

test('gravity neither appears nor disappears anywhere, and is normal far away', () => {
  for (const shape of SHAPES) {
    const hole = new Wormhole(shape);
    // As much comes out of a small box as goes in, and going around in a loop costs nothing
    for (const l of [0.1, hole.half + 0.3 * hole.width, -hole.half - 0.8 * hole.width, hole.half * 0.7]) {
      const n = normalize([0.8, 0.5, 0.3]);
      const place = { l, n };
      const size = 0.02 * Math.min(1, hole.width);
      const axes = [n, normalize(cross(n, [0, 1, 0]))];
      axes.push(cross(axes[0], axes[1]));
      let flux = 0;
      for (const axis of axes) {
        for (const way of [1, -1]) {
          const moved = hole.move(place, scale(axis, way * size), [axis]);
          flux += (way * dot(hole.gravity(moved.place), moved.vectors[0])) / (2 * size);
        }
      }
      near(flux, 0, 0.01 * length(hole.gravity(place)) / size * 0.05 + 2e-3, `flux at ${l} of ${JSON.stringify(shape)}`);
    }
    const n = normalize([0.6, 0.6, -0.5]);
    const [inside, outside] = [-1e-4, 1e-4].map((by) => hole.gravity({ l: hole.edge + by, n }));
    assert.ok(length(add(inside, outside, -1)) < 1e-3);
    const world = hole.gravity({ x: add(A, n, hole.ball + 1e-4) });
    assert.ok(length(add(inside, world, -1)) < 5e-3, `${inside} and ${world}`);
    near(length(hole.gravity({ x: [0, 0, 40] })), 1, 1e-3);
  }
  const share = (long) => length(new Wormhole({ ...SHAPES[0], length: long }).gravity({ l: 0, n: [1, 0, 0] }));
  near(share(0), 0.807, 0.002);
  near(share(3), 0.32, 0.002);
  near(share(12), 0.018, 0.001);
});

test('doorways lead from one to the other without turning anything', () => {
  const doors = new Doorways(2);
  const through = doors.move({ x: add(A, [0.1, 0.5, -0.4]) }, [-0.3, 0, 0.1]).place.x;
  assert.ok(length(add(through, add(B, [-0.2, 0.5, -0.3]), -1)) < 1e-9);
  const back = doors.move({ x: through }, [0.3, 0, 0]).place.x;
  assert.ok(length(add(back, add(A, [0.1, 0.5, -0.3]), -1)) < 1e-9);
  const past = add(A, [-0.1, 2.5, 0]);
  assert.deepEqual(doors.move({ x: past }, [0.3, 0, 0]).place.x, add(past, [0.3, 0, 0]));
});
