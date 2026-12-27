// The shape of space. No DOM or three.js in here, so it can be tested in Node.
//
// Space is flat and ordinary except within a ball around each mouth. In there, a place is given by
//   l: how far it is from the middle of the throat, positive on the side of mouth A
//   n: a unit vector, the direction from the middle of the mouth
// and all places with the same l form a sphere. In flat space its radius would grow as fast as l.
// Here it stops shrinking at the throat, which goes on for a while and then widens again on the
// other side. The metric is dl² + r(l)² dn², without any effect on time.
//
// Outside, a place is a point x in the world. Both are kept in one object: {x} or {l, n}.
//
// Directions in the ball are ordinary vectors V too: the part along n is the part along l, and the
// rest is along the sphere. Around mouth A that is simply the direction in the world.

import { add, cross, dot, length, normalize, scale } from './vector.js';

export const HEIGHT = 5; // m, of the middle of both mouths
export const A = [-13, HEIGHT, 0];
export const B = [13, HEIGHT, 0];

const MARGIN = 0.02; // m around the ball in which places still count as inside
const mirror = (v) => [-v[0], v[1], v[2]];

export class Wormhole {
  /** `radius` and `length` of the throat, and `width` of the curved part on each side of it, in m. */
  constructor({ radius, length: long, width }) {
    this.radius = radius;
    this.length = long;
    this.width = width;
    this.half = long / 2;
    this.edge = this.half + width; // l at which space becomes flat
    this.ball = radius + width / 2; // r there
    this.offset = this.edge - this.ball; // l - r everywhere outside
  }

  /** How far we are through the curved part: 0 in the throat, 1 in flat space. */
  part(l) {
    return Math.min(1, Math.max(0, (Math.abs(l) - this.half) / this.width));
  }

  r(l) {
    const u = this.part(l);
    return this.radius + this.width * u ** 3 * (1 - u / 2) + Math.max(0, Math.abs(l) - this.edge);
  }

  /** dr/dl, from -1 to 1. */
  slope(l) {
    const u = this.part(l);
    return Math.sign(l) * u * u * (3 - 2 * u);
  }

  /** The l at some r, on the side of mouth A. */
  lAt(r) {
    if (r >= this.ball) return r + this.offset;
    let [low, high] = [this.half, this.edge];
    for (let i = 0; i < 50; i++) {
      const middle = (low + high) / 2;
      if (this.r(middle) < r) low = middle;
      else high = middle;
    }
    return high;
  }

  /** Between the two ways to describe a place. `vectors` are directions there, and come along. */
  convert(place, vectors = []) {
    if (place.x) {
      for (const mouth of [A, B]) {
        const from = add(place.x, mouth, -1);
        const r = length(from);
        if (r > this.ball + MARGIN) continue;
        const l = this.lAt(r);
        if (mouth === A) return { place: { l, n: scale(from, 1 / r) }, vectors };
        const n = mirror(scale(from, 1 / r));
        return { place: { l: -l, n }, vectors: vectors.map((v) => flip(mirror(v), n)) };
      }
    } else if (Math.abs(place.l) > this.edge + 1.5 * MARGIN) {
      return { place: { x: this.toWorld(place) }, vectors: vectors.map((v) => this.directionToWorld(place, v)) };
    }
    return { place, vectors };
  }

  /** Where a place would be if the ball around the mouth were flat. Exact at its edge and outside. */
  toWorld({ x, l, n }) {
    if (x) return x;
    // Never quite on the throat itself, or rounding would decide which side of it we see
    const r = Math.max(this.r(l), this.radius + 0.002);
    return l >= 0 ? add(A, n, r) : add(B, mirror(n), r);
  }

  directionToWorld({ x, l, n }, v) {
    return x || l >= 0 ? v : mirror(flip(v, n));
  }

  /** Go straight ahead by `step`. `vectors` are carried along without turning them. */
  move(place, step, vectors = []) {
    if (place.x) return { place: { x: add(place.x, step) }, vectors };
    const count = Math.max(1, Math.ceil(length(step) / 0.05));
    let state = [[place.l, 0, 0], place.n, scale(step, 1 / count), ...vectors];
    const change = ([[l], n, u]) => {
      const r = this.r(l);
      const along = dot(u, n);
      const turn = scale(cross(n, u), (1 - this.slope(l)) / r); // how curved space turns directions
      return [[along, 0, 0], scale(add(u, n, -along), 1 / r), turn];
    };
    const advance = (from, [dl, dn, turn], h, at) => [
      add(from[0], dl, h), add(from[1], dn, h), ...from.slice(2).map((v, i) => add(v, cross(turn, at[i + 2]), h)),
    ];
    for (let i = 0; i < count; i++) {
      // Midpoint steps
      const middle = advance(state, change(state), 0.5, state);
      state = advance(state, change(middle), 1, middle);
      state[1] = normalize(state[1]);
    }
    const [[l], n, , ...carried] = state;
    return { place: { l, n }, vectors: carried };
  }

  /**
   * Coordinates for things that reach into the wormhole, like the bridge: x, y and z of the world,
   * continued smoothly into the throat. They are the usual ones outside the ball. `s` is x for
   * something that goes straight through, and `side` is which of the two bridges through the
   * throat is closer: 1 for the one between the mouths.
   * The gradients say in which direction, and how fast, each of them increases.
   */
  chart(place) {
    if (place.x) {
      return { x: place.x[0], y: place.x[1], z: place.x[2], dx: [1, 0, 0], dy: [0, 1, 0], dz: [0, 0, 1] };
    }
    const { l, n } = place;
    const [r, slope, u] = [this.r(l), this.slope(l), this.part(l)];
    const bend = (6 * u * (1 - u)) / this.width;
    const side = n[0] >= 0 ? 1 : -1;
    const short = r - r * Math.abs(n[0]); // how much closer the plane through this point is
    const s = l - slope * short;
    const gradient = (axis, along, across) => {
      const v = [0, 0, 0];
      v[axis] = across;
      return add(v, n, along - across * n[axis]);
    };
    return {
      s, side,
      x: l >= 0 ? A[0] + side * (s - this.offset) : B[0] + side * (s + this.offset),
      y: HEIGHT + r * n[1],
      z: r * n[2],
      dx: gradient(0, side * (1 - bend * short - slope * slope * (1 - Math.abs(n[0]))), slope),
      dy: gradient(1, slope * n[1], 1),
      dz: gradient(2, slope * n[2], 1),
    };
  }
}

/** Reverses the part along n: the way out of mouth B is the way towards smaller l. */
const flip = (v, n) => add(v, n, -2 * dot(v, n));
