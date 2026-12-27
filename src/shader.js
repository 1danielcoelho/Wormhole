// All GLSL lives here. Each pixel follows one light ray backwards from the camera, through flat
// space in one go and through the balls around the mouths in small steps, until it hits something.
//
// See space.js for how places and directions are described.
//
// Don't write -sign(x) inside a vec3(): that crashes the compiler Chrome uses on Windows.

import {
  BRIDGE_END, DECK, DECK_THICKNESS, HALF_WIDTH, HOUSES, PILLARS, RAIL, RAMP_RUN, TREES,
} from './scene.js';
import { A, B } from './space.js';
import { FARTHEST, WIDEST } from './sunlight.js';

const float = (x) => (Number.isInteger(x) ? `${x}.0` : `${+x.toFixed(6)}`);
const vec3 = (v) => `vec3(${v.map(float).join(', ')})`;
/** sRGB to linear light. */
const paint = (hex) => vec3([1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2));

const RAMP_LENGTH = Math.hypot(DECK, RAMP_RUN);
const [RAMP_COS, RAMP_SIN] = [RAMP_RUN / RAMP_LENGTH, DECK / RAMP_LENGTH];

const paintArray = (hex) => [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2);
/** Everything box-shaped in the world: [low x, y, z, kind, high x, y, z, 0, red, green, blue, 0]. */
const BOXES = [
  ...HOUSES.flatMap(({ min, max, color }) => [
    [...min, 1, ...max, 0, ...paintArray(color), 0],
    [min[0] - 0.3, max[1], min[2] - 0.3, 0, max[0] + 0.3, max[1] + 0.35, max[2] + 0.3, 0, ...paintArray('#5a5550'), 0],
  ]),
  ...TREES.map(([x, z, height]) => [x - 0.15, 0, z - 0.15, 0, x + 0.15, 0.6 * height, z + 0.15, 0, ...paintArray('#6d4c33'), 0]),
  ...PILLARS.map((x) => [x - 0.15, 0, -0.8, 0, x + 0.15, DECK - DECK_THICKNESS, 0.8, 0, ...paintArray('#a9a49c'), 0]),
];
/** Everything round: [x, y, z, radius, red, green, blue, 0]. */
const SPHERES = TREES.map(([x, z, height]) =>
  [x, 0.72 * height, z, 0.28 * height, ...paintArray(x < 0 ? '#7f9a35' : '#3f8a55'), 0]);
export const WORLD = { uBoxes: BOXES.flat(), uSpheres: SPHERES.flat() };
const FIXED = HOUSES.length * 2 + TREES.length; // boxes before this one can be switched off

export const fullscreenVertex = /* glsl */ `
in vec3 position;
void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const space = /* glsl */ `
uniform float uRadius, uHalf, uWidth; // of the throat, and of the curved part on each side of it
const vec3 A = ${vec3(A)}, B = ${vec3(B)}; // the mouths

float edge() { return uHalf + uWidth; } // l where space becomes flat
float ball() { return uRadius + 0.5 * uWidth; } // r there
float offset() { return edge() - ball(); } // l - r outside
float radiusAt(float l) {
  float u = clamp((abs(l) - uHalf) / uWidth, 0.0, 1.0);
  return uRadius + uWidth * u * u * u * (1.0 - 0.5 * u) + max(abs(l) - edge(), 0.0);
}
float slopeAt(float l) {
  float u = clamp((abs(l) - uHalf) / uWidth, 0.0, 1.0);
  return (l < 0.0 ? -1.0 : 1.0) * u * u * (3.0 - 2.0 * u);
}
vec3 mirror(vec3 v) { return vec3(-v.x, v.yz); }

// World coordinates that go on smoothly into the wormhole, see Wormhole.chart. In the middle they
// jump from those around mouth A to those around B. To compare two places, take the same for both.
vec3 chart(float l, float r, vec3 n, bool isA) {
  float side = n.x >= 0.0 ? 1.0 : -1.0;
  float s = l - slopeAt(l) * (r - r * abs(n.x));
  return vec3(isA ? A.x + side * (s - offset()) : B.x + side * (s + offset()), A.y + r * n.y, r * n.z);
}
`;

const things = /* glsl */ `
uniform bool uShowHouses;
uniform vec4 uBoxes[${3 * BOXES.length}], uSpheres[${2 * SPHERES.length}];
// The walker at mouth A and at mouth B, then the player's body at A and at B, see figures.js
uniform vec4 uFeet[4]; // w: 0 is not there, 1 only on its side, 2 all
uniform vec4 uPose[2]; // xy: where it faces (x and z), z: angle of the limbs, w: which side of the mouths

