// Visual actors: a rigged character posed from a sim state (position, facing, clip, clip time, tells).
import * as THREE from 'three';
import { LIB, cloneRig, helmetGeos, padsGeo, numberTex, ballGeo, cameraGeo } from './models.js';
import { regionToon, plainToon, outlineMat, INK, addOutlineNormals, setRegion } from './toon.js';
import { mergeGeometries } from '../vendor/addons/utils/BufferGeometryUtils.js';
const helmetCache = new Map();
import { TEAMS } from '../data/teams.js';
import { isLoop } from './sim.js';
import { Spring } from './curves.js';

const SKINS = ['#f1c7a1', '#c98e62', '#7a4b2c'];
const PAL = { turfShadow: '#2c6e45', ink: '#1b1a2e', white: '#f4f1e6', red: '#e8453c', stands: '#3a3f6b' };
export const SCALE = 2.65;
const HIPS = 1.05; // the pivot group sits at hip height, so toy pitch/lift/squash turn the body about the hips
const FEET_PER_LEG = 0.176; // the Kenney rig's feet sit this far (before SCALE) under the turf per unit of leg stretch
const toonCache = new Map();
const AXIS_L = new THREE.Vector3(1, 0, 0), AXIS_R = new THREE.Vector3(-1, 0, 0); // arms point along +x / -x in the bind pose
const _p = new THREE.Vector3(), _d = new THREE.Vector3(), _a = new THREE.Vector3(), _q = new THREE.Quaternion(), _aim = new THREE.Quaternion();
const toonC = (c) => { if (!toonCache.has(c)) toonCache.set(c, plainToon(c)); return toonCache.get(c); };
const _e = new THREE.Euler(), _tq = new THREE.Quaternion(), _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _s = new THREE.Vector3();
const PART_NAMES = ['torso', 'head', 'arm-left', 'arm-right', 'leg-left', 'leg-right'];
let shadowGeo, shadowMat;

export class Actor {
  constructor(spec, kind = 'player') {
    this.spec = spec; this.kind = kind;
    const rig = cloneRig();
    this.rig = rig; this.bones = rig.bones;
    this.group = new THREE.Group();
    this.pivot = new THREE.Group(); this.pivot.position.y = HIPS; // group (feet) > pivot (hips) > rig.root
    this.group.add(this.pivot); this.pivot.add(rig.root);
    rig.root.scale.setScalar(SCALE);
    this.mixer = new THREE.AnimationMixer(rig.root);
    this.actions = {}; this.cur = null;
    this.outline = outlineMat(0.012);
    this.parts = [];
    const skin = SKINS[(spec.num * 7 + 3) % 3];
    let colors, big = spec.big;
    if (kind === 'player') {
      const T = TEAMS[spec.team];
      colors = [skin, T.jersey, T.pants, T.socks, PAL.ink, T.helmet, '#000', PAL.ink];
      this.team = T;
    } else if (kind === 'ref') {
      colors = [skin, '#f4f1e6', '#f4f1e6', PAL.ink, PAL.ink, '#f4f1e6', '#000', PAL.ink];
    } else {
      colors = [skin, PAL.red, PAL.stands, PAL.stands, PAL.ink, PAL.ink, '#000', PAL.ink];
    }
    this.mat = regionToon(colors, { stripe: kind === 'ref' ? 1 : 0 });
    rig.body.material = this.mat;
    rig.head.material = this.mat;
    // outlines for skinned meshes
    for (const m of [rig.body, rig.head]) {
      addOutlineNormals(m.geometry);
      const o = new THREE.SkinnedMesh(m.geometry, this.outline);
      o.bind(m.skeleton, m.bindMatrix); o.frustumCulled = false;
      m.parent.add(o); if (m === rig.head) this.headOutline = o;
    }
    if (kind === 'player') {
      rig.head.visible = false; this.headOutline.visible = false;
      this.buildHelmet(skin); this.buildPads(big);
    }
    if (kind === 'photog') this.buildCamera();
    this.rootBone = rig.root.getObjectByName('root'); // the clips bob this bone (sprint, die...); baked frames fold its offset into the root transform
    this.torsoBind = this.bones.torso.position.clone();
    this.torsoQ = this.bones.torso.quaternion.clone(); this.headQ = this.bones.head.quaternion.clone();
    this.armBind = { 'arm-left': this.bones['arm-left'].quaternion.clone(), 'arm-right': this.bones['arm-right'].quaternion.clone() };
    this.legS = big ? 1.35 : 1.5;
    this.torsoS = big ? new THREE.Vector3(1.42, 1.18, 1.38) : new THREE.Vector3(1.1, 1.25, 1.1);
    if (kind !== 'player') { this.legS = 1.45; this.torsoS = new THREE.Vector3(1.05, 1.2, 1.05); }
    this.restRootY = -HIPS + FEET_PER_LEG * (this.legS - 1) * SCALE; // feet fix: lift the rig so the stretched legs end on the turf
    rig.root.position.y = this.restRootY;
    if (!shadowGeo) { shadowGeo = new THREE.CircleGeometry(0.75, 20); shadowGeo.rotateX(-Math.PI / 2); shadowMat = new THREE.MeshBasicMaterial({ color: PAL.turfShadow, transparent: true, opacity: 0.85, depthWrite: false }); }
    this.shadow = new THREE.Mesh(shadowGeo, shadowMat); this.shadow.position.y = 0.025; this.shadow.scale.set(big ? 1.25 : 1, 1, big ? 1.1 : 0.85);
    this.shadowS = this.shadow.scale.clone();
    this.group.add(this.shadow);
  }

