// The bake: records one contact snap once. Before the handoff the involved players run their keyed clips and toy targets;
// at the handoff their pieces become ragdolls; from then on physics alone moves them. Poses are recorded at 120 Hz of game
// time, so playback (sampleBake / bakeState / bakeBall) is a plain lookup at any speed.
import * as THREE from 'three';
import { evalActor } from './sim.js';
import { makeWorld, addRagdoll, stepWorld, readRagdoll, PART_NAMES } from './ragdoll.js';
import { toyTargets } from './toyanim.js';
import { SCALE } from './actors.js';

const SLICE = 1 / 240;
const BITS = [2, 4, 8]; // carrier, first tackler, second tackler (turf is 1)
const BALL_LOCAL = [0, 0.12, 0.16]; // the ball rides at the carrier's chest, in torso bone space
const DOWN_Y = 0.9, DOWN_FOR = 0.1;
// Smooth hit-stop: the sim clock slows to 15% around tContact + 0.03.
const rate = (t, tContact) => 1 - 0.85 * Math.exp(-(((t - tContact - 0.03) / 0.045) ** 2));

const _a = new THREE.Quaternion(), _b = new THREE.Quaternion(), _c = new THREE.Quaternion(), _v = new THREE.Vector3(), _w = new THREE.Vector3();

// Shortest-arc angular velocity (rad/s) that takes quaternion q0 to q1 in dt.
function spin(q0, q1, dt) {
  _a.fromArray(q0).invert(); _b.fromArray(q1).multiply(_a); // dq = q1 * inv(q0)
  if (_b.w < 0) { _b.x = -_b.x; _b.y = -_b.y; _b.z = -_b.z; _b.w = -_b.w; }
  const s = Math.hypot(_b.x, _b.y, _b.z);
  if (s < 1e-9) return [0, 0, 0];
  const ang = 2 * Math.atan2(s, _b.w) / dt;
  return [_b.x / s * ang, _b.y / s * ang, _b.z / s * ang];
}

// Segs with v and w filled from two consecutive poses.
function withVelocity(now, prev, dt) {
  for (const n of PART_NAMES) {
    const s = now[n], o = prev[n];
    s.v = [(s.center[0] - o.center[0]) / dt, (s.center[1] - o.center[1]) / dt, (s.center[2] - o.center[2]) / dt];
    s.w = spin(o.q, s.q, dt);
  }
  return now;
}

// The actor's current real pose as a Frame (the 'root' bone's world transform, local bone quaternions) and its torso's world position.
function keyedFrame(a) {
  a.group.updateMatrixWorld(true);
  a.rootBone.matrixWorld.decompose(_v, _a, _w);
  const root = { p: _v.toArray(), q: _a.toArray() };
  if (Math.abs(_w.x - SCALE) > 1e-6 || Math.abs(_w.y - SCALE) > 1e-6 || Math.abs(_w.z - SCALE) > 1e-6) root.s = _w.toArray();
  const bones = {};
  for (const n of PART_NAMES) bones[n] = a.bones[n].quaternion.toArray();
  a.bones.torso.getWorldPosition(_v);
  return { frame: { root, bones }, torso: _v.toArray() };
}

// A ragdoll's pieces as a Frame. Qt = torso; Qr = rig root = Qt * inv(torsoLocalQ); the root sits where the torso bone's local
// position (lift included, at world scale SCALE) puts the torso pivot. Legs hang off the root, arms and head off the torso.
function ragdollFrame(r, torsoLocalPos) {
  const rd = readRagdoll(r), tq = _a.fromArray(rd.torso.q).normalize(); // the handoff step's quaternions come from a sheared matrix: not quite unit
  const Qr = new THREE.Quaternion().fromArray(r.torsoLocalQ).normalize().invert().premultiply(tq).normalize();
  const off = _v.fromArray(torsoLocalPos).multiplyScalar(SCALE).applyQuaternion(Qr);
  const root = { p: [rd.torso.pivot[0] - off.x, rd.torso.pivot[1] - off.y, rd.torso.pivot[2] - off.z], q: Qr.toArray() };
  const invR = Qr.clone().invert(), invT = tq.clone().invert();
  const bones = { torso: r.torsoLocalQ.slice() };
  for (const n of PART_NAMES) {
    if (n === 'torso') continue;
    bones[n] = _c.fromArray(rd[n].q).normalize().premultiply(n.startsWith('leg') ? invR : invT).toArray();
  }
  return { frame: { root, bones }, torso: rd.torso.pivot.slice() };
}

