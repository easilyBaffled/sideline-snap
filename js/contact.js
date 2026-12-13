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
// Each piece's speed is capped at the actor's path speed + SLACK: the toy's pitch and lift swing limb centres much faster than the body travels.
const SLACK = 3, MAX_V = 11; // MAX_V: nobody arrives at a tackle faster than a sprinter, even when the sim's path says so
function withVelocity(now, prev, dt, pathSpeed) {
  const cap = Math.min(MAX_V, pathSpeed + SLACK);
  for (const n of PART_NAMES) {
    const s = now[n], o = prev[n];
    s.v = [(s.center[0] - o.center[0]) / dt, (s.center[1] - o.center[1]) / dt, (s.center[2] - o.center[2]) / dt];
    const m = Math.hypot(...s.v); if (m > cap) s.v = s.v.map((x) => x * cap / m);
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

// Players the sim stacks closer than their bodies are wide (linemen around the carrier) would be flung apart by the solver the
// moment they become bodies. Measure the overlap in a scratch world and slide whole players apart (horizontally, along the line
// between their torsos) until no pair overlaps by more than TOL.
const TOL = 0.005;
// A piece whose box dips under the turf is pushed out at 20+ yd/s by the contact solver (a crouched lineman's legs did this and the
// whole body took off). Raise each player just enough that no piece starts under the turf.
function liftOffTurf(segs) {
  for (const sg of segs) {
    let lo = Infinity;
    for (const n of PART_NAMES) {
      const q = _a.fromArray(sg[n].q).invert(), u = _v.set(0, 1, 0).applyQuaternion(q), h = sg[n].half;
      const ext = n === 'head' ? h[0] : h[0] * Math.abs(u.x) + h[1] * Math.abs(u.y) + h[2] * Math.abs(u.z);
      lo = Math.min(lo, sg[n].center[1] - ext);
    }
    if (lo < 0.005) for (const n of PART_NAMES) { sg[n].center[1] -= lo - 0.005; sg[n].pivot[1] -= lo - 0.005; }
  }
}
function separate(CANNON, tune, tContact, segs) {
  liftOffTurf(segs);
  let worst = 0;
  for (let it = 0; it < 30; it++) {
    const w = makeWorld(CANNON, tune, tContact);
    const rds = segs.map((sg, j) => addRagdoll(w, sg, BITS[j], 'NONE'));
    w.step(tune.step);
    const owner = new Map(); rds.forEach((r, j) => { for (const n of PART_NAMES) owner.set(r.bodies[n], j); });
    const pen = {}; worst = 0;
    for (const c of w.contacts) {
      const a = owner.get(c.bi), b = owner.get(c.bj); if (a === undefined || b === undefined || a === b) continue;
      const d = -(c.bj.position.x + c.rj.x - c.bi.position.x - c.ri.x) * c.ni.x - (c.bj.position.y + c.rj.y - c.bi.position.y - c.ri.y) * c.ni.y - (c.bj.position.z + c.rj.z - c.bi.position.z - c.ri.z) * c.ni.z;
      const k = Math.min(a, b) + ',' + Math.max(a, b); pen[k] = Math.max(pen[k] || 0, d); worst = Math.max(worst, d);
    }
    if (worst <= TOL) break;
    for (const k in pen) {
      if (pen[k] <= TOL) continue;
      const [a, b] = k.split(',').map(Number), ca = segs[a].torso.center, cb = segs[b].torso.center;
      let dx = cb[0] - ca[0], dz = cb[2] - ca[2]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      if (l === 1 && dx === 0 && dz === 0) dx = 1;
      const m = (pen[k] - TOL) * 0.5 + 0.02;
      for (const [j, sgn] of [[a, -1], [b, 1]]) for (const n of PART_NAMES) for (const f of ['pivot', 'center']) { segs[j][n][f][0] += sgn * dx * m; segs[j][n][f][2] += sgn * dz * m; }
    }
  }
  return worst;
}

export function bakeContact(sim, spec, actorFor, CANNON, opts = {}) {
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
        const path = ids.map((id) => { const a = evalActor(sim.by[id], clock), b = evalActor(sim.by[id], prevClock); return { a, b, speed: Math.hypot(a.x - b.x, a.z - b.z) / (clock - prevClock) }; });
        const segs = now.map((n, j) => withVelocity(n, prevSegs[j], dt, path[j].speed));
        const before = JSON.stringify(segs.map((x) => x.torso.center)), worst = separate(CANNON, tune, tContact, segs);
        if (opts.onHandoff) opts.onHandoff({ clock, prevClock, dt, ids, segs, prev: prevSegs, path, moved: JSON.stringify(segs.map((x) => x.torso.center)) !== before, overlap: worst });
        rds = ids.map((id, j) => addRagdoll(world, segs[j], BITS[j], j === 0 ? 'BRACE' : 'WRAP'));
        if (opts.onWorld) opts.onWorld(world, rds);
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
