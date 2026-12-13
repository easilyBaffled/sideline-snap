import test from 'node:test';
import assert from 'node:assert/strict';
import * as CANNON from '../vendor/cannon-es.js';
import * as THREE from '../vendor/three.module.js';
import { TUNE_DEFAULT } from '../js/contactspec.js';
import { makeWorld, addRagdoll, stepWorld, readRagdoll, POSES, fromEuler } from '../js/ragdoll.js';

const PARTS = ['torso', 'head', 'arm-left', 'arm-right', 'leg-left', 'leg-right'];
const DT = 1 / 60, T_CONTACT = 0.12; // the run starts at the handoff, 0.12 s before contact

const rotY = (a, v) => { const c = Math.cos(a), s = Math.sin(a); return [c * v[0] + s * v[2], v[1], -s * v[0] + c * v[2]]; };
const qY = (a) => [0, Math.sin(a / 2), 0, Math.cos(a / 2)];
const rotQ = (q, v) => { const r = new THREE.Vector3(...v).applyQuaternion(new THREE.Quaternion(...q)); return [r.x, r.y, r.z]; };

// A T-pose stack rooted at x, yaw about y (forward is local +z), moving at vel along x.
// Left arm is local +x, right arm local -x.
function tpose(x, yaw, vel, { hanging = false } = {}) {
  const q = qY(yaw), put = (p) => { const r = rotY(yaw, p); return [r[0] + x, r[1], r[2]]; };
  const mk = (pivot, center, half) => ({ pivot: put(pivot), q, center: put(center), half, v: [vel, 0, 0], w: [0, 0, 0] });
  const segs = {
    torso: mk([0, 0.9, 0], [0, 1.3, 0], [0.25, 0.4, 0.15]),
    head: mk([0, 1.75, 0], [0, 2.0, 0], [0.35, 0.35, 0.35]),
    'arm-left': mk([0.3, 1.6, 0], [0.7, 1.6, 0], [0.4, 0.1, 0.1]),
    'arm-right': mk([-0.3, 1.6, 0], [-0.7, 1.6, 0], [0.4, 0.1, 0.1]),
    'leg-left': mk([0.2, 0.9, 0], [0.2, 0.45, 0], [0.1, 0.45, 0.1]),
    'leg-right': mk([-0.2, 0.9, 0], [-0.2, 0.45, 0], [0.1, 0.45, 0.1]),
  };
  if (hanging) segs['arm-left'] = mk([0.3, 1.6, 0], [0.2, 1.1, 0], [0.1, 0.5, 0.1]); // arm hangs inside the leg and torso
  segs.torso.torsoLocalQ = [0, 0, 0, 1];
  return segs;
}

function build(pose1 = 'BRACE', pose2 = 'WRAP') {
  const world = makeWorld(CANNON, TUNE_DEFAULT, T_CONTACT);
  const r1 = addRagdoll(world, tpose(-0.7, Math.PI / 2, 5), 2, pose1);
  const r2 = addRagdoll(world, tpose(0.7, -Math.PI / 2, -7), 4, pose2);
  return { world, r1, r2 };
}
function runFrames(seconds = 1.5) {
  const { world, r1, r2 } = build(), frames = [];
  for (let i = 1; i <= Math.round(seconds / DT); i++) { stepWorld(world, DT, i * DT); frames.push([readRagdoll(r1), readRagdoll(r2)]); }
  return frames;
}
const run = () => runFrames().at(-1);

function runSpeeds() {
  const frames = runFrames(), out = [];
  for (let i = 1; i < frames.length; i++) {
    let m = 0;
    for (let k = 0; k < 2; k++) for (const n of PARTS) {
      const a = frames[i - 1][k][n].pivot, b = frames[i][k][n].pivot;
      m = Math.max(m, Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / DT);
    }
    out.push(m);
  }
  return out;
}

test('fromEuler matches three.js XYZ', () => {
  for (const e of [[0, 0.7, 1.2], [-1.1, 0, 0], [0.3, -1.45, -0.25], [0.4, 0.5, -0.6]]) {
    const t = new THREE.Quaternion().setFromEuler(new THREE.Euler(e[0], e[1], e[2], 'XYZ')), q = fromEuler(e);
    for (let i = 0; i < 4; i++) assert.ok(Math.abs(q[i] - [t.x, t.y, t.z, t.w][i]) < 1e-12);
  }
});

test('POSES carry the spike tables', () => {
  assert.deepEqual(POSES.BRACE['arm-left'], [0, 0.7, 1.2]);
  assert.deepEqual(POSES.WRAP['leg-right'], [0.9, 0, 0]);
  assert.deepEqual(POSES.WRAP.head, [-0.8, 0, 0]);
});

test('same input, same fall', () => { assert.deepEqual(run(), run()); });

test('nobody goes through the turf', () => {
  for (const f of runFrames()) for (const r of f) for (const p of Object.values(r)) assert.ok(p.pivot[1] > -0.12);
});

test('no piece explodes', () => { for (const sp of runSpeeds().slice(3)) assert.ok(sp < 25, sp); });

test('the pile ends near where it met', () => { const f = run(); assert.ok(Math.abs(f[0].torso.pivot[0]) < 3.5); });

test('muscle holds the wrap: arms stay forward of the chest at 0.3 s', () => {
  const { world, r2 } = build();
  for (let i = 1; i <= Math.round(0.3 / DT); i++) stepWorld(world, DT, i * DT);
  const read = readRagdoll(r2), fwd = rotQ(read.torso.q, [0, 0, 1]);
  for (const [n, side] of [['arm-left', 1], ['arm-right', -1]]) {
    // arm direction: local offset pivot -> centre, turned by the arm's world rotation (T-pose offset is along its side)
    const dir = rotQ(read[n].q, [side, 0, 0]);
    const dot = dir[0] * fwd[0] + dir[1] * fwd[1] + dir[2] * fwd[2];
    assert.ok(dot > 0.5, `${n} ${dot}`);
  }
});

test('settled bodies stop rolling', () => {
  const { world, r1, r2 } = build();
  for (let i = 1; i <= Math.round(1.5 / DT); i++) stepWorld(world, DT, i * DT);
  for (const r of [r1, r2]) assert.ok(r.bodies.torso.angularVelocity.length() < 1, r.bodies.torso.angularVelocity.length());
});

test('a player never collides with himself', () => {
  const world = makeWorld(CANNON, TUNE_DEFAULT, T_CONTACT);
  const segs = tpose(0, 0, 0, { hanging: true });
  const r = addRagdoll(world, segs, 2, 'NONE');
  const start = readRagdoll(r);
  for (let i = 0; i < 24; i++) stepWorld(world, 1 / 480, (i + 1) / 480); // 0.05 s
  const now = readRagdoll(r);
  for (const n of PARTS) {
    const sp = Math.hypot(...now[n].pivot.map((v, k) => v - start[n].pivot[k])) / 0.05;
    assert.ok(sp < 0.2, `${n} ${sp}`);
  }
});

test('readRagdoll recovers the pivots at the start', () => {
  const { r1 } = build(), segs = tpose(-0.7, Math.PI / 2, 5), read = readRagdoll(r1);
  for (const n of PARTS) for (let k = 0; k < 3; k++) assert.ok(Math.abs(read[n].pivot[k] - segs[n].pivot[k]) < 1e-9);
});

test('settled bodies get heavy angular damping', () => {
  const { world, r1 } = build();
  for (let i = 1; i <= 90; i++) stepWorld(world, DT, i * DT);
  const slow = Object.values(r1.bodies).filter((b) => b.angularDamping === 0.95);
  assert.ok(slow.length > 0);
});
