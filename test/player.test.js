import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EYE_HEIGHT, Player } from '../src/player.js';
import { DECK, SOLIDS } from '../src/scene.js';
import { A, B, Wormhole } from '../src/space.js';
import { cross, dot, length } from '../src/vector.js';
import { Walker } from '../src/walker.js';

const SHAPE = { radius: 2.2, length: 3, width: 2.4 };
const IDLE = { forward: 0, right: 0 };
const WEST = Math.PI / 2; // yaw
const near = (a, b, limit, what) => assert.ok(Math.abs(a - b) < limit, `${what ?? ''}: ${a} instead of ${b}`);
const onDeck = (x, z = 0) => [x, DECK + EYE_HEIGHT, z];
const checkAxes = (player) => {
  for (const v of [player.heading, player.up]) near(length(v), 1, 1e-6, 'unit length');
  near(dot(player.heading, player.up), 0, 1e-6, 'right angle');
};
const walk = (player, seconds, input, each = () => {}) => {
  for (let t = 0; t < seconds; t += 1 / 60) {
    player.update(1 / 60, { ...IDLE, ...input });
    checkAxes(player);
    each(player);
  }
};

test('walking into mouth A leads out of mouth B, on the bridge and in the same direction', () => {
  for (const shape of [SHAPE, { radius: 1.6, length: 0, width: 4 }, { radius: 2.6, length: 12, width: 0.4 }]) {
    for (const z of [0, 0.5]) {
      const player = new Player(new Wormhole(shape), onDeck(-6, z), WEST);
      let inside = false;
      const check = () => {
        const chart = player.hole.chart(player.place);
        near(chart.y, DECK + EYE_HEIGHT, 0.01, 'height');
        assert.ok(Math.abs(chart.z) <= 0.72, `stays on the bridge: ${chart.z}`);
        inside ||= !!player.place.n;
      };
      for (let i = 0; i < 60 && !(inside && player.place.x); i++) walk(player, 0.25, { forward: 1 }, check);
      walk(player, 0.5, { forward: 1 }, check);
      assert.ok(inside);
      assert.ok(player.place.x, 'came out');
      assert.ok(player.place.x[0] < B[0] && player.place.x[0] > 0.5, `came out of B: ${player.place.x}`);
      // Off the middle, straight ahead is not quite along the bridge
      assert.ok(player.heading[0] < (z ? -0.6 : -0.999), `still heads west: ${player.heading}`);
    }
  }
});

test('the outer bridge leads from one end to the other as well', () => {
  const player = new Player(new Wormhole(SHAPE), onDeck(-22), -WEST);
  walk(player, 7, { forward: 1 });
  assert.ok(player.place.x[0] > B[0] + 2, `${player.place.x}`);
  near(player.place.x[2], 0, 1e-6);
});

test('the ramp leads up to the bridge, and railings and houses stop us', () => {
  const player = new Player(new Wormhole(SHAPE), [0, EYE_HEIGHT, 13]);
  walk(player, 7, { forward: 1 });
  near(player.place.x[1], DECK + EYE_HEIGHT, 1e-6, 'height');
  assert.ok(Math.abs(player.place.x[2]) < 0.75, `${player.place.x}`);
  const other = new Player(new Wormhole(SHAPE), [-1, EYE_HEIGHT, -14]);
  walk(other, 6, { forward: 1, sprint: true });
  near(other.place.x[2], -19.2 + 0.25, 0.15, 'in front of the wall');
  near(other.place.x[1], EYE_HEIGHT, 1e-6);
});

test('jumping returns to the floor, also inside', () => {
  for (const x of [onDeck(0), onDeck(A[0] + 2.5)]) {
    const player = new Player(new Wormhole(SHAPE), x, WEST);
    walk(player, 0.5, {});
    let highest = 0;
    walk(player, 1.5, {}, () => (highest = Math.max(highest, player.hole.chart(player.place).y)));
    player.update(1 / 60, { ...IDLE, jump: true });
    walk(player, 1.5, {}, () => (highest = Math.max(highest, player.hole.chart(player.place).y)));
    assert.ok(highest > DECK + EYE_HEIGHT + 0.6);
    near(player.hole.chart(player.place).y, DECK + EYE_HEIGHT, 1e-3);
    assert.ok(player.grounded);
  }
});