  addPart(geo, mat, parent, outline = true) {
    const m = new THREE.Mesh(geo, mat); parent.add(m); m.frustumCulled = false;
    if (outline) { addOutlineNormals(geo); const o = new THREE.Mesh(geo, this.outline); o.frustumCulled = false; m.add(o); }
    this.parts.push(m); return m;
  }

  buildHelmet(skin) {
    const T = this.team, key = T.abbr + skin;
    if (!helmetCache.has('geo')) {
      const H = helmetGeos();
      const parts = [[H.shell, 1], [H.stripe, 2], [H.mask, 3], [H.face, 0], [H.eyes, 4]].map(([g, r]) => { const c = g.clone(); if (c.index) { const n = c.toNonIndexed(); return setRegion(n, r); } return setRegion(c, r); });
      for (const pg of parts) { for (const k of Object.keys(pg.attributes)) if (!['position', 'normal', 'region'].includes(k)) pg.deleteAttribute(k); }
      helmetCache.set('geo', addOutlineNormals(mergeGeometries(parts)));
    }
    if (!helmetCache.has(key)) helmetCache.set(key, regionToon([skin, T.helmet, T.stripe, T.mask, PAL.ink, '#000', '#000', PAL.ink]));
    const g = new THREE.Group(); this.helmet = g;
    this.bones.head.add(g);
    g.position.set(0, -0.005, 0.01);
    this.addPart(helmetCache.get('geo'), helmetCache.get(key), g);
  }

