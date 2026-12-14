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

const _hb = new THREE.Box3(), _a = new THREE.Quaternion(), _b = new THREE.Quaternion(), _c = new THREE.Quaternion(), _v = new THREE.Vector3(), _w = new THREE.Vector3();

// Shortest-arc angular velocity (rad/s) that takes quaternion q0 to q1 in dt.
function spin(q0, q1, dt) {
  _a.fromArray(q0).invert(); _b.fromArray(q1).multiply(_a); // dq = q1 * inv(q0)
  if (_b.w < 0) { _b.x = -_b.x; _b.y = -_b.y; _b.z = -_b.z; _b.w = -_b.w; }
  const s = Math.hypot(_b.x, _b.y, _b.z);
  if (s < 1e-9) return [0, 0, 0];
  const ang = 2 * Math.atan2(s, _b.w) / dt;
  return [_b.x / s * ang, _b.y / s * ang, _b.z / s * ang];
}

// Each piece's speed is capped at the actor's path speed + SLACK: the toy's pitch and lift swing limb centres much faster than the body travels.
const SLACK = 3;
function withVelocity(now, prev, dt, pathSpeed) {
  const cap = pathSpeed + SLACK;
  for (const n of PART_NAMES) {
    const s = now[n], o = prev[n];
    s.v = [(s.center[0] - o.center[0]) / dt, (s.center[1] - o.center[1]) / dt, (s.center[2] - o.center[2]) / dt];
    const m = Math.hypot(...s.v); if (m > cap) s.v = s.v.map((x) => x * cap / m);
    s.w = spin(o.q, s.q, dt);
  }
  return now;
}

// Lowest point of any part's box (the rig's per-bone vertex boxes, carried by the bone matrices). The group's matrices must be current.
// The box's vertical reach is the sum of |matrix row y| * local half size: exact for any affine bone transform.
export function lowestBottom(a) {
  const boxes = a.boneBoxes(); let lo = Infinity;
  for (const n of PART_NAMES) {
    if (n === 'head' && a.helmet) { // players' heads are their helmet: a sphere on the helmet's bounds, as segments() builds it
      _hb.setFromObject(a.helmet); _hb.getCenter(_v); _hb.getSize(_w);
      lo = Math.min(lo, _v.y - Math.min(_w.x, _w.y, _w.z) / 2 * 0.92); continue;
    }
    const bone = a.bones[n], e = bone.matrixWorld.elements, bx = boxes[n];
    bx.getCenter(_v).applyMatrix4(bone.matrixWorld);
    bx.getSize(_w);
    lo = Math.min(lo, _v.y - 0.5 * (Math.abs(e[1]) * _w.x + Math.abs(e[5]) * _w.y + Math.abs(e[9]) * _w.z));
  }
  return lo;
}
const KEYED_FLOOR = -0.02; // the keyed run-in never lets a part's box go lower than this (the check allows -0.05)
const HAND_FLOOR = 0.005; // at the handoff every box starts just above the turf

// The actor's current real pose as a Frame (the 'root' bone's world transform, local bone quaternions) and its torso's world position.
function keyedFrame(a) {
  a.group.updateMatrixWorld(true);
  a.rootBone.matrixWorld.decompose(_v, _a, _w);
  const root = { p: _v.toArray(), q: _a.toArray() };
  if (Math.abs(_w.x - SCALE) > 1e-6 || Math.abs(_w.y - SCALE) > 1e-6 || Math.abs(_w.z - SCALE) > 1e-6) root.s = _w.toArray();
  const bones = {};
  for (const n of PART_NAMES) bones[n] = a.bones[n].quaternion.toArray();
  const fr = { root, bones };
  const sl = a.bones['arm-left'].scale.x, sr = a.bones['arm-right'].scale.x;
  if (Math.abs(sl - 1) > 1e-6 || Math.abs(sr - 1) > 1e-6) fr.armS = [sl, sr]; // a reaching arm's cartoon stretch (react()): only the keyed run-in has it
  a.bones.torso.getWorldPosition(_v);
  return { frame: fr, torso: _v.toArray() };
}

