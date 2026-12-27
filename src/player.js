// First-person movement, also through the wormhole. No DOM or three.js in here.
//
// What moves is the point between the eyes. In curved space there is no fixed up, so the player
// carries two directions along: which way is up, and which way they are heading. While walking,
// up is wherever the height above the ground increases. While flying it slowly turns that way.

import { DECK, EYE_HEIGHT, HALF_WIDTH, SOLIDS, WORLD_RADIUS } from './scene.js';
import { add, cross, dot, length, normalize, scale, without } from './vector.js';

const WALK = 2.5; // m/s
const SPRINT = 6;
const FLYING = 2; // times faster
const TALL = 1.8;
const CENTER = 0.9; // height of the centre of mass
const HALF = 0.25; // width
const STEP = 0.45; // m that can be stepped up
const GRAVITY = 9.81;
const JUMP = 3.6; // 66 cm high, which takes some training
const GROUND_RESPONSE = 9; // 1/s, how quickly the speed approaches its target
const AIR_RESPONSE = 2;
const KNEES = 11; // 1/s, how quickly they stretch again after landing
const STEEPEST = 1.5; // rad up or down
const MAX_STEP = 1 / 120; // s
const STRIDE = 1.5; // m for two steps

export class Player {
  constructor(hole, x, yaw = 0) {
    this.hole = hole;
    this.place = { x: [...x] };
    this.up = [0, 1, 0];
    this.heading = [-Math.sin(yaw), 0, -Math.cos(yaw)];
    this.pitch = 0;
    this.velocity = [0, 0, 0];
    this.grounded = false;
    this.flying = false;
    this.realGravity = true; // or equally strong everywhere, towards the bridge
    this.dip = 0; // m that the eyes are lower than usual
    this.dipping = 0; // m/s
    this.stride = 0; // rad
    this.swing = 0; // 0 when standing, 1 when walking
  }

  get forward() {
    return add(scale(this.heading, Math.cos(this.pitch)), this.up, Math.sin(this.pitch));
  }

  look(dx, dy) {
    const right = cross(this.heading, this.up);
    this.heading = normalize(without(add(scale(this.heading, Math.cos(dx)), right, Math.sin(dx)), this.up));
    this.pitch = clamp(this.pitch - dy, STEEPEST);
  }

  /** Where the eyes are, and the directions to the right, up and backward from there. */
  camera() {
    const { heading, up, pitch } = this;
    const moved = this.hole.move(this.place, scale(up, -this.dip), [heading, up]);
    const { place, vectors } = this.hole.convert(moved.place, moved.vectors);
    const [h, u] = vectors;
    const [c, s] = [Math.cos(pitch), Math.sin(pitch)];
    return { place, right: cross(h, u), up: add(scale(u, c), h, -s), back: scale(add(scale(h, c), u, s), -1) };
  }

  /** The wormhole changed its shape. Relative to the bridge we stay where we are, and face the same way. */
  reshape(hole) {
    const { place, hole: old, heading, up, velocity } = this;
    const before = old.chart(place);
    const wasOutside = !!place.x;
    this.hole = hole;
    if (wasOutside || hole.curved) {
      if (!wasOutside) this.place = { l: place.l * (hole.edge / old.edge), n: place.n }; // equally far inside
      this.settle();
    } else {
      // In front of the closer doorway
      this.place = { x: [old.toWorld(place)[0], before.y, before.z] };
    }
    if (wasOutside && this.place.x) return;

    for (let i = 0; i < 3 && this.place.n && !this.flying; i++) {
      for (const gradient of ['dy', 'dz']) {
        const now = this.hole.chart(this.place);
        if (length(now[gradient]) > 0.2) this.shift(gradient, before[gradient[1]] - now[gradient[1]]);
      }
    }
    const after = this.hole.chart(this.place);
    if (Math.min(length(before.dy), length(after.dy)) < 0.2) return;
    const [from, to] = [before, after].map(findAxes);
    const turn = (v) => from.reduce((sum, axis, i) => add(sum, to[i], dot(v, axis)), [0, 0, 0]);
    [this.heading, this.up, this.velocity] = [heading, up, velocity].map(turn);
  }

  /** Switch between the two ways to describe where we are, if needed. */
  settle() {
    const { place, vectors } = this.hole.convert(this.place, [this.heading, this.up, this.velocity]);
    this.place = place;
    [this.heading, this.up, this.velocity] = vectors;
  }

  /** input: {forward, right} in [-1, 1], plus {sprint, jump} and, for flying, {down}. */
  update(dt, input) {
    const steps = Math.max(1, Math.ceil(dt / MAX_STEP));
    for (let i = 0; i < steps; i++) this.step(dt / steps, input);
  }