test('flying in from any side comes out of the other mouth, with a continuous view', () => {
  for (const [x, yaw, pitch] of [[[-13, 5.3, 6], 0, 0], [[-12.8, 12, 0.3], 0.3, -1.5], [[-9, 8.5, 3], 0.8, -0.7]]) {
    const player = new Player(new Wormhole(SHAPE), x, yaw);
    player.flying = true;
    player.look(0, -pitch);
    // Aim at the middle of the mouth
    const to = A.map((v, i) => v - x[i]);
    player.pitch = Math.max(-1.5, Math.asin(to[1] / length(to)));
    player.heading = [to[0], 0, to[2]].map((v) => v / Math.hypot(to[0], to[2]));
    let previous = null;
    walk(player, 3, { forward: 1 }, () => {
      // Compare in coordinates that don't change in the middle: those of the ball
      const camera = player.camera();
      if (!camera.place.n) { previous = null; return; }
      if (previous) assert.ok(dot(previous, camera.right) > 0.98, 'the view never jumps');
      previous = camera.right;
      near(dot(cross(camera.right, camera.up), camera.back), 1, 1e-3, 'not mirrored');
    });
    assert.ok(player.place.x && Math.abs(player.place.x[0] - B[0]) < 12, `${JSON.stringify(player.place)}`);
  }
});

test('nobody gets stuck off the bridge', () => {
  const player = new Player(new Wormhole(SHAPE), onDeck(0));
  player.place = { l: 0.2, n: [0.1, 0.1, Math.sqrt(0.98)] };
  walk(player, 6, {});
  assert.ok(player.place.x || player.grounded, JSON.stringify(player.place));
  near(player.hole.chart(player.place).y, EYE_HEIGHT, 0.01, 'on the ground');
});

test('changing the shape never leaves us in an impossible place', () => {
  for (const x of [onDeck(-9.2), onDeck(-10.3), onDeck(A[0] + 2.3)]) {
    const player = new Player(new Wormhole(SHAPE), x, WEST);
    for (let i = 0; i < 200; i++) {
      player.reshape(new Wormhole({ radius: 1.6 + (i % 7) / 6.9, length: (3 * i) % 20, width: 0.4 + ((5 * i) % 18) / 5 }));
      walk(player, 0.05, {});
      const { y, z } = player.hole.chart(player.place);
      near(y, DECK + EYE_HEIGHT, 0.6, 'height');
      assert.ok(Number.isFinite(z) && Math.abs(z) < 0.75);
    }
  }
});

test('the walker never leaves the loop', () => {
  const walker = new Walker(new Wormhole(SHAPE), 0);
  for (let i = 0; i < 5000; i++) {
    walker.update(1 / 30);
    if (i % 500 === 0) walker.reshape(new Wormhole({ ...SHAPE, length: i / 300 }));
    assert.ok(Math.abs(walker.s) <= (B[0] - A[0]) / 2 + walker.hole.offset + 1e-9);
  }
});

test('nothing solid but the bridge reaches into the balls around the mouths', () => {
  const largest = new Wormhole({ radius: 2.6, length: 0, width: 4 }).ball;
  assert.ok(largest < A[1]);
  for (const { min, max, lo, hi } of SOLIDS) {
    if (lo() > DECK - 0.2 || min[1] <= -0.9 && max[1] >= -0.9 && max[0] - min[0] > 5 || max[1] - min[1] < 0.05) continue;
    for (const mouth of [A, B]) {
      const [x, z] = [0, 2].map((axis, i) => Math.max(min[i], Math.min(max[i], mouth[axis])));
      const y = Math.min(hi(x, z), mouth[1]);
      assert.ok(Math.hypot(x - mouth[0], y - mouth[1], z - mouth[2]) > largest, `${min} to ${max}`);
    }
  }
});
