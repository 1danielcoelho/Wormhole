// Everything three.js: the uniforms, and the one pass that makes up a frame.

import * as THREE from 'three';
import { findBody, findImages } from './figures.js';
import { Resolution } from './resolution.js';
import { DECK } from './scene.js';
import { WORLD, fullscreenVertex, traceFragment } from './shader.js';
import { ACROSS, BEHIND, buildSunlight } from './sunlight.js';
import { LANE } from './walker.js';

const MOST_PIXELS = 3840 * 2160;
const NOWHERE = [0, 0, 0, 0];

export class View {
  /** `check` draws where rays end up instead of colours, see test/check. */
  constructor(canvas, { check = false } = {}) {
    this.fov = 95;
    // Several pixels for each of the screen's, if possible, for smooth edges
    this.resolution = new Resolution(Math.min(2, Math.sqrt(MOST_PIXELS / (innerWidth * innerHeight))));
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, depth: false, powerPreference: 'high-performance' });
    this.sunlight = new THREE.DataTexture(new Uint16Array(ACROSS * BEHIND), ACROSS, BEHIND, THREE.RedFormat, THREE.HalfFloatType);
    this.sunlight.minFilter = this.sunlight.magFilter = THREE.LinearFilter;
    const { Vector2, Vector3, Vector4, Matrix3 } = THREE;
    const uniforms = {
      uSize: new Vector2(), uZoom: 1, uView: new Matrix3(), uCamera: new Vector3(), uN: new Vector3(), uL: 0, uInside: false,
      uRadius: 1, uHalf: 1, uWidth: 1, uBend: true,
      uThroatGrid: false, uMouthGrid: false, uEdgeGrid: false, uSkyGrid: false, uGroundGrid: false, uShowHouses: true,
      uFeet: Array.from({ length: 4 }, () => new Vector4()), uPose: [new Vector4(-1, 0, 0, 1), new Vector4(-1, 0, 0, 1)],
      ...WORLD, uSunlight: this.sunlight,
    };
    this.material = new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      vertexShader: fullscreenVertex,
      fragmentShader: traceFragment,
      uniforms: Object.fromEntries(Object.entries(uniforms).map(([name, value]) => [name, { value }])),
      defines: check ? { CHECK: 1 } : {},
      depthTest: false,
      depthWrite: false,
    });
    this.quad = new THREE.Mesh(new THREE.BufferGeometry(), this.material);
    this.quad.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    this.quad.frustumCulled = false;
    this.camera = new THREE.Camera();
  }

  resize(fov = this.fov) {
    this.fov = fov;
    this.renderer.setPixelRatio(this.resolution.ratio);
    this.renderer.setSize(innerWidth, innerHeight, false);
  }

  keepPace(elapsed) {
    if (this.resolution.update(elapsed)) this.resize();
  }

  setScene(player, walker, { effects, show }) {
    const { uniforms } = this.material;
    const set = (name, value) => (uniforms[name].value = value);
    const { hole } = player;
    const { bend } = effects;
    const camera = player.camera();
    // Without the bending, the balls around the mouths are as flat as the rest
    const place = bend ? camera.place : { x: hole.toWorld(camera.place) };
    const turn = (v) => (bend ? v : hole.directionToWorld(camera.place, v));
    uniforms.uView.value.fromArray([...turn(camera.right), ...turn(camera.up), ...turn(camera.back)]);
    set('uZoom', Math.tan((this.fov * Math.PI) / 360));
    set('uInside', !place.x);
    if (place.x) uniforms.uCamera.value.set(...place.x);
    else {
      uniforms.uN.value.set(...place.n);
      set('uL', place.l);
    }
    if (this.hole !== hole) {
      this.hole = hole;
      this.sunlight.image.data.set(Array.from(buildSunlight(hole), (v) => THREE.DataUtils.toHalfFloat(v)));
      this.sunlight.needsUpdate = true;
    }
    set('uRadius', hole.radius);
    set('uHalf', hole.half);
    set('uWidth', hole.width);
    set('uBend', bend);
    set('uThroatGrid', show.throatGrid);
    set('uMouthGrid', show.mouthGrid);
    set('uEdgeGrid', show.edgeGrid);
    set('uSkyGrid', show.skyGrid);
    set('uGroundGrid', show.groundGrid);
    set('uShowHouses', show.houses);

    const { s } = walker;
    const [a, b] = show.walker ? findImages(hole, bend, { s, side: 1, y: DECK, z: LANE }) : [NOWHERE, NOWHERE];
    const { images, facing, side } = findBody(player, bend);
    const visible = show.body && !player.flying;
    const all = [a, b, ...images.map((image) => (visible ? image : NOWHERE))];
    uniforms.uFeet.value.forEach((feet, i) => feet.set(...all[i]));
    const [walkerPose, bodyPose] = uniforms.uPose.value;
    walkerPose.z = 0.5 * Math.sin(walker.stride);
    bodyPose.set(...facing, 0.5 * player.swing * Math.sin(player.stride), side);
  }

  draw(target = null) {
    const canvas = this.renderer.domElement;
    this.material.uniforms.uSize.value.set(target?.width ?? canvas.width, target?.height ?? canvas.height);
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.quad, this.camera);
  }
}
