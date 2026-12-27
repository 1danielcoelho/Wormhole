import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Player } from '../src/player.js';
import { DECK, EYE_HEIGHT, SOLIDS } from '../src/scene.js';
import { A, B, Doorways, HEIGHT, Wormhole } from '../src/space.js';
import { cross, dot, length, normalize, scale } from '../src/vector.js';
import { Walker } from '../src/walker.js';

const SHAPE = { radius: 2.7, length: 3, width: 2.4 };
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
  for (const shape of [SHAPE, { radius: 2.2, length: 0, width: 4 }, { radius: 3.2, length: 12, width: 0.4 }]) {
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
      player.reshape(new Wormhole({ radius: 2.2 + (i % 7) / 6.9, length: (3 * i) % 20, width: 0.4 + ((5 * i) % 18) / 5 }));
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
  const largest = new Wormhole({ radius: 3.2, length: 0, width: 4 }).ball;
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

test('doorways can be walked through both ways, without getting stuck', () => {
  for (const [from, yaw, out] of [[-10, WEST, 13], [15, WEST, -13], [10, -WEST, -13], [-16, -WEST, 13]]) {
    const player = new Player(new Doorways(2.7), onDeck(from, 0.3), yaw);
    const { heading } = player;
    let steps = 0;
    while (Math.abs(player.place.x[0] - out) > 0.5 && steps++ < 300) player.update(1 / 60, { ...IDLE, forward: 1 });
    assert.ok(steps < 300, `${from} to ${player.place.x}`);
    near(player.place.x[1], DECK + EYE_HEIGHT, 1e-6);
    assert.ok(length(heading.map((v, i) => v - player.heading[i])) < 1e-9);
  }
});

test('curved space can be switched off and on anywhere in the wormhole', () => {
  for (const long of [0, 3, 20]) {
    for (let l = -long / 2 - 2.3; l < long / 2 + 2.3; l += 0.37) {
      const hole = new Wormhole({ ...SHAPE, length: long });
      const player = new Player(hole, onDeck(0), WEST);
      player.place = { l, n: [Math.sqrt(1 - (0.25) / hole.r(l) ** 2), 0, 0.5 / hole.r(l)] };
      walk(player, 0.3, {});
      const aside = () => {
        const { dx, dy } = player.hole.chart(player.place);
        return dot(player.heading, normalize(cross(dx, dy)));
      };
      const facing = aside();
      for (let i = 0; i < 6; i++) {
        player.reshape(i % 2 ? hole : new Doorways(SHAPE.radius));
        walk(player, 0.5, {});
        near(player.hole.chart(player.place).y, DECK + EYE_HEIGHT, 0.02, `still on the bridge, from ${l} of ${long}`);
      }
      player.reshape(new Doorways(SHAPE.radius));
      near(aside(), facing, 0.03, 'still facing the same way along the bridge');
      assert.ok(player.heading[0] < 0);
      const before = player.place.x[0];
      walk(player, 1, { forward: 1 });
      assert.ok(Math.abs(player.place.x[0] - before) > 1.5, 'not stuck');
    }
  }
});

test('in weak gravity jumps are higher, and still end on a bridge', () => {
  const jump = (long, realGravity) => {
    const player = new Player(new Wormhole({ ...SHAPE, length: long }), onDeck(0), WEST);
    player.place = { l: 0.1, n: [1, 0, 0] };
    player.realGravity = realGravity;
    walk(player, 0.5, {});
    assert.ok(player.grounded);
    player.update(1 / 60, { ...IDLE, jump: true });
    let [time, highest] = [0, 0];
    while (!player.grounded && time < 20) {
      walk(player, 0.01, {});
      time += 1 / 60;
      highest = Math.max(highest, player.hole.chart(player.place).y - DECK - EYE_HEIGHT);
    }
    near(player.hole.chart(player.place).y, DECK + EYE_HEIGHT, 1e-3, 'back on a bridge');
    walk(player, 0.5, {});
    assert.ok(player.up[1] > 0.5, `upright: ${player.up}`);
    return { time, highest, side: player.hole.chart(player.place).side };
  };
  const normal = jump(3, false);
  near(normal.highest, 0.8, 0.25);
  for (const long of [0, 3, 12, 20]) {
    const { time, highest } = jump(long, true);
    assert.ok(highest > normal.highest * 1.05 && time < 10, `${long}: ${highest} m, ${time} s`);
  }
});

test('gravity changes smoothly where space starts to curve, and a jump there goes straight up', () => {
  for (const shape of [SHAPE, { radius: 2.2, length: 0, width: 4 }, { radius: 3.2, length: 12, width: 0.4 }]) {
    const hole = new Wormhole(shape);
    for (const way of [1, -1]) {
      const stand = (off) => {
        const player = new Player(hole, onDeck(A[0] + way * (hole.ball + off)), WEST);
        player.settle();
        assert.equal(!!player.place.x, off > 0);
        return player;
      };
      const [inside, outside] = [-1e-3, 0.05].map((off) => stand(off).pull());
      assert.ok(length(inside.map((v, i) => v - outside[i])) < 0.03, `${inside} and ${outside}`);
    }
  }
  const player = new Player(new Wormhole(SHAPE), onDeck(A[0] + new Wormhole(SHAPE).ball - 0.2), WEST);
  walk(player, 0.5, {});
  const before = player.hole.chart(player.place).x;
  player.update(1 / 60, { ...IDLE, jump: true });
  assert.ok(!player.grounded);
  walk(player, 1.5, {});
  assert.ok(player.grounded);
  near(player.hole.chart(player.place).x, before, 0.03, 'lands where it began');
});

test('off the bridge, nothing but gravity pulls', () => {
  for (const long of [3, 20]) {
    const player = new Player(new Wormhole({ ...SHAPE, length: long }), onDeck(0));
    player.place = { l: 1, n: normalize([0.1, -0.75, 0.65]) };
    player.straighten(1, player.hole.chart(player.place).dy);
    const pull = player.pull();
    player.step(1e-4, IDLE);
    assert.ok(length(player.velocity.map((v, i) => v / 1e-4 + 9.81 * pull[i])) < 0.02, `${player.velocity}`);
  }
});

test('nobody slides along the bridge while standing', () => {
  for (const [long, l] of [[0, 0.2], [0, 1.4], [0, -1.8], [3, 0.5], [3, 2.6], [12, -7]]) {
    const player = new Player(new Wormhole({ ...SHAPE, length: long }), onDeck(0), WEST);
    const r = player.hole.r(l);
    player.place = { l, n: [Math.sqrt(1 - (0.25) / r ** 2), 0, 0.5 / r] };
    walk(player, 1, {});
    const { x, z } = player.hole.chart(player.place);
    walk(player, 3, {});
    const after = player.hole.chart(player.place);
    near(Math.hypot(after.x - x, after.z - z), 0, 0.005, `slid at ${l} of ${long}`);
  }
});

test('walking straight ahead does not tilt the view, wherever on the bridge', () => {
  for (const shape of [SHAPE, { radius: 2.2, length: 0, width: 0.4 }, { radius: 3.2, length: 8, width: 4 }]) {
    for (const z of [0, 0.5, -0.6]) {
      const player = new Player(new Wormhole(shape), onDeck(A[0] + 6, z), WEST);
      let isThrough = false;
      walk(player, 12, { forward: 1 }, () => {
        isThrough ||= player.place.x?.[0] > 5;
        if (isThrough) return; // there is a ramp ahead
        // Neither compared to the surroundings, nor to something that turns with straight lines
        const { place, vectors } = player.hole.move(player.place, scale(player.heading, 0.05), [player.up]);
        const { dy } = player.hole.chart(place);
        near(dot(vectors[0], normalize(dy)), 1, 1e-6, 'level');
        near(player.hole.chart(player.place).y, HEIGHT, 1e-3, 'at the middle');
      });
      assert.ok(isThrough);
    }
  }
});
