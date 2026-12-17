import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { actorBox } from '../js/photo.js';

// A player running straight at the lens: his body width comes from the floor, which must be the same width on screen
// whatever the frame's shape (it was tuned on a 4:5 frame).
const boxAt = (aspect) => {
  const cam = new THREE.PerspectiveCamera(12, aspect, 0.1, 600); cam.position.set(0, 1.15, 30); cam.lookAt(0, 1.15, 0); cam.updateMatrixWorld();
  return actorBox(cam, { x: 0, z: 0, f: Math.PI / 2, anim: 'run' });
};
test('the body-width floor is the same on screen for a 4:5 and a 3:2 frame', () => {
  const tall = boxAt(0.8), wide = boxAt(1.5);
  assert.ok(Math.abs(tall.hw * 0.8 - wide.hw * 1.5) < 1e-9, `pixels per frame height: ${tall.hw * 0.8} vs ${wide.hw * 1.5}`);
  assert.ok(Math.abs(tall.hw - tall.h * 0.22) < 1e-9, 'the 4:5 value stays as tuned');
});