  buildPads(big) {
    const T = this.team, t = this.bones.torso;
    const pads = this.addPart(padsGeo(big), toonC(T.jersey), t);
    pads.position.set(0, 0.16, -0.005);
    const tex = numberTex(this.spec.num, T.number, T.trim);
    const nm = new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.3 });
    const pg = new THREE.PlaneGeometry(0.17, 0.13);
    const front = new THREE.Mesh(pg, nm); front.position.set(0, 0.075, 0.139); t.add(front);
    const back = new THREE.Mesh(pg, nm); back.position.set(0, 0.08, -0.139); back.rotation.y = Math.PI; t.add(back);
    this.numbers = [front, back];
  }

  buildCamera() {
    const C = cameraGeo();
    const g = new THREE.Group(); this.bones.head.add(g); g.position.set(0, 0.2, 0.22);
    this.addPart(C.body, toonC(PAL.ink), g);
    const lens = this.addPart(C.lens, toonC('#f4f1e6'), g); lens.position.z = 0.0;
    this.cam = g;
  }

  play(name, t) {
    const clip = LIB.clips[name] || LIB.clips.idle;
    let a = this.actions[name];
    if (!a) { a = this.mixer.clipAction(clip); a.setLoop(isLoop(name) ? THREE.LoopRepeat : THREE.LoopOnce); a.clampWhenFinished = true; this.actions[name] = a; }
    if (this.cur !== a) { if (this.cur) this.cur.stop(); a.reset(); a.play(); this.cur = a; }
    const d = clip.duration;
    a.time = isLoop(name) ? t % d : Math.min(t, d - 0.001);
    this.bones.torso.position.copy(this.torsoBind);
    this.bones.torso.quaternion.copy(this.torsoQ); this.bones.head.quaternion.copy(this.headQ);
    for (const n of ['arm-left', 'arm-right']) { this.bones[n].quaternion.copy(this.armBind[n]); this.bones[n].scale.set(1, 1, 1); }
    this.bones['leg-left'].quaternion.set(0, 0, 0, 1); this.bones['leg-right'].quaternion.set(0, 0, 0, 1); // clips without leg tracks must not inherit a baked or toy leg pose
    this.mixer.update(0);
  }

  // st: { x, z, f, anim, animT, pre }; react: optional ball reaction (see react())
  apply(st, tell, react) {
    this.group.position.set(st.x, 0, st.z);
    this.group.rotation.y = st.f;
    this.resetPose();
    const speed = st.anim === 'sprint' ? 1.25 : 1;
    this.play(st.anim, st.animT * speed);
    const b = this.bones;
    this.applyScales();
    if (st.pre && tell) {
      b.torso.rotation.x += tell.lean || 0;
      b.head.rotation.y += tell.look || 0;
      if (tell.tall) b.torso.rotation.x -= 0.08;
    }
    this.shadow.visible = st.anim !== 'die' || st.animT < 0.6;
    if (react) this.react(react);
  }

  // Back to the ordinary upright pose: pivot at the hips, rig root under it (undoes applyToy and applyBaked), shadow under the feet.
  resetPose() {
    const p = this.pivot, r = this.rig.root;
    p.position.set(0, HIPS, 0); p.rotation.set(0, 0, 0); p.scale.set(1, 1, 1);
    r.position.set(0, this.restRootY, 0); r.quaternion.set(0, 0, 0, 1); r.scale.setScalar(SCALE);
    this.shadow.position.set(0, 0.025, 0); this.shadow.scale.copy(this.shadowS);
  }

  // Player proportions: stretched legs, wide torso, helmet scaled back so it stays its own size.
  applyScales() {
    const b = this.bones;
    b['leg-left'].scale.set(1, this.legS, 1); b['leg-right'].scale.set(1, this.legS, 1);
    b.torso.scale.copy(this.torsoS);
    b.torso.position.y += this.torsoBind.y * (this.legS - 1);
    if (this.helmet) this.helmet.scale.set(1 / this.torsoS.x * 1.05, 1 / this.torsoS.y * 1.08, 1 / this.torsoS.z * 1.05);
  }

  // Toy posing over the current clip (call after apply()). toy = toyTargets() output; springs = a per-actor object the
  // caller keeps between calls (one Spring per channel, made on first use). Springs chase the keyed angles and blend over the clip by w;
  // pitch/lift/squash go on the hips pivot, squash preserving volume.
  applyToy(toy, springs, dt) {
    const b = this.bones, w = toy.w;
    const S = (n, v, hz, d) => (springs[n] || (springs[n] = new Spring(hz, d, v))).step(v, dt);
    const lerpE = (bone, ex, ey, ez) => { _e.set(ex, ey, ez); _tq.setFromEuler(_e); bone.quaternion.slerp(_tq, w); };
    lerpE(b['arm-left'], 0, S('alY', toy.alY, 5, 0.45), S('alZ', toy.alZ, 5, 0.45));
    lerpE(b['arm-right'], 0, S('arY', toy.arY, 5, 0.45), S('arZ', toy.arZ, 5, 0.45));
    lerpE(b['leg-left'], S('ll', toy.ll, 8, 0.4), 0, 0); lerpE(b['leg-right'], S('lr', toy.lr, 8, 0.4), 0, 0);
    b.head.rotation.x += S('head', toy.head, 5, 0.25) * w;
    const sq = S('sq', toy.sq, 8, 0.55);
    this.pivot.rotation.set(toy.pitch * w, 0, 0);
    this.pivot.position.y = HIPS + toy.lift * w;
    this.pivot.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq));
    this.shadow.scale.x = this.shadowS.x * (1 + Math.abs(Math.sin(this.pivot.rotation.x)) * 0.6);
  }

  // Baked posing. frame = { root:{p,q,s?}, bones:{ [part]: [x,y,z,w] } }; root is the WORLD transform of the 'root' bone (the rig root plus the clip's bob) (s = world scale, default SCALE on all axes).
  // The rig root stays under the pivot (so the next apply() only has to resetPose()): the pivot is set to its rest pose, then the root's
  // local transform is inv(pivot.matrixWorld) * worldTransform. Needs the group's transform to be current, so it is updated here.
  applyBaked(frame) {
    this.resetPose();
    const b = this.bones;
    this.rootBone.position.set(0, 0, 0); this.rootBone.quaternion.set(0, 0, 0, 1); this.rootBone.scale.set(1, 1, 1);
    for (const n of ['arm-left', 'arm-right']) { b[n].quaternion.copy(this.armBind[n]); b[n].scale.set(1, 1, 1); }
    b.torso.position.copy(this.torsoBind); b.torso.quaternion.copy(this.torsoQ); b.head.quaternion.copy(this.headQ);
    this.applyScales();
    for (const n in frame.bones) b[n].quaternion.fromArray(frame.bones[n]); // all six parts in a baked frame, so legs get reset too
    if (frame.armS) { b['arm-left'].scale.x = frame.armS[0]; b['arm-right'].scale.x = frame.armS[1]; } // a reaching arm's stretch (the keyed run-in only)
    this.shadow.visible = true;
    this.group.updateMatrixWorld(true);
    const r = this.rig.root;
    _m.compose(_p.fromArray(frame.root.p), _tq.fromArray(frame.root.q), frame.root.s ? _s.fromArray(frame.root.s) : _s.setScalar(SCALE));
    _m.premultiply(_m2.copy(this.pivot.matrixWorld).invert());
    _m.decompose(r.position, r.quaternion, r.scale);
    r.updateMatrixWorld(true);
    // shadow under the torso, on the turf
    b.torso.getWorldPosition(_p); this.group.worldToLocal(_p);
    this.shadow.position.set(_p.x, 0.025, _p.z);
    _p.set(0, 1, 0).applyQuaternion(b.torso.getWorldQuaternion(_tq)); // how upright the torso is: flat bodies cast a wider shadow
    this.shadow.scale.x = this.shadowS.x * (1 + (1 - Math.abs(_p.y)) * 0.6);
  }

  // Bind-pose vertex box per bone (in the bone's own frame), from the vertices that bone owns most. Computed once.
  boneBoxes() {
    if (this._boxes) return this._boxes;
    const out = {}, v = new THREE.Vector3();
    for (const m of [this.rig.body, this.rig.head]) {
      const sk = m.skeleton, g = m.geometry, P = g.attributes.position, I = g.attributes.skinIndex, W = g.attributes.skinWeight;
      for (let i = 0; i < P.count; i++) {
        let j = 0, w = -1; for (let k = 0; k < 4; k++) if (W.getComponent(i, k) > w) { w = W.getComponent(i, k); j = I.getComponent(i, k); }
        const n = sk.bones[j].name; if (!PART_NAMES.includes(n)) continue;
        v.fromBufferAttribute(P, i).applyMatrix4(sk.boneInverses[j]); (out[n] ||= new THREE.Box3()).expandByPoint(v);
      }
    }
    return (this._boxes = out);
  }

  // The current pose as Task 3's Segs, on plain arrays. v and w stay zero (the bake fills them from consecutive steps).
  // Head: the helmet's bounds as a sphere (refs have no helmet: their head bone's vertex box).
  segments() {
    this.group.updateMatrixWorld(true);
    const boxes = this.boneBoxes(), out = {}, pos = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), c = new THREE.Vector3(), h = new THREE.Vector3();
    for (const n of PART_NAMES) {
      const bone = this.bones[n]; bone.matrixWorld.decompose(pos, q, sc);
      if (n === 'head' && this.helmet) {
        const hb = new THREE.Box3().setFromObject(this.helmet); hb.getCenter(c); hb.getSize(h);
        const r = Math.min(h.x, h.y, h.z) / 2 * 0.92; h.set(r, r, r);
      } else { const bx = boxes[n]; bx.getCenter(c).applyMatrix4(bone.matrixWorld); bx.getSize(h).multiply(sc).multiplyScalar(0.5); }
      out[n] = { pivot: pos.toArray(), q: q.toArray(), center: c.toArray(), half: h.toArray(), v: [0, 0, 0], w: [0, 0, 0] };
    }
    out.torso.torsoLocalQ = this.bones.torso.quaternion.toArray();
    return out;
  }

  // Ball reaction on the one-bone rig: helmet finds the ball, torso twists to it, arms aim and stretch at it.
  // r: { look: Vector3|null, lookK, aim: Vector3|null, armK, stretch }
  react(r) {
    const b = this.bones, g = this.group;
    const local = (p) => { const dx = p.x - g.position.x, dz = p.z - g.position.z, c = Math.cos(-g.rotation.y), sn = Math.sin(-g.rotation.y); return { x: dx * c + dz * sn, z: -dx * sn + dz * c, y: p.y }; };
    const clampA = (v, m) => Math.max(-m, Math.min(m, v));
    if (r.look && r.lookK > 0) {
      const l = local(r.look), yaw = Math.atan2(l.x, l.z), pitch = Math.atan2(l.y - 1.8, Math.hypot(l.x, l.z));
      b.head.rotation.y += clampA(yaw, 1.3) * r.lookK;
      b.head.rotation.x -= clampA(pitch, 0.7) * r.lookK * 0.8;
      b.torso.rotation.y += clampA(yaw * 0.45, 0.7) * Math.max(r.armK || 0, r.lookK * 0.3);
    }
    if (r.aim && r.armK > 0) {
      this.group.updateMatrixWorld(true); // the group moved in apply(): a stale world matrix would make the aim depend on the previous frame (and on whatever a bake ran before)
      for (const [name, axis] of [['arm-left', AXIS_L], ['arm-right', AXIS_R]]) {
        const arm = b[name]; if (!arm) continue;
        arm.getWorldPosition(_p); _d.copy(r.aim).sub(_p);
        arm.parent.getWorldQuaternion(_q).invert(); _d.applyQuaternion(_q).normalize();
        _a.copy(axis).applyQuaternion(this.armBind[name]);
        _aim.setFromUnitVectors(_a, _d).multiply(this.armBind[name]);
        arm.quaternion.slerp(_aim, Math.min(1, r.armK));
        arm.scale.set(1 + (r.stretch || 0), 1, 1); // cartoon stretch along the arm
      }
    }
  }

  setOutlinePx(cam, px, screenH) {
    const d = cam.position.distanceTo(this.group.position);
    const worldPerPx = (2 * d * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2)) / screenH;
    this.outline.userData.thick.value = Math.min(0.03, (px * worldPerPx) / SCALE / 1.25);
  }
}

