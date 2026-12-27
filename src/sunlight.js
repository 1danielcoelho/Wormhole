// How much sunlight arrives behind a mouth. Light that hits the throat leaves through the other
// mouth, and light that passes close to it is bent towards the shadow. So there is no simple dark
// disc: we follow light at many distances from the middle, and see where it ends up.

export const ACROSS = 96; // steps away from the axis of the shadow
export const BEHIND = 48; // steps along it
export const WIDEST = 1.6; // times the radius of the ball
export const FARTHEST = 16; // m
const RAYS = 3000;

/** The angle around the middle that light covers within the ball if it doesn't get through. */
function sweep(hole, b) {
  const from = hole.lAt(b) - hole.half;
  const count = 60;
  let sum = 0;
  for (let i = 0; i < count; i++) {
    const q = (i + 0.5) / count; // closer together at the closest point
    const r = hole.r(hole.half + from + (hole.width - from) * q * q);
    sum += (b / (r * Math.sqrt(Math.max(r * r - b * b, 1e-12)))) * 2 * q * (hole.width - from);
  }
  return (2 * sum) / count;
}

/** Brightness compared to normal sunlight. Rows go away from the middle, against the sun. */
export function buildSunlight(hole) {
  const data = new Float32Array(ACROSS * BEHIND);
  const { ball, radius } = hole;
  const cell = (WIDEST * ball) / ACROSS;
  // It changes smoothly, except close to the throat, so there is no need to integrate for each ray
  const KNOWN = 200;
  const known = Array.from({ length: KNOWN + 1 }, (_, i) => sweep(hole, radius + (ball - radius) * Math.max(i / KNOWN, 1e-4) ** 2));
  const straight = ball * WIDEST;
  for (let ray = 0; ray < RAYS; ray++) {
    const b = radius + ((straight - radius) * (ray + 0.5)) / RAYS;
    const energy = (b * (straight - radius)) / RAYS / cell;
    // Coming from the sun along z. Where does it leave the ball, and in which direction?
    let [x, z, tilt] = [b, -Infinity, 0];
    if (b < ball) {
      const at = Math.sqrt((b - radius) / (ball - radius)) * KNOWN;
      const i = Math.min(KNOWN - 1, Math.floor(at));
      const aside = Math.asin(b / ball);
      const angle = aside + known[i] + (at - i) * (known[i + 1] - known[i]);
      const direction = angle + aside; // pi is straight on
      if (Math.cos(direction) > -0.05) continue; // to the side or back, where the light gets thin
      [x, z, tilt] = [ball * Math.sin(angle), -ball * Math.cos(angle), -Math.tan(direction)];
    }
    for (let row = 0; row < BEHIND; row++) {
      const down = ((row + 0.5) / BEHIND) * FARTHEST;
      const at = Math.abs(z === -Infinity ? x : x + (down - z) * tilt) / cell;
      // Share it between the two closest steps
      const low = Math.floor(at - 0.5);
      for (const [i, share] of [[low, 1 - (at - 0.5 - low)], [low + 1, at - 0.5 - low]]) {
        if (i < ACROSS) data[row * ACROSS + Math.max(i, 0)] += (energy * share) / ((Math.max(i, 0) + 0.5) * cell);
      }
    }
  }
  // Light from further out than we followed
  for (let row = 0; row < BEHIND; row++) for (let i = ACROSS - 3; i < ACROSS; i++) data[row * ACROSS + i] = 1;
  return data;
}