const float PLAIN = 0.0, WALL = 1.0, LEAVES = 2.0;
struct Hit { float t; float kind; vec3 color; vec3 normal; };

void box(vec3 o, vec3 d, vec3 low, vec3 high, float kind, vec3 color, inout Hit hit) {
  vec3 p = (low - o) / d, q = (high - o) / d;
  vec3 near = min(p, q), far = max(p, q);
  float t = max(max(near.x, near.y), near.z);
  if (t > min(min(far.x, far.y), far.z) || t < 1e-4 || t > hit.t) return;
  hit.t = t;
  hit.kind = kind;
  hit.color = color;
  hit.normal = vec3(equal(near, vec3(t))) * mix(vec3(1.0), vec3(-1.0), greaterThan(d, vec3(0.0)));
}

void sphere(vec3 o, vec3 d, vec3 center, float radius, vec3 color, inout Hit hit) {
  vec3 q = o - center;
  float a = dot(d, d), b = dot(q, d), e = b * b - a * (dot(q, q) - radius * radius);
  if (e < 0.0) return;
  float t = (-b - sqrt(e)) / a;
  if (t < 1e-4 || t > hit.t) return;
  hit.t = t;
  hit.kind = LEAVES;
  hit.color = color;
  hit.normal = (q + t * d) / radius;
}

void plane(float t, bool there, vec3 color, vec3 normal, inout Hit hit) {
  if (!there || t < 1e-4 || t > hit.t) return;
  hit.t = t;
  hit.kind = PLAIN;
  hit.color = color;
  hit.normal = normal;
}

// Planks and posts are counted from the closer mouth. While a ray passes the middle of the throat,
// x is the one of the mouth it comes from, and this leads to the other: [x of the middle, on which
// side of it, by how much]
vec3 beyond = vec3(0.0);
float countFrom(float x) { return x + ((x - beyond.x) * beyond.y > 0.0 ? beyond.z : 0.0); }

void railing(vec3 o, vec3 d, float z, vec2 range, vec2 gap, vec3 color, inout Hit hit) {
  float t = (z - o.z) / d.z;
  vec3 p = o + t * d;
  bool here = p.x > range.x && p.x < range.y;
  bool beam = p.y > -${float(DECK_THICKNESS)} && p.y < 0.0;
  bool bars = p.y >= 0.0 && p.y < ${float(RAIL)} && !(p.x > gap.x && p.x < gap.y)
    && (p.y > ${float(RAIL - 0.06)} || abs(p.y - 0.5) < 0.02 || abs(fract(countFrom(p.x) / 1.5) - 0.5) < 0.018);
  plane(t, here && (beam || bars), beam ? ${paint('#6b4a2e')} : color, vec3(0.0, 0.0, d.z > 0.0 ? -1.0 : 1.0), hit);
}

/** A walkway along x with its top at y = 0. Its railings are red at z > 0 and blue at z < 0. */
void walkway(vec3 o, vec3 d, vec2 range, vec2 gap, inout Hit hit) {
  float side = d.y > 0.0 ? -1.0 : 1.0;
  float t = -o.y / d.y;
  vec3 p = o + t * d;
  float along = countFrom(p.x) / 0.25, plank = floor(along);
  vec3 wood = mix(${paint('#a5764a')}, ${paint('#c99b69')}, fract(sin(plank * 12.99) * 437.5));
  if (along - plank < 0.06) wood *= 0.25;
  plane(t, p.x > range.x && p.x < range.y && abs(p.z) < ${float(HALF_WIDTH)}, wood, vec3(0.0, side, 0.0), hit);
  t = (-${float(DECK_THICKNESS)} - o.y) / d.y;
  p = o + t * d;
  plane(t, p.x > range.x && p.x < range.y && abs(p.z) < ${float(HALF_WIDTH)}, ${paint('#5b4029')}, vec3(0.0, side, 0.0), hit);
  railing(o, d, ${float(HALF_WIDTH)}, range, gap, ${paint('#d8432f')}, hit);
  railing(o, d, -${float(HALF_WIDTH)}, range, vec2(0.0), ${paint('#2f6fd0')}, hit);
}

/** Coordinates in which a ramp is level. Its top is at the origin, and it leads down along x. */
vec3 toRamp(vec3 v) { return vec3(${float(RAMP_COS)} * v.x - ${float(RAMP_SIN)} * v.y, ${float(RAMP_SIN)} * v.x + ${float(RAMP_COS)} * v.y, v.z); }
vec3 fromRamp(vec3 v) { return vec3(${float(RAMP_COS)} * v.x + ${float(RAMP_SIN)} * v.y, ${float(RAMP_COS)} * v.y - ${float(RAMP_SIN)} * v.x, v.z); }