export function bakeContact(sim, spec, actorFor, CANNON) {
  const { tune, tContact, tStart, tHandoff, tEnd } = spec, hz = tune.recordHz;
  const ids = [spec.carrier, ...spec.tacklers.map((t) => t.id)];
  const actors = ids.map((id) => actorFor(sim.by[id]));
  const launch = Object.fromEntries(spec.tacklers.map((t) => [t.id, t.tLaunch]));
  const springs = ids.map(() => ({}));
  const nSamples = Math.floor((tEnd - tStart) * hz + 1e-6) + 1;
  const bake = { t0: tStart, t1: tStart + (nSamples - 1) / hz, hz, ids, frames: {}, torso: {}, ball: [], downAt: {} };
  for (const id of ids) { bake.frames[id] = []; bake.torso[id] = []; bake.downAt[id] = Infinity; }
  const run = ids.map(() => null); // start of the current stretch under DOWN_Y
  const carrierActor = actors[0];

  let clock = tStart, prevClock = tStart, world = null, rds = null, torsoLocalPos = null, prevSegs = null, i = 0;
  for (let k = 0; i < nSamples; k++) {
    const g = tStart + k * SLICE, dt = k === 0 ? SLICE * rate(clock, tContact) : clock - prevClock;
    let rec = null;
    if (!world) {
      ids.forEach((id, j) => {
        const a = actors[j];
        if (k === 0) a.apply(evalActor(sim.by[id], clock), null, null); // the mixer's first pose after a clip switch differs from its steady state: settle it so the bake never depends on what the actor did before
        a.apply(evalActor(sim.by[id], clock), null, null);
        if (launch[id] !== undefined) a.applyToy(toyTargets('tackler', spec.kind, clock - launch[id]), springs[j], dt);
      });
      const next = clock + SLICE * rate(clock, tContact);
      if (clock >= tHandoff) { // the handoff step: velocities from the step before, then physics takes over
        const now = actors.map((a) => a.segments());
        world = makeWorld(CANNON, tune, tContact);
        rds = ids.map((id, j) => addRagdoll(world, withVelocity(now[j], prevSegs[j], dt), BITS[j], j === 0 ? 'BRACE' : 'WRAP'));
        torsoLocalPos = actors.map((a) => a.bones.torso.position.toArray());
        prevSegs = null;
      } else if (next >= tHandoff) prevSegs = actors.map((a) => a.segments());
    } else stepWorld(world, dt, clock);

    if (g >= tStart + i / hz - 1e-9) {
      const t = tStart + i / hz;
      ids.forEach((id, j) => {
        const f = world ? ragdollFrame(rds[j], torsoLocalPos[j]) : keyedFrame(actors[j]);
        bake.frames[id].push(f.frame); bake.torso[id].push(f.torso);
        if (!world) return; // down only counts once physics has the body: linemen start crouched below DOWN_Y
        if (f.torso[1] < DOWN_Y) { if (run[j] === null) run[j] = t; if (bake.downAt[id] === Infinity && t - run[j] >= DOWN_FOR - 1e-9) bake.downAt[id] = run[j]; } else run[j] = null;
      });
      if (!world) { const b = sim.ballAt(clock); bake.ball.push([b.x, b.y, b.z]); }
      else {
        carrierActor.applyBaked(bake.frames[spec.carrier][i]); carrierActor.group.updateMatrixWorld(true);
        bake.ball.push(carrierActor.bones.torso.localToWorld(_v.fromArray(BALL_LOCAL)).toArray());
      }
      i++;
    }
    prevClock = clock; clock += SLICE * rate(clock, tContact);
  }
  return bake;
}

// ---- playback: plain lookups by game time ----
function locate(bake, t) {
  if (!(t >= bake.t0 - 1e-9 && t <= bake.t1 + 1e-9)) return null;
  const n = bake.ball.length, f = Math.min(n - 1, Math.max(0, (t - bake.t0) * bake.hz));
  const i = Math.min(Math.floor(f), Math.max(0, n - 2));
  return { i, j: Math.min(i + 1, n - 1), a: f - i };
}
const lerp3 = (p, q, a) => [p[0] + (q[0] - p[0]) * a, p[1] + (q[1] - p[1]) * a, p[2] + (q[2] - p[2]) * a];
function slerp(p, q, a) {
  _a.fromArray(p); _b.fromArray(q); _a.slerp(_b, a); return _a.toArray();
}

export function sampleBake(bake, id, t) {
  const F = bake.frames[id]; if (!F) return null;
  const l = locate(bake, t); if (!l) return null;
  const A = F[l.i], B = F[l.j], root = { p: lerp3(A.root.p, B.root.p, l.a), q: slerp(A.root.q, B.root.q, l.a) };
  if (A.root.s || B.root.s) root.s = lerp3(A.root.s || [SCALE, SCALE, SCALE], B.root.s || [SCALE, SCALE, SCALE], l.a);
  const bones = {}; for (const n in A.bones) bones[n] = slerp(A.bones[n], B.bones[n], l.a);
  return { root, bones };
}

export function bakeState(bake, id, t) {
  const T = bake.torso[id]; if (!T) return null;
  const l = locate(bake, t); if (!l) return null;
  const p = lerp3(T[l.i], T[l.j], l.a);
  return { x: p[0], z: p[2], down: t >= bake.downAt[id] };
}

export function bakeBall(bake, t) {
  const l = locate(bake, t); if (!l) return null;
  const p = lerp3(bake.ball[l.i], bake.ball[l.j], l.a);
  return { x: p[0], y: p[1], z: p[2] };
}
