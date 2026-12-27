// What stands where. Both the shader and the player's collisions use these lists.
// Everything is in m, with y up and the bridge along x. Colours are sRGB.

import { HEIGHT } from './space.js';

export const EYE_HEIGHT = 1.65;
// Top of the bridge. Eyes pass exactly through the middle of the throat, or else walking straight
// ahead would tilt the view: only there is the bridge as straight as light.
export const DECK = HEIGHT - EYE_HEIGHT;
export const DECK_THICKNESS = 0.15;
export const HALF_WIDTH = 0.96; // of the bridge
export const RAIL = 1; // height
export const BRIDGE_END = 26; // the bridge goes from -26 to 26
export const RAMP_RUN = 8.2; // how far the ramps go, on the map
export const WORLD_RADIUS = 60;

// Walls have windows every 2.4 m and floors every 2.8 m, so that is what sizes are multiples of
const house = (x0, z0, wide, deep, floors, color) =>
  ({ min: [2.4 * x0, 0, 2.4 * z0], max: [2.4 * (x0 + wide), 2.8 * floors, 2.4 * (z0 + deep)], color });
export const HOUSES = [
  // Warm colours around mouth A and cool ones around B, to tell which is which through the other
  house(-11, -8, 3, 3, 2, '#d96f42'),
  house(-6, -9, 2, 2, 4, '#e8b23e'),
  house(-11, 6, 3, 3, 3, '#c0392f'),
  house(-19, -2, 2, 4, 3, '#e5893a'),
  house(-2, -10, 3, 2, 2, '#e6dcc4'),
  house(-4, 12, 3, 2, 2, '#a8658f'),
  house(4, -9, 2, 2, 5, '#3f79c4'),
  house(8, -8, 3, 3, 2, '#36a392'),
  house(8, 6, 2, 3, 4, '#3a5a9e'),
  house(17, -2, 2, 4, 3, '#4aa3cf'),
];

export const TREES = [
  // [x, z, height]
  [-17, -11, 5], [-3, -14, 4.5], [4, -13, 5.5], [16.5, -9.5, 4.6], [-15.5, 13, 5.2], [16, 12, 4.8],
  [-30, 9, 6], [30, -10, 6.2], [29, 9, 5], [-31, -9, 5.4], [6, 24, 5.6], [-14, 24, 5],
];

export const PILLARS = [-25, -21, -4.5, 4.5, 21, 25];

/** Things that can be stood on or walked into: between lo and hi above the ground at (x, z). */
const block = (min, max) => ({ min: [min[0], min[2]], max: [max[0], max[2]], lo: () => min[1], hi: () => max[1] });
const rail = (min, max, floor) => ({ min, max, lo: floor, hi: (x, z) => floor(x, z) + RAIL });
const plate = (min, max, floor) => ({ min, max, lo: (x, z) => floor(x, z) - DECK_THICKNESS, hi: floor });

const W = HALF_WIDTH;
const level = () => DECK;
const slope = DECK / RAMP_RUN;
const middle = (x, z) => DECK - slope * Math.min(RAMP_RUN, Math.max(0, z - W));
const ends = (x) => DECK - slope * Math.min(RAMP_RUN, Math.max(0, Math.abs(x) - BRIDGE_END));
const far = BRIDGE_END + RAMP_RUN;

export const SOLIDS = [
  ...HOUSES.map(({ min, max }) => block(min, max)),
  ...TREES.map(([x, z, height]) => block([x - 0.2, 0, z - 0.2], [x + 0.2, height, z + 0.2])),
  ...PILLARS.map((x) => block([x - 0.15, 0, -0.8], [x + 0.15, DECK - DECK_THICKNESS, 0.8])),
  plate([-BRIDGE_END, -W], [BRIDGE_END, W], level),
  plate([-far, -W], [-BRIDGE_END, W], ends),
  plate([BRIDGE_END, -W], [far, W], ends),
  plate([-W, W], [W, W + RAMP_RUN], middle),
  rail([-far, -W - 0.02], [far, -W + 0.02], ends),
  rail([-far, W - 0.02], [-W, W + 0.02], ends),
  rail([W, W - 0.02], [far, W + 0.02], ends),
  rail([-W - 0.02, W], [-W + 0.02, W + RAMP_RUN], middle),
  rail([W - 0.02, W], [W + 0.02, W + RAMP_RUN], middle),
];