void limb(vec3 o, vec3 d, vec3 low, vec3 high, float pivot, float angle, vec3 color, inout Hit hit) {
  float c = cos(angle), s = sin(angle);
  vec3 p = vec3(o.x, o.y - pivot, o.z), up = vec3(0.0, pivot, 0.0);
  vec3 q = vec3(c * p.x - s * p.y, s * p.x + c * p.y, p.z), e = vec3(c * d.x - s * d.y, s * d.x + c * d.y, d.z);
  float before = hit.t;
  box(q, e, low - up, high - up, PLAIN, color, hit);
  if (hit.t < before) hit.normal = vec3(c * hit.normal.x + s * hit.normal.y, c * hit.normal.y - s * hit.normal.x, hit.normal.z);
}

/** Someone with their feet at the origin. */
void figure(vec3 o, vec3 d, vec4 pose, vec3 shirt, bool head, inout Hit hit) {
  // Not even close?
  vec3 q = o - vec3(0.0, 0.92, 0.0);
  float a = dot(d, d), along = clamp(-dot(q, d) / a, 0.0, hit.t);
  vec3 closest = q + along * d;
  if (dot(closest, closest) > 1.05) return;
  // Turn so that they face -x
  vec2 f = pose.xy;
  vec3 p = vec3(-dot(f, o.xz), o.y, f.y * o.x - f.x * o.z), e = vec3(-dot(f, d.xz), d.y, f.y * d.x - f.x * d.z);
  vec3 trousers = ${paint('#34456b')}, skin = ${paint('#e0ac84')}, hair = ${paint('#3b2415')};
  float w = pose.z, before = hit.t;
  limb(p, e, vec3(-0.09, 0.02, -0.19), vec3(0.09, 0.86, -0.03), 0.86, w, trousers, hit);
  limb(p, e, vec3(-0.09, 0.02, 0.03), vec3(0.09, 0.86, 0.19), 0.86, -w, trousers, hit);
  limb(p, e, vec3(-0.06, 0.8, -0.35), vec3(0.06, 1.4, -0.23), 1.4, -0.9 * w, shirt, hit);
  limb(p, e, vec3(-0.06, 0.8, 0.23), vec3(0.06, 1.4, 0.35), 1.4, 0.9 * w, shirt, hit);
  box(p, e, vec3(-0.12, 0.85, -0.22), vec3(0.12, 1.45, 0.22), PLAIN, shirt, hit);
  if (head) {
    box(p, e, vec3(-0.13, 1.48, -0.12), vec3(0.12, 1.76, 0.12), PLAIN, skin, hit);
    box(p, e, vec3(-0.11, 1.7, -0.13), vec3(0.14, 1.81, 0.13), PLAIN, hair, hit);
  }
  if (hit.t < before) {
    vec3 n = hit.normal;
    hit.normal = vec3(-f.x * n.x + f.y * n.z, n.y, -f.y * n.x - f.x * n.z);
  }
}

const vec3 YELLOW = ${paint('#f2b417')}, GREEN = ${paint('#3f9b57')};

/**
 * In the world, side is 0: people who are partly inside only count on their side of the mouth.
 * In a ball, it is the bridge that we are at, and isA is the closer mouth.
 */
void people(vec3 o, vec3 d, float side, bool isA, bool head, inout Hit hit) {
  for (int i = 0; i < 4; i++) {
    vec4 feet = uFeet[i], pose = uPose[i / 2];
    bool atA = i % 2 == 0;
    if (feet.w < 0.5 || (side != 0.0 && (atA != isA || (feet.w < 1.5 && side != pose.w)))) continue;
    Hit other = hit;
    figure(o - feet.xyz, d, pose, i < 2 ? YELLOW : GREEN, head || i < 2, other);
    bool counts = side != 0.0 || feet.w > 1.5
      || (atA ? o.x + other.t * d.x > A.x : o.x + other.t * d.x < B.x) == (pose.w > 0.0);
    if (other.t < hit.t && counts) hit = other;
  }
}

void world(vec3 o, vec3 d, inout Hit hit) {
  for (int i = uShowHouses ? 0 : ${FIXED}; i < ${BOXES.length}; i++) {
    vec4 low = uBoxes[3 * i];
    box(o, d, low.xyz, uBoxes[3 * i + 1].xyz, low.w, uBoxes[3 * i + 2].rgb, hit);
  }
  for (int i = uShowHouses ? 0 : ${SPHERES.length}; i < ${SPHERES.length}; i++) {
    sphere(o, d, uSpheres[2 * i].xyz, uSpheres[2 * i].w, uSpheres[2 * i + 1].rgb, hit);
  }
}

