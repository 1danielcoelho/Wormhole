// Compares where the shader sends rays, in a real browser, with the geometry in space.js. That in
// turn is compared with the metric itself in test/space.test.js. The two share no equations: the
// shader uses that light stays in a plane, while space.js turns directions step by step.
// Then it walks through and looks for sudden changes in the picture, and measures the speed.
// Usage: npm run check [accuracy | seams | speed] (needs Chrome and a GPU)

import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Wormhole } from '../../src/space.js';
import { add, cross, length, normalize, scale, without } from '../../src/vector.js';
import { openPage } from './browser.js';

const [part, only] = process.argv.slice(2);
let failures = 0;

const SHAPES = {
  normal: { radius: 2.2, length: 3, width: 2.4 },
  'no throat': { radius: 1.6, length: 0, width: 4 },
  long: { radius: 2.6, length: 12, width: 0.4 },
};

const WALKS = {
  'in the middle': { shape: SHAPES.normal, z: 0 },
  'at the side': { shape: SHAPES.normal, z: -0.5 },
  'where space curves suddenly': { shape: { radius: 1.6, length: 0, width: 0.4 }, z: 0.3 },
  'without the bending of light': { shape: SHAPES.normal, z: 0.2, bend: false },
};

// All of this runs at the same time, as the reference is slow. Speed comes after that, alone.
if (part !== 'speed' && !only) {
  const jobs = [['accuracy', SHAPES], ['seams', WALKS]].filter(([name]) => !part || part === name)
    .flatMap(([name, cases]) => Object.keys(cases).map((which) => [name, which]));
  const codes = await Promise.all(jobs.map((job) => new Promise((done) => {
    spawn(process.execPath, [fileURLToPath(import.meta.url), ...job], { stdio: 'inherit' }).on('exit', done);
  })));
  failures = codes.filter((code) => code !== 0).length;
  if (part || failures) process.exit(failures ? 1 : 0);
}

const page = part === 'seams'
  ? await openPage('index.html', 'window.wormhole', { width: 800, height: 450 })
  : await openPage('test/check/page.html', 'typeof window.measure === "function"');
const call = (name, options) => page.evaluate(`${name}(${JSON.stringify(options)})`);

const outside = (x, heading) => ({ place: { x }, heading: normalize(heading), up: [0, 1, 0] });
const inside = (l, n, toward) => {
  const at = normalize(n);
  const up = normalize(without([0, 1, 0], normalize(toward)));
  return { place: { l, n: at }, heading: normalize(toward), up };
};
const CAMERAS = {
  'in front of mouth A': outside([-4, 5.6, 1], [-1, 0, -0.1]),
  'next to mouth B': outside([12, 4, 9], [0.1, 0, -1]),
  'inside, along the throat': inside(0.4, [1, 0.3, 0.1], [1, 0.1, 0.2]),
  'inside, to the side': inside(-1.2, [1, 0.3, -0.2], [0.1, 0.2, 1]),
  'inside, near the edge': inside(2, [-0.6, -0.5, 0.4], [0.7, 0.2, -0.5]),
};

/** Straight ahead until it meets no more mouths. */
function follow(hole, place, direction) {
  let state = hole.convert(place, [direction]);
  let last = null;
  for (let i = 0; i < 40000; i++) {
    const v = state.vectors[0];
    let step = 0.01;
    if (state.place.x) {
      // Jump to the next ball, if any
      const distances = [[-13, 5, 0], [13, 5, 0]].map((mouth) => {
        const q = add(state.place.x, mouth, -1);
        const b = q[0] * v[0] + q[1] * v[1] + q[2] * v[2];
        const e = b * b - length(q) ** 2 + hole.ball ** 2;
        return e > 0 && -b - Math.sqrt(e) > 0 ? -b - Math.sqrt(e) : Infinity;
      });
      step = Math.min(...distances);
      if (step === Infinity) return v;
      step += 1e-3;
      last = state;
    }
    const moved = hole.move(state.place, scale(v, step), [v]);
    state = hole.convert(moved.place, moved.vectors);
  }
  return last && null;
}

