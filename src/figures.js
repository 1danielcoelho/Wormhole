// Where to draw people. Someone in the wormhole can stick out of both mouths at once, so each has
// an image at both. Each is [x, y, z of the feet, w], where w is
//   0: not there,  1: only the part on their side of the mouth is,  2: all of it is.

import { EYE_HEIGHT } from './player.js';
import { DECK } from './scene.js';
import { A, B } from './space.js';
import { dot, length } from './vector.js';

const REACH = 1; // m, more than anyone's arms and legs
const NOWHERE = [0, 0, 0, 0];

/** `s` and `side` as in Wormhole.chart, for someone on the bridge. */
export function findImages(hole, { s, side, y, z }) {
  const image = (mouth, x, w) => [mouth[0] + x, y, z, w];
  if (Math.abs(s) > hole.edge + REACH) {
    return s > 0
      ? [image(A, side * (s - hole.offset), 2), NOWHERE]
      : [NOWHERE, image(B, side * (s + hole.offset), 2)];
  }
  return [image(A, side * (s - hole.offset), 1), image(B, side * (s + hole.offset), 1)];
}

/** The player's own body, just behind their eyes: its images, which way it faces (x and z), and its side. */
export function findBody(player) {
  const { hole, place, heading, dip } = player;
  const { x, y, z, s, side, dx, dz } = hole.chart(place);
  let facing = [dot(heading, dx) / length(dx), dot(heading, dz) / length(dz)];
  facing = facing.map((v) => v / Math.hypot(...facing));
  const back = 0.2; // so that our feet show when looking down
  const feet = { y: y - EYE_HEIGHT - dip, z: z - back * facing[1] };
  const isA = place.x ? x < 0 : place.l >= 0;
  if (feet.y < DECK - 0.6 || Math.abs(z) > 1) {
    const only = [x - back * facing[0], feet.y, feet.z, 2];
    return { images: isA ? [only, NOWHERE] : [NOWHERE, only], facing, side: 1 };
  }
  const from = x - (isA ? A : B)[0];
  const where = place.x
    ? { side: (isA ? 1 : -1) * (from >= 0 ? 1 : -1), s: (isA ? 1 : -1) * (Math.abs(from) + hole.offset) }
    : { side, s };
  where.s -= where.side * back * facing[0];
  return { images: findImages(hole, { ...where, ...feet }), facing, side: where.side };
}