/** The ramps at the ends of the bridge and in the middle, each turned as if it led down along x. */
void ramps(vec3 o, vec3 d, inout Hit hit) {
  vec3 p = o - vec3(0.0, ${float(DECK)}, 0.0);
  for (int i = 0; i < 3; i++) {
    vec3 q = i == 0 ? vec3(p.x - ${float(BRIDGE_END)}, p.yz) : i == 1 ? vec3(-p.x - ${float(BRIDGE_END)}, p.y, -p.z) : vec3(p.z - ${float(HALF_WIDTH)}, p.y, -p.x);
    vec3 e = i == 0 ? d : i == 1 ? vec3(-d.x, d.y, -d.z) : vec3(d.z, d.y, -d.x);
    float before = hit.t;
    walkway(toRamp(q), toRamp(e), vec2(0.0, ${float(RAMP_LENGTH)}), vec2(0.0), hit);
    if (hit.t < before) {
      vec3 n = fromRamp(hit.normal);
      hit.normal = i == 0 ? n : i == 1 ? vec3(-n.x, n.y, -n.z) : vec3(-n.z, n.y, n.x);
    }
  }
}
`;

const looks = /* glsl */ `
uniform bool uGroundGrid, uSkyGrid;
const vec3 SUN = ${vec3([-0.4472, 0.7454, 0.4969].map((v) => v / Math.hypot(0.4472, 0.7454, 0.4969)))};
const vec3 SUNLIGHT = vec3(1.02, 0.93, 0.78), SKYLIGHT = vec3(0.24, 0.31, 0.42);
const vec3 HAZE = vec3(0.62, 0.74, 0.86);
const vec3 WARM = ${paint('#ff7a1a')}, COOL = ${paint('#1a66ff')}; // grids that belong to mouth A and to B

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
/** 1 within width of a whole number. */
float line(float x, float width) { return step(abs(fract(x + 0.5) - 0.5), width); }

/** Lines every 15 degrees on a sphere. */
float globe(vec3 n, float width) {
  float latitude = asin(clamp(n.y, -1.0, 1.0)), longitude = atan(n.z, n.x);
  float narrow = max(cos(latitude), 0.05);
  // Fewer lines where they would run together
  float meridian = narrow > 0.25 ? 12.0 : 3.0;
  return max(line(latitude * ${float(12 / Math.PI)}, width), line(longitude * meridian * ${float(1 / Math.PI)}, width * meridian / 12.0 / narrow));
}

vec3 sky(vec3 d) {
  float up = max(d.y, 0.0);
  vec3 color = mix(HAZE, vec3(0.13, 0.31, 0.68), pow(up, 0.6));
  // Clouds on a layer far above
  if (up > 0.02) {
    vec2 p = d.xz / (up + 0.12) * 1.3;
    float cover = 0.55 * noise(p + 3.0) + 0.28 * noise(2.1 * p) + 0.17 * noise(4.3 * p + 9.0);
    color = mix(color, vec3(1.0, 0.99, 0.97), 0.85 * smoothstep(0.52, 0.8, cover) * smoothstep(0.02, 0.2, up));
  }
  float angle = atan(d.z, d.x);
  float far = 0.085 + 0.03 * sin(3.0 * angle + 1.0) + 0.018 * sin(7.0 * angle) + 0.006 * sin(19.0 * angle);
  float close = 0.045 + 0.018 * sin(4.0 * angle + 2.0) + 0.012 * sin(9.0 * angle + 1.0) + 0.004 * sin(31.0 * angle);
  if (d.y < far) color = mix(vec3(0.10, 0.19, 0.16), HAZE, 0.62);
  if (d.y < close) color = mix(vec3(0.10, 0.20, 0.08), HAZE, 0.36);
  color += vec3(6.0, 5.2, 4.0) * smoothstep(0.999988, 0.99999, dot(d, SUN)); // half a degree wide
  if (uSkyGrid && globe(d, 0.025) > 0.0) color = mix(color, d.x < 0.0 ? WARM : COOL, 0.85);
  return color;
}

