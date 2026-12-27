// Takes pictures of the real page. Usage: node test/check/shoot.js [parts of names]
// They go to test/check/out/.

import { mkdirSync, writeFileSync } from 'node:fs';
import { openPage } from './browser.js';

const set = (id, value) => `document.getElementById('${id}').${typeof value === 'boolean' ? 'checked' : 'value'} = ${value};`;
const at = (x, y, z, yaw = 0, pitch = 0) => `player.place = { x: [${x}, ${y}, ${z}] }; player.heading = [-Math.sin(${yaw}), 0, -Math.cos(${yaw})]; player.pitch = ${pitch};`;
const inside = (l, z, yaw = 0, pitch = 0) => `player.place = { l: ${l}, n: [Math.sqrt(1 - (${z} ** 2 / player.hole.r(${l}) ** 2)), 0, ${z} / player.hole.r(${l})] };
  player.up = [0, 1, 0]; player.straighten(1, player.hole.chart(player.place).dy); player.heading = [Math.cos(${yaw}) * -1, 0, Math.sin(${yaw}) * -1]; player.straighten(0, player.up); player.pitch = ${pitch};`;
const WEST = Math.PI / 2;
const walkerAt = (s) => `walker.s = ${s}; walker.stride = 1.2;`;
const EYE = 5.75;
const grids = ['throatGrid', 'mouthGrid', 'skyGrid', 'groundGrid'].map((id) => set(id, true)).join('');
const SIDE = at(-13, 3.4, 9.5, 0, 0.12) + walkerAt(5.5) + set('fly', true);
const SHOTS = {
  start: '',
  bridge: at(2, EYE, 0, WEST) + walkerAt(9),
  mouth: at(-7.8, EYE, -0.3, WEST) + walkerAt(3),
  side: SIDE,
  sideGrid: SIDE + grids,
  sideEdge: SIDE + set('edgeGrid', true),
  sideDoorway: SIDE + set('curved', false),
  doorway: at(-9.5, EYE, 0.3, WEST) + walkerAt(3.5) + set('curved', false),
  doorwayGrid: at(-9.5, 1.65, 6, 0.6, 0.2) + set('curved', false) + set('throatGrid', true),
  sideShort: SIDE + set('length', 0),
  sideLong: SIDE + set('length', 12),
  above: at(0, 22, 30, 0, -0.55) + set('fly', true),
  ground: at(-7, 1.65, 6, 0.75, 0.25) + walkerAt(5),
  down: at(-3, EYE, 0, WEST, -1.2) + walkerAt(6),
  under: at(-13.3, 1.65, 0.4, WEST, 0.5),
  inside: inside(0.5, 0, 0) + walkerAt(-2),
  insideBack: inside(0, 0, WEST, 0) + walkerAt(-2),
  insideGrid: set('length', 12) + 'ui.read();' + inside(4, 0, 0) + walkerAt(-1) + grids,
  insideDown: inside(0.2, 0, 0.3, -1.1) + walkerAt(3),
  insideSide: inside(0.2, 0, WEST) + walkerAt(3),
  insideFlying: inside(0.4, 1.9, WEST, -0.6) + 'player.pitch = -1;' + walkerAt(1) + set('fly', true),
  ends: at(-31, 4, 9, -0.9, 0.05) + set('fly', true),
};

const out = new URL('out/', import.meta.url);
mkdirSync(out, { recursive: true });
const wanted = process.argv.slice(2);
const names = Object.keys(SHOTS).filter((name) => !wanted.length || wanted.some((part) => name.includes(part)));

async function shoot(name) {
  const page = await openPage('index.html', 'window.wormhole');
  try {
    await page.evaluate(`(() => {
      const { player, walker, ui, view, advance, draw } = wormhole;
      view.renderer.setAnimationLoop(null);
      ${SHOTS[name]}
      ui.read();
      player.settle();
      player.grounded = true;
      for (let i = 0; i < 3; i++) advance(0.005, { forward: 0, right: 0 });
      view.resize();
      draw();
    })()`);
    const { data } = await page.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(new URL(`${name}.png`, out), Buffer.from(data, 'base64'));
    console.log(name, page.messages.join('\n').slice(0, 3000));
  } finally {
    await page.close();
  }
}

// A few at a time
await Promise.all(Array.from({ length: 4 }, async () => {
  while (names.length) await shoot(names.shift());
}));