try {
  if (part === 'seams') {
    const { shape, z, bend = true } = WALKS[only];
    const [jump, where, count] = await page.evaluate(`(() => {
      const { player, ui, view, advance, draw } = wormhole;
      const [width, height] = [200, 112];
      view.renderer.setAnimationLoop(null);
      for (const [id, value] of Object.entries(${JSON.stringify(shape)})) document.getElementById(id).value = value;
      for (const [id, on] of Object.entries({ bend: ${bend}, walker: false })) document.getElementById(id).checked = on;
      ui.read();
      view.resolution.ratio = 1;
      view.resize();
      player.place = { x: [-13 + player.hole.ball + 0.6, 5.75, ${z}] };
      player.heading = [-1, 0, 0];
      const small = Object.assign(document.createElement('canvas'), { width, height }).getContext('2d', { willReadFrequently: true });
      const frames = [];
      let last = null;
      for (let i = 0; i < 420; i++) {
        advance(1 / 60, { forward: 1, right: 0 });
        draw();
        small.drawImage(view.renderer.domElement, 0, 0, width, height);
        const { data } = small.getImageData(0, 0, width, height);
        if (last) frames.push([data.reduce((sum, v, k) => sum + Math.abs(v - last[k]), 0) / data.length, JSON.stringify(player.place)]);
        last = data;
      }
      // Compared to the changes just before and after
      const jumps = frames.slice(2, -2).map(([change, place], i) => [change / Math.max(0.5, (frames[i][0] + frames[i + 4][0]) / 2), place]);
      return [...jumps.sort((a, b) => b[0] - a[0])[0], frames.filter(([, place]) => place.includes('l')).length];
    })()`);
    const ok = jump < 2 && count > 20;
    if (!ok) failures++;
    console.log(`${ok ? 'ok  ' : 'FAIL'} walking through ${only}: no frame changes more than ${jump.toFixed(1)} times as much as those around it, ${where}`);
  } else if (only) {
    const [width, height] = [24, 14];
    for (const [shapeName, shape] of [[only, SHAPES[only]]]) {
      const hole = new Wormhole(shape);
      for (const [cameraName, camera] of Object.entries(CAMERAS)) {
        const pixels = await call('capture', { shape, ...camera, width, height });
        const { heading, up } = camera;
        const right = cross(heading, up);
        const errors = [];
        let sensitive = 0;
        for (let i = 0; i < width * height; i++) {
          const [x, y] = [(2 * (i % width) + 1 - width) / width, (2 * Math.floor(i / width) + 1 - height) / width];
          const aim = (dx, dy) => normalize(add(add(heading, right, x + dx), up, y + dy));
          const expected = follow(hole, camera.place, aim(0, 0));
          const [a, b, c, rounds] = pixels.slice(4 * i, 4 * i + 4);
          // Rays that go around the throat many times turn the smallest difference into a large one.
          // So what counts is how far off a ray would have to start to end up where it does.
          const tiny = 1e-6;
          const others = [aim(tiny, 0), aim(0, tiny)].map((v) => follow(hole, camera.place, v));
          if (!expected || others.includes(null) || rounds < 0) { sensitive++; continue; }
          const growth = Math.max(1, ...others.map((other) => length(add(expected, other, -1)) / tiny));
          if (growth > 1000) sensitive++;
          else errors.push(length(add(expected, [a, b, c], -1)) / growth);
        }
        errors.sort((p, q) => p - q);
        const [most, worst] = [0.95, 1].map((share) => errors[Math.ceil(share * errors.length) - 1]);
        // At 1080p, a pixel is about 0.001 rad
        const ok = most < 1e-4 && worst < 5e-4 && sensitive < 0.1 * width * height;
        if (!ok) failures++;
        console.log(`${ok ? 'ok  ' : 'FAIL'} ${shapeName}, ${cameraName}: 95% of ${errors.length} rays within ${most.toExponential(1)} rad, `
          + `all within ${worst.toExponential(1)}, ${sensitive} went around too often to compare`);
      }
    }
  } else {
    const show = ['walker', 'body', 'houses'];
    for (const [width, height] of [[1920, 1080], [3840, 2160]]) {
      for (const [name, options] of Object.entries({
        'at the start': outside([0, 1.65, 20], [0, 0, -1]),
        'next to a mouth': outside([-13, 4, 9], [0, 0, -1]),
        'on the bridge': outside([-8, 5.75, 0], [-1, 0, 0]),
        'inside, along it': inside(1, [1, 0.35, 0], [-1, 0.35, 0]),
        'inside a long one, to the side': { ...inside(0, [1, 0.3, 0], [0, 0, 1]), shape: SHAPES.long },
        'the same with all grids': { ...inside(0, [1, 0.3, 0], [0, 0, 1]), shape: SHAPES.long, show: [...show, 'throatGrid', 'mouthGrid', 'edgeGrid', 'skyGrid', 'groundGrid'] },
      })) {
        const time = await call('measure', { shape: SHAPES.normal, show, fov: 95, ...options, width, height });
        console.log(`     ${name}, ${height}p: ${time.toFixed(1)} ms per frame`);
      }
    }
  }
  if (page.messages.length) console.log(page.messages.join('\n').slice(0, 2000));
} finally {
  await page.close();
}
process.exit(failures ? 1 : 0);
