// Ragdoll physics core on plain arrays. No three.js: CANNON is passed in, poses and results are arrays.
// Seven-ish rigid pieces per player (torso, head, two arms, two legs) joined by cone-twist limits,
// pulled toward a pose by a PD "muscle" that fades after the hit.

export const PART_NAMES = ['torso', 'head', 'arm-left', 'arm-right', 'leg-left', 'leg-right'];

// Bone-local Euler triples (XYZ), copied from tools/spike-ragdoll.html.
export const POSES = {
  BRACE: { 'arm-left': [0, 0.7, 1.2], 'arm-right': [0, -0.2, -1.3], 'leg-left': [-1.1, 0, 0], 'leg-right': [-0.4, 0, 0], head: [0.4, 0, 0] },
  WRAP: { 'arm-left': [0, -1.45, -0.25], 'arm-right': [0, 1.45, 0.25], 'leg-left': [0.3, 0, 0], 'leg-right': [0.9, 0, 0], head: [-0.8, 0, 0] },
};

// ---- quaternion helpers on [x,y,z,w] arrays ----
const qmul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
const qinv = (q) => [-q[0], -q[1], -q[2], q[3]];
const qrot = (q, v) => {
  const [x, y, z, w] = q;
  const tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + (y * tz - z * ty), v[1] + w * ty + (z * tx - x * tz), v[2] + w * tz + (x * ty - y * tx)];
};
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

// Same convention as three.js Euler order 'XYZ'.
export function fromEuler(e) {
  const c1 = Math.cos(e[0] / 2), c2 = Math.cos(e[1] / 2), c3 = Math.cos(e[2] / 2);
  const s1 = Math.sin(e[0] / 2), s2 = Math.sin(e[1] / 2), s3 = Math.sin(e[2] / 2);
  return [
    s1 * c2 * c3 + c1 * s2 * s3,
    c1 * s2 * c3 - s1 * c2 * s3,
    c1 * c2 * s3 + s1 * s2 * c3,
    c1 * c2 * c3 - s1 * s2 * s3,
  ];
}

const TURF_BIT = 1;
const SETTLE_SPEED = 0.6, SETTLE_AFTER = 0.15, SETTLE_DAMP = 0.95, HEAD_TURF_FRICTION = 1.6;

export function makeWorld(CANNON, tune, tContact) {
  const world = new CANNON.World({ gravity: new CANNON.Vec3(0, tune.gravity, 0) });
  const turfM = new CANNON.Material('turf'), bodyM = new CANNON.Material('body'), headM = new CANNON.Material('head');
  const cm = (a, b, o) => world.addContactMaterial(new CANNON.ContactMaterial(a, b, o));
  const bodyBody = { friction: tune.bodyFriction, restitution: tune.bodyRestitution, contactEquationStiffness: tune.bodyStiffness, contactEquationRelaxation: tune.bodyRelaxation };
  cm(turfM, bodyM, { friction: tune.turfFriction, restitution: tune.turfRestitution });
  cm(turfM, headM, { friction: HEAD_TURF_FRICTION, restitution: tune.turfRestitution });
  cm(bodyM, bodyM, bodyBody); cm(headM, bodyM, bodyBody); cm(headM, headM, bodyBody);
  const ground = new CANNON.Body({ mass: 0, material: turfM, collisionFilterGroup: TURF_BIT, collisionFilterMask: 0 });
  ground.addShape(new CANNON.Plane());
  ground.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
  world.addBody(ground);
  world.ragdollState = { CANNON, tune, tContact, ground, bodyM, headM, ragdolls: [], acc: 0, steps: 0 };
  return world;
}