// A ragdoll's pieces as a Frame. Qt = torso; Qr = rig root = Qt * inv(torsoLocalQ); the root sits where the torso bone's local
// position (lift included, at the root's world scale s) puts the torso pivot. Legs hang off the root, arms and head off the torso.
function ragdollFrame(r, torsoLocalPos, s) {
  const rd = readRagdoll(r), tq = _a.fromArray(rd.torso.q).normalize(); // the handoff step's quaternions come from a sheared matrix: not quite unit
  const Qr = new THREE.Quaternion().fromArray(r.torsoLocalQ).normalize().invert().premultiply(tq).normalize();
  const off = _v.set(torsoLocalPos[0] * s[0], torsoLocalPos[1] * s[1], torsoLocalPos[2] * s[2]).applyQuaternion(Qr);
  const root = { p: [rd.torso.pivot[0] - off.x, rd.torso.pivot[1] - off.y, rd.torso.pivot[2] - off.z], q: Qr.toArray() };
  if (Math.abs(s[0] - SCALE) > 1e-9 || Math.abs(s[1] - SCALE) > 1e-9 || Math.abs(s[2] - SCALE) > 1e-9) root.s = s.slice();
  const invR = Qr.clone().invert(), invT = tq.clone().invert();
  const bones = { torso: r.torsoLocalQ.slice() };
  for (const n of PART_NAMES) {
    if (n === 'torso') continue;
    bones[n] = _c.fromArray(rd[n].q).normalize().premultiply(n.startsWith('leg') ? invR : invT).toArray();
  }
  return { frame: { root, bones }, torso: rd.torso.pivot.slice() };
}

// ---- handoff clean-up: lift players off the turf and slide overlapping players apart (analytic box tests, no physics) ----
// Players the sim stacks closer than their bodies are wide (linemen around the carrier) would be flung apart by the solver the moment
// they become bodies, and a box under the turf is pushed out at 20+ yd/s. The shifts are returned so the bake can ease them into the
// last keyed frames instead of popping the body in one frame.
const axesOf = (q) => { _a.fromArray(q); return [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((u) => _v.set(u[0], u[1], u[2]).applyQuaternion(_a).toArray()); };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function obb(sg, n) {
  const h = sg[n].half, r = n === 'head' ? h[0] : null;
  return { c: sg[n].center, ax: axesOf(sg[n].q), h: r === null ? h.map((x) => x + 0.01) : [r + 0.01, r + 0.01, r + 0.01] };
}
// Smallest overlap depth over the 15 separating axes; 0 when the boxes are apart.
function depth(A, B) {
  const d = [B.c[0] - A.c[0], B.c[1] - A.c[1], B.c[2] - A.c[2]];
  let best = Infinity;
  const test = (L) => {
    const l = Math.hypot(L[0], L[1], L[2]); if (l < 1e-6) return true;
    const u = [L[0] / l, L[1] / l, L[2] / l];
    let ra = 0, rb = 0; for (let i = 0; i < 3; i++) { ra += A.h[i] * Math.abs(dot(A.ax[i], u)); rb += B.h[i] * Math.abs(dot(B.ax[i], u)); }
    const o = ra + rb - Math.abs(dot(d, u)); if (o <= 0) return false; if (o < best) best = o; return true;
  };
  for (let i = 0; i < 3; i++) if (!test(A.ax[i]) || !test(B.ax[i])) return 0;
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) if (!test(cross(A.ax[i], B.ax[j]))) return 0;
  return best;
}
// lows: each actor's lowest box bottom from the rig, so the segs and the rig agree on what "under the turf" means.
function cleanUp(segs, lows) {
  const off = segs.map(() => [0, 0, 0]), shift = (j, dx, dy, dz) => { off[j][0] += dx; off[j][1] += dy; off[j][2] += dz; for (const n of PART_NAMES) for (const f of ['pivot', 'center']) { segs[j][n][f][0] += dx; segs[j][n][f][1] += dy; segs[j][n][f][2] += dz; } };
  segs.forEach((sg, j) => {
    let lo = lows[j];
    for (const n of PART_NAMES) {
      const q = _a.fromArray(sg[n].q).invert(), u = _v.set(0, 1, 0).applyQuaternion(q), h = sg[n].half;
      lo = Math.min(lo, sg[n].center[1] - (n === 'head' ? h[0] : h[0] * Math.abs(u.x) + h[1] * Math.abs(u.y) + h[2] * Math.abs(u.z)));
    }
    if (lo < HAND_FLOOR) shift(j, 0, HAND_FLOOR - lo, 0);
  });
  let worst = 0;
  for (let it = 0; it < 40; it++) {
    const boxes = segs.map((sg) => PART_NAMES.map((n) => obb(sg, n)));
    worst = 0; let moved = false;
    for (let a = 0; a < segs.length; a++) for (let b = a + 1; b < segs.length; b++) {
      let pen = 0; for (const A of boxes[a]) for (const B of boxes[b]) pen = Math.max(pen, depth(A, B));
      worst = Math.max(worst, pen); if (pen <= 0) continue;
      const ca = segs[a].torso.center, cb = segs[b].torso.center;
      let dx = cb[0] - ca[0], dz = cb[2] - ca[2]; const l = Math.hypot(dx, dz); if (l < 1e-6) { dx = 1; dz = 0; } else { dx /= l; dz /= l; }
      const m = pen * 0.5 + 0.005; shift(a, -dx * m, 0, -dz * m); shift(b, dx * m, 0, dz * m); moved = true;
    }
    if (!moved) break;
  }
  return { off, overlap: worst };
}