vec3 ground(vec2 p, float far) {
  float r = length(p);
  vec3 grass = mix(vec3(0.10, 0.20, 0.06), vec3(0.17, 0.27, 0.09), noise(0.35 * p)) * (0.85 + 0.3 * noise(3.0 * p));
  // Tiles, warm on the side of mouth A and cool on the other
  float cool = smoothstep(-9.0, 9.0, p.x);
  vec3 tile = mix(${paint('#d9b08c')}, ${paint('#9db4cc')}, cool);
  vec2 cell = floor(p);
  // Far away the pattern is finer than a pixel
  float detail = exp(-0.02 * far);
  float dark = mod(cell.x + cell.y, 2.0);
  tile *= mix(0.82, dark < 0.5 ? 1.0 : 0.64, detail) * (1.0 + 0.1 * detail * (hash(cell) - 0.5));
  vec3 color = r < 38.0 ? tile : grass;
  if (uGroundGrid && max(line(p.x / 4.0, 0.016), line(p.y / 4.0, 0.016)) > 0.0) color = p.x < 0.0 ? WARM : COOL;
  return color;
}

uniform sampler2D uSunlight;
/** How much of the sunlight gets past the ball around a mouth to p, see sunlight.js. It is relative to the mouth. */
float passMouth(vec3 p) {
  float down = -dot(p, SUN), away = length(p + down * SUN);
  if (down < 0.0) return 1.0;
  return mix(texture(uSunlight, vec2(away / (${float(WIDEST)} * ball()), down / ${float(FARTHEST)})).r, 1.0,
    max(smoothstep(0.6, 1.0, down / ${float(FARTHEST)}), 1.0 - smoothstep(0.0, 0.5, down)));
}

/** Air scatters light on its way, so far away everything fades to the same color. */
void fade(float far, inout vec3 inShade, inout vec3 sunlight) {
  float through = exp(-0.0035 * far);
  inShade = mix(HAZE, inShade, through);
  sunlight *= through;
}

/** How a surface looks in the light from the sky, and what the sun adds to that. */
void shade(vec3 p, Hit hit, out vec3 inShade, out vec3 sunlight) {
  vec3 color = hit.color;
  if (hit.kind == WALL && abs(hit.normal.y) < 0.5) {
    vec2 at = vec2(abs(hit.normal.x) > 0.5 ? p.z : p.x, p.y) / vec2(2.4, 2.8);
    vec2 cell = fract(at), away = abs(cell - vec2(0.5, 0.55));
    if (away.x < 0.23 && away.y < 0.27) {
      color = away.x > 0.2 || away.y > 0.245 || away.x < 0.012 ? vec3(0.8) : mix(vec3(0.05, 0.08, 0.13), vec3(0.2, 0.3, 0.42), hash(floor(at) + hit.normal.xz));
    } else color *= p.y < 0.35 ? 0.6 : 0.96 + 0.06 * noise(6.0 * at);
  } else if (hit.kind == LEAVES) {
    color *= 0.6 + 0.8 * noise(5.0 * hit.normal.xz + 7.0 * hit.normal.yy + 3.0 * p.xz);
  }
  // Light from the sky, and a bit from the ground
  inShade = 1.25 * color * mix(vec3(0.17, 0.15, 0.12), SKYLIGHT, 0.5 + 0.5 * hit.normal.y);
  sunlight = color * SUNLIGHT * max(dot(hit.normal, SUN), 0.0);
}
`;

export const traceFragment = /* glsl */ `
precision highp float;
precision highp int;
out vec4 result;

uniform vec2 uSize;
uniform float uZoom; // tangent of half the field of view, along the longer side
uniform mat3 uView; // right, up and backward
uniform bool uInside; // is the camera in a ball? Then uN and uL are where it is, else uCamera
uniform vec3 uCamera, uN;
uniform float uL;
uniform bool uCurved, uThroatGrid, uMouthGrid, uEdgeGrid;
#if !defined(STEPS)
#define STEPS 600
#endif
${space}
${things}
${looks}

vec3 glass = vec3(0.0); // light from grids that we have passed
float clear = 1.0; // how much of what is behind them we see
void grid(vec3 n, vec3 color, float width) {
  float a = 0.85 * globe(n, width);
  glass += clear * a * color;
  clear *= 1.0 - a;
}

/** The same on a doorway, for when space isn't curved. */
void squares(vec2 p, vec3 color) {
  float a = 0.85 * max(line(2.0 * p.x, 0.025), line(2.0 * p.y, 0.025));
  glass += clear * a * color;
  clear *= 1.0 - a;
}

/** When a ray gets to the doorway at a mouth. It has a thin frame. */
float reachDoor(vec3 o, vec3 d, inout Hit hit) {
  float t = -o.x / d.x;
  float away = length(o.yz + t * d.yz);
  plane(t, away > uRadius && away < uRadius + 0.06, vec3(0.05), vec3(d.x > 0.0 ? -1.0 : 1.0, 0.0, 0.0), hit);
  return t > 0.0 && away <= uRadius ? t : 1e9;
}