export class Ball {
  constructor() {
    const B = ballGeo();
    this.group = new THREE.Group();
    this.inner = new THREE.Group(); this.group.add(this.inner);
    const m = new THREE.Mesh(B.body, plainToon('#8a4a24')); this.inner.add(m);
    this.outline = outlineMat(0.02);
    addOutlineNormals(B.body); const o = new THREE.Mesh(B.body, this.outline); this.inner.add(o);
    this.inner.add(new THREE.Mesh(B.lace, plainToon('#f4f1e6')));
    for (const c of this.inner.children) c.frustumCulled = false;
  }
  apply(b, t, prev) {
    this.group.position.set(b.x, b.y, b.z);
    if (prev && b.air) {
      const dx = b.x - prev.x, dy = b.y - prev.y, dz = b.z - prev.z;
      if (Math.hypot(dx, dz) > 1e-4) { this.group.rotation.set(0, Math.atan2(dx, dz), 0); this.inner.rotation.x = -Math.atan2(dy, Math.hypot(dx, dz)); }
      this.inner.rotation.z = b.spin ? t * 40 : 0;
    } else if (!b.holder && !b.air) { this.group.rotation.set(0, 0.6, 0); this.inner.rotation.set(Math.PI / 2 * 0.98, 0, 0); this.group.position.y = 0.15; }
    else { this.inner.rotation.set(0, 0, 0); }
  }
  setOutlinePx(cam, px, screenH) {
    const d = cam.position.distanceTo(this.group.position);
    const worldPerPx = (2 * d * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2)) / screenH;
    this.outline.userData.thick.value = Math.min(0.05, px * worldPerPx * 0.8);
  }
}