  step(dt, input) {
    const { flying } = this;
    const most = Math.max(1, Math.hypot(input.forward, input.right));
    const speed = ((input.sprint ? SPRINT : WALK) * (flying ? FLYING : 1)) / most;
    const right = cross(this.heading, this.up);
    let target = add(scale(flying ? this.forward : this.heading, input.forward * speed), right, input.right * speed);
    if (flying) {
      target = add(target, this.up, speed * ((input.jump ? 1 : 0) - (input.down ? 1 : 0)));
      this.grounded = false;
    }
    // How much weight is there to push off with? Without any we just drift.
    const weight = Math.min(1, length(this.pull()));
    const vertical = this.grounded || flying ? this.up : this.findVertical();
    const rising = flying ? 0 : dot(this.velocity, vertical);
    const across = flying ? this.velocity : add(this.velocity, vertical, -rising);
    const blend = 1 - Math.exp(-dt * (flying || this.grounded ? GROUND_RESPONSE : AIR_RESPONSE * weight));
    this.velocity = add(add(across, add(target, across, -1), blend), vertical, rising);
    if (!flying) this.fall(dt, input);

    const pace = length(across);
    this.stride += ((this.grounded ? pace : 0) * dt * 2 * Math.PI) / STRIDE;
    this.swing += ((this.grounded ? Math.min(1, pace / WALK) : 0) - this.swing) * (1 - Math.exp(-10 * dt));

    if (this.place.x) this.moveOutside(dt);
    else this.moveInside(dt);
    this.settle();

    // Critically damped spring
    this.dipping += (-KNEES * KNEES * this.dip - 2 * KNEES * this.dipping) * dt;
    this.dip += this.dipping * dt;
  }

  /** Upward, and as long as gravity is strong. */
  pull() {
    const { hole, place, heading, up } = this;
    if (!this.realGravity) return hole.chart(place).dy;
    // What counts is the center of mass. Go there, and take our own directions along to compare.
    const axes = [heading, up, cross(heading, up)];
    let center = { place, vectors: axes };
    for (let i = 0; i < 3; i++) {
      const moved = hole.move(center.place, scale(center.vectors[1], (CENTER - EYE_HEIGHT) / 3), center.vectors);
      center = hole.convert(moved.place, moved.vectors); // it can be in the ball while the eyes aren't
    }
    const pull = hole.gravity(center.place);
    return axes.reduce((sum, axis, i) => add(sum, axis, dot(pull, center.vectors[i])), [0, 0, 0]);
  }

  /** The way up along which we rise and fall, even if we are not upright yet. */
  findVertical() {
    const { dy } = this.hole.chart(this.place);
    return length(dy) > 0.2 ? normalize(dy) : this.up;
  }

  fall(dt, input) {
    // It can pull a bit to the side, but shoes don't slide
    const pull = this.pull();
    this.velocity = add(this.velocity, this.grounded ? scale(this.up, length(pull)) : pull, -GRAVITY * dt);
    if (!this.realGravity && this.place.n && this.feet() < DECK - STEP) {
      // Off the bridge, down in the throat is a point on the sphere. Real gravity pulls us out from
      // there, but this one would keep us.
      this.velocity = add(scale(this.velocity, Math.exp(-dt)), this.place.n, 6 * (Math.sign(this.place.l) || 1) * dt);
    }
    if (input.jump && this.grounded) {
      this.velocity = add(this.velocity, this.up, JUMP - dot(this.velocity, this.up));
      this.grounded = false;
    }
  }

  feet() {
    return this.hole.chart(this.place).y - EYE_HEIGHT;
  }

  moveOutside(dt) {
    const x = [...this.place.x];
    const v = this.velocity;
    if (this.flying) {
      for (let i = 0; i < 3; i++) x[i] += v[i] * dt;
      x[1] = Math.max(x[1], 0.3);
    } else {
      const feet = x[1] - EYE_HEIGHT;
      for (const axis of [0, 2]) {
        const to = [...x];
        to[axis] += v[axis] * dt;
        // Whoever is stuck may leave
        if (isBlocked(to, feet) && !isBlocked(x, feet)) v[axis] = 0;
        else x[axis] = to[axis];
      }
      const floor = floorBelow(x, feet);
      const to = feet + v[1] * dt;
      this.land(to, floor);
      x[1] = (this.grounded ? floor : to) + EYE_HEIGHT;
    }
    x.splice(0, 3, ...this.hole.pass(this.place.x, x));
    const far = Math.hypot(x[0], x[2]);
    if (far > WORLD_RADIUS) for (const axis of [0, 2]) x[axis] *= WORLD_RADIUS / far;
    this.place = { x };
    // Outside, the way up is always the same, except while turning back after flying
    this.straighten(dt, [0, 1, 0]);
  }

