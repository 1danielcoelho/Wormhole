// Someone who walks straight ahead on the bridge, into mouth A and out of mouth B, forever.

import { A, B } from './space.js';

const SPEED = 1.3; // m/s
const STRIDE = 1.5; // m for two steps
export const LANE = 0.36; // z, so that there is space to pass

export class Walker {
  constructor(hole, x) {
    this.hole = hole;
    this.s = x - A[0] + hole.offset; // see Wormhole.chart
    this.stride = 0;
  }

  /** The shape of the wormhole changed: stay in place outside, or equally far inside. */
  reshape(hole) {
    const { s, hole: old } = this;
    const outside = Math.abs(s) > old.edge;
    this.s = outside ? s + Math.sign(s) * (hole.offset - old.offset) : (s * hole.edge) / old.edge;
    this.hole = hole;
  }

  update(dt) {
    this.s -= SPEED * dt;
    this.stride += (SPEED * dt * 2 * Math.PI) / STRIDE;
    const half = (B[0] - A[0]) / 2 + this.hole.offset; // s in the middle between the mouths
    if (this.s < -half) this.s += 2 * half;
  }
}
