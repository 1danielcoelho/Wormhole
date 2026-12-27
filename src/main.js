import { Input } from './input.js';
import { Player } from './player.js';
import { EYE_HEIGHT } from './scene.js';
import { A, B, Doorways, Wormhole } from './space.js';
import { UI } from './ui.js';
import { add, length } from './vector.js';
import { View } from './view.js';
import { Walker } from './walker.js';

const canvas = document.getElementById('view');
const view = new View(canvas);
let player;
let walker;

const ui = new UI(({ effects, shape, fov, fly }) => {
  const hole = effects.curved ? new Wormhole(shape) : new Doorways(shape.radius);
  // Both mouths don't fit on a tall screen
  player ??= new Player(hole, [1.5, EYE_HEIGHT, 22], innerWidth > innerHeight ? 0.14 : 0.38);
  walker ??= new Walker(hole, -2);
  const old = player.hole;
  if (['radius', 'length', 'width', 'curved'].some((name) => old[name] !== hole[name])) {
    player.reshape(hole);
    walker.reshape(hole);
  }
  player.flying = fly;
  player.realGravity = effects.gravity;
  view.resize(fov);
});
addEventListener('resize', () => view.resize());

const input = new Input(
  canvas,
  (dx, dy) => player.look(0.004 * ui.settings.sensitivity * dx, 0.004 * ui.settings.sensitivity * dy),
  (steps) => ui.nudgeLength(0.5 * steps),
);
addEventListener('keydown', (event) => {
  if (event.code === 'KeyF' && !event.repeat && !event.ctrlKey && !event.metaKey && !event.altKey) ui.toggleFlying();
});

/** Along the shortest way, in m. */
function measureDistance({ hole, place }) {
  if (place.n) return Math.abs(place.l);
  return Math.min(...[A, B].map((mouth) => length(add(place.x, mouth, -1)))) + hole.offset;
}

function advance(dt, controls = input.read()) {
  player.update(dt, controls);
  walker.update(dt);
}

function draw() {
  view.setScene(player, walker, ui.settings);
  view.draw();
  ui.updateHud(measureDistance(player));
}

let last = performance.now();
view.renderer.setAnimationLoop(() => {
  const now = performance.now();
  const elapsed = (now - last) / 1000;
  last = now;
  advance(Math.min(elapsed, 0.1)); // nothing leaps ahead after a stall
  view.keepPace(elapsed);
  draw();
});

// For trying things out from the console, and for test/check
window.wormhole = { player, walker, ui, view, advance, draw };