  moveInside(dt) {
    const before = this.feet();
    this.go(scale(this.velocity, dt));
    if (!this.flying) {
      const { y, z } = this.hole.chart(this.place);
      const limit = HALF_WIDTH - 0.03 - HALF; // a bit less than outside, so that nobody comes out stuck
      const onBridge = before > DECK - STEP && Math.abs(z) < HALF_WIDTH;
      const floor = onBridge ? DECK : 0;
      this.land(y - EYE_HEIGHT, floor);
      // In curved space, moving up also moves us aside a little, so once isn't enough
      for (let i = 0; i < 3; i++) {
        const now = this.hole.chart(this.place);
        // The railing. It has no top in here, because there is nothing to land on.
        if (onBridge && Math.abs(now.z) > limit) this.shift('dz', clamp(now.z, limit) - now.z);
        if (this.grounded) this.shift('dy', floor + EYE_HEIGHT - this.hole.chart(this.place).y);
      }
    }
    this.straighten(dt, this.hole.chart(this.place).dy);
  }

  /** Decides if the feet are on the floor, and softens the landing. */
  land(feet, floor) {
    const vertical = this.grounded ? this.up : this.findVertical();
    const rising = dot(this.velocity, vertical);
    const stays = this.grounded && feet - floor < 0.1; // also when walking down a ramp
    if (!stays && (feet > floor || rising > 0)) {
      this.grounded = false;
      return;
    }
    if (!this.grounded) this.dipping -= 0.35 * rising;
    this.grounded = true;
    this.velocity = add(this.velocity, vertical, -rising);
  }

  go(step) {
    const { heading, up, velocity } = this;
    const { place, vectors } = this.hole.move(this.place, step, [heading, up, velocity, this.forward]);
    this.place = place;
    [this.heading, this.up, this.velocity, this.ahead] = vectors;
  }

  /** Change one of the coordinates of the bridge, and leave the velocity in that direction out. */
  shift(gradient, amount) {
    for (let i = 0, left = amount; i < 2; i++) {
      const before = this.hole.chart(this.place);
      const g = before[gradient];
      this.go(scale(g, left / dot(g, g)));
      left -= this.hole.chart(this.place)[gradient[1]] - before[gradient[1]];
    }
    if (gradient === 'dz') this.velocity = without(this.velocity, normalize(this.hole.chart(this.place).dz));
  }

  /** Turn our own up towards the real one, which can be missing in the throat. */
  straighten(dt, real) {
    const strength = length(real);
    const ahead = this.place.x || !this.ahead ? this.forward : this.ahead;
    // Quickly if we stand on something. In the air it takes a while, in case we go over the top.
    const rate = this.flying ? 1.5 : this.grounded || this.place.x ? 25 : 5;
    if (strength > 0.05) {
      const target = scale(real, 1 / strength);
      const angle = Math.acos(clamp(dot(this.up, target), 1));
      let aside = without(target, this.up);
      // Exactly the wrong way up: tip over forward
      if (length(aside) < 1e-3) aside = this.heading;
      const turn = angle * (1 - Math.exp(-dt * strength * rate));
      this.up = normalize(add(scale(this.up, Math.cos(turn)), normalize(aside), Math.sin(turn)));
    } else this.up = normalize(this.up);
    if (this.flying) {
      // The view stays, so its angle to the way up changes
      const level = without(ahead, this.up);
      if (length(level) > 0.02) this.heading = level;
      this.pitch = clamp(Math.asin(clamp(dot(ahead, this.up), 1)), STEEPEST);
    }
    this.heading = normalize(without(this.heading, this.up));
  }
}

/** Directions along the bridge, upward and to the side. */
function findAxes({ dx, dy }) {
  const up = normalize(dy);
  const along = normalize(without(dx, up));
  return [along, up, cross(along, up)];
}

const clamp = (value, most) => Math.max(-most, Math.min(most, value));

function isBlocked([x, , z], feet) {
  return SOLIDS.some(({ min, max, lo, hi }) =>
    x + HALF > min[0] && x - HALF < max[0] && z + HALF > min[1] && z - HALF < max[1] &&
    lo(x, z) < feet + TALL && hi(x, z) > feet + STEP);
}

function floorBelow([x, , z], feet) {
  let floor = 0;
  for (const { min, max, hi } of SOLIDS) {
    if (x < min[0] || x > max[0] || z < min[1] || z > max[1]) continue;
    const top = hi(x, z);
    if (top <= feet + STEP) floor = Math.max(floor, top);
  }
  return floor;
}