const smooth = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
const EASE = 0.1; // seconds over which the handoff clean-up and the squash settle

// The carry knobs (carrierCarry, tacklerCarry) slow a player's run-in over the EASE before the handoff, so the speed he hands to
// physics is the speed his keyed motion just had: his path (and clip) clock runs at a rate easing from 1 down to carry.
// tau = path time at sim time t; the rate is 1 - (1 - carry) * smoothstep(u), whose integral over u is u^3 - u^4 / 2.
function pathClock(carry, tHandoff) {
  if (carry === 1) return (t) => t;
  const t0 = tHandoff - EASE;
  return (t) => { if (t <= t0) return t; const u = (t - t0) / EASE; return u <= 1 ? t0 + EASE * (u - (1 - carry) * (u * u * u - u * u * u * u / 2)) : t0 + EASE * (1 - (1 - carry) / 2) + (t - tHandoff) * carry; };
}

export function bakeContact(sim, spec, actorFor, CANNON, opts = {}) {
  const { tune, tContact, tStart, tHandoff, tEnd } = spec, hz = tune.recordHz, nE = Math.round(EASE * hz);
  const ids = [spec.carrier, ...spec.tacklers.map((t) => t.id)];
  const actors = ids.map((id) => actorFor(sim.by[id]));
  const launch = Object.fromEntries(spec.tacklers.map((t) => [t.id, t.tLaunch]));
  const springs = ids.map(() => ({}));
  const tau = ids.map((id, j) => pathClock(j === 0 ? tune.carrierCarry : tune.tacklerCarry, tHandoff));
  const nSamples = Math.floor((tEnd - tStart) * hz + 1e-6) + 1;
  const bake = { t0: tStart, t1: tStart + (nSamples - 1) / hz, hz, ids, frames: {}, torso: {}, ball: [], downAt: {}, iHandoff: -1 };
  for (const id of ids) { bake.frames[id] = []; bake.torso[id] = []; bake.downAt[id] = Infinity; }
  const run = ids.map(() => null); // start of the current stretch under DOWN_Y
  const carrierActor = actors[0];

  let clock = tStart, prevClock = tStart, poseClock = tStart, world = null, rds = null, torsoLocalPos = null, prevSegs = null, sHand = null, i = 0;
  for (let k = 0; i < nSamples; k++) {
    const g = tStart + k * SLICE, dt = k === 0 ? SLICE * rate(clock, tContact) : clock - prevClock;
    const recordNow = g >= tStart + i / hz - 1e-9;
    if (!world) {
      const next = clock + SLICE * rate(clock, tContact);
      // Posing is the costly part, so it runs only on slices that are recorded or feed the handoff; springs take the longer step.
      if (k === 0 || recordNow || next >= tHandoff || clock >= tHandoff) {
        const dtp = k === 0 ? dt : clock - poseClock; poseClock = clock;
        ids.forEach((id, j) => {
          const a = actors[j], st = evalActor(sim.by[id], tau[j](clock));
          const rx = opts.react ? opts.react(sim.by[id], st, clock) : null; // the live game's ball reaction (eyes, reaching arms): the keyed run-in shows what the live game would
          if (k === 0) a.apply(st, null, rx); // the mixer's first pose after a clip switch differs from its steady state: settle it so the bake never depends on what the actor did before
          a.apply(st, null, rx);
          if (launch[id] !== undefined) { const toy = toyTargets('tackler', spec.kind, clock - launch[id]); if (toy.pitch > tune.pitchCap) toy.pitch = tune.pitchCap; a.applyToy(toy, springs[j], dtp); }
          a.group.updateMatrixWorld(true);
          const lo = lowestBottom(a); if (lo < KEYED_FLOOR) a.pivot.position.y += KEYED_FLOOR - lo; // the toy's lift never sinks a part into the turf
        });
        if (clock >= tHandoff) { // the handoff step: velocities from the step before, then physics takes over
          const now = actors.map((a) => a.segments());
          const lows = actors.map((a) => lowestBottom(a));
          sHand = actors.map((a) => { a.rootBone.matrixWorld.decompose(_v, _a, _w); return _w.toArray(); });
          const path = ids.map((id, j) => { const a = evalActor(sim.by[id], tau[j](clock)), b = evalActor(sim.by[id], tau[j](prevClock)); return { a, b, speed: Math.hypot(a.x - b.x, a.z - b.z) / (clock - prevClock) }; });
          const segs = now.map((n, j) => withVelocity(n, prevSegs[j], dt, path[j].speed));
          const fix = cleanUp(segs, lows);
          if (opts.onHandoff) opts.onHandoff({ clock, prevClock, dt, ids, segs, prev: prevSegs, path, moved: fix.off.some((o) => o.some((x) => Math.abs(x) > 1e-9)), overlap: fix.overlap, off: fix.off });
          world = makeWorld(CANNON, tune, tContact);
          rds = ids.map((id, j) => addRagdoll(world, segs[j], BITS[j], j === 0 ? 'BRACE' : 'WRAP'));
          if (opts.onWorld) opts.onWorld(world, rds);
          torsoLocalPos = actors.map((a) => a.bones.torso.position.toArray());
          prevSegs = null; bake.iHandoff = i;
          // ease the clean-up shift into the keyed samples just before the handoff (first ragdoll sample = i)
          for (let m = Math.max(0, i - nE); m < i; m++) {
            const w = smooth((m - (i - nE)) / nE);
            ids.forEach((id, j) => { const o = fix.off[j], f = bake.frames[id][m], tt = bake.torso[id][m]; for (let c = 0; c < 3; c++) { f.root.p[c] += w * o[c]; tt[c] += w * o[c]; } });
            for (let c = 0; c < 3; c++) bake.ball[m][c] += w * fix.off[0][c];
          }
        } else if (next >= tHandoff) prevSegs = actors.map((a) => a.segments());
      }
    } else stepWorld(world, dt, clock);

    if (recordNow) {
      const t = tStart + i / hz;
      ids.forEach((id, j) => {
        let f;
        if (world) { // the squash eases from its handoff value back to SCALE
          const e = 1 - smooth((i - bake.iHandoff) / nE), sh = sHand[j];
          f = ragdollFrame(rds[j], torsoLocalPos[j], [SCALE + (sh[0] - SCALE) * e, SCALE + (sh[1] - SCALE) * e, SCALE + (sh[2] - SCALE) * e]);
          // the rig hangs off the torso, so it can reach below what the bodies did: lift the frame by exactly the shortfall
          if (f.torso[1] < 1.5) { const a = actors[j]; a.applyBaked(f.frame); a.group.updateMatrixWorld(true); const lo = lowestBottom(a); if (lo < KEYED_FLOOR) { f.frame.root.p[1] += KEYED_FLOOR - lo; f.torso[1] += KEYED_FLOOR - lo; } }
        } else f = keyedFrame(actors[j]);
        bake.frames[id].push(f.frame); bake.torso[id].push(f.torso);
        if (!world) return; // down only counts once physics has the body: linemen start crouched below DOWN_Y
        if (f.torso[1] < DOWN_Y) { if (run[j] === null) run[j] = t; if (bake.downAt[id] === Infinity && t - run[j] >= DOWN_FOR - 1e-9) bake.downAt[id] = run[j]; } else run[j] = null;
      });
      if (!world) { const b = sim.ballAt(tau[0](clock)); bake.ball.push([b.x, b.y, b.z]); }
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
  const out = { root, bones };
  if (A.armS || B.armS) { const x = A.armS || [1, 1], y = B.armS || [1, 1]; out.armS = [x[0] + (y[0] - x[0]) * l.a, x[1] + (y[1] - x[1]) * l.a]; }
  return out;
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