export function addRagdoll(world, segs, group, pose) {
  const S = world.ragdollState, { CANNON, tune } = S;
  const mass = { torso: tune.massTorso, head: tune.massHead, 'arm-left': tune.massArm, 'arm-right': tune.massArm, 'leg-left': tune.massLeg, 'leg-right': tune.massLeg };
  const v3 = (v) => new CANNON.Vec3(v[0], v[1], v[2]);
  // collision bits: own bit, hits the turf and every other player's bit, never his own
  let mask = TURF_BIT;
  for (const o of S.ragdolls) { mask |= o.group; for (const b of Object.values(o.bodies)) b.collisionFilterMask |= group; }
  S.ground.collisionFilterMask |= group;

  const bodies = {}, off = {};
  for (const n of PART_NAMES) {
    const s = segs[n], torso = n === 'torso';
    const body = new CANNON.Body({
      mass: mass[n], material: n === 'head' ? S.headM : S.bodyM, linearDamping: 0.05,
      angularDamping: torso ? tune.angDampTorso : tune.angDampLimb, collisionFilterGroup: group, collisionFilterMask: mask,
    });
    body.addShape(n === 'head' ? new CANNON.Sphere(s.half[0]) : new CANNON.Box(v3(s.half)));
    body.position.set(s.center[0], s.center[1], s.center[2]);
    body.quaternion.set(s.q[0], s.q[1], s.q[2], s.q[3]);
    const spin = torso ? tune.spinTorso : tune.spinLimb;
    body.velocity.set(s.v[0], Math.min(s.v[1], tune.vyCap), s.v[2]);
    body.angularVelocity.set(s.w[0] * spin, s.w[1] * spin, s.w[2] * spin);
    world.addBody(body);
    bodies[n] = body;
    off[n] = qrot(qinv(s.q), sub(s.center, s.pivot)); // pivot -> centre, in the piece's frame
  }
  const joint = (a, b, angle, twist) => {
    const A = bodies[a], B = bodies[b], at = segs[b].pivot, d = sub(segs[b].center, segs[b].pivot), l = Math.hypot(...d) || 1;
    const ax = new CANNON.Vec3(d[0] / l, d[1] / l, d[2] / l), p = v3(at);
    world.addConstraint(new CANNON.ConeTwistConstraint(A, B, {
      pivotA: A.pointToLocalFrame(p), pivotB: B.pointToLocalFrame(p),
      axisA: A.vectorToLocalFrame(ax), axisB: B.vectorToLocalFrame(ax), angle, twistAngle: twist, collideConnected: false,
    }));
  };
  joint('torso', 'head', tune.coneNeckAngle, tune.coneNeckTwist);
  for (const side of ['left', 'right']) {
    joint('torso', 'arm-' + side, tune.coneShoulderAngle, tune.coneShoulderTwist);
    joint('torso', 'leg-' + side, tune.coneHipAngle, tune.coneHipTwist);
  }
  const r = {
    group, pose: pose === 'NONE' ? null : POSES[pose], bodies, off,
    torsoLocalQ: segs.torso.torsoLocalQ || [0, 0, 0, 1],
    touched: Object.fromEntries(PART_NAMES.map((n) => [n, null])), // sim time of the first turf contact
  };
  S.ragdolls.push(r);
  return r;
}

const qOf = (B) => [B.quaternion.x, B.quaternion.y, B.quaternion.z, B.quaternion.w];

function muscle(S, r, clock) {
  if (!r.pose) return;
  const { CANNON, tune, tContact } = S, T = r.bodies.torso, Qt = qOf(T);
  const Qr = qmul(Qt, qinv(r.torsoLocalQ));
  const over = clock - (tContact + tune.muscleFullUntil);
  const strength = over <= 0 ? 1 : Math.max(tune.fadeTo, 1 - (over / tune.fadeTime) * (1 - tune.fadeTo));
  const rel = new CANNON.Vec3();
  for (const [n, eul] of Object.entries(r.pose)) {
    const B = r.bodies[n], hz = n === 'head' ? tune.hzHead : n.startsWith('arm') ? tune.hzArm : tune.hzLeg;
    const want = qmul(n.startsWith('leg') ? Qr : Qt, fromEuler(eul));
    let err = qmul(want, qinv(qOf(B)));
    if (err[3] < 0) err = [-err[0], -err[1], -err[2], -err[3]];
    const ang = 2 * Math.acos(Math.min(1, err[3])), s = Math.sqrt(1 - err[3] * err[3]) || 1;
    const w = 2 * Math.PI * hz * Math.sqrt(strength), I = (B.inertia.x + B.inertia.y + B.inertia.z) / 3;
    B.angularVelocity.vsub(T.angularVelocity, rel); // damp only the limb's motion relative to the chest
    const k = ang * w * w * I / s, c = 2 * tune.muscleDamping * w * I;
    const tau = new CANNON.Vec3(err[0] * k - c * rel.x, err[1] * k - c * rel.y, err[2] * k - c * rel.z);
    B.torque.vadd(tau, B.torque); T.torque.vsub(tau, T.torque); // internal: what the limb gains, the chest pays
  }
}

function settle(S, world) {
  for (const c of world.contacts) {
    const other = c.bi === S.ground ? c.bj : c.bj === S.ground ? c.bi : null;
    if (!other) continue;
    for (const r of S.ragdolls) for (const n of PART_NAMES) if (r.bodies[n] === other && r.touched[n] === null) r.touched[n] = world.time;
  }
  for (const r of S.ragdolls) for (const n of PART_NAMES) {
    const t = r.touched[n], B = r.bodies[n];
    if (t !== null && world.time - t >= SETTLE_AFTER && B.velocity.length() < SETTLE_SPEED) B.angularDamping = SETTLE_DAMP;
  }
}

export function stepWorld(world, dt, clock) {
  const S = world.ragdollState, step = S.tune.step;
  S.acc += dt;
  while (S.acc >= step - 1e-9) {
    const tNow = clock - S.acc; // sim clock at the start of this fixed step
    for (const r of S.ragdolls) muscle(S, r, tNow);
    world.step(step);
    settle(S, world);
    S.acc -= step;
  }
}

export function readRagdoll(r) {
  const out = {};
  for (const n of PART_NAMES) {
    const B = r.bodies[n], q = qOf(B), o = qrot(q, r.off[n]);
    out[n] = { pivot: [B.position.x - o[0], B.position.y - o[1], B.position.z - o[2]], q };
  }
  return out;
}