/**
 * Light that goes almost straight to the side in the throat circles around many times, and only
 * gets a little further with each turn. How many turns from l on are the same as the last one,
 * because they reach neither the end of the straight part, nor a person, nor a post of the railing?
 * Each turn leads further by the same distance. The direction from the middle is cos(angle) * first
 * + sin(angle) * second.
 */
float emptyTurns(float l, float turn, float angle, vec3 first, vec3 second) {
  float way = turn < 0.0 ? -1.0 : 1.0;
  float free = uHalf - way * l;
  if (uThroatGrid && way * l < 0.0) free = -way * l;
  for (int i = 0; i < 4; i++) {
    if (uFeet[i].w < 0.5) continue;
    float x = uFeet[i].x - (i % 2 == 0 ? A.x : B.x), middle = i % 2 == 0 ? offset() : -offset();
    float ahead = way * (middle + uPose[i / 2].w * x - l);
    if (ahead > -0.7) free = min(free, ahead - 0.7);
    // Off the bridge, it can be on either side
    ahead = way * (middle - uPose[i / 2].w * x - l);
    if (uFeet[i].w > 1.5 && ahead > -0.7) free = min(free, ahead - 0.7);
  }
  float turns = max(floor(free / max(abs(turn), 1e-6)), 0.0);
  if (turns < 1.0) return 0.0;
#if !defined(CHECK) || CHECK == 2

  // Each turn passes the two railings at up to four places. Which of them are between the beams?
  float most = uRadius * length(vec2(first.z, second.z)), start = atan(second.z, first.z);
  if (most <= ${float(HALF_WIDTH)}) return turns;
  vec4 at = vec4(0.0), sides = vec4(1.0), away = vec4(1.0);
  for (int i = 0; i < 4; i++) {
    float to = start + (i < 2 ? 1.0 : -1.0) * acos((i % 2 == 0 ? ${float(HALF_WIDTH)} : -${float(HALF_WIDTH)}) / most);
    vec3 n = cos(to) * first + sin(to) * second;
    float y = A.y - ${float(DECK)} + uRadius * n.y;
    at[i] = l + turn * fract((to - angle) / 6.2831853);
    sides[i] = n.x >= 0.0 ? 1.0 : -1.0;
    if (y > 0.0 && y < ${float(RAIL)}) away[i] = 0.0;
  }
  if (away == vec4(1.0)) return turns;
  // Far more turns than this would hit one for sure
  turns = min(turns, 200.0);
  for (float k = 0.0; k < turns; k++) {
    vec4 there = at + k * turn;
    vec4 x = mix(B.x + sides * (there + offset()), A.x + sides * (there - offset()), step(0.0, there));
    if (any(lessThan(abs(fract(x / 1.5) - 0.5) + away, vec4(0.019)))) return k;
  }
#endif
  return turns;
}

void main() {
  vec2 screen = (2.0 * gl_FragCoord.xy - uSize) / max(uSize.x, uSize.y) * uZoom;
  vec3 d = uView * normalize(vec3(screen, -1.0));
  vec3 o = uCamera;

  // In a ball: the distance through the wormhole and how fast it changes, the sideways part of the
  // motion, and the angle covered since we came in. Light stays in one plane through the middle.
  bool inside = uInside, fresh = uInside, done = false;
  float l = uL, speed = 0.0, r = 1.0, spin = 0.0, angle = 0.0;
  vec3 n = uN, first = n, second = vec3(0.0);
  float travelled = 0.0, inThroat = 0.0; // m
  float straightFrom = 0.0; // the angle where the straight part of the throat began
  int flights = 0;
  vec3 light = HAZE; // of rays that keep going around
  // Once we hit something, one more ray goes to the sun
  bool toSun = false;
  vec3 sunlight = vec3(0.0);

  for (int i = 0; i < STEPS; i++) {
    // Each round is one stretch from o along d, up to hit.t times d
    Hit hit = Hit(1e4, PLAIN, vec3(0.0), vec3(0.0));
    float side = 0.0;
    bool isA = true, wasInside = inside;
    float l1 = l, passed = 0.0;
    vec3 before = n;

    if (!inside) {
      if (++flights > 10) break;
#if !defined(CHECK)
      float down = -o.y / d.y;
      if (down > 0.0 && down < hit.t) {
        vec2 p = o.xz + down * d.xz;
        hit = Hit(down, PLAIN, toSun ? vec3(0.0) : ground(p, down), vec3(0.0, 1.0, 0.0));
      }
      world(o, d, hit);
      ramps(o, d, hit);
#endif
    } else {
      if (fresh) {
        fresh = false;
        r = radiusAt(l);
        speed = dot(d, n);
        vec3 aside = d - speed * n;
        float across = length(aside);
        spin = r * across;
        angle = 0.0;
        straightFrom = 0.0;
        first = n;
        second = across > 1e-6 ? aside / across : vec3(0.0);
      }
      // Runge-Kutta for l'' = spin² r' / r³ and angle' = spin / r²
      float h = 0.08 * r;
      float r1 = r;
      if (max(abs(l), abs(l + h * speed)) < uHalf) {
        // Between the ends of the throat, everything goes on evenly
        if (angle - straightFrom > 6.2832) {
          float around = 6.2832 * r * r / spin;
          float turns = emptyTurns(l, around * speed, angle, first, second);
          l1 = l += turns * around * speed;
          travelled += turns * around;
          inThroat += turns * around;
          straightFrom = angle;
        }
        l += h * speed;
        angle += spin * h / (r * r);
        inThroat += h;
      } else {
        // Small steps where the curvature changes
        h = min(h, 0.1 * uWidth + 0.5 * max(uHalf - abs(l), 0.0));
        float k = spin * spin;
        float v1 = speed, a1 = k * slopeAt(l1) / (r1 * r1 * r1);
        float l2 = l + 0.5 * h * v1, v2 = speed + 0.5 * h * a1, r2 = radiusAt(l2), a2 = k * slopeAt(l2) / (r2 * r2 * r2);
        float l3 = l + 0.5 * h * v2, v3 = speed + 0.5 * h * a2, r3 = radiusAt(l3), a3 = k * slopeAt(l3) / (r3 * r3 * r3);
        float l4 = l + h * v3, v4 = speed + h * a3, r4 = radiusAt(l4), a4 = k * slopeAt(l4) / (r4 * r4 * r4);
        l += h / 6.0 * (v1 + 2.0 * v2 + 2.0 * v3 + v4);
        speed += h / 6.0 * (a1 + 2.0 * a2 + 2.0 * a3 + a4);
        angle += spin * h / 6.0 * (1.0 / (r1 * r1) + 2.0 / (r2 * r2) + 2.0 / (r3 * r3) + 1.0 / (r4 * r4));
        r = radiusAt(l);
        straightFrom = angle;
      }
      n = cos(angle) * first + sin(angle) * second;
      passed = l - l1;
      travelled += h;
      // In the coordinates of the mouth where this step began, also if it ends past the middle
      isA = l1 >= 0.0;
      o = chart(l1, r1, before, isA);
      d = chart(l, r, n, isA) - o;
      hit.t = 1.0001;
      side = n.x >= 0.0 ? 1.0 : -1.0;
      // Between the two bridges, x jumps. Nothing is there.
      if (before.x * n.x < 0.0 && abs(d.x) > 1.0) hit.t = 0.0;
    }

    // Most steps in a ball are nowhere near the bridge or anyone on it
    vec3 low = min(o, o + d), high = max(o, o + d);
    float top = max(max(uFeet[0].y, uFeet[1].y), max(uFeet[2].y, uFeet[3].y)) + 1.9;
    float bottom = min(min(uFeet[2].w > 0.0 ? uFeet[2].y : 1e3, uFeet[3].w > 0.0 ? uFeet[3].y : 1e3), ${float(DECK - DECK_THICKNESS)});
    float left = min(uFeet[2].z, uFeet[3].z), right = max(uFeet[2].z, uFeet[3].z); // of the player, who can fly
    if (!wasInside || (low.z < max(right, 0.4) + 1.0 && high.z > min(left, -0.4) - 1.0 && low.y < max(top, ${float(DECK + RAIL)}) && high.y > bottom - 0.1)) {
#if !defined(CHECK) || CHECK == 2
    beyond = !wasInside ? vec3(0.0) : isA ? vec3(A.x - side * offset(), -side, B.x - A.x + 2.0 * side * offset())
      : vec3(B.x + side * offset(), side, A.x - B.x - 2.0 * side * offset());
    float reach = wasInside ? 1e3 : ${float(BRIDGE_END)};
    walkway(o - vec3(0.0, ${float(DECK)}, 0.0), d, vec2(-reach, reach),
      wasInside ? vec2(0.0) : vec2(-${float(HALF_WIDTH)}, ${float(HALF_WIDTH)}), hit);
#endif
#if !defined(CHECK)
    people(o, d, side, isA, toSun || travelled > 0.6, hit);
#endif
    }

    if (!wasInside) {
      // Does it get to one of the mouths first?
      vec3 a = o - A, b = o - B;
      float ta, tb;
      if (uCurved) {
        float da = dot(a, d), db = dot(b, d);
        float ea = da * da - dot(a, a) + ball() * ball(), eb = db * db - dot(b, b) + ball() * ball();
        ta = ea > 0.0 ? -da - sqrt(ea) : -1.0;
        tb = eb > 0.0 ? -db - sqrt(eb) : -1.0;
        if (ta < 0.0) ta = 1e9;
        if (tb < 0.0) tb = 1e9;
      } else {
        ta = reachDoor(a, d, hit);
        tb = reachDoor(b, d, hit);
      }
      float t = min(ta, tb);
#if defined(CHECK)
      if (t > min(hit.t, 1e8)) {
        result = CHECK == 2 ? vec4(o + hit.t * d, hit.t < 9e3 ? 1.0 : 0.0) : vec4(d, float(i));
        return;
      }
#endif
      // Sunlight goes straight through doorways, and arrives in the same direction
      if (toSun && (uCurved || hit.t < 9e3 || t > 1e8)) {
        if (hit.t < t && hit.t < 9e3) sunlight = vec3(0.0);
        else if (uCurved) sunlight *= passMouth(a) * passMouth(b);
        light += sunlight;
        done = true;
      } else if (t > min(hit.t, 1e8)) {
        if (hit.t < 9e3) {
          shade(o + hit.t * d, hit, light, sunlight);
          fade(travelled + hit.t, light, sunlight);
          if (dot(hit.normal, SUN) > 0.0) {
            toSun = true;
            o += hit.t * d + 0.01 * hit.normal;
            d = SUN;
          } else done = true;
        } else {
          // Its colors already include the air in front of it, but not the detour
          light = sky(d);
          fade(inThroat, light, sunlight);
          done = true;
        }
      } else {
        isA = ta < tb;
        vec3 q = o + t * d - (isA ? A : B);
        travelled += t;
        if (!uCurved) {
          if (!toSun && uThroatGrid) squares(q.yz, vec3(0.1, 0.8, 0.25));
          else if (!toSun && uMouthGrid) squares(q.yz, isA ? WARM : COOL);
          o = (isA ? B : A) + q;
          o.x = (isA ? B : A).x + (d.x > 0.0 ? 1e-4 : -1e-4);
        } else {
          n = q / ball();
          l = isA ? edge() : -edge();
          if (!isA) { n = mirror(n); d = mirror(d); d -= 2.0 * dot(d, n) * n; }
          if (uEdgeGrid) grid(n, vec3(0.75), 0.02);
          inside = true;
          fresh = true;
        }
      }
    } else if (hit.t > 0.0 && hit.t <= 1.0) {
#if defined(CHECK)
      // The last step can end a bit outside
      result = vec4(o + hit.t * d, abs(mix(l1, l, hit.t)) > edge() ? 1.0 : 2.0);
      return;
#endif
      shade(o + hit.t * d, hit, light, sunlight);
      // We don't follow sunlight in here. This only makes sure that the edge doesn't show.
      light += sunlight * mix(1.0, passMouth(ball() * (isA ? n : mirror(n))), abs(slopeAt(l)));
      fade(travelled, light, sunlight);
      done = true;
    } else {
      // Where exactly did it pass the grids?
      if (uMouthGrid && (l1 - uHalf) * (l - uHalf) < 0.0) grid(normalize(mix(before, n, (uHalf - l1) / passed)), WARM, 0.03);
      if (uThroatGrid && l1 * l < 0.0) grid(normalize(mix(before, n, -l1 / passed)), vec3(0.1, 0.8, 0.25), 0.03);
      if (uMouthGrid && (l1 + uHalf) * (l + uHalf) < 0.0) grid(normalize(mix(before, n, (-uHalf - l1) / passed)), COOL, 0.03);
      if (abs(l) >= edge() && l * speed > 0.0) {
        // Flat from here on
        if (uEdgeGrid) grid(normalize(mix(before, n, clamp(((l < 0.0 ? -edge() : edge()) - l1) / passed, 0.0, 1.0))), vec3(0.75), 0.02);
        d = normalize(speed * n + spin / r * (cos(angle) * second - sin(angle) * first));
        o = A + r * n;
        if (l < 0.0) {
          d = mirror(d - 2.0 * dot(d, n) * n);
          o = B + r * mirror(n);
        }
        inside = false;
#if defined(CHECK) && CHECK == 2
        result = vec4(o, 1.0);
        return;
#endif
      }
    }
    if (done) break;
  }
#if defined(CHECK)
  result = vec4(0.0, 0.0, 0.0, -1.0);
#else
  vec3 color = glass + clear * light;
  // Bright colours fade to white instead of clipping
  color = color / (1.0 + max(color - 0.7, 0.0));
  result = vec4(pow(clamp(color, 0.0, 1.0), vec3(1.0 / 2.2)), 1.0);
#endif
}
`;
